# Workshop Project 8 — The Debugging Gym

> **Mission:** make debugging a *trained* skill instead of a hopeful improvisation. Reading gives you diagnostic checklists; only reps give you the reflex. This is a recurring practice (three formal sessions on days 27, 53, 105, plus every chaos drill in the other projects) built on one idea: **you cannot get good at debugging without bugs — so plant them, then hunt them with real tools under the real discipline.** **Portfolio pitch:** a `debugging-gym` repo of reproducible bugs + your written diagnoses is unusual and demonstrates methodical thinking; the *log* is the artifact.

**Stack:** whatever the host project uses, plus the observability toolkit: `pdb`/`breakpoint()`, `py-spy`, `tracemalloc`, `memray`, `cProfile`/`snakeviz`, logging, `gdb` for the brave. **Deliverable:** `debugging-log.md` — every hunt written up.

**What this page contains.** Ten small broken programs, complete and ready to run, with hints and a collapsed diagnosis. They train the method and the tools. After them comes the planted-bug protocol for your own projects, where nobody has written the solution for you. You need only Python 3.12 or newer; the tools are named where they help.

---

## The method (the transferable skill — memorize it)

The reading's "server is slow → check…" sequences teach *where* to look; this teaches *how*, as a repeatable loop that works on bugs you've never seen:

1. **Reproduce reliably.** A bug you can't reproduce, you can't fix. Shrink to the smallest input/condition that triggers it. (Half of "hard" bugs are solved here.)
2. **Observe, don't guess.** Get data before forming theories: logs, a profiler, a debugger, a metric. The cardinal sin is changing code on a hunch.
3. **Bisect the problem space.** Binary-search the cause: git bisect across commits, or bisect the data/execution path (does it happen with half the input? before or after this line?). Week 6's binary search, applied to reality.
4. **Form one hypothesis, make one prediction, test it.** "If it's X, then Y will be true." Change one variable at a time.
5. **Fix the cause, not the symptom** — and **add the test that would have caught it.** A bug without a regression test is a bug scheduled to return.
6. **Write it up.** Root cause, how found, the fix, the lesson. This is the postmortem habit at unit scale.

### The method on one small bug, from start to end

This program builds job records for taskforge. A payout gets the tag `money`. Somebody reports: "Sometimes an e-mail job has the tag `money`."

```python
"""method.py: build job records. Something is wrong with the tags."""


def new_job(name: str, tags: list[str] = []) -> dict[str, object]:
    if name.startswith("payout"):
        tags.append("money")
    return {"name": name, "tags": tags}


if __name__ == "__main__":
    print(new_job("email-1"))
    print(new_job("payout-7", ["urgent"]))
    print(new_job("email-2"))
    print(new_job("payout-8"))
    print(new_job("email-3"))
```

```text
{'name': 'email-1', 'tags': []}
{'name': 'payout-7', 'tags': ['urgent', 'money']}
{'name': 'email-2', 'tags': []}
{'name': 'payout-8', 'tags': ['money']}
{'name': 'email-3', 'tags': ['money']}
```

1. **Reproduce and shrink.** The last line is wrong. Which earlier calls are needed? Remove `email-1`: still wrong. Remove `payout-7`: still wrong. Remove `payout-8`: correct. Two calls are enough: `new_job("payout-8")`, then `new_job("email-3")`. Notice what we learned without reading any code: the result of a call depends on an *earlier* call. So something is remembered between calls.
2. **Observe.** What can a function remember? Global variables, and its default values. Python stores the defaults in `__defaults__`. Print it before and after a payout:

```text
([],)
(['money'],)
```

3. **Bisect.** `payout-7` did no harm and `payout-8` did. The difference between them: `payout-7` passed its own list.
4. **Hypothesis and prediction.** "All calls without `tags` share one list. *Then* the lists of two e-mail jobs must be the same object." Test: `a["tags"] is b["tags"]` prints `True`. The prediction could have failed, and that is what makes it a test.
5. **Fix the cause.** The default expression `[]` is evaluated once, when `def` runs. Use `tags: list[str] | None = None`, and in the body `tags = [*tags] if tags else []`. This also copies the caller's list, which the old code changed. Removing the tag `money` from e-mails afterwards would fix the symptom only. The regression test: create a payout, then an e-mail, and assert that the e-mail has no tags.
6. **Write it up.** One entry in the log, in the format at the end of this page.

It took longer than guessing would for such a small bug. The same six steps work when the program has 50,000 lines and you didn't write it.

### Three rules that save the most time

- **Read the evidence literally.** "Lookup fails for 120, 140, 160" is evidence. "The index is broken" is an interpretation.
- **After 20 minutes without progress, write down** what you know, what you assume, and how you could check each assumption. The bug usually hides in an unchecked assumption.
- **Undo experiments that didn't help.** Otherwise you debug the original bug plus three changes of your own.

## The ten exercises

**How to do one** (20 to 40 minutes):

1. Create a repository `debugging-gym` with one folder per exercise. Copy the program into it under the file name in its first line.
2. Run it and compare with the symptom. The numbers on your machine will differ, the pattern won't.
3. Hunt. Write the hypothesis and the prediction into the log *before* each test. Set a timer.
4. Fix the program and write the regression test. See it fail on the old code.
5. Only now open the diagnosis. Open the hints one at a time, and only after 15 minutes without a new observation.

⚠️ Some bugs can be seen by reading the code slowly. Then write down the hypothesis, and still do the observation. You are training the way for the day when the file is not 40 lines long.

| # | File | Symptom | Tool to train | Session |
|---|---|---|---|---|
| 1 | `page_index.py` | Some keys can't be found | Shrinking, property test | 1 |
| 2 | `memtable.py` | Old values disappear | `breakpoint()`, `is` | 1 |
| 3 | `compaction.py` | Works in the tests, not in production | `repr`, conditional breakpoint | 1 |
| 4 | `claim.py` | Some jobs run twice | `threading.Barrier` | 2 |
| 5 | `stuck.py` | The program stops moving | Stack dump | 2 |
| 6 | `never_ends.py` | All work is done, the program doesn't end | Stack dump, queue counters | 2 |
| 7 | `sse_leak.py` | Memory and latency grow slowly | `asyncio.all_tasks`, `tracemalloc` | 3 |
| 8 | `slow_batch.py` | Twice the data, four times the time | Doubling test, `cProfile` | 3 |
| 9 | `lag.py` | p99 is a hundred times p50 | asyncio debug mode | 3 |
| 10 | `overview.py` | A page gets slower with each new customer | Counting queries | 3 |

### Exercise 1 — The key that is there and can't be found (storelite)

**Background.** A **B+tree** keeps sorted keys in small pages. When a page is full, it is *split* into two. A list of **separators** tells the search which page to open: separator `i` is the first key of page `i + 1`. This program contains only the lowest level of the tree (`foundations/04_database_internals.md` §3 has the whole structure). `insort` puts a key into a sorted list. `bisect_left` finds a position in a sorted list by binary search.

```python
"""page_index.py: the leaf level of a B+tree. Pages hold at most 4 keys."""
from bisect import bisect_left, insort

MAX_KEYS = 4


class PageIndex:
    def __init__(self) -> None:
        self.pages: list[list[int]] = [[]]
        self.separators: list[int] = []        # separators[i] = first key of pages[i + 1]

    def _page_no(self, key: int) -> int:
        return bisect_left(self.separators, key)

    def insert(self, key: int) -> None:
        number = self._page_no(key)
        page = self.pages[number]
        insort(page, key)
        if len(page) > MAX_KEYS:
            middle = len(page) // 2
            left, right = page[:middle], page[middle:]
            self.pages[number : number + 1] = [left, right]
            self.separators.insert(number, right[0])

    def contains(self, key: int) -> bool:
        return key in self.pages[self._page_no(key)]

    def scan(self) -> list[int]:
        return [key for page in self.pages for key in page]


if __name__ == "__main__":
    index = PageIndex()
    keys = list(range(100, 300, 10))
    for k in keys:
        index.insert(k)
    print("inserted      ", len(keys))
    print("full scan sees", len(index.scan()))
    print("lookup fails for", [k for k in keys if not index.contains(k)])
```

