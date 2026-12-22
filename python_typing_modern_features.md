# Deep Dive — Typing & Modern Python (3.10 → 3.15)

> **Why this file exists.** Senior Python interviews increasingly probe typing ("do you use mypy?", "Protocol vs ABC?") and "what's new in Python" as a proxy for whether you keep current. This is the reference for both; it complements `week2_python/` (mechanics) and `week5_architecture/` (where Protocols appear in DDD/hexagonal code).

---

## 1. The typing worldview — what to say first

"Python is dynamically typed but **gradually typed** since PEP 484: annotations are ignored at runtime by the interpreter, and enforced statically by tools — mypy, pyright — in CI. On a team, types are less about catching bugs than about **making interfaces explicit and refactorable**: the annotation is documentation that can't go stale, and IDE navigation/completion across a large codebase is the real productivity win. I treat a mypy-clean CI gate as a fitness function."

Runtime vs static: annotations *are* evaluated (stored in `__annotations__`) unless `from __future__ import annotations` defers them — know that pydantic/FastAPI *do* read them at runtime; that's how validation-from-signature works.

---

## 2. Protocol vs ABC — the interview classic

```python
from typing import Protocol

class PaymentGateway(Protocol):          # structural: no inheritance needed
    def charge(self, amount: int) -> str: ...

class StripeGateway:                      # never imports PaymentGateway
    def charge(self, amount: int) -> str: return "receipt"

def checkout(gw: PaymentGateway): ...     # StripeGateway satisfies it structurally
```

