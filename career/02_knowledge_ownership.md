# Owning Your CV: Every Claim, Three Follow-Ups Deep

> **The rule:** every line on your CV is a question you invited. An interviewer picks a line, asks "tell me about that", and then asks *why* three times. Ownership means you survive all three without hedging. This chapter walks through your CV line by line. For each claim you get the questions it invites, the technical core of each answer, blanks (`____`) for the facts only you know, and a short drill.
>
> **How to use it:** one CV line per day as the warm-up of every study session: 20 minutes, out loud, recorded (§9). In ten weeks you'll have walked the whole CV twice.
>
> ⚠️ **The model answers are technically correct, but they don't know what you did.** Where an answer describes a system, check each statement against the real one and change it. A smaller true claim survives three follow-ups. A larger one doesn't.

---

## 1. The ownership protocol

### 1.1 Four answers for every claim

Before the interview, be able to say these four things about any claim without notes:

| Layer | Question | Example: idempotency in the Headcount365 middleware |
|---|---|---|
| **What** | What did you build? | "A middleware that keeps HR and finance data consistent across the APIs of different vendors" |
| **Why** | What goes wrong without it? | "Calls to vendors time out. If we retry without protection, the same employee or payroll entry can be created twice" |
| **How** | How exactly did it work? | "One key per operation, stored with a unique constraint; a repeated operation finds the key and doesn't write again" |
| **Trade-off** | What did it cost, and what would you change? | "Keys have to be stored and expired. And ____" |

The example shows the *level* of detail. Its technical content is the standard way to do this. Replace every cell with what your system really did.

### 1.2 Three follow-ups deep

The typical chain is: *how did it work?* → *what happens when it fails?* → *how did you know it worked?* Here is the chain on that example, with an answer that breaks and one that holds:

| Follow-up | Breaks | Holds |
|---|---|---|
| "Where did the key come from?" | "We generated a UUID" (a new one for each retry protects nothing) | "From the business operation: vendor, employee ID, field and effective date. A retry computes the same key" |
| "And if the process dies between the vendor call and saving the key?" | "That didn't happen" | "Then we don't know the result. We save the key as `pending` before the call. On restart we ask the vendor for the record, or send again if the vendor accepts a key" |
| "How do you know that it worked?" | "There were no complaints" | "A periodic comparison counted records that exist twice or only on one side. ____ (your number, or 'I don't have the figure; this is how I'd get it')" |

If you can't answer the third question about a claim, the claim is fragile. You have three ways to repair it: find the fact, learn the missing technique, or write the claim smaller.

**How to judge an answer.** Give one point for each: it starts with the answer, not with history; it contains one concrete detail (a name, a number, a status code); it says what *you* did, not "we"; it names a cost or a limit; it's under 90 seconds. Four or five is ready. Three or fewer goes on tomorrow's list.

### 1.3 The numbers sheet — do this on day 1

Your CV says "High-Scale Systems" and "high-throughput" but gives no numbers. **Interviewers will ask "how high?"** Fill in this table once, privately, in a file outside the public repository, from memory and from what you're allowed to share:

| Role | Requests/day or TPS | Data volume | Team size | Latency target | Incidents you handled | Your biggest measurable win |
|---|---|---|---|---|---|---|
| Bold.co | | | | | | |
| Headcount365 | | | | | | |
| Team International | | | | | | |
| Guane | | | | | | |

*TPS* is transactions per second.

If you don't remember a number, estimate it from things you do know, and say that it's an estimate. With invented figures: "3,000 terminals, about 40 payments each per day, is 120,000 payments a day. Divided by 86,400 seconds that's 1.4 per second on average. If most of it falls into ten hours, and the lunch peak is three times the average of those hours, the peak is about 10 per second." That calculation takes 20 seconds to say. It also shows that you understand the difference between a daily total and a peak.

For your current employer, exact volumes are probably confidential. Use ranges or relative numbers: "tens of thousands per day", "failures fell by about half". **A range is fine; no number at all is not.** An interviewer who hears "high-throughput" without a number assumes that it was low, or that you never looked. And an honest small number is no problem: "about five requests per second; the difficulty was correctness, not load" is a strong sentence.

---

## 2. Bold.co — Senior Python Backend Engineer (03.2026 – present)

