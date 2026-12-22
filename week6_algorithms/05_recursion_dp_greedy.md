# Day 40 — Recursion, Backtracking, Dynamic Programming & Greedy

> **DP is the most feared interview topic and the most systematizable.** You will not derive DP from genius in the moment; you derive it from a checklist. Today installs the checklist. Backtracking and greedy come along because they're the siblings: same recursive skeleton, different pruning.

**How to use this chapter.** The sections build on each other: recursion is the tool, backtracking tries all choices, dynamic programming (DP) avoids solving the same thing twice, and greedy avoids trying at all. Work on each problem for 15 to 20 minutes before you open the hints, and open them one at a time. The code blocks build on each other and imports are written once, so keep one file open and add each block.

The four techniques answer the same kind of question, "make a series of choices", in different ways:

| Technique | At each choice | Use it when |
|---|---|---|
| Recursion | reduces the problem to a smaller one of the same kind | the data or the problem is nested |
| Backtracking | tries every option, undoes it, tries the next | you need *all* solutions, or any valid one, and the input is small |
| Dynamic programming | tries every option, but solves each subproblem once | you need the *best value* or the *number of ways* |
| Greedy | takes the best-looking option and never comes back | you can prove that this is safe |

---

## 1. Recursion — the contract discipline

### 1.1 The problem: data inside data

An order contains items, and an item can be a bundle that contains items, which can again be bundles. You need the total price. A loop handles one level. How many loops do you need for unknown depth? A function that calls itself handles any depth, because each bundle is a smaller problem of the same kind:

```python
Item = int | list["Item"]                # a price in cents, or a bundle of items


def total(item: Item) -> int:
    if isinstance(item, int):            # base case: nothing nested
        return item
    return sum(total(part) for part in item)


print(total([500, [200, 300, [50]], 100]), total([]))
```

```text
1150 0
```

(`"Item"` is in quotes because the name does not exist yet when Python evaluates that line.)

### 1.2 Three parts of a correct recursion

1. **Base case:** an input so small that you answer directly. Here: a plain price.
2. **Progress:** every recursive call gets a strictly smaller input, so the base case is reached. Here: a part is always smaller than the bundle that contains it.
3. **Trust:** you assume that the recursive call is correct for the smaller input, and only check that you combine the results correctly.

Part 3 is not hand-waving. It is **induction**: the base case is right, and if all smaller inputs are right, this one is right too. So the smallest case makes the next one right, and so on. Narrate exactly that in interviews: "assume `total` is right for each part; then the sum is right for the bundle." Don't try to follow all levels in your head.

What the computer does, with one **frame** (the memory for one running call) per level:

```text
total([500, [200, 300, [50]], 100])
├─ total(500)                     → 500
├─ total([200, 300, [50]])
│   ├─ total(200)                 → 200
│   ├─ total(300)                 → 300
│   └─ total([50])
│       └─ total(50)              → 50
│                                 → 550
└─ total(100)                     → 100
                                  → 1150
```

The two classic bugs belong to the first two parts: a forgotten base case (often the empty input), and a call with an input that isn't smaller. Both end in `RecursionError`.

### 1.3 Python realities to state once

- **The limit.** Python allows about 1,000 nested calls (`sys.getrecursionlimit()`) and then raises `RecursionError`. The limit protects against endless recursion.
- **No tail-call optimization.** If the recursive call is the last action of a function, some languages reuse the frame, and the depth costs nothing. Python doesn't. This was an explicit decision by its creator, Guido van Rossum: every call stays visible in the traceback.
- **Frames cost memory.** Recursion with depth n needs O(n) space *even if you allocate nothing* yourself.

You could raise the limit with `sys.setrecursionlimit`. For unknown depth, the safer way is to rewrite the function with your own stack, which is an ordinary list on the heap:

```python
def total_iter(item: Item) -> int:
    result = 0
    stack: list[Item] = [item]
    while stack:
        current = stack.pop()
        if isinstance(current, int):
            result += current
        else:
            stack.extend(current)        # work for later instead of a call now
    return result


deep: Item = 7
for _ in range(50_000):
    deep = [deep]                        # 50,000 levels
print(total_iter([500, [200, 300, [50]], 100]), total_iter(deep))
```

```text
1150 7
```

`total(deep)` raises `RecursionError`. This matters in production when the nesting comes from outside, for example in a JSON body: a client can send any depth.

### 1.4 The cost of a recursion

Draw the **recursion tree**: each call is a node, its recursive calls are its children. Time is the work in all nodes together. Space is the longest path from the top, because only the calls on the current path are alive.

- `total`: one node per item. O(n) time, O(depth) space.
- Halving, like binary search: one child per node, depth log₂ n. O(log n).
- A function that calls itself b times down to depth d: 1 + b + b² + … + bᵈ nodes, so O(bᵈ). The last level alone holds most of them. This is the explosion that §3 repairs.

### 1.5 Problem 1-A: Fast power

Compute `base ** exp` for an integer `exp ≥ 0` without `**` or `pow`, with O(log exp) multiplications. `power(2, 10)` → 1024. `power(3, 0)` → 1.

<details markdown="1">
<summary><strong>Hints</strong> (read one, then try again)</summary>

**Hint 1.** `power(b, e) = b · power(b, e − 1)` is correct, but has depth e. How do you get the exponent down faster?

**Hint 2.** `b¹⁰ = b⁵ · b⁵`. Compute b⁵ once and multiply it by itself. What do you do with odd exponents?

</details>

<details markdown="1">
<summary><strong>Solution</strong></summary>

```python
def power(base: int, exp: int) -> int:
    if exp == 0:
        return 1
    half = power(base, exp // 2)         # ONE call, result used twice
    return half * half * (base if exp % 2 else 1)


print(power(2, 10), power(3, 0), power(3, 5))
```

```text
1024 1 243
```

`power(2, 10)` needs 5 → 2 → 1 → 0: four more calls. The exponent is halved each time, so the depth is about log₂ exp. The bug to avoid is `power(base, exp // 2) * power(base, exp // 2)`: two calls per level, 2^(log₂ exp) = exp calls in total, and the advantage is gone.

</details>

### 1.6 The section in one minute

A correct recursion has a base case, progress towards it, and trust in the smaller result (induction). Time is the number of calls times the work per call. Space is the depth, even if you allocate nothing. Python stops at about 1,000 levels and has no tail-call optimization, so deep recursion is rewritten with an explicit stack.

---

## 2. Backtracking — exhaustive search with undo

### 2.1 The problem and how to recognise it

A payment of 100 arrived, and there are 20 open invoices. Which sets of invoices add up to exactly 100? You want the sets themselves, and there can be very many of them, so you must go through the combinations. **Backtracking** does this in an orderly way: build a solution step by step, and when a step is done or leads nowhere, undo it and try the next option.

**When you hear** permutations, combinations, subsets, N-queens (problem 2-D), sudoku, "all ways to…", "every valid…", and the input is small (n up to about 20) → backtracking. If the question is only *how many* or *what is the best value*, think of §3 first.

**The shape:** choose → recurse → un-choose.

### 2.2 All subsets, traced

*Problem.* Return all subsets of a list of different numbers. `[1, 2, 3]` has 8.

