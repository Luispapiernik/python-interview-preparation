# Foundations Exam — Answer Key

> **How to use this key.** Write your own answer first. Then open one answer at a time and give yourself the points of the **Marking** list, line by line. Give half a point when the idea is right but a word that carries the meaning is missing. Each answer has the same parts: the model answer (about what you would say aloud), the reasoning behind it, the marking, the usual wrong answers, and the place to re-read.

---

## Section A (25 pts)

### A1 — Memory hierarchy (5 pts)

**Model answer.** "A CPU register takes under 1 ns, the L1 to L3 caches about 1 to 20 ns, main memory about 100 ns. A random read from an SSD takes 10 to 100 µs, a spinning disk about 10 ms. A round trip inside a data centre takes about 0.5 ms, and between continents 100 to 250 ms. The first ratio I design with is RAM against SSD: about 1 to 1000. That is why a database has a buffer pool and why we put Redis in front of it. The second is a call inside the data centre against a call to another region: about 1 to 200. That is why services that talk a lot must sit close together, and why CDNs exist."

**Why it is right, step by step.**

1. RAM 100 ns, SSD 100 µs = 100,000 ns. 100,000 / 100 = **1000**. A fast NVMe SSD at 10 µs gives 100, still two orders of magnitude.
2. Same data centre 0.5 ms, cross-region 100 ms. 100 / 0.5 = **200**.
3. What the first ratio means: suppose a page needs 200 random page reads. From RAM: 200 × 100 ns = 0.02 ms. From an SSD at 100 µs: 20 ms. A **buffer pool** is the database's own cache of disk pages in RAM; it turns the second case into the first.
4. What the second ratio means: a request that makes 20 calls one after the other needs 20 × 0.5 ms = 10 ms inside one data centre, and 20 × 100 ms = 2 s across regions. No faster server helps, because the time is distance. A **CDN** (content delivery network) keeps copies of content near the users for the same reason.

**Marking (5 pts).**

- 2 pts: the order is right and each latency is within a factor of 10.
- 1 pt: RAM is about 1000 times faster than an SSD.
- 1 pt: a call inside the data centre is about 100 to 300 times faster than a cross-region call.
- 1 pt: one design choice for each ratio (½ each).

**Usual wrong answers.**

- *"An SSD is almost as fast as RAM."* It is fast compared with a spinning disk. Compared with RAM it is a factor of 100 to 1000 away.
- *"The network is always slower than the disk."* A call inside the data centre (0.5 ms) is faster than a spinning disk (10 ms). That is why a remote in-memory cache can beat a local disk.
- *"Buy more bandwidth to fix a slow cross-region call."* Bandwidth is volume per second. The round trip is limited by the speed of light in the fibre.

**Re-read.** `foundations/01_how_computers_run_programs.md` §1.5 for the table, `foundations/03_networks_from_scratch.md` §7 for the network numbers.

### A2 — Process vs thread (5 pts)

**Model answer.** "A process is a program in execution together with the resources the operating system gave it: a private virtual address space, open file descriptors, credentials, and at least one thread. Processes are isolated from each other. A thread is the unit the CPU scheduler runs: a program counter, registers and a stack, inside a process. The threads of one process share the address space, so the code, the heap and the global variables, and also the open files and sockets. The benefit is that they can pass data without copying. The danger is the same fact: two threads can change the same object at the same time, which gives race conditions, so I need locks."

**Why it is right, step by step.** Ask for each thing who owns it:

| Thing | Per process | Per thread |
|---|---|---|
| Virtual address space, heap, globals, code | ✅ shared by all its threads | |
| File descriptors, sockets, user id | ✅ shared by all its threads | |
| Program counter, registers | | ✅ private |
| Stack (local variables of running calls) | | ✅ private |

- **Benefit, derived:** the heap is shared, so handing a list to another thread means handing over a pointer. Two processes must turn the list into bytes, send them, and rebuild it. In Python that is *pickling* (`multiprocessing` does it for you, and you pay for it).
- **Danger, derived:** the heap is shared, so `items[k] = v` in one thread changes what the other one sees, at any moment. A private stack does not protect you: a local variable is private, but the object it points to is on the shared heap.

**Marking (5 pts).**

- 1½ pts: process = running program + private address space + resources (½ each).
- 1½ pts: thread = unit of scheduling with its own program counter/registers (1) and stack (½).
- 1 pt: shared: address space or heap, and file descriptors.
- 1 pt: one benefit and one danger, both explained *by the sharing* (½ each).

**Usual wrong answers.**

- *"A thread is a lightweight process."* Not wrong, but it gives no points: it does not say what is shared.
- *"Threads share the stack."* No. Each running function call needs its own local variables, so each thread has its own stack.
- *"In Python there is no danger because of the GIL."* The global interpreter lock protects the interpreter's own structures, not your read-then-write sequence (question A3).

**Re-read.** `foundations/01_how_computers_run_programs.md` §3 (processes), §5.2 and §5.4 (threads and sharing).

### A3 — Race condition (5 pts)

**Model answer.** "A race condition is a bug where the result depends on the timing of concurrent operations. `counter += 1` is three steps: load, add, store. If two threads both load 5, both compute 6 and both store 6, one increment is lost. In a database the same anomaly is called a *lost update*: two transactions read a value, compute, and write, and the second overwrites the first. In threads I fix it with a lock around the whole sequence. In the database I use an atomic `UPDATE … SET n = n + 1`, or `SELECT … FOR UPDATE`, or a stricter isolation level with retry."

**Why it is right, step by step.**

```text
time   thread T1          thread T2          counter
 1     LOAD  → 5                             5
 2                        LOAD  → 5          5      ← T2 reads before T1 has written
 3     ADD   → 6                             5
 4                        ADD   → 6          5
 5     STORE 6                               6
 6                        STORE 6            6      ← should be 7: T1's update is gone
```

Replace "LOAD" by `SELECT stock`, "ADD" by a line of Python and "STORE" by `UPDATE … SET stock = 6`, and you have the database version. Each single step is safe. The *sequence* is not, because the decision is based on a value that is no longer true.

