# U6 · Algorithms — Practice

> Algorithm rounds reward two things: a correct solution reached by saying your reasoning out loud, and a complexity claim you can defend. `kata.py` gives you both halves of the feedback loop — a brute-force oracle that finds your smallest failing input, and a timing table that tells you whether your "O(n log n)" really is. Every kata here is a payments-flavoured version of a classic, so the stories transfer to system design too.

| | |
|---|---|
| **Chapters** | `week6_algorithms/01_complexity_arrays_strings.md` … `06_python_idioms_drills.md` |
| **Exam** | `exams/EXAM_week6.md` |
| **Practice day** | P6.1 Reconciliation engine, P6.2 Timed mock round |
| **Feeds pypay** | reconciliation matching (proof P10) |
| **Setup** | `python harness/kata.py list`. Standard library only |

**The kata protocol (every drill):** `kata.py show NAME` starts the clock → say the brute force and its complexity out loud → say the better approach and its complexity → write `solve` → `kata.py test` until green (write the first failing case in your evidence file) → `kata.py time` and compare the exponent with your claim → `kata.py done NAME`.

---

## Drills

**Before the first drill.** You need only `practice-lab/` as described in `practice/00_PRACTICE_SYSTEM.md` §4. Create one folder for your solutions and an evidence file for each drill:

```bash
mkdir -p u06
python harness/evidence.py new u06/d6-1 --drill --unit U6 --project D6.1 --title "Prefix sums"
python harness/kata.py list
```

`kata.py list` prints the eight katas with one line each. The six drills use seven of them, and `recon_match` belongs to P6.1.

**The protocol once, with commands.** A **kata** is a small exercise that you repeat until it is easy. A **brute force** solution tries everything: slow, but obviously correct. Here it is the **oracle**, the source of the right answer:

```bash
python harness/kata.py show balance_hits                  # prints the task and starts the clock
python harness/kata.py test balance_hits u06/hits.py      # 300 random cases against the oracle
python harness/kata.py time balance_hits u06/hits.py      # time for growing inputs
python harness/kata.py done balance_hits                  # stops the clock
```

Your file must define a function `solve` with the arguments from the task. With `--func NAME` you test another function, so one file can contain several versions. The other useful options of `test` are `--max-n 25` (larger random inputs, the default is 8) and `--seed 1` (other random cases).

**How to read `time`.** The last line is the **fitted exponent** k in "time grows like nᵏ":

| Printed | Means | When n becomes 10 times larger |
|---|---|---|
| about 0 | constant or logarithmic | almost the same time |
| 0.95–1.05 | linear, O(n) | 10 times |
| 1.05–1.25 | O(n log n), or linear with memory effects | 11 to 18 times |
| about 2 | quadratic, O(n²) | 100 times |

The exponent describes a measurement and doesn't prove a complexity. A linear algorithm often shows 1.1, because large data no longer fits into the CPU's cache. O(n) and O(n log n) can't be separated reliably this way. Quadratic growth is unmistakable.

⚠️ **The chapters of week 6 contain solutions to similar problems.** Try the kata first. If you are stuck for ten minutes, open the hints, and only then the chapter. Then close it and write the code from your head.

**About the numbers below:** they are real runs in a small Linux virtual machine with Python 3.10. Your times will differ, and the exponents should be similar.

### D6.1 — Prefix sums, and the two-pointer trap
- **After:** `week6_algorithms/01_complexity_arrays_strings.md`
- **Time:** 40 min · **Type:** kata · **Tools:** `kata.py` → `balance_hits`
- **Question:** Count sub-arrays summing to k when values can be negative.
- **Predict:** whether a sliding window works here, before writing it.

**Background.** A **sub-array** is a part of a list without gaps. A **sliding window** has two pointers: the right one adds elements, and the left one removes them when the sum is too large. A **prefix sum** is the sum of everything from the start up to a position. The sum of any sub-array is the difference of two prefix sums. (More: `week6_algorithms/01_complexity_arrays_strings.md` §3.4 and §6.2.)

**Do:** write the two-pointer version first and let `kata.py test balance_hits` reject it; then prefix sums + `Counter`.

1. Run `kata.py show balance_hits`. Say the brute force aloud: all pairs (start, end), O(n²).
2. In `hits.py` (in the folder `u06/`), write `two_pointers(deltas, k)`: move the right end, add; while the sum is larger than k and the window has more than one element, remove from the left; count when the sum equals k. Test it with `--func two_pointers`, and write the failing case into the evidence file.
3. Follow the failing case by hand. At which step does the window drop something that it still needs?
4. Write `solve` with prefix sums. Test and time it.

**Record:** the smallest counterexample for the two-pointer version; measured exponent of the final one.

<details markdown="1">
<summary><strong>Expected results and why</strong> (open after running)</summary>

```text
✗ smallest failing case (n=2):
  input:    [0, -3], -3
  expected: 2
  got:      1
```

