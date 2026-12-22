# Workshop Project 8 — The Debugging Gym

> **Mission:** make debugging a *trained* skill instead of a hopeful improvisation. Reading gives you diagnostic checklists; only reps give you the reflex. This is a recurring practice (three formal sessions on days 27, 53, 105, plus every chaos drill in the other projects) built on one idea: **you cannot get good at debugging without bugs — so plant them, then hunt them with real tools under the real discipline.** **Portfolio pitch:** a `debugging-gym` repo of reproducible bugs + your written diagnoses is unusual and demonstrates methodical thinking; the *log* is the artifact.

**Stack:** whatever the host project uses, plus the observability toolkit: `pdb`/`breakpoint()`, `py-spy`, `tracemalloc`, `memray`, `cProfile`/`snakeviz`, logging, `gdb` for the brave. **Deliverable:** `debugging-log.md` — every hunt written up.

---

## The method (the transferable skill — memorize it)

The reading's "server is slow → check…" sequences teach *where* to look; this teaches *how*, as a repeatable loop that works on bugs you've never seen:

1. **Reproduce reliably.** A bug you can't reproduce, you can't fix. Shrink to the smallest input/condition that triggers it. (Half of "hard" bugs are solved here.)
2. **Observe, don't guess.** Get data before forming theories: logs, a profiler, a debugger, a metric. The cardinal sin is changing code on a hunch.
3. **Bisect the problem space.** Binary-search the cause: git bisect across commits, or bisect the data/execution path (does it happen with half the input? before or after this line?). Week 6's binary search, applied to reality.
4. **Form one hypothesis, make one prediction, test it.** "If it's X, then Y will be true." Change one variable at a time.
5. **Fix the cause, not the symptom** — and **add the test that would have caught it.** A bug without a regression test is a bug scheduled to return.
6. **Write it up.** Root cause, how found, the fix, the lesson. This is the postmortem habit at unit scale.

## The three formal sessions (planted-bug protocol)

Each: spend 30 min *planting* a realistic bug on a branch of a real project (or have an AI plant one you don't look at), then a timed hunt using the method, then the write-up. Categories chosen to hit the classes that actually bite:

**Session 1 — Correctness & state (Day 27, on storelite).** Plant one of: an off-by-one in a B-tree split, a mutable-default-argument bug, an aliasing bug (shared list), a wrong comparison hidden by float equality. Tools: `pdb`, targeted logging, the property test that should have caught it. Lesson bank: the Foundations 2/7 traps, felt.

**Session 2 — Concurrency & races (Day 53, on taskforge).** Plant a real race: a check-then-act without a lock, a lost update, a job claimed twice under a subtle SKIP LOCKED mistake, a deadlock from inconsistent lock order. These are *hard by nature* (non-deterministic) — practice making them reproducible (stress loops, injected delays, `threading.Barrier`) before fixing. Lesson bank: Foundations 1/6's race material, hunted.

**Session 3 — Performance & resources (Day 105, on fleetpulse).** Plant a memory leak (unbounded cache, un-cancelled tasks, a growing dict), an accidental O(n²) (`in list` in a loop — Week 6's trap), an event-loop block (a sync call in `async def` — Week 2/tooling), or an N+1 query. Tools: `tracemalloc`/`memray` for the leak, `py-spy`/`cProfile` for the CPU, latency dashboards for the block. Lesson bank: the performance traps across the whole corpus.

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

## Concepts exercised

The scientific-method debugging loop · reproduction and minimization · binary search as a debugging tool · the profiler/tracer/debugger toolkit fluently · every performance and correctness trap in the reading, *felt* not read · regression-test discipline · postmortem writing at unit scale.

## Interview stories this buys

"Walk me through debugging a hard problem" → the method, then a real hunt from the log with the tools named. · "How do you find a memory leak / a race / a slow endpoint?" → three specific war stories with specific tools. · "This works in staging but not prod" → your reproduce-observe-bisect discipline. Debugging questions are common and most candidates answer them vaguely; you'll answer with a method and evidence.

## The standing rule

**Every bug you hit for real this semester — in any project — gets a `debugging-log.md` entry.** By W-Week 16 you'll have twenty-plus, and the pattern across them (what *kinds* of bugs you make, which tools keep saving you) is itself a retrospective insight worth a blog post.
