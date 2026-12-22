# The Semester Plan — 16 Weeks to the Best Version of This Engineer

> **This is the long-form program**: the 7-week sprint (`00_START_HERE.md`) stretched onto a semester frame, with the new **Foundations track first**, spaced **revision cycles** built in (re-testing beats re-reading), and a closing **mock circuit**. Daily rhythm stays the sprint's: ~4 h focused study + 1 h active recall, every session ending with the day's topic explained out loud, in English, without notes. Evenings: the Project Track (`projects/00_PROJECT_TRACK.md`) in parallel from S-Week 3.
>
> **This is Semester 1 (reading). Semester 2 is the Workshop (building):** `workshop/00_WORKSHOP_TRACK.md` — 16 weeks of portfolio projects that make the theory true, close the practical gaps reading can't (operating real systems, brownfield code, debugging, external feedback, ambiguity), and produce six pinnable GitHub repos. Do the reading first; the workshop assumes it.
>
> **Practice before every exam (added November 2026):** each week of this plan maps to a practice unit in `practice/` (Foundations → U0, Databases → U1, Python → U2 … Protocols → U8, Tooling → U9, Domain → U10). Do the unit's drills on the days you read their chapters, and run its practice day before the exam. Start with `practice/00_PRACTICE_SYSTEM.md`.
>
> **Chapters are long because they are complete.** Read by your gaps: self-check first, then the *section in one minute* blocks, then the sections you couldn't explain. The method is in `career/00_BERN_SPRINT.md`, "How to read a long chapter in the time you have".
>
> **The three standing rules of the semester:**
>
> 1. **The review queue is daily and non-negotiable** — 15 minutes, first thing. It holds only your debts (lapsed cards + missed exam questions).
> 2. **Exams gate progress**: below 80% (85% for Weeks 5's material), the *missed sections* — not the whole week — get redone before advancing.
> 3. **Follow every glossary link you're not sure of.** The trail bar brings you back. Fluency with the standard definitions is a stated goal of the semester, not a side effect.

---

## Phase I — Foundations (S-Weeks 1–2): the from-scratch layer

### S-Week 1 — Machines, data, and networks

| Day | Topic | Material |
|---|---|---|
| 1 | How a computer runs a program (sections 0–3): CPU, memory hierarchy, OS, syscalls, processes | `foundations/01_how_computers_run_programs.md` |
| 2 | Virtual memory, threads, files (sections 4–7) — and the race-condition seed; labs in section 8 | `foundations/01_how_computers_run_programs.md` |
| 3 | Data representation (sections 1–3): integers, IEEE 754, why money is never a float | `foundations/02_data_representation.md` |
| 4 | Text, encodings, serialization, hashing — both tiers (sections 4–6), then the case study and experiments | `foundations/02_data_representation.md` |
| 5 | Networks I (sections 0–3): layers, IP's failure list, UDP vs TCP mechanisms | `foundations/03_networks_from_scratch.md` |
| 6 | Networks II (sections 4–9): DNS, sockets, TLS architecture, latency math, one payment call; labs | `foundations/03_networks_from_scratch.md` |
| 7 | **Recall day**: all three self-checks out loud; first flashcard pass | `foundations/01_how_computers_run_programs.md` |

### S-Week 2 — Databases, distribution, and Python from first principles

| Day | Topic | Material |
|---|---|---|
| 8 | Database internals I (sections 1–4): pages, buffer pool, B-trees derived, the WAL | `foundations/04_database_internals.md` |
| 9 | Database internals II (sections 5–10): MVCC, isolation, the planner; labs | `foundations/04_database_internals.md` |
| 10 | The relational model: relations, keys, algebra, NULL, normalization | `foundations/05_relational_model_sql.md` |
| 11 | Distributed systems: impossibilities, time, replication, consensus | `foundations/06_distributed_systems.md` |
| 12 | Python's execution model: pipeline, objects, scopes, protocols | `foundations/07_python_execution_model.md` |
| 13 | Cross-connections day: find all five costumes of race-condition and of exactly-once | `foundations/06_distributed_systems.md` |
| 14 | **Foundations exam** | `exams/EXAM_foundations.md` |

---

## Phase II — The core curriculum, deepened (S-Weeks 3–13)

### S-Week 3 — Databases I (the P0 gap, on prepared ground)

| Day | Topic | Material |
|---|---|---|
| 15 | ACID and isolation levels — now derivable from MVCC | `week1_databases/01_acid_and_isolation.md` |
| 16 | Isolation labs: reproduce every anomaly in psql yourself | `week1_databases/01_acid_and_isolation.md` |
| 17 | CAP, PACELC, consistency models — now derivable from Foundations 6 | `week1_databases/02_cap_and_distributed.md` |
| 18 | Indexes in depth + the left-prefix rule from first principles | `week1_databases/03_indexes.md` |
| 19 | EXPLAIN ANALYZE — reading plans as planner audits | `week1_databases/04_explain_analyze.md` |
| 20 | EXPLAIN labs: break and fix five slow queries | `week1_databases/04_explain_analyze.md` |
| 21 | **Recall day** + review queue sweep | `week1_databases/01_acid_and_isolation.md` |

### S-Week 4 — Databases II

| Day | Topic | Material |
|---|---|---|
| 22 | Schema design, constraints, triggers, stored procedures | `week1_databases/05_schema_triggers_sp.md` |
| 23 | SQL mastery: windows, CTEs, top-N-per-group cold | `week1_databases/08_sql_you_write.md` `foundations/05_relational_model_sql.md` |
| 24 | Scaling: replication, partitioning, sharding, pooling | `week1_databases/06_scaling.md` |
| 25 | NoSQL and ORMs — the internals-aware version | `week1_databases/07_nosql_and_orm.md` |
| 26 | **Week 1 exam** (answer key after, misses → queue) | `exams/EXAM_week1.md` |
| 27 | Redo missed sections; drill DB flashcards | `exams/EXAM_week1_ANSWERS.md` |
| 28 | Buffer day / catch-up | `week1_databases/06_scaling.md` |

### S-Week 5 — Python core I

| Day | Topic | Material |
|---|---|---|
| 29 | GIL, threading, multiprocessing — the flagged weakness | `week2_python/01_gil_threading_multiprocessing.md` |
| 30 | Concurrency deep dive + labs | `python_concurrency.md` |
| 31 | asyncio and event loops | `week2_python/02_asyncio.md` |
| 32 | asyncio labs: TaskGroup, semaphores, cancellation | `week2_python/02_asyncio.md` |
| 33 | Decorators, closures, exceptions | `week2_python/03_decorators_exceptions.md` |
| 34 | Memory management deep dive | `python_memory_management.md` |
| 35 | **Recall day** + review queue sweep | `week2_python/01_gil_threading_multiprocessing.md` |

### S-Week 6 — Python core II

| Day | Topic | Material |
|---|---|---|
| 36 | OOP, MRO, descriptors | `week2_python/04_oop_mro.md` |
| 37 | Internals and memory; profiling and performance | `week2_python/05_internals_memory.md` `week2_python/08_profiling_performance.md` |
| 38 | Iterators, generators and context managers; metaclasses and lazy evaluation | `week2_python/07_iterators_generators_context.md` `python_metaclass_and_lazy_evaluation.md` |
| 39 | Typing and modern Python (3.10–3.14) | `python_typing_modern_features.md` |
| 40 | Coding drills, timed and narrated | `week2_python/06_coding_drills.md` |
| 41 | **Week 2 exam** | `exams/EXAM_week2.md` |
| 42 | Redo missed sections; queue sweep | `exams/EXAM_week2_ANSWERS.md` |

### S-Week 7 — Algorithms I

| Day | Topic | Material |
|---|---|---|
| 43 | Big-O, arrays, two pointers, sliding window, binary search | `week6_algorithms/01_complexity_arrays_strings.md` |
| 44 | Drill: 4 Tier-1 problems, timed | `week6_algorithms/06_python_idioms_drills.md` |
| 45 | Hash maps, heaps, stacks, queues | `week6_algorithms/02_hashmaps_heaps_stacks.md` |
| 46 | Drill: monotonic stack + top-K + LRU | `week6_algorithms/02_hashmaps_heaps_stacks.md` |
| 47 | Linked lists, trees, BSTs | `week6_algorithms/03_linkedlists_trees.md` |
| 48 | Drill: tree problems + serialize/deserialize | `week6_algorithms/03_linkedlists_trees.md` |
| 49 | **Recall day**: recognition table to automaticity | `week6_algorithms/01_complexity_arrays_strings.md` |

### S-Week 8 — Algorithms II + Revision Cycle 1

| Day | Topic | Material |
|---|---|---|
| 50 | Graphs: BFS, DFS, topo sort, Dijkstra | `week6_algorithms/04_graphs.md` |
| 51 | Recursion, backtracking, DP, greedy | `week6_algorithms/05_recursion_dp_greedy.md` |
| 52 | DP drill day: 5 problems through the checklist | `week6_algorithms/05_recursion_dp_greedy.md` |
| 53 | Python idioms + the full drill gauntlet | `week6_algorithms/06_python_idioms_drills.md` |
| 54 | **Week 6 exam** | `exams/EXAM_week6.md` |
| 55 | **Revision Cycle 1**: re-take every missed section of foundations/week1/week2 exams | `exams/EXAM_foundations.md` |
| 56 | Buffer / drill weakest patterns | `week6_algorithms/06_python_idioms_drills.md` |

### S-Week 9 — Infrastructure

| Day | Topic | Material |
|---|---|---|
| 57 | Docker: namespaces, cgroups, images, networking | `week3_infra/01_docker.md` |
| 58 | AWS: compute, messaging, IAM | `week3_infra/02_aws.md` |
| 59 | IaC: Terraform — build the lab repo | `week3_infra/03_iac.md` |
| 60 | CI/CD and release strategies | `week3_infra/04_cicd.md` |
| 61 | Unix operations | `week3_infra/05_unix.md` |
| 62 | Networks applied; Kubernetes for backend engineers | `week3_infra/06_networks.md` `week3_infra/07_kubernetes.md` |
| 63 | **Week 3 exam** + redo misses | `exams/EXAM_week3.md` |

### S-Week 10 — Protocols (tooling track I)

| Day | Topic | Material |
|---|---|---|
| 64 | TCP/UDP/QUIC in production depth | `tooling/01_tcp_udp_quic.md` |
| 65 | HTTP semantics and caching | `tooling/02_http.md` |
| 66 | TLS in practice | `tooling/03_tls.md` |
| 67 | WebSockets | `tooling/04_websockets.md` |
| 68 | **MQTT — the production protocol** | `tooling/05_mqtt.md` |
| 69 | gRPC and protobuf | `tooling/06_rpc_grpc.md` |
| 70 | **Recall day**: protocol comparison table from memory | `tooling/00_TOOLING_TRACK.md` |

### S-Week 11 — Tooling II

| Day | Topic | Material |
|---|---|---|
| 71 | MVC and Django | `tooling/07_mvc_django.md` |
| 72 | FastAPI and API design | `tooling/08_fastapi_api_design.md` |
| 73 | Monolith vs microservices | `tooling/09_monolith_microservices.md` |
| 74 | Observability | `tooling/10_observability.md` |
| 75 | Scalability patterns | `tooling/11_scalability.md` |
| 76 | Git internals + GitHub Actions | `tooling/12_git_github_actions.md` |
| 77 | **Tooling exam** (both parts) + toolchain + AI in the backend role (bonus Section I) | `exams/EXAM_tooling.md` `tooling/14_ai_in_the_backend_role.md` |

### S-Week 12 — Architecture, process, and delivery

| Day | Topic | Material |
|---|---|---|
| 78 | Patterns and SOLID | `week4_architecture/01_patterns_solid.md` |
| 79 | Pub/Sub and messaging — the named gap | `week4_architecture/02_pubsub_messaging.md` |
| 80 | Testing strategy | `week4_architecture/03_testing.md` |
| 81 | SDLC and methodologies incl. Waterfall | `week4_architecture/04_sdlc_methodologies.md` |
| 82 | Leadership and STAR bank — write `MY_STORIES.md` | `week4_architecture/05_leadership_star.md` |
| 83 | Web frameworks | `week4_architecture/06_web_frameworks.md` |
| 84 | **Week 4 exam** + **Mock interview #1 (diagnostic)** | `exams/EXAM_week4.md`, `FINAL_MOCK_INTERVIEW.md` |

### S-Week 13 — Architecture depth (the CV claims)

| Day | Topic | Material |
|---|---|---|
| 85 | DDD strategic | `week5_architecture/01_ddd_strategic.md` |
| 86 | DDD tactical: aggregates | `week5_architecture/02_ddd_tactical.md` |
| 87 | Hexagonal / Clean / Onion | `week5_architecture/03_hexagonal_clean_onion.md` |
| 88 | SOLID deep + patterns catalog | `week5_architecture/04_solid_deep.md` |
| 89 | ADRs, fitness functions, tech debt | `week5_architecture/06_architecture_practices.md` |
| 90 | Refactoring project — push to GitHub | `week5_architecture/07_refactoring_project.md` |
| 91 | **Week 5 exam** (85% bar) | `exams/EXAM_week5.md` |

---

## Phase III — Security, design, staff, and the mock circuit (S-Weeks 14–16)

### S-Week 14 — Security and system design

| Day | Topic | Material |
|---|---|---|
| 92 | OWASP and web security | `week7_security_design/01_owasp_web_security.md` |
| 93 | AuthN/AuthZ: JWT, OAuth2, RBAC | `week7_security_design/02_authn_authz.md` |
| 94 | Crypto, secrets, IAM hardening | `week7_security_design/03_secrets_crypto_cloud.md` |
| 95 | The system design method + estimation | `week7_security_design/04_system_design_method.md` |
| 96 | Design drills 1–3 (shortener, rate limiter, feed) | `week7_security_design/05_system_design_drills.md` |
| 97 | Design drills 4–6 (webhooks, IoT, scheduler) | `week7_security_design/05_system_design_drills.md` |
| 98 | **Recall day** + review queue sweep | `week7_security_design/04_system_design_method.md` |

### S-Week 15 — Staff bar + Revision Cycle 2

| Day | Topic | Material |
|---|---|---|
| 99 | The staff engineer interview; apply the transform to your stories | `week7_security_design/06_staff_engineer.md` |
| 100 | **Week 7 exam** (incl. the cold design) | `exams/EXAM_week7.md` |
| 101 | **Revision Cycle 2**: re-take missed sections of weeks 3, 6, tooling | `exams/EXAM_week3.md` |
| 102 | Re-take missed sections of weeks 4, 5 | `exams/EXAM_week5.md` |
| 103 | Project track synthesis: the story bank + Q&A bank drill | `projects/06_synthesis_story_bank.md` |
| 104 | Fresh design drill (new prompt, cold, 35 min) + algorithms gauntlet re-run | `week7_security_design/05_system_design_drills.md` |
| 105 | Buffer / weakest-area day (let the Progress page choose) | `exams/EXAM_week7_ANSWERS.md` |

### S-Week 16 — The mock circuit

| Day | Topic | Material |
|---|---|---|
| 106 | **Mock interview #2** — full, recorded, in English | `FINAL_MOCK_INTERVIEW.md` |
| 107 | Gap repair from mock #2; queue sweep to zero; a PR review against the clock (D11.1) | `FINAL_MOCK_INTERVIEW.md` `career/05_take_home_and_code_review.md` |
| 108 | Live-coding circuit: 6 timed drills, narrated | `week6_algorithms/06_python_idioms_drills.md` |
| 109 | System design circuit: 2 cold drills back-to-back | `week7_security_design/05_system_design_drills.md` |
| 110 | **Mock interview #3** — the delta from #1 is your evidence | `FINAL_MOCK_INTERVIEW.md` |
| 111 | Story bank final pass; five questions for them; CHEATSHEET read-through; check the ready-to-interview bar | `CHEATSHEET.md` `career/04_ready_to_interview.md` |
| 112 | Rest. Seriously — the last day is rest. | `CHEATSHEET.md` |

---

## How the semester tracks progress

- **Exam gates:** each exam ≥ 80% (Week 5: 85%) before its phase closes; revision cycles 1 and 2 exist to re-test, because *retrieval*, not re-reading, is what builds retention.
- **The review queue trends to zero** by S-Week 16. If it's growing in Phase II, slow down — you're reading faster than you're retaining.
- **Three mocks, spaced** (days 84, 106, 110): the first is diagnostic, the last is a dress rehearsal; the delta between them is the semester's measurable outcome.
- **The portfolio artifacts** ship on a calendar, not "eventually": Terraform lab (day 59), `MY_STORIES.md` (day 82), refactoring repo public (day 90).
