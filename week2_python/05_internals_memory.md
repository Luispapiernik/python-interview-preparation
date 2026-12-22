# Day 12 — Interpreter Internals and Memory

> Your interview covered *"Interpreter internals (E.g., CPython)"*. Everything you need to answer at senior level is in this chapter; for the C-level detail (object structs, arenas, pools) the deep dives `python_memory_management.md` and `gc_summary_interview.md` go further.
>
> The goal is two-fold: understand the model well enough to reason about new questions, and compress it into four speakable 60-second answers (§2).

**How to read it.** §2 contains the finished interview answers, and they use terms that §3 explains. On your first pass, read §1, then §3, then §2. On later passes, §2 and the one-minute summaries are enough.

**Versions.** Everything here is about CPython, the standard implementation of Python, written in C. The examples were run on 64-bit CPython 3.10. Where a newer version behaves differently, the text says so.

---

## 1. The object model in five rules

### 1.1 The problem: one merchant's change appears on another

A service builds the settings of each merchant from a default:

```python
DEFAULTS = {"currency": "CHF", "methods": ["card"]}


def settings_for(merchant: str) -> dict:
    settings = DEFAULTS
    settings["merchant"] = merchant
    return settings


coop = settings_for("coop")
sbb = settings_for("sbb")
sbb["methods"].append("twint")

print(coop)
print(coop is sbb)
```

```text
{'currency': 'CHF', 'methods': ['card', 'twint'], 'merchant': 'sbb'}
True
```

Coop now has the name of another merchant and a payment method it never enabled. Nothing was copied: `settings = DEFAULTS` gave the same dictionary a second name, so all "three" dictionaries are one object. To see why, you need to know what an object is and what a variable is.

### 1.2 What an object is in memory

Every value in CPython is an **object**: a block of memory that starts with the same header. In C, that header is the struct `PyObject`, and it has two fields:

```text
              ┌──────────────────────────────┐
 id(x) ─────► │ ob_refcnt   reference count  │  8 bytes   how many references point here
              │ ob_type     pointer to type  │  8 bytes   → int, list, Payment, ...
              ├──────────────────────────────┤
              │ the value itself             │            depends on the type
              └──────────────────────────────┘
```

- **`ob_refcnt`** counts how many references to the object exist. It decides when the object dies (§3.1).
- **`ob_type`** points to the type object, for example `int`. This is how `x + y` finds out at run time which addition to perform: the variable has no type, the object does.

(In the free-threaded build, the one without the global interpreter lock, the header has more fields. `gc_summary_interview.md` shows it.)

You can check the header by its cost. `sys.getsizeof(x)` returns the size of one object in bytes:

```python
import sys

print(sys.getsizeof(1), sys.getsizeof(1.0), sys.getsizeof([]))
```

```text
28 24 56
```

- A `float` is 16 bytes of header plus the 8-byte number: 24.
- An `int` is 16 bytes of header, 8 bytes that hold the length and the sign, and 4 bytes per "digit". Python integers have no maximum size, so they are stored as an array of 30-bit digits. A small one needs one digit: 16 + 8 + 4 = 28.
- An empty `list` is 16 bytes of header, 8 for the length, 8 for a pointer to its array of elements, 8 for the capacity of that array (§3.8), plus 16 bytes in front that the garbage collector uses (§3.2): 56.

So a number that takes 8 bytes in a C or PostgreSQL column takes about 28 bytes in Python, plus 8 bytes for each pointer to it. This is the reason `numpy` arrays and the `array` module exist: they store raw numbers next to each other, without a header for each.

### 1.3 A variable is a name bound to an object

A variable does not contain the object. It is a name that holds a pointer to it. Assignment stores a pointer and never copies the object:

```text
settings = DEFAULTS        settings ──┐
                                      ├──► {"currency": "CHF", "methods": ─┼──► ["card"]
                           DEFAULTS ──┘
```

Two different operations look similar in the source code:

- **Rebinding**, `name = other`, makes the name point somewhere else. No object changes.
- **Mutation**, `obj.append(...)`, `obj[k] = v`, `obj.attr = v`, changes the object itself. Every name that points to it sees the change.

`foundations/07_python_execution_model.md` §2 develops this with more examples, including shallow and deep copies. For our bug, `settings = DEFAULTS.copy()` is not enough: it creates a new outer dictionary, but the inner list is still shared (a *shallow* copy). `copy.deepcopy(DEFAULTS)` copies the list too.

Why `b = b + [1]` and `b += [1]` differ is the same distinction. `b + [1]` builds a new list and rebinds `b`. `+=` on a list calls `list.__iadd__`, which extends the existing object and then binds `b` to that same object, so other names see the change. On an `int` or `str`, `+=` can only create a new object, because these types are immutable.

### 1.4 Argument passing: the parameter is a new name

A call binds each parameter to the object the caller passed. This is named **call by sharing**, or "pass by object reference". The function can change the caller's object, but not the caller's variable:

```python
def add_item(items: list[str], x: str) -> None:
    items.append(x)        # mutation: the caller sees this
    items = [x]            # rebinding: the caller does NOT see this
    print("inside: ", items)


basket = ["tram"]
add_item(basket, "train")
print("outside:", basket)
```

```text
inside:  ['train']
outside: ['tram', 'train']
```

Step by step: the call makes `items` a second name for the basket. `append` changes the shared list. `items = [x]` moves only the local name to a new list, which dies when the function returns. `basket` was never touched, because a function has no access to the caller's names.

A practical consequence for service code: a function that modifies an argument should say so in its name or docstring, or return a new object instead. Hidden mutation is one of the hardest bugs to find in a review.

### 1.5 `is`, `==`, and why some equal objects are the same object

`a is b` compares the two pointers. `a == b` calls `a.__eq__(b)` and compares values. For values, you always want `==`. The reason `is` causes confusion is that it sometimes gives `True` for equal numbers or strings, through three separate optimisations.

**1. The small-integer cache.** Small integers are used constantly (counters, lengths, status codes), so CPython creates them once at startup and always hands out the same objects. The range was −5 to 256 for many years. **Python 3.15 extended it to −5 to 1024.**

**2. Constant sharing in the compiler.** When CPython compiles one unit of code (a module, a function, one line in the interactive prompt), it stores each distinct constant once, in a tuple named `co_consts`. Two equal literals in the same unit are one object.

**3. String interning.** *Interning* means keeping one shared copy of equal strings in a global table. CPython does it for names in your code (variables, attributes, functions) and for string constants that look like names. Dictionary lookup checks identity before it compares characters, so interning makes attribute access faster. You can add a string yourself with `sys.intern(s)`, which saves memory when you parse millions of rows with a few repeated values.

This program separates the three. `int("...")` is used because it creates the number at run time, where the compiler can't share it:

```python
import sys

a, b = int("256"), int("256")
c, d = int("5000"), int("5000")
print("run time 256: ", a is b)      # small-integer cache
print("run time 5000:", c is d)      # two objects

x = 5000
y = 5000
print("constants:    ", x is y)      # one entry in co_consts

s = "".join(["ch", "f"])             # built at run time: not interned
t = "".join(["ch", "f"])
print("strings:      ", s == t, s is t, sys.intern(s) is sys.intern(t))
```

```text
run time 256:  True
run time 5000: False
constants:     True
strings:       True False True
```

Now type `x = 5000` and `y = 5000` as two separate lines in the interactive prompt, and `x is y` is `False`: each line is compiled as its own unit. The same comparison gives different answers in a script and in the prompt, and `257` gives a different answer in 3.14 and in 3.15. That is the argument against `is` for values: the result depends on the version and on how the code was compiled. Use `is` only for objects that exist exactly once: `None`, `True`, `False`, and sentinels (a unique object you create as a marker, `MISSING = object()`).

### 1.6 The section in one minute

