# Week 6 Exam — Answer Key

**How to use this key.** Finish the whole exam first. Then compare each answer with the model and give yourself the points in "Marking" one line at a time. Give a line its points only if you said or wrote the idea, not if you "would have known it". Half points are allowed. Where you lost points, read "Why" and the section named in "Re-read", and answer the question again aloud the next day.

---

## Section A (25 pts)

### A1 — Amortized + Python costs (5 pts)

**Model answer.** "A Python list keeps its references in one block with some spare places. Usually `append` writes into a spare place: O(1). When the block is full, CPython reserves a block about 1/8 larger and copies all n references: O(n). Because the capacity grows by a *factor*, the copies become rare at the same rate as they become expensive. **Amortized** cost means: the total cost of any long sequence of operations, divided by their number. For `append` that is a constant."

| Operation | Time | Reason |
|---|---|---|
| `x in list` | O(n) | compares one by one |
| `x in set` | O(1) on average | goes to the slot given by the hash |
| `list.pop(0)` | O(n) | all other references move one place; use `deque.popleft()` |
| `heapq.heapify(xs)` | O(n) | cheaper than n single pushes |
| `s += piece` in a loop | up to O(n²) in total | strings are immutable, so each step can copy everything so far; use `"".join(parts)` |
| `xs[a:b]` | O(b − a) time **and** memory | it copies the references |

**Why, step by step.** Look back from the last copy. It moved at most n references, the one before at most 8/9 of that, the one before 8/9 of *that*. The sum n · (1 + 8/9 + (8/9)² + …) is at most 9n. For n appends that is at most 9 per append. If the list grew by a fixed number of places instead, the sum would be 10 + 20 + 30 + …, which is O(n²), so O(n) per append.

**Marking.**

- 1 pt: spare capacity, and growth by a factor.
- 1 pt: amortized = total cost of a sequence divided by the number of operations.
- 3 pts: 0.5 for each correct cost in the table. The slice needs "it copies".

**Usual wrong answers.**

- "Amortized means average case." Average case assumes something about the *input*. An amortized bound holds for every sequence of appends.
- "`append` is always O(1)." One single append can be O(n). This matters if you promise a maximum latency.
- "`heapify` is O(n log n)." That is the cost of n pushes. `heapify` works from the bottom up, and most nodes are near the bottom, where they can move only a few levels.

**Re-read:** `week6_algorithms/01_complexity_arrays_strings.md` §1.

### A2 — Size heuristic (5 pts)

**Model answer.** "n ≈ 20 allows O(2ⁿ), so trying all subsets. n ≈ 3,000 allows O(n²). n ≈ 10⁶ needs O(n log n) or better. n ≈ 10⁸ needs O(n) with a very small constant, or O(log n): streaming, numpy, or a formula. It comes from a budget: plain Python does about 10⁷ simple steps per second. I put n into the complexity and check whether the result fits into the time limit."

**Why, step by step.** Put in the numbers:

| n | Complexity | Steps | At 10⁷ steps/s |
|---|---|---|---|
| 20 | 2ⁿ | about 10⁶ | 0.1 s |
| 3,000 | n²/2 pairs | 4.5 × 10⁶ | about 0.5 s |
| 10⁶ | n log₂ n | 2 × 10⁷ | about 2 s; `sorted` is much faster, because it is written in C |
| 10⁶ | n²/2 pairs | 5 × 10¹¹ | about 14 hours |
| 10⁸ | n | 10⁸ | about 10 s in plain Python, under a second in numpy |

Compiled languages do 10⁸ to 10⁹ simple steps per second, which is why published tables are sometimes more generous.

**Marking.**

- 4 pts: 1 for each size with a fitting complexity.
- 1 pt: the source is steps per second multiplied by the time limit. Any figure from 10⁷ to 10⁸ is accepted, if you use it consistently.

**Usual wrong answers.**

- "10⁶ allows O(n²)." 5 × 10¹¹ pairs take many hours.
- Knowing the table but not its source. Then you can't adapt it when the limit is 100 ms instead of a second.

**Re-read:** `week6_algorithms/01_complexity_arrays_strings.md` §1.4 and §1.6.

### A3 — Pattern flash (5 pts, 1 each)

**Model answer.**

| | Pattern | Complexity | The word that decides |
|---|---|---|---|
| (a) | two pointers from both ends | O(n) time, O(1) space | "sorted", "pair" |
| (b) | variable sliding window + a count per character | O(n) | "longest", "substring", "at most" |
| (c) | monotonic stack | O(n), amortized | "next greater" |
| (d) | binary search on the answer | O(n log R), R = range of possible speeds | "minimum … such that" |
| (e) | prefix sums + hash map of the sums seen | O(n) time and space | "count", "negatives allowed" |

**Why, step by step.**

