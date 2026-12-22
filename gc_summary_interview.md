# CPython Garbage Collection - Senior Interview Summary

> **Where this fits.** `week2_python/05_internals_memory.md` §3 explains reference counting, cycles, generations and leaks at the level most interviews need. Read it first. This page goes one level deeper, into how CPython stores and runs its collector, for the interviewer who keeps asking "and how does it do that?".
>
> Examples were run on 64-bit CPython 3.10. The internals describe 3.15, and differences between versions are marked.

---

## Core Concepts

### Two mechanisms, one job

Suppose a web worker creates 5,000 objects per request. Nearly all are dead when the response is sent. CPython frees them with two mechanisms:

1. **Reference Counting** (primary mechanism)
    - Each object stores how many references point to it.
    - When the count reaches zero, the object is freed immediately.
    - You can read it with `sys.getrefcount(obj)`. The result is traditionally one too high, because the argument of the call is a reference too. Since 3.14 that extra one may be missing inside functions, because the interpreter can *borrow* references to local variables: it passes the pointer without changing the count.

2. **Cyclic GC** (supplementary mechanism)
    - It finds groups of objects that refer to each other but can't be reached by the program. Counting never frees them, because each keeps another's count above zero.
    - The smallest example is `container.append(container)`: a list that contains itself.

```python
import gc

gc.collect()
gc.disable()                  # no automatic collection during the experiment

normal = [1, 2]
del normal                    # count reaches zero: freed here
print("after a normal list:", gc.collect())

container: list[object] = []
container.append(container)   # the list holds a reference to itself
del container                 # the count goes from 2 to 1, not to 0
print("after a cycle:      ", gc.collect())
gc.enable()
```

```text
after a normal list: 0
after a cycle:       1
```

`gc.collect()` runs a full collection and returns the number of unreachable objects it found. For the normal list there was nothing left to do.

### Two builds, two collectors (Python 3.13+)

- **Default build**: threads are protected by the GIL (global interpreter lock), so while the collector runs, no other thread runs Python code.
- **Free-threaded build**: there is no GIL. The collector must pause all other threads during the parts in which it reads counts and references. Such a pause is called *stop-the-world*.

Both use the same basic algorithm on different data structures. Unless the text says otherwise, this page is about the default build.

---

## Memory Layout

The collector needs two things for each object it watches: a way to find it, and some space for its calculations.

### Default Build - PyGC_Head Structure

Every object starts with a reference count and a pointer to its type. For container types, CPython allocates 16 more bytes **in front** of the object, the struct `PyGC_Head`:

```text
                 ┌───────────────┐
                 │ _gc_next      │   next tracked object        PyGC_Head,
                 │ _gc_prev      │   previous tracked object    16 bytes
 the pointer ──► ├───────────────┤
 Python uses     │ ob_refcnt     │   reference count            the normal
                 │ ob_type       │   pointer to the type        object header
                 ├───────────────┤
                 │ value ...     │
                 └───────────────┘
```

- `_gc_next` and `_gc_prev` make a **doubly linked list** of all tracked objects. There is one list per generation. With links in both directions, an object can be added, removed or moved to another list by changing a few pointers, without a search. That matters because most objects are removed by reference counting, before any collection sees them.
- Code that knows nothing about the GC uses the normal pointer and never sees the 16 bytes. The collector gets from the object to its header by subtracting 16 bytes. In C this is `((PyGC_Head *)(the_object)-1)`: treat the address as a pointer to a `PyGC_Head`, and go one struct back.

You can see the cost: `sys.getsizeof` includes the extra bytes.

```python
import gc
import sys

print(sys.getsizeof([]), [].__sizeof__())      # with and without PyGC_Head
print(gc.is_tracked([]), gc.is_tracked(42), gc.is_tracked("text"))
```

```text
56 40
True False False
```

### Free-Threaded Build

Without a GIL, changing a linked list from many threads would need a lock at every allocation. So this build has no `PyGC_Head`. Instead, each object has a larger header:

```text
[ob_tid | padding | ob_mutex | ob_gc_bits | ob_ref_local | ob_ref_shared | ob_type | value ...]
```

| Field | Purpose |
|---|---|
| `ob_tid` | the thread that owns the object, usually its creator |
| `ob_mutex` | a one-byte lock for this object |
| `ob_gc_bits` | one byte of flags for the collector: tracked, finalized, alive, … |
| `ob_ref_local` | references counted by the owning thread, changed without atomic instructions |
| `ob_ref_shared` | references counted by all other threads, changed atomically |

The split count is *biased reference counting*: most objects are used only by the thread that created them, so the common case stays cheap.

