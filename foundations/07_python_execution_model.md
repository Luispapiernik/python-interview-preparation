# Foundations 7 — Python's Execution Model: What Actually Happens When Your Code Runs

> Week 2 goes deep on the GIL, asyncio, and memory; the deep-dive files go deeper still. This chapter is the floor under all of them: the compilation pipeline, the object model, names and scopes, and the data-model protocols — the machine-level answers to "what *is* a Python object?" and "what does `a = b` actually do?". Foundations 1 (processes, stack/heap, bytecode idea) is assumed.
>
> **One model, not a list of quirks:** source is transformed into instructions → instructions run inside frames → frames operate on objects → names *bind* to objects (they are not boxes) → scope decides which binding a name means → the data model decides how objects respond to `+`, `for`, `with` and attribute access.
>
> **Keep two things apart:** *Python semantics* (what every implementation promises) and *CPython details* (reference counts, bytecode names, small-integer caching). Never turn the second into the first in an interview.
>
> **How to study it.** §1–§2 in one sitting, §3–§5 in another, running every block. For each concept: what is it, why does it exist, how does it work, what does it cost?

## 1. From source to execution: the pipeline

### 1.1 Python does not execute source text directly

Consider this function:

```python
def add_one(number):
    return number + 1
```

It looks like a direct instruction to the computer: take a number, add one, return the result. But a processor does not understand Python syntax. A CPU executes machine instructions for its architecture. Python therefore needs a runtime system that translates the source program into operations the runtime can execute.

In CPython, the broad pipeline is:

```text
Python source code
       |
       v
  Tokenization
       |
       v
     Parsing
       |
       v
  Abstract Syntax Tree (AST)
       |
       v
    Compilation
       |
       v
  Code object / bytecode
       |
       v
  Evaluation by the interpreter
       |
       v
  Python objects and observable effects
```

The stages are conceptually distinct even though CPython exposes APIs and implementation details that may combine or optimize parts of the process.

#### Stage 1: Tokenization — characters become tokens

The tokenizer groups characters into meaningful lexical units called **tokens**.

For example:

```python
price, tax = 100, 8
result = price + tax
```

contains tokens representing an identifier (`result`), an assignment operator (`=`), another identifier (`price`), an arithmetic operator (`+`), and an identifier (`tax`). Whitespace and comments are handled according to Python's lexical rules; indentation is significant and is represented through indentation-related tokens.

Why have a tokenizer? A parser should not need to reason about individual characters. It should reason about meaningful units such as identifiers, literals, operators, and keywords.

#### Stage 2: Parsing — tokens become structure

The parser determines how tokens relate grammatically. It does not merely collect words; it identifies the structure of the program.

For example:

```python
price, tax, rate = 100, 8, 2
result = price + tax * rate
```

must be interpreted according to Python's grammar and operator precedence. Multiplication binds more tightly than addition, so the expression is structurally equivalent to:

```python
price, tax, rate = 100, 8, 2
result = price + (tax * rate)
```

The result can be represented as an **Abstract Syntax Tree**, or AST. The AST expresses the program's structure without preserving every detail of its original spelling.

You can inspect an AST:

```python
import ast

source = "result = price + tax * rate"
tree = ast.parse(source)
print(ast.dump(tree, indent=2))
```

The AST is useful for linters, formatters, static analysis, code transformation, and tools that need to understand Python syntax without executing the program.

#### Stage 3: Compilation — structure becomes executable instructions

The compiler transforms the AST into a **code object** containing bytecode and associated metadata.

Bytecode is not native CPU machine code. It is an instruction set understood by the Python virtual machine. In CPython, it is designed for the CPython evaluation machinery.

Inspect a function's bytecode with `dis`:

```python
import dis

def add_one(number):
    return number + 1

dis.dis(add_one)
```

The exact output depends on the Python version. You may see instructions conceptually resembling:

```text
LOAD_FAST       number
LOAD_CONST      1
BINARY_OP       +
RETURN_VALUE
```

Read this as a small program for the interpreter:

1. Load the local variable named `number`.
2. Load the constant `1`.
3. Perform the addition operation.
4. Return the result.

Do not memorize a particular disassembly. Bytecode changes between Python releases, and the interpreter may specialize or adapt instructions at runtime. The durable skill is learning how to inspect the instructions for the version you are actually running.

#### Stage 4: Evaluation — the interpreter executes the instructions

The CPython evaluation machinery reads instructions and performs the corresponding operations. It maintains execution state such as local variables, the instruction position, and an evaluation stack.

For example, when it encounters an addition instruction, the interpreter must implement Python's addition semantics. That may involve built-in integer arithmetic, a user-defined `__add__` method, a reflected operation, or an error if the operands do not support the operation.

The interpreter is therefore not simply a calculator executing primitive CPU additions. It is a runtime that implements Python's object model and language rules.

### 1.2 Three objects that must not be confused

The terms **code object**, **function object**, and **frame object** describe different things.

#### Code object: the compiled description of a block of code

A code object represents compiled code. It includes bytecode and metadata such as constants, referenced names, local-variable information, argument counts, and source-position information.

A code object is not itself a running function call. It describes what should happen when the code executes.

You can inspect it:

```python
def add_one(number):
    return number + 1

function = add_one
code = function.__code__

print(code.co_code)       # bytecode bytes
print(code.co_consts)     # constants used by the code
print(code.co_names)      # names referenced by the code
print(code.co_varnames)   # local variable names
```

Code objects are immutable in the sense that their compiled contents are not modified in place through ordinary Python operations. They can be replaced or constructed through supported mechanisms, but a running function does not normally rewrite its source-level definition.

#### Function object: code plus the environment needed to call it

A function object wraps a code object with the information needed to execute it in a particular environment.

Important function attributes include:

- `__code__`: the code object.
- `__globals__`: the global namespace used by the function.
- `__defaults__`: positional default argument values.
- `__kwdefaults__`: keyword-only default argument values.
- `__closure__`: closure cells, if the function closes over enclosing variables.
- `__name__` and `__qualname__`: descriptive names.

The function object is therefore more than a block of instructions. The same code object can, in principle, be associated with different function objects and different global environments.

#### Frame: one execution of code

A **frame** represents an execution context for a code block. It contains or refers to state needed to resume or inspect that execution, including local-variable state, the current instruction position, and the evaluation state.

A function definition can be called many times. Each call is a distinct execution, so each call has its own frame state.

```python
def calculate(value):
    doubled = value * 2
    return doubled

first = calculate(10)
second = calculate(20)
```

The code object is shared by both calls. The calls have separate execution state: one call has `value = 10`, the other has `value = 20`.

This is the Python version of the familiar distinction:

- Code describes what to do.
- A function object packages code with its environment.
- A frame represents one execution of that code.

The call stack is a chain of active execution contexts. Recursive calls create additional execution state. Python imposes a recursion limit to prevent unbounded recursion from exhausting interpreter resources; exceeding the limit normally raises `RecursionError`.

**Implementation nuance:** CPython's internal frame representation has evolved. Python-level frame objects can be materialized lazily in some circumstances, and interpreter internals do not have to map one-to-one onto a simplistic picture of a C-allocated frame object for every call. The conceptual frame model remains useful even as the implementation changes.

### 1.3 `def` is an executable statement

A common mental mistake is to imagine that Python reads all function definitions before the program starts and stores them as declarations. That is not how Python works.

When execution reaches:

```python
def greet(name="world"):
    return f"Hello, {name}"
```

Python creates a function object and binds the name `greet` to it. The function body is compiled as code, but the `def` statement itself executes when control reaches it.

This distinction explains several behaviors:

- A function name does not exist before its `def` statement has executed, unless it was bound some other way.
- A function can be defined conditionally or inside another function.
- Decorators run as part of function definition execution.
- Default expressions are evaluated when the definition executes.

For example:

```python
if feature_enabled:
    def feature():
        return "enabled"
```

If `feature_enabled` is false, the `def` statement is never executed and the name `feature` is not bound by that statement.

### 1.4 Default arguments are evaluated at definition time

Consider:

```python
def append_item(item, items=[]):
    items.append(item)
    return items

print(append_item("a"))
print(append_item("b"))
```

Many people expect two independent lists. Instead, both calls use the same list and produce results equivalent to:

```text
['a']
['a', 'b']
```

Why?

1. Python executes the `def` statement.
2. It evaluates the default expression `[]` once.
3. It stores the resulting list in the function object's defaults.
4. Calls that omit `items` reuse that same object.

The default is not recreated on every call.

The normal solution is to use a sentinel such as `None`:

```python
def append_item(item, items=None):
    if items is None:
        items = []
    items.append(item)
    return items
```

This creates a new list for each call that omits the argument.

Mutable defaults are not inherently invalid. They are sometimes deliberately used to retain state, but that behavior should be explicit and intentional. In ordinary APIs, they are usually a bug.

### 1.5 Decorators are a direct consequence of executable definitions

A decorator is a callable applied when a function definition executes.

```python
def announce(function):
    def wrapper(*args, **kwargs):
        print("Calling", function.__name__)
        return function(*args, **kwargs)
    return wrapper

@announce
def work():
    return "done"
```