```python
def subsets(xs: list[int]) -> list[list[int]]:
    out: list[list[int]] = []
    path: list[int] = []                 # the choices made so far

    def bt(start: int) -> None:
        out.append(path[:])              # copy! path keeps mutating
        for i in range(start, len(xs)):
            path.append(xs[i])           # choose
            bt(i + 1)                    # explore (i+1: no reuse, no dups)
            path.pop()                   # un-choose
    bt(0)
    return out


print(subsets([1, 2, 3]))
```

```text
[[], [1], [1, 2], [1, 2, 3], [1, 3], [2], [2, 3], [3]]
```

The calls form a **decision tree**. Each node is one `path`, and the code visits the tree depth-first:

```text
                    []
          ┌─────────┼───────┐
         [1]       [2]     [3]
       ┌──┴──┐      │
     [1,2] [1,3]  [2,3]
       │
    [1,2,3]
```

The first steps: record `[]`. Choose 1, record `[1]`. Choose 2, record `[1, 2]`. Choose 3, record `[1, 2, 3]`. Nothing is left: undo 3, undo 2. Now the loop of the `[1]` level continues with 3: record `[1, 3]`.

**Invariant:** when `bt(start)` returns, `path` is exactly as it was when the call began. So the loop can continue as if nothing had happened. `start` guarantees that elements are only added from left to right. That is why `[2, 1]` never appears next to `[1, 2]`.

**Two bugs that kill candidates live:**

- **`out.append(path)` without `[:]`.** There is only one `path` list. Every entry of `out` would be a reference to it, and at the end it is empty: you get eight times `[]`. This is the reference semantics of Week 2 (`foundations/07_python_execution_model.md` §2).
- **A forgotten `pop()`.** The path only grows, and all later results contain old choices.

### 2.3 The knobs

Small changes to this one function solve the whole family:

| Change | What it generates | Example |
|---|---|---|
| recurse with `i + 1` | each element at most once, order irrelevant: subsets; with "record only if `len(path) == k`": combinations of size k | teams, invoice sets |
| recurse with `i` | elements may be reused: combination sum | coins, packages |
| loop over *all* unused elements | order matters: permutations | routes, schedules |
| sort, then skip `xs[i] == xs[i-1]` at the same level | no duplicate results if the input has duplicates | equal invoice amounts |

The first three are the "three knobs". The fourth can be added to any of them.

### 2.4 The cost, and why it can't be better

For subsets, each element is in or out: 2ⁿ results. Copying one costs up to n, so O(n·2ⁿ). For permutations there are n options for the first place, n − 1 for the second, and so on: n! results, O(n·n!). **Say that the output itself is that big, so no algorithm can beat it.** That's a senior observation. The space besides the output is O(n): the path and the recursion depth.

In numbers: 2²⁰ is about one million, 10! is 3.6 million. n = 20 for subsets and n = 10 for permutations are the practical limits in Python.

### 2.5 Pruning turns it into a real tool

If you want only *some* of the combinations, the tree contains branches that can't lead to a solution. **Pruning** means to detect this early and not enter them. A branch cut near the top saves its whole subtree.

Two conditions for a good prune: it must be *safe* (never cuts a branch with a solution), and it must be *cheap*, ideally O(1) per node. In combination sum (problem 2-B): sort first, and `break` when the next number is larger than what remains. All later numbers are larger still. In N-queens (2-D): three sets tell in O(1) whether a field is attacked.

"Backtracking = DFS over the decision tree + pruning": one sentence that shows you see the structure. Pruning doesn't improve the worst case, but often decides between seconds and years.

### 2.6 Problems

#### Problem 2-A: Permutations

Return all orders of a list of different numbers. `[1, 2, 3]` → 6 lists, starting with `[1, 2, 3], [1, 3, 2], [2, 1, 3]`. `[]` → `[[]]`: there is one way to order nothing.

<details markdown="1">
<summary><strong>Hints</strong> (read one, then try again)</summary>

**Hint 1.** In which moment is a path a complete result? Not at every node, as with subsets.

**Hint 2.** At each level, every element that is not in the path yet is an option. `start` doesn't help. What do you need instead?

</details>

<details markdown="1">
<summary><strong>Solution</strong></summary>

```python
def permutations(xs: list[int]) -> list[list[int]]:
    out: list[list[int]] = []
    path: list[int] = []
    used = [False] * len(xs)

    def bt() -> None:
        if len(path) == len(xs):
            out.append(path[:])
            return
        for i, x in enumerate(xs):
            if used[i]:
                continue
            used[i] = True
            path.append(x)
            bt()
            path.pop()                   # undo both changes
            used[i] = False
    bt()
    return out


print(permutations([1, 2, 3]))
```

```text
[[1, 2, 3], [1, 3, 2], [2, 1, 3], [2, 3, 1], [3, 1, 2], [3, 2, 1]]
```

O(n·n!) time, O(n) space besides the output. `if x in path` instead of `used` works for different values, but costs O(n) per check and fails with duplicates. In production: `itertools.permutations`.

</details>

#### Problem 2-B: Combination sum

Given different positive numbers and a target, return all combinations that add up to the target. Each number may be used any number of times. The order inside a combination does not matter.

`[2, 3, 6, 7], 7` → `[[2, 2, 3], [7]]`. `[2], 1` → `[]`.

<details markdown="1">
<summary><strong>Hints</strong> (read one, then try again)</summary>

**Hint 1.** Which knob of §2.3 allows reuse, and still avoids both `[2, 3]` and `[3, 2]`?

**Hint 2.** Pass the remaining amount to the recursive call. At 0 you have a solution.

**Hint 3.** Sort the numbers. When one is larger than the remaining amount, what do you know about the rest?

</details>

<details markdown="1">
<summary><strong>Solution</strong></summary>

```python
def combination_sum(xs: list[int], target: int) -> list[list[int]]:
    xs = sorted(xs)
    out: list[list[int]] = []
    path: list[int] = []

    def bt(start: int, rest: int) -> None:
        if rest == 0:
            out.append(path[:])
            return
        for i in range(start, len(xs)):
            if xs[i] > rest:
                break                    # sorted: all later ones are too large as well
            path.append(xs[i])
            bt(i, rest - xs[i])          # i, not i + 1: may be used again
            path.pop()
    bt(0, target)
    return out


print(combination_sum([2, 3, 6, 7], 7), combination_sum([2], 1))
```

```text
[[2, 2, 3], [7]] []
```

The numbers must be positive. With 0 in the list, `rest` doesn't shrink and the recursion never ends. The depth is at most target / smallest number. The time is exponential in that depth. If only the *number* of combinations is asked, this is a DP problem.

</details>

#### Problem 2-C: Subsets with duplicates

Like §2.2, but the input can contain equal numbers, and each different subset must appear once. `[1, 2, 2]` → `[[], [1], [1, 2], [1, 2, 2], [2], [2, 2]]`.

<details markdown="1">
<summary><strong>Hints</strong> (read one, then try again)</summary>

**Hint 1.** With the code of §2.2, `[1, 2]` appears twice: once with each 2. Collecting results in a set repairs the output but not the wasted work.

**Hint 2.** Sort. At one level of the tree, the options are the elements for *one position* of the path. Two equal options there lead to equal subtrees.

**Hint 3.** Skip an element if it equals its left neighbour and is not the first option of this level.

</details>

<details markdown="1">
<summary><strong>Solution</strong></summary>

