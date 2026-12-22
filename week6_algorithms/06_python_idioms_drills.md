# Day 41 — Python Interview Idioms, Sorting & The Drill Gauntlet

> **Two candidates solve the same problem. One writes Java-in-Python; the other reaches for `Counter`, `bisect`, `heapq.nlargest`, and tuple sort keys.** The second reads as the senior Python engineer. Today: the idiom arsenal, sorting mastery, and a timed drill gauntlet that mixes the whole week.

**How to use this chapter.** Read §1 to §3 with an editor open: the code blocks build on each other, and imports are written once. §4 is not for reading. It contains 15 problems with statement, hints and hidden solution, to be solved against a clock over several days. Read §5 and §7 before a mock interview.

---

## 1. Sorting — what you must know beyond `sorted()`

### 1.1 The problem: sorting is a tool, and it has a price

You will rarely write a sorting algorithm. You will use sorting to make other problems easy: overlapping intervals become neighbours, duplicates stand side by side, two pointers and binary search become possible. So interviewers ask three things: what does it cost, how do you express the order you need, and when is there something better?

### 1.2 How Python sorts: Timsort

`sorted()` and `list.sort()` use **Timsort**, a mix of two simple ideas:

- **Merge sort:** two sorted lists can be merged into one with a single pass, always taking the smaller first element. Merge pieces of growing size until one remains. The length doubles each round, so there are about log₂ n rounds with n steps each: O(n log n).
- **Insertion sort:** put each element into its place among the ones before it. O(n²) in general, but very fast for a few dozen elements.

Timsort goes through the list once and looks for **runs**, parts that are already in order. A descending run is reversed. A run that is too short is extended to between 32 and 64 elements with insertion sort. Then the runs are merged. (Since Python 3.11, the order of the merges follows a strategy named *powersort*. The properties below did not change.)

So existing order saves work. This program counts the comparisons:

```python
import random


class Counted:
    comparisons = 0

    def __init__(self, value: int) -> None:
        self.value = value

    def __lt__(self, other: "Counted") -> bool:        # sorting uses only <
        Counted.comparisons += 1
        return self.value < other.value


def comparisons(values: list[int]) -> int:
    Counted.comparisons = 0
    sorted(map(Counted, values))
    return Counted.comparisons


ordered = list(range(1000))
shuffled = random.Random(3).sample(ordered, 1000)
print(comparisons(ordered), comparisons(ordered[::-1]), comparisons(ordered + [500]), comparisons(shuffled))
```

```text
999 999 1019 8629
```

Sorted, reversed, "sorted plus one new element", random. The first three need about n comparisons, the last one close to n · log₂ n = 9,966.

The four properties to name:

- **O(n log n)** in the worst case.
- **O(n) on already-sorted or nearly-sorted data**, because it detects runs.
- **Stable:** elements that compare equal keep their order (§1.3).
- **O(n) extra memory** in the worst case, for up to n/2 references during a merge. So sorting in Python is not an "O(1) space" step, not even with `list.sort()`.

### 1.3 Order by several criteria

**Stable** means: if two elements have equal keys, the one that came first stays first. "Why stable matters: sort by name, then by department, and equal departments keep the name order. That's how you do multi-key sorts in passes."

There are two ways to sort by score descending, then name ascending:

```python
from typing import NamedTuple


class Player(NamedTuple):
    name: str
    score: int


team = [Player("Mia", 70), Player("Ben", 90), Player("Ada", 70), Player("Leo", 90)]

one_pass = sorted(team, key=lambda p: (-p.score, p.name))

two_passes = sorted(team, key=lambda p: p.name)                       # least important first
two_passes = sorted(two_passes, key=lambda p: p.score, reverse=True)  # most important last

print([p.name for p in one_pass], one_pass == two_passes)
```

```text
['Ben', 'Leo', 'Ada', 'Mia'] True
```

- **Tuple keys are the multi-sort idiom.** Tuples are compared element by element: the second element decides only when the first ones are equal. The minus sign reverses a number.
- **Negation works only for numbers.** For a descending string, use stable passes, in reverse priority order: the least important criterion first. `reverse=True` keeps the stability: equal elements stay in their original order.

### 1.4 `key` instead of `cmp`

`key=` is a function that is called **once per element**. Python sorts by the returned values. (The old name for the trick is *decorate-sort-undecorate*: attach the key, sort, remove the key.) Python 2 also had `cmp`, a function that compares two elements and is called for **every comparison**, so about n · log₂ n times instead of n. That is why Python 3 removed it. With a million elements it's one million calls against about 20 million.

Some orders can't be expressed as a key of one element, because they are defined only between two. `functools.cmp_to_key` turns a comparison function into a key. The function returns a negative number if the first argument comes first, a positive one if the second does, and 0 if they are equal. Problem 1-A needs it.

### 1.5 `sorted()` or `list.sort()`

| | `sorted(xs)` | `xs.sort()` |
|---|---|---|
| input | any iterable | only lists |
| result | a new list, O(n) space | changes the list itself, **returns `None`** |
| use it when | the caller still needs the original | the list is yours and large |

⚠️ `xs = xs.sort()` replaces your list with `None`. The return-None trap is a beloved quick question. Python does this on purpose, so that nobody believes they got a copy.

### 1.6 When sorting is the wrong answer

| You need | Better than sorting | Cost |
|---|---|---|
| the k best of n | heap (`week6_algorithms/02_hashmaps_heaps_stacks.md` §2.4) | O(n log k) |
| "is x in there?" | set | O(1) average per question, after O(n) to build it |
| the smallest or largest | `min`, `max` | O(n) |
| the kth smallest, once, list in memory | quickselect (§3) | O(n) average |
| a sorted view while elements arrive | heap, if you only need the smallest one | O(log n) per element |

### 1.7 Beating O(n log n)

No algorithm that works by *comparing* elements can be faster than n log n in the worst case: c yes/no answers separate at most 2ᶜ of the n! possible orders (derived in `week6_algorithms/01_complexity_arrays_strings.md` §1.4). This is the **Ω(n log n)** bound (Ω means "at least").

If the keys are **small integers**, you can use them as positions and don't need to compare. **Counting sort** counts how often each key occurs and writes the keys in order:

```python
def counting_sort(xs: list[int], largest: int) -> list[int]:
    counts = [0] * (largest + 1)
    for x in xs:
        counts[x] += 1
    return [value for value, times in enumerate(counts) for _ in range(times)]


print(counting_sort([3, 0, 2, 3, 0], 3))
```

```text
[0, 0, 2, 3, 3]
```

O(n + K) for K possible values. Good for ages, ports or status codes. Bad for 64-bit IDs, because the table would need 2⁶⁴ places. Two relatives to know by name: **radix sort** repeats a stable counting sort for each digit, from the last to the first. **Bucket sort** distributes the values into ranges, and sorts each range.

In Python the gain is small, because `sorted` runs in C and a counting loop doesn't. For one million integers below 100, `sorted` took 0.07 s in one measurement and the function above 0.04 s. The argument matters for the question "can it be better than n log n?", less for daily work.

### 1.8 Problems

#### Problem 1-A: Largest number

Given non-negative integers, put them in an order so that the joined digits form the largest possible number. Return it as a string. `[3, 30, 34, 5, 9]` → `"9534330"`. `[0, 0]` → `"0"`.

<details markdown="1">
<summary><strong>Hints</strong> (read one, then try again)</summary>

**Hint 1.** Sorting in descending order as numbers gives 34, 30, 9, … which starts with a 3. As strings it gives 9, 5, 34, 30, 3: `30` before `3`. Why is that wrong?

**Hint 2.** For two numbers a and b there are only two possibilities: ab or ba. Compare these.

**Hint 3.** This is an order between two elements, so you need `cmp_to_key`.

</details>

<details markdown="1">
<summary><strong>Solution</strong></summary>

