# U7 · Security & System Design — Practice

> Security answers are only convincing when you've seen the attack work. In this unit you attack **your own local services** — SQL injection, broken object-level authorization, forged tokens, replayed webhooks — count what got through, then fix and re-run the same attack script to zero. The system design half closes the loop the other way: estimate first, then build a thin slice and measure whether the estimate held.

> ⚠️ Everything here runs against code you wrote, on localhost. Never point these scripts at systems you don't own.

| | |
|---|---|
| **Chapters** | `week7_security_design/01_owasp_web_security.md` … `06_staff_engineer.md` |
| **Exam** | `exams/EXAM_week7.md` |
| **Practice day** | P7.1 Attack and secure the merchant API, P7.2 Design doc + one measured assumption |
| **Feeds pypay** | API keys and tenant isolation, webhook signing, rate limits, the design-doc habit |
| **Setup** | Your U1/U5 service, Redis (`--profile cache`), `pyjwt`, `argon2-cffi` or `bcrypt` |

---

## Drills

### D7.1 — SQL injection against your own endpoint
- **After:** `week7_security_design/01_owasp_web_security.md`
- **Time:** 40 min · **Type:** failure-first · **Tools:** `curl`, `hammer.py`
- **Question:** Why exactly are parameterized queries safe and f-strings not?
- **Predict:** whether `?merchant=1' OR '1'='1` returns other merchants' payments, and whether a `UNION SELECT` can read another table.

**Do**

1. `GET /payments?merchant=…` built with an f-string. Exploit it: tautology, `UNION SELECT` of a `secrets` table you create, a `pg_sleep(2)` time-based probe.
2. Rewrite with bound parameters (`%s` / `:name`); rerun every payload.
3. Find the one place parameters don't help (`ORDER BY {column}`) and solve it with an allow-list.

**Record:** rows leaked per payload before and after; the ORDER BY fix.

**Say it:** "With bound parameters the value travels separately from the SQL text, so it can never become syntax. Identifiers can't be parameters, so for sort columns I use an allow-list."

### D7.2 — BOLA: enumerate other tenants' payments
- **After:** `week7_security_design/01_owasp_web_security.md`
- **Time:** 40 min · **Type:** failure-first · **Tools:** `hammer.py`
- **Question:** What's the most common API vulnerability, and how do you test for it systematically?
- **Predict:** how many of 1 000 payment ids merchant A can read with its own valid key.

**Do**

1. `GET /payments/{id}` checks authentication but loads by id only.
2. `python harness/hammer.py 'http://127.0.0.1:8000/payments/{rand:1000}' -H 'Authorization: Bearer KEY_A' -n 1000 -c 10` → count 200s on payments that belong to B.
3. Fix by scoping every query by tenant (`WHERE id = :id AND merchant_id = :me`) and returning 404, not 403. Rerun.

**Record:** leaked records before/after.

**Say it:** "Broken object-level authorization is #1 on the OWASP API list because authentication isn't authorization. I scope queries by tenant in the repository, so forgetting the check is impossible, and I have a test that tries every endpoint with another tenant's ids."

### D7.3 — Six forged tokens
- **After:** `week7_security_design/02_authn_authz.md`
- **Time:** 45 min · **Type:** failure-first · **Tools:** `pyjwt`
- **Question:** Which JWT mistakes let forged tokens in?
- **Predict:** how many of six forged tokens your first verifier accepts.

**Do**

1. Verifier v1: `jwt.decode(token, options={"verify_signature": False})` then checks `sub`.
2. Forge: expired token, wrong audience, `alg: none`, HS256 signed with a guessed secret ("secret"), token from another issuer, a valid token with an extra `"role": "admin"` claim you added without re-signing.
3. v2: `jwt.decode(token, key, algorithms=["RS256"], audience=…, issuer=…, leeway=…)`; rerun all six.

**Record:** accepted tokens per version.

**Say it:** "Verify the signature with an explicit algorithm list, then exp, aud and iss — v1 accepted N of 6 forgeries. And a JWT can't be revoked before it expires, so I keep them short-lived."

### D7.4 — Replay a signed webhook
- **After:** `week7_security_design/03_secrets_crypto_cloud.md`
- **Time:** 40 min · **Type:** failure-first · **Tools:** `flaky_server.py` (`/received`), `hmac`
- **Question:** If the webhook is HMAC-signed, can an attacker still abuse it?
- **Predict:** whether a captured, validly signed request is accepted again 10 minutes later.

**Do**

1. Sender: `X-Signature: hex(hmac_sha256(secret, body))`. Receiver verifies with `hmac.compare_digest`.
2. Capture one request from `curl localhost:8099/received?n=1` and resend it — accepted?
3. Sign `f"{timestamp}.{body}"`, send `X-Timestamp`, reject if older than 5 minutes, keep seen ids for that window. Replay again.

**Record:** replay accepted before/after.

**Say it:** "A signature proves who sent it, not when. Signing a timestamp with the body and rejecting old or already-seen messages stops replays — the same scheme Stripe-style webhooks use."

