# Day 36 — Big-O, Arrays, Strings, Two Pointers & Sliding Window

> **Why this week exists.** Your interview's coding round was Python-mechanics-heavy (decorators, MRO, palindrome), but many senior loops, at product companies, banks and consultancies alike, also run a dedicated algorithms round. The palindrome you were given *is* a two-pointer problem. This week turns "I can solve it" into "I can solve it, name the pattern, state the complexity, and defend the trade-off". That difference is what a senior interviewer listens for.

**How to use this chapter.** Each section teaches one pattern: the problem it solves, the code, a trace on a small input, and the argument that it is correct. Then come practice problems. For each one, write your own solution first. If you are stuck for five minutes, open the hints and read one at a time. Open the solution last. You can copy any code block into a file: it needs only the standard library.

Three words are used everywhere:

- An **array** is a row of elements stored next to each other, reached by position. In Python it is a `list`.
- A **subarray** (or **substring**, for text) is a piece without gaps: `[3, 4]` is a subarray of `[1, 3, 4, 9]`, and `[1, 4]` is not.
- An **invariant** is a statement that is true before and after every step of a loop. If you can say the invariant, you can explain why the loop is correct, and you find off-by-one errors by checking which line breaks it.

---

## 1. Big-O: the five sentences you must own

### 1.1 The problem: a job that was fast in the test environment

A reconciliation job compares two lists of payment references, ours and the bank's, and reports what is missing on the bank's side:

```python
def missing(ours: list[str], bank: list[str]) -> list[str]:
    return [ref for ref in ours if ref not in bank]
```

With 1,000 references per list it finishes in milliseconds. With 100,000 it runs for minutes. The data grew 100 times and the time grew about 10,000 times. Nothing is wrong with the machine: `ref not in bank` reads the bank list from the start, and that happens once for every one of our references. In the worst case that is 1,000 × 1,000 = 10⁶ comparisons in the first case and 100,000 × 100,000 = 10¹⁰ in the second.

You could have known this before running it. That is the purpose of complexity analysis: **predict how the cost grows when the input grows**, from the code alone.

### 1.2 What the notation says

Count the steps an algorithm makes for an input of size n. Suppose the count is `3n² + 50n + 200`. For n = 10,000 the three parts are 300,000,000, 500,000 and 200. Only the first part matters, and the factor 3 depends on the machine and on what you call a step. So we keep only the shape: **O(n²)**.

Formally, "f(n) is O(g(n))" means that from some size on, f(n) is never more than a constant times g(n). Three symbols belong together:

| Symbol | Meaning | Example for `3n² + 50n + 200` |
|---|---|---|
| O (big-O) | grows **at most** this fast (upper bound) | O(n²); also O(n³), true but useless |
| Ω (omega) | grows **at least** this fast (lower bound) | Ω(n²) |
| Θ (theta) | both: exactly this growth (tight bound) | Θ(n²) |

In interviews people say O and mean the tight bound. Do the same, and know the difference if asked.

A second distinction gets mixed up with the first. **Worst case, average case and best case** say *which input* you are counting for. A search in a list is O(1) in the best case (first element) and O(n) in the worst (absent). Unless you say otherwise, a complexity is understood as the worst case. Two well-known exceptions are quoted as averages: hash table lookup, O(1) on average, and quicksort (split the data around a chosen element, then sort both parts the same way), O(n log n) on average.

**Big-O describes growth, not speed.** For small n, an O(n²) method with cheap steps can beat an O(n log n) method with expensive ones. Python's own sort, called **Timsort**, uses this. It finds pieces that are already in order (*runs*), extends very short runs (up to about 64 elements) with insertion sort (put each element at its place among the earlier ones), which is O(n²) but cheap at that size, and then merges the runs.

### 1.3 How to derive the complexity of code

Four rules cover almost everything:

1. **Steps one after another: add, and keep the largest.** Sort, then scan: O(n log n) + O(n) = O(n log n).
2. **Nested: multiply.** A loop of n around a body of cost m is O(n · m). The body's cost includes hidden loops: `in` on a list, a slice, `sum`, `max`, `sorted`.
3. **Halving is logarithmic.** log₂ n is the number of times you can halve n until 1 is left. 1,000,000 → 500,000 → 250,000 … takes about 20 halvings. The base does not matter in big-O, because changing it is a constant factor.
4. **Different inputs get different letters.** Comparing n of our references with m bank references is O(n · m), not O(n²).

Two results come back all the time:

- **All pairs.** `for i in range(n): for j in range(i + 1, n)` runs (n−1) + (n−2) + … + 1 = n(n−1)/2 times. Drop the ½ and the smaller part: O(n²).
- **Nested loops that are not O(n²).** If the inner loop moves a pointer that never goes back, count how often the pointer can move *in total*. That is the argument for §2, §3 and tomorrow's monotonic stack.

Recursive functions are counted as *number of calls × work per call*. Day 40 (`week6_algorithms/05_recursion_dp_greedy.md` §5) does this in detail.

**Space complexity** is counted the same way, for extra memory beyond the input. A companion `set` is O(n). A few index variables are O(1). The depth of a recursion counts too, because every open call keeps a frame.

### 1.4 The ladder

The times are for n = 10⁶ in plain Python, at roughly 15 to 30 million simple steps per second. They are orders of magnitude, measured or calculated on one ordinary machine.

| Class | Anchor example | n = 10⁶ takes… |
|---|---|---|
| O(1) | dict lookup, `deque.popleft` | well below a microsecond |
| O(log n) | binary search (§5), one operation on a balanced tree (Day 38) | ~20 steps |
| O(n) | a single scan, counting elements with `Counter(xs)` | 0.03–0.1 s |
| O(n log n) | sorting | ~0.15 s for `sorted` on random floats (it runs in C) |
| O(n²) | nested loop over all pairs | 5 × 10¹¹ pairs, about 9 hours |
| O(2ⁿ) | all subsets | hopeless; already n = 40 is 10¹² steps |
| O(n!) | all orderings (permutations) | hopeless; n = 13 is 6 × 10⁹, n = 15 is 10¹² |

(The naive recursive Fibonacci is often given as O(2ⁿ). That is a correct upper bound. The tight growth is about 1.618ⁿ.)

**Why is sorting O(n log n) and not better?** A *comparison sort* learns about the data only by asking "is a < b?". There are n! possible orders of the input, and the algorithm must tell all of them apart. Each answer is yes or no, so k questions separate at most 2ᵏ cases. You need 2ᵏ ≥ n!, so k ≥ log₂(n!), which is about n·log₂ n − 1.44·n. That is the lower bound Ω(n log n). It does not hold for algorithms that do not compare. **Counting sort** counts how often each value occurs and writes the values back in order, O(n + range), useful when the values are small integers. **Radix sort** does this digit by digit.

### 1.5 Amortized cost: `list.append`

`append` has a strange cost profile. A Python list keeps its elements in one block of memory with some spare places. Usually `append` writes into a spare place: O(1). When the block is full, CPython reserves a bigger block and copies all n references: O(n). So is `append` O(1) or O(n)?

**Amortized** cost answers it: take the total cost of a long sequence of operations and divide by their number. The answer depends on how much bigger the new block is.

- *Grow by a fixed 10 places.* A copy happens every 10 appends, and the copies move 10, 20, 30, … elements. For n appends the total is about n²/20. Per append that is n/20: O(n).
- *Grow by a factor.* CPython makes the block about 1/8 larger. Look back from the end: the last copy moved at most n elements, the one before at most 8/9 of that, the one before 8/9 of *that*. The sum n · (1 + 8/9 + (8/9)² + …) is at most 9n. Per append that is at most 9: a constant.