```python
from functools import cmp_to_key


def largest_number(nums: list[int]) -> str:
    def before(a: str, b: str) -> int:
        return (a + b < b + a) - (a + b > b + a)       # -1: a first, 1: b first, 0: equal
    parts = sorted(map(str, nums), key=cmp_to_key(before))
    return "0" if parts and parts[0] == "0" else "".join(parts)


print(largest_number([3, 30, 34, 5, 9]), largest_number([0, 0]))
```

```text
9534330 0
```

`3` and `30`: "330" is larger than "303", so 3 comes first. Strings of equal length compare like numbers, so `int` is not needed. `True` counts as 1, which makes the subtraction work. If the first part is "0", all are 0. O(n log n) comparisons of short strings.

</details>

#### Problem 1-B: Sort three values in place

A list contains only 0, 1 and 2 (for example three priorities). Sort it in place, in one pass, with O(1) extra memory. `[2, 0, 2, 1, 1, 0]` → `[0, 0, 1, 1, 2, 2]`.

<details markdown="1">
<summary><strong>Hints</strong> (read one, then try again)</summary>

**Hint 1.** Counting works, with two passes. For one pass, think of regions: zeros at the front, twos at the end.

**Hint 2.** Use three indices: the end of the zeros, the current element, the start of the twos. The unknown part shrinks in each step.

**Hint 3.** After swapping a 2 to the end, you don't know yet which value came back. So don't move the current index.

</details>

<details markdown="1">
<summary><strong>Solution</strong></summary>

```python
def sort_three(xs: list[int]) -> None:
    low, i, high = 0, 0, len(xs) - 1
    while i <= high:
        if xs[i] == 0:
            xs[low], xs[i] = xs[i], xs[low]
            low += 1
            i += 1
        elif xs[i] == 2:
            xs[high], xs[i] = xs[i], xs[high]
            high -= 1                    # i stays: the swapped-in value is unknown
        else:
            i += 1


colours = [2, 0, 2, 1, 1, 0]
sort_three(colours)
print(colours)
```

```text
[0, 0, 1, 1, 2, 2]
```

**Invariant:** `xs[:low]` are zeros, `xs[low:i]` ones, `xs[high+1:]` twos, and `xs[i:high+1]` is unknown. Each step makes the unknown part smaller by one: O(n). After the swap with `low`, `i` may move, because the value that comes back is a 1 (or the same element). This is the **Dutch national flag** algorithm. The same step, with "smaller than / equal to / larger than the pivot", is the heart of quickselect in §3.

</details>

### 1.9 The section in one minute

Timsort: O(n log n), O(n) on sorted or nearly sorted input, stable, up to O(n) extra memory. Tuple keys for several criteria, minus for descending numbers, stable passes for descending strings. `key` runs once per element, `cmp_to_key` is for orders that exist only between two elements. `sort()` returns `None`. Don't sort for top K, membership, or a single extreme. Below n log n only without comparisons: counting sort for small integer keys.

---

## 2. The idiom arsenal — one table to rehearse

### 2.1 The table

| Instead of… | Write | Why it scores |
|---|---|---|
| manual count loop | `Counter(xs)`, `.most_common(k)` | O(n), intent-revealing |
| `if k not in d: d[k] = []` | `defaultdict(list)` | removes a whole bug class |
| index loop | `enumerate(xs)`, `enumerate(xs, 1)` | no off-by-one |
| parallel index loop | `zip(a, b)`, `zip(*matrix)` for transpose | the transpose one-liner is a wow moment |
| hand-rolled binary search (on sorted list) | `bisect_left / insort` | and you can still write it manually (Day 36) |
| sort to get k extremes | `heapq.nlargest(k, xs, key=...)` | states complexity awareness |
| flag + loop for "all/any" | `any(...)`, `all(...)` with a generator | lazy, short-circuits |
| accumulator loop | `sum(...)`, `max(..., default=...)`, `math.prod` | `default=` shows edge-case care |
| running totals | `itertools.accumulate` | prefix sums in one call |
| pairs/windows | `itertools.pairwise` (3.10+), `combinations`, `product` | replaces nested loops |
| `d[k] if k in d else 0` | `d.get(k, 0)` | idiomatic |
| swap with temp | `a, b = b, a` | also the 3-pointer list-reversal trick |
| string building in loop | `"".join(parts)` | O(n) vs up to O(n²) |

The next pages show each row running, with the trap that belongs to it. An idiom that you can't explain is worse than a plain loop.

### 2.2 Counting and grouping

```python
from collections import Counter, defaultdict

payments = [("shop", 5), ("taxi", 9), ("shop", 7), ("cafe", 4)]

print(Counter(merchant for merchant, _ in payments).most_common(1))
by_merchant: defaultdict[str, list[int]] = defaultdict(list)
for merchant, amount in payments:
    by_merchant[merchant].append(amount)
print(dict(by_merchant))
print({"shop": 2}.get("bank", 0))
print("bank" in by_merchant, by_merchant["bank"], "bank" in by_merchant)
```

```text
[('shop', 2)]
{'shop': [5, 7], 'taxi': [9], 'cafe': [4]}
0
False [] True
```

- `Counter` counts in one pass. `most_common(k)` gives the k most frequent `(value, count)` pairs.
- `defaultdict(list)` calls `list()` to create a value when a key is missing. ⚠️ The last line shows the trap: *reading* creates the key too. Use `in` or `.get` when you only want to look.
- `d.get(k, 0)` returns the default and stores nothing.

### 2.3 Walking through data

```python
from itertools import accumulate, pairwise, product

days = ["Mon", "Tue", "Wed"]
sales = [10, 12, 7]

print(list(enumerate(days, 1)))                       # number, value
print(list(zip(days, sales)))                         # side by side
print([b - a for a, b in pairwise(sales)])            # neighbours
print(list(accumulate(sales)), list(accumulate(sales, max)))
print(list(zip(*[[1, 2, 3], [4, 5, 6]])))             # transpose
print(list(product("ab", [1, 2])))                    # every combination of two sources
```

```text
[(1, 'Mon'), (2, 'Tue'), (3, 'Wed')]
[('Mon', 10), ('Tue', 12), ('Wed', 7)]
[2, -5]
[10, 22, 29] [10, 12, 12]
[(1, 4), (2, 5), (3, 6)]
[('a', 1), ('a', 2), ('b', 1), ('b', 2)]
```

- **`zip(*matrix)`**: the star passes each row as its own argument, so `zip` takes the first element of every row, then the second of every row: the columns. They come out as tuples.
- ⚠️ **`zip` stops at the shortest input** and says nothing. If both must have the same length, write `zip(a, b, strict=True)` (3.10+). It raises `ValueError` otherwise.
- `accumulate` gives running sums, or with a function as second argument, for example, the running maximum.
- `product` replaces nested loops in the text, not in the cost: it is still O(n·m).
- `itertools.combinations(xs, 2)` gives every pair once. Again O(n²).

### 2.4 Asking questions about data

```python
import heapq
import math
from bisect import bisect_left, insort

amounts = [40, 5, 80, 15]
print(any(a > 50 for a in amounts), all(a > 0 for a in amounts))
print(max([], default=0), math.prod([2, 3, 4]))
print(heapq.nlargest(2, amounts), heapq.nsmallest(1, amounts))
ordered_amounts = sorted(amounts)
print(bisect_left(ordered_amounts, 15), bisect_left(ordered_amounts, 16))
insort(ordered_amounts, 16)
print(ordered_amounts)
```

```text
True True
0 24
[80, 40] [5]
1 2
[5, 15, 16, 40, 80]
```

- `any` stops at the first true value, `all` at the first false one. With a generator expression (round brackets), the rest is never computed. With a list `any([...])`, everything is computed first. For empty input, `any` is `False` and `all` is `True`.
- `max([])` raises `ValueError`. `default=` handles the empty case.
- `bisect_left` returns the position of the first element that is ≥ x. ⚠️ `insort` finds the place in O(log n), but must move the elements behind it: O(n) per insertion.

