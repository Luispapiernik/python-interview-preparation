# Day 25 — SDLC and Methodologies

> **Scored 1/4** with the exact note: *"The candidate has experience with Scrum and kanban. **No tested their knowledge about Waterfall.**"*
>
> That's the cheapest point on the entire scorecard. They scored you 1/4 largely because one box went unticked. **Half an hour of reading closes it.** The rest of today is about having opinions rather than definitions, which is what actually moves the score.

---

## 1. Waterfall — the unticked box

### 1.1 What the team really does

**Sequential, phase-gated. Each phase completes and is signed off before the next begins.**

```text
Requirements → Design → Implementation → Verification → Maintenance
```

A **phase gate** is a formal decision point: a named person checks the phase's documents and signs, and only then does the next phase start. Imagine a one-year project for a new settlement system (the software that pays merchants their money):

| Phase | Months | What people do | What must be signed |
|---|---|---|---|
| Requirements | 1–2 | Analysts interview the finance team and write every rule down | Requirements specification |
| Design | 3–4 | Architects define components, tables and interfaces | Design document |
| Implementation | 5–8 | Developers build what the design says | Code complete |
| Verification | 9–11 | A test team checks the system against the requirements | Test report |
| Maintenance | 12+ | Operations runs it; defects are fixed | Change requests |

**Characteristics:** heavy documentation at the start, fixed scope, schedule and cost, testing concentrated at the end, and clear contractual milestones. **Change is expensive by design:** a new wish in month 7 needs a *change request*, a formal document with cost and impact, because the requirements, the design and part of the code must all be reopened.

### 1.2 Why it fails for most software

In month 10, the finance team sees the system for the first time and says: "We settle per shop, not per company." The sentence in the requirements was correct, but both sides understood it differently. The mistake was made in month 1 and found in month 10. Design, code and tests were built on it.

That is the core weakness: **feedback arrives at the end, when a change costs most**. It isn't about lazy people or too many documents. The model works only if you can know the requirements completely before you build, and for most products you can't. Users discover what they want by using something.

### 1.3 Origin note that earns credit

Winston Royce's 1970 paper *Managing the Development of Large Software Systems* is usually cited as the origin of Waterfall. **Royce actually presented the pure sequential model as risky**, because testing at the end finds problems that force a redesign. He argued for a preliminary design, for doing the job twice when it is new (a pilot version first), and for involving the customer. He never used the word "waterfall". The industry adopted the diagram and skipped the critique.

### 1.4 When Waterfall is legitimately the right choice

**This is what they're actually testing.** Anyone can say "Waterfall bad":

| Context | Why a sequential plan fits |
|---|---|
| **Safety-critical, regulated** | Medical devices, avionics. You must prove to an authority that every requirement was designed, built and tested. Phases with approved documents make that evidence natural to produce. |
| **Fixed-price contracts, many of them public** | The contract *is* the requirements document. A scope change is a contract amendment. |
| **Hardware-coupled projects** | You can't make a new version of a manufactured circuit board every two weeks. |
| **Stable, well-understood requirements** | Porting a system with known behaviour; a migration defined by a law. |
| **Physical construction** | You don't iterate a bridge's foundation. |

⚠️ **A precise point about regulation.** People say "the regulator requires Waterfall". That is too strong. IEC 62304, the standard for medical device software, defines activities and evidence and leaves the life-cycle model open. DO-178C, the guidance for airborne software, is likewise about objectives and evidence. Teams do work iteratively under both. What you can't do is skip the documents, the approvals and the **traceability**: a link from each requirement to its design, its code and its test.

### 1.5 The V-Model

The **V-Model** is Waterfall folded in the middle, so that each design phase is paired with the test level that checks it:

```text
Requirements ───────────────────────> Acceptance tests
    System design ──────────────> System tests
        Component design ───> Integration tests
            Unit design ─> Unit tests
                    Code
```

Read it from left to right: down the left side you specify, up the right side you verify. The gain is that each test level is *planned* when its specification is written, not months later. When you write "a refund never exceeds the captured amount", you also write how you will prove it. The V-Model is common in automotive and medical software.

### 1.6 The answer

