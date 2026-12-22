# CV, LinkedIn and Applications for the Swiss Market

> Your current CV was written for Colombian and remote-international hiring. Swiss recruiters read it differently: they look for location, languages and evidence before skills. This chapter lists what to fix, shows a rewritten header and bullets, gives complete texts for the cover letter and the emails, and sets up the application tracker you'll use for the next ten weeks.
>
> **How to use it:** do §1–§3 in one sitting (about three hours) with the CV open. §4–§7 take another two hours. Each section says what to write, shows a good result, and ends with a way to judge yours. `[…]` and `____` mark facts that only you can fill in.

---

## 1. Problems in the current CV, in priority order

### 1. Text that runs together — check this first

Many employers load applications into an **applicant-tracking system** (ATS), software that stores candidates and lets recruiters search them. It doesn't see your layout. It reads the **text layer** of the PDF, the characters stored behind the picture. Some typesetting tools store words without real spaces between them, so "routed complex production incidents" becomes `routedcomplexproductionincidents`. The page looks perfect, and a search for "incidents" doesn't find you.

**The current `CV.pdf` is clean:** three different extractors (poppler, pypdf and pdfminer) return all words separated. The problem can appear with every new export, so test each version. It takes one minute:

```bash
pdftotext -layout CV.pdf cv.txt               # part of poppler: brew install poppler
grep -oE '[[:alpha:]]{22,}' cv.txt            # words of 22 letters or more
grep -c "incidents" cv.txt                    # lines that contain a word you know is there
```

`pdftotext` writes the text layer to `cv.txt`. The second command prints suspiciously long words, so no output is good. The third should print 1 or more. Then open `cv.txt` and read it from top to bottom. Is every section complete? Is every date next to the right job?

If words are glued, turn off justified text (use left-aligned) and export again, or use another tool. Without a terminal: open the PDF, select all, paste into a plain text editor, and read.

Two more things show up in the extracted text. The icons next to your phone and email become odd characters such as `ð` and `§`, so write "GitHub:" and "LinkedIn:" as words. And the dates in the left margin come out separated from the job titles in one extractor. Put the dates on the same line as the title.

### 2. No location and no language levels

The CV says "Medellín, Colombia", and "English (C2)" is hidden in the skills list. A Swiss recruiter wants to know in the first lines where you'll be, from when, and in which languages you can work (`career/01_switzerland_market_strategy.md` §1). The header in §2 answers this.

### 3. No numbers

"High-Scale Systems", "high-throughput", "reduced synchronization failures", "reducing algorithmic time complexity": every one of these invites "how much?" Fill in the numbers sheet in `career/02_knowledge_ownership.md` §1 and put the best number of each role into its first bullet.

### 4. "7+ years" — check the arithmetic

Readers add up the dated roles. Do the same sum, counting the first and last month:

| Role | From – to | Months |
|---|---|---|
| Guane | 02.2021 – 03.2022 | 14 |
| Team International | 09.2022 – 04.2024 | 20 |
| Headcount365 | 05.2024 – 01.2026 | 21 |
| Bold.co | 03.2026 – 02.2027 | 12 |
| **Total by February 2027** | | **67 months, about 5½ years** |

The header and the list of roles should tell the same story. If the "7+" includes earlier professional work, such as freelance or research programming, **show it** as a line with dates. If you list only these four roles, write "5+ years".

Do the same for the time between two roles. Between Guane and Team International, for example, the CV shows the end of the degree (June 2022). Prepare one true sentence.

### 5. Claims stronger than the evidence

Check every superlative: "Expert", "C2", "proves mastery". Prefer a fact that lets the reader draw the conclusion. `career/02_knowledge_ownership.md` §6 and §7 give an alternative for each.

### 6. Missing the strongest proof you'll have

Add the lab repository (`lab/00_THE_LAB.md`) as the first item under Projects when it's public, with one line on what it demonstrates and a link:

```text
pypay — payment and ledger service in Python (FastAPI, PostgreSQL, RabbitMQ)   github.com/Luispapiernik/[repo]
Automated proofs for concurrency, idempotency and unknown outcomes: `make prove` runs them all.
```

Write only what is in the repository on the day you send the CV.

### 7. Smaller corrections

- **Length:** the current file has three pages. Aim for two. Cut the "Why it matters" lines under the projects, and shorten the roles before 2024 to two or three bullets.
- **Tense:** the first Headcount365 bullet says "Architect". The job has ended, so write past tense everywhere except for the current role.
- **Empty words:** "robust", "seamless", "a culture of technical excellence". Delete each one and see whether the sentence lost information.
- **"Reversions":** the industry's word is "reversals".