The decorated definition is conceptually similar to:

```python
def work():
    return "done"

work = announce(work)
```

The name `work` ends up bound to the object returned by `announce`—here, the wrapper function.

This is why decorators are not a separate magical syntax system. They are a convenient form of ordinary function composition performed during definition execution.

In production code, use `functools.wraps` so the wrapper preserves important metadata from the wrapped function:

```python
from functools import wraps

def announce(function):
    @wraps(function)
    def wrapper(*args, **kwargs):
        print("Calling", function.__name__)
        return function(*args, **kwargs)
    return wrapper
```

### 1.6 Classes are executable definitions too

A `class` statement executes a class body to build a namespace and then creates a class object from that namespace and the specified bases.

```python
class User:
    category = "customer"

    def describe(self):
        return self.category
```

The class body runs when execution reaches the statement. The resulting class object is then bound to `User`.

This explains why class bodies can contain executable statements, why metaclasses can customize class creation, and why decorators can be applied to classes.

### 1.7 Bytecode and atomicity: why `x += 1` is not a synchronization primitive

Consider:

```python
counter = 0
counter += 1
```

At the language level, this is an augmented assignment operation. For an integer, it computes a new integer value and binds the result back to `counter`. The operation is not specified as an atomic transaction with respect to other threads.

A simplified conceptual sequence is:

```text
read the current binding of counter
compute the incremented value
bind the result back to counter
```

If two threads interleave these steps, both may read the same old value and one increment may be lost. The exact bytecode and the precise opportunities for thread switching depend on the Python version and runtime, so do not claim that a particular disassembly proves a specific thread switch will happen between two instructions. The important contract is simpler: Python does not promise that `counter += 1` is a thread-safe atomic increment.

Use an explicit synchronization mechanism when shared mutable state must be updated safely:

```python
import threading

counter = 0
lock = threading.Lock()

def increment():
    global counter
    with lock:
        counter += 1
```

The lock protects the whole read-modify-write operation.

This is one of the bridges to the GIL discussion (`week2_python/01_gil_threading_multiprocessing.md`). A runtime lock that protects interpreter internals is not a substitute for an application-level guarantee that a compound business operation is atomic.

### 1.8 Bytecode caching and `.pyc` files

CPython may cache compiled bytecode in `.pyc` files, commonly under a `__pycache__` directory. The goal is to avoid repeating compilation work when the source has not changed in a way that invalidates the cache.

A `.pyc` file is not a portable executable and is not the same thing as native machine code. It is tied to Python implementation and version details. Python can regenerate it when needed.

The cache is an optimization, not a requirement for Python programs to run. Deleting `__pycache__` should not change the program's intended behavior; it may simply cause compilation to happen again.

### 1.9 The CPython performance timeline

The broad direction in recent CPython releases has been to reduce interpreter overhead and expand execution options, not to turn ordinary Python source into a universally compiled native program.

- **Python 3.11:** introduced the specializing adaptive interpreter. It observes runtime behavior and can specialize operations for common cases, reducing overhead in hot code paths.
- **Python 3.12:** advanced support for per-interpreter GIL work, an important architectural step toward isolating interpreter state.
- **Python 3.13:** introduced an experimental JIT and an experimental free-threaded build that can run without the traditional GIL.
- **Python 3.14:** free-threaded CPython became an officially supported build configuration, although it is not the default build most users install.
- **Python 3.15** (October 2026): the JIT got a substantially better optimizer but is still experimental and off by default; also lazy imports and a built-in sampling profiler.

Be careful with blanket performance claims such as “3.11 is 10–60% faster.” Performance depends on the workload, hardware, Python version, and benchmark. A useful interview answer explains the mechanism and says that measured performance must be established with representative benchmarks.

The key architectural distinction is:

1. Optimizing the interpreter reduces the cost of executing Python operations.
2. Free-threading changes constraints on parallel execution and shared state.
3. Neither automatically makes I/O, database queries, algorithms, or network calls faster.

### 1.10 The section in one minute

> 📌 This is the compressed version — the form you will use in an interview. Every phrase in it was explained above; if one doesn't unpack for you, go back to it.