> 🎯 **The answer:** "Waterfall is sequential and phase-gated: requirements, design, build, test, maintain, each signed off before the next. Its reputation is poor because it's a bad fit for software where requirements are uncertain, which is most software: you find out you built the wrong thing at the very end, when change is most expensive.
>
> But it's a reasonable choice when requirements are stable and the cost of being wrong is very high: medical or aviation software, where you owe an authority evidence for every requirement, or a fixed-price contract, where the specification is a legal document. In those contexts 'we'll discover the requirements as we go' isn't agility, it's a compliance problem.
>
> Most real organisations run something in between anyway. The **V-Model** is Waterfall with each phase paired to a test level: requirements to acceptance tests, system design to system tests, component design to integration tests. And plenty of 'agile' teams do a substantial design phase first and then iterate, which is a hybrid whether they call it that or not."

**That answer is worth a full band on its own,** because it demonstrates judgement rather than fashion.

---

## 2. Agile — the framework you already have

### 2.1 The idea: shorten the distance to feedback

Agile answers the problem of §1.2. If you can't know everything at the start, build a small usable piece, show it, and correct the plan. In the settlement project, the finance team would see one merchant's settlement in week 3, and "per shop, not per company" would cost two days instead of three months.

**The four values** come from the Agile Manifesto (2001):

- individuals and interactions **over** processes and tools
- working software **over** comprehensive documentation
- customer collaboration **over** contract negotiation
- responding to change **over** following a plan

The manifesto then adds that there *is* value in the items on the right, but the items on the left are valued more. **So the right-hand items still have value.** Mentioning that clause is a nice touch, because "we're agile, so we don't document" is the most common misreading.

Agile itself is only values and principles. Scrum, Kanban and XP are concrete ways of working that follow them.

### 2.2 Scrum: two weeks in a team

**Scrum** cuts time into fixed periods called **sprints**, of one month or less; two weeks is common. Here is one sprint of a payments team:

- **Before:** the **Product Owner**, the person accountable for the product's value, keeps the **Product Backlog**: one ordered list of everything that might be done. "Partial refunds" is on top.
- **Monday, Sprint Planning.** The team agrees *why* this sprint matters and writes a **Sprint Goal**: "Merchants can refund part of a payment through the API". Then the developers choose items they believe fit, and split them into small tasks. Goal, items and plan together are the **Sprint Backlog**.
- **Every day, Daily Scrum, 15 minutes.** The developers check progress toward the goal and adjust the day's plan. "The acquirer sandbox returns errors for amounts under one franc. Ana and I will look at it first." It is not a report to a manager.
- **During the sprint,** scope can be renegotiated with the Product Owner as people learn, but not in a way that endangers the goal.
- **Second Friday, Sprint Review.** The team shows the working refund to stakeholders (people with an interest in the product, such as support and finance), and together they decide what should come next.
- **Then the Retrospective.** The team looks at *how* it worked, and picks one or two improvements for the next sprint.
- **The result** is the **Increment**: a usable version that meets the **Definition of Done** (§3.2). It can be released before the sprint ends.

| Element | Detail |
|---|---|
| **Roles** (the 2020 Scrum Guide says *accountabilities*) | Product Owner (what and why) · Scrum Master (helps the team use Scrum well, gets obstacles removed) · Developers (how) |
| **Events** | Sprint · Sprint Planning · Daily Scrum · Sprint Review · **Retrospective** |
| **Artifacts, each with its commitment** | Product Backlog → Product Goal · Sprint Backlog → Sprint Goal · Increment → **Definition of Done** |

**How it fails in practice:** the Daily Scrum becomes a status report; the sprint has ten unrelated tickets and no goal; the review is a slide show; retrospective actions are never done. If you're asked "what didn't work in your Scrum?", one of these with what you changed is a good answer, if it really happened to you.

### 2.3 Kanban: flow instead of sprints

**Kanban** has no sprints. Work items move across a board, and each column has a **WIP limit** (work in progress): the maximum number of items allowed in it at once.

```text
To do      | In progress (max 3) | Review (max 2) | Done
-----------+---------------------+----------------+------
refund bug | webhook retries     | rate limits    | ...
new report | CSV export          | key rotation   |
...        | slow query          |                |
```

The review column is full. A developer who finishes "slow query" can't move it there. They must help to finish a review first. That is the mechanism: the limit makes the bottleneck visible and pushes people to *finish* work instead of starting more. New work is **pulled** when a place is free, not pushed by a date.

