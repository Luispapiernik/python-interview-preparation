# Ready to Interview — the Bar and the Critical Path

> "Am I ready?" has a measurable answer. Below are **thirteen items** that together cover what Swiss interview loops test: the screening call, technical depth, system design, and the formats (take-home, code review, the AI question, a live conversation with a stranger). The bar is **not** a gate for applying: applications start in week 1, because Swiss processes take three to six weeks. It tells you when you're at full strength for final rounds, and **what to do first when time runs short**.
>
> **The hub tracks it.** The *Ready* page of the study site lists the items. The ones marked *auto* tick themselves from your practice toggles and exam results. The rest you tick yourself, honestly. Check it on **day 49** and **day 70** of the Bern Sprint (`career/00_BERN_SPRINT.md`, the 77-day calendar).
>
> **Where to find what:** §1 is the list. §2 says when each item is due. §3 is the order when you can't do everything. §4 is for the week of a real interview. §5 explains, item by item, how to do it and how to judge the result, with model answers for the core questions.

---

## 1. The bar

### Screening and story

- **R1 · Core answers in 90 seconds** — Out loud, no notes, each under 90 seconds: tell me about yourself; why Switzerland and why this company (`week4_architecture/05_leadership_star.md`); the unknown-outcome payment story; idempotency end to end; isolation levels and the lost update; asyncio vs threads vs processes; your salary range in one sentence (`career/01_switzerland_market_strategy.md` §8); three questions for them (`career/03_cv_and_applications.md` §8). Record each once; re-record anything over 90 seconds or with an "um" every sentence.
- **R2 · Eight STAR stories** — `MY_STORIES.md` holds eight stories, each under two minutes and each with a number: a technical decision, a conflict, incomplete information, a production incident, a code review, a mistake, influence without authority, delivering under pressure. Your evidence files are the best source.
- **R3 · Paperwork and pipeline** — The CV passes the text-layer test; LinkedIn shows Bern and Zurich; a salary range researched for each live process; reference letters requested; at least 20 applications sent and tracked.

### Technical depth

- **R4 · The evidence behind your stories** — P0.2, P1.1, P1.2 and P10.1 pass `evidence.py check`: timeouts and the unknown outcome, losing money four ways, the concurrent duplicate, the unknown outcome end to end. *(auto: practice P0.2 P1.1 P1.2 P10.1)*
- **R5 · Databases exam at 80 % or more** — base points; bonus sections don't count. *(auto: exam week1 80)*
- **R6 · Python exam at 80 % or more** — base points; bonus sections don't count. *(auto: exam week2 80)*
- **R7 · Architecture exam at 85 % or more** — the higher bar, because it defends claims already on your CV. *(auto: exam week5 85)*
- **R8 · pypay is public** — The repository is public, pinned on your GitHub profile and linked from the CV; the README gives a two-minute overview; `make prove` is green from a fresh clone; at least three ADRs carry your measured numbers.

### Design

- **R9 · Two payment designs, out loud** — Drill 4 (payment webhook processor) and Drill 7 (the payment processing core) from `week7_security_design/05_system_design_drills.md`, 35–45 minutes each, recorded, scoring at least five of the six checks at the end of that chapter.

### Formats

- **R10 · A timed take-home, shipped** — P11.1 done: submitted inside four hours, self-reviewed against the rubric, follow-up call prepared. *(auto: practice P11.1)*
- **R11 · A pull-request review, out loud** — D11.1 done: at least five of the eight blocking issues in 30 minutes. *(auto: practice D11.1)*
- **R12 · The AI answer, backed by your numbers** — D11.2 and D11.4 done: the 90-second answer recorded, with the numbers from your own LLM-call experiment. *(auto: practice D11.2 D11.4)*
- **R13 · Three mocks with a person** — One technical deep-dive, one system design, one full loop, each with someone who interviews people for a living or has recently (a former colleague, a friend at a target company, a peer from a meetup). Written feedback after each; the top point fixed before the next one.

---

## 2. When each item should be done

