# Day 44 — Authentication & Authorization: Sessions, JWT, OAuth2, RBAC

> **"How does login work?" is the most underestimated interview question.** Everyone has implemented it; few can explain it end-to-end. And the JWT-vs-session decision is a perfect senior trade-off question — there is no universally right answer, only context.

**The path through this chapter.** First two words that must not blur (§1). Then how a user proves who they are, with passwords and passkeys (§2). Then how the server *remembers* that proof between requests, with sessions or tokens (§3). Then how one system vouches for a user to another, with OAuth and OpenID Connect (§4). Then what the user may do (§5), and how programs, not people, authenticate (§6).

The examples need Python with `cryptography`, and `pyjwt` for one of them: `uv add "pyjwt[crypto]"`.

---

## 1. First, the vocabulary that must never blur

- **Authentication (authn):** who are you? The result is an identity: "this request comes from user 42".
- **Authorization (authz):** what may you do? The input is that identity, an action and an object. The result is yes or no.

Think of a hotel. Reception checks your passport: authentication. Your key card opens room 214 and not room 215: authorization. A guest with a perfect passport must still not enter another room.

The two fail in different ways, and HTTP has a status code for each:

| Status | Official name | Meaning | What the client should do |
|---|---|---|---|
| **401** | Unauthorized (misleading name) | I do not know who you are: credentials missing, wrong or expired | log in or refresh the token, then retry |
| **403** | Forbidden | I know who you are, and you may not do this | do not retry with the same identity |
| **404** | Not Found | nothing here *that you may know about* | nothing |

A 401 response must include a `WWW-Authenticate` header that names the expected method, for example `WWW-Authenticate: Bearer error="invalid_token"`.

Getting these two right instantly is table stakes. Explaining that 404 is sometimes returned instead of 403 *to avoid confirming that a resource exists* is the senior garnish. Use 404 for objects of another tenant. Use 403 when the user can see the object and lacks a right, because then a clear message helps ("ask a manager to approve").

Two more terms you will need. A **principal** is any identity that can act: a person, a service, a scheduled job. A **credential** is what it presents to prove the identity: a password, a token, a key.

---

## 2. Password storage — the layered answer

### 2.1 The threat: assume the table will be stolen

Password storage is designed for one bad day: somebody has a copy of your `users` table, from an injection bug, a lost backup or a dishonest employee. They now guess offline, on their own hardware, without your rate limits. People also reuse passwords, so your leak opens accounts on other sites.

Each step of the usual ladder fails for a reason:

1. **Plain text.** Every password is lost at once.
2. **Encrypted.** Encryption is reversible by design. The application must hold the key, so whoever takes the server takes both.
3. **Fast hash (SHA-256).** A hash cannot be reversed, but it can be *guessed*: hash a candidate, compare, repeat. A modern graphics card computes in the order of 10 billion SHA-256 hashes per second.
4. **Slow, salted, adaptive hash.** This is the right answer: **Argon2id** (preferred), scrypt, bcrypt or PBKDF2.

The arithmetic shows why slowness matters. Eight characters from lowercase letters and digits give 36⁸ ≈ 2.8 × 10¹² combinations.

- At 10¹⁰ guesses per second: 2.8 × 10¹² ÷ 10¹⁰ = 280 seconds.
- If a slow hash limits the same card to 1,000 guesses per second: 2.8 × 10⁹ seconds, about 89 years.

The user waits a quarter of a second at login and notices nothing.

### 2.2 Salt, work factor, pepper

- A **salt** is a random value, unique per user, that is hashed together with the password and stored beside the result. It is not secret. Without it, one guess can be compared with all users at once, and tables of precomputed hashes (**rainbow tables**) work. With it, each user must be attacked separately, and two users with the same password have different hashes.
- The **work factor** is the setting that makes the function slow. Raise it as hardware improves. **Adaptive** means that this setting exists.
- **Memory hardness** means that each guess also needs a large block of memory. Graphics cards have thousands of small cores and limited memory per core, so they lose most of their advantage. Argon2id and scrypt have this property. bcrypt only a little, PBKDF2 not at all.
- A **pepper** is optional: one secret for the whole application, stored *outside* the database (in a KMS or a secrets manager) and mixed in, for example as an HMAC key. A database dump alone is then useless. The cost is that you cannot change the pepper without each user's password, so keep a version number beside each hash.

### 2.3 See it work

Argon2id is not in Python's standard library, but scrypt is, so this demo runs anywhere:

```python
import hashlib
import hmac
import secrets
import time

N, R, P = 2**17, 8, 1                       # scrypt cost: 128 * N * R bytes = 128 MiB of memory


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    key = hashlib.scrypt(password.encode(), salt=salt, n=N, r=R, p=P, maxmem=2**28, dklen=32)
    return f"scrypt${N}${R}${P}${salt.hex()}${key.hex()}"


def check_password(password: str, stored: str) -> bool:
    _, n, r, p, salt, expected = stored.split("$")
    key = hashlib.scrypt(password.encode(), salt=bytes.fromhex(salt), n=int(n), r=int(r), p=int(p),
                         maxmem=2**28, dklen=32)
    return hmac.compare_digest(key, bytes.fromhex(expected))


first, second = hash_password("correct horse"), hash_password("correct horse")
print("same password, same record?", first == second)
print("right password:", check_password("correct horse", first))
print("wrong password:", check_password("wrong horse", first))

start = time.perf_counter()
for _ in range(100_000):
    hashlib.sha256(b"correct horse").digest()
fast = (time.perf_counter() - start) / 100_000
start = time.perf_counter()
hash_password("correct horse")
slow = time.perf_counter() - start
print(f"sha256: {fast * 1e6:.2f} microseconds   scrypt: {slow * 1e3:.0f} milliseconds")
```

One run printed this. Your times will differ:

```text
same password, same record? False
right password: True
wrong password: False
sha256: 0.30 microseconds   scrypt: 283 milliseconds
```

The stored record contains the algorithm, the cost, the salt and the result. That is why verification needs no other information, and why you can raise the cost later: old records still say which cost they used. One scrypt call took about a million times longer than one SHA-256.

### 2.4 In a real project

Use a library. With `argon2-cffi` (`uv add argon2-cffi`):

```python
from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError

hasher = PasswordHasher()                # defaults: 64 MiB of memory, 3 passes, 4 lanes
stored = hasher.hash("correct horse")


def login(password: str) -> tuple[bool, str | None]:
    """Return (accepted, new hash to save or None)."""
    try:
        hasher.verify(stored, password)
    except VerifyMismatchError:
        return False, None
    if hasher.check_needs_rehash(stored):     # the cost was raised since this hash was made
        return True, hasher.hash(password)
    return True, None
```

