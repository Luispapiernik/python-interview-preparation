# Week 3 Exam — Answer Key

> These were the 1/4 areas. Grade for *fluency with mechanism* — naming the tool isn't the answer; saying what it does and why is.

**How to use this key.** Finish the whole exam first. Then, for each question, compare your answer with the model, and give yourself the points in "Marking" one line at a time. Give a line its points only if you wrote or said the idea, not if you "would have known it". Half points are allowed. Where you lost points, read "Why" and the section named in "Re-read", and answer the question again aloud the next day.

---

## Section A (20 pts)

### A1 — Containers vs VMs (5 pts)

**Model answer.** "A virtual machine virtualises the *hardware*: a hypervisor gives each guest a virtual CPU, disk and network card, and the guest boots its own kernel. A container virtualises the *operating system*: it is a normal process on the host, and all containers share the host's kernel. Two kernel features make it look separate. **Namespaces** control what the process can *see*: its own process IDs, network interfaces, mounts, hostname and users. **Cgroups** control what it can *use*: how much CPU, memory and I/O. So containers are lighter and start faster, but the isolation is weaker, because a kernel exploit reaches the host."

**Why, step by step.**

1. The kernel is the program that talks to the hardware and separates processes. The question "whose kernel?" explains every other difference.
2. A VM has its own kernel, so it must boot, which takes seconds and memory. A container starts one process in new namespaces, so there is nothing to boot.
3. One shared kernel is also one shared attack surface. A VM guest must break the hypervisor as well.
4. A Linux program needs a Linux kernel. That is why Docker Desktop runs a hidden Linux VM on macOS and Windows.

**Marking.**

- 1 pt: VM = hardware, own kernel, hypervisor.
- 1 pt: container = operating system level, a process on the shared host kernel.
- 1 pt: namespaces = what it can see, with at least two examples.
- 1 pt: cgroups = what it can use, with at least two examples.
- 1 pt: one consequence in each direction (light and fast, but weaker isolation).

**Usual wrong answers.**

- "A container is a lightweight VM." It has no kernel of its own and no virtual hardware. This sentence costs you the first two points.
- "Cgroups isolate the network." Network isolation is a namespace. Cgroups only count and limit.

**Re-read:** `week3_infra/01_docker.md` §1.

### A2 — Image vs container (3 pts)

**Model answer.** "An image is an immutable template: a stack of read-only filesystem layers plus metadata such as the start command. A container is an instance of it: the same layers, one thin **writable layer** on top, and a process. Every write goes to the writable layer. That layer survives a stop and a restart, but it is deleted when the container is removed. So data that must live longer goes into a volume."

**Why, step by step.** When a process changes a file from the image, the overlay filesystem first copies the file up into the writable layer and changes the copy (**copy-on-write**). The layers below never change, so a hundred containers can share one image on disk. The price is that the changes belong to one container only. `docker stop` keeps them, `docker rm` deletes them. A deployment replaces containers, so it always ends in `rm`.

**Marking.**

- 1 pt: image = read-only layers + metadata, container = running (or stopped) instance.
- 1 pt: the writable layer receives all changes, by copy-on-write.
- 1 pt: it is deleted **with the container** (`rm`), so state belongs in volumes.

**Usual wrong answers.**

- "The data is lost when the container stops." No: `docker start` brings the container back with its data. It is lost on `docker rm`, or at the stop if the container was started with `--rm`.
- "Changes are saved in the image." An image never changes. Only a new build (or `docker commit`) creates a new one.

**Re-read:** `week3_infra/01_docker.md` §2.

### A3 — Dockerfile problems (4 pts)

**Model answer.** The four main problems and their repairs:

| # | Problem | What goes wrong | Fix |
|---|---|---|---|
| 1 | `COPY . /app` before `pip install` | Any change in any file invalidates the build cache for the install, so each build downloads everything again | Copy `requirements.txt`, install, then copy the code |
| 2 | `ENV DB_PASSWORD=hunter2` | Everyone who can pull the image reads the password with `docker inspect` | Pass it at run time (mounted secret, environment, secrets manager) and change the leaked password |
| 3 | No `USER`, full base image | The process runs as root, with compilers and tools that help an attacker; the image is large | `python:3.13-slim` and a non-root user |
| 4 | `CMD python …` in shell form | `/bin/sh -c` becomes PID 1 and does not forward SIGTERM, so each stop waits for the grace period and ends in SIGKILL | Exec form, a JSON list |

The repaired file:

```dockerfile
FROM python:3.13-slim
RUN useradd --uid 10001 --create-home app
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY . .
USER 10001
CMD ["python", "main.py"]
```

**Why, step by step.** Docker builds from top to bottom and reuses a step if nothing before it changed. So things that change rarely come first. `--no-cache-dir` keeps pip's download cache out of the layer. The user is created before `USER` switches to it, and the code is copied as root, so the application can read its files but not change them.

⚠️ Problem 4 has a second half. In exec form, Python is PID 1, and the kernel ignores a signal for PID 1 if the program has no handler for it. Python installs none for SIGTERM. So `main.py` must install a handler, or run a server that does (uvicorn, gunicorn), or the container must start with `docker run --init`.

**Marking.** 1 pt for each of four different problems: half for the problem with its consequence, half for the fix. Also accepted: no `.dockerignore` (`COPY .` takes `.git` and `.env` with it), unpinned dependency versions, base image not pinned by digest, single stage although a compiler is needed. "Root" and "fat base image" may count as two separate problems.

**Usual wrong answers.**

- "Delete the password in a later `RUN`." Layers are only added, so the earlier layer still contains it.
- "Use `ARG` instead of `ENV`." An `ARG` used in a `RUN` is visible in `docker history`.
- "`EXPOSE` is missing." That is documentation, not a fault (see A4).

**Re-read:** `week3_infra/01_docker.md` §3 and §7.

