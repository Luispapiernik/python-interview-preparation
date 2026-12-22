# Day 43 — Web Security: OWASP Top 10, Injection & the Python Attack Surface

> **Security questions at senior level are trade-off questions in disguise.** Nobody expects you to be a pentester. They expect you to *not build the vulnerability*, to name the defense-in-depth layers, and — because you build payment systems at Bold — to speak about security with the seriousness of someone whose bugs move money.

**How this chapter works.** Each weakness follows the same five steps: a vulnerable piece of Python, a harmless demonstration on your own machine, the fix, how to test for it, and how to detect attempts in production. Every demo is one file that runs with the standard library (the template demo also needs `jinja2`). The functions stand for the body of a web endpoint: in FastAPI or Django, the framework would parse the request and call the same code.

⚠️ Run these demos only against code you wrote, on your own machine.

**Words used everywhere below:**

- A **vulnerability** is a weakness in your system. A **threat** is somebody or something that could use it.
- A **trust boundary** is a line where data passes from something you do not control to something that believes it. Request bodies, headers, webhook payloads, uploaded files and queue messages all cross one.
- **Least privilege** means that each user, service and key has only the rights it needs. When it is stolen, the damage stays small. That possible damage is the **blast radius**.
- **Defense in depth** means several independent layers, so that one mistake is not enough for a breach.
- **Fail closed** means that when a check cannot be completed, the answer is "no". **Fail open** means the answer is "yes".
- **Deny by default** means that everything is forbidden until a rule allows it.

---

## 1. OWASP Top 10 (2025) — the map, with Python examples

### 1.1 What the list is, and what it is not

A team that has never thought about security needs a place to start. The **Open Worldwide Application Security Project (OWASP)**, a non-profit foundation, publishes one: the ten categories of web application risk that matter most, based on test data from many organisations plus a survey of practitioners. It is an awareness document. It is not a checklist that proves an application is secure. For that, OWASP has a longer document, the **Application Security Verification Standard (ASVS)**, which lists testable requirements.

Each category groups several weaknesses from the **Common Weakness Enumeration (CWE)**, a public catalogue of bug types. You will see CWE numbers in scanner reports: CWE-89 is SQL injection, CWE-79 is cross-site scripting. A related acronym is **CVE** (Common Vulnerabilities and Exposures): a CWE is a *type* of bug, a CVE is *one specific bug in one specific product*.

The current edition is **OWASP Top 10:2025** (announced November 2025, replacing the 2021 list). Many interviewers still think in the 2021 names, so know both.

### 1.2 The ten categories

| # | Category (2025) | One-line Python-flavoured example |
|---|---|---|
| A01 | **Broken Access Control** — now also includes **SSRF** | `GET /payments/123` checks *who you are* but not whether payment 123 is *yours*; the server fetches a URL chosen by a user and reaches an internal address |
| A02 | **Security Misconfiguration** | `DEBUG=True` in production, default credentials, a public S3 bucket, CORS that trusts every origin |
| A03 | **Software Supply Chain Failures** | unpinned or typosquatted packages, no vulnerability audit, CI using actions by a movable tag |
| A04 | **Cryptographic Failures** | passwords stored as SHA-256, secrets in git, TLS verification disabled (`verify=False`) |
| A05 | **Injection** (including XSS) | f-string SQL, `subprocess.run(..., shell=True)`, unescaped HTML |
| A06 | **Insecure Design** | no limit on one-time-code attempts; a refund flow without a maximum amount |
| A07 | **Authentication Failures** | no rate limit on login, session fixation, missing multi-factor authentication |
| A08 | **Software or Data Integrity Failures** | `pickle.loads` on untrusted data, webhooks accepted without a signature |
| A09 | **Security Logging & Alerting Failures** | no audit trail, or nobody alerted by it; or the opposite: tokens and personal data *in* the logs |
| A10 | **Mishandling of Exceptional Conditions** | an error handler that grants access; stack traces returned to users |

Some of these terms need a sentence:

- **CORS (Cross-Origin Resource Sharing)** is a set of response headers that tell a browser which *other* websites may read your API's responses. By default, none may. The dangerous configuration copies whatever `Origin` header arrives into `Access-Control-Allow-Origin` and also sends `Access-Control-Allow-Credentials: true`. Then any website can read data with the visitor's cookies. The literal pair `*` plus credentials is refused by browsers, which is why people reach for the "copy the origin" mistake. Keep an explicit list of allowed origins.
- **Insecure design** is different from a coding bug. The code does exactly what the specification says, and the specification forgot the attacker. If a password reset uses a six-digit code and nothing limits attempts, all 1,000,000 codes can be tried. Perfect code does not help. The missing control is a limit, such as five attempts per code.
- **Session fixation** happens when the application keeps the same session identifier before and after login. Someone who planted an identifier in the victim's browser then shares the logged-in session. The fix is to issue a new identifier at login (`week7_security_design/02_authn_authz.md` §3).
- **Typosquatting** is publishing a malicious package with a name close to a popular one, such as `requets`.

### 1.3 What changed from 2021

- **Server-Side Request Forgery (SSRF)**, the 2021 number ten, was folded into Broken Access Control. §4 explains it.
- Security Misconfiguration rose from fifth to second place.
- "Vulnerable and Outdated Components" grew into **Software Supply Chain Failures**. The old name covered libraries with known bugs. The new one also covers the build system and the distribution channel.
- Cryptographic Failures, Injection and Insecure Design each moved down two places.
- **Mishandling of Exceptional Conditions** is new. It is the category closest to a backend engineer's daily work, so it is worth a demonstration.

### 1.4 Failing open: the new category in fifteen lines

**The situation.** The refund endpoint asks a policy service whether the user may refund. One evening the policy service times out. A developer once wrote "do not block users because of an outage".

```python
import logging


class PolicyServiceDown(Exception):
    pass


def policy_allows(user: str, action: str) -> bool:
    raise PolicyServiceDown("connect timeout after 200 ms")


def can_refund_v1(user: str) -> bool:
    try:
        return policy_allows(user, "refund")
    except Exception:
        return True                       # "do not block users because of an outage"


def can_refund_v2(user: str) -> bool:
    try:
        return policy_allows(user, "refund")
    except PolicyServiceDown:
        logging.warning("authz_unavailable user=%s action=refund decision=deny", user)
        return False


print("v1 during the outage:", can_refund_v1("mallory"))
print("v2 during the outage:", can_refund_v2("mallory"))
```

```text
v1 during the outage: True
v2 during the outage: False
WARNING:root:authz_unavailable user=mallory action=refund decision=deny
```

Version 1 has two mistakes. It returns `True` on error, so everybody can refund during an outage. It also catches `Exception`, so a typo inside `policy_allows` would grant access too, silently and forever. Version 2 catches only the error it understands, denies, and leaves a trace.

**Is failing closed always right?** For permission checks and signature checks, yes. For a protective extra such as rate limiting, it is a business decision: if Redis is down, do you refuse all payments or accept them without a limit? A common answer is to fail open for ordinary reads, with an alert, and to fall back to a small in-process limit for login and money movement. Say the trade-off aloud, because the interviewer wants to hear that you noticed it.

**Test:** for every dependency of an authorization decision, write one test in which it raises, and assert that the answer is "denied". **Detect:** count `authz_unavailable` events and alert on any increase.

### The API list — where BOLA lives

The Top 10 covers all web applications. For APIs, OWASP keeps a separate **API Security Top 10 (2023)**. Its first entry is **API1 Broken Object Level Authorization (BOLA)**: the endpoint authenticates the caller, but never checks that *this* caller may access *this* object. The older name for the same bug is **IDOR** (Insecure Direct Object Reference).

