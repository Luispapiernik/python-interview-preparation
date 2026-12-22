# Python Memory Management: A Deep Dive into CPython Internals

> **Target Audience**: Python developers who have mastered the language and want to understand what happens beneath the surface—at the C level.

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

To master Python's memory management, you must stop viewing Python as a high-level scripting language and recognize it for what it truly is: **a highly sophisticated C application**.

Every "variable" you create in Python is actually a **pointer** to a complex C structure. When you write:

```python
a = 10
```

You are **not** putting the number `10` into a box named `a`. Instead, you are pointing a C-pointer `a` to a `PyObject` structure that already exists (or is being created) on the heap.

### The Mental Model Shift

| What You See (Python) | What Actually Happens (C) |
|----------------------|---------------------------|
| `x = 10` | `PyObject* x = PyLong_FromLong(10);` |
| `y = x` | `Py_INCREF(x); y = x;` |
| `x + y` | `x->ob_type->tp_as_number->nb_add(x, y);` |
| `len(my_list)` | `((PyVarObject*)my_list)->ob_size;` |
| `del x` | `Py_DECREF(x);` |

Understanding this pointer-heavy architecture explains why Python is "slower" than C—every operation involves pointer indirection, reference count logic, and type-checking via a virtual method table.

---

## 2. The Foundation: PyObject and the Type System

In Python, **everything is an object**. In the underlying C code (CPython), every object starts with the same header defined in `Include/object.h`.

### 2.1 The PyObject Structure

At the C level, a `PyObject` contains two fundamental fields:

```c
typedef struct _object {
    Py_ssize_t ob_refcnt;    // Reference count
    PyTypeObject *ob_type;   // Pointer to type object
} PyObject;
```

| Field | Purpose |
|-------|---------|
| `ob_refcnt` | An integer tracking how many pointers currently reference this object |
| `ob_type` | A pointer to a type object (itself a `PyObject`) that defines what the object can do |

**Key Insight**: The `ob_type` pointer is what tells Python whether an object is an `int`, `list`, `str`, or any other type. It's a pointer to a "capability map."

### 2.2 The PyVarObject Structure

For **variable-sized objects** like strings, lists, and tuples, CPython uses `PyVarObject`:

```c
typedef struct {
    PyObject ob_base;
    Py_ssize_t ob_size;  // Number of items in variable part
} PyVarObject;
```

The `ob_size` field has different meanings depending on the type:

| Type | `ob_size` Meaning | Memory Layout |
|------|-------------------|---------------|
| `tuple` | Number of elements | Elements stored inline with header |
| `list` | Current element count | Pointer to separate allocated array |
| `str` | Number of characters | Helps determine memory block end |

**Critical Difference**: A `tuple` stores its data **directly** in the same memory block as the header. A `list` contains a **pointer** to another block where the actual data resides—this extra indirection is why tuples are faster.

### 2.3 The Type Object: `_typeobject` (The Object's DNA)

The `ob_type` pointer points to a `PyTypeObject`, which is essentially a **Virtual Method Table (VTable)**. It defines the "behavior" of an object by mapping C function pointers to Python operations.

```c
struct _typeobject {
    PyObject_VAR_HEAD
    const char *tp_name;                  // Type name for printing
    Py_ssize_t tp_basicsize, tp_itemsize; // For memory allocation

    // Methods for standard operations
    destructor tp_dealloc;                // Destructor
    reprfunc tp_repr;                     // __repr__

    // Method suites for standard classes
    PyNumberMethods *tp_as_number;        // Numeric operations (+, -, *)
    PySequenceMethods *tp_as_sequence;    // Sequence operations ([], len)
    PyMappingMethods *tp_as_mapping;      // Mapping operations (dict-like)

    // More operations
    hashfunc tp_hash;                     // __hash__
    ternaryfunc tp_call;                  // __call__
    reprfunc tp_str;                      // __str__

    // GC support
    traverseproc tp_traverse;             // For cycle detection
    inquiry tp_clear;                     // For breaking cycles

    // Object creation
    initproc tp_init;                     // __init__
    allocfunc tp_alloc;                   // Memory allocation
    newfunc tp_new;                       // __new__
    freefunc tp_free;                     // Memory deallocation

    // Inheritance
    PyTypeObject *tp_base;                // Base class
    PyObject *tp_mro;                     // Method Resolution Order
    // ... many more fields
};
```

**How It Works in Practice**:

When you execute `x + y` in Python, the C code:

1. Looks at `x->ob_type`
2. Finds the `tp_as_number` field in that type object
3. Checks the `nb_add` function pointer
4. Executes that C function with `x` and `y` as arguments

**Key Fields Explained**:

| Field | Purpose |
|-------|---------|
| `tp_as_number` | Pointer to struct with math operations (`+`, `-`, `*`) |
| `tp_as_sequence` | Pointer to struct with sequence operations (`[]`, `len`) |
| `tp_basicsize` | Bytes to allocate when creating the object |
| `tp_new`/`tp_init` | C-level equivalent of `__new__` and `__init__` |
| `tp_hash` | Hash function for dict keys; `NULL` means unhashable |
| `tp_traverse` | Tells GC how to find references inside the object |

**Summary**: The `PyObject` tells you **where** the data is and **how many** people are using it. The `ob_type` tells you **what** that data is allowed to **do**.

---

## 3. Memory Architecture: The Multi-Tier System

Python uses a **multi-tier memory management system** to avoid frequent calls to the OS-level `malloc()`. Think of the interpreter as a **memory broker**—it "wholesale" buys memory from the OS and "retails" it to your objects in tiny, optimized chunks.

### 3.1 The Hierarchy Overview

```
┌─────────────────────────────────────────────────────────────┐
│  Layer 2: Python Heap (Object-Specific)                     │
│  • PyObject_New, PyObject_GC_New                            │
│  • Manages Objects, knows about ob_refcnt                   │
│  • Tracks objects for Garbage Collection                    │
├─────────────────────────────────────────────────────────────┤
│  Layer 1: Object Allocator (PyMalloc)                       │
│  • For small objects (≤ 512 bytes)                          │
│  • Arenas → Pools → Blocks                                  │
│  • Prevents fragmentation                                   │
├─────────────────────────────────────────────────────────────┤
│  Layer 0: Raw Memory (OS)                                   │
│  • malloc, calloc, realloc, free                            │
│  • For large objects (> 512 bytes)                          │
│  • Initial allocation of internal structures                │
└─────────────────────────────────────────────────────────────┘
```

### 3.2 Layer 0: Raw Memory (The OS)

- **Mechanism**: Standard C library functions (`malloc`, `calloc`, `realloc`, `free`)
- **Purpose**: Used for very large objects (> 512 bytes) and initial allocation of Python's internal structures
- **Cost**: Expensive due to context switching and potential fragmentation

### 3.3 Layer 1: The Object Allocator (PyMalloc)

This is the **core of Python's performance**. Since most Python objects are tiny (ints, floats, short strings), PyMalloc intercepts these requests to prevent fragmentation.

#### Blocks (The Retail Units)

A **Block** is a fixed-size chunk of memory. On 64-bit builds PyMalloc defines **32 size classes in 16-byte steps** (16-byte alignment since Python 3.8; 32-bit builds use 8-byte steps):

```
16, 32, 48, 64, 80, ..., 512 bytes
```

If you need 20 bytes, Python gives you a **32-byte block**.

#### Pools (The Neighborhoods)

A **Pool** is **16 KiB** on 64-bit CPython 3.10+ (it was 4 KiB — one OS page — before 3.10 and still is on 32-bit builds).

- Each pool contains blocks of **only one size class**
- One pool might serve only 16-byte blocks, another only 32-byte blocks
- Has a header tracking used/free blocks via a linked list

#### Arenas (The Wholesale Warehouses)

An **Arena** is a **1 MiB** chunk allocated directly from Layer 0 (the OS) on 64-bit CPython 3.10+ (256 KiB before).

- Contains **64 pools** (1 MiB ÷ 16 KiB = 64; previously 256 KiB ÷ 4 KiB)
- When all pools for a size class are full, Python grabs an empty pool from an Arena
- Check your own interpreter: `sys._debugmallocstats()` prints the size classes, `bytes/arena` and pool size

```
┌──────────────────────────────────────────────────────────────┐
│                     ARENA (1 MiB, 64-bit)                    │
├────────┬────────┬────────┬────────┬────────┬────────┬────────┤
│ Pool 1 │ Pool 2 │ Pool 3 │ Pool 4 │  ...   │Pool 63 │Pool 64 │
│ 16 KiB │ 16 KiB │ 16 KiB │ 16 KiB │        │ 16 KiB │ 16 KiB │
├────────┼────────┼────────┼────────┼────────┼────────┼────────┤
│16-byte │16-byte │32-byte │48-byte │        │64-byte │ Empty  │
│ blocks │ blocks │ blocks │ blocks │        │ blocks │        │
└────────┴────────┴────────┴────────┴────────┴────────┴────────┘
```

**Critical Fact**: Python **rarely returns memory to the OS**. Once an Arena is allocated, it stays in the process's RSS (Resident Set Size) unless the **entire Arena** becomes completely empty. This is why Python memory usage often appears as a "high-water mark."

### 3.4 Layer 2: The Python Heap (Object-Specific)

This layer doesn't manage raw bytes—it manages **Objects**.

- Uses `PyObject_New` and `PyObject_GC_New`
- Knows about `ob_refcnt`
- Tracks objects that need Garbage Collection

### 3.5 How the Layers Interact

When you run `my_list = [1, 2]`:

1. **Layer 2** receives a request for a list object
2. **Layer 1** checks the size of a `PyListObject` struct (the header). Since it's small, it looks for a Pool with the correct size-class block
3. **Layer 1** provides the block
4. **Layer 2** initializes `ob_refcnt` to 1 and `ob_type` to `PyList_Type`
5. **GC Integration**: Because a list is a container, it's added to Generation 0 for cycle tracking

### Validation Code: Observing Memory Growth

```python
import gc
import os

# Requires: pip install psutil
import psutil

def get_memory_mb():
    """Get current process memory in MB."""
    process = psutil.Process(os.getpid())
    return process.memory_info().rss / 1024 / 1024

print(f"Initial memory: {get_memory_mb():.2f} MB")

# Allocate many small objects (uses PyMalloc Pools)
small_objects = [list(range(10)) for _ in range(100_000)]
print(f"After 100K small lists: {get_memory_mb():.2f} MB")

# Delete them
del small_objects
gc.collect()
print(f"After deletion + GC: {get_memory_mb():.2f} MB")
# Note: Memory may NOT return to initial level (Arena retention)

# Allocate large objects (bypasses PyMalloc, uses malloc directly)
large_objects = [bytearray(1024 * 1024) for _ in range(100)]  # 100 MB
print(f"After 100 large bytearrays: {get_memory_mb():.2f} MB")

del large_objects
gc.collect()
print(f"After large object deletion: {get_memory_mb():.2f} MB")
# Large objects are more likely to return memory to OS
```

---

## 4. Reference Counting: The Primary Cleanup Mechanism

