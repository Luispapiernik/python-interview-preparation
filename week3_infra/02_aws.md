# Day 16 — AWS and Cloud

> **Scored 1/4, with the L2 checklist at 0 of 1** — while the *same* feedback lists *"Professional experience with the AWS cloud provider"* as one of your **strongest** attributes.
>
> Those two facts cannot both reflect your knowledge. **This is the clearest evidence in the whole scorecard that your problem is articulation, not capability.** You architect Lambda/IoT Core payment workflows for a living and scored novice. Today is about converting what you do into what you say.

**How to use this chapter.** §1 shows the answer you want to give at the end of the day. §2 to §5 build every concept that answer needs, starting from zero. §6 puts them together in one architecture and follows a request through it. §7 has labs that run on your laptop without an AWS account. If a word in §1 is unclear on the first reading, continue: it is defined later.

---

## 1. The reframe

When asked "what AWS services have you used," the weak answer is a list: *"EC2, S3, Lambda, Step Functions."* It's true, it's forgettable, and it scores 1/4.

**The strong answer is a system.** Same facts, completely different signal:

> "Most of my recent work is serverless and event-driven. At Bold I architect payment processing for POS terminals — the terminal publishes over **IoT Core**, which routes to **Lambda** for the transaction state machine. The multi-step flows, where authorizations, voids, and reversions have to happen in order with compensation on failure, are orchestrated by ____ *(**Step Functions**? your own code?)*. Persistent state is in a relational store; the webhook notification path out to B2B clients is separate and asynchronous, because notification delivery has different consistency requirements from the money movement itself.
>
> The things I actually spend time on are the failure modes: Lambda cold starts on a payment path, connection exhaustion when concurrency spikes, idempotency so a retried IoT message doesn't double-charge, and DLQs so a poison message doesn't stall a queue."

**That's 45 seconds and it demonstrates architecture, trade-offs, and operational scar tissue.** Rehearse it until it's automatic. Before you use it, check every sentence against what you did yourself, and replace anything that doesn't match. Each sentence will get a follow-up question.

### 1.1 The words in that answer

| Term | Meaning in one sentence | Full explanation |
|---|---|---|
| Serverless | You deploy code or a queue, and AWS owns the machines, their patching and their scaling. | §2.5 |
| Event-driven | Work starts because a message or event arrives, not because a caller waits for a response. | §2.8 |
| IoT Core | AWS's managed MQTT broker: devices publish small messages to named topics. | §2.8 |
| Lambda | A service that runs one function per event and charges for the time it ran. | §4 |
| Step Functions | A managed state machine that calls your steps in order and remembers where it is. | §5 |
| Compensation | An action that undoes the business effect of an earlier step. | §5 |
| Cold start | The extra delay when Lambda must create a new environment before it runs your code. | §4.2 |
| Connection exhaustion | More clients than the database accepts connections for. | §4.6 |
| Idempotency | Processing the same request twice has the same effect as processing it once. | §4.5 |
| DLQ (dead-letter queue) | The place where messages go after repeated failures. | §2.9 |

### 1.2 The shape to copy

The answer has four parts. Use the same four for any other system:

1. **Purpose and input:** who sends what, and why.
2. **Path:** the services in the order the data crosses them, each with its job.
3. **One design decision with its reason:** here, notifications are separated from money movement.
4. **Failure modes:** what goes wrong and which mechanism handles it.

---

## 2. The service map

AWS has more than 200 services. You need about twenty, and they fall into a few groups: where things run, how they reach each other, where data lives, how messages move, and how you see what is happening. We start with the ground they stand on.

### 2.1 Regions, Availability Zones and accounts

Suppose your payment API runs on one server in one building. A power failure in that building stops all payments. You need copies in other buildings, but close enough that the copies can stay in step.

- A **Region** is a geographic area with an independent copy of most AWS services, for example `eu-central-1` (Frankfurt) or `eu-central-2` (Zurich). Data stays in the Region where you put it unless you configure a copy.
- An **Availability Zone (AZ)** is one or more data centres inside a Region with their own power, cooling and network. Zones are physically separate, so one incident should not hit two. They are close enough for low latency, typically one or two milliseconds or less per round trip. `eu-central-2a`, `2b` and `2c` are the zones of Zurich.
- An **account** is the boundary for billing, permissions and limits. Companies use separate accounts for development, staging and production.

This gives three levels of failure to plan for:

| Failure | Protection | Cost |
|---|---|---|
| One machine | Two or more copies behind a load balancer | Low |
| One AZ | Copies in at least two AZs (**Multi-AZ**), with synchronous database replication | Moderate; the normal production choice |
| One Region | A second Region, with asynchronous replication | High; replication lag means the last seconds of writes can be lost |

Why not always use several Regions? Synchronous replication would add the distance between Regions to every write. Zurich to Ireland is tens of milliseconds, not one. Most systems accept a Region outage as a rare event with a slower recovery plan. Two numbers describe that plan: **RTO** (Recovery Time Objective), how long you may be down, and **RPO** (Recovery Point Objective), how much recent data you may lose.

### 2.2 Everything is an API call: ARNs, the CLI and boto3

The web console, the command line and your Python code all do the same thing: they send signed HTTPS requests to a service's API. **boto3** is the official Python library for those requests.

```python
import boto3

s3 = boto3.client("s3", region_name="eu-central-2")
s3.put_object(Bucket="acme-prod-receipts", Key="2026/12/r-1.pdf", Body=b"...")
```

- `boto3.client("s3")` creates a client object with one method per API operation.
- It finds credentials by itself: it looks at environment variables, then configuration files on a laptop, then the role attached to the machine or function. That is why this code contains no key.
- `put_object` sends one `PutObject` request. Access control decides about exactly this action name, `s3:PutObject` (§3).

Every resource has an **ARN** (Amazon Resource Name), its globally unique identifier:

```text
arn:aws:sqs:eu-central-2:111122223333:payments
    |   |   |            |            +-- resource name
    |   |   |            +-- account ID
    |   |   +-- Region
    |   +-- service
    +-- partition (aws for the normal commercial cloud)
```

S3 bucket ARNs leave Region and account empty: `arn:aws:s3:::acme-prod-receipts`.

### 2.3 Networking: a VPC built step by step

Your API must be reachable from the internet. Your database must not be. A **VPC** (Virtual Private Cloud) is a private network inside AWS where you control exactly that. Addresses, prefixes and NAT are explained in `foundations/03_networks_from_scratch.md` §2; here we only build.

**Step 1: choose an address range.** `10.0.0.0/16` fixes the first 16 bits and leaves 16 free, so 2¹⁶ = 65,536 addresses. Choose a range that no connected network uses. Overlapping ranges cannot be connected later, and changing the range means rebuilding.

**Step 2: cut it into subnets.** A **subnet** is a slice of the range that lives in exactly one AZ. A `/24` has 256 addresses, and AWS reserves 5 in each subnet, so 251 are usable. Create the same three layers in two or three AZs:

```text
VPC 10.0.0.0/16
                     AZ a                      AZ b
  public        10.0.0.0/24               10.0.1.0/24        load balancer, NAT gateway
  private app   10.0.10.0/24              10.0.11.0/24       API and worker containers
  private data  10.0.20.0/24              10.0.21.0/24       database
```

**Step 3: attach an internet gateway.** An **Internet Gateway (IGW)** is the VPC's door to the internet. Attaching it changes nothing until a route uses it.

**Step 4: write route tables.** A **route table** says where packets go, by destination. The most specific match wins.

```text
public subnets                          private app subnets
  10.0.0.0/16  -> local                   10.0.0.0/16  -> local
  0.0.0.0/0    -> internet gateway        0.0.0.0/0    -> NAT gateway in the same AZ
```

`local` means "inside this VPC". `0.0.0.0/0` means "everything else". **A subnet is public only because its route table sends `0.0.0.0/0` to an internet gateway.** There is no other "public" switch. A machine there also needs a public IP address to be reachable. The data subnets get only the `local` route.

**Step 5: give private machines a way out.** The API must call a card processor, but nobody outside may open a connection to the API's machine. A **NAT gateway** sits in a public subnet, accepts outgoing connections from private subnets and replaces the source address with its own public one. Replies come back through it. New connections from outside have no entry in its table and are dropped. Use one per AZ, so that losing one AZ doesn't cut the others off. (A newer regional variant spans several AZs as one resource.)

**Step 6: avoid the NAT for AWS services.** S3 has public addresses, so traffic from a private subnet to S3 would cross the NAT gateway, and you pay per gigabyte. A **VPC endpoint** gives a private path:

- A **gateway endpoint** exists for S3 and DynamoDB. It is a route table entry and costs nothing.
- An **interface endpoint** (also called PrivateLink) exists for most other services. It is a network interface with a private address in your subnet, billed per hour and per gigabyte.

