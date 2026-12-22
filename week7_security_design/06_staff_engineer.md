# Day 48 — The Staff Engineer Interview: Scope, Influence & Technical Strategy

> **Senior = owns problems. Staff = owns problem *spaces*.** The interview difference is not harder algorithms. It's that every answer is expected to include other people, longer time horizons, and the business. This extends `week4_architecture/05_leadership_star.md`: same STAR discipline (Situation, Task, Action, Result), bigger stories.

**Why this matters even for a senior role.** Interviewers rank candidates on the same scale. A senior candidate who shows some staff signals is a strong hire. Titles also differ: the same work may be called lead, principal, expert or architect.

⚠️ **About the examples.** The repo knows only what your CV says. Where a story needs a fact that isn't there, you'll find a blank, `____`. Fill it with the truth or delete the sentence. Examples marked *invented* show the shape of a good answer. They aren't yours to tell.

---

## 1. What "staff" means to an interviewer (the rubric behind the questions)

### 1.1 The problem: a good senior answer at the wrong height

The question is: *"Tell me about a reliability problem you solved."* Two answers about the same invented event:

> **Senior:** "Our webhook worker lost events when it crashed. I added an outbox table and retries. Since then no event was lost."

> **Staff:** "Our webhook worker lost events when it crashed. I looked at the last year of incidents and saw that three teams had the same problem in different places: they saved to the database and then published. So I wrote a two-page proposal for one outbox library, built it with one of those teams, and helped the other two adopt it. The rule went into our design review checklist. We went from five such incidents in a year to none in the following nine months. It cost about six weeks of engineering time."

The first is a good answer. The second has the same technical content, and in addition: other teams, a written artefact, a lasting change, and a cost. The interviewer writes those four things down.

### 1.2 The six dimensions

| Dimension | Senior signal | Staff signal |
|---|---|---|
| Scope | "my service is well-built" | "I changed how *several teams* build" |
| Time | this quarter | 1–2 year technical direction |
| Influence | mentors juniors | shifts decisions **without authority**, writes things others follow |
| Ambiguity | executes a defined project | *defines* the project from a vague problem |
| Trade-offs | technical trade-offs | technical ⇄ business trade-offs, in money/risk/time |
| Failure | fixes bugs | changes the *system* that produced the bug |

What each one sounds like in an interview:

- **Scope.** Not the number of people, but the number of decisions that changed. A document that two teams follow counts more than a service that you wrote alone.
- **Time.** You can say what today's choice makes easier or harder in two years.
- **Influence without authority.** You got something adopted by people who didn't report to you and could have said no.
- **Ambiguity.** Somebody said "our onboarding is too slow", and *you* found out what that meant, measured it, and decided what to do first.
- **Trade-offs.** "Two more weeks now, or about a day per new vendor later" is a sentence that a product manager can decide on.
- **Failure.** After an incident you ask: why was this mistake *possible*? Then you change a default, a check or an interface, so that the next person can't make it.

### 1.3 The archetypes

Will Larson's book *Staff Engineer* describes four common forms of the role. Mention them to ask a good question, not to show that you read a book.

| Archetype | What they do | A story that fits |
|---|---|---|
| **Tech Lead** | Steers the approach and execution of one team or a few | You planned and divided a project, and unblocked people |
| **Architect** | Owns the direction of one critical area, across teams | You set boundaries or standards that others build on |
| **Solver** | Goes to the hardest problem, solves it, moves on | You were sent into a system you didn't know, and found the cause |
| **Right Hand** | Extends the reach of an executive | Rare; only in large organisations |

Knowing which one you're interviewing for shapes which stories you lead with. For consultancies and most product teams hiring a senior, Tech Lead and Architect stories fit best. So ask: "Is this role closer to leading one team's work, or to owning an area across teams?"

### 1.4 The section in one minute

Same technical content, more altitude: several teams, one to two years, influence without authority, a vague problem made concrete, trade-offs in money, risk and time, and a changed system instead of a fixed bug.

---

## 2. Upgrading your existing stories from senior to staff framing

### 2.1 The transform