Both `[0, -3]` and `[-3]` have the sum −3. After the window [0, −3] is counted, the algorithm has no reason to remove the 0, because the sum is not larger than k. So it never sees the shorter one. In general: if all numbers are positive, a longer window always has a larger sum, so you know which pointer to move. With zeros and negative numbers you don't. (If your loop may also empty the window, it finds `[-3]` and misses `[0, -3]`. The answer is wrong in the same way.)

The version with prefix sums: 1.25 ms, 13.9 ms and 142 ms for 10⁴, 10⁵ and 10⁶ elements, exponent 1.03.

</details>

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. Call the prefix sum after element j `s`. A sub-array that ends at j has the sum k exactly if an earlier prefix sum was `s - k`. How many times did it occur?
2. Go through the list once. Keep a `Counter` of the prefix sums so far.
3. The empty prefix counts as well: its sum is 0, before the first element. If the oracle fails you with `[3], 3` (expected 1, got 0), this is missing.
4. The order in the loop matters: update the sum, look up, and only then store.

</details>

**If it doesn't work:** too many hits for k = 0 → you store the current prefix before you look it up, so it finds itself.

**Conclude:** before you use a sliding window, say the condition that makes it correct: here, all numbers are positive, so adding an element always makes the sum larger.

**Say it:** "Sliding windows need monotonic sums — negatives break that. Prefix sums turn 'sum of a range equals k' into 'two prefixes differ by k', which a hash map counts in one pass: O(n)."

### D6.2 — Top k with a heap
- **After:** `week6_algorithms/02_hashmaps_heaps_stacks.md`
- **Time:** 40 min · **Type:** kata · **Tools:** `kata.py` → `top_k_merchants`
- **Question:** Top k merchants by volume with deterministic tie-breaking.
- **Predict:** time at 10⁶ transactions for full sort vs `heapq.nsmallest(k, …)`.

**Background.** A **heap** is a list that is ordered just enough that the smallest element is always first. Adding or removing one costs O(log size). To find the k best of m elements, you need only a heap of size k, and most elements are rejected after one comparison. **Tie-breaking** is the rule for equal values, here the merchant id in ascending order. Without such a rule, two correct programs can give different answers. (More: `week6_algorithms/02_hashmaps_heaps_stacks.md` §2.4.)

**Do:** solve it with a `Counter` + sort; then with a heap of size k; `kata.py time` both (two solution files or `--func`).

1. Write `with_sort(txns, k)` and `with_heap(txns, k)` in `topk.py` (in the folder `u06/`). Test and time both.
2. The kata measures adding up the amounts *and* selecting. To see the selection alone, save this as `select_only.py` (in the folder `u06/`) and complete the two functions:

```python
import random


def make(n: int, rng: random.Random) -> tuple[list[tuple[str, int]], int]:
    return [(f"m{i:07d}", rng.randrange(10**9)) for i in range(n)], 10        # n merchants, k = 10


def full_sort(totals: list[tuple[str, int]], k: int) -> list[tuple[str, int]]:
    raise NotImplementedError


def bounded_heap(totals: list[tuple[str, int]], k: int) -> list[tuple[str, int]]:
    raise NotImplementedError
```

```bash
python harness/bench.py u06/select_only.py -f full_sort -f bounded_heap --sizes 1e4,1e5,1e6
```

**Record:** both timings and exponents; the tie-breaking bug if the oracle found one.

| | 10⁴ | 10⁵ | 10⁶ | exponent |
|---|---|---|---|---|
| kata, sort | | | | |
| kata, heap | | | | |
| selection only, sort | | | | |
| selection only, heap | | | | |

<details markdown="1">
<summary><strong>Expected results and why</strong> (open after running)</summary>

| | 10⁴ | 10⁵ | 10⁶ | exponent |
|---|---|---|---|---|
| kata, sort | 1.07 ms | 14.3 ms | 188 ms | 1.12 |
| kata, heap | 0.92 ms | 10.9 ms | 128 ms | 1.07 |
| selection only, sort | 2.4 ms | 36 ms | 615 ms | 1.21 |
| selection only, heap | 0.8 ms | 7.4 ms | 72 ms | 0.98 |

- In the kata, the difference is small. The million transactions belong to only 100,000 merchants, and adding up the amounts dominates. **Improve the part that costs the time.**
- For the selection alone, the heap is 8.6 times faster at a million, and the distance grows with n.
- **The typical bug:** `heapq.nlargest(k, …, key=lambda x: (x[1], x[0]))` breaks ties in the wrong direction. With the totals m1 = 17, m2 = 20, m3 = 17 it returns m2, m3, m1. `Counter.most_common(k)` fails too: equal totals keep the order in which they first appeared.

</details>

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. "Largest amount first, then smallest id" is one ascending order of the key `(-amount, id)`.
2. `heapq.nsmallest(k, items, key=…)` gives the k smallest in ascending order. With the key above, these are the largest amounts.
3. If the interviewer wants the heap by hand: a min-heap of size k, whose first element is the *worst* of the current best. Then you have to invert the order of the ids, which is hard for strings. Say that, and use `nsmallest`.

</details>

**Conclude:** the heap wins when k is much smaller than the number of candidates. For k close to m, sorting is simpler and just as fast.