1. **Everything is an object** — ints, functions, classes, modules. In CPython every object starts with a header holding its **reference count** and a pointer to its **type**.
2. **Variables are names bound to objects, not boxes holding values.** `b = a` makes a second name for the *same* object; nothing is copied. `id(x)` is the object's identity (its address in CPython).
3. **Assignment never copies; mutation is visible through every name.** `a = [1]; b = a; b.append(2)` → `a == [1, 2]`. For immutable objects (int, str, tuple, frozenset, bytes) "changing" means binding the name to a new object, so aliasing never surprises you.
4. **Arguments are passed by object reference** ("call by sharing"): the function gets a new name for the caller's object. Mutating it is visible to the caller; rebinding the parameter is not.
5. **`is` compares identity, `==` compares value** (via `__eq__`). Use `is` only for singletons: `None`, `True`, `False`, sentinels.

---

## 2. The four answers you need to have ready

Each answer is followed by an explanation of the parts that §3 does not cover.

### 🎯 A. "What happens when you run a Python script?"

> "CPython is a compiler and a virtual machine. The source is tokenised, parsed into an AST, then compiled to **bytecode** — for imported modules that's what gets cached in `__pycache__` as a `.pyc`. The bytecode runs on a **stack-based virtual machine**, the eval loop in `ceval.c`, which dispatches on opcodes.
>
> So 'interpreted' is a bit imprecise — it's compiled to bytecode, then that bytecode is interpreted. You can see it with the `dis` module.
>
> Things that changed recently: **3.11 added a specialising adaptive interpreter** — it observes the types flowing through a bytecode instruction and rewrites it to a type-specialised version, so `a + b` on two ints becomes a specialised int-add. That's a large part of the 3.11 speedup. **3.13 added an experimental JIT** using copy-and-patch compilation; in 3.14 the official macOS and Windows builds include it, still experimental and off by default (`PYTHON_JIT=1`), and 3.15 (October 2026) upgraded it substantially — still experimental. And the free-threaded build — no GIL — became officially supported in 3.14; in 3.15 it's still a separate, opt-in build, now with a stable ABI for extensions (`abi3t`)."

**Unpacking it.** The four stages (tokens, abstract syntax tree or AST, bytecode, evaluation) are shown one by one in `foundations/07_python_execution_model.md` §1. Here is the part you should be able to demonstrate. `dis` is the standard *disassembler*: it prints the bytecode of a function.

```python
import dis


def total(price: int, fee: int) -> int:
    return price + fee


dis.dis(total)
```

Expected output on Python 3.14 (the names of the instructions change between versions; the first column is the line number):

```text
  4           RESUME                   0

  5           LOAD_FAST_BORROW_LOAD_FAST_BORROW 1 (price, fee)
              BINARY_OP                0 (+)
              RETURN_VALUE
```

`RESUME` marks the start of the function. `LOAD_FAST` reads a local variable, `BORROW` means "without increasing its reference count" (§3.1), and because two loads in a row are so common, they are combined into one instruction. On 3.13 the same instruction is named `LOAD_FAST_LOAD_FAST`; up to 3.12 `dis` shows two separate `LOAD_FAST` instructions.

"Stack-based" means that instructions exchange values through a small stack that belongs to the running function, instead of naming registers:

```text
instruction                     stack afterwards
LOAD_FAST_BORROW_LOAD_FAST…     price | fee
BINARY_OP +                     (price + fee)       pops two values, pushes the result
RETURN_VALUE                    empty               pops the result, gives it to the caller
```

The **eval loop** is the C code that reads one instruction, runs the code for it, and goes to the next.

`BINARY_OP` must work for ints, strings, lists and your own classes, so the general version looks up the types each time. The **specialising adaptive interpreter** (PEP 659) avoids that. After a function has run a few times with ints, the instruction is replaced in memory by `BINARY_OP_ADD_INT`. That version makes one cheap check, "are both really ints?", and adds directly. If the check fails too often, the instruction returns to the general form. To see it on 3.11 or newer, call `total(1, 2)` a hundred times and then run `dis.dis(total, adaptive=True)`.

A **JIT** (just-in-time compiler) goes one step further and translates hot bytecode into machine code while the program runs. *Copy-and-patch* is the method: small machine-code templates, one per operation, are prepared when Python itself is built. At run time CPython copies the templates it needs one after another and fills in the addresses and constants. It is quick and simple, but it optimises less than a classic compiler. The 3.15 release notes report a 7–8 % average gain on x86-64 Linux and 11–12 % on Apple-silicon macOS, with some programs slower and some much faster.

An **ABI** (application binary interface) is the contract at machine level between CPython and compiled extensions. A *stable* one means that one compiled package works on several Python versions. `abi3t` is that contract for the free-threaded build (`week2_python/01_gil_threading_multiprocessing.md` covers this build).

Interviewers often continue with: "So does that make Python fast?" A good answer: these changes reduce the cost of executing Python operations. They do nothing for the time a request waits for the database, which is where most backend latency is.

### 🎯 B. "How does Python manage memory?"

> "Two mechanisms, layered.
>
> **Reference counting is primary.** Every object has an `ob_refcnt` field. When it hits zero the object is deallocated immediately — which is why destruction in CPython is prompt and predictable, unlike Java where you'd wait for a GC. I still use `with` for files and connections: that closes the resource at the end of the block whatever the reference count is.
>
> **A cyclic garbage collector is supplementary**, because refcounting alone can't free reference cycles — two objects referring to each other each keep the other's count at one, so neither ever reaches zero. The GC is **generational**, with the hypothesis that most objects die young: new container objects start in the youngest generation, which is scanned often; survivors are promoted and scanned rarely. It's triggered by allocation counts (`gc.get_threshold()`: `(2000, 10, 10)` since 3.13, `(700, 10, 10)` before), and it only tracks *container* types, since only containers can create cycles — an int can't reference anything. *(Version note: 3.14.0–3.14.4 shipped an incremental collector; it caused memory pressure in production, so 3.14.5 reverted to the 3.13 generational one, and 3.15 ships the generational one too.)*
>
> Underneath both is **pymalloc**, an allocator that manages small objects (≤512 bytes) in arenas, pools, and blocks, so Python isn't calling `malloc` for every small object. Larger allocations go straight to the system allocator."

Every sentence is developed in §3: reference counting (§3.1), cycles (§3.2), generations and versions (§3.3), pymalloc (§3.4).

### 🎯 C. "How do you debug a memory leak in Python?"

> "First I'd distinguish the two kinds. A true leak in pure Python is rare — usually it's **unintentional retention**: a module-level cache that grows without bound, an `lru_cache` on a method holding `self` alive, a logging handler accumulating records, or a closure capturing more than intended.
>
> Tooling: **`tracemalloc`** is my first stop — it's stdlib, and comparing two snapshots gives you allocation deltas by source line, which tells me *what* is growing. `gc.get_objects()` to count objects by type, `gc.get_referrers()` to find *who* is holding a reference, and `objgraph` if I want to visualise the reference chain. **`memray`** when I need everything — it records every allocation including those made by C extensions and renders flame graphs, and it can attach to a running process. `gc.garbage` for uncollectable objects.
>
> The other case is a leak in a **C extension** that calls `malloc` directly, which won't show in `tracemalloc` at all — for that you're looking at RSS growth with a flat Python heap, and you go to `memray` with native tracking, `valgrind` or the library's own tooling."

```python
import tracemalloc

tracemalloc.start()
snap1 = tracemalloc.take_snapshot()
cache = [bytes(1_000) for _ in range(5_000)]      # ... the suspect workload ...
snap2 = tracemalloc.take_snapshot()
for stat in snap2.compare_to(snap1, "lineno")[:10]:
    print(stat)
```

The words you may not know yet:

- **RSS** (resident set size) is the physical memory the process occupies now. It is close to the number your container platform compares with the memory limit (that one also includes some file cache). `ps -o rss= -p <pid>` prints it in KiB.
- **`objgraph`** is a third-party package that draws the references leading to an object. Its function `show_backrefs(obj)` writes a picture of who holds `obj`.
- **`memray`** is a memory profiler by Bloomberg for Linux and macOS. `memray run app.py` records a file; `memray flamegraph <file>` turns it into an HTML page where the width of a box is the memory allocated below that function; `--native` adds the C functions; `memray attach <pid>` connects to a process that is already running (it needs the debugger `gdb` or `lldb` on that machine, and the right to debug the process).
- **`valgrind`** is a tool that runs a C program under observation and reports memory that was never freed. It makes the program many times slower, so it is for a test machine.

§3.10 finds a leak from beginning to end with the standard library only.

### 🎯 D. "What's a common memory gotcha?"

Pick two of these and have them ready:

- **Fragmentation / arenas not returned.** Freeing objects doesn't necessarily return memory to the OS; pymalloc only releases an arena when it's entirely empty. RSS can stay high after a spike. This surprises people monitoring container memory. Measured in §3.4.
- **`__slots__`** removes the per-instance `__dict__` — meaningful at millions of instances. Measured in §3.7.
- **Small-int and string interning.** Up to 3.14 CPython pre-allocates the integers **−5 to 256**, so `a = 256; b = 256; a is b` is `True`. Type the same two lines for `257` in the REPL and you get `False` (in 3.15 the cache goes up to 1024, so you need a larger number).
  ⚠️ **But run `a = 5000; b = 5000; a is b` inside a single script or function and you get `True`** — not because of the small-int cache, but because the compiler **stores equal constants once within one code object**, so both names point at the same object in `co_consts`. Two mechanisms, easily confused. The lesson is: never use `is` for value comparison. §1.5 has the demonstration.
- **Mutable default arguments** — `def f(x=[])` evaluates the default *once*, at function definition, so it's shared across calls. Drill 16 in `week2_python/06_coding_drills.md` §3.
- **Exceptions keep frames alive** — see below.

**The exception gotcha, shown.** A *traceback* is the object that records where an exception passed. It points to the *frames* (one frame is one running call, with its local variables). So whoever keeps the exception also keeps every local variable of every function it passed through:

```python
import weakref


class Report:
    """Stands for a large object."""


errors: list[Exception] = []
watch: list[weakref.ref[Report]] = []


def build() -> None:
    report = Report()
    watch.append(weakref.ref(report))      # observe it without keeping it alive (§3.6)
    raise ValueError("bad row")


try:
    build()
except ValueError as exc:
    errors.append(exc)

print("alive while the exception is stored:", watch[0]() is not None)
errors[0].__traceback__ = None
print("alive after dropping the traceback: ", watch[0]() is not None)
```

```text
alive while the exception is stored: True
alive after dropping the traceback:  False
```

`build` ended long ago, but `errors → exception → traceback → frame of build → report` still exists. In a batch job that collects failures in a list, store `str(exc)` or `traceback.format_exc()` instead of the exception.

This is also the reason why Python deletes the name `e` at the end of `except ... as e`. Without that, the frame would refer to the exception through `e`, and the exception refers to the frame through its traceback: a reference cycle on every handled error.

---

## 3. Mechanics worth knowing precisely

### 3.1 Reference counting, step by step

The problem every language must solve: when is a block of memory no longer needed? In C the programmer decides by calling `free`, and mistakes cause crashes and security holes. CPython answers by bookkeeping: each object counts the references to it, and an object with none can't be reached by any code, so it can go.

The count goes **up** when a reference is created — assigning to a name, putting the object in a container, passing it as an argument — and **down** when one disappears — a name is rebound or goes out of scope, `del name`, the object is removed from a container. At zero, the object is freed *immediately* and the objects it referenced are decremented in turn.

`sys.getrefcount(x)` reads the count. Passing `x` to the function can itself add one reference, so the program below prints differences from a starting value. `__del__` is a method that Python calls just before it frees an object (§3.5).

```python
import sys


class Receipt:
    def __del__(self) -> None:
        print("  receipt freed")


receipt = Receipt()
base = sys.getrefcount(receipt)

alias = receipt
print("second name:  +", sys.getrefcount(receipt) - base)
archive = {"r-1": receipt}
print("in a dict:    +", sys.getrefcount(receipt) - base)

del alias
print("del alias:    +", sys.getrefcount(receipt) - base)
del receipt
print("del receipt:  the dict still holds it")
archive.clear()
print("end of program")
```

```text
second name:  + 1
in a dict:    + 2
del alias:    + 1
del receipt:  the dict still holds it
  receipt freed
end of program
```

What to notice:

- `del x` deletes the **name**, not the object; the object dies only if that was the last reference.
- `receipt freed` appears *during* `archive.clear()`, before the next line runs. There is no delay and no background thread.
- Freeing cascades. If the receipt had been the only owner of a list of a million items, `clear()` would also have freed those, one by one. Dropping a very large structure can therefore take a noticeable time.

**What it costs.** Almost every operation changes some count, so counting is a constant small tax. The changes are also not atomic: "read, add one, write" is several machine steps, and two threads doing it at the same time could lose an update. This is the historical reason for the global interpreter lock (GIL), and `week2_python/01_gil_threading_multiprocessing.md` explains how the free-threaded build solves it differently.

**Immortal objects** (3.12, PEP 683): `None`, `True`, `False`, small ints and some other built-in singletons have a fixed, never-changing refcount. Before, reading `None` in a loop wrote to the same memory address each time. With a constant count, those objects are never written, which matters when several interpreters or threads share them. That is why `sys.getrefcount(None)` prints a huge meaningless number on 3.12+.

**Why `getrefcount` is not exact.** Up to 3.13 the number was always one higher than you expect, because of the argument. Since 3.14, reading a *local variable of a function* can use the instruction `LOAD_FAST_BORROW`, which passes the pointer without touching the count, so there the extra one can disappear. At module level it is still there. Treat the number as a debugging hint.

### 3.2 Reference cycles, and the algorithm that finds them

Counting has one blind spot. A payment knows its session, and the session knows its payment:

```text
payment ──► session        count(payment) = 1   (from session)
   ▲            │          count(session) = 1   (from payment)
   └────────────┘          no variable points to either of them
```

Nobody can reach these two objects, but each keeps the other's count at one. Counting will never free them. Cycles are common in real code: parent and child links, an object that stores its own bound method as a callback, a function that refers to itself through a closure, exceptions and frames (§2, D).

So CPython has a second mechanism, the **cyclic garbage collector** (GC), in the module `gc`. It looks only at *containers*: lists, dicts, sets, tuples, classes, instances and other types that can hold references. An `int` or `str` can't point to anything, so it can't be part of a cycle. The collector keeps every tracked container in a linked list; that is what the 16 extra bytes in front of a list are for.

**The idea.** For a group of objects, count how many references come *from inside the group*. If an object has more references than that, somebody outside holds it, so it is alive, and so is everything it can reach. What remains is held only by itself: garbage.

Work it by hand on four objects. The program has one variable, `payment`. An old session was forgotten; it is in a cycle with its handler, and the handler also points to a live object:

```text
variable payment ──► payment ──► merchant ◄── handler ──► session
                        ▲            │           ▲           │
                        └────────────┘           └───────────┘
```

| Step | payment | merchant | session | handler |
|---|---|---|---|---|
| Real reference count | 2 (variable, merchant) | 2 (payment, handler) | 1 (handler) | 1 (session) |
| 1. Copy the count to a working field `gc_ref` | 2 | 2 | 1 | 1 |
| 2. Visit each object; subtract 1 from everything it points to | 1 | 0 | 0 | 0 |
| 3. `gc_ref > 0` means "held from outside" | **alive** | not known yet | not known yet | not known yet |
| 4. Follow references from the living objects | alive | **alive**, reached from payment | not reached | not reached |
| 5. The rest is garbage | | | **free** | **free** |

Two rows deserve attention. After step 2 `merchant` is at zero although it is in use: zero means only "no *direct* reference from outside". Step 4 rescues it. And `handler → merchant` doesn't save the handler: pointing *to* something alive does not keep you alive, only being pointed *at* does.