A staff story has four parts. Ask four questions about something you did:

1. **Class of problem.** Was this one case of something that happens repeatedly?
2. **Artefact that scaled beyond you.** What did you leave behind: an ADR, a pattern, a library, a checklist, a dashboard? An **ADR** (architecture decision record) is a one-page document with a decision and its reasons (`week5_architecture/06_architecture_practices.md` §2).
3. **Other people changed behaviour.** Who works differently because of it, without you in the room?
4. **Measured outcome.** What is different, in a number or in a before/after that others can check?

**If one part is missing, the story isn't staff-level, and that's fine.** Tell it as a strong senior story. A made-up part is found by the first follow-up question ("Which teams adopted it?"), and then the interviewer doubts everything else too.

### 2.2 Applied to your own material

The left column is what you'd say today. The right column has the staff shape, with blanks where only you know the facts.

| Senior framing | Staff shape: fill in or delete |
|---|---|
| "I built payment webhooks at Bold" | "Lost or duplicated notifications are a *class* of problem in every integration. I designed ____ *(retry, signature, event id)*, wrote it down as ____, and ____ *(who)* used it for ____. Before, ____; after, ____." |
| "I led the DDD and hexagonal refactoring at Bold" | "Changes in ____ were ____ *(slow? risky?)*, because ____ *(for example, business rules mixed with AWS calls)*. I ____ *(proposed / was asked to lead)* a gradual way: a boundary around ____ first. The team now ____ *(does what differently, without me)*. A new terminal model takes ____ instead of ____." |
| "I designed a vendor-agnostic middleware at Headcount365" | "Vendor coupling was the strategic risk: each new HR or finance system meant changes everywhere. I designed one internal model with an adapter per vendor. That cost ____ more at the start. I defended it to ____ in terms of ____. The next vendor took ____." |
| "I did code reviews" | "Reviews were ____ *(slow? about style?)*. I ____ *(changed what)*, so that ____. After ____ weeks, ____." |
| "I optimized PySpark pipelines at Guane" | "The expensive part was ____, and nobody saw it because ____. I ____ *(made it visible? changed the job?)*, and the run went from ____ to ____." |

**Where the staff part usually hides.** For many engineers it exists but was never told. Search with these prompts:

- What do people still use that you wrote: a script, a template, a wiki page?
- Which question do colleagues ask *you*, and not somebody else?
- Which decision would have gone differently without you?
- At Bold you ran cross-functional *spikes* (short investigations before a decision). Which spike changed a plan? That's influence with an artefact.

### 2.3 Finding an honest number

"I don't have numbers" is rarely true. Look in the ticket system, the incident channel, the CI history, and the dates of the commits.

| You want to show | Number that you can still find |
|---|---|
| Faster delivery | Days between first commit and release, for the case before and the case after |
| Fewer incidents | Tickets with a certain label per quarter |
| Adoption | Number of repositories or services that import the library |
| Onboarding | Days until a new colleague's first merged change |

If it's a memory, say so: "roughly half, as I remember it". `week4_architecture/05_leadership_star.md` §2.4 has the order of preference.

### 2.4 Today's deliverable

Rewrite five of your STAR stories with this transform, into `MY_STORIES.md`. Git ignores that file name in this repo, so it stays private. For each one, fill in this sheet:

```text
STORY: ______________________________
Class of problem:   this happens whenever ____________________
Artefact:           I left behind ____________________________
Behaviour change:   ______ now do ______ without me
Outcome:            from ______ to ______   (source: _________)
Cost / trade-off:   it cost ______, and we gave up ___________
Missing part?       [ ] none → staff story   [ ] tell it as a senior story
```

### 2.5 The section in one minute

Class of problem → artefact that scaled beyond you → other people changed their behaviour → measured outcome. Same facts, bigger lens, nothing invented. If a part is missing, tell the senior version well.

---

## 3. The staff question bank (with the shape of a strong answer)

For each question: what it measures, the shape, an example, and the follow-up that hurts.

### 3.1 "Tell me about a technical decision you drove that others disagreed with."