### 2.5 Strings and swaps

`"".join(parts)` computes the total length once and copies each part once: O(n). `text += part` in a loop can copy everything so far in every step: up to O(n²). CPython sometimes avoids the copy, but you can't rely on it (`week6_algorithms/01_complexity_arrays_strings.md` §4.1).

`a, b = b, a` first builds the right side completely, and then assigns from left to right. That's why it needs no temporary variable. ⚠️ When the targets depend on each other, the order of the assignments matters: in `xs[i], i = 5, 3` the index `i` is read before it changes, in `i, xs[i] = 3, 5` after.

### 2.6 Comprehensions, and the `groupby` trap

**Comprehension discipline:** one clause, maybe a filter: great. Nested with conditions: write the loop. Readability *is* a scoring axis. If you iterate only once, use a generator expression, `sum(x * x for x in xs)`, and say "no intermediate list" as you type it: O(1) memory instead of O(n).

**`itertools.groupby` groups *consecutive* runs only.** It doesn't work like `GROUP BY` in SQL:

```python
from itertools import groupby

events = ["ok", "ok", "fail", "ok"]
print([(key, len(list(group))) for key, group in groupby(events)])
print([(key, len(list(group))) for key, group in groupby(sorted(events))])
```

```text
[('ok', 2), ('fail', 1), ('ok', 1)]
[('fail', 1), ('ok', 3)]
```

`ok` appears twice in the first result. Two fixes: sort by the same key first, O(n log n), or collect into a `defaultdict(list)`, O(n). A second trap: each `group` is an iterator that becomes empty when the loop moves on, so convert it to a list if you need it later. Knowing the trap is worth more than knowing the function. When you *want* consecutive runs, it's the right tool, as in the next problem.

### 2.7 Problems

#### Problem 2-A: Run-length encoding

Shorten a string by writing each run of equal characters as the character and its count. `"aaabcc"` → `"a3b1c2"`. `""` → `""`.

<details markdown="1">
<summary><strong>Hints</strong> (read one, then try again)</summary>

**Hint 1.** "Run of equal neighbours" is the exact meaning of one tool from §2.6.

**Hint 2.** Join the parts at the end. To count a group without building a list: `sum(1 for _ in group)`.

</details>

<details markdown="1">
<summary><strong>Solution</strong></summary>

```python
def encode(s: str) -> str:
    return "".join(f"{ch}{sum(1 for _ in group)}" for ch, group in groupby(s))


print(encode("aaabcc"), repr(encode("")))
```

```text
a3b1c2 ''
```

O(n) time. Be ready to write the loop version as well: keep the current character and a counter, output when the character changes, and *once more after the loop*. The forgotten last run is the classic bug.

</details>

#### Problem 2-B: Rotate a matrix

Return a matrix turned by 90 degrees clockwise. `[[1, 2, 3], [4, 5, 6]]` → `[[4, 1], [5, 2], [6, 3]]`.

<details markdown="1">
<summary><strong>Hints</strong> (read one, then try again)</summary>

**Hint 1.** The first row of the result is the first *column*, read from bottom to top.

**Hint 2.** Transposing gives the columns from top to bottom. What do you do with the rows before?

</details>

<details markdown="1">
<summary><strong>Solution</strong></summary>

```python
def rotate(matrix: list[list[int]]) -> list[list[int]]:
    return [list(column) for column in zip(*matrix[::-1])]


print(rotate([[1, 2, 3], [4, 5, 6]]))
```

```text
[[4, 1], [5, 2], [6, 3]]
```

`matrix[::-1]` puts the last row first, then `zip(*…)` reads the columns. O(rows · columns) time and space. Follow-up "in place, for a square matrix": swap `m[i][j]` with `m[j][i]` for j > i (transpose), then reverse each row.

</details>

### 2.8 The section in one minute

Use the standard library where it says what you mean, and know the cost and the trap of each tool: `defaultdict` creates keys on reading, `zip` stops at the shortest input, `insort` is O(n), `max` needs `default=` for empty input, `groupby` sees only consecutive runs, `any` is lazy only with a generator. If a comprehension needs a second look, write the loop.

---

## 3. Quickselect — the one "name-drop algorithm" to actually know

### 3.1 The problem

You need the median response time of ten million measurements: the kth smallest value for k = n/2. Sorting orders all of them, O(n log n), although you want only one. A heap of size k is no help when k is n/2: O(n log n) again. **Quickselect** finds the kth smallest in O(n) on average.

### 3.2 The idea: partition, then keep one side

Pick any element as the **pivot**. **Partition** the list into three parts: smaller than the pivot, equal to it, larger. Now you know how many elements are in each part, so you know in which part the kth smallest is. Continue there and forget the rest. (Quicksort does the same partition, but must continue on *both* sides.)

```python
def kth_smallest(xs: list[int], k: int) -> int:
    """k = 1 is the smallest. Requires 1 <= k <= len(xs)."""
    if not 1 <= k <= len(xs):
        raise ValueError("k out of range")
    while True:
        pivot = random.choice(xs)
        smaller = [x for x in xs if x < pivot]
        equal = xs.count(pivot)
        if k <= len(smaller):
            xs = smaller                             # the answer is among the smaller ones
        elif k <= len(smaller) + equal:
            return pivot
        else:
            k -= len(smaller) + equal                # so many values are out of the race
            xs = [x for x in xs if x > pivot]


print(kth_smallest([7, 2, 9, 4, 4, 1, 8], 3), kth_smallest([5, 5, 5], 2))
```

```text
4 5
```

A possible run for k = 3 (the pivots are random, the result is not):

| list | k | pivot | smaller | equal | decision |
|---|---|---|---|---|---|
| 7 2 9 4 4 1 8 | 3 | 8 | 7 2 4 4 1 (5) | 1 | 3 ≤ 5: keep the smaller ones |
| 7 2 4 4 1 | 3 | 2 | 1 (1) | 1 | 3 > 2: keep the larger ones, k = 3 − 2 = 1 |
| 7 4 4 | 1 | 4 | none | 2 | 1 ≤ 2: the answer is 4 |

**Invariant:** the answer to the original question is the kth smallest of the current `xs`, with the current k.

### 3.3 The cost

If the pivot always split the list in half, the work would be n + n/2 + n/4 + … < 2n. Random pivots are not that good, but good enough: half of all elements are "middle" ones that remove at least a quarter of the list, so the expected work is still a constant times n: **O(n) average**.

**O(n²) in the worst case:** if every pivot is the largest element, only one element disappears per round. With "always take the first element" as the rule, a *sorted* list does exactly that, and an attacker can build such an input on purpose. A random pivot makes it extremely unlikely for any input. The *equal* part matters as well: without it, a list with many equal values loses one element per round, or the loop never ends.

The version above builds new lists: O(n) extra memory. If the interviewer insists on O(1), partition inside the list with the three-region step of problem 1-B, and move `lo` and `hi` instead of building lists:

```python
def kth_smallest_in_place(xs: list[int], k: int) -> int:
    """Changes the order of xs. Requires 1 <= k <= len(xs)."""
    lo, hi, target = 0, len(xs) - 1, k - 1           # target: index in the sorted list
    while True:
        pivot = xs[random.randint(lo, hi)]
        low, i, high = lo, lo, hi
        while i <= high:
            if xs[i] < pivot:
                xs[low], xs[i] = xs[i], xs[low]
                low += 1
                i += 1
            elif xs[i] > pivot:
                xs[high], xs[i] = xs[i], xs[high]
                high -= 1
            else:
                i += 1
        if target < low:
            hi = low - 1
        elif target > high:
            lo = high + 1
        else:
            return pivot                             # target lies in the equal region


print(kth_smallest_in_place([7, 2, 9, 4, 4, 1, 8], 3))
```

