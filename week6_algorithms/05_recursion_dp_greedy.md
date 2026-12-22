# Day 40 — Recursion, Backtracking, Dynamic Programming & Greedy

> **DP is the most feared interview topic and the most systematizable.** You will not derive DP from genius in the moment; you derive it from a checklist. Today installs the checklist. Backtracking and greedy come along because they're the siblings: same recursive skeleton, different pruning.

---

## 1. Recursion — the contract discipline

Every correct recursion has three parts: **base case, progress toward it, and trust** — you assume the recursive call is correct for smaller input (that's induction, not hand-waving). Narrate exactly that in interviews: "assume `fib(n-1)` is right; then…"

**Python realities to state once:**

- Recursion limit ~1000 (`RecursionError`), no tail-call optimization — Guido's explicit choice, keeps stack traces honest. Deep recursion → rewrite iteratively with an explicit stack.
- Each frame costs memory; O(n)-depth recursion is O(n) space *even if you allocate nothing*.

---

## 2. Backtracking — exhaustive search with undo

**When:** permutations, combinations, subsets, N-queens, sudoku, "all ways to…". **Shape:** choose → recurse → un-choose.

```python
def subsets(xs: list[int]) -> list[list[int]]:
    out, path = [], []
    def bt(start: int):
        out.append(path[:])              # copy! path keeps mutating
        for i in range(start, len(xs)):
            path.append(xs[i])           # choose
            bt(i + 1)                    # explore (i+1: no reuse, no dups)
            path.pop()                   # un-choose
    bt(0)
    return out
```

**The three knobs** (this parameterization solves the whole family):

- `start=i+1` → combinations/subsets (each element once, order doesn't matter)
- `start=i` → combination-sum style (may reuse elements)
- loop over *all* unused elements → permutations (order matters; track `used`)
- skip `xs[i] == xs[i-1]` at the same depth (after sorting) → dedup with duplicates present

**Two bugs that kill candidates live:** appending `path` instead of `path[:]` (every entry aliases the same list — pure Week 2 reference semantics), and forgetting the `pop()` undo. Complexity: subsets O(2ⁿ), permutations O(n!) — **say the output itself is that big, so no algorithm can beat it**; that's a senior observation.

**Pruning turns backtracking into a real tool:** sort first and `break` when the running sum exceeds target (combination sum); N-queens keeps sets of attacked columns/diagonals for O(1) validity. "Backtracking = DFS over the decision tree + pruning" — one sentence that shows you see the structure.

---

## 3. Dynamic programming — the 5-step checklist

**DP = recursion + overlapping subproblems + caching.** If subproblems don't repeat, it's just divide & conquer.

**The checklist (write it on the whiteboard, literally):**

1. **State** — what does `dp[i]` (or `dp[i][j]`) *mean*? One sentence, precise.
2. **Transition** — how does a state combine smaller states?
3. **Base cases.**
4. **Order** — memoized top-down (order solves itself) or tabulated bottom-up.
5. **Answer location** — `dp[n]`? `max(dp)`?

**Climbing stairs / Fibonacci — the seed problem:** `dp[i] = dp[i-1] + dp[i-2]`. Then immediately show the **space squeeze** — you only ever read two previous values, so O(1) space:

```python
def climb(n: int) -> int:
    a, b = 1, 1
    for _ in range(n - 1):
        a, b = b, a + b
    return b
```

**Memoized top-down — the Pythonic default:**

```python
from functools import cache

def coin_change(coins: list[int], amount: int) -> int:
    @cache
    def best(rem: int) -> float:
        if rem == 0: return 0
        if rem < 0: return float("inf")
        return 1 + min(best(rem - c) for c in coins)
    ans = best(amount)
    return -1 if ans == float("inf") else ans
```

`@cache` (3.9+) is `lru_cache(maxsize=None)` — instant senior points *if* you also say what it needs: **hashable args**, and watch memory on unbounded state spaces. State it, then show you could write the memo dict by hand.

**The canonical table — one problem per shape:**

| Problem | State meaning | Transition |
|---|---|---|
| Climbing stairs | ways to reach step i | `dp[i-1] + dp[i-2]` |
| House robber | best loot from first i houses | `max(dp[i-1], dp[i-2] + v[i])` — skip or take |
| Coin change | fewest coins for amount a | `1 + min(dp[a-c] for c)` |
| Longest increasing subsequence | LIS *ending at* i | `1 + max(dp[j] for j<i if xs[j]<xs[i])` — O(n²); mention O(n log n) patience/bisect |
| 0/1 knapsack | best value, first i items, cap w | `max(skip, take)` — 2D |
| Edit distance | ops to convert `a[:i]` → `b[:j]` | match ? diag : `1 + min(ins, del, sub)` |
| Longest common subsequence | LCS of `a[:i]`, `b[:j]` | match ? `diag+1` : `max(up, left)` |
| Unique grid paths | paths to cell (i,j) | `up + left` |

**"Ending at i" vs "among first i"** — the most common state-design mistake. LIS *must* be "ending at i" (else the transition can't extend); house robber is "among first i". If your transition won't write cleanly, your state is wrong — redesign the state, not the transition.

**House robber, complete, because it's the most-asked medium:**

```python
def rob(vals: list[int]) -> int:
    take = skip = 0                   # best if we take/skip previous house
    for v in vals:
        take, skip = skip + v, max(take, skip)
    return max(take, skip)
```

**Kadane's (max subarray) as DP in disguise:** `best_ending_here = max(x, best_ending_here + x)` — "extend or restart". Same skeleton as LIS. Pointing out that Kadane is DP with O(1) space is a nice flex.

---

## 4. Greedy — when local optimal is global optimal

**Greedy = take the best-looking choice now, never reconsider.** It's only correct when the problem has the **greedy-choice property**, and *the interview skill is justifying it*, not coding it (the code is always easy).

**Interval scheduling (max non-overlapping meetings): sort by END time**, take every compatible one. The exchange argument, in one breath: "any optimal solution can be rewritten to use the earliest-ending meeting first without losing meetings — so greedy is optimal." Sorting by start time or by duration both fail; know a counterexample for each.

**Jump game:** track the farthest reachable index; if `i > reach`, you're stuck. O(n), no DP needed — recognizing that a "looks like DP" problem is greedy is worth more than solving it slowly with DP.

**Greedy vs DP decision:** if choices *interact* (taking house i forbids i+1 → you must compare branches) it's DP; if a sorted order makes each choice provably safe (intervals, Huffman, Dijkstra, coin change *with canonical coin systems* — note US coins yes, coins {1,3,4} no) it's greedy. When unsure in an interview: **say** "I suspect greedy works, but let me test it against an adversarial example; if it breaks, I'll fall back to DP." That sentence *is* the senior answer.

---

## 5. Complexity of the recursive zoo

| Technique | Typical time | Space |
|---|---|---|
| plain recursion (branching b, depth d) | O(bᵈ) | O(d) stack |
| memoized DP | O(#states × transition cost) | O(#states) |
| tabulated DP (1D/2D) | same | often squeezable to O(1)/O(row) |
| backtracking | O(size of output) lower bound | O(depth) |
| greedy | usually O(n log n) (the sort) | O(1) |

"Number of states × work per state" is the universal DP complexity formula — use it and you'll never fumble the "what's the complexity?" follow-up.

---

## 6. Self-check

1. What turns divide-&-conquer into DP? Define overlapping subproblems.
2. Recite the 5-step DP checklist. What symptom tells you your *state* is wrong?
3. Why must LIS's state be "ending at i"? What breaks otherwise?
4. Write house robber in O(1) space. What do the two variables mean?
5. `@cache` on a recursive function: two requirements/risks?
6. Backtracking: why `path[:]` and why `pop()`? Which Week-2 concept explains the aliasing bug?
7. The three knobs (`start=i+1` / `start=i` / `used` set) — which family does each generate?
8. Interval scheduling: why sort by end time? Sketch the exchange argument and a counterexample for sort-by-duration.
9. Coin change: why does greedy work for {1,5,10,25} but not {1,3,4}? (Try amount 6.)
10. State the universal DP complexity formula and apply it to edit distance.

**Q: "How do you recognize a DP problem?"**
→ "Three signals: it asks for an optimum or a count of ways, not the solutions themselves; choices interact, so greedy local picks can be wrong; and a brute-force recursion would recompute the same subproblems. Then I follow a fixed checklist — define the state in one precise sentence, write the transition, base cases, pick memoization or tabulation, and locate the answer. Complexity is number of states times work per transition. If the transition won't write cleanly, the state is wrong — the classic fix is switching between 'best among first i' and 'best ending exactly at i'."
