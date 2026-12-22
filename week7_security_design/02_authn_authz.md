# Day 44 — Authentication & Authorization: Sessions, JWT, OAuth2, RBAC

> **"How does login work?" is the most underestimated interview question.** Everyone has implemented it; few can explain it end-to-end. And the JWT-vs-session decision is a perfect senior trade-off question — there is no universally right answer, only context.

---

## 1. First, the vocabulary that must never blur

- **Authentication (authn):** who are you? (login)
- **Authorization (authz):** what may you do? (permissions)
- **401 Unauthorized = authn failed** (misnamed header and all); **403 Forbidden = authz failed** — you're known, and still not allowed. Getting these two right instantly is table stakes; explaining that 404 is sometimes returned instead of 403 *to avoid confirming a resource exists* is the senior garnish.

---

## 2. Password storage — the layered answer

Plaintext → encrypted (wrong: keys leak, DBAs can read) → fast hash (SHA-256 — wrong: GPUs brute-force billions/sec) → **slow, salted, adaptive hash: argon2id (preferred), bcrypt, scrypt.**

- **Salt** (unique per user, stored beside the hash): kills rainbow tables and makes identical passwords hash differently.
- **Work factor:** tunable slowness — the whole point; raise it as hardware improves. Argon2 adds memory-hardness (GPU resistance).
- **Pepper** (optional): server-side secret added before hashing, stored *outside* the DB (KMS) — a DB dump alone becomes uncrackable.
- Python: `argon2-cffi` or `passlib`; Django does this for you (PBKDF2 default) — *knowing your framework already does it* is part of the answer.
- Round out with: rate limiting + lockout/backoff, MFA, breach-list checks (HIBP), and constant-time comparison for any token equality.

---

## 3. Sessions vs JWT — the trade-off table you must own

**Server-side sessions:** login → random session ID (from `secrets`) → stored server-side (Redis/DB) → cookie `HttpOnly; Secure; SameSite=Lax`. The browser's automatic cookie handling does the transport.

**JWT:** login → server *signs* `header.payload.signature` → client sends `Authorization: Bearer …`. The server verifies the signature and trusts the claims — **no lookup, no shared session store.**

| Axis | Session | JWT |
|---|---|---|
| revocation | instant — delete server record | **hard — valid until `exp`**; needs a blocklist (which reintroduces the lookup you were avoiding) |
| horizontal scale | needs shared store (Redis) — a solved problem | stateless; any node verifies |
| cross-service | awkward across domains/services | shines: gateway issues, services verify locally |
| CSRF exposure | yes (cookie) → SameSite + tokens | header-based: largely immune (but XSS-stolen tokens instead — storage matters) |
| payload | opaque ID | claims visible (**base64 ≠ encryption** — never put secrets in a JWT) |
| clock/expiry | server decides | needs `exp`, refresh-token rotation |

**The verdict sentence (rehearse):** "Monolith or single web app: sessions — revocation and simplicity win, and Redis-backed sessions scale fine. Microservices behind a gateway, or service-to-service: JWTs — local verification without a shared store is the point. In practice: short-lived access JWT (5–15 min) + refresh token that *is* server-side revocable — you get scale and a revocation story; logout/compromise takes effect within minutes, and truly instant kill needs a small denylist checked at the gateway only."

**JWT implementation traps (each one is a real CVE class):** `alg: none` acceptance; HS256/RS256 confusion (verifying an RSA token with the *public key as HMAC secret*); no `exp`/`aud`/`iss` validation; tokens in `localStorage` (XSS-readable — prefer `HttpOnly` cookie or memory) ; secrets in the payload. Library answer: `PyJWT` with explicit `algorithms=["RS256"]` — **never let the token choose its own algorithm.**

```python
import jwt   # PyJWT

claims = jwt.decode(
    token,
    key=public_key,                    # the issuer's public key (from its JWKS endpoint), never a shared guessable secret
    algorithms=["RS256"],              # an allow-list: rejects "none" and HS256-with-the-public-key confusion
    audience="payments-api",           # aud: this token was issued FOR this service, not another one
    issuer="https://login.example.ch", # iss: by the identity provider you trust
    leeway=30,                         # seconds of clock skew tolerated on exp/nbf
    options={"require": ["exp", "iat", "aud", "iss", "sub"]},
)
```

Each argument closes one forgery class: without `audience`, a token issued for the reporting service is accepted by the payments API; without `require`, a token with no `exp` never expires. (`jwt.decode(token, options={"verify_signature": False})` reads claims *without* verifying anything — fine for debugging, a vulnerability anywhere else. Drill D7.3 tries six forged tokens against both versions.)

---

