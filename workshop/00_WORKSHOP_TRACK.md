# The Workshop Track — Semester 2: Build, Operate, Break

> **Semester 1 made you able to explain everything. This semester makes the explanations true.** The workshop exists to close the gaps reading cannot close: building and operating real systems, working in code you didn't write, debugging as a discipline, getting feedback from outside your own head, handling ambiguity, and working well with AI tools. Every project here is designed to be **pinned on your GitHub profile** and to serve as **living evidence** for the concepts in the reading — each one ends with the interview stories it buys you.

> **Is this your plan right now?** Not if you follow the February timeline. In that case the active plan is `career/00_BERN_SPRINT.md`, and its showcase project is `lab/00_THE_LAB.md`. This track is the longer version: 16 weeks at 4 to 5 hours a day. You can also take a single project out of it, because each project file is complete in itself. If you have time for only one before the interviews, take the first week of **pglab** or the first week of **taskforge**: they answer the most common database and background-job questions.

---

## 1. The portfolio (what exists when the semester ends)

| # | Project | One-line pitch | Reading it proves |
|---|---|---|---|
| 1 | **pglab** | A reproducible PostgreSQL experiments lab: every isolation anomaly, index behavior, and failover scenario as runnable code | Week 1, Foundations 4–5 |
| 2 | **storelite** | A storage engine from scratch: append-only log → hash index → B-tree → WAL, with honest benchmarks | Foundations 2/4, Week 6 |
| 3 | **taskforge** | A distributed job scheduler on Postgres: SKIP LOCKED, at-least-once + idempotency, DLQ, backoff, metrics | Weeks 2/4, Foundations 6, Drill 6 |
| 4 | **gatekeeper** | An auth service + API gateway: OIDC login, JWT issuing, RBAC, Redis token-bucket rate limiting — then security-audited against OWASP | Week 7 security, tooling HTTP/TLS |
| 5 | **pypay** ⭐ | *The capstone.* A payment webhook processor + double-entry ledger, DDD/hexagonal, deployed on AWS with Terraform, **operated for 6+ weeks** with SLOs, load tests, chaos drills, and postmortems | Weeks 1–5, 7; Foundations 6; tooling |
| 6 | **fleetpulse** | An IoT telemetry platform: 2,000 simulated MQTT devices, QoS 1 + LWT, hot path (Redis + SSE dashboard) and cold path (Parquet + DuckDB) | tooling MQTT/WebSockets, Week 2 asyncio, Drill 5 |
| 7 | **Open-source contributions** | Merged PRs in real Python projects — the brownfield evidence | the whole corpus, in someone else's code |
| 8 | **The writing shelf** | 6 technical posts (one per project) + design docs and ADRs in every repo | Week 5 practices, staff communication |

**Why these eight:** together they touch every track of the reading — databases, Python concurrency, algorithms-as-engineering, architecture, infra, security, protocols, observability, distributed systems — while being *different enough from each other* that your profile reads as range, not repetition. pypay is deliberately close to the payment work on your CV (webhooks, authorizations, voids): it gives you a public artifact for experience that you can't show from an employer's code.

---

## 2. The rules (what makes these portfolio-grade, not homework)

**Every repo ships with, non-negotiably:**

1. **A README that sells and teaches**: what it is, a screenshot/diagram, quickstart in ≤ 3 commands (`docker compose up` counts), architecture section, and a "design decisions" section linking the ADRs.
2. **CI from day one** (GitHub Actions): lint (ruff), typecheck (mypy), tests on every push. A green badge. *The pipeline is part of the artifact.*
3. **Tests that prove the interesting invariants** — not coverage theater. Each project file names the tests that matter.
4. **At least 3 ADRs** recording real decisions with real trade-offs (`docs/adr/`). You will be asked "walk me through a decision" — these are the receipts.
5. **A design doc written *before* building** (`docs/design.md`) and updated *after* with a "what changed and why" section — the ambiguity-handling rep.
6. **Conventional commits, small PRs to yourself** — review your own PR the next morning before merging; you will be shocked what a night's distance shows you. This is code-review practice with the only reviewer always available.

**The three standing disciplines (weekly, all semester):**

