# Workshop Project 4 — gatekeeper: Auth Service + API Gateway, Then Attacked

> **Mission:** build the authentication/authorization system Week 7 taught, hand-rolling the parts everyone imports (the OAuth2 code+PKCE dance, JWT verification, a token bucket) so you understand them, then **audit and attack your own service** against the OWASP checklist. **Portfolio pitch:** most engineers *use* auth; few can implement OIDC and then write "I found these vulnerabilities in my own build and here's how I fixed them." That second half is what makes it senior evidence rather than a tutorial follow-along.

**Stack:** FastAPI, psycopg/SQLModel, argon2-cffi, PyJWT (used *and* a hand-rolled verifier for learning), Redis, httpx, pytest. **Repo name:** `gatekeeper`. **Effort:** 2 weeks (Days 43–54 and 56 of `workshop/00_WORKSHOP_TRACK.md`). The day numbers on this page are *workshop* days. The theory for M1 to M4 is all in one reading chapter, `week7_security_design/02_authn_authz.md`.

**The smallest version worth showing:** M1, M2, M4 and M7, about one week: login, tokens, tenant isolation, and the findings document. **Write by hand, without generated code:** the JWT verifier, the PKCE flow, the refresh rotation, the Lua script.

> ⚠️ **Safety framing (put this in the README):** this is a *defensive* learning project. You attack *your own* service running locally to understand and fix weaknesses. Never point these techniques at systems you don't own.
>
> Also write there: "For a real product I'd use a maintained identity provider. I built this to understand it."

---

## Architecture

```text
gatekeeper/
├── docker-compose.yml  schema.sql
├── src/gatekeeper/
│   ├── auth/         # users (argon2id), sessions, login/logout
│   ├── tokens/       # JWT issue/verify, JWKS endpoint, refresh rotation
│   ├── oidc/         # authorization-code + PKCE client (Google/GitHub)
│   ├── authz/        # RBAC, tenant scoping, dependency-injected guards
│   ├── gateway/      # reverse proxy: verify + rate-limit + forward
│   └── ratelimit/    # Redis token bucket (Lua), 429 + headers
├── tests/
└── security/         # FINDINGS.md and the self-audit suite (attacks your own endpoints)
```

```text
 browser ──cookie──▶┌────────────── gatekeeper ─────────────┐
                    │ session → principal → role → limit    │──X-Auth-User──▶ taskforge UI
 API client ─JWT───▶│                                       │                 (no public port)
                    └──┬────────────────┬───────────────────┘
                    Redis            PostgreSQL
              sessions, buckets   users, identities, memberships, refresh tokens
```

A **principal** is the result of authentication: who is calling, for which tenant, with which role. Browser users arrive with a session cookie, programs with a token. Behind the first step both are the same `Principal`, so all later checks exist once.

### Know first

| Topic | Where | The one sentence you need |
|---|---|---|
| Password storage, login endpoint | `week7_security_design/02_authn_authz.md` §2 | Slow, salted hash; same answer and same time for unknown users |
| Sessions, JWT, refresh rotation | the same file, §3 | A session can be revoked at once, a JWT is valid until it expires |
| Code flow with PKCE | the same file, §4.2, §4.3 | The browser carries only a code; the token goes from server to server |
| RBAC, tenant isolation | the same file, §5 | Deny by default, the tenant comes from the verified principal |
| CSRF, SSRF, BOLA | `week7_security_design/01_owasp_web_security.md` §1, §3, §4 | The browser sends cookies also when another page starts the request |
| Token bucket in Lua | `week7_security_design/05_system_design_drills.md`, Drill 2 | Refill and take must be one atomic step |

**401 or 403?** `401` means "I don't know who you are", `403` means "I know you, and you may not". For an object of another tenant use `404`: a `403` would confirm that the object exists.

### Setup

```bash
uv add fastapi uvicorn "psycopg[binary]" psycopg-pool redis httpx "argon2-cffi" "pyjwt[crypto]" python-multipart
uv add --dev bandit pip-audit respx
```

`pyjwt[crypto]` installs PyJWT with RSA support. `respx` answers `httpx` requests in tests without a network. Compose file:

```yaml
services:
  postgres:
    image: postgres:18
    environment: {POSTGRES_USER: lab, POSTGRES_PASSWORD: lab, POSTGRES_DB: gatekeeper}
    ports: ["127.0.0.1:5432:5432"]
    volumes: ["./schema.sql:/docker-entrypoint-initdb.d/01-schema.sql:ro"]
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -h 127.0.0.1 -U lab -d gatekeeper"]
      interval: 2s
      retries: 30
  redis:
    image: redis:7-alpine
    ports: ["127.0.0.1:6379:6379"]
```

`127.0.0.1:` in front of the port publishes it only on your own machine and not in the café's network.

### Data model

```sql
CREATE TABLE users (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email         text NOT NULL,
  password_hash text,                                    -- NULL: this user only uses "Login with …"
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX users_email ON users (lower(email));

CREATE TABLE identities (                                -- accounts at external providers
  issuer  text NOT NULL,                                 -- 'https://accounts.google.com' or 'github'
  subject text NOT NULL,                                 -- the provider's stable user id
  user_id uuid NOT NULL REFERENCES users,
  PRIMARY KEY (issuer, subject)
);

CREATE TABLE tenants (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL);
CREATE TABLE memberships (
  tenant_id uuid NOT NULL REFERENCES tenants,
  user_id   uuid NOT NULL REFERENCES users,
  role      text NOT NULL CHECK (role IN ('viewer', 'editor', 'admin')),
  PRIMARY KEY (tenant_id, user_id)
);

CREATE TABLE refresh_tokens (
  token_hash bytea PRIMARY KEY,                          -- SHA-256; the token itself is never stored
  family     uuid NOT NULL,                              -- all tokens of one login
  user_id    uuid NOT NULL REFERENCES users,
  tenant_id  uuid NOT NULL REFERENCES tenants,
  expires_at timestamptz NOT NULL,
  used_at    timestamptz,
  revoked_at timestamptz
);
CREATE INDEX refresh_family ON refresh_tokens (family);

CREATE TABLE projects (                                  -- a resource, so that there is something to protect
  id        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants,
  name      text NOT NULL
);
CREATE INDEX projects_tenant ON projects (tenant_id);
```

### Endpoints

| Endpoint | Who | What |
|---|---|---|
| `POST /login`, `POST /logout` | browser | password login, session cookie |
| `POST /token` | programs | email + password → access and refresh token (simplified for this lab) |
| `POST /token/refresh`, `POST /token/revoke` | programs | rotation, end of a family |
| `GET /.well-known/jwks.json` | everybody | the public signing keys |
| `GET /oidc/{provider}/start`, `GET /oidc/{provider}/callback` | browser | M3 |
| `/projects`, `/projects/{id}` (GET, POST, PATCH, DELETE) | principal | the protected resource |
| `/apps/{upstream}/{path}` | principal | M6, the gateway |

**Where users and tenants come from.** There is no sign-up endpoint. A small command, `python -m gatekeeper.seed`, creates two tenants and a user for each role; the tests use the same function. At login the tenant follows from `memberships`: with one membership take it, with several the request must name a `tenant_id` that is among them (otherwise `400`). A new user from M3 has no membership yet, so create a tenant for them in the same transaction and make them its `admin`. Without this rule there would be no `tenant_id` for the `Principal`.

Interfaces that the rest of the code uses:

```python
from dataclasses import dataclass
from typing import Literal, Protocol
from uuid import UUID

Role = Literal["viewer", "editor", "admin"]


@dataclass(frozen=True, slots=True)
class Principal:
    user_id: UUID
    tenant_id: UUID
    role: Role
    via: Literal["session", "token"]


@dataclass(frozen=True, slots=True)
class LimitDecision:
    allowed: bool
    remaining: int
    retry_after: int                   # seconds, 0 if allowed


class Sessions(Protocol):
    def create(self, principal: Principal) -> str: ...          # returns the secret for the cookie
    def get(self, secret: str) -> Principal | None: ...
    def delete(self, secret: str) -> None: ...
    def delete_all(self, user_id: UUID) -> None: ...            # after a password change


class RateLimiter(Protocol):
    def take(self, bucket: str, rate: float, capacity: int) -> LimitDecision: ...
```