- (a) If the sum of the two ends is too small, the left element can't be part of any pair, so drop it. If it is too large, drop the right one. Each step removes one element.
- (b) A longer window can never repair "too many distinct characters", so the left edge only moves forward.
- (c) The stack holds the elements still waiting for an answer. A larger element answers all smaller ones at the end of the stack.
- (d) If one speed is enough, every higher speed is enough too. So the answers are `no no yes yes`, and we search for the first yes. Each check costs O(n).
- (e) A subarray that ends here has sum k exactly if an earlier prefix sum equals `total − k`. The map counts these.

**Marking.** For each line, 0.5 for the pattern and 0.5 for the complexity. If you needed more than about 5 seconds, note it: the hard rule of this exam is that A3 is instant.

**Usual wrong answers.**

- (e) "Sliding window." With negative numbers, a window whose sum is too large can become right again when you extend it. So you don't know when to move the left edge.
- (a) "Hash map." Correct, but it uses O(n) memory and ignores the word "sorted".
- (d) "Try every speed." Correct, and too slow if the range is large.

**Re-read:** `week6_algorithms/01_complexity_arrays_strings.md` §3.5, §5.3 and §6.2, and `week6_algorithms/02_hashmaps_heaps_stacks.md` §3.3.

### A4 — bisect_left + answer-space search (5 pts)

**Model answer.**

```python
def bisect_left(xs: list[int], target: int) -> int:
    lo, hi = 0, len(xs)                  # the unknown part is [lo, hi): lo included, hi not
    while lo < hi:
        mid = (lo + hi) // 2
        if xs[mid] < target:
            lo = mid + 1                 # mid is too small: the answer is behind it
        else:
            hi = mid                     # mid could be the answer: keep it as the border
    return lo


print(bisect_left([10, 20, 20, 30], 20), bisect_left([10, 20, 20, 30], 99), bisect_left([], 5))
```

```text
1 4 0
```

"**Invariant:** everything left of `lo` is `< target`, and everything from `hi` on is `>= target`. When `lo == hi`, nothing is unknown, so `lo` is the first index with a value `>= target`, which is also the insertion point.

**Binary search on the answer** uses the same loop when there is no array. The question is 'the smallest X such that P(X)'. The required property is that P is **monotonic**: once it is true, it stays true for all larger X. Then I search the range of X and test P at `mid`. Example: the smallest processing speed that empties all queues within h hours."

**Why, step by step.** Both branches keep the invariant: `xs[mid] < target` proves that all positions up to `mid` are too small, because the list is sorted. Otherwise all positions from `mid` on are large enough. The loop always ends, because `mid < hi`, so each branch makes the range smaller. It halves each time: O(log n).

**Marking.**

- 2 pts: correct code: `hi = len(xs)`, `lo < hi`, `mid + 1`, `hi = mid`. Take off 1 for each error.
- 1 pt: the invariant, both sides.
- 1 pt: the monotonic condition.
- 1 pt: one example, with what is checked at each step.

**Usual wrong answers.**

- `lo = mid`: with `hi = lo + 1`, `mid` equals `lo`, and the loop never ends.
- `hi = mid - 1` together with `[lo, hi)`: it can jump over the answer.
- `hi = len(xs) - 1`: a target larger than all elements can't be reported.
- "Binary search needs a sorted array." It needs a monotonic yes/no question. A sorted array is one case of it.

**Re-read:** `week6_algorithms/01_complexity_arrays_strings.md` §5.2 and §5.3.

### A5 — Window invariant (5 pts)

**Model answer.** "**Invariant:** after each step, `[left, right]` is the largest valid window that ends at `right`. The best window overall ends somewhere, and at that position I had it, so the maximum is correct.

**Cost:** `right` moves forward n times. `left` also only moves forward and never passes `right`, so it moves at most n times *in the whole run*, no matter how the moves are spread over the rounds. That is at most 2n moves: O(n). The nested `while` doesn't multiply. The **monotonic stack** uses the same argument: each index is pushed once and popped at most once."

**Why, step by step.** For nested loops we usually multiply, because the inner loop starts again for each outer step. Here the inner loop continues where it stopped. So count the total number of inner steps, not the steps per round. The bound for one element is: it enters once and leaves at most once.

**Marking.**

- 2 pts: the invariant, with "ending at `right`" (1) and "largest valid" (1).
- 2 pts: both pointers only move forward (1), so the total is at most 2n (1).
- 1 pt: monotonic stack. The monotonic deque of the sliding-window maximum is accepted too.

**Usual wrong answers.**

- "`[left, right]` is the best window so far." No. The best so far is stored in `best`, and the current window can be shorter.
- "O(n), because the inner loop usually runs once." That is a hope, not a proof. The inner loop can run n times in one round, but then it has nothing left to do in the others.

**Re-read:** `week6_algorithms/01_complexity_arrays_strings.md` §3.4.

---

## Section B (25 pts)

### B1 — Two-sum (5 pts)

**Model answer.**

```python
def two_sum(xs: list[int], target: int) -> tuple[int, int] | None:
    seen: dict[int, int] = {}            # value -> index, only elements left of i
    for i, x in enumerate(xs):
        if target - x in seen:
            return seen[target - x], i
        seen[x] = i                      # insert after the check
    return None


print(two_sum([8, 3, 5, 5], 10), two_sum([5], 10))
```