| | Scrum | Kanban |
|---|---|---|
| Cadence | Time-boxed sprints | Continuous flow |
| Commitment | Sprint Goal | None for a period; an item is committed when it is pulled |
| Core mechanism | Sprint and its goal | **WIP limits** |
| Typical metric | Velocity (not part of the Scrum Guide) | **Cycle time, lead time, throughput** |
| Change mid-cycle | Only if the goal is not endangered | Fine, when a place is free |
| Roles | Prescribed | None prescribed |

**Throughput** is the number of items finished per week. **Cycle time** is the time from starting an item to finishing it. **Lead time** is the time from the request to delivery, including the wait before the start.

**Little's Law** connects them for a stable system: average cycle time = average WIP / average throughput. A team finishes 5 items a week. With 15 items in progress, an item takes 15 / 5 = 3 weeks on average. With 5 in progress, it takes 1 week. The team isn't working harder; items spend less time waiting. In reality, throughput often improves too, because people switch context less. The limit can be too low as well: if somebody is often blocked with nothing to do, raise it.

> **The insight to offer:** "The heart of Kanban is the **WIP limit**, and it's counterintuitive: limiting work in progress gets each item done *sooner*, because Little's Law says cycle time equals WIP divided by throughput. High WIP means everything is in flight and nothing is finished, plus you pay context-switching cost on every item. Scrum gets a similar effect indirectly through the sprint boundary. I'd use Scrum where the work is plannable in batches and there's value in a regular stakeholder demo, and Kanban where work arrives unpredictably: support, on-call, platform teams. Most teams I've worked on are honestly Scrumban."

**Scrumban** is the informal mix: sprints and retrospectives from Scrum, a board with WIP limits from Kanban.

### 2.4 Story points and velocity

A **story** is a small piece of user value ("a merchant can refund part of a payment"). **Story points** measure its size *relative* to other stories, including effort, complexity and uncertainty. If the CSV export was a 3 and refunds feel about twice as big, refunds are a 5 or an 8. Points avoid the argument "three days for whom?".

In **planning poker**, everybody shows a number at the same moment. Equal numbers need no discussion. If one person says 3 and another says 13, those two explain, and usually one of them knows something the others don't. The conversation is the product, not the number.

**Velocity** is the number of points a team finished per sprint, averaged over a few sprints. It answers one question: how much should we plan next time? **It is a capacity-planning tool, never a performance metric.** If a manager compares teams or asks for "20 % more velocity", the same story becomes an 8 instead of a 5. The number goes up and nothing else changes. This is **Goodhart's law**: when a measure becomes a target, it stops being a good measure.

### 2.5 Estimating like a senior

Interviewers ask "how do you estimate?" to see whether you understand uncertainty. The habits that work:

- **Estimate in ranges, not single numbers.** "Likely 3 days, between 2 and 6" communicates the risk; "3 days" hides it.
- **Break work down until pieces are at most 1–2 days.** Splitting is how you find the unknowns.
- **Name the unknowns and spike them.** A **spike** is a short, time-boxed investigation whose result is knowledge, not production code. "Integrating with the acquirer's sandbox" is unknowable until someone tries it for a day.
- **Track your own ratio** of actual to estimated time. Many engineers are optimistic by a fairly constant factor, and you can only correct what you measure (drill D4.7 in `practice/U04_architecture_delivery.md`).
- **Separate the estimate from the commitment.** The estimate is what you believe. The commitment is what the team promises, with room for the risk you named.

**A three-point estimate** turns best, likely and worst cases into a planning number: (best + 4 × likely + worst) / 6, with a spread of (worst − best) / 6. Here it is for a refund feature:

```python
from math import sqrt

# (task, best, likely, worst) in days
tasks: list[tuple[str, float, float, float]] = [
    ("API endpoint and validation", 1, 1.5, 3),
    ("Refund state and migration", 1, 2, 4),
    ("Acquirer sandbox integration", 2, 4, 12),
    ("Tests, dashboard, rollout", 1, 2, 4),
]

expected = 0.0
variance = 0.0
for name, best, likely, worst in tasks:
    mean = (best + 4 * likely + worst) / 6
    spread = (worst - best) / 6
    expected += mean
    variance += spread**2
    print(f"{name:30} {mean:4.1f} ± {spread:.1f}")

print(f"sum of the likely values: {sum(t[2] for t in tasks):.1f} days")
print(f"expected: {expected:.1f} days, about 85 % safe at {expected + sqrt(variance):.1f}")
```

