# P-Week 5 — Synthesis and the Routing Table

> **The skill this week builds isn't recall — it's *routing*.** An interviewer rarely says "tell me about Fractales." They say "how do you approach performance problems?" and you need to reach the right project in under two seconds.
>
> **What it gives you:** evidence, at the moment when you need it. Knowledge that you don't connect to an example is easy to miss in an interview.
>
> **Before you rehearse,** do the check in `projects/PROJECT_QA_BANK.md` §H, so that your sentences and the public repositories agree.

---

## 1. 🎯 The routing table — the core artifact

### 1.1 How to use it

**Drill this until it's reflexive.** Any abstract question → a concrete project → a specific detail. The *hook* is the detail: something small and exact that only the person who did the work would mention. The last column gives the question numbers in `projects/PROJECT_QA_BANK.md` where the full answer is written, so that nothing in this table stays a slogan.

| If they ask about… | Route to | The specific hook | Full answer |
|---|---|---|---|
| **Multi-threading / GIL** | **Fractales** | CPU-bound: 4 threads took as long as the plain loop, 4 processes were about 3× faster | Q13, Q14 |
| **Multiprocessing costs** | **Fractales** | `imap` chunksize default of 1 → 2.26 s vs 0.034 s (~66×) | Q15, Q16 |
| **Load balancing** | **Fractales** | Points inside the Mandelbrot set run the full iteration limit; with chunks too large, one worker carries them alone | Q17, Q18 |
| **Optimisation approach** | **Fractales** | Symmetry removes half of the work — structure of the problem before micro-optimisation | Q19, Q94 |
| **Profiling / measurement** | **Fractales** | `cartesian.py` times `CartesianImage` against `CartesianArray` instead of assuming | Q24 |
| **Abstraction / framework design** | **PyCellsLib** | Four abstract classes taken from the mathematical definition, plus one coordinator | Q32–Q34 |
| **Dependency inversion** | **PyCellsLib** | `Automaton` calls only the abstract interfaces; the finished automata live in a *separate repo* | Q45, Q46 |
| **Open/Closed** | **PyCellsLib** | New automaton = new class, no edit in the core | Q45 |
| **Race conditions** | **PyCellsLib** | Simultaneous update — a read-write hazard with *no concurrency at all* | Q35, Q36 |
| **Double buffering / MVCC** | **PyCellsLib** | `flip()` swaps roles, not contents — O(1) | Q37, Q38 |
| **Performance vs correctness trade-off** | **PyCellsLib** | Border of extra cells: memory in exchange for no edge case when reading neighbours | Q39, Q40 |
| **HPC / parallel computing** | **PyCellsLib** | Halo exchange, the standard pattern for grid computations on many machines | Q41, Q48 |
| **Pipeline architecture** | **Comics Translator** | Five fallible stages: at an assumed 90% each, under 60% of pages would come out right | Q55, Q56 |
| **Observability / debugging** | **Comics Translator** | Saving every intermediate image to a parallel directory tree | Q57, Q58 |
| **Ports and adapters** | **Comics Translator** | **Your own TODO describes it** before you knew the name | Q62–Q64 |
| **ML / CV** | **Comics Translator** | Segmentation, OCR, the text-length problem | Q53, Q54, Q68 |
| **Testability** | **Comics Translator** | Importing the pipeline loads TensorFlow — that's *why* you'd add ports | Q63, Q70 |
| **Inheritance / LSP** | **AlgebraicObject** | Semigroup→Monoid→Group: subtypes *add* guarantees | Q72, Q73 |
| **When inheritance is right** | **AlgebraicObject** | The subtype keeps the same contract and can do it more *cheaply* | Q74, Q97 |
| **Caching** | **AlgebraicObject** | The cache is correct only while nobody changes the table; one cached result short-circuits another | Q76, Q77 |
| **Invariants / validation** | **AlgebraicObject** | `Monoid` and `Group` refuse to be built without identity or inverses; associativity has a check that nobody calls | Q78, Q80 |
| **Interpreters / internals** | **Turing Machine (C++)** | Lexer→parser→AST→evaluator; why CPython bytecode is intuitive | Q82, Q84 |
| **Memory management** | **Turing Machine (C++)** | Manual ownership vs Python's reference counts + cycle collector | Q85 |
| **State machines** | **Turing Machine** | Transition table — same pattern as the payment aggregate | Q81 |
| **Reproducibility** | **Snake** | The board can be saved to a text file and loaded again | Q86, Q87 |
| **CLI / developer experience** | **Fractales** / **Snake** | Argument groups, `type=` parsing, defaults in help | Q92 |
| **Proving an abstraction works** | **Cellular-automatons** | The separate repo is a consumer that knows only the public interface | Q46, Q88 |
| **Dependency injection (simple)** | **Lolcat-Translator** | A configurable dictionary with a default, and why configurable isn't the same as injected | Q89 |
| **Knowing your limits** | **AgarIO** | "It's a small prototype. I didn't get to spatial partitioning or a server." | Q90, Q91 |