## Milestones

### M1 — Passwords & sessions (Day 43)

**Steps**

1. Design document, 45 minutes. The section "Failure cases" must answer: what if Redis is down? What if the table `users` is stolen? What if a cookie is stolen?
2. `hash_password` and `verify_password` with `argon2.PasswordHasher`. The defaults of `argon2-cffi` are 64 MiB of memory, 3 passes and 4 lanes. Measure the time on your machine, choose, and write the **work factor** (the cost of one hash) and *why* into ADR-001. Calculate the memory: 20 logins at the same moment need 20 × 64 MiB = 1.3 GB. So limit how many hashes run in parallel.
3. Write the login as a normal `def` endpoint, not `async def`. FastAPI runs it in a thread, and the slow hash doesn't block the event loop (`week2_python/02_asyncio.md` §4.5).
4. The session: `secrets.token_urlsafe(32)` for the cookie. In Redis, the key is `sess:<SHA-256 of the secret>`, the value the principal as JSON, with a lifetime of 30 minutes that each use extends, and an absolute end after 12 hours. Why the hash? Somebody who can read Redis then doesn't have working cookies. For `delete_all`, also keep a Redis set per user with the keys of the open sessions.
5. The cookie: `__Host-sid`, `HttpOnly; Secure; SameSite=Lax; Path=/`. JavaScript can't read it, it travels only over HTTPS, and other sites can't send it with a `POST`. In addition, reject state-changing requests whose `Origin` header isn't your own.
6. **New session id at each login**, and `delete_all` after a password change.
7. Failed attempts: count per account and per address in Redis. From the fifth failure on, wait 1, 2, 4 … up to 60 seconds. No permanent lock: otherwise anybody can lock out your users.

**The timing test.** An attacker measures the answer time to find out which e-mail addresses have an account. Measure a wrong password for an existing user and a login for a user that doesn't exist, 50 times each, and compare the medians.

<details markdown="1">
<summary><strong>Expected, and a common misunderstanding</strong></summary>

A naive login returns immediately for an unknown user. One measurement with a hash of about 30 ms (scrypt, medians of 50):

| | Existing user, wrong password | Unknown user |
|---|---|---|
| naive | 29.4 ms | 0.0 ms |
| with a dummy hash | 29.2 ms | 29.5 ms |

The fix is *not* `hmac.compare_digest`. That function compares two values in constant time, so that an attacker can't guess them byte by byte. You need it for tokens and signatures (`argon2` already does it internally). Here the difference comes from the skipped hash. So for an unknown user, and for one without a password (`password_hash IS NULL`), verify the password against a fixed dummy hash and ignore the result. The dummy must be made with the *same* parameters.

Write the test with a tolerance: the medians differ by less than 20 %. Don't put it into the normal CI run, because shared machines are too noisy. Mark it `slow`. In CI, test the cause instead: a counting fake hasher must be called once in both cases.

</details>

**Pitfall:** your test client doesn't send the cookie back. `Secure` cookies are sent only over HTTPS. Create the client with `TestClient(app, base_url="https://testserver")`. In a browser, Chrome and Firefox accept `Secure` on `http://localhost`; Safari doesn't.

**Acceptance:** tests for login, wrong password, unknown user (same status and same body), logout (the old cookie gives `401`), a new session id after login, the delay after five failures.

### M2 — JWTs, properly (Day 44)

**Issue.** An access token lives 10 minutes and is signed with RS256: the private key signs, and everybody can verify with the public key. Claims: `iss`, `aud`, `sub`, `tenant`, `role`, `iat`, `exp`, `jti` (a unique id). Header: `kid`, the id of the key.

The key pair comes from a file whose path is in the configuration. It's created by a `make dev-key` target and is listed in `.gitignore`:

```bash
openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048 -out dev-key.pem
```

**Publish the JWKS** (JSON Web Key Set). This is the format; `n` and `e` are the two numbers of the RSA public key in base64url. `jwt.algorithms.RSAAlgorithm.to_jwk(public_key)` produces most of it, you add `kid`, `use` and `alg`:

```json
{"keys": [{"kty": "RSA", "kid": "2027-03", "use": "sig", "alg": "RS256", "n": "uWmyQeDuzO…", "e": "AQAB"}]}
```

⚠️ Write a test that the published key contains no `d`, `p` or `q`. Those are the private parts.

**Verify with the library:** explicit `algorithms=["RS256"]`, `audience`, `issuer`, and `options={"require": [...]}`, as in `week7_security_design/02_authn_authz.md` §3.4.

**Then hand-roll a verifier once**, in a module `handmade` next to the real one, used only in tests:

```text
split the token at "." → exactly 3 parts, otherwise reject
header  = JSON of base64url-decode(part 1)      # base64url has no "=" at the end: add the padding
reject unless header.alg == "RS256"             # a constant in YOUR code
key     = own JWKS by header.kid, otherwise reject
verify the RSA signature (PKCS#1 v1.5, SHA-256) over the bytes  part1 + "." + part2
only now: claims = JSON of base64url-decode(part 2)
check exp, iss, aud, sub
```

The `cryptography` library does the RSA calculation: `public_key.verify(signature, data, padding.PKCS1v15(), hashes.SHA256())` raises `InvalidSignature`. Sign and verify the *original text* of the two parts. If you decode the JSON and encode it again, spaces or the order of keys can change, and the signature no longer fits.

**Test:** one parametrised test sends the same list of tokens to both verifiers, and both must agree: valid, expired, wrong audience, wrong issuer, unknown `kid`, changed payload, `alg: none`, HS256 signed with the public key as the secret, two parts only.

**Refresh tokens.** Random, stored as a hash, valid for 14 days, used once. The step "is it unused? then mark it" must be one statement:

```sql
UPDATE refresh_tokens SET used_at = now()
WHERE token_hash = %(hash)s AND used_at IS NULL AND revoked_at IS NULL AND expires_at > now()
RETURNING family, user_id, tenant_id;
```

One row: issue a new pair in the same family. No row: look the token up without conditions. If it exists and has a `used_at`, this is **reuse**, and you revoke the whole family. In all cases the client gets the same `401`.

⚠️ The revocation must be committed *before* you raise the error. If your framework rolls the transaction back because of the exception, the revocation is gone, and the test for the status code is still green. Test the database state.

| Scenario to test | Expected |
|---|---|
| The thief uses the stolen token first, then the user refreshes | the user's refresh fails, and the thief's new token is dead, too |
| The user refreshes first, then the thief tries | the same end |
| Two parallel requests with the same token (barrier, two threads) | exactly one new pair is issued, and then the family is revoked |
| Role changed in the database | the next refresh contains the new role; the old access token keeps the old one for up to 10 minutes |

The third case also hits honest clients that send twice after a network error. Decide on a grace period, for example 10 seconds, and write ADR-002 about it.

### M3 — OIDC by hand (Day 45)

**What the two providers really offer.** **OAuth 2.0** lets an application act for a user. **OpenID Connect** (OIDC) adds proof of who the user is: the signed **ID token**. ⚠️ GitHub's login for users is OAuth 2.0 *without* OIDC. There is no ID token to validate; you ask its API who the user is. (GitHub Actions does issue OIDC tokens, but for pipelines, not for people.)

| | Google | GitHub |
|---|---|---|
| Protocol | OIDC | OAuth 2.0 |
| Configuration | `https://accounts.google.com/.well-known/openid-configuration` lists all addresses | fixed addresses under `https://github.com/login/oauth/` |
| Scope | `openid email` | `read:user` |
| PKCE | yes, `S256` | yes, only `S256` |
| Who is it? | claims `iss` + `sub` of the ID token | `id` from `GET https://api.github.com/user` |

Do Google first, because it has the complete flow. GitHub is then a small second adapter.

**Register the application.** Google: in the Google Cloud console, create a project, configure the consent screen for external users, add yourself as a test user, and create an OAuth client of the type "Web application" with the redirect address `http://localhost:8000/oidc/google/callback`. GitHub: Settings → Developer settings → OAuth Apps, with `http://localhost:8000/oidc/github/callback`. Put the client secrets into a local `.env` file that git ignores.

