# Workshop Project 2 — storelite: A Storage Engine From Scratch

> **Mission:** build the thing Foundations 4 described — an embedded key-value storage engine that evolves, commit by commit, from "append to a file" to "B-tree with a WAL," with crash-safety proven by tests that literally kill the process *and* by tests that simulate a power loss. **Portfolio pitch:** "I built a storage engine" is one of the strongest depth signals a backend profile can carry, and the git history *is* the pedagogy — each stage is a tagged release.

**Stack:** pure Python stdlib (`struct`, `os`, `zlib`, `bisect`), pytest + Hypothesis for the tests only. No run-time dependencies — that's part of the pitch. **Repo name:** `storelite`. **Effort:** 2 weeks (Day 13 and Days 15–28 of `workshop/00_WORKSHOP_TRACK.md`).

**The smallest version worth showing:** v0.1 to v0.4, one week: a log-structured store with a hash index, compaction, checksums and the crash tests. **Write by hand, without generated code:** recovery, the compaction swap, and the B-tree split.

---

## The evolution (each stage = a tagged release with its own README section)

### Know first

| Topic | Where | The one sentence you need |
|---|---|---|
| Buffers and `fsync` | `foundations/01_how_computers_run_programs.md` §6.2, §6.3 | `write` hands bytes to the operating system; only `fsync` asks for them on the disk |
| Bytes, framing, endianness | `foundations/02_data_representation.md` §1.3, §5.4 | A reader must know where a record ends |
| Pages, B-trees, LSM trees | `foundations/04_database_internals.md` §2, §3 | A wide tree needs few page reads |
| WAL | the same file, §4 | Log the change durably before you confirm it |
| Binary search | `week6_algorithms/01_complexity_arrays_strings.md` §5 | `bisect_left` finds the first position that isn't smaller |

### Three kinds of crash, and why `kill -9` isn't enough

An **acknowledged** write is one for which `set()` has returned. The promise of the whole project is: *acknowledged writes survive*. But survive what?

```text
your program      Python buffer ──write()──► OS page cache ──fsync()──► disk
process killed    lost                       SURVIVES                   survives
power loss        lost                       LOST                       survives
```

When you kill the process, the operating system keeps running and still owns the page cache. It writes the data to the disk later. So **a kill test can't find a missing `fsync`**. Measured with a store without any `fsync`: 205,633 acknowledged writes in 20 kills, none lost. The same store failed the simulated power loss in 300 of 300 runs. (Where this page quotes numbers from "the reference solution", they come from one complete implementation of this specification. Your numbers will differ.)

Therefore you need two test tools: a real `SIGKILL`, and a simulated disk that forgets what was not synced. For the second one, all file access must go through a small interface that you can replace. This is a port with two adapters (`week5_architecture/03_hexagonal_clean_onion.md` §2).

### The disk interface

```python
from typing import Protocol


class Disk(Protocol):
    def names(self) -> list[str]: ...
    def size(self, name: str) -> int: ...                       # creates an empty file if missing
    def read(self, name: str, offset: int, length: int) -> bytes: ...
    def write(self, name: str, offset: int, data: bytes) -> None: ...
    def truncate(self, name: str, size: int) -> None: ...
    def fsync(self, name: str) -> None: ...
    def replace(self, src: str, dst: str) -> None: ...
    def remove(self, name: str) -> None: ...
    def sync_dir(self) -> None: ...                             # makes names durable
    def close(self) -> None: ...
```

Write `RealDisk(root)` yourself with `os.open`, `os.pread`, `os.pwrite`, `os.ftruncate`, `os.fsync`, `os.replace` and `os.remove`. These functions have no buffer in Python. Three details:

- `os.pwrite` returns the number of written bytes. Check it.
- A new or renamed file needs a sync of the *directory*, or its name can disappear after a power loss, although its content is safe. Open the directory with `os.open(path, os.O_RDONLY)` and call `os.fsync` on it.
- On macOS, `os.fsync` hands the data to the drive, which may keep it in its own cache. `fcntl.fcntl(fd, fcntl.F_FULLFSYNC)` also empties that cache and is much slower. Decide, and write it into ADR-002.

### The simulated disk (test tool, complete)

Save as `tests/simdisk.py`, create an empty `tests/__init__.py`, and add `pythonpath = ["."]` to `[tool.pytest.ini_options]`, so that tests can import it as `tests.simdisk`. The class keeps two versions of everything: what the program sees, and what a power loss leaves.

```python
import random


class PowerLoss(BaseException):
    """Not an Exception, so that no `except Exception` in the store can hide it."""


class SimDisk:
    def __init__(self, seed: float = 0) -> None:
        self.rng = random.Random(seed)
        self.files: dict[str, int] = {}                  # name -> file id, as the program sees it
        self.durable_files: dict[str, int] = {}          # name -> file id after a power loss
        self.data: dict[int, bytearray] = {}             # current content
        self.durable: dict[int, bytearray] = {}          # content at the last fsync
        self.pending: dict[int, list[tuple[int, bytes | None]]] = {}   # changes since then
        self.next_id = 0
        self.ops = 0
        self.fail_at: int | None = None                  # the power fails at this operation

    def _tick(self) -> None:
        self.ops += 1
        if self.fail_at is not None and self.ops >= self.fail_at:
            raise PowerLoss

    def _id(self, name: str) -> int:
        if name not in self.files:
            i = self.next_id
            self.next_id += 1
            self.files[name] = i
            self.data[i], self.durable[i], self.pending[i] = bytearray(), bytearray(), []
        return self.files[name]

    @staticmethod
    def _apply(buf: bytearray, offset: int, chunk: bytes | None) -> None:
        if chunk is None:                                # None means: truncate at offset
            del buf[offset:]
            return
        if len(buf) < offset:
            buf.extend(bytes(offset - len(buf)))         # a hole is filled with zeros
        buf[offset:offset + len(chunk)] = chunk

    def _change(self, name: str, offset: int, chunk: bytes | None) -> None:
        i = self._id(name)
        self._apply(self.data[i], offset, chunk)
        self.pending[i].append((offset, chunk))
        self._tick()

    def names(self) -> list[str]:
        return sorted(self.files)

    def size(self, name: str) -> int:
        return len(self.data[self._id(name)])

    def read(self, name: str, offset: int, length: int) -> bytes:
        return bytes(self.data[self._id(name)][offset:offset + length])

    def write(self, name: str, offset: int, data: bytes) -> None:
        self._change(name, offset, bytes(data))

    def truncate(self, name: str, size: int) -> None:
        self._change(name, size, None)

    def fsync(self, name: str) -> None:
        self._tick()                                     # the power can fail before it is done
        i = self._id(name)
        self.durable[i], self.pending[i] = bytearray(self.data[i]), []

    def replace(self, src: str, dst: str) -> None:
        self.files[dst] = self.files.pop(src)
        self._tick()

    def remove(self, name: str) -> None:
        del self.files[name]
        self._tick()

    def sync_dir(self) -> None:
        self._tick()
        self.durable_files = dict(self.files)

    def close(self) -> None:
        pass

    def after_power_loss(self) -> "SimDisk":
        new = SimDisk(self.rng.random())
        names = self.files if self.rng.random() < 0.5 else self.durable_files
        for name, i in names.items():
            buf = bytearray(self.durable[i])
            for offset, chunk in self.pending[i]:
                r = self.rng.random()
                if r < 0.4:
                    continue                             # this change never reached the disk
                if r < 0.7 and chunk is not None:        # only the first part did: a torn write
                    chunk = chunk[:self.rng.randrange(len(chunk) + 1)]
                self._apply(buf, offset, chunk)
            j = new._id(name)
            new.data[j], new.durable[j] = bytearray(buf), bytearray(buf)
        new.durable_files = dict(new.files)
        return new
```