### 1.2 The vocabulary in the table

You must be able to say each of these in one sentence, because the hook usually triggers the question "what do you mean by that?"

| Term | One sentence |
|---|---|
| **GIL** (Global Interpreter Lock) | The lock in the default CPython build that lets only one thread run Python bytecode at a time |
| **CPU-bound** | The work waits for the processor, not for a network or a disk |
| **IPC** (inter-process communication) | Sending data between processes; in `multiprocessing`, objects are pickled (turned into bytes) and written to a pipe |
| **Chunksize** | How many work items travel to a worker in one message |
| **Abstract base class (ABC)** | A class that declares methods without implementing them and can't be instantiated until a subclass provides them |
| **Dependency inversion** | High-level code defines the interface it needs, and the details implement it |
| **Open/Closed** | You extend behaviour by adding code, without editing code that already works |
| **LSP** (Liskov substitution principle) | A subtype must work everywhere the base type is expected, without surprises |
| **MVCC** (multi-version concurrency control) | A database keeps old row versions, so readers see a consistent state while a writer creates the new one |
| **Halo exchange** | Each process keeps a copy of its neighbours' edge cells and refreshes it every step |
| **Port / adapter** | A port is an interface defined by your core logic; an adapter is one concrete implementation of it |
| **AST** (abstract syntax tree) | The tree structure that a parser builds from source text |
| **Spatial partitioning** | Dividing the map into cells so that each object is compared only with its neighbours |

### The bridge sentence

**Always connect the project back to professional work.** Without the bridge, the interviewer hears a hobby. The pattern:

> *"[Project] is where I first hit this — [specific detail]. The same issue showed up at [Bold/Headcount365/Guane] as [professional instance]."*

A bridge is only as good as its second half, and the second half must be true. The table uses what your CV says. The blank is the concrete detail that only you know: fill it in, or use the weaker form "the same kind of trade-off appears in…".

| Project detail | Professional side (from your CV) | Your sentence |
|---|---|---|
| Chunksize: overhead per message vs work per message | Guane: FastAPI services with Celery and RabbitMQ | *"A task queue has the same trade-off as my fractal renderer: if each message carries too little work, you pay mostly for the messages. At Guane we ran Celery on RabbitMQ, and there ____."* |
| Symmetry, then measuring | Team International: profiling and lower time complexity | *"Same order at work: at Team International I profiled first and then changed the algorithm, for example ____."* |
| Core depends on interfaces, each automaton is separate | Headcount365: vendor-agnostic middleware | *"In the framework every automaton implements one contract. At Headcount365 every HR or finance vendor did: one internal model, one adapter per vendor."* |
| Checks when the object is created | Bold: authorization, void and reversal states | *"An invalid group can't be constructed, and an invalid payment transition shouldn't be possible either. At Bold ____."* |
| Saving every intermediate image | Bold: on-call for a distributed payment flow | *"When a failure is three services deep, the final error tells you little. That's why I care about evidence at each hop, on call at Bold as in that pipeline."* |
| Saving the board that shows the bug | Bold: production incidents | *"The first thing I want in an incident is the exact input that caused it."* |

---

## 2. The 30-second cards — memorise all six

### 2.1 What makes a card work

A card has three parts: **what it is** (one sentence), **the interesting problem** (one or two sentences) and **the result or lesson** (one sentence). At a calm speaking speed of about 130 words a minute, 30 seconds is **65 words** at most. Count them: many people write 120 and then speak too fast. The cards below have 35–60, which leaves room for pauses.

