# Senior Python Engineer — Interactive Study Hub

**To open it: double-click `index.html`.** It runs entirely from your disk — no server, no build step, no accounts. A page is loaded when you open it, and the search index with the first search, so the start stays fast. (The Python runner is the one feature that needs internet the first time; see below.)

## What's inside

| | |
|---|---|
| **575 documents** | About 2.3 million words. The interview program has 167 documents, a quarter of them exercises, solutions and exam answers — the Bern Sprint and career strategy, the practice units, the payments/Swiss-finance domain, the lab, Foundations, weeks 1–7, tooling, workshop and projects. The **finance curriculum** has 408: lessons grouped by module, building projects and a reference shelf. It has its own progress counter |
| **Practice** | 88 drills and 34 failure-first projects in 12 units (`practice/`), each tied to its chapter and exam. The **Practice** page tracks them; every chapter shows its drills at the top; every unit heading gets a *mark done* toggle; exams show their practice gate; the Bern Sprint calendar links each D/P id. The measurement harness lives in `practice/harness/` (load generator, flaky dependency, fault proxy, benchmarks, katas, data generators, chaos/game days, isolation races, SQL invariants, EXPLAIN diffs, Docker profiles) |
| **11 concept simulators** | Isolation levels (a small MVCC engine), MQTT QoS, C3/MRO, TCP lifecycle, consistent hashing, retry storms and circuit breakers, token bucket, dual-write vs outbox, idempotency races, error budgets, multiprocessing chunksize. On the **Simulators** page and inside the chapters they belong to |
| **Ready bar** | The thirteen-item *ready to interview* bar from `career/04_ready_to_interview.md` on its own page (⚑ in the sidebar) and on the dashboard: seven items tick themselves from practice marks and exam results (base sections only — bonus sections never lower a score), the rest you tick; items past their due day are flagged |
| **Chapter quizzes** | 1,342 multiple-choice questions; wrong answers join the review queue |
| **Interactive self-checks** | Every "Self-check" list gets *Got it / Shaky / Missed / Where?* buttons — graded items feed the Leitner schedule; *Where?* jumps to the section that answers it |
| **Interview simulator** | Random questions from all exams and chapters, a speaking clock, optional recording (memory only), model answers, self-grading; misses go to the review queue |
| **Python runner** | Real CPython (Pyodide) in a background worker: every Python block gets **▶ run**, plus a scratchpad with examples |
| **16 exams · 4,200+ flashcards · review queue · notes · glossary tooltips · calendars** | As before — the Bern Sprint is now the first calendar and drives the dashboard's "Today" card |

## The Python runner

- First run downloads Pyodide (~10 MB) from `cdn.jsdelivr.net` and caches it. After that it's fast.
- Runs in a Web Worker, so a stuck program never freezes the page; runs are stopped after 30 s.
- `asyncio.run(main())` at top level is rewritten to `await main()` automatically (the browser already has an event loop).
- No threads, no multiprocessing, no sockets — those examples are for reading, not running here.
- **Fully offline:** run `./site/vendor_pyodide.sh` once, then open the hub with `./site/serve.sh` (http://localhost:8765). Browsers won't load WebAssembly into a `file://` page, which is why the local copy needs the tiny server. Offline mode has the standard library only.

## Progress

Stored in your browser's local storage under the same key as before, so earlier progress carries over. **Export / Import** on the Progress page (now including quiz answers, interview sessions, practice marks and ready-bar ticks). Exam percentages count base sections only; bonus sections are shown separately.

**Starting a fresh run:** the **↺ Reset progress** button (dashboard header and sidebar footer, also *Reset everything* on the Progress page) opens a confirmation dialog that shows what will be erased, offers to download a backup first, and lets you restart the Bern Sprint calendar on a date you choose (day 1 of 77). Your theme is kept; the content isn't touched.

## Regenerating after editing a `.md`

```bash
pip install markdown pygments     # once
python3 site/rebuild.py
node site/tests/test_extras.js    # optional: 67 tests for the simulator logic
node site/tests/test_practice.js  # optional: practice data and the Bern Sprint calendar
node site/tests/test_ready.js     # optional: the ready bar — data, exam scoring, ticks
```

`rebuild.py` rewrites `assets/content.js` (and `hl.css`) only. `index.html`, `app.js`, `extras.js`, `practice.js`, `ready.js`, `styles.css`, `extras.css` and `diagrams.js` are hand-written.

## Authoring formats the parser expects

**Exams:** sections `## Section A — Title (NN pts)`, questions `**A1. (N pts)**`, answer keys in `EXAM_<name>_ANSWERS.md` as `### A1 — Title` blocks.

**Calendars:** tables `| day | topic | \`file\` |` under `### Week N —` (00_START_HERE), `### B-Week N —` (career/00_BERN_SPRINT.md), `### T-Week N —`, `### S-Week N —`, `### W-Week N —`.

**Quizzes** — inside any document, or in `quizzes/QUIZ_BANK.md` under `## doc: path/to/chapter.md`:

````text
```quiz
Q: Question text (markdown allowed — put anything with < > in backticks)
- [ ] wrong option
- [x] correct option
- [ ] wrong option
> Explanation shown after answering.
```
````

**Practice units** (`practice/Uxx_name.md`): a title line `# U1 · Name — Practice`; a table row whose first cell is `**Exam**` and whose second cell holds the exam path in backticks; drills as `### D1.1 — Title` followed by the bullets **After** (chapter path in backticks), **Time · Type · Tools** on one line, and **Question**; projects as `### P1.1 — Title` with **Type · Time · Tools** and **Question**. Put a blank line before every list (Python-Markdown needs it) and keep code fences unindented.

**Simulators** are registered in `assets/extras.js` (`sim("id", {title, blurb, docs: [paths], mount})`); listing a chapter's path in `docs` embeds the simulator at the top of that chapter.

**Hooks** `app.js` exposes for `extras.js`: `HUB.views[name] = {title, render(r), after(r)}` adds a route `#/name`; `HUB.nav` adds sidebar items; `HUB.afterDoc` / `HUB.afterRoute` run after rendering; `HUB.heroExtra` / `HUB.dashExtra` extend the dashboard; review-queue items with `kind: "quiz"` render through `HUB.renderQuizReview`.

## Keyboard shortcuts

| Key | Action |
|---|---|
| `⌘K` / `Ctrl+K` / `/` | Search every heading of every document |
| `[` `]` | Previous / next document in the track |
| `m` | Mark the current document as read |
| `space`, then `1`–`4` | Flip and grade a flashcard or review item; in the interview simulator, start/stop the clock then grade |
| `⌘↵` / `Ctrl+↵` | Run the code in a Python editor |
| `t` | Toggle dark / light theme |
