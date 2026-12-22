# Switzerland: Industries, Companies, and Your Search Strategy

> **The short version.** Your strongest position in the Swiss market is not "senior Python developer" — there are many of those. It is **"senior backend engineer who has built card-payment flows, ledgers and reliable messaging, with a physics background."** Payments and financial infrastructure is where that is rare and where Switzerland pays for it. Target English-first payment, fintech, banking-tech and insurance employers in Bern and Zurich first; use consultancies with Bern offices as the fastest entry path; treat research software as your differentiated second lane. Start applying in the next two weeks, not in February.
>
> Figures and openings here were checked in November 2026. Salaries are estimates from aggregators, and openings change weekly — verify each company's careers page before applying.

---

## 1. How the Swiss market will read you

Swiss hiring managers screen for three things before skills: **language fit, work authorization, and stability**. Only then do they read your experience. Plan your application so all three are answered in the first five lines of the CV.

| Screen | What they look for | Your answer |
|---|---|---|
| **Language** | Can you work in the team's language? | English-first teams only for now. Say "Professional English; German A1, learning" — never hide the German level, because the interview will reveal it anyway. |
| **Work authorization** | Will hiring you require a permit application? | See §2. If you need no sponsorship, say so in the header. This is the single biggest filter for non-EU candidates. |
| **Stability** | Will you stay? Do you live here? | "Based in Bern from February 2027" on the CV and LinkedIn. Swiss employers favour people already resident or with a fixed move date. |
| **Evidence** | Can you prove the CV? | Your lab repo, reference letters (§7), and specific numbers from your roles. |

### Your positioning statement — use it everywhere

> *"Senior backend engineer (Python) specialising in payment processing and reliable distributed systems. I've built card-payment flows for POS terminals on AWS — authorizations, voids, reversions over MQTT — and vendor-agnostic integration middleware with idempotency and reconciliation. Physics background; I care about correctness under concurrency and failure."*

That paragraph tells a Swiss fintech recruiter, in 15 seconds, that you have done the exact work they hire for. A generic "Python developer with 7 years of experience" tells them nothing.

---

## 2. Work authorization — the line that changes your response rate

For non-EU candidates, a Swiss employer normally has to prove no suitable Swiss or EU/EFTA candidate exists and fit the hire into an annual quota. Many recruiters filter out non-EU applicants on that basis before reading anything else — so if your permit gives you the right to work without sponsorship, that fact belongs in the first line of your CV.

What to write, once your permit status is confirmed:

```text
Work authorization: Swiss permit with full right to work — no sponsorship required
```

If the permit isn't in hand yet, add the expected date. Your personal details for this section are in `career/PRIVATE_work_authorization.md` (kept out of the public repository).

> ⚠️ Confirm the exact conditions with the cantonal migration office before you put it in writing. This section describes the general rule, not legal advice.

---

## 3. Geography from Bern

You said yes to all four options. Here is what each one actually opens.

| Location | Train from Bern | Market size for you | Language reality | Verdict |
|---|---|---|---|---|
| **Bern** | — | Small–medium | Mixed. Public sector and many corporates (SBB, Post, Mobiliar) work in German; TWINT, some Swisscom units, consultancies and international firms work in English | **Primary**, but the English-first slice is narrow — be selective |
| **Thun** | ~20 min | Small | Mostly German | Worth one company: **Payrexx** (payments, POS terminals) |
| **Fribourg / Biel** | ~20–25 min | Small | Bilingual German/French | Opportunistic |
| **Zurich** | ~1 h | **Largest by far** | **English is common** in tech, banks' tech units, scale-ups and big tech | **Primary.** Most hybrid roles ask 2–3 office days/week — a 1h train with laptop time is a normal Swiss commute |
| **Winterthur** | ~1 h 15 | Small | Mixed | One company: **wallee** (payments, acquirer integrations) |
| **Basel** | ~1 h | Medium | English in pharma/data | Second lane: scientific computing, data platforms |
| **Zug** | ~1 h 20 | Small | English in crypto | Opportunistic: digital-asset banks |
| **Lausanne / Geneva** | 1 h 10 – 1 h 50 | Medium | French + English | Remote-friendly roles only |
| **Remote, Swiss company** | — | Growing | Usually English | Strong option; salaries pegged slightly below Zurich |
| **Remote, foreign company** | — | Large | English | Possible, with real admin caveats (§6) |

**Practical consequence:** search "Bern OR Zurich OR remote Switzerland" and treat Zurich hybrid as part of your home market. Limiting yourself to Bern alone, with no German, would leave you a small pool.