**Say it:** "Aggregation is O(n) with a hash map; selecting k of m is O(m log k) with a bounded heap instead of O(m log m) for a sort. If the stream doesn't fit in memory, I aggregate per shard, with all transactions of a merchant in the same shard, and merge the top k of each. If an estimate is enough, a count-min sketch does it in fixed memory." (A **shard** is one part of divided data. A **count-min sketch** is a small table of counters, addressed by several hash functions. It estimates how often something occurred and never gives too low a value.)

### D6.3 — LRU two ways
- **After:** `week6_algorithms/03_linkedlists_trees.md`
- **Time:** 50 min · **Type:** kata · **Tools:** `kata.py` → `lru_cache_ops`
- **Question:** O(1) get/put with LRU eviction.
- **Predict:** time per operation for `OrderedDict` vs your own dict + doubly linked list at 10⁶ ops.

**Background.** A cache has a fixed capacity. **LRU** (least recently used) removes the entry that nobody has used for the longest time. You need two things in O(1): find an entry by its key, and move it to the "just used" end. A dictionary does the first. A **doubly linked list**, in which each node knows its neighbour on both sides, does the second. A **sentinel** is an empty node at each end, so that no real node is ever the first or the last one. (More: `week6_algorithms/03_linkedlists_trees.md` §2.)

**Do:** solve with `OrderedDict.move_to_end` / `popitem(last=False)`; then implement the linked list with sentinel nodes; time both.

1. Write `solve(capacity, ops)` with `OrderedDict`. Test it.
2. **Test it again with larger inputs:** `python harness/kata.py test lru_cache_ops u06/lru.py --max-n 25`. The default size of 8 operations is too small to find one common bug.
3. Write `linked(capacity, ops)` with a class `Node` (`key`, `value`, `prev`, `next`) and a class `LRU` with `get` and `put`. Draw the four pointer changes for "insert before the tail" on paper first.
4. Test with `--func linked --max-n 25`, then time both.

**Record:** the two timings; the first bug the oracle found in the linked-list version.

<details markdown="1">
<summary><strong>Expected results and why</strong> (open after running)</summary>

| | 10⁴ | 10⁵ | 10⁶ | per operation | exponent |
|---|---|---|---|---|---|
| `OrderedDict` | 1.27 ms | 13.2 ms | 124 ms | 0.12 µs | 0.99 |
| own linked list | 3.06 ms | 31.3 ms | 308 ms | 0.31 µs | 1.00 |

Both are linear for n operations, so O(1) for each. The version in Python is 2.5 times slower, because `OrderedDict` does the same pointer work in C.

**The bug that the default test misses:** `put` on an existing key updates the value but doesn't mark it as recently used. (`OrderedDict` keeps the old position in this case.) A version without `move_to_end` in `put` passes all 300 default cases. With `--max-n 25` it fails with a case of seven operations. A green test means "no error found in these inputs". So ask which inputs your test never generates.

</details>

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. Two small methods are enough: `_remove(node)` and `_append(node)`. "Move to the end" is one after the other.
2. The node must store its **key**. When you evict it, you have to delete it from the dictionary too.
3. `head.next` is the least recently used node, `tail.prev` the most recent one.
4. `put` of an existing key never evicts anything.

</details>

**If it doesn't work:** `KeyError` when evicting → the node was removed from the list but not from the dictionary, or the other way round. An endless loop → a `next` pointer refers to its own node; print the list from head to tail after each operation.

**Conclude:** the interview wants the linked list, and production wants `OrderedDict` or `functools.lru_cache`. Say both.

**Say it:** "The hash map finds the node, the doubly linked list moves it to the front in O(1). In Python I'd use `OrderedDict`, which is exactly that structure in C — and I can explain what it does underneath."

### D6.4 — Deployment order (topological sort)
- **After:** `week6_algorithms/04_graphs.md`
- **Time:** 45 min · **Type:** kata · **Tools:** `kata.py` → `deploy_order`
- **Question:** Order services by dependencies, smallest name first, `None` on a cycle.
- **Predict:** the complexity of Kahn's algorithm with a heap, and what breaks if you use a plain list as the ready set.

**Background.** Services and their dependencies form a **directed graph**: V nodes (services) and E edges (dependencies). A **topological order** is a sequence in which every service comes after everything it depends on. It exists only if there is no **cycle**. **Kahn's algorithm** counts for each node how many dependencies are still open. It takes a node with zero, removes it, and lowers the count of its followers. (More: `week6_algorithms/04_graphs.md` §3.)

**Do:** Kahn + `heapq`; `kata.py test`, then `time`. Bonus: return the cycle itself with DFS colouring.

1. Write `with_queue`: the ready nodes in a plain list, first in, first out. Test it, and read what the oracle rejects.
2. Write `with_min`: the same, but take `min(ready)` from the list each time. Test and time it. The largest size needs about half a minute, because the measurement is repeated three times.
3. Write `solve` with a heap. Test and time it.
4. Bonus: `find_cycle(services, deps)` with three colours: white = not visited, grey = on the current path, black = finished. An edge to a grey node closes a cycle.

