# CPython Garbage Collection - Senior Interview Summary

## Core Concepts

### Two-Tier Memory Management
1. **Reference Counting** (primary mechanism)
    - Tracks how many references point to each object
    - Immediate deallocation when refcount reaches zero
    - Check with `sys.getrefcount(obj)` (traditionally +1 for the call itself; since 3.14 it may not add one — borrowed references)

2. **Cyclic GC** (supplementary mechanism)
    - Handles reference cycles that reference counting cannot detect
    - Example: `container.append(container)` creates unreachable cycle

### Two Build Types (Python 3.13+)
- **Default build**: Uses GIL for thread safety
- **Free-threaded build**: Pauses threads during collection ("stop-the-world")

---

## Memory Layout

### Default Build - PyGC_Head Structure
```
Before object: [*_gc_next | *_gc_prev]
Object:        [ob_refcnt | *ob_type | ...]
```
- Extra fields **before** normal object layout
- Accessed via: `((PyGC_Head *)(the_object)-1)`
- Used for doubly-linked lists (generations)

### Free-Threaded Build
```
[ob_tid | pad | ob_mutex | ob_gc_bits | ob_ref_local | ob_ref_shared | *ob_type | ...]
```
- `ob_gc_bits`: 1-byte field for GC state tracking
- Repurposes `ob_tid` and `ob_ref_local` during collection

---

## Cycle Detection Algorithm

### Key Steps
1. **Initialize**: Copy refcount to `gc_ref` for all tracked objects
2. **Decrement**: Subtract 1 from `gc_ref` for each internal reference
3. **Identify roots**: Objects with `gc_ref > 0` are externally reachable
4. **Partition**: Move `gc_ref == 0` objects to "tentatively unreachable" list
5. **Traverse reachable**: BFS from roots, rescuing falsely marked objects
6. **Collect**: Remaining in unreachable list are true garbage

### Why Move Unreachable (Not Reachable)?
- Objects end up in **reverse creation order** after first scan
- On subsequent scans, no movement needed → saves unbounded future operations
- Trade-off: slightly more work initially for massive long-term savings

---

## Object Destruction Process

1. Handle weak references with callbacks (reachable weakrefs only)
2. Move legacy finalizers (`tp_del`) to `gc.garbage`
3. Call finalizers (`tp_finalize`), mark as finalized
4. Handle resurrected objects (re-run cycle detection if needed)
5. Clear remaining weak references
6. Call `tp_clear` → break links → refcount → deallocation

---

## Key Optimizations

### 1. Generational Collection (Default Build)
- **Three generations**: 0 (young), 1, 2 (oldest); survivors are promoted
- Thresholds: `gc.get_threshold()` → `(700, 10, 10)`
    - `threshold0`: collect generation 0 when allocations minus deallocations of tracked objects exceed 700
    - `threshold1`: collect generation 1 after every 10 generation-0 collections
    - `threshold2`: consider generation 2 after every 10 generation-1 collections — and run it only if the long-lived objects awaiting a full collection exceed 25 % of all long-lived objects (keeps full collections from going quadratic)
- **Version note:** 3.14.0–3.14.4 shipped an *incremental* collector (two generations, the old one scanned in slices). After reports of memory pressure in production, **3.14.5 reverted to this generational collector, and 3.15 uses it too.** Some 2025 articles still describe the incremental one as current.

### 2. Reachable Object Exclusion (Free-threaded Build)
**Free-threaded build**: "Mark alive" phase

- Sets `_PyGC_BITS_ALIVE` flag via `gc_mark_alive_from_roots()`
- Skipped if `gc.freeze()` was used (avoids dirtying memory pages)

### 3. Software Prefetch (Free-threaded Only)
- Explicit CPU prefetch instructions during "mark alive"
- **Prefetch buffer**: FIFO queue (max 256, thresholds 8/16)
- **Prefetch window**: delay between prefetch and access
- Enabled when long-lived objects > 200,000
- 20-40% speedup when working set exceeds CPU cache

