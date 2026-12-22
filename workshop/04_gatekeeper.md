# Workshop Project 4 — gatekeeper: Auth Service + API Gateway, Then Attacked

> **Mission:** build the authentication/authorization system Week 7 taught, hand-rolling the parts everyone imports (the OAuth2 code+PKCE dance, JWT verification, a token bucket) so you understand them, then **audit and attack your own service** against the OWASP checklist. **Portfolio pitch:** most engineers *use* auth; few can implement OIDC and then write "I found these vulnerabilities in my own build and here's how I fixed them." That second half is what makes it senior evidence rather than a tutorial follow-along.

**Stack:** FastAPI, psycopg/SQLModel, argon2-cffi, PyJWT (used *and* a hand-rolled verifier for learning), Redis, httpx, pytest. **Repo name:** `gatekeeper`. **Effort:** 2 weeks.

> ⚠️ **Safety framing (put this in the README):** this is a *defensive* learning project. You attack *your own* service running locally to understand and fix weaknesses. Never point these techniques at systems you don't own.

---

## Architecture

```
gatekeeper/
├── auth/         # users (argon2id), sessions, login/logout
├── tokens/       # JWT issue/verify, JWKS endpoint, refresh rotation
├── oidc/         # authorization-code + PKCE client (Google/GitHub)
├── authz/        # RBAC, tenant scoping, dependency-injected guards
├── gateway/      # reverse proxy: verify + rate-limit + forward
├── ratelimit/    # Redis token bucket (Lua), 429 + headers
└── security/     # the self-audit suite (attacks your own endpoints)
```

## Milestones

**M1 — Passwords & sessions (Day 43).** argon2id with tuned params (document the work factor and *why*); login, server-side sessions in Redis with `HttpOnly; Secure; SameSite=Lax` cookies; lockout + backoff on failed attempts. Test: timing-safe verification (measure that a wrong password and a wrong *user* take indistinguishable time — `hmac.compare_digest` in the flesh).

**M2 — JWTs, properly (Day 44).** Issue RS256 access tokens; publish a **JWKS** endpoint; verify with explicit `algorithms=["RS256"]`. **Then hand-roll a verifier once** (base64url decode, reconstruct signing input, verify signature, check exp/aud/iss) so the library is never magic again. Refresh tokens: server-side, rotated, with **reuse detection** (a used refresh token being presented again revokes the family — implement and test the stolen-token scenario).

**M3 — OIDC by hand (Day 45).** The full authorization-code + PKCE flow against a real provider (GitHub is easiest): generate `state` and the PKCE `code_verifier`/`code_challenge`, redirect, handle callback, exchange on the backend, validate the `id_token`. **The README diagram + the answer to "why not return the token in the redirect"** written from having felt the front-channel/back-channel split.

**M4 — Authorization (Day 46).** RBAC guards as FastAPI dependencies; multi-tenant data scoping enforced at the query layer. **The IDOR test suite:** for every resource endpoint, a test that user A cannot read user B's object — and the default-deny query pattern that makes a forgotten check fail *closed*. This suite is the proof against OWASP #1.

**M5 — Rate limiting (Day 47).** Redis token bucket via a Lua script (atomic refill+consume — reproduce the `INCR`+`EXPIRE` race first, then fix it with Lua, so the ADR has teeth); `429` + `Retry-After` + `X-RateLimit-*`; a `FAIL_OPEN` flag with the ADR explaining it's a *business* decision.

**M6 — Gateway mode (Day 48).** gatekeeper reverse-proxies taskforge's UI: SSO for your own tools. Now your projects compose — a portfolio that *interconnects* reads as a system, not a pile of demos.

**M7 — Attack yourself (Days 50–51).** Work the OWASP checklist against your running service and write `security/FINDINGS.md`: try `alg:none` and RS/HS confusion on your tokens; attempt IDOR; test the rate limiter's edges; check for user enumeration in login/reset; probe SSRF if you added any URL fetching; run `bandit`/`pip-audit`/`gitleaks`. Fix every finding **and add the test that would have caught it**. **This document is the most senior artifact in the whole portfolio.**

**M8 — Secrets hygiene, all repos (Day 52).** gitleaks in every repo's CI; migrate any env-baked secrets to proper config; write the one-page "secrets policy" ADR. The committed-secret scenario, prevented across your whole profile.

## Concepts exercised

authn vs authz, 401 vs 403 · argon2/salt/work factor/pepper · JWT structure, signing, the trap list, JWKS, refresh rotation + reuse detection · OAuth2/OIDC, code+PKCE, front vs back channel · RBAC + tenant scoping + IDOR/fail-closed · token bucket, atomicity via Lua, the race · timing attacks & constant-time comparison · the OWASP top 10 as *practice* · secrets management · defense in depth.

## Interview stories this buys

"Design auth for our platform" → you've *built* it; talk trade-offs from scars. · "Explain OAuth" → the hand-rolled flow. · "Have you done security work?" → *"I attacked my own auth server; here are the findings and the tests I added."* · "What's IDOR?" → your fail-closed test suite. · "JWT pitfalls?" → the ones you deliberately exploited and closed.

## Stretch

WebAuthn/passkeys · mTLS between gatekeeper and a backend · an OPA/Cedar policy engine for the ABAC step · audit-log stream of every authz denial (feeds an observability story).