The model is simple but unfriendly in the right places: unsynced writes disappear, arrive partly, or arrive while an *earlier* one is missing. The operating system and the disk are allowed to do all of this. Names change either completely or not at all, which is simpler than reality.

### The kill test (test tool, complete)

The child process writes forever and prints each number *after* `set` has returned. The parent kills it and checks every number that it has read.

```python
# tests/crash_child.py      run as: python tests/crash_child.py <directory> <first number>
import itertools
import sys

from storelite import open_store

store = open_store(sys.argv[1])
for i in itertools.count(int(sys.argv[2])):
    store.set(b"key-%08d" % i, b"value-%d" % i * 20)
    if i % 1000 == 999:
        store.compact()                    # a no-op in v0.1 and v0.2
    print(i, flush=True)                   # the acknowledgement
```

```python
# tests/test_kill.py
import pathlib
import random
import subprocess
import sys
import time

from storelite import open_store


def test_acknowledged_writes_survive_sigkill(tmp_path: pathlib.Path) -> None:
    first = 0
    for _ in range(5):                     # the same directory: recovery must work repeatedly
        child = subprocess.Popen(
            [sys.executable, "tests/crash_child.py", str(tmp_path), str(first)],
            stdout=subprocess.PIPE, text=True,
        )
        time.sleep(0.2 + random.random() * 0.4)
        child.kill()                       # SIGKILL: no cleanup code runs
        out, _ = child.communicate()
        acked = [int(x) for x in out.splitlines(keepends=True) if x.endswith("\n")]
        first = acked[-1] + 1 if acked else first
        store = open_store(str(tmp_path))
        for i in range(first):
            assert store.get(b"key-%08d" % i) == b"value-%d" % i * 20
        store.close()
    assert first > 0, "the child never confirmed a write"
```

`open_store(path)` is the public entry point of the package. In each release it returns the newest store class with a `RealDisk`, so both test files stay unchanged from v0.1 to v0.6. (For v0.1, check a random sample of 50 keys instead of all: each `get` reads the whole file.)

### Day 13 — design document and ADR-001

Write `docs/design.md` (template in `workshop/00_WORKSHOP_TRACK.md` §2.3) and ADR-001, "log-structured or page-oriented". You build both, so the ADR decides only which one `open_store` returns at the end.

| | Log-structured (v0.2–v0.4) | Page-oriented (v0.5–v0.6) |
|---|---|---|
| A write | one append | change a page, later write it |
| A point read | dict lookup + one read | walk down 3 or 4 pages |
| A range scan | not possible in order | natural |
| Memory | all keys | a few pages |
| Clean-up | compaction | reuse of free pages |

### v0.1 — Log store (Day 15)

**Interface**, for all stages:

```python
class Store(Protocol):
    def set(self, key: bytes, value: bytes) -> None: ...   # durable when it returns
    def get(self, key: bytes) -> bytes | None: ...
    def delete(self, key: bytes) -> None: ...              # deleting an unknown key is not an error
    def compact(self) -> None: ...
    def close(self) -> None: ...
```

**Steps.** (1) `RealDisk`. (2) A simple record: 4 bytes key length, 4 bytes value length, key, value. (3) `set` = append + `fsync`. (4) `get` reads the file from the start and remembers the *last* match. Reading backwards sounds faster, but it isn't possible with this format: a record begins with its length, so from the end you can't find where the last one starts. (5) For `delete`, use the value length `0xFFFFFFFF` as a mark for now. (6) The kill test. (7) Measure `get` for 100, 1,000 and 10,000 records.

**Expected:** `get` time grows in a straight line with the file. The reference solution managed about 700 reads per second at 1,000 records. Record your number; the whole project is honest numbers.

### v0.2 — Hash index (Day 16, the bitcask model)