**Run:** `python page_index.py`

```text
inserted       20
full scan sees 20
lookup fails for [120, 140, 160, 180, 200, 220, 240, 260]
```

**The symptom:** no key is lost, because the full scan sees all 20. But the lookup fails for eight of them.

<details markdown="1">
<summary><strong>Hints</strong> (one at a time)</summary>

1. What is the smallest number of keys that shows the problem? Write a loop that finds it.
2. Print `pages` and `separators` for this smallest case. Compare the separators with the missing keys.
3. What do `bisect_left([2], 2)` and `bisect_right([2], 2)` return?

</details>

<details markdown="1">
<summary><strong>Diagnosis and fix</strong></summary>

**Shrink.** Insert `range(size)` for growing sizes and stop at the first failure:

```python
from page_index import PageIndex

for size in range(1, 20):
    index = PageIndex()
    for k in range(size):
        index.insert(k)
    missing = [k for k in range(size) if not index.contains(k)]
    if missing:
        print("smallest size:", size, "missing:", missing)
        print("pages:     ", index.pages)
        print("separators:", index.separators)
        break
```

```text
smallest size: 5 missing: [2]
pages:      [[0, 1], [2, 3, 4]]
separators: [2]
```

**Observe.** Five keys mean exactly one split, and the pages after it look right. The missing key is the separator. In the large run it is the same: a separator is the first key of a page, and only first keys are missing.

**Hypothesis:** "A key equal to a separator is searched in the page on the left. *Then* `_page_no(2)` returns 0." It does. `bisect_left([2], 2)` gives the position *before* an equal element, which is 0. By the definition of the separator, the key 2 is in page 1. `bisect_right` gives the position after equal elements, which is 1.

**Fix:** import and use `bisect_right` in `_page_no`. Output afterwards: `lookup fails for []`.

**The regression test.** One example with key 2 would be enough for this bug. A **property test** finds the whole family: it performs random operations and compares with a simple model that is certainly right, here a `set`.

```python
import random

from page_index import PageIndex


def test_lookup_agrees_with_a_set() -> None:
    rng = random.Random(0)
    for _ in range(500):
        index, model = PageIndex(), set[int]()
        for key in rng.sample(range(60), rng.randint(1, 40)):
            index.insert(key)
            model.add(key)
            for probe in range(60):
                assert index.contains(probe) == (probe in model), (sorted(model), probe)
        assert index.scan() == sorted(model)
```

On the broken code it fails with `AssertionError: ([2, 16, 26, 48, 56], 26)`: again five keys, and the middle one is missing. The library Hypothesis does the same and also shrinks the example by itself (`week4_architecture/03_testing.md` §5).

**The wrong fix** is to look into both pages in `contains`. The test would become green, and `insert` would still put new keys into the wrong page.

**Lesson:** test at the boundary. For every "smaller than", ask what happens when both are equal.

</details>

### Exercise 2 — The segments that forget (storelite)

**Background.** A log-structured store collects new values in a **memtable**, a dictionary in memory. When it is full, it becomes a **segment** that nobody changes any more, and a new memtable begins. A read looks into the memtable first, then into the segments from new to old.

```python
"""memtable.py: new values go to a table in memory; a full table becomes a read-only segment."""

LIMIT = 4


class Store:
    def __init__(self) -> None:
        self.memtable: dict[str, int] = {}
        self.segments: list[dict[str, int]] = []

    def put(self, key: str, value: int) -> None:
        self.memtable[key] = value
        if len(self.memtable) >= LIMIT:
            self.flush()

    def flush(self) -> None:
        self.segments.append(self.memtable)
        print(f"flush: segment {len(self.segments)} holds {sorted(self.segments[-1])}")
        self.memtable.clear()

    def get(self, key: str) -> int | None:
        for table in [self.memtable, *reversed(self.segments)]:       # newest first
            if key in table:
                return table[key]
        return None


if __name__ == "__main__":
    store = Store()
    for n in range(10):
        store.put(f"k{n}", n)
    for n in range(10):
        print(f"k{n} -> {store.get(f'k{n}')}", end="   ")
    print()
```

**Run:** `python memtable.py`

```text
flush: segment 1 holds ['k0', 'k1', 'k2', 'k3']
flush: segment 2 holds ['k4', 'k5', 'k6', 'k7']
k0 -> None   k1 -> None   k2 -> None   k3 -> None   k4 -> None   k5 -> None   k6 -> None   k7 -> None   k8 -> 8   k9 -> 9
```

**The symptom:** the log messages prove that both segments were written with the right content. A moment later they don't have it.

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. The data was right at one line and wrong later. Put `breakpoint()` at the end of `flush` and look at `self.segments`.
2. In the debugger, step (`n`) and print `self.segments` after each line. Which line changes it?
3. How many dictionaries does this program create in total?

</details>

<details markdown="1">
<summary><strong>Diagnosis and fix</strong></summary>

**Bisect in time.** The segment is right at the `print` and wrong in `get`. Only one line lies between them in `flush`: `self.memtable.clear()`. It names the memtable, but it empties the segment.

**Hypothesis:** "The segment and the memtable are the same object. *Then* a new key appears in both." After five `put` calls:

```python
from memtable import Store

store = Store()
for n in range(5):
    store.put(f"k{n}", n)
print(store.segments, store.memtable)
print("same object:", store.segments[0] is store.memtable)
```

```text
[{'k4': 4}] {'k4': 4}
same object: True
```

`k4` was written long after the flush and is in the "read-only" segment. `append` stores a reference to the dictionary, not a copy. This is called **aliasing**: two names for one mutable object (`foundations/07_python_execution_model.md` §2).

**Fix:** give the memtable a new object instead of emptying the old one. Replace `self.memtable.clear()` with `self.memtable = {}`. The segment keeps the old dictionary, and no copy is needed. Afterwards `k0 -> 0` to `k9 -> 9`.

**Regression test:** write more than `LIMIT` keys and read all of them. A test with three keys never flushes, which is why such a bug survives a green test suite.

**Lesson:** a log line shows the state at one moment. It is no proof for later. To see whether two names are one object, use `is`.

</details>

### Exercise 3 — It works with 0.5 (storelite)

**Background.** In an append-only log, an overwritten value stays in the file as a dead record. **Compaction** rewrites the log with the living records only. This store compacts when the dead records reach a configured share of the living keys. The tests use `0.5` and pass. Operations set `0.3`, and the disk fills up.

```python
"""compaction.py: an append-only log that is rewritten when too much of it is dead."""


class LogStore:
    def __init__(self, compact_at: float) -> None:
        self.compact_at = compact_at           # 0.5 = compact when dead records are 50 % of the live keys
        self.log: list[tuple[str, int]] = []
        self.latest: dict[str, int] = {}       # key -> position in the log
        self.dead_ratio = 0.0
        self.compactions = 0

    def put(self, key: str, value: int) -> None:
        if key in self.latest:                 # the old record is dead now
            self.dead_ratio += 1 / len(self.latest)
        self.latest[key] = len(self.log)
        self.log.append((key, value))
        if self.dead_ratio == self.compact_at:
            self.compact()

    def compact(self) -> None:
        live = [(key, self.log[position][1]) for key, position in self.latest.items()]
        self.log = live
        self.latest = {key: position for position, (key, _) in enumerate(live)}
        self.dead_ratio = 0.0
        self.compactions += 1


if __name__ == "__main__":
    for compact_at in (0.2, 0.3, 0.4, 0.5, 0.8):
        store = LogStore(compact_at)
        for n in range(10_000):
            store.put(f"device-{n % 10}", n)
        print(f"compact_at={compact_at}: {store.compactions:5} compactions, log has {len(store.log):6} records")
```

**Run:** `python compaction.py`

```text
compact_at=0.2:  4995 compactions, log has     10 records
compact_at=0.3:     0 compactions, log has  10000 records
compact_at=0.4:  2497 compactions, log has     12 records
compact_at=0.5:  1998 compactions, log has     10 records
compact_at=0.8:     0 compactions, log has  10000 records
```

