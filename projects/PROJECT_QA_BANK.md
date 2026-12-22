# Project Q&A Bank

> **How to use:** from P-Week 3 onward, drill 20 questions a day, cold, out loud, in English. Have someone pick at random. **Under 60 seconds each** unless marked otherwise.
>
> **Score yourself:** ✅ fluent · ⚠️ correct but hesitant · ❌ couldn't answer. **Anything not ✅ goes back into tomorrow's drill.**
>
> Every section ends with a collapsed block that has a full answer to each question. Answer first, then open it. Text in quotation marks is a version you can say, and only if it's true for you: replace any sentence that isn't; text outside is the explanation you need to survive the follow-up. `____` marks a fact that only you know.
>
> The answers follow **the public code as of December 2026**. Section H has the check to repeat before an interview, and the script for your own benchmark numbers. **Run the benchmark once before the first drill of section B.**

---

## A. Opening and framing (10)

1. Tell me about a project you're proud of. *(2 min)*
2. What's the most technically interesting thing you've built? *(2 min)*
3. What else have you built? *(45 s)*
4. Why do you build side projects?
5. What's the common thread across your projects?
6. Which project taught you the most?
7. Which are you least proud of?
8. What would you show a junior engineer?
9. Is any of this used by anyone else?
10. How do you decide what to build?

<details markdown="1">
<summary><strong>Answers — section A</strong></summary>

**1.** Use PyCellsLib and give the two-minute version in answer 31. It is the best first choice because it's a design story: a library with a boundary, and separate programs that use it. If the job is about performance, use Fractales (answer 11).

**2.** Use Fractales, answer 11. "Interesting" asks for a surprise, and the surprise is that a process pool with its default settings is slower than a simple loop, until you send the work in larger pieces.

**3.** "Mostly simulations, generators and interpreters; that's the physics background. Besides the fractal generator and the cellular-automata framework, there's a small library for finite algebraic structures, which is the cleanest inheritance hierarchy I've written, a comic-page translator that joins five computer-vision and language steps, and an interpreter in C++ for a small language of my own. Then some small games. The two libraries have tests. The applications don't, and that's the first thing I'd add."

**4.** "To understand something by building it. The fractal generator was how I understood the GIL, and the interpreter was how I understood language runtimes. A side project lets me choose the hard part and stop when I've learned it." One reason and two examples are enough. If you have a different true reason, use yours.

**5.** "They model a system and then make it run well: fractals, cellular automata, algebra, interpreters. And the habits repeat: options on the command line instead of constants in the code, state that can be saved and loaded, and looking for structure in the problem before tuning the code."

**6.** "Fractales, because the obvious idea, more processes, isn't enough. With the default settings a process pool is much slower than the plain loop, because each pixel travels alone between processes. What I took from it: measure the simple version first." If you remember the moment when you noticed it, tell that instead: ____.

**7.** "AgarIO. You can move, the camera follows and you can eat food, but there are no opponents, no growing and no server. I started bigger than I was willing to finish. I'd rather finish something small." Don't choose a project they were about to ask about, and don't say "I'm proud of all of them".

**8.** "PyCellsLib to show how to find the parts of a design: each abstract class is one part of the mathematical definition, and each has its own reason to change. Fractales to show why we measure: the obvious improvement made it slower."

**9.** "No. They're learning projects. The one closest to being usable by others is PyCellsLib, because it's a library with a public interface and a release on PyPI, the public package index. I use it in my own programs and don't know of other users." Stop there. Inventing users is the easiest lie to check.

**10.** "I pick something where I don't know how the hard part works, and where I can tell whether the result is right. A fractal or a cellular automaton is good for that: the picture is visibly wrong when the code is wrong. And I try to choose the smallest version that still contains the hard part."

</details>

---

## B. Fractales (20)

11. Walk me through the fractal generator. *(2 min)*
12. Why are the three fractals architecturally different?
13. Why multiprocessing rather than threading?
14. How did you verify threads wouldn't help?
15. What does `Pool.imap` default its chunksize to? Why does that matter?
16. What numbers did you measure with and without chunking?
17. What are the two opposing forces determining chunksize?
18. Why is Mandelbrot load-imbalanced?
19. Explain the symmetry optimisation and why it's mathematically valid.
20. Why does the odd-height case need `array[(height & 1):]`?
21. Why compare `x²+y²` against `r²` instead of computing the modulus?
22. Why expand the complex arithmetic manually instead of using `complex`?
23. What is the smooth-colouring formula doing?
24. Why `CartesianImage` for Barnsley but `CartesianArray` for Mandelbrot?
25. What pattern is that? *(Strategy / one port two adapters)*
26. Critique the `__getattr__` proxy in `CartesianImage`.
27. Why is Barnsley inherently sequential? Could you parallelise it at all?
28. What's the worst code in the repo?
29. How would you make this dramatically faster?
30. How would you test a fractal renderer?

<details markdown="1">
<summary><strong>Answers — section B</strong></summary>

**The background in four sentences.** For every pixel, the Mandelbrot picture takes a complex number `c` (its position in the plane) and repeats `z → z² + c`, starting at `z = 0`. If `z` grows beyond a limit, the *escape radius*, the point has escaped, and the number of steps gives the colour. If it never escapes within the maximum number of steps, the point is treated as inside the set. So the cost of a pixel is its number of steps.

**11.** "It's a command-line tool that draws three fractals: Mandelbrot, the Barnsley fern and the Sierpiński carpet. The interesting part is that they need three different ways of computing. Mandelbrot is independent per pixel, so it can run in parallel. The fern is a chain where each point comes from the previous one. The carpet is recursive.

Mandelbrot is pure arithmetic, so threads don't help: the GIL lets one thread run Python bytecode at a time. I used a process pool. The detail that matters is how the work is sent. `imap` sends one item per message by default, so every pixel would be serialised, sent and answered alone, and that's far slower than a plain loop. With larger chunks it's about three times faster than the loop on four cores.

The second decision was symmetry. The set is a mirror image across the real axis, so when the picture is centred there I compute half the rows and copy them.

What I'd change: NumPy would beat all of this, because the inner loop then runs in compiled code. And there are no tests, although it's easy to test, because the right values are known."

**12.** Because the *data dependencies* differ. Mandelbrot: no pixel needs another pixel, so the work can be split freely (this is called *embarrassingly parallel*). Barnsley: each point is computed from the previous point, so the order is fixed. Sierpiński: draw the centre square, then do the same in the smaller squares, which is recursion. "One interface on the command line, but I don't pretend that the three computations are the same."

**13.** The work is CPU-bound, which means that it never waits for a network or disk. In the default CPython build, the GIL allows one thread at a time to run Python bytecode, so four threads take turns on one core. Each process has its own interpreter and its own GIL, so four processes use four cores. *Follow-up on new versions:* "The free-threaded build, officially supported since Python 3.14, removes the GIL. There, threads could help. It's a separate build, not the default one."

**14.** By running the same function over the same points three ways: plain loop, thread pool, process pool. In the benchmark of section H the loop takes 0.152 s and four threads take 0.154 s. The equal time is the proof: if threads ran in parallel, it would be near 0.04 s. Run it yourself before you say "I measured".

**15.** To **1**. Every item becomes its own message: pickle the coordinate, write it to a pipe, a worker reads and computes, and the result travels back the same way. For a function that takes microseconds, the trip costs far more than the work. `Pool.map` is different: it calculates a chunk size from the number of items and workers, about four chunks per worker.

