# Switzerland: Industries, Companies, and Your Search Strategy

> **The short version.** Your strongest position in the Swiss market is not "senior Python developer" — there are many of those. It is **"senior backend engineer who has built card-payment flows and reliable integrations, with a physics background."** Payments and financial infrastructure is where that is rare and where Switzerland pays for it. Target English-first payment, fintech, banking-tech and insurance employers in Bern and Zurich first; use consultancies with Bern offices as the fastest entry path; treat research software as your differentiated second lane. Applications run in parallel with the study plan, not after it.
>
> Researched in November 2026, re-checked on 22 December 2026. Salaries are estimates from aggregators (sites that collect self-reported salaries), and openings change weekly. Verify each company's careers page before applying.

**How to use this chapter.** §1–§5 decide *where* to apply. §6–§8 explain the Swiss terms you will meet in contracts and first calls. §9–§11 tell you what to do each week. If you have one hour, do the three actions in §5.2, §7.3 and §9.2: they start the clocks that you can't speed up later.

---

## 1. How the Swiss market will read you

### 1.1 Three screens before your skills

A recruiter with 80 applications for one role does not start by judging your Python. They first remove the applications that can't work for practical reasons. In Switzerland there are three practical questions: **language, work authorization and stability**. Only then do they read your experience. If the CV doesn't answer them, the recruiter has to guess, and a guess usually goes against you.

So answer all of them in the first five lines of the CV.

| Screen | What they look for | Your answer |
|---|---|---|
| **Language** | Can you work in the team's language? | English-first teams only for now. Say "English C1; German A1, learning" — never hide the German level, because the interview will reveal it anyway. |
| **Work authorization** | Can you start without extra steps? | One confirmed line in the header (§2). |
| **Stability** | Will you stay? Do you live here? | "Based in Bern from February 2027" on the CV and LinkedIn. Employers favour people who are already resident or have a fixed move date. |
| **Evidence** (the fourth, once the three pass) | Can you prove the CV? | Your lab repo, reference letters (§7), and specific numbers from your roles. |

A1 and C1 are levels of the **CEFR** (Common European Framework of Reference for Languages), the scale every Swiss employer uses: A1 is a beginner, B2 can work in the language, C1 is fluent professional use, C2 is close to native. Write the level, not "good" or "fluent". `career/02_knowledge_ownership.md` §7.3 explains how to choose the level for English.

**English-first** means that the team's meetings, code reviews and documents are in English. It is different from "international company": a job ad written in German is a strong sign that the daily work is in German, even if the company is global. The language of the ad is your first filter.

### Your positioning statement — use it everywhere

> *"Senior backend engineer (Python) specialising in payment processing and reliable distributed systems. I've built card-payment flows for POS terminals on AWS — authorizations, voids, reversals over MQTT — and vendor-agnostic integration middleware with idempotency and reconciliation. Physics background; I care about correctness under concurrency and failure."*

**What each part does**, so that you can adapt it without breaking it:

| Phrase | The question it answers | Where it comes from |
|---|---|---|
| "Senior backend engineer (Python)" | Which vacancy does this match? | Job title and main language |
| "card-payment flows for POS terminals" | What is rare about this person? | Bold. A POS (point-of-sale) terminal is the card machine in a shop |
| "authorizations, voids, reversals" | Is it real, or a buzzword? | The three operations are explained in `domain/01_card_payments.md` §4 |
| "over MQTT" | Same | The lightweight messaging protocol that AWS IoT Core speaks with the terminals |
| "vendor-agnostic integration middleware" | Anything besides payments? | Headcount365: one internal model, one adapter per HR or finance vendor |
| "idempotency and reconciliation" | Does this person think about failure? | Idempotency: repeating a request has no extra effect. Reconciliation: comparing two systems' records and repairing the differences |
| "Physics background" | Why is this person different? | Your degree |

Your CV says "reversions". English-speaking payment teams say **reversal**, so use that word in Switzerland.

A generic "Python developer with 7 years of experience" answers only the first question. (How to check the number of years: `career/03_cv_and_applications.md` §1.)

### 1.2 The section in one minute

Language, authorization, stability, then evidence. Put all four in the first five lines, use CEFR levels, and open with the positioning statement: it says in 15–20 seconds that you have done the work a Swiss payments company hires for.

---

## 2. Work authorization — the line that changes your response rate

Swiss recruiters usually ask this question in the first call. An unanswered question slows an application down, so answer it in one line of the CV header:

```text
Work authorization: ____      (one confirmed sentence, with a date if one applies)
```

Write only what an official source has confirmed. Use the same sentence on the CV, on LinkedIn and in the first call, because different versions create doubt. Keep the wording and the details in your private notes, outside the public repository.

---

## 3. Geography from Bern

### 3.1 What each place opens

