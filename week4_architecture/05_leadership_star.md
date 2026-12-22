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

### 1.1 What the interviewer is doing

A **behavioural interview** asks about things you did, not things you know. The idea behind it: what a person did in a similar situation predicts what they will do next better than their opinion does. "How should one handle conflict?" tests vocabulary. "Tell me about a conflict you had" tests behaviour.

The interviewer writes notes while you talk, and scores them later against a list such as *ownership*, *judgement*, *communication*, *learning*. They can score only what they wrote down. So a good answer contains things that can be written down: a situation, a decision, a reason, an outcome.

### 1.2 The two failure modes

Both are common among strong engineers:

1. **Answering in the abstract.** "I think code review should focus on correctness and design." That's an opinion, not evidence. The interviewer cannot score it.
2. **Under-claiming.** You architected a vendor-agnostic middleware, led a DDD/hexagonal refactoring initiative, spearheaded cross-functional technical spikes, mentored juniors in a Python Studio, and ran on-call for a payment system. **Every one of those is a leadership story you didn't tell.**

| What the note-taker writes | Evidence? |
|---|---|
| "Believes in small PRs" | No: an opinion anybody could have |
| "Worked on a refactoring at Bold" | Weak: a topic, no action |
| "Proposed starting with one port around the AWS calls, because tests needed mocks; convinced the team by …" | Yes: an action, a reason, influence |

### 1.3 Leadership without the title

"Leadership" here doesn't mean managing people. It means that something changed because of you: you proposed a direction, unblocked a colleague, said no to a bad plan, took responsibility when something broke. Seniority is assessed on influence and judgement, not just technical depth, at a consultancy, a bank or a product company alike. **The stories are the evidence.**

Precision matters as much as confidence. Swiss interviewers often read understatement as competence and overclaiming as risk (`career/01_switzerland_market_strategy.md` §11). So say exactly what you did, no less and no more.

---

## 2. STAR — and how to do it well

### 2.1 The four parts

**STAR** is a structure for telling one real event so that a stranger can follow it.

| | | Share of the time |
|---|---|---|
| **S**ituation | Where were you, and what was the problem? Two sentences at most. | 10–15 % |
| **T**ask | What was *your* responsibility? One sentence. | 5–10 % |
| **A**ction | **What YOU did**, in order, and why. The decisions live here. | 60 % |
| **R**esult | The outcome, with a number where possible, plus what you learned. | 20 % |

**Target: 90 seconds.** At a normal speaking speed of about 140 words per minute, that is around 210 words: one page of notes in large letters. Longer and you lose them; shorter and it's thin. The interviewer will ask for more where they want more.

### 2.2 The three errors

- **Too much S and T.** Nobody is scoring your context-setting. Get to the Action within 25 seconds.
- **"We" instead of "I."** Team framing is generous and it costs you the point, because the interviewer can't tell what you did. Say "I proposed", "I decided", "I pushed back". Credit the team in the Result.
- **No result.** An action without an outcome doesn't demonstrate judgement.

"I" must also be true. If a colleague had the idea and you built it, say so: "A colleague proposed X; my part was …". One follow-up question is enough to find a borrowed idea.

### 2.3 A worked example, with your own project

The question: *"Tell me about a technical problem you investigated."* The facts below come from your fractal generator (`projects/01_fractales.md`).

**The weak version:**

> "I made a fractal generator in Python. We had some performance problems because of the GIL, so we used multiprocessing, and that made it a lot faster. It was a nice project and I learned a lot about concurrency."

What's wrong: "we" in a solo project; no decision; "a lot faster" is no number; "learned a lot" says nothing. After it, the interviewer has no notes.

**The strong version:**

