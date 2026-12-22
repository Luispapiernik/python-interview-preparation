# Workshop Project 5 ⭐ — pypay: The Capstone (Build · Operate · Break)

> 🔁 **Superseded for the February timeline by `lab/00_THE_LAB.md`** — the same system, reshaped around eleven automated failure proofs (`lab/01_PROOFS.md`), real card-payment semantics including timeout reversals, and a Swiss reconciliation against camt.053. Keep this page for the longer AWS-operations ideas (weeks 11–12 below), which the lab treats as optional.
>
> **How to use this page.** If you follow the lab, skip weeks 9 and 10: the lab builds the same things with more detailed steps. Start here at week 11, when the proofs P1 to P6 are green on your laptop. If you follow the longer workshop plan, use weeks 9 and 10 as the plan and the lab files as the specification.

> **Mission:** build a public version of the kind of system your CV describes — payment workflows and webhooks, here with a double-entry ledger — as a DDD/hexagonal application, deploy it to AWS with your own Terraform, and then **operate it for six weeks**: SLOs, dashboards, load tests, chaos drills, and real postmortems. This is the project that fixes the single biggest gap in the whole program: *none of the other projects makes you live with the consequences of your own architecture over time.* **Portfolio pitch:** the flagship. Everything else on your profile is a strong component; pypay is a system that runs, breaks, and gets better under your operation — the closest thing to job experience a portfolio can hold.

**Prerequisites:** weeks 1–5 and 7 of the program, and for week 11 a personal AWS account with multi-factor authentication on the root user, the AWS CLI and Terraform. **Words used below:** the *ledger* is the double-entry book of all money movements; a *webhook* is an HTTP call from the payment provider to us; an *SLO* is a target for the share of good requests; a *postmortem* is a written analysis after a failure.

**Stack:** Python (FastAPI + a clean domain core), Postgres, Redis, SQS (or taskforge as the queue — your call, ADR it), Terraform, AWS (ECS Fargate or Lambda — ADR it), GitHub Actions with OIDC, OpenTelemetry + CloudWatch/Grafana, locust. **Repo name:** `pypay`. **Effort:** 4 weeks to build+deploy, then it runs in the background through fleetpulse and the brownfield weeks — **operated ≥ 6 weeks total.**

> ⚠️ It processes *simulated* payments from a mock provider you also write — no real money, no real PAN data. That's not a limitation; keeping card data out of scope by tokenizing at a boundary *is the PCI answer*, and you'll have built it.

---

## The system

```text
mock-provider ──signed webhook──▶ [ingest adapter] ──▶ verify HMAC (constant-time)
                                        │ persist raw event + 200 fast
                                        ▼
                                   [outbox] ──relay──▶ queue ──▶ [processor]
                                                                    │ state machine
                                                                    │ idempotency key (unique)
                                                                    ▼
                                              DOMAIN CORE (no I/O, no framework)
                                              Payment aggregate · Money VO · Ledger (double-entry)
                                                                    │ domain events
                                                                    ▼
                                       [reconciliation job] ⇄ provider report (daily)
```

Read it from the left. The provider calls our **ingest adapter** when something has happened to a payment. The adapter checks the signature, stores the raw event, and answers `200` at once. It does no business work, because a slow answer makes the provider send the event again. A **relay** moves stored events to a queue. The **processor** takes them from there, asks the domain core whether the change is legal, and stores the new state and the ledger entry together. Once a day the **reconciliation job** compares our books with the provider's report.

The difference to the lab: here the provider pushes events to us, while in the lab we also call an acquirer. The tables are nearly the same. Take `payments`, `journal_entries`, `postings`, `inbox` and `outbox` from `lab/01_PROOFS.md`, "The core schema".

## Week 9 — The domain core, hexagonal, zero I/O (Days 57–63)

**Design doc first (Day 57)** — `docs/design.md`: bounded contexts, the aggregate boundaries, the ports. Write it *before* code; update it after with "what changed."

Build the core with **no database, no framework, no network** in the domain package (enforce with import-linter in CI — the fitness function is a commit):