### A4 — Container networking (4 pts)

**Model answer.** "I put both containers on the same **user-defined bridge network**. Docker runs a small DNS server for such networks, so the container name resolves to its IP address, and one container calls `http://api:8000`. `-p` is not needed, because it publishes a port on the *host* for clients outside. `EXPOSE` opens nothing. It is documentation in the image."

**Why, step by step.** A bridge is a virtual switch in the host's kernel, and each container has a virtual cable to it. All ports are open between containers on the same bridge. The remaining problem is to find the address, because it changes with every new container. The embedded DNS solves that, but Docker offers it only on user-defined networks, not on the default bridge. Docker Compose creates a user-defined network by itself, which is why service names work there. (`EXPOSE` has one small effect: `docker run -P`, with a capital P, publishes all exposed ports to random host ports.)

```bash
docker network create payments
docker run -d --name api --network payments payments-api:1
docker run --rm --network payments curlimages/curl http://api:8000/health/live
```

The three commands create the network, start the API with a name on it, and call it by that name from a second container. (`payments-api:1` is the image from the lab in `week3_infra/01_docker.md` §8, and `curlimages/curl` contains only the `curl` program.)

**Marking.**

- 1 pt: name resolution by Docker's embedded DNS.
- 1 pt: both on the same **user-defined** network; the default bridge has no DNS by name.
- 1 pt: `-p` is not needed; it is for traffic from outside through the host.
- 1 pt: `EXPOSE` is documentation.

**Usual wrong answers.**

- "They use `localhost`." Inside a container, `localhost` is that container itself.
- "I publish the database port so the API can reach it." It works without, and publishing it exposes the database to the host's network.

**Re-read:** `week3_infra/01_docker.md` §5.

### A5 — Volumes (4 pts)

**Model answer.** "**Named volume**: a directory managed by Docker, for data that must survive the container, such as a database. **Bind mount**: a directory of the host that I name, for development, so that code changes are visible at once. **tmpfs**: memory only, for scratch files and secrets, gone when the container stops. The gotcha is **shadowing**: a bind mount hides everything the image has at that path. If I mount my project over `/app`, the `/app/.venv` from the image is no longer visible."

**Why, step by step.** A mount covers a path, like a sheet of paper over a page. The files below still exist but nobody can see them. A bind mount shows exactly the host directory. An empty *named* volume is different: Docker fills it first with the image's files at that path. That gives the usual repair: mount only the source (`-v "$(pwd)/app:/app/app"`), or add an anonymous volume on the hidden folder (`-v /app/.venv`).

**Marking.**

- 1 pt each for named volume, bind mount and tmpfs with a fitting use (3 pts).
- 1 pt: shadowing, with an example of what disappears.

**Usual wrong answers.**

- "A named volume makes the data safe." With the default driver it lives on one host. It is neither a backup nor a copy on another machine.
- "The mount deletes the image's files." It hides them. Without the mount they are back.

**Re-read:** `week3_infra/01_docker.md` §4.

---

## Section B (25 pts)

### B1 — The 45-second narrative (6 pts)

**Model answer.** `week3_infra/02_aws.md` §1 has the full text to adapt. Its shape is what earns the points:

1. **Purpose and input:** "POS terminals publish payment messages."
2. **Path:** "IoT Core routes them to Lambda, which holds the transaction logic. The flows with several steps are coordinated by ____ (Step Functions? your own code?)."
3. **One decision with its reason:** "Webhook notifications to merchants are separate and asynchronous, *because* a slow merchant server must not delay the money movement."
4. **Failure handling:** "Messages can arrive twice, so each has an idempotency key. A message that keeps failing goes to a dead-letter queue."
5. **One number** that you can defend: volume, latency, cost or size of the team.

⚠️ Use only what you did yourself. If you have no measured number, say so: "I didn't own that metric. I would look at the p99 of the handler." An invented number fails at the first follow-up question.

**Why it is right.** The interviewer already knows what the services are. They want to know whether you can decide. A decision needs an alternative and a reason, so the word "because" is the best sign of a good answer.

**Marking.**

- 1 pt: business purpose in one sentence.
- 1 pt: 3–5 services, each **with its role**, in the order of the data flow.
- 2 pts: one trade-off that you chose, with the rejected alternative and the reason.
- 1 pt: one honest number.
- 1 pt: one failure and the mechanism that handles it.

A list of services without a trade-off gets at most 3 of 6. That is exactly what scored 1/4 last time. If you needed more than 60 seconds, subtract one.

**Usual wrong answers.**

- "We used EC2, S3, Lambda, SQS…" A list shows that you have seen the console, not that you designed something.
- Describing the whole platform. Choose one flow and follow it to the end.

**Re-read:** `week3_infra/02_aws.md` §1; the sentences for your own projects are in `career/02_knowledge_ownership.md`.

### B2 — Messaging services (5 pts)

**Model answer.**

| Service | What it is | Use it when |
|---|---|---|
| **SQS** | Queue: each message goes to one worker and is deleted after processing | You distribute work and need a buffer with retries |
| **SNS** | Pub/sub: pushes a copy to every subscriber, keeps nothing | One message, several receivers, high throughput |
| **EventBridge** | Event bus: rules select events by their content and send them to targets | Routing by content, events from AWS services or SaaS products |
| **Kinesis** | Ordered log, split into shards and kept for a retention time | Several independent readers, replay, order per key |

Fan-out with independent retry:

```text
                          +--> SQS receipts --> worker    (own DLQ)
publisher --> SNS topic --+--> SQS ledger   --> worker    (own DLQ)
                          +--> SQS fraud    --> worker    (own DLQ)
```

EventBridge in the place of SNS is equally correct.

**Why, step by step.**