---

## 4. Industries, ranked for your profile

You asked about finance and law firms. Here is the honest ranking for *your* profile, not the market in general.

| Rank | Industry | Fit | Why |
|---|---|---|---|
| 1 | **Payments & fintech** | ★★★★★ | Direct match: POS card flows, webhooks, idempotency, ledgers, AWS IoT. Few candidates have this. |
| 2 | **Banking tech & financial market infrastructure** | ★★★★☆ | Ledgers, reconciliation, ISO 20022, correctness culture. Many teams are Java-first — target Python, data and integration teams. |
| 3 | **Insurance & reinsurance** | ★★★★☆ | Large Python/data estates, integration-heavy, stable employers, English at Swiss Re and Zurich Insurance. |
| 4 | **Consultancies with Bern offices** | ★★★★☆ | Fastest route in. English-friendly, they place you on bank/insurance/public-sector projects, and they hire for adaptability. |
| 5 | **Scientific & research software** | ★★★☆☆ (differentiated) | Physics + Python + HPC/CUDA coursework. Research institutes and pharma work in English. Lower pay, high stability. |
| 6 | **Big tech & scale-ups (Zurich)** | ★★★☆☆ | Highest pay, hardest interviews (algorithms weigh heavily — your Week 6 material). Worth a few shots, not your main bet. |
| 7 | **Crypto / digital-asset banks (Zug, Zurich)** | ★★★☆☆ | Ledgers and payment rails match well; the sector is volatile. |
| 8 | **Public sector / federal administration (Bern)** | ★☆☆☆☆ for now | Bern's largest employer, but German or French is effectively required. Revisit at German B2. |
| 9 | **Law firms / legal tech** | ★☆☆☆☆ | See below. |

### Why not law firms

Law firms in Switzerland employ IT operations staff and buy software; they rarely employ senior backend engineers, and when they do, the roles are small and internal. Legal tech is a real but tiny segment — **Weblaw** (Bern, legal publishing and search), **Legartis** (Zurich, AI contract review), **LEXR** (Zurich). If the legal domain genuinely interests you, the place where your skills are paid well is **regtech and compliance inside fintech**: AML transaction monitoring, KYC pipelines, sanctions screening, audit trails. That is legal-adjacent work built on exactly the event-sourced, idempotent, auditable systems you already understand.

### Why payments is your lane — say this in interviews

> "Payments is where my experience is rarest. Plenty of engineers have built CRUD APIs; fewer have handled authorization, void and reversal state on POS terminals over an unreliable network, where a duplicate message means a double charge. That's what I've done at Bold, and it's the problem Swiss payment companies have every day — TWINT at national scale, acquirers like Worldline, PSPs like Datatrans, wallee and Payrexx."

---

## 5. Target companies

**How to use this table:** these are companies where your profile fits and where English-first engineering is plausible. **It is not a list of current openings.** Before applying, open each careers page, read the actual stack and language requirement, and keep only real matches. Many Swiss fintechs are Java-first — a Java/Spring requirement is not automatically a "no" if the team also runs Python services, but do check.

### Tier A — apply first (strongest fit)

| Company | Where | What they do | Notes for you |
|---|---|---|---|
| **TWINT** | Bern & Zurich (hybrid) | Swiss mobile payments | Senior roles advertised in English, German a plus; offices in both cities. Backend leans Java/Spring and Kafka — lead with payments and reliability, offer Python + willingness to work in Java. |
| **Worldline Switzerland** | Zurich | Card acquiring, POS terminals (the former SIX Payment Services) | Closest match to your Bold work: terminals, authorizations, reversals. |
| **wallee** | Winterthur (hybrid) | Payment platform, POS terminals | Has advertised a technical lead for payment modules and acquirer integrations — exactly your integration-middleware story. |
| **Payrexx** | Thun (~20 min) | PSP for SMEs, own POS terminals | Closest payments company to Bern. |
| **Datatrans** | Zurich | Payment gateway for large merchants | Gateway, 3-D Secure, tokenization. |
| **SIX Group** | Zurich | Financial market infrastructure; operates the SIC interbank payment system | ISO 20022, instant payments, correctness culture. |
| **PostFinance** | Bern | Bank and payments | German-heavy; apply only to roles that state English. |

### Tier B — strong fit, broader

