# Day 48 — The Staff Engineer Interview: Scope, Influence & Technical Strategy

> **Senior = owns problems. Staff = owns problem *spaces*.** The interview difference is not harder algorithms — it's that every answer is expected to include other people, longer time horizons, and the business. This extends `week4_architecture/05_leadership_star.md`: same STAR discipline, bigger stories.

---

## 1. What "staff" means to an interviewer (the rubric behind the questions)

| Dimension | Senior signal | Staff signal |
|---|---|---|
| Scope | "my service is well-built" | "I changed how *several teams* build" |
| Time | this quarter | 1–2 year technical direction |
| Influence | mentors juniors | shifts decisions **without authority**, writes things others follow |
| Ambiguity | executes a defined project | *defines* the project from a vague problem |
| Trade-offs | technical trade-offs | technical ⇄ business trade-offs, in money/risk/time |
| Failure | fixes bugs | changes the *system* that produced the bug |

**The archetype vocabulary (Will Larson's *Staff Engineer* — worth citing):** Tech Lead (steers a team's execution), Architect (owns direction of a critical area), Solver (parachuted into the hardest problems), Right Hand (extends an executive). Knowing which you're interviewing for shapes which stories you lead with — for consultancies and most product teams hiring a senior, Tech Lead/Architect stories dominate.

---

## 2. Upgrading your existing stories from senior to staff framing

The mechanical transform, applied to your own material:

| Senior framing (what you'd say today) | Staff reframe (same facts, bigger lens) |
|---|---|
| "I built idempotent payment webhooks at Bold" | "Duplicate side effects were a *class* of incident across our integrations. I designed the idempotency pattern, wrote the ADR, built the reference implementation, and reviewed the other teams' adoptions — that class of incident went to zero." |
| "I did code reviews as a freelance lead" | "As the most senior engineer, I owned the review culture: I introduced PR templates and review SLAs, taught two juniors to review *architecture* rather than style, and measured cycle time drop." |
| "I used hexagonal architecture at Headcount365" | "Vendor coupling was the strategic risk — every new HR/finance client meant re-integration. I proposed the ports-and-adapters middleware, defended the extra abstraction cost to the founders in onboarding-time terms, and the next two vendor integrations shipped in days instead of weeks." |
| "I optimized PySpark pipelines at Guane" | "I made the pipeline cost visible per-run, which changed how the team scheduled jobs — the optimization mattered less than making cost a first-class metric everyone saw." |

**The pattern:** *class of problem, artifact that scaled beyond you (ADR/pattern/tooling), other people changed behavior, measured outcome.* Rewrite five of your STAR stories tonight with this transform — that's the day's deliverable, into `MY_STORIES.md`.

---

## 3. The staff question bank (with the shape of a strong answer)

**"Tell me about a technical decision you drove that others disagreed with."**
Shape: stakes → the disagreement *steelmanned* (show you understood the other side better than they did) → how you decided (prototype, data, ADR, time-boxed spike — not seniority) → outcome *and* what the dissenter thought afterwards. Deadly trap: a story where you won by escalation.

**"Tell me about a time you were wrong."**
They are testing whether you *can* be. Pick a real technical bet that failed, name the cost in concrete terms, then the system change: "since then every major decision gets a written ADR with explicit reversal criteria." Wrong answers: humblebrags ("I cared too much about quality") and bugs (too small).

**"How do you decide what to work on?"** — leverage: "highest impact per unit of my time is usually not code — it's the design review that stops a six-month mistake, the tool that saves every engineer ten minutes a day, unblocking the person who's stuck. I code where I'm the only one who can, and delegate-with-context everywhere else."

**"How do you handle tech debt?"** — you have `engineering` material for this; the staff addition is *portfolio language*: classify debt by interest rate, pay down what's on the critical path of the roadmap, budget ~20% continuously rather than begging for rewrite quarters, and make debt visible to product in *their* currency (velocity, incidents, onboarding time).

**"A team wants to adopt <shiny tech>. What do you do?"** — curiosity first ("what problem does it solve that our stack can't?"), then a cheap experiment with defined success criteria, then either adopt with a migration path or write down *why not* so the question doesn't reopen every quarter. Never "no" by decree.

**"How do you raise the level of engineers around you?"** — concrete mechanisms beat vibes: pairing on design docs (not just code), review comments that teach the principle rather than fix the instance, giving away your legos (handing a growing engineer the project you'd do best), postmortems as teaching venues.

---

## 4. Influence without authority — the actual skill under test

The toolkit, in escalating order of cost:

1. **Write it down.** A clear one-pager beats ten meetings. ADRs (from `week5/06`) are influence infrastructure: decisions with reasoning persuade in your absence.
2. **Prototype.** A working demo ends debates that slides can't. Time-box it and throw it away honestly.
3. **Data.** Instrument first, argue second — "our p99 is 3.2 s on this path" recruits allies that opinions don't.
4. **Coalition.** Pre-socialize with the skeptics 1:1 *before* the meeting; incorporate their objections into the proposal so it arrives pre-agreed.
5. **Pick your battles.** Staff engineers lose credibility fastest by dying on every hill. "Disagree and commit" — and *actually* commit, visibly.

**On communication with executives (a recurring staff-loop scenario):** translate to risk, money, and time; lead with the conclusion; give a recommendation plus one alternative, never a menu of five. "We can ship in March with the current architecture, or in May with the one that halves our AWS bill and unblocks the EU launch — I recommend May, and here's the risk if we don't."

---

## 5. Interview mechanics for the staff loop

- **Every technical answer gets one sentence of business context.** Not "I used Kafka" but "ordering guarantees mattered because refunds racing captures created support tickets — so, Kafka partitioned by payment ID."
- **Ask scope questions back.** "Is this team-level or org-level?" — staff candidates clarify altitude before answering; it's the verbal tell they're used to operating at multiple levels.
- **Say the org-shaped thing about architecture** (you have Conway's law from `week5/01`): "the service boundary follows the team boundary, or the design fights the org chart."
- **Have a technical-strategy answer ready:** "Where do you see our stack in two years?" → pick one real conviction (e.g., "boring core, aggressive edges: Postgres and Python stay; I'd spend our innovation tokens on the data layer") and defend it. Refusing to have opinions reads as senior-not-staff.
- **Numbers from your own systems.** Staff candidates quantify: RPS, p99s, cost, incident counts, onboarding days. Audit your story bank tonight: every story needs at least one number.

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

**Q: "Why should we consider you at the staff level?"**
→ "Because the pattern across my work is that I turn one-off solutions into leverage other people use. At Bold, idempotent webhook handling started as my implementation and became the documented pattern other integrations adopted — that class of incident stopped recurring. At Headcount365 the hexagonal middleware wasn't an architecture preference, it was a business bet: vendor integrations were the growth bottleneck, and after the change new vendors shipped in days. I write decisions down so they scale past me, I've raised the review culture everywhere I've worked, and I make trade-offs in the business's terms — time, money, risk — not just technical ones. What I'd want to know from you is where the biggest problem-space gap is on this team, because that's where a staff engineer should land first."