> **[S]** "I wrote a command-line fractal generator as a personal project. The Mandelbrot image needs an independent calculation for each pixel, so it was slow in pure Python. **[T]** I wanted to use all the cores.
>
> **[A]** I measured threads and saw no gain, because the work is CPU-bound and the GIL lets one thread run Python code at a time. So I moved to processes. Then I looked at how the work is handed out. `Pool.imap` sends one item at a time by default, so every single pixel was serialised and sent to a worker, and that cost far more than the calculation. Larger chunks fix it, but not too large: pixels inside the set take much longer than those outside, so with one big chunk per core, the workers that get the middle of the image do most of the work while the others wait. I chose chunks of one twenty-fifth of the image.
>
> **[R]** On a 220 by 220 grid with four processes, that was about three times faster than the plain loop. With one pixel per message, it had been many times slower than the loop. What I took from it: measure the cost of coordination, not only of the work. And today I'd try NumPy before processes."

About 205 words. Read it again and notice:

- **S and T take three sentences.** No history of fractals.
- **Each action has a reason.** "Because the work is CPU-bound", "because pixels inside the set take longer".
- **It contains a dead end** (threads) and what it taught. Real stories have one.
- **The result has a number and its conditions, and an honest baseline.** The comparison is with the simple loop. "From 2.3 seconds to 0.03" sounds better, but 2.3 seconds was the badly tuned parallel version, and one question would reveal it. The last sentence names a better design, which shows self-assessment.

⚠️ Say "I measured" only after you have run the script in `projects/PROJECT_QA_BANK.md` §H.2 on your own machine. It compares the loop, threads and processes. Then say *your* numbers. A number you can't explain is worse than none.

### 2.4 When you don't have a number

Don't invent one. In order of preference:

1. **A measured number.** "Three times faster than the plain loop, on four cores."
2. **An honest range or shape.** "From minutes to seconds"; "roughly a third fewer". Add "as I remember it".
3. **A before/after that anyone can check.** "Before, the domain tests needed mocked AWS calls. After, they ran without any."
4. **A decision that changed.** "The team dropped option B because of the spike."

If the outcome was bad or unknown, say so, and say what you'd measure today. "I left before it was finished, so I don't know the final effect" is an acceptable result. A vague claim isn't.

### 2.5 The follow-ups are the real test

After your 90 seconds, the questions go deeper. Nearly all of them are one of these six, so prepare them for every story:

1. Why that option and not another?
2. What was *your* part exactly?
3. Who disagreed, and what was their best argument?
4. How do you know it worked?
5. What went wrong?
6. What would you do differently now?

"I don't remember the exact figure, but I'd find it in …" is a good answer. A confident guess that collapses at the next question isn't.

---

## 3. Your story bank — build this today

### 3.1 How to use this section

**The skeletons below contain only what your CV and this repo already say. Everything else is a marked blank, `____`, because only you know it.** Follow-up questions will find any story you can't go three levels deep on, so don't fill a blank with something that merely sounds good.

Aim for **8–10 stories**, each reusable for several questions. Write them out, then rehearse them out loud in English. For each story you get: what the question measures, the known facts, a weak version, a strong skeleton to complete, and the follow-ups to prepare.

⚠️ **The words around the blanks are a suggested shape, not facts about you.** "I proposed a one-day prototype" is in a skeleton because it is a typical good action. If you did something else, write that instead. Delete every sentence that isn't true.

If you can't fill the blanks of a story, you have two honest options: use another event you remember better, or use one of your personal projects and say that it's a personal project.

---

### Story 1 — Technical leadership / driving a decision

**Source: the DDD + Hexagonal Architecture refactoring at Bold.co.**

**What it measures:** can you see a structural problem, choose a realistic path, and bring others along while features still have to ship?

**Known facts:** your CV names the refactoring towards DDD and hexagonal architecture. The starting point used in the skeleton (business rules mixed with calls to the AWS SDK, the library that talks to AWS, so that every test needed mocks) is the usual one: confirm that it was yours, or replace it. *Hexagonal architecture* means that the business rules talk to interfaces ("ports"), and AWS sits behind an implementation ("adapter") that can be replaced in a test (`week5_architecture/03_hexagonal_clean_onion.md`).

