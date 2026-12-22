# Protocols and Tooling Exam

**Two parts. Part 1 after T-Week 1, Part 2 after T-Week 2.**
**90 minutes each. No notes. Answer out loud first, then write.**
**100 points per part.** Target ≥ 80 in each. Score the two parts separately; the bonus Section I is outside both.

---

# PART 1 — Protocols

## Section A — Transport (20 pts)

**A1. (4)** What does TCP guarantee, and what does it explicitly *not* guarantee? Why does that second half matter for a payment system?

**A2. (3)** Why is message framing your problem in TCP but not in UDP or WebSockets?

**A3. (5)** What is TIME_WAIT, why does it exist (two reasons), and what is the *correct* fix when a service runs out of local ports because of it? Why is kernel tuning the wrong instinct?

**A4. (3)** You see thousands of sockets in `CLOSE_WAIT`. What does that tell you specifically, and where do you look?

**A5. (5)** Flow control vs congestion control — what does each protect, and how does each learn? Why does BBR outperform CUBIC on mobile links?

---

## Section B — HTTP and TLS (25 pts)

**B1. (4)** Safe vs idempotent. Which methods are which? Why isn't PATCH idempotent?

**B2. (4)** `Cache-Control: no-cache` vs `no-store`. Why is confusing them a security problem, not just a performance one?

**B3. (3)** What does `Vary` do? What specifically can go wrong when a CDN caches a personalised response without `Vary: Authorization`, and which header is the better protection?

**B4. (4)** How do ETags give you optimistic concurrency on a write? Which status code reports the conflict, and what database concept is this equivalent to?

**B5. (5)** Explain head-of-line blocking at **three** layers, and how HTTP/3 resolves it.

**B6. (5)** Explain forward secrecy and the attack it prevents. What did TLS 1.3 remove to guarantee it?

---

## Section C — WebSockets and MQTT (35 pts) ⚠️

**C1. (4)** How does a WebSocket connection start? What status code? What is `Sec-WebSocket-Accept` for — and what is it *not* for?

**C2. (3)** Why must client→server frames be masked? What attack does it prevent?

**C3. (5)** WebSocket vs SSE (Server-Sent Events) vs long polling. Give three reasons SSE is often the better choice, and what it gives you for free.

**C4. (6)** A chat over WebSockets: two app instances, two users on different instances, one message. Describe the problem and the solution. Then name four operational concerns beyond message delivery, each with its answer.

**C5. (6)** ⚠️ Describe MQTT QoS 0, 1, and 2 — the packet flow for each. Then: **why is QoS 2 usually the wrong choice, and what do you use instead?**

**C6. (3)** A publisher uses QoS 2; a subscriber subscribed at QoS 0. What's the effective delivery guarantee, and why?

**C7. (5)** ⚠️ Explain retained messages and Last Will and Testament. **Give a concrete example using a POS terminal that loses power mid-transaction.** Why combine LWT with retain? What determines detection latency?

**C8. (3)** Clean vs persistent session — what is specifically lost with clean? What problem does MQTT 5's session expiry solve?

---

## Section D — RPC (20 pts)

**D1. (4)** What is RPC's central tension? Name three Fallacies of Distributed Computing.

**D2. (5)** Why are protobuf **field numbers** the contract? What can you change freely, what can you never change, and what is `reserved` for?

**D3. (3)** Why is an unset `int32` indistinguishable from `0` in proto3? How do you fix it?

**D4. (4)** Name the four gRPC call types with a use case each. Why can't browsers speak gRPC natively?

**D5. (4)** What is deadline propagation and why is it better than per-hop HTTP timeouts? Does `DEADLINE_EXCEEDED` mean the server didn't act — and what follows?

---

# PART 2 — Tooling

## Section E — Frameworks (20 pts)

**E1. (5)** Explain MVC. What is the fat-controller anti-pattern, and what is it equivalent to in DDD terms? In hexagonal terms, what *is* a controller?

**E2. (3)** Map MVC's three parts onto Django's names. Why does Django's naming differ?

**E3. (6)** `select_related` vs `prefetch_related` — the rule and the *reason*. How do you catch N+1 in development and prevent regression in CI?

**E4. (3)** What does Django's `F()` prevent, for example in `update(stock=F("stock") - 1)`? What database concept is that?

