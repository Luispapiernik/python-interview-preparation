# Day 15 — Docker

> **Scored 1/4** despite the interviewer covering images, containers, volumes, and networking. Their checklist row was: Containerization vs Virtualization · Image vs Container · Volumes · Ports · Compose. Those five are the exact question list. This file answers all five properly and adds the depth that moves 1/4 to 3/4.

**What you need before starting.** `foundations/01_how_computers_run_programs.md` §3 (processes and signals) and `foundations/03_networks_from_scratch.md` §2 (IP addresses and NAT). No Docker knowledge is assumed.

**What to have installed.** Docker Desktop on a Mac or Windows machine, or Docker Engine on Linux. Check it with `docker version`: it must print a `Client` part and a `Server` part. If the `Server` part is an error, Docker is installed but not running; start Docker Desktop.

**How to study it.** Two sittings: §1–§3 (what a container is, how an image is built, how it stops), then §4–§7 (data, network, Compose, production). The lab in §8 uses the small application written in §3.

---

## 1. Containerization vs virtualization

### 1.1 The problem: "it works on my machine"

You have a payments API. On your laptop it runs on Python 3.14 with the PostgreSQL client library installed. The server has Python 3.11 and no client library. A second application on the same server needs an older version of the same library. Every deployment becomes a discussion about what is installed where.

The program depends on much more than its own code: an interpreter, shared libraries, certificates, configuration files, a free port. The solution is to **ship the program together with everything it needs**, and to run it so that it does not see or disturb its neighbours.

There are two ways to do that. Ship a whole computer, or ship a process with its files.

### 1.2 Virtual machines: ship a whole computer

The **kernel** is the core of an operating system. It is the only program that talks to the hardware directly; all other programs ask it for memory, files and network through system calls. Everything outside the kernel (shells, libraries, Python, your code) is called **user space**.

A **virtual machine (VM)** is a simulated computer. A program called a **hypervisor** gives each VM virtual CPUs, virtual memory and virtual disks. Inside, a complete operating system boots, with its own kernel. The guest does not know that the hardware is simulated.

The isolation is strong, because two guests share only the hypervisor. The price is that every guest boots a kernel, runs its own system services and stores a full operating system on disk.

### 1.3 Containers: ship a process with its files

A **container** is an ordinary process, or a small group of processes, started by the host's own kernel with three restrictions:

1. **Namespaces** limit what it can *see*.
2. **cgroups** limit what it can *use*.
3. Its own **root filesystem** decides which files it finds under `/`.

```text
   VIRTUAL MACHINES                          CONTAINERS

 +---------+  +---------+             +---------+  +---------+
 |  app A  |  |  app B  |             |  app A  |  |  app B  |
 |  libs   |  |  libs   |             |  libs   |  |  libs   |
 | kernel  |  | kernel  |             +---------+  +---------+
 +---------+  +---------+             +----------------------+
 +----------------------+             |   one host kernel    |
 |      hypervisor      |             |  namespaces, cgroups |
 +----------------------+             +----------------------+
 +----------------------+             +----------------------+
 |       hardware       |             |       hardware       |
 +----------------------+             +----------------------+
```

There is no "container" object in the Linux kernel. The word describes a process that was started with these restrictions. So starting one takes about as long as starting a process, and `ps` on a Linux host lists your containerised Python next to all other processes.

| | Virtual machine | Container |
|---|---|---|
| **Isolates** | Hardware (via hypervisor) | Processes (via kernel features) |
| **Contains** | Full guest OS + kernel | Your app + its user-space dependencies |
| **Start time** | Usually seconds to tens of seconds | Usually well under a second |
| **Size** | Often gigabytes | Often tens to hundreds of megabytes |
| **Kernel** | Its own | **Shares the host kernel** |
| **Isolation strength** | Strong (hardware boundary) | Weaker (shared kernel = shared attack surface) |

### 1.4 Namespaces: what a process can see

Normally there is one list of processes, one set of network interfaces and one hostname for the whole machine. A **namespace** is a separate copy of one of these lists. A process belongs to one namespace of each kind and sees only what is inside it.

You can create namespaces without Docker. The Linux command `unshare` starts a program in new ones:

```bash
unshare --user --map-root-user --pid --fork --mount-proc --uts \
  bash -c 'hostname box; echo "host: $(hostname), my pid: $$, uid: $(id -u)"; ps -e'
```

Real output from a Linux machine, run as an ordinary user:

```text
host: box, my pid: 1, uid: 0
    PID TTY          TIME CMD
      1 ?        00:00:00 bash
      4 ?        00:00:00 ps
```

Read it against the flags:

- `--pid --fork` starts the program in a new process-ID namespace. Bash believes it is process 1, and `ps` finds no other process of the machine. Seen from the host, the same bash has an ordinary number such as 24817. One process, two numbers.
- `--mount-proc` gives it a fresh `/proc`, the virtual directory from which `ps` reads the process list. Without it, `ps` would still show the host's processes.
- `--uts` gives it its own hostname, so `hostname box` did not rename the machine.
- `--user --map-root-user` maps user 0 (root) *inside* to your unprivileged user *outside*. It is root in its own world and nobody special in ours.

On a Mac there is no Linux kernel to try this on, but you can run the same line inside a privileged container: `docker run --rm -it --privileged debian:trixie-slim bash` (install `ps` there with `apt-get update && apt-get install -y procps`).

The namespaces to know by name:

| Namespace | Isolates | What you notice in a container |
|---|---|---|
| `pid` | Process IDs | Your process is PID 1 inside (§3 explains why that matters) |
| `net` | Interfaces, routing table, ports | Two containers can both listen on port 8000; `localhost` means *this container* |
| `mnt` | Mounted filesystems | `/` is the image, not the host's disk |
| `uts` | Hostname | `hostname` prints the container ID |
| `ipc` | Shared memory, semaphores | Processes cannot reach another container's shared memory |
| `user` | User and group IDs | Root inside can be mapped to an unprivileged user outside |
| `cgroup` | The view of the cgroup tree | The container sees its own group as the root |

⚠️ Docker uses all of these by default **except `user`**. Unless you enable user-namespace remapping or rootless mode, UID 0 in the container is UID 0 on the host kernel. That is why "do not run as root" is the first security rule in §7.

### 1.5 cgroups: what a process can use

Namespaces do not stop a process from using all the memory of the machine. That is the job of **control groups (cgroups)**: the kernel puts processes in a group, measures what the group uses, and enforces limits on it.

`docker run --memory 512m --cpus 1.5 …` writes these values into files of the container's group. On a system with cgroup version 2, the current one, you can read them from inside the container (expected output):

```text
$ cat /sys/fs/cgroup/memory.max      # 512 MiB in bytes
536870912
$ cat /sys/fs/cgroup/cpu.max         # quota and period, in microseconds
150000 100000
```

The two limits behave differently:

- **Memory cannot be taken back.** If the group needs more than `memory.max` and the kernel cannot free enough cache, the **OOM killer** (out-of-memory killer) kills a process of the group with SIGKILL.
- **CPU time can be postponed.** `150000 100000` means: in every period of 100 ms, the group may use 150 ms of CPU time in total. When the quota is used up, its threads wait for the next period. This is **throttling**: the program becomes slower but is not killed.

cgroups can also limit the number of processes (`--pids-limit`) and disk bandwidth.

### 1.6 The root filesystem: overlay layers

The third ingredient gives each container its own `/`. Copying a complete Debian for every container would be slow and wasteful. Linux has a better tool: **OverlayFS**, a **union filesystem**. It shows several directories stacked on top of each other as one. The lower ones are read-only; one upper directory receives all changes.

Again you can do it by hand. This script needs root, or the privileged container from §1.4:

```bash
mount -t tmpfs tmpfs /mnt && cd /mnt              # scratch space in memory
mkdir image rw work merged
echo "debug = false" > image/settings.ini         # pretend this is an image
echo "hello"         > image/readme.txt

mount -t overlay overlay -o lowerdir=image,upperdir=rw,workdir=work merged

echo "debug = true" > merged/settings.ini         # change a file
rm merged/readme.txt                              # delete a file
echo "tmp" > merged/new.txt                       # create a file

echo "== merged"; ls merged
echo "== rw";     ls -l rw
echo "== image";  ls image; cat image/settings.ini
```

