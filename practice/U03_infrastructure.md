# U3 · Infrastructure — Practice

> Infrastructure questions in senior interviews are rarely "what is Docker"; they're "your deploy dropped requests — why?" and "the queue processed the same message twice — why?". This unit gives you those incidents in miniature: a container that ignores SIGTERM, a deploy that drops traffic, an SQS visibility timeout that duplicates work, and a Terraform state you corrupt on purpose.

| | |
|---|---|
| **Chapters** | `week3_infra/01_docker.md` … `07_kubernetes.md` |
| **Exam** | `exams/EXAM_week3.md` |
| **Practice day** | P3.1 Zero-downtime deploy, P3.2 CI/CD with gates, P3.3 IaC state under stress (short on time: P3.1 + P3.2) |
| **Feeds pypay** | `docker-compose.yml`, graceful shutdown, the CI pipeline, the optional Terraform deploy |
| **Setup** | Docker Desktop, a GitHub repo for `practice-lab`, `terraform` or `tofu` CLI, `boto3` for ElasticMQ (`--profile sqs`) |

---

## Drills

**Before the first drill.** Use the `practice-lab/` folder from `practice/00_PRACTICE_SYSTEM.md` §4 and run every command from there. Check that Docker runs: `docker version` must show a *Client* and a *Server*. Several drills use the small service `payments-api` from `week3_infra/01_docker.md` §3.1 and §3.4; if you built it in the Docker lab, keep the folder and the image `payments-api:1`. Create an evidence file before each drill and write the prediction into it:

```bash
python harness/evidence.py new u03-d3-1 --drill --unit U3 --project D3.1 --title "The rebuild that should take 2 seconds"
python harness/evidence.py add u03-d3-1 Hypothesis "naive rebuild 30 s, layered rebuild 2 s; image 1100 MB against 200 MB"
```

**About the numbers in the "Expected results" blocks.** Most drills here depend on Docker, a cluster or the internet, so their results vary. Each block says whether its numbers were **measured** (Linux, Python 3.10), **calculated**, or only **typical**. Your own numbers count.

### D3.1 — The rebuild that should take 2 seconds
- **After:** `week3_infra/01_docker.md`
- **Time:** 45 min · **Type:** measurement · **Tools:** `docker build`, `docker images`
- **Question:** Why does changing one line of Python rebuild all dependencies, and why is the image 1 GB?
- **Predict:** rebuild time after a one-line code change, and image size, for the naive vs the layered Dockerfile.

**Background.** An image is a stack of **layers**, one for each instruction that changes files. When you build again, Docker reuses a layer if the instruction, its input files and *all layers before it* are unchanged. After the first change, everything below runs again. A **multi-stage build** has several `FROM` lines; only the last stage becomes the image, and it copies what it needs from the others. (More: `week3_infra/01_docker.md` §3.3 and §3.4.)

**Do**

1. In a new folder, create `app.py` (one `print` is enough) and a `requirements.txt` with some real packages: `fastapi`, `uvicorn`, `sqlalchemy`, `psycopg[binary]`, `pandas`.
2. Write three files, `Dockerfile.naive`, `Dockerfile.layered` and `Dockerfile.multi`:
    - **Naive:** `FROM python:3.12`, `WORKDIR /app`, `COPY . .`, `RUN pip install -r requirements.txt`, `CMD ["python", "app.py"]`.
    - **Layered:** `FROM python:3.12-slim`; copy only `requirements.txt` (or `pyproject.toml` + lock) → install with `--no-cache-dir` → then copy the code. Add a `.dockerignore` with `.git`, `.venv` and `__pycache__`.
    - **Multi-stage:** the first stage runs `pip wheel --wheel-dir /wheels -r requirements.txt`. A **wheel** is a ready-to-install package file. The second stage starts from `slim` and installs from these files.
3. Build each one, change a line in `app.py`, and build again. `--no-cache` makes the first build comparable:

```bash
time docker build --no-cache -f Dockerfile.naive -t reb:naive .
echo 'print("changed")' >> app.py
time docker build -f Dockerfile.naive -t reb:naive .
docker images reb                         # sizes of all variants
docker history reb:naive                  # one line per layer, with its size
```

4. In the output of the second build, look for the word `CACHED`.

**Record:** first build, rebuild after code change, and size for each of the three.

| Variant | first build | rebuild | size | heaviest layer |
|---|---|---|---|---|
| naive | | | | |
| layered | | | | |
| multi-stage | | | | |

<details markdown="1">
<summary><strong>Expected results and why</strong> (typical values; open after measuring)</summary>

| Variant | first build | rebuild | size |
|---|---|---|---|
| naive | 40 to 90 s | almost the same as the first | about 1.4 GB |
| layered | 20 to 60 s | 1 to 2 s | about 400 MB |
| multi-stage | a little longer | 1 to 2 s | about 400 MB, or more |

- **The rebuild:** in the naive file, `COPY . .` contains `app.py`. It changes, so the `pip install` below it runs again. In the layered file, only the last small copy runs.
- **The size:** the full `python:3.12` image has about 1 GB, with compilers and header files. `slim` has about 150 MB. `docker history` shows that the rest is your packages, mostly `pandas` and `numpy`.
- **Multi-stage surprises many people here.** It saves nothing when all packages exist as wheels. If you `COPY` the wheels into the last stage, they even stay there as an additional layer. It helps when the build needs a compiler. Copying a finished virtual environment (as in the chapter) or `RUN --mount=type=bind,from=builder,source=/wheels,target=/wheels pip install …` avoids the extra layer.

</details>

**If it doesn't work:** the rebuild isn't cached in the layered version → is `requirements.txt` copied alone, before the code? `pip` wants to compile something → there is no wheel for your platform; use the first stage without `slim`.

**Conclude:** order the instructions from "changes rarely" to "changes often". The base image decides most of the size, your packages the rest.

**Say it:** "Docker caches layers top-down and invalidates everything after the first change, so dependencies go before code. Slim base plus multi-stage took my image from N MB to M MB, and a code change rebuilds in seconds."

### D3.2 — Why `docker stop` takes 10 seconds
- **After:** `week3_infra/01_docker.md`
- **Time:** 40 min · **Type:** failure-first · **Tools:** `docker stop`, `time`
- **Question:** Why doesn't your app shut down cleanly in a container?
- **Predict:** `time docker stop` for shell-form `CMD python app.py` vs exec-form `CMD ["python", "app.py"]`, with and without a SIGTERM handler.

**Background.** `docker stop` sends the signal **SIGTERM** ("please finish") to the first process in the container, which has the number **PID 1**. After 10 s it sends **SIGKILL**, which no program can catch. The **shell form** `CMD python app.py` starts `/bin/sh -c "python app.py"`, so the shell can become PID 1. The **exec form** `CMD ["python", "app.py"]` starts Python directly. The kernel also treats PID 1 specially: a signal without a handler is ignored. (More: `week3_infra/01_docker.md` §3.6.)

**Do**

1. Write `app.py`: an endless loop of fake jobs. It prints `job start`, sleeps 2 s, and prints `job done`. Only if the environment variable `HANDLER` is `1`, it installs a SIGTERM handler that prints `SIGTERM` and sets a flag. The loop ends after the current job when the flag is set, and prints `clean exit`. Use `print(..., flush=True)`, or the last lines are lost.
2. Write `Dockerfile.shell` and `Dockerfile.exec`. They differ only in the `CMD` line. Build them as `stop:shell` and `stop:exec`.
3. Measure the four variants:

```bash
for form in shell exec; do for h in 0 1; do
  docker run -d --name s -e HANDLER=$h stop:$form > /dev/null; sleep 3
  echo "== $form, handler $h"
  docker exec s cat /proc/1/cmdline | tr '\0' ' '; echo       # who is PID 1?
  ( time docker stop s ) 2>&1 | grep -E 'real|total'          # bash prints "real", zsh "total"
  docker inspect -f 'exit code {{.State.ExitCode}}' s
  docker logs s | tail -3
  docker rm s > /dev/null
done; done
```