The stored text looks like `$argon2id$v=19$m=65536,t=3,p=4$<salt>$<hash>`: algorithm, version, memory in KiB, passes, parallelism, salt, result. `check_needs_rehash` is how the work factor rises over time. At login you have the password in memory for a moment, so you can store a stronger hash.

**Which parameters?** The OWASP minimums, as published in December 2026:

| Algorithm | Minimum | Note |
|---|---|---|
| Argon2id | 19 MiB, 2 passes, parallelism 1 | first choice |
| scrypt | N=2¹⁷, r=8, p=1 | if Argon2id is not available |
| bcrypt | cost 10 or more | legacy systems; most versions read only the first 72 *bytes* |
| PBKDF2-HMAC-SHA256 | 600,000 iterations | when the US government standard FIPS 140 is required |

These are floors. Measure on your server and choose the highest cost you can afford, usually between 100 and 500 ms. Then check the capacity: 20 logins at the same moment × 64 MiB = 1.25 GiB of memory. An attacker can also cause that load, so login needs a rate limit for a second reason.

Django does all this for you. Its default is PBKDF2 (1,500,000 iterations in Django 6.1), and Argon2 becomes the default when you install `django[argon2]` and put `Argon2PasswordHasher` first in `PASSWORD_HASHERS`. *Knowing that your framework already does it* is part of the answer. Avoid `passlib` in new projects: it has had no release since 2020 and has problems with current `bcrypt` versions.

### 2.5 Around the hash: the login endpoint

A perfect hash does not help if the endpoint allows unlimited guesses. **Credential stuffing** is the most common attack: trying email and password pairs that leaked from *other* sites. Each password is correct for somebody, so its strength does not matter.

- **Rate limit** by account *and* by source address. Prefer growing delays to a hard lockout, because a lockout lets anybody lock out your customers.
- **Do not reveal which accounts exist.** Answer "email or password is wrong" in both cases. Also make both cases equally slow: for an unknown email, verify the password against a fixed dummy hash. Otherwise the fast answer reveals that the account does not exist. The same rule applies to password reset: "if this address has an account, we sent a link".
- **Check new passwords against known breaches.** The Have I Been Pwned service offers this without learning the password: you send the first five characters of its SHA-1 hash, receive all matching endings, and compare locally.
- **Length, not composition rules.** The US standards institute NIST (SP 800-63B-4, July 2025) requires at least 15 characters if the password is the only factor and 8 if there is a second one. It forbids rules like "one digit, one symbol", and forced periodic changes. Change a password when there is evidence of a leak.

### 2.6 A second factor, and why passkeys are different

**Multi-factor authentication (MFA)** asks for proofs of different kinds: something you know, have or are.

- **SMS codes** can be redirected by taking over the phone number. Better than nothing.
- **TOTP (Time-based One-Time Password)** is the six-digit code of an authenticator app. App and server share a secret, and both compute an HMAC of the current 30-second interval.
- **Phishing** defeats both. The victim types password and code into a copy of your site, and the copy forwards them to the real one within seconds.

**Passkeys** remove that attack. They use the web standard **WebAuthn**, and they are key pairs instead of shared secrets:

1. **Registration.** The phone or laptop creates a new key pair *for this site*. The site stores only the public key.
2. **Login, step one.** The server sends a **challenge**, a fresh random value.
3. **Login, step two.** The user unlocks the device with a fingerprint, face or PIN. The device signs the challenge together with the site's origin, which the *browser* fills in.
4. **Login, step three.** The server verifies the signature with the stored public key, and checks the challenge and the origin.

This model leaves out the binary formats and keeps the logic:

```python
import json
import secrets

from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.asymmetric import ec


class Authenticator:
    """The phone or laptop: one key pair per site, private keys never leave."""

    def __init__(self) -> None:
        self._keys: dict[str, ec.EllipticCurvePrivateKey] = {}

    def register(self, site: str) -> ec.EllipticCurvePublicKey:
        self._keys[site] = ec.generate_private_key(ec.SECP256R1())
        return self._keys[site].public_key()

    def sign(self, site: str, challenge: str) -> tuple[bytes, bytes]:
        if site not in self._keys:
            raise LookupError(f"no passkey for {site}")
        data = json.dumps({"origin": site, "challenge": challenge}).encode()
        return data, self._keys[site].sign(data, ec.ECDSA(hashes.SHA256()))


def server_check(public: ec.EllipticCurvePublicKey, data: bytes, sig: bytes, expected: str) -> bool:
    try:
        public.verify(sig, data, ec.ECDSA(hashes.SHA256()))
    except InvalidSignature:
        return False
    seen = json.loads(data)
    return seen["origin"] == "https://bank.example" and secrets.compare_digest(seen["challenge"], expected)


phone = Authenticator()
stored_public_key = phone.register("https://bank.example")

challenge = secrets.token_urlsafe(32)
data, sig = phone.sign("https://bank.example", challenge)
print("normal login:", server_check(stored_public_key, data, sig, challenge))
print("replayed later:", server_check(stored_public_key, data, sig, secrets.token_urlsafe(32)))
try:
    phone.sign("https://bank-login.example", challenge)
except LookupError as exc:
    print("on a phishing site:", exc)
```

```text
normal login: True
replayed later: False
on a phishing site: no passkey for https://bank-login.example
```

- Your database holds only public keys, so a stolen table is useless for logging in.
- A recorded login cannot be replayed, because the next challenge is different.
- On a copied site the device finds no key. The user cannot make the mistake, and that is why passkeys are called **phishing-resistant**.

**Trade-offs.** Most passkeys are synchronised by the platform (Apple, Google, a password manager), so losing a phone is not a disaster, but the platform account becomes important. For staff with high privileges, use hardware security keys, which do not synchronise. Account *recovery* is the weak point: if "I lost my passkey" sends an email link, your security is that of the mailbox. In production use a library such as `webauthn` (py_webauthn), not the model above.

### 2.7 The section in one minute

Plaintext → encrypted (wrong: the key is on the same server) → fast hash (wrong: billions of guesses per second) → **slow, salted, adaptive, memory-hard hash: Argon2id**, at least 19 MiB and 2 passes. The salt makes each user a separate target. The work factor makes each guess expensive, and is raised at login with a rehash. A pepper outside the database makes the dump alone useless. Around it: rate limits, equal answers for unknown users, a breach-list check, length instead of composition rules, MFA. Passkeys replace the shared secret with a key pair per site and are phishing-resistant.

---

## 3. Sessions vs JWT — the trade-off table you must own

### 3.1 The problem: HTTP forgets you

HTTP is stateless: each request stands alone. The user logs in once, so what makes request number two "from Ana"? The client must present something with every request. There are two designs:

- **Session:** the client holds a random number that means nothing. The server holds the facts.
- **Token (JWT):** the client holds the facts, signed by the server. The server holds nothing.