Real output:

```text
== merged
new.txt
settings.ini
== rw
total 8
-rw-r--r-- 1 root root    4 Dec 22 14:31 new.txt
c--------- 2 root root 0, 0 Dec 22 14:31 readme.txt
-rw-r--r-- 1 root root   13 Dec 22 14:31 settings.ini
== image
readme.txt
settings.ini
debug = false
```

What happened:

- `merged` is what the container would see: the changed file, the new file, and no `readme.txt`.
- `image` did not change at all. `settings.ini` still says `false`.
- The changed file was first copied up to `rw` and then modified there. This is **copy-on-write**: nothing is copied until somebody writes.
- The deletion is a special marker in `rw` (the line starting with `c`), called a **whiteout**. It hides the lower file. **The lower file still exists and still uses space.** Remember this for §3: deleting a file in a later image layer does not make the image smaller.

(`workdir` is an empty directory that OverlayFS needs for its own temporary files.)

A hundred containers can use the same `image` directory, each with its own small `rw` directory. That is how a hundred containers share the storage of one image.

### 1.7 What happens when you type `docker run`

Docker is several programs. For `docker run -d -p 8000:8000 payments-api:1`:

```text
docker (CLI)  --HTTP-->  dockerd  ---->  containerd  ---->  runc  ---->  your process
 parses flags            networks,       images, layers,     creates namespaces
                         volumes, API    supervision         and cgroup, then exec
```

1. The **CLI** sends an API request to the daemon, `dockerd`. A **daemon** is a background service.
2. If the image is not on this machine, it is **pulled**, that is, downloaded from a **registry**, a server that stores images. The default registry is Docker Hub.
3. **containerd** prepares the overlay filesystem: the image layers below, a new empty writable layer on top.
4. `dockerd` creates the network interface and the port rule (§5).
5. **runc** creates the namespaces and the cgroup, switches the root directory to the overlay mount, and calls `exec()` to replace itself with your program. Your program is now PID 1 of the container.
6. When that process exits, the container is finished. A container lives exactly as long as its main process.

Kubernetes uses containerd (or a similar runtime) and runc directly, without `dockerd`. The image format is a public standard, maintained by the **Open Container Initiative (OCI)**. So an image built by Docker runs there unchanged.

### 1.8 Consequences of sharing a kernel

- **A kernel vulnerability is shared.** A program that exploits a kernel bug can leave its container. In a VM it would also have to break the hypervisor. Platforms that run code from strangers therefore add a boundary: **Firecracker** (used by AWS Lambda) starts very small VMs in a fraction of a second; **gVisor** puts a user-space kernel between the container and the real one.
- **A Linux container needs a Linux kernel.** On macOS and Windows, Docker Desktop runs a Linux VM in the background and your containers run in it.
- **The CPU architecture must match.** An image contains machine code. An image built on an Apple Silicon Mac is `arm64`; most servers are `amd64`. Running it there fails with `exec format error`. Build for the target with `docker build --platform linux/amd64 …`.

### 1.9 The section in one minute

> 🎯 **The answer:** "A VM virtualises hardware — a hypervisor gives each guest its own kernel, so you're running a complete operating system. A container virtualises the *operating system* — it's just a process on the host, isolated by kernel features. **Namespaces control what a process can see; cgroups control what it can use.** An overlay filesystem gives it its own root directory out of shared read-only layers. That's the whole mechanism.
>
> The practical consequence is that containers are much lighter and start almost instantly, but the isolation is weaker because everything shares one kernel — a kernel exploit escapes the container in a way it wouldn't escape a VM. That's why multi-tenant platforms often run containers *inside* VMs, and why things like Firecracker and gVisor exist to get container ergonomics with stronger boundaries.
>
> It's also why a Linux container can't run on a Windows kernel — Docker Desktop is quietly running a Linux VM to make that work."

---

## 2. Image vs container

### 2.1 What an image is

You need the three ingredients of §1 in a form that can be copied to another machine. The namespaces and the cgroup are created at start time. What must be shipped is the root filesystem and the instruction how to start. That package is the **image**. It has three parts:

- **Layers**: compressed archives of files. Each one contains the differences to the layer below: files added, changed or deleted.
- **Config**: a JSON document with the start command, environment variables, user, working directory and exposed ports.
- **Manifest**: the list of the config and layers that belong together, each identified by its **digest**, the SHA-256 hash of its content.

An image is **immutable**. If one byte changes, the digest changes, and it is another image.

### 2.2 Names, tags and digests

```text
ghcr.io/acme/payments-api:3f9c2e1
|______| |_______________| |_____|
registry    repository       tag
```

A **tag** is a label that somebody can move. `python:3.14-slim` points to a new image after every security update. `latest` is only the tag used when you write none; it does not mean "newest". A **digest** (`python@sha256:…`) always names the same bytes.

In practice: tag your own images with the Git commit, never reuse a tag, and never deploy `latest`. If production runs `latest`, nobody can say which code that is, and there is nothing to roll back to.

### 2.3 What a container adds

Starting a container adds a thin **writable layer** on top of the image layers and runs the start command in fresh namespaces. The relationship is class to object, or executable file to running process: one image, any number of containers.

Every write goes to the writable layer, by copy-on-write. `docker stop` and `docker start` keep that layer. **`docker rm` deletes it.** Deployments replace containers instead of updating them, so anything important in the writable layer is lost at the next deployment. This is why volumes exist (§4).

The states a container can be in:

```text
docker create        docker start          process exits / docker stop      docker rm
   (nothing) --> created -----------> running ---------------------> exited ----------> gone
                                         ^------- docker start --------'
```

`docker run` is `create` plus `start` (plus `pull` if needed). An *exited* container still has its logs, its exit code and its writable layer. This is what makes debugging possible in §7.5.

### 2.4 The commands, and what they show

```bash
docker run -d --name api payments-api:1   # -d: in the background; --name: instead of a random name
docker run --rm -it alpine sh             # -it: interactive terminal; --rm: delete it on exit
docker ps                                 # running containers
docker ps -a                              # also the exited ones, with exit codes
docker logs -f api                        # what the process wrote to stdout/stderr; -f follows
docker exec -it api sh                    # start an extra process in the running container
docker inspect api                        # everything Docker knows, as JSON
docker images                             # images on this machine
docker history payments-api:1             # the layers, their size and what created each
docker diff api                           # what changed in the writable layer
```

`docker exec` does not enter a different machine. It starts a second process in the namespaces of the first one.

`docker diff` prints `A` (added), `C` (changed) or `D` (deleted) per path. If it lists files you care about, they are in the wrong place.

Since Docker 29, `docker images` hides untagged images unless you add `--all`. An untagged ("dangling") image is usually an old build whose tag moved to a newer one. `docker image prune` removes them.

### 2.5 The section in one minute

> **"An image is a read-only template; a container is a running instance of it. The relationship is class to object, or executable to process."**
>
> Mechanically: an image is a stack of read-only layers plus metadata. Starting a container adds a **thin writable layer** on top and runs the entrypoint in fresh namespaces. Every write goes to that top layer via copy-on-write — the underlying layers are never modified, which is how a hundred containers share one image's storage.
>
> **The corollary that matters: the writable layer dies with the container.** That's why volumes exist.

---

## 3. Layers and caching — where Dockerfile skill shows

### 3.1 The example application

All examples and the lab use one small service. Create it now; you need it in §6, in §8 and in the Kubernetes lab. `uv` is the package manager used in this repo; `uv add` records a dependency in `pyproject.toml` and the exact resolved versions in `uv.lock`.

```bash
uv init --bare --python 3.14 payments-api    # creates only pyproject.toml
cd payments-api
uv add fastapi uvicorn                       # updates pyproject.toml, creates uv.lock and .venv
mkdir app && touch app/__init__.py
```

`app/main.py`:

```python
"""Small payments API used by the Docker and Kubernetes labs."""
import asyncio
import os
import socket

from fastapi import FastAPI, Response

app = FastAPI()
leaked: list[bytes] = []


async def dependency_ok() -> bool:
    """True if a TCP connection to DEPENDENCY ("host:port") can be opened within one second."""
    target = os.environ.get("DEPENDENCY", "")
    if not target:
        return True
    host, port = target.rsplit(":", 1)
    try:
        async with asyncio.timeout(1):
            _, writer = await asyncio.open_connection(host, int(port))
    except OSError:  # refused, unknown host, or TimeoutError (a subclass of OSError)
        return False
    writer.close()
    return True


@app.get("/health/live")
async def live() -> dict[str, str]:
    return {"status": "alive"}


@app.get("/health/ready")
async def ready(response: Response) -> dict[str, str]:
    if await dependency_ok():
        return {"status": "ready"}
    response.status_code = 503
    return {"status": "dependency unavailable"}


@app.get("/work")
async def work(ms: int = 200) -> dict[str, str]:
    await asyncio.sleep(ms / 1000)
    return {"served_by": socket.gethostname()}


@app.post("/lab/leak")
async def leak(mb: int = 10) -> dict[str, int]:
    leaked.append(b"x" * (mb * 1024 * 1024))  # keep a reference: never freed
    return {"leaked_mb": sum(len(block) for block in leaked) // (1024 * 1024)}
```

It has two health endpoints: *live* means "the process answers", *ready* means "its dependency answers too". `/work` simulates a slow request. `/lab/leak` wastes memory on purpose, for the labs. Never ship an endpoint like that.

### 3.2 What a Dockerfile is

A **Dockerfile** is a text file with the steps that build an image. `docker build -t payments-api:1 .` does three things:

1. It sends the directory `.` to the builder. This directory is the **build context**. `COPY` can only read files inside it.
2. It executes the instructions from top to bottom, each on the result of the one before.
3. It stores the result under the name given with `-t`.

The builder is a component called **BuildKit**. The instructions you need:

| Instruction | Effect | Adds files to the image? |
|---|---|---|
| `FROM image AS name` | Start from this image; begins a new stage | Uses the base's layers |
| `WORKDIR /app` | Current directory for what follows; created if missing | Only the empty directory |
| `COPY src dst` | Copy from the build context, or from another stage with `--from` | **Yes** |
| `RUN command` | Execute a command **at build time** and keep the files it changed | **Yes** |
| `ENV K=V` | Environment variable, at build time and in the container | No, metadata |
| `ARG K` | Variable that exists at build time only | No |
| `USER name` | User for the following steps and for the container | No, metadata |
| `EXPOSE 8000` | Documentation: the app listens here. Publishes nothing | No, metadata |
| `ENTRYPOINT`, `CMD` | What to execute **at start time** | No, metadata |

So the common sentence "each instruction creates a layer" is only half right. `RUN` and `COPY` create layers with files; the others change the config.

### 3.3 The build cache, traced

**The problem.** This Dockerfile works, but it is slow every day:

```dockerfile
FROM python:3.14-slim
WORKDIR /app
COPY . .
RUN pip install uv && uv sync --locked
CMD ["/app/.venv/bin/uvicorn", "app.main:app", "--host", "0.0.0.0"]
```

You change one line of `app/main.py` and all dependencies are installed again. To see why, look at how the cache decides. For each step, the builder computes a key and looks for an earlier result with the same key:

- For `RUN`, the key is the previous step plus the **text of the command**. The builder does not know what the command would do today.
- For `COPY`, the key is the previous step plus a **checksum of the copied files**. Modification times are ignored; content and permissions count.

Because each key includes the previous step, **the first miss makes every following step a miss**. Compare two orders after a change in `app/main.py`:

```text
ORDER A (above)                          ORDER B
FROM python:3.14-slim      CACHED        FROM python:3.14-slim           CACHED
WORKDIR /app               CACHED        WORKDIR /app                    CACHED
COPY . .                   changed       COPY pyproject.toml uv.lock ./  CACHED
RUN ... uv sync            runs again    RUN uv sync                     CACHED
                                         COPY app/ ./app/                changed
rebuild: all packages again              rebuild: one small copy
```

**Order Dockerfile instructions from least to most frequently changing.** That single principle is most of Dockerfile optimisation.

Three traps follow from the same rules:

- **`RUN apt-get update` alone in a line.** Its text never changes, so its result stays in the cache for months. A later `RUN apt-get install …` then works with an old package list and fails with "404 Not Found". Write both in one `RUN`, joined with `&&`.
- **Deleting in a later step.** `RUN rm -rf /big` in its own step only adds a whiteout (§1.6). The bytes stay in the layer below. Delete in the same `RUN` that created the files, or use the multi-stage build below.
- **An untidy build context.** With `COPY . .`, a changed log file or `.git` directory breaks the cache.

The third one is solved with a `.dockerignore` file next to the Dockerfile. It lists what never enters the build context:

```text
.git
.venv
__pycache__/
*.pyc
.env
secrets/
```

`.venv` matters most for correctness: it was created on your Mac and does not work on Linux. `.env` and `secrets/` matter for security.

### 3.4 Multi-stage builds: a production Dockerfile, line by line

**The problem.** Building needs tools that running does not: `uv`, sometimes a C compiler and header files. They make the image larger, and every extra program is something an attacker can use and a scanner can complain about.

A **multi-stage build** has several `FROM` lines. Each one starts a new, separate image. Only the last stage becomes the result; it copies what it needs from the earlier ones. Save this as `Dockerfile`:

```dockerfile
# syntax=docker/dockerfile:1

# ---- build stage ----
FROM python:3.14-slim AS builder
COPY --from=ghcr.io/astral-sh/uv:0.14 /uv /bin/uv
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy UV_PYTHON_DOWNLOADS=0
WORKDIR /app
COPY pyproject.toml uv.lock ./
RUN --mount=type=cache,target=/root/.cache/uv \
    uv sync --locked --no-dev

# ---- runtime stage ----
FROM python:3.14-slim
RUN useradd --uid 10001 --create-home app
WORKDIR /app
COPY --from=builder /app/.venv /app/.venv
COPY app/ ./app/
ENV PATH="/app/.venv/bin:$PATH" PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1
USER 10001
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s \
  CMD ["python", "-c", "import urllib.request as u; u.urlopen('http://localhost:8000/health/live', timeout=2)"]
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--timeout-graceful-shutdown", "20"]
```

(Comments in a Dockerfile must start the line. A `#` after an instruction becomes an argument.)

**The build stage**

- `# syntax=…` selects the version of the Dockerfile language. Version 1 supports the `--mount` option used below.
- `FROM python:3.14-slim AS builder`: Debian with Python and little else. `builder` is the name of the stage.
- `COPY --from=ghcr.io/astral-sh/uv:0.14 /uv /bin/uv` takes one file, the `uv` program, out of the official uv image.
- `UV_COMPILE_BYTECODE=1` compiles `.py` to `.pyc` files now, so that the first start in production is faster.
- `UV_LINK_MODE=copy` copies packages from the cache. The default is hard links, which cannot cross from the cache mount to the image filesystem.
- `UV_PYTHON_DOWNLOADS=0` forbids uv to download another Python. The virtual environment must point to the Python that also exists in the runtime stage.
- `COPY pyproject.toml uv.lock ./` comes before the source code. This is the order B of §3.3.
- `uv sync` creates `/app/.venv` from the lock file. `--locked` fails the build if `uv.lock` does not match `pyproject.toml`, instead of silently resolving other versions. `--no-dev` leaves out test tools.
- `--mount=type=cache,target=/root/.cache/uv` keeps uv's download directory **between builds** without putting it into the image. When you add one package, only that one is downloaded. With pip the target would be `/root/.cache/pip`.

**The runtime stage**

