# Day 14 — The Python Toolchain

> The tools you touch every day. **Being current here is a cheap, high-visibility signal** — the Python packaging and linting landscape changed substantially in the last few years, and a candidate still describing `flake8 + black + isort + pip-tools` sounds like they stopped paying attention in 2021.

---

## 1. Packaging and dependency management

### 1.1 The problem: "it worked yesterday"

A payment service has a file `requirements.txt` with one line: `fastapi`. On Monday the build is green. On Tuesday nobody changes the code, and the build is red. Overnight a library released a new version, and `pip` installed it, because the line says "any version".

It could be worse. The changed library may not be FastAPI but `pydantic-core`, which FastAPI needs through Pydantic, and which you never wrote down. A dependency of a dependency is a **transitive dependency**. A normal service names 15 packages and installs 80.

Four separate questions are hidden in "installing packages":

1. **Isolation:** where do the packages go, so that two projects don't disturb each other?
2. **Declaration:** what does the project need?
3. **Resolution:** which exact versions fit together?
4. **Locking:** how does every machine get the same answer?

### 1.2 Isolation: what a virtual environment is

Python looks for imported modules in the directories listed in `sys.path`. One of them is `site-packages`, where installed packages live. A **virtual environment** is a directory with its own `site-packages` and a small link to a Python interpreter. If you start `.venv/bin/python`, it uses that `site-packages`. Nothing more happens. "Activating" only puts `.venv/bin` first in the shell's `PATH`.

`python -m venv .venv` creates one with the standard library. `uv` creates it automatically.

### 1.3 The current landscape

| Tool | What it is |
|---|---|
| **pip** | The standard installer. Installs packages into an environment. By itself it has no project concept |
| **venv** | Virtual environments in the standard library |
| **`pyproject.toml`** | **The standard file** for project metadata, dependencies and tool settings (PEP 517, 518, 621). Replaces `setup.py` for nearly everything. A **PEP** is a Python Enhancement Proposal, the documents that define such standards |
| **pip-tools** | `pip-compile` turns a loose list into a completely pinned `requirements.txt` |
| **Poetry** | Dependencies, lock file, building, publishing in one tool. Very common in existing projects |
| **PDM**, **Hatch** | Similar project managers. Hatch also provides `hatchling`, a popular build backend |
| **uv** ⭐ | **Rust-based installer, resolver, lock file, environments, Python versions, tool runner.** The default choice for new projects |
| **conda / mamba** | Also installs non-Python libraries (compilers, CUDA). For data science |

"10–100× faster than pip" is Astral's own benchmark: the low end is a first install, the high end is a reinstall from a filled cache. The reasons are parallel downloads, a global cache whose files are linked into the environment instead of copied, and reading only the metadata of a package during resolution.

💡 Two facts for the discussion after "why uv?". Its makers, Astral, also make `ruff` and `ty`, and OpenAI announced in March 2026 that it is buying the company. The tools are open source under permissive licences, and `pyproject.toml` is a standard, so you can leave: `uv export` writes a normal `requirements.txt`.

### 1.4 A complete `pyproject.toml`, read line by line

The example is `payfees`, a small package that calculates card fees and has a command-line program. Create it:

```bash
uv init --lib payfees        # directory, pyproject.toml, src/payfees/, git repository
cd payfees
uv add httpx                 # add a dependency, resolve, lock, install
uv add --dev pytest ruff mypy pre-commit
```

After some editing the file looks like this:

```toml
[project]
name = "payfees"
version = "0.1.0"
description = "Fee calculation for card payments"
readme = "README.md"
license = "MIT"
requires-python = ">=3.13"
dependencies = [
    "httpx>=0.28,<1",
]

[project.scripts]
payfees = "payfees.cli:main"

[dependency-groups]
dev = [
    "mypy>=2.0",
    "pre-commit>=4",
    "pytest>=9",
    "ruff>=0.16",
]

[build-system]
requires = ["uv_build>=0.13.9,<0.14"]
build-backend = "uv_build"

[tool.ruff]
line-length = 100

[tool.ruff.lint]
select = ["E", "F", "I", "N", "UP", "B", "SIM", "RUF", "ASYNC", "S"]

[tool.ruff.lint.per-file-ignores]
"tests/**" = ["S101"]

[tool.mypy]
strict = true
warn_unreachable = true

[tool.pytest.ini_options]
testpaths = ["tests"]
addopts = "-ra --strict-markers"
```

TOML is a configuration format: `[section]` headers and `key = value` lines.

**`[project]`** is standardised, so every tool understands it.

- `name` and `version` identify the package. `uv version --bump minor` changes 0.1.0 to 0.2.0.
- `requires-python = ">=3.13"`: installers refuse older versions, and `uv` only chooses dependencies that support this range. `ruff` and `mypy` also read it. Don't add an upper limit without a known reason.
- `dependencies` holds what the code needs **at run time**. The text after the name is a *version specifier*:

| Specifier | Meaning | Use |
|---|---|---|
| `>=0.28` | This version or newer | The minimum that has the features you use |
| `>=0.28,<1` | A range | When the next major version is expected to break you |
| `~=2.10.1` | `>=2.10.1` and `<2.11` | Only patch releases |
| `==2.10.1` | Exactly this | In lock files, not here |

Many projects follow **semantic versioning**, MAJOR.MINOR.PATCH: a new major version may break callers, a minor adds features, a patch fixes bugs. It is a promise by humans, not a guarantee.

- `[project.scripts]` creates a command. On installation, a small program `payfees` is written into `.venv/bin`; it imports `payfees.cli` and calls `main()`.