You said yes to all four options: Bern, commuting, remote for a Swiss company, remote for a foreign company. Here is what each one offers. Train times are typical direct or fastest connections; check the exact one on [sbb.ch](https://www.sbb.ch), the national railway's site, for the office address.

| Location | Train from Bern | Market size for you | Language reality | Verdict |
|---|---|---|---|---|
| **Bern** | — | Small–medium | Mixed. Public sector and many corporates (SBB, Post, Mobiliar) work in German; TWINT, some Swisscom units, consultancies and international firms have English-speaking teams | **Primary**, but the English-first slice is narrow — be selective |
| **Thun** | ~20 min | Small | Mostly German | Worth one company: **Payrexx** (payments, POS terminals) |
| **Fribourg / Biel** | ~20–30 min | Small | Bilingual German/French | Opportunistic |
| **Zurich** | ~1 h | **Largest by far** | **English is common** in tech, banks' tech units, scale-ups and big tech | **Primary.** See the arithmetic below |
| **Winterthur** | ~1 h 20 | Small | Mixed | One company: **wallee** (payments, acquirer integrations) |
| **Basel** | ~1 h | Medium | English in pharma/data | Second lane: scientific computing, data platforms |
| **Zug** | ~1 h 25 | Small | English in crypto | Opportunistic: digital-asset banks |
| **Lausanne / Geneva** | 1 h 10 – 1 h 50 | Medium | French + English | Remote-friendly roles only |
| **Remote, Swiss company** | — | Growing | Usually English | Strong option; salaries often a little below Zurich |
| **Remote, foreign company** | — | Large | English | Possible, with real admin caveats (§6) |

### 3.2 Is the Zurich commute realistic? Do the arithmetic

**Hybrid** means some days in the office and some at home. Many Zurich roles ask for two or three office days a week.

```text
Train Bern–Zurich            60 min
Home → station, station → office   2 × 15 min = 30 min
One way, door to door        90 min
Return trip                 180 min = 3 h, of which 2 h seated in a train

2 office days: 6 h travel a week, 4 h of it usable with a laptop
3 office days: 9 h travel a week, 6 h of it usable
```

Two days is comfortable, three is a real cost, five is not sustainable. So ask in the first call: "How many office days does the *team* keep in practice, and are they fixed?" The company rule and the team habit often differ.

Budget for the ticket too. The **GA travelcard** is a yearly pass for almost all public transport; a point-to-point pass covers one route. Compare both on sbb.ch before you negotiate, and ask whether the employer contributes.

### 3.3 The practical consequence

Search "Bern OR Zurich OR remote Switzerland" and treat Zurich hybrid as part of your home market. Limiting yourself to Bern alone, with only basic German, would leave you a small pool.

---

## 4. Industries, ranked for your profile

### 4.1 The ranking

You asked about finance and law firms. Here is the honest ranking for *your* profile, not the market in general. The stars are a judgement based on three questions: does the industry have your problems every day, does it hire people who work in English, and how many candidates can show the same experience?

| Rank | Industry | Fit | Why |
|---|---|---|---|
| 1 | **Payments & fintech** | ★★★★★ | Direct match: POS card flows, webhooks, AWS IoT, idempotency. Few candidates have this. |
| 2 | **Banking tech & financial market infrastructure** | ★★★★☆ | Ledgers, reconciliation, ISO 20022, correctness culture. Many teams are Java-first — target Python, data and integration teams. |
| 3 | **Insurance & reinsurance** | ★★★★☆ | Large Python/data estates, integration-heavy, stable employers, English at Swiss Re and Zurich Insurance. |
| 4 | **Consultancies with Bern offices** | ★★★★☆ | Fastest route in. They place you on bank, insurance and public-sector projects, and they hire for adaptability. |
| 5 | **Scientific & research software** | ★★★☆☆ (differentiated) | Physics + Python + HPC/CUDA coursework. Research institutes and pharma work in English. Lower pay, high stability. |
| 6 | **Big tech & scale-ups (Zurich)** | ★★★☆☆ | Highest pay, hardest interviews (algorithms weigh heavily — your Week 6 material). Worth a few shots, not your main bet. |
| 7 | **Crypto / digital-asset banks (Zug, Zurich)** | ★★★☆☆ | Ledgers and payment rails match well; the sector is volatile. |
| 8 | **Public sector / federal administration (Bern)** | ★☆☆☆☆ for now | Bern's largest employer, but German or French is effectively required. Revisit at German B2. |
| 9 | **Law firms / legal tech** | ★☆☆☆☆ | See below. |

The words in that table, once:

- **Ledger:** the append-only record of money movements in which every entry has a debit and a credit side.
- **ISO 20022:** the message standard for bank payments (`domain/02_swiss_payments_and_regulation.md` §2).
- **Financial market infrastructure:** the shared systems behind the banks, such as interbank payments and the stock exchange. In Switzerland that is mostly SIX.
- **Reinsurance:** insurance for insurance companies. Swiss Re is one of the largest.
- **HPC:** high-performance computing. **CUDA** is NVIDIA's platform for programming graphics cards in a C-like language, which you saw in your coursework.
- **Scale-up:** a former start-up that has found its market and is growing fast.
- **Digital-asset bank:** a licensed bank that also holds and trades crypto assets for clients.

### Why not law firms

Law firms in Switzerland employ IT operations staff and buy software. They rarely employ senior backend engineers, and when they do, the roles are small and internal. Legal tech is a real but tiny segment: **Weblaw** (Bern, legal publishing and search), **Legartis** (Zurich, AI contract review), **LEXR** (Zurich).

If the legal domain interests you, the place where your skills are paid well is **regtech and compliance inside fintech**. Regtech is software that helps a company follow financial regulation. Its daily problems are:

- **AML** (anti-money-laundering) transaction monitoring: rules and models that flag suspicious payments for a human to review.
- **KYC** (know your customer): the identity checks before an account is opened, usually a pipeline of external providers.
- **Sanctions screening:** comparing every payer and payee with official lists, before the money moves.
- **Audit trails:** an unchangeable history of who did what and when.

That is legal-adjacent work built on event-driven, idempotent, auditable systems, the kind of system this program prepares you to discuss.

### Why payments is your lane — say this in interviews

> 🎯 "Payments is where my experience is rarest. Plenty of engineers have built CRUD APIs; fewer have handled authorization, void and reversal state on POS terminals over an unreliable network, where a duplicate message can mean a double charge. That's what I work on at Bold, and it's the problem Swiss payment companies have every day: TWINT at national scale, acquirers like Worldline, PSPs like Datatrans, wallee and Payrexx."

An **acquirer** is the company that holds the merchant's card-processing contract and receives the money from the card networks. A **PSP** (payment service provider) gives a merchant one technical integration to many payment methods and acquirers. `domain/01_card_payments.md` §1 draws the whole chain.

Expect this follow-up: "How do you prevent the double charge?" Prepare the mechanism, not only the claim: a stable operation id sent with every retry, a unique constraint on that id, and an explicit *unknown* state that is resolved by a status query or a reversal (`domain/01_card_payments.md` §10b).

---

## 5. Target companies

### 5.1 How to use this list

These are companies where your profile fits and where English-first engineering is plausible. **It is not a list of current openings.** Before applying, open each careers page, read the actual stack and language requirement, and keep only real matches.

Many Swiss fintechs are Java-first: most of their backend is Java or Kotlin with Spring, the standard Java web framework. That is not automatically a "no" if the team also runs Python services or accepts experienced engineers who will switch. It is a "no" if the ad says "5+ years of Java required" and the first interview is a Java exercise.

### Tier A — apply first (strongest fit)

| Company | Where | What they do | Notes for you |
|---|---|---|---|
| **TWINT** | Bern & Zurich (hybrid) | Swiss mobile payments | Senior roles are advertised in English for both cities. The ads ask for Java or Kotlin with Spring Boot, plus Kafka, SQL and Kubernetes in some teams. Lead with payments and reliability, and say openly that you'd move to Kotlin. |
| **Worldline Switzerland** | Zurich | Card acquiring, POS terminals (the former SIX Payment Services) | Closest match to your Bold work: terminals, authorizations, reversals. ⚠️ The group is restructuring: it is selling business units and expects a much smaller workforce. Ask about the team's stability. |
| **wallee** | Winterthur (hybrid) | Payment platform, POS terminals | Has advertised a technical lead for payment modules and acquirer integrations — exactly your integration-middleware story. |
| **Payrexx** | Thun (~20 min) | PSP for SMEs (small and medium-sized companies), own POS terminals | Closest payments company to Bern. |
| **Datatrans** (part of **Planet**) | Zurich | Payment gateway for large merchants | Bought in 2021 and now being merged into the Planet brand, so search both names. Topics: gateway, 3-D Secure (the cardholder check in online payments), tokenization (replacing the card number with a harmless substitute). |
| **SIX Group** | Zurich | Financial market infrastructure; operates SIC, the interbank payment system | ISO 20022, instant payments, correctness culture. |
| **PostFinance** | Bern | Bank and payments | German-heavy; apply only to roles that state English. |

### Tier B — strong fit, broader

| Company | Where | Why |
|---|---|---|
| **UBS**, **Julius Bär**, **Zürcher Kantonalbank** | Zurich | Large tech units; UBS works widely in English, ZKB mostly in German. Python in data, risk and automation teams. |
| **Swiss Re**, **Zurich Insurance** | Zurich | English corporate language, large Python/data estates. |
| **Swisscom** | Bern (Ittigen) / Zurich | Telecom; some units English-first. |
| **neon**, **Yapeal** | Zurich | Small teams, payments-heavy. neon is an app for private customers that runs on a partner bank's licence. Yapeal has moved to business customers: cards and accounts that other companies embed in their products. Check stack and funding. |
| **Sygnum**, **AMINA Bank** | Zurich / Zug | Regulated digital-asset banks: ledgers, custody (safe-keeping of assets), payment rails. |

### Tier C — consultancies with Bern offices (fastest entry)

**Zühlke, ELCA, ti&m, Mimacom, ERNI, Fincons, Puzzle ITC.** A **consultancy** employs you and sends you to work on its clients' projects. They hire for broad competence and adaptability, and they always have several projects to fill, so one application can match more than one place.

Three things to check, because they decide whether it works for you:

1. **Client language.** The consultancy may be fine with English while its Bern clients (administration, railway, insurers) are not. Ask: "How many of your current Bern projects run in English?"
2. **Bench time.** The *bench* is the period between two projects. Ask whether the salary stays the same then. It normally does for employees; it doesn't for freelancers.
3. **Who chooses the project.** Say that you want payments, banking or integration work, and ask how often people get the domain they ask for.

One or two years in a consultancy is a respected Swiss career step. It builds a local network and a Swiss reference letter.

### Tier D — your differentiated lane: research and scientific software

**Paul Scherrer Institute** (Villigen), **CERN** (Geneva), **ETH Zurich / EPFL** and the **University of Bern** (research software engineer roles), **MeteoSwiss**, **Roche / Novartis** (Basel — scientific computing and data platforms).

A **research software engineer** builds and maintains the software that scientists use. Your physics degree, the Fractales parallelism and the cellular-automata framework are relevant evidence here, and English is the working language of research. Many posts are fixed-term contracts of one to three years: check the ad.

### Big tech (a few applications, not the plan)

Google, Microsoft, Apple and other large tech companies have Zurich engineering sites. Pay is highest; interviews weigh algorithms and system design heavily. Apply to two or three once your Week 6 algorithm drills are solid.

### 5.2 Action: build the 30-company list (90 minutes)

1. Open a spreadsheet with the tracker columns from `career/03_cv_and_applications.md` §7 and add three more: `ad language`, `stack`, `why me`.
2. Paste the 7 Tier A names, the 10 Tier B names, the 7 Tier C names, and 6 from Tier D and big tech. That is 30.
3. For each one, open the careers page (search `"<company>" careers software engineer Switzerland`) and spend **two minutes**, not more. Record the ad language, the stack and the link of the best open role.
4. Fill `why me` with one sentence that connects their problem to your work. If you can't write it in one sentence, move the company down a tier.
5. Give each one a status: **apply** (a role fits), **watch** (good company, no role: set a job alert) or **drop** (German required, or a pure Java test).

A finished row looks like this (the content is an example, not a current opening):

| Company | Tier | Ad language | Stack | Why me | Status |
|---|---|---|---|---|---|
| Payrexx | A | check the ad | check the ad | "They run POS terminals; I build the backend flows behind terminals at Bold." | apply / watch / drop |

**You are done when** all 30 rows have a status and at least 10 say *apply*. If fewer than 10 do, widen in this order: more Zurich companies from swissdevjobs.ch (§9), then remote Swiss roles, then Tier C.

---

## 6. Remote work for a non-Swiss company — what to know first

You said you'd consider keeping a foreign employer. It's possible, but three systems get involved: social security, corporate tax and your own tax.

### 6.1 Social security: who pays when the employer isn't Swiss?

If you live and work in Switzerland, you are normally insured in the Swiss system, wherever the employer sits. The first layer of that system is **AHV/IV/EO**: old-age pension (AHV), disability insurance (IV) and income compensation for service and parental leave (EO).

With a Swiss employer you notice little. The contribution is split in two halves, and the employer deducts yours and pays both. With an employer that has no presence in Switzerland, there may be nobody to charge. The system then treats you as an **employee without a contributing employer** (German abbreviation: **ANobAG**). You register with the compensation fund of your canton (*Ausgleichskasse*, the office that collects these contributions) and pay them yourself.

For an employer outside the EU, EFTA and the UK, for example in Colombia, the usual result is that **you owe both halves** plus an administration fee:

```text
                               employee   employer   you pay as ANobAG
AHV/IV/EO                        5.3 %      5.3 %      10.6 %
ALV (unemployment insurance)     1.1 %      1.1 %       2.2 %   up to CHF 148,200 of salary
Family allowance contribution      —       varies by canton      often yours too

Example: gross salary CHF 100,000
10.6 % + 2.2 % = 12.8 %  →  CHF 12,800 a year, instead of CHF 6,400 as a normal employee
```

These are the 2026 rates; ask the compensation fund for the 2027 ones. Three more things that a Swiss employer arranges for you are then open questions: the occupational pension (§8.3), accident insurance, and salary during illness.

### 6.2 The employer's risk: permanent establishment

A **permanent establishment** is a taxable presence. If a tax authority decides that your work in Switzerland creates one, the foreign company can owe Swiss corporate tax and must keep Swiss records. The risk for one engineer working from home is often small, but the analysis costs money, so many companies refuse.

The usual way around it is an **Employer of Record (EOR)**: a company in Switzerland that is formally your employer. It signs a Swiss contract with you, pays the social contributions, and invoices the foreign company. The foreign company pays a fee for this on top of your salary. In Switzerland, lending staff to another company is a licensed activity, so the EOR must have that licence.

### 6.3 Your own tax

You become a Swiss tax resident. How the salary is taxed depends on the setup, so this needs one hour with a professional, not a paragraph here.

### 6.4 Action: find out whether this is a real fallback

Do this before you count on it. Two messages and one appointment:

1. **To the employer's HR:** "Is the company open to employing me from Switzerland, for example through an Employer of Record? Who decides, and by when could we know?"
2. **To the compensation fund of the Canton of Bern** (search "Ausgleichskasse Kanton Bern"): "I will live in Bern and work remotely for an employer without a presence in Switzerland. Am I an ANobAG, which contributions do I pay, and how do I register?"
3. **To a fiduciary** (*Treuhänder*, a professional who does accounts, payroll and tax for individuals and small firms): book one hour and bring the answers from 1 and 2.

If the answer is no, the fallback doesn't exist, and your plan is a Swiss contract. It is better to know that early.

---

## 7. The Swiss application package

### 7.1 What goes in, and what to do

A Swiss application is a **dossier**: CV, cover letter, reference letters and diplomas in one consistent set of PDFs. Many companies accept less, but they notice when a serious candidate can't produce the rest.

| Item | Swiss norm | Action |
|---|---|---|
| **CV length** | Two pages is standard; a one-page US-style résumé can look thin | Your current PDF has three pages: cut it to two, with numbers (`career/03_cv_and_applications.md` §3) |
| **Photo** | Common, not mandatory | Optional; if used, professional and neutral |
| **Personal details** | Location, languages and work authorization expected | Header lines (§1, §2) |
| **Languages** | CEFR levels expected | "Spanish — native; English — C1; German — A1 (in progress)" |
| **Format** | Many firms use an applicant-tracking system | Single column, text-based PDF, no tables or text boxes |
| **Reference letters** | **Swiss employers expect them** | Ask now (§7.3) |
| **Diplomas** | Sometimes requested | Have a PDF of your physics degree, with an English translation |
| **Cover letter** | Still common, short | One page, tailored, three paragraphs (template in `career/03_cv_and_applications.md` §5) |
| **Notice periods** | One to three months is normal in Switzerland | Say your start date plainly (§7.4) |

An **applicant-tracking system (ATS)** is the software that stores applications. It extracts the text of your PDF and lets recruiters search it. If the text layer is broken, the recruiter's search for "Python" doesn't find you. Test it: open the PDF, select everything, paste into a plain text editor, and read what comes out.

### 7.2 The *Arbeitszeugnis*, and why your letters matter

An ***Arbeitszeugnis*** is the formal work certificate. In Switzerland every employee has a legal right to one, at any time and when they leave. It states the role, the dates, the tasks, and an assessment of performance and behaviour. Because everybody has them, a recruiter expects to see one per employer.

The certificates must be true but also benevolent, so a kind of code developed. The well-known top grade is *"stets zu unserer vollsten Zufriedenheit"* ("always to our fullest satisfaction"). Without "always" and "fullest", it is a lower grade. You will see this when a Swiss employer writes one for you.

Your former employers are not Swiss and don't know the format. Nobody expects a German certificate from them. A clear **reference letter in English on company letterhead** does the job, if it contains the same elements.

### 7.3 Action: ask for the letters this week

Ask your former employers first: Headcount365, Team International and Guane. It gets harder with every month after you leave, because managers move on. For a current employer, the letter normally comes later, at the offer stage.

Make it easy: send a draft. Most managers will edit a draft within a day; few will write a page from nothing.

```text
Subject: Reference letter for my applications in Switzerland

Hi <name>,

I'm moving to Switzerland and applying for backend roles there. Swiss employers
expect a short reference letter from each previous company. Would you be willing
to sign one?

To save you time I've attached a draft. Please change anything that doesn't
match how you saw my work. It needs the company letterhead, your name and role,
and a signature. A scanned PDF is fine.

It would help me a lot to have it by <date, two weeks from now>.

Thank you,
Luis
```

The draft should contain, in this order: your role and exact dates; the team and the main responsibilities; two or three achievements that the manager can confirm; a sentence that explicitly assesses your work and your cooperation with others; the reason for leaving, if neutral; an offer to answer questions, with contact details.

**If somebody doesn't answer:** remind them once after a week. Then ask a team lead or a senior colleague instead. A letter from the person who worked with you is worth more than a confirmation of dates from HR, but the confirmation is better than nothing.

### 7.4 Notice periods, and how to answer "when can you start?"

A **notice period** is the time between resigning and leaving. The legal default in Switzerland is:

| Situation | Notice |
|---|---|
| Probation (the first month by default, up to three by contract) | 7 days, at any time |
| First year of service | 1 month, to the end of a month |
| Second to ninth year | 2 months, to the end of a month |
| From the tenth year | 3 months, to the end of a month |

Contracts can change this, and **three months is common for senior staff** from the start. Two consequences for you:

- **Employers are used to waiting.** Applying in December or January for a start in February to April is normal, not early.
- **"To the end of a month" matters.** With two months' notice, resigning on 3 March means leaving on 31 May. Resigning on 28 February means leaving on 30 April. One signature a few days earlier saves a month.

For your answer, look up the notice in your current contract and give a date, not a duration: "I can start on <date>. My notice is <x>, and I'm in Bern from February."

### 7.5 The section in one minute

A two-page CV with a clean text layer, one letter per employer, the degree as a PDF, and a one-page cover letter. Letters take the longest and depend on other people, so ask first. Know your earliest start date.

---

## 8. Salary expectations

### 8.1 The ranges

Estimates from aggregators, collected in November 2026. Treat them as ranges for negotiation, not facts. A **percentile** says how many are below: at the 25th percentile, a quarter of the reported salaries are lower. The **median** is the middle one.

| Setting | Typical gross annual (CHF) |
|---|---|
| Zurich, senior software engineer — base | ~117k (25th percentile) to ~170k (75th); median around 130–137k |
| Bern, senior software engineer | median ~112k; range ~95–150k |
| Zurich big tech — total compensation including equity and bonus | published medians between about 165k and 185k, with a much higher upper quarter |
| Remote for a Swiss company, living in Bern | often negotiated somewhat below the Zurich equivalent |

A second look in December gave lower base figures from other sources: Indeed shows about 118k for Zurich and 107k for Bern, and PayScale a median of about 122k for all of Switzerland. The Indeed numbers rest on 10 and 5 salaries, so they prove little. The honest conclusion: 120–140k base is a normal senior range in Zurich, and Bern is roughly 10–15% lower.

**Base** and **total compensation** are different things. Base is the fixed salary. Total compensation adds the bonus and **equity** (shares in the company). Never compare the total from one company with the base of another.

### 8.2 The 13th salary

Many Swiss contracts pay the annual salary in 13 parts instead of 12. The extra part normally arrives in December, or half in summer and half in December. It is not a bonus: it is part of the agreed salary, and if you leave during the year you get your share.

The trap is in monthly numbers:

```text
"CHF 10,000 a month"
  × 12 = CHF 120,000 a year
  × 13 = CHF 130,000 a year      the same sentence, CHF 10,000 apart

CHF 130,000 a year
  / 13 = CHF 10,000 per month, plus one more in December
  / 12 = CHF 10,833 per month, nothing extra
```

So always speak in **annual gross including the 13th**, and ask: "Is that figure times 12 or times 13?" *Gross* means before social contributions, pension and tax.

### 8.3 The pension fund

Swiss pensions have three layers, called pillars:

1. **First pillar, AHV:** the state pension (§6.1). The same rules apply to everyone.
2. **Second pillar, BVG or *Pensionskasse*:** the occupational pension. Your employer chooses the pension fund. You both pay in every month, and the money belongs to you: it moves with you when you change jobs.
3. **Third pillar:** private saving, optional, with a tax advantage.

The second pillar is where two offers with the same salary can differ by thousands of francs. The law only requires the fund to insure salary up to a limit (CHF 92,160 in 2027), after subtracting a fixed amount called the *coordination deduction* (CHF 26,880 in 2027). It sets minimum yearly credits by age (7% at 25–34, 10% at 35–44, 15% at 45–54, 18% from 55), and the employer must pay at least half. Good employers insure the whole salary and pay more than half.

Worked example for a salary of CHF 130,000 and a 10% credit:

```text
Legal minimum:   92,160 − 26,880 = 65,280 insured     × 10 % =  6,528 a year
                 employer pays half                              3,264

Better plan:    130,000 − 26,880 = 103,120 insured    × 10 % = 10,312 a year
                 employer pays 60 %                              6,187

Difference in employer money: about CHF 2,900 a year, at the same salary
```

Ask for the pension fund's one-page summary (*Vorsorgeplan*) with the offer, and read two lines: the insured salary, and the employer's share.

### 8.4 The other lines of an offer

| Term | What it means | What is normal |
|---|---|---|
| **Pensum** | The workload as a percentage. "80–100%" means that you may choose four or five days | Part-time is common and negotiable. The advertised salary is for 100%: at 80% you get 80% of it |
| **Vacation** | Paid days off besides public holidays | The legal minimum is four weeks; five is common in tech |
| **Weekly hours** | Contractual hours at 100% | 40 to 42 |
| **Sick pay** | Who pays your salary in a long illness | The law guarantees little in the first years; good employers have an insurance that pays 80% for up to two years. Ask |
| **Health insurance** | The employer does **not** provide it. Everyone buys their own basic cover | Put the monthly premium in your budget before you compare with a foreign salary |
| **Non-compete clause** | A limit on working for competitors afterwards | Read it carefully in fintech. Ask to remove or narrow it |

### 8.5 Have a number ready

Recruiters often ask for your expectation in the first call. "What's your budget?" is a fair first answer, but many will insist. For a senior payments role a defensible opening is:

- **Zurich: CHF 125–145k base.**
- **Bern: CHF 115–135k base.**

Adjust per company after you research it. The reasoning: the low end is about the median for the city; the high end is justified by the rare experience (payments), which a generic senior doesn't have. In general, name a range only if its lower end is acceptable, because that is the number people remember.

> 🎯 "For a senior role in Zurich I'm looking at 125 to 145 thousand gross a year, including a 13th salary if you have one. Where I land depends on the pension plan, the office days and the scope. Does that fit your range?"

**When the offer comes:** thank them, ask for it in writing, and take two or three days. Compare offers with one table: base, 13th or 12, bonus (guaranteed or target?), employer pension money, vacation, office days, travel cost. Negotiate one or two points, once, with a reason: "The role includes on-call, and the pension plan is at the legal minimum. Could we meet at 135?" Then stop. A long haggling round is unusual in Switzerland.

### 8.6 The section in one minute

Speak in annual gross. Ask "times 12 or 13?". Zurich 125–145k, Bern 115–135k as an opening. Compare the employer's pension money, not only the salary. Health insurance is yours to pay.

---

## 9. Channels, in order of yield

### 9.1 Where the roles are

1. **Company careers pages** for every Tier A/B company — the most reliable source. Aggregators show old ads for weeks after they close; the company's own page doesn't.
2. **LinkedIn** — recruiters search by location and headline, so a complete profile brings contacts without an application. Set it up once (§9.2).
3. **jobs.ch** and **jobscout24.ch** — the main general Swiss job boards. Both belong to the same company, so one is enough.
4. **swissdevjobs.ch** — developer-focused, usually shows salary ranges. Also useful for calibrating §8.
5. **englishjobsearch.ch** — filters for English-speaking roles; it lists a few hundred in the Bern area. Many aren't in software, so filter again.
6. **Specialist fintech recruiters** — useful for Zurich banking and fintech roles. The company pays them, never you. Be clear about your work authorization up front, and ask them not to send your CV anywhere without asking: two applications for the same role from two sources look bad.
7. **Community** — the **Swiss Python Summit** takes place every autumn at the OST campus in Rapperswil (22–23 October in 2026; no 2027 date found yet), plus fintech and Python meetups in Zurich and Bern on meetup.com. In a market this relationship-driven, one good conversation can be worth many cold applications.

### 9.2 Action: LinkedIn and alerts (60 minutes, once)

1. **Location:** Bern, Switzerland. Recruiters filter by it. State in the *About* text that you move in February 2027, so that the profile stays truthful.
2. **Headline:** "Senior Backend Engineer · Python · Payments & Reliable Distributed Systems".
3. **Open to work:** choose who sees it, *all members* or *recruiters only*. Locations: Bern, Zurich, remote Switzerland.
4. **Repeat the Python search below** as an alert on swissdevjobs.ch and jobs.ch.
5. **Three saved searches with daily alerts.** Type these in LinkedIn's job search box; `AND`, `OR` and quotes work as operators there:

```text
(payments OR fintech OR "card processing") AND (backend OR "software engineer")      location: Switzerland
Python AND senior AND (backend OR platform OR integration)                           location: Bern + 50 km
"software engineer" AND (ledger OR reconciliation OR "ISO 20022")                     location: Zurich + 25 km
```

If an alert returns more than about 20 roles a day, add a word. If it returns none in a week, remove one.

### 9.3 A message to a person, not only a form

For every Tier A company, also write to one person: an engineer or an engineering manager in the team. Short, specific, with one question:

```text
Hi <name>, I build the backend for card terminals at Bold (authorizations, voids,
reversals over MQTT) and I'm moving to Bern in February. I saw your team works on
<specific product>. How much of your backend is Python today, and would you
consider somebody strong in payments who'd switch to Kotlin? — Luis
```

It takes five minutes. If one in five answers, you learn more about the stack than any job ad says, and your application arrives with a name attached.

---

## 10. The timeline — start now

### 10.1 The plan, with dates

The search runs next to the study plan in `career/00_BERN_SPRINT.md`, which started on 16 November 2026.

| When | Do |
|---|---|
| **Weeks 1–2** (16–29 Nov) | Fix CV and LinkedIn; request reference letters; build the target list (30 companies, A/B/C/D); lab milestone 1 |
| **Weeks 3–10** (30 Nov – 24 Jan) | 6–10 tailored applications per week; track every one; interview prep from the hub daily; lab milestones 2–5 |
| **21 Dec – 3 Jan** | Most Swiss offices are half empty. Send fewer applications and don't read silence as a "no". Use the time for letters, the company list and tailoring. Many teams start hiring with the new budget in January |
| **Interviews** | Expect 3–5 rounds over 3–6 weeks: HR screen → technical interview → take-home or live coding → system design → team/culture, often on-site at the end. Remote early rounds are normal while you're still abroad. |
| **February** | Arrive; switch the CV header to "Bern"; register; ask your network for introductions now that you're local |

**If weeks 1–2 didn't happen as planned**, don't restart the plan. Do them now in this order, because the first two depend on other people: reference letters (30 minutes), target list (90 minutes), LinkedIn (60 minutes), CV (half a day). Then send the first five applications in the first week of January.

### 10.2 What pace, and what to expect

A reasonable pace is 60–80 applications over ten weeks, tailored to about 25 Tier A/B companies plus Tier C. The arithmetic behind it, as a planning assumption and not a statistic:

```text
70 applications
  × 15–20 % reply with a first call      →  10–14 first calls
  × about half go to a technical round   →   5–7 processes
  × about one in four ends in an offer   →   1–2 offers
```

Because one process takes 3–6 weeks, an offer in February needs a first call by early January. That is why applications start before you arrive.

**Tailored** means 30 minutes per application, not three hours: reorder the bullets so that the two most relevant are first, use the ad's own words for technologies you really know, and write the first paragraph of the letter for this company.

### 10.3 Action: the Friday review (20 minutes)

1. Update the tracker: every row has a *next step* with a date.
2. Send one polite follow-up for each application older than ten working days: "I'm still very interested. Is there any news on the process?"
3. Compute the response rate per tier: first calls divided by applications older than two weeks.
4. Diagnose with the table:

| What you see after four weeks | Likely cause | First thing to change |
|---|---|---|
| Under 10% get a first call | The screens of §1: language, authorization, location | The CV header, not your skills |
| First calls, but no technical round | Salary number, German, or an unclear story | The first-call answers (§11.2) |
| Technical rounds, but no final round | Preparation gap | Note every question you missed; feed the review queue |
| Final rounds, but no offer | Fit, or another candidate | Ask for feedback; practise the behavioural stories |

---

## 11. What Swiss interviews reward

### 11.1 Four things that score

- **Precision over enthusiasm.** Understatement reads as competence; overclaiming reads as risk. "I've built this; I haven't operated that at scale" is a strong sentence here.
- **Reliability culture.** Payments, banks and insurers care about correctness, auditability, testing and operations. Your lab is built to show exactly this.
- **Long-term thinking.** Expect questions about how a system ages: maintainability, documentation, migrations. Your ADRs are the answer. An **ADR** (architecture decision record) is a one-page note that says what was decided, why, and what it costs.
- **Process maturity.** Code review, CI/CD (automated build, test and deployment), incident handling, on-call. Your Bold on-call experience is evidence. Prepare one incident story in **STAR** form: situation, task, action, result (`week4_architecture/05_leadership_star.md` §2).

The same idea said in two ways:

| Reads as risk | Reads as competence |
|---|---|
| "I'm an expert in Python and I can do anything." | "Python is my main language. I know the runtime well. I haven't written C extensions." |
| "Our system never lost a payment." | "We designed for lost responses. When one happened, the terminal sent a reversal. I can walk you through it." |
| "Django? Sure, no problem." | "I've used FastAPI more. I know Django's structure and I'd need a week to be productive." |

Use only sentences that are true for you. The pattern matters: claim, limit, evidence.

### 11.2 The first call: seven questions you can prepare word for word

| Question | A good answer contains |
|---|---|
| "Tell me about yourself" | The positioning statement plus one sentence on why Switzerland. 60 to 90 seconds |
| "Why us?" | One concrete fact about their product, connected to your work |
| "How is your German?" | "A1. I'm learning. I work in English today." Then stop |
| "What is your work authorization?" | The confirmed wording from §2 |
| "When could you start?" | A date (§7.4) |
| "What salary do you expect?" | The range in annual gross (§8.5) |
| "Do you have questions?" | "How much of the daily work is in English?", "How many office days does the team keep?", "What are the next steps?" |

Punctuality is part of the evaluation. Join the call two minutes early, and arrive ten minutes early on-site. After an interview, a three-sentence thank-you mail the same day is normal and enough.

---

## Self-check

1. State your positioning statement from memory in under 20 seconds.
2. Which three screens do Swiss recruiters apply before reading your skills?
3. What exactly should your CV header say about work authorization, and what must you confirm first?
4. Why is payments ranked first for you, and what is the honest answer about law firms?
5. Name four Tier A companies and why each matches your Bold experience.
6. What is an *Arbeitszeugnis*, and why should you request reference letters now?
7. What are the admin risks of working remotely for a foreign employer while living in Bern?
8. What salary range would you quote for a senior payments role in Zurich, and in Bern?
9. What is the realistic interview timeline, and why does applying in November make sense for a February move?
10. A company offers "CHF 10,000 a month". What is the first question, and how much money depends on it?
11. Two offers have the same salary. How can the pension fund make one of them clearly better?
12. Your contract has two months' notice, to the end of a month. You resign on 3 March. When are you free, and what would one week earlier have changed?
13. After four weeks, 40 applications have produced two first calls. What do you change first, and why?

<details markdown="1">
<summary><strong>Answers</strong></summary>

**1.** "Senior backend engineer, Python, specialising in payment processing and reliable distributed systems. I've built card-payment flows for POS terminals on AWS — authorizations, voids, reversals over MQTT — and vendor-agnostic integration middleware with idempotency and reconciliation. Physics background; I care about correctness under concurrency and failure." Time it. If it takes more than 20 seconds, drop "on AWS" and "vendor-agnostic", never the payment operations.

**2.** Language (can you work in the team's language?), work authorization (can you start without extra steps?) and stability (do you live here, will you stay?). Evidence comes after these three.

**3.** One short sentence that you have confirmed with an official source, with a date if one applies. Use the same sentence everywhere, and keep the details in your private notes (§2).

**4.** Payments is where your experience is rare and matches the daily problems of the employer: terminal flows, reversals, webhooks, idempotency, over unreliable networks. Law firms buy software and rarely employ senior backend engineers. If the legal domain attracts you, look at regtech inside fintech: AML monitoring, KYC, sanctions screening, audit trails.

**5.** Any four of these. TWINT: mobile payments at national scale, where retries and duplicates matter as they do at the terminal. Worldline Switzerland: card acquiring and terminals, the same operations you handle; ask about the restructuring. wallee: payment modules and acquirer integrations, which combines terminals with your integration work. Payrexx: PSP with its own POS terminals, close to Bern. Datatrans (Planet): payment gateway, tokenization, 3-D Secure. SIX: interbank payments, ISO 20022.

**6.** The formal Swiss work certificate, which every employee has a right to. It covers role, dates, tasks and an assessment. Foreign employers don't issue it, so you ask for an English reference letter with the same content. Now, because managers change jobs and remember less every month, and because the letters depend on other people's time.

**7.** Social security: you may count as an employee without a contributing employer (ANobAG) and pay both halves, about 12.8% with unemployment insurance. The employer fears a permanent establishment, a taxable presence in Switzerland, and may refuse or require an Employer of Record. Your tax setup needs advice, and the occupational pension, accident and sick-pay cover aren't automatic. Ask the compensation fund of the Canton of Bern, a fiduciary, and the employer itself.

**8.** Zurich CHF 125–145k base, Bern CHF 115–135k base, always as annual gross and including a 13th salary if there is one. Choose a range whose lower end is acceptable.

**9.** Three to five rounds over three to six weeks, after a search that needs weeks to produce the first call. Add a notice period of one to three months. Starting in November puts the first offers around your arrival. Starting in February would put them in April or later.

**10.** "Times 12 or times 13?" The answer is worth CHF 10,000 a year: 120,000 or 130,000.

**11.** The law only requires the fund to insure salary up to about CHF 92,160 and the employer to pay half. A better plan insures the whole salary and the employer pays more than half. At CHF 130,000 the example in §8.3 gives about CHF 2,900 more employer money each year.

**12.** On 31 May. The two months start at the end of March, because notice runs to the end of a month. Resigning in the last days of February would have freed you on 30 April, a month earlier.

**13.** The CV header, because 5% is below the 10% line and the first filter is practical: language, authorization, location. Check also that the PDF's text can be extracted, and that you're not applying to roles that require German. Your skills haven't been read yet, so studying more doesn't fix this number.

</details>

---

### Sources

Looked up through web search on 22 December 2026, mostly from search summaries rather than a full reading of each page. (Nov) means used in November and not checked again. Open the page before you rely on a number in a negotiation.

**Salary:** [Glassdoor — Senior SWE Zurich](https://www.glassdoor.com/Salaries/zurich-switzerland-senior-software-engineer-salary-SRCH_IL.0,18_IM1144_KO19,43.htm) (Nov) · [levels.fyi — Zurich](https://www.levels.fyi/t/software-engineer/levels/senior/locations/zurich-che) · [Indeed — senior developer](https://ch.indeed.com/career/senior-developer/salaries) · [PayScale — Switzerland](https://www.payscale.com/research/CH/Job=Senior_Software_Engineer/Salary) · [whatisthesalary — Switzerland](https://whatisthesalary.com/it-salaries/what-is-the-senior-software-engineer-salary-in-switzerland/) (Nov) · [Glassdoor — Bern software jobs](https://www.glassdoor.com/Job/bern-software-engineer-jobs-SRCH_IL.0,4_IM1692_KO5,22.htm) (Nov)

**Employment terms and social insurance:** [Federal government — 2027 AHV and pension-fund limits](https://www.admin.ch/de/newnsb/BqB41FVYi5FB) (German) · [Code of Obligations, art. 335c — notice](https://www.droit-bilingue.ch/en-fr/2/22/220-335c-468.html) · [VZ — working for a foreign company, ANobAG](https://www.vermoegenszentrum.ch/wissen/im-auftrag-einer-auslandfirma-taetig-und-doch-voll-versicherungspflichtig) (German) · [PwC — 2026 social insurance rates](https://www.pwc.ch/de/publications/2026/Eckwerte%20Sozialversicherungen_DE_2026.pdf) (German) · [BSV — social security](https://www.bsv.admin.ch/en/case-1) (Nov) · [Taxolution — international work arrangements](https://www.taxolution.ch/swiss-tax-guide/complete-guide-on-international-work-arrangements/) (Nov) · [ch.ch — Working in Switzerland](https://www.ch.ch/en/working-switzerland-eu-efta) (Nov)

**Companies:** [TWINT careers](https://careers.twint.ch/o/software-engineer-java-kotlin) · [Worldline — sale to SIX, May 2026](https://investors.worldline.com/en/home/news-events/financial-press-releases/2026/pr-2026_05_04_01) · [swissinfo — Worldline recovery plan](https://www.swissinfo.ch/eng/worldline-begins-final-capital-raise-underpinning-recovery-plan/91084844) · [Datatrans — becoming Planet](https://www.datatrans.ch/en) · [Yapeal — about](https://www.yapeal.ch/en/company/about-yapeal/) · [wallee — technical lead posting](https://join.com/companies/wallee/jobs/16766562-technical-lead-for-payment-modules-and-acquirer-integrations) (Nov) · [Payrexx — POS terminals](https://payrexx.com/en/blog/pos-terminal) (Nov) · [Weblaw](https://imanage.com/technology-partners/weblaw/) (Nov) · [Legartis](https://legartis.ai/about) (Nov)

**Applications and events:** [Expatica — Swiss CV tips](https://www.expatica.com/ch/employment/finding-a-job/applying-for-a-swiss-job-cv-and-interview-tips-443305) (Nov) · [UZH career services — CV](https://www.careerservices.uzh.ch/en/ratgeber/bewerbung/bewerbungsdossier/Lebenslauf.html) (Nov) · [englishjobsearch.ch — Bern](https://englishjobsearch.ch/in/berne) (Nov) · [Swiss Python Summit](https://www.ost.ch/en/details/events/swiss-python-summit-2026)

**From general knowledge, not looked up:** train times, the wording of the *Arbeitszeugnis* grades, the vacation minimum, the split of the pension credits by age, the unemployment-insurance ceiling, sick-pay practice, the licence for lending staff, and which job boards belong together.