```text
4
```

### 3.4 Quickselect, heap or sort?

That comparison is the actual interview answer:

| | Quickselect | Heap of size k | Sort |
|---|---|---|---|
| Time | O(n) average, O(n²) worst | O(n log k) | O(n log n) |
| Memory | O(1) in place, or O(n) | O(k) | up to O(n) |
| Data | all in memory, order may change | may arrive as a stream | all in memory |
| Choose it for | one question, k in the middle | small k, streams, repeated questions while data arrives | several questions on the same data |

🎯 "One query over an array I may change: quickselect. Streaming or repeated queries: a heap. In production Python I'd measure, because `sorted` runs in C and sorts a million floats in about 0.15 seconds."

### 3.5 The section in one minute

Kth smallest without full sorting: partition around a random pivot into smaller, equal, larger, and continue only in the part that contains k. n + n/2 + n/4 + … gives O(n) on average. Bad pivots give O(n²), and a random pivot makes that unlikely. For streams or small k use a heap.

---

## 4. The drill gauntlet — 12 problems, timed, out loud

### 4.1 The rules

There are twelve core problems (Tier 1 and 2) and three stretch problems (Tier 3).

**20 minutes each. Narrate the pattern-recognition step first ("this phrase → this pattern"), state the complexity before coding, and test with your own edge cases after.** The problems mix Days 36–40 on purpose. If you practise ten sliding windows in a row, you train the coding but not the choice, because you already know the pattern. In an interview, the choice is the hard part.

For each problem: read the statement, start a timer, talk aloud, and write in an editor without autocomplete. Open a hint only after five minutes without progress. Tier 1 and 2 are tasks you have seen in the chapters. The solutions here are short, and the last line says where the full explanation is. Tier 3 problems are explained here.

**Scoring each drill (honest, in your log):** ✅ pattern named instantly / ✅ complexity stated before coding / ✅ ran at the first try / ✅ edge cases self-tested / ✅ narrated throughout. Three or fewer checks: the problem goes back into rotation in two days. Four: repeat it in a week. Five checks: retired.

The log can be a plain text file. The review queue of this hub collects what you miss in quizzes and in the interview simulator, not what you do in your editor, so write it down yourself:

```text
date        problem          checks (P C R E N)   minutes   what went wrong         again on
2026-12-22  7 unique substr  x x - x x            17        forgot seen[ch] >= left  2026-12-29
```

(P pattern, C complexity, R ran at first try, E edge cases, N narrated.)

### Tier 1 — must be automatic (≤ 10 min each)

#### 1. Two sum

Return the indices of two different elements that add up to `target`, or `None`. (a) The list is unsorted. (b) The list is sorted, and you may use only O(1) extra space. `[8, 3, 5, 5], 10` → `(2, 3)`. `[1, 3, 4, 6], 10` → `(2, 3)`.

<details markdown="1">
<summary><strong>Hints</strong> (read one, then try again)</summary>

**Hint 1.** (a) For each x you search for one exact value. Which structure answers this in O(1)?

**Hint 2.** (b) Start with the smallest and the largest. What does "too small" tell you?

</details>

<details markdown="1">
<summary><strong>Solution</strong></summary>

```python
def two_sum(xs: list[int], target: int) -> tuple[int, int] | None:
    seen: dict[int, int] = {}
    for i, x in enumerate(xs):
        if target - x in seen:
            return seen[target - x], i
        seen[x] = i                      # after the check: no pair with itself
    return None


def two_sum_sorted(xs: list[int], target: int) -> tuple[int, int] | None:
    lo, hi = 0, len(xs) - 1
    while lo < hi:
        s = xs[lo] + xs[hi]
        if s == target:
            return lo, hi
        if s < target:
            lo += 1                      # the smallest is too small for every partner
        else:
            hi -= 1
    return None


print(two_sum([8, 3, 5, 5], 10), two_sum_sorted([1, 3, 4, 6], 10), two_sum([5], 10))
```

```text
(2, 3) (2, 3) None
```

(a) O(n) time and space. (b) O(n) time, O(1) space. Say both, and ask whether the input is sorted. Full explanation: `week6_algorithms/02_hashmaps_heaps_stacks.md` §1.3 and `week6_algorithms/01_complexity_arrays_strings.md` §2.2.

</details>

#### 2. Valid anagram

Do two strings contain the same letters, each the same number of times? `"listen", "silent"` → True. `"aab", "abb"` → False. Follow-up: ignore upper and lower case, also for non-English text.

<details markdown="1">
<summary><strong>Hints</strong> (read one, then try again)</summary>

**Hint 1.** Sorting both works in O(n log n). What do two anagrams share, besides the sorted letters?

</details>

<details markdown="1">
<summary><strong>Solution</strong></summary>

```python
def is_anagram(a: str, b: str) -> bool:
    return len(a) == len(b) and Counter(a) == Counter(b)


print(is_anagram("listen", "silent"), is_anagram("aab", "abb"), is_anagram("", ""))
print(Counter("Straße".casefold()) == Counter("STRASSE".casefold()))
```

```text
True False True
True
```

O(n) time, O(k) space for k different characters. The length check is a cheap early exit. `casefold()` is the stronger form of `lower()` for comparisons: it turns ß into ss. Because it can change the length, casefold first and compare lengths after. If accents can be stored in two ways, normalise with `unicodedata.normalize("NFC", s)` as well. Full explanation: `week6_algorithms/01_complexity_arrays_strings.md` §4.

</details>

#### 3. Merge intervals

Given intervals `[start, end]`, merge all that overlap or touch. Return them sorted. `[[1, 3], [8, 10], [2, 6], [10, 12]]` → `[[1, 6], [8, 12]]`.

<details markdown="1">
<summary><strong>Hints</strong> (read one, then try again)</summary>

**Hint 1.** In which order must you look at them, so that each one can overlap only with the last result?

**Hint 2.** By start. Then either extend the last result or append. What is the end after merging `[1, 9]` and `[2, 3]`?

</details>

<details markdown="1">
<summary><strong>Solution</strong></summary>

```python
def merge_intervals(intervals: list[list[int]]) -> list[list[int]]:
    out: list[list[int]] = []
    for start, end in sorted(intervals):
        if out and start <= out[-1][1]:
            out[-1][1] = max(out[-1][1], end)        # max: it may lie completely inside
        else:
            out.append([start, end])                 # a new list, the input stays unchanged
    return out


print(merge_intervals([[1, 3], [8, 10], [2, 6], [10, 12]]), merge_intervals([[1, 9], [2, 3]]))
```

```text
[[1, 6], [8, 12]] [[1, 9]]
```

O(n log n) for the sort. Ask whether touching intervals count as overlapping (`<=` or `<`). Full explanation: `week6_algorithms/01_complexity_arrays_strings.md` §6.

</details>

#### 4. Binary search: first position ≥ target

A sorted list may contain duplicates. Return the first index whose value is ≥ target, or `len(xs)`. `[10, 20, 20, 30], 20` → 1. Target 99 → 4. No library function.

<details markdown="1">
<summary><strong>Hints</strong> (read one, then try again)</summary>

**Hint 1.** Use the half-open range `[lo, hi)`. What is known about everything left of `lo`, and from `hi` on?

**Hint 2.** If `xs[mid]` is large enough, it may be the answer, so it must stay reachable: `hi = mid`.

</details>

<details markdown="1">
<summary><strong>Solution</strong></summary>

```python
def first_at_least(xs: list[int], target: int) -> int:
    lo, hi = 0, len(xs)
    while lo < hi:
        mid = (lo + hi) // 2
        if xs[mid] < target:
            lo = mid + 1
        else:
            hi = mid
    return lo


print(first_at_least([10, 20, 20, 30], 20), first_at_least([10, 20, 20, 30], 99), first_at_least([], 1))
```

```text
1 4 0
```