**Weak:** "We had legacy code, so we introduced DDD and hexagonal architecture and the code became much cleaner."

**Strong skeleton:**

> **[S]** "At Bold, the payment processing code mixed business rules with AWS calls. Every change was risky, and a test of a simple rule needed mocked AWS services. **[T]** I ____ *(proposed it / was asked to lead it)*, and my responsibility was ____.
>
> **[A]** I didn't suggest a rewrite, because a payment system can't stop. I started with one boundary: ____ *(which one)*, because ____ *(why first: most changes? most bugs?)*. I put an interface there, moved the AWS code behind it, and kept the behaviour the same with ____ *(which tests)*. The objection I heard was ____ *(for example: features have priority)*, and I answered it by ____.
>
> **[R]** Afterwards ____ *(before/after: how the tests ran, time to add a terminal model, incidents)*. What I'd do differently is ____."

**Prepare for:** Why hexagonal and not only better mocks? Which part did you deliberately *not* refactor? How did you review that behaviour didn't change? Who was against it, and was that person partly right?

**This is your strongest story.** It covers technical leadership, architecture, influence without authority and pragmatism. Invest the most time here.

---

### Story 2 — Conflict resolution *(explicitly on their checklist)*

**Source: a technical disagreement about architecture, tooling or approach.**

**What it measures:** can you disagree without damage? The interviewer is imagining you in *their* team.

**Known facts:** none in the repo. You must choose the event: ____.

**Weak:** "A colleague wanted to use X, but I explained why Y was better and in the end they agreed." You were right, they were wrong, and nothing was learned.

**Strong skeleton:**

> **[S]** "We had to choose ____. A colleague preferred ____ and I preferred ____. **[T]** We both owned the result, so we needed a decision by ____.
>
> **[A]** First I repeated their argument in my own words, to check that I understood it: ____ *(their best point)*. I found that we agreed on the goal, ____, and disagreed about ____ *(a risk? a cost?)*. So instead of arguing, I proposed ____ *(a one-day prototype, a measurement, a written comparison)*, and we agreed beforehand what result would decide it.
>
> **[R]** The result was ____, so we chose ____. ____ *(What changed in your view? How is the working relationship?)*"

**Were you wrong?** *A story where you changed your mind is stronger than one where you won.* It shows that you update on evidence, which is what people want in a senior colleague.

**Prepare for:** What if the prototype hadn't settled it? (Decide by who carries the consequences, write the decision down, and support it fully even if it wasn't yours.) What would your colleague say about this story?

⚠️ **Never disparage a former colleague.** The interviewer is silently modelling how you'd describe *them* later.

---

### Story 3 — Working with incomplete information *(explicitly on their checklist: "Lack of info case")*

**Source: the cross-functional spikes at Bold, or the vendor-agnostic middleware at Headcount365, where external APIs were undocumented.**

**What it measures:** do you freeze, do you guess silently, or do you reduce uncertainty in a controlled way?

**Known facts:** at Headcount365 you built middleware for HR and finance data across different external APIs, with idempotency and consistency as goals, and with error reconciliation workflows. Vendor-specific code sat behind one common interface.

**Weak:** "The requirements weren't clear, so I asked the product manager and then implemented it."

**Strong skeleton:**

> **[S]** "At Headcount365 I had to integrate ____ *(type of vendor)*, and its documentation didn't say ____ *(one specific gap: what an error code means, whether a retry creates a duplicate)*. **[T]** I had to deliver ____ by ____.
>
> **[A]** I listed what we didn't know and sorted it by the damage of being wrong. The dangerous one was ____. I tested it by ____ *(experiment in the sandbox, question to the vendor)*. For what stayed open, I ____ *(kept the vendor code behind an adapter, logged unknown answers, ran a reconciliation)*, so that a wrong assumption would be visible and cheap to change. I wrote the assumptions down and shared them with ____.
>
> **[R]** ____ *(which assumption turned out wrong, how you noticed, what it cost)*."