Output:

```text
API endpoint and validation     1.7 ± 0.3
Refund state and migration      2.2 ± 0.5
Acquirer sandbox integration    5.0 ± 1.7
Tests, dashboard, rollout       2.2 ± 0.5
sum of the likely values: 9.5 days
expected: 11.0 days, about 85 % safe at 12.8
```

- Adding the "likely" values gives 9.5 days, but the expected value is 11. The worst cases are farther from "likely" than the best cases, because work can take much longer but not much shorter.
- Spreads are combined through their squares (variances), assuming the tasks are independent. Expected value plus one spread covers roughly 85 % of cases.
- Almost all the uncertainty comes from one line, the sandbox. That is the one to spike. The table doesn't only give a date, it tells you where to look first.

So you say: "About 11 days, and I'd plan for 13. Most of the risk is the acquirer's sandbox. Give me one day to try it and I'll come back with a narrower range."

**The alternative without estimates:** use the team's history. If it finished 3, 5, 4, 2, 6, 4, 5 and 3 items in the last eight weeks, the average is 4, so 24 similar items need about 6 weeks. Because some weeks finish only 2 or 3, you'd promise 7. This works well when items are of similar size.

### 2.6 Also know

- **XP** (Extreme Programming): pair programming (two people, one task), test-driven development, continuous integration, small releases. **Many everyday engineering practices were made popular by XP**, while Scrum says nothing about how to write code.
- **Lean:** ideas from Toyota's production system. Find waste (waiting, handovers, half-finished work) and remove it. Kanban comes from here.
- **DevOps:** the people who build the software also share responsibility for running it, supported by automation. It is a way of working rather than a job title.
- **SAFe** and **LeSS** are frameworks for many teams on one product. SAFe adds roles and a common planning event about every quarter; critics find it heavy. LeSS stays closer to plain Scrum. If you haven't worked with them, say so.

### 2.7 The section in one minute

Agile shortens the time between a decision and the feedback on it. Scrum: fixed sprints with one goal, three accountabilities, five events, three artifacts, each with a commitment. Kanban: continuous flow, WIP limits, measured by cycle time; Little's Law says fewer items in progress means each is done sooner. Velocity is for planning, never for comparing. Estimate in ranges, find the item with the most uncertainty, and spike it.

---

## 3. The SDLC, end to end

### 3.1 One feature through the whole cycle

The **software development life cycle** (**SDLC**) is every step from an idea to its retirement. Every method has the same steps. Waterfall does them once, for everything; agile teams do them many times, for small pieces.

```text
Requirements → Design → Implementation → Testing → Deployment → Maintenance
     ↑                                                              │
     └──────────────── feedback ────────────────────────────────────┘
```

"Merchants can refund part of a payment", step by step:

| Step | What happens | What comes out |
|---|---|---|
| Requirements | Ask questions: several partial refunds? A time limit? Who may do it? | A story with **acceptance criteria**, the checks that decide whether it's right |
| Design | Choose the API and the states; write down one hard decision (an ADR, architecture decision record) | A page, reviewed by the team |
| Implementation | Small branches, each merged within a day or two | Pull requests |
| Testing | The rule "total refunds ≤ captured amount" tested at the right levels | Automated tests in CI |
| Deployment | Behind a feature flag, first for one test merchant | A release you can switch off |
| Maintenance | Watch refund errors and support tickets | Fixes and the next story |

**Their checklist row was: Software Development Methodology · Code Review · Release Strategy · Code Standards · Continuous Integration.** The rest of this section gives you each one as a *practice you advocate*, not a definition.

### 3.2 Definition of Ready and Definition of Done

"It's done." "Is it deployed?" "No, I still need the migration." This conversation has a cure.

**Definition of Ready** (**DoR**) is the team's checklist *before* work starts. **Definition of Done** (**DoD**) is the checklist that decides whether *any* item is finished. An example for a backend team:

| Ready: we may start | Done: we may call it finished |
|---|---|
| The user and the reason are clear | Code reviewed and merged |
| Acceptance criteria are written | Tests for the new behaviour pass in CI |
| Dependencies are known (API keys, another team) | Migration is reversible and was run on staging |
| Small enough for a few days | Logs, metric and alert exist for the new failure |
| | Documentation updated, deployed to production |

