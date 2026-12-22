# Day 25 — SDLC and Methodologies

> **Scored 1/4** with the exact note: *"The candidate has experience with Scrum and kanban. **No tested their knowledge about Waterfall.**"*
>
> That's the cheapest point on the entire scorecard. They scored you 1/4 largely because one box went unticked. **Half an hour of reading closes it.** The rest of today is about having opinions rather than definitions, which is what actually moves the score.

---

## 1. Waterfall — the unticked box

**Sequential, phase-gated. Each phase completes and is signed off before the next begins.**

```
Requirements → Design → Implementation → Verification → Maintenance
```

**Origin note that earns credit:** Winston Royce's 1970 paper is universally cited as the origin of Waterfall — **and Royce actually presented the pure sequential model as flawed**, arguing for iteration and prototyping. The industry adopted the diagram and skipped the critique. Knowing that is a genuinely good detail.

**Characteristics:** heavy upfront documentation · fixed scope, schedule, and cost · **change is expensive by design** · testing concentrated at the end · clear contractual milestones.

**When Waterfall is legitimately the right choice — this is what they're actually testing.** Anyone can say "Waterfall bad":

| Context | Why |
|---|---|
| **Regulatory / safety-critical** | Medical devices, avionics, nuclear. Regulators require design documents approved *before* implementation. DO-178C and IEC 62304 essentially mandate it. |
| **Fixed-price government contracts** | The contract *is* the requirements document. Scope change means a contract amendment. |
| **Hardware-coupled projects** | You can't iterate a manufactured PCB every two weeks. |
| **Genuinely stable, well-understood requirements** | Porting a system with known behaviour; a compliance-driven migration. |
| **Physical construction** | The metaphor's origin — you don't iterate a bridge's foundation. |

> 🎯 **The answer:** "Waterfall is sequential and phase-gated — requirements, design, build, test, maintain, each signed off before the next. Its reputation is poor because it's a bad fit for software where requirements are uncertain, which is most software: you find out you built the wrong thing at the very end, when change is most expensive.
>
> But it's the correct choice when requirements genuinely can't change and the cost of being wrong is catastrophic — regulated medical or aviation software, where a certifier requires an approved design document before any code is written, or a fixed-price contract where the specification is a legal artefact. In those contexts 'we'll discover the requirements as we go' isn't agility, it's non-compliance.
>
> Most real organisations run something in between anyway. **V-Model** is Waterfall with each phase paired to a corresponding test level — requirements to acceptance tests, design to integration tests — which is common in regulated automotive. And plenty of 'agile' teams do a substantial upfront design phase and then iterate, which is a hybrid whether they call it that or not."

**That answer is worth a full band on its own,** because it demonstrates judgement rather than fashion.

---

## 2. Agile — the framework you already have

**The four values (Manifesto):** individuals and interactions **over** processes and tools · working software **over** comprehensive documentation · customer collaboration **over** contract negotiation · responding to change **over** following a plan. *"That is, while there is value in the items on the right, we value the items on the left more"* — **the right-hand items still have value.** Quoting that clause correctly is a nice touch.

### Scrum

| Element | Detail |
|---|---|
| **Roles** | Product Owner (what and why, owns the backlog) · Scrum Master (process, removes impediments) · Developers |
| **Events** | Sprint (1–4 weeks) · Sprint Planning · Daily Scrum (the 15-minute stand-up) · Sprint Review (demo to stakeholders) · **Retrospective** (improve the process) |
| **Artifacts** | Product Backlog · Sprint Backlog · Increment |
| **Commitments** | Product Goal · Sprint Goal · **Definition of Done** |

**Estimation:** story points (relative complexity, not hours) · planning poker · velocity (**a capacity-planning tool, never a performance metric** — say this; using velocity to compare teams is a classic anti-pattern that produces point inflation).

### Kanban

| | Scrum | Kanban |
|---|---|---|
| Cadence | Time-boxed sprints | Continuous flow |
| Commitment | Sprint backlog | None — pull when capacity frees |
| Core mechanism | Sprint planning | **WIP limits** |
| Key metric | Velocity | **Cycle time, lead time, throughput** |
| Change mid-cycle | Discouraged | Fine |
| Roles | Prescribed | None prescribed |

> **The insight to offer:** "The heart of Kanban is the **WIP limit**, and it's counterintuitive: limiting work in progress makes you *faster*, because Little's Law says cycle time equals WIP divided by throughput. High WIP means everything is in flight and nothing is finished, plus you pay context-switching cost on every item. Scrum gets a similar effect indirectly through the sprint boundary. I'd use Scrum where the work is plannable in batches and there's value in a regular stakeholder demo, and Kanban where work arrives unpredictably — support, on-call, platform teams. Most teams I've worked on are honestly Scrumban."

### Estimating like a senior

Interviewers ask "how do you estimate?" to see whether you understand uncertainty. The habits that work:

- **Estimate in ranges, not points.** "Likely 3 days, between 2 and 6" communicates the risk; "3 days" hides it. A three-point estimate (best / likely / worst) gives a planning figure of roughly (best + 4 × likely + worst) / 6.
- **Break work down until pieces are ≤ 1–2 days.** Big items are where estimates go wrong; the act of splitting finds the unknowns.
- **Name the unknowns and spike them.** "Integrating with the acquirer's sandbox" is unknowable until someone tries it — a time-boxed spike turns it into an estimate.
- **Track your own ratio.** Compare actual to estimate over time; most engineers are consistently optimistic by a factor they can measure and correct (drill D4.7).
- **Separate estimate from commitment.** The estimate is what you believe; the commitment is what the team agrees to deliver, with buffer for the risk you named.

**Also know:** SAFe / LeSS (scaling — usually mentioned with skepticism), XP (pair programming, TDD, CI, small releases — **XP is where most modern engineering practice actually came from**), Lean, and DevOps as a culture rather than a role.

---

## 3. The SDLC, end to end

```
Requirements → Design → Implementation → Testing → Deployment → Maintenance
     ↑                                                              │
     └──────────────── feedback ────────────────────────────────────┘
```

**Their checklist row was: Software Development Methodology · Code Review · Release Strategy · Code Standards · Continuous Integration.** Days 18 and 24 covered the last four. Have these ready as *practices you advocate*, not definitions:

- **Definition of Ready / Definition of Done** — the two that prevent most process dysfunction. A story that isn't Ready shouldn't enter a sprint; one that isn't Done shouldn't be claimed complete.
- **Code review** — small PRs, automated style, blocking vs non-blocking comments distinguished explicitly (Day 18).
- **Standards** — enforced by tooling, never by review comments.
- **Trunk-based development + feature flags** as the CI-native branching model.
- **Blameless postmortems** — an incident is a systems failure, not a person's failure. If people fear blame, you stop learning about incidents.
- **DORA metrics** — the classic four: deployment frequency, lead time for changes, change failure rate, and time to restore (renamed **failed deployment recovery time** in 2023, now counting only failures caused by a deployment). Current DORA reports add a fifth, **deployment rework rate** (unplanned deployments made to fix production problems), and group them as **throughput** (frequency, lead time, recovery time) and **instability** (change failure rate, rework rate). **Naming these is a strong signal** because they're the empirically-validated ones — and the research finding is that throughput and stability *correlate positively*, contradicting the intuition that you trade one for the other.

---

## 4. 🎯 The answers

**Q: "What methodologies have you worked with?"**

> "Mostly Scrum and Kanban in practice. At Bold we run two-week sprints with bi-weekly on-call rotation, so there's a Kanban-like flow for support work alongside the sprint commitment — which is a common hybrid.
>
> The distinction I care about is that Scrum batches work into a time-box and Kanban optimises continuous flow through WIP limits. Sprints are useful when there's value in a regular demo and plannable batches. Kanban fits unpredictable arrival — support, platform work, incident response — because a sprint commitment is meaningless when half your capacity is reactive.
>
> I've also worked in more Waterfall-adjacent contexts where the design was fixed upfront. That's appropriate when requirements genuinely can't change — regulated environments, fixed-price contracts — and inappropriate when you're discovering the product as you build it, which is most software.
>
> Honestly, what matters more to me than the framework is whether the feedback loops are short: is the retrospective producing actual changes, is the build fast enough that people run it, can we deploy on a Friday. Those predict outcomes better than which ceremony you run."

**Q: "How do you handle changing requirements mid-sprint?"**
> "Depends on urgency and origin. A genuine production issue displaces sprint work — that's what the sprint goal is for, deciding what's negotiable. A new feature request goes to the backlog and gets prioritised in the next planning. The thing I'd push back on is silently absorbing scope, because that's how a team's velocity becomes meaningless and how the sprint goal quietly stops meaning anything. If we're changing the sprint, I want it visible and decided, not accumulated.

**Q: "What makes a retrospective useful?"**
> "That it produces a small number of concrete, owned actions and that the previous retro's actions get reviewed. A retro that generates a list nobody follows up on trains people that it's theatre, and attendance quality drops. I'd rather leave with one change that actually happens than eight that don't."

---

## 5. Self-check

1. Describe Waterfall's phases. Who was Royce and what did he actually argue?
2. Give three contexts where Waterfall is the correct choice, with reasons.
3. What is the V-Model?
4. State the four Agile values *including* the qualifying clause.
5. Scrum roles, events, artifacts.
6. Scrum vs Kanban — four differences.
7. What does a WIP limit accomplish, and what law explains it?
8. Why is velocity a bad performance metric?
9. Definition of Ready vs Definition of Done.
10. Name the DORA metrics (the classic four and the fifth), and the counterintuitive finding about them.
11. Why blameless postmortems?
12. How do you estimate a piece of work whose biggest part is unknown?

**Tomorrow: leadership and behavioural — where you're leaving the most points on the table.**