A dictionary in memory maps `key → (offset of the value, length)`. It is built by one scan at the start. `get` becomes one lookup and one `read`. (Bitcask is the storage engine of the database Riak that made this design known.)

**State the trade in the README:** O(1) reads; opening takes time proportional to the file; all keys must fit into memory.

**Order inside `set`:** append, `fsync`, *then* change the dictionary. If the write fails, the dictionary must not point to it.

**Calculate the memory** before you measure it: one entry needs the key object (33 bytes + key length in CPython), a tuple with two integers, and the slot in the dictionary, together roughly 200 to 250 bytes. Ten million keys need more than 2 GB. That is the limit of the design.

### v0.3 — Compaction + tombstones (Day 17)

**Problem.** The log only grows. One counter that is updated a million times needs a million records, and only the last is useful.

**Segments.** Instead of one file there is a list: `000001.seg`, `000002.seg`, … Only the newest one is written. When it reaches its maximum size, it's closed and a new one begins. Index entries now contain the segment name. A **tombstone** is a record that says "this key is deleted". It is necessary, because older segments still contain the key.

**Compaction** copies the live records of all *closed* segments into one new segment and removes the old ones.

⚠️ **The trap: deleted keys that come back.** The obvious way is to write a temporary file, rename it over the newest closed segment, and delete the older ones. Follow a key `a`:

```text
000001.seg   set a = 1
000003.seg   delete a          compaction: a is dead, so the merged file contains neither record
             ── rename merged file over 000003.seg ──
             ── power loss before 000001.seg is deleted ──
restart      000001.seg says a = 1, and nothing says otherwise: a is alive again
```

The reference solution was tested with this mistake: it passed all runs without a crash and showed resurrected keys in 26 of 300 runs with a power loss.

**The solution is a single point of change.** A small file `MANIFEST` contains the ordered list of valid segments (JSON is fine). A segment that isn't in the list doesn't exist.

```text
compact():
    if there is no closed segment: return
    write all live records of the closed segments to a NEW segment number
    fsync the new segment, sync_dir
    write MANIFEST.tmp = [new segment, active segment], fsync it
    replace(MANIFEST.tmp, MANIFEST), sync_dir        ← from here on, the new state is valid
    change the index entries, remove the old files
open():
    read MANIFEST, remove every file that is not in it, load the segments in this order
```

`os.replace` renames in one step: another process, or a restart, sees either the old or the new file, never half of it. It says nothing about durability. That is why the content is synced *before*, and the directory *after*. Use the same function to add a new active segment.

**The property test, the most valuable test of the repo.** Hypothesis generates random sequences of operations and compares the store with a plain `dict`, the *model* (`week4_architecture/03_testing.md` §5). `RuleBasedStateMachine` is its class for tests with state: each `@rule` is an operation, each `@invariant` is checked after every step. The frame:

```python
from hypothesis import settings
from hypothesis import strategies as st
from hypothesis.stateful import RuleBasedStateMachine, invariant, rule

from storelite.segments import SegmentStore
from tests.simdisk import SimDisk

keys = st.sampled_from([b"a", b"b", b"c", b"d", b""])      # few keys, so that they collide often


class StoreMachine(RuleBasedStateMachine):
    def __init__(self) -> None:
        super().__init__()
        self.disk = SimDisk()
        self.model: dict[bytes, bytes] = {}
        self.store = SegmentStore(self.disk, max_segment=64)   # tiny, so that rotation happens

    @rule(key=keys, value=st.binary(max_size=40))
    def set(self, key: bytes, value: bytes) -> None:
        self.store.set(key, value)
        self.model[key] = value

    # yours: delete, compact, reopen (a new SegmentStore on the same disk)

    @invariant()
    def same_as_model(self) -> None:
        for key in (b"a", b"b", b"c", b"d", b""):
            assert self.store.get(key) == self.model.get(key)


StoreMachine.TestCase.settings = settings(max_examples=300, stateful_step_count=40)
TestStore = StoreMachine.TestCase
```

