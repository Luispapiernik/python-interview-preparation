# The Project Portfolio Track — 5 Weeks, Parallel

> **Run this alongside the main program, not instead of it.** ~45–60 min/day, in the evening, after the day's technical block. You already know this material — the work is *retrieval and articulation*, not learning.
>
> **The goal:** be able to talk about any project for 30 seconds, 2 minutes, or 15 minutes; go three follow-ups deep on any decision; and name the design patterns and trade-offs without hesitating.
>
> **If you follow the 11-week plan in `career/00_BERN_SPRINT.md`** (the active plan), you don't have five free weeks of evenings. Use the short version in §2.2.

---

## 1. Why this track is worth an hour a day

### 1.1 What the projects show

An interviewer can only judge what you say during the hour. An experience that you mention without a detail counts like no experience. Projects give you details that you can explain down to the last line, because you know the code and may talk about it freely.

**Here's what makes this track high-value: the projects cover most topics of a senior Python interview.**

| Interview topic | The project that answers it |
|---|---|
| **Python core:** threads, processes, the GIL | **Fractales** — a CPU-bound workload in a real `multiprocessing.Pool`, where the chunk size decides whether processes help or hurt |
| **Solution architecture:** patterns, SOLID | **PyCellsLib** — four abstract classes and a coordinator that only knows their interfaces: dependency inversion, open/closed and Strategy, in a package published on PyPI |
| **DDD / hexagonal architecture** | **Py-Comics-Translator** — a five-stage pipeline whose own TODO says "add options for differents fonts, differents OCR's, differents translators" — you identified the need for ports yourself |
| **Design patterns** | **AlgebraicObject** — Semigroup → Monoid → Group is a clear case for the Liskov substitution principle, with cached properties |
| **Testing** | Two honest halves: PyCellsLib and AlgebraicObject have unit tests, the applications don't. Say what you'd test first |
| **Ownership** | Most of these are self-directed projects: you chose the problem, the scope and the architecture |

**So this track is not separate from the interview prep. It's the evidence layer for it.**

### 1.2 The terms in that table

- **`multiprocessing.Pool`:** a group of worker processes that receive work items and return results. Each process has its own Python interpreter, so they run on different cores.
- **Chunk size:** how many items travel to a worker in one message. With one item per message, the messages can cost more than the work.
- **Dependency inversion:** the general code defines the interface, and the details implement it. *Open/closed:* new behaviour comes from new classes, not from edits. Both are part of SOLID, five rules for class design (`week5_architecture/04_solid_deep.md`).
- **Strategy:** one job behind an interface, with interchangeable implementations that are passed in from outside. *PyPI* is Python's public package index.
- **DDD** (domain-driven design) organises code around the business concepts. **Hexagonal architecture**, also called *ports and adapters*, puts interfaces (ports) between that core and the outside world, and concrete technology (adapters) behind them.
- **Liskov substitution principle:** a subclass must work everywhere its base class is expected.

### 1.3 Check the claims first

The chapters 01–05 describe the public code as of December 2026. When you change the code, change the sentence too: `projects/PROJECT_QA_BANK.md` §H has the check to repeat before an interview.

---

## 2. The 5-week schedule

### 2.1 The full version

| Week | Project | Pairs with main-program week |
|---|---|---|
| **P1** | **Fractales** — parallelism, math→code, CLI design | Week 2 (GIL, multiprocessing) — *do these together, they reinforce* |
| **P2** | **PyCellsLib** — framework design, ABCs, plugin architecture | Week 5 (SOLID, DIP, patterns) |
| **P3** | **Py-Comics-Translator** — ML/CV pipeline, staged architecture | Week 5 (hexagonal, ports) |
| **P4** | **AlgebraicObject + Turing Machine + games** — algebra, interpreters, game loops | Week 5 (LSP, inheritance) |
| **P5** | **Synthesis** — story bank, Q&A drills, routing table | Week 5 exam + final mock |

**Deliberate pairing.** On the day you study the GIL in theory, you study the Mandelbrot parallelisation you actually wrote in the evening. The theory sticks because it has a hook, and the project gets a vocabulary.

The abbreviations: **ABC** is an abstract base class, a class with methods that subclasses must provide. **DIP** is the dependency inversion principle, **LSP** the Liskov substitution principle, **ML/CV** machine learning and computer vision.

### 2.2 The short version, for the Bern Sprint

The sprint has a 15-minute *CV walk* on every study day and one day for the synthesis (day 65). That is enough for the four projects that matter, because interviewers rarely ask about more than two.

| When | Minutes | Work |
|---|---|---|
| CV walks, one project per week | 15 a day | Mon: read one source file. Tue: Q&A bank, five questions. Wed: 2-minute version, recorded. Thu: the worst three questions again. Fri: the 30-second version |
| One weekend | 90 | The benchmark and the repository check in `projects/PROJECT_QA_BANK.md` §H |
| Day 65 | 180 | `projects/06_synthesis_story_bank.md`: routing table, the six cards, the four chains |