Everything else in this section follows from that difference.

### 3.2 Server-side sessions

```text
browser                                   server                    Redis
  | POST /login (email, password)           |                         |
  |---------------------------------------->| check password          |
  |                                         | SET sess:9fK… {ana,…}   |
  |                                         |------------------------>|
  | Set-Cookie: __Host-sid=9fK…;            |                         |
  |   Secure; HttpOnly; SameSite=Lax; Path=/|                         |
  |<----------------------------------------|                         |
  | GET /orders   Cookie: __Host-sid=9fK…   |                         |
  |---------------------------------------->| GET sess:9fK…           |
  |                                         |------------------------>|
```

The identifier must be long and random (`secrets.token_urlsafe(32)`), because knowing it *is* being logged in. The cookie attributes:

- `HttpOnly`: JavaScript cannot read the cookie, so an XSS script cannot steal it.
- `Secure`: it is sent only over HTTPS.
- `SameSite=Lax`: it is not sent with cross-site `POST` requests, which stops most CSRF (`week7_security_design/01_owasp_web_security.md` §3).
- The name prefix `__Host-` makes the browser refuse the cookie unless it is `Secure`, has `Path=/` and has no `Domain`. A subdomain then cannot plant or overwrite it.

A minimal store shows the three operations that matter:

```python
import secrets
import time
from dataclasses import dataclass


@dataclass
class Session:
    user_id: str | None
    created: float
    last_seen: float


IDLE_S, ABSOLUTE_S = 30 * 60, 12 * 3600
store: dict[str, Session] = {}               # Redis or a table in production


def start(user_id: str | None = None) -> str:
    sid = secrets.token_urlsafe(32)
    store[sid] = Session(user_id, time.time(), time.time())
    return sid


def login(old_sid: str, user_id: str) -> str:
    store.pop(old_sid, None)                 # the identifier used before login stops working
    return start(user_id)


def current_user(sid: str) -> str | None:
    s = store.get(sid)
    now = time.time()
    if s is None or now - s.last_seen > IDLE_S or now - s.created > ABSOLUTE_S:
        store.pop(sid, None)
        return None
    s.last_seen = now
    return s.user_id


def logout_everywhere(user_id: str) -> int:
    mine = [sid for sid, s in store.items() if s.user_id == user_id]
    for sid in mine:
        del store[sid]
    return len(mine)


anonymous = start()
laptop = login(anonymous, "ana")
phone = login(start(), "ana")
print("old id:", current_user(anonymous), "| new id:", current_user(laptop))
print("sessions closed:", logout_everywhere("ana"))
print("after revocation:", current_user(laptop), current_user(phone))
```

```text
old id: None | new id: ana
sessions closed: 2
after revocation: None None
```

1. **A new identifier at login** defeats *session fixation*: an identifier that somebody planted before the login is worthless after it.
2. **Two time limits.** The idle limit protects an abandoned browser. The absolute limit ends a stolen session that is kept active.
3. **Revocation is a delete.** It works at the next request. This is the strongest argument for sessions.

Django covers most of this. `login()` changes the session key, and a password change invalidates the user's other sessions. It has one time limit, `SESSION_COOKIE_AGE` (two weeks by default). With `SESSION_SAVE_EVERY_REQUEST = True` it works as an idle limit. For an absolute limit in addition, store the login time in the session and check it yourself.

### 3.3 What a JWT is

A **JSON Web Token (JWT)**, pronounced "jot", is three pieces of text joined with dots: `header.payload.signature`. The payload holds **claims**, which are statements such as "subject: ana, expires: 14:05". Build one by hand once, and it stops being magic:

```python
import base64
import hashlib
import hmac
import json


def b64(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


def unb64(text: str) -> bytes:
    return base64.urlsafe_b64decode(text + "=" * (-len(text) % 4))


secret = b"k" * 32
header = b64(json.dumps({"alg": "HS256", "typ": "JWT"}).encode())
payload = b64(json.dumps({"sub": "ana", "role": "clerk"}).encode())
signature = b64(hmac.new(secret, f"{header}.{payload}".encode(), hashlib.sha256).digest())
token = f"{header}.{payload}.{signature}"

print("read without any key:", unb64(token.split(".")[1]).decode())

changed = b64(json.dumps({"sub": "ana", "role": "admin"}).encode())
expected = b64(hmac.new(secret, f"{header}.{changed}".encode(), hashlib.sha256).digest())
print("signature still fits after the change?", hmac.compare_digest(expected, signature))
```

```text
read without any key: {"sub": "ana", "role": "clerk"}
signature still fits after the change? False
```

- **Anybody can read the claims.** Base64 is an encoding, not encryption. Never put a secret in a JWT.
- **Nobody can change them** without the key, because the signature no longer fits.

Two signature families matter:

| | HS256 | RS256, ES256, EdDSA |
|---|---|---|
| Keys | one shared secret | a private key signs, a public key verifies |
| Who can create tokens | everybody who can verify them | only the issuer |
| Fits | one service that issues and verifies | many services that verify |

With several services, use the second family. Otherwise a break-in at the smallest service lets the intruder create tokens for all of them.

### 3.4 Validating a JWT in full

A valid signature proves who wrote the token. It does not prove that the token is current, or that it is meant for you. The receiver must check all of this:

| Check | Claim | What goes wrong without it |
|---|---|---|
| Signature, with an algorithm *you* choose | header `alg`, `kid` | forged tokens |
| Expiry | `exp` | a leaked token works forever |
| Not before (if present) | `nbf` | used too early |
| Issuer | `iss` | a token from another identity provider or environment |
| Audience | `aud` | a token issued for the reporting service is accepted by payments |
| Subject present | `sub` | later code runs with user `None` |

In PyJWT this is one call:

```python
import time
from typing import Any

import jwt
from cryptography.hazmat.primitives.asymmetric import rsa

issuer_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
other_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
ISS, AUD = "https://login.example.ch", "payments-api"


def verify(token: str) -> dict[str, Any]:
    return jwt.decode(
        token,
        key=issuer_key.public_key(),       # the issuer's public key, normally from its JWKS endpoint
        algorithms=["RS256"],              # an allow-list: the token does not choose
        audience=AUD,                      # issued FOR this service
        issuer=ISS,                        # issued BY the provider we trust
        leeway=30,                         # seconds of clock difference tolerated on exp and nbf
        options={"require": ["exp", "iat", "aud", "iss", "sub"]},
    )


def claims(**changes: Any) -> dict[str, Any]:
    now = int(time.time())
    base = {"sub": "ana", "iss": ISS, "aud": AUD, "iat": now, "exp": now + 600}
    return {k: v for k, v in (base | changes).items() if v is not None}


now = int(time.time())
cases: dict[str, str] = {
    "valid": jwt.encode(claims(), issuer_key, algorithm="RS256"),
    "expired": jwt.encode(claims(exp=now - 60), issuer_key, algorithm="RS256"),
    "for another service": jwt.encode(claims(aud="reporting-api"), issuer_key, algorithm="RS256"),
    "from another issuer": jwt.encode(claims(iss="https://other.example"), issuer_key, algorithm="RS256"),
    "without exp": jwt.encode(claims(exp=None), issuer_key, algorithm="RS256"),
    "signed by another key": jwt.encode(claims(), other_key, algorithm="RS256"),
    "alg none": jwt.encode(claims(), None, algorithm="none"),
    "HS256": jwt.encode(claims(), "s" * 32, algorithm="HS256"),
}
for name, token in cases.items():
    try:
        verify(token)
        print(f"{name:22} accepted")
    except jwt.InvalidTokenError as exc:
        print(f"{name:22} refused: {type(exc).__name__}")
```