- The second `FROM` starts from a clean image. Nothing from `builder` is in it.
- `useradd --uid 10001` creates an unprivileged user. A fixed number is useful because Kubernetes can verify that a *numeric* user is not root; it cannot check a name.
- `COPY --from=builder /app/.venv /app/.venv` brings only the installed packages. The path must be the same as in the build stage, because the scripts in a virtual environment contain absolute paths.
- `COPY app/ ./app/` is last, because it changes most often. The files belong to root, and the application user can read but not modify them. That is what you want.
- `ENV PATH=…` puts the virtual environment first, so `uvicorn` and `python` are the right ones. No "activate" is needed.
- `PYTHONUNBUFFERED=1`: when output goes to a pipe instead of a terminal, Python collects it in a buffer. If the container is killed, the last lines, the ones that explain the crash, are lost. This setting writes them immediately.
- `PYTHONDONTWRITEBYTECODE=1`: do not create `.pyc` files at run time; the user could not write them anyway.
- `USER 10001`: from here on, not root.
- `HEALTHCHECK` is a command that Docker runs inside the container every 30 s. Exit code 0 means healthy. `urlopen` raises an exception for a refused connection or a 5xx answer, and Python then exits with 1. During `--start-period`, failures do not count, and Docker checks every 5 s (the default of `--start-interval`) until the first success. ⚠️ Docker and Compose use this result. **Kubernetes ignores `HEALTHCHECK`** and has its own probes (`week3_infra/07_kubernetes.md` §3).
- `CMD [...]` starts the server. `--host 0.0.0.0` is essential: the default `127.0.0.1` accepts connections only from inside the container (§5.3).

**What you gain:** the final image has no uv, no compiler and no download cache. It is smaller *and* has a smaller attack surface.

**How many processes per container?** Here it is one uvicorn process, and you scale by running more containers. The alternative is several workers in one container: `uvicorn --workers 2`, or gunicorn as process manager with the worker class `uvicorn_worker.UvicornWorker` (from the package `uvicorn-worker`; the old `uvicorn.workers` module is deprecated). Whatever you choose, set the number explicitly (§7.3).

### 3.5 `ENTRYPOINT`, `CMD`, exec form and shell form

Both say what to start. `ENTRYPOINT` is the fixed program and `CMD` its default arguments. If there is no `ENTRYPOINT`, `CMD` is the complete command. Arguments after the image name in `docker run` replace `CMD` only.

| Dockerfile | `docker run img` executes | `docker run img --help` executes |
|---|---|---|
| `CMD ["uvicorn", "app.main:app"]` | `uvicorn app.main:app` | `--help` (fails: no such program) |
| `ENTRYPOINT ["uvicorn"]` + `CMD ["app.main:app"]` | `uvicorn app.main:app` | `uvicorn --help` |

Use `CMD` alone for applications: it is easy to replace with `sh` when debugging. Use `ENTRYPOINT` when the image behaves like a command-line tool.

Each has two ways to write it:

- **Exec form**, a JSON list: `CMD ["python", "app.py"]`. The program is started directly.
- **Shell form**, plain text: `CMD python app.py`. Docker starts `/bin/sh -c "python app.py"`. Variables like `$PORT` are expanded, but a shell now stands between Docker and your program.

That shell is the cause of the most famous Docker shutdown problem.

### 3.6 PID 1, signals and graceful shutdown

**The problem.** You deploy a new version. `docker stop` takes 10 seconds and some customers see failed requests. Why?

`docker stop` sends **SIGTERM** to **PID 1 of the container**, waits a grace period (10 s by default in Docker, 30 s in Kubernetes), and then sends **SIGKILL**, which no program can catch. Whether your app ends cleanly depends on who PID 1 is and what it does with SIGTERM.

Two rules explain everything:

1. **A shell at PID 1 does not forward signals.** SIGTERM arrives at `sh`. Your Python process is its child and hears nothing.
2. **PID 1 has no default signal actions.** Normally a process without a SIGTERM handler is terminated by the kernel. For the first process of a PID namespace the kernel makes an exception: a signal without a handler is ignored, so that the "init" process cannot be killed by accident. Python installs a handler for SIGINT (it becomes `KeyboardInterrupt`) but **none for SIGTERM**.

The table shows a measurement with a small script as PID 1 of a new PID namespace (created with `unshare`, not Docker), a job that needs 1 s to finish, and a grace period of 4 s:

| Start command | SIGTERM handler in Python | Result |
|---|---|---|
| shell form (`sh -c`) | no | killed after 4 s |
| shell form (`sh -c`) | yes | killed after 4 s; **the handler never ran** |
| exec form | no | killed after 4 s; signal ignored by PID 1 |
| exec form | yes | clean exit after 1.0 s |
| `sh -c "exec python …"` | yes | clean exit after 1.0 s |

The last line shows the fix when you need a shell, for example in a start script: `exec` replaces the shell with your program, which then *is* PID 1. Some shells do this by themselves for a single command: `bash -c` did in this test, Debian's `sh` did not. Do not rely on it.

Web servers such as uvicorn and gunicorn install SIGTERM handlers. Your own workers must do it themselves:

```python
import signal
import time
from types import FrameType

stopping = False


def on_sigterm(signum: int, frame: FrameType | None) -> None:
    global stopping
    stopping = True                       # only set a flag; the loop decides when to stop


signal.signal(signal.SIGTERM, on_sigterm)

job = 0
while not stopping:
    job += 1
    print(f"job {job} started", flush=True)
    time.sleep(2)                         # the work
    print(f"job {job} committed", flush=True)
print("no more jobs taken, closing connections", flush=True)
```

Real output when SIGTERM arrives in the middle of job 1:

```text
job 1 started
job 1 committed
no more jobs taken, closing connections
```

The handler only sets a flag. The running job finishes, and no new job begins. If a job can take longer than the grace period, it must be safe to repeat, because SIGKILL will interrupt it.

**Graceful shutdown of a web service** has the same shape: stop accepting new connections → finish the requests in progress → close the connection pools → exit, all inside the grace period. Uvicorn does this on SIGTERM. `--timeout-graceful-shutdown 20` limits the waiting to 20 s; without it uvicorn waits as long as a request lasts. Choose a value below the grace period, and raise Docker's with `docker stop --timeout 30` (in Compose `stop_grace_period: 30s`).

**The second duty of PID 1 is to collect zombies.** When a process ends, a small record stays until its parent reads the exit status; that is a zombie. Orphaned processes are given to PID 1, which must collect them. Your Python app does not. If it starts other programs that start children of their own, the records accumulate until no new process can be created. `docker run --init` puts a tiny program, **tini**, at PID 1. It forwards signals to your app and collects zombies. With tini, Python is no longer PID 1, so the default action of SIGTERM works again: the process terminates, although without any cleanup.

Drill D3.2 in `practice/U03_infrastructure.md` lets you measure this with Docker; P3.1 there builds the full zero-downtime version.

### 3.7 Choosing the base image

| Base | Contents | Use it when |
|---|---|---|
| `python:3.14` | Debian with compilers and many libraries, about 1 GB on disk | Build stage, if a package must be compiled |
| `python:3.14-slim` | Debian with Python and the minimum | **Default** |
| `python:3.14-alpine` | Alpine Linux, very small | You tested all dependencies on it |
| distroless | Only the language runtime: no shell, no package manager | Highest security demands |

Why not Alpine by default? Compiled Python packages are distributed as **wheels**, ready-made binaries. The usual Linux wheels (`manylinux`) are built for **glibc**, the C library of Debian and most distributions. Alpine uses a different one, **musl**, and cannot use them. Many popular projects now also publish `musllinux` wheels. If one of your dependencies does not, it is compiled from source: you need a compiler in the image, the build takes minutes, and you run a combination that few people test. The size you save is small compared with your dependencies.

### 3.8 The section in one minute

- `RUN` and `COPY` create layers. The first changed step invalidates the cache for itself **and everything after it**. So: dependencies first, source code last, and a `.dockerignore`.
- **Multi-stage**: build tools stay in the first stage; the final image has only the virtual environment and the code. Smaller, and less to attack.
- **Cache mounts** keep the download cache between builds without putting it in the image.
- **`USER`** with a numeric, non-root ID. **`PYTHONUNBUFFERED=1`** so the last log lines survive a kill.
- **`ENTRYPOINT`** is the executable, **`CMD`** the default arguments. Use exec form: a shell at PID 1 does not forward SIGTERM.
- Exec form alone is not enough: PID 1 ignores signals without a handler, and Python has none for SIGTERM. Use a server that installs one, write your own, or add `--init`.
- `slim` is the sane default. `alpine` uses musl instead of glibc, so some packages have no ready-made wheel.

---

## 4. Volumes — persistence

### 4.1 The problem: replaced containers lose their data