Acceptance criteria belong to *one* story ("a refund above the captured amount is refused with 409"). The DoD applies to *every* story. A story that isn't Ready produces questions in the middle of the sprint; one that isn't Done produces surprises after it.

The DoD is part of Scrum. The DoR is a common addition that isn't in the Scrum Guide. It can be misused as a gate: "we refuse to talk until everything is specified" is a small Waterfall.

### 3.3 Code review, standards and integration

- **Code review.** Keep pull requests small: a reviewer finds real problems in 200 lines and approves 2,000 with "looks good". Let tools check style. Say for each comment whether it blocks the merge or is a suggestion. Review the same day, because waiting reviews are half-finished work. Details: `week3_infra/04_cicd.md` §5.
- **Standards are enforced by tooling, never by review comments.** A **formatter** rewrites the layout, a **linter** finds suspicious patterns, a **type checker** finds type errors. In Python, `ruff` does the first two, `mypy` or `pyright` the third. They run before the commit and again in CI. People then discuss design instead of spaces.
- **Continuous integration** (**CI**): everybody merges into the main branch at least daily, and every merge is built and tested automatically. A server that tests a three-week-old branch isn't continuous integration.
- **Trunk-based development** makes that possible: one main branch, and other branches that live a day or two. Unfinished work is merged but hidden behind a **feature flag**, a runtime switch. So *deploying* the code and *releasing* the feature become two decisions, and turning a bad feature off takes seconds. The cost: old flags must be removed, or nobody knows which combinations work.

**Release strategies**, in one line each: *rolling* replaces instances a few at a time; *blue-green* prepares a full second environment and switches all traffic, with an instant way back; *canary* sends a small percentage of traffic to the new version and watches the errors before continuing. The full treatment is in `week3_infra/04_cicd.md` §3.

### 3.4 Technical debt

**Technical debt** is the future cost of a shortcut. The image is a loan: you get the feature earlier, and you pay **interest** as extra effort on every later change in that area, until you repay the **principal** by fixing it.

An example. To launch in time, the refund rules are copied into two services. Interest: every rule change is made twice, and forgotten once. Principal: three days to move them into one place. If the rules change twice a year, leave it. If they change every sprint, pay now. That is the whole decision: **debt in code that nobody touches costs almost nothing.**

How to handle it like a senior:

1. **Make it visible.** A ticket with the shortcut, the reason, the interest and the condition for repaying: "before we add a third country".
2. **Pay while you pass.** Improve the code you're changing anyway, in a separate commit.
3. **Argue in business terms.** "Every new payment method takes eight days, and five of them go to this module" works. "The code is ugly" doesn't.
4. **Avoid the big rewrite.** Replace step by step (`week4_architecture/02_pubsub_messaging.md` §6).

A shortcut nobody wrote down isn't a loan, it is only damage. More strategy is in `week5_architecture/06_architecture_practices.md` §5.

### 3.5 Incidents and blameless postmortems

An **incident** is an unplanned problem that hurts users now. The order of work:

1. **Detect:** an alert or a customer.
2. **Triage:** who is affected, how badly? This sets the **severity**, the level that decides who is woken up.
3. **Assign roles.** An *incident commander* coordinates and decides; others investigate; one person writes updates for support and management at fixed intervals, for example every 30 minutes.
4. **Mitigate first:** roll back, switch a flag off, add capacity. The goal is to stop the harm, not to understand it.
5. **Find the cause** when users are safe.
6. **Write the postmortem** within a few days.

A **postmortem** is a written analysis: impact, timeline, causes, and actions. **Blameless** means that it treats the incident as a failure of the system, not of a person. The reason is practical: if people fear punishment, they hide details, and you lose the information you need to prevent the next incident.

An invented example, to show the form:

> **Impact:** webhooks to 40 merchants delayed by up to 90 minutes. No events lost.
>
> **Timeline:** 14:02 deploy. 14:10 queue starts to grow. 15:05 a merchant calls. 15:12 rollback. 15:40 backlog empty.
>
> **Causes:** the new version opened a connection per message, so each message took ten times longer. The load test used 10 messages. There was no alert on queue age, so we learned it from a customer.
>
> **Actions:** alert when the oldest message is over 5 minutes (owner A, Friday). Load test with 10,000 messages in CI (owner B, next sprint).

