# Day 15 — Docker

> **Scored 1/4** despite the interviewer covering images, containers, volumes, and networking. Their checklist row was: Containerization vs Virtualization · Image vs Container · Volumes · Ports · Compose. Those five are the exact question list. This file answers all five properly and adds the depth that moves 1/4 to 3/4.

---

## 1. Containerization vs virtualization

| | Virtual machine | Container |
|---|---|---|
| **Isolates** | Hardware (via hypervisor) | Processes (via kernel features) |
| **Contains** | Full guest OS + kernel | Just your app + its userspace dependencies |
| **Boot** | Tens of seconds | Milliseconds |
| **Size** | Gigabytes | Megabytes |
| **Kernel** | Its own | **Shares the host kernel** |
| **Isolation strength** | Strong (hardware boundary) | Weaker (shared kernel = shared attack surface) |

> 🎯 **The answer:** "A VM virtualises hardware — a hypervisor gives each guest its own kernel, so you're running a complete operating system. A container virtualises the *operating system* — it's just a process on the host, isolated by kernel features. **Namespaces control what a process can see; cgroups control what it can use.** That's the whole mechanism.
>
> The practical consequence is that containers are orders of magnitude lighter and start instantly, but the isolation is weaker because everything shares one kernel — a kernel exploit escapes the container in a way it wouldn't escape a VM. That's why multi-tenant platforms often run containers *inside* VMs, and why things like Firecracker and gVisor exist to get container ergonomics with VM-grade boundaries.
>
> It's also why a Linux container can't run on a Windows kernel — Docker Desktop is quietly running a Linux VM to make that work."

**The kernel features, by name** — dropping these earns real credit:

| Namespace | Isolates |
|---|---|
| `pid` | Process IDs — your process is PID 1 inside |
| `net` | Network interfaces, routing, ports |
| `mnt` | Filesystem mount points |
| `uts` | Hostname |
| `ipc` | Shared memory, semaphores |
| `user` | UID/GID mapping — root in container ≠ root on host |
| `cgroup` | cgroup root |

**cgroups** limit and account for CPU, memory, block I/O, and PIDs. **Union filesystem** (overlay2) provides layered images with copy-on-write.

---

## 2. Image vs container

> **"An image is a read-only template; a container is a running instance of it. The relationship is class to object, or executable to process."**
>
> Mechanically: an image is a stack of read-only layers plus metadata. Starting a container adds a **thin writable layer** on top and runs the entrypoint in fresh namespaces. Every write goes to that top layer via copy-on-write — the underlying layers are never modified, which is how a hundred containers share one image's storage.
>
> **The corollary that matters: the writable layer dies with the container.** That's why volumes exist.

```bash
docker images          # images
docker ps -a           # containers
docker history <img>   # the layers and what created each
docker diff <ctr>      # what changed in the writable layer
```

---

## 3. Layers and caching — where Dockerfile skill shows

**Each instruction creates a layer. Layers are cached. A change invalidates that layer and everything after it.**

```dockerfile
# ❌ Any source change re-runs pip install — 90 seconds every build
COPY . /app
RUN pip install -r requirements.txt

# ✅ Dependencies cached until requirements.txt itself changes
COPY requirements.txt /app/
RUN pip install --no-cache-dir -r requirements.txt
COPY . /app
```

**Order Dockerfile instructions from least to most frequently changing.** That single principle is most of Dockerfile optimisation.

### Multi-stage builds — the most valuable thing to demonstrate

```dockerfile
# ---- build stage ----
FROM python:3.13-slim AS builder
WORKDIR /app
RUN pip install --no-cache-dir uv
COPY requirements.txt .
RUN uv pip install --system --no-cache -r requirements.txt

# ---- runtime stage ----
FROM python:3.13-slim
RUN useradd --create-home --shell /bin/bash app
WORKDIR /app
COPY --from=builder /usr/local/lib/python3.13/site-packages /usr/local/lib/python3.13/site-packages
COPY --from=builder /usr/local/bin /usr/local/bin
COPY --chown=app:app . .
# never run as root (Dockerfile comments must start the line — a trailing "# …" would become an argument)
USER app
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s \
  CMD python -c "import urllib.request;urllib.request.urlopen('http://localhost:8000/health')"
# the worker class comes from the uvicorn-worker package (uvicorn.workers is deprecated)
ENTRYPOINT ["gunicorn", "-k", "uvicorn_worker.UvicornWorker", "-b", "0.0.0.0:8000"]
CMD ["app:app"]
```

**Every line above is a talking point:**

- **Multi-stage** — build tools (compilers, dev headers) never reach the final image. Smaller *and* smaller attack surface.
- **`USER app`** — containers default to root; a container escape then has host root. **This is the #1 Docker security finding in any audit.**
- **`PYTHONUNBUFFERED=1`** — without it, stdout buffers and your logs vanish when the container is killed. A classic production bug.
- **`ENTRYPOINT` vs `CMD`** — `ENTRYPOINT` is the executable, `CMD` supplies default arguments that `docker run` can override. Exec form (`["a","b"]`) runs the binary directly as PID 1; shell form wraps it in `/bin/sh -c`, which **doesn't forward signals**, so your container ignores `SIGTERM` and gets `SIGKILL`ed after the grace period. Use exec form.
- **`HEALTHCHECK`** — orchestrators use it to decide readiness.
- **`.dockerignore`** — excludes `.git`, `.venv`, `__pycache__`, secrets. Both a size and a security matter.