```text
valid                  accepted
expired                refused: ExpiredSignatureError
for another service    refused: InvalidAudienceError
from another issuer    refused: InvalidIssuerError
without exp            refused: MissingRequiredClaimError
signed by another key  refused: InvalidSignatureError
alg none               refused: InvalidAlgorithmError
HS256                  refused: InvalidAlgorithmError
```

This table is also the **test**: keep it as a parametrized pytest in every service that accepts tokens. Drill D7.3 compares it with a careless verifier.

The last two lines are the famous **traps**:

- **`alg: none`.** The standard allows unsigned tokens. A library that follows the token's own header would accept a token with no signature.
- **HS256/RS256 confusion.** The public key is public. If a verifier lets the token choose HS256, it would use that public key as the shared *secret*, and anybody can compute such a signature. The fixed `algorithms` list closes both.

The remaining traps are missing `aud`, `iss` or `exp` checks, secrets in the payload, a guessable HS256 secret (use 32 random bytes), and `jwt.decode(token, options={"verify_signature": False})`, which reads claims *without* verifying anything. That is fine for debugging, and a vulnerability anywhere else.

**Where does the public key come from?** The issuer publishes its public keys as JSON at a URL: the **JWKS** (JSON Web Key Set). Each key has an id, `kid`, and the token's header names the `kid` that signed it. Verifiers download the set, cache it, and fetch it again when they meet an unknown `kid`. That makes key rotation possible without a deployment: publish the new key, wait until caches have it, sign with it, and remove the old key after the last old token has expired. In PyJWT, `jwt.PyJWKClient(url).get_signing_key_from_jwt(token).key` does the lookup. The URL is part of *your* configuration. Never take it from the token.

**Detect:** count validation failures by reason. Many `ExpiredSignatureError` are normal. `InvalidAlgorithmError` or `InvalidSignatureError` in numbers means a broken client or an attempt.

### 3.5 The comparison

| Axis | Session | JWT |
|---|---|---|
| Revocation | instant: delete the record | **hard: valid until `exp`**; needs a denylist, which brings back the lookup |
| Horizontal scale | needs a shared store (Redis), a solved problem | stateless; any node verifies |
| Cross-service | awkward across domains and services | strong: one issuer, every service verifies locally |
| CSRF exposure | yes (cookie): `SameSite` plus tokens | with a header, largely immune |
| XSS exposure | script cannot read an `HttpOnly` cookie | a token held by JavaScript can be stolen |
| Payload | opaque id | claims visible to the holder |
| Fresh data | roles are read at each request | roles are as old as the token |

The last row surprises people. If Ana loses the manager role at 14:00, a JWT issued at 13:55 says "manager" until it expires.

### 3.6 Where should a browser keep a token?

`localStorage` is readable by every script on the page, including an injected one and every third-party script. A stolen token then works from another machine until it expires.

Better options, in order:

1. **A backend for frontend (BFF):** a small server of your own holds the tokens and gives the browser an ordinary session cookie. Tokens never reach the browser. This is the strongest option for a single-page application. The cookie needs CSRF protection.
2. **The token itself in an `HttpOnly` cookie.** Script cannot read it. It needs CSRF protection too.
3. **In a JavaScript variable**, lost on reload, with the refresh token in an `HttpOnly` cookie.

The residual risk in all of them: an injected script can still send requests *from the page* while it is open. So preventing XSS remains necessary.

### 3.7 Short access tokens and rotating refresh tokens

The usual answer to the revocation problem is two tokens:

- An **access token**: a JWT that lives 5 to 15 minutes, sent with every API call, verified locally.
- A **refresh token**: a long random value that lives days or weeks, sent only to the login service in exchange for a new access token, and stored there. It can be revoked like a session.

A stolen refresh token would be valuable for weeks. **Rotation with reuse detection** limits this. Every refresh token works once and is replaced by a new one. If an already used token appears again, two parties hold it, and you cannot know which one is honest. So you revoke the whole **family**, meaning all tokens that descend from the same login.

```python
import hashlib
import secrets
from dataclasses import dataclass


@dataclass
class Row:
    family: str              # all refresh tokens that descend from one login
    user_id: str
    used: bool = False


rows: dict[str, Row] = {}    # key: hash of the token, so a stolen table contains no usable token


def digest(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def issue(user_id: str, family: str | None = None) -> str:
    token = secrets.token_urlsafe(32)
    rows[digest(token)] = Row(family or secrets.token_hex(8), user_id)
    return token


def refresh(token: str) -> str:
    row = rows.get(digest(token))
    if row is None:
        raise PermissionError("unknown token: log in again")
    if row.used:                                         # a second use: one of the two holders is a thief
        for key in [k for k, r in rows.items() if r.family == row.family]:
            del rows[key]
        raise PermissionError("reuse detected: family revoked")
    row.used = True
    return issue(row.user_id, row.family)


r1 = issue("ana")
stolen = r1                          # a copy leaks
r2 = refresh(r1)                     # Ana's app refreshes normally
for who, token in (("thief with r1", stolen), ("Ana with r2", r2)):
    try:
        refresh(token)
        print(who, "-> new token")
    except PermissionError as exc:
        print(who, "->", exc)
```

```text
thief with r1 -> reuse detected: family revoked
Ana with r2 -> unknown token: log in again
```

Ana must log in again, which is a small price. If the thief had refreshed first, Ana's own next refresh would have raised the alarm.

Why is SHA-256 good enough here, when §2 forbids it for passwords? Because the token has 256 random bits. Nobody can guess it, so slowness adds nothing.

⚠️ In production, "check `used`, then set it" must be one atomic step, or two parallel requests both pass. Use `UPDATE refresh_tokens SET used = true WHERE token_hash = … AND used = false RETURNING family` and look at the row count. No row for a token that exists means reuse. A mobile app that loses the response to its refresh will also retry with the old token. Many systems accept the old token for a few seconds after its first use, to avoid logging out honest users.

