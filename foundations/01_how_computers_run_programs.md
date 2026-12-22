# Foundations 1 — How a Computer Runs a Program

> **Baseline for this track: you can write Python, and nothing else is assumed.** This chapter builds the machine model underneath every later topic: what a program *is* while it runs, what the operating system actually does, and why "process vs thread" — a question you will be asked — is really a question about memory. Every term is explained before it is used; Glossary terms are linked on first use.
>
> **How to study it.** It is long on purpose: you shouldn't need another source. Take it in two sittings — **§0–§3** (CPU, memory hierarchy, operating system, processes), then **§4–§7** (virtual memory, threads, files, everything together) — and run the labs in §8 when you finish each part. Every section ends with *The section in one minute*: the compressed version to say out loud.

## 0. The big picture: what really happens when you run Python?

Let's start with something you already know how to do:

```python
# main.py
a = 10
b = 20
print(a + b)
```

Then you execute:

```bash
python main.py
```

A simple question:

**What is actually happening inside your computer?**

At first glance, the answer seems obvious: Python reads your instructions, adds two numbers, and prints the result. But that explanation hides nearly everything that makes a computer work.

Consider these questions:

- What does it mean for a computer to *execute* something?
- Who starts Python?
- Where does the Python program live while it runs?
- Who decides how much memory it can use?
- How does the CPU know which instruction comes next?
- What happens if another program wants to use the CPU simultaneously?
- How does `print()` reach your terminal?
- Why can't your Python program simply overwrite another application's memory?
- What happens when the machine has more runnable programs than CPU cores?

These aren't separate questions. They are different views of the same system.

### 0.1 The layers of a running program

```text
┌─────────────────────────────────────────────────────────────────┐
│ Your Python program   variables, functions, classes, logic      │
├─────────────────────────────────────────────────────────────────┤
│ Python runtime        bytecode execution, objects, GC (CPython) │
├─────────────────────────────────────────────────────────────────┤
│ Operating system      processes, threads, memory, files,        │
│                       scheduling, system calls                  │
├─────────────────────────────────────────────────────────────────┤
│ Hardware              CPU cores, registers, caches, RAM,        │
│                       storage, network devices                  │
└─────────────────────────────────────────────────────────────────┘
```

This is a picture of *who depends on whom*, not of every instruction's route: while it runs, your program's code executes directly on the CPU. It does not pass through the operating system for every instruction. The key insight is that each layer provides abstractions over the layer below it. An **abstraction** is a simplified interface that hides some implementation details while exposing useful behavior.

For example:

| Your view         | What it hides                                            |
| ----------------- | -------------------------------------------------------- |
| A Python integer  | Object representation, memory allocation, CPU arithmetic |
| A Python function | Frames, stack state, bytecode execution                  |
| A process         | Scheduling, address translation, resource management     |
| A file            | Storage blocks, caching, device operations               |
| A socket          | Network protocols, kernel buffers, packet transmission   |

Abstractions are fundamental to software engineering because they allow us to reason about complex systems without understanding every underlying mechanism simultaneously. But abstractions are never free. They have costs, limitations, and sometimes surprising behavior. Senior engineers need to know **when an abstraction can safely be treated as a black box and when its internal behavior becomes relevant**.

For example, in most situations, you don't need to know how your filesystem allocates blocks. But if your application promises that a financial transaction is safely recorded before returning success, the distinction between writing data and making data durable suddenly matters enormously.

That leads to our overarching model:

**A running program is a sequence of computations performed by hardware, organized and protected by the operating system, and presented to the developer through progressively higher-level abstractions.**

Everything in this chapter builds on this model.

---

## 1. The machine model: CPU, memory, instructions

### 1.1 Before programs: How does hardware perform computation?

A processor doesn't understand Python, functions, classes, strings, or database transactions. At the hardware level, a processor works with patterns of bits. Those patterns can represent numbers, addresses, instructions, or many other kinds of information. But why bits?

#### From physical electricity to binary logic

Electronic circuits work with voltages. Digital computers interpret ranges of voltage as discrete logical states, commonly represented as:

- `0` — logical false or low
- `1` — logical true or high

This is an engineering abstraction: physical voltages are continuous, but digital logic establishes thresholds so that small electrical variations don't constantly change the meaning of a value. Transistors can be arranged into logic gates. For example, an AND gate produces `1` only when both inputs are `1`.

| A | B | A AND B |
| - | - | ------- |
| 0 | 0 | 0       |
| 0 | 1 | 0       |
| 1 | 0 | 0       |
| 1 | 1 | 1       |

By combining gates, engineers construct circuits that perform arithmetic, compare values, select inputs, retain state, and control the behavior of other circuits. This is how we begin moving from electrical signals to computation.

#### Combinational logic versus sequential logic

This is a distinction worth understanding early.

**Combinational logic** computes outputs from current inputs.

For example:

`y = a + b`

An adder circuit can calculate the binary sum of two inputs without needing to remember any previous calculation.

**Sequential logic**, by contrast, has state. Its output can depend on previous inputs.

A register is an example of sequential storage: it retains a bit pattern until something changes it. Why does this distinction matter?

Because executing a program requires both:

- Computation: perform an operation.
- State: remember values and which operation comes next.

A calculator that couldn't retain state would have difficulty executing a sequence of instructions. A computer needs to remember intermediate results and maintain control over its execution.

### 1.2 The stored-program idea

Early computing systems could require physical rewiring or cumbersome external configuration to change the calculation being performed. A major architectural advance was treating **program instructions themselves as information stored in memory**. Under the familiar stored-program model, memory can hold both instructions and data. The processor retrieves an instruction, interprets it, and carries out the operation.

This provides an extraordinary capability:

Instead of constructing new hardware for every calculation, we can load different programs into general-purpose hardware. That is the foundation of programmable computers.

#### Instruction Set Architecture (ISA)

A processor needs an agreed-upon language of machine instructions. This language is called an **Instruction Set Architecture**, or ISA.

Examples include:

- x86-64, common in desktop and server environments.
- AArch64 (64-bit ARM), common in phones, Apple Silicon computers, and increasingly servers.
- RISC-V, an open instruction set architecture.

An ISA defines programmer-visible machine behavior, such as instruction semantics, register conventions, and aspects of memory addressing.

For example, a processor might support instructions conceptually resembling:

```text
MOV R1, 10
MOV R2, 20
ADD R3, R1, R2
```

Here:

- `MOV` places values in registers.
- `ADD` adds two values.
- `R1`, `R2`, and `R3` represent registers.

This is illustrative assembly, not portable syntax for any particular processor. The CPU doesn't read the letters `MOV` or `ADD`. Assemblers translate symbolic assembly into machine-encoded instructions.

#### Why do we need compilers?

Humans can reason about:

```python
total = price * quantity
```

But hardware operates on machine instructions. A compiler translates a higher-level representation into lower-level instructions or another executable representation.

A typical compiled-language pipeline looks like this:

```text
source code ──▶ compiler ──▶ machine code ──▶ the CPU executes the instructions
```

Actual toolchains may involve preprocessing, assembly, linking, runtime initialization, and other stages. Python takes a somewhat different route (§1.4).

### 1.3 The fetch–decode–execute cycle

A CPU is a machine that repeatedly fetches, decodes, and executes instructions. Let's look at each part of that sentence.

#### The program counter

The **program counter (PC)** is architectural state identifying the instruction to execute next, or a closely related instruction address depending on the architecture.

Imagine memory contains these instructions:

| Address | Instruction      |
| ------- | ---------------- |
| 1000    | Load 10 into R1  |
| 1004    | Load 20 into R2  |
| 1008    | Add R1 and R2    |
| 1012    | Store result     |
| 1016    | Stop or continue |

If the PC contains `1000`, the processor begins from that location. After the first instruction, execution normally proceeds to the next instruction. However, control-flow instructions can change where execution continues.

For example, a conditional jump may say:

> If this value is zero, continue at address 2048 instead.

This is the foundation of branches, loops, function calls, and conditional execution.

A Python statement such as:

```python
if age >= 18:
    print("Adult")
```

ultimately depends on machine operations implementing comparisons and control flow, though in CPython several interpreter operations sit between the source statement and those machine instructions.

#### The execution cycle

This is a simplified logical model. Modern processors often overlap stages, execute instructions out of order, and use speculative execution.

The processor:

1. **Fetches** the instruction identified by the program counter (also called the *instruction pointer*).
2. **Decodes** the instruction to determine its meaning.
3. **Executes** the operation using the appropriate hardware units.
4. **Updates architectural state**, including registers and the next instruction address.

A crucial distinction: modern CPUs generally do not physically complete one entire instruction before beginning the next. They use pipelines and other techniques to increase throughput. The simplified cycle describes the logical programming model, not the full physical implementation.

#### Registers

Registers are extremely fast storage locations associated with CPU execution.

They hold values the processor is actively using, such as:

- Operands for arithmetic.
- Memory addresses.
- Loop counters.
- Intermediate results.
- Stack pointers.
- Instruction pointers.

Registers are limited in number compared with RAM. Why? They are implemented using expensive on-chip circuitry, and increasing their number affects chip area, power, and execution architecture.

This motivates an important idea:

**Fast storage is scarce; large storage is comparatively slow.**

That tradeoff will reappear in virtually every area of computer systems.

#### What happens during arithmetic?

Consider:

```python
result = 10 + 20
```

In a low-level machine representation, the computation might involve loading operands, performing addition in an arithmetic logic unit (ALU), and making the result available for later instructions. But this is not necessarily how CPython executes this particular source expression. CPython may recognize that `10 + 20` is a constant expression and fold it into `30` during compilation.

Furthermore, Python integers are objects, not necessarily raw register-sized machine integers.

This is a useful illustration of why we must distinguish:

1. The semantics of a programming language.
2. The implementation strategy of a runtime or compiler.
3. The machine instructions eventually executed.

A single source-level operation can expand into many hardware instructions—or be optimized away entirely.

### 1.4 How Python fits into the machine model

Python programs run as *bytecode*, interpreted by a program that is itself compiled. Here is how that works.

#### Source code is not directly executed by hardware

In standard CPython, source code is compiled into a lower-level representation called **bytecode**. Bytecode contains instructions designed for the Python virtual machine rather than for a physical CPU.

Conceptually:

```text
Python source code
   ↓  parse and compile
Python bytecode
   ↓  CPython's evaluation loop (itself native code)
native machine instructions
   ↓
physical CPU
```

The CPython interpreter is itself native code produced by a compiler, usually from C source. When Python bytecode is evaluated, the processor is executing machine instructions belonging to the interpreter and its supporting runtime.

#### Inspecting bytecode

Python provides the `dis` module:

```python
import dis

def add(a, b):
    return a + b

dis.dis(add)
```

You'll see version-dependent bytecode instructions representing operations such as loading values, performing a binary operation, and returning a result. The exact instruction names vary by Python version, so don't memorize a particular bytecode listing. What matters conceptually is that your Python function has been transformed into instructions for an intermediate execution machine.

#### Why choose an interpreter?

An interpreter offers several important advantages:

- It can support dynamic language behavior.
- It can execute code through a runtime with extensive object and type machinery.
- The same source language can work across hardware architectures with suitable runtime implementations.
- It can support introspection and dynamic features.

The tradeoff is that interpretation and dynamic dispatch can impose overhead compared with optimized native code. However, the statement "Python is interpreted" is incomplete. Python implementations differ. CPython uses bytecode and runtime specialization; other implementations may use JIT compilation or different execution strategies. Python can also call highly optimized native libraries.

For example, a NumPy operation may execute much of its computation in native code instead of performing an equivalent Python-level loop.

**Senior-level insight:** Performance depends on the actual execution path, not merely the language used to express the program.

### 1.5 Why isn't all memory equally fast?

Imagine designing a computer with unlimited storage that can be accessed as quickly as a CPU register. That would be wonderful. But engineering imposes physical constraints.

Storage technologies differ in:

- Latency: how long an individual access takes.
- Bandwidth: how much data can be transferred per unit of time.
- Capacity: how much data can be stored.
- Cost per byte.
- Power consumption.
- Persistence: whether data survives power loss.

There is no single technology that simultaneously maximizes every property. That is why computers use a hierarchy.

#### Memory hierarchy

```text
  faster, smaller, dearer per byte
      ▲   CPU registers      a few dozen slots
      │   L1 cache           tens of KB, per core
      │   L2 cache           hundreds of KB to a few MB, per core
      │   L3 cache           tens of MB, shared by many cores
      │   main memory (RAM)  gigabytes — lost at power-off
      ▼   SSD                hundreds of GB and more — survives power-off
  slower, larger, cheaper per byte
```

Network access is often included in practical performance comparisons, but it isn't simply another level of the processor's memory hierarchy. It introduces remote systems, protocols, queuing, and unpredictable latency.

#### Latency versus bandwidth

These two concepts must be kept separate.

**Latency** is the time before an operation completes or data begins arriving.

**Bandwidth** is the rate at which data can be transferred.

Imagine transporting goods between two cities. A motorcycle might deliver one package quickly, while a freight train transports thousands of packages per trip. The train may have greater total throughput even if an individual package takes longer to arrive. Similarly, memory systems can have relatively high access latency but high bandwidth when transferring large contiguous blocks.

This distinction is critical for database and networking performance.

#### Approximate latency orders of magnitude

These are educational ballparks, not guaranteed hardware specifications.

| Operation                            | Typical illustrative latency |
| ------------------------------------ | ---------------------------- |
| CPU register operation               | ~0.3–1 ns                   |
| L1 cache access                      | ~1 ns                       |
| L2 cache access                      | ~3–5 ns                     |
| L3 cache access                      | ~10–20 ns                   |
| Main memory access                   | ~60–120 ns                  |
| Fast NVMe SSD random read            | ~10–100 µs                  |
| Network request within a data center | ~0.1–1+ ms                  |
| Intercontinental network round trip  | ~100–250+ ms                |

Actual performance can vary substantially with hardware, workload, cache contention, access patterns, and network conditions. The important thing isn't memorizing an exact latency. It's recognizing the differences in orders of magnitude.

For example:

`100 ns = 0.1 µs`

`100 µs = 100,000 ns`

A 100 µs SSD access is roughly a thousand times longer than a 100 ns RAM access. That difference changes how algorithms should be designed.

### 1.6 Why CPU caches exist

The processor can execute instructions much faster than main memory can serve many individual accesses. Without a cache, the CPU would frequently wait for RAM. A **cache** keeps copies of selected data closer to the processor.

When the CPU needs data:

1. It first checks the nearest relevant cache.
2. If the data is present, that's a **cache hit**.
3. If not, that's a **cache miss**.
4. The memory subsystem retrieves the required cache line from a lower level.
5. The CPU can then use the data.

Caches are typically organized in fixed-size blocks called cache lines, often 64 bytes on common modern CPUs. A cache doesn't generally fetch only the one byte you requested. It fetches an entire line. Why is that useful? Because programs often access nearby memory locations.

#### Spatial locality

Spatial locality means that accessing one memory address makes nearby addresses more likely to be accessed soon.

Consider traversing an array:

```python
numbers = [1, 2, 3, 4, 5]
total = 0
for number in numbers:
    total += number
```

At the language level, the loop accesses consecutive list elements. In CPython, a list stores a contiguous array of pointers to Python objects, not necessarily the integer object payloads themselves. The pointer array benefits from spatial locality, although dereferencing the objects introduces further memory accesses. For an even more direct illustration, imagine a native array of 64-bit integers.

A 64-byte cache line can hold eight such integers. When the CPU accesses the first one, the surrounding seven may already be fetched.

#### Temporal locality

Temporal locality means that recently accessed data is likely to be accessed again.

For example:

```python
total = 0
for _ in range(1000):
    total += 1
```

The active variables and instruction working set are repeatedly used. Frequently accessed data can remain in registers or caches, subject to the implementation and runtime.

#### Why contiguous arrays often outperform linked lists

Consider two data structures containing one million values. An array conceptually stores elements adjacent to one another. A linked list stores nodes connected by pointers. Individual nodes may be scattered across memory.

When traversing:

- An array provides predictable access patterns and often efficient cache utilization.
- A linked list may require following pointers to distant locations, triggering more cache misses.

Both may have O(n) traversal complexity. Yet their real performance can differ dramatically.

This introduces one of the most important lessons for senior engineers:

**Big-O complexity describes asymptotic growth, but actual performance also depends on constants, memory layout, cache behavior, and I/O.**

Two algorithms with identical asymptotic complexity need not have similar execution times.

#### When does this matter in practice?

Think about:

- Why columnar databases are efficient for certain analytical operations.
- Why database indexes use page-conscious tree structures.
- Why efficient serialization avoids unnecessary object allocation.
- Why vectorized numerical code can outperform Python loops.
- Why pointer-heavy data structures can be unexpectedly slow.

These are all consequences, at least in part, of how modern machines move data.

### 1.7 The section in one minute

> 📌 This is the compressed version — the form you will use in an interview. Every phrase in it was explained above; if one doesn't unpack for you, go back to it.

A computer is, at bottom, a loop. The **CPU** repeatedly: fetches the instruction at the address in its *program counter*, decodes it, executes it (add two registers, load a value from memory, jump to another address), and moves to the next. That's it — everything else is layers on this **fetch-decode-execute cycle**.

- **Registers** are the CPU's private, fastest storage — a few dozen slots, accessed in under a nanosecond. Arithmetic works on registers (some instruction sets also accept a memory operand).
- **RAM (main memory)** is a huge array of bytes, each with an address. Access costs ~100 ns — *hundreds of times* slower than a register.
- Because of that gap, CPUs interpose **caches** (L1/L2/L3, progressively larger and slower) that transparently keep recently-used memory close. The complete **memory hierarchy** — registers → caches → RAM → SSD → disk → network — is *the* recurring performance fact of this entire program: each level roughly 10–1000× slower than the one above. When Week 1 says "an index saves disk reads" or Week 7's estimation card says "RAM is 1000× faster than SSD," this hierarchy is what they're invoking.

A compiled program is machine instructions executed directly by this loop. Python is different — its instructions are **bytecode** executed by an *interpreter*, which is itself a compiled program running this loop (Foundations 7 covers that in full).

**Why you should care as a Python engineer:** cache locality explains why scanning a contiguous array beats chasing pointers (Week 6: arrays vs linked lists), why databases organize data in pages (Foundations 4), and why "just add a network call" costs six orders of magnitude more than a function call.

---

## 2. The operating system: a resource manager and a referee

### 2.1 Why do operating systems exist?

Imagine a computer without an operating system. You write a program. It runs directly on the hardware. That can work, and embedded systems sometimes operate in environments with no conventional OS.

But now imagine you want to run:

- A web browser.
- A database.
- Your Python backend.
- A code editor.
- A music player.

All at the same time. Several immediate problems arise.

**Problem 1: CPU sharing.** Who determines when each program gets CPU time?

**Problem 2: Memory sharing.** What prevents your backend from accidentally modifying your database's memory?

**Problem 3: Device access.** What happens if two programs attempt to use the same storage or network device?

**Problem 4: Failures.** If one application crashes, should every other application crash too?

**Problem 5: Security.** Should a normal application be able to read arbitrary files belonging to another user?

An operating system provides the machinery and policies to manage these concerns.

#### The OS as an abstraction provider

Instead of exposing raw hardware details to every program, an OS provides abstractions.

| Hardware/resource   | OS abstraction              |
| ------------------- | --------------------------- |
| CPU execution       | Threads and scheduling      |
| Physical memory     | Virtual address spaces      |
| Persistent storage  | Files and directories       |
| Network interface   | Sockets                     |
| Devices             | Device drivers and handles  |
| Program execution   | Processes                   |
| Access to resources | Permissions and credentials |

The central idea is that programs interact with controlled abstractions instead of independently managing the physical machine.

### 2.2 Kernel space versus user space

Modern general-purpose operating systems distinguish between execution with different privilege levels.

Two particularly important environments are:

**User mode:** ordinary application code executes with restricted privileges.

**Kernel mode:** privileged operating-system code can perform operations that ordinary applications cannot.

This is enforced by the CPU's protection mechanisms. Why is this necessary? Suppose any Python program could directly modify the hardware's memory-management configuration. It could potentially remap memory belonging to another process, read confidential information, or destroy the operating system's own state. The system needs hardware-supported boundaries.

#### Privileged operations

Some operations require kernel mediation, such as:

- Creating a new process.
- Managing certain page tables.
- Accessing protected device registers.
- Managing filesystem resources.
- Configuring networking resources.
- Changing scheduling or security settings.

The precise privilege requirements vary by OS and architecture. Ordinary user applications still execute their own machine instructions directly on CPU cores. They don't ask the kernel to perform each arithmetic operation. This distinction is essential. The kernel provides controlled access to services and manages resources; it is not an interpreter for all application code.

### 2.3 System calls: crossing into the kernel

A **system call**, or syscall, is a controlled mechanism through which a program requests a service from the operating-system kernel.

For example:

```python
with open("hello.txt", "w") as file:
    file.write("Hello world")
```

At the Python level, this is straightforward. At the OS level, several different operations may occur. Python's runtime may request that the OS open a file, obtain a file descriptor, buffer the written bytes, and eventually send those bytes to the kernel. The precise number and timing of syscalls depend on Python's buffering and the file mode.

A simplified path is:

```text
Python file.write()
   ↓  Python I/O layer (buffers in your process)
system call: write()
   ↓  kernel checks the descriptor and permissions
filesystem + page cache ──▶ result returned to the program
   ↓  later writeback, or an explicit sync
storage device
```

Notice the critical distinction:

The syscall may return before the data reaches persistent storage. We'll return to that in §6.

#### What happens when entering the kernel?

On a typical architecture, a system-call instruction causes a controlled transition into privileged execution.

Conceptually:

1. User code prepares the syscall arguments.
2. It executes the appropriate trap/syscall instruction.
3. The processor transfers control to a kernel entry point with the required privilege transition.
4. The kernel validates the request.
5. The kernel performs the operation or arranges for its completion.
6. Control eventually returns to user mode, possibly after the thread has blocked and later resumed.

System calls are not necessarily expensive compared with the operation they request. A simple syscall can have relatively low overhead, while a syscall waiting on disk, network, or another resource can take far longer. This is why assigning a single latency to all syscalls is misleading.

#### Why batching can improve performance

Imagine writing a million small pieces of data:

```python
for item in items:
    file.write(encode(item))
```

If each write causes a separate kernel transition, you pay repeated syscall overhead. A buffered writer can instead combine many small operations into larger writes.

The general principle is:

`total time ≈ N × fixed overhead + data-transfer time`

Reducing N can improve performance when fixed overhead is significant.

This generalizes beyond files:

- Batch database inserts instead of making one request per row.
- Reuse network connections instead of repeatedly establishing new ones.
- Batch messages when the workload and latency requirements allow it.
- Avoid unnecessary cross-process communication.

However, larger batches also introduce tradeoffs: buffering delay, memory consumption, failure recovery, and maximum request size. Batching is an optimization strategy, not a rule that bigger batches are always better.

### 2.4 Interrupts: How does the kernel regain control?

Imagine a program running an infinite loop:

```text
while True:
    pass
```

If the CPU simply followed application instructions forever, how could the operating system run anything else? This is where hardware interrupts and preemption become important. An **interrupt** is an event that causes the CPU to divert execution to an appropriate handler. Examples include timer events, device notifications, and inter-processor interrupts.

A timer interrupt can allow the kernel to regain control and make scheduling decisions. The OS can then suspend the currently executing thread and allow another runnable thread to execute. This is **preemptive scheduling**.

#### Interrupts versus exceptions versus system calls

These terms are often mixed together, but they represent different concepts.

| Mechanism           | Typical trigger                             | Example     |
| ------------------- | ------------------------------------------- | ----------- |
| Hardware interrupt  | External/asynchronous event                 | Timer event |
| Processor exception | Event caused while executing an instruction | Page fault  |
| System call         | Deliberate request from a program           | `read()`    |

Their handling mechanisms may share underlying architectural facilities, but their meanings are different. A page fault, for example, is not necessarily an error. It can be a normal part of virtual-memory operation. We'll see why in §4.

### 2.5 The section in one minute

> 📌 This is the compressed version — the form you will use in an interview. Every phrase in it was explained above; if one doesn't unpack for you, go back to it.

The **kernel** is a privileged, always-resident program with three jobs: multiplex the hardware among many programs, provide clean abstractions over messy devices, and enforce isolation so programs can't corrupt each other.

User programs can't touch hardware directly. When your Python code opens a file or sends a network packet, it performs a **system call**: a controlled jump into the kernel, which does the privileged work and returns. A syscall involves a privilege-mode switch: a simple one costs somewhere between ~0.1 and 1 µs — far more than a native function call — and one that has to wait for a disk or the network costs whatever the wait costs. This is why *batching* I/O (buffered reads, connection reuse) is a universal optimization.

The kernel regains control of the CPU through **interrupts** — hardware signals ("timer fired," "disk finished," "packet arrived") that suspend whatever is running and execute a kernel handler. The timer interrupt is what makes **preemptive scheduling** possible: no program can hog the CPU, because the clock always brings the kernel back.

---

## 3. Processes: programs in execution

### 3.1 A program is not the same as a process

This distinction seems simple, but it has profound implications. A **program** is a representation of instructions and associated data. It might exist as an executable file on disk. A **process** is a running instance with execution state and operating-system-managed resources.

Think of a Python script:

```python
# server.py
print("Starting server")
```

The file `server.py` is not itself a process.

If you run:

```bash
python server.py
```

the operating system creates or uses a process in which a Python interpreter executes the script. If you run the command twice, you can have two independent processes executing the same script. They are based on the same source code, but they have distinct runtime state. For example, each can have different variable values, allocations, open sockets, or exit status.

#### A process is a resource and protection context

A useful conceptual model is:

`process = address space + resources + credentials + threads`

The process is a container for resources and a boundary for certain kinds of isolation. Its threads are the actual streams of execution. This distinction becomes particularly important when studying concurrency.

### 3.2 What resources belong to a process?

A typical process includes:

**A virtual address space.** The memory addresses visible to the program, with mappings and permissions managed by the OS.

**A collection of threads.** Each thread has its own execution state.

**Open file descriptors.** References to files, sockets, pipes, and other kernel-managed resources.

**Identity and security context.** For example, a process ID and credentials used when checking permissions.

**Process state.** Information the kernel uses to track lifecycle, relationships, and resources.

Some resources and attributes can be shared with other processes, so this is a conceptual model rather than an assertion that every resource is always exclusive.

### 3.3 File descriptors: Why sockets and files look similar

In Unix-like systems, a **file descriptor (FD)** is a nonnegative integer used as a handle for an open resource.

For example:

```python
import os

with open("example.txt", "w") as f:
    f.write("hello descriptors")

fd = os.open("example.txt", os.O_RDONLY)   # a small integer, e.g. 3
try:
    data = os.read(fd, 100)
finally:
    os.close(fd)
print(fd, data)
```

Here, `fd` identifies an entry in the process's file-descriptor table. The integer doesn't itself contain the file contents. It provides a handle that the kernel can resolve to the corresponding open resource. The phrase *everything is a file* captures an important Unix design philosophy: many resources expose common I/O interfaces.

But not every resource is literally an ordinary file, and not every operation is supported by every descriptor.

#### Why does this matter for backend systems?

Consider a Django or FastAPI application.

It may need descriptors for:

- Listening TCP sockets.
- Accepted client connections.
- Database connections.
- Log files.
- Pipes used for communication.

What if your code repeatedly opens sockets without closing them? Eventually, the process may exhaust its available descriptors. New connections or file operations can fail. This is a **resource leak**, even when Python's heap memory isn't leaking. The general lesson is that resource management includes far more than garbage collection.

### 3.4 Why processes are isolated

Suppose two independent programs are running:

```text
Process A: Banking application
Process B: Music application
```

Without isolation, a defective pointer in the music application could overwrite the banking application's memory. That would be disastrous. Operating systems use virtual memory and hardware protection to prevent ordinary processes from directly accessing arbitrary memory belonging to another process. Each process has its own virtual address space and associated mappings.

This doesn't mean two processes can never share physical memory. They can, and often do, using explicit shared-memory mechanisms or shared mappings. The key is that sharing happens through controlled mechanisms rather than unrestricted access. Isolation provides fault containment and security, although it is not an absolute defense against every type of vulnerability or side channel.

### 3.5 Inter-process communication (IPC)

If processes are isolated, how do they communicate? Through IPC mechanisms.

| Mechanism          | General behavior                             | Typical usage                  |
| ------------------ | -------------------------------------------- | ------------------------------ |
| Pipe               | Byte stream between endpoints                | Parent/child communication     |
| Unix-domain socket | Local communication                          | Local services                 |
| TCP socket         | Network byte stream                          | HTTP services, databases       |
| Datagram socket    | Message-oriented communication               | UDP protocols                  |
| Shared memory      | Mapped data accessible to multiple processes | High-throughput local sharing  |
| Signal             | Asynchronous process notification            | Termination, lifecycle control |

Each approach has a different balance of complexity, overhead, locality, and synchronization requirements.

#### Serialization and communication

If two processes have separate address spaces, a Python object in one process cannot simply be accessed by using its local pointer in the other. The receiving process generally needs a representation of the object that makes sense in its own environment. That may involve serialization.

For example:

```python
import multiprocessing as mp

def worker(queue):
    queue.put({"result": 42})

if __name__ == "__main__":
    context = mp.get_context("spawn")
    queue = context.Queue()
    process = context.Process(target=worker, args=(queue,))
    process.start()
    print(queue.get())
    process.join()
```

The queue provides a process-safe communication interface, and Python objects sent through it are serialized. This costs time and may require copying data. It's one reason process-based parallelism can have significant overhead when tasks are small. Shared memory can avoid some copying, but it reintroduces synchronization problems. There is no free solution.

### 3.6 How new processes are created: fork, exec, and wait

On Unix-like systems, three classical operations form an important process-lifecycle model.

#### `fork()`: Create a child process

`fork()` creates a child process derived from the calling process. Immediately after the fork, both parent and child continue execution from the point following the call, subject to differences such as the return value. They have distinct process identities. A naive implementation might copy every byte of the parent's memory. But that could be expensive. Modern systems commonly use **copy-on-write**.

#### Copy-on-write (COW)

Instead of physically copying every memory page immediately:

1. The child initially shares many of the parent's physical pages.
2. The mappings are arranged so writes can be detected.
3. When either process modifies a shared COW page, the kernel can allocate a private copy.
4. The writing process continues using its independent page.