**Steps**

1. `start`: create `state`, `nonce` and `code_verifier`, each `secrets.token_urlsafe(32)`. Store the three in Redis for 10 minutes under a random id, and put this id into a short-lived cookie with `SameSite=Lax`. Redirect with `302`.
2. The user logs in *at the provider*.
3. `callback`: load the stored values by the cookie and delete them at once, so that they work only once. Compare `state` with `hmac.compare_digest`. Handle `?error=access_denied`, too.
4. Exchange the code from server to server, with `code_verifier` and `client_secret`, and with a timeout of 5 seconds. GitHub answers in form encoding unless you send `Accept: application/json`.
5. Google: validate the ID token with your verifier: signature with the key from Google's JWKS (the address is in the configuration document; cache the keys), `iss`, `aud` equals *your* client id, `exp`, and `nonce` equals the stored one. GitHub: call `/user` with the access token.
6. Find `(issuer, subject)` in `identities`. Unknown: create a user. Then create your **own** session, exactly as in M1. Throw the provider's tokens away; you don't need them for a login.

⚠️ **Don't join accounts by e-mail address.** Somebody who can create an account at any provider with the address of your user would get your user's account. Link a second provider only while the user is logged in.

**Tests without the internet:** a `FakeProvider` with its own RSA key; `respx` answers for the configuration, the JWKS and the token address. Cases: success, wrong `state`, missing cookie, second use of the callback, wrong `nonce`, ID token for another client id, token address answers after 10 seconds.

**Write for the README:** the diagram of the messages and the answer to "why not return the token in the redirect". The **front channel** is everything that goes through the browser: addresses end up in the history, in logs and in extensions. The **back channel** is the direct connection between the two servers. The code in the front channel is useless without the verifier, which never left your server.

### M4 — Authorization (Day 46)

**Steps**

1. `current_principal`: a FastAPI dependency that reads the cookie or the `Authorization` header, never both, and otherwise raises `401`.
2. `require("editor")`: a function that returns a dependency. Roles are ordered: viewer < editor < admin. It raises `403`.
3. `ProjectRepository(conn, tenant_id)`: the tenant is a constructor argument, and each query contains `WHERE tenant_id = …`. A dependency builds it from the principal. There is no other way to get one, so a forgotten check fails *closed*: no repository, no data.
4. The second layer: row-level security in PostgreSQL (`week7_security_design/02_authn_authz.md` §5.4). The application must connect as a role that is neither superuser nor `BYPASSRLS`; `lab` is a superuser, so create a role `app`.

**The IDOR test suite.** IDOR (insecure direct object reference, also called BOLA) means that you get another person's object by changing the id. For every resource endpoint: user A must not reach user B's object. Three parts:

- *The matrix.* Parametrise over method × (own object, foreign object, unknown id). Foreign and unknown must give the same `404` with the same body. For `PATCH` and `DELETE`, also check in the database that B's object is unchanged.
- *Creating.* `POST /projects` with a foreign `tenant_id` in the body: the field must be refused (`extra="forbid"` in the Pydantic model) or ignored, never used.
- *Completeness.* Tests that nobody writes don't help. Read all routes from `app.openapi()["paths"]`, select those with `{` in the path, and compare them with the list of routes that the matrix covers. A new endpoint without a test case makes the build red.

**Acceptance:** remove the `WHERE tenant_id` from one query. Without RLS, the suite becomes red. With RLS, the data stays protected. Show both in the README. This suite is the proof against OWASP number 1, broken access control.

### M5 — Rate limiting (Day 47)

**First the wrong way, so that the ADR has teeth.** A counter per minute with two commands: `INCR key`, and if the result is 1, `EXPIRE key 60`. Kill the process between the two (in a test: a fake client that raises an error before the second command). Then ask Redis:

```bash
docker compose exec redis redis-cli TTL rl:demo
```

**Expected:** `-1`, which means "exists and never expires". (`-2` would mean "doesn't exist".) If the minute isn't part of the key name, this client is blocked forever as soon as the counter reaches the limit.

