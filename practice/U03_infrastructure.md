# U3 · Infrastructure — Practice

> Infrastructure questions in senior interviews are rarely "what is Docker"; they're "your deploy dropped requests — why?" and "the queue processed the same message twice — why?". This unit gives you those incidents in miniature: a container that ignores SIGTERM, a deploy that drops traffic, an SQS visibility timeout that duplicates work, and a Terraform state you corrupt on purpose.

| | |
|---|---|
| **Chapters** | `week3_infra/01_docker.md` … `06_networks.md` |
| **Exam** | `exams/EXAM_week3.md` |
| **Practice day** | P3.1 Zero-downtime deploy, P3.2 CI/CD with gates, P3.3 IaC state under stress (short on time: P3.1 + P3.2) |
| **Feeds pypay** | `docker-compose.yml`, graceful shutdown, the CI pipeline, the optional Terraform deploy |
| **Setup** | Docker Desktop, a GitHub repo for `practice-lab`, `terraform` or `tofu` CLI, `boto3` for ElasticMQ (`--profile sqs`) |

---

## Drills

### D3.1 — The rebuild that should take 2 seconds
- **After:** `week3_infra/01_docker.md`
- **Time:** 45 min · **Type:** measurement · **Tools:** `docker build`, `docker images`
- **Question:** Why does changing one line of Python rebuild all dependencies, and why is the image 1 GB?
- **Predict:** rebuild time after a one-line code change, and image size, for the naive vs the layered Dockerfile.

**Do**

1. Naive: `FROM python:3.12`, `COPY . .`, `RUN pip install -r requirements.txt`. Build, change a line, rebuild — time both.
2. Layered: `FROM python:3.12-slim`, copy only `requirements.txt` (or `pyproject.toml` + lock) → install → then copy code; add `.dockerignore`. Then multi-stage (build wheels in one stage, copy into a slim runtime).
3. `docker history <image>` to see which layer is heavy.

**Record:** first build, rebuild after code change, and size for each of the three.

**Say it:** "Docker caches layers top-down and invalidates everything after the first change, so dependencies go before code. Slim base plus multi-stage took my image from N MB to M MB, and a code change rebuilds in seconds."

### D3.2 — Why `docker stop` takes 10 seconds
- **After:** `week3_infra/01_docker.md`
- **Time:** 40 min · **Type:** failure-first · **Tools:** `docker stop`, `time`
- **Question:** Why doesn't your app shut down cleanly in a container?
- **Predict:** `time docker stop` for shell-form `CMD python app.py` vs exec-form `CMD ["python", "app.py"]`, with and without a SIGTERM handler.

**Do**

1. `app.py` prints on SIGTERM and exits after finishing a fake in-flight job (2 s).
2. Four builds: shell vs exec form × handler vs none. `time docker stop` each; read `docker logs`.
3. Bonus: `docker run --init` and what tini does for zombies.

**Record:** stop time and whether the handler ran, for the four variants.

**Say it:** "With the shell form, PID 1 is `/bin/sh`, which doesn't forward SIGTERM, so Docker waits 10 s and SIGKILLs. Exec form makes Python PID 1, and as PID 1 it gets no default signal handling — I install a handler or use `--init`."

### D3.3 — SQS at-least-once, made visible
- **After:** `week3_infra/02_aws.md`
- **Time:** 50 min · **Type:** failure-first · **Tools:** compose profile `sqs` (ElasticMQ), `boto3`
- **Question:** How can a message be processed twice in SQS without any bug in SQS?
- **Predict:** duplicate processings for 1 000 messages when processing takes 8 s and the visibility timeout is 5 s, with 5 consumers.

**Do**

1. `docker compose -f harness/docker-compose.yml --profile sqs up -d`; boto3 with `endpoint_url="http://localhost:9324"`, `region_name="elasticmq"`, any keys.
2. Queue with `VisibilityTimeout=5`; 5 consumers that sleep 1–8 s then delete. Log `(message_id, receive_count)`; count messages processed more than once.
3. Fix A: `change_message_visibility` heartbeat. Fix B: idempotent processing with an inbox table. Compare.

**Record:** duplicates for naive, A, B.

**Say it:** "SQS hides a received message for the visibility timeout; if I don't delete it in time, it reappears and another consumer takes it. That's at-least-once by design — I extend visibility for long jobs and make the handler idempotent anyway."

### D3.4 — Drift: when reality and the state file disagree
- **After:** `week3_infra/03_iac.md`
- **Time:** 45 min · **Type:** failure-first · **Tools:** `terraform`/`tofu` with the `kreuzwerker/docker` provider
- **Question:** What happens when someone changes infrastructure by hand?
- **Predict:** what `plan` shows after you `docker rm -f` a container Terraform created, and after you change its env by hand.

**Do**

1. Terraform a Docker network + Postgres container + volume. `apply`.
2. Delete the container manually → `plan`. Recreate it with a different port by hand → `plan`. `terraform import` a container created outside Terraform.
3. Add `lifecycle { prevent_destroy = true }` to the volume and try to destroy.

