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

### Setup for the whole unit (once)

All drills attack one small application, **your own merchant API**, on your own computer. It has two tenants (customers of the platform), `acme` and `globex`, and invented data. It needs the lab setup of `practice/00_PRACTICE_SYSTEM.md` §4 and the PostgreSQL container of the harness.

⚠️ **Rules of this lab.** Every script here has `127.0.0.1` fixed in the code, and you keep it that way. Trying such inputs on a system that isn't yours is illegal in most countries, also "only to look". At work you need written permission that names the system and the time.

1. Install the packages and start the services. `redis` is only needed for P7.1:

```bash
uv add fastapi uvicorn "psycopg[binary]" psycopg-pool "pyjwt[crypto]" argon2-cffi bcrypt redis
docker compose -f harness/docker-compose.yml up -d --wait       # --wait returns when PostgreSQL is ready
alias dc='docker compose -f harness/docker-compose.yml --profile cache --profile chaos'
dc exec postgres createdb -U lab u7
export DSN7=postgresql://lab:lab@127.0.0.1:5432/u7
mkdir -p u07-api
```

`createdb` makes a separate database `u7`, so nothing here touches the tables of other units. Repeat the `alias` and the `export` in every new terminal.

2. Save this as `seed.sql` (in the folder `u07-api/`). The odd payment ids belong to `acme` and the even ones to `globex`, so you always know who owns what:

```sql
DROP TABLE IF EXISTS payments, secrets, api_keys;
CREATE TABLE payments (
    id            int         PRIMARY KEY,
    merchant      text        NOT NULL,
    amount_minor  bigint      NOT NULL,
    created_at    timestamptz NOT NULL
);
INSERT INTO payments
SELECT g, CASE WHEN g % 2 = 1 THEN 'acme' ELSE 'globex' END, g * 10, now() - g * interval '1 minute'
FROM generate_series(1, 1000) g;

CREATE TABLE secrets (name text, value text);                    -- invented values; the API never needs this table
INSERT INTO secrets VALUES ('acquirer', 'demo-1'), ('backup', 'demo-2'), ('smtp', 'demo-3');

CREATE TABLE api_keys (key_hash text PRIMARY KEY, merchant text NOT NULL);
INSERT INTO api_keys VALUES
    (encode(sha256('KEY_A'), 'hex'), 'acme'),
    (encode(sha256('KEY_B'), 'hex'), 'globex');
```

```bash
dc exec -T postgres psql -U lab u7 < u07-api/seed.sql
```

3. Save this frame as `app.py` (in the folder `u07-api/`). Authentication is finished: `current_merchant` turns the API key into a merchant name. The two handlers are yours:

```python
import hashlib
import os
from typing import Annotated

from fastapi import Depends, FastAPI, Header, HTTPException
from psycopg_pool import ConnectionPool

pool = ConnectionPool(os.environ["DSN7"], min_size=10, max_size=10, open=True)
app = FastAPI()


def current_merchant(authorization: Annotated[str, Header()] = "") -> str:
    key = authorization.removeprefix("Bearer ")
    key_hash = hashlib.sha256(key.encode()).hexdigest()
    with pool.connection() as conn:
        row = conn.execute("SELECT merchant FROM api_keys WHERE key_hash = %s", (key_hash,)).fetchone()
    if row is None:
        raise HTTPException(401, "unknown API key")
    return row[0]


Me = Annotated[str, Depends(current_merchant)]      # FastAPI calls current_merchant before the handler


@app.get("/payments")
def list_payments(merchant: str, me: Me, sort: str = "id") -> list[dict[str, object]]:
    raise NotImplementedError                       # D7.1


@app.get("/payments/{payment_id}")
def get_payment(payment_id: int, me: Me) -> dict[str, object]:
    raise NotImplementedError                       # D7.2
```

4. Start it and leave it running. `--app-dir` is the folder with `app.py`, and `--reload` restarts the server when you save a change. uvicorn listens on `127.0.0.1` by default, so nobody else in your network can reach it:

```bash
uvicorn app:app --app-dir u07-api --reload --reload-dir u07-api --port 8000
```

Test: `curl -i http://127.0.0.1:8000/payments/1` must answer `401`, and with `-H 'Authorization: Bearer KEY_A'` it answers `500`, because the handler is still empty.

**In zsh** (the default shell of macOS), run `setopt interactivecomments` once in each terminal. Without it, zsh doesn't accept the comments after `#` in the commands below.

For each drill, create the evidence file first and write your prediction into it, for example `python harness/evidence.py new u07-d7-1 --drill --unit U7 --project D7.1 --title "SQL injection against my own endpoint"`.