> **The senior insight to land:** "I try to classify the decision first. If it's reversible, I'd rather make it quickly and learn than block on certainty, because the cost of being wrong is one refactor. If it's hard to reverse, such as a shard key, a public API contract or a data model, I'll spend real time getting alignment, because the cost of being wrong there is a migration project. Treating those two the same is how teams either move too slowly or paint themselves into corners."

(A *shard key* is the column that decides on which database server a row is stored.)

**Prepare for:** Name one quirk of one vendor. How did you know that you had asked enough? What did you decide not to build?

---

### Story 4 — Tech stack choice reasoning *(explicitly on their checklist)*

**Source: FastAPI + Celery + RabbitMQ at Guane, or a database/queue choice.**

**What it measures:** do you choose by criteria, or by fashion and habit?

**Known facts:** microservices at Guane with FastAPI and asynchronous task queues, Celery with RabbitMQ. Who made the choice isn't recorded: ____.

**Weak:** "We used FastAPI because it's fast and modern."

**Strong skeleton:**

> **[S]** "At Guane we needed ____ *(what: long tasks behind an API?)*. **[T]** I ____ *(chose / evaluated / inherited)* the stack.
>
> **[A]** The options were ____ and ____. The criteria were ____: what the team already knew, how much work it is to operate, and ____ *(retries? routing? volume?)*. I rejected ____ because ____, although it was better at ____.
>
> **[R]** It held up well for ____. The weak point was ____. Today I'd ____."

If you inherited the choice, say so and answer the better question: "Would I choose it again?" You can argue it with real knowledge: RabbitMQ fits job distribution with routing and retries; a log such as Kafka would add replay, which background jobs rarely need; a managed queue would remove the operations work (`week4_architecture/02_pubsub_messaging.md` §4).

> **The framing that scores:** "I try to make the *criteria* explicit before evaluating options, because otherwise you rationalise toward whatever you already wanted. And I weight operational burden heavily: a technically superior tool nobody on the team can debug at 3am is the wrong choice."

**Prepare for:** What would have made you choose the other option? What did it cost to run? What did you get wrong?

---

### Story 5 — Production incident

**Source: your on-call rotation at Bold: *"triaged, debugged, and routed complex production incidents, frequently deploying critical hotfixes."***

**What it measures:** are you calm, do you protect users first, do you communicate, and does the system get better afterwards?

**Known facts:** an on-call rotation on a payment system; triage, routing, hotfixes. The specific incident is yours: ____.

**Weak:** "There was a bug in production, I found it in the logs and fixed it in one hour."

**Strong skeleton, told as a timeline:**

> **[S]** "I was on call when ____ *(alert or report)*. The effect was ____ *(who couldn't do what, how many)*. **[T]** My part was ____ *(first responder, investigator, the one who deployed the fix)*.
>
> **[A]** At first I checked ____ to see how large it was, and told ____ *(whom)*. The quickest safe way to stop it was ____ *(rollback, flag, hotfix)*, and I chose it over ____ because ____. Then I looked for the cause: ____ pointed to ____. Before I deployed the fix I verified it by ____.
>
> **[R]** Users were unblocked after ____, and the full fix was out after ____. We found that ____ had let it through, so we ____ *(alert, test, limit, runbook)*, and since then ____."

> **The senior distinction:** "The first job in an incident is to stop the bleeding, not to understand it. I'll take a mitigation I don't fully understand over a root cause I do, if the mitigation is safe; understanding can happen after customers are unblocked. What I won't do is skip the postmortem, because an incident you don't learn from is one you'll have again."

**Prepare for:** How did you know it was really fixed? Were any payments left in a wrong state, and how did you find them? Why didn't an alert catch it earlier? Who decided on the hotfix? The order of work in an incident is in `week4_architecture/04_sdlc_methodologies.md` §3.

