# Week 3 Exam — Answer Key

> These were the 1/4 areas. Grade for *fluency with mechanism* — naming the tool isn't the answer; saying what it does and why is.

---

## Section A (20 pts)

### A1 — Containers vs VMs (5 pts)

A VM virtualizes **hardware** — each guest runs its own kernel on a hypervisor. A container virtualizes the **operating system** — all containers share the host kernel; isolation is a kernel illusion built from **namespaces** (what a process can *see*: its own PIDs, network stack, mounts, users, hostname) and **cgroups** (what it can *use*: CPU, memory, I/O limits). Hence containers start in milliseconds and pack densely, but a kernel exploit escapes them, and Linux containers need a Linux kernel (Docker Desktop runs a hidden VM on macOS/Windows).

### A2 — Image vs container (3 pts)

Image: immutable, layered, content-addressed filesystem + metadata (a template). Container: a running (or stopped) instance = image layers, read-only, plus one **writable layer** on top (copy-on-write). The writable layer **dies with the container** — which is why state belongs in volumes and containers should be disposable.

### A3 — Dockerfile problems (4 pts)

1. **`COPY . /app` before `pip install`** — any code change busts the dependency cache. Fix: copy `requirements.txt`, install, *then* copy the code (layer-cache ordering).
2. **Secret in `ENV`** — baked into image history forever. Fix: runtime injection (env at `docker run`, secrets manager).
3. **Fat base + root** — `python:3.13` full image, no `USER`. Fix: `-slim` (or multi-stage), add non-root `USER app`.
4. **Shell-form `CMD`** — `CMD python ...` wraps in `/bin/sh -c`, so PID 1 is the shell and **SIGTERM never reaches Python** (no graceful shutdown). Fix: exec form `CMD ["python", "/app/main.py"]`.
(Also acceptable: no `.dockerignore`, no pinned versions, no healthcheck.)

### A4 — Container networking (4 pts)

On a **user-defined bridge network**, Docker's embedded DNS resolves container names → containers reach each other as `http://api:8000`. Requirements: same user-defined network (the default bridge has no name-DNS). `-p` publishes to the *host* — not needed for container↔container. `EXPOSE` is **documentation only** — it opens nothing.

### A5 — Volumes (4 pts)

**Named volume:** Docker-managed, survives containers, the default for data (DBs). **Bind mount:** host path mapped in — dev hot-reload, config; couples you to host layout. **tmpfs:** RAM-only, gone at stop — secrets, scratch. **Shadowing gotcha:** mounting over a path *hides* the image's content at that path (classic: bind-mounting source over an image dir that contained built artifacts/`node_modules` → "works in image, breaks with mount").

---

## Section B (25 pts)

### B1 — The 45-second narrative (6 pts)

Self-graded. Must contain: the business problem, 3–5 services *with roles* (e.g., "API Gateway → Lambda handlers → Step Functions for the payment saga → DynamoDB + S3, SQS between stages"), one **trade-off you chose** ("Step Functions over queues-and-glue because the state machine is visible and retries are declarative"), one number (volume, latency, cost), and one failure-handling mechanism (DLQ, idempotency). A service list with no trade-off = 3/6 — that's exactly what scored 1/4 last time.

### B2 — Messaging services (5 pts)

**SQS** — queue; one consumer group, work distribution, buffering with retries/DLQ. **SNS** — pub/sub push fan-out, no replay. **EventBridge** — event *bus* with content-based routing rules, schema registry, SaaS/AWS event sources; the default for event-driven integration. **Kinesis** — ordered, replayable shard log for streams/analytics (the Kafka analog).
Fan-out with independent retry: **SNS (or EventBridge) → three SQS queues, one per consumer**, each with its own DLQ and redrive policy. Publishing once, each consumer fails and retries independently — this exact topology is the expected answer.

### B3 — SG vs NACL; IAM evaluation (4 pts)

SG: **stateful**, instance/ENI-level, allow-rules only, all rules evaluated. NACL: **stateless** (return traffic needs explicit rules), subnet-level, allow *and* deny, rules evaluated in number order. IAM order: **explicit deny > any explicit allow > implicit default-deny** (across identity, resource, SCP, boundary policies — all must permit).

### B4 — Cloud security principles (5 pts)

Least privilege (scoped IAM, deny by default); **roles over access keys** — short-lived, auto-rotated credentials injected by the platform (instance profile / Lambda execution role / OIDC for CI), nothing to leak, nothing to rotate manually, scoped per workload; encryption everywhere (KMS at rest, TLS in transit); private-by-default networking (private subnets, VPC endpoints); auditability (CloudTrail always on); shared-responsibility awareness (most breaches are customer misconfig — public buckets, wide roles).

