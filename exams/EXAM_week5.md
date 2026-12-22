# Week 5 Checkpoint Exam — Architecture

**Time: 90 minutes. No notes. Answer out loud first, then write.**
**Total: 100 points.** Target ≥ 85.

> **Why the bar is higher here:** your CV claims DDD, Hexagonal, and Clean Architecture. An interviewer will treat these as things you should be expert in, not familiar with. A 70% on databases was a gap; a 70% here is a credibility problem.

---

## Section A — DDD Strategic (20 pts)

**A1. (4)** State DDD's central claim in one sentence. When is DDD *not* worth applying, and why?

**A2. (6)** Define a bounded context. Explain why there can't be one universal "Customer" model. Then: why is a bounded context a better candidate for a service boundary than a technical layer?

**A3. (4)** Core vs supporting vs generic subdomain. Give the strategy for each and explain why the classification is fundamentally a budgeting decision.

**A4. (6)** What is an Anticorruption Layer (ACL) and when do you need one? **Give a concrete example from your own experience.** What's the design rule that tells you an ACL has leaked?

---

## Section B — DDD Tactical (25 pts)

**B1. (4)** Entity vs value object — state the test. Why must value objects be immutable?

**B2. (4)** What does a `Money` value object prevent that a `Decimal` plus a currency string doesn't? Connect this to "making illegal states unrepresentable."

**B3. (8)** **Define an aggregate.** Your answer must cover: the role of the root, the three properties, and *why* "one aggregate per transaction" is the rule. Then give one invariant that belongs inside a `Payment` aggregate and one that deliberately should not — and justify both.

**B4. (3)** Name two consequences of an aggregate that's too large. Why reference other aggregates by ID rather than by object reference?

**B5. (3)** Why does the aggregate *record* domain events rather than publishing them? Domain event vs integration event — why keep them separate?

**B6. (3)** What is an anemic domain model, why is it an anti-pattern, and what's the tell that you have one?

---

## Section C — Hexagonal / Clean / Onion (20 pts)

**C1. (4)** State the single idea shared by all three architectures. Give three concrete tests for whether you've actually achieved it.

**C2. (5)** Port vs adapter. Driving vs driven. **Which does the application implement, and which does it define?** Why did Cockburn draw a polygon rather than a layered stack?

**C3. (5)** What's the difference between hexagonal, clean, and onion? *(Careful — the honest answer needs framing.)*

**C4. (3)** **Who must own the port interface, and what goes wrong if it lives in the infrastructure package?**

**C5. (3)** What is the honest cost of this architecture? When would you not use it, and how would you adopt it incrementally in a live system?

---

## Section D — SOLID and Patterns (20 pts)

**D1. (5)** State SRP in terms of *actors*. Why is "a class should do one thing" a poor formulation? Distinguish divergent change from shotgun surgery.

**D2. (4)** State LSP's four behavioural rules. Why does the Square/Rectangle problem disappear under immutability? What client-code smell reveals an LSP violation?

**D3. (3)** Give three Python-idiomatic ways to satisfy OCP. What is the Rule of Three protecting you against?

**D4. (3)** Which GoF patterns are redundant in Python? Name at least four and what replaces each.

**D5. (3)** Adapter vs Facade vs Proxy — same structure, three intents. State each.

**D6. (2)** What is a distributed monolith? Name its three tells.

---

## Section E — Architecture Practice (15 pts)

**E1. (4)** Why do quality attributes drive architecture more than features? Name five, with the design choice each drives. Why p99 rather than average?

**E2. (4)** What are the sections of an ADR (architecture decision record)? Which two are most valuable and why? Why are ADRs immutable?

**E3. (3)** What is a fitness function? Give three concrete examples. Why does documented-but-unenforced architecture decay?

**E4. (2)** State the reversibility heuristic. Give one one-way-door and one two-way-door decision.

**E5. (2)** Fowler's technical debt quadrant — name all four. How do you actually get refactoring prioritised?

---

## Section F — Applied (bonus, 15 pts)

Not part of the 100 points. Write its score separately.

**F1. (5)** Sketch the bounded contexts for a POS payments company (POS = point of sale: it offers card terminals to shops and processes the payments). For each: is it core, supporting, or generic? What does "transaction" mean inside it? Which relationships need an ACL?

**F2. (5)** You inherit a 200k-line Django monolith. The business wants to extract payments into its own service. Walk through your approach — how you'd find the boundary, how you'd migrate without a big-bang cutover, and what you'd do about the shared database.

**F3. (5)** A colleague argues that hexagonal architecture is over-engineering and you should just use Django models with fat model methods. **Steelman their position properly** (give the strongest version of their argument, one they would agree with), then give your response, then name the question that would decide it.

---

## Scoring

| Range | Verdict |
|---|---|
| 90–100 | Architecture is now a strength you can lead with. |
| 85–89 | On target. Re-drill the specific misses. |
| 70–84 | Redo the days you missed. **Your CV claims this — familiar isn't enough.** |
| < 70 | Redo Week 5. Consider whether the CV claims should be softened if you can't defend them. |

**Hard rules:**

- Any miss on **B3 (aggregates)** or **C2 (ports/adapters)** — redo that day entirely. Those are the two definitional questions.
- **A4 must include your own ACL example.** An abstract answer scores half marks; the Headcount365 middleware story is what makes it real.
- **Section F is graded on reasoning, not on a right answer.** If your F3 steelman is weak, you don't understand the trade-off well enough to defend your own position.

---

## Delivery check — score yourself honestly

| | ✅ / ❌ |
|---|---|
| Did I volunteer the *cost* of every architecture I advocated? | |
| Did I name the assumption that would change my mind? | |
| Did I connect at least three answers to my own systems, unprompted? | |
| Did I distinguish what I've done from what I've read? | |
| Did I avoid reciting definitions where a trade-off was wanted? | |

**Answers:** `exams/EXAM_week5_ANSWERS.md` has a model answer, the points and the usual mistakes for every question. Open it only after you have finished. The questions also match the `Self-check` section of each day's file in `week5_architecture/`.