`/proc/1/cmdline` contains the command of process 1, with zero bytes between the words; `tr` turns them into spaces. Exit code 137 means "killed by SIGKILL" (128 + 9), and 143 "ended by SIGTERM" (128 + 15).

4. Bonus: `docker run --init` and what tini does for zombies. Repeat the variant "exec, handler 0" with `--init` and look at PID 1 again.

**Record:** stop time and whether the handler ran, for the four variants.

| Form | Handler | PID 1 | stop time | exit code | last log line |
|---|---|---|---|---|---|
| shell | no | | | | |
| shell | yes | | | | |
| exec | no | | | | |
| exec | yes | | | | |
| exec + `--init` | no | | | | |

<details markdown="1">
<summary><strong>Expected results and why</strong> (open after measuring)</summary>

The times were measured with a process as PID 1 in its own process namespace on Linux, without Docker:

| Form | Handler | PID 1 | stop time | exit code | last log line |
|---|---|---|---|---|---|
| shell | no | `/bin/sh` | 10.4 s | 137 | `job start` |
| shell | yes | `/bin/sh` | 10.4 s | 137 | `job start`; **the handler never ran** |
| exec | no | `python` | 10.4 s | 137 | `job start` |
| exec | yes | `python` | 0.5 s (0 to 2 s) | 0 | `clean exit` |
| exec + `--init` | no | `docker-init` | well below 1 s (expected) | 143 | `job start` |

- **Shell form:** the shell receives SIGTERM and doesn't pass it on.
- **Exec form without a handler:** Python gets the signal, but the kernel ignores it for PID 1, because Python installs no handler for SIGTERM.
- **Exec form with a handler:** the time is the rest of the current job.
- **`--init`** starts **tini**, a tiny program, as PID 1. It passes signals on. Python now has another number, so the normal reaction to SIGTERM works again: it ends at once, in the middle of the job. Tini also collects **zombies**, finished processes whose exit status nobody has read.

If your shell variant shows `python` as PID 1, your `/bin/sh` replaced itself with the single command. Some shells do this. Don't rely on it.

</details>

**If it doesn't work:** no log lines → `flush=True` is missing. The handler variant also needs 10 s → the job is longer than 10 s, or the flag isn't checked.

**Conclude:** exec form, a handler that lets the current job finish, and a grace period longer than the longest job. All three are needed.

**Say it:** "With the shell form, PID 1 is `/bin/sh`, which doesn't forward SIGTERM, so Docker waits 10 s and SIGKILLs. Exec form makes Python PID 1, and as PID 1 it gets no default signal handling — I install a handler or use `--init`."

### D3.3 — SQS at-least-once, made visible
- **After:** `week3_infra/02_aws.md`
- **Time:** 50 min · **Type:** failure-first · **Tools:** compose profile `sqs` (ElasticMQ), `boto3`
- **Question:** How can a message be processed twice in SQS without any bug in SQS?
- **Predict:** how many of 100 messages are processed more than once when processing takes 1 to 8 s and the visibility timeout is 5 s, with 5 consumers.

**Background.** Receiving a message from **SQS**, Amazon's queue service, doesn't remove it. The message becomes invisible for the **visibility timeout**. The consumer must delete it in this time, or it appears again and another consumer gets it. Each receive gives a new **receipt handle**, a ticket for the delete; the ticket of an earlier receive may no longer work. **ElasticMQ** is a small server that speaks the same protocol on your computer. (More: `week3_infra/02_aws.md` §2.9.)

**Do**

1. Start the queue server and install the client library:

```bash
docker compose -f harness/docker-compose.yml --profile sqs up -d
uv add boto3
```

2. Create the client and the queue. The keys are not checked, but `boto3` insists on having some:

```python
import boto3

sqs = boto3.client(
    "sqs",
    endpoint_url="http://localhost:9324",
    region_name="elasticmq",
    aws_access_key_id="x",
    aws_secret_access_key="x",
)
url = sqs.create_queue(QueueName="payments", Attributes={"VisibilityTimeout": "5"})["QueueUrl"]
```

3. Write `consumers.py`. A producer thread sends one message **every 2 seconds**, 100 in total. Five consumer threads do this in a loop:

```text
receive (MaxNumberOfMessages=1, WaitTimeSeconds=1, AttributeNames=["ApproximateReceiveCount"])
nothing received: try again
log (message_id, receive_count) with the time
sleep a random time between 1 and 8 s              # the "work"
processed[message_id] += 1
delete the message with its ReceiptHandle
```

Stop when the queue has been empty for 15 s. Count the messages with `processed > 1`. The run needs about 4 minutes.

4. **Fix A, a heartbeat:** while it works, the consumer calls `change_message_visibility(QueueUrl=…, ReceiptHandle=…, VisibilityTimeout=5)` every 2 s, from a second thread or between short pieces of work.
5. **Fix B, idempotent processing with an inbox table:** without the heartbeat, but before the effect the consumer inserts the message id into a table with a primary key (`sqlite3` or PostgreSQL). If the row already exists, it skips the effect and deletes the message. The insert and the effect belong in one transaction. Count the *effects*.

**Record:** duplicates for naive, A, B.

| Variant | receives | messages processed twice or more | effects |
|---|---|---|---|
| naive | | | |
| A heartbeat | | | |
| B inbox | | | |

<details markdown="1">
<summary><strong>Expected results and why</strong> (from a simulation of these rules, not from ElasticMQ)</summary>

| Variant | receives | messages processed twice or more | effects |
|---|---|---|---|
| naive | 150 to 165 | 33 to 40 | 150 to 165 |
| A heartbeat | 100 | 0 | 100 |
| B inbox | 150 to 165 | 33 to 40 received again | **100** |

- **The probability:** the time is evenly spread between 1 and 8 s, so 3/7 = 43% of the jobs need more than 5 s. For most of these, an idle consumer takes the message before the first one has finished.
- **Some messages are processed four or five times.** The second consumer can be too slow as well.
- **Why the slow producer?** If all messages are in the queue from the start, a returned message waits behind the others, and its first consumer usually deletes it in time. In the simulation only 3 of 100 were processed twice. So duplicates appear when the queue is nearly *empty* and consumers are idle, and a load test with a full queue hides the problem.
- **If every job needs 8 s,** each message comes back again and again and may never leave the queue. This is why real queues have a **dead-letter queue** with a maximum receive count.
- **A isn't enough alone.** A consumer that crashes after the work and before the delete still causes a second processing. B covers that case too. A saves work, B protects correctness.

</details>

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. `response.get("Messages", [])`: the key is missing when nothing arrived.
2. The count is in `message["Attributes"]["ApproximateReceiveCount"]`, as text. `boto3` calls the newer parameter `MessageSystemAttributeNames`; use the one that your server understands.
3. A `sqlite3` connection may be used only in the thread that created it. Open one per consumer.

</details>

**If it doesn't work:** `Could not connect to the endpoint URL` → `docker compose -f harness/docker-compose.yml --profile sqs ps`. Old messages from the last run → `sqs.purge_queue(QueueUrl=url)`.

**Conclude:** a timeout that is too short creates duplicates, one that is too long delays the recovery after a crash. So: a moderate timeout, a heartbeat, and idempotent handlers.

**Say it:** "SQS hides a received message for the visibility timeout; if I don't delete it in time, it reappears and another consumer takes it. That's at-least-once by design — I extend visibility for long jobs and make the handler idempotent anyway."

### D3.4 — Drift: when reality and the state file disagree
- **After:** `week3_infra/03_iac.md`
- **Time:** 45 min · **Type:** failure-first · **Tools:** `terraform`/`tofu` with the `kreuzwerker/docker` provider
- **Question:** What happens when someone changes infrastructure by hand?
- **Predict:** what `plan` shows after you `docker rm -f` a container Terraform created, and after you create a container with the same name by hand.

