# Day 34 — Architecture Practices and Strategy

> Patterns and principles are the *what*. This is the *how* — how you make architectural decisions, defend them, document them, and stop them decaying. **This is the material that reads as "senior" rather than "knows the theory,"** and it's the weakest area for most candidates because it's learned on the job rather than from books.

---

## 1. Architecture is about quality attributes, not features

**The reframe that changes how you answer design questions:**

> **Functional requirements tell you what to build. Quality attributes (non-functional requirements) determine the architecture.**

Two systems with identical features but different availability targets have completely different architectures. **So the first thing to establish in any design conversation is which qualities matter and to what degree.**

| Attribute | The question to ask | What it drives |
|---|---|---|
| **Performance / latency** | p50, p95, **p99**? | Caching, indexing, async, data locality |
| **Scalability** | Current and projected load? Read/write ratio? | Stateless services, partitioning, queues |
| **Availability** | 99.9% (8.8 h/yr) or 99.99% (53 min/yr)? | Redundancy, multi-AZ, failover, degradation |
| **Consistency** | Can a user see stale data? For how long? | CAP/PACELC choice, replication mode |
| **Durability** | Can we lose the last second of writes? | Sync vs async replication |
| **Security** | Threat model? Compliance regime? | AuthN/Z, encryption, network isolation, audit |
| **Maintainability** | How often does this change? By how many teams? | Modularity, coupling, test strategy |
| **Observability** | How do we know it's broken? | Metrics, tracing, structured logs |
| **Cost** | Budget per transaction? | Instance sizing, storage class, serverless vs provisioned |
| **Time to market** | Is speed the actual constraint? | Buy vs build; accept debt deliberately |

> 🎯 **Say this in a design round and it changes the conversation:** "Before I design anything I'd want the quality attributes quantified, because they conflict and the architecture is essentially a record of how you resolved the conflicts. 'Highly available' and 'strongly consistent' pull in opposite directions during a partition — that's CAP. 'Fast' and 'cheap' conflict. So the useful question isn't 'is this a good architecture' but 'which qualities did we prioritise and what did we accept in exchange.'
>
> And I'd want them as *numbers*. 'Low latency' is unactionable. 'p99 under 200ms for authorization, and we can tolerate 2 seconds for settlement reporting' tells me exactly where to spend."

**The p99 point is worth making explicitly:** "I look at p99 rather than average, because averages hide the experience of the users who are having a bad time. And in a system where one request fans out to ten services, a p99 in each service means most requests hit at least one slow path — tail latency compounds."

---

## 2. Architecture Decision Records (ADRs)

**A short document capturing one significant decision, its context, and its consequences. Stored in the repo, in version control, alongside the code.**

```markdown
# ADR-014: Use the Outbox pattern for payment event publication

## Status
Accepted — 2026-03-12  (supersedes ADR-009)

## Context
Payment state changes must be reflected in webhook notifications to B2B clients.
Currently the application writes to Postgres and then publishes to SNS as two
separate operations. In the last quarter we had 3 incidents where a crash between
the two left a captured payment with no notification sent, requiring manual
reconciliation. We cannot use a distributed transaction across Postgres and SNS,
and 2PC would block on coordinator failure.

## Decision
Write domain events to an `outbox` table in the same local transaction as the
aggregate state change. A separate relay process polls the outbox and publishes
to SNS, marking rows as published.

## Consequences
### Positive
- State change and event publication can no longer diverge — one ACID transaction.
- Publication becomes at-least-once, which consumers already tolerate (idempotent).
- The outbox table is an audit trail of what we intended to publish.

### Negative
- Added publication latency (polling interval, currently 500ms).
- A new process to operate and monitor; relay lag needs an alarm.
- Outbox table growth requires a retention/cleanup job.

### Neutral
- Consumers must remain idempotent. Already true.

## Alternatives considered
- **Publish-then-write**: rejected — announces state that may not persist.
- **2PC across Postgres and SNS**: rejected — SNS has no XA support, and 2PC
  blocks participants if the coordinator dies.
- **CDC via Debezium on the WAL**: viable and lower latency, rejected for now
  due to operational cost of running Kafka Connect. Revisit if latency matters.
```