| Item | Expected by (Bern Sprint day) | Where it comes from |
|---|---|---|
| R3 Paperwork and pipeline | 28 | Days 1–3, then 6–10 applications a week |
| R4 Evidence | 20 | Practice days 6, 13 and 20 |
| R5 Databases ≥ 80 % | 14 | Exam day 14 (re-take on day 73 if needed) |
| R6 Python ≥ 80 % | 21 | Exam day 21 |
| R7 Architecture ≥ 85 % | 35 | Exam day 35 |
| R9 Two designs | 49 | Days 43–44 and the day-48 design doc |
| R10 Take-home | 47 | P11.1 on day 47 |
| R8 pypay public | 50 | Day 50 |
| R13 Human mocks | 67 | Days 31, 52 and 67 |
| R12 AI answer | 64 | D11.2 on day 40, D11.4 on day 64 |
| R2 STAR stories | 64 | One a week from practice days, finished on day 64 |
| R11 PR review | 66 | D11.1 on day 66 |
| R1 Core answers | 70 | Daily CV walk and simulator; final recordings on day 70 |

**On day 49** you should have about eight items (R3–R7, R9, R10 and most of R1). **On day 70**, all thirteen. Anything still open on day 70 is what days 71–76 are for.

**How to do the check (15 minutes, on days 49 and 70):** open the *Ready* page and go through the open items. For each, write one line: what's missing, how many hours it needs, and on which day you'll do it. An example:

```text
R9  Drill 7 done (5/6), Drill 4 missing      2 h    day 51, instead of the optional drill
R8  README missing, make prove green          3 h    day 50
R2  5 of 8 stories; conflict, mistake,
    influence missing                         3 h    one per practice day
```

If the hours are more than you have until the next important interview, go to §3. **An item is done or it isn't.** "Almost" is open: a story without a number, or a repository that only runs on your laptop, fails at the moment when you need it.

---

## 3. The critical path — when time runs short

If on day 49 fewer than six items are done, or a final round lands earlier than planned, work in this order. The ranking uses two questions: how often does this decide an offer, and how cheap is it to fix?

1. **R1 core answers and R2 stories.** Every loop opens and closes with them, and how an answer is delivered counts as much as what you know. Cheapest, highest return.
2. **R3 pipeline.** No interviews without applications. Keep 6–10 a week going, whatever else slips.
3. **R4 evidence, P10.1 first.** The unknown-outcome story is what distinguishes you; then P1.1 and P1.2.
4. **R5 databases and R6 Python.** Both come up in almost every backend loop, and Python depth is assumed for the title.
5. **R9, one design out loud: Drill 7.** Drop Drill 4 if you must.
6. **R13, at least one mock with a person.** It's the only feedback you can't generate yourself.
7. **R8, pypay public.** A repository with two proofs and an honest README beats a private one with ten.
8. Then R10, R11, R12 and R7.

**Cut first:** optional drills, semester-plan extras, P11.2, P11.3 and D11.5, and theory days for exams you've already passed (re-read their self-checks instead). **Never cut:** applications, the review queue, and sleep before an interview.

**An example.** A final round is booked in five days. Done: R3, R5, R6. You have about three hours a day, and a lighter last day, so 14 hours:

| Day | Work | Hours |
|---|---|---|
| 1 | The core answers, recorded twice each (R1) | 3 |
| 2 | Three stories that fit this company (R2) | 3 |
| 3 | P10.1: finish the evidence file, tell the story with its numbers (R4) | 3 |
| 4 | Drill 7 out loud (R9), then one hour on the company's stack | 3 |
| 5 | Weak points from the recordings; the day-before routine of §4 | 2 |

What isn't in the plan is as important: no new chapter, no new tool. The plan makes things you already know usable.

---

## 4. Switch to interview mode

### 4.1 The routine

When a real interview is booked within the next seven days, the sprint pauses for that company. The calendar is a default, not a cage.

| When | What |
|---|---|
| **As soon as it's booked** | Research the company (§4.2). Map their stack to your CV lines. Pick the three stories that fit their values. Prepare five questions for them. Ask the recruiter for the format: who will be there, how long, and is there coding? |
| **Two days before** | Rehearse the format you'll face. Take-home: re-read `career/05_take_home_and_code_review.md`. System design: one design out loud in their domain. Coding: two katas against the timer. Behavioural: the three stories out loud. Add one interview-simulator session on their likely topics. |
| **The day before** | Light: R1 answers once, pypay's two-minute pitch, logistics (link, quiet room, camera, water, CV open). Stop studying by the evening. |
| **On the day** | Fifteen minutes of warm-up out loud. In the interview: think aloud, ask one clarifying question before solving, write numbers down. |
| **Within two hours after** | Write down every question you were asked and how you answered (§4.3). Misses go into the review queue, new questions into your notes for the simulator. |
| **The next day** | Resume the sprint where you left off. Don't try to catch up the missed days. Drop optional items instead. |