**`[dependency-groups]`** (PEP 735) holds what only developers and CI need. It is not published with the package. `uv sync` installs the group `dev` by default, and `uv sync --no-dev` leaves it out, for the production image. Don't confuse it with `[project.optional-dependencies]`, called **extras**: those are published, and users ask for them, as in `pip install "httpx[http2]"`.

**`[build-system]`** answers: who turns this source directory into an installable file? The installer first installs the packages in `requires`, then calls the `build-backend`. This separation (PEP 517) is why `pip` can install a project that uses a tool it has never heard of. `setup.py` was the old way: a Python *program* had to run before anyone could know the dependencies.

**`[tool.*]`** belongs to the individual tools. The `ruff` and `mypy` lines are explained in §2. For pytest, `-ra` prints a summary of all tests that didn't pass, and `--strict-markers` turns a misspelled marker into an error.

**Why `src/payfees/` and not `payfees/`?** With the package at the top level, the tests may import the directory next to them, even if the packaging is broken. With the `src` layout, the import only works if the package is really installed.

### 1.5 What `uv build` produces

```bash
uv build
```

```text
Successfully built dist/payfees-0.1.0.tar.gz
Successfully built dist/payfees-0.1.0-py3-none-any.whl
```

- The `.tar.gz` is the **sdist**, the source distribution. To install it, a build must run on the target machine.
- The `.whl` is the **wheel**, a ZIP file that only has to be unpacked. Inside are the modules, `METADATA` (name, version, dependencies), `entry_points.txt` (the command) and `RECORD` (a hash per file).

The file name tells where it runs: `py3-none-any` means Python 3, no binary interface, any platform. A package with compiled code has names like `cp314-cp314-manylinux_2_28_x86_64`. If no wheel fits your platform, the installer takes the sdist and needs a compiler. That is the usual reason why an install suddenly takes ten minutes or fails in an Alpine container.

### 1.6 The lock file

`pyproject.toml` says what is *acceptable*. **Resolution** finds one set of versions that satisfies all requirements of all packages at the same time. The result is written into `uv.lock`. One entry, shortened:

```toml
[[package]]
name = "httpx"
version = "0.28.1"
source = { registry = "https://pypi.org/simple" }
dependencies = [
    { name = "anyio" },
    { name = "certifi" },
]
wheels = [
    { url = "https://files.pythonhosted.org/…/httpx-0.28.1-py3-none-any.whl", hash = "sha256:…" },
]
```

There is one entry for each package, including transitive ones, with exact version and **hash**. If a downloaded file has another hash, the installation stops. You commit this file and never edit it.

`uv.lock` and `poetry.lock` are formats of their own tool. Since 2025 there is also a standard lock file, `pylock.toml` (PEP 751), meant to be readable by every installer. `uv export --format pylock.toml` writes one; `uv` still works with `uv.lock` internally.

| Command | What it does |
|---|---|
| `uv add httpx` / `uv remove httpx` | Change `pyproject.toml`, the lock file and the environment together |
| `uv lock` | Update the lock file after a manual edit; keeps existing versions where possible |
| `uv lock --upgrade` / `--upgrade-package httpx` | Look for newer versions of all / of one |
| `uv sync` | Make `.venv` equal to the lock file; also *removes* what isn't in it |
| `uv sync --locked` | The same, but **fail** if the lock file doesn't match `pyproject.toml`. For CI |
| `uv run pytest` | Sync, then run a command in the environment. No activation needed |
| `uv tree` | Show who needs whom |
| `uvx ruff check` | Run a tool in a temporary environment, without adding it to the project |

**Application or library?** An application is deployed; you control the environment. Commit the lock file, and test, staging and production get identical packages. A library is installed into somebody else's environment. If it requires `httpx==0.28.1` and another library requires `httpx==0.28.2`, no solution exists and the user can install neither. So a library publishes **ranges**. It may still have a lock file for its own CI, but that file is not part of the published package.

⚠️ A lock file also freezes the security problems. Without a regular update it is a museum. Let **Dependabot** or **Renovate** (bots that open a pull request for each new version) do the work, and let the tests decide.

### 1.7 Supply chain

When you install a package, its code runs with your rights: on your laptop, in CI, in production. An attacker who gets into *one* of 80 packages is inside. The attacks and their defences:

**Known vulnerabilities.** Someone finds a bug in a library, and it gets a public number (a **CVE**, or a GitHub or PyPA advisory). A scanner compares your versions with the database. `pip-audit` does this for an environment, `uv audit` for the lock file. Run it in CI and also once a day, because new advisories appear without a commit from you.

**A hacked release.** An attacker gets a maintainer's account or upload token and publishes a malicious version. In March 2026 this happened to the popular `litellm`; the releases were removed within hours. Two defences: the lock file, because you don't get the new version automatically, and a **cooldown**, which ignores versions that are only some days old:

```toml
[tool.uv]
exclude-newer = "7 days"
```

An urgent security fix needs an exception (`exclude-newer-package`).

**A replaced file.** Hashes detect it. `uv.lock` always has them. With pip, `pip install --require-hashes -r requirements.txt` refuses every file without a matching hash.

**⚠️ Dependency confusion.** Your company has an internal package `acme-ledger` on a private index (a package server). The build uses `pip install --extra-index-url https://pypi.acme.example/simple acme-ledger`. For pip, all indexes are equal, and **the highest version wins**. An attacker learns the name, perhaps from a stack trace, and uploads `acme-ledger` 99.0 to the public PyPI. The next build installs it. The defence is to say where each internal package comes from:

```toml
[[tool.uv.index]]
name = "acme"
url = "https://pypi.acme.example/simple"
explicit = true                       # use this index only for packages that name it

[tool.uv.sources]
acme-ledger = { index = "acme" }
```