**Record:** exponent at 10⁵ services; any failing case.

| Ready set | correct? | 10³ | 10⁴ | 10⁵ | exponent |
|---|---|---|---|---|---|
| list, first in first out | | | | | |
| list with `min` | | | | | |
| heap | | | | | |

<details markdown="1">
<summary><strong>Expected results and why</strong> (open after running)</summary>

| Ready set | correct? | 10³ | 10⁴ | 10⁵ | exponent |
|---|---|---|---|---|---|
| list, first in first out | no | – | – | – | – |
| list with `min` | yes | 1.6 ms | 115 ms | 11.2 s | 1.92 |
| heap | yes | 0.63 ms | 8.0 ms | 147 ms | 1.19 |

- **The plain list** gives a valid deployment order, but not the smallest name first. It fails with three or four services, for example with `0, 3, 1, 2` where `0, 1, 3, 2` is expected. (The order of the dependencies changes from run to run, so your failing case will differ.) For a deployment both are correct. For a test or a reproducible build you want one fixed answer.
- **`min` on a list** walks through all ready nodes for each step. Many nodes are ready at the same time here, so it is quadratic. At 10⁵ the heap is 76 times faster.
- **The complexity of the heap version:** each node enters and leaves the heap once, O(V log V), and each edge is visited once, O(E). That is within the usual O((V + E) log V).

</details>

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. Build two dictionaries in one pass: `followers[a]` as a list, and `open_dependencies[b]` as a number. Give every service an entry, also those without any dependency.
2. The start of the heap is every service with 0 open dependencies.
3. How do you notice a cycle? Its nodes never reach zero. Compare the length of the result with the number of services.

</details>

**If it doesn't work:** the result is correct but slow at 10⁵ → you search in the list `deps` inside the loop; that is O(V × E).

**Conclude:** the ready set decides both the order and the complexity. The rest of the algorithm stays the same.

**Say it:** "Kahn's algorithm repeatedly takes a node with no incoming edges; a heap makes the order deterministic at O((V+E) log V). If nodes remain at the end, there's a cycle."

### D6.5 — When greedy is wrong
- **After:** `week6_algorithms/05_recursion_dp_greedy.md`
- **Time:** 45 min · **Type:** kata · **Tools:** `kata.py` → `min_notes`
- **Question:** Fewest coins for an amount, for arbitrary denominations.
- **Predict:** whether greedy is right for CHF and for [1, 3, 4].

**Background.** A **greedy** algorithm takes the best-looking step each time and never goes back: here, always the largest coin that fits. **Dynamic programming** (DP) solves all smaller problems first, stores the results, and builds the answer from them. A coin system is **canonical** if greedy is optimal for every amount. (More: `week6_algorithms/05_recursion_dp_greedy.md` §3.3 and §4.4.)

**Do:** greedy first — read the oracle's counterexample; then bottom-up DP; time it.

1. Write `greedy(amount, denoms)` in `notes.py` (in the folder `u06/`), and test it with `--func greedy`.
2. Write a loop that compares `greedy` with your DP for [1, 3, 4] and all amounts from 1 to 12, and for Swiss coins (5, 10, 20, 50, 100, 200, 500 rappen) and all amounts up to CHF 20.
3. Write `solve` bottom-up, and test it.
4. Time it with `bench.py`, not with `kata.py time`. The kata generator chooses a *random* amount up to 3 × n and a random coin system for each size, so its rows can't be compared with each other. Save this as `notes_bench.py`, next to it:

```python
import random

from notes import solve


def make(n: int, rng: random.Random) -> tuple[int, tuple[int, ...]]:
    return n, (1, 3, 4)                             # the amount is exactly n


def dp(amount: int, denoms: tuple[int, ...]) -> int:
    return solve(amount, denoms)
```

```bash
python harness/bench.py u06/notes_bench.py -f dp --sizes 1e3,1e4,1e5
```

**Record:** the counterexample; DP exponent in `amount`.

<details markdown="1">
<summary><strong>Expected results and why</strong> (open after running)</summary>

- **The oracle's first counterexample** is amount 11 with (3, 5): expected 3, got −1. Greedy takes 5 + 5, has 1 left and gives up, although 5 + 3 + 3 works. So greedy can fail in two ways: too many coins, or no solution at all.
- **With [1, 3, 4]**, greedy is wrong for the amounts 6 (3 coins instead of 2) and 10 (4 instead of 3), and right for the others up to 12. A few examples by hand would easily have missed it.
- **Swiss coins:** no difference for any amount up to CHF 20.
- **DP:** 0.2 ms, 2.3 ms and 24 ms for the amounts 10³, 10⁴ and 10⁵, exponent 1.03. With seven denominations instead of three it needs 38 ms at 10⁵.

"Linear in the amount" sounds better than it is. An amount of CHF 1,000,000 in rappen means 10⁸ steps, although the number has only nine digits. This is called **pseudo-polynomial**: the time grows with the value of the number, not with the length of the input.