If a sequence fails, Hypothesis shrinks it to the shortest one that still fails and prints it as Python code. Copy it into a normal test.

**Acceptance:** property test green; after 10,000 updates of 10 keys and one `compact()`, the directory is smaller than 2 × the live data + one segment.

### v0.4 — Binary format + checksums (Days 18–19)

**The record.** Big-endian (the most significant byte first), 16 bytes of header:

```text
offset  size  field
0       2     magic "SL"        "is this our file?"
2       1     version = 1
3       1     type: 1 = set, 2 = delete
4       4     key length
8       4     value length
12      4     CRC32 over bytes 0–11 + key + value
16      …     key, then value
```

In Python this is `struct.Struct(">2sBBIII")`; `>` means big-endian without padding. **CRC32** (`zlib.crc32`) is a checksum that finds accidental damage. It doesn't protect against an attacker. The key `k1` with the value `hello` is this record, checked with the reference solution:

```text
53 4c 01 01 00 00 00 02 00 00 00 05 ba d0 c6 2b 6b 31 68 65 6c 6c 6f
 S  L  v  t  key len=2   value len=5  crc32       k  1  h  e  l  l  o
```

**The scan rules.** Stop at a record if the header is incomplete, magic, version or type are unknown, a length is above your limit (for example 1 KiB for keys, 1 MiB for values), the body is incomplete, or the CRC is wrong. Check the lengths *before* you read the body: a damaged length field could otherwise ask for 4 GB.

**What does the stop mean?** That depends on the place:

| Bad record in … | Meaning | Reaction |
|---|---|---|
| the active segment | the last write was torn by a crash; it was never confirmed | the log ends here: **truncate the file at this point**, `fsync`, continue |
| a closed segment | it was synced long ago, so this is damage | raise `CorruptionError`, never continue silently |

⚠️ The truncation isn't cosmetic. If you leave the garbage and append behind it, everything works until the *next* restart. Then the scan stops at the old garbage and loses all records after it, including confirmed ones. Without the truncation the reference solution failed 25 of 300 runs. This is why the test must crash more than once.

**Tests**

1. *Every cut.* Write four records, then for each length from 0 to the end: a log cut at this length must return exactly the records that are complete. (The four records were 103 bytes in the reference test, so 104 cases.) A cut that removes a confirmed record loses it, of course; the claim is "never an exception, never a wrong value, and all complete records".
2. *Every flipped byte.* Invert one byte, for each position. The scan must return only the records before it.
3. *Power loss.* The central test. Write it with this shape:

```text
for seed in range(300):
    disk, model = SimDisk(seed), {}
    repeat 4 times:                                   # several crashes on the same disk
        disk.fail_at = disk.ops + random(5, 120)
        try:
            store = open(disk); compare every key with model
            80 random operations: set 60 %, delete 25 %, compact 15 %
            before each one remember it as `pending`; after it returned, update model
        except PowerLoss: pass
        disk = disk.after_power_loss()
        if an operation was pending: its key may have the old OR the new value; take over what you find
```

The last line is important: a write that wasn't confirmed may exist or not. Both are correct. Everything else must be exact.

**Acceptance:** all three green, and then a proof that the tests can fail: remove one `fsync` (use a parameter or a test subclass) and see test 3 become red while the kill test stays green. Put this table into the README.

### Day 20 — the benchmark harness

A script `run.py` in the folder `bench/` measures, for any store: durable writes per second, reads per second in random order, time to open. Use keys of 16 and values of 100 bytes, a fixed random seed, three repetitions, the median. Name the machine and the file system. `practice/harness/bench.py` shows the idea for functions.

### v0.5 — On-disk B-tree (Days 22–23)

**Problem.** The hash index can't answer "all keys from `2026-11` to `2026-12`", and it needs all keys in memory. A B-tree solves both.