Invariant: everything left of `lo` is < target, everything from `hi` on is ≥ target. O(log n) time, O(1) space. It is `bisect.bisect_left`. Full explanation: `week6_algorithms/01_complexity_arrays_strings.md` §5.

</details>

#### 5. Reverse a linked list

In a linked list, each node holds a value and a reference to the next node. Reverse the list by changing the references, and return the new first node. `1 → 2 → 3` → `3 → 2 → 1`. The empty list stays empty.

<details markdown="1">
<summary><strong>Hints</strong> (read one, then try again)</summary>

**Hint 1.** Go through the list once. At each node, `next` must point to the node *before* it. So you must remember that one.

**Hint 2.** After you change `node.next`, the rest of the list is lost, unless you saved it.

</details>

<details markdown="1">
<summary><strong>Solution</strong></summary>

```python
class Node:
    def __init__(self, val: int, next: "Node | None" = None) -> None:
        self.val, self.next = val, next


def reverse(head: Node | None) -> Node | None:
    before: Node | None = None
    while head is not None:
        rest = head.next                 # save the rest
        head.next = before               # turn the arrow
        before, head = head, rest        # move both one step
    return before


node = reverse(Node(1, Node(2, Node(3))))
while node is not None:
    print(node.val, end=" ")
    node = node.next
print(reverse(None))
```

```text
3 2 1 None
```

Invariant: `before` is the reversed part, `head` the first node of the untouched part. At the end the untouched part is empty, so `before` is the answer. Returning `head` is the usual bug: it's `None`. O(n) time, O(1) space. Full explanation: `week6_algorithms/03_linkedlists_trees.md` §1.3.

</details>

#### 6. Level-order traversal

Return the values of a binary tree level by level. The tree with root 4, children 2 and 6, and 1 below 2 → `[[4], [2, 6], [1]]`. An empty tree → `[]`.

<details markdown="1">
<summary><strong>Hints</strong> (read one, then try again)</summary>

**Hint 1.** "Level by level" is BFS, so a queue. How do you know where a level ends?

**Hint 2.** At the start of a round, the queue contains exactly one level. Remember its length.

</details>

<details markdown="1">
<summary><strong>Solution</strong></summary>

```python
from collections import deque


class T:
    def __init__(self, val: int, left: "T | None" = None, right: "T | None" = None) -> None:
        self.val, self.left, self.right = val, left, right


def level_order(root: T | None) -> list[list[int]]:
    out: list[list[int]] = []
    q = deque([root] if root else [])
    while q:
        level: list[int] = []
        for _ in range(len(q)):          # freeze: only the nodes of this level
            node = q.popleft()
            level.append(node.val)
            q.extend(child for child in (node.left, node.right) if child)
        out.append(level)
    return out


print(level_order(T(4, T(2, T(1)), T(6))), level_order(None))
```

```text
[[4], [2, 6], [1]] []
```

`range(len(q))` is evaluated once, before children are added. O(n) time; the queue holds at most the widest level. Full explanation: `week6_algorithms/03_linkedlists_trees.md` §3.4.

</details>

### Tier 2 — the senior bar (≤ 20 min each)

#### 7. Longest substring without repeating characters

Return the length of the longest contiguous part of a string without a repeated character. `"abcabcbb"` → 3. `"abba"` → 2. `""` → 0.

<details markdown="1">
<summary><strong>Hints</strong> (read one, then try again)</summary>

**Hint 1.** "Longest contiguous …" with a rule that a longer range can only break. Which pattern?

**Hint 2.** Remember for each character the last index where you saw it. When it comes again, where must the window start?

**Hint 3.** Test with `"abba"`. Can your left edge move backwards?

</details>

<details markdown="1">
<summary><strong>Solution</strong></summary>

```python
def longest_unique(s: str) -> int:
    seen: dict[str, int] = {}            # char -> last index
    left = best = 0
    for right, ch in enumerate(s):
        if seen.get(ch, -1) >= left:     # the earlier copy is inside the window
            left = seen[ch] + 1
        seen[ch] = right
        best = max(best, right - left + 1)
    return best


print(longest_unique("abcabcbb"), longest_unique("abba"), longest_unique(""))
```

```text
3 2 0
```

Invariant: `[left, right]` is the longest valid window that ends at `right`. O(n) time, O(k) space for k different characters. Full explanation: `week6_algorithms/01_complexity_arrays_strings.md` §3.3.

</details>

#### 8. Top K frequent

Return the k values that occur most often, most frequent first. `[1, 1, 1, 2, 2, 3], 2` → `[1, 2]`. Discuss at least two ways and their costs.

<details markdown="1">
<summary><strong>Hints</strong> (read one, then try again)</summary>

**Hint 1.** Two steps: count, then select. Which step decides the complexity?

**Hint 2.** For O(n): a count can't be larger than n. Can the count be a position in a list?

</details>

<details markdown="1">
<summary><strong>Solution</strong></summary>

```python
def top_k_frequent(xs: list[int], k: int) -> list[int]:
    counts = Counter(xs)
    return heapq.nlargest(k, counts, key=counts.__getitem__)


def top_k_buckets(xs: list[int], k: int) -> list[int]:
    buckets: list[list[int]] = [[] for _ in range(len(xs) + 1)]
    for value, times in Counter(xs).items():
        buckets[times].append(value)     # buckets[c]: all values that occur c times
    ranked = [value for bucket in reversed(buckets) for value in bucket]
    return ranked[:k]


print(top_k_frequent([1, 1, 1, 2, 2, 3], 2), top_k_buckets([1, 1, 1, 2, 2, 3], 2))
```

```text
[1, 2] [1, 2]
```

With m different values: sorting the counts O(n + m log m); heap O(n + m log k); buckets O(n). The heap is the usual answer, because it is short and k is small. Ask how ties should be ordered. Full explanation: `week6_algorithms/02_hashmaps_heaps_stacks.md` §2.4.

</details>

#### 9. Course schedule

n courses, numbered from 0, and pairs `(before, after)`. Return an order in which all courses can be taken, or `[]` if there is none. `4, [(0, 1), (0, 2), (1, 3), (2, 3)]` → `[0, 1, 2, 3]`. `2, [(0, 1), (1, 0)]` → `[]`. Explain why the empty result proves a cycle.

<details markdown="1">
<summary><strong>Hints</strong> (read one, then try again)</summary>

**Hint 1.** Which courses can you take right now? How do you notice that another one became available?

**Hint 2.** Count the open prerequisites of each course, and keep the courses with 0 in a queue.

</details>

<details markdown="1">
<summary><strong>Solution</strong></summary>

```python
def course_order(n: int, pairs: list[tuple[int, int]]) -> list[int]:
    following: defaultdict[int, list[int]] = defaultdict(list)
    missing = [0] * n                    # open prerequisites
    for before, after in pairs:
        following[before].append(after)
        missing[after] += 1
    q = deque(c for c in range(n) if missing[c] == 0)
    order: list[int] = []
    while q:
        course = q.popleft()
        order.append(course)
        for nxt in following[course]:
            missing[nxt] -= 1
            if missing[nxt] == 0:
                q.append(nxt)
    return order if len(order) == n else []


print(course_order(4, [(0, 1), (0, 2), (1, 3), (2, 3)]), course_order(2, [(0, 1), (1, 0)]))
```

```text
[0, 1, 2, 3] []
```

Kahn's algorithm, O(V + E). Courses on a cycle wait for each other, so none reaches 0. In the other direction: every course that is left has a prerequisite that is left too; follow these backwards, and because the courses are finite, one repeats: a cycle. Full explanation: `week6_algorithms/04_graphs.md` §3.

</details>

#### 10. Number of islands

A grid of `"1"` (land) and `"0"` (water). Count the groups of land cells that are connected horizontally or vertically. `["110", "010", "001"]` → 2. Follow-up: what if the grid doesn't fit in memory?

