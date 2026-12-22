# Day 26 — Leadership, Behavioural, and Your Story Bank

> **Scored 1/4.** But read what the interviewer actually wrote:
>
> *"During the interview, I identified the candidate worked as a freelance. Which means, he has been a lead to address challenges. Also, he has been working as a full-time employee, which means experience doing code reviews."*
>
> **Look at the verb: "I identified."** The interviewer *inferred* your leadership experience from your CV. You didn't tell them. Their checklist was Code Review · Conflict Resolution · Lack of Info Case · Tech Stack Choice Reasoning — four concrete scenarios, and they had to guess at your answers.
>
> **This is the single largest gap between what you've actually done and what you scored.** And unlike IaC, it requires no new knowledge — only preparation. Today is the highest-ROI day in the program.

---

## 1. Why senior candidates lose points here

Two failure modes, both common among strong engineers:

1. **Answering in the abstract.** "I think code review should focus on correctness and design." That's an opinion, not evidence. The interviewer cannot score it.
2. **Under-claiming.** You architected a vendor-agnostic middleware, led a DDD/hexagonal refactoring initiative, spearheaded cross-functional technical spikes, mentored juniors in a Python Studio, and ran on-call for a payment system. **Every one of those is a leadership story you didn't tell.**

Seniority is assessed on influence and judgement, not just technical depth — at a consultancy, a bank or a product company alike. **The stories are the evidence.**

---

## 2. STAR — and how to do it well

| | |
|---|---|
| **S**ituation | Context, briefly. 2 sentences maximum. |
| **T**ask | What was your specific responsibility? |
| **A**ction | **What YOU did.** 60% of the answer lives here. |
| **R**esult | Outcome, quantified where possible, plus what you learned. |

**The three errors:**

- **Too much S and T.** Nobody is scoring your context-setting. Get to the Action.
- **"We" instead of "I."** Team framing is generous and it costs you the point. Say "I proposed," "I decided," "I pushed back." Credit the team in the Result, not the Action.
- **No result.** An action without an outcome doesn't demonstrate judgement.

**Target: 90 seconds.** Longer and you lose them; shorter and it's thin.

---

## 3. Your story bank — build this today

**Below is the skeleton. Fill it in with real detail from your own work — I've seeded each with what your CV suggests, but the specifics must be yours, because follow-up questions will find any story you can't go three levels deep on.**

Aim for **8–10 stories**, each reusable across several questions. Write them out. Then rehearse them out loud in English.

---

### Story 1 — Technical leadership / driving a decision
**Source: the DDD + Hexagonal Architecture refactoring at Bold.co.**

- **S:** Payment processing code where domain logic was entangled with AWS SDK calls; changes were risky and testing required mocking infrastructure.
- **T:** *(Your role — did you propose it? Were you assigned? Be specific.)*
- **A:** How did you get buy-in for refactoring work in a high-growth environment where feature delivery competes? What was the incremental strategy — you can't stop the world to refactor a payment system. Which boundaries did you draw first, and why those?
- **R:** What measurably improved? Test coverage, deploy confidence, onboarding time, incident rate, time to add a new terminal model?

**This is your strongest story.** It covers technical leadership, architecture, influence without authority, and pragmatism. Invest the most time here.

---

### Story 2 — Conflict resolution *(explicitly on their checklist)*
**Source: a technical disagreement — architecture, tooling, or approach.**

- **A:** How did you separate the technical question from the interpersonal one? Did you look for the shared goal underneath the disagreement? Did you propose a decision procedure — a spike, a prototype, a written comparison — rather than arguing from opinion?
- **R:** What was decided, and — importantly — **were you wrong?** *A story where you changed your mind is stronger than one where you won.* It demonstrates that you update on evidence, which is what people actually want in a senior colleague.

⚠️ **Never disparage a former colleague.** The interviewer is silently modelling how you'd describe *them* later.

---

### Story 3 — Working with incomplete information *(explicitly on their checklist: "Lack of info case")*
**Source: the cross-functional "Spikes" at Bold, or the vendor-agnostic middleware at Headcount365 where external APIs were undocumented.**

- **A:** What did you do when the requirements weren't there? Who did you go to? What did you decide to build anyway, and what did you deliberately defer? **How did you make the decision reversible** — feature flag, adapter layer, narrow interface?
- **R:** What did you learn about the cost of waiting vs. the cost of building the wrong thing?

> **The senior insight to land:** "I try to classify the decision first. If it's reversible, I'd rather make it quickly and learn than block on certainty — the cost of being wrong is one refactor. If it's hard to reverse — a shard key, a public API contract, a data model — I'll spend real time getting alignment, because the cost of being wrong there is a migration project. Treating those two the same is how teams either move too slowly or paint themselves into corners."

---

### Story 4 — Tech stack choice reasoning *(explicitly on their checklist)*
**Source: FastAPI + Celery + RabbitMQ at Guane, or a database/queue choice.**

- **A:** What were the actual options? What criteria did you use — team familiarity, operational burden, ecosystem, performance, licensing? **What did you deliberately reject and why?** Did you build a prototype?
- **R:** How did it hold up? **Would you choose differently now?**

> **The framing that scores:** "I try to make the *criteria* explicit before evaluating options, because otherwise you rationalise toward whatever you already wanted. And I weight operational burden heavily — a technically superior tool nobody on the team can debug at 3am is the wrong choice."

---

