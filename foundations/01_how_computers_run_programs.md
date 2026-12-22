# Foundations 1 — How a Computer Runs a Program

> **Baseline for this track: you can write Python, and nothing else is assumed.** This chapter builds the machine model underneath every later topic: what a program *is* while it runs, what the operating system actually does, and why "process vs thread" — a question you will be asked — is really a question about memory. Terms defined in the Glossary are linked on first use; follow them freely, the trail bar brings you back.

---

## 1. The machine model: CPU, memory, instructions

A computer is, at bottom, a loop. The **CPU** repeatedly: fetches the instruction at the address in its *program counter*, decodes it, executes it (add two registers, load a value from memory, jump to another address), and moves to the next. That's it — everything else is layers on this **fetch-decode-execute cycle**.

- **Registers** are the CPU's private, fastest storage — a few dozen slots, accessed in under a nanosecond. All actual arithmetic happens between registers.
- **RAM (main memory)** is a huge array of bytes, each with an address. Access costs ~100 ns — *hundreds of times* slower than a register.
- Because of that gap, CPUs interpose **caches** (L1/L2/L3, progressively larger and slower) that transparently keep recently-used memory close. The complete **memory hierarchy** — registers → caches → RAM → SSD → disk → network — is *the* recurring performance fact of this entire program: each level roughly 10–1000× slower than the one above. When Week 1 says "an index saves disk reads" or Week 7's estimation card says "RAM is 1000× faster than SSD," this hierarchy is what they're invoking.

A compiled program is machine instructions executed directly by this loop. Python is different — its instructions are **bytecode** executed by an *interpreter*, which is itself a compiled program running this loop (Foundations 7 covers that in full).

**Why you should care as a Python engineer:** cache locality explains why scanning a contiguous array beats chasing pointers (Week 6: arrays vs linked lists), why databases organize data in pages (Foundations 4), and why "just add a network call" costs six orders of magnitude more than a function call.

---

## 2. The operating system: a resource manager and a referee

The **kernel** is a privileged, always-resident program with three jobs: multiplex the hardware among many programs, provide clean abstractions over messy devices, and enforce isolation so programs can't corrupt each other.

User programs can't touch hardware directly. When your Python code opens a file or sends a network packet, it performs a **system call**: a controlled jump into the kernel, which does the privileged work and returns. A syscall involves a privilege-mode switch and costs on the order of a microsecond — ~1000× a function call. This is why *batching* I/O (buffered reads, connection reuse) is a universal optimization.

The kernel regains control of the CPU through **interrupts** — hardware signals ("timer fired," "disk finished," "packet arrived") that suspend whatever is running and execute a kernel handler. The timer interrupt is what makes **preemptive scheduling** possible: no program can hog the CPU, because the clock always brings the kernel back.

---

## 3. Processes: programs in execution

A **process** is a program in execution plus everything the OS grants it:

1. **A private virtual address space** (its memory — see §4).
2. **One or more threads** (its execution — see §5).
3. **A table of file descriptors** — small integers indexing the process's open I/O resources. In Unix, files, pipes, sockets, and devices all present the same interface: `open`/`read`/`write`/`close` on a descriptor. This uniformity ("everything is a file") is why a web server and a file copier share the same syscalls, and why *leaking* descriptors (forgetting to close sockets) eventually kills a process — the per-process limit runs out. Week 3's `CLOSE_WAIT` diagnosis and the tooling track's socket states are this concept in production.
4. **Identity and credentials** (PID, user, permissions).

Processes are **isolated**: one process cannot read another's memory. They cooperate only through explicit **inter-process communication (IPC)**: pipes (a byte stream between related processes), **sockets** (byte streams or datagrams, possibly across machines — Foundations 3), shared memory segments (fast, but you're back to manual synchronization), and **signals** — asynchronous notifications like SIGTERM (polite termination request, catchable — your program can clean up) and SIGKILL (immediate, uncatchable). Week 3's Docker material depends on this distinction: if your container's entrypoint is a shell rather than your process, PID 1 is the shell, the SIGTERM from `docker stop` never reaches Python, and every shutdown is a 10-second timeout followed by SIGKILL.