```python
def subsets_with_dup(xs: list[int]) -> list[list[int]]:
    xs = sorted(xs)
    out: list[list[int]] = []
    path: list[int] = []

    def bt(start: int) -> None:
        out.append(path[:])
        for i in range(start, len(xs)):
            if i > start and xs[i] == xs[i - 1]:
                continue                 # same value, same level: same subtree
            path.append(xs[i])
            bt(i + 1)
            path.pop()
    bt(0)
    return out


print(subsets_with_dup([1, 2, 2]))
```

```text
[[], [1], [1, 2], [1, 2, 2], [2], [2, 2]]
```

The condition is `i > start`, not `i > 0`. With `i > 0`, the second 2 could never follow the first one, and `[1, 2, 2]` would be lost. O(n·2ⁿ) in the worst case.

</details>

#### Problem 2-D: N-queens

Place n queens on an n × n chessboard so that no two attack each other. A queen attacks along its row, its column and both diagonals. Return the number of solutions. n = 4 → 2, n = 8 → 92, n = 3 → 0.

<details markdown="1">
<summary><strong>Hints</strong> (read one, then try again)</summary>

**Hint 1.** Each row must contain exactly one queen. So one level of the recursion is one row, and the options are the columns.

**Hint 2.** You must know quickly whether a column or a diagonal is attacked. What is constant along a diagonal?

**Hint 3.** `row - col` is the same for all fields of a diagonal that goes down to the right. `row + col` is the same for the other direction. Keep three sets.

</details>

<details markdown="1">
<summary><strong>Solution</strong></summary>

```python
def queens(n: int) -> int:
    cols: set[int] = set()
    down: set[int] = set()               # row - col
    up: set[int] = set()                 # row + col

    def place(row: int) -> int:
        if row == n:
            return 1                     # all rows filled: one solution
        count = 0
        for c in range(n):
            if c in cols or row - c in down or row + c in up:
                continue                 # prune: attacked
            cols.add(c)
            down.add(row - c)
            up.add(row + c)
            count += place(row + 1)
            cols.remove(c)
            down.remove(row - c)
            up.remove(row + c)
        return count
    return place(0)


print([queens(n) for n in (1, 3, 4, 8)])
```

```text
[1, 0, 2, 92]
```

At most n options in row 1, n − 1 in row 2, and so on: O(n!) is an upper bound, and the diagonals cut most of it. O(n) space. To return the boards, keep the chosen column of each row in a `path` and copy it at `row == n`.

</details>

#### Problem 2-E: Sudoku

A sudoku has 9 × 9 cells. Fill the empty ones (`"."`) so that each row, each column and each of the nine 3 × 3 boxes contains the digits 1 to 9 once. Input: nine strings. Return the solved board, or an empty list if there is no solution.

<details markdown="1">
<summary><strong>Hints</strong> (read one, then try again)</summary>

**Hint 1.** One level of the recursion is one empty cell. The options are the digits that its row, column and box still allow.

**Hint 2.** You need *one* solution. So the function returns `True` when the board is complete, and every caller stops at once. Undo only when the call returned `False`.

**Hint 3.** Number the boxes: `row // 3 * 3 + col // 3` gives 0 to 8.

</details>

<details markdown="1">
<summary><strong>Solution</strong></summary>

```python
def sudoku(board: list[str]) -> list[str]:
    grid = [list(line) for line in board]
    rows: list[set[str]] = [set() for _ in range(9)]
    cols: list[set[str]] = [set() for _ in range(9)]
    boxes: list[set[str]] = [set() for _ in range(9)]
    empty: list[tuple[int, int]] = []
    for r in range(9):
        for c in range(9):
            d = grid[r][c]
            if d == ".":
                empty.append((r, c))
            else:
                for group in (rows[r], cols[c], boxes[r // 3 * 3 + c // 3]):
                    group.add(d)

    def fill(k: int) -> bool:
        if k == len(empty):
            return True                  # no empty cell left
        r, c = empty[k]
        groups = (rows[r], cols[c], boxes[r // 3 * 3 + c // 3])
        for d in "123456789":
            if any(d in group for group in groups):
                continue
            grid[r][c] = d
            for group in groups:
                group.add(d)
            if fill(k + 1):
                return True              # keep the choices, stop searching
            for group in groups:
                group.remove(d)          # wrong choice: undo
        return False
    return ["".join(line) for line in grid] if fill(0) else []


puzzle = [".....4.79", "..235.4..", ".8...21.5",
          ".45...9..", "71.43...8", "..6.79...",
          "1..643...", "2..5..3.4", ".6.9..75."]
print("\n".join(sudoku(puzzle)))
```

```text
531864279
972351486
684792135
345286917
719435628
826179543
157643892
298517364
463928751
```

With m empty cells the bound is 9ᵐ, but the three checks leave few options. The board has a fixed size, so formally it is O(1). A stronger order is to fill the cell with the fewest options first: wrong choices are then discovered near the top of the tree. The grid cell itself needs no undo here, because the next attempt overwrites it and the checks use only the sets.

</details>

### 2.7 The section in one minute

Backtracking is DFS over the tree of decisions: choose, recurse, un-choose. Record a copy of the path, and undo every change. `i + 1` gives subsets and combinations, `i` allows reuse, a `used` list gives permutations, "sorted and equal to the left neighbour at the same level" removes duplicates. The output can have 2ⁿ or n! entries, so the time can't be better. Pruning cuts branches early: it must be safe and cheap.

---

## 3. Dynamic programming — the 5-step checklist

### 3.1 The problem: solving the same thing again and again

*Climbing stairs.* You climb n steps, taking 1 or 2 at a time. In how many different ways can you do it? For n = 3: 1+1+1, 1+2, 2+1, so 3.

Look at the last move. It came either from step n − 1 or from step n − 2. These cases don't overlap and cover everything, so `ways(n) = ways(n-1) + ways(n-2)`. (These are the Fibonacci numbers.) The direct recursion is correct and hopeless:

```python
calls = 0


def ways(n: int) -> int:
    global calls
    calls += 1
    return 1 if n <= 1 else ways(n - 1) + ways(n - 2)


for n in (10, 20, 30):
    calls = 0
    print(n, ways(n), "ways,", calls, "calls")
```

```text
10 89 ways, 177 calls
20 10946 ways, 21891 calls
30 1346269 ways, 2692537 calls
```

2.7 million calls, but only 31 different questions: `ways(0)` to `ways(30)`. The tree shows the repetition:

```text
                 ways(5)
            ┌───────┴───────┐
         ways(4)          ways(3)      ◄─ computed here …
        ┌───┴────┐       ┌───┴───┐
     ways(3)  ways(2)  ways(2) ways(1)
        ▲
        └─ … and here again, with everything below it
```

These are **overlapping subproblems**: different branches need the same smaller result. **Dynamic programming** solves each different subproblem once and stores the answer. In short: **DP = recursion + overlapping subproblems + caching.** If subproblems don't repeat, as in merge sort, where the two halves have nothing in common, caching brings nothing. That is *divide and conquer*.

The second requirement is **optimal substructure**: the best solution of the whole can be built from the best solutions of the subproblems.

### 3.2 The checklist, on climbing stairs

Write it on the whiteboard, literally:

1. **State** — what does `dp[i]` (or `dp[i][j]`) *mean*? One sentence, precise. *Here: the number of ways to reach step i.*
2. **Transition** — how does a state combine smaller states? *`dp[i] = dp[i-1] + dp[i-2]`.*
3. **Base cases** — states without smaller ones. *`dp[0] = 1` (one way to do nothing) and `dp[1] = 1`.*
4. **Order** — memoized top-down (order solves itself) or tabulated bottom-up. *From small i to large i.*
5. **Answer location** — `dp[n]`? `max(dp)`? *`dp[n]`.*

Then look at which old states the transition reads. Here it is only the last two, so two variables replace the whole table. This is the **space squeeze**, O(1) instead of O(n):

```python
def climb(n: int) -> int:
    a, b = 1, 1                          # dp[0], dp[1]
    for _ in range(n - 1):
        a, b = b, a + b                  # move one step up
    return b


print([climb(n) for n in range(1, 7)], climb(30))
```

```text
[1, 2, 3, 5, 8, 13] 1346269
```

29 additions instead of 2.7 million calls.

### 3.3 Two ways to write it: coin change

*Problem.* Given coin values and an amount, return the fewest coins that add up to the amount, or −1. Each value can be used any number of times. `[1, 3, 4], 6` → 2 (3 + 3). `[2], 3` → −1.

**State:** `best(rem)` = fewest coins for the amount rem. **Transition:** the last coin is some c. Before it, the amount was `rem - c`, solved as well as possible. We don't know which c is best, so we try all: `best(rem) = 1 + min(best(rem - c) for c in coins)`. **Base:** `best(0) = 0`; negative amounts are impossible, infinity. **Answer:** `best(amount)`.

**Top-down (memoization)** is the recursion plus a cache. It is the Pythonic default, because you write the transition as it is:

```python
from functools import cache


def coin_change(coins: list[int], amount: int) -> int:
    @cache
    def best(rem: int) -> float:
        if rem == 0:
            return 0
        if rem < 0:
            return float("inf")
        return 1 + min(best(rem - c) for c in coins)
    ans = best(amount)
    return -1 if ans == float("inf") else int(ans)


print(coin_change([1, 3, 4], 6), coin_change([2], 3), coin_change([5], 0))
```

```text
2 -1 0
```

`@cache` (3.9+) is `lru_cache(maxsize=None)`: it stores every result in a dict, with the arguments as key. This gives instant senior points *if* you also say what it needs and what it costs:

- The arguments must be **hashable**. Pass an index or a tuple, not a list.
- The cache grows without limit. Here the cached function is created inside `coin_change`, so it becomes garbage after the call. On a global function the cache would stay.
- **The recursion depth remains.** With coins `[1, 2]`, this code raised `RecursionError` at an amount of 249 on Python 3.10. Each level uses several nested calls: the wrapper of the cache, `best`, and the generator. The exact number differs between versions.

By hand, the cache is a dict: at the start of `best`, `if rem in memo: return memo[rem]`, and before the return, `memo[rem] = result`. Say that you can write it.

**Bottom-up (tabulation)** fills a table from small to large. No recursion, no depth limit, and usually faster:

```python
def coin_change_table(coins: list[int], amount: int) -> int:
    dp: list[float] = [0] + [float("inf")] * amount
    for a in range(1, amount + 1):
        for c in coins:
            if c <= a:
                dp[a] = min(dp[a], dp[a - c] + 1)
    return -1 if dp[amount] == float("inf") else int(dp[amount])


print(coin_change_table([1, 3, 4], 6), coin_change_table([1, 2], 10_000))
```

```text
2 5000
```

| amount a | 0 | 1 | 2 | 3 | 4 | 5 | 6 |
|---|---|---|---|---|---|---|---|
| via coin 1: `dp[a-1] + 1` | | 1 | 2 | 3 | 2 | 2 | 3 |
| via coin 3: `dp[a-3] + 1` | | | | 1 | 2 | 3 | **2** |
| via coin 4: `dp[a-4] + 1` | | | | | 1 | 2 | 3 |
| `dp[a]` | 0 | 1 | 2 | 1 | 1 | 2 | **2** |

**Cost:** amount + 1 states, each tries all coins: O(amount × number of coins) time, O(amount) space. Note that `amount` is a value, not an input length. For an amount of 10⁹ this is useless.

**Which one?** Top-down when the transition is complicated or only a few states are really reached. Bottom-up when the depth is large or you want the space squeeze. In an interview: write top-down first, convert when asked.

### 3.4 Best among the first i: house robber

*Problem.* Houses in a row contain amounts of money. You can't take from two neighbouring houses. Return the largest possible sum. `[2, 7, 9, 3, 1]` → 12 (2 + 9 + 1).

**State:** `dp[i]` = best sum using only the first i houses. **Transition:** consider house i, whose value is `v[i-1]`. Skip it: `dp[i-1]`. Or take it, and then house i − 1 is forbidden: `dp[i-2] + v[i-1]`. So `dp[i] = max(dp[i-1], dp[i-2] + v[i-1])`. **Base:** `dp[0] = 0`, `dp[1] = v[0]`. **Answer:** `dp[n]`.

Again only the last two states are read. The compact form keeps two numbers: the best sum if the last house was taken, and if it was skipped. It's complete here, because it's one of the most-asked medium problems:

```python
def rob(vals: list[int]) -> int:
    take = skip = 0                      # best if we take/skip previous house
    for v in vals:
        take, skip = skip + v, max(take, skip)
    return max(take, skip)


print(rob([2, 7, 9, 3, 1]), rob([2, 1, 1, 2]), rob([]))
```

```text
12 4 0
```

| v | take = old skip + v | skip = max(old take, old skip) |
|---|---|---|
| start | 0 | 0 |
| 2 | 2 | 0 |
| 7 | 7 | 2 |
| 9 | 11 | 7 |
| 3 | 10 | 11 |
| 1 | **12** | 11 |

The second example shows why "all even or all odd houses" is wrong: 2 + 2 skips two houses in a row. The simultaneous assignment matters: two separate lines would use the new `take` to compute `skip`.

### 3.5 Best ending exactly at i: longest increasing subsequence

*Problem.* A **subsequence** keeps the order but may leave out elements. Return the length of the longest strictly increasing one (**LIS**). `[3, 1, 4, 2, 5, 2]` → 3 (3, 4, 5).

Try the state of §3.4: "length of the LIS among the first i". Can element i extend it? You don't know, because the state doesn't say with which value that subsequence *ends*. The transition won't write cleanly.

Change the meaning: `dp[i]` = length of the longest increasing subsequence that **ends exactly at element i**. Now the last value is known: it is `xs[i]`. Element i can be put behind every earlier element j with a smaller value: `dp[i] = 1 + max(dp[j] for j < i if xs[j] < xs[i])`, or 1 if there is none. The best subsequence can end anywhere, so the answer is `max(dp)`, not `dp[-1]`.

```python
def lis(xs: list[int]) -> int:
    dp: list[int] = []
    for i, x in enumerate(xs):
        dp.append(1 + max((dp[j] for j in range(i) if xs[j] < x), default=0))
    return max(dp, default=0)


print(lis([3, 1, 4, 2, 5, 2]), lis([5, 4, 3]), lis([]))
```

```text
3 1 0
```

| i | 0 | 1 | 2 | 3 | 4 | 5 |
|---|---|---|---|---|---|---|
| `xs[i]` | 3 | 1 | 4 | 2 | 5 | 2 |
| `dp[i]` | 1 | 1 | 2 | 2 | 3 | 2 |