**16.** The project notes record 2.26 s with the default and 0.034 s with `n // 25`, on a 220×220 grid with 4 workers: about 66 times. The run in section H, on another machine, gave 5.68 s and 0.045 s, and 0.152 s for the plain loop. So the default pool was about 37 times *slower than no parallelism at all*. The ratio depends on the machine, so quote your own run and say the setup: grid size, iteration limit, workers.

**17.** Message overhead pushes towards **large** chunks: fewer trips. Load balance pushes towards **small** chunks: when a worker finishes early, there is still something to give it. The code uses `(width * real_height) // 25`, so there are about **25 chunks in total**: around 6 per worker with 4 workers, but only 1 or 2 with 16. "Today I'd compute it from the number of workers, for example eight chunks per worker."

**18.** A point far outside escapes after a few steps. A point inside the set never escapes and uses the full limit. With a limit of 256, one pixel can cost a hundred times more than another. The expensive pixels are neighbours, in the middle of the picture, so one large chunk collects many of them. In the benchmark, 4 chunks took 0.085 s and 25 chunks 0.045 s, with the same work. *The honest detail:* the command-line default is only 20 iterations. There the imbalance is small, so the effect appears when you raise `-m`.

**19.** Write `z̄` for the mirror image of `z` across the real axis (same real part, opposite imaginary part). Squaring and adding respect the mirror: the mirror of `z² + c` is `z̄² + c̄`. So the sequence for `c̄` is always the mirror of the sequence for `c`. Mirror images have the same size, so both escape at the same step. "So if the view is centred on the real axis, I compute the upper half and copy it down. The code checks that first by comparing the two limits of the y interval."

**20.** This is a trap, because the usual explanation, "the middle row is its own mirror image", is wrong for this code. A pixel row `r` is sampled at the *top edge* of the pixel: `y = y_max − r · Δy / height`. For height 5 and the interval −2 to 2, the rows are at 2.0, 1.2, 0.4, −0.4, −1.2.

```text
row 0   y =  2.0   partner would be −2.0: outside the picture
row 1   y =  1.2   partner row 4
row 2   y =  0.4   partner row 3
row 3   y = −0.4   copied from row 2
row 4   y = −1.2   copied from row 1
```

Three rows are computed (0, 1, 2) and two are needed, 2 and 1 in that order. So the slice `array[1:]` drops the **top** row, which has no partner, and the flip puts the rest in the right order. For odd heights the result equals the full calculation. For **even** heights, including the default 512, it doesn't: row `height/2` should be `y = 0`, which was never computed, so the lower half is shifted by one row. Compared with a full calculation at 64 rows, all 32 mirrored rows differed. The picture looks fine, which is why nobody noticed. "I'd fix it by sampling pixel centres, `y_max − (r + 0.5) · Δy / height`. Then the grid is really symmetric, the middle row of an odd height *is* its own mirror, and the slice for odd heights becomes `array[:-1]`."

**21.** `sqrt(x² + y²) > r` and `x² + y² > r²` are the same condition when both sides are positive, and the second needs no square root. It runs at every step of every pixel, so it is the right place to save an operation.

**22.** To control what is computed: `x² − y² + c_x` and `2xy + c_y`, with plain floats and no complex objects. *Don't claim that it's faster.* In CPython a complex multiplication is one operation in C, while the expanded form is many bytecode steps. In the comparison of `projects/01_fractales.md` the expanded form was slower (0.239 s against 0.181 s). "The arithmetic is visible that way. For speed I'd use `complex`, or better, NumPy."

**23.** Integer step counts give visible bands: all pixels that escaped at step 12 have the same colour. The formula `i + 1 − log(log|z|) / log 2` also uses *how far* `z` jumped over the limit in the last step and returns a value between two integers, so the colours blend. The logarithm of the logarithm appears because `|z|` is roughly squared at each step near the end. It works better with a large escape radius, which is why the command line uses 1000 instead of 2.

**24.** `CartesianImage` writes into a Pillow image one pixel at a time. `CartesianArray` writes into a NumPy array and can write a whole block with `write_sub_array`. The fern plots single points, so one-pixel writes are natural. Mandelbrot produces two complete blocks, the computed half and the mirrored half, so block writes fit. `cartesian.py` also has a small timing of both, plotting a sine curve.

**25.** **Strategy:** the same job with interchangeable implementations. Both classes share the base class `Cartesian`, which converts between pixel positions and coordinates in the plane. In ports-and-adapters words, one port with two adapters. *Be exact:* there is no abstract interface for the storage, only a shared base class and two similar `putpixel` methods. "It's the idea of Strategy. The interface is implicit."

**26.** `__getattr__` is the method that Python calls when an attribute isn't found normally. Here it forwards the name to the wrapped Pillow image, so `image.save(...)` works without writing `save`. That is the **Proxy** pattern. "It saved me some lines, but editors and type checkers can't see those methods, a typo gives an error from Pillow instead of from my class, and callers can use methods that ignore my coordinate system. The branch for `putpixel` is dead code, because the class defines that method, so it's always found first. I'd write `save` and `show` explicitly, and give the Sierpiński code, which draws with Pillow's `ImageDraw`, the real image object." The check for `_image` is needed: without it, looking up `_image` before it exists, for example while unpickling, would call `__getattr__` again and again.

**27.** Each point is a random choice of four transformations applied to the *previous* point, so step 1,000 needs step 999. You can still parallelise at a higher level: start several independent chains, each with its own random seed, and draw all points into the same picture. All chains end on the same shape, the *attractor*, so only the first few points of each chain must be thrown away. "Parallel chains, not a parallel chain."

**28.** "The Barnsley class. It has 24 constructor parameters, `a_1` to `f_4`, and reads them by building the attribute name from a string: `getattr(self, f'a_{index}')`. A typo appears only at run time, and no tool can check it. I'd use a small frozen dataclass `Affine(a, b, c, d, e, f)` and a tuple of four of them, with their probabilities." An *affine transformation* is a linear map plus a shift.

**29.** In this order. (1) **NumPy:** keep all points in one array, do each step for all points that haven't escaped, and drop the escaped ones. In the benchmark it takes 0.012 s in one process, against 0.152 s for the loop and 0.045 s for four processes. (2) **Numba**, which compiles the Python function to machine code, for the same loop without rewriting it. (3) **GPU:** thousands of independent identical calculations is what a graphics card is built for. "I'd measure after each step and stop when it's fast enough."

**30.** Five tests, from cheap to expensive. **Known values:** `c = 0` never escapes; `c = 1` gives 0, 1, 2, 5, … and escapes the radius 2 when `z = 5`. **Property:** the escape step of `(x, y)` equals that of `(x, −y)` for random points. **Reference:** the mirrored picture equals the picture computed in full, for heights 4, 5, 64 and 65; this test finds the even-height error of answer 20. **Edge:** a 4×4 picture, where `n // 25` is 0 and the pool raises `ValueError: Chunksize must be 1+, not 0`. **Golden image:** compare with a saved picture, with a small tolerance.

</details>

---

## C. PyCellsLib (20)

31. Walk me through the cellular automaton framework. *(2 min)*
32. Name the five abstract base classes and each one's responsibility.
33. Why start from the mathematical definition rather than from Conway's Life?
34. Why five classes instead of two or one?
35. Explain simultaneous update. Why is in-place update wrong?
36. Why is that a race condition with no concurrency involved?
37. Why does `flip()` swap roles rather than contents?
38. What's the connection to MVCC?
39. Why are there non-updatable border cells?
40. What two benefits does the ghost-cell border give you?
41. What's the HPC pattern that resembles?
42. Why is a neighbourhood a boolean mask rather than a function?
43. What are cell "attributes" and why did you add them?
44. What did the attributes extension cost you?
45. Which SOLID principles does this embody? Point at specific code.
46. What proves the framework boundary is real?
47. What happens if a user's `Rule` is stateful?
48. How would you parallelise the simulation?
49. What's the biggest performance improvement available?
50. Why might `Protocol` be better than `ABCMeta` here?