**E5. (3)** ⚠️ What does FastAPI do differently with `def` vs `async def` handlers? What's the symptom of blocking the event loop, and why doesn't it appear in tests?

---

## Section F — Architecture and scale (30 pts)

**F1. (6)** Name the **three** options for system decomposition, not two. What defines the middle one, and why is it a good default?

**F2. (4)** Why is a wrong service boundary more expensive than a wrong module boundary? State Conway's Law and its implication.

**F3. (4)** What is a distributed monolith? Name its three tells.

**F4. (5)** Give the steps of a Strangler Fig extraction (moving one part of a monolith into its own service) in order. Which step dominates the effort, and why do you do it while the code is still in-process?

**F5. (5)** Cache failures: stampede vs penetration vs avalanche — mechanism and fix for each.

**F6. (3)** Offset vs cursor pagination — give two reasons offset is worse.

**F7. (3)** How can autoscaling the application tier cause a database outage? What is therefore a precondition, not an optimisation?

---

## Section G — Observability (25 pts)

**G1. (4)** Monitoring vs observability. Why does the distinction matter specifically in distributed systems?

**G2. (5)** Why must metrics be low-cardinality? What happens if they aren't, and where does high-cardinality data belong instead?

**G3. (3)** Why can't you average p99 across instances to get a fleet p99?

**G4. (3)** Head vs tail sampling of traces. Why is tail-based better?

**G5. (6)** ⚠️ Define SLI, SLO, SLA, and error budget. At 99.9% over 30 days, how much downtime is budgeted? **What organisational argument does an error budget resolve, and how?** Why is 100% the wrong target?

**G6. (4)** Why alert on symptoms rather than causes? What is burn-rate alerting, and why is alert fatigue an outage risk?

---

## Section H — Git and CI/CD (25 pts)

**H1. (5)** Name Git's four object types. Does Git store diffs or snapshots — and what three behaviours follow from the answer?

**H2. (3)** What *is* a branch, physically? Why does rebase change commit hashes, and what rule follows?

**H3. (4)** What is `reflog`, what can it recover, and what can it not? What does `git bisect run` do, and how many runs for a 1000-commit range?

**H4. (5)** What is OIDC federation in GitHub Actions, and what problem does it eliminate? Why does it matter more than any other pipeline hardening?

**H5. (4)** Why is `pull_request_target` dangerous? Why pin actions to a SHA? Why never use self-hosted runners on a public repo?

**H6. (4)** You committed a secret to a public repo. What is the **first** step, and why is rewriting history insufficient?

---

## Section I — AI in the backend (Bonus, 10 pts)

*From `tooling/14_ai_in_the_backend_role.md`. Bonus points don't count toward the 80 % target — but I1 is asked in nearly every 2026 interview loop, so answer it out loud as well.*

**I1. (3)** "How do you use AI coding tools?" Give the structure of a strong answer — where you use them, where you don't trust them, how you verify, which data never goes into a prompt — and one piece of evidence about AI productivity with its main caveat.

**I2. (4)** Your service classifies payment-dispute messages with a hosted LLM. Name at least five things you build around the call. Why is retrying the call itself safe, and when does acting on its output stop being safe?

**I3. (3)** What is *indirect* prompt injection? Give a payments example and the design that makes it harmless. Which risk moved up to LLM03 in the OWASP LLM Top 10 2026, and why does that matter for your example?

---

## Scoring

| Range | Verdict |
|---|---|
| 90–100 | These are strengths you can lead with. |
| 80–89 | On target. Re-drill specific misses. |
| 65–79 | Redo the days you missed. |
| < 65 | Redo the week. |

**Hard rules:**

- **Section C must score ≥ 28/35.** MQTT is a protocol you operate in production on a payment system. A weak answer there is worse than not mentioning IoT Core at all — it invites a follow-up you can't survive.
- **C5 and C7 must be ✅ fluent, not merely correct.** Those two are the ones that convert Cloud 1/4 into a real answer.
- **G5 (error budgets)** is the strongest seniority signal in Part 2. If it isn't fluent, redo Day 11.

**Answers:** `exams/EXAM_tooling_ANSWERS.md` has a model answer, the points and the usual mistakes for every question. Open it only after you have finished a part. The questions also match the `Self-check` section of each day's file.
