# Day 34 — Architecture Practices and Strategy

> Patterns and principles are the *what*. This is the *how*: how you make architectural decisions, defend them, document them, and stop them decaying. **This is the material that reads as "senior" rather than "knows the theory,"** and it's the weakest area for most candidates because it's learned on the job rather than from books.

Each section gives you a document or a file that you can copy into a project: a table of quality scenarios (§1), an ADR (§2), a decision matrix (§3), architecture tests and a module contract (§4), a debt register (§5), C4 diagrams (§6) and a team checklist (§7).

One example runs through the chapter: a company that offers card payments to online shops. All its numbers and incidents are **invented for teaching**. In an interview, use the structure with your own numbers.

---

## 1. Architecture is about quality attributes, not features

### 1.1 The same features, two different systems

System A and system B both "record a payment and show it in a list". System A is an internal tool for five accountants. If it's down for an afternoon, they do something else. System B is used by 2,000 shops; every minute of downtime stops their sales.

A is one server, one database and a nightly backup. B needs several application servers in several data centres, a database with a standby, automatic failover and on-call engineers. The feature list is identical. What differs is *how well* the system must do it.

> **Functional requirements tell you what to build. Quality attributes (non-functional requirements) determine the architecture.**

A **quality attribute** is a measurable property of the whole system, such as latency or availability. **So the first thing to establish in any design conversation is which qualities matter and to what degree.**

| Attribute | The question to ask | What it drives |
|---|---|---|
| **Performance / latency** | p50, p95, **p99**? | Caching, indexing, async work, keeping data near the code |
| **Scalability** | Current and projected load? Read/write ratio? | Stateless services, partitioning, queues |
| **Availability** | 99.9% (8.8 h/yr) or 99.99% (53 min/yr)? | Redundancy, several zones, failover, degraded modes |
| **Consistency** | Can a user see stale data? For how long? | Reading from the primary or a replica; how to behave during a network partition |
| **Durability** | Can we lose the last second of writes? | Synchronous vs asynchronous replication |
| **Security** | Who would attack this, and how? Which rules apply? | Authentication, encryption, network isolation, audit logs |
| **Maintainability** | How often does this change? By how many teams? | Module boundaries, coupling, test strategy |
| **Observability** | How do we know it's broken? | Metrics, tracing, structured logs |
| **Cost** | Budget per transaction? | Machine sizes, storage class, serverless vs provisioned |
| **Time to market** | Is speed the actual constraint? | Buy vs build; accept debt deliberately |

### 1.2 What the availability numbers mean

An availability target is a budget of downtime. A year has 8,766 hours on average.

| Target | Allowed downtime per year | Per 30 days | What it forces |
|---|---|---|---|
| 99% | 88 h | 7.2 h | One server and a person who restarts it |
| 99.9% | 8.8 h | 43 min | Redundant servers, quick rollback |
| 99.99% | 53 min | 4.3 min | Automatic failover. A human who wakes up and logs in is already too slow |

**Dependencies multiply.** If each payment needs your API (99.95%), the database (99.95%) and the acquirer (99.9%), and they fail independently, the result is 0.9995 × 0.9995 × 0.999 ≈ 99.8%, about 17.5 hours per year. You can't promise 99.99% on top of an acquirer with 99.9%, unless you can work without it for a while. For example, you accept the capture, put it in a queue and send it later. That is how a number leads to an architectural decision.

### 1.3 Why p99 and not the average

A **percentile** answers "how slow is it for the unlucky ones?". Sort all response times: p50 is the value that half of the requests stay below, and p99 is the value that 99% stay below.

```python
from statistics import mean

times_ms = sorted([40] * 98 + [2000] * 2)       # 100 requests, two of them slow


def percentile(values: list[int], p: int) -> int:
    """Nearest-rank method; `values` must be sorted."""
    rank = -(-len(values) * p // 100)           # round up
    return values[rank - 1]


print("average", mean(times_ms))
print("p50", percentile(times_ms, 50), "p99", percentile(times_ms, 99))

for services in (1, 10, 69, 100):
    print(services, "calls:", f"{1 - 0.99**services:.1%} hit at least one slow call")
```

Output:

```text
average 79.2
p50 40 p99 2000
1 calls: 1.0% hit at least one slow call
10 calls: 9.6% hit at least one slow call
69 calls: 50.0% hit at least one slow call
100 calls: 63.4% hit at least one slow call
```

The average, 79 ms, describes nobody: no request took 79 ms. The p99 shows the two users who waited two seconds.

The second part shows **tail latency amplification**. *Fan-out* means that one incoming request causes several internal calls and must wait for all of them. If each call is slow 1% of the time, a request with 10 calls meets at least one slow call 9.6% of the time, because all ten must be fast: 0.99¹⁰ ≈ 90.4%. What was rare for a service is common for the user.

> **Say this:** "I look at p99 rather than the average, because averages hide the users who are having a bad time. And with fan-out, tail latency compounds: with ten calls per request, a 1-in-100 slow call becomes nearly 1-in-10 for the user, and with a hundred calls most requests hit at least one."

### 1.4 The artefact: quality attribute scenarios

"The system must be fast" can't be tested. A **quality attribute scenario** makes it testable by naming the situation, the stimulus, the response and the measure. Copy this table:

| # | Attribute | Situation | When this happens | The system must | Measure |
|---|---|---|---|---|---|
| Q1 | Latency | Normal load, 50 requests/s | A shop authorizes a payment | Answer | p99 < 200 ms, without acquirer time |
| Q2 | Availability | A database server dies | Captures arrive | Continue on the standby | Writes return within 60 s |
| Q3 | Durability | Same failure | A capture was confirmed before | Still have it | 0 confirmed captures lost |
| Q4 | Consistency | After a capture | The merchant opens the dashboard | Show it | Within 5 s |
| Q5 | Maintainability | Normal work | A new acquirer is added | Need no domain change | One adapter, under 5 days |

Each row leads to a decision. Q3 with a measure of zero means synchronous replication: the primary confirms a commit only after the standby has the data. Q4 allows five seconds, so the dashboard may read from an asynchronous replica. Without the numbers, the team would argue about replication by taste.

**Where do the numbers come from?** From the business if it has them. If nobody knows, propose one and ask what breaks: "If the dashboard is ten seconds late, who calls us?" A concrete wrong number starts a better conversation than an open question.

### 1.5 The attributes conflict

- **Durability against latency.** Synchronous replication (Q3) adds a network round trip to each commit (Q1).
- **Consistency against availability.** When the network between two replicas is cut, each side must either refuse some requests or answer with data that may be old. That is the CAP theorem (`foundations/06_distributed_systems.md`).
- **Speed against cost.** Two extra regions reduce latency for distant users and multiply the bill.
- **Security against ease of use.** A second authentication factor stops attackers and slows down support staff.