</details>

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. `best[a]` = fewest coins for the amount a. Start with `best[0] = 0`.
2. The last coin of an optimal solution is one of the denominations d. What remains is `a - d`, and that must be solved optimally as well.
3. Use a very large number (`float("inf")`) for "impossible", and turn it into −1 only at the end.

</details>

**Conclude:** greedy needs a proof, or an exchange argument, or a complete test. "It worked for my examples" is none of these.

**Say it:** "Greedy works only for canonical coin systems like CHF; for [1, 3, 4] it gives 3 coins for 6 where 2 suffice. The DP over amounts is O(amount × denominations) and always right."

### D6.6 — Idioms with a measurable cost
- **After:** `week6_algorithms/06_python_idioms_drills.md`
- **Time:** 40 min · **Type:** kata + bench · **Tools:** `kata.py` → `rate_limit_log`, `merge_windows`; `bench.py`
- **Question:** Which "harmless" Python idioms change the complexity?
- **Predict:** the exponent of a sliding-window limiter using `list.pop(0)` vs `deque.popleft()`.

**Background.** A Python list is one block of pointers side by side. Removing the first element moves all the others one place to the left. A `deque` (double-ended queue) is a chain of small blocks and can remove at both ends without moving anything. `x in some_list` compares element by element, and `x in some_set` calculates one hash. A **sliding-window limiter** stores the times of the accepted requests and forgets those that are older than the window. (More: `week6_algorithms/02_hashmaps_heaps_stacks.md` §4.1 and `week6_algorithms/01_complexity_arrays_strings.md` §1.7.)

**Do**

1. Solve `rate_limit_log` with a list and `pop(0)`, then with `deque`; `kata.py time` both. Put `with_pop0` and `with_deque` into `limiter.py` (in the folder `u06/`). You will probably see **no difference**. Find out why before you continue: how many elements can the list contain? Look at the values of `limit` in `harness/katas/rate_limit_log.py`.
2. Now measure with a large limit. Save this as `limiter_bench.py`, next to it:

```python
import random

from limiter import with_deque, with_pop0


def make(n: int, rng: random.Random) -> tuple[list[int], int, int]:
    return list(range(2 * n)), n, n                 # one request per ms, limit n, window n ms
```

```bash
python harness/bench.py u06/limiter_bench.py -f with_pop0 -f with_deque --sizes 1e4,2e4,4e4,8e4
```

3. Solve `merge_windows` (sort + sweep).
4. `bench.py` membership test `x in list` vs `x in set` at 10³…10⁵. Let `make` return the list, the set, and 1,000 random values to look up, half of which don't exist. Both functions take these three arguments and count the hits:

```bash
python harness/bench.py u06/membership.py -f in_list -f in_set --sizes 1e3,1e4,1e5
```

**Record:** the exponents.

| Measurement | version A | version B |
|---|---|---|
| limiter, kata sizes (limit 1–4): `pop(0)` / `deque` | | |
| limiter, large limit: `pop(0)` / `deque` | | |
| membership: list / set | | |
| `merge_windows` | | – |

<details markdown="1">
<summary><strong>Expected results and why</strong> (open after running)</summary>

| Measurement | version A | version B |
|---|---|---|
| limiter, kata sizes | `pop(0)`: 135 ms at 10⁶, n^1.03 | `deque`: 126 ms, n^1.02 |
| limiter, large limit | `pop(0)`: 1.11 s at 80,000, **n^2.06** | `deque`: 18.7 ms, n^1.01 |
| 1,000 lookups in 10⁵ elements | list: 308 ms, n^1.00 | set: 0.05 ms, n^0.08 |
| `merge_windows` | 796 ms at 10⁶, n^1.22 | – |

- **The kata alone would teach you the wrong thing.** Its limits are between 1 and 4, so the list never has more than four elements, and moving three pointers costs nothing. The cost of `pop(0)` depends on the length of *this list*, not on the number of requests.
- **With a limit of n,** the list has n elements, and each request of the second half removes one: n × n movements. A limiter with "5 requests per minute" is fine with a list. One with "100,000 per hour" isn't.
- **`merge_windows`:** the sort is O(n log n), and the sweep O(n). The typical error is `(start, new_end)` instead of `max(old_end, new_end)`: for `[(3, 3), (0, 5)]` it returns `(0, 3)`.

</details>

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. The limiter: remove from the left while the oldest time is `<= t - window`. Then compare the length with `limit`. Only accepted requests are stored.
2. `merge_windows`: sort by start. Compare each window with the *last one in the result*. Touching windows merge, so the comparison is `<=`.
3. The question from the kata, "is time t inside any window?" for a million queries: after merging, the windows are sorted and don't overlap. `bisect` finds the last start ≤ t in O(log n), and one comparison with its end answers the question.

</details>

**Conclude:** know the cost of each built-in, and ask with *which size* it is paid. Choose the test data so that this size grows.

**Say it:** "`list.pop(0)` shifts every element that stays in the list, so with a large limit my limiter went quadratic, and with a limit of five it made no difference. `deque` pops from both ends in O(1). I know the cost of the built-ins I lean on, and which size it depends on."

