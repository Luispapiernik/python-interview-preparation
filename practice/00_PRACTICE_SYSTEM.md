# The Practice System — Build It, Break It, Decide, Keep the Evidence

> **Why this exists.** Reading gives you recognition: you nod along. Interviews test recall and judgement: you have to produce the answer and defend a choice. The only reliable bridge is doing the thing — and the fastest way to understand why a rule exists is to break it on purpose and watch what happens. Every unit of this hub now ends with practice *before* its exam, so that when you answer a question you're describing something you built and measured, not something you read.
>
> **The shape you chose:** a short hands-on **drill** on most study days, a **practice day** at the end of each week before the exam, projects as **standalone experiments** whose winning decision then goes into pypay, and for each one a **spec plus a measurement harness** — you write all the solution code.

---

## 1. The loop for every unit

```text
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

Some words used everywhere in the practice files:

- **pypay** is the payment service you build in `lab/00_THE_LAB.md`. The practice projects are separate small experiments. Only the winning decision moves into pypay.
- An **ADR** (architecture decision record) is a one-page file that states a decision, the options you rejected and the consequences you accept. "Feeds pypay: ADR-003" means that your measurements belong in that page.
- The **harness** is a folder of small scripts that apply load, inject faults and measure. You write the code under test; the harness attacks it.
- A **proof** (P1, P2 … in `lab/01_PROOFS.md`) is an automated test in pypay that injects a failure and checks that a rule still holds. Don't confuse proof P1 with practice project P1.1: project ids always contain a dot.

---

## 2. The failure-first protocol (every project, every time)

1. **Predict.** Before writing code, write your hypothesis *with a number*: "the read-modify-write version will lose about a third of the debits at 50 concurrent clients." Being wrong is fine — being vague is not.
2. **Build the wrong way on purpose.** The naive version most people ship. Make it work in the happy path.
3. **Break it with the harness.** Concurrency, crashes, latency, lost packets, big data. Measure what happens.
4. **Decide.** Write down the options, the one you choose, and what it costs. This happens *before* you fix it — that's the decision you'll defend in an interview.
5. **Fix and re-measure.** Same harness, same load. The before/after numbers are your evidence.
6. **Explain.** Record a 60-second answer in English: the question, what broke, what you chose, the number that proves it.

> 💡 Step 4 is the one people skip. Fixing is easy once you know the answer; *choosing under uncertainty* is the senior skill. Every project lists **"Decisions you make live"** — answer them in your evidence file before you implement.

### 2.1 The protocol once, on a small example

The question of drill D0.11 is: "If a request times out, did the charge happen?" This is what each step looks like in practice.

1. **Predict.** You write: "With 20% of the responses lost, 1,000 requests give 200 client errors, and the server performs 800 charges." There is a number, so it can be wrong.
2. **Build the wrong way.** A client that treats every error as "not charged" and sends the request once more.
3. **Break it.** `flaky_server.py --drop-response-rate 0.2` performs the charge and then closes the connection without an answer. `hammer.py` sends 1,000 requests.
4. **Measure and compare.** One run gave 213 client errors and **1,000** charges. The prediction said 800. The difference is the lesson: every "failed" request had been charged.
5. **Decide.** Options: retry blindly, never retry, or retry with an idempotency key (a unique id for the logical payment, which lets the server recognise a repetition). You choose the key and note its price: the server must store keys.
6. **Fix and re-measure.** The same 20% loss, now with keys: 1,000 charges for 1,000 payments, although the client sent about 1,200 requests.
7. **Explain.** "A timeout is an unknown outcome, not a failure. In my test all 213 failed requests had been charged."

A wrong prediction is the most valuable result of a drill. Write down what you believed, what happened, and which assumption was false. That sentence is easy to remember, and interviewers like to hear it.

### 2.2 How to write a prediction when you have no idea

Do a small calculation from things you know, and write the calculation down. Three patterns cover most drills:

- **Time per operation × count.** One worker that needs 20 ms per request can do at most 1 / 0.020 = 50 requests per second.
- **Probability × count.** If 20% of the attempts fail and you retry once, you send about 1,000 + 200 = 1,200 requests.
- **Round trips × latency.** If one round trip takes 50 ms and a new TLS connection needs two extra round trips, expect about 100 ms more.

If the result differs from your calculation by less than a factor of two, your model of the system is good enough. If it differs by ten, there is a mechanism that you don't know yet. Find it before you go on.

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

A *kata* is a short exercise that you repeat until it is easy; the word comes from martial arts. A *brute-force oracle* is a slow solution that is certainly correct. The tool compares your fast solution with it on random inputs. *Telemetry* means the logs, metrics and traces that your program emits.

### 3.1 How each drill and project is written

| Part | What to do with it |
|---|---|
| **After · Time · Type · Tools · Question** | When to do it, how long, and what it answers |
| **Background** | The few ideas you need, with the chapter section to re-read if they aren't clear |
| **Predict** | Write your number now, in the evidence file |
| **Do** | Numbered steps with complete commands |
| **Record** | The values to write down, with an empty table |
| **Expected results and why** (collapsed) | Open it **after** you have your own numbers |
| **Hints** (collapsed) | Open one level at a time, and only when you are stuck |
| **If it doesn't work** | The usual technical problems |
| **Conclude / Say it** | The result as a sentence for the interview |

Projects also have **Decisions you make live** and a **Done when** list.

### 3.2 When you are stuck

You write the solution code yourself. The files give you interfaces, test commands and hints, not the finished program. Use this order:

1. Read the error message to the end, and say in one sentence what you expected instead.
2. Make the experiment smaller: one client instead of 50, ten rows instead of a million.
3. After **15 minutes** without progress, open hint 1. After ten more, hint 2, and so on.
4. When the time box ends, write what you know and what you don't know, and stop. "The retry version still loses updates; I suspect the read is outside the transaction" is a useful result.

---

## 4. Where the code lives

```text
practice-lab/                      ← one git repo, separate from pypay
├── harness/                       ← copy of practice/harness from this hub
├── u01-p1-lose-money/
│   ├── EVIDENCE.md                ← python harness/evidence.py new u01-p1-lose-money --unit U1 --project P1.1
│   ├── wrong.py                   ← commit "wrong way" first
│   ├── fixed.py                   ← then "fix: …"
│   └── results/                   ← CSVs, EXPLAIN JSON, screenshots
└── …
```

### 4.1 Set it up once (15 minutes)

You need Python 3.12 or newer, `git`, `curl` and `uv` (a tool that creates virtual environments and installs packages). Docker is needed from unit U1 on. 

**In zsh, the default shell of macOS, do this first.** Many command blocks here contain comments after `#`. When you paste them, zsh takes the comment for more arguments and the command fails. This line switches comments on, now and in every new terminal:

```bash
echo 'setopt interactivecomments' >> ~/.zshrc && setopt interactivecomments
```

Then replace the first path below with the place where this repository is on your computer:

```bash
HUB="$HOME/path/to/this-repository"

mkdir practice-lab && cd practice-lab
git init
cp -R "$HUB/practice/harness" harness
printf '.venv/\n__pycache__/\ndata/\nseed.sql\n*.pem\n' > .gitignore

uv init --bare                                      # creates pyproject.toml and nothing else
uv add "psycopg[binary]" psycopg-pool sqlalchemy    # PostgreSQL driver, connection pool, ORM (unit U1)
uv add fastapi uvicorn httpx                        # small HTTP services and clients
uv add --dev pytest hypothesis                      # tests and property-based tests
source .venv/bin/activate                           # from now on `python` is the one with these packages

git add -A && git commit -m "Set up the practice lab"
```

- `HUB` exists only in this terminal. When a later project uses `$HUB`, set it again.
- `.gitignore` lists files that git must not store: the virtual environment, generated data (hundreds of MB) and private keys.
- `source .venv/bin/activate` is needed **in every new terminal**. Without it, `python` may not exist on macOS, or it may be another Python without the packages.
- All commands in the practice files start with `python harness/…`, so run them from the folder `practice-lab`.

Test the setup:

```bash
python harness/kata.py list
python harness/evidence.py status .
```

The first command prints eight katas, the second one `no EVIDENCE.md files found`.

### 4.2 Terminals and background processes

Most experiments need two or three programs at the same time: a server, perhaps a proxy, and the load generator. Use one terminal per program. Then you see the output of each, and `Ctrl-C` stops it.

Some commands end with `&`. This starts the program in the background of the same terminal. `jobs` lists the background programs of this terminal, `kill %1` stops number 1, and `kill %1 %2` stops two. `pkill -f flaky_server.py` stops every program whose command line contains that text, in all terminals.

**Stop the servers of a drill before you begin the next one**, because many drills use the same ports. If you forget one, the next start fails with `Address already in use`. Find the old process with `lsof -i :8099` (it lists the process that uses port 8099) and stop it with `kill` and the number in the `PID` column.

### 4.3 Commit the wrong version first