> 🎯 **Say this in a design round and it changes the conversation:** "Before I design anything I'd want the quality attributes quantified, because they conflict, and the architecture is essentially a record of how you resolved the conflicts. 'Highly available' and 'strongly consistent' pull in opposite directions during a partition; that's CAP. 'Fast' and 'cheap' conflict. So the useful question isn't 'is this a good architecture' but 'which qualities did we prioritise and what did we accept in exchange.'
>
> And I'd want them as *numbers*. 'Low latency' is unactionable. 'p99 under 200 ms for authorization, and we can tolerate 2 seconds for settlement reporting' tells me exactly where to spend."

### 1.6 The section in one minute

- Features say what to build; quality attributes decide the structure.
- Write them as scenarios with a measure. Each measure forces or permits a design.
- 99.9% is 8.8 hours a year, 99.99% is 53 minutes. Dependencies in series multiply.
- Use percentiles. Fan-out turns a rare slow call into a common slow request.
- Attributes conflict. Say which one you chose and what it cost.

---

## 2. Architecture Decision Records (ADRs)

### 2.1 The problem

A new engineer finds a strange table called `outbox` and a process that polls it every 500 ms. "Why don't we publish directly? This is legacy." They remove it. Two weeks later a server crashes between a commit and a publish, a shop is never told about a payment, and the old incident is back.

The code shows *what* was built. It can't show which alternatives were rejected, or why. **An ADR is a short document that captures one significant decision, its context, and its consequences. It is stored in the repo, in version control, alongside the code.** Michael Nygard described the format in 2011.

### 2.2 The artefact: a complete ADR

Usual place: `docs/adr/0014-outbox-for-payment-events.md`, with a running number.

```markdown
# ADR-014: Use the Outbox pattern for payment event publication

## Status
Accepted — 2026-03-12 (supersedes ADR-009)

## Context
Payment state changes must be reflected in webhook notifications to B2B clients.
The application writes to Postgres and then publishes to SNS as two separate
operations. In the last quarter we had 3 incidents where a crash between the two
left a captured payment with no notification sent, and each one needed manual
reconciliation. We cannot use one transaction across Postgres and SNS.

## Decision
We write domain events to an `outbox` table in the same local transaction as the
aggregate's state change. A separate relay process polls the outbox, publishes to
SNS and marks the rows as published.

## Consequences
### Positive
- The state change and the intention to publish can no longer diverge: they are
  one ACID transaction.
- Publication becomes at-least-once: no event is lost by a crash.
- The outbox table records what we intended to publish.

### Negative
- Added publication latency (polling interval, currently 500 ms).
- A new process to operate and monitor. Relay lag needs an alarm.
- The outbox table grows and needs a clean-up job.

### Neutral
- Consumers must remain idempotent. This is already true.

## Alternatives considered
- **Publish, then write**: rejected. It announces a state that may never be saved.
- **Two-phase commit across Postgres and SNS**: rejected. SNS cannot take part in
  it, and participants stay blocked if the coordinator dies.
- **Change data capture with Debezium**: viable and lower latency. Rejected for
  now because of the cost of operating Kafka Connect. Revisit if Q4 (visible
  within 5 s) is at risk.
```

The technical terms: *SNS* is the AWS service that distributes messages to subscribers. *Webhook* means that we call an HTTP address of the client when something happens. In a *two-phase commit* a coordinator first asks all systems to prepare and then tells them to commit. *Debezium* reads the database's log of changes and sends each change to Kafka, a message log; *Kafka Connect* is the platform on which it usually runs. The outbox itself is explained in `week5_architecture/05_design_patterns.md` §4.

### 2.3 How to write each part

| Section | It must answer | Common mistake |
|---|---|---|
| **Title** | What was decided, as a short sentence | "Messaging": a topic, not a decision |
| **Status** | Is it in force? | No link to the ADR that replaced it |
| **Context** | Which facts and constraints force a decision now? | Arguing for the solution already |
| **Decision** | "We do X", in active voice | "We should consider..." |
| **Consequences** | What becomes easier *and* harder? | Only benefits |
| **Alternatives** | What else was realistic, and why not? | Weak options that make the choice look good |

A test for the context: a reader who doesn't know the solution should be able to say "yes, something must be decided here".

**When to write one.** When the decision is hard to reverse, affects more than one team or module, or when somebody will ask "why?" in a year. A database, a public API style or an authentication method: yes. A date library: no. One page is enough. An ADR that takes two days won't be written twice.

### 2.4 The status lifecycle

```text
Proposed ──► Accepted ──► Deprecated               (no longer relevant, nothing replaces it)
    │            └──────► Superseded by ADR-021    (a new decision replaces it)
    └──────► Rejected                              (keep it: it stops the same proposal next year)
```

An accepted ADR is **immutable**: you don't rewrite its content. If the decision changes, you write ADR-021, and in ADR-014 you change only the status line. The reader can then see both decisions and why the second was made. Correcting a typo is fine; changing the reasoning is not.

**Why ADRs matter — the argument to make:**

> "The most expensive thing in a long-lived codebase is a decision nobody can explain. Someone finds an odd-looking constraint, assumes it's legacy cruft, removes it, and reintroduces the incident it was preventing. ADRs make the *reasoning* durable, not only the outcome.
>
> Three things I'd emphasise about the format. **They're immutable**: you don't edit an accepted ADR, you write a new one that supersedes it, so the history of thinking is preserved. **The 'alternatives considered' section is the most valuable part**, because it stops the same rejected option being re-proposed every six months. And **the negative consequences section is non-negotiable**: an ADR with only benefits is marketing, not engineering, and it teaches the team that decisions are costless.
>
> They live in the repo so they're versioned with the code and reviewed in the same PR as the change they describe."

### 2.5 The section in one minute

- One decision per ADR, one page, in the repo, reviewed in a PR.
- Context, decision, consequences (positive and negative), alternatives, status.
- Never rewrite an accepted one; supersede it.
- The most valuable parts are the alternatives and the negative consequences.
- The template used for the lab project is in `lab/02_ARCHITECTURE_AND_DEMO.md` §2.

---

## 3. Making and defending trade-offs

### 3.1 The sentence structure

**Every architectural answer should end in a trade-off.** The structure:

> *"I'd choose X. That gives us A and B. The cost is C, which I'm accepting because D. If [assumption] turned out to be false, I'd revisit and go with Y instead."*

A filled example: "I'd choose one PostgreSQL database for payments and ledger. That gives us one transaction for both and one system to operate. The cost is that both share the same write capacity, which I'm accepting because 50 writes per second is far below what one server handles. If we grew to many thousands of writes per second, I'd revisit and partition by merchant."

