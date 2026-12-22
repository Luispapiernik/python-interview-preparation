# Consistency and correctness pass — November 2026

A full pass over the program (143 Markdown files, the hub, the harness and the refactoring project) to make it trustworthy as the source of truth for interview answers. This folder is not part of the hub; it holds this report and the two scripts that re-run the automated checks.

## What was checked, and how

| Check | Method | Result after fixes |
|---|---|---|
| Rendering | Every chapter scanned for Markdown that the hub renders differently from an editor: lists glued to paragraphs, 2–3-space nesting, code fences inside list items, tables and quoted lists without a blank line | All fixed (list below) |
| Cross-references | Every backticked path, every practice id (D/P), every "§N" reference, every exam question ↔ answer pair, section point totals, quiz format, calendar day sequences | 0 broken paths (2 intentional external paths), 0 unknown practice ids, all 9 exams consistent (229 questions, every one with a model answer) |
| Code | All 379 Python blocks syntax-checked; 321 executed in a sandbox (with a timeout) and their claimed outputs compared; YAML/JSON blocks parsed; Dockerfiles scanned for trailing comments; the refactoring project's 18 tests run | 0 syntax errors except 4 blocks that use Python 3.11+/3.12+ syntax on purpose; every `# →` / `print(...)  # value` expectation matches; refactoring tests 18/18 |
| Harness | Every tool's `--help`; every flag and subcommand used anywhere in the program checked against the real parsers; smoke runs of hammer, flaky_server, fault_proxy, chaos, bench, kata, datagen (all five datasets), evidence, fake_llm; race and invariant files parsed | All referenced flags exist; two documentation fixes |
| Facts across documents | Key numbers and claims compared wherever they recur (error budgets, latency ratios, limits, isolation defaults, versions, ADR and proof numbering, counts of drills/units/items) | Contradictions fixed below |
| Time-sensitive facts | Web-verified on 18 November 2026: Python 3.14/3.15, PostgreSQL 18/19, Django 6.0, uvicorn, AWS (IoT Core, Lambda SnapStart, SQS/Lambda limits), Terraform locking, Swiss payments (SIC instant payments, ISO 20022 versions), DORA metrics, OWASP lists, Swiss/EU AI regulation | Updated below |
| Answer keys and answer surfaces | Read in full: all 9 answer keys, the cheat sheet, the glossary, the quiz bank, the mock interview | Errors fixed below |

## What changed

### Answer keys (the highest-stakes fixes)

- **Week 1 A3** — "the primary needs its quorum" was wrong for asynchronous replication; rewritten (single primary ⇒ no split-brain writes; replicas serve stale reads; sync replication moves it toward PC/EC).
- **Week 1 C1** — 2NF is about *candidate* keys, not only the primary key.
- **Week 1 C2** — a `BEFORE` trigger returning `NULL` shows `INSERT 0 0`, not `INSERT 0 1`.
- **Week 1 D4** — the question asks for a **NOT NULL** foreign key; the key only covered the FK and wrongly said NULLs must be absent. Added `CHECK … NOT VALID → VALIDATE → SET NOT NULL` and corrected why the FK column needs an index (parent deletes, not the validation scan).
- **Week 1 B3** — added the PostgreSQL 18 skip-scan exception.
- **Week 2 A3** — `counter += 1`: aligned with the chapter (on the GIL build a bare loop usually *looks* safe; the free-threaded build loses updates).
- **Week 2 A1** — covers Python 3.15.
- **Week 3 B5** — Lambda SnapStart has supported Python since late 2024.
- **Week 4 C3** — the coverage example didn't prove its point; replaced with a two-line function whose bug lives in the untaken branch. **B2** — SNS FIFO topics can archive and replay.
- **Week 6 C1** (and the graphs chapter) — "visited on pop" is O(E) waste, and only exponential when popped duplicates are re-expanded.
- **Week 7 C2**, **Foundations A1**, the system-design chapter and the cheat sheet — same-DC vs cross-region is 150–300×, not 100× (it contradicted the ladder it quoted).
- **Tooling G6** — burn-rate alerting stated as in the SRE workbook (14.4× over 1 h, confirmed over 5 min).

### Chapters and reference material

