# Workshop Project 7 — Brownfield: Contributing to Real Open Source

> **Mission:** the gap no greenfield project can close — becoming effective in a large codebase you did *not* write. Seniors spend most of their time reading unfamiliar code, changing it safely with partial understanding, and getting reviewed by people with higher standards than yours. This thread runs **every Saturday from W-Week 3**, plus a full sprint in W-Week 15. **Portfolio pitch:** merged PRs into projects people have heard of are the single most credible line on a profile — they're vouched-for by maintainers, not self-graded.

**Effort:** ~1 day/week all semester + one full week. **Deliverable:** ≥ 3 merged non-trivial PRs, and one *codebase map* document.

---

## Why this is non-negotiable

Every other workshop project is *yours* — your design, your mental model, code you understand because you wrote it yesterday. Real work is almost never that. The skills that only brownfield builds: navigating hundreds of files to the ten that matter, forming a correct mental model from reading rather than authoring, making a surgical change that respects conventions you didn't set, writing a PR description that earns a busy maintainer's trust, and *taking review* — having someone better tell you you're wrong, and integrating it. Interviewers probe this directly ("how do you get up to speed in a new codebase?") and the honest answer requires having done it.

## Choosing targets (Day 21 / W-Week 3 Saturday)

Pick **two** projects, one "learning" and one "stretch":

- **Learning target:** a mid-sized, well-run Python project with a `good-first-issue` label and a contributing guide — HTTPX, Rich, Typer, pydantic, SQLModel, a FastAPI ecosystem library. Friendly, fast review, real users.
- **Stretch target:** something whose internals overlap your reading — CPython (docs or a stdlib bug), Django/DRF, SQLAlchemy, Celery, a database driver. Harder, slower, more prestige, and directly reinforces the theory.

Criteria that matter: active maintenance (merges in the last month), a visible review culture, a test suite you can run locally, and a `CONTRIBUTING.md`. Avoid abandoned repos and one-maintainer projects with a PR backlog.

## The contribution protocol (repeat per PR)

1. **Run it and read it before touching anything.** Clone, get the test suite green locally (that alone teaches their tooling). Read the architecture docs, then trace one feature end to end.
2. **Start small to earn trust:** a doc fix that required understanding, a failing-edge-case test, a small well-scoped bug from the tracker. Your *first* PR to a project is also a test of your PR *hygiene* — small, focused, tested, clearly described.
3. **Communicate first on anything non-trivial:** comment on the issue with your intended approach *before* coding; maintainers reward this and it saves wasted work — it's also the ambiguity-and-influence rep.
4. **Match their conventions, not yours.** Their formatting, their test style, their commit format. Fitting in is the skill.
5. **Write the PR description a busy person can approve:** what, why, how tested, screenshots/output if relevant. Link the issue.
6. **Take the review well.** Every requested change is free senior mentorship. Integrate, thank, iterate. Do not get defensive — this is the exact muscle the reading couldn't build.

## The escalation ladder (aim to climb it across the semester)

Docs → a test for existing behavior → a small bug fix → a bug fix requiring a real mental model → a small feature → a performance or refactor PR touching real internals. Three merged PRs minimum; if one is on your stretch target's internals, that's a portfolio centerpiece.

## The codebase-map deliverable (W-Week 15)

For your stretch target, write `codebase-map.md` (publish it as a gist or blog post): the module structure, the core abstractions and where they live, the request/data flow through the system, where the tests are and how they're organized, and "if I had to add feature X, here's where I'd start." **This document is the artifact of the brownfield skill** — it proves you can build a mental model of a large system you didn't write, which is exactly what a new job asks on day one.

## Concepts exercised

Reading > writing · convention-matching · git collaboration (fork, branch, rebase on upstream, resolve conflicts — Week 3's git material with real stakes) · taking code review · issue triage and scoping · testing in an unfamiliar suite · the parts of the reading your targets happen to use, seen in production-grade code.

## Interview stories this buys

"How do you get productive in a new codebase?" → your protocol and your codebase-map, from real experience. · "Tell me about receiving difficult feedback" → a real review thread where a maintainer changed your mind. · "Have you contributed to open source?" → merged PRs, linkable. · Any question about a library you contributed to → insider knowledge. This is also the strongest *external validation* on the whole profile — someone else merged your code.