Notice what it doesn't say: "the developer should be more careful". Ask instead what made the mistake easy to make and hard to see. Every action has an owner and a date, and is one that a machine can enforce if possible.

### 3.6 DORA metrics

How do you know whether a process change helped? **DORA** (DevOps Research and Assessment) is a long-running research programme, based on yearly surveys of thousands of software professionals. It measures software delivery with a few numbers:

| Metric | Question | Group |
|---|---|---|
| **Deployment frequency** | How often do we deploy to production? | Throughput |
| **Lead time for changes** | How long from commit to production? | Throughput |
| **Failed deployment recovery time** | How long to recover when a deployment breaks something? | Throughput |
| **Change failure rate** | What share of deployments needs a rollback or a fix at once? | Instability |
| **Deployment rework rate** | What share of deployments is unplanned, made to fix a production problem? | Instability |

The classic four are the first four rows. "Time to restore service" was narrowed and renamed to failed deployment recovery time in 2023, so it now counts only failures caused by a deployment. The rework rate came in 2024.

An example: 20 deployments this month, 2 were rolled back, and 3 were unplanned fixes. Change failure rate is 2 / 20 = 10 %, rework rate 3 / 20 = 15 %.

**The finding worth quoting:** throughput and stability tend to go *together*. Teams that deploy more often usually don't break more. This contradicts the intuition that you trade speed for safety. The usual explanation is batch size: a small change is easier to review, to test and to undo. **Naming these metrics is a strong signal**, because they come from research rather than habit. They describe a team's *system*. Like velocity, they become useless as targets for individuals.

### 3.7 The section in one minute

All methods share the same steps; they differ in how large a piece goes through them. Ready protects the start, Done protects the end. Small pull requests, style checked by tools, daily merges, flags to separate deploy from release. Technical debt is a loan: write it down and repay where you change code often. In an incident, mitigate first and understand later, then write a blameless postmortem with owned actions. DORA: speed and stability improve together, because small changes are safer.

---

## 4. 🎯 The answers

Say these in your own words. Each has the same shape: a direct answer, the reason, and a condition under which you'd do something else.

**Q: "What methodologies have you worked with?"**

> "Mostly Scrum and Kanban in practice. At Bold my team ____ *(your real cadence: sprint length, board, ceremonies)*, with a bi-weekly support rotation. So there's a Kanban-like flow for support work next to the planned work, which is a common hybrid.
>
> The distinction I care about is that Scrum batches work into a time-box and Kanban optimises continuous flow through WIP limits. Sprints are useful when there's value in a regular demo and plannable batches. Kanban fits unpredictable arrival, such as support, platform work or incident response, because a sprint commitment is meaningless when half your capacity is reactive.
>
> I've also worked in more Waterfall-adjacent contexts where the design was fixed upfront. That's appropriate when requirements really can't change, as in regulated environments or fixed-price contracts, and inappropriate when you're discovering the product as you build it, which is most software.
>
> Honestly, what matters more to me than the framework is whether the feedback loops are short: is the retrospective producing actual changes, is the build fast enough that people run it, can we deploy on a Friday. Those predict outcomes better than which ceremony you run."

⚠️ The third paragraph invites "tell me about one of those projects". Have the project ready: ____ *(which one, what was fixed, what it cost)*. If you have none, cut the paragraph's first sentence and keep the judgement.

**Q: "How do you handle changing requirements mid-sprint?"**

> "Depends on urgency and origin. A real production issue displaces sprint work, and the sprint goal helps to decide what gives way. A new feature request goes to the backlog and gets prioritised in the next planning. The thing I'd push back on is silently absorbing scope, because that's how a team's velocity becomes meaningless and how the sprint goal quietly stops meaning anything. If we're changing the sprint, I want it visible and decided, not accumulated."

**Q: "What makes a retrospective useful?"**

> "That it produces a small number of concrete, owned actions and that the previous retro's actions get reviewed. A retro that generates a list nobody follows up on trains people that it's theatre, and attendance quality drops. I'd rather leave with one change that actually happens than eight that don't."

**Q: "How do you estimate?"**

> "I split the work until the pieces are a day or two, and I give a range: best, likely, worst. The range usually shows that one item holds most of the uncertainty, typically an external integration. I spike that one first, then estimate again. And I keep the estimate separate from the commitment: the first is what I believe, the second is what we promise, with a margin for the risk I named."