**Fractales.** *"CLI fractal generator — Mandelbrot, Barnsley, Sierpiński. Three fractals with three completely different compute profiles: embarrassingly parallel, inherently sequential, and recursive. It's where I learned what the GIL costs you: threads give you nothing, and processes only help if you send the work in large enough pieces."*

**PyCellsLib.** *"A framework for arbitrary cellular automata. I split the mathematical definition into four abstract classes — cell, space, neighbourhood and rule — and one coordinator that only knows those interfaces. The finished automata, like the Game of Life, are in a separate repository that uses the library from outside. It's my best example of designing a boundary."*

**Comics Translator.** *"Automatic comic page translation — a five-stage computer-vision pipeline: segment, detect, OCR, translate, composite. The segmentation comes from an open-source project; my work was putting the stages together. The hard part was that five fallible stages compound, so I saved every intermediate image to see which stage had failed."*

**AlgebraicObject.** *"Finite algebraic structures — semigroups, monoids and groups. It's the cleanest inheritance hierarchy I've written, because each subclass adds guarantees instead of restrictions. It also taught me about caching: every derived property is computed once and kept, which is only safe because the table doesn't change."*

**Turing Machine interpreter (C++).** *"An interpreter for a small language of my own, written in C++: lexer, parser, syntax tree, evaluator. It's why language runtimes feel concrete rather than magical to me. When I read how CPython compiles to bytecode and runs it on a stack machine, I recognised the same stages."*

**Snake / small projects.** *"A set of smaller pygame and command-line projects. Individually not remarkable, but there are consistent habits: complete command-line options, state that can be saved and loaded, and looking for structure in the problem before optimising."*

### 2.2 Two checks before you memorise

- **The interpreter card** describes the usual design. Your repo notes say "recursive descent" and "tree-walking"; confirm in your own source that this is what you wrote, and check whether the repository is public before you offer a link.
- **The comics card** says "an open-source project". Its name is SickZil-Machine. Know it, because people ask.

---

## 3. The five cross-project themes

**When asked "what's your engineering philosophy?" — these are your evidence-backed answers.** Don't recite all five. Choose two, give one example for each, and stop after 90 seconds.

### Theme 1 — Find the structure before optimising the code
> "My first instinct on a performance problem is to look for a property of the *problem*, not the implementation. The Mandelbrot symmetry is the clearest case: the iteration has real coefficients, so a point and its mirror image escape at the same step. I compute half of the rows and copy the rest, which no loop tuning would have given me. Same with the algebraic structures: in a finite monoid an element is cancellable exactly when it has an inverse, so one search answers two questions. That's the physics training: understand the system before you compute with it."

*Words to have ready.* **Cancellable** means that `a*x = a*y` forces `x = y`. A **monoid** is a set with an associative operation and an identity element. *Follow-up to expect:* "Is it always valid?" The symmetry only applies when the picture is centred on the real axis, and the code checks that first.

### Theme 2 — Make illegal states unrepresentable
> "I want a wrong object to be impossible to create. In my algebra library, a `Monoid` without an identity element raises an error in the constructor, and so does a `Group` with an element that has no inverse. After that, no method has to check for those two again. **The alternative is validating everywhere and hoping you didn't miss a path**, and that's how you get bugs that only appear on one code path."

*The honest addition, which makes it stronger:* "I also have the counter-example in the same library. There's a method that checks associativity, but no constructor calls it, so today you can build a 'semigroup' that isn't one. That's exactly the kind of gap I mean." *The professional version* is the payment aggregate with an explicit transition table and the `Money` type that refuses mixed currencies, from `week5_architecture/07_refactoring_project.md`: mention them only once you've built them.

### Theme 3 — The abstraction is only real if something enforces it
> "The core of PyCellsLib never imports a concrete automaton, and the automata live in a separate repository that installs the library as a dependency. That gives me a real consumer from outside. I'd now add an automatic check in CI, an import rule that fails the build when the core imports a concrete module, because **a documented convention decays, an enforced one doesn't.**"

*Words to have ready.* **import-linter** is a Python tool that reads a contract such as "`core` must not import `twodimensional`" and fails if the code breaks it (`week5_architecture/03_hexagonal_clean_onion.md` shows one). **CI** (continuous integration) runs such checks on every push.

