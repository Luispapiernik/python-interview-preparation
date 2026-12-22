# P-Week 2 — PyCellsLib

> **Repos:** [PyCellsLib](https://github.com/Luispapiernik/PyCellsLib) (the framework) · [Cellular-automatons](https://github.com/Luispapiernik/Cellular-automatons) (a consumer of it) · [pycellslib on PyPI](https://pypi.org/project/pycellslib/) (the published package)
> **Pair with:** Main program Week 5 (SOLID, DIP, patterns, hexagonal).
>
> **Why this project matters most for architecture questions:** PyCellsLib is a **framework**, not a script. You defined four abstract classes, wrote a coordinator that only uses their interfaces, published the package on PyPI, and used it from a *separate repo*. **That is dependency inversion and open/closed, implemented before you had the vocabulary for them.** This week gives you the vocabulary.

> **Three facts to keep straight:** there are *four* abstract classes, and `Automaton` is concrete. The library has unit tests and partial type hints. §7 is the to-do list for the `main` branch: work through its first rows before you send anybody the link.

---

## 1. What it is

### 1.1 Cellular automata in five minutes

A **cellular automaton** is a grid of cells. Each cell has a *state* from a small set, for example dead (0) or alive (1). Time moves in steps. In each step **all cells change at the same moment**, and the new state of a cell depends only on its own state and the states of its neighbours.

The famous example is Conway's **Game of Life**:

- a dead cell with exactly 3 living neighbours becomes alive;
- a living cell with 2 or 3 living neighbours stays alive;
- every other cell is dead in the next step.

Three living cells in a row become three in a column, and then a row again. This pattern is called the *blinker*, and it is the smallest useful test:

```text
. . . . .        . . . . .        . . . . .
. . . . .        . . # . .        . . . . .
. # # # .   →    . . # . .   →    . # # # .
. . . . .        . . # . .        . . . . .
. . . . .        . . . . .        . . . . .
```

Such simple local rules can model forest fires, traffic or electric signals. That is why a *general* library is interesting: the machinery is the same and only the rules differ.

### 1.2 From the definition to the classes

A cellular automaton is usually described by four parts: the grid (also called the *lattice*), the finite set of states, the neighbourhood, and the transition function that computes the new state. Your README says this too, and adds that there is no single accepted formal definition. So say "is usually described as", not "is formally defined as". A mathematician may be in the room.

The library makes each part an **abstract base class** (ABC). This is a class that lists methods without implementing them. It says *what* must exist, and a subclass says *how*.

| Class | Abstract? | Responsibility | Main methods |
|---|---|---|---|
| **`CellInformation`** | yes | What a cell *is*: possible states, default, names, attributes | `get_states`, `get_default_state`, … (6 methods) |
| **`Topology`** | yes | Where cells *live*: the two grids, the border, reading and writing | `flip`, `apply_mask`, `update_cell`, … (11 methods) |
| **`Neighborhood`** | yes | Which cells *matter* | `get_mask`, `get_offset` |
| **`Rule`** | yes | How a cell *changes* | `get_neighborhood`, `apply_rule` |
| **`Automaton`** | **no** | The **coordinator**: runs one step with the other four | `next_step` |

The README speaks of "5 clases base". That is right as "five base classes" and wrong as "five abstract classes".

What an ABC does for the user is visible when a method is missing:

```python
from abc import ABC, abstractmethod


class Neighborhood(ABC):
    @abstractmethod
    def get_mask(self) -> list[list[bool]]: ...

    @abstractmethod
    def get_offset(self) -> tuple[int, int]: ...


class Unfinished(Neighborhood):
    def get_mask(self) -> list[list[bool]]:
        return [[True]]


try:
    Unfinished()
except TypeError as error:
    print(error)
```

```text
Can't instantiate abstract class Unfinished with abstract method get_offset
```

(Python 3.12 and later word it slightly differently.) The mistake appears when the object is *created*, not later in the middle of a simulation. Your own library shows it: `CircularNeighborhood` and `L2Neighborhood` are declared but empty, and creating one raises this error.

### 1.3 What is in which package

- **The core** (`pycellslib.core`): the four abstract classes, `Automaton`, and one concrete grid for any number of dimensions, `FiniteNGridTopology`.
- **Ready-made parts**, also in the library: standard cells, the Moore and von Neumann neighbourhoods, a rule class for Life-like automata, and viewers built with pygame (a game library) and matplotlib (a plotting library).
- **The programs** (the repository `Cellular-automatons`): Wolfram's one-dimensional rules, the Game of Life, Wireworld (a model of electric circuits) and two forest-fire models. Wireworld and fire bring their own `Rule` classes.

**It is a published package.** Version 0.1.0 has been on PyPI, Python's public package index, since 1 August 2022. The programs declare `pycellslib = "^0.1.0"` as a normal dependency, so they install the release and not a folder on your disk. This is the strongest fact about the project.

> 🎯 **The opening line:** "It's a small framework for simulating cellular automata, and it's published on PyPI. I didn't want to write Conway's Life and generalise afterwards. I started from the definition: a grid, a set of states, a neighbourhood and a transition rule. Each of these is an abstract class, and a coordinator runs the simulation using only their interfaces. The programs, such as Wireworld and a forest-fire model, live in a separate repository and install the library like any other package."

**Prepare the question "Did you build it alone?"** It's asked about every project. Have one sentence ready that says who worked on it and which part was yours: ____.

---

## 2. The architecture, in Week 5 vocabulary

### 2.1 The picture

```text
                    ┌──────────────────────────┐
                    │  Automaton (concrete)    │   ← coordinator
                    │  next_step()             │
                    └───┬──────┬──────┬────────┘
                        │      │      │
         ┌──────────────┘      │      └─────────────┐
         ▼                     ▼                    ▼
┌─────────────────┐  ┌──────────────────┐  ┌─────────────────┐
│ CellInformation │  │    Topology      │  │      Rule       │
│    (abstract)   │  │    (abstract)    │  │   (abstract)    │
└─────────────────┘  └────────▲─────────┘  └────────┬────────┘
                              │ implements          │ provides
                     ┌────────┴─────────┐           ▼
                     │FiniteNGridTopolo-│  ┌─────────────────┐
                     │gy (concrete)     │  │  Neighborhood   │
                     └──────────────────┘  │   (abstract)    │
                                           └─────────────────┘

   ═══════════ package boundary (pycellslib on PyPI) ═══════════

┌──────────────────────────────────────────────────────────────┐
│  Cellular-automatons: Wolfram, Life, Wireworld, forest fires │
└──────────────────────────────────────────────────────────────┘
```

### 2.2 One step, line by line

This is the heart of the library (shortened by the comments):

```python
def next_step(self) -> None:
    self.topology.flip()

    for position in self.topology:
        mask_position = tuple(
            position[i] + self.offset[i] for i in range(len(position))
        )
        cells, attributes = self.topology.apply_mask(mask_position, self.mask)
        cell, attributes = self.rule.apply_rule(cells, attributes)
        self.topology.update_cell(position, cell, attributes)
```

1. `flip()` swaps the grid for reading and the grid for writing (§3).
2. The topology is *iterable*: it defines `__iter__`, so the `for` loop receives the position of each cell that may change.
3. `mask_position` moves from the cell to the upper left corner of its neighbourhood (§5).
4. `apply_mask` returns the states of the neighbours. `apply_rule` calculates the new state. `update_cell` writes it.

Nothing here says "Life", "two dimensions" or "eight neighbours". The same six lines run a one-dimensional and a two-dimensional automaton.

One detail that a careful reader finds: `next_step` never uses `cell_information`. The viewers use it to know the possible states. So the library doesn't check that a rule returns a valid state.

### 2.3 The principles, with evidence

**SOLID** is a set of five principles for class design, explained in `week5_architecture/04_solid_deep.md`. Point at code when you name one:

| Principle or pattern | Where you see it | The honest limit |
|---|---|---|
| **Dependency inversion:** general code depends on interfaces, details implement them | `automaton.py` imports only `CellInformation`, `Rule` and `Topology`, and receives the objects in its constructor | None worth naming |
| **Open/closed:** add behaviour with new code, not with edits | Wireworld is one new `Rule` subclass in another repository. No library file changed | |
| **Single responsibility:** one reason to change per class | States, space, neighbourhood and rule are separate | `Topology` holds storage *and* iteration *and* the border |
| **Interface segregation:** small interfaces | `Neighborhood` and `Rule` have two methods each | `Topology` has eleven. "That one is too big." |
| **Strategy:** an interchangeable algorithm behind an interface | `Rule` | |
| **Mediator:** one object coordinates others so that they don't know each other | `Automaton` passes data from the topology to the rule | |
| **Template Method:** a fixed sequence with variable steps | `next_step` is the fixed sequence | See below |
| **Ports and adapters** | The abstract classes are the ports, and concrete rules and grids are the adapters | |

**Be precise with Template Method.** In the classic pattern, the base class has the fixed sequence and *subclasses of that same class* fill in the steps. Here nobody subclasses `Automaton`. The steps come from other objects that are passed in. This is *composition*, and it is usually the better design. Say: "It's the idea of Template Method, but built with composition, so in pattern terms it's Strategy objects used by a coordinator."

**What the separate repository shows.** It shows that the public interface is enough to build something real: the author of Wireworld (you, as a user) didn't need to change the core. It does not *prove* that the core has no unwanted dependency. Python has no compile step that checks this, and nothing would stop a wrong import. A tool can: `import-linter` checks rules such as "`pycellslib.core` must not import `pycellslib.visualizers`" on every commit. An automatic check of an architecture rule is called a **fitness function** (`week5_architecture/06_architecture_practices.md` §4).

> 🎯 **"I didn't have these names when I built it. I arrived at the structure from the definition. But it maps onto dependency inversion with a coordinator, and the evidence is that Wireworld is a single new rule class in another repository, which installs the library from PyPI. If I continued it, I'd add an import rule in CI, so the boundary is checked and not only intended."**

This is strong because it shows that you can derive a structure from the problem *and* recognise it in the standard vocabulary.

---

## 3. The genuinely hard engineering: the double-buffer

**This is your best technical story from this project.**

### 3.1 The problem: "at the same moment"

All cells change simultaneously. A computer goes through them one after the other. If you write a new state into the same grid that you are reading, later cells see a mixture of the old and the new generation.

```python
import numpy as np


def next_generation(grid: np.ndarray, in_place: bool) -> np.ndarray:
    """One step of Life. The outer ring is a border that never changes."""
    write = grid.copy()
    read = write if in_place else grid
    for row in range(1, grid.shape[0] - 1):
        for col in range(1, grid.shape[1] - 1):
            block = read[row - 1 : row + 2, col - 1 : col + 2]
            alive = read[row, col]
            neighbours = block.sum() - alive
            write[row, col] = neighbours == 3 or (alive and neighbours == 2)
    return write


start = np.zeros((5, 5), dtype=int)
start[2, 1:4] = 1
for in_place in (False, True):
    print("in place" if in_place else "two grids")
    for line in next_generation(start, in_place):
        print(" ".join(".#"[cell] for cell in line))
```

```text
two grids
. . . . .
. . # . .
. . # . .
. . # . .
. . . . .
in place
. . . . .
. . # # .
. # . # .
. . . . .
. . . . .
```

`in_place=True` reads from the grid it is writing. Follow the wrong version: the loop reaches the cell above the middle, which has three living neighbours, and sets it to 1. The next cell to the right counts this newborn as a neighbour, although it belongs to the next generation, and is born too. From here everything is wrong.

This is a **read-write hazard**: one operation overwrites a value that another still needs. With threads you would call it a *race condition*, because the result depends on an order that should not matter. Here there are no threads. The order is the order of the loop, so the wrong result is the same every time.

### 3.2 The solution

**Double buffering:** keep two grids. Read only from one, write only to the other. After each generation, exchange their roles. This is the method in `FiniteNGridTopology`:

```python
def flip(self) -> None:
    self.write_buffer += 1
    self.read_buffer += 1

    self.write_buffer %= 2
    self.read_buffer %= 2
```

`self.states` is a list of two arrays. `write_buffer` and `read_buffer` are the *indexes* 0 and 1. Adding 1 and taking the remainder modulo 2 turns 0 into 1 and 1 into 0. No cell is copied, so `flip()` costs the same for 100 cells and for 100 million. This is **O(1)**, constant cost. Copying the grid would be **O(n)**, growing with the number of cells.

```text
              generation 1          generation 2          generation 3
grid 0        read  ──┐             write ◄─┐             read  ──┐
                      ▼ rule                │ rule                ▼ rule
grid 1        write ◄─┘             read  ──┘             write ◄─┘
```

### 3.3 The trap that comes with it

Two grids means that everything that must be true has to be true *in both*. Two places in the library show the trap:

- **`set_border_values` writes into the current write grid only.** Set the border to 7 and run three generations. The border that is read is 7, then 0, then 7. Every second generation sees the wrong edge. With a border of 0, the value that the programs rely on, you never notice.
- **After `next_step()`, `get_states()` returns the *previous* generation.** It reads the read grid, and the new cells are in the write grid until the next flip. The viewers therefore always show one step behind. That is harmless on a screen, but surprising in a test.

Both were reproduced on a copy of the class. The fix for the first is to write the border into both arrays. The pygame viewer already does something similar: it writes the initial configuration into both grids by flipping, writing and flipping back.

> 🎯 **How to tell it:** "All cells of a cellular automaton change at the same time, so each new state must come from the *current* generation. The simple loop that updates in place is wrong: when you reach the second cell, the first already holds its new value, and you simulate a different automaton. It's a read-write hazard without any concurrency.
>
> The fix is double buffering: read from one grid, write to the other, then swap roles. `flip()` only exchanges two indexes, so it's constant time and not a copy of the grid.
>
> The part that people forget is that all setup must be done in both buffers. My border setter writes only into one, so with a non-zero border every second generation would see the wrong edge. I found that when I reviewed the code again."

Say the last paragraph only if you have reproduced it (§10, day 3).

### 3.4 Two comparisons, used carefully

- **Graphics.** A screen shows one image while the program draws the next one into a second memory area. Then they are exchanged, so nobody sees a half-drawn picture. This is where the name comes from.
- **PostgreSQL.** With **MVCC** (multi-version concurrency control), an update writes a new version of the row, and transactions that started earlier still see the old one. The common idea is that *readers keep a stable old version while the new one is built*. The difference is large, and you should say it: a database keeps many versions, decides for each transaction which one it may see, and cleans up later. Double buffering has exactly two and switches all readers at once. MVCC is explained in `foundations/04_database_internals.md`.

---

## 4. The boundary-cell design decision

### 4.1 The problem and the solution

A cell in the corner of the grid has only three neighbours. A rule that expects eight needs a special case for every edge and corner, inside the loop that runs for every cell.

The library adds a frame of extra cells around the real ones. They are read as neighbours and never updated:

```text
b b b b b
b · · · b        · real cells, updated in each generation
b · · · b        b border cells, only read
b · · · b
b b b b b
```

Now every real cell has a complete neighbourhood. Such cells are called **ghost cells**, and the frame a **halo**.

In code: `real_dimensions = dimensions + 2 * border_widths`. A 3 × 3 world with border 1 is stored as a 5 × 5 array. `__iter__` returns only the positions of real cells, so the first one is (1, 1) and not (0, 0).

### 4.2 What it buys

**1. Uniform code.** `apply_mask` takes the same slice for every cell. There is no `if` for corners.

**2. A place for the boundary rule.** What is outside the world? The value in the border decides. A fixed value gives a world with a fixed edge. If you copied the opposite edge into the border before every step, you would get a **toroidal** world, where the right side continues on the left. The library has the fixed border. The toroidal one is *possible* with this design, and it isn't written. Don't claim it.

### 4.3 What not to claim

Don't say that the loop is "free of checks" or "branch-free". The iterator goes over the real cells *and* the upper and left border, compares each position with the limits, and skips the border positions. It does this with small NumPy arrays, which is slow. The border removes the special cases from the *neighbourhood* code only.

Don't say that users address cells "in logical coordinates" either. `get_cell((0, 0))` returns a **border** cell, although its docstring says that border cells can't be read. The caller has to add `get_offset()` first, as the pygame viewer does. A better interface would do that inside `get_cell`.

### 4.4 The connection to HPC

HPC is *high-performance computing*: simulations on many machines. A big grid is cut into tiles, one per process. Each process keeps a halo with a copy of the edge rows of its neighbours. Before each step, the processes exchange these rows. This is a **halo exchange**, usually written with MPI (Message Passing Interface), the standard library for messages between processes on a cluster. Calculations where each cell needs its neighbours are called **stencil** computations.

> 🎯 "I add a ring of cells that is read but never updated. It costs a little memory, and in return every real cell has a complete neighbourhood, and the value of the ring defines what is outside the world. It's the same idea as the ghost cells in distributed simulations, where the ring holds a copy of the neighbour process's edge."

Your CV lists high-performance computing and CUDA C (NVIDIA's language for graphics cards). Say "I know this from my HPC course" only if the halo exchange was part of it. Otherwise say "I've read about it".

---

## 5. The mask-based neighbourhood

### 5.1 What a mask is

A **mask** is an array of True and False. Laid over the grid, it selects the cells under True. The class has two methods:

```python
class Neighborhood(metaclass=ABCMeta):
    @abstractmethod
    def get_mask(self): ...    # array of bool
    @abstractmethod
    def get_offset(self): ...  # from the cell to the corner of the mask
```

The two classic neighbourhoods in two dimensions, including the centre:

```text
Moore (8 neighbours)      von Neumann (4 neighbours)
T T T                     F T F
T T T                     T T T
T T T                     F T F
offset (−1, −1)           offset (−1, −1)
```

### 5.2 How it is applied

```python
import numpy as np

grid = np.arange(25).reshape(5, 5)
von_neumann = np.array([[0, 1, 0], [1, 1, 1], [0, 1, 0]], dtype=bool)

row, col = 2, 2                       # the cell
top, left = row - 1, col - 1          # the cell plus the offset (−1, −1)
block = grid[top : top + 3, left : left + 3]
print(block)
print(block[von_neumann])
```

```text
[[ 6  7  8]
 [11 12 13]
 [16 17 18]]
[ 7 11 12 13 17]
```

The slice takes a 3 × 3 block. `block[von_neumann]` is *boolean indexing*: NumPy returns the values under True as a one-dimensional array, row by row. The cell itself (12) is in the middle, at index `size // 2`. That's how your rules find it: `cell_states[cell_states.size // 2]`.

Boolean indexing returns a **copy**. This matters, because the rules set the centre to 0 before they count (`cell_states[...] = 0`). With a view, a window onto the original data, that would destroy the grid.

### 5.3 Why this is a good design

The neighbourhood is **data, not code**. There is no `if neighborhood_type == "moore"` anywhere. A larger radius, an asymmetric shape or a wind direction is another array with the same code path. In the current library each shape is still a small class that builds its mask. A generic class that accepts any array would be about ten lines.

> 🎯 "The neighbourhood is a boolean array instead of a function. Every shape uses the same code path, and NumPy applies it: a slice and a boolean index. A new shape is new data, not a new branch in a conditional."

---

## 6. The `attributes` extension — your one design innovation

### 6.1 The idea

The usual description gives each cell one state from a *finite* set. Physical models also need numbers: a temperature, a density, an age. The library lets each cell carry real numbers next to its state, and calls them **attributes**. The rule receives both. In memory, a 50 × 50 grid with 2 attributes is a 50 × 50 array of states and a 50 × 50 × 2 array of floats, each stored twice because of the double buffer.

### 6.2 What it cost

Every method has to handle a second kind of data, and the case that it doesn't exist. `get_cell`, `update_cell`, `apply_mask`, both `set_values_…` methods and every rule carry a value that may be `None`. The rules for Life, Wireworld and fire in your public repositories all return `None` for it.

It also produced the most serious bug in the library:

```python
self.attributes = []                      # in the constructor, for 0 attributes
if attributes_number != 0:
    self.attributes = [...]

if self.attributes is not None:           # in the other methods
    self.attributes[self.write_buffer][self.subshape] = cell_attributes
```

An empty list is not `None`. With 0 attributes, the check passes and `[][0]` raises `IndexError: list index out of range`. And 0 is the normal case: Life, Wireworld and the simple fire model all create their grid with 0 attributes. It was reproduced on a copy of the class. **On the `main` branch, the normal use fails.** The programs may still work, because they install the release from PyPI, which can differ from `main`. Check that yourself (§10, day 1).

### 6.3 What is really used

Among the two-dimensional programs, only the second fire model declares an attribute, which it names "Age". Its rule ignores the value. So the extension exists in the interface, and no public example uses it for a calculation yet. Don't say that you've built fluid or lattice-Boltzmann models with it.

> 🎯 **"I went beyond the usual definition in one place: a cell can carry real numbers next to its state, for physical quantities such as a density. The cost was higher than I expected. Every signature carries a value that may be `None`, and that's where a real bug came from: an empty list was used for 'no attributes', but the checks compare with `None`. Today I'd leave attributes out until a model needs them, or put them into a separate object with an empty version that does nothing."**

An object with the same interface that does nothing is called a **Null Object**. It removes the `if` from every caller. The other lesson is **YAGNI**, "you aren't gonna need it": don't build an extension before the first real use.

---

## 7. Honest critique

### 7.1 Defects on `main`: fix these first

| Defect | Effect | Fix |
|---|---|---|
| Empty list instead of `None` for "no attributes" (§6.2) | `IndexError` in the normal case | Store `None` when the number is 0, and add a test |
| The type hints use `np.int` and `np.float` | NumPy removed these names in version 1.24. The hints are evaluated when the class is defined, so **the import itself fails**: `module 'numpy' has no attribute 'int'`. The declared range `^1.23.1` allows such versions | Use `np.int_` and `np.float64` |
| The top-level `__init__.py` of the package is empty | The programs do `from pycellslib import Automaton, Rule`. With `main`, this raises `ImportError` | Import the core classes there |
| `set_border_values` writes one buffer (§3.3) | A non-zero border alternates | Write both |
| `BSNotationRule` with an empty birth list | The code sets the new state to 1, so *every* dead cell is born. "No birth numbers" should mean that none is | Delete that branch |
| The simple fire rule adds up states instead of counting them | A burning neighbour has state 2, so `np.sum` counts it twice, and the fire spreads faster than the parameter says. Wireworld uses the same line correctly, because its state is 1 | `np.count_nonzero(cell_states == BURNING_TREE)` |

The last one is in the program repository. It is a good story about a line that works in one file and is wrong after copying it to another.

### 7.2 Design criticism

| Issue | What to say |
|---|---|
| **Optional attributes in every signature** | *"The biggest design smell. See the bug it caused."* |
| **`metaclass=ABCMeta` instead of `class X(ABC)`** | *"Equivalent. `ABC` is the shorter modern form."* |
| **Type hints are incomplete** | *"The concrete classes and `Automaton` have hints. The abstract methods have none, only docstrings, and that's where a user of the library needs them most."* |
| **The docstring of `apply_rule` is wrong** | *"It says the method may return a single integer. `next_step` unpacks two values, so an integer raises `TypeError`. A type hint on the abstract method would have caught it."* |
| **`save`, `load`, densities and averages are empty** | *"Six methods of `Automaton` have a docstring and no body. They return `None` without a message, which is worse than an error. I'd remove them or raise `NotImplementedError`."* |
| **pygame, PyQt5 and matplotlib are required** | *"To run a simulation without a window you still install two GUI toolkits. They should be optional extras, for example `pip install pycellslib[pygame]`."* |
| **Tests exist, but they didn't catch the defects** | *"There's a `tests` folder with `unittest` cases. No CI runs them against new dependency versions, so the NumPy change went unnoticed."* Check this sentence by running them (§10, day 1). |
| **README and docstrings are in Spanish** | *"For a public package, English reaches more people."* |
| **One Python call per cell** | See the next section. |

### 7.3 The performance model

For each cell, the library computes positions, builds slices, indexes with a mask, calls the rule and writes the result. All of this is Python code with very small arrays, where NumPy's fixed cost per call dominates.

For Life-like rules, one operation on the whole array can count the neighbours of all cells: add the grid to itself, shifted in the eight directions. The function is in §10, day 5. On a 200 × 200 grid, a copy of the library's loop needed about 335 ms per generation, and the array version 0.25 ms. **That is more than 1,000 times faster**, with identical results.

This works for **totalistic** rules, which depend only on a *sum* of the neighbours. Wireworld also fits, because it only counts electron heads: `grid == 1` gives an array to sum. A rule that treats the left neighbour differently from the right one needs its own array expression.

**How to put it into the framework:** give `Rule` an optional method that computes the whole grid. If a rule has it, `Automaton` uses it. Otherwise it goes cell by cell. The general case stays, and the common case becomes fast.

---

## 8. 🎯 The rehearsed answers

### 30-second version

> "A small framework for simulating cellular automata, published on PyPI. The user supplies the grid, the neighbourhood, the states and the transition rule. I made each part of the definition an abstract class and wrote a coordinator that only uses those interfaces. The programs, such as Life, Wireworld and forest fires, are in a separate repository that installs the package. So the public interface was enough to build them."

### 2-minute version

> "It's a cellular automaton *framework* rather than one simulation. I wanted to start from the definition and not generalise from Conway's Life. The definition has four parts: a grid, a set of states, a neighbourhood and a transition rule. Each is an abstract class: `Topology`, `CellInformation`, `Neighborhood` and `Rule`. A fifth class, `Automaton`, coordinates them.
>
> **The coordinator depends only on the interfaces.** Wireworld, for example, is one new rule class in another repository, and the library didn't change. That's dependency inversion and open/closed, although I didn't use those words then.
>
> **The hardest correctness problem was simultaneous update.** All cells change at once, so every new state must come from the current generation. If you update in place, the second cell already sees the first cell's new value, and you simulate a different automaton without any error message. So the grid has two buffers, one to read and one to write, and after each step they swap roles. The swap exchanges two indexes and copies nothing.
>
> **The second decision is the border.** Instead of special cases for corners, there's a ring of cells that is read and never updated. Every real cell has a complete neighbourhood, and the ring's value defines the world's edge. It's the ghost-cell idea from distributed simulations.
>
> **What I'd change:** the loop calls Python once per cell. For rules that only count neighbours, one array operation does a whole generation, and in my test that was about ____ times faster. I'd also remove the optional attributes. They complicated every method and caused a real bug."

Fill the blank with your own result of §10, day 5 (the measurement in §7.3 gave more than 1,000).

---

## 9. Anticipated follow-ups

| Question | Answer |
|---|---|
| **Why several classes and not one?** | Each part changes for a different reason. Someone who changes the neighbourhood shouldn't touch the states. With one class, every new automaton would copy the loop and the border handling. |
| **Why ABCs rather than duck typing?** | *Duck typing* means: accept any object that has the right methods. A missing method then fails at the first call, maybe deep in a run. An ABC fails when the object is created. For a library whose users write the classes, that early error is worth it. |
| **What breaks if a user's `Rule` is stateful?** | The result depends on the order in which cells are visited, so runs can't be repeated and the grid can't be split between processes. The interface assumes a pure function and doesn't say so. The fire rules already use NumPy's global random generator. I'd pass a generator with a fixed seed into the rule. |
| **How would you parallelise this?** | First vectorise, because one NumPy process beats many Python processes here. Then split the grid into tiles, one process per tile, and exchange the halo before each step. Communication grows with the tile's edge and work with its area, so large tiles are efficient. |
| **How do you test a framework like this?** | With known patterns. The blinker returns to its start after 2 steps. The *glider*, a five-cell pattern of Life, appears one cell further down and right after 4 steps. A world of dead cells stays dead. Then the slow and the fast version must agree on random grids. And one test per option: 0 attributes, 1 attribute, a non-zero border. |
| **What's the relationship to the other repo?** | It's a consumer. It declares `pycellslib = "^0.1.0"` and gets the release from PyPI. |
| **What does `^0.1.0` mean?** | In Poetry's notation: 0.1.0 or later, but below 0.2.0. For versions that start with 0, the second number counts as the breaking one. |
| **Would you use inheritance here again?** | For `Rule` and `Neighborhood` I'd use `typing.Protocol`: any class with the right methods is accepted, and the user doesn't inherit from my class. The price is that mistakes appear only if the user runs a type checker. An ABC reports them to everybody when the object is created. Both are defensible. |
| **What is `get_offset` for?** | There are two. In `Neighborhood` it's the step from the cell to the corner of the mask, (−1, −1) for radius 1. In `Topology` it's the width of the border, which a caller adds to get from "cell (0, 0) of the world" to its place in the stored array. |
| **Is anybody using it?** | "I use it in my own programs. I don't know of other users." Look at a download counter before the interview if you want, but automatic mirrors produce downloads too, so don't present the number as users. |
| **Why GPL?** | The library has the GPL-3.0 licence, which asks those who distribute software based on it to publish their source under the same licence. Have your reason ready: ____. A fair alternative view: MIT or Apache make it easier for companies to use a small library. |

---

## 10. This week's work

**Setup.** You need Git and `uv`, the tool that installs Python versions and packages.

```bash
mkdir -p ~/check && cd ~/check
git clone https://github.com/Luispapiernik/PyCellsLib && cd PyCellsLib
uv venv --python 3.10
uv pip install "numpy==1.23.5" "matplotlib==3.5.3"
```

NumPy 1.23 is the last series that still has `np.int`, and it supports Python up to 3.11.

### Day 1: know the real state of the code

```bash
uv run --no-project python -m unittest discover -s tests -t .
uv run --no-project python -c "from pycellslib import Automaton"
(cd ~ && uv run --no-project --isolated --python 3.10 --with "pycellslib==0.1.0" --with "numpy==1.23.5" python -c "from pycellslib import Automaton; print('release ok')")
```

The first line runs all tests and ends with `OK` if they pass. If a test needs pygame, install it with `uv pip install pygame`. The second imports from `main`: expect `ImportError: cannot import name 'Automaton'`. The third uses the **release** in a separate temporary environment. It changes to your home folder first, because Python would otherwise import the `pycellslib` folder of the clone. If it prints `release ok`, the release and `main` differ, and the programs work with the release only. Write down what you get, because it decides which sentence of §6.2 and §7.1 you may use.

Then reread the abstract classes and write the responsibility of each in one sentence, from memory.

### Day 2: draw

Draw the diagram of §2.1 on paper without looking. **Check:** four abstract boxes, one coordinator, one concrete grid, and the package boundary. Then explain `next_step` in four sentences while you point at the boxes.

### Day 3: the bug you can explain best

1. Run the script of §3.1 and explain the wrong picture cell by cell.
2. Reproduce the border problem of §3.3: create a `FiniteNGridTopology(1, (3, 3), (1, 1))`, call `set_border_values(7, 0.0)`, then call `flip()` three times and print `space.states[space.read_buffer][0, 0]` after each. **Expected:** 7, 0, 7.
3. Write the explanation of simultaneous update for a junior, in at most ten sentences.

### Day 4: Life with your own abstract classes

Write the Game of Life with only `pycellslib.core`: your own `Neighborhood` and your own `Rule`. Use **1** attribute with the value 0.0, because 0 attributes fail on `main`. Test it with the blinker. Measure how long it takes you. If it takes more than an hour, note where the interface confused you. That is material for the interview.

<details markdown="1">
<summary><strong>Solution</strong></summary>

Save as `life.py` in the repository's main folder and run `uv run --no-project python life.py`.

```python
import time

import numpy as np

from pycellslib.core import Automaton, FiniteNGridTopology, Neighborhood, Rule


class WholeBlock(Neighborhood):
    def get_mask(self) -> np.ndarray:
        return np.ones((3, 3), dtype=bool)

    def get_offset(self) -> tuple[int, int]:
        return -1, -1


class LifeRule(Rule):
    def get_neighborhood(self) -> Neighborhood:
        return WholeBlock()

    def apply_rule(self, cell_states: np.ndarray, cell_attributes: np.ndarray) -> tuple[int, float]:
        me = cell_states[4]
        neighbours = cell_states.sum() - me
        return int(neighbours == 3 or (me == 1 and neighbours == 2)), 0.0


def life_automaton(start: np.ndarray) -> Automaton:
    space = FiniteNGridTopology(1, start.shape, (1, 1))
    space.set_values_from_configuration(start, 0.0)
    return Automaton(None, LifeRule(), space, name="Life")


def visible(automaton: Automaton) -> np.ndarray:
    """The newest generation is in the write buffer until the next flip."""
    automaton.topology.flip()
    grid = automaton.topology.get_states().copy()
    automaton.topology.flip()
    return grid


if __name__ == "__main__":
    blinker = np.zeros((5, 5), dtype=int)
    blinker[2, 1:4] = 1
    life = life_automaton(blinker)
    life.next_step()
    print(visible(life))
    life.next_step()
    print("back to the start:", bool((visible(life) == blinker).all()))

    big = life_automaton(np.random.default_rng(1).integers(0, 2, (200, 200)))
    begin = time.perf_counter()
    for _ in range(3):
        big.next_step()
    print(f"{(time.perf_counter() - begin) / 3 * 1000:.0f} ms per generation")
```

```text
[[0 0 0 0 0]
 [0 0 1 0 0]
 [0 0 1 0 0]
 [0 0 1 0 0]
 [0 0 0 0 0]]
back to the start: True
320 ms per generation
```

This output comes from a copy of the core classes, not from the installed library. Your time will differ. `cell_states[4]` is the centre of the nine values. `None` is passed as the cell information, because `next_step` never uses it (§2.2). `visible` exists because of the second point in §3.3.

</details>

### Day 5: the fast version

Write a function that computes one generation of Life without a Python loop. Check it against day 4 on a random grid, then measure both.

<details markdown="1">
<summary><strong>Solution</strong></summary>

```python
import time

import numpy as np


def life_step(grid: np.ndarray) -> np.ndarray:
    """One generation. The outermost ring is a border of dead cells."""
    n = np.zeros_like(grid)
    n[1:-1, 1:-1] = (
        grid[:-2, :-2] + grid[:-2, 1:-1] + grid[:-2, 2:]
        + grid[1:-1, :-2] + grid[1:-1, 2:]
        + grid[2:, :-2] + grid[2:, 1:-1] + grid[2:, 2:]
    )
    alive = (n == 3) | ((grid == 1) & (n == 2))
    alive[[0, -1], :] = alive[:, [0, -1]] = False
    return alive.astype(grid.dtype)


world = np.pad(np.random.default_rng(1).integers(0, 2, (200, 200)), 1)
begin = time.perf_counter()
for _ in range(200):
    world = life_step(world)
print(f"{(time.perf_counter() - begin) / 200 * 1000:.2f} ms per generation")
```

Expected output: a value well below 1 ms (0.25 ms in my run). Each of the eight terms is the grid shifted by one cell in one direction. `grid[:-2, :-2]` is the upper left neighbour of every inner cell, and so on. The sum is the number of living neighbours for all cells at once. `np.pad(..., 1)` adds the border ring. `scipy.signal.convolve2d`, a function of the SciPy library, does the same sum in one call.

To compare with day 4, start both from the same grid, run three generations, and check that `world[1:-1, 1:-1]` equals `visible(big)`.

</details>

*Now you have a number.* Divide the two times and write it next to §7.3.

### Day 6: the small commits

Fix the first three defects of §7.1, each in its own commit with a test. This is the import file:

```python
from pycellslib.core import Automaton, CellInformation, FiniteNGridTopology, Neighborhood, Rule, Topology

__all__ = ["Automaton", "CellInformation", "FiniteNGridTopology", "Neighborhood", "Rule", "Topology"]
```

Then write one sentence for each row of the table in §2.3, with the file name that proves it.

### Day 7: speak

Record the 30-second and the 2-minute version. Then have someone ask the questions of §9 in random order. Check that you never say "five abstract classes", "branch-free" or "proves".

---

## 11. Self-check

1. Name the four abstract classes and the coordinator, and each one's single responsibility.
2. Why start from the mathematical definition rather than from Conway's Life?
3. Explain simultaneous update and why in-place update is wrong.
4. Why does `flip()` swap roles rather than contents?
5. What's the connection between double buffering and MVCC?
6. Why are there non-updatable border cells? What two things does that buy you?
7. Why is the neighbourhood a mask rather than a function?
8. What are cell "attributes" and what did they cost you in interface complexity?
9. Which SOLID principles does this project embody, and where specifically?
10. What shows that the framework boundary is real, and what would prove it?
11. What's the single biggest performance improvement available, and why?
12. Why might `Protocol` be better than `ABCMeta` here?
13. Which three defects on `main` must you fix before you show the repository?
14. Why is this not exactly the Template Method pattern?

<details markdown="1">
<summary><strong>Answers</strong></summary>

**1.** `CellInformation`: what a cell is. `Topology`: where the cells live, with the two buffers and the border. `Neighborhood`: which cells matter. `Rule`: how a cell changes. `Automaton` is concrete and coordinates one step.

**2.** Generalising from one example keeps its accidents: two states, two dimensions, eight neighbours. The definition names the parts that can vary, so it shows where the interfaces belong.

**3.** All cells change at the same moment, so every new state must be computed from the old generation. In place, later cells read values that already belong to the next generation, and the result is a different automaton. The blinker shows it after one step.

**4.** Exchanging two indexes costs the same for any grid size. Copying the contents grows with the number of cells and would be repeated in every generation.

**5.** Both keep an old version readable while the new one is built. MVCC keeps many versions and decides per transaction which one is visible. Double buffering has two and switches everybody at once.

**6.** So that every real cell has a complete neighbourhood. This gives uniform code without special cases for corners, and a place to define what lies outside the world.

**7.** A mask is data. Every shape uses the same code, NumPy applies it with one index operation, and a new shape is a new array instead of a new branch.

**8.** Real numbers stored next to the discrete state, for physical quantities. Every method got a second value that may be `None`, and the mix of an empty list and `None` made the library fail with 0 attributes.

**9.** Dependency inversion: `automaton.py` imports only abstract classes. Open/closed: Wireworld is one new `Rule` subclass in another repository. Single responsibility: separate classes for states, space, neighbourhood and rule. Interface segregation: `Neighborhood` and `Rule` have two methods, while `Topology` with eleven breaks it.

**10.** A separate repository installs the package from PyPI and builds its programs with the public interface. This is evidence. A proof needs an automatic check, such as an import rule in CI.

**11.** Replace the Python loop over cells by operations on whole arrays. The loop pays Python and NumPy call costs for every single cell. For rules that only count neighbours, one shifted sum gives the count for all cells, more than 1,000 times faster in the test.

**12.** With a `Protocol` the user's class needs only the right methods and doesn't inherit from the library, so the coupling is weaker. The disadvantage is that errors appear only with a type checker, while an ABC fails for everybody when the object is created.

**13.** The `IndexError` with 0 attributes, the import failure with NumPy 1.24 or later because of `np.int`, and the empty top-level `__init__.py` that breaks `from pycellslib import Automaton`.

**14.** In Template Method, subclasses of the class that holds the sequence fill in the steps. Here nobody subclasses `Automaton`. The steps come from objects passed to it, so it is composition with Strategy objects.

</details>