**The page.** The file `tree` is an array of pages of 4,096 bytes. Page number × 4096 is the offset.

```text
page header (7 bytes)   type: 1 = leaf, 2 = inner · number of keys (2 bytes) · CRC32 of the rest
leaf                    for each key, sorted: key length (2), value length (2), key, value
inner                   first child (4), then for each separator key: key length (2), child (4), key
```

In an inner node, `children` has one more entry than `keys`. The child left of `keys[i]` contains keys smaller than it; the child right of it contains keys that are equal or greater. Limit key + value to 1,000 bytes, so that at least four entries fit into a leaf.

**Fan-out arithmetic** for 16-byte keys and 100-byte values:

```text
leaf      (4096 - 7) / (2 + 2 + 16 + 100)      = 34 entries
inner     (4096 - 7 - 4) / (2 + 4 + 16)        = 185 separators, 186 children
capacity  height 2: 186 x 34 = 6,324     height 3: 186 x 186 x 34 = 1.2 million
          (full pages; after random inserts, pages are about 70 % full)
```

**Day 22: search.** Load a page into a `Node(kind, keys, values_or_children)`. In an inner node go to `children[bisect_right(keys, key)]`; in a leaf look at `bisect_left(keys, key)`. The difference matters: a separator equals the first key of its *right* child, so an equal key must go right.

**Day 23: insert, split, scan.** Changing a page in place is dangerous: a power loss in the middle leaves half a page. The simplification that you document: **copy-on-write**. A changed page gets a new page number, so its parent changes, too, up to the root. The old tree stays untouched.

```text
insert(page_id, key, value) -> (new_page_id, separator | None, right_page_id | None):
    node = load(page_id)
    leaf:   put the entry into a copy of the lists
    inner:  i = bisect_right(keys, key)
            (a, sep, b) = insert(children[i], key, value)
            children[i] = a;  if sep: insert sep at keys[i] and b at children[i + 1]
    if the node fits into one page: write it to a new page, return (id, None, None)
    split by BYTES at about half:
        leaf:   right part keeps its first key, and this key is also the separator (it is copied)
        inner:  the middle key goes up and stays in neither half (it is moved)
at the top: if the root was split, create a new root with one key and two children
```

**The commit.** Which page is the root? Pages 0 and 1 are **meta pages**: magic, version, transaction number, root page, number of pages, CRC. A commit writes the new pages, calls `fsync`, writes the meta page number `transaction % 2`, and calls `fsync` again. On opening, the valid meta page with the higher transaction number wins. If the last commit was torn, the other one still describes the complete old tree. (The database LMDB works in this way.)

**Range scan.** In textbooks each leaf points to the next one. With copy-on-write this doesn't work: a new copy of a leaf would force a change of its left neighbour, and so on through the whole tree. Go down recursively instead: in each inner node visit only the children from index `bisect_right(keys, start)` to index `bisect_left(keys, end)`, both included, and `yield from` each.

**Deletion.** Remove the entry from the leaf and don't merge pages. PostgreSQL's `VACUUM` also removes only index pages that are completely empty. **Document the second simplification:** old page versions are never reused, so the file grows. `compact()` may write a new file.

**Tests:** the property test, with a rule that compares `list(scan(a, b))` with the sorted dictionary; 400 keys with values up to 300 bytes, so that splits happen; a function `check_tree()` that verifies sorted keys, separators and equal depth of all leaves.

<details markdown="1">
<summary><strong>Hints for the B-tree</strong></summary>

1. *Splitting by number instead of by bytes* fails with values of different sizes: one half can still be larger than a page. Find the position where the sum of sizes reaches the half, but leave at least one key on each side.
2. *Keys disappear after a split of an inner node:* you copied the middle key and kept it in the right half together with its child. Count: `len(children) == len(keys) + 1` must hold for both halves.
3. *A page that this transaction has already copied* needn't be copied again. Keep a dictionary `dirty: page_id → Node`. Pages in it may be changed directly. v0.6 needs exactly this.
4. *Sorted inserts* fill pages badly: with a split in the middle, the left halves are never touched again. In the reference solution, 20,000 sorted keys needed 1,176 leaves at 50 %, random ones 835 leaves at 70 %. Real databases split at the right edge for this case.

