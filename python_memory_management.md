# Python Memory Management: A Deep Dive into CPython Internals

> **Who this is for:** Python developers who want to know what happens below the language: where objects live, when they are freed, and how to find a leak. No C knowledge is needed; every C term is explained where it appears.

`foundations/07_python_execution_model.md` §2 introduces objects, names and reference counting. The short interview version is `week2_python/05_internals_memory.md`. This document is the full reference.

The examples are complete programs. The printed results come from Python 3.10 on 64-bit Linux, and the text says where newer versions differ.

---

## Table of Contents

1. [Introduction: Python as a C Application](#1-introduction-python-as-a-c-application)
2. [The Foundation: PyObject and the Type System](#2-the-foundation-pyobject-and-the-type-system)
3. [Memory Architecture: The Multi-Tier System](#3-memory-architecture-the-multi-tier-system)
4. [Reference Counting: The Primary Cleanup Mechanism](#4-reference-counting-the-primary-cleanup-mechanism)
5. [The Garbage Collector: Breaking Reference Cycles](#5-the-garbage-collector-breaking-reference-cycles)
6. [Mutability and Immutability at the C Level](#6-mutability-and-immutability-at-the-c-level)
7. [Memory Optimizations: Interning and Caching](#7-memory-optimizations-interning-and-caching)
8. [The `__slots__` Optimization](#8-the-__slots__-optimization)
9. [Weak References: Breaking the Reference Count Grip](#9-weak-references-breaking-the-reference-count-grip)
10. [Data Structures: Performance and Memory Analysis](#10-data-structures-performance-and-memory-analysis)
11. [The Python Stack: Virtual vs Native](#11-the-python-stack-virtual-vs-native)
12. [Asynchronous Memory Management](#12-asynchronous-memory-management)
13. [Profiling and Debugging Memory](#13-profiling-and-debugging-memory)
14. [Practical Validation Scripts](#14-practical-validation-scripts)

---

## 1. Introduction: Python as a C Application

A worker process of your service uses 200 MB after start and 900 MB after a day. Is that a leak? To answer, you must know what an object costs, when it is freed, and why freed memory may still be counted for the process. All of that is decided one level below Python: in **CPython**, the standard interpreter, which is a program written in C.

Four words from C are enough for this document:

- A **struct** is a block of memory with named fields at fixed positions. Every Python object is a C struct.
- A **pointer** is the memory address of something, 8 bytes on a 64-bit machine. In this document an arrow `→` means "pointer to".
- The **heap** is the memory area for data that must outlive one function call. A C program asks for a piece with `malloc(size)` and gives it back with `free(pointer)`. If it forgets, memory leaks; if it does so too early, the program crashes.
- The **stack** is the memory area for active C function calls. It is cleaned up automatically when a function returns.

All Python objects live on the heap. A Python variable is only a name for a pointer. So after

```python
a = 10
```

there is no box called `a` that contains 10. There is an integer object somewhere on the heap, and the name `a` refers to its address. `id(a)` returns that address in CPython.

### The Mental Model Shift

| You write | What the C code does, simplified |
|---|---|
| `x = [1, 2]` | creates a list struct on the heap, stores its address under the name `x` |
| `y = x` | copies the **address** and adds 1 to the object's reference count |
| `x + y` | follows the pointer to the object's type, looks up the function for `+`, calls it |
| `len(x)` | reads one number from the struct; it doesn't count anything |
| `del x` | removes the **name** and subtracts 1 from the reference count |

This explains why Python is slower than C for the same arithmetic. Adding two C integers is one processor instruction. Adding two Python integers follows pointers, checks types, updates counters and creates a new object. It also explains the memory use: a list of a million integers is a million separate structs plus an array with a million pointers.

---

## 2. The Foundation: PyObject and the Type System

Every Python value, including functions, classes and modules, is an object. In C they all start with the same fields, so the interpreter can handle any object without knowing what it is.

### 2.1 The PyObject Structure

The common beginning, called the **header**, has two fields:

```c
typedef struct _object {
    Py_ssize_t ob_refcnt;    // reference count
    PyTypeObject *ob_type;   // pointer to the type
} PyObject;
```

| Field | Purpose |
|-------|---------|
| `ob_refcnt` | how many references to this object exist; at zero it is freed (§4) |
| `ob_type` | → the type object (`int`, `list`, your class), which says what the object can do |

`Py_ssize_t` is a signed integer of 8 bytes on a 64-bit machine. So the header needs 16 bytes, and no Python object is smaller than that. `object()` is exactly this header: `sys.getsizeof(object())` returns 16.

The struct above is the classic form, still the right picture to have in mind. Two later changes matter if you read memory directly or read the source:

- **Immortal objects (since 3.12, PEP 683).** `None`, `True`, small integers and some other objects live until the program ends. Their count holds a special large value, and the interpreter skips the counting for them. `sys.getrefcount(None)` therefore returns a huge fixed number. On 64-bit builds the count now uses only 32 of the 64 bits; since 3.14 the other half stores flags.
- **The free-threaded build** has a larger header: the ID of the owning thread, a small lock, and two counters instead of one (`week2_python/01_gil_threading_multiprocessing.md` §3 explains why). It is 32 bytes instead of 16.

### 2.2 The PyVarObject Structure

Some objects have a variable length. A tuple with three items needs more room than one with two. These types add a length field to the header:

```c
typedef struct {
    PyObject ob_base;    // the 16-byte header from above
    Py_ssize_t ob_size;  // number of items in the variable part
} PyVarObject;
```

| Type | Where the data is |
|------|-------------------|
| `tuple` | the item pointers follow directly after the header, in the same block |
| `bytes` | the bytes follow directly after the header |
| `list` | the header holds a pointer to a **second** block with the item pointers |

Why does a list need a second block? Because it can grow. If the items were stored in the same block, a growing list would have to move to a new address, and every pointer to it would be wrong. With a second block only the array moves; the list object stays where it is.

`len()` on these types is instant because it reads `ob_size`. Types with another layout keep their own length field: `str` and `dict` are not `PyVarObject`s but also store their length.

Two attributes show these sizes from Python: `__basicsize__` is the fixed part in bytes, `__itemsize__` the size of each additional item:

```python
import sys

for t in (object, float, tuple, bytes, list, dict):
    print(f"{t.__name__:7} fixed {t.__basicsize__:3}  per item {t.__itemsize__}")

print("tuple of 3:", sys.getsizeof((1, 2, 3)))
print("list of 3: ", sys.getsizeof([1, 2, 3]))
```

Output on Python 3.10, 64-bit:

```text
object  fixed  16  per item 0
float   fixed  24  per item 0
tuple   fixed  24  per item 8
bytes   fixed  33  per item 1
list    fixed  40  per item 0
dict    fixed  48  per item 0
tuple of 3: 64
list of 3:  88
```

Check the tuple: 24 fixed + 3 × 8 for the pointers = 48. `sys.getsizeof` reports 64, because it includes 16 more bytes that sit **in front of** every object the garbage collector watches (§5). For the list: 40 + 16 + the second block. Since Python 3.14 a tuple also stores its hash, so it is 8 bytes larger there.

### 2.3 The Type Object: `_typeobject` (The Object's DNA)

`ob_type` points to a `PyTypeObject`. It is a large struct, mostly a table of pointers to C functions: one for `+`, one for `len()`, one for `repr()` and so on. Each entry is called a **slot**. (These have nothing to do with `__slots__` in §8, except for the name.)

An excerpt:

```c
struct _typeobject {
    PyObject_VAR_HEAD                     // a type is an object too
    const char *tp_name;                  // "int", "list", ...
    Py_ssize_t tp_basicsize, tp_itemsize; // how much memory an instance needs

    destructor tp_dealloc;                // called when the count reaches zero
    reprfunc tp_repr;                     // __repr__
    PyNumberMethods *tp_as_number;        // table for +, -, *, ...
    PySequenceMethods *tp_as_sequence;    // table for len(), x[i], ...
    PyMappingMethods *tp_as_mapping;      // table for x[key], ...
    hashfunc tp_hash;                     // __hash__
    ternaryfunc tp_call;                  // __call__

    traverseproc tp_traverse;             // garbage collector: list my references
    inquiry tp_clear;                     // garbage collector: drop my references

    initproc tp_init;                     // __init__
    newfunc tp_new;                       // __new__
    PyTypeObject *tp_base;                // base class
    PyObject *tp_mro;                     // tuple with the method resolution order
    // ... many more
};
```

What happens for `x + y`:

1. Follow `x → ob_type → tp_as_number → nb_add`. That is the C function for adding objects of this type.
2. Call it with `x` and `y`. If it does not know the type of `y`, it returns the special value `NotImplemented`.
3. In that case try the function of `y`'s type.
4. If neither can do it, try the function for joining sequences in `tp_as_sequence`. That is how `+` works for lists, tuples and strings.
5. If there is none, raise a `TypeError`.

When you write a class with an `__add__` method, Python fills the slot with a small C function that calls your method. That is why operators look up special methods on the **type** and ignore an `__add__` that you attach to a single instance.

---

## 3. Memory Architecture: The Multi-Tier System

A Python program creates and destroys small objects all the time: a float here, a tuple there. Asking the C library for each of them would be slow, and memory would soon be full of small unusable gaps. So CPython takes memory in large pieces and divides it itself.

### 3.1 The Hierarchy Overview

```text
┌─────────────────────────────────────────────────────────────┐
│  Object creation: PyObject_New, PyObject_GC_New             │
│  "I need a list object": sets header, registers it with GC  │
├─────────────────────────────────────────────────────────────┤
│  pymalloc, the object allocator: requests up to 512 bytes   │
│  arenas (1 MiB) → pools (16 KiB) → blocks (16–512 bytes)    │
├─────────────────────────────────────────────────────────────┤
│  C library: malloc / free, for requests over 512 bytes      │
├─────────────────────────────────────────────────────────────┤
│  Operating system: hands out pages of virtual memory        │
└─────────────────────────────────────────────────────────────┘
```

(1 KiB = 1,024 bytes, 1 MiB = 1,024 KiB. The sizes are those of 64-bit builds since Python 3.10.)

### 3.2 Layer 0: Raw Memory (The OS)

The OS gives memory to a process in **pages**, usually of 4 KiB, through a **system call**, a request to the kernel that is slow compared with a normal function call. The C library's `malloc` asks the kernel for larger areas and hands out parts of them, so most calls to `malloc` don't need the kernel.

Python uses `malloc` directly for everything above 512 bytes: the content of a long string, the array of a big list, a `bytearray` of a megabyte. Very large blocks are typically requested from the kernel individually, so `free` returns them to the OS at once.

### 3.3 Layer 1: The Object Allocator (PyMalloc)

Most Python objects are small. For them CPython has its own allocator, **pymalloc**. Read it from the smallest unit to the largest.

#### Blocks (The Retail Units)

A **block** holds one object. Blocks exist in 32 fixed sizes, called **size classes**: 16, 32, 48, ... up to 512 bytes. A request is rounded up: an object of 20 bytes gets a block of 32.

Fixed sizes avoid **fragmentation**, the situation in which plenty of memory is free, but only in pieces too small to be useful. A freed 32-byte block fits the next 32-byte object exactly.

#### Pools (The Neighborhoods)

A **pool** is 16 KiB and contains blocks of only one size class. Its free blocks form a chain, a *free list*: each free block stores the address of the next free one. Taking a block means removing the first element of the chain. That is a few processor instructions, far cheaper than `malloc`.

#### Arenas (The Wholesale Warehouses)

An **arena** is 1 MiB, requested from the OS in one piece, and is divided into 64 pools (1 MiB ÷ 16 KiB). When all pools of a size class are full, Python takes an unused pool from an arena, or a new arena.

```text
┌──────────────────────── ARENA, 1 MiB ────────────────────────┐
│ pool 1    │ pool 2    │ pool 3    │ pool 4    │ ... │ pool 64 │
│ 16-byte   │ 16-byte   │ 32-byte   │ 48-byte   │     │ unused  │
│ blocks    │ blocks    │ blocks    │ blocks    │     │         │
└──────────────────────────────────────────────────────────────┘
```

**The rule that explains your memory graphs:** an arena goes back to the OS only when **all** its pools are empty. One small object that is still alive keeps a whole megabyte. The freed space is not lost, because Python reuses it for new objects. But for the OS the process still occupies it. After a peak, memory often stays at a **high-water mark**.

`sys._debugmallocstats()` prints the current arenas, pools and size classes of your interpreter to standard error. The free-threaded build uses another allocator, *mimalloc*, because pymalloc relies on the GIL. The principle (large areas, divided into pages of one size class) is similar.

### 3.4 Layer 2: The Python Heap (Object-Specific)

The top layer turns a raw block into an object. It writes the header (reference count 1, pointer to the type). If the object can contain references to others, as a list can, it registers the object with the garbage collector (§5).

Some types add another shortcut: a **free list** of dead objects. When a float, a tuple or a list object is freed, its struct may be kept for the next object of that type, so not even pymalloc is asked.

### 3.5 How the Layers Interact

For `my_list = [1, 2]`:

1. Object creation asks for the list struct: 40 bytes plus 16 for the garbage collector's fields, so 56 bytes.
2. pymalloc rounds up to the 64-byte size class and takes the first free block of a matching pool.
3. The header is written: reference count 1, type `list`.
4. A second request, 2 × 8 = 16 bytes, gets the array for the two pointers.
5. The addresses of the integer objects 1 and 2 are written into it. Those already exist (§7.1).
6. The list is registered with the garbage collector, and the name `my_list` receives its address.

### Validation Code: Observing Memory Growth

**RSS** (resident set size) is the amount of physical memory a process occupies; it is the number you see in `top` or in a container's memory graph. The library `psutil` reads it (`uv add psutil`). The program creates two million small objects and frees them in two ways:

```python
import gc

import psutil

process = psutil.Process()


def report(label: str) -> None:
    gc.collect()
    print(f"{label:38} {process.memory_info().rss / 1024**2:6.0f} MiB")


report("start")

data: list[object] = [float(i) for i in range(2_000_000)]
report("2M floats alive")
del data
report("all deleted")

data = [float(i) for i in range(2_000_000)]
survivors = data[::500]                      # keep every 500th object
del data
report(f"all deleted except {len(survivors):,}")

blob = bytearray(100 * 1024 * 1024)          # one block of 100 MiB, from malloc
report("plus one 100 MiB block")
del blob
report("block deleted")
```

One run:

```text
start                                      10 MiB
2M floats alive                            87 MiB
all deleted                                12 MiB
all deleted except 4,000                   87 MiB
plus one 100 MiB block                    187 MiB
block deleted                              87 MiB
```

- Check the second line: a float struct has 24 bytes and gets a 32-byte block. 2 million × 32 = 61 MiB, plus 15 MiB for the list's array of pointers.
- After the first deletion almost every arena is empty, so the memory goes back.
- 4,000 surviving floats need about 0.1 MiB, but they are spread over all arenas. So almost everything stays with the process. In a graph this looks like a leak, and it is none: a second round of work would reuse the space, and the number would not grow further.
- The large block never touched pymalloc and was returned at once.

**How to tell the difference in production:** a high-water mark rises with the largest request and then stays flat. A leak rises with the **number** of requests and never stops. For the first, limit the peak (process data in smaller batches) or restart workers after a number of requests (gunicorn's `--max-requests`). For the second, find the references (§13).

---

## 4. Reference Counting: The Primary Cleanup Mechanism

CPython frees most objects the moment nobody needs them. The rule is simple: every object counts the references to it. In the C source two small macros (text shortcuts of the C language) do this everywhere: `Py_INCREF(object)` adds 1, `Py_DECREF(object)` subtracts 1 and, if the result is 0, calls the type's `tp_dealloc` function, which frees the object.

The effect is **deterministic**: you know when an object dies. That is why a file is closed at once in CPython when its last reference disappears. (Use `with` anyway. Other Python implementations clean up later.)

### 4.1 When Does `ob_refcnt` Increase?

| Action | Example | Who holds the new reference |
|--------|---------|-------------|
| Assignment | `b = a` | the name `b` |
| Passing an argument | `foo(a)` | the parameter inside `foo` |
| Storing in a container | `my_list.append(a)` | the list |
| Storing in an attribute | `self.x = a` | the instance |
| Capture by a closure | an inner function uses `a` | the closure's cell |

### 4.2 When Does `ob_refcnt` Decrease?

| Action | Example | What releases the reference |
|--------|---------|-------------|
| Function returns | end of `foo` | its local variables |
| Rebinding | `a = "new"` | the name `a` |
| Deletion | `del a` | the name `a` |
| Removal from a container | `my_list.pop()`, or the container dies | the container |

`del a` does not delete an object. It deletes a name. The object dies only if that was the last reference.

### 4.3 Step-by-Step Scenarios

#### Scenario 1: Creating a New Variable

`x = [1, 2]`: a block is allocated, the header is written with count 1, and the address is stored under the name `x`. For a module-level name "stored" means an entry in the module's dictionary. For a local variable it is a numbered place in the function's frame, which is faster.

#### Scenario 2: Assigning Existing Variable to New Name

`y = x`: the address is copied and the count becomes 2. No list is copied, however large it is.

#### Scenario 3: Passing a Variable to a Function

```python
def add_fee(amount: int, log: list[int]) -> None:
    amount += 1          # creates a new int, rebinds the local name
    log.append(amount)   # changes the caller's list


balance, history = 1000, []
add_fee(balance, history)
print(balance, history)
```

```text
1000 [1001]
```

The function receives the two addresses. `amount += 1` cannot change the integer, so it makes the local name point to a new one; the caller's `balance` is unaffected. `log.append` follows the address and changes the object that the caller also sees.

#### Scenario 4: Passing a Generated Variable

`foo(list(range(3)))`: the list has no name in the caller. During the call the only references are temporary ones and the parameter. When `foo` returns, the count reaches 0 and the list is freed before the next line runs.

### 4.4 State Change Summary

| Statement | Change of the count | `id()` |
|----------|-------------------|--------|
| `x = [1]` | new object, 1 | new |
| `y = x` | +1 | same object |
| `x = x + [2]` | old object −1; new object 1 | changed |
| `x.append(3)` | the list: none; the object 3: +1 | same |
| `foo(x)` | +1 during the call, −1 afterwards | same |

### Validation Code: Observing Reference Counts

`sys.getrefcount(obj)` shows the count, but passing the object to it adds a reference itself (since Python 3.14 not always, if the object is held by a local variable of a function). To see the real value, read the header directly. `ctypes` is a standard module that can interpret a memory address as a C type. The count is in the first 4 bytes (on little-endian 64-bit machines, which means practically all current ones; not on the free-threaded build):

```python
import ctypes


def refcount(address: int) -> int:
    return ctypes.c_uint32.from_address(address).value


payment = ["CHF", 100]
address = id(payment)
print("created:         ", refcount(address))

alias = payment
print("alias = payment: ", refcount(address))

batch = [payment, payment]
print("twice in a list: ", refcount(address))

del batch
print("list deleted:    ", refcount(address))

alias = None
print("alias rebound:   ", refcount(address))
```

```text
created:          1
alias = payment:  2
twice in a list:  4
list deleted:     2
alias rebound:    1
```

The function takes an address and not the object, so the measurement itself adds no reference. Never read an address whose object is already dead: the memory may hold something else.

**What reference counting costs:** every assignment writes to the object's memory. In a server that forks workers this has a visible effect. After `fork`, parent and child share memory pages until one of them writes (*copy-on-write*). Reading a Python object writes its counter, so shared pages are copied little by little. Immortal objects (§2.1) avoid that for the most used constants.

---

## 5. The Garbage Collector: Breaking Reference Cycles

Reference counting has one blind spot: objects that refer to each other. For them CPython has a second mechanism, the **cyclic garbage collector** (GC). When people talk about "Python's garbage collector", they usually mean only this part.

### 5.1 The Problem: Reference Cycles

```python
class Order: ...
class Invoice: ...


order, invoice = Order(), Invoice()
order.invoice = invoice      # order  → invoice
invoice.order = order        # invoice → order
del order, invoice           # both names are gone
```

```text
before del:   name order ──▶ [Order] ⇄ [Invoice] ◀── name invoice     counts 2 and 2
after del:                   [Order] ⇄ [Invoice]                      counts 1 and 1
```

No part of the program can reach the two objects any more, but each still has count 1, from the other. Reference counting alone would keep them forever.

Cycles are common in real code: parent and child nodes, an object that stores its own bound method as a callback, a caught exception kept in a variable (the exception refers to its traceback, the traceback to the function's local variables, and one of them is the exception).

### 5.2 The Solution: Generational Garbage Collector

The GC looks only at objects that can contain references, called **containers**: lists, dicts, tuples, instances of your classes, functions. A string or an integer can never be part of a cycle and is not registered.

#### The Cycle Detection Algorithm

The idea: *if all references to a group of objects come from inside the group, nobody outside can reach it.*

1. **Copy** the reference count of every examined object into a temporary field.
2. **Subtract** 1 from the temporary count for every reference that comes from another examined object. What remains is the number of references from **outside**.
3. **Mark:** objects with a remainder above 0 are reachable from outside. Everything they refer to, directly or indirectly, is reachable too, even if its own remainder is 0.
4. **Collect** the rest: call finalizers (§5.5), then `tp_clear` on each object, which drops its references. The counts fall to 0, and normal reference counting frees the memory.

Step 3 is the one that people forget. The same algorithm in Python, on a small graph with a cycle that is alive (A, B) and one that is dead (C, D):

```python
refs = {"A": ["B"], "B": ["A"], "C": ["D"], "D": ["C"]}    # who refers to whom
count = {"A": 2, "B": 1, "C": 1, "D": 1}                   # A is also held by a variable

outside = dict(count)                       # 1. copy
for source in refs:                         # 2. subtract internal references
    for target in refs[source]:
        outside[target] -= 1
print("references from outside:", outside)

reachable: set[str] = set()                 # 3. mark from the roots
todo = [name for name, n in outside.items() if n > 0]
while todo:
    name = todo.pop()
    if name not in reachable:
        reachable.add(name)
        todo.extend(refs[name])
print("reachable:", sorted(reachable))
print("garbage:  ", sorted(set(refs) - reachable))   # 4. collect these
```

```text
references from outside: {'A': 1, 'B': 0, 'C': 0, 'D': 0}
reachable: ['A', 'B']
garbage:   ['C', 'D']
```

B has remainder 0 but survives, because A reaches it.

#### The Three Generations

Examining every object each time would be expensive. The GC relies on an observation: most objects die young. So it sorts them into three **generations** and examines the young ones often:

| Generation | Contains | Examined when |
|---|---|---|
| 0 | new objects | allocations minus deallocations of containers exceed a threshold: 2,000 since Python 3.13, 700 before |
| 1 | survivors of one examination | generation 0 has been examined more than 10 times |
| 2 | survivors of two | generation 1 has been examined more than 10 times **and** the objects that arrived since the last full collection exceed 25% of the old ones |

The 25% rule prevents a trap. A full collection takes time proportional to all living objects. If a program builds a list of ten million objects and a full collection ran after every fixed number of allocations, the total work would grow with the square of the size.

**Version note.** Python 3.14.0 to 3.14.4 shipped a different, *incremental* collector, which examined the old objects in small slices. After reports of high memory use in production it was taken back: 3.14.5 and 3.15 use the three generations again. Articles from 2025 may still describe the incremental one as current. The free-threaded build has its own collector: it stops all threads and examines everything, without generations.

### 5.3 GC Support in Type Objects

How does the GC know what an object refers to? Each container type provides two C functions, already seen in §2.3:

- `tp_traverse` calls a given function for every object it refers to. Steps 1 to 3 use it.
- `tp_clear` drops those references. Step 4 uses it.

The GC keeps its own bookkeeping in 16 bytes **in front of** each container: two pointers that link the objects of one generation into a list. Those are the extra 16 bytes that `sys.getsizeof` reported in §2.2. A C extension that defines a container and forgets these functions leaks every cycle through it.

### 5.4 Controlling the GC

```python
import gc
import time

print("enabled:", gc.isenabled(), "| thresholds:", gc.get_threshold())


def on_gc(phase: str, info: dict[str, int]) -> None:
    global started
    if phase == "start":
        started = time.perf_counter()
    else:
        ms = (time.perf_counter() - started) * 1000
        print(f"generation {info['generation']}: {info['collected']} collected, {ms:.0f} ms")


started = 0.0
keep = [[i] for i in range(1_000_000)]     # a million long-lived containers
gc.callbacks.append(on_gc)
gc.collect()                               # a full collection
gc.freeze()                                # stop examining what exists now
gc.collect()
gc.callbacks.remove(on_gc)
```

One run on Python 3.10:

```text
enabled: True | thresholds: (700, 10, 10)
generation 2: 0 collected, 31 ms
generation 2: 0 collected, 0 ms
```

- `gc.get_threshold()` prints `(2000, 10, 10)` on current versions.
- `gc.collect()` runs a full collection now and returns the number of unreachable objects it found.
- `gc.callbacks` is a list of functions called before and after each collection. This is how you measure GC pauses in production. The pause above, with a million containers, hits whatever request runs at that moment.
- `gc.freeze()` moves all existing objects to a permanent generation that is never examined. The documented recipe for a server that forks workers: `gc.disable()` early in the parent, `gc.freeze()` just before `fork`, `gc.enable()` in each child. The children then don't touch the old objects during collections, so more memory stays shared.
- `gc.disable()` turns automatic collection off. Reference counting continues. It is a valid choice for a short script or a batch job that creates no cycles; in a long-running service, any cycle would then leak.

### Validation Code: Observing Cycle Collection

```python
import gc


class Node:
    def __init__(self, name: str) -> None:
        self.name = name
        self.other: "Node | None" = None

    def __del__(self) -> None:
        print("  freed:", self.name)


gc.disable()                      # so that the timing is under our control
print("without a cycle")
single = Node("single")
del single

print("with a cycle")
a, b = Node("a"), Node("b")
a.other, b.other = b, a
del a, b
print("  names deleted, nothing freed yet")
print("  collect() found", gc.collect(), "unreachable objects")
```

Output on Python 3.10:

```text
without a cycle
  freed: single
with a cycle
  names deleted, nothing freed yet
  freed: a
  freed: b
  collect() found 4 unreachable objects
```

Four objects, because in 3.10 each instance has a separate attribute dictionary. Since Python 3.11 that dictionary is usually not created (§8.1), so newer versions report fewer.

### 5.5 The `__del__` Trap

`__del__` is a **finalizer**: a method that Python calls before an object is freed. It looks like a good place to close a connection. It isn't, for four reasons:

- You don't control **when** it runs. If the object is part of a cycle, it waits for the GC.
- It may not run at all when the interpreter exits.
- An exception inside it is printed and then ignored.
- It can store `self` somewhere and bring the object back to life (*resurrection*).

One old problem is solved. Before Python 3.4 a cycle that contained an object with `__del__` was never collected, because no safe order was known; such objects ended in the list `gc.garbage`. PEP 442 changed this: the GC first calls all finalizers of the cycle, checks whether something was resurrected, and then frees the objects.

Use a context manager (`with`) for cleanup that must happen at a certain moment. Use `weakref.finalize` (§9.12) as a safety net for objects that somebody forgot to close.

---

## 6. Mutability and Immutability at the C Level

An object is **immutable** if its value cannot change after creation. In C terms: no function of its type writes to the value part of the struct. An object is **mutable** if such functions exist, like `list.append`.

### 6.1 Immutable Objects (`int`, `str`, `tuple`, `frozenset`, `bytes`)

"Changing" an immutable object means creating a new one and letting the name point to it. The old object loses a reference. Python 3.15 adds an immutable dictionary to the built-in types, `frozendict`.

### 6.2 Mutable Objects (`list`, `dict`, `set`, `bytearray`)

The object stays at its address, and its content changes. Everybody who holds a reference sees the change.

The operator `+=` hides this difference, because it does one or the other depending on the type:

```python
def same_object_after_iadd(x: object, y: object) -> bool:
    before = id(x)
    x += y                      # type: ignore[operator]
    return id(x) == before


print("list: ", same_object_after_iadd([1, 2], [3]))
print("tuple:", same_object_after_iadd((1, 2), (3,)))
print("int:  ", same_object_after_iadd(1000, 1))
```

```text
list:  True
tuple: False
int:   False
```

For a list, `x += y` calls `__iadd__`, which extends the list in place. Tuples and integers have no such method, so Python computes `x + y` and rebinds the name.

### 6.3 Memory Layout Differences

#### Tuple (Immutable, Inline Storage)

```text
┌──────────────────────────────┐
│ reference count              │
│ type → tuple                 │
│ size: 3                      │
├──────────────────────────────┤
│ [0] → int 1                  │   one block: header and item
│ [1] → int 2                  │   pointers together
│ [2] → int 3                  │
└──────────────────────────────┘
```

#### List (Mutable, External Storage)

```text
┌──────────────────────────────┐        ┌──────────────────┐
│ reference count              │   ┌───▶│ [0] → int 1      │
│ type → list                  │   │    │ [1] → int 2      │
│ size: 3                      │   │    │ [2] → int 3      │
│ items ───────────────────────┼───┘    │ [3] reserve      │
│ allocated: 4                 │        └──────────────────┘
└──────────────────────────────┘         second block, can move
```

A tuple is immutable in the sense that its pointers are fixed. The objects behind them may still change: `t = ([],)` followed by `t[0].append(1)` works.

### 6.4 Performance Implications

| Aspect | Tuple | List |
|--------|-------|------|
| Memory blocks | 1 | 2 |
| Size of the array | exact | with reserve for growth |
| Steps to read item *i* | object → item | object → array → item |
| A literal of constants, `(1, 2, 3)` | created once at compile time, then reused | created anew each time |
| Can be a dict key | yes, if its items are hashable | no |

**Why the reserve?** If a list had to move to a bigger block at every `append`, adding *n* items would copy 1 + 2 + 3 + ... items, which grows with n². CPython therefore reserves about one eighth more than needed. Moves become rare, and the average cost of an append stays constant. This is called **amortized** constant time: a few expensive operations are paid for by many cheap ones.

Choose by meaning first: a tuple for a fixed record, a list for a collection that changes. The memory difference matters only for millions of objects.

### Validation Code: Observing Mutability

```python
import sys

t = (1, 2, 3, 4, 5)
print("tuple of 5:", sys.getsizeof(t), "bytes, list of 5:", sys.getsizeof([*t]), "bytes")

numbers: list[int] = []
capacity = -1
for i in range(40):
    numbers.append(i)
    room = (sys.getsizeof(numbers) - sys.getsizeof([])) // 8     # 8 bytes per pointer
    if room != capacity:
        print(f"length {len(numbers):2}: room for {room}")
        capacity = room
```

Output on Python 3.10:

```text
tuple of 5: 80 bytes, list of 5: 104 bytes
length  1: room for 4
length  5: room for 8
length  9: room for 16
length 17: room for 24
length 25: room for 32
length 33: room for 40
```

40 appends caused only six allocations. For longer lists the steps grow with the length.

---

## 7. Memory Optimizations: Interning and Caching

If a value is immutable, two users can share one object without noticing. CPython uses this in several places. The practical consequence for you is one rule: **compare values with `==`, never with `is`** (except for `None` and other deliberate single objects). `is` asks "the same object?", and the answer depends on these optimizations.

### 7.1 Small Integer Caching

At startup CPython creates the integers from **−5 to 256** once (up to **1024 since Python 3.15**). Every calculation with a result in this range returns the existing object. These numbers appear constantly as counters, indexes and byte values.

```python
def is_shared(n: int) -> bool:
    return int(str(n)) is int(str(n))        # two integers created at run time


for n in (-6, -5, 256, 257):
    print(n, is_shared(n))
```

Output on Python 3.10 (3.15 also prints `True` for 257):

```text
-6 False
-5 True
256 True
257 False
```

Why the detour through `str`? Because the **compiler** has its own optimization. Equal constants in the same function or file are stored once:

```python
c = 1000
d = 1000
print(c is d)                 # one constant in the compiled file
print(c is int("1000"))       # created at run time
```

```text
True
False
```

If you type the first two lines separately in the interactive interpreter, `c is d` is `False`, because each line is compiled on its own. That is the source of many confusing articles.

### 7.2 String Interning

**Interning** means keeping one shared copy of equal strings in a table. CPython interns names (of variables, attributes, functions), and string constants that look like names: letters, digits and underscores only.

The benefit is speed. Attribute access is a dictionary lookup with a string key. If the stored key and the searched key are the same object, no characters need to be compared.

`sys.intern(text)` does it on request. It helps when you load millions of records in which the same strings repeat, for example currency codes:

```python
import sys

row = "CHF;100"
first, second = row.split(";")[0], row.split(";")[0]
print("two strings from input:", first is second)
print("after sys.intern:      ", sys.intern(first) is sys.intern(second))
```

```text
two strings from input: False
after sys.intern:       True
```

With 10 million rows and 5 currencies, that is 5 string objects instead of 10 million (about 52 bytes each on 3.10).

### 7.3 Empty Container Singletons

There is only one empty tuple: `() is tuple()` is `True`. The empty string and the 256 one-character strings of the Latin-1 character set are also shared. Mutable containers can never be shared: `[] is []` is `False`, because a change to one would appear in the other. The empty `frozenset` was a shared object in older versions but no longer is since Python 3.10. Another reason not to rely on `is`.

### 7.4 `is` vs `==`

| Operator | Question | What it does |
|---|---|---|
| `is` | the same object? | compares two addresses |
| `==` | the same value? | calls the type's comparison function, `__eq__` |

For `None`, write `x is None`. There is exactly one `None`, and a class can define `__eq__` in a way that makes `x == None` return something unexpected (a NumPy array returns an array).

### Validation Code: Interning and Caching

The saving measured. `tracemalloc` (explained in §13.1) counts the memory that Python allocates:

```python
import sys
import tracemalloc


def load(intern: bool) -> list[str]:
    rows = (f"CHF;{i}" for i in range(200_000))
    codes = (row.split(";")[0] for row in rows)
    return [sys.intern(code) if intern else code for code in codes]


for intern in (False, True):
    tracemalloc.start()
    currencies = load(intern)
    print(f"intern={intern!s:5} {tracemalloc.get_traced_memory()[0] / 1024**2:5.1f} MiB")
    tracemalloc.stop()
    del currencies
```

```text
intern=False  11.5 MiB
intern=True    1.5 MiB
```

What remains in the second case is the list itself: 200,000 pointers of 8 bytes.

---

## 8. The `__slots__` Optimization

A service holds two million `Position` objects in memory. Each has three attributes. Where do the attributes live, and can that be cheaper?

### 8.1 The Problem with `__dict__`

By default every instance can get new attributes at any time: `obj.anything = 1` works. So Python cannot know in advance how much room an instance needs. The classic solution is a dictionary per instance, `obj.__dict__`.

A dictionary is a big structure: 64 bytes when empty, over 100 with a few entries. CPython has reduced this cost in several steps:

- **Key sharing** (since 3.3): instances of one class store the attribute **names** once, in the class. Each instance stores only the values.
- **No dictionary until it is needed** (since 3.11): the values sit in a small array, and a real dictionary is created only if somebody asks for `obj.__dict__` (or uses `vars(obj)`). Since 3.13 this array is normally part of the object's own memory block (*inline values*).

So the gain from `__slots__` is smaller today than in older articles, but it is still there.

### 8.2 How `__slots__` Works

`__slots__` is a promise: instances have exactly these attributes.

```python
class Position:
    __slots__ = ("account", "amount", "currency")

    def __init__(self, account: int, amount: int, currency: str) -> None:
        self.account = account
        self.amount = amount
        self.currency = currency


p = Position(1, 100, "CHF")
print(hasattr(p, "__dict__"))
try:
    p.amuont = 200                     # a typing mistake
except AttributeError as error:
    print("AttributeError:", error)
```

```text
False
AttributeError: 'Position' object has no attribute 'amuont'
```

Python now knows the size. It gives each instance one 8-byte pointer per name, at a fixed place in the struct, and no `__dict__`. The second effect is that spelling mistakes in assignments become errors.

### 8.3 Why `__slots__` is Faster

For each name, Python puts a **member descriptor** into the class: a small object that knows the distance of this attribute from the start of the struct. (A descriptor is an object that defines what happens on attribute access; see `python_metaclass_and_lazy_evaluation.md`, Part 5.) Reading `p.amount` means "address of p, plus 24 bytes, read the pointer". No hash table is needed.

Reading from a normal instance used to be clearly slower. Since Python 3.11 the interpreter remembers, for each place in the code, where it found the attribute last time (the *specializing adaptive interpreter*). Then both variants need about the same time. **Use `__slots__` for memory, not for speed.**

### 8.4 Memory Layout Comparison

#### Standard Object

```text
┌───────────────────┐        ┌──────────────────────┐
│ GC fields    16 B │   ┌───▶│ __dict__ or inline   │
│ header       16 B │   │    │ values: → 1, → 100,  │
│ attributes ───────┼───┘    │ → "CHF"              │
│ weak references   │        └──────────────────────┘
└───────────────────┘
```

#### Slotted Object

```text
┌───────────────────┐
│ GC fields    16 B │
│ header       16 B │
│ account  → 1      │
│ amount   → 100    │
│ currency → "CHF"  │
└───────────────────┘   16 + 16 + 3 × 8 = 56 bytes
```

### 8.5 Limitations and Gotchas

| Limitation | Explanation |
|------------|-------------|
| **Fixed attributes** | a new attribute raises `AttributeError`. `functools.cached_property` also fails, because it stores its result in `__dict__` |
| **No weak references** | add `"__weakref__"` to the slots if you need them (§9.3) |
| **Inheritance** | every class in the chain must define `__slots__`. If a subclass doesn't, its instances have a `__dict__` again |
| **Multiple inheritance** | two base classes that both have non-empty slots cannot be combined (`TypeError: multiple bases have instance lay-out conflict`) |
| **No default values in the class** | `__slots__ = ("x",)` together with `x = 0` in the class body raises `ValueError`; both want the same name |
| **Variable-size types** | subclasses of `int` and `bytes` cannot have non-empty slots, because the variable part leaves no fixed place. For `tuple` this became possible in Python 3.15 |

### 8.6 Modern Python: `@dataclass(slots=True)`

Since Python 3.10 a dataclass writes the slots for you, and default values work, because the decorator builds a new class:

```python
from dataclasses import dataclass


@dataclass(slots=True)
class Money:
    amount: int
    currency: str = "CHF"


print(Money(100), Money.__slots__)
```

```text
Money(amount=100, currency='CHF') ('amount', 'currency')
```

### 8.7 When to Use `__slots__`

| Situation | Recommendation |
|----------|----------------|
| hundreds of thousands of small instances | yes, measure the saving |
| small value objects as dataclasses | `slots=True` is a cheap default |
| a few hundred instances | no measurable effect |
| classes that need attributes added at run time, many ORM models | no |
| millions of numbers | better: an `array.array` or NumPy array, which stores raw numbers without one object per value |

### Validation Code: `__slots__` Performance

```python
import tracemalloc
from dataclasses import dataclass


@dataclass
class Normal:
    account: int
    amount: int
    currency: str


@dataclass(slots=True)
class Slotted:
    account: int
    amount: int
    currency: str


def bytes_per_instance(cls: type, n: int = 100_000) -> float:
    rows: list[object] = [None] * n
    tracemalloc.start()
    for i in range(n):
        rows[i] = cls(1, 100, "CHF")
    used = tracemalloc.get_traced_memory()[0]
    tracemalloc.stop()
    return used / n


for cls in (Normal, Slotted):
    print(f"{cls.__name__:8} {bytes_per_instance(cls):4.0f} bytes per instance")
```

Output on Python 3.10. On newer versions the first number is smaller; run it on yours:

```text
Normal    152 bytes per instance
Slotted    56 bytes per instance
```

Measuring many real instances is more reliable than adding up `sys.getsizeof` values, because asking for `obj.__dict__` creates the dictionary that you want to measure.

---

## 9. Weak References: Breaking the Reference Count Grip

Sometimes you want to know an object without keeping it alive. A cache should not prevent its entries from being freed. A child node wants to know its parent, but should not own it.

### 9.1 What is a Weak Reference?

A **weak reference** points to an object but is not counted. Normal references are called *strong* in this context.

| Kind | Reference count | Keeps the object alive? |
|---------------|----------------------|-----------------|
| strong, `b = a` | +1 | yes |
| weak, `r = weakref.ref(a)` | unchanged | no |

`r` is itself a small object. Call it, `r()`, to get the target, or `None` if the target is dead.

### 9.2 Weak References at the C Level

When an object is freed, how does the weak reference learn about it? The object keeps the head of a list of all weak references that point to it. In a Python class this field is visible as `__weakref__`. When the strong count reaches 0:

1. Python goes through that list and marks each weak reference as dead. From now on they return `None`.
2. It calls their callbacks, if any (§9.7).
3. It frees the object.

So a weak reference can never lead to freed memory.

### 9.3 The `__weakref__` Slot and `__slots__`

The list head needs a place in the object. Normal classes have one. A class with `__slots__` has only what you list, so you must ask for it:

```python
import weakref


class Without:
    __slots__ = ("x",)


class With:
    __slots__ = ("x", "__weakref__")


target = With()
print(weakref.ref(target)() is target)
try:
    weakref.ref(Without())
except TypeError as error:
    print("TypeError:", error)
```

```text
True
TypeError: cannot create weak reference to 'Without' object
```

With a dataclass, write `@dataclass(slots=True, weakref_slot=True)` (Python 3.11 or later).

### 9.4 Memory Layout with `__weakref__`

It costs one more pointer: 8 bytes per instance, empty until the first weak reference is created.

### 9.5 Types That Support Weak References

| Type | Weak reference possible? |
|------|-----------------|
| instances of your classes, functions, classes, generators | yes |
| `set`, `frozenset`, `collections.deque` | yes |
| `list`, `dict` | no, but a subclass works: `class Rows(list): pass` |
| `int`, `str`, `tuple`, `bytes`, `float`, `None` | no |

The missing types are those that exist in huge numbers. Eight bytes more in every list or string would cost memory in every program, for a feature that few need there.

### 9.6 Basic Weak Reference Usage

```python
import weakref


class Report: ...


report = Report()
ref = weakref.ref(report)
print("alive:", ref() is report)
del report
print("after del:", ref())
```

```text
alive: True
after del: None
```

When you use one in real code, store the result first: `obj = ref()`, then `if obj is not None:`. The strong reference `obj` guarantees that the object doesn't disappear between the check and the use.

### 9.7 Weak Reference with Callback

`weakref.ref(obj, callback)` calls `callback(ref)` when the object dies. The callback receives the weak reference, which is already dead, so it cannot look at the object any more. You rarely need this directly; `weakref.finalize` (§9.12) is the comfortable form.

### 9.8 Common Use Case 1: Caching with `WeakValueDictionary`

A normal dictionary used as a cache keeps every entry forever: a memory leak by design. A `WeakValueDictionary` holds its **values** weakly. An entry disappears when nobody else uses the value.

```python
import weakref


class Template:
    def __init__(self, name: str) -> None:
        print("  loading", name)
        self.name = name


cache: weakref.WeakValueDictionary[str, Template] = weakref.WeakValueDictionary()


def get_template(name: str) -> Template:
    template = cache.get(name)          # one step: result or None
    if template is None:
        template = Template(name)
        cache[name] = template
    return template


first = get_template("invoice")
second = get_template("invoice")
print("same object:", first is second, "| entries:", len(cache))
del first, second
print("after del, entries:", len(cache))
```

```text
  loading invoice
same object: True | entries: 1
after del, entries: 0
```

Use `cache.get(name)` and not `if name in cache: return cache[name]`. Between the check and the access the entry could vanish.

This avoids **duplicates** of objects that are in use. It is not a cache that saves work for later requests, because an unused entry is gone at once. For that, use `functools.lru_cache(maxsize=...)`, which keeps the most recently used results.

`WeakKeyDictionary` is the counterpart: it attaches extra data to objects you don't own, and drops the data when the object dies.

### 9.9 Common Use Case 2: Observer Pattern (Preventing Memory Leaks)

In the **observer pattern** an object (the subject) keeps a list of callbacks and calls them when something happens. With strong references, every registered object lives as long as the subject. If you forget to unregister, that is a leak.

There is a trap. `logger.on_event` creates a **new** bound-method object each time you write it (a small object that joins the function and the instance). A plain `weakref.ref(logger.on_event)` is therefore dead at once. `weakref.WeakMethod` solves this: it refers weakly to the instance and builds the method again when needed.

```python
import weakref
from collections.abc import Callable


class Payments:
    def __init__(self) -> None:
        self._observers: list[weakref.WeakMethod[Callable[[int], None]]] = []

    def subscribe(self, method: Callable[[int], None]) -> None:
        self._observers.append(weakref.WeakMethod(method))

    def settled(self, amount: int) -> None:
        for ref in list(self._observers):
            method = ref()
            if method is None:
                self._observers.remove(ref)      # the observer is dead
            else:
                method(amount)


class Audit:
    def record(self, amount: int) -> None:
        print("audit:", amount)


payments, audit = Payments(), Audit()
print("plain weakref to a method:", weakref.ref(audit.record)())
payments.subscribe(audit.record)
payments.settled(100)
del audit
payments.settled(200)
print("observers left:", len(payments._observers))
```

```text
plain weakref to a method: None
audit: 100
observers left: 0
```

### 9.10 Common Use Case 3: Breaking Circular References

In a tree the parent owns its children, and each child knows its parent. If both references are strong, every parent-child pair is a cycle and must wait for the GC (§5.1). Make the reference that expresses "knows" weak and keep the one that expresses "owns" strong:

```python
import gc
import weakref


class Node:
    def __init__(self, name: str, parent: "Node | None" = None) -> None:
        self.name = name
        self.children: list[Node] = []                       # owns: strong
        self._parent = weakref.ref(parent) if parent else None   # knows: weak
        if parent:
            parent.children.append(self)

    @property
    def parent(self) -> "Node | None":
        return self._parent() if self._parent else None

    def __del__(self) -> None:
        print("  freed:", self.name)


gc.disable()                        # prove that the GC is not needed
root = Node("root")
leaf = Node("leaf", parent=root)
print("parent of leaf:", leaf.parent.name if leaf.parent else None)
del leaf
print("delete root")
del root
```

```text
parent of leaf: root
delete root
  freed: root
  freed: leaf
```

The cost of this design: somebody must hold the root. If only the leaf is kept, `leaf.parent` becomes `None`.

### 9.11 Custom Interning Pattern with Weak References

The `WeakValueDictionary` of §9.8 also gives you your own interning (§7.2) for immutable value objects, for example `Currency("CHF")`. The class keeps a `WeakValueDictionary` from code to object, and its `__new__` method first looks there: it returns the existing object, or creates one and stores it. Equal values then share one object, and unused ones disappear.

The check stands in `__new__`, which creates the object and may return an existing one instead. `__init__` would be too late, because the object already exists when it runs. In a program with several threads, put a lock around the check and the insertion.

### 9.12 `weakref.finalize()`: Safe Cleanup

`weakref.finalize(obj, func, *args)` calls `func(*args)` when `obj` dies, or at the latest when the interpreter exits normally. It runs at most once. It avoids the problems of `__del__` (§5.5), because `func` runs outside the object and never sees it.

```python
import os
import tempfile
import weakref


class Export:
    def __init__(self) -> None:
        handle, self.path = tempfile.mkstemp()
        os.close(handle)
        self.close = weakref.finalize(self, os.unlink, self.path)


export = Export()
path = export.path
print("file exists:", os.path.exists(path))
del export
print("after del:  ", os.path.exists(path))

export = Export()
export.close()                              # explicit, does not wait for the object's death
print("closed, still active:", export.close.alive)
```

```text
file exists: True
after del:   False
closed, still active: False
```

⚠️ Pass only what the cleanup needs, here the path. If you pass `self` or a bound method of `self`, the finalizer holds a strong reference, and the object never dies.

### 9.13 Weak References Performance Considerations

A weak reference is an object of its own (72 bytes on Python 3.10), and reading through it costs a function call. That is irrelevant for a cache or a tree with thousands of nodes. For millions of tiny objects it can cost more memory than the objects themselves. Then store an ID or an index instead of a reference.

| Situation | Recommendation |
|----------|----------------|
| avoid duplicates of large objects in use | `WeakValueDictionary` |
| callbacks registered by objects with a shorter life | `WeakMethod` |
| child knows parent | weak reference to the parent |
| cache that must save work | `lru_cache` with a limit, not a weak dictionary |
| release a file or a connection at a certain moment | a context manager; `finalize` only as a safety net |

### Validation Code: Weak References

Exercise: predict the four lines before you run this.

```python
import weakref


class Thing: ...


x = Thing()
y = x
r = weakref.ref(x)
print(r() is y)
del x
print(r() is None)
z = r()
del y
print(r() is None)
z = None
print(r() is None)
```

<details markdown="1">
<summary><strong>Solution</strong></summary>

It prints `True`, `False`, `False`, `True`.

After `del x` the name `y` still holds the object. `z = r()` creates a **new strong** reference, so `del y` doesn't kill it either. Only when `z` is rebound does the count reach 0. The third line is the usual surprise: a variable that briefly holds the result of `r()` keeps the object alive.

</details>

---

## 10. Data Structures: Performance and Memory Analysis

With the layouts from §2 and §6 you can derive most performance facts instead of memorising them.

### 10.1 Why Some Structures Are Faster

**List or tuple for reading?** Nearly the same speed. The tuple saves one step per access and some memory.

**List or dict for searching?** `value in my_list` compares one element after the other: on average half the list. A **hash table**, the structure behind `dict` and `set`, computes where the element must be (§10.4). The price is memory: the table keeps free places and stores the hash of every key.

**String or list of characters?** A string stores its characters directly, 1, 2 or 4 bytes each, depending on the widest character in it (PEP 393). A list of characters stores an 8-byte pointer for each.

**Building a long string.** Strings are immutable, so `s += part` in a loop creates a new string each time and copies the old one: in principle quadratic time. CPython can often avoid the copy when nobody else refers to `s`, so a quick test may show no problem. That trick is not guaranteed, for example when `s` is an attribute of an object. `"".join(parts)` is always linear. Use it.

### 10.2 Time Complexity

*n* is the number of elements. O(1) means the time doesn't depend on *n*; O(n) means it grows in proportion to *n*.

| Operation | `list` | `tuple` | `dict` | `set` | `deque` |
|-----------|--------|---------|--------|-------|---------|
| read by index | O(1) | O(1) | – | – | O(1) at the ends, O(n) in the middle |
| read by key | – | – | O(1)* | – | – |
| `x in c` | O(n) | O(n) | O(1)* | O(1)* | O(n) |
| add at the end | O(1)** | – | O(1)** | O(1)** | O(1) |
| insert or remove at the front | O(n) | – | – | – | O(1) |
| remove from the middle | O(n) | – | O(1)* by key | O(1)* by value | O(n) |
| go through all | O(n) | O(n) | O(n) | O(n) | O(n) |

One star: on average; O(n) in the worst case, when many keys have the same hash. Two stars: amortized, which means occasionally O(n), when the memory block must grow (§6.4).

A `deque` (*double-ended queue*, from `collections`) is a chain of small arrays. That is why both ends are fast and the middle is not.

### 10.3 Space Complexity (64-bit Systems)

Values of `sys.getsizeof` on Python 3.10, with the differences in newer versions:

| Object | Bytes | Plus | Note |
|------|-----------|------------------|-------|
| `int` | 28 for values below 2³⁰ | 4 per further 30 bits | integers grow without limit |
| `float` | 24 | – | always 64-bit precision (a C `double`) |
| `str`, ASCII only | 49 | 1 per character | 41 since Python 3.12 |
| `list`, empty | 56 | 8 per place, including the reserve | without the elements themselves |
| `tuple`, empty | 40 | 8 per item | 48 since Python 3.14 |
| `dict`, empty | 64 | 232 with 1 to 5 entries, 360 with 6 to 10 | grows in steps; since 3.11 smaller if all keys are strings |
| `set`, empty | 216 | room for 4 elements included | grows in steps |

### 10.4 Dictionary Deep Dive

A dictionary has two arrays:

```text
index table (8 places)            entries, in insertion order
place:  0  1  2  3  4  5  6  7    0: hash, key → "CHF", value → 100
        ·  1  ·  ·  0  ·  ·  ·    1: hash, key → "EUR", value → 250
```

Reading `d["EUR"]`:

1. Compute `hash("EUR")`, a large integer. Strings remember their hash, so it is computed only once per string object.
2. Take the lowest bits of the hash as the place: with 8 places, the last 3 bits.
3. Look into the index table there. An empty place means: the key doesn't exist.
4. Otherwise compare the entry. First "the same object?", then the stored hash, and only then `==`.
5. If it is a different key (a **collision**), compute the next place with a formula that also uses the higher bits of the hash, and go to step 3.

Consequences:

- **Insertion order is kept**, because the entries array is filled from left to right. The language guarantees it since Python 3.7.
- **When the table is about two thirds full**, a larger one is built and all entries are placed again. That is the occasional expensive insertion.
- **Keys must be hashable:** they need a hash that never changes during their life. If you define `__eq__`, define a matching `__hash__`; equal objects must have equal hashes.
- **Bad hash functions** put everything in the same place, and access becomes O(n). Attackers can provoke that with chosen keys. For this reason Python mixes a random value into the hash of strings at each start, and `hash("a")` differs from run to run.

### 10.5 Choosing the Right Structure

| Need | Choice |
|------|-------------|
| ordered collection, access by position | `list` |
| fixed record | `tuple`, or a frozen dataclass with field names |
| "have I seen this ID?" | `set` |
| find by key | `dict` |
| queue: add on one side, take from the other | `collections.deque` |
| always take the smallest next | `heapq` on a list |
| millions of numbers | `array.array` or NumPy: raw numbers, 8 bytes each instead of a pointer plus an object |

### Validation Code: Performance Comparison

```python
import timeit
from collections import deque

items = list(range(10_000))
as_set = set(items)


def per_call(func, number: int) -> float:
    return timeit.timeit(func, number=number) / number * 1_000_000


print(f"9999 in list: {per_call(lambda: 9_999 in items, 1_000):8.2f} µs")
print(f"9999 in set:  {per_call(lambda: 9_999 in as_set, 100_000):8.2f} µs")

queue_list, queue_deque = list(range(100_000)), deque(range(100_000))
print(f"list.pop(0):  {per_call(lambda: queue_list.pop(0), 1_000):8.2f} µs")
print(f"popleft():    {per_call(queue_deque.popleft, 1_000):8.2f} µs")
```

One run:

```text
9999 in list:    41.54 µs
9999 in set:      0.04 µs
list.pop(0):     17.23 µs
popleft():        0.01 µs
```

`list.pop(0)` must move the 99,999 remaining pointers one place forward.

---

## 11. The Python Stack: Virtual vs Native

"Stack" means two things in a Python process. The difference explains `RecursionError`, tracebacks that keep memory alive, and how coroutines work.

### 11.1 Two Different Stacks

| Stack | What is on it | Where it lives |
|-------|----------|---------|
| **C stack** (native) | calls of C functions, including the interpreter loop itself | an area that the OS reserves per thread, typically 8 MB for the main thread on Linux |
| **Python frames** | calls of Python functions | ordinary memory managed by CPython |

### 11.2 The Python Virtual Stack (PyFrameObject)

A **frame** is the record of one running function call. It holds the local variables, the temporary values of the current expression, the code object, the position in it and a link to the caller's frame.

`sys._getframe()` returns the current frame as a Python object. Debuggers, profilers and tracebacks use the same information:

```python
import sys


def charge(amount: int) -> None:
    frame = sys._getframe()
    caller = frame.f_back
    print("function:", frame.f_code.co_name, "| locals:", sorted(frame.f_locals))
    if caller is not None:
        print("called from:", caller.f_code.co_name, caller.f_locals)


def checkout() -> None:
    order_id = 17
    charge(100)


checkout()
```

```text
function: charge | locals: ['amount', 'caller', 'frame']
called from: checkout {'order_id': 17}
```

**What changed in 3.11.** Before, every call created a full `PyFrameObject` on the heap. Now a call only writes a small record into a block of memory reserved per thread, and the `PyFrameObject` is created only if somebody asks for it, as the example does, or when a traceback is made. That is one reason why function calls became faster. Frames of generators and coroutines are stored inside the generator or coroutine object, because they must survive while the function is paused.

### 11.3 Why Python Separates Them

In C, too deep recursion runs over the end of the stack and the OS kills the process (*stack overflow*, reported as a segmentation fault). Python counts its frames instead and raises an exception that you can catch:

```python
import sys


def depth(n: int = 1) -> int:
    try:
        return depth(n + 1)
    except RecursionError:
        return n


print("limit:", sys.getrecursionlimit(), "| reached more than 900:", depth() > 900)
```

```text
limit: 1000 | reached more than 900: True
```

- `sys.setrecursionlimit(n)` changes the limit. Before Python 3.11 a high value was dangerous, because each Python call also used the C stack, and the process could crash. Since 3.11 calls from Python to Python don't.
- Recursion **through C code** still uses the C stack, for example a `__repr__` that calls `repr()` of a child, or parsing deeply nested JSON. Since 3.12 this is limited separately, and since 3.14 Python checks how much of the real C stack is left. The setting above doesn't change it.
- For algorithms on deep structures, use a loop with your own list as a stack.

### 11.4 Inspecting the Stack

`traceback.print_stack()` prints the current calls, and `inspect.stack()` returns them as a list. For a **running** process that hangs, use tools from outside: `py-spy dump --pid <PID>`, or register `faulthandler` at the start of your program:

```python
import faulthandler
import signal

faulthandler.register(signal.SIGUSR1)      # not available on Windows
```

After that, `kill -USR1 <PID>` makes the process print the Python stack of every thread to standard error and continue. (Despite its name, `kill` only sends a signal.)

### 11.5 Accessing the C Stack (Advanced)

Python code has no direct access to the C stack, but you can read its size limits. `resource` is a standard module for the limits that the OS sets for a process:

```python
import resource
import threading

soft, _ = resource.getrlimit(resource.RLIMIT_STACK)       # not on Windows
print("main thread, C stack:", soft // 1024, "KiB")
print("new threads (0 = default of the system):", threading.stack_size())
```

Typical output on Linux:

```text
main thread, C stack: 8192 KiB
new threads (0 = default of the system): 0
```

`threading.stack_size(bytes)`, called before a thread is created, sets the size for new threads. The OS reserves the address range but provides physical memory only for pages that are really used. So 1,000 threads "with 8 MB" don't occupy 8 GB of RAM.

---

## 12. Asynchronous Memory Management

In an `asyncio` program one thread runs thousands of tasks (`python_concurrency.md`, Part 8). Where is the state of a task that is waiting?

### 12.1 From Hardware Stack to Heap-Allocated Frames

A normal function's frame is finished when the function returns. A coroutine stops in the middle, at an `await`, and must continue later with the same local variables. So its frame is stored inside the coroutine object on the heap:

1. The coroutine reaches an `await` that has to wait. Its position and local variables are already in its frame.
2. Control goes back to the event loop. The frame stays where it is.
3. When the awaited operation is ready, the loop continues the coroutine from that position.

The memory rule follows directly: **every local variable of a paused coroutine stays alive for as long as it waits.**

### 12.2 Memory Overhead of Async Tasks

A task needs a `Task` object, a coroutine with its frame, and usually a future or a timer it waits for. Measure it:

```python
import asyncio
import tracemalloc


async def wait() -> None:
    await asyncio.sleep(60)


async def main() -> None:
    n = 10_000
    tracemalloc.start()
    tasks = [asyncio.create_task(wait()) for _ in range(n)]
    await asyncio.sleep(0)                      # let all of them start
    used = tracemalloc.get_traced_memory()[0]
    print(f"{used / n / 1024:.1f} KiB per waiting task")
    for task in tasks:
        task.cancel()


asyncio.run(main())
```

One run on Python 3.10:

```text
2.1 KiB per waiting task
```

So 10,000 waiting tasks need about 20 MiB. Real tasks need more, because they hold a socket, buffers and your own data. 10,000 threads would be possible on some systems, but each needs a stack and a kernel structure, and the OS would spend much time on switching.

### 12.3 Memory Traps in Async Code

#### Unawaited Tasks ("Zombies")

A background task that never ends keeps its local variables forever:

```python
import asyncio


async def refresh_forever() -> None:
    rates = bytearray(1024 * 1024)        # 1 MB, alive as long as the task
    while True:
        await asyncio.sleep(60)
        rates[0] = 1
```

If each request starts such a task and nobody cancels it, memory grows by 1 MB per request. Keep a reference to every task, cancel it at shutdown, or use a `TaskGroup`, which doesn't let a task outlive its block. `len(asyncio.all_tasks())` as a metric makes this leak visible.

#### Traceback Memory

An exception refers to its traceback, the traceback to the frames, and the frames to all local variables. Storing an exception can keep large data alive:

```python
import tracemalloc


def import_file() -> None:
    rows = bytearray(50 * 1024 * 1024)
    raise ValueError(f"bad row, {len(rows)} bytes read")


def used() -> str:
    return f"{tracemalloc.get_traced_memory()[0] / 1024**2:.0f} MiB"


tracemalloc.start()
errors: list[Exception] = []
try:
    import_file()
except ValueError as error:
    errors.append(error)                    # keeps frame and rows alive
print("exception stored:    ", used())
errors[0].__traceback__ = None              # drop the frames, keep the message
print("traceback removed:   ", used(), "|", errors[0])
```

```text
exception stored:     50 MiB
traceback removed:    0 MiB | bad row, 52428800 bytes read
```

This is why Python deletes the name `error` at the end of an `except ... as error` block. If you collect errors, store `str(error)` or a formatted traceback instead of the exception object.

### 12.4 ContextVars: Thread-Local for Async

All tasks share one thread, so `threading.local()` would give them all the same value. A **context variable** has one value per task. It is the usual place for a request ID that every log line should contain:

```python
import asyncio
from contextvars import ContextVar

request_id: ContextVar[str] = ContextVar("request_id", default="-")


async def log(message: str) -> None:
    print(f"[{request_id.get()}] {message}")


async def handle(rid: str) -> None:
    request_id.set(rid)
    await asyncio.sleep(0.01)              # the other request runs here
    await log("done")


async def main() -> None:
    await asyncio.gather(handle("req-1"), handle("req-2"))
    await log("main is unaffected")


asyncio.run(main())
```

```text
[req-1] done
[req-2] done
[-] main is unaffected
```

When a task is created, it receives a copy of the current **context**, the set of all these values. The copy is cheap, because it shares the data until something changes. The memory rule applies here too: a value stays alive as long as a task's context holds it, so store an ID and not a whole request object.

### 12.5 Sync vs Async Memory Comparison

| | Thread per connection | Task per connection |
|---------|----------------------|------------------------|
| State of a waiting call | C stack and Python frames of the thread | coroutine object on the heap |
| Memory, waiting | tens of KB really used, MBs of address space reserved | a few KB |
| Switch | by the OS | the event loop calls the next coroutine |
| Freed | when the thread ends | when the task ends **and** nobody refers to it |

### 12.6 Best Practices for Async Memory

1. **Limit the number of tasks, not only the work inside them.** A semaphore inside 1,000,000 tasks limits the requests, but the million task objects already exist. A fixed number of workers that read from a bounded queue keeps memory constant (example in `python_concurrency.md` §8.8).
2. **Stream large bodies** in pieces instead of loading them, because every waiting task holds what it has loaded.
3. **Release large local variables before a long wait:** `del body` before `await send_receipt()`.
4. **Put a timeout on every wait.** A task that waits forever is a leak.
5. **Know what `asyncio.shield` does.** `await asyncio.shield(task)` protects the inner task when the outer one is cancelled; the outer `await` still raises `CancelledError`. The inner task then runs without an owner, so keep a reference to it, and wait for it at shutdown.

---

## 13. Profiling and Debugging Memory

A memory problem is solved in this order: confirm that it is a leak (§3, end), find **which line allocates** the growing memory, then find **who still refers** to it.

### 13.1 Using `tracemalloc`

`tracemalloc` is a standard module that records for every living memory block which line allocated it. `take_snapshot()` freezes the current state; `statistics("lineno")` groups it by source line, largest first.

```python
import tracemalloc

tracemalloc.start()
ids = [str(i) for i in range(100_000)]
buffer = bytearray(3_000_000)

snapshot = tracemalloc.take_snapshot()
for stat in snapshot.statistics("lineno")[:2]:
    line = stat.traceback[0].lineno
    print(f"line {line}: {stat.size / 1024**2:.1f} MiB in {stat.count:,} blocks")

current, peak = tracemalloc.get_traced_memory()
print(f"now {current / 1024**2:.1f} MiB, highest {peak / 1024**2:.1f} MiB")
```

```text
line 4: 5.9 MiB in 100,002 blocks
line 5: 2.9 MiB in 2 blocks
now 8.8 MiB, highest 8.8 MiB
```

Two limits. Recording costs time and memory, so turn it on for an investigation, not permanently. And it sees only memory that is allocated through Python's allocator; a C library that calls `malloc` itself is invisible.

### 13.2 Comparing Snapshots

One snapshot shows what is big. A leak is what **grows**. So take a snapshot, run the suspicious operation many times, take another and compare:

```python
import gc
import tracemalloc

_seen: dict[int, bytes] = {}


def handle(request_id: int) -> int:
    body = b"x" * 1000 + str(request_id).encode()
    _seen[request_id] = body                 # the leak
    return len(body)


tracemalloc.start()
for i in range(100):                         # warm-up: caches, lazy imports
    handle(i)
gc.collect()
before = tracemalloc.take_snapshot()
for i in range(100, 1100):
    handle(i)
gc.collect()
after = tracemalloc.take_snapshot()

for diff in after.compare_to(before, "lineno")[:2]:
    print(f"line {diff.traceback[0].lineno}: "
          f"{diff.size_diff / 1024:+.0f} KiB, {diff.count_diff:+} blocks")
```

```text
line 8: +1012 KiB, +1000 blocks
line 9: +32 KiB, +0 blocks
```

1,000 requests, 1,000 new blocks from line 8: every request leaves one behind. The number of blocks per request is the strongest hint. (Line 9 is the dictionary, which moved to a bigger table.) Line 8 is where the memory is **allocated**, not where it is kept. The next tool answers that.

### 13.3 Using `sys.getsizeof` and `objgraph`

**Who holds the object?** `gc.get_referrers(obj)` returns the containers that refer to it:

```python
import gc


class Session: ...


registry: dict[str, Session] = {}


def login(user: str) -> None:
    registry[user] = Session()


login("ana")
leaked = [o for o in gc.get_objects() if isinstance(o, Session)]
print("living sessions:", len(leaked))
for holder in gc.get_referrers(leaked[0]):
    if holder is not leaked:
        print("held by a", type(holder).__name__, "with keys", list(holder))
```

```text
living sessions: 1
held by a dict with keys ['ana']
```

The third-party package **objgraph** does the same more comfortably: `objgraph.show_growth()` prints the types whose number increased since the last call, and `objgraph.show_backrefs(obj)` draws the chain of references as a picture.

**How big is it?** `sys.getsizeof(obj)` returns only the object's own struct, without the objects it refers to. For a list of large strings that says little. A recursive sum works for simple nested data:

```python
import sys


def deep_size(obj: object, seen: set[int] | None = None) -> int:
    seen = set() if seen is None else seen
    if id(obj) in seen:                      # shared objects count once
        return 0
    seen.add(id(obj))
    size = sys.getsizeof(obj)
    if isinstance(obj, dict):
        size += sum(deep_size(k, seen) + deep_size(v, seen) for k, v in obj.items())
    elif isinstance(obj, (list, tuple, set, frozenset)):
        size += sum(deep_size(item, seen) for item in obj)
    elif hasattr(obj, "__dict__"):
        size += deep_size(vars(obj), seen)
    return size


rows = [{"id": i, "note": "x" * 500} for i in range(1000)]
print(f"shallow {sys.getsizeof(rows):,}  deep {deep_size(rows):,} bytes")
```

```text
shallow 8,856  deep 269,505 bytes
```

The deep size is smaller than you may expect, because all rows share one note: `"x" * 500` is a constant, computed once by the compiler and counted once here. The function ignores `__slots__` and data inside C extensions. For real decisions, measure with `tracemalloc`.

**For production**, two external tools are worth knowing. **memray** records every allocation, including those in C libraries, and draws a *flame graph*, a picture in which wide bars are the call paths that allocated most (`memray run app.py`, then `memray flamegraph <file>`; it can also attach to a running process). And the simplest instrument is a graph of the RSS per worker over days, next to the number of requests.

### 13.4 Profiling in AWS Lambda

AWS Lambda runs a function on demand and gives it a fixed amount of memory. If the function exceeds it, the process is killed. After every call, Lambda writes a `REPORT` line to the log, with `Memory Size` (the limit) and `Max Memory Used`. Look there first.

`cProfile`, which is often recommended for this, measures **time**, not memory. For memory, a decorator around the handler logs the peak per call:

```python
import functools
import tracemalloc
from collections.abc import Callable
from typing import Any

Handler = Callable[[dict[str, Any], object], Any]


def log_peak_memory(handler: Handler) -> Handler:
    @functools.wraps(handler)
    def wrapper(event: dict[str, Any], context: object) -> Any:
        tracemalloc.start()
        try:
            return handler(event, context)
        finally:
            peak = tracemalloc.get_traced_memory()[1]
            tracemalloc.stop()
            print(f"peak {peak / 1024**2:.1f} MiB")      # goes to the function's log
    return wrapper


@log_peak_memory
def lambda_handler(event: dict[str, Any], context: object) -> int:
    return len([0] * event["n"])


print(lambda_handler({"n": 1_000_000}, None))
```

```text
peak 7.6 MiB
1000000
```

### 13.5 Memory Tips for Lambda

1. **Create clients outside the handler.** Lambda keeps a finished environment for a while and reuses it for the next call (a *warm start*). Module-level objects survive between calls, so a database client is created once. The other side of the same fact: a module-level list that you append to is a leak across calls.
2. **Stream large files.** `response["Body"].read()` on an S3 object loads everything; `response["Body"].iter_lines()` yields one line at a time, so memory stays constant.
3. **More memory also means more CPU.** Lambda assigns processor time in proportion to the configured memory (128 to 10,240 MB for a standard function); at 1,769 MB it equals one full virtual CPU. A CPU-bound function with twice the memory may run in half the time and cost the same. Measure a few settings.

---

## 14. Practical Validation Scripts

Two exercises that combine the previous sections. Try each before you open the solution.

### 14.1 Complete Memory Inspection Script

**Goal:** predict what an object costs and when it dies.

**Setup:** Python 3.10 or later, no packages. Save the script as `inspect_memory.py`. Write down your prediction for each line marked with a letter, then run `python inspect_memory.py`.

```python
import gc
import sys
import weakref


class Account:
    def __init__(self, owner: str) -> None:
        self.owner = owner
        self.partner: "Account | None" = None


gc.disable()

a = Account("ana")
watch_a = weakref.ref(a)
history = [a, a]
del a
print("A", watch_a() is None)

history.clear()
print("B", watch_a() is None)

b, c = Account("ben"), Account("cleo")
b.partner, c.partner = c, b
watch_b = weakref.ref(b)
del b, c
print("C", watch_b() is None)
gc.collect()
print("D", watch_b() is None)

amounts = (1, 2, 3, 4)
print("E", sys.getsizeof(amounts) - sys.getsizeof(()))

shared = [[]] * 3
shared[0].append("x")
print("F", shared, sys.getsizeof(shared) - sys.getsizeof([]))
```

<details markdown="1">
<summary><strong>Solution</strong></summary>

```text
A False
B True
C False
D True
E 32
F [['x'], ['x'], ['x']] 24
```

- **A:** the name is gone, but the list holds two references.
- **B:** `clear()` releases both. The count reaches 0, and the object is freed at once, without the GC, which is disabled.
- **C:** the two accounts refer to each other. Each still has count 1.
- **D:** the collector finds the cycle.
- **E:** four pointers of 8 bytes. The integers themselves are shared objects and not included.
- **F:** `[[]] * 3` stores the **same** inner list three times, so one append is visible in all places. Three pointers need 24 bytes; no reserve, because the length was known.

If your output differs in A to D, check that `gc.disable()` is still in the script and that you did not store the objects in another variable. The interactive interpreter keeps the last result in the name `_`, which is an extra reference.

</details>

### 14.2 Async Memory Profiling Script

**Goal:** find a leak in an async service with the method of §13.

**Setup:** save the script as `leaky_service.py`. It simulates 500 requests. Run it with `python leaky_service.py`. It prints how much memory remains per request; a healthy service would print almost 0.

**Task:** (1) add a comparison of two snapshots, as in §13.2, and find the line that allocates the remaining memory. (2) Explain why the memory is not freed. (3) Repair it.

```python
import asyncio
import tracemalloc


async def send_receipt(body: bytes) -> None:
    await asyncio.sleep(3600)                # the mail server never answers


class Service:
    def __init__(self) -> None:
        self.background: set[asyncio.Task[None]] = set()

    async def handle(self, request_id: int) -> str:
        body = bytes(10_000)
        task = asyncio.create_task(send_receipt(body))
        self.background.add(task)
        task.add_done_callback(self.background.discard)
        return f"accepted {request_id}"


async def main() -> None:
    service = Service()
    await service.handle(0)
    tracemalloc.start()
    for i in range(1, 501):
        await service.handle(i)
    await asyncio.sleep(0.2)
    used = tracemalloc.get_traced_memory()[0]
    print(f"{used / 500 / 1024:.1f} KiB left per request, "
          f"{len(asyncio.all_tasks())} tasks alive")


asyncio.run(main())
```

One run:

```text
12.1 KiB left per request, 502 tasks alive
```

<details markdown="1">
<summary><strong>Solution</strong></summary>

**(1)** Take `before = tracemalloc.take_snapshot()` directly after `tracemalloc.start()` and `after = ...` at the end, then print `after.compare_to(before, "lineno")[:3]`. The first entry is the line `body = bytes(10_000)`, with 500 new blocks.

**(2)** The allocation is innocent; the question is who keeps it. `handle` has returned, so its local variable is gone. But the same object is the parameter `body` of `send_receipt`, and that coroutine is still waiting. Its frame lives inside the task (§12.1), and the task is referenced by `self.background` and by the event loop's timer. The set is correct code: it protects running tasks from the garbage collector. The real error is a wait without a limit. The number of tasks (500 plus the warm-up request and `main`) shows it directly.

**(3)** Give the wait a timeout, so that each task ends:

```python
import asyncio


async def deliver(body: bytes) -> None:
    await asyncio.sleep(3600)                # the mail server never answers


async def send_receipt(body: bytes) -> None:
    try:
        await asyncio.wait_for(deliver(body), timeout=0.1)
    except asyncio.TimeoutError:
        print("receipt failed")              # in real code: log, and retry from a queue


asyncio.run(send_receipt(b"receipt"))        # receipt failed
```

With this version the service prints `1 tasks alive`, and the remaining memory falls to a small fraction. A limit on the number of simultaneous background tasks would be the second protection. And a receipt that must not be lost belongs in a persistent job queue, not in the memory of a web process.

</details>

---

## Appendix A: Quick Reference

### Memory Sizes (64-bit Python)

The table is in §10.3. The three numbers to remember: `object()` 16 bytes, a small `int` 28, a `float` 24. Every entry of a list or tuple costs 8 more for the pointer.

### Key C Structures

`PyObject`: reference count and type pointer, 16 bytes, at the start of every object (§2.1). `PyVarObject`: the same plus a length, for tuples, lists and bytes (§2.2). Objects watched by the garbage collector have 16 more bytes in front.

### GC Thresholds

`gc.get_threshold()` returns `(2000, 10, 10)` since Python 3.13 and `(700, 10, 10)` before. Meaning: examine generation 0 when container allocations exceed deallocations by the first number; generation 1 after more than 10 examinations of generation 0; generation 2 after more than 10 of generation 1, and only if the new long-lived objects exceed 25% of the old ones (§5.2).

### Memory Hierarchy

```text
object creation   header, registration with the garbage collector
pymalloc          up to 512 bytes: arena 1 MiB → pool 16 KiB → block 16–512 bytes
malloc            more than 512 bytes
operating system  pages of 4 KiB; an arena returns only when it is completely empty
```

### The interview answer

> 🎯 "CPython frees memory in two ways. Every object has a reference count, and when it reaches zero the object is freed immediately. That fails for reference cycles, so a garbage collector examines container objects, young ones often and old ones rarely, and frees groups that nobody outside refers to. Below that, small objects come from pymalloc, which takes 1 MiB arenas from the system. An arena is returned only when it is empty, so a process can stay large after a peak without having a leak. For a real leak I compare two `tracemalloc` snapshots to find the allocating line, and then `gc.get_referrers` or objgraph to see who keeps the objects."

---

## Appendix B: Further Reading

You don't need these for an interview. They are the primary sources if you want to check a detail.

1. **CPython source code**: [github.com/python/cpython](https://github.com/python/cpython)
    - `Include/object.h` and `Include/refcount.h`: the object header, reference counting
    - `Objects/obmalloc.c`: pymalloc
    - `Python/gc.c`: the garbage collector (in `Modules/gcmodule.c` before Python 3.13)
    - the file `garbage_collector.md` in the folder `InternalDocs`: the design, explained by its authors

2. **PEPs**:
    - PEP 393: compact strings
    - PEP 442: safe finalization of objects in cycles
    - PEP 683: immortal objects
    - PEP 703: the build without the GIL

3. **Documentation**:
    - [Memory management in the C API](https://docs.python.org/3/c-api/memory.html)
    - [gc module](https://docs.python.org/3/library/gc.html)
    - [tracemalloc](https://docs.python.org/3/library/tracemalloc.html)
    - [weakref module](https://docs.python.org/3/library/weakref.html)