**Measures:** can you change minds without rank, and can your own mind be changed?

**Shape:** stakes → the disagreement *steelmanned* → how it was decided (prototype, data, ADR, time-boxed spike, *not* seniority) → outcome, *and* what the dissenter thought afterwards. To **steelman** means to present the other side's argument in its strongest form. It's the opposite of a straw man, a weak version that is easy to defeat.

*Invented example:*

> "We had to choose how to send events to other teams. I wanted an outbox table with a small relay. A colleague wanted Kafka. Their argument was good: three teams already asked for replay, and a table can't give you that cheaply. I had underestimated this. We agreed on what would decide it: operating cost in the first year, and whether replay was needed within six months. I asked the three teams. One needed it, and once per quarter. So we took the outbox and kept events for 30 days in a table, and we wrote down that a second team with a replay need would reopen the decision. My colleague reviewed the document and added that condition. A year later it hadn't been reopened."

Why it works: the other argument is really strong, the criteria came before the result, the document contains a condition for reversal, and the colleague shaped the solution.

**Deadly trap:** a story in which you won by escalation ("so I went to the manager"). Escalation is sometimes right, if a decision is urgent and blocked. Then say that you did it *together* with the other person.

**Follow-up:** "What did they say afterwards?" If you don't know, you didn't ask. Choose another story.

### 3.2 "Tell me about a time you were wrong."

**Measures:** whether you *can* be wrong.

**Shape:** a real technical bet → why it looked right → the cost in concrete terms → how you noticed → the change in the system.

> "I bet on ____ because ____. The signal I ignored was ____. It cost ____ *(weeks, money, an incident)*. I noticed when ____ and told ____. What changed since then is ____ *(for example: a decision like this gets an ADR with the condition under which we go back)*."

| Wrong answer | Why it fails |
|---|---|
| "I cared too much about quality" | A **humblebrag**: praise dressed as a fault. It says that you avoid the question |
| "I once had a bug in production" | Too small. A bug isn't a judgement |
| "The team decided wrongly" | Not *your* error |

**Follow-up:** "What would you have needed to see it earlier?" Good answers name a cheap test that you skipped.

### 3.3 "How do you decide what to work on?"

**Measures:** whether you optimise for the organisation or for interesting work.

The word to use is **leverage**: effect per hour of your time.

> 🎯 "I ask where an hour of mine has the most effect. That's often not code. It's the design review that stops a six-month mistake, the tool that saves every engineer ten minutes a day, or unblocking the person who's stuck. I write code where I'm the only one who can, or where I need to stay close to reality. Everything else I delegate *with context*: the goal, the constraints and what I already know, not only the task."

Make it concrete with arithmetic: a tool that saves 20 engineers ten minutes per day saves 20 × 10 = 200 minutes, about 3.3 hours each day. If it takes you a week (40 hours), it has paid for itself after 12 working days.

**Follow-up:** "What did you *stop* doing?" Priorities without a "no" aren't priorities. Have one example.

### 3.4 "How do you handle tech debt?"

**Measures:** whether you can connect code quality with the business.

You know the mechanics from `week5_architecture/06_architecture_practices.md` §5. The staff addition is *portfolio language*. Think of all debts as loans with different interest rates:

> 🎯 "I classify debt by its interest rate, meaning what it costs us per month. Ugly code that nobody touches costs nothing, so I leave it. I pay down what lies on the critical path of the roadmap, because there we pay interest with every feature. I'd rather have about 20 percent of capacity continuously than beg for a rewrite quarter, because rewrite quarters get cancelled. And I show it to product in *their* currency: 'Features in this module take three times longer', 'half of our incidents start here', 'a new colleague needs six weeks instead of two'."

The numbers in the last sentence are examples. Bring your own.

**Follow-up:** "Product says no to the 20 percent." Attach the clean-up to a feature that touches the same code, show the result after one quarter, and ask again with that evidence.

### 3.5 "A team wants to adopt [shiny tech]. What do you do?"

**Measures:** curiosity with discipline. Both "yes, great" and "no" fail.