Every fix removes the gap between read and write, or detects that something happened in it:

| Where | Fix | What it does |
|---|---|---|
| Threads | `with lock:` around all three steps | the second thread cannot read until the first has written |
| Database | `UPDATE t SET n = n + 1` (in Django: `F("n") + 1`) | read and write are one statement; the row lock makes the second one wait and then use the new value |
| Database | `SELECT … FOR UPDATE` | locks the row at the read, for logic that needs Python between read and write |
| Database | Repeatable Read or Serializable + retry | PostgreSQL aborts the second writer with SQLSTATE `40001`; you run the whole transaction again |

**Marking (5 pts).**

- 1 pt: definition contains *depends on timing or order*.
- 1½ pts: the interleaving with concrete values, both loads before the first store.
- 1 pt: the name *lost update*, and that it is **the same** anomaly.
- 1½ pts: the lock for threads (½) and one correct database fix with its reason (1).

**Usual wrong answers.**

- *"A race condition is when two threads run at the same time."* That is concurrency. It is a race only if the result can be wrong.
- *"Wrap it in a transaction."* In PostgreSQL's default level, Read Committed, a transaction around `SELECT` and `UPDATE` does **not** stop the lost update.
- *"The GIL prevents it."* No. A tight loop with a bare `counter += 1` often gives the right number on CPython 3.10 and later. That is an accident of where the interpreter checks for a thread switch (`week2_python/01_gil_threading_multiprocessing.md` §5.2).

**Re-read.** `foundations/01_how_computers_run_programs.md` §5.5 and §5.6; `week1_databases/01_acid_and_isolation.md` §5.4 for the database fixes with code.

### A4 — Virtual memory (5 pts)

**Model answer.** "Every process sees its own private range of addresses. The operating system and the CPU's memory management unit translate these virtual addresses to physical ones with page tables. A page is the unit of translation, usually 4 KiB. A page fault is the trap that happens when a process touches a page that is not mapped to RAM at that moment; normally the OS maps or loads the page and the program continues. Thrashing means that the pages in active use don't fit in RAM, so the machine is busy moving pages instead of working. RSS is what is really in RAM, virtual size is the address space that was reserved. I alert on RSS, together with swap activity."

**Why it is right, step by step.**

1. A program calls `malloc` for 1 GB. The OS only notes that the range is valid. Virtual size grows by 1 GB, RSS does not.
2. The program writes to the first byte. No physical page is behind that address: **page fault**. The OS takes a free 4 KiB page, enters it in the page table, and restarts the instruction. RSS grows by 4 KiB. This is a *minor* fault and normal.
3. If the page had been moved to disk (**swapped out**), the OS must read it back. That is a *major* fault, and it costs an SSD access instead of a RAM access: up to 1000 times slower (A1).
4. If the **working set**, the pages needed in the near future, is larger than RAM, every page brought in pushes out one that is needed next. That is thrashing: high disk traffic, low useful CPU work.

Virtual size contains libraries, reserved ranges and stacks that were never touched, so a healthy process may show many gigabytes. RSS is close to what the kernel's out-of-memory killer and a container limit look at.

**Marking (5 pts).**

- 1 pt: virtual memory: private addresses, translated to physical ones.
- ½ pt: page, about 4 KiB.
- 1 pt: page fault: a page not present, *handled by the OS*, not necessarily an error.
- 1 pt: thrashing: working set larger than RAM, throughput collapses.
- 1½ pts: RSS and virtual size defined (½ each), alert on RSS (½).

**Usual wrong answers.**

- *"Virtual memory is swap."* Swap is one thing that virtual memory makes possible. The translation is there also on a machine without swap.
- *"A page fault is a crash."* Only an access to an address the process does not own is one: the process gets the signal `SIGSEGV`.
- *"RSS going up proves a leak."* It proves growth. Shared pages are counted in every process, and Python's allocator can keep freed memory. Use `tracemalloc` to find out.

**Re-read.** `foundations/01_how_computers_run_programs.md` §4.3 to §4.9.

### A5 — Durability gap (5 pts)

**Model answer.** "When the `write()` system call returns, the data is in the kernel's page cache, in RAM. It is not on the device yet. A power failure in that window loses it, although the program believes it was written. Databases close the gap with a write-ahead log: the log records of a change, including the commit record, are forced to durable storage with `fsync` before the commit is acknowledged. The table pages can follow later. So durability and atomicity answer the problem of a crash in the middle of writing, and isolation answers the problem of concurrent writers that interleave."

**Why it is right, step by step.** Follow one line of data:

```text
file.write()  →  Python's buffer     lost if the process dies
file.flush()  →  kernel page cache   survives the process, lost if the machine loses power
os.fsync(fd)  →  storage device      survives a power failure
```

Python's `file.write()` stops one station earlier than the system call `write()`: it may still be in the buffer of your own process.

Now map the letters. After a crash, recovery reads the log:

- A transaction **with** a commit record is replayed. That is **durability**.
- A transaction **without** one is treated as aborted, and its row versions are ignored. That is **atomicity**: no half-done transfer.
- **Isolation** has nothing to do with crashes. It is the `counter += 1` problem of A3 with transactions instead of threads, solved with row versions, snapshots and locks.
- **Consistency** (not asked) is the set of rules you declare as constraints.

**Marking (5 pts).**

- 1½ pts: `write()` returns after copying to the page cache (1), and a crash before writeback loses the data (½).
- 1½ pts: write-ahead log (½); the rule: log durable *before* the commit is acknowledged (1).
- 2 pts: atomicity and durability → crash in mid-write; isolation → interleaving. Take off 1 pt if isolation is mapped to crashes.

**Usual wrong answers.**

- *"`flush()` makes it durable."* It moves the bytes from Python to the kernel. Only `fsync` asks for the device.
- *"The database writes the table pages before it commits."* That would need many scattered writes for each commit. It is the slow design that the log avoids.
- *"WAL makes backups unnecessary."* The log protects against a crash, not against a lost disk or a wrong `DELETE`.

**Re-read.** `foundations/01_how_computers_run_programs.md` §6.2, §6.3 and §6.5; `foundations/04_database_internals.md` §4.2 and §4.4.