| Company | Where | Why |
|---|---|---|
| **UBS**, **Julius Bär**, **Zürcher Kantonalbank** | Zurich | Large tech units; UBS works widely in English. Python in data, risk and automation teams. |
| **Swiss Re**, **Zurich Insurance** | Zurich | English corporate language, large Python/data estates. |
| **Swisscom** | Bern (Ittigen) / Zurich | Telecom; some units English-first. |
| **Neobanks** (Yapeal, Neon and others) | Zurich | Small teams, payments-heavy. Check stack and funding status. |
| **Sygnum**, **AMINA Bank** | Zurich / Zug | Regulated digital-asset banks: ledgers, custody, payment rails. |

### Tier C — consultancies with Bern offices (fastest entry)

**Zühlke, ELCA, ti&m, Mimacom, ERNI, Fincons, Puzzle ITC.** All have posted engineering roles in Bern. They hire for broad competence and adaptability, often in English, and place you on bank, insurance and public-sector projects. A one-to-two-year consultancy role is a respected Swiss career step — it builds a local network and a Swiss reference letter fast.

### Tier D — your differentiated lane: research and scientific software

**Paul Scherrer Institute** (Villigen), **CERN** (Geneva), **ETH Zurich / EPFL** and the **University of Bern** (research software engineer roles), **MeteoSwiss**, **Roche / Novartis** (Basel — scientific computing and data platforms). Your Fractales parallelism, cellular-automata framework and physics degree are first-class evidence here, and English is the working language of research.

### Big tech (a few applications, not the plan)

Google, Microsoft, Apple and other large tech companies have Zurich engineering sites. Pay is highest; interviews weigh algorithms and system design heavily. Apply to two or three once your Week 6 algorithm drills are solid.

---

## 6. Remote work for a non-Swiss company — what to know first

You said you'd consider keeping a foreign employer. It's possible, but the admin is real:

- **Social security:** living and working in Switzerland generally puts you in the Swiss AHV/IV/EO system regardless of where the employer is. A foreign employer with no Swiss presence often isn't liable, so you register yourself as an **"employee of a non-contributing employer" (ANobAG)** and may pay both shares — currently about 10.6% combined for AHV/IV/EO, plus other insurances.
- **Employer risk:** your employer may worry that your presence creates a **permanent establishment** (a taxable presence) in Switzerland. Many foreign companies refuse for this reason, or require an Employer of Record service.
- **Tax:** you become a Swiss tax resident; how your salary is taxed depends on the setup.

**Before relying on this option**, talk to the AHV compensation fund of the Canton of Bern and a Swiss fiduciary (*Treuhänder*). If you want to keep Bold, ask them now whether they'd employ you through an Employer of Record. The answer decides whether this is a real fallback.

---

## 7. The Swiss application package

| Item | Swiss norm | Action |
|---|---|---|
| **CV length** | Two pages is standard; a one-page US-style résumé can look thin | Expand to two pages with numbers (see `03_cv_and_applications.md`) |
| **Photo** | Common, not mandatory | Optional; if used, professional and neutral |
| **Personal details** | Location, nationality and **permit status** expected | Header line with permit (§2) |
| **Languages** | CEFR levels expected | "English — C1/C2; Spanish — native; German — A1 (in progress)" |
| **Format** | Many firms use applicant-tracking systems | Single column, text-based PDF, no tables or text boxes |
| **Reference letters** | **Swiss employers expect them.** The *Arbeitszeugnis* (formal work certificate) is part of Swiss hiring culture | **Ask Bold, Headcount365, Team International and Guane for English reference letters now** — it gets harder after you've left |
| **Diplomas** | Sometimes requested | Have a PDF of your physics degree, with an English translation |
| **Cover letter** | Still common, short | One page, tailored, three paragraphs (template in `03_cv_and_applications.md`) |
| **Notice periods** | One to three months is normal in Switzerland | Employers are used to waiting — applying now for a Feb–March start is normal |

---

## 8. Salary expectations

Estimates from aggregators (Glassdoor, levels.fyi and others), November 2026. Treat them as ranges for negotiation, not facts.

| Setting | Typical gross annual (CHF) |
|---|---|
| Zurich, senior software engineer — base | ~117k (25th pct) to ~170k (75th pct); median around 130–137k |
| Bern, senior software engineer | median ~112k; range ~95–150k |
| Zurich big tech — total compensation incl. equity/bonus | median ~184k, upper quartile much higher |
| Remote for a Swiss company, living in Bern | often negotiated somewhat below the Zurich equivalent |

Things that are normal in Swiss offers and worth asking about: whether the salary is paid in 12 or **13 instalments**; the **pensum** (job ads say "80–100%" — part-time is common and negotiable); **pension (BVG / 2nd pillar)** contributions above the legal minimum; vacation (the legal minimum is four weeks; five is common in tech).