1. **Curiosity first.** "What problem does it solve that our stack can't?" Sometimes there is a real one.
2. **A cheap experiment** with success criteria written down *before* it starts: "two weeks, one internal service, success means p99 under 100 ms and an on-call engineer can debug it with the runbook".
3. **Decide and write it down.** Adopt with a migration path and an owner, or record *why not*, so the question doesn't reopen every quarter.

Name the hidden cost: a new technology must be patched, monitored, secured and learned by everybody on call, for years. Never say no by decree. The team would stop asking, and start doing it quietly.

### 3.6 "How do you raise the level of engineers around you?"

**Measures:** whether people grow through you. Concrete mechanisms beat good intentions:

- **Pair on design documents**, not only on code. That's where judgement is learned.
- **Review comments that teach the principle** instead of fixing the instance.
- **Give away your best project.** Hand a growing engineer the work you'd do best yourself, and stay available. Some people call it "giving away your Legos".
- **Postmortems as a place to learn.** Let the person who made the mistake explain the system, without blame.

A review comment, twice:

```text
Fixes the instance:  "Use a timeout here."

Teaches the principle:
  "What happens to our workers if this service answers after 60 seconds
   instead of 100 ms? We have 20 workers, so 20 slow calls stop everything.
   Please set a timeout. A good start is a bit above their p99, which is on
   their dashboard. The same question applies to every remote call."
```

An artefact for mentoring is a **growth plan**. *Invented example:*

```text
Goal (3 months): M. leads a small design alone.
Now:      writes solid features; avoids decisions that affect other teams.
Month 1:  M. writes the design for the export feature. I ask questions only
          in comments. We meet 30 min per week.
Month 2:  M. presents it to the other team. I'm in the room and stay quiet.
Month 3:  M. reviews somebody else's design. We compare our notes afterwards.
Sign of success: the other team asks M., not me.
```

Your material: you mentored junior developers in the Python Studio at Team International. Use what you really did there: who (without a name), the difficulty, the change.

**Follow-up:** "And somebody who didn't improve?" Say what you tried, when you told them clearly, and when you involved their manager.

### 3.7 "Here is a vague problem: our integrations are unreliable. What do you do in the first month?"

**Measures:** ambiguity. Don't jump to a solution.

> 🎯 "Week one, I find out what 'unreliable' means and for whom: I read the last incidents and support tickets and talk to two people who suffer from it. Week two, I sort the cases by cause and by damage. Usually a few causes explain most of it. Then I write one page: the problem, the numbers, the two or three causes, and what I propose first. I check that page with the people involved. In weeks three and four we fix one cause completely, end to end, and measure. That gives us trust, and shows whether my picture was right."

**Follow-up:** "What if there is no data?" Then the first deliverable is a counter: label the incidents for two weeks, or add one metric.

### 3.8 The section in one minute

- Disagreement: steelman, criteria before results, what the other person thinks now.
- Wrong: a real bet, a real cost, a change in the system.
- Priorities: leverage, delegation with context, and what you stopped.
- Debt: interest rate, roadmap, about 20 percent, product's currency.
- Shiny tech: curiosity, experiment with criteria, written decision.
- Growing people: design pairing, teaching reviews, handing over good work.
- Vague problem: define, measure, one page, fix one cause completely.

---

## 4. Influence without authority — the actual skill under test

### 4.1 The problem

You see that four teams handle retries in four ways, and two of them are dangerous. None of these teams reports to you. If you tell them that they are wrong, they'll defend themselves. If you write a library and announce it, nobody will use it. What works?

Five tools, from cheap to expensive:

1. **Write it down.** A clear one-pager beats ten meetings. It persuades in your absence, and people can disagree with a sentence instead of with you.
2. **Prototype.** A working demo ends debates that slides can't. Limit the time, say beforehand that it will be thrown away, and really throw it away.
3. **Data.** Measure first, argue second. "Our p99 is 3.2 s on this path" recruits allies that opinions don't.
4. **Coalition.** Talk to the skeptics one by one *before* the meeting. Put their objections into the proposal, so that it arrives pre-agreed.
5. **Pick your battles.** Staff engineers lose credibility fastest by fighting about everything. "Disagree and commit" means: say your objection clearly, once, with reasons. If the decision goes the other way, support it *visibly*, as if it were yours.

