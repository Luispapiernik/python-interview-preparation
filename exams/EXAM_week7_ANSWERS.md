# Week 7 Exam — Answer Key

**How to use this key.** Finish the whole exam first. Then compare each answer with the model and give yourself the points in "Marking" one line at a time. Give a line its points only if you said or wrote the idea, not if you "would have known it". Half points are allowed. Where you lost points, read "Why" and the section named in "Re-read", and answer the question again aloud the next day.

---

## Section A (25 pts)

### A1 — OWASP sweep (5 pts)

**Model answer.** The OWASP Top 10 is a list of risk categories for web applications. The 2025 edition:

| # | Category | One example to say |
|---|---|---|
| A01 | Broken Access Control | `GET /payments/123` returns the payment of another customer. Includes SSRF since 2025 |
| A02 | Security Misconfiguration | `DEBUG=True` in production, a public S3 bucket |
| A03 | Software Supply Chain Failures | a typosquatted package; a CI action referenced by a movable tag |
| A04 | Cryptographic Failures | passwords as SHA-256; `verify=False` |
| A05 | Injection | f-string SQL; `shell=True`; XSS |
| A06 | Insecure Design | no limit on attempts for a six-digit code |
| A07 | Authentication Failures | no rate limit on login; the session id stays the same after login |
| A08 | Software or Data Integrity Failures | `pickle.loads` on foreign data; a webhook accepted without a signature |
| A09 | Security Logging and Alerting Failures | nobody is alerted by 1,000 failed logins; or tokens *in* the logs |
| A10 | Mishandling of Exceptional Conditions | an exception in the permission check ends in "allowed" |

**Why, step by step.** The order helps your memory: first access and configuration (1, 2), then what you bring in (3), then the classic bugs (4, 5), the plan (6), identity (7), trust in data (8), and what happens when something goes wrong (9, 10).

**If you answered with the 2021 list** (A02 Cryptographic Failures, A03 Injection, A04 Insecure Design, A05 Security Misconfiguration, A06 Vulnerable and Outdated Components, A07 Identification and Authentication Failures, A08 Integrity Failures, A09 Logging and Monitoring Failures, A10 SSRF), you get full marks only with the changes: SSRF went into A01, Misconfiguration rose to second place, Components grew into Supply Chain at third, and Exceptional Conditions is new.

**Marking.** 0.25 per category and 0.25 per fitting example. The order doesn't cost points, except number 1. If you needed more than 60 seconds, repeat it tomorrow: the hard rule asks for fluency.

**Usual wrong answers.**

- Naming attacks instead of categories ("XSS, CSRF, DDoS"). XSS is one example of Injection. DDoS isn't on the list.
- An example that doesn't fit. "No HTTPS" is A04, not A05.
- "If I cover the Top 10, the application is secure." It's an awareness list, not a complete standard.

**Re-read:** `week7_security_design/01_owasp_web_security.md` §1.

### A2 — Parameterization (5 pts)

**Model answer.** "With parameters, the SQL text contains only a placeholder. The database parses that text first, so the structure of the query is fixed. The value arrives separately and is never read as SQL, so no character in it can be special. Escaping keeps the value *inside* the SQL text and puts protective characters into it. It is only right if it knows every dangerous character for this database, encoding and position.

In an ORM codebase, injection comes back where somebody writes SQL text by hand: Django `raw()`, `RawSQL`, `extra()`, or SQLAlchemy `text()` with an f-string. A parameter stands for a *value*. A table or column name, or `DESC`, is *structure*, which must be known when the query is parsed. So for identifiers I use an **allow-list**: a dictionary from the names my API accepts to column names I wrote myself."

```python
import sqlite3

db = sqlite3.connect(":memory:")
db.executescript("""
CREATE TABLE payments (id INTEGER, merchant TEXT, amount INTEGER);
INSERT INTO payments VALUES (1, 'acme', 50), (2, 'globex', 10), (3, 'acme', 90);
""")
name = "x' OR '1'='1"
print(len(db.execute(f"SELECT id FROM payments WHERE merchant = '{name}'").fetchall()), "rows with an f-string")
print(len(db.execute("SELECT id FROM payments WHERE merchant = ?", (name,)).fetchall()), "rows with a parameter")
print([r[0] for r in db.execute("SELECT id FROM payments ORDER BY ?", ("amount",))], "ORDER BY with a parameter")
SORTABLE = {"amount": "amount", "date": "id"}
print([r[0] for r in db.execute(f"SELECT id FROM payments ORDER BY {SORTABLE['amount']}")], "with the allow-list")
```

```text
3 rows with an f-string
0 rows with a parameter
[1, 2, 3] ORDER BY with a parameter
[2, 1, 3] with the allow-list
```

**Why, step by step.** In the first query, the quote in the input closes the text, and `OR '1'='1'` becomes part of the condition, so all rows match. In the second, the database looks for a merchant with exactly that strange name. The third query runs, but it sorts by the constant text `'amount'`, which is the same for each row. The last f-string is safe, because only text from your own dictionary can reach it.

One precision: psycopg2, the older PostgreSQL driver, builds the final text on the client with well-tested escaping. The rule for you is the same: hand the value to the driver.

**Marking.**