- **ABC = nominal** typing: you must inherit; registration is explicit; you get runtime `isinstance` and can share concrete method implementations.
- **Protocol = structural** typing ("static duck typing", PEP 544): anything with the right shape conforms — **zero import coupling**, which is exactly the hexagonal-ports argument: the adapter doesn't need to import the domain's interface module.
- `@runtime_checkable` allows `isinstance` against Protocols (shape check only, no signature check).
- **Decision rule to say:** "Protocol when I own the interface and not the implementations (third-party classes can conform retroactively) or want minimal coupling; ABC when I want shared behavior in a base class, explicit registration, or a real inheritance hierarchy." `collections.abc` gives you both worlds pre-built — accept `Sequence`/`Mapping`/`Iterable`, not `list`/`dict` (postel's law for signatures: accept abstract, return concrete).

---

## 3. Generics — the modern syntax

```python
# 3.12+ (PEP 695) — no TypeVar imports
def first[T](xs: list[T]) -> T: return xs[0]

class Repository[T]:
    def get(self, id: int) -> T | None: ...

type UserId = int                        # type alias statement
```

Pre-3.12 spelling (`T = TypeVar("T")`) still everywhere — know both. Variance is inferred with PEP 695. Other essentials: `X | None` over `Optional[X]` (3.10, PEP 604); builtin generics `list[int]` (3.9); `Callable[[int], str]`; `TypedDict` for dict shapes crossing boundaries (API payloads); `Literal["asc", "desc"]`; `Self` (3.11) for fluent APIs; `ParamSpec` for **typed decorators** (preserves the wrapped signature — pairs with your Week 2 decorator answer); `Annotated[int, Field(gt=0)]` as the hook FastAPI/pydantic build on.

**`Any` vs `object`** — the senior probe: `Any` silences the checker in *both* directions (an escape hatch that spreads); `object` is the honest top type — you must narrow before using. Prefer `object` + `isinstance` narrowing; `cast()`/`# type: ignore` sparingly and locally. **Narrowing:** `isinstance`, `is None` checks, and `TypeGuard`/`TypeIs` functions — mypy follows control flow.

---

## 4. Dataclasses vs pydantic vs NamedTuple vs attrs

| | dataclass | pydantic | NamedTuple |
|---|---|---|---|
| validation | none (types unchecked at runtime) | **parses & validates** at runtime | none |
| cost | zero-dependency, cheap | import + validation overhead | tuple semantics, immutable, unpackable |
| use | internal domain objects, DTOs | **boundaries**: API payloads, config, anything untrusted | tiny records, dict keys |

**The boundary rule (say this):** "pydantic at the edges where data is untrusted — requests, messages, config; plain dataclasses (often `frozen=True, slots=True`) inside, where types are already guaranteed. Validating twice is waste; validating never is a bug." `frozen=True` gives immutability (value objects — Week 5) and hashability; `slots=True` (3.10) the memory/speed win from `week2_python/05`. `__post_init__` for invariants. pydantic v2 is Rust-cored — the old "pydantic is slow" caveat is mostly stale.

---

## 5. What's new in Python — the "are you current?" answer

- **3.10:** structural pattern matching (`match/case` — destructuring with guards, *not* a switch: it binds names and matches shapes), `X | Y` unions, better error messages, `ParamSpec`.
- **3.11:** **10–60% faster** (specializing adaptive interpreter — the Faster CPython project), `ExceptionGroup` + `except*`, `asyncio.TaskGroup`, `tomllib`, `Self`, fine-grained error locations in tracebacks.
- **3.12:** PEP 695 generics syntax, f-strings unrestricted (nesting/quotes — PEP 701), per-interpreter GIL groundwork (PEP 684), `itertools.batched`.
- **3.13:** **experimental free-threaded build** (PEP 703 — the GIL-optional story from Week 2), experimental JIT (copy-and-patch, PEP 744), dramatically better REPL (colors, multiline editing).
- **3.14:** free-threading officially supported (phase II); deferred annotations by default (PEP 649/749 — the `from __future__ import annotations` saga resolved); **subinterpreters in the stdlib** (PEP 734); t-strings (PEP 750); Linux default start method → `forkserver`. *(3.14.5 reverted 3.14.0's incremental garbage collector after production memory-pressure reports.)*
- **3.15 (released 9 October 2026):** **explicit lazy imports** (`lazy import json` — PEP 810, loads the module on first use: faster startup); built-in **`frozendict`** (PEP 814) and **`sentinel`** (PEP 661); **UTF-8 as the default encoding** (PEP 686 — `open()` no longer depends on the locale); unpacking in comprehensions (`[*xs for xs in lists]` — PEP 798); a **`profiling` package** with **Tachyon**, a built-in sampling profiler (`python -m profiling.sampling`, PEP 799); typing: `TypedDict` extra items (PEP 728), `TypeForm` (PEP 747); free-threading still opt-in, now with a stable ABI for extensions; the experimental JIT substantially upgraded.

**The one-breath version:** "The through-line of 3.11→3.15 is performance and parallelism: the specializing interpreter, then the JIT, then free-threading and subinterpreters, and now lazy imports for startup time — Python is systematically attacking the GIL and speed criticisms while typing keeps maturing into the default for serious codebases."

**match/case in 30 seconds (it will come up):**

```python
match event:
    case {"type": "payment", "amount": int(a)} if a > 0:   # mapping pattern + guard
        process(a)
    case {"type": "refund", **rest}: ...
    case _: ...
```

Patterns *destructure and bind* (dataclass/class patterns too: `case Payment(amount=a)`); it's shape-matching, not equality-testing — and a `case _` default avoids silent fall-through. Great fit for message/event dispatch (your Pub/Sub consumers).

---

## 6. Tooling one-liners (the "how do you run a codebase" garnish)

**ruff** (lint + format, replaced flake8/isort/black in most new stacks), **mypy** or **pyright** in CI (`strict = true` on new code, gradual on legacy via per-module overrides), **uv** (resolver/installer/venv manager — the 2024+ default; lock file with hashes = supply-chain story from Week 7), **pre-commit** to run all of it. One sentence of judgment: "on legacy code I type the *boundaries* first — public functions and data shapes — and let inference cover the middles; 100% annotation coverage is not the goal, refactorable interfaces are."

---

## 7. Self-check

1. What does "gradually typed" mean, and what do types buy a *team* beyond bug-catching?
2. Protocol vs ABC: nominal vs structural, the coupling argument, and your decision rule.
3. Why accept `Sequence[int]` but return `list[int]`?
4. `Any` vs `object` — which is the honest one and why does `Any` spread?
5. Write a generic function and a generic class in PEP 695 syntax; what did it replace?
6. Where do you use pydantic vs dataclasses, and what's the boundary rule?
7. What do `frozen=True` and `slots=True` each give a dataclass, and which Week 2/Week 5 concepts do they connect to?
8. Name the headline feature of each of 3.10 through 3.15, and the through-line sentence.
9. How is `match/case` different from a switch statement? Give a dispatch example.
10. How do you introduce typing into a large untyped legacy codebase without stopping delivery?

**Q: "Do you use type hints? How strictly?"**
→ "Yes — mypy in CI, strict on new modules, gradual on legacy with per-module overrides. The value for me is interface clarity and refactoring safety more than caught bugs: annotations are documentation that can't drift, and on a big codebase, IDE-verified refactors pay for the annotation cost many times over. At the boundaries I go further — pydantic models validate at runtime where data is untrusted — and inside the core I keep plain frozen dataclasses, so validation happens exactly once, at the edge. I use Protocols for ports so adapters don't import domain modules — typing and hexagonal architecture reinforce each other."