### 4.2 The artefact: a one-page design document

A **design document** (some companies say RFC, request for comments) describes a change *before* it's built, so that others can correct it while that is cheap. An ADR records a decision that has been *made*; a design document is the discussion before it.

*Invented example:*

```markdown
# Proposal: one retry policy for outgoing calls
Author: …    Status: draft, comments until Friday 16 Jan    Decision: the four tech leads, 20 Jan

## Problem
Four services retry failed calls in four ways. On 3 December, service B repeated
each call five times at once, and the partner was down for 40 minutes longer than
necessary. We had three similar incidents this year.

## Goals / not goals
Goal: no service can overload a partner through retries.
Not a goal: circuit breakers, and changes to incoming traffic.

## Proposal
A small library with one function. Defaults: 3 attempts, exponential backoff with
jitter, a total deadline, and retries only for calls marked as idempotent.

## Alternatives
- A guideline without code: cheap, but we have had one since 2024.
- A service mesh (a proxy next to each service that handles retries): solves more,
  but we'd operate a new platform, and it can't know which calls are idempotent.
- Do nothing: about one incident per quarter.

## Cost and risk
Two weeks for one person, then about one day per service. Risk: a team needs other
values. So they can be overridden, but the override is visible in code review.

## Rollout
Service B first (its team wants it), measure for two weeks, then the others.
We stop if error rates rise.

## Open questions
1. Who owns the library after I'm done?
```

Read it again as a skeptical team lead. The problem has a date and a cost. "Not a goal" limits the fear of a big project. The alternatives are fair, including doing nothing. The question of ownership is open, because the author doesn't pretend to know.

**How to get it accepted:**

1. Before you publish it, show it to the person who is most likely to object: "What did I miss?" Change the text, and mention that the point came from them.
2. Begin with the team that has the pain. One satisfied team convinces the next better than you do.
3. Set a date and name who decides. Without that, comments go on for ever.
4. Answer every comment, also with "I don't agree, because…". An ignored comment is a future opponent.

**When you review someone else's document,** ask questions about the biggest risk first: "What happens to payments in progress during the migration?" Leave the wording for the end, or for never. Say what's good, and separate "this blocks it" from "I'd do it differently".

### 4.3 Disagreement, step by step

1. Repeat their position until they say "yes, exactly". Many conflicts end here, because you were talking about different things.
2. Find the level of the conflict: the *goal*, the *facts*, or the *weights*? For facts, measure. For weights (speed against safety), ask who carries the consequences.
3. Agree on what would change each person's mind, *before* looking at the result.
4. Is the decision easy to reverse? Then try one version with an end date. Is it hard to reverse? Then invest more time and involve more people.
5. Decide, write it down, and commit.

What to say when it goes against you:

> "I still see the risk with the migration window, and I'd like it noted in the document. But I understand why speed matters more this quarter. I'm in. I'll take the rollback plan, since that's the part I'm worried about."

It has the objection once, the reason for the other side, a clear yes, and an offer of real help.

### 4.4 Communicating with executives (a recurring staff-loop scenario)

An executive has three minutes and decides about money, risk and time. So reverse the order you'd use with engineers: **conclusion first**, then the reason, then the details if asked. Give a recommendation plus one alternative, never a menu of five.

> 🎯 "We can ship in March with the current architecture, or in May with the one that halves our AWS bill and unblocks the EU launch. I recommend May. The risk is that a competitor launches first; the risk of March is that we build the EU version twice."

Translate the technical words:

| Engineer's sentence | Sentence for a decision |
|---|---|
| "We need to upgrade PostgreSQL, our version is end of life" | "From November we get no security fixes for the system that holds all payments. The upgrade costs two weeks and a 5-minute interruption at night." |
| "The service has no tests" | "Each change here takes three times longer, and one in five breaks something." |
| "We have a single point of failure" | "If this server fails, no shop can take cards for about an hour. Preventing that costs 400 francs a month." |