---

### Story 6 — Mentoring

**Source: *"Mentored junior developers in the Python Studio"* at Team International.**

**What it measures:** do people get better around you, or only the code?

**Known facts:** you mentored junior developers in the Python Studio. The person and the problem: ____.

**Weak:** "I helped the juniors with their questions and reviewed their code."

**Strong skeleton:**

> **[S]** "In the Python Studio at Team International I mentored a junior developer who ____ *(one concrete difficulty: large PRs, afraid to ask, copied solutions)*. **[T]** My goal was that they could ____ alone.
>
> **[A]** I first watched how they worked and saw that the real problem was ____. We ____ *(paired once a week, reviewed together)*. I asked questions instead of giving the answer, for example ____. When ____ didn't work, I changed to ____.
>
> **[R]** After ____ *(time)*, they ____ *(something visible: first feature alone, reviewing others)*. I learned that ____ about explaining."

**How do you avoid just doing it for them?** One workable method, if you use it: the learner has the keyboard, you ask what they expect to happen before they run the code, and you give a hint only after they have tried for an agreed time.

**Prepare for:** What about someone who didn't improve? What did they teach you? Don't give names or private details of the person.

---

### Story 7 — Code review *(explicitly on their checklist)*

**What it measures:** technical priorities and how you treat people, in one question.

**Known facts:** you did code reviews as a full-time employee; the interviewer's own notes say so. The concrete catch: ____.

**Weak:** "I check that the code is clean and follows the standards."

**Say the order first.** What you look for, most important first:

1. Does it solve the right problem, and is the approach sound?
2. Is it correct in the hard cases: errors, retries, concurrency, money, permissions?
3. Would the tests fail if the code were wrong?
4. Will someone else understand it in a year?
5. Style: never, because tools do that.

**Then give the evidence:**

> "One review that mattered: a pull request that ____. The tests were green. I noticed ____ *(what)*, which would have caused ____. I wrote ____ *(how you phrased it)*, and the author ____. Since then we ____ *(a test, a checklist entry, a rule)*."

**When the whole approach is wrong,** don't write forty comments. Talk to the author the same day, say what is good, explain the one problem, and offer to sketch the alternative together. Then ask why it was found so late: a ten-minute design talk before the code would have saved both of you the work.

**When it happens to you:** ask for the scenario in which your version fails. If there is one, thank them and change it. If there isn't, explain your reason and let the difference be a suggestion.

> "I separate blocking comments from suggestions explicitly. Ambiguity there is what makes reviews feel adversarial: the author can't tell if they're being asked or told."

Say that you *introduced* this in a team only if you did. A full practice review is in `career/05_take_home_and_code_review.md` §10.

---

### Story 8 — A mistake you made

**Non-negotiable. You will be asked, and a weak answer here is costly.**

**What it measures:** honesty, ownership, and whether you turn errors into protection.

**Known facts:** none for work. Choose a **real** one with actual consequences: ____.

**Weak:** "I care too much about quality." It's a non-answer and reads as evasive. Equally weak: a mistake that was really somebody else's, or one so small that nothing happened.

**Strong skeleton:**

> **[S]** "In ____ I ____ *(the mistake, in one plain sentence, with 'I')*. **[T]** I was responsible for ____.
>
> **[A]** I noticed it when ____. I told ____ *(whom, how quickly)* before I had a full explanation. Then I ____ *(limited the damage, repaired it)*.
>
> **[R]** The cost was ____. Being careful isn't a fix, so I ____ *(a test, a check in CI, a constraint, a review rule)*, and that has since ____."

**A real fallback from your projects:** in the comics translator, you never measured accuracy per stage (`projects/03_comics_translator.md`). "I built five stages in a row and could only judge the final image. So I couldn't say which stage to improve. Today I'd label fifty pages first and measure each stage." It's true and shows learning, but it had no consequences for others, so prefer a work story.

