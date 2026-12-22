# Week 7 Exam — Answer Key

---

## Section A (25 pts)

### A1 — OWASP sweep (5 pts)

**Top 10:2025:** A01 Broken Access Control (IDOR/BOLA: `/payments/123` returns anyone's payment; SSRF now lives here — fetching user URLs → cloud metadata) · A02 Security Misconfiguration (`DEBUG=True`, open S3, `CORS: *` with credentials) · A03 Software Supply Chain Failures (unpinned or typosquatted deps, no scanning, CI actions by mutable tag) · A04 Cryptographic Failures (MD5/SHA-256 passwords, secrets in git, `verify=False`) · A05 Injection (f-string SQL, `shell=True`, XSS) · A06 Insecure Design (no rate limit on OTP; reset flow confirms account existence) · A07 Authentication Failures (no lockout, session fixation) · A08 Software or Data Integrity Failures (`pickle.loads`, unsigned webhooks) · A09 Security Logging & Alerting Failures (no audit trail or no alert — or tokens *in* logs) · A10 Mishandling of Exceptional Conditions (failing open: an exception in the auth check returns "allowed"; stack traces to users).

**If answered with the 2021 list** (A02 Cryptographic Failures, A03 Injection, A04 Insecure Design, A05 Misconfiguration, A06 Vulnerable Components, A07 Identification & AuthN Failures, A08 Integrity Failures, A09 Logging & Monitoring Failures, A10 SSRF): full marks only with the changes named — SSRF folded into A01, Misconfiguration up to #2, Supply Chain as #3, Exceptional Conditions new at #10. Full marks = ≤ 60 seconds, no prompting.

### A2 — Parameterization (5 pts)

Parameterized queries send the SQL template and the values **separately** — the value is bound as data by the driver/server and is never parsed as SQL, so no crafted string can change the query's structure; escaping keeps data *inside* the string and bets on the escaper knowing every parser quirk (a bet with a long CVE history). It reappears in ORMs wherever raw SQL escapes the abstraction with interpolation: `.raw()`, `.extra()`, `text(f"...")`. Identifiers (tables/columns/`ORDER BY`) are query *structure*, not values — the wire protocol has no placeholder for them; the fix is an **allowlist** mapping user input → known-safe identifiers.

### A3 — XSS vs CSRF (5 pts)

XSS exploits the **user's trust in the site**: attacker script executes in the victim's page → defense is context-aware output encoding (autoescape; `mark_safe` is where it breaks), CSP, `HttpOnly`. CSRF exploits the **site's trust in the browser**: the victim's browser sends an attacker-composed request carrying the ambient cookie → defense is proving page provenance: CSRF tokens, and `SameSite=Lax/Strict`, which stops the cookie being attached to cross-site requests — defusing most CSRF by default. Header-token APIs are largely immune because *nothing is attached automatically* — the attacker's page can't read or send your `Authorization` header; the residual risk moves to XSS-stolen tokens.

### A4 — SSRF (5 pts)

**SSRF.** Cloud target: the instance metadata service `169.254.169.254` → IAM credentials theft. Mitigations: (1) allowlist destination hosts/schemes; (2) resolve DNS then validate the IP is public (block private/link-local ranges, re-check at connect time against rebinding); (3) egress firewall / dedicated fetcher in an isolated network segment; (4) **IMDSv2** (session-token metadata) + minimal instance role; (also: no redirects-following, response size/time limits, and never returning raw fetch bodies to the user).

### A5 — Python checklist (5 pts, 1 each)

`pickle.loads` on untrusted data → RCE by design; use JSON + pydantic. `random` for tokens → predictable Mersenne Twister; use `secrets`. `token == expected` → timing side-channel; `hmac.compare_digest`. `subprocess(..., shell=True)` with interpolation → command injection; argv list, no shell. `assert` for validation → stripped under `-O`; explicit raises. (Also accepted: `yaml.load` → `safe_load`; fast hash for passwords → argon2; `tarfile.extractall` → `filter="data"`; `eval` → ast.literal_eval/never.)

---

## Section B (25 pts)

### B1 — Basics (4 pts)

401 = authentication missing/failed ("who are you?"); 403 = authenticated but not permitted ("you can't"). SHA-256 is designed to be *fast* — exactly wrong for passwords (GPU brute force); argon2/bcrypt are deliberately slow with a tunable **work factor**, argon2 adds memory-hardness. **Salt:** per-user random value stored with the hash — kills rainbow tables, makes equal passwords differ. **Pepper:** server-side secret (KMS/env, *not* in the DB) mixed in — a DB dump alone becomes uncrackable.

### B2 — Sessions vs JWT (6 pts)

**Revocation:** session = delete the server record, instant; JWT = valid until `exp` — revoking early needs a denylist, reintroducing the lookup JWTs avoided. **Scale:** JWT verifies locally on any node (the microservices win); sessions need a shared store — but Redis-backed sessions are a solved problem, so "JWT for scale" alone is weak reasoning in a monolith. Wins: single web app → sessions; gateway + many services / cross-domain → JWT. **Hybrid:** 5–15 min access JWT + server-side revocable, rotating refresh token — compromise takes effect within minutes; gateway denylist for instant kill. Traps (any three): accepting `alg: none`; RS/HS confusion (public key used as HMAC secret); missing `exp`/`aud`/`iss` checks; tokens in `localStorage`; secrets in the payload (base64 ≠ encryption).

### B3 — OAuth2 + PKCE (6 pts)

Redirect to provider with `client_id`, `redirect_uri`, `scope`, `state`, `code_challenge` → user authenticates *at the provider* → redirect back with a short-lived **code** → backend exchanges code + `code_verifier` (+ secret) over TLS backchannel → access/refresh tokens → API calls with the token.
**Why not the token in the redirect:** the front channel (URLs, history, referrers, logs) leaks; the code alone is useless without the verifier/secret held server-side and exchanged on a direct connection. **`state`** prevents CSRF on the callback (binding response to the initiating session); **PKCE** prevents a stolen *code* being exchanged by anyone who didn't generate the challenge — extending safety to public clients with no static secret. **OAuth2:** delegated *authorization* — acting on a user's resources without their password. **OIDC:** the identity layer on top — a signed `id_token` asserting who the user is (login).

### B4 — Authz models (5 pts)

**RBAC:** user→roles→permissions ("support agents may view tickets") — auditable default. **ABAC:** policies over attributes ("may void transactions < $100 in own store") — fine-grained, harder to audit. **ReBAC:** permissions from relationships ("editors of this doc", Zanzibar-style). **IDOR:** endpoint authenticates but never checks *ownership* of the referenced object — attacker iterates IDs; it's OWASP #1 because it's an *absence*, invisible in diffs. Fail-closed design: enforce at the **data layer** — tenant/owner scoping applied to every query (default queryset filter), so a forgotten per-endpoint check returns empty rather than leaking; deny by default; non-guessable IDs as defense-in-depth only.

### B5 — The arc (4 pts)

App: password → OIDC provider + short-lived signed tokens; API keys → rotating, scoped keys. Cloud: IAM users with access keys → **roles** (instance profile / Lambda execution role) injecting auto-rotated credentials. CI: cloud keys in repo secrets → **GitHub Actions OIDC federation** exchanging a workflow identity token for short-lived role credentials. One principle: kill long-lived static secrets; bind credentials to identity + time.

---

## Section C (20 pts)

### C1 — Method (5 pts)

Requirements 5' (functional trimmed to 3–4 + non-functional numbers) → estimation 3' → API + data model 5' → high-level design 10' (narrate one request end-to-end) → deep dives 12' (2–3 hard parts, interviewer-steered) → wrap 5' (bottlenecks, SPOFs, evolution, monitoring). Anti-patterns (any three): boxes before requirements; product names before problems ("Kafka" — for what?); silent diagramming; designing for 100× stated scale; never committing to a choice; ignoring the interviewer's steering.

### C2 — Estimation (5 pts)

50M/day ÷ ~100k s ≈ **500 RPS avg**; peak ×2–5 ≈ **1,000–2,500 RPS**. Writes: 2,000 × 500 B = 1 MB/s ≈ 86 GB/day ≈ **~31.5 TB/year raw, ~95 TB with 3×**. Ladder: RAM ~100 ns · SSD ~100 μs · same-DC ~0.5 ms · cross-region ~80–150 ms. Ratios: **RAM ≈ 1000× SSD** (why caching works); **same-DC ≈ 150–300× faster than cross-region** (0.5 ms vs 80–150 ms) (why data locality and regional architecture matter).

### C3 — Queue vs log; exactly-once (5 pts)

Queue: message consumed by one worker then gone; no replay; per-message ack/DLQ; competing consumers — task distribution. Log: append-only, ordered per partition, retained and **replayable**; consumers track offsets; many independent groups — event backbone/analytics. Exactly-once *delivery* is impossible (the ack can always be lost — Two Generals); achievable is exactly-once **effect**: at-least-once delivery + **idempotent consumers** — idempotency key stored via unique constraint in the same transaction as the side effect (+ outbox on the producer side for atomic state-change-plus-publish).

### C4 — Failure + RYW (5 pts)

**Cache cluster dies:** requests fall through to the DB — survive it with a stampede guard (single-flight locks, request coalescing), degrade features, autoscale read replicas; cache warming on recovery. **DB primary dies:** managed failover promotes a replica (state the window, ~30–120 s); writes error/queue briefly — idempotent retries make it invisible; async-replication lag = possible small data loss (RPO), say it honestly. **Region dies:** active-passive: DNS/route failover to standby, restore from replicated data, state RTO/RPO; active-active only when the business pays for conflict resolution. **Read-your-own-writes:** author posts, immediately reads a stale replica, sees nothing → route the *author's* reads to the primary briefly (sticky session/read-after-write flag), or session-consistency tokens.

---

## Section D (15 pts)

### D1 — Notification service, model sketch (15 pts)

**Requirements:** send email/SMS/push on events; user channel preferences + quiet hours; per-channel provider rate limits; 50M/day (~500 avg / ~2k peak RPS); delivery is async (seconds OK); no duplicates visible to users; provider outages expected.
**API/data:** `POST /notifications {user_id, template, params, channels?}` → 202 + id; tables: `notification` (id, user, template, status per channel), `preference` (user, channel, opt-ins, quiet hours), `delivery_attempt` (notification, provider, status, ts).
**Design:** producer API validates, resolves preferences, writes notification + **outbox** → queue per channel (SQS) → channel worker pools render templates, call providers through **rate-limiter** (token bucket in Redis, per provider key) → status written back; provider webhooks update final delivery state.
**Deep dives that impress:** (1) idempotency — event ID dedup at ingest *and* provider-side idempotency keys so retries never double-send; (2) provider failover — health-checked primary/secondary per channel with circuit breakers; (3) batching digests / collapsing duplicate notifications; (4) DLQ per channel with alerting — an undeliverable OTP is a support incident.
**Observability:** end-to-end p99 latency per channel, provider error/timeout rate, queue depth + age, DLQ depth, and a business metric (OTP delivery success %).
**Pass/fail:** all six structural elements present. The specific boxes matter less than: asked before designing, estimated, narrated one notification end-to-end, went deep twice with trade-offs, told the failure story unprompted.

---

## Section E (15 pts)

### E1 — Dimensions + transform (5 pts)

Scope (service → problem space) · Time (quarter → 1–2 years) · Influence (mentoring → shifting decisions without authority) · Ambiguity (executes defined → defines from vague) · Trade-offs (technical → technical⇄business) · Failure (fixes bug → fixes the system that produced it). Transform check on the story: named a *class* of problem, produced an *artifact* that outlived the instance (ADR/pattern/tool), *other people* changed behavior, and there's a *number* at the end. All four present = full marks.

### E2 — The disagreement story (5 pts)

Graded on shape, not content: stakes stated → **the other side steelmanned** (their argument sounds genuinely reasonable in your telling) → resolution by evidence (spike, prototype, data, time-boxed trial — not rank or persistence) → outcome with a number → what the dissenter thinks now. Automatic deductions: winning by escalation; a strawman opponent; no outcome; a story where you were simply right and they were simply wrong (that's a senior story at best).

### E3 — Influence + exec rule (5 pts)

In cost order: (1) write it down (one-pagers, ADRs — persuade in your absence); (2) prototype (time-boxed, honestly disposable); (3) data (instrument first, argue second); (4) coalition (pre-socialize with skeptics 1:1, absorb their objections); (5) pick battles / disagree-and-commit visibly. Exec rule: lead with the conclusion, translate to risk/money/time, one recommendation + one alternative — "Ship March on the current architecture, or May with the one that halves the AWS bill and unblocks the EU launch; I recommend May, and the risk of not doing it is X."

---

## Retention rule

Misses become flashcards automatically. For Section D, the *missed structural elements* (not the design details) are the review items — structure is what transfers to every future prompt.