A *kata* is a small coding exercise that you repeat; yours are in `practice/harness/katas`. The *review queue* is the hub's list of things to repeat.

### 4.2 The company page: 45 minutes, one page

Fill this in for every interview. The example is invented:

```text
COMPANY      Alpenpay, Zurich, about 120 people
PRODUCT      Shops accept cards with a phone instead of a terminal
MONEY        A percentage of each payment, plus a monthly fee for larger merchants
STACK        Job ad: Python, Django, PostgreSQL, Kafka, AWS. Blog: moved from Celery to Kafka in 2025
NEWS         Started in Austria in the autumn
THEIR HARD PROBLEM (my guess)
             Phones lose the network in the middle of a payment -> unknown outcomes, duplicates
MY MATCH     POS flows at Bold; HR/finance middleware; pypay proof P5
MY GAP       Kafka: not at work. Prepare: partitions, consumer groups, offsets in two minutes
STORIES      1 refactoring, 3 incomplete information, 5 incident
QUESTIONS    How do you find payments with an unknown outcome? What moved you from Celery to Kafka?
```

The sources: the product page and price list, the job ad, the engineering blog, their GitHub, and the news of the last six months. The two lines that help most are *their hard problem* and *my gap*. The first gives you a real reason for "why us?". The second is the question they'll most likely ask you.

### 4.3 The notes afterwards

Memory fades within hours, and the same questions return in the next company. One line per question:

```text
Q                                     My answer                      Grade  Next
"How does VACUUM work?"               explained dead tuples, forgot  2/4    review queue: week 1,
                                      transaction ID wraparound             wraparound
"Conflict with a colleague?"          Story 2, 2:40 min, too long    3/4    cut the situation to 2 sentences
"Kafka: what if a consumer dies?"     guessed                        1/4    read week 4, §4.3; answer in 60 s
```

After three interviews, sort the lines by grade. The topic that appears twice with 1 or 2 is your next study day.

### 4.4 At the offer stage

Compare offers as a whole, not by the monthly figure: is the salary paid in 12 or 13 instalments; the pensum (the percentage of a full-time job); the pension contributions above the legal minimum (BVG is the Swiss occupational pension); vacation; on-call and its payment; the notice period. `career/01_switzerland_market_strategy.md` §8 has what's normal.

Thank them, ask for the offer in writing and for a few days to decide. If you want to negotiate, make one clear request with a reason: "I'd like to accept. With the on-call duty, CHF ____ would make it an easy decision. Is that possible?" And tell other companies where you're in a late round that you have an offer and until when you must answer.

---

## 5. How to do each item, and how to judge it

### 5.1 R1: the core answers

90 seconds of calm speech are about 200 words. The method for each question: write five keywords, not sentences. Speak and record. Listen and mark every filler ("um") and every sentence you couldn't defend. Record again. **It passes when** it's under 90 seconds, starts with the answer, and would still stand after two follow-ups.

Below are models for the four technical ones. Learn the order of the ideas and say them in your own words. The others are elsewhere: "tell me about yourself" and the motivation questions in `week4_architecture/05_leadership_star.md` §4, the questions for them in `career/03_cv_and_applications.md` §8.2.

**The unknown-outcome payment story**

> "The hardest state in a card payment isn't 'declined', it's 'unknown'. We send an authorization to the acquirer and the connection times out. The bank may have approved it or never seen it. If I treat that as a failure and retry, the customer may be charged twice. If I treat it as a success, the merchant may hand over goods that nobody pays for.
>
> So 'unknown' is a real state in the model. Before the call, I store the payment as pending with our own reference. On a timeout, I mark it unknown. A background process then asks the acquirer for the status by that reference, or sends a reversal, which cancels the original if it exists and does nothing otherwise. The reversal is stored first and repeated until it's confirmed. If the process still can't decide, reconciliation with the settlement file does.
>
> The general rule: a timeout tells you nothing about what happened on the other side."

Add your number from P10.1 at the end: "In my lab I ran this with ____ lost responses, and ____ holds were left open."

**Idempotency end to end**