**Process lifecycle in Unix:** `fork()` clones the calling process (child gets a copy-on-write copy of the parent's memory); `exec()` replaces the current process image with a new program; `wait()` collects a dead child's exit status. A child whose parent hasn't waited is a *zombie* (just an exit-status record); a child whose parent died is adopted by init. Python's `multiprocessing` start methods (Week 2) are exactly this machinery: `fork` clones (fast, but cloning a *threaded* process copies locks whose owning threads don't exist in the child — the deadlock that made Python 3.14 change the Linux default), `spawn` does fork+exec of a fresh interpreter (safe, slower, requires picklable arguments).

---

## 4. Virtual memory: the illusion of a private address space

Every process believes it has a private, contiguous memory from address 0 upward. This is **virtual memory**, maintained jointly by the OS and the CPU's MMU: virtual addresses are translated to physical ones through **page tables**, in units of **pages** (typically 4 KiB).

What this buys:

- **Isolation.** Your pointer arithmetic bugs can't touch another process — translation simply has no mapping there. Touching an unmapped address raises a hardware fault the OS turns into SIGSEGV.
- **Overcommitment and laziness.** Allocation reserves address space; physical pages materialize on first touch (a **page fault** the OS resolves by allocating a page). Copy-on-write `fork` marks pages shared-read-only and copies only on modification.
- **Swapping.** Under memory pressure the OS evicts pages to disk. When a program's *working set* exceeds RAM, it page-faults continuously — **thrashing** — and throughput collapses. Week 3's "server is slow" drill checks swap activity early for exactly this reason.

**Layout of a process's memory:** the *stack* (per thread — function call frames, grows and shrinks with calls; overflow = the recursion limit's hardware cousin) and the *heap* (dynamically allocated objects — everything `malloc`'d, and in CPython, every Python object). When Week 2 discusses reference counting and the garbage collector, all of that happens *within* the heap of the interpreter's process; when it discusses why `RecursionError` exists, that's Python protecting the stack.

**Measurement vocabulary you'll meet in production:** RSS (resident set size — physical pages actually in RAM) vs virtual size (address space reserved). Memory "leaks" in Python are usually not leaks in the C sense but unbounded object retention — Week 2's tracemalloc workflow — yet the observable symptom is the same: RSS climbing.

---

## 5. Threads: multiple execution streams, one memory

A **thread** is an independent stream of execution — its own program counter, registers, and stack — *inside* a process, sharing that process's address space, heap, and descriptors with its sibling threads.

That sharing is the entire story, both ways:

- **Why threads are convenient:** passing data between threads is free — they see the same objects. No serialization, no copying (contrast: processes must pickle data across, Week 2's `multiprocessing` cost).
- **Why threads are dangerous:** two threads mutating shared state interleave at instruction granularity. `counter += 1` is a read, an add, and a write; two threads can both read 5 and both write 6 — a **race condition** losing an update. The same anomaly, at database scale, is Week 1's *lost update*; the same fix — making the composite operation atomic — appears as locks here, `SELECT FOR UPDATE` there, and Django's `F()` expressions in the tooling track. **One concept, three costumes; recognize it everywhere.**

**Mutual exclusion:** a **lock (mutex)** guarantees at most one thread inside a critical section. Correctness requires every access path to take the lock; performance requires holding it briefly. Multiple locks introduce **deadlock** — a cycle of threads each holding what the next needs. Four conditions must all hold (mutual exclusion, hold-and-wait, no preemption, circular wait); the standard prevention is a global acquisition order. Databases detect the cycle and kill a victim instead — Week 1 meets this as deadlock detection, and the retry logic it forces on applications.

**Scheduling:** the OS **scheduler** decides which runnable threads get cores, preempting at time-slice boundaries. You do not control interleaving; correct concurrent code is correct under *all* interleavings. A **context switch** costs microseconds plus cache pollution — why thousands of threads each handling one slow client doesn't scale, and why the async model exists.

**Three concurrency models, one decision rule** (this table is the ancestor of Week 2's):

| Model | Unit | Memory | Parallel CPU? | Best for |
|---|---|---|---|---|
| Multiprocessing | process | isolated | yes | CPU-bound work |
| Multithreading | thread | shared | in most languages yes; **in CPython, no — the GIL** | blocking I/O |
| Async (event loop) | coroutine | shared, single thread | no | massive concurrent I/O |

The async model deserves one foundation sentence here: instead of one thread per waiting client, **one thread runs an event loop** that asks the kernel "which of these thousands of sockets is ready?" (via readiness APIs like `epoll`) and resumes only the coroutines that can make progress. Waiting is free; only readiness costs. Week 2's asyncio chapter builds the full picture on this base.

---

## 6. Files and the illusion of simplicity

A file is a named byte sequence, but the path from `f.write(...)` to durable bytes has stops: Python's buffer → the kernel's **page cache** (write() returns here — *the data is not on disk yet*) → the device, only after an explicit `fsync` or eventual writeback. A power cut between those stops loses data that your program believed written.

This gap is not trivia — it is the *reason* databases exist as a category. A database is, from this chapter's vantage point, a program that took "the OS lies about durability and the CPU interleaves concurrent writers" seriously: the **WAL** (write-ahead log, fsync'd before commit returns) answers the durability lie; **transactions** and **MVCC** answer interleaving. When Week 1 defines ACID, map each letter back to the raw problems on this page: **A**tomicity and **D**urability are answers to §6 (crashes mid-write), **I**solation is the answer to §5 (interleaving), **C**onsistency is the contract you declare so the machine can defend it.

---

## 7. Self-check

1. Walk the fetch-decode-execute cycle. Where do Python's instructions fit into this picture?
2. Recite the memory hierarchy with rough latencies. Give one decision in this study program that each of the RAM/SSD and same-DC/cross-region ratios drives.
3. What exactly happens during a system call, and why does batching I/O matter?
4. Define process and thread in full standard form. What do threads share, and name one consequence in each direction (convenience, danger).
5. Why is `counter += 1` unsafe under threads? Name the same anomaly's database costume and both fixes.
6. What is virtual memory? Define page, page fault, and thrashing, and give the production symptom of each of the last two.
7. `fork` vs `spawn`: what does each do, and why did forking a threaded process motivate Python 3.14's default change?
8. Why does `write()` returning not mean your data is durable? What is the database's answer, and which ACID letters map to which raw problem?
9. SIGTERM vs SIGKILL, and the Docker PID-1 consequence.
10. State the three concurrency models and the decision rule, without looking.

**Q: "What is the difference between a process and a thread?"**
→ "A process is a running program with its own isolated virtual address space; a thread is an execution stream inside a process, sharing that address space with its siblings. Everything follows from the sharing: threads communicate for free but race on shared state, so they need synchronization; processes are safe from each other but pay for communication with IPC and serialization. Schedulers schedule threads, not processes — a process is really a resource container. In Python there's one more layer: the GIL means threads don't give CPU parallelism, so the practical rule is processes for CPU-bound work, threads for blocking I/O, and an event loop for massive concurrent I/O."