`uv` is also safer by default: it stops at the first index that has the package and doesn't compare versions between indexes. With pip, use a single private index that mirrors PyPI. Additionally, reserve your internal names on PyPI.

**Slopsquatting and typosquatting.** Packages with names that people mistype, or that AI assistants invent. Check a new package before you add it: age, maintainers, repository, downloads.

**SBOM** (software bill of materials): a machine-readable list of everything in a build, in the formats CycloneDX or SPDX. When the next big vulnerability appears, it answers "which of our services contain this library?" in a minute. Many regulated customers ask for it.

### 1.8 The section in one minute

> 🎯 **The current answer, and being able to give it is the signal:**
>
> "**`pyproject.toml` for metadata and dependency declaration** — that's the standard now and `setup.py` is legacy. **A lockfile is non-negotiable** for applications, because 'it worked yesterday' is otherwise a coin flip; for *libraries* you specify ranges instead, because exact pins break your consumers.
>
> **For new work I'd reach for `uv`.** It's Rust-based and much faster than pip, which sounds like a vanity metric until your CI dependency install goes from a minute to a few seconds — that's real feedback-loop improvement across every build. It also handles environments, Python versions and tools, so it replaces several programs.
>
> **The distinction I'd make clear is application versus library.** An application should have a fully-pinned lockfile including transitive dependencies and hashes, so builds are reproducible and you can't be surprised. A library should declare compatible *ranges* — pinning in a library propagates conflicts to everyone who depends on you."

---

## 2. Quality tooling

### 2.1 Three questions, three kinds of tool

A reviewer writes: "please sort the imports", "missing space", "this default argument is shared between calls", "this can be `None`". The first two waste a human. The last two are bugs that a human misses on a tired afternoon. Machines find all four:

- A **formatter** decides the layout. It changes the text, never the meaning. The discussion about style ends.
- A **linter** reads the code without running it and reports suspicious patterns.
- A **type checker** follows types through the whole program and reports contradictions.

| Tool | Role | Status |
|---|---|---|
| **ruff** ⭐ | **Linter + formatter, Rust** — replaces flake8, isort, pyupgrade, pydocstyle, autoflake, and black | **The current answer** |
| black | Formatter | Still common; `ruff format` produces nearly the same output |
| **mypy** | Static type checker | The oldest and most widely used; 2.0 came in May 2026 |
| **pyright / basedpyright** | Type checker (runs on Node.js) | Fast; the engine of Pylance in VS Code |
| **ty / pyrefly** | Type checkers in Rust, from Astral / Meta | Both reached 1.0 in 2026 and are many times faster. Serious candidates for new projects |
| **bandit** | Security linter. This class of tool is called **SAST**, static application security testing | Ruff's `S` rules cover most of it |
| **pre-commit** | Runs all these as a Git hook | §2.5 |

### 2.2 Ruff: what the rule letters mean

Each rule has a code such as `B006`: letters for the family, digits for the rule. `select` in the `pyproject.toml` of §1.4 switches families on:

| Family | Origin | An example of what it finds |
|---|---|---|
| `E` | pycodestyle | Style errors, such as lines that are too long |
| `F` | Pyflakes | `F821` undefined name, `F401` unused import |
| `I` | isort | Imports that are not sorted |
| `N` | pep8-naming | A class in lower case |
| `UP` | pyupgrade | `Optional[int]` where `int \| None` is modern |
| `B` | **bugbear** | `B006` mutable default argument, `B904` `raise` in `except` without `from` |
| `SIM` | simplify | Conditions that can be shorter |
| `RUF` | Ruff itself | `RUF006` the task from `asyncio.create_task` is not stored |
| `ASYNC` | flake8-async | `ASYNC251` `time.sleep` in an async function |
| `S` | bandit | `S608` SQL built from strings, `S110` `try`/`except`/`pass` |

Why are `B`, `ASYNC` and `S` worth more than the style families? Read this file:

```python
import asyncio
import time


def add_fee(fee: int, fees: list[int] = []) -> list[int]:   # B006
    fees.append(fee)
    return fees


async def notify(merchant: str) -> None:
    time.sleep(1)                                           # ASYNC251
    print("notified", merchant)


print(add_fee(10))
print(add_fee(20))
asyncio.run(notify("m1"))
```

```text
[10]
[10, 20]
notified m1
```

It runs, and it looks correct in a short test. But the default list is created once, when the function is defined, so the second call sees the first fee. And `time.sleep` blocks the event loop: while one merchant is notified, no other request is served. Those are production incidents, not opinions.

The commands:

- `ruff check .` reports. `ruff check --fix .` also repairs what is safe to repair.
- `ruff format .` formats. `ruff format --check .` changes nothing and fails if something is not formatted. That is the form for CI.
- `delay = random.random()  # noqa: S311` silences one rule on one line. (`S311` warns that `random` is not safe for secrets; for a waiting time that doesn't matter.) Always write the code, otherwise later problems on that line are hidden too.
- In tests, `assert` is normal, therefore `per-file-ignores` removes `S101` there.

⚠️ Since version 0.16 (July 2026) ruff's *default* set grew from 59 to 413 rules, with parts of `B`, `UP`, `SIM` and `ASYNC`. An explicit `select` replaces the default. So a configuration without `select` behaves differently after an upgrade; the lock file decides when that happens.

> "`ruff` collapsed four or five tools into one that runs in milliseconds. The practical effect isn't just speed — **it's that linting becomes fast enough to run on every save**, so problems surface while you're writing rather than in CI ten minutes later. And the bugbear, async and security rule sets catch genuine bugs, not style: mutable default arguments, blocking calls in a coroutine, exceptions that are swallowed. That's a linter earning its place rather than enforcing preferences."

### 2.3 Type checking

Python ignores annotations at run time. A type checker reads them before the program runs:

```python
RATES = {"CHF": 150, "EUR": 180}


def find_rate(currency: str) -> int | None:
    return RATES.get(currency)


def fee_minor(amount_minor: int, rate_bp: int) -> int:
    return (amount_minor * rate_bp + 5_000) // 10_000


print(fee_minor(1_100, find_rate("CHF")))
```

This prints `17`. With `"USD"` it would crash with a `TypeError`. Expected output of `uv run mypy src/`, without running anything:

```text
error: Argument 2 to "fee_minor" has incompatible type "int | None"; expected "int"  [arg-type]
```

The checker forces the question "what if the currency is unknown?" at the place where someone can answer it.

**What `strict = true` means.** Normally mypy skips functions without annotations: no annotations, no errors, false calm. Strict mode is a collection of options. The important ones: every function must have annotations (`disallow_untyped_defs`), generic types need their parameters (`list[int]`, not `list`), and returning an `Any` value from a typed function is an error. `Any` is the type that is compatible with everything; it switches checking off and spreads silently. `warn_unreachable` reports code that can never run according to the types.

**When a library is wrong or untyped,** write `# type: ignore[arg-type]` with the code from the message. Strict mode reports ignores that are no longer needed.

### 2.4 Typing an old codebase without drowning

Switch on strict mode in an old project and you get 4,000 errors. Nobody will fix them, so someone switches it off again. The alternative is a **ratchet**, a mechanism that turns only in one direction:

```toml
[tool.mypy]
strict = true

[[tool.mypy.overrides]]
module = ["payfees.legacy.*", "payfees.reports.*"]
ignore_errors = true
```

1. Strict for everything, with an exception list of the old modules. New code is strict from the first day.
2. Remove one module from the list at a time. Begin with those that everybody imports, since their types help all callers, and with those that handle money.
3. The rule in review: the list may only get shorter.

> *"I'd adopt `mypy --strict` on new code and use `# type: ignore[code]` with a specific code rather than blanket ignores. On a legacy codebase I'd enable it per-module and ratchet, because a big-bang strict conversion produces thousands of errors nobody triages. **Typing's real value isn't catching type errors — it's that it makes refactoring safe**, because the checker finds every call site you'd otherwise miss."*

That last sentence in practice: you change `fee_minor` to return a `Money` object. The checker lists all 37 callers in some seconds. Without types, you search for the name and hope.

### 2.5 pre-commit: the same checks before every commit

A Git hook is a script that runs before a commit is created (`tooling/12_git_github_actions.md` §2.8), but hooks are not shared through the repository. **pre-commit** solves this: the configuration is a versioned file, and each developer installs the hook once.

```yaml
# .pre-commit-config.yaml
repos:
  - repo: local
    hooks:
      - id: ruff-check
        name: ruff check
        entry: uv run ruff check --fix
        language: system
        types: [python]
      - id: ruff-format
        name: ruff format
        entry: uv run ruff format
        language: system
        types: [python]
      - id: mypy
        name: mypy
        entry: uv run mypy src/
        language: system
        types: [python]
        pass_filenames: false
```

- `repo: local` means that the commands come from your project. `language: system` means "run it as it is". So the versions are those of `uv.lock`, the same in the hook, the editor and CI. The common alternative names an external repository with its own version (`repo: https://github.com/astral-sh/ruff-pre-commit` with `rev: v0.16.4`), which can differ from the one in your lock file.
- `types: [python]` starts the hook only if Python files are staged. pre-commit adds the names of the staged files to the command. `pass_filenames: false` prevents that for mypy, which must see the whole program.

```bash
uv run pre-commit install             # write .git/hooks/pre-commit, once per clone
uv run pre-commit run --all-files     # run everything now
```

Expected output for a commit with an unsorted import:

```text
ruff check...............................................................Failed
- hook id: ruff-check
- files were modified by this hook
ruff format..............................................................Passed
mypy.....................................................................Passed
```

"Files were modified" means that ruff repaired the file. The commit is stopped so that you can look. Run `git add` and commit again.

Keep hooks under a few seconds, otherwise people use `--no-verify`. The complete test suite belongs in CI. And because hooks can be skipped, **CI runs the same checks again**. The hook is a convenience; CI is the rule.

### 2.6 The section in one minute

Formatter: layout, no more discussion. Linter: suspicious patterns; `B`, `ASYNC` and `S` find real bugs. Type checker: contradictions between functions, and safe refactoring. `ruff` does the first two; `mypy` or `pyright` the third, with `ty` and `pyrefly` as fast newcomers that reached 1.0 in 2026. Old code: strict by default, a list of exceptions that only shrinks. pre-commit gives fast feedback, CI enforces.

---

## 3. Testing and debugging tools

### 3.1 The testing toolset

`week4_architecture/03_testing.md` covers the strategy and pytest itself. This table says which problem each additional tool solves, so that you can name it for the right reason.

| Tool | The problem it solves |
|---|---|
| `pytest` | The test runner: finds tests, injects fixtures, explains failed asserts |
| `pytest-cov` | Which lines did the tests execute? |
| `pytest-xdist` | A slow suite: `pytest -n auto` runs one process per CPU core. Each process needs its own database |
| `pytest-asyncio` | Tests that are `async def` |
| `pytest-randomly` | **Shuffles the order to catch inter-test dependencies.** Test B passes only because test A created a user; run B alone and it fails. The output prints the seed, and `pytest --randomly-seed=1234` repeats that order |
| `hypothesis` | **Property-based testing**: you state a rule ("the parts of a split payment always add up to the total"), it searches for inputs that break it and reduces them to a minimal example |
| `testcontainers` | Starts a real PostgreSQL or Redis in Docker for the tests, instead of an imitation |
| `freezegun`, `time-machine` | Fix the current time: "what happens on 29 February?" |
| `respx` (for httpx), `responses` (for requests) | Answer HTTP calls in tests without a network |
| `mutmut` | **Mutation testing**: changes your code (`<` to `<=`) and checks that a test fails. If none does, the line is executed but not really tested |

### 3.2 `breakpoint()` and pdb: stop and look

A nightly job fails with `KeyError`. You could add `print` calls and start again, several times. A **debugger** stops the program at the problem and lets you ask questions.

```python
# settle.py
def net(gross: int, fee_bp: int) -> int:
    fee = gross * fee_bp // 10_000
    return gross - fee


def settle(payments: list[dict[str, int]]) -> int:
    total = 0
    for p in payments:
        total += net(p["gross"], p["fee_bp"])
    return total


if __name__ == "__main__":
    print(settle([{"gross": 10_000, "fee_bp": 150}, {"gross": 5_000, "fee": 150}]))
```

`pdb` is Python's debugger, in the standard library. `python -m pdb -c continue settle.py` runs the program and opens the debugger at the exception. This is called **post-mortem** debugging. Real session, shortened:

```text
KeyError: 'fee_bp'
Uncaught exception. Entering post mortem debugging
-> total += net(p["gross"], p["fee_bp"])
(Pdb) p p
{'gross': 5000, 'fee': 150}
(Pdb) p total
9850
(Pdb) u
-> print(settle([{"gross": 10_000, "fee_bp": 150}, {"gross": 5_000, "fee": 150}]))
(Pdb) q
```

`p p` prints the variable `p`: the second payment has a key `fee` instead of `fee_bp`. `p total` shows that the first payment was fine. `u` goes up to the caller, where the bad data comes from.

| Command | Meaning |
|---|---|
| `l`, `ll` | Show the code around the line / the whole function |
| `n` | **Next** line, without entering called functions |
| `s` | **Step** into the called function |
| `c` | **Continue** until the next breakpoint |
| `r` | Run until the function **returns** |
| `b 9`, `b 9, total > 5000` | Breakpoint at line 9 / only if the condition is true |
| `w`, `u`, `d` | **Where** am I (the call stack); go up / down one level |
| `p x`, `pp x` | Print / print nicely |

To stop at a place of your choice, write `breakpoint()` in the code. In tests, `pytest --pdb` opens the debugger at each failure. The environment variable `PYTHONBREAKPOINT` changes what `breakpoint()` does: `0` disables it, `ipdb.set_trace` starts `ipdb`, a more comfortable debugger. Ruff's rule family `T10` finds forgotten breakpoints before they reach production.

`icecream` is an improved `print`: `ic(total)` prints `ic| total: 9850`, the expression with its value.

### 3.3 A running process that hangs

A debugger that you start in advance is useless when a production worker hangs *now*. A restart would make the service work again and destroy the evidence. You need a tool that looks into a running process from outside.

**`py-spy`** does this. It is a separate program that reads the memory of the Python process and reconstructs what each thread is executing. The process needs no change and no restart, and it is paused for milliseconds at most.

This program, `hang.py`, hangs forever, because two threads take two locks in opposite order:

```python
import faulthandler
import os
import signal
import threading
import time

faulthandler.register(signal.SIGUSR1, all_threads=True)

ledger_lock = threading.Lock()
wallet_lock = threading.Lock()


def debit() -> None:
    with wallet_lock:
        time.sleep(0.1)
        with ledger_lock:
            print("debited")


def refund() -> None:
    with ledger_lock:
        time.sleep(0.1)
        with wallet_lock:
            print("refunded")


print("pid", os.getpid(), flush=True)
threads = [threading.Thread(target=debit), threading.Thread(target=refund)]
for t in threads:
    t.start()
for t in threads:
    t.join()
```

Start it, and in a second terminal run `uvx py-spy dump --pid <pid>` (`uvx` runs a tool without installing it permanently; on macOS and in many Linux systems you need `sudo`). It prints one stack per thread. You read the first line of each: `refund` stands at `with wallet_lock`, and `debit` stands at `with ledger_lock`. Each holds what the other wants. That is a **deadlock**, found in one command.

The standard library has a simpler variant, which is already built into the example: `faulthandler.register` prints all stacks when the process receives a signal. `kill -USR1 <pid>` sends it. Real output, shortened:

```text
Thread 0x0000f00b5b6ef120 (most recent call first):
  File "hang.py", line 23 in refund
  …
Thread 0x0000f00b5beff120 (most recent call first):
  File "hang.py", line 16 in debit
  …
Current thread 0x0000f00b5c8a8420 (most recent call first):
  …
  File "hang.py", line 32 in <module>
```

Line 23 is `with wallet_lock`, line 16 is `with ledger_lock`: the same finding. The difference: `faulthandler` must be prepared in the code, `py-spy` works on any process.

**How to interpret a dump.** Take two or three, some seconds apart:

| What you see | Meaning | Next step |
|---|---|---|
| The same line in `acquire` or `with lock` | Deadlock, or a very long lock holder | Which thread holds the lock? |
| The same line in `recv`, `read`, a database driver | Waiting for something outside | A missing timeout; look at the other side |
| Different lines, high CPU | Computing | `py-spy top --pid <pid>` shows the hot functions live |

**In containers** you need the Linux permission `SYS_PTRACE`, which allows a process to inspect another one. In Kubernetes, use an ephemeral debug container that has it (`kubectl debug`). Prepare this before the incident.

**Newer Python versions have similar tools built in.** Since 3.14, `python -m pdb -p <pid>` attaches the debugger to a running process, and `python -m asyncio ps <pid>` lists waiting tasks. Since 3.15, `python -m profiling.sampling dump <pid>` prints the stacks. The attaching Python must have the same minor version as the process. This matters on 3.15: the release notes of `py-spy` list support up to 3.14 (version 0.4.2, April 2026), so for a newer process use the built-in tools.

`strace -p <pid>` goes one level deeper: it shows the **system calls**, the requests of the process to the Linux kernel. If the last line is `recvfrom(7,` without a result, the process waits for data on file descriptor 7, and `ls -l /proc/<pid>/fd/7` shows that it is a socket.

### 3.4 Profiling: where does the time or memory go?

`week2_python/08_profiling_performance.md` has the method and complete examples. The map:

| Tool | Use |
|---|---|
| **`py-spy record -o flame.svg --pid N`** ⭐ | **Sampling profiler** for a running process: looks at the stack 100 times per second and counts. Little overhead, so allowed in production |
| `cProfile` + `snakeviz` | **Deterministic (tracing) profiler**: records every call. Exact call counts, noticeable overhead, and you must start the program under it. `snakeviz` draws the result in the browser |
| `line_profiler` | Time per line, for the one function you already suspect |
| `tracemalloc` | Standard library: which line allocated the memory? Compare two snapshots |
| `memray` | Memory profiler, also sees memory allocated by C extensions such as NumPy |
| `objgraph` | Draws which object still holds a reference to another one: "why is this not freed?" |

`tracemalloc` in action, with a typical leak, a list that only grows:

```python
import tracemalloc

seen: list[bytes] = []


def handle(request_id: int) -> None:
    seen.append(b"x" * 10_000)             # the leak: nobody ever removes entries


tracemalloc.start()
before = tracemalloc.take_snapshot()
for i in range(1_000):
    handle(i)
after = tracemalloc.take_snapshot()
print(after.compare_to(before, "lineno")[0])
```

```text
mem.py:7: size=9806 KiB (+9806 KiB), count=1001 (+1001), average=10032 B
```

One line of code has 1,001 more memory blocks than before. That is your leak, with file and line.

### 3.5 The section in one minute

> "`py-spy` is the one I'd single out. It attaches to a running process — no restart, no code change, no import — so when a production service is hung or burning CPU you get a real profile from the actual bad state. `cProfile` requires you to start the process under it, which doesn't help in an incident. **`py-spy dump --pid` on a stuck worker tells you exactly which line every thread is sitting on**, and it often ends the investigation immediately. Python 3.15 has a similar sampling profiler in the standard library."

---

## 4. Runtime and environment

### 4.1 Which Python?

Your laptop has 3.15, the server 3.13, a colleague 3.12, and a syntax error appears only in production. The version must be part of the project.

- **`uv python install 3.14`** downloads a finished build in seconds. `uv python pin 3.14` writes the file `.python-version`, which `uv` follows in this directory.
- **`pyenv`** does the same for any tool, but compiles Python from source, so it needs minutes and system libraries.
- **`mise`** and **`asdf`** manage versions of many languages in one file.
- **In production, the container image decides**: `FROM python:3.14-slim`. CI should use the same version.

### 4.2 Configuration

The same image runs in staging and production, so everything that differs must come from outside. The **12-factor** rules (a well-known list of principles for services) say: read it from environment variables.

The naive version is `timeout = os.environ.get("TIMEOUT", 5)`. It has two bugs. Environment variables are always strings, so a configured value is `"5"` and not `5`. And a misspelled name is not noticed, because the default silently applies. **`pydantic-settings`** gives types, validation and an early failure:

```python
from pydantic import Field, PostgresDsn, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="PAY_", env_file=".env")

    database_url: PostgresDsn
    acquirer_api_key: SecretStr
    acquirer_timeout_s: float = Field(default=5.0, gt=0, le=30)


settings = Settings()
```

- `env_prefix`: the field `database_url` is read from `PAY_DATABASE_URL`. `env_file` also reads a local file; real environment variables win.
- Fields without a default are required. If one is missing or `PAY_ACQUIRER_TIMEOUT_S=abc`, the program stops at the start with a list of all problems. It is better to fail during the deployment than at the first payment.
- `SecretStr` prints as `**********`, so the key doesn't land in a log by accident. `.get_secret_value()` returns the real value.

**Secrets.** `.env` is for local development only, and it is listed in `.gitignore`. Commit a `.env.example` with the names and without values. In production, secrets live in a store such as AWS Secrets Manager, SSM Parameter Store or Vault. These give access control per service, a log of who read what, and rotation. ECS or Kubernetes puts them into the environment of the container at start.

### 4.3 Task runners: one name for each command

"How do I run the tests here?" should not need a wiki. A **task runner** gives names to commands, and CI uses the same names.

**`make`** is installed almost everywhere. The file is called `Makefile`:

```text
.PHONY: check lint types test

check: lint types test

lint:
	uv run ruff check .
	uv run ruff format --check .

types:
	uv run mypy src/

test:
	uv run pytest
```

`make check` runs the three targets on the right side, in this order, and stops at the first failure. `make` was built to produce *files* from other files, and this explains its three traps:

1. **Commands are indented with a tab,** not spaces. Otherwise: `*** missing separator. Stop.`
2. **`.PHONY`** says that these names are not files. Without it, as soon as a directory `test` exists, you get `make: 'test' is up to date.` and no test runs.
3. **Each line is a new shell.** `cd app` on one line has no effect on the next. Write `cd app && uv run pytest`.

**`just`** is a modern alternative without this history: a `justfile`, no phony targets, parameters (`just deploy staging`), and `just --list` for an overview. You must install it.

**`nox`** and **`tox`** answer another question: does the package work with Python 3.13, 3.14 *and* 3.15? They create an environment per version and run the tests in each. Useful for libraries. In CI, a matrix does the same (`tooling/12_git_github_actions.md` §3.4). `invoke` is a task runner written in Python.

### 4.4 Performance escape hatches

"Python is slow. Shall we rewrite it in Rust?" First measure. Most of the time, the program waits for the database, or the algorithm is wrong. A real example: check 20,000 payments against 10,000 blocked merchants.

```python
import timeit

payments = [f"m{i % 200}" for i in range(20_000)]
blocked_list = [f"m{i}" for i in range(0, 20_000, 2)]
blocked_set = set(blocked_list)
print("list", timeit.timeit(lambda: sum(m in blocked_list for m in payments), number=1))
print("set ", timeit.timeit(lambda: sum(m in blocked_set for m in payments), number=1))
```

```text
list 0.4636
set  0.0008
```

More than 500 times faster with one word, `set`. The list is searched from the beginning for each payment; the set calculates the position from the hash. No other language would have saved the first version.

If the profile still shows pure computation in Python, these are the steps, in order of effort:

| Step | What it is | When |
|---|---|---|
| 1. Better algorithm, fewer queries | As above | Always first |
| 2. `functools.cache` / `lru_cache` | Stores results per argument. Set a `maxsize` in a server, otherwise it grows forever | The same pure calculation again and again |
| 3. **NumPy** / Polars | Moves the loop over an array into compiled code (**vectorisation**) | Numbers in large arrays |
| 4. **Numba** (`@njit`) | Compiles one function to machine code at its first call (**JIT**, just in time) | Numerical loops that don't fit into array operations |
| 5. **Cython** / `mypyc` | Compile Python-like code to a C extension in advance. `mypyc` uses your type annotations | A whole module that is hot |
| 6. **Rust** with **PyO3** / maturin | Write a module in Rust; PyO3 connects it, maturin builds the wheel | A clear, hot, stable core. This is how `pydantic-core` and `polars` are made |
| 7. C extension | By hand with the C API | Only for an existing C library |

From step 5 on you build one wheel per platform, and the team needs a second language. *"The order matters — most 'Python is slow' problems are algorithmic or an unvectorised loop, and reaching for Rust before profiling is a mistake I'd push back on."*

### 4.5 The section in one minute

Pin the Python version in the project and use the same in CI and the image. Configuration comes from the environment, is validated at start, and secrets come from a store. A `Makefile` or `justfile` names the commands so that people and CI do the same. Performance: measure, algorithm, cache, NumPy, Numba, Cython, Rust.

---

## 5. The landscape summary — worth being able to recite

```text
Packaging        pyproject.toml + uv (or Poetry) + lock file
Lint/format      ruff  (replaces flake8/isort/black/pyupgrade)
Types            mypy --strict  (or pyright; ty and pyrefly are the fast newcomers)
Test             pytest + xdist + cov + hypothesis + testcontainers
Security         bandit or ruff S (code) · pip-audit / uv audit (dependencies)
                 trivy (images) · gitleaks (secrets)
Profile          py-spy (live) · cProfile · memray
Runtime          uvicorn/gunicorn · Docker · Kubernetes/ECS/Lambda
Observability    OpenTelemetry → Prometheus/Grafana/Jaeger/Datadog
CI/CD            GitHub Actions + OIDC · Argo CD for GitOps
IaC              Terraform / CDK
```

The names from other chapters, in one line each. **uvicorn** is a server that runs async (ASGI) applications such as FastAPI, **gunicorn** a process manager for WSGI applications such as Django (`tooling/08_fastapi_api_design.md`). **OpenTelemetry** is the standard for producing traces, metrics and logs; the tools after the arrow store and show them (`tooling/10_observability.md`). **trivy** scans container images for known vulnerabilities, **gitleaks** scans Git history for keys. **IaC** is infrastructure as code: servers and networks described in files (`week3_infra/03_iac.md`).

### 5.1 Lab: build it once with your own hands

**Goal:** a small project in which every check works, and in which you have seen each check fail. **You need:** `uv` (`curl -LsSf https://astral.sh/uv/install.sh | sh`, or `brew install uv` on macOS), Git and `make`. **Time:** 45 minutes.

**Setup.** Create the project with the commands of §1.4. Replace `pyproject.toml` by the complete one, without the `[project.scripts]` part. Run `uv sync`. **Expected:** a list of installed packages, and `uv.lock` has changed.

Put this into `src/payfees/__init__.py`:

```python
def fee_minor(amount_minor: int, rate_bp: int) -> int:
    """Fee in cents. rate_bp is in basis points: 150 = 1.5 %. Rounds half up."""
    return (amount_minor * rate_bp + 5_000) // 10_000
```

And this into `tests/test_fee.py`:

```python
from payfees import fee_minor


def test_fee_is_rounded_half_up() -> None:
    assert fee_minor(1_100, 150) == 17
```

Then continue:

- **Make.** Save the `Makefile` of §4.3 (tabs!) and run `make check`. **Expected:** all green, `1 passed`. If ruff complains about the format, run `uv run ruff format .` once.
- **See ruff fail.** Append the function `add_fee` from §2.2 and run `make lint`. **Expected:** `B006`, and exit code 1. Remove it.
- **See mypy fail.** Append `x: str = fee_minor(1, 2)` and run `make types`. **Expected:** `Incompatible types in assignment`. Remove it.
- **See the lock file protect you.** Change `httpx>=0.28,<1` to `httpx>=0.27,<1` by hand and run `uv sync --locked`. **Expected:** an error that the lock file needs to be updated. Run `uv lock` to repair it.
- **See the hook.** Save the `.pre-commit-config.yaml` of §2.5, run `git add . && uv run pre-commit install`, add an unsorted import and commit. **Expected:** `Failed`, and the file is repaired.
- **Look into a package.** Run `uv build`, then `unzip -l dist/*.whl`. **Expected:** the files listed in §1.5.
- **Inspect a hanging process.** Save and start `hang.py` (§3.3), and find both lines with `uvx py-spy dump --pid <pid>` (start it with `uv run --python 3.14 --no-project python hang.py`, a version that `py-spy` supports).

**Conclude:** you can now answer "walk me through your toolchain" with things that you have seen fail.

---

## 6. 🎯 Interview answers

**Q: "Walk me through your Python toolchain."**
> "`pyproject.toml` with `uv` and a committed lock file, `ruff` for linting and formatting, `mypy` in strict mode, `pytest` with a real PostgreSQL in a container. The same commands run in a pre-commit hook for fast feedback and in CI, which is the gate. Two choices I'd defend: strict typing, because it makes refactoring safe, and one fast linter, because people only run checks that take a second. In CI there is also a dependency audit and an image scan."

Say only what you use. If the interviewer's company has Poetry or black, don't call it outdated: "Poetry solves the same problem; I wouldn't migrate without a reason."

**Q: "How do you manage dependencies?"**
> "Direct dependencies as ranges in `pyproject.toml`, exact versions with hashes in the lock file, and `uv sync --locked` in CI, so that a build can't silently change. A bot proposes updates and the tests judge them. Versions that are only a few days old are ignored, because hacked releases are usually found quickly. An audit runs daily, not only on commits. For a library I publish ranges and no pins, since exact pins would conflict with other packages."

**Q: "A production Python service is hung. What do you do?"**
> "First I limit the damage: take the instance out of the load balancer, but keep it running, because restarting destroys the evidence. Then **`py-spy dump --pid`**, which attaches to the running process. That gives me every thread's current stack, and it often answers the question outright: blocked on a lock, waiting on a socket, or spinning in a loop. If it's CPU rather than a hang, `py-spy top` gives a live profile. Alongside that, `strace -p` to see what syscalls it's making, and the traces and logs of the affected requests. **The key discipline is gathering evidence before restarting.** If all instances hang and customers are waiting, I take one dump and restart; that needs ten seconds."

**Q: "How do you keep a codebase maintainable?"**
> "Automate what a machine can decide, so that review is about design. Ruff and mypy in CI mean that style is never a review comment. A coverage floor that may only go up. `import-linter`, which fails the build if, for example, the domain layer imports the web framework. Small pull requests. And regular, boring dependency updates instead of one painful upgrade every two years."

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
12. What is the difference between a wheel and an sdist, and why does it matter for an Alpine image?
13. What is the difference between `uv sync` and `uv sync --locked`, and which belongs in CI?
14. Why must CI repeat the checks of the pre-commit hook?
15. `make test` answers "'test' is up to date" and runs nothing. Why?

<details markdown="1">
<summary><strong>Answers</strong></summary>

**1.** `pyproject.toml`. PEP 518 defines the file and the build requirements, PEP 517 the interface to the build backend, PEP 621 the `[project]` metadata. It is data instead of a program, so tools can read it without running code.

**2.** An application commits a lock file with exact versions and hashes of all packages, so every environment is identical. A library publishes ranges, because its users must combine it with other packages, and exact pins would create conflicts without a solution.

**3.** A fast tool in Rust that resolves, locks and installs packages, creates environments, installs Python versions and runs tools. It can replace pip, venv, pip-tools, pyenv, pipx and, for many projects, Poetry.

**4.** flake8 with many plugins, isort, pyupgrade, pydocstyle, autoflake and black. `B` finds real bugs, such as mutable default arguments. `ASYNC` finds blocking calls that stop the whole event loop. Style rules only change the look.

**5.** Strict by default, with an exception list of old modules (`ignore_errors` per module). New code is strict at once, and the list only gets shorter, beginning with the modules that everybody imports.

**6.** Safe refactoring: change a signature, and the checker lists every place that must change. Also documentation that can't become wrong unnoticed.

**7.** It runs tests in random order, to reveal tests that depend on state left by another test.

**8.** `py-spy` attaches from outside to a running process and takes samples. `cProfile` must be started with the program and records each call, with overhead. In an incident the bad state exists only in the process that is running now.

**9.** An attacker publishes a public package with the name of your internal one and a higher version. A tool that treats all indexes as equal installs it. Bind internal packages to the internal index (`explicit = true` and `tool.uv.sources`), or use one private index that mirrors PyPI, and reserve the names.

**10.** Code: bandit, or ruff's `S` rules. Dependencies: pip-audit or `uv audit`. Images: trivy. Secrets: gitleaks.

**11.** First profile, then improve the algorithm and the queries. After that: cache, NumPy, Numba, Cython or mypyc, Rust with PyO3, C extension.

**12.** A wheel is ready to unpack. An sdist is source code and must be built during the installation. Alpine uses another C library (musl), so if a package has no `musllinux` wheel, the installer takes the sdist and needs a compiler. Debian-based `slim` images avoid most of this.

**13.** `uv sync` updates the lock file if it doesn't match `pyproject.toml`. `--locked` fails instead. CI needs `--locked`, so that it tests exactly what was committed.

**14.** Hooks are local. Someone may not have installed them, and `git commit --no-verify` skips them.

**15.** `make` looks for a file with the name of the target. A file or directory `test` exists, so the target counts as finished. Declare it with `.PHONY: test`.

</details>

---

# ➡️ Now take `exams/EXAM_tooling.md` (both parts).