> "Idempotent means that doing the same thing twice has the same effect as doing it once. We need it because a client that gets no answer has to retry.
>
> The client creates a key for each *intention*, not for each attempt, and sends it with every retry. The server inserts the key into a table with a unique constraint, in the same transaction as the payment. So even if two identical requests arrive together, the database lets only one through. The other waits, sees the conflict, and returns the stored answer. If the same key arrives with a different body, that's a bug in the client and gets an error.
>
> It must hold at each hop. I pass a stable reference to the acquirer. Queue consumers store the message ID with their effect. Outgoing webhooks carry an event ID so that merchants can ignore repeats. And keys expire, so their lifetime must be longer than the longest retry."

**Isolation levels and the lost update**

> "Two requests read a balance of 100. One takes 80, the other 50. Both check 'enough money', both write, and the second write overwrites the first. That's a lost update.
>
> Isolation levels say which of these effects a transaction may see. PostgreSQL's default is read committed: each statement sees what was committed when the statement began. It doesn't stop this pattern, because the check happens in my code between two statements. Repeatable read gives the transaction one snapshot, and PostgreSQL aborts the second writer with a serialization error, so I must retry. Serializable also catches conflicts across different rows, again with retries.
>
> In practice I choose the smallest tool that fits. A conditional update, 'subtract 80 where the balance is at least 80', needs no higher level. If I need logic in between, SELECT FOR UPDATE locks the row. For rules that span several rows, I'd use serializable."

**asyncio, threads or processes**

> "First question: is the work waiting or computing? In standard CPython the GIL lets one thread execute Python code at a time. While a thread waits for the network, it releases the GIL.
>
> For waiting on many connections, asyncio is cheap: one thread, thousands of tasks, and switches only at `await`. The price is that everything must cooperate. One blocking call stops all tasks. Threads also work for waiting. They fit when the libraries are synchronous and the number is moderate, tens to a few hundred. But threads can switch anywhere, so shared data needs locks.
>
> For computing, I use processes, because each has its own interpreter and GIL. The price is memory and serialising the data between them. Or I use NumPy, which does the loop in C.
>
> And there's now a free-threaded build of Python without the GIL, officially supported since 3.14 but separate from the default one. I'd test the libraries before relying on it."

**The salary sentence:** "For this role in [city] I'm looking at CHF [low] to [high] gross per year, depending on the whole package. Does that fit your range?" Then stop talking.

### 5.2 R2: eight STAR stories

`MY_STORIES.md` is your private file; keep it out of the public repository. Use the page template and the skeletons in `week4_architecture/05_leadership_star.md` §3 and §5. **A story passes when** the situation takes at most two sentences, at least three actions start with "I", the result has a number or a checkable before/after, and you've answered its six follow-ups. One event may serve two questions, but in one loop use different stories.

### 5.3 R3: paperwork and pipeline

`career/03_cv_and_applications.md` has the commands for the text-layer test (§1), the LinkedIn fields (§4), the email for reference letters (§6) and the tracker (§7). **It passes when** the test prints no glued words, the requests to your three former employers are sent (a current employer comes at the offer stage), and the tracker has 20 rows with a next step in each open one.

### 5.4 R4–R7: evidence and exams

R4 is four practice projects. Each has a folder with an evidence file: your question, your prediction with a number, the wrong version and how it broke, the decision, the measurements. The check runs from `practice/`, with your folder's path:

```bash
python harness/evidence.py check <the folder you created for this project>
```

It fails until every section has content and at least one measured number. Then tick the project in the hub, and R4 ticks itself. **The real test:** can you tell each one in 60 seconds with its numbers, without opening the file?

For the exams, only base points count: 80 % of 100 base points is 80, whatever happened in the bonus sections. If you're below, don't repeat the exam the next day, because you'd test your memory of the answers. Send the misses to the review queue, study those sections, and repeat after at least a week.

### 5.5 R8: pypay is public

Do these checks with the eyes of a stranger:

1. In a new folder: `git clone`, then only what the README says, then `make prove`. Note each step that you had to know. That's a gap in the README.
2. Search the history for secrets, not only the current files. A tool such as `gitleaks` does it: `gitleaks git .` prints every suspicious string with its commit. A secret that was ever pushed must be replaced, not only deleted.
3. Nothing from your employers: no names of customers, no code, no internal URLs.
4. Ask somebody to read the README for two minutes and to tell you what the project proves. If they say "a payment app", the first paragraph is too general.

