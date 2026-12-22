# Day 36 — Big-O, Arrays, Strings, Two Pointers & Sliding Window

> **Why this week exists.** Your interview's coding round was Python-mechanics-heavy (decorators, MRO, palindrome), but most senior loops — at Swiss product companies, banks and consultancies alike — also run a dedicated algorithms round. The palindrome you were given *is* a two-pointer problem. This week turns "I can solve it" into "I can solve it, name the pattern, state the complexity, and defend the trade-off" — which is the difference between a senior pass and a staff pass.

---

## 1. Big-O: the five sentences you must own

**Big-O describes growth rate, not speed.** An O(n²) algorithm can beat an O(n log n) one for small n (that's why Timsort uses insertion sort on runs < 64). Big-O is worst-case by convention; Big-Θ is tight bound; amortized analysis averages the cost of occasional expensive operations over many cheap ones.

> 🎯 **Interview answer — "What does amortized O(1) mean?"**
> "`list.append` is amortized O(1): most appends write into pre-allocated slack space, but occasionally the list is full and CPython reallocates — copying all n elements, O(n). Because capacity grows geometrically (~1.125×), the expensive copies happen rarely enough that the *average* cost per append across any sequence of appends is constant. Same argument for dict resizing."

**The complexity ladder, with an anchor example for each:**

| Class | Anchor | n = 10⁶ takes… |
|---|---|---|
| O(1) | dict lookup, `deque.popleft` | ns |
| O(log n) | binary search, balanced-tree op | ~20 steps |
| O(n) | single scan, `Counter(s)` | ms |
| O(n log n) | sorting — the floor for comparison sorts | ~20 ms |
| O(n²) | nested loop over pairs, naive substring | ~minutes |
| O(2ⁿ) | subsets, naive Fibonacci | dead by n=40 |
| O(n!) | permutations | dead by n=13 |

**Input-size heuristic for interviews:** n ≤ 20 → exponential/backtracking is fine. n ≤ 3,000 → O(n²) fine. n ≤ 10⁶ → need O(n log n) or better. n ≥ 10⁸ → O(n) or O(log n), often with math instead of iteration.

**Python-specific costs interviewers probe:**

| Operation | Cost | Trap |
|---|---|---|
| `x in list` | O(n) | the classic accidental O(n²): membership test inside a loop |
| `x in set` / `x in dict` | O(1) avg | the fix |
| `list.insert(0, x)` / `pop(0)` | O(n) | use `collections.deque` — O(1) both ends |
| `s += piece` in a loop | O(n²) total | build a list, `"".join(parts)` — O(n) |
| `sorted(xs)` | O(n log n) | Timsort; O(n) on already-sorted data |
| `heapq.heapify(xs)` | O(n) | cheaper than n pushes (O(n log n)) |
| slicing `xs[a:b]` | O(b−a) | it copies — hidden allocation in "O(1)-looking" code |
| `len(xs)` | O(1) | stored, not counted |

---

## 2. Two pointers — the pattern behind your palindrome

**When:** sorted arrays, palindromes, pair-sums, in-place partitioning. **Shape:** indices from both ends converging, or slow/fast from the same end.

**Converging — pair sum in sorted array (O(n) vs brute O(n²)):**

```python
def two_sum_sorted(xs: list[int], target: int) -> tuple[int, int] | None:
    lo, hi = 0, len(xs) - 1
    while lo < hi:
        s = xs[lo] + xs[hi]
        if s == target: return lo, hi
        if s < target: lo += 1      # need more -> move left pointer right
        else: hi -= 1               # need less -> move right pointer left
    return None
```

**Why it works (say this):** the array is sorted, so if the sum is too small, no pair using `xs[lo]` can ever work — we discard it permanently. Each step discards one element: O(n).

**Slow/fast — in-place dedup of sorted array (the write-pointer idiom):**

```python
def dedup(xs: list[int]) -> int:
    w = 1                                # next write position
    for r in range(1, len(xs)):
        if xs[r] != xs[w - 1]:
            xs[w] = xs[r]; w += 1
    return w                             # new logical length
```

Same idiom solves: move zeros to end, remove element in place, partition by predicate. **Slow/fast on linked lists** (cycle detection, find middle) is Day 38.

---

## 3. Sliding window — subarray/substring problems

**When:** "longest/shortest/count of contiguous subarray/substring satisfying X". Two flavors:

**Fixed size k** — maintain a running aggregate, add the entering element, remove the leaving one:

```python
def max_sum_window(xs: list[int], k: int) -> int:
    cur = best = sum(xs[:k])
    for i in range(k, len(xs)):
        cur += xs[i] - xs[i - k]
        best = max(best, cur)
    return best
```

**Variable size** — grow the right edge every step; shrink the left edge *while* the window is invalid:

```python
def longest_unique_substring(s: str) -> int:
    seen: dict[str, int] = {}            # char -> last index
    left = best = 0
    for right, ch in enumerate(s):
        if ch in seen and seen[ch] >= left:
            left = seen[ch] + 1          # jump past the duplicate
        seen[ch] = right
        best = max(best, right - left + 1)
    return best
```

**The invariant speech (this is what they're grading):** "The window `[left, right]` is always the largest valid window ending at `right`. Both pointers only move forward, so despite the nested-looking logic it's O(n) — each element enters and leaves the window at most once."

**Recognition table:**

| Phrase in problem | Pattern |
|---|---|
| "contiguous subarray with sum/at most K distinct…" | variable window |
| "every window of size k" | fixed window |
| "pair in **sorted** array" | converging pointers |
| "in place, O(1) space" | write pointer |
| "anagram/permutation of t inside s" | fixed window + `Counter` diff |

---

## 4. Strings: what a senior Python answer sounds like

- **Immutability drives complexity.** Every `s + t` allocates. Repeated concatenation in a loop is the textbook accidental O(n²); `"".join` or `io.StringIO` is the fix.
- **`casefold()` for caseless comparison** (handles `ß` → `ss`), `isalnum()` is Unicode-aware — you already used both in the palindrome.
- **Anagram check:** `Counter(a) == Counter(b)` — O(n), beats sorting's O(n log n). Under the hood it's a hash-map count-and-compare; be ready to write it manually with `defaultdict(int)`.
- **`str.find` / `in` uses a Crochemore-Perrin (two-way) algorithm** — near O(n+m), so in Python you rarely hand-roll KMP; *say that*, then explain KMP's failure-function idea in one sentence if pushed: "precompute for each prefix the longest proper prefix that is also a suffix, so on mismatch you shift by more than one."

**Reverse words in place-ish (Python version):** `" ".join(s.split()[::-1])` — then note the "real" in-place version (reverse whole array, then reverse each word) matters in C, not Python, and *saying so* shows judgment.

---

## 5. Binary search — the O(log n) workhorse

**The template that avoids off-by-one bugs (half-open interval `[lo, hi)`):**

```python
def bisect_left_manual(xs: list[int], target: int) -> int:
    lo, hi = 0, len(xs)
    while lo < hi:
        mid = (lo + hi) // 2
        if xs[mid] < target: lo = mid + 1
        else: hi = mid
    return lo          # first index where xs[i] >= target
```

**Invariant:** everything left of `lo` is `< target`, everything from `hi` on is `>= target`. Loop ends when they meet — that's the insertion point. `bisect.bisect_left` is the stdlib version; **use it and say you know what it does.**

**Binary search on the answer** — the senior-level generalization: when the question is "minimum capacity/speed/days such that condition holds" and the condition is monotonic, binary-search the *answer space*, not the array:

```python
def min_eating_speed(piles: list[int], hours: int) -> int:
    lo, hi = 1, max(piles)
    while lo < hi:
        mid = (lo + hi) // 2
        if sum(-(-p // mid) for p in piles) <= hours:   # ceil division
            hi = mid
        else:
            lo = mid + 1
    return lo
```

Also: rotated sorted array search (one half is always sorted — decide which, recurse into the right one), first/last occurrence (`bisect_left`/`bisect_right`).

---

## 6. Prefix sums & intervals — two more recognizers

**Prefix sums:** "sum of range [i, j] many times" → precompute `P[i] = xs[0]+…+xs[i-1]`, then `range_sum = P[j+1] - P[i]`. With a hash map of seen prefix sums you get **subarray-sum-equals-k in O(n)** — a top-5 interview question:

```python
def count_subarrays_sum_k(xs: list[int], k: int) -> int:
    from collections import defaultdict
    seen = defaultdict(int); seen[0] = 1
    total = count = 0
    for x in xs:
        total += x
        count += seen[total - k]     # windows ending here with sum k
        seen[total] += 1
    return count
```

**Merge intervals:** sort by start; a new interval either extends the last merged one (`start <= last_end`) or opens a new one. O(n log n) for the sort, O(n) merge. Variants: insert interval, meeting rooms (min heap of end times → Day 37).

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
2. The one-line senior fix? *(`dict.fromkeys(xs)` — dedup preserving order, O(n); or scan with a companion `set`.)*
3. Why not `set(xs)`? *(loses order — and you should ask whether order matters.)*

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

**Q: "How do you approach an algorithm problem you've never seen?"**
→ "Restate it, ask about constraints and edge cases, and let input size pick the complexity budget: 10⁶ elements means O(n log n) or better. Then I pattern-match: contiguous-subarray language suggests sliding window or prefix sums; sorted input suggests two pointers or binary search; 'minimum X such that' with a monotonic condition suggests binary search on the answer. I state the brute force first with its complexity, then improve it — starting from the brute force is deliberate, it proves correctness thinking before optimization."