The last clause, **naming the assumption that would change your mind**, is the strongest thing you can do in a design conversation. It shows that the decision is reasoned and not habitual.

### 3.2 Reversibility — the single most useful decision heuristic

> "I classify decisions by how expensive they are to undo, and spend my time accordingly.
>
> **Reversible decisions**, such as a library choice, an internal module boundary or a caching strategy, I'd make quickly and correct later. The cost of being wrong is one refactor, and the cost of deliberating is delay on everything downstream.
>
> **Hard-to-reverse decisions**, such as a shard key, a public API contract, a data model, a service boundary or a persistence engine, deserve real analysis, a written ADR, and broad agreement. Getting a shard key wrong is a migration project, not a refactor.
>
> Treating these the same fails in both directions: teams that agonise over every decision move too slowly, and teams that move fast on everything eventually hit a wall they can't refactor past. Bezos called these one-way and two-way doors, and the first question I ask about a decision is which kind it is."

(A *shard key* is the column that decides on which server a row is stored. Changing it means moving most of the rows while the system runs.)

Three questions help you classify. *Who else depends on it?* If customers do, it's a one-way door: you can't change code you don't own. *Is data stored in this form?* Code can be replaced in one deploy; data must be migrated. *Can I hide it behind an interface?* If yes, you can often turn a one-way door into a two-way door, and that is worth an extra day.

### 3.3 The artefact: a decision matrix

When a group disagrees, compare the options against criteria that are fixed **before** the discussion. Example: how should webhooks be delivered?

| Criterion | Weight | A: call in the request | B: table + worker | C: message broker |
|---|---|---|---|---|
| No lost notifications | 5 | 1 | 5 | 4 |
| Low operating effort | 3 | 5 | 4 | 2 |
| Capture latency not affected | 4 | 1 | 5 | 5 |
| Works at 10× today's load | 2 | 1 | 3 | 5 |
| **Weighted sum** | | **26** | **63** | **56** |

The arithmetic for B: 5×5 + 3×4 + 4×5 + 2×3 = 63. (C scores 4 for "no lost notifications", because a broker alone still leaves the gap between the database commit and the publish.)

**Don't trust the sum; use the table to find the disagreement.** 63 against 56 proves nothing, since the scores are opinions. But if one person gives B a 1 for load and another gives it a 4, you've found the question to test. Then a *timeboxed spike* (a small experiment with a fixed limit, for example one day) gives an answer. Also check sensitivity: if doubling one weight changes the winner, that weight is the real decision, and it often belongs to the product owner.

### 3.4 Architecture as a set of constraints

> "A useful definition I keep coming back to: architecture is the set of decisions that are expensive to change, and the job of an architect is partly to **make fewer things expensive to change.** A well-placed port means swapping a database is much cheaper. A bounded context means a service can be rewritten without coordination. So a lot of architectural work is preserving optionality rather than making choices."

*Optionality* means being able to decide later. It isn't free: each interface you add "for later" must be read and maintained now. Buy the option only where change is likely or where a wrong choice would be very expensive.

### 3.5 The section in one minute

- X, benefits, cost, why the cost is acceptable, and what would change your mind.
- Ask first whether the decision is a one-way or a two-way door. Public contracts, stored data and service boundaries are one-way.
- Fix the criteria before comparing. Use the matrix to find the disagreement, then test that point.

---

## 4. Evolutionary architecture and fitness functions

### 4.1 The problem: architecture decays silently

On day one, the team agrees: "the domain code never imports the database library". Four months later there is an urgent ticket. Someone adds one `import sqlalchemy` to a domain file, the tests pass, the reviewer is busy, and it's merged. The next person sees that import and concludes that it's allowed. No single step was a disaster, and the rule is gone.

**Evolutionary architecture** (the name comes from a book by Ford, Parsons and Kua) starts from two observations. You can't design the right architecture upfront, because requirements change. And unguided change makes a system worse. So you design for *guided* change, and you automate the guidance.

**A fitness function is an automated test for an architectural characteristic.** The name comes from genetic algorithms, where a function scores how "fit" each candidate is. A unit test asks "is this result right?". A fitness function asks "does the system still have the property we chose?".

### 4.2 The artefact: an architecture test without any tool

The smallest version is an ordinary test that reads the import statements of the domain package. Python's `ast` module parses a source file into a tree without running it.

```python
# test_architecture.py
import ast
import sys
from pathlib import Path

DOMAIN = Path("src/domain")
ALLOWED = {"src"} | set(sys.stdlib_module_names) - {"sqlite3", "urllib", "http", "socket"}


def imported_packages(file: Path) -> set[str]:
    found: set[str] = set()
    for node in ast.walk(ast.parse(file.read_text(encoding="utf-8"))):
        if isinstance(node, ast.Import):
            found |= {alias.name.split(".")[0] for alias in node.names}
        elif isinstance(node, ast.ImportFrom) and node.level == 0 and node.module:
            found.add(node.module.split(".")[0])
    return found


def violations(folder: Path) -> list[str]:
    return [f"{file}: {name}"
            for file in sorted(folder.rglob("*.py"))
            for name in sorted(imported_packages(file) - ALLOWED)]


def test_domain_imports_nothing_external() -> None:
    assert violations(DOMAIN) == []
```

`ast.walk` visits every node of the tree. `import a.b` is an `Import` node and `from a.b import c` is an `ImportFrom` node; for both we keep the first part, `a`. `node.level` counts the leading dots, so `level == 0` skips relative imports such as `from .money import Money`. `sys.stdlib_module_names` is the set of standard library modules. We remove `sqlite3` and the network modules from it, because the domain shouldn't talk to a database or a server, even with standard tools.

Run in the folder `week5_architecture/refactoring_project`, this test passes. After you add `import boto3` to `src/domain/model/payment.py`, it fails with:

```text
AssertionError: assert ['src/domain/model/payment.py: boto3'] == []
```

This simple version has a limit: it doesn't see *indirect* imports. If the domain imports `src.helpers`, and that file imports `boto3`, the test passes. It would also accept a domain file that imports `src.infrastructure`.

### 4.3 The artefact: the same rule with import-linter

`import-linter` is a tool that builds the graph of all imports in a package, including indirect ones, and checks *contracts* against it. The configuration goes in `pyproject.toml`. This one is in `week5_architecture/refactoring_project/pyproject.toml`:

```toml
[tool.importlinter]
root_package = "src"
include_external_packages = true

[[tool.importlinter.contracts]]
name = "Domain depends on nothing external"
type = "forbidden"
source_modules = ["src.domain"]
forbidden_modules = [
    "src.application", "src.infrastructure",
    "sqlalchemy", "boto3", "fastapi", "requests", "sqlite3", "urllib",
]

[[tool.importlinter.contracts]]
name = "Layers point inward"
type = "layers"
layers = ["src.infrastructure", "src.application", "src.domain"]
```

- `root_package` is the package to analyse. It must be importable from the current folder.
- `include_external_packages = true` is required as soon as a contract names a package outside `root_package`, and here the standard library counts as outside. Without it, the tool stops with a configuration error.
- A `forbidden` contract says that the source modules may not import the listed ones, directly or through other modules.
- A `layers` contract lists the layers from the highest to the lowest. A layer may import the ones below it, never the ones above. Every listed layer must exist, otherwise the contract fails.

Run it with `uv run --with import-linter lint-imports`. The command ends with a summary, `Contracts: 2 kept, 0 broken.`, and exit code 0. A broken contract is reported with the exact chain of imports and line numbers, and the exit code is not 0. **The exit code is what matters**: a CI system (the server that builds and tests each change) marks the build as failed when a command returns a non-zero code. In GitHub Actions one extra step is enough: `- run: uv run lint-imports`, with `import-linter` in the project's development dependencies.

### 4.4 A catalogue, and how to introduce it

| Characteristic | Fitness function |
|---|---|
| Layering / dependency rule | `import-linter` contract in CI (the rule itself: Day 31) |
| No cyclic dependencies | `import-linter` contract type `acyclic_siblings` |
| Independent modules | `import-linter` contract type `independence` (§4.6) |
| Complexity | `ruff` rule `C901` with a maximum per function |
| Performance | Load test in CI or nightly; fail if p99 exceeds a budget |
| Security | `pip-audit` (known vulnerabilities in dependencies), `bandit` (risky Python code), Trivy (container images); fail on high severity |
| API compatibility | Compare the new API schema with the published one; fail on a breaking change |
| Resilience | Scheduled experiment: stop a dependency in a test environment and check that the service degrades as planned |
| Cost | Alert when the cost per transaction drifts |

A **coupling** check needs a careful definition. *Afferent coupling* counts the modules that depend on yours; *efferent coupling* counts the modules yours depends on. A high afferent number isn't bad by itself: everybody should depend on `Money`. The problem is a module with many dependents that also changes often. So check forbidden *directions* in CI, and use the numbers only to find candidates for a discussion.

**How to add a rule to old code that already breaks it.** If you switch on "maximum complexity 10" and get 140 errors, the rule is off again by the evening. Use a *ratchet*: record today's violations as accepted, fail on every new one, and shrink the list over time. `import-linter` has the option `ignored_imports` for this (called `ignore_imports` before version 2.18; the old name still works but is deprecated), and `ruff` has `per-file-ignores`.

**When a fitness function is a bad idea.** A latency test on a shared CI machine fails at random because other jobs run beside it. After the third false alarm, people press "re-run" without reading. Run it on stable hardware every night, with a generous budget, or watch the metric in production. A check that nobody trusts is worse than none.

> 🎯 **This is one of the highest-value things you can say in an architecture interview:**
>
> "The problem with architecture is that it's usually a document, and documents don't fail the build. A convention in a wiki gets violated, not out of malice, but because the violation was the fastest path for one urgent ticket, and nobody noticed.
>
> So I try to make architectural rules *executable*. The dependency rule becomes an `import-linter` contract that fails CI if the domain imports infrastructure. A latency budget becomes a load test with a threshold. That converts architecture from something you hope people remember into something the build enforces. It's a small practice that changes outcomes more than any diagram, because it makes the architecture's decay visible on the day it starts."

### 4.5 Changing a running system in small steps

Guided change also needs a way to change things without a big switch. The basic move is **expand and contract**, also called *parallel change*. Example: rename the column `amount` to `amount_minor` while version 1 and version 2 of the application run at the same time during a deploy.

```text
1 expand     ADD COLUMN amount_minor (nullable)        old code still works
2 write both new code writes both, reads the old one   rollback: safe
3 backfill   fill amount_minor for old rows, in small batches
4 switch     new code reads amount_minor, writes both  rollback: safe
5 contract   stop writing amount, then DROP COLUMN     rollback: needs a backup
```

Each step can be deployed and undone alone, except the last. So wait before step 5 until you are sure. The same order works for an API field, an event format or a whole service.

### 4.6 The modular monolith

**Problem.** The team wants clear boundaries and thinks that this means microservices. But separate services bring network failures, separate deployments and data that is spread over several databases. A team of six people pays all these costs and gets no benefit from them.

A **modular monolith** is one application, deployed as one unit, that is divided into modules with enforced boundaries. It keeps function calls and local transactions, and still separates the business areas.

```text
src/shop/
├── payments/
│   ├── __init__.py      ← public interface: capture(), get_status()
│   └── _internal/       ← models, SQL, rules. Nobody else imports this
├── ledger/
│   ├── __init__.py      ← public interface: post_entry()
│   └── _internal/
├── webhooks/
└── main.py              ← assembles the modules
```

The rules, in a form you can copy into a README:

1. A module is imported only through its top-level package: `from shop.ledger import post_entry`. Importing `shop.ledger._internal` from another module is forbidden.
2. Each table belongs to one module. Other modules don't read it with SQL and have no foreign key to it. They call the owner or store the id.
3. When a module only needs to *inform* another one, it records an event. When it needs an answer, it calls the public interface.
4. Dependencies between modules have no cycles.

Rule 1 as a contract, one per module:

```toml
[[tool.importlinter.contracts]]
name = "Ledger internals are private"
type = "forbidden"
source_modules = ["shop.payments", "shop.webhooks"]
forbidden_modules = ["shop.ledger._internal"]
allow_indirect_imports = true
```

`allow_indirect_imports = true` is needed because `payments` imports `shop.ledger`, which itself imports its own internals. That indirect path is the permitted one. (Since version 2.17 there is also a contract type `private_modules` for this purpose.) For modules that must not know each other at all, use one contract of type `independence` with a list `modules = [...]`.

**When to extract a service.** When one module needs something that the shared deployment can't give: very different scaling, its own release rhythm because another team owns it, stricter security isolation, or failure isolation. If the rules above were kept, extraction means replacing the public functions with a network client and moving tables that nobody else touches. If they were not kept, you would only have built a distributed monolith. `tooling/09_monolith_microservices.md` compares the two styles in depth.

> **Say this:** "My default is a modular monolith with enforced boundaries. It gives me most of the design benefit of services without the network. I extract a service when a module has a different scaling, team or isolation need, and I can name it. And I want the boundary to be proven inside the monolith first, because moving a wrong boundary is a refactor there and a migration project between services."