---

## Section B (25 pts)

### B1 — Floats and money (5 pts)

**Model answer.** "A Python float is a binary fraction with 53 significant bits. 0.1 has an infinite expansion in base two, as 1/3 has in base ten, so it is stored rounded. The same is true of 0.2 and 0.3. The rounded sum of the rounded 0.1 and 0.2 is a neighbour of the rounded 0.3, not the same number. So I compare *computed* floats with a tolerance, `math.isclose`, not with `==`. For money I don't use binary floats at all: amounts are decimal by definition and the sums must be exact, so I store integer minor units, cents, or use `decimal.Decimal` with an explicit rounding rule."

**Why it is right, step by step.**

```python
import math
from decimal import ROUND_HALF_UP, Decimal

print(0.1 + 0.2)
print(Decimal(0.1))                                  # the value that is really stored
print(math.isclose(0.1 + 0.2, 0.3))
francs, cents = 0.0, 0
for _ in range(10):                                  # ten sales of 0.10
    francs += 0.1
    cents += 10
print(francs == 1.0, cents == 100)
print(Decimal("10.005").quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))
```

```text
0.30000000000000004
0.1000000000000000055511151231257827021181583404541015625
True
False True
10.01
```

- Line 2 shows the stored number: a little more than 0.1.
- Line 3: `isclose` accepts a relative difference of 1e-9 by default. Choose the tolerance from the problem. When you compare with 0, pass `abs_tol`, because a relative tolerance of zero is zero.
- Line 4 is the ledger argument: ten sales of 0.10 do not add up to 1.00 in float, and they are exact in cents. (`sum()` hides this example since Python 3.12, because it compensates rounding errors. Your running totals and your SQL `float` column do not.)
- Line 5: `Decimal` stores decimal digits, so 10.005 is exact, and *you* decide how a half cent is rounded.

Build a `Decimal` from a string. `Decimal(0.1)` copies the error of the float.

**Marking (5 pts).**

- 2 pts: 0.1 has no finite binary representation (1), so the stored values are rounded and the errors do not cancel (1).
- 1 pt: compare with a tolerance.
- 2 pts: money: `Decimal` or integer minor units (1), because decimal amounts must be exact, with an explicit rounding rule (1).

**Usual wrong answers.**

- *"Python has a bug" or "Python floats are imprecise."* Every language with IEEE 754 doubles gives the same result.
- *"Round to two digits at the end."* The errors are already in the sums and comparisons before the end, and `round()` works on the stored binary value.
- *"Never use `==` with floats."* Too strong. `x == 0.0` after an assignment `x = 0.0` is exact. The rule is about *computed* values.

**Re-read.** `foundations/02_data_representation.md` §3.2, §3.5 and §3.6.

### B2 — Text (5 pts)

**Model answer.** "The character set says *which* characters exist and gives each one a number. In Unicode that number is the code point: á is U+00E1. The encoding says *how* a code point is written as bytes. UTF-8 won for three reasons: ASCII text is already valid UTF-8, byte for byte; it needs one to four bytes per code point, so common text is compact; and it is self-synchronizing and has no byte-order problem. The boundary rule is: decode bytes to `str` at the input, work with `str` inside, encode to bytes at the output. It prevents mojibake, text decoded with the wrong encoding, and a `UnicodeDecodeError` deep inside the program, far from the place where the bad bytes came in."

**Why it is right, step by step.**

```python
raw = "José".encode("utf-8")
print(len("José"), len(raw), raw)
print(raw.decode("latin-1"))                 # wrong encoding, no error: mojibake
try:
    "José".encode("latin-1").decode("utf-8")  # wrong encoding, with an error
except UnicodeDecodeError as error:
    print("UnicodeDecodeError:", error.reason)
```

```text
4 5 b'Jos\xc3\xa9'
JosÃ©
UnicodeDecodeError: unexpected end of data
```

- Four code points, five bytes: `é` is U+00E9 and becomes `C3 A9`. `J`, `o`, `s` are the same bytes as in ASCII.
- *Self-synchronizing* means that you can start anywhere: a byte of the form `10xxxxxx` is always the continuation of a character, so you find the next start by skipping such bytes.
- *No byte-order problem*: UTF-8 is defined as a sequence of single bytes. UTF-16 uses units of two bytes, which can be stored in two orders.
- The two failures are different. Latin-1 gives a meaning to every byte, so the wrong decoding *succeeds* and silently corrupts the data. UTF-8 has rules, so invalid bytes raise an error.

**Marking (5 pts).**

- 1 pt: character set = characters with numbers, encoding = numbers to bytes.
- ½ pt: code point = the integer of a character in Unicode.
- 1½ pts: three properties of UTF-8 (½ each).
- 1 pt: the boundary rule in the right direction: decode at input, encode at output.
- 1 pt: both failures (½ each).

**Usual wrong answers.**

- *"Unicode is a 16-bit encoding."* Unicode is not an encoding, and code points go up to U+10FFFF.
- *"UTF-8 uses one byte per character."* Only for ASCII.
- *"Use `errors='ignore'` when decoding fails."* That deletes data. Find out the real encoding of the source.

**Re-read.** `foundations/02_data_representation.md` §4.1 to §4.3.

### B3 — Hash tiers (5 pts)

**Model answer.** "An object is hashable if its hash never changes during its lifetime and if equal objects have equal hashes: `a == b` implies `hash(a) == hash(b)`. That is why a list is not hashable, and why a class that defines `__eq__` without `__hash__` loses its hash. A cryptographic hash adds two security properties: preimage resistance, from the output you cannot find an input, and collision resistance, you cannot find any two inputs with the same output. On the first tier stand `dict` and `set`. On the second stand Git's object store and the HMAC signatures of webhooks."

**Why it is right, step by step.** A `dict` uses the hash to choose the place where it looks for a key.

1. If equal keys had different hashes, the dict would look in the wrong place and not find a key that is there. Hence rule one.
2. If a key's hash changed after insertion, the entry would sit in the old place. Hence rule two, and hence no mutable containers as keys.
3. The opposite direction is **not** required. Two different keys may have the same hash. The dict then compares them with `==`. It costs time, not correctness.