**The symptom:** with 0.3 and 0.8 it never compacts. With the values between them it works.

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. Ten keys, limit 0.3: after which `put` should the first compaction happen? Print `repr(self.dead_ratio)` there.
2. In the debugger, a conditional breakpoint stops only when it is interesting: `b compaction.py:17, self.dead_ratio > 0.25`.
3. What does `0.1 + 0.1 + 0.1 == 0.3` give?

</details>

<details markdown="1">
<summary><strong>Diagnosis and fix</strong></summary>

**Observe** the values around the expected moment, in the 11th to 14th `put`:

```text
10 0.1 False
11 0.2 False
12 0.30000000000000004 False
13 0.4 False
```

The ratio passes 0.3 without being equal to it. A `float` is a binary fraction, and 0.1 has no exact binary form, so each addition carries a small error (`foundations/02_data_representation.md` §3). For 0.2, 0.4 and 0.5 the errors happen to round to the same number that you write in the code. For 0.3 and 0.8 they don't. That explains the strange pattern, and a good hypothesis must explain *all* of the evidence, also the cases that work.

**Two mistakes, not one.** The first is the running sum of floats. The second is `==` for a limit. Even with exact numbers, the ratio could jump over the limit when the number of keys changes. With `>=` alone the symptom would be gone, although the sum would still drift away. The clean fix counts in integers:

```python
class LogStore:
    def __init__(self, compact_at_percent: int) -> None:
        self.compact_at_percent = compact_at_percent
        self.log: list[tuple[str, int]] = []
        self.latest: dict[str, int] = {}       # key -> position in the log
        self.compactions = 0

    def put(self, key: str, value: int) -> None:
        self.latest[key] = len(self.log)
        self.log.append((key, value))
        dead, live = len(self.log) - len(self.latest), len(self.latest)
        if dead * 100 >= self.compact_at_percent * live:
            self.compact()

    def compact(self) -> None:
        live = [(key, self.log[position][1]) for key, position in self.latest.items()]
        self.log = live
        self.latest = {key: position for position, (key, _) in enumerate(live)}
        self.compactions += 1
```

The dead records are no longer counted at all, but calculated from two lengths that are always right. Call it with 20, 30, 40, 50 and 80:

```text
compact_at=20:  4995 compactions, log has     10 records
compact_at=30:  3330 compactions, log has     10 records
compact_at=40:  2497 compactions, log has     12 records
compact_at=50:  1998 compactions, log has     10 records
compact_at=80:  1248 compactions, log has     16 records
```

**Regression test:** for every percentage from 10 to 100, the log never has more than `live + live * percent / 100` records. A test with one comfortable value (0.5) said nothing about the others.

**Lesson:** never compare floats with `==`, and derive a value instead of maintaining it, if you can.

</details>

### Exercise 4 — The payout that is sent twice (taskforge)

**Background.** Several workers take jobs from one table. A worker *claims* a job by changing its state from `ready` to `running`. SQLite stands for PostgreSQL here, so that you need no server. `isolation_level=None` means that each statement is its own transaction. That is the default behaviour ("autocommit") of many tools.

```python
"""claim.py: four workers take jobs from one table. Each job must run once."""
import sqlite3
import tempfile
import threading
from collections import Counter
from pathlib import Path

JOBS, WORKERS = 200, 4
DB = Path(tempfile.mkdtemp()) / "jobs.db"
executed: list[int] = []                       # list.append is atomic, so this record is reliable


def connect() -> sqlite3.Connection:
    return sqlite3.connect(DB, timeout=30, isolation_level=None)       # None: each statement commits at once


def claim(db: sqlite3.Connection, worker: str) -> int | None:
    row = db.execute("SELECT id FROM jobs WHERE state = 'ready' ORDER BY id LIMIT 1").fetchone()
    if row is None:
        return None
    db.execute("UPDATE jobs SET state = 'running', worker = ? WHERE id = ?", (worker, row[0]))
    return row[0]


def work(worker: str) -> None:
    db = connect()
    while (job := claim(db, worker)) is not None:
        executed.append(job)                   # stands for "send the payout"
        db.execute("UPDATE jobs SET state = 'done' WHERE id = ?", (job,))
    db.close()


if __name__ == "__main__":
    setup = connect()
    setup.execute("PRAGMA journal_mode = WAL")
    setup.execute("CREATE TABLE jobs (id INTEGER PRIMARY KEY, state TEXT NOT NULL, worker TEXT)")
    setup.executemany("INSERT INTO jobs VALUES (?, 'ready', NULL)", [(n,) for n in range(1, JOBS + 1)])
    threads = [threading.Thread(target=work, args=(f"w{n}",)) for n in range(WORKERS)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    twice = {job: times for job, times in Counter(executed).items() if times > 1}
    print("jobs in the table marked done:", setup.execute("SELECT count(*) FROM jobs WHERE state = 'done'").fetchone()[0])
    print("executions:", len(executed), " jobs executed more than once:", len(twice))
```

**Run:** `python claim.py`, several times.

```text
jobs in the table marked done: 200
executions: 203  jobs executed more than once: 1
```

**The symptom:** in the table, everything looks perfect. But there were 203 executions for 200 jobs. In 30 test runs, one or two jobs per run ran more than once. On your machine it can also be zero in many runs.

**The task has two parts.** First make the error happen *every time*, without changing the logic of `claim`. Only then fix it.

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. A **race** needs an unlucky order of steps between two threads. Write down the four steps of two workers that claim the same job.
2. Make the unlucky window larger: a `time.sleep(0.002)` between the two statements. What happens to the number?
3. For a test that fails every time: `threading.Barrier(2)` lets two threads wait for each other. Both must have read before one of them writes.
4. For the fix: can one statement find *and* take the job?

</details>

<details markdown="1">
<summary><strong>Diagnosis and fix</strong></summary>

**The unlucky order:**

```text
worker w1                               worker w2
SELECT … state = 'ready'  → job 1
                                        SELECT … state = 'ready'  → job 1
UPDATE … 'running' WHERE id = 1
                                        UPDATE … 'running' WHERE id = 1     (also succeeds)
sends payout 1                          sends payout 1
```

This pattern is called **check-then-act**: between the check and the action, the world changes.

**Make it visible.** With `time.sleep(0.002)` between the two statements, 118 of the 200 jobs run more than once. If your hypothesis about the window is right, a larger window must give more errors. It does.

**Make it certain.** This script wraps the connection. After a `SELECT` it waits until the other worker has read too. `claim` itself stays unchanged.

```python
import threading

import claim

both_have_read = threading.Barrier(2)
db = claim.connect()
db.execute("CREATE TABLE jobs (id INTEGER PRIMARY KEY, state TEXT NOT NULL, worker TEXT)")
db.executemany("INSERT INTO jobs VALUES (?, 'ready', NULL)", [(1,), (2,)])
claimed: list[int | None] = []


class SlowConnection:
    """Passes everything on, but waits after a SELECT until the other worker has read too."""

    def __init__(self) -> None:
        self.db = claim.connect()

    def execute(self, sql: str, args: tuple[object, ...] = ()):  # noqa: ANN201
        cursor = self.db.execute(sql, args)
        if sql.startswith("SELECT"):
            row = cursor.fetchone()
            both_have_read.wait(timeout=5)
            return type("Result", (), {"fetchone": lambda self: row})()
        return cursor


def one(worker: str) -> None:
    claimed.append(claim.claim(SlowConnection(), worker))  # type: ignore[arg-type]


threads = [threading.Thread(target=one, args=(w,)) for w in ("w1", "w2")]
for t in threads:
    t.start()
for t in threads:
    t.join()
print("claimed:", claimed)
```

It prints `claimed: [1, 1]` on every run. That is now your regression test: the two entries must be different.

**Fix:** one statement that finds and takes the job.

```python
def claim(db: sqlite3.Connection, worker: str) -> int | None:
    row = db.execute(
        """
        UPDATE jobs SET state = 'running', worker = ?
        WHERE id = (SELECT id FROM jobs WHERE state = 'ready' ORDER BY id LIMIT 1)
        RETURNING id
        """,
        (worker,),
    ).fetchone()
    return row[0] if row else None
```