### 3.8 The section in one minute

**The verdict sentence (rehearse):** "Monolith or single web app: sessions — revocation and simplicity win, and Redis-backed sessions scale fine. Microservices behind a gateway, or service-to-service: JWTs — local verification without a shared store is the point. In practice: a short-lived access JWT (5–15 min) plus a refresh token that *is* server-side revocable. You get scale and a revocation story: logout or compromise takes effect within minutes, and a truly instant kill needs a small denylist checked at the gateway only."

A JWT is signed, not encrypted. Validate signature with a fixed algorithm list, then `exp`, `iss`, `aud` and required claims. **Never let the token choose its own algorithm.** Keep tokens out of `localStorage`. Rotate refresh tokens and revoke the family on reuse.

---

## 4. OAuth2 & OpenID Connect — the 90-second story

### 4.1 The problem OAuth solves

An accounting application wants to read Ana's orders from her shop system. Without OAuth, Ana gives the accounting application her shop *password*. It can then do everything she can do, forever, and the only way to stop it is to change the password everywhere.

**OAuth 2.0 is delegated *authorization***: "let app X act on my data at service Y, within limits, without giving X my password". The result is an access token with limited rights that Ana can revoke.

**OpenID Connect (OIDC) is the authentication layer on top**: "tell app X who I am". It adds an **ID token**, a signed JWT about the login. "Sign in with Google" is OIDC.

The roles:

| Role | In the example |
|---|---|
| Resource owner | Ana |
| Client | the accounting application |
| Authorization server (in OIDC: identity provider, IdP) | the shop system's login service |
| Resource server | the shop system's orders API |

A client is **confidential** if it can keep a secret, like a backend. It is **public** if it cannot, like a mobile app or JavaScript in a browser, where every user can read the code.

A **scope** is a named limit, such as `orders:read`. The client asks for scopes, and Ana sees them on the consent page.

### 4.2 Authorization Code flow with PKCE, message by message

**PKCE** (Proof Key for Code Exchange, pronounced "pixy") ties the first and the last step of the flow together. The client invents a random secret, the `code_verifier`, for each login. In message 2 it shows only the hash, the `code_challenge`. In message 5 it shows the secret itself.

```text
Ana's browser            client (app backend)         authorization server        API
     | 1 "Connect" ------------>|                             |                    |
     |                          | make state, nonce, verifier |                    |
     |<-- 302 to /authorize ----|                             |                    |
     | 2 GET /authorize?... --------------------------------->|                    |
     | 3 Ana logs in and approves the scopes ---------------->|                    |
     |<-- 4 302 to redirect_uri?code=...&state=... -----------|                    |
     |------------------------->| compare state               |                    |
     |                          | 5 POST /token  code+verifier|                    |
     |                          |---------------------------->| hash(verifier)     |
     |                          |                             |   == challenge ?   |
     |                          |<-- access, refresh, id -----|                    |
     |                          | 6 GET /orders  Authorization: Bearer ... ------->|
```

**Message 2**, the redirect to the authorization server (line breaks added):

```text
GET /authorize?response_type=code
  &client_id=accounting-app
  &redirect_uri=https%3A%2F%2Faccounting.example%2Fcallback
  &scope=openid%20orders%3Aread
  &state=Jx2…
  &nonce=81b…
  &code_challenge=E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM
  &code_challenge_method=S256
```

- `response_type=code` asks for a code, not for a token.
- `redirect_uri` is where the browser returns. The authorization server compares it *exactly* with the registered addresses. Otherwise a manipulated link could send the code to someone else.
- `scope` lists the wanted rights. The value `openid` turns on OIDC.
- `state` is a random value that the client also stores in Ana's session.
- `nonce` is a random value that will come back inside the ID token.

**Message 3.** Ana authenticates *at the authorization server*. The client never sees her password, and passkeys and MFA work without any change in the client.

**Message 4.** The browser returns with `?code=SplxlOB…&state=Jx2…`. The code is short-lived (seconds to a few minutes) and works once. The client compares `state` with the stored value.

**Message 5**, from server to server:

```text
POST /token
Content-Type: application/x-www-form-urlencoded

grant_type=authorization_code&code=SplxlOB…
&redirect_uri=https%3A%2F%2Faccounting.example%2Fcallback
&client_id=accounting-app&client_secret=…
&code_verifier=dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk
```

The authorization server hashes the verifier and compares it with the challenge from message 2. A public client sends no `client_secret`. The answer:

```json
{
  "access_token": "eyJ…",
  "token_type": "Bearer",
  "expires_in": 600,
  "refresh_token": "8xLOxBtZp8…",
  "id_token": "eyJ…",
  "scope": "openid orders:read"
}
```

**Message 6.** The client calls the API with the access token. The API validates it as in §3.4, and then checks that the scope covers this operation.

The PKCE pair is two lines of code. The first line of output matches the example in RFC 7636, the PKCE standard:

```python
import base64
import hashlib
import secrets


def challenge(verifier: str) -> str:
    return base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b"=").decode()


print(challenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"))    # example from RFC 7636
fresh = secrets.token_urlsafe(32)                                    # what your client does per login
print(len(fresh), len(challenge(fresh)))
```

```text
E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM
43 43
```

### 4.3 Why the code? Why not return the token directly?

This is *the* OAuth interview question.

Message 4 travels through the browser as a URL. URLs end up in the browser history, in proxy and server logs, and in the hands of other apps on a phone. Anything placed there must be assumed to leak. So the flow puts only a **code** there, which is useless alone: exchanging it requires the verifier (and the client secret, if there is one), and these travel only on the client's direct TLS connection to the authorization server.

The **Implicit flow** returned the access token in the URL. It existed because browsers once could not make the cross-origin call in message 5. It is the historical wrong answer: the current security guidance, RFC 9700 (January 2025), says not to use it. The same document forbids the **password grant**, where the client collects the user's password.

Each protection stops one thing:

| Value | Created by | Checked by | What it stops |
|---|---|---|---|
| `state` | client | client, message 4 | login CSRF: somebody makes Ana's browser finish *their* flow, so her session is linked to their account |
| `code_verifier` | client | authorization server, message 5 | a stolen code used by another party |
| `nonce` | client | client, in the ID token | an ID token from another login being replayed |
| exact `redirect_uri` | registered before | authorization server, message 2 | the code being sent to a foreign address |

PKCE was made for mobile apps. RFC 9700 requires it for public clients and recommends it for confidential ones. **OAuth 2.1** collects these rules in one document: the code flow with PKCE for everybody, no implicit flow, no password grant. In December 2026 it is still an IETF draft, not a finished standard. Say "OAuth 2.1 practices", not "the OAuth 2.1 RFC".

### 4.4 ID token or access token?