### Story 5 — Production incident
**Source: your on-call rotation at Bold — *"triaged, debugged, and routed complex production incidents, frequently deploying critical hotfixes."***

- **A:** Pick one specific incident. How did you triage? How did you decide between mitigating and root-causing? **Did you communicate to stakeholders during, not just after?** What did the fix look like, and how did you verify it under pressure?
- **R:** Resolution time, and — critically — **what changed afterwards so it couldn't recur.** A postmortem action item, an alert, a guard rail.

> **The senior distinction:** "The first job in an incident is to stop the bleeding, not to understand it. I'll take a mitigation I don't fully understand over a root cause I do, if the mitigation is safe — understanding can happen after customers are unblocked. What I won't do is skip the postmortem, because an incident you don't learn from is one you'll have again."

---

### Story 6 — Mentoring
**Source: *"Mentored junior developers in the Python Studio"* at Team International.**

- **A:** Concretely — pairing? Code review as teaching? Did you adapt your approach for someone struggling? **How did you avoid just doing it for them?**
- **R:** How did that person progress? What did you learn about explaining things?

---

### Story 7 — Code review *(explicitly on their checklist)*
- **A:** What do you look for, in what order? How do you give hard feedback well? How do you handle a PR that's fundamentally the wrong approach — and how do you handle *receiving* that?
- **R:** Something concrete a review caught, or a team norm you established.

> "The best thing I've done for review culture is separating blocking comments from suggestions explicitly. Ambiguity there is what makes reviews feel adversarial — the author can't tell if they're being asked or told."

---

### Story 8 — A mistake you made
**Non-negotiable. You will be asked, and a weak answer here is costly.**

- Pick a **real** one with actual consequences. "I care too much about quality" is a non-answer and reads as evasive.
- **A:** How did you discover it? Did you disclose it yourself, immediately? How did you fix it?
- **R:** **What systemic change came out of it?** The point isn't that you erred — it's whether you turned it into a guard rail.

> "The version of this I'm proud of isn't that I didn't make mistakes; it's that I told people fast. The instinct to quietly fix something before anyone notices is the one that turns a small problem into an incident."

---

### Story 9 — Influence without authority
**Source: freelance work, or driving the technical debt initiative at Bold.**

- How did you get something adopted when you couldn't mandate it? Data? A prototype that made the case? Finding the person whose problem it solved?

---

### Story 10 — Delivering under pressure / trade-off
- A time you shipped something imperfect deliberately, and how you managed the debt you took on.

> "Taking on technical debt is a legitimate engineering decision. What makes it debt rather than negligence is that it's *deliberate*, *documented*, and has a *plan*. Undocumented shortcuts aren't debt, they're just damage."

---

## 4. Questions to prepare for directly

| Question | Which story |
|---|---|
| "Tell me about a technical decision you're proud of." | 1 or 4 |
| "Tell me about a disagreement with a colleague." | 2 |
| "How do you handle unclear requirements?" | 3 |
| "How do you choose between technologies?" | 4 |
| "Describe a production incident you handled." | 5 |
| "How do you approach mentoring?" | 6 |
| "What do you look for in code review?" | 7 |
| "Tell me about a failure." | 8 |
| "How do you convince people?" | 9 |
| "Tell me about a time you had to compromise on quality." | 10 |
| "Why are you leaving your current role?" | **Prepare separately — see below** |
| "Where do you want to be in 3 years?" | Prepare separately |

**On "why are you leaving":** stay forward-looking and never negative about Bold. Something honest about scope, technical challenge, or the kind of systems you want to work on. Negativity about a current employer is the most reliable way to lose a behavioural round.

**On "why Switzerland / why us":** Swiss interviewers want to know you'll stay. Say it plainly and positively: you're relocating to Bern for the long term (February 2027), and you're choosing companies where your payments and reliability experience compounds — then one specific thing about *their* product or engineering you looked up (`career/01_switzerland_market_strategy.md` has the company research).

**Questions to ask them** — this is scored, and most candidates waste it:

- "What would make someone in this role clearly successful after six months?"
- "How are technical decisions made and recorded here — who decides, and do you write ADRs or design docs?"
- "What does the on-call and incident culture look like, and what did the last postmortem change?"
- "How often do you deploy, and what stops you deploying more often?"
- "What does the engineering ladder look like above senior, and what distinguishes the next level?"
- "What's the working language day to day, and how do teams handle German and English?"
- *At a consultancy:* "How are people matched to client projects, and what's the split between greenfield and legacy work?"

---

## 5. Today's work — write, don't read

- [ ] **2.5 hours** — Write out all 10 stories in full STAR form. **Actually write them.** A story you've only thought about collapses under follow-up.
- [ ] **1 hour** — Record yourself telling stories 1, 2, 3, 5, and 8. **90 seconds each, in English.** Play them back.
- [ ] **30 min** — For each story, write down the **two follow-up questions** you'd least want to be asked. Prepare those answers. *(Interviewers always go one level deeper than your prepared answer — the depth is the test.)*

**Create `MY_STORIES.md` in this folder and keep it. Reread it the morning of the interview.**

---

## 6. Self-check

1. Can you tell story 1 in 90 seconds without notes?
2. In each story, did you say "I" more than "we" in the Action?
3. Does every story have a quantified or concrete Result?
4. Do you have a real failure story with a systemic fix?
5. Do you have a story where you changed your mind?
6. Can you go two follow-ups deep on every story?
7. Do you have five questions to ask them?

**Tomorrow: web frameworks and system design practice.**