---

## 2. The rewritten header

```text
LUIS PAPIERNIK
Senior Backend Engineer — Python · Payments · Reliable Distributed Systems

Bern, Switzerland (from February 2027) · [phone] · [email] · linkedin.com/in/[name] · github.com/Luispapiernik
Languages: Spanish (native) · English ([C1, or your tested level]) · German ([your level today])
```

**Line by line:**

- **Title.** Three topics that match the jobs you want. "High-Scale Systems Architecture" says less, and invites "how high?"
- **Location with a date.** It's true, and it tells them that you're planning your life here. Without the date, a Swiss phone call may start with a misunderstanding.
- **Languages** with CEFR levels (A1 to C2, the European scale). Swiss employers expect them. State your German level honestly even if it's low: they will find out in the first minute, and most English-speaking teams accept it.
- Other practical questions, such as your start date, belong in the cover letter or the first call. Answer them truthfully when asked.

Then a three-line profile, your positioning statement in short form:

```text
Backend engineer specialising in payment processing and reliable distributed systems.
Built card-payment flows for POS terminals on AWS (IoT Core/MQTT, Lambda) and vendor-agnostic
integration middleware with idempotency and reconciliation. Physics background; focused on
correctness under concurrency and failure.
```

**How to judge it:** give the header and profile to someone for ten seconds, then take it away. They should be able to say what you do, in which field, and where you will live. If they say "something with Python", it's too general.

---

## 3. The bullet pattern

### 3.1 The pattern

Readers want **action → scope → result**, with a number where possible:

> **Built / Led / Reduced** + *what, in domain words* + *with which technique* + **measurable result**

An example from an invented person, so that you see one completely filled in:

> ❌ "Responsible for improving the performance of the invoicing service."
>
> ✅ "Cut the nightly invoice run from 3 h to 25 min for 40,000 invoices by replacing per-row queries with batched SQL, so invoices reach customers before 6 a.m."

The second has an action (cut), a scope (40,000 invoices, nightly), a technique (batched SQL), a number, and the reason why somebody cared. It also asks for the follow-up you want: "how did you find the per-row queries?"

### 3.2 Your bullets

| Current | Rewritten pattern (fill in your real facts) |
|---|---|
| "Architected end-to-end AWS payment processing workflows (Lambda, IoT Core, routing rules) for new POS terminal models…" | "Built the payment flows for [N] new POS terminal models on AWS IoT Core (MQTT) and Lambda: authorization, void and reversal handling for ~[X] transactions/day, [with idempotent processing, so that terminal retries never charge twice]." |
| "Engineered reliable webhook notification mechanisms…" | "Designed webhook delivery for B2B merchants: [signed calls, retries with exponential backoff, dead-lettering]; [result: for example delivery success X %, support tickets down Y %]." |
| "Led technical debt refactoring initiatives to enforce DDD and Hexagonal Architecture…" | "Led an incremental hexagonal refactoring of [part of the system]: moved [AWS / acquirer] behind ports, so the domain logic is tested without infrastructure; [result: test suite from X min to Y s, or Z fewer incidents]." |
| "Mitigated data integrity risks by implementing robust error reconciliation workflows. Reduced synchronization failures…" | "Built reconciliation workflows for HR and finance data across [N] vendor APIs, cutting synchronization failures by ~[X] %." |
| "Refactored legacy codebases using advanced Python profiling…" | "Profiled ([py-spy / cProfile]) and refactored a data-heavy job from [O(n²)] to [O(n)], reducing its run time from [X] to [Y] for [size of data]." |

⚠️ Everything in brackets is a slot, not a fact. The techniques in brackets are common for this kind of work. Keep one only if your system had it. If you have no number for a slot, use a before/after that can be checked: "domain tests run without AWS" needs no measurement.

### 3.3 How to do it, step by step

1. Put all current bullets into a file, one per line.
2. For each, answer in a few words: *What existed afterwards that didn't exist before? For how many users or records? What got better?*
3. Write the new bullet from the answers, at most two lines.
4. Delete bullets that have no answer to the third question. Three strong bullets are better than five mixed ones.
5. Order: the bullet most relevant for payments jobs comes first in each role.

**Keep 3–5 bullets per role, newest roles longest.** Two pages in total.

### 3.4 Judge each bullet