<details markdown="1">
<summary><strong>Hints</strong> (read one, then try again)</summary>

**Hint 1.** The grid is a graph. You count connected components.

**Hint 2.** Scan all cells. At an unvisited land cell, count one island and mark the whole island before you continue.

</details>

<details markdown="1">
<summary><strong>Solution</strong></summary>

```python
def num_islands(grid: list[str]) -> int:
    land = {(r, c) for r, row in enumerate(grid) for c, ch in enumerate(row) if ch == "1"}
    islands = 0
    while land:
        islands += 1
        stack = [land.pop()]             # any unvisited land cell
        while stack:
            r, c = stack.pop()
            for nb in ((r + 1, c), (r - 1, c), (r, c + 1), (r, c - 1)):
                if nb in land:
                    land.remove(nb)      # visited
                    stack.append(nb)
    return islands


print(num_islands(["110", "010", "001"]), num_islands([]))
```

```text
2 0
```

O(R·C) time and space. The set of unvisited land replaces both `seen` and the bounds check.

**Follow-up, for discussion:** read the grid row by row and keep only the previous and the current row. Each land cell in these rows has the label of its island. A cell without a labelled neighbour above or on the left starts a new label: count + 1. A cell that connects two different labels merges them: count − 1. The merging is Union-Find (`week6_algorithms/04_graphs.md` §5.2). Labels that no longer appear in the current row can be dropped, so the memory is O(C), one row. Full explanation of the base problem: `week6_algorithms/04_graphs.md` §2.6.

</details>

#### 11. Coin change

Given coin values and an amount, return the fewest coins that add up to the amount, or −1. Coins can be used repeatedly. `[1, 3, 4], 6` → 2. `[2], 3` → −1. Write it top-down, then convert it to bottom-up.

<details markdown="1">
<summary><strong>Hints</strong> (read one, then try again)</summary>

**Hint 1.** Taking the largest coin first gives 4 + 1 + 1 for the first example. So greedy is wrong, and all options must be compared.

**Hint 2.** `best(rem)` = fewest coins for the amount rem. The last coin is one of the given coins.

</details>

<details markdown="1">
<summary><strong>Solution</strong></summary>

```python
from functools import cache


def coin_change(coins: list[int], amount: int) -> int:
    @cache
    def best(rem: int) -> float:
        if rem == 0:
            return 0
        return min((1 + best(rem - c) for c in coins if c <= rem), default=float("inf"))
    answer = best(amount)
    return -1 if answer == float("inf") else int(answer)


def coin_change_table(coins: list[int], amount: int) -> int:
    dp = [0.0] + [float("inf")] * amount
    for a in range(1, amount + 1):
        dp[a] = min((1 + dp[a - c] for c in coins if c <= a), default=float("inf"))
    return -1 if dp[amount] == float("inf") else int(dp[amount])


print(coin_change([1, 3, 4], 6), coin_change_table([1, 3, 4], 6), coin_change([2], 3), coin_change_table([2], 3))
```

```text
2 2 -1 -1
```

The transition is the same line in both. O(amount · coins) time, O(amount) space. Top-down fails with `RecursionError` for amounts of a few hundred when there is a small coin; the table doesn't. Full explanation: `week6_algorithms/05_recursion_dp_greedy.md` §3.3.

</details>

#### 12. LRU cache

Design a cache with a fixed capacity: `get(key)` returns the value or −1, `put(key, value)` stores it. Both count as *use*. When a new key exceeds the capacity, remove the entry that was not used for the longest time. Both operations must be O(1). Explain the data structure that makes this possible, then implement it with the standard library.

Capacity 2: `put(1, "a")`, `put(2, "b")`, `get(1)` → `"a"`, `put(3, "c")` removes key 2, `get(2)` → −1.

<details markdown="1">
<summary><strong>Hints</strong> (read one, then try again)</summary>

**Hint 1.** Finding a key in O(1) needs a dict. What else must be O(1)? Finding the oldest, and moving an entry to "newest".

**Hint 2.** Removing an element from the *middle* of an order in O(1) needs a doubly linked list. Which class in `collections` combines both?

</details>

<details markdown="1">
<summary><strong>Solution</strong></summary>

```python
from collections import OrderedDict


class LRUCache:
    def __init__(self, capacity: int) -> None:
        self._capacity = capacity        # at least 1
        self._data: OrderedDict[int, object] = OrderedDict()

    def get(self, key: int) -> object:
        if key not in self._data:
            return -1
        self._data.move_to_end(key)      # now the most recently used
        return self._data[key]

    def put(self, key: int, value: object) -> None:
        self._data[key] = value
        self._data.move_to_end(key)      # needed when the key already existed
        if len(self._data) > self._capacity:
            self._data.popitem(last=False)           # the least recently used


lru = LRUCache(2)
lru.put(1, "a")
lru.put(2, "b")
print(lru.get(1), end=" ")
lru.put(3, "c")
print(lru.get(2), lru.get(3))
```

```text
a -1 c
```

**The design speech:** "A dict maps each key to a node of a doubly linked list. The list is ordered by use. The dict finds the node in O(1), and because the node knows both neighbours, I can unlink it and put it at the front in O(1). The last node is the one to remove. It must store its key, so that I can delete the dict entry too." `OrderedDict` is this structure, ready to use. Thread safety needs a lock around both methods. The version by hand: `week6_algorithms/03_linkedlists_trees.md` §2.4.

</details>

### Tier 3 — stretch (attempt, then study the solution)

#### 13. Trapping rain water

A list gives the heights of walls, each 1 wide, standing side by side. After rain, how many units of water stay between them? `[0, 1, 0, 2, 1, 0, 1, 3, 2, 1, 2, 1]` → 6. `[3, 0, 2]` → 2. `[1, 2, 3]` → 0. Aim for O(n) time, then for O(1) space.

<details markdown="1">
<summary><strong>Hints</strong> (read one, then try again)</summary>

**Hint 1.** Don't think about pools. Look at one position. What decides how high the water stands exactly there?

**Hint 2.** The highest wall to its left and the highest to its right. The lower of the two is the water level. With two precomputed lists, this is O(n) time and O(n) space.

**Hint 3.** For O(1) space, move two pointers inwards. If the left wall is lower than the right one, do you need to know the exact highest wall on the right?

</details>

<details markdown="1">
<summary><strong>Solution</strong></summary>

**The formula:** water above position i = min(highest wall in `[0..i]`, highest wall in `[i..end]`) − height of i.

**Two pointers.** Keep the highest wall seen from the left and from the right. Always process the *lower* side. If `heights[lo] < heights[hi]`, there is a wall on the right that is higher than everything the left pointer has passed. So for the position `lo`, the left maximum is the limit, and we don't need to know the exact right maximum.

```python
def trap(heights: list[int]) -> int:
    lo, hi = 0, len(heights) - 1
    left_max = right_max = water = 0
    while lo < hi:
        if heights[lo] < heights[hi]:
            left_max = max(left_max, heights[lo])
            water += left_max - heights[lo]
            lo += 1
        else:
            right_max = max(right_max, heights[hi])
            water += right_max - heights[hi]
            hi -= 1
    return water


print(trap([0, 1, 0, 2, 1, 0, 1, 3, 2, 1, 2, 1]), trap([3, 0, 2]), trap([1, 2, 3]))
```

```text
6 2 0
```

Trace for `[3, 0, 2]`:

| lo | hi | lower side | max of that side | water added |
|---|---|---|---|---|
| 0 (3) | 2 (2) | right | right_max = 2 | 0 |
| 0 (3) | 1 (0) | right | right_max = 2 | 2 |
| 0 | 0 | stop | | total 2 |

Why is the right side safe to ignore when we process the left one? The higher of the two walls always waits, until the other pointer meets a wall that is at least as high. So the waiting wall is the highest one seen so far, on both sides together. In particular, it is at least as high as `left_max`, and the water at `lo` can't escape to the right. O(n) time, O(1) space.