This is the role every interviewer will start with. It's also where your evidence is strongest.

### Claim: "Architected end-to-end AWS payment processing workflows (Lambda, IoT Core, routing rules) for new POS terminal models"

"Architected" is the word they will test. Be ready to say which decisions were yours, which were given, and who approved them: "My part was ____. The choice of ____ existed before me."

**They will ask:**

1. Why MQTT/IoT Core rather than HTTP for terminals?
2. What QoS do you use, and what happens to a transaction if the terminal loses power mid-flight?
3. How do you avoid double-processing a retried message?
4. How do Lambda cold starts and concurrency affect a payment path?

<details markdown="1">
<summary><strong>The technical core of each answer</strong></summary>

**1.** MQTT is a small publish/subscribe protocol over one long-lived connection. A terminal on a mobile network keeps the connection open, so it doesn't pay for a TCP and TLS handshake per payment. The backend can also push a result or a configuration to the terminal at any time. With HTTP the terminal would have to ask again and again. AWS IoT Core is a managed MQTT broker, and its *rules* route messages to Lambda or a queue by topic. The honest other side: MQTT needs session handling and gives no request/response by itself.

**2.** QoS (quality of service) is MQTT's delivery level. QoS 0 sends once and forgets. QoS 1 repeats until the other side confirms, so duplicates are possible. QoS 2 promises exactly one delivery and isn't supported by IoT Core. For payments the usual choice is QoS 1 with idempotent processing. If the terminal loses power after sending, the backend may still get an approval. If the terminal doesn't confirm within a time limit, the backend reverses the authorization, so the customer's money isn't blocked. Say what your system used: ____.

**3.** The terminal creates a message ID and saves it before the first send. Every repeat carries the same ID. The backend inserts the ID into a table with a unique constraint, in the same transaction as the state change. A second message hits the constraint, changes nothing, and gets the stored result as its answer.

**4.** A cold start is the time to create a new execution environment and import your code: from some hundred milliseconds to seconds in Python. While a customer stands at the till, that's visible. Remedies: a smaller package, fewer imports, provisioned concurrency (environments kept ready, which costs money). Concurrency has a limit per account and region. If another function uses it up, payment calls are throttled, so reserve concurrency for the payment function. And each environment holds its own database connection, so many parallel calls need a connection proxy.

</details>

**Covered in:** `tooling/05_mqtt.md` (the full rehearsed terminal story), `week3_infra/02_aws.md` §4 (Lambda), `tooling/08_fastapi_api_design.md` (idempotency), and `domain/01_card_payments.md` for the card side: what an authorization is, what the terminal sends, EMV (the chip standard) and ISO 8583 (the card message format).

> 🔁 **Drill:** Explain the full path of one tap (card → terminal → MQTT → IoT rule → Lambda → acquirer → response → terminal) in 90 seconds. Then answer "what if the response never reaches the terminal?" A model is in the self-check, answer 3.

### Claim: "handling complex transactional states including authorizations, voids, and reversions"

**They will ask:**

1. What's the difference between a void, a reversal and a refund?
2. How do you model those states, and what prevents illegal transitions?
3. What happens when a reversal itself fails?

<details markdown="1">
<summary><strong>The technical core of each answer</strong></summary>

**1.** An *authorization* asks the customer's bank to reserve the amount. No money moves yet. A **void** is a cancellation by the merchant before the transaction has been cleared: the reservation is released. A **reversal** is sent by the system because the outcome is unknown or must be undone, for example when the response never arrived. A **refund** is a new transaction in the other direction, after the money has moved. Your CV says "reversions". In English interviews say **reversal**, the industry's word.

**2.** As a state machine: a list of states and the allowed transitions, in one place in the code. `payment.void()` checks that the state is `authorized` and raises an error otherwise. In the database, the update repeats the condition: `UPDATE … SET status = 'voided' WHERE id = … AND status = 'authorized'`. If it changes zero rows, another process was faster. The check in code gives a clear error. The condition in SQL protects against two processes at the same time.