One point for each yes. Rewrite everything below 4.

1. Does it start with a strong verb that says what *you* did?
2. Would it be wrong on another engineer's CV? ("Wrote clean code" fits everybody.)
3. Is there a number, or a before/after somebody could check?
4. Can you answer three follow-ups on it?
5. Is every word needed?

---

## 4. LinkedIn — recruiters search it by location

Recruiters use LinkedIn like a database: a filter for the location, a few keywords, then a list of names with photo and headline. The profile must first be *found* and then *opened*.

| Field | What to enter | Why |
|---|---|---|
| **Location** | Bern, Switzerland | Recruiters filter by it. Say in the first lines of "About" that you move in February 2027, so nobody is misled |
| **Headline** | "Senior Backend Engineer · Python · Payments & Reliable Distributed Systems" | It's visible in the result list and searchable |
| **Open to work** | Job titles, and the locations Bern, Zurich and remote. Choose who sees it: all members, or recruiters only | Puts you into a filter that recruiters use |
| **About** | See below | The first two or three lines are visible without a click |
| **Experience** | The same roles, dates and titles as the CV, with 2–3 bullets each | People compare the two. Different dates cost trust |
| **Featured** | The lab repository and its architecture document, once public | Evidence, one click away |
| **Skills** | The words of the job ads: Python, PostgreSQL, AWS, Distributed Systems, Payments, Event-Driven Architecture, Domain-Driven Design, Docker, plus Kafka and Terraform if you've really used them | Searchable keywords |

**The About text:**

```text
Backend engineer specialising in payment processing and reliable distributed systems. I'm moving to
Bern in February 2027 and looking for a senior backend role in Bern, Zurich or remote.

At Bold I build card-payment flows for POS terminals on AWS. Before that I built middleware that keeps
HR and finance data consistent across vendor APIs. I studied physics, and I care about systems that
stay correct when networks and processes fail.

Python · PostgreSQL · AWS · messaging · DDD. Current project: [link to the lab, one line].
```

**How to check it:** open your profile in a private browser window, or ask a friend for a screenshot. After one week, look at "Search appearances", which LinkedIn shows on your own profile page. If the number doesn't rise, compare your headline and skills with five job ads you like and take over their words, as far as they're true.

---

## 5. The cover letter (Motivationsschreiben) — one page, three paragraphs

### 5.1 The three paragraphs

*Motivationsschreiben* is the German word for a cover letter. Many Swiss employers still ask for one. It answers a question the CV can't: why this company?

1. **Why them, specifically.** One concrete thing about their product or engineering, from their website, blog or job ad, and why it's your kind of problem.
2. **The evidence.** Two achievements that match two requirements of the ad, each with a number or a checkable fact.
3. **Logistics, stated plainly.** Where you'll be, from when, in which language you work, and when you can start.

### 5.2 From job ad to letter: an example

The company and the ad are invented. This is the preparation, about 15 minutes per application:

| The ad says | My evidence |
|---|---|
| "You build and operate our payment APIs in Python" | POS payment flows at Bold: authorizations, voids, reversals |
| "Experience with integrations of external partners" | Vendor-agnostic middleware at Headcount365 |
| "PostgreSQL, Kafka" | PostgreSQL yes. Kafka: not at work; I know RabbitMQ. I say so if they ask |

And the letter:

```text
Dear Ms Example,

Alpenpay lets small shops accept cards with a phone. Your engineering blog describes how you handle
terminals that lose the network in the middle of a payment. That is the kind of problem I work on
every day: a request that may or may not have been processed, with a customer waiting.

At Bold I build the payment flows for new card terminals on AWS, including voids and reversals for
transactions with an unknown outcome [about X payments per day]. Before that, at Headcount365, I
built the middleware that keeps HR and finance data consistent across the APIs of [N] vendors, with
idempotent operations and a reconciliation of the differences. Both match what you describe: payment
APIs in Python, and partners whose systems you don't control.

I am moving to Bern in February 2027 and can start on [date]. I work professionally in English and am
learning German. I would be glad to show you how I approach these problems.

Kind regards,
Luis Papiernik
```

### 5.3 Judge it

- **The swap test:** replace the company's name with a competitor's. If the letter still works, paragraph 1 is too general.
- Each achievement answers a requirement of the ad, not a general strength.
- No sentence repeats the CV without adding something.
- Under 250 words, and the names of the person and the company are right. A wrong name is worse than no letter.

---

## 6. Reference letters — request them this week