1. Three workers on *one* queue compete, so each message reaches only one of them. Fan-out needs a copy per consumer, and SNS makes the copies.
2. SNS alone retries for a limited time and then gives up (for an HTTP subscriber by default three times, 20 seconds apart). A queue stores the message for up to 14 days (4 by default) while the consumer is down.
3. Each queue has its own visibility timeout, `maxReceiveCount` and dead-letter queue (DLQ). So a bug in the fraud worker does not slow down receipts, and a failed message is retried only for the consumer that failed.
4. Easy to forget: each queue needs a resource policy that lets the topic send to it.

**Marking.**

- 2 pts: half a point per service with the right use.
- 1.5 pts: topic → one queue per consumer.
- 1 pt: own DLQ and own retries per consumer.
- 0.5 pt: says why one shared queue does not work.

**Usual wrong answers.**

- "One SQS queue with three consumers." That is work distribution, not fan-out.
- "Kinesis, because it is faster." You choose a log for replay, order and several readers. You pay for it with shards, offsets and blocked shards.

**Re-read:** `week3_infra/02_aws.md` §2.8 and §2.9.

### B3 — SG vs NACL; IAM evaluation (4 pts)

**Model answer.** Both are packet filters inside a VPC (your private network in AWS):

| | Security group (SG) | Network ACL (NACL) |
|---|---|---|
| Attached to | A network interface (an instance, a task, a database) | A subnet |
| State | **Stateful**: the reply to an allowed connection is allowed | **Stateless**: replies need their own rule |
| Rules | Allow only; all rules are considered | Allow and deny; checked by number, first match wins |

IAM: "An **explicit deny** in any policy wins. Otherwise the action must be **allowed** by an identity or resource policy *and* must lie inside the ceilings: the organisation's SCPs and a permissions boundary. If nothing allows it, the **implicit deny** applies."

**Why, step by step.** Stateless means that the NACL does not remember connections. A client connects from a random high port, so the reply goes to that port, and the NACL needs an outbound rule for the range 1024–65535. Forgetting it gives the typical symptom: the request arrives, and the client still times out. For IAM, start with "everything is forbidden". An allow opens a door, a ceiling limits which doors *can* be opened, and a deny locks one whatever the others say. Across two accounts, both sides must allow.

**Marking.**

- 1.5 pts: half a point per difference.
- 0.5 pt: what stateless means in practice (rule for return traffic).
- 1 pt: explicit deny > allow > implicit deny, in this order.
- 1 pt: SCP and permissions boundary limit, they do not grant.

**Usual wrong answers.**

- "The most specific policy wins" or "the last rule wins". IAM has no such order. A deny always wins.
- "Identity policy and resource policy must both allow." Inside one account, one of them is normally enough. Both are needed across accounts.
- "I block an IP address in the security group." It has no deny rules. Use a NACL or a web application firewall (WAF).

**Re-read:** `week3_infra/02_aws.md` §2.3 and §3.3.

### B4 — Cloud security principles (5 pts)

**Model answer.** "Six principles. **Least privilege**: each workload may do only what it needs. **Roles, not access keys.** **Private by default**: databases and services in private subnets, only the load balancer is public, and AWS services are reached through VPC endpoints. **Encryption** at rest with KMS and in transit with TLS. **Auditability**: CloudTrail records every API call, in an account that the workloads cannot write to. **Separate accounts** per environment, so a mistake in dev cannot reach production. And I remember the shared responsibility model: AWS secures the infrastructure, we secure our configuration, identities and data."

"Roles are better than keys because their credentials are temporary. AWS issues them to the workload, renews them, and they expire after some hours at most. An access key works until somebody notices the leak and deletes it, and until then it lies in a file, a laptop or a CI variable."

**Why, step by step.** Where does the role come from? The platform proves who the workload is: an instance profile on EC2, the execution role on Lambda, the task role on ECS, and OIDC for GitHub Actions (GitHub signs a token, and AWS exchanges it for role credentials). The SDK fetches and renews the credentials, so your code contains no secret. There is nothing to rotate by hand and nothing to commit by accident.

**Marking.**

- 2.5 pts: half a point per principle **with its mechanism**, at most five.
- 1 pt: role credentials are temporary and renewed automatically.
- 1 pt: no secret stored in code, image or CI; the platform delivers it.
- 0.5 pt: one concrete example (execution role, instance profile, OIDC).

**Usual wrong answers.**

- "We rotate the keys every 90 days." Better than nothing, but a leaked key still works for weeks. The better answer has no key.
- "Encryption" alone. A stolen role reads encrypted data, because KMS decrypts it for that role.

**Re-read:** `week3_infra/02_aws.md` §3; `week7_security_design/03_secrets_crypto_cloud.md`.

### B5 — Lambda ops (5 pts)

**Model answer.** Causes of a cold start and what helps:

| Cause | Mitigation |
|---|---|
| Lambda must create a **new environment** (first event, or more events at the same time) | **Provisioned concurrency** keeps N environments ready, for a price |
| **Large package**, which must be fetched and unpacked | Smaller package, fewer dependencies |
| **Slow initialisation**: imports and module-level code, with little CPU at a low memory setting | Lazy imports, more memory, **SnapStart** (restores a snapshot taken after the init; for Python from 3.12) |

"The handler must be **idempotent**, because delivery is at-least-once: asynchronous events are retried, a queue message comes back if it is not deleted in time, and a function can finish its work and die before it confirms. I store the event ID with a conditional write or a unique constraint, together with the effect."

"RDS needs a **proxy**, because each Lambda environment handles one event at a time and holds its own database connection. 400 environments want 400 connections, and PostgreSQL's default maximum is 100. RDS Proxy keeps a small set of connections and lends them out per transaction."

**Why, step by step.** Calculate the concurrency: events per second × duration. 200 events/s × 2 s = 400 environments. A pool *inside* the function cannot help, because one environment needs only one connection. The pool must be shared, so it must be outside. As a second protection, reserved concurrency limits how many environments can exist.