- 1.5 pts: structure is fixed first, the value arrives separately and is never parsed.
- 1 pt: why escaping is weaker.
- 1 pt: at least one raw-SQL door of an ORM, with interpolation.
- 1.5 pts: identifiers are structure (0.5), allow-list (1).

**Usual wrong answers.**

- "Parameterization escapes the value for you." In most drivers it doesn't: it separates the value from the text.
- "I use an ORM, so I'm safe." Only until the first `raw(f"...")`.
- "Validate the column name with a regular expression." It stops the attack, but the user can still sort by any column, including secret ones. The allow-list is stricter and simpler.

**Re-read:** `week7_security_design/01_owasp_web_security.md` §2.3 to §2.5.

### A3 — XSS vs CSRF (5 pts)

**Model answer.** "**XSS** (cross-site scripting) exploits the *user's trust in the site*: an attacker's script runs in a page of the site, with all its rights. Defense: output encoding for the right context, which templates do by default, then a Content Security Policy that limits which scripts may run, and `HttpOnly` cookies, which scripts can't read.

**CSRF** (cross-site request forgery) exploits the *site's trust in the browser*: another website makes the victim's browser send a request, and the browser attaches the cookie by itself. Defense: prove that the request came from my own page: a CSRF token, a `SameSite` cookie, a check of `Origin` or `Sec-Fetch-Site`, and no state changes on GET.

`SameSite=Lax` sends the cookie on requests from other sites only when the user navigates to my page with a safe method, such as a click on a link. `Strict` never sends it. So a foreign form post arrives without a session.

APIs that read the token only from the `Authorization` header are largely immune, because the browser never adds this header by itself. The price: JavaScript must hold the token, so XSS can steal it."

**Why, step by step.** Two browser rules explain everything. First, a script may read only its own origin, so the attacker of a CSRF can *send* but not *read*. That is why a secret token in the page works. Second, cookies are attached according to the *target* of a request, not its author. `SameSite` changes exactly this second rule. XSS breaks the first rule from inside: the script is already in the right origin, so it can read the CSRF token too.

**Marking.**

- 1 pt: whose trust, for both.
- 1 pt: XSS defense: output encoding first, plus CSP or `HttpOnly`.
- 1 pt: CSRF defense: token or proof of origin.
- 1 pt: what `SameSite` changes.
- 1 pt: header tokens: nothing is attached automatically.

**Usual wrong answers.**

- "CSRF tokens protect against XSS." A script in the page reads the token.
- "CORS prevents CSRF." CORS controls who may *read* the response. A simple form post is sent anyway, and the damage is done.
- "`HttpOnly` stops CSRF." The browser still sends the cookie.
- "JWTs are immune to CSRF." Not if the JWT is in a cookie.

**Re-read:** `week7_security_design/01_owasp_web_security.md` §3.

### A4 — SSRF (5 pts)

**Model answer.** "This is **SSRF**, server-side request forgery: the customer chooses where *my server* connects, and my server stands inside my network. The cloud target is the **metadata service** at `169.254.169.254`. On EC2 it gives the machine its temporary IAM credentials. Mitigations:

1. If the possible destinations are known, an **allow-list** of hostnames. For free webhook URLs that isn't possible, so: only `https`, only port 443.
2. **Resolve the name and check every address**: refuse private, loopback and link-local ones. Then connect to exactly the address I checked, because a second lookup can return another one (**DNS rebinding**).
3. **Don't follow redirects**, or run the check for each hop.
4. **Network rules**: the worker that sends webhooks may reach the internet and nothing internal.
5. **IMDSv2 required**, and a role with few rights.
6. Limits on time and size, and don't show the response body to the customer."

**Why, step by step.** Points 1 to 3 are in the code, and each closes one way around the check. A list of forbidden strings fails, because anybody can create a public name that points to `10.0.0.7`. Points 4 and 5 still work when the code has a bug. IMDSv2, version 2 of the metadata service, needs a `PUT` request first and then a header with the token. A typical SSRF controls only the URL of a GET, so it can do neither.

**Marking.**

- 1 pt: SSRF.
- 1 pt: metadata service and the credentials of the machine's role.
- 3 pts: 0.75 for each of four mitigations from different points.

**Usual wrong answers.**

- "Block `localhost` and `169.254.169.254` in the URL." The text isn't the address: names, IPv6 and redirects get around it.
- "Only our merchants can enter URLs, so it's safe." Accounts are created by anyone, or taken over.
- "TLS solves it." It protects the connection, not the choice of the destination.

**Re-read:** `week7_security_design/01_owasp_web_security.md` §4.1.

### A5 — Python checklist (5 pts, 1 each)

**Model answer.**

| Dangerous | What happens | Safe |
|---|---|---|
| `pickle.loads(data)` on foreign data | loading can call any function, so it runs code chosen by the sender | JSON plus a schema (pydantic) |
| `random` for tokens | the sequence can be predicted from earlier outputs | `secrets.token_urlsafe(32)` |
| `token == expected` | the comparison stops at the first difference, so the time can reveal the matching part | `hmac.compare_digest(a, b)` |
| `subprocess.run(f"… {name}", shell=True)` | the shell reads `;` and `$(…)` in the input as commands | a list of arguments, without a shell |
| `assert user.is_admin` | `python -O` removes every `assert` | `if not …: raise PermissionError` |

