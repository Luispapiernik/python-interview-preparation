# The Practice System — Build It, Break It, Decide, Keep the Evidence

> **Why this exists.** Reading gives you recognition: you nod along. Interviews test recall and judgement: you have to produce the answer and defend a choice. The only reliable bridge is doing the thing — and the fastest way to understand why a rule exists is to break it on purpose and watch what happens. Every unit of this hub now ends with practice *before* its exam, so that when you answer a question you're describing something you built and measured, not something you read.
>
> **The shape you chose:** a short hands-on **drill** on most study days, a **practice day** at the end of each week before the exam, projects as **standalone experiments** whose winning decision then goes into pypay, and for each one a **spec plus a measurement harness** — you write all the solution code.

---

## 1. The loop for every unit

```
  READ the chapter ──▶ DRILL (30–60 min, same day) ──▶ … ──▶ PRACTICE DAY (2 projects, ~6 h)
                                                                   │
        pypay ADR + code  ◀── FEED THE LAB ◀── EXAM (with evidence) ◀┘
```

| Step | What it gives you |
|---|---|
| **Read** | The vocabulary and the model |
| **Drill** | The concept in your hands within hours of reading it — one experiment, one observation |
| **Practice day** | Several ideas combined, real decisions, failure cases, numbers |
| **Exam** | Recall under pressure — now answered from evidence |
| **Feed the lab** | The decision you proved goes into pypay as code plus an ADR with your numbers |

**The rule that makes it work: no exam until the unit's practice-day projects pass `evidence.py check`.** The hub shows the count on every exam page.

---

## 2. The failure-first protocol (every project, every time)

1. **Predict.** Before writing code, write your hypothesis *with a number*: "the read-modify-write version will lose about a third of the debits at 50 concurrent clients." Being wrong is fine — being vague is not.
2. **Build the wrong way on purpose.** The naive version most people ship. Make it work in the happy path.
3. **Break it with the harness.** Concurrency, crashes, latency, lost packets, big data. Measure what happens.
4. **Decide.** Write down the options, the one you choose, and what it costs. This happens *before* you fix it — that's the decision you'll defend in an interview.
5. **Fix and re-measure.** Same harness, same load. The before/after numbers are your evidence.
6. **Explain.** Record a 60-second answer in English: the question, what broke, what you chose, the number that proves it.

> 💡 Step 4 is the one people skip. Fixing is easy once you know the answer; *choosing under uncertainty* is the senior skill. Every project lists **"Decisions you make live"** — answer them in your evidence file before you implement.

---

## 3. Two kinds of practice

| | **Drill** (`D1.3`) | **Practice-day project** (`P1.2`) |
|---|---|---|
| When | Same day as the chapter | Day before the unit's exam |
| Time | 30–60 min, hard stop | 90–150 min each, 2–3 per day |
| Scope | One concept, one observation | Several concepts, real decisions, several failure cases |
| Output | 3–5 lines in the evidence file + one number | A full `EVIDENCE.md`, committed code, numbers |
| Types | failure-first, measurement | failure-first, strategy comparison, build, game day, kata |

**Project types:**

- **Failure-first** — build the broken version, watch it fail, fix it.
- **Strategy comparison** — three or four ways to solve the same problem, measured side by side on the same harness. The table *is* the interview answer.
- **Build** — construct something working end to end; the decisions are the point.
- **Game day** — the harness injects hidden faults; you detect and diagnose them with only your own telemetry.
- **Kata** — timed problem against a brute-force oracle, said out loud.

---

## 4. Where the code lives

```
practice-lab/                      ← one git repo, separate from pypay
├── harness/                       ← copy of practice/harness from this hub
├── u01-p1-lose-money/
│   ├── EVIDENCE.md                ← python harness/evidence.py new u01-p1-lose-money --unit U1 --project P1.1
│   ├── wrong.py                   ← commit "wrong way" first
│   ├── fixed.py                   ← then "fix: …"
│   └── results/                   ← CSVs, EXPLAIN JSON, screenshots
└── …
```

**Commit the wrong version before fixing it.** `git diff wrong..fixed` is part of your evidence, and in an interview "here's the commit where it was broken, here's the fix and the numbers" is very hard to argue with.

---

## 5. The evidence file

`python harness/evidence.py new <dir> --unit U1 --project P1.1 --title "…"` creates this; `evidence.py add` appends timestamped entries; `evidence.py check` fails until every section has content and at least one measured number.

```markdown
# U1 · P1.1 — Lose money four ways, keep it one way

## Question
The interview question this answers.

## Hypothesis
What I expect, with a number, written BEFORE building.

## Wrong way
What I built first, how I broke it, what I observed (numbers).

## Decisions
Options considered → choice → what it costs. Written before the fix.

## Measurements
| variant | correctness | throughput | p99 | notes |

## Conclusion
What's true, under which conditions. Where I was wrong in the hypothesis.

## Interview answer
The 60-second version, in my own words.

## Feeds the lab
Which pypay ADR / code this changes.
```