- **Python 3.15 (released 9 Oct 2026)** added where "what's new" is asked: internals, GIL, typing deep dive, profiling (Tachyon, `profiling.sampling`), cheat sheet, mock interview.
- **`sys.getrefcount`** — "always +1" is no longer true on 3.14+ (borrowed references); fixed in four places.
- **`gc_summary_interview.md`** — described 3.14.0's incremental GC as current (reverted in 3.14.5; 3.15 uses the generational one). Rewritten with the real `(700, 10, 10)` semantics; also fixed a pre-3.4 claim about `__del__` and `gc.garbage` (PEP 442).
- **`python_memory_management.md`** — pymalloc sizes were pre-3.10: on 64-bit 3.10+ arenas are 1 MiB, pools 16 KiB, size classes step by 16 bytes (verified with `sys._debugmallocstats()`).
- **`python_concurrency.md`** — `pool.starmap(lambda …)` crashes (lambdas can't be pickled); now `operator.add`.
- **`python_metaclass_and_lazy_evaluation.md`** — the `with` statement expansion was wrong (no exception suppression, undefined names); replaced with PEP 343's semantics. `get_event_loop()` → `get_running_loop()` inside coroutines.
- **`week2_python/04_oop_mro.md`** — the quoted MRO error message named the wrong bases.
- **`week1_databases/06_scaling.md`** — `ADD COLUMN … NOT NULL` without a default doesn't rewrite the table — it fails on a non-empty one; added the safe pattern.
- **PostgreSQL 18** — current-version note (async I/O, `uuidv7()`, skip scan, buffers in `EXPLAIN ANALYZE` by default); PostgreSQL 19 described as due around the end of 2026.
- **uvicorn** — `uvicorn.workers.UvicornWorker` is deprecated; examples use `uvicorn_worker.UvicornWorker` (three places).
- **Django 6.0** — its built-in Tasks framework mentioned, with the "you still need a worker backend" caveat.
- **Terraform** — the scripted IaC answer still said "DynamoDB locking" (deprecated); now S3-native locking (1.10, GA in 1.11), consistent with the chapter and the cheat sheet.
- **DORA metrics** — the four classic metrics plus the fifth (deployment rework rate) and the renamed recovery-time metric.
- **Swiss payments** — ISO 20022 versioning note updated for November 2026 (coexistence over, structured addresses mandatory).
- **Money** — the refactoring project uses `Decimal`, the chapters use integer minor units; a note now explains both and the ISO 4217 exponent rule.
- **Smaller items** — OWASP Injection referenced by its 2021 number in Foundations 5; 99.9 % a year is 8.8 h; the ACID glossary entry; Fractales numbers (2.26 s vs 0.034 s, ~66×) so the ratio checks out; durability vs synchronous replication on the cheat sheet; U1's gate counts 9 drills; the practice loop says 2 projects per practice day; a broken path in the Week 2 exam; an ambiguous § reference in the Foundations key.

### Code examples

- Eight blocks that were invalid Python (`...` used as a parameter, positional after keyword arguments, sketch classes without bodies, a REPL transcript fenced as Python) now parse.
- Nine examples gained a missing import so **▶ run** in the hub works on them.

### Rendering (things that looked fine in an editor but broke in the hub)

- **91 lists in 50 files** started right after a paragraph line ("**They will ask:**" followed by "1. …") and rendered as run-on text. They now render as lists.
- **42 nested list items** indented by 2–3 spaces were flattened; re-indented to 4.
- **3 code blocks inside list items** rendered as one line of inline code; moved out of the lists (Django `F()`, two Python trick questions, a C snippet).
- **2 tables and 4 numbered lists inside quotes** were glued to the line before them and rendered as raw text.

### The hub

- **Glossary links no longer hijack everyday words.** "port it into pypay", "the hiring process", "a strong signal", "review queue", "tech stack", "GitHub repository", "Docker namespaces" were linking to the networking port, the OS process, Unix signals, the queue data structure… Ambiguous words are now linked only in unambiguous phrases (`TCP port`, `OS process`, `SIGTERM`, `database index`, `DDD aggregate`, `snapshot isolation`…), and phrases like "flame graph" or "vendor lock-in" are never linked.
- Titles and calendar topics keep their hyphens ("take-home", "dual-write", "ADR-010").

### Harness

- `isorace.py`'s help named a race file that doesn't exist.
- The README now says `bench.py` needs a `make(n, rng)` generator in your file.

## Known limits

- **PostgreSQL-specific SQL wasn't executed** — no PostgreSQL server was available. The SQL was reviewed by reading; the Week 1 "SQL you write" chapter had been run on SQLite in an earlier pass.
- **Code that needs third-party libraries** (FastAPI, SQLAlchemy, psycopg, Hypothesis…) was reviewed by reading, not run. The LLM client in `tooling/14` was run against `fake_llm.py` with small stand-ins for httpx and Pydantic.
- **110 Python blocks are fragments** that rely on names defined in the surrounding text (the hub's ▶ run will show a `NameError` for those — expected).
- **Facts about your own projects** (`projects/`) weren't re-checked against GitHub in this pass.
- **Time-sensitive facts are correct as of 18 November 2026.** PostgreSQL 19 and the Swiss AI consultation draft are both due around the end of 2026 — worth a two-minute check before an interview that might ask.

## Re-running the checks

```bash
python3 maintenance/check_refs.py      # paths, ids, § references, exams, quizzes, calendars
python3 maintenance/run_blocks.py      # syntax-check and run every Python block
python3 site/rebuild.py                # regenerate the hub
node site/tests/test_practice.js && node site/tests/test_ready.js && node site/tests/test_extras.js
```