Also accepted: `yaml.load` with an unsafe loader → `yaml.safe_load`; `hashlib.sha256` for passwords → Argon2id; `eval` → `ast.literal_eval` or a parser; `tarfile.extractall` without a filter → `filter="data"`; `verify=False` → a correct certificate setting.

**Why, step by step.** All of them have the same shape: a tool made for *trusted* input or for *convenience* meets an attacker. `pickle` is made for your own objects, `random` for simulations, `assert` for checks during development.

**Marking.** 1 pt per pair: half for the danger with the reason, half for the replacement.

**Usual wrong answers.**

- "Seed `random` with the time." Then it's even easier to guess.
- "Escape the input and keep `shell=True`." `shlex.quote` can help, but the list needs no escaping at all.
- "`hmac.compare_digest` encrypts." It compares in a time that doesn't depend on where the values differ.

**Re-read:** `week7_security_design/01_owasp_web_security.md` §5, and §2.6 and §2.7 for the first two demonstrations.

---

## Section B (25 pts)

### B1 — Basics (4 pts)

**Model answer.** "**401**: I don't know who you are. The credentials are missing, wrong or expired, so log in and try again. **403**: I know who you are, and you may not do this.

**Passwords:** SHA-256 is made to be *fast*, and a graphics card computes about 10 billion of them per second. After a leak, the attacker can try all short passwords. Argon2id and bcrypt are deliberately slow, and Argon2id also needs much memory per guess, which graphics cards don't have for each core. **Salt**: a random value per user, stored next to the hash. The **work factor** is the setting for how slow it is, to be raised as hardware improves. **Pepper**: one secret for the whole application, stored *outside* the database, for example in a key management service."

**Why, step by step.** Eight lowercase letters and digits give 36⁸ ≈ 2.8 × 10¹² passwords. At 10¹⁰ guesses per second, all are tried in 280 seconds. At 1,000 per second, it takes about 89 years. The salt stops one guess from being tested against all users at once, and makes precomputed tables useless. With a pepper, a copy of the table alone isn't enough to test guesses.

**Marking.**

- 1 pt: 401 against 403.
- 1.5 pts: SHA-256 is too fast (1), memory cost or tunable slowness of the right functions (0.5).
- 1.5 pts: salt, work factor, pepper (0.5 each).

**Usual wrong answers.**

- "The salt must be secret." No. It must be unique. The secret one is the pepper.
- "401 means unauthorized, so no permission." The official name is misleading. It's about authentication.
- "Encrypt the passwords." Whoever takes the server also takes the key.

**Re-read:** `week7_security_design/02_authn_authz.md` §1 and §2.

### B2 — Sessions vs JWT (6 pts)

**Model answer.** "A **session** is a record on the server; the browser holds only a random id. A **JWT** (JSON Web Token) is a signed statement that the client carries, and each server checks the signature.

**Revocation:** I delete the session, and it ends at once. A JWT is valid until `exp`. To stop it earlier I need a denylist, and that brings back the lookup I wanted to avoid. **Scaling:** any node can verify a JWT without a shared store. Sessions need one, but Redis solves that well, so 'JWT because of scale' is a weak reason for a single application.

**Sessions win** for one web application. **JWTs win** with many services behind a gateway, or across domains. In practice I take the **hybrid**: an access JWT for 5 to 15 minutes, plus a refresh token that is stored on the server, can be revoked, and is replaced at each use. A stolen or logged-out account loses access within minutes. For an instant stop, the gateway checks a small denylist.

**Traps:** a verifier that accepts the algorithm named in the token, including `none`; no check of `exp`, `iss` and `aud`; tokens in `localStorage`; secrets in the payload, which is only encoded and not encrypted."

**Why, step by step.** Both follow from one question: where is the truth? With a session it's on the server, so it's always fresh and costs a lookup. With a JWT it's in the client's hand, so it's cheap to check and as old as the token. The same reason explains stale roles: Ana loses the manager role at 14:00, and her token from 13:55 still says "manager".

The algorithm trap in detail: with RS256, the server signs with a private key, and everyone can verify with the public key. If the verifier lets the token choose, an attacker writes `HS256` into the header and signs with the *public* key as the HMAC secret. Fix: a fixed list of allowed algorithms in the code.

**Marking.**

- 1 pt: revocation.
- 1 pt: scaling, with the remark that a shared session store works too.
- 1 pt: where each wins.
- 1.5 pts: the hybrid: short access token (0.5), revocable refresh token (0.5), rotation or the effect on the time window (0.5).
- 1.5 pts: three traps (0.5 each).

**Usual wrong answers.**

- "JWTs are more secure." They answer a different question. Their weak point is revocation.
- "JWTs are encrypted." They are signed. Everybody who holds one can read it.
- "To log out, delete the token in the browser." A stolen copy stays valid.

**Re-read:** `week7_security_design/02_authn_authz.md` §3.

### B3 — OAuth2 + PKCE (6 pts)

**Model answer.** "The case: an accounting app wants to read Ana's orders from another service, without her password.