### Theme 4 — You cannot debug what you cannot see
> "The comics pipeline taught me this hardest. Five stages, and the final image tells you nothing about which one failed. So I saved every intermediate image to a parallel directory tree and made failure diagnosable by inspection. It's the same instinct as correlation IDs in a distributed trace or saving checkpoints in a simulation — **instrument the hops, because the endpoint won't tell you.**"

*Words to have ready.* A **correlation ID** is one identifier that every service writes in its logs for the same request, so that you can follow the request through all of them.

### Theme 5 — Know what your solution isn't
> "Every one of these has something I'd do differently, and I think being able to say so precisely is more useful than defending the choice. The fractal renderer should be NumPy-vectorised, not multiprocessed. The comics pipeline stages should be injected ports — my own TODO asks for options to swap them. PyCellsLib's per-cell Python loop should be a convolution. **I'd rather name the better design than pretend the one I built was optimal.**"

*Words to have ready.* **Vectorised** means that one NumPy call works on the whole array in compiled code instead of a Python loop. A **convolution** slides a small window over a grid and sums the values under it, which is exactly "count the living neighbours of every cell" in one call.

---

## 4. Deep-dive drill — the three-follow-ups-deep test

**The real test isn't the prepared answer. It's the third follow-up.** Interviewers go deeper until you stop, on purpose: they want to see where your knowledge ends and how you behave there. Practise these chains out loud.

**How to run a chain.** Give the list of questions to a friend or to the interview simulator, or record the questions with pauses. Answer each in 20–40 seconds. Then listen for two things: did the answer start with the answer (not with background), and did you say "I" for what you did?

### Chain A — Fractales
1. *"Tell me about the fractal generator."* → the 2-minute version (Q11 in the Q&A bank).
2. *"Why processes rather than threads?"* → "The work is pure arithmetic, so it's CPU-bound. In default CPython the GIL lets one thread run bytecode at a time. I measured it: four threads took the same time as a plain loop."
3. *"What did the processes cost you?"* → "Start-up time, memory for each interpreter, and pickling: every coordinate goes to a worker as bytes and every result comes back the same way."
4. *"How did you find the chunksize problem?"* → "By comparing with a plain loop. With the default setting the parallel version is slower, which can only be overhead: `imap` sends one item per message, so you pay for a round trip per pixel." *(If you remember how you first noticed it, say that: ____.)*
5. *"How would you pick the value properly?"* → "Measure a few sizes on the target machine, with a realistic iteration limit. Too small costs messages, too large leaves workers idle. Mine is the total divided by 25, so about 25 chunks, which is around six per worker on four cores. On sixteen cores that's only one or two each, so I'd derive it from the number of workers instead."
6. *"So was multiprocessing the wrong choice?"* → **"For raw speed, probably yes — NumPy would win. It was the right choice for understanding the constraint, and I'd use NumPy in production."**

**Step 6 is the one that matters.** Being willing to say your own design wasn't optimal, without collapsing, is exactly the senior signal.

*Before you say "I measured":* run the benchmark in `projects/PROJECT_QA_BANK.md` §H on your own machine and use your numbers.

### Chain B — PyCellsLib
1. *"Tell me about the CA framework."* → the 2-minute version (Q31). CA means cellular automaton: a grid of cells that all change at the same time according to a local rule.
2. *"Why these classes?"* → "They're the four parts of the mathematical definition, and each one changes for its own reason: what a cell is, where cells live, which neighbours count, and how a cell changes. A fifth class coordinates them."
3. *"What if I want a hexagonal grid?"* → "A new `Neighborhood`, and probably a new `Topology`. A hexagonal grid can be stored in a normal array with shifted rows, so the mask depends on whether the row is odd or even. That's where it gets interesting: my interface has one mask for all cells, so I'd have to extend it. Regular grids are open for extension; this one shows the limit."
4. *"How do you know the abstraction is right?"* → "Very different automata run on the same coordinator: Wolfram's one-dimensional rules, the Game of Life, Wireworld and a forest-fire model. Wireworld and the fire model define their own rule classes in another repository, using only the public interface. It isn't a proof, but a missing piece would have shown up there."
5. *"What if a user's Rule is stateful?"* → "Then results depend on the order in which cells are visited, runs aren't repeatable, and it can't be parallelised. The interface assumes a pure function: same neighbours, same result. That should be documented. My own forest-fire rule breaks it: it draws from a global random generator."
6. *"How would you enforce it?"* → **"Honestly, in Python you mostly can't — you document it and possibly run the rule twice on the same input in a debug mode to detect nondeterminism."**