Order: Fractales, PyCellsLib, Comics Translator, AlgebraicObject. If an interview comes earlier, do Fractales and the project closest to the job.

---

## 3. The universal project narrative — use this shape every time

### 3.1 The six beats

Every project answer follows the same six beats. **Internalise the shape, not the words.** Without a shape, people tell the story in the order in which it happened, and the time is over before the interesting part.

| Beat | Content | Time |
|---|---|---|
| **1. What and why** | One sentence on what it does. One on why you built it. | 10s |
| **2. The interesting problem** | Not "I built a fractal generator" — *"the interesting part was that rendering is embarrassingly parallel but wildly load-imbalanced"* | 20s |
| **3. The design decision** | What you chose, what you rejected, why | 30s |
| **4. The obstacle** | What went wrong, how you diagnosed it | 30s |
| **5. The measured result** | A number wherever possible | 15s |
| **6. What you'd do differently** | **Never skip this.** It's what separates senior from enthusiastic. | 15s |

**Total ≈ 2 minutes.** Beat 6 is the one candidates omit, and it's valuable to an interviewer: it shows that you've kept thinking about the work after shipping it.

*Embarrassingly parallel* means that the pieces of work don't depend on each other, so splitting them is easy. *Load-imbalanced* means that some pieces cost much more than others.

### 3.2 The beats, filled in

Fractales, with every beat marked. Read it aloud once with a timer.

> **[1]** "It's a command-line tool that draws fractals, mainly the Mandelbrot set. I built it to understand parallelism in Python. **[2]** The interesting part is that every pixel is independent, so it's easy to split, but some pixels cost a hundred times more than others. **[3]** The work is pure arithmetic, so threads don't help because of the GIL, and I used a pool of processes. **[4]** The trap is the default setting. It sends one pixel per message, and then the messages cost more than the mathematics: the parallel version is slower than a simple loop. The fix is to send large groups of pixels, but not too large, or one worker gets all the expensive ones. **[5]** In my benchmark the default took ____ seconds, the simple loop ____, and the grouped version ____. **[6]** Today I'd use NumPy, which is faster in one process, because the loop runs in compiled code."

The blanks are for your own run (`projects/PROJECT_QA_BANK.md` §H.2). Don't fill them with somebody else's numbers.

### The three lengths you need for each project

- **30 seconds** — beats 1, 2, 5. For "what else have you built?"
- **2 minutes** — all six. For "tell me about a project."
- **15 minutes** — whiteboard the architecture, walk the code, defend every decision. For a deep-dive round.

**How to prepare the 15 minutes.** Draw at most seven boxes and name them with the real class names. Follow one input through the boxes, for example one pixel or one speech bubble. Then stop at two decisions and give the alternative for each. The remaining time belongs to the interviewer's questions, which is why the Q&A bank exists.

---

## 4. Four rules for talking about personal projects

**1. Lead with the engineering problem, not the domain.**

❌ *"It generates the Mandelbrot set, which is the set of complex numbers c where z²+c stays bounded…"*

✅ *"It's a fractal renderer, but the interesting engineering is that it's a CPU-bound embarrassingly-parallel workload with severe load imbalance — which makes it a good case study in why naive multiprocessing doesn't help."*

The interviewer doesn't care about fractals. They care about whether you can identify what's hard.

**2. Be honest about scope.** These are personal projects. Say so. *"This was a learning project, so I optimised for understanding rather than production readiness — the renderer has no test suite, and I'd write one first if I picked it up again."* **Over-claiming on a personal project is the fastest way to lose credibility**, because two follow-ups will find the edge. The same rule works in the other direction: PyCellsLib and AlgebraicObject do have tests, so don't say that nothing has.

**3. Have a number.** "It got faster" is worthless. "The default `imap` chunksize is 1, so per-item IPC dominated; setting it to n/25 took a benchmark run from 2.3 seconds to 0.03" is memorable. (*IPC* is inter-process communication: turning each item into bytes and sending it to the other process.) These numbers come from the project notes, on a 220×220 grid with 4 workers. Replace them with your own, and be ready for "on which machine?" and "compared with what?".

**4. Volunteer the flaw.** Every project below has a section of honest critique. **Use it.** Saying *"the `getattr(self, f'a_{index}')` in the Barnsley transforms is genuinely bad — I'd use a list of coefficient tuples"* proves you can review your own code, which is exactly what a senior does. One flaw per project is enough. Choose one that you can fix in one sentence, and stop there; a list of six sounds like regret.

---

## 5. Daily structure (45–60 min)

| Block | Time | Work |
|---|---|---|
| **Read the code** | 15 min | Open the actual repo. Read the file for today. **Not the notes — the code.** |
| **Reconstruct** | 15 min | Write down *why* you made each decision, from memory. |
| **Compare** | 10 min | Check against the notes here. Where they disagree about *why*, **you're probably right** — it's your code. Write your version down. |
| **Rehearse** | 15 min | Record the 2-minute version. Play it back once. |