The same algorithm in Python, on a dictionary that describes the graph:

```python
refs: dict[str, list[str]] = {
    "payment": ["merchant"],
    "merchant": ["payment"],
    "session": ["handler"],
    "handler": ["session", "merchant"],
}
from_variables = {"payment": 1}


def find_garbage(refs: dict[str, list[str]], from_variables: dict[str, int]) -> set[str]:
    # The real reference counts: outside references plus inside references.
    gc_ref = {name: from_variables.get(name, 0) for name in refs}
    for targets in refs.values():
        for t in targets:
            gc_ref[t] += 1
    print("1. counts:  ", gc_ref)

    for targets in refs.values():          # cancel the references from inside
        for t in targets:
            gc_ref[t] -= 1
    print("2. external:", gc_ref)

    alive: set[str] = set()
    todo = [name for name, n in gc_ref.items() if n > 0]
    while todo:                            # everything reachable from a survivor
        name = todo.pop()
        if name not in alive:
            alive.add(name)
            todo.extend(refs[name])
    print("3. alive:   ", sorted(alive))
    return set(refs) - alive


print("garbage:    ", sorted(find_garbage(refs, from_variables)))
```

```text
1. counts:   {'payment': 2, 'merchant': 2, 'session': 1, 'handler': 1}
2. external: {'payment': 1, 'merchant': 0, 'session': 0, 'handler': 0}
3. alive:    ['merchant', 'payment']
garbage:     ['handler', 'session']
```

And the real collector on the same graph. `gc.collect()` runs a full collection and returns the number of unreachable objects it found:

```python
import gc


class Node:
    __slots__ = ("links",)

    def __init__(self) -> None:
        self.links: tuple["Node", ...] = ()


gc.collect()                       # start clean
gc.disable()                       # no automatic run during the experiment

payment, merchant, session, handler = Node(), Node(), Node(), Node()
payment.links = (merchant,)
merchant.links = (payment,)
session.links = (handler,)
handler.links = (session, merchant)

del merchant, session, handler     # only the variable `payment` remains
print("unreachable objects:", gc.collect())
print("merchant still works:", payment.links[0].links[0] is payment)
gc.enable()
```

```text
unreachable objects: 4
merchant still works: True
```

Four, not two: the two nodes and the two tuples in their `links`, because tuples are containers too. A collection does not only find the garbage. It *breaks* the cycle by clearing the references inside it, and then ordinary reference counting frees the objects. The C-level steps (linked lists, flags, the order of destruction) are in `gc_summary_interview.md`.

### 3.3 Generations, and what changed from 3.12 to 3.15

To find the garbage, the collector must visit every object in the group. A service with ten million tracked objects can't afford that every few milliseconds.

The solution uses an observation called the **generational hypothesis**: most objects die young. A request creates thousands of objects that are gone at its end; the configuration loaded at startup lives forever. So new objects are checked often and old ones rarely.

- Tracked objects are divided into three **generations**. New ones start in generation 0.
- When the number of allocations minus deallocations of tracked objects passes the first threshold (2000 since 3.13, 700 before), generation 0 is collected. Survivors move to generation 1.
- After more than 10 collections of generation 0, the next run includes generation 1. Survivors move to generation 2.
- After more than 10 collections of generation 1, generation 2 becomes a candidate. This is a *full* collection. It runs only if the objects waiting for their first full collection are more than 25 % of those that already survived one. Without this rule, a program that builds a big list would scan the entire list again and again, and the total time would grow quadratically.

If young objects are collected alone, how does the collector know that an old object points to a young one? It needs no extra list for this: references from outside the group are precisely what remains after step 2 of the algorithm. An old object counts as "outside", so its targets survive.

```python
import gc

gc.collect()
probe: list[object] = []


def generation_of(obj: object) -> int:
    for g in range(3):
        if any(o is obj for o in gc.get_objects(generation=g)):
            return g
    return -1


print("new object:                  ", generation_of(probe))
gc.collect(0)                      # collect generation 0 only
print("after a generation-0 run:    ", generation_of(probe))
gc.collect(1)
print("after a generation-1 run:    ", generation_of(probe))
```

```text
new object:                   0
after a generation-0 run:     1
after a generation-1 run:     2
```

**What changed in recent versions.** Interviewers who follow CPython like this question, and many articles are out of date:

| Version | Change |
|---|---|
| 3.12 | A collection no longer starts inside an allocation. The request is noted, and the collection runs at the next safe point between bytecode instructions. |
| 3.13 | The first threshold went from 700 to 2000. The new free-threaded build got its own collector: no generations, and all threads pause during parts of it. |
| 3.14.0–3.14.4 | An *incremental* collector: two generations, with the old one scanned in small slices to avoid long pauses. |
| 3.14.5 | Reverted to the 3.13 generational collector, after reports of strongly increased memory use in production: cyclic garbage waited too long. |
| 3.15 | The same generational collector. `gc.get_stats()` and `gc.callbacks` now also report `duration` and `candidates`, so you can measure pauses directly. |

**In production.** The collector stops the running Python code while it works. A generation-0 run takes well under a millisecond; a full one over millions of objects can take hundreds. To see it in your service, add a function to `gc.callbacks`. It is called with `"start"` and `"stop"` around each collection, and you can record the time between them as a metric. If full collections hurt your latency, the usual measures are, in this order: create fewer long-lived objects, call `gc.freeze()` after startup, raise the threshold.

`gc.freeze()` moves all objects that exist now to a permanent group that the collector ignores. Its main use is with servers that load the application and then `fork()` worker processes, such as Gunicorn with `--preload`. After a fork, parent and child share the same physical memory pages until one of them writes to a page; then the kernel makes a private copy (*copy-on-write*). A collection writes to the GC header of every object, so without `freeze` the first full collection in each worker copies almost all shared pages. Instagram described this problem and contributed the function. `freeze` does not stop reference counts from being written, so some pages are still copied.

### 3.4 The small-object allocator, and why RSS stays high

Python creates and frees small objects all the time. Asking the system allocator for each would be slow, so CPython has its own allocator for requests up to 512 bytes: **pymalloc**. It buys memory in large pieces and hands out small ones:

```text
operating system
   │  mmap: 1 MiB at a time
   ▼
ARENA  1 MiB       ┌──────┬──────┬──────┬─────┐
                   │ pool │ pool │ pool │ ... │   64 pools
                   └──┬───┴──────┴──────┴─────┘
   ▼                  │
POOL   16 KiB      all blocks in one pool have the same size, e.g. 48 bytes
   ▼
BLOCK  48 bytes    holds one object
```

- Sizes are rounded up to a multiple of 16: 16, 32, 48, … 512. That makes 32 **size classes**. A 33-byte request gets a 48-byte block.
- Each pool serves one size class and keeps a list of its free blocks. Allocating is "take the first free block", and freeing is "put it back". Both take a few instructions.
- Larger requests, for example the element array of a long list, go to the system's `malloc`.

(These sizes are for 64-bit CPython since 3.10. The free-threaded build uses a different allocator, *mimalloc*, for all sizes.)

**The consequence.** pymalloc can return memory to the operating system only in whole arenas, and CPython never moves an object, because C code holds its address. One living object therefore keeps its entire 1 MiB arena. This program frees 99.9 % of its objects and measures the process with `ps`:

```python
import os
import subprocess


def rss_mib() -> int:
    out = subprocess.run(
        ["ps", "-o", "rss=", "-p", str(os.getpid())], capture_output=True, text=True, check=True
    )
    return int(out.stdout) // 1024


print("start:                ", rss_mib(), "MiB")
rows = [bytes(100) for _ in range(1_000_000)]      # each needs a 144-byte block
print("one million rows:     ", rss_mib(), "MiB")
rows = rows[::1000]                                # keep every 1000th row
print("999,000 rows freed:   ", rss_mib(), "MiB")
rows = []
print("the last 1,000 freed: ", rss_mib(), "MiB")
```

