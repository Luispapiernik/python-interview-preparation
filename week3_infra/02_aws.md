# Day 16 — AWS and Cloud

> **Scored 1/4, with the L2 checklist at 0 of 1** — while the *same* feedback lists *"Professional experience with the AWS cloud provider"* as one of your **strongest** attributes.
>
> Those two facts cannot both reflect your knowledge. **This is the clearest evidence in the whole scorecard that your problem is articulation, not capability.** You architect Lambda/IoT Core payment workflows for a living and scored novice. Today is about converting what you do into what you say.

---

## 1. The reframe

When asked "what AWS services have you used," the weak answer is a list: *"EC2, S3, Lambda, Step Functions."* It's true, it's forgettable, and it scores 1/4.

**The strong answer is a system.** Same facts, completely different signal:

> "Most of my recent work is serverless and event-driven. At Bold I architect payment processing for POS terminals — the terminal publishes over **IoT Core**, which routes to **Lambda** for the transaction state machine, with **Step Functions** orchestrating the multi-step flows where authorizations, voids, and reversions have to happen in order with compensation on failure. Persistent state is in a relational store; the webhook notification path out to B2B clients is separate and asynchronous, because notification delivery has different consistency requirements from the money movement itself.
>
> The things I actually spend time on are the failure modes: Lambda cold starts on a payment path, connection exhaustion when concurrency spikes, idempotency so a retried IoT message doesn't double-charge, and DLQs so a poison message doesn't stall a queue."

**That's 45 seconds and it demonstrates architecture, trade-offs, and operational scar tissue.** Rehearse it until it's automatic.

---

## 2. The service map

### Compute
| Service | Model | Use |
|---|---|---|
| **EC2** | VMs | Full control, long-running, stateful |
| **Lambda** | Functions | Event-driven, sub-15-minute, spiky traffic |
| **ECS / Fargate** | Containers | Long-running services without managing nodes |
| **EKS** | Managed Kubernetes | When you need K8s specifically |
| **Batch** | Job queue | Large batch compute |

### Storage
| Service | Type | Notes |
|---|---|---|
| **S3** | Object | 11 nines durability. Storage classes: Standard → IA → Glacier. **Strongly consistent since Dec 2020** — the old "eventually consistent" caveat is obsolete and knowing that is a currency signal. |
| **EBS** | Block | Attached to one EC2 (gp3 is the current default choice) |
| **EFS** | Network FS | Shared across many instances |

### Database
**RDS / Aurora** (managed relational; Aurora separates compute and storage, up to 15 read replicas) · **DynamoDB** (managed NoSQL) · **ElastiCache** (Redis/Memcached) · **Redshift** (warehouse) · **DocumentDB**, **Neptune**, **Timestream**.

### Integration — **the important cluster for your work**

| Service | Model | Key property |
|---|---|---|
| **SQS** | Queue, point-to-point | At-least-once; **FIFO queues** add ordering per message group and deduplication within a 5-minute window, at lower throughput (see below) |
| **SNS** | Pub/Sub, fan-out | Push to many subscribers |
| **EventBridge** | Event bus | Content-based routing, schema registry, third-party SaaS sources |
| **Kinesis** | Streaming | Ordered, replayable, multiple consumers, shard-based |
| **Step Functions** | Orchestration | Visual state machine, built-in retry/catch, **Saga pattern support** |
| **MQ / MSK** | Managed ActiveMQ / Kafka | When you need those protocols |
| **IoT Core** | Device messaging | MQTT, device shadows, rules engine |

### SQS in depth — the mechanics behind every queue question