Mixing them up is a common design error.

| | ID token | Access token |
|---|---|---|
| Answers | who logged in, when and how | what the holder may call |
| Audience (`aud`) | the client | the API |
| Format | always a JWT | anything; often a JWT |
| Used by | the client, once, to start its own session | sent to the API |

An API must not accept ID tokens. A client must not conclude "the user is logged in" from an access token, because a token issued to another application would pass too.

To identify the user, store the pair `iss` + `sub`. The email address can change, and it may belong to somebody else later.

A client finds all addresses and keys of a provider in one document, `https://<issuer>/.well-known/openid-configuration`. It lists `authorization_endpoint`, `token_endpoint` and `jwks_uri`. Libraries such as Authlib read it for you. In a real project, use such a library and a tested provider. Know the messages so that you can debug them.

### 4.5 Other flows and options

- **Client credentials.** No user: a service authenticates as itself with `grant_type=client_credentials` and receives an access token. Use it for service-to-service calls (§6).
- **Device authorization.** For a television or a command-line tool: the device shows a short code, and you approve it on your phone. Its weakness is phishing, because someone can send you *their* code to approve.
- **Sender-constrained tokens.** A normal bearer token works for whoever holds it. With **mTLS** binding (the client's TLS certificate) or **DPoP** (the client signs each request with its own key, RFC 9449), a stolen token alone is useless. Financial APIs use these options.

**Test the client:** a callback with a wrong or missing `state` must be refused, a second use of the same code must fail, and an ID token with a wrong `nonce` or `aud` must be refused. **Detect:** alert when a code is used twice or a refresh token is reused. Both mean that a secret leaked.

### 4.6 The section in one minute

OAuth 2.0 delegates access without sharing a password. OIDC adds a signed ID token that says who logged in. In the Authorization Code flow with PKCE, the client redirects with `client_id`, `redirect_uri`, `scope`, `state` and the hash of a one-time secret. The user logs in at the provider. The provider returns a short-lived code through the browser. The client exchanges code + verifier on a direct TLS connection for tokens. The code exists because URLs leak, and a code alone is useless. Implicit and password grants are out. Refresh rotation with reuse detection protects long-lived tokens.

---

## 5. Authorization models — RBAC and friends

### 5.1 The problem with `if user.is_admin`

A project starts with one flag. Then support staff may read but not refund, managers may refund in their own store, and an auditor may read everything for one month. If each endpoint has its own `if`, nobody can answer the question "who can refund?". An **authorization model** is a uniform way to express such rules. Three models cover almost everything.

### 5.2 RBAC, then attributes

**RBAC (Role-Based Access Control):** users have roles, roles have permissions, and the code checks the *permission*. It is the default: coarse, easy to audit, easy to explain. Django's groups and permissions are RBAC.

Check `refund:create` in the code, never `role == "manager"`. When the business invents the role "shift lead", you then change one table and no endpoint.

RBAC has a limit. "Clerks may void payments **under CHF 100** in **their own store**" depends on the amount and the store. With roles alone you would need `clerk_bern`, `clerk_basel` and so on. This is called **role explosion**.

**ABAC (Attribute-Based Access Control)** decides from attributes of the user, the object, the action and the situation. It is finer, and harder to audit, because the answer to "who can void?" is now "it depends". Most real systems combine the two:

```python
from dataclasses import dataclass

ROLE_PERMISSIONS: dict[str, frozenset[str]] = {
    "clerk": frozenset({"payment:read", "payment:void"}),
    "manager": frozenset({"payment:read", "payment:void", "refund:create"}),
}


@dataclass(frozen=True)
class User:
    id: str
    tenant: str
    store: str
    roles: frozenset[str]


@dataclass(frozen=True)
class Payment:
    id: str
    tenant: str
    store: str
    amount_cents: int


def has_permission(user: User, permission: str) -> bool:              # RBAC
    return any(permission in ROLE_PERMISSIONS.get(role, frozenset()) for role in user.roles)


def can_void(user: User, payment: Payment) -> tuple[bool, str]:       # RBAC first, then attributes (ABAC)
    if user.tenant != payment.tenant:
        return False, "other tenant"
    if not has_permission(user, "payment:void"):
        return False, "missing permission"
    if "manager" not in user.roles:
        if user.store != payment.store:
            return False, "other store"
        if payment.amount_cents >= 100_00:
            return False, "amount needs a manager"
    return True, "ok"


clerk = User("u1", "acme", "bern", frozenset({"clerk"}))
boss = User("u2", "acme", "bern", frozenset({"manager"}))
for user, payment in [
    (clerk, Payment("p1", "acme", "bern", 45_00)),
    (clerk, Payment("p2", "acme", "bern", 450_00)),
    (clerk, Payment("p3", "acme", "basel", 45_00)),
    (boss, Payment("p2", "acme", "bern", 450_00)),
    (boss, Payment("p9", "globex", "bern", 45_00)),
]:
    print(user.id, payment.id, can_void(user, payment))
```

```text
u1 p1 (True, 'ok')
u1 p2 (False, 'amount needs a manager')
u1 p3 (False, 'other store')
u2 p2 (True, 'ok')
u2 p9 (False, 'other tenant')
```

- The tenant check comes first and applies to everybody. The manager of Acme is nobody at Globex.
- The function returns a reason, for the audit log. Show the client a general message.
- It is a pure function: no database, no web framework. So you can test the whole policy as a table, one row per rule.

(The line `"manager" not in user.roles` breaks the advice above, to keep the example short. In a real system it would be a permission such as `payment:void_any_amount`.)

When several services need the same rules, a **policy engine** keeps them outside the code. **Open Policy Agent (OPA)** and **Cedar** are two. The service sends "user, action, object", and the engine answers allow or deny. You gain one reviewed place for rules, and you pay with one more component whose failure needs a decision: fail closed.

### 5.3 ReBAC

**ReBAC (Relationship-Based Access Control)** derives the permission from relations between things: Ana may view the document because she is a member of the finance group, which is a viewer of the folder that contains the document. Think of Google Docs sharing. Google described its system in the **Zanzibar** paper, and OpenFGA and SpiceDB are open-source systems in that style.

The data is a set of triples, and the check is a walk through a graph:

```python
RELATIONS: set[tuple[str, str, str]] = {          # (object, relation, subject)
    ("folder:2026", "viewer", "group:finance"),
    ("group:finance", "member", "user:ana"),
    ("doc:payroll", "parent", "folder:2026"),
    ("doc:payroll", "viewer", "user:ben"),
}


def is_viewer(obj: str, user: str) -> bool:
    for o, relation, subject in RELATIONS:
        if o != obj:
            continue
        if relation == "viewer" and (subject == user or (subject, "member", user) in RELATIONS):
            return True
        if relation == "parent" and is_viewer(subject, user):     # permission inherited from the folder
            return True
    return False


for name in ("ana", "ben", "carl"):
    print(name, is_viewer("doc:payroll", f"user:{name}"))
```

```text
ana True
ben True
carl False
```

**Which one to choose?** For a business application sold to companies, start with RBAC inside a tenant, and add a few attribute rules where the business asks for limits. Choose ReBAC when users share individual objects with each other, or when folders and teams nest. Do not start with a policy engine for six rules.

### 5.4 Tenant isolation: make the safe way the only way

A **tenant** is one customer organisation in a shared system. The rule that survives all models: **enforce on the server, per object, deny by default.** Hiding a button in the user interface is not a control, because anyone can call the API directly.

The most common real-world bug is not a wrong model. It is the endpoint that checks *login* and not *ownership*: IDOR, also called BOLA (`week7_security_design/01_owasp_web_security.md` §1). The answer is to make the tenant part of the data layer, in two layers.

**Layer 1: a repository that cannot be created without a tenant.**

```python
import sqlite3
from dataclasses import dataclass

db = sqlite3.connect(":memory:")
db.executescript("""
CREATE TABLE payments (id INTEGER PRIMARY KEY, tenant_id TEXT NOT NULL, amount_cents INTEGER);
INSERT INTO payments VALUES (1,'acme',5000), (2,'globex',9900), (3,'acme',120);
""")


@dataclass(frozen=True)
class PaymentRepository:
    tenant_id: str                                   # required: there is no unscoped instance

    def get(self, payment_id: int) -> tuple[int, int] | None:
        return db.execute("SELECT id, amount_cents FROM payments WHERE tenant_id = ? AND id = ?",
                          (self.tenant_id, payment_id)).fetchone()

    def list_all(self) -> list[tuple[int, int]]:
        return db.execute("SELECT id, amount_cents FROM payments WHERE tenant_id = ? ORDER BY id",
                          (self.tenant_id,)).fetchall()


repo = PaymentRepository("acme")
print(repo.list_all(), repo.get(1), repo.get(2))
```

```text
[(1, 5000), (3, 120)] (1, 5000) None
```

In FastAPI, a dependency reads the tenant from the *verified token* and returns the repository. It never reads the tenant from a URL or a header that the client controls. In Django, a custom manager with the same rule plays this part.

**Layer 2: row-level security (RLS) in PostgreSQL.** The database adds the condition itself, so even a raw query written in a hurry is filtered. The SQL is illustrative:

```sql
ALTER TABLE payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE payments FORCE ROW LEVEL SECURITY;

CREATE POLICY tenant_only ON payments
  USING      (tenant_id = current_setting('app.tenant_id', true))
  WITH CHECK (tenant_id = current_setting('app.tenant_id', true));

-- at the start of every transaction:
BEGIN;
SELECT set_config('app.tenant_id', 'acme', true);
SELECT id, amount_cents FROM payments;
COMMIT;
```

- `ENABLE` turns the feature on. `FORCE` applies it to the owner of the table too, who is otherwise exempt.
- `USING` filters the rows that can be read, changed or deleted. `WITH CHECK` tests the rows that are written, so nobody can insert a row for another tenant.
- `current_setting('app.tenant_id', true)` reads a variable of the session. The `true` means "do not raise an error if it was never set": the result is then NULL, or an empty string on a connection that used the variable before. Neither matches a tenant, so *no* row is visible. The design fails closed.
- `set_config(…, true)` sets the value for this transaction only. That matters with a connection pool: a value set for the whole connection would still be there for the next request, which may belong to another tenant.

Superusers and roles with `BYPASSRLS` ignore the policies, so the application must not connect as one.

**Do you need both layers?** The repository gives clear code and good tests. RLS catches the query that bypasses the repository, such as a report script. For payments or health data, use both. The cost of RLS is that every connection path must set the variable, and that slow queries are harder to understand, because the condition is not visible in the SQL text.

**The third way is physical separation:** a schema or a database per tenant. It gives the strongest isolation and easy deletion of one customer. It costs migrations × tenants, and connections × tenants. It fits a few large customers, not ten thousand small ones.

**Remember the places outside SQL:** cache keys (`acme:payment:17`, not `payment:17`), file paths in object storage, search indexes, background jobs (put the tenant into the message), and exports.

**Test:** the cross-tenant route test of `week7_security_design/01_owasp_web_security.md` §1, plus one test that runs a query without a tenant set and expects zero rows. **Detect:** log each denial with user, tenant, object and reason. Alert when one identity collects denials over many objects.

### 5.5 The section in one minute

RBAC: user → roles → permissions; check permissions, not roles. ABAC adds conditions on attributes, such as amount, store and time. ReBAC derives access from relations, as in document sharing. For a B2B product: RBAC per tenant plus a few attribute rules. Whatever the model, enforce on the server, per object, deny by default, and scope by tenant in the data layer, so that a forgotten check fails closed.

Multi-tenancy phrasing, only for a project where it's true: "at ____, every query was tenant-scoped in the data layer — authz enforced in one place rather than per-endpoint discipline." If you never built it, say how you would.

---

## 6. API-to-API & cloud identity (bridges to Day 45)

When a program calls a program, there is no human to type a password or touch a fingerprint reader. The caller needs a **machine identity**. Here are the options, from the simplest to the best:

**1. API keys.** A long random string in a header. They are easy for customers to use, and they are what most public payment APIs offer. Do them properly:

- Give them a recognisable prefix, for example `sk_live_` (secret key, live system), followed by 32 random bytes. The prefix lets secret scanners find leaked keys, and lets people tell test keys from live ones.
- Store only a SHA-256 hash, as for refresh tokens in §3.7. Show the key once.
- Give each key a scope (read or write), an owner, a creation date and a last-used date.
- Allow two active keys per customer, so that a customer can rotate without downtime: create the new one, switch, delete the old one.

The weakness is that a key is a bearer secret with a long life. Whoever copies it can use it until somebody notices.

**2. mTLS (mutual TLS).** In normal TLS only the server shows a certificate. In mutual TLS the client shows one too, and both prove that they hold the private key. Nothing secret travels, so nothing can be copied from a log. The cost is operating certificates: issue, renew, revoke. A **service mesh** (a layer of small proxies beside each service) automates that inside a cluster.

**3. OAuth 2.0 client credentials.** The service authenticates to the authorization server and receives an access token that lives minutes. Resource servers verify it like any other token (§3.4). One place decides which service may call which.

**4. Cloud-native identity: IAM roles.** No static key at all. The platform knows which workload is running, and hands it short-lived credentials: an EC2 instance profile, a Lambda execution role, an ECS task role.

**5. Workload identity federation.** The same idea across platforms, built on OIDC. Example: GitHub Actions deploys to AWS (`tooling/12_git_github_actions.md` §3):

```text
GitHub Actions job                    AWS STS                         S3, ECS, …
   | 1 ask GitHub for a signed JWT      |                                 |
   |   sub = repo:acme/shop:ref:refs/heads/main                           |
   | 2 AssumeRoleWithWebIdentity(JWT) ->|                                 |
   |                                    | 3 check signature, iss, aud,    |
   |                                    |   and sub against trust policy  |
   |<-- 4 credentials for one hour -----|                                 |
   | 5 deploy ----------------------------------------------------------->|
```

STS is the AWS Security Token Service, which issues temporary credentials. No AWS key is stored in GitHub, so there is nothing to steal or rotate. The trust policy must check `sub`. If it checked only the issuer, *any* GitHub repository in the world could assume the role. (Repositories created since July 2026 also have numeric ids inside `sub`: `week3_infra/04_cicd.md` §2.)

**A frequent follow-up: how does user identity travel between internal services?** Service A calls service B on behalf of Ana. If B trusts a header such as `X-User-Id: ana`, then anyone who reaches B can be Ana. Pass a signed token, and let B verify it with its own name as audience. The network position ("it came from inside") is not an identity. That is the core idea of **zero trust**.

The through-line to say: **the industry direction is killing long-lived static secrets in favor of short-lived, automatically-rotated, identity-bound credentials.** That single sentence connects Day 43's secrets hygiene, today, and tomorrow's IAM (`week7_security_design/03_secrets_crypto_cloud.md` §3).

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
11. What is a session fixation attack, and which single line in the login code stops it?
12. Which checks does a complete JWT validation make, and what does each one prevent?
13. A refresh token that was already used arrives again. What do you do, and why not only refuse it?
14. Why can a passkey not be phished, when a six-digit code can?
15. How do you make tenant isolation survive a developer who forgets the `WHERE` clause?

<details markdown="1">
<summary><strong>Answers</strong></summary>

**1.** 401 means that the caller is not authenticated: credentials are missing, wrong or expired, so log in or refresh. 403 means that the caller is known and not allowed. 404 hides the existence of the object, so that ids of other tenants cannot be probed.

**2.** SHA-256 is fast, so a stolen table can be attacked with billions of guesses per second. Argon2 and bcrypt are deliberately slow, and Argon2 also needs much memory per guess. The salt (random, per user, stored with the hash) defeats precomputed tables and attacks on all users at once. The work factor makes each guess expensive. The pepper (one secret outside the database) makes a database dump alone useless.

**3.** Revocation: a session is deleted and is dead at the next request, while a JWT is valid until `exp`. Scale: sessions need a shared store, JWTs are verified locally with a public key. Hybrid: an access JWT of 5 to 15 minutes, a rotating, revocable refresh token stored on the server, and a small denylist at the gateway for the instant case. For one web application, sessions are enough.

**4.** Accepting `alg: none`; HS256/RS256 confusion; missing `exp`, `aud` or `iss` checks; secrets in the payload (also: a weak HS256 secret). `algorithms=["RS256"]` closes the two algorithm traps, because the token no longer chooses.

**5.** Any script on the page can read `localStorage`, so one XSS bug exports a token that works elsewhere until it expires. Better: an `HttpOnly` cookie, or a backend for frontend that keeps the tokens on the server. Residual risks: cookies need CSRF protection, and an injected script can still send requests from the open page.

**6.** The client redirects to the provider with `client_id`, `redirect_uri`, `scope`, `state` and the hash of a one-time verifier. The user logs in there. The provider redirects back with a short-lived code. The client checks `state`, and exchanges code plus verifier for tokens on a direct TLS connection. The token is not returned in the redirect, because URLs leak through history, logs and other apps. `state` prevents that someone else's flow is completed in the user's browser. PKCE makes a stolen code useless, also for clients that cannot keep a secret.

**7.** OAuth 2.0 lets an application act on a user's data with limited rights and without the password: delegated authorization. OIDC adds a signed ID token that tells the application who logged in: authentication.

**8.** RBAC: managers have the permission `refund:create`. ABAC: clerks may void payments under CHF 100 in their own store. ReBAC: members of a group may view all documents in a shared folder. For B2B SaaS: RBAC inside each tenant, because customers understand roles and auditors can list them, plus a few attribute rules. Move to ReBAC if sharing of individual objects becomes a feature.

**9.** Insecure Direct Object Reference: the endpoint loads an object by the id in the request without checking that it belongs to the caller. It is part of Broken Access Control, first on the OWASP list, because it is common and easy to exploit and because functional tests do not notice it. It fails closed when the tenant filter is in the data layer (scoped repository, row-level security): a forgotten check returns nothing.

**10.** EC2, Lambda and ECS roles replace access keys in configuration files. GitHub Actions with OIDC replaces deployment keys stored in CI. IAM database authentication, or automatic rotation, replaces a fixed database password. (Also: short-lived access tokens with rotation instead of long-lived tokens.)

**11.** An attacker plants a session identifier in the victim's browser, waits for the login, and then uses the same identifier. Creating a new identifier at login, and deleting the old one, makes the planted one worthless.

**12.** Signature with a fixed algorithm list (forgery), `exp` (endless use of a leaked token), `nbf` if present (early use), `iss` (tokens from another provider or environment), `aud` (tokens made for another service), and the presence of required claims such as `sub` and `exp` (tokens that never expire, code that runs without a user).

**13.** Revoke the whole family, so both holders must log in again. A second use proves that two parties hold tokens from the same login, and you cannot tell which is honest. If you only refuse the old token, a thief who refreshed *first* keeps the valid one.

**14.** The browser tells the device which origin is asking, and the device has a key only for the real origin. On a copied site there is nothing to sign with. A code is typed by the user, who can be deceived, and it can be forwarded within its 30 seconds.

**15.** Put the tenant into the data layer: a repository that cannot be constructed without a tenant, and PostgreSQL row-level security that filters every query and returns no rows when the tenant is not set. Then test all routes with another tenant's ids.

</details>

**Q: "Design the auth for our new microservices platform."**
→ "Users authenticate at a central identity provider — OIDC, so I don't build login myself; Cognito, Auth0, or Keycloak. The gateway exchanges that for a short-lived RS256 access JWT carrying user ID, tenant, and roles; every service verifies locally with the issuer's public keys — no shared session store, which is the reason to use JWTs here. Refresh tokens are server-side and rotated with reuse detection, so revocation propagates within the access token's 10-minute lifetime; a small gateway denylist covers the instant-kill case. Service-to-service is IAM-role or mTLS based — no static secrets. Authorization is RBAC enforced in each service, deny by default, with data-layer tenant scoping so a missing check fails closed. And audit logs on every authz denial, because that stream is your intrusion detector."