---

## Practice day

### P6.1 — The reconciliation engine
- **Type:** build + failure-first · **Time:** 150 min · **Tools:** `datagen.py recon`, `kata.py` → `recon_match`, `bench.py`
- **Question:** "Design and implement reconciliation between the bank statement and our ledger." (A real interview question at payment companies — and proof P10.)
- **Hypothesis to write first:** precision and recall of an exact-match-only reconciler on the generated day; time of the naive O(n·m) matcher at 100 000 lines.

**Background.** Your **ledger** says which payments you expect. The **bank statement** says what arrived. **Reconciliation** finds for each bank line the ledger entries that belong to it, and explains everything that is left. Real data doesn't fit exactly: money arrives a day later, the acquirer has already taken its fee, one credit covers three payments, a file contains a line twice.

Two numbers describe the quality. **Precision** is the share of your matches that are correct. **Recall** is the share of the true matches that you found. In reconciliation a wrong match is worse than a missing one. A person looks at a missing match, but a wrong match hides two errors. (More: `domain/01_card_payments.md` §8, "Reconciliation — three-way".)

**Prepare** (15 min)

1. Create the project folder with its evidence file, and write Question and Hypothesis. All your programs go into it: `recon.py`, `score.py` and the reports. Then warm up with the kata `recon_match` (exact amount and reference, date ± 1 day). Aim for O(n + m).

```bash
python harness/evidence.py new p6-1-recon --unit U6 --project P6.1 --title "The reconciliation engine"
python harness/kata.py show recon_match
```

2. Create the data in several sizes. The same `--seed` always gives the same data:

```bash
for n in 2000 5000 20000 100000; do python harness/datagen.py recon --n $n --seed 7 --out data/recon-$n; done
```

3. Look at the files, but don't read `answer_key.json`:

| File | Columns |
|---|---|
| `ledger.csv` | `id`, `date`, `amount_cents`, `currency`, `reference`, `kind` |
| `bank.csv` | `id`, `booking_date`, `value_date`, `amount_cents`, `currency`, `reference`, `description` |

The generator prints how often each case occurs. The eight cases are: `exact`; `date_shift` (the bank is one or two days later); `fee_netted` (the bank amount is smaller by a fee); `missing_in_bank`; `missing_in_ledger`; `duplicate_in_bank` (the same line twice); `split` (one bank line for two or three ledger entries with the same reference); `reference_noise` (spaces and small letters in the reference).

**Build the wrong way** (20 min). `data/recon-100000` is the full day. Write `recon.py`, which takes a data folder and the name of the report: `python p6-1-recon/recon.py data/recon-2000 p6-1-recon/naive-2000.json`. For each bank line, scan the ledger from the start for the same amount and reference, and take the first hit (nested loops). Ignore the date, and don't remember which entries are already matched. Report matched / unmatched. **Don't open `answer_key.json` yet.**

Let all versions write the same format, so that one scoring program fits all. `matches` contains pairs of a bank id and a ledger id. A split gives several pairs with the same bank id:

```json
{
  "matches": [["B000001", "L000001", "exact"], ["B000010", "L000011", "split"], ["B000010", "L000012", "split"]],
  "exceptions": [["B000044", "missing_in_ledger"], ["L000120", "missing_in_bank"], ["B000391", "duplicate_in_bank"]]
}
```

**Break it** (25 min). Time the matching (without reading the files, with `time.perf_counter()`) on the folders for 2,000, 5,000 and 20,000. Stop at the first run over two minutes and extrapolate to 100,000 from the growth (that extrapolation *is* the evidence). Then score the run with 20,000: `python p6-1-recon/score.py data/recon-20000/answer_key.json p6-1-recon/naive-20000.json`. Write `score.py` yourself: precision over all matches, and recall in total and per category.

The structure of the answer key, which you need for `score.py`. `cases` contains for each category a list, and each element has these ids:

| Category | Element |
|---|---|
| `exact`, `date_shift`, `reference_noise` | `[bank, ledger]` |
| `fee_netted` | `[bank, ledger, fee in cents]` |
| `split` | `[bank, ledger, ledger]` or with a third ledger id |
| `duplicate_in_bank` | `[bank, bank, ledger]` |
| `missing_in_bank` | `[ledger]` |
| `missing_in_ledger` | `[bank]` |

⚠️ With a duplicate, the two bank lines are identical, so nobody can say which one is "the real one". Accept a match with either of them, but only one. The other one belongs to the exceptions. If you insist on the first id, a perfect matcher gets only about 98%.

The extrapolation for a quadratic algorithm: time(100,000) = time(20,000) × (100,000 / 20,000)² = 25 × time(20,000).

**Decisions you make live**