**Background.** Terraform compares three things: your **code** (what you want), the **state** file (what it created, with the real IDs), and **reality** (what the provider's API reports now). **Drift** is a difference between state and reality. `terraform plan` shows what would be done, and `apply` does it. (More: `week3_infra/03_iac.md` §2.5 to §2.7.) The commands are the same for OpenTofu; write `tofu` instead of `terraform`.

**Do**

1. In a new folder, save this as `main.tf`:

```hcl
terraform {
  required_providers {
    docker = {
      source  = "registry.opentofu.org/kreuzwerker/docker"
      version = "~> 4.5"
    }
  }
}

provider "docker" {}

variable "db_password" {
  type    = string
  default = "lab"
}

resource "docker_network" "lab" {
  name = "tf-lab"
}

resource "docker_volume" "pgdata" {
  name = "tf-pgdata"
}

resource "docker_image" "postgres" {
  name         = "postgres:17"
  keep_locally = true
}

resource "docker_container" "db" {
  name    = "tf-db"
  image   = docker_image.postgres.image_id
  restart = "no"
  env     = ["POSTGRES_PASSWORD=${var.db_password}"]

  ports {
    internal = 5432
    external = 5440
  }
  volumes {
    volume_name    = docker_volume.pgdata.name
    container_path = "/var/lib/postgresql/data"
  }
  networks_advanced {
    name = docker_network.lab.name
  }
}
```

The provider's address starts with `registry.opentofu.org`, because recent versions can fail their signature check when they are installed through HashiCorp's registry.

2. `export DOCKER_HOST="$(docker context inspect --format '{{.Endpoints.docker.Host}}')"`, so that the provider finds Docker. Then `terraform init`, `terraform apply`, and `terraform plan`, which should say `No changes`.
3. Make these changes one after another. After each one, run `terraform plan`, write down the last line, and return to the clean state with `apply`:
    - **a.** `docker rm -f tf-db`
    - **b.** `docker rm -f tf-db`, and create one by hand with another port: `docker run -d --name tf-db -e POSTGRES_PASSWORD=lab -p 5441:5432 postgres:17`. Run `plan` **and** `apply`. Repair it.
    - **c.** `docker update --restart=always tf-db`
    - **d.** In the code: `terraform plan -var db_password=new`
4. **Adopt an object.** `docker run -d --name legacy-web nginx:alpine`. Write a resource `docker_container.legacy` for it, then `terraform import docker_container.legacy "$(docker inspect -f '{{.Id}}' legacy-web)"`. Look at the plan before you apply anything.
5. Add `lifecycle { prevent_destroy = true }` to the volume and run `terraform destroy`. Then delete the *whole block* of the volume and its use in the container from the code, and run `plan` (don't apply).

**Record:** the plan summaries (`N to add, M to change, K to destroy`) for each step.

| Step | summary of the plan | what apply does |
|---|---|---|
| a container deleted | | |
| b same name by hand | | |
| c restart policy changed | | |
| d password in the code | | |
| 4 after import | | |
| 5 destroy with protection | | |

<details markdown="1">
<summary><strong>Expected results and why</strong> (expected from the rules, not run; the details depend on the provider version)</summary>

| Step | summary of the plan | what apply does |
|---|---|---|
| a | 1 to add, 0 to change, 0 to destroy | creates it again; the data is still in the volume |
| b | 1 to add | **fails:** the container name is already in use |
| c | 0 to add, 1 to change | sets `restart` back to `no` |
| d | 1 to add, 0 to change, **1 to destroy** | replaces the container |
| 4 | probably a replacement | – |
| 5 | an error: `Instance cannot be destroyed` | nothing at all is destroyed |

- **b:** the state contains the *ID* of the old container, not its name. Terraform looks for this ID, finds nothing, and plans a new one. It doesn't notice your container until Docker refuses the name. Repair: delete it by hand, or import it.
- **d:** the environment and the ports of a container can't be changed after it is created, so the plan says `# forces replacement`. ⚠️ The database password still doesn't change: the PostgreSQL image reads this variable only when the data directory is empty. The plan was successful, and the result isn't what you wanted.
- **4:** your code describes only a part of the real container. Read which lines force the replacement and add them, until the plan shows no changes.
- **5:** the protection is a part of the resource block. When you delete the block, you delete the protection too, and the plan wants to destroy the volume. Only a review of the plan, or a protection in the cloud itself (such as deletion protection of a database), helps here.

</details>

**If it doesn't work:** `Cannot connect to the Docker daemon` → `DOCKER_HOST` is empty in this terminal. The plan shows changes directly after `apply` → read the attribute, and write its real value into the code.

**Clean up:** remove `prevent_destroy`, then `terraform destroy` and `docker rm -f legacy-web`.

**Conclude:** read the plan for the word *destroy* first, and then for the reason.

**Say it:** "Terraform compares desired config, recorded state, and real infrastructure. Manual changes show up as drift on the next plan — and the dangerous ones are those that force replacement of stateful resources, which is why I protect them."

### D3.5 — CI time, before and after caching
- **After:** `week3_infra/04_cicd.md`
- **Time:** 50 min · **Type:** measurement · **Tools:** GitHub Actions on `practice-lab`
- **Question:** Where does CI time go and what actually speeds it up?
- **Predict:** pipeline duration with no cache vs cached dependencies vs parallel jobs.

**Background.** **CI** (continuous integration) runs checks for each push on a fresh machine, called a **runner**. Fresh means that every package must be downloaded again. A **cache** saves a folder between runs under a **key**, usually a hash of the lock file: a new lock file gives a new key. Steps in one job run one after another; separate jobs run in parallel, each on its own runner. (More: `week3_infra/04_cicd.md` §2.1, §2.5 and §2.11.)

**Do**

1. `practice-lab` needs a repository on GitHub, a `pyproject.toml` with `uv.lock`, and the development tools: `uv add --dev ruff mypy pytest`. For a visible effect, add a few big packages, such as `pandas` and `sqlalchemy`. Create a small folder `ci_demo/` with one function in `rates.py` and one test in `test_rates.py`. The pipeline checks only this folder. The rest of the lab repository contains wrong versions on purpose, and several files with the same name, which `mypy` refuses.
2. Save this as `.github/workflows/ci.yml`. It is variant 1, everything in one job and without a cache:

```yaml
name: CI
on: push
permissions:
  contents: read
jobs:
  all:
    runs-on: ubuntu-latest
    timeout-minutes: 10
    steps:
      - uses: actions/checkout@v7
      - uses: astral-sh/setup-uv@36300bab3f61b84e19f32b6bd26b7897f3c7e951 # v10.4.2
        with:
          python-version: "3.14"
          enable-cache: false
      - run: uv sync --locked
      - run: uv run ruff check ci_demo
      - run: uv run mypy ci_demo
      - run: uv run pytest ci_demo
```

`enable-cache: false` is important for the comparison, because this action uses its cache by default on GitHub's machines.

3. Push three times and note the durations. An empty commit is enough:

```bash
git commit --allow-empty -m "ci timing" && git push
gh run list --workflow ci.yml --limit 3          # the last three runs with their duration
gh run view <run-id>                             # duration of each job
```

`gh` is GitHub's command-line tool. The duration of each step is on the web page of the run.

4. **Variant 2:** `enable-cache: true`. The first run fills the cache, so don't count it. Push three more times. For comparison, try `actions/setup-python` with `cache: pip` and a `requirements.txt`.
5. **Variant 3:** three jobs, `lint`, `types` and `test`, each with its own checkout, setup and install. Add this at the top level, so that a new push stops the old run of the same branch:

```yaml
concurrency:
  group: ci-${{ github.ref }}
  cancel-in-progress: true
```

(Not for a workflow that also deploys: it would stop a deployment halfway.)

**Record:** median duration per configuration, and the slowest step in each.

| Variant | total time (median) | install step | slowest step | sum of all jobs |
|---|---|---|---|---|
| 1 one job, no cache | | | | |
| 2 cache | | | | |
| 3 cache + parallel jobs | | | | |

<details markdown="1">
<summary><strong>What you will probably see, and why</strong> (typical, not measured)</summary>

- A small project needs about 40 to 60 s in total. A good part of it is not yours: starting the runner, checkout, setup.
- **With `uv`, the cache saves only a few seconds**, because downloads from PyPI to GitHub's machines are very fast, and loading the cache takes time too. With `pip` and large packages the gain is bigger. Your measurement decides, not the general advice.
- **Parallel jobs** shorten the total time to the longest job. The sum of all jobs grows, because each repeats checkout and install. In private repositories you pay for this sum. Three jobs of 25 s are worth little; three jobs of 5 minutes are worth a lot.
- For most real services, the tests are the largest part. Then `pytest -n auto` (from `pytest-xdist`) or fewer slow tests help more than any cache.

</details>

**If it doesn't work:** `uv sync --locked` fails → `uv.lock` isn't committed or is out of date; run `uv lock`. `pytest` ends with exit code 5 → it found no tests; add one. `ruff` or `mypy` complains about other folders → give them `ci_demo` and not the dot. The cache is never found → the key contains the lock file; did it change?

**Conclude:** find the slowest step first. A cache is only an optimisation: the pipeline must also work when it is empty.

**Say it:** "I measured before optimizing: installs were N % of the run. Caching keyed on the lock file and parallel jobs took the pipeline from X to Y minutes. Fast CI is a feature — people stop running slow pipelines locally."

### D3.6 — Too many open files
- **After:** `week3_infra/05_unix.md`
- **Time:** 40 min · **Type:** failure-first · **Tools:** `lsof`, `ulimit`, `/proc` (Linux container)
- **Question:** A service starts failing after hours with `OSError: [Errno 24]`. How do you find it?
- **Predict:** how many requests a server that leaks one socket per request survives with `ulimit -n 256`.

**Background.** Each open file, socket or pipe of a process has a number, its **file descriptor** (fd). The kernel limits how many a process may have; `ulimit -n` shows and sets this limit for the current shell and the programs it starts. At the limit, every `open()`, `accept()` and `connect()` fails with error 24. On Linux, the folder `/proc/<PID>/fd` contains one entry per descriptor. (More: `week3_infra/05_unix.md`, section "File descriptors".)

**Do**

1. Start a Linux container with your lab folder, and install the tools:

```bash
docker run -it --rm --name fds -v "$PWD":/lab -w /lab python:3.12-slim bash
apt-get update && apt-get install -y lsof procps
```

`-v "$PWD":/lab` makes the current folder visible inside, and `-w` starts there. Open a second terminal with `docker exec -it fds bash`.

2. Write `leaky.py`, a server on port 8020 with `ThreadingHTTPServer` from `http.server`. For each GET request it opens an `http.client.HTTPConnection` to `127.0.0.1:8099`, sends a request, reads the answer, and answers `ok`. It never closes the connection, and **it appends the connection object to a global list**.
3. In terminal 1:

```bash
python harness/flaky_server.py --port 8099 &
ulimit -n 256
python u03-d3-6/leaky.py
```

4. In terminal 2, send requests and watch the descriptors:

```bash
PID=$(pgrep -f leaky.py)                                     # find the process by its command line
python harness/hammer.py http://127.0.0.1:8020/ -c 5 -n 400 --timeout 2 &
for i in $(seq 10); do ls /proc/$PID/fd | wc -l; sleep 0.5; done
lsof -p $PID | tail -5
```

5. Remove the global list, but still don't close the connection. Repeat.
6. Repair it properly: `with contextlib.closing(...)`, or one shared `httpx.Client`. Repeat.

**Record:** requests until failure; fd count growth; fd count after the fix.

| Version | fd count idle | fd count at the end | successful requests of 400 |
|---|---|---|---|
| list keeps the connections | | | |
| no list, not closed | | | |
| closed | | | |

<details markdown="1">
<summary><strong>Expected results and why</strong> (measured on Linux; open after running)</summary>

| Version | fd count idle | fd count at the end | successful requests of 400 |
|---|---|---|---|
| list keeps the connections | 4 | 94, 178, **256** | **251**, then 149 × `disconnected` |
| no list, not closed | 4 | 5 | all |
| closed | 4 | 4 to 13 | all |

- **251 = 256 − 4 − 1.** Four descriptors exist at the start: input, output, errors, and the listening socket. The last one is needed for the incoming connection.
- **The server doesn't crash.** It accepts connections and closes them without an answer. The health check fails as well. Even the log suffers: Python couldn't open its own source files to print the traceback.
- `lsof` shows what leaked, 250 times the same line: `TCP localhost:42524->localhost:8099 (ESTABLISHED)`. The target address tells you which client in your code is guilty.
- **Without the list nothing leaks**, because CPython destroys the connection object as soon as nobody refers to it, and this closes the socket. So real leaks come from objects that something still holds: a list, a cache, a stored exception with its frames, or a client saved per request. Don't rely on this automatic closing; other Python implementations do it later.

</details>

**If it doesn't work:** `pgrep` finds nothing → the `procps` package is missing. The count doesn't grow → look at step 2: is the object really in the list?

**Conclude:** a higher limit only moves the failure to a later hour. Watch the number of descriptors as a metric: it should follow the traffic, up *and down*.

**Say it:** "Every socket and file is a descriptor counted against a per-process limit. I watch the fd count like memory — a monotonically growing number is a leak, and `lsof` shows exactly what's held."

### D3.7 — Where the first byte's time goes
- **After:** `week3_infra/06_networks.md`
- **Time:** 30 min · **Type:** measurement · **Tools:** `curl -w`, `dig`
- **Question:** Of the 300 ms to the first byte, how much is DNS, TCP, TLS and the server?
- **Predict:** the split for a public HTTPS API from Bern (or wherever you are).

**Background.** Before the server sees your request, three things happen: **DNS** finds the address, the **TCP** handshake costs one round trip, and the **TLS** handshake one more (TLS 1.3) or two (TLS 1.2). A **round trip** (RTT) is the time for a packet to the server and back. The **TTFB** is the time to the first byte of the answer. (More: `week3_infra/06_networks.md` §3.2, §5 and §6.1.)

**Do**

```bash
curl -so /dev/null -w 'dns %{time_namelookup}\ntcp %{time_connect}\ntls %{time_appconnect}\nttfb %{time_starttransfer}\ntotal %{time_total}\n' https://api.github.com
dig api.github.com +stats | grep "Query time"; dig api.github.com +stats | grep "Query time"
```

1. `-s` hides the progress bar, `-o /dev/null` throws the answer away, and `-w` prints the timers. ⚠️ All timers count **from the start**. The duration of a phase is a difference: TCP = `tcp − dns`, TLS = `tls − tcp`, request and server = `ttfb − tls`, download = `total − ttfb`.
2. Run it 5 times and take the median of each phase.
3. Then the same with `--http1.1` and `--tlsv1.2 --tls-max 1.2`. The first forces an older HTTP version, the second forces TLS 1.2. Check what was really used with `curl -sv https://api.github.com -o /dev/null 2>&1 | grep -i 'SSL connection'`.
4. **Reuse.** Give curl the same URL twice in one command: `curl -s -w '%{time_connect} %{time_appconnect} %{time_starttransfer}\n' -o /dev/null https://api.github.com -o /dev/null https://api.github.com`. Look at the second line.

**Record:** the five phases (median), TLS 1.2 vs 1.3 handshake time, DNS cold vs cached.

| | DNS | TCP | TLS | request + server | download |
|---|---|---|---|---|---|
| default (TLS 1.3) | | | | | |
| TLS 1.2 | | | | | |
| second request, same connection | | | | | |

<details markdown="1">
<summary><strong>Expected results and why</strong> (calculated for a round trip of 20 ms, not measured)</summary>

| | DNS | TCP | TLS | request + server | download |
|---|---|---|---|---|---|
| default (TLS 1.3) | 1 to 30 ms | 20 ms | 25 ms | 20 ms + server | about 0 |
| TLS 1.2 | 1 to 30 ms | 20 ms | **45 ms** | 20 ms + server | about 0 |
| second request, same connection | 0 | 0 | 0 | 20 ms + server | about 0 |

- TCP is one round trip, so this phase *is* your measurement of the RTT. TLS 1.3 needs one more and a few milliseconds of calculation, TLS 1.2 needs two.
- The time of the server is `ttfb − tls − RTT`.
- HTTP/1.1 against HTTP/2 makes no difference for one small request.
- In step 4, the second line shows 0 for connect and TLS, because the connection was reused. In your service, this is the gain of a connection pool: here about 45 ms per call, and with a server in another continent several hundred.

</details>

**If it doesn't work:** `tls` is 0 → the URL starts with `http://`. DNS is always about 1 ms → your computer or router has the answer cached; try a name that you never used.

**Conclude:** the distance is paid once per round trip. Save round trips first (reuse connections, fewer calls), then bytes.

**Say it:** "The first request pays DNS, a TCP round trip and the TLS handshake before the server does anything — I measured N ms of setup vs M ms of server time. That's why connection reuse and keeping services close to their dependencies matter."

### D3.8 — Break a pod three ways
- **After:** `week3_infra/07_kubernetes.md`
- **Time:** 60 min · **Type:** failure-first · **Tools:** kind or minikube, `kubectl`, `hammer.py`
- **Question:** How does a service behave on Kubernetes when it runs out of memory, when a dependency fails, and during a rollout?
- **Predict:** failed requests during `kubectl rollout restart` at 100 rps, with and without a preStop sleep and SIGTERM handler.

**Background.** A **pod** is one running copy of your service, a **Deployment** keeps the wanted number of pods alive, and a **Service** is the stable address in front of them. The **liveness probe** asks "is the process stuck?", and a failure *restarts* the container. The **readiness probe** asks "can it take traffic?", and a failure only takes the pod out of the Service. When a pod is stopped, it gets SIGTERM at the same moment as the network rules are changed, so new requests can still arrive for a short time. A **preStop** hook delays the SIGTERM. (More: `week3_infra/07_kubernetes.md` §3.3, §3.4 and §4.)

The lab in `week3_infra/07_kubernetes.md` §8 has all files and commands. This drill asks you to do it with predictions and to keep the evidence.

**Do**

1. **Setup.** Follow §8.1 and §8.2 of the chapter: a kind cluster called `lab` with a port mapping, the image `payments-api:1`, 3 replicas, probes, and a Service of type NodePort. `curl 'localhost:8080/work?ms=10'` must answer. Put `deployment.yaml` and `service.yaml` directly into `practice-lab/`, because the commands below run from there.
2. **Memory.** Set a low limit and use the endpoint that wastes memory, then find the reason with `kubectl describe pod` (§8.5):

```bash
kubectl set resources deploy/payments-api --requests=memory=64Mi --limits=memory=128Mi
kubectl rollout status deploy/payments-api
curl -s -X POST 'localhost:8080/lab/leak?mb=200'
kubectl get pods
kubectl describe pod <the pod with a restart> | grep -A 3 'Last State'
kubectl apply -f deployment.yaml                             # restore
```

3. **Dependency.** Put a dependency check into the liveness probe, make the dependency fail, watch every pod restart; move it to readiness and repeat. The commands are in §8.6. Leave the dependency off for two minutes each time and write down the column `RESTARTS`.
4. **Rollout.** Remove the preStop hook as in §8.4. Then restart under load:

```bash
python harness/hammer.py 'http://127.0.0.1:8080/work?ms=100' -c 40 --rps 100 -t 60 --timeline --new-conn &
sleep 15; kubectl rollout restart deploy/payments-api; wait
```

Count the column `5xx+errors`. Restore the hook with `kubectl apply -f deployment.yaml` and repeat. For a third variant, set the grace period to 1 s and use requests of 3 s (`ms=3000`, with `-c 320`).

⚠️ Send the load through the NodePort, not through `kubectl port-forward`. A port-forward is a tunnel to **one** pod and breaks when this pod is replaced. `--new-conn` is needed too: an open connection stays with its pod, and only new ones are distributed.

**Record:** the OOMKilled evidence; restarts with liveness vs readiness checks; errors during the rollout before/after.

| Experiment | Result |
|---|---|
| reason and exit code after the memory leak | |
| restarts in 2 minutes, dependency in liveness | |
| restarts in 2 minutes, dependency in readiness | |
| errors during the rollout, no preStop | |
| errors during the rollout, preStop 5 s | |
| errors, grace period 1 s, requests of 3 s | |

<details markdown="1">
<summary><strong>Expected results and why</strong> (expected from the rules, not run)</summary>

- **Memory:** `Reason: OOMKilled`, `Exit Code: 137`. `curl` gets no answer. `kubectl logs --previous` ends without a traceback, because SIGKILL can't be handled.
- **Liveness:** all three pods restart after about 30 s (3 failed checks × 10 s), and again and again. With a growing pause between restarts, the service is still down *after* the dependency has returned. A small outage of a database became an outage of the whole service.
- **Readiness:** 0 restarts. The pods show `0/1` and return a few seconds after the dependency.
- **Rollout without preStop:** a few errors (`refused` or `disconnected`) in the seconds in which pods are replaced. On a small local cluster it can be zero, because the network rules change within milliseconds. Repeat the restart several times, or raise `--rps`.
- **With preStop:** 0.
- **Grace period 1 s:** each request in progress longer than that is cut off. At 100 requests per second × 3 s, about 300 are in progress, a third of them on each pod. preStop also counts as part of the grace period.

</details>

**If it doesn't work:** `ImagePullBackOff` → the image isn't in the cluster: `kind load docker-image payments-api:1 --name lab`. No connection on 8080 → the cluster was created without the port mapping. `kind delete cluster --name lab` removes everything at the end.

**Conclude:** ask of each probe: "would a restart repair this?" If not, it doesn't belong in liveness.

**Say it:** "On Kubernetes I check three things: memory limits I've actually measured, dependencies only in readiness so a database blip doesn't restart the fleet, and a shutdown sequence — preStop delay, SIGTERM drain — that took rollout errors from N to zero."

---

## Practice day

### P3.1 — Deploy without dropping a request
- **Type:** failure-first · **Time:** 150 min · **Tools:** `hammer.py --timeline`, Docker Compose, nginx (or Traefik)
- **Question:** "How do you deploy without downtime? What happens to in-flight requests?"
- **Hypothesis to write first:** failed requests during `docker compose up -d --force-recreate api` under 200 rps, before any fix.

**Background.** A deployment replaces a running process, and requests are always in progress at that moment. A **reverse proxy** such as nginx stands in front of several copies (**replicas**) of your service and distributes the requests. For zero errors, three things must fit together: the old process finishes what it has started (**draining**), the proxy stops sending it new work, and the new process gets work only when it is ready. (More: `week3_infra/01_docker.md` §3.6 and §6.4, `week3_infra/06_networks.md` §7.4 and §7.5, `week3_infra/04_cicd.md` §3.2.)

To predict a number, use Little's law: 200 requests per second × 0.2 s = 40 requests are in progress at any moment, 20 on each of two replicas.

**Build the wrong way** (40 min). `api` (FastAPI + uvicorn, one endpoint that takes 200 ms and writes to Postgres) and `postgres` in Compose; `api` starts immediately (no wait for the DB). Then two replicas `api1`, `api2` behind nginx.

1. Create the evidence folder `p3-1-deploy`, and in it `app/main.py` with this interface. The packages are `fastapi`, `uvicorn` and `psycopg[binary,pool]`.

```text
at import:      connect to DATABASE_URL, CREATE TABLE IF NOT EXISTS work (id text PRIMARY KEY, done boolean)
POST /work      body {"id": "<uuid>"}: insert (id, false); sleep 0.2 s; set done = true; answer {"id": …}
GET /health     200 {"ok": true}
```

2. A `Dockerfile` that installs the packages and ends with `CMD uvicorn app.main:app --host 0.0.0.0 --port 8000`. This is the shell form, wrong on purpose.
3. `compose.yaml`:

```yaml
services:
  postgres:
    image: postgres:17
    environment:
      POSTGRES_USER: lab
      POSTGRES_PASSWORD: lab
      POSTGRES_DB: lab

  api1: &api
    build: .
    environment:
      DATABASE_URL: postgresql://lab:lab@postgres:5432/lab
    depends_on: [postgres]

  api2: *api

  nginx:
    image: nginx:stable
    ports: ["127.0.0.1:8080:80"]
    volumes:
      - ./nginx.conf:/etc/nginx/conf.d/default.conf:ro
    depends_on: [api1, api2]
```

`&api` gives the block a name, and `*api` repeats it. The database has no published port, so it doesn't collide with the one of the harness.

4. `nginx.conf`:

```nginx
upstream api {
    server api1:8000;
    server api2:8000;
}

server {
    listen 80;
    location / {
        proxy_pass http://api;
    }
}
```

**Break it** (30 min). Run the commands in the project folder; the path to the harness is then `../harness`. At the very first start, the API probably ends because PostgreSQL isn't ready yet, and nginx ends because it can't find the API. This is the cold-start fault of step 3 below. Wait some seconds and run `docker compose up -d` again until `docker compose ps` shows all four services.

```bash
docker compose up -d --build
curl -X POST localhost:8080/work -H 'Content-Type: application/json' -d '{"id": "first"}'

python ../harness/hammer.py http://127.0.0.1:8080/work -X POST -d '{"id": "{uuid}"}' -c 100 --rps 200 -t 90 --timeline --csv deploy.csv &
sleep 15; docker compose up -d --no-deps --force-recreate api1
sleep 15; docker compose up -d --no-deps --force-recreate api2
wait
```

Check that the wrong start command really is wrong: `docker compose exec api1 cat /proc/1/cmdline | tr '\0' ' '` must begin with `/bin/sh`. If it shows `uvicorn` instead, your shell replaced itself with the command (see D3.2). Then end the `CMD` line with `; exit $?`, so that the shell has to stay, and build again.

`--force-recreate` replaces the container although nothing changed, like a deployment of a new version. `--no-deps` leaves the other services alone. `-c 100` gives the load generator a reserve above the 40 requests in progress.

⚠️ **Use POST, not GET.** nginx repeats a failed GET on the other server by itself, because a GET should change nothing. This hides the problem. It doesn't repeat a POST that was already sent.

1. **All at once:** the same, but recreate `api1` and `api2` in one command. This is a service with a single replica.
2. **One after another**, as above.
3. **Cold start:** `docker compose down && docker compose up -d` cold — does the API crash-loop before Postgres is ready? Look at `docker compose ps -a` and `docker compose logs api1`.
4. **Compare both sides:** the number of 2xx answers in the output of `hammer.py`, and the rows in the database:

```bash
docker compose exec postgres psql -U lab -c 'SELECT done, count(*) FROM work GROUP BY done'
```

A row with `done = false` is a request that was killed in the middle.

**Decisions you make live**

1. Startup: `depends_on: condition: service_healthy`, retry-on-connect in the app, or both?
2. Shutdown order: stop accepting (readiness fails) → drain in-flight → exit. Who tells nginx? (Passive health checks, `max_fails`, or an orchestrator.)
3. uvicorn's `--timeout-graceful-shutdown`, Compose `stop_grace_period`, and how they relate to your slowest request.
4. Database migrations in the same deploy: expand/contract or downtime?

**Fix and re-measure** (60 min). Same hammer timeline; target 0 non-2xx during a rolling restart. Keep the per-second table as evidence. Change one thing at a time and measure after each, so that you know what each change is worth.

<details markdown="1">
<summary><strong>Hint ladder</strong> (open one step at a time, only when you are stuck)</summary>

1. **Who gets the signal?** Look at PID 1 as in drill D3.2, and change the `CMD`.
2. **Time to drain:** `--timeout-graceful-shutdown 20` for uvicorn, and `stop_grace_period: 30s` in Compose. The second must be larger than the first, and the first larger than your slowest request.
3. **When is the new one ready?** Give `api1` and `api2` a `healthcheck` that calls `/health`, and `postgres` one with `pg_isready`. Then use `docker compose up -d --no-deps --force-recreate --wait api1`. `--wait` returns only when the container is healthy, so `api2` is replaced only after that.
4. **nginx and a server that is away.** Set `proxy_connect_timeout 1s;` (the default is 60 s) and `max_fails=1 fail_timeout=2s` for each server. For a refused connection nginx tries the next server, also for a POST, because nothing was sent yet.
5. **nginx and the new address.** A new container can get another IP address, and nginx normally looks up the names only at its start. Since version 1.27.3 the open-source version can repeat the lookup: `resolver 127.0.0.11 valid=1s;` (Docker's internal DNS server) and `zone api 64k;` in the `upstream` block, and the word `resolve` after each `server` line. The older way is `docker compose exec nginx nginx -s reload` after each step.
6. **Startup:** move the database connection out of the import and into a function that tries again with growing pauses, for at most 30 s.

</details>

<details markdown="1">
<summary><strong>Expected results and why</strong> (calculated and expected, not run)</summary>

| Variant | non-2xx | what the timeline shows |
|---|---|---|
| all at once, naive | several hundred | 10 s without any problem, then about 40 broken requests, then only 502 until the API runs again: 200 per second × 2 to 4 s |
| one after another, naive | about 20 per replica, or more | twice: 10 s of peace, then a peak |
| exec form and graceful shutdown | close to 0 | perhaps some slow seconds |
| all changes | **0** | constant |

- **The first 10 s look normal**, because the shell ignores SIGTERM and uvicorn doesn't know that it should stop. The errors come with the SIGKILL.
- **502** means that nginx got no valid answer from the server behind it. The broken requests are *unknown outcomes*: some rows were inserted and never got `done = true`, and the client got an error for each of them.
- **A few requests take exactly 1 s, or much longer,** if nginx tries to reach an address where nobody answers. This is the reason for the short `proxy_connect_timeout`.
- **If errors stay until you restart nginx,** you have met the changed IP address.
- **Cold start:** the first start of PostgreSQL needs some seconds. The API gets `connection refused`, ends with exit code 1 and stays down, because Compose restarts nothing without a `restart:` rule. With `restart: always` you see a crash loop until the database is ready.

</details>

<details markdown="1">
<summary><strong>Model answers for the decisions</strong> (open after writing yours)</summary>

1. Both. The health condition gives a clean first start. The retry in the application is what helps in production, when the database restarts while your service runs. Limit it, and let the process fail visibly afterwards.
2. In this setup nobody tells nginx: it learns from a refused connection and tries the other server. An orchestrator does it in the right order: first out of the load balancer, a short pause, then SIGTERM. That pause is the `preStop` of Kubernetes.
3. Slowest request < graceful timeout of uvicorn < grace period of the platform. Example: 5 s < 20 s < 30 s. Jobs that need longer than that must be able to continue after an interruption.
4. Expand/contract: first a migration that both versions understand, then the code, and the removal of the old column in a later deployment. During a rolling deployment both versions run at the same time, so a rename in one step breaks one of them. (`week3_infra/04_cicd.md` §3.6.)

</details>

**If it doesn't work:** `port is already allocated` for 8080 → the kind cluster of D3.8 or the server of P0.3 still uses it; delete the cluster or stop the server. nginx ends with `host not found in upstream` → the API containers weren't running when it started; look at `docker compose logs nginx`. Status 422 → the body isn't what FastAPI expects; test with the `curl` command. `hammer.py` warns that the workers can't keep up → raise `-c`; during a pause the requests pile up.

**Done when**

- [ ] Per-second error counts for the naive and fixed deploys
- [ ] Cold start no longer crash-loops (or retries are visible and bounded)
- [ ] `evidence.py check` passes

**Say it:** "In-flight requests die if the process ignores SIGTERM, and mine did, because a shell was PID 1. I fixed it in layers: exec form, graceful shutdown shorter than the platform's grace period, a health check so traffic reaches the new version only when it's ready, and one replica at a time. Then I ran 200 requests per second through a rolling restart and went from N failed requests to zero. Schema changes go expand/contract, because both versions run together."

**Feeds the lab:** pypay's Compose file, graceful shutdown in the API and worker.

### P3.2 — A CI/CD pipeline with gates you'd trust
- **Type:** build + failure-first · **Time:** 150 min · **Tools:** GitHub Actions, `pytest-randomly`, Trivy, GHCR
- **Question:** "Walk me through your ideal pipeline from commit to production."
- **Hypothesis to write first:** pipeline duration and which gate catches each of four planted problems.

**Background.** A **gate** is a check that stops the pipeline when it fails. **GHCR** (GitHub Container Registry, `ghcr.io`) stores container images. **Trivy** compares the packages in an image with a database of known vulnerabilities; each has a **CVE** number. A **service container** is a real database that GitHub starts next to a job. An **environment** connects a job to rules, for example "a person must approve". A complete workflow, explained line by line, is in `week3_infra/04_cicd.md` §2.2 to §2.8. Use it as your reference, and write your own.

**Build** (70 min). Jobs: lint (ruff), types (mypy), unit, integration (Postgres `services:` container), build image, scan (`aquasecurity/trivy-action`), push to GHCR on `main` only, deploy to an `environment: production` with required reviewers (the deploy can be a placeholder step).

1. **Repository:** a small service with a `Dockerfile`, Alembic migrations, `tests/unit` and `tests/integration`. The API of P3.1 is enough. Make it public, or skip the reviewers: for private repositories they need GitHub's Enterprise plan. Protect `main` (*Settings → Rules*): changes only through a pull request with green checks.
2. **Order of the jobs:**

```text
pull request:   lint ─┐
                types ├─▶ image: build + scan (no push)
                unit ─┤
         integration ─┘
main:           the same ─▶ push to GHCR ─▶ deploy (environment: production, waits for approval)
```

3. **Scan before you push.** With `load: true` instead of `push: true`, `docker/build-push-action` leaves the image on the runner. Trivy scans it there, and only then a separate `docker push` publishes it. The scan also runs for pull requests, so the problem appears before the merge.
4. **Pin the action to a commit.** `uses: aquasecurity/trivy-action@ed142fd0673e97e23eac54620cfb913e5ce36c25 # v0.36.0`. In March 2026, attackers moved almost all version tags of this action to code that stole secrets. A tag can be moved, a commit hash can't. Do the same with every action that isn't from GitHub itself. Use `exit-code: "1"`, `severity: HIGH,CRITICAL` and `ignore-unfixed: true`.
5. **Permissions:** `contents: read` at the top, and `packages: write` only in the job that pushes. The name of the image must be in lowercase letters.
6. **The deploy step:** `echo "deploying $IMAGE@$DIGEST"`. The **digest** is the hash of the image content; it names exactly one image. It exists only after the push: `docker push` prints it as `digest: sha256:…`.

**Break it** (40 min). Plant four problems on branches and push each: an order-dependent test (passes alone, fails with `-p randomly`), a dependency with a known CVE, a secret echoed to the logs, a migration that only fails against a real Postgres. Which gate catches which — and which slips through?

1. **Order.** `pytest-randomly` shuffles the tests as soon as it is installed (`uv add --dev pytest-randomly`). It prints `Using --randomly-seed=…`; the same seed gives the same order again.

```python
RATES: dict[str, float] = {}


def test_load_rates() -> None:
    RATES["EUR"] = 0.95
    assert RATES


def test_convert() -> None:
    assert round(RATES["EUR"] * 100) == 95        # needs the test above to run first
```

`uv run pytest -p no:randomly` (plugin off) passes. Then try `uv run pytest -p randomly --randomly-seed=1`, `=2`, and so on.

2. **CVE.** `uv add 'urllib3==1.26.4'`. This version has a known vulnerability of severity HIGH (CVE-2021-33503), repaired in 1.26.5.
3. **Secret.** Create a repository secret `DEMO_TOKEN` with the value `not-a-real-secret-123`, never a real one. Add a step with `env: {DEMO_TOKEN: "${{ secrets.DEMO_TOKEN }}"}` that runs `echo "$DEMO_TOKEN"` and then `echo "$DEMO_TOKEN" | base64`.
4. **Migration.** The unit tests use SQLite. Add a migration with this line:

```python
op.create_index("ix_work_done", "work", ["done"], postgresql_concurrently=True)
```

**Decisions you make live**

1. What blocks merge vs what only warns (CVE severity threshold?).
2. Integration tests: service container vs Testcontainers vs docker compose in CI.
3. Secrets: repository secrets vs OIDC to a cloud role (no long-lived keys).
4. Image tags: `latest`, commit SHA, semver — and what you deploy.

**Fix and re-measure** (30 min). Every planted problem is caught by a named gate; pipeline duration still under your target. Durations: `gh run list --limit 5`.

<details markdown="1">
<summary><strong>Expected results and why</strong> (expected from the rules, not run)</summary>

| Planted problem | Gate that catches it | Surprise |
|---|---|---|
| Order-dependent test | unit, with `pytest-randomly` | Only in about **half** of the runs: two tests have two orders |
| CVE in a dependency | image scan (and `pip-audit`, if you have it) | Tomorrow the same commit can fail, because the database has grown |
| Secret in the log | **none** | The first line shows `***`. The Base64 line is readable |
| Migration | integration | The unit tests pass: SQLite ignores the option |

- **Order:** a gate that works with luck isn't enough. Run the unit tests three times with different seeds in a nightly job. The real repair is a **fixture**: a function that gives each test its own fresh data.
- **Secret:** GitHub hides only the exact text of the secret. To "catch" this, you must build a gate, for example a step in `lint` that fails when a workflow file contains `echo` together with a secret's variable. It is weak. The strong measures are a review of every change under `.github/`, secrets that belong to an environment instead of the repository, and OIDC, so that there is no permanent secret. If a real secret was printed: replace it at once. Deleting the log isn't enough.
- **Migration:** PostgreSQL answers `CREATE INDEX CONCURRENTLY cannot run inside a transaction block`. Alembic runs migrations in a transaction. The repair is `with op.get_context().autocommit_block():` around the line. Neither test shows how long a migration locks a big table; the integration database is empty.

</details>

<details markdown="1">
<summary><strong>Model answers for the decisions</strong> (open after writing yours)</summary>

1. Block: lint, types, tests, and CVEs that are HIGH or CRITICAL **and** have a repaired version. Warn: the rest, with a weekly review. A gate that is often red for reasons that nobody can repair will be switched off. Exceptions go into `.trivyignore`, with a reason and a date.
2. A service container is the simplest for one database. Testcontainers starts the containers from the test code, so the same command works on your laptop and in CI; good for several dependencies. Compose fits a test of the complete system.
3. OIDC: GitHub proves with a short-lived signed token which repository and environment is asking, and the cloud gives temporary access to one role. There is no key that can be stolen from the settings.
4. Tag with the commit SHA, and deploy the digest. `latest` says nothing about the content and makes a rollback a guess. Semantic versions (`1.4.2`) are for software that others install.

</details>

**If it doesn't work:** `denied: permission_denied` during the push → `packages: write` is missing, or the image name contains capital letters. The integration job can't connect → a service container is reached on `localhost`, and only if `ports: ["5432:5432"]` is set. The deployment doesn't wait → the reviewers aren't configured in *Settings → Environments*.

**Done when**

- [ ] Table: planted problem → gate that caught it → time to feedback
- [ ] Median pipeline duration recorded
- [ ] `evidence.py check` passes

**Say it:** "Cheap checks first and in parallel: lint, types, unit tests, then integration tests against a real PostgreSQL. I build one image, scan it before I push it, tag it with the commit, and promote exactly this digest through the environments, with an approval for production. I tested my gates with planted faults: three were caught, and the leaked secret wasn't, because masking only hides the exact text. That's why I prefer OIDC to stored keys."

**Feeds the lab:** pypay's `.github/workflows/ci.yml`.

### P3.3 — Infrastructure as code: break the state
- **Type:** failure-first · **Time:** 120 min · **Tools:** `terraform`/`tofu`, Docker provider (or LocalStack / a free-tier AWS account)
- **Question:** "How do you manage Terraform state in a team? What goes wrong?"
- **Hypothesis to write first:** what happens when two people `apply` at the same time with local state.

**Background.** The **state** is Terraform's memory: which real object belongs to which name in the code. By default it is the file `terraform.tfstate` in your folder. A **backend** is another place for it, shared by the team. A **lock** makes sure that only one person changes it at a time. A **module** is a folder with Terraform code that you call like a function: inputs are `variable` blocks, results are `output` blocks. (More: `week3_infra/03_iac.md` §2.5, §2.7 and §2.8.)

**Build** (40 min). Modules for `network`, `postgres` (container + volume) and `app`; variables per environment (`dev`, `staging`) with workspaces or separate state.

1. Start from the `main.tf` of drill D3.4, with the same provider block and `DOCKER_HOST`. The Docker provider is enough for everything here. LocalStack, an imitation of AWS, needs an account and a token since March 2026.
2. Divide it. Each module needs its own `required_providers` block, because the Docker provider isn't one of HashiCorp's own:

```text
p3-3-iac/
  main.tf                     module "network", module "postgres", module "app"
  modules/network/main.tf     input: name             output: network_name
  modules/postgres/main.tf    input: name, network, port, password     output: container_name
  modules/app/main.tf         input: name, network, port (image nginx:alpine)
  dev.tfvars, staging.tfvars  different ports and name prefixes
```

3. All names of containers, networks and volumes begin with `var.env`, for example `dev-db`. Otherwise the two environments collide.
4. `terraform init && terraform apply -var-file=dev.tfvars`. The next `plan` must say `No changes`.

**Break it** (30 min).

1. **Two people, two states.** Two terminals on the same local state with concurrent applies don't work as a test: Terraform locks also a local file, and the second one gets `Error acquiring the state lock`. Try that first, then simulate the real problem, two laptops:

```bash
cp -R p3-3-iac p3-3-ben                          # Ben gets a copy, with the state file
# Ana, in p3-3-iac:  add a docker_volume "ana" to main.tf, then apply
# Ben, in p3-3-ben:  add a docker_volume "ben" to main.tf, then apply
cp p3-3-ben/terraform.tfstate p3-3-iac/          # "I'll send you the latest state"
```

Then run `terraform state list` and `terraform plan` in Ana's folder. (The option `-lock=false` switches the lock off and gives the same damage in one folder, if both applies overlap. Never use it at work.)

2. **The state is gone.** Delete `terraform.tfstate` and `plan` against existing resources. (Move it to `/tmp` instead; you need it again.) Then try `apply`, and read the errors.
3. **A cosmetic rename.** Rename a resource in code — what does `plan` want to do to your database volume? Rename `docker_volume.pgdata` to `docker_volume.data`. Only plan, don't apply.

**Decisions you make live**

1. Remote state with locking (S3 + lock, or a Postgres backend for local practice — `backend "pg"`).
2. Renames: `moved {}` blocks vs `state mv`.
3. Module boundaries and what's an input vs an output.

**Fix and re-measure** (40 min). Postgres backend (your Compose Postgres) for state with locking: repeat the concurrent apply — the second waits or fails cleanly. The rename with a `moved` block plans zero changes.

1. Start the harness database and create a separate database for the state:

```bash
docker compose -f harness/docker-compose.yml up -d
docker compose -f harness/docker-compose.yml exec postgres createdb -U lab tfstate
export PG_CONN_STR='postgres://lab:lab@localhost:5432/tfstate?sslmode=disable'
```

2. Add `backend "pg" {}` inside the `terraform` block. The address comes from `PG_CONN_STR`, so the password isn't in the code. `terraform init -migrate-state` copies the local state into the database.
3. Give Ben the same configuration, without a state file, and run `terraform init` there. Now apply in both folders at the same time. If one is too fast, add a slow resource: `resource "terraform_data" "slow"` with `provisioner "local-exec" { command = "sleep 30" }`.
4. Repeat with `terraform apply -lock-timeout=60s`.
5. Add the `moved` block for the rename (inside the module, `from` and `to` are the addresses without the module name), and plan.

<details markdown="1">
<summary><strong>Expected results and why</strong> (expected from the rules, not run)</summary>

- **Two states:** both applies succeed, and nobody gets a warning. After the copy, Ana's state doesn't contain `docker_volume.ana`. Her plan wants to create it again, although it exists. The same plan wants to **destroy** Ben's volume, because her state now contains `ben` and her code doesn't.
- **Lost state:** the plan wants to add everything. `apply` fails for the containers and the network, because the names exist. Docker creates a volume only if the name is new, so the volume is quietly adopted. In a cloud, objects without unique names would be created a second time, and you would pay for both.
- **Rename:** `1 to add, 1 to destroy`: destroy the old address, create the new one. For Docker, applying it would probably fail, because the running container still uses the volume. That is luck. A cloud provider would delete the database or the disk, with the data.
- **With the backend:** by default the second apply fails **at once** with `Error acquiring the state lock`. It waits only with `-lock-timeout`. After that, it plans again with the new state, so nothing is lost. But Ben's plan now wants to destroy Ana's volume, if his code doesn't contain it. **The lock protects the state, not the code.** For that you need one main branch and applies only from CI.
- **`moved`:** `0 to add, 0 to change, 0 to destroy`.

</details>

<details markdown="1">
<summary><strong>Model answers for the decisions</strong> (open after writing yours)</summary>

1. On AWS: an S3 bucket with versioning, encryption and `use_lockfile = true`. Versioning is your backup for case 2. Never Git: no lock, and the passwords in the state would be in the history for ever.
2. `moved`: it is in the code, gets reviewed, and works for every environment and colleague. `state mv` changes one state immediately, and everybody else must know about it.
3. A module contains what is created, changed and deleted together. Inputs are what differs between the environments (names, sizes, ports). Outputs are what others need (an address, an ID). Data and stateless parts belong in different states, so that a mistake in the application can't reach the database.

Workspaces or separate folders? Workspaces use the same code and backend with several states, and it is easy to be in the wrong one. For production, a separate state with its own access rights is safer.

</details>

**If it doesn't work:** `Failed to query available provider packages` with `hashicorp/docker` in the text → a module has no `required_providers` block. A lock stays after a crash → make sure that nobody is working, then `terraform force-unlock <ID>`. Port already in use → `dev` and `staging` need different ports, and 5432 belongs to the harness database.

**Clean up:** `terraform destroy` for each environment, `docker volume rm` for the volumes that no state knows any more, and delete the copied state files, because they contain the password.

**Done when**

- [ ] The three failure modes reproduced and described
- [ ] Locking demonstrated; rename planned with 0 destroys
- [ ] `evidence.py check` passes

**Say it:** "State maps code to real objects, so a team needs it remote, locked and versioned. I reproduced the failures: with two copies of a local state, one engineer's resource was forgotten and the next plan wanted to destroy the other's. After moving to a backend with locking, the second apply waited. Renames go through a `moved` block; without it, the plan wanted to destroy my database volume."

**Feeds the lab:** the optional pypay Terraform deploy (lab week 8).

---

## Exam gate

- [ ] D3.2 and D3.3 done (signals and at-least-once are favourite questions)
- [ ] P3.1 passes `evidence.py check`, plus P3.2 or P3.3
- [ ] Then: `exams/EXAM_week3.md`