So geometric growth makes the expensive event rare *at the same rate* as it becomes more expensive. Python's `dict` uses the same argument: it moves to a bigger table when it is two thirds full.

Amortized is not the same as average-case. Average-case assumes something about the input. An amortized bound holds for every sequence of appends. A single append can still be slow, which matters if you promise a maximum latency per operation.

> 🎯 **Interview answer — "What does amortized O(1) mean?"**
> "`list.append` is amortized O(1): most appends write into pre-allocated slack space, but occasionally the list is full and CPython reallocates — copying all n elements, O(n). Because capacity grows geometrically (~1.125×), the expensive copies happen rarely enough that the *average* cost per append across any sequence of appends is constant. Same argument for dict resizing."

### 1.6 From the input size to the algorithm

Problem statements give a maximum n. Combined with the speed from §1.4, it tells you which complexity is expected. Assume you have a second or a few:

| n up to | Affordable | Typical tools |
|---|---|---|
| ~20 | O(2ⁿ): 10⁶ steps | try all subsets; backtracking, which builds a solution step by step and undoes bad steps (Day 40) |
| ~3,000 | O(n²): 4.5 × 10⁶ pairs, ~0.3 s | nested loops; dynamic programming, which stores the results of smaller problems (Day 40) |
| ~10⁶ | O(n log n) | sort, heap, binary search, hash map, one scan |
| ~10⁸ and more | O(n) with a tiny constant, or O(log n) | streaming, numpy, a formula instead of a loop |

If the interviewer gives no limit, ask: "How large can the input be?" It is a good question, and the answer is a hint.

### 1.7 What Python's operations cost

| Operation | Cost | Why, and the trap |
|---|---|---|
| `x in list` | O(n) | compares one by one. Inside a loop it makes an accidental O(n²) |
| `x in set` / `x in dict` | O(1) average | goes directly to the slot given by the hash (Day 37). The fix for the line above |
| `list.insert(0, x)` / `pop(0)` | O(n) | every other reference moves one place. `collections.deque` is O(1) at both ends |
| `list.append` / `pop()` | O(1) amortized | works at the end, nothing moves |
| `s += piece` in a loop | up to O(n²) total | each `+` can copy the whole string so far (§4.1). `"".join(parts)` is O(n) |
| `sorted(xs)` | O(n log n) | O(n) if the data is already sorted, because Timsort finds one run |
| `heapq.heapify(xs)` | O(n) | cheaper than n pushes, O(n log n) (Day 37) |
| slicing `xs[a:b]` | O(b−a) time and space | it copies. A slice inside a loop or a recursion is a hidden loop |
| `len(xs)` | O(1) | the length is stored, not counted |

The fix for §1.1 is one line: build `known = set(bank)` first and test `ref not in known`. The cost becomes O(m) to build plus O(n) to test: 200,000 steps instead of 10¹⁰.

### 1.8 The section in one minute

Big-O describes growth rate, not speed. O is an upper bound, Ω a lower bound, Θ both. Worst, average and best case say which input is meant; the default is the worst case. Add sequential steps, multiply nested ones, halving gives log n. Amortized analysis spreads rare expensive operations over the many cheap ones that made them possible: `append` is amortized O(1) because the capacity grows by a factor. Comparison sorting cannot beat n log n; counting and radix sort can, because they do not compare. In Python, look for the hidden loops: `in` on a list, `pop(0)`, slices, string `+=`. Let n choose the budget: 20 → exponential, 3,000 → n², 10⁶ → n log n.

---

## 2. Two pointers — the pattern behind your palindrome

### 2.1 The problem and how to recognise it

You have a **sorted** list of amounts and must find two that add up to a target, for example two partial refunds that explain one chargeback. The brute force tests every pair: O(n²). It ignores that the list is sorted, and unused information is usually where the better algorithm is.

**Two pointers** means keeping two indices into the same sequence and moving them by a rule, so that each move rules out many pairs at once. There are two shapes:

- **Converging:** one index starts at each end and they move towards each other. Signals: *sorted* array and a pair, palindrome, reversing in place.
- **Slow/fast (read/write):** both start at the front and one moves faster. Signals: *in place*, *O(1) extra space*, removing or moving elements.

### 2.2 Converging: pair sum in a sorted array

Start with the smallest and the largest value. If the sum is too small, the only way to increase it is to move the left index. If it is too big, move the right index.

```python
def two_sum_sorted(xs: list[int], target: int) -> tuple[int, int] | None:
    """Return the indices of two elements with this sum, or None. xs is sorted."""
    lo, hi = 0, len(xs) - 1
    while lo < hi:
        s = xs[lo] + xs[hi]
        if s == target:
            return lo, hi
        if s < target:
            lo += 1          # need more: move the left pointer right
        else:
            hi -= 1          # need less: move the right pointer left
    return None


print(two_sum_sorted([1, 3, 4, 6, 8, 11], 10))
```

```text
(2, 3)
```

| Step | lo | hi | sum | decision |
|---|---|---|---|---|
| 1 | 0 (value 1) | 5 (value 11) | 12 | too big, drop 11 |
| 2 | 0 (1) | 4 (8) | 9 | too small, drop 1 |
| 3 | 1 (3) | 4 (8) | 11 | too big, drop 8 |
| 4 | 1 (3) | 3 (6) | 9 | too small, drop 3 |
| 5 | 2 (4) | 3 (6) | 10 | found |

**Why is it safe to drop a value?** In step 1, 11 is too big together with 1, and 1 is the *smallest* value left. So 11 is too big with every other value too, and no pair with 11 can work. The mirrored argument holds for a sum that is too small. The invariant is: *if a solution exists, both of its elements are still inside `[lo, hi]`.* (If the array holds several solutions, the function returns one of them.)

**Complexity.** Each step removes one element from the range, so there are at most n − 1 steps: O(n) time, O(1) space.

**Edge cases and bugs.** Empty and one-element lists: the loop does not start, `None`. `while lo <= hi` is wrong here, because it would allow an element to pair with itself. An unsorted list gives wrong answers without an error. For unsorted data either sort first, O(n log n), and lose the original indices, or use a hash map (Day 37 §1).

The palindrome check is the same shape: compare the two ends, move both inwards, stop at the first difference. The full solution, including skipping punctuation, is in `week2_python/06_coding_drills.md` §2.

### 2.3 Slow/fast: the write pointer

Now remove duplicates from a sorted list **in place**, which means without building a second list. Deleting with `del xs[i]` moves all later elements each time, so many deletions cost O(n²). Instead, read every element once with index `r`, and copy the ones you keep to index `w`, the next free position in the clean front part.

```python
def dedup(xs: list[int]) -> int:
    """Remove duplicates from sorted xs in place. xs[:result] holds the unique values."""
    if not xs:
        return 0
    w = 1                                # next write position; xs[0] is always kept
    for r in range(1, len(xs)):
        if xs[r] != xs[w - 1]:           # different from the last value we kept
            xs[w] = xs[r]
            w += 1
    return w                             # the new logical length


amounts = [1, 1, 2, 2, 3]
n_unique = dedup(amounts)
print(n_unique, amounts[:n_unique], amounts)
```

```text
3 [1, 2, 3] [1, 2, 3, 2, 3]
```

| r | xs[r] | last kept | action | list after | w |
|---|---|---|---|---|---|
| 1 | 1 | 1 | skip | 1 1 2 2 3 | 1 |
| 2 | 2 | 1 | write at 1 | 1 **2** 2 2 3 | 2 |
| 3 | 2 | 2 | skip | 1 2 2 2 3 | 2 |
| 4 | 3 | 2 | write at 2 | 1 2 **3** 2 3 | 3 |