1. The app creates a random `code_verifier`, its hash, the `code_challenge`, and a random `state`. It redirects Ana's browser to the authorization server with `client_id`, `redirect_uri`, `scope`, `state` and `code_challenge`.
2. Ana logs in *there* and approves the scopes.
3. The browser comes back to the `redirect_uri` with a short-lived `code` and the `state`. The app compares `state`.
4. The app's backend sends the code, the `code_verifier` and, if it has one, its client secret directly to the authorization server. That server hashes the verifier and compares it with the challenge.
5. The app receives an access token, perhaps a refresh token, and with OIDC an ID token. It calls the API with the access token.

**Why not the token in the redirect?** The redirect is a URL, and URLs end up in the history, in logs and in other apps. A code there is useless alone, because exchanging it needs the verifier. **`state`** stops somebody from making Ana's browser finish *their* login flow, which would link her session to their account. **PKCE** stops somebody who has stolen the *code* from exchanging it.

**OAuth2** is delegated *authorization*: an app may do something on a user's behalf without the password. **OIDC** (OpenID Connect) adds *login*: a signed ID token that says who the user is."

**Why, step by step.** There are two channels. The *front channel* goes through the browser and can leak or be manipulated. The *back channel* is a direct TLS connection between two servers. The flow puts only harmless values into the front channel: a code, a hash, a random state. PKCE ties the two ends together: only the party that invented the verifier in step 1 can finish step 4. That also protects apps that can't keep a client secret, such as mobile apps.

**Marking.**

- 2 pts: the flow in the right order: redirect, login at the provider, code back, exchange, use (0.4 each).
- 1 pt: why no token in the URL.
- 1 pt: `state`.
- 1 pt: PKCE.
- 1 pt: OAuth2 and OIDC, one sentence each (0.5 each).

**Usual wrong answers.**

- "PKCE replaces `state`." They are checked by different parties: the client checks `state`, the authorization server checks the verifier.
- "OAuth2 is for login." An access token doesn't say who logged in to *your* app. That's why OIDC exists.
- "The Implicit flow for single-page apps." Current guidance (RFC 9700) says not to use it. Take the code flow with PKCE.

**Re-read:** `week7_security_design/02_authn_authz.md` §4.

### B4 — Authz models (5 pts)

**Model answer.** "**RBAC** (role-based): users have roles, roles have permissions. 'Support agents may view tickets.' Simple and easy to audit, so it's my default. **ABAC** (attribute-based): rules over attributes. 'Clerks may void payments under CHF 100 in their own store.' Finer, and harder to audit. **ReBAC** (relationship-based): the permission follows from relations between objects. 'Ana may read the document, because her group may view the folder it is in.' Google's Zanzibar paper describes such a system.

**IDOR** (insecure direct object reference), called BOLA in the API list: the endpoint checks that I'm logged in, but not that object 123 is *mine*. Somebody changes the number in the URL and reads foreign data.

To **fail closed**, I put the tenant into the data layer: a repository that can't be created without a tenant and adds `WHERE tenant_id = …` to every query, plus row-level security in PostgreSQL as a second layer. If somebody forgets a check in an endpoint, the result is empty instead of foreign data."

**Why, step by step.** An IDOR is a *missing* line, so reviewers don't see it and normal tests pass. A rule that every developer must remember in every endpoint will be forgotten once. So the design must turn the forgotten case into the harmless one. For the endpoint, that means 404 for an object of another tenant, which also doesn't confirm that it exists. Random ids (UUIDs) make guessing harder, but they are an additional layer only: ids appear in links and logs.

**Marking.**

- 1.5 pts: three models, each with an example (0.5 each).
- 1.5 pts: IDOR: authenticated (0.5), but no check of ownership of the object (1).
- 2 pts: enforcement in the data layer (1), and the effect that a forgotten check returns nothing (1).

**Usual wrong answers.**

- "Use UUIDs, then it's solved." See above.
- "Hide the button in the user interface." Anybody can call the API directly.
- "Check `role == 'admin'` in each endpoint." Check permissions, not roles, and in one place.

**Re-read:** `week7_security_design/02_authn_authz.md` §5, and `week7_security_design/01_owasp_web_security.md` §1 (the API list).

### B5 — The arc (4 pts)

**Model answer.** "The direction is the same everywhere: from a secret that is copied and lives for years, to an identity that receives a credential for minutes or hours.

| Where | Before | After |
|---|---|---|
| Application | users' passwords in each app, API keys that never change | login through an OIDC provider, short-lived access tokens; if keys are needed, then with scopes and rotation |
| Cloud | IAM user with an access key in a config file | an IAM **role** for the machine, container or Lambda function; AWS delivers temporary credentials and renews them |
| CI | cloud keys stored in the repository settings | GitHub Actions **OIDC**: the job presents a signed identity token, and AWS exchanges it for temporary credentials of a role that trusts exactly this repository and branch |

One sentence: remove the stored secret; tie access to *who* is asking and *for how long*."

**Why, step by step.** A static secret has three problems. It is copied to places you don't know (laptops, logs, git history). It doesn't expire, so a leak from two years ago still works. And rotating it breaks something, so nobody does. A temporary credential leaks too, but it's worthless soon after.