**Record:** the plan summaries (`N to add, M to change, K to destroy`) for each step.

**Say it:** "Terraform compares desired config, recorded state, and real infrastructure. Manual changes show up as drift on the next plan — and the dangerous ones are those that force replacement of stateful resources, which is why I protect them."

### D3.5 — CI time, before and after caching
- **After:** `week3_infra/04_cicd.md`
- **Time:** 50 min · **Type:** measurement · **Tools:** GitHub Actions on `practice-lab`
- **Question:** Where does CI time go and what actually speeds it up?
- **Predict:** pipeline duration with no cache vs cached dependencies vs parallel jobs.

**Do**

1. Workflow: checkout, setup-python, install deps, ruff, mypy, pytest. Push three times; note durations.
2. Add dependency caching (`actions/setup-python` `cache: pip`, or `astral-sh/setup-uv` with caching). Push three times.
3. Split lint/type/test into parallel jobs; add `concurrency:` to cancel superseded runs.

**Record:** median duration per configuration, and the slowest step in each.

**Say it:** "I measured before optimizing: installs were N % of the run. Caching keyed on the lock file and parallel jobs took the pipeline from X to Y minutes. Fast CI is a feature — people stop running slow pipelines locally."

### D3.6 — Too many open files
- **After:** `week3_infra/05_unix.md`
- **Time:** 40 min · **Type:** failure-first · **Tools:** `lsof`, `ulimit`, `/proc` (Linux container)
- **Question:** A service starts failing after hours with `OSError: [Errno 24]`. How do you find it?
- **Predict:** how many requests a server that leaks one socket per request survives with `ulimit -n 256`.

**Do**

1. In a `python:3.12-slim` container: `ulimit -n 256`, run a server whose handler opens a connection to `flaky_server` and never closes it.
2. Hammer it until it fails. Meanwhile `ls /proc/<pid>/fd | wc -l` and `lsof -p <pid> | tail`.
3. Fix with a context manager / shared client; repeat.

**Record:** requests until failure; fd count growth; fd count after the fix.

**Say it:** "Every socket and file is a descriptor counted against a per-process limit. I watch the fd count like memory — a monotonically growing number is a leak, and `lsof` shows exactly what's held."

### D3.7 — Where the first byte's time goes
- **After:** `week3_infra/06_networks.md`
- **Time:** 30 min · **Type:** measurement · **Tools:** `curl -w`, `dig`
- **Question:** Of the 300 ms to the first byte, how much is DNS, TCP, TLS and the server?
- **Predict:** the split for a public HTTPS API from Bern (or wherever you are).

**Do**

```bash
curl -so /dev/null -w 'dns %{time_namelookup}\ntcp %{time_connect}\ntls %{time_appconnect}\nttfb %{time_starttransfer}\ntotal %{time_total}\n' https://api.github.com
dig api.github.com +stats | grep "Query time"; dig api.github.com +stats | grep "Query time"
```
Run 5 times; then the same with `--http1.1` and `--tlsv1.2 --tls-max 1.2`.

**Record:** the five phases (median), TLS 1.2 vs 1.3 handshake time, DNS cold vs cached.

**Say it:** "The first request pays DNS, a TCP round trip and the TLS handshake before the server does anything — I measured N ms of setup vs M ms of server time. That's why connection reuse and keeping services close to their dependencies matter."

### D3.8 — Break a pod three ways
- **After:** `week3_infra/07_kubernetes.md`
- **Time:** 60 min · **Type:** failure-first · **Tools:** kind or minikube, `kubectl`, `hammer.py`
- **Question:** How does a service behave on Kubernetes when it runs out of memory, when a dependency fails, and during a rollout?
- **Predict:** failed requests during `kubectl rollout restart` at 100 rps, with and without a preStop sleep and SIGTERM handler.

**Do**

1. Deploy a small API (any FastAPI app or `flaky_server.py` in an image) with 3 replicas, a Service, and probes as in the chapter.
2. Set the memory limit to 64Mi and load it until `OOMKilled`; find it with `kubectl describe pod`.
3. Put a dependency check into the liveness probe, make the dependency fail, watch every pod restart; move it to readiness and repeat.
4. `kubectl port-forward` + `hammer.py … --rps 100 -t 60 --timeline`, then `kubectl rollout restart deploy/<name>` — count errors; add the preStop sleep + SIGTERM handling and repeat.

**Record:** the OOMKilled evidence; restarts with liveness vs readiness checks; errors during the rollout before/after.

**Say it:** "On Kubernetes I check three things: memory limits I've actually measured, dependencies only in readiness so a database blip doesn't restart the fleet, and a shutdown sequence — preStop delay, SIGTERM drain — that took rollout errors from N to zero."

---

## Practice day