<details markdown="1">
<summary><strong>Answers — section C</strong></summary>

**The background in four sentences.** A cellular automaton is a grid of cells. Each cell has a state from a small set, for example dead or alive. In every step, all cells change at the same time, and the new state of a cell depends only on its own state and its neighbours' states. Conway's Game of Life is the famous one: a dead cell with exactly 3 living neighbours is born, a living cell with 2 or 3 survives, all others are dead.

**31.** "It's a library for simulating cellular automata. The user supplies the parts and the library runs them. I started from the mathematical definition, which has four parts: the states of a cell, the space, the neighbourhood and the transition rule. Each part is an abstract class: `CellInformation`, `Topology`, `Neighborhood` and `Rule`. A fifth class, `Automaton`, coordinates them and only calls their interfaces.

The main correctness problem is that all cells change at the same time. If you write into the grid that you're still reading, later cells see new values and you simulate something else. So the space holds two grids, one to read and one to write, and after each step they swap roles.

The second decision is a border of extra cells around the grid. Every real cell then has a complete neighbourhood, and reading the neighbours needs no special case at the edge.

The finished automata are in a separate repository: Wolfram's rules, the Game of Life, Wireworld and a forest-fire model. What I'd change is speed. The update is a Python loop over cells. For Life-like rules, one array operation can count the neighbours of all cells at once."

**32.** The question is a small trap: there are **four** abstract classes and one concrete coordinator.

| Class | Abstract? | Responsibility |
|---|---|---|
| `CellInformation` | yes | What a cell is: possible states, default state, names, number of attributes |
| `Topology` | yes | Where cells live: the two buffers, the border, reading a neighbourhood, writing a cell |
| `Neighborhood` | yes | Which neighbours count: a mask and an offset |
| `Rule` | yes | How a cell changes: the neighbourhood it needs and the transition function |
| `Automaton` | **no** | Runs a step: flip, then for each cell read the neighbours, apply the rule, write the result |

The library also ships ready-made implementations, such as a finite rectangular grid, the Moore and von Neumann neighbourhoods, and rules in B/S notation. *Moore* means the 8 surrounding cells, *von Neumann* the 4 that share a side. *B/S* lists the neighbour counts for birth and survival, so Life is B3/S23.

**33.** "Generalising from one example copies its accidents. Life has two states, two dimensions and eight neighbours, and a design that starts there tends to keep them as hidden assumptions. The definition names what can vary, so it told me where the interfaces belong."

**34.** One class per reason to change. You can swap the neighbourhood without touching the states, or the space without touching the rule. With one class, every new automaton would need its own copy of the loop and the border handling. *The honest limit:* "`Rule` and `Neighborhood` always travel together, because a rule returns its neighbourhood. You could argue for merging them. The reason to keep them apart is that several rules share the same neighbourhood."

**35.** Take the *blinker* in Life: three living cells in a row, which should become three in a column. This is real output for both versions.

```text
start          all at once (right)     in place (wrong)
. . . . .      . . . . .               . . . . .
. . . . .      . . # . .               . . # # .
. # # # .      . . # . .               . # . # .
. . . . .      . . # . .               . . . . .
. . . . .      . . . . .               . . . . .
```

In the in-place version, the cell above the row is born first. The next cells then count this newborn as a neighbour, although it belongs to the next generation. The result mixes two generations.

**36.** A race condition means that the result depends on the order of operations that should be independent. Here one operation writes a value that another still has to read in its old version, which is a *read-write hazard*. Normally the order varies because of threads. Here it is the order of the loop: go through the grid from the bottom and you get a different wrong picture. "Same bug, but deterministic, which makes it easier to see."

**37.** Because swapping roles costs the same for any grid size. The class keeps a list with two arrays and two indexes, `read_buffer` and `write_buffer`, and `flip()` exchanges the indexes. Copying a 1000×1000 grid would move a million values per step. *The trap in this design:* both arrays must be prepared. `set_border_values` writes only into the current write buffer, so after two flips the border is read from the other array, where it is still zero. "I'd write the border into both."

**38.** Both keep the old version readable while the new one is built. In PostgreSQL, an update writes a new version of the row, and readers with an older snapshot continue to see the old one. The difference is important: a database keeps *many* versions, decides per transaction which one is visible, and cleans up later. Double buffering has exactly two versions and switches everybody at once. "Same idea, much simpler rules."

**39.** A cell at the edge has no neighbours on one side. Without a border, the code that reads a neighbourhood needs a special case for every edge and corner. The border cells exist only to be read: they are never updated.

**40.** First, **uniform code**: `apply_mask` takes the same slice for every cell. Second, **configurable edges**: the values you put in the border define what is outside, for example a fixed state. Copying the opposite edge into the border would give a *toroidal* world, where leaving on the right means entering on the left. "The library has the fixed border. The toroidal one is a possible extension, I haven't written it." *Don't say that the loop has no checks at all:* the position iterator still visits border positions and skips them one by one.

**41.** The **halo exchange**, also called ghost cells. When a big grid is split between processes, each process keeps a copy of its neighbours' edge rows. In each step it computes its own part, then all processes exchange the new edges. MPI, the standard library for message passing between processes on a cluster, is the usual tool. Say "I know the pattern from my HPC course" only if that's where you met it: your CV lists HPC with CUDA C, so MPI may be something you read about.

**42.** A mask is an array of True and False, laid over the grid at the cell's position. "It makes the neighbourhood *data*. Moore, von Neumann or an asymmetric shape are different arrays with the same code path. And NumPy can apply it: take the slice, index with the mask, and get the neighbours as an array." In the current library each shape is still a small class that builds its mask. A generic class that accepts any mask would be a few lines.

**43.** Real numbers attached to each cell, next to the discrete state. The definition only allows a finite set of states. "Physical models need quantities such as a density or a temperature. With my background that was the case I wanted to support."

**44.** Every method had to handle two kinds of data and the case "no attributes": `get_cell`, `update_cell`, `apply_mask` and the rule all carry a second value that may be `None`. It also left a bug. When a grid has 0 attributes, the constructor stores an empty list, but the methods check `if self.attributes is not None`. An empty list is not `None`, so the code tries to use its first element and raises `IndexError`. "It's a good example of why I now avoid optional values that travel through every signature. I'd use a separate object for the attributes, with an empty version that does nothing." Run the current version before the interview (H.3).

**45.** SOLID is five design principles; four are visible here.

- **Single responsibility:** states, space, neighbourhood and rule are separate classes.
- **Open/closed:** Wireworld is a new `Rule` subclass in another repository; no library file changed.
- **Interface segregation** (small interfaces): `Neighborhood` has two methods, `Rule` has two. The exception is `Topology` with eleven: "that one is too big."
- **Dependency inversion:** `automaton.py` imports only the abstract classes and receives the objects in its constructor.

The fifth, Liskov substitution, is what the abstract classes ask from their users, not something that they can guarantee.