**Step 3 matters.** The quick answer is "no library change", and somebody who knows hexagonal grids will question it. Naming the limit yourself is the better answer.

### Chain C — Comics Translator
1. *"Tell me about it."* → the 2-minute version (Q51).
2. *"What was the hardest stage?"* → "OCR, reading text from an image. The lettering is stylised and all capitals, and it often sits on top of drawing."
3. *"How did you evaluate it?"* → **"I didn't, properly. That's a real gap."**
4. *"How would you?"* → "With a labelled set of pages, and one metric per stage: character error rate for OCR, and intersection over union for the detected boxes. One end-to-end number wouldn't tell me where to invest."
5. *"Which stage would you fix first?"* → "Whichever the numbers point to. I'd resist guessing before measuring."
6. *"What if you can't get labelled data?"* → **"Then I'd label 50 pages myself. That's a day of work and it's cheaper than optimising the wrong stage for a week."**

*The two metrics.* **Character error rate (CER)** is the number of inserted, deleted and replaced characters needed to turn the OCR result into the true text, divided by the length of the true text: `HELLO` read as `HELO` is 1 error in 5 characters, 20%. **Intersection over union (IoU)** compares a detected box with the true box: the area they share divided by the area they cover together. 1.0 is a perfect match, and 0.5 is a common minimum to count a box as found.

**Step 3 in that chain — admitting you never measured — is a strength, not a weakness**, provided step 4 shows you know how.

### Chain D — AlgebraicObject
1. *"Tell me about the inheritance."* → "Semigroup, monoid, group. Each one keeps all rules of the previous one and adds a guarantee."
2. *"What does the subclass override?"* → "Today, almost nothing: the subclass constructors check the extra guarantee, and the methods are inherited. The check fills the cache, so later calls are cheap."
3. *"So why have subclasses?"* → "The type is the guarantee. A function that receives a `Monoid` can call `unit()` without handling 'there is none'. What I'd add is the specialised versions, for example `has_unit` simply returning `True`."
4. *"Is a `SemiGroup` object always a semigroup?"* → **"It should be, and it isn't. The associativity check exists, but the constructor doesn't call it, because it costs n³ operations. I'd call it by default and offer an explicit way to skip it."**

---

## 5. Questions that catch people

| Question | The trap | The answer |
|---|---|---|
| **"Which project are you least proud of?"** | Sounds like an invitation to be humble; actually tests self-assessment | Pick a real one, name the specific flaw, say what you learned. AgarIO: *"It's a prototype: you can move and eat food, but there are no opponents and no server. What I took from it is that I'd rather finish something small than start something big."* |
| **"How long did X take?"** | Vagueness reads as fabrication | Be specific, and only with facts. Get them from Git (below), then: *"The history shows ____ to ____. In practice it was evenings and weekends; the part that took longest was ____."* |
| **"Did you use AI to write these?"** | Increasingly common | Answer honestly for the timeline. Fractales, the comics translator and the algebra library were last pushed in July and August 2022, before ChatGPT was released in November 2022. If you used Copilot or anything similar then, say so. Then say how you use AI now (`tooling/14_ai_in_the_backend_role.md`). |
| **"Why didn't you finish X?"** | Tests whether you rationalise | *"I got what I wanted from it — understanding the parallelism constraint — and stopped. Not every learning project needs to become a product."* |
| **"What would you show a junior?"** | Tests teaching instinct | PyCellsLib for abstraction; Fractales for measure-don't-guess. |
| **"Do these have tests?"** | Tests whether you know your own code, and whether you get defensive | *"The two libraries do: PyCellsLib and the algebra library have unit tests. The applications don't: the fractal renderer, the comics translator and the games. That's a real difference from how I work professionally. The fractal renderer is where I'd start, because the correct output is known mathematically."* |
| **"Is any of this used by anyone?"** | Tests honesty about impact | *"They're learning projects, not products. The one closest to being usable by others is PyCellsLib: it's a library with a real API, published on PyPI. I use it in my own programs and don't know of other users."* |