CPython runs your file in four stages: **tokenize** (characters → tokens) → **parse** (tokens → AST; `ast.parse` shows it) → **compile** (AST → **bytecode**: instructions for Python's stack-based virtual machine, cached in `.pyc`; `dis.dis(f)` shows it) → **evaluate** (the interpreter loop executes instructions against a stack of frames).

```python
import dis
def f(x): return x + 1
dis.dis(f)      # LOAD_FAST x · LOAD_CONST 1 · BINARY_OP + · RETURN_VALUE
```

Standard definitions to own: a **code object** is the compiled, immutable result (bytecode + constants + names); a **frame** is one *execution* of a code object (local variables, value stack, instruction pointer), created per call and stacked — the call stack from Foundations 1, in Python costume; `RecursionError` is its bounded depth. A **function object** is a code object plus its defining environment: module globals, default values (evaluated **once, at def time** — the mutable-default trap is this fact), and closure cells.

Two facts interviews probe via this pipeline: `x += 1` compiles to LOAD/ADD/STORE — multiple instructions, hence not atomic under threads (Week 2 A3 derives from here); and "compile time vs run time" is real in Python — `def` and `class` are *executable statements* that run, creating objects, which is why decorators and metaclasses are ordinary code.

**Performance timeline you should narrate confidently:** 3.11's specializing adaptive interpreter (instructions rewrite themselves for observed types — 10–60 % on many benchmarks, so measure your workload), 3.12 per-interpreter GIL groundwork, 3.13 experimental JIT + free-threaded build, 3.14 free-threading officially supported, 3.15 a much-improved (still experimental) JIT. Direction: attack interpretation overhead first, the GIL second.

---

## 2. The object model: everything is an object

### 2.1 The central abstraction

Python presents a remarkably uniform model: values are objects, and objects have identity, type, and value.

Take:

```python
count = 42
name = "Ada"
items = ["red", "blue"]
```

The integer, string, and list are all objects. They differ in their type and behavior, but the language exposes them through the same broad object model.

#### Identity

An object's **identity** is its persistent identity during its lifetime. The `is` operator tests whether two references designate the same object.

```python
a = []
b = a
c = []

print(a is b)  # True
print(a is c)  # False
```

`id(obj)` returns an integer identifying the object during its lifetime. In CPython, this is commonly related to the object's memory address. The Python language does not require every implementation to use a memory address as the identity representation.

The important guarantee is that an object's identity remains stable during its lifetime, and two simultaneously live objects have different identities.

#### Type

An object's **type** determines the operations and behavior it supports.

```python
print(type(42))       # <class 'int'>
print(type("hello"))  # <class 'str'>
print(type([]))       # <class 'list'>
```

Types are objects too. A class is an object that describes the behavior and construction of instances. Most ordinary classes are instances of `type`, which is why `type` is often called the default metaclass.

#### Value

An object's **value** is the information or state it represents. `==` asks whether two objects are equal according to their equality behavior.

```python
left = [1, 2]
right = [1, 2]

print(left == right)  # True: equal contents
print(left is right)  # False: different objects
```

The meaning of equality is defined by the type. A custom class can implement `__eq__` to define what equality means for its instances.

### 2.2 Names are bindings, not boxes

This is the most important object-model rule:

> A Python variable is a name bound to an object. Assignment binds or rebinds a name; it does not copy the object.

Consider:

```python
first = [10, 20]
second = first
```

There is one list object and two names referring to it:

```text
first  ─────┐
            v
          [10, 20]
            ^
second ────┘
```

Therefore:

```python
first = [10, 20]
second = first
second.append(30)
print(first)  # [10, 20, 30]
```

The list was mutated. Both names still refer to the same object, so both observe the changed state.

Now compare rebinding:

```python
second = [99]
```

This does not mutate the original list. It changes which object the name `second` refers to:

```text
first  ─────> [10, 20, 30]

second ─────> [99]
```

This distinction—**mutation versus rebinding**—explains many Python behaviors.

### 2.3 Assignment copies references, not data

When you write:

```python
a = [1, 2]
b = a
```

Python binds `b` to the object currently referenced by `a`. It does not recursively duplicate that object's contents.

If you need a shallow copy of a list:

```python
a = [1, 2]
b = list(a)
# or
b = a[:]
```

A shallow copy creates a new outer list but keeps references to the original elements:

```python
original = [[1], [2]]
shallow = original.copy()

print(original is shallow)       # False
print(original[0] is shallow[0]) # True
```

If you need a recursive copy of nested mutable objects, `copy.deepcopy` may be appropriate:

```python
original = [[1], [2]]
import copy

deep = copy.deepcopy(original)
```

But deep copying is not automatically correct. It can be expensive, may copy more than intended, may interact badly with resources or custom objects, and may break relationships that were intentionally shared. Copying is a semantic design decision, not just a syntax choice.

### 2.4 Python's argument passing: call by object sharing

People often ask whether Python is call-by-value or call-by-reference. Those labels are misleading unless carefully defined.

A useful description is **call by object reference**, also called **call by sharing**:

- The argument expression is evaluated by the caller.
- The resulting object reference is used to bind the parameter name in the function call.
- The caller's variable name and the callee's parameter name are distinct bindings.
- Both bindings may initially refer to the same object.

#### Mutation is visible to the caller

```python
def add_entry(values):
    values.append("new")

items = ["old"]
add_entry(items)
print(items)  # ['old', 'new']
```

The function receives a parameter bound to the same list object. Calling `append` mutates that shared object. The caller sees the mutation because it still refers to that object.

#### Rebinding the parameter is not visible to the caller

```python
def replace(values):
    values = ["replacement"]

items = ["original"]
replace(items)
print(items)  # ['original']
```

Inside the function, `values` is rebound to a new list. The caller's name `items` is a different binding and is unaffected.

#### Why the usual labels fail

- Saying “call by reference” often suggests that the function receives an alias to the caller's variable itself, so assigning to the parameter would rebind the caller's variable. Python does not do that.
- Saying “call by value” can be technically defensible if the value being copied is a reference, but many people interpret it as copying the underlying object data. That is not what happens.

The most useful answer is: **Python passes object references by value; the function parameter becomes another name for the same object.** This is call by sharing.

This is also why API design should make mutation expectations clear. A function that mutates a caller-owned list has a different contract from one that returns a new list.

### 2.5 `is` versus `==`

These operators answer different questions:

- `a is b`: Are these two references to the same object?
- `a == b`: Are these objects equal according to their equality semantics?

Use `is` for identity checks, especially singletons:

```python
if result is None:
    ...
```

Do not use `is` to compare ordinary values:

```python
# Incorrect style
if status is "ready":      # SyntaxWarning: "is" with a literal
    ...

# Correct
if status == "ready":
    ...
```

#### Why does `is` sometimes appear to work for integers and strings?

CPython may reuse certain immutable objects through implementation optimizations such as small-integer caching and string interning. The exact behavior can depend on the implementation, compilation context, and runtime version.

For example, two occurrences of a small integer may refer to the same cached object. Some strings may also be interned.

That can make this appear true:

```python
x = 100
y = 100
print(x is y)
```

But identity reuse is not the value-comparison contract. Never rely on it for numeric or string equality. Use `==`.

### 2.6 Mutability and immutability

An object is **mutable** if its state can change while its identity remains the same. An object is **immutable** if its value cannot be changed after creation.

Common immutable built-ins include:

- `int`
- `bool`
- `float`
- `complex`
- `str`
- `bytes`
- `tuple` (with an important qualification below)
- `frozenset`

Common mutable built-ins include:

- `list`
- `dict`
- `set`
- `bytearray`
- most ordinary user-defined instances whose attributes can be reassigned

#### An immutable object is not modified in place

```python
text = "cat"
text = text + "s"
```

The original string is not changed. A new string value is produced and the name `text` is rebound to it.

This has performance implications. Repeated concatenation can repeatedly allocate and copy strings:

```python
pieces = ["a", "b", "c"]
result = ""
for piece in pieces:
    result += piece
```

In the general case, repeated concatenation can lead to quadratic total copying. Prefer collecting pieces and joining once:

```python
pieces = ["a", "b", "c"]
result = "".join(pieces)
```

The same general lesson applies to immutable values: operations often create replacement objects rather than modifying the original.

#### A tuple can contain mutable objects

A tuple is immutable in the sense that its element references cannot be reassigned after construction. But the objects referenced by those elements may themselves be mutable:

```python
record = ([1, 2], "active")
record[0].append(3)       # allowed: mutates the nested list
# record[0] = [9]         # not allowed: changes a tuple slot
```

So immutability is shallow unless the entire reachable object graph is immutable.

### 2.7 Immutability and hashability are related, but not identical

A hashable object has a hash value that remains stable during its lifetime and supports equality semantics compatible with hashing. Hashability is required for dictionary keys and set elements.

The central contract is:

> If `a == b`, then `hash(a) == hash(b)` must hold.

The reverse is not required: unequal objects may have the same hash because hash collisions are possible.

Why does mutability matter? If a dictionary key's hash-relevant state changed after insertion, the dictionary might no longer be able to find the key in the bucket where it was placed. This is why mutable containers such as lists and dictionaries are unhashable.

But immutable does not automatically mean hashable:

```python
print(hash((1, 2)))      # works
try:
    hash((1, [2, 3]))
except TypeError as exc:
    print(exc)           # unhashable type: 'list'
```

The tuple cannot change its references, but it contains an unhashable list. Hashability depends on the object's complete equality/hash behavior, not merely on a broad label of “immutable.”

Custom classes need particular care. If you define equality in a way that makes instances value-equal, you must ensure the hash behavior obeys the contract. Python may make a class unhashable when it defines `__eq__` without a compatible `__hash__`.

### 2.8 Object lifetime and CPython memory management

Python specifies object lifetime behavior at a high level, but CPython's most familiar memory-management mechanism is **reference counting**.

#### Reference counting

In CPython, objects maintain a reference count. When a new strong reference is created, the count is generally incremented; when a reference is removed, the count is generally decremented. When the count reaches zero, the object can usually be deallocated immediately.

Conceptually:

```python
import sys

items = []
print(sys.getrefcount(items))
```

This prints `2`, not `1`: one reference from the name `items`, and a temporary one because the object is the argument of the call. Up to Python 3.13 the result is always one higher than a count of your visible names. Since 3.14 the extra one can disappear, but only when the argument is a **local variable of a function**: the interpreter may then *borrow* the reference, which means that it passes the pointer without changing the count. At module level, as here, it is still included. `getrefcount` is a CPython-specific diagnostic, not a portable application-level way to reason about ownership.

Reference counting makes many object destructions deterministic in ordinary CPython cases. But it cannot reclaim a cycle solely by waiting for reference counts to reach zero.

#### Reference cycles

```python
first = []
second = [first]
first.append(second)
```

Now the two lists refer to one another. Even after the local names are deleted, the objects may continue to hold references to each other. Their reference counts do not reach zero.

CPython therefore also has a cyclic garbage collector that can detect and reclaim unreachable reference cycles. It focuses on container objects that can participate in cycles.

You can inspect or control aspects of it with `gc`:

```python
import gc

print(gc.get_threshold())
print(gc.get_count())
```

The collector sorts containers into three generations by age and examines the young ones often. `get_threshold()` returns the limits that trigger an examination: `(2000, 10, 10)` since Python 3.13, `(700, 10, 10)` before. The first number means: examine the youngest objects when 2,000 more containers were created than freed. `get_count()` returns the current state of the three counters, so its output changes from run to run.

Most application code should not need to manually tune the collector. First understand the lifetime and reference graph; optimize only after measurement.

#### Why `__del__` is not a reliable cleanup strategy

A finalizer such as `__del__` may run when an object is being finalized, but its timing and behavior can be complicated by cycles, interpreter shutdown, resurrection (the finalizer stores `self` somewhere, so the object stays alive), and implementation differences.

External resources need an explicit lifetime boundary. Files, sockets, locks, and database transactions should be managed with context managers or explicit close/commit/rollback operations.

```python
with open("report.txt", "w", encoding="utf-8") as file:
    file.write("finished")
```

The context manager makes cleanup part of the control-flow contract rather than a side effect of eventual garbage collection.

### 2.9 The section in one minute

> 📌 This is the compressed version — the form you will use in an interview. Every phrase in it was explained above; if one doesn't unpack for you, go back to it.

Every value — integers, functions, classes, modules, `None` — is a heap-allocated **object** with three aspects: **identity** (its address for practical purposes; `id()`, compared by `is`), **type** (an object too — `type(x)`; classes are instances of `type`, which is what makes metaclasses possible), and **value** (compared by `==`, whose meaning the type defines via `__eq__`).

**Variables are names bound to objects — not boxes containing values.** `a = b` copies a *reference*, never data. This single sentence explains half of Python's "gotchas":

- **Aliasing:** `xs = ys` makes both names one list; mutation through either is visible through both. Copy explicitly (`list(xs)`, slicing, `copy.deepcopy` for nesting).
- **Mutable default arguments:** the default list is created once at def time (§1) and shared by every call that omits the argument.
- **Call semantics** — the eternally misnamed question: Python is **call-by-object-reference** (call-by-sharing). The callee receives references to the caller's objects: *mutating* a passed object is visible to the caller; *rebinding* the parameter name is not. It is neither C's call-by-value of data nor true call-by-reference of variables — say "call by object reference" and demonstrate the mutation/rebinding split.
- **`is` vs `==`:** identity vs value. Use `is` only for singletons (`None`, sentinels). Small-int and string interning make `is` *appear* to work on some values — an implementation accident, never a contract (Week 2's exam question D3 lives here).

**Mutability is a type property**: int, str, float, tuple, frozenset, bytes are immutable (operations create new objects — why string concatenation in a loop is O(n²), Week 6); list, dict, set, and user objects are mutable. Immutability is what makes an object safely shareable and **hashable** — the dict-key contract of Foundations 2 §6.

**Memory management** (Week 2 deepens): CPython frees objects by **reference counting** the instant the count hits zero — deterministic — plus a **generational cycle collector** for reference cycles, which tracks only container types. `sys.getrefcount`, `gc` module; `__del__` exists and is best avoided (use context managers for cleanup — deterministic *by construction*).

---

## 3. Names, scopes, and namespaces

### 3.1 A namespace is a mapping

A **namespace** is a mapping from names to objects. You can think of it as a dictionary-like environment.

Examples include:

- A module's global namespace.
- A function's local namespace.
- A class namespace created while the class body executes.
- An instance's attribute namespace, commonly exposed through `instance.__dict__`.
- The built-in namespace containing names such as `len`, `print`, and `Exception`.

Inspect a module's global namespace:

```python
print(globals())
```

Inspect a function's local variables while it is running:

```python
def inspect_local(value):
    other = value + 1
    print(locals())
```

A namespace answers: **where is a name mapped?**

### 3.2 Scope is where a binding can be resolved

A **scope** is the region of a program in which a name binding is directly accessible.

Python's familiar lookup rule for ordinary function code is **LEGB**:

1. **Local** — the current function's local namespace.
2. **Enclosing** — local namespaces of lexically enclosing functions.
3. **Global** — the module's global namespace.
4. **Builtins** — the built-in namespace.

Example:

```python
message = "global"

def outer():
    message = "enclosing"

    def inner():
        message = "local"
        print(message)

    inner()

outer()  # local
```

`inner` finds `message` in its own local scope first. The outer and global values are not consulted.

The LEGB rule is a lookup model for names in function code. Class bodies have some distinct namespace behavior, and class scopes are not simply another enclosing function scope for methods. Keep that distinction in mind when analyzing nested classes and methods.

### 3.3 The compile-time locality rule

One of Python's most surprising scope rules is that the compiler determines whether a name is local to a function by examining bindings in that function's block.

Consider:

```python
count = 10

def increment():
    print(count)
    count = count + 1
```

Calling `increment()` raises `UnboundLocalError`.

Why? It is tempting to think Python will read the global `count`, then assign a new value to it. But the compiler sees an assignment to `count` somewhere in the function. Unless declared otherwise, it classifies `count` as a local variable throughout that function.

At runtime, the first statement tries to read the local `count` before that local has been assigned.

This is a compile-time name-classification decision, not a runtime search that first tries local and then falls back to global after failing to find a value.

To rebind the module-level name:

```python
count = 10

def increment():
    global count
    count = count + 1
```

The `global` declaration tells Python that assignments to `count` in this function refer to the module namespace.

### 3.4 `global` and `nonlocal` solve different problems

`global` refers to the module-level binding:

```python
setting = "production"

def change_setting():
    global setting
    setting = "development"
```

`nonlocal` refers to a binding in an enclosing function scope:

```python
def make_counter():
    count = 0

    def increment():
        nonlocal count
        count += 1
        return count

    return increment

counter = make_counter()
print(counter())  # 1
print(counter())  # 2
```

Without `nonlocal`, the assignment `count += 1` would classify `count` as local to `increment`, producing an unbound-local error when the function tries to read it first.

These declarations do not create new variables. They tell the compiler which existing namespace binding an assignment should target.

### 3.5 Closures capture bindings through cells

A **closure** is a function together with access to variables from an enclosing lexical scope, even after the outer function has returned.

```python
def make_multiplier(factor):
    def multiply(value):
        return value * factor
    return multiply

triple = make_multiplier(3)
print(triple(10))  # 30
```

The outer function has finished, but `multiply` still needs `factor`. Python preserves access to the enclosing binding through a closure cell.

The important detail is that closures capture **variables/bindings**, not frozen snapshots of their values.

#### The loop-lambda trap

```python
functions = [lambda: index for index in range(3)]

print([function() for function in functions])
# [2, 2, 2]
```

Why are all results `2`?

1. The loop repeatedly rebinds the same variable `index`.
2. Each lambda closes over that binding.
3. The lambdas are called after the loop finishes.
4. At that point, `index` is bound to `2`.
5. Each lambda reads the current binding when it runs.

The lambdas do not each store a historical copy of the loop value.

#### Fix 1: bind the current value as a default argument

```python
functions = [lambda index=index: index for index in range(3)]
print([function() for function in functions])
# [0, 1, 2]
```

Default argument expressions are evaluated when each lambda is created. Each function therefore receives its own default value.

#### Fix 2: create a new enclosing scope per iteration

```python
def make_reader(value):
    return lambda: value

functions = [make_reader(index) for index in range(3)]
print([function() for function in functions])
# [0, 1, 2]
```

Each call to `make_reader` creates a distinct local binding that its returned lambda closes over.

The second pattern often communicates the closure mechanism more directly. The default-argument technique is concise and common, but it is important to understand why it works: it uses definition-time default evaluation, not a special closure feature.

### 3.6 Closures are the foundation of many Python patterns

Closures are not merely a lambda curiosity. They make it possible to create functions with retained configuration or state.

Examples include:

- Decorators that wrap behavior.
- Callback functions that retain context.
- Function factories that specialize behavior.
- Lightweight stateful functions.
- Strategy selection through passing one function rather than building a class hierarchy.

A closure is often a good solution when the state is small and tightly coupled to one function. If the state becomes complex, needs several coordinated operations, or must be inspected and serialized, a class may communicate the design better.

### 3.7 Imports are execution and name binding

An import is not merely a declaration that another file exists. Importing a module generally causes its top-level code to execute.

```python
# settings_loader.py
print("loading settings module")
DEFAULT_TIMEOUT = 5
```

When another module runs:

```python
import settings_loader
```

Python locates the module, creates or obtains its module object, executes its top-level code when appropriate, and binds the name `settings_loader` in the importing namespace.

#### The role of `sys.modules`

Python maintains a module cache in `sys.modules`. When a module is imported successfully, its module object is normally cached there. Later imports in the same interpreter generally reuse that module object rather than executing the module body again.

```python
import sys
import settings_loader

print(sys.modules["settings_loader"] is settings_loader)
```

This is why module-level state is shared by importers in the same interpreter: they generally receive the same module object.

It is also why import-time side effects are dangerous. Opening connections, starting threads, running migrations, or performing expensive network requests at module import time can create surprising behavior and make tests harder to isolate.

#### Importing a name is not the same as importing a module namespace

Compare:

```python
import settings_loader
from settings_loader import DEFAULT_TIMEOUT
```

The first binds the module object to the local name `settings_loader`. The second binds the current object referenced by `settings_loader.DEFAULT_TIMEOUT` to the local name `DEFAULT_TIMEOUT`.

If the module later rebinds its own `DEFAULT_TIMEOUT`, the local name imported with `from ... import ...` does not automatically update. This is another consequence of name binding rather than live aliases to variable slots.

#### Circular imports mechanically

Suppose module A imports B, and B imports A:

```text
A starts executing
  A imports B
    B starts executing
      B imports A
        Python finds A in sys.modules
        A is present but may not be fully initialized
```

Python inserts a module object into `sys.modules` as part of import processing before its execution is complete. This is necessary to support recursive import relationships, but it means another module can observe a partially initialized module.

If B tries to access a name that A has not defined yet, the import can fail.

Common remedies:

1. **Restructure dependencies.** Move shared abstractions into a lower-level module that both modules can import.
2. **Invert dependencies.** Pass collaborators in rather than importing concrete implementations across boundaries.
3. **Move an import inside a function.** This can defer the import until after module initialization, but it should not conceal a poor dependency structure indefinitely.
4. **Use local interfaces or protocols.** Depend on stable abstractions rather than creating mutual module dependencies.

In a modular application, circular imports are often architectural feedback: two modules may know too much about each other or their responsibilities may be incorrectly divided.

#### `if __name__ == "__main__"`

When a Python file is run as the program's entry point, its `__name__` is set to `"__main__"`. When imported as a module, its `__name__` is normally the module's import name.

```python
def main():
    print("run the application")

if __name__ == "__main__":
    main()
```

This allows a file to be both importable and directly executable without automatically running its entry-point behavior on import.

It is especially important for multiprocessing configurations that use the `spawn` start method: a child process starts a fresh interpreter and imports the main module. Unguarded top-level process creation can recursively start more processes.

### 3.8 The section in one minute

> 📌 This is the compressed version — the form you will use in an interview. Every phrase in it was explained above; if one doesn't unpack for you, go back to it.

A **namespace** is a mapping name → object (modules, classes, instances each carry one — `__dict__`). **Scope** is the textual region where a binding is visible. Resolution follows **LEGB**: Local → Enclosing functions → Global (module) → Builtins.

The rule that generates the classic errors: **scope is decided at compile time — any assignment to a name anywhere in a function makes that name local to the whole function.** Read-then-assign a global without declaring it → `UnboundLocalError` (the read hits the not-yet-bound *local*). `global` and `nonlocal` declare "assignments here rebind that outer name."

**Closures** capture *variables, not values*: inner functions hold cells pointing at the enclosing variables, read at call time — hence `[lambda: i for i in range(3)]` yields all 2s (one `i`, finished at 2), fixed by the default-argument idiom (`lambda i=i: i` — defaults evaluate at def time, §1, for once a feature). Closures + first-class functions are the substrate of decorators (Week 2) and of "Strategy is just a function" (Week 5).

**Imports, precisely:** `import m` executes `m`'s top-level code **once**, caches the module object in `sys.modules`, and binds the name. Consequences: module-level state is process-global (the honest Singleton), import side effects run once, and **circular imports** fail when module A, mid-execution, imports B which imports the *half-initialized* A — fixes are restructuring, importing inside functions, or import-on-use. `if __name__ == "__main__"` distinguishes run-as-script from imported (and Week 2's multiprocessing spawn re-import story depends on it).

---

## 4. The data model: protocols all the way down

### 4.1 Why Python uses protocols

A language could define every operation separately for every built-in type. But that would make it difficult for user-defined objects to participate naturally in the language.

Python instead uses a protocol-oriented object model. Objects can implement special methods—often called **dunder methods** because their names begin and end with double underscores—to define how they respond to language operations.

The result is that a custom object can participate in `len`, `for`, `with`, indexing, addition, comparisons, and function-call syntax by implementing the relevant protocols.

The syntax is convenient, but it is not magic. It invokes well-defined behavior.

### 4.2 Common syntax-to-protocol mappings

| Python syntax or operation | Main protocol hook | Important nuance |
|---|---|---|
| `x + y` | `x.__add__(y)` | May fall back to the right operand's `__radd__`; `NotImplemented` participates in dispatch. |
| `x == y` | `x.__eq__(y)` | Equality may be customized; identity is separate. |
| `len(x)` | `x.__len__()` | The result must be a non-negative integer. |
| `x[k]` | `x.__getitem__(k)` | Mapping and sequence types define their own indexing behavior. |
| `k in x` | `x.__contains__(k)` | If absent, iteration-based fallback may be used. |
| `for item in x` | `iter(x)` then `next(iterator)` | Iteration ends when `StopIteration` is raised. |
| `with x:` | `x.__enter__()` / `x.__exit__()` | `__exit__` can suppress an exception by returning a truthy value. |
| `x(...)` | `x.__call__(...)` | Instances can behave like callables. |
| `str(x)` | `x.__str__()` | Human-readable representation. |
| `repr(x)` | `x.__repr__()` | Developer-oriented representation. |
| `bool(x)` | `x.__bool__()` or `x.__len__()` | Otherwise objects are normally truthy. |

This table shows the main idea, not every dispatch rule. Python's operator protocols include reflected operations, comparison fallbacks, and special handling for built-in types.

### 4.3 Iterable, iterator, and generator are different concepts

These terms are related but not interchangeable.

#### Iterable

An **iterable** is an object from which an iterator can be obtained. Usually it implements `__iter__`.

```python
colors = ["red", "green", "blue"]
iterator = iter(colors)
```

A list is iterable. Calling `iter(colors)` normally returns a new iterator each time.

#### Iterator

An **iterator** is an object that produces values one at a time. It implements:

- `__iter__`, which returns the iterator itself.
- `__next__`, which returns the next value or raises `StopIteration` when exhausted.

```python
iterator = iter([10, 20])

print(next(iterator))  # 10
print(next(iterator))  # 20
# next(iterator)       # StopIteration
```

An iterator is usually stateful: after consuming values, it remembers its current position.

#### A `for` loop is protocol-driven

This:

```python
colors = ["red", "green", "blue"]
for color in colors:
    print(color)
```

is conceptually similar to:

```python
colors = ["red", "green", "blue"]
iterator = iter(colors)

while True:
    try:
        color = next(iterator)
    except StopIteration:
        break
    print(color)
```

The actual language machinery is more specialized, but this model explains the protocol.

Unpacking, comprehensions, and many other constructs also use iteration.

### 4.4 Generators: suspended execution

A generator function is a function whose body contains `yield`:

```python
def count_up_to(limit):
    current = 1
    while current <= limit:
        yield current
        current += 1
```

Calling it does not immediately execute the body to completion. It returns a generator object. The generator's execution state is suspended and can be resumed as values are requested.

```python
def count_up_to(limit):
    current = 1
    while current <= limit:
        yield current
        current += 1

generator = count_up_to(3)

print(next(generator))  # 1
print(next(generator))  # 2
print(next(generator))  # 3
```

A generator retains the state needed to continue: local variables, the current execution position, and other suspended execution details.

This gives lazy evaluation. The generator can produce a large or even unbounded sequence without materializing every value in memory.

Compare:

```python
values = [expensive_transform(x) for x in source]
```

with:

```python
values = (expensive_transform(x) for x in source)
```

The first creates a list of all results. The second creates a generator expression that computes values as they are requested.

Generators are not automatically faster. They trade eager storage for incremental execution, and repeated iteration is not generally possible on the same exhausted generator. Choose them when laziness, streaming, or memory behavior is useful.

### 4.5 How generators prefigure coroutines

A generator is a suspended computation that can be resumed by requesting another value. A coroutine is also a suspended computation, but its purpose and scheduling model differ.

An `async def` function creates a coroutine object when called:

```python
async def fetch_data():
    return {"status": "ok"}

coroutine = fetch_data()
```

The coroutine does not run to completion merely because it was called. An event loop or another coroutine-driving mechanism must schedule and await it.

The conceptual connection is the suspendable execution state:

- A generator is commonly resumed by iteration (`next`).
- A coroutine is driven through `await` and an event loop.
- An asynchronous generator combines asynchronous suspension with yielding a sequence of values.

Do not collapse these into the same protocol. Their mechanics and intended uses differ, but the idea of pausing and resuming execution is shared.

### 4.6 Context managers: deterministic resource boundaries

A context manager defines behavior for entering and leaving a block.

```python
with open("data.txt", encoding="utf-8") as file:
    contents = file.read()
```

The file object is a context manager. Its `__enter__` method provides the value bound to `file`, and its `__exit__` method is called when control leaves the block, including when an exception is raised.

The protocol is conceptually:

```python
manager = open("data.txt", encoding="utf-8")
file = manager.__enter__()
try:
    contents = file.read()
finally:
    manager.__exit__(exception_type, exception, traceback)
```

This is a conceptual sketch; the real `with` statement has precise exception-handling semantics.

A context manager can suppress an exception by returning a truthy value from `__exit__`. Most resource managers do not suppress arbitrary exceptions; they perform cleanup and allow the exception to propagate.

#### Why context managers matter

Garbage collection answers: “When can this object be reclaimed?”

A context manager answers: “At what point in this control flow must this resource be released or this transaction finalized?”

Those are different questions.

For a database transaction, for example, the boundary should be explicit:

```python
with transaction.atomic():
    create_order()
    reserve_inventory()
```

The transaction manager can commit on normal exit and roll back on exceptional exit according to its contract. The business logic does not need to wait for object destruction.

#### Building a context manager

A class can implement the protocol directly:

```python
class ManagedResource:
    def __enter__(self):
        print("acquire")
        return self

    def __exit__(self, exc_type, exc, traceback):
        print("release")
        return False  # do not suppress exceptions
```

Or use `contextlib`:

```python
from contextlib import contextmanager

@contextmanager
def managed_resource():
    print("acquire")
    try:
        yield "resource"
    finally:
        print("release")
```

The `finally` block is the key cleanup guarantee.

### 4.7 Attribute access is a protocol with an order

Attribute access looks simple:

```python
value = object.attribute
```

But Python's attribute lookup is sophisticated because it supports descriptors, properties, methods, inheritance, and custom lookup behavior.

For ordinary instance attribute access, a useful simplified model is:

1. `__getattribute__` gets the first opportunity to handle the lookup.
2. The class and its method resolution order are searched for the attribute.
3. If a **data descriptor** is found, its descriptor behavior takes priority over the instance dictionary.
4. Otherwise, the instance dictionary is checked (when the instance has one).
5. A non-data descriptor or ordinary class attribute can then provide the value.
6. If lookup still fails, `__getattr__` may be called as a fallback by normal attribute-access machinery.

This is a conceptual ordering. Custom `__getattribute__` implementations can alter behavior, and objects using `__slots__` may not have a normal instance `__dict__`.

#### What is a descriptor?

A descriptor is an object that defines one or more of:

- `__get__`
- `__set__`
- `__delete__`

A descriptor placed on a class can control how an attribute is read, written, or deleted.

A **data descriptor** defines `__set__` and/or `__delete__` in addition to `__get__`. A **non-data descriptor** defines `__get__` but not the write/delete hooks.

This distinction determines whether the descriptor or the instance dictionary wins during lookup.

#### Methods are descriptors too

A function stored in a class is a descriptor. Accessing it through an instance produces a **bound method** that carries the instance as its receiver.

```python
class Greeter:
    def greet(self, name):
        return f"Hello, {name}"

greeter = Greeter()
method = greeter.greet

print(method.__self__ is greeter)  # True
```

Conceptually, `greeter.greet("Ada")` passes `greeter` as the first argument to the underlying function. This is why `self` is an ordinary parameter supplied by method binding, not a reserved keyword.

### 4.8 Classes, MRO, and `super()`

#### Attribute lookup and inheritance

When Python looks for a class attribute, it follows the class's **method resolution order**, or MRO.

For simple inheritance:

```python
class Base:
    def describe(self):
        return "base"

class Child(Base):
    pass
```

`Child` does not define `describe`, so lookup continues to `Base`.

Multiple inheritance makes the ordering more interesting. Python uses **C3 linearization** to construct a consistent MRO that respects local base ordering and monotonicity constraints.

```python
class A: pass
class B: pass
class C(A, B): pass

print(C.__mro__)
```

The MRO is a linear order in which Python searches classes for attributes.

#### `super()` does not mean “call my parent”

A frequent simplification says that `super()` calls the parent implementation. That is not the most accurate model.

`super()` creates a proxy that continues attribute lookup after a specified class in the MRO of the relevant instance or subtype context.

This matters in cooperative multiple inheritance:

```python
class Root:
    def process(self):
        print("Root")

class Left(Root):
    def process(self):
        print("Left")
        super().process()

class Right(Root):
    def process(self):
        print("Right")
        super().process()

class Combined(Left, Right):
    def process(self):
        print("Combined")
        super().process()

Combined().process()
```

The calls follow the MRO, allowing each class to participate once when the hierarchy is designed cooperatively. Every method must use compatible signatures and call `super()` appropriately for this pattern to work.

### 4.9 EAFP and LBYL

Python code often favors **EAFP**: “Easier to Ask Forgiveness than Permission.” Attempt the operation and handle the expected failure.

Compare:

```python
# LBYL: Look Before You Leap
if key in mapping:
    value = mapping[key]
else:
    value = default
```

with:

```python
# EAFP
try:
    value = mapping[key]
except KeyError:
    value = default
```

Why can EAFP be preferable?

1. It expresses the operation that matters directly: retrieve the value.
2. It avoids performing a separate check that may be redundant.
3. In concurrent code, check-then-act can create a time-of-check/time-of-use race: the mapping may change between the membership test and the lookup.

However, EAFP is not magically race-free in every situation. The operation itself may be non-atomic, and catching broad exceptions can hide genuine bugs. Catch the narrow exception that represents the expected condition.

Use the style that best communicates the contract and handles concurrency correctly. EAFP is an idiom, not a substitute for synchronization.

**Three follow-ups live in `week2_python/04_oop_mro.md` §5:** operator dispatch with `NotImplemented` and `__radd__`, `property` built as a descriptor, and hooking class creation (metaclasses, `__init_subclass__`).

### 4.10 The section in one minute

> 📌 This is the compressed version — the form you will use in an interview. Every phrase in it was explained above; if one doesn't unpack for you, go back to it.

Python's operators and statements are calls to **dunder methods** — the *data model*. Knowing the mapping turns "magic" into API:

| Syntax | Protocol |
|---|---|
| `x + y`, `x == y`, `len(x)` | `__add__`, `__eq__`, `__len__` |
| `x[k]`, `k in x` | `__getitem__`, `__contains__` |
| `for v in x` | `__iter__` → iterator's `__next__` (StopIteration ends) |
| `with x:` | `__enter__` / `__exit__` |
| `x(…)` | `__call__` |
| attribute access | `__getattribute__` → data descriptors → instance `__dict__` → non-data descriptors → class/MRO → `__getattr__` |

Definitions with interview weight: an **iterable** returns a fresh iterator from `__iter__`; an **iterator** is its own iterable and additionally yields via `__next__` — every for-loop, unpacking, and comprehension is this protocol. A **generator** function (`yield`) returns an iterator whose *frame is suspended* between values — lazy sequences with O(1) memory, and the mental model for `async def` (a coroutine is a suspendable frame driven by an event loop instead of a for-loop — Week 2's asyncio in one clause). A **context manager** guarantees `__exit__` on every exit path — Python's deterministic-cleanup idiom, replacing reliance on garbage collection for resources.

**Classes, briefly and precisely** (Week 2's OOP day expands): attribute lookup walks the instance, then the class and its ancestors in **MRO** order (C3 linearization); `super()` continues *along the instance's MRO*, not "to my parent." Functions in classes are descriptors, which is how `obj.method` arrives bound. `class` is executable code; `type(name, bases, ns)` is what it calls — metaclasses customize that call.

**EAFP over LBYL** completes the idiom set: try the operation and handle the exception (`try/except KeyError`) rather than pre-checking (`if k in d`) — canonical partly because it's *race-free*: the check-then-act gap is exactly where Foundations 1's race conditions live.

---

## 5. The standard library reflexes

A senior Python engineer should recognize common problems and know which standard-library module is designed to help. The goal is not to memorize every function. It is to avoid rebuilding mature, well-tested primitives unnecessarily.

### 5.1 `collections`: specialized containers

- `deque`: efficient appends and pops from both ends; useful for queues and breadth-first search.
- `defaultdict`: creates a default value for a missing key through a factory.
- `Counter`: counts hashable values.
- `OrderedDict`: an ordered mapping with additional order-manipulation behavior; ordinary dictionaries preserve insertion order in modern Python, so use it when its extra operations are needed.

Examples:

```python
from collections import Counter, defaultdict, deque

queue = deque(["first", "second"])
queue.append("third")
print(queue.popleft())

counts = Counter(["red", "blue", "red"])
print(counts["red"])  # 2

groups = defaultdict(list)
groups["engineering"].append("Ada")
```

### 5.2 `itertools`: lazy iteration building blocks

`itertools` provides efficient iterator tools such as:

- `chain`: treat multiple iterables as one sequence.
- `islice`: take a slice from an iterator.
- `product`: Cartesian products.
- `permutations` and `combinations`: combinatorial iteration.
- `groupby`: group adjacent equal keys; it does not automatically group all equal values globally.

```python
from itertools import chain, islice

combined = chain([1, 2], [3, 4])
first_three = list(islice(combined, 3))
```

These tools reinforce the iterator model: process values as they are requested instead of necessarily building large intermediate lists.

### 5.3 `functools`: function-oriented tools

Useful components include:

- `wraps`: preserve metadata in decorators.
- `cache` and `lru_cache`: memoize function results.
- `partial`: create a callable with some arguments pre-filled.
- `reduce`: fold an iterable into one value; often a loop is clearer.
- `singledispatch`: dispatch a function based on the type of its first argument.

Memoization requires care. Cached results are reused, so the function should behave appropriately for the cache key and lifetime. Caching functions that depend on mutable global state, current time, or external services can return stale or misleading results.

### 5.4 `contextlib`: context-manager composition

`contextlib` provides tools for writing and combining context managers:

- `contextmanager` turns a generator into a context manager.
- `ExitStack` manages a dynamic number of context managers.
- `suppress` suppresses selected exception types.
- `closing` ensures an object's `close()` method is called.

`ExitStack` is especially useful when the number of resources is not known until runtime.

### 5.5 `dataclasses` and `enum`

`dataclasses` reduces boilerplate for classes primarily used to hold structured data:

```python
from dataclasses import dataclass

@dataclass(frozen=True)
class Money:
    amount: int
    currency: str
```

`frozen=True` prevents normal attribute reassignment, but it does not recursively freeze mutable objects stored inside fields. The hashability of the resulting class also depends on the dataclass options and field behavior.

`enum` defines named sets of related constants:

```python
from enum import Enum

class OrderStatus(Enum):
    PENDING = "pending"
    PAID = "paid"
    CANCELLED = "cancelled"
```

Enums can make domain states more explicit than scattering arbitrary strings throughout an application.

### 5.6 `pathlib`, `json`, `csv`, and `struct`

- `pathlib`: object-oriented filesystem paths.
- `json`: JSON serialization and parsing.
- `csv`: delimited tabular data.
- `struct`: conversion between Python values and packed binary data.

The distinction between text and bytes matters. JSON and CSV are text formats; `struct` is useful when dealing with binary layouts and explicit field sizes/endianness.

### 5.7 `sqlite3`: a real relational database in-process

`sqlite3` provides access to SQLite, a real SQL database engine embedded in the application process. It is useful for practicing SQL, transactions, constraints, and data modeling without running a separate database server.

“In-process” does not mean “not a database.” SQLite has SQL semantics and transaction behavior, though its concurrency and deployment characteristics differ from client-server databases such as PostgreSQL.

### 5.8 `unittest.mock`, `logging`, and `subprocess`

- `unittest.mock`: replace or inspect collaborators in tests; use autospeccing and realistic boundaries where possible.
- `logging`: structured application diagnostics with levels, handlers, and formatters. Prefer it over `print` for production observability.
- `subprocess`: launch and communicate with external processes. Avoid `shell=True` with untrusted input; pass argument lists and understand process lifetime, exit codes, and captured output.

### 5.9 `threading`, `multiprocessing`, and `asyncio`

These modules represent different concurrency models:

- `threading`: multiple threads in one process, sharing memory.
- `multiprocessing`: multiple processes, usually with separate address spaces and explicit communication or shared-memory mechanisms.
- `asyncio`: cooperative concurrency built around coroutines, tasks, and an event loop, especially useful for I/O-bound workloads.

They are not interchangeable performance switches. The right choice depends on whether work is CPU-bound or I/O-bound, whether dependencies are blocking or asynchronous, and what state must be shared.

### 5.10 The section in one minute

> 📌 This is the compressed version — the form you will use in an interview. Every phrase in it was explained above; if one doesn't unpack for you, go back to it.

The from-scratch layer ends with knowing what's already built: `collections` (deque, defaultdict, Counter, OrderedDict — Week 6's arsenal), `itertools` (lazy combinatorics), `functools` (wraps, cache/lru_cache, partial, reduce), `contextlib`, `dataclasses`, `enum`, `pathlib`, `json`/`csv`/`struct` (Foundations 2 in module form), `sqlite3` (a real SQL engine in-process — practice Foundations 5 anywhere), `unittest.mock`, `logging`, `subprocess`, `threading`/`multiprocessing`/`asyncio` (Foundations 1 §5 in module form). The senior tell is reaching for these *by name* under pressure — which is precisely what Week 6 Day 41 drills.

---

## 6. Putting the model together

The topics in this chapter are often taught as separate facts. They are more useful when connected.

### 6.1 One example, many concepts

```python
from functools import wraps

def trace(function):
    @wraps(function)
    def wrapper(*args, **kwargs):
        print("calling", function.__name__)
        return function(*args, **kwargs)
    return wrapper

@trace
def add_to(values, amount=1):
    values.append(amount)
    return values

numbers = [10]
result = add_to(numbers)
```

What happens?

1. Python compiles the function bodies into code objects.
2. When execution reaches `trace`, the function object is created.
3. When execution reaches the decorated `add_to` definition, its function object is created and its default `amount=1` is evaluated.
4. The decorator is called with the function object.
5. The name `add_to` is bound to the wrapper returned by `trace`.
6. Calling `add_to(numbers)` creates execution state for the wrapper.
7. The wrapper's closure refers to the original function object.
8. The wrapper calls the original function with the same list object reference.
9. `values.append(amount)` mutates that list.
10. `result` and `numbers` refer to the same list object.

```python
print(result is numbers)  # True
print(numbers)            # [10, 1]
```

One short example has exercised compilation, function objects, defaults, decorators, closures, argument passing, mutation, and identity.

### 6.2 Why this matters in backend engineering

These details affect ordinary application code:

- **Mutable defaults** can leak state between HTTP requests if a function is reused.
- **Module-level state** can be shared across requests handled by the same process, creating cross-request coupling.
- **Closures** can retain objects longer than expected, affecting memory usage.
- **Import-time side effects** can make startup order, tests, worker processes, and command-line tools unpredictable.
- **Descriptors and properties** can enforce invariants at an object boundary, but hidden behavior can also make debugging harder.
- **Context managers** define transaction, file, lock, and resource lifetimes.
- **Iterator and generator protocols** support streaming large database or file results without materializing everything.
- **Hashability and equality** affect caches, sets, dictionaries, and ORM-related identity/value design.
- **Shared mutable objects** create concurrency hazards even when individual operations appear simple.

A senior engineer does not need to explain every bytecode instruction from memory. They should be able to reason from the language model, inspect implementation details when necessary, and identify where correctness depends on implementation-specific behavior.

---

## 7. Experiments

Run these experiments in the Python version you use for interviews and development. Record the version because bytecode and some implementation details change.

### 7.1 Inspect the compilation pipeline

```python
import ast
import dis
import sys

source = "def f(x): return x + 1"
print(sys.version)
print(ast.dump(ast.parse(source), indent=2))

namespace = {}
exec(compile(source, "<experiment>", "exec"), namespace)
dis.dis(namespace["f"])
```

Questions:

- Which parts describe syntax and which parts describe executable instructions?
- What changes if you compile a different source expression?
- Why should you avoid assuming bytecode output is stable across releases?

### 7.2 Distinguish code, function, and execution

```python
import inspect

def square(value):
    return value * value

print(square.__code__)
print(square.__globals__ is globals())
print(square.__defaults__)
print(inspect.signature(square))
```

Extend the experiment with a closure and inspect `__closure__`.

### 7.3 Mutation versus rebinding

```python
def mutate(values):
    values.append("changed")

def rebind(values):
    values = ["different object"]

original = ["initial"]
mutate(original)
print(original)

rebind(original)
print(original)
```

Draw the object-reference diagram before and after each call.

### 7.4 Mutable defaults

```python
def collect(value, bucket=[]):
    bucket.append(value)
    return bucket

print(collect(1))
print(collect(2))
print(collect.__defaults__)
```

Then rewrite the function using `None`. Explain exactly when each list is created.

### 7.5 Closure cells

```python
def make_reader():
    value = "before"

    def read():
        return value

    def update(new_value):
        nonlocal value
        value = new_value

    return read, update

read, update = make_reader()
print(read())
update("after")
print(read())
```

Why does the returned reader observe the update even though `make_reader` has returned?

### 7.6 Inspect MRO and descriptors

```python
class Base:
    def describe(self):
        return "base"

class Child(Base):
    pass

instance = Child()
print(Child.__mro__)
print(instance.describe)
print(instance.describe.__self__ is instance)
print(instance.describe.__func__ is Base.describe)
```

Then add a property and inspect how it behaves when an instance attribute with the same name is attempted.

### 7.7 Build an iterator

```python
class Countdown:
    def __init__(self, start):
        self.current = start

    def __iter__(self):
        return self

    def __next__(self):
        if self.current <= 0:
            raise StopIteration
        value = self.current
        self.current -= 1
        return value

print(list(Countdown(3)))
```

Why is this object both iterable and iterator? What would need to change if you wanted each call to `iter(countdown)` to create an independent traversal?

### 7.8 Build a context manager

```python
class Transaction:
    def __enter__(self):
        print("begin")
        return self

    def __exit__(self, exc_type, exc, traceback):
        if exc_type is None:
            print("commit")
        else:
            print("rollback")
        return False

with Transaction():
    print("work")
```

Raise an exception inside the block. Observe that `__exit__` runs and the exception still propagates because the method returns `False`.

---

## 8. Common misconceptions

1. **“Python executes source code line by line without compilation.”** CPython compiles code blocks to bytecode before evaluating them. The exact pipeline and caching details are implementation-specific, but source is not simply interpreted character by character at runtime.
2. **“Bytecode is machine code.”** CPython bytecode is an instruction format for its virtual machine, not native CPU instructions.
3. **“A code object is a function call.”** A code object describes compiled code; a function object packages it with an environment; a frame represents an execution.
4. **“Assignment copies a value.”** Assignment binds a name to an object. It does not copy the object's contents.
5. **“Python passes mutable objects by reference.”** The parameter is a new binding to the same object. Mutations are shared; rebinding is local.
6. **“If two values are equal, `is` should be true.”** Equality and identity are separate.
7. **“Every immutable object is hashable.”** A tuple containing a list is immutable at the tuple-slot level but unhashable because the list is unhashable.
8. **“A closure stores the value at function creation.”** A closure generally retains access to an enclosing binding, whose value may change.
9. **“An import is just a declaration.”** Importing can execute top-level code and create process/interpreter-wide module state.
10. **“`super()` means call the direct parent.”** It continues lookup through the MRO.
11. **“A `for` loop requires a list.”** It requires an iterable that can provide an iterator.
12. **“Garbage collection is how files get closed.”** Resource lifetime should be explicit, commonly through context managers.
13. **“EAFP is always safer.”** It can avoid check-then-act races, but the operation itself may still need synchronization and exception handling must be narrow.
14. **“The GIL makes all Python operations thread-safe.”** The GIL is an interpreter implementation mechanism, not a general application-level transaction guarantee.
15. **“A faster interpreter makes every program faster.”** Runtime improvements help some workloads; algorithmic complexity, I/O, database behavior, and external services remain important.

---

## 9. The questions to ask when reading Python

When reading Python code, translate it into these questions:

### Execution

- What code block was compiled?
- Which function or class definition has executed so far?
- Which code object is running?
- What execution state belongs to this call?

### Objects and names

- Which object does this name currently refer to?
- Is this operation mutating that object or rebinding the name?
- Are two names aliases for the same object?
- Is the object mutable, immutable, and/or hashable?

### Scope

- Which binding does this name resolve to under LEGB?
- Did an assignment make it local throughout the function?
- Is the function reading a closure cell?
- Is an imported name a separate binding to an object?

### Protocols

- Which special method or protocol does this syntax invoke?
- Is the object iterable, an iterator, a generator, or a coroutine?
- Does attribute access involve a descriptor?
- What does the MRO say about lookup order?
- Does a context manager define a resource or transaction boundary?

This is the conceptual foundation for the rest of the Python course. The GIL discussion asks what synchronization the interpreter uses around object operations. The `asyncio` discussion asks how suspended coroutine frames are scheduled. The memory discussion asks how objects are allocated, referenced, retained, and reclaimed. The OOP discussion asks how types, descriptors, inheritance, and protocols shape behavior.

---

## 10. Self-check

1. Walk the four pipeline stages, defining code object, frame, and function object. Where do default values get evaluated, and what trap follows?
2. Why isn't `x += 1` atomic? Show the reasoning via bytecode.
3. State the three aspects of every object. Why does `a = b` never copy? Demonstrate the aliasing and mutable-default consequences.
4. Define Python's call semantics precisely, with the mutation-vs-rebinding demonstration. Why are both "call by value" and "call by reference" wrong?
5. `is` vs `==`, the singleton rule, and why interning makes `is` lie sometimes.
6. Recite LEGB and the compile-time-locality rule; produce and explain an UnboundLocalError.
7. Closures capture variables, not values — show the lambda-loop trap and both fixes, naming why the default-argument fix works.
8. What does `import` actually execute, and when? Explain circular-import failure mechanically.
9. Iterable vs iterator vs generator, in standard definitions. How does the generator's suspended frame prefigure coroutines?
10. Map five pieces of syntax to their dunders, and give the full attribute-lookup order.

### 10.1 Answers to the ten questions — say yours first

<details markdown="1"><summary><strong>1. Walk through the four pipeline stages. Define code object, frame, and function object. When are defaults evaluated?</strong></summary>

Tokenization converts characters into tokens. Parsing organizes tokens into grammatical structure, commonly represented as an AST. Compilation transforms that structure into a code object containing bytecode and metadata. Evaluation executes the instructions in the interpreter.

A code object describes compiled code. A function object packages a code object with its global namespace, defaults, and closure information. A frame represents one execution of code, including its current state and local bindings.

Default expressions are evaluated when the `def` statement executes, not each time the function is called. A mutable default is therefore one shared object unless the caller supplies another argument.

</details>

<details markdown="1"><summary><strong>2. Why is `x += 1` not atomic?</strong></summary>

For an integer binding, the operation involves reading the current object, computing a new value, and rebinding the name. Python does not promise this compound operation to be atomic across threads. Bytecode inspection can reveal implementation steps, but exact instructions and scheduling behavior vary by version. Use a lock or another appropriate synchronization primitive when shared state must be updated safely.

</details>

<details markdown="1"><summary><strong>3. What are the three aspects of an object? Why does `a = b` not copy?</strong></summary>

Identity tells whether two references designate the same object; type defines behavior; value is the information represented by the object. Assignment binds a name to an existing object. It does not duplicate the object. Thus `a = b` creates another reference to the same object, and mutations through either name are visible through both.

</details>

<details markdown="1"><summary><strong>4. Explain Python's call semantics with mutation and rebinding.</strong></summary>

Python uses call by sharing, often described as passing object references by value. A parameter is a new local name bound to the argument object. Mutating that object is visible to the caller because both names refer to it. Rebinding the parameter changes only the local name, not the caller's binding.

</details>

<details markdown="1"><summary><strong>5. Explain `is` versus `==`.</strong></summary>

`is` tests identity; `==` tests equality according to the objects' equality implementation. Use `is` for singletons such as `None` and for deliberate identity checks. Use `==` for ordinary value comparisons. Small-integer caching and string interning can make identity appear to work for values, but those optimizations are not an equality contract.

</details>

<details markdown="1"><summary><strong>6. Recite LEGB and explain `UnboundLocalError`.</strong></summary>

Local, Enclosing, Global, Builtins. In a function, an assignment normally causes the compiler to classify that name as local throughout the function block. Reading it before the local assignment raises `UnboundLocalError`, even if a global variable with the same name exists. `global` or `nonlocal` changes the binding target.

</details>

<details markdown="1"><summary><strong>7. Why do closures capture variables rather than frozen values?</strong></summary>

A closure retains access to an enclosing binding through a closure cell. When the inner function runs, it reads the current value of that binding. In a loop, several lambdas can therefore all observe the final value of one loop variable. A default argument captures the current value because the default expression is evaluated when each function object is created; a helper function creates a separate enclosing binding per iteration.

</details>

<details markdown="1"><summary><strong>8. What does importing a module do? Why can circular imports fail?</strong></summary>

Import machinery locates a module, creates or obtains its module object, executes top-level code when the module is first loaded, caches it in `sys.modules`, and binds names in the importing namespace. In a circular import, one module can access another module while it is still executing and before required names have been defined. The solution is usually to restructure dependencies, not merely to hide imports.

</details>

<details markdown="1"><summary><strong>9. Iterable versus iterator versus generator?</strong></summary>

An iterable can produce an iterator. An iterator implements `__iter__` and `__next__`, retaining traversal state. A generator is a convenient kind of iterator created by a function containing `yield`; its execution suspends between yielded values. Coroutines also suspend and resume execution, but are driven through asynchronous scheduling and `await`, not ordinary iteration.

</details>

<details markdown="1"><summary><strong>10. Map syntax to protocols and explain attribute lookup.</strong></summary>

Examples: `x + y` uses addition methods; `len(x)` uses `__len__`; `for item in x` uses `__iter__` and `__next__`; `with x` uses `__enter__` and `__exit__`; `x()` uses `__call__`; `x[key]` uses `__getitem__`. Attribute lookup involves `__getattribute__`, class/MRO lookup, data descriptors, the instance dictionary, non-data descriptors or ordinary class attributes, and finally `__getattr__` if normal lookup fails.

</details>

### 10.2 More interview questions

<details markdown="1"><summary><strong>What actually happens when I call a Python function?</strong></summary>

A good answer should include:

1. The call expression evaluates the callable and argument expressions.
2. Python performs argument binding, including positional, keyword, default, and variadic argument rules.
3. A new execution context is established for the function's code.
4. Local names are bound to the argument objects and any newly created local values.
5. The interpreter executes the function's instructions.
6. A return value is produced, or an exception propagates.
7. The caller resumes with the returned object or handles the exception.

Avoid claiming that every implementation must allocate one particular low-level frame structure in exactly the same way. Explain the semantic model first, then discuss CPython internals if asked.

</details>

<details markdown="1"><summary><strong>Why are mutable default arguments dangerous?</strong></summary>

The default expression is evaluated once when the function definition executes. The function object retains that object in its defaults. Every call that omits the argument reuses it. A mutable object therefore accumulates state across calls. Use `None` or another sentinel and construct the mutable value inside the function when per-call state is intended.

</details>

<details markdown="1"><summary><strong>What is the difference between an iterable and an iterator?</strong></summary>

An iterable can produce an iterator. An iterator is the stateful object that produces the next value and signals exhaustion with `StopIteration`. A list is iterable and can produce multiple independent iterators. A list iterator is an iterator and is normally consumed as it advances.

</details>

<details markdown="1"><summary><strong>What is a descriptor, and why should I care?</strong></summary>

A descriptor is an object that controls attribute access through `__get__`, `__set__`, and/or `__delete__`. Properties and bound methods rely on descriptors. Descriptors explain how Python can make a method appear to be an attribute while binding the instance automatically, and how properties can enforce validation without changing the public access syntax.

</details>

<details markdown="1"><summary><strong>Why do circular imports happen?</strong></summary>

Modules are cached in `sys.modules` during import processing, including while initialization is in progress. If A imports B and B imports A, B can receive A's partially initialized module object. A name that A has not defined yet may be missing. The durable fix is to improve dependency direction and module boundaries; local imports are a tactical tool, not always an architectural solution.

</details>

<details markdown="1"><summary><strong>Eight exercises to make it concrete</strong></summary>

1. Draw the names-and-objects diagram for a nested list before and after shallow and deep copies.
2. Trace a function call with a mutable argument, showing the caller binding, parameter binding, mutation, and rebinding separately.
3. Inspect a function's `__code__`, `__defaults__`, `__globals__`, and `__closure__` and explain what each contributes.
4. Predict an `UnboundLocalError` before running the code, then explain the compiler's locality decision.
5. Trace a circular import in execution order and identify the exact point at which a partially initialized module is observed.
6. Implement a custom iterable, iterator, context manager, and descriptor, then compare the amount of machinery each protocol requires.
7. Inspect `dis.dis` output for a small function on your installed Python version and explain the instructions without assuming they are stable across versions.
8. Design a backend function that receives a list of domain objects. Decide whether it should mutate the list, mutate the objects, or return a new collection, and make the contract explicit.

</details>

### 10.3 The interview answer

**Q: "Is Python call-by-value or call-by-reference?"**
→ "Neither — it's call-by-object-reference. Every variable is a name bound to a heap object, and a call binds the parameter names to the same objects the caller passed. So if I mutate a passed list, the caller sees it — that looks like call-by-reference. But if I rebind the parameter to a new object, the caller's name still points at the original — that looks like call-by-value. The resolution is that references are passed by value. It's the same fact that explains aliasing, the mutable-default-argument trap, and why `is` and `==` differ — Python's assignment never copies data, it copies references."

Then demonstrate both cases:

```python
def mutate(values):
    values.append(2)

def rebind(values):
    values = [99]

items = [1]
mutate(items)
print(items)  # [1, 2]

rebind(items)
print(items)  # [1, 2]
```