You run PostgreSQL in a container for three weeks. Then you change its memory limit. A container's settings are fixed at creation, so you remove it and create a new one. The database is empty: its files were in the writable layer, and `docker rm` deleted that layer (§2.3).

The solution is to keep the data **outside** the container's filesystem and to **mount** it inside. Mounting means: the kernel makes a directory from somewhere else appear at a path in the container. Writes to that path skip the overlay filesystem and go to the real location. This is also faster for a database, because there is no copy-on-write.

### 4.2 The four kinds of mount

| Type | Syntax | Where the data is | Use |
|---|---|---|---|
| **Named volume** | `-v pgdata:/var/lib/postgresql` | A directory managed by Docker | **Data that must survive**: databases, uploads |
| **Bind mount** | `-v "$(pwd)/app:/app/app"` | The host directory you name | **Development**: edit on the host, see it in the container |
| **tmpfs** | `--tmpfs /tmp` | Memory only | Scratch space and secrets; gone when the container stops |
| **Anonymous volume** | `-v /app/.venv` | A volume with a random name | Usually accidental; one useful trick below |

How Docker tells them apart: if the part before the colon starts with `/` or `.`, it is a host path, so a bind mount. If it is a plain name, it is a named volume. If there is no colon, it is an anonymous volume. A `:ro` at the end makes the mount read-only.

Two useful differences:

- A new, empty **named volume** is filled with the files that the image has at that path, including their owner. A **bind mount** is not: you see exactly the host directory.
- A named volume belongs to Docker, so it does not depend on the directory structure or user IDs of the host. But with the default driver it still lives **on one machine**. It does not follow a container to another server. For that you need a network storage driver, or a managed database.

### 4.3 The shadowing trap

A bind mount **hides** whatever the image has at that path. Suppose your image has `/app/.venv` with all packages, and in development you mount the whole project:

```bash
docker run -v "$(pwd):/app" payments-api:1
# exec: "uvicorn": executable file not found in $PATH
```

Your host directory now covers `/app`. The image's `/app/.venv` is still there, but invisible. If you see a `.venv` at all, it is the one from your Mac, which cannot run on Linux.

There are two solutions. Mount only the source: `-v "$(pwd)/app:/app/app"`. Or put an anonymous volume on the subdirectory: `-v "$(pwd):/app" -v /app/.venv`. The more specific mount wins, and the new volume is filled from the image.

A second trap is **permissions**. On Linux, file ownership is stored as numbers. If the container runs as UID 10001 and the mounted directory belongs to UID 1000, writing fails with `Permission denied`. Give the directory the right owner, or start the container with `--user "$(id -u):$(id -g)"`. (Docker Desktop on a Mac translates ownership, so this appears first on the Linux server.)

### 4.4 Looking after volumes

```bash
docker volume ls                 # all volumes
docker volume inspect pgdata     # its location on the host ("Mountpoint")
docker system df                 # disk space used by images, containers, volumes, build cache
docker volume prune              # delete anonymous volumes that no container uses
docker volume prune --all        # also named ones: this can delete your database
```

`docker rm` keeps volumes. `docker rm -v` and `docker run --rm` also delete the anonymous ones.

A volume is not a backup. For a database, make a logical dump, which is consistent even while the server is running:

```bash
docker exec db pg_dump -U postgres app > app.sql
```

⚠️ The official `postgres` image changed its path in version 18. **From 18 on, mount the volume at `/var/lib/postgresql`. For 17 and older, mount it at `/var/lib/postgresql/data`.** With the wrong path, version 17 writes into an anonymous volume, and your data seems to vanish when the container is re-created.

### 4.5 The section in one minute

> **The answer:** "The container's writable layer is ephemeral — `docker rm` destroys it. Volumes are how data outlives the container. For data that must survive I use **named volumes**, because Docker manages the location and they don't depend on the host's paths. In development I use **bind mounts** so code changes reflect without rebuilding. And I use **tmpfs** for scratch space and secrets I don't want written to the container's disk.
>
> The gotcha people hit is that a bind mount **shadows** whatever was at that path in the image — mount your source over `/app` and you've hidden the `node_modules` or `.venv` the build produced. The fix is to mount only the source directory, or an anonymous volume on the subdirectory to mask it back.
>
> In production, a named volume still lives on one host. So for the main database I'd normally choose a managed service."

---

## 5. Networking and ports

### 5.1 The mechanism: a virtual switch

A container has its own network namespace (§1.4). At first it is empty, except for `localhost`. Something must connect it. Docker does this with two Linux features:

- A **bridge** is a virtual network switch inside the kernel.
- A **veth pair** is a virtual cable with two ends. One end becomes `eth0` in the container, the other is plugged into the bridge.

```text
  Laptop / server (host)                     host interface 192.168.1.20
 +--------------------------------------------------------|------------+
 |                                          NAT rules (iptables)       |
 |                                                        |            |
 |        bridge "shop_default"  172.18.0.1 --------------+            |
 |          |                         |                                |
 |        veth                      veth                               |
 |          |                         |                                |
 |   +------|---------+       +-------|--------+                       |
 |   | eth0 172.18.0.2|       | eth0 172.18.0.3|                       |
 |   | api   :8000    |       | db    :5432    |                       |
 |   +----------------+       +----------------+                       |
 +---------------------------------------------------------------------+
```

- **Container to container**, same bridge: the packet goes through the virtual switch directly.
- **Container to internet**: the container's address is private. The host replaces the source address with its own. This is **NAT** (network address translation), the same thing your home router does (`foundations/03_networks_from_scratch.md` §2.6).
- **Outside to container**: blocked, unless you publish a port.

### 5.2 How do containers find each other?

IP addresses change with every new container, so you need names. On a **user-defined network** Docker runs a small DNS server, reachable from each container at `127.0.0.11`. It answers with the current IP address of the container or Compose service with that name.

```bash
docker network create shop
docker run -d --name db  --network shop -e POSTGRES_PASSWORD=lab postgres:18
docker run --rm --network shop postgres:18 pg_isready -h db
```

Expected output, once the database has started:

```text
db:5432 - accepting connections
```

`pg_isready` is a small PostgreSQL client that reports whether a server accepts connections. It found the server by the name `db`. No port was published.

⚠️ If you do not specify a network, containers join the **default** bridge, called `bridge`. For historical reasons it has **no name resolution**. That is one reason why Compose creates a network for each project.

### 5.3 Publishing ports, and three classic mistakes

`-p 8080:8000` means **host port 8080 → container port 8000**. Read it as "outside:inside". Docker adds a NAT rule that rewrites the destination of incoming packets.

**Mistake 1: the app listens on `127.0.0.1` inside the container.** Loopback belongs to the container's own namespace. Published traffic arrives at `eth0`, where nobody listens, and `curl` reports `Connection reset by peer` or `Empty reply from server`. Listen on `0.0.0.0`, which means "all interfaces of this namespace".

**Mistake 2: using `localhost` to reach another container or the host.** `localhost` inside a container is that container. Use the service name for another container. For a program on the host use `host.docker.internal`; on Linux you must add `--add-host=host.docker.internal:host-gateway` to have that name.

**Mistake 3: publishing the database.** `-p 5432:5432` listens on *all* interfaces of the host, so the whole network can reach your database. On Linux, Docker's rules are processed before those of `ufw`, a common firewall tool, so a rule there does not protect you. Containers on the same network do not need it. If you want to connect from your laptop's database client, bind it to loopback: `-p 127.0.0.1:5432:5432`.

And `EXPOSE` in a Dockerfile publishes nothing. It documents the port. Only `-p` (or `-P`, which publishes all exposed ports on random host ports) opens it.

### 5.4 Network drivers