**Then the token bucket.** Each client has a bucket that fills with `rate` tokens per second up to `capacity`. Each request takes one. In Redis, a **Lua script** runs as one step, and no other command can come between. Drill 2 in `week7_security_design/05_system_design_drills.md` shows a complete script that returns only yes or no. Yours must also return the remaining tokens and the waiting time:

```text
retry_after = 0 if allowed, otherwise ceil((1 - tokens) / rate)
example: rate 100 per minute = 1.667 per second, tokens 0.4  →  0.6 / 1.667 = 0.36 s  →  1
```

⚠️ Redis cuts Lua numbers to whole numbers when it returns them: 0.4 arrives as 0. Calculate with fractions inside the script, and return whole numbers that you rounded yourself, or a string.

**The answer:** `429 Too Many Requests` with `Retry-After` (seconds) and, as a convention, `X-RateLimit-Limit` and `X-RateLimit-Remaining`.

**Which key?** For a logged-in principal the user or tenant id, for the login endpoint the address *and* the account. Behind your own proxy, the address of the connection is always the proxy. Trust `X-Forwarded-For` only from a proxy that you know, because any client can send this header.

**When Redis is down:** `socket_timeout=0.05` and a setting `FAIL_OPEN` per route. *Open*: requests pass without a limit. *Closed*: they are refused with `503`. The ADR explains that this is a *business* decision. For the login I'd close, for reading projects open.

**Tests**

| Test | Expected |
|---|---|
| 50 threads send 500 requests; capacity 100, rate 0.001 per second | exactly 100 allowed |
| The same with "read, calculate, write" in Python instead of Lua | more than 100: the race |
| Empty the bucket, wait 2 s, rate 5 | 10 more allowed (± 1) |
| `docker compose pause redis`, then a request | an answer within about 100 ms, according to `FAIL_OPEN` |

### M6 — Gateway mode (Day 48)

gatekeeper reverse-proxies taskforge's UI: SSO (single sign-on, one login for several applications) for your own tools. If you haven't built taskforge, use any small web page as the upstream. Now your projects compose — a portfolio that *interconnects* reads as a system, not a pile of demos.

```text
request /apps/taskforge/ui
  1  principal?        no: a browser (Accept: text/html) gets 302 to /login, a program gets 401
  2  role allowed for this upstream?   no: 403
  3  rate limit
  4  target = UPSTREAMS["taskforge"] + rest of the path        a fixed table, never a URL from the user
  5  remove from the request: hop-by-hop headers, Cookie, Authorization, every X-Auth-* header
  6  add X-Auth-User, X-Auth-Role, X-Request-ID
  7  forward with httpx, timeout 10 s, stream the body
  8  remove hop-by-hop headers from the answer and send it back
```

**Hop-by-hop headers** belong to one connection and not to the message: `Connection`, `Keep-Alive`, `Transfer-Encoding`, `Upgrade`, `TE`, `Trailer`, `Proxy-Authenticate`, `Proxy-Authorization`. Set `Host` for the upstream, too.

⚠️ **Two mistakes make the gateway useless.** *Step 5 is missing:* a client sends `X-Auth-User: admin` itself, and the backend believes it. *The backend has a public port:* then everybody goes around the gateway. In Compose, taskforge has no `ports:` entry, only the internal network. A stronger solution is a short-lived JWT in the header that the backend verifies with your JWKS.

**Tests:** a forged `X-Auth-User` arrives at the upstream with the *real* user; the session cookie doesn't arrive there at all; a path like `/apps/taskforge/../../secret` doesn't leave the upstream's prefix (send it with `curl --path-as-is`, because many clients remove the dots themselves); upstream refuses the connection → `502`; upstream is too slow → `504`; `/login?next=https://evil.example` doesn't redirect there (accept only paths that begin with one `/`).

**Day 49** is for the README and the open-source thread.

### M7 — Attack yourself (Days 50–51)

**Day 50: find.** Start the service locally, write down what you *expect* to be safe, and then try each line. Change nothing on this day, only collect.

