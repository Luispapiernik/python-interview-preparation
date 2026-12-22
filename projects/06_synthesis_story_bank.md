# P-Week 5 — Synthesis and the Routing Table

> **The skill this week builds isn't recall — it's *routing*.** An interviewer rarely says "tell me about Fractales." They say "how do you approach performance problems?" and you need to reach the right project in under two seconds.
>
> **This is the week that fixes the actual problem in your feedback**, which was never knowledge — it was evidence you had and didn't spend.

---

## 1. 🎯 The routing table — the core artifact

**Drill this until it's reflexive.** Any abstract question → a concrete project → a specific detail.

| If they ask about… | Route to | The specific hook |
|---|---|---|
| **Multi-threading / GIL** | **Fractales** | CPU-bound, measured threads giving nothing, processes giving ~4× |
| **Multiprocessing costs** | **Fractales** | `imap` chunksize default of 1 → 2.26 s vs 0.034 s (~66×) |
| **Load balancing** | **Fractales** | Mandelbrot interior runs full iteration limit; chunk too coarse and one worker carries it alone |
| **Optimisation approach** | **Fractales** | Symmetry gives a free 2× — algorithmic structure before micro-optimisation |
| **Profiling / measurement** | **Fractales** | Benchmarked `CartesianImage` vs `CartesianArray` rather than assuming |
| **Abstraction / framework design** | **PyCellsLib** | Five ABCs derived from the mathematical definition |
| **Dependency inversion** | **PyCellsLib** | Library depends only on ABCs; concrete automata in a *separate repo* |
| **Open/Closed** | **PyCellsLib** | New automaton = new subclass, zero library edits |
| **Race conditions** | **PyCellsLib** | Simultaneous update — a read-write hazard with *no concurrency at all* |
| **Double buffering / MVCC** | **PyCellsLib** | `flip()` swaps roles not contents — O(1) |
| **Performance vs correctness trade-off** | **PyCellsLib** | Ghost-cell border: space for a branch-free inner loop |
| **HPC / parallel computing** | **PyCellsLib** | Halo exchange, the MPI stencil pattern |
| **Pipeline architecture** | **Comics Translator** | Five fallible stages; errors compound to <60% |
| **Observability / debugging** | **Comics Translator** | Dumping every intermediate to a parallel directory tree |
| **Ports and adapters** | **Comics Translator** | **Your own TODO describes it** before you knew the name |
| **ML / CV** | **Comics Translator** | Segmentation, OCR, the localisation length problem |
| **Testability** | **Comics Translator** | Can't test without loading TensorFlow — that's *why* you'd add ports |
| **Inheritance / LSP** | **AlgebraicObject** | Semigroup→Monoid→Group: subtypes *add* guarantees |
| **When inheritance is right** | **AlgebraicObject** | Subtype honours the same contract more *cheaply* |
| **Caching** | **AlgebraicObject** | Immutability is what makes the cache sound; dependent caches short-circuit |
| **Invariants / validation** | **AlgebraicObject** | O(n³) associativity check once, at construction |
| **Interpreters / internals** | **Turing Machine (C++)** | Lexer→parser→AST→evaluator; why CPython bytecode is intuitive |
| **Memory management** | **Turing Machine (C++)** | Manual ownership vs Python's refcount + cycle collector |
| **State machines** | **Turing Machine** / **Snake** | Transition tables — same pattern as the payment aggregate |
| **Reproducibility** | **Snake** | Serialisable board state → replay the exact bug |
| **CLI / developer experience** | **Fractales** / **Snake** | Argument groups, `type=` parsing, defaults in help |
| **Proving an abstraction works** | **Cellular-automatons** | The separate repo *is* the fitness function |
| **Dependency injection (simple)** | **Lolcat-Translator** | Injectable dictionary with a sensible default |
| **Knowing your limits** | **AgarIO** | "It's a template. I didn't get to the spatial partitioning." |

### The bridge sentence

**Always connect the project back to professional work.** The pattern:

> *"[Project] is where I first hit this — [specific detail]. The same issue showed up at [Bold/Headcount365/Guane] as [professional instance]."*

**Worked examples:**

- *"The chunksize problem in the fractal renderer is the same shape as batching in the payment pipeline — per-item overhead versus batch latency."*
- *"PyCellsLib's separate-repo boundary is the same idea as the import-linter contract I'd put in CI now — an executable check that the abstraction holds."*
- *"The comics pipeline's compounding errors are why I care about per-stage observability in the payment flow, where a failure three services deep tells you nothing at the edge."*

