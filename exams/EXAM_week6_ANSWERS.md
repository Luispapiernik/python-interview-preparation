# Week 6 Exam — Answer Key

---

## Section A (25 pts)

### A1 — Amortized + Python costs (5 pts)

`list.append` writes into pre-allocated slack; when full, CPython reallocates geometrically (~1.125×) and copies — O(n), but rare enough that total cost over any n appends is O(n), i.e., **O(1) averaged over the sequence** = amortized. Amortized analysis charges expensive occasional operations across the cheap ones.
Costs: `x in list` O(n) · `x in set` O(1) avg · `list.pop(0)` O(n) (shift; use deque) · `heapify` O(n) · string `+=` loop O(n²) total (immutability → copy each time; fix `"".join`) · `xs[a:b]` O(b−a) time *and* space (it copies).

### A2 — Size heuristic (5 pts)

n ≈ 20 → O(2ⁿ) backtracking OK · 3×10³ → O(n²) OK · 10⁶ → need O(n log n) · 10⁸ → O(n)/O(log n), often math not iteration. Source: ~10⁷–10⁸ elementary operations per second of budget (interpreted-language ballpark) — multiply the complexity by n and see if it fits in ~1 s.

### A3 — Pattern flash (5 pts, 1 each)

(a) converging two pointers, O(n). (b) variable sliding window + counts, O(n). (c) monotonic stack, amortized O(n). (d) binary search on the answer (monotonic predicate), O(n log range). (e) prefix-sum + hash map of seen sums, O(n) — sliding window is *invalid* here because negatives break window monotonicity.

### A4 — bisect_left + answer-space search (5 pts)

```python
lo, hi = 0, len(xs)
while lo < hi:
    mid = (lo + hi) // 2
    if xs[mid] < target: lo = mid + 1
    else: hi = mid
return lo
```

Invariant on `[lo, hi)`: everything left of `lo` is `< target`; everything from `hi` on is `≥ target`; termination at `lo == hi` = first index ≥ target = insertion point.
**Binary search on the answer:** when the question is "min/max X such that P(X)" and **P is monotonic** (once true, true forever), binary-search X's range, testing P at each mid — e.g., minimum eating speed, ship capacity, smallest divisor. The array being searched is conceptual: the answer space.

### A5 — Window invariant (5 pts)

Invariant: `[left, right]` is always the largest valid window ending at `right`. Both pointers move only forward; each element enters the window once and leaves at most once, so total pointer movement ≤ 2n → **O(n)** despite the inner `while`. The identical argument bounds the **monotonic stack** (each index pushed once, popped at most once) — same amortization, different structure.

---

## Section B (25 pts)

### B1 — Two-sum (5 pts)

Dict value→index; for each `x`, check `target−x in seen` *before* inserting `x` — prevents pairing an element with itself, and guarantees the pair found uses distinct indices. Trade-offs vs sorted+two-pointers: hash version O(n) time / O(n) space, works unsorted, returns original indices; two-pointer version O(n log n) with sort (O(n) if pre-sorted) / O(1) extra space, but loses original indices after sorting and may not be allowed to mutate. "Is the input sorted, and may I use extra memory?" is the question to ask.

### B2 — Top-K stream (5 pts)

**Min-heap of size K**: each element compares to `heap[0]` (weakest of the current top K); if bigger, `heapreplace`. O(n log K) time, **O(K) memory — works on streams that don't fit in RAM**; sorting is O(n log n) and needs all n in memory. Trap: pushing `(priority, item)` tuples crashes on priority ties when items aren't comparable — fix with `(priority, seq, item)` where `seq = next(counter)`.

### B3 — LRU (5 pts)