**Marking.**

- 1 pt: three causes.
- 1 pt: a fitting mitigation for each.
- 1.5 pts: idempotent because of at-least-once delivery, with a mechanism.
- 1.5 pts: one connection per environment, the limit is exceeded, the proxy shares connections.

**Usual wrong answers.**

- "The VPC is the main reason for cold starts." That was true years ago. AWS now prepares the network interfaces when you configure the function.
- "I ping the function every five minutes." That keeps *one* environment warm. The second simultaneous event is still cold.
- "Lambda runs each event exactly once." No event source guarantees that for your side effects.

**Re-read:** `week3_infra/02_aws.md` §4.

---

## Section C (25 pts) — the "novice" gap

### C1 — What IaC solves (6 pts)

**Model answer.** "Infrastructure as Code means that servers, networks and permissions are described in files under version control and created by a tool. It solves four problems:

1. **Drift.** Manual changes make staging and production different. The desired state is declared, so `terraform plan` shows every difference.
2. **Unrepeatable environments.** The same code with other variables creates dev, staging and production, or a second region.
3. **No review and no audit trail.** A change is a pull request with the plan attached. A colleague approves it, and Git records who changed what and why.
4. **Knowledge in one head, slow recovery.** The code is documentation that can be executed. After a disaster I rebuild from it instead of from memory.

The principle is to apply the discipline of software engineering to infrastructure."

**Why, step by step.** Each benefit needs its mechanism, because "it's automated" is also true of a bash script. The key word is **declarative**: you write the end state, and the tool compares it with reality and calculates the steps. Therefore a second run changes nothing (it is **idempotent**), and therefore the difference can be shown *before* it is applied. Review and drift detection both depend on that. One honest limit: the code rebuilds infrastructure, not data. A recreated database is empty, so backups remain a separate job.

**Marking.** 1.5 pts for each of four problems: 0.5 for the problem, 1 for the mechanism that solves it. Also accepted: security checks and policies on the plan, cost estimates before the change, reuse through modules.

**Usual wrong answers.**

- "It's faster." The first time it is slower. The gain comes with the second environment and the hundredth change.
- "It prevents drift." It makes drift *visible* and correctable. Somebody can still click in the console.
- Naming tools instead of problems.

**Re-read:** `week3_infra/03_iac.md` §1.

### C2 — Terraform state (6 pts)

**Model answer.** "State is a JSON file that maps each resource address in my code, such as `aws_sqs_queue.payments`, to the ID of the real resource, together with its attributes. Terraform needs it because code and cloud alone are not enough. If a queue exists in AWS and not in my code, did I delete it from the code, or does it belong to somebody else? Only the state knows that Terraform created it.

- **Remote**, for example in S3, so that the team and CI work with the same state.
- **Locked**, so that two applies cannot run at the same time.
- **Encrypted** and with restricted access, because attributes are stored in plaintext, including database passwords. For the same reason it is never committed to Git.

Without a lock you get a lost update: two people read the same version, both create resources, and the second write overwrites the first. The first person's resources still exist and cost money, but Terraform has forgotten them."

**Why, step by step.** The timeline without a lock:

```text
      Ana                                  Ben
t1    reads state, version 7
t2                                         reads state, version 7
t3    creates queue "refunds"
t4    writes version 8 (with refunds)
t5                                         creates bucket "exports"
t6                                         writes version 8 (without refunds)
```

At t6 the queue is an **orphan**: it exists, but no state contains it. Ana's next plan wants to create it again and fails with "already exists", or creates a second one. The repair is `terraform import`. With locking, Ben's apply stops at t2 with `Error acquiring the state lock`. On S3 you turn it on with `use_lockfile = true`, because it is off by default. Older projects use a DynamoDB table for it, which is deprecated.

**Marking.**

- 1 pt: maps addresses in the code to real resource IDs.
- 1.5 pts: why code and cloud are not enough ("deleted by me" or "not mine").
- 1 pt: remote = one shared truth for team and CI.
- 1 pt: encrypted, because it contains secrets in plaintext.
- 1.5 pts: the lock, with the concrete failure (lost update, orphaned resources).

**Usual wrong answers.**

- "State is a cache of the cloud." A cache could be deleted without harm. If you lose the state, Terraform wants to create everything again.
- "We keep it in Git, so it is versioned." It contains secrets, and Git has no lock. Use versioning on the S3 bucket.
- "`sensitive = true` protects it." That only hides the value in the output. The state file still contains it.

**Re-read:** `week3_infra/03_iac.md` §2.5 and §2.9.

### C3 — count vs for_each (5 pts)

**Model answer.** "`count` identifies each instance by its **position**. `for_each` identifies it by a **key**. If I remove an element from the middle of a list used with `count`, every later element moves up by one. Terraform compares by address, so it sees 'position 1 was `refunds` and is now `payouts`' and replaces it, and it destroys the last position. Resources that nobody wanted to touch are destroyed and created again. With `for_each`, only the removed key is destroyed. I default to `for_each`. I use `count` for identical copies and for an on/off switch: `count = var.enabled ? 1 : 0`."

**Why, step by step.** Take the list `["cards", "refunds", "payouts"]` and remove `refunds`:

```text
count                                        for_each
queue[0]  cards    -> cards                  queue["cards"]     unchanged
queue[1]  refunds  -> payouts   REPLACED     queue["refunds"]   DESTROYED
queue[2]  payouts  -> (gone)    DESTROYED    queue["payouts"]   unchanged

Plan: 1 to add, 0 to change, 2 to destroy    Plan: 0 to add, 0 to change, 1 to destroy
```

The queue `payouts` still exists in the code, and it is destroyed with its messages. If the elements are databases, you lose data. An attribute that can be changed in place gives an update instead of a replacement, but the wrong resource still gets it. The defence in every case is to read the plan and look for "destroy" and "must be replaced". To move an existing project from `count` to `for_each` without destroying anything, write a `moved` block for each address.