**46.** "`Cellular-automatons` installs the library as a normal dependency and defines its own rules, Wireworld and forest fire, with only the public interface. If the core needed to know about them, that couldn't work." Evidence, not proof: Python wouldn't stop somebody from adding a wrong import. An import rule in CI would. *Check before you show it:* those programs do `from pycellslib import Automaton`, while the top-level `__init__.py` of the current library is empty. Section H has the test.

**47.** A stateful rule remembers something between calls, so the result depends on the order in which the cells are visited. Then a run can't be repeated exactly, and the grid can't be split between processes. "The interface assumes a pure function and doesn't say so. My own forest-fire rule breaks it in a mild way: it uses NumPy's global random generator. I'd pass a generator with a seed into the rule, so a run can be repeated."

**48.** Split the grid into tiles, one process per tile, with a halo (answer 41). Each step: exchange edges, compute, wait for everybody. The communication grows with the *edge* of a tile and the work with its *area*, so large tiles are efficient. "But first I'd vectorise. One NumPy process may beat many Python processes, as in the fractal renderer."

**49.** Replace the Python loop over cells with one operation on the whole array. For Life:

```python
import numpy as np


def life_step(grid: np.ndarray) -> np.ndarray:
    """One generation of Life. The outermost ring is a fixed dead border."""
    n = np.zeros_like(grid)
    n[1:-1, 1:-1] = (
        grid[:-2, :-2] + grid[:-2, 1:-1] + grid[:-2, 2:]
        + grid[1:-1, :-2] + grid[1:-1, 2:]
        + grid[2:, :-2] + grid[2:, 1:-1] + grid[2:, 2:]
    )
    alive = (n == 3) | ((grid == 1) & (n == 2))
    alive[[0, -1], :] = alive[:, [0, -1]] = False
    return alive.astype(grid.dtype)
```

The eight terms are the grid shifted in the eight directions, so `n` holds the neighbour count of every cell at once. `scipy.signal.convolve2d` does the same with one call. It works for *totalistic* rules, which depend only on a sum. "To put it into the framework, I'd let a rule offer an optional method for the whole grid, and keep the cell-by-cell method as the general case." To get your number, time 20 generations with this function and 20 calls of `next_step()` on the same 200×200 grid.

**50.** With an abstract base class, the user must inherit from my class. With `typing.Protocol`, any class that has the right methods is accepted, and a type checker verifies it: the user's code doesn't need to import mine. The price is *when* you find a mistake. A subclass of an ABC with a missing method fails when you create the object, for everybody. A Protocol error appears only if the user runs a type checker. "For a library whose users write the classes, both are defensible. I'd use Protocol for the small interfaces and keep an ABC where I share code."

</details>

---

## D. Comics Translator (20)

51. Walk me through the comic translator. *(2 min)*
52. Name the five stages and what each produces.
53. Why an ML model for segmentation rather than thresholding?
54. Why is comic lettering hard for OCR? Three reasons.
55. What's the compounding-error problem?
56. How did that change what you optimised?
57. What was your observability solution?
58. What's wrong with how you implemented it?
59. There are two nearly identical methods — what's the bug that crept in?
60. What does `ImageChops.multiply` do and why does it work?
61. When would that compositing trick fail?
62. Your TODO says you wanted swappable OCRs and translators. What pattern is that?
63. Name three concrete payoffs of making the stages into ports.
64. Show me the port interfaces you'd define.
65. What accuracy did you achieve?
66. How would you measure it properly?
67. Why does translating each bubble independently hurt quality?
68. What's the localisation problem with re-rendering, and how would you handle it?
69. How would you scale this to 100,000 pages?
70. How would you test this?

<details markdown="1">
<summary><strong>Answers — section D</strong></summary>

**51.** "You give it a folder of comic pages in English and it writes the same pages with Spanish text. There are five steps. A pre-trained neural network from an open-source project separates the lettering from the drawing and fills the gap where the text was. OpenCV finds the text blocks. Tesseract, an open-source OCR engine, reads each block. A translation service translates it. Then the new text is drawn and put back in the same place.

The hard part wasn't one step, it was that the errors add up. If the first step leaves a piece of a letter, the OCR reads nonsense, and the translator translates the nonsense. The final page looks wrong and doesn't tell you why. So I saved the result of every step in its own folder: with those images side by side, the failing step is visible.

What I'd do differently is in the repository as a TODO that I wrote then: make the OCR, the translator and the segmentation swappable. Today I'd call that ports and adapters. It would let me test the flow without loading TensorFlow, compare two OCR engines, and cache translations."

The segmentation comes from the open-source project SickZil-Machine. Name it early (`projects/03_comics_translator.md` §2.2).

**52.**

| Stage | Module | Produces |
|---|---|---|
| 1. Segment | `segmenter_model.py` (TensorFlow) | The page without text, and an image with only the text |
| 2. Detect | `text_detector.py` (OpenCV) | A list of boxes `(x, y, width, height)` with the cropped image of each |
| 3. OCR | `text_extractor.py` (Tesseract) | A string per box |
| 4. Translate | `translator.py` (Google or DeepL through `deep_translator`) | The translated string |
| 5. Draw and composite | `drawer.py`, `ImageChops.multiply` | The new text on the cleaned page |

**OCR** is optical character recognition: turning a picture of text into characters. **Inpainting** is filling a removed area so that it looks natural.

**53.** *Thresholding* means "every pixel darker than X is text". In a comic, the outlines, hair and shadows are as dark as the letters, so a brightness rule can't separate them. The difference is in the shape and the context, which a trained network can learn. "I do use a threshold, but one step later, when only the text is left. There it works well."

**54.** Three of these: the letters are drawn by hand or in decorative fonts, while OCR engines are mostly trained on printed documents. Everything is in capitals, so the shape of a word carries less information. Lines are short and curved, words are split with hyphens. Text sits on drawing or texture instead of white paper.

**55.** Stages in sequence multiply their success rates. **Assume** 90% for each of five stages: 0.9 × 0.9 × 0.9 × 0.9 × 0.9 = 0.59, so 41 of 100 text blocks have at least one error. "The 90% is an illustration, I never measured the stages." Say this sentence, because the obvious follow-up is "how did you get 90%?"

**56.** "I stopped trying to improve one stage by feeling, and made it possible to see each stage. Improving a stage from 90 to 95% moves the total from 59 to 62%. That's only worth it if you know that it's the weakest one."

**57.** For each page the program saves the cleaned page (`segmented`), the text layer (`text`), every cropped block (`detected`) and every block after drawing (`results`). "Open the four folders side by side: the first image that looks wrong shows the stage that failed. It's logging for images."

**58.** Three things. It's a copy of the whole method with extra `save` calls, so every change must be made twice. The debug version is the one that **always runs**: `translate_comic()` calls `for_test_translate_single_page`, and nothing calls the clean method. And the paths are made with `output_filename.replace("outputs", "segmented")`, so with an output folder whose path doesn't contain the word `outputs`, nothing is replaced: the intermediate pages are written to the path of the result and overwrite each other. "I'd have one method and pass in a debug object: one implementation saves images, the other does nothing. That's dependency injection."

**59.** Careful: there is **no difference in behaviour**. In both methods, the variable `drawed_text` first holds the original crop, and is replaced only if the translated string is long enough. That's a deliberate fallback: if the text looks invalid, the original lettering is drawn back. The debug method saves the variable before the replacement, into `detected`, which is right. The problem is the name: a variable called "drawn text" contains the crop. "The duplication hasn't caused a bug yet. The unclear name shows how it would: the next person would 'fix' one copy."