For security, "not required" is not enough. If somebody can *construct* two files with the same hash, a hash no longer identifies a file. So SHA-256 is designed to make that infeasible.

An **HMAC** (hash-based message authentication code) mixes a secret key into the hash. A plain SHA-256 shows that a message was not changed by accident. An HMAC shows that somebody with the key produced it. Password storage uses a hash that is also slow on purpose, such as Argon2, because an attacker with the database tries billions of guesses.

**Marking (5 pts).**

- 2 pts: equal objects have equal hashes (1), and the hash is stable (1).
- 2 pts: preimage resistance and collision resistance, each explained (1 each).
- 1 pt: one system per tier (½ each).

**Usual wrong answers.**

- *"Different objects must have different hashes."* Impossible: there are more possible inputs than outputs.
- *"Hashable means immutable."* Close, not equal. A tuple that contains a list is an immutable container and not hashable. An instance of an ordinary class is mutable and hashable, by identity.
- *"Hashing is encryption."* Encryption can be reversed with a key. A hash cannot be reversed.

**Re-read.** `foundations/02_data_representation.md` §6.2 to §6.5.

### B4 — IP → TCP (5 pts)

**Model answer.** "IP packets can be **lost, duplicated, reordered or delayed**. TCP gives every byte a sequence number: the receiver can put data in order and drop duplicates. It acknowledges what it received, and the sender retransmits what is not acknowledged: that repairs loss. Nothing repairs delay. A timeout only limits how long I wait, and after it I don't know what happened. There are two windows: the receive window protects the receiver's buffer, the congestion window protects the network. And TCP has two limits: an acknowledgement means that the data reached the other *kernel*, not that the application processed it; and TCP is a stream of bytes without message boundaries, so I must frame messages myself."

**Why it is right, step by step.**

| Failure of IP | TCP mechanism | How |
|---|---|---|
| Lost | ACK + retransmission | no ACK in time, or repeated ACKs for the same position → send again |
| Duplicated | Sequence numbers | bytes with a number already received are dropped |
| Reordered | Sequence numbers | early segments wait in the buffer until the gap is filled |
| Delayed | *none* | a timeout bounds the waiting; it does not say if the data arrived |

The windows answer a different kind of failure: too much data at once. Without them, IP would lose even more packets.

The first promise-limit costs money. Your service sends a payment, the other machine's kernel acknowledges the bytes, and then the process there crashes. TCP reports success; no payment exists. Only an answer from the *application* proves something. The second limit is a classic bug: two `send()` calls may arrive in one `recv()`, or one `send()` in three. Send a length first, or use a protocol that frames for you, such as HTTP.

**Marking (5 pts).**

- 1 pt: all four words.
- 2 pts: sequence numbers → reordering and duplication (1); ACK and retransmission → loss (½); windows → overload (½).
- 2 pts: delivered to the kernel, not processed (1); no message boundaries (1).

**Usual wrong answers.**

- *"TCP guarantees delivery."* Only while the connection lives. If the network stays broken, TCP gives up and reports an error, and you don't know how much arrived.
- *"One `send` equals one `recv`."* It often works on your own machine and fails in production.

**Re-read.** `foundations/03_networks_from_scratch.md` §2.5, §3.3 and §3.4.

### B5 — RTT cost (5 pts)

**Model answer.** "A new HTTPS connection costs one round trip for the TCP handshake, one for the TLS 1.3 handshake, and one for the request and its response. With 100 ms per round trip that is 300 ms before the server has done any work. With an open connection the same request costs 100 ms. That justifies connection pooling and keep-alive, and keeping services that talk a lot in one region. Flow control protects the *receiver*: it announces how much buffer is free. Congestion control protects the *network* that everybody shares: the sender guesses its capacity from losses and delays."

**Why it is right, step by step.**

```text
client                                   server        elapsed (RTT = 100 ms)
  │ ── SYN ───────────────────────────────▶ │
  │ ◀─────────────────────────── SYN-ACK ── │            100 ms   TCP ready
  │ ── ClientHello (with key share) ──────▶ │
  │ ◀──────── ServerHello, cert, Finished ─ │            200 ms   TLS ready
  │ ── Finished + GET /payments ──────────▶ │
  │ ◀──────────────────────────── 200 OK ── │            300 ms   first answer
```

Not counted: the DNS lookup (often cached), the server's own work, and transfer time. TLS 1.2 needs two round trips, so it adds 100 ms.

- **Flow control** is explicit: each ACK contains the *receive window*, "I have room for 64 KB more". One connection, one receiver.
- **Congestion control** is inferred, because no router tells the sender how busy it is. Classic TCP starts small and grows quickly (*slow start*), then adds a little per round trip, and cuts its rate clearly after a loss (*additive increase, multiplicative decrease*, AIMD).

**Marking (5 pts).**

- 2 pts: 1 + 1 + 1 = 3 round trips, with the three named; multiplied by the RTT.
- 1 pt: connection reuse (pooling, keep-alive).
- 2 pts: flow control → receiver (1); congestion control → shared network (1).

**Usual wrong answers.**

- *"One round trip, because it is one request."* The two handshakes come first.
- *Swapping the two controls.* Memory aid: *flow* = the bucket of one receiver, *congestion* = the traffic on a common road.

**Re-read.** `foundations/03_networks_from_scratch.md` §7.3 for the count, §3.3 for the two controls.

---

## Section C (30 pts)

### C1 — B-tree derivation (6 pts)

**Model answer.** "I need one row out of a billion, and the data is on disk in pages of 8 KB. Binary search over sorted keys needs about 30 steps, and at first almost every step is another page. The trick is to make the tree wide and not tall: one node is one page and holds hundreds of sorted keys, so each page read divides the search space by about 500 instead of by 2. A billion keys then need about four levels. The upper levels stay in memory, so a lookup is one or two real disk reads. Because the leaves are sorted, a range scan finds the first key and walks along the leaves. And a composite index on `(a, b, c)` is sorted by `a` first, so a condition must start at the left. The price is paid on writes: each index is another sorted structure that must be updated."