**Step 7: filter the traffic.** There are two filters.

A **Security Group (SG)** is a firewall around a network interface: an instance, a container, a load balancer, a database. It only contains *allow* rules. A rule can name another security group instead of an address range:

```text
sg-alb   inbound 443   from 0.0.0.0/0
sg-api   inbound 8000  from sg-alb
sg-db    inbound 5432  from sg-api
```

Read the last line as "only things wearing the `sg-api` badge may open port 5432". When containers are replaced and get new addresses, the rule stays correct. That is why referencing groups is better than listing addresses.

A **Network ACL (NACL)** is a filter at the edge of a subnet, with numbered *allow* and *deny* rules, evaluated in order.

> **Security Group vs NACL is a guaranteed question.** SGs are stateful — return traffic is automatically allowed. NACLs are stateless — you must explicitly allow both directions, which is why people forget the ephemeral port range on the return path.

**Stateful** means the filter remembers connections. Follow one connection from the API to the database. The API's operating system picks a random high source port, called an **ephemeral port**:

```text
request   10.0.10.15:49152  ->  10.0.20.8:5432
reply     10.0.20.8:5432    ->  10.0.10.15:49152
```

The database's SG allows the request on 5432 and lets the reply out because it belongs to a known connection. A NACL on the data subnet sees two unrelated packets. It needs an inbound rule for 5432 *and* an outbound rule for ports 1024–65535. If the second is missing, the symptom is a connection **timeout**, not a refusal: the reply is dropped silently.

| | Security Group | NACL |
|---|---|---|
| Attached to | Network interface | Subnet |
| Rules | Allow only | Allow and deny |
| Connection tracking | Stateful | Stateless |
| Evaluation | All rules together | By number, first match wins |
| Typical use | The main tool, for every resource | Rare: block an address range for a whole subnet |

### 2.4 Load balancers and the front door

You have three API containers with changing addresses. Clients need one stable name, and a dead container must stop getting requests. A **load balancer** accepts the connections and spreads them over a **target group**, the list of current containers. It calls a **health check** path on each target and stops sending traffic to those that fail.