**The other O(n) way** is a monotonic stack: keep the walls with decreasing heights. When a higher wall comes, the popped wall is the bottom of a pool between the new wall and the one below it on the stack. This counts the water in horizontal layers instead of vertical columns. The stack technique: `week6_algorithms/02_hashmaps_heaps_stacks.md` §3.3.

</details>

#### 14. Word ladder

Given two words of equal length and a list of allowed words, change the first into the second. Each step replaces one letter, and each result must be in the list. Return the number of *words* in the shortest chain, including both ends, or 0. All words are lowercase a–z.

`"hit" → "cog"` with `["hot", "dot", "dog", "lot", "log", "cog"]` → 5 (hit, hot, dot, dog, cog). Without `"cog"` in the list → 0.

<details markdown="1">
<summary><strong>Hints</strong> (read one, then try again)</summary>

**Hint 1.** "Shortest chain of steps". What are the nodes and the edges?

**Hint 2.** Words are nodes, one-letter changes are edges, no weights: BFS. How do you find the neighbours of a word?

**Hint 3.** Comparing with all N words costs O(N·L) per word. Or build all one-letter changes, 25·L of them, and look each one up in a set.

</details>

<details markdown="1">
<summary><strong>Solution</strong></summary>

**BFS over an implicit graph.** Nobody gives you the edges; you compute them when you need them.

```python
from string import ascii_lowercase


def ladder_length(begin: str, end: str, words: list[str]) -> int:
    unused = set(words)
    if end not in unused:
        return 0
    queue = deque([(begin, 1)])
    unused.discard(begin)
    while queue:
        word, steps = queue.popleft()
        if word == end:
            return steps
        for i in range(len(word)):
            for letter in ascii_lowercase:
                candidate = word[:i] + letter + word[i + 1:]
                if candidate in unused:
                    unused.remove(candidate)         # mark when enqueued, not when dequeued
                    queue.append((candidate, steps + 1))
    return 0


print(ladder_length("hit", "cog", ["hot", "dot", "dog", "lot", "log", "cog"]),
      ladder_length("hit", "cog", ["hot", "dot", "dog", "lot", "log"]))
```

```text
5 0
```

The levels: hit (1) → hot (2) → dot, lot (3) → dog, log (4) → cog (5). BFS reaches each word first by a shortest chain. Marking at dequeue time would put the same word into the queue many times.

**Cost:** for each of N words, L positions × 26 letters, and building each candidate copies L letters: O(N · L² · 26) time, O(N · L) space. **Follow-up:** search from both ends at once and stop when the frontiers meet. Two small rings contain far fewer words than one large ring.

</details>

#### 15. Serialize and deserialize a binary tree

Write `serialize(root) -> str` and `deserialize(text)`, so that the second rebuilds exactly the tree that the first received. You choose the format. Values are integers, also negative ones. The tree may be empty.

<details markdown="1">
<summary><strong>Hints</strong> (read one, then try again)</summary>

**Hint 1.** The values in pre-order (node, left, right) are not enough: a tree with 2 to the left of 1 and one with 2 to the right give the same text. What is missing?

**Hint 2.** Write a marker, `#`, for every missing child.

**Hint 3.** When you read, the left subtree must consume exactly its own tokens. Let all recursive calls share one iterator.

</details>

<details markdown="1">
<summary><strong>Solution</strong></summary>

```python
def serialize(root: T | None) -> str:
    out: list[str] = []

    def walk(node: T | None) -> None:
        if node is None:
            out.append("#")
            return
        out.append(str(node.val))
        walk(node.left)
        walk(node.right)
    walk(root)
    return ",".join(out)


def deserialize(text: str) -> T | None:
    tokens = iter(text.split(","))

    def build() -> T | None:
        token = next(tokens)
        if token == "#":
            return None
        return T(int(token), build(), build())       # left is fully consumed before right
    return build()


sample = T(4, T(-2, None, T(3)), T(6))
print(serialize(sample), serialize(deserialize(serialize(sample))) == serialize(sample), serialize(None))
```

```text
4,-2,#,3,#,#,6,#,# True #
```

Reading `4,-2,#,3,#,#,6,#,#`: 4 is the root. −2 starts its left side, has no left child (`#`), and 3 as right child with two missing children. Now the left side is complete, so 6 starts the right side. Python evaluates arguments from left to right, so the first `build()` really is the left subtree. O(n) time and space.

Follow-ups to have ready: recursion depth on a degenerate (linked-list-shaped) tree → iterative version with an explicit stack; BFS level-order encoding as the alternative. More detail: `week6_algorithms/03_linkedlists_trees.md` §5.

</details>

---

## 5. The meta-answers — rehearse these verbatim

These questions are not about one problem, but about how you work. Each answer is followed by what stands behind it, in case the interviewer asks further.

### 5.1 Why Python?

**Q: "Why Python for algorithms, given it's slow?"**
→ "Interview algorithms are about complexity class, and Python doesn't change the complexity — O(n²) is slow in every language. What Python gives me is the shortest distance from idea to working code: `Counter`, `heapq`, `bisect`, `deque` are the textbook data structures already debugged. Where constant factors genuinely matter in production, the answer isn't 'abandon Python', it's profile first — then numpy/vectorization, or push the hot loop to C/Rust, which is what the whole scientific stack already does. And I know the specifically-Python costs: `in` on a list is O(n), `pop(0)` is O(n), string concat in a loop can be quadratic — so I don't write accidentally-slow code."

*Behind it.* A **constant factor** is a slowdown that doesn't depend on n. A Python loop is often tens of times slower than the same loop in C, because every value is an object and every operation is looked up at run time. **Profile** means to measure which function takes the time before you change anything, for example with `python -m cProfile script.py`. **Vectorization** means to replace a Python loop by one operation on a whole array, whose loop runs in compiled code: `(prices * rates).sum()` in NumPy. For the individual costs, see `week6_algorithms/01_complexity_arrays_strings.md` §1.7.

### 5.2 "Too slow"

**Q: "The interviewer says your working solution is 'too slow.' What now?"**
→ "That sentence is a gift — it means there's probably a known better complexity. My checklist: Can a hash map eat a nested loop? Is the input sorted, or sortable — two pointers or binary search? Contiguous-subarray language — sliding window or prefix sums? Repeated subproblems — memoize. Only need K of n — heap. 'Minimum X such that P(X)', monotonic — binary search the answer. I say the checklist out loud; even before I find the trick, the interviewer sees a systematic optimizer, not a guesser."

*Behind it.* The checklist as a table. The question to ask yourself is always the same: **what does my slow version compute again and again?**

| What the slow version does | Tool | Typical change |
|---|---|---|
| searches for one value in an inner loop | hash map or set | O(n²) → O(n) |
| tests all pairs of sorted data | two pointers | O(n²) → O(n) |
| searches sorted data from the start | binary search | O(n) → O(log n) per question |
| recomputes sums or counts of overlapping ranges | sliding window, prefix sums | O(n·k) or O(n²) → O(n) |
| solves the same smaller problem repeatedly | cache or DP table | exponential → states × work |
| sorts everything, uses K elements | heap | O(n log n) → O(n log k) |
| tries every possible answer value | binary search on the answer | range of answers → its logarithm |

"Monotonic" in the last row means: once the condition P(X) is true, it stays true for every larger X. Example: "the smallest daily capacity with which we finish in 5 days".

If nothing fits, compare with the lower limit: you must read the input once, so O(n) can't be improved in general, and any comparison sort needs n log n. "I'm at O(n) already, so what remains is memory or constant factors" is a good answer too.

### 5.3 Testing without a computer

**Q: "How do you test on a whiteboard, with no runtime?"**
→ "I trace by hand with a tiny adversarial input — empty, single element, all-duplicates, the boundary — and I keep a variables table as I step. Off-by-ones live at loop boundaries, so I check the first and last iterations specifically. It's the same habit as reviewing a PR: read the code as the machine, not as the author."