**Why it is right, step by step.**

1. log₂ 1,000,000,000 ≈ 30. So binary search needs about 30 comparisons.
2. With a **fan-out** (children per node) of 500: 500³ = 125 million, 500⁴ = 62.5 billion. Three levels are not enough for a billion, four are plenty.
3. The root is one page and the second level about 500 pages (4 MB). They are read by every lookup, so they are in the cache.
4. **Range scans:** `BETWEEN`, `ORDER BY key` and `key > x` need neighbours in key order. Leaves are sorted and linked to their neighbours, so after one descent the rest is a walk.
5. **Left-prefix rule:** think of a phone book sorted by last name, then first name. "Meier" and "Meier, Anna" are quick. "Anna" alone is not, because the Annas are spread over the whole book. For the same reason a range on `a` ends the useful prefix: inside `a > 1` the values of `b` start again for each `a`. So put equality columns first and the range column last.
6. **Write tax:** one `INSERT` into a table with six indexes writes one row and six index entries, in six different places, sometimes with a **page split** (a full page is divided in two). In PostgreSQL an `UPDATE` writes a new row version and usually new entries in all indexes, unless no indexed column changed and the page has room (a *HOT update*). A `DELETE` leaves the entries for vacuum to remove.

**Marking (6 pts).**

- 1 pt: problem stated in pages read, not in comparisons.
- 1½ pts: wide nodes, one node = one page, fan-out in the hundreds.
- 1 pt: height 3 to 4, upper levels cached.
- 1½ pts: range scans and left prefix, each explained by the sorting (¾ each).
- 1 pt: every index must be maintained on writes.

**Usual wrong answers.**

- *"A B-tree is a binary tree."* The B does not stand for binary. The whole point is a branching factor far above two.
- *"It is O(log n), that is why it is fast."* Binary search is O(log n) too. The gain is the *base* of the logarithm, 500 instead of 2.
- *"More indexes make the database faster."* They make some reads faster and all writes slower.

**Re-read.** `foundations/04_database_internals.md` §3.1 to §3.6; `week1_databases/03_indexes.md` §3 for composite indexes.

### C2 — WAL consequences (6 pts)

**Model answer.** "The write-ahead rule: the log record of a change reaches durable storage before the changed page does, and the commit record is durable before the commit is acknowledged. The data pages can be written later. From that follow: *fast commits*, because a commit is one sequential append plus one fsync, not many scattered page writes. *Crash recovery*, because replaying the log from the last checkpoint rebuilds what was only in memory. *Cheap rollback*, because an abort only marks the transaction as aborted, and nobody sees its row versions. And *replication*, because a standby that replays the same log has the same data."

**Why it is right, step by step.**

| Consequence | Derivation |
|---|---|
| Fast commits | A transaction that touches 20 pages would need 20 writes in 20 places. With the log it needs one append at the end of one file. Several transactions that commit at the same moment can even share one fsync (*group commit*). |
| Crash recovery | A **checkpoint** is a moment after which all older changes are known to be in the data files. After a crash, start there and repeat every logged change. A transaction without a commit record counts as aborted. |
| Cheap rollback | The log does not have to be read backwards. The status of the transaction id becomes "aborted", and the visibility rules (question C3) skip its versions. The time does not depend on the number of changed rows. |
| Replication | The log is a complete, ordered description of all changes. Send it to a second server and let it do "crash recovery" without end. Replication lag is the distance between the log written on the primary and the log replayed on the standby. |

A precise point for cheap rollback: it is a consequence of the log *together with* PostgreSQL's row versions. InnoDB, the storage engine of MySQL, changes rows in place and has to undo the changes one by one, so a large rollback takes long there, although it has a write-ahead log too.

**Marking (6 pts).**

- 2 pts: the rule: log durable (fsync) before the commit is acknowledged (1½); data pages later (½).
- 4 pts: four consequences, each **with** its reason (1 each; ½ for the name alone).

**Usual wrong answers.**

- *"The WAL makes writes faster because it writes less."* It writes more: the change is written twice, once to the log and once to the page. It is faster because the commit waits only for a sequential write.
- *"`synchronous_commit = off` can corrupt the database."* It can lose the last commits, up to about 600 ms with default settings. Order is kept, so what remains is consistent.
- *"The log is a backup."* It needs a base copy to start from, and it repeats a wrong `DELETE` faithfully.

**Re-read.** `foundations/04_database_internals.md` §4.2 to §4.8.

### C3 — MVCC (6 pts)

**Model answer.** "MVCC means multi-version concurrency control. A write does not overwrite a row, it creates a new version. In PostgreSQL each version carries `xmin`, the transaction that created it, and `xmax`, the one that deleted or replaced it. A snapshot records which transactions had committed at the moment it was taken. A version is visible if its creator had committed before the snapshot, or is my own transaction, and its deleter had not. So reads don't block writes and writes don't block reads. *Read Committed* takes a new snapshot for every statement, so two equal queries can give different results. *Repeatable Read* takes one snapshot for the whole transaction, so the view is stable, and a write to a row that somebody else changed since then fails with a serialization error. *Serializable* adds SSI: it tracks which transaction read what another one wrote, and aborts one when the pattern could be impossible in any serial order. That catches write skew."

**Why it is right, step by step.** One row, price 10, created by transaction 100. Transaction 205 changes it to 12:

```text
version 1: price=10   xmin=100   xmax=205
version 2: price=12   xmin=205   xmax=—

snapshot taken before 205 committed → creator 100 ✓, deleter 205 not committed → sees version 1 (10)
snapshot taken after  205 committed → version 1 was deleted; version 2 ✓       → sees version 2 (12)
```

Now a transaction runs `SELECT price` twice, and 205 commits between the two:

- **Read Committed:** second statement, new snapshot → 10, then 12. That is a *non-repeatable read*.
- **Repeatable Read:** same snapshot → 10 and 10.

**Write skew**, the anomaly that a snapshot alone allows: the rule is "one doctor must stay on call". Alice and Bob both read "2 on call" in their own snapshots, and each takes *their own* row off duty. The rows are different, so there is no write conflict. Both commit, and nobody is on call. **SSI** (serializable snapshot isolation) sees that each transaction read data that the other one changed, and aborts one with `40001`. The application must run it again.