**Q: "You see that you won't make the deadline. What do you do?"**

> "I say it as soon as I know, not on the last day, and I bring options: reduce scope, move the date, or release a part behind a flag. I say what each option costs and which I recommend. I wouldn't offer to skip tests on a payment path. That moves the delay into production, where it's more expensive."

**Q: "How do you deal with technical debt?"**

> "I treat it as a loan. Taking it can be right, if we write down why and when we repay. I decide by interest: debt in a module we change every week is worth paying, debt in code nobody touches isn't. Mostly I pay as part of feature work in that area, and for anything larger I show the cost in delivery time, because that's what a product owner can prioritise."

**Q: "What is your definition of done?"**

> "Reviewed, tested in CI, deployed, and observable: if it fails in production, an alert tells us before a customer does. Merged isn't done."

**Q: "Scrum or Kanban for a new team?"**

> "I'd ask how the work arrives. If it can be planned in batches and somebody wants to see progress regularly, Scrum. If more than about half is interrupts, Kanban with WIP limits. In both cases I'd keep the retrospective, because it's the part that lets the team fix a wrong choice."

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
13. A team has 24 items in progress and finishes 6 per week. What is the average cycle time, and what happens if it limits work in progress to 12?
14. When is technical debt not worth repaying?
15. In an incident, what comes before finding the cause, and why?

<details markdown="1">
<summary><strong>Answers</strong></summary>

**1.** Requirements, design, implementation, verification, maintenance; each is signed off before the next. Winston Royce described the sequence in 1970 and called the pure form risky, because problems found in testing at the end force a redesign. He recommended a pilot version, feedback between phases and customer involvement.

**2.** Safety-critical software, because you must show evidence for every requirement (the standards ask for the evidence, not for Waterfall itself). Fixed-price contracts, because the specification is a legal document. Hardware-coupled projects, because you can't rebuild a circuit board every two weeks. Also stable, known requirements, such as porting a system.

**3.** Waterfall with each specification level paired with a test level: requirements with acceptance tests, system design with system tests, component design with integration tests, unit design with unit tests. Each test is planned when its specification is written.

**4.** Individuals and interactions over processes and tools; working software over comprehensive documentation; customer collaboration over contract negotiation; responding to change over following a plan. The items on the right still have value; those on the left are valued more.

**5.** Roles (accountabilities): Product Owner, Scrum Master, Developers. Events: the Sprint, Sprint Planning, Daily Scrum, Sprint Review, Sprint Retrospective. Artifacts: Product Backlog, Sprint Backlog, Increment, with the commitments Product Goal, Sprint Goal and Definition of Done.

**6.** Fixed sprints or continuous flow; a sprint goal or WIP limits as the central mechanism; velocity or cycle time as the usual metric; prescribed roles or none. Also: new work waits for the next sprint, or enters when a place is free.

**7.** It makes people finish items before starting new ones, and it shows the bottleneck. Little's Law: average cycle time = average WIP / average throughput, so less WIP at the same throughput means shorter cycle time.

**8.** Points are relative to one team, so teams can't be compared. As soon as velocity is a target, people give the same story more points. Use it only to plan the team's next sprint.

**9.** Ready: a checklist before work starts (clear goal, acceptance criteria, known dependencies, small enough). Done: a checklist every item must pass to count as finished (reviewed, tested, deployed, monitored). Done is part of Scrum; Ready is a common addition.

**10.** Deployment frequency, lead time for changes, change failure rate, failed deployment recovery time (earlier: time to restore), and as the fifth, deployment rework rate. Speed and stability tend to improve together, probably because small changes are safer.

**11.** People tell the full story only if they aren't punished for it. Without the full story you fix a person, not the system, and the incident comes back.

**12.** Separate the unknown part and spike it in a fixed time, such as one day. Until then, give a range and say which part makes it wide. After the spike, estimate again.

**13.** 24 / 6 = 4 weeks. With 12 items and the same throughput, 12 / 6 = 2 weeks.

**14.** When nobody changes that code, so it costs no interest, or when the system will be replaced soon. Write the decision down.

**15.** Mitigation: roll back, switch off a flag, add capacity. Users are hurt while you investigate, and the cause can be found afterwards from logs and metrics.

</details>

**Tomorrow: leadership and behavioural — where you're leaving the most points on the table.**