O(n²): n states, up to n predecessors each. Problem 3-E brings it to O(n log n).

**"Ending at i" vs "among first i"** is the most common state-design mistake. House robber works with "among the first i". LIS needs "ending at i", because the transition must know the last value. **If your transition won't write cleanly, your state is wrong: redesign the state, not the transition.** The missing piece is always information about the past that the next choice needs.

### 3.6 Two dimensions: grid paths and edit distance

*Unique grid paths.* A robot moves from the top left to the bottom right cell of an r × c grid, only right or down. How many paths are there? The last move came from above or from the left: `dp[i][j] = dp[i-1][j] + dp[i][j-1]`. In the first row and column there is one way.

```python
def grid_paths(rows: int, cols: int) -> int:
    row = [1] * cols                     # the first row
    for _ in range(rows - 1):
        for j in range(1, cols):
            row[j] += row[j - 1]         # old row[j] = from above, row[j-1] = from the left
    return row[-1]


print(grid_paths(3, 3), grid_paths(3, 7), grid_paths(1, 5))
```

```text
6 28 1
```

For 3 × 3 the rows are `1 1 1`, `1 2 3`, `1 3 6`. Each row needs only the previous one, so one list is enough: O(r·c) time, O(c) space.

*Edit distance.* How many operations turn string `a` into string `b`, if one operation inserts, deletes or replaces one character? `"cart"` → `"cat"`: 1. Search engines use it for "did you mean", and you could use it to match merchant names with typing errors.

**State:** `dp[i][j]` = fewest operations to turn the first i characters of `a` into the first j characters of `b`. Look at the last characters of the two prefixes:

- **Equal:** nothing to do for them: `dp[i-1][j-1]`.
- **Different:** one operation, then the rest. Delete `a[i-1]`: `dp[i-1][j]`. Insert `b[j-1]`: `dp[i][j-1]`. Replace: `dp[i-1][j-1]`. So `dp[i][j]` is 1 plus the smallest of the three.

**Base:** `dp[i][0] = i` (delete everything), `dp[0][j] = j` (insert everything). **Answer:** `dp[len(a)][len(b)]`.

```python
def edit_distance(a: str, b: str) -> int:
    dp = [[0] * (len(b) + 1) for _ in range(len(a) + 1)]
    for i in range(len(a) + 1):
        dp[i][0] = i
    for j in range(len(b) + 1):
        dp[0][j] = j
    for i in range(1, len(a) + 1):
        for j in range(1, len(b) + 1):
            if a[i - 1] == b[j - 1]:
                dp[i][j] = dp[i - 1][j - 1]
            else:
                dp[i][j] = 1 + min(dp[i - 1][j], dp[i][j - 1], dp[i - 1][j - 1])
    return dp[-1][-1]


print(edit_distance("cart", "cat"), edit_distance("", "abc"), edit_distance("same", "same"))
```

```text
1 3 0
```

```text
        ""  c  a  t
   ""    0  1  2  3
   c     1  0  1  2
   a     2  1  0  1
   r     3  2  1  1      r ≠ t: 1 + min(up 1, left 1, diagonal 0) = 1
   t     4  3  2  1      t = t: diagonal = 1
```

O(len(a) · len(b)) time and space; two rows are enough if you need only the number. The index shift is the usual bug: state i means "the first i characters", so its last character is `a[i-1]`.

### 3.7 The canonical table

One problem per shape. Learn the *state meaning* column: the transition follows from it.

| Problem | State meaning | Transition | Where |
|---|---|---|---|
| Climbing stairs | ways to reach step i | `dp[i-1] + dp[i-2]` | §3.2 |
| Coin change | fewest coins for amount a | `1 + min(dp[a-c] for c)` | §3.3 |
| House robber | best loot from first i houses | `max(dp[i-1], dp[i-2] + v[i-1])` — skip or take | §3.4 |
| Longest increasing subsequence | LIS *ending at* i | `1 + max(dp[j] for j<i if xs[j]<xs[i])` — O(n²) | §3.5, 3-E |
| Maximum subarray | best sum *ending at* i | `max(x, dp[i-1] + x)` | 3-A |
| Unique grid paths | paths to cell (i,j) | `up + left` | §3.6 |
| Edit distance | ops to convert `a[:i]` → `b[:j]` | match ? diag : `1 + min(ins, del, sub)` | §3.6 |
| Longest common subsequence | LCS of `a[:i]`, `b[:j]` | match ? `diag+1` : `max(up, left)` | 3-B |
| 0/1 knapsack | best value, first i items, capacity w | `max(skip, take)` — 2D | 3-C |

### 3.8 Problems

#### Problem 3-A: Maximum subarray (Kadane)

Return the largest sum of a non-empty contiguous part of a list. `[-2, 1, -3, 4, -1, 2, 1, -5, 4]` → 6 (4, −1, 2, 1). `[-3, -1]` → −1.

<details markdown="1">
<summary><strong>Hints</strong> (read one, then try again)</summary>

**Hint 1.** "Contiguous" means that you can only extend something that ends directly before you. Which of the two state types is that?

**Hint 2.** `dp[i]` = best sum of a part that ends exactly at i. There are only two ways to build it.

</details>

<details markdown="1">
<summary><strong>Solution</strong></summary>

```python
def max_subarray(xs: list[int]) -> int:
    ending_here = best = xs[0]
    for x in xs[1:]:
        ending_here = max(x, ending_here + x)        # restart or extend
        best = max(best, ending_here)
    return best


print(max_subarray([-2, 1, -3, 4, -1, 2, 1, -5, 4]), max_subarray([-3, -1]))
```

```text
6 -1
```

This is *Kadane's algorithm*: DP in disguise, with "extend or restart" as the transition and the space squeezed to O(1). If the best sum before is negative, it can only hurt, so restart. O(n) time. The bug to avoid is starting with `best = 0`, which gives 0 for a list of negative numbers.

</details>

#### Problem 3-B: Longest common subsequence

Return the length of the longest sequence of characters that appears in both strings in the same order, not necessarily contiguous. `"abcde", "ace"` → 3. `"abc", "xyz"` → 0. (`diff` tools build on this idea, with lines instead of characters.)

<details markdown="1">
<summary><strong>Hints</strong> (read one, then try again)</summary>

**Hint 1.** Two strings, so two indices: `dp[i][j]` for the first i and the first j characters.

**Hint 2.** If the last characters are equal, they can be the end of the common subsequence. If not, at least one of them is not used.

</details>

<details markdown="1">
<summary><strong>Solution</strong></summary>

```python
def lcs(a: str, b: str) -> int:
    dp = [[0] * (len(b) + 1) for _ in range(len(a) + 1)]
    for i, x in enumerate(a, 1):
        for j, y in enumerate(b, 1):
            dp[i][j] = dp[i - 1][j - 1] + 1 if x == y else max(dp[i - 1][j], dp[i][j - 1])
    return dp[-1][-1]


print(lcs("abcde", "ace"), lcs("abc", "xyz"), lcs("", "a"))
```

```text
3 0 0
```

O(len(a) · len(b)) time and space. Row 0 and column 0 stay 0: an empty string has nothing in common with anything. To get the subsequence itself, walk back from the last cell: go diagonally and note the character where the letters are equal, otherwise go to the larger neighbour.

</details>

#### Problem 3-C: 0/1 knapsack