**60.** It multiplies two images pixel by pixel: `result = a × b / 255`. White is 255, so white × background = background. Black is 0, so black × anything = black. Black text on a white rectangle, multiplied with the cleaned bubble, puts the letters on the bubble and leaves the rest unchanged. "I get the effect of a mask without building one."

**61.** On dark or coloured bubbles. Multiplying can only make pixels darker, so black text on a dark background is invisible and white text is impossible. Then you need *alpha compositing*: an extra channel says how opaque each pixel is, and the result is a weighted mix of text and background.

**62.** **Strategy** for one stage: several implementations with the same interface, chosen from outside. **Ports and adapters** for the whole program: the pipeline defines the interfaces that it needs, and Tesseract or DeepL are adapters behind them. "The translator is halfway there. The function already accepts `google` or `deepl`, but as a string with an `if`, and the pipeline never passes it."

**63.** (1) **Tests without the heavy parts.** Importing the pipeline loads two TensorFlow models today. With a port, a fake OCR returns "HELLO" and the flow is tested in milliseconds. (2) **Comparison.** Running two OCR engines on the same pages becomes a configuration change. (3) **Extra behaviour without touching the pipeline.** A caching translator that wraps the real one avoids translating the same phrase twice.

**64.** Four small protocols and a pipeline that only knows them:

```python
from collections.abc import Sequence
from dataclasses import dataclass
from typing import Protocol

from PIL.Image import Image


@dataclass(frozen=True)
class TextRegion:
    x: int
    y: int
    image: Image


class Segmenter(Protocol):
    def segment(self, page: Image) -> tuple[Image, Image]: ...   # background, text layer


class TextDetector(Protocol):
    def detect(self, text_layer: Image) -> Sequence[TextRegion]: ...


class OcrEngine(Protocol):
    def read(self, region: Image) -> str: ...


class Translator(Protocol):
    def translate(self, texts: Sequence[str], source: str, target: str) -> list[str]: ...
```

Point at two choices. `Translator` takes *all* texts of a page, because that fixes answer 67. And no type from TensorFlow, OpenCV or Tesseract appears, so an adapter can be replaced without touching the pipeline.

**65.** "I never measured it. I judged it by looking at pages, which is a real gap." Then go to answer 66 without waiting for the question.

**66.** Label a set of pages by hand: boxes, true text and a reference translation. Then one metric per stage. Detection: *intersection over union*, the shared area of the found and the true box divided by their combined area. OCR: *character error rate*, the edits needed to correct the text divided by its length. Translation: a human score on a sample, because automatic scores are unreliable on short lines. "And I'd test each stage with the *true* input from the stage before. Otherwise I measure the errors of the earlier stage."

**67.** A sentence often continues in the next bubble, and half a sentence is translated badly. The translator also doesn't know who speaks to whom. For Spanish that decides between *tú* and *usted*, and the gender of adjectives. So the same character can change style between two bubbles. "I'd send all texts of a page together, in reading order, and keep a small glossary for names. My notes file from then already lists context, names and onomatopoeia as open problems."

**68.** *Localisation* is adapting a product to another language. Spanish text is usually longer than English, often by 15–30%, and the bubble has a fixed size. The current code draws the string once, at 12 points, from the top-left corner, with no line breaks, so long text is cut off. "The right way: wrap the words to the width of the box, choose the largest font size at which all lines fit, stop at a readable minimum, and report the box for manual work if it still doesn't fit." Offer the algorithm: a binary search over the font size, because if a size fits, all smaller sizes fit too.

**69.** Pages are independent, so put one message per page in a queue and let many workers take them. Make the work idempotent: the output name comes from the page id, so a repeated message only rewrites the same file. Separate the stages by resource: segmentation needs a GPU and should process several pages per call, OCR needs CPU cores, translation waits for a network. Batch and cache the translations, and respect the provider's rate limit. Failed pages go to a separate queue instead of stopping the run. "Today one exception in the middle of the folder ends everything."

Add an estimate: if one page takes 5 seconds, 100,000 pages take 500,000 seconds, almost 6 days on one worker, or about 7 hours on 20. "The 5 seconds is a guess that I'd measure first."

**70.** With ports: the flow with fakes, in milliseconds. For example, "text of three characters or fewer keeps the original lettering" is one test. Then each adapter alone, with a few small labelled images. Then two or three complete pages compared with approved results, with a tolerance for small pixel differences. Models and paid services run in a separate, slower test job.

</details>

---

## E. AlgebraicObject and the interpreter (15)

71. Tell me about the algebraic structures project. *(90 s)*
72. Why is Semigroup→Monoid→Group a *correct* use of inheritance?
73. How does that differ from the Square/Rectangle problem?
74. Give three methods where the subclass has a cheaper implementation.
75. What theorem makes `cancellable` O(1) in a monoid?
76. Why is aggressive caching safe here? What would break it?
77. Give an example of one cached result short-circuiting another.
78. Why validate associativity at construction despite O(n³)?
79. Why is there no `inverses()` method on `Group`?
80. What's the trade-off of validating everything at construction?
81. Tell me about the Turing machine interpreter. *(45 s)*
82. Name the stages of an interpreter pipeline.
83. Recursive descent — why, and what are its limits?
84. Tree-walking vs bytecode VM. Which does CPython use?
85. How does that project connect to your Python work?

<details markdown="1">
<summary><strong>Answers — section E</strong></summary>

**The background in five sentences.** Take a set and an operation `*` on it, given as a table. It's a **semigroup** if the operation is *associative*: `(a*b)*c = a*(b*c)`. It's a **monoid** if there is also an *identity* `e` with `e*a = a*e = a`; strings with concatenation and `""` are a monoid. It's a **group** if every element also has an *inverse*, a partner that gives `e`; the hours on a clock with addition are a group. *Commutative* means that `a*b = b*a` for all pairs.

**71.** "It's a small Python library for finite semigroups, monoids and groups. You give it the elements and the multiplication table, and you can ask questions: is there an identity, which elements have inverses, which pairs commute.

As software, the interesting part is the inheritance. Every monoid is a semigroup and every group is a monoid, by definition, so each subclass adds a guarantee and takes nothing away. The constructors check it: a `Monoid` without an identity can't be created.

The second part is caching. Each property is calculated once and stored, which works because the table doesn't change.

What I'd improve: there's a method that checks associativity, but the constructor doesn't call it. So the class that everything is built on doesn't check its own definition. The project has unit tests, and that's the first case I'd add."

*Say how it started,* in one sentence: "It started from an exercise statement" (`projects/04_algebraic_and_systems.md` §1.4).

**72.** Because the subclass keeps every promise of the base class. The *Liskov substitution principle* says: code that works with the base type must work with the subtype. Everything that is true for all semigroups is true for groups, so a function that expects a `SemiGroup` can receive a `Group` without a surprise. The subclass adds guarantees.

**73.** A mutable `Rectangle` promises that you can set width and height independently. A `Square` must keep them equal, so it breaks that promise: set the width to 5 and the height changes too. The subclass *restricts* what callers may do. `Group` restricts nothing that a caller of `SemiGroup` was allowed to do. What is stricter is the *constructor*, and LSP is about objects that already exist, not about creating them.

**74.** What the mathematics allows:

| Method | General semigroup | In the subclass |
|---|---|---|
| `has_unit()` | Try each candidate against all elements: up to n² steps | `Monoid`: always `True` |
| `has_inverse(x)` | Search all elements: n steps | `Group`: always `True` |
| `cancellable(x)` | Compare all products of `x`: n steps with a set | `Group`: always `True` |