- **Receive doesn't remove.** A consumer receives a message and it becomes **invisible** for the **visibility timeout** (default 30 s). The consumer must **delete** it after processing. If it doesn't delete in time — it crashed, or processing took longer than the timeout — the message becomes visible again and another consumer receives it. That's *by design*: it's how SQS guarantees at-least-once delivery, and it's why a job that takes 40 s with a 30 s timeout gets processed twice. Fix: set the timeout above your worst-case processing time, or extend it while working (`ChangeMessageVisibility` as a heartbeat) — and make the handler idempotent anyway.
- **Dead-letter queues.** A **redrive policy** with `maxReceiveCount` (e.g. 5) moves a message that has been received 5 times without being deleted to a DLQ, so a poison message stops cycling. After fixing the bug, **DLQ redrive** moves the messages back to the source queue. Alarm on DLQ depth > 0.
- **Long polling** (`WaitTimeSeconds` up to 20) waits for messages instead of returning empty immediately — fewer empty receives, lower cost and latency.
- **Retention** 1 minute to 14 days (default 4 days); **message size** up to 1 MiB (raised from 256 KiB in August 2025) — for bigger payloads, store in S3 and send the key.
- **Standard vs FIFO:** standard queues have nearly unlimited throughput, at-least-once delivery and best-effort ordering. FIFO queues guarantee order **within a message group** (`MessageGroupId`, e.g. per merchant) and drop duplicates sent with the same **deduplication ID** within 5 minutes. AWS calls that "exactly-once processing", but it covers duplicate *sends*; a consumer that crashes before deleting still gets the message again, so idempotent handlers remain mandatory.

**The classic pattern: SNS → multiple SQS queues.** Fan-out with per-consumer buffering and independent retry. **Know this one** — it's the most-asked AWS integration question.

**SQS vs Kinesis** — the other most-asked:
> "SQS is a queue: a message is consumed once and deleted, consumers compete, and scaling is just adding consumers. Kinesis is a *stream*: records persist for a retention window, multiple independent consumers each read at their own offset, and ordering is guaranteed within a shard. So I use SQS for work distribution and Kinesis when I need replay, multiple independent consumers, or strict ordering by partition key."

### Networking
**VPC** (subnets, route tables, IGW, **NAT Gateway** for private-subnet egress) · **Security Groups** (stateful, instance-level, allow-only) vs **NACLs** (stateless, subnet-level, allow *and* deny) · **ALB/NLB** · **Route 53** · **CloudFront** · **API Gateway** · **VPC Endpoints** (reach S3/DynamoDB without traversing the internet).

> **Security Group vs NACL is a guaranteed question.** SGs are stateful — return traffic is automatically allowed. NACLs are stateless — you must explicitly allow both directions, which is why people forget the ephemeral port range on the return path.

### Observability & ops
**CloudWatch** (metrics, logs, alarms) · **X-Ray** (distributed tracing) · **CloudTrail** (API audit log — *who did what*) · **Systems Manager Parameter Store** / **Secrets Manager** (the latter rotates) · **Config** (compliance).

---

## 3. Security — "security principles" was on their list

### IAM
**Users** (avoid for workloads) · **Roles** (assumed, temporary credentials — **the correct answer to almost every access question**) · **Policies** (identity-based vs resource-based) · **Instance profiles** · **IRSA** for EKS.

**Policy evaluation order — worth stating precisely:**

1. **Explicit Deny** always wins.
2. Otherwise, an **Allow** in any applicable policy grants access.
3. **Implicit deny** by default if nothing allows.
Plus SCPs at the organisation level act as a permissions *ceiling* — they can't grant, only restrict.

> 🎯 **"What are your cloud security principles?"**
>
> "**Least privilege, enforced by roles rather than long-lived keys.** The single most important practice is that no workload has an access key — EC2 uses an instance profile, Lambda uses an execution role, EKS uses IRSA. Every credential is temporary and automatically rotated. A leaked static key is the root cause of most cloud breaches I've read postmortems on.
>
> **Defence in depth on the network.** Private subnets for anything that doesn't need inbound internet, egress via NAT, security groups that reference *other security groups* rather than CIDR ranges, and VPC endpoints so S3 traffic never leaves the AWS network.
>
> **Encryption everywhere** — at rest with KMS and customer-managed keys where the compliance story requires it, in transit with TLS enforced by bucket policy and ALB configuration. In payments this isn't optional.
>
> **Secrets in Secrets Manager, never in environment variables or code.** Environment variables leak into logs, crash dumps, and `docker history`.
>
> **Auditability** — CloudTrail on, in a separate account that the workload accounts can't write to, so an attacker who compromises the workload can't erase the trail.
>
> And organisationally: **separate AWS accounts per environment** with SCPs, so a mistake in dev cannot reach production. That's a stronger boundary than any IAM policy within one account."

That answer is a genuine 4/4. It has principle, mechanism, and reasoning.

---

## 4. Lambda specifics — your daily reality, so know the edges