To find all objects, the collector asks the memory allocator. This build uses **mimalloc**, an allocator that can list the blocks it has handed out. During a collection, when all threads are paused, `ob_tid` and `ob_ref_local` are used for the collector's own calculations.

---

## Cycle Detection Algorithm

The idea: an object that has more references than the group itself accounts for is held from outside, so it is alive. `week2_python/05_internals_memory.md` §3.2 works it through on a table. Here is how CPython does it with two lists and no extra memory.

### Key Steps

1. **Initialize**: copy the reference count of every object in the generation to a working field, `gc_ref`. It is stored in `_gc_prev`, which is not needed as a pointer during the collection. The real count is never changed.
2. **Decrement**: visit each object, and subtract 1 from the `gc_ref` of every object it points to. To learn what an object points to, the collector calls its type's `tp_traverse` function.
3. **Identify roots**: an object with `gc_ref > 0` now has a reference from outside the group.
4. **Partition**: walk the list. Move an object with `gc_ref == 0` to a second list, "tentatively unreachable".
5. **Traverse reachable**: for each object with `gc_ref > 0`, visit what it points to. If a target is in the second list, it was moved there too early: bring it back to the end of the first list and set its `gc_ref` to 1. Because it is at the end, the same walk reaches it later.
6. **Collect**: when the walk ends, whatever is still in the second list is garbage.

### The two lists at work

The graph is the one from the week 2 chapter. A variable holds `payment`. `payment` and `merchant` point to each other. `session` and `handler` point to each other, `handler` also points to `merchant`, and no variable reaches these two. This program follows steps 1–6 and prints the lists after each move:

```python
refs: dict[str, list[str]] = {
    "merchant": ["payment"],                 # created first, so first in the list
    "payment": ["merchant"],
    "session": ["handler"],
    "handler": ["session", "merchant"],
}
gc_ref = {"merchant": 2, "payment": 2, "session": 1, "handler": 1}      # step 1

for targets in refs.values():                                           # step 2
    for t in targets:
        gc_ref[t] -= 1
print("gc_ref:", gc_ref)

reachable = list(refs)
unreachable: list[str] = []
position = 0
while position < len(reachable):
    name = reachable[position]
    if gc_ref[name] == 0:                                               # step 4
        unreachable.append(reachable.pop(position))
        action = "count 0, move away"
    else:                                                               # step 5
        rescued = [t for t in refs[name] if t in unreachable]
        for t in rescued:
            unreachable.remove(t)
            reachable.append(t)
        for t in refs[name]:
            gc_ref[t] = max(gc_ref[t], 1)
        position += 1
        action = f"alive, rescues {rescued}" if rescued else "alive"
    print(f"{name:9} {action:28} {reachable} | {unreachable}")
```

```text
gc_ref: {'merchant': 0, 'payment': 1, 'session': 0, 'handler': 0}
merchant  count 0, move away           ['payment', 'session', 'handler'] | ['merchant']
payment   alive, rescues ['merchant']  ['payment', 'session', 'handler', 'merchant'] | []
session   count 0, move away           ['payment', 'handler', 'merchant'] | ['session']
handler   count 0, move away           ['payment', 'merchant'] | ['session', 'handler']
merchant  alive                        ['payment', 'merchant'] | ['session', 'handler']
```

`merchant` was moved away because its own count was zero, and came back when `payment` was visited. At the end, `session` and `handler` remain: the garbage.

This is a *breadth-first search* (visit everything at distance one, then at distance two, …), in which the list itself is the queue. It needs no recursion and no memory that grows with the number of objects. That matters, because a collection often runs when memory is short.

### Why Move Unreachable (Not Reachable)?

Most objects are alive, so it looks wasteful to move away objects that will come back. The gain comes later. Take A, B and C, created in this order, where a variable holds C, C points to B, and B points to A:

- In the first scan, A and B have `gc_ref == 0` and are moved away. C is alive and brings B back, and B brings A back. The list is now C, B, A.
- In every later scan, C comes first. When it is visited, `gc_ref` of B is set to 1 before the walk arrives at B. The same happens with A. **Nothing moves any more.**

The first scan does two moves for each such object, and all later scans do none. Moving the reachable objects instead would cost one move per object at every scan. New objects often point to older ones, so this order is common.

---

## Object Destruction Process

Finding garbage is the easy half. Destroying it is delicate, because user code runs during it: finalizers and weak reference callbacks can do anything, even make an object reachable again. So the order is fixed:

1. **Handle weak references with callbacks.** `weakref.ref(obj, callback)` asks Python to call `callback` when `obj` dies. The weak references to the garbage are cleared, and the callbacks of weak references that are themselves still reachable are called.
2. **Set aside objects with legacy finalizers.** C types that still use the old `tp_del` slot can't be destroyed safely in a cycle. They go to the list `gc.garbage`.
3. **Call finalizers** (`tp_finalize`; for Python classes this is `__del__`) and mark each object as finalized, so that it is not called twice.
4. **Handle resurrected objects.** A finalizer may have stored `self` somewhere. The cycle detection runs again on the group, and objects that became reachable are kept.
5. **Clear remaining weak references**, including those that finalizers have just created.
6. **Call `tp_clear`** on each object. It drops the references that the object holds. The cycle is now broken, counts fall to zero, and ordinary reference counting frees everything.

This shows steps 3 and 4:

```python
import gc

saved: list["Node"] = []


class Node:
    def __init__(self, name: str) -> None:
        self.name = name
        self.other: "Node | None" = None

    def __del__(self) -> None:
        print("  finalizer of", self.name)
        if self.name == "phoenix":
            saved.append(self)               # reachable again


def make_cycle(first: str, second: str) -> None:
    a, b = Node(first), Node(second)
    a.other, b.other = b, a


make_cycle("phoenix", "partner")
print("first collection")
gc.collect()
print("  survivors:", saved[0].name, "and", saved[0].other.name)

saved.clear()
print("second collection")
gc.collect()
print("  no finalizer ran again")
```

```text
first collection
  finalizer of phoenix
  finalizer of partner
  survivors: phoenix and partner
second collection
  no finalizer ran again
```

`phoenix` saved itself, and `partner` survived too, because `phoenix` points to it. In the second collection both are destroyed silently, because their finalizers had already run. The conclusion for practice: a finalizer that resurrects is a trap, and cleanup belongs in a context manager.

---

## Key Optimizations

### 1. Generational Collection (Default Build)

Scanning all objects each time would be too expensive. Most objects die young, so the collector checks young objects often.

- **Three generations**: 0 (young), 1, 2 (oldest); survivors are promoted
- Thresholds: `gc.get_threshold()` → `(2000, 10, 10)` since Python 3.13, `(700, 10, 10)` before
    - `threshold0`: collect generation 0 when allocations minus deallocations of tracked objects exceed this number
    - `threshold1`: include generation 1 after more than 10 generation-0 collections
    - `threshold2`: consider generation 2 after more than 10 generation-1 collections — and run it only if the long-lived objects awaiting a full collection exceed 25 % of all long-lived objects

**Why the 25 % rule.** Imagine loading ten million rows into a list. They all survive. If a full collection ran after every fixed number of new objects, each would scan the whole list so far, and the total work would grow with the square of its length. With the rule, the next full collection waits until the heap has grown by a quarter. Each is more expensive than the one before, but they become rarer in the same proportion, so the cost per object stays constant on average.

**Version note:** 3.14.0–3.14.4 shipped an *incremental* collector: two generations, the old one scanned in slices, to replace long pauses by many short ones. Cyclic garbage then waited longer until it was freed, and users reported strongly increased memory use in production. **3.14.5 reverted to the generational collector of 3.13, and 3.15 uses it too.** Some 2025 articles still describe the incremental one as current. Since 3.12, a collection also no longer starts in the middle of an allocation, but at the next safe point between bytecode instructions.

### 2. Reachable Object Exclusion (Free-threaded Build)

The free-threaded collector has no generations, so each collection looks at the entire heap. To make that cheaper, it starts with a "mark alive" phase. It takes objects that are certainly alive (the `sys` module, the built-ins, everything used by running functions), follows their references, and sets a flag in `ob_gc_bits` on each object it meets (`_PyGC_BITS_ALIVE`, in the function `gc_mark_alive_from_roots()`). Those objects can't be garbage, so the expensive cycle detection runs only on the rest.

This phase is skipped if `gc.freeze()` was used. Setting flags writes to the objects, and the purpose of `freeze` is to leave their memory pages untouched (see "When would you disable GC?" below).

### 3. Software Prefetch (Free-threaded Only)

Following references means jumping to unpredictable addresses. If the object is not in the CPU's cache, the processor waits for main memory, roughly a hundred times longer than for the first-level cache. A *prefetch* instruction tells the CPU: load this address, I will need it soon.

The "mark alive" phase puts each pointer it finds in a small queue and prefetches it immediately. It reads the object only when the pointer leaves the queue, and by then the data has probably arrived. This is switched on only for large heaps (more than 200,000 long-lived objects), because a small heap fits in the cache anyway. In an interview, the idea is worth one sentence: hide memory latency by asking early.