| Driver | Behaviour | Use |
|---|---|---|
| `bridge` | Private network on one host | Default; almost always right |
| `host` | No network namespace; the container uses the host's interfaces, `-p` has no effect | Very high packet rates; tools that inspect the host's network |
| `none` | Only loopback | Batch jobs that must not communicate |
| `overlay` | One network across several hosts | Docker Swarm (Docker's own cluster mode) |
| `macvlan` | The container gets its own MAC address on the physical network | Old software that must look like a physical machine |

Kubernetes does not use Docker's drivers. It has its own plug-in system for the same job (`week3_infra/07_kubernetes.md` §2).

### 5.5 The section in one minute

> 🎯 **"How do containers talk to each other?"** — *this was explicitly on their checklist:*
>
> "On a **user-defined bridge network**, Docker runs an embedded DNS server, so containers resolve each other **by container name or service name**. So a web container connects to `postgres://db:5432` and Docker resolves `db`. That's the whole mechanism and it's why you almost never need `--link`, which is a legacy feature.
>
> Two things to know. First, the **default** bridge network doesn't have DNS resolution by name — you only get it on user-defined networks, which is one reason Compose creates one automatically. Second, you don't need to publish ports for container-to-container traffic. `-p` is only for reaching a container **from outside, through the host**. Publishing your database port on all interfaces is a common and unnecessary security exposure.
>
> And `localhost` inside a container means *that container*, not the host. To reach the host you need `host.docker.internal` on Docker Desktop, or `--add-host=host.docker.internal:host-gateway` on Linux. That trips up nearly everyone once."

---

## 6. Docker Compose

### 6.1 The problem: many long commands

Your service needs an API container, a database, a network, a volume and a password. That is five `docker` commands with many flags, in the right order, and every colleague must type them identically. **Docker Compose** replaces them with one YAML file that describes the wanted result. `docker compose up` creates what is missing and re-creates what has changed.

### 6.2 A complete file

`compose.yaml`, next to the `Dockerfile` of §3:

```yaml
services:
  api:
    build: .
    user: "0"                 # development only: watch must be able to write into /app/app
    ports:
      - "127.0.0.1:8000:8000"
    environment:
      DEPENDENCY: db:5432
    depends_on:
      db:
        condition: service_healthy
    stop_grace_period: 30s
    develop:
      watch:
        - action: sync+restart
          path: ./app
          target: /app/app
        - action: rebuild
          path: ./uv.lock

  db:
    image: postgres:18
    environment:
      POSTGRES_USER: app
      POSTGRES_DB: app
      POSTGRES_PASSWORD_FILE: /run/secrets/db_password
    secrets:
      - db_password
    volumes:
      - pgdata:/var/lib/postgresql
    healthcheck:
      test: ["CMD", "pg_isready", "-U", "app", "-d", "app", "-h", "127.0.0.1"]
      interval: 5s
      timeout: 3s
      retries: 10
      start_period: 10s

volumes:
  pgdata:

secrets:
  db_password:
    file: ./secrets/db_password.txt
```

### 6.3 Key by key

**The `api` service**

- `services:` has one entry per kind of container. The name (`api`, `db`) becomes the DNS name on the network.
- `build: .` builds the Dockerfile in this directory. In the long form, `build: {context: ., target: builder}` stops at a named stage.
- `user: "0"` replaces the image's user 10001 by root, only in this file. The `watch` feature below needs it: Compose requires that the container's user can write to the synced directory, and in our image `app/` belongs to root on purpose. Never copy this line to production.
- `ports:` is the same as `-p`. Always quote it: YAML can read an unquoted `22:22` as a number in base 60.
- `DEPENDENCY: db:5432` uses the service name as host name. A real service would have something like `postgresql://app:…@db:5432/app` here.
- `depends_on` with `condition: service_healthy` starts `api` only when the health check of `db` succeeds (§6.4).
- `stop_grace_period: 30s` is the time between SIGTERM and SIGKILL. It is longer than uvicorn's 20 s.
- `develop.watch` is used by `docker compose up --watch`. When a file under `./app` changes, it is copied into the running container and the process is restarted. When `uv.lock` changes, the image is built again. This avoids the bind-mount traps of §4.3.

**The `db` service**

- `image:` uses a ready image instead of building.
- `POSTGRES_USER`, `POSTGRES_DB` and the password are read by the image's start script. It uses them only when the data directory is empty. Changing the password here later changes nothing in an existing database.
- `POSTGRES_PASSWORD_FILE` says: read the password from this file. Many official images support variables ending in `_FILE`.
- `secrets:` mounts the file `./secrets/db_password.txt` at `/run/secrets/db_password`. Compared with an environment variable, it does not appear in `docker inspect` and is not inherited by child processes. Your own code reads it with `Path("/run/secrets/db_password").read_text().strip()`.
- `volumes: pgdata:/var/lib/postgresql` keeps the data. The top-level `volumes:` block declares the name.
- `healthcheck` runs `pg_isready` every 5 s. `-h 127.0.0.1` has a reason: during the first start, the image runs a temporary server for its setup scripts, which listens only on a local socket file. Without `-h`, the check can succeed too early, against that temporary server.

You did not declare a network. Compose creates one called `<directory>_default` and connects all services.

### 6.4 Started is not ready

`depends_on: [db]` without a condition waits only until the *container* of `db` has started. PostgreSQL then needs a few seconds to initialise:

```text
t=0.0 s  db container starts
t=0.1 s  api container starts          <- plain depends_on is satisfied
t=0.4 s  api connects to db:5432       -> connection refused, api crashes
t=3.0 s  db accepts connections        <- service_healthy is satisfied here
```

The health condition fixes the first start. It does not help when the database restarts next week while the API is running. **So the application must also retry**, with a limited number of attempts and growing delays. In production only the retry helps you, because there is no Compose there.

### 6.5 Daily commands

```bash
docker compose up -d --build      # build if needed, create or update everything, in the background
docker compose ps                 # state and health of each service
docker compose logs -f api        # follow the logs of one service
docker compose exec db psql -U app   # a SQL shell in the database container
docker compose config             # print the final file after substitutions: finds YAML mistakes
docker compose down               # remove containers and network; volumes stay
docker compose down -v            # also delete the volumes, so the database is empty again
```

### 6.6 The section in one minute

- **`depends_on` alone only waits for the container to *start*, not to be *ready*.** `condition: service_healthy` is the fix for the first start; retries in the application are the fix for everything after it.
- Compose creates a **default user-defined network**, so service names resolve as hostnames automatically.
- Named volumes survive `docker compose down`; `down -v` deletes them.
- **Compose is for local development and single-host deployment.** It manages one machine: no failover to another one, no rolling update across machines, no autoscaling. For production orchestration you want Kubernetes or ECS (Amazon's container service). Say that unprompted — it shows you know the boundary.

---

## 7. Security and production concerns

### 7.1 Least privilege at run time

Assume that one day an attacker can execute code in your container, for example through a vulnerable library. Every restriction below reduces what they can do next.

**Do not run as root.** Without user-namespace remapping, UID 0 in the container is UID 0 for the host kernel (§1.4). If the attacker escapes, they are root on the host. Even without escaping, root can change your application's files. Put `USER` in the Dockerfile. A web app on port 8000 needs no root right.

**Drop capabilities.** Linux splits the power of root into about 40 **capabilities**, such as `NET_BIND_SERVICE` (listen on a port below 1024) or `SYS_ADMIN` (mount filesystems and much more). Docker leaves a container about a dozen of them. A normal API needs none.

**Forbid gaining privileges.** A *setuid* program, such as `sudo`, runs with the rights of its owner instead of the caller's. The option `no-new-privileges` disables this effect.

**Make the filesystem read-only.** The attacker then cannot leave a program or change your code. Give the app a tmpfs where it needs to write.

All together:

```bash
docker run -d --name api -p 127.0.0.1:8000:8000 \
  --read-only --tmpfs /tmp \
  --cap-drop ALL \
  --security-opt no-new-privileges \
  --memory 512m --cpus 1 --pids-limit 200 \
  payments-api:1
```

Two things you should never do for convenience: `--privileged`, which removes nearly all isolation, and mounting `/var/run/docker.sock` into a container. That socket is the API of the Docker daemon. Whoever can write to it can start a container that mounts the host's whole disk, so it is equal to root on the host.

### 7.2 Secrets and the supply chain

**Never put secrets into an image.** Everybody who can pull the image can read them:

- `ENV API_KEY=…` is visible with `docker inspect`.
- `ARG TOKEN` used in a `RUN` step is visible with `docker history`.
- `COPY .env .` followed by `RUN rm .env` leaves the file in the lower layer (§1.6).

At run time, pass secrets as mounted files or environment variables, or read them from a secrets manager. If the *build* needs a secret, for example a token for a private package index, use a **secret mount**. The file exists only during that step and is stored in no layer:

```dockerfile
RUN --mount=type=secret,id=index_token \
    UV_INDEX_INTERNAL_PASSWORD="$(cat /run/secrets/index_token)" uv sync --locked --no-dev
```

```bash
docker build --secret id=index_token,src=./secrets/index_token.txt -t payments-api:1 .
```

(`UV_INDEX_<NAME>_PASSWORD` is how uv receives the password for an index called `internal` in `pyproject.toml`. If the index also wants a user name, set `UV_INDEX_INTERNAL_USERNAME`.)

**Know what is inside.** Most of the code in your image was written by others.

- **Scan** images for known vulnerabilities (**CVEs**, publicly listed ones). `trivy image payments-api:1` and `docker scout cves payments-api:1` compare the installed packages with a database and list findings with a severity and the version that fixes them. Run this in the pipeline and fail on fixable critical findings. Scan again regularly, because new CVEs appear for old images.
- **Pin the base image** by digest (`FROM python:3.14-slim@sha256:…`) if you need reproducible builds. A tag can point to something else tomorrow. The price is that security updates no longer arrive by themselves, so let a bot such as Dependabot or Renovate propose new digests, and rebuild regularly.

### 7.3 Resource limits and the worker-count trap

Without `--memory` and `--cpus`, one container can use the whole machine and starve the others. Set both (§1.5 explains what happens at the limit).

**Python doesn't see CPU quotas.** `os.cpu_count()` reports the CPUs of the *host*. The quota lives in the cgroup file `cpu.max`, which this function does not read. `os.process_cpu_count()` (since Python 3.13) respects CPU affinity, the list of CPUs a process may run on, but not the quota either. Since 3.13 you can set the environment variable `PYTHON_CPU_COUNT=2`, and both functions return that number.

A popular formula for web server workers is `2 × cores + 1`. In a container limited to 2 CPUs on a 64-core machine:

```text
expected:   2 × 2  + 1 =   5 workers
actual:     2 × 64 + 1 = 129 workers, sharing 2 CPUs
memory:     129 × ~80 MB ≈ 10 GB          -> OOM kill, or endless throttling
```

(80 MB is an assumed size for a typical Python web process.) The same applies to every library that sizes a pool from the CPU count. **Set worker counts explicitly from configuration.** Uvicorn reads the number of workers from the environment variable `WEB_CONCURRENCY`.

### 7.4 Logs

Write logs to **stdout and stderr**, not to files. Docker captures both streams, `docker logs` shows them, and in production a log collector ships them. A file inside the container fills the writable layer and disappears with it. The container also cannot be read-only.

Docker's default driver, `json-file`, keeps logs without a size limit, and a talkative service can fill the host's disk. Limit it with `--log-opt max-size=10m --log-opt max-file=3`.

### 7.5 Debugging a container that will not start

You run `docker run -d …`, and `docker ps` shows nothing. The container started and exited. Work through these steps in order:

**1. Look at the exit code.** `docker ps -a` shows, for example, `Exited (1) 3 seconds ago`.

| Exit code | Meaning | Typical cause |
|---|---|---|
| 0 | The program finished normally | The start command does not stay in the foreground, or there was nothing to do |
| 1 (or another small number) | The program reported an error | Python exception: missing variable, import error, no database |
| 125 | `docker run` itself failed | Wrong flag, port already in use |
| 126 | Command found but not executable | Missing execute permission |
| 127 | Command not found | Typing error, wrong `PATH`, `.venv` hidden by a mount |
| 137 | 128 + 9: killed by SIGKILL | Memory limit, or `docker stop` after the grace period |
| 139 | 128 + 11: segmentation fault | Bug in a compiled extension |
| 143 | 128 + 15: ended by SIGTERM | Normal stop |

The rule for the large ones: a process killed by signal *n* is reported as 128 + *n*.

**2. Read the logs.** `docker logs api` works for exited containers too. Most of the time the last line is the answer.

**3. If it was 137, ask whether it was memory:**

```bash
docker inspect --format '{{.State.OOMKilled}} {{.State.ExitCode}} {{.State.Error}}' api
```

`true 137` means that the kernel's OOM killer ended it. `false 137` means that something else sent SIGKILL, usually `docker stop`. `.State.Error` contains start failures of Docker itself.

**4. Go inside with a shell instead of the app.** `docker exec` needs a running container, so start a new one from the same image with another command:

```bash
docker run --rm -it --entrypoint sh payments-api:1
# now look around:  ls -l /app ; which uvicorn ; id ; env ; python -c "import app.main"
```

**5. If it runs but cannot be reached,** check in this order: `docker ps` (is the port published?), the listening address (`0.0.0.0`?), then the request from inside: `docker exec api python -c "import urllib.request as u; print(u.urlopen('http://localhost:8000/health/live').status)"`. If that works inside but not from the host, the problem is the port mapping or the listening address.

**6. If the image has no tools,** borrow the namespaces of the container from another image that has them:

```bash
docker run --rm -it --network container:api --pid container:api nicolaka/netshoot
```

`netshoot` is a public image with network tools. `--network container:api` puts it into the network namespace of `api`, so `localhost:8000` is your app and `ss -tlnp` lists its open ports. This works because a container is only a set of namespaces.

### 7.6 The section in one minute

- **Never run as root.** `USER` with a numeric ID in the Dockerfile.
- **Never bake secrets into images.** `docker history` and `docker inspect` reveal them, and deleting in a later layer does not help. Use runtime injection, and secret mounts for builds.
- **Pin base images** by digest for reproducibility, with a bot that updates them. **Scan images** in CI.
- **`--read-only`** plus tmpfs, **`--cap-drop ALL`**, **`--security-opt no-new-privileges`**.
- **Resource limits**, and explicit worker counts, because Python sees the host's cores. Over the memory limit: killed, exit code 137. Over the CPU limit: throttled.
- **Handle signals**: exec form, a SIGTERM handler, `--init` if your process spawns children (§3.6).
- **Log to stdout/stderr**, never to files inside the container.
- Won't start? Exit code, `docker logs`, `docker inspect`, then a shell with `--entrypoint sh`.

---

## 8. Lab

**Goal:** see each mechanism of this chapter with your own eyes. **Time:** about 90 minutes. **Setup:** Docker is running, and you have the `payments-api` directory from §3.1 with `app/main.py`, `pyproject.toml`, `uv.lock`, the `Dockerfile` from §3.4 and the `.dockerignore` from §3.3. Run everything from that directory. Outputs below are expected outputs; IDs, sizes and times will differ.

### 8.1 Build, and compare sizes

Create a naive `Dockerfile.single`:

```dockerfile
FROM python:3.14
WORKDIR /app
COPY . .
RUN pip install uv && uv sync --locked
CMD ["/app/.venv/bin/uvicorn", "app.main:app", "--host", "0.0.0.0"]
```

```bash
docker build -t payments-api:1 .
docker build -t payments-api:single -f Dockerfile.single .     # -f: use another file name
docker images payments-api
docker run -d --name api -p 127.0.0.1:8000:8000 payments-api:1
curl -s localhost:8000/work                                     # {"served_by":"<container id>"}
```

**Conclude:** the naive image is several times larger. `docker history payments-api:single` shows where the bytes are: mostly in the base image. If `curl` fails, wait two seconds, then go through §7.5.

### 8.2 The cache

Change a text in `app/main.py`, then build both again and watch the word `CACHED`:

```bash
docker build -t payments-api:2 . --progress=plain 2>&1 | grep -E 'CACHED|uv sync'
docker build -t payments-api:single -f Dockerfile.single . --progress=plain 2>&1 | grep -E 'CACHED|uv sync'
```

**Conclude:** in the first build the `uv sync` step is `CACHED`. In the second it runs again, because `COPY . .` before it changed.

### 8.3 The writable layer is lost, a volume is not

```bash
docker run -d --name t alpine sleep 999
docker exec t sh -c 'echo hi > /tmp/f'
docker diff t                                   # C /tmp   and   A /tmp/f
docker rm -f t                                  # -f: stop it with SIGKILL and remove it
docker run --rm alpine cat /tmp/f               # cat: can't open '/tmp/f': No such file or directory

docker volume create d
docker run --rm -v d:/data alpine sh -c 'echo hi > /data/f'
docker run --rm -v d:/data alpine cat /data/f   # hi
```

### 8.4 Names on a user-defined network

```bash
docker network create n
docker run -d --name web --network n nginx
docker run --rm --network n alpine wget -qO- http://web | head -4    # HTML of the nginx start page
docker run --rm alpine wget -qO- http://web                          # wget: bad address 'web'
```

**Conclude:** same image, same moment. Only the network differs: the default bridge has no DNS for container names. Port 80 was never published.

### 8.5 Root is the default

```bash
docker run --rm alpine id                       # uid=0(root) gid=0(root) ...
docker run --rm --user 1000:1000 alpine id      # uid=1000 gid=1000
docker run --rm payments-api:1 id               # uid=10001(app) ...
```

### 8.6 Who receives SIGTERM?

```bash
time docker stop api                            # under 1 second: uvicorn handles SIGTERM

docker run -d --name py python:3.14-slim python -c "import time; time.sleep(999)"
time docker stop py                             # about 10 seconds: PID 1 without a handler
docker inspect --format '{{.State.ExitCode}}' py     # 137

docker run -d --init --name py2 python:3.14-slim python -c "import time; time.sleep(999)"
time docker stop py2                            # under 1 second: tini is PID 1, the default action works
docker rm api py py2
```

### 8.7 Compose and a failing dependency

Create the secret and start the file from §6.2:

```bash
mkdir -p secrets && printf 'lab-only-password' > secrets/db_password.txt
docker compose up -d --build
docker compose ps                               # db: healthy, api: healthy after its first check (some seconds)
curl -s localhost:8000/health/ready             # {"status":"ready"}

docker compose stop db
curl -s -w ' %{http_code}\n' localhost:8000/health/ready    # {"status":"dependency unavailable"} 503
curl -s -w ' %{http_code}\n' localhost:8000/health/live     # {"status":"alive"} 200

docker compose start db                         # wait some seconds: ready again, without restarting api
docker compose down                             # the volume pgdata stays; `down -v` would delete it
```

**Conclude:** *live* and *ready* answer different questions. The process was healthy the whole time; only its dependency was missing. Restarting the API would not have helped. You need this distinction for Kubernetes probes.

### 8.8 Four broken containers

Start each, then find the cause with §7.5 before you open the solution.

```bash
docker run -d --name b1 payments-api:1 uvicorn app.mian:app --host 0.0.0.0
docker run -d --name b2 payments-api:1 uvcorn app.main:app
docker run -d --name b3 -p 127.0.0.1:8001:8000 payments-api:1 uvicorn app.main:app
docker run -d --name b4 --memory 100m -p 127.0.0.1:8002:8000 payments-api:1
sleep 3; curl -s -X POST 'localhost:8002/lab/leak?mb=200'
docker ps -a
```

<details markdown="1">
<summary><strong>Solution</strong></summary>

- **b1**: `Exited (1)`. `docker logs b1` ends with `Error loading ASGI app. Could not import module "app.mian".` A typing error in the module name.
- **b2**: `docker run` itself prints `exec: "uvcorn": executable file not found in $PATH`. The status is `Created`, with exit code 127: no process ever started, so the logs are empty.
- **b3**: it runs, but `curl localhost:8001/health/live` fails with a reset or an empty reply. The command replaced `CMD` and lost `--host 0.0.0.0`, so uvicorn listens on `127.0.0.1` inside the container. The log line `Uvicorn running on http://127.0.0.1:8000` shows it.
- **b4**: `Exited (137)`, and `docker inspect --format '{{.State.OOMKilled}}' b4` prints `true`. There is no traceback: SIGKILL leaves no time for one. If the container survives, swap space absorbed the memory; add `--memory-swap 100m`, which forbids swap.

</details>

### 8.9 Scan and clean up

```bash
docker scout cves payments-api:1                # or: trivy image payments-api:1
docker rm -f b1 b2 b3 b4 web
docker network rm n && docker volume rm d
docker system df                                # what still uses space
```

`docker scout` needs a (free) Docker account; Trivy does not. Keep `payments-api:1`: the Kubernetes lab uses it.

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
16. You added `RUN rm -rf /var/cache/big` as a last step, and the image did not get smaller. Why?
17. A container shows `Exited (137)`. What are the two likely causes, and how do you tell them apart?
18. The app answers a request sent from inside the container (`docker exec`), but not from the host, although `-p 8000:8000` is set. What do you check?

<details markdown="1">
<summary><strong>Answers</strong></summary>

**1.** A VM virtualises hardware: a hypervisor simulates a computer, and each guest runs its own kernel. A container virtualises the operating system: it is a process on the host's kernel. Namespaces limit what it can see, cgroups limit what it can use. An overlay filesystem gives it its own files.

**2.** An image is a read-only template made of layers and metadata; a container is a running instance of it. The writable layer is the thin top layer that receives every change by copy-on-write. It is deleted with `docker rm`.

**3.** Each step's cache key includes the previous step, so the first change invalidates everything after it. If the source code comes last, a code change re-runs only the last copy and not the installation of dependencies.

**4.** The build tools stay in the first stage, so the final image is smaller, which makes pulls and deployments faster. And it has a smaller attack surface, with fewer packages to patch.

**5.** Alpine uses musl instead of glibc. The common `manylinux` wheels do not work there. If a package has no `musllinux` wheel, it is compiled from source, which is slow, needs a compiler, and gives a less tested combination.

**6.** `ENTRYPOINT` is the fixed executable, and `CMD` gives default arguments, or the whole command if there is no entrypoint. Exec form starts the program directly as PID 1. Shell form starts `/bin/sh -c`, and that shell does not forward SIGTERM. The app is not told to stop and is killed after the grace period.

**7.** Named volume: data that must survive, such as a database. Bind mount: development, to see host files live. tmpfs: temporary or sensitive files that should stay in memory.

**8.** Docker's embedded DNS server at `127.0.0.11` answers with the container's current address. Both containers must be on the same user-defined network. The default bridge has no name resolution; Compose creates a suitable network automatically.

**9.** No. Containers on the same bridge reach each other directly on their own addresses. `-p` only adds a rule from a host port to the container, for traffic from outside.

**10.** It records in the image metadata which port the application uses. It opens nothing.

**11.** It waits only until the container has started. The database inside may need seconds before it accepts connections, so the API can crash. Use a health check with `condition: service_healthy`, and retries in the application for later interruptions.

**12.** Any five of: non-root user; no secrets in the image; drop all capabilities; read-only root filesystem; `no-new-privileges`; scan images and rebuild; pin base images by digest; minimal base with multi-stage; memory, CPU and PID limits; never mount the Docker socket or use `--privileged`.

**13.** Python buffers its output when stdout is not a terminal. If the container is killed, the buffered lines are lost, and they are usually the ones you need. This variable makes Python write immediately.

**14.** Exec form makes Python PID 1. For PID 1 the kernel ignores signals that have no handler, and Python installs none for SIGTERM. Fix one: install a SIGTERM handler, or use a server that has one. Fix two: run with `--init`, so that tini is PID 1. Tini alone gives a fast stop, but no cleanup.

**15.** It returns the host's CPU count, not the cgroup quota. On a 64-core host with a limit of 2 CPUs, `2 × cores + 1` gives 129 workers, which exhaust memory and get throttled. Set the number in the configuration.

**16.** Layers are never modified. The deletion adds a whiteout in a new layer; the files still exist in the older one. Delete in the same `RUN` that created them, or use a multi-stage build.

**17.** 137 means SIGKILL (128 + 9). Either the memory limit was exceeded, or somebody stopped the container and the grace period ended. `docker inspect --format '{{.State.OOMKilled}}'` prints `true` in the first case.

**18.** The listening address. If the app listens on `127.0.0.1`, it is reachable only inside its own network namespace. Start it with `--host 0.0.0.0`. Then check in `docker ps` that the port is published, and that the container port on the right side is the correct one.

</details>

**Tomorrow: AWS — also scored 1/4, and you have real production experience there that you failed to spend.**