```text
start:                 8 MiB
one million rows:      154 MiB
999,000 rows freed:    147 MiB
the last 1,000 freed:  9 MiB
```

After the slice only 1,000 rows of 144 bytes are left, which is 0.14 MiB. The process gave back only the list of a million pointers (8 MB, allocated by the system). All the arenas stay, because each contains about seven survivors. When those disappear too, the arenas are empty and go back.

So "RSS went up and did not come down" is not proof of a leak. The free blocks are reused for the next Python objects. The test is whether RSS *keeps growing* under the same repeated load. A plateau is the high-water mark of your biggest request; a steady slope is a leak. If the plateau itself is the problem, process data in batches so that the peak is lower, or do the memory-hungry job in a child process, which returns everything when it exits.

### 3.5 `__del__` and finalizers

`__del__` is a **finalizer**: a method called when the object is about to be destroyed. It looks like the right place to close a connection, and it is not. This shows why:

```python
import gc


class Connection:
    def __init__(self, name: str) -> None:
        self.name = name
        self.owner: object = None

    def __del__(self) -> None:
        print("  closed", self.name)


gc.disable()
a = Connection("A")
print("del A")
del a

b = Connection("B")
b.owner = b                 # a cycle: B refers to itself
print("del B")
del b
print("... B is still open")
gc.collect()
gc.enable()
```

```text
del A
  closed A
del B
... B is still open
  closed B
```

A was closed at once. B was in a cycle, so it stayed open until the collector ran, and in a quiet service that can take minutes. Meanwhile the connection counts against the limit of your database. Three more problems:

- An exception inside `__del__` can't reach any caller. Python prints "Exception ignored in …" to stderr and continues.
- At interpreter shutdown, `__del__` may not run at all, or the modules it uses may already be cleared.
- `__del__` can store `self` somewhere and bring the object back to life ("resurrection"). Python then calls `__del__` only once in the object's life, not again.

Until Python 3.3, objects with `__del__` in a cycle were never freed. PEP 442 (Python 3.4) fixed that, and you will still find the old claim online.

**Use instead:** a context manager (`with`), which closes at a point you can see in the code. If an object needs a safety net for users who forget, use `weakref.finalize(obj, func, *args)`. It registers a cleanup function outside the object, runs it when the object dies, and also at normal interpreter exit. `func` and `args` must not refer to `obj`, or it would never die.

### 3.6 Weak references — refer without keeping alive

Sometimes you want to know about an object without owning it. A cache of merchants should not be the reason that a merchant stays in memory. A **weak reference** points to an object but doesn't increase its count. You call it to get the object, or `None` if it is gone:

```python
import weakref


class Session:
    pass


s = Session()
r = weakref.ref(s)                  # doesn't increase the refcount
print(r() is s)
del s
print(r())                          # the object was freed

cache: weakref.WeakValueDictionary[int, Session] = weakref.WeakValueDictionary()
user = Session()
cache[42] = user
print(len(cache))
del user                            # last strong reference
print(len(cache))                   # the entry removed itself
```

```text
True
None
1
0
```

Use them for:

- **Caches keyed by or holding objects you don't own.** `WeakValueDictionary` drops an entry when its value dies; `WeakKeyDictionary` when its key dies.
- **Observer lists.** An event bus that holds its listeners strongly keeps every forgotten listener alive. `WeakSet` is a set of weak references. For bound methods use `weakref.WeakMethod`: `obj.method` creates a new small object at each access, so a plain `weakref.ref(obj.method)` is dead immediately.
- **Back-references.** If a child points to its parent weakly, no cycle exists and counting is enough.

⚠️ A `WeakValueDictionary` is not a general cache. If nobody else holds the value, the entry disappears immediately and the cache never hits. To keep recent results, use a bounded cache such as `functools.lru_cache(maxsize=...)`.

Not every type supports weak references. `int`, `str`, `tuple`, `list` and `dict` don't (a subclass of `list` or `dict` does). `set`, functions and instances of normal classes do. Classes with `__slots__` need `"__weakref__"` in the slots.

### 3.7 How big is an object?

`sys.getsizeof(x)` is **shallow**: for a list it counts the list's pointer array, not the objects it points to. To measure what a structure really costs, compare the allocated memory before and after with `tracemalloc`. (The third-party `pympler.asizeof` follows the references and adds up the sizes.)

```python
import sys
import tracemalloc
from collections.abc import Callable

big = ["x" * 10_000 for _ in range(100)]
print("getsizeof the list:", sys.getsizeof(big), "bytes; really about", 100 * 10_049)


class Payment:
    def __init__(self, i: int) -> None:
        self.id, self.amount, self.currency, self.status = i, 500, "CHF", "paid"


class SlotPayment:
    __slots__ = ("id", "amount", "currency", "status")

    def __init__(self, i: int) -> None:
        self.id, self.amount, self.currency, self.status = i, 500, "CHF", "paid"


def bytes_each(make: Callable[[int], object], n: int = 100_000) -> int:
    ids = list(range(n))                       # created before measuring
    keep: list[object] = [None] * n
    tracemalloc.start()
    for i in ids:
        keep[i] = make(i)
    size, _peak = tracemalloc.get_traced_memory()
    tracemalloc.stop()
    return size // n


print("normal class:", bytes_each(Payment), "bytes per object")
print("__slots__:   ", bytes_each(SlotPayment), "bytes per object")
```

```text
getsizeof the list: 920 bytes; really about 1004900
normal class: 151 bytes per object
__slots__:    64 bytes per object
```

A normal instance keeps its attributes in a dictionary, `obj.__dict__`. With `__slots__` you declare the attributes, and each becomes a fixed 8-byte field in the object: 16 bytes for the GC, 16 for the header and 4 × 8 for the fields make 64. The price is that you can't add other attributes later, and every class in the inheritance chain must also declare slots, or the dictionary returns. `@dataclass(slots=True)` writes the slots for you.

These numbers are from 3.10. Since 3.11 the dictionary is created only if you ask for it; the attribute values are kept in a small array, which since 3.13 is part of the object's own memory block. The normal class is smaller there, so `__slots__` gains less. Measure on your version (drill D2.8 in `practice/U02_python.md` does it with a million objects) and consider slots only when you have hundreds of thousands of instances.

### 3.8 Inside a list

A list is an object with a pointer to a separate array, and the array holds pointers to the elements:

```text
list object                  array                  elements
┌──────────────┐      ┌───┬───┬───┬───┐
│ header       │      │ ● │ ● │ ● │   │
│ length    3  │  ┌──►└─┼─┴─┼─┴─┼─┴───┘
│ array     ───┼──┘     │   │   └────► "paid"
│ capacity  4  │        │   └────────► 500
└──────────────┘        └────────────► 17
```

- **`xs[i]` is O(1)** (constant time): the address is `array + 8 × i`.
- **`append` is O(1) on average.** When the array is full, CPython allocates a bigger one with spare places, about one eighth more. The copies become rarer as the list grows. This is called *amortised* constant time.
- **`insert(0, x)` and `pop(0)` are O(n)**: all pointers move by one place. For a queue use `collections.deque`, which is O(1) at both ends.
- **`x in xs` is O(n)**: it compares one element after another. For repeated membership tests build a `set`.

The spare capacity is visible in the size:

```python
import sys

xs: list[int] = []
last = -1
for n in range(41):
    capacity = (sys.getsizeof(xs) - 56) // 8     # 56 bytes: the empty list
    if capacity != last:
        print(f"length {n:2}: room for {capacity}")
        last = capacity
    xs.append(n)
```

```text
length  0: room for 0
length  1: room for 4
length  5: room for 8
length  9: room for 16
length 17: room for 24
length 25: room for 32
length 33: room for 40
```

A `tuple` has a fixed length, so its pointers are inside the object itself, with no second array and no spare places.

### 3.9 Inside a dict