## 4. OAuth2 & OpenID Connect — the 90-second story

**OAuth2 is delegated *authorization*:** "let app X act on my data at service Y without giving X my password." **OIDC is the authn layer on top** ("Sign in with Google" — adds a signed `id_token` about *who you are*).

**Authorization Code + PKCE flow (the one to narrate):**

1. App redirects to the provider with `client_id`, `redirect_uri`, `scope`, `state` (CSRF protection), and a PKCE `code_challenge` (hash of a one-time secret).
2. User authenticates *at the provider* — credentials never touch the app.
3. Provider redirects back with a short-lived **authorization code**.
4. App's backend exchanges code + `code_verifier` (+ client secret if confidential) for **access token** (and refresh token).
5. App calls the API with the access token; scopes bound what it can do.

**Why the code dance instead of returning a token directly?** The redirect travels through the browser (URL, history, referrer logs — leaky); the code is useless without the verifier/secret, which only the app backend holds, exchanged on a direct TLS backchannel. That question — "why not just hand back the token?" — is *the* OAuth interview question; PKCE extends the guarantee to mobile/SPA clients that can't keep a static secret. (Deprecated Implicit flow = the historical wrong answer; know its name.)

Roles vocabulary, so you sound fluent: resource owner (user), client (app), authorization server (Google), resource server (API). Client credentials flow = no user, service-to-service. Refresh rotation + reuse detection = stolen-refresh-token defense.

---

## 5. Authorization models — RBAC and friends

- **RBAC:** user → roles → permissions. The default; coarse, auditable, easy to reason about. Django's groups/permissions are RBAC.
- **ABAC:** policy over attributes (owner, department, time, amount) — "users may void transactions **under $100** in **their own store**". Finer, harder to audit; policy engines (OPA/Cedar) live here.
- **ReBAC:** permissions from relationships (Google-Docs-style "shared with"; Zanzibar-descended systems) — name-drop tier.
- **The implementation rule that survives all models: enforce server-side, per object, deny by default.** The most common real-world authz bug isn't a model choice — it's the endpoint that checks *login* but not *ownership* (IDOR, OWASP A01: literally #1). Filter querysets by tenant/owner at the data layer so forgetting a check fails closed, not open.
- Multi-tenancy phrasing for your CV work: "at Headcount365, every query was tenant-scoped at the ORM layer — authz enforced in one place rather than per-endpoint discipline."

---

## 6. API-to-API & cloud identity (bridges to Day 45)

Machine identities: API keys (simplest; rotate, scope, hash at rest) → mTLS (both sides prove identity; service meshes) → OAuth2 client credentials → **cloud-native: IAM roles** — no static keys at all; the platform injects short-lived credentials (EC2 instance profile, Lambda execution role, **GitHub Actions OIDC → AWS role** from `tooling/12`). The through-line to say: **the industry direction is killing long-lived static secrets in favor of short-lived, automatically-rotated, identity-bound credentials.** That single sentence connects Day 43's secrets hygiene, today, and tomorrow's IAM.

---

## 7. Self-check

1. 401 vs 403 — precise meanings; why might an API return 404 instead of 403?
2. Why bcrypt/argon2 over SHA-256? Define salt, work factor, pepper — what does each defeat?
3. Sessions vs JWT: give the revocation argument, the scale argument, and your hybrid verdict.
4. Name four JWT implementation traps and the PyJWT setting that closes the algorithm ones.
5. Why is `localStorage` the wrong place for tokens? What's better and what's the residual risk?
6. Narrate Authorization Code + PKCE. Why not return the token in the redirect? What does `state` prevent? What does PKCE add?
7. OAuth2 vs OIDC in one sentence each. Which problem does each solve?
8. RBAC vs ABAC vs ReBAC — one example each; which would you pick for a B2B SaaS and why?
9. What is IDOR, why is it OWASP #1, and what design makes it fail *closed*?
10. Describe the static-secret → short-lived-credential industry arc with three concrete instances.

**Q: "Design the auth for our new microservices platform."**
→ "Users authenticate at a central identity provider — OIDC, so I don't build login myself; Cognito, Auth0, or Keycloak. The gateway exchanges that for a short-lived RS256 access JWT carrying user ID, tenant, and roles; every service verifies locally with the provider's public keys — no shared session store, which is the reason to use JWTs here. Refresh tokens are server-side and rotated with reuse detection, so revocation propagates within the access token's 10-minute lifetime; a small gateway denylist covers the instant-kill case. Service-to-service is IAM-role or mTLS based — no static secrets. Authorization is RBAC enforced in each service, deny by default, with data-layer tenant scoping so a missing check fails closed. And audit logs on every authz denial, because that stream is your intrusion detector."