BOLA is so common because nothing looks wrong. The login works, the tests pass, and each developer must remember an extra condition in each query.

```python
import sqlite3
from dataclasses import dataclass

db = sqlite3.connect(":memory:")
db.executescript("""
CREATE TABLE payments (id INTEGER PRIMARY KEY, merchant_id TEXT, amount_cents INTEGER);
INSERT INTO payments VALUES (1,'acme',5000), (2,'globex',9900), (3,'acme',120), (4,'globex',75000);
""")


@dataclass(frozen=True)
class Caller:
    merchant_id: str          # filled in by the authentication layer, never by the client


def get_payment_v1(caller: Caller, payment_id: int) -> tuple[int, dict[str, object] | None]:
    row = db.execute("SELECT id, merchant_id, amount_cents FROM payments WHERE id = ?",
                     (payment_id,)).fetchone()
    if row is None:
        return 404, None
    return 200, {"id": row[0], "merchant": row[1], "amount_cents": row[2]}


def get_payment_v2(caller: Caller, payment_id: int) -> tuple[int, dict[str, object] | None]:
    row = db.execute("SELECT id, merchant_id, amount_cents FROM payments"
                     " WHERE id = ? AND merchant_id = ?",
                     (payment_id, caller.merchant_id)).fetchone()
    if row is None:
        return 404, None      # same answer for "does not exist" and "belongs to someone else"
    return 200, {"id": row[0], "merchant": row[1], "amount_cents": row[2]}


acme = Caller("acme")
for handler in (get_payment_v1, get_payment_v2):
    print(handler.__name__, [(i, handler(acme, i)[0]) for i in range(1, 6)])
```

```text
get_payment_v1 [(1, 200), (2, 200), (3, 200), (4, 200), (5, 404)]
get_payment_v2 [(1, 200), (2, 404), (3, 200), (4, 404), (5, 404)]
```

Each pair is a payment id and the HTTP status. Acme owns payments 1 and 3. In version 1 it also reads 2 and 4, which belong to Globex. The `caller` argument is never used, and that is the whole bug.

**Why 404 and not 403?** A 403 says "this exists, but not for you". An attacker who counts 403 answers learns which ids are real. With 404 for both cases, there is nothing to learn.

**Are random ids (UUIDs) a fix?** No. They make guessing impractical, which is a useful extra layer. But ids leak through logs, shared links and support emails, and a leaked id must still not grant access.

**The fix is structural, not a check you remember to add.** Put the tenant condition where every query passes: a repository class that requires a `merchant_id` to be created, a default Django manager, or PostgreSQL row-level security. `week7_security_design/02_authn_authz.md` §5 builds this in full.

**Test:** create the same kind of object for tenants A and B. Loop over every route that contains an id, call it with A's credentials and B's id, and assert 404. Generate the list of routes from the framework's router, so a new endpoint is covered on the day it is added. Drill D7.2 in `practice/U07_security_design.md` does this against a running server.

**Detect:** one key that receives many 404 answers over many different ids is walking through your identifiers. Alert on the number of *distinct* ids refused per caller and per minute.

### 1.5 Four more entries of the API list

| Entry | The problem | The control |
|---|---|---|
| **API3 Broken Object Property Level Authorization** | The object is yours, but one *field* should not be readable or writable | Separate input and output schemas with only the allowed fields |
| **API4 Unrestricted Resource Consumption** | `?limit=1000000`, huge uploads, unlimited requests | Maximum page size, body size, timeouts, rate limits |
| **API5 Broken Function Level Authorization** | A merchant calls an administrator endpoint | Deny by default on every route; a permission declared per route |
| **API6 Unrestricted Access to Sensitive Business Flows** | A script creates thousands of accounts or refunds, each call valid by itself | Limits per account and per business action, anomaly alerts |

API3 has a famous form called **mass assignment**: the code copies every field of the request body into the object.

```python
from dataclasses import dataclass


@dataclass
class Merchant:
    name: str
    webhook_url: str
    fee_bps: int = 150           # 1.50 %, set by our staff only


EDITABLE = {"name", "webhook_url"}


def patch_v1(m: Merchant, body: dict[str, object]) -> None:
    for field, value in body.items():
        setattr(m, field, value)


def patch_v2(m: Merchant, body: dict[str, object]) -> None:
    unknown = body.keys() - EDITABLE
    if unknown:
        raise ValueError(f"not editable: {sorted(unknown)}")      # the API returns 422
    for field, value in body.items():
        setattr(m, field, value)


shop = Merchant("Acme", "https://acme.example/hook")
patch_v1(shop, {"name": "Acme AG", "fee_bps": 0})
print("v1:", shop)
try:
    patch_v2(shop, {"fee_bps": 0})
except ValueError as exc:
    print("v2:", exc)
```

```text
v1: Merchant(name='Acme AG', webhook_url='https://acme.example/hook', fee_bps=0)
v2: not editable: ['fee_bps']
```

In version 1 the merchant set its own fee to zero. In version 2 only named fields pass. With Pydantic, the same rule is an input model that has only `name` and `webhook_url`, plus `model_config = ConfigDict(extra="forbid")`, which rejects unknown fields. In Django REST Framework it is an explicit `fields = [...]` list, never `"__all__"`.

### 1.6 The section in one minute

The OWASP Top 10:2025 is an awareness list: access control (with SSRF inside), misconfiguration, supply chain, cryptography, injection, insecure design, authentication, integrity, logging and alerting, exceptional conditions. The news against 2021 is supply chain and "exceptional conditions", which includes failing open. For APIs the first entry of the separate API list is BOLA: authenticated, but not checked for *this* object. Fix it structurally by scoping every query by tenant, answer 404, and test every route with another tenant's ids.

**Memorize the names and one example each.** Being able to sweep the list in 60 seconds is the interview move. Then go deep on whichever one they pick.

---

## 2. Injection — go deepest here

### 2.1 The mechanism in one sentence

**Injection** happens when a program builds a *command* by gluing strings together, and one of the strings comes from a user. The receiving program (a database, a shell, a browser) cannot see which part you wrote and which part the user wrote. It parses the whole text. User **data becomes code**.

SQL is the classic case, but the same mistake exists for shell commands, HTML, templates and serialized objects.

### 2.2 SQL injection, demonstrated

The endpoint lists the payments of one merchant. Version 1 uses an f-string, version 2 uses a bound parameter.

```python
import sqlite3

db = sqlite3.connect(":memory:")
db.executescript("""
CREATE TABLE payments (id INTEGER, merchant TEXT, amount_cents INTEGER);
INSERT INTO payments VALUES (1,'acme',5000), (2,'globex',9900), (3,'initech',120);
CREATE TABLE api_keys (merchant TEXT, key_hash TEXT);
INSERT INTO api_keys VALUES ('globex','demo-hash-1');
""")


def list_v1(merchant: str) -> list[tuple[object, ...]]:
    sql = f"SELECT id, merchant, amount_cents FROM payments WHERE merchant = '{merchant}'"
    print("   SQL:", sql)
    return db.execute(sql).fetchall()


def list_v2(merchant: str) -> list[tuple[object, ...]]:
    sql = "SELECT id, merchant, amount_cents FROM payments WHERE merchant = ?"
    return db.execute(sql, (merchant,)).fetchall()


inputs = ["acme", "x' OR '1'='1", "x' UNION SELECT 0, merchant, key_hash FROM api_keys --"]
for value in inputs:
    print("input:", value)
    print("   v1:", list_v1(value))
    print("   v2:", list_v2(value))
```

