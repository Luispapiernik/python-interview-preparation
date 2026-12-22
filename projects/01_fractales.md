# P-Week 1 — Fractales

> **Repo:** [github.com/Luispapiernik/Fractales](https://github.com/Luispapiernik/Fractales)
> **Pair with:** Main program Day 8 (GIL, threading, multiprocessing) and Day 9 (asyncio).
>
> **Why this is your most valuable project for this interview:** threads, processes and the GIL come up in almost every senior Python interview. This project is a real, CPU-bound parallelisation with a non-obvious tuning decision, and you can measure it in half an hour. It turns an abstract topic into a concrete story.

---

## 1. What it actually is

### 1.1 The program

A command-line program that draws one of three fractals into an image file. You choose the fractal, the region of the plane, the image size, the number of iterations and the colours.

A **fractal** is a shape that shows detail at every scale: zoom in and you find structure again, often a smaller copy of the whole. You don't need more theory than that. The interesting question for a software interview is how each picture is *computed*, because the three need different algorithms:

| Fractal | Algorithm | Compute profile |
|---|---|---|
| **Mandelbrot** | One independent calculation per pixel | **Embarrassingly parallel, but the pixels have very unequal cost** |
| **Barnsley fern** | A long chain of random steps ("chaos game") | **Sequential**: each point is computed from the previous one |
| **Sierpiński carpet** | Recursive subdivision of a square | Recursive; the work grows by a factor of 9 per level in this code |

### 1.2 Mandelbrot: one calculation per pixel

A complex number `c = a + bi` is a pair of ordinary numbers, so it is a point in a plane: `a` is the horizontal position (the *real* part) and `b` the vertical one (the *imaginary* part). For each pixel, take the `c` at that position, start with `z = 0` and repeat:

```text
z → z² + c
```

Two things can happen. For some `c` the value of `z` stays small forever: that point belongs to the Mandelbrot set. For others it grows without limit. A computer can't repeat forever, so the program uses two limits:

- the **escape radius**: once the distance of `z` from zero, written `|z|`, is larger than this, the point has *escaped*. Any radius of 2 or more is mathematically safe, because beyond 2 the sequence always continues to grow;
- the **maximum number of iterations**: if the point hasn't escaped by then, the program treats it as inside.

Two points by hand:

```text
c = 1:    0 → 1 → 2 → 5 → 26 → …      escapes quickly
c = −1:   0 → −1 → 0 → −1 → 0 → …     never escapes
```

The number of steps before the escape becomes the colour. This is called the **escape-time algorithm**.

No pixel needs the result of another pixel. A problem that splits into independent pieces with no communication is called **embarrassingly parallel**.

### 1.3 Barnsley: a chain

An **affine transformation** moves a point by a linear formula plus a shift: `x' = a·x + b·y + e` and `y' = c·x + d·y + f`. The fern uses four of them. The program starts at one point, chooses one of the four at random (with fixed probabilities), applies it, draws the new point, and repeats from there. After many thousands of points the fern appears. A set of transformations used this way is an **iterated function system**, and the random procedure is nicknamed the *chaos game*.

**The probabilities, exactly.** The README lists 1%, 85%, 7%, 7%, which are the usual values. The code compares one random number with 0.01, 0.86 and 0.92, so it really uses 1%, 85%, **6%, 8%**. For 7% and 7%, the last limit would be 0.93. The fern looks the same, because the probabilities decide how fast each part fills up, not which shape appears.

Point 1,000 needs point 999. That is a **data dependency**, and it is why you can't give points 1–500 to one core and 501–1,000 to another.

### 1.4 Sierpiński: recursion

Divide a square into 3 × 3 smaller squares, colour the centre one, and repeat inside the smaller squares. The mathematical carpet repeats in the **eight** squares around the centre. The code repeats in all **nine**, including the centre that it has just filled. The picture is not affected, but the extra work grows with every level: 820 calls at level 3 and 66,430 at level 5.

A square of 512 pixels can be divided by 3 only five times before a piece is one or two pixels wide, so more levels add nothing. ⚠️ `-m` defaults to 20 for all three fractals. For the carpet that means about 9²⁰ calls (more than 10¹⁹), so `python main.py --sierpinski` without `-m` never finishes. Always pass `-m 3` to `-m 5` when you demonstrate it.

### 1.5 Why this comparison is worth saying

> 🎯 **The opening that lands:** "It's a fractal generator, but the reason it was interesting to build is that the three fractals have completely different computational structures. Mandelbrot is per pixel and embarrassingly parallel. Barnsley is a chaos game: each point is an affine transform of the previous one, so it's *sequential* and can't be parallelised the same way. And Sierpiński is recursive subdivision. One command-line tool, three execution strategies. The lesson I took is not to let a shared interface pretend that different things are the same."

---

## 2. The Mandelbrot parallelisation — your headline story

### 2.1 The core computation

This is the class in `mandelbrot.py` (folder `fractals`) that does the work for one pixel:

```python
class MandelbrotSet:
    def __init__(self, max_iteration, escape_radius=2, smooth=False):
        self.max_iteration = max_iteration
        self.scape_radius_squared = escape_radius ** 2
        self.smooth = smooth

    def get_scape_velocity(self, position: Coordinate):
        x, y = 0, 0
        for iteration in range(self.max_iteration):
            if x ** 2 + y ** 2 > self.scape_radius_squared:
                if self.smooth:
                    iteration = (
                        iteration + 1 - log(log((x * x + y * y) ** 0.5)) / log(2)
                    )
                return iteration

            x, y = x ** 2 - y ** 2 + position[0], 2 * x * y + position[1]

        return self.max_iteration

    def get_escape_rate(self, position: Coordinate):
        return self.get_scape_velocity(position) / self.max_iteration
```

Reading it step by step:

1. `x` and `y` are the two parts of `z`. Both start at 0.
2. The `if` checks the escape. `|z|` is `sqrt(x² + y²)` by Pythagoras. The code compares `x² + y²` with the *squared* radius, which was computed once in the constructor. Both sides are positive, so the two comparisons always agree, and the square root is not needed.
3. The last line of the loop is `z² + c` written with real numbers. `(x + yi)² = x² − y² + 2xyi`, because `i² = −1`. Adding `c` gives the new `x` and the new `y`. Python evaluates the whole right side before it assigns, so the new `y` still uses the old `x`. Two separate lines would be a bug.
4. If the loop ends without an escape, the function returns the maximum.
5. `get_escape_rate` divides by the limit, so the result is between 0 and 1. The program later multiplies it by 255 to get a grey level or a palette index.
6. The `smooth` branch is explained in §8.

**Why it parallelises safely.** The result depends only on `position` and on settings that don't change. The function writes nothing that others read and does no input or output. A function like this is called **pure**. Purity is the property that matters: two workers can't disturb each other when neither changes anything shared. It is the same idea as the "functional core" in `week5_architecture/03_hexagonal_clean_onion.md` §5.

### 2.2 What you may claim about the arithmetic

It's tempting to say that expanding the multiplication by hand is faster than Python's `complex` type, because it creates fewer objects. A measurement shows the opposite. The setup: 220 × 220 points, limit 256, Python 3.10, plain loop, best of three runs.

| Version of the loop body | Time |
|---|---|
| `x**2 + y**2 > r2`, expanded by hand (the repo) | 0.239 s |
| the same, with `x*x` instead of `x**2`, each square computed once | 0.142 s |
| `complex` numbers, `z.real**2 + z.imag**2 > r2` | 0.181 s |
| `complex` numbers, `abs(z) > 2` | **0.080 s** |

The fastest version is the one with `complex` **and** the square root inside `abs`. The reason is how CPython works. Every arithmetic operator in Python code is at least one bytecode instruction, with type checks and a new object for the result. `z * z + k` is two operators and `abs(z)` is one function call written in C. The expanded version needs about ten operators. In compiled C, avoiding the square root would help. In interpreted Python, the *number of operations written in Python* dominates.

> 🎯 **If they ask why you wrote it by hand:** "It makes the arithmetic visible. It also looks as if it should be faster, because it avoids complex objects and the square root. But when you measure it in CPython, built-in complex numbers win, because one operation in C replaces several bytecodes. It's a good example of an optimisation that would be right in C and is wrong in Python."

### 2.3 Why processes and not threads

The work is **CPU-bound**: it never waits for a disk or a network, it only computes. In the default build of CPython, the **GIL** (global interpreter lock) lets only one thread at a time execute Python bytecode. Four threads therefore take turns, and the total time is that of one thread.

A **process** has its own interpreter, its own memory and its own GIL. Four processes can use four cores. The price is that they share nothing: every argument and every result must be **pickled** (converted to bytes), written to a pipe, read on the other side and rebuilt. This is **IPC**, inter-process communication. The full treatment is in `week2_python/01_gil_threading_multiprocessing.md`.

Since Python 3.14 there is also an officially supported *free-threaded* build without the GIL. In that build threads could help here. It is a separate build and not the default one.

### 2.4 The parallel code

```python
processes = processes or cpu_count()
with Pool(processes=processes) as pool:
    scape_velocities_iterable = pool.imap(
        mandelbrot_set.get_escape_rate,
        map(
            lambda pos: mandelbrot_image.get_coordinate(row=pos[0], column=pos[1]),
            product(range(real_height), range(width)),
        ),
        (width * real_height) // 25,          # the chunk size
    )
```

What each part does:

- `Pool(processes=processes)` starts that many worker processes. `processes or cpu_count()` means "use the number of cores when the user passes 0". The `with` block stops the workers at the end.
- `product(range(real_height), range(width))` produces every pair (row, column). `map(...)` converts each pair into a point in the plane. Both are lazy: no list of all points is built.
- `pool.imap(function, items, chunksize)` sends the items to the workers and gives back the results **in the original order**, one by one, as they become available.
- `(width * real_height) // 25` is the chunk size: how many pixels travel in one message.

### 2.5 The chunk size — the best technical detail in this project

**`Pool.imap` uses `chunksize=1` by default.** `Pool.map` is different: it calculates a size, about four chunks per worker. So with a plain `imap(function, items)`, this happens for every single pixel:

```text
main process                                   worker
pickle (function, point)
write to pipe  ─────────────────────────────►  read, unpickle
                                               compute: a few microseconds
read, unpickle ◄─────────────────────────────  pickle the result, write to pipe
```

The message includes the function too. Here that is a method of a `MandelbrotSet` object, so the object with its settings is pickled again for each message: 159 bytes, against 32 bytes for the point itself (measured with `pickle.dumps`).

**The numbers.** The first column is from the notes of this project (220 × 220 grid, 4 workers). The second is a later run of the script in `projects/PROJECT_QA_BANK.md` §H.2 on another 4-core machine, which adds the comparison that matters most: the plain loop.

| Version | Notes | Second run |
|---|---|---|
| plain loop, no parallelism | not recorded | 0.152 s |
| 4 processes, chunk size 1 (the default) | **2.26 s** | **5.683 s** |
| 4 processes, `n // 25` (the repo) | **0.034 s** | **0.045 s** |
| 4 processes, `n // 4` | 0.037 s | 0.085 s |
| 4 threads, `n // 25` | not recorded | 0.154 s |

Read it like this:

- With the default, four processes are about 37 times **slower than one simple loop** (5.683 / 0.152). You are measuring messages, not mathematics.
- With `n // 25`, they are 3.4 times faster than the loop (0.152 / 0.045).
- The ratio between the two chunk sizes is 66 in the notes and 126 in the second run. It depends on the machine and says how bad the default is, *not* how good the parallel version is. The honest speed-up is the one against the loop.

### 2.6 Why not one big chunk per worker

If messages are expensive, why not send four chunks to four workers? Because the pixels don't cost the same. A point far outside escapes in a few steps. A point inside the set uses the full limit. With a limit of 256 on the grid above, the points inside are 10% of the pixels and **89% of all steps**. They also sit next to each other, in the middle of the picture.

```text
4 chunks of rows, limit 256            share of the work
chunk 1  rows 0–54     mostly outside   ▌
chunk 2  rows 55–109   upper body       ██████████  about half
chunk 3  rows 110–164  lower body       ██████████
chunk 4  rows 165–219  mostly outside   ▌
```

Workers 1 and 4 finish almost at once and wait. This is **load imbalance**. With more and smaller chunks, a worker that finishes early takes the next chunk from the queue, and the expensive ones are spread.

So two forces work against each other: **message cost pushes towards large chunks, imbalance pushes towards small ones.**

### 2.7 What `n // 25` really gives

The chunk size is `n // 25`, so there are about **25 chunks in total**, not per worker. For the default picture: 512 columns × 256 computed rows = 131,072 pixels, 131,072 // 25 = 5,242 pixels per chunk, which makes 25 full chunks and a small rest.

Is 25 a good number? This table comes from a small calculation: count the steps of each pixel, build the chunks, and always give the next chunk to the worker that is free first. The value is the finishing time divided by the ideal one, without message costs. 1.00 is perfect.

| Chunks | 4 workers, limit 256 | 16 workers, limit 256 |
|---|---|---|
| 4 | 1.98 | 7.92 |
| 16 | 1.05 | 3.88 |
| 25 | **1.02** | **2.54** |
| 8 per worker | 1.05 | 1.05 |
| 32 per worker | 1.00 | 1.00 |

With 4 workers, 25 chunks are nearly perfect. With 16 workers they are only one or two per worker, and the run takes 2.5 times the ideal time. The fix is one line: make the number of chunks depend on the number of workers.

```python
def chunk_size(items: int, workers: int, chunks_per_worker: int = 8) -> int:
    """At least 1, because imap rejects 0."""
    return max(1, items // (workers * chunks_per_worker))


print(chunk_size(131_072, 4), chunk_size(131_072, 16), chunk_size(15, 4))
```

```text
4096 1024 1
```

The `max(1, …)` repairs a real defect: with fewer than 25 pixels to compute, `n // 25` is 0 and the program stops with `ValueError: Chunksize must be 1+, not 0`.

⚠️ **One more honest detail.** The command-line default is only 20 iterations. Then an inside pixel costs at most 20 steps and the imbalance is much smaller. The effect becomes important when you raise `-m`.

> 🎯 **Say it like this:** "The detail I'd point at is the chunk size. `Pool.imap` defaults to one, unlike `Pool.map`, which computes one for you. So by default every pixel is pickled, sent over a pipe and pickled back, and for a function that cheap the messages cost far more than the computation. In my benchmark the default pool was many times *slower* than a plain loop. With about 25 chunks it was around three times faster than the loop on four cores.
>
> But it's a **load-balancing decision** too. Points outside the set escape in a few steps, points inside run to the limit. With four chunks for four cores, two workers get the expensive middle and the others wait. **Messages push towards larger chunks, imbalance pushes towards smaller ones.** Twenty-five chunks is about six per worker on four cores, which is good. On sixteen cores it's too few, so today I'd derive it from the number of workers."

Say "in my benchmark" after you have run the script yourself (§9, day 2), and then use your own numbers.

### 2.8 "How would you tune it properly?"

> "I'd measure a few values on the target machine, because the best one depends on the cores and the iteration limit. But I wouldn't stay there. The better design is NumPy: keep all points in one array and update them together, dropping the ones that have escaped. That moves the inner loop into compiled code. In the same benchmark, one NumPy process took 0.012 seconds, against 0.045 for four Python processes. The multiprocessing version was how I learned what the GIL costs. NumPy is what I'd ship."

**That answer is strong** because you know that your own solution isn't the best one, and you can name the better one with a number.

### 2.9 The section in one minute

- Per pixel: repeat `z → z² + c`, count the steps until `|z|` passes the limit. The function is pure, so pixels can be computed anywhere in any order.
- CPU-bound work + GIL = threads don't help. Processes do, but every message is pickled.
- `imap` sends one item per message by default. Slower than no parallelism at all.
- Large chunks: fewer messages. Small chunks: better balance. `n // 25` means 25 chunks in total: good for 4 workers, too few for 16, and an error below 25 pixels.
- The hand-written complex arithmetic is not faster in CPython. NumPy beats everything here.

---

## 3. The symmetry optimisation — your second-best detail

### 3.1 The mathematical fact

The **conjugate** of `c = a + bi` is `c̄ = a − bi`: the same point mirrored across the horizontal axis, which is called the *real axis*.

Conjugation can be done before or after a multiplication or an addition, with the same result. So if a sequence starts at 0 and uses `c`, and another starts at 0 and uses `c̄`, every step of the second is the mirror image of the same step of the first:

```text
c   = 0.1 + 0.5i     z₁ = 0.1 + 0.5i     z₂ = −0.14 + 0.6i     …
c̄   = 0.1 − 0.5i     z₁ = 0.1 − 0.5i     z₂ = −0.14 − 0.6i     …
```

Mirror images have the same distance from 0, so both points escape at the same step and get the same colour. The picture is symmetric about the real axis. If the visible region is centred on that axis, you compute half of the rows and copy the other half: half of the work, no loss.

### 3.2 The code

```python
is_vertical_symmetric = isclose(
    abs(y_interval[0]), abs(y_interval[1]), rel_tol=1e-09, abs_tol=0.0
)
real_height = int(height // 2) + (height & 1) if is_vertical_symmetric else height

# ... compute only real_height rows into `array` ...

if is_vertical_symmetric:
    flipped_array = np.flip(array[(height & 1) :,], axis=0)
    mandelbrot_image.write_sub_array(
        x_offset=0, y_offset=real_height, array=flipped_array
    )
```

1. `isclose(a, b, rel_tol=1e-09)` compares two floats with a small tolerance. The y interval is centred when its two limits have the same absolute value, such as −2 and 2.
2. `height & 1` is a *bitwise and* with 1. It gives the last binary digit: 1 for an odd number, 0 for an even one. It is the same as `height % 2`.
3. `real_height` is the number of rows to compute: half, plus one if the height is odd.
4. `array[(height & 1) :,]` skips the first row when the height is odd.
5. `np.flip(..., axis=0)` reverses the order of the rows. The result is written below the computed half.

### 3.3 ⚠️ What the slice really removes

The obvious explanation is "for an odd height the middle row is its own mirror image, so the code skips it". **For this code that is wrong.** The slice `array[1:]` removes row 0, the **top** row, not the middle one.

To see why the top row is the right one here, look at where each row is sampled. The code takes the *upper edge* of the pixel: `y = y_max − r · Δy / height`. For height 5 and the interval −2 to 2, one row is 0.8 high:

```text
row 0   y =  2.0    its mirror, −2.0, is not in the picture
row 1   y =  1.2    mirror: row 4
row 2   y =  0.4    mirror: row 3
row 3   y = −0.4    copied from row 2
row 4   y = −1.2    copied from row 1
```

Three rows are computed: 0, 1, 2. The two missing rows are the mirrors of 2 and 1, in this order. Drop row 0, reverse the rest, and you have exactly that. **For odd heights the result is correct.**

### 3.4 ⚠️ The even-height bug

Now height 4, where one row is 1.0 high:

```text
row 0   y =  2.0    computed
row 1   y =  1.0    computed
row 2   y =  0.0    gets a copy of row 1 (y = 1.0)   wrong
row 3   y = −1.0    gets a copy of row 0 (y = 2.0)   wrong: should be row 1
```

For an even height the slice removes nothing. But `y = 0` is a row of the picture, and it was never computed. The whole lower half is shifted by one row. The default height, 512, is even.

This comparison calculates each picture completely and compares it with the mirrored version (64 columns, limit 60, same sampling as the repo):

| Height | Rows that differ from the full calculation |
|---|---|
| 4 | 2 |
| 5 | 0 |
| 64 | 32 (the whole lower half) |
| 65 | 0 |

Nobody sees it, because a shift of one row in 512 looks right. A check of the *number* of rows doesn't find it either: computed plus mirrored rows always equals the height. Only a comparison of the *content* finds it.

### 3.5 The fix

Sample the **centre** of each pixel instead of its edge: `y = y_max − (r + 0.5) · Δy / height`. Then the grid itself is symmetric. For height 4 the rows are at 1.5, 0.5, −0.5, −1.5. For an odd height the middle row is at exactly 0, it *is* its own mirror image, and now it is the one to skip: the slice becomes `array[:-1]` for odd heights.

The complete check, which you can run without the repository:

```python
import numpy as np

WIDTH, LIMIT = 64, 60


def steps(cx: float, cy: float) -> int:
    x = y = 0.0
    for i in range(LIMIT):
        if x * x + y * y > 4.0:
            return i
        x, y = x * x - y * y + cx, 2 * x * y + cy
    return LIMIT


def full_image(height: int, offset: float) -> np.ndarray:
    """offset 0.0 samples the pixel edge, 0.5 the pixel centre."""
    return np.array([
        [steps(-2 + (col + offset) * 4 / WIDTH, 2 - (row + offset) * 4 / height)
         for col in range(WIDTH)]
        for row in range(height)
    ])


def mirrored(image: np.ndarray, skip: str) -> np.ndarray:
    """Keep the computed upper rows and rebuild the lower ones by mirroring."""
    height = len(image)
    odd = height & 1
    top = image[: height // 2 + odd]
    source = top[odd:] if skip == "top row" else top[: len(top) - odd]
    return np.vstack([top, np.flip(source, axis=0)])


for offset, skip in ((0.0, "top row"), (0.5, "middle row")):
    for height in (4, 5, 64, 65):
        image = full_image(height, offset)
        wrong = int((mirrored(image, skip) != image).any(axis=1).sum())
        print(f"offset {offset}, skip {skip:<10}  height {height:>2}: {wrong} wrong rows")
```

```text
offset 0.0, skip top row     height  4: 2 wrong rows
offset 0.0, skip top row     height  5: 0 wrong rows
offset 0.0, skip top row     height 64: 32 wrong rows
offset 0.0, skip top row     height 65: 0 wrong rows
offset 0.5, skip middle row  height  4: 0 wrong rows
offset 0.5, skip middle row  height  5: 0 wrong rows
offset 0.5, skip middle row  height 64: 0 wrong rows
offset 0.5, skip middle row  height 65: 0 wrong rows
```

### 3.6 The section in one minute

> 🎯 **"Half the work, and it comes from a property of the problem, not from the implementation. The iteration has only real coefficients, so a point and its mirror image escape at the same step. If the view is centred on the real axis, I compute the upper half and flip it. I look for that kind of optimisation first, because structure in the problem usually beats tuning.**
>
> **It also has an off-by-one that I found later. Pixels are sampled at their upper edge, so for even heights the row at y = 0 is never computed and the lower half is shifted by one row. You can't see it at 512 rows. A test that compares the mirrored picture with a full calculation at height 4 finds it at once. The fix is to sample pixel centres."**

Say "I found later" only after you have run the check and changed your code (§9, day 3). Until then: "Reviewing it again, I see an off-by-one".

---

## 4. The Cartesian abstraction — your design decision

### 4.1 The problem

Pixels and mathematics use different coordinates:

| | Pixel space | The plane |
|---|---|---|
| Numbers | Integers | Real numbers |
| Origin | Top left corner | Anywhere, often the centre |
| Vertical direction | Row numbers grow **downwards** | `y` grows **upwards** |

Every fractal needs the conversion, and it is easy to get slightly wrong, as §3.4 shows. `cartesian.py` (folder `fractals`) puts it in one class:

```python
class Cartesian:
    def get_coordinate(self, *, column, row): ...    # pixel → point in the plane
    def get_position(self, *, x, y): ...             # point in the plane → pixel
    def bijection(self, *, w, h): ...                # the scaling used by get_coordinate
    def inverse_bijection(self, *, x, y): ...        # the scaling used by get_position

class CartesianImage(Cartesian): ...   # stores the picture in a Pillow image
class CartesianArray(Cartesian): ...   # stores the picture in a NumPy array
```

The `*` in the signatures makes the arguments keyword-only. `get_coordinate(3, 5)` is an error, `get_coordinate(row=3, column=5)` is not. For two integers that are easy to swap, that is a good decision to point at.

**One calculation.** For a 512 × 512 picture of the region −2 to 2, take row 128, column 256. `y = 2 − 128 · 4 / 512 = 1.0` and `x = −2 + 256 · 4 / 512 = 0.0`. So this pixel shows the point 0 + 1i.

A *bijection* is a mapping that can be reversed exactly. The docstrings say honestly that this one isn't strict: many points of the plane fall into the same pixel, and `get_position` rounds with `int()`.

### 4.2 Two storage classes

| | `CartesianImage` | `CartesianArray` |
|---|---|---|
| Storage | A Pillow image, one `putpixel` per point | A `numpy.ndarray` |
| Good at | Single points, and passing the picture to Pillow's drawing tools | **Writing whole blocks** with `write_sub_array` |
| Used by | Barnsley (single points), Sierpiński (Pillow draws the rectangles) | **Mandelbrot** (the computed half and the mirrored half) |

> 🎯 "The fern plots single points, so one `putpixel` per point is natural. Mandelbrot produces two complete blocks, the computed half and the mirrored half, so I write them into a NumPy array in two assignments. The coordinate conversion is shared, the storage differs."

**Which pattern is it?** The closest name is **Strategy**: one job, interchangeable implementations. In the words of `week5_architecture/03_hexagonal_clean_onion.md`, one *port* (the interface that the program needs) with two *adapters* (the implementations). Be exact when you use the name: the repository has no abstract interface for the storage. There is a shared base class, and both subclasses happen to have a similar `putpixel`. Each fractal picks its class directly. "It's the idea of Strategy with an implicit interface" is correct.

`cartesian.py` also has a small `main()` that plots the same sine curve with both classes and prints the two times. You can say: *"There's a small timing script in the module that compares the two."* Run it before you say which one is faster (§9, day 1).

### 4.3 ⚠️ The `__getattr__` proxy: be ready to critique it

```python
def __getattr__(self, key: Any) -> Any:
    if key == "_image":
        raise AttributeError()
    if key == "putpixel":
        return getattr(self, key)

    return getattr(self._image, key)
```

**What it does.** Python calls `__getattr__` only when the normal lookup has *failed*. So `image.save("a.png")` works like this: `CartesianImage` has no `save`, Python calls `__getattr__("save")`, and the method returns the `save` of the wrapped Pillow image. An object that stands in front of another and forwards calls to it is a **Proxy**.

**Who needs it.** `main.py` calls `image.save(...)` and `image.show()` on the result. The Sierpiński code also passes the whole object to Pillow's `ImageDraw`, which expects a real image and asks it for several attributes. Without the forwarding, that call would fail.

**The two special cases.**

- `_image` is **necessary**. `copy.copy` and `pickle` create an object without calling `__init__`, and then look for optional methods on it. At that moment `_image` doesn't exist yet, so `self._image` would call `__getattr__("_image")`, which would ask for `self._image` again, without end. A version of the class without this check fails with `RecursionError` in `copy.copy`. With the check it works.
- `putpixel` is **dead code**. The class defines `putpixel`, so the normal lookup always finds it and `__getattr__` is never called for that name.

**What is wrong with the design.**

1. Editors and type checkers can't see the forwarded methods: no completion, no checking.
2. Errors point to the wrong place. The Sierpiński code creates the image without an x and y interval. If you call `get_position` on it, the message is `'Image' object has no attribute 'x_interval'`, although the missing attribute belongs to `CartesianImage`.
3. All Pillow methods are exposed, also those that ignore your coordinate system.

> 🎯 **"The `__getattr__` forwards everything that my class doesn't define to the Pillow image. It's a Proxy, and it saved me from writing wrappers. Today I'd call it too clever: type checkers can't see through it, and errors come from Pillow instead of from my class. I'd write `save` and `show` explicitly, and give `ImageDraw` the real image through a small property. A few more lines, but you can read and check them."**

---

## 5. The CLI — a real design decision people under-sell

CLI means *command-line interface*. The whole program is used through options, for example:

```bash
python main.py --mandelbrot --smooth-bands -pn turbo -im P -i
```

`-pn` chooses the colour palette by name, `-im P` selects a *palette image* (each pixel stores a number that points into a list of up to 256 colours), and `-i` inverts the order.

### 5.1 Argument groups and formatters

```python
general_args     = parser.add_argument_group("General args")
geometrical_args = parser.add_argument_group("Geometrical args")
palette_args     = parser.add_argument_group("Palette args")
barnsley_args    = parser.add_argument_group("Barnsley args")
mandelbrot_args  = parser.add_argument_group("Mandelbrot args")
sierpinski_args  = parser.add_argument_group("Sierpinkski args")

class CombinedFormatters(RawDescriptionHelpFormatter, ArgumentDefaultsHelpFormatter):
    pass
```

- **Argument groups** give `--help` titled sections. There are more than 20 options, and a flat list would be hard to read.
- **`CombinedFormatters`** joins two help formatters of `argparse`. One keeps the line breaks of the description, the other adds "(default: …)" to every option.

⚠️ Don't say that this multiple inheritance has "no diamond". It has one: both parents inherit from `HelpFormatter`.

```text
              HelpFormatter
              /           \
RawDescription…         ArgumentDefaults…
overrides _fill_text    overrides _get_help_string
              \           /
            CombinedFormatters
```

It works because each parent overrides a *different* method. Python looks for a method along the **MRO** (method resolution order), here `CombinedFormatters → RawDescription… → ArgumentDefaults… → HelpFormatter`. Each overridden method is found once and nothing collides. The rules are in `week2_python/04_oop_mro.md`.

### 5.2 Parsing in one place

`type=parse_color` tells `argparse` to call that function on the raw text. The rest of the program receives a finished value. If the function raises `ValueError`, `argparse` prints a usage message and exits with code 2, so there is no error handling in the program.

`parse_color("255 0 0")` returns `(255, 0, 0)`. A word such as `green` stays a string and is translated later. The palette can be a name from matplotlib, a plotting library with many ready-made colour lists, or your own list of colours with weights.

`-h` is also a decision to know about: here it means *height*, not *help*. The parser is created with `conflict_handler="resolve"`, which lets a new option take over an existing short name. Help is only available as `--help`. A reviewer may dislike that, because everybody expects `-h` to be help.

> 🎯 "Argument groups and parsing in `type=` are small things, but they make the difference between a script and a tool. And `CombinedFormatters` is a safe use of multiple inheritance: the two parents override different methods of the same base class."

---

## 6. Honest critique — have all of these ready

Choose three for an interview. The first four are the ones that a reviewer finds by running the program.

| Issue | What to say |
|---|---|
| **Even heights are shifted by one row** (§3.4) | *"The mirrored half is off by one row for even heights, including the default. I'd sample pixel centres and test against a full calculation."* |
| **`-m` has one default, 20, for three meanings** | *"For Mandelbrot it's an iteration limit, for the fern the number of points, for the carpet the recursion depth. Twenty points draw no fern, and depth 20 never finishes. Each fractal needs its own default, which means subcommands."* A *subcommand* is a word such as `commit` in `git commit`, with its own options. |
| **Mandelbrot in RGB mode returns an empty picture** | *"The result is only written if the image has one channel. With `-im RGB` the program computes everything and saves the background colour. It should reject the combination at the start."* |
| **Fewer than 25 pixels to compute raises `ValueError`** (§2.7) | *"The chunk size becomes 0. `max(1, …)` fixes it."* |
| **`Barnsley` has 24 parameters, `a_1` to `f_4`,** and reads them with `getattr(self, f"a_{index}")` | *"The weakest code in the repo. Attribute names built from strings can't be checked by any tool, and a typo appears only at run time. I'd use four small frozen dataclasses."* The code is below. |
| **Named palette colours are cut to whole numbers** | *"`parse_palette_color` applies `int()` to values between 0 and 1, so orange (1.0, 0.65, 0) becomes (1, 0, 0), which is red. Black and red survive, which is why the example in the README looks right."* |
| **Palettes with more than 256 colours use only the first 255** | *"There's a TODO on that line. For `twilight`, which has 510 colours, you get only the first half. It should pick 256 evenly spaced ones."* Palettes with exactly 256 entries are not affected. |
| **`matplotlib.cm.get_cmap`** | *"It was deprecated in matplotlib 3.7 and removed in 3.11. `matplotlib.colormaps[name]` is the replacement. My version range, `^3.5.2`, allows the version that breaks it. The lock file protects me, the range doesn't."* |
| **No test suite** | *"There are a few functions named `test_…` inside the modules, but they only print or save. Mandelbrot is easy to test: known values, the mirror property, small and odd sizes. I'd start there."* |
| **Progress messages** | *"The check `isclose(percent % level, 0, rel_tol=0.1)` compares with zero using a *relative* tolerance. Relative to zero, no tolerance is left, so it needs an exact hit. An absolute tolerance or the `tqdm` package would be right."* |

**The Barnsley repair.** A *frozen dataclass* is a small class whose fields can't be changed after creation:

```python
from dataclasses import dataclass


@dataclass(frozen=True)
class Affine:
    a: float
    b: float
    c: float
    d: float
    e: float
    f: float
    weight: float

    def apply(self, x: float, y: float) -> tuple[float, float]:
        return self.a * x + self.b * y + self.e, self.c * x + self.d * y + self.f


FERN = (
    Affine(0.0, 0.0, 0.0, 0.16, 0.0, 0.0, 0.01),
    Affine(0.85, 0.04, -0.04, 0.85, 0.0, 1.6, 0.85),
    Affine(0.2, -0.26, 0.23, 0.22, 0.0, 1.6, 0.07),
    Affine(-0.15, 0.28, 0.26, 0.24, 0.0, 0.44, 0.07),
)
print(round(sum(t.weight for t in FERN), 10), FERN[1].apply(0.0, 1.0))
```

```text
1.0 (0.04, 2.45)
```

The coefficients are data now. `random.choices(FERN, weights=[t.weight for t in FERN])` replaces the chain of `if` statements, a type checker sees every field, and the README's TODO (configurable transformations) becomes a second tuple.

**What is good, so that the list stays fair:** an MIT licence, a README with the mathematics and examples, a lock file, and `pre-commit` hooks that run formatters and linters. One detail there: the type checker `mypy` is configured with `|| true`, so it reports problems but never blocks a commit.

> **Naming your own bugs before they're found is disarming, and it's what a senior does in a code review.** Name the bug, the reason nobody saw it, and the test that would have found it.

---

## 7. 🎯 The rehearsed answers

Before you say "I measured", run §9 day 2 and replace the numbers with yours.

### 30-second version

> "A command-line fractal generator: Mandelbrot, the Barnsley fern and the Sierpiński carpet, with configurable region, resolution and colours. The interesting part is that the three have completely different compute profiles. Mandelbrot is embarrassingly parallel but the pixels have very unequal cost, the fern is a sequential chain, and the carpet is recursive. It's where I learned in practice what the GIL costs you and what it doesn't."

### 2-minute version

> "It generates three fractals from the command line. What made it worth building is that they need three different ways of computing.
>
> **Mandelbrot is the interesting one.** Each pixel is a pure function of its position, with no shared state, so it's embarrassingly parallel. But it's CPU-bound, so with the GIL, threads give you nothing: in my benchmark four threads took the same time as the plain loop. So it uses a process pool.
>
> **The non-obvious decision was the chunk size.** `Pool.imap` sends one item per message by default, so every pixel is pickled and sent through a pipe alone. For such a cheap function that's many times slower than no parallelism at all. In larger chunks it's about three times faster than the loop on four cores. The other side is load balance: points inside the set always run to the limit, points outside escape in a few steps. With one chunk per worker, some workers get the expensive middle and the others wait. **So messages push towards bigger chunks and imbalance towards smaller ones. I used about 25 chunks, which is right for four cores. For more cores I'd derive it from the number of workers.**
>
> **The optimisation I like most is symmetry.** The set is a mirror image across the real axis, so when the view is centred I compute half the rows and flip them. That halves the work, and it comes from the problem, not from tuning. It also contains an off-by-one for even heights, which you only see if you compare it with the full calculation.
>
> **What I'd change:** NumPy would beat all of this. One process that works on whole arrays was faster than my four worker processes. And I'd add tests, because this is unusually easy to test: known values, the mirror property and very small pictures."

---

## 8. Anticipated follow-ups

| Question | Answer |
|---|---|
| **Why processes, not threads?** | The work is CPU-bound. In the default CPython build the GIL lets one thread run bytecode at a time, so threads take turns on one core. Four threads took 0.154 s against 0.152 s for the loop. Each process has its own GIL. |
| **What's the cost of processes?** | Start-up time, more memory, and everything that crosses the boundary is pickled. The chunk-size problem is that cost in miniature. |
| **Why does it start workers inside a function called from `main()`?** | On macOS and Windows, a worker process starts a new interpreter and imports the program's main file again. Without the `if __name__ == "__main__"` line, that import would start the program, and more workers, again. |
| **Why is one pixel the unit and not a row?** | With chunks, `imap` already sends groups of pixels. A function that takes a whole row number would be better: one small integer travels instead of hundreds of coordinates. |
| **How would you make it faster still?** | NumPy first. Then Numba, which compiles a Python function to machine code, for the same loop. Then a GPU (graphics card), which is built for thousands of identical independent calculations. I used CUDA C, NVIDIA's C dialect for that, in my high-performance computing coursework. |
| **How would you test it?** | Known values: 0 never escapes, 1 escapes at step 3. The mirror property for random points. The mirrored picture against the full calculation for even and odd heights. Tiny pictures. A comparison with a saved picture, with a tolerance. |
| **Why avoid `sqrt` in the loop?** | Comparing squares is equivalent and needs one operation less. In CPython the effect is small compared with the cost of interpreting each operator, and `abs()` on a complex number is faster still (§2.2). |
| **What is the smooth-colouring formula?** | `i + 1 − log(log \|z\|) / log 2`. Whole step numbers give visible colour bands. Near the end `\|z\|` is roughly squared at each step, so its logarithm doubles, and the logarithm of the logarithm grows by a constant. That turns "how far did it jump past the limit" into a fraction of a step. For `c` = 0.30, 0.32 and 0.34 with radius 1000 the steps are 16, 13 and 12, and the smooth values 13.29, 11.16 and 9.79. The constant shift doesn't matter for colours. It works best with a large radius, which is why the command line uses 1000. |
| **Why is Barnsley sequential?** | Each point is a random transformation *of the previous point*. You can run several independent chains with different random seeds and draw them into the same picture, because all of them end on the same shape, the *attractor*. "Parallel chains, not a parallel chain." |
| **What pattern is `CartesianImage` vs `CartesianArray`?** | The idea of Strategy: a shared coordinate conversion and two kinds of storage, chosen by how the fractal writes. There is no formal interface (§4.2). |

---

## 9. This week's work

**Setup for all days.** You need Git and `uv`, the tool that installs Python versions and packages. The versions below are early ones from the ranges that the project allows (`numpy = "^1.23.1"` and so on), close to the time when it was written. If something fails, treat it as a finding and write it down.

```bash
mkdir -p ~/check && cd ~/check
git clone https://github.com/Luispapiernik/Fractales && cd Fractales
uv venv --python 3.10
uv pip install "pillow==9.2.0" "numpy==1.23.5" "matplotlib==3.5.3" pytest
uv run --no-project python main.py --mandelbrot -m 256 -o first.png
```

`uv venv` creates an isolated environment in `.venv`, `uv pip install` puts the packages there, and `--no-project` tells `uv run` to use it without reading the project's own configuration. **Expected:** the program prints its options and creates `first.png`. With a recent Pillow (12.3), every named 256-colour palette failed with `cannot allocate more than 256 colors`, which is why the version is fixed here.

### Day 1: read and predict

1. Read `mandelbrot.py` and `cartesian.py` in the folder `fractals` completely.
2. Write one line for every decision you remember: what you chose and what the alternative was.
3. Run `uv run --no-project python -m fractals.cartesian` and note the two times (first `CartesianImage`, then `CartesianArray`). It also writes `seno1.png` and `seno2.png`.

**Check:** you can explain every line of §2.1 and §3.2 without the text.

### Day 2: your own numbers

Run the benchmark in `projects/PROJECT_QA_BANK.md` §H.2. It has the complete script, the expected order of the results and what to do if they differ. Write your seven numbers next to the table in §2.5. From then on you may say "I measured".

### Day 3: find and fix the symmetry bug

1. Run the script of §3.5 as it is. You need only NumPy.
2. In your repository, make three changes in `mandelbrot.py`. Sample the centre: `row=pos[0] + 0.5, column=pos[1] + 0.5`. Skip the middle row: replace `array[(height & 1) :,]` with `array[: real_height - (height & 1)]`. Protect the chunk size: `max(1, (width * real_height) // 25)`.
3. Commit with a message that names the bug.

**Check:** the tests of day 5 pass. Don't try to check with a picture of height 4 or 5 *before* the change: with a small width it stops with the chunk-size error of §2.7.

### Day 4: the NumPy version

Write a function that returns the escape rate for every pixel of a 512 × 512 picture without a Python loop over pixels. Try it first. Then compare:

<details markdown="1">
<summary><strong>Solution</strong></summary>

```python
import time

import numpy as np


def escape_rates(width: int, height: int, limit: int) -> np.ndarray:
    """Escape step / limit for each pixel centre of the region [-2, 2] x [-2, 2]."""
    xs = -2 + (np.arange(width) + 0.5) * 4 / width
    ys = 2 - (np.arange(height) + 0.5) * 4 / height
    c = (xs[np.newaxis, :] + 1j * ys[:, np.newaxis]).ravel()
    z = np.zeros_like(c)
    rates = np.ones(c.size)
    active = np.arange(c.size)
    for step in range(limit):
        escaped = z.real**2 + z.imag**2 > 4.0
        rates[active[escaped]] = step / limit
        keep = ~escaped
        active, z, c = active[keep], z[keep], c[keep]
        z = z * z + c
    return rates.reshape(height, width)


start = time.perf_counter()
picture = escape_rates(512, 512, 256)
print(f"{time.perf_counter() - start:.2f} s, inside: {(picture == 1.0).mean():.1%}")
print("symmetric:", bool((picture == picture[::-1]).all()))
```

```text
0.04 s, inside: 9.5%
symmetric: True
```

How it works: `xs` and `ys` are the positions of the pixel centres. `np.newaxis` turns them into a row and a column, so the addition produces the whole grid. `ravel` makes it one long list of points. `active` holds the original indexes of the points that are still running. In each step, the escaped points get their result and are removed from the three arrays, so later steps are cheaper. There is still a loop, but over 256 steps instead of 262,144 pixels.

Your time will differ. The number of points inside won't.

</details>

This gives you the best sentence of the week: "What I'd do differently, and did."

### Day 5: the tests

Save this as `tests/test_fractals.py` in your repository:

```python
import random

import numpy as np
import pytest

from fractals import mandelbrot as module
from fractals.mandelbrot import MandelbrotSet, mandelbrot
from main import parse_color, parse_palette_color


@pytest.mark.parametrize("point, steps", [((0, 0), 256), ((-1, 0), 256), ((1, 0), 3)])
def test_known_points(point: tuple[int, int], steps: int) -> None:
    assert MandelbrotSet(256).get_scape_velocity(point) == steps


def test_mirrored_points_escape_together() -> None:
    rng = random.Random(7)
    fractal = MandelbrotSet(100)
    for _ in range(500):
        x, y = rng.uniform(-2, 2), rng.uniform(-2, 2)
        assert fractal.get_scape_velocity((x, y)) == fractal.get_scape_velocity((x, -y))


@pytest.mark.parametrize("height", [4, 5, 64, 65])
def test_mirror_equals_full_calculation(height: int, monkeypatch: pytest.MonkeyPatch) -> None:
    options = {"width": 64, "height": height, "processes": 2, "max_iteration": 60}
    with_mirror = np.asarray(mandelbrot(**options))
    monkeypatch.setattr(module, "isclose", lambda *args, **kwargs: False)
    full = np.asarray(mandelbrot(**options))
    assert (with_mirror == full).all()


def test_tiny_picture() -> None:
    assert mandelbrot(width=4, height=4, processes=2).size == (4, 4)


def test_colours() -> None:
    assert parse_color("255 0 0") == (255, 0, 0)
    assert parse_palette_color("orange") != parse_palette_color("red")
```

Run it with `uv run --no-project python -m pytest -q`. `parametrize` runs a test once for each value in the list. `monkeypatch.setattr` replaces a function during one test: here it makes the program believe that the view isn't centred, so it calculates every row.

**Expected:** 10 tests. On the original code, 4 fail: heights 4 and 64, the tiny picture, and the colours. After day 3, only the colours fail. To repair them, delete the line `color = tuple(map(int, color))` in `parse_palette_color`. These results come from a copy of the relevant functions.

### Day 6: speak

Record the 30-second and the 2-minute version. Listen for three things: a number with its setup, the word "because" after every decision, and one honest weakness. Repeat until you don't need the text.

### Day 7: random questions

Have someone ask the questions of §8 in random order, or put them on cards. An answer is good enough when it starts with the answer and not with the background.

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
11. What is wrong with the mirrored picture for even heights, and how do you fix it?
12. How many chunks does `n // 25` give, and for how many workers is that a good number?
13. Is the hand-written complex arithmetic faster than `complex`?

<details markdown="1">
<summary><strong>Answers</strong></summary>

**1.** Each Mandelbrot pixel depends only on its own position, so pixels can be computed in any order on any core. In Barnsley's fern, each point is computed from the previous one. That data dependency fixes the order. Only several independent chains can run in parallel.

**2.** To 1. Every pixel becomes its own message: pickled, written to a pipe, read, computed, and the result travels back. For a function of a few microseconds the messages cost much more than the work, and the pool is slower than a plain loop. `Pool.map` calculates a chunk size itself.

**3.** Message cost pushes towards large chunks, because there are fewer trips. Load imbalance pushes towards small chunks, because a worker that finishes early needs something left to take.

**4.** The formula `z² + c` has only real coefficients. If you mirror `c`, every `z` in the sequence is mirrored too. Mirror images have the same distance from 0, so both points escape at the same step.

**5.** Because rows are sampled at the upper edge of the pixel. Row 0 is at the upper limit of the region, and its mirror image would be at the lower limit, which is outside the picture. So row 0 has no partner and must be left out. It is the top row, not the middle one.

**6.** The fern draws single points, and `CartesianImage` has one `putpixel` per point. Mandelbrot produces two complete blocks, and `CartesianArray` writes a block in one assignment.

**7.** It forwards every unknown attribute to the Pillow image. Type checkers and editors can't see those methods, errors come from the wrong class, and methods that ignore the coordinate system are exposed. Write `save` and `show` explicitly and give other libraries the real image object.

**8.** The `Barnsley` class: 24 separate parameters, read through attribute names built from strings. Replace them with four frozen dataclass objects in a tuple, each with its probability.

**9.** NumPy: update all points together and remove those that have escaped, so the inner loop runs in compiled code. In the benchmark one NumPy process took 0.012 s and four worker processes 0.045 s. After that, Numba or a GPU.

**10.** Known values (0 never escapes, 1 escapes at step 3). The mirrored picture against the full calculation for heights 4, 5, 64 and 65. A 4 × 4 picture, which finds the chunk size of 0.

**11.** The row at `y = 0` is never computed, and the whole lower half is shifted by one row. Sample the pixel centres. Then the grid is symmetric, and for odd heights the middle row is the one to leave out.

**12.** About 25 in total. With 4 workers that is about 6 per worker, which balances well. With 16 workers it is 1 or 2, and the slowest chunk decides the total time. Derive the size from the number of workers and never let it become 0.

**13.** No. In CPython, a loop with `complex` and `abs()` took 0.080 s against 0.239 s for the hand-written version, because one operation in C replaces several bytecode instructions.

</details>