`RETURNING` gives back columns of the changed row. In 100 runs: 200 executions, no job twice. The script now prints two different jobs, `claimed: [1, 2]`. The barrier doesn't act any more, because no separate `SELECT` is left between which something could happen.

**The same bug in PostgreSQL, better hidden.** This code looks safe, because it contains the famous words:

```sql
SELECT id FROM jobs WHERE state = 'ready' ORDER BY id LIMIT 1 FOR UPDATE SKIP LOCKED;
UPDATE jobs SET state = 'running' WHERE id = 1;
```

`FOR UPDATE` locks the row until the **transaction** ends, and `SKIP LOCKED` lets other workers pass over locked rows. In autocommit mode, the first statement *is* the whole transaction. The lock is gone before the `UPDATE` begins, and you are back at the race above. Correct is either both statements between `BEGIN` and `COMMIT`, or one statement:

```sql
UPDATE jobs SET state = 'running'
WHERE id = (SELECT id FROM jobs WHERE state = 'ready' ORDER BY id LIMIT 1 FOR UPDATE SKIP LOCKED)
RETURNING id;
```

SQLite allows only one writer at a time, so it needs no row lock. PostgreSQL does need it: without the lock clause, two of these statements can choose the same row.

**Lesson:** first enlarge the window, then build the order by force. And even a correct claim doesn't replace idempotent jobs, because a worker can die after the payout and before `done`.

</details>

### Exercise 5 — The program that stops moving (taskforge)

**Background.** Two workers finish jobs. A reporter reads the metrics for a dashboard. Each class protects its own data with its own lock, as you learned it. In the tests, with 100 jobs, everything works.

```python
"""stuck.py: workers finish jobs, a reporter prints the metrics."""
import os
import threading


class Metrics:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self.finished = 0
        self.scheduler: "Scheduler | None" = None

    def count_finished(self) -> None:
        with self._lock:
            self.finished += 1

    def report(self) -> str:
        with self._lock:
            assert self.scheduler is not None
            return f"finished={self.finished} waiting={self.scheduler.waiting()}"


class Scheduler:
    def __init__(self, jobs: int, metrics: Metrics) -> None:
        self._lock = threading.Lock()
        self._jobs = list(range(jobs))
        self._metrics = metrics
        metrics.scheduler = self

    def waiting(self) -> int:
        with self._lock:
            return len(self._jobs)

    def finish_one(self) -> bool:
        with self._lock:
            if not self._jobs:
                return False
            self._jobs.pop()
            self._metrics.count_finished()
            return True


def worker(scheduler: Scheduler) -> None:
    while scheduler.finish_one():
        pass


def reporter(metrics: Metrics, stop: threading.Event) -> None:
    while not stop.is_set():
        metrics.report()


if __name__ == "__main__":
    print("pid", os.getpid(), flush=True)
    metrics = Metrics()
    scheduler = Scheduler(500_000, metrics)
    stop = threading.Event()
    workers = [threading.Thread(target=worker, args=(scheduler,), name=f"worker-{n}") for n in range(2)]
    threading.Thread(target=reporter, args=(metrics, stop), name="reporter", daemon=True).start()
    for t in workers:
        t.start()
    for t in workers:
        t.join()
    stop.set()
    print("all jobs finished:", metrics.finished)
```

**Run:** `python -X faulthandler stuck.py`. It prints its process id (`pid 4711`) and usually nothing more. The CPU is at 0 %. If it ends normally, run it again.

`-X faulthandler` switches on a module of the standard library that prints the stack of every thread when the process receives a fatal signal. You need it in a moment.

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. 0 % CPU means waiting, not computing. Ask the process where it waits, from a second terminal: `kill -ABRT <pid>`. The signal ends the program, and `faulthandler` prints all stacks. Without ending it: `sudo py-spy dump --pid <pid>`.
2. For each thread, write down: which lock does it hold, and which lock does it want? The top line shows what it wants. The lines below show the `with` blocks it is inside.
3. Draw an arrow from each thread to the thread that holds the lock it wants.

</details>

<details markdown="1">
<summary><strong>Diagnosis and fix</strong></summary>

**Observe.** The dump, without the lines of the standard library:

```text
Fatal Python error: Aborted

Thread 0x0000e5aab4a6e120 (most recent call first):
  File "stuck.py", line 34 in finish_one
  File "stuck.py", line 43 in worker

Thread 0x0000e5aab527e120 (most recent call first):
  File "stuck.py", line 13 in count_finished
  File "stuck.py", line 38 in finish_one
  File "stuck.py", line 43 in worker

Thread 0x0000e5aab5a8e120 (most recent call first):
  File "stuck.py", line 30 in waiting
  File "stuck.py", line 19 in report
  File "stuck.py", line 49 in reporter

Current thread 0x0000e5aab7721420 (most recent call first):
  File "stuck.py", line 62 in <module>
```

| Thread | Holds | Wants |
|---|---|---|
| Second one, a worker | Scheduler lock (it is inside the `with` of `finish_one`) | Metrics lock (line 13) |
| Third one, the reporter | Metrics lock (inside the `with` of `report`) | Scheduler lock (line 30) |
| First one, the other worker | nothing | Scheduler lock (line 34) |
| Main | nothing | Waits in `join` (line 62) |

The second and the third wait for each other in a circle: a **deadlock**. The others are only victims behind them. In a real dump with 40 threads, most are victims, so look for the circle.

**Why nobody saw it in a review:** no function takes two locks. Each class looks right alone. The two orders appear only when a method *calls the other object while holding its own lock*.

**Fix:** don't call foreign code while you hold a lock. Take the value first, or release first:

```python
class Metrics:
    ...
    def report(self) -> str:
        assert self.scheduler is not None
        waiting = self.scheduler.waiting()     # before taking our own lock
        with self._lock:
            return f"finished={self.finished} waiting={waiting}"


class Scheduler:
    ...
    def finish_one(self) -> bool:
        with self._lock:
            if not self._jobs:
                return False
            self._jobs.pop()
        self._metrics.count_finished()         # after releasing our lock
        return True
```

One of the two changes already breaks the circle. Both together make the rule simple. The price: the two numbers in a report may be from slightly different moments. For a dashboard that is fine. If they must match, one shared lock for both objects is the honest solution.

Five runs after the fix: `all jobs finished: 500000`.

**Wrong fixes:** `RLock` doesn't help, because it only allows the *same* thread to take a lock twice. A timeout in `acquire` turns a clear stop into a rare, slow error.

**Regression test:** run `stuck.py` as a subprocess with `timeout=60`. It can't prove that no deadlock exists, but the broken version fails it nearly every time.

**Lesson:** a hanging process is good evidence. Take the dump *before* you restart it.

</details>

### Exercise 6 — All work is done, and it doesn't end (taskforge)

**Background.** `queue.Queue` counts open work. `put` adds one, `task_done` subtracts one, and `join` waits until the count is zero.

```python
"""never_ends.py: a worker pool that processes 300 jobs and stops."""
import queue
import threading

jobs: queue.Queue[int] = queue.Queue()
done: list[int] = []
failed: list[int] = []


def handle(job: int) -> None:
    if job % 100 == 99:
        raise ValueError(f"job {job}: unknown merchant")


def worker() -> None:
    while True:
        job = jobs.get()
        try:
            handle(job)
        except ValueError:
            failed.append(job)                 # goes to the dead letter table later
            continue
        done.append(job)
        jobs.task_done()


if __name__ == "__main__":
    for n in range(300):
        jobs.put(n)
    for n in range(4):
        threading.Thread(target=worker, name=f"worker-{n}", daemon=True).start()
    jobs.join()
    print(f"done={len(done)} failed={len(failed)}")
```

**Run:** `python -X faulthandler never_ends.py`. It prints nothing and never ends. The CPU is at 0 %, as in exercise 5.

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. Take a dump as in exercise 5. Is there a circle this time?
2. Count: how many jobs are in the queue, in `done`, in `failed`, and in `jobs.unfinished_tasks`?
3. Follow one job with number 99 through `worker`, line by line.

</details>

<details markdown="1">
<summary><strong>Diagnosis and fix</strong></summary>