**Marking.**

- 3 pts: one correct before-and-after pair for application, cloud and CI (1 each).
- 1 pt: the common principle, with the time limit.

**Usual wrong answers.**

- "Move the key into a secrets manager." Better than git, but it's still a long-lived key. It's the right step where no identity-based way exists, such as a vendor's API key.
- "Rotate the keys once a year." A leaked key then works for up to a year.
- For CI: trusting *every* repository of the organisation in the role. The condition on repository and branch is the point.

**Re-read:** `week7_security_design/02_authn_authz.md` §6, and `week7_security_design/03_secrets_crypto_cloud.md` §3.3 and §4.2.

---

## Section C (20 pts)

### C1 — Method (5 pts)

**Model answer.**

| Phase | Minutes | What I do |
|---|---|---|
| 1. Requirements | 5 | 3–4 core features; numbers for users, latency, availability |
| 2. Estimation | 3 | requests per second, storage, in round numbers |
| 3. API + data model | 5 | 3–5 endpoints, the key tables and ids |
| 4. High-level design | 10 | boxes, and one request told from end to end |
| 5. Deep dives | 12 | the 2–3 hard parts; the interviewer chooses |
| 6. Wrap | 5 | bottleneck, single points of failure, monitoring, what I'd change at 10× |

"Three anti-patterns: drawing boxes before asking for requirements; naming a product before the problem ('we use Kafka' — for what?); and never committing to a choice."

**Why, step by step.** The question is open, and 40 minutes is too short for everything. The first three phases decide *which* problem you solve. The fourth proves that the parts fit together. The fifth sets your level, so it gets the most time. Without a plan, people spend 25 minutes on boxes and never reach it.

**Marking.**

- 3 pts: 0.5 for each phase in the right place, with a plausible time.
- 2 pts: three anti-patterns (0.7 each, at most 2). Also accepted: silent drawing, designing for 100 times the stated load, ignoring a hint, microservices in minute one.

**Usual wrong answers.**

- "Requirements: 15 minutes." Then the deep dive is missing. Propose defaults instead of asking open questions.
- Leaving out the wrap. The last five minutes are where you show judgment about your own design.

**Re-read:** `week7_security_design/04_system_design_method.md` §1.

### C2 — Estimation (5 pts)

**Model answer.**

```text
50,000,000 / 86,400 s  =  579/s   ≈ 500–600 RPS average
peak = 2–5 × average             ≈ 1,000–3,000 RPS

2,000 writes/s × 500 B            =  1 MB/s
1 MB/s × 86,400 s                 =  86.4 GB/day
86.4 GB × 365                     ≈  31.5 TB/year
31.5 TB × 3 copies                ≈  95 TB/year
```

"The latency ladder: RAM about 100 ns, random SSD read about 100 µs, a round trip in the same data centre about 0.5 ms, between regions 80 to 150 ms. Two ratios drive designs: **RAM is about 1,000 times faster than SSD**, so I cache what is read often. **The same data centre is about 150 to 300 times faster than another region**, so a request must not cross regions several times."

**Why, step by step.** For a fast estimate, round the day to 100,000 seconds: 50 million / 100,000 = 500. The result is 14 % too small, which doesn't matter, because the peak factor is a much bigger guess. The estimate must end in a decision: 1,000 to 3,000 RPS is several Python instances behind a load balancer, and for simple reads one PostgreSQL primary is enough. But 95 TB per year isn't one database disk: keep recent data there, and move old data to object storage such as S3.

**Marking.**

- 1 pt: average RPS (500 to 600).
- 0.5 pt: peak with a stated factor.
- 1.5 pts: 1 MB/s (0.5), about 30 TB raw (0.5), about 90–100 TB with copies (0.5).
- 1 pt: four latencies in the right order of magnitude (0.25 each).
- 1 pt: both ratios, each with its consequence.

**Usual wrong answers.**

- Factor 1,000 errors: 500 B × 2,000 is 1 *MB*. Write the units.
- "SSD and network in the data centre are the same." The round trip is about five times slower. So a cache in the process beats Redis, and Redis's advantage is that the data is already in memory and shared.
- Sizing for the average. The system fails at the peak.

**Re-read:** `week7_security_design/04_system_design_method.md` §2.

### C3 — Queue vs log; exactly-once (5 pts)

**Model answer.**

| | Queue (SQS, RabbitMQ) | Log (Kafka, Kinesis) |
|---|---|---|
| After reading | the message is deleted | the record stays for days or longer |
| Read again | no | yes: move the offset back |
| Several independent readers | each needs its own queue | each group has its own offset |
| Order | usually none | per partition |
| Typical use | tasks: send e-mails, resize images | one stream of events for analytics, search and fraud detection |

"**Exactly-once delivery** over an unreliable network is impossible. The consumer does the work and its acknowledgement gets lost. The sender can't tell this from a consumer that crashed before the work. If it sends again, the message may arrive twice; if not, perhaps never.

**Exactly-once effect** is achievable: at-least-once delivery plus an **idempotent consumer**. The consumer stores the message's key in a table with a unique constraint, *in the same transaction* as the side effect. The second copy violates the constraint and is skipped. On the producer side, an outbox table makes sure that the state change and the message are stored together."

