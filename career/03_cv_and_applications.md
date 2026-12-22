# CV, LinkedIn and Applications for the Swiss Market

> Your current CV was written for Colombian and remote-international hiring. Swiss recruiters read it differently: they look for location, permit, languages and evidence before skills. This chapter lists what to fix, gives a rewritten header and bullet pattern, and sets up the application tracker you'll use for the next ten weeks.

---

## 1. Problems in the current CV, in priority order

### 1. Text that runs together — check this first

When I extracted the text from `CV.pdf` the way an applicant-tracking system does, several lines came out glued together:

```text
"Triaged, debugged, androutedcomplexproductionincidents, frequentlydeploying"
"Whyitmatters: Showcasestheabilitytostitchtogethercomplex,heterogeneouslibraries"
"Comprehensivetraininginlow-levelprogramming,numericalmodeling,andalgorithmdesign."
```

This usually comes from justified text in a typesetting tool squeezing word spacing. **Many Swiss employers parse CVs with an ATS, which reads the same text layer I did** — a recruiter searching for "incidents" or "libraries" may never see you. **Test:** open the PDF, select all, paste into a plain text editor. Any glued words → switch those paragraphs to left-aligned text and re-export.

### 2. No location, no permit, no German level

None of the three Swiss pre-screens (`01_switzerland_market_strategy.md` §1) is answered. Fix with the header in §2 below.

### 3. No numbers

"High-Scale Systems", "high-throughput", "reduced synchronization failures", "reducing algorithmic time complexity" — every one of these invites "how much?" Fill the numbers sheet in `02_knowledge_ownership.md` §1 and put the best number in each role's first bullet.

### 4. "7+ years" — check the arithmetic

The dated roles on the CV start in 02.2021, which is about 5¾ years by February 2027. If "7+" includes earlier professional work (freelance, research programming), **show it** as a line on the CV. If not, write "5+ years" or "nearly 6 years". Interviewers do this subtraction, and a mismatch costs more than the smaller number.

### 5. Claims stronger than the evidence

"Python (Expert)", "English (C2)", "Proves mastery" (fractals). See `02_knowledge_ownership.md` §7. Write the level you can defend live.

### 6. Missing the strongest proof you'll have

Add the lab repository (see `lab/00_THE_LAB.md`) as the first item under Projects, with one line on what it demonstrates and a link.

---

## 2. The rewritten header

```text
LUIS PAPIERNIK
Senior Backend Engineer — Python · Payments · Reliable Distributed Systems

Bern, Switzerland (from February 2027) · +41 … · lpapiernik… · linkedin.com/in/… · github.com/Luispapiernik
Work authorization: Swiss permit with right to work — no sponsorship required   ← confirm wording first
Languages: Spanish (native) · English (C1) · German (A1, in progress)
```

Then a three-line profile — your positioning statement, tightened:

```text
Backend engineer specialising in payment processing and reliable distributed systems.
Built card-payment flows for POS terminals on AWS (IoT Core/MQTT, Lambda) and vendor-agnostic
integration middleware with idempotency and reconciliation. Physics background; focused on
correctness under concurrency and failure.
```

---

## 3. The bullet pattern

Swiss readers want **action → scope → result**, with a number where possible. Rewrite every bullet to this shape:

> **Built / Led / Reduced** + *what, in domain words* + *with which technique* + **measurable result**

| Current | Rewritten pattern (fill in your real numbers) |
|---|---|
| "Architected end-to-end AWS payment processing workflows (Lambda, IoT Core, routing rules) for new POS terminal models…" | "Built the payment flows for [N] new POS terminal models on AWS IoT Core (MQTT) and Lambda — authorization, void and reversal handling for ~[X] transactions/day, with idempotent processing so terminal retries never double-charge." |
| "Engineered reliable webhook notification mechanisms…" | "Designed webhook delivery for B2B merchants: HMAC-signed, at-least-once with exponential-backoff retries and dead-lettering; [result: e.g. delivery success X%, support tickets down Y%]." |
| "Led technical debt refactoring initiatives to enforce DDD and Hexagonal Architecture…" | "Led an incremental DDD/hexagonal refactoring of the payment domain: extracted ports for AWS and the acquirer, making the domain testable without infrastructure; [result: test suite from X min to Y s / Z fewer incidents]." |
| "Mitigated data integrity risks by implementing robust error reconciliation workflows. Reduced synchronization failures…" | "Built reconciliation workflows for HR/finance sync across [N] vendor APIs, cutting synchronization failures by ~[X]%." |
| "Refactored legacy codebases using advanced Python profiling…" | "Profiled (py-spy/cProfile) and refactored a data-heavy service from O(n²) to O(n log n), reducing [job] runtime from [X] to [Y]." |