*And the honest part:* "In my code the subclasses don't override these methods yet. The `Monoid` constructor calls `has_unit()`, which stores the identity, so all later calls are O(1) through the cache. The specialised versions are the next step in the exercise statement, and what I'd add."

**75.** In a **finite** monoid, an element is cancellable exactly when it has an inverse. Why: "cancellable on the left" means that `x ↦ a*x` never maps two elements to the same result. In a finite set, such a map must reach every element, including the identity. So some `b` gives `a*b = e`, and `a` has an inverse. The other direction: multiply `a*x = a*y` by the inverse and get `x = y`. Two limits. *Finite* is essential: in the natural numbers with addition everything can be cancelled, but only 0 has an inverse. And the answer is O(1) only once the inverse is in the cache; the first call searches n elements. A test over all 11 monoids with three elements and a fixed identity finds no exception.

**76.** A cached answer stays right as long as its inputs don't change. Here all answers depend on the elements and the table, which are fixed after construction. What would break it: changing the table afterwards. Python doesn't prevent that. `multiplicationTable` is a public attribute, and with the dictionary format the object keeps *the caller's own dictionary*, so the caller can change it from outside and every cached answer becomes silently wrong. "I'd copy the table in the constructor and wrap it in `MappingProxyType`, a read-only view of a dictionary from the standard library."

**77.** `commutators(x)` returns all elements that commute with `x`, normally with a search. If `check_commutativity()` has found that the whole structure is commutative, the answer is the complete set, without a search. The code asks for that first. Another one: `has_inverse` needs the identity, and `unit()` returns it from the cache.

**78.** The full check compares `(a*b)*c` with `a*(b*c)` for all triples: n³ cases, so 1,000 for 10 elements and 1,000,000 for 100. The argument *for* it: without it, the object may not be a semigroup, and every method returns nonsense without an error. Subtraction modulo 3 is an example: a complete, closed table, but `(0−1)−1 = 1` while `0−(1−1) = 0`. "My constructor checks that the table is complete and closed, but **not** associativity. The method exists and nobody calls it. I'd call it by default." The fix is one call in the constructor plus correct test data: 12 of the 17 existing tests use tables that aren't associative, so they fail once the check is active (`projects/04_algebraic_and_systems.md` §4.4).

**79.** An element of a group has exactly one inverse. If `b` and `c` are both inverses of `a`, then `b = b*e = b*(a*c) = (b*a)*c = e*c = c`. A method with a plural name would suggest that there can be several. `right_inverses()` makes sense, because one-sided inverses don't have to be unique in general (only in infinite monoids, though: in a finite one a right inverse is also a left inverse, so there is at most one). "The API shows the mathematics."

**80.** You pay once, at creation, and every later method can trust the object. The price: creation is slow for large inputs, and it blocks the cases where the caller already knows that the data is valid. The usual compromise is a safe constructor by default and a second, clearly named way for trusted data: `SemiGroup.from_trusted_table(...)`. The same question appears in payments: validate a message once at the border of the system, convert it into a type that can't be invalid, and don't check it again inside.

**81.** "It's an interpreter in C++ for a small language that describes Turing machines. A Turing machine is a table of rules plus a tape: in state A, reading symbol 1, write 0, move right, go to state B. So the core of the runtime is a transition table with the key (state, symbol), and a position on the tape. Around it are the usual parts: a lexer, a parser that builds a tree, and an evaluator. What it gave me is that language runtimes stopped being magic."

Check the details in your own source before you use them, because it isn't public. The follow-up "how did you store an infinite tape?" is certain: ____ (a `std::deque` that grows on both sides, or a map from position to symbol, are the two usual answers).

**82.** Source text → **lexer** (groups characters into tokens: `x`, `=`, `42`) → **parser** (arranges the tokens in a tree, the AST) → optionally **semantic analysis** (are the names defined, do the types fit?) → **evaluator** (runs the tree, or compiles it to bytecode and runs that).

**83.** Recursive descent means one function per grammar rule: `parse_rule()` calls `parse_state()`, and so on. The code looks like the grammar, it's easy to debug, and you can write good error messages. Limits: a rule that begins with itself, such as `expr → expr + term`, would call itself forever, so you rewrite it as a loop (`term`, then any number of `+ term`). And the parser must decide what to do from the next few tokens. For expressions with many priority levels, *precedence climbing* is shorter: one loop with a table of priorities.

**84.** A **tree-walking** interpreter visits the nodes of the AST each time that it runs them. It's easy to write, but each step follows pointers and asks "what kind of node is this?". A **bytecode VM** first translates the tree into a flat list of small instructions and runs them in a loop. That's faster, because reading the next instruction from a list is cheap. CPython uses bytecode and a stack machine: `a + b` pushes `a`, pushes `b`, and one instruction takes both and pushes the sum. Newer versions also specialise instructions while the program runs, and 3.13 and later contain an optional JIT compiler (`foundations/07_python_execution_model.md`).

**85.** "It made CPython's internals recognisable. `counter += 1` is several bytecode instructions: load, add, store. Another thread can run between them, so it isn't atomic. That's obvious once you've written an evaluation loop. And in C++ I had to decide who frees each object. Python decides it for me with reference counts plus a collector for cycles, and I know what that costs."

</details>

---

## F. Small projects (8)

86. What's actually interesting about Snake?
87. What habit does the serialisable board demonstrate?
88. Why does the Cellular-automatons repo matter?
89. What pattern is Lolcat's injectable dictionary?
90. Tell me about AgarIO.
91. What are the two hard problems in an Agar.io clone?
92. Why do all your projects have elaborate CLIs?
93. Why don't any of these have tests?

<details markdown="1">
<summary><strong>Answers — section F</strong></summary>

**86.** "You can load a map from a text file, add walls with the mouse, and save the board with one key. I wanted to design levels without writing an editor. Also, the speed has an acceleration, so the game gets harder gradually." One more point is in the code: the game rules (`Snake`, a subclass of `System`) are separate from the class that draws (`CellGraph`), and the drawing class can show any grid.

**87.** Making state visible and repeatable: save the situation in which something went wrong and look at it later. *Don't call it a full replay.* The file contains the cells only, not the direction of the snake or the random generator. When it's loaded, everything in it, including the old snake, becomes a fixed part of the map. "For a real replay I'd save the snake, the direction, the food and the random seed."

**88.** Because it uses PyCellsLib from outside, as any user would. Two of its automata, Wireworld and the forest fire, define their own rules with the public interface. Alone it's a small collection of demos; as evidence for the library's boundary it's important (answer 46).

**89.** Nearly dependency injection, with a default: the program translates text to "lolspeak" word by word with a dictionary from a JSON file, and you can give it your own file. The benefit is a simple test: a dictionary with three words and one expected sentence. *To be exact:* the path comes from a settings object that the function creates itself. "So it's configurable, not fully injected. Passing the dictionary as an argument would be better."

**90.** "A small pygame prototype of agar.io. You move with the mouse, a camera follows, and you eat food. There are no opponents, the player doesn't grow, and there's no network. I also used it to try a clean project layout: settings from a file, scenes, linting." The README still has the text of the project template, so update it: three sentences are enough.

**91.** First, **collision detection**. Comparing every object with every other needs n²/2 comparisons: 1,000 objects are about 500,000 per frame, 60 times a second. Divide the map into squares and compare only with objects in the same and the neighbouring squares: a *uniform grid*. A *quadtree* does the same with squares that split where it's crowded. My version checks all food against the one player, which is fine for one player. Second, **keeping client and server consistent**. The server must decide who ate whom, but the player can't wait for its answer at each move. So the client predicts its own movement and corrects it when the server's version arrives. "I didn't build either."