**Observe.** All four workers stand in the same place, and the main thread in `join` (the line numbers inside the library depend on your Python version):

```text
Thread 0x0000feacc6fdf120 (most recent call first):
  File "threading.py", line 320 in wait
  File "queue.py", line 171 in get
  File "never_ends.py", line 17 in worker

Current thread 0x0000feaccd9d3420 (most recent call first):
  File "threading.py", line 320 in wait
  File "queue.py", line 90 in join
  File "never_ends.py", line 32 in <module>
```

The workers wait for new jobs, and nobody holds a lock. So it is no deadlock. The workers believe that all is done, and `join` believes that something is open. Two opinions about one number, so look at the number. This helper starts the same workers without `join`:

```python
import threading
import time

import never_ends as n

for k in range(300):
    n.jobs.put(k)
for _ in range(4):
    threading.Thread(target=n.worker, daemon=True).start()
time.sleep(1)
print("in the queue:", n.jobs.qsize(), " open:", n.jobs.unfinished_tasks)
print("done:", len(n.done), " failed:", n.failed)
```

```text
in the queue: 0  open: 3
done: 297  failed: [99, 199, 299]
```

Three open jobs, three failed jobs. **Hypothesis:** "A failed job is never reported as done. *Then* a run without failing jobs ends normally." Change the condition in `handle` so that nothing fails: it ends.

**Cause:** `continue` in the `except` branch jumps over `task_done()`.

**Fix:** `finally` runs on every path.

```python
        try:
            handle(job)
        except ValueError:
            failed.append(job)                 # goes to the dead letter table later
        else:
            done.append(job)
        finally:
            jobs.task_done()                   # success or failure: this job is finished
```

Now it prints `done=297 failed=3` and ends.

**One more bug is waiting here.** `except ValueError` catches only this one class. Any other exception kills the worker thread. After four of them no worker is left, and the queue fills up. A worker loop needs an `except Exception` that logs the error and stores the job, and an alert on the number of living workers.

**Regression test:** one good and one failing job. Then start `jobs.join` in a daemon thread `t`, call `t.join(timeout=2)`, and assert `not t.is_alive()`. Without this trick the test itself would hang.

**Lesson:** the same symptom as in exercise 5, another cause. The dump told you which in ten seconds.

</details>

### Exercise 7 — Browsers leave, something stays (fleetpulse)

**Background.** **SSE** (server-sent events) is a long HTTP response through which a server sends events to a browser. Each connected browser has its own queue. When the browser leaves, the web framework cancels the coroutine that serves it. The program simulates five rounds: 100 browsers connect, receive 200 events and leave.

```python
"""sse_leak.py: browsers connect to a live stream, stay for a moment, and leave."""
import asyncio
import gc
import time
import tracemalloc


class Hub:
    def __init__(self) -> None:
        self.clients: set[asyncio.Queue[bytes]] = set()

    def publish(self, event: bytes) -> None:
        for client in self.clients:
            client.put_nowait(event)


async def heartbeat(client: asyncio.Queue[bytes]) -> None:
    while True:
        await asyncio.sleep(5)
        client.put_nowait(b": keep-alive\n\n")


async def stream(hub: Hub) -> None:
    """One connected browser. The server cancels this coroutine when the browser leaves."""
    client: asyncio.Queue[bytes] = asyncio.Queue()
    hub.clients.add(client)
    beat = asyncio.create_task(heartbeat(client), name="heartbeat")
    while True:
        await client.get()                     # a real endpoint would send it to the browser


async def main() -> None:
    hub = Hub()
    tracemalloc.start()
    for round_no in range(1, 6):
        browsers = [asyncio.create_task(stream(hub), name="stream") for _ in range(100)]
        await asyncio.sleep(0)                 # let them connect
        spent = 0.0
        for n in range(200):
            start = time.perf_counter()
            hub.publish(b"device-%04d online" % n + b" " * 200)
            spent += time.perf_counter() - start
            await asyncio.sleep(0)
        for b in browsers:                     # all browsers leave
            b.cancel()
        await asyncio.gather(*browsers, return_exceptions=True)
        gc.collect()
        megabytes = tracemalloc.get_traced_memory()[0] / 1e6
        print(f"round {round_no}: connected now 0   memory {megabytes:5.1f} MB   publish {spent / 200 * 1e6:6.0f} µs")


if __name__ == "__main__":
    asyncio.run(main())
```

**Run:** `python sse_leak.py`

```text
round 1: connected now 0   memory   0.7 MB   publish    127 µs
round 2: connected now 0   memory   1.4 MB   publish    182 µs
round 3: connected now 0   memory   2.3 MB   publish    240 µs
round 4: connected now 0   memory   3.3 MB   publish    297 µs
round 5: connected now 0   memory   4.6 MB   publish    348 µs
```

**The symptom:** at the end of every round nobody is connected. Still, the memory grows, and publishing takes longer each time.

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. Two things grow: bytes, and work per event. What does `publish` do for each event?
2. `asyncio.all_tasks()` returns all tasks that are not finished. Count them by `get_name()` at the end of each round.
3. A coroutine that is cancelled gets a `CancelledError` at its `await`. Which lines run after that?

</details>

<details markdown="1">
<summary><strong>Diagnosis and fix</strong></summary>

**Observe.** Growth with a constant load is a leak. The longer publishing time says more: `publish` loops over `hub.clients`, so this set must be growing. Count what is alive. Before the line `megabytes = …`, add:

```python
        names = Counter(t.get_name() for t in asyncio.all_tasks())
        print("   tasks:", dict(names), " clients in the hub:", len(hub.clients))
```

(with `from collections import Counter` at the top)

```text
   tasks: {'heartbeat': 100, 'Task-1': 1}  clients in the hub: 100
   tasks: {'heartbeat': 200, 'Task-1': 1}  clients in the hub: 200
```

The `stream` tasks are gone, as they should be. But each left two things behind: its queue in the hub, and its `heartbeat` task. The old queues still receive every event, and nobody empties them. That is why each round adds more than the one before: 100 abandoned queues × 200 events, then 200 × 200, and so on.

**Cause:** the cancellation ends `stream` at `await client.get()`, and no line of the function cleans up.

**Fix:** a `finally`, which also runs for a cancellation:

```python
    try:
        while True:
            await client.get()                 # a real endpoint would send it to the browser
    finally:                                   # also runs when the server cancels us
        beat.cancel()
        hub.clients.discard(client)
```

```text
round 1: connected now 0   memory   0.7 MB   publish    123 µs
round 2: connected now 0   memory   0.7 MB   publish    126 µs
…
round 5: connected now 0   memory   0.7 MB   publish    127 µs
```

**Second weakness:** the queues have no limit. A browser that is connected but reads slowly fills its queue without end. In fleetpulse, use `asyncio.Queue(maxsize=100)` and drop the oldest event or the client when it is full.

**In a running service,** `python -m asyncio ps <pid>` lists the tasks (Python 3.14 and newer), and a gauge with `len(hub.clients)` next to the number of open connections shows the leak on the first day. For the tools `tracemalloc` and `memray`, see `week2_python/08_profiling_performance.md` §2.

**Regression test:** start one `stream`, cancel it, and assert that `hub.clients` is empty and that `all_tasks()` contains only the test itself.

**Lesson:** everything that is registered needs a place where it is removed, also when it ends by cancellation. A leak costs time as well as memory.

</details>

### Exercise 8 — Twice the data, four times the time (fleetpulse)

**Background.** The archive writer removes duplicates from a batch before it writes a file. QoS 1 of MQTT may deliver a message twice, so about 10 % of the input are repetitions.

