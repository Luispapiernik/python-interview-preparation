# Day 14 — The Python Toolchain

> The tools you touch every day. **Being current here is a cheap, high-visibility signal** — the Python packaging and linting landscape changed substantially in the last few years, and a candidate still describing `flake8 + black + isort + pip-tools` sounds like they stopped paying attention in 2021.

---

## 1. Packaging and dependency management

### The current landscape

| Tool | What it is |
|---|---|
| **pip** | The installer. Still the substrate. |
| **venv** | Stdlib virtual environments |
| **`pyproject.toml`** | **The standard** (PEP 517/518/621) — replaces `setup.py` for nearly everything |
| **Poetry** | Dependency resolution + lockfile + packaging + publishing |
| **PDM** | Similar; PEP 582 support |
| **pip-tools** | `pip-compile` produces a pinned `requirements.txt` from a loose one |
| **uv** ⭐ | **Rust-based installer + resolver + venv manager + Python installer. 10–100× faster than pip.** Drop-in for most workflows. |
| **Hatch** | Project manager + build backend |
| **conda / mamba** | Non-Python binary deps — scientific stack |

> 🎯 **The current answer, and being able to give it is the signal:**
>
> "**`pyproject.toml` for metadata and dependency declaration** — that's the standard now and `setup.py` is legacy. **A lockfile is non-negotiable** for applications, because 'it worked yesterday' is otherwise a coin flip; for *libraries* you specify ranges instead, because pinning transitively breaks your consumers.
>
> **For new work I'd reach for `uv`.** It's Rust-based and genuinely 10–100× faster than pip, which sounds like a vanity metric until your CI dependency install goes from ninety seconds to two — that's real feedback-loop improvement across every build. It also handles venvs and Python version installs, so it replaces three tools.
>
> **The distinction I'd make clear is application versus library.** An application should have a fully-pinned lockfile including transitive dependencies and hashes, so builds are reproducible and you can't be surprised. A library should declare compatible *ranges* — pinning in a library propagates conflicts to everyone who depends on you."

**Supply chain:** `pip-audit` / `safety` for known CVEs · **hash-pinning** (`--require-hashes`) so a compromised index can't substitute a package · **SBOM** generation · Dependabot/Renovate for automated bumps · ⚠️ **dependency confusion** — a public package with your internal package's name gets installed preferentially; the fix is index priority configuration and namespace reservation.

---

## 2. Quality tooling

| Tool | Role | Status |
|---|---|---|
| **ruff** ⭐ | **Linter + formatter, Rust** — replaces flake8, isort, pyupgrade, pydocstyle, autoflake, and largely black | **The current answer** |
| black | Formatter | Still ubiquitous; `ruff format` is black-compatible |
| **mypy** | Static type checker | The reference implementation |
| **pyright / basedpyright** | Type checker (Node) | Faster; powers Pylance |
| **ty / pyrefly** | New Rust type checkers | Emerging — worth knowing they exist |
| **bandit** | Security linter (SAST) | |
| **pre-commit** | Git hook framework | |

```toml
# pyproject.toml — a reasonable modern baseline
[tool.ruff]
line-length = 100
target-version = "py313"

[tool.ruff.lint]
select = ["E", "F", "I", "N", "UP", "B", "SIM", "RUF", "ASYNC", "S"]
#          │    │    │    │    │     │    │      │      │        └ security
#          │    │    │    │    │     │    │      │      └ async pitfalls
#          │    │    │    │    │     │    │      └ ruff-specific
#          │    │    │    │    │     │    └ simplify
#          │    │    │    │    │     └ bugbear (real bug patterns)
#          │    │    │    │    └ pyupgrade (modernise syntax)
#          │    │    │    └ naming
#          │    │    └ isort (import sorting)
#          │    └ pyflakes
#          └ pycodestyle

[tool.mypy]
strict = true
warn_unreachable = true
```

> **"`ruff` collapsed four or five tools into one that runs in milliseconds. The practical effect isn't just speed — **it's that linting becomes fast enough to run on every save**, so problems surface while you're writing rather than in CI ten minutes later. And the `B` (bugbear) and `ASYNC` rule sets catch genuine bugs, not style: mutable default arguments, `asyncio` calls that block, except clauses that swallow. That's a linter earning its place rather than enforcing preferences."

**On typing:** *"I'd adopt `mypy --strict` on new code and use `# type: ignore[code]` with a specific code rather than blanket ignores. On a legacy codebase I'd enable it per-module and ratchet, because a big-bang strict conversion produces thousands of errors nobody triages. **Typing's real value isn't catching type errors — it's that it makes refactoring safe**, because the checker finds every call site you'd otherwise miss."*

---

## 3. Testing and debugging tools