**Why, step by step.** "Same transaction" is the important part. If the key is stored first and the process crashes before the effect, the effect never happens. If the effect comes first and the crash follows, it happens twice. In one transaction, both exist or neither does.

If the effect is outside your database, such as a call to a payment provider, no transaction covers both. Then you send the provider an idempotency key, so that *it* recognises the repetition.

**Marking.**

- 1.5 pts: three differences (0.5 each).
- 0.5 pt: one use for each.
- 1 pt: delivery is impossible, with the lost acknowledgement.
- 2 pts: at-least-once + idempotent consumer (1), key and effect in one transaction with a unique constraint (1).

**Usual wrong answers.**

- "Kafka has exactly-once, so I don't need idempotency." Its transactions cover reading from Kafka and writing to Kafka. Your database or an HTTP call is outside.
- "Check whether the key exists, then insert it." Two consumers can check at the same time. Let the unique constraint decide.
- "At-most-once is safer." It means losing messages. For a payment event that's rarely acceptable.

**Re-read:** `week7_security_design/04_system_design_method.md` §3.4 and §4.3, and `week4_architecture/02_pubsub_messaging.md` §2.

### C4 — Failure + RYW (5 pts)

**Model answer.** "**The cache dies.** All reads go to the database, perhaps ten times its normal load. I protect it: only one request per key recomputes a value (*single flight*), a limit on concurrent queries, and fewer extras on the page. When the cache comes back empty, it fills step by step.

**The database primary dies.** The managed service promotes the standby. For a classic RDS Multi-AZ instance that takes typically one to two minutes. In that time writes fail or wait in a queue, and clients retry with idempotency keys. The Multi-AZ standby is synchronous, so confirmed writes survive. If I promote an *asynchronous* replica instead, the last seconds can be lost, and I say so.

**A region dies.** Active-passive: the data is replicated to a second region, and we switch DNS and traffic there. I state the **RTO**, how long we may be down, and the **RPO**, how much recent data we may lose. Active-active only if the business pays for resolving conflicts between two writers.

**Read-your-own-writes:** a user posts a comment, which goes to the primary. The page reloads from a replica that is 300 ms behind, and the comment is missing. Fix: send *this user's* reads to the primary for a few seconds after a write."

**Why, step by step.** A good failure answer has the same three parts each time: what the user sees, what happens automatically, and what is lost. The cache case is dangerous, because a component that 'only' makes things faster has become necessary: the database was sized for the load *behind* the cache.

**Marking.**

- 1 pt: cache: load falls on the database, plus one protection.
- 1 pt: primary: promotion of a standby, and what happens to writes meanwhile.
- 1 pt: region: a second region, with RTO and RPO.
- 2 pts: read-your-own-writes: cause, the lag of the replica (1), fix (1). Also accepted: remember the position of the write and read only from a replica that has reached it.

**Usual wrong answers.**

- "Then we restart it." That's what the system does. The question is what the users see in between.
- "Multi-AZ covers the region." Availability zones are inside one region.
- "Wait 300 ms before reloading." The lag isn't constant. Under load it can be seconds.

**Re-read:** `week7_security_design/04_system_design_method.md` §4.1 and §4.2.

---

## Section D (15 pts)

### D1 — Notification service, model sketch (15 pts)

**Model answer.** This is one good design, not the only one. Listen to your recording and compare the *structure* first.

**1. Requirements (5 min).** "Other services ask us to notify a user by e-mail, SMS or push. Users choose channels and quiet hours. Each provider has a rate limit. I assume: 50 million notifications a day; one-time codes must go out within seconds, marketing within hours; no visible duplicates; providers fail sometimes, and we must not lose an accepted notification. Out of scope: the editor for templates, and in-app messages."

The question that shapes the design is: *are all notifications equally urgent?* A one-time login code after ten minutes is worthless. A newsletter after ten minutes is fine.

**2. Estimation (3 min).**

```text
50M / 86,400              ≈ 580/s average; × 4 ≈ 2,300/s at the peak
50M × 1 KB                =  50 GB/day; kept for 90 days = 4.5 TB, then archive
2,300/s × 0.2 s per call  ≈ 460 provider calls in progress at the peak
SMS: 2 % of 50M = 1M/day  ≈ 12/s; at an assumed 0.05 USD each = 50,000 USD/day
```

Two decisions follow. 460 waiting calls are easy with asyncio or threads in a few workers, so sending isn't CPU work. And SMS is the expensive channel, so push comes first where possible. (The SMS share and price are assumptions. Say that.)

**3. API and data (5 min).**

```text
POST /notifications
Idempotency-Key: order-8812-shipped
{"user_id": "u42", "type": "order_shipped", "params": {"order": "8812"}, "priority": "normal"}
→ 202 Accepted  {"id": "n_771"}

GET /notifications/n_771   → status per channel
PUT /users/u42/preferences → channels per type, quiet hours, time zone
```

`202 Accepted` means: stored, and not sent yet.

| Table | Important columns |
|---|---|
| `notification` | id, user_id, type, params, priority, created_at, **unique (caller, idempotency_key)** |
| `delivery` | id, notification_id, channel, status, attempts, next_attempt_at, provider_message_id, **unique (notification_id, channel)** |
| `preference` | user_id, type, channel, enabled, quiet_from, quiet_to, time_zone |