- **Ship Friday**: something demo-able every week, however small. Momentum beats perfection.
- **The AI-pairing protocol**: build with Claude/Copilot deliberately — spec first, generate, *review every line as if a junior wrote it*, and log where it helped and where it lied. One paragraph per week in `docs/ai-log.md`. Fluency with AI tools is now senior table stakes, and the log turns it into an interview story.
- **Feedback hunting**: every project ends *published* — post to r/Python, Hacker News "Show HN", or relevant Discord; the open-source track gets maintainer review by construction. External eyes are the point, not vanity.

### 2.1 Before the first project: tools

You need Python 3.12 or newer, `git`, a GitHub account, Docker with Compose, `uv`, and `make`. What each one does here:

| Tool | Job in this track | Check |
|---|---|---|
| `uv` | Creates the virtual environment, installs and locks the packages (`tooling/13_toolchain.md` §1) | `uv --version` |
| Docker Compose | Starts PostgreSQL, Redis and the like from one file (`week3_infra/01_docker.md` §6) | `docker compose version` |
| `make` | Gives every command of the repo one short name, for example `make test` | `make --version` |
| `gh` | GitHub from the terminal: create a repo, open a pull request | `gh auth status` |

Keep all workshop repos next to each other in one folder. They are separate git repositories, not folders of this one.

### 2.2 The repo setup ritual (one hour, for every project)

Day 1 of the calendar says "repo setup ritual". These are the steps. After the second project it takes 20 minutes.

**1. Create the package.** `--lib` gives the `src/` layout, in which tests import the installed package and not a folder that happens to be near:

```bash
NAME=pglab
uv init --lib "$NAME" && cd "$NAME"
uv add --dev pytest hypothesis ruff mypy
mkdir -p tests docs/adr .github/workflows
touch docs/design.md docs/ai-log.md
```

**2. Configure the checks.** Append to `pyproject.toml`:

```toml
[tool.ruff]
line-length = 100

[tool.ruff.lint]
select = ["E", "F", "I", "UP", "B", "ASYNC"]

[tool.mypy]
strict = true

[tool.pytest.ini_options]
testpaths = ["tests"]
addopts = "-ra --strict-markers"
markers = ["slow: needs minutes or many repetitions"]
```

The letters select rule groups of ruff: style errors (E), wrong or unused names (F), import order (I), old syntax (UP), likely bugs (B), blocking calls in async code (ASYNC). `strict` makes mypy demand type annotations everywhere. A **marker** is a label on a test: `pytest -m "not slow"` runs everything except the tests with this label.

**3. One name per command.** `Makefile` (the indented lines must begin with a tab, not with spaces):

```makefile
.PHONY: check test up down
check:
	uv run ruff check .
	uv run ruff format --check .
	uv run mypy src
	uv run pytest -m "not slow"
test:
	uv run pytest
up:
	docker compose up -d --wait
down:
	docker compose down -v
```

`.PHONY` says that these names are commands and not files. `--wait` returns only when the containers are healthy. `down -v` also deletes the data.

**4. The pipeline.** `.github/workflows/ci.yml`, for a project without a database:

```yaml
name: CI
on:
  push:
    branches: [main]
  pull_request:
permissions:
  contents: read
jobs:
  check:
    runs-on: ubuntu-latest
    timeout-minutes: 10
    steps:
      - uses: actions/checkout@v7
      - uses: astral-sh/setup-uv@36300bab3f61b84e19f32b6bd26b7897f3c7e951 # v10.4.2
      - run: uv sync --locked
      - run: make check
```

`on` says when it runs. `permissions` gives the job's token read access only. `uv sync --locked` fails if the lock file doesn't match `pyproject.toml`, so CI tests the versions that you tested. A project with PostgreSQL adds a `services:` block; copy it from the workflow in `tooling/12_git_github_actions.md` §3.2, which is explained there.

**5. First commit, first pull request.**

```bash
make check                                        # must be green before you push
git add -A && git commit -m "chore: project skeleton with CI"
gh repo create "$NAME" --public --source=. --push
git switch -c docs/design
```

From now on you work on branches and open a pull request for each step (`gh pr create --fill`). The badge for the README is `![CI](https://github.com/<you>/<repo>/actions/workflows/ci.yml/badge.svg)`.

**If it doesn't work:** `make: *** missing separator` → a recipe line starts with spaces. pytest ends with exit code 5 → there are no tests yet; add one trivial test. mypy complains about a library without types → add an override for this one library, not a global `ignore_missing_imports`.

### 2.3 The documents, with templates

**The design document** (`docs/design.md`), one page, *before* the code. Sixty minutes is the limit:

```markdown
# Design: <project>
## Problem            who has it, and what goes wrong today (3 sentences)
## Goals / not goals  the second list is the more important one
## Interface          the function signatures, endpoints or commands
## Data               tables or file formats
## Main flow          one diagram, one paragraph
## Failure cases      what if it dies here? (one line per step of the flow)
## Open questions     each with the experiment that will answer it
## What changed and why     empty now, filled in after the project
```

How to write each part is explained in `week7_security_design/06_staff_engineer.md` §4.

**An ADR** (architecture decision record) is one page about one decision that has been made: context, decision, consequences with the negative ones, alternatives. The complete example is in `week5_architecture/06_architecture_practices.md` §2.2. Each project file suggests its ADRs. A useful test: if you can't name a disadvantage of your choice, it wasn't a decision.

**The README** follows this order, because readers leave early:

```markdown
# name  [CI badge]
One sentence: what it is. One sentence: what it proves, with a number.
<diagram or screenshot>
## Quickstart         at most 3 commands, tested on a clean clone
## What it guarantees each guarantee with a link to the test that proves it
## How it works       the diagram explained in 5 to 10 lines
## Results            the table with the numbers, and the machine it ran on
## Design decisions   links to the ADRs, one line each
## Limits             what it doesn't do, and when you should use X instead
```

**Conventional commits** are commit messages of the form `type(scope): text`, for example `feat(worker): add lease renewal`. Other types are `fix`, `test`, `docs`, `refactor`, `perf` and `chore`. The history then reads like a list of changes.

### 2.4 The weekly disciplines, made concrete

**The AI-pairing protocol for one feature:**

1. Write the specification yourself: signature, behaviour, three edge cases, one failure case.
2. Write at least one test yourself, before any generated code.
3. ⚠️ **The core of each project you write by hand.** Each project file names it (for example the claim query and the lease in taskforge). Generated code there would remove exactly what the project trains. Use the assistant for scaffolding, for questions, and as a reviewer.
4. Read each generated line. If you can't say why a line is there, delete it or find out.
5. Log it:

```markdown
## <date>, storelite, compaction
Asked for:  a review of my compaction code for crash safety
Helped:     found that I never sync the directory after the rename
Wrong:      claimed that os.replace makes the *content* durable. It doesn't. Test X shows it.
Checked by: the simulated power loss test, 300 seeds
```

(This entry is an invented example of the format.)

**Reviewing your own pull request the next morning.** Read the diff on GitHub, not in the editor. Ask in this order: Does the description say *why*? Is there a test that fails without this change? What happens if the process dies between these two lines? Which name would confuse me in six months? Leave at least one comment and answer it. `week3_infra/04_cicd.md` §5 has more on review.

**The post at the end of a project.** 800 to 1,200 words: the question, what you expected, the experiment, one chart, what surprised you, what you would change. The surprise is the title. Before you publish: every number has a command in the repo that reproduces it, and nothing in the text comes from an employer's code or data.

### 2.5 How a day goes, and what to do when it goes wrong

| Part | Time | Content |
|---|---|---|
| Recall | 15 min | Say out loud what yesterday's milestone guarantees and why |
| Read | 30–45 min | The chapters named in the project's "Know first" table |
| Predict | 5 min | The number or behaviour that you expect today |
| Build | 2.5–3 h | Test first, then code, small commits |
| Break and measure | 30–45 min | The acceptance test, results into the log |
| Write | 15 min | Log entry, pull request description, tomorrow's first step |

**Stuck for more than 45 minutes:** write down what you expected, what happened, and the smallest program that shows it. Then open the hints in the project file. Then ask the assistant a *question*, not for the code.

**Behind the plan:** don't work longer. Cut scope in this order: stretch goals, then the user interface, then the second variant of a comparison. Never cut the test that proves the main guarantee, the README or the post. Projects 1 to 4 have a line "The smallest version worth showing".

**Two weeks behind:** drop a whole project instead of finishing none. Drop in this order: fleetpulse, storelite, gatekeeper. Keep pglab, taskforge and pypay.

---

## 3. The 16-week calendar

> Days are 4–5 h. Day 7 of most weeks is **Ship-and-Write day**: finish the week's milestone, write the log entry, push. The open-source thread (Project 7) runs **every Saturday from W-Week 3**. Full specs: each project's own file.

### W-Week 1 — pglab I: transactions under a microscope