**Get the dates from Git.** In a clone of the project, these two commands print the date of the first and of the last commit. `--reverse` lists the oldest commit first, `%ad` is the author date, and `head -1` keeps one line.

```bash
git log --reverse --format=%ad --date=short | head -1
git log -1 --format=%ad --date=short
```

As a cross-check, GitHub shows these dates for when the repository was created and last pushed: Fractales December 2017 and July 2022; AlgebraicObject March 2019 and July 2022; PyCellsLib November 2020 and January 2023; the comics translator April and August 2022.

---

## 6. This week's schedule

Each day is 45–60 minutes. "Done when" tells you when to stop.

| Day | Work | Done when |
|---|---|---|
| **1** | **Memorise the routing table (§1).** Cover the two middle columns, or have someone name abstract topics; you name the project and hook in under 3 seconds. | 25 of the 29 rows are right without hesitation |
| **2** | Record all six 30-second cards (§2) on your phone. Re-record until each is 25–35 seconds and fluent. | Six recordings you'd be happy to send to somebody |
| **3** | Write the five themes (§3) in your own words. **These are your engineering philosophy — they must sound like you.** | Each theme is four sentences or fewer, with one example |
| **4** | Run all four deep-dive chains (§4) out loud. Have someone push to the last follow-up. | You reach the last step of each chain without reading |
| **5** | Drill `projects/PROJECT_QA_BANK.md` — 20 questions, cold, timed, from at least four different sections. | Every ⚠️ and ❌ is written on tomorrow's list |
| **6** | Add your best project stories to `MY_STORIES.md` in STAR form (below). | Two stories, each under two minutes |
| **7** | Full mock: `FINAL_MOCK_INTERVIEW.md`, but route *every* technical answer through a project. | You used at least three projects and named one flaw |

`MY_STORIES.md` is your private story file. It's listed in `.gitignore`, so Git never uploads it. `week4_architecture/05_leadership_star.md` §5.1 has the page to copy for each story.

**Day 6 in detail.** STAR means situation, task, action, result. The Fractales chunksize story is already written out in `week4_architecture/05_leadership_star.md` §2.3: rehearse that one. The second story is a technical decision, and you complete it:

> **[S]** "I'd written several cellular automata, and each program repeated the same loop, the same border handling and the same drawing code. *(Check: is that how it started? If not: ____.)* **[T]** I wanted to add a new automaton by writing only its rule. **[A]** I started from the mathematical definition and made each part an abstract class. The coordinator uses only those. The difficult part was that all cells must change at the same time, so the space keeps two copies, one to read and one to write, and swaps their roles after each step. To check the boundary I put the finished automata in a separate repository. **[R]** Wolfram's rules, the Game of Life, Wireworld and a forest-fire model use the same core. Implementing Life takes ____ lines. Next time I'd ____."

---

## 7. Final self-check

- [ ] Given any of ~25 abstract topics, I name the right project and hook in under 3 seconds
- [ ] All six 30-second cards, cold, no filler
- [ ] The 2-minute version of each of the four major projects (Q11, Q31, Q51, Q71)
- [ ] Three follow-ups deep on any project without hedging
- [ ] One measured number per major project, measured by me on my machine
- [ ] One honest flaw per project, volunteered
- [ ] The five themes, in my own words
- [ ] A bridge sentence connecting each project to Bold, Headcount365, Guane or Team International
- [ ] Whiteboard the PyCellsLib class diagram and the Comics pipeline from memory
- [ ] I've done the check in `projects/PROJECT_QA_BANK.md` §H, and every claim matches the code
- [ ] Comfortable saying "I didn't measure that" and "that wasn't the optimal choice"

**The numbers you can own today**, so that the fifth line is possible: Fractales has the benchmark in §H of the Q&A bank. For PyCellsLib, time one generation of the Game of Life on a 200×200 grid with your framework and with NumPy (Q49 explains how). For the comics translator, count on ten pages how many bubbles come out right. For AlgebraicObject, time the associativity check for 10, 20 and 40 elements: it should grow about eight times whenever the size doubles, because 2³ = 8.

**The last line of the checklist is the one.** What interviewers remember is the sound of someone who assesses their own work accurately — and your projects are the easiest place to demonstrate it, because nobody is judging you for a personal project's flaws. They're judging whether you can see them.