**Marking.**

- 1 pt: `count` = index, `for_each` = key.
- 1 pt: removing an element shifts all later indexes.
- 1 pt: consequence: destroy and recreate of resources that did not change.
- 1 pt: `for_each` touches only the removed key.
- 1 pt: default is `for_each`, plus a correct use of `count`.

**Usual wrong answers.**

- "`for_each` is for maps, `count` for lists." The data type is not the reason. A list works with `for_each` through `toset(...)`.
- "It only fails when you delete the first element." It fails for every element except the last. The nearer to the start, the more is replaced. Inserting in the middle has the same effect.

**Re-read:** `week3_infra/03_iac.md` §2.8 and Lab 2 in §5.

### C4 — Ordering (4 pts)

**Model answer.** "Terraform builds a dependency graph from **references**. If the instance uses `aws_subnet.a.id`, there is an edge from instance to subnet, so the subnet is created first. Resources without a path between them are created in parallel, and destruction runs in reverse order. The order of blocks and files does not matter. `depends_on` is only for **hidden** dependencies, where a resource needs another one but uses none of its values. Example: a server that reads from S3 at start-up refers to its role, but it also needs the *policy attached to that role* to exist before it boots."

**Why, step by step.** The subnet's ID does not exist until the subnet is created. So a reference is a real order: the value must be known first. In the example with the policy, the graph is:

```text
aws_iam_role  <── aws_iam_role_policy_attachment
     ^
     └── aws_instance        no path from the instance to the attachment
```

Terraform may create the instance and the attachment at the same time. The server then boots without permission. `depends_on = [aws_iam_role_policy_attachment.app]` on the instance adds the missing edge.

**Marking.**

- 1.5 pts: graph from implicit references.
- 0.5 pt: independent resources in parallel, destroy in reverse.
- 1 pt: `depends_on` only for dependencies that no reference shows.
- 1 pt: a correct example.

**Usual wrong answers.**

- "In the order they appear in the file." Terraform reads all `.tf` files of the folder as one.
- "I add `depends_on` everywhere to be safe." It removes parallelism, and a data source with a pending `depends_on` is read only during the apply, so the plan shows less. If the resource can use a value of the other one, a reference is better.

**Re-read:** `week3_infra/03_iac.md` §2.8.

### C5 — The tools (4 pts)

**Model answer.**

| Tool | What distinguishes it |
|---|---|
| **Terraform** (and its open-source fork OpenTofu) | Declarative HCL, providers for many clouds and services, you operate the state, no automatic rollback |
| **CloudFormation** | AWS only; AWS keeps the state in a *stack* and rolls back a failed update; verbose YAML or JSON |
| **CDK** | A program in Python or TypeScript that *generates* CloudFormation: loops, classes and unit tests, with CloudFormation's engine and limits |
| **Ansible** | Configures existing machines over SSH, task by task (packages, files, services), without an agent |

"The first three *provision*, that is, they create infrastructure. Ansible *configures* what exists. If images are immutable, much of Ansible's work moves into building the image."

**Why, step by step.** Two questions sort the tools. *Who holds the state?* You (Terraform), AWS (CloudFormation, and so CDK), nobody (Ansible inspects the machine at each run). *What do you write?* A declarative language, a general programming language, or an ordered list of tasks.

**Marking.** 1 pt per tool for the distinguishing feature, not for "it is used for infrastructure".

**Usual wrong answers.**

- "Terraform code runs on every cloud." The *tool* works with every cloud. The resources are different, so an `aws_instance` does not run on Azure.
- "CDK replaces CloudFormation." It produces CloudFormation templates.
- "Ansible is not idempotent." Most of its modules are. The `command` and `shell` tasks are not, unless you add a condition.

**Re-read:** `week3_infra/03_iac.md` §3.

---

## Section D (15 pts)

### D1 — CI / CD / CD (3 pts)

**Model answer.** "**Continuous integration**: everybody merges small changes into the main branch often, at least daily, and each change is built and tested automatically. **Continuous delivery**: each change that passes the pipeline *can* go to production at any time, and a person decides when. **Continuous deployment**: it *does* go to production automatically, with no person involved."

**Why, step by step.** Each term contains the one before it. The difference between the last two is one manual approval. Without it you need tests that you trust, monitoring that notices a bad release within minutes, and a fast way back. A regulated payment company may require a second person's approval. That is still continuous delivery, as long as the approval is the only manual step.

**Marking.** 1 pt per term. For delivery and deployment, the point needs the human decision.

**Usual wrong answers.**

- "CI means we have Jenkins or GitHub Actions." A CI server with branches that live for three weeks is not continuous integration, because nothing is integrated.
- Using delivery and deployment as synonyms.

**Re-read:** `week3_infra/04_cicd.md` §1.

### D2 — Release strategies (4 pts)

**Model answer.**

| Strategy | How | When | Cost |
|---|---|---|---|
| **Blue/green** | Two complete environments; the load balancer switches all traffic at once | A bad release is expensive and you want to go back in seconds | Double capacity during the release; all users get a bug at the same time |
| **Canary** | 1 % of the traffic to the new version, then 5 %, 25 %, 100 %, while you watch metrics | Enough traffic and good metrics | Slower; needs per-version metrics and rules for stopping |
| **Feature flags** | The code is deployed but switched off, then enabled per user or percentage | You want to separate *deploy* from *release* | Flags must be removed later; each one doubles the possible combinations |

"In all three, old and new code use the same database for a time, so schema changes must be backward compatible."

**Why, step by step.** Ask two questions: how many users see a mistake, and how fast can I go back? Blue/green gives a fast way back but exposes everybody. A canary exposes few people but needs time and statistics: with 50 requests per hour, 1 % tells you nothing. A flag switches one *feature* without a deployment, and it combines with both.