### 4. Tagged/Fat Pointers
- Reuse low bits of `_gc_next` and `_gc_prev` for flags
- 64-bit: 3 bits available (`000` alignment)
- Flags: `PREV_MASK_COLLECTING`, `_PyGC_PREV_MASK_FINALIZED`, `NEXT_MASK_UNREACHABLE`

### 5. Delayed Untracking
- Tuples with immutable contents don't need tracking
- All tuples tracked at creation (except empty)
- Untracked during GC if contents are immutable
- Check: `gc.is_tracked(obj)`

---

## Critical Implementation Details

### C API Requirements
- Type flag: `Py_TPFLAGS_HAVE_GC`
- Required slot: `tp_traverse` (for reference traversal)
- Recommended slot: `tp_clear` (unless provably cycle-free or immutable)

### Generational Hypothesis
> "Most objects die young"

- Young objects collected frequently
- Survivors promoted to old generation
- Older generations collected less and less often

### Free-threaded Differences
- **Non-generational**: scans entire heap every time
- **Reason**: mimalloc-based; hard to identify "young" objects cheaply
- **Thread safety**: "stop-the-world" pauses vs GIL

---

## Interview Key Points

### What to Emphasize
1. **Why both mechanisms?**
    - Refcounting: immediate, predictable
    - Cyclic GC: handles only containers, catches cycles

2. **Performance characteristics**
    - Most collections only scan generation 0, so pauses stay short
    - Generational hypothesis reduces work; full collections are rationed (the 25 % rule)
    - Software prefetch for large heaps

3. **Common cycle sources**
    - Exception tracebacks
    - Module-level functions ↔ module dict (`f.__globals__` is the dict that holds `f`)
    - Classes ↔ their methods ↔ module globals
    - Graph data structures

4. **Practical implications**
    - Use `__slots__` to avoid instance dicts
    - Avoid cycles where it matters: `weakref` for back-references, explicit `close()` / context managers
    - `gc.disable()` for performance-critical sections (if no cycles created)
    - `gc.freeze()` for long-lived objects (Django, web frameworks)

5. **Debugging tools**
    - `gc.get_count()`: collection counts per generation
    - `gc.get_objects(generation=N)`: inspect generations
    - `gc.get_referrers(obj)`: find who references object
    - `gc.garbage`: uncollectable objects (legacy finalizers)

---

## Sample Interview Questions & Answers

**Q: Why does Python use reference counting instead of just GC?**
> Deterministic destruction for resource management (files, locks). Immediate cleanup when refcount hits zero. GC only needed for cycles.

**Q: What's the performance impact of the GC?**
> Generational collection keeps most pauses small: most objects die young and only generation 0 is scanned often; full collections are rationed. (3.14.0–3.14.4 tried an incremental collector; 3.14.5 reverted it.) You can `gc.disable()` if you guarantee no cycles, and `gc.freeze()` long-lived startup objects before forking workers.

**Q: How do you debug memory leaks in Python?**
> Measure first: `tracemalloc` snapshots and `compare_to` show which lines allocate the growth; `memray` for native allocations and flame graphs. Then `gc.get_referrers()` / `objgraph` to see who keeps the objects alive. Check `gc.garbage` for uncollectable objects (rare since PEP 442).

**Q: What's the difference between `__del__` and `tp_finalize`?**
> Since Python 3.4 (PEP 442) a Python class's `__del__` *is* implemented through `tp_finalize`: objects with `__del__` inside a cycle **are** collected — the finalizer runs once, before the cycle is broken, in no guaranteed order. Only C types using the legacy `tp_del` slot end up in `gc.garbage`. Still prefer context managers: when a finalizer runs isn't guaranteed (and an object can be resurrected in it).

**Q: When would you disable GC?**
> Tight performance loops with no cycle creation. After `gc.freeze()` for immutable state. Batch operations where you control object lifetime. Always re-enable after critical section.

---

## Additional Resources
- `gc` module documentation
- PEP 442: Safe object finalization
- CPython source: `Python/gc.c` (default build), `Python/gc_free_threading.c`, `Modules/gcmodule.c` (the `gc` module); `InternalDocs/garbage_collector.md`