</details>

### v0.6 — WAL (Day 24)

**Problem.** A single `set` in v0.5 writes three or four pages and two `fsync` calls. With a **write-ahead log** a write is durable after one short append, and the pages can wait.

```text
set / delete:   append record to `wal` → fsync → acknowledge → change the pages in memory (dirty)
checkpoint():   write dirty pages → fsync tree → write meta page → fsync tree
                → truncate wal to 0 → fsync wal
open():         choose the meta page → apply all valid WAL records to memory → cut a torn tail
```

Reuse the record format and the scan of v0.4. Call `checkpoint()` after every N operations, for example 1,000. `compact()` of the common interface calls `checkpoint()`.

**The order in `checkpoint` is everything.** Here the reference solution was changed in one place at a time, and the power-loss test ran with 300 seeds:

| Mistake | Runs that failed | Reason |
|---|---|---|
| WAL truncated *before* the pages are durable | 198 | the only durable copy is gone |
| only one `fsync` for pages and meta page together | 36 | the meta page can arrive first and point to garbage |
| only one meta page instead of two | 15 | a torn meta page leaves no valid tree |

**Why may a crash happen between the meta page and the truncation?** Then the WAL is applied to a tree that already contains its changes. "Set k to v" and "delete k" have the same result when they are repeated. That is idempotence, and it is the reason why the log contains final values and not "add 5".

**Acceptance for the whole project:** the kill test of v0.1, the property test of v0.3 and the power-loss test of v0.4 pass on v0.6 without a change. And: count the `fsync` calls per `set` with a small `CountingDisk` wrapper. Expected: 1.0 plus 3 / N for the checkpoints.

### v0.7 — The honest benchmark (Day 25)

`bench/` compares both of your stores with **SQLite** (module `sqlite3`) on the same workload. The comparison is only fair with the same promise:

```python
import sqlite3

conn = sqlite3.connect("bench.db", isolation_level=None)      # every statement is its own transaction
conn.execute("PRAGMA journal_mode = WAL")
conn.execute("PRAGMA synchronous = FULL")                     # fsync at each commit, like yours
conn.execute("CREATE TABLE IF NOT EXISTS kv (k BLOB PRIMARY KEY, v BLOB) WITHOUT ROWID")
```

`WITHOUT ROWID` stores the rows in the primary-key B-tree itself, like your tree. **Predict first:** by which factor will you lose, for each column?

<details markdown="1">
<summary><strong>One measured run, and how to read it</strong></summary>

Reference solution on a small Linux cloud machine with SSD, Python 3.10, 16-byte keys, 100-byte values. Your numbers will differ.

| Store | Durable writes/s (1,000 keys) | Writes/s without `fsync` (20,000 keys) | Reads/s | 1,000 rows by range |
|---|---|---|---|---|
| segments + hash | 5,900 | 703,000 | 1,260,000 | not possible |
| B-tree + WAL | 4,800 | 37,700 | 1,100,000 | 0.1 ms |
| SQLite | 4,600 | 139,000 | 365,000 | 0.4 ms |

- **Durable writes are equal.** Each store waits for one `fsync` per write, about 0.2 ms here. The language doesn't matter when the disk decides. On a laptop with a real cache flush all three can fall to a few hundred per second.
- **Without `fsync`** you see the engines themselves. Your B-tree is almost 4 times slower than SQLite, because it copies Python lists on every insert. The hash store is fast because it does almost nothing.
- **The point reads look better than SQLite, and that isn't a victory.** SQLite interprets a SQL statement for each call, and your store is a dictionary lookup in the same process. All data was in memory.
- **What the table hides:** SQLite has transactions over several keys, several processes at the same time, a memory limit, reuse of free pages. Your file had 30.6 MB for about 2.3 MB of data, because copy-on-write never reuses a page.