**Marking.**

- 3 pts: 1 per strategy (half for when, half for the cost).
- 1 pt: two versions at once need a compatible database.

**Usual wrong answers.**

- "Blue/green means instant rollback, so there is no risk." If the new version changed the schema or wrote data in a new format, switching back does not undo it.
- "A canary is a small test environment." It is real production traffic from real customers.

**Re-read:** `week3_infra/04_cicd.md` §3.

### D3 — Rolling + expand/contract (4 pts)

**Model answer.** "A rolling deployment replaces instances in batches, so for some minutes the old and the new version run **at the same time** on the same database and behind the same API. If the new version renames a column, the old instances fail at once, and a rollback fails too. The pattern is **expand–contract** (also called parallel change):

1. **Expand:** add the new column, nullable. The old code ignores it.
2. **Migrate:** deploy code that writes both columns. Then fill the new column for old rows, in batches (backfill). Then read from the new column.
3. **Contract:** when nothing uses the old column any more, stop writing it, and drop it in a later release."

**Why, step by step.** The rule is that each version of the schema must work with the version of the code before it and the one after it. Check it for each step: after the *expand*, old code works; while both columns are written, old and new code can both read; after the *contract*, only new code is running. Writing both must start **before** the backfill. Otherwise rows inserted between the two steps have no value in the new column. Each step can be undone until the old column stops being written. After that, going back needs a data repair. The same pattern works for APIs and messages: add a field, move the consumers, remove the old field.

**Marking.**

- 1 pt: both versions run at the same time against one database (or one API).
- 1 pt: names expand–contract or parallel change.
- 1.5 pts: the steps in a correct order, with dual write and backfill.
- 0.5 pt: contract only later, when nothing uses the old form; it is the step that cannot be undone.

**Usual wrong answers.**

- "Run the migration during the deployment." The migration finishes while old instances are still serving.
- "Add the column as `NOT NULL`." The old code does not fill it, so its inserts fail, unless the column has a default.

**Re-read:** `week3_infra/04_cicd.md` §3.6; the SQL with its locks is in `week1_databases/06_scaling.md` §7 ("Zero-downtime migrations").

### D4 — Git mechanics (4 pts)

**Model answer.** "**Merge** joins two lines of history with a merge commit and keeps all commits as they were. **Rebase** copies my commits onto a new base, so the history is linear, but the copies have **new hashes**. **Squash** makes one commit out of a whole branch: a clean main branch, but the single steps are lost. The golden rule is: **never rebase commits that others have already pulled**. `git bisect` finds the commit that introduced a bug by binary search. `git reflog` lists where `HEAD` was on my machine, so I can get back commits after a bad reset or rebase."

**Why, step by step.** A commit's hash is calculated from its content *and* its parent's hash. A new parent means a new hash, so for Git a rebased commit is a different commit. If a colleague still has the original, the same change exists twice after the next pull. On your own branch a rebase is fine, even if it is pushed. Push it with `git push --force-with-lease`, which refuses if the server has commits that you have not seen.

Bisect halves the range with each test: log₂ 1,000 ≈ 10, so ten tests for a thousand commits. `git bisect run <script>` does it alone; the script exits with 0 for good and 1 for bad. The reflog is local, keeps entries for 30 to 90 days by default, and cannot restore changes that were never committed.

**Marking.**

- 1.5 pts: half a point each for merge, rebase and squash.
- 1 pt: the golden rule **with its reason** (new hashes, duplicated commits for others).
- 0.75 pt: bisect. 0.75 pt: reflog.

**Usual wrong answers.**

- "Never rebase a pushed branch." Too strict. The question is whether *somebody else* works on it.
- "`git reflog` shows the history of the project." That is `git log`. The reflog shows your own movements.

**Re-read:** `week3_infra/04_cicd.md` §4.

---

## Section E (15 pts)

### E1 — Signals (3 pts)

**Model answer.** "SIGTERM asks a process to stop. The program can catch it, finish its current requests, close connections and exit. SIGKILL cannot be caught. The kernel ends the process immediately, and work in progress is lost. `docker stop` sends SIGTERM to **PID 1** of the container, waits 10 seconds by default, and then sends SIGKILL. With a shell-form `ENTRYPOINT`, PID 1 is `/bin/sh`, which does not forward the signal. My program never hears it and is always killed. With exec form, `ENTRYPOINT ["python", "app.py"]`, my program itself is PID 1 and receives SIGTERM."

**Why, step by step.** Exec form is necessary but not sufficient. For PID 1 of a container, the kernel ignores a signal that has no handler, and Python has no handler for SIGTERM. So the program must install one, use a server that has one (uvicorn, gunicorn), or run under a small init process (`docker run --init`):

| Start | Handler in the program | Result of `docker stop` |
|---|---|---|
| shell form | no matter | SIGKILL after the grace period |
| exec form | no | signal ignored, SIGKILL after the grace period |
| exec form | yes | clean exit |

**Marking.**

- 1 pt: SIGTERM can be handled, SIGKILL cannot.
- 1 pt: PID 1 receives the signal, and a shell there does not forward it.
- 1 pt: the consequence: grace period, then a hard kill and lost work. Add half a point (up to the maximum) if you said that a handler is needed as well.

**Usual wrong answers.**

- "SIGKILL lets the process clean up quickly." No code of the process runs after it.
- "Exec form is faster because there is no shell." True and irrelevant. The question is who receives the signal.

**Re-read:** `week3_infra/01_docker.md` §3.6; `week3_infra/05_unix.md` §1.3.

### E2 — "Server is slow" (3 pts)

**Model answer.** "First I ask: what exactly is slow, since when, for whom, and what changed? If it started with a deployment, I roll back and investigate later. Then I go from the machine to the process to the code:

1. `uptime` and `top`: load compared with the number of cores, and which process dominates.
2. `vmstat 1`: high `us` is computation, high `sy` is kernel work, high `wa` is waiting for disk, and `si`/`so` above zero means swapping.
3. Memory: `free -h`, the column *available*. Then `dmesg -T | grep -i oom` for kills.
4. Disk: `iostat -x 1` for utilisation and wait time, `df -h` for a full disk.
5. Network: `ss -s` for the number of sockets, and the number of open descriptors against the limit.
6. The process: `py-spy top --pid <pid>` shows what Python is doing now, and `strace -p <pid>` shows the system calls.
7. The application: p50 and p99 per endpoint, slow queries, waiting time for the connection pool."

**Why, step by step.** Each step splits the problem in half. Is one resource exhausted, or are all idle? If the CPU is idle and requests are slow, the process is *waiting*: for a database, a lock, a pool or a remote API. Then the machine's tools show nothing, and steps 6 and 7 find it. Example: load 20 on 4 cores with `wa` at 90 % means that processes queue for the disk, because Linux counts processes in uninterruptible I/O wait in the load. More CPU would not help.

**Marking.**

- 1 pt: an ordered method (question first, then machine → process → code), not a list of commands.
- 1 pt: at least four tools, each with what it tells you.
- 1 pt: at least one interpretation: "if I see X, it means Y, and I look at Z next".

**Usual wrong answers.**

- "I restart it." This may be right as first aid during an incident, but it destroys the evidence. Save a `py-spy dump` first.
- "`free` shows little free memory, so we need more RAM." Linux uses free memory as file cache. Read *available*.

**Re-read:** `week3_infra/05_unix.md` §3.

### E3 — df vs du (3 pts)

**Model answer.** "`df` asks the filesystem how many blocks are used. `du` walks through the directories and adds up the files it finds by name. If `df` is much larger, some space belongs to files without a name: a process still has a **deleted file open**, typically a log file that somebody removed by hand. `lsof +L1` lists such files. The space is freed when the process closes the file, so I restart it or tell it to reopen its logs. If I can't restart it, I empty the file through its descriptor: `: > /proc/<pid>/fd/<n>`."

**Why, step by step.** `rm` removes only the name. The data blocks are freed when no name *and* no open descriptor is left. The second cause is files hidden **under a mount point**: something wrote to `/data` before the volume was mounted there. The files still use the root filesystem, but the mount covers them. To see them without unmounting the volume, make the root filesystem visible at a second place, as root: `mount --bind / /mnt`, then `du -sh /mnt/data`, then `umount /mnt`.

Two checks to exclude first: run `du` with `sudo`, because it cannot count directories that it may not read. And if programs report "No space left on device" while `df -h` shows free space, look at `df -i`, because the filesystem may have no free inodes.

**Marking.**

- 1 pt: explains why the two commands can differ (blocks or names).
- 1 pt: deleted but open file, with `lsof +L1` (or `lsof | grep deleted`).
- 1 pt: the fix, or the second cause (hidden under a mount point).

**Usual wrong answers.**

- "Delete more logs." If the process has them open, that frees nothing and hides the evidence.
- "`du` is wrong." It is right about what it measures.

**Re-read:** `week3_infra/05_unix.md` §1 ("File descriptors") and §2.3.

### E4 — Safe/idempotent HTTP (3 pts)

**Model answer.** "**Safe** means that the client asks for no change: GET, HEAD, OPTIONS. **Idempotent** means that N identical requests have the same intended effect as one: all safe methods, plus PUT and DELETE. POST is neither. If a client sends a POST and gets a timeout, it cannot know whether the server executed it. If it doesn't retry, the payment may be missing. If it retries, the customer may be charged twice. So the client sends an **idempotency key**, a unique ID per *operation* and the same for all retries. The server stores the key together with the result, and answers a repeated key with the stored result."

Then connect it to your work, if it is true for the part that you built: for incoming provider events, the provider's event ID with a unique constraint plays the same role (see B3 in `exams/EXAM_week4_ANSWERS.md`).

**Why, step by step.** The timeout has three possible causes, and from outside they look the same: the request was lost, the server crashed halfway, or the answer was lost. Only the server can remove the ambiguity. The key must be stored **in the same database transaction** as the effect, with a unique constraint. If the server first checks and then inserts, two simultaneous retries both find nothing and both charge.

Idempotent is about the state on the server, not about the answer: the first DELETE may return 204 and the second 404.

**Marking.**

- 1 pt: safe, with examples. Idempotent, with PUT and DELETE.
- 1 pt: after a timeout the client cannot know what happened.
- 1 pt: the key: the same for retries, stored with the result, a repeat returns the stored result.

**Usual wrong answers.**

- "Idempotent means it returns the same response."
- "PATCH is idempotent, like PUT." Not guaranteed: "add 100" applied twice adds 200.
- "A new key per attempt." Then the server sees two different operations.

**Re-read:** `week3_infra/06_networks.md` §4.1.

### E5 — Resilience patterns (3 pts)

**Model answer.** "Slow is worse than down, because each waiting call holds one of my threads or connections. Four patterns:

1. **Timeout** on each remote call, derived from the normal p99.
2. **Retry with exponential backoff and jitter**, only a few times and only for idempotent operations.
3. **Circuit breaker**: after repeated failures, stop calling and fail at once. After a pause, let one trial call through.
4. **Bulkhead**: a separate, limited pool per dependency, so one slow service cannot take all threads.

In addition, a fallback if the product allows it: a cached value or a reduced answer. Jitter is a random part in the waiting time. Without it, all clients that failed together return together, at 1 s, 2 s and 4 s, and overload the service again just when it recovers."