### D7.5 — Choose a password-hash cost with a stopwatch
- **After:** `week7_security_design/03_secrets_crypto_cloud.md`
- **Time:** 30 min · **Type:** measurement · **Tools:** `argon2-cffi` or `bcrypt`, `hashlib`
- **Question:** Why not SHA-256 for passwords, and how do you pick the cost?
- **Predict:** hashes per second for SHA-256 vs bcrypt cost 12 vs Argon2id defaults on your laptop.

**Do:** time 1 000 SHA-256 hashes, then 20 bcrypt/Argon2 hashes at a few cost settings; pick the setting that takes ~250 ms; compute logins/second per core it allows.

**Record:** hashes/s for each; your chosen parameters.

**Say it:** "Fast hashes are the problem: millions per second means millions of guesses per second. A slow, memory-hard hash like Argon2id at ~250 ms makes offline cracking expensive; the cost is CPU on login, which I rate-limit anyway."

### D7.6 — Estimate, then measure
- **After:** `week7_security_design/04_system_design_method.md`
- **Time:** 40 min · **Type:** calibration · **Tools:** `hammer.py`, your P1.1 service
- **Question:** How good are your back-of-envelope numbers?
- **Predict:** requests/second per core for your P1.1 transfer endpoint (atomic variant), and the bottleneck.

**Do:** write the estimate with the arithmetic (DB round trips × latency, Python per-request overhead). Then `hammer.py … --rps` sweep (100, 300, 1 000) and watch CPU (`top`) and Postgres (`pg_stat_activity`).

**Record:** estimate vs measured; the actual bottleneck.

**Say it:** "I estimated N rps from two round trips of ~1 ms and ~2 ms of Python per request; I measured M, limited by … I use estimates to choose the design and measurements to size it."

---

## Practice day

### P7.1 — Attack, then secure, the merchant API
- **Type:** failure-first · **Time:** 150 min · **Tools:** your attack script, `hammer.py`, Redis
- **Question:** "How would you secure a public payments API?"
- **Hypothesis to write first:** findings your attack script reports against the current API.

**Build the attack first.** `attack.py` runs, against `http://127.0.0.1:8000`: BOLA over every `/{resource}/{id}` route with another tenant's key; the SQL payloads from D7.1 on every query parameter; the six forged tokens on every route; 1 000 requests/second from one key (does anything limit it?); webhook replay. It prints a findings table.

**Break it.** Run `attack.py` against your current service. Save the table.

**Decisions you make live**

1. API keys: format (prefix + random), stored hashed, scoped (read/write), rotatable — vs OAuth2 client credentials for merchants.
2. Tenant isolation: repository-level scoping, Postgres row-level security, or both?
3. Rate limiting: per key, token bucket in Redis (atomic Lua or `INCR` + expiry?), what the client sees (429 + `Retry-After`).
4. Fail-open or fail-closed when Redis is down (`chaos.py toxic add redis timeout timeout=0`) — for a payments API?
5. Threat model: write STRIDE for the "create payment" flow — one row per letter.

**Fix and re-measure.** Run the same `attack.py` until the findings table is empty; measure the latency overhead of auth + rate limiting with `hammer.py`.

**Done when**

- [ ] Findings before/after (target: 0 after)
- [ ] p50/p99 overhead of the security layers
- [ ] The Redis-down decision with its consequence measured
- [ ] `evidence.py check` passes

**Feeds the lab:** pypay authentication, tenant scoping, webhook signing.

### P7.2 — A design doc with one assumption proven
- **Type:** build + calibration · **Time:** 150 min · **Tools:** the 40-minute method in `04_system_design_method.md`, `hammer.py`, `explain_diff.py`
- **Question:** "Design merchant payment-status notifications for 2 000 merchants and 5 000 payments per second at peak."
- **Hypothesis to write first:** the one assumption most likely to be wrong in your design, and the number that would break it.

**Write.** A 2-page design doc following §1 of `week7_security_design/04_system_design_method.md`, with the numbers card from §2: requirements, estimates (events/s, storage/day, connections), API, data model, delivery (outbox → queue → dispatcher with per-merchant bulkheads), failure modes, alternatives rejected.

**Prove one assumption.** Build the thinnest slice that tests it — e.g. "a Postgres outbox with 4 relays using SKIP LOCKED can move 5 000 events/s", or "one dispatcher process holds 2 000 merchant connections". Measure with the harness.

**Decisions you make live**

1. Which assumption to test (the riskiest one, not the easiest).
2. What you change in the doc when the number disagrees.

**Done when**

- [ ] Doc written; estimate vs measured for the tested assumption
- [ ] The doc updated with what the measurement changed
- [ ] `evidence.py check` passes

**Feeds the lab:** pypay's `docs/ARCHITECTURE.md` gains a "validated assumptions" section.

---

## Exam gate

- [ ] D7.2 and D7.3 done
- [ ] P7.1 passes `evidence.py check`; P7.2 at least drafted
- [ ] Then: `exams/EXAM_week7.md`