(The numbers are invented.) If you don't know something, say when you will: "I don't know the cost yet. You'll have it on Thursday."

### 4.5 The section in one minute

Write it down, prototype, measure, talk to the skeptics first, choose your battles. A one-pager has a problem with numbers, non-goals, fair alternatives, cost, rollout and open questions. Disagree clearly once, then commit visibly. For executives: conclusion first, in money, risk and time.

---

## 5. Interview mechanics for the staff loop

### 5.1 Habits for every answer

- **Every technical answer gets one sentence of business context.** Not "I used Kafka", but "refunds that overtook captures created support tickets, so order mattered, so we partitioned Kafka by payment ID". The pattern is *consequence for people → requirement → technology*. (That's an example of the form. Your CV names RabbitMQ and AWS services, so use those.)
- **Ask scope questions back.** "Is this team-level or org-level?" People who work on several levels clarify the altitude before they answer.
- **Say the org-shaped thing about architecture.** **Conway's law** says that systems come to resemble the communication structure of the organisation that builds them (`week5_architecture/01_ddd_strategic.md`). In practice: "The service boundary follows the team boundary, or the design fights the org chart."
- **Numbers from your own systems.** RPS, p99, cost, incident counts, onboarding days. Audit your story bank tonight: every story needs at least one number, or an honest before/after.

### 5.2 "Where do you see our stack in two years?"

Refusing to have an opinion reads as senior, not staff. But a list of technologies isn't a strategy either. A useful strategy has three parts:

1. **Diagnosis:** what is the real obstacle?
2. **Policy:** the rule that we follow because of it, which also says what we *won't* do.
3. **Actions:** the first concrete steps.

Example conviction: "boring core, aggressive edges".

> 🎯 "I only know your stack from outside, so correct me. My conviction for a payment company is: a boring core with aggressive edges. **Diagnosis:** the core has to be correct and explainable for ten years, and each new technology in it costs attention that we need for customers. **Policy:** Postgres and Python stay in the core, and we use new technology where a mistake is cheap to reverse, such as internal tools and analytics. We don't add a second database to the core without a measured limit. **First actions:** strict typing and architecture checks in CI for the core, and moving reporting queries off the primary. I'd change my mind if one team's load needed something that Postgres measurably can't do."

The idea of **innovation tokens** comes from Dan McKinley's essay *Choose Boring Technology*: a company can afford only a few unusual technologies at a time, so spend them where they matter to the business. "Boring" means that its failures are well known.

**Defend it.** The likely attack is: "Python is slow for payments." Answer: "The time in a payment is mostly waiting for the acquirer. If we measure a CPU-bound part, we move that part, not the system."

### 5.3 Questions to ask at this level

| Question | What the answer tells you |
|---|---|
| "Which problem goes across teams, and who owns it today?" | Whether there is staff-level work at all |
| "Tell me about the last technical decision that affected several teams. How was it made?" | Whether influence works through documents, through rank, or by chance |
| "What would you want to be different in a year because this person joined?" | Whether expectations are clear |
| "How much time do people at this level spend writing code?" | Which archetype they mean |

### 5.4 The section in one minute

One sentence of business context per answer. Clarify the altitude. Have one defended conviction with diagnosis, policy and first actions, and say what would change your mind. Bring numbers.

---

## 6. Self-check

1. Recite the six senior→staff dimensions. Which two are weakest in your current story bank?
2. Apply the staff transform (class → artifact → behavior change → measure) to your Bold idempotency story, out loud, 90 seconds.
3. What are Larson's four staff archetypes, and which fits the roles you're applying for?
4. Answer "a decision others disagreed with" — where's the trap, and what does steelmanning buy you?
5. Why is "I cared too much about quality" a failing answer to "tell me about being wrong"? Construct your real answer.
6. List the five influence tools in cost order. Which do you personally underuse?
7. Deliver the tech-debt answer in portfolio language, ending with the product-currency sentence.
8. Rewrite "I used Kafka for events" with one sentence of business context.
9. What's your two-year technical-strategy conviction, stated and defended in 60 seconds?
10. Which of your stories still have zero numbers? (Fix them tonight.)
11. What is the difference between a design document and an ADR, and which parts must a one-pager have?
12. A decision goes against you. What do you say, and what do you do the week after?

<details markdown="1">
<summary><strong>Answers</strong></summary>

**1.** Scope, time, influence, ambiguity, trade-offs, failure. To find the weak ones, make a table of your stories against the six and mark where a story has real evidence. For many senior engineers, time (a direction over a year or more) and influence outside the own team are the empty columns. Look there first.

**2.** Shape: "Duplicate or lost effects happen in every integration, because every sender retries. I designed ____ *(mechanism)* and wrote it down as ____. ____ *(who)* used it for ____. Since then ____." Your CV places idempotency at Headcount365 and the webhook work at Bold, so don't mix the two. If nobody else adopted it, stop after the design and the result, and call it a senior story.

**3.** Tech Lead, Architect, Solver, Right Hand. For senior roles in product teams and consultancies, Tech Lead and Architect stories fit best. Ask which one they mean.

**4.** The trap is winning by escalation or by a weak description of the other side. Steelmanning shows that you understood the argument, which makes your judgement believable. It also often improves the solution.

**5.** It's praise dressed as a fault, so the interviewer learns nothing except that you avoid the question. Real answer: a bet, why it looked right, the cost, how you noticed, whom you told, and what in the system is different now.

**6.** Write it down, prototype, data, coalition, pick your battles (and commit visibly). Engineers often underuse the fourth: talking to skeptics before the meeting. Check with your last proposal: did you know the main objection before you presented it?

**7.** "I classify debt by interest rate, pay down what's on the roadmap's critical path, use about 20 percent of capacity continuously, and leave alone what nobody touches. To product I say: features in this module take ____ times longer, so this work gives us ____ weeks back per quarter."

**8.** "Refunds that overtook captures created support tickets, so the events of one payment had to stay in order. That's why we partitioned the log by payment ID." Consequence, requirement, technology. For your own systems, use the broker you really used.

**9.** Check your recording: a diagnosis, a rule that also excludes something, one or two first actions, and what would change your mind. If it's only a list of technologies, it isn't a strategy yet.

**10.** For each story without a number, look at tickets, incidents, CI history and commit dates. If nothing exists, use a before/after that others could check. Never invent one.

**11.** A design document is written before the decision to collect corrections; an ADR records the decision, its reasons and consequences. The one-pager needs the problem with evidence, goals and non-goals, the proposal, fair alternatives including "do nothing", cost and risk, rollout with a stop condition, open questions, a deadline and who decides.

**12.** Say the objection once with its reason, ask for it to be noted, acknowledge why the other option was chosen, and say clearly that you support it. The week after, you help with the riskiest part, and you never say "I told you so". If new facts appear, reopen the decision with those facts.

</details>

**Q: "Why should we consider you at the staff level?"**

The answer needs three pieces of evidence, a way of working, and a question. The facts below are from your CV. The blanks decide whether it's a staff answer.

> 🎯 "Because the pattern in my work is turning one-off solutions into structure that others can build on. At Headcount365 I designed a vendor-agnostic middleware for HR and finance data. That wasn't an architecture preference: each vendor behaves differently, and without a boundary every new one would mean changes in the core. With one internal model and an adapter per vendor, ____ *(what became faster or safer, and how you know)*. At Bold I led refactoring work towards clear domain boundaries, ____ *(how: in which steps, next to feature work or not)*, and ____ *(what the team does differently today)*. I also ran technical investigations across teams there, and ____ *(a decision that changed because of one)*. I write decisions down so that they work without me, and I argue in time, money and risk, not only in technology. What I'd like to know from you is where the biggest gap between teams is, because that's where a staff engineer should start."

⚠️ Keep "I write decisions down" only if you can name a document. If the blanks stay empty, use the senior version of the same answer: "I'm applying as a senior engineer, and these are the parts of the staff role I already do." An honest senior answer beats a staff answer that collapses at the first follow-up.
