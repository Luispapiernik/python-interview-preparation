# Day 41 — Python Interview Idioms, Sorting & The Drill Gauntlet

> **Two candidates solve the same problem. One writes Java-in-Python; the other reaches for `Counter`, `bisect`, `heapq.nlargest`, and tuple sort keys.** The second reads as the senior Python engineer. Today: the idiom arsenal, sorting mastery, and a timed drill gauntlet that mixes the whole week.

---

## 1. Sorting — what you must know beyond `sorted()`

- **Timsort:** hybrid merge/insertion sort. O(n log n) worst, **O(n) on already-sorted or nearly-sorted data** (it detects runs), **stable**, O(n) space. "Why stable matters: sort by name then by department — equal departments keep name order. That's how you do multi-key sorts in passes."
- **`key=` runs once per element** (decorate-sort-undecorate), vs old `cmp` which ran per *comparison*. `functools.cmp_to_key` exists for genuinely relational orders (e.g., "largest number from concatenation": compare `a+b` vs `b+a`).
- **Tuple keys are the multi-sort idiom:** `sorted(people, key=lambda p: (-p.score, p.name))` — score descending, name ascending, one pass. Negation only works for numbers; for strings, two stable passes in reverse priority order.
- **`sorted()` copies (O(n) space, works on any iterable); `list.sort()` mutates in place, returns `None`** — the return-None trap is a beloved quick question.
- **When sorting is the wrong answer:** top-K → heap (Day 37); membership → set; kth-smallest with mutation allowed → quickselect O(n) average — *name* quickselect, implement only if pushed.
- **Beating O(n log n):** counting sort / radix / bucket when keys are small integers — that's why "sort an array of 0s,1s,2s" wants counting or Dutch-flag one-pass, not `sorted`.

---

## 2. The idiom arsenal — one table to rehearse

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
| string building in loop | `"".join(parts)` | O(n) vs O(n²) |

**Comprehension discipline:** one clause, maybe a filter — great. Nested with conditionals — write the loop. Readability *is* a scoring axis. Generator expressions when you only iterate once (`sum(x*x for x in xs)`) — say "no intermediate list" as you type it.

**`itertools.groupby` trap:** groups *consecutive* runs only — sort first or use `defaultdict`. Knowing the trap is worth more than knowing the function.

---

## 3. Quickselect — the one "name-drop algorithm" to actually know

Kth smallest without full sorting: partition (as in quicksort), recurse into the half containing k. **O(n) average** (n + n/2 + n/4 + … = 2n), O(n²) adversarial worst (mitigated by random pivot). When to use over a heap: single query over a mutable in-memory array → quickselect; streaming or repeated queries → heap. That comparison sentence is the actual interview answer; `random.choice` pivot + three-way partition is the implementation if they insist.

---

## 4. The drill gauntlet — 12 problems, timed, out loud

**Rules: 20 min each, narrate the pattern-recognition step first ("this phrase → this pattern"), state complexity before coding, test with your own edge cases after.** These interleave Days 36–40 deliberately — interleaving, not blocking, is what makes recall survive an interview.

### Tier 1 — must be automatic (≤ 10 min each)
1. **Two sum** (unsorted → hash map; sorted → two pointers; say both).
2. **Valid anagram** (`Counter`; follow-up: Unicode? `casefold` first).
3. **Merge intervals** (sort by start; extend-or-append).
4. **Binary search, first ≥ target** (the `[lo, hi)` template, no bugs).
5. **Reverse linked list** (iterative, narrate the pointer dance).
6. **Level-order traversal** (deque + level-freeze idiom).