```python
"""slow_batch.py: prepare a batch of device messages for the archive: remove duplicates, count per device."""
import random
import sys
import time

Row = tuple[int, int, int]                     # device, sequence number, battery


def make_input(size: int) -> list[Row]:
    rng = random.Random(1)
    rows = [(n % 200, n // 200, rng.randint(0, 100)) for n in range(size)]
    return rows + rng.sample(rows, size // 10)         # 10 % arrive twice (QoS 1)


def is_new(row: Row, kept: list[Row]) -> bool:
    return row not in kept


def add(kept: list[Row], row: Row) -> list[Row]:
    return kept + [row]


def reports_per_device(kept: list[Row]) -> dict[int, int]:
    counts: dict[int, int] = {}
    for device, _, _ in kept:
        counts[device] = counts.get(device, 0) + 1
    return counts


def prepare(rows: list[Row]) -> list[Row]:
    kept: list[Row] = []
    for row in rows:
        if is_new(row, kept):
            kept = add(kept, row)
    reports_per_device(kept)
    return kept


if __name__ == "__main__":
    for size in [int(a) for a in sys.argv[1:]] or [1_000, 2_000, 4_000, 8_000]:
        rows = make_input(size)
        start = time.perf_counter()
        kept = prepare(rows)
        print(f"{size:6} messages -> {len(kept):6} rows in {time.perf_counter() - start:6.2f} s")
```

**Run:** `python slow_batch.py`, then with larger sizes: `python slow_batch.py 16000 32000`

```text
  2000 messages ->   2000 rows in   0.02 s
  4000 messages ->   4000 rows in   0.08 s
  8000 messages ->   8000 rows in   0.35 s
 16000 messages ->  16000 rows in   1.42 s
 32000 messages ->  32000 rows in   5.70 s
```

**The symptom:** each doubling costs four times as much. Predict the time for 640,000 messages *before* you continue.

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. Time × 4 for size × 2 is the sign of O(n²). Which line does work that grows with the data already kept?
2. `python -m cProfile -s tottime slow_batch.py 8000` prints the time per function, without the functions that it calls.
3. After your fix, repeat the doubling test. Is it linear now?

</details>

<details markdown="1">
<summary><strong>Diagnosis and fix</strong></summary>

**The prediction:** 640,000 is 20 × 32,000, so 20² × 5.7 s ≈ 2,280 s, or 38 minutes.

**Profile** (first lines):

```text
   ncalls  tottime  percall  cumtime  percall filename:lineno(function)
     8800    0.292    0.000    0.292    0.000 slow_batch.py:15(is_new)
     8000    0.032    0.000    0.032    0.000 slow_batch.py:19(add)
        1    0.027    0.027    0.352    0.352 slow_batch.py:30(prepare)
```

`tottime` is the time inside the function itself. `is_new` needs 0.29 of 0.35 s. `row not in kept` compares the row with each element of a **list**, on average half of a growing list or all of it.

**First fix:** keep a `set` of the rows that were seen. A set finds an element through its hash in about constant time.

```text
  8000 messages ->   8000 rows in   0.05 s
 16000 messages ->  16000 rows in   0.23 s
 32000 messages ->  32000 rows in   0.95 s
```

Six times faster, and it would be easy to stop here. But the doubling test still says × 4. **There is a second quadratic line**, which was hidden behind the first. Profile again, now with 32,000:

```text
   ncalls  tottime  percall  cumtime  percall filename:lineno(function)
    32000    0.492    0.000    0.492    0.000 slow_batch.py:19(add)
        1    0.449    0.449    0.953    0.953 slow_batch.py:30(prepare)
```

`kept + [row]` creates a new list each time and copies all elements. The time in `prepare` belongs to it as well: at `kept = …` the old list is freed.

**Second fix:** `kept.append(row)`. All together:

```python
def prepare(rows: list[Row]) -> list[Row]:
    kept: list[Row] = []
    seen: set[Row] = set()
    for row in rows:
        if row not in seen:
            seen.add(row)
            kept.append(row)
    return kept
```

```text
 32000 messages ->  32000 rows in   0.01 s
640000 messages -> 640000 rows in   0.17 s
```

From 38 minutes to under a second. (`list(dict.fromkeys(rows))` does the same in one line, because a dictionary keeps the order of insertion.)

**Regression test:** a test with a time limit is fragile on a busy machine. Compare two sizes instead: the time for 40,000 rows must be less than three times the time for 20,000. Take the best of five runs.

**Lesson:** the doubling test shows the class of the problem, the profiler shows the line. Repeat *both* after each fix. For a picture instead of a table, `python -m cProfile -o out.prof slow_batch.py 8000` and then `uvx snakeviz out.prof` opens the profile in the browser.

</details>

### Exercise 9 — p99 is a hundred times p50 (fleetpulse)

**Background.** One asyncio **event loop** serves 50 devices. It is one thread, and it can only change to another task at an `await`. **p50** is the median. **p99** is the time that 99 % of the messages don't exceed.

```python
"""lag.py: 50 devices send a message every 20 ms and measure how long the answer takes."""
import asyncio
import time

DEVICES, SECONDS, BATCH = 50, 3.0, 2_000
batch: list[int] = []
latencies: list[float] = []
written = 0


def write_file(rows: list[int]) -> None:
    global written
    time.sleep(0.25)                           # stands for a synchronous library that writes a file
    written += len(rows)


async def archive(device: int) -> None:
    batch.append(device)
    if len(batch) >= BATCH:
        write_file(batch)
        batch.clear()


async def handle(device: int) -> None:
    await asyncio.sleep(0.001)                 # stands for the call to Redis
    await archive(device)


async def device(number: int, stop_at: float) -> int:
    sent = 0
    while time.perf_counter() < stop_at:
        start = time.perf_counter()
        await handle(number)
        latencies.append(time.perf_counter() - start)
        sent += 1
        await asyncio.sleep(0.02)
    return sent


async def main() -> None:
    stop_at = time.perf_counter() + SECONDS
    sent = sum(await asyncio.gather(*(device(n, stop_at) for n in range(DEVICES))))
    ordered = sorted(latencies)
    print(f"sent {sent}, written {written}, still in the batch {len(batch)}")
    for name, share in (("p50", 0.50), ("p95", 0.95), ("p99", 0.99), ("max", 1.0)):
        print(f"{name} {ordered[min(int(share * len(ordered)), len(ordered) - 1)] * 1000:7.1f} ms")


if __name__ == "__main__":
    asyncio.run(main())
```

**Run:** `python lag.py`

```text
sent 4749, written 4000, still in the batch 749
p50     2.5 ms
p95     2.9 ms
p99   256.9 ms
max   257.4 ms
```

**The symptom:** about 98 % of the messages take around 3 ms, the others 250 ms. The devices that are hit have nothing in common.

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. Record the *time of day* of each slow message, not only its duration. Are they spread out or in groups?
2. Start with `PYTHONASYNCIODEBUG=1 python lag.py`. asyncio then reports each step that held the loop for more than 100 ms.
3. `await asyncio.to_thread(function, argument)` runs a synchronous function in a thread.
4. After the fix, check the first line of the output too: `written` + `still in the batch` must be equal to `sent`.

</details>

<details markdown="1">
<summary><strong>Diagnosis and fix</strong></summary>

**Observe.** Debug mode prints, shortened:

```text
Executing <Task pending name='Task-51' coro=<device() running at lag.py:36> …> took 0.250 seconds
```

One step of one task held the loop for 0.25 s. This is the time of `write_file`. A plain function call inside a coroutine doesn't give control back, and while it runs, *all* 50 devices wait. That's why the slow messages have nothing in common except the moment.

**The first fix that everybody writes:**

```python
    if len(batch) >= BATCH:
        await asyncio.to_thread(write_file, batch)
        batch.clear()
```

```text
sent 3646, written 3898, still in the batch 150
p50     2.5 ms
p95     2.9 ms
p99   514.2 ms
max  1782.8 ms
```

It is worse, and the data is wrong! 3,898 + 150 = 4,048 rows for 3,646 messages. What happened? Before, no other task could run between the check and the `clear`. Now there is an `await` in the middle. During the 250 ms, the batch still has 2,000 or more entries. So every device that adds a message sees a full batch and starts one more write of the same list. They write rows several times, and all of them wait for the threads. A message that arrives after a write has counted the rows and before `clear` can also be lost.

**The right fix** takes the full batch away *before* the `await`:

```python
async def archive(device: int) -> None:
    global batch
    batch.append(device)
    if len(batch) >= BATCH:
        full, batch = batch, []                # no await in between: nobody sees a half-done swap
        await asyncio.to_thread(write_file, full)
```

