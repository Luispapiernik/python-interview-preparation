# Week 6 Checkpoint Exam — Algorithms & Data Structures

**Time: 2 hours. No notes, no IDE for Sections A–C; real editor (no autocomplete) for Section D.**
**Total: 100 points.** Target ≥ 80. Sections A–C are spoken/written; Section D is live-coded **out loud, timed**. Section D takes 65 minutes, so plan about 55 minutes for A–C.

---

## Section A — Complexity & Patterns (25 pts)

**A1. (5 pts)** Why is `list.append` amortized O(1)? Define amortized analysis. Then give the time cost of the following (for the slice, the memory cost too): `x in list`, `x in set`, `list.pop(0)`, `heapq.heapify`, string `+=` in a loop, `xs[a:b]`.

**A2. (5 pts)** State the input-size heuristic: what complexity budget do n ≈ 20, 3×10³, 10⁶, 10⁸ each suggest, for plain Python and a time limit of a few seconds? Where does that heuristic come from?

**A3. (5 pts)** Name the pattern and the complexity for each phrase, in under 5 seconds each: (a) "pair summing to target in a *sorted* array", (b) "longest substring with at most K distinct chars", (c) "next greater element", (d) "minimum eating speed such that…", (e) "count subarrays with sum k, negatives allowed".

**A4. (5 pts)** Write `bisect_left(xs, target)` (the first index whose value is ≥ target) from memory with the half-open invariant stated. Then explain "binary search on the answer" — the required property and one example.

**A5. (5 pts)** The sliding-window invariant: state it, and prove the O(n) bound despite nested loops. Which *other* structure from this week uses the identical amortization argument?

---

## Section B — Structures (25 pts)

**B1. (5 pts)** One-pass two-sum (return the indices of two elements that add up to a target): code sketch, why insert-after-check, and both trade-off axes vs the sorted+two-pointer approach.

**B2. (5 pts)** Top-K largest from a stream of n elements: structure, complexity, memory, why not sort — and the tuple-comparison trap plus its fix.

**B3. (5 pts)** LRU cache: why dict + doubly-linked list specifically? Why do singly-linked lists and plain lists each fail? Sketch the `OrderedDict` version. Follow-ups: thread safety? TTL?

**B4. (5 pts)** Prove the monotonic-stack solution to daily-temperatures (for each day, how many days until a warmer one?) is O(n). Then: `list.pop(0)` inside BFS — what happens to complexity and what's the fix?

**B5. (5 pts)** Floyd's cycle detection: why must the pointers meet? How do you find the cycle entry? And the BST question: why is it wrong to check validity by comparing each node only with its two children — give the counterexample and the range-propagation fix.

---

## Section C — Graphs & DP (25 pts)

**C1. (5 pts)** BFS vs DFS: what each finds, memory profiles, and the visited-marking bug in BFS that changes complexity.

**C2. (6 pts)** Kahn's algorithm: walk it, prove that the output has fewer than n nodes ⟺ there is a cycle, and name two real systems from your own work/stack that are topological-sort problems.

**C3. (5 pts)** Dijkstra in Python: why lazy deletion instead of decrease-key, why it's correct, why negative weights break it, and what replaces it.

**C4. (5 pts)** The 5-step DP checklist. Apply it to coin change (fewest coins) — state, transition, base, order, answer — then give the complexity via the universal formula.

**C5. (4 pts)** "Ending at i" vs "among first i": which does LIS need and why? Which does house robber use (largest sum without taking two neighbours)? What symptom tells you your state design is wrong?

---

## Section D — Live coding (25 pts) — timed, narrated, self-tested

**D1. (6 pts)** *15 min.* Given a string, return the length of the longest substring without repeating characters: `"abcabcbb"` → 3. Pattern named up front, complexity stated before coding, edge cases self-tested.

**D2. (6 pts)** *15 min.* Course Schedule: given `n` courses, numbered 0 to n−1, and pairs `(before, after)`, return a valid order, or `[]` if there is none. `4, [(0, 1), (0, 2), (1, 3), (2, 3)]` → for example `[0, 1, 2, 3]`. Explain the cycle answer.

**D3. (6 pts)** *15 min.* Coin change: the fewest coins that add up to `amount`, or −1. Coins can be reused: `[1, 3, 4], 6` → 2. Write it with `@cache`, then convert it to bottom-up, as if the interviewer had asked.

**D4. (7 pts)** *20 min.* Merge K sorted **linked** lists with a heap, including the tie-break fix. A node has `val` and `next`; the input is a Python list of heads, and a head can be `None`. `1→4`, `2→3→5`, empty → `1→2→3→4→5`. Write the small `Node` class yourself. State complexity in terms of total elements and K.

**Score each D on the drill rubric (pattern named / complexity first / ran first try / edges self-tested / narrated).** A silent correct solution loses 2 of its points — narration is the deliverable.

---

## Scoring

| Range | Verdict |
|---|---|
| 90–100 | Algorithms are interview-ready. Maintain with 2 drills/week. |
| 80–89 | On target. Rotate the missed patterns back into the daily drill. |
| 65–79 | Redo Days 40–41; the drill gauntlet again in 3 days. |
| < 65 | Redo Week 6 with the recognition tables as flashcards first. |

**Hard rule:** A3 (pattern recognition) must be *instant* — recognition speed is what frees working memory for the actual coding under interview pressure.

**Answers: `EXAM_week6_ANSWERS.md`.** Open the file only after you have finished all sections. It has a model answer and a point-by-point marking guide for each question.