**Invariant:** `xs[:w]` is the correct answer for the elements read so far, and `w <= r`, so a write never destroys an element that was not read yet. The values behind `w` are leftovers. Call `del xs[w:]` if the caller needs a shorter list.

**Complexity:** one pass, O(n) time, O(1) space. **Common bug:** forgetting the empty list, where starting with `w = 1` would return length 1.

### 2.4 Problems

#### Problem 2-A: Move the zeros to the end

Given a list of integers, move all zeros to the end, in place, and keep the order of the other numbers. `[0, 5, 0, 3, 8]` becomes `[5, 3, 8, 0, 0]`. `[0]` stays `[0]`. Aim for one pass and O(1) extra space.

<details markdown="1">
<summary><strong>Hints</strong> (read one, then try again)</summary>

**Hint 1.** Turn the task around: do not move zeros back, move the *non-zero* values forward.

**Hint 2.** Use the write pointer of §2.3: `w` is the next free place behind the non-zero values collected so far.

**Hint 3.** Swap instead of copying. Then the zeros travel to the end without extra work.

</details>

<details markdown="1">
<summary><strong>Solution</strong></summary>

```python
def move_zeros(xs: list[int]) -> None:
    w = 0
    for r in range(len(xs)):
        if xs[r] != 0:
            xs[w], xs[r] = xs[r], xs[w]
            w += 1


sample = [0, 5, 0, 3, 8]
move_zeros(sample)
print(sample)
```

```text
[5, 3, 8, 0, 0]
```

Invariant: `xs[:w]` holds the non-zero values seen so far, in order, and `xs[w:r]` holds only zeros. A swap puts the new non-zero value at `w` and a zero at `r`. O(n) time, O(1) space.

This is the general **partition by a predicate**. Replace `xs[r] != 0` with any condition, for example "payment failed", and the matching elements come first, in their original order. The non-matching elements can change their order among themselves; with zeros you cannot see that.

</details>

#### Problem 2-B: Remove a value in place

Given a list and a value, remove every occurrence in place and return the new length k. The first k places must hold the remaining elements in order; the rest does not matter. `xs = [3, 2, 2, 3], value = 3` returns 2 with `xs[:2] == [2, 2]`. A list that contains only the value returns 0.

<details markdown="1">
<summary><strong>Hints</strong></summary>

**Hint 1.** It is `dedup` with a different condition.

**Hint 2.** Can the first element be removed here? Then where must `w` start?

</details>

<details markdown="1">
<summary><strong>Solution</strong></summary>

```python
def remove_value(xs: list[int], value: int) -> int:
    w = 0                                # 0, because even xs[0] may be removed
    for x in xs:
        if x != value:
            xs[w] = x
            w += 1
    return w
```

Writing to `xs` while iterating over it is safe here because the length does not change and `w` is never ahead of the read position. Removing elements during the iteration (`xs.remove(x)`) is the bug to avoid: the later elements move left and the loop skips one. O(n) time, O(1) space.

In production Python you would write `xs[:] = [x for x in xs if x != value]`, which is also O(n) but uses O(n) temporary memory. Say so, then show the in-place version.

</details>

### 2.5 The section in one minute

Use converging pointers for sorted pairs and palindromes, and a write pointer for "in place, O(1) space". Discard argument for the pair sum: if the smallest remaining value plus the largest is too big, the largest cannot work with anything, so drop it. Each step drops one element: O(n) time, O(1) space, instead of O(n²). Write-pointer invariant: everything before `w` is the finished answer for what has been read. The slow/fast idea on linked lists (cycle detection, finding the middle) is Day 38 (`week6_algorithms/03_linkedlists_trees.md` §1).

---

## 3. Sliding window — subarray/substring problems

### 3.1 The problem and how to recognise it

"What is the highest total volume in any 3 consecutive days?" The direct solution adds 3 numbers for every start day: O(n · k). But two neighbouring windows share all days except two. Adding them up again is wasted work.

A **sliding window** is a pair of indices around a contiguous piece, plus a small summary of what is inside (a sum, a count per character). When the window moves, you *update* the summary instead of computing it again.

The signal is a question about the **longest, shortest, best or number of contiguous** subarrays or substrings that satisfy a condition. "Contiguous" is the important word. If elements may be skipped (a *subsequence*), a window does not help; think of dynamic programming (Day 40).

### 3.2 Fixed size

```python
def max_sum_window(xs: list[int], k: int) -> int:
    """Largest sum of k consecutive elements."""
    if not 0 < k <= len(xs):
        raise ValueError("k must be between 1 and len(xs)")
    cur = best = sum(xs[:k])
    for i in range(k, len(xs)):
        cur += xs[i] - xs[i - k]         # one element enters, one leaves
        best = max(best, cur)
    return best


print(max_sum_window([4, 2, 9, 3, 7], 3))
```

```text
19
```

| i | enters | leaves | window | cur | best |
|---|---|---|---|---|---|
| start | | | 4 2 9 | 15 | 15 |
| 3 | 3 | 4 | 2 9 3 | 14 | 15 |
| 4 | 7 | 2 | 9 3 7 | 19 | 19 |

O(n) time, O(1) space (the first slice copies k elements; `sum(xs[i] for i in range(k))` avoids that). Two bugs are common: subtracting `xs[i - k + 1]`, which is one position too far, and starting with `best = 0`, which is wrong if all values are negative.

### 3.3 Variable size

Now the window size is the answer. Example: the longest substring without a repeated character. The general shape is:

1. Move the right edge one step and add the new element to the summary.
2. **While** the window breaks the rule, remove elements at the left edge.
3. Now the window is valid. Update the answer.

For this problem there is a shortcut. If we remember where each character was last seen, the left edge can jump directly behind the earlier copy.

```python
def longest_unique_substring(s: str) -> int:
    seen: dict[str, int] = {}            # char -> index where it was last seen
    left = best = 0
    for right, ch in enumerate(s):
        if ch in seen and seen[ch] >= left:
            left = seen[ch] + 1          # jump past the earlier copy
        seen[ch] = right
        best = max(best, right - left + 1)
    return best


print(longest_unique_substring("abcabcbb"), longest_unique_substring("abba"))
```

```text
3 2
```

The input `"abba"` shows why the condition `seen[ch] >= left` is there:

| right | ch | seen before | left | window | best |
|---|---|---|---|---|---|
| 0 | a | – | 0 | a | 1 |
| 1 | b | a:0 | 0 | ab | 2 |
| 2 | b | a:0, b:1 | **2** | b | 2 |
| 3 | a | a:0, b:2 | 2 | ba | 2 |

In the last row `a` was seen at index 0, but that copy is already outside the window. Without the check, `left` would go *back* to 1, the window would be `bba`, and the answer would be 3, which is wrong.

The length is `right - left + 1` because both ends are included. Space is O(k) for k different characters.

### 3.4 Why it is correct, and why it is O(n)

