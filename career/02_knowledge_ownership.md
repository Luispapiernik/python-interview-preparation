# Owning Your CV: Every Claim, Three Follow-Ups Deep

> **The rule:** every line on your CV is a question you invited. An interviewer picks a line, asks "tell me about that," and then asks *why* three times. Ownership means you survive all three without hedging. This chapter walks your CV line by line: what each claim invites, where the hub already covers it, what was missing (now written), and a short drill to make it fluent.
>
> **How to use it:** one CV line per day as the warm-up of every study session — 20 minutes, out loud, recorded. In ten weeks you'll have walked the whole CV twice.

---

## 1. The ownership protocol

For any claim, you should be able to give these four answers without notes:

| Layer | Question | Example (idempotency at Headcount365) |
|---|---|---|
| **What** | What did you build? | Middleware syncing HR and finance data across vendor APIs |
| **Why** | Why was it needed — what goes wrong without it? | Vendor APIs retried and timed out; without idempotency, retries created duplicate employees and double payroll entries |
| **How** | How exactly did it work? | Idempotency key per operation, unique constraint, upsert, unique-violation treated as success |
| **Trade-off** | What did it cost, what would you change? | Key storage and expiry policy; I'd add a reconciliation report earlier |

**Then three follow-ups deep.** The typical chain: *how* → *what happens when it fails* → *how did you know it worked*. If you can't answer the third, the claim is fragile — fix it before an interviewer finds it.

### The numbers sheet — do this on day 1

Your CV says "High-Scale Systems" and "high-throughput", but gives no numbers. **Interviewers will ask "how high?"** Write this sheet once, privately, from memory and from what you're allowed to share:

| Role | Requests/day or TPS | Data volume | Team size | Latency target | Incidents you handled | Your biggest measurable win |
|---|---|---|---|---|---|---|
| Bold.co | | | | | | |
| Headcount365 | | | | | | |
| Team International | | | | | | |
| Guane | | | | | | |

If something is confidential, use ranges or relative numbers ("reduced reconciliation failures by roughly two-thirds", "tens of thousands of transactions per day"). **A range is fine; no number at all is not.**

---

## 2. Bold.co — Senior Python Backend Engineer (03.2026 – present)

This is the role every interviewer will start with. It's also where your evidence is strongest.

### Claim: "Architected end-to-end AWS payment processing workflows (Lambda, IoT Core, routing rules) for new POS terminal models"

**They will ask:**

1. Why MQTT/IoT Core rather than HTTP for terminals?
2. What QoS do you use, and what happens to a transaction if the terminal loses power mid-flight?
3. How do you avoid double-processing a retried message?
4. How do Lambda cold starts and concurrency affect a payment path?

**Covered in:** `tooling/05_mqtt.md` (the full rehearsed terminal story), `week3_infra/02_aws.md` (Lambda), `tooling/08_fastapi_api_design.md` (idempotency).
**Was missing:** the *card payment* side — what an authorization actually is, what the terminal sends, EMV, ISO 8583. **Now written:** `domain/01_card_payments.md`.

> 🔁 **Drill:** Explain the full path of one tap — card → terminal → MQTT → IoT rule → Lambda → acquirer → response → terminal — in 90 seconds. Then answer "what if the response never reaches the terminal?" (answer: reversal / timeout handling — see the domain chapter).

### Claim: "handling complex transactional states including authorizations, voids, and reversions"

**They will ask:**

1. What's the difference between a void, a reversal and a refund?
2. How do you model those states — and what prevents illegal transitions?
3. What happens when a reversal itself fails?

**Covered in:** `week5_architecture/02_ddd_tactical.md` (state machine aggregate), refactoring project source.
**Was missing:** the payments-domain definitions and why each exists — **now in** `domain/01_card_payments.md` §4.

> 🔁 **Drill:** Draw the state machine from memory: authorized → captured → settled, with void, reversal, refund, chargeback. Name the trigger and the actor for each edge.

### Claim: "Engineered reliable webhook notification mechanisms for real-time payment events"

**They will ask:** at-least-once vs exactly-once; HMAC signing; retry schedule; what a merchant sees on duplicates; dead-letter handling; how you'd replay after an outage.
**Covered in:** `week4_architecture/02_pubsub_messaging.md`, `week7_security_design/03_secrets_crypto_cloud.md` (HMAC), workshop pypay. **The lab** (`lab/`) makes it demonstrable.

### Claim: "Led technical debt refactoring initiatives to enforce DDD and Hexagonal Architecture"

**They will ask:** what did the code look like before? What was the first boundary you drew? How did you get buy-in? How did you avoid a big-bang rewrite? How do you know it worked?
**Covered in:** all of Week 5, the refactoring project.