| Day | Work | Material |
|---|---|---|
| 1 | Repo setup ritual (README, CI, compose) + dataset generator (10M rows) | `workshop/01_pglab.md` |
| 2 | Reproduce dirty/non-repeatable/phantom reads as pytest cases | `workshop/01_pglab.md` |
| 3 | Reproduce lost update + write skew; fix each three ways | `workshop/01_pglab.md` |
| 4 | Deadlock factory: produce, detect, prevent | `workshop/01_pglab.md` |
| 5 | Index lab: B-tree, partial, covering — EXPLAIN captures for each | `workshop/01_pglab.md` |
| 6 | Slow-query clinic: 5 planted slow queries, diagnose and fix | `workshop/01_pglab.md` |
| 7 | Ship + write experiment log | `workshop/01_pglab.md` |

### W-Week 2 — pglab II: replication, pooling, and the report

| Day | Work | Material |
|---|---|---|
| 8 | Streaming replication in compose; measure lag under load | `workshop/01_pglab.md` |
| 9 | Failover drill: kill the primary, promote, measure the window | `workshop/01_pglab.md` |
| 10 | PgBouncer: benchmark 500 clients with and without pooling | `workshop/01_pglab.md` |
| 11 | Isolation-level performance benchmark (RC vs RR vs Serializable + retries) | `workshop/01_pglab.md` |
| 12 | Write the report: "Everything I measured about Postgres" (blog post 1) | `workshop/01_pglab.md` |
| 13 | storelite design doc + ADR-001 (log-structured vs page-oriented) | `workshop/02_storelite.md` |
| 14 | Ship + publish the post | `workshop/01_pglab.md` |

### W-Week 3 — storelite I: from append-only log to hash index

| Day | Work | Material |
|---|---|---|
| 15 | Append-only log store: set/get by full scan; crash-safety test harness | `workshop/02_storelite.md` |
| 16 | In-memory hash index over the log (bitcask model) | `workshop/02_storelite.md` |
| 17 | Compaction + tombstones; property-based tests with Hypothesis | `workshop/02_storelite.md` |
| 18 | Binary record format with checksums (struct, CRC, endianness for real) | `workshop/02_storelite.md` |
| 19 | Crash-recovery: torn-write detection, index rebuild | `workshop/02_storelite.md` |
| 20 | Benchmark harness: writes/s, reads/s, recovery time | `workshop/02_storelite.md` |
| 21 | Ship + Saturday: pick open-source target repos | `workshop/07_brownfield_opensource.md` |

### W-Week 4 — storelite II: B-tree, WAL, and honest benchmarks

| Day | Work | Material |
|---|---|---|
| 22 | On-disk B-tree pages: node layout, search | `workshop/02_storelite.md` |
| 23 | B-tree inserts with splits; range scans | `workshop/02_storelite.md` |
| 24 | WAL: log-before-apply, replay on startup | `workshop/02_storelite.md` |
| 25 | Bench: storelite-hash vs storelite-btree vs SQLite — write the honest loss analysis | `workshop/02_storelite.md` |
| 26 | README + architecture diagrams + blog post 2 ("I built a storage engine") | `workshop/02_storelite.md` |
| 27 | Debugging gym session 1 (planted-bug protocol, storelite branch) | `workshop/08_debugging_gym.md` |
| 28 | Ship + publish | `workshop/02_storelite.md` |

### W-Week 5 — taskforge I: the scheduler core

| Day | Work | Material |
|---|---|---|
| 29 | Design doc + schema; SKIP LOCKED claim loop proven under 10 concurrent workers | `workshop/03_taskforge.md` |
| 30 | Worker pool: process-based executor, heartbeats, graceful SIGTERM drain | `workshop/03_taskforge.md` |
| 31 | Retries with exponential backoff + jitter; visibility timeout re-delivery | `workshop/03_taskforge.md` |
| 32 | Idempotency: execution keys, exactly-once *effect* test (kill worker mid-job, prove no double effect) | `workshop/03_taskforge.md` |
| 33 | Cron scheduling: next_fire_at computation, misfire policy | `workshop/03_taskforge.md` |
| 34 | DLQ + poison-pill isolation + redrive CLI | `workshop/03_taskforge.md` |
| 35 | Ship + Saturday open source | `workshop/03_taskforge.md` |

### W-Week 6 — taskforge II: operations and interface