| # | Attack | How | Safe when |
|---|---|---|---|
| 1 | Unsigned token | header `{"alg": "none"}`, empty third part | `401` |
| 2 | RS/HS confusion | sign with HS256, the secret is the public key as PEM text | `401` |
| 3 | Token of another service | same issuer, other `aud` | `401` |
| 4 | IDOR | ids of tenant B with the token of A, all methods, also via the gateway | `404`, nothing changed |
| 5 | User enumeration | compare status, body, *time* and headers for known and unknown e-mail, in the login and the password reset if you have one | no difference |
| 6 | Limits | change the case of the e-mail, forge `X-Forwarded-For`, send 100 parallel requests | the limit still counts |
| 7 | Session | reuse the cookie after logout; set your own `sid` before the login | `401`; a new id |
| 8 | CSRF | a local HTML page on another port with a form that sends `POST /projects` | refused |
| 9 | OIDC | callback with a foreign `state`, a second use of the callback | refused |
| 10 | Injection | `' OR 1=1 --` and `<script>` in all text fields | stored and shown as text |
| 11 | Errors | broken JSON, 10 MB body, wrong types, Redis paused | no stack trace, no `200` |
| 12 | Logs | do all of this, then search the logs for passwords, tokens and cookies | nothing found |
| 13 | SSRF, if you fetch any URL from a user | `http://127.0.0.1:6379`, `http://169.254.169.254` | refused before the connection |

For 1 and 2, base64url and `hmac` from the standard library are enough; PyJWT refuses to use a PEM key as an HMAC secret, precisely because of this attack. Against a naive verifier that follows the token's own `alg`, both forged tokens are accepted with `role: admin`, and your `algorithms` list stops both.

Then the scanners:

```bash
uv run bandit -r src               # risky patterns in your code
uv run pip-audit                   # known vulnerabilities in the installed packages
gitleaks git . --redact            # secrets in the whole history; --redact hides the values in the output
```

**Day 51: fix.** One pull request per finding, in this order: first the test that shows the problem (red), then the fix (green). `security/FINDINGS.md`:

```markdown
## F-03 Login reveals existing accounts through its response time
Category   A07 Authentication Failures
Severity   Medium: no direct access, but it gives attackers a list of targets
Evidence   median 29 ms for known, 0 ms for unknown addresses (50 requests each)
Cause      no hash is calculated when the user doesn't exist
Fix        dummy hash with the same parameters (commit …)
Test       tests/test_login.py::test_hasher_called_once_for_unknown_user
Detection  how would I have noticed an attack? Alert on failed logins per source address
```

The categories A01 to A10 are in `week7_security_design/01_owasp_web_security.md` §1.2. For the severity ask: what does the attacker get, and what do they need for it?

<details markdown="1">
<summary><strong>If you find nothing</strong></summary>

Then the attack was probably too gentle. Three things that are often missed in this design:

- `POST /token` and `POST /login` have separate failure counters, so an attacker gets twice the attempts.
- After a role was taken away, the *session* in Redis still contains the old role until it ends.
- The error answer of Pydantic contains the input that was sent, for example the password, and it ends up in a log.

Or create a branch, let a friend or an assistant plant five bugs from the table without telling you where, and look for them two days later. `workshop/08_debugging_gym.md` describes this protocol.

</details>

Also write a section "Checked and found safe", with the test for each line, and "Accepted risks", for example the 10 minutes of a stolen access token. **This document is the most senior artifact in the whole portfolio.**

### M8 — Secrets hygiene, all repos (Day 52)

1. **Look into the past.** Run `gitleaks git . --redact` in every repo. It scans all commits, not only the current files.
2. **For every hit: first replace the secret at its source,** then clean up. Deleting it in a new commit doesn't help, because the old commit still contains it. A false alarm gets the comment `gitleaks:allow` in its line or its fingerprint in `.gitleaksignore`.
3. **Before the commit:** a hook through `pre-commit` (`tooling/13_toolchain.md` §2.5):

```yaml
# .pre-commit-config.yaml
repos:
  - repo: https://github.com/gitleaks/gitleaks
    rev: v8.24.2            # then run: pre-commit autoupdate
    hooks:
      - id: gitleaks
```