*Behind it.* **Adversarial** means chosen to break the code. A **variables table** has one column per variable and one row per step, like the trace tables of this week. Write what the code does, not what you meant it to do. The standard list of inputs: empty; one element; two elements; all equal; already sorted and reversed; negative numbers and zero; the answer at the very start or end; no answer at all.

---

## 6. Self-check

1. Four properties of Timsort an interviewer might probe?
2. Why did Python drop `cmp` for `key`? Complexity difference?
3. Multi-key sort, one descending numeric + one ascending string — two ways?
4. `list.sort()` vs `sorted()` — three differences, including the trap.
5. Quickselect vs heap for kth-smallest — decision rule and both complexities.
6. When does counting sort beat Timsort, and why doesn't the Ω(n log n) bound apply?
7. `itertools.groupby` — the trap and two fixes.
8. Name the pattern in ≤ 3 seconds: "max sum of any contiguous window of size k" / "next warmer day" / "min rooms for meetings" / "build order given dependencies" / "kth largest in a stream".
9. Your solution is correct but "too slow" — recite the optimization checklist.
10. Which 5 checkboxes score a drill, and what happens below 4?
11. Which common tools create, drop or hide data silently? Name one trap each for `defaultdict`, `zip` and `insort`.
12. Why does quickselect need O(n) on average, although it works in rounds like quicksort?

<details markdown="1">
<summary><strong>Answers</strong></summary>

**1.** O(n log n) worst case; O(n) on sorted or nearly sorted data, because it finds existing runs; stable, so equal elements keep their order; up to O(n) extra memory for merging.

**2.** `key` is called once per element, n times. `cmp` was called for every comparison, about n · log₂ n times. Both sorts make O(n log n) comparisons, but with `key` these compare ready values in C. `functools.cmp_to_key` remains for orders that exist only between two elements.

**3.** One pass with a tuple key: `key=lambda p: (-p.score, p.name)`. Or two stable passes, least important first: sort by name, then by score with `reverse=True`. The second way also works when the descending field is a string.

**4.** `sorted` accepts any iterable, `sort` only a list. `sorted` returns a new list and leaves the input alone, `sort` changes the list. The trap: `sort` returns `None`, so `xs = xs.sort()` loses the list.

**5.** One question on data in memory that may be reordered: quickselect, O(n) on average, O(n²) worst case. Streams, small k, or repeated questions: a heap of size k, O(n log k) time and O(k) memory. For the kth *smallest*, the heap must give access to the largest of the k kept values.

**6.** When the keys are integers from a small range K: O(n + K). The bound Ω(n log n) counts comparisons: each has two outcomes, and n! orders must be distinguished. Counting sort compares nothing. It uses the key as a position.

**7.** It groups only consecutive equal elements. Sort by the same key first, or collect into a `defaultdict(list)`. Also, each group is an iterator that is used up when you go to the next one.

**8.** Fixed-size sliding window; monotonic stack; min-heap of end times (after sorting by start); topological sort; min-heap of size k.

**9.** Hash map for an inner search; two pointers or binary search if sorted or sortable; sliding window or prefix sums for contiguous ranges; memoize repeated subproblems; heap for K of n; binary search on the answer if the condition is monotonic.

**10.** Pattern named instantly, complexity stated before coding, ran at the first try, edge cases self-tested, narrated throughout. With three or fewer checks, the problem comes back in two days. With four, in a week. With five, it is retired.

**11.** `defaultdict` creates a key when you only read it. `zip` drops the rest of the longer input without an error; `strict=True` prevents that. `insort` looks like O(log n) but moves elements, so it is O(n) per insertion.

**12.** Quicksort continues with both parts, so every round handles all n elements, and there are about log₂ n rounds. Quickselect continues with one part. The sizes shrink like n, n/2, n/4, …, and the sum stays below a constant times n.

</details>

---

## 7. Talking through a problem in the interview

### 7.1 The clock

The six steps from Day 36 (`week6_algorithms/01_complexity_arrays_strings.md` §9) stay the same. This section puts them on a clock, because a mixed drill is mostly a problem of time. For a problem of 20 minutes:

| Minutes | What you do | What the interviewer should hear |
|---|---|---|
| 0–3 | restate, one example, questions | "What should I return if nothing matches? How large is n?" |
| 3–6 | brute force in one sentence, then the pattern | "That recomputes …. A … avoids it. O(n) instead of O(n²)." |
| 6–14 | code, with the invariant | "Before each step, … holds." |
| 14–18 | trace a small input, then the edge cases | "For the empty list …. With duplicates …." |
| 18–20 | complexity, alternatives | "If this came as a stream, I'd …." |

Don't start coding before you have named the pattern and the complexity. And don't stay silent for more than about 20 seconds: say what you are weighing up.

### 7.2 A worked example

*"You get an access log: pairs of user and time in seconds, in no particular order. Find all users who made at least k requests in less than w seconds."*

> **Restate.** "If k is 3 and w is 60, a user with requests at 10, 30 and 65 qualifies, because 65 − 10 = 55. One with 10, 30 and 70 doesn't: exactly 60 is not less than 60."
>
> **Ask.** "Is k at least 1? Does the result need an order? Does the log fit in memory?" *(Yes; sorted by name; yes.)*
>
> **Brute force.** "For each user and each request, count the requests in the following w seconds: O(n²) for one very active user."
>
> **Pattern.** "First group by user, a dict. Then sort each user's times. After sorting, k requests are close together exactly when a request and the one k − 1 places later are less than w apart, because all others lie between them. So I don't even need a moving window with a counter, only a comparison of two positions. O(n log n) for the sorts, O(n) space."

```python
def bursts(log: list[tuple[str, int]], k: int, w: int) -> list[str]:
    times_of: defaultdict[str, list[int]] = defaultdict(list)
    for user, time in log:
        times_of[user].append(time)
    result: list[str] = []
    for user, times in times_of.items():
        times.sort()
        # pair each request with the one k-1 places later; zip stops at the shorter list
        if any(last - first < w for first, last in zip(times, times[k - 1:])):
            result.append(user)
    return sorted(result)


requests = [("ann", 65), ("bob", 10), ("ann", 10), ("bob", 70), ("ann", 30), ("bob", 30), ("cem", 5)]
print(bursts(requests, 3, 60), bursts(requests, 1, 60), bursts([], 3, 60))
```

```text
['ann'] ['ann', 'bob', 'cem'] []
```

> **Trace.** "ann, sorted: 10, 30, 65. The only pair is (10, 65), 55 apart: in. bob: 10, 30, 70, 60 apart: out. cem has one request, `times[2:]` is empty, so `any` gets nothing and returns False. With k = 1 each request is paired with itself, difference 0, so everybody is in. Empty log: empty list."
>
> **Close.** "O(n log n) time, O(n) space. If the log arrives as a live stream, ordered by time, I keep a deque per user, remove times that are w or more seconds old, and check its length: O(1) per request on average, because each time is added once and removed once. That's a rate limiter."

Note what the idioms do here: `defaultdict`, `zip` with a shifted copy, and a lazy `any`. Each removes a place where an index error could hide. And each one was *said*, not only typed.

### 7.3 When you are stuck

Silence is the only wrong move. In this order:

1. Solve a tiny example by hand, and watch what you do. "I looked at the largest element first" is often the algorithm.
2. Ask what your brute force computes repeatedly, and go through the table in §5.2 aloud.
3. Simplify: "What if the list were sorted? What if there were only two groups?" Solve that, then remove the simplification.
4. Take the hint. Interviewers give hints on purpose. "So you mean the order matters. Then I could …" costs little. Ignoring it costs a lot.
5. If time is short, write the brute force cleanly and say what you would improve. Working O(n²) code beats a broken O(n) idea.