1. Index structure: hash by (amount, normalized reference)? By reference only, then amount tolerance?
2. Normalization rules for references (case, spaces) — and the risk of false matches.
3. Date tolerance window (±1, ±2 days?) — check it against the `date_shift` cases.
4. Fees netted by the acquirer: match on reference with `bank ≤ ledger` and record the difference as a fee posting? Within what bound?
5. Splits: one bank line = several ledger entries with the same reference. Subset-sum is NP-hard in general — what's your bounded approach (same reference group, ≤ 3 items)?
6. Duplicates in the bank file: how you detect and report them rather than matching them twice.

**Subset sum** is the problem of finding numbers in a list that add up to a given total. **NP-hard** means that no fast general method is known; the number of combinations doubles with every additional number.

**Fix and re-measure** (75 min). Multi-pass matcher (exact → normalized → date-tolerant → fee-netted → split → leftovers as exceptions). Score after each pass on `data/recon-20000`. Time the final version at 100,000, and at 10⁶ lines if memory allows (create the folder with `--n 1000000`).

```text
by_reference = ledger entries grouped by normalized reference
open_lines   = all bank lines
for each pass, from strict to tolerant:
    for each line in open_lines:
        candidates = unused entries in by_reference[normalized reference] that satisfy the rule of this pass
        exactly one, or a clear best one → match it, mark the entry as used, remember the name of the pass
        none                              → the line stays open
everything still open → exceptions with a reason
```

**Record**

| Version | matches | precision | recall | time at 20,000 | time at 100,000 | exponent |
|---|---|---|---|---|---|---|
| naive | | | | | (extrapolated) | |
| pass 1: exact, same day | | | | | | |
| + 2: normalized reference | | | | | | |
| + 3: date tolerance | | | | | | |
| + 4: fee | | | | | | |
| + 5: split, duplicates | | | | | | |

<details markdown="1">
<summary><strong>Expected results and why</strong> (open after scoring)</summary>

Real runs with `--n 20000 --seed 7`: 19,628 bank lines, 20,718 ledger entries, 19,721 true pairs (a split counts once per ledger entry). A duplicate counts as correct with either line:

| Version | matches | precision | recall |
|---|---|---|---|
| naive: amount and reference | 16,096 | 96.1% | 78.4% |
| pass 1: also the same day | 13,102 | 100% | 66.4% |
| + 2 | 13,714 | 100% | 69.5% |
| + 3 | 16,083 | 100% | 81.6% |
| + 4 | 17,280 | 100% | 87.6% |
| + 5 | 19,721 | 100% | 100% |

- **The errors of the naive version** are the 625 duplicates: it matches both bank lines to the same ledger entry, because it doesn't mark entries as used. In the books, money that arrived once would be counted twice.
- **It finds the date shifts,** because it ignores the date. That looks good here and is a risk in real data: the same customer pays the same amount every month.
- **It can't find** noise, fees and splits, 2,780 bank lines in total.

| Lines | naive | multi-pass |
|---|---|---|
| 2,000 | 0.06 s | 0.004 s |
| 5,000 | 0.36 s | 0.009 s |
| 20,000 | 5.7 s | 0.04 s |
| 100,000 | extrapolated 142 s, measured 141 s | 0.37 s |
| 1,000,000 | extrapolated 3.9 hours | 5.4 s |

The exponent of the naive version is about 2. The times are without reading the files.

⚠️ **100% is a property of this data, not of your matcher.** The generator gives each case its own random reference, so two payments never share one by accident. Real references are missing, cut off or typed by hand. Then you need candidates by amount and date, and suddenly there are several. The honest answer in that case is an exception for a human, not a guess.

</details>

<details markdown="1">
<summary><strong>Model answers for the decisions</strong> (open after writing yours)</summary>

1. By normalized reference. The group is small, and all later rules (amount, date, fee, split) can look inside it. An index with the amount in the key would help the exact pass only.
2. Remove spaces, use capital letters, and nothing more. Each additional rule ("ignore zeros", "take the last eight digits") makes different references equal. Match on the original text first, then on the normalized one, and record which rule was used.
3. The bank is never earlier than the ledger in this data, and at most two days later. So 0 to +2 days. In real life count bank working days: Friday to Tuesday is four calendar days.
4. Yes, with a bound that comes from the contract, for example at most 2% (the generator uses 1.2% to 1.8%). Record the difference as a separate posting to "acquirer fees". Without a bound, a partial payment looks like a payment with a high fee.
5. First test whether the *whole* group adds up. If not, try pairs and triples with `itertools.combinations`: ten entries have 45 pairs and 120 triples. Above a fixed group size, give up and report an exception.
6. Same normalized reference, amount and date, and no unused ledger entry left → `duplicate_in_bank`. Never delete it silently: it may be a real second payment by the customer, which has to be paid back.

</details>

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. Start with `load(folder)` and `score.py`. With a working score, each pass becomes a small step with a visible result.
2. Keep amounts as `int`. `date.fromisoformat(text).toordinal()` turns a date into a day number, and differences become simple subtractions.
3. The order of the passes matters. If the fee pass runs before the split pass, a split line can't be confused, because its amount is *larger* than each single entry. But if a group has several entries, let the fee pass skip it.
4. Score each category separately: for all pairs of the category in the answer key, how many are in your report? For precision, ask for each of your pairs whether it is in the set of all true pairs.