### 6.1 What Swiss employers expect

In Switzerland an employee gets an *Arbeitszeugnis* from every employer: a formal work certificate that describes the job and evaluates the performance. Applications there usually include them. Your employers aren't in Switzerland, so nobody expects that document. But something in its place helps: **an English reference letter on company letterhead**. It should contain:

1. your role and the exact dates (the same as on the CV);
2. your main responsibilities, in two or three sentences;
3. two or three achievements;
4. an explicit statement about your performance and how you worked with others;
5. name, position, signature, and a way to contact the person.

### 6.2 The request

Managers say yes more often when the work is small. So send the facts with the request:

```text
Subject: A short reference letter?

Hi [name],

I'm applying for backend roles in Switzerland, where employers expect a written reference from
earlier jobs. Would you be willing to write a short one (half a page, on letterhead) about my time
at [company]?

To make it easy, these are the facts: [role], [month/year] to [month/year]. I worked mainly on
[one or two things]. If you agree with them, these results would be useful to mention: [1], [2].
Please write only what you're comfortable with, and change anything you see differently.

Would [date in two weeks] work for you? If your company doesn't provide letters, could I name you
as a contact for a short call instead?

Thank you, and all the best,
Luis
```

If there's no answer after a week, send one friendly reminder. If the company allows only a confirmation of dates, take it, and ask the manager for a personal recommendation on LinkedIn. **For a current employer,** the reference normally comes at the offer stage. Start with the three former ones.

| Employer | Who to ask | Requested | Received |
|---|---|---|---|
| Bold.co | | | |
| Headcount365 | | | |
| Team International | | | |
| Guane | | | |

Ask before you give someone's phone number to a company, and tell the person which job it is, so the call doesn't surprise them.

---

## 7. The application tracker

### 7.1 The table

Keep it in a spreadsheet, one row per application. The first row is an invented example:

| Company | Tier | Role | Location / mode | Language req. | Source | Applied | Stage | Next step | Contact | Notes |
|---|---|---|---|---|---|---|---|---|---|---|
| Alpenpay | A | Senior Backend Engineer | Zurich, 2 days on site | EN, DE a plus | careers page | 12 Jan | screen done | tech interview 22 Jan, 14:00 | Ms Example, HR | Django, Postgres; said CHF 120–140k; asked about on-call |
| | A/B/C/D | | Bern / Zurich / remote | EN / EN+DE | careers page / LinkedIn / referral | date | applied → screen → tech → design → final → offer | | | stack, salary range |

The tiers A to D are the groups of target companies in `career/01_switzerland_market_strategy.md` §5, with A as the best fit. "Next step" is never empty: if you're waiting, write the day on which you'll ask.

### 7.2 The weekly routine

**Targets:** 6–10 tailored applications, at least two of them Tier A. *Tailored* means that the first bullets and the cover letter follow this ad. That takes 30–45 minutes per application, so plan about five hours a week.

**Every Friday, 20 minutes:**

1. Update the stages. Send a follow-up where you've heard nothing for ten working days: "I applied for [role] on [date] and am still very interested. Is there any news about the process?"
2. Count the **response rate**: applications that led to a conversation, divided by applications older than two weeks. Rejections and silence count as no response.
3. Read the numbers:

| Pattern | Likely cause | Change |
|---|---|---|
| Under 10 % after four weeks (for example 2 of 30) | The first ten lines of the CV, or the wrong jobs | Header and profile first, then compare five ads with your bullets |
| Conversations with HR, but no technical interview | Language, availability or salary in the first call | Record yourself with the questions in §8.1 |
| Technical interviews, but no final round | Depth in one topic | Look at the written questions after each interview (`career/04_ready_to_interview.md` §4) and study the topic that comes up twice |
| Final rounds, but no offer | Fit, stories, your questions to them | A mock interview with a person; ask for feedback after each rejection |

Don't change several things at once on the basis of three applications. With small numbers, luck explains a lot.

---

## 8. The Swiss interview loop — what to expect

### 8.1 The steps

Three to five conversations over three to six weeks are common. The order and the number vary.

**1. Recruiter or HR screen (20–30 min).** They check whether the basic facts fit: language, location, start date, salary, and why you're interested. Prepare each as one or two sentences:

| Question | A good answer |
|---|---|
| "Tell me about yourself." | 60–90 seconds: now, before, why here (`week4_architecture/05_leadership_star.md` §4.2) |
| "When could you start?" | "I'll be in Bern from February 2027. My notice period is ____, so ____." |
| "How is your German?" | "I'm at [level]. I work in English. How much German does the team use day to day?" |
| "What salary do you expect?" | "For this role in [city] I'm looking at CHF ____ to ____ gross per year, depending on the whole package. Does that fit your range?" The ranges are in `career/01_switzerland_market_strategy.md` §8 |
| "Any other processes running?" | "Yes, a few, at earlier stages" or "not yet". Say the truth without details |

If you don't know the answer to a practical or legal question, say: "I'll check and write to you today", and do it.

**2. Hiring-manager conversation.** Your story and motivation, and whether they'd like to work with you. Lead with the positioning statement. Expect "what was your hardest technical problem?" and prepare the unknown-outcome payment story.

**3. Technical interview.** Python depth, databases, your projects. The hub's exams and the interview simulator are your preparation.

**4. Live coding or take-home.** Clean, tested, well-explained code beats clever code. The playbook is `career/05_take_home_and_code_review.md`.

**5. System design.** Payment companies ask about payments: idempotency, ledgers, reconciliation. **Your lab is the rehearsal.**

**6. Team and culture, often on site.** Several people decide whether you're pleasant to work with. Be on time, which in Switzerland means five minutes early. Be precise, admit what you don't know, and let others finish.

**7. References** are often checked before the offer.

**After each conversation,** write a short email on the same day: thanks, one thing you found interesting, and that you're still interested. Three sentences are enough.

### 8.2 Questions to ask them

Ask two or three each time. Listen to the answer, because it tells you whether you want the job.

| Question | A good sign | A warning |
|---|---|---|
| "How do you handle idempotency and reconciliation in your payment flows?" (shows domain depth) | A concrete mechanism, and a story of when it failed | "That's never been a problem" |
| "What does on-call look like, and what was your last significant incident?" | Rotation size, compensation, what changed afterwards | "Everybody is always reachable" |
| "How are architecture decisions made and recorded?" | Written decisions, and someone can name a recent one | "The CTO decides" |
| "What's the split between English and German in day-to-day work, and how does the team support people learning German?" | Clear facts: meetings, documents, chat | "It works out somehow" |
| "What would success look like in the first six months?" | A specific problem they want solved | No answer: they may not know why they're hiring |

---

## Self-check

1. Why does glued text in a PDF matter for Swiss applications, and how do you test for it?
2. Write the three header lines from memory.
3. What's the bullet pattern, and rewrite one of your Bold bullets with it.
4. How do you check "7+ years", and what are the two ways to make the header and the roles agree?
5. What goes in the three paragraphs of a Swiss cover letter?
6. What should a reference letter from a previous employer contain?
7. What weekly application target are you aiming for, and what's the first thing to change if responses are low?
8. How do you answer the salary question in a first call?

<details markdown="1">
<summary><strong>Answers</strong></summary>

**1.** Recruiters often search in an applicant-tracking system, which reads the text layer of the PDF and not the picture. If words are stored without spaces, a search for "incidents" doesn't find you. Test every export: `pdftotext -layout CV.pdf cv.txt`, look for very long words, and read the file. Or select all in the PDF and paste into a plain text editor.

**2.** Title: "Senior Backend Engineer — Python · Payments · Reliable Distributed Systems". Location and contact: "Bern, Switzerland (from February 2027)", phone, email, LinkedIn, GitHub. Languages with CEFR levels: Spanish (native), English, German.

**3.** Strong verb + what, in domain words + technique + measurable result. Example: "Designed webhook delivery for B2B merchants with signed calls and automatic retries; [delivery success X %]." Judge yours with the five questions of §3.4, above all: can you answer three follow-ups?

**4.** Add the months of the dated roles, first and last month included, and compare with the header. Either show the earlier professional work with dates, or write the number that the listed roles give ("5+ years").

**5.** Why this company, with one thing that wouldn't be true for a competitor. Two achievements that answer two requirements of the ad. Logistics: location and date, working language, start date.

**6.** Role and exact dates, responsibilities, two or three achievements, an explicit statement about performance, and the signature and contact of the person, on company letterhead.

**7.** 6–10 tailored applications, at least two in Tier A. If fewer than about 10 % lead to a conversation after four weeks, change the first ten lines of the CV (header and profile) before anything else.

**8.** With a researched range for this role and city, "gross per year, depending on the whole package", followed by a question: "does that fit your range?" No long justification, and no number that you'd be unhappy to get.

</details>
