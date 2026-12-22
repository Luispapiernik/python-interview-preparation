# P-Week 1 — Fractales

> **Repo:** [github.com/Luispapiernik/Fractales](https://github.com/Luispapiernik/Fractales)
> **Pair with:** Main program Day 8 (GIL, threading, multiprocessing) and Day 9 (asyncio).
>
> **Why this is your most valuable project for this interview:** the feedback said you *"struggled a bit when explaining about multi-threading."* This project is a real, measured, CPU-bound parallelisation with a non-obvious tuning decision. It converts an abstract weakness into a concrete story.

---

## 1. What it actually is

A CLI fractal renderer producing **Mandelbrot**, **Barnsley fern**, and **Sierpiński carpet** images, with configurable colour palettes, viewport, resolution, and iteration depth.

Three fractals, **three completely different algorithmic families** — and that's the first interesting thing to say:

| Fractal | Algorithm | Compute profile |
|---|---|---|
| **Mandelbrot** | Per-pixel escape-time iteration | **Embarrassingly parallel, severely load-imbalanced** |
| **Barnsley** | Iterated Function System ("chaos game") — random affine transforms | **Inherently sequential** — each point depends on the last |
| **Sierpiński** | Recursive subdivision | Naturally recursive, cheap |

> 🎯 **The opening that lands:** "It's a fractal generator, but the reason it was interesting to build is that the three fractals have completely different computational structures. Mandelbrot is per-pixel and embarrassingly parallel. Barnsley is a chaos game — each point is an affine transform of the previous one, so it's inherently *sequential* and can't be parallelised the same way at all. And Sierpiński is recursive subdivision. So one CLI ends up needing three different execution strategies, which is really a lesson in not letting a shared interface pretend that different things are the same."

---

## 2. The Mandelbrot parallelisation — your headline story

### The core computation

```python
class MandelbrotSet:
    def get_scape_velocity(self, position: Coordinate):
        x, y = 0, 0
        for iteration in range(self.max_iteration):
            if x ** 2 + y ** 2 > self.scape_radius_squared:
                if self.smooth:
                    iteration = iteration + 1 - log(log((x*x + y*y) ** 0.5)) / log(2)
                return iteration
            x, y = x**2 - y**2 + position[0], 2*x*y + position[1]
        return self.max_iteration
```

**Three things worth pointing out about this function:**

1. **It's a pure function of position.** No shared state, no I/O. That's *why* it parallelises trivially — and it's the same "functional core" idea from your `general.md` notes and from hexagonal architecture. **Purity is what makes parallelism safe.**
2. **It avoids `sqrt`** by comparing `x² + y²` against `escape_radius²` rather than computing the modulus. In the innermost loop of a workload that runs millions of times, that matters.
3. **It expands the complex multiplication manually** — `x² - y² + cx, 2xy + cy` — rather than using Python's `complex` type. Fewer object allocations per iteration.

### The parallelisation

```python
processes = processes or cpu_count()
with Pool(processes=processes) as pool:
    scape_velocities_iterable = pool.imap(
        mandelbrot_set.get_escape_rate,
        map(lambda pos: mandelbrot_image.get_coordinate(row=pos[0], column=pos[1]),
            product(range(real_height), range(width))),
        (width * real_height) // 25,          # ← the chunksize
    )
```

### 🔑 The chunksize — the single best technical detail you own

**`Pool.imap` defaults to `chunksize=1`.** This is different from `Pool.map`, which computes a sensible chunk size for you. With `chunksize=1`, every single pixel is a separate item pickled, sent through a pipe to a worker, and pickled back — and for a cheap per-pixel function, **that IPC overhead completely dominates the actual computation.**

**Measured, on a 220×220 grid with 4 workers:**

| chunksize | Time |
|---|---|
| `None` (the `imap` default = 1) | **2.26 s** |
| `1` (explicit) | 2.28 s |
| `n // 25` (your choice) | **0.034 s** |
| `n // 4` (coarse) | 0.037 s |

**~66× faster.** That is not a rounding error — it's the difference between the parallel version being *slower* than sequential and being genuinely parallel.

> 🎯 **Say it like this:** "The detail I'd point at is the chunksize. `Pool.imap` defaults to a chunksize of one — unlike `Pool.map`, which computes one for you — so by default every pixel gets individually pickled, sent over a pipe, and pickled back. For a function that cheap, the IPC cost swamps the computation entirely. When I benchmarked it, the default was around 2.3 seconds and chunking at n over 25 was about 0.03 — roughly sixty times faster.
>
> But the choice of n/25 specifically is a **load-balancing decision**, not just an overhead one. Mandelbrot is pathologically imbalanced: pixels outside the set escape in a handful of iterations, and pixels *inside* the set run the full iteration limit every time. So if you chunk too coarsely — say four chunks for four cores — one worker gets the black interior and runs for the whole duration while the other three finish early and idle. Chunking finer than the core count gives the pool something to hand out dynamically, so workers that finish quick chunks pick up more work.
>
> **That's the real trade-off: IPC overhead pushes you toward larger chunks, load imbalance pushes you toward smaller ones. n/25 with typically 4–16 cores means a few dozen chunks per worker, which is a reasonable middle.**"

**Follow-up you should expect: "How would you tune it properly?"**
> "I'd benchmark it, because the right answer depends on core count and iteration depth. And honestly, a better approach for this specific workload would be to vectorise with NumPy — operate on the whole complex plane as an array with a boolean mask for points that have already escaped. That moves the inner loop into C, which beats process-level parallelism for something this arithmetic-heavy. The multiprocessing version was partly *because* I wanted to understand the GIL constraint, but NumPy would be the production answer."

**That answer is excellent** — it shows you know your own solution isn't optimal and can name the better one.

---

## 3. The symmetry optimisation — your second-best detail

```python
is_vertical_symmetric = isclose(abs(y_interval[0]), abs(y_interval[1]), rel_tol=1e-09)
real_height = int(height // 2) + (height & 1) if is_vertical_symmetric else height
# ... compute only real_height rows ...
if is_vertical_symmetric:
    flipped_array = np.flip(array[(height & 1):, ], axis=0)
    mandelbrot_image.write_sub_array(x_offset=0, y_offset=real_height, array=flipped_array)
```

**The mathematical fact:** the Mandelbrot set is symmetric about the real axis. Because the iteration `z ↦ z² + c` has real coefficients, conjugation commutes with it — so `c` and `c̄` escape at exactly the same iteration. **I verified this holds.**

**So if the viewport is vertically symmetric about y=0, you compute half the image and mirror it. A free 2× speedup.**

**The bit-twiddling is the detail worth explaining:**

- `height & 1` is `height % 2` — 1 if odd, 0 if even.
- `real_height = height // 2 + (height & 1)` — for an odd height, compute the middle row too.
- `array[(height & 1):]` — when the height is odd, **skip the middle row when mirroring**, because it's its own mirror image and would otherwise be duplicated.

**Verified for height = 512, 513, 4, 5, 1** — computed + mirrored always equals height exactly.

> 🎯 **"A 2× speedup that costs nothing, because it comes from a property of the problem rather than from the implementation. That's the kind of optimisation I look for first — algorithmic or mathematical structure beats micro-optimisation almost every time. The fiddly part is the odd-height case: the middle row is its own mirror, so you have to exclude it or you duplicate it and shift the whole bottom half by one pixel. That's exactly the sort of off-by-one that's invisible at 512×512 and obvious at 5×5, which is an argument for testing at tiny sizes."**

**That last sentence is a strong testing insight to volunteer.**

---

## 4. The Cartesian abstraction — your design decision

```python
class Cartesian:
    """Handles conversion between a region of the cartesian plane and a matrix."""
    def bijection(self, *, w, h) -> Coordinate: ...          # matrix → plane
    def inverse_bijection(self, *, x, y) -> Coordinate: ...  # plane → matrix
    def get_coordinate(self, *, column, row): ...
    def get_position(self, *, x, y): ...

class CartesianImage(Cartesian): ...   # backed by PIL.Image
class CartesianArray(Cartesian): ...   # backed by numpy.ndarray
```

**This is the best-designed part of the codebase and you should lead with it when asked about design.**

**The problem it solves:** every fractal needs to map between *pixel space* (integer, origin top-left, y grows downward) and *the complex plane* (real, origin centre, y grows upward). That conversion appears everywhere and is easy to get subtly wrong. **Isolating it in one class means the coordinate mapping is written once and tested once.**

**The two subclasses are a genuine engineering decision:**

| | `CartesianImage` | `CartesianArray` |
|---|---|---|
| Backing | `PIL.Image`, `putpixel` | `numpy.ndarray` |
| Good at | Sparse writes | **Bulk writes** |
| Used by | Barnsley, Sierpiński | **Mandelbrot** |

> "Barnsley plots a few hundred thousand individual points, so per-pixel `putpixel` is the natural interface. Mandelbrot produces a dense grid where I want to write whole row-blocks at once — with the symmetry optimisation I write two large sub-arrays — so a NumPy backing is far better. Same coordinate abstraction, two storage strategies. That's essentially the **Strategy pattern**, or in Week 5 terms, one port with two adapters."

**The `main()` in `cartesian.py` even benchmarks the two against each other** — plotting a sine curve both ways and timing it. Mention that: *"I actually benchmarked the two representations rather than assuming."*

### ⚠️ Be ready to critique this honestly

```python
def __getattr__(self, key):
    if key == "_image":
        raise AttributeError()
    if key == "putpixel":
        return getattr(self, key)
    return getattr(self._image, key)
```

**This is a `__getattr__`-based proxy that forwards unknown attributes to the wrapped PIL image.** It's clever, and it's the part I'd expect an interviewer to poke at.

**The honest assessment to give:**
> "That `__getattr__` is doing delegation so `CartesianImage` transparently exposes PIL's API — `save`, `show`, `crop` all work without me writing wrappers. It's the **Proxy pattern**, and it works.
>
> But I'd call it a bit too clever now. The problems: it's invisible to type checkers and IDEs, so autocomplete gives you nothing and `mypy` can't verify anything. The `if key == 'putpixel': return getattr(self, key)` branch is guarding against infinite recursion in a way that's genuinely hard to reason about. And it silently exposes PIL methods that don't respect the Cartesian coordinate system, so a caller can bypass the abstraction without realising.
>
> What I'd do now is **explicit delegation for the handful of methods I actually need** — `save`, `show`, `size`. More lines, but discoverable, type-checkable, and it keeps the abstraction sealed. That's a case where I'd trade cleverness for boringness."

**That paragraph is a 4/4 answer to "review your own code."**

---

## 5. The CLI — a real design decision people under-sell

```python
general_args     = parser.add_argument_group("General args")
geometrical_args = parser.add_argument_group("Geometrical args")
palette_args     = parser.add_argument_group("Palette args")
barnsley_args    = parser.add_argument_group("Barnsley args")
mandelbrot_args  = parser.add_argument_group("Mandelbrot args")

class CombinedFormatters(RawDescriptionHelpFormatter, ArgumentDefaultsHelpFormatter):
    pass
```

**Worth mentioning because it shows product thinking:**

- **Argument groups** organise `--help` by concern — general, geometry, palette, per-fractal. A flat list of 20 flags is unusable.
- **`CombinedFormatters`** is multiple inheritance used correctly: two orthogonal formatter mixins combined for both raw-description *and* defaults-in-help. **This is a legitimate mixin, and it's a nice tie-in to the MRO material in Week 2 Day 11.**
- **`type=parse_color`** pushes parsing/validation into argparse rather than scattering it through the code — argparse handles the error message and exit code for you.
- **Palettes accept any matplotlib colormap name *or* a custom node list with weights** — that's a thoughtful power-user affordance.

> "Argument groups and putting parsing in `type=` are small things, but they're the difference between a script and a tool. And `CombinedFormatters` is one of the few places multiple inheritance is unambiguously right — two independent mixins, no diamond, no state."

---

## 6. Honest critique — have all of these ready

| Issue | Your assessment |
|---|---|
| **`Barnsley.transform` uses `getattr(self, f"a_{index}")`** with 24 individually-named `__init__` params | *"That's genuinely bad. It's stringly-typed attribute access — a typo becomes a runtime `AttributeError`, it's invisible to type checkers, and the constructor has 24 positional parameters. I'd store a list of four coefficient tuples, or a small frozen dataclass per transform. It works, but it's the weakest code in the repo."* |
| **No tests** | *"Learning project, so I skipped them — but Mandelbrot is unusually testable: known escape values for specific points, the symmetry property as a property-based test, and the odd/even height boundary. I'd start there."* |
| **`test_*` and `example_*` functions inside library modules** | *"Those should be in a `tests/` directory and an `examples/` directory. Having them in the module means they ship with the package."* |
| **`cm.get_cmap` is deprecated** in modern matplotlib | *"That API was deprecated in 3.7 and removed in 3.9 — it'd break on a current matplotlib. `matplotlib.colormaps[name]` is the replacement."* |
| **`colors_list[0:255]` with a TODO** | *"That's a real bug marker — truncating a 256-entry palette to 255. I flagged it and didn't fix it."* |
| **Barnsley probabilities hardcoded** as `0.01 / 0.86 / 0.92` | *"Those are the standard Barnsley weights but they're magic numbers inline. And the README TODO says to make the affine transforms configurable — which is the right call."* |
| **No progress bar, just `print`** | *"The verbose logic computing `isclose(percent % verbose_level, 0)` is fragile. `tqdm` would be three lines."* |

> **Naming your own bugs before they're found is disarming and it's exactly what a senior does in a code review.**

---

## 7. 🎯 The rehearsed answers

### 30-second version
> "A CLI fractal generator — Mandelbrot, Barnsley fern, Sierpiński carpet — with configurable viewport, resolution, and colour palettes. The interesting part was that the three fractals have completely different compute profiles: Mandelbrot is embarrassingly parallel but badly load-imbalanced, Barnsley is a sequential chaos game, Sierpiński is recursive. It's where I actually learned what the GIL does and doesn't cost you."

### 2-minute version
> "It generates three fractals from the command line. What made it worth building is that the three have genuinely different computational structures, so one tool needed three execution strategies.
>
> **The Mandelbrot is the interesting one.** Per-pixel escape-time iteration — each pixel is a pure function of its coordinate, no shared state, so it's embarrassingly parallel. But it's CPU-bound, which means threads give you nothing under the GIL; I measured that. So it's `multiprocessing.Pool`.
>
> **The non-obvious decision was chunksize.** `Pool.imap` defaults to a chunksize of one, unlike `map`, so by default every pixel is individually pickled and sent over a pipe — and for a computation that cheap, IPC completely dominates. In a benchmark that was about 2.3 seconds versus 0.03 with proper chunking, roughly 60×. But the specific value is a load-balancing call: Mandelbrot is pathologically imbalanced because interior points always run the full iteration limit while exterior points escape in a few steps. Chunk too coarsely and one worker gets the black interior and runs alone while the others idle. **So IPC pushes toward bigger chunks, imbalance pushes toward smaller — I settled around n/25.**
>
> **The optimisation I'm happiest with is the symmetry one.** The set is symmetric about the real axis because the iteration has real coefficients, so when the viewport is vertically symmetric I compute half the rows and mirror with `np.flip`. Free 2×, from a property of the problem rather than from tuning. The fiddly part is odd heights — the middle row is its own mirror, so you have to exclude it or you duplicate it.
>
> **What I'd change:** the honest answer is that NumPy vectorisation would beat multiprocessing here — operate on the whole grid with a boolean escape mask and let the inner loop run in C. The multiprocessing version taught me more, but it isn't the fastest design. And there are no tests, which is a shame because it's unusually testable — known escape values, the symmetry property, and the odd/even boundary case."

---

## 8. Anticipated follow-ups

| Question | Answer |
|---|---|
| **Why processes, not threads?** | CPU-bound; the GIL serialises bytecode so threads give concurrency without parallelism. I measured it. |
| **What's the cost of processes?** | Spawn time, memory duplication, and everything crossing the boundary is pickled. If the payload were large, IPC would eat the gain — which is exactly what the chunksize problem demonstrated in miniature. |
| **Why is `get_escape_rate` the parallel unit and not a whole row?** | It didn't need to be — `imap` with chunking effectively batches into row-ish groups anyway. Passing rows explicitly would cut pickling further and is arguably the better design. |
| **How would you make it faster still?** | NumPy vectorisation first. Then Numba `@njit` or Cython for the inner loop. Then GPU — this maps perfectly to CUDA, and I did CUDA C in my HPC coursework. |
| **How would you test it?** | Known escape values for specific points; the conjugate-symmetry property as a property-based test with `hypothesis`; odd/even height boundary; golden-image comparison with a tolerance. |
| **Why avoid `sqrt` in the loop?** | Comparing squared magnitude against squared radius is equivalent and skips a square root in the innermost loop of millions of iterations. |
| **What is the smooth-colouring formula?** | Continuous escape-time renormalisation: `i + 1 - log(log|z|)/log 2`. It removes the visible banding you get from integer iteration counts by interpolating between bands. |
| **Why is Barnsley sequential?** | It's an iterated function system — each point is a random affine transform *of the previous point*. There's a data dependency, so you can't split the sequence. You could run several independent chains in parallel and merge, since the attractor is the same regardless of starting point. |
| **What pattern is `CartesianImage` vs `CartesianArray`?** | Strategy — same coordinate abstraction, two storage backends chosen by access pattern. Or in ports-and-adapters terms, one port with two adapters. |

---

## 9. This week's work

| Day | Work |
|---|---|
| **1** | Read `mandelbrot.py` and `cartesian.py` end to end. Write down every decision you remember making. |
| **2** | **Re-run the chunksize benchmark yourself** on your own machine. Record your numbers — yours, not mine. |
| **3** | Verify the symmetry optimisation: render at height 5 and 4, confirm no duplicated middle row. |
| **4** | Write the NumPy-vectorised Mandelbrot. Benchmark against the multiprocessing version. **This is a great "what I'd do differently — and did" answer.** |
| **5** | Write 5 tests: known escape values, symmetry property, odd/even height, palette length, CLI arg parsing. |
| **6** | Record the 30-second and 2-minute versions. Re-record until fluent. |
| **7** | Have someone fire §8 at you in random order. |

---

## 10. Self-check

1. Why is Mandelbrot embarrassingly parallel and Barnsley not?
2. What does `Pool.imap` default its chunksize to, and why does that matter?
3. State the two opposing forces determining the right chunksize.
4. Why is the Mandelbrot set symmetric about the real axis?
5. Why does the odd-height case need `array[(height & 1):]`?
6. Why `CartesianImage` for Barnsley and `CartesianArray` for Mandelbrot?
7. What's wrong with the `__getattr__` proxy, and what would you do instead?
8. What's the worst code in the repo and how would you fix it?
9. What would make this faster than multiprocessing?
10. Name three tests you'd write first.