**Faster dependency layers with BuildKit cache mounts:** `RUN --mount=type=cache,target=/root/.cache/pip pip install -r requirements.txt` keeps pip's download cache *between builds* without putting it in the image — when `requirements.txt` changes, only new packages are downloaded.

### PID 1, signals and graceful shutdown

`docker stop` (and Kubernetes when it removes a pod) sends **SIGTERM** to PID 1 of the container, waits a grace period (10 s in Docker, 30 s in Kubernetes), then sends **SIGKILL**. Whether your app shuts down cleanly depends on who PID 1 is and what it does with SIGTERM:

- **Shell form** (`CMD python app.py`) → PID 1 is `/bin/sh`, which doesn't forward the signal to Python. Python never hears it; 10 s later everything is killed mid-request.
- **Exec form** (`CMD ["python", "app.py"]`) → Python is PID 1. But **the kernel doesn't apply default signal actions to PID 1**: a signal with no handler installed is simply ignored. Python installs a handler for SIGINT (KeyboardInterrupt) but **not for SIGTERM**, so a bare script *still* ignores `docker stop`. Servers like gunicorn and uvicorn install SIGTERM handlers themselves; your own workers must too:

```python
import signal, sys
def on_sigterm(signum, frame):
    stop_accepting_work()          # finish in-flight work, then exit
    sys.exit(0)
signal.signal(signal.SIGTERM, on_sigterm)
```

- **`docker run --init`** (or `tini` as the entrypoint) puts a tiny init process at PID 1 that forwards signals to your app and **reaps zombie processes** (children whose exit status nobody collected).

A **graceful shutdown** for a web service is: stop accepting new connections (fail the readiness check) → finish in-flight requests → close pools → exit, all inside the grace period. Drill D3.2 measures the four combinations; P3.1 builds the full zero-downtime version.

**Base image choice:** `slim` is the sane default. `alpine` is smaller but uses **musl instead of glibc**, which breaks manylinux wheels — meaning Python packages compile from source, builds get slow, and you can hit subtle runtime differences. **Saying this specifically is a strong signal**, because "just use alpine" is common bad advice. `distroless` is the security-maximal option (no shell at all).

---

## 4. Volumes — persistence

| Type | Syntax | Use |
|---|---|---|
| **Named volume** | `-v mydata:/var/lib/postgresql/data` | **Production persistence.** Docker-managed, portable, backup-able. |
| **Bind mount** | `-v $(pwd):/app` | **Development.** Live code reload. Host-path dependent. |
| **tmpfs** | `--tmpfs /tmp` | In-memory only. Secrets, scratch space. Never touches disk. |
| **anonymous** | `-v /app/node_modules` | Usually accidental. Orphans accumulate. |

> **The answer:** "The container's writable layer is ephemeral — `docker rm` destroys it. Volumes are how data outlives the container. In production I use **named volumes**, because Docker manages the location and they're portable across hosts and backends. In development I use **bind mounts** so code changes reflect without rebuilding. And I use **tmpfs** for anything sensitive I don't want landing on disk.
>
> The gotcha people hit is that a bind mount **shadows** whatever was at that path in the image — mount your source over `/app` and you've hidden the `node_modules` or `.venv` the build produced. The fix is an anonymous volume on the subdirectory to mask it back."

```bash
docker volume ls; docker volume prune       # orphaned volumes eat real disk
```

---

## 5. Networking and ports

**Drivers:**

| Driver | Behaviour |
|---|---|
| `bridge` | Default. Private network; containers reach each other by name via Docker's embedded DNS. |
| `host` | No isolation — uses the host's network stack directly. Fastest, Linux only. |
| `none` | No networking. |
| `overlay` | Multi-host (Swarm/K8s). |
| `macvlan` | Container gets its own MAC on the physical network. |

**Ports:** `-p 8080:80` maps **host 8080 → container 80**. `EXPOSE` in a Dockerfile is documentation only — it publishes nothing.

> 🎯 **"How do containers talk to each other?"** — *this was explicitly on their checklist:*
>
> "On a **user-defined bridge network**, Docker runs an embedded DNS server, so containers resolve each other **by container name or service name**. So a web container connects to `postgres://db:5432` and Docker resolves `db`. That's the whole mechanism and it's why you almost never need `--link`, which is deprecated.
>
> Two things to know. First, the **default** bridge network doesn't have DNS resolution by name — you only get it on user-defined networks, which is one reason Compose creates one automatically. Second, you don't need to publish ports for container-to-container traffic. `-p` is only for reaching a container **from the host**. Publishing your database port to the host is a common and unnecessary security exposure.
>
> And `localhost` inside a container means *that container*, not the host. To reach the host you need `host.docker.internal` on Docker Desktop, or `--add-host=host.docker.internal:host-gateway` on Linux. That trips up nearly everyone once."