```text
(2, 3) None
```

"I check **before** I insert, so an element can't pair with itself: with target 10, the first 5 must not find itself. Compared with sorting plus two pointers: the hash map needs O(n) time and O(n) memory, works on unsorted input and keeps the original indices. Sorting needs O(n log n) time, or O(n) if the input is already sorted, with O(1) extra memory for the pointers. But it loses the original indices, and it may change the caller's list. So I ask: is the input sorted, and may I change it?"

**Why, step by step.** Every valid pair has a right element. When the loop reaches it, the left one is already in `seen`. So one pass finds every pair, although it only looks back. The dict replaces the inner loop "search for `target - x`" with one lookup, O(1) on average.

**Marking.**

- 2 pts: code: map from value to index (1), check and return of two indices (1).
- 1 pt: insert after the check, with the reason.
- 1 pt: time: O(n) against O(n log n), or O(n) if already sorted.
- 1 pt: space: O(n) against O(1) extra. (Python's own sort can use O(n) temporary memory. Mention it as a bonus.)

**Usual wrong answers.**

- Filling the whole dict first and then searching without `index != i`: `[5]` with target 10 returns `(0, 0)`.
- Using a set. Then you know *that* a pair exists, but not its indices.

**Re-read:** `week6_algorithms/02_hashmaps_heaps_stacks.md` §1.3, and `week6_algorithms/01_complexity_arrays_strings.md` §2.2 for the two pointers.

### B2 — Top-K stream (5 pts)

**Model answer.** "I keep a **min-heap with K elements**: the K largest so far. `heap[0]` is the weakest of them. Each new element is compared with it. If it is larger, `heapq.heapreplace` throws out the weakest and takes it in, O(log K). In total O(n log K) time and **O(K) memory**. Sorting takes O(n log n) and needs all n elements in memory, so it doesn't work on an endless stream.

The trap: with `(priority, item)` tuples, Python compares the items when two priorities are equal. If items have no order, such as dicts, that raises `TypeError`. The fix is a counter in the middle: `(priority, next(counter), item)`. It is never equal, so the comparison never reaches the item."

```python
import heapq
from collections.abc import Iterable
from itertools import count


def top_k(stream: Iterable[tuple[int, dict[str, str]]], k: int) -> list[dict[str, str]]:
    ticket = count()
    heap: list[tuple[int, int, dict[str, str]]] = []
    for priority, item in stream:
        entry = (priority, next(ticket), item)
        if len(heap) < k:
            heapq.heappush(heap, entry)
        elif heap and priority > heap[0][0]:
            heapq.heapreplace(heap, entry)
    return [item for _, _, item in sorted(heap, reverse=True)]


payments = [(50, {"id": "a"}), (90, {"id": "b"}), (50, {"id": "c"}), (70, {"id": "d"})]
print(top_k(payments, 2))
```

```text
[{'id': 'b'}, {'id': 'd'}]
```

**Why, step by step.** It sounds wrong that a *min*-heap finds the *largest* elements. But the only decision for a new element is whether it beats the weakest member of the group. So the weakest must be easy to reach, and that is what a min-heap offers.

**Marking.**

- 1 pt: min-heap of size K, with `heap[0]` as the weakest.
- 1 pt: O(n log K) time.
- 1 pt: O(K) memory, and why sorting fails for a stream.
- 1 pt: the trap: equal priorities compare the items.
- 1 pt: the counter as the fix.

**Usual wrong answers.**

- "A max-heap of all elements." It needs O(n) memory, and the largest element tells you nothing about whom to throw out.
- "Use `id(item)` as the tie-break." It avoids the error, but the order becomes arbitrary. The counter also gives first come, first served.

**Re-read:** `week6_algorithms/02_hashmaps_heaps_stacks.md` §2.4 and §2.5.

### B3 — LRU (5 pts)

**Model answer.** "An LRU cache throws out the entry that was not used for the longest time. Both `get` and `put` must be O(1). The **dict** finds the entry by key. The **doubly linked list** keeps the entries in the order of use: I can take one out of the middle, put it at the new end, and remove the oldest, each by changing a few references.

A **singly linked** list fails because unlinking a node means changing the node *before* it, and there is no way back to it. A **plain list** fails because finding and removing in the middle is O(n). `OrderedDict` is this combination, ready-made."

```python
from collections import OrderedDict


class LRUCache:
    def __init__(self, capacity: int) -> None:
        self._cap = capacity
        self._d: OrderedDict[int, str] = OrderedDict()

    def get(self, key: int) -> str | None:
        if key not in self._d:
            return None
        self._d.move_to_end(key)          # a read counts as use
        return self._d[key]

    def put(self, key: int, value: str) -> None:
        self._d[key] = value
        self._d.move_to_end(key)          # needed when the key existed already
        if len(self._d) > self._cap:
            self._d.popitem(last=False)   # remove the oldest


cache = LRUCache(2)
cache.put(1, "a")
cache.put(2, "b")
cache.get(1)
cache.put(3, "c")
print(cache.get(1), cache.get(2), cache.get(3))
```

```text
a None c
```

"**Thread safety:** one `threading.Lock` around both methods. `get` needs it too, because it changes the order. **TTL** (time to live): store `(value, expires_at)` with `time.monotonic()`, and treat an expired entry as a miss when somebody asks for it. A periodic clean-up is optional. For function results, the standard library already has `functools.lru_cache`."

**Why, step by step.** In the example the capacity is 2. Reading key 1 makes key 2 the oldest. So inserting key 3 removes key 2. Without `move_to_end` in `get`, key 1 would be removed: that is a FIFO cache, not LRU.

**Marking.**

- 1 pt: dict for O(1) lookup + linked list for O(1) reordering.
- 1 pt: why singly linked and plain lists fail (0.5 each).
- 2 pts: `OrderedDict` code: `move_to_end` in both methods (1), `popitem(last=False)` after the insertion (1).
- 1 pt: lock around both methods (0.5), expiry time checked on access (0.5).

**Usual wrong answers.**

- "`get` only reads, so it needs no lock." It changes the order.
- `popitem()` without `last=False`: it removes the *newest* entry.
- "The GIL makes it thread-safe." Python can switch threads between the `in` check and `move_to_end`. If another thread removes the key at that moment, you get a `KeyError`.

**Re-read:** `week6_algorithms/03_linkedlists_trees.md` §2.

### B4 — Amortized stack + BFS trap (5 pts)

**Model answer.** "The stack holds the indices of days still waiting for a warmer day. Every index is pushed exactly once, and once popped it never comes back. So all rounds of the inner `while`, over the *whole run*, are at most n pops. n pushes + at most n pops = O(n).

`list.pop(0)` removes the first element by moving all others one place: O(length of the queue). In a BFS with V nodes the queue can hold O(V) nodes, so the dequeues cost up to O(V²) instead of O(V). Fix: `collections.deque` with `popleft()`, which is O(1)."

**Why, step by step.** With temperatures 73, 71, 69, 74, nothing is popped for three days, and the fourth day pops three. One round can be expensive, but it only uses up pushes that were paid for earlier. That is the same amortization as in A5.

For the queue: with 100,000 nodes in it, one `pop(0)` moves 99,999 references. The answer stays correct and tests with small graphs pass, so you see it only with real data.

**Marking.**

- 2 pts: each index is pushed once and popped at most once (1), so the total is bounded by 2n (1).
- 1 pt: `pop(0)` is O(n), because the rest moves.
- 1 pt: O(V²) dequeues in total, so O(V² + E) instead of O(V + E).
- 1 pt: `deque.popleft()`.

**Usual wrong answers.**

- "O(n²) in the worst case, because of the nested loop." The worst case for one round is n, but not for all rounds together.
- "Use `pop()` instead." Then the list is a stack, and the search is a DFS. It no longer finds shortest paths.

**Re-read:** `week6_algorithms/02_hashmaps_heaps_stacks.md` §3.3 and §4.1.

### B5 — Floyd + BST validity (5 pts)

**Model answer.** "`slow` moves one step, `fast` two. If there is no cycle, `fast` reaches the end. If there is one, both are in it after some time. Then look at the distance that `fast` still has to go to reach `slow`. In each round it shrinks by exactly 1, so it can't jump over 0, and they meet within one length of the cycle.

**The entry:** after the meeting, put one pointer back to the head and move both one step at a time. They meet at the entry.

**BST:** in a binary search tree, *everything* in the left subtree is smaller and *everything* in the right subtree is larger. Comparing only with the children misses violations further down:"

```text
      5
     / \
    1   8          4 < 8, so 4 is fine for its parent.
       / \         But it is in the RIGHT subtree of 5, and 4 < 5.
      4   9
```

"Fix: pass the allowed range down. Going left sets the upper limit to the node's value, going right sets the lower limit."

```python
from __future__ import annotations

from dataclasses import dataclass


@dataclass
class Tree:
    val: int
    left: Tree | None = None
    right: Tree | None = None


def is_valid(node: Tree | None, lo: float = float("-inf"), hi: float = float("inf")) -> bool:
    if node is None:
        return True
    return (lo < node.val < hi
            and is_valid(node.left, lo, node.val)
            and is_valid(node.right, node.val, hi))


print(is_valid(Tree(5, Tree(1), Tree(8, Tree(4), Tree(9)))), is_valid(Tree(5, Tree(1), Tree(8, Tree(6), Tree(9)))))
```

```text
False True
```

**Why, step by step.** The proof for the entry: let a be the steps from the head to the entry, and b from the entry to the meeting point. `slow` walked a + b steps and `fast` 2(a + b). They are at the same place, so the difference a + b is a whole number of rounds. Go a more steps from the meeting point: you are a + b steps after the entry, which is the entry itself. The pointer from the head also needs a steps to get there.

**Marking.**

- 1.5 pts: the distance shrinks by exactly 1 per round, so it reaches 0.
- 1 pt: entry procedure: one pointer to the head, both at speed 1. The proof is a bonus.
- 1 pt: a correct counterexample, with the reason.
- 1.5 pts: the range is passed down and becomes narrower. Also accepted: an in-order traversal must be strictly increasing.

**Usual wrong answers.**

- "They meet because `fast` is faster." With three steps per round, it could jump over `slow`. The argument needs the difference of 1.
- "They meet at the entry." Usually not. They meet somewhere in the cycle.
- Comparing values with `==` instead of nodes with `is`: two different nodes can have the same value.

**Re-read:** `week6_algorithms/03_linkedlists_trees.md` §1.4, Problem 1-A in §1.6, and §4.3.

---

## Section C (25 pts)

### C1 — BFS vs DFS (5 pts)

**Model answer.** "**BFS** (breadth-first search) uses a queue and visits nodes in the order of their distance. So it finds the **shortest path when all edges count the same**, and it works level by level. Its memory is the frontier, the nodes found but not processed yet: large in wide graphs. **DFS** (depth-first search) uses recursion or a stack and follows one path to its end. It answers 'does a path exist', finds components and cycles, gives a topological order, and is the basis of backtracking. Its memory is the current path: large in deep graphs, where Python's recursion raises `RecursionError` at about 1,000 levels. Both take O(V + E) time.

**The bug:** marking a node as visited when it is *popped* instead of when it is *put into the queue*. Until the pop, every other neighbour can add it again."

**Why, step by step.** The result stays correct, so small tests pass. The cost depends on what happens to the duplicates. If a popped node that is already marked is skipped, each node is expanded once, but the queue holds up to O(E) entries instead of O(V). If it is not skipped, the duplicates are expanded again, and the work grows with the number of *paths*. In a graph of 12 layers with 3 nodes each, fully connected from layer to layer, and a start at one node of the first layer, that is 265,720 queue entries instead of 34.

**Marking.**

- 1 pt: BFS: shortest path in unweighted graphs. The word "unweighted" is needed.
- 1 pt: DFS: at least two uses.
- 1 pt: memory: frontier width against depth.
- 2 pts: the bug: mark on enqueue, not on pop (1), and the consequence: duplicates, queue O(E) or worse (1).

**Usual wrong answers.**

- "DFS finds the shortest path too." It finds *a* path. The first one can be the longest.
- "DFS needs less memory." In a long chain it is the other way round.
- "Marking late gives wrong distances." They stay correct if you set the distance only once. The damage is time and memory.

**Re-read:** `week6_algorithms/04_graphs.md` §2.

### C2 — Kahn (6 pts)

**Model answer.** "A topological order puts every node behind all its prerequisites. Kahn's algorithm:

1. Compute the **in-degree** of each node: the number of incoming edges, its open prerequisites.
2. Put all nodes with in-degree 0 into a queue.
3. Take one out, append it to the order, and reduce the in-degree of each node behind it. If one reaches 0, put it into the queue.
4. If the order has n nodes at the end, it is valid. If not, there is a cycle.

**Cycle → shortfall.** Each node of a cycle waits for the one before it. None can be the first to reach 0, so none is ever put into the queue. **Shortfall → cycle.** Take a node that was not output. It has a prerequisite that was not output either. Go to that one and repeat. The nodes are finite, so I must come back to a node I have seen: a cycle.

**From my stack:** Spark, which I used through PySpark, cuts a job into a graph of stages and runs a stage when the ones before it are done. And Terraform creates resources in dependency order and stops with a `Cycle` error."

**Why, step by step.** The invariant is that the in-degree of v always equals the number of its prerequisites that are not in the order yet. So 0 means "everything before it is done". Each node is queued once and each edge reduced once: O(V + E).

**Marking.**

- 2 pts: the algorithm: in-degrees and the starting queue (1), reduce and enqueue at 0 (1).
- 1 pt: cycle → shortfall.
- 1 pt: shortfall → cycle. Also accepted, as the reverse: a graph without a cycle always has a node with in-degree 0, and removing it leaves a graph without a cycle, so all nodes are output.
- 2 pts: two real systems, 1 each, with what the nodes and edges are. Also accepted: Airflow tasks, installation order in pip or uv, database migrations, build steps in CI, service start-up order in Docker Compose. Use only what you have worked with.

**Usual wrong answers.**

- Proving only the first direction. The question says ⟺.
- "The nodes that are missing are the cycle." Nodes *behind* the cycle are missing too.
- Reading the pairs in the wrong direction. Many statements give `[course, prerequisite]`.

**Re-read:** `week6_algorithms/04_graphs.md` §3.2, §3.3 and §3.6.

### C3 — Dijkstra in Python (5 pts)

**Model answer.** "Dijkstra always takes the unfinished node nearest to the start from a min-heap and checks whether the way through it improves its neighbours. When a distance improves, the old heap entry should be updated: that is *decrease-key*. `heapq` can't do it, because it can't find an element inside the heap. So I push a second entry, and when an old one comes out, I recognise it, because its distance is larger than `dist[node]`, and skip it: **lazy deletion**.

It is correct because with non-negative weights the first pop of a node has its final distance. All later entries of the node are worse. A **negative weight** breaks this: a route that looks longer now can become cheaper later. Then I use **Bellman-Ford**, O(V · E), which also detects negative cycles."

```python
import heapq


def dijkstra(graph: dict[str, list[tuple[str, int]]], start: str) -> dict[str, int]:
    dist = {start: 0}
    pq = [(0, start)]
    while pq:
        d, node = heapq.heappop(pq)
        if d > dist[node]:
            continue                     # an old entry: skip it
        for nb, w in graph[node]:
            if d + w < dist.get(nb, float("inf")):
                dist[nb] = d + w
                heapq.heappush(pq, (d + w, nb))
    return dist


print(dijkstra({"A": [("B", 4), ("C", 1)], "B": [("D", 1)], "C": [("B", 2), ("D", 5)], "D": []}, "A"))
```

```text
{'A': 0, 'B': 3, 'C': 1, 'D': 4}
```

**Why, step by step.** Suppose node x is popped with distance d, but a cheaper route exists. That route leaves the finished nodes somewhere, at a node y. y is already in the heap with the cost of the route up to y. The rest of the route costs zero or more, so y's entry is smaller than d, and the heap would have delivered y before x. That is a contradiction. "Zero or more" is the only place where the weights matter.

Example with a negative weight: S → A costs 2, S → B costs 3, B → A costs −2. A is popped first with 2, but the best route costs 3 − 2 = 1.

Cost: at most one push per edge, each O(log E), and log E ≤ 2 · log V. So O((V + E) log V).

**Marking.**

- 1 pt: `heapq` has no decrease-key, so push again.
- 1 pt: skip the old entry, and how you recognise it.
- 1 pt: correct because the first pop is final with non-negative weights.
- 1 pt: why negative weights break that.
- 1 pt: Bellman-Ford, O(V · E).

**Usual wrong answers.**

- "Add a constant to all weights to make them positive." That punishes routes with more edges and changes the answer.
- "Stop when the goal is first *pushed*." In the example, D is pushed with 6 before its final 4. Stop when it is *popped*.
- "Without the skip line the result is wrong." The result is right, but nodes are expanded again.

**Re-read:** `week6_algorithms/04_graphs.md` §4.

### C4 — DP checklist on coin change (5 pts)

**Model answer.** "DP means dynamic programming: solve each smaller problem once and store the result.

1. **State:** `best(a)` = the fewest coins that add up to exactly `a`.
2. **Transition:** the last coin is one of the coins c, and before it I had `a − c`. So `best(a) = 1 + min(best(a − c))` over all coins c ≤ a.
3. **Base case:** `best(0) = 0`. If no coin fits, the value is infinity.
4. **Order:** top-down with `@cache`, or bottom-up from a = 1 to `amount`.
5. **Answer:** `best(amount)`, and −1 if it is infinity.

**Complexity** = number of states × cost of one transition = `amount` × number of coins. Memory O(amount)."

**Why, step by step.** With coins 1, 3, 4 and amount 6, the table is: best(0..6) = 0, 1, 2, 1, 1, 2, 2. The last value is 1 + min(best(5), best(3), best(2)) = 1 + min(2, 1, 2) = 2, which is 3 + 3. Greedy takes the largest coin first: 4 + 1 + 1 = 3 coins. So all choices must be compared.

**Marking.** 0.75 for each of the five steps (3.75 in total), and 1.25 for the complexity: formula (0.75) and result (0.5).

**Usual wrong answers.**

- "Greedy: always the largest coin." It works for many real currencies, but not for every coin set, as 1, 3, 4 shows.
- `best(0) = 1`. That is the base case for *counting the ways*. Zero coins make amount 0.
- Returning infinity instead of −1.
- "O(amount), because there are `amount` states." The transition tries every coin.

**Re-read:** `week6_algorithms/05_recursion_dp_greedy.md` §3.2 and §3.3.

### C5 — State design (4 pts)

**Model answer.** "**LIS** (longest increasing subsequence) needs '**ending exactly at i**'. To append `xs[i]`, I must know the last value of the subsequence. 'The longest among the first i' doesn't say how it ends. With 'ending at i', the last value is `xs[i]` itself, the transition is `dp[i] = 1 + max(dp[j] for j < i if xs[j] < xs[i])`, and the answer is `max(dp)`.

**House robber** uses '**best among the first i**': `dp[i] = max(dp[i-1], dp[i-2] + value of house i)`. I only need to know whether the neighbour was taken, and `dp[i-2]` excludes it.

**The symptom:** the transition can't be written cleanly, because it needs information that the state doesn't carry. Then I change the state, not the transition: fix the end, or add a dimension."

**Why, step by step.** Try LIS on `[3, 1, 4, 2]` with the wrong state. Among the first four, the longest has length 2, but is it (3, 4), (1, 4) or (1, 2)? For a following 3, only (1, 2) can be extended. The number 2 alone doesn't tell you.

**Marking.**

- 1.5 pts: LIS: "ending at i" (0.5), because the transition needs the last value (1).
- 1 pt: house robber: "among the first i".
- 1.5 pts: the symptom (1), and the repair is in the state (0.5).

**Usual wrong answers.**

- Returning `dp[-1]` for LIS. The best subsequence can end anywhere, so take the maximum.
- "House robber = best of the even or the odd houses." In `[2, 1, 1, 2]` the best is 2 + 2, which skips two houses.

**Re-read:** `week6_algorithms/05_recursion_dp_greedy.md` §3.4 and §3.5.

---

## Section D (25 pts) — reference solutions

**Marking for D1 to D3 (6 points each).**

- 1 pt: you named the pattern *and* the complexity before you coded.
- 2 pts: the code is correct. Take off 1 if it did not run at the first try, and give 0 if it was still wrong at the end of the time.
- 1 pt: you tested your own edge cases without being asked.
- 2 pts: you narrated the whole time, including the invariant. A silent solution gets 0 here.

D4 has the same lines plus 1 point for the tie-break.

### D1 — Longest substring w/o repeats (6 pts)

**Model answer.** Say first: "Longest contiguous part with a rule that a longer window can only break: that is a variable sliding window. One pass, O(n) time, and O(k) memory for k different characters."

```python
def longest_unique(s: str) -> int:
    seen: dict[str, int] = {}            # char -> index where it was last seen
    left = best = 0
    for right, ch in enumerate(s):
        if seen.get(ch, -1) >= left:     # the earlier copy is inside the window
            left = seen[ch] + 1
        seen[ch] = right
        best = max(best, right - left + 1)
    return best


for text in ("abcabcbb", "abba", "", "aaaa", "abcd"):
    print(repr(text), longest_unique(text))
```

```text
'abcabcbb' 3
'abba' 2
'' 0
'aaaa' 1
'abcd' 4
```

Say while writing the loop: "The window from `left` to `right` is always the longest one without repeats that ends at `right`."

**Why, step by step.** When a character comes again, no valid window can contain both copies. So the window must start behind the earlier copy, and `left` can jump there. The test `>= left` is needed for copies that have already left the window. In `"abba"`, at the last `a`, the earlier `a` has index 0 and `left` is 2. Without the test, `left` would go back to 1, and the answer would be 3.

**Marking.** As above. The edge cases to test are the empty string, all equal, all different, and `"abba"`.

**Usual wrong answers.**

- `left = seen[ch] + 1` without a test: fails for `"abba"`.
- `right - left` without `+ 1`: both ends belong to the window.
- Checking `len(set(s[i:j]))` for all pairs i, j: O(n³). Say it as the brute force, but don't code it.

**Re-read:** `week6_algorithms/01_complexity_arrays_strings.md` §3.3, and drill 7 in `week6_algorithms/06_python_idioms_drills.md` §4.

### D2 — Course schedule (6 pts)

**Model answer.** Say first: "An order that respects prerequisites is a topological sort. I use Kahn's algorithm, O(V + E) for V courses and E pairs. A pair (before, after) is an edge from the prerequisite to the course."

```python
from collections import defaultdict, deque


def course_order(n: int, pairs: list[tuple[int, int]]) -> list[int]:
    following: defaultdict[int, list[int]] = defaultdict(list)
    missing = [0] * n                    # open prerequisites of each course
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


print(course_order(4, [(0, 1), (0, 2), (1, 3), (2, 3)]))
print(course_order(3, []), course_order(1, [(0, 0)]), course_order(3, [(0, 1), (1, 2), (2, 1)]))
```

```text
[0, 1, 2, 3]
[0, 1, 2] [] []
```

**The cycle answer:** "If fewer than n courses come out, the remaining ones wait for each other. The courses on a cycle can never reach zero open prerequisites, because each needs another one first. So no order exists."

**Why, step by step.** `missing[c]` counts the prerequisites that are not in `order` yet. A course is queued at the moment when the last one is done, and only then. In the last example, course 0 comes out, but 1 and 2 wait for each other: one of three, so `[]`.

**Marking.** As above. The code points need the length check, and the narration points need the cycle explanation. Edge cases: no pairs, a course that requires itself, a cycle that only part of the graph belongs to. The DFS solution with three colours is accepted too.

**Usual wrong answers.**

- Returning `order` without comparing the lengths: you return a partial plan as if it were valid.
- Looping over `following` instead of `range(n)`: courses without any pair are missing.
- Edges in the wrong direction: the order comes out reversed.

**Re-read:** `week6_algorithms/04_graphs.md` §3.2, and drill 9 in `week6_algorithms/06_python_idioms_drills.md` §4.

### D3 — Coin change (6 pts)

**Model answer.** Say first: "The fewest coins, with reuse. The largest coin first is wrong for 1, 3, 4 and amount 6, so I use dynamic programming. The state is the remaining amount. O(amount × coins) time, O(amount) memory."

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
    dp: list[float] = [0] + [float("inf")] * amount      # dp[a] = fewest coins for a
    for a in range(1, amount + 1):
        for c in coins:
            if c <= a:
                dp[a] = min(dp[a], dp[a - c] + 1)
    return -1 if dp[amount] == float("inf") else int(dp[amount])


for coins, amount in (([1, 3, 4], 6), ([2], 3), ([5], 0)):
    print(coin_change(coins, amount), coin_change_table(coins, amount))
print(coin_change_table([1, 2], 10_000))
```

```text
2 2
-1 -1
0 0
5000
```

Say when converting: "The transition is the same line. Only the order is now explicit: from small amounts to large ones, so that `dp[a - c]` is ready when I need it. It also removes the recursion: top-down raises `RecursionError` for amounts of a few hundred if there is a small coin."

**Why, step by step.** `@cache` stores the result of `best` for each argument in a dict, so each amount is computed once. The arguments must be hashable. That is why `coins`, a list, is used from the surrounding function and isn't a parameter. `default=float("inf")` is what `min` returns if no coin fits, and infinity plus 1 is still infinity.

**Marking.** As above, with the 2 code points split: 1 for top-down, 1 for bottom-up. Edge cases: amount 0 → 0, impossible → −1.

**Usual wrong answers.**

- Greedy.
- `min()` without `default`: `ValueError` on an empty sequence, for example for coins `[2]` and the remaining amount 1.
- `@cache` on a function that takes the list: `TypeError: unhashable type: 'list'`.
- `[0] * (amount + 1)` as the start of the table: every minimum stays 0.

**Re-read:** `week6_algorithms/05_recursion_dp_greedy.md` §3.3.

### D4 — Merge K lists (7 pts)

**Model answer.** Say first: "The next node of the result is always the front of one of the K lists. I need the smallest of K candidates again and again, so a min-heap of size K. With N nodes in total: O(N log K) time, O(K) memory."

```python
from __future__ import annotations

import heapq
from dataclasses import dataclass


@dataclass
class Node:
    val: int
    next: Node | None = None


def merge_k(lists: list[Node | None]) -> Node | None:
    heap = [(node.val, i, node) for i, node in enumerate(lists) if node]
    heapq.heapify(heap)
    dummy = tail = Node(0)               # a helper node in front of the result
    while heap:
        _, i, node = heapq.heappop(heap)
        tail.next = node
        tail = node
        if node.next:
            heapq.heappush(heap, (node.next.val, i, node.next))
    return dummy.next


def show(node: Node | None) -> list[int]:
    out: list[int] = []
    while node:
        out.append(node.val)
        node = node.next
    return out


print(show(merge_k([Node(1, Node(4)), Node(2, Node(3, Node(5))), None])))
print(show(merge_k([Node(1), Node(1)])), show(merge_k([])), show(merge_k([None, None])))
```

```text
[1, 2, 3, 4, 5]
[1, 1] [] []
```

**The tie-break:** "Two nodes can have the same value. Then Python compares the next element of the tuple, and nodes have no order: `TypeError`. The list number `i` in the middle prevents that. Each list has at most one node in the heap, so `i` is never equal."

**Why, step by step.** The heap holds the front node of every unfinished list, so its smallest element is the smallest of all remaining nodes. Each of the N nodes is pushed and popped once, at O(log K). Putting everything into one list and sorting costs O(N log N) and N places in memory. The dummy node avoids a special case for the first node. The last node of the result was the last node of its list, so its `next` is already `None`.

Alternatives to mention: merge the lists in pairs, round after round, which is also O(N log K). And `heapq.merge(*iterables)` from the standard library does this lazily for sorted iterables.

**Marking.** As above, plus 1 pt for the tie-break with the reason. Edge cases: no lists, empty lists, equal values.

**Usual wrong answers.**

- `(node.val, node)`: works until two values are equal. The second test above finds it.
- Forgetting `if node` in the first line: `AttributeError` for an empty list.
- Pushing *all* nodes: the heap has N elements, so it is O(N log N) time and O(N) memory.
- "O(K log N)." It is the other way round: N operations on a heap of size K.

**Re-read:** Problem 1-C in `week6_algorithms/03_linkedlists_trees.md` §1.6, and `week6_algorithms/02_hashmaps_heaps_stacks.md` §2.5.

---

## Retention rule

Every question you missed here becomes a flashcard (the site does this automatically from exam scoring). Re-run only the missed sections in 3 days — spaced, not massed. For Section D, write down which *line* of the marking you missed: a missing narration needs another drill aloud, not another chapter.

Add the four sections for your score out of 100, and read the verdict in the table of `exams/EXAM_week6.md`.