Need O(1) `get` (hash map) *and* O(1) recency update + eviction (move-to-front, pop-tail → doubly-linked list; you have the node from the map, and unlinking needs `prev`, which singly-linked lacks; a plain list's remove is O(n)). `OrderedDict`: `move_to_end(key)` on get/put, `popitem(last=False)` to evict, check capacity after insert. Thread safety: one `threading.Lock` around both methods (composite check-then-act operations). TTL: store `(value, expires_at)`, lazily evict on access + optional sweep. Name-drop `functools.lru_cache` as the stdlib answer.

### B4 — Amortized stack + BFS trap (5 pts)

Daily temperatures: every index is pushed exactly once and popped at most once, so all `while`-loop iterations across the entire run total ≤ n pops → O(n). BFS with `list.pop(0)`: each dequeue shifts the whole list — O(V) per pop, O(V²) total (plus edges); the algorithm silently changes complexity class. Fix: `collections.deque.popleft()` — O(1).

### B5 — Floyd + BST validity (5 pts)

Once both pointers are in the cycle, the gap between them shrinks by exactly 1 per step (fast gains 1), so it must reach 0 — they meet; no cycle → fast hits the end. Entry: after meeting, put one pointer at head, advance both by 1 — they meet at the cycle entrance (distance-modular argument; know the procedure, offer the proof sketch).
BST: checking only `node.left.val < node.val < node.right.val` misses violations deeper down — e.g., root 5, left child 3, and 3's *right* child 7: valid child-wise, but 7 > 5 sits in 5's left subtree. Fix: propagate `(lo, hi)` bounds down; each node must satisfy `lo < val < hi`, children narrow the range. (Equivalent: in-order must be strictly increasing.)

---

## Section C (25 pts)

### C1 — BFS vs DFS (5 pts)

BFS (deque): explores in distance order → **shortest path in unweighted graphs**, level-by-level processing; memory O(frontier width) — explodes on wide/bushy graphs. DFS (stack/recursion): path existence, components, cycle detection, topo sort, backtracking; memory O(depth) — explodes (or RecursionErrors) on deep graphs. Bug: marking visited on **pop** instead of on **enqueue** lets a node be queued many times (once per incoming edge) — correctness survives, the queue grows to O(E), and if popped duplicates aren't skipped they're re-expanded so the work grows with the number of paths (exponential on layered dense graphs); mark when enqueueing.

### C2 — Kahn (6 pts)

Compute in-degrees; queue all zero-in-degree nodes; repeatedly pop, append to order, decrement each neighbor's in-degree, enqueueing any that reach zero. Shortfall proof: nodes in a cycle each wait on another cycle member, so none can ever reach in-degree 0 → none is ever ordered → `len(order) < n`. Conversely with no cycle (a DAG), induction: a DAG always has a zero-in-degree node, and removing it leaves a DAG. Real examples: Spark/Airflow task DAGs (your Guane PySpark pipelines), Terraform's resource graph, pip/uv dependency resolution, Python circular imports, build systems (make), DB migration ordering.

### C3 — Dijkstra in Python (5 pts)

`heapq` has no decrease-key, so push duplicate `(dist, node)` entries and **skip stale pops** (`if d > dist[node]: continue`). Correct because with non-negative weights, the *first* pop of a node is necessarily via its shortest distance — later entries are stale by construction. Negative weights break the greedy "settled forever" claim (a later path could improve a settled node) → **Bellman-Ford** O(VE), which also detects negative cycles. Complexity O((V+E) log V).

### C4 — DP checklist on coin change (5 pts)

1) **State:** `best(a)` = fewest coins summing exactly to amount `a`. 2) **Transition:** `best(a) = 1 + min(best(a−c) for c in coins if a−c ≥ 0)`. 3) **Base:** `best(0)=0`; negative → ∞. 4) **Order:** top-down `@cache`, or bottom-up a=1..amount. 5) **Answer:** `best(amount)`, ∞ → −1. Universal formula: #states × transition cost = `amount × len(coins)` → **O(amount·k)**, space O(amount).

### C5 — State design (4 pts)

LIS must be "**ending exactly at i**" — extension requires knowing the subsequence's last (and largest) element; "best among first i" can't tell you whether `xs[i]` may extend it. House robber is "best among first i" (with take/skip split). Symptom of wrong state: **the transition won't write cleanly** — you find yourself needing information the state doesn't carry; fix the state (usually by pinning "ending at i" or adding a dimension), not the transition.

---

## Section D (25 pts) — reference solutions

### D1 — Longest substring w/o repeats (6 pts)

Variable window + last-seen map (Day 36 §3 code). O(n)/O(min(n, alphabet)). Edges: `""`→0, all same →1, all unique →n. Full marks require the invariant sentence during narration.

### D2 — Course schedule (6 pts)

Kahn's exactly as C2; return `order` if `len(order)==n` else impossible — "a cycle's members can never reach in-degree zero." O(V+E). Edge cases: no prerequisites (any order), self-prerequisite (immediate cycle).

### D3 — Coin change (6 pts)

`@cache` top-down as Day 40 §3; bottom-up: `dp = [0] + [inf]*amount`, loop amounts, inner loop coins, `dp[a] = min(dp[a], dp[a-c]+1)`. Mention `@cache` requirements (hashable args) and that bottom-up kills recursion-limit risk for large amounts.

### D4 — Merge K lists (7 pts)

```python
def merge_k(lists):
    h = [(node.val, i, node) for i, node in enumerate(lists) if node]
    heapq.heapify(h)
    dummy = tail = Node(0)
    while h:
        val, i, node = heapq.heappop(h)
        tail.next = tail = node
        if node.next: heapq.heappush(h, (node.next.val, i, node.next))
    return dummy.next
```

The index `i` is the tie-break preventing node-vs-node comparison — the B2 trap, live. Complexity **O(N log K)** for N total elements (heap never exceeds K); space O(K). Alternative to mention: `heapq.merge` for iterables, divide-and-conquer pairwise merging (same complexity).

---

## Retention rule

Every question you missed here becomes a flashcard (the site does this automatically from exam scoring). Re-run only the missed sections in 3 days — spaced, not massed.