**Commit the wrong version before fixing it.** `git diff wrong..fixed` is part of your evidence, and in an interview "here's the commit where it was broken, here's the fix and the numbers" is very hard to argue with.

`wrong` and `fixed` are git tags, names that you give to commits:

```bash
git add u01-p1-lose-money && git commit -m "P1.1 wrong way: read-modify-write"
git tag p1.1-wrong
# … write the decision, then the fix …
git add u01-p1-lose-money && git commit -m "P1.1 fix: guarded atomic update"
git tag p1.1-fixed
git diff p1.1-wrong..p1.1-fixed          # what the fix changed
```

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

### 5.1 The five commands

```bash
python harness/evidence.py new u00-d0-11 --drill --unit U0 --project D0.11 --title "It failed doesn't mean it didn't happen"
python harness/evidence.py add u00-d0-11 Hypothesis "200 of 1000 requests fail, and the server performs 800 charges"
python harness/evidence.py run u00-d0-11 --label "no retry" -- python harness/hammer.py http://127.0.0.1:8099/charge -X POST -d '{}' -c 10 -n 1000
python harness/evidence.py check u00-d0-11
python harness/evidence.py status .
```

- `new` creates the folder with `EVIDENCE.md` and an empty `results/`. With `--drill` the file has only four sections: Question, Hypothesis, Observation, Takeaway. Without it you get the eight project sections shown above.
- `add` appends a line with date and time to one section. You can also edit the file by hand. The timestamp proves that the hypothesis is older than the measurement.
- `run` executes everything after the `--`, saves the full output in `results/`, and copies the last 15 lines into Measurements (Observation for a drill). The command itself is saved too, so you always know how a number was produced.
- `check` lists what is missing, and ends with an error code while something is.
- `status` shows all evidence files below a folder.

A fresh drill file fails the check like this:

```text
✗ u00-d0-11/EVIDENCE.md
   - 'Question' is empty
   - 'Hypothesis' is empty
   - 'Observation' is empty
   - 'Takeaway' is empty
```

For a project, `check` also requires a digit in Hypothesis and in Measurements, at least 80 characters in Decisions, and an Interview answer of 60 to 220 words. It can't judge whether the content is good. That is your job, with this list:

- Could another engineer repeat the measurement from what is written?
- Does Decisions name at least one option that you **rejected**, and why?
- Does the interview answer contain a number and a trade-off?

### 5.2 A finished drill, as a model

```markdown
# U0 · D0.11 — It failed doesn't mean it didn't happen

## Question
If a request times out, did the charge happen?

## Hypothesis
20% of the answers are lost, so 200 client errors. I expect 800 charges on the server.

## Observation
1,000 requests, 213 `disconnected`, but 1,000 effects. With one blind retry: 1,199 effects for 1,000 payments.

## Takeaway
I was wrong about the 800: a lost answer is not a lost request. All 213 failures had been charged.
A retry is only safe when the server can recognise it, so I send an idempotency key.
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

The README, `practice/harness/README.md`, explains every flag and how to read each output. Two reminders for all measurements:

- **p50 and p99** are percentiles. p50 is the median: half of the requests were faster. p99 is the value that 99% of the requests stay below, so it describes the slowest 1%. An average hides exactly these slow requests.
- **Throughput** is the number of finished requests per second. Compare it only between runs with the same number of clients (`-c`).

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

### 8.1 Why these rules, and how to keep a comparison honest

Rule 1 protects you from *hindsight bias*: after you see a result, it feels as if you had always known it. A dated prediction shows what you really believed.

Rule 4 is broken by accident more often than on purpose. Before you compare two numbers, check these points:

- **Change one thing at a time.** If you add an index and also restart the database, you don't know which of the two helped.
- **Reset the state.** Counters, table contents and caches from the previous run influence the next one. `flaky_server.py` has `POST /reset`; a table needs `TRUNCATE` or a new seed.
- **Repeat three times.** Report the middle value. If the three runs differ by more than the effect you want to show, the effect isn't proven.
- **Look for the real bottleneck.** The load generator, your service and the database share one laptop. If the generator uses all the CPU, you are measuring the generator.
- **Laptop numbers are relative.** "Four times faster on the same machine" is a result. "2,300 requests per second" is not a promise about production. Say so in an interview; it makes the number more believable.

### 8.2 If you have less time

Do the drill the same day, even in 20 minutes: prediction, one run, one sentence. If a practice day gets short, finish one project with its evidence file instead of starting three. Each unit file names the projects to prefer in its **Practice day** row.