**About the numbers in the "Expected results" blocks.** They were measured in a small Linux virtual machine with a stand-in for this application (Python's `http.server` and SQLite). Row counts and status codes should be the same for you. Times will not. Where nothing was measured, the text says "estimate". If a "Say it" text contains a measured number, replace it with your own before you use it.

### D7.1 — SQL injection against your own endpoint
- **After:** `week7_security_design/01_owasp_web_security.md`
- **Time:** 40 min · **Type:** failure-first · **Tools:** `curl`, `hammer.py`
- **Question:** Why exactly are parameterized queries safe and f-strings not?
- **Predict:** whether `?merchant=1' OR '1'='1` returns other merchants' payments, and whether a `UNION SELECT` can read another table.

**Background.** SQL text is a small program. If you build it with an f-string, the user's input becomes part of that program, and a quote character inside the input can end your string and start new SQL. This is **SQL injection**. With a **bound parameter**, the SQL text contains only a placeholder. The database parses it first and receives the value separately, so the value can never change the structure. (More: `week7_security_design/01_owasp_web_security.md` §2.2 and §2.3.)

Three kinds of input show different damage:

| Kind | Input for `merchant` | Idea |
|---|---|---|
| Tautology | `1' OR '1'='1` | A condition that is always true switches the filter off |
| `UNION SELECT` | `x' UNION SELECT 0, concat(name, '=', value), 0 FROM secrets --` | Appends the rows of a second query. The number and types of the columns must match. `--` turns the rest of your SQL into a comment |
| Time-based | `x' UNION SELECT 0, pg_sleep(2)::text, 0 --` | `pg_sleep` waits. If the answer takes 2 s, the input was executed, even when the page shows nothing |

**Do**

1. Write `list_payments` the wrong way: `SELECT id, merchant, amount_minor FROM payments WHERE merchant = '{merchant}' ORDER BY id`, built with an f-string and executed without parameters. Print the SQL text before you execute it. Return one dictionary per row.
2. Define a helper in your terminal. `-G` with `--data-urlencode` puts the value into the URL and encodes quotes and spaces correctly. `-w` prints the duration (to stderr, so that it doesn't mix with the JSON), and the Python part prints the number of rows and the first three:

```bash
probe() {
  curl -s -G -H 'Authorization: Bearer KEY_A' --data-urlencode "merchant=$1" -w '%{stderr}%{time_total} s\n' \
    http://127.0.0.1:8000/payments \
    | python -c "import json, sys; rows = json.load(sys.stdin); print(len(rows), rows[:3])"
}
probe "acme"
probe "1' OR '1'='1"
probe "x' UNION SELECT 0, concat(name, '=', value), 0 FROM secrets --"
probe "x' UNION SELECT 0, pg_sleep(2)::text, 0 --"
```

3. Read each printed SQL statement in the terminal of uvicorn, and mark where your string ends and where the input takes over.
4. Rewrite the handler with a bound parameter: `%s` in the text and the value in a tuple. Run all four probes again.
5. Now the exception. Support `?sort=amount_minor`, first with the parameter `ORDER BY %s`, then with an f-string, `ORDER BY {sort}`. Look at the order of the first rows, and send `sort=(SELECT count(*) FROM secrets)`:

```bash
sorted_by() {
  curl -s -G -H 'Authorization: Bearer KEY_A' --data-urlencode "merchant=acme" --data-urlencode "sort=$1" \
    -w '\n%{http_code}\n' http://127.0.0.1:8000/payments | cut -c1-120
}
sorted_by "amount_minor"; sorted_by "(SELECT count(*) FROM secrets)"
```

6. Solve it with an **allow-list**: a dictionary from the names that your API accepts to column names that you wrote yourself. Everything else gets a `400`.
7. Limit the damage of the next mistake. Create a database user that may only read what the API needs, connect with it, put the f-string back for a moment, and run the `UNION` probe:

```bash
dc exec postgres psql -U lab u7 -c "CREATE ROLE api LOGIN PASSWORD 'api'" -c "GRANT SELECT ON payments, api_keys TO api"
export DSN7=postgresql://api:api@127.0.0.1:5432/u7        # then restart uvicorn
```

**Record**

| Input | rows with f-string | of these, not acme's payments | rows with `%s` |
|---|---|---|---|
| `acme` | | | |
| tautology | | | |
| `UNION SELECT` | | | |
| `pg_sleep` (seconds) | | | |
| `sort=(SELECT …)` (status) | | – | allow-list: |

<details markdown="1">
<summary><strong>Expected results and why</strong> (open after measuring)</summary>

| Input | rows with f-string | of these, not acme's payments | rows with `%s` |
|---|---|---|---|
| `acme` | 500 | 0 | 500 |
| tautology | 1,000 | 500 | 0 |
| `UNION SELECT` | 3 | 3 secrets | 0 |
| `pg_sleep` | 1 row after about 2 s | – | 0, immediately |
| `sort=(SELECT …)` | 200: your database executed it | – | 400 |

- **Tautology.** The statement is `… WHERE merchant = '1' OR '1'='1' ORDER BY id`. The last quote of your own SQL closes the attacker's string, so the syntax is valid.
- **`UNION`.** The endpoint reads a table that it has nothing to do with. The `ORDER BY` disappears behind `--`.
- **With `%s`** the database looks for a merchant whose name is literally `1' OR '1'='1`. There is none, so the result is empty, without an error.
- **`ORDER BY %s`** runs and doesn't sort by the amount. The parameter is a *value*, so all rows are sorted by the same constant text. That is why people go back to an f-string here, and why this place is often the last hole.
- **The restricted user** turns the `UNION` into `permission denied for table secrets` and a `500`. The bug is still there, but the damage is smaller. The tautology still works, because the user may read `payments`.

One thing is *not* fixed. `probe "globex"` still returns 500 rows of another merchant with acme's key. Nothing was injected: the query is correct and the permission check is missing. That is drill D7.2.

</details>

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. `conn.execute(sql).fetchall()` returns tuples. For dictionaries, build them yourself or use `conn.cursor(row_factory=dict_row)` with `from psycopg.rows import dict_row`.
2. Safe is `execute("… = %s", (merchant,))`. Not safe is `execute("… = '%s'" % merchant)`. The first has a comma, and the driver gets the value. In the second, Python builds the string.
3. No quotes around `%s` in the safe version.
4. For the allow-list, `SORTABLE.get(sort)` returns `None` for unknown names. An f-string with a value from *your* dictionary is fine.

</details>

**If it doesn't work:** `JSONDecodeError` → the API answered with an error; use `curl -i` and read the terminal of uvicorn. `UNION types … cannot be matched` or `each UNION query must have the same number of columns` → your `SELECT` has other columns than the example; the injected part must fit yours. That message is information for an attacker too, so production must never return it.

**Conclude:** the fix is not to filter quotes. The fix is to keep the text of the program and the data apart. Test it with inputs like these in your test suite, and search your code for f-strings inside `execute(` and `text(`.

**Say it:** "With bound parameters the value travels separately from the SQL text, so it can never become syntax. Identifiers can't be parameters, so for sort columns I use an allow-list. And the application's database user can only read what it needs, so one mistake doesn't open every table."

### D7.2 — BOLA: enumerate other tenants' payments
- **After:** `week7_security_design/01_owasp_web_security.md`
- **Time:** 40 min · **Type:** failure-first · **Tools:** `hammer.py`
- **Question:** What's the most common API vulnerability, and how do you test for it systematically?
- **Predict:** how many of 1 000 payment ids merchant A can read with its own valid key.

**Background.** **Authentication** answers "who are you?". **Authorization** answers "may you do this, with this object?". In **BOLA** (Broken Object Level Authorization, older name IDOR) the first question is asked and the second is forgotten: any valid key can read any id. Nothing looks wrong, because the login works and all tests with your own data pass. (More: `week7_security_design/01_owasp_web_security.md` §1, "The API list", and `week7_security_design/02_authn_authz.md` §5.4.)

**Do**

1. Write `get_payment` the wrong way: load the row with `WHERE id = %s`, return `404` if there is none, and don't use `me`.
2. Send 1,000 requests with random ids and acme's key. `{rand:1000}` is replaced by a random number from 1 to 1,000, so some ids are repeated and others missing:

```bash
python harness/hammer.py 'http://127.0.0.1:8000/payments/{rand:1000}' -H 'Authorization: Bearer KEY_A' -n 1000 -c 10
```

3. `hammer.py` shows only status codes, not owners. For the exact number, save this as `count_leaks.py` (in the folder `u07-api/`). It asks for every id that belongs to `globex`:

```python
import urllib.error
import urllib.request

BASE = "http://127.0.0.1:8000"                      # my own service, never anything else
statuses: dict[int, int] = {}
for payment_id in range(2, 1001, 2):                # even ids belong to globex
    request = urllib.request.Request(f"{BASE}/payments/{payment_id}", headers={"Authorization": "Bearer KEY_A"})
    try:
        with urllib.request.urlopen(request) as response:
            status = response.status
    except urllib.error.HTTPError as error:
        status = error.code
    statuses[status] = statuses.get(status, 0) + 1
print("acme's key on globex's payments:", statuses)
```

4. Fix it in the query: `WHERE id = %s AND merchant = %s`, with `me` as the second value. Return `404` for "does not exist" and for "belongs to someone else". Run both measurements again.
5. Repair `GET /payments` as well. Why should the parameter `merchant` disappear?
6. Make forgetting impossible. Move the two queries into a class `PaymentRepository` that needs the merchant to be created, and let the handlers get only this object. Then write one test that finds the routes itself:

```text
for route in app.routes:
    if "GET" in route.methods and the path contains "{payment_id}":
        call it with KEY_A and an id of globex
        assert status == 404
```

**Record**

| Version | hammer: 200 / 404 | globex's payments readable with acme's key |
|---|---|---|
| `WHERE id` | | of 500 |
| `WHERE id AND merchant` | | of 500 |

<details markdown="1">
<summary><strong>Expected results and why</strong> (open after measuring)</summary>

| Version | hammer: 200 / 404 | globex's payments readable with acme's key |
|---|---|---|
| `WHERE id` | 1,000 / 0 | **500 of 500** |
| `WHERE id AND merchant` | 506 / 494 | 0 of 500 |

So acme's key could read all 1,000 payments, its own 500 and the 500 of globex. After the fix, about half of the random ids are acme's own, which gives 506 and 494 in this run. Yours will be near 500 / 500.

**Step 5:** the merchant is known from the key. A parameter that the client can choose is a second, untrusted answer to the question "who are you?". `GET /payments` should list the payments of `me`.

**Why 404 and not 403?** A 403 says "this id exists". Somebody who counts the 403 answers learns which ids are real, and with increasing ids even how many payments your platform makes.

</details>

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. `fetchone()` returns `None` when no row matches. After the fix, both cases end in the same `if row is None`.
2. The repository can be a FastAPI dependency: a function that takes `me: Me` and returns `PaymentRepository(me)`. Then no handler sees the pool.
3. For the test, use `TestClient` from `fastapi.testclient` (it needs the package `httpx`). In `app.routes`, some objects have no `methods`; check with `isinstance(route, APIRoute)` from `fastapi.routing`.
4. Fill the path with `route.path.format(payment_id=2)`.

</details>

**If it doesn't work:** only `401` → the header is missing or `seed.sql` was not loaded. `500` after D7.1 step 7 → the restricted user has no right on a table that you use now; `GRANT` it. Loading `seed.sql` again creates new tables, so the `GRANT` must be repeated too.

**Conclude:** random ids (UUIDs) make guessing harder, but they leak through logs, links and emails, so they don't replace the check. In production, watch for one key that gets many `404` answers on *different* ids.

**Say it:** "Broken object-level authorization is #1 on the OWASP API list because authentication isn't authorization. In my test one valid key could read all 500 payments of the other tenant. I scope queries by tenant in the repository, so forgetting the check is impossible, and I have a test that tries every endpoint with another tenant's ids."

### D7.3 — Six forged tokens
- **After:** `week7_security_design/02_authn_authz.md`
- **Time:** 45 min · **Type:** failure-first · **Tools:** `pyjwt`
- **Question:** Which JWT mistakes let forged tokens in?
- **Predict:** how many of six forged tokens your first verifier accepts.

**Background.** A **JWT** (JSON Web Token) is three pieces of base64url text separated by dots: `header.payload.signature`. Everybody can read and change the first two pieces. Only the signature shows whether they are original. With **RS256**, the issuer signs with a private key and your service verifies with the public one. With **HS256**, both sides share one secret. A receiver must also check the **claims** (the fields of the payload): `exp` (valid until), `aud` (audience: for which service) and `iss` (issuer: who made it). (More: `week7_security_design/02_authn_authz.md` §3.3 and §3.4.)

You attack your own verifier with tokens that you make yourself, all in one file and without a server.

**Do**

1. Start with this file, `tokens.py` (in the folder `u07-api/`). It creates a key pair and one valid token:

```python
import base64
import json
import time
from collections.abc import Callable
from typing import Any

import jwt
from cryptography.hazmat.primitives.asymmetric import rsa

PRIVATE = rsa.generate_private_key(public_exponent=65537, key_size=2048)
PUBLIC = PRIVATE.public_key()
ISSUER, AUDIENCE = "https://login.example.ch", "payments-api"
NOW = int(time.time())


def claims(**changes: Any) -> dict[str, Any]:
    base = {"sub": "acme", "role": "merchant", "iss": ISSUER, "aud": AUDIENCE, "iat": NOW, "exp": NOW + 600}
    return base | changes


tokens: dict[str, str] = {"valid": jwt.encode(claims(), PRIVATE, algorithm="RS256")}
# your six forged tokens go here


def verify_v1(token: str) -> dict[str, Any]:
    return jwt.decode(token, options={"verify_signature": False})      # reads, but verifies nothing


verifiers: dict[str, Callable[[str], dict[str, Any]]] = {"v1": verify_v1}
for name, token in tokens.items():
    results = []
    for verify in verifiers.values():
        try:
            results.append("ACCEPTED" if verify(token).get("sub") else "no sub")
        except jwt.InvalidTokenError as error:
            results.append(type(error).__name__)
    print(f"{name:16}", *(f"{r:24}" for r in results))
```

2. Add the six tokens. Each one breaks exactly **one** rule and is otherwise correct. That way you see which check catches it:

| Name | How to make it |
|---|---|
| expired | `exp` one hour ago, signed correctly |
| wrong audience | `aud` is `reporting-api`, signed correctly |
| alg none | normal claims, no key, `algorithm="none"` |
| guessed secret | normal claims, HS256 with the key `"secret"` |
| other issuer | `iss` is your staging system, signed correctly (staging uses the same key, a common mistake) |
| edited role | the valid token, with `"role": "admin"` written into the payload, and the *old* signature |

3. Run it with v1 and count.
4. Add `verify_half`, a version that many projects really have: signature with the public key and `algorithms=["RS256"]`, plus `options={"verify_aud": False}`, because without it "the valid token didn't work". Run again.
5. Add `verify_v2`: explicit algorithm list, `audience`, `issuer`, a `leeway` of 30 seconds (tolerated clock difference), and `options={"require": ["exp", "iat", "aud", "iss", "sub"]}`. Run again. The valid token must still be accepted.
6. Remove one argument of v2 at a time and note which token comes in.

**Record**

| Token | v1 | half | v2: which exception |
|---|---|---|---|
| valid | | | |
| expired | | | |
| wrong audience | | | |
| alg none | | | |
| guessed secret | | | |
| other issuer | | | |
| edited role | | | |
| **forgeries accepted** | of 6 | of 6 | of 6 |

<details markdown="1">
<summary><strong>Expected results and why</strong> (open after running)</summary>

| Token | v1 | half | v2: which exception |
|---|---|---|---|
| valid | accepted | accepted | accepted |
| expired | accepted | refused | `ExpiredSignatureError` |
| wrong audience | accepted | **accepted** | `InvalidAudienceError` |
| alg none | accepted | refused | `InvalidAlgorithmError` |
| guessed secret | accepted | refused | `InvalidAlgorithmError` |
| other issuer | accepted | **accepted** | `InvalidIssuerError` |
| edited role | accepted | refused | `InvalidSignatureError` |
| **forgeries accepted** | **6 of 6** | **2 of 6** | **0 of 6** |

- **v1** accepts everything. In PyJWT, `verify_signature: False` also switches off the checks of `exp`, `aud` and `iss`.
- **half** looks secure, because the signature is checked. But a correct signature only says who wrote the token. A token that was made for the reporting service, or by the staging system, opens your payments API.
- PyJWT helps you here: if a token has an `aud` and you pass no `audience`, it raises `InvalidAudienceError`, also for the valid token. The right reaction is to pass the audience, not to switch the check off.
- **The algorithm list** is what stops `none` and HS256. The verifier decides, never the header of the token.

</details>

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. For "alg none": `jwt.encode(claims(), None, algorithm="none")`.
2. For the edited role: split the valid token at the dots. The middle part is base64url without padding, so add `"=" * (-len(part) % 4)` before `base64.urlsafe_b64decode`. Change the dictionary, encode it again, remove the `=` at the end, and join the three parts with dots.
3. Newer PyJWT versions print an `InsecureKeyLengthWarning` for the key `"secret"`. It is right: an HS256 key needs at least 32 random bytes. For this test, ignore it.

</details>

**If it doesn't work:** `ModuleNotFoundError: cryptography` → install `pyjwt[crypto]`; plain `pyjwt` knows only HS256. `module 'jwt' has no attribute 'encode'` → another package called `jwt` is installed; remove it.

**Conclude:** keep the seven tokens as a parametrized test in every service that accepts tokens. A JWT stays valid until `exp`, even if the user was blocked a minute ago. So access tokens live only for minutes, and the longer refresh token is checked on the server.

**Say it:** "Verify the signature with an explicit algorithm list, then exp, aud and iss. My first verifier accepted 6 of 6 forgeries, and one that checked only the signature still accepted 2. And a JWT can't be revoked before it expires, so I keep them short-lived."

### D7.4 — Replay a signed webhook
- **After:** `week7_security_design/03_secrets_crypto_cloud.md`
- **Time:** 40 min · **Type:** failure-first · **Tools:** `flaky_server.py` (`/received`), `hmac`
- **Question:** If the webhook is HMAC-signed, can an attacker still abuse it?
- **Predict:** whether a captured, validly signed request is accepted again 10 minutes later.

**Background.** A **webhook** is an HTTP request that your platform sends to a merchant's server when something happens. The merchant's URL is reachable from the internet, so the merchant must know that the request really comes from you. An **HMAC** is a hash that needs a secret key: `hmac_sha256(secret, message)`. Only somebody who knows the secret can calculate it. It proves the origin and that the message wasn't changed. It doesn't prove that the message is *new*. Sending a recorded valid message again is called a **replay**. (More: `week7_security_design/03_secrets_crypto_cloud.md` §1, "HMAC in practice".)

Imagine that a request body with its headers ends up in a log file that many people can read. In this drill, `flaky_server.py` plays that log: it records every request, and `/received` shows it.

**Do**

1. Write `receiver.py` (in the folder `u07-api/`), the merchant's side, on port 8098 with `POST /webhook`. Version 1 calculates the HMAC of the raw body and compares it with `X-Signature`. If it matches, it adds the amount to a balance and answers `200` with the text `processed credits=N`, where N counts how often it added money. Otherwise it answers `401`. With FastAPI, start it with `uvicorn receiver:app --app-dir u07-api --port 8098`.
2. Write `sender.py`, which gets the URL as its argument. Sender and receiver read the same secret from an environment variable, for example `WEBHOOK_SECRET`. The sender signs this body and sends it: `{"id": "evt_1", "type": "payment.captured", "amount_minor": 4250}`.
3. Record one request:

```bash
python harness/flaky_server.py --port 8099 &
python u07-api/sender.py http://127.0.0.1:8099/webhook
curl -s 'localhost:8099/received?n=1' > captured.json
python -m json.tool captured.json                      # method, path, headers, body
```

4. Save this as `replay.py` (in the folder `u07-api/`). It sends the recorded request to your own receiver, byte for byte, without knowing the secret:

```python
import json
import sys
import urllib.error
import urllib.request

RECEIVER = "http://127.0.0.1:8098/webhook"               # my own receiver, never anything else

with open(sys.argv[1]) as file:
    captured = json.load(file)[-1]                       # the last recorded request
headers = {k: v for k, v in captured["headers"].items() if k.lower() not in ("host", "connection", "content-length")}
request = urllib.request.Request(RECEIVER, data=captured["body"].encode(), headers=headers, method="POST")
try:
    with urllib.request.urlopen(request) as response:
        print(response.status, response.read().decode())
except urllib.error.HTTPError as error:
    print(error.code, error.read().decode())
```

5. Run `python u07-api/replay.py captured.json` three times: the first is the real delivery, the second an immediate copy, and the third a copy after a few seconds. Restart the receiver before each version, so that N starts at 0.
6. Version 2: the sender signs `f"{timestamp}.{body}"` and sends the time as `X-Timestamp`. The receiver checks the signature first, then the age. Read the tolerance from an environment variable: 300 seconds in production, **5 seconds here**, so that you don't have to wait ten minutes. Record a *new* request and run the three deliveries within the right times.
7. Version 3: the receiver also remembers the event id for as long as the tolerance, and answers a known id with `200` and `duplicate`, without adding money.

**Record**

| Receiver | first delivery | copy at once | copy after the tolerance | credits |
|---|---|---|---|---|
| v1 HMAC of the body | | | | |
| v2 + timestamp | | | | |
| v3 + seen ids | | | | |

<details markdown="1">
<summary><strong>Expected results and why</strong> (open after running)</summary>

| Receiver | first delivery | copy at once | copy after the tolerance | credits |
|---|---|---|---|---|
| v1 HMAC of the body | 200 | 200 processed | 200 processed | **3** |
| v2 + timestamp | 200 | 200 processed | 401 | **2** |
| v3 + seen ids | 200 | 200 duplicate | 401 | **1** |

- **v1:** the copy is identical, so its signature is correct, today and in a year.
- **v2** closes the long window. Changing `X-Timestamp` to the current time doesn't help the attacker, because the timestamp is inside the signed text. But inside the tolerance the copy still counts.
- **v3** closes the short window. The timestamp and the ids need each other: without the age limit you would have to store every id for ever.

Why answer a duplicate with `200`? Honest senders repeat too, when they get no answer in time. An error would make them repeat again and again.

</details>

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. Sign and verify the **raw bytes**. In FastAPI use `await request.body()`. If you parse the JSON and write it again, the spaces change and the signature no longer fits.
2. `hmac.new(secret, message, hashlib.sha256).hexdigest()` calculates it. Compare with `hmac.compare_digest(a, b)`, never with `==`: a normal comparison stops at the first wrong character, and its duration can tell an attacker how much was right.
3. Parse the body and the timestamp only after the signature is correct, and handle a missing or non-numeric header as a `401`.
4. A Python set for the ids is enough here. In a real service, insert the id into a table with a unique key **in the same transaction** as the effect. Otherwise two copies at the same moment both pass, or a crash in between loses the event.

</details>

**If it doesn't work:** every request gives `401` → print the bytes that both sides sign and compare them. `KeyError` for a header → names in `captured.json` can have another case (`X-signature`); web frameworks ignore the case, a normal dictionary doesn't.

**Conclude:** authenticity, freshness and uniqueness are three properties, and each needs its own mechanism: signature, timestamp, stored id.

**Say it:** "A signature proves who sent it, not when. Signing a timestamp with the body and rejecting old or already-seen messages stops replays — the same scheme Stripe-style webhooks use."

### D7.5 — Choose a password-hash cost with a stopwatch
- **After:** `week7_security_design/02_authn_authz.md`
- **Time:** 30 min · **Type:** measurement · **Tools:** `argon2-cffi` or `bcrypt`, `hashlib`
- **Question:** Why not SHA-256 for passwords, and how do you pick the cost?
- **Predict:** hashes per second for SHA-256 vs bcrypt cost 12 vs Argon2id defaults on your laptop.

**Background.** This drill belongs to `week7_security_design/02_authn_authz.md` §2, where password storage is explained. Assume that one day somebody steals the table with the password hashes. They guess passwords offline, on their own hardware, and compare the hashes. A fast hash such as SHA-256 allows an enormous number of guesses per second. A **password hash** (Argon2id, scrypt, bcrypt) is slow on purpose, and you choose how slow: the **cost**. In bcrypt, each step of the cost doubles the time. Argon2id has three settings: memory, passes over the memory, and parallel lanes. The memory matters because graphics cards have many small cores but little memory for each.

**Do**

1. Save this timing frame as `hash_cost.py` (in the folder `u07-api/`), and add the calls for the other algorithms:

```python
import hashlib
import time
from collections.abc import Callable

PASSWORD = b"correct horse battery staple"


def measure(label: str, function: Callable[[], object], times: int) -> None:
    start = time.perf_counter()
    for _ in range(times):
        function()
    seconds = (time.perf_counter() - start) / times
    print(f"{label:34}{seconds * 1000:10.4f} ms {1 / seconds:12,.1f} per second")


measure("sha256", lambda: hashlib.sha256(PASSWORD).digest(), 100_000)
# bcrypt with cost 10, 12, 14: bcrypt.hashpw(PASSWORD, bcrypt.gensalt(cost)), 5 times each
# Argon2id: PasswordHasher().hash(PASSWORD), 20 times, then with other parameters
```

2. For Argon2id (`from argon2 import PasswordHasher`), measure the defaults, the OWASP minimum `PasswordHasher(time_cost=2, memory_cost=19456, parallelism=1)`, the defaults with `parallelism=1`, and larger values until you are near 250 ms. `memory_cost` is in KiB, so 65,536 means 64 MiB.
3. Choose the setting for a login service. Then calculate its capacity: logins per second and core = 1 / (time in seconds × lanes), and memory = simultaneous logins × memory cost.
4. Calculate the attack. A graphics card tries about 10¹⁰ SHA-256 hashes per second. How long does it need for all passwords of 8 characters from a–z and 0–9 (36⁸ ≈ 2.8 × 10¹²)? And at 1,000 guesses per second?

**Record**

| Algorithm | setting | ms per hash | hashes/s |
|---|---|---|---|
| SHA-256 | – | | |
| bcrypt | cost 10 / 12 / 14 | | |
| Argon2id | OWASP minimum | | |
| Argon2id | library defaults | | |
| Argon2id | my choice: | | |

<details markdown="1">
<summary><strong>Expected results and why</strong> (open after measuring)</summary>

| Algorithm | setting | ms per hash | hashes/s |
|---|---|---|---|
| SHA-256 | – | 0.0003 | 3,300,000 |
| bcrypt | cost 10 | 58 | 17 |
| bcrypt | cost 12 | 235 | 4.3 |
| bcrypt | cost 14 | 920 | 1.1 |
| Argon2id | 19 MiB, 2 passes, 1 lane (OWASP minimum) | 15 | 68 |
| Argon2id | 64 MiB, 3 passes, 4 lanes (library defaults) | 33 | 31 |
| Argon2id | 64 MiB, 3 passes, 1 lane | 104 | 9.6 |
| Argon2id | 256 MiB, 4 passes, 4 lanes | 168 | 5.9 |

(Argon2id was measured by calling the C library directly, on four cores.)

- SHA-256 is about 750,000 times faster than bcrypt with cost 12. For a checksum that is good, and for passwords it is the problem.
- Four lanes make one login faster because four cores work on it. They don't make it cheaper: 33 ms × 4 lanes is about the same CPU time as the 104 ms with one lane. So the capacity is roughly 8 to 10 logins per second and core in both cases.
- **The attack:** 2.8 × 10¹² / 10¹⁰ = 280 seconds, against 2.8 × 10⁹ seconds or about 89 years at 1,000 guesses per second.
- **250 ms is a budget, not a law.** 100 to 500 ms is usual. More memory at the same time is better than more passes. Check the memory: 50 simultaneous logins × 256 MiB = 12.5 GiB would stop a small server, and 50 × 64 MiB = 3.1 GiB may be fine.

</details>

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. Create the salt for bcrypt outside the lambda, or you measure `gensalt` too. It is fast, but the habit is good.
2. Run it on the kind of machine that will do the work. A small cloud instance can be several times slower than your laptop.
3. API keys are different. A key with 32 random bytes can't be guessed at any speed, so a fast SHA-256 is right there, as in `app.py`. Slow hashes compensate for *weak* secrets that people choose.

</details>

**Conclude:** write the chosen parameters into the configuration, not only into the code. The stored hash contains its own parameters, so you can raise them later and store a new hash at the next login (`check_needs_rehash` in `argon2-cffi`).

**Say it:** "Fast hashes are the problem: millions per second means millions of guesses per second. A slow, memory-hard hash like Argon2id at ~250 ms makes offline cracking expensive; the cost is CPU on login, which I rate-limit anyway."

### D7.6 — Estimate, then measure
- **After:** `week7_security_design/04_system_design_method.md`
- **Time:** 40 min · **Type:** calibration · **Tools:** `hammer.py`, your P1.1 service
- **Question:** How good are your back-of-envelope numbers?
- **Predict:** requests/second per core for your P1.1 transfer endpoint (atomic variant), and the bottleneck.

**Background.** A back-of-envelope estimate needs only two ideas:

- **Little's law:** work in progress = throughput × time per request. Turned around: maximum throughput = number of parallel places / time that each request occupies one.
- **The bottleneck** is the resource with the *smallest* maximum. Calculate each one separately and take the minimum.

For the transfer endpoint there are three candidates: the CPU of the Python process (one core, because of the GIL), the pool of threads and connections (40 threads in FastAPI's default), and the commit in PostgreSQL. (More: `week7_security_design/04_system_design_method.md` §2.)

**Do**

1. Fill in this table **before** you measure. Use your own numbers from earlier units if you have them, otherwise the ones given:

```text
A  Python CPU per request      about 1 to 2 ms             max = 1 / A
B  database round trips        BEGIN, 2 × UPDATE, COMMIT = 4 × about 0.5 ms (Docker on a laptop)
C  commit waits for the disk   about 1 to 5 ms             (measured in drill D0.8)
   time per request in the pool = B + C + A                max = 40 threads / (A + B + C)
D  hot row                     lock held from the first UPDATE to the end of the commit
                                                            max = 1 / lock time, for each hot account
```

Write down the estimate, the bottleneck, and the p50 at low load.

2. Start the atomic variant of P1.1 with a fresh table (the setup is in `practice/U01_databases.md`, project P1.1):

```bash
export DSN=postgresql://lab:lab@127.0.0.1:5432/lab
dc exec -T postgres psql -U lab lab < p1-1-lose-money/reset.sql
VARIANT=atomic uvicorn service:app --app-dir p1-1-lose-money --port 8001 --log-level warning
```

3. Raise the load step by step. With `--rps` the requests start at fixed times, as with real users. `-c 100` is the maximum number of simultaneous requests:

```bash
for r in 100 300 1000; do
  python harness/hammer.py http://127.0.0.1:8001/transfers -X POST \
    -d '{"from": {rand:1000}, "to": {rand:1000}, "amount": 1}' -c 100 --rps $r -t 15
done
```

4. During each run, look at two places. In `top`, find the CPU of the `uvicorn` process (100% is one core). And ask PostgreSQL what its connections are doing:

```bash
dc exec postgres psql -U lab lab -c "SELECT state, wait_event_type, wait_event, count(*) FROM pg_stat_activity WHERE datname = 'lab' GROUP BY 1, 2, 3 ORDER BY 4 DESC"
```

Many rows `idle` with `ClientRead` mean that PostgreSQL waits for Python. `Lock` means waiting for a row, and an event with `Wal` in its name means waiting for the write-ahead log, so for the disk.

5. Find the maximum without `--rps`: `-c 50 -t 15`. Repeat with `{rand:2}` in both places for the hot case. There, half of the requests have the same source and target and get a `400` at once, so count only the answers with status 200.

**Record**

| Load | throughput reached | p50 | p99 from schedule | CPU of uvicorn | main wait in PostgreSQL |
|---|---|---|---|---|---|
| 100 rps | | | | | |
| 300 rps | | | | | |
| 1,000 rps | | | | | |
| maximum, spread / hot | | | | | |

Then: estimate = ____, measured = ____, factor = ____, bottleneck estimated / real = ____.

<details markdown="1">
<summary><strong>Worked estimate and expected pattern</strong> (open after measuring)</summary>

This is a calculation, not a measurement:

```text
A = 1.5 ms                                     Python:  1 / 0.0015 s       ≈   670 per second
B = 4 × 0.5 = 2 ms,  C = 2 ms                  pool:   40 / 0.0055 s       ≈ 7,300 per second
lock on a hot row ≈ 1 or 2 round trips + commit ≈ 3 ms:  1 / 0.003 s       ≈   330 per second and account
```

- **Spread load:** the smallest number is the Python CPU. Expect some hundred requests per second, `uvicorn` near 100%, and PostgreSQL mostly `idle` / `ClientRead`. At 1,000 rps the server can't follow. Then `hammer.py` warns that p99 *from schedule* is much worse than the normal p99. The queue grows as long as the test runs.
- **Hot load:** the row lock is the limit, `uvicorn` is no longer at 100%, and `Lock` appears in the list of waits.
- **The next step follows from the bottleneck.** Limited by Python: more processes (`--workers 4`). Limited by the lock: more processes change nothing.
- `hammer.py` itself is not the limit. Against `flaky_server.py` without latency it reached about 13,000 requests per second in the test machine.

A factor of 2 between estimate and measurement is good, and up to 5 is still useful. If you are wrong by 10 or more, one of your assumptions is wrong, and finding out which one is the real result of the drill.

</details>

**If it doesn't work:** `409` appears → an account is empty; load `reset.sql` again. `400` for a few requests is normal: source and target were the same. In Docker on macOS, a round trip can take 1 ms or more, so measure it with `\timing on` and `SELECT 1` in `psql` from outside the container, or with a loop of 1,000 `SELECT 1` in Python.

**Conclude:** an estimate chooses the design ("one server is enough", "this needs a queue"). A measurement sizes it ("four processes"). Keep both numbers in the evidence file, because the difference teaches you more than either.

**Say it:** "I estimated N rps from four round trips of ~0.5 ms, a commit, and ~1.5 ms of Python per request; I measured M, limited by … I use estimates to choose the design and measurements to size it."

---

## Practice day

Before each project, create its evidence file with `python harness/evidence.py new <folder> --unit U7 --project P7.1 --title "…"` and write Question and Hypothesis. The variables and the shortcut `dc` come from the setup at the top of this file. If you have time for only one project, take P7.1.

### P7.1 — Attack, then secure, the merchant API
- **Type:** failure-first · **Time:** 150 min · **Tools:** your attack script, `hammer.py`, Redis
- **Question:** "How would you secure a public payments API?"
- **Hypothesis to write first:** findings your attack script reports against the current API.

**Background.** The drills looked at one hole each. A real API has many routes, and the usual bug is the *one* route where somebody forgot the check. So you write a script that attacks **all** routes of your own API, run it before and after the fix, and keep it as a regression test. The layers that you add:

- **API keys**: long random strings that identify a merchant's server. The database stores only their hash.
- **Tenant isolation**: each query is limited to the caller's merchant. **Row-level security** (RLS) is a PostgreSQL feature that adds this condition inside the database.
- **Rate limit**: a maximum number of requests per key. A **token bucket** holds up to N tokens and refills at a fixed rate, and each request takes one. So short bursts are allowed and long floods are not. (More: `tooling/11_scalability.md` §6.)
- **Fail open / fail closed**: what happens when the limiter itself is broken. Open means all requests pass, closed means all are refused.
- **Threat model** with **STRIDE**: six kinds of threat, one letter each. (More: `week7_security_design/01_owasp_web_security.md` §6.1.)

**Prepare** (15 min)

1. Create the project folder, copy the application into it, and stop the old uvicorn:

```bash
python harness/evidence.py new p7-1-secure-api --unit U7 --project P7.1 --title "Attack, then secure, the merchant API"
cp -R u07-api/. p7-1-secure-api/
uvicorn app:app --app-dir p7-1-secure-api --reload --reload-dir p7-1-secure-api --port 8000
```

2. Put the *wrong* versions of the drills back: f-string, `WHERE id`, `verify_v1`, and signature without a timestamp. Add three things, so that there is something to attack:
    - `GET /merchants/{merchant}/balance` and `GET /refunds/{id}`, also without an owner check (a table `refunds` with the same pattern of odd and even ids)
    - a second kind of login: if the bearer token contains two dots, treat it as a JWT and use its `sub` as the merchant. The dashboard uses JWTs and the merchants' servers use API keys
    - `POST /webhook`, the receiver of D7.4, for events of the acquirer
3. Start Redis and the proxy in front of it. Toxiproxy is a program that disturbs connections on command. Your application connects to the *proxy*, on port 16379:

```bash
dc up -d
export REDIS_URL=redis://127.0.0.1:16379/0
dc exec redis redis-cli PING                                  # PONG
```

**Build the attack first** (40 min). `attack.py` in the same folder. This frame contains the safety check, the result type and the table. Each check is one function that you write:

```python
import sys
from collections.abc import Callable
from dataclasses import dataclass
from urllib.parse import urlsplit

BASE = "http://127.0.0.1:8000"
if urlsplit(BASE).hostname not in ("127.0.0.1", "localhost"):
    sys.exit("this script only runs against my own machine")


@dataclass(frozen=True)
class Finding:
    check: str
    route: str
    detail: str                                               # with a number: "500 of 500 foreign ids readable"


def check_bola() -> list[Finding]:
    """For each route with an id: call it with acme's key and globex's ids. Any 200 is a finding."""
    raise NotImplementedError


# check_injection()   each query parameter × the inputs of D7.1; compare the number of rows with a normal value
# check_tokens()      each route × the six forged tokens of D7.3; any 200 is a finding
# check_rate_limit()  many requests from one key; a finding if there is no 429
# check_replay()      the captured webhook of D7.4, sent twice; a finding if it was processed twice
CHECKS: list[Callable[[], list[Finding]]] = [check_bola]

findings = [finding for check in CHECKS for finding in check()]
for f in findings:
    print(f"{f.check:12} {f.route:34} {f.detail}")
print(f"{len(findings)} finding(s)")
sys.exit(1 if findings else 0)                                # so that a CI pipeline can use it
```

Take the list of routes from the application, not from your memory: `GET /openapi.json` contains every path of a FastAPI application, with its parameters. For the rate limit you can start `hammer.py` from Python with `subprocess.run`, or do it by hand:

```bash
python harness/hammer.py http://127.0.0.1:8000/payments/1 -H 'Authorization: Bearer KEY_A' -c 50 --rps 1000 -t 10
```

**Break it** (10 min). Commit and tag the API as `p7.1-wrong`. Run `python p7-1-secure-api/attack.py` through `evidence.py run`, so that the table is saved:

```bash
python harness/evidence.py run p7-1-secure-api --label "before" -- python p7-1-secure-api/attack.py
```

**Decisions you make live** (20 min, written before the fix)

1. API keys: format (prefix + random), stored hashed, scoped (read/write), rotatable — vs OAuth2 client credentials for merchants.
2. Tenant isolation: repository-level scoping, Postgres row-level security, or both?
3. Rate limiting: per key, token bucket in Redis (atomic Lua or `INCR` + expiry?), what the client sees (429 + `Retry-After`).
4. Fail-open or fail-closed when Redis is down — for a payments API?
5. Threat model: write STRIDE for the "create payment" flow — one row per letter.

For decision 1: in **OAuth2 client credentials**, the merchant's server exchanges an id and a secret for a token that is valid for a short time, and sends only this token to the API.

**Fix and re-measure** (50 min)

1. Fix one check after the other and run `attack.py` after each. The order that removes the most risk first: injection, BOLA, tokens, replay, rate limit.
2. Measure what the layers cost. Use a load that the server can handle easily, or you measure the queue. Compare the version without authentication and limiter with the final one:

```bash
python harness/hammer.py http://127.0.0.1:8000/payments/1 -H 'Authorization: Bearer KEY_A' -c 10 --rps 50 -t 20
```

3. Now break the limiter. A `timeout` toxic with `timeout=0` lets no data through and keeps the connection open: Redis is neither reachable nor "refused". `toxic clear` removes it:

```bash
python harness/chaos.py toxic add redis timeout timeout=0
python harness/hammer.py http://127.0.0.1:8000/payments/1 -H 'Authorization: Bearer KEY_A' -c 10 -t 10 --timeout 5 --timeline
python harness/chaos.py toxic clear redis
```

Do this once with a Redis client without a timeout, and once with `socket_timeout=0.05`, `socket_connect_timeout=0.05` and your decision 4.

**Record**

| Check | findings before | findings after |
|---|---|---|
| BOLA | | |
| injection | | |
| tokens | | |
| rate limit: accepted of ~10,000 | | |
| replay | | |

| Situation | p50 | p99 | successful requests/s |
|---|---|---|---|
| no authentication, no limiter | | | |
| all layers | | | |
| Redis silent, no client timeout | | | |
| Redis silent, 50 ms timeout + my decision | | | |

<details markdown="1">
<summary><strong>Expected results and why</strong> (open after measuring)</summary>

| Check | before | after |
|---|---|---|
| BOLA | each route with an id: 500 of 500 foreign payments | 0 |
| injection | `merchant` and `sort` | 0 |
| tokens | 6 of 6 on every route | 0 |
| rate limit | 10,050 of 10,050 accepted | 1,024 accepted, 9,026 × `429` |
| replay | processed twice | `duplicate` |

The numbers for the rate limit were measured with an in-memory token bucket of 100 per second and a burst of 20. Your server is slower than the stand-in, so `hammer.py` finishes fewer requests in total, but the number of accepted ones after the fix should be the same. Check them: 20 + 100 × 10.05 s = 1,025. If you accept many more, the bucket is not atomic or each process has its own.

- **Overhead (estimate):** the key lookup in PostgreSQL and the limiter in Redis are one round trip each, so expect 1 to 3 ms more on a laptop with Docker. In the stand-in, where both were in memory, the difference was smaller than the noise (p50 0.9 and 1.0 ms). So network round trips cost you time here, and SHA-256 doesn't.
- **Redis silent, no timeout:** every request waits for the limiter, and the throughput falls to zero. A protection layer has taken down the whole API. This is worse than a Redis that refuses connections, which gives an error at once.
- **With 50 ms:** each request is about 50 ms slower, or more if your client library retries. A **circuit breaker**, which stops asking after some failures, removes even that.

</details>

<details markdown="1">
<summary><strong>Model answers for the decisions</strong> (open after writing yours)</summary>

1. `pk_live_` + 32 random bytes from `secrets.token_urlsafe(32)`. The prefix shows what it is, so that scanners find leaked keys in repositories. Store SHA-256 of the key, a short visible beginning for the user interface, the scopes, and the time of the last use. Allow two active keys per merchant, so that they can change without an interruption. OAuth2 client credentials are better when tokens must expire quickly or when many services must check them without your database. They cost a token server and more work for each merchant. For server-to-server payments, keys are the usual start.
2. Both. The repository gives clear code and a `404`. RLS catches the query that goes around the repository. The price is that each transaction must set the current merchant.
3. A token bucket per key in a Lua script. Redis executes a script as one step, so two servers can't both take the last token. `INCR` with an expiry is simpler and allows up to twice the limit at the border between two windows. The client gets `429` and `Retry-After` in seconds.
4. Neither pure form. Closed means that a broken cache stops all payments. Open means no protection exactly when something is wrong. Use a short timeout and then a local bucket in each process, with the limit divided by the number of processes, plus an alert. For the login endpoint, fail closed is defensible.
5. One possible table:

| Letter | Threat in "create payment" | Control |
|---|---|---|
| S spoofing | a stolen API key | rotation, scopes, alert on a new network |
| T tampering | amount changed on the way or in a webhook | TLS, HMAC with timestamp |
| R repudiation | "we never made this refund" | append-only audit log with key id and time |
| I information disclosure | reading foreign payments, SQL errors in answers | tenant in each query, generic error messages |
| D denial of service | a flood from one key | rate limit, timeouts, maximum body size |
| E elevation of privilege | a read-only key creates payments | scope check per route, tested by `attack.py` |

</details>

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. Loop over `openapi["paths"].items()`. A path with `{` has an id. The list `parameters` of each method shows the query parameters (`"in": "query"`).
2. A check needs a **positive control**: first call the route with acme's own id and expect `200`. Otherwise a route that always answers `500` looks secure.
3. The Lua script of `tooling/11_scalability.md` §6.3 is complete. Give the limiter the merchant or key id, not the raw key, so that the secret doesn't appear in Redis.
4. In `redis-py`, a client made with `Redis.from_url(...)` doesn't repeat failed commands by default. A client made with `Redis(host=...)` does, in version 8 up to ten times with growing waits. Then 50 ms become many seconds. Set `retry` yourself, whatever you use.
5. The limiter and the authentication are FastAPI dependencies. If you add them with `FastAPI(dependencies=[...])`, they apply to every route, also to the one that somebody adds next month.
6. For RLS, connect as the user `api` from D7.1. The owner of a table and superusers are not restricted by default. `week7_security_design/02_authn_authz.md` §5.4 shows the policy.

</details>

**Failure cases to provoke:** a new route without a check (does `attack.py` find it without a change?); a second uvicorn process (`--workers 2`) with an in-memory limiter: how many requests are accepted now?; a wrong key 1,000 times: does your limiter count *failed* logins too?

**If it doesn't work:** `toxic add` answers with an error → Toxiproxy isn't running, or a toxic with this name exists; run `toxic clear redis` first. `dc ps` lists the services.

**Done when**

- [ ] Findings before/after (target: 0 after)
- [ ] p50/p99 overhead of the security layers
- [ ] The Redis-down decision with its consequence measured
- [ ] `evidence.py check` passes

**Conclude:** zero findings means that your five checks find nothing. It doesn't mean that the API is secure. Write down what the script can't see: business rules such as "refund more than the payment", secrets in logs, outdated packages.

**Say it:** "From the edge to the data: TLS, hashed and scoped API keys, a rate limit per key, validation, queries limited to the tenant with row-level security behind them, and signed webhooks with a timestamp. I wrote a script that attacks every route of my own API. Before the fix one key could read all 500 payments of another merchant, and afterwards none. When Redis hung, a missing timeout stopped the whole API, so the limiter now falls back to a local bucket."

**Feeds the lab:** pypay authentication, tenant scoping, webhook signing.

### P7.2 — A design doc with one assumption proven
- **Type:** build + calibration · **Time:** 150 min · **Tools:** the 40-minute method in `04_system_design_method.md`, `hammer.py`, `explain_diff.py`
- **Question:** "Design merchant payment-status notifications for 2 000 merchants and 5 000 payments per second at peak."
- **Hypothesis to write first:** the one assumption most likely to be wrong in your design, and the number that would break it.

**Background.** A design is a list of assumptions with boxes around them. Most are harmless. One or two decide whether the design works, and those can often be tested in an hour with a **thin slice**: the smallest program that contains only the risky part. Words that you need here:

- **Outbox**: a table to which the service writes the event in the same transaction as the payment. A **relay** reads the table and passes the events on. So no event is lost between the database and the queue. (More: `week4_architecture/02_pubsub_messaging.md` §3.)
- **`FOR UPDATE SKIP LOCKED`**: lock the selected rows and pass over the rows that another worker has locked. So several relays can share one table.
- **Bulkhead**: a fixed limit of resources per merchant, for example 20 simultaneous calls, so that one slow merchant can't use up everything.

**Write** (60 min). A design doc of two pages, following §1 of `week7_security_design/04_system_design_method.md`, with the numbers card from §2. Use this outline:

```text
1. Requirements      in scope, not in scope, promises (never lose an event? how late may it be?)
2. Estimates         events/s, average and peak · storage per day · calls in progress · connections
3. API and events    the event as JSON, the headers, what the merchant must answer
4. Data model        outbox, deliveries (status, attempts, next_attempt_at)
5. Flow              one payment from the commit to the merchant's 200
6. Failure modes     the merchant is slow / down / answers 500 · a relay dies · the queue is full
7. Rejected          at least two alternatives, each with its reason
8. Assumptions       each with the number at which the design breaks
```

Do the estimates on paper. Assume two status changes per payment and 200 ms for a normal merchant to answer.

**Choose the assumption** (10 min). For each line of section 8 ask two questions: how likely is it that I'm wrong, and how much of the design changes then? Test the one with the highest product.

**Prove one assumption** (60 min). Two complete starting points:

**Slice A: "4 relays with SKIP LOCKED move 10,000 events per second out of a PostgreSQL outbox."** Create the table with a million waiting events, `outbox.sql` (in the folder `p7-2-design/`):

```sql
DROP TABLE IF EXISTS outbox;
CREATE TABLE outbox (
    id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    merchant_id   int    NOT NULL,
    payload       jsonb  NOT NULL,
    published_at  timestamptz
);
INSERT INTO outbox (merchant_id, payload)
SELECT 1 + g % 2000, jsonb_build_object('payment', g, 'status', 'captured') FROM generate_series(1, 1000000) g;
CREATE INDEX outbox_pending ON outbox (id) WHERE published_at IS NULL;
VACUUM ANALYZE outbox;
```

```bash
export OUTBOX_DSN=postgresql://lab:lab@127.0.0.1:5432/u7
dc exec -T postgres psql -U lab u7 < p7-2-design/outbox.sql
```

The relay is yours. It connects with `OUTBOX_DSN`. Start it as separate processes, 1, 2, 4 and 8 of them, with batch sizes 1, 10, 100 and 1,000:

```text
relay(batch, seconds):
    until the time is over:
        begin transaction
        rows = select id, payload where published_at is null order by id limit batch, for update skip locked
        publish(rows)                       # first: nothing. Then: sleep 2 ms, as if a broker had confirmed
        update outbox set published_at = now() where id = any(ids)
        commit
    print events per second
```

Check that no event was taken twice: the sum over all relays must equal `SELECT count(*) FROM outbox WHERE published_at IS NOT NULL`. Look at the plan of the `SELECT` with `python harness/explain_diff.py --dsn "$OUTBOX_DSN" capture claim "SELECT id, payload FROM outbox WHERE published_at IS NULL ORDER BY id LIMIT 100"` and then `python harness/explain_diff.py show claim`.

**Slice B: "one dispatcher process holds 2,000 simultaneous calls to merchants."** This program plays the merchants. Save it as `merchants.py` (in the folder `p7-2-design/`):

```python
"""Answers every HTTP request with 200 after a delay. Usage: python merchants.py PORT DELAY_MS"""
import asyncio
import sys

PORT, DELAY = int(sys.argv[1]), float(sys.argv[2]) / 1000


async def handle(reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
    try:
        while True:
            head = await reader.readuntil(b"\r\n\r\n")
            length = 0
            for line in head.split(b"\r\n"):
                if line.lower().startswith(b"content-length:"):
                    length = int(line.split(b":")[1])
            await reader.readexactly(length)
            await asyncio.sleep(DELAY)
            writer.write(b"HTTP/1.1 200 OK\r\nContent-Length: 2\r\n\r\nok")
            await writer.drain()
    except (asyncio.IncompleteReadError, ConnectionError):
        pass                                                  # the client has closed the connection
    finally:
        writer.close()


async def main() -> None:
    server = await asyncio.start_server(handle, "127.0.0.1", PORT, backlog=4096)
    await server.serve_forever()


asyncio.run(main())
```

Your dispatcher keeps N calls in progress for ten seconds and prints calls per second. Measure N = 200, 1,000, 2,000 and 4,000 against `merchants.py 9100 200`. Then start a second one, `merchants.py 9101 10000`, for slow merchants: send 10% of the calls to it, first with one common limit of 2,000 calls, then with a separate limit for each merchant.

```bash
ulimit -n 10000                             # in both terminals: each connection needs a file descriptor
python p7-2-design/merchants.py 9100 200
```

**Decisions you make live**

1. Which assumption to test (the riskiest one, not the easiest).
2. What you change in the doc when the number disagrees.

**Record**

| Assumption | estimate | measured | number that would break the design | change in the doc |
|---|---|---|---|---|
| | | | | |

| Slice A: relays × batch | events/s | taken twice |
|---|---|---|
| 1 × 1 | | |
| 4 × 1 | | |
| 1 × 100 | | |
| 4 × 100 | | |

| Slice B: calls in progress | calls/s | ideal (N / 0.2 s) | CPU |
|---|---|---|---|
| 200 / 1,000 / 2,000 / 4,000 | | | |
| 2,000 with 10% slow, common limit | | | |
| 2,000 with 10% slow, limit per merchant | | | |

<details markdown="1">
<summary><strong>Model estimates for the design doc</strong> (open after writing yours)</summary>

```text
events       5,000 payments/s × 2 status changes        = 10,000 events/s at peak
average      peak / 5                                   =  2,000 events/s = 173 million per day
storage      173 M × 1 KB                               = 173 GB per day, so delete after some days
in progress  10,000/s × 0.2 s  (Little's law)           =  2,000 calls at the same time
per merchant 10,000 / 2,000                             =  5 events/s on average, but not evenly:
largest      if one merchant has 10% of the traffic     =  1,000 events/s × 0.2 s = 200 calls at the same time
slow         the same merchant answers in 10 s          =  1,000 × 10 = 10,000 calls: five times the whole system
```

The last line is the most important one of the design. It says that a common pool can't work and that each merchant needs its own limit, its own waiting list and a timeout. Many people calculate the first line and stop.

**Alternatives to reject:** calling the merchant inside the payment request (the customer waits for a foreign server); polling by the merchants (2,000 merchants × every 2 s = 1,000 requests/s, mostly for nothing, though useful as a fallback); one queue per merchant in the broker (possible, but 2,000 queues must be managed; a `next_attempt_at` column and a limit per merchant is simpler).

</details>

<details markdown="1">
<summary><strong>Expected results and why</strong> (open after measuring)</summary>

**Slice A (estimate, not measured).** With batch size 1, every event pays for the round trips and one commit, about 4 to 5 ms with a disk that really flushes. That is some 200 per second for each relay, and four relays reach perhaps 800 to 1,000. **The assumption fails.** With a batch of 100, the same transaction moves 100 events, so one relay can reach several thousand per second and four relays the target. The number of relays was the wrong thing to discuss. The batch size decides. The new question for the doc: if a relay dies in the middle, up to 100 events are sent twice, so the merchant must be able to recognise duplicates by the event id.

**Slice B (measured, one asyncio process with simple sockets):**

| Calls in progress | calls/s | ideal | CPU | extra memory |
|---|---|---|---|---|
| 200 | 975 | 1,000 | 4% | 2 MB |
| 1,000 | 4,875 | 5,000 | 11% | 4 MB |
| 2,000 | 9,704 | 10,000 | 20% | 8 MB |
| 4,000 | 19,207 | 20,000 | 29% | 15 MB |

The assumption holds with plenty of room, because waiting costs almost nothing in an event loop. With a real HTTP client, TLS and signatures, expect clearly more CPU, maybe 5 to 10 times. Measure it before you promise one process.

**With 10% slow calls and one common limit**, the average duration is 0.9 × 0.2 + 0.1 × 10 = 1.18 s, so the throughput should fall to about 2,000 / 1.18 = 1,700 calls per second. Measured: 1,817, less than a fifth of before. All merchants suffer. With a limit per merchant, only the slow one waits.

</details>

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. Slice A: `multiprocessing.Process` or four terminals. Threads in one Python process share one core and would measure the GIL. The partial index `outbox_pending` contains only unpublished rows.
2. Reset between runs: load `outbox.sql` again. Many updated rows leave dead row versions behind and slow down later runs. That effect is real in production too, and worth a line in the doc.
3. Slice B: N tasks, and each repeats "send, wait for the answer, count" on its own connection until the time is over. Open the connections in groups of 100, or some attempts wait for a second.
4. For the limit per merchant: a dictionary with one `asyncio.Semaphore` for each merchant. A task that waits for a slow merchant must not hold a place of the common limit at the same time.
5. Project P2.2 in `practice/U02_python.md` is a complete dispatcher with bulkheads. If you have built it, use it as slice B.

</details>

**If it doesn't work:** `Too many open files` → `ulimit -n 10000` in the same terminal. Slice A stops early → all million events are published; load the table again.

**Done when**

- [ ] Doc written; estimate vs measured for the tested assumption
- [ ] The doc updated with what the measurement changed
- [ ] `evidence.py check` passes

**Conclude:** a design doc with one measured number is stronger than one with ten boxes. In the interview, name the riskiest assumption yourself, before somebody asks.

**Say it:** "At 5,000 payments per second I expect 10,000 events and, with 200 ms per merchant, 2,000 calls in progress. An outbox and relays bring the events to dispatchers with a limit per merchant, because one large merchant that answers in 10 seconds would otherwise need 10,000 places. I tested the riskiest assumption with a thin slice: N relays moved M events per second, and the batch size mattered more than the number of relays."

**Feeds the lab:** pypay's `docs/ARCHITECTURE.md` gains a "validated assumptions" section.

---

## Exam gate

`python harness/evidence.py status .` lists all evidence files with ✓ or the number of gaps.

- [ ] D7.2 and D7.3 done
- [ ] P7.1 passes `evidence.py check`; P7.2 at least drafted
- [ ] Then: `exams/EXAM_week7.md`