**Have a number ready.** Swiss recruiters often ask for your salary expectation in the first call. For a senior payments role in Zurich, a defensible opening range is **CHF 125–145k base**; in Bern, **CHF 115–135k**. Adjust per company after you research it.

---

## 9. Channels, in order of yield

1. **Company careers pages** for every Tier A/B company — the most reliable source.
2. **LinkedIn** — set your location to Bern now, add "Open to work" for Switzerland, and write the headline as your positioning statement. Recruiters search by location.
3. **jobs.ch** and **jobscout24.ch** — the main Swiss job boards.
4. **swissdevjobs.ch** — developer-focused, usually shows salary ranges.
5. **englishjobsearch.ch** — filters for English-speaking roles; it lists a few hundred in the Bern area.
6. **Specialist fintech recruiters** — useful for Zurich banking and fintech roles; be clear about your work authorization up front.
7. **Community** — the **Swiss Python Summit** runs every autumn in Rapperswil (October); Swiss fintech meetups in Zurich. One good conversation beats twenty cold applications in a market this relationship-driven.

---

## 10. The timeline — start now

| When | Do |
|---|---|
| **Weeks 1–2** (now) | Fix CV and LinkedIn; request reference letters; build the target list (30 companies, A/B/C/D); lab milestone 1 |
| **Weeks 3–10** | 6–10 tailored applications per week; track every one; interview prep from the hub daily; lab milestones 2–5 |
| **Interviews** | Expect 3–5 rounds over 3–6 weeks: HR screen → technical interview → take-home or live coding → system design → team/culture, often on-site at the end. Remote early rounds are normal while you're still abroad. |
| **February** | Arrive; switch the CV header to "Bern"; register; ask your network for introductions now that you're local |

**A reasonable pace:** 60–80 applications over ten weeks, tailored to ~25 Tier A/B companies, should produce roughly 10–15 first calls. If response rates are low after four weeks, the CV header (language, permit, location) is the first thing to fix — not your skills.

---

## 11. What Swiss interviews reward

- **Precision over enthusiasm.** Understatement reads as competence; overclaiming reads as risk. "I've built this; I haven't operated that at scale" is a strong sentence here.
- **Reliability culture.** Payments, banks and insurers care about correctness, auditability, testing and operations. Your lab is built to show exactly this.
- **Long-term thinking.** Expect questions about how a system ages: maintainability, documentation, migrations. Your ADRs are the answer.
- **Process maturity.** Code review, CI/CD, incident handling, on-call. Your Bold on-call experience is evidence — prepare one incident story in STAR form.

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

---

### Sources

[ch.ch — Working in Switzerland](https://www.ch.ch/en/working-switzerland-eu-efta) · [Glassdoor — Senior SWE Zurich](https://www.glassdoor.com/Salaries/zurich-switzerland-senior-software-engineer-salary-SRCH_IL.0,18_IM1144_KO19,43.htm) · [levels.fyi — Zurich](https://www.levels.fyi/t/software-engineer/levels/senior/locations/zurich-che) · [whatisthesalary — Switzerland](https://whatisthesalary.com/it-salaries/what-is-the-senior-software-engineer-salary-in-switzerland/) · [TWINT careers](https://careers.twint.ch/o/sr-software-engineer) · [wallee — technical lead posting](https://join.com/companies/wallee/jobs/16766562-technical-lead-for-payment-modules-and-acquirer-integrations) · [Payrexx — POS terminals](https://payrexx.com/en/blog/pos-terminal) · [englishjobsearch.ch — Bern](https://englishjobsearch.ch/in/berne) · [Glassdoor — Bern software jobs](https://www.glassdoor.com/Job/bern-software-engineer-jobs-SRCH_IL.0,4_IM1692_KO5,22.htm) · [Expatica — Swiss CV tips](https://www.expatica.com/ch/employment/finding-a-job/applying-for-a-swiss-job-cv-and-interview-tips-443305) · [UZH career services — CV](https://www.careerservices.uzh.ch/en/ratgeber/bewerbung/bewerbungsdossier/Lebenslauf.html) · [Taxolution — international work arrangements](https://www.taxolution.ch/swiss-tax-guide/complete-guide-on-international-work-arrangements/) · [BSV — social security](https://www.bsv.admin.ch/en/case-1) · [Swiss Python Summit](https://www.ost.ch/en/details/events/swiss-python-summit-2026) · [Weblaw](https://imanage.com/technology-partners/weblaw/) · [Legartis](https://legartis.ai/about)
