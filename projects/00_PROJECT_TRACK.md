# The Project Portfolio Track — 5 Weeks, Parallel

> **Run this alongside the main program, not instead of it.** ~45–60 min/day, in the evening, after the day's technical block. You already know this material — the work is *retrieval and articulation*, not learning.
>
> **The goal:** be able to talk about any project for 30 seconds, 2 minutes, or 15 minutes; go three follow-ups deep on any decision; and name the design patterns and trade-offs without hesitating.

---

## 1. Why this track is worth an hour a day

Reread the interviewer's summary:

> **Strongest:** *"Relevant experience with the Python core skill"* · *"Problem-solving skills"* · *"Readiness to learn new languages/technologies"*

Those three are exactly what your projects demonstrate. But **your interview scored 1/4 on Cloud while the same feedback praised your AWS experience** — the pattern across your whole scorecard is *evidence you have and didn't spend.*

**Here's the thing that makes this track unusually high-value: your projects independently cover the exact areas you were marked down on.**

| Scorecard gap | The project that answers it |
|---|---|
| **Python.Core 3/4** — *"struggled explaining multi-threading"* | **Fractales** — real `multiprocessing.Pool`, measured chunksize tuning, a GIL-bound workload you actually parallelised |
| **Solution Architecture 2/4** — patterns, SOLID | **PyCellsLib** — a 5-ABC plugin framework. It *is* dependency inversion, OCP, and Template Method, built before you knew the names |
| **DDD / Hexagonal (CV claims)** | **Py-Comics-Translator** — a 5-stage pipeline whose own TODO says "add options for different OCRs, translators, segmenters" — you identified the need for ports yourself |
| **Design patterns** | **AlgebraicObject** — Semigroup → Monoid → Group is a textbook LSP case study, with a real caching strategy |
| **Testing 3/4** | Every project — invariant checking, validation, what you'd test now |
| **Leadership 1/4** | These are self-directed projects: you chose the problem, the scope, and the architecture |

**So this track is not separate from the interview prep. It's the evidence layer for it.**

---

## 2. The 5-week schedule

| Week | Project | Pairs with main-program week |
|---|---|---|
| **P1** | **Fractales** — parallelism, math→code, CLI design | Week 2 (GIL, multiprocessing) — *do these together, they reinforce* |
| **P2** | **PyCellsLib** — framework design, ABCs, plugin architecture | Week 5 (SOLID, DIP, patterns) |
| **P3** | **Py-Comics-Translator** — ML/CV pipeline, staged architecture | Week 5 (hexagonal, ports) |
| **P4** | **AlgebraicObject + Turing Machine + games** — algebra, interpreters, game loops | Week 5 (LSP, inheritance) |
| **P5** | **Synthesis** — story bank, Q&A drills, routing table | Week 5 exam + final mock |

**Deliberate pairing.** On Day 8 you'll study the GIL in theory; that evening you study the Mandelbrot parallelisation you actually wrote. The theory sticks because it has a hook, and the project gets a vocabulary.

---

## 3. The universal project narrative — use this shape every time

Every project answer follows the same six beats. **Internalise the shape, not the words.**

| Beat | Content | Time |
|---|---|---|
| **1. What and why** | One sentence on what it does. One on why you built it. | 10s |
| **2. The interesting problem** | Not "I built a fractal generator" — *"the interesting part was that rendering is embarrassingly parallel but wildly load-imbalanced"* | 20s |
| **3. The design decision** | What you chose, what you rejected, why | 30s |
| **4. The obstacle** | What went wrong, how you diagnosed it | 30s |
| **5. The measured result** | A number wherever possible | 15s |
| **6. What you'd do differently** | **Never skip this.** It's what separates senior from enthusiastic. | 15s |

**Total ≈ 2 minutes.** Beat 6 is the one candidates omit and the one interviewers weight most — it demonstrates you've kept thinking about the work after shipping it.

### The three lengths you need for each project

- **30 seconds** — beats 1, 2, 5. For "what else have you built?"
- **2 minutes** — all six. For "tell me about a project."
- **15 minutes** — whiteboard the architecture, walk the code, defend every decision. For a deep-dive round.

---

## 4. Four rules for talking about personal projects