4. **In CI**, because a hook can be skipped. The job needs the whole history, so `fetch-depth: 0`; the default is only the last commit:

```yaml
  secrets:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
        with:
          fetch-depth: 0
      - run: docker run --rm -v "$PWD:/repo" ghcr.io/gitleaks/gitleaks:latest git /repo --redact
```

5. **Configuration:** one `Settings` class reads all values from the environment and fails at the start if one is missing. Never a default value for a secret. `.env` is in `.gitignore`, and `.env.example` shows the names without values.
6. **The ADR "secrets policy"**, one page: where secrets are kept (local, CI, AWS), who can read them, how each one is rotated and how long that takes, what happens after a leak.

The README of gitleaks (December 2026) says that the tool is feature complete and gets only security updates. It works well for this purpose, but mention it in the ADR.

**Acceptance:** push a branch with a fake key, for example a made-up GitHub token. The hook stops it. With `--no-verify` it passes the hook, and CI becomes red. Delete the branch afterwards.

### Days 53–56

Day 53 is debugging session 2 in the taskforge repo (`workshop/08_debugging_gym.md`), Day 55 the consolidation (`workshop/00_WORKSHOP_TRACK.md` §4.2). Day 54 is blog post 4, *"I attacked my own auth server"*: three findings, each with attack, cause, fix and test, and one thing that you expected to be broken and wasn't. Suggested ADRs: ADR-001 hash parameters; ADR-002 grace period for refresh tokens; ADR-003 fail open or closed; ADR-004 sessions for browsers, tokens for programs; ADR-005 secrets policy.

### When it doesn't work

| Symptom | Look at |
|---|---|
| Google: `redirect_uri_mismatch` | the address must be identical to the registered one, including port, path and `localhost` against `127.0.0.1` |
| Token exchange: `invalid_grant` | the code was already used or is too old, or the verifier doesn't belong to the challenge |
| `state` cookie is missing in the callback | `SameSite=Strict` instead of `Lax`, or you started on `127.0.0.1` and came back to `localhost` |
| `InvalidAudienceError` for your own token | you create `aud` as one name and check another; compare with the decoded payload |
| `binascii.Error: Incorrect padding` | base64url without `=`: add `"=" * (-len(s) % 4)` |
| RLS has no effect | the connection uses a superuser |

## Concepts exercised

authn vs authz, 401 vs 403 · argon2/salt/work factor/pepper · JWT structure, signing, the trap list, JWKS, refresh rotation + reuse detection · OAuth2/OIDC, code+PKCE, front vs back channel · RBAC + tenant scoping + IDOR/fail-closed · token bucket, atomicity via Lua, the race · timing attacks & constant-time comparison · the OWASP top 10 as *practice* · secrets management · defense in depth.

## Interview stories this buys

"Design auth for our platform" → you've *built* it; talk trade-offs from scars. · "Explain OAuth" → the hand-rolled flow. · "Have you done security work?" → *"I attacked my own auth server; here are the findings and the tests I added."* · "What's IDOR?" → your fail-closed test suite. · "JWT pitfalls?" → the ones you deliberately exploited and closed.

### The demo (five minutes)

1. (30 s) The diagram, and "I'd buy this in production; I built it to understand it".
2. (90 s) Login with Google. Show the callback address in the browser: a code, no token.
3. (60 s) Take the id of a foreign project: `404`. Then the completeness test that makes an untested route fail the build.
4. (60 s) Refresh twice with the same token, and the whole family is dead.
5. (60 s) One finding from `FINDINGS.md`: evidence, cause, fix, test.

Be ready for: "How do you log a user out who holds a JWT?" · "Why rotate refresh tokens?" · "What happens when Redis is down?" · "What did you *not* protect against?"

## Stretch

WebAuthn/passkeys (login with a key pair in the device, see `week7_security_design/02_authn_authz.md` §2.6) · mTLS between gatekeeper and a backend (both sides show a certificate) · an OPA/Cedar policy engine for the ABAC step (ABAC decides by attributes such as amount or department, and these engines keep such rules outside the code) · audit-log stream of every authz denial (feeds an observability story).
