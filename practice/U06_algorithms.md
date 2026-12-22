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

### D6.1 — Prefix sums, and the two-pointer trap
- **After:** `week6_algorithms/01_complexity_arrays_strings.md`
- **Time:** 40 min · **Type:** kata · **Tools:** `kata.py` → `balance_hits`
- **Question:** Count sub-arrays summing to k when values can be negative.
- **Predict:** whether a sliding window works here, before writing it.

**Do:** write the two-pointer version first and let `kata.py test balance_hits` reject it; then prefix sums + `Counter`.

**Record:** the smallest counterexample for the two-pointer version; measured exponent of the final one.

**Say it:** "Sliding windows need monotonic sums — negatives break that. Prefix sums turn 'sum of a range equals k' into 'two prefixes differ by k', which a hash map counts in one pass: O(n)."

### D6.2 — Top k with a heap
- **After:** `week6_algorithms/02_hashmaps_heaps_stacks.md`
- **Time:** 40 min · **Type:** kata · **Tools:** `kata.py` → `top_k_merchants`
- **Question:** Top k merchants by volume with deterministic tie-breaking.
- **Predict:** time at 10⁶ transactions for full sort vs `heapq.nsmallest(k, …)`.

**Do:** solve it with a `Counter` + sort; then with a heap of size k; `kata.py time` both (two solution files or `--func`).

**Record:** both timings and exponents; the tie-breaking bug if the oracle found one.

**Say it:** "Aggregation is O(n) with a hash map; selecting k of m is O(m log k) with a bounded heap instead of O(m log m) for a sort. If the stream doesn't fit in memory: count-min sketch or partial aggregates per shard."

### D6.3 — LRU two ways
- **After:** `week6_algorithms/03_linkedlists_trees.md`
- **Time:** 50 min · **Type:** kata · **Tools:** `kata.py` → `lru_cache_ops`
- **Question:** O(1) get/put with LRU eviction.
- **Predict:** time per operation for `OrderedDict` vs your own dict + doubly linked list at 10⁶ ops.

**Do:** solve with `OrderedDict.move_to_end` / `popitem(last=False)`; then implement the linked list with sentinel nodes; time both.

**Record:** the two timings; the first bug the oracle found in the linked-list version.

**Say it:** "The hash map finds the node, the doubly linked list moves it to the front in O(1). In Python I'd use `OrderedDict`, which is exactly that structure in C — and I can explain what it does underneath."

### D6.4 — Deployment order (topological sort)
- **After:** `week6_algorithms/04_graphs.md`
- **Time:** 45 min · **Type:** kata · **Tools:** `kata.py` → `deploy_order`
- **Question:** Order services by dependencies, smallest name first, `None` on a cycle.
- **Predict:** the complexity of Kahn's algorithm with a heap, and what breaks if you use a plain list as the ready set.

**Do:** Kahn + `heapq`; `kata.py test`, then `time`. Bonus: return the cycle itself with DFS colouring.

**Record:** exponent at 10⁵ services; any failing case.

**Say it:** "Kahn's algorithm repeatedly takes a node with no incoming edges; a heap makes the order deterministic at O((V+E) log V). If nodes remain at the end, there's a cycle."

### D6.5 — When greedy is wrong
- **After:** `week6_algorithms/05_recursion_dp_greedy.md`
- **Time:** 45 min · **Type:** kata · **Tools:** `kata.py` → `min_notes`
- **Question:** Fewest coins for an amount, for arbitrary denominations.
- **Predict:** whether greedy is right for CHF and for [1, 3, 4].

**Do:** greedy first — read the oracle's counterexample; then bottom-up DP; time it.

**Record:** the counterexample; DP exponent in `amount`.

**Say it:** "Greedy works only for canonical coin systems like CHF; for [1, 3, 4] it gives 3 coins for 6 where 2 suffice. The DP over amounts is O(amount × denominations) and always right."

### D6.6 — Idioms with a measurable cost
- **After:** `week6_algorithms/06_python_idioms_drills.md`
- **Time:** 40 min · **Type:** kata + bench · **Tools:** `kata.py` → `rate_limit_log`, `merge_windows`; `bench.py`
- **Question:** Which "harmless" Python idioms change the complexity?
- **Predict:** the exponent of a sliding-window limiter using `list.pop(0)` vs `deque.popleft()`.

