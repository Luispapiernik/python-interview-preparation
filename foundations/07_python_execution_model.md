# Foundations 7 — Python's Execution Model: What Actually Happens When Your Code Runs

> Week 2 goes deep on the GIL, asyncio, and memory; the deep-dive files go deeper still. This chapter is the floor under all of them: the compilation pipeline, the object model, names and scopes, and the data-model protocols — the machine-level answers to "what *is* a Python object?" and "what does `a = b` actually do?". Foundations 1 (processes, stack/heap, bytecode idea) is assumed.

---

## 1. From source to execution: the pipeline

CPython runs your file in four stages: **tokenize** (characters → tokens) → **parse** (tokens → AST; `ast.parse` shows it) → **compile** (AST → **bytecode**: instructions for Python's stack-based virtual machine, cached in `.pyc`; `dis.dis(f)` shows it) → **evaluate** (the interpreter loop executes instructions against a stack of frames).

```python
import dis
def f(x): return x + 1
dis.dis(f)      # LOAD_FAST x · LOAD_CONST 1 · BINARY_OP + · RETURN_VALUE
```

Standard definitions to own: a **code object** is the compiled, immutable result (bytecode + constants + names); a **frame** is one *execution* of a code object (local variables, value stack, instruction pointer), created per call and stacked — the call stack from Foundations 1, in Python costume; `RecursionError` is its bounded depth. A **function object** is a code object plus its defining environment: module globals, default values (evaluated **once, at def time** — the mutable-default trap is this fact), and closure cells.

Two facts interviews probe via this pipeline: `x += 1` compiles to LOAD/ADD/STORE — multiple instructions, hence not atomic under threads (Week 2 A3 derives from here); and "compile time vs run time" is real in Python — `def` and `class` are *executable statements* that run, creating objects, which is why decorators and metaclasses are ordinary code.

**Performance timeline you should narrate confidently:** 3.11's specializing adaptive interpreter (instructions rewrite themselves for observed types — the 10–60% jump), 3.12 per-interpreter GIL groundwork, 3.13 experimental JIT + free-threaded build, 3.14 free-threading supported. Direction: attack interpretation overhead first, the GIL second.

---

## 2. The object model: everything is an object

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

A **namespace** is a mapping name → object (modules, classes, instances each carry one — `__dict__`). **Scope** is the textual region where a binding is visible. Resolution follows **LEGB**: Local → Enclosing functions → Global (module) → Builtins.

The rule that generates the classic errors: **scope is decided at compile time — any assignment to a name anywhere in a function makes that name local to the whole function.** Read-then-assign a global without declaring it → `UnboundLocalError` (the read hits the not-yet-bound *local*). `global` and `nonlocal` declare "assignments here rebind that outer name."

**Closures** capture *variables, not values*: inner functions hold cells pointing at the enclosing variables, read at call time — hence `[lambda: i for i in range(3)]` yields all 2s (one `i`, finished at 2), fixed by the default-argument idiom (`lambda i=i: i` — defaults evaluate at def time, §1, for once a feature). Closures + first-class functions are the substrate of decorators (Week 2) and of "Strategy is just a function" (Week 5).

**Imports, precisely:** `import m` executes `m`'s top-level code **once**, caches the module object in `sys.modules`, and binds the name. Consequences: module-level state is process-global (the honest Singleton), import side effects run once, and **circular imports** fail when module A, mid-execution, imports B which imports the *half-initialized* A — fixes are restructuring, importing inside functions, or import-on-use. `if __name__ == "__main__"` distinguishes run-as-script from imported (and Week 2's multiprocessing spawn re-import story depends on it).

---

## 4. The data model: protocols all the way down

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

The from-scratch layer ends with knowing what's already built: `collections` (deque, defaultdict, Counter, OrderedDict — Week 6's arsenal), `itertools` (lazy combinatorics), `functools` (wraps, cache/lru_cache, partial, reduce), `contextlib`, `dataclasses`, `enum`, `pathlib`, `json`/`csv`/`struct` (Foundations 2 in module form), `sqlite3` (a real SQL engine in-process — practice Foundations 5 anywhere), `unittest.mock`, `logging`, `subprocess`, `threading`/`multiprocessing`/`asyncio` (Foundations 1 §5 in module form). The senior tell is reaching for these *by name* under pressure — which is precisely what Week 6 Day 41 drills.

---

## 6. Self-check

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

**Q: "Is Python call-by-value or call-by-reference?"**
→ "Neither — it's call-by-object-reference. Every variable is a name bound to a heap object, and a call binds the parameter names to the same objects the caller passed. So if I mutate a passed list, the caller sees it — that looks like call-by-reference. But if I rebind the parameter to a new object, the caller's name still points at the original — that looks like call-by-value. The resolution is that references are passed by value. It's the same fact that explains aliasing, the mutable-default-argument trap, and why `is` and `==` differ — Python's assignment never copies data, it copies references."
