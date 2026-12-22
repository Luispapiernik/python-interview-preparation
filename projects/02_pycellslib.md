# P-Week 2 — PyCellsLib

> **Repos:** [PyCellsLib](https://github.com/Luispapiernik/PyCellsLib) (the framework) · [Cellular-automatons](https://github.com/Luispapiernik/Cellular-automatons) (a consumer of it)
> **Pair with:** Main program Week 5 (SOLID, DIP, patterns, hexagonal).
>
> **Why this project matters most for your 2/4 Solution Architecture score:** PyCellsLib is a **framework**, not a script. You defined five abstract base classes, wrote the coordination logic against those abstractions only, and then built a *separate repo* of concrete automata on top. **That is dependency inversion, open/closed, and the Template Method pattern — implemented before you had the vocabulary for them.** This week gives you the vocabulary.

---

## 1. What it is

A library for simulating and visualising **arbitrary** cellular automata — where "arbitrary" means the user supplies the geometry, the neighbourhood, the cell state space, and the transition function.

**The design starts from the mathematical definition.** A cellular automaton is formally a tuple of: a lattice, a finite state set *k*, a neighbourhood, and a transition function *f*. **You decomposed that definition into five abstractions:**

| Class | Responsibility |
|---|---|
| **`CellInformation`** | What a cell *is* — its possible states, its named attributes, defaults |
| **`Topology`** | Where cells *live* — dimensions, boundaries, the update buffers, spatial access |
| **`Neighborhood`** | Which cells *matter* — a boolean mask plus an offset |
| **`Rule`** | How cells *change* — a neighbourhood plus a transition function |
| **`Automaton`** | The **coordinator** — wires the others together, exposes densities/averages/stepping |

> 🎯 **The opening line:** "It's a framework for simulating arbitrary cellular automata. The design driver was that I wanted to start from the *mathematical* definition rather than from an implementation of Conway's Life and then generalise. A cellular automaton is formally a lattice, a state set, a neighbourhood, and a transition function — so I made each of those an abstract base class, and the library's job is to coordinate them without knowing any concrete implementation. **The proof that it worked is that the concrete automata live in a separate repository** — the framework has no idea they exist."

**That last sentence is the strongest single claim you can make about this project.** A framework whose consumers live in a different repo is a framework with a real boundary.

---

## 2. The architecture, in Week 5 vocabulary

```
                    ┌──────────────────────────┐
                    │       Automaton          │   ← coordinator / mediator
                    │  next_step()             │
                    │  get_density_of_state()  │
                    │  save/load_configuration │
                    └───┬──────┬──────┬────────┘
                        │      │      │
         ┌──────────────┘      │      └─────────────┐
         ▼                     ▼                    ▼
┌─────────────────┐  ┌──────────────────┐  ┌─────────────────┐
│ CellInformation │  │    Topology      │  │      Rule       │
│    (ABC)        │  │     (ABC)        │  │     (ABC)       │
└─────────────────┘  └──────────────────┘  └────────┬────────┘
                                                     │ has-a
                                                     ▼
                                            ┌─────────────────┐
                                            │  Neighborhood   │
                                            │     (ABC)       │
                                            └─────────────────┘

   ═══════════ framework boundary (PyCellsLib) ═══════════

┌──────────────────────────────────────────────────────────┐
│  Cellular-automatons repo: Life, Wireworld, Brian's Brain │  ← separate repo
└──────────────────────────────────────────────────────────┘
```

**Name the principles explicitly — this is what converts the project into a 4/4 architecture answer:**

| Principle | How this project embodies it |
|---|---|
| **Dependency Inversion** | `Automaton` depends only on the ABCs, never on a concrete rule. The high-level coordination doesn't know what automaton it's running. |
| **Open/Closed** | Adding Wireworld means writing new subclasses. **Zero edits to the library.** |
| **Interface Segregation** | Five narrow ABCs, not one god-interface. `Neighborhood` has exactly two methods. |
| **Single Responsibility** | Each ABC has one axis of change: cell semantics, space, adjacency, dynamics, coordination. |
| **Template Method** | `Automaton.next_step()` defines the fixed algorithm skeleton; the subclasses supply the varying steps. |
| **Strategy** | `Rule` is a pluggable transition algorithm. |
| **Mediator** | `Automaton` centralises what would otherwise be many-to-many communication between the other four. |
| **Ports & Adapters** | The five ABCs are ports; concrete automata are adapters. **The separate repo is the boundary made physical.** |

> **"I didn't have these names when I built it — I arrived at the structure from the mathematics. But it maps almost exactly onto dependency inversion with a Template Method coordinator, and the fact that the concrete automata live in a different repository is the fitness function: if the library had leaked a dependency on a specific automaton, that split wouldn't compile."**

**That's an unusually strong thing to be able to say**, because it demonstrates you can derive good structure from first principles, and *then* recognise it in the standard vocabulary.

---

## 3. The genuinely hard engineering: the double-buffer

**This is your best technical story from this project.**

From the `Topology` docstring:

> *"Internally the Topology class must handle 2 data structures to implement the cell update logic (because this update must be done in parallel — in one structure you read values to compute the next state, and in the other you write the new values), therefore in each structure you can only do one of two things, read or write (this behaviour is modified with the `flip` method, which inverts the read-write roles)."*

### The problem

**Cellular automata update *simultaneously*.** Every cell's next state is a function of the *current* state of its neighbourhood. If you update in place, cell (0,0)'s new value is visible when you compute cell (0,1) — so you're computing a mix of generation *n* and generation *n+1*, and you get a completely different (wrong) automaton.

**This is a race condition without any concurrency.** Nothing here is threaded — the bug is pure sequencing.

### The solution

**Double buffering.** Two arrays: read from A, write to B, then `flip()` swaps their roles. `flip()` is a pointer swap, not a copy — **O(1), not O(n)**.

> 🎯 **How to tell it:** "The core correctness constraint is that cellular automata update simultaneously — every cell's next state depends on the *current* generation of its neighbours. So the naive in-place loop is wrong: by the time you reach cell (0,1), cell (0,0) already holds its next-generation value, and you end up simulating a completely different automaton. It's a read-write hazard, and the interesting thing is that it exists with no concurrency at all — it's purely about ordering.
>
> The fix is double buffering: read from one array, write to the other, then swap. The important detail is that `flip()` swaps the *roles*, not the contents — it's a pointer swap, so it's O(1) rather than copying the grid every generation. On a large lattice that's the difference between the buffer swap being free and it dominating the frame time.
>
> **It's the same idea as double-buffered graphics rendering**, and it's conceptually adjacent to MVCC in a database — you keep the old version visible to readers while writers build the new one. I hadn't made that connection until I worked on Postgres internals."

**That MVCC connection ties this project directly to your Week 1 database material.** Making that link unprompted is a genuinely senior move.

---

## 4. The boundary-cell design decision

From the docstring:

> *"These structures must take into account how the class handles the borders (border cells are non-updatable, their only purpose is to make all updatable cells have the same condition for neighbourhoods)."*

**The problem:** a cell at the edge of the grid has no neighbour beyond the edge. The naive fix is a bounds check inside the innermost loop — but that runs for *every cell, every generation*, and it's a branch in the hottest code path.

**Your solution: a halo/ghost-cell border.** Allocate a ring of non-updatable padding cells. Now **every updatable cell has a complete neighbourhood**, and the inner loop needs no bounds check at all. `get_offset()` exists to translate between the padded array's indices and the logical grid's.

> "It's a space-for-time trade: you allocate a border ring you never update, and in exchange the update loop is branch-free and uniform. It also makes the boundary *condition* pluggable — set the border to a fixed state and you have absorbing boundaries; copy from the opposite edge and you have periodic/toroidal boundaries. So one mechanism gives you both performance and configurability.
>
> **This is exactly the halo-exchange pattern from distributed HPC stencil computations**, which is where I'd seen it — in an MPI setting each rank keeps a ghost layer copied from its neighbour. Same idea, single process."

**That HPC connection is credible for you specifically** — your CV lists High-Performance Computing and CUDA C coursework. Use it.

---

## 5. The mask-based neighbourhood

```python
class Neighborhood(metaclass=ABCMeta):
    @abstractmethod
    def get_mask(self): ...    # ndarray of bool
    @abstractmethod
    def get_offset(self): ...  # translation
```

**A neighbourhood is a boolean NumPy mask plus an offset, superimposed on the grid at the cell's position.**

**Why this is a good design:** it makes the neighbourhood *data* rather than *code*. Moore, von Neumann, extended-range, asymmetric, or completely arbitrary neighbourhoods are all the same mechanism — just a different array. There's no `if neighborhood_type == "moore"` anywhere, which is OCP satisfied at the data level.

> "Representing the neighbourhood as a mask instead of as a function means adding a new neighbourhood type is supplying an array, not writing a subclass or extending a conditional. Moore, von Neumann, and any asymmetric or long-range neighbourhood are all the same code path. And it composes with NumPy — `apply_mask` is a slice plus a boolean index, so it stays in C rather than Python loops."

---

## 6. The `attributes` extension — your one design innovation

This is **your own addition beyond the standard definition**, and it's worth flagging as such:

> *"attributes are a variation allowed in the library, which adds to each cell the capacity to store real numbers to specify things like densities, flows, heights…"*

**Standard cellular automata have a cell state from a finite set.** You added continuous per-cell attributes alongside the discrete state.

> 🎯 **"The one place I extended past the textbook definition was per-cell attributes. A classical CA has a discrete state from a finite set — that's the formal definition. But if you want to model something physical, like a fluid or traffic or heat, you need continuous quantities per cell: a velocity, a density, a height. So each cell carries a discrete state *and* a vector of named real-valued attributes, and the transition function receives both.
>
> That makes the library able to express lattice-gas and lattice-Boltzmann style models, not just discrete automata — which given my physics background was the actual motivation. **The trade-off is that it complicates every interface**: `apply_mask` returns a tuple of states *and* attributes, `get_cell` returns both, and every method needs a `None` path for automata that don't use attributes. If I rebuilt it I'd consider making attributes a separate parallel structure rather than threading `Optional` through every signature — that `None` handling shows up in nearly every method and it's the main source of noise in the API."

**Naming the cost of your own extension is exactly the self-critical instinct interviewers reward.**

---

## 7. Honest critique

| Issue | Your assessment |
|---|---|
| **`Optional` attributes thread through every interface** | *"The biggest design smell. Every method returns `X or None` depending on whether attributes exist. A separate `AttributeLayer` object, or a null-object implementation, would remove the branching."* |
| **`metaclass=ABCMeta` rather than `class X(ABC)`** | *"Equivalent, but `(ABC)` is the more readable modern idiom. And today I'd reach for `typing.Protocol` for most of these — structural typing means a user's class doesn't have to inherit from mine at all, which is a weaker coupling."* |
| **No type hints** | *"Written before I was consistent about typing. The docstrings carry the type information in a `Params/Returns` convention, which is better than nothing but isn't checkable. `mypy` on these ABCs would catch a whole class of implementation mistakes for users."* |
| **`Automaton.load/save_configuration` unspecified** | *"Serialization is stubbed. It's the right *place* for it, but the format was never decided — and the format is the hard part, because you need to round-trip a user-supplied transition function."* |
| **No tests** | *"The framework is very testable in principle — a known automaton like Rule 110 or Conway's glider has a provably correct next generation, so you get golden-state tests almost free. That's where I'd start."* |
| **README is in Spanish, code/docstrings in Spanish** | *"For a public library, English would broaden the audience. Worth mentioning if the interview is in English — it shows you're thinking about the consumer."* |
| **Performance: per-cell Python iteration** | *"`__iter__` yields per-cell positions, so the update loop is a Python-level loop over every cell. For a large lattice that's slow. A vectorised implementation using `scipy.signal.convolve2d` for the neighbour count would move the whole generation into C — for totalistic rules like Life, one convolution computes every cell's neighbour sum at once. That's the single biggest improvement available."* |

**That last one is a great "what I'd do differently" — it's specific, correct, and shows you understand the performance model.**

---

## 8. 🎯 The rehearsed answers

### 30-second version
> "A framework for simulating arbitrary cellular automata — the user supplies the geometry, neighbourhood, cell states, and transition function. I decomposed the mathematical definition of a CA into five abstract base classes and wrote the coordination logic against only those. The concrete automata live in a separate repo, which is the proof the abstraction actually holds."

### 2-minute version
> "It's a cellular automaton *framework* rather than a simulation. The starting point was that I wanted to build from the formal definition rather than implement Conway's Life and generalise afterwards — a CA is formally a lattice, a state set, a neighbourhood, and a transition function, so I made each one an abstract base class: `CellInformation`, `Topology`, `Neighborhood`, `Rule`, and an `Automaton` that coordinates them.
>
> **The library depends only on those abstractions.** Adding a new automaton means writing subclasses, with no changes to the framework — and the concrete automata live in a separate repository, which is what proves the boundary is real.
>
> **The hardest correctness problem was simultaneous update.** Cellular automata update all cells at once, so every cell's next state must be computed from the *current* generation. Update in place and by the time you reach the second cell the first already holds next-generation data — you silently simulate a different automaton. So `Topology` holds two buffers, reads from one and writes to the other, and `flip()` swaps their *roles* rather than their contents, so it's a pointer swap rather than an O(n) copy. It's the same idea as double-buffered rendering, and structurally it's close to MVCC — old version visible to readers while the new one is built.
>
> **The performance decision I like is the boundary handling.** Instead of bounds-checking in the innermost loop, there's a ring of non-updatable border cells, so every real cell has a complete neighbourhood and the update loop is branch-free. That's the halo-exchange pattern from HPC stencil codes. It also makes boundary conditions pluggable — fixed border for absorbing, copy-from-opposite-edge for toroidal.
>
> **What I'd change:** the per-cell Python loop is the bottleneck. For totalistic rules a single `convolve2d` computes every cell's neighbour count in C at once, which would be dramatically faster. And I'd replace the ABCs with `typing.Protocol` so users don't have to inherit from my classes at all."

---

## 9. Anticipated follow-ups

| Question | Answer |
|---|---|
| **Why five classes and not one?** | Five independent axes of change. A user swapping the neighbourhood shouldn't touch state semantics. Fewer classes would force unrelated changes together — divergent change. |
| **Why ABCs rather than duck typing?** | ABCs make the contract explicit and fail at instantiation rather than at first call, which matters for a framework where the user implements the interface. Today I'd use `Protocol` for structural typing — weaker coupling, no inheritance required. |
| **What breaks if a user's `Rule` is stateful?** | Determinism and reproducibility. The framework assumes `apply_rule` is a pure function of the neighbourhood — a stateful rule would make runs unrepeatable and would break any future parallelisation. That assumption should have been documented and ideally enforced. |
| **How would you parallelise this?** | Domain decomposition — split the lattice into tiles, one process per tile, with the halo layer exchanged between neighbours each generation. That's exactly what the ghost-cell design already enables, and it's MPI's standard stencil pattern. |
| **How do you test a framework like this?** | Golden-state tests against known automata: Conway's glider has a provably correct trajectory, Rule 110 has published outputs. Plus property tests — a quiescent state must stay quiescent, and total cell count must be conserved for conservative rules. |
| **What's the relationship to the other repo?** | `Cellular-automatons` consumes the library. The split is deliberate — it's an executable check that the framework has no dependency on any concrete automaton. |
| **Would you use inheritance here again?** | For the framework contract, `Protocol` is better. But the ABC approach gives you `abstractmethod` enforcement at instantiation, which is friendlier for a library consumer than a mypy error they may not run. It's a real trade-off, not an obvious win either way. |
| **What is `get_offset` for?** | Translating between the padded array's indices and the logical grid's, so users address cells in logical coordinates while the implementation keeps the halo. |

---

## 10. This week's work

| Day | Work |
|---|---|
| **1** | Reread all five ABC definitions. Write down the responsibility of each in one sentence, from memory. |
| **2** | **Draw the class diagram from memory.** Then check. You must be able to whiteboard this. |
| **3** | Write the simultaneous-update explanation as if to a junior. Include the in-place bug and why it's subtle. |
| **4** | Implement Conway's Life against your own ABCs. **Time how long it takes** — if the framework is good, this is under an hour. |
| **5** | Write the `convolve2d` vectorised version of Life. Benchmark against the framework version. *Now you have a number.* |
| **6** | Map each of SOLID onto a specific design choice here. Write one paragraph each. |
| **7** | Record the 30-second and 2-minute versions. Drill §9. |

---

## 11. Self-check

1. Name the five ABCs and each one's single responsibility.
2. Why start from the mathematical definition rather than from Conway's Life?
3. Explain simultaneous update and why in-place update is wrong.
4. Why does `flip()` swap roles rather than contents?
5. What's the connection between double buffering and MVCC?
6. Why are there non-updatable border cells? What two things does that buy you?
7. Why is the neighbourhood a mask rather than a function?
8. What are cell "attributes" and what did they cost you in interface complexity?
9. Which SOLID principles does this project embody, and where specifically?
10. What proves the framework boundary is real?
11. What's the single biggest performance improvement available, and why?
12. Why might `Protocol` be better than `ABCMeta` here?