> 🔁 **Drill:** The 3-minute version: problem → first port extracted → how tests changed → how you'd measure success. Have one concrete before/after (e.g. "domain tests went from needing moto to running with no AWS at all").

### Claim: "Spearheaded cross-functional technical investigations (Spikes)"

**They will ask:** a specific spike, its question, its timebox, its outcome, and a decision it changed. This is a **behavioural** claim — prepare it in STAR form in `MY_STORIES.md`.

### Claim: "Site Reliability (On-Call) … triaged, debugged, routed complex production incidents, deploying critical hotfixes"

**They will ask:** your worst incident; how you found the cause; how you deployed safely under pressure; what changed afterwards.
**Covered in:** `tooling/10_observability.md`, `week3_infra/04_cicd.md`.

> 🔁 **Drill:** One incident, STAR, with a timeline and one systemic fix. **This is the most-asked behavioural question for senior backend roles in Switzerland.**

---

## 3. Headcount365 — Senior Backend Engineer (05.2024 – 01.2026)

### Claim: "vendor-agnostic middleware handling critical HR and Finance data … idempotency and data consistency across disparate external APIs"

**They will ask:** how you normalised different vendor models (answer: an Anticorruption Layer — `week5_architecture/01_ddd_strategic.md`); where the idempotency key comes from when vendors don't provide one; what consistency you guaranteed.
**Ownership gap to close:** be able to name **one specific vendor quirk** you translated (a status code meaning two things, a pagination bug, a timezone mistake). Specific beats general every time.

### Claim: "error reconciliation workflows … reduced synchronization failures"

**They will ask:** what the reconciliation compared, how often it ran, what it did with mismatches, and **by how much failures dropped**. Put a number on the numbers sheet.

### Claim: "high-concurrency requests and complex data mapping"

**They will ask:** what concurrency model (threads, asyncio, workers?), what broke under load, how you found it.
**Covered in:** Week 2 (GIL, asyncio), `tooling/11_scalability.md`.

---

## 4. Team International — Python Software Engineer (09.2022 – 04.2024)

| Claim | Likely question | Covered in |
|---|---|---|
| "Refactored legacy codebases using advanced Python profiling, reducing algorithmic time complexity" | Which profiler? What was hot? What was the complexity before and after? | `tooling/13_toolchain.md` (py-spy, cProfile), `week6_algorithms/01_complexity_arrays_strings.md` |
| "CLI automation tools to streamline the CI/CD lifecycle" | What did the CLI do? Why a CLI rather than pipeline config? | `week3_infra/04_cicd.md`, `tooling/12_git_github_actions.md` |
| "Implemented hexagonal architecture" | Same as Bold — make sure the two stories don't contradict each other | Week 5 |
| "Mentored junior developers in the Python Studio" | A specific person, problem, and what changed | `week4_architecture/05_leadership_star.md` |

> ⚠️ **Profiling claim:** have one exact story — "the hot path was X, `py-spy` showed Y, it was O(n²) because of Z, I changed it to a dict lookup, runtime went from A to B." If you don't remember the numbers, reconstruct the shape honestly ("from minutes to seconds").

---

## 5. Guane Enterprises — Backend Developer (02.2021 – 03.2022)

This role lists three technologies the hub barely covered. **All three now have a chapter:** `domain/03_cv_stack_refresh.md`.

| Claim | They will ask | Refresh section |
|---|---|---|
| "high-throughput microservices using FastAPI and asynchronous task queues (Celery/RabbitMQ)" | How Celery delivers tasks; `acks_late`; what happens when a worker dies mid-task; prefetch; retries; exchanges vs queues | `domain/03_cv_stack_refresh.md` §1–2 |
| "Orchestrated Cloud Functions (GCP) for event-driven data processing" | Triggers, cold starts, retries, idempotency, compared with Lambda | §4 |
| "Administered Dataproc clusters and optimized PySpark workflows" | Lazy evaluation, narrow vs wide transformations, shuffles, skew, broadcast joins, what you optimised | §3 |

> ⚠️ **This is the oldest role, so it's the one you remember least — and interviewers know that.** If you can't recall a specific PySpark optimisation you made, say what the job was and what you'd check today ("the usual wins are avoiding a shuffle with a broadcast join and fixing skew; I don't remember which applied, but here's how I'd find out with the Spark UI"). That answer is honest and still shows ownership.

---

## 6. Engineering projects

| Project | Ownership file |
|---|---|
| Turing Machine Language, C++ interpreter | `projects/04_algebraic_and_systems.md` |
| PyComicsTranslator (OCR, TensorFlow) | `projects/03_comics_translator.md` |
| Fractals Generator (multiprocessing, GIL) | `projects/01_fractales.md` — **the chunksize story is your best GIL evidence** |

