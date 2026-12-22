# Day 28 — Full Mock Interview

> A simulated EPAM senior technical interview, structured to mirror the one you already had — same section order, same emphasis, with **extra weight on every area you scored below 3/4**.
>
> **How to run this:** 2 hours, timed, out loud, in English, recorded. Ideally with another person reading the questions. If alone, record yourself answering before checking anything. **Do not read ahead.**
>
> **Score sheet is at the end.**

---

## Section 1 — Warm-up and background (10 min)

1. Walk me through your background. *(Target: 2 minutes. Not a chronological CV recital — a narrative that lands on why you're a fit for senior backend work.)*
2. Tell me about the most technically interesting system you've built.
3. What are you looking for in your next role?

---

## Section 2 — Python Core (25 min)

4. Explain the GIL — what it is, why it exists, what it means practically. ⚠️
5. Name three circumstances under which the GIL is released.
6. Does the GIL make `counter += 1` thread-safe? Justify at the bytecode level.
7. Threads, processes, asyncio — how do you choose? Give a scenario for each.
8. What changed in Python 3.13, 3.14 and 3.15 regarding the GIL and multiprocessing defaults?
9. What's the difference between a coroutine, a task, and a future?
10. **When would you create two event loops?** ⚠️
11. `gather` vs `TaskGroup` — what happens to siblings when one fails?
12. You have a CPU-bound function in a coroutine. Where does it go and why isn't a thread pool the answer?
13. Write a `@retry` decorator with exponential backoff. *(Live, 10 min, narrate.)*
14. What does `functools.wraps` preserve and what breaks without it?
15. Given `class D(B, C)` where both inherit `A` — what's the MRO? Show the C3 merge. Why is `A.__init__` called once?
16. Why does Python need both reference counting and a cycle collector?
17. How would you debug a memory leak in a long-running service?

---

## Section 3 — Databases (30 min) ⚠️⚠️ *the flagged area — expect the most time here*

18. Explain the ACID properties. Which is arguably not the database's responsibility? ⚠️
19. What's PostgreSQL's default isolation level, and what specifically can go wrong at it?
20. Define write skew. Which isolation level prevents it, and how?
21. What is SQLSTATE 40001 and whose problem is it?
22. Explain the CAP theorem. Why is "pick two of three" misleading? ⚠️
23. How does the C in CAP differ from the C in ACID?
24. What's PACELC, and how would you classify Postgres with async replicas?
25. Here is a query plan *(hand them B2 from `exams/EXAM_week1.md`)*. Read it and tell me what's wrong. ⚠️
26. What's the difference between `EXPLAIN` and `EXPLAIN ANALYZE`? Any dangers in production?
27. You have an index on `(a, b, c)`. Which queries can use it?
28. Name five reasons Postgres might correctly ignore an index.
29. When would you use a trigger, and when would you avoid one? ⚠️
30. What's the difference between a `FUNCTION` and a `PROCEDURE` in Postgres?
31. Your database is saturating and traffic will triple. Walk me through your approach. ⚠️
32. A user saves a profile and sees stale data. Diagnose it and give three fixes.
33. Name four things you lose when you shard.
34. How do you add a NOT NULL foreign key to a 500M-row table without downtime?

---

## Section 4 — Architecture and design (25 min)

35. Explain the Publisher/Subscriber model. How does it differ from a point-to-point queue? ⚠️
36. What's the difference between Pub/Sub and the Observer pattern?
37. Explain the three delivery semantics. Is exactly-once achievable?
38. How do you atomically update a database and publish an event? ⚠️
39. What's a DLQ and what happens without one?
40. Kafka vs RabbitMQ vs SQS/SNS — when would you use each?
41. When would you extract a microservice from a monolith? What does it cost?
42. What's the Saga pattern? Why not 2PC?
43. Explain dependency inversion and how it affects testability.
44. Which GoF patterns are redundant in Python, and why?
45. **Design a payment processing system for POS terminals.** *(20 min, on a whiteboard or paper. Use the 7-phase framework.)*

---

## Section 5 — Infrastructure (25 min)

46. Containerization vs virtualization — what's actually virtualised in each? ⚠️
47. Here's a Dockerfile *(hand them A3 from `exams/EXAM_week3.md`)*. What's wrong with it?
48. How do two containers communicate by name? Do you need to publish ports?
49. What's your experience with Infrastructure as Code? ⚠️⚠️
50. What is Terraform state, why is it required, and why must it be locked?
51. `count` vs `for_each` — what's the failure mode?
52. Terraform vs CloudFormation vs CDK — when each?
53. Describe a system you've built on AWS. ⚠️
54. SQS vs SNS vs EventBridge vs Kinesis. Design fan-out to three consumers.
55. What are your cloud security principles?
56. Why must a Lambda handler be idempotent? Why does Lambda + RDS need a proxy?
57. Blue/green vs canary vs feature flags — when each?
58. Why does rolling deployment require backward compatibility?
59. Merge vs rebase — and the golden rule.
60. SIGTERM vs SIGKILL. Why does this matter for containers?
61. "The server is slow." Walk me through your diagnostic process.

---

## Section 5b — Architecture depth (25 min) ⚠️⚠️ *CV claims — expect these*

> **Run this section only after Week 5.** On the Day 28 diagnostic pass, skip it and note the gap.

45a. Your CV mentions Domain-Driven Design. What does that mean to you in practice? ⚠️
45b. **What is an aggregate?** ⚠️⚠️ *(The definitional question. Consistency boundary, one-per-transaction.)*
45c. Give me an invariant that belongs inside a Payment aggregate — and one that deliberately shouldn't. Why?
45d. What's a bounded context? Why can't there be one universal Customer model?
45e. Why is a bounded context a better service boundary than a technical layer?
45f. What's an Anticorruption Layer? Have you built one? ⚠️
45g. Entity vs value object. Why must value objects be immutable?
45h. **Explain hexagonal architecture.** What's a port, what's an adapter? ⚠️⚠️
45i. Driving vs driven — which does the application implement and which does it define?
45j. **Where do the port interfaces live, and why does it matter?** ⚠️
45k. What's the difference between hexagonal, clean, and onion architecture? ⚠️
45l. How do you stop the architecture decaying? What's a fitness function?
45m. What does this architecture cost, and when would you not use it? ⚠️
45n. What's an anemic domain model? Have you written one?
45o. Which GoF patterns are redundant in Python?
45p. Walk me through the refactoring project on your GitHub. ⚠️ *(3 min, rehearsed)*
45q. Tell me about an architectural decision you regret.
45r. How do you get refactoring prioritised when the roadmap is full?

---

## Section 6 — Process and testing (15 min)

62. Unittest vs pytest — pros and cons.
63. Integration test vs E2E test — what's the difference and when do you use each?
64. What's the right code coverage target? ⚠️ *(trap question)*
65. Stub vs mock vs fake. When does asserting on mocks become a problem?
66. Describe TDD and tell me honestly how you use it.
67. What methodologies have you worked with?
68. **What is Waterfall, and when is it the right choice?** ⚠️
69. Scrum vs Kanban — and what does a WIP limit actually accomplish?
70. What are the DORA metrics?

---

## Section 7 — Behavioural (20 min) ⚠️⚠️

71. Tell me about a technical decision you drove that others initially disagreed with. ⚠️
72. Describe a conflict with a colleague and how you resolved it. ⚠️
73. How do you proceed when requirements are unclear or missing? ⚠️
74. Walk me through how you chose a technology for a project. What did you reject? ⚠️
75. Tell me about a production incident you handled.
76. What do you look for in a code review? How do you deliver hard feedback? ⚠️
77. Tell me about a significant mistake you made. ⚠️
78. How have you mentored someone?
79. Why are you leaving your current role?
80. **What questions do you have for me?** ⚠️ *(Scored. Have five.)*

---

# Score Sheet

Rate each **section** 1–4 using EPAM's own scale:

| | Meaning |
|---|---|
| **1** | Novice — significant gaps, couldn't answer core questions |
| **2** | Intermediate — knows the concepts, thin on depth and trade-offs |
| **3** | Strong — fluent, gives trade-offs, connects to real experience |
| **4** | Expert — teaches the interviewer something; anticipates follow-ups |

| Section | Previous | Target | Attempt 1 (day 28) | Attempt 2 (day 35) |
|---|---|---|---|---|
| Python Core | 3 | **4** | ___ | ___ |
| Databases | **2** | **3–4** | ___ | ___ |
| Architecture / Pub-Sub | 2 | **3–4** | ___ | ___ |
| **DDD / Hexagonal / SOLID** | 2 | **4** ⚠️ | *(skip)* | ___ |
| Docker | 1 | **3** | ___ | ___ |
| Cloud / AWS | 1 | **3** | ___ | ___ |
| DevOps / IaC | 1 | **2–3** | ___ | ___ |
| Testing | 3 | **3–4** | ___ | ___ |
| SDLC / Methodologies | 1 | **3** | ___ | ___ |
| Leadership / Behavioural | 1 | **3** | ___ | ___ |
| Unix / Networks | N/A | **3** | ___ | ___ |
| **English fluency** | B2 | **C1** | ___ | ___ |

**The delta between the two attempts is the point.** Run attempt 1 on day 28 as a diagnostic — it tells you where Week 5 and your remaining recall blocks should go. Run attempt 2 on day 35. If the numbers didn't move, the problem is rehearsal, not material.

### Also score yourself on delivery — this is where the "struggled" verdict came from

| | ✅ / ❌ |
|---|---|
| Did I lead with trade-offs rather than definitions? | |
| Did I connect abstract questions to my own systems, unprompted? | |
| Did I say "I don't know" cleanly where true, then reason from what I do know? | |
| Did I avoid filler, backtracking, and long silences? | |
| Did I ask clarifying questions before designing or coding? | |
| Did I finish answers rather than trailing off? | |

---

## Interpreting the result

**If Databases, Pub/Sub, or IaC scored below 3:** those are the three the interviewer named explicitly. Go back to those days and redo the rehearsal blocks — not the reading.

**If DDD/Hexagonal scored below 4:** this is the one section where 3 isn't good enough, because you claimed expertise rather than being assessed into a gap. Redo Days 30 and 31, and make sure the refactoring repo is pushed — "here's the code" outranks any verbal answer.

**If a section scored well in writing but poorly out loud:** that's the actual pattern in your original feedback. The fix is repetition of *speaking*, not more study. Record, listen, re-record.

**If everything is 3+:** you've converted "meets the expectation" into a strong senior signal. The remaining work is keeping it warm — one section per day until the interview.

---

## The final 48 hours

- **Do not learn anything new.** Nothing you cram in two days will surface under pressure.
- Reread `CHEATSHEET.md` and `MY_STORIES.md` only.
- Re-record the five highest-risk answers: ACID, CAP, GIL, Pub/Sub, IaC.
- Sleep. Fluency degrades faster with fatigue than knowledge does.