**Why ADRs matter — the argument to make:**

> "The most expensive thing in a long-lived codebase is a decision nobody can explain. Someone finds an odd-looking constraint, assumes it's legacy cruft, removes it, and reintroduces the incident it was preventing. ADRs make the *reasoning* durable, not just the outcome.
>
> Three things I'd emphasise about the format. **They're immutable** — you don't edit an accepted ADR, you write a new one that supersedes it, so the history of thinking is preserved. **The 'alternatives considered' section is the most valuable part**, because it stops the same rejected option being re-proposed every six months. And **the negative consequences section is non-negotiable** — an ADR with only benefits is marketing, not engineering, and it teaches the team that decisions are costless.
>
> They live in the repo so they're versioned with the code and reviewed in the same PR as the change they describe."

**Status lifecycle:** Proposed → Accepted → Deprecated → Superseded by ADR-NNN.

---

## 3. Making and defending trade-offs

**Every architectural answer should end in a trade-off.** The structure:

> *"I'd choose X. That gives us A and B. The cost is C, which I'm accepting because D. If [assumption] turned out to be false, I'd revisit and go with Y instead."*

That last clause — **naming the assumption that would change your mind** — is the strongest thing you can do in a design conversation. It shows the decision is reasoned rather than habitual.

### Reversibility — the single most useful decision heuristic

> "I classify decisions by how expensive they are to undo, and spend my time accordingly.
>
> **Reversible decisions** — a library choice, an internal module boundary, a caching strategy — I'd make quickly and correct later. The cost of being wrong is one refactor, and the cost of deliberating is delay on everything downstream.
>
> **Hard-to-reverse decisions** — a shard key, a public API contract, a data model, a service boundary, a persistence engine — deserve real analysis, a written ADR, and broad agreement. Getting a shard key wrong is a migration project, not a refactor.
>
> The failure I've seen most is treating these the same: teams that agonise over every decision move too slowly, and teams that move fast on everything eventually hit a wall they can't refactor past. Bezos called these one-way and two-way doors, and I find the framing genuinely useful in practice — the first question I ask about a decision is which kind it is."

### Architecture as a set of constraints

> "A useful definition I keep coming back to: architecture is the set of decisions that are expensive to change, and the job of an architect is partly to **make fewer things expensive to change.** A well-placed port means swapping a database is cheap. A bounded context means a service can be rewritten without coordination. So a lot of architectural work is preserving optionality rather than making choices."

---

## 4. Evolutionary architecture and fitness functions

**The idea (Ford, Parsons, Kua):** you cannot design the right architecture upfront because requirements change. So design for *guided change* instead — and make the guidance automated.

**A fitness function is an automated test for an architectural characteristic.** Architecture that isn't tested decays, exactly like untested code.

| Characteristic | Fitness function |
|---|---|
| Layering / dependency rule | `import-linter` contract in CI (Day 31) |
| Coupling | Fail the build if a module's afferent coupling exceeds a threshold |
| Performance | Load test in CI; fail if p99 regresses beyond a budget |
| Security | `bandit`, `pip-audit`, Trivy — fail on HIGH/CRITICAL |
| No cyclic dependencies | `pydeps` / import-linter independence contract |
| API compatibility | Schema diff against the published contract; fail on breaking change |
| Resilience | Chaos experiment on a schedule |
| Cost | Alarm on cost-per-transaction drift |

> 🎯 **This is one of the highest-value things you can say in an architecture interview:**
>
> "The problem with architecture is that it's usually a document, and documents don't fail the build. Every convention I've seen written in a wiki was violated within months — not out of malice, but because the violation was the fastest path for one urgent ticket, and nobody noticed.
>
> So I try to make architectural rules *executable*. The dependency rule becomes an `import-linter` contract that fails CI if the domain imports infrastructure. A latency budget becomes a load test with a threshold. That converts architecture from something you hope people remember into something the build enforces. It's a small practice that changes outcomes more than any diagram, because it makes the architecture's decay visible on the day it starts."