- **`Money` value object** — Foundations 2's rule made structural: integer minor units, currency, no float ever, illegal operations (adding currencies) unrepresentable.
- **Ledger** — double-entry: every transaction is balanced debits and credits; the invariant "the books always balance" is enforced in the aggregate and tested exhaustively. (This teaches you *why* accounting is double-entry — it's a checksum on money.)
- **Payment aggregate** — the state machine: authorized → captured → settled, with void/refund/reversal transitions; invariants like "captured ≤ authorized" enforced at the root; the merchant-daily-total deliberately a *different* aggregate (Week 5's exact lesson, now yours).
- **Ports** defined by the domain: `PaymentRepository`, `EventPublisher`, `Clock`.

**Steps, day by day**

| Day | Work | Done when |
|---|---|---|
| 57 | `docs/design.md`, one page: the words (authorization, capture, settlement, entry), the two aggregates, the ports, three things you will *not* build | You can explain it in two minutes without the page |
| 58 | `Money` with tests (P0.1) | `Money(1.5, "CHF")` and CHF + EUR raise errors |
| 59 | Ledger: `JournalEntry` refuses postings that don't sum to zero | A one-sided entry can't be created at all |
| 60–61 | Payment aggregate from the transition table in `lab/01_PROOFS.md`, "The states and the postings", plus `settled` after a capture | Each allowed transition has a test, and one parametrised test covers all forbidden ones |
| 62 | Property tests (proof P7) | The deliberate bug is found and shrunk |
| 63 | import-linter in CI; update the design document | An import of `sqlalchemy` in the domain breaks the build |

**Why is the merchant's daily total another aggregate?** An **aggregate** is a group of objects that is changed and locked as one unit. If the total were part of it, all payments of one merchant would wait for the same lock. The total may be some seconds old, so an event can update it later. `week5_architecture/02_ddd_tactical.md` §2.6 has the reasoning, and project P5.1 the measurement.

A **fitness function** is an automatic check of an architecture rule, here "the domain imports no infrastructure" (`week5_architecture/06_architecture_practices.md` §4).

**Acceptance:** the domain test suite runs in < 1 second with no containers — the same property as the refactoring project of `week5_architecture/07_refactoring_project.md`, now in a complete system. Quote the numbers that *this* repo prints. This suite is the argument.

## Week 10 — The pipeline and its guarantees (Days 64–70)

- **Ingest adapter**: verify HMAC signature constant-time, persist the raw event, return 200 *before* any business work (the self-inflicted-retry lesson, coded).
- **Outbox pattern**: state change + event in one transaction; a relay ships to the queue — the dual-write problem closed, from pglab's CDC stretch if you did it.
- **Processor**: idempotency key under a unique constraint in the effect's transaction; the state machine rejects illegal/out-of-order transitions (park-and-retry or fetch authoritative state).
- **Reconciliation job**: nightly, compare internal ledger against the mock provider's report; surface discrepancies — the safety net that says "I've run payments," not "I've read about them."
- **The invariant test battery**: replay the same webhook 100×, out of order, delayed — the ledger stays balanced and every effect is once. **Acceptance:** a `make chaos-webhooks` target that fires a nasty event stream and asserts the books balance after.

**Steps**

1. **Ingest.** `POST /webhooks/provider` reads the raw body, verifies the HMAC over timestamp and body (`week7_security_design/03_secrets_crypto_cloud.md` §1.3), inserts into `raw_events` (primary key `event_id`, plus the unchanged body) and `outbox` in one transaction, returns `200`. A second copy of the event finds its id and also gets `200`. Don't use `inbox` here: that table belongs to the processor, and a row in it means "the effect is done". A bad signature gets `401`.
2. **Relay and queue.** As in proof P4. If you use SQS instead of RabbitMQ, a message comes back when it is not deleted before its *visibility timeout* ends. Set this timeout clearly longer than your slowest processing (for a Lambda consumer, AWS recommends six times the function timeout), and add a *redrive policy* that moves a message to a dead letter queue after five attempts (`week3_infra/02_aws.md` §2.9).
3. **Processor.** As in proof P3, with parked events for the wrong order.
4. **Reconciliation.** As in proof P10.
5. **The chaos target.** `make chaos-webhooks` takes 50 payments with three events each, multiplies every event by a random number from 1 to 100, shuffles them, delays some by up to 20 seconds, and sends them with 20 threads. Afterwards it waits until the queue is empty and runs the checks:

```bash
python "$HARNESS/invariants.py" "$HARNESS/invariants/ledger.sql" --once --dsn "$DSN"
```

**Expected:** exit code 0, 150 rows in `raw_events` and in `inbox`, 50 capture entries, no parked event left. If the number of entries is right only when nothing is shuffled, look at the parked events. If it is too high, the inbox row and the effect are not in one transaction.

## Week 11 — To AWS, for real (Days 71–77)

- **Terraform** (`infra/`): VPC with private subnets, RDS Postgres, the queue, the compute (Fargate service or Lambda), IAM roles (least privilege — each service's role grants exactly its actions), Secrets Manager, security groups. ElastiCache (managed Redis) only if you use a cache; pypay works without it. Remote state in S3 with `use_lockfile = true`, which prevents two runs at the same time (the older DynamoDB lock table is deprecated). **You will probably hit the `count`-vs-`for_each` trap; document it in an ADR.**
- **CI/CD** (GitHub Actions): lint/type/test → build image → **OIDC-assume a deploy role** (no stored AWS keys — Week 7's arc, shipped) → apply to staging → smoke test → manual gate → prod. Actions pinned to SHAs.
- **Two environments**, expand/contract migrations (a schema change deployed with zero downtime, on purpose, and written up).
- **First production deploy (Day 77).** The moment the reading becomes real.

### The words, in one place

| Term | Meaning here |
|---|---|
| **VPC**, private subnet | Your own network in AWS; machines in a private subnet can't be reached from the internet |
| **Fargate** | Runs containers without servers that you manage. A *service* keeps N copies (*tasks*) alive |
| **RDS** | Managed PostgreSQL: backups, updates, optional standby in another zone (*Multi-AZ*) |
| **Security group** | A firewall around one resource. The database accepts port 5432 only from the group of the application |
| **NAT gateway** | The way out to the internet for private machines. Costs money per hour, also when idle |
| **OIDC** | GitHub proves its identity to AWS with a short-lived signed token, so no AWS key is stored in GitHub |
| **Expand/contract** | Change a schema in small compatible steps: add the new, use both, remove the old |

The network is built step by step in `week3_infra/02_aws.md` §2.3, Terraform is explained in `week3_infra/03_iac.md` §2, the pipeline in `week3_infra/04_cicd.md` §2.

**The `count` trap in two sentences.** With `count`, Terraform identifies resources by position: remove the first of three queues, and the other two move up and are destroyed and created again. With `for_each` over names, each resource keeps its identity (`week3_infra/03_iac.md` §5, Lab 2).

### Calculate the cost before you create anything

One small environment. The unit prices are approximate us-east-1 list prices, the same as in `week3_infra/02_aws.md` §2.11. European regions are more expensive, so repeat the calculation with the AWS Pricing Calculator.

```text
4 Fargate tasks, 0.25 vCPU + 0.5 GB    4 x 730 h x (0.25 x $0.0405 + 0.5 x $0.0044)   ~ $36
Application Load Balancer              730 h x $0.0225, plus usage                    ~ $16+
1 NAT gateway                          730 h x $0.045, plus $0.045 per GB             ~ $33+
Public IPv4 addresses (3)              3 x 730 h x $0.005                             ~ $11
Small RDS instance, storage, logs, secrets                                             look it up
------------------------------------------------------------------------------------------
without the last line                                                                 ~ $96 per month
```

Six weeks are about 1.4 months, so roughly $135 plus the database. Three ways to pay less: run staging only while you test it, use one NAT gateway instead of one per zone (and write down the risk), or place the tasks in a public subnet with a strict security group and no NAT gateway at all.

⚠️ **On the first day, before Terraform:** create a budget in AWS Budgets, a little above your own estimate, with e-mail alerts at 50 % and 100 %. A budget only warns, it doesn't stop anything. Put the same tag on every resource (`default_tags` in the AWS provider), so that the bill can be filtered.

### Steps

1. Create the state bucket by hand or with a tiny separate configuration: versioning on, public access blocked.
2. Build in layers, and apply after each one: network → database → queue and secrets → compute → load balancer. A mistake is easier to find in ten new resources than in sixty.
3. Run the database migration as its own one-off task, before the new version of the service starts. Not at the start of the application: with four tasks, four migrations would start together.
4. Create the deploy role for OIDC. Its trust policy accepts only *your* repository and the branch `main`.
5. Deploy by commit hash, never `latest`. A rollback is then "deploy the previous hash".
6. Do one schema change with expand/contract while the load test runs. Expected: zero failed requests.
7. Practise the end: `terraform destroy` in staging. Then look in the console for what is left (snapshots, log groups, elastic IPs).

**Expected evidence:** the output of a `terraform plan` that says `No changes.` directly after an apply; the pipeline run; the time from merge to production; the time of a rollback.

<details markdown="1">
<summary><strong>If it doesn't work</strong></summary>

- **The task starts and stops again and again:** read the *stopped reason* of the task in ECS and its log group. Typical: the health check path is wrong, or the application listens on `127.0.0.1` instead of `0.0.0.0`.
- **`CannotPullContainerError`:** the task has no way to the image registry. It needs a NAT gateway, a public address or VPC endpoints.
- **The application can't reach the database (timeout, not "refused"):** the security group of RDS doesn't allow the group of the task.
- **`AccessDenied`:** the message names the action and the role. Add exactly this action for exactly this resource, not `*`.
- **`Error acquiring the state lock`:** another run is active, or one was killed. Check first that nobody is working, then `terraform force-unlock <id>`.
- **OIDC: `Not authorized to perform sts:AssumeRoleWithWebIdentity`:** the condition on the token's `sub` field doesn't match your repository and branch, or the workflow lacks `permissions: id-token: write`.

</details>

**Acceptance:** `terraform apply` from clean stands the whole system up; a documented rollback works; the pipeline deploys on green.

One warning about the word "production": this system has simulated payments and no customers. In an interview, call it "a personal system that I ran on AWS for N weeks". That is impressive and true.

## Week 12 — Operate it, break it, learn (Days 78–84)

This week is the point of the entire program. **You now run a production system.**

- **Observability**: OpenTelemetry traces across ingest→queue→processor; the three signals dashboards (p99 per endpoint, error rate by class, queue lag) + a business metric (payments settled/min).
- **SLOs**: define them (e.g., 99.9% of webhooks processed < 5 s), wire **burn-rate alerts** to your phone, compute the error budget. Live with being paged.
- **Load test to failure** (locust): find the ceiling, read it off the dashboards, form a hypothesis, fix one thing, re-test — the before/after with graphs.
- **Chaos drills**: kill the processor mid-stream (idempotency holds?); fail over RDS (measure the window — pglab's drill, now in your own cloud); saturate Redis (stampede guard?); revoke the queue's IAM permission (does it fail safe and alert?). Each drill → a note: hypothesis, result, what you changed.
- **Postmortem #1 (blameless)**: pick the worst thing that happened during operation and write the real document — timeline, contributing causes, systemic fixes, action items. This is a staff-level artifact.
- **Blog post 5**: *"I ran a payment system for six weeks — here's what broke."*

### Define the SLOs with numbers

SLI: the share of webhooks that are processed (ledger entry committed) less than 5 s after we received them. SLO: 99.9 % over 28 days.

```text
load             2 webhooks per second, day and night  =  2 x 86,400 x 28  =  4,838,400
error budget     0.1 %                                 =  4,838 late or failed webhooks
total outage     4,838 / 2 per second                  =  2,419 s, about 40 minutes per 28 days
page             burn rate 14.4  =  1.44 % bad over 1 h and over 5 min
```

A synthetic load generator must run all the time. Without traffic there is no signal, and with three webhooks a day one failure would destroy the budget. A small scheduled task that sends 2 per second is enough; check that its cost is in your calculation. The burn-rate rule is in `lab/01_PROOFS.md`, P9.

### The drills, one at a time

For each drill, write the hypothesis *before* you start. Keep the load running. Stop when the SLO budget of the week is used up.

| Drill | How | Look at | A good system shows |
|---|---|---|---|
| Kill the processor | `aws ecs stop-task --cluster <c> --task <id>` in the middle of the load | queue age, duplicates, invariants | The messages come back after the visibility timeout; no double entry |
| Database failover | Multi-AZ instance: `aws rds reboot-db-instance --db-instance-identifier <db> --force-failover` | seconds with errors, reconnects | Errors for about one to two minutes, then recovery *without* a restart of the application |
| Revoke a permission | Remove `sqs:SendMessage` from the relay's role | outbox lag, alert, log message | The outbox grows, the alert fires, nothing is lost after the permission is back |
| Slow provider | Latency in the mock provider | p99, threads in use | The SLO alert fires, and other endpoints stay fast |
| Cache gone | Only if you use Redis: stop it | database load, p99 | Slower, but correct |

`--force-failover` works only with Multi-AZ, which roughly doubles the price of the database. Switch it on for the day of the drill and off afterwards. The failover time depends on the workload, so measure it: note the first and the last failed request.

**When the application doesn't recover after the failover,** the usual reason is a connection pool full of dead connections, or a cached DNS answer that still points to the old server. Test connections before use (`check=ConnectionPool.check_connection` in `psycopg_pool`), and limit their lifetime (`max_lifetime`).

### Load test to the limit

1. Raise the load in steps of three minutes: 10, 20, 40, 80 webhooks per second.
2. Note for each step: throughput, p99, CPU of tasks and database, connections, queue age.
3. The limit is the step where the throughput no longer follows the load and p99 jumps.
4. Name the bottleneck, change **one** thing, and repeat the same steps. `tooling/11_scalability.md` §8 explains the method, and project P9.1 trains it.

### The postmortem

```markdown
# Postmortem: <what the user noticed>
Date · Duration · Severity · Author

## Summary                two sentences, understandable for somebody outside the team
## Impact                 numbers: failed or late webhooks, share of the error budget
## Timeline               UTC: fault begins, alert, first look, cause found, fixed, alert ends
## Causes                 what made it possible, and what made it worse
## What went well / what was luck
## Actions                each with an owner, a date and a type: prevent, detect faster, repair faster
```

*Blameless* means that no sentence ends with "somebody should have been more careful". People make mistakes in every system. Ask which check, limit or alert was missing. Two numbers are the most useful: the time from fault to alert, and from alert to repair.

<details markdown="1">
<summary><strong>A weak and a strong action item</strong></summary>

- Weak: "Be more careful when changing IAM policies."
- Strong: "Add a test to the pipeline that sends and receives one message in staging after each apply. Type: detect faster. Owner: me. Due: Friday."

The weak one can't be checked. The strong one would have found the fault before production.

</details>

**Then keep it alive** through W-Weeks 13–15 (it's the background system while you build fleetpulse), and in W-Week 16: **postmortem #2**, the cost review (what did six weeks of AWS cost, and what would you change — cost as a design input, the missing competency), and a decommission-or-keep ADR.

**The cost review** answers four questions with the numbers from AWS Cost Explorer, grouped by service: What did it cost per month, and what per 1,000 webhooks? What was the largest line, and did you expect it? What ran without being used? What would the bill be with ten times the load? The last one is the most interesting, because some lines grow with the load (requests, data) and others don't (load balancer, NAT gateway).

**The decommission ADR** must also say what happens to the data: the last backup, how long it is kept, and who can restore it. After `terraform destroy`, check the bill once more a week later.

## Concepts exercised (nearly the whole corpus)

DDD strategic + tactical (bounded contexts, aggregates, value objects, domain events, ubiquitous language) · hexagonal architecture enforced by a fitness function · Money/decimal/double-entry · idempotency + outbox + state machine + reconciliation (exactly-once effect, fully) · webhooks, HMAC, constant-time · Terraform, IAM least privilege, OIDC CI/CD, expand/contract migrations · SLI/SLO/error budget/burn-rate · distributed tracing, the three signals · load testing, chaos engineering, blameless postmortems · CAP/consistency choices per entity · cloud cost awareness.

## Interview stories this buys (most of your answers, now)

Nearly every behavioral and technical prompt routes here: "tell me about a system you built and operated," "a production incident," "how you handle idempotency," "your experience with DDD/hexagonal" (no longer a CV *claim* — a public repo), "how you deploy safely," "how you know a system is healthy," "a decision you'd make differently" (the postmortems and ADRs are full of them). The mock interviews should route *every* answer to pypay evidence at least once.

## The rule that makes this worth 4× the effort

**Operate it long enough to be surprised.** A system you deployed and immediately tore down teaches deployment. A system you *lived with* teaches operations, and operations is the half of senior engineering that no reading in Semester 1 could give you.