**4. High-level design (10 min).**

```text
services ─► API ─► PostgreSQL (notification + delivery + outbox, one transaction)
                        │ relay
                        ▼
          queues: one per channel AND priority
          email-high  email-low  sms-high  push-high  push-low ...
                        │
                        ▼
          workers per channel ──► rate limiter (Redis, token bucket per provider)
                        │                 │ allowed
                        │                 ▼
                        │          provider A ─ circuit breaker ─ provider B
                        ▼                 │
          status in `delivery`  ◄── provider's webhook: delivered / bounced
```

Narration of one notification: "The order service posts 'shipped' with an idempotency key. The API reads Ana's preferences: push yes, e-mail yes, SMS no. In one transaction it stores the notification, two deliveries and two outbox rows, and answers 202. The relay copies the rows into the queues push-low and email-low. A push worker takes the message, asks the rate limiter for a token, renders the template in Ana's language, and calls the provider with our delivery id as the idempotency key. It stores 'sent' and the provider's message id. Later the provider's webhook says 'delivered', and we update the row."

The **outbox** is a table for messages that is written in the same transaction as the data. A **relay** is a small process that copies its rows into the queue. Without it, a crash between "saved" and "enqueued" would lose the notification.

**5. Two deep dives (9 min).** Offer several and let the interviewer choose.

- **Duplicates.** They come from three places: the caller repeats the request (unique key on the caller's idempotency key), the queue delivers twice (the worker claims the row with a conditional update, `… SET status = 'sending' WHERE id = … AND status = 'pending'`; a claim has an expiry time, so that a crashed worker doesn't keep it for ever), and the worker crashes after the provider's call and before storing the result. The last case has no perfect answer: the provider may not support idempotency keys. *Trade-off:* repeat and risk a duplicate, or stop and risk a loss. For a one-time code, repeat. For a marketing SMS, don't.
- **Rate limits and priority.** A **token bucket** per provider: tokens arrive at the allowed rate, and each call takes one. I keep the bucket small, because a full bucket allows a burst on top of the rate, and the provider would refuse it. If there is none, the worker puts the message back with a delay. A marketing campaign of 5 million messages would block login codes in a shared queue. Hence separate queues, and a part of the limit reserved for high priority. *Trade-off:* more queues to operate, and unused reserve capacity.
- **Provider failures.** Timeout, then retries with exponential backoff and jitter (a random part, so that not all retry together). After many errors, the **circuit breaker** stops the calls for a while and we switch to provider B. After the last attempt the message goes to a dead-letter queue with an alert. *Trade-off:* a second provider costs money and a second integration. For login codes it's worth it, for newsletters not.
- **Quiet hours.** The worker checks them right before sending, in the user's time zone, and moves `next_attempt_at` to the morning. Security messages ignore quiet hours.

**6. Failure story and signals (3 min).**

| Dies | Then |
|---|---|
| Worker | the message becomes visible again after its timeout, another worker takes it |
| Provider | circuit breaker, second provider, or the queue waits |
| Redis (rate limiter) | use a small fixed limit per worker: slower, but we don't get blocked by the provider |
| Queue | the outbox keeps the rows; the relay continues later |
| Database primary | the API answers 503 until the standby is promoted; callers repeat with the same key |

Signals: time from request to "sent", p99, per channel and priority; error and timeout rate per provider; **age of the oldest message** per queue; size of the dead-letter queue. One business number: the share of login codes that were delivered within 30 seconds.

**Marking.** 2.5 points for each element. You pass the section only with all six.

- 2.5 pts: you asked for or stated requirements before the first box, with at least one non-functional number.
- 2.5 pts: you estimated, and drew one conclusion from it.
- 2.5 pts: API and data model sketched.
- 2.5 pts: one notification narrated from end to end.
- 2.5 pts: two deep dives, each with both sides of a trade-off.
- 2.5 pts: a failure story and the signals you'd watch.

**Usual wrong answers.**

- Calling the providers inside the API request. A slow provider then blocks all callers, and an accepted notification is lost in a crash.
- One queue for everything: the campaign delays the login codes.
- "Kafka", without a reason. Here each message is a task for one worker, with single retries and delays. That's a queue.
- Forgetting the preferences, although the prompt names them.
- A long list of features and no narration. You can't pass without it.

**Follow-ups to answer aloud:** "Ten notifications for the same user in one minute?" (Collect them for a short time and send one digest.) "Marketing must respect an unsubscribe immediately?" (Check the preference again right before sending, not only in the API.) "Now 10 times the volume?" (More workers and partitioned tables; the provider limits are the real bottleneck.)

**Re-read:** `week7_security_design/04_system_design_method.md` §1 and §4, and Drills 2, 4 and 6 in `week7_security_design/05_system_design_drills.md`.

---

## Section E (15 pts)

### E1 — Dimensions + transform (5 pts)

**Model answer.**