---

## 2. The 30-second cards — memorise all six

**Fractales.** *"CLI fractal generator — Mandelbrot, Barnsley, Sierpiński. Three fractals with three completely different compute profiles: embarrassingly parallel, inherently sequential, and recursive. It's where I actually learned what the GIL costs you."*

**PyCellsLib.** *"A framework for arbitrary cellular automata. I decomposed the mathematical definition into five abstract base classes and wrote the coordination against only those. The concrete automata live in a separate repo, which proves the abstraction holds."*

**Comics Translator.** *"Automatic comic page translation — a five-stage CV pipeline: segment, detect, OCR, translate, composite. The hard part was that five fallible stages compound, so most of the work was observability rather than any single stage."*

**AlgebraicObject.** *"Finite algebraic structures — semigroups through groups. It's the cleanest inheritance hierarchy I've written, because each subclass adds guarantees rather than constraints, and the specialisation buys real performance."*

**Turing Machine interpreter (C++).** *"A custom language interpreter — lexer, recursive-descent parser, AST, tree-walking evaluator. It's why language runtimes feel concrete rather than magical to me."*

**Snake / small projects.** *"A set of smaller pygame and CLI projects. Individually not remarkable, but there are consistent habits — proper CLIs, serialisable state for reproducibility, and looking for mathematical structure before optimising."*

---

## 3. The five cross-project themes

**When asked "what's your engineering philosophy?" — these are your evidence-backed answers.**

### Theme 1 — Find the structure before optimising the code
> "My first instinct on a performance problem is to look for a property of the *problem*, not the implementation. The Mandelbrot symmetry is the clearest case — a free 2× from the fact that the iteration has real coefficients, which no amount of loop tuning would have given me. Same with the algebraic structures, where a theorem turns an O(n²) cancellability check into O(1). That's the physics training: understand the system before you compute with it."

### Theme 2 — Make illegal states unrepresentable
> "It shows up across all of them. The algebraic structures validate associativity at construction — O(n³) once, so every method afterwards can assume it. The `Money` value object in the refactoring project refuses to mix currencies. The payment aggregate has an explicit transition table. **The alternative is validating everywhere and hoping you didn't miss a path**, and that's how you get bugs that only appear on one code path."

### Theme 3 — The abstraction is only real if something enforces it
> "PyCellsLib's concrete automata live in a separate repository — that's not organisational tidiness, it's a check. If the framework had leaked a dependency, the split wouldn't work. I'd now do that with an import-linter contract in CI, but the principle is the same: **a documented convention decays, an enforced one doesn't.**"

### Theme 4 — You cannot debug what you cannot see
> "The comics pipeline taught me this hardest. Five stages, and the final image tells you nothing about which one failed. So I dumped every intermediate to a parallel directory tree and made failure diagnosable by inspection. It's the same instinct as correlation IDs in a distributed trace or checkpointing a physics simulation — **instrument the hops, because the endpoint won't tell you.**"

### Theme 5 — Know what your solution isn't
> "Every one of these has something I'd do differently, and I think being able to say so precisely is more useful than defending the choice. The fractal renderer should be NumPy-vectorised, not multiprocessed. The comics pipeline stages should be injected ports — my own TODO says so. PyCellsLib's per-cell Python loop should be a convolution. **I'd rather name the better design than pretend the one I built was optimal.**"

---

## 4. Deep-dive drill — the three-follow-ups-deep test

**The real test isn't the prepared answer. It's the third follow-up.** Practise these chains out loud.

### Chain A — Fractales
1. *"Tell me about the fractal generator."* → 2-min version
2. *"Why processes rather than threads?"* → GIL, CPU-bound, measured
3. *"What did the processes cost you?"* → spawn, pickling, IPC
4. *"How did you find the chunksize problem?"* → benchmarked; `imap` defaults to 1
5. *"How would you pick the value properly?"* → measure across core counts; better still, vectorise
6. *"So was multiprocessing the wrong choice?"* → **"For raw speed, probably yes — NumPy would win. It was the right choice for understanding the constraint, and I'd use NumPy in production."**

**Step 6 is the one that matters.** Being willing to say your own design wasn't optimal, without collapsing, is exactly the senior signal.