```text
input: acme
   SQL: SELECT id, merchant, amount_cents FROM payments WHERE merchant = 'acme'
   v1: [(1, 'acme', 5000)]
   v2: [(1, 'acme', 5000)]
input: x' OR '1'='1
   SQL: SELECT id, merchant, amount_cents FROM payments WHERE merchant = 'x' OR '1'='1'
   v1: [(1, 'acme', 5000), (2, 'globex', 9900), (3, 'initech', 120)]
   v2: []
input: x' UNION SELECT 0, merchant, key_hash FROM api_keys --
   SQL: SELECT id, merchant, amount_cents FROM payments WHERE merchant = 'x' UNION SELECT 0, merchant, key_hash FROM api_keys --'
   v1: [(0, 'globex', 'demo-hash-1')]
   v2: []
```

Read the printed SQL, because it shows the whole problem:

1. With `acme`, both versions agree. Normal tests pass, so nobody notices the bug.
2. In the second input, the quote after `x` *closes* the string that the developer opened. The rest, `OR '1'='1'`, is now part of the condition. It is always true, so every merchant's rows come back.
3. In the third input, `UNION SELECT` appends the result of a second query. It reads a table that this endpoint has nothing to do with. The `--` starts a comment, which hides the leftover quote.
4. Version 2 returns nothing for both. It searched for a merchant whose name is literally `x' OR '1'='1`. No such merchant exists.

### 2.3 Why parameters work, and why escaping is weaker

With a bound parameter, the SQL text contains only a placeholder. The database parses that text first and fixes the structure of the query: one `SELECT`, one table, one comparison. The value arrives separately and is placed into the comparison after parsing. It is never read as SQL, so no character in it can be special.

**Escaping** is the other approach: keep building one string, but put a protective character before each dangerous one. It depends on knowing every dangerous character for this database, this character encoding and this position in the query. That is why it has a history of bypasses.

One precision, because interviewers sometimes ask. Drivers differ in *how* they send parameters. `sqlite3`, `asyncpg` and psycopg 3 send the value separately from the text. The older `psycopg2` builds the final string on the client, with escaping that is tested and aware of the types. Both are safe to use, and your code looks the same. The rule for you is: hand the value to the driver, and never build the string yourself.

⚠️ Placeholders differ by driver: `?` in `sqlite3`, `%s` in psycopg, `$1` in asyncpg. With psycopg, `cur.execute("... WHERE name = %s", (name,))` is safe and `cur.execute("... WHERE name = '%s'" % name)` is not. They look almost the same. The difference is the comma against the percent operator: in the second, Python formats the string before the driver sees it.

### 2.4 Where it comes back inside an ORM codebase

An ORM (Object-Relational Mapper, a library that turns Python expressions into SQL) binds parameters for you. `Payment.objects.filter(merchant=name)` in Django and `select(Payment).where(Payment.merchant == name)` in SQLAlchemy are safe.

The injection reappears where you leave the ORM's language and write SQL text:

| Escape hatch | Unsafe | Safe |
|---|---|---|
| Django `raw()` | `raw(f"... name = '{n}'")` | `raw("... name = %s", [n])` |
| Django `RawSQL`, `extra()` | interpolated text | the `params` argument |
| SQLAlchemy `text()` | `text(f"... = '{n}'")` | `text("... = :n")` with `{"n": n}` |

The ORM's guarantee ends where you write SQL text yourself.

### 2.5 Identifiers cannot be parameters

A parameter stands for a *value*. A table name, a column name or the word `DESC` is part of the *structure*, and the structure must be known when the database parses the query. So `ORDER BY ?` does not sort by the column you pass. It sorts by a constant text, which has no effect.

People discover this, and fall back to an f-string. The fix is an **allow-list**: a dictionary from the names your API accepts to the column names you wrote yourself.

```python
SORTABLE: dict[str, str] = {"date": "created_at", "amount": "amount_cents"}


def order_clause(sort: str, direction: str) -> str:
    column = SORTABLE.get(sort)
    if column is None or direction not in ("asc", "desc"):
        raise ValueError("unsupported sort")            # the API returns 400
    return f"ORDER BY {column} {direction.upper()}"


print(order_clause("amount", "desc"))
try:
    order_clause("(SELECT 1)", "asc")
except ValueError as exc:
    print("rejected:", exc)
```

```text
ORDER BY amount_cents DESC
rejected: unsupported sort
```

The f-string is safe here, because only text from your own dictionary can reach it.

### 2.6 Command injection

A shell (`/bin/sh`) is another parser. With `shell=True`, Python gives it one string, and the shell looks for its own syntax: `;`, `|`, `$( )`, `>`.

```python
import subprocess


def label_v1(filename: str) -> str:
    done = subprocess.run(f"echo converting {filename}", shell=True, capture_output=True, text=True)
    return done.stdout


def label_v2(filename: str) -> str:
    done = subprocess.run(["echo", "converting", filename], capture_output=True, text=True)
    return done.stdout


name = "logo.png; echo SECOND COMMAND RAN"
print("v1:", label_v1(name).splitlines())
print("v2:", label_v2(name).splitlines())
```

```text
v1: ['converting logo.png', 'SECOND COMMAND RAN']
v2: ['converting logo.png; echo SECOND COMMAND RAN']
```

In version 1 the `;` ended the first command and started a second one, with the rights of your web process. In version 2 there is no shell. The operating system receives a list of arguments, and the whole file name is one argument.

The list form leaves one gap: a file name that begins with `-` can be read as an *option* by the program. Two defenses: generate the file name yourself (`f"{uuid4()}.png"`), or put `--` before user values if the program supports it, which means "no more options after this".

### 2.7 Unsafe deserialization

**Deserialization** turns bytes back into objects. `pickle` can rebuild almost any Python object, and to do so it is allowed to call functions that are *named inside the bytes*. An object chooses that function in its `__reduce__` method. The demo picks a harmless one, `print`:

```python
import json
import pickle


class NotReallyAnOrder:
    def __reduce__(self) -> tuple[object, tuple[str]]:
        return print, ("   this line was printed by pickle.loads itself",)


blob = pickle.dumps(NotReallyAnOrder())
print("loading the pickle:")
result = pickle.loads(blob)
print("result:", result)

try:
    json.loads(blob)
except ValueError as exc:
    print("json refuses it:", type(exc).__name__)
```

```text
loading the pickle:
   this line was printed by pickle.loads itself
result: None
json refuses it: UnicodeDecodeError
```

`loads` ran a function chosen by whoever wrote the bytes. It could have been any callable, so loading an untrusted pickle is **remote code execution (RCE)**: someone else's code runs in your process. Checking the type of the result afterwards is too late, because the code has already run.

**The fix:** untrusted input is JSON plus schema validation (Pydantic, for example). JSON can only produce dictionaries, lists, strings, numbers, booleans and null. If you must exchange pickles between your own services, sign them with a MAC and verify the signature *before* loading (`week7_security_design/03_secrets_crypto_cloud.md` §1).

Three relatives of the same bug:

- `yaml.load(text, Loader=yaml.UnsafeLoader)` can build arbitrary Python objects. Use `yaml.safe_load(text)`, which raises a `ConstructorError` for such tags.
- `eval` and `exec` on user input. `ast.literal_eval` accepts only literals, but large nested input can still exhaust memory, so prefer JSON.
- Machine-learning model files and cached objects are often pickles inside. Treat a downloaded model as code.

### 2.8 Test and detect

**Test**