**Marking (6 pts).**

- 2 pts: versions with creator and deleter (1), snapshot and visibility rule (1).
- ½ pt: readers and writers don't block each other.
- 1½ pts: snapshot per statement → Read Committed (¾); per transaction → Repeatable Read (¾).
- 2 pts: SSI tracks read-write dependencies and aborts (1); write skew named and explained (1).

**Usual wrong answers.**

- *"Repeatable Read locks the rows it reads."* Not in PostgreSQL. It reads old versions.
- *"With MVCC writers never wait."* Two writers of the *same row* do: the second waits for the first.
- *"SSI catches phantoms."* True, but PostgreSQL's Repeatable Read excludes them already. The anomaly that only Serializable catches is write skew.

**Re-read.** `foundations/04_database_internals.md` §5.3 to §5.13; `week1_databases/01_acid_and_isolation.md` §3.5.

### C4 — Exactly-once (6 pts)

**Model answer.** "Two generals can only talk through messengers who may be caught. Whatever number of confirmations they exchange, the last one may be lost, and its sender can't know. So over a channel that loses messages, certainty on both sides is impossible. For a sender it means: a missing acknowledgement does not prove that the operation did not happen. So I can only choose. *At most once*: never retry, and accept losses. *At least once*: retry in doubt, and accept duplicates. Exactly-once *delivery* can't be assumed. What I can build is an exactly-once *effect*: deliver at least once, give each operation a unique id, and store that id under a **unique constraint in the same transaction as the effect**. A repeated message violates the constraint, so its effect does not happen a second time."

**Why it is right, step by step.**

*The impossibility.* Assume a protocol that works with a fixed number of messages, and take the shortest one. Its last message may be lost, and the protocol must still work. So the last message was not needed, and a shorter protocol works. That contradicts "shortest". So there is none.

*The construction.*

```sql
BEGIN;
INSERT INTO processed_events (event_id) VALUES ('evt_81')   -- event_id is the PRIMARY KEY
  ON CONFLICT DO NOTHING RETURNING event_id;
-- one row back: first time, go on.   no row back: duplicate, skip the UPDATE
UPDATE balances SET amount_minor = amount_minor + 5000 WHERE merchant_id = 7;
COMMIT;
-- only now: acknowledge the message
```

Test it against each crash:

| Crash | State | After redelivery |
|---|---|---|
| before `COMMIT` | neither key nor credit exists | both are done: correct |
| after `COMMIT`, before the acknowledgement | both exist | key exists, credit skipped: correct |
| *wrong design:* key and credit in two transactions, crash between them | key without credit, or credit without key | money lost, or paid twice |

Why the constraint and not `if not exists: insert` in Python? Two copies of the message may be processed at the same moment. Both checks say "not there". That is the race of question A3. The unique constraint is checked by the database, atomically.

**The limit.** The construction works inside one database. If the effect is a call to a card network, your transaction can't include it. Then send the same idempotency key to the other side, or write the intent to an *outbox* table and reconcile.

**Marking (6 pts).**

- 1½ pts: Two Generals: the last acknowledgement can be lost (1), and what follows for the sender (½).
- 1½ pts: at-most-once → loss, at-least-once → duplicates (¾ each).
- 3 pts: unique id of the operation (1), **unique constraint** (1), **same transaction** as the effect (1). Full marks for C4 are only possible with both bold words.

**Usual wrong answers.**

- *"Kafka (or SQS FIFO) gives exactly-once."* Inside its own boundary and with its own conditions. Your database or an e-mail is outside. Ask: exactly once, *where*?
- *"Store the key in Redis first, then update the database."* Two systems, two commits, and a crash between them. See the last row of the table.
- *"Acknowledge first, then process."* That is at-most-once.

**Re-read.** `foundations/06_distributed_systems.md` §1.2; `week1_databases/07_nosql_and_orm.md` §5.3 for the code in Python.

### C5 — Consistency ladder + CAP (6 pts)

**Model answer.** "From strong to weak. *Linearizable*: every operation seems to happen at one instant between its start and its end, as if there were one copy. *Sequential*: all clients see one common order that respects each client's own order, but it may lag behind real time. *Causal*: an effect is never seen before its cause; independent operations may be seen in different orders. *Session guarantees*: I see my own writes, and I never go back in time. *Eventual*: if the writes stop, all copies become equal at some point. A balance needs linearizable per account. A product page can be eventual, from a cache with a time limit. A feed is eventual plus read-your-writes. CAP says: *during a network partition* a replicated system must give up linearizability or availability. The partition itself is not a choice. PACELC adds the everyday case: *else*, without a partition, I choose between latency and consistency."

**Why it is right, step by step.**

| Data | Model | What goes wrong with less | Why not more |
|---|---|---|---|
| Account balance | Linearizable, per account | a stale balance allows spending the same money twice | nobody needs one global order over all accounts |
| Product page | Eventual, cache with a TTL (*time to live*, for example 60 s) | an old description for a minute; the price is checked again at checkout | coordination would cost latency on every page view |
| Social feed | Eventual + read-your-writes | the author posts, does not see the post, and posts it again | other people don't notice a delay of seconds |

*CAP derived.* Two nodes hold a copy, and the link between them breaks. A client writes to node 1, another reads from node 2. Node 2 can answer with its old value: available, not linearizable. Or it can refuse: linearizable, not available. There is no third possibility, because it can't ask node 1.

*PACELC derived.* The link works. Shall a write wait until the second copy has it? Yes: each write costs a round trip. No: reads on the second copy may be stale. This decision is there on every request, not only on bad days.

**Marking (6 pts).**

- 2½ pts: five models with a correct sentence each (½ each).
- 1½ pts: three placements with a reason (½ each).
- 1 pt: CAP: only during a partition, C or A, and P is not optional.
- 1 pt: PACELC: else latency or consistency, with an example.

**Usual wrong answers.**