### P3.1 — Deploy without dropping a request
- **Type:** failure-first · **Time:** 150 min · **Tools:** `hammer.py --timeline`, Docker Compose, nginx (or Traefik)
- **Question:** "How do you deploy without downtime? What happens to in-flight requests?"
- **Hypothesis to write first:** failed requests during `docker compose up -d --force-recreate api` under 200 rps, before any fix.

**Build the wrong way.** `api` (FastAPI + uvicorn, one endpoint that takes 200 ms and writes to Postgres) and `postgres` in Compose; `api` starts immediately (no wait for the DB). Then two replicas `api1`, `api2` behind nginx.

**Break it.**
```bash
python harness/hammer.py http://127.0.0.1:8080/work -c 40 --rps 200 -t 60 --timeline --csv deploy.csv &
sleep 15; docker compose up -d --force-recreate api1; sleep 15; docker compose up -d --force-recreate api2
```
Also: `docker compose down && docker compose up -d` cold — does the API crash-loop before Postgres is ready?

**Decisions you make live**

1. Startup: `depends_on: condition: service_healthy`, retry-on-connect in the app, or both?
2. Shutdown order: stop accepting (readiness fails) → drain in-flight → exit. Who tells nginx? (Passive health checks, `max_fails`, or an orchestrator.)
3. uvicorn's `--timeout-graceful-shutdown`, Compose `stop_grace_period`, and how they relate to your slowest request.
4. Database migrations in the same deploy: expand/contract or downtime?

**Fix and re-measure.** Same hammer timeline; target 0 non-2xx during a rolling restart. Keep the per-second table as evidence.

**Done when**

- [ ] Per-second error counts for the naive and fixed deploys
- [ ] Cold start no longer crash-loops (or retries are visible and bounded)
- [ ] `evidence.py check` passes

**Feeds the lab:** pypay's Compose file, graceful shutdown in the API and worker.

### P3.2 — A CI/CD pipeline with gates you'd trust
- **Type:** build + failure-first · **Time:** 150 min · **Tools:** GitHub Actions, `pytest-randomly`, Trivy, GHCR
- **Question:** "Walk me through your ideal pipeline from commit to production."
- **Hypothesis to write first:** pipeline duration and which gate catches each of four planted problems.

**Build.** Jobs: lint (ruff), types (mypy), unit, integration (Postgres `services:` container), build image, scan (`aquasecurity/trivy-action`), push to GHCR on `main` only, deploy to an `environment: production` with required reviewers (the deploy can be a placeholder step).

**Break it.** Plant four problems on branches and push each: an order-dependent test (passes alone, fails with `-p randomly`), a dependency with a known CVE, a secret echoed to the logs, a migration that only fails against a real Postgres. Which gate catches which — and which slips through?

**Decisions you make live**

1. What blocks merge vs what only warns (CVE severity threshold?).
2. Integration tests: service container vs Testcontainers vs docker compose in CI.
3. Secrets: repository secrets vs OIDC to a cloud role (no long-lived keys).
4. Image tags: `latest`, commit SHA, semver — and what you deploy.

**Fix and re-measure.** Every planted problem is caught by a named gate; pipeline duration still under your target.

**Done when**

- [ ] Table: planted problem → gate that caught it → time to feedback
- [ ] Median pipeline duration recorded
- [ ] `evidence.py check` passes

**Feeds the lab:** pypay's `.github/workflows/ci.yml`.

### P3.3 — Infrastructure as code: break the state
- **Type:** failure-first · **Time:** 120 min · **Tools:** `terraform`/`tofu`, Docker provider (or LocalStack / a free-tier AWS account)
- **Question:** "How do you manage Terraform state in a team? What goes wrong?"
- **Hypothesis to write first:** what happens when two people `apply` at the same time with local state.

**Build.** Modules for `network`, `postgres` (container + volume) and `app`; variables per environment (`dev`, `staging`) with workspaces or separate state.

**Break it.**

1. Two terminals, same local state, `apply` concurrently with different changes.
2. Delete `terraform.tfstate` and `plan` against existing resources.
3. Rename a resource in code — what does `plan` want to do to your database volume?

**Decisions you make live**

1. Remote state with locking (S3 + lock, or a Postgres backend for local practice — `backend "pg"`).
2. Renames: `moved {}` blocks vs `state mv`.
3. Module boundaries and what's an input vs an output.

**Fix and re-measure.** Postgres backend (your Compose Postgres) for state with locking: repeat the concurrent apply — the second waits or fails cleanly. The rename with a `moved` block plans zero changes.

**Done when**

- [ ] The three failure modes reproduced and described
- [ ] Locking demonstrated; rename planned with 0 destroys
- [ ] `evidence.py check` passes

**Feeds the lab:** the optional pypay Terraform deploy (lab week 8).

---

## Exam gate

- [ ] D3.2 and D3.3 done (signals and at-least-once are favourite questions)
- [ ] P3.1 passes `evidence.py check`, plus P3.2 or P3.3
- [ ] Then: `exams/EXAM_week3.md`