```text
right after fork                     after the child writes to the page

parent ──┐                           parent ──▶ page (original)
         ├──▶ one shared page
child  ──┘    (marked read-only)     child  ──▶ page (its own copy)
```

This can dramatically reduce the immediate cost of process creation. However, copying page tables and other process state still has costs, and memory sharing can decline as either process writes to pages.

#### `exec()`: Replace the running program

The `exec` family of operations replaces the current process's program image with a different executable. The process doesn't necessarily receive a new PID. It becomes a process executing the new program. This is different from `fork`, which creates an additional process.

A common sequence is:

```text
Parent process
      |
    fork()
      |
      +-------- Child process
                    |
                  exec()
                    |
               New program
```

A shell launching an external command commonly uses process-creation and execution mechanisms related to this model.

#### `wait()`: Collect the child's termination status

When a child process exits, its parent can collect its termination information. Until the status is collected, a terminated child can remain represented by a small amount of kernel bookkeeping. This is called a **zombie process**. A zombie is not a running program consuming CPU. It's a terminated process whose exit status hasn't yet been reaped.

A process whose parent has exited is an **orphan**, and on Unix-like systems it is reparented to an appropriate process, such as init or a designated subreaper. These are important when writing supervisors, worker managers, and container entrypoints.

### 3.7 Python multiprocessing and the danger of fork

There is a subtle failure mode in forking a multithreaded process. Imagine the parent has two threads:

```text
Thread A: holds a mutex
Thread B: calls fork()
```

After a conventional fork, the child inherits a snapshot of the address space, including the mutex state. But only the calling thread survives into the child. The thread that previously held the mutex doesn't exist there. If the child later attempts to acquire that lock, it can deadlock. This is one reason spawning or forkserver-based process creation can be safer.

#### The three Python start methods

| Method       | Description                              | Primary tradeoff                                  |
| ------------ | ---------------------------------------- | ------------------------------------------------- |
| `fork`       | Forks the current process                | Fast inheritance, potentially unsafe with threads |
| `spawn`      | Starts a fresh interpreter process       | Cleaner initialization, higher startup overhead   |
| `forkserver` | Uses a server process to create children | Can avoid many multithreaded-fork hazards         |

**Which one is the default?** Since Python 3.14 it is `forkserver` on Linux (it was `fork` before). macOS and Windows use `spawn`. 

The underlying lesson matters more than memorizing the default:

**Process creation is influenced by operating-system behavior, runtime state, and compatibility requirements.**

For production Python systems, understand the chosen start method instead of assuming all processes are created identically.

### 3.8 Signals and graceful shutdown

Signals provide a mechanism for notifying processes about events.

Two important examples are:

**SIGTERM:** A termination request that can be caught or handled, allowing a process to perform cleanup.

**SIGKILL:** A forced termination signal that cannot be caught, blocked, or ignored.

Consider a web server with active requests and database connections.

A graceful shutdown should ideally:

1. Stop accepting new work.
2. Allow in-progress work to finish within a deadline.
3. Close connections and release resources.
4. Flush necessary buffers.
5. Exit.

If the process ignores SIGTERM, its supervisor may eventually force termination using SIGKILL.

**In a container** all of this still applies, with one trap: the first process in the container is PID 1, and if that is a shell (`CMD python server.py` in shell form) the shell receives the SIGTERM and may never pass it on to Python. Use the exec form, `CMD ["python", "server.py"]`. The full story — PID 1's special duties, `tini`, draining connections — is in `week3_infra/01_docker.md` §3.

### 3.9 The section in one minute

> 📌 This is the compressed version — the form you will use in an interview. Every phrase in it was explained above; if one doesn't unpack for you, go back to it.

A **process** is a program in execution plus everything the OS grants it:

1. **A private virtual address space** (its memory — see §4).
2. **One or more threads** (its execution — see §5).
3. **A table of file descriptors** — small integers indexing the process's open I/O resources. In Unix, files, pipes, sockets, and devices all present the same interface: `open`/`read`/`write`/`close` on a descriptor. This uniformity ("everything is a file") is why a web server and a file copier share the same syscalls, and why *leaking* descriptors (forgetting to close sockets) eventually kills a process — the per-process limit runs out. Week 3's `CLOSE_WAIT` diagnosis and the tooling track's socket states are this concept in production.
4. **Identity and credentials** (PID, user, permissions).

Processes are **isolated**: one process cannot read another's memory. They cooperate only through explicit **inter-process communication (IPC)**: pipes (a byte stream between related processes), **sockets** (byte streams or datagrams, possibly across machines — Foundations 3), shared memory segments (fast, but you're back to manual synchronization), and **signals** — asynchronous notifications like SIGTERM (polite termination request, catchable — your program can clean up) and SIGKILL (immediate, uncatchable). Week 3's Docker material depends on this distinction: if your container's entrypoint is a shell rather than your process, PID 1 is the shell, the SIGTERM from `docker stop` never reaches Python, and every shutdown is a 10-second timeout followed by SIGKILL.