---

## 5. Technical debt — strategy, not complaint

**Fowler's quadrant** — the distinction that makes the conversation productive:

| | **Reckless** | **Prudent** |
|---|---|---|
| **Deliberate** | "We don't have time for design" | **"We'll ship now and refactor after launch"** — legitimate |
| **Inadvertent** | "What's layering?" | **"Now we know how we should have done it"** — unavoidable, and healthy |

> "The framing I use is that **deliberate, documented, planned debt is a financing decision** — you're borrowing time against future capacity, and that's often correct when time-to-market is the binding constraint. What makes it debt rather than damage is that it's *chosen*, *recorded*, and has a *repayment plan*. An undocumented shortcut isn't debt, it's just a defect nobody has found yet.
>
> Prudent-inadvertent is the most interesting quadrant, and it's the honest state of most good systems — you only learn the right design by building the wrong one first. That's not failure, it's how learning shows up in code."

### Finding the debt that matters — hotspots

Not all messy code is worth fixing: a horrible module nobody touches costs nothing. The debt that hurts is **complex code that changes often**. Two cheap measurements find it (Adam Tornhill's *hotspot* analysis):

```bash
# churn: how often each file changed in the last year
git log --since="12 months ago" --format= --name-only | grep '\.py$' | sort | uniq -c | sort -rn | head -20
# complexity: cyclomatic complexity per function (A = simple … F = very complex)
radon cc -s -a src/
```

Files near the top of **both** lists are the hotspots — where bugs cluster, estimates slip and refactoring pays back fastest. A third signal is **change coupling**: files that always change together in the same commits but live in different modules reveal a boundary in the wrong place. Drill D5.7 runs this on one of your own repositories.

### Getting refactoring funded — the practical question

**This is what separates people who complain about debt from people who fix it:**

> "The mistake is arguing for refactoring on aesthetic grounds — 'this code is ugly' has never won a prioritisation argument. What works is translating debt into the language of whoever controls priorities:
>
> - **Cost of delay** — 'this module is involved in 60% of our incidents' or 'features touching this area take three times longer to estimate.' Those are numbers you can get from your issue tracker and incident log.
> - **Risk** — 'we can't test this without production data, so every change is a gamble.'
> - **Opportunity** — 'the integration work in the roadmap needs this boundary to exist anyway; doing it now is cheaper than doing it under deadline.'
>
> And tactically: **attach refactoring to feature work rather than requesting a separate refactoring project.** A refactoring epic competes with features and loses. The Boy Scout rule — leave the code better than you found it — plus a standing allocation, maybe 20% of each sprint, is far more sustainable than asking for permission each time.
>
> That's essentially how the technical debt initiative at Bold worked. You can't stop a payment system to re-architect it, so the DDD and hexagonal boundaries were introduced incrementally, around the features that were already touching those areas."

---

## 6. Documenting architecture

**The C4 model (Simon Brown)** — four zoom levels, and knowing the names is a signal:

| Level | Shows | Audience |
|---|---|---|
| **1. System Context** | Your system, its users, its external dependencies | Everyone, including non-technical |
| **2. Container** | Deployable units — services, databases, queues | Technical, most useful level |
| **3. Component** | Major components inside one container | Developers on that service |
| **4. Code** | Classes — usually generated, rarely worth maintaining | Rarely needed |

> "Level 2 is where most of the value is. Level 4 is almost always a waste — it goes stale immediately and the IDE shows you the same thing more accurately."

**Also worth naming:** the **arc42** template, **`docs/adr/`** in-repo, **diagrams-as-code** (Mermaid, Structurizr, PlantUML) so diagrams live in version control and are diffable in a PR rather than rotting in a wiki as a PNG someone exported in 2023.

---

## 7. Good development practices — the broader set

**Have opinions, not definitions, on each of these:**

| Practice | The position worth holding |
|---|---|
| **Trunk-based development** | Short-lived branches + feature flags. Long branches defeat CI by definition. |
| **Small PRs** | A 400-line PR gets a rubber stamp; a 50-line PR gets scrutiny. Size is the main determinant of review quality. |
| **Automated standards** | Style should never be a human review comment. `ruff` + `mypy` in CI. |
| **Definition of Done** | Includes tests, docs, observability, and rollback plan — not just "it works." |
| **Observability by default** | Structured logs with correlation IDs, RED metrics (Rate, Errors, Duration), distributed tracing. **"If a service can't be debugged in production, it isn't done."** |
| **Blameless postmortems** | Incidents are systems failures. Fear suppresses reporting, and you stop learning. |
| **Feature flags** | Decouple deploy from release — but delete them; flag debt is real. |
| **Contract testing** | Cheaper and more reliable than cross-service E2E. |
| **Reversible migrations** | Expand/contract; every step independently rollback-able. |
| **You build it, you run it** | On-call for your own service aligns incentives better than any process. |
| **Documentation as code** | ADRs, READMEs, diagrams in the repo, reviewed in PRs. |

---

## 8. 🎯 The interview answers

**Q: "How do you approach designing a new system?"**

> "I start with the quality attributes rather than the components, because the attributes determine the architecture and the features mostly don't. So: what are the latency targets at p99, what's the availability requirement, what's the read/write ratio, where can we tolerate staleness and where can't we, what's the compliance regime. Ideally as numbers.
>
> Then I'd look for the bounded contexts — where does the language change, who owns which data, what changes together for the same business reason. That gives me candidate module or service boundaries that already have low coupling.
>
> Then the simplest design that satisfies the attributes, and I'd explicitly resist distributing it before there's a reason to. Then identify the two or three decisions that are hard to reverse — data model, service boundaries, persistence choice — and spend real analysis there, writing ADRs. Everything else I'd decide quickly and correct later.
>
> And I'd want a fitness function for whatever quality matters most, so the architecture is enforced rather than merely documented."

**Q: "How do you handle disagreement about an architectural decision?"**
> "I try to move it from opinion to evidence. Usually the disagreement is really about which quality attribute matters more, and that's a question the team may not be authorised to answer alone — so surfacing it as 'we're trading consistency for latency here, who owns that call?' often resolves it faster than arguing about technology.
>
> If it's genuinely technical, I'd propose a decision procedure: a timeboxed spike, a prototype, or a written comparison against agreed criteria. Setting the criteria *before* evaluating matters, because otherwise everyone rationalises toward what they already wanted.
>
> And I'd write the ADR either way, including the rejected option and why. If I turn out to be wrong, that document is what makes the reversal cheap instead of embarrassing."

**Q: "How do you keep an architecture from decaying?"**
> "Make it executable. Fitness functions in CI — import-linter for the dependency rule, performance budgets, schema compatibility checks. Documented conventions decay because violating them is always the fastest path for one urgent ticket, and nobody sees it happen. A failing build is seen immediately."

**Q: "Tell me about an architectural decision you regret."**
> *Have a real one prepared.* Structure: what you chose, the assumption that turned out wrong, when you noticed, what it cost, what you'd do differently, and — best of all — **what you now ask upfront because of it.**

---

## 9. Today's work

- [ ] **Write two real ADRs** from your own experience — the hexagonal refactoring at Bold, and the vendor-agnostic middleware design at Headcount365. Use the full template including alternatives and negative consequences. **These become interview artifacts.**
- [ ] For a system you know, list the quality attributes **with numbers**. Where do they conflict?
- [ ] Add a fitness function to yesterday's project: `import-linter` in CI, and a test asserting the domain package imports nothing external.
- [ ] Draw the **C4 Level 1 and Level 2** for the payment system.
- [ ] Write your "architectural decision I regret" story in STAR form. Add it to `MY_STORIES.md`.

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

**Tomorrow: the hands-on refactoring project — your portfolio artifact.**