### Chain B — PyCellsLib
1. *"Tell me about the CA framework."* → 2-min
2. *"Why five classes?"* → five independent axes of change
3. *"What if I want a hexagonal grid?"* → new `Topology` + `Neighborhood`; no library change — that's OCP concretely
4. *"How do you know the abstraction is right?"* → separate repo compiles; a leak would break it
5. *"What if a user's Rule is stateful?"* → breaks determinism and future parallelisation; should be documented and ideally enforced
6. *"How would you enforce it?"* → **"Honestly, in Python you mostly can't — you document it and possibly run the rule twice on the same input in a debug mode to detect nondeterminism."**

### Chain C — Comics Translator
1. *"Tell me about it."* → 2-min
2. *"What was the hardest stage?"* → OCR on stylised all-caps lettering over art
3. *"How did you evaluate it?"* → **"I didn't, properly. That's a real gap."**
4. *"How would you?"* → labelled set, per-stage metrics — CER for OCR, IoU for detection — because end-to-end doesn't tell you where to invest
5. *"Which stage would you fix first?"* → whichever the per-stage numbers implicate — and I'd resist guessing before measuring
6. *"What if you can't get labelled data?"* → **"Then I'd label 50 pages myself. That's a day of work and it's cheaper than optimising the wrong stage for a week."**

**Step 3 in that chain — admitting you never measured — is a strength, not a weakness**, provided step 4 shows you know how.

---

## 5. Questions that catch people

| Question | The trap | The answer |
|---|---|---|
| **"Which project are you least proud of?"** | Sounds like an invitation to be humble; actually tests self-assessment | Pick a real one, name the specific flaw, say what you learned. AgarIO: *"It's a template that never became a project. What I took from it is that I'd rather finish something small than scaffold something big."* |
| **"How long did X take?"** | Vagueness reads as fabrication | Be specific even if approximate. *"Fractales was a few weekends over a couple of months — the Mandelbrot parallelisation was one evening, the palette handling took far longer than expected."* |
| **"Did you use AI to write these?"** | Increasingly common | Answer honestly for the timeline. Most predate widespread LLM use; say so plainly, and say how you use AI now. |
| **"Why didn't you finish X?"** | Tests whether you rationalise | *"I got what I wanted from it — understanding the parallelism constraint — and stopped. Not every learning project needs to become a product."* |
| **"What would you show a junior?"** | Tests teaching instinct | PyCellsLib for abstraction; Fractales for measure-don't-guess. |
| **"None of these have tests."** | Tests whether you get defensive | *"Correct, and that's a real difference between my personal and professional standards. The physics-adjacent ones are the most testable — a CA has provably correct next generations. It's the first thing I'd add."* |
| **"Is any of this used by anyone?"** | Tests honesty about impact | *"No — they're learning projects, not products. The one closest to being usable by others is PyCellsLib, because it's a library with a real API."* |

---

## 6. This week's schedule

| Day | Work |
|---|---|
| **1** | **Memorise the routing table (§1).** Have someone name abstract topics; you name the project and hook in under 3 seconds. |
| **2** | Record all six 30-second cards (§2). Re-record until each is exactly 30 seconds and fluent. |
| **3** | Write the five themes (§3) in your own words. **These are your engineering philosophy — they must sound like you, not like me.** |
| **4** | Run all three deep-dive chains (§4) out loud. Have someone push to follow-up 6. |
| **5** | Drill `PROJECT_QA_BANK.md` — 20 questions, cold, timed. |
| **6** | Add your best project stories to `MY_STORIES.md` in STAR form. **The Fractales chunksize story and the PyCellsLib framework story both work as behavioural answers about technical decisions.** |
| **7** | Full mock: `FINAL_MOCK_INTERVIEW.md`, but route *every* technical answer through a project. |

---

## 7. Final self-check

- [ ] Given any of ~25 abstract topics, I name the right project and hook in under 3 seconds
- [ ] All six 30-second cards, cold, no filler
- [ ] The 2-minute version of each of the four major projects
- [ ] Three follow-ups deep on any project without hedging
- [ ] One measured number per major project
- [ ] One honest flaw per project, volunteered
- [ ] The five themes, in my own words
- [ ] A bridge sentence connecting each project to Bold, Headcount365, or Guane
- [ ] Whiteboard the PyCellsLib class diagram and the Comics pipeline from memory
- [ ] Comfortable saying "I didn't measure that" and "that wasn't the optimal choice"

**That last line is the one.** The interviewer already said you *meet* the bar. What moves you up a band is the sound of someone who assesses their own work accurately — and your projects are the easiest place to demonstrate it, because nobody is judging you for a personal project's flaws. They're judging whether you can see them.
