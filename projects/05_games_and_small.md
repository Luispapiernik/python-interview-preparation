# P-Week 4b — Games and Smaller Projects

> **Repos:** [Snake](https://github.com/Luispapiernik/Snake) · [AgarIO](https://github.com/Luispapiernik/AgarIO) · [Domino](https://github.com/Luispapiernik/Domino) · [Lolcat-Translator](https://github.com/Luispapiernik/Lolcat-Translator) · [Cellular-automatons](https://github.com/Luispapiernik/Cellular-automatons)
>
> **These are not headline projects and you should not present them as such.** Their job is to be available when the interviewer says "what else?" — and to demonstrate breadth, consistency of practice, and *taste* rather than depth.
>
> **The main skill this file teaches is talking about small projects without over-claiming**, which is a real interview skill in its own right.

The chapter follows the public source as of December 2026. Where it names a defect, the defect comes from reading the code, and the text gives you a way to confirm it before you talk about it.

---

## 1. The rule for small projects

> **Match the claim to the size.**

❌ *"Snake demonstrates my expertise in game architecture and real-time systems."* An interviewer asks one follow-up question, finds the bottom, and then doubts everything else you said.

✅ *"Snake is a small pygame project. What I'd point at is that the board is loaded from a text file and can be saved back, so I could design levels without writing an editor. And the rules don't know how they're drawn."*

**The second version is shorter, honest, and says something real about how you work.** Small projects are strongest when they illustrate a *habit* and not a *capability*.

### 1.1 Three sentences for any small project

1. **What it is**, in one sentence, with its size. "A small terminal version of domino."
2. **One decision**, with its reason. "The computer player only sees the tiles on the table, like a human."
3. **One limit**, before they find it. "It plays a random legal tile, so it isn't a strong opponent."

Then stop. If they want more, they ask.

### 1.2 The five-minute test

Interviewers sometimes open the repository while you speak. So before an interview, do this for each project that you may mention:

- Read the README as a stranger. Does it describe *this* project?
- Run it once. Does it start with today's Python and today's packages?
- Try every option that you want to mention. Does it change anything?
- Look for the sentence that you plan to say, and find the line of code that proves it.

§2 to §6 show what such a test finds in small projects, and how to fix each point. §10 orders the fixes by value.

---

## 2. Snake — the one with a real idea in it

**What it is:** Snake written with *pygame*, a library for windows, drawing and keyboard events. Its command line has many options: board size, cell size, margins, colours, amount of food, velocity and acceleration.

**The structure:** two files. `cellgraph.py` contains `CellGraph`, which draws a grid of numbers and handles events, and `System`, a base class for "something with a grid that changes". `snake.py` contains `Snake(System)` with the rules. So the rules are separate from the drawing, and that is worth saying.

**The things worth mentioning:**

### a) The board can be loaded and saved

```text
--filename map.txt   load a board: one digit per cell, one line per row
                     0 = empty, 1 = snake, 2 = food, 3 = obstacle
click                add or remove an obstacle
key e                save the current board to a text file
key s                save a screenshot
key p or space       pause
```

A small map with a wall in the middle:

```text
00000
00300
00300
00000
```

> 🎯 "You can load a board from a text file, edit it with the mouse and save it again. So I could design levels without writing an editor: the text file is the editor."

**Don't call it a replay.** The file has the cells, and not the direction of the snake, the order of its body, or the state of the random generator. And after loading, everything becomes part of the fixed map. The old snake stays on the board as coloured cells that do nothing, and a new snake starts at a random place.

### b) What a real replay needs

This is the natural follow-up, and a good one, because the same question exists in production: "how do you reproduce a failure?". A game is *deterministic* if the same start and the same inputs always give the same result. The food position is random, but a random generator with a fixed start value, the *seed*, always produces the same sequence. So it's enough to save the seed and the keys:

```python
from __future__ import annotations

import json
from collections import deque
from dataclasses import dataclass, field
from random import Random

SIZE = 6
MOVES = {"U": (-1, 0), "D": (1, 0), "L": (0, -1), "R": (0, 1)}


@dataclass
class Game:
    seed: int
    body: deque[tuple[int, int]] = field(default_factory=lambda: deque([(2, 2)]))
    keys: str = ""

    def __post_init__(self) -> None:
        self._random = Random(self.seed)
        self._place_food()

    def _place_food(self) -> None:
        free = [(r, c) for r in range(SIZE) for c in range(SIZE) if (r, c) not in self.body]
        self.food = self._random.choice(free)

    def step(self, key: str) -> None:
        self.keys += key
        dr, dc = MOVES[key]
        row, col = self.body[0]
        self.body.appendleft(((row + dr) % SIZE, (col + dc) % SIZE))
        if self.body[0] == self.food:
            self._place_food()
        else:
            self.body.pop()

    def recording(self) -> str:
        return json.dumps({"seed": self.seed, "keys": self.keys})


def replay(recording: str) -> Game:
    data = json.loads(recording)
    game = Game(data["seed"])
    for key in data["keys"]:
        game.step(key)
    return game


original = Game(seed=11)
for key in "RRDDLLUURRRDDDLLLL":
    original.step(key)
print(original.recording())
copy = replay(original.recording())
print("length", len(copy.body), "| same state:", (copy.body, copy.food) == (original.body, original.food))
```

Output:

```text
{"seed": 11, "keys": "RRDDLLUURRRDDDLLLL"}
length 3 | same state: True
```

This is a reduced game for study, without walls and collisions. The recording is 18 letters and one number, and it rebuilds the complete state, including the food. The method has a name: store the *inputs* and not the state. Event sourcing uses the same idea for business data: the events are stored, and the state is calculated from them.

> 🎯 **The honest version for the interview:** "The dump shows me the board, which is good for looking at a situation. It isn't a replay. For that I'd store the random seed and the keys, because then the whole game can be repeated."

### c) Velocity and acceleration

`--velocity` is the number of steps per second. `--acceleration` makes the game faster over time. This is the line in the main loop:

```python
clock.tick(self.fps + acceleration * self.age)
```

`clock.tick(n)` waits so that the loop runs at most n times per second. `self.age` counts the passes of the loop. One pass moves the snake by one cell, so *frames per second* and *cells per second* are the same number here.

**Know what this means.** The acceleration is added per *frame* and not per *second*. When the game is faster, there are more frames per second, so it also accelerates faster. The speed doesn't grow in a straight line but exponentially: `v(t) = v₀ · e^(a·t)`. With velocity 10 and acceleration 0.05, the speed is 27 after 20 seconds, and it doubles every 14 seconds (`ln 2 / 0.05`). With a constant acceleration per second it would be 11 after 20 seconds.

Two more consequences: the counter also runs while the game is paused, so a long pause makes the game faster. And keys are read once per frame, so at 10 frames per second an input can wait up to 100 ms.

> 🎯 "Difficulty is a curve and not a list of levels: there's a velocity and an acceleration. I tied both to the frame rate, which was simple. A cleaner design separates them: draw at a constant 60 frames, and move the snake when enough *time* has passed."

The default acceleration is 0, so mention this feature only together with the option.

### d) Two details in the code that you can show

- **The body is a `deque`**, a list that is fast at both ends. A step adds a new head at the front and removes the tail, and both are O(1). With a normal list, `insert(0, ...)` would move all elements. When the snake eats, the tail stays, and that is the whole implementation of growing.
- **The rules can be tested without a window.** `Snake` has no drawing code. You create a small board, set the direction, call `update()` and look at `pos`. The import still needs pygame to be installed, because `System` is in the same file as the drawing class. Moving `System` to its own file would remove that.

### e) The CLI as a design habit

Snake has 16 options with default values, and wrong colour names are refused with a clear message (`choices=`). `Fractales` follows the same idea.

> 🎯 "I put the configuration on the command line and not into the code. No number is hidden in the logic, and I can try variations without editing files."

⚠️ **One option does nothing.** `--output` should set the name of the screenshot. The program reads it and never uses it: the name always comes from the game (`Snake0.png`). Remove the option or connect it before you praise the command line.

### f) The honest critique

> 🎯 "The rules and the drawing are separate, but there are no tests, although that separation makes them easy. Mouse clicks also go to the wrong cell when the two margins are different, because the function that converts pixels to cells swaps them. That's the bug that a first test would find."

You can see it in `getPositionInMatrix`: the x position subtracts `margin_height`, and the y position subtracts `margin_width`. With equal margins, like the 30 and 30 in the README, nobody notices. To confirm: start with `-mw 100 -mh 0 --cell-width 20 --cell-height 20` and click on a cell. The obstacle appears some cells further to the right and above, or not at all.

---

## 3. Cellular-automatons — the one that proves PyCellsLib works

**What it is:** *"A collection of cellular automatons that use the PyCellsLib library."* A *cellular automaton* is a grid of cells that all change at the same time, by a rule that looks only at the neighbours. The best-known one is Conway's Game of Life.

**What's in it:** Wolfram's one-dimensional automata, Game of Life, *Wireworld* (cells behave like wires with moving electrons) and a forest fire. 

**The value of this repository is structural.** A library is easy to design for the one program that you have in mind. The test is a second user. This repository uses PyCellsLib from outside, as any stranger would, and it defines its own rules for Wireworld and the fire with the public interface only.

> 🎯 "This one is short, but it's my best evidence for PyCellsLib. It's a separate repository that uses the library from outside. Two of the automata bring their own rules, and the core didn't need to know about them. **So the abstraction has at least one real user besides itself.**"

**Three limits of this evidence:**

- **It's evidence and not a proof.** The library also ships some ready-made cells, grids and rules, so not everything concrete is outside.
- **Nothing forbids an import from the consumer into the framework.** Python checks nothing when you write an import. The separate repository makes such an import *unlikely*, because the library would have to install its own consumer.
- **An enforced version** is an automatic check in the build: a rule such as "the package `core` must not import `automata`", for example with the tool *import-linter*. A test of an architectural property is called a *fitness function* (`week5_architecture/06_architecture_practices.md` §4).

⚠️ **Fix this before you show it.** The programs start with `from pycellslib import Automaton`. In the current library, the file `__init__.py` of the package, which decides what that import can find, is empty. So this import fails with `ImportError` against the `main` branch. The repair is one line, given in `projects/PROJECT_QA_BANK.md` §H.

**Mention this repository when you discuss PyCellsLib.** Alone it's a small collection of demos. As support for that project it's the strongest point, once the import works.

---

## 4. Lolcat-Translator — small, but two real points

**What it is:** a command-line program that rewrites a text file in "lolspeak", the intentionally wrong English of cat pictures. It replaces word by word, with a dictionary from a JSON file. You can give another dictionary with `--dictionary-filepath`.

One detail is nice: the replacement keeps the capital letters. `hello` → `ohai`, `Hello` → `Ohai`, `HELLO` → `OHAI`.

### a) The dictionary: configurable, but not injected

*Dependency injection* means that a function receives what it needs from outside, instead of getting it itself. This project looks like an example. **Look at the real path of the option before you say that:**

```text
--dictionary-filepath my.json
   │  main.py writes the path into the file settings.env
   ▼
settings.env
   │  Settings(), a pydantic class, reads the file inside tranzlate_file()
   ▼
load_dictionary(path)
```

*Pydantic* is a library that checks and converts data. Its settings class reads values from environment variables and from a file.

So the option travels through a file on disk. That has three effects:

- Each run overwrites `settings.env` in the current folder, and that file is part of the repository.
- Two runs at the same time can take each other's dictionary.
- In pydantic, a real environment variable has priority over the file. If `DICTIONARY_FILEPATH` is set in the shell, the command-line option is silently ignored. Users expect the opposite order: option, then environment, then file, then default.

The injected version is shorter. The function gets the dictionary as an argument and doesn't know about files:

```python
import re
from collections.abc import Mapping


def translate(text: str, dictionary: Mapping[str, str]) -> str:
    def replace(match: re.Match[str]) -> str:
        word = match.group()
        result = dictionary.get(word.lower(), word)
        if word.isupper() and len(word) > 1:
            return result.upper()
        if word[0].isupper():
            return result[0].upper() + result[1:]
        return result

    return re.sub(r"[^\W\d_]+(?:'[^\W\d_]+)*", replace, text)


tiny = {"hello": "ohai", "don't": "dun", "know": "noes", "i": "ai"}
print(translate("Hello, I don't KNOW Zürich.", tiny))
```

Output:

```text
Ohai, Ai dun NOES Zürich.
```

The last three lines are already the test: a dictionary with four words, one sentence, one expected result. No file is needed.

The pattern in `re.sub` also repairs three small limits of the original, which uses `[a-zA-Z]+`:

- `don't` was split into `don` and `t`, so it was never found in the dictionary.
- Words with accents were split too: `canción` became `canci` and `n`.
- `I` counts as "all capitals", so its translation was shouted: `AI` and not `Ai`.

(`[^\W\d_]` means "a letter in any language": not a non-word character, not a digit, not an underscore.)

> 🎯 "It's a small text transformer. The dictionary is configurable, with a default, so it works out of the box. If I touched it again, I'd pass the dictionary into the function as an argument. Today the path goes through a settings file, which makes a simple function hard to test. That's the lesson: **configurable isn't the same as injectable.**"

The answer matches what a reader of `main.py` sees: the file being written.

### b) The TODO shows the right instinct

The README lists two wishes: translate *from* several languages, and translate *from* lolspeak back. Both ask that the language pair and the direction become parameters.

> 🎯 "The TODO is the same generalisation as in the comics translator: something that is fixed should be a parameter. I seem to notice such things reliably. What I've learned since is to ask whether anybody needs it, before I either build it or write it down."

The way back has a real problem that you can mention. If two English words become the same lolspeak word, the translation loses information, and no dictionary can restore it.

---

## 5. AgarIO — be straightforward about this one

The README still has the text of the template from which the repository was created. The code is more than that.

**What it is:** a small pygame prototype of Agar.io, the online game in which you're a circle that eats smaller things. What the code does today:

- a title scene and a game scene;
- you steer with the mouse, and a camera follows, so the map is larger than the screen;
- the map contains food, and it disappears when you touch it;
- all sizes, colours and amounts come from a settings file.

What it doesn't do: the player doesn't grow, there are no opponents, and there is no network.

> 🎯 "AgarIO is a small prototype. You move over a large map, a camera follows, and you can eat food. There are no opponents and no server. I also used it to try my project template: package layout, settings in a file, linting. I started something bigger than I was willing to finish."

**Present it at its real size, and update the README.** Three sentences are enough: what it is, how to start it, what is missing.

### 5.1 The template is a real thing you can show

GitHub shows on the page of Lolcat-Translator that it was "generated from Luispapiernik/python-project". That's a *template repository*: GitHub copies its files into a new repository when you create one. The repositories Domino and Lolcat-Translator have the same set of files:

| File | Purpose |
|---|---|
| `pyproject.toml`, `poetry.lock` | Dependencies, and their exact versions. Poetry is a dependency manager, like `uv` today |
| `.flake8`, `.isort.cfg` | Rules for the style checker, and for the order of imports |
| `.pre-commit-config.yaml` | Checks that run automatically before every commit |
| `settings.env` | Configuration outside the code |

> 🎯 "I have a template repository for my Python projects, so I don't decide the structure again each time. Today I'd replace flake8 and isort with Ruff, one fast tool for both, and Poetry with uv."

### 5.2 The first hard problem: collisions

You may be asked what is difficult in Agar.io as a *problem*. The first answer is collision detection: which circles touch? The direct way compares every circle with every other. That's n·(n−1)/2 pairs: 499,500 for 1,000 circles, 30 or 60 times per second.

Most of these comparisons are useless, because the circles are far apart. So divide the map into squares, a *uniform grid*, and put every circle into its square. If a square is at least as wide as the largest diameter, circles that touch are always in the same or in neighbouring squares:

```python
from collections import defaultdict
from itertools import combinations
from random import Random

Circle = tuple[float, float, float]                     # x, y, radius


def touching(a: Circle, b: Circle) -> bool:
    return (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 <= (a[2] + b[2]) ** 2


def all_pairs(circles: list[Circle]) -> tuple[set[tuple[int, int]], int]:
    pairs = list(combinations(range(len(circles)), 2))
    return {(i, j) for i, j in pairs if touching(circles[i], circles[j])}, len(pairs)


def with_grid(circles: list[Circle], cell: float) -> tuple[set[tuple[int, int]], int]:
    grid: defaultdict[tuple[int, int], list[int]] = defaultdict(list)
    for index, (x, y, _) in enumerate(circles):
        grid[int(x // cell), int(y // cell)].append(index)

    hits: set[tuple[int, int]] = set()
    checks = 0
    for (col, row), members in grid.items():
        nearby = [k for dc in (-1, 0, 1) for dr in (-1, 0, 1) for k in grid.get((col + dc, row + dr), [])]
        for i in members:
            for j in nearby:
                if i < j:
                    checks += 1
                    if touching(circles[i], circles[j]):
                        hits.add((i, j))
    return hits, checks


random = Random(1)
circles = [(random.uniform(0, 2000), random.uniform(0, 2000), 10.0) for _ in range(1000)]
slow, slow_checks = all_pairs(circles)
fast, fast_checks = with_grid(circles, cell=20.0)
print("all pairs:", slow_checks, "checks,", len(slow), "contacts")
print("grid:     ", fast_checks, "checks,", len(fast), "contacts")
print("same contacts:", slow == fast)
```

Output:

```text
all pairs: 499500 checks, 166 contacts
grid:      438 checks, 166 contacts
same contacts: True
```

**Reading it.** `touching` compares squared distances, so it needs no square root. `x // cell` gives the column of the square. For each square, the code collects the circles of the 3 × 3 squares around it and compares only those. `if i < j` counts each pair once. The result is the same, with about a thousand times fewer comparisons.

**When a grid isn't good:** when the sizes are very different. The squares must be as large as the largest circle, and a huge player would make them useless for small food. A *quadtree* adapts: a square with too many objects is split into four smaller ones, and these again if necessary. It's more complex, because objects move and the tree must be updated.

**What your code does:** it compares the one player with every piece of food. That's n comparisons and not n², which is fine for one player. It also compares *rectangles*, not circles: food that touches only the corner of the square around the player is eaten, although it doesn't touch the circle. The corners are about 21% of the square (`1 − π/4`). It's a normal simplification, but you should know that it's there.

### 5.3 The second hard problem: client and server

In an online game the *server* must decide who ate whom. Otherwise a modified client could claim anything. But a message to the server and back takes, for example, 100 ms. If your circle waited for the answer, the game would feel slow. The usual solution has two parts:

```text
time    client                                server
  0 ms  you move right: input #7
        shows the move at once (prediction)
 50 ms                                        receives #7, calculates the true position
100 ms  receives "after #7 you are at x=104"
        own prediction was x=105
        → goes to 104 and applies the later
          inputs #8, #9 again (reconciliation)
```

*Prediction*: the client calculates its own movement without waiting. *Reconciliation*: when the answer comes, the client corrects its position and repeats the inputs that the server hasn't seen yet. That's why every input has a number.

The idea is close to payments: a terminal may accept a small payment offline and correct the result later. One side has the authority, the other side is allowed to guess, and there is a defined way to correct the guess.

**Say clearly: "I didn't get to either of these."** It's much stronger than implying that you did.

---

## 6. Domino — game rules and state

**What it is:** domino for one human against the computer, in the terminal. It uses *curses*, a library that draws text at any position of the terminal and reads single keys. The archive on your website dates it 2019.

Here is what the code shows:

- **Your computer player exists.** It collects its tiles that fit at one of the two ends and plays a random one. If none fits, it passes.
- **You place your tile by hand:** move it, rotate it, flip it, and the program checks whether the position is legal. The code distinguishes 14 ways in which two tiles can touch, because a tile can be vertical or horizontal.
- **It's unfinished.** A comment says that the human always starts "because it's in development". Check in your code how extra tiles are drawn and how the game ends: ____.

> 🎯 "A domino game for the terminal, against a simple computer player that picks a random legal tile. The interesting part was that you place tiles freely on the screen, so the program has to recognise all the ways in which two tiles can touch. I solved that with a long list of cases, and today I'd calculate the position of each half of the tile and compare neighbours."

### 6.1 The rules as a small function

Move generation is less trivial than it looks: a tile fits at either end and in either direction. Without drawing, it's a pure function:

```python
from dataclasses import dataclass


@dataclass(frozen=True)
class Tile:
    left: int
    right: int

    def flipped(self) -> "Tile":
        return Tile(self.right, self.left)


def legal_moves(hand: list[Tile], line: list[Tile]) -> list[tuple[str, Tile]]:
    if not line:
        return [("start", tile) for tile in hand]
    left_end, right_end = line[0].left, line[-1].right
    moves: list[tuple[str, Tile]] = []
    for tile in hand:
        for side in dict.fromkeys((tile, tile.flipped())):      # a double has only one orientation
            if side.right == left_end:
                moves.append(("left", side))
            if side.left == right_end:
                moves.append(("right", side))
    return moves


line = [Tile(2, 3), Tile(3, 6)]
for move in legal_moves([Tile(6, 2), Tile(6, 6), Tile(1, 4)], line):
    print(move)
```

Output:

```text
('left', Tile(left=6, right=2))
('right', Tile(left=6, right=2))
('right', Tile(left=6, right=6))
```

The line shows 2 at the left end and 6 at the right end. The tile 6-2 fits at both ends, so it gives two moves. `dict.fromkeys` removes the duplicate for a double like 6-6, which looks the same in both directions.

### 6.2 Passing is information

Domino is a game with *imperfect information*: you don't see the other hand. But if the opponent passes while the ends are 2 and 6, you know that they have no tile with a 2 or a 6 (if they must play when they can). A better player remembers this, and prefers moves that leave the ends on numbers that the opponent doesn't have. **Your computer player doesn't do it**, so present it as "what I'd add".

### 6.3 ⚠️ A crash to check before you mention this project

In `tokens.py`, a function has a local variable with the same name as another function. Shortened:

```python
def are_close(first: int, second: int) -> bool:
    return abs(first - second) == 1


def get_free_side(first: int, second: int) -> str:
    are_close = are_close(first, second)
    return "left" if are_close else "none"


get_free_side(1, 2)
```

The last line of the output, with Python 3.10:

```text
UnboundLocalError: local variable 'are_close' referenced before assignment
```

Python decides at compile time which names are local: a name that is assigned anywhere in a function is local in the *whole* function. So on the right side of `=`, `are_close` means the local variable, and that has no value yet. The function with the same name is hidden. The full rule is in `foundations/07_python_execution_model.md` §3.

In the game, this code runs when *you* place a tile next to another one. Your first tile has no neighbour, so it works. On your second tile, the game should end with this message. This comes from reading the code. **Check it:**

```bash
git clone https://github.com/Luispapiernik/Domino && cd Domino
uv run --no-project --python 3.10 --with "pydantic[dotenv]<2" python main.py
```

`--with` adds a package for this run only, and `[dotenv]` adds the part that reads `settings.env`. Pydantic must be older than version 2, because version 2 moved `BaseSettings` to a separate package. Use a large terminal window, choose the game in the menu, and place two tiles.

If it crashes, rename the variable (`closeness = are_close(token1, token2)`) in `get_free_side` and in `_are_compatible`. Then you have a true story with a lesson: the linter Ruff has a rule for this kind of error, `F823`, and a test with two tiles finds it in a second.

**The options `-t` and `-m`** (tiles per player, highest number) have no effect. The class `Manager` receives them and ignores them; the values come from `settings.env`. Don't mention them as a feature.

> **If you can't remember the implementation details, say so and move to the modelling question.** *"It's been a while, but the part I found interesting was…"* is a good answer.

---

## 7. The archive

[luispapiernik.com/archive](https://www.luispapiernik.com/archive) lists eleven projects from 2018 to 2022. One of them is paid work: a freelance trading bot for game items (multithreading, REST APIs, MongoDB). **Be ready for a question about it, because it's the only one with a customer.** This program has no details about it, so prepare three sentences yourself: ____.

**Have a one-line framing for the collection as a whole**, because "tell me about your side projects" is often really "why do you build things?"

> 🎯 "There's a pattern: they're simulations, generators and interpreters. The interesting part is to model a system and then make it run well. That's my physics background.
>
> **The habits interest me more than the single projects.** Configuration is outside the code, on the command line or in a settings file. The rules are separate from the drawing in the projects where I got it right, like Snake and PyCellsLib. And I look for structure in the problem before I tune the code: the Mandelbrot set is symmetric, so half of the picture is free.
>
> The two libraries have unit tests, and the applications don't. That's a difference from how I work professionally, and it's the first thing I'd add."

**Three claims that are easy to make and not quite right:**

| Tempting claim | Why not | Say instead |
|---|---|---|
| "State is serialisable, so runs are reproducible" | Only Snake saves something, and only the cells | "In Snake you can load and save the board" |
| "Everything gets a proper CLI" | Fractales, Snake and Lolcat have one. AgarIO has no options, and those of Domino do nothing | "Configuration is outside the code" |
| "What's consistently missing is tests" | PyCellsLib and AlgebraicObject have tests | "The libraries have tests, the applications don't" |

---

## 8. 🎯 The "what else have you built?" answer (45 seconds)

> "Mostly simulations and generators; that's my physics background. Besides the fractal generator and the framework for cellular automata, there are three that I'd point at. A small library for algebraic structures, which began as an exercise and taught me when inheritance is right. A comic translator that connects five computer-vision and language steps, with an open-source model for finding the text. And an interpreter in C++ for a small Turing-machine language, which is why language internals feel concrete to me.
>
> Then there are small games and tools, like Snake or a terminal domino. They aren't special alone, but the habit is the same: configuration outside the code, and structure before optimisation.
>
> The libraries have tests, and the applications don't. That isn't how I work professionally, and it's the first thing I'd add."

The details behind the sentences are in `projects/04_algebraic_and_systems.md` §1 (the exercise) and `projects/03_comics_translator.md` §2.2 (the open-source model).

---

## 9. Anticipated follow-ups

| Question | Answer |
|---|---|
| **Why so many games?** | "They're small problems with quick feedback, so they're good for learning a library. And they make you think about state and update loops, which is useful elsewhere." |
| **What's the hardest thing in Agar.io?** | "Collisions, because comparing all pairs grows with n², so you need a grid or a quadtree. And keeping client and server consistent. I built neither." (§5) |
| **Why do your programs have so many options?** | "It keeps the configuration out of the code, and I can try variations without editing files." Name Fractales and Snake only. |
| **Why no tests?** | "The two libraries have them: PyCellsLib and the algebra library. The applications don't; I treated them as experiments. **The simulations would be the easiest to test**, because the right answer is known: the next generation of a Game of Life pattern, or the escape value of a point." |
| **Which are you proudest of?** | "PyCellsLib, because it's a library that a separate repository really uses." Fix the import first (§3). |
| **Which would you rewrite?** | "The comics translator, with every step behind an interface, so that I can replace and test each one." |
| **Can I run this one?** | Only say yes for projects that you started this week. "Some are from 2019 to 2022 and need old package versions" is an honest answer. |
| **I see that your settings use `BaseSettings` from pydantic. Does it still work?** | "Not with pydantic 2, where it moved to the package `pydantic-settings`. The lock file keeps version 1. I'd migrate it: a new import, and `model_config` instead of the inner `Config` class." |
| **Did you find bugs when you looked at the code again?** | "Yes. ____" Choose one that you confirmed and fixed: the swapped margins in Snake (§2), the hidden function in Domino (§6), the cache in the algebra library. |
| **Do you still build things?** | *(Answer honestly. If yes, name it. If it's been a while, say what has occupied you instead — the payment architecture work at Bold is a good answer.)* |

---

## 10. This week's work (second half)

| Day | Work |
|---|---|
| **6** | Read Snake, Lolcat, Domino and AgarIO again, and do the five-minute test of §1.2 for each. **One paragraph each** with the three sentences of §1.1. Then confirm one defect and fix it. |
| **7** | Write and record the §8 "what else" answer. Then the §7 archive framing. Both under 60 seconds. |

**Which fix gives the most for the time?**

| Fix | Time | Why |
|---|---|---|
| New README for AgarIO | 10 min | It's the first thing that a visitor sees |
| Rename the variable in Domino | 15 min | It lets the game continue after the second tile |
| Import in PyCellsLib (`__init__.py`) | 15 min | Your best evidence doesn't start without it |
| Swap the margins in Snake, and add the first test | 30 min | It becomes a small, true bug story |

**The Snake test.** Save it as `test_snake.py` in the main folder of the repository:

```python
import unittest
from collections import deque

from snake.cellgraph import CellGraph
from snake.snake import Snake


class SnakeTest(unittest.TestCase):
    def test_moves_one_cell_and_wraps_around(self) -> None:
        snake = Snake(5, 5, {}, food=0)
        snake.pos = deque([(2, 4)])
        snake.dir = (0, 1)
        snake.update()
        self.assertEqual(list(snake.pos), [(2, 0)])

    def test_click_hits_the_cell_with_different_margins(self) -> None:
        graph = CellGraph(Snake(5, 5, {}, food=0), margin_width=100, margin_height=0, cellwidth=20, cellheight=20)
        self.assertEqual(graph.getPositionInMatrix((105, 5)), (0, 0))
```

Run it with `uv run --no-project --with pygame python -m unittest test_snake -v`. No window opens, because neither class creates one before `run()`. The first test should pass: a board has no border, and a snake that leaves on the right comes back on the left. The second should fail with `(5, -4)` instead of `(0, 0)`. Then swap the two margins in `getPositionInMatrix`, and it passes. These results are calculated from the source, so check them.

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
9. Why is the board file of Snake not a replay, and what would a replay need?
10. How does a uniform grid reduce the number of collision checks, and how large must a square be?
11. Why does `are_close = are_close(a, b)` fail inside a function?
12. What does the Domino computer player do, and what would a better one use?

<details markdown="1">
<summary><strong>Answers</strong></summary>

**1.** Match the claim to the size. Three sentences: what it is, one decision with its reason, one limit. Use a small project to show a habit and not expertise.

**2.** The board can be loaded from a text file, edited with the mouse and saved. So levels need no editor. The habit is to keep data and configuration outside the code. The second point is the structure: the rules don't know how they are drawn.

**3.** It's the second user of the library. It uses PyCellsLib from outside and adds its own rules, Wireworld and the forest fire, without changes in the core. That's evidence for a good boundary, not a proof. Before you show it, repair the import that fails today.

**4.** It *looks* like dependency injection with a default, and it isn't quite that. The option is written into `settings.env`, and the function reads the file itself. So the dictionary is configurable but not injected. Real injection is `translate(text, dictionary)`, which can be tested with a dictionary of three words.

**5.** A small prototype: mouse movement, a camera, food that you can eat. No opponents, no growing, no server. It was made from your project template, and that's why the README still has the template's text.

**6.** Collision detection for many objects, because comparing all pairs is O(n²): use a grid or a quadtree. And client-server consistency: the client predicts its own movement, and corrects it when the answer of the server arrives. You built neither, and you say so.

**7.** They model a system and then make it run well: simulations, generators, interpreters. The habits are configuration outside the code and looking for structure before optimising.

**8.** Tests in the *applications*. The two libraries, PyCellsLib and AlgebraicObject, have unit tests. "I treated the applications as experiments. At work I don't, and tests are the first thing I'd add." Don't say that nothing has tests, because it isn't true.

**9.** The file has only the cells. The direction, the order of the body and the state of the random generator are missing, and a loaded snake becomes a part of the map. A replay needs the seed of the random generator and the list of keys. With the same seed and the same keys, the game runs the same way again.

**10.** Every object is put into the square that contains its centre. An object is compared only with objects in the same square and the eight neighbours. In the example, 499,500 checks became 438. A square must be at least as wide as the largest possible contact distance, the sum of the two largest radii. Otherwise two touching objects can be two squares apart.

**11.** The assignment makes `are_close` a local name in the whole function. The right side is evaluated first, and at that moment the local variable has no value: `UnboundLocalError`. The function with the same name is hidden. Use another name for the variable.

**12.** It collects the tiles that fit at one of the ends and plays a random one, or passes. A better player would use the information in a pass: whoever passes has neither of the two open numbers. It would then keep those numbers open.

</details>