**1. Lead with the engineering problem, not the domain.**
❌ *"It generates the Mandelbrot set, which is the set of complex numbers c where z²+c stays bounded…"*
✅ *"It's a fractal renderer, but the interesting engineering is that it's a CPU-bound embarrassingly-parallel workload with severe load imbalance — which makes it a good case study in why naive multiprocessing doesn't help."*

The interviewer doesn't care about fractals. They care about whether you can identify what's hard.

**2. Be honest about scope.** These are personal projects. Say so. *"This was a learning project, so I optimised for understanding rather than production readiness — there's no test suite, and I'd write one first if I picked it up again."* **Over-claiming on a personal project is the fastest way to lose credibility**, because two follow-ups will find the edge.

**3. Have a number.** "It got faster" is worthless. "The default `imap` chunksize is 1, so per-item IPC dominated; setting it to n/25 took a benchmark run from 2.3 seconds to 0.03" is memorable and unfakeable.

**4. Volunteer the flaw.** Every project below has a section of honest critique. **Use it.** Saying *"the `getattr(self, f'a_{index}')` in the Barnsley transforms is genuinely bad — I'd use a list of coefficient tuples"* proves you can review your own code, which is exactly what a senior does.

---

## 5. Daily structure (45–60 min)

| Block | Time | Work |
|---|---|---|
| **Read the code** | 15 min | Open the actual repo. Read the file for today. **Not the notes — the code.** |
| **Reconstruct** | 15 min | Write down *why* you made each decision, from memory. |
| **Compare** | 10 min | Check against the notes here. Where you disagree with me, **you're probably right** — it's your code. Write your version down. |
| **Rehearse** | 15 min | Record the 2-minute version. Play it back once. |

**On the "where you disagree with me" point:** I reconstructed the reasoning from reading your source. You have the actual memory of why. Where those conflict, yours is the truth and the correction is itself worth rehearsing — *"I actually did that because…"* is a great thing to be able to say.

---

## 6. The repos

| Project | Repo | Focus |
|---|---|---|
| Fractales | [Fractales](https://github.com/Luispapiernik/Fractales) | multiprocessing, numerical methods, CLI |
| PyCellsLib | [PyCellsLib](https://github.com/Luispapiernik/PyCellsLib) | framework/ABC design |
| Cellular Automatons | [Cellular-automatons](https://github.com/Luispapiernik/Cellular-automatons) | consumer of the above — proves the framework works |
| Comics Translator | [Py-Comics-Translator](https://github.com/Luispapiernik/Py-Comics-Translator) | CV/ML pipeline |
| AlgebraicObject | [AlgebraicObject](https://github.com/Luispapiernik/AlgebraicObject) | inheritance hierarchy, caching, invariants |
| Snake | [Snake](https://github.com/Luispapiernik/Snake) | game loop, CLI config |
| AgarIO | [AgarIO](https://github.com/Luispapiernik/AgarIO) | game, project templating |
| Domino | [Domino](https://github.com/Luispapiernik/Domino) | game rules/state |
| Lolcat Translator | [Lolcat-Translator](https://github.com/Luispapiernik/Lolcat-Translator) | text transformation, dictionary injection |
| Everything else | [luispapiernik.com/archive](https://www.luispapiernik.com/archive) | |

---

## 7. Files in this track

```
projects/
├── 00_PROJECT_TRACK.md          ← you are here
├── 01_fractales.md              P-Week 1
├── 02_pycellslib.md             P-Week 2
├── 03_comics_translator.md      P-Week 3
├── 04_algebraic_and_systems.md  P-Week 4
├── 05_games_and_small.md        P-Week 4 (second half)
├── 06_synthesis_story_bank.md   P-Week 5
└── PROJECT_QA_BANK.md           drill against this daily from P-Week 3 onward
```

---

## 8. The success test

By the end of P-Week 5 you should be able to, cold:

- [ ] Give the 30-second and 2-minute version of any of the nine projects
- [ ] Name the design patterns in each — **and where you'd apply one you didn't**
- [ ] Answer "what was hard?" with a specific technical obstacle and how you diagnosed it
- [ ] Quote at least one **measured number** per major project
- [ ] Give an honest critique of your own code in each
- [ ] Route any abstract question (concurrency, architecture, testing, trade-offs) to a project that demonstrates it
- [ ] Whiteboard the PyCellsLib class diagram and the Comics Translator pipeline from memory

**Start with `01_fractales.md`, tonight, paired with Day 8 of the main program.**