- *"Choose two of three."* You can't choose to have no partitions.
- *"The C in CAP is the C in ACID."* CAP's C is linearizability. The one in ACID means that declared constraints hold.
- *"Everything about money must be linearizable."* The balance check, yes. The monthly report, no.

**Re-read.** `foundations/06_distributed_systems.md` §3.4 and §3.5; `week1_databases/02_cap_and_distributed.md` §1 to §5.

---

## Section D (20 pts)

### D1 — Pipeline (5 pts)

**Model answer.** "CPython works in four stages. It *tokenizes* the text, *parses* the tokens into an abstract syntax tree, *compiles* the tree to bytecode, and then the interpreter loop *evaluates* the bytecode. A **code object** is the compiled result: immutable instructions, constants and names. A **frame** is one execution of a code object, with its local variables, a value stack and the current position. Each call creates one. A **function object** is a code object plus what it needs to run: the module's globals, the closure cells and the default values. Defaults are evaluated once, when the `def` statement runs. So a mutable default such as `acc=[]` is one list that all calls share."

**Why it is right, step by step.**

```python
def remember(x: int, acc: list[int] = []) -> list[int]:   # evaluated once, here
    acc.append(x)
    return acc


print(remember(1), remember(2))
print(remember.__defaults__)          # the list lives in the function object
print(remember.__code__.co_varnames)  # the names live in the code object


def remember_fixed(x: int, acc: list[int] | None = None) -> list[int]:
    if acc is None:
        acc = []                      # evaluated at every call
    acc.append(x)
    return acc


print(remember_fixed(1), remember_fixed(2))
```

```text
[1, 2] [1, 2]
([1, 2],)
('x', 'acc')
[1] [2]
```

- `def` is a statement that runs. It creates the function object and stores the default values in `__defaults__`.
- Line 1 shows `[1, 2]` twice because both results are the same list, and `print` runs after both calls.
- One function, called recursively 50 times, has one code object, one function object and 50 frames. `RecursionError` is the limit on the number of frames.
- The bytecode of *imported* modules is cached in `__pycache__/*.pyc`, so the first three stages are skipped at the next start.

**Marking (5 pts).**

- 1½ pts: the four stages in order.
- 1½ pts: code object, frame, function object (½ each).
- 1 pt: defaults are evaluated at definition time, once.
- 1 pt: the shared list (½) and the repair with `None` (½).

**Usual wrong answers.**

- *"Python is interpreted, so nothing is compiled."* It is compiled to bytecode, for a virtual machine and not for the CPU.
- *"The default is evaluated at the first call."* At `def`, even if you never call the function.
- *Confusing code object and frame.* Recipe and cooking: one recipe, many meals.

**Re-read.** `foundations/07_python_execution_model.md` §1.1 to §1.4.

### D2 — References (5 pts)

**Model answer.** "A Python variable is a name bound to an object. A call binds the parameter names to the *same objects* the caller passed. If the function mutates the object, the caller sees it. If the function rebinds the name, only the local name changes. Assignment works the same way: `a = b` copies the reference, so there are two names and one object, and I copy explicitly when I need independence. `is` asks whether two references point to the same object. `==` asks whether the values are equal, as the type defines it in `__eq__`. I use `is` only for singletons such as `None`. For small integers and some strings `is` seems to work, because CPython reuses those objects. That is an optimization and not a promise."

**Why it is right, step by step.**

```python
def mutate(xs: list[int]) -> None:
    xs.append(99)         # changes the object


def rebind(xs: list[int]) -> None:
    xs = [0]              # changes the local name only


data = [1, 2]
mutate(data)
rebind(data)
print(data)

alias = data              # second name, same object
copy = data.copy()        # new object
alias.append(7)
print(data, copy)
print(alias is data, copy == [1, 2, 99], copy is data)

a, b = int("5000"), int("5000")
print(a == b, a is b)
```

```text
[1, 2, 99]
[1, 2, 99, 7] [1, 2, 99]
True True False
True False
```

- After `xs = [0]`, `xs` points to a new list. The arrow from `data` never moved.
- `copy()` is *shallow*: the new list contains the same inner objects. For nested data use `copy.deepcopy`.
- The last line creates two integers at run time, so they are two objects with one value. With `int("100")` both would be `True`, because CPython keeps one object for each small integer. The largest cached value was 256 up to Python 3.14 and is 1024 since 3.15.

**Marking (5 pts).**

- 2 pts: parameters are names for the caller's objects (1); mutation visible, rebinding not, with an example (1).
- 1 pt: aliasing: two names, one object, copy when needed.
- 2 pts: `is` = identity, `==` = value (1); caching is an implementation detail, so `is` only for singletons (1).

**Usual wrong answers.**

- *"Lists are passed by reference and integers by value."* The mechanism is the same for both. An integer has no method that changes it, so you never see a mutation.
- *"`x += [1]` is the same as `x = x + [1]`."* For a list, `+=` mutates the object, and an alias sees it. `x + [1]` creates a new list.

**Re-read.** `foundations/07_python_execution_model.md` §2.2 to §2.5; `week2_python/05_internals_memory.md` §1.5.

### D3 — Scopes and closures (5 pts)

**Model answer.** "Python looks up a name in four places: Local, Enclosing functions, Global, Builtins. Which names are local is decided at *compile time*: if a function assigns to a name anywhere in its body, that name is local in the whole body. So reading it before the assignment raises `UnboundLocalError`, even if a global with that name exists. `global` and `nonlocal` change this. A closure captures the *variable*, not its value. So three lambdas made in a loop all see the last value of `i`. The fixes: a default argument, `lambda i=i: i`, because defaults are evaluated at definition, or a factory function, which gives each lambda its own variable."

**Why it is right, step by step.**

```python
from collections.abc import Callable

total = 10


def add(n: int) -> int:
    total = total + n        # the assignment makes `total` local everywhere in add()
    return total


try:
    add(1)
except UnboundLocalError as error:
    print(type(error).__name__)

late: list[Callable[[], int]] = [lambda: i for i in range(3)]
default = [lambda i=i: i for i in range(3)]


def make(value: int) -> Callable[[], int]:
    return lambda: value


factory = [make(i) for i in range(3)]
print([f() for f in late], [f() for f in default], [f() for f in factory])
```