```text
sent 5631, written 4000, still in the batch 1631
p50     2.1 ms
p95     2.9 ms
p99     3.0 ms
max   262.3 ms
```

4,000 + 1,631 = 5,631: correct. p99 is 3 ms. The maximum stays at 260 ms, because the one device that fills the batch still waits for its own write. If that matters, put the full batch into a queue with a limit and let a separate task write it. The number of handled messages rises as well, from 4,749 to 5,631.

`to_thread` is right for functions that *wait*. For heavy computing, use a process pool, because the thread would hold the GIL (`week2_python/02_asyncio.md` §4).

**Regression test:** run `main` for a second with a small `BATCH` and assert `written + len(batch) == sent`. For the blocking, run a task that sleeps for 10 ms in a loop and assert that it never wakes up more than 100 ms late.

**Lesson:** each new `await` is a place where the world can change. When a fix adds concurrency, check correctness again, not only the speed.

</details>

### Exercise 10 — A page that slows down with success (fleetpulse)

**Background.** The dashboard shows each device with its last battery value. The class `Database` waits 1 ms per query, like a real database on another machine. Without this wait, SQLite in memory would hide the problem, exactly as your laptop does in development.

```python
"""overview.py: the data for one dashboard page: each device with its last report."""
import sqlite3
import sys
import time

ROUND_TRIP = 0.001                             # a database in the same data centre: about 1 ms per query


class Database:
    def __init__(self) -> None:
        self.raw = sqlite3.connect(":memory:")

    def query(self, sql: str, args: tuple[object, ...] = ()) -> list[tuple[object, ...]]:
        time.sleep(ROUND_TRIP)
        return self.raw.execute(sql, args).fetchall()


def seed(db: Database, devices: int) -> None:
    db.raw.executescript("""
        CREATE TABLE devices (id INTEGER PRIMARY KEY, name TEXT NOT NULL);
        CREATE TABLE reports (device_id INTEGER, seq INTEGER, battery INTEGER, PRIMARY KEY (device_id, seq));
    """)
    db.raw.executemany("INSERT INTO devices VALUES (?, ?)", [(d, f"terminal-{d}") for d in range(devices)])
    db.raw.executemany(
        "INSERT INTO reports VALUES (?, ?, ?)",
        [(d, s, (d * 7 + s) % 100) for d in range(1, devices) for s in range(20)],     # device 0 never reported
    )


def last_battery(db: Database, device_id: object) -> object:
    rows = db.query("SELECT battery FROM reports WHERE device_id = ? ORDER BY seq DESC LIMIT 1", (device_id,))
    return rows[0][0] if rows else None


def overview(db: Database) -> list[tuple[object, object]]:
    return [(name, last_battery(db, device_id)) for device_id, name in db.query("SELECT id, name FROM devices ORDER BY id")]


if __name__ == "__main__":
    for devices in [int(a) for a in sys.argv[1:]] or [10, 100, 1_000]:
        db = Database()
        seed(db, devices)
        start = time.perf_counter()
        page = overview(db)
        print(f"{devices:5} devices: {time.perf_counter() - start:6.3f} s, first rows {page[:2]}")
```

**Run:** `python overview.py`

```text
   10 devices:  0.013 s, first rows [('terminal-0', None), ('terminal-1', 26)]
  100 devices:  0.120 s, first rows [('terminal-0', None), ('terminal-1', 26)]
 1000 devices:  1.222 s, first rows [('terminal-0', None), ('terminal-1', 26)]
```

**The symptom:** the time grows in proportion to the number of devices. No query is slow, and the database's log of slow queries is empty.

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. `sqlite3` calls a function for each statement if you ask it to: `db.raw.set_trace_callback(statements.append)`. How many statements does one page need?
2. Can one query return the last report of *every* device?
3. Check `terminal-0`. It has never sent a report and must stay on the page.

</details>

<details markdown="1">
<summary><strong>Diagnosis and fix</strong></summary>

**Count instead of timing:**

```python
from overview import Database, overview, seed

db = Database()
seed(db, 100)
statements: list[str] = []
db.raw.set_trace_callback(statements.append)
overview(db)
print(len(statements), "statements")
print(*statements[:3], sep="\n")
```

```text
101 statements
SELECT id, name FROM devices ORDER BY id
SELECT battery FROM reports WHERE device_id = 0 ORDER BY seq DESC LIMIT 1
SELECT battery FROM reports WHERE device_id = 1 ORDER BY seq DESC LIMIT 1
```

One query for the list, and then one for each of the N rows. This is the **N+1 problem**. 1,001 round trips × 1 ms ≈ 1 s. The cost is the travelling, so an index on `reports` changes nothing.

**Fix:** let the database do it in one trip.

```python
def overview(db: Database) -> list[tuple[object, ...]]:
    return db.query("""
        SELECT d.name, r.battery
        FROM devices d
        LEFT JOIN (SELECT device_id, max(seq) AS seq FROM reports GROUP BY device_id) last ON last.device_id = d.id
        LEFT JOIN reports r ON r.device_id = last.device_id AND r.seq = last.seq
        ORDER BY d.id
    """)
```

The inner query finds the last `seq` of each device. The second join gets the battery value of exactly this report. `LEFT JOIN` keeps devices without a report. With a normal `JOIN`, `terminal-0` would silently disappear, and that is the typical bug of this fix.

```text
   10 devices:  0.001 s, first rows [('terminal-0', None), ('terminal-1', 26)]
  100 devices:  0.001 s, first rows [('terminal-0', None), ('terminal-1', 26)]
 1000 devices:  0.004 s, first rows [('terminal-0', None), ('terminal-1', 26)]
```

Always compare the complete results of the old and the new version before you replace a query. Here they are equal.

In an ORM, the loop is invisible, because `device.last_report` runs the query. Django's `select_related` and `prefetch_related` are the fixes (`tooling/07_mvc_django.md` §3).

**Regression test:** assert the *number of statements*, not the time: 1 for 10 devices and 1 for 100. In Django: `assertNumQueries`.

**Lesson:** a slow page with only fast queries: count them. Test with realistic data and a realistic distance to the database.

</details>

## The three formal sessions (planted-bug protocol)

The exercises above are the warm-up. Do 1 to 3 before session 1, 4 to 6 before session 2, and 7 to 10 before session 3. A formal session uses *your own* project, which is larger and has no solution on this page.