**3.** The reversal must reach the acquirer (the merchant's bank side), so it's stored first and sent afterwards, and repeated with growing pauses until it's confirmed. That works because a reversal is idempotent: it names the original transaction, and reversing twice has the same result as once. After a limit it goes to a queue that a person looks at. The daily reconciliation finds anything that was missed. An authorization that nobody reverses expires at the bank after some days, but the customer's money is blocked until then.

</details>

**Covered in:** `domain/01_card_payments.md` §4 (each operation and why it exists), `week5_architecture/02_ddd_tactical.md` (a state machine as an aggregate).

> 🔁 **Drill:** Draw the state machine from memory, with the trigger and the actor on each arrow. Then compare:

```text
created ──approve (issuer)──▶ authorized ──capture (merchant)──▶ captured ──settle (scheme)──▶ settled
   │                              │                                                               │
   └─decline (issuer)─▶ declined  ├─void (merchant)──────▶ voided                                 ├─refund (merchant)──────▶ refunded
                                  ├─reversal (system)────▶ reversed                               └─chargeback (issuer)───▶ disputed
                                  └─time runs out (issuer)▶ expired
```

The *issuer* is the customer's bank. The *scheme* is the card network, such as Visa. In real systems there is also a state for "sent, no answer yet", often called `unknown` or `pending_reversal`. Forgetting it is the most common mistake in this drawing.

### Claim: "Engineered reliable webhook notification mechanisms for real-time payment events"

A **webhook** is an HTTP request that your system sends to a customer's server when something happens. "Reliable" is the word they test, because the customer's server isn't under your control.

**They will ask:** Is it at-least-once or exactly-once? How do merchants know that a call is really from you? What's the retry schedule? What does a merchant see when a duplicate arrives? What happens when an endpoint is down for a day? How do you replay after an outage?

<details markdown="1">
<summary><strong>The technical core of each answer</strong></summary>

This is the standard design. The CV line says only "reliable webhook notification mechanisms", so keep the parts that your system really has, and mark the rest as "what I'd add": ____.

**Delivery.** At-least-once. If the merchant processed the call but the answer was lost, the sender must send it again, because it can't tell the difference. Each event has an ID that stays the same in every attempt, and the documentation tells merchants to ignore an ID they have already processed.

**No lost events.** The event is written to an outbox table in the same transaction as the payment. A separate sender reads the table. So a crash can delay an event but not lose it.

**Authenticity.** The sender signs the raw body and a timestamp with HMAC-SHA256, a hash that needs a secret shared with this merchant. The merchant computes the same hash and compares it in constant time. The timestamp allows them to reject old calls that somebody recorded and sent again.

**Retries.** On a timeout or an error status, with exponential pauses and random jitter, for example after 1 minute, 5 minutes, 30 minutes, 2 hours and so on for up to three days. Then the event goes to a dead-letter list and the merchant is informed. Yours: ____.

**Isolation.** One slow merchant mustn't delay the others: a short timeout, and a limit of parallel calls per endpoint.

**Replay.** The events are stored, so support or the merchant can send a time range again. That's safe because of the event IDs.

**Order.** Not guaranteed. A retry of "authorized" can arrive after "captured". The payload has a version or a time, or the merchant fetches the current state from the API.

</details>

**Covered in:** `week4_architecture/02_pubsub_messaging.md` §3, `week7_security_design/03_secrets_crypto_cloud.md` (HMAC), Drill 4 in `week7_security_design/05_system_design_drills.md`. The lab (`lab/00_THE_LAB.md`) makes it demonstrable.

### Claim: "Led technical debt refactoring initiatives to enforce DDD and Hexagonal Architecture"

DDD, Domain-Driven Design, models the code around the business concepts. Hexagonal architecture lets the business rules talk to interfaces ("ports") and keeps AWS, databases and frameworks behind them ("adapters").

**They will ask:** What did the code look like before? What was the first boundary you drew? How did you get buy-in? How did you avoid a big-bang rewrite? How do you know it worked?

What a good answer contains, one item per question:

1. **Before:** one concrete symptom, not "legacy". Your story bank says that domain logic was mixed with AWS SDK calls, so a test of a simple rule needed mocked AWS services.
2. **First boundary:** the place with the most changes or bugs. Name it: ____.
3. **Buy-in:** something that mattered to the others, such as time to deliver a new terminal model, not "clean code". Name the objection you heard: ____.
4. **No big bang:** tests that record today's behaviour first, then one boundary at a time, with features still shipping. Old and new code live side by side for a while.
5. **Result:** a before/after that somebody could check. "Before, the domain tests needed mocked AWS. After, they ran without it." Measured numbers if you have them: ____.

**Covered in:** all of Week 5, especially `week5_architecture/03_hexagonal_clean_onion.md`; the full story skeleton is Story 1 in `week4_architecture/05_leadership_star.md` §3.

> 🔁 **Drill:** The 3-minute version: problem → first port extracted → how tests changed → how you'd measure success. Then answer "when would you *not* do this?" (A small service with few rules: the layers cost more than they give.)

### Claim: "Spearheaded cross-functional technical investigations (Spikes)"

A **spike** is a short, time-limited investigation that answers one question before the team commits to a solution. **They will ask** for a specific one: its question, its time limit, its outcome, and the decision it changed. This is a behavioural claim, so prepare it in STAR form (situation, task, action, result) in `MY_STORIES.md`, your private file of prepared stories:

> "The question was whether ____. I had ____ days. I tested ____ and ____, because those were the two assumptions that could kill the idea. The answer was ____, so the team ____ instead of ____. I wrote it down in ____."

A good result is a decision, also a negative one. "The spike showed that it wouldn't work, and saved us ____" is a strong ending.

### Claim: "Site Reliability (On-Call) … triaged, debugged, routed complex production incidents, deploying critical hotfixes"

**They will ask:** your worst incident; how you found the cause; how you deployed safely under pressure; what changed afterwards.

Tell one incident as a timeline: *detected* (how, and after how long) → *impact* (who couldn't do what) → *mitigated* (the fastest safe way to stop the damage: a rollback, a switch) → *cause found* → *fixed* → *changed afterwards* (an alert, a test, a limit). Say the times. The order matters: a senior engineer stops the damage first and looks for the cause second.

**On safe hotfixes:** a small change, reviewed by a second person also at night, tested against the failing case, released to a small share of traffic first if possible, with the rollback prepared. If your team did less, say what you'd add.

**In payments there's always one more question:** "Were any payments left in a wrong state, and how did you find them?" Have an answer.

**Covered in:** `tooling/10_observability.md`, `week3_infra/04_cicd.md`, Story 5 in `week4_architecture/05_leadership_star.md`.

> 🔁 **Drill:** One incident, STAR, with a timeline and one systemic fix. Senior backend interviews ask for this story very often, so rehearse it more than any other.

---

## 3. Headcount365 — Senior Backend Engineer (05.2024 – 01.2026)

### Claim: "vendor-agnostic middleware handling critical HR and Finance data … idempotency and data consistency across disparate external APIs"

"Vendor-agnostic" means that the core of the system doesn't know which vendor it talks to.

**They will ask:**

1. How did you normalise different vendor models?
2. Where does the idempotency key come from when vendors don't provide one?
3. What consistency did you guarantee?

<details markdown="1">
<summary><strong>The technical core of each answer</strong></summary>

**1.** With an **Anticorruption Layer**: one adapter per vendor translates its fields, codes and formats into our own model, and only the adapter knows the vendor's words. The core works with one `Employee`. A new vendor means a new adapter and no change in the core. The hard part isn't renaming fields. It's differences in *meaning*: one vendor's "inactive" may be another's "on leave". (`week5_architecture/01_ddd_strategic.md` has the full pattern.)

**2.** Derive it from the business operation, so that a retry computes the same key: vendor, entity, the external ID, the kind of change and its effective date. If the vendor's API can't accept a key, use an operation that's safe to repeat, "set the salary to X" instead of "add X". Or look first whether the record exists, by our external reference. "Look, then create" can still race with a second process, so allow only one running operation per entity.

**3.** Not a transaction across systems, because vendor APIs don't take part in one. The honest term is **eventual consistency**: both sides agree after some time, if no new changes come. Say how long that was, and what detected the exceptions: ____.

</details>

**Ownership gap to close:** name **one specific vendor quirk** you translated: a status code with two meanings, a pagination that skipped records, a wrong time zone. Yours: ____. A specific detail shows that you were there, and no general statement does that.

### Claim: "error reconciliation workflows … reduced synchronization failures"

**Reconciliation** compares two systems that should agree and handles the differences. **They will ask** what it compared, how often it ran, what it did with mismatches, and **by how much failures dropped**.

A complete answer has four parts: "It compared ____ (records, fields) every ____. It put each difference into one of these classes: missing on their side, missing on our side, different values. ____ were repaired automatically, because ____; the others went to a person. Failures fell from ____ to ____, measured by ____."

Two traps. First, automatic repair needs a rule about which system is right for each field. Without it, the repair can overwrite the correct value. Second, records that are still on their way look like differences, so ignore changes from the last few minutes.

If you never had the number, say: "I don't have a measured figure. We saw it in ____ (fewer support tickets, fewer manual corrections). Today I'd record the failure rate before changing anything." Then don't write "reduced by X %" on the CV.

### Claim: "high-concurrency requests and complex data mapping"

**They will ask:** which concurrency model (threads, asyncio, worker processes), what broke under load, and how you found it.

Prepare one true sentence for each: "We used ____ because the work was mostly ____ (waiting for APIs, or computing)." "Under load, ____ broke first." "We saw it in ____." The technical background: for waiting on many APIs, asyncio or threads fit; for heavy computing, processes, because the GIL lets only one thread run Python code at a time in the default build. The first things to break are usually the vendor's rate limit, the database connection pool, and memory. If the honest number is 20 parallel requests, say 20.

**Covered in:** Week 2 (GIL, asyncio), `tooling/11_scalability.md`.

### Claim: "Enforced rigorous code review standards and unit testing coverage"

**They will ask:** what standards, and what did you do when somebody disagreed? Name two rules that you really applied, for example "no change to a mapping without a test with a real vendor payload": ____. And one review that prevented a bug: ____ (Story 7 in `week4_architecture/05_leadership_star.md`). "Enforced" can sound harsh, so describe how you explained the rules.

---

## 4. Team International — Python Software Engineer (09.2022 – 04.2024)

| Claim | Likely questions | Covered in |
|---|---|---|
| "Refactored legacy codebases using advanced Python profiling, reducing algorithmic time complexity" | Which profiler? What was hot? What was the complexity before and after? | `tooling/13_toolchain.md` §3 (py-spy, cProfile), `week6_algorithms/01_complexity_arrays_strings.md` |
| "CLI automation tools to streamline the CI/CD lifecycle" | What did the tool do? Why a CLI rather than pipeline configuration? | `week3_infra/04_cicd.md`, `tooling/12_git_github_actions.md` |
| "Implemented hexagonal architecture" | Same as Bold. Make sure the two stories don't contradict each other | Week 5 |
| "Mentored junior developers in the Python Studio" | A specific person, problem, and what changed | Story 6 in `week4_architecture/05_leadership_star.md` |

**The profiling claim** needs one exact story. A *profiler* measures where a program spends its time. `cProfile` is in the standard library, counts every call and slows the program down. `py-spy` is a separate tool that looks at a running process many times per second, so you can use it in production. The shape of the story:

> "The job ____ took ____. I profiled it with ____, and ____ % of the time was in one function. For each of the n records it searched a list, so it was O(n²). I built a dictionary by ID once, which makes each search O(1) and the job O(n). It then took ____, and I checked that the output was the same by ____."

*O(n²)* means that twice as many records take four times as long. That's also a plausibility check of your numbers: a real improvement from O(n²) to O(n) grows with the size of the data, so say for which size you measured.

> ⚠️ If you don't remember the numbers, give the shape honestly ("from minutes to seconds, as I remember it"), and only if you're sure of the shape.

**The CLI claim:** the question behind "why not pipeline configuration?" is whether you think about developers. Good reasons: the same command runs on a laptop and in the pipeline, so a failure can be reproduced locally; it can be tested; and it doesn't depend on one CI product. Name the command your colleagues used most: ____.

**The architecture claims:** you say "hexagonal" at two employers, so expect "how did you do it differently the second time?" Prepare one thing you learned at Team International and changed at Bold: ____. If one of the two was small ("we did it in one service"), say that.

**The mentoring claim:** one person, without the name; one problem; what you did (paired on a task, reviewed with questions instead of solutions); what this person could do afterwards without you: ____.

---

## 5. Guane Enterprises — Backend Developer (02.2021 – 03.2022)

The technologies of this role have their own chapter, `domain/03_cv_stack_refresh.md`. Each section there ends with an answer to rehearse.

| Claim | They will ask | Refresh section |
|---|---|---|
| "high-throughput microservices using FastAPI and asynchronous task queues (Celery/RabbitMQ)" | How Celery delivers tasks; `acks_late`; what happens when a worker dies in the middle of a task; prefetch; retries; exchanges vs queues | `domain/03_cv_stack_refresh.md` §1–2 |
| "Orchestrated Cloud Functions (GCP) for event-driven data processing" | Triggers, cold starts, retries, idempotency, compared with Lambda | §4 there |
| "Administered Dataproc clusters and optimized PySpark workflows" | Lazy evaluation, narrow vs wide transformations, shuffles, skew, broadcast joins, what you optimised | §3 there |

> ⚠️ **This is the oldest role, so it's the one you remember least, and interviewers know that.** For each line, sort what you know into three groups before the interview:
>
> 1. **What I remember and can explain.** Tell it as a fact.
> 2. **What I know the system did, but not the details.** "We used Celery with RabbitMQ. I don't remember whether we had late acks."
> 3. **What I'd do today.** "Today I'd check that first, because with the default a crash loses the task."
>
> An answer that goes 2 → 3 is honest and still shows ownership.

The full example for the PySpark line: "The job was ____. I don't remember exactly which change helped most. The usual wins are avoiding a shuffle with a broadcast join, and fixing skew. To find out, I'd open the Spark UI and compare the slowest task of a stage with the median: one slow task means skew, all slow means too much data." If you can't fill even the first blank, write the CV line smaller: "Ran PySpark jobs on Dataproc for ____".

---

## 6. Engineering projects

| Project | Ownership file |
|---|---|
| Turing Machine Language, C++ interpreter | `projects/04_algebraic_and_systems.md` |
| PyComicsTranslator (OCR, TensorFlow) | `projects/03_comics_translator.md` |
| Fractals Generator (multiprocessing, GIL) | `projects/01_fractales.md`: **the chunksize story is your best GIL evidence** |

The CV says the fractal project "proves mastery of Python's multiprocessing and GIL limitations". "Proves mastery" invites a hard follow-up. The answer you have is strong enough to back a smaller sentence, so rehearse the answer and change the sentence.

**The answer in four sentences:** "Each pixel of a Mandelbrot image is an independent calculation, and it's CPU-bound, so threads didn't help because of the GIL, and I used processes. `Pool.imap` sends one item at a time by default, and sending cost far more than calculating: in the benchmark 2.3 seconds against 0.03 with larger chunks, which is about three times faster than a plain loop on four cores. But chunks that are too large leave workers idle, because points inside the set take much longer. I chose one twenty-fifth of the image, and today I'd try NumPy first."

**The follow-ups:** *Why does sending cost so much?* Each item is serialised, written to a pipe, read and restored, and the result comes back in the same way. *Does the GIL still exist?* Yes, in the default build. There is a separate free-threaded build without it, officially supported since Python 3.14. *Did you measure on several machines?* Say the truth, and run the benchmark again before the interview, so that the numbers are yours.

**A CV line you can defend, once you've run the benchmark** (`projects/PROJECT_QA_BANK.md` §H.2)**:** "Parallel Mandelbrot renderer in Python; benchmarked threads, processes and chunk sizes (____ × faster than a plain loop on four cores)." It's shorter, and the number does the work of "proves mastery".

For each project, also prepare the two questions everybody asks: "What would you do differently?" and "What was the hardest bug?" The project files have your answers.

---

## 7. The skills line — each word is a question

### 7.1 Word by word

For each skill, the third column is a test. If you can answer it out loud now, in a minute, keep the word. If not, study the file or remove the word.

| Skill as written | What it invites | Test yourself | Where to study |
|---|---|---|---|
| **Python (Expert)** | GIL, memory model, descriptors, metaclasses, asyncio internals, typing | "What happens between `await` and the next line?" | Week 2 and the deep dives |
| **C/C++** | Memory ownership, RAII, pointers, undefined behaviour | "What does a destructor guarantee?" | `projects/04_algebraic_and_systems.md`; keep the claim modest |
| **Clean Architecture, Design Patterns** | Dependency rule, ports, patterns in Python | "Which way do the imports point, and why?" | Week 5 |
| **SQL (Postgres)** | Isolation, indexes, EXPLAIN, locking | "Two requests update one balance. What can go wrong?" | Week 1; keep drilling |
| **NoSQL** | Which store, why, access patterns, DynamoDB keys | "Which one did you use, and what was the key?" | `week1_databases/07_nosql_and_orm.md` |
| **REST APIs** | Idempotency, caching, pagination, versioning, errors | "When is PUT better than POST?" | `tooling/02_http.md`, `tooling/08_fastapi_api_design.md` |
| **AWS (General), Serverless Concepts** | Lambda, IAM, SQS/SNS, IoT Core | "Who retries when a Lambda fails?" | `week3_infra/02_aws.md`, `tooling/05_mqtt.md` |
| **GCP (Cloud Functions)** | Triggers, Pub/Sub, comparison with Lambda | "What if the event arrives twice?" | `domain/03_cv_stack_refresh.md` §4 |
| **Docker, CI/CD** | Layers, multi-stage builds, pipelines, short-lived credentials (OIDC) | "Why is your image large?" | `week3_infra/01_docker.md`, `week3_infra/04_cicd.md` |
| **Redis** | Data types, persistence, eviction, cache patterns, locks | "Is a Redis lock safe for payments?" | `tooling/11_scalability.md` §4, `domain/03_cv_stack_refresh.md` §5 |
| **RabbitMQ** | Exchanges, bindings, acks, prefetch, dead letters | "What if no queue is bound?" | `domain/03_cv_stack_refresh.md` §1 |
| **English (C2)** | Your interviews *are* the test | §7.3 below | |
| **First-Principles Thinking, Critical Risk Analysis, Technical Leadership** | "Give me an example" | One STAR story each | Otherwise remove them |

⚠️ Only name an AWS service that you've used. If they ask about Step Functions and you know it only from study, say: "I haven't used it at work. I know it as a managed state machine for long workflows with retries and compensation."

### 7.2 "Expert"

"Expert" raises the bar: the interviewer may now ask anything about internals, and one wrong answer counts double, because it also questions the CV. **"Python (advanced)"** or no level at all ("Python, 5+ years") lets your answers set the level. The same questions then bring you points instead of costing you some. Keep "Expert" only if you can answer the Week 2 exam questions at any depth without preparation.

### 7.3 The English line

Your CV says C2. This is a level of the CEFR, the European scale from A1 to C2. B2 means that you can work in the language. C1 means that you use it flexibly in professional situations. C2 is close to an educated native speaker.

In an English-speaking company, the interview itself shows the level within minutes, so the CV and the conversation should agree. Two clean options: take a recognised test and write its result with the date, or write **C1**, a strong and credible level for an engineering role.

---

## 8. Education — your physics degree is an asset, so own it

| Line | Use it for |
|---|---|
| B.S. Physics (Computational Focus) | "Why should a payments team hire a physicist?" |
| Cryptography & Number Theory | Hashes, HMAC, the ideas behind RSA and Diffie–Hellman, and why TLS uses asymmetric cryptography only to agree on a key and prove identity, then fast symmetric encryption for the data (`tooling/03_tls.md`) |
| High-Performance Computing (CUDA C) | Parallelism, data locality, why GPUs suit Mandelbrot-type work: the same small calculation for millions of independent points |
| Simulation Frameworks | The design of your PyCellsLib framework (`projects/02_pycellslib.md`) |

**"Why should a payments team hire a physicist?"** A model in 40 seconds:

> "Because I learned to distrust results that look right. In simulations you check conservation laws: if energy appears from nowhere, there's a bug, even if the picture is beautiful. A ledger has the same law: debits and credits must sum to zero, always. I also learned early what floating-point numbers do. 0.1 plus 0.2 isn't exactly 0.3, which is fine in physics if you know the error, and wrong for money. So I store amounts as integers in the smallest unit."

Keep the sentences about what you learned only if they're true for you. The two technical facts stand on their own (`foundations/02_data_representation.md` explains why money is never a float).

> ⚠️ The degree runs 04.2015 – 06.2022 and overlaps your work from 2021. Someone may ask. If it's accurate, the short answer is: "I finished the degree while already working as a backend developer." That's a strength. If they ask why it took seven years, give the true reason in one sentence and stop. A long explanation makes a small thing look important.

---

## 9. Daily CV-walk drill (20 minutes)

You need a voice recorder and a page for notes.

1. **(2 min)** Pick the next CV line, in the order of sections 2–8. Read only the line, not this chapter.
2. **(4 min)** Say the **what / why / how / trade-off** in under two minutes, recorded. Then say it once more.
3. **(4 min)** Play it back. Mark every place where you hesitated, said "we" without saying your part, or used a word you couldn't define.
4. **(5 min)** Ask yourself the three follow-ups for that line. Answer each in under 45 seconds.
5. **(3 min)** Now open the chapter and compare with the technical core. Correct your notes.
6. **(2 min)** Write what you couldn't answer into the hub's notes on the relevant file, so it shows up on your Progress page.

**What a note looks like.** Not useful: "webhooks, study more". Useful: "Webhook line: 1:50 min, fine. Couldn't say why the signature contains a timestamp. Answer: to reject replayed calls. Repeat on Friday."

**How to judge the week:** with the five points of §1.2, each line should reach four on its second round. A line that stays at three after two rounds is too large. Write it smaller on the CV.

After ten weeks you won't be able to predict every question, but the first two levels of every line will be ready, so your attention is free for the third.

---

## Self-check

1. What are the four layers of the ownership protocol?
2. What goes on the numbers sheet, and why is "no number" worse than a range?
3. Explain the full path of one POS tap from card to response in 90 seconds.
4. Void vs reversal vs refund — what's the difference and who triggers each?
5. Which three Guane technologies needed new material, and where is it?
6. Why does "Python (Expert)" raise the bar, and what would you write instead if you weren't ready?
7. Why should the English level on the CV match the interview, and what are the two clean ways to state it?
8. How do you turn the physics degree into an advantage for a payments role?
9. You can't remember a detail of an old project. What do you say?
10. What are the five points for judging an answer?

<details markdown="1">
<summary><strong>Answers</strong></summary>

**1.** What you built, why it was needed (what goes wrong without it), how it worked, and the trade-off (its cost and what you'd change). Then three follow-ups: how it works, what happens when it fails, how you knew that it worked.

**2.** For each role: requests per day or per second, data volume, team size, latency target, incidents, and the biggest measurable win. A range shows that you know the order of magnitude and that you're careful with confidential data. No number suggests that you never looked, or that the claim is empty.

**3.** "The customer taps the card. The terminal and the card's chip exchange data, and the chip creates a cryptogram, a one-time proof that the card is real. The terminal builds an authorization request with a unique message ID, saves it, and publishes it over MQTT with QoS 1 to IoT Core. A rule sends it to a Lambda, directly or through a queue. The Lambda checks whether the ID is new, stores the payment, and calls the acquirer, the merchant's bank side. The acquirer asks the customer's bank through the card network. The approval comes back the same way: the backend stores 'authorized' and publishes the result to the terminal's topic, and the terminal shows 'approved'." Then the failure: if the answer never reaches the terminal, the terminal reconnects and asks for the state of the same message ID. If it doesn't come back within the time limit, the backend sends a reversal, so the customer's money isn't blocked. Compare each step with your real system before you use it.

**4.** Void: the merchant cancels before clearing, and the reserved amount is released. Reversal: the terminal or acquirer system sends it because the result is unknown or must be undone. Refund: the merchant returns money after settlement, as a new transaction. The customer's bank triggers none of these. What it triggers is a chargeback.

**5.** Celery with RabbitMQ (`domain/03_cv_stack_refresh.md` §1–2), GCP Cloud Functions (§4 there), and PySpark on Dataproc (§3 there).

**6.** It allows questions about internals at any depth, and a wrong answer then questions the whole CV. "Python (advanced)", or years of experience without a level.

**7.** The interview shows the level within minutes, and a claim that doesn't match makes the others doubtful. Either write the result of a recognised test with its date, or write C1.

**8.** With two concrete parallels: a conservation law in a simulation is like a ledger that must sum to zero, and knowledge of floating-point errors explains why money is stored as integers. Then stop. It's a supporting argument, and your payment experience is the main one.

**9.** Say what you know, say clearly what you don't remember, and explain how you'd find out or what you'd do today. "I don't remember whether we had late acks. With the default, a crash loses the task, so today I'd check that first."

**10.** It starts with the answer; it has one concrete detail; it says what you did; it names a cost or limit; it's under 90 seconds.

</details>