**Keep 3–5 bullets per role, newest roles longest.** Two pages total.

---

## 4. LinkedIn — recruiters search it by location

- **Location:** Bern, Switzerland (now — recruiters filter by location).
- **Headline:** "Senior Backend Engineer · Python · Payments & Reliable Distributed Systems".
- **Open to work:** Switzerland (Bern, Zurich, remote).
- **About:** the three-line profile, plus "Moving to Bern in February 2027; no sponsorship required."
- **Featured:** the lab repo and its architecture document.
- **Skills:** match the job ads you're targeting: Python, PostgreSQL, AWS, Distributed Systems, Payments, Event-Driven Architecture, Domain-Driven Design, Kafka (if you learn it in the lab), Docker, Terraform.

---

## 5. The cover letter (Motivationsschreiben) — one page, three paragraphs

Still widely read in Switzerland. Keep it short and specific to the company.

```text
Paragraph 1 — Why them, specifically.
  One concrete thing about their product or engineering (from their site, blog or the job ad).
  "TWINT processes payments at national scale where a duplicate message is a double charge —
   that is exactly the class of problem I work on."

Paragraph 2 — The evidence.
  Two achievements mapped to two requirements in their ad, each with a number.
  Link the lab repo if it's relevant.

Paragraph 3 — Logistics, stated plainly.
  "I move to Bern in February 2027, hold a Swiss permit with the right to work (no sponsorship
   needed), work professionally in English and am learning German. Available from [date]."
```

---

## 6. Reference letters — request them this week

Swiss employers expect references and often a formal *Arbeitszeugnis* (work certificate) from previous employers. Your previous employers are not in Switzerland, so ask each for **an English reference letter on company letterhead** covering: role and dates, main responsibilities, two or three achievements, and an explicit statement of performance. Ask managers now — it's far easier while the relationship is warm.

| Employer | Who to ask | Requested | Received |
|---|---|---|---|
| Bold.co | | | |
| Headcount365 | | | |
| Team International | | | |
| Guane | | | |

---

## 7. The application tracker

Keep this in a spreadsheet; one row per application. Review it every Friday.

| Company | Tier | Role | Location / mode | Language req. | Source | Applied | Stage | Next step | Contact | Notes |
|---|---|---|---|---|---|---|---|---|---|---|
| | A/B/C/D | | Bern/Zurich/remote | EN / EN+DE | careers page / LinkedIn / referral | date | applied → screen → tech → design → final → offer | | | stack, salary range |

**Weekly targets:** 6–10 tailored applications, at least 2 Tier A. **Weekly review:** response rate by tier; if under 10% after four weeks, revise the CV header before anything else.

---

## 8. The Swiss interview loop — what to expect

1. **Recruiter / HR screen (20–30 min).** Language, permit, availability, salary expectation. Have the number ready (`01_switzerland_market_strategy.md` §8).
2. **Hiring-manager conversation.** Your story and motivation. Lead with the positioning statement.
3. **Technical interview.** Python depth, databases, your projects. The hub's exams and the interview simulator are your preparation.
4. **Live coding or take-home.** Clean, tested, well-explained code beats clever code.
5. **System design.** Payments companies will ask about payments: idempotency, ledgers, reconciliation. **Your lab is the rehearsal.**
6. **Team / culture, often on-site.** Calm, precise, collaborative. Ask good questions about their on-call, testing and architecture decisions.
7. **References checked** before the offer.

### Questions to ask them

- "How do you handle idempotency and reconciliation in your payment flows?" (shows domain depth)
- "What does on-call look like, and what was your last significant incident?"
- "How are architecture decisions made and recorded?"
- "What's the split between English and German in day-to-day work, and how does the team support people learning German?"
- "What would success look like in the first six months?"

---

## Self-check

1. Why does glued text in a PDF matter for Swiss applications, and how do you test for it?
2. Write the three header lines from memory.
3. What's the bullet pattern, and rewrite one of your Bold bullets with it.
4. What's the issue with "7+ years", and what are the two honest fixes?
5. What goes in the three paragraphs of a Swiss cover letter?
6. What should a reference letter from a previous employer contain?
7. What weekly application target are you aiming for, and what's the first thing to change if responses are low?