You have items with a weight and a value, and a container with a capacity. Each item can be taken once or not at all (0 or 1). Return the largest total value that fits. Weights are positive integers.

`items = [(1, 15), (3, 20), (4, 30)]`, written as (weight, value), capacity 4 → 35. Capacity 0 → 0.

<details markdown="1">
<summary><strong>Hints</strong> (read one, then try again)</summary>

**Hint 1.** "Best value among the first i items" is not enough. What else decides whether the next item can be taken?

**Hint 2.** The free capacity. State: `dp[i][w]` = best value with the first i items and capacity w. Skip: `dp[i-1][w]`. Take: `dp[i-1][w - weight] + value`.

**Hint 3.** Each row needs only the previous one. With a single list, in which direction must w run, so that an item isn't taken twice?

</details>

<details markdown="1">
<summary><strong>Solution</strong></summary>

```python
def knapsack(items: list[tuple[int, int]], capacity: int) -> int:
    dp = [0] * (capacity + 1)            # dp[w]: best value with capacity w, items so far
    for weight, value in items:
        for w in range(capacity, weight - 1, -1):            # from large to small
            dp[w] = max(dp[w], dp[w - weight] + value)       # skip or take
    return dp[capacity]


print(knapsack([(1, 15), (3, 20), (4, 30)], 4), knapsack([(1, 15)], 0))
```

```text
35 0
```

After item (1, 15): `0 15 15 15 15`. After (3, 20): `0 15 15 20 35`. After (4, 30): 30 < 35, no change.

Going down, `dp[w - weight]` still belongs to the previous items. Going up, it would already contain the current item, and the item could be used several times. (That is the version for unlimited copies, like coin change.) O(n · capacity) time, O(capacity) space. Like coin change, this depends on the *value* of the capacity. It is called *pseudo-polynomial*: good for 10,000, useless for 10¹².

Taking the items with the best value per weight first is a well-known wrong answer. For `[(1, 2), (4, 6)]` and capacity 4 it takes the first item (2 per unit of weight against 1.5). Then the second one doesn't fit any more: 2 instead of 6.

</details>

#### Problem 3-D: Word break

Given a string without spaces and a set of words, can the string be split completely into these words? Words can be used several times. `"ledgerapi", {"ledger", "api"}` → True. `"catsandog", {"cats", "dog", "sand", "and", "cat"}` → False.

<details markdown="1">
<summary><strong>Hints</strong> (read one, then try again)</summary>

**Hint 1.** Taking the longest matching word first is wrong: `"abcd"` with `{"abc", "ab", "cd"}`. So all options must be tried, and many of them lead to the same rest of the string.

**Hint 2.** `dp[i]` = "the first i characters can be split". Where could the last word start?

</details>

<details markdown="1">
<summary><strong>Solution</strong></summary>

```python
def word_break(s: str, words: set[str]) -> bool:
    longest = max(map(len, words), default=0)
    dp = [True] + [False] * len(s)       # the empty prefix can be split
    for i in range(1, len(s) + 1):
        dp[i] = any(dp[j] and s[j:i] in words for j in range(max(0, i - longest), i))
    return dp[-1]


print(word_break("ledgerapi", {"ledger", "api"}),
      word_break("catsandog", {"cats", "dog", "sand", "and", "cat"}))
```

```text
True False
```

In the second example, the prefixes `cat`, `cats` and `catsand` can be split, but no word fits behind them. n states, at most L starting points each (L is the longest word), and slicing costs up to L: O(n · L²) time, O(n) space.

</details>

#### Problem 3-E: LIS in O(n log n)

The same problem as §3.5, but for 10⁵ numbers.

<details markdown="1">
<summary><strong>Hints</strong> (read one, then try again)</summary>

**Hint 1.** For each length k, only one thing about all increasing subsequences of length k matters for the future: the smallest possible last value. Why?

**Hint 2.** Call this list `tails`. It is always sorted. A new x either extends the longest one, or replaces one entry.

**Hint 3.** It replaces the first entry that is ≥ x. Finding that in a sorted list is `bisect_left`.

</details>

<details markdown="1">
<summary><strong>Solution</strong></summary>

```python
from bisect import bisect_left


def lis_fast(xs: list[int]) -> int:
    tails: list[int] = []                # tails[k]: smallest end of an increasing subsequence of length k+1
    for x in xs:
        k = bisect_left(tails, x)        # first position with tails[k] >= x
        if k == len(tails):
            tails.append(x)              # longer than everything before
        else:
            tails[k] = x                 # same length, better (smaller) end
    return len(tails)


print(lis_fast([3, 1, 4, 2, 5, 2]), lis_fast([5, 4, 3]), lis_fast([]))
```

```text
3 1 0
```

`tails` after each step: `[3]`, `[1]`, `[1, 4]`, `[1, 2]`, `[1, 2, 5]`, `[1, 2, 5]`. A smaller end is better because more later numbers can follow it. `tails` is *not* itself a subsequence of the input in general; only its length is the answer. n binary searches: O(n log n). For "non-decreasing" instead of "strictly increasing", use `bisect_right`.

</details>

### 3.9 The section in one minute

DP is recursion with overlapping subproblems and a cache. Checklist: state in one precise sentence, transition, base cases, order, where the answer is. Top-down with `@cache` is quick to write, but needs hashable arguments and keeps the recursion depth. Bottom-up fills a table and often needs only the last row or the last two values. "Among the first i" is right when the next choice needs no detail of the past; otherwise use "ending exactly at i" and take the maximum. Cost: number of states × work per state.

---

## 4. Greedy — when local optimal is global optimal

### 4.1 The problem: do we have to try everything?

One meeting room, many requests. Which requests do you accept, so that the number of meetings is as large as possible? DP can solve it, but there is something simpler: a rule that tells you which meeting to take first, and never makes you regret it.

**Greedy = take the best-looking choice now, never reconsider.** No branches, no table. It's only correct when the problem has the **greedy-choice property**: some optimal solution starts with the greedy choice. *The interview skill is justifying it*, not coding it: the code is always easy, and a wrong greedy looks exactly as convincing as a right one.

### 4.2 Interval scheduling

*Problem.* Given meetings `(start, end)`, return the largest set of meetings that don't overlap. A meeting may start at the moment another one ends.

**Rule: sort by END time, take every compatible one.** The intuition: the meeting that ends first leaves the most time for the others.

```python
def max_meetings(meetings: list[tuple[int, int]]) -> list[tuple[int, int]]:
    chosen: list[tuple[int, int]] = []
    free_from = float("-inf")
    for start, end in sorted(meetings, key=lambda m: m[1]):
        if start >= free_from:           # compatible with the last chosen one
            chosen.append((start, end))
            free_from = end
    return chosen


print(max_meetings([(9, 12), (9, 10), (10, 11), (11, 13), (12, 14)]))
```

```text
[(9, 10), (10, 11), (11, 13)]
```

| meeting, by end | free from | decision |
|---|---|---|
| 9–10 | −∞ | take |
| 10–11 | 10 | take |
| 9–12 | 11 | starts at 9: skip |
| 11–13 | 11 | take |
| 12–14 | 13 | starts at 12: skip |

O(n log n) for the sort, then O(n). The chosen meetings are sorted, so comparing with the last one is enough.