| Day | Work | Material |
|---|---|---|
| 36 | Prometheus metrics: queue depth, lag, per-job p99; Grafana board | `workshop/03_taskforge.md` |
| 37 | Load test: find the ceiling, document the bottleneck, fix one thing, measure again | `workshop/03_taskforge.md` |
| 38 | asyncio variant of the worker (I/O jobs) — compare under mixed load | `workshop/03_taskforge.md` |
| 39 | CLI + minimal web UI (job status, DLQ browser) | `workshop/03_taskforge.md` |
| 40 | Chaos hour: kill -9 workers under load; verify invariants held | `workshop/03_taskforge.md` |
| 41 | README, ADRs, blog post 3 ("At-least-once is a lifestyle") | `workshop/03_taskforge.md` |
| 42 | Ship + publish | `workshop/03_taskforge.md` |

### W-Week 7 — gatekeeper: auth done right

| Day | Work | Material |
|---|---|---|
| 43 | Design doc; user store with argon2id; login + sessions | `workshop/04_gatekeeper.md` |
| 44 | JWT issuing (RS256, JWKS endpoint) + refresh rotation with reuse detection | `workshop/04_gatekeeper.md` |
| 45 | OIDC: "Login with Google/GitHub" — the full code+PKCE dance, hand-rolled once | `workshop/04_gatekeeper.md` |
| 46 | RBAC middleware + tenant scoping; the IDOR test suite | `workshop/04_gatekeeper.md` |
| 47 | Rate limiting: Redis token bucket via Lua; 429 + headers; fail-open/closed flag | `workshop/04_gatekeeper.md` |
| 48 | Reverse-proxy mode: gatekeeper in front of taskforge's UI — SSO for your own tools | `workshop/04_gatekeeper.md` |
| 49 | Ship + Saturday open source | `workshop/04_gatekeeper.md` |

### W-Week 8 — gatekeeper hardening + consolidation

| Day | Work | Material |
|---|---|---|
| 50 | Self-audit against the OWASP checklist — attack your own service, write findings | `workshop/04_gatekeeper.md` |
| 51 | Fix the findings; add security tests that would have caught them | `workshop/04_gatekeeper.md` |
| 52 | Secrets hygiene pass on ALL repos: gitleaks in CI, env → proper config | `workshop/04_gatekeeper.md` |
| 53 | Debugging gym session 2 (race-condition hunt, taskforge branch) | `workshop/08_debugging_gym.md` |
| 54 | Blog post 4 ("I attacked my own auth server") | `workshop/04_gatekeeper.md` |
| 55 | Consolidation: review-queue sweep + re-read weakest reading files | `workshop/00_WORKSHOP_TRACK.md` |
| 56 | Ship + publish | `workshop/04_gatekeeper.md` |

### W-Weeks 9–12 — pypay: the capstone (full specs in its file)

| Week | Theme | Material |
|---|---|---|
| 9 | Domain core: ledger + payment aggregate, hexagonal, 0-I/O tests (days 57–63) | `workshop/05_pypay_capstone.md` |
| 10 | The pipeline: webhook ingestion, outbox, queue, state machine, reconciliation (days 64–70) | `workshop/05_pypay_capstone.md` |
| 11 | To AWS: Terraform, CI/CD with OIDC, staging + prod, first deploy (days 71–77) | `workshop/05_pypay_capstone.md` |
| 12 | Operations: dashboards, SLOs, alerts, load test, chaos drills, postmortem #1, blog post 5 (days 78–84) | `workshop/05_pypay_capstone.md` |

### W-Weeks 13–14 — fleetpulse (pypay now runs in the background — keep it alive)

| Week | Theme | Material |
|---|---|---|
| 13 | Broker + 2,000 async device simulators, QoS 1/LWT/retained, ingestion → Redis hot path (days 85–91) | `workshop/06_fleetpulse.md` |
| 14 | SSE dashboard, offline detection, cold path to Parquet + DuckDB, load-to-failure, blog post 6 (days 92–98) | `workshop/06_fleetpulse.md` |

### W-Week 15 — the brownfield sprint

| Day | Work | Material |
|---|---|---|
| 99–104 | Full week on open source: land the meaty PR; write the codebase-map doc for your target project | `workshop/07_brownfield_opensource.md` |
| 105 | Debugging gym session 3 (memory-leak hunt, fleetpulse branch) | `workshop/08_debugging_gym.md` |

### W-Week 16 — portfolio polish + the evidence harvest