| Service | Works with | Choose it for |
|---|---|---|
| **ALB** (Application Load Balancer) | HTTP requests: routes by host and path, ends TLS | Web APIs; the default |
| **NLB** (Network Load Balancer) | TCP/UDP connections, doesn't read HTTP | Non-HTTP protocols, fixed IP addresses, very high connection rates |
| **API Gateway** | HTTP requests, one by one, managed | API in front of Lambda, with throttling, API keys and authorizers (functions that check the caller's token) built in; paid per request |

Three neighbours: **Route 53** is DNS (it maps `api.acme.ch` to the load balancer), **CloudFront** is a CDN (Content Delivery Network) that caches responses near the users, and **WAF** (Web Application Firewall) blocks malicious requests at the ALB, API Gateway or CloudFront.

⚠️ **A production detail that shows experience.** The ALB keeps connections to your containers open and reuses them. Its idle timeout is 60 seconds by default. Uvicorn closes idle connections after 5 seconds by default. Sometimes the container closes at the exact moment the ALB sends a request, and the client gets a random `502`. Fix: make the application's keep-alive longer than the load balancer's, for example `uvicorn app:app --timeout-keep-alive 75`.

### 2.5 Compute

The question is always the same: how much of the machine do you want to manage?

| Service | Model | Use |
|---|---|---|
| **EC2** (Elastic Compute Cloud) | Virtual machines | Full control, long-running, stateful software, special hardware |
| **ECS** (Elastic Container Service) | Runs containers for you | Long-running services without Kubernetes |
| **EKS** (Elastic Kubernetes Service) | Managed Kubernetes | When you need K8s specifically (see `week3_infra/07_kubernetes.md`) |
| **Lambda** | Functions | Event-driven, short work (30 minutes at most), spiky traffic |
| **Batch** | Job queue | Large batch compute |

**Fargate** is not a separate orchestrator. ECS and EKS decide *which* containers run; Fargate is one answer to *where* they run: on machines you never see. The alternative is a group of EC2 instances that you patch and size yourself.

The ECS vocabulary is short. A **task definition** is the recipe: image, CPU, memory, environment, role. A **task** is one running copy. A **service** keeps N tasks alive, replaces dead ones, registers them with the load balancer and performs rolling deployments.

**Lambda or containers?** Compare by traffic shape:

- Traffic that is irregular, or zero at night: Lambda. You pay nothing while nothing runs.
- Traffic that is steady all day: containers. One container serves many requests at the same time, while one Lambda environment serves one event at a time.
- Work over 30 minutes, long-lived connections, or strict **tail latency** (the slowest 1% of requests, called p99): containers.
- A small team with many small event handlers: Lambda, because there is no cluster to run.

💡 AWS now also documents **Lambda Web Functions**, which run a normal HTTP server and handle several requests per environment. It is a separate product from the classic event functions in this chapter. It is enough to know that it exists.

### 2.6 Storage

| Service | Type | Notes |
|---|---|---|
| **S3** (Simple Storage Service) | Object | 11 nines durability. Strongly consistent since December 2020. |
| **EBS** (Elastic Block Store) | Block | A virtual disk, normally attached to one EC2 instance in the same AZ (gp3 is the current default choice) |
| **EFS** (Elastic File System) | Network file system | Shared across many instances and AZs |

**Object storage** keeps whole values under a key: bucket plus key gives bytes plus metadata. There are no directories (the slash in `2026/12/r-1.pdf` is part of the name) and no partial update: changing one byte means writing a new object. **Block storage** behaves like a disk, so a database can use it.

**"11 nines"** is 99.999999999% durability per object per year. With 10 million objects, the expected loss is 10⁷ × 10⁻¹¹ = 0.0001 objects per year, or one object every 10,000 years. S3 reaches this by storing data redundantly across at least three AZs. Durability is not a backup: if your code deletes an object, S3 deletes it reliably. **Versioning** protects against that by keeping old versions.

**Strong consistency** means that a read after a successful write returns the new data. The old "S3 is eventually consistent" caveat is obsolete, and knowing that is a currency signal.

**Storage classes** trade storage price against access price: **Standard** for frequent use, **Infrequent Access (IA)** with cheaper storage plus a fee per read, **Glacier** classes for archives, where retrieval can take from milliseconds to hours depending on the class. A **lifecycle rule** moves or deletes objects by age: receipts go to IA after 30 days, to Glacier after a year, and are deleted after ten.

**Presigned URLs** solve a common backend problem. A client wants to upload a 200 MB file. Sending it through your API occupies a worker for minutes. Instead, the API signs a temporary permission and the client talks to S3 directly:

```python
import boto3

s3 = boto3.client("s3")


def upload_url(merchant_id: str, document_id: str) -> str:
    return s3.generate_presigned_url(
        "put_object",
        Params={"Bucket": "acme-prod-documents", "Key": f"{merchant_id}/{document_id}.pdf"},
        ExpiresIn=300,
    )
```

`generate_presigned_url` makes no network call. It signs the request with the caller's credentials and returns a URL that works for 300 seconds for this one key and this one operation. Build the key from the *authenticated* merchant ID, never from client input. Otherwise one merchant can overwrite another's files.

New buckets are private and encrypted by default. "Public bucket" incidents come from someone turning that protection off.

### 2.7 Database

**RDS** (Relational Database Service) runs PostgreSQL, MySQL and others on managed machines: AWS does backups, patching and failover, and you do schema, queries and sizing.

- **Multi-AZ** keeps a synchronous standby in another AZ. If the primary fails, AWS points the DNS name at the standby, typically within one to two minutes. The classic standby **does not serve reads**. It exists for availability.
- **Read replicas** are asynchronous copies that do serve reads, with lag. They exist for read scaling.

Mixing up these two is a common interview error. Your application must also reconnect after a failover: open connections die, and pools must discard them.

**Aurora** is AWS's own engine, compatible with PostgreSQL or MySQL, with compute separated from storage. The storage layer keeps six copies across three AZs and confirms a write when four have it. Replicas (up to 15) read the same storage, so their lag is usually small and one of them can take over quickly. The price: AWS-only, and costs that are harder to predict.

**DynamoDB** is a managed key-value and document database. You give each item a **partition key**, whose hash decides which server stores it, and optionally a **sort key**, which orders items within the same partition key.

```text
partition key           sort key                    attributes
MERCHANT#42             PAYMENT#2026-12-22#p-1      amount_minor=1250 currency=CHF
MERCHANT#42             PAYMENT#2026-12-22#p-2      amount_minor=900  currency=CHF
```

"Payments of merchant 42 on 22 December" is one fast query. "All payments over CHF 1,000" needs a scan of the whole table, or a second index designed in advance (a **global secondary index**). The rule: with DynamoDB you design the table from the list of queries, not from the entities. Reads are eventually consistent unless you ask for `ConsistentRead`. A **conditional write** ("insert only if this key doesn't exist") is the building block for idempotency (§4.5). A single very busy key is a **hot partition** and gets throttled even if the table has spare capacity.

Choose DynamoDB for known access patterns by key at any scale and from Lambda. Choose PostgreSQL when you need joins, ad-hoc queries or constraints across rows, which is the usual case for a ledger.

One line each for the rest: **ElastiCache** is managed Valkey, Redis or Memcached (in-memory cache); **Redshift** is a data warehouse for analytics; **DocumentDB** is MongoDB-compatible; **Neptune** is a graph database; **Timestream** stores time series.

### 2.8 Integration — the important cluster for your work

A payment is captured. Now the receipt must be sent, the ledger updated and fraud scoring informed. If the API calls all three directly, the customer waits for all three, and one broken service breaks the payment. Put a message between them, and each can be slow or down without hurting the others.

The services differ in one question: **what happens to a message after somebody has read it?**

| Service | Model | Key property |
|---|---|---|
| **SQS** (Simple Queue Service) | Queue: one message, one worker | At-least-once; a message is deleted after processing. Details in §2.9 |
| **SNS** (Simple Notification Service) | Pub/sub: one message, all subscribers | Pushes a copy to each subscriber; stores nothing for later |
| **EventBridge** | Event bus | Routes by the content of the event; sources include AWS services and external SaaS (software as a service) products |
| **Kinesis Data Streams** | Stream: an ordered log | Records stay for a retention time; many consumers read independently and can replay |
| **Step Functions** | Orchestration | Calls steps in order, with retries and error handling (§5) |
| **MQ / MSK** | Managed ActiveMQ and RabbitMQ / Kafka | When you need those protocols |
| **IoT Core** | Device messaging | MQTT broker, device shadows, rules engine |

**At-least-once** means every message is delivered, sometimes more than once. **Pub/sub** (publish/subscribe) means the sender doesn't know the receivers.

**EventBridge by example.** A rule contains a pattern, and matching events go to the rule's targets:

```json
{
  "source": ["payments.api"],
  "detail-type": ["PaymentCaptured"],
  "detail": { "amount_minor": [{ "numeric": [">", 100000] }] }
}
```

This rule selects captured payments above CHF 1,000.00. The producer doesn't know that the rule exists. SNS can also filter, but EventBridge has richer patterns, more target types, archives with replay and a schema registry (a catalogue of event formats). SNS has higher throughput and lower latency for plain fan-out.

**Kinesis by example.** A stream has **shards**. Each record carries a partition key, and records with the same key go to the same shard, in order. One shard accepts 1 MB or 1,000 records per second and delivers 2 MB per second. So 5,000 terminal events per second of 0.5 KB need max(5,000 / 1,000, 2.5 MB / 1 MB) = 5 shards. Each consumer keeps its own position, so a new fraud service can start from the oldest retained record. Retention is 24 hours by default and up to 365 days. An on-demand mode manages the shards for you.

**IoT Core.** Terminals hold an MQTT connection and publish to topics such as `terminals/T-100/transactions`. A **rule** is an SQL-like statement that selects messages and sends them to Lambda, SQS or another service. A **device shadow** is a stored JSON document with the last reported and the desired state of a device, readable while the device is offline. IoT Core supports MQTT QoS 0 and 1, not QoS 2, so duplicates are possible and handlers must be idempotent. The full terminal story is in `tooling/05_mqtt.md` §8.

**The classic pattern: SNS → multiple SQS queues.** Fan-out with per-consumer buffering and independent retry. **Know this one** — it's the most-asked AWS integration question.

```text
                             +--> SQS receipts --> receipt worker     (own DLQ)
payment API --> SNS topic ---+--> SQS ledger   --> ledger worker      (own DLQ)
                             +--> SQS fraud    --> fraud worker       (own DLQ)
```

Why not one queue with three consumers? They would compete, and each message would reach only one of them. Why not SNS alone? If the fraud service receives messages over HTTP and is down for an hour, SNS by default retries three times, 20 seconds apart, and then discards the message. With a queue in between, messages wait for days. Each consumer has its own speed, retries and DLQ. Adding a fourth consumer changes nothing in the API. One permission is easy to forget: each queue needs a policy that lets the topic send to it.

**SQS vs Kinesis** — the other most-asked:

> "SQS is a queue: a message is consumed once and deleted, consumers compete, and scaling is just adding consumers. Kinesis is a *stream*: records persist for a retention window, multiple independent consumers each read at their own offset, and ordering is guaranteed within a shard. So I use SQS for work distribution and Kinesis when I need replay, multiple independent consumers, or strict ordering by partition key."

### 2.9 SQS in depth — the mechanics behind every queue question

A worker takes a message and crashes before finishing. If the queue had deleted the message when it handed it over, the payment would be lost. So SQS doesn't delete on receive.

- **Receive doesn't remove.** A received message becomes **invisible** for the **visibility timeout** (default 30 s, maximum 12 hours). The consumer must **delete** it after processing. If it doesn't delete in time, the message becomes visible again and another consumer receives it.

```text
visibility timeout = 30 s, the job takes 40 s

t=0    worker A receives m1            m1 invisible until t=30
t=30   timeout expires                 m1 visible again
t=31   worker B receives m1            both workers now process m1
t=40   A finishes and deletes          A's receipt handle is old; the delete may not work
t=61   B's timeout expires too         m1 visible again: worker C can receive it
t=71   B finishes and deletes          same problem as A; the job has run at least twice
```

A **receipt handle** is the ticket for one particular receive, and you delete with the ticket, not with the message ID. With a timeout that is always too short, this repeats until the message reaches its DLQ, although every run succeeded. Two fixes: set the timeout above your worst-case processing time, or extend it while working (`ChangeMessageVisibility`, called as a heartbeat). Make the handler idempotent anyway, because a crash after the work and before the delete produces the same duplicate.

- **Dead-letter queues.** A message that always fails is a **poison message**. A **redrive policy** with `maxReceiveCount` (e.g. 5) moves a message to a DLQ when it has been received 5 times without being deleted. After fixing the bug, **DLQ redrive** moves the messages back to the source queue. Alarm on DLQ depth > 0.
- **Long polling** (`WaitTimeSeconds` up to 20) waits for messages instead of returning empty immediately: fewer empty receives, lower cost and latency.
- **Retention** is 1 minute to 14 days (default 4 days). **Message size** is up to 1 MiB (raised from 256 KiB in August 2025). For bigger payloads, store the data in S3 and send the key.
- **Standard vs FIFO** (first in, first out). Standard queues have nearly unlimited throughput, at-least-once delivery and best-effort ordering. FIFO queues guarantee order **within a message group** (`MessageGroupId`, e.g. per merchant): while one message of a group is in flight, the rest of that group waits, and other groups continue. They also drop duplicates sent with the same **deduplication ID** within 5 minutes. The default FIFO limit is 300 API calls per second per action, or 3,000 messages with batches of 10. A high-throughput mode raises it a lot.

AWS calls the FIFO behaviour "exactly-once processing", but it covers duplicate *sends*. A consumer that crashes before deleting still gets the message again, so idempotent handlers remain mandatory.

A minimal consumer:

```python
import json
from typing import Any

import boto3

sqs = boto3.client("sqs")


def process(payment: dict[str, Any]) -> None:
    print("processing", payment["payment_id"])


def run(queue_url: str) -> None:
    while True:
        response = sqs.receive_message(
            QueueUrl=queue_url, MaxNumberOfMessages=10, WaitTimeSeconds=20
        )
        for message in response.get("Messages", []):
            process(json.loads(message["Body"]))
            sqs.delete_message(QueueUrl=queue_url, ReceiptHandle=message["ReceiptHandle"])
```

The order is the point: process first, delete second. If `process` raises, the message stays and comes back. `response.get("Messages", [])` is needed because the key is missing when nothing arrived. In production, add error handling per message, so that one bad message doesn't stop the loop, and a graceful stop on `SIGTERM`.

**What to monitor:** `ApproximateAgeOfOldestMessage` (are we falling behind?) is a better alarm than queue length, and the DLQ's `ApproximateNumberOfMessagesVisible` should be 0.

### 2.10 Observability & ops

At 3 a.m. somebody says "payments are slow". Four questions, four tools:

| Question | Service | What it holds |
|---|---|---|
| How many, how slow, how many errors? | **CloudWatch Metrics** and **Alarms** | Numbers over time; an alarm notifies when a threshold is crossed |
| What exactly happened in this request? | **CloudWatch Logs** | Text or JSON lines, searchable with Logs Insights |
| Where did the time go across services? | **X-Ray** (distributed tracing) | One tree of timed calls per request; new code usually sends traces with OpenTelemetry |
| Who changed this security group? | **CloudTrail** | API audit log — *who did what*, from where, when |

A Logs Insights query, for JSON logs with a `duration_ms` field:

```text
fields @timestamp, payment_id, duration_ms
| filter duration_ms > 1000
| sort duration_ms desc
| limit 20
```

It reads top to bottom: choose fields, keep slow requests, sort, take 20. This works well only if you log JSON with a request ID in every line. Two habits: set a **retention** on every log group (the default is to keep logs forever and pay forever), and alarm on symptoms the user feels (error rate, p99 latency, message age) before causes (CPU).

Configuration and secrets: **Systems Manager Parameter Store** holds configuration values and encrypted strings. **Secrets Manager** holds secrets, costs a small fee per secret, and can **rotate** them automatically. **AWS Config** records resource configurations over time and checks them against rules (compliance).

### 2.11 The cost model

You pay for four things: compute time, stored gigabytes, requests, and data transfer. Beginners forget the last one. Traffic into AWS is free. Traffic out to the internet, between AZs and through NAT gateways costs money.

A worked month for a small API, with us-east-1 list prices (approximate; Zurich is more expensive, so use the AWS Pricing Calculator for a real estimate):

```text
2 Fargate tasks, 0.5 vCPU + 1 GB each    730 h x (1 x $0.0405 + 2 x $0.0044)   ~ $36
Application Load Balancer                730 h x $0.0225, plus usage           ~ $16+
2 NAT gateways                           2 x 730 h x $0.045                    ~ $66
NAT data processing                      500 GB x $0.045                       ~ $23
Public IPv4 addresses (4: 2 NAT, 2 ALB)  4 x 730 h x $0.005                    ~ $15
```

The two NAT gateways cost almost twice as much as the containers. This is the typical surprise on a small AWS bill, and the reason for the free S3 gateway endpoint in §2.3.

The same thinking for Lambda, 10 million requests of 200 ms with 512 MB:

```text
requests   10 M x $0.20 per million                         =  $2.00
compute    10 M x 0.2 s x 0.5 GB = 1,000,000 GB-seconds
           1,000,000 x $0.0000166667                        = $16.67
```

About $19, with nothing to pay at night. At 50 times the traffic it is over $900, and containers win.

How to reduce cost, in the usual order: delete what nobody uses, right-size, add lifecycle rules and log retention, then commit to a **Savings Plan** (a discount for promising a certain hourly spend for one or three years). **Spot** instances are spare EC2 capacity at a large discount that AWS can take back with two minutes' notice, which suits batch workers whose messages return to the queue. Tag every resource with owner and environment, because you can't reduce what you can't attribute. Set an **AWS Budgets** alert on the first day of any account.

### 2.12 The section in one minute

A Region contains isolated AZs; production means at least two AZs. A subnet is public only because its route table points to an internet gateway; private subnets go out through NAT and reach S3 through a free gateway endpoint. Security groups are stateful and allow-only; NACLs are stateless and per subnet. ALB for HTTP, NLB for TCP. Lambda for spiky events, Fargate for steady services. Multi-AZ is for availability, read replicas are for reads. SQS distributes work, SNS copies to all, EventBridge routes by content, Kinesis keeps an ordered log for replay. SQS deletes only when you say so, so consumers must be idempotent. CloudTrail tells who, CloudWatch tells how much, traces tell where.

---

## 3. Security — "security principles" was on their list

### 3.1 IAM: who may do what

An attacker finds an access key in a public Git repository. What can they do with it, and for how long? **IAM** (Identity and Access Management) decides both. Every API call (§2.2) is checked by IAM before the service acts.

- A **user** is a permanent identity with long-lived credentials. Avoid it for workloads. People should log in through single sign-on (IAM Identity Center) with a second factor.
- A **role** is an identity without its own password or key. Someone or something **assumes** it and gets temporary credentials that expire after some hours at most. **A role is the correct answer to almost every access question.**
- A **policy** is a JSON document with permissions. An **identity-based** policy is attached to a user or role. A **resource-based** policy is attached to the resource itself, such as a bucket or queue, and names who may use it.

How does a workload get its role?

| Workload | Mechanism |
|---|---|
| EC2 | **Instance profile**: a container for the role, attached to the instance. The SDK asks a local metadata address for credentials (require version 2 of that service, **IMDSv2**, which blocks simple request-forgery attacks) |
| Lambda | **Execution role**, set on the function |
| ECS task | **Task role**, set in the task definition |
| EKS pod | **IRSA** (IAM Roles for Service Accounts) or the newer EKS Pod Identity: each Kubernetes service account maps to a role |
| GitHub Actions | **OIDC** (OpenID Connect): GitHub signs a token that says which repository runs, and AWS exchanges it for role credentials |

In every row, the SDK finds and renews the credentials. Your code contains no key.

### 3.2 A policy read line by line

The receipt worker reads one queue and writes PDFs to one bucket:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "ReadQueue",
      "Effect": "Allow",
      "Action": ["sqs:ReceiveMessage", "sqs:DeleteMessage", "sqs:GetQueueAttributes"],
      "Resource": "arn:aws:sqs:eu-central-2:111122223333:receipts"
    },
    {
      "Sid": "WriteReceipts",
      "Effect": "Allow",
      "Action": "s3:PutObject",
      "Resource": "arn:aws:s3:::acme-prod-receipts/*"
    },
    {
      "Sid": "TlsOnly",
      "Effect": "Deny",
      "Action": "s3:*",
      "Resource": "*",
      "Condition": { "Bool": { "aws:SecureTransport": "false" } }
    }
  ]
}
```

- `Version` is the version of the policy *language*, not of your document. Always write `2012-10-17`. The older version lacks features such as policy variables.
- `Statement` is a list of independent rules. `Sid` is an optional label.
- `Effect` is `Allow` or `Deny`.
- `Action` lists API operations as `service:Operation`. `sqs:*` would include `sqs:DeleteQueue`, which this worker never needs.
- `Resource` lists ARNs. For S3, `bucket` and `bucket/*` are different things: `s3:ListBucket` acts on the bucket, and `s3:GetObject` and `s3:PutObject` act on the objects. A wrong choice here is a frequent cause of `AccessDenied`.
- `Condition` limits the statement. This one says: deny if the request did not use TLS.

A role has a second document, the **trust policy**, which says who may assume it:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Principal": { "Service": "ecs-tasks.amazonaws.com" },
      "Action": "sts:AssumeRole"
    }
  ]
}
```

`Principal` is *who*. **STS** (Security Token Service) issues the temporary credentials. Remember the pair: the trust policy says who may wear the badge, the permission policy says which doors it opens.

### 3.3 How a request is evaluated

**Policy evaluation order — worth stating precisely:**

1. **Explicit Deny** always wins, in any policy.
2. Otherwise, an **Allow** in an applicable policy grants access, if no ceiling blocks it.
3. **Implicit deny** by default if nothing allows.

A **ceiling** is a policy that grants nothing but limits what others can grant. A **Service Control Policy (SCP)** is set by the organisation for whole accounts. A **permissions boundary** is set on one role or user. The action must be allowed by the ceiling *and* granted by a normal policy.

Within one account, an Allow in either the identity policy or the resource policy is normally enough. **Across accounts, both sides must allow it**: the caller's account lets its role go out, and the resource's account lets it in. Two exceptions inside one account: a KMS key's own policy must permit access (directly, or by delegating to IAM), and a role's trust policy must permit assuming it.

The lab in §7.2 implements these rules in 60 lines of Python.

**Debugging `AccessDenied`:** read the message. It names the principal, the action and the resource, and often the type of policy that denied. Check in this order: is the principal the role you expected (`aws sts get-caller-identity` prints it)? Is the action spelled as in the message? Does the ARN match, including `/*`? Is there an SCP or a bucket policy? For encrypted objects, does the role also have `kms:Decrypt`?

### 3.4 Encryption and secrets

**KMS** (Key Management Service) stores encryption keys that never leave it in plaintext. Services such as S3 and RDS ask KMS for a data key, encrypt your data with it, and store the encrypted data key next to the data. To read, they ask KMS to decrypt that data key, and KMS checks the caller's permission. So a stolen disk is useless, and access to the key is a second lock with its own audit trail. A **customer-managed key** lets you write the key policy yourself and disable the key. Details are in `week7_security_design/03_secrets_crypto_cloud.md` §2.

Where should a database password live? Compare honestly:

| Place | Problem |
|---|---|
| In code or image | Everyone with the repository or image has it, forever |
| Plain environment variable | Visible in the console, in `docker inspect`, in crash reports that dump the environment |
| ECS or Lambda injects it from Secrets Manager as an environment variable | Not in code; still visible to anything that reads the process environment, and not updated until restart. A common, accepted compromise |
| The application reads Secrets Manager at start-up and caches it | Best control and supports rotation; needs a little code |
| No password: IAM authentication or RDS-managed rotation | Best where it is supported |

> 🎯 **"What are your cloud security principles?"**
>
> "**Least privilege, enforced by roles rather than long-lived keys.** The single most important practice is that no workload has an access key — EC2 uses an instance profile, Lambda uses an execution role, EKS uses IRSA. Every credential is temporary and automatically rotated. Leaked static keys are one of the most common causes of cloud breaches.
>
> **Defence in depth on the network.** Private subnets for anything that doesn't need inbound internet, egress via NAT, security groups that reference *other security groups* rather than CIDR ranges, and VPC endpoints so S3 traffic never leaves the AWS network.
>
> **Encryption everywhere** — at rest with KMS and customer-managed keys where the compliance story requires it, in transit with TLS enforced by bucket policy and ALB configuration. In payments this isn't optional.
>
> **Secrets in Secrets Manager, never in code or images.** I prefer to fetch them at run time, because environment variables leak into logs, crash dumps, and `docker inspect`.
>
> **Auditability** — CloudTrail on, in a separate account that the workload accounts can't write to, so an attacker who compromises the workload can't erase the trail.
>
> And organisationally: **separate AWS accounts per environment** with SCPs, so a mistake in dev cannot reach production. That's a stronger boundary than any IAM policy within one account."

That answer is a genuine 4/4. It has principle, mechanism, and reasoning.

One sentence completes it, the **shared responsibility model**: AWS secures the buildings, hardware and managed software; you secure your configuration, identities, data and code. Most incidents happen on your side of that line.

---

## 4. Lambda specifics — your daily reality, so know the edges

### 4.1 What happens when an event arrives

You upload a function and set memory and a timeout. When an event arrives, Lambda needs an **execution environment**: a small isolated virtual machine with your code and the Python runtime.

```text
first event:   [create environment][start Python][run module code][handler]     cold
next event:                                                        [handler]     warm
idle for a while: AWS removes the environment
```

**One environment handles one event at a time.** If three events arrive together, Lambda needs three environments. This rule explains most of this section.

Memory is the only size setting: CPU grows with it, up to one full vCPU at 1,769 MB. A CPU-bound function can become faster *and* not more expensive with more memory, because you pay memory × time.

### 4.2 Cold starts

Container init + runtime init + your handler's module-level code. Typically this costs from about 100 ms to over a second, mostly depending on what you import. Every **scale-up** has cold starts, not only the first request of the day.

| Mitigation | What it does | Cost or limit |
|---|---|---|
| Smaller package, fewer and lazier imports | Shortens your part of the init | Work; do this first |
| More memory | More CPU during init | Price per millisecond rises |
| **SnapStart** | Takes a snapshot after init and restores it for new environments | Python 3.12 and later, published versions only; not together with provisioned concurrency. Values created during init (random seeds, connections) are copied to every environment, so create them again after restore |
| **Provisioned concurrency** | Keeps N environments initialised | You pay while they wait; event N+1 can still be cold |

VPC-attached Lambdas were historically much worse. AWS now prepares shared network interfaces when you configure the function (the "Hyperplane" change), which largely fixed that.

**Init code runs once per environment**, not per invocation. **Create your database client and boto3 clients at module level** so they're reused. Creating them inside the handler repeats the TLS handshake and login for every event. Doing this wrong is one of the most common Lambda performance bugs. The other side: module-level *data* also survives between events, so never keep one customer's data in a global variable.

### 4.3 Concurrency

**Concurrency** is the number of events in progress at one moment:

```text
concurrency = events per second x average duration in seconds
200 events/s x 0.25 s = 50 environments
200 events/s x 2 s    = 400 environments     (a slow downstream multiplies concurrency by 8)
```

- The **account limit** is 1,000 per Region by default (new accounts start lower), shared by all functions, and can be raised.
- **Reserved concurrency** gives one function a fixed part. It is a guarantee *and* a cap. Use it so that a batch import can't take all capacity from payments, or to protect a small database.
- **Provisioned concurrency** keeps environments warm (§4.2).

Above the limit, Lambda **throttles**: a synchronous caller gets HTTP 429, and asynchronous events and queue messages are retried later.

### 4.4 Who calls the function decides who retries

| Invocation | Example | On an error |
|---|---|---|
| **Synchronous** | API Gateway, direct call | The caller gets the error; nobody retries for you |
| **Asynchronous** | S3 event, SNS, EventBridge | Lambda **retries twice**, then sends the event to a DLQ or the (better) **on-failure destination**, which also records the error |
| **From a queue** | SQS | The message becomes visible again after its visibility timeout; `maxReceiveCount` sends it to the queue's DLQ |
| **From a stream** | Kinesis, DynamoDB Streams | The batch is retried until it succeeds or the record expires; **one poison record blocks the whole shard** |

Why does the stream block? A shard promises order, and skipping a record would break it. You decide when to give up: set a maximum number of retries or a maximum record age, turn on *bisect batch on error* (split the failed batch to isolate the bad record), and set an on-failure destination.

For SQS, AWS recommends a visibility timeout of at least six times the function timeout. Otherwise a throttled or retried batch can reappear while it is still being processed.

### 4.5 An idempotent handler

**Idempotency is mandatory.** At-least-once delivery plus automatic retries means your handler *will* see duplicates. **This is the single most important thing to say about Lambda and payments.**

```python
import json
import logging
import os
from typing import Any

import boto3
from botocore.exceptions import ClientError

logger = logging.getLogger()
logger.setLevel(logging.INFO)

# Module level: runs once per execution environment, then is reused.
table = boto3.resource("dynamodb").Table(os.environ["LEDGER_TABLE"])


def record_payment(payment: dict[str, Any]) -> bool:
    """Write the payment once. Return False if it was already there."""
    try:
        table.put_item(
            Item={
                "payment_id": payment["payment_id"],
                "amount_minor": payment["amount_minor"],
                "currency": payment["currency"],
            },
            ConditionExpression="attribute_not_exists(payment_id)",
        )
    except ClientError as error:
        if error.response["Error"]["Code"] == "ConditionalCheckFailedException":
            return False
        raise
    return True


def handler(event: dict[str, Any], context: object) -> dict[str, Any]:
    failures: list[dict[str, str]] = []
    for record in event["Records"]:
        try:
            created = record_payment(json.loads(record["body"]))
            logger.info("message=%s created=%s", record["messageId"], created)
        except Exception:
            logger.exception("message=%s failed", record["messageId"])
            failures.append({"itemIdentifier": record["messageId"]})
    return {"batchItemFailures": failures}
```

- `handler(event, context)` is the function Lambda calls. For an SQS trigger, `event["Records"]` is a batch of messages. `context` holds data such as the remaining time.
- `ConditionExpression="attribute_not_exists(payment_id)"` makes DynamoDB check and write in one atomic step. If two environments process the same message at the same time, exactly one write succeeds. A separate "read, then write" would let both pass.
- A duplicate is not an error. The function returns `False`, and the message counts as done.
- `batchItemFailures` tells Lambda which messages to keep. It works only if `ReportBatchItemFailures` is enabled on the trigger. Without that setting the return value is ignored, and the failed message would be **deleted**. Without per-message handling, one bad message makes the whole batch of ten come back.

This works because the business effect *is* the conditional write. If the effect is a call to a card processor, send the processor an idempotency key as well (`domain/01_card_payments.md` §10b).

### 4.6 Connection management

Every warm environment holds its own database connection. With 400 environments (§4.3), PostgreSQL needs 400 connections. Its default maximum is 100, and each connection is a server process that uses memory. The result is `FATAL: sorry, too many clients already`, exactly during your traffic peak.

A connection pool *inside* the function doesn't help, because each environment processes one event at a time and needs only one connection. The pool must be outside: **RDS Proxy** or PgBouncer keeps a small set of database connections and lends them to many clients per transaction (`week1_databases/06_scaling.md`). Reserved concurrency is the second protection: it limits how many environments can exist.

### 4.7 The limits

- **Timeout**: 3 seconds by default, **at most 30 minutes** (1,800 s). The maximum was 15 minutes for years, and many articles and interviewers still say 15. Say: "it was 15 minutes, the documentation now says 30". Callers may give up earlier: API Gateway waits 29 seconds by default.
- **Memory** 128 MB to 10,240 MB; `/tmp` from 512 MB to 10 GB.
- **Payload** 6 MB synchronous, 1 MB asynchronous (raised from 256 KB in October 2025). For more, pass an S3 key.
- **Package** 250 MB unzipped, or a container image up to 10 GB.

### 4.8 The section in one minute

One environment handles one event at a time, so concurrency = rate × duration. Cold starts come from creating environments; reduce imports first, then SnapStart or provisioned concurrency. Clients go at module level. Synchronous callers retry themselves, asynchronous events are retried twice, SQS messages reappear, and a poison record blocks a stream shard until you limit retries. Duplicates are certain, so make the write conditional. Many environments exhaust database connections, so put RDS Proxy between them and cap concurrency.

---

## 5. Step Functions and the Saga pattern

### 5.1 The problem: money moved, the ledger didn't

A capture has two steps in two systems: the acquirer takes the money, and your ledger records it. The first succeeds, then the ledger write fails. One database transaction can't cover both, because the acquirer is not your database.

**2PC (two-phase commit)** is the classical solution: a coordinator asks all participants to prepare, and then tells all of them to commit. If the coordinator dies in between, the participants wait with locks held. External payment providers don't offer it anyway.

A **saga** accepts that each step commits on its own. For each step you define a **compensating action** that undoes its business effect. If a later step fails, you run the compensations in reverse order. The price: for a moment, others can see the intermediate state. So give it a name, such as `CAPTURED_PENDING_LEDGER`.

### 5.2 The same saga as a state machine

You could write this as code in one Lambda. But if that Lambda dies between the steps, who remembers where it was? **Step Functions** stores the position after each step. You describe the workflow in JSON, in the **Amazon States Language**:

```json
{
  "StartAt": "CapturePayment",
  "States": {
    "CapturePayment": {
      "Type": "Task",
      "Resource": "arn:aws:lambda:eu-central-2:111122223333:function:capture",
      "TimeoutSeconds": 20,
      "Retry": [
        {
          "ErrorEquals": ["AcquirerUnavailable"],
          "IntervalSeconds": 2,
          "MaxAttempts": 3,
          "BackoffRate": 2,
          "JitterStrategy": "FULL"
        }
      ],
      "Next": "WriteLedger"
    },
    "WriteLedger": {
      "Type": "Task",
      "Resource": "arn:aws:lambda:eu-central-2:111122223333:function:write-ledger",
      "Retry": [{ "ErrorEquals": ["States.TaskFailed"], "MaxAttempts": 5 }],
      "Catch": [
        { "ErrorEquals": ["States.ALL"], "ResultPath": "$.error", "Next": "ReverseCapture" }
      ],
      "End": true
    },
    "ReverseCapture": {
      "Type": "Task",
      "Resource": "arn:aws:lambda:eu-central-2:111122223333:function:reverse",
      "Retry": [{ "ErrorEquals": ["States.ALL"], "MaxAttempts": 10 }],
      "Next": "PaymentFailed"
    },
    "PaymentFailed": { "Type": "Fail", "Error": "LedgerWriteFailed" }
  }
}
```

- `StartAt` names the first state. Each `Task` calls one function, and its output becomes the input of the state in `Next`.
- `Retry` handles temporary problems: after 2 s, then 4 s, then 8 s. `JitterStrategy: FULL` chooses a random wait up to that value, so that many executions don't retry together.
- `ErrorEquals` matches the error name, which for Python is the exception class name.
- `Catch` applies when the retries are used up. `ResultPath: "$.error"` adds the error to the input instead of replacing it, so `ReverseCapture` still knows the payment ID.
- `ReverseCapture` retries many times, because a compensation that fails leaves the inconsistent state. If it still fails, alarm a human.

⚠️ **A timeout is not a failure.** If `CapturePayment` times out, the money may have moved. Every step must accept an idempotency key, so that the retry returns the first result. When retries end with an unknown result, query the acquirer's status before deciding to compensate.

> "Step Functions is where I'd put multi-step workflows that need to be reliable. The value over chaining Lambdas manually is that retry, backoff, catch, and timeout are **declarative** rather than code, and the execution history is visible — when a payment flow fails at 3am, you see exactly which state it died in and with what input.
>
> For payments specifically it implements the **Saga pattern**. A distributed transaction across services can't be ACID, so instead each step has a **compensating action** — if the capture succeeds but the ledger write fails, the state machine invokes a reversal rather than leaving an inconsistent state. That's how you get correctness without 2PC, which would block on coordinator failure."

The wording is "I'd put" on purpose. Say "I put" only if you've used Step Functions at work (`career/02_knowledge_ownership.md` §7).

### 5.3 Standard or Express

| | **Standard** | **Express** |
|---|---|---|
| Maximum duration | 1 year | 5 minutes |
| Execution guarantee | Exactly-once workflow execution | At-least-once (asynchronous) or at-most-once (synchronous) |
| History | Full, in the console | Through CloudWatch Logs |
| Price | Per state transition | Per request and duration, far cheaper at high volume |

"Exactly-once" is about the workflow's own steps. A `Retry` still calls your function again, so the functions must be idempotent in both types. Use Standard for money movement and anything that waits for a human. Use Express for short, high-volume processing.

Lambda **durable functions** are a newer alternative: you write the workflow as ordinary code, and Lambda saves checkpoints after each step. They suit a workflow owned by one team in one language. Step Functions keeps the advantage of a visible diagram and direct integration with other AWS services.

---

## 6. Well-Architected Framework — six pillars

### 6.1 The six words and one practice each

The **Well-Architected Framework** is AWS's published checklist for reviewing a system. Naming its pillars is free credit: **Operational Excellence · Security · Reliability · Performance Efficiency · Cost Optimization · Sustainability.**

Have one concrete practice per pillar:

- **Operational excellence** — infrastructure as code, small deployments, a runbook for each alarm.
- **Security** — roles instead of keys, least privilege, encryption (§3).
- **Reliability** — multi-AZ by default, health checks, exponential backoff with jitter (retries wait longer each time, with a random part so clients don't retry together), circuit breakers (stop calling a service that keeps failing), chaos testing (break something on purpose to check the recovery).
- **Performance** — caching layers, the right storage class, async where synchronous isn't required.
- **Cost** — right-sizing, S3 lifecycle policies, Savings Plans, and **tagging discipline**, because you can't optimise cost you can't attribute.
- **Sustainability** — run less: switch off idle environments, use efficient processors such as Graviton (AWS's ARM chips), delete unneeded data.

### 6.2 A reference architecture for a Python API

This design uses containers, because it shows more parts than the serverless version. §7.4 has the serverless variant.

```text
client
  | HTTPS
Route 53 -> WAF -> ALB                    public subnets, AZ a + b
                    |
                    v
             ECS service "api"            private app subnets, one task or more per AZ
             FastAPI on Fargate  -------> Secrets Manager, S3 (through VPC endpoints)
                    |        \
                    |         \---------> card processor (through NAT gateway)
                    v
             RDS PostgreSQL               private data subnets, primary in a, standby in b
             payments + outbox
                    ^
                    | reads new outbox rows
             ECS service "relay" -------> SNS topic payments
                                            |
                                  +---------+---------+
                                  v                   v
                            SQS receipts         SQS webhooks        each with a DLQ
                                  v                   v
                            receipt worker       webhook worker
                                  v
                                 S3
```

### 6.3 One request, step by step

A shop sends `POST /payments` with the header `Idempotency-Key: k-81`.

1. **DNS.** The client asks for `api.acme.ch`. Route 53 returns the addresses of the ALB, one or more per AZ.
2. **TLS and filtering.** The client connects to the ALB on 443. The ALB holds the certificate, and WAF checks the request against its rules.
3. **Routing.** The ALB matches the path, picks a healthy task and forwards the request. `sg-api` accepts it because it comes from `sg-alb`.
4. **Authentication and validation.** FastAPI checks the token and the body. The database password was read from Secrets Manager at start-up, using the task role.
5. **First transaction.** The API inserts a payment row with state `PENDING` and the unique key `(merchant_id, k-81)`. A repeat of the same request hits the unique constraint, and the API returns the stored result instead of charging again.
6. **External call, outside the transaction.** The API calls the card processor through the NAT gateway, with a timeout and with its own idempotency key. No database transaction is open while waiting.
7. **Second transaction.** The API sets the state to `AUTHORIZED` and inserts an event into the **outbox** table in the *same* transaction. Commit waits for the standby in AZ b.
8. **Response.** The client gets `201`. Receipts and webhooks have not happened yet, and that is intended.
9. **Relay.** The relay reads new outbox rows, publishes them to SNS and marks them as sent. SNS copies each event to both queues.
10. **Workers.** The receipt worker writes a PDF to S3 and then deletes its message. The webhook worker calls the shop's URL, and retries through the visibility timeout if the shop is down.

Why the outbox instead of publishing directly in step 7? If the process dies between "commit" and "publish", the event is lost. In one transaction, both exist or neither does (`foundations/06_distributed_systems.md` §5.3).

### 6.4 What happens when something fails

| Failure | What the system does | What the client sees |
|---|---|---|
| An API task crashes | The health check fails, ALB stops routing to it, ECS starts a new task | A few failed requests; safe to retry because of the idempotency key |
| AZ a is lost | ALB uses tasks in AZ b; RDS promotes the standby | Errors for about one or two minutes during database failover |
| The processor times out in step 6 | Payment stays `PENDING`; a job asks the processor for the real status | "Pending", never a wrong "failed" |
| The webhook worker has a bug | Its messages go to its DLQ; an alarm fires; receipts continue | Nothing for payments |
| Traffic becomes ten times higher | ECS adds tasks; the queues absorb the asynchronous part; the database becomes the limit, so tasks × pool size must stay under its connection limit | Slightly slower responses |

💡 In an interview, don't stop after drawing the happy path. Choose one box, say "if this dies…", and walk the line. This is where the points are.

---

## 7. Today's work

### 7.1 The plan for the day

- [ ] **45 min** — Write your **own** system narrative (§1) covering Bold, Headcount365, and Guane. One paragraph each. Use the four parts of §1.2. This is the highest-value hour of the week.
- [ ] **30 min** — Record it. Under 60 seconds per system.
- [ ] **45 min** — Drill: SQS vs SNS vs EventBridge vs Kinesis; SG vs NACL; IAM evaluation order. Then do the two labs below.
- [ ] **60 min** — Write the security-principles answer (§3) from memory, then record it.
- [ ] **45 min** — Sketch on paper: a payment API on AWS. API Gateway → Lambda → RDS, with SQS for async work, DLQ, Step Functions for the multi-step flow, Secrets Manager, private subnets. **Be able to draw and narrate it in 5 minutes.** A model answer is in §7.4.
- [ ] **15 min** — Skim the AWS Well-Architected security and reliability pillars.

A skeleton for the narratives. Fill it only with things you did:

```text
At <company> I worked on <system>, which <purpose> for <users>.
<Input> arrives through <service>, <service> does <job>, and state lives in <store>.
We separated <A> from <B> because <reason>.
The hard part was <failure mode>; we handled it with <mechanism>, and I knew it worked because <evidence>.
```

### 7.2 Lab 1: write the IAM evaluation

**Goal:** make the rules of §3.3 so concrete that you can predict each answer. **Needs:** Python 3.10 or later, nothing else.

1. Save this as `iam_eval.py`.
2. Before running, write down your prediction for the six requests.
3. Run `python3 iam_eval.py`.

```python
"""A small model of IAM policy evaluation (same account, no conditions)."""
from fnmatch import fnmatchcase
from typing import Any

Policy = dict[str, Any]


def as_list(value: str | list[str]) -> list[str]:
    return [value] if isinstance(value, str) else value


def matches(statement: dict[str, Any], action: str, resource: str) -> bool:
    action_ok = any(
        fnmatchcase(action.lower(), pattern.lower()) for pattern in as_list(statement["Action"])
    )
    resource_ok = any(fnmatchcase(resource, pattern) for pattern in as_list(statement["Resource"]))
    return action_ok and resource_ok


def effects(policies: list[Policy], action: str, resource: str) -> set[str]:
    return {
        statement["Effect"]
        for policy in policies
        for statement in policy["Statement"]
        if matches(statement, action, resource)
    }


def evaluate(identity: list[Policy], scps: list[Policy], action: str, resource: str) -> str:
    identity_effects = effects(identity, action, resource)
    scp_effects = effects(scps, action, resource)
    if "Deny" in identity_effects | scp_effects:
        return "DENY  (explicit deny)"
    if "Allow" not in scp_effects:
        return "DENY  (outside the SCP ceiling)"
    if "Allow" not in identity_effects:
        return "DENY  (implicit: nothing allows it)"
    return "ALLOW"


BUCKET = "arn:aws:s3:::acme-prod-receipts"

role_policy: Policy = {
    "Statement": [
        {"Effect": "Allow", "Action": ["s3:GetObject", "s3:PutObject"], "Resource": f"{BUCKET}/*"},
        {"Effect": "Allow", "Action": "sqs:*", "Resource": "*"},
        {"Effect": "Deny", "Action": "s3:*", "Resource": f"{BUCKET}/locked/*"},
    ]
}
scp: Policy = {
    "Statement": [
        {"Effect": "Allow", "Action": "s3:*", "Resource": "*"},
        {"Effect": "Allow", "Action": "sqs:SendMessage", "Resource": "*"},
    ]
}

QUEUE = "arn:aws:sqs:eu-central-2:111122223333:payments"
requests: list[tuple[str, str]] = [
    ("s3:GetObject", f"{BUCKET}/2026/r-1.pdf"),
    ("s3:GetObject", f"{BUCKET}/locked/r-2.pdf"),
    ("s3:DeleteObject", f"{BUCKET}/2026/r-1.pdf"),
    ("s3:ListBucket", BUCKET),
    ("sqs:SendMessage", QUEUE),
    ("sqs:DeleteQueue", QUEUE),
]
for action, resource in requests:
    print(f"{action:16} {resource.split(':')[-1]:34} {evaluate([role_policy], [scp], action, resource)}")
```

`fnmatchcase` does the wildcard matching: `*` matches any text. `effects` collects the effect of every statement that matches. `evaluate` applies the rules in order: explicit deny, ceiling, grant.

Output:

```text
s3:GetObject     acme-prod-receipts/2026/r-1.pdf    ALLOW
s3:GetObject     acme-prod-receipts/locked/r-2.pdf  DENY  (explicit deny)
s3:DeleteObject  acme-prod-receipts/2026/r-1.pdf    DENY  (implicit: nothing allows it)
s3:ListBucket    acme-prod-receipts                 DENY  (implicit: nothing allows it)
sqs:SendMessage  payments                           ALLOW
sqs:DeleteQueue  payments                           DENY  (outside the SCP ceiling)
```

**What to conclude.** Line 2: the Allow on the whole bucket loses against the Deny. Line 6: the role grants `sqs:*`, but the SCP doesn't include `DeleteQueue`, and the ceiling wins. The SCP alone grants nothing: line 3 is inside the ceiling and still denied.

**Exercise.** Make line 4 pass with the smallest possible change, without touching the SCP.

<details markdown="1">
<summary><strong>Solution</strong></summary>

Add a statement to `role_policy`:

```python
{"Effect": "Allow", "Action": "s3:ListBucket", "Resource": BUCKET}
```

The resource is the bucket itself, without `/*`. Adding `s3:ListBucket` to the first statement does not work, because that statement's resource matches only objects.

</details>

The model leaves out conditions, resource policies, permissions boundaries and cross-account access. In a real account, the **IAM Policy Simulator** in the console answers the same question for real roles.

### 7.3 Lab 2: SQS, the DLQ and an idempotent handler, without an AWS account

**Goal:** see a message reappear, see it move to the DLQ, and see a duplicate do no harm. **Tool:** `moto`, a Python library that replaces the AWS API with an in-memory imitation. No request leaves your laptop. **Needs:** `uv` and internet access for the first download.

1. Make a folder. Save the handler from §4.5 as `handler.py`.
2. Save this next to it as `lab.py`:

```python
import json
import os
import time
from typing import Any

os.environ.update(
    AWS_ACCESS_KEY_ID="testing",
    AWS_SECRET_ACCESS_KEY="testing",
    AWS_DEFAULT_REGION="eu-central-2",
    LEDGER_TABLE="ledger",
)

import boto3
from moto import mock_aws


def receive(sqs: Any, url: str) -> list[dict[str, Any]]:
    response = sqs.receive_message(
        QueueUrl=url, MaxNumberOfMessages=10, MessageSystemAttributeNames=["ApproximateReceiveCount"]
    )
    return response.get("Messages", [])


def show(label: str, messages: list[dict[str, Any]]) -> None:
    counts = [message["Attributes"]["ApproximateReceiveCount"] for message in messages]
    print(f"{label:26} {len(messages)} message(s), receive count {counts}")


@mock_aws
def main() -> None:
    sqs = boto3.client("sqs")
    dlq_url = sqs.create_queue(QueueName="payments-dlq")["QueueUrl"]
    dlq_arn = sqs.get_queue_attributes(QueueUrl=dlq_url, AttributeNames=["QueueArn"])["Attributes"]["QueueArn"]
    url = sqs.create_queue(
        QueueName="payments",
        Attributes={
            "VisibilityTimeout": "1",
            "RedrivePolicy": json.dumps({"deadLetterTargetArn": dlq_arn, "maxReceiveCount": 2}),
        },
    )["QueueUrl"]
    body = json.dumps({"payment_id": "p-1", "amount_minor": 1250, "currency": "CHF"})
    sqs.send_message(QueueUrl=url, MessageBody=body)

    print("-- Part 1: visibility timeout and DLQ")
    show("first receive", receive(sqs, url))
    show("immediately again", receive(sqs, url))
    time.sleep(1.2)
    show("after the timeout", receive(sqs, url))
    time.sleep(1.2)
    show("after the second timeout", receive(sqs, url))
    print("in the dead-letter queue  ", len(receive(sqs, dlq_url)))

    print("-- Part 2: idempotent handler")
    table = boto3.resource("dynamodb").create_table(
        TableName="ledger",
        KeySchema=[{"AttributeName": "payment_id", "KeyType": "HASH"}],
        AttributeDefinitions=[{"AttributeName": "payment_id", "AttributeType": "S"}],
        BillingMode="PAY_PER_REQUEST",
    )
    from handler import handler

    good = {"messageId": "m-1", "body": body}
    broken = {"messageId": "m-2", "body": "not json"}
    print("first delivery ", handler({"Records": [good, broken]}, None))
    print("second delivery", handler({"Records": [good]}, None))
    print("rows in ledger ", table.scan()["Count"])


if __name__ == "__main__":
    main()
```

3. Run it (the quotes matter in zsh):

```bash
uv run --with 'moto[sqs,dynamodb]' python lab.py
```

`uv run --with X` runs the command in a temporary environment that contains X. boto3 comes with moto.

The fake credentials are set first, so a mistake can never reach a real account. `@mock_aws` activates the imitation for the duration of `main`. The import of `handler` is inside `main`, because the module creates its table object at import time.

Expected output (the log lines and traceback for `m-2` are left out):

```text
-- Part 1: visibility timeout and DLQ
first receive              1 message(s), receive count ['1']
immediately again          0 message(s), receive count []
after the timeout          1 message(s), receive count ['2']
after the second timeout   0 message(s), receive count []
in the dead-letter queue   1
-- Part 2: idempotent handler
first delivery  {'batchItemFailures': [{'itemIdentifier': 'm-2'}]}
second delivery {'batchItemFailures': []}
rows in ledger  1
```

**Read it.** The first receive hides the message for one second, so the second receive finds nothing. Nobody deleted it, so it returns with count 2. After two receives without a delete, the redrive policy (`maxReceiveCount: 2`) moves it to the DLQ instead of delivering it a third time. In part 2, the broken message is reported and the good one is stored. The second delivery of the good message succeeds and creates no second row.

**If it doesn't work:** `ModuleNotFoundError: handler` means the two files are not in the same folder. `KeyError: LEDGER_TABLE` means `handler` was imported before the environment was set. `zsh: no matches found` means the quotes are missing.

**Exercise.** Remove the `ConditionExpression` from the handler and run again. The row count is still 1. Why, and is the handler still correct?

<details markdown="1">
<summary><strong>Solution</strong></summary>

`put_item` replaces an item with the same key, so the count stays 1. The handler is now correct only while the duplicate has the same content. If the item had been updated in between (for example with a `refunded` flag), the late duplicate would silently overwrite it. An `amount += x` update would be counted twice. The condition makes "first write wins" explicit, and it also tells you that a duplicate arrived.

</details>

**Clean-up:** delete the folder. Nothing else was created.

### 7.4 The drawing exercise, with a model answer

Draw first, 10 minutes, then compare.

<details markdown="1">
<summary><strong>Model answer: serverless payment API</strong></summary>

```text
client -> API Gateway -> Lambda "create-payment" -> RDS Proxy -> RDS PostgreSQL (Multi-AZ)
             |                    |                               private subnets
        throttling,               +-> Step Functions "capture saga"
        authorizer                         capture -> write ledger -> done
                                              \-> on error: reverse, then fail
                                                        |
                                    success event -> SNS -> SQS receipts -> Lambda (DLQ)
                                                         -> SQS webhooks -> Lambda (DLQ)
Secrets Manager: database credentials      KMS: encryption keys      CloudWatch: logs, alarms
```

Narration, about two minutes:

"API Gateway authenticates and throttles. The create-payment function validates, stores the payment as pending with a unique idempotency key, and starts the state machine, using the payment ID as the execution name, so a repeat can't start a second one. It returns 202 with the payment ID, because capture can take longer than a client should wait.

The state machine captures and writes the ledger, with retries for temporary errors and a reversal as compensation. On success it publishes to SNS, which feeds one queue per consumer.

The functions run in private subnets. They reach RDS through RDS Proxy, because a peak would otherwise open hundreds of connections, and I cap their concurrency. Each function has its own role with only its actions.

Failure modes: duplicates are handled by the unique key and conditional writes; poison messages go to a DLQ with an alarm; an unknown capture result is resolved by asking the acquirer, not by guessing. If traffic became high and steady, I would move the API part to Fargate for cost and tail latency."

Check your drawing: is the database in a private subnet? Does every queue have a DLQ? Is there an answer to "the same request arrives twice"? Did you name one trade-off?

</details>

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
16. What makes a subnet public, and how does a machine in a private subnet reach the internet?
17. RDS Multi-AZ standby vs read replica: what is each for?
18. A function gets 300 events per second and runs 400 ms. How much concurrency does it need?
19. When would you choose Fargate over Lambda?
20. What are the most common surprises on a small AWS bill?

<details markdown="1">
<summary><strong>Answers</strong></summary>

**1.** Use the text in §1, corrected to what you did. Check that it has the four parts: purpose and input, path, one decision with its reason, failure modes.

**2.** SQS: a queue; each message goes to one worker and is deleted after processing. SNS: pub/sub; every subscriber gets a copy, nothing is kept. EventBridge: a bus that routes by event content to many target types. Kinesis: an ordered, retained log that several consumers read independently and can replay.

**3.** One SNS topic, three SQS queues subscribed to it, one consumer per queue, one DLQ per queue with `maxReceiveCount`, and a queue policy that lets the topic send. Each consumer has its own buffer, speed and retries. Alarm on each DLQ and on message age.

**4.** SG: attached to a network interface, stateful, allow rules only. NACL: attached to a subnet, stateless (you must allow the return traffic on ephemeral ports 1024–65535), allow and deny rules evaluated by number.

**5.** Explicit deny in any policy wins. Then the action must be inside the ceilings (SCP, permissions boundary) and allowed by an identity-based or resource-based policy. Otherwise implicit deny. Across accounts, both sides must allow.

**6.** Role credentials are temporary, issued and renewed automatically, and never stored in code. A leaked one expires within hours. An access key works until somebody notices and removes it. Roles also show in CloudTrail which workload acted.

**7.** Causes: a new environment for the first event or a scale-up; a large package; heavy imports and slow module-level code (also low memory, because CPU follows memory). Mitigations: smaller package and lazy imports, SnapStart, provisioned concurrency, more memory.

**8.** Delivery is at-least-once and Lambda retries: asynchronous events twice, SQS messages after the visibility timeout, stream batches repeatedly. A handler can also finish its work and die before confirming. So the same event will arrive again, and without idempotency a payment is booked twice.

**9.** The batch is retried until it succeeds or the record expires, and later records in that shard wait. Limit it with maximum retries or record age, bisect the batch on error, and send the failed record to an on-failure destination.

**10.** Each environment handles one event and holds its own connection. Hundreds of environments exceed PostgreSQL's connection limit. RDS Proxy shares a small set of database connections among them. Also cap concurrency.

**11.** A sequence of local transactions, each with a compensating action that runs if a later step fails. 2PC needs all participants to support it and holds locks while it waits, also when the coordinator dies. External payment providers don't take part in 2PC.

**12.** Operational excellence, security, reliability, performance efficiency, cost optimization, sustainability.

**13.** At 30 seconds the message becomes visible, a second worker takes it, and the job runs at least twice. The second worker is also too slow, so it can repeat until the message lands in the DLQ. Fix: a timeout above the worst case, or extend it during work with `ChangeMessageVisibility`. In both cases keep the handler idempotent.

**14.** `maxReceiveCount` is the number of receives without a delete after which SQS moves the message to the DLQ. Redrive moves messages from the DLQ back to the source queue after the bug is fixed.

**15.** Duplicate *sends* with the same deduplication ID within 5 minutes. A consumer that crashes after the work and before the delete gets the message again, and a producer that resends after 5 minutes creates a new message.

**16.** A route `0.0.0.0/0` to an internet gateway in its route table. A private subnet routes `0.0.0.0/0` to a NAT gateway in a public subnet. The NAT allows outgoing connections and their replies, and no new connections from outside.

**17.** The standby is a synchronous copy for failover and doesn't serve reads in the classic setup. A read replica is an asynchronous copy for read traffic, and it can lag.

**18.** 300 × 0.4 = 120 environments. Compare that with the database's connection limit.

**19.** Steady traffic, many concurrent requests per process, long-lived connections, work longer than 30 minutes, or strict tail latency. Lambda fits irregular traffic and small event handlers.

**20.** NAT gateways (hourly price plus per-gigabyte processing), data transfer to the internet and between AZs, public IPv4 addresses, logs kept forever, and forgotten test resources.

</details>

**Tomorrow: IaC — the explicit "novice level" gap.**
