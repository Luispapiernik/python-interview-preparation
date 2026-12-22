# Day 43 — Web Security: OWASP Top 10, Injection & the Python Attack Surface

> **Security questions at senior level are trade-off questions in disguise.** Nobody expects you to be a pentester. They expect you to *not build the vulnerability*, to name the defense-in-depth layers, and — because you build payment systems at Bold — to speak about security with the seriousness of someone whose bugs move money.

---

## 1. OWASP Top 10 (2025) — the map, with Python examples

The current edition is **OWASP Top 10:2025** (announced November 2025, replacing the 2021 list). Many interviewers still think in the 2021 names, so know both — the changes themselves are a good "do you keep current?" answer.

| # | Category (2025) | One-line Python-flavoured example |
|---|---|---|
| A01 | **Broken Access Control** — now also includes **SSRF** | `GET /payments/123` checks *authentication* but not *ownership* (IDOR/BOLA); `requests.get(user_url)` reaching `169.254.169.254` |
| A02 | **Security Misconfiguration** | `DEBUG=True` in prod, default credentials, public S3 bucket, `CORS: *` with credentials |
| A03 | **Software Supply Chain Failures** | unpinned or typosquatted packages, no `pip-audit`, CI pulling actions by mutable tag, compromised build pipeline |
| A04 | **Cryptographic Failures** | MD5/SHA-256 passwords, hand-rolled JWT validation, secrets in git, TLS verification disabled (`verify=False`) |
| A05 | **Injection** (incl. XSS) | f-string SQL, `subprocess(..., shell=True)`, template injection, unescaped HTML |
| A06 | **Insecure Design** | password reset that reveals whether an account exists; no rate limit on OTP; refund flow without limits |
| A07 | **Authentication Failures** | no lockout or rate limit, session fixation, weak password storage, missing MFA |
| A08 | **Software or Data Integrity Failures** | `pickle.loads` on untrusted data, unsigned webhooks, auto-updates without signature checks |
| A09 | **Security Logging & Alerting Failures** | no audit trail or no alert on it; or the opposite — tokens and PII *in* the logs |
| A10 | **Mishandling of Exceptional Conditions** | **failing open** (`except Exception: return True` in an auth check), error paths that skip validation, stack traces returned to users |