**Do**

1. Solve `rate_limit_log` with a list and `pop(0)`, then with `deque`; `kata.py time` both.
2. Solve `merge_windows` (sort + sweep).
3. `bench.py` membership test `x in list` vs `x in set` at 10³…10⁵.

**Record:** the exponents.

**Say it:** "`list.pop(0)` shifts every element — O(n) per call, so my limiter went quadratic. `deque` pops from both ends in O(1). I know the cost of the built-ins I lean on."

---

## Practice day

### P6.1 — The reconciliation engine
- **Type:** build + failure-first · **Time:** 150 min · **Tools:** `datagen.py recon`, `kata.py` → `recon_match`, `bench.py`
- **Question:** "Design and implement reconciliation between the bank statement and our ledger." (A real interview question at payment companies — and proof P10.)
- **Hypothesis to write first:** precision and recall of an exact-match-only reconciler on the generated day; time of the naive O(n·m) matcher at 100 000 lines.

**Build the wrong way.**
```bash
python harness/datagen.py recon --n 100000 --seed 7 --out data/recon
```
`recon.py`: for each bank line, scan the ledger for the same amount and reference (nested loops). Report matched / unmatched. **Don't open `answer_key.json` yet.**

**Break it.** Time it at `--n 2000`, `5000`, `20000` — stop at the first run over two minutes and extrapolate to 100 000 from the growth (that extrapolation *is* the evidence). Then score it: `python score.py data/recon/answer_key.json report.json` — write `score.py` yourself: precision and recall per category.

**Decisions you make live**

1. Index structure: hash by (amount, normalized reference)? By reference only, then amount tolerance?
2. Normalization rules for references (case, spaces) — and the risk of false matches.
3. Date tolerance window (±1, ±2 days?) — check it against the `date_shift` cases.
4. Fees netted by the acquirer: match on reference with `bank ≤ ledger` and record the difference as a fee posting? Within what bound?
5. Splits: one bank line = several ledger entries with the same reference. Subset-sum is NP-hard in general — what's your bounded approach (same reference group, ≤ 3 items)?
6. Duplicates in the bank file: how you detect and report them rather than matching them twice.

**Fix and re-measure.** Multi-pass matcher (exact → normalized → date-tolerant → fee-netted → split → leftovers as exceptions). Score after each pass. Time at 10⁶ lines if memory allows.

**Done when**

- [ ] Precision/recall per category, naive vs final
- [ ] Times and exponents for naive (measured + extrapolated) and final (measured up to 100 k)
- [ ] An exceptions report a human could work through (what's missing, why)
- [ ] `evidence.py check` passes

**Feeds the lab:** proof P10's matcher.

### P6.2 — Timed mock coding round
- **Type:** kata (exam conditions) · **Time:** 90 min + 20 min review · **Tools:** `kata.py`, a recorder
- **Question:** Can you solve three medium problems in 90 minutes, talking, without hints?
- **Hypothesis to write first:** your expected time per kata.

**Do.** Pick three katas you haven't solved yet (or re-solve the three slowest), set a phone timer for 90 minutes, record audio. For each: clarify the problem out loud (inputs, edge cases), brute force + complexity, better approach + complexity, code, `kata.py test`, `kata.py time`.

**Decisions you make live:** when to stop optimizing and ship the working version; which edge cases to ask about; how to recover when the oracle finds a bug (narrate it — interviewers score debugging).

**Review.** Listen back at 1.5×. Note: silences longer than 20 s, complexity claims that `time` contradicted, edge cases you didn't mention.

**Done when**

- [ ] Time per kata, first failing case per kata, claimed vs measured exponent
- [ ] Three things to say differently next time
- [ ] `evidence.py check` passes

**Feeds the lab:** nothing — this one feeds you.

---

## Exam gate

- [ ] All six drills' katas green (`kata.py test`)
- [ ] P6.1 passes `evidence.py check`; P6.2 done once
- [ ] Then: `exams/EXAM_week6.md`