```text
UnboundLocalError
[2, 2, 2] [0, 1, 2] [0, 1, 2]
```

- The compiler sees `total = …` in `add` and emits "load the *local* variable `total`" for the right side. The local slot is empty, hence the error. The global `total` is never looked at. With `global total` as the first line the function would work.
- `late`: all three lambdas refer to the same `i`. They run after the loop has ended, and `i` is 2.
- `default`: `i=i` copies the current value into `__defaults__` of each new function.
- `factory`: each call of `make` has its own variable `value`.

**Marking (5 pts).**

- 1 pt: LEGB in the right order.
- 2 pts: an assignment anywhere makes the name local (1); mechanical explanation of the error (1).
- 1 pt: closures capture variables, result `[2, 2, 2]`.
- 1 pt: both fixes (½ each).

**Usual wrong answers.**

- *"The error comes because the global is read-only in a function."* Reading a global is allowed. The name is not global here.
- *"All lambdas return 3."* `range(3)` ends with 2.
- *Forgetting that a class body is skipped:* methods don't see names of the class body; use `self.x` or `ClassName.x`.

**Re-read.** `foundations/07_python_execution_model.md` §3.2 to §3.5; `week2_python/03_decorators_exceptions.md` §0.

### D4 — Protocols (5 pts)

**Model answer.** "An *iterable* is an object I can get an iterator from, with `__iter__`. An *iterator* has `__next__`, which returns the next value or raises `StopIteration`, and its `__iter__` returns itself. A *generator* is an iterator that Python builds from a function with `yield`: the frame is suspended between the values, so it is lazy and needs little memory. `with` calls `__enter__` and `__exit__`, `for` calls `__iter__` and then `__next__`, `x[k]` calls `__getitem__`, and `x + y` calls `__add__`. For `obj.name` Python looks first for a data descriptor on the class, then in the instance's `__dict__`, then for a non-data descriptor or plain attribute on the class and its MRO, and at the end calls `__getattr__` if it exists. `__getattribute__` runs the whole search."

**Why it is right, step by step.**

```python
from collections.abc import Iterator


def countdown(n: int) -> Iterator[int]:
    while n > 0:
        yield n
        n -= 1


numbers = [3, 2, 1]
gen = countdown(3)
print(iter(numbers) is iter(numbers), iter(gen) is gen)
print(list(numbers), list(numbers))
print(list(gen), list(gen))


class Account:
    @property
    def balance(self) -> int:            # data descriptor
        return 100

    def close(self) -> str:              # function: non-data descriptor
        return "closed"


account = Account()
account.__dict__.update(balance=0, close="instance value")
print(account.balance, account.close)
```

```text
False True
[3, 2, 1] [3, 2, 1]
[3, 2, 1] []
100 instance value
```

- A list gives a *new* iterator each time, so you can loop twice. A generator is its own iterator, so it is empty after one pass.
- `balance` is a `property`. It defines `__set__`, so it is a **data** descriptor and wins against the instance dictionary.
- `close` is a function. It defines only `__get__`, so the instance dictionary wins. That `__get__` is also what turns `account.close` into a bound method in the normal case.
- `x + y`: if `type(x).__add__` returns `NotImplemented`, Python tries `type(y).__radd__`.

**Marking (5 pts).**

- 1½ pts: iterable, iterator, generator (½ each).
- 2 pts: four mappings (½ each).
- 1½ pts: attribute order: data descriptor before instance dictionary (½), instance dictionary before non-data descriptor and class attribute (½), `__getattr__` last (½).

**Usual wrong answers.**

- *"A generator is a list that is computed later."* It has no length, no index, and can be used once.
- *"The instance dictionary is searched first."* Not before data descriptors. Otherwise a `property` could be bypassed by accident.
- *Mixing up `__getattribute__` and `__getattr__`.* The first runs at every access, the second only when the normal search failed.

**Re-read.** `foundations/07_python_execution_model.md` §4.2 to §4.7; `week2_python/04_oop_mro.md` §5.1.

---

## Retention rule

Misses become review-queue flashcards automatically. The two hard-rule items, A3 and C4, each appear in **five costumes** in this program. If you missed either, your next session is to cover the right column, explain each connection aloud, and check.

**The race condition (A3): a decision based on a value that somebody else has changed since you read it.**

| Costume | The gap between read and write | The fix |
|---|---|---|
| Threads: `counter += 1` | LOAD … STORE | `threading.Lock` around the sequence |
| SQL: lost update | `SELECT` … `UPDATE` in Read Committed | one atomic `UPDATE … SET n = n + 1` |
| Django: `obj.n += 1; obj.save()` | the value is in Python between two queries | `F("n") + 1`, so that the database computes |
| Row lock: a decision that needs Python code | the same gap, longer | `SELECT … FOR UPDATE` closes it: others wait |
| Serializable or Repeatable Read | the gap exists, and the database detects the conflict | catch `40001`, run the whole transaction again |

**Exactly-once effect (C4): a missing answer does not tell you what happened, so you repeat, and the receiver must recognise the repetition.**

| Costume | Where the doubt comes from | What makes the repetition harmless |
|---|---|---|
| MQTT QoS 1 (*quality of service*, "at least once"; the terminals' protocol) | the PUBACK, MQTT's acknowledgement, is lost | an id in the message, unique in the database (`tooling/05_mqtt.md` §2) |
| Webhook: the provider calls your URL | your `200 OK` is lost, the provider sends again | the event id under a unique constraint |
| SQS, the AWS queue | the *visibility timeout* ends before you delete the message, so it is delivered again | an idempotent handler (`week3_infra/02_aws.md` §2) |
| gRPC deadline (the client's time limit for a call) | `DEADLINE_EXCEEDED`: the server may have finished the work | retry with the same request id (`tooling/06_rpc_grpc.md` §2) |
| Outbox relay: a worker that publishes events from a table | it crashes after publishing, before marking the row as sent | the consumer removes duplicates by event id (`week4_architecture/02_pubsub_messaging.md` §3) |