**On disagreements:** the notes reconstruct the reasoning from the source. You have the actual memory of why. Where those conflict, yours is the truth and the correction is itself worth rehearsing — *"I actually did that because…"* is a great thing to be able to say. Facts about the *code* are different: there the repository decides, not your memory and not the notes.

**What the "reconstruct" block produces.** One line per decision, with the alternative. For example, after reading `mandelbrot.py`:

| Decision | Alternative | Why this one |
|---|---|---|
| Processes | Threads | CPU-bound; the GIL |
| `imap` with a chunk size | `map` | ____ (hint: `imap` gives results while the work is running, which the progress messages need) |
| Compute half of the rows | Compute all | The set is symmetric; the code checks the interval first |
| Results collected in a list, then reshaped into an array | Write each pixel into the image | ____ |

**When you listen to the recording**, check only three things: did the first sentence say what it is, was there a number, was there a flaw? Fix one of them and record again. More than two recordings a day don't help.

---

## 6. The repos

| Project | Repo | Focus |
|---|---|---|
| Fractales | [Fractales](https://github.com/Luispapiernik/Fractales) | multiprocessing, numerical methods, CLI |
| PyCellsLib | [PyCellsLib](https://github.com/Luispapiernik/PyCellsLib) | framework/ABC design; on PyPI; has unit tests |
| Cellular Automatons | [Cellular-automatons](https://github.com/Luispapiernik/Cellular-automatons) | a consumer of PyCellsLib: Wolfram rules, Life, Wireworld, forest fire |
| Comics Translator | [Py-Comics-Translator](https://github.com/Luispapiernik/Py-Comics-Translator) | CV/ML pipeline around a pre-trained model |
| AlgebraicObject | [AlgebraicObject](https://github.com/Luispapiernik/AlgebraicObject) | inheritance hierarchy, caching, invariants; has unit tests |
| Snake | [Snake](https://github.com/Luispapiernik/Snake) | game loop, CLI config |
| AgarIO | [AgarIO](https://github.com/Luispapiernik/AgarIO) | small game prototype, project layout |
| Domino | [Domino](https://github.com/Luispapiernik/Domino) | game rules/state in the terminal; the computer plays a random legal move |
| Lolcat Translator | [Lolcat-Translator](https://github.com/Luispapiernik/Lolcat-Translator) | text transformation, configurable dictionary |
| Everything else | [luispapiernik.com/archive](https://www.luispapiernik.com/archive) | |

The **Turing Machine interpreter** (C++) is on your CV, but this program has no link to its source. If the repository is private, decide before the interview whether you make it public. "Can I see it?" is a normal question.

**Prepare the profile page.** A visitor sees your pinned repositories first. On your GitHub profile, choose *Customize your pins* and pin at most four: the lab (`lab/00_THE_LAB.md`) when it's public, PyCellsLib, Fractales and one more. Each needs a README in English whose first lines say what it is, how to run it, and what you'd improve.

---

## 7. Files in this track

```text
projects/
├── 00_PROJECT_TRACK.md          ← you are here
├── 01_fractales.md              P-Week 1
├── 02_pycellslib.md             P-Week 2
├── 03_comics_translator.md      P-Week 3
├── 04_algebraic_and_systems.md  P-Week 4
├── 05_games_and_small.md        P-Week 4 (second half)
├── 06_synthesis_story_bank.md   P-Week 5
└── PROJECT_QA_BANK.md           drill against this daily from P-Week 3 onward;
                                 110 questions with answers, and §H: check your claims
```

Chapters 01–05 explain one project each: what it does, the decisions, the critique, a rehearsed answer. `projects/06_synthesis_story_bank.md` connects them: from an abstract question to a project. The Q&A bank tests you.

---

## 8. The success test

By the end of P-Week 5 you should be able to, cold:

- [ ] Give the 30-second and 2-minute version of any of the four major projects, and the 30-second version of the small ones
- [ ] Name the design patterns in each — **and where you'd apply one you didn't**
- [ ] Answer "what was hard?" with a specific technical obstacle and how you diagnosed it
- [ ] Quote at least one **measured number** per major project
- [ ] Give an honest critique of your own code in each
- [ ] Route any abstract question (concurrency, architecture, testing, trade-offs) to a project that demonstrates it
- [ ] Whiteboard the PyCellsLib class diagram and the Comics Translator pipeline from memory

**How to test it honestly.** Ask somebody to pick ten numbers between 11 and 110. Answer those questions of the Q&A bank in under a minute each, recorded, without notes. Eight fluent answers is a pass. If nobody is available, this command prints ten random numbers (`random.sample` never repeats one):

```bash
python3 -c "import random; print(random.sample(range(11, 111), 10))"
```

**Start with `projects/01_fractales.md`, tonight.** In the main program it pairs with Day 8, in the Bern Sprint with day 15, the GIL day; if that day is behind you, use the next free evening.