> The attitude to show: "I tell people fast. The instinct to quietly fix something before anyone notices is the one that turns a small problem into an incident." Say it only next to an event in which you did it.

**Prepare for:** Why did nothing stop you? How did people react? Has it happened again?

---

### Story 9 — Influence without authority

**Source: freelance work, or driving the technical debt initiative at Bold.**

**What it measures:** can you get something adopted when you can't order it?

**Weak:** "I presented my idea and everybody liked it."

**Strong skeleton:**

> **[S]** "At ____, I saw that ____ was costing us ____. **[T]** It wasn't my decision; ____ had to agree.
>
> **[A]** I first asked ____ what mattered to them, and it was ____, not what I had expected. So I ____ *(measured the cost, built a small prototype, found the person whose problem it solved)*. I proposed a small trial: ____, with a way back. ____ was sceptical because ____, and I changed ____ in the plan.
>
> **[R]** ____ *(adopted, partly adopted, rejected)*. ____ now uses it without me."

"Rejected, and they were right because …" is also a good ending. If you use the refactoring for story 1, choose a different event here, or tell only the persuasion part.

**Prepare for:** Who said no? What did you give up to get agreement?

---

### Story 10 — Delivering under pressure / trade-off

**What it measures:** can you cut scope on purpose, and protect what must not be cut?

**Known facts:** a high-growth environment at Bold, with new terminal models to support. The delivery: ____.

**Weak:** "We had a tight deadline, so I worked late and we made it." That shows stamina, not judgement.

**Strong skeleton:**

> **[S]** "We had to deliver ____ by ____ because ____. **[T]** I saw that the full scope wouldn't fit.
>
> **[A]** I split it into what must be right from day one, ____ *(for payments: correctness, no double charge)*, and what could be simple at first, ____. I told ____ the options and what each would cost. We shipped ____ and wrote down the shortcut with ____ *(a ticket, a condition for repaying it)*.
>
> **[R]** We delivered on ____. The debt was ____ *(repaid when? still there, why?)*."

> "Taking on technical debt is a legitimate engineering decision. What makes it debt rather than negligence is that it's *deliberate*, *documented*, and has a *plan*. Undocumented shortcuts aren't debt, they're just damage."

**Prepare for:** What did you refuse to cut? Would you make the same cut again?

---

## 4. Questions to prepare for directly

### 4.1 The question bank: what each question measures

| Question | What it really measures | Which story | Don't |
|---|---|---|---|
| "Tell me about a technical decision you're proud of." | Judgement: options, criteria, consequences | 1 or 4 | Describe only the solution |
| "Tell me about a disagreement with a colleague." | Can they work with you on a bad day? | 2 | Win the argument again |
| "How do you handle unclear requirements?" | Do you reduce risk or wait? | 3 | Answer in general; tell the case |
| "How do you choose between technologies?" | Criteria before preference | 4 | List features |
| "Describe a production incident you handled." | Calm, priorities, communication, learning | 5 | Stop at the fix |
| "How do you approach mentoring?" | Do you make others stronger? | 6 | Talk only about answering questions |
| "What do you look for in code review?" | Priorities, and respect | 7 | Start with style |
| "Tell me about a failure." | Honesty and repair | 8 | Choose a hidden strength |
| "How do you convince people?" | Listening, evidence, patience | 9 | Say that good arguments win |
| "Tell me about a time you had to compromise on quality." | Do you know what must not be cut? | 10 | Claim that you never do |
| "What feedback have you received that was hard to hear?" | Can you change? | 8 or 2 | Say that you don't remember any |
| "Tell me about a time you said no." | Courage, and offering alternatives | 10 or 9 | Sound proud of blocking |
| "Tell me about something you learned quickly." | How you learn, not that you learn | 3 | List courses |
| "Why are you leaving your current role?" | Risk: will you leave us in the same way? | §4.3 | Complain |
| "Where do you want to be in 3 years?" | Does this job fit your direction? | §4.3 | Name their manager's job |

