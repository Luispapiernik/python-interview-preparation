# Ready to Interview — the Bar and the Critical Path

> "Am I ready?" has a measurable answer. Below are **thirteen items** that together cover what Swiss interview loops test: the screening call, technical depth, system design, and the formats (take-home, code review, the AI question, a live conversation with a stranger). The bar is **not** a gate for applying — applications start in week 1 because Swiss processes take three to six weeks. It tells you when you're at full strength for final rounds, and **what to do first when time runs short**.
>
> **The hub tracks it.** The *Ready* page lists the items; the ones marked *auto* tick themselves from your practice toggles and exam results, the rest you tick yourself — honestly. Check it on **day 49** and **day 70** of the Bern Sprint.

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

---

## 3. The critical path — when time runs short

If on day 49 fewer than six items are done, or a final round lands earlier than planned, work in this order. Each step is ranked by how often it decides an offer and by how cheap it is to fix:

1. **R1 core answers and R2 stories.** Every loop opens and closes with them, and a good part of the gap in your first interview was how answers were delivered, not what you knew (`00_START_HERE.md`). Cheapest, highest return.
2. **R3 pipeline.** No interviews without applications — keep 6–10 a week going whatever else slips.
3. **R4 evidence — P10.1 first.** The unknown-outcome story is your differentiator; then P1.1 and P1.2.
4. **R5 databases and R6 Python.** Databases were the flagged gap in your first interview; Python depth is assumed for the title.
5. **R9 — one design out loud: Drill 7.** Drop Drill 4 if you must.
6. **R13 — at least one mock with a person.** It's the only feedback you can't generate yourself.
7. **R8 — pypay public.** A repository with two proofs and an honest README beats a private one with ten.
8. Then R10, R11, R12 and R7.

**Cut first:** optional drills, semester-plan extras, P11.2, P11.3 and D11.5, and theory days for exams you've already passed (re-read their self-checks instead). **Never cut:** applications, the review queue, and sleep before an interview.

---

## 4. Switch to interview mode

When a real interview is booked within the next seven days, the sprint pauses for that company — the calendar is a default, not a cage.

| When | What |
|---|---|
| **As soon as it's booked** | Research the company: product, how it makes money, stack (job ad, engineering blog, GitHub), recent news. Map their stack to your CV lines. Pick the three stories that fit their values. Prepare five questions for them. |
| **Two days before** | Rehearse the format you'll face — take-home: re-read `career/05_take_home_and_code_review.md`; system design: one design out loud in their domain; coding: two katas against the timer; behavioural: the three stories out loud. One interview-simulator session on their likely topics. |
| **The day before** | Light: R1 answers once, pypay's two-minute pitch, logistics (link, quiet room, camera, water, CV open). Stop studying by the evening. |
| **On the day** | Fifteen minutes of warm-up out loud. In the interview: think aloud, ask one clarifying question before solving, write numbers down. |
| **Within two hours after** | Write down every question you were asked and how you answered. Misses go into the review queue; new questions into your notes for the simulator. |
| **The next day** | Resume the sprint where you left off. Don't try to catch up the missed days — drop optional items instead. |

**At the offer stage:** salary in 12 or 13 instalments, the pensum, pension (BVG) contributions above the minimum, vacation — `career/01_switzerland_market_strategy.md` §8 has what's normal.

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