### 4. Tagged/Fat Pointers

Object addresses on a 64-bit machine are multiples of 8, so their last three bits are always `000`. CPython uses these spare bits for flags, which saves a separate field in every object:

| Flag | Stored in | Meaning |
|---|---|---|
| `_PyGC_PREV_MASK_FINALIZED` | `_gc_prev` | the finalizer has already run |
| `PREV_MASK_COLLECTING` | `_gc_prev` | the object belongs to the generation being collected and has not been visited yet |
| `NEXT_MASK_UNREACHABLE` | `_gc_next` | the object is in the "tentatively unreachable" list |

The code must remove (*mask*) these bits before it uses the value as an address. The last flag answers a question that a linked list can't: "in which list is this object?"

### 5. Delayed Untracking

A tuple of numbers and strings can never be part of a cycle, so watching it is a waste. But most tuples die within microseconds, and checking the contents of each at creation would cost more than it saves. So all tuples (except the empty one) are tracked when created, and a collection stops tracking those whose contents are all untracked:

```python
import gc

pair = tuple([1, "a"])
nested = tuple([1, []])
print("before:", gc.is_tracked(pair), gc.is_tracked(nested))
gc.collect()
print("after: ", gc.is_tracked(pair), gc.is_tracked(nested))
```

```text
before: True True
after:  False True
```

The second tuple contains a list, which could later contain the tuple, so it stays tracked. Up to 3.13, dictionaries had a similar optimisation. It was removed in 3.14, because the check at each insertion cost more than it saved. Dictionaries are now always tracked.

---

## Critical Implementation Details

### C API Requirements

If you write a container type in C, the collector depends on your cooperation:

- **`Py_TPFLAGS_HAVE_GC`**, a flag on the type: "instances have the GC header and can be tracked".
- **`tp_traverse`**, required: a function that calls a given *visit* function once for each object that yours refers to. Steps 2 and 5 of the algorithm use it. If it forgets a reference, a count stays too high and the cycle leaks. If it reports a reference that it does not own, a living object can be freed, and the process crashes.
- **`tp_clear`**, required unless cycles are impossible for this type: drops the references. A tuple has no `tp_clear`, because it is immutable; every cycle through a tuple must also contain a mutable object that can break it.

Python classes get all this automatically.

### Generational Hypothesis

> "Most objects die young"

- Young objects are collected frequently.
- Survivors are promoted to an older generation.
- Older generations are collected less and less often.

It is an observation about programs and not a law. A program that builds one huge structure is the opposite case: nearly nothing dies, and generation-0 collections find no garbage. That is when `gc.freeze()`, a higher threshold, or switching off the collector during loading helps.

### Free-threaded Differences

| | Default build | Free-threaded build |
|---|---|---|
| Finds objects through | linked lists (`PyGC_Head`) | the mimalloc heap |
| Generations | three | none: scans the entire heap every time |
| Flags stored in | spare pointer bits | `ob_gc_bits` |
| Protection from other threads | the GIL | two stop-the-world pauses |

**Why no generations?** Without linked lists, there is no cheap way to list only the young objects.

---

## Interview Key Points

### What to Emphasize

1. **Why both mechanisms?**
    - Refcounting: immediate, predictable, no pause for the usual case
    - Cyclic GC: handles only containers, catches cycles

2. **Performance characteristics**
    - Most collections only scan generation 0, so pauses stay short
    - Generational hypothesis reduces work; full collections are rationed (the 25 % rule)
    - The cost of a collection depends on the number of *tracked objects scanned*, not on the amount of garbage

3. **Common cycle sources**
    - Exception tracebacks: exception → traceback → frame → local variable that holds the exception
    - Module-level functions ↔ module dict (`f.__globals__` is the dict that holds `f`)
    - Classes: every class is in a cycle with itself, because `cls.__mro__` contains `cls`. Creating classes at run time therefore produces work for the GC.
    - Graph data structures, and parent links in trees

4. **Practical implications**
    - Use `__slots__` to avoid instance dicts when you have very many instances
    - Avoid cycles where it matters: `weakref` for back-references, explicit `close()` / context managers
    - `gc.disable()` for performance-critical sections (if no cycles are created)
    - `gc.freeze()` for long-lived objects before forking (Django, web frameworks)

5. **Debugging tools**
    - `gc.get_count()`: three counters since the last collections. The first is allocations minus deallocations; the others are how often the next younger generation was collected.
    - `gc.get_stats()`: per generation, how many collections ran and how many objects they freed. Since 3.15 also `duration` and `candidates`.
    - `gc.get_objects(generation=N)`: inspect generations
    - `gc.get_referrers(obj)`: find who references an object
    - `gc.garbage`: uncollectable objects (legacy finalizers)
    - `gc.set_debug(gc.DEBUG_STATS)`: print a line to stderr at each collection