When you hear a question, give yourself three seconds. Decide what it measures, choose the story, and say the topic in the first sentence: "Yes, that was the payment refactoring at Bold." A short pause sounds thoughtful. If you didn't understand, ask: "Do you mean a technical disagreement or a personal one?"

### 4.2 "Tell me about yourself"

This is almost always the first question. It isn't a request for your life story. They want to know who you are professionally, and why this conversation makes sense. Use 60–90 seconds and three steps: **now, before, why here**.

> "I'm a senior backend engineer working in Python. At the moment I'm at Bold, where I work on payment processing for POS terminals on AWS, including authorizations, voids and reversals, and I share the on-call rotation. Before that I built middleware at Headcount365 that connected HR and finance systems from different vendors, where the hard part was idempotency and reconciliation. I studied physics, which is where my interest in getting things exactly right comes from.
>
> I'm looking for a role where payments and reliability are central, and ____ *(one specific thing about this company)* is why I wanted to talk to you."

The facts come from your CV. The two opinions, what the hard part was and what physics gave you, are suggestions: keep them only if they're true for you. Change the order for the company: for an integration-heavy role, start with the middleware. End with the reason for this company, so the next question goes where you are prepared.

### 4.3 The two motivation questions

**On "why are you leaving":** stay forward-looking and never negative about Bold. Something honest about scope, technical challenge, or the kind of systems you want to work on. Negativity about a current employer is the most reliable way to lose a behavioural round, because the listener hears how you'll speak about them. The shape is: one good thing about the present, then what you're moving *toward*.

> "I've learned a lot at Bold about running payments in production. The next step I want is ____ *(true for you: scope, scale, ownership)*, and I'm relocating to Bern, so it's the right moment to look for it here."

**On "why Switzerland / why us":** Swiss interviewers want to know you'll stay. Say it plainly and positively: you're relocating to Bern for the long term (February 2027), and you're choosing companies where your payments and reliability experience compounds. Then add one specific thing about *their* product or engineering you looked up (`career/01_switzerland_market_strategy.md` has the company research). "One specific thing" means something that would be wrong for a competitor: a product, a talk by their engineers, a technical choice in the job ad.

**On "in 3 years":** describe the work, not a title. "I'd like to be the person who owns a critical part of a payment system, whose designs others can build on, and who has helped a few colleagues grow. Whether that's called staff or lead matters less to me." Change it if it isn't true for you.

### 4.4 Questions to ask them

This is scored, and most candidates waste it. Ask two or three, and listen to the answers, because you're choosing too.

| Question | What the answer tells you |
|---|---|
| "What would make someone in this role clearly successful after six months?" | Whether they know why they're hiring |
| "How are technical decisions made and recorded here? Who decides, and do you write ADRs or design docs?" | How much influence you'd have |
| "What does the on-call and incident culture look like, and what did the last postmortem change?" | A concrete change is a good sign; "we don't really have incidents" isn't |
| "How often do you deploy, and what stops you deploying more often?" | The honest state of testing and process |
| "What does the engineering ladder look like above senior, and what distinguishes the next level?" | Whether you can grow without becoming a manager |
| "What's the working language day to day, and how do teams handle German and English?" | How your first year would feel |
| *At a consultancy:* "How are people matched to client projects, and what's the split between greenfield and legacy work?" | What you'd really work on (*greenfield* means a new system without old code) |

---

## 5. Today's work — write, don't read

- [ ] **2.5 hours** — Write out all 10 stories in full STAR form. **Actually write them.** A story you've only thought about collapses under follow-up.
- [ ] **1 hour** — Record yourself telling stories 1, 2, 3, 5, and 8. **90 seconds each, in English.** Play them back.
- [ ] **30 min** — For each story, write down the **two follow-up questions** you'd least want to be asked. Prepare those answers. *(Interviewers often go one level deeper than your prepared answer, because the depth is the test.)*