Each: spend 30 min *planting* a realistic bug on a branch of a real project (or have an AI plant one you don't look at), then a timed hunt using the method, then the write-up. Categories chosen to hit the classes that actually bite:

**Session 1 — Correctness & state (Day 27, on storelite).** Plant one of: an off-by-one in a B-tree split, a mutable-default-argument bug, an aliasing bug (shared list), a wrong comparison hidden by float equality. Tools: `pdb`, targeted logging, the property test that should have caught it. Lesson bank: the Foundations 2/7 traps, felt.

**Session 2 — Concurrency & races (Day 53, on taskforge).** Plant a real race: a check-then-act without a lock, a lost update, a job claimed twice under a subtle SKIP LOCKED mistake, a deadlock from inconsistent lock order. These are *hard by nature* (non-deterministic) — practice making them reproducible (stress loops, injected delays, `threading.Barrier`) before fixing. Lesson bank: Foundations 1/6's race material, hunted.

**Session 3 — Performance & resources (Day 105, on fleetpulse).** Plant a memory leak (unbounded cache, un-cancelled tasks, a growing dict), an accidental O(n²) (`in list` in a loop — Week 6's trap), an event-loop block (a sync call in `async def` — Week 2/tooling), or an N+1 query. Tools: `tracemalloc`/`memray` for the leak, `py-spy`/`cProfile` for the CPU, latency dashboards for the block. Lesson bank: the performance traps across the whole corpus.

### The protocol, step by step

**Plant** (30 min). If you plant a bug yourself, you know where it is. So let an AI assistant do it, and don't look:

1. Commit everything on `main`. Create the branch: `git switch -c gym/session-1`.
2. Give the assistant this instruction, with the category of the session:

```text
Plant exactly ONE realistic bug in this repository, of this kind: <list of the session>.
Rules: a careful colleague could have made this mistake. The program still starts. Not every
test fails; if the existing tests find it at once, choose another place. Change at most five lines.
Add no comment about it. Commit it together with a harmless refactoring, message "Tidy up storage code".
Then tell me ONLY the symptom, as a user would report it. Don't name a file, a function or the cause.
```

3. Close the conversation. Don't run `git diff` or `git show` during the hunt. That would be reading the solution.

**Hunt** (90 min at most):

| Minutes | Do | Write down |
|---|---|---|
| 0–25 | Reproduce with one command, then shrink | The command, how often it fails (for example 10 of 10) |
| 25–60 | Observe with the tool of the session; bisect | Each observation as a fact, with its number |
| to 75 | One hypothesis and one prediction at a time | "If …, then …", and the result, also the wrong ones |
| to 90 | Regression test first (red), then the fix (green) | The test's name |

If you haven't found it after 90 minutes, look at `git diff main`. Then answer the most useful question of the day: which observation would have shown it, and why didn't you make it?

**Compare.** `git diff main` shows the planted lines. Did you fix the cause, or something near it? Then merge the *test* into `main`. It protects you from the real version of this bug.

**A session is successful when** the log entry is complete and the new test fails on the planted commit. It is not a race against the clock.

### Making a race reproducible

For session 2, in this order:

1. **Count.** Run it 100 times and note the failure rate: `for i in $(seq 100); do uv run pytest -q tests/test_claim.py || echo FAIL; done | grep -c FAIL`.
2. **Press.** More threads, shorter jobs, fewer rows, so that they meet more often.
3. **Widen the window.** A short sleep at the place you suspect. If the rate rises, you are near.
4. **Force the order** with a `Barrier` or an `Event`, as in exercise 4. Now it fails 10 of 10.
5. **After the fix,** go back to step 1. If it failed in 5 of 100 runs before, zero in 100 runs is good evidence: with an unfixed bug, the chance is 0.95¹⁰⁰ ≈ 0.6 %. Zero in 10 runs says little: 0.95¹⁰ ≈ 60 %.

## The tool reference (build fluency, one per session minimum)

| Tool | Answers |
|---|---|
| `breakpoint()` / `pdb` | "what is the state *here*?" — stepping, `pp`, conditional breakpoints |
| `py-spy` | "what is a *running* process doing?" — sampling profiler, no code changes, works on prod |
| `tracemalloc` | "what is allocating the memory that's growing?" — snapshot diffs by line |
| `memray` | allocation flamegraphs incl. C extensions |
| `cProfile` + `snakeviz` | "where does the time go?" — deterministic profile |
| `git bisect run` | "which commit introduced it?" — automated binary search |
| structured logging | "what happened, in order, in production?" |
| the debugger's `post_mortem` | dropping into the frame where an exception fired |

### The command for each, and where it is explained

| Situation | Command | More |
|---|---|---|
| Stop at a line | `breakpoint()` in the code; then `n` next, `s` step into, `p x` print, `w` where, `c` continue | `tooling/13_toolchain.md` §3 |
| Stop where it crashed | `python -m pdb -c continue app.py`; in tests `pytest --pdb` | the same |
| It hangs | `sudo py-spy dump --pid <pid>`, or `kill -ABRT <pid>` if it was started with `-X faulthandler` | exercise 5 |
| It uses 100 % CPU | `sudo py-spy top --pid <pid>`, `sudo py-spy record -o out.svg --pid <pid>` | `week2_python/08_profiling_performance.md` §2 |
| Slow from start to end | `python -m cProfile -s tottime app.py` | exercise 8 |
| Memory grows | `tracemalloc`: two snapshots and `compare_to`; `uv run --with memray memray run app.py`, then `memray flamegraph` on its file | `week2_python/05_internals_memory.md` §3 |
| asyncio | `PYTHONASYNCIODEBUG=1`; from Python 3.14 `python -m asyncio ps <pid>` | exercises 7 and 9 |
| It worked last week | `git bisect start HEAD <good commit>`, `git bisect run <test script>`, `git bisect reset` | `week3_infra/04_cicd.md` §4 |

**Which one first?** Wrong result: shrink the input, then `pdb`. No progress and no CPU: a dump. No progress and full CPU: `py-spy top`. Grows over hours: `tracemalloc`. Only in production: logs and traces first, because you can't stop the process there.

**`gdb`** is a debugger for native programs. You need it when Python itself or a C extension crashes with a *segmentation fault*, a forbidden memory access that ends the process without a traceback. Before you learn it, start the program with `-X faulthandler`. That often already prints the Python line where it happened.

**Structured logging** means one JSON object per event instead of free text, with the same field names everywhere (`job_id`, `worker`, `attempt`). Then you can filter all events of one job and sort them by time (`tooling/10_observability.md` §2).

## The debugging log

One entry per hunt, ten lines are enough. The template:

```markdown
## <date> — Lookup fails for keys at a page boundary (storelite, session 1)

**Symptom:** what the user sees, with numbers.
**Reproduction:** one command, and how often it fails.
**Observations:** facts in the order in which I found them.
**Hypotheses:** each with its prediction and the result. The wrong ones too.
**Root cause:** one sentence that explains ALL observations.
**Fix and test:** commit, and the name of the regression test.
**Time:** to reproduce / to the cause / to the fix.
**Lesson:** which check, tool or habit would have found it earlier?
```

<details markdown="1">
<summary><strong>Example: exercise 1 as a finished entry</strong></summary>

**Symptom:** `contains` returns False for 8 of 20 inserted keys; `scan` returns all 20.

**Reproduction:** the shrinking loop; five keys (0 to 4) are enough; fails 10 of 10.

**Observations:** 1. The missing key 2 is in `pages[1]`. 2. `separators` is `[2]`. 3. In the large example too, only first keys of pages are missing.

**Hypotheses:** (a) "The split loses a key": then `scan` would miss it. Wrong, it doesn't. (b) "A key equal to a separator is searched on the left": then `_page_no(2)` is 0. Confirmed.

**Root cause:** the separator belongs to the right page by definition, but `bisect_left` sends an equal key to the left page.

**Fix and test:** `bisect_right`; `test_lookup_agrees_with_a_set`.

**Lesson:** I had tested with random keys and few splits. A model-based test from the first day costs 15 lines.

</details>

**What the log is good for later:** after twenty entries, sort them by root cause. If eight of them are "shared state that I didn't notice", you know what to look for in your own reviews.

## Concepts exercised

The scientific-method debugging loop · reproduction and minimization · binary search as a debugging tool · the profiler/tracer/debugger toolkit fluently · every performance and correctness trap in the reading, *felt* not read · regression-test discipline · postmortem writing at unit scale.

## Interview stories this buys

"Walk me through debugging a hard problem" → the method, then a real hunt from the log with the tools named. · "How do you find a memory leak / a race / a slow endpoint?" → three specific war stories with specific tools. · "This works in staging but not prod" → your reproduce-observe-bisect discipline. Debugging questions are common and most candidates answer them vaguely; you'll answer with a method and evidence.

**A structure for the answer, two minutes:** symptom with a number → how I made it reproducible → the one observation that changed my mind → cause in one sentence → fix and test → what I changed so that it can't come back. Say honestly that it was a training bug if it was one: "I keep a repository of planted bugs to practise this." For the question about a hard problem *at work*, use a real case from your job.

> 🎯 **"It works in staging but not in production. What do you do?"** "I look for the difference, because one exists: data, load, configuration, versions, timing or permissions. First I collect evidence from production without changing anything: logs for one failing request, its trace, and the deploy time against the start of the errors. Then I try to bring the difference to staging, one at a time, for example the production configuration or realistic data volume. In my practice programs, a page was fast with ten devices and slow with a thousand, and a claim was safe with one worker and wrong with four. Once I can reproduce it, it is a normal bug. If customers are affected meanwhile, I roll back first and investigate afterwards."

## The standing rule

**Every bug you hit for real this semester — in any project — gets a `debugging-log.md` entry.** By W-Week 16 you'll have twenty-plus, and the pattern across them (what *kinds* of bugs you make, which tools keep saving you) is itself a retrospective insight worth a blog post.