</details>

**Write the loss analysis**: one paragraph per column that says *why*, and a list of what SQLite does that yours doesn't. This demonstrates more understanding than winning would. If you win a column, be more suspicious, not less: ask what the other side does in that time.

### Days 26–28

README with the file-format tables and the "test × mistake" table; blog post *"I built a storage engine"*; debugging session 1 from `workshop/08_debugging_gym.md` on a branch of this repo. Suggested ADRs: ADR-001 log or pages, ADR-002 what `fsync` means on macOS and Linux, ADR-003 a manifest instead of file names, ADR-004 copy-on-write instead of in-place pages.

### When it doesn't work

| Symptom | Look at |
|---|---|
| The kill test fails only sometimes | You acknowledge before `write`, or a Python file object buffers. Use `os.pwrite` |
| `value` of another key is returned | The offset in the index points to the record, not to the value |
| Property test: a deleted key is back after `reopen` | Segments are loaded in the wrong order, or the tombstone was dropped too early |
| Power-loss test: `CorruptionError` in a closed segment | The segment was closed without a last `fsync` |
| `struct.error: argument out of range` | A length above the field's maximum; check the limits in `set` |
| Tests are very slow | `fsync` on a real disk. Use `SimDisk` for everything except the kill test and the benchmark |

## Concepts exercised

Pages and why they're the unit · B-trees derived then *built* (fan-out, splits, range scans, left-prefix intuition: a sorted structure can only use the beginning of a key) · WAL and crash recovery · hash index trade-offs · LSM ideas (compaction, tombstones, segments — your v0.2–0.4 *is* half an LSM; say so. The other half would be sorted segments and a sorted table in memory) · serialization, endianness, checksums · atomic rename · fsync semantics · property-based testing · amortized analysis (compaction cost accounting).

**The last point with numbers.** Compaction copies live data again. If you compact when half of the log is dead, each round copies L live bytes and frees L dead bytes. So each byte that the user writes causes about one more written byte: a *write amplification* of about 2. If you wait until 80 % is dead, the copy costs L for 4 L of new data, about 1.25, and the price is five times the space.

## Interview stories this buys

"Explain how databases store data" → *"I built one — here's my B-tree page layout and what node splits cost."* · "What's a WAL?" → *"The rule is log, fsync, acknowledge, apply. My tests kill the process and also simulate a power loss, and every acknowledged write survives; here's the recovery code."* · "B-tree vs LSM?" → you've built the halves of both; compare from experience. · "How do you test something hard?" → *"My kill test was green without any fsync. That's how I learned that it tests the process and not the disk, so I wrote a simulated disk that forgets unsynced data."*

### The demo (five minutes)

1. (30 s) One sentence and the "acknowledged writes survive" promise.
2. (60 s) `xxd` on a segment file: read one record aloud, byte by byte.
3. (90 s) Run the power-loss test. Then switch off one `fsync` and run both tests again: kill test green, power-loss test red.
4. (60 s) The checkpoint order, and what each wrong order loses.
5. (60 s) The benchmark table with the columns that you lose, and why.

Be ready for: "What if the disk lies about `fsync`?" (You can't repair that in software; checksums detect the damage, replication covers it.) · "How would you support two writers?" · "How would you group several commits into one `fsync`?"

## Stretch

Bloom filters over segments: a small bit array that answers "surely not here" or "maybe here", so that a read can skip segments (measure false-positive rate vs size — Foundations 2 hashing again) · a tiny SQL layer (`SELECT v WHERE k = …`) with a hand-rolled tokenizer/parser — connecting your C++ Turing-machine story to the Python portfolio · concurrent readers via an RWLock (a lock that many readers or one writer can hold), with the race-condition test that justifies it.
