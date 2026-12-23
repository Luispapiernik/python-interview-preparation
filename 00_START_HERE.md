# EPAM Senior+ Python Engineer — 7-Week Study Program

> 🎯 **November 2026 — this is no longer the active plan.** The target is now a senior Python role at any company in Switzerland, moving to Bern in February 2027. **Start from `career/00_BERN_SPRINT.md`** (the 11-week plan), with `career/01_switzerland_market_strategy.md`, `career/02_knowledge_ownership.md` and the showcase project in `lab/00_THE_LAB.md`. Everything below stays as reference — the sprint points into it day by day. **Every unit now ends with practice before its exam:** daily drills and a weekly practice day of failure-first projects with a measurement harness — see `practice/00_PRACTICE_SYSTEM.md`. **"When am I ready?"** has a measurable answer — the thirteen-item bar and its critical path in `career/04_ready_to_interview.md`; take-homes and code-review rounds are in `career/05_take_home_and_code_review.md`, and the AI questions every 2026 loop asks in `tooling/14_ai_in_the_backend_role.md`.
>
> **Studying over a full semester instead of 7 weeks?** Use **`SEMESTER_PLAN.md`** — the 16-week version of this program: it starts with the **Foundations track** (`foundations/` — machines, data, networks, database internals, distributed systems, and Python's execution model, built from scratch with the complete standard definitions), stretches these 7 weeks with lab and recall days, and adds revision cycles plus a three-mock circuit. Throughout all material, technical terms link to **`GLOSSARY.md`** — hover for the definition, click to jump, and the trail bar at the bottom of the site brings you back.
>
> **Have two semesters?** Semester 1 is this reading; **Semester 2 is the Workshop** (`workshop/00_WORKSHOP_TRACK.md`) — 16 weeks of build-operate-break projects that turn everything here into six GitHub-portfolio repos and close the gaps reading can't: operating real systems over time, working in code you didn't write, debugging as a trained skill, and getting feedback from outside your own head.

> **Want to understand money, not only code?** `finance/00_ARCHITECTURE.md` opens a separate curriculum: 380 lessons on finance and payments in general, in Colombia and in Switzerland, with building projects and exams. It is a companion for one or two years. Before interviews, read only the sixteen lessons that its §5 names.

**Candidate:** Luis Papiernik
**Target:** Senior → Staff Python Software Engineer (EPAM or any comparable loop)
**Current verdict:** *"The candidate meets the expectation. He has minor gaps but these could be covered in one month or less by providing a specific learning plan."*
**Program window:** 7 weeks @ 4+ hrs/day (+ the 2-week tooling module and the evening project track)
**Language:** English throughout (English was graded B2 — this program is also English rehearsal)

---

## 1. What the scorecard actually said

EPAM's rubric uses a 4-block bar. Here is your card, decoded:

| Area | Score | Evidence from feedback | Priority |
|---|---|---|---|
| **Python.Core** | 3 / 4 | "struggled a bit when explaining about multi-threading" | **P1** — closest to 4/4, cheapest win |
| **Python Testing** | 3 / 4 | "answered all the given questions"; coverage & integration cases not reached | P3 — hold the line |
| **Databases** | 2 / 4 | ❌ ACID, ❌ CAP theorem. "Main experience is with NoSQL." "Closer to an intermediate level." **Triggers marked red (failed).** | **P0 — biggest single gap** |
| **Solution Architecture** | 2 / 4 | "minor gaps about the Publisher/Subscriber model" | **P1** |
| **Git** | 2 / 4 | merge/rebase/squash, feature branches — no criticism recorded | P4 |
| **SDLC Implementation** | 2 / 4 | "hands-on experience for the expected checklist and the intermediate level" | P3 |
| **Docker** | 1 / 4 | images/containers/volumes/networking covered, low score | **P1** |
| **Cloud / AWS** | 1 / 4 | EC2, S3, Step Functions, security principles. L2 checklist **0 of 1** | **P1** |
| **DevOps** | 1 / 4 | "haven't covered the IaC tools/frameworks knowledge… closer to the novice level" | **P1** |
| **Software Dev Methodologies** | 1 / 4 | Scrum + Kanban yes. **"No tested their knowledge about Waterfall"** | P2 — cheap points |
| **Leadership** | 1 / 4 | Freelance lead experience + code reviews acknowledged | **P2** — you're underselling real experience |
| **Unix** | N/A | L2 checklist **0 of 2** — never tested | **P2 — will likely appear next round** |
| **Networks** | N/A | never tested | **P2 — same** |
| **Python Web Frameworks** | N/A | "I just tested the AsyncIO knowledge" | P2 |
| **English** | B2 | — | P3 — practice by studying aloud in English |

### The interviewer's own homework assignment

> **Suggestions for a candidate:**
> — Relational databases (ACID & CAP theorem)
> — PostgreSQL: explain & analyze

**Treat this as the exam syllabus.** They told you exactly what they will re-test. If you walk in and cannot deliver a crisp ACID + CAP answer and read an `EXPLAIN ANALYZE` plan out loud, nothing else you do this month matters.

### The strategic read

Three things are true at once:

1. **You already passed.** "Meets the expectation" is a hire signal. You are not recovering from a rejection — you are converting a *pass* into a *strong pass*, which is what moves the offer band.
2. **Your low scores are not all ignorance.** Docker 1/4, Cloud 1/4, and Leadership 1/4 came from areas where the interviewer ran out of time or where you gave thin answers about things you actually do daily. Your CV says you architect AWS Lambda/IoT Core payment workflows at Bold.co — that is not a 1/4 Cloud engineer. **A chunk of this gap is a communication problem, not a knowledge problem.** Week 4 addresses that directly.
3. **The Databases gap is real.** "Main experience is with NoSQL" + failing ACID and CAP is the one place where the score honestly reflects the knowledge. That gets Week 1 and the most hours.

---

## 2. The 49-day calendar

Each day: **4h focused study + 1h active recall.** Non-negotiable rule — every session ends with you explaining the day's topic out loud, in English, without notes, as if to an interviewer.

### Week 1 — Databases (the P0 gap)

| Day | Topic | File |
|---|---|---|
| 1 | Transactions, ACID, isolation levels, MVCC | `week1_databases/01_acid_and_isolation.md` |
| 2 | CAP, PACELC, consistency models, distributed trade-offs | `week1_databases/02_cap_and_distributed.md` |
| 3 | Indexes: B-tree, hash, GIN, GiST, BRIN, partial, covering | `week1_databases/03_indexes.md` |
| 4 | **EXPLAIN / ANALYZE** — reading plans, fixing slow queries | `week1_databases/04_explain_analyze.md` |
| 5 | Normalization, keys, constraints, **triggers**, stored procedures | `week1_databases/05_schema_triggers_sp.md` |
| 6 | Scaling: replication, partitioning, sharding, pooling, caching | `week1_databases/06_scaling.md` |
| 7 | NoSQL vs RDBMS, ORM trade-offs, the SQL you write live + **Week 1 exam** | `week1_databases/07_nosql_and_orm.md`, `week1_databases/08_sql_you_write.md`, `EXAM_week1.md` |

### Week 2 — Python core depth

| Day | Topic | File |
|---|---|---|
| 8 | GIL, threads, processes — **the flagged weakness** | `week2_python/01_gil_threading_multiprocessing.md` |
| 9 | asyncio, event loops, "when two event loops" | `week2_python/02_asyncio.md` |
| 10 | Decorators, closures, descriptors, exceptions | `week2_python/03_decorators_exceptions.md` |
| 11 | OOP, MRO, C3 linearisation, diamond problem | `week2_python/04_oop_mro.md` |
| 12 | Interpreter internals, memory, GC; profiling | `week2_python/05_internals_memory.md`, `week2_python/08_profiling_performance.md` |
| 13 | Live-coding drills; iterators, generators, context managers | `week2_python/06_coding_drills.md`, `week2_python/07_iterators_generators_context.md` |
| 14 | **Week 2 exam** | `EXAM_week2.md` |

### Week 3 — Infrastructure (the 1/4 cluster)

| Day | Topic | File |
|---|---|---|
| 15 | Docker: images, layers, volumes, networking, Compose | `week3_infra/01_docker.md` |
| 16 | AWS: compute, storage, Step Functions, IAM, security | `week3_infra/02_aws.md` |
| 17 | IaC: Terraform, CloudFormation, CDK — **the novice gap** | `week3_infra/03_iac.md` |
| 18 | CI/CD pipelines, release strategies, deployment patterns | `week3_infra/04_cicd.md` |
| 19 | Unix: processes, signals, permissions, text tooling | `week3_infra/05_unix.md` |
| 20 | Networks: TCP/IP, HTTP, TLS, DNS, load balancing; Kubernetes | `week3_infra/06_networks.md`, `week3_infra/07_kubernetes.md` |
| 21 | **Week 3 exam** | `EXAM_week3.md` |

### Week 4 — Architecture, process, and delivery

| Day | Topic | File |
|---|---|---|
| 22 | Design patterns + SOLID (with Python idioms) | `week4_architecture/01_patterns_solid.md` |
| 23 | **Pub/Sub**, messaging, event-driven, microservices | `week4_architecture/02_pubsub_messaging.md` |
| 24 | Testing strategy: pyramid, mocks, coverage, integration | `week4_architecture/03_testing.md` |
| 25 | SDLC + methodologies incl. **Waterfall** | `week4_architecture/04_sdlc_methodologies.md` |
| 26 | **Leadership & behavioural — your STAR story bank** | `week4_architecture/05_leadership_star.md` |
| 27 | Python web frameworks; system design practice | `week4_architecture/06_web_frameworks.md` |
| 28 | **Mock interview #1 — diagnostic** | `FINAL_MOCK_INTERVIEW.md` |

### Week 5 — Architecture depth (the extra week)

> **Why this week has the highest stakes.** Your CV claims **DDD** and **Hexagonal Architecture** at Bold, **Clean Architecture** at Headcount365, and **hexagonal principles** at Team International. Solution Architecture scored **2/4**. Interviewers probe CV claims harder than anything else, because an unsupported claim is a credibility problem rather than merely a gap. This week converts three claims into three demonstrable capabilities — and produces a public repo as evidence.

| Day | Topic | File |
|---|---|---|
| 29 | DDD strategic: bounded contexts, ubiquitous language, ACL | `week5_architecture/01_ddd_strategic.md` |
| 30 | DDD tactical: **aggregates**, value objects, domain events | `week5_architecture/02_ddd_tactical.md` |
| 31 | **Hexagonal / Clean / Onion** — ports, adapters, dependency rule | `week5_architecture/03_hexagonal_clean_onion.md` |
| 32 | SOLID in depth — violations, fixes, and over-application | `week5_architecture/04_solid_deep.md` |
| 33 | Design patterns catalog, Python-idiomatic | `week5_architecture/05_design_patterns.md` |
| 34 | ADRs, quality attributes, fitness functions, tech debt strategy | `week5_architecture/06_architecture_practices.md` |
| 35 | **Hands-on refactoring project** + Week 5 exam + **re-run the mock** | `week5_architecture/07_refactoring_project.md` |

**Take the Day 28 mock as a diagnostic, then Week 5, then re-run the mock.** The delta between the two attempts is the clearest evidence that the month worked.

### Week 6 — Algorithms & data structures (the round every other company runs)

> **Why this week exists.** Your coding round was Python-mechanics-heavy, but senior/staff loops — at EPAM and everywhere else — also run a dedicated algorithms round. The palindrome you were given *is* a two-pointer problem; this week turns "I can solve it" into "I can name the pattern, state the complexity, and defend the trade-off."

| Day | Topic | File |
|---|---|---|
| 36 | Big-O, arrays, strings, two pointers, sliding window, binary search | `week6_algorithms/01_complexity_arrays_strings.md` |
| 37 | Hash maps, sets, heaps, stacks, queues — the stdlib arsenal | `week6_algorithms/02_hashmaps_heaps_stacks.md` |
| 38 | Linked lists, trees, BSTs, LRU cache | `week6_algorithms/03_linkedlists_trees.md` |
| 39 | Graphs: BFS, DFS, topological sort, Dijkstra | `week6_algorithms/04_graphs.md` |
| 40 | Recursion, backtracking, dynamic programming, greedy | `week6_algorithms/05_recursion_dp_greedy.md` |
| 41 | Python idioms, sorting, the 15-problem drill gauntlet | `week6_algorithms/06_python_idioms_drills.md` |
| 42 | **Week 6 exam** (written + live-coded sections) | `exams/EXAM_week6.md` |

### Week 7 — Security, system design & the staff bar

> **Why this week exists.** Three topics that appear in every senior/staff loop and were absent from the original program: application security (you build *payment* systems — you will be asked), the system-design round as a *method* rather than scattered knowledge, and the staff-level behavioral bar. This is the week that aims past "senior" at "staff."

| Day | Topic | File |
|---|---|---|
| 43 | OWASP Top 10, injection, XSS/CSRF, SSRF, Python attack surface | `week7_security_design/01_owasp_web_security.md` |
| 44 | AuthN/AuthZ: sessions vs JWT, OAuth2/OIDC, RBAC, IDOR | `week7_security_design/02_authn_authz.md` |
| 45 | Applied crypto, secrets management, IAM & cloud hardening | `week7_security_design/03_secrets_crypto_cloud.md` |
| 46 | The system design interview: method, building blocks, estimation | `week7_security_design/04_system_design_method.md` |
| 47 | Seven timed design drills with model answers (payments, IoT, scheduler) | `week7_security_design/05_system_design_drills.md` |
| 48 | The staff engineer interview: scope, influence, strategy | `week7_security_design/06_staff_engineer.md` |
| 49 | **Week 7 exam** (incl. one cold 35-min design) + **final mock re-run** | `exams/EXAM_week7.md`, `FINAL_MOCK_INTERVIEW.md` |

---

### 🔁 Running in parallel: the Project Portfolio Track

> **`projects/00_PROJECT_TRACK.md` — 5 weeks, ~45–60 min/day, evenings.**

Your interview scored **1/4 on Cloud while the same feedback praised your AWS experience**, and **1/4 on Leadership while the interviewer wrote *"I identified the candidate worked as a freelance"*** — meaning they inferred it rather than being told. The pattern across your whole scorecard is *evidence you have and didn't spend.* Your GitHub projects are the densest untapped source of that evidence, and they map onto your gaps almost exactly:

| Gap | Project that answers it |
|---|---|
| Python.Core — *"struggled explaining multi-threading"* | **Fractales** — real `multiprocessing.Pool`, measured chunksize tuning |
| Solution Architecture 2/4 | **PyCellsLib** — a framework of four abstract classes and a coordinator; DIP and OCP before you had the words |
| DDD/Hexagonal (CV claims) | **Comics Translator** — your own TODO describes ports and adapters |
| Inheritance / LSP | **AlgebraicObject** — Semigroup→Monoid→Group |
| Interpreter internals | **Turing Machine (C++)** |

**Pair it with the main track:** P-Week 1 (Fractales) alongside Week 2 (GIL) — the theory gets a hook and the project gets vocabulary. P-Weeks 2–4 alongside Week 5 (architecture).

---

### ➕ The Protocols and Tooling module — 2 weeks, full time

> **`tooling/00_TOOLING_TRACK.md`** — run after Week 5, or slot between Weeks 3 and 4.

This closes a different kind of gap from the rest of the program: **things you use daily and can't explain.** Those are more dangerous than knowledge gaps, because an interviewer assumes competence in your daily tools and probes them hardest.

**The headline example:** your CV says you architect payment workflows on **AWS IoT Core** — which *is* an MQTT broker. MQTT has QoS levels with genuinely different delivery semantics, retained messages, Last Will, and session persistence, all of which matter for a POS terminal losing power mid-transaction. **In 96,000 words of prep, MQTT appeared twice as a passing mention.** Day 6 of this module is plausibly worth two full bands on the Cloud score by itself.

Genuinely new here: **WebSockets · MQTT · gRPC/protobuf · MVC · OpenTelemetry · SLI/SLO/error budgets · GitHub Actions OIDC.** Everything else deepens what Week 3 covered at survey level.

---

## 3. Daily structure (the 4-hour block)

| Block | Duration | What you do |
|---|---|---|
| **Read** | 60–90 min, two sittings for a long chapter | Work through the day's `.md` file. Do not skim. Stop at every "🎯 Interview answer" box and read it aloud. |
| **Build** | 90 min | Run the labs. Type the code and SQL yourself — do not copy-paste. Break things deliberately. |
| **Recall** | 45 min | Close everything. Write the day's key answers from memory. Compare. The gap is your real study list. |
| **Rehearse** | 45 min | Record yourself answering the day's interview questions **out loud in English.** Play it back once. |

**The recall and rehearse blocks are the ones that change your score.** Reading feels productive and isn't. You failed ACID in the interview not because you'd never read about it, but because you'd never *said* it under pressure.

---

## 4. How you'll know it's working

Score yourself honestly at each checkpoint exam:

| Exam score | Meaning |
|---|---|
| **< 60%** | Redo the week. Do not advance. |
| **60–80%** | Advance, but re-drill the missed items during the next week's recall block. |
| **> 80%** | Advance clean. |

Target on the final mock: **≥ 85%**, with **zero** misses on ACID, CAP, `EXPLAIN ANALYZE`, GIL/threading, Pub/Sub, **aggregates, and ports vs adapters.** Those seven are the ones with your name on them.

**Week 5 carries a higher bar — 85%.** Everywhere else you're closing a gap the interviewer identified. There, you're defending a claim you made yourself.

**Every exam now has a full answer key** (`exams/EXAM_*_ANSWERS.md`). Grade against the key, not against your memory of the day's file — and any question you miss goes into the site's review queue as a flashcard until you've recalled it correctly twice.

---

## 5. Three rules for the interview itself

**1. Lead with the trade-off, not the definition.**
Junior answer: "ACID means Atomicity, Consistency, Isolation, Durability."
Senior answer: "ACID is the contract a transaction gives you. The one that actually costs you in production is Isolation — Postgres defaults to Read Committed, and most teams don't realise that means they're exposed to non-repeatable reads. At Bold I care about that specifically for payment state transitions, because…"

**2. Route every abstract question back to your own systems.**
You have unusually good material: payment authorizations/voids/reversions at Bold.co, vendor-agnostic HR/finance middleware with idempotency at Headcount365, PySpark pipelines at Guane, a C++ interpreter, a multiprocessing fractal renderer. Every one of those is a concrete answer to an abstract question. The interviewer noted your professional AWS experience as a *strength* — but scored Cloud 1/4. **You had the evidence and didn't spend it.**

**3. When you don't know, say so — then reason.**
"I haven't used Terraform in production. I've built and broken a small setup in a lab, and I know the deployment side from ____ *(what your team really uses)*, so let me tell you what I understand the model to be and you can correct me." That reads as senior. Bluffing reads as junior, and the interviewer will find the edge of your knowledge within two follow-ups regardless.

---

## 6. Where to study (curated, not exhaustive)

**Databases**

- *Designing Data-Intensive Applications*, Kleppmann — Ch. 5 (replication), 6 (partitioning), 7 (transactions), 9 (consistency). The single highest-value book for your gap.
- PostgreSQL docs: [Transaction Isolation](https://www.postgresql.org/docs/current/transaction-iso.html), [Using EXPLAIN](https://www.postgresql.org/docs/current/using-explain.html)
- [use-the-index-luke.com](https://use-the-index-luke.com/) — free, and the best index tutorial that exists
- [explain.dalibo.com](https://explain.dalibo.com/) — paste a plan, get a visualisation

**Python**

- [Python docs: asyncio](https://docs.python.org/3/library/asyncio.html), [threading](https://docs.python.org/3/library/threading.html)
- David Beazley, ["Understanding the GIL"](https://www.dabeaz.com/GIL/) — still the definitive talk
- PEP 703 (free-threaded CPython), PEP 492 (async/await), PEP 3119 (ABCs)
- Your own `python_concurrency.md`, `python_memory_management.md`, `python_metaclass_and_lazy_evaluation.md` — already strong, reuse them

**Infrastructure**

- [Docker docs: Best practices for Dockerfiles](https://docs.docker.com/develop/develop-images/dockerfile_best-practices/)
- [AWS Well-Architected Framework](https://aws.amazon.com/architecture/well-architected/) — the security & reliability pillars
- [Terraform: Get Started](https://developer.hashicorp.com/terraform/tutorials)

**Architecture**

- *Fundamentals of Software Architecture*, Richards & Ford
- [microservices.io patterns](https://microservices.io/patterns/) — Chris Richardson, especially Saga and Outbox
- Refactoring Guru: [Design Patterns](https://refactoring.guru/design-patterns)

**Architecture — Week 5 specifically**

- *Architecture Patterns with Python*, Percival & Gregory — **read this one first.** Free at [cosmicpython.com](https://www.cosmicpython.com/). It is exactly DDD + hexagonal + events, in Python, and it is the single best-matched book to this week.
- *Domain-Driven Design Distilled*, Vernon — the short version of Evans. Read before the blue book.
- *Domain-Driven Design*, Evans — the original. Reference, not cover-to-cover.
- *Implementing Domain-Driven Design*, Vernon — the practical companion.
- Cockburn's original [Hexagonal Architecture](https://alistair.cockburn.us/hexagonal-architecture/) post
- *Clean Architecture*, Martin — Part V is the useful part
- *Building Evolutionary Architectures*, Ford/Parsons/Kua — fitness functions
- [adr.github.io](https://adr.github.io/) and Michael Nygard's original ADR post
- [c4model.com](https://c4model.com/) — Simon Brown

**Algorithms — Week 6**

- [NeetCode roadmap](https://neetcode.io/roadmap) — the 150 problems, organized by exactly the patterns in Week 6; drill here after each day
- *Grokking the Coding Interview* (Design Gurus) — the pattern-first framing Week 6 uses
- [LeetCode](https://leetcode.com/) — filter by pattern tag, sort by frequency; mediums only, hards are poor ROI
- Python docs: [`heapq`](https://docs.python.org/3/library/heapq.html), [`bisect`](https://docs.python.org/3/library/bisect.html), [`collections`](https://docs.python.org/3/library/collections.html) — read the intro of each once

**Security — Week 7**

- [OWASP Top 10](https://owasp.org/www-project-top-ten/) and the [OWASP Cheat Sheet Series](https://cheatsheetseries.owasp.org/) — the cheat sheets are the practical layer
- [PortSwigger Web Security Academy](https://portswigger.net/web-security) — free, hands-on labs; do the SQLi and access-control paths
- JWT: [RFC 8725 (JWT Best Current Practices)](https://datatracker.ietf.org/doc/html/rfc8725) — short, and it *is* the trap list
- [AWS IAM best practices](https://docs.aws.amazon.com/IAM/latest/UserGuide/best-practices.html)

**System design & staff — Week 7**

- *Designing Data-Intensive Applications*, Kleppmann — you already own it for Week 1; Ch. 1–4 + 8 are the design-round chapters
- *System Design Interview Vol. 1*, Alex Xu — the interview-format book; skim after Day 46, drill Day 47 instead of reading more
- [The System Design Primer](https://github.com/donnemartin/system-design-primer) — free reference
- *Staff Engineer*, Will Larson + [staffeng.com](https://staffeng.com/) — the stories section calibrates what "staff" answers sound like
- *The Staff Engineer's Path*, Tanya Reilly — the influence-without-authority material

---

## 7. File map

```
Python Interview Preparation/
├── 00_START_HERE.md              ← you are here
├── week1_databases/              ← P0. ACID, CAP, EXPLAIN, triggers, scaling
├── week2_python/                 ← concurrency, asyncio, MRO, internals
├── week3_infra/                  ← Docker, AWS, IaC, CI/CD, Unix, networks
├── week4_architecture/           ← patterns, Pub/Sub, testing, SDLC, STAR
├── week5_architecture/           ← DDD, hexagonal, SOLID, patterns, ADRs
│   └── refactoring_project/      ← working code. Your portfolio artifact.
├── week6_algorithms/             ← Big-O, patterns, structures, DP, drills
├── week7_security_design/        ← OWASP, auth, system design method + drills, staff bar
├── projects/                     ← ⟵ PARALLEL TRACK: your own GitHub projects
│   └── PROJECT_QA_BANK.md        ← 110 questions. Drill daily from P-Week 3.
├── tooling/                      ← ⟵ 2-WEEK MODULE: protocols + daily tooling
│   └── 05_mqtt.md                ← ⚠️ the protocol you run in production
├── exams/                        ← checkpoint exams — every exam has an answer key
├── FINAL_MOCK_INTERVIEW.md
└── CHEATSHEET.md                 ← read this the morning of
```

**Two files you create yourself, and both matter more than anything I wrote:**

- `MY_STORIES.md` (Day 26) — your STAR story bank
- `refactoring_project/` pushed to GitHub (Day 35) — the answer to "tell me about the hexagonal work on your CV"

---

**Start with `week1_databases/01_acid_and_isolation.md`. Today.**