1. Unit tests: send a value with a quote (`O'Brien`) and assert the correct result, not an error. Send the `OR '1'='1` input and assert zero rows.
2. Static analysis: `ruff check --select S .` runs Ruff's security rules (from the Bandit project). `S608` flags SQL built from strings, `S602` flags `shell=True`, `S301` flags `pickle`. Run it in CI, so the review does not depend on attention.
3. Drill D7.1 repeats the attack on a real PostgreSQL endpoint.

**Detect**

- A rise in SQL syntax errors in the database log. In a healthy application there are none, so each one is a bug or a probe.
- Alerts from a **web application firewall (WAF)**, a filter in front of the application that matches known attack patterns. It is a useful sensor and a weak wall, because patterns can be avoided.
- Child processes started by a web worker that normally starts none.

**Limit the damage.** Give the web application its own database user with only `SELECT`, `INSERT` and `UPDATE` on its tables. It never needs `DROP`, and it does not need to read tables of other modules. In the demo, that alone would have blocked the read of `api_keys`.

### 2.9 The section in one minute

The vulnerability is string concatenation across a trust boundary: user data becomes query code. Bound parameters fix it because the value is never parsed as SQL. ORMs bind by default, until `raw()` or `text()` with interpolation. Identifiers cannot be parameters, so use an allow-list. For commands, pass a list and no shell. For objects, never `pickle.loads` untrusted bytes: use JSON plus a schema. Then add layers: a least-privilege database user, input validation of *meaning* (an amount is positive, a currency is one of ISO 4217), static analysis in CI, and alerts on SQL syntax errors.

---

## 3. XSS & CSRF — the browser pair (know the contrast)

### 3.1 Two facts about browsers

Both attacks in this section use the browser of a victim who is logged in. Two facts explain them.

**Fact 1: the same-origin policy.** An **origin** is scheme + host + port, for example `https://shop.example:443`. JavaScript running in a page of one origin may freely read and change pages and responses of that origin. It may not read responses from other origins, unless they allow it with CORS (§1.2). So it matters a great deal *which origin a script runs in*.

**Fact 2: cookies are attached automatically.** A **cookie** is a small value that the server sets with `Set-Cookie`. The browser then adds it to requests to that server. The session identifier usually lives there. By default the browser decides by *where the request goes*, not by *who caused it*.

XSS abuses fact 1. CSRF abuses fact 2.

### 3.2 Cross-Site Scripting (XSS): a script in the wrong origin

**The situation.** A merchant dashboard shows customer comments. One customer writes HTML instead of text. If the server inserts it as is, every employee who opens the page runs that customer's script, *in the origin of the dashboard*. The script can read the page and call the API as the employee.

Three variants differ in how the text arrives:

- **Stored:** it is saved in the database and served to everybody who opens the page.
- **Reflected:** it comes in the request, such as a search term, and is echoed in the response. The victim must open a prepared link.
- **DOM-based:** the server is not involved. JavaScript in the page takes a value, for example from the URL, and writes it with `innerHTML`.

The demo renders a template with Jinja2, the template engine used by Flask and FastAPI projects. It only prints text.

```python
from jinja2 import Environment

comment = "<script>alert('demo')</script>"
template = "<p>{{ comment }}</p>"

unsafe = Environment(autoescape=False)
safe = Environment(autoescape=True)
print("autoescape off:", unsafe.from_string(template).render(comment=comment))
print("autoescape on: ", safe.from_string(template).render(comment=comment))
print("on, with |safe:", safe.from_string("<p>{{ comment|safe }}</p>").render(comment=comment))
print("href:          ", safe.from_string('<a href="{{ url }}">site</a>').render(url="javascript:alert('demo')"))
```

```text
autoescape off: <p><script>alert('demo')</script></p>
autoescape on:  <p>&lt;script&gt;alert(&#39;demo&#39;)&lt;/script&gt;</p>
on, with |safe: <p><script>alert('demo')</script></p>
href:           <a href="javascript:alert(&#39;demo&#39;)">site</a>
```

1. With **autoescape** off, the browser would receive a real `<script>` element.
2. With autoescape on, `<` became `&lt;`. The browser *displays* a less-than sign and starts no element. This is **output encoding**: the text keeps its meaning as text.
3. The filter `|safe`, and `mark_safe` in Django, says "do not encode this". That is where XSS returns in a protected project.
4. The last line is encoded and still dangerous. HTML encoding protects the *HTML text* context. In a link, the browser interprets the value as a URL, and `javascript:` is a URL scheme that runs code. For URLs, check that the scheme is `https`.

Point 4 is what **context-aware** means: HTML text, attribute, URL, JavaScript and CSS each need their own encoding. The practical rule is to place user data only in HTML text and in quoted attributes. To pass data to JavaScript, use a JSON response, or the `json_script` filter in Django.

⚠️ `jinja2.Environment()` has autoescape **off** by default. Flask, Django, and Starlette's `Jinja2Templates` (used by FastAPI) enable it for HTML templates. Check it if you create the environment yourself.

**Further layers:**

- **Content-Security-Policy (CSP)** is a response header that tells the browser which scripts may run. `script-src 'self'` allows only files from your own origin, so an injected inline script is refused even if encoding failed. For inline scripts you need, add a **nonce**: a random value per response that must be present both in the header and in the script tag. Django has included CSP support since version 6.0.
- **`HttpOnly`** on the session cookie means that JavaScript cannot read it. The script can still send requests from the page, so this limits theft and does not stop XSS.
- If users may write rich text, clean it on the server with an allow-list **sanitizer** such as `nh3`, which keeps only the tags you name.

**Test:** save `<b>x</b>` in every text field, and assert that the page contains `&lt;b&gt;x`. Search the code for `|safe`, `mark_safe`, `innerHTML` and `dangerouslySetInnerHTML`, and ask for a reason for each. **Detect:** configure the `report-to` directive of CSP, so that browsers send you a report for each blocked script. Start with the header `Content-Security-Policy-Report-Only`, which reports without blocking. Fix your own pages, then enforce.

### 3.3 Cross-Site Request Forgery (CSRF): a request the user did not intend

**The situation.** Ana is logged in to `https://bank.example`. In another tab she opens a page that contains this form, which submits itself:

```html
<form method="post" action="https://bank.example/transfer">
  <input type="hidden" name="to" value="someone-else">
  <input type="hidden" name="amount" value="100">
</form>
<script>document.forms[0].submit()</script>
```

```text
other site            Ana's browser                      bank.example
    |  page with form      |                                  |
    |--------------------->|                                  |
    |                      | POST /transfer                   |
    |                      | Cookie: session=<Ana's session>  |  <- attached by fact 2
    |                      |--------------------------------->|
    |                      |                                  | valid session: transfer done
```

The other site never saw the cookie and cannot read the answer. It does not need to: the state change already happened. The bank confused "the request carries Ana's cookie" with "Ana wanted this".

**The defenses, in the order you should add them:**

1. **Never change state on `GET`.** Links, images and prefetching all send `GET`.
2. **`SameSite` on the cookie.** It tells the browser when to attach the cookie to a request that comes from *another site*. `Strict`: never. `Lax`: only when the user navigates to your page with a safe method, for example by clicking a link. `None`: always, and it requires `Secure`. With `Lax`, the form above arrives without a cookie, so the bank sees an anonymous request. Chromium-based browsers treat a missing attribute as `Lax`. Not every browser does, so set it yourself.
3. **A CSRF token**, also called the synchronizer pattern. The server puts a secret value, tied to the session, into its own forms, and demands it back on every state-changing request. The other site cannot read your pages (fact 1), so it cannot know the value. Django does this with `CsrfViewMiddleware`.
4. **Check who started the request.** Modern browsers send `Sec-Fetch-Site`, with the value `same-origin`, `same-site`, `cross-site`, or `none` for something the user typed or opened from a bookmark. JavaScript cannot forge it. The older `Origin` header serves the same purpose.