A dictionary finds a key without looking at the others. It computes `hash(key)`, a number, and uses that to decide where to look. CPython splits the work over two arrays:

```text
indices (a hash table of small numbers)       entries (in insertion order)
slot 0: 1  ─────────────────────────────┐       0: hash=3   key=3    value='a'
slot 1: -                               └────►  1: hash=11  key=11   value='b'
slot 2: -                                       2: hash=4   key=4    value='c'
slot 3: 0
slot 4: 2
slots 5-7: -
```

To find a key: take the last bits of the hash to get a slot (`hash & 7` for 8 slots), read the entry number there, and compare the entry. If the slot is empty, the key does not exist. If it holds a *different* key, that is a **collision**, and a fixed formula gives the next slot to try. The formula uses more and more bits of the hash, so keys with the same last bits soon take different paths.

This small model follows CPython's formula. It reproduces the picture above:

```python
class MiniDict:
    """A teaching model of dict lookup: 8 slots, no resizing, no deletion."""

    SIZE = 8

    def __init__(self) -> None:
        self.indices: list[int | None] = [None] * self.SIZE
        self.entries: list[tuple[int, object, object]] = []

    def _slot(self, key: object) -> int:
        h = hash(key)
        perturb = h & 0xFFFF_FFFF_FFFF_FFFF           # the hash as an unsigned number
        i = perturb & (self.SIZE - 1)
        while True:
            entry = self.indices[i]
            if entry is None:
                return i                              # free: the key is not here
            e_hash, e_key, _ = self.entries[entry]
            if e_key is key or (e_hash == h and e_key == key):
                return i                              # found
            print(f"    slot {i} is taken by {e_key!r}, key {key!r} must move on")
            perturb >>= 5
            i = (i * 5 + perturb + 1) & (self.SIZE - 1)

    def set(self, key: object, value: object) -> None:
        i = self._slot(key)
        entry = self.indices[i]
        if entry is None:
            self.indices[i] = len(self.entries)
            self.entries.append((hash(key), key, value))
        else:
            self.entries[entry] = (hash(key), key, value)

    def get(self, key: object) -> object:
        entry = self.indices[self._slot(key)]
        if entry is None:
            raise KeyError(key)
        return self.entries[entry][2]


d = MiniDict()
for key, value in [(3, "a"), (11, "b"), (4, "c")]:
    d.set(key, value)
print(d.indices)
print("lookup 11:")
print(d.get(11))
```

```text
    slot 3 is taken by 3, key 11 must move on
[1, None, None, 0, 2, None, None, None]
lookup 11:
    slot 3 is taken by 3, key 11 must move on
b
```

`hash(3)` is 3 and `hash(11)` is 11; in binary they end in the same three bits, `011`. So 11 collides, and the formula gives (3 × 5 + 0 + 1) & 7 = 0.

From this structure you can derive the facts that get asked:

- **Lookup, insert and delete are O(1) on average**, O(n) in the worst case when many keys collide. String hashes are salted with a random value per process, so an attacker can't prepare thousands of colliding JSON keys.
- **Insertion order is kept** (guaranteed since 3.7), because entries are appended to an ordinary array.
- **Keys must be hashable and must not change.** The hash decides the slot. If a key's hash changed after insertion, the lookup would search in the wrong place.
- **If you define `__eq__`, define `__hash__` consistently.** Equal objects must have equal hashes, or two equal keys land in different slots.
- **A dict is never more than two thirds full.** Collisions become frequent in a full table, so CPython then allocates a bigger one, normally twice the size, and inserts all entries again. With 8 slots there is room for 5 entries; the sixth causes the first resize.
- **Deleting leaves a marker**, because an empty slot would stop the search for keys that moved past it. The memory is not returned until a later resize. A dict that once held a million keys stays large after you delete them; `d = dict(d)` builds a compact copy.

A `set` is also a hash table, but it stores the keys directly in the table, without a separate entries array, so it does not keep insertion order.

### 3.10 Finding a leak: a complete example

You have a service whose memory grows until the platform kills it. This program contains a typical cause. Save it as `leak.py`:

```python
import gc
import sys
import tracemalloc
from collections import Counter
from collections.abc import Callable


class EventBus:
    def __init__(self) -> None:
        self.listeners: list[Callable[[str], None]] = []

    def subscribe(self, listener: Callable[[str], None]) -> None:
        self.listeners.append(listener)

    def unsubscribe(self, listener: Callable[[str], None]) -> None:
        self.listeners.remove(listener)


class RequestContext:
    def __init__(self, bus: EventBus) -> None:
        self.bus = bus
        self.buffer = bytearray(10_000)
        bus.subscribe(self.on_event)

    def on_event(self, event: str) -> None:
        self.buffer[0] = 1

    def close(self) -> None:
        self.bus.unsubscribe(self.on_event)


BUS = EventBus()
FIXED = "--fixed" in sys.argv


def handle_request() -> None:
    context = RequestContext(BUS)
    if FIXED:
        context.close()


def load(requests: int) -> None:
    for _ in range(requests):
        handle_request()


tracemalloc.start()
load(100)                                          # warm-up: imports, caches, pools

print("Step 1: does it grow with every round?")
for round_no in range(1, 4):
    load(500)
    gc.collect()
    current, _peak = tracemalloc.get_traced_memory()
    print(f"  round {round_no}: {current / 1e6:5.1f} MB")

print("Step 2: which line allocates what stays?")
before = tracemalloc.take_snapshot()
load(500)
gc.collect()
after = tracemalloc.take_snapshot()
for stat in after.compare_to(before, "lineno")[:2]:
    frame = stat.traceback[0]
    print(f"  line {frame.lineno}: {stat.size_diff / 1e6:+.1f} MB in {stat.count_diff:+} blocks")

print("Step 3: which of our types pile up?")
counts = Counter(type(o).__name__ for o in gc.get_objects())
print("  RequestContext objects:", counts["RequestContext"])

def holder(obj: object, type_name: str) -> object:
    """The first object of the given type that points to obj."""
    return next((r for r in gc.get_referrers(obj) if type(r).__name__ == type_name), None)


print("Step 4: who holds one of them?")
context = next((o for o in gc.get_objects() if isinstance(o, RequestContext)), None)
if context is not None:
    method = holder(context, "method")
    listeners = holder(method, "list")
    assert isinstance(listeners, list)
    print("  RequestContext <-", method.__qualname__, "<- a list of", len(listeners))
    print("  is that list BUS.listeners?", listeners is BUS.listeners)
```

Run it with `python leak.py`:

```text
Step 1: does it grow with every round?
  round 1:   6.2 MB
  round 2:  11.3 MB
  round 3:  16.5 MB
Step 2: which line allocates what stays?
  line 22: +5.0 MB in +1000 blocks
  line 21: +0.1 MB in +1000 blocks
Step 3: which of our types pile up?
  RequestContext objects: 2100
Step 4: who holds one of them?
  RequestContext <- RequestContext.on_event <- a list of 2100
  is that list BUS.listeners? True
```

Read it step by step.

1. **Confirm.** Every round adds the same 5 MB (500 requests of 10 kB). `gc.collect()` ran before each measurement, so waiting cycles are excluded. Constant growth under constant load is a leak. If the numbers had stopped growing, you would be looking at a cache filling up.
2. **What grows.** `tracemalloc` records the source line of each allocation. A *snapshot* is a copy of these records, and `compare_to` subtracts one from the other. The line is `self.buffer = bytearray(10_000)`. Note what this says and what it doesn't: it is the line that *created* the memory. That line is innocent. The question is who keeps the result.
3. **Which objects.** `gc.get_objects()` returns all objects the collector tracks. There are 2,100 request contexts and no request is running, so there should be zero.
4. **Who holds them.** `gc.get_referrers(x)` returns the containers that point to `x`. A context is held by a *bound method*, `RequestContext.on_event`, and that is held by a list with 2,100 items. Search the code for a list of methods and you find `EventBus.listeners`. `bus.subscribe(self.on_event)` stores a bound method, and a bound method holds its `self`.

