# Workshop Project 2 — storelite: A Storage Engine From Scratch

> **Mission:** build the thing Foundations 4 described — an embedded key-value storage engine that evolves, commit by commit, from "append to a file" to "B-tree with a WAL," with crash-safety proven by tests that literally kill the process. **Portfolio pitch:** "I built a storage engine" is the single strongest depth signal a backend profile can carry, and the git history *is* the pedagogy — each stage is a tagged release.

**Stack:** pure Python stdlib (`struct`, `os`, `mmap` optional), pytest + Hypothesis. No dependencies — that's part of the pitch. **Repo name:** `storelite`. **Effort:** 2 weeks.

---

## The evolution (each stage = a tagged release with its own README section)

**v0.1 — Log store (Day 15).** API: `db.set(key: bytes, value: bytes)`, `db.get(key)`, `db.delete(key)`. Implementation: append `(key, value)` records to a file; `get` scans backwards for the last write. Absurdly slow reads — *measure and record that*; the whole project is honest numbers. **Crash-safety harness from day one:** a test that runs writes in a subprocess, `SIGKILL`s it at a random moment, reopens the store, and asserts every *acknowledged* write survived — this harness runs against every later stage unchanged.

**v0.2 — Hash index (Day 16, the bitcask model).** In-memory dict `key → (file_offset, length)` built by scanning at startup; `get` becomes one seek. O(1) reads, O(startup-scan) opens, all keys must fit in memory — state all three in the README as the *explicit trade*. This is Foundations 2's hash table meeting Foundations 4's pages.

**v0.3 — Compaction + tombstones (Day 17).** Deletes write a tombstone record; a compactor rewrites the live set to a new segment and atomically swaps (`os.replace` — learn what atomic rename guarantees). Segmented files with rotation. **Hypothesis property test:** any random sequence of set/delete/compact/reopen ≡ a plain dict — the single most valuable test in the repo.

**v0.4 — Binary format + checksums (Days 18–19).** Real record format: magic, version, CRC32, key/value lengths (fixed-endian via `struct.pack(">...")`), payload. Torn-write detection: a record failing its CRC at recovery marks the log's valid end. **Fault-injection test:** truncate/corrupt the tail at every byte offset; recovery must never crash and never lose an acknowledged record. (You are now implementing Foundations 2 §5 and 4 §4 for real.)

**v0.5 — On-disk B-tree (Days 22–23).** Fixed-size 4 KiB pages; node = header + sorted keys + children/values; search by binary search per node (Week 6's `bisect_left`, now with consequences); inserts with node splits; range scans via leaf order — the feature the hash index *cannot* have, and the reason B-trees win databases (say it in the README). Simplification allowed and documented: copy-on-write pages instead of in-place updates.

**v0.6 — WAL (Day 24).** The rule verbatim from Foundations 4: log the change, `fsync`, ack, apply to pages lazily; replay on open. The crash harness now proves the rule's consequence. Add `checkpoint()`. **Acceptance for the whole project:** the v0.1 harness and the Hypothesis property still pass on v0.6 unchanged.

**v0.7 — The honest benchmark (Day 25).** `bench/`: writes/s and reads/s for hash vs B-tree variants vs **SQLite** on the same workload, plus recovery times. You will lose to SQLite badly. **Write the loss analysis** — page cache, C, decades of tuning — because "here's exactly why mine is 40× slower" demonstrates more understanding than winning would.

## Concepts exercised

Pages and why they're the unit · B-trees derived then *built* (fan-out, splits, range scans, left-prefix intuition) · WAL and crash recovery · hash index trade-offs · LSM ideas (compaction, tombstones, segments — your v0.2–0.4 *is* half an LSM; say so) · serialization, endianness, checksums · atomic rename · fsync semantics · property-based testing · amortized analysis (compaction cost accounting).

## Interview stories this buys

"Explain how databases store data" → *"I built one — here's my B-tree page layout and what node splits cost."* · "What's a WAL?" → *"The rule is log-fsync-ack-apply; my crash tests kill -9 the process mid-write and every acknowledged write survives; here's the recovery code."* · "B-tree vs LSM?" → you've built the halves of both; compare from experience. · "How do you test something hard?" → the Hypothesis-equivalence + fault-injection story.

## Stretch

Bloom filters over segments (measure false-positive rate vs size — Foundations 2 hashing again) · a tiny SQL layer (`SELECT v WHERE k = …`) with a hand-rolled tokenizer/parser — connecting your C++ Turing-machine story to the Python portfolio · concurrent readers via an RWLock, with the race-condition test that justifies it.