| Dimension | Senior | Staff |
|---|---|---|
| Scope | my service is well built | I changed how several teams build |
| Time | this quarter | the technical direction for one to two years |
| Influence | mentors juniors | shifts decisions without authority |
| Ambiguity | executes a defined project | defines the project from a vague problem |
| Trade-offs | technical | technical against business: money, risk, time |
| Failure | fixes the bug | changes the system that made the bug possible |

Then the story, in four sentences. A shape for one of yours, to fill in with facts:

> "Lost or duplicated payment notifications are a *class* of problem in every integration. At Bold I built the webhook notifications for payment events, and I left behind ____ *(document, library, checklist)*. Since then, ____ *(who)* does ____ without me. Before, ____; after, ____ *(number and where it comes from)*."

**Why, step by step.** The interviewer wants to know what happens when you are *not* in the room. A fixed bug helps once. An artefact that others use helps each time. The last part, the measure, shows that you checked whether it worked.

**Marking.**

- 3 pts: 0.5 per dimension with its contrast.
- 2 pts: 0.5 for each of the four parts in your story: class, artefact, changed behaviour of others, outcome.

If a part is missing in reality, don't invent it. Tell the story as a strong senior story, and use another one for the staff question. You lose the points here, and that's useful to know today.

**Usual wrong answers.**

- "Staff means leading more people." It's about decisions and influence, not reports.
- "I introduced X", with no word about who uses it now.
- An impressive number without a source. The next question is "how did you measure that?"

**Re-read:** `week7_security_design/06_staff_engineer.md` §1.2 and §2.

### E2 — The disagreement story (5 pts)

**Model answer.** Only you can write it. This *invented* example shows the shape, with the parts marked:

> "**[Stakes]** We had to choose how three teams receive payment events, and changing it later would be expensive. **[Disagreement, steelmanned]** I wanted an outbox table with a small relay. A colleague wanted Kafka, and the argument was good: some teams wanted to read old events again, which a queue can't do. **[Decided by evidence]** We agreed first on what would decide it: how often replay is needed, and what one more system costs us to operate. I asked the three teams. One needed replay, about four times a year. **[Outcome]** We took the outbox and kept the events for 30 days. We had it running after two weeks. **[The dissenter's view]** My colleague added a condition to the decision document: if a second team needs replay, we decide again. Later they told me that this condition was why they could support it."

**Why, step by step.** The question tests two things: can you change minds without rank, and can your own mind be changed? **Steelmanning** means to present the other argument in its strongest form. If the other side sounds foolish in your story, the listener concludes that you didn't understand it. Agreeing on the criteria *before* the result shows that you wanted the right answer, not the victory.

**Marking.**

- 1 pt: the stakes are clear in one or two sentences.
- 1 pt: the other side is steelmanned.
- 1.5 pts: decided by evidence: prototype, data, a trial with an end date.
- 1 pt: outcome with a real number.
- 0.5 pt: what the other person thought afterwards.

Take off 2 points if you won by going to the manager alone, or if you were simply right and the other person simply wrong.

**Usual wrong answers.**

- "They finally understood that I was right."
- A disagreement about taste, such as tabs or naming. Nothing was at stake.
- "We had no real disagreements in the team." Then you didn't notice them, or you avoided them.

If you don't have the number, look for it in tickets, commit dates or dashboards, and say if it's an estimate.

**Re-read:** `week7_security_design/06_staff_engineer.md` §3.1, §4.3 and §2.3.

### E3 — Influence + exec rule (5 pts)

**Model answer.** "From cheap to expensive:

1. **Write it down.** One page that persuades when I'm not there.
2. **Prototype**, with a time limit, and thrown away afterwards.
3. **Data.** Measure first, argue second.
4. **Coalition.** Talk to the sceptics one by one before the meeting, and put their objections into the proposal.
5. **Pick my battles.** Say an objection once and clearly; if the decision goes the other way, support it visibly: disagree and commit.

**For executives:** the conclusion first, in terms of money, risk and time, with one recommendation and one alternative. For example: 'I recommend that we ship in May instead of March: it halves the AWS bill and we don't have to build the EU version twice. The risk is that a competitor launches first.'"

**Why, step by step.** The first tools cost an afternoon and only your own time. The later ones cost relationships and credibility, so you use them when the cheap ones aren't enough. Executives decide on many topics per day in a few minutes each. With the conclusion first, they can stop you when they have heard enough. With the history first, they don't know what you want from them.

**Marking.**

- 2.5 pts: five tools (0.5 each). Take off 0.5 if writing isn't the first.
- 1 pt: conclusion first.
- 0.5 pt: money, risk, time instead of technical words.
- 1 pt: an example with a recommendation *and* its risk or alternative.

**Usual wrong answers.**

- "Convince the manager, and then it's decided." That's authority, only borrowed.
- "We need to upgrade PostgreSQL because version X is end of life." Translate it: "From November we get no security fixes for the system that holds all payments. The upgrade costs two weeks."
- Presenting five options without a recommendation. Then the executive has to do your work.

**Re-read:** `week7_security_design/06_staff_engineer.md` §4.1 and §4.4.

---

## Retention rule

Misses become flashcards automatically. For Section D, the *missed structural elements* (not the design details) are the review items — structure is what transfers to every future prompt.

Add the five sections for your score out of 100, and read the verdict in the table of `exams/EXAM_week7.md`.