**Why, step by step.** Follow the failure. A dependency needs 30 s instead of 50 ms. With 40 threads and 20 requests per second to it, all threads are waiting after 2 seconds, and endpoints that do not use this dependency fail too. The timeout limits each wait, the bulkhead limits how many can wait, and the breaker stops the waiting completely. The measurement in the chapter: 1,000 clients that wait exactly 2 s return in the same tenth of a second. With a random wait between 0 and 2 s, the busiest tenth has 67.

**Marking.**

- 2 pts: half a point per pattern, with what it does.
- 1 pt: why jitter (synchronised retries, thundering herd).

**Usual wrong answers.**

- "Retry until it works." Retries multiply the load on a service that is already overloaded.
- "Exponential backoff spreads the load." It spreads one client's attempts over time. All clients still use the same schedule. Jitter separates them.
- "Autoscaling." More instances send more calls to the slow dependency.

**Re-read:** `week3_infra/06_networks.md` §8.

---

## Grading note

Section C ≥ 18/25 is the hard gate. If C2 (state) or C3 (count/for_each) were weak, redo `week3_infra/03_iac.md` and actually build the lab — "novice" was written down once; a repo of working Terraform is what contradicts it.

Add up sections A to E for your score out of 100. Section F is a bonus: write it separately, or add it to the total and stop at 100.

## Section F — Kubernetes (Bonus)

### F1 — Probes (4 pts)

**Model answer.** "Each probe asks a different question. **Startup**: has it finished starting? Until it succeeds, the other two do not run. If it fails too often, the container is restarted. **Readiness**: can it take traffic now? If it fails, the pod is removed from the Service's endpoints but **not restarted**, and it comes back when the probe succeeds. **Liveness**: is the process stuck? If it fails, the **container is restarted**. A database check in the liveness probe is dangerous: when the database is slow for 40 seconds, liveness fails on *all* pods at the same moment. All restart, and then all reconnect together. A short problem becomes a full outage, and restarting could never have repaired the database."

**Why, step by step.** Choose the probe by the *remedy*. Restarting helps only if the process itself is broken, for example deadlocked. So liveness may check only the process. A missing dependency makes a pod unable to serve, so it belongs in readiness. Even there, be careful: if all pods become not ready, the Service has no endpoints. Clients inside the cluster then get connection errors, and an ingress in front answers 503 for everything, also for paths that need no database. Check only what the pod cannot work without.

**Marking.** 1 pt per probe with the correct result of a failure; 1 pt for the liveness-and-database outage.

**Usual wrong answers.**

- "Readiness failure restarts the pod." It only stops the traffic.
- "A higher `failureThreshold` solves the database problem." It only postpones the same mass restart.

**Re-read:** `week3_infra/07_kubernetes.md` §3.3.

### F2 — Pod termination (3 pts)

**Model answer.** "The pod is marked *Terminating*, and two things start **in parallel**. The routing side removes the pod from the endpoints, and each node and load balancer updates its rules. The kubelet runs the `preStop` hook and then sends SIGTERM. After `terminationGracePeriodSeconds`, 30 s by default and counted from the start, it sends SIGKILL. Nothing synchronises the two sides. A node with old rules can still send a new request after SIGTERM, and if the server has already closed its socket, that request is refused.

For zero dropped requests: a `preStop` sleep of some seconds, during which the pod **keeps serving normally**. Then SIGTERM: stop accepting, finish the requests in progress, close the pools, exit. All of it inside the grace period. And `maxUnavailable: 0` with a readiness probe, so an old pod goes only when a new one is ready."

**Why, step by step.** The sleep gives the routing side time to finish. Then SIGTERM arrives at a pod that gets no new connections, and draining is easy. Check the arithmetic: 5 s sleep + at most 20 s drain = 25 s, which is less than 30 s. You prove it with a load test during a rollout.

**Marking.**

- 1 pt: the sequence, with parallel endpoint removal, `preStop`, SIGTERM, SIGKILL.
- 1 pt: the race: endpoint removal takes time to reach all nodes.
- 1 pt: `preStop` delay + graceful drain within the grace period + `maxUnavailable: 0`.

**Usual wrong answers.**

- "Kubernetes removes the pod from the Service first and then sends SIGTERM." They start together, without waiting for each other.
- "Handling SIGTERM is enough." An application that exits correctly but at once still drops the late requests.
- "The SIGTERM handler should make readiness fail." It is not needed: the termination itself already removes the pod from the endpoints.

**Re-read:** `week3_infra/07_kubernetes.md` §4.

### F3 — Exit code 137 (3 pts)

**Model answer.** "137 is 128 + 9, so the container was ended by signal 9, **SIGKILL**. In Kubernetes the usual reason is `OOMKilled`: the container used more memory than its limit. I confirm it with `kubectl describe pod`: *Last State: Terminated, Reason: OOMKilled*, and the restart count. `kubectl logs --previous` shows the last output before the kill. There is no traceback, because Python got no chance to write one. Exceeding the **memory** limit kills the container. Exceeding the **CPU** limit only **throttles** it: it is paused for a part of each 100 ms period, so latency rises, but nothing restarts."

**Why, step by step.** CPU can be shared over time, so a process that wants more simply waits. Memory cannot be taken back from a process, so the kernel can only kill it. 137 alone does not prove a memory problem. The same code appears when a container ignored SIGTERM and was killed after the grace period, for example after a failed liveness probe. That is why you read the *Reason* and the events. Then find out whether it is a leak (memory grows for hours) or a limit that is too low (killed under normal peaks).

**Marking.**

- 1 pt: 128 + 9 = SIGKILL, usually OOMKilled.
- 1 pt: confirms with `describe` (Reason, restart count) and `logs --previous`.
- 1 pt: memory = killed, CPU = throttled.

**Usual wrong answers.**

- "The application crashed with an error." Then the exit code is usually 1, and the log has a traceback.
- "Raise the limit." With a leak, that only delays the next kill.

**Re-read:** `week3_infra/07_kubernetes.md` §3.4 and §6.7.