One trap with `get_referrers`: your own debugging variables are referrers too. If you keep a result in a list, that list appears as a holder in the next call. That is why `holder` is a function that keeps nothing, and why the last line compares the list with the suspect.

**The fix** is to unsubscribe when the request ends. `python leak.py --fixed` does that:

```text
Step 1: does it grow with every round?
  round 1:   0.0 MB
  round 2:   0.0 MB
  round 3:   0.0 MB
...
Step 3: which of our types pile up?
  RequestContext objects: 0
Step 4: who holds one of them?
```

In real code, put the `close()` in a `with` block or a `finally`, so that a failing request also cleans up. The alternative is a bus that holds listeners weakly with `weakref.WeakMethod` (§3.6). Then a forgotten listener disappears by itself, but a listener that nobody else holds also disappears, which surprises people.

**In a running service** you can't stop and experiment like this. `tracemalloc` slows allocation down and needs memory for its records, so switch it on for one instance only, for example with an admin command: start, wait, take a snapshot, wait, take another, log the top ten differences, stop. `PYTHONTRACEMALLOC=1` starts it at launch. With `memray attach <pid>` you don't have to change the code.

If RSS grows but `tracemalloc` stays flat, the memory was not allocated through Python. Suspect a C extension, or the fragmentation of §3.4.

**The usual suspects:**

| Cause | How it looks | Fix |
|---|---|---|
| `dict` used as a cache at module level | grows with the number of distinct keys | a bound: `lru_cache(maxsize=…)`, a TTL cache (entries expire after a time), or Redis |
| `lru_cache` on a method | instances stay alive as long as their entries are in the cache, because `self` is part of the key. With `maxsize=None` that is forever | cache a function that takes only the needed values; `functools.cached_property` for one value per instance |
| Listeners, callbacks, signal handlers | the example above | unsubscribe, or `WeakMethod` |
| Exceptions stored in a list | frames and their locals stay (§2, D) | store the text |
| `asyncio` tasks in a set | finished tasks are never removed | `task.add_done_callback(tasks.discard)` |
| Metric labels with user IDs | one time series per user | labels with few possible values |

### 3.11 Generators trade memory for laziness

`sum([x * x for x in range(10**7)])` builds a 10-million-element list first; `sum(x * x for x in range(10**7))` produces one value at a time in constant memory. The list version needs about 80 MB for the pointers and more than 300 MB for the integers. Streaming (generators, iterators, reading files line by line) is the first memory optimisation in Python services — covered in `week2_python/07_iterators_generators_context.md` §2, with the memory measured.

### 3.12 The section in one minute

- **Reference counting** frees an object the moment its count reaches zero. `del` removes a name, not an object. Built-in singletons are immortal since 3.12.
- **The cyclic GC** exists for cycles. It copies the counts, subtracts references from inside the group, keeps what is still above zero and everything reachable from it, and frees the rest. Only containers are tracked.
- **Three generations**, because most objects die young. Thresholds (2000, 10, 10) since 3.13; full collections only when the waiting objects exceed 25 %. The incremental collector lived only in 3.14.0–3.14.4.
- **pymalloc** serves requests up to 512 bytes from 1 MiB arenas. An arena returns to the OS only when it is empty, so RSS can stay high without a leak.
- **`__del__`** runs at an uncertain time. Use `with`; use `weakref.finalize` as a safety net.
- **Weak references** observe without owning: caches, observers, back-references.
- **List:** array of pointers, spare capacity, amortised O(1) append, O(n) at the front. **Dict:** index table plus ordered entries, at most two thirds full, average O(1).
- **Leak hunt:** confirm growth under constant load → `tracemalloc` diff for *what* → `gc.get_objects` for *which type* → `gc.get_referrers` for *who holds it* → fix → repeat the measurement.

---

## 4. Fast facts worth having