**Process lifecycle in Unix:** `fork()` clones the calling process (child gets a copy-on-write copy of the parent's memory); `exec()` replaces the current process image with a new program; `wait()` collects a dead child's exit status. A child whose parent hasn't waited is a *zombie* (just an exit-status record); a child whose parent died is adopted by init. Python's `multiprocessing` start methods (Week 2) are exactly this machinery: `fork` clones (fast, but cloning a *threaded* process copies locks whose owning threads don't exist in the child — the deadlock that made Python 3.14 change the Linux default), `spawn` does fork+exec of a fresh interpreter (safe, slower, requires picklable arguments).

---

## 4. Virtual memory: the illusion of a private address space

### 4.1 The fundamental problem: What does a memory address mean?

Consider:

```python
x = 100
```

Somewhere, the runtime needs memory to represent the Python integer object and a reference to it. But where is that memory? Suppose your computer has 16 GB of physical RAM. Does Python choose a physical location somewhere within those 16 GB? Not directly, in an ordinary modern user-space process. Instead, it operates using **virtual memory addresses**. To understand why, consider the alternative.

#### A computer without virtual memory

Imagine every program directly used physical addresses. Program A expects its data at a particular location. Program B also expects to use that location. Now you have a conflict. If you want both programs running, you must coordinate their memory usage manually. Programs might need to be relocated depending on what is already in memory. And a programming error could overwrite another program's state.

The OS needs a mechanism for separating programs' views of memory from the physical hardware. Virtual memory provides that mechanism.

### 4.2 Virtual versus physical addresses

A **virtual address** is the address used by a program. A **physical address** identifies a location in the machine's physical memory system. The CPU's **Memory Management Unit (MMU)** participates in translating virtual addresses into physical addresses, using translation structures configured by the operating system.

A simplified relationship is:

`virtual address ──(MMU + page tables)──▶ physical address`

For example, two processes can both use virtual address `0x1000`, while those addresses map to different physical memory. Two identical virtual addresses can map to different physical frames. This creates a powerful illusion: each process can operate as though it has its own independent memory space.

A common shortcut says each process sees "contiguous memory from address zero upward". More accurately, the process sees a large virtual address space with potentially many mapped and unmapped regions; not every address is valid or contiguous with allocated memory.

### 4.3 Pages: Why memory is managed in blocks

Operating systems typically divide virtual memory into fixed-size blocks called **pages**. Physical RAM is divided into corresponding **page frames**. A common page size is 4 KiB, though other sizes are widely supported. Why use pages? Because managing a mapping for every individual byte would require enormous translation metadata and excessive overhead. Instead, translation works on blocks.

For a 4 KiB page:

`4096 = 2¹²`

The lower 12 bits of an address indicate the offset within the page.

Conceptually:

`virtual address = [ virtual page number | page offset (12 bits) ]`

The page table maps the virtual page number to a physical frame. The page offset stays the same.

#### Example translation

Suppose a virtual address is:

`VA = 0x12345`

For a 4 KiB page:

`virtual page number = VA // 4096 = 0x12`

`offset = VA % 4096 = 0x345`

The MMU finds the corresponding physical page frame and combines it with the offset. The result is the physical address used by the memory system. Real translation may involve multiple levels of page tables and additional architectural details, but the central relationship remains the same.

### 4.4 Page tables and the Translation Lookaside Buffer

Page tables introduce another problem. To translate a virtual address, the CPU might have to read page-table entries from memory. But accessing memory already takes time. If every memory access required several additional memory accesses, performance would suffer. So CPUs use another cache: the **Translation Lookaside Buffer (TLB)**. The TLB caches recent address translations.

The common case becomes:

1. CPU generates a virtual address.
2. TLB lookup finds the translation.
3. CPU accesses the corresponding memory location.

On a TLB miss, hardware and/or OS mechanisms perform additional translation work.

The distinction is important:

- CPU data caches store copies of data or instructions.
- The TLB caches address translations.

Both help reduce the cost of memory access, but they solve different problems.

### 4.5 Page faults: Not necessarily errors

The term *page fault* sounds like something has gone wrong. Sometimes it has. But page faults are also normal mechanisms for memory management. A page fault occurs when a memory access cannot be completed using the current translation and permissions without additional handling.

Examples include:

- Accessing a virtual page that hasn't yet been backed by physical memory.
- Accessing a page that has been swapped out.
- Writing to a copy-on-write page.
- Attempting an invalid memory access.

The CPU raises an exception, and the kernel determines what should happen.

#### Minor versus major faults

A **minor page fault** can typically be resolved without reading data from disk. For example, the kernel may map a zero-filled physical page for newly accessed anonymous memory. A **major page fault** requires disk I/O to retrieve the needed page. These can have very different performance costs.

#### Invalid accesses

If the process accesses an address that has no valid mapping or violates access permissions, the OS may send a signal such as SIGSEGV on Linux. This is one reason a C pointer error can crash a program. In Python, ordinary managed objects protect you from many raw pointer mistakes, but native extensions and underlying runtime code can still encounter memory-safety problems.

### 4.6 Memory allocation and lazy physical allocation

Consider:

```python
data = bytearray(100_000_000)
```

The program requests a large byte array. But memory allocation is not necessarily equivalent to immediately claiming a unique physical RAM page for every byte. Operating systems and memory allocators employ strategies such as lazy allocation, zero-page sharing, memory mapping, and deferred commitment. The exact physical-memory consequences depend on the allocator, OS, and whether the memory is touched.

The conceptual distinction is:

**Reserving or allocating a virtual address range is not always the same as physically populating every page with independent RAM.**

This is a major reason memory usage metrics can be confusing.

### 4.7 Stack versus heap

A process's memory has two regions you will hear about constantly: the stack and the heap. Here is why both exist.

#### Why do functions need execution state?

Consider:

```python
def multiply(a, b):
    result = a * b
    return result

def calculate():
    x = multiply(10, 20)
    return x + 5
```

When `calculate()` calls `multiply()`, the runtime needs to remember:

- Where execution should return.
- The arguments.
- The local state associated with the function call.
- Relevant interpreter or machine execution metadata.

Programming-language runtimes represent this using **call frames** or equivalent structures. Native execution commonly uses a thread stack to organize call-related state. Python has its own interpreter frame machinery as well, so the mapping between a Python call and the native C stack depends on the CPython version and execution path.

#### The stack

A thread normally has its own stack. A stack is useful because nested function calls naturally form a last-in, first-out structure.

For example:

```text
main()
  └── calculate()
        └── multiply()
```

`multiply()` returns first, then `calculate()`, then `main()`. Each return unwinds the relevant call state.

#### The heap

The heap supports dynamically allocated memory whose lifetime is not necessarily tied to a single function call.

Consider:

```python
def create_customer():
    customer = {"name": "Ana"}
    return customer

result = create_customer()
```

The dictionary must remain usable after `create_customer()` returns. In CPython, the dictionary is a heap-allocated Python object. Its continued existence depends on object ownership and reachability, not the lifetime of the local variable name `customer`. This is one major reason heap allocation exists.

#### The important distinction

| Stack                                      | Heap                                                |
| ------------------------------------------ | --------------------------------------------------- |
| Associated with execution/call state       | Dynamic object allocation                           |
| Generally per thread                       | Normally accessible across threads in a process     |
| Often follows stack-like lifetime patterns | Objects can have arbitrary lifetimes                |
| Limited stack capacity                     | Limited by allocation policies and available memory |
| Native stack overflow can crash a process  | Excess allocation can fail or cause memory pressure |

Beware of a common oversimplification: saying all function-local variables live on the stack is inaccurate for Python. Local names reference objects, and Python's interpreter manages frames and object storage through its own mechanisms.

### 4.8 What happens when memory runs out?

Imagine a server with 16 GB of RAM. Your application allocates increasingly large data structures. Eventually, the active working set may exceed available physical memory. The OS must respond. Possible strategies include reclaiming cached pages, evicting memory pages, using swap, refusing allocations, or terminating processes under severe pressure. The exact behavior depends on the operating system and configuration.

#### Swapping

**Swapping** allows memory contents to be moved to backing storage when necessary.

If a process later accesses a swapped-out page, it may need to be read back from storage. That can be dramatically slower than accessing RAM.

#### Thrashing

Thrashing occurs when excessive memory-management work, particularly repeated paging, prevents useful computation from progressing efficiently.

Imagine:

1. The application needs page A.
2. Page B is evicted to make room.
3. The application immediately needs B.
4. Page A is evicted.
5. The cycle continues.

Instead of executing useful application logic, the machine spends much of its time moving memory pages.

This illustrates a general systems principle:

**A system can have plenty of theoretical computational capacity yet perform terribly because another resource becomes the bottleneck.**

### 4.9 Measuring memory usage: RSS versus virtual size

Two commonly encountered metrics are:

**Virtual size (VSZ/VMS):** the amount of virtual address space mapped or reserved by a process, according to the metric's accounting rules.

**Resident Set Size (RSS):** the amount of memory currently resident in physical RAM and attributed to the process under RSS accounting.

RSS is useful, but shared pages can complicate interpretation. Other metrics, such as proportional set size (PSS), can provide more meaningful accounting for shared memory on supported systems.

#### Memory leaks in Python

In C, a classical memory leak occurs when allocated memory is no longer reachable by the program but hasn't been freed. Python's memory-management mechanisms eliminate many such problems for ordinary objects. But Python applications can still retain unwanted objects indefinitely.

For example:

```python
cache = []

def handle_request(payload):
    cache.append(payload)      # nothing ever removes it
```

If every request appends data and nothing removes it, the collection grows without bound. The objects remain reachable, so the garbage collector cannot reclaim them. This is unbounded retention. From an operational perspective, the process may exhibit the same symptom as a memory leak: increasing memory consumption. Other causes of increasing RSS include allocator behavior, fragmentation, and native-library allocations.

That's why monitoring RSS alone isn't enough to identify the cause. Tools such as `tracemalloc` help investigate Python-managed allocations, but they don't account for every native allocation.

### 4.10 The section in one minute

> 📌 This is the compressed version — the form you will use in an interview. Every phrase in it was explained above; if one doesn't unpack for you, go back to it.

Every process works in its own large, private range of addresses, as if it had the memory to itself. This is **virtual memory**, maintained jointly by the OS and the CPU's MMU: virtual addresses are translated to physical ones through **page tables**, in units of **pages** (typically 4 KiB).

What this buys:

- **Isolation.** Your pointer arithmetic bugs can't touch another process — translation simply has no mapping there. Touching an unmapped address raises a hardware fault the OS turns into SIGSEGV.
- **Overcommitment and laziness.** Allocation reserves address space; physical pages materialize on first touch (a **page fault** the OS resolves by allocating a page). Copy-on-write `fork` marks pages shared-read-only and copies only on modification.
- **Swapping.** Under memory pressure the OS evicts pages to disk. When a program's *working set* exceeds RAM, it page-faults continuously — **thrashing** — and throughput collapses. Week 3's "server is slow" drill checks swap activity early for exactly this reason.

**Layout of a process's memory:** the *stack* (per thread — function call frames, grows and shrinks with calls; overflow = the recursion limit's hardware cousin) and the *heap* (dynamically allocated objects — everything `malloc`'d, and in CPython, every Python object). When Week 2 discusses reference counting and the garbage collector, all of that happens *within* the heap of the interpreter's process; when it discusses why `RecursionError` exists, that's Python protecting the stack.

**Measurement vocabulary you'll meet in production:** RSS (resident set size — physical pages actually in RAM) vs virtual size (address space reserved). Memory "leaks" in Python are usually not leaks in the C sense but unbounded object retention — Week 2's tracemalloc workflow — yet the observable symptom is the same: RSS climbing.

---

## 5. Threads: multiple execution streams, one memory

### 5.1 Why do we need threads?

Imagine a backend application handling an HTTP request.

It needs to:

1. Validate input.
2. Query a database.
3. Perform some business logic.
4. Return a response.

During a database query, the application may spend much of its time waiting for the database server. What should the CPU do during that wait? If the application has only one execution stream and performs blocking operations synchronously, that stream cannot continue useful work until the operation completes. One solution is to create multiple execution streams.

That is the motivation behind threads and, more broadly, concurrency.

### 5.2 A thread is a unit of execution

A **thread** is an execution stream within a process.

It has its own execution context, including:

- Instruction pointer/program counter.
- Registers and execution state.
- Stack.
- Scheduling state.

Threads in the same process normally share:

- Virtual address space.
- Heap allocations.
- Global program state.
- Many operating-system resources, including the file-descriptor table.

The central relationship is:

**Threads have independent execution state but share important process resources.**

One process can contain many threads. The OS scheduler can schedule runnable threads onto CPU cores, subject to the platform and runtime's scheduling rules.

### 5.3 Concurrency versus parallelism

These are not synonyms.

**Concurrency** means multiple tasks make progress during overlapping periods of time.

**Parallelism** means multiple tasks literally execute at the same instant.

Consider two tasks:

```text
Task A: Process request
Task B: Process another request
```

On one CPU core, the system may alternate between them. That is concurrency without simultaneous CPU execution. With two available cores, they may execute at the same time. That is parallelism.

```text
concurrent, one core        core 1:  A A B B A B A B      (one at a time, taking turns)

parallel, two cores         core 1:  A A A A A A A A
                            core 2:  B B B B B B B B      (at the same instant)
```

#### Why concurrency is valuable even without parallelism

Imagine two requests, each spending 90% of its time waiting on external I/O. If the application can switch to another request while one is waiting, it can support significantly more work without needing one CPU core per request. Concurrency enables the system to overlap waiting periods with useful execution. Parallelism, by contrast, is especially useful for workloads that have substantial independent CPU computation.

This distinction leads to two important workload categories.

##### CPU-bound work

A CPU-bound task spends most of its time performing computation.

Examples:

- Image processing.
- Numerical simulations.
- Compression.
- Computationally intensive transformations.
- Certain cryptographic workloads.

More CPU execution capacity may improve performance if the workload can be parallelized.

##### I/O-bound work

An I/O-bound task spends substantial time waiting for external operations.

Examples:

- Network requests.
- Database queries.
- File reads.
- Remote API calls.
- Many web-server operations.

Concurrency can increase throughput by overlapping waiting with work. However, faster concurrency mechanisms won't eliminate latency introduced by slow external services.

### 5.4 Why shared memory is convenient

Suppose two threads share a list:

```python
results = []

def worker():
    results.append(42)
```

Since they share a process address space, both threads can access the same Python list. They don't need to serialize it and send the bytes through a pipe merely to share access. That's convenient. But this convenience comes with a problem. What happens if both threads modify the same data at once?

### 5.5 Race conditions

A **race condition** occurs when the program's outcome depends on the timing or ordering of concurrent events in a way that violates its intended behavior.

Consider an abstract shared counter:

```python
counter = 5

def increment():
    global counter
    counter += 1
```

The expression appears to describe a single operation.

Conceptually, however, a read-modify-write sequence may be needed:

```text
Read counter
Add 1
Write counter
```

Suppose two execution streams perform the sequence without appropriate synchronization.

| Step | Thread A   | Thread B   | Shared value |
| ---- | ---------- | ---------- | ------------ |
| 1    | Reads 5    | —          | 5            |
| 2    | —          | Reads 5    | 5            |
| 3    | Computes 6 | —          | 5            |
| 4    | —          | Computes 6 | 5            |
| 5    | Writes 6   | —          | 6            |
| 6    | —          | Writes 6   | 6            |

Both threads attempted to increment the value once.

The expected final result is:

`5 + 1 + 1 = 7`

But the actual final result is:

`6`

One update was lost. This is called a **lost update**. The schedule above illustrates the logical hazard. Whether a particular Python expression exhibits this exact interleaving depends on the interpreter, runtime version, operation, and synchronization behavior. It should not be used as proof that every CPython implementation loses updates on that exact line.

#### Why is this such an important concept?

Because the same failure appears across many layers of software.

At the thread level:

```text
Thread A reads value 5
Thread B reads value 5
Both write 6
```

At the database level:

```text
Transaction A reads stock 5
Transaction B reads stock 5
Both write stock 4
```

At the distributed-system level:

```text
Service A reads a remote state
Service B reads the same state
Both attempt conflicting updates
```

The precise consistency guarantees differ between these environments, but the underlying question remains:

**How do we coordinate changes to state when multiple actors can act concurrently?**

That is a recurring theme throughout software engineering.

### 5.6 Atomicity

An operation is **atomic** with respect to some observers or concurrency model when it takes effect as an indivisible unit. The important phrase is *with respect to*. Atomicity always has a scope and a definition. For example, a CPU may offer atomic read-modify-write instructions for specific memory locations. A database may provide atomic SQL statement execution or transactions with additional guarantees.

But just because a Python statement appears on one line doesn't make it a universally atomic operation.

#### Using a mutex

A **mutex**, or mutual-exclusion lock, protects a critical section so only one participant holding that mutex can execute it at a time.

```python
import threading

counter = 0
lock = threading.Lock()

def increment():
    global counter
    with lock:
        counter += 1
```

If all relevant accesses consistently obey this locking discipline, concurrent threads can safely coordinate updates to the shared counter. The lock makes the critical section mutually exclusive.

#### Correctness versus performance

Locks are not free. A thread may need to wait until another releases the lock. If a lock is held during a slow operation, many threads may become blocked.

For example:

```python
with lock:
    response = requests.get("https://example.com")   # every other thread waits for this network call
    counter += 1
```

Holding a shared mutex during a network call may introduce unnecessary contention. Other threads cannot enter the protected critical section while the request waits. We normally want to keep protected sections as small as correctness permits. But we must not reduce them so much that the program loses atomicity.

**This is a senior-engineering tradeoff: minimizing contention while preserving correctness.**

### 5.7 Deadlocks

Locks solve one class of concurrency problems but introduce others. Suppose there are two locks, A and B.

Thread 1:

```text
Acquire A
Acquire B
```

Thread 2:

```text
Acquire B
Acquire A
```

Consider the following execution:

1. Thread 1 acquires A.
2. Thread 2 acquires B.
3. Thread 1 tries to acquire B and waits.
4. Thread 2 tries to acquire A and waits.

Neither thread can continue. That is a circular wait: two threads, two locks, no way out.

#### The four Coffman conditions

A classical deadlock requires four conditions:

1. Mutual exclusion.
2. Hold and wait.
3. No forced preemption of the relevant resources.
4. Circular wait.

Breaking any one of these conditions can prevent this class of deadlock. A common technique is **consistent lock ordering**. Every thread must acquire locks in the same global order.

For example:

```text
Always acquire A before B.
```

That prevents the circular-wait pattern shown above.

#### How databases handle deadlocks

Databases can encounter equivalent situations when transactions acquire conflicting locks. Some databases detect deadlock cycles and abort one transaction to allow others to continue. That means applications performing transactions must be prepared to handle deadlock-related failures and, when appropriate, retry the transaction safely.

This is a direct connection between operating-system synchronization and database transaction management.

### 5.8 Scheduling and context switching

The operating system needs to decide which runnable threads execute on available CPU cores. This is scheduling.

A thread may be:

- Running.
- Runnable but waiting for CPU time.
- Blocked waiting on I/O or synchronization.
- Terminated.

The exact state model varies by OS.

#### What happens during a context switch?

A **context switch** occurs when execution changes from one thread or process context to another. The OS may need to save and restore execution state, adjust scheduling bookkeeping, and manage relevant CPU context. This has a cost. But the cost isn't only the instructions required to switch. A newly scheduled thread may also encounter cache and TLB behavior different from the previously running thread.

#### Why not create a thread for every connection?

Imagine a server handling 100,000 mostly idle network connections.

If every connection requires its own thread, the application may incur:

- Large aggregate stack reservations.
- Per-thread kernel and runtime bookkeeping.
- Synchronization complexity.
- Scheduling overhead.
- More difficult resource management.

Some systems can efficiently handle many threads, especially with alternative lightweight-thread or virtual-thread implementations, but traditional OS-thread-per-connection designs can become expensive at large scale. This motivates asynchronous I/O.

### 5.9 The three major Python concurrency approaches

Python offers multiprocessing, multithreading, and asynchronous programming. Each exists for a reason.

#### Multiprocessing

Use independent processes to execute work.

Advantages:

- Separate process address spaces.
- CPU parallelism without relying on traditional CPython threads.
- Failure isolation at the process level.

Costs:

- Process startup.
- IPC and serialization.
- Duplicated runtime state.
- More complicated resource ownership.

Suitable for CPU-intensive operations that can be divided into sufficiently large independent tasks.

#### Multithreading

Use multiple execution threads within a process.

Advantages:

- Shared memory.
- Suitable for overlapping blocking I/O.
- Direct integration with many synchronous libraries.

Costs:

- Shared-state races.
- Locking and deadlocks.
- Scheduling overhead.
- Interpreter/runtime restrictions.

#### Asyncio

Use an event loop to schedule coroutines that cooperatively yield control.

Advantages:

- Efficient coordination of large numbers of I/O operations.
- No need for one OS thread per concurrent socket operation.
- Explicit waiting through `await`.

Costs:

- Blocking operations can stall the event loop.
- Libraries need compatible asynchronous interfaces or adapters.
- Shared mutable state and cancellation still require careful reasoning.
- Async doesn't automatically make CPU-bound Python computation faster.

### 5.10 What is an event loop?

Suppose your server has 10,000 open sockets. Many of them may be waiting for data. A naive design might have 10,000 threads blocked on network reads. An event-loop design can instead rely on kernel mechanisms that indicate when I/O operations are ready or complete. On Linux, `epoll` is one such readiness mechanism. Other platforms use facilities such as `kqueue`, and some systems use completion-based APIs.

The event loop conceptually does this:

```text
Are any I/O operations ready?
          |
          v
Find which coroutines can make progress
          |
          v
Resume them until they yield or finish
          |
          v
Repeat
```

#### What happens at `await`?

Consider:

```python
import asyncio

async def fetch_data():
    await asyncio.sleep(1)
    return "done"

async def main():
    a, b = await asyncio.gather(
        fetch_data(),
        fetch_data(),
    )
    print(a, b)          # after ~1 second, not 2

asyncio.run(main())
```

Each coroutine reaches an `await`. Instead of blocking an OS thread for the duration of the sleep, the task suspends, allowing the event loop to run other ready work. This enables overlap.

#### What `await` does not do

Consider:

```python
async def expensive():
    total = 0
    for i in range(100_000_000):
        total += i
    return total
```

There is no point in this function where it yields to other asyncio tasks. Calling it inside an async server can monopolize the event-loop thread for a substantial period. The `async` keyword doesn't transform CPU-intensive code into parallel execution. The code must actually yield or delegate work appropriately.

#### Why is async particularly useful for web services?

A web request often consists of short CPU work separated by relatively long waits.

For example:

```text
Receive request
    |
Validate request
    |
Wait for database
    |
Process result
    |
Wait for external API
    |
Return response
```

If the waits are implemented asynchronously, the server can serve other work while one request is waiting. This is why async frameworks can efficiently support many concurrent I/O-bound operations. But capacity also depends on database pools, downstream services, CPU limits, memory, backpressure, and request behavior. Async changes how waiting is managed; it doesn't remove bottlenecks elsewhere.

### 5.11 The Python GIL: An important refinement

You will hear that CPython threads give no CPU parallelism because of the **Global Interpreter Lock (GIL)**: one lock per interpreter that a thread must hold to execute Python bytecode, so only one thread runs Python code at a time. That is true of the standard build, with two qualifications. First, native extension code may release the GIL, allowing certain CPU-intensive operations to run concurrently in different threads.

Second, **CPython has optional free-threaded builds** — experimental in Python 3.13, officially supported since 3.14. In those builds, Python threads can execute Python code in parallel without the traditional GIL, subject to runtime and extension compatibility. The classic GIL remains highly relevant because many existing Python deployments use GIL-enabled interpreters.

For interview preparation, know both the conventional behavior and the evolution of the Python runtime.

### 5.12 Choosing a concurrency model

| Workload | A sensible starting point | Why |
|---|---|---|
| Large CPU-intensive calculations in Python | Multiprocessing (or native code that releases the GIL) | Real parallel CPU execution |
| Thousands of simultaneous network connections | Async I/O | One thread waits for all of them; no per-connection stack |
| A moderate number of blocking HTTP/DB calls through synchronous libraries | Threads, usually a bounded thread pool | Waits overlap and the libraries don't have to change |
| Tasks that may crash or leak and must not hurt each other | Separate processes | A process is a failure boundary |

These are starting points, not rules. Real designs depend on measurements, on the libraries you already have, on the deployment and on the performance goal.

### 5.13 The section in one minute

> 📌 This is the compressed version — the form you will use in an interview. Every phrase in it was explained above; if one doesn't unpack for you, go back to it.

A **thread** is an independent stream of execution — its own program counter, registers, and stack — *inside* a process, sharing that process's address space, heap, and descriptors with its sibling threads.

That sharing is the entire story, both ways:

- **Why threads are convenient:** passing data between threads needs no copy — they see the same objects (coordination still costs: locks, contention, cache traffic). No serialization, no copying (contrast: processes must pickle data across, Week 2's `multiprocessing` cost).
- **Why threads are dangerous:** two threads mutating shared state interleave at instruction granularity. `counter += 1` is a read, an add, and a write; two threads can both read 5 and both write 6 — a **race condition** losing an update. The same anomaly, at database scale, is Week 1's *lost update*; the same fix — making the composite operation atomic — appears as locks here, `SELECT FOR UPDATE` there, and Django's `F()` expressions in the tooling track. **One concept, three costumes; recognize it everywhere.**

**Mutual exclusion:** a **lock (mutex)** guarantees at most one thread inside a critical section. Correctness requires every access path to take the lock; performance requires holding it briefly. Multiple locks introduce **deadlock** — a cycle of threads each holding what the next needs. Four conditions must all hold (mutual exclusion, hold-and-wait, no preemption, circular wait); the standard prevention is a global acquisition order. Databases detect the cycle and kill a victim instead — Week 1 meets this as deadlock detection, and the retry logic it forces on applications.

**Scheduling:** the OS **scheduler** decides which runnable threads get cores, preempting at time-slice boundaries. You do not control interleaving; correct concurrent code is correct under *all* interleavings. A **context switch** costs microseconds plus cache pollution — why thousands of threads each handling one slow client doesn't scale, and why the async model exists.

**Three concurrency models, one decision rule** (this table is the ancestor of Week 2's):

| Model | Unit | Memory | Parallel CPU? | Best for |
|---|---|---|---|---|
| Multiprocessing | process | isolated | yes | CPU-bound work |
| Multithreading | thread | shared | in most languages yes; **in standard CPython, no — the GIL** (the free-threaded build, supported since 3.14, removes it) | blocking I/O |
| Async (event loop) | coroutine | shared, single thread | no | massive concurrent I/O |

The async model deserves one foundation sentence here: instead of one thread per waiting client, **one thread runs an event loop** that asks the kernel "which of these thousands of sockets is ready?" (via readiness APIs like `epoll`) and resumes only the coroutines that can make progress. Waiting is free; only readiness costs. Week 2's asyncio chapter builds the full picture on this base.

---

## 6. Files and the illusion of simplicity

### 6.1 What is a file, really?

At the application level, a file appears to be a persistent collection of bytes identified by a path.

For example:

```python
with open("report.txt", "w") as file:
    file.write("System operational")
```

From the developer's perspective, the operation seems simple. But to understand durability, we need to distinguish several layers.

- Python's file object.
- User-space buffering.
- The kernel's filesystem interface.
- The kernel's page cache.
- The filesystem's metadata and storage management.
- The storage device and its internal caches.

A successful return from one layer does not necessarily mean every lower layer has completed its work.

This is a recurring systems principle:

**Completion at one abstraction layer is not necessarily completion at every layer beneath it.**

### 6.2 Why do we buffer file writes?

Imagine an application writing one character at a time. If every character required a separate storage operation, the fixed cost of performing I/O could dominate the actual data-transfer cost. Buffering accumulates data and writes it in larger units. There may be multiple independent buffering layers.

#### User-space buffering

Python's buffered I/O objects can accumulate writes in memory before issuing corresponding operating-system calls.

#### Kernel page cache

After data has been passed to the kernel, it may remain in the filesystem page cache. The pages can be marked **dirty**, meaning they contain modifications that haven't yet been written back to persistent storage. The OS can schedule writeback later. Why? Because this can improve throughput by combining and scheduling physical storage operations more efficiently.

#### Device-side buffering

Storage devices and controllers may also have caches and internal write-management mechanisms. Persistent-storage behavior therefore depends on more than just the Python program's actions.

### 6.3 The difference between `write`, `flush`, and `fsync`

This distinction is crucial.

| Call | What it does | What it does **not** promise |
|---|---|---|
| `file.write()` | Puts data in Python's own buffer and, when that fills, hands it to the kernel with the `write()` system call | That the bytes left your process — or reached the disk |
| `file.flush()` | Pushes Python's buffer to the kernel, so other processes can now see the bytes | That they are on stable storage: they are in the page cache |
| `os.fsync(fd)` | Asks the kernel to push the file's data and needed metadata to the device and wait | Protection against a device that lies about its own cache, or a failure outside its contract |

`fsync` requests synchronization of a file's modified data and relevant metadata to the storage device under the operating system's durability contract. Even `fsync` must be understood in the context of filesystem behavior, device guarantees, and storage failures.

For example:

```python
import os

with open("important.txt", "w") as file:
    file.write("Critical information")   # → Python's buffer
    file.flush()                         # → kernel page cache
    os.fsync(file.fileno())              # → the device
```

This demonstrates the basic progression from Python buffering toward a durable file write. For newly created files or certain rename-based update patterns, synchronizing the containing directory may also be necessary to ensure directory-entry changes are durable.

### 6.4 Atomicity is not durability

These two terms are easy to confuse.

**Atomicity** concerns whether an operation appears to happen entirely or not at all under a defined model.

**Durability** concerns whether a completed operation survives the relevant failures.

Imagine updating an important file:

```text
Old content: balance = 100
New content: balance = 200
```

You want two properties. First, the file should not be left half-updated if a crash occurs. Second, once your program confirms success, the update should survive the failures your system promises to tolerate. These are different guarantees.

For many file-update scenarios, a carefully implemented temporary-file-and-rename pattern can help achieve atomic replacement within a filesystem:

1. Write the new content to a temporary file.
2. Flush and synchronize the temporary file.
3. Atomically rename it over the destination, where supported.
4. Synchronize the containing directory when required.

Atomic rename semantics depend on the filesystem and operation, and they do not alone guarantee persistence after power loss. This illustrates how difficult correct persistence can become.

### 6.5 Why databases need sophisticated storage machinery

The gap between "written" and "durable" is the reason databases exist as a category. Consider a financial transfer:

```text
Account A: -100
Account B: +100
```

Suppose the application first updates Account A and then crashes before updating Account B. Now money has disappeared from the system's accounting records. This is unacceptable. The database needs mechanisms to treat related changes as a coordinated unit. That's where transactions come in.

#### ACID

ACID describes four important categories of transactional properties.

| Property    | Meaning                                                                                  | Underlying problem           |
| ----------- | ---------------------------------------------------------------------------------------- | ---------------------------- |
| Atomicity   | Transaction happens entirely or not at all                                               | Partial updates and failures |
| Consistency | Transactions preserve defined integrity constraints when properly specified and enforced | Invalid states               |
| Isolation   | Controls interference between concurrent transactions                                    | Races and anomalies          |
| Durability  | Committed changes survive the failures covered by the durability contract                | Crashes and data loss        |

A database's consistency guarantee is not that it automatically understands every business rule. The database can enforce declared constraints and transactional rules, but an application must still specify or implement its business invariants correctly.

#### Write-ahead logging (WAL)

A common database recovery technique is **write-ahead logging**. Instead of requiring every modified data page to be immediately persisted before acknowledging a transaction, the database first records enough information in a log to recover the committed change.

Conceptually:

```text
Begin transaction
       |
Modify logical state / buffers
       |
Record recovery information in WAL
       |
Ensure required WAL records are durable
       |
Acknowledge commit
       |
Write modified data pages later
```

This is a simplified model; real databases vary in their logging, commit, and durability configuration. The important concept is that **durable recovery information can make it unnecessary to synchronously persist every modified data page during commit**. After a crash, the database can use its log and other recovery metadata to restore a consistent state.

#### What WAL does not solve by itself

WAL doesn't automatically provide all ACID properties. Concurrency control, transaction isolation, constraint enforcement, and crash-recovery logic are separate interacting mechanisms. For example, **Multi-Version Concurrency Control (MVCC)** allows a database to manage multiple versions of data so that readers and writers can interact with less blocking under certain isolation models.

This addresses a different set of problems from merely recording changes durably. The distinction is important: a database isn't one mechanism. It is a coordinated collection of mechanisms addressing persistence, concurrency, correctness, and performance.

### 6.6 The section in one minute

> 📌 This is the compressed version — the form you will use in an interview. Every phrase in it was explained above; if one doesn't unpack for you, go back to it.

A file is a named byte sequence, but the path from `f.write(...)` to durable bytes has stops: Python's buffer → the kernel's **page cache** (write() returns here — *the data is not on disk yet*) → the device, only after an explicit `fsync` or eventual writeback. A power cut between those stops loses data that your program believed written.

This gap is not trivia — it is the *reason* databases exist as a category. A database is, from this chapter's vantage point, a program that took "the OS lies about durability and the CPU interleaves concurrent writers" seriously: the **WAL** (write-ahead log, fsync'd before commit returns) answers the durability lie; **transactions** and **MVCC** answer interleaving. When Week 1 defines ACID, map each letter back to the raw problems on this page: **A**tomicity and **D**urability are answers to §6 (crashes mid-write), **I**solation is the answer to §5 (interleaving), **C**onsistency is the contract you declare so the machine can defend it.

---

## 7. Putting it together: a complete request through a Python backend

Let's connect the entire chapter to a realistic system: a Django API with PostgreSQL.

A client sends:

```http
POST /api/orders
Content-Type: application/json

{"product_id": 10, "quantity": 2}
```

The backend must validate the request, check inventory, create an order, and return a response. What is happening beneath the application code?

```text
client
  │  HTTP request
  ▼
OS network stack          packets arrive, bytes land in a socket buffer
  │
  ▼
Python worker process     a scheduled thread runs CPython:
  │                       deserialize → validate → execute logic
  ▼
PostgreSQL                query execution · locks/MVCC · WAL · storage
  │
  ▼
response                  result serialized and sent back through the socket
```

Let's analyze the path step by step.

### Step 1. The network interface receives data

The client transmits packets through the network. The server's network hardware and operating-system networking stack cooperate to receive and process them. Kernel data structures associated with the socket make the incoming bytes available to the application. This connects to **interrupts, kernel services, and sockets**.

### Step 2. The application is scheduled

A runnable worker thread executes on an available CPU core. The processor executes machine instructions belonging to the Python runtime and any native components it invokes. This connects to **CPU instruction execution and scheduling**.

### Step 3. Python processes the request

The Python runtime constructs or accesses objects representing the incoming data. Those objects use memory managed within the process's address space. This connects to **heap allocation, virtual memory, and CPU caches**.

### Step 4. The application queries PostgreSQL

The backend sends a query over a database connection. The database is normally another process, often on another machine. The two applications don't simply share arbitrary Python objects. They communicate through a protocol. This connects to **process isolation and IPC/network communication**.

### Step 5. PostgreSQL coordinates concurrent changes

Suppose two requests attempt to purchase the last available item. They could both observe the same starting inventory unless the implementation uses appropriate concurrency controls. The database needs to enforce the intended invariant through suitable locking, isolation, conditional updates, constraints, or other mechanisms. This connects to **races, atomicity, locking, and transactions**.

### Step 6. PostgreSQL commits the change

The database records the transaction's effects and performs the steps required by its configured durability guarantee. WAL may be involved in safely recovering the committed transaction. This connects to **files, buffers, **`fsync`**, and crash recovery**.

### Step 7. The response is returned

The Python application serializes the result and sends it through the socket. The networking stack transmits the bytes. This again connects to **syscalls, buffering, CPU execution, and I/O concurrency**. An HTTP request that initially looked like a simple Django view now makes sense as the coordination of multiple systems. Understanding these layers is what lets an engineer reason beyond framework-specific code.

**What the whole chapter comes down to:** computers are systems of constrained resources.

- CPU execution is fast, but getting data to it can be expensive.
- Processes give protection, but communicating between them has a cost.
- Threads make sharing easy, and make races possible.
- Virtual memory gives isolation and simplicity, at the price of translation.
- Buffering makes I/O fast, and makes "saved" harder to define.

Databases, application servers and language runtimes exist largely to manage these trade-offs for you.

**Next step — diagnosis.** The same layers tell you where to look when that request suddenly takes 5 seconds instead of 100 ms. The hypothesis table (symptom → underlying concept → what to measure) is in `tooling/10_observability.md` §4.

---

## 8. Labs: watch each concept happen

Concepts stick when you observe them. These work best on Linux; macOS differences are noted. The measured versions of these ideas — cache misses, races, durability — are the drills in `practice/U00_foundations.md`.

### 8.1 Lab 1. Observe your Python process

Create:

```python
# process_info.py
import os
import threading
import time

print("PID:", os.getpid())
print("Thread ID:", threading.get_ident())
time.sleep(60)
```

Run it:

```bash
python process_info.py
```

While it sleeps, open another terminal.

On Linux or macOS:

```bash
ps -p <PID> -o pid,ppid,stat,rss,vsz,command
```

Replace `<PID>` with the number printed by Python.

Study:

- `PID`: Process ID.
- `PPID`: Parent process ID.
- `STAT`: Process state.
- `RSS`: Resident memory.
- `VSZ`: Virtual memory size.

**Questions to answer:** Why does your program have a PID even though it contains only a few lines of Python? Why does it consume much more memory than the variables alone require? What is the process doing during `time.sleep()`?

### 8.2 Lab 2. Observe virtual memory

On Linux:

```bash
cat /proc/<PID>/maps
```

The output shows memory mappings belonging to the process. You will typically encounter mappings corresponding to executable code, shared libraries, stacks, heap-related allocations, and other regions.

**Questions to answer:** Why isn't the process's virtual address space simply one contiguous block? What are the permissions associated with different mappings? Why should executable code and writable data have different protections?

### 8.3 Lab 3. Observe system calls

On Linux, you can use `strace`:

```bash
strace -e trace=openat,read,write,close \
    python -c 'print("Hello")'
```

`strace` reports selected syscalls. You'll probably see much more activity than you expected. Why? Starting the Python interpreter involves loading libraries, importing modules, configuring the runtime, and interacting with the operating system. On macOS, system-call tracing uses different tools, such as `dtruss`, which may require elevated privileges and may be restricted by system security protections.

**Question:** How many low-level operations are involved in executing a seemingly trivial program?

### 8.4 Lab 4. Compare concurrency for an I/O-bound workload

Create:

```python
import time
from concurrent.futures import ThreadPoolExecutor

def wait_for_io():
    time.sleep(1)

def sequential():
    start = time.perf_counter()
    for _ in range(10):
        wait_for_io()
    return time.perf_counter() - start

def threaded():
    start = time.perf_counter()
    with ThreadPoolExecutor(max_workers=10) as pool:
        list(pool.map(lambda _: wait_for_io(), range(10)))
    return time.perf_counter() - start

print("Sequential:", sequential())
print("Threaded:", threaded())
```

Expected qualitative result:

Sequential execution takes roughly 10 seconds. Threaded execution takes roughly 1 second plus scheduling and runtime overhead. Why? Not because threads made the sleeping operation faster. They allowed the waiting periods to overlap.

**Question:** Would you expect the same relative improvement if `wait_for_io()` performed CPU-intensive Python calculations instead?

### 8.5 Lab 5. Observe buffering and durability

Write a script:

```python
import os

file = open("buffer_test.txt", "w")
file.write("Hello")
input("Press Enter to flush...")
file.flush()
os.fsync(file.fileno())
input("Press Enter to close...")
file.close()
```

Run the script and inspect the file in another terminal before and after the flush. You may observe that data isn't visible immediately after a buffered Python write. That illustrates the distinction between Python's buffering and kernel-visible file contents.

This experiment **does not prove power-loss durability**. Testing that property requires a different experimental setup and careful control over the filesystem and storage environment.

---

## 9. Precision notes: the shortcut and the accurate version

Teaching shortcuts are useful until an interviewer pushes on one. These are the ones worth being able to correct yourself.

| The shortcut | The accurate version |
| --- | --- |
| All arithmetic happens in registers | Registers are central to computation, but actual operations depend on the ISA and execution units; some instructions also operate with memory operands. |
| A syscall costs about 1 µs | Costs vary substantially. A simple syscall differs dramatically from one that blocks on I/O. |
| The timer interrupt prevents any program from hogging a CPU | Preemptive scheduling relies on hardware and OS mechanisms, but scheduling guarantees and real-time behavior are more nuanced. |
| Threads pass data for free | Shared memory avoids IPC serialization in many cases, but cache coherence, contention, synchronization, and memory access still have costs. |
| CPython threads cannot run Python in parallel | True for conventional GIL-enabled bytecode execution, but native code and optional free-threaded CPython builds introduce important exceptions. |
| "Python 3.14 switched multiprocessing to `spawn`" | It switched the **Linux** default from `fork` to `forkserver`. macOS and Windows use `spawn`, as before. |
| A page fault means accessing memory that isn't mapped | Page faults include demand paging, COW, protection violations, and other cases. |
| `fsync` makes any file update absolutely durable | It provides a specific synchronization guarantee, but correctness depends on filesystem operations, metadata, storage devices, and the relevant failure model. |
| WAL and MVCC solve the same problem | WAL primarily supports recovery/durability mechanisms; MVCC primarily supports concurrency-control and version-visibility behavior. |

---

## 10. Self-check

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

### 10.1 Explain the mechanism, not the definition

<details markdown="1"><summary><strong>Why can a program perform millions of arithmetic operations without entering the kernel for each one?</strong></summary>

Ordinary arithmetic instructions execute directly in user mode on the CPU. A system call is necessary only when the program needs an OS-mediated service or privileged operation. The scheduler and protection mechanisms still govern execution.

</details>

<details markdown="1"><summary><strong>Can two processes have the same virtual address?</strong></summary>

Yes. Each process has its own address-space mappings, so the same virtual address may refer to different physical pages. Explicit shared mappings can also make distinct processes access the same physical pages.

</details>

<details markdown="1"><summary><strong>Why can a linked list be slower than an array despite both having O(n) traversal?</strong></summary>

Arrays often exhibit better spatial locality and more predictable memory access. Pointer chasing in linked lists can trigger expensive cache misses. Asymptotic complexity doesn't capture these hardware costs.

</details>

<details markdown="1"><summary><strong>Does a mutex make a complete program thread-safe?</strong></summary>

No. Correctness depends on every relevant access following an appropriate synchronization protocol. Other shared state, lock ordering, object lifetime, and interactions with external systems still matter.

</details>

<details markdown="1"><summary><strong>Why doesn't await make CPU-bound Python code faster?</strong></summary>

Awaiting only helps when a coroutine actually suspends and lets other work run. Continuous CPU computation monopolizes the event-loop thread unless it yields or delegates work. Async alone doesn't create parallel CPU execution.

</details>

<details markdown="1"><summary><strong>Why is write() success different from durable storage?</strong></summary>

The operation may only have transferred data to kernel buffers or caches. Durable storage requires suitable synchronization and relies on filesystem, device, and failure-model guarantees.

</details>

### 10.2 Exercises that connect several concepts

No model answer on purpose: say each one out loud, then check it against the section it belongs to.

**Exercise A — Process isolation**

Two Python services run on the same server. Each service uses 2 GB of virtual address space, but the machine has only 3 GB of RAM. Is this necessarily a problem? Explain the difference between allocated virtual space, resident memory, shared pages, memory pressure, and the active working set.

**Exercise B — Thread safety**

A service uses ten threads to update an in-memory cache. Updates occasionally disappear. Explain how you would investigate the issue. Then compare a mutex, a concurrent data structure, and restructuring the application to avoid shared mutable state.

**Exercise C — Database concurrency**

Two simultaneous requests attempt to reserve the final available product. What invariant must be preserved? What goes wrong with a naive read-modify-write sequence? How could PostgreSQL help enforce the invariant?

**Exercise D — Graceful shutdown**

A container is terminated while a worker is processing a request and updating the database. Which parts of the operation should be recoverable? What role do signals, process shutdown behavior, transactions, and retries play?

**Exercise E — Performance**

An application starts 500 threads to perform 500 HTTP calls. It becomes slower as concurrency increases. Explain at least four possible reasons, and describe how you would distinguish among them using measurements. These are much closer to the kind of open-ended questions that distinguish a senior-level interview from a terminology quiz.

### 10.3 The interview answer

**Q: "What is the difference between a process and a thread?"**
→ "A process is a running program with its own isolated virtual address space; a thread is an execution stream inside a process, sharing that address space with its siblings. Everything follows from the sharing: threads communicate for free but race on shared state, so they need synchronization; processes are safe from each other but pay for communication with IPC and serialization. Schedulers schedule threads, not processes — a process is really a resource container. In standard CPython there's one more layer: the GIL means threads don't give CPU parallelism (the free-threaded build changes that), so the practical rule is processes for CPU-bound work, threads for blocking I/O, and an event loop for massive concurrent I/O."

**Three levels of answer to that question.** Memorized: "a process has its own memory, and threads share memory." Stronger: a process is an OS-managed resource and protection context, threads are execution streams inside it — and the memory-sharing model explains how they communicate, how races arise, how failures are isolated and what coordination costs. Strongest: the same, tied to a decision you made — processes, threads or async tasks for a specific Python service, based on CPU use, I/O waiting, memory, shared state and operational constraints. Aim for the third.