### B5 — Lambda ops (5 pts)

Cold-start causes: new/scaled-up execution environments, large deployment packages/layers (init time), VPC ENI attachment (much improved but nonzero), runtime init (imports at module top). Mitigations: provisioned concurrency, smaller packages/lazy imports, keep functions warm-ish, **SnapStart** (snapshot of the initialised environment — Java, and since late 2024 also Python and .NET).
Idempotent because Lambda (and its event sources) guarantee **at-least-once** invocation — retries and duplicate events happen; a duplicate must not double-charge (idempotency key + conditional write).
RDS Proxy: each concurrent Lambda instance opens its own DB connection; a burst of 1,000 concurrents exhausts Postgres connections. The proxy pools/multiplexes them.

---

## Section C (25 pts) — the "novice" gap

### C1 — What IaC solves (6 pts)

1. **Drift/snowflakes** — declarative desired state, continuously reconcilable (`terraform plan` shows drift).
2. **Repeatability** — same config → dev/stage/prod parity; new region/account in hours not weeks.
3. **Review & audit** — infrastructure changes become PRs: diffed, reviewed, versioned; git history *is* the change log.
4. **Disaster recovery / documentation** — the repo is executable documentation; rebuild from scratch is `apply`.
(Also fine: testing infra changes, cost visibility via plan.)

### C2 — Terraform state (6 pts)

State maps **your config names → real-world resource IDs** (plus attributes/outputs). Required because the cloud has no idea which of its resources your config "owns" — without state, Terraform can't diff desired vs actual or know what to destroy. Remote (S3+locking, Terraform Cloud): shared truth for the team and CI. Locked: two concurrent applies interleaving API calls corrupt state and duplicate/orphan real resources. Encrypted: state contains **secrets in plaintext** (DB passwords, keys). No lock → concurrent-apply corruption; the war story is orphaned billing-generating resources no one manages.

### C3 — count vs for_each (5 pts)

`count` identifies instances **by index**: removing element 0 of the list *shifts every subsequent index*, so Terraform sees "instance 1 changed to what 0 was" → plans to **destroy and recreate resources that didn't logically change** (potentially your production DB). `for_each` keys instances by **stable map/set keys** — removing one key touches only that resource. Default: `for_each` for anything with identity; `count` only for "N identical, interchangeable copies" or boolean `count = var.enabled ? 1 : 0`.

### C4 — Ordering (4 pts)

Terraform builds a DAG from **implicit references** — `aws_instance.web.subnet_id = aws_subnet.a.id` creates the edge; parallelizes everything unordered. `depends_on` is only for dependencies **invisible in the config**: e.g., an app that needs an IAM policy *attachment* to exist though it references only the role, or eventual-consistency ordering. If you're writing `depends_on` often, your references are wrong.

### C5 — The tools (4 pts)

**Terraform:** cloud-agnostic engine, HCL, explicit state, huge provider ecosystem — the default. **CloudFormation:** AWS-native, state managed by AWS (stacks), rollback built-in, verbose, AWS-only. **CDK:** real code (Python/TS) that *synthesizes* CloudFormation — loops/abstractions/tests; you inherit CFN's engine. **Ansible:** procedural configuration management (packages, files, services on existing machines) — complements, not replaces, provisioning tools; agentless over SSH.

---

## Section D (15 pts)

### D1 — CI / CD / CD (3 pts)

**CI:** every merge triggers build + tests — integration problems surface in hours. **Continuous Delivery:** every green build is *deployable*; release is a **human decision** (button). **Continuous Deployment:** every green build ships to prod automatically — release is a *non-event*; requires serious test confidence + monitoring + fast rollback.

### D2 — Release strategies (4 pts)

**Blue/green:** two full environments, instant traffic flip, instant rollback; costs 2× infra and in-flight state care (connections, jobs). **Canary:** small % of real traffic on the new version, watch metrics, ramp; costs metric maturity + time, and needs backward compatibility during the overlap. **Feature flags:** deploy ≠ release — code ships dark, enabled per cohort; costs flag-management debt and testing matrix growth (and flags must be cleaned up).

### D3 — Rolling + expand/contract (4 pts)

During a rolling deploy, **old and new versions serve simultaneously** against the *same database* — any breaking schema/API change 500s the old pods. The pattern: **expand → migrate → contract**: (1) additive change (new column/endpoint, nullable/dual-write), deploy code that writes both/reads either; (2) backfill and switch reads; (3) only when nothing references the old shape, remove it. Each step is independently deployable and reversible.

### D4 — Git mechanics (4 pts)