</details>

**Failure cases to provoke:** run the matcher twice on the same day (does it book twice?); add a ledger entry with the same reference and amount one month later; remove the reference from 1% of the bank lines and see what your report says.

**If it doesn't work:** recall is stuck at about 87.6% → the splits are missing. Precision is slightly below 100% → you insist on the first id of a duplicate, see above. The fast version is quadratic after all → you use `entry in used_list`; make it a set.

**Done when**

- [ ] Precision/recall per category, naive vs final
- [ ] Times and exponents for naive (measured + extrapolated) and final (measured up to 100 k)
- [ ] An exceptions report a human could work through (what's missing, why)
- [ ] `evidence.py check` passes

A good exceptions report has one line per open case: category, both ids if there are two, date, amount, reference, age in days, and a suggested next step. Sort it by amount, and print the total per category at the top.

**Say it:** "I match in passes, from strict to tolerant: exact, normalized reference, later date, fee deducted, split. Each match records which rule made it, and every entry is used once. An index by reference makes it linear: 100,000 lines in N seconds instead of minutes for nested loops. I prefer precision to recall, because a person checks what is unmatched, but nobody checks a wrong match."

**Feeds the lab:** proof P10's matcher.

### P6.2 — Timed mock coding round
- **Type:** kata (exam conditions) · **Time:** 90 min + 20 min review · **Tools:** `kata.py`, a recorder
- **Question:** Can you solve three medium problems in 90 minutes, talking, without hints?
- **Hypothesis to write first:** your expected time per kata.

**Background.** An interviewer can't see your thoughts. They judge what they hear and what is on the screen: do you ask about edge cases, do you compare approaches, do you find your own mistakes? Speaking while you code is a separate skill, and it feels strange until you have done it a few times. A recording shows you what the other side hears. (More: `week6_algorithms/06_python_idioms_drills.md` §4.1 and §7.)

**Do.** Pick three katas you haven't solved yet (or re-solve the three slowest), set a phone timer for 90 minutes, record audio. For each: clarify the problem out loud (inputs, edge cases), brute force + complexity, better approach + complexity, code, `kata.py test`, `kata.py time`.

If you have done all drills, all eight katas are known to you. Then use problems from `week6_algorithms/06_python_idioms_drills.md` §4 (tier 2), or solve three katas again in a new empty file, without looking at the old one. A division of the time that works, for each problem:

| Minutes | What | What you say |
|---|---|---|
| 0–3 | clarify | "Can the list be empty? Can values be negative? Is the input sorted? What do I return if there is no answer?" |
| 3–6 | brute force | "The direct way is all pairs, O(n²). For 10⁵ elements that is 10¹⁰ steps, too slow." |
| 6–10 | better idea | "I look the same thing up again and again, so a hash map … O(n) time, O(n) memory." One small example by hand |
| 10–20 | code | what the next block does, not every character |
| 20–25 | test | your own example first, then `kata.py test` |
| 25–28 | measure | "I claimed O(n log n). The exponent is 1.1, that fits." |

**Decisions you make live:** when to stop optimizing and ship the working version; which edge cases to ask about; how to recover when the oracle finds a bug (narrate it — interviewers score debugging).

A useful rule for the first one: if you have no better idea after five minutes, write the brute force. A working slow solution and a clear explanation are worth more than half of a fast one.

**Review.** Listen back at 1.5×. Note: silences longer than 20 s, complexity claims that `time` contradicted, edge cases you didn't mention.

**Record**

| Kata | expected min | actual min | first failing case | claimed complexity | measured exponent | silences > 20 s |
|---|---|---|---|---|---|---|
| | | | | | | |
| | | | | | | |
| | | | | | | |

<details markdown="1">
<summary><strong>How to judge the round</strong> (open after the review)</summary>

| Criterion | good | to practise |
|---|---|---|
| Clarifying | at least three questions before the first line of code | started to type at once |
| Approach | brute force and a better one, both with complexity | only the final idea, or no complexity |
| Correctness | the oracle is green after at most two corrections | many random changes until it was green |
| Debugging | took the failing case, followed it by hand, named the cause, then changed the code | changed `<` to `<=` and tried again |
| Communication | no long silence; said when you were thinking | the recording is mostly typing |

Two of three problems solved in 90 minutes, with a clear explanation, is a good result. Silence is allowed if you announce it: "Let me think for a moment about the empty case."

Write your three changes as actions. "Communicate better" can't be practised. "Say the complexity before I type" can.

</details>

**Done when**

- [ ] Time per kata, first failing case per kata, claimed vs measured exponent
- [ ] Three things to say differently next time
- [ ] `evidence.py check` passes

**Feeds the lab:** nothing — this one feeds you.

---

## Exam gate

To see your state, run `python harness/evidence.py status .` in `practice-lab/`. It lists every evidence file with ✓ or the number of gaps.

- [ ] All six drills' katas green (`kata.py test`)
- [ ] P6.1 passes `evidence.py check`; P6.2 done once
- [ ] Then: `exams/EXAM_week6.md`