Why is `SameSite` not enough alone? "Site" is broader than "origin": it is the registrable domain, so `blog.bank.example` and `bank.example` are the same site. A weak subdomain can therefore still send cookies. Old browsers also ignore the attribute.

This check combines 1, 3 and 4:

```python
import hashlib
import hmac
import secrets

SERVER_KEY = secrets.token_bytes(32)
SAFE_METHODS = {"GET", "HEAD", "OPTIONS"}


def csrf_token(session_id: str) -> str:
    return hmac.new(SERVER_KEY, b"csrf:" + session_id.encode(), hashlib.sha256).hexdigest()


def allowed(method: str, session_id: str, form_token: str | None, fetch_site: str | None) -> bool:
    if method in SAFE_METHODS:
        return True
    if fetch_site is not None and fetch_site not in ("same-origin", "none"):
        return False                                  # the browser says: another site started this
    return form_token is not None and hmac.compare_digest(form_token, csrf_token(session_id))


sid = "session-of-the-victim"
print("own form:", allowed("POST", sid, csrf_token(sid), "same-origin"))
print("cross-site form:", allowed("POST", sid, None, "cross-site"))
print("old browser, no token:", allowed("POST", sid, None, None))
print("token of another session:", allowed("POST", sid, csrf_token("other"), "same-origin"))
```

```text
own form: True
cross-site form: False
old browser, no token: False
token of another session: False
```

The token is an **HMAC**, a keyed fingerprint of the session id. Only the holder of `SERVER_KEY` can compute it, and the server does not need to store it. The HMAC and `compare_digest` are explained in `week7_security_design/03_secrets_crypto_cloud.md` §1.

**Test:** for each state-changing route, send a request with a valid session and without a token, and assert 403. In Django use `Client(enforce_csrf_checks=True)`, because the normal test client disables the check. **Detect:** count CSRF rejections per route. A sudden rise after a deployment is usually your own broken form. A steady stream with foreign `Origin` values is an attempt.

### 3.4 Do token APIs need CSRF protection?

CSRF needs a credential that the browser attaches by itself. An `Authorization: Bearer …` header is added by your JavaScript, and another site's page cannot do that for your origin. So an API that accepts *only* that header is largely immune to CSRF. As soon as it also accepts the token in a cookie, the risk is back.

The price is that JavaScript must hold the token, and XSS can then read it. `week7_security_design/02_authn_authz.md` §3 weighs the two.

Does XSS defeat CSRF tokens? Yes. A script in your own origin can read the token from the page. XSS is the more serious bug, so fix it first.

### 3.5 The section in one minute

**The contrast sentence (rehearse):** "XSS exploits the *user's trust in the site*: an injected script runs in the site's origin. CSRF exploits the *site's trust in the browser*: the cookie that is attached automatically. That's why the XSS defense is output encoding, plus CSP and `HttpOnly`, and the CSRF defense is proving that the request came from your own pages: `SameSite` cookies, CSRF tokens, `Origin` or `Sec-Fetch-Site` checks, and no state changes on GET. A token API that uses `Authorization` headers instead of cookies is largely CSRF-immune, because nothing is attached automatically."

---

## 4. SSRF, secrets hygiene & supply chain — the cloud-era three

### 4.1 Server-Side Request Forgery (SSRF)