Reference counting is Python's **"Immediate GC"**—it happens in real-time, baked into the C code. In CPython, two fundamental macros handle this: `Py_INCREF(op)` and `Py_DECREF(op)`.

### 4.1 When Does `ob_refcnt` Increase?

| Action | Example | Explanation |
|--------|---------|-------------|
| Assignment | `b = a` | Both now point to the same address |
| Argument Passing | `foo(a)` | Function's local scope holds a reference |
| Container Insertion | `my_list.append(a)` | The list now holds a pointer |
| Return Value | `return obj` | Caller receives a reference |

### 4.2 When Does `ob_refcnt` Decrease?

| Action | Example | Explanation |
|--------|---------|-------------|
| Scope Exit | Function returns | Local variable pointers destroyed |
| Reassignment | `a = "new"` | Pointer moves; old object loses a reference |
| Explicit Deletion | `del a` | Name removed from namespace |
| Container Removal | `my_list.pop()` | List releases its pointer |

### 4.3 Step-by-Step Scenarios

#### Scenario 1: Creating a New Variable

```python
x = 1000  # Immutable, Fixed-size PyObject
```

**C-Level Steps**:

1. **Allocation**: CPython calls `_PyObject_New` or `PyObject_Malloc`. It reads `tp_basicsize` of the `int` type (~28 bytes on 64-bit)
2. **Initialization**:
    - `ob_refcnt` is set to **1**
    - `ob_type` is set to point to `PyLong_Type` structure
    - The value `1000` is written into the digit array
3. **Binding**: The name `x` is added to the local namespace (a C-dictionary), with its value set to the memory address

#### Scenario 2: Assigning Existing Variable to New Name

```python
y = x
```

**C-Level Steps**:

1. **Pointer Copy**: CPython looks up the address `x` points to
2. **Macro Execution**: Executes `Py_INCREF` on that address — in effect `address->ob_refcnt += 1;`
3. **Binding**: The name `y` is added to the namespace, pointing to the **exact same address** as `x`

#### Scenario 3: Passing a Variable to a Function

```python
def foo(data):
    data += 1  # What happens depends on type!

foo(x)
```

**C-Level Steps**:

1. **Frame Creation**: A new `PyFrameObject` is pushed onto the Python call stack
2. **Reference Bump**: `ob_refcnt` of the object increases by 1 (local `data` now references it)
3. **Execution**:
    - **If Immutable** (`int`): `data += 1` creates a **new** int object. `data` now points to new address. Original `x` unchanged.
    - **If Mutable** (`list`): `data.append(1)` modifies memory at that address. Change visible through `x`.
4. **Frame Destruction**: On return, `Py_DECREF` is called on all locals

#### Scenario 4: Passing a Generated Variable

```python
foo(list(range(3)))
```

**C-Level Steps**:

1. **Intermediate Creation**: `list(range(3))` creates a `PyVarObject` on the heap
2. **Ref Count**: Object starts with `ob_refcnt = 1` (held by evaluation stack)
3. **Transfer**: Pointer passed to function's local variable `data`
4. **Scope Exit**: When `foo` finishes, `Py_DECREF` is called on `data`
5. **Immediate Deallocation**: Since no other name was bound to this list, ref count hits 0. `tp_dealloc` is called **instantly**, memory freed before next line runs

### 4.4 State Change Summary

| Scenario | `ob_refcnt` Change | `id()` | Notes |
|----------|-------------------|--------|-------|
| `x = 500` | New object (1) | New | `id()` is the memory address in CPython |
| `y = x` | +1 | Same as `x` | Alias created |
| `x = x + 1` | Old -1, New 1 | Changed | Immutable types always "rebind" |
| `list_a.append(1)` | No change | Same | Mutable types modify in-place |
| `func(x)` | +1 inside, -1 on return | Same | Reference temporary during call |

### Validation Code: Observing Reference Counts

```python
import ctypes
import sys

class PyObject(ctypes.Structure):
    _fields_ = [
        ("ob_refcnt", ctypes.c_ssize_t),
        ("ob_type", ctypes.c_void_p),
    ]

def get_refcount(obj):
    """Get the C-level reference count."""
    return PyObject.from_address(id(obj)).ob_refcnt

# Note: sys.getrefcount() adds 1 for the argument itself
# Our ctypes method gives the "true" count

x = [1, 2, 3]
print(f"After creation: {get_refcount(x)}")

y = x
print(f"After y = x: {get_refcount(x)}")

z = x
print(f"After z = x: {get_refcount(x)}")

del y
print(f"After del y: {get_refcount(x)}")

def hold_reference(data):
    print(f"Inside function: {get_refcount(data)}")

hold_reference(x)
print(f"After function returns: {get_refcount(x)}")

# Demonstrate that sys.getrefcount adds 1
print(f"\nctypes refcount: {get_refcount(x)}")
print(f"sys.getrefcount: {sys.getrefcount(x)} (adds 1 for the argument)")
```