**Create `MY_STORIES.md` in this folder and keep it. Reread it the morning of the interview.** This repo is public, but the file stays private: its name is already in `.gitignore`, the list of files that Git doesn't track. Even so, leave out confidential details of employers, customers and colleagues.

### 5.1 The page to copy for each story

```text
STORY ___: ________________________   Use for: ____________________

S  (2 sentences)  ______________________________________________
T  (1 sentence)   My responsibility was ________________________
A  1. I _____________________ because __________________________
   2. I _____________________ because __________________________
   3. What didn't work: ________________________________________
R  Outcome (number or before/after): ___________________________
   What changed afterwards: ____________________________________
   What I'd do differently: ____________________________________

Two questions I don't want:
   1. ______________________ → my answer: ______________________
   2. ______________________ → my answer: ______________________
```

### 5.2 How to work through it

1. **Collect before you write.** Spend 15 minutes on old calendars, your own notes and commit titles. Look for days when something broke, was decided or was argued about.
2. **Fill in the facts first,** without good sentences. A blank that stays empty tells you which story to replace.
3. **Write the 200 words.** Then underline every "we" in the Action, and decide for each whether it was you.
4. **Tell it without the paper.** Don't learn it word for word: you'd sound like a recording, and one interruption would throw you off. Remember only the three actions and the result.
5. **Play it back and check four things:** the Action starts before 25 seconds; the length is 75–110 seconds; there is a result; a person who doesn't know the project could follow it.
6. **Rehearse the ending.** Finish with the result or the lesson, then stop talking. "So, yeah, that's basically it" weakens a good story.

**If you have only one hour,** do stories 1, 5 and 8. They cover the most common questions: a decision, an incident, a failure.

---

## 6. Self-check

1. Can you tell story 1 in 90 seconds without notes?
2. In each story, did you say "I" more than "we" in the Action?
3. Does every story have a quantified or concrete Result?
4. Do you have a real failure story with a systemic fix?
5. Do you have a story where you changed your mind?
6. Can you go two follow-ups deep on every story?
7. Do you have five questions to ask them?
8. What does each letter of STAR contain, and which one gets most of the time?
9. What do you say when you don't have a number for the result?
10. What is "Tell me about a disagreement with a colleague" really measuring?

<details markdown="1">
<summary><strong>Answers</strong></summary>

**1.** Yes, if a recording shows 75–110 seconds, the Action begins before second 25, and you didn't stop to search for a fact. If it's too long, cut the Situation first.

**2.** Count them in the recording. Each "we" in the Action should be a real joint action. If something was a colleague's idea, say so and then say what your part was.

**3.** Accept one of these: a measured number, an honest range, a before/after that can be checked, or a decision that changed. "It went well" fails.

**4.** It passes if the mistake was yours, it had a cost, you told someone quickly, and a test, check, alert or rule exists because of it. "I'm more careful now" isn't a systemic fix.

**5.** It passes if you can say what you believed before, which evidence changed it, and what you did afterwards. It can be the same event as story 2 or story 4.

**6.** Test it with the six questions in §2.5: why not another option, your exact part, who disagreed, how you know it worked, what went wrong, what you'd change. For the two you fear most, the answers should be written down.

**7.** Take them from §4.4, and change at least one so that it fits this company only. Take five, because some will be answered during the conversation.

**8.** Situation: the problem in two sentences. Task: your responsibility. Action: what you did and why, about 60 % of the time. Result: the outcome and the lesson, about 20 %.

**9.** An honest range or shape ("from minutes to seconds, as I remember it"), a before/after, or the decision that changed. Never an invented figure. You can add what you'd measure today.

**10.** Whether they could work with you when you disagree: do you understand the other argument, find a way to decide by evidence, and keep the relationship? Winning isn't the point.

</details>

**Tomorrow: web frameworks and system design practice.**