| Question | Answer |
|---|---|
| Is Python interpreted or compiled? | Both — compiled to bytecode, bytecode interpreted. |
| `is` vs `==` | Identity vs equality. Never use `is` for value comparison except with `None`, `True`, `False`. |
| Why is `-5..256` special? | Pre-allocated singleton ints (−5 to 1024 since 3.15) — CPython implementation detail, not a language guarantee. |
| Mutable vs immutable | Immutable: int, float, str, bytes, tuple, frozenset (and `frozendict`, a built-in since 3.15). Mutable: list, dict, set, bytearray, most objects. |
| Shallow vs deep copy | `copy.copy` copies the container; `copy.deepcopy` recurses. Deep copy handles cycles via a memo dict: it remembers which objects it has already copied. |
| What's `__pycache__`? | Cached bytecode of imported modules, invalidated by source mtime (last modification time) + size (or by a hash of the source, PEP 552). |
| GIL and memory | The GIL exists largely *because* refcount updates aren't atomic (`week2_python/01_gil_threading_multiprocessing.md`). |
| `sys.getrefcount` | Traditionally one more than you expect, because passing the argument creates a reference. Since 3.14 the interpreter can *borrow* references to local variables (`LOAD_FAST_BORROW`), so inside a function the number may be one lower than on 3.13 — a debugging hint, never an exact contract. |
| `gc.freeze()` | Moves everything to a permanent generation that collections skip. Used before forking (Instagram's trick), so that a *collection* in the child doesn't write to every object's GC header and force copies of shared pages. Refcount updates still cause some. |
| Which containers does the GC not track? | A tuple whose contents are all untracked stops being tracked when a collection examines it. `gc.is_tracked(obj)` tells you. |

---

## 5. Today's work

- [ ] **30 min** — Write answers A–D (§2) from memory. Compare to the text. **The gap is your study list.**
- [ ] **30 min** — Run the `tracemalloc` snippet against a deliberately leaky script (an unbounded dict cache; task 1 below) — then drill D2.8.
- [ ] **30 min** — `dis` a few functions (task 2 below). Look at bytecode for `a + b`, a comprehension, and a `with` block.
- [ ] **30 min** — Demonstrate, from memory: aliasing through a function argument (§1.4), a weak reference dying (§3.6), int identity below and above the cache limit (§1.5), a reference cycle with `gc.collect()` returning nonzero (§3.2). Type them; don't paste them.
- [ ] **60 min** — **Record all four answers.** Each under 75 seconds. Re-record until fluent.
- [ ] *Optional depth:* `python_memory_management.md` and `gc_summary_interview.md`.

### 5.1 Task 1: the unbounded cache

**Goal:** find a leak that you know is there, then fix it without losing the cache. **Setup:** Python 3.12 or newer, one file `cache_leak.py`, no packages.

1. Write a function `rate(day: int) -> bytes` that returns `bytes(1_000)` and stores each result in a module-level dict keyed by `day`.
2. Start `tracemalloc`, call the function for days 0–999, and take a snapshot. Call it for days 1,000–5,999 and take a second one.
3. Print the top two differences. Which line do they name?
4. Replace the dict by `functools.lru_cache(maxsize=500)` and measure again.

<details markdown="1">
<summary><strong>Solution and expected result</strong></summary>

```python
import tracemalloc
from collections.abc import Callable
from functools import lru_cache

CACHE: dict[int, bytes] = {}


def rate_unbounded(day: int) -> bytes:
    if day not in CACHE:
        CACHE[day] = bytes(1_000)
    return CACHE[day]


@lru_cache(maxsize=500)
def rate_bounded(day: int) -> bytes:
    return bytes(1_000)


def growth_mb(rate: Callable[[int], bytes]) -> float:
    tracemalloc.start()
    for day in range(1_000):
        rate(day)
    before = tracemalloc.take_snapshot()
    for day in range(1_000, 6_000):
        rate(day)
    after = tracemalloc.take_snapshot()
    tracemalloc.stop()
    return sum(s.size_diff for s in after.compare_to(before, "lineno")) / 1e6


print(f"dict:      {growth_mb(rate_unbounded):.1f} MB")
print(f"lru_cache: {growth_mb(rate_bounded):.1f} MB")
print(rate_bounded.cache_info())
```

```text
dict:      5.6 MB
lru_cache: 0.0 MB
CacheInfo(hits=0, misses=6000, maxsize=500, currsize=500)
```

The top line in the dict version is `CACHE[day] = bytes(1_000)`. Here the allocating line and the retaining line are the same, which makes this leak easier than the one in §3.10.

The conclusion is not "caches leak" but "every cache needs a rule for removing entries": a maximum size, an expiry time, or both. `cache_info()` shows whether the cache is useful at all. Here `hits=0`, because each day was requested once. If your numbers don't stay flat in the second version, check that you call the decorated function and not the old one.

</details>

### 5.2 Task 2: reading bytecode

Save this as `look.py` and run it. The exact instruction names depend on your version, so look for the marked ideas, not for identical text.

```python
import dis


def add(a: int, b: int) -> int:
    return a + b


def squares(n: int) -> list[int]:
    return [i * i for i in range(n)]


def read(path: str) -> str:
    with open(path, encoding="utf-8") as f:
        return f.read()


for func in (add, squares, read):
    print(f"\n=== {func.__name__}")
    dis.dis(func)
```

<details markdown="1">
<summary><strong>What to find</strong></summary>

- **`add`**: load two values, `BINARY_OP (+)`, `RETURN_VALUE`. The same idea as in §2, A.
- **`squares`**: `FOR_ITER` asks the iterator for the next value and jumps out of the loop when there is none. `LIST_APPEND` adds to the result directly, without looking up the method `append`; that is one reason a comprehension is faster than a loop with `.append()`. On 3.12+ the loop is part of `squares` itself. On older versions you see a separate code object `<listcomp>` that is called like a function (PEP 709 changed this).
- **`read`**: the calls to `__enter__` and `__exit__` are prepared first. Then comes the body, then a call with three `None` values: that is `__exit__(None, None, None)`, the normal way out. Further down there is a second path with `WITH_EXCEPT_START`. It calls `__exit__` with the exception and raises it again unless the result is true. At the end, the *exception table* lists which instruction ranges jump to that path. So a `with` block costs nothing extra to protect while no exception occurs.

</details>

---

## 6. Self-check

1. Describe the pipeline from source file to execution.
2. Why does Python need *both* refcounting and a cycle collector?
3. Why is the GC generational, and what is the generational hypothesis?
4. Why does the GC only track containers?
5. What is pymalloc and what size threshold does it handle?
6. Why might RSS stay high after freeing lots of objects?
7. Three causes of unintentional retention in Python.
8. What does `tracemalloc.compare_to` give you?
9. Why has `sys.getrefcount` traditionally been one too high, and why can't you rely on that since 3.14?
10. What is `gc.freeze()` for?
11. What changed in the 3.11 interpreter, and what's the status of the JIT and the free-threaded build in 3.14 and 3.15?
12. `b = a; b.append(1)` changes `a` — but `b = b + [1]` doesn't. Why?
13. What is a weak reference for, and which objects can't have one?
14. Why is `sys.getsizeof(my_list)` misleading?
15. Explain the cycle-detection algorithm in four steps. Why does a count of zero after the subtraction not mean "garbage"?
16. Why should you not close a database connection in `__del__`?
17. Why is `append` O(1) on average and `insert(0, x)` O(n)?
18. How does a dict find a key, and why must keys be hashable and stable?
19. `a is b` is `True` for two equal integers in a script and `False` in the REPL. How is that possible?

<details markdown="1">
<summary><strong>Answers</strong></summary>

**1.** The source text is split into tokens, the tokens are parsed into an abstract syntax tree, and the tree is compiled into a code object that contains bytecode and constants. For imported modules the result is cached in `__pycache__`. The eval loop then executes the bytecode one instruction at a time, using a value stack for each running call.

**2.** Reference counting frees most objects immediately and needs no pause. But objects in a cycle hold each other's counts above zero, although no variable reaches them. Only a collector that looks at the graph can find those. The reverse choice, only a collector, would lose the immediate freeing.

**3.** The hypothesis: most objects die young. If that is true, checking the new objects often finds most of the garbage, and the many long-lived objects need not be visited each time. So objects start in generation 0 and move to 1 and 2 when they survive. Full collections are rare, and rationed by the 25 % rule.

**4.** Only an object that can hold references can be part of a cycle. An `int` or `str` can't point to anything, so reference counting is always enough for it. Leaving such objects out makes each collection much cheaper.

**5.** CPython's allocator for small objects, for requests up to 512 bytes. It takes 1 MiB arenas from the operating system, divides them into 16 KiB pools, and each pool into equal blocks. Larger requests go to the system allocator.

**6.** pymalloc returns memory only as whole arenas, and objects can't be moved. A few survivors spread over many arenas keep all of them. The free blocks are reused by Python, so this is a plateau and not a leak.

**7.** For example: a module-level dict used as a cache without a limit; `lru_cache` on a method, which keeps `self`; listeners registered and never removed. Also stored exceptions, which keep their frames, and finished asyncio tasks kept in a set.

**8.** The difference between two snapshots, grouped by source line, file or traceback: how many bytes and how many blocks were added. It shows where the surviving memory was *allocated*, not who holds it. For that you need `gc.get_referrers`.

**9.** The argument of the function call was itself a reference. Since 3.14 the interpreter can pass a local variable as a borrowed reference, without increasing the count, so inside functions the extra one may be missing.

**10.** It moves all current objects to a permanent generation that the collector skips. Call it before forking worker processes. Then a collection in a worker doesn't write to the headers of all inherited objects, and the memory pages stay shared. It also makes full collections cheaper in a process with much startup data.

**11.** 3.11 added the specialising adaptive interpreter: instructions rewrite themselves for the types they observe. The JIT is experimental since 3.13; it is in the official macOS and Windows builds since 3.14, off by default, and much improved but still experimental in 3.15. The free-threaded build was experimental in 3.13 and is officially supported since 3.14. It remains a separate build; 3.15 gives it a stable ABI.

**12.** `append` changes the one list that both names point to. `b + [1]` creates a new list, and the assignment moves only the name `b`. (`b += [1]` changes the shared list, because lists implement `__iadd__` in place.)

**13.** To refer to an object without keeping it alive: caches, listener lists, back-references. Calling the reference returns the object or `None`. `int`, `str`, `tuple`, plain `list` and plain `dict` don't support it, and neither do classes with `__slots__` that omit `"__weakref__"`.

**14.** It counts only the list object and its array of 8-byte pointers. The elements are not included. A list of 100 strings of 10 kB reports less than 1 kB.

**15.** Copy each object's reference count. Subtract one for every reference that comes from inside the group. Objects still above zero are held from outside, so mark them alive. Mark everything reachable from them alive too, and free the rest. Zero only means that there is no *direct* reference from outside; a living object in the group may still point to it.

**16.** You don't control when it runs. In a cycle it waits for the collector, at shutdown it may not run at all, and exceptions in it are swallowed. The pool or the server's connection limit is exhausted long before. Use a context manager.

**17.** The array has spare places, so most appends write one pointer. When it is full, it grows by about an eighth, and the cost of copying spread over all appends is constant. `insert(0, x)` must move every existing pointer by one place, each time.

**18.** The last bits of `hash(key)` select a slot in an index table, which gives the position of the entry. The entry's hash and key are compared. On a collision, a formula gives the next slot. If the hash of a key changed after insertion, the search would start in the wrong slot and not find it.

**19.** In a script, the whole module is compiled together, and equal constants are stored once, so both names point at the same object. In the REPL each line is compiled separately. Then only the small-integer cache can make them identical (up to 256, or 1024 since 3.15). Compare values with `==`.

</details>

**Next: live coding drills (`06_coding_drills.md`), then iterators/generators/context managers and profiling (`07`, `08`).**