### Tier 2 — the senior bar (≤ 20 min each)
7. **Longest substring without repeating characters** (variable window + last-seen map).
8. **Top-K frequent** (Counter + nlargest; discuss heap vs sort vs bucket).
9. **Course schedule** (Kahn's; report the cycle ⟺ shortfall argument).
10. **Number of islands** (flood fill; then: "what if the grid doesn't fit in memory?" → row-streaming union-find — it's fine to *discuss* rather than code).
11. **Coin change** (`@cache` top-down; convert to bottom-up on request).
12. **LRU cache** (dict+DLL design speech, `OrderedDict` implementation).

### Tier 3 — stretch (attempt, then study the solution)
13. **Trapping rain water** (two pointers with running maxes — or monotonic stack; explaining *why* both work is staff-level).
14. **Word ladder** (BFS over implicit state graph — the Day 39 closer).
15. **Serialize/deserialize binary tree** (pre-order + "#" + shared iterator).

**Where the answers are:** 1 → Day 37 §1 · 2 → Day 36 §4 · 3 → Day 36 §6 · 4 → Day 36 §5 · 5, 6, 12 → Day 38 · 9, 10 → Day 39 · 7 → Day 36 §3 · 8 → Day 37 §2 · 11 → Day 40 §3. Tier 3 solutions are below — attempt each for 20 minutes first.

<details markdown="1">
<summary><b>Tier 3 solutions</b> (open only after your attempt)</summary>

**13. Trapping rain water — two pointers, O(n) time, O(1) space.** Water above a bar = min(highest bar to its left, highest to its right) − its height. Move the pointer on the *lower* side: that side's running max is the binding limit, because the other side is known to have something at least as tall.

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
    return water            # trap([0,1,0,2,1,0,1,3,2,1,2,1]) == 6
```

**14. Word ladder — BFS over an implicit graph.** Each word is a node; edges connect words one letter apart. BFS gives the shortest transformation; mark words as seen when *enqueued*, not when dequeued, or the queue explodes. O(N · L · 26) for N words of length L.

```python
from collections import deque

def ladder_length(begin: str, end: str, words: list[str]) -> int:
    word_set = set(words)
    if end not in word_set:
        return 0
    queue, seen = deque([(begin, 1)]), {begin}
    while queue:
        word, steps = queue.popleft()
        if word == end:
            return steps
        for i in range(len(word)):
            for c in "abcdefghijklmnopqrstuvwxyz":
                nxt = word[:i] + c + word[i + 1:]
                if nxt in word_set and nxt not in seen:
                    seen.add(nxt)
                    queue.append((nxt, steps + 1))
    return 0                # hit → hot → dot → dog → cog: 5
```

**15. Serialize / deserialize a binary tree — pre-order with null markers.** Pre-order plus an explicit `#` for every missing child makes the encoding unambiguous; deserialization consumes the *same* order from one shared iterator.

```python
def serialize(root) -> str:
    out = []
    def walk(n):
        if n is None:
            out.append("#"); return
        out.append(str(n.val)); walk(n.left); walk(n.right)
    walk(root)
    return ",".join(out)

def deserialize(data: str):
    tokens = iter(data.split(","))
    def build():
        t = next(tokens)
        if t == "#":
            return None
        return Node(int(t), build(), build())     # left subtree is fully consumed before right
    return build()
```

Follow-ups to have ready: recursion depth on a degenerate (linked-list-shaped) tree → iterative version with an explicit stack; BFS level-order encoding as the alternative.

</details>

**Scoring each drill (honest, in your log):** ✅ pattern named instantly / ✅ complexity stated before coding / ✅ compiled first try / ✅ edge cases self-tested / ✅ narrated throughout. Three or fewer checks = the problem goes back into rotation in two days. Five checks = retired. **This log feeds the site's review queue — record it.**

---

## 5. The meta-answers — rehearse these verbatim

**Q: "Why Python for algorithms, given it's slow?"**
→ "Interview algorithms are about complexity class, and Python doesn't change the complexity — O(n²) is slow in every language. What Python gives me is the shortest distance from idea to working code: `Counter`, `heapq`, `bisect`, `deque` are the textbook data structures already debugged. Where constant factors genuinely matter in production, the answer isn't 'abandon Python', it's profile first — then numpy/vectorization, or push the hot loop to C/Rust, which is what the whole scientific stack already does. And I know the specifically-Python costs: `in` on a list is O(n), `pop(0)` is O(n), string concat in a loop is quadratic — so I don't write accidentally-slow code."

**Q: "The interviewer says your working solution is 'too slow.' What now?"**
→ "That sentence is a gift — it means there's a known better complexity. My checklist: Can a hash map eat a nested loop? Is the input sorted, or sortable — two pointers or binary search? Contiguous-subarray language — sliding window or prefix sums? Repeated subproblems — memoize. Only need K of n — heap. 'Minimum X such that P(X)', monotonic — binary search the answer. I say the checklist out loud; even before I find the trick, the interviewer sees a systematic optimizer, not a guesser."

**Q: "How do you test on a whiteboard, with no runtime?"**
→ "I trace by hand with a tiny adversarial input — empty, single element, all-duplicates, the boundary — and I keep a variables table as I step. Off-by-ones live at loop boundaries, so I check the first and last iterations specifically. It's the same habit as reviewing a PR: read the code as the machine, not as the author."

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