The CV says the fractal project "proves mastery of Python's multiprocessing and GIL limitations." "Proves mastery" invites a hard follow-up. The answer you have — measured chunksize impact, load imbalance, why NumPy would beat it — is strong enough to back it. Rehearse it.

---

## 7. The skills line — each word is a question

| Skill as written | What it invites | Readiness check |
|---|---|---|
| **Python (Expert)** | GIL internals, memory model, descriptors, metaclasses, asyncio internals, typing | Week 2 + deep dives. **"Expert" raises the bar** — consider "Python (advanced)" unless you're ready for internals questions at any depth |
| **C/C++** | Memory ownership, RAII, pointers, undefined behaviour | `projects/04_algebraic_and_systems.md` — keep the claim modest |
| **Clean Architecture, Design Patterns** | Dependency rule, ports, patterns in Python | Week 5 |
| **SQL (Postgres)** | Isolation, indexes, EXPLAIN, locking | Week 1 — your former P0 gap; keep drilling |
| **NoSQL** | Which store, why, access patterns, DynamoDB keys | `week1_databases/07_nosql_and_orm.md` |
| **REST APIs** | Idempotency, caching, pagination, versioning, errors | `tooling/02_http.md`, `tooling/08_fastapi_api_design.md` |
| **AWS, Serverless** | Lambda, IAM, Step Functions, SQS/SNS, IoT Core | `week3_infra/02_aws.md`, `tooling/05_mqtt.md` |
| **GCP (Cloud Functions)** | Triggers, Pub/Sub, comparison with Lambda | **new:** `domain/03_cv_stack_refresh.md` §4 |
| **Docker, CI/CD** | Layers, multi-stage builds, pipelines, OIDC | Week 3, `tooling/12_git_github_actions.md` |
| **Redis** | Data types, persistence, eviction, cache patterns, distributed locks | `tooling/11_scalability.md` + **new** §5 of `domain/03_cv_stack_refresh.md` |
| **RabbitMQ** | Exchanges, bindings, acks, prefetch, DLX | **new:** `domain/03_cv_stack_refresh.md` §1 |
| **English (C2)** | Your interviews *are* the test | See below |
| **First-principles thinking, Critical risk analysis** | "Give me an example" | One STAR story each — otherwise remove them |

### The English line

Your EPAM interviewer graded your English B2; your CV says C2. In a Swiss English-first company, a mismatch between the CV and the interview is the kind of thing that reads as overclaiming. Two clean options: get a recognised certificate that backs the level you claim, or write **C1**, which is a strong, credible level for an engineering role. Either is fine; the mismatch isn't.

---

## 8. Education — your physics degree is an asset, so own it

| Line | Use it for |
|---|---|
| B.S. Physics (Computational Focus) | "Why should a payments team hire a physicist?" → correctness, modelling, numerical precision ("why money is never a float" — `foundations/02_data_representation.md`) |
| Cryptography & Number Theory | Hashing, HMAC, RSA/ECDH basics, why TLS uses asymmetric crypto only for key exchange (`tooling/03_tls.md`) |
| High-Performance Computing (CUDA C) | Parallelism, data locality, why GPUs suit Mandelbrot-type workloads |
| Simulation Frameworks | Your PyCellsLib framework design |

> ⚠️ The degree runs 04.2015 – 06.2022 and overlaps your work from 2021. Someone may ask. The honest answer — "I finished the degree while already working as a backend developer" — is a strength, not a weakness.

---

## 9. Daily CV-walk drill (20 minutes)

1. Pick the next CV line (cycle through sections 2–8).
2. Say the **what / why / how / trade-off** in under two minutes, recorded.
3. Play it back. Mark where you hesitated.
4. Ask yourself the three follow-ups for that line; answer each in under 45 seconds.
5. Anything you couldn't answer goes into the hub's notes on that file — it'll show up on your Progress page.

After ten weeks of this, nobody can ask you about your CV in a way you haven't already rehearsed.

---

## Self-check

1. What are the four layers of the ownership protocol?
2. What goes on the numbers sheet, and why is "no number" worse than a range?
3. Explain the full path of one POS tap from card to response in 90 seconds.
4. Void vs reversal vs refund — what's the difference and who triggers each?
5. Which three Guane technologies needed new material, and where is it?
6. Why does "Python (Expert)" raise the bar, and what would you write instead if you weren't ready?
7. What's the issue with "English (C2)" and what are the two clean fixes?
8. How do you turn the physics degree into an advantage for a payments role?