**The situation.** Merchants register a webhook URL, and your server sends events to it. (A **webhook** is an HTTP request that your system sends to a customer's system when something happens.) So a customer chooses where your server connects. Your server stands inside your network, where it can reach things the customer cannot: databases, admin panels, and the cloud metadata service.

The **metadata service** is a small HTTP server at the address `169.254.169.254`, reachable only from inside a cloud machine. On AWS EC2 it hands the machine its temporary credentials. If your server can be made to read that address and to show the answer, the customer holds your server's cloud identity. That is why SSRF is a cloud-era problem.

The demo starts a small "internal" server on your own machine. Version 1 fetches any URL. Version 2 checks first.

```python
import http.client
import ipaddress
import socket
import ssl
import threading
import urllib.request
from http.server import BaseHTTPRequestHandler, HTTPServer
from urllib.parse import urlsplit


class InternalAdmin(BaseHTTPRequestHandler):          # stands for a service only reachable from inside
    def do_GET(self) -> None:
        self.send_response(200)
        self.end_headers()
        self.wfile.write(b"internal: feature flags and hostnames")

    def log_message(self, *args: object) -> None:
        pass


def fetch_v1(url: str) -> bytes:
    return urllib.request.urlopen(url, timeout=3).read()


class UnsafeUrl(ValueError):
    pass


def resolve_public(url: str) -> tuple[str, str, str]:
    """Return (hostname, validated IP, path) or raise UnsafeUrl."""
    parts = urlsplit(url)
    if parts.scheme != "https" or parts.port not in (None, 443):
        raise UnsafeUrl("only https on port 443")
    if parts.username is not None or not parts.hostname:
        raise UnsafeUrl("credentials or missing host in the URL")
    infos = socket.getaddrinfo(parts.hostname, 443, type=socket.SOCK_STREAM)
    addresses = {str(info[4][0]) for info in infos}
    for address in addresses:
        ip = ipaddress.ip_address(address)
        if not ip.is_global or ip.is_multicast:
            raise UnsafeUrl(f"{parts.hostname} resolves to non-public address {ip}")
    path = (parts.path or "/") + (f"?{parts.query}" if parts.query else "")
    return parts.hostname, sorted(addresses)[0], path


class PinnedConnection(http.client.HTTPSConnection):
    """Connects to the IP we validated, but checks the certificate for the hostname."""

    def __init__(self, host: str, ip: str) -> None:
        super().__init__(host, 443, timeout=3)
        self._ip = ip
        self._tls = ssl.create_default_context()

    def connect(self) -> None:
        raw = socket.create_connection((self._ip, 443), timeout=3)
        self.sock = self._tls.wrap_socket(raw, server_hostname=self.host)


def fetch_v2(url: str, max_bytes: int = 100_000) -> bytes:
    host, ip, path = resolve_public(url)
    conn = PinnedConnection(host, ip)
    try:
        conn.request("GET", path)
        response = conn.getresponse()                 # http.client never follows redirects
        if response.status != 200:
            raise UnsafeUrl(f"unexpected status {response.status}")
        return response.read(max_bytes)
    finally:
        conn.close()


if __name__ == "__main__":
    server = HTTPServer(("127.0.0.1", 0), InternalAdmin)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    url = f"http://127.0.0.1:{server.server_port}/"
    print("v1:", fetch_v1(url))
    for candidate in (url, "https://127.0.0.1/", "https://localhost/", "https://10.0.0.7/",
                      "https://169.254.169.254/", "https://[::1]/", "https://user@example.com/"):
        try:
            resolve_public(candidate)
            print("v2 accepted", candidate)
        except UnsafeUrl as exc:
            print("v2 refused:", exc)
    server.shutdown()
```

```text
v1: b'internal: feature flags and hostnames'
v2 refused: only https on port 443
v2 refused: 127.0.0.1 resolves to non-public address 127.0.0.1
v2 refused: localhost resolves to non-public address 127.0.0.1
v2 refused: 10.0.0.7 resolves to non-public address 10.0.0.7
v2 refused: 169.254.169.254 resolves to non-public address 169.254.169.254
v2 refused: ::1 resolves to non-public address ::1
v2 refused: credentials or missing host in the URL
```

Each rule closes one way around the check:

- **Check the resolved address, not the text.** A public-looking name can point to `10.0.0.7`, because anyone may put any address in their own DNS. Comparing the URL with a list of forbidden strings fails for the same reason.
- **Check every address** the name returns, not only the first.
- **`is_global`** is false for private, loopback, link-local (which includes `169.254.0.0/16`) and other reserved ranges, for IPv4 and IPv6.
- **Connect to the address you checked.** Suppose you validate the name and then give the *URL* to an HTTP library. The library resolves the name again, and the second answer may differ from the first. This is **DNS rebinding**. `PinnedConnection` opens the socket to the validated IP. It still passes the hostname to TLS, so the certificate is checked for the right name.
- **Do not follow redirects.** Otherwise a harmless public URL answers `302 Location: http://10.0.0.7/`. If you must follow them, run the full check for each hop.
- **Limit time and size**, so that a slow or endless response cannot hold your worker. `timeout=3` limits each single socket operation, not the whole request: a server that sends one byte every two seconds stays below it. In production, add a total deadline per delivery.

**Outside the code, add the layers that still work when the code is wrong:**

1. If the possible destinations are known (three partner APIs), use an allow-list of hostnames. It is stronger than any check of "bad" addresses.
2. Send webhooks from a separate worker with its own network rules: outgoing traffic (**egress**) may reach the internet and nothing internal. Many teams route it through an egress proxy that applies the address check in one place.
3. On AWS, require **IMDSv2** (version 2 of the Instance Metadata Service). A client must first send a `PUT` request to obtain a session token, then send that token in a header with each read. A typical SSRF bug controls only the URL of a `GET`, so it cannot do either. Set `HttpTokens=required` to turn version 1 off.
4. Do not return the response body or detailed connection errors to the customer. "Connection refused" against "timeout" already maps your network.

**Test:** the candidates in the demo are a ready-made parametrized test. Add one that replaces `socket.getaddrinfo` with a fake returning a public and a private address, and assert refusal. **Detect:** log each outgoing webhook with hostname and resolved IP, and alert on refused addresses and on egress denials in the network flow logs. Any refused request to `169.254.169.254` deserves a human look.

### 4.2 Secrets in code

A **secret** is any value that grants access by being known: a database password, an API key, a signing key. The places where teams keep them form a ladder, from worst to best:

1. **Hardcoded in source.** Everybody with the repository has it, including every laptop, fork and backup.
2. **"Deleted" from source.** Git keeps every version, so the value stays in the history. Deleting the line does not help. **Rotate it**, which means issue a new secret and disable the old one.
3. **Environment variables.** Better, because they are not in the code. They still leak: `docker inspect` shows them, crash reports may include them, child processes inherit them, and on Linux `/proc/<pid>/environ` is readable by the same user.
4. **A secrets manager** such as AWS Secrets Manager or HashiCorp Vault. It stores the value encrypted, decides per identity who may read it, records each read, and can rotate it.
5. **No secret at all.** The workload proves its identity to the platform and receives short-lived credentials. This is the best rung when it is available.

**Detect:** run a secret scanner such as `gitleaks` in a pre-commit hook and in CI. `gitleaks git .` searches the commits of the repository for known key formats and random-looking strings, and exits with an error code if it finds something. `trufflehog` is similar, and can also check whether a found key still works. Turn on push protection in GitHub, which refuses a push that contains a recognised key.

`week7_security_design/03_secrets_crypto_cloud.md` §2 covers rotation and the "a developer committed the password" scenario.

### 4.3 The software supply chain

When you run `uv sync`, code written by hundreds of strangers runs on your laptop, in CI and in production. The build itself also has power: it can read deployment credentials. So an attacker does not need to break your code. A package or a build step is enough.

| Way in | What it means | Control |
|---|---|---|
| Known bug in a library | A CVE is published and you still run the old version | Audit in CI, with automatic update pull requests |
| Typosquatting | `requets` instead of `requests` | Review new dependencies: name, age, maintainers |
| Taken-over package | A real project publishes a malicious release | Lock files with hashes; wait some days before taking new releases |
| Dependency confusion | A public package has the name of your private one, and the installer prefers it | Bind each private package to the private index explicitly |
| Moved CI action | `some/action@v4` is a tag, and tags can be moved to other code | Pin to the full commit hash |

The tools:

- **A lock file** (`uv.lock`) records the exact version *and the hash* of each package, including indirect ones. A replaced file no longer matches its hash, and the installation stops. In CI use `uv sync --locked`, which fails if the lock file does not match `pyproject.toml`.
- **`pip-audit`** compares installed packages with a database of known vulnerabilities, and exits with an error if one matches. Its output names the package, the installed version, the advisory and the first fixed version.
- **Dependabot or Renovate** open a pull request when a new version exists, so updates are small and tested.
- **An SBOM (Software Bill of Materials)** is a machine-readable list of everything in a build. When the next famous vulnerability appears, it answers "are we affected?" in minutes.

A vulnerability in the list does not always affect you. First ask whether your code reaches the vulnerable function with input from outside. Then patch by risk: remotely reachable today, the rest in the normal update cycle.

One sentence on CI: pin GitHub Actions to commit hashes, not tags, because tags move. `tooling/12_git_github_actions.md` §3 shows the workflow.

### 4.4 The section in one minute

SSRF means that your server fetches a URL chosen by a user and reaches internal services or the cloud metadata address. Defend with an allow-list of destinations where possible. Otherwise resolve, validate *every* IP, connect to that same IP, and refuse redirects. Add egress rules and IMDSv2. Secrets climb a ladder: source, git history, environment variables, secrets manager, no static secret at all. A committed secret must be rotated, because deletion does not remove it. The supply chain is code you did not write plus the pipeline that builds it: lock files with hashes, `pip-audit`, update bots, actions pinned by commit hash.

---

## 5. Python-specific security checklist (the "senior Python" differentiators)

These ten mistakes are easy to make in Python and quick to explain. The first two were demonstrated in §2. Each remaining entry has the weakness, a check you can run, and the fix.

| # | Mistake | Why it is dangerous | Use instead |
|---|---|---|---|
| 1 | `pickle`, `yaml.load`, `eval` on untrusted input | runs code chosen by the sender (§2.7) | JSON plus a schema, `yaml.safe_load` |
| 2 | `subprocess` with `shell=True` and interpolation | the shell parses user data (§2.6) | a list of arguments |
| 3 | `assert` for validation | removed by `python -O` | `if …: raise …` |
| 4 | Comparing secrets with `==` | response time can reveal the matching prefix | `hmac.compare_digest` |
| 5 | `random` for tokens | the sequence is predictable | `secrets` |
| 6 | Passwords as `hashlib.sha256` | billions of guesses per second | Argon2id |
| 7 | Extracting untrusted archives | files written outside the folder | `filter="data"` |
| 8 | Logging whole requests | tokens and personal data in the logs | named fields plus redaction |
| 9 | `DEBUG=True`, tracebacks to users | reveals code, settings, versions | generic error plus an error id |
| 10 | Unvalidated redirects (`next=`) | your domain sends users to a phishing page | relative paths only |

### 5.1 `assert` disappears (3)

```python
def refund_v1(amount_cents: int) -> str:
    assert amount_cents > 0, "amount must be positive"
    return f"refunded {amount_cents}"


print(refund_v1(-5000))
```

Save it as `refund.py` and run it twice:

```text
$ python refund.py
...
AssertionError: amount must be positive
$ python -O refund.py
refunded -5000
```

The `-O` flag (optimize) removes `assert` statements when it compiles the file. The environment variable `PYTHONOPTIMIZE` has the same effect, so a change in a Dockerfile can switch your validation off. Use `assert` for tests and for internal facts that cannot be false. For input, write `if amount_cents <= 0: raise ValueError(...)`.

### 5.2 Comparing secrets (4)

`==` on strings may stop at the first different character. A guess with more correct leading characters then takes slightly longer. With many measurements, that difference can reveal a secret one character at a time. This is a **timing side channel**: information leaks through *how long* an operation takes.

Over the internet the difference is tiny and hard to measure. The fix costs nothing, so there is no reason to argue. `hmac.compare_digest(a, b)` takes a time that does not depend on *where* the inputs differ. If you have verified or produced webhook signatures yourself, say so here. The full signing scheme is in `week7_security_design/03_secrets_crypto_cloud.md` §1.

### 5.3 Random numbers (5)

The `random` module uses the Mersenne Twister, an algorithm built for simulations. Its output looks random and is completely determined by its internal state:

```python
import random

server = random.Random(1234)                 # seeded once at start-up, as a careless service might
first = [server.getrandbits(32) for _ in range(2)]
copy = random.Random(1234)                   # someone who knows or recovers the state
print(first == [copy.getrandbits(32) for _ in range(2)])
```

```text
True
```

You do not even need the seed. The state can be computed from 624 consecutive 32-bit outputs. For password-reset links, session ids and one-time codes, use the `secrets` module, which reads the operating system's cryptographic generator: `secrets.token_urlsafe(32)` for a token with 256 random bits, `f"{secrets.randbelow(1_000_000):06d}"` for a six-digit code.

### 5.4 Password hashes (6)

SHA-256 is designed to be fast. Whoever steals the table can test billions of candidate passwords per second on a graphics card. Password hashing must be slow and use a lot of memory. `week7_security_design/02_authn_authz.md` §2 gives the parameters.

### 5.5 Files and archives (7)

**Path traversal** means that a user-supplied name climbs out of the intended folder with `../`. An archive can contain such names too, and that variant is called "zip slip".

```python
from pathlib import Path

BASE = Path("/srv/invoices").resolve()


def invoice_path(name: str) -> Path:
    candidate = (BASE / name).resolve()
    if not candidate.is_relative_to(BASE):
        raise ValueError("path outside the invoice folder")
    return candidate


print(invoice_path("2026/0042.pdf"))
for bad in ("../../etc/hostname", "/etc/hostname"):
    try:
        invoice_path(bad)
    except ValueError as exc:
        print("refused:", bad, "->", exc)
```

```text
/srv/invoices/2026/0042.pdf
refused: ../../etc/hostname -> path outside the invoice folder
refused: /etc/hostname -> path outside the invoice folder
```

`resolve()` removes the `..` parts and follows symbolic links, so the comparison is made on the real path. The second input shows a Python surprise: joining with an absolute path *replaces* the base. (On macOS the first line may start with `/private` if a parent folder is a symbolic link.) An even better design does not use the user's name at all: store the file under a generated id and keep the original name in the database.

For archives, pass the extraction filter `data`, which refuses names outside the target, absolute paths, links that point outside, and device files:

```python
import io
import tarfile
import tempfile

buffer = io.BytesIO()
with tarfile.open(fileobj=buffer, mode="w") as archive:
    member = tarfile.TarInfo("../outside.txt")       # a name that climbs out of the target folder
    member.size = 4
    archive.addfile(member, io.BytesIO(b"demo"))
buffer.seek(0)

with tempfile.TemporaryDirectory() as target, tarfile.open(fileobj=buffer) as archive:
    try:
        archive.extractall(target, filter="data")
    except tarfile.OutsideDestinationError as exc:
        print("refused:", type(exc).__name__)
```

```text
refused: OutsideDestinationError
```

The `filter` argument arrived with Python 3.12 (security releases of older versions received it too), and `data` is the default since Python 3.14. Write it explicitly, so that older versions are safe too. It does not limit the *size* of the extracted data. For uploads, also cap the total size, because a small archive can expand to many gigabytes.

### 5.6 Logs (8)

Logs are copied to many systems and read by many people. A bearer token in a log line is a working credential, and a card number there brings the log system into the scope of the card-industry audit. Two layers help. First, log named fields and never the whole body or all headers. Second, add a filter that catches what slips through:

```python
import logging
import re

CARD = re.compile(r"\b(?:\d[ -]?){12,18}\d\b")
BEARER = re.compile(r"(?i)bearer\s+[\w.~+/=-]+")


class Redact(logging.Filter):
    def filter(self, record: logging.LogRecord) -> bool:
        text = record.getMessage()
        text = CARD.sub("[card]", text)
        record.msg, record.args = BEARER.sub("Bearer [redacted]", text), ()
        return True


handler = logging.StreamHandler()
handler.addFilter(Redact())
log = logging.getLogger("api")
log.addHandler(handler)
log.setLevel(logging.INFO)
log.info("request card=%s auth=%s", "4111 1111 1111 1111", "Bearer abc.def.ghi")
```

```text
request card=[card] auth=Bearer [redacted]
```

(`4111…` is a public test number.) The filter sits on the *handler*, so it also sees records from other loggers that use this handler. It does not see tracebacks, because the formatter adds them after the filter has run. So keep secrets out of exception messages too. The pattern also hides other long numbers, such as some order ids. For a log, that is the right side to err on.

### 5.7 Debug pages and redirects (9, 10)

With `DEBUG=True`, Django shows a page with source lines, local variables and settings when an exception occurs. In production, return a generic message with an error id, and keep the traceback in your logs under the same id. `python manage.py check --deploy` prints warnings for unsafe Django settings. Run it in CI with the production settings.

An **open redirect** is a login page that sends the user to whatever `next=` says. The victim sees *your* domain in the link, logs in, and lands on a copy of your site.

```python
from urllib.parse import urlsplit


def safe_next(target: str) -> str:
    parts = urlsplit(target)
    if parts.scheme or parts.netloc or not target.startswith("/") or target.startswith("//"):
        return "/"
    if "\\" in target or any(ord(char) < 32 for char in target):     # backslash, tab, newline
        return "/"
    return target


for value in ("/orders/7", "https://evil.example/login", "//evil.example", "/\\evil.example",
              "/\t\\evil.example"):
    print(f"{value!r:32} -> {safe_next(value)}")
```

```text
'/orders/7'                      -> /orders/7
'https://evil.example/login'     -> /
'//evil.example'                 -> /
'/\\evil.example'                -> /
'/\t\\evil.example'              -> /
```

`//evil.example` means "same scheme, other host", and browsers treat a backslash like a slash. They also remove tabs and line breaks from a URL, so the last value would become `//evil.example`. That is why a check that the value starts with `/` is not enough. In Django, use `url_has_allowed_host_and_scheme`.

### 5.8 Let a tool find them

`uvx ruff check --select S src/` reports most of this list. (`uvx` runs a tool without installing it into the project.) The rule codes worth knowing: `S101` assert, `S105` hardcoded password, `S301` pickle, `S311` `random`, `S324` weak hash, `S501` disabled certificate check, `S506` unsafe YAML load, `S602` shell, `S608` SQL string. Tests use `assert` legitimately, so ignore `S101` there with `per-file-ignores` in `pyproject.toml`.

---

## 6. How to answer the open security question

### 6.1 Think before you list: a small threat model

"How do you secure a web application?" is too open to answer with a list of tools. A **threat model** gives it a direction. It is four questions about one concrete feature:

1. What are we building? Draw the data flow and mark the trust boundaries.
2. What can go wrong at each boundary?
3. What will we do about it?
4. Did we do a good job? Which test or alert proves it?

For question 2, **STRIDE** is a memory aid with six kinds of threat. Here it is for "a merchant creates a payment":

| Letter | Threat | In this flow | Control |
|---|---|---|---|
| **S** | Spoofing (false identity) | someone uses a stolen API key | short-lived or rotatable keys, alerts on new locations |
| **T** | Tampering (changed data) | the amount is changed on the way | TLS; the server recomputes totals |
| **R** | Repudiation ("I did not do it") | a merchant denies a refund | append-only audit log with actor and time |
| **I** | Information disclosure | reading other merchants' payments | tenant-scoped queries |
| **D** | Denial of service | a flood of requests from one key | rate limit per key |
| **E** | Elevation of privilege | a support user approves payouts | permission per action, second approver |

Fifteen minutes with this table often reveal problems that no scanner can find, because scanners do not know your business rules.

### 6.2 🎯 The layered answer, edge to data

Speak for about 90 seconds and give each layer one reason:

1. **Edge.** TLS everywhere, so nobody on the path reads or changes traffic. A WAF and rate limits, to absorb noise.
2. **Authentication.** A strong password hash, multi-factor authentication or passkeys, limits on login attempts.
3. **Authorization.** Every object access checked on the server, deny by default, queries scoped by tenant.
4. **Input and output.** Validate at the boundary with Pydantic, parameterize SQL, encode output, control outgoing requests.
5. **Data.** Encrypted in transit and at rest, keys in a key management service, secrets in a secrets manager.
6. **Dependencies and pipeline.** Lock files, scanning, least-privilege CI.
7. **Operations.** Audit logs, alerts, a patching routine, an incident runbook.

Close with: "and the design-level habit: least privilege and deny-by-default everywhere — most breaches chain several small misconfigurations rather than one exotic bug."

### 6.3 What to log so that you can detect

Operations is the layer most candidates name without content. A **security event** needs these fields: time, actor (user or key id), tenant, action, object id, decision (allowed or denied), reason, source IP and request id. Never include the credential itself.

| Event | Alert when |
|---|---|
| Login failure | many accounts from one source, or many sources against one account |
| Authorization denied | one actor, many different object ids |
| Signature check failed on a webhook | any rise from the usual zero |
| Password, webhook URL or payout account changed | always notify the owner; review if a large payout follows |
| Audit log silent | no events for a period that normally has them |

The last row matters: a broken logging pipeline looks exactly like a quiet day. Send the events to storage that the application can write to but cannot delete from, so that a compromised server cannot erase its traces.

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
13. What is mass assignment, and how does an input schema stop it?
14. You validated the IP of a webhook hostname, then passed the URL to an HTTP library. What can still go wrong?

<details markdown="1">
<summary><strong>Answers</strong></summary>

**1.** A01 Broken Access Control (reading another merchant's payment). A02 Security Misconfiguration (`DEBUG=True`). A03 Software Supply Chain Failures (a typosquatted package). A04 Cryptographic Failures (SHA-256 passwords). A05 Injection (f-string SQL). A06 Insecure Design (no limit on one-time-code attempts). A07 Authentication Failures (no login rate limit). A08 Software or Data Integrity Failures (unsigned webhooks). A09 Security Logging & Alerting Failures (denials that nobody sees). A10 Mishandling of Exceptional Conditions (failing open). Changes from 2021: SSRF merged into A01, misconfiguration rose to second place, outdated components grew into supply chain, exceptional conditions is new.

**2.** With a bound parameter, the database parses the SQL text with a placeholder and fixes the structure first. The value is supplied separately and is never parsed as SQL. Escaping still builds one string that is parsed as a whole, so it is only as good as its list of dangerous characters for that database, encoding and position.

**3.** In the places that accept raw SQL text: `raw()`, `extra()`, `RawSQL` in Django and `text()` in SQLAlchemy, when the text is built with interpolation. `ORDER BY` takes a column name, which is structure and not a value. A parameter there would be a constant and would not sort. Map allowed names to your own column names in a dictionary.

**4.** XSS exploits the user's trust in the site: a foreign script runs in the site's origin. Defense: context-aware output encoding, plus CSP and `HttpOnly`. CSRF exploits the site's trust in the browser: the cookie is attached although another site caused the request. Defense: `SameSite`, CSRF tokens, `Origin` or `Sec-Fetch-Site` checks, no state changes on `GET`.

**5.** With `Lax`, the browser does not attach the cookie to cross-site `POST` requests, so the forged request arrives anonymous. Normal links still work, because top-level `GET` navigation carries the cookie. An API that accepts only an `Authorization` header has no credential that is attached automatically, so there is nothing for CSRF to use. The residual risk moves to XSS, which can read a token held by JavaScript.

**6.** Server-Side Request Forgery. Mitigations: an allow-list of destinations where possible; resolve the name, reject every non-public IP and connect to the validated IP; do not follow redirects; restrict egress at the network level. On AWS, require IMDSv2, so that a plain `GET` cannot obtain the machine's credentials.

**7.** The pickle format may name a callable and its arguments, and `loads` calls it while rebuilding the object. The sender chooses the callable, so the sender runs code in your process before you can inspect the result. Use JSON with schema validation, or a verified MAC if both ends are yours.

**8.** Any five of the table in §5, for example: `assert` is removed by `-O`; `random` is predictable from its state; `==` can leak a secret through timing; archive names can climb out of the folder; whole-request logging stores tokens. Each needs its replacement: `raise`, `secrets`, `compare_digest`, `filter="data"`, named fields.

**9.** `==` may return earlier for a wrong first character than for a wrong last one, which is a timing side channel; use `hmac.compare_digest`. `random` is a simulation generator whose state can be recovered from its outputs; use `secrets.randbelow`. `assert` is not executed under `python -O`; raise an exception.

**10.** Follow §6.2: edge, authentication, authorization, input and output, data, dependencies and pipeline, operations, one reason for each. Close with least privilege and deny by default. Record yourself: if you pass 120 seconds, cut tool names and keep reasons.

**11.** Broken Object Level Authorization: the caller is authenticated, but the endpoint does not check that this caller may access this object id. It leads the API list because it is common, easy to exploit by changing an id, and invisible to normal tests. The fix is structural when the tenant condition is applied in the data layer to every query, so an endpoint cannot forget it. Answer 404, and test every route with another tenant's ids.

**12.** `try: return policy_allows(user) except Exception: return True`. When the policy service is down, everybody is allowed. The correct version catches the specific error, logs it, and returns `False`.

**13.** Mass assignment: the code copies every field of the request body into the object, so a client can set `fee_bps` or `is_admin`. Accept a separate input schema that contains only editable fields and rejects unknown ones.

**14.** Between your check and the library's connection, the name can be resolved again with a different answer (DNS rebinding). Connect to the IP address you validated, and keep the hostname for certificate verification.

</details>

**Q: "Have you dealt with security in your own work?"**
→ "I work on payment flows at Bold: authorizations, voids, reversals, and webhook notifications for payment events. There, security is part of the design. In my part of the system that meant ____ *(one or two controls you worked on yourself, for example signed webhooks, narrow IAM roles per Lambda, no card data in logs)*. At Headcount365 I designed for idempotency, so a repeated request must not take effect twice. The habit I've internalized is trust-boundary thinking: every place data crosses from user-controlled to system-controlled — request bodies, webhook payloads, file uploads, even queue messages — gets validated at that boundary, because downstream code will assume it's clean."
