# Week 3 Checkpoint Exam — Infrastructure

**Time: 90 minutes. No notes.**
**Total: 100 points.** Target ≥ 75 — these were your 1/4 areas, so a 75 here is a two-band improvement.

---

## Section A — Docker (20 pts)

**A1. (5)** Containerization vs virtualization. What exactly is virtualised in each? Name the two Linux kernel features containers rely on and what each controls.

**A2. (3)** Image vs container. What is the writable layer and what happens to it?

**A3. (4)** Given this Dockerfile, identify **four** problems and fix each:
```dockerfile
FROM python:3.13
COPY . /app
RUN pip install -r /app/requirements.txt
ENV DB_PASSWORD=hunter2
CMD python /app/main.py
```

**A4. (4)** How do two containers communicate by name? What is required for that to work, and do you need `-p`? What does `EXPOSE` actually do?

**A5. (4)** Named volume vs bind mount vs tmpfs — when each. What's the shadowing gotcha with bind mounts?

---

## Section B — AWS (25 pts)

**B1. (6)** Give your 45-second narrative of a system you've built on AWS. *(Grade yourself: did you describe a system with trade-offs, or list services?)*

**B2. (5)** SQS vs SNS vs EventBridge vs Kinesis. When would you use each? Design fan-out to three consumers with independent retry.

**B3. (4)** Security Group vs NACL — three differences. State the IAM policy evaluation order.

**B4. (5)** State your cloud security principles. Why are roles better than access keys?

**B5. (5)** Three causes of Lambda cold starts and their mitigations. Why must a Lambda handler be idempotent? Why does Lambda + RDS need a proxy?

---

## Section C — IaC (25 pts) ⚠️ *the explicit "novice" gap*

**C1. (6)** What problems does IaC solve? Name four, with the mechanism for each.

**C2. (6)** What is Terraform state? Why is it required, why must it be remote, locked, and encrypted, and what happens without a lock?

**C3. (5)** `count` vs `for_each` — describe the failure mode precisely and say which you default to.

**C4. (4)** How does Terraform determine resource ordering? When is `depends_on` actually needed?

**C5. (4)** Terraform vs CloudFormation vs CDK vs Ansible — one line each on what distinguishes them.

---

## Section D — CI/CD and Git (15 pts)

**D1. (3)** CI vs Continuous Delivery vs Continuous Deployment.

**D2. (4)** Blue/green vs canary vs feature flags — when each, and what does each cost?

**D3. (4)** Why does rolling deployment require backward compatibility? Name and describe the pattern that provides it.

**D4. (4)** Merge vs rebase vs squash. State the golden rule of rebasing. What is `git bisect` for, and what is `git reflog` for?

---

## Section E — Unix and Networks (15 pts)

**E1. (3)** SIGTERM vs SIGKILL. Why does exec-form `ENTRYPOINT` matter for this?

**E2. (3)** "The server is slow." Walk through your diagnostic sequence, naming tools and what each tells you.

**E3. (3)** `df` says the disk is full; `du` doesn't account for it. Diagnose.

**E4. (3)** Safe vs idempotent HTTP methods. Why does POST require idempotency keys?

**E5. (3)** How do you make a service resilient to a slow dependency? Name four patterns and explain why retries need jitter.

---

## Section F — Kubernetes (Bonus, 10 pts)

**F1. (4 pts)** Readiness vs liveness vs startup probes — what happens when each fails? Why must a database check never be in the liveness probe?

**F2. (3 pts)** Walk through what happens when Kubernetes deletes a pod during a rolling update, and why a request can still arrive after SIGTERM. How do you make the rollout drop zero requests?

**F3. (3 pts)** A pod restarts repeatedly with exit code 137. What does that mean, how do you confirm it, and what's the difference between exceeding a memory limit and a CPU limit?

---

## Scoring

| Range | Verdict |
|---|---|
| 85–100 | These are no longer weaknesses. Strong improvement. |
| 75–84 | On target for a two-band jump. Re-drill the misses. |
| 60–74 | Redo the IaC and AWS days specifically — those carry the most scorecard weight. |
| < 60 | Redo Week 3. |

**Hard rule:** Section C (IaC) must score ≥ 18/25. It is the one gap the interviewer wrote down as "novice level" and explicitly expected you to close. A weak answer there next round confirms their original assessment; a strong one visibly contradicts it.

**Also complete:** the IaC lab deliverable — a public repo with working Terraform. That is the strongest possible answer to "what's your IaC experience."

Answers map to the `Self-check` section of each day's file.