**Merge:** preserves both histories, adds a merge commit — truthful, noisier. **Rebase:** replays your commits onto a new base — linear history, **new hashes**. **Squash:** collapses a branch to one commit — clean mainline, loses granularity. Golden rule: **never rebase shared/pushed branches** — rewriting published history forks every collaborator. `git bisect`: binary-search history for the commit that introduced a bug (`bisect run` automates with a test script — ~10 steps for 1000 commits). `git reflog`: local log of where HEAD *has been* — recovers "lost" commits after bad resets/rebases.

---

## Section E (15 pts)

### E1 — Signals (3 pts)

SIGTERM: polite, catchable — "finish requests, close connections, then exit." SIGKILL: uncatchable termination — no cleanup, in-flight work lost. Exec-form `ENTRYPOINT ["python", "app.py"]` makes your process **PID 1** so it *receives* SIGTERM; shell form makes `sh` PID 1, which doesn't forward signals → every `docker stop` waits the grace period then SIGKILLs your app. (Grace chain: `docker stop` = SIGTERM, wait ~10 s, SIGKILL.)

### E2 — "Server is slow" (3 pts)

Structured sweep: `uptime`/load (runnable queue vs cores) → `top`/`htop` (CPU-bound? which process? user vs iowait vs steal) → memory: free/available, swap activity (`vmstat` — swapping = death) → disk: `iostat -x` (%util, await) → network: `ss -s`, retransmits, connection counts → app layer: p99 vs p50 (queueing), slow-query log, GC/GIL, connection-pool saturation. Narrate hypotheses: "load 20 on 4 cores with 90% iowait → disk, not CPU → check what's writing."

### E3 — df vs du (3 pts)

Two classic causes: (1) a process holds **deleted files open** — space isn't reclaimed until the fd closes (`lsof +L1` / `lsof | grep deleted`; the fix is restarting/reloading the process, typically a logger whose file was rotated by deletion); (2) files hidden **under a mount point** (written to `/data` before the volume mounted over it — unmount to see).

### E4 — Safe/idempotent HTTP (3 pts)

Safe (no state change): GET, HEAD, OPTIONS. Idempotent (N calls ≡ 1): safe ones + PUT, DELETE. POST is neither — and networks are unreliable: a client that times out **cannot know whether the POST executed**, so it must retry, so duplicates are inevitable → the server needs an **idempotency key** (unique request ID stored with the result; replays return the stored result). This is the payments answer — give the Bold version.

### E5 — Resilience patterns (3 pts)

**Timeouts** (every remote call, always — the missing timeout is the outage), **retries with exponential backoff + jitter**, **circuit breaker** (stop hammering a dying dependency; fail fast, probe periodically), **bulkheads** (isolate pools so one slow dependency can't consume every thread/connection), plus graceful degradation (serve stale cache). Jitter: without it, all clients retry **in synchronized waves** — the thundering herd re-kills the recovering service at t=1s, 2s, 4s; randomization spreads the load.

---

## Grading note

Section C ≥ 18/25 is the hard gate. If C2 (state) or C3 (count/for_each) were weak, redo `week3_infra/03_iac.md` and actually build the lab — "novice" was written down once; a repo of working Terraform is what contradicts it.

## Section F — Kubernetes (Bonus)

### F1 — Probes (4 pts)

(1) **Startup** failing → the container is restarted after the threshold; while it runs, the other probes are held off (for slow boots). (1) **Readiness** failing → the pod is **removed from the Service's endpoints** (no traffic) but not restarted. (1) **Liveness** failing → the **container is restarted**. (1) If liveness checks the database, a database blip fails liveness on *every* pod at once → mass restarts and a reconnect storm, turning a short dependency problem into a full outage. Dependencies belong in readiness; liveness checks only the process itself.

### F2 — Pod termination (3 pts)

(1) The pod becomes Terminating; **in parallel** it's removed from endpoints and the kubelet runs the `preStop` hook, then sends SIGTERM; after `terminationGracePeriodSeconds` (default 30 s) → SIGKILL. (1) Endpoint removal propagates to every node/load balancer with a delay, so new requests can still arrive just after SIGTERM — a pod that exits immediately fails them. (1) Zero-drop recipe: a short `preStop` sleep, a SIGTERM handler that fails readiness, drains in-flight requests and closes pools within the grace period, and `maxUnavailable: 0` (with `maxSurge`) on the Deployment.

### F3 — Exit code 137 (3 pts)

(1) 137 = 128 + 9: the container was **SIGKILLed** — in Kubernetes almost always **OOMKilled** for exceeding its memory limit. (1) Confirm with `kubectl describe pod` (Last State: Terminated, Reason: OOMKilled) and the restart count; `kubectl logs --previous` shows output before the kill, with no traceback. (1) Exceeding the **memory** limit kills the container; exceeding the **CPU** limit only **throttles** it (latency spikes, no restart).