---

## 6. Docker Compose

```yaml
services:
  api:
    build:
      context: .
      target: builder            # build a specific multi-stage target
    ports: ["8000:8000"]
    environment:
      DATABASE_URL: postgresql://app:secret@db:5432/app   # ← "db" is the service name
    depends_on:
      db:
        condition: service_healthy     # ← waits for the HEALTHCHECK, not just start
    develop:
      watch:
        - action: sync
          path: ./src
          target: /app/src

  db:
    image: postgres:16
    environment:
      POSTGRES_PASSWORD_FILE: /run/secrets/db_pw
    volumes:
      - pgdata:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U postgres"]
      interval: 5s
      retries: 5
    secrets: [db_pw]

volumes:
  pgdata:
secrets:
  db_pw:
    file: ./secrets/db_password.txt
```

**Points worth making:**

- **`depends_on` alone only waits for the container to *start*, not to be *ready*.** `condition: service_healthy` is the fix and this is a very common production bug — the API starts, the database isn't accepting connections, the API crashes.
- Compose creates a **default user-defined network**, so service names resolve as hostnames automatically.
- **Compose is for local development and single-host deployment.** For production orchestration you want Kubernetes or ECS. Say that unprompted — it shows you know the boundary.

---

## 7. Security and production concerns

- **Never run as root.** `USER` in the Dockerfile.
- **Never bake secrets into images.** `docker history` reveals every build arg and layer. Use runtime env vars, mounted secrets, or a secrets manager.
- **Pin base images** by digest (`python:3.13-slim@sha256:...`) for reproducibility.
- **Scan images** — `docker scout`, Trivy, Snyk. Integrate into CI.
- **Read-only root filesystem** — `--read-only` plus tmpfs for writable paths.
- **Drop capabilities** — `--cap-drop=ALL --cap-add=NET_BIND_SERVICE`.
- **`--no-new-privileges`** to block setuid escalation.
- **Resource limits** — `--memory`, `--cpus`. Without them one container can starve the host. **Python doesn't see CPU quotas:** `os.cpu_count()` reports the *host's* cores, so `workers = 2 × cpu_count() + 1` on a 64-core node inside a 2-CPU container starts 129 workers. Set worker counts explicitly from configuration. A container that exceeds `--memory` is killed by the kernel's OOM killer (exit code 137).
- **Handle signals.** Exec-form `ENTRYPOINT`, a SIGTERM handler (or a server that has one), and `--init` (tini) if your process spawns children (§3).
- **Log to stdout/stderr**, never to files inside the container.

---

## 8. Lab

```bash
# 1. Build the multi-stage image from §3. Compare sizes.
docker build -t app:multi .
docker build -t app:single -f Dockerfile.single .
docker images | grep app

# 2. Prove layer caching: change a source file, rebuild, watch which steps say CACHED.
# 3. Prove ephemerality
docker run -d --name t alpine sleep 999
docker exec t sh -c 'echo hi > /tmp/f'
docker rm -f t && docker run --rm alpine cat /tmp/f     # gone

# 4. Prove volume persistence
docker volume create d
docker run --rm -v d:/data alpine sh -c 'echo hi > /data/f'
docker run --rm -v d:/data alpine cat /data/f           # survives

# 5. Prove DNS on a user-defined network
docker network create n
docker run -d --name web --network n nginx
docker run --rm --network n alpine sh -c 'apk add -q curl && curl -s web'   # resolves!
docker run --rm alpine ping web                          # fails on default bridge

# 6. Prove root is the default, then fix it
docker run --rm alpine id                # uid=0(root)
docker run --rm --user 1000:1000 alpine id

# 7. Full compose stack from §6; kill the DB and watch depends_on behaviour.
# 8. Scan an image: docker scout cves app:multi
```

---

## 9. Self-check

1. Container vs VM — what exactly is virtualised in each? Name the two kernel features.
2. Image vs container in one sentence. What is the writable layer?
3. Why order Dockerfile instructions least- to most-changing?
4. What does a multi-stage build buy you? Two benefits.
5. Why is `alpine` sometimes the wrong choice for Python?
6. `ENTRYPOINT` vs `CMD`; exec form vs shell form and the signal consequence.
7. Named volume vs bind mount vs tmpfs — when each?
8. How does a container resolve another container's hostname? What's required?
9. Does container-to-container traffic need `-p`? Why not?
10. What does `EXPOSE` actually do?
11. What's wrong with `depends_on` without a condition?
12. Five container security practices.
13. Why `PYTHONUNBUFFERED=1`?
14. Your container uses exec form and still takes 10 s to stop. Why, and what are two fixes?
15. Why is deriving worker counts from `os.cpu_count()` dangerous in a container?

**Tomorrow: AWS — also scored 1/4, and you have real production experience there that you failed to spend.**