### Measure the pauses

`gc.callbacks` is a list of functions that Python calls before and after every collection. This program measures a full collection with two million live containers, and again after `gc.freeze()`:

```python
import gc
import time
from typing import Any

started = 0.0


def timer(phase: str, info: dict[str, Any]) -> None:
    global started
    if phase == "start":
        started = time.perf_counter()
    else:
        ms = (time.perf_counter() - started) * 1000
        print(f"generation {info['generation']}: {ms:6.1f} ms, freed {info['collected']}")


gc.disable()                                   # load without automatic collections
rows = [[i] for i in range(2_000_000)]
gc.enable()

gc.callbacks.append(timer)
gc.collect()
gc.freeze()                                    # ignore everything that exists now
gc.collect()
gc.callbacks.remove(timer)
```

Output of one run (your times will differ):

```text
generation 2:   58.8 ms, freed 0
generation 2:    0.0 ms, freed 0
```

The first collection visited two million lists and freed nothing. During that time, a web worker answers no request. After `freeze` there is nearly nothing left to scan. In a real service, send the value to your metrics system instead of printing it, and compare its peaks with the slowest requests.

---

## Sample Interview Questions & Answers

**Q: Why does Python use reference counting instead of just GC?**

> Objects are freed as soon as they are no longer needed, so memory use stays close to what is really in use, and there is no pause for the normal case. It also made C extensions simple to write. The price is a small cost on every reference change, a count that must be protected between threads — a main reason for the GIL — and the need for a second mechanism for cycles. For files and locks I still use `with`; I don't rely on the count.

**Q: What's the performance impact of the GC?**

> Generational collection keeps most pauses small: most objects die young and only generation 0 is scanned often; full collections are rationed. The problem case is a process with millions of long-lived objects, where a full collection can take hundreds of milliseconds. I would measure it with `gc.callbacks` before changing anything. (3.14.0–3.14.4 tried an incremental collector; 3.14.5 reverted it.) You can `gc.disable()` if you guarantee no cycles, and `gc.freeze()` long-lived startup objects before forking workers.

**Q: How do you debug memory leaks in Python?**

> Measure first: `tracemalloc` snapshots and `compare_to` show which lines allocate the growth; `memray` for native allocations and flame graphs. Then `gc.get_referrers()` / `objgraph` to see who keeps the objects alive. Check `gc.garbage` for uncollectable objects (rare since PEP 442).

A complete run of this procedure is in `week2_python/05_internals_memory.md` §3.10.

**Q: What's the difference between `__del__` and `tp_finalize`?**

> Since Python 3.4 (PEP 442) a Python class's `__del__` *is* implemented through `tp_finalize`: objects with `__del__` inside a cycle **are** collected — the finalizer runs once, before the cycle is broken, in no guaranteed order. Only C types using the legacy `tp_del` slot end up in `gc.garbage`. Still prefer context managers: when a finalizer runs isn't guaranteed (and an object can be resurrected in it).

**Q: When would you disable GC?**

> While loading a large structure: many allocations, nothing dies, so every collection is wasted work. And in the parent of a pre-fork server. There the CPython documentation recommends `gc.disable()` early in the parent, `gc.freeze()` right before `fork()`, and `gc.enable()` in the children. I always switch it on again in a `finally`.

The reason for the second case: after `fork()`, parent and child share memory pages until one of them writes to a page, which then has to be copied (*copy-on-write*). A collection writes into the header of every object it scans, so the first full collection in each child would copy most of the shared memory. Frozen objects are not scanned. Reference counts are still written when a child uses an object, so the saving is large but not complete.

**Q: Does `gc.collect()` fix high memory use?**

> Only if the memory is held by unreachable cycles. If live references hold it, the collector must keep it, and if the objects are already free but the allocator can't return the arenas to the operating system, there is nothing left to collect. Calling it regularly "to be safe" adds full collections, the most expensive kind.

---

## Additional Resources

You don't need these to answer the questions above. They are the places where the statements on this page can be checked:

- The documentation of the `gc` module, for the public functions and the version notes.
- PEP 442, "Safe object finalization": why `__del__` in cycles is no longer a problem.
- In the CPython source: `garbage_collector.md` in the folder `InternalDocs` (the design document), `Python/gc.c` (default build), `Python/gc_free_threading.c` (free-threaded build) and `Modules/gcmodule.c` (the `gc` module).