- **Cold starts.** Container init + runtime init + your handler's module-level code. Mitigations: **provisioned concurrency** (costs money, eliminates it), smaller packages, lazy imports, and **SnapStart** (Java, and now Python). VPC-attached Lambdas were historically much worse; Hyperplane ENIs largely fixed that.
- **Init code runs once per container**, not per invocation. **Create your database client and boto3 clients at module level** so they're reused. Doing this wrong is the most common Lambda performance bug.
- **Concurrency:** account-level limit (default 1000), **reserved concurrency** (guarantees capacity and caps it), **provisioned concurrency** (pre-warmed).
- **Timeout max 15 minutes**, `/tmp` up to 10 GB, payload 6 MB synchronous / 1 MB asynchronous (raised from 256 KB in October 2025).
- **Retries:** async invocations retry **twice** by default, then go to a DLQ or the (better) **on-failure destination**. Stream sources retry until the record expires — **one poison record blocks the whole shard** unless you set a bisect-on-error or max-retry policy.
- **Idempotency is mandatory.** At-least-once delivery plus automatic retries means your handler *will* see duplicates. **This is the single most important thing to say about Lambda and payments.**
- **Connection management.** Every warm container holds a database connection → **RDS Proxy** or PgBouncer (Day 6).

---

## 5. Step Functions and the Saga pattern

> "Step Functions is where I put multi-step workflows that need to be reliable. The value over chaining Lambdas manually is that retry, backoff, catch, and timeout are **declarative** rather than code, and the execution history is visible — when a payment flow fails at 3am I can see exactly which state it died in and with what input.
>
> For payments specifically it implements the **Saga pattern**. A distributed transaction across services can't be ACID, so instead each step has a **compensating action** — if the capture succeeds but the ledger write fails, the state machine invokes a reversal rather than leaving an inconsistent state. That's how you get correctness without 2PC, which would block on coordinator failure."

**Standard vs Express workflows:** Standard — up to a year, exactly-once, full history, priced per state transition. Express — 5 minutes, at-least-once, priced per duration, far cheaper at high volume.

---

## 6. Well-Architected Framework — six pillars

Naming these is free credit: **Operational Excellence · Security · Reliability · Performance Efficiency · Cost Optimization · Sustainability.**

Have one concrete practice per pillar:

- **Reliability** — multi-AZ by default, health checks, exponential backoff with jitter, circuit breakers, chaos testing.
- **Cost** — right-sizing, S3 lifecycle policies, Savings Plans, and **tagging discipline**, because you can't optimise cost you can't attribute.
- **Performance** — caching layers, the right storage class, async where synchronous isn't required.

---

## 7. Today's work

- [ ] **45 min** — Write your **own** system narrative (§1) covering Bold, Headcount365, and Guane. One paragraph each. This is the highest-value hour of the week.
- [ ] **30 min** — Record it. Under 60 seconds per system.
- [ ] **45 min** — Drill: SQS vs SNS vs EventBridge vs Kinesis; SG vs NACL; IAM evaluation order.
- [ ] **60 min** — Write the security-principles answer (§3) from memory, then record it.
- [ ] **45 min** — Sketch on paper: a payment API on AWS. API Gateway → Lambda → RDS, with SQS for async work, DLQ, Step Functions for the multi-step flow, Secrets Manager, private subnets. **Be able to draw and narrate it in 5 minutes.**
- [ ] **15 min** — Skim the AWS Well-Architected security and reliability pillars.

---

## 8. Self-check

1. Give the 45-second system narrative for your current work.
2. SQS vs SNS vs EventBridge vs Kinesis — one line each.
3. Design fan-out to three independent consumers with per-consumer retry.
4. Security Group vs NACL — three differences.
5. IAM policy evaluation order.
6. Why are roles better than access keys?
7. Three causes of Lambda cold starts and three mitigations.
8. Why must a Lambda handler be idempotent?
9. What happens to a poison message on a Lambda stream source?
10. Why does Lambda + RDS need a proxy?
11. What is the Saga pattern and why not 2PC?
12. Name the six Well-Architected pillars.
13. A job takes 40 seconds and the SQS visibility timeout is 30. What happens, and what are two fixes?
14. What do `maxReceiveCount` and DLQ redrive do?
15. What exactly does an SQS FIFO queue deduplicate — and why do you still need idempotent consumers?

**Tomorrow: IaC — the explicit "novice level" gap.**