### 4.7 The section in one minute

- Rules that nobody checks decay. A fitness function checks an architectural property automatically.
- Start with one: the dependency rule in CI. Use a ratchet for old violations.
- Change running systems with expand and contract: each step can be rolled back.
- Modular monolith first. Public interface per module, private tables, no cycles, contracts in CI.

---

## 5. Technical debt — strategy, not complaint

### 5.1 What the word means

Debt is a comparison with money. You take a shortcut now (the loan), and every later change in that area costs extra time (the interest) until you clean it up (the repayment). A one-day shortcut that costs two extra hours on each of 30 changes has cost 60 hours of interest.

The comparison also shows when debt is harmless: **code that nobody changes costs no interest.** An ugly module that works and hasn't been touched for three years is not urgent, whatever it looks like.

### 5.2 Fowler's quadrant

Martin Fowler sorts debt with two questions: was it deliberate, and was it prudent (sensible)?

| | **Reckless** | **Prudent** |
|---|---|---|
| **Deliberate** | "We don't have time for design" | **"We'll ship now and refactor after launch"**: legitimate |
| **Inadvertent** | "What's layering?" | **"Now we know how we should have done it"**: unavoidable, and healthy |

> "The framing I use is that **deliberate, documented, planned debt is a financing decision**: you're borrowing time against future capacity, and that's often correct when time-to-market is the binding constraint. What makes it debt rather than damage is that it's *chosen*, *recorded*, and has a *repayment plan*. An undocumented shortcut isn't managed debt; it's a surprise waiting for the next person.
>
> Prudent-inadvertent is the most interesting quadrant, and it's the honest state of most good systems: you often learn the right design only by building the first one. That's not failure, it's how learning shows up in code."

### 5.3 The artefact: a debt register

Deliberate debt needs a record, otherwise it's forgotten and the plan is a wish. Keep a short file in the repo or a label in the issue tracker:

| ID | Shortcut | Why we took it | Interest we pay | Repay when |
|---|---|---|---|---|
| TD-7 | Fees hard-coded for 3 acquirers | Launch date | About 1 day per contract change | Before the 4th acquirer |
| TD-9 | No retry limit in the webhook worker | Rare at launch | 2 alerts per month | Next work on webhooks |
| TD-12 | Old report module without tests | Inherited | None: not changed since 2024 | Never, unless we must change it |

The last column holds a **trigger**, an event that you will notice, not "later". TD-12 is as important as the others: writing "never" is a decision, and it stops the discussion from returning.

### 5.4 Is the repayment worth it? The arithmetic

An example with invented numbers. The fee code is changed twice a month, each change takes 2 days, and with a clean design it would take half a day. The refactoring costs 9 days.

```text
interest per month   = 2 changes × (2.0 − 0.5) days = 3 days
break-even           = 9 days / 3 days per month    = 3 months
gain in the 1st year = 12 × 3 − 9                   = 27 days
```

If the same module changed twice a *year*, the break-even would come after three years, and you'd leave it alone. The estimate is rough, but it answers the question that a manager really has: when do we get the time back?

### 5.5 Finding the debt that matters — hotspots