---

## 6. The unit map

| Unit | File | Chapters | Drills | Practice day | Exam | Feeds pypay |
|---|---|---|---|---|---|---|
| **U0** Foundations | `practice/U00_foundations.md` | `foundations/` 1–7 | 11 | 3 | Foundations | ADR-002 · acquirer timeouts |
| **U1** Databases | `practice/U01_databases.md` | `week1_databases/` | 9 | 4 | Week 1 | ADR-003, 004, 009, 011 · P1, P2, P8 |
| **U2** Python core | `practice/U02_python.md` | `week2_python/` + deep dives | 11 | 3 | Week 2 | ADR-010 · acquirer client, dispatcher |
| **U3** Infrastructure | `practice/U03_infrastructure.md` | `week3_infra/` | 8 | 3 | Week 3 | Compose, graceful shutdown, CI, IaC |
| **U4** Architecture & delivery | `practice/U04_architecture_delivery.md` | `week4_architecture/` | 7 | 3 | Week 4 | ADR-006, 007, 008 · P4, P6 · test strategy |
| **U5** Architecture depth | `practice/U05_architecture_depth.md` | `week5_architecture/` | 7 | 3 | Week 5 | ADR-001, 005 · package layout |
| **U6** Algorithms | `practice/U06_algorithms.md` | `week6_algorithms/` | 6 | 2 | Week 6 | P10 matcher |
| **U7** Security & design | `practice/U07_security_design.md` | `week7_security_design/` | 6 | 2 | Week 7 | Auth, tenant scoping, webhook signing |
| **U8** Protocols | `practice/U08_protocols.md` | `tooling/` 1–6 | 7 | 3 | Tooling A–D | P5 terminal story, realtime status |
| **U9** Operations & tooling | `practice/U09_operations.md` | `tooling/` 7–13 | 8 | 3 | Tooling E–H | P8, P9 · caching, rate limits |
| **U10** Payments domain | `practice/U10_payments_domain.md` | `domain/` | 3 | 2 | Chapter quizzes | P5, P10 |
| **U11** Interview formats | `practice/U11_interview_formats.md` | `career/05_take_home_and_code_review.md`, `tooling/14_ai_in_the_backend_role.md` | 5 | 3 | Ready-to-interview bar | Payouts slice · AI features section |

**88 drills and 34 projects.** The Bern Sprint (`career/00_BERN_SPRINT.md`) schedules the drills next to their chapters and a practice day before every exam; whatever doesn't fit before February stays available for the semester plan or for after you land.

---

## 7. The harness at a glance

All in `practice/harness/` (see its README). Standard library only unless noted.

| Tool | Breaks or measures |
|---|---|
| `hammer.py` | HTTP load: concurrency, idempotency keys, new-connection mode, latency percentiles, CSV |
| `flaky_server.py` | A dependency that's slow, erroring, overloaded, down for a window, or that **performs the effect and then drops the response** |
| `fault_proxy.py` | TCP proxy in front of anything (Postgres, MQTT, your services): latency, dropped connections, lost responses, resets — reconfigurable live |
| `bench.py` | Micro-benchmarks with growth tables and an estimated complexity exponent |
| `kata.py` | Algorithm practice against a brute-force oracle, with timing across input sizes |
| `datagen.py` | Seed SQL for millions of rows, money datasets with reference totals, a messy reconciliation day with an answer key, labelled dispute messages with injected attacks |
| `fake_llm.py` | An offline LLM API: rate limits with `Retry-After`, overloads, malformed JSON, truncation, cut streams, invented citations — and a model that obeys any instruction it reads |
| `evidence.py` | The evidence file: new, add, check |
| `chaos.py` | Kill/pause Docker services on a schedule, Toxiproxy toxics, hidden-fault game days |
| `isorace.py` | Scripted interleavings of PostgreSQL sessions — reproduce any anomaly (psycopg) |
| `invariants.py` | Poll SQL invariants during an experiment and timestamp every violation (psycopg) |
| `explain_diff.py` | Capture and compare `EXPLAIN (ANALYZE, BUFFERS)` runs (psycopg) |
| `docker-compose.yml` | Profiles: Postgres (+ replica, + PgBouncer, + pgvector), Redis, RabbitMQ, Mosquitto, Toxiproxy, ElasticMQ (SQS), Prometheus/Grafana/Jaeger |

---

## 8. Rules

1. **Hypothesis before code, decision before fix.** Both written, both dated.
2. **Timebox.** Drills stop at 60 minutes, projects at 150. Write what you learned and stop — an unfinished experiment with a clear observation beats an exhausted one.
3. **Always measure the wrong version.** "It's bad" isn't evidence; "it lost 31% of debits at 50 clients" is.
4. **Same harness, same load, before and after.** Otherwise the comparison means nothing.
5. **Feed the lab within 48 hours** — while the reasoning is fresh, write the ADR in pypay.
6. **Say it out loud.** The interview simulator plus your recorded 60-second answer close every project.
