# Week 7 Checkpoint Exam — Security, System Design & Staff Readiness

**Time: 2 hours for Sections A, B, C and E, plus the 35-minute design in Section D. No notes.**
**Total: 100 points.** Target ≥ 80; Section D is pass/fail on structure, not on the specific design.

---

## Section A — Web Security (25 pts)

**A1. (5 pts)** Sweep the OWASP Top 10 (2025 edition) from memory — name + one concrete example each, 60 seconds. *(Score 0.25 per category named and 0.25 per example: 10 × 0.5 = 5. The 2021 list is accepted if you also say what changed.)*

**A2. (5 pts)** Why does SQL parameterization stop injection where escaping might not? Where does injection reappear in an ORM codebase, and why can't identifiers be parameterized?

**A3. (5 pts)** XSS vs CSRF: whose trust is exploited, the matching defense for each, what `SameSite` changes, and why header-token APIs are largely CSRF-immune.

**A4. (5 pts)** Your service, running on a cloud machine, sends requests to webhook URLs that customers typed in. Name the attack, the cloud-specific target, and four mitigations.

**A5. (5 pts)** Python security checklist: name five dangerous constructs and the safe replacement for each (`pickle`, `random` for tokens, `==` on secrets, `shell=True`, `assert` — or others).

---

## Section B — AuthN / AuthZ (25 pts)

**B1. (4 pts)** The HTTP status codes 401 vs 403. Password storage: why argon2/bcrypt over SHA-256; define salt, work factor, pepper.

**B2. (6 pts)** Sessions vs JWT: the revocation argument, the scaling argument, where each wins, and the short-lived-access + revocable-refresh hybrid. Name three JWT implementation traps.

**B3. (6 pts)** Narrate the OAuth2 Authorization Code flow with PKCE end-to-end. Why not return the token directly in the redirect? What do `state` and PKCE each prevent? OAuth2 vs OIDC in one sentence each.

**B4. (5 pts)** RBAC vs ABAC vs ReBAC with one example each. What is IDOR, and what design makes object access fail closed?

**B5. (4 pts)** The static-secret → short-lived-credential arc: give three concrete instances across app, cloud, and CI.

---

## Section C — Design Method & Estimation (20 pts)

**C1. (5 pts)** The six phases of a design interview with minute budgets. Name three anti-patterns that fail candidates. (Any budget that adds up to 35–40 minutes is accepted.)

**C2. (5 pts)** Estimate: 50M requests/day → average and peak requests per second (RPS). A constant 2,000 writes/s of 500 bytes → storage per year, raw and with 3 copies. The latency ladder: RAM / SSD / same-DC / cross-region, and the two design-driving ratios.

**C3. (5 pts)** Message queue (SQS, RabbitMQ) vs log (Kafka, Kinesis): three differences, one canonical use each. Exactly-once: what's impossible, what's achievable, the mechanism.

**C4. (5 pts)** Answer "X dies — then what?" for: cache cluster, DB primary, one region. Then describe the read-your-own-writes problem (a user reads from a replica) and its fix.

---

## Section D — Live design (15 pts, pass/fail on structure)

**D1. (15 pts)** *35 minutes, out loud, on paper:* **Design a notification service** (email/SMS/push; user preferences; per-channel rate limits; 50M notifications/day; providers fail sometimes).
Pass requires all six: requirements asked → estimation done → API+data sketched → end-to-end narration → two deep dives with trade-offs → failure story + observability signals. *(This drill was deliberately not in Day 47 — it must be cold.)* Record yourself, so that you can check the six elements afterwards. Each is worth 2.5 points, but the section is passed only with all six.

---

## Section E — Staff signals (15 pts)

**E1. (5 pts)** The six senior→staff dimensions. Name them with one contrast each. Then apply the staff transform (class of problem → artifact you left → behavior change of others → measured outcome) to one of your own stories, 90 seconds.

**E2. (5 pts)** "Tell me about a technical decision others disagreed with" — deliver yours. *(Grade: steelmanned the other side? decided by evidence, not seniority? outcome + dissenter's view included?)*

**E3. (5 pts)** The five influence-without-authority tools, from cheap to expensive, and the executive-communication rule with a one-sentence example.

---

## Scoring

| Range | Verdict |
|---|---|
| 90–100 | Security + design are now differentiators, not gaps. |
| 80–89 | On target. Re-drill misses; re-run one Day 47 drill variant. |
| 65–79 | Redo the weakest day; repeat Section D with a different prompt in 3 days. |
| < 65 | Redo Week 7. |

**Hard rules:**

- **A1 must be fluent** — the OWASP sweep is the highest-frequency security question in existence.
- **D1 grades structure, not cleverness.** A mediocre design in perfect structure passes; a brilliant design with no requirements phase fails — that's how real loops grade it too.
- **E2 must be a real story with a real number.** If you don't have one yet, that's tonight's work, not exam feedback.

**Answers: `EXAM_week7_ANSWERS.md`.** Open the file only after you have finished all sections. It has a model answer and a point-by-point marking guide for each question.
