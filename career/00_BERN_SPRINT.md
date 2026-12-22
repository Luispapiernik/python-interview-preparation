# The Bern Sprint — 11 Weeks to February

> **This is your active plan.** It compresses the semester into what matters before you move: build the lab, refresh and own everything on your CV, close the payments and Swiss-domain gaps, run the job search from week 1 — and, since the November update, **practise every concept before you're examined on it**. Each study day now carries a short drill; each week ends with a practice day of two projects whose evidence you take into the exam. The 16-week semester and the workshop remain in the hub as reference.
>
> **"Am I ready?"** has a measurable answer: the thirteen-item **ready-to-interview bar** in `career/04_ready_to_interview.md` (the hub's *Ready* page ticks most of it automatically). Check it on days 49 and 70; if time runs short, its critical path says what to do first.
>
> **Window:** Monday 16 November 2026 → end of January 2027 (77 days). **Load:** 4+ hours a day; practice days run longer.

---

## The weekly rhythm

```
 Day 1–5  study days     theory + same-day drill + lab block
 Day 6    PRACTICE DAY   two projects from the unit, failure-first, evidence files
 Day 7    EXAM DAY       exam (with your evidence open in your head) → recall → feed the lab
```

How the practice works — the loop, the failure-first protocol, the evidence file, the harness — is in `practice/00_PRACTICE_SYSTEM.md`. **Read it on day 4, before your first drill.**

## The daily shape — study days (~4.5 h)

| Block | Time | What |
|---|---|---|
| **Review queue** | 15 min | Hub → *Review queue*. Only your debts: lapsed cards, missed exam and quiz questions. |
| **CV walk** | 15 min | One CV line, four layers, three follow-ups, recorded (`career/02_knowledge_ownership.md` §9). |
| **Theory** | 60 min | The day's chapter, read by its gaps (see *How to read a long chapter* below), its **simulators** and its **chapter quiz**. |
| **Drill** | 45 min | The drill(s) listed for the day — hard stop at 60 min. Prediction first, number at the end. The hub shows them under the chapter and on *Today*. |
| **Lab** | 90 min | The day's pypay milestone. On the day after an exam: port the practice-day winners into pypay with an ADR (the 48-hour rule). |
| **Search & speak** | 45 min | Applications (target 6–10/week) + 15 min in the **interview simulator**. |

## How to read a long chapter in the time you have

Since December 2026 every chapter explains its topic completely, so most are 6,000–12,000 words: 40 to 70 minutes of plain reading, more when you run the code. You don't need all of it every time. **Let the self-check decide what you read:**

| Step | Time | What |
|---|---|---|
| 1. Cold test | 10 min | Open the chapter at its *Self-check* and answer out loud, before reading. Mark each question *Got it*, *Shaky* or *Missed* |
| 2. Summaries | 5–10 min | Read only the *section in one minute* blocks, in order |
| 3. Read the gaps | 30–45 min | Read in full the sections behind *Shaky* and *Missed* (the *Where?* button jumps there) and any summary you couldn't explain to a colleague. Run their code |
| 4. Close | 5 min | Answer the missed questions again without looking. What still fails goes to the review queue |

- **A topic that is new to you** (often infrastructure, protocols or DDD): read it in full, in two sittings, and move the optional drill.
- **A day with two chapters:** do steps 1 and 2 for both first, then spend step 3 on the weaker one.
- **Before an interview:** only the summaries, the 🎯 boxes and `CHEATSHEET.md`.

## The practice day (~6 h, then take the evening off)

| Block | Time | What |
|---|---|---|
| Review queue | 15 min | As usual |
| Project A | 2–2.5 h | Hypothesis → wrong way → break → **decide** → fix → re-measure |
| Project B | 2–2.5 h | Same protocol |
| Evidence | 30 min | `python harness/evidence.py check` on both; record the two 60-second answers |
| Applications | 30 min | Keep the pipeline moving |

## The exam day

Exam in the morning (closed book — the evidence is in your head now) → mark it against the answer key → misses go to the review queue → applications → 15 min interview simulator on the week's track.

**Five rules:**

1. **The lab never stalls for theory.** If a proof needs a chapter, read that chapter that day — the calendar is a default, not a cage.
2. **No exam before its practice day.** Two evidence files must pass `evidence.py check` first; the hub shows the count on the exam page.
3. **Applications start in week 1.** Swiss hiring takes 3–6 weeks per process; waiting until February costs you two months.
4. **Everything is said out loud in English.** The interview simulator's timer exists for this.
5. **A booked interview overrides the calendar.** Switch to interview mode for that company (`career/04_ready_to_interview.md` §4), then resume where you left off.

---

## The calendar

### B-Week 1 — Launch: positioning, CV, domain core, money

| Day | Topic | Material |
|---|---|---|
| 1 | Career strategy: positioning statement, target list of 30 companies (A–D tiers) | `career/01_switzerland_market_strategy.md` |
| 2 | CV + LinkedIn rewrite; PDF text-layer test; request reference letters | `career/03_cv_and_applications.md` |
| 3 | Ownership audit: fill the numbers sheet; first CV walk | `career/02_knowledge_ownership.md` |
| 4 | Read the practice system; data representation · drills D0.3, D0.4; lab M1: repo, uv, ruff, CI skeleton, compose with Postgres, harness copied in | `practice/00_PRACTICE_SYSTEM.md` `foundations/02_data_representation.md` |
| 5 | Card payments end to end · drill D10.1; distributed basics (sections 1 and 5 in full, the rest from its *one minute* sections) · drill D0.11; lab: Payment state machine with zero-I/O tests | `domain/01_card_payments.md` `foundations/06_distributed_systems.md` |
| 6 | **Practice day** — P0.1 A Money type that can't lose a rappen · P0.2 Timeouts, retries and the unknown outcome | `practice/U00_foundations.md` |
| 7 | Swiss payments, ISO 20022, regulation · drill D10.2; both domain quizzes; port P0.1 into pypay (ADR-002); first 6 applications sent | `domain/02_swiss_payments_and_regulation.md` |

### B-Week 2 — Databases on real code (U1 → P1, P2)

| Day | Topic | Material |
|---|---|---|
| 8 | ACID and isolation — isolation simulator · drills D1.1, D1.2; lab: API skeleton + schema | `week1_databases/01_acid_and_isolation.md` |
| 9 | CAP, replication, distributed data · drill D1.3; lab: Ledger aggregate + balanced-entry invariant | `week1_databases/02_cap_and_distributed.md` |
| 10 | Indexes · drill D1.4 (seed 5 M rows first); lab: payments repository | `week1_databases/03_indexes.md` |
| 11 | EXPLAIN ANALYZE · drill D1.5; the SQL you write live · drill D1.9; lab: idempotency table | `week1_databases/04_explain_analyze.md` `week1_databases/08_sql_you_write.md` |
| 12 | Constraints and triggers, scaling and pooling · drills D1.6, D1.7 (D1.8 optional); lab: constraint trigger in pypay | `week1_databases/05_schema_triggers_sp.md` `week1_databases/06_scaling.md` |
| 13 | **Practice day** — P1.1 Lose money four ways, keep it one way · P1.2 The concurrent duplicate | `practice/U01_databases.md` |
| 14 | **Databases exam**; recall; applications + 15 min interview simulator on Databases | `exams/EXAM_week1.md` |

### B-Week 3 — Python core and the unknown outcome (U2 → P5)

| Day | Topic | Material |
|---|---|---|
| 15 | GIL, threads, processes — chunksize simulator · drills D2.1, D2.2 (D2.3 optional); lab: port P1.1/P1.2 winners → ADR-003, ADR-004 | `week2_python/01_gil_threading_multiprocessing.md` |
| 16 | asyncio · drills D2.4, D2.5; lab: mock acquirer with ISO-8583-flavoured messages | `week2_python/02_asyncio.md` |
| 17 | Closures, decorators and exceptions · drill D2.6; iterators, generators and context managers · drill D2.10; lab: authorize flow with two transactions | `week2_python/03_decorators_exceptions.md` `week2_python/07_iterators_generators_context.md` |
| 18 | OOP/MRO — C3 simulator · drill D2.7; typing · drill D2.9; lab: the `unknown` state | `week2_python/04_oop_mro.md` `python_typing_modern_features.md` |
| 19 | Internals and memory · drill D2.8; profiling and performance · drill D2.11; lab: inbox table + P3 | `week2_python/05_internals_memory.md` `week2_python/08_profiling_performance.md` |
| 20 | **Practice day** — P2.1 Three acquirer clients · P10.1 The unknown outcome, end to end (this is proof P5) | `practice/U02_python.md` `practice/U10_payments_domain.md` |
| 21 | **Python exam**; recall; applications; read the take-home and code-review playbook — invitations can arrive any day now | `exams/EXAM_week2.md` `career/05_take_home_and_code_review.md` |

### B-Week 4 — Messaging and protocols (U4 messaging + U8 → P4)

| Day | Topic | Material |
|---|---|---|
| 22 | Pub/Sub and delivery semantics — dual-write simulator · drills D4.2, D4.3; lab: port P2.1 → ADR-010; outbox table | `week4_architecture/02_pubsub_messaging.md` |
| 23 | RabbitMQ and Celery refresh; lab: relay with SKIP LOCKED + publisher confirms | `domain/03_cv_stack_refresh.md` |
| 24 | TCP/UDP and HTTP · drills D8.2, D8.3 (D8.1 optional); lab: webhook dispatcher spec from P2.2 | `tooling/01_tcp_udp_quic.md` `tooling/02_http.md` |
| 25 | TLS and WebSockets · drills D8.4, D8.5; lab: dispatcher HMAC + full-jitter backoff | `tooling/03_tls.md` `tooling/04_websockets.md` |
| 26 | MQTT and RPC — QoS simulator · drills D8.6, D8.7; tell the Bold terminal story out loud; lab: DLQ + replay → P6 | `tooling/05_mqtt.md` `tooling/06_rpc_grpc.md` |
| 27 | **Practice day** — P4.1 Outbox vs dual write under kill -9 (proof P4) · P8.1 The terminal ↔ acquirer link | `practice/U04_architecture_delivery.md` `practice/U08_protocols.md` |
| 28 | **Protocols exam** (Sections A–D); recall; applications + interview simulator on Tooling | `exams/EXAM_tooling.md` |

### B-Week 5 — Architecture you can defend (U5 → P7)

| Day | Topic | Material |
|---|---|---|
| 29 | DDD strategic · drill D5.1; lab: port P4.1 → ADR-006/007; Hypothesis stateful tests → P7 | `week5_architecture/01_ddd_strategic.md` |
| 30 | DDD tactical — aggregates · drills D5.2, D5.3; lab: P7 shrunk example into evidence | `week5_architecture/02_ddd_tactical.md` |
| 31 | Hexagonal / clean · drills D5.4, D5.5; lab: import-linter contract in CI; **human mock #1** (technical deep-dive, 45 min — book it in week 3) | `week5_architecture/03_hexagonal_clean_onion.md` `week5_architecture/04_solid_deep.md` |
| 32 | Patterns and SOLID · drills D5.6, D4.1; lab: mock settlement report + camt.053 generator (D10.3) | `week5_architecture/05_design_patterns.md` `week4_architecture/01_patterns_solid.md` |
| 33 | Architecture practice, ADRs and testing · drills D5.7, D4.4; lab: ADR pass over everything so far | `week5_architecture/06_architecture_practices.md` `week4_architecture/03_testing.md` |
| 34 | **Practice day** — P5.1 Aggregate boundaries under load · P5.2 The hexagonal pypay core | `practice/U05_architecture_depth.md` |
| 35 | **Architecture exam**; recall; applications | `exams/EXAM_week5.md` |

### B-Week 6 — Operate it: observability, scale, performance (U9 → P8, P9)

| Day | Topic | Material |
|---|---|---|
| 36 | Observability, SLOs, error budgets — error-budget calculator · drills D9.4, D9.5; lab: port P5.1/P5.2 → ADR-001/005; OpenTelemetry + Prometheus | `tooling/10_observability.md` |
| 37 | Scalability, caching, rate limiting, resilience — token-bucket and breaker simulators · drill D9.6; lab: Grafana dashboards + burn-rate alerts | `tooling/11_scalability.md` |
| 38 | FastAPI internals and API design · drills D9.2, D9.3; Django and monolith vs microservices · drill D9.1 | `tooling/08_fastapi_api_design.md` `tooling/07_mvc_django.md` `tooling/09_monolith_microservices.md` |
| 39 | Query optimisation and partitioning; lab block extended: P1.3 Slow queries on 5 M rows → proof P8, ADR-011 | `week1_databases/04_explain_analyze.md` `practice/U01_databases.md` |
| 40 | Git, CI and the toolchain (skim — you use them daily) · drill D9.7 (D9.8 optional); AI in the backend role · drill D11.2 (D11.3 optional); lab: runbook skeleton | `tooling/14_ai_in_the_backend_role.md` `tooling/12_git_github_actions.md` `tooling/13_toolchain.md` |
| 41 | **Practice day** — P9.1 Find the knee (capacity statement) · P9.2 Game day + postmortem (proof P9) | `practice/U09_operations.md` |
| 42 | **Tooling exam** (Sections E–H + bonus Section I, AI in the backend); recall; applications | `exams/EXAM_tooling.md` |

### B-Week 7 — Security and system design (U7 → P11)

| Day | Topic | Material |
|---|---|---|
| 43 | System design method · drill D7.6; lab: ARCHITECTURE.md sections 1–4 | `week7_security_design/04_system_design_method.md` |
| 44 | Design drills — design a payment system out loud; lab: sequence diagrams | `week7_security_design/05_system_design_drills.md` |
| 45 | Web security and OWASP · drills D7.1, D7.2; lab: security section, secrets, DB roles | `week7_security_design/01_owasp_web_security.md` |
| 46 | AuthN/AuthZ · drill D7.3; secrets and crypto · drill D7.4 (D7.5 optional); lab: failure table, remaining ADRs | `week7_security_design/02_authn_authz.md` `week7_security_design/03_secrets_crypto_cloud.md` |
| 47 | Staff-level behaviours; **take-home rehearsal P11.1** — 4 hours on a real timer, replacing the drill and lab blocks (a long day) | `week7_security_design/06_staff_engineer.md` `practice/U11_interview_formats.md` |
| 48 | **Practice day** — P7.1 Attack, then secure, the merchant API · P7.2 A design doc with one assumption proven | `practice/U07_security_design.md` |
| 49 | **Security and design exam**; record the 10-minute demo; demo rehearsal ×2; **ready-bar check #1** (expect about 8 of 13) | `exams/EXAM_week7.md` `lab/02_ARCHITECTURE_AND_DEMO.md` `career/04_ready_to_interview.md` |

### B-Week 8 — Coding rounds and reconciliation (U6 → P10)

| Day | Topic | Material |
|---|---|---|
| 50 | Complexity, arrays, strings · kata drill D6.1; lab: `make prove` end to end, README, repository public (moved from day 47) | `week6_algorithms/01_complexity_arrays_strings.md` |
| 51 | Hash maps, heaps, stacks · kata drill D6.2 | `week6_algorithms/02_hashmaps_heaps_stacks.md` |
| 52 | Linked lists and trees · kata drill D6.3; **human mock #2** (system design: Drill 7, 45 min) | `week6_algorithms/03_linkedlists_trees.md` `week7_security_design/05_system_design_drills.md` |
| 53 | Graphs · kata drill D6.4; lab (optional): Terraform for ECS + RDS | `week6_algorithms/04_graphs.md` |
| 54 | Recursion, DP, greedy and idioms · kata drills D6.5, D6.6; lab (optional): OIDC deploy from GitHub Actions | `week6_algorithms/05_recursion_dp_greedy.md` `week6_algorithms/06_python_idioms_drills.md` |
| 55 | **Practice day** — P6.1 The reconciliation engine · P10.2 The daily reconciliation job, operated (together: proof P10) | `practice/U06_algorithms.md` `practice/U10_payments_domain.md` |
| 56 | **Algorithms exam**; recall; applications | `exams/EXAM_week6.md` |

### B-Week 9 — Infrastructure and delivery (U3)

| Day | Topic | Material |
|---|---|---|
| 57 | Docker · drills D3.1, D3.2; lab: port P10 into pypay | `week3_infra/01_docker.md` |
| 58 | AWS · drill D3.3 | `week3_infra/02_aws.md` |
| 59 | Infrastructure as code and Unix · drills D3.4, D3.6 | `week3_infra/03_iac.md` `week3_infra/05_unix.md` |
| 60 | CI/CD and networks · drills D3.5, D3.7 | `week3_infra/04_cicd.md` `week3_infra/06_networks.md` |
| 61 | Kubernetes for backend engineers · drill D3.8; testing strategy recap (D4.5 optional) | `week3_infra/07_kubernetes.md` `week4_architecture/03_testing.md` |
| 62 | **Practice day** — P3.1 Deploy without dropping a request · P3.2 A CI/CD pipeline with gates you'd trust | `practice/U03_infrastructure.md` |
| 63 | **Infrastructure exam**; recall; applications | `exams/EXAM_week3.md` |

### B-Week 10 — The mock circuit

| Day | Topic | Material |
|---|---|---|
| 64 | Behavioural: STAR stories — mine your evidence files (P0.2, P1.1, P9.2 make great ones); the 90-second AI answer · drill D11.4 | `week4_architecture/05_leadership_star.md` `tooling/14_ai_in_the_backend_role.md` |
| 65 | Projects synthesis — 30-second and 2-minute versions of every project | `projects/06_synthesis_story_bank.md` |
| 66 | Timed mock coding round (P6.2); a PR review against the clock · drill D11.1; interview simulator, 60 minutes, deep mode | `practice/U06_algorithms.md` `practice/U11_interview_formats.md` `career/02_knowledge_ownership.md` |
| 67 | Full mock interview with a person — **human mock #3** — recorded | `FINAL_MOCK_INTERVIEW.md` |
| 68 | Company-specific prep for your live processes | `career/01_switzerland_market_strategy.md` |
| 69 | Payments system-design mock: design TWINT-style P2P payments out loud | `domain/01_card_payments.md` |
| 70 | **Recall day**: everything in the review queue; final R1 recordings; **ready-bar check #2** (all 13) | `career/04_ready_to_interview.md` `career/03_cv_and_applications.md` |

### B-Week 11 — Buffer, interviews, move

| Day | Topic | Material |
|---|---|---|
| 71 | Catch-up: any unfinished practice project, proof or ready-bar item — or P11.2 if a real take-home is pending | `practice/00_PRACTICE_SYSTEM.md` `lab/01_PROOFS.md` |
| 72 | Interview simulator + review queue | `career/02_knowledge_ownership.md` |
| 73 | Re-take the weakest exam | `exams/EXAM_week1.md` |
| 74 | Update CV header to "Bern"; refresh LinkedIn | `career/03_cv_and_applications.md` |
| 75 | Light day: review queue only | `domain/02_swiss_payments_and_regulation.md` |
| 76 | Light day: demo rehearsal once | `lab/02_ARCHITECTURE_AND_DEMO.md` |
| 77 | Move | `career/01_switzerland_market_strategy.md` |

---

## What's scheduled — and what's extra

**Scheduled before February:** 21 projects — 18 on the nine practice days, plus P1.3 (day 39's lab block), P11.1 (the day-47 take-home) and P6.2 (the mock circuit) — and 77 of the 88 drills (seven of them marked optional).

**Extra — pick them up when you're ahead, or after you land:** P0.3 HTTP from sockets, P1.4 Replica reads, P2.2 Webhook dispatcher (its spec drives the day 24–26 lab blocks), P2.3 Leak hunt, P3.3 IaC state, P4.2 Poison messages, P4.3 Test strategy under fire, P5.3 Refactor under test, P8.2 Real-time status, P8.3 MQTT fleet, P9.3 Rate limits under failure, P11.2 Take-home rehearsal B (do it when a real take-home is pending), P11.3 Dispute triage with evals — and drills D0.1, D0.2, D0.5–D0.10, D4.6, D4.7 (do D4.7's estimates before any practice day — it takes five minutes) and D11.5 (pgvector).

---

## Weekly checkpoints

Every Sunday, five minutes, honestly:

- [ ] Practice day done: both evidence files pass `evidence.py check`?
- [ ] The practice-day winners ported into pypay with an ADR within 48 hours?
- [ ] Exam ≥ 80% (≥ 85% for architecture)? If not, misses are in the review queue — clear them before the next exam.
- [ ] 6–10 applications sent; tracker updated; response rate by tier?
- [ ] Review queue under 30 items?
- [ ] One new story added to `MY_STORIES.md` — this week's practice day is the obvious source?
- [ ] Ready bar on track against the table in `career/04_ready_to_interview.md` §2?

**If you fall behind:** cut theory days first (they're refresh), then optional drills. Never cut the practice day, the lab or applications — the practice day is where the exam answers come from.

---

## Self-check

1. What happens on days 1–5, day 6 and day 7 of every week?
2. Which rule stops you from taking an exam, and how does the hub show it?
3. Why do applications start in week 1 and not in February?
4. Which practice day produces proof P5, which P4, which P9, which P10?
5. What do you cut first if you fall behind — and what never?
6. What is the ready-to-interview bar, on which two days do you check it, and what changes when a real interview is booked?
