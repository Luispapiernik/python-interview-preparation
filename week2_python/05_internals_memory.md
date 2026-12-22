# Day 12 — Interpreter Internals and Memory

> Your interview covered *"Interpreter internals (E.g., CPython)"*. Everything you need to answer at senior level is in this chapter; for the C-level detail (object structs, arenas, pools) the deep dives `python_memory_management.md` and `gc_summary_interview.md` go further.
>
> The goal is two-fold: understand the model well enough to reason about new questions, and compress it into four speakable 60-second answers (§2).

---

## 1. The object model in five rules

1. **Everything is an object** — ints, functions, classes, modules. In CPython every object starts with a header holding its **reference count** and a pointer to its **type**.
2. **Variables are names bound to objects, not boxes holding values.** `b = a` makes a second name for the *same* object; nothing is copied. `id(x)` is the object's identity (its address in CPython).
3. **Assignment never copies; mutation is visible through every name.** `a = [1]; b = a; b.append(2)` → `a == [1, 2]`. For immutable objects (int, str, tuple, frozenset, bytes) "changing" means binding the name to a new object, so aliasing never surprises you.
4. **Arguments are passed by object reference** ("call by sharing"): the function gets a new name for the caller's object. Mutating it is visible to the caller; rebinding the parameter is not.
5. **`is` compares identity, `==` compares value** (via `__eq__`). Use `is` only for singletons: `None`, `True`, `False`, sentinels.

```python
def add_item(items: list, x):
    items.append(x)        # caller sees this
    items = [x]            # rebinding: caller does NOT see this
```

---

## 2. The four answers you need to have ready

### 🎯 A. "What happens when you run a Python script?"

> "CPython is a compiler and a virtual machine. The source is tokenised, parsed into an AST, then compiled to **bytecode** — that's what gets cached in `__pycache__` as a `.pyc`. The bytecode runs on a **stack-based virtual machine**, the eval loop in `ceval.c`, which dispatches on opcodes.
>
> So 'interpreted' is a bit imprecise — it's compiled to bytecode, then that bytecode is interpreted. You can see it with the `dis` module.
>
> Things that changed recently: **3.11 added a specialising adaptive interpreter** — it observes the types flowing through a bytecode instruction and rewrites it to a type-specialised version, so `a + b` on two ints becomes a specialised int-add. That's most of the 3.11 speedup. **3.13 added an experimental JIT** using copy-and-patch compilation; in 3.14 the official macOS and Windows builds include it, still experimental and off by default (`PYTHON_JIT=1`), and 3.15 (October 2026) upgraded it substantially — still experimental. And the free-threaded build — no GIL — became officially supported in 3.14; in 3.15 it's still a separate, opt-in build, now with a stable ABI for extensions (`abi3t`)."

### 🎯 B. "How does Python manage memory?"

> "Two mechanisms, layered.
>
> **Reference counting is primary.** Every object has an `ob_refcnt` field. When it hits zero the object is deallocated immediately — which is why Python gives you deterministic destruction, and why `with open(...)` closes the file the moment the block exits, unlike Java where you'd wait for a GC.
>
> **A cyclic garbage collector is supplementary**, because refcounting alone can't free reference cycles — two objects referring to each other each have refcount 1, so neither ever reaches zero. The GC is **generational**, with the hypothesis that most objects die young: new container objects start in the youngest generation, which is scanned often; survivors are promoted and scanned rarely. It's triggered by allocation counts (`gc.get_threshold()`, classically `(700, 10, 10)`), and it only tracks *container* types, since only containers can create cycles — an int can't reference anything. *(Version note: 3.14.0–3.14.4 shipped an incremental collector; it caused memory pressure in production, so 3.14.5 reverted to the 3.13 generational one, and 3.15 ships the generational one too.)*
>
> Underneath both is **pymalloc**, an allocator that manages small objects (≤512 bytes) in arenas, pools, and blocks, so Python isn't calling `malloc` for every small object. Larger allocations go straight to the system allocator."

### 🎯 C. "How do you debug a memory leak in Python?"

> "First I'd distinguish the two kinds. A true leak in pure Python is rare — usually it's **unintentional retention**: a module-level cache that grows without bound, an `lru_cache` on a method holding `self` alive, a logging handler accumulating records, or a closure capturing more than intended.
>
> Tooling: **`tracemalloc`** is my first stop — it's stdlib, and comparing two snapshots gives you allocation deltas by source line, which usually points straight at the culprit. `gc.get_objects()` to count objects by type, `gc.get_referrers()` to find who's holding a reference, and `objgraph` if I want to visualise the reference chain. **`memray`** when I need everything — it records every allocation including those made by C extensions and renders flame graphs, and it can attach to a running process. `gc.garbage` for uncollectable objects.
>
> The other case is a leak in a **C extension**, which won't show in `tracemalloc` at all — for that you're looking at RSS growth with a flat Python heap, and you go to `valgrind` or the library's own tooling."

```python
import tracemalloc
tracemalloc.start()
snap1 = tracemalloc.take_snapshot()
# ... run the suspect workload ...
snap2 = tracemalloc.take_snapshot()
for stat in snap2.compare_to(snap1, "lineno")[:10]:
    print(stat)
```

### 🎯 D. "What's a common memory gotcha?"

Pick two of these and have them ready:

- **Fragmentation / arenas not returned.** Freeing objects doesn't necessarily return memory to the OS; pymalloc only releases an arena when it's entirely empty. RSS can stay high after a spike. This surprises people monitoring container memory.
- **`__slots__`** removes the per-instance `__dict__` — meaningful at millions of instances.
- **Small-int and string interning.** CPython pre-allocates the integers **−5 to 256**, so `a = 256; b = 256; a is b` is `True`. Type the same two lines for `257` in the REPL and you get `False`.
  ⚠️ **But run `a = 257; b = 257; a is b` inside a single script or function and you get `True` again** — not because of the small-int cache, but because the compiler **folds and deduplicates constants within one code object**, so both names point at the same `257` in `co_consts`. Two mechanisms, easily confused. **This is a great question to be asked, because the naive answer is wrong in the common case** — and the real lesson is simply: never use `is` for value comparison.
- **Mutable default arguments** — `def f(x=[])` evaluates the default *once*, at function definition, so it's shared across calls.
- **Exception tracebacks create cycles** — a caught exception's traceback references the frame, which references the exception. Historically a leak source; `except ... as e` deletes `e` at block exit for exactly this reason. Storing caught exceptions in a list keeps every frame (and its local variables) alive.

---

## 3. Mechanics worth knowing precisely

### Reference counting, step by step

The count goes **up** when a reference is created — assigning to a name, putting the object in a container, passing it as an argument — and **down** when one disappears — a name is rebound or goes out of scope, `del name`, the object is removed from a container. At zero, the object is freed *immediately* and the objects it referenced are decremented in turn.

- `del x` deletes the **name**, not the object; the object dies only if that was the last reference.
- **Immortal objects** (3.12, PEP 683): `None`, `True`, `False`, small ints and some other built-in singletons have a fixed, never-changing refcount. That avoids constant writes to shared objects — important for multiple interpreters and the free-threaded build.

### Weak references — refer without keeping alive

```python
import weakref

class Session: ...
s = Session()
r = weakref.ref(s)        # doesn't increase the refcount
r()                       # → the Session
del s
r()                       # → None: the object was freed

cache = weakref.WeakValueDictionary()   # entries vanish when nothing else uses the value
```

Use them for caches and registries keyed by objects you don't own (a cache must not be the reason something stays alive), and for observer lists (a listener that went away shouldn't be kept alive by the publisher). Not every type supports weak references — `int`, `str`, `tuple` don't, and classes with `__slots__` need `"__weakref__"` in the slots.

### How big is an object?

`sys.getsizeof(x)` is **shallow**: for a list it counts the list's pointer array, not the objects it points to. For "how much memory does this structure really use", use `tracemalloc` (allocations by line) or a deep-size helper (e.g. `pympler.asizeof`). Orders of magnitude to carry around: a small int or float object is a few dozen bytes; every instance with a `__dict__` carries a dict on top of the object itself, which is why `__slots__` saves tens of bytes *per instance* (drill D2.8 measures it); a list costs 8 bytes per element for the pointer **plus** each element object.

### Generators trade memory for laziness

`sum([x * x for x in range(10**7)])` builds a 10-million-element list first; `sum(x * x for x in range(10**7))` produces one value at a time in constant memory. Streaming (generators, iterators, reading files line by line) is the first memory optimisation in Python services — covered in `07_iterators_generators_context.md`.

---

## 4. Fast facts worth having

| Question | Answer |
|---|---|
| Is Python interpreted or compiled? | Both — compiled to bytecode, bytecode interpreted. |
| `is` vs `==` | Identity vs equality. Never use `is` for value comparison except with `None`, `True`, `False`. |
| Why is `-5..256` special? | Pre-allocated singleton ints — CPython implementation detail, not a language guarantee. |
| Mutable vs immutable | Immutable: int, float, str, bytes, tuple, frozenset. Mutable: list, dict, set, bytearray, most objects. |
| Shallow vs deep copy | `copy.copy` copies the container; `copy.deepcopy` recurses. Deep copy handles cycles via a memo dict. |
| What's `__pycache__`? | Cached bytecode, invalidated by source mtime + size (or hash, PEP 552). |
| GIL and memory | The GIL exists *because* refcount updates aren't atomic — Day 8. |
| `sys.getrefcount` | Traditionally one more than you expect, because passing the argument creates a reference. Since 3.14 the interpreter can *borrow* references (`LOAD_FAST_BORROW`), so the number may be one lower than on 3.13 — a debugging hint, never an exact contract. |
| `gc.freeze()` | Moves everything to a permanent generation. Used before forking (Instagram's trick) so copy-on-write pages aren't dirtied by refcount updates in the child. |

---

## 5. Today's work

- [ ] **30 min** — Write answers A–D (§2) from memory. Compare to the text. **The gap is your study list.**
- [ ] **30 min** — Run the `tracemalloc` snippet against a deliberately leaky script (an unbounded dict cache) — then drill D2.8.
- [ ] **30 min** — `dis` a few functions. Look at bytecode for `a + b`, a comprehension, and a `with` block.
- [ ] **30 min** — Demonstrate: aliasing through a function argument, a weak reference dying, int identity at 256 vs 257, a reference cycle with `gc.collect()` returning nonzero.
- [ ] **60 min** — **Record all four answers.** Each under 75 seconds. Re-record until fluent.
- [ ] *Optional depth:* the summaries in `python_memory_management.md` and `gc_summary_interview.md`.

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

**Next: live coding drills (`06_coding_drills.md`), then iterators/generators/context managers and profiling (`07`, `08`).**