The formula shows that two things must be true: the code is difficult, and it changes often. Two cheap measurements find such places (Adam Tornhill's *hotspot* analysis):

```bash
# churn: how often each file changed in the last year
git log --since="12 months ago" --format= --name-only | grep '\.py$' | sort | uniq -c | sort -rn | head -20
# complexity: cyclomatic complexity per function
uvx radon cc -s -a src/
```

The first line, piece by piece: `--format=` prints nothing about the commit itself, and `--name-only` prints the changed files. `grep` keeps the Python files. `sort | uniq -c` counts equal lines, and `sort -rn` puts the biggest number first.

**Cyclomatic complexity** counts the decision points of a function: 1, plus 1 for each `if`, `elif`, loop, `except`, boolean `and`/`or` and similar branch. A function with complexity 12 needs up to 12 tests to take every branch. `uvx` runs a tool without installing it in the project. In `radon cc`, `-s` prints the number and `-a` adds the average. The letters mean: A is 1 to 5, B 6 to 10, C 11 to 20, D 21 to 30, E 31 to 40, F more than 40. An illustrative result:

```text
churn (changes per file)
     41 src/payments/service.py
     38 src/payments/models.py
      6 src/reports/legacy_export.py

complexity (M = method, F = function, then line:column, name, grade, number)
src/payments/service.py
    M 88:4 PaymentService.capture - D (24)
src/payments/models.py
    M 31:4 Payment.void - A (3)
src/reports/legacy_export.py
    F 12:0 export - F (47)
```

Which one do you refactor? `export` is more complex, but it changed 6 times. `capture` is complex *and* changed 41 times, so it's the hotspot. `models.py` changes often too, but its functions are simple, so the changes are cheap. Files near the top of **both** lists are where bugs collect, estimates slip and refactoring pays back fastest.

A third signal is **change coupling**: files that always change in the same commit but live in different modules. They share knowledge, so the boundary between them is probably in the wrong place. Drill D5.7 in `practice/U05_architecture_depth.md` runs this on one of your own repositories.

### 5.6 Getting refactoring funded — the practical question

**This is what separates people who complain about debt from people who fix it:**

> "The mistake is arguing for refactoring on aesthetic grounds. 'This code is ugly' doesn't win a prioritisation argument. What works is translating debt into the language of whoever controls priorities:
>
> - **Cost of delay**: 'this module is involved in 60% of our incidents' or 'features touching this area take three times longer.' Those are numbers you can get from your issue tracker and incident log.
> - **Risk**: 'we can't test this without production data, so every change is a gamble.'
> - **Opportunity**: 'the integration work in the roadmap needs this boundary to exist anyway; doing it now is cheaper than doing it under deadline.'
>
> And tactically: **attach refactoring to feature work rather than requesting a separate refactoring project.** A refactoring epic competes with features and loses. The Boy Scout rule (leave the code better than you found it) plus a standing allocation, maybe 20% of each sprint, is far more sustainable than asking for permission each time.
>
> That's essentially how the technical debt initiative at Bold worked. You can't stop a payment system to re-architect it, so the DDD and hexagonal boundaries were introduced incrementally, around the features that were already touching those areas."

⚠️ The percentages in this answer are examples of the *kind* of number to bring. Use your own, or say "for example".

**When a rewrite of a part is right:** the technology is no longer supported, or the behaviour is well known and covered by tests, or the part is small enough to replace in weeks. For anything larger, use the Strangler Fig (`week5_architecture/05_design_patterns.md` §4).

### 5.7 The section in one minute

- Debt costs interest only when the code changes. Complexity × change frequency finds the hotspots.
- Deliberate debt is fine if it's recorded with a trigger for repayment.
- Calculate the break-even. Speak about delay, risk and opportunity, not beauty.
- Attach the work to features that touch the same code.

---

## 6. Documenting architecture

### 6.1 The problem with most diagrams

A typical whiteboard diagram has boxes and lines. One box is a server, the next is a Python class, the third is "the cloud", and a line can mean "calls", "reads" or "belongs to". Everybody nods and everybody understands something different.

**The C4 model (Simon Brown)** fixes this with four zoom levels, like a map: country, city, street, building. One diagram shows one level only.

| Level | Shows | Audience |
|---|---|---|
| **1. System Context** | Your system as one box, its users, its external dependencies | Everyone, including non-technical people |
| **2. Container** | The parts that run: applications, databases, queues | Technical people; the most useful level |
| **3. Component** | The major building blocks inside one container | Developers of that container |
| **4. Code** | Classes; usually generated, rarely worth maintaining | Rarely needed |

⚠️ **A C4 container is not a Docker container.** It's an application or a data store that must be running for the system to work: a web API, a worker, a PostgreSQL database, a single-page app in the browser. Interviewers like to check this.

### 6.2 The artefact: levels 1 to 3

**Level 1, system context.** One question: who uses it, and what does it depend on?

```text
   [Person]                [Software system]                [External system]
   Merchant ──views──────► PAYMENTS PLATFORM ──authorizes─► Acquirer
                           Accepts, captures   & captures
   [External system]       and reports card
   Web shop ──creates────► payments ──────────notifies────► Web shop's webhook URL
              payments
```

**Level 2, containers.** The same system, opened. Each box has a name, a technology and a responsibility. Each arrow says what it does and how.

```text
  Merchant                         Web shop
     │ HTTPS                          │ HTTPS/JSON
     ▼                                ▼
┌───────────────┐  JSON   ┌──────────────────────┐ HTTPS  ┌───────────┐
│ Dashboard     │────────►│ Payments API         │───────►│ Acquirer  │
│ React, browser│         │ FastAPI              │        │ external  │
└───────────────┘         │ rules, authorization │        └───────────┘
                          └──────────┬───────────┘
                                     │ SQL: state + outbox, 1 transaction
                                     ▼
                          ┌──────────────────────┐
                          │ Database             │
                          │ PostgreSQL           │
                          └──────────▲───────────┘
                                     │ SQL: polls the outbox
                          ┌──────────┴───────────┐ HTTPS  ┌───────────────┐
                          │ Webhook worker       │───────►│ Web shop's URL│
                          │ Python process       │        │ external      │
                          └──────────────────────┘        └───────────────┘
```

A good level 2 answers the questions of a design interview: what can fail, what can be scaled alone, where the data is. Here you can see that a slow webhook target can't slow down the API, because only the worker talks to it.

**Level 3, components.** Only the Payments API, opened:

```text
HTTP routes ──► Application service ──► Payment (domain rules)
                      │
                      ├──► PaymentRepository ──► database
                      └──► AcquirerGateway   ──► acquirer
```

> "Level 2 is where most of the value is. Level 4 is almost always a waste: it goes stale immediately and the IDE shows you the same thing more accurately."

C4 also defines *supplementary* diagrams. A *dynamic* diagram shows the numbered steps of one request. A *deployment* diagram shows which containers run on which machines.

**Checklist before you show a diagram:** does it have a title with the level? Does every box have a type and a one-line responsibility? Does every arrow have a verb? Can somebody understand it without you?

### 6.3 Diagrams as code

A picture exported to a wiki in 2023 can't be corrected by the person who changes the system in 2026. **Diagrams as code** are text files in the repo. They change in the same PR as the code, and the reviewer sees the difference line by line. Common tools are Mermaid (rendered directly by GitHub), PlantUML, and Structurizr, which was made for C4. The level 2 diagram in the Structurizr language, shortened:

```text
workspace "Payments" {
  model {
    shop     = softwareSystem "Web shop"
    acquirer = softwareSystem "Acquirer"
    payments = softwareSystem "Payments Platform" {
      api    = container "Payments API" "Rules, authorization" "FastAPI"
      worker = container "Webhook worker" "Delivers events" "Python"
      db     = container "Database" "Payments, outbox" "PostgreSQL"
    }
    shop   -> api      "Creates payments" "HTTPS/JSON"
    api    -> acquirer "Authorizes, captures" "HTTPS"
    api    -> db       "Reads and writes" "SQL"
    worker -> db       "Polls the outbox" "SQL"
    worker -> shop     "Sends webhooks" "HTTPS"
  }
  views {
    systemContext payments {
      include *
      autolayout
    }
    container payments {
      include *
      autolayout
    }
  }
}
```

`include *` puts all related elements into the view, and `autolayout` positions them. Line breaks matter: one statement per line, and each closing brace on its own line. The model is written once and gives two views. Rename the API in one line, and both diagrams change.

### 6.4 The text around the diagrams

**arc42** is a free template with twelve chapters for an architecture document: goals, constraints, context, solution strategy, building blocks, runtime, deployment, cross-cutting concepts, decisions, quality requirements, risks and debt, glossary. You don't need all twelve. For one service, two pages are enough:

```text
docs/
├── ARCHITECTURE.md    1. what it does, for whom (5 lines)
│                      2. quality scenarios with numbers (§1.4)
│                      3. C4 levels 1 and 2
│                      4. one important flow, step by step
│                      5. known risks and debt (§5.3)
└── adr/               one file per decision (§2)
```

This is close to the skeleton of the lab project in `lab/02_ARCHITECTURE_AND_DEMO.md` §1.

### 6.5 The section in one minute

- C4: context, container, component, code. One level per diagram. Level 2 is the most useful.
- A C4 container is something that runs, not a Docker container.
- Label every arrow with a verb and a protocol.
- Diagrams as code, ADRs and a short architecture file live in the repo and change with the code.

---

## 7. Good development practices — the broader set

**Have opinions, not definitions, on each of these.** The table is for revision; the paragraphs below it explain the entries that lead to follow-up questions.

| Practice | The position worth holding |
|---|---|
| **Trunk-based development** | Short-lived branches (a day or two) merged to one main branch, plus feature flags. A branch that lives for weeks is not being integrated continuously. |
| **Small PRs** | A 50-line PR gets scrutiny; an 800-line PR gets a rubber stamp. |
| **Automated standards** | Style should never be a human review comment. `ruff` (lint and format) and `mypy` (types) in CI. |
| **Definition of Done** | Includes tests, docs, observability, and a rollback plan, not only "it works." |
| **Observability by default** | Structured logs with correlation IDs, RED metrics, distributed tracing. **"If a service can't be debugged in production, it isn't done."** |
| **Blameless postmortems** | Incidents are system failures. Fear suppresses reporting, and you stop learning. |
| **Feature flags** | Decouple deploy from release, but delete them; flag debt is real. |
| **Contract testing** | Cheaper and more reliable than testing all services together for every change. |
| **Reversible migrations** | Expand and contract (§4.5); each step can be rolled back alone. |
| **You build it, you run it** | On-call for your own service aligns incentives better than any process. |
| **Documentation as code** | ADRs, READMEs, diagrams in the repo, reviewed in PRs. |

**Feature flags.** A flag is a condition that is read at runtime: `if flags.enabled("new_refunds", merchant_id): ...`. *Deploy* means the code is on the servers; *release* means users get it. With a flag you can deploy on Tuesday, release to 5% of merchants on Wednesday, and switch it off in seconds if the errors increase. The cost: ten independent flags give 2¹⁰ = 1,024 combinations, and nobody tests them all. So give each flag an owner and a removal date when you create it.

**Observability.** A *structured log* is a log line with fields (JSON), so you can search for `payment_id=p1` and not only for text. A *correlation ID* is created at the first request and sent along every internal call, so that one search finds the whole story across services. *RED* means Rate (requests per second), Errors (share of failures) and Duration (percentiles): three graphs that answer "is this service healthy?". `tooling/10_observability.md` teaches all of it.

**Contract testing.** The consumer writes down which request it sends and which fields of the answer it uses. The provider runs these expectations in its own CI. If the provider removes a field that somebody uses, its own build fails before the deploy, and no environment with all services is needed. It doesn't check that the business process is right, so keep a few end-to-end tests for the most important flow.

**Blameless postmortem.** The report asks what made the mistake possible, not who made it. "Ana ran the wrong command" ends the investigation. "One command can delete production data without a confirmation" leads to a fix. Copy this outline:

```text
Title, date, duration, severity
Impact        what users noticed, with numbers
Timeline      detection, decisions and actions, with times
Causes        why it happened, why we didn't detect it earlier, why it took so long
What went well
Actions       each with an owner and a date; at least one improves detection
```

**You build it, you run it.** The team that writes the service also answers its alerts. A flaky retry then becomes *your* problem at 3 a.m., and it's fixed in the next sprint. It needs conditions: few false alarms, enough people for a fair rotation, compensation, and time to fix the causes. Without them it only moves the pain.

**Definition of Done, to copy:**

```text
[ ] Behaviour tested, including one failure case
[ ] Metrics and logs exist; an alert exists if a user would notice the failure
[ ] Migration is backward compatible; rollback is described in the PR
[ ] API documentation, and an ADR if a hard-to-reverse decision was made
[ ] Feature flag has an owner and a removal date
```

---

## 8. 🎯 The interview answers

**Q: "How do you approach designing a new system?"**

> "I start with the quality attributes rather than the components, because the attributes determine the architecture and the features mostly don't. So: what are the latency targets at p99, what's the availability requirement, what's the read/write ratio, where can we tolerate staleness and where can't we, which compliance rules apply. Ideally as numbers.
>
> Then I'd look for the bounded contexts: where does the language change, who owns which data, what changes together for the same business reason. That gives me candidate module or service boundaries that already have low coupling.
>
> Then the simplest design that satisfies the attributes, and I'd explicitly resist distributing it before there's a reason to. Then I identify the two or three decisions that are hard to reverse (data model, service boundaries, persistence choice) and spend real analysis there, writing ADRs. Everything else I'd decide quickly and correct later.
>
> And I'd want a fitness function for whatever quality matters most, so the architecture is enforced rather than merely documented."

**Q: "How do you handle disagreement about an architectural decision?"**

> "I try to move it from opinion to evidence. Usually the disagreement is really about which quality attribute matters more, and that's a question the team may not be authorised to answer alone. So surfacing it as 'we're trading consistency for latency here, who owns that call?' often resolves it faster than arguing about technology.
>
> If it's genuinely technical, I'd propose a decision procedure: a timeboxed spike, a prototype, or a written comparison against agreed criteria. Setting the criteria *before* evaluating matters, because otherwise everyone rationalises toward what they already wanted.
>
> And I'd write the ADR either way, including the rejected option and why. If I turn out to be wrong, that document is what makes the reversal cheap instead of embarrassing."

If they ask "and if you still disagree at the end?": say your concern once, clearly and in writing, then support the decision fully. Name the signal that would reopen it, for example "if relay lag is above five seconds for a week".

**Q: "How do you keep an architecture from decaying?"**

> "Make it executable. Fitness functions in CI: import-linter for the dependency rule, performance budgets, schema compatibility checks. Documented conventions decay because violating them is always the fastest path for one urgent ticket, and nobody sees it happen. A failing build is seen immediately."

**Q: "Monolith or microservices?"** Use the "say this" from §4.6: modular monolith by default, and a named reason for each extraction.

**Q: "Tell me about an architectural decision you regret."**

*Have a real one prepared.* Structure: what you chose, the assumption that turned out wrong, when you noticed, what it cost, what you'd do differently, and, best of all, **what you now ask upfront because of it.** Two mistakes to avoid: a fake weakness ("I cared too much about quality"), and blaming others for the decision. §9 has a template.

---

## 9. Today's work

About 3 hours. If you have only one hour, do task 1 for one decision, and task 5.

- [ ] **1. Write two real ADRs (70 min)** from your own experience: the hexagonal refactoring at Bold, and the vendor-agnostic middleware design at Headcount365. Use the full template from §2.2, including alternatives and negative consequences. **These become interview artifacts.** Leave out confidential names and numbers.
- [ ] **2. Quality attributes (20 min).** For a system you know, write five scenarios **with numbers** in the table format of §1.4. Where do they conflict?
- [ ] **3. Fitness function (30 min).** In a copy of `week5_architecture/refactoring_project/`, add the test from §4.2, then break the rule and watch it fail. Tomorrow's project adds `import-linter` as well.
- [ ] **4. C4 (30 min).** Draw **Level 1 and Level 2** for the payment system *without* looking at §6.2, then compare. Use the checklist at the end of §6.2.
- [ ] **5. The regret story (30 min).** Write your "architectural decision I regret" story in STAR form (Situation, Task, Action, Result). Add it to `MY_STORIES.md`, the story file you started in Week 4 (`week4_architecture/05_leadership_star.md` §3).

<details markdown="1">
<summary><strong>Task 1: starting points and a quality check</strong></summary>

The facts are yours, so these are questions, not text to copy.

*Hexagonal refactoring.* Context: which change was slow or risky, and how did you notice? Which rules could not be tested without infrastructure? Why was a stop of feature work impossible? Alternatives that a reviewer will expect: leave it as it is; a full rewrite; only a service layer without ports. Negative consequences to be honest about: mapping code between rows and domain objects, more files per feature, a mix of two styles during the transition, time for the team to learn it.

*Vendor-agnostic middleware.* Context: how many external APIs, and what differed between them (models, authentication, limits)? Alternatives: call each vendor directly from the product; buy an integration platform; one shared library in place of a service. Negative consequences: a common model hides vendor-specific features, one more system to operate, and a new vendor can force a change of the common model.

*Check your ADR:* Can a stranger understand the problem from the context alone? Is there a sentence that begins with "We"? Are there at least two honest negative consequences? Would the supporter of a rejected option say that you described it fairly?

</details>

<details markdown="1">
<summary><strong>Task 2: model answer</strong></summary>

Compare with the table in §1.4. Its conflicts are: Q3 against Q1, because a synchronous standby adds a round trip to every commit; Q2 against Q3, because an automatic failover to a standby that is behind would lose data; and Q4 against cost, because reading everything from the primary would satisfy it easily but uses capacity that writes need. The resolution written as a sentence: "We accept a few milliseconds more on each capture so that no confirmed capture is lost, and we accept five seconds of delay in the dashboard so that reports never slow down captures."

</details>

<details markdown="1">
<summary><strong>Task 3: steps and expected result</strong></summary>

```bash
cp -r week5_architecture/refactoring_project /tmp/arch-lab     # from the root of this repo
cd /tmp/arch-lab
# save the code of §4.2 as tests/test_architecture.py
uv run --extra dev pytest -q                                   # expected: 19 passed
echo "import boto3" >> src/domain/model/payment.py
uv run --extra dev pytest -q tests/test_architecture.py        # expected: 1 failed
```

`--extra dev` installs the optional dependency group `dev` from `pyproject.toml`, which contains pytest. Run only the architecture test at the end: the full suite would stop earlier with `ModuleNotFoundError`, because boto3 isn't installed. The architecture test still works, since it reads the file and doesn't import it. If the last command passes, check that you run it from `/tmp/arch-lab`: the path `src/domain` is relative, and an empty folder has no violations. *Conclusion:* a rule that took a sentence to write is now checked on each commit.

</details>

<details markdown="1">
<summary><strong>Task 5: a template with an invented example</strong></summary>

| Part | Example (invented; replace all of it) |
|---|---|
| Choice | "I put notifications in a separate service from the start." |
| Assumption | "I assumed that a second product would use it within months." |
| Noticed | "After half a year there was still one user, and each new notification needed two deployments." |
| Cost | "About a day per feature, and one incident caused by a version mismatch." |
| Repair | "We merged it back as a module with the same interface." |
| Now | "I ask: who is the second user, and when do they start? Without a name and a date it stays a module." |

The last line is the reason the interviewer asked. Practise it until it takes under 90 seconds.

</details>

---

## 10. Self-check

1. Why do quality attributes drive architecture more than features?
2. Name six quality attributes and the design choice each drives.
3. Why p99 rather than average? What does tail latency do in a fan-out system?
4. What are the sections of an ADR? Which two are most valuable and why?
5. Why are ADRs immutable?
6. What's the reversibility heuristic, and why does it matter?
7. What is a fitness function? Give three concrete examples.
8. Why does documented-but-unenforced architecture decay?
9. Fowler's technical debt quadrant — name all four and which is healthy.
10. How do you get refactoring prioritised? Name three framings.
11. Why attach refactoring to feature work rather than requesting a project?
12. What are the four C4 levels? Which is most useful and which is usually wasted?
13. What does "you build it, you run it" change?
14. What is a modular monolith, which rules keep it modular, and when do you extract a service?
15. How do you decide which debt to repay first?

<details markdown="1">
<summary><strong>Answers</strong></summary>

**1.** The same features can be served by one server or by a redundant system in several zones. The difference comes from how fast, how available, how safe and how changeable it must be.

**2.** For example: latency (caches, indexes, fewer remote calls), availability (redundancy, failover), consistency (read from the primary or a replica), durability (synchronous replication), scalability (stateless services, partitioning), maintainability (module boundaries, ports).

**3.** The average hides the slow requests and may describe no real user. With fan-out, a request waits for its slowest call. With ten calls that are each slow 1% of the time, 1 − 0.99¹⁰ ≈ 9.6% of requests are slow; with a hundred calls, about 63%.

**4.** Title, status, context, decision, consequences, alternatives. The most valuable are the alternatives, because they stop repeated discussions, and the negative consequences, because they show the real price.

**5.** They record what was known and decided at that time. If you edit them, the reasoning is lost. A new ADR supersedes the old one, and only the old one's status line changes.

**6.** Spend analysis in proportion to the cost of undoing. Library choices and internal boundaries: decide fast. Shard keys, public APIs, stored data, service boundaries: analyse and write an ADR. Treating all decisions the same makes you either slow or stuck.

**7.** An automated test of an architectural property. Examples: an `import-linter` contract for the dependency rule, a load test with a p99 budget, an API schema comparison that fails on a breaking change.

**8.** Because breaking the rule is the fastest way to finish an urgent ticket, nothing signals it, and the next person copies the violation as an example.

**9.** Reckless-deliberate, reckless-inadvertent, prudent-deliberate, prudent-inadvertent. Prudent-deliberate is legitimate if it's recorded with a repayment trigger. Prudent-inadvertent is healthy and unavoidable: you learned.

**10.** Cost of delay (incidents, slower features), risk (untestable changes), opportunity (the roadmap needs this boundary anyway).

**11.** A separate project competes with features and usually loses. Attached work improves the code that is being changed, which is where the interest is paid, and each step is small.

**12.** Context, container, component, code. Container is the most useful: it shows what runs, what can fail and how the parts communicate. Code diagrams are usually wasted, because they are outdated at once and the IDE shows the same.

**13.** The people who can fix the cause feel the pain. Reliability, alerts and logs become part of the work and not somebody else's problem. It needs a fair rotation and time for fixes.

**14.** One deployable application with enforced internal boundaries. Import only the public interface; one owner per table; events for information; no cycles; contracts in CI. Extract when a module has a different scaling, team, isolation or release need that you can name.

**15.** Hotspots first: files that are both complex and often changed. Estimate the interest per month, compare it with the repayment cost, and prefer the ones on the path of the next features. Complex code that nobody touches can wait.

</details>

**Tomorrow: the hands-on refactoring project — your portfolio artifact.**