*(On CPython 3.14+ `sys.getrefcount` may no longer add 1: the interpreter can borrow the argument's reference (`LOAD_FAST_BORROW`). The ctypes reading is the ground truth either way.)*

---

## 5. The Garbage Collector: Breaking Reference Cycles

Reference counting handles ~90% of memory cleanup. However, it has a critical weakness: **Reference Cycles**.

### 5.1 The Problem: Reference Cycles

```python
class Node:
    pass

a = Node()
b = Node()
a.child = b   # a references b
b.parent = a  # b references a

del a
del b
# Objects still exist! Each has refcount = 1 (from the other)
```

Even after `del a` and `del b`, each object's `ob_refcnt` remains at 1 because they reference each other. The memory is **never reclaimed** by reference counting alone.

### 5.2 The Solution: Generational Garbage Collector

The GC only tracks **container objects** (lists, dicts, tuples, custom classes). It doesn't track `int` or `str` because they can't create cycles.

#### The Cycle Detection Algorithm

1. **Preparation**: The GC takes all tracked objects and makes a **temporary copy** of their `ob_refcnt`

2. **Subtraction**: For every object A, the GC examines every object B that A references. It **decrements** B's temporary ref count.

3. **Analysis**:
    - If temporary count > 0: Object is reachable from **outside** the cycle (from globals/locals)
    - If temporary count = 0: Object is **only** reachable from within the group (a "dead" cycle)

4. **Collection**: Objects with temporary count of 0 are garbage. Their `tp_dealloc` is called.

#### The Three Generations

Scanning the entire heap is expensive. CPython uses **three generations** based on the observation that most objects die young:

| Generation | Description | Scan Frequency |
|------------|-------------|----------------|
| Gen 0 | All new objects start here | Most frequent |
| Gen 1 | Survived one Gen 0 scan | Less frequent |
| Gen 2 | Survived Gen 1 scan | Rare (long-lived objects) |

**Promotion**: Objects that survive a collection are promoted to the next generation.

### 5.3 GC Support in Type Objects

The `_typeobject` has two critical fields for GC:

```c
traverseproc tp_traverse;  // How to find references inside the object
inquiry tp_clear;          // How to break references to contained objects
```

- `tp_traverse`: Called during cycle detection to enumerate all objects this object references
- `tp_clear`: Called to break cycles by setting internal references to `NULL`

### 5.4 Controlling the GC

```python
import gc

# Get current thresholds (objects in each generation before collection)
print(gc.get_threshold())  # Default: (700, 10, 10)

# Manually trigger collection
gc.collect()

# Disable automatic collection (not recommended for production)
gc.disable()

# Get stats about collections
print(gc.get_stats())

# Get count of objects in each generation
print(gc.get_count())
```

### Validation Code: Observing Cycle Collection

```python
import gc
import ctypes

class PyObject(ctypes.Structure):
    _fields_ = [
        ("ob_refcnt", ctypes.c_ssize_t),
        ("ob_type", ctypes.c_void_p),
    ]

class Node:
    """A simple class that can create cycles."""
    def __init__(self, name):
        self.name = name
        self.reference = None

    def __del__(self):
        print(f"  Node '{self.name}' is being deallocated")

print("--- Creating Reference Cycle ---")
a = Node("A")
b = Node("B")
a.reference = b
b.reference = a

# Store addresses before deletion
a_id, b_id = id(a), id(b)

print(f"A refcount: {PyObject.from_address(a_id).ob_refcnt}")
print(f"B refcount: {PyObject.from_address(b_id).ob_refcnt}")

print("\n--- Deleting names (but cycle keeps objects alive) ---")
del a
del b

# Objects still exist because they reference each other
print(f"A refcount after del: {PyObject.from_address(a_id).ob_refcnt}")
print(f"B refcount after del: {PyObject.from_address(b_id).ob_refcnt}")

print("\n--- Triggering GC to break cycle ---")
collected = gc.collect()
print(f"Objects collected: {collected}")

# After GC, attempting to read these addresses is undefined behavior
# The memory has been returned to the pool

print("\n--- Demonstrating non-cyclic cleanup ---")
c = Node("C")
c_id = id(c)
print(f"C refcount: {PyObject.from_address(c_id).ob_refcnt}")
del c  # Immediate deallocation - no cycle!
print("C was deallocated immediately (no GC needed)")
```

### 5.5 The `__del__` Trap

**Historical Issue** (Python < 3.4): If an object in a reference cycle had a `__del__` method, CPython couldn't safely collect it because it didn't know which `__del__` to call first.

**Modern Python** (3.4+): PEP 442 introduced safe finalization. The GC can now handle cycles with `__del__` methods.

**Best Practice**: Avoid `__del__` when possible. Use context managers (`with` statement) or the `weakref` module for cleanup logic.

---

## 6. Mutability and Immutability at the C Level

The distinction between mutable and immutable objects determines whether data at a specific memory address can be modified after initialization.

### 6.1 Immutable Objects (`int`, `str`, `tuple`, `frozenset`, `bytes`)

When you "change" an immutable object, you are actually:

1. **Allocating** a new `PyObject` at a **new** memory address
2. **Updating** your Python variable (the pointer) to point to that new address
3. **Decrementing** the reference count of the old address

```python
x = 10
print(f"x points to: {id(x)}")

x = x + 1  # Creates NEW object, rebinds x
print(f"x now points to: {id(x)}")  # Different address!
```

### 6.2 Mutable Objects (`list`, `dict`, `set`, `bytearray`)

These objects contain a **pointer to a heap-allocated array** of other `PyObject` pointers. When you modify them, the object's own address stays the same, but the internal data is updated **in-place**.

```python
my_list = [1, 2, 3]
print(f"my_list address: {id(my_list)}")

my_list.append(4)  # Modifies INTERNAL data
print(f"my_list address: {id(my_list)}")  # SAME address!
```

### 6.3 Memory Layout Differences

#### Tuple (Immutable, Inline Storage)

```
┌─────────────────────────────────────────────────┐
│ PyVarObject Header                              │
│ ├─ ob_refcnt: 1                                 │
│ ├─ ob_type: → PyTuple_Type                      │
│ └─ ob_size: 3                                   │
├─────────────────────────────────────────────────┤
│ Element 0: → PyObject (int 1)                   │
│ Element 1: → PyObject (int 2)                   │
│ Element 2: → PyObject (int 3)                   │
└─────────────────────────────────────────────────┘
         ↑ All in ONE contiguous memory block
```

#### List (Mutable, External Storage)

```
┌───────────────────────────┐      ┌─────────────────────────┐
│ PyListObject Header       │      │ Allocated Array         │
│ ├─ ob_refcnt: 1           │      │ (Over-allocated)        │
│ ├─ ob_type: → PyList_Type │      ├─────────────────────────┤
│ ├─ ob_size: 3             │      │ [0]: → PyObject (int 1) │
│ └─ ob_item: ──────────────┼──────│ [1]: → PyObject (int 2) │
│                           │      │ [2]: → PyObject (int 3) │
│ allocated: 8              │      │ [3]: (reserved)         │
└───────────────────────────┘      │ [4]: (reserved)         │
         ↑ Header                  │ ...                     │
                                   └─────────────────────────┘
                                            ↑ Separate block
```

### 6.4 Performance Implications

| Aspect | Tuple | List |
|--------|-------|------|
| Memory Dereferences | 1 | 2 (header → array → element) |
| Allocation | Exact size | Over-allocated (for growth) |
| Memory Overhead | Lower | Higher |
| Cache Locality | Better | Worse |

**C-Level Tip**: `tuple` is faster and lighter than `list`. Use tuples for fixed data to save memory and improve cache performance.

### Validation Code: Observing Mutability

```python
import sys

# Immutable: Same value, potentially same object
a = 256
b = 256
print(f"Small int caching: id(a) == id(b): {id(a) == id(b)}")  # True!

c = 1000
d = 1000
print(f"Large ints: id(c) == id(d): {id(c) == id(d)}")  # Usually False

# Demonstrating rebinding vs in-place modification
print("\n--- Immutable (int) ---")
x = 10
print(f"Original address: {id(x)}")
x += 1
print(f"After += 1: {id(x)} (NEW address)")

print("\n--- Mutable (list) ---")
lst = [1, 2, 3]
print(f"Original address: {id(lst)}")
lst.append(4)
print(f"After append: {id(lst)} (SAME address)")

# Memory size comparison
print("\n--- Memory Comparison ---")
t = (1, 2, 3, 4, 5)
l = [1, 2, 3, 4, 5]
print(f"Tuple size: {sys.getsizeof(t)} bytes")
print(f"List size: {sys.getsizeof(l)} bytes")  # Larger due to over-allocation

# Demonstrating list over-allocation
print("\n--- List Over-allocation ---")
lst = []
prev_size = sys.getsizeof(lst)
for i in range(20):
    lst.append(i)
    new_size = sys.getsizeof(lst)
    if new_size != prev_size:
        print(f"Length {len(lst)}: size jumped from {prev_size} to {new_size}")
        prev_size = new_size
```

---

## 7. Memory Optimizations: Interning and Caching

Python optimizes memory through several techniques that reuse existing objects instead of creating new ones.

### 7.1 Small Integer Caching

At startup, CPython allocates integers from **-5 to 256** in a global array. When you use these numbers, you aren't creating new objects—you're pointing to **pre-existing memory**.

```python
a = 256
b = 256
print(a is b)  # True - same object!

c = 257
d = 257
print(c is d)  # False - different objects (usually)
```

**Why these bounds?** These numbers are statistically the most commonly used in programs.

### 7.2 String Interning

Python **interns** strings that look like identifiers (variable names). This allows:

- **Comparison by address** (`is`) instead of character-by-character (`==`)
- **Memory savings** for frequently used strings

```python
import sys

# Identifier-like strings are automatically interned
a = "hello"
b = "hello"
print(f"'hello' is interned: {a is b}")  # True

# Strings with spaces are not automatically interned
c = "hello world"
d = "hello world"
print(f"'hello world' is interned: {c is d}")  # False

# Force interning
e = sys.intern("hello world")
f = sys.intern("hello world")
print(f"After intern(): {e is f}")  # True
```

### 7.3 Empty Container Singletons

Python reuses empty immutable containers:

```python
# Empty tuples are singletons
t1 = ()
t2 = tuple()
print(f"Empty tuples: {t1 is t2}")  # True

# Empty frozensets are singletons
f1 = frozenset()
f2 = frozenset()
print(f"Empty frozensets: {f1 is f2}")  # True

# Mutable containers are always new
l1 = []
l2 = []
print(f"Empty lists: {l1 is l2}")  # False (mutable, so different)
```

### 7.4 `is` vs `==`

| Operator | Comparison Type | C-Level | Speed |
|----------|----------------|---------|-------|
| `is` | Identity (same object) | Pointer comparison | **Fastest** |
| `==` | Equality (same value) | Calls `tp_richcompare` | Slower |

```python
# 'is' compares memory addresses
a = [1, 2, 3]
b = a
c = [1, 2, 3]

print(a is b)   # True - same object
print(a is c)   # False - different objects
print(a == c)   # True - same value
```

### Validation Code: Interning and Caching

```python
import sys

print("=== Small Integer Caching ===")
for i in range(-10, 260):
    a = i
    b = i
    if a is not b:
        print(f"First non-cached integer: {i}")
        break

# Verify the cache range
print(f"256 is cached: {256 is 256}")
print(f"257 is cached: {257 is 257}")  # Might show True due to compiler optimization

# Use a function to avoid compile-time optimization
def make_int(n):
    return n

print(f"make_int(256) is make_int(256): {make_int(256) is make_int(256)}")
print(f"make_int(257) is make_int(257): {make_int(257) is make_int(257)}")

print("\n=== String Interning ===")
# Identifier-like strings
s1 = "hello_world"
s2 = "hello_world"
print(f"'hello_world' interned: {s1 is s2}")

# Non-identifier strings
s3 = "hello world!"
s4 = "hello world!"
print(f"'hello world!' interned: {s3 is s4}")

# Manual interning
s5 = sys.intern("hello world!")
s6 = sys.intern("hello world!")
print(f"After intern(): {s5 is s6}")

print("\n=== Performance of 'is' vs '==' ===")
import timeit

long_string = "a" * 10000
same_ref = long_string
equal_string = "a" * 10000

is_time = timeit.timeit(lambda: long_string is same_ref, number=1000000)
eq_time = timeit.timeit(lambda: long_string == equal_string, number=1000000)

print(f"'is' comparison: {is_time:.4f}s")
print(f"'==' comparison: {eq_time:.4f}s")
print(f"'is' is {eq_time/is_time:.1f}x faster")
```

---

## 8. The `__slots__` Optimization

`__slots__` is one of the most powerful memory optimizations for Python classes. It changes objects from using a dynamic dictionary to a fixed-size C array.

### 8.1 The Problem with `__dict__`

In a standard class, every instance has two hidden pointers:

- `__dict__`: A `PyDictObject` (hash table) storing attributes
- `__weakref__`: A pointer for weak references

```python
class Standard:
    def __init__(self, x, y):
        self.x = x
        self.y = y

obj = Standard(1, 2)
print(obj.__dict__)  # {'x': 1, 'y': 2}
```

**Memory Cost**:

- Header: 16 bytes
- `__dict__` pointer: 8 bytes
- `__weakref__` pointer: 8 bytes
- The dictionary itself: ~240 bytes (even when empty)
- **Total**: ~272+ bytes per instance

### 8.2 How `__slots__` Works

When you define `__slots__`, CPython:

1. **Removes** the `__dict__` pointer
2. **Removes** the `__weakref__` pointer
3. **Reserves** specific offsets in the object's memory for each slot

```python
class Slotted:
    __slots__ = ('x', 'y')

    def __init__(self, x, y):
        self.x = x
        self.y = y

obj = Slotted(1, 2)
# obj.__dict__  # AttributeError: 'Slotted' object has no attribute '__dict__'
```

**Memory Cost**:

- Header: 16 bytes
- Slot x: 8 bytes (pointer)
- Slot y: 8 bytes (pointer)
- **Total**: 32 bytes per instance

### 8.3 Why `__slots__` is Faster

#### Accessing `__dict__` (The Slow Way)

```
1. Load object address
2. Load __dict__ pointer address
3. Dereference to find the Dict
4. Call PyDict_GetItem (hash table lookup)
5. Hash the attribute name string
6. Handle potential hash collisions
7. Return the pointer
```

#### Accessing `__slots__` (The Fast Way)

Python uses **Member Descriptors**. When the class is created, CPython calculates the exact byte offset:

```
1. Load object address
2. Add pre-calculated offset (e.g., address + 16)
3. Load pointer from that memory location
```

This bypasses hash table logic entirely—just pointer arithmetic and one memory dereference.

### 8.4 Memory Layout Comparison

#### Standard Object

```
┌─────────────────────────────────────┐     ┌─────────────────────────┐
│ PyObject Header (16 bytes)          │     │ __dict__ (PyDictObject) │
│ ├─ ob_refcnt                        │     │ Hash table overhead     │
│ └─ ob_type                          │     │ ~240 bytes minimum      │
├─────────────────────────────────────┤     ├─────────────────────────┤
│ __dict__ pointer (8 bytes)──────────┼────→│ 'x': → value            │
├─────────────────────────────────────┤     │ 'y': → value            │
│ __weakref__ pointer (8 bytes)       │     └─────────────────────────┘
└─────────────────────────────────────┘
```

#### Slotted Object

```
┌─────────────────────────────────────┐
│ PyObject Header (16 bytes)          │
│ ├─ ob_refcnt                        │
│ └─ ob_type                          │
├─────────────────────────────────────┤
│ x slot (8 bytes) → value            │
├─────────────────────────────────────┤
│ y slot (8 bytes) → value            │
└─────────────────────────────────────┘
```

### 8.5 Limitations and Gotchas

| Limitation | Explanation |
|------------|-------------|
| **Fixed Attributes** | Cannot add new attributes at runtime |
| **No Weakrefs** | Must add `'__weakref__'` to `__slots__` explicitly |
| **Inheritance Issues** | Child classes need `__slots__ = ()` to stay slim |
| **Variable-Length Types** | Cannot add non-empty `__slots__` to `int`, `str` subclasses |

### 8.6 Modern Python: `@dataclass(slots=True)`

Python 3.10+ provides a clean way to use slots:

```python
from dataclasses import dataclass

@dataclass(slots=True)
class FastPoint:
    x: float
    y: float
    label: str
```

### 8.7 When to Use `__slots__`

| Use Case | Recommendation |
|----------|----------------|
| Creating millions of instances | **Yes** - significant memory savings |
| Performance-critical attribute access | **Yes** - faster access |
| Need to add attributes dynamically | **No** - use standard class |
| Small number of instances | **No** - optimization unnecessary |
| ORM models / framework objects | **Maybe** - check framework support |

### Validation Code: `__slots__` Performance

```python
import sys
import timeit

class Standard:
    def __init__(self, x, y, z):
        self.x = x
        self.y = y
        self.z = z

class Slotted:
    __slots__ = ('x', 'y', 'z')

    def __init__(self, x, y, z):
        self.x = x
        self.y = y
        self.z = z

# Memory comparison
std_obj = Standard(1, 2, 3)
slot_obj = Slotted(1, 2, 3)

std_size = sys.getsizeof(std_obj) + sys.getsizeof(std_obj.__dict__)
slot_size = sys.getsizeof(slot_obj)

print("=== Memory Usage ===")
print(f"Standard: {sys.getsizeof(std_obj)} + {sys.getsizeof(std_obj.__dict__)} (__dict__) = {std_size} bytes")
print(f"Slotted:  {slot_size} bytes")
print(f"Savings:  {std_size - slot_size} bytes per instance ({(1 - slot_size/std_size)*100:.1f}%)")

# Speed comparison
print("\n=== Attribute Access Speed ===")
std_time = timeit.timeit(lambda: std_obj.x, number=1000000)
slot_time = timeit.timeit(lambda: slot_obj.x, number=1000000)

print(f"Standard access: {std_time:.4f}s")
print(f"Slotted access:  {slot_time:.4f}s")
print(f"Speedup: {(std_time/slot_time - 1)*100:.1f}%")

# Creation speed
print("\n=== Object Creation Speed ===")
std_create = timeit.timeit(lambda: Standard(1, 2, 3), number=1000000)
slot_create = timeit.timeit(lambda: Slotted(1, 2, 3), number=1000000)

print(f"Standard creation: {std_create:.4f}s")
print(f"Slotted creation:  {slot_create:.4f}s")

# Memory with many instances
print("\n=== Memory with 100,000 instances ===")
import gc
gc.collect()

try:
    import tracemalloc
    tracemalloc.start()

    standard_list = [Standard(i, i+1, i+2) for i in range(100000)]
    std_mem = tracemalloc.get_traced_memory()[0] / 1024 / 1024

    del standard_list
    gc.collect()
    tracemalloc.stop()

    tracemalloc.start()
    slotted_list = [Slotted(i, i+1, i+2) for i in range(100000)]
    slot_mem = tracemalloc.get_traced_memory()[0] / 1024 / 1024

    print(f"Standard (100K): {std_mem:.2f} MB")
    print(f"Slotted (100K):  {slot_mem:.2f} MB")
    print(f"Memory saved:    {std_mem - slot_mem:.2f} MB")

    del slotted_list
    tracemalloc.stop()
except ImportError:
    print("tracemalloc not available")

# Demonstrating limitation: no dynamic attributes
print("\n=== Limitations ===")
std_obj.new_attr = "works"
print(f"Standard can add attributes: {std_obj.new_attr}")

try:
    slot_obj.new_attr = "fails"
except AttributeError as e:
    print(f"Slotted cannot add attributes: {e}")
```

---

## 9. Weak References: Breaking the Reference Count Grip

In Python's reference counting system, an object stays alive as long as at least one reference points to it. But what if you need to reference an object **without** preventing its garbage collection? This is where **weak references** come in.

### 9.1 What is a Weak Reference?

A **weak reference** is a reference to an object that does **not** increment its `ob_refcnt`. This allows the garbage collector to destroy the object even while weak references to it exist.

| Reference Type | Effect on `ob_refcnt` | Object Lifetime |
|---------------|----------------------|-----------------|
| **Strong** (normal) | Increments by 1 | Keeps object alive |
| **Weak** | No change | Does NOT keep object alive |

When the object is garbage collected, calling the weak reference returns `None` instead of the object.

### 9.2 Weak References at the C Level

At the C level, weak references are implemented through the `PyWeakReference` structure. Every object that supports weak references has a slot for a pointer to a **linked list of weak references**:

```c
// Simplified view of weak reference support in objects
struct SomeObject {
    PyObject_HEAD
    // ... object-specific fields ...
    PyObject *weakreflist;  // Head of the weak reference list (or NULL)
};
```

The `weakreflist` pointer (exposed as `__weakref__` in Python) is what allows the `weakref` module to track all weak references to an object. When the object's `ob_refcnt` hits 0:

1. The object's `tp_dealloc` is called
2. Before freeing memory, Python traverses the `weakreflist`
3. Each weak reference in the list is **invalidated** (set to reference `None`)
4. Memory is freed

**Critical Insight**: This is why you must include `'__weakref__'` in `__slots__` to enable weak reference support—you're explicitly reserving the 8-byte pointer for the weak reference list.

### 9.3 The `__weakref__` Slot and `__slots__`

In a standard class (with `__dict__`), Python automatically allocates the `__weakref__` slot:

```python
class Standard:
    pass

obj = Standard()
import weakref
ref = weakref.ref(obj)  # Works fine
```

But when you use `__slots__`, you **remove** the automatic `__weakref__` allocation:

```python
class SlottedNoWeakref:
    __slots__ = ('x', 'y')

obj = SlottedNoWeakref()
import weakref
ref = weakref.ref(obj)  # TypeError: cannot create weak reference to 'SlottedNoWeakref' object
```

To enable weak references with `__slots__`, explicitly include `'__weakref__'`:

```python
class SlottedWithWeakref:
    __slots__ = ('x', 'y', '__weakref__')

obj = SlottedWithWeakref()
import weakref
ref = weakref.ref(obj)  # Now works!
```

### 9.4 Memory Layout with `__weakref__`

```
┌─────────────────────────────────────┐
│ PyObject Header (16 bytes)          │
│ ├─ ob_refcnt                        │
│ └─ ob_type                          │
├─────────────────────────────────────┤
│ x slot (8 bytes) → value            │
├─────────────────────────────────────┤
│ y slot (8 bytes) → value            │
├─────────────────────────────────────┤
│ __weakref__ slot (8 bytes)          │
│ └─ NULL or → WeakReference list     │
└─────────────────────────────────────┘
```

### 9.5 Types That Support Weak References

Not all Python objects support weak references. The support depends on whether the type has the `tp_weaklistoffset` field set:

| Type | Supports Weakref | Reason |
|------|-----------------|--------|
| User-defined classes | ✅ Yes | Have `__weakref__` slot |
| Functions | ✅ Yes | Built into function objects |
| Methods | ✅ Yes | Built into method objects |
| Generators | ✅ Yes | Built into generator objects |
| `int`, `str`, `float` | ❌ No | Immutable, often cached |
| `list`, `dict`, `set` | ❌ No | Performance optimization |
| `tuple`, `frozenset` | ❌ No | Immutable |

**Why Built-ins Don't Support Weakrefs**: Adding weak reference support would add 8 bytes to every instance and complicate the highly-optimized C implementations of these types.

### 9.6 Basic Weak Reference Usage

```python
import weakref

class LargeObject:
    def __init__(self, name):
        self.name = name
        self.data = bytearray(1024 * 1024)  # 1 MB

    def __repr__(self):
        return f"LargeObject({self.name!r})"

# Create object and weak reference
obj = LargeObject("important")
weak_ref = weakref.ref(obj)

# Access through weak reference
print(f"Object exists: {weak_ref()}")  # Output: LargeObject('important')

# Delete the strong reference
del obj

# Now the weak reference returns None
print(f"After deletion: {weak_ref()}")  # Output: None
```

### 9.7 Weak Reference with Callback

You can register a callback that's invoked when the referenced object is about to be destroyed:

```python
import weakref

def cleanup_callback(ref):
    print(f"Object referenced by {ref} is being destroyed!")

class Resource:
    def __init__(self, name):
        self.name = name

resource = Resource("database_connection")
weak_ref = weakref.ref(resource, cleanup_callback)

print(f"Resource active: {weak_ref()}")
del resource  # Triggers: "Object referenced by <weakref ...> is being destroyed!"
print(f"After deletion: {weak_ref()}")
```

### 9.8 Common Use Case 1: Caching with `WeakValueDictionary`

A normal dictionary keeps objects alive indefinitely. A `WeakValueDictionary` allows cached objects to be garbage collected when no longer used elsewhere:

```python
import weakref

class Image:
    def __init__(self, name):
        self.name = name
        self.data = bytearray(1024 * 1024)  # 1 MB per image

    def __repr__(self):
        return f"Image({self.name!r})"

    def __del__(self):
        print(f"  [GC] Image '{self.name}' deallocated")

# A cache that doesn't prevent garbage collection
cache = weakref.WeakValueDictionary()

def get_image(name):
    """Load image from cache or create new."""
    if name in cache:
        print(f"Cache hit for '{name}'")
        return cache[name]

    print(f"Loading '{name}' (cache miss)")
    img = Image(name)
    cache[name] = img
    return img

# Usage demonstration
print("=== Creating images ===")
img1 = get_image("logo.png")
img2 = get_image("banner.png")
print(f"Cache size: {len(cache)}")

print("\n=== Getting cached image ===")
img1_again = get_image("logo.png")  # Cache hit

print("\n=== Deleting img1 (but img1_again still holds reference) ===")
del img1
print(f"Cache size: {len(cache)}")  # Still 2

print("\n=== Deleting img1_again (no more references to logo.png) ===")
del img1_again
print(f"Cache size: {len(cache)}")  # Now 1, logo.png was cleaned up

print("\n=== Deleting img2 ===")
del img2
print(f"Cache size: {len(cache)}")  # Now 0
```

### 9.9 Common Use Case 2: Observer Pattern (Preventing Memory Leaks)

In the Observer pattern, a "Subject" maintains a list of "Observers" to notify. Without weak references, observers can never be garbage collected while registered:

```python
import weakref

class Button:
    """A button that notifies observers when clicked."""

    def __init__(self, name):
        self.name = name
        self._observers = []

    def register(self, callback):
        """Register an observer using a weak reference to the method."""
        # WeakMethod is needed for bound methods
        self._observers.append(weakref.WeakMethod(callback))

    def click(self):
        """Simulate button click and notify all active observers."""
        print(f"Button '{self.name}' clicked!")
        # Clean up dead references and notify active ones
        active_observers = []
        for ref in self._observers:
            callback = ref()
            if callback is not None:
                callback()
                active_observers.append(ref)
            else:
                print("  (Cleaned up dead observer)")
        self._observers = active_observers

class Logger:
    """An observer that logs button clicks."""

    def __init__(self, name):
        self.name = name

    def on_button_click(self):
        print(f"  Logger '{self.name}': Button was clicked!")

    def __del__(self):
        print(f"  [GC] Logger '{self.name}' deallocated")

# Demo
print("=== Setup ===")
button = Button("Submit")
logger1 = Logger("FileLogger")
logger2 = Logger("ConsoleLogger")

button.register(logger1.on_button_click)
button.register(logger2.on_button_click)

print("\n=== First click (both loggers active) ===")
button.click()

print("\n=== Delete logger1 ===")
del logger1  # Logger is deallocated immediately

print("\n=== Second click (only logger2 remains) ===")
button.click()  # Only logger2 notified, dead reference cleaned up

print("\n=== Delete logger2 ===")
del logger2

print("\n=== Third click (no observers) ===")
button.click()
```

### 9.10 Common Use Case 3: Breaking Circular References

When two objects reference each other, they create a cycle that requires the garbage collector to break. Using a weak reference for one direction eliminates the cycle:

```python
import weakref
import gc

class Parent:
    def __init__(self, name):
        self.name = name
        self.child = None

    def __del__(self):
        print(f"  [GC] Parent '{self.name}' deallocated")

class ChildStrong:
    """Child with strong reference to parent - creates cycle."""
    def __init__(self, name, parent):
        self.name = name
        self.parent = parent  # Strong reference!
        parent.child = self

    def __del__(self):
        print(f"  [GC] ChildStrong '{self.name}' deallocated")

class ChildWeak:
    """Child with weak reference to parent - no cycle."""
    def __init__(self, name, parent):
        self.name = name
        self._parent_ref = weakref.ref(parent)  # Weak reference!
        parent.child = self

    @property
    def parent(self):
        """Access parent through weak reference."""
        return self._parent_ref()

    def __del__(self):
        print(f"  [GC] ChildWeak '{self.name}' deallocated")

print("=== Scenario 1: Strong reference creates cycle ===")
gc.collect()  # Clear any pending garbage
p1 = Parent("P1")
c1 = ChildStrong("C1", p1)
del p1
del c1
print("After del: Objects still alive (cycle exists)")
print(f"Collecting garbage: {gc.collect()} objects freed")

print("\n=== Scenario 2: Weak reference prevents cycle ===")
gc.collect()
p2 = Parent("P2")
c2 = ChildWeak("C2", p2)
del p2  # Parent deallocated immediately!
del c2  # Child deallocated immediately!
print("After del: Both objects deallocated (no cycle)")
print(f"Collecting garbage: {gc.collect()} objects freed")
```

### 9.11 Custom Interning Pattern with Weak References

You can implement a `sys.intern()`-like pattern for custom objects using `WeakValueDictionary`. This ensures:

1. Objects with the same state share memory
2. Unused objects are automatically garbage collected

```python
import weakref

class Point:
    """An immutable point class with automatic interning."""

    # Private pool of interned points
    _pool = weakref.WeakValueDictionary()

    def __new__(cls, x, y):
        # Create a hashable key for this state
        key = (x, y)

        # Check if an equivalent point already exists
        if key in cls._pool:
            return cls._pool[key]

        # Create new instance
        instance = super().__new__(cls)
        instance._x = x
        instance._y = y

        # Store in pool (weak reference)
        cls._pool[key] = instance
        return instance

    @property
    def x(self):
        return self._x

    @property
    def y(self):
        return self._y

    def __repr__(self):
        return f"Point({self._x}, {self._y})"

    def __hash__(self):
        return hash((self._x, self._y))

    def __eq__(self, other):
        if isinstance(other, Point):
            return self._x == other._x and self._y == other._y
        return False

    def __del__(self):
        print(f"  [GC] {self!r} deallocated")

# Demonstration
print("=== Interning Test ===")
p1 = Point(10, 20)
p2 = Point(10, 20)
p3 = Point(30, 40)

print(f"p1 = {p1}, id = {id(p1)}")
print(f"p2 = {p2}, id = {id(p2)}")
print(f"p3 = {p3}, id = {id(p3)}")
print(f"p1 is p2: {p1 is p2}")  # True - same object!
print(f"Pool size: {len(Point._pool)}")

print("\n=== Delete p1 (p2 still references the point) ===")
del p1
print(f"Pool size: {len(Point._pool)}")  # Still 2

print("\n=== Delete p2 (no more references to Point(10, 20)) ===")
del p2
print(f"Pool size: {len(Point._pool)}")  # Now 1

print("\n=== Create Point(10, 20) again (new object) ===")
p4 = Point(10, 20)
print(f"p4 = {p4}, id = {id(p4)}")  # Different id than before

print("\n=== Cleanup ===")
del p3
del p4
```

### 9.12 `weakref.finalize()`: Safe Cleanup

Instead of relying on `__del__` (which has issues with reference cycles), use `weakref.finalize()` for cleanup operations:

```python
import weakref
import tempfile
import os

class TempFileManager:
    """Manages a temporary file with guaranteed cleanup."""

    def __init__(self, prefix="temp"):
        # Create a temporary file
        fd, self.path = tempfile.mkstemp(prefix=prefix)
        os.close(fd)
        print(f"Created temp file: {self.path}")

        # Register cleanup that runs when object is garbage collected
        self._finalizer = weakref.finalize(
            self,
            self._cleanup,
            self.path  # Pass path as argument (not self!)
        )

    @staticmethod
    def _cleanup(path):
        """Static method to clean up the file."""
        if os.path.exists(path):
            os.unlink(path)
            print(f"Cleaned up temp file: {path}")

    def __repr__(self):
        return f"TempFileManager({self.path!r})"

# Demo
print("=== Creating temp file manager ===")
manager = TempFileManager("myapp_")

print(f"\n=== File exists: {os.path.exists(manager.path)} ===")

print("\n=== Deleting manager ===")
del manager  # Cleanup runs automatically!

# You can also call cleanup manually if needed
print("\n=== Manual cleanup example ===")
manager2 = TempFileManager("manual_")
print(f"File exists before: {os.path.exists(manager2.path)}")
manager2._finalizer()  # Clean up now
print(f"File exists after: {os.path.exists(manager2.path)}")
del manager2  # Won't run cleanup again (already done)
```

### 9.13 Weak References Performance Considerations

| Operation | Overhead |
|-----------|----------|
| Creating a weak reference | ~100-200 ns |
| Calling a weak reference | ~30-50 ns |
| Memory per weak reference | ~64 bytes |
| GC notification (cleanup) | Per weak reference to dead object |

**When to Use Weak References**:

| Scenario | Recommendation |
|----------|----------------|
| Caching large objects | ✅ Use `WeakValueDictionary` |
| Observer/callback patterns | ✅ Use `weakref.ref` or `WeakMethod` |
| Parent-child relationships | ✅ Child → Parent should be weak |
| High-frequency access patterns | ⚠️ Overhead may matter |
| Small objects with many instances | ⚠️ 64 bytes per ref adds up |

### Validation Code: Weak References

```python
"""
Weak Reference Validation Script
================================
Demonstrates all aspects of weak references in Python.
"""

import weakref
import gc
import sys
import ctypes

class PyObject(ctypes.Structure):
    _fields_ = [
        ("ob_refcnt", ctypes.c_ssize_t),
        ("ob_type", ctypes.c_void_p),
    ]

def get_refcount(obj):
    return PyObject.from_address(id(obj)).ob_refcnt

print("=" * 60)
print("WEAK REFERENCE VALIDATION")
print("=" * 60)

# ============================================================
# 1. BASIC WEAK REFERENCE
# ============================================================

print("\n" + "=" * 60)
print("1. BASIC WEAK REFERENCE (Does NOT increase refcount)")
print("=" * 60)

class TestObject:
    def __init__(self, name):
        self.name = name

    def __del__(self):
        print(f"  [GC] TestObject '{self.name}' deallocated")

obj = TestObject("Alpha")
print(f"Created object, refcount: {get_refcount(obj)}")

# Strong reference increases refcount
strong = obj
print(f"After strong reference, refcount: {get_refcount(obj)}")

# Weak reference does NOT increase refcount
weak = weakref.ref(obj)
print(f"After weak reference, refcount: {get_refcount(obj)}")

# Access through weak reference
print(f"Accessing via weak(): {weak()}")

del strong
print(f"After del strong, refcount: {get_refcount(obj)}")

del obj
print(f"After del obj, weak() returns: {weak()}")

# ============================================================
# 2. SLOTS AND WEAKREF
# ============================================================

print("\n" + "=" * 60)
print("2. __slots__ AND __weakref__")
print("=" * 60)

class NoWeakref:
    __slots__ = ('value',)

class WithWeakref:
    __slots__ = ('value', '__weakref__')

no_wr = NoWeakref()
no_wr.value = 42

with_wr = WithWeakref()
with_wr.value = 42

print(f"NoWeakref size: {sys.getsizeof(no_wr)} bytes")
print(f"WithWeakref size: {sys.getsizeof(with_wr)} bytes")
print(f"Difference: {sys.getsizeof(with_wr) - sys.getsizeof(no_wr)} bytes (__weakref__ slot)")

try:
    weakref.ref(no_wr)
    print("NoWeakref: weakref.ref() succeeded")
except TypeError as e:
    print(f"NoWeakref: {e}")

try:
    wr = weakref.ref(with_wr)
    print(f"WithWeakref: weakref.ref() succeeded, returns {wr()}")
except TypeError as e:
    print(f"WithWeakref: {e}")

# ============================================================
# 3. WeakValueDictionary CACHING
# ============================================================

print("\n" + "=" * 60)
print("3. WeakValueDictionary CACHING")
print("=" * 60)

class CachedItem:
    def __init__(self, key):
        self.key = key

    def __del__(self):
        print(f"  [GC] CachedItem '{self.key}' deallocated")

cache = weakref.WeakValueDictionary()

# Add items
items = {}
for i in range(3):
    key = f"item_{i}"
    items[key] = CachedItem(key)
    cache[key] = items[key]

print(f"Cache size with strong refs: {len(cache)}")

# Remove some strong references
del items["item_0"]
del items["item_1"]
print(f"Cache size after deleting 2 strong refs: {len(cache)}")

# Remaining items
print(f"Remaining in cache: {list(cache.keys())}")

# ============================================================
# 4. WEAK METHODS
# ============================================================

print("\n" + "=" * 60)
print("4. WEAK METHODS (for bound methods)")
print("=" * 60)

class Handler:
    def __init__(self, name):
        self.name = name

    def handle(self):
        print(f"  Handler '{self.name}' called")

    def __del__(self):
        print(f"  [GC] Handler '{self.name}' deallocated")

handler = Handler("MyHandler")

# Regular weakref on bound method doesn't work as expected
regular_ref = weakref.ref(handler.handle)
print(f"Regular weakref to bound method: {regular_ref()}")  # None! (method was temp object)

# Use WeakMethod for bound methods
weak_method = weakref.WeakMethod(handler.handle)
print(f"WeakMethod: {weak_method()}")

# Call the weak method
callback = weak_method()
if callback:
    callback()

del handler
print(f"After del handler, WeakMethod returns: {weak_method()}")

# ============================================================
# 5. FINALIZE FOR CLEANUP
# ============================================================

print("\n" + "=" * 60)
print("5. weakref.finalize() FOR CLEANUP")
print("=" * 60)

class Resource:
    def __init__(self, name):
        self.name = name
        print(f"  Resource '{name}' acquired")

        # Register cleanup
        self._finalizer = weakref.finalize(
            self,
            lambda n: print(f"  Resource '{n}' released"),
            self.name  # Pass name, not self
        )

resource = Resource("Database")
print(f"Finalizer alive: {resource._finalizer.alive}")

del resource  # Cleanup runs automatically
print("After del resource")

# ============================================================
# 6. BREAKING CYCLES WITH WEAKREF
# ============================================================

print("\n" + "=" * 60)
print("6. BREAKING CYCLES WITH WEAKREF")
print("=" * 60)

gc.collect()  # Clear pending garbage

class Node:
    def __init__(self, name):
        self.name = name
        self._parent = None
        self.children = []

    @property
    def parent(self):
        if self._parent is None:
            return None
        return self._parent()  # Dereference weak ref

    @parent.setter
    def parent(self, value):
        if value is None:
            self._parent = None
        else:
            self._parent = weakref.ref(value)  # Store as weak ref

    def add_child(self, child):
        self.children.append(child)  # Strong reference to child
        child.parent = self  # Weak reference to parent

    def __del__(self):
        print(f"  [GC] Node '{self.name}' deallocated")

root = Node("root")
child1 = Node("child1")
child2 = Node("child2")

root.add_child(child1)
root.add_child(child2)

print(f"Child1's parent: {child1.parent.name if child1.parent else None}")

# Delete all names
del child1
del child2
del root  # All deallocated immediately - no cycle!

print(f"GC collected: {gc.collect()} objects")

print("\n" + "=" * 60)
print("VALIDATION COMPLETE")
print("=" * 60)
```

---

## 10. Data Structures: Performance and Memory Analysis

Understanding the C-level implementation of Python's data structures explains their performance characteristics.

### 10.1 Why Some Structures Are Faster

#### List vs Tuple

| Aspect | List | Tuple |
|--------|------|-------|
| Memory Layout | Header + pointer to external array | Header + inline elements |
| Pointer Dereferences | 2 | 1 |
| Allocation | Over-allocated for growth | Exact size |
| Use Case | Dynamic collections | Fixed data |

#### List vs Dict (for Lookups)

| Aspect | List | Dict |
|--------|------|------|
| Search Mechanism | Linear scan O(n) | Hash table O(1) |
| Memory Usage | Lower | 2.5x-4x higher |
| Use Case | Ordered data, iteration | Key-value mapping, lookups |

#### String vs List of Characters

| Aspect | String | List of Chars |
|--------|--------|---------------|
| Storage | Compact (PEP 393) | 28+ bytes per character |
| Immutability | Enables interning | N/A |
| Concatenation | O(n) per concat | O(1) amortized append |

### 10.2 Time Complexity

| Operation | `list` | `tuple` | `dict` | `set` | `deque` |
|-----------|--------|---------|--------|-------|---------|
| Index Access `[i]` | O(1) | O(1) | N/A | N/A | O(n) middle |
| Lookup by Value | O(n) | O(n) | O(1) | O(1) | O(n) |
| Append/Add End | O(1)* | N/A | O(1) | O(1) | O(1) |
| Insert Middle | O(n) | N/A | N/A | N/A | O(n) |
| Delete by Index | O(n) | N/A | O(1) | O(1) | O(1) ends |
| Pop End | O(1) | N/A | N/A | O(1) | O(1) |
| Pop Beginning | O(n) | N/A | N/A | N/A | O(1) |
| Iteration | O(n) | O(n) | O(n) | O(n) | O(n) |

\* Amortized—occasional O(n) when resizing

### 10.3 Space Complexity (64-bit Systems)

| Type | Base Size | Per-Element Cost | Notes |
|------|-----------|------------------|-------|
| `int` | 28 bytes | +4-8 bytes per digit | Small ints are cached |
| `float` | 24 bytes | Fixed | Single precision |
| `str` | 49+ bytes | 1-4 bytes per char | PEP 393 compact |
| `list` | 56 bytes | +8 bytes per pointer | Over-allocates |
| `tuple` | 40 bytes | +8 bytes per pointer | Exact allocation |
| `dict` | 240 bytes | ~2-3x entry size | Sparse hash table |
| `set` | 216 bytes | Similar to dict | Hash table |

### 10.4 Dictionary Deep Dive

When you access `my_dict[key]`, the C code:

1. **Hashes** the key using `tp_hash`
2. **Masks** the hash to fit the current table size
3. **Probes**: If collision, uses perturbation formula to find next slot
4. **Compares**: Checks if keys are equal using `tp_richcompare`

**Performance Warning**: Poor hash functions causing many collisions can degrade O(1) to O(n).

### 10.5 Choosing the Right Structure

| Need | Best Choice | Why |
|------|-------------|-----|
| Ordered data, fast index access | `list` | O(1) indexing |
| Fixed data, memory efficiency | `tuple` | Lower overhead |
| Fast membership testing | `set` | O(1) lookup |
| Key-value mapping | `dict` | O(1) lookup by key |
| FIFO/LIFO queue | `collections.deque` | O(1) both ends |
| Raw numeric data | `array.array` / NumPy | No PyObject overhead |

### Validation Code: Performance Comparison

```python
import sys
import timeit
from collections import deque

# Size comparison
print("=== Memory Size Comparison ===")
data = list(range(1000))

l = list(data)
t = tuple(data)
s = set(data)
d = {i: i for i in data}

print(f"list (1000 items):  {sys.getsizeof(l):,} bytes")
print(f"tuple (1000 items): {sys.getsizeof(t):,} bytes")
print(f"set (1000 items):   {sys.getsizeof(s):,} bytes")
print(f"dict (1000 items):  {sys.getsizeof(d):,} bytes")

# Lookup comparison
print("\n=== Lookup Performance (finding 500 in 1000 items) ===")
target = 500

list_lookup = timeit.timeit(lambda: target in l, number=100000)
tuple_lookup = timeit.timeit(lambda: target in t, number=100000)
set_lookup = timeit.timeit(lambda: target in s, number=100000)
dict_lookup = timeit.timeit(lambda: target in d, number=100000)

print(f"list:  {list_lookup:.4f}s (O(n) - linear scan)")
print(f"tuple: {tuple_lookup:.4f}s (O(n) - linear scan)")
print(f"set:   {set_lookup:.4f}s (O(1) - hash lookup)")
print(f"dict:  {dict_lookup:.4f}s (O(1) - hash lookup)")

# List vs Tuple creation
print("\n=== Creation Speed ===")
list_create = timeit.timeit(lambda: [1, 2, 3, 4, 5], number=1000000)
tuple_create = timeit.timeit(lambda: (1, 2, 3, 4, 5), number=1000000)

print(f"list creation:  {list_create:.4f}s")
print(f"tuple creation: {tuple_create:.4f}s")
print(f"Tuple is {(list_create/tuple_create - 1)*100:.1f}% faster")

# Deque vs List for queue operations
print("\n=== Queue Operations (pop from front) ===")
def list_queue_pop():
    lst = list(range(1000))
    while lst:
        lst.pop(0)  # O(n) - shifts all elements

def deque_queue_pop():
    dq = deque(range(1000))
    while dq:
        dq.popleft()  # O(1)

list_q_time = timeit.timeit(list_queue_pop, number=1000)
deque_q_time = timeit.timeit(deque_queue_pop, number=1000)

print(f"list.pop(0):     {list_q_time:.4f}s")
print(f"deque.popleft(): {deque_q_time:.4f}s")
print(f"Deque is {(list_q_time/deque_q_time):.1f}x faster for queue operations")

# String building
print("\n=== String Building ===")
def concat_strings():
    s = ""
    for i in range(1000):
        s += str(i)
    return s

def join_strings():
    parts = []
    for i in range(1000):
        parts.append(str(i))
    return "".join(parts)

concat_time = timeit.timeit(concat_strings, number=1000)
join_time = timeit.timeit(join_strings, number=1000)

print(f"String concatenation: {concat_time:.4f}s")
print(f"List + join:          {join_time:.4f}s")
print(f"Join is {(concat_time/join_time):.1f}x faster")
```

---

## 11. The Python Stack: Virtual vs Native

Understanding Python's stack architecture is crucial for debugging and performance optimization.

### 11.1 Two Different Stacks

When you call a function in Python, it **doesn't** push variables onto the CPU's hardware stack like C does. Instead, Python maintains **two separate stacks**:

| Stack | Location | Purpose |
|-------|----------|---------|
| Python Virtual Stack | Heap | Function frames, local variables |
| Native C Stack | Hardware | Interpreter execution (C code) |

### 11.2 The Python Virtual Stack (PyFrameObject)

When you call a function, Python creates a `PyFrameObject` **on the heap**.

Each frame contains:

- `f_localsplus`: C-array of local variables (pointers to PyObjects)
- `f_valuestack`: Evaluation stack for intermediate results
- `f_code`: Reference to the code object
- `f_back`: Pointer to the calling frame

```python
import sys

def inner():
    frame = sys._getframe()
    print(f"Current function: {frame.f_code.co_name}")
    print(f"Local variables: {frame.f_locals}")
    print(f"Called from: {frame.f_back.f_code.co_name}")

def outer():
    x = 42
    inner()

outer()
```

### 11.3 Why Python Separates Them

In a standard C program, deep recursion causes a **Stack Overflow** (hardware stack runs out, typically 8MB).

In Python, you get a `RecursionError`. This is because Python:

1. Checks the depth of the Frame Stack (on the heap)
2. Protects the C Stack from being exhausted
3. Raises a clean Python exception instead of a segfault

```python
import sys
print(f"Default recursion limit: {sys.getrecursionlimit()}")

# You can change it (carefully!)
# sys.setrecursionlimit(10000)
```

### 11.4 Inspecting the Stack

```python
import inspect
import traceback

def level_3():
    print("=== Current Stack ===")
    for frame_info in inspect.stack():
        print(f"  {frame_info.function} at {frame_info.filename}:{frame_info.lineno}")

    print("\n=== Current Frame Details ===")
    frame = inspect.currentframe()
    print(f"Frame code object: {frame.f_code}")
    print(f"Local namespace: {frame.f_locals}")
    print(f"Line number: {frame.f_lineno}")

def level_2():
    x = "level 2 variable"
    level_3()

def level_1():
    y = "level 1 variable"
    level_2()

level_1()
```

### 11.5 Accessing the C Stack (Advanced)

Using `ctypes`, you can peek at the approximate C stack location:

```python
import ctypes

def get_stack_pointer():
    """Get approximate C stack pointer location."""
    dummy = ctypes.c_int(0)
    return ctypes.addressof(dummy)

def nested(depth):
    if depth == 0:
        return get_stack_pointer()
    return nested(depth - 1)

# Observe stack growth with recursion
sp_0 = nested(0)
sp_10 = nested(10)
sp_100 = nested(100)

print(f"Stack pointer at depth 0:   {hex(sp_0)}")
print(f"Stack pointer at depth 10:  {hex(sp_10)}")
print(f"Stack pointer at depth 100: {hex(sp_100)}")
print(f"Stack grows {'down' if sp_100 < sp_0 else 'up'} in memory")
```

---

## 12. Asynchronous Memory Management

In `asyncio`, we have one thread managing thousands of "fragmented" stacks. Understanding this is crucial for building high-performance async applications.

### 12.1 From Hardware Stack to Heap-Allocated Frames

In synchronous Python, when `func_a` calls `func_b`, a new frame is pushed. When `func_b` returns, memory is effectively cleared.

In `asyncio`, coroutines are **objects living on the Heap**. When you `await`:

1. Current execution state (locals, instruction pointer) is **suspended**
2. The `PyFrameObject` is **preserved** on the heap
3. Control yields back to the **Event Loop**

### 12.2 Memory Overhead of Async Tasks

Every `asyncio.create_task(coro())` creates a `Task` object:

| Component | Memory |
|-----------|--------|
| Task wrapper | ~200-300 bytes |
| Coroutine frame | Varies (depends on locals) |
| **Simple sleeping task** | ~2-4 KB total |

**Why This Matters**: You can have 10,000 concurrent tasks using ~40MB, whereas 10,000 OS threads would use 20-80GB (2-8MB per thread stack).

### 12.3 Memory Traps in Async Code

#### Unawaited Tasks ("Zombies")

If you create a task and don't await it (or it gets stuck), all local variables in that frame keep their `ob_refcnt` high:

```python
import asyncio

async def leaky():
    large_data = bytearray(1024 * 1024)  # 1 MB
    while True:
        await asyncio.sleep(1)
        # This task holds large_data forever

# If you forget to cancel this, 1 MB is leaked
```

#### Traceback Memory

When an exception occurs, the `Traceback` object holds references to the `Frame`, which holds references to all `Locals`:

```python
import sys

def problematic():
    large_object = [0] * 1000000
    raise ValueError("oops")

try:
    problematic()
except:
    exc_info = sys.exc_info()
    # exc_info[2] (traceback) keeps large_object alive!
```

### 12.4 ContextVars: Thread-Local for Async

Since all tasks run in one thread, `threading.local()` doesn't work. Use `contextvars`:

```python
import asyncio
from contextvars import ContextVar

request_id: ContextVar[str] = ContextVar('request_id', default='unknown')

async def process_request(req_id: str):
    request_id.set(req_id)
    await do_work()

async def do_work():
    # Access the context variable - correct for this task!
    print(f"Processing {request_id.get()}")
```

**Memory Note**: Excessive use of large `ContextVar` values can increase fragmentation in PyMalloc (Layer 1).

### 12.5 Sync vs Async Memory Comparison

| Feature | Synchronous (Threads) | Asynchronous (asyncio) |
|---------|----------------------|------------------------|
| Stack Location | OS-managed hardware | Heap-managed frames |
| Memory per Unit | Large (MBs) | Small (KBs) |
| Switching Cost | Kernel context switch | User-space pointer switch |
| Deallocation | Immediate on return | On task completion + GC |

### 12.6 Best Practices for Async Memory

```python
import asyncio

# 1. Limit concurrency to prevent heap exhaustion
async def controlled_execution(tasks, limit=100):
    semaphore = asyncio.Semaphore(limit)

    async def limited_task(task):
        async with semaphore:
            return await task

    return await asyncio.gather(*[limited_task(t) for t in tasks])

# 2. Shield critical operations
async def critical_write(data):
    # Even if outer task is cancelled, this completes
    await asyncio.shield(database.write(data))

# 3. Always clean up tasks
async def cleanup_example():
    task = asyncio.create_task(some_operation())
    try:
        await asyncio.wait_for(task, timeout=10.0)
    except asyncio.TimeoutError:
        task.cancel()
        try:
            await task
        except asyncio.CancelledError:
            pass  # Expected
```

---

## 13. Profiling and Debugging Memory

### 13.1 Using `tracemalloc`

`tracemalloc` tracks every memory block allocated by Python:

```python
import tracemalloc
import linecache

def display_top(snapshot, key_type='lineno', limit=10):
    snapshot = snapshot.filter_traces((
        tracemalloc.Filter(False, "<frozen importlib._bootstrap>"),
        tracemalloc.Filter(False, "<unknown>"),
    ))
    top_stats = snapshot.statistics(key_type)

    print(f"Top {limit} memory consumers:")
    for index, stat in enumerate(top_stats[:limit], 1):
        frame = stat.traceback[0]
        line = linecache.getline(frame.filename, frame.lineno).strip()
        print(f"#{index}: {frame.filename}:{frame.lineno}: {stat.size / 1024:.1f} KiB")
        print(f"    {line}")

# Usage
tracemalloc.start()

# Your code here
data = [list(range(1000)) for _ in range(1000)]

snapshot = tracemalloc.take_snapshot()
display_top(snapshot)
```

### 13.2 Comparing Snapshots

```python
import tracemalloc

tracemalloc.start()
snapshot1 = tracemalloc.take_snapshot()

# Allocate memory
leaky_data = [bytearray(1024) for _ in range(1000)]

snapshot2 = tracemalloc.take_snapshot()

# Compare snapshots
top_stats = snapshot2.compare_to(snapshot1, 'lineno')

print("Memory growth:")
for stat in top_stats[:5]:
    print(stat)
```

### 13.3 Using `sys.getsizeof` and `objgraph`

```python
import sys

# Basic size (doesn't include referenced objects)
lst = [1, 2, 3]
print(f"List size: {sys.getsizeof(lst)}")
print(f"Note: This doesn't include the integers themselves")

# For deep size, use a recursive function or objgraph
def deep_getsizeof(obj, seen=None):
    """Recursively calculate size of object and all references."""
    size = sys.getsizeof(obj)
    if seen is None:
        seen = set()

    obj_id = id(obj)
    if obj_id in seen:
        return 0
    seen.add(obj_id)

    if isinstance(obj, dict):
        size += sum([deep_getsizeof(v, seen) for v in obj.values()])
        size += sum([deep_getsizeof(k, seen) for k in obj.keys()])
    elif hasattr(obj, '__dict__'):
        size += deep_getsizeof(obj.__dict__, seen)
    elif hasattr(obj, '__iter__') and not isinstance(obj, (str, bytes, bytearray)):
        size += sum([deep_getsizeof(i, seen) for i in obj])

    return size

complex_obj = {'key': [1, 2, [3, 4, {'nested': 'value'}]]}
print(f"Shallow size: {sys.getsizeof(complex_obj)}")
print(f"Deep size: {deep_getsizeof(complex_obj)}")
```

### 13.4 Profiling in AWS Lambda

```python
import cProfile
import pstats
import io

def lambda_handler(event, context):
    pr = cProfile.Profile()
    pr.enable()

    # Your business logic here
    result = process_event(event)

    pr.disable()
    s = io.StringIO()
    ps = pstats.Stats(pr, stream=s).sort_stats('cumulative')
    ps.print_stats(20)  # Top 20 functions

    # Log to CloudWatch
    print(s.getvalue())
    return result
```

### 13.5 Memory Tips for Lambda

1. **Global Scope Caching**: Initialize DB connections outside the handler:

```python
import boto3

# Reused across warm invocations
dynamodb = boto3.resource('dynamodb')
table = dynamodb.Table('MyTable')

def lambda_handler(event, context):
    # Use pre-initialized client
    return table.get_item(Key={'id': event['id']})
```

2. **Streaming Large Files**:

```python
import boto3

def process_large_file(bucket, key):
    s3 = boto3.client('s3')
    response = s3.get_object(Bucket=bucket, Key=key)

    # Stream instead of reading entire file
    for line in response['Body'].iter_lines():
        process_line(line)  # O(1) memory regardless of file size
```

3. **Memory-Time Tradeoff**: More Lambda memory = more CPU. Sometimes higher memory is cheaper overall.

---

## 14. Practical Validation Scripts

This section provides comprehensive scripts to validate the concepts covered in this document.

### 14.1 Complete Memory Inspection Script

```python
"""
Python Memory Management Validation Script
==========================================
This script demonstrates and validates CPython's internal memory management.

WARNING: The segfault section at the end will crash the interpreter!
Comment it out if you don't want to crash.
"""

import sys
import ctypes
import gc
import timeit
import os

print("=" * 60)
print("PYTHON MEMORY MANAGEMENT VALIDATION")
print("=" * 60)

# ============================================================
# 1. MAPPING C STRUCTURES
# ============================================================

class PyObject(ctypes.Structure):
    """Maps to the C PyObject structure."""
    _fields_ = [
        ("ob_refcnt", ctypes.c_ssize_t),
        ("ob_type", ctypes.c_void_p),
    ]

class PyVarObject(ctypes.Structure):
    """Maps to the C PyVarObject structure."""
    _fields_ = [
        ("ob_base", PyObject),
        ("ob_size", ctypes.c_ssize_t),
    ]

def get_obj(obj):
    """Cast a Python object to its C PyObject representation."""
    return PyObject.from_address(id(obj))

def get_var_obj(obj):
    """Cast a Python object to its C PyVarObject representation."""
    return PyVarObject.from_address(id(obj))

# ============================================================
# 2. REFERENCE COUNTING
# ============================================================

print("\n" + "=" * 60)
print("2. REFERENCE COUNTING")
print("=" * 60)

x = [1, 2, 3]
print(f"Created list x = [1, 2, 3]")
print(f"  Memory address: {hex(id(x))}")
print(f"  Initial refcount: {get_obj(x).ob_refcnt}")

y = x
print(f"\nAfter y = x:")
print(f"  x refcount: {get_obj(x).ob_refcnt}")

z = x
print(f"\nAfter z = x:")
print(f"  x refcount: {get_obj(x).ob_refcnt}")

def temp_reference(data):
    print(f"  Inside function: {get_obj(data).ob_refcnt}")

print(f"\nPassing to function:")
temp_reference(x)
print(f"  After function returns: {get_obj(x).ob_refcnt}")

del y
print(f"\nAfter del y: {get_obj(x).ob_refcnt}")

del z
print(f"After del z: {get_obj(x).ob_refcnt}")

# ============================================================
# 3. REFERENCE CYCLES
# ============================================================

print("\n" + "=" * 60)
print("3. REFERENCE CYCLES")
print("=" * 60)

class Node:
    def __init__(self, name):
        self.name = name
        self.ref = None

    def __del__(self):
        print(f"  [GC] Node '{self.name}' deallocated")

print("Creating cycle: a -> b -> a")
a = Node("A")
b = Node("B")
a.ref = b
b.ref = a

a_id, b_id = id(a), id(b)
print(f"  A refcount: {PyObject.from_address(a_id).ob_refcnt}")
print(f"  B refcount: {PyObject.from_address(b_id).ob_refcnt}")

print("\nDeleting names (but cycle keeps objects alive)...")
del a
del b

print(f"  A refcount after del: {PyObject.from_address(a_id).ob_refcnt}")
print(f"  B refcount after del: {PyObject.from_address(b_id).ob_refcnt}")

print("\nTriggering GC...")
collected = gc.collect()
print(f"  Objects collected: {collected}")

# ============================================================
# 4. PyVarObject - ob_size
# ============================================================

print("\n" + "=" * 60)
print("4. PyVarObject - ob_size")
print("=" * 60)

my_list = [1, 2, 3, 4, 5]
my_tuple = (1, 2, 3, 4, 5)
my_str = "hello"

print(f"list [1,2,3,4,5]:")
print(f"  ob_size: {get_var_obj(my_list).ob_size}")

print(f"\ntuple (1,2,3,4,5):")
print(f"  ob_size: {get_var_obj(my_tuple).ob_size}")

print(f"\nstring 'hello':")
print(f"  ob_size: {get_var_obj(my_str).ob_size}")

# ============================================================
# 5. LIST VS TUPLE PERFORMANCE
# ============================================================

print("\n" + "=" * 60)
print("5. LIST VS TUPLE PERFORMANCE")
print("=" * 60)

list_create = timeit.timeit("[1, 2, 3, 4, 5]", number=1000000)
tuple_create = timeit.timeit("(1, 2, 3, 4, 5)", number=1000000)

print(f"Creating 1M lists:  {list_create:.4f}s")
print(f"Creating 1M tuples: {tuple_create:.4f}s")
print(f"Tuple is {(list_create/tuple_create - 1)*100:.1f}% faster")

print(f"\nMemory comparison:")
print(f"  list [1,2,3,4,5] size:  {sys.getsizeof([1,2,3,4,5])} bytes")
print(f"  tuple (1,2,3,4,5) size: {sys.getsizeof((1,2,3,4,5))} bytes")

# ============================================================
# 6. __SLOTS__ OPTIMIZATION
# ============================================================

print("\n" + "=" * 60)
print("6. __SLOTS__ OPTIMIZATION")
print("=" * 60)

class Standard:
    def __init__(self, x, y, z):
        self.x = x
        self.y = y
        self.z = z

class Slotted:
    __slots__ = ('x', 'y', 'z')
    def __init__(self, x, y, z):
        self.x = x
        self.y = y
        self.z = z

std = Standard(1, 2, 3)
slt = Slotted(1, 2, 3)

std_size = sys.getsizeof(std) + sys.getsizeof(std.__dict__)
slt_size = sys.getsizeof(slt)

print("Memory usage:")
print(f"  Standard: {sys.getsizeof(std)} + {sys.getsizeof(std.__dict__)} (__dict__) = {std_size} bytes")
print(f"  Slotted:  {slt_size} bytes")
print(f"  Savings:  {std_size - slt_size} bytes ({(1-slt_size/std_size)*100:.1f}%)")

print("\nAttribute access speed:")
std_access = timeit.timeit(lambda: std.x, number=1000000)
slt_access = timeit.timeit(lambda: slt.x, number=1000000)
print(f"  Standard: {std_access:.4f}s")
print(f"  Slotted:  {slt_access:.4f}s")
print(f"  Speedup:  {(std_access/slt_access - 1)*100:.1f}%")

# ============================================================
# 7. SMALL INTEGER CACHING
# ============================================================

print("\n" + "=" * 60)
print("7. SMALL INTEGER CACHING")
print("=" * 60)

def make_int(n):
    """Avoid compile-time optimization."""
    return n

print("Testing integer caching:")
for val in [0, 100, 256, 257, 1000]:
    a = make_int(val)
    b = make_int(val)
    cached = "YES (same id)" if id(a) == id(b) else "NO (different ids)"
    print(f"  {val}: {cached}")

# ============================================================
# 8. STRING INTERNING
# ============================================================

print("\n" + "=" * 60)
print("8. STRING INTERNING")
print("=" * 60)

s1 = "hello_world"  # Identifier-like
s2 = "hello_world"
print(f"'hello_world' (identifier-like): same object = {s1 is s2}")

s3 = "hello world!"  # Not identifier-like
s4 = "hello world!"
print(f"'hello world!' (with space/!): same object = {s3 is s4}")

s5 = sys.intern("hello world!")
s6 = sys.intern("hello world!")
print(f"After sys.intern(): same object = {s5 is s6}")

# ============================================================
# 9. THE VARIABLE LIFECYCLE
# ============================================================

print("\n" + "=" * 60)
print("9. COMPLETE VARIABLE LIFECYCLE")
print("=" * 60)

print("\n[Phase 1: Creation]")
obj = [10, 20, 30]
obj_id = id(obj)
print(f"  Created obj at {hex(obj_id)}")
print(f"  refcount = {get_obj(obj).ob_refcnt}")

print("\n[Phase 2: Assignment]")
alias = obj
print(f"  alias = obj")
print(f"  refcount = {get_obj(obj).ob_refcnt}")

print("\n[Phase 3: Function passing]")
def use_object(data):
    print(f"  Inside function: refcount = {get_obj(data).ob_refcnt}")
    data.append(40)  # Mutate in place
    print(f"  After mutation: {data}")

use_object(obj)
print(f"  After function: refcount = {get_obj(obj).ob_refcnt}")
print(f"  obj is now: {obj}")

print("\n[Phase 4: Container storage]")
container = [obj]
print(f"  Added to container")
print(f"  refcount = {get_obj(obj).ob_refcnt}")

print("\n[Phase 5: Cleanup]")
del alias
print(f"  After del alias: refcount = {get_obj(obj).ob_refcnt}")
del container
print(f"  After del container: refcount = {get_obj(obj).ob_refcnt}")

# ============================================================
# 10. MEMORY NOT RETURNING TO OS
# ============================================================

print("\n" + "=" * 60)
print("10. ARENA RETENTION (Memory High-Water Mark)")
print("=" * 60)

try:
    import psutil
    process = psutil.Process(os.getpid())

    def get_mem():
        return process.memory_info().rss / 1024 / 1024

    print(f"Initial memory: {get_mem():.2f} MB")

    # Allocate
    big_list = [list(range(100)) for _ in range(50000)]
    print(f"After allocation: {get_mem():.2f} MB")

    # Deallocate
    del big_list
    gc.collect()
    print(f"After del + gc: {get_mem():.2f} MB")
    print("(Notice: Memory may not fully return to initial level)")

except ImportError:
    print("Install psutil for memory tracking: pip install psutil")

# ============================================================
# 11. INTERESTING FACTS
# ============================================================

print("\n" + "=" * 60)
print("11. INTERESTING FACTS")
print("=" * 60)

# Empty dict size
print(f"Empty dict size: {sys.getsizeof({})} bytes (hash table pre-allocated)")

# None is a singleton
n1 = None
n2 = None
print(f"None is singleton: {n1 is n2}")

# Empty tuple is singleton
t1 = ()
t2 = ()
print(f"Empty tuple is singleton: {t1 is t2}")

# Boolean is subclass of int
print(f"True + True = {True + True}")
print(f"False * 10 = {False * 10}")

# ============================================================
# 12. SEGFAULT DEMONSTRATION (DANGER!)
# ============================================================

print("\n" + "=" * 60)
print("12. SEGFAULT DEMONSTRATION")
print("=" * 60)

ENABLE_SEGFAULT = False  # Set to True to crash Python

if ENABLE_SEGFAULT:
    print("Attempting to write to NULL pointer...")
    print("This WILL crash Python!")

    null_ptr = ctypes.cast(0, ctypes.POINTER(ctypes.c_int))
    null_ptr[0] = 1337  # SIGSEGV - Segmentation Fault
else:
    print("Segfault test DISABLED for safety.")
    print("Set ENABLE_SEGFAULT = True to demonstrate.")
    print("\nCode that would crash:")
    print("  null_ptr = ctypes.cast(0, ctypes.POINTER(ctypes.c_int))")
    print("  null_ptr[0] = 1337  # Writes to address 0 -> SIGSEGV")

print("\n" + "=" * 60)
print("VALIDATION COMPLETE")
print("=" * 60)
```

### 14.2 Async Memory Profiling Script

```python
"""
Async Memory Profiling Script
=============================
Demonstrates how to identify memory-heavy coroutines in asyncio.
"""

import asyncio
import tracemalloc
import linecache

def display_top(snapshot, key_type='lineno', limit=10):
    """Display top memory consumers."""
    snapshot = snapshot.filter_traces((
        tracemalloc.Filter(False, "<frozen importlib._bootstrap>"),
        tracemalloc.Filter(False, "<unknown>"),
    ))
    top_stats = snapshot.statistics(key_type)

    print(f"\n--- Top {limit} Memory Consumers ---")
    for index, stat in enumerate(top_stats[:limit], 1):
        frame = stat.traceback[0]
        line = linecache.getline(frame.filename, frame.lineno).strip()
        print(f"#{index}: {frame.filename}:{frame.lineno}: {stat.size / 1024:.1f} KiB")
        if line:
            print(f"    > {line}")

    total = sum(stat.size for stat in top_stats)
    print(f"\nTotal tracked memory: {total / 1024 / 1024:.2f} MiB")

async def light_task():
    """A task that uses minimal memory."""
    data = [1, 2, 3]
    await asyncio.sleep(0.1)
    return sum(data)

async def heavy_task():
    """A task that allocates significant memory."""
    # This is the "leak" - large allocation in a coroutine
    data = [bytearray(1024 * 100) for _ in range(10)]  # ~1 MB
    await asyncio.sleep(0.1)
    return len(data)

async def main():
    print("Starting async memory profiling...")

    tracemalloc.start()
    snapshot1 = tracemalloc.take_snapshot()

    # Run tasks
    tasks = [
        light_task(),
        light_task(),
        heavy_task(),  # The memory hog
        light_task(),
        heavy_task(),  # Another heavy one
    ]

    await asyncio.gather(*tasks)

    snapshot2 = tracemalloc.take_snapshot()

    # Compare snapshots
    print("\n--- Memory Changes ---")
    stats = snapshot2.compare_to(snapshot1, 'lineno')
    for stat in stats[:5]:
        print(stat)

    display_top(snapshot2)

    tracemalloc.stop()

if __name__ == "__main__":
    asyncio.run(main())
```

---

## Appendix A: Quick Reference

### Memory Sizes (64-bit Python)

| Type | Empty Size | Notes |
|------|-----------|-------|
| `int` (small) | 28 bytes | Cached -5 to 256 |
| `float` | 24 bytes | |
| `str` (empty) | 49 bytes | +1-4 bytes/char |
| `list` (empty) | 56 bytes | +8 bytes/pointer |
| `tuple` (empty) | 40 bytes | +8 bytes/pointer |
| `dict` (empty) | 240 bytes | Hash table overhead |
| `set` (empty) | 216 bytes | Hash table overhead |
| `object()` | 16 bytes | Just the header |

### Key C Structures

```c
// Every object
typedef struct {
    Py_ssize_t ob_refcnt;
    PyTypeObject *ob_type;
} PyObject;

// Variable-sized objects (list, tuple, str)
typedef struct {
    PyObject ob_base;
    Py_ssize_t ob_size;
} PyVarObject;
```

### GC Thresholds

```python
import gc
# Default: (700, 10, 10)
# gen0 collection triggers after 700 allocations
# gen1 triggers after 10 gen0 collections
# gen2 triggers after 10 gen1 collections
print(gc.get_threshold())
```

### Memory Hierarchy

```
Layer 2: Python Heap    → PyObject_New, PyObject_GC_New
Layer 1: PyMalloc       → Arenas (1 MiB) → Pools (16 KiB) → Blocks (16-512 bytes)   [64-bit, 3.10+]
Layer 0: OS (malloc)    → Large objects (>512 bytes)
```

---

## Appendix B: Further Reading

1. **CPython Source Code**: [github.com/python/cpython](https://github.com/python/cpython)
    - `Include/object.h` - PyObject definitions
    - `Objects/obmalloc.c` - PyMalloc implementation
    - `Modules/gcmodule.c` - Garbage collector

2. **PEPs**:
    - PEP 393 - Flexible String Representation
    - PEP 442 - Safe object finalization
    - PEP 3107 - Function Annotations (for type hints)

3. **Documentation**:
    - [Python Memory Management](https://docs.python.org/3/c-api/memory.html)
    - [gc module](https://docs.python.org/3/library/gc.html)
    - [tracemalloc](https://docs.python.org/3/library/tracemalloc.html)
    - [weakref module](https://docs.python.org/3/library/weakref.html)

---

*This document was created to provide a comprehensive understanding of Python's memory management for developers who want to go beyond the surface level and understand what happens at the C level.*