**The exchange argument, in one breath:** "any optimal solution can be rewritten to use the earliest-ending meeting first without losing meetings, so greedy is optimal." In steps: let g be the meeting that ends first of all. Take any optimal solution and look at its first meeting f. g ends no later than f, so if you replace f by g, nothing after it can overlap. The number of meetings is the same. So there is an optimal solution that starts with g. The rest of the day after g is the same problem, only smaller, so the argument repeats.

**The rules that fail,** with a counterexample for each:

| Rule | Counterexample | Greedy | Optimal |
|---|---|---|---|
| earliest *start* first | (0, 10), (1, 2), (3, 4) | (0, 10): 1 | 2 |
| *shortest* first | (0, 5), (4, 7), (6, 11) | (4, 7) blocks both others: 1 | 2 |

This also answers "what is the smallest number of meetings to cancel so that none overlap?": n minus the result. Don't confuse it with "how many rooms do I need for all meetings?", which is a heap problem (`week6_algorithms/02_hashmaps_heaps_stacks.md` §2.6).

### 4.3 Jump game

*Problem.* You stand at index 0. `xs[i]` is the longest jump you may make from index i. Can you reach the last index? `[2, 3, 1, 1, 4]` → True. `[3, 2, 1, 0, 4]` → False.

It looks like DP: `dp[i]` = "can I reach i?", with O(n) work per state. But if you can reach index i, you can also reach every index before it, because each jump may be shorter than the maximum. So the set of reachable places is always a range from 0, and one number describes it:

```python
def can_reach_end(xs: list[int]) -> bool:
    reach = 0                            # farthest index we can get to so far
    for i, jump in enumerate(xs):
        if i > reach:
            return False                 # a gap: nobody gets here
        reach = max(reach, i + jump)
    return True


print(can_reach_end([2, 3, 1, 1, 4]), can_reach_end([3, 2, 1, 0, 4]))
```

```text
True False
```

In the second list, `reach` is 3 after indexes 0 to 3, and index 4 is behind the gap. O(n) time, O(1) space. Recognizing that a "looks like DP" problem is greedy is worth more than solving it slowly with DP.

### 4.4 Greedy or DP?

- If choices *interact* (taking house i forbids i + 1, so you must compare branches), it's **DP**.
- If a sorted order makes each choice provably safe, it's **greedy**. Examples: intervals by end time; Dijkstra, which finishes the nearest node first; Huffman coding, which builds the shortest binary code for a text by always joining the two rarest symbols (problem 4-B has the same structure).

**Coin change shows both.** Greedy takes the largest coin that fits. With {1, 5, 10, 25} it is always optimal. With {1, 3, 4} it isn't: 6 = 4 + 1 + 1 is three coins, 3 + 3 is two.

Why does it work for the first set? In an optimal solution there are at most four 1s (five of them are one 5), at most one 5 (two are one 10), and at most two 10s (three are 25 + 5). Two 10s and one 5 together are not possible either, because that is one 25. So the small coins add up to at most 24, and the number of 25s must be as large as possible, which is what greedy does. The same argument works for the 5s and 10s below. Coin systems with this property are called **canonical**. In {1, 3, 4}, two 3s can't be replaced by a 4 plus something as cheap, so the argument fails.

🎯 When unsure in an interview, **say:** "I suspect greedy works, but let me test it against an adversarial example; if it breaks, I'll fall back to DP." That sentence *is* the senior answer. To find a counterexample, look for tiny inputs in which the greedy choice blocks two good ones.

### 4.5 Problems

#### Problem 4-A: Fewest jumps

As in §4.3, but the last index can always be reached. Return the smallest number of jumps. `[2, 3, 1, 1, 4]` → 2 (index 0 → 1 → 4). `[7]` → 0.

<details markdown="1">
<summary><strong>Hints</strong> (read one, then try again)</summary>

**Hint 1.** "Fewest steps" sounds like BFS. Which indexes can be reached with exactly one jump? With two?

**Hint 2.** Each BFS level is a range of indexes. You need only its right end, and the farthest index reachable from inside it.

</details>

<details markdown="1">
<summary><strong>Solution</strong></summary>

```python
def fewest_jumps(xs: list[int]) -> int:
    jumps = level_end = reach = 0
    for i in range(len(xs) - 1):         # at the last index no jump is needed
        reach = max(reach, i + xs[i])
        if i == level_end:               # end of the current level: one more jump
            jumps += 1
            level_end = reach
    return jumps


print(fewest_jumps([2, 3, 1, 1, 4]), fewest_jumps([7]))
```

```text
2 0
```

Trace: index 0 is level 0, `reach` = 2, so level 1 is the range 1–2 and `jumps` = 1. In it, index 1 reaches 4. At index 2 the level ends: `jumps` = 2, and level 2 contains the last index. This is BFS without a queue: O(n) time, O(1) space. Looping to the end of the list instead of `len(xs) - 1` can count one jump too many.

</details>

#### Problem 4-B: Cheapest merge

You must merge sorted files into one. Merging two files of sizes a and b costs a + b and gives a file of size a + b. Return the smallest total cost. `[20, 30, 10, 40]` → 190. `[5]` → 0.

<details markdown="1">
<summary><strong>Hints</strong> (read one, then try again)</summary>

**Hint 1.** A file that is merged early is copied again in every later merge that contains it. Which files should be copied most often?

**Hint 2.** The smallest. Always merge the two smallest files. Which structure delivers the two smallest, while new sizes are added?

</details>

<details markdown="1">
<summary><strong>Solution</strong></summary>

```python
import heapq


def merge_cost(sizes: list[int]) -> int:
    heap = sizes[:]
    heapq.heapify(heap)
    cost = 0
    while len(heap) > 1:
        merged = heapq.heappop(heap) + heapq.heappop(heap)
        cost += merged
        heapq.heappush(heap, merged)
    return cost


print(merge_cost([20, 30, 10, 40]), merge_cost([5]))
```

```text
190 0
```

10 + 20 = 30, then 30 + 30 = 60, then 60 + 40 = 100: together 190. The exchange argument: in the tree of merges, the deepest files are copied most often. If a larger file is deeper than a smaller one, swapping them never increases the cost. So the two smallest can be placed at the deepest level, next to each other. This is Huffman's algorithm with file sizes instead of letter frequencies. n − 1 rounds with three heap operations: O(n log n). Sorting only once is wrong, because the merged files must take part as well.

</details>

### 4.6 The section in one minute

Greedy takes the best local choice and never comes back. It needs a proof, usually an exchange argument: any optimal solution can be changed to start with the greedy choice without getting worse. Maximum number of meetings: sort by end, not by start or length. Jump game: the farthest reach. Coins: greedy works for canonical systems such as {1, 5, 10, 25}, not for {1, 3, 4}. When in doubt, attack your own rule with a small counterexample, and fall back to DP.

---

## 5. Complexity of the recursive zoo