### 5.6 R9: two designs out loud

Take a sheet of paper, a timer and a recorder, and start from the requirements only. The six checks: estimated before designing; stated the main trade-off with both sides; told one request from start to end; answered "this box dies, then what?" for each box; named the signals you'd monitor; finished within 35 minutes. Listen to the recording for the score, because it counts only if you *said* it.

### 5.7 R10–R12: the formats

`career/05_take_home_and_code_review.md` is the playbook for the first two, and `tooling/14_ai_in_the_backend_role.md` for the AI question. The exercises are in `practice/U11_interview_formats.md`. The point of R10 is the hard stop: a submission after 4:40 hours doesn't count, even if it's better. Knowing what you can finish in four hours *is* the result.

### 5.8 R13: three mocks with a person

**Finding them.** Former colleagues who interview; engineers from meetups; a swap: you interview them, they interview you. A message that works:

```text
Hi [name], I'm preparing for senior backend interviews in Switzerland. Could you play the
interviewer for 45 minutes? I'll send you the questions and a one-page score sheet, so there's
nothing to prepare. Afterwards I'd like ten minutes of honest feedback. I'm happy to do the same
for you.
```

**The score sheet** you send with it, each line from 1 to 4, where 3 means "I'd hire":

```text
Answered the question that was asked            __
Technical depth: survived my follow-ups          __
Said clearly when they didn't know               __
Structure: I could follow without effort         __
English: I understood everything the first time  __
Would I want to work with this person?           __
The one thing to fix first: ______________________
```

`FINAL_MOCK_INTERVIEW.md` contains a complete set of questions. **It passes when** the feedback is written down and the "one thing" is fixed before the next mock. A friend who says "that was great" hasn't helped, so ask: "Which answer was the weakest?"

---

```quiz
Q: It's day 49 and four bar items are done. A final round is booked for day 56. What do you work on first?
- [ ] The second take-home rehearsal, so the format is fresh
- [x] The core answers and STAR stories out loud, then the evidence behind them
- [ ] All the remaining exams, in order
> The critical path starts with what every loop tests and what's cheapest to fix: the core answers and the stories. The evidence files make those stories concrete. Formats and remaining exams come later.
```

```quiz
Q: Your Databases exam shows 92/100 on the base sections and 0/20 on the two bonus sections. Is R5 met?
- [x] Yes — the bar uses base points only, so this is 92 %
- [ ] No — 92 out of 120 is below 80 %
- [ ] Only once the bonus sections are attempted
> Bonus sections are extra practice and never lower the score. The hub computes the bar from the base sections.
```

---

## Self-check

1. Name the four groups and the thirteen items.
2. Which items tick automatically in the hub, and from what data?
3. Which items should be done by day 49, and which by day 70?
4. Recite the critical path. Why do the core answers come first?
5. What do you do within two hours after an interview, and why?
6. What makes a core answer pass?

<details markdown="1">
<summary><strong>Answers</strong></summary>

**1.** *Screening and story:* R1 core answers in 90 seconds, R2 eight STAR stories, R3 paperwork and pipeline. *Technical depth:* R4 evidence for four projects, R5 databases exam, R6 Python exam, R7 architecture exam, R8 pypay public. *Design:* R9 two payment designs out loud. *Formats:* R10 timed take-home, R11 pull-request review, R12 the AI answer, R13 three mocks with a person.

**2.** R4, R10, R11 and R12 from the practice toggles of the named projects and drills. R5, R6 and R7 from the exam results, base points only. The other six you tick yourself.

**3.** By day 49: R3, R4, R5, R6, R7, R9, R10, and most of R1. By day 70: all thirteen.

**4.** Core answers and stories; applications; evidence with P10.1 first; databases and Python; one design (Drill 7); one mock with a person; pypay public; then the take-home, the review, the AI answer and the architecture exam. The core answers come first because every loop tests them, and because a few hours improve them visibly. No other item has both properties.

**5.** Write down every question, your answer and a grade, because after a day you'll remember only the ones that went well. The misses go into the review queue, and new questions into the simulator notes. The same questions often come back at the next company.

**6.** Under 90 seconds; the answer comes in the first sentence; every statement survives two follow-ups; and few filler words on the recording.

</details>