**Testing** — Week 4 Day 24 covered strategy. The toolset: `pytest` · `pytest-cov` · `pytest-xdist` (parallel) · `pytest-asyncio` · `pytest-randomly` (**shuffles order to catch inter-test dependencies**) · `hypothesis` (property-based) · `testcontainers` (real dependencies in Docker) · `freezegun` · `respx`/`responses` · `mutmut` (mutation testing).

**Debugging:**

| Tool | Use |
|---|---|
| `breakpoint()` | Built-in since 3.7; honours `PYTHONBREAKPOINT` |
| **`pdb` / `ipdb`** | `l` list, `n` next, `s` step, `c` continue, `w` where, `p`/`pp` print, `u`/`d` up/down frames |
| **`py-spy`** ⭐ | **Sampling profiler that attaches to a *running* process without restarting it.** `py-spy dump --pid N` gives every thread's stack right now. **The single best tool for a hung production Python service.** |
| `cProfile` + `snakeviz` | Deterministic profiling + flame visualisation |
| `line_profiler` | Per-line timings |
| `memray` / `tracemalloc` | Memory profiling and allocation deltas |
| `objgraph` | Reference graph visualisation for leaks |
| **`icecream`** | `ic(x)` — better than print debugging |

> **"`py-spy` is the one I'd single out. It attaches to a running process — no restart, no code change, no import — so when a production service is hung or burning CPU you get a real profile from the actual bad state. Most Python profilers require you to start the process under them, which is useless in an incident. **`py-spy dump --pid` on a stuck worker tells you exactly which line every thread is sitting on**, and it usually ends the investigation immediately."

---

## 4. Runtime and environment

**Python version management:** `pyenv` · `uv python install` · Docker images · asdf/mise.

**Configuration:** environment variables (12-factor) · `pydantic-settings` for typed, validated config · **never commit secrets** · `.env` for local only · Secrets Manager / Parameter Store / Vault in production.

**Task runners:** `make` (universal, slightly arcane), `just` (nicer syntax), `nox`/`tox` (matrix testing across Python versions), `invoke`.

**Performance escape hatches, in order of effort:** NumPy vectorisation → `functools.cache` → Cython / `mypyc` → **Numba** (`@njit`) → Rust via **PyO3/maturin** → C extension. *"The order matters — most 'Python is slow' problems are algorithmic or an unvectorised loop, and reaching for Rust before profiling is a mistake I'd push back on."*

---

## 5. The landscape summary — worth being able to recite

```
Packaging        pyproject.toml + uv (or Poetry) + lockfile
Lint/format      ruff  (replaces flake8/isort/black/pyupgrade)
Types            mypy --strict  (or pyright)
Test             pytest + xdist + cov + hypothesis + testcontainers
Security         bandit (SAST) · pip-audit (deps) · trivy (images) · gitleaks (secrets)
Profile          py-spy (live) · cProfile · memray
Runtime          uvicorn/gunicorn · Docker · Kubernetes/ECS/Lambda
Observability    OpenTelemetry → Prometheus/Grafana/Jaeger/Datadog
CI/CD            GitHub Actions + OIDC · Argo CD for GitOps
IaC              Terraform / CDK
```

---

## 6. 🎯 Interview answers

**Q: "Walk me through your Python toolchain."** → §5, then justify two or three choices. **Naming `uv` and `ruff` marks you as current.**

**Q: "How do you manage dependencies?"** → §1. `pyproject.toml`, lockfile for apps and ranges for libraries, `pip-audit` in CI, hash-pinning.

**Q: "A production Python service is hung. What do you do?"**
> "**`py-spy dump --pid`** first, because it attaches to the running process without restarting it — restarting destroys the evidence. That gives me every thread's current stack, and it usually answers the question outright: blocked on a lock, waiting on a socket, or spinning in a loop. If it's CPU rather than a hang, `py-spy top` gives a live profile. Alongside that, `strace -p` to see what syscalls it's making, and the application's traces and logs filtered by the affected requests. **The key discipline is gathering evidence before restarting**, because a restart fixes the symptom and destroys the ability to diagnose it."

**Q: "How do you keep a codebase maintainable?"** → ruff + mypy in CI so style is never a review comment · pre-commit hooks · coverage floor as a ratchet · `import-linter` for architecture (Week 5) · small PRs · Dependabot.

---

## 7. Self-check

1. What replaced `setup.py`, and what standard defines it?
2. Lockfile for an application vs a library — what's the difference and why?
3. What is `uv` and what does it replace?
4. What does `ruff` replace? Why do the `B` and `ASYNC` rule sets matter more than style rules?
5. How do you adopt `mypy` on a legacy codebase without drowning?
6. What's typing's real value?
7. What is `pytest-randomly` for?
8. What makes `py-spy` different from `cProfile`, and why does that matter in an incident?
9. What is dependency confusion and how do you defend against it?
10. Name a security tool for each of: code, dependencies, images, secrets.
11. Order the performance escape hatches, and what should precede all of them?

---

# ➡️ Now take `exams/EXAM_tooling.md` (both parts).