| Technique | Typical time | Space |
|---|---|---|
| plain recursion (branching b, depth d) | O(bᵈ) | O(d) stack |
| memoized DP | O(#states × transition cost) | O(#states), plus the depth of the recursion |
| tabulated DP (1D/2D) | same | often squeezable to O(1)/O(row) |
| backtracking | at least the size of the output, if you list all solutions | O(depth) besides the output |
| greedy | usually O(n log n) (the sort) | O(1) besides the sort, which can use O(n) in Python |

🎯 **"Number of states × work per state"** is the universal DP complexity formula. Use it and you'll never fumble the "what's the complexity?" follow-up. Where it comes from: with caching, the body of the function runs only once per different argument. All other calls are lookups, and they are counted in the work of the state that makes them.

Applied to this chapter:

| Problem | States | Work per state | Time |
|---|---|---|---|
| climbing stairs, house robber | n | O(1) | O(n) |
| coin change | amount | one step per coin | O(amount · coins) |
| LIS, simple form | n | look at all earlier elements | O(n²) |
| edit distance, LCS | m · n | O(1) | O(m · n) |
| knapsack | n · capacity | O(1) | O(n · capacity) |

To count the states, multiply the number of possible values of each parameter. This is also a warning: a parameter that is a *set* of items has 2ⁿ values. DP then still helps (2ⁿ instead of n!), but only for n up to about 20.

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
11. Knapsack with one list: why does the capacity loop run downwards, and which problem do you solve if it runs upwards?
12. When do you prefer bottom-up over top-down in Python?

<details markdown="1">
<summary><strong>Answers</strong></summary>

**1.** Overlapping subproblems: different branches of the recursion need the result of the same smaller problem, like `ways(3)` inside both `ways(5)` and `ways(4)`. Then it pays to store each result. In divide and conquer, such as merge sort, the parts are disjoint and nothing repeats.

**2.** State, transition, base cases, order, answer location. The symptom: the transition can't be written, because it needs a fact about the past that the state doesn't contain. Then change the state: another meaning ("ending at i") or one more dimension (the free capacity).

**3.** To put element i behind a subsequence, you must know its last value. "Length of the LIS among the first i" doesn't tell you. With "ending exactly at i", the last value is `xs[i]`, and the transition is `1 + max(dp[j])` over earlier, smaller elements. The answer is then `max(dp)`. (The fast version uses another state that also contains the last value: the smallest end for each length.)

**4.** `take = skip = 0`, then for each v: `take, skip = skip + v, max(take, skip)`, and return the larger one. `take` is the best sum if the latest house was taken, `skip` the best sum if it wasn't. The assignment must be simultaneous.

**5.** The arguments must be hashable, and the function must depend only on its arguments. The cache is unbounded: on a global function it keeps every result in memory. And the recursion depth stays: large inputs raise `RecursionError`.

**6.** `path` is one list that all levels change. Without a copy, every result is a reference to the same object, which is empty at the end: names and list entries are references, not copies. `pop()` restores the state from before the choice, so that the next option starts from the same path.

**7.** `i + 1`: subsets and combinations. `i`: combinations with reuse, such as combination sum. `used`, with a loop over all elements: permutations.

**8.** The meeting that ends first leaves the most room. Exchange: replace the first meeting of any optimal solution by the one that ends first. It ends no later, so nothing overlaps, and the number is the same. Then repeat for the rest. By duration: (0, 5), (4, 7), (6, 11). The shortest blocks the other two, 1 instead of 2.

**9.** In {1, 5, 10, 25}, any group of smaller coins that reaches 25 can be replaced by fewer coins, so an optimal solution uses as many 25s as possible, and the same holds one level lower. In {1, 3, 4}, amount 6: greedy takes 4 + 1 + 1, but 3 + 3 is better.

**10.** Number of states × work per state. Edit distance has (m + 1)·(n + 1) states, and each looks at three neighbours: O(m · n) time. The space is O(m · n), or O(n) with two rows.

**11.** Downwards, `dp[w - weight]` still holds the value without the current item, so it is taken at most once. Upwards, it may already include the item, and it can be taken again: the unbounded knapsack.

**12.** When the recursion would be deep (more than a few hundred levels), when only the last rows are needed and memory matters, or when all states are needed anyway and the loop is faster than calls. Top-down is better for complicated transitions and when only few states are reached.

</details>

---

## 7. Talking through a problem in the interview

### 7.1 What to say

The six steps from Day 36 (`week6_algorithms/01_complexity_arrays_strings.md` §9) stay the same. For choice problems, decide the technique aloud, in this order:

1. "Do you want *all* solutions, or the best value or the count?" All → backtracking, with exponential output. Best or count → go on.
2. "Is there a simple rule that is always safe?" Name one, and attack it with a small counterexample. If it survives and you can argue an exchange → greedy.
3. "Otherwise I try all options for one choice, and see which subproblems repeat." → DP. Say the **state in one full sentence** before you write any code. Interviewers grade that sentence.
4. "States times work per state: …."

### 7.2 A worked example

*"One machine runs batch jobs. Each job has a start time, an end time and a value. Jobs can't overlap. What is the largest total value?"*

> **Restate.** "Like choosing meetings, but each has a value, and I want the largest sum, not the largest number. A job may start when another ends?" *(Yes. Up to 100,000 jobs, values are positive, and every job ends after it starts.)*
>
> **Greedy, tested.** "By earliest end is optimal if all values are equal. With values it breaks: jobs (0, 2, value 1) and (1, 3, value 100). Highest value first breaks too: one long job worth 10 can block five short ones worth 9 each. So choices interact, and I use DP."
>
> **State.** "I sort by end time. `dp[i]` is the best value using only the first i jobs in this order."
>
> **Transition.** "Job i is skipped: `dp[i-1]`. Or it is taken: then I may use all jobs that end no later than its start. Because of the sorting, they are the first p jobs for some p, so `dp[p] + value`. I take the larger one. It's the house robber, but 'the previous house' becomes 'the last compatible job'."
>
> **Order, base, answer.** "From left to right, `dp[0] = 0`, answer `dp[n]`. I find p by binary search in the end times: n states × O(log n), plus the sort: O(n log n)."

```python
from bisect import bisect_right


def best_schedule(jobs: list[tuple[int, int, int]]) -> int:
    jobs = sorted(jobs, key=lambda job: job[1])
    ends = [end for _, end, _ in jobs]
    dp = [0]
    for start, _, value in jobs:
        p = bisect_right(ends, start)    # number of jobs with end <= start
        dp.append(max(dp[-1], dp[p] + value))
    return dp[-1]


print(best_schedule([(0, 2, 1), (1, 3, 100), (3, 5, 20), (4, 6, 30)]), best_schedule([]))
```

```text
130 0
```

> **Trace.** "Ends are 2, 3, 5, 6. Job 1: p = 0, dp = 1. Job 2 starts at 1: p = 0, dp = 100. Job 3 starts at 3: p = 2, 100 + 20 = 120. Job 4 starts at 4: p = 2, 100 + 30 = 130. The answer is 130."
>
> **Edges and close.** "No jobs gives 0. `bisect_right` allows a job to start exactly when another ends. If you also want the list of jobs, I walk back: if `dp[i]` differs from `dp[i-1]`, job i was taken, and I continue at its p."

If the transition doesn't come to you, write the brute-force recursion first: "I decide about the last element: take it or not." Its parameters are your state. This way is slower, but it nearly always works.

### 7.3 The answer to have ready

**Q: "How do you recognize a DP problem?"**
→ "Three signals: it asks for an optimum or a count of ways, not the solutions themselves; choices interact, so greedy local picks can be wrong; and a brute-force recursion would recompute the same subproblems. Then I follow a fixed checklist — define the state in one precise sentence, write the transition, base cases, pick memoization or tabulation, and locate the answer. Complexity is number of states times work per transition. If the transition won't write cleanly, the state is wrong — the classic fix is switching between 'best among first i' and 'best ending exactly at i'."
