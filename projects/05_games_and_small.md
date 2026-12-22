# P-Week 4b — Games and Smaller Projects

> **Repos:** [Snake](https://github.com/Luispapiernik/Snake) · [AgarIO](https://github.com/Luispapiernik/AgarIO) · [Domino](https://github.com/Luispapiernik/Domino) · [Lolcat-Translator](https://github.com/Luispapiernik/Lolcat-Translator) · [Cellular-automatons](https://github.com/Luispapiernik/Cellular-automatons)
>
> **These are not headline projects and you should not present them as such.** Their job is to be available when the interviewer says "what else?" — and to demonstrate breadth, consistency of practice, and *taste* rather than depth.
>
> **The main skill this file teaches is talking about small projects without over-claiming**, which is a real interview skill in its own right.

---

## 1. The rule for small projects

> **Match the claim to the size.**

❌ *"Snake demonstrates my expertise in game architecture and real-time systems."* — An interviewer will follow up, find the bottom in one question, and now they're recalibrating everything else you said.

✅ *"Snake is a small pygame project — but the bit I'd point at is that the board is loadable from a text file and dumpable back out, which meant I could reproduce a bug by saving the exact board state that caused it. That habit came from physics simulation work and I've reached for it ever since."*

**The second version is shorter, honest, and says something real about how you work.** Small projects are strongest when you use them to illustrate a *habit* rather than a *capability*.

---

## 2. Snake — the one with a real idea in it

**What it is:** pygame Snake with an unusually complete CLI — board dimensions, cell size, margins, colours, food count, velocity, and acceleration all configurable.

**The three things worth mentioning:**

### a) Serializable board state — your best point here
```
Load a map from a text file (0 = empty, 3 = obstacle)
Press `e` → dump the current board configuration back to a text file
Press `s` → screenshot
Click → place an obstacle interactively
```

> 🎯 **"The feature I'd actually point at is that the board serialises both ways. You can load a map from a text file, edit it live with the mouse, and dump it back out. That was originally so I could design levels without a level editor — but the useful consequence was **reproducibility**: when something went wrong I could dump the exact board that caused it and replay it. That's a habit from computational physics, where you always checkpoint state so a run is reproducible, and it's the same instinct as capturing a failing payload in a production incident."

**That connects a toy project to your professional practice, which is exactly what small projects are for.**

### b) Velocity *and* acceleration as parameters
> "The snake has both a velocity and an acceleration, so difficulty ramps continuously rather than in steps. Small thing, but it's the difference between a game with a difficulty setting and a game with a difficulty *curve* — and modelling it as a physical quantity rather than a lookup table was the physicist's instinct."

### c) The CLI as a design habit
Same argparse discipline as Fractales — many flags, sensible defaults, named colour constants.
> "I over-parameterise CLIs in these projects deliberately. It forces the configuration out of the code, which means no magic numbers buried in the logic, and it makes the thing explorable without editing source."

**Honest critique:** *"It's a single-file-ish pygame project with game state, rendering, and input handling coupled together. If I extended it I'd separate the game state from the renderer — the state machine should be testable without a display surface, which right now it isn't. That's the same domain/infrastructure separation as everything else, just at toy scale."*

---

## 3. Cellular-automatons — the one that proves PyCellsLib works

**What it is:** *"A collection of cellular automatons that use the PyCellsLib library."*

**This repo's entire value is structural, and it's significant:**

> 🎯 **"This one's short but it's the most important supporting evidence for PyCellsLib. It's a separate repository containing concrete automata built on the library. **The split is the proof the abstraction holds** — if the framework had leaked a dependency on any specific automaton, these couldn't live apart from it.
>
> It's effectively a manual fitness function. In Week 5 terms I'd now enforce that with an import contract in CI, but the repo boundary does the same job by construction: you physically cannot import from the consumer into the framework."

**Always mention this repo when you discuss PyCellsLib.** On its own it's nothing; as evidence it's the strongest point in that project.

---

## 4. Lolcat-Translator — small, but two real points

**What it is:** translates text into "lolspeak," with a **default dictionary that can be overridden via `--dictionary-filepath`.**

### a) The injectable dictionary is dependency injection
> "It's a small text transformer, but the design decision I'd defend is that the dictionary is injectable — there's a sensible default so it works out of the box, and you can pass your own. **That's dependency injection with a default, which is the same shape as the ports in the payment refactoring**, just tiny. It also makes it testable: you inject a three-word dictionary and assert on the output, rather than depending on whatever the bundled file happens to contain."

### b) The TODO shows the right instinct
The README notes: *"Add support for translation from multiple languages. Support translation from lolspeak to multiple languages."*
> "The TODO is asking for the transformation direction and the language pair to become parameters rather than being baked in — the same generalisation instinct as the comics translator TODO. I seem to reliably notice the rigidity; the thing I've gotten better at since is *doing something about it upfront* rather than leaving a note."

**That self-assessment is honest and mature.** It acknowledges a real pattern in your own work without being self-deprecating.

---

## 5. AgarIO — be straightforward about this one

**The README says:** *"This is a template for python projects."*

**Do not oversell it.** The honest framing is actually interesting:

> "AgarIO is mostly a shell — the README even says it's a project template. What it's useful for is showing what I consider a reasonable Python project skeleton: package layout, entry point, dependency declaration, linting configuration. **Having a template at all is the point** — it means I'm not making structural decisions from scratch each time, and the structure is consistent across everything I build.
>
> If asked what's actually *in* Agar.io as a problem, the interesting parts would be spatial partitioning for collision detection — a quadtree or a uniform grid, because naive all-pairs collision is O(n²) and dies quickly — and the client-server state reconciliation, which is genuinely hard. I didn't get to either."

**Saying "I didn't get to that" clearly is much stronger than implying you did.**

---

## 6. Domino — game rules and state

Thin README, so keep it brief unless asked. Prepare this much:

> "A domino implementation. The interesting parts of domino as a modelling problem are the legal-move rules — a tile can attach at either end and in either orientation, so move generation is less trivial than it looks — and the fact that it's an imperfect-information game, so any AI has to reason about what the opponent *doesn't* have based on when they passed. **Passing is information.** I built the rules and state; I didn't build a strong AI."

> **If you can't remember the implementation details, say so and pivot to the modelling question.** *"It's been a while — but the part I found interesting was…"* is a perfectly good answer.

---

## 7. The archive

[luispapiernik.com/archive](https://www.luispapiernik.com/archive) has more. **Have a one-line framing for the collection as a whole**, because "tell me about your side projects" is often really "why do you build things?"

> 🎯 **"There's a pattern across most of them: they're simulations, generators, or interpreters — things where the interesting part is modelling a system and then making it run efficiently. That's the physics background showing. **The consistent habits, more than the individual projects, are what I'd point at:** everything gets a proper CLI so configuration lives outside the code, state is serialisable so runs are reproducible, and I go looking for the mathematical structure before I optimise the implementation — like using the Mandelbrot set's symmetry for a free 2× instead of micro-optimising the loop.
>
> **What's consistently missing is tests**, which I'd fix first on any of them, and it's a difference between how I work on personal projects and how I work professionally."

**That closing admission is important.** It pre-empts the obvious criticism, distinguishes personal from professional standards, and is simply true.

---

## 8. 🎯 The "what else have you built?" answer (45 seconds)

> "A fair number of things, mostly simulations and generators — that's the physics background. The ones I'd point at beyond the fractal generator and the cellular automata framework: an implementation of finite algebraic structures, semigroups through groups, which is the cleanest inheritance hierarchy I've written; a comic book translator that's a five-stage computer vision pipeline; and a Turing machine language interpreter in C++, which is why language internals feel concrete to me rather than magical.
>
> Then a set of smaller ones — Snake, Agar.io, domino, a lolspeak translator. Those are less individually interesting, but there are habits across all of them: proper CLIs so configuration isn't hardcoded, serialisable state so a run is reproducible, and looking for mathematical structure before optimising code.
>
> The honest gap is testing — most of the personal projects don't have suites, which isn't how I work professionally, and it's the first thing I'd add to any of them."

---

## 9. Anticipated follow-ups

| Question | Answer |
|---|---|
| **Why so many games?** | They're bounded problems with immediate feedback and a real-time constraint, which makes them good for learning a new library or language quickly. And they force you to think about state machines and update loops, which transfers. |
| **What's the hardest thing in Agar.io?** | Spatial partitioning for collisions — naive is O(n²), so you need a quadtree or grid — and client-server reconciliation. I didn't get to either. |
| **Why does everything have a big CLI?** | It forces configuration out of the code. No magic numbers in the logic, and the thing is explorable without editing source. |
| **Why no tests?** | Personal projects, optimised for learning rather than maintenance. Not how I work professionally, and it's the first thing I'd add. **The physics-adjacent ones are actually the most testable** — a CA has provably correct next generations, and Mandelbrot has known escape values. |
| **Which are you proudest of?** | PyCellsLib, because it's the only one that's genuinely a *framework* — the concrete automata live in a separate repository, which proves the abstraction holds. |
| **Which would you rewrite?** | The comics translator, with the pipeline stages as injected ports. My own TODO already says so. |
| **Do you still build things?** | *(Answer honestly. If yes, name it. If it's been a while, say what's occupied you instead — the payment architecture work at Bold is a good answer.)* |

---

## 10. This week's work (second half)

| Day | Work |
|---|---|
| **6** | Skim Snake, Lolcat, Domino, AgarIO. **One paragraph each** — what it is, one interesting decision, one honest limitation. |
| **7** | Write and record the §8 "what else" answer. Then the §7 archive framing. Both under 60 seconds. |

---

## 11. Self-check

1. What's the rule for talking about small projects?
2. What's the actually-interesting feature of Snake, and what habit does it demonstrate?
3. Why does the Cellular-automatons repo matter to the PyCellsLib story?
4. What pattern is the injectable dictionary in Lolcat-Translator?
5. What's the honest framing for AgarIO?
6. What are the two genuinely hard problems in an Agar.io clone?
7. What's the common thread across your projects?
8. What's consistently missing, and how do you frame that?