**92.** "It forces me to take the configuration out of the code. No number is hidden in the logic, and I can try variations without editing files. In Fractales the options are grouped by topic, and converting the text into a colour happens in the parser, so a wrong value gives a clear error." Not *all* have many options: name Fractales and Snake.

**93.** The question contains a mistake, and you should correct it calmly: "The two libraries have tests: PyCellsLib and the algebra library, with `unittest`. The applications don't: the fractal renderer, the comics translator and the games. I treated them as experiments. At work I don't, and the renderer is where I'd start, because its correct output is known." Don't agree with a wrong premise only to look modest.

</details>

---

## G. Cross-cutting — the ones that actually differentiate (17)

94. How do you approach a performance problem? *(→ Fractales symmetry, then measurement)*
95. Tell me about a bug that was hard to find. *(→ simultaneous update, or the pipeline stage attribution)*
96. How do you decide between abstraction and simplicity? *(→ PyCellsLib five ABCs vs the games' single files)*
97. When is inheritance the right tool? *(→ AlgebraicObject)*
98. When is it the wrong tool? *(→ mixins in Fractales' CLI vs composition elsewhere)*
99. How do you know an abstraction is correct? *(→ the separate repo)*
100. How do you make something debuggable? *(→ comics intermediates, Snake state dumps)*
101. Tell me about a time you chose the wrong approach. *(→ multiprocessing over NumPy)*
102. How do you decide when a project is done?
103. What's your engineering philosophy? *(→ the five themes)*
104. What have you changed your mind about?
105. How has your physics background shaped how you engineer?
106. What do you do when you don't know how to start?
107. How do you balance learning versus shipping?
108. Which of these projects most resembles your professional work? Why?
109. What would you do differently across all of them?
110. If you had a month on any one of these, which and what?

<details markdown="1">
<summary><strong>Answers — section G</strong></summary>

These are opinion questions. Each model answer has the same shape: a rule in one sentence, the project as evidence, and a limit. Change the words until they're yours.

**94.** "First I measure, to know where the time goes. Then I ask if some of the work isn't needed at all. In my fractal renderer the picture is symmetric, so half of the rows can be copied. Only then do I tune. The order matters: the renderer also uses processes, and with the default settings those are slower than the simple loop. You only see that if you keep the simple loop to compare with." For a service, say where you'd measure: request traces, slow-query log, a profiler such as `py-spy`.

**95.** Use a professional bug if you have one you may talk about. From the projects: "In the comics pipeline the final page looked wrong, and the cause could be any of five steps. I stopped reading the code and saved the result of every step. The first bad image showed the stage. What made it hard wasn't the bug, it was that the symptom appeared far away from the cause." A second, newer example is the even-height error in answer 20: the picture looked right for years, and only a comparison with the full calculation showed the shift. Tell it as "I found recently" once you've reproduced it yourself.

**96.** "I add an abstraction when I have two real cases that differ, or when the domain already names the parts. For the automata, the definition gave me the parts, and different automata followed. The Snake game has a much smaller design, because there is one game. The cost of an abstraction is that every reader must learn it, so it needs more than one user." (The hint in the question says five abstract classes. There are four, plus the coordinator.)

**97.** "When the subtype keeps every promise of the base type and adds some of its own. A group is a monoid by definition. Good signs: you can say 'is a' without a 'but', and code that uses the base type never asks which subclass it has."

**98.** "When I only want to reuse code, or when the variants combine. Three kinds of storage and four kinds of output would be twelve subclasses, but only two constructor arguments. So I pass the parts in. The exception that I like is a small mixin without state. In the fractal CLI, one class inherits from two help formatters of `argparse`, one keeps my line breaks and the other shows default values, and its body is `pass`." A *mixin* is a class that adds one ability and isn't used alone.

**99.** "I can't prove it, I can test it with a user that is as different as possible. The automata library has one-dimensional rules, Life, Wireworld and a fire model on the same coordinator. An abstraction is wrong when a new case needs a change inside it. I know one: a hexagonal grid needs a mask that depends on the row, and mine has one mask for all cells."

**100.** "Make the state visible at each step, and make the run repeatable. In the comics pipeline each step saved its image. In a service it's a correlation ID in every log line, the input stored for failed messages, and a clear state per operation. Repeatable means fixed random seeds and versions, and a saved input."

**101.** **This one must be fluent.** "For the fractal renderer I chose multiprocessing. The problem was heavy arithmetic, and I thought in terms of 'use more cores'. It worked in the end, about three times faster on four cores. But the better question was why each step was slow, and the answer is that Python interprets it. NumPy does the same loop in compiled code: in my benchmark it's faster in one process than four Python processes. I don't regret it, because it taught me what processes cost. But I now ask first whether the slow part can leave the interpreter." The benchmark is in section H; run it, then the sentence with "my" is true.

**102.** "Before I start, I write what I want to learn or what it must do. When that's reached, I either stop or define a new goal. For the renderer the goal was to understand parallelism, and I stopped there. At work the goal comes from the user, and 'done' includes tests, monitoring and documentation. My personal projects stop earlier, and I say so."

**103.** Two themes from `projects/06_synthesis_story_bank.md` §3, not five. For a payments company: make invalid states impossible, and you can't debug what you can't see. For a data or research team: find the structure before you optimise, and know what your solution isn't.

**104.** Choose one with a before, an after and a cause. "I used to like clever code. In the fractal renderer, a class forwards every unknown attribute to the image inside it. It saved lines, and now no tool can tell you which methods exist. Today I write the boring methods." Another: "I used to think that a comment such as 'TODO: make this swappable' was enough. It has been there since 2022."

**105.** "Three habits. I look for symmetry and conserved quantities before I calculate, and in payments the conserved quantity is money: the sum of all entries must be zero. I estimate the size of the answer before I trust the computer. And I'm used to saying how sure I am."

**106.** "I make the problem small until I can start. For the automata I wrote down the definition and asked which parts can change. The comics translator is built around one page: a folder is only a loop over it. If the unknown is technical, I run a short, time-boxed experiment with one question. At Bold those investigations, *spikes*, were part of my job." The CV names cross-functional spikes at Bold; have one ready: ____.

**107.** "At work I learn on the way to something that ships: a small experiment with an end date, then a decision. In my own projects learning is the product, so I accept that some stay unfinished. The mistake would be to mix them: to use a new tool in production because I want to learn it."

**108.** "The comics translator, in structure. Several steps, some of them external services, each can fail, and the result must still make sense. That's close to a payment flow or to the integration work at Headcount365. The difference is what an error costs. A bad page is ugly, a duplicate payment is real money. So at work there are idempotency, retries and reconciliation, and this project has none of them."

**109.** "Four things. Tests from the first day for the applications too. The external parts behind interfaces: the OCR, the translator, the display. English for code and documentation, because some of it is in Spanish. And one measured number per project, so that I don't have to say 'it was faster'."

**110.** "The comics translator. Week one: twenty pages with the correct text, and one metric per stage. Week two: ports for the stages, one debug object, tests with fakes. Week three: the stage with the worst number. I expect the text drawing, which has no line breaks, but I'd let the numbers decide. Week four: translate a page as a whole, and a README with before and after." The plan is the answer: measure, make it testable, improve the worst part, show the result.

</details>

---

## Scoring

Write a tally mark per question after each drill. A section with fewer than ten questions needs all of them right to reach 90%.

| Section | ✅ | ⚠️ | ❌ |
|---|---|---|---|
| A. Framing | | | |
| B. Fractales | | | |
| C. PyCellsLib | | | |
| D. Comics | | | |
| E. Algebraic / interpreter | | | |
| F. Small | | | |
| G. Cross-cutting | | | |

**Targets:**

- **Sections B–E: ≥ 90% ✅.** These are *your* projects — hesitation here reads as fabrication, which is worse than not mentioning them. In numbers: 18 of 20 in B, C and D, and 14 of 15 in E.
- **Section G: ≥ 80% ✅** (14 of 17). This is the section that actually differentiates candidates, because it requires routing rather than recall.
- **Question 101 must be ✅.** "Tell me about a time you chose the wrong approach" is where seniority shows, and you have a genuinely good answer: multiprocessing taught you the constraint, NumPy would have been faster, and you can say both without defensiveness.

---

## H. Check your claims against the code

### H.1 Before an interview: do your sentences match the code?

An interviewer who likes your CV will open your GitHub for five minutes. Do the same first. For each project you plan to mention:

1. Open the repository in a private browser window, so that you see what they see. Read the README as a stranger.
2. Take the three sentences you say most often about the project. For each one, find the file and line that proves it. If there is none, **fix the code** or **change the sentence**. Both are good.
3. Check four things that are easy to misremember: what is *validated*, what is *tested*, what was *measured*, and which open-source projects it builds on.
4. Run the program or the tests from a fresh clone (H.3).
5. Write the one defect you would fix next. Naming it yourself is the strongest answer to "what would you change?".

### H.2 Get your own benchmark numbers (30 minutes)

**Goal:** be able to say "I measured" about threads, processes, chunk size and NumPy, with numbers from your machine.

**Setup.** `uv` runs the script in a temporary environment with NumPy. Close heavy programs first.

```bash
mkdir -p ~/bench && cd ~/bench
# save the script below as bench_fractal.py, then:
uv run --with numpy python bench_fractal.py
```

```python
import time
from collections.abc import Callable
from itertools import product
from multiprocessing import Pool
from multiprocessing.pool import ThreadPool

import numpy as np

SIZE = 220          # pixels per side
WORKERS = 4
MAX_ITER = 256


def escape_rate(c: tuple[float, float]) -> float:
    x = y = 0.0
    for i in range(MAX_ITER):
        if x * x + y * y > 4.0:
            return i / MAX_ITER
        x, y = x * x - y * y + c[0], 2 * x * y + c[1]
    return 1.0


def vectorised(points: list[tuple[float, float]]) -> list[float]:
    c = np.array([complex(x, y) for x, y in points])
    z = np.zeros_like(c)
    rate = np.ones(len(points))
    active = np.arange(len(points))            # indexes of points that have not escaped
    for i in range(MAX_ITER):
        escaped = z.real**2 + z.imag**2 > 4.0
        rate[active[escaped]] = i / MAX_ITER
        active, z, c = active[~escaped], z[~escaped], c[~escaped]
        z = z * z + c
    return rate.tolist()


def timed(label: str, work: Callable[[], list[float]]) -> list[float]:
    start = time.perf_counter()
    result = work()
    print(f"{label:<28}{time.perf_counter() - start:7.3f} s")
    return result


def main() -> None:
    step = 4 / SIZE
    points = [(-2 + col * step, 2 - row * step)
              for row, col in product(range(SIZE), range(SIZE))]
    n = len(points)
    expected = timed("plain loop", lambda: [escape_rate(p) for p in points])
    with ThreadPool(WORKERS) as threads:
        got = timed("4 threads, n // 25", lambda: list(threads.imap(escape_rate, points, n // 25)))
        assert got == expected
    with Pool(WORKERS) as pool:
        list(pool.imap(escape_rate, points[:100]))      # start the workers before timing
        for name, size in (("1", 1), ("n // 400", n // 400), ("n // 25", n // 25), ("n // 4", n // 4)):
            got = timed(f"4 processes, {name}", lambda: list(pool.imap(escape_rate, points, size)))
            assert got == expected
    assert np.allclose(timed("NumPy, one process", lambda: vectorised(points)), expected)


if __name__ == "__main__":
    main()
```

**What the script does.** `escape_rate` is the calculation from the project. `imap(function, items, chunksize)` returns results in order. Each `assert` checks that a fast version gives the same result as the plain loop: a wrong result isn't faster. In `vectorised`, the arrays shrink as points escape, so later steps only work on the remaining points. The `if __name__ == "__main__"` line is required, because on macOS each worker process starts by importing the file.

**Real output** from a 4-core Linux machine with Python 3.10. Your numbers will differ; the order should not, except that on a machine with slower messages the first process line is even worse.

```text
plain loop                    0.152 s
4 threads, n // 25            0.154 s
4 processes, 1                5.683 s
4 processes, n // 400         0.053 s
4 processes, n // 25          0.045 s
4 processes, n // 4           0.085 s
NumPy, one process            0.012 s
```

**What to conclude**, line by line:

1. Threads equal the loop: the GIL allows no parallel bytecode.
2. Chunksize 1 is 37 times *slower than the loop*: you measure messages, not mathematics.
3. `n // 25` is 3.4 times faster than the loop on four cores. It isn't 4, because some messages and some imbalance remain.
4. `n // 4` needs almost twice as long as `n // 25`: the expensive middle of the picture sits in two of the four chunks.
5. NumPy in one process beats four Python processes.

**If it doesn't work:** `threads` clearly faster than the loop means that you run the free-threaded build; `python -VV` shows it. A crash with a message about "bootstrapping phase" means that the last two lines are missing. All times near zero means `MAX_ITER` or `SIZE` is too small.

**Write down** the seven numbers, your processor and your Python version in `MY_STORIES.md`, and use them in answers 14 and 16.

### H.3 Run your own repositories before you show them (60 minutes)

```bash
mkdir -p ~/check && cd ~/check
git clone https://github.com/Luispapiernik/PyCellsLib
git clone https://github.com/Luispapiernik/Cellular-automatons
cd PyCellsLib
uv run --no-project --python 3.10 --with "numpy==1.23.5" python -m unittest discover -s tests -t .
```

`git clone` copies a repository. `--no-project` tells `uv` to ignore the project's own configuration, `--python 3.10` picks a Python version that this NumPy supports, and `--with` adds the last NumPy series that still has `np.int`. `unittest discover -s tests -t .` finds and runs all tests in the folder `tests`. If everything passes, the last line says `OK`. Treat any failure as a finding.

Then test the claim that matters most, that the consumer works with the current library:

```bash
uv run --no-project --python 3.10 --with "numpy==1.23.5" python -c "from pycellslib import Automaton"
```

With the empty `__init__.py` this ends in `ImportError: cannot import name 'Automaton'`. The fix is one line in that file (the one directly inside the `pycellslib` folder), which makes the core classes available at the top level:

```python
from pycellslib.core import Automaton, CellInformation, FiniteNGridTopology, Neighborhood, Rule, Topology
```

**The five small commits with the best return**, in this order: the import above; the attributes check in `FiniteNGridTopology` (store `None` when there are 0 attributes) with a test for it; the call to `_check_associativity` with a test for subtraction modulo 3 (this one is larger, because the test tables must change too); `max(1, n // 25)` and the pixel-centre sampling in Fractales with the reference test; longer READMEs for AgarIO and the comics translator, with a credits section where they build on other projects. After each one, update the answer above that mentions the problem: "I found it, and fixed it last week" is better than any prepared critique.