**What changed from 2021:** SSRF (2021's A10) was folded into Broken Access Control; Security Misconfiguration rose from #5 to #2; "Vulnerable and Outdated Components" grew into **Software Supply Chain Failures** (#3); Cryptographic Failures, Injection and Insecure Design each moved down two places; and **Mishandling of Exceptional Conditions** is new — a category close to a backend engineer's daily work (an error handler that grants access, a timeout that's treated as success).

Memorize the *names and one example each* — being able to sweep the list in 60 seconds is the interview move; then go deep on whichever they pick.

### The API list — where BOLA lives

For APIs, OWASP keeps a separate **API Security Top 10 (2023)**, and its #1 is the most common real-world API bug: **API1 Broken Object Level Authorization (BOLA)** — the endpoint authenticates the caller but never checks that *this* caller may access *this* object id. Others worth naming: API3 Broken Object *Property* Level Authorization (mass assignment, over-exposed fields), API4 Unrestricted Resource Consumption (no limits, no pagination caps), API5 Broken Function Level Authorization (a merchant calling an admin endpoint), API6 Unrestricted Access to Sensitive Business Flows (scripted abuse of refunds or sign-ups).

**The fix for BOLA is structural, not a check you remember to add:** scope every query by the authenticated tenant in the repository (`WHERE id = :id AND merchant_id = :current_merchant`), return **404 rather than 403** so ids can't be probed, and keep an automated test that calls every endpoint with another tenant's ids (drill D7.2, project P7.1).

---

## 2. Injection — go deepest here

**SQL injection, the mechanism in one sentence:** the vulnerability is *string concatenation crossing a trust boundary* — user data becomes query *code*.

```python
# ❌ vulnerable — data becomes code
cur.execute(f"SELECT * FROM users WHERE name = '{name}'")
# name = "'; DROP TABLE users; --"

# ✅ parameterized — data stays data, driver sends it separately
cur.execute("SELECT * FROM users WHERE name = %s", (name,))
```

**The senior clarifications that upgrade the answer:**

- Parameterization ≠ escaping. The query template and values travel separately; the value is never parsed as SQL. Escaping is a fallback with a history of bypasses.
- **ORMs protect by default** (Django ORM, SQLAlchemy) *until* you use `.extra()`, `.raw()`, `text()` with interpolation — the injection reappears exactly where the ORM's protection is bypassed. Same lesson as the GIL: know where the guarantee ends.
- **Identifiers (table/column names) can't be parameterized** — allowlist them. Dynamic `ORDER BY {user_col}` is the classic leak.
- Defense in depth: parameterize + least-privilege DB user (the web app does not need `DROP`) + input validation as belt-and-suspenders (validate *semantics*, don't blocklist quotes).

**Command injection — the Python-specific twins:**

```python
subprocess.run(f"convert {filename} out.png", shell=True)   # ❌ filename="x; rm -rf /"
subprocess.run(["convert", filename, "out.png"])            # ✅ argv list, no shell parsing
```

And the **deserialization trap:** `pickle.loads(untrusted)` = remote code execution by design (`__reduce__` runs arbitrary callables). Untrusted input → JSON + schema validation (pydantic). Same class of issue: `yaml.load` without `SafeLoader`, `eval`/`exec` anywhere near user input.

---

## 3. XSS & CSRF — the browser pair (know the contrast)

**XSS = attacker's script runs in the victim's page.** Stored / reflected / DOM-based. Defense: **context-aware output encoding** (Jinja2/Django autoescape — know what it does and that `|safe` / `mark_safe` is where it breaks), plus Content-Security-Policy, plus `HttpOnly` cookies so script can't read the session.

**CSRF = victim's browser is tricked into *sending a request* the attacker composed** — it rides the cookie that browsers attach automatically. Defense: CSRF tokens (synchronizer pattern — a per-session secret the attacking site can't read), `SameSite=Lax/Strict` cookies (the modern default that largely defuses it), and never doing state changes on GET.

**The contrast sentence (rehearse):** "XSS exploits the *user's trust in the site* — injected script. CSRF exploits the *site's trust in the browser* — the ambient cookie. That's why XSS defense is output encoding, and CSRF defense is proving the request came from your own pages. And a token API using `Authorization` headers instead of cookies is largely CSRF-immune — nothing is attached automatically — which is one of the real arguments for header-based JWTs (Day 44)."

---

## 4. SSRF, secrets hygiene & supply chain — the cloud-era three

**SSRF:** your server fetches a user-supplied URL (webhooks! — you build these) → attacker points it at `http://169.254.169.254/` (AWS metadata; steals IAM credentials) or internal services. Defense: allowlist destinations, resolve-then-validate IPs (block private ranges), egress firewall, and on AWS **IMDSv2** (session-token metadata access) — name it, it's precisely the "security principles" the AWS interviewer wanted.

**Secrets in code:** the failure ladder is: hardcoded in source → in git history forever (rotate, don't just delete) → in env vars (better; still leaks via `/proc`, crash dumps, `printenv` in CI logs) → **secrets manager** (AWS Secrets Manager / Parameter Store, Vault): rotation, audit, IAM-scoped access. Detection: `gitleaks` / `trufflehog` in CI. You'll connect this to IAM roles in Day 45.

**Supply chain:** pin with lock files (`uv.lock`/`poetry.lock` — hashes included), `pip-audit` in CI, Dependabot/Renovate, watch for typosquats (`requets`). One sentence on CI: pin GitHub Actions to SHAs, not tags — tags move (ties into `tooling/12`).

---

## 5. Python-specific security checklist (the "senior Python" differentiators)

1. `pickle`/`yaml.load`/`eval` — never on untrusted input (RCE).
2. `subprocess` with `shell=True` + interpolation — command injection.
3. `assert` for validation — **stripped under `python -O`**; use real raises.
4. Comparing secrets with `==` — timing side-channel; use `hmac.compare_digest` (this is how you verify webhook signatures at Bold — say so; Day 45 has the full signing scheme).
5. `random` for tokens — predictable (Mersenne Twister); use `secrets.token_urlsafe`.
6. Hashing passwords with `hashlib.sha256` — too fast; use Argon2id/bcrypt (Day 44 §2).
7. `tarfile.extractall` on untrusted archives — path traversal ("zip slip"); use `filter="data"` (3.12+).
8. Logging request bodies wholesale — tokens and PII end up in CloudWatch; scrub/structure logs.
9. `DEBUG=True` / tracebacks to users — information disclosure.
10. Unvalidated redirects (`next=` param) — open redirect for phishing.

---

## 6. How to answer the open security question

**"How do you secure a web application?"** — answer in layers, edge to data, ~90 seconds: edge (TLS everywhere, WAF, rate limiting) → authn (strong hashing, MFA, lockouts — Day 44) → authz (every object access checked server-side; deny by default) → input (validate at the boundary with pydantic; parameterize SQL; encode output) → data (encrypt in transit and at rest, KMS-managed keys, secrets manager) → dependencies & pipeline (lock files, scanning, least-privilege CI) → operations (audit logs, alerting, patching cadence, incident runbook). Close with: "and the design-level habit: least privilege and deny-by-default everywhere — most breaches chain several small misconfigurations rather than one exotic bug."

---

## 7. Self-check

1. Sweep the OWASP Top 10:2025 from memory with one example each (60 seconds). What changed from 2021?
2. Why exactly does parameterization stop SQLi where escaping might not?
3. Where does SQLi come back *inside* an ORM codebase? And why can't `ORDER BY` be parameterized?
4. XSS vs CSRF — whose trust is exploited in each, and what's the matching defense?
5. What makes `SameSite=Lax` such an effective CSRF mitigation? What's the header-based-JWT argument?
6. Your webhook receiver fetches customer-supplied URLs. Name the attack and four mitigations, including the AWS-specific one.
7. Why is `pickle.loads` on untrusted data RCE? What do you use instead?
8. Five items from the Python checklist, with the *why* for each.
9. What's wrong with `token == expected`? With `random` for OTPs? With `assert` for validation?
10. Deliver the layered "secure a web app" answer in 90 seconds, out loud.
11. What is BOLA, why is it #1 on the API list, and what makes the fix structural?
12. Give an example of "failing open" (A10:2025) in Python code.

**Q: "Have you dealt with security in your own work?"**
→ "Payments at Bold made it unavoidable: webhook signature verification with constant-time comparison, idempotency keys so replayed requests can't double-charge, least-privilege IAM between Lambdas, and never logging card data or tokens — PCI scope shapes what the logs may contain. The habit I've internalized is trust-boundary thinking: every place data crosses from user-controlled to system-controlled — request bodies, webhook payloads, file uploads, even queue messages — gets validated at that boundary, because downstream code will assume it's clean."