| Day | Work | Material |
|---|---|---|
| 106 | READMEs pass over all repos as if a hiring manager reads only them | `workshop/00_WORKSHOP_TRACK.md` |
| 107 | Pin the six repos; profile README with the portfolio table | `workshop/00_WORKSHOP_TRACK.md` |
| 108 | **Evidence harvest**: rewrite `MY_STORIES.md` — every story now cites a repo, a number, a graph | `projects/06_synthesis_story_bank.md` |
| 109 | Mock interview using ONLY project evidence for every answer | `FINAL_MOCK_INTERVIEW.md` |
| 110 | pypay postmortem #2 + decommission-or-keep decision (write the ADR either way) | `workshop/05_pypay_capstone.md` |
| 111 | Retrospective: the ai-log, the debugging log, what you'd build differently | `workshop/00_WORKSHOP_TRACK.md` |
| 112 | Rest. | `workshop/00_WORKSHOP_TRACK.md` |

---

## 4. How workshop closes each gap (the honest mapping)

| Gap (from the assessment) | Where it's closed |
|---|---|
| Building & operating over time | pypay runs 6+ weeks in AWS with SLOs; taskforge and fleetpulse operated under load |
| Brownfield / reading others' code | open-source thread + sprint (Project 7); the codebase-map deliverable |
| Debugging as practice | debugging gym: planted-bug protocol, 3 formal sessions + every chaos drill |
| External feedback | maintainer reviews on PRs, published posts, Show HN, next-morning self-review ritual |
| Ambiguity & writing | design-doc-first rule, ADRs everywhere, 6 posts, the "what changed and why" sections |
| AI-era competence | the AI-pairing protocol + ai-log in every repo |

### 4.1 How you know that a gap is closed

| Gap | Evidence that somebody else can check |
|---|---|
| Building and operating | A dashboard screenshot over weeks, two postmortems, one cost review |
| Brownfield | A merged pull request with a maintainer's review comments that you answered |
| Debugging | Debugging-log entries with the wrong hypotheses still in them |
| External feedback | At least one public comment that made you change something, linked in the commit |
| Ambiguity and writing | "What changed and why" sections that aren't empty |
| AI-era competence | An ai-log with at least five entries that have something under "Wrong" |

### 4.2 Day 55: consolidation

1. **Review queue sweep** (60 min). Go through the self-check questions of the chapters that you used in W-weeks 1 to 8. Answer aloud. Mark each question green (fluent), yellow (slow) or red (wrong).
2. **Choose the two weakest chapters** by the number of red marks, and read only the sections with red questions (90 min).
3. **Connect** (45 min). For each red question, find the place in your own code that shows the answer, and write down the file and line. If there is none, write a ten-line experiment for pglab.
4. **Repeat** only the red questions at the end of the day and three days later.

**Done when:** every red question has either a link to your code or an experiment.

### 4.3 Days 106 and 107: the profile pass

Read each README as a hiring manager with two minutes:

- [ ] The first screen says what it is, what it proves, and shows a picture or a table.
- [ ] The quickstart works on a clean clone. Test it: `git clone <url> /tmp/check && cd /tmp/check`, then follow your own text literally.
- [ ] CI is green, and the badge points to `main`.
- [ ] Every number has a command that reproduces it, and the machine is named.
- [ ] "Limits" is honest. "Simulated payments, no customers" is written where it applies.
- [ ] No secrets, no names or data of an employer: `gitleaks git .` finds nothing.
- [ ] Repository description, topics and licence are set on GitHub.

**Pin the repos:** on your profile page, "Customize your pins", at most six. That is exactly the number of code projects here. **The profile README** is the README of a public repository whose name is your user name. Put in two sentences about you, the table from section 1 with links and one *result* per project, and the links to the posts. Nothing else.

### 4.4 Day 111: the retrospective

One page in `docs/retrospective.md` of pypay. Answer with evidence, not with feelings:

1. Which prediction was most wrong, and what did you not know?
2. What did you build twice, and what would have shown the mistake earlier?
3. From the debugging logs: which kind of bug costs you the most time?
4. From the ai-log: for which tasks is the assistant reliable, for which not? Two examples each.
5. Which project would you delete, and what would you build instead?
6. Compare planned and real days per project. What is your factor? You will need it when somebody asks for an estimate.

The answers to 1, 2 and 6 are ready-made material for "What would you do differently?".

**The meta-rule for the whole semester:** *when the project contradicts the reading, the project is right — and writing down why is the most valuable artifact you can produce.*