**The invariant speech (this is what they're grading):** "The window `[left, right]` is always the largest valid window ending at `right`. Both pointers only move forward, so despite the nested-looking logic it's O(n) — each element enters and leaves the window at most once."

The first sentence gives correctness: the best window ends *somewhere*, and at that position we had it. The second gives the cost. In the version with an inner `while`, the inner loop can run many times for one `right`. But `left` only increases, from 0 to at most n, so the inner loop runs at most n times *over the whole run*. Total: at most 2n moves.

**When does a window not work?** `left` may only move forward if making a window longer can never repair it. For "all characters different" this is true: a window with a duplicate stays invalid whatever you add. For "sum at most K" with **positive** numbers it is also true. With negative numbers it is false: after `[5, 3]` exceeds K = 6, a following `-4` would make it valid again, and you have already moved `left`. Then you need prefix sums (§6).

### 3.5 Recognition table

| Phrase in problem | Pattern |
|---|---|
| "contiguous subarray with sum/at most K distinct…" | variable window (sums: only without negative numbers) |
| "every window of size k" | fixed window |
| "pair in **sorted** array" | converging pointers |
| "in place, O(1) space" | write pointer |
| "anagram/permutation of t inside s" | fixed window + `Counter` diff |

### 3.6 Problems

#### Problem 3-A: Longest substring with at most K distinct characters

Given a string `s` and a number `k`, return the length of the longest substring that contains at most k different characters. `s = "eceba", k = 2` returns 3 (`"ece"`). `k = 0` returns 0.

<details markdown="1">
<summary><strong>Hints</strong></summary>

**Hint 1.** Use the three steps of §3.3. What must the summary contain, so that you know how many different characters are inside?

**Hint 2.** A set is not enough. When `e` leaves the window, is there another `e` inside?

**Hint 3.** Keep a count per character, and delete the key when its count reaches 0. Then `len(counts)` is the number of different characters.

</details>

<details markdown="1">
<summary><strong>Solution</strong></summary>

```python
from collections import defaultdict


def longest_k_distinct(s: str, k: int) -> int:
    counts: defaultdict[str, int] = defaultdict(int)
    left = best = 0
    for right, ch in enumerate(s):
        counts[ch] += 1
        while len(counts) > k:
            out = s[left]
            counts[out] -= 1
            if counts[out] == 0:
                del counts[out]          # otherwise len() counts a character that left
            left += 1
        best = max(best, right - left + 1)
    return best


print(longest_k_distinct("eceba", 2), longest_k_distinct("abc", 0))
```

```text
3 0
```

(`defaultdict(int)` is a dict that creates the value 0 for a missing key, so `+= 1` works the first time.) O(n) time, O(k) space, because the dict never holds more than k + 1 keys. For `k = 0` the `while` empties the window each time and the length is 0.

</details>

#### Problem 3-B: Shortest subarray with a sum of at least the target

All numbers are positive. Return the length of the shortest contiguous subarray whose sum is **at least** `target`, or 0 if there is none. `target = 7, xs = [2, 3, 1, 2, 4, 3]` returns 2 (`[4, 3]`). `target = 100, xs = [1, 2]` returns 0.

<details markdown="1">
<summary><strong>Hints</strong></summary>

**Hint 1.** For "longest", you shrink while the window is *invalid*. What changes for "shortest"?

**Hint 2.** As long as the sum is large enough, try to make the window smaller, and record its length *before* you remove the left element.

</details>

<details markdown="1">
<summary><strong>Solution</strong></summary>

```python
def min_len_at_least(target: int, xs: list[int]) -> int:
    left = total = 0
    best = len(xs) + 1                   # longer than any real window
    for right, x in enumerate(xs):
        total += x
        while total >= target and left <= right:
            best = min(best, right - left + 1)
            total -= xs[left]
            left += 1
    return best if best <= len(xs) else 0


print(min_len_at_least(7, [2, 3, 1, 2, 4, 3]), min_len_at_least(100, [1, 2]))
```

```text
2 0
```

The answer is recorded inside the `while`, because the window is valid there. This is the rule to remember: **longest → record after shrinking; shortest → record while shrinking.** O(n) time, O(1) space.

For **counting** problems ("how many subarrays with …at most…"), shrink as for "longest", then add `right - left + 1`: that is the number of valid windows that end at `right`.

</details>

#### Problem 3-C: Find all anagrams

An **anagram** of a word has the same letters with the same counts, in any order. Given `s` and `t`, return every index where an anagram of `t` starts in `s`. `s = "cbaebabacd", t = "abc"` returns `[0, 6]` (`"cba"` and `"bac"`). If `t` is longer than `s`, return `[]`.

<details markdown="1">
<summary><strong>Hints</strong></summary>

**Hint 1.** Every anagram of `t` has the same length. Which kind of window is that?

**Hint 2.** Compare counts of letters, not sorted strings.

**Hint 3.** Comparing two counters costs up to 26 steps per position. To avoid even that, keep one counter of *differences* and count how many letters are not balanced.

</details>

<details markdown="1">
<summary><strong>Solution</strong></summary>

```python
from collections import Counter


def find_anagrams(s: str, t: str) -> list[int]:
    if not t:
        return []
    diff = Counter(t)                    # letters still needed; negative = too many
    unbalanced = len(diff)               # letters whose difference is not 0
    result: list[int] = []
    for right, ch in enumerate(s):
        for letter, change in ((ch, -1), (s[right - len(t)] if right >= len(t) else "", +1)):
            if not letter:
                continue
            if diff[letter] == 0:
                unbalanced += 1          # was balanced, will not be
            diff[letter] += change
            if diff[letter] == 0:
                unbalanced -= 1
        if unbalanced == 0:
            result.append(right - len(t) + 1)
    return result


print(find_anagrams("cbaebabacd", "abc"), find_anagrams("ab", "abc"))
```

```text
[0, 6] []
```

The inner loop runs at most twice: once for the letter that enters, once for the letter that leaves. When no letter is unbalanced, the window has exactly the letters of `t`. O(n) time, O(1) space for a fixed alphabet.

In the interview, write the simpler version first: keep a `Counter` of the window and compare it with `Counter(t)` at every step. That is O(26 · n), still linear. Then offer this one as the improvement.

</details>

### 3.7 The section in one minute

"Contiguous" plus "longest / shortest / count" means sliding window. Fixed size: add the entering element, subtract the leaving one. Variable size: grow on the right every step, shrink on the left while the rule is broken. Invariant: the window is the largest valid one that ends at `right`. Cost: both edges only move forward, so at most 2n moves, O(n). It needs a rule that a longer window cannot repair. Sums with negative numbers break this, and then you use prefix sums with a hash map.

---

## 4. Strings: what a senior Python answer sounds like

### 4.1 Immutability drives complexity

A Python `str` cannot be changed after it is created. So `s + t` creates a new string and copies both parts. In a loop that adds n small pieces, the copies have length 1, 2, 3, … n, together about n²/2: the textbook accidental O(n²).

The fix is to collect the pieces in a list and join them once. `"".join(parts)` first adds up the lengths, reserves the memory, and copies each piece one time: O(total length). `io.StringIO` is the alternative when code wants a file-like object to write to: `buf.write(piece)` in the loop and `buf.getvalue()` at the end.

A detail an interviewer may raise: if you measure `s += piece` with a local variable, it often looks linear. CPython can extend the string in place when nothing else refers to it. This is an optimisation of one interpreter, and it is easy to lose. With an attribute (`self.text += piece`) it does not apply: 200,000 pieces of 10 characters took about 4 s in one measurement, against 0.004 s for `join`. Write `join`.

### 4.2 Comparing text

- **`casefold()` for caseless comparison.** It is a stronger `lower()`, made for comparing and not for display. German `ß` becomes `ss`.
- **`isalnum()` is Unicode-aware.** It accepts letters and digits of every script, not only a–z and 0–9. You already used both in the palindrome.
- **Unicode normalization.** The letter `é` can be stored as one code point (one Unicode number), or as `e` plus a combining accent. They look the same and are not equal. `unicodedata.normalize("NFC", s)` converts to the composed form.

```python
import unicodedata

print("Straße".casefold() == "STRASSE".casefold(), "Straße".lower() == "STRASSE".lower())
one, two = "caf\u00e9", "cafe\u0301"
print(one == two, unicodedata.normalize("NFC", one) == unicodedata.normalize("NFC", two))
```

```text
True False
False True
```

### 4.3 Finding a substring

The naive search tries every start position and compares up to m characters: O(n · m) for a text of length n and a pattern of length m. The worst case looks like searching `aaaab` in `aaaaaaaa…`.

**Python's `in` and `str.find` are better than that.** Since 3.10, CPython uses the *two-way algorithm* (Crochemore and Perrin) for forward searches when text and pattern are long enough, with linear worst-case time O(n + m). For small inputs it keeps a simpler method with less preparation. So in Python you rarely write your own search. *Say that*, and be ready to explain the idea of **KMP** (Knuth–Morris–Pratt), the classic linear algorithm:

For each prefix of the pattern, compute the length of the longest *proper* prefix (shorter than the whole) that is also its suffix. For the pattern `ababc`:

| prefix | a | ab | aba | abab | ababc |
|---|---|---|---|---|---|
| longest prefix = suffix | 0 | 0 | 1 (`a`) | 2 (`ab`) | 0 |

Now search in `abababc`. The first four characters `abab` match, then the text has `a` where the pattern has `c`. The table says that the last two matched characters, `ab`, are also the first two of the pattern. So the pattern moves on by two, those two count as already matched, and the comparison continues at the *same* text character. The search never goes back in the text, and that is why it is O(n + m).

### 4.4 Problems

#### Problem 4-A: Valid anagram

Given two strings, return `True` if one is an anagram of the other (same characters, same counts). `"listen", "silent"` → `True`. `"rat", "car"` → `False`. `"", ""` → `True`.

<details markdown="1">
<summary><strong>Hints</strong></summary>

**Hint 1.** Sorting both strings works. What does it cost? And do you really need the characters in order?

**Hint 2.** Count up for one string and down for the other.

</details>

<details markdown="1">
<summary><strong>Solution</strong></summary>

`Counter(a) == Counter(b)` is the one-line answer. A `Counter` is a dict from element to count. O(n) time, against O(n log n) for `sorted(a) == sorted(b)`. The manual version:

```python
from collections import defaultdict


def is_anagram(a: str, b: str) -> bool:
    if len(a) != len(b):
        return False
    counts: defaultdict[str, int] = defaultdict(int)
    for ch in a:
        counts[ch] += 1
    for ch in b:
        counts[ch] -= 1
        if counts[ch] < 0:               # b has one more of this character than a
            return False
    return True


print(is_anagram("listen", "silent"), is_anagram("rat", "car"), is_anagram("", ""))
```

```text
True False True
```

Because the lengths are equal, one character that is missing in `b` means another is there too often, so the negative check is enough. O(n) time, O(k) space for k different characters. If the interviewer asks about real text, apply `casefold()` and normalization first.

</details>

#### Problem 4-B: Reverse the words

Reverse the order of the words in a sentence and put exactly one space between them. `"  refund the   order "` → `"order the refund"`. Follow-up: do it in place on a list of characters with single spaces between the words.

<details markdown="1">
<summary><strong>Hints</strong></summary>

**Hint 1.** `s.split()` without an argument splits on any run of whitespace and drops empty parts.

**Hint 2 (follow-up).** Reverse the whole list first. The words are now in the right order, but something is wrong inside each word. Repair it.

</details>

<details markdown="1">
<summary><strong>Solution</strong></summary>

```python
def reverse_words(s: str) -> str:
    return " ".join(s.split()[::-1])     # [::-1] is a reversed copy


def reverse_words_in_place(chars: list[str]) -> None:
    def reverse(lo: int, hi: int) -> None:
        while lo < hi:
            chars[lo], chars[hi] = chars[hi], chars[lo]
            lo, hi = lo + 1, hi - 1

    reverse(0, len(chars) - 1)
    start = 0
    for i in range(len(chars) + 1):
        if i == len(chars) or chars[i] == " ":
            reverse(start, i - 1)        # one word ends before i
            start = i + 1


print(reverse_words("  refund the   order "))
letters = list("refund the order")
reverse_words_in_place(letters)
print("".join(letters))
```

```text
order the refund
order the refund
```

`refund the order` → `redro eht dnufer` → `order the refund`. Both versions are O(n) time. The second uses O(1) extra space, if the characters are already in a mutable list. It matters in C, where a string is a mutable buffer. In Python a `str` must be copied anyway, so the one-liner is the right answer, and *saying so* shows judgment. The loop to `len(chars) + 1` handles the last word, which has no space behind it. Forgetting it is the usual bug.

</details>

### 4.5 The section in one minute

Strings are immutable, so every concatenation can copy: use `"".join`. Compare text with `casefold()`, and normalize if accents matter. Anagram: `Counter(a) == Counter(b)`, O(n). Substring search in CPython is already linear in the worst case for long inputs (two-way algorithm). KMP in one sentence: "precompute for each prefix the longest proper prefix that is also a suffix, so on mismatch you shift by more than one and never re-read the text."

---

## 5. Binary search — the O(log n) workhorse

### 5.1 The problem and how to recognise it

A list of a million settlement timestamps is sorted. Which entries are on or after midnight? A scan reads up to a million values. But one look at the middle element answers for half of the list: if it is before midnight, everything to its left is too. Repeating this takes about log₂ 1,000,000 ≈ 20 steps.

Signals: the input is **sorted**, or the question has the form "**the smallest/largest X such that** …", or the interviewer asks for better than O(n).

The most useful way to think about it: **binary search finds a boundary.** Mark every position with "no" or "yes" for the question `xs[i] >= target`. In a sorted list the marks are `no no no yes yes yes`. You search for the first *yes*.

### 5.2 The template

The search range is **half-open**, `[lo, hi)`: `lo` belongs to it and `hi` does not. This matches Python's `range` and slices.

```python
def bisect_left_manual(xs: list[int], target: int) -> int:
    lo, hi = 0, len(xs)
    while lo < hi:
        mid = (lo + hi) // 2
        if xs[mid] < target:
            lo = mid + 1                 # mid is a "no": the boundary is behind it
        else:
            hi = mid                     # mid is a "yes": it may be the first one
    return lo                            # first index where xs[i] >= target


print(bisect_left_manual([10, 20, 20, 30], 20), bisect_left_manual([10, 20, 20, 30], 99))
```

```text
1 4
```

Trace for target 20:

| lo | hi | mid | xs[mid] | decision |
|---|---|---|---|---|
| 0 | 4 | 2 | 20 | yes → hi = 2 |
| 0 | 2 | 1 | 20 | yes → hi = 1 |
| 0 | 1 | 0 | 10 | no → lo = 1 |
| 1 | 1 | | | stop, answer 1 |

**Invariant:** everything left of `lo` is `< target`, and everything from `hi` on is `>= target`. The unknown part is `[lo, hi)`. When `lo == hi`, nothing is unknown, and `lo` is the boundary. It is also the position where `target` can be inserted to keep the list sorted. If all values are smaller, the result is `len(xs)`. **Check for that before you read `xs[lo]`.**

**It always stops,** because `mid < hi` when `lo < hi`: `hi = mid` makes the range smaller, and so does `lo = mid + 1`. The range halves each time: O(log n) time, O(1) space.

**The classic bugs** come from mixing two styles. `lo = mid` instead of `mid + 1` never ends when `hi = lo + 1`. `hi = mid - 1` in this half-open version can skip the answer. `while lo <= hi` belongs to the closed-interval version. Learn one template and use it for everything.

In real code, use the standard library, **and say you know what it does**: `bisect.bisect_left(xs, t)` returns the first index with a value `>= t`, `bisect.bisect_right(xs, t)` the first index with a value `> t`. Both accept `key=` (since 3.10). `bisect.insort(xs, t)` inserts and keeps the order. The search is O(log n), but the insertion moves elements, so it is O(n).

### 5.3 Binary search on the answer

The senior-level generalisation: the marks `no no yes yes` do not need an array. They can come from a **function**.

*Problem.* A worker has several queues with `piles[i]` items. Each hour it takes one queue and processes at most `speed` items of it. If the queue has fewer, the rest of the hour is lost. What is the smallest speed that empties all queues within `hours`? For `piles = [3, 6, 7, 11], hours = 8` the answer is 4.

For a given speed it is easy to *check* whether the time is enough. And the check is **monotonic**: if speed 5 is enough, every higher speed is enough too. So the speeds 1, 2, 3, … give `no no no yes yes …`, and we search for the first yes.

```python
def min_eating_speed(piles: list[int], hours: int) -> int:
    """Smallest speed that finishes in time. Needs hours >= len(piles)."""
    lo, hi = 1, max(piles)               # at max(piles), every queue takes one hour
    while lo < hi:
        mid = (lo + hi) // 2
        if sum(-(-p // mid) for p in piles) <= hours:   # ceil division
            hi = mid
        else:
            lo = mid + 1
    return lo


print(min_eating_speed([3, 6, 7, 11], 8))
```

```text
4
```

`-(-p // mid)` divides and rounds **up**. `//` always rounds down, and rounding the negative number down is rounding the positive one up: 7 // 3 is 2, and `-(-7 // 3)` is 3.

| lo | hi | speed | hours needed | enough? |
|---|---|---|---|---|
| 1 | 11 | 6 | 1+1+2+2 = 6 | yes → hi = 6 |
| 1 | 6 | 3 | 1+2+3+4 = 10 | no → lo = 4 |
| 4 | 6 | 5 | 1+2+2+3 = 8 | yes → hi = 5 |
| 4 | 5 | 4 | 1+2+2+3 = 8 | yes → hi = 4 |

**Complexity:** (number of candidate answers halved) × (cost of a check) = O(n · log(max pile)). **Edge case:** each queue needs at least one hour. If `hours < len(piles)`, no speed is enough, and the function would wrongly return `max(piles)`. Say this precondition aloud.

The recipe for every problem of this kind: (1) name the answer you search for, (2) write `is_enough(x)`, (3) argue that it is monotonic, (4) choose a `hi` that is certainly enough, (5) use the template.

### 5.4 Problems

#### Problem 5-A: First and last position

Given a sorted list and a target, return the index of its first and its last occurrence, or `(-1, -1)`. O(log n). `[5, 7, 7, 8, 8, 10], 8` → `(3, 4)`. The same list with 6 → `(-1, -1)`.

<details markdown="1">
<summary><strong>Hints</strong></summary>

**Hint 1.** Finding one occurrence and walking left and right is O(n) when all elements are equal.

**Hint 2.** Two boundaries: the first value `>= target`, and the first value `> target`.

</details>

<details markdown="1">
<summary><strong>Solution</strong></summary>

```python
from bisect import bisect_left, bisect_right


def first_last(xs: list[int], target: int) -> tuple[int, int]:
    start = bisect_left(xs, target)
    if start == len(xs) or xs[start] != target:
        return -1, -1
    return start, bisect_right(xs, target) - 1


print(first_last([5, 7, 7, 8, 8, 10], 8), first_last([5, 7, 7, 8, 8, 10], 6), first_last([], 1))
```

```text
(3, 4) (-1, -1) (-1, -1)
```

The test `start == len(xs)` must come first, or an absent large target raises `IndexError`. For your own `bisect_right`, change the comparison in the template from `<` to `<=`. `bisect_right - bisect_left` is the number of occurrences. O(log n) time, O(1) space.

</details>

#### Problem 5-B: Search in a rotated sorted array

A sorted list of different numbers was cut at an unknown place and the two parts were swapped: `[0, 1, 2, 4, 5, 6, 7]` became `[4, 5, 6, 7, 0, 1, 2]`. Return the index of a target or −1, in O(log n). For this list, target 0 → 4 and target 3 → −1.

<details markdown="1">
<summary><strong>Hints</strong></summary>

**Hint 1.** Cut the range at `mid`. The break can be in only one of the two halves. What does that say about the other one?

**Hint 2.** The half without the break is sorted. How do you recognise it? Compare its two ends.

**Hint 3.** For a sorted half you can decide with two comparisons whether the target is inside. If it is not, go to the other half.

</details>

<details markdown="1">
<summary><strong>Solution</strong></summary>

```python
def search_rotated(xs: list[int], target: int) -> int:
    lo, hi = 0, len(xs)
    while lo < hi:
        mid = (lo + hi) // 2
        if xs[mid] == target:
            return mid
        if xs[lo] <= xs[mid]:                    # left half [lo, mid] is sorted
            if xs[lo] <= target < xs[mid]:
                hi = mid
            else:
                lo = mid + 1
        else:                                    # right half [mid, hi) is sorted
            if xs[mid] < target <= xs[hi - 1]:
                lo = mid + 1
            else:
                hi = mid
    return -1


print(search_rotated([4, 5, 6, 7, 0, 1, 2], 0), search_rotated([4, 5, 6, 7, 0, 1, 2], 3))
```

```text
4 -1
```

For target 0: mid = 3 (value 7), the left half 4…7 is sorted and does not contain 0, so lo = 4. Then mid = 5 (value 1), the left half 0…1 is sorted and contains 0, so hi = 5. Then mid = 4: found.

The `<=` in `xs[lo] <= xs[mid]` is needed when the range has one or two elements and `lo == mid`. O(log n) time, O(1) space. With duplicates, the ends can be equal and tell you nothing. In `[1, 0, 1, 1, 1]` the first and the middle value are both 1, so the code takes the left half for sorted and misses the 0. The repair is to move `lo` by one place whenever `xs[lo] == xs[mid]`, and then the worst case becomes O(n).

</details>

#### Problem 5-C: Smallest daily capacity

Batches must be processed in the given order, and a batch cannot be split. Each day you take the next batches as long as their total size stays within the daily capacity. Find the smallest capacity that finishes everything within `days`. `sizes = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], days = 5` → 15 (1–5, 6–7, 8, 9, 10).

<details markdown="1">
<summary><strong>Hints</strong></summary>

**Hint 1.** "Smallest capacity such that": use the recipe of §5.3. Why is the check monotonic?

**Hint 2.** Which capacity is the smallest that can work at all? Which is certainly enough?

**Hint 3.** For a fixed capacity, filling every day as much as possible gives the fewest days.

</details>

<details markdown="1">
<summary><strong>Solution</strong></summary>

```python
def min_capacity(sizes: list[int], days: int) -> int:
    def days_needed(capacity: int) -> int:
        used, room = 1, capacity
        for size in sizes:
            if size > room:              # does not fit today: start a new day
                used += 1
                room = capacity
            room -= size
        return used

    lo, hi = max(sizes), sum(sizes)      # the biggest batch must fit; the sum takes one day
    while lo < hi:
        mid = (lo + hi) // 2
        if days_needed(mid) <= days:
            hi = mid
        else:
            lo = mid + 1
    return lo


print(min_capacity([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 5))
```

```text
15
```

More capacity never needs more days, so the check is monotonic. Starting `lo` at 1 is the common bug: a batch bigger than the capacity would never fit, and `days_needed` would count wrongly. O(n · log(sum of sizes)) time, O(1) space.

</details>

### 5.5 The section in one minute

Binary search finds the boundary between "no" and "yes" in a monotonic sequence. Template: `[lo, hi)`, `while lo < hi`, no → `lo = mid + 1`, yes → `hi = mid`, return `lo`. Invariant: everything left of `lo` is no, everything from `hi` on is yes. The standard library has `bisect_left` (first `>=`) and `bisect_right` (first `>`). "Minimum capacity/speed/days such that…" is binary search on the answer: write the check, argue that it is monotonic, search the range of answers. In a rotated array, one half is always sorted: decide which, and whether the target is in it.

---

## 6. Prefix sums & intervals — two more recognizers

### 6.1 Prefix sums: many range questions on the same data

A dashboard asks again and again for the total volume from day i to day j. Adding the days each time is O(n) per question. Instead, compute the running totals once. Let `P[i]` be the sum of the *first i* elements, so `P[0] = 0`:

```text
index      0   1   2   3
xs         4   2   9   3
P      0   4   6  15  18          sum of xs[1..2] = P[3] - P[1] = 15 - 4 = 11
```

The sum of `xs[i]` to `xs[j]`, both included, is `P[j + 1] - P[i]`: everything up to j, minus everything before i. Preparing costs O(n), and every question afterwards O(1). In Python, `list(itertools.accumulate(xs, initial=0))` builds `P`.

The extra 0 at the front is what makes ranges that start at index 0 work without a special case. If the data changes often, prefix sums are the wrong tool, because one change means updating all later totals.

### 6.2 How many subarrays sum to k?

*Problem.* Count the contiguous subarrays with sum exactly k. Numbers may be negative. `xs = [1, 2, -2, 2], k = 2` → 3: `[2]`, `[2, -2, 2]` and the last `[2]`.

A sliding window fails because of the negative numbers (§3.4). With prefix sums, "a subarray that ends here has sum k" means "**some earlier prefix sum equals total − k**". So walk through the list, keep the running total, and store in a hash map how often each prefix sum has occurred.

```python
from collections import defaultdict


def count_subarrays_sum_k(xs: list[int], k: int) -> int:
    seen: defaultdict[int, int] = defaultdict(int)
    seen[0] = 1                          # the empty prefix
    total = count = 0
    for x in xs:
        total += x
        count += seen[total - k]         # subarrays ending here with sum k
        seen[total] += 1
    return count


print(count_subarrays_sum_k([1, 2, -2, 2], 2))
```

```text
3
```

| x | total | looks for total − 2 | found | count | seen afterwards |
|---|---|---|---|---|---|
| | 0 | | | 0 | {0: 1} |
| 1 | 1 | −1 | 0 | 0 | {0: 1, 1: 1} |
| 2 | 3 | 1 | 1 | 1 | {0: 1, 1: 1, 3: 1} |
| −2 | 1 | −1 | 0 | 1 | {0: 1, 1: 2, 3: 1} |
| 2 | 3 | 1 | **2** | 3 | {0: 1, 1: 2, 3: 2} |

In the last row the prefix sum 1 has occurred twice, so two different start points give sum 2.

O(n) time and O(n) space, against O(n²) for trying all start and end points. **Two bugs:** without `seen[0] = 1`, subarrays that start at index 0 are not counted. And if you store `total` *before* looking up, then for k = 0 every element would match the empty subarray.

### 6.3 Merge intervals

*Problem.* Given intervals such as maintenance windows `(start, end)` in any order, join those that overlap. `(1, 3), (8, 10), (2, 6), (6, 7)` → `(1, 7), (8, 10)`.

After sorting by start, an interval can only overlap with the **last merged** one: all earlier results ended before that one began. So a new interval either extends the last one or opens a new one.

```python
def merge_intervals(intervals: list[tuple[int, int]]) -> list[tuple[int, int]]:
    merged: list[tuple[int, int]] = []
    for start, end in sorted(intervals):             # tuples sort by start, then end
        if merged and start <= merged[-1][1]:
            last_start, last_end = merged[-1]
            merged[-1] = (last_start, max(last_end, end))
        else:
            merged.append((start, end))
    return merged


print(merge_intervals([(1, 3), (8, 10), (2, 6), (6, 7)]), merge_intervals([(1, 9), (2, 3)]))
```

```text
[(1, 7), (8, 10)] [(1, 9)]
```

The second example shows why `max` is needed: the later interval may lie completely inside the earlier one. Ask whether touching intervals such as (2, 6) and (6, 7) count as overlapping. With `<=` they do, with `<` they do not.

O(n log n) time for the sort, O(n) for the pass, O(n) space for the result. **How many rooms do overlapping meetings need?** That needs a heap of end times: Day 37 (`week6_algorithms/02_hashmaps_heaps_stacks.md` §2).

### 6.4 Problem 6-A: Insert an interval

A list of intervals is already sorted and has no overlaps. Insert a new interval, merging where necessary, in O(n) (so without sorting again). `[(1, 2), (4, 5), (6, 8), (10, 12)]` with new `(5, 7)` → `[(1, 2), (4, 8), (10, 12)]`.

<details markdown="1">
<summary><strong>Hints</strong></summary>

**Hint 1.** The existing intervals fall into three groups, in this order: completely before the new one, overlapping it, completely after it.

**Hint 2.** While you are in the middle group, do not append anything. Make the new interval bigger.

</details>

<details markdown="1">
<summary><strong>Solution</strong></summary>

```python
def insert_interval(
    intervals: list[tuple[int, int]], new: tuple[int, int]
) -> list[tuple[int, int]]:
    result: list[tuple[int, int]] = []
    start, end = new
    i = 0
    while i < len(intervals) and intervals[i][1] < start:        # completely before
        result.append(intervals[i])
        i += 1
    while i < len(intervals) and intervals[i][0] <= end:         # overlapping: absorb
        start = min(start, intervals[i][0])
        end = max(end, intervals[i][1])
        i += 1
    result.append((start, end))
    return result + intervals[i:]                                # completely after


print(insert_interval([(1, 2), (4, 5), (6, 8), (10, 12)], (5, 7)), insert_interval([], (1, 2)))
```

```text
[(1, 2), (4, 8), (10, 12)] [(1, 2)]
```

Two intervals overlap when each one starts before the other ends. The first loop has removed all that end too early, so the second loop only checks the start. O(n) time and space. A binary search could find the place in O(log n), but building the new list is O(n) anyway.

</details>

### 6.5 The section in one minute

Many range sums on fixed data: prefix sums, `P[j + 1] - P[i]`, O(n) once and O(1) per question. Count subarrays with sum k: a hash map of earlier prefix sums, look for `total - k`, start with `seen[0] = 1`; works with negatives, O(n). Overlapping intervals: sort by start, compare only with the last merged one, extend with `max`. O(n log n).

---

## 7. Complexity drill — answer before running

```python
def f(xs):
    out = []
    for x in xs:                 # n iterations
        if x in out:             # O(len(out)) list scan!
            continue
        out.append(x)
    return out
```

1. What's the complexity? *(O(n²) — membership on a list.)*
2. The one-line senior fix? *(`list(dict.fromkeys(xs))` — dedup preserving order, O(n); or scan with a companion `set`.)*
3. Why not `set(xs)`? *(loses order — and you should ask whether order matters.)*

`dict.fromkeys(xs)` creates a dict with the elements as keys and `None` as values. A key exists only once, and a dict keeps insertion order. The elements must be hashable.

**Check a claim by doubling.** Double n and compare the times. O(n) doubles, O(n²) becomes four times as slow. For `f` with n different elements, measured on one machine:

| n | `f(xs)` | `list(dict.fromkeys(xs))` |
|---|---|---|
| 4,000 | 32 ms | 0.10 ms |
| 8,000 | 131 ms | 0.20 ms |
| 16,000 | 523 ms | 0.41 ms |

This is also how you find such a problem in production: response time that grows much faster than the data.

Three more. Give time and extra space for each.

```python
def a(n: int) -> int:
    steps = 0
    for _ in range(n):
        k = n
        while k > 1:
            k //= 2
            steps += 1
    return steps


def b(xs: list[int]) -> int:
    return 0 if not xs else xs[0] + b(xs[1:])


def c(s: str) -> int:
    return len({s[i:j] for i in range(len(s)) for j in range(i + 1, len(s) + 1)})
```

<details markdown="1">
<summary><strong>Answers</strong></summary>

**a: O(n log n) time, O(1) space.** The inner loop halves `k`, so it runs log₂ n times, independent of the outer loop.

**b: O(n²) time, O(n²) space.** There are only n calls, but each slice copies the rest: n + (n−1) + … + 1. All slices stay alive until the recursion returns, so they add up in memory as well. It also hits the recursion limit at about 1,000 elements. Pass an index instead of a slice, or use `sum(xs)`.

**c: O(n³) time, O(n³) space in the worst case.** There are n(n+1)/2 substrings, which is O(n²), and each costs up to n characters to copy and hash. The total length of all substrings is about n³/6. People often answer O(n²) and forget the slice.

</details>

---

## 8. Self-check

1. Why is `list.append` amortized O(1), and what does "amortized" mean?
2. Sorting is Ω(n log n) — for what kind of sorts, and what breaks the bound (counting/radix)?
3. Give the two-pointer discard argument for pair-sum on a sorted array.
4. State the sliding-window invariant and why the algorithm is O(n) despite two "loops".
5. Why is string concatenation in a loop O(n²), and what are two fixes?
6. Write `bisect_left` from memory. What does the half-open invariant say at every step?
7. When do you binary-search *the answer* instead of the array? What property must the condition have?
8. Solve subarray-sum-equals-k in O(n). Why does the hash-map-of-prefix-sums trick work with negatives, while sliding window doesn't?
9. `xs[a:b]` — time and space cost?
10. n = 10⁵ and your solution is O(n²). Interviewer says "too slow." What complexity are they fishing for, and what tools usually get you there?
11. In a variable window, when do you record the answer for "longest", and when for "shortest"?

<details markdown="1">
<summary><strong>Answers</strong></summary>

**1.** Amortized means: total cost of a sequence of operations divided by their number. Most appends write into spare capacity, O(1). When the block is full, all n references are copied, but the capacity then grows by a factor (about 1/8), so copies become rarer as they become bigger. All copies together cost at most about 9n for n appends, so the average is constant for every sequence of appends.

**2.** For comparison sorts, which learn only from questions like "is a < b?". k yes/no answers separate at most 2ᵏ of the n! possible orders, so k ≥ log₂(n!) ≈ n log₂ n. Counting sort and radix sort do not compare elements. They use the values as positions, and are O(n + range) or O(digits · n).

**3.** Look at the smallest and the largest remaining value. If their sum is too big, the largest is too big with every other remaining value, so no pair can use it: drop it. If the sum is too small, drop the smallest by the same argument. Each step drops one element, so O(n).

**4.** The window `[left, right]` is the largest valid window that ends at `right`. Both edges only move forward. `left` can move at most n times over the whole run, and so can `right`: at most 2n moves together.

**5.** Strings are immutable, so each `+` copies everything built so far: 1 + 2 + … + n ≈ n²/2 characters. Fixes: collect the parts and `"".join(parts)`, or write into an `io.StringIO`. (CPython sometimes extends the string in place, but do not rely on it.)

**6.** See §5.2. At every step everything left of `lo` is `< target`, and everything from `hi` on is `>= target`. Only `[lo, hi)` is unknown. It ends when `lo == hi`.

**7.** When the question is "the smallest (or largest) X such that a condition holds" and the condition is easy to check for a given X. The condition must be monotonic: once true, it stays true for all larger X (or all smaller X). Then the candidates look like no…no yes…yes, and you search for the boundary.

**8.** Keep the running total and a map with the number of times each prefix sum occurred, starting with `{0: 1}`. For each element add `seen[total - k]` to the count, then store the total. A subarray sum is the difference of two prefix sums, and that is true for any sign. The window needs the rule "longer means larger sum" to decide which edge to move, and negative numbers break this rule.

**9.** O(b − a) time and space: the slice is a new list with copied references. The elements themselves are not copied.

**10.** O(n log n) or O(n): 5 × 10⁹ pairs take about five minutes in plain Python, while n log n is under two million steps. Tools: a hash map or set instead of an inner search, sorting plus two pointers or binary search, a sliding window or prefix sums for contiguous ranges, a heap for "best k".

**11.** Longest: after shrinking, when the window is valid again. Shortest: while shrinking, before each removal, because the window is valid until the removal breaks it.

</details>

---

## 9. Talking through a problem in the interview

### 9.1 The six steps

The interviewer cannot see your thoughts, and scores only what you say and write. Use the same order every time:

1. **Restate** the problem in your own words and give one example.
2. **Ask** about size, sign of the numbers, duplicates, sorted or not, empty input, and what to return if there is no answer.
3. **Brute force** in one sentence, with its complexity. Do not write it unless you are asked to.
4. **Name the wasted work**, and the pattern that avoids it. State the new complexity *before* you code.
5. **Code** and say the invariant when you write the loop.
6. **Trace** a small example by hand, then the edge cases. Close with time and space.

### 9.2 A worked example

*"You get a list with one entry per day: 1 if the payment gateway was healthy, 0 if it had an incident. You may ignore at most k incident days. What is the longest streak of consecutive days?"*

> **Restate.** "For `[1, 0, 1, 1, 0, 1]` with k = 1 I can ignore the zero at index 1 and get days 0 to 3, a streak of 4. Or the zero at index 4, which gives days 2 to 5, also 4."
>
> **Ask.** "Can k be zero? How many days? Is an empty list possible?" *(Yes; up to a million; yes, return 0.)*
>
> **Brute force.** "All start and end days with a zero count is O(n²). For a million days that's too slow, so I'm looking for O(n) or O(n log n)."
>
> **Pattern.** "It asks for the longest *contiguous* range with at most k zeros. If a range has too many zeros, making it longer never repairs it. So a sliding window works. The summary is the number of zeros inside. O(n) time, O(1) space."
>
> **Code, with the invariant.** "At the end of each iteration, the window is the longest valid one that ends at `right`."

```python
def longest_streak(days: list[int], k: int) -> int:
    left = zeros = best = 0
    for right, healthy in enumerate(days):
        if not healthy:
            zeros += 1
        while zeros > k:
            if not days[left]:
                zeros -= 1
            left += 1
        best = max(best, right - left + 1)
    return best


print(longest_streak([1, 0, 1, 1, 0, 1], 1), longest_streak([], 1), longest_streak([0, 0], 0))
```

```text
4 0 0
```

> **Trace.** "Up to index 3 there is one zero, best is 4. At index 4 there are two zeros, so left moves past index 1 to 2. The window is 2 to 4, length 3. At index 5 it is 2 to 5, length 4. Result 4. With k = 0 and only zeros, left moves past right, the length is 0, correct. Empty list: 0."

If you are stuck, say what you are thinking: "It's contiguous, so I'd like a window, but the numbers can be negative, so shrinking isn't safe. Let me think about prefix sums." This is a good minute of an interview, not a bad one.

### 9.3 The answer to have ready

**Q: "How do you approach an algorithm problem you've never seen?"**
→ "Restate it, ask about constraints and edge cases, and let input size pick the complexity budget: 10⁶ elements means O(n log n) or better. Then I pattern-match: contiguous-subarray language suggests sliding window or prefix sums; sorted input suggests two pointers or binary search; 'minimum X such that' with a monotonic condition suggests binary search on the answer. I state the brute force first with its complexity, then improve it — starting from the brute force is deliberate, it proves correctness thinking before optimization."
