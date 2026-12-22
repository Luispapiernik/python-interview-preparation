# Day 45 — Applied Crypto, Secrets Management & Cloud Security Hardening

> **You don't need to know how AES works. You need to know what to use, what never to build yourself, and where the keys live.** This day also completes the AWS-security story the interviewer graded 1/4 — IAM done properly is most of cloud security.

**The path through this chapter.** §1 gives one tool per job: hash, MAC, encryption, signature, and TLS, which combines them. §2 asks the harder question: where do the keys live, and how do you replace them? §3 decides who may use them. §4 closes two side doors, containers and pipelines. §5 translates all of it into the words auditors use.

The examples need the `cryptography` package (`uv add cryptography`). `cryptography`, `hashlib` and `hmac` are the libraries you would use in production too.

---

## 1. The crypto mental model — four primitives, four jobs

### 1.1 Four questions, four tools

You send a payment instruction over a network you do not trust. Four different things can worry you:

1. Can someone **read** it? That is *confidentiality*.
2. Was it **changed** on the way? That is *integrity*.
3. Does it really **come from** the claimed sender? That is *authenticity*.
4. Can the sender later **deny** having sent it? The property that prevents this is *non-repudiation*.

Each tool answers some of the questions and not the others. Most crypto bugs in application code come from using a tool for a question it does not answer.

| Primitive | Job | Use | Never |
|---|---|---|---|
| **Hash** (SHA-256) | fingerprint; detects accidental change | checksums, deduplication, commit ids | passwords (too fast: `week7_security_design/02_authn_authz.md` §2) |
| **MAC / HMAC** | hash + shared secret → integrity and authenticity | webhook signatures, signed URLs | comparing with `==` (timing) |
| **Symmetric encryption** (AES-GCM) | confidentiality, one shared key | data at rest, stored tokens | inventing your own mode; reusing a nonce |
| **Asymmetric** (RSA, ECDSA, Ed25519) | signatures and key agreement without a shared secret | TLS, JWT RS256, SSH, code signing | encrypting bulk data (slow: combine with symmetric) |

The word **primitive** means a basic building block. §1.2 to §1.6 take them one at a time.

### 1.2 Encoding and hashing

**Encoding** changes the *form* of data so that a channel accepts it. Base64 turns any bytes into letters and digits. There is no key, so anybody can reverse it. It gives no protection at all.

A **cryptographic hash** turns input of any size into a fixed-size fingerprint. It cannot be reversed, any change of the input gives a completely different result, and nobody can find two inputs with the same result.

```python
import base64
import hashlib

message = b"pay 100.00 CHF to Acme"
print("encoded:", base64.b64encode(message).decode())
print("decoded:", base64.b64decode(base64.b64encode(message)).decode())
print("hash:   ", hashlib.sha256(message).hexdigest()[:32], "...")
print("changed:", hashlib.sha256(b"pay 900.00 CHF to Acme").hexdigest()[:32], "...")
```

```text
encoded: cGF5IDEwMC4wMCBDSEYgdG8gQWNtZQ==
decoded: pay 100.00 CHF to Acme
hash:    eaa14bf6b8f79e07f776b136911bc749 ...
changed: 983ed7c033220d4254b29dfc0b8e294e ...
```

Use SHA-256 as the default. For MD5 and SHA-1, researchers can produce two different inputs with the same hash, so do not use them where security depends on the hash.

**What a hash does not give you:** authenticity. If you send a message together with its SHA-256, an attacker changes the message and computes a new hash. Everybody can compute it, because no secret is involved.

### 1.3 MAC: a hash that needs a key

A **MAC (Message Authentication Code)** is a short tag computed from the message *and a secret key*. Only someone with the key can compute or check it. **HMAC** is the standard way to build a MAC from a hash function, and `HMAC-SHA256` is the common choice.

Why not `sha256(secret + message)`? Because of the internal structure of SHA-256, someone who sees that value can compute the correct tag for the message *plus extra bytes*, without knowing the secret. This is a **length-extension attack**. HMAC hashes twice in a way that prevents it. It is a small example of a big rule: use the finished construction, not your own combination.

A MAC has one limit. Sender and receiver hold the *same* key, so either could have created the tag. It proves the origin to the two parties, but it proves nothing to a third one. For that you need a signature (§1.5).

### HMAC in practice — signing webhooks so they can't be forged *or replayed*

A merchant receiving your webhook must know two things: it came from you, and it isn't an old message being sent again. A MAC over the body proves the first. It doesn't prove the second: anyone who captured one valid request can resend it forever. So sign a **timestamp together with the body**, and reject old or already-seen messages:

```python
import hashlib
import hmac
import json
import time
from enum import Enum


class Verdict(Enum):
    ACCEPT = "accept: process it, answer 200"
    DUPLICATE = "duplicate: do nothing, answer 200"
    REJECT = "reject: answer 401"


def mac(secret: bytes, ts: str, body: bytes) -> str:
    return "v1=" + hmac.new(secret, ts.encode() + b"." + body, hashlib.sha256).hexdigest()


def sign(secret: bytes, body: bytes, now: float) -> dict[str, str]:
    ts = str(int(now))
    return {"X-Timestamp": ts, "X-Signature": mac(secret, ts, body)}


def verify(secrets_: list[bytes], body: bytes, headers: dict[str, str], seen_ids: set[str],
           now: float, tolerance_s: int = 300) -> Verdict:
    ts, signature = headers.get("X-Timestamp", ""), headers.get("X-Signature", "")
    if not (ts.isascii() and ts.isdigit()):
        return Verdict.REJECT
    matches = [hmac.compare_digest(mac(s, ts, body).encode(), signature.encode()) for s in secrets_]
    if not any(matches):
        return Verdict.REJECT                       # forged, changed, or signed with an unknown secret
    if abs(now - int(ts)) > tolerance_s:
        return Verdict.REJECT                       # too old, or a clock problem
    event_id = json.loads(body)["id"]               # parsed only after the signature is proven
    if event_id in seen_ids:
        return Verdict.DUPLICATE
    seen_ids.add(event_id)                          # in production: INSERT into a table with a unique key
    return Verdict.ACCEPT


old, new = b"old-secret-0123456789abcdef01234", b"new-secret-0123456789abcdef01234"
body = json.dumps({"id": "evt_1", "type": "payment.captured", "amount_cents": 5000}).encode()
seen: set[str] = set()
t0 = time.time()
headers = sign(old, body, t0)

print("first delivery:   ", verify([new, old], body, headers, seen, t0 + 1).name)
print("same again:       ", verify([new, old], body, headers, seen, t0 + 5).name)
print("ten minutes later:", verify([new, old], body, headers, set(), t0 + 600).name)
print("amount changed:   ", verify([new, old], body.replace(b"5000", b"9000"), headers, set(), t0 + 1).name)
print("re-serialised:    ", verify([new, old], json.dumps(json.loads(body), separators=(",", ":")).encode(),
                                   headers, set(), t0 + 1).name)
print("new timestamp:    ", verify([new, old], body, headers | {"X-Timestamp": str(int(t0) + 600)}, set(),
                                   t0 + 600).name)
```

```text
first delivery:    ACCEPT
same again:        DUPLICATE
ten minutes later: REJECT
amount changed:    REJECT
re-serialised:     REJECT
new timestamp:     REJECT
```

Read the last four lines as an attacker's attempts:

- **Ten minutes later.** The signature is still correct. Only the age check stops the replay.
- **Amount changed.** The body no longer fits the signature.
- **New timestamp.** Changing the timestamp to look fresh breaks the signature, because the timestamp is *inside* the signed text.
- **Re-serialised.** This is not an attack, it is the most common integration bug. The receiver parsed the JSON and wrote it again. The spaces changed, so the bytes changed. **Sign and verify the raw bytes.** In FastAPI, use `await request.body()`, not the parsed model.

More details that show you've built this:

- The version prefix `v1=` lets you introduce a new algorithm later. During the change you send both.
- `verify` accepts **two active secrets**. Rotation then works without a gap: the receiver adds the new secret, the sender switches, the receiver removes the old one.
- `compare_digest` takes a time that does not reveal how much of a guess was right.
- **A duplicate is not an error.** Webhook senders retry when they get no answer in time, so an honest repeat is normal. Answer 200, or the sender will try again and again.
- **The sender signs every retry again,** with a new timestamp and the *same* event id. Otherwise an honest retry after ten minutes would be rejected as too old.
- Store the event id *in the same database transaction* as the effect of the event. If you mark it as seen and then crash before processing, the retry is ignored and the event is lost.

**Test:** the six cases above. **Detect:** count rejections by reason. Usually there are none, so any rise is a wrong secret, a clock problem or an attempt. Drill D7.4 in `practice/U07_security_design.md` replays a captured request against both versions.

### 1.4 Symmetric encryption: AES-GCM

**Symmetric** means that one key encrypts and decrypts. **AES** (Advanced Encryption Standard) is the usual algorithm, and it is very fast because processors have instructions for it. AES itself transforms one block of 16 bytes. A **mode** defines how to use it for longer messages.

Older modes such as **CBC** (Cipher Block Chaining) only hide the content. They do not notice when somebody changes the ciphertext. Worse, if the server answers differently for "bad padding" and "bad content", an attacker can use those answers to recover the plaintext step by step. This is a **padding oracle** attack.

Modern modes are **AEAD (Authenticated Encryption with Associated Data)**. They encrypt and add an authentication tag in one operation. If one bit was changed, decryption *fails* instead of returning garbage. **AES-GCM** is the common one. ChaCha20-Poly1305 is another.

```python
import os

from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

key = AESGCM.generate_key(bit_length=256)
aead = AESGCM(key)


def encrypt(plaintext: bytes, context: bytes) -> bytes:
    nonce = os.urandom(12)                                    # new for every message; not secret
    return nonce + aead.encrypt(nonce, plaintext, context)


def decrypt(blob: bytes, context: bytes) -> bytes:
    return aead.decrypt(blob[:12], blob[12:], context)


blob = encrypt(b"CH93 0076 2011 6238 5295 7", b"merchant:acme")
print("size:", len(b"CH93 0076 2011 6238 5295 7"), "->", len(blob))
print("read back:", decrypt(blob, b"merchant:acme").decode())

damaged = blob[:-1] + bytes([blob[-1] ^ 1])                   # flip one bit
for name, data, context in (("one bit changed", damaged, b"merchant:acme"),
                            ("moved to another merchant", blob, b"merchant:globex")):
    try:
        decrypt(data, context)
    except InvalidTag:
        print(f"{name}: refused")
```

```text
size: 26 -> 54
read back: CH93 0076 2011 6238 5295 7
one bit changed: refused
moved to another merchant: refused
```

- **The size** grows by 28 bytes: 12 for the nonce and 16 for the tag. Plan the column for that.
- **The associated data** (`context`) is not encrypted, but it is part of the tag. Here it ties the ciphertext to its owner. Someone with write access to the database cannot copy Acme's encrypted account number into Globex's row.
- **The nonce** ("number used once") must never repeat with the same key.

Why is a repeated nonce so bad? GCM produces a stream of pseudo-random bytes from key and nonce, and combines it with the message by XOR (a bitwise operation that undoes itself when applied twice). The same key and nonce give the same stream. Combine the two ciphertexts, and the stream cancels out:

```python
import os

from cryptography.hazmat.primitives.ciphers.aead import AESGCM

aead = AESGCM(AESGCM.generate_key(bit_length=256))
nonce = os.urandom(12)
a, b = b"amount=000100", b"amount=925000"
ca, cb = aead.encrypt(nonce, a, None), aead.encrypt(nonce, b, None)      # the mistake: same nonce twice


def xor(x: bytes, y: bytes) -> bytes:
    return bytes(i ^ j for i, j in zip(x, y))


print(xor(ca[:13], cb[:13]) == xor(a, b))
```

```text
True
```

Without the key, an observer now knows how the two messages differ. If one is known, the other is too. Nonce reuse also lets an attacker forge tags. A random 12-byte nonce per message is safe for up to about 2³² messages per key, which is a good reason to change keys (§2).

**When you only need "encrypt this value",** use **Fernet** from the same library. It takes no decisions from you: AES-128-CBC plus HMAC-SHA256 in the correct order, a random initial value, a version byte and a timestamp. `Fernet(key).encrypt(data)` and `.decrypt(token)` are the whole interface. It has no associated data.

### 1.5 Asymmetric cryptography: two keys

**Asymmetric** cryptography uses a key pair. The **private key** stays with its owner, and the **public key** may be given to everybody. It solves a problem that symmetric keys cannot: two parties that never met have no safe way to share a secret first. It has two main uses.

**Digital signatures.** The private key signs, and everybody with the public key can verify.

```python
from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey

private = Ed25519PrivateKey.generate()          # stays with the signer
public = private.public_key()                   # given to everybody

release = b"shop-api 2.4.1 sha256:9f2c"
signature = private.sign(release)
for name, data in (("original", release), ("changed", b"shop-api 2.4.2 sha256:9f2c")):
    try:
        public.verify(signature, data)
        print(name, "-> valid")
    except InvalidSignature:
        print(name, "-> invalid")
```

```text
original -> valid
changed -> invalid
```

Compare with HMAC: here the verifier cannot create signatures. So a signature convinces third parties, and one leaked verifier does no harm. Use HMAC between two parties that share a secret, because it is simple and fast. Use signatures when many parties verify: JWTs across services, software releases, webhooks to thousands of customers.

**Key agreement.** Two parties exchange public values and both compute the same secret, while an observer of the exchange cannot. This is **Diffie-Hellman**. TLS uses the elliptic-curve version with fresh values for each connection.

Asymmetric operations are far slower than symmetric ones and work on small inputs. So real systems are **hybrid**: asymmetric cryptography to agree on a key, symmetric encryption for the data.

### 1.6 TLS and certificates: the tools combined

**TLS (Transport Layer Security)** protects a network connection. The full treatment is in `tooling/03_tls.md` §2, and the introduction is in `foundations/03_networks_from_scratch.md` §6. In terms of the tools above, TLS 1.3 does this:

1. **Key agreement.** Client and server send fresh Diffie-Hellman values and derive shared keys. Because the values are thrown away afterwards, a private key stolen next year cannot decrypt traffic recorded today. This is **forward secrecy**.
2. **Signature.** The server signs the handshake with the private key that belongs to its certificate. That proves it is the server and not somebody in the middle.
3. **AEAD.** The data travels under AES-GCM or ChaCha20-Poly1305.

A **certificate** answers the question "whose public key is this?". It is a document that contains a domain name, a public key and validity dates, signed by a **certificate authority (CA)**. Your operating system or browser has a list of root CAs that it trusts. The server sends its own certificate and the intermediate ones, and the client checks a chain of signatures up to a trusted root, then the name and the dates.

What this means for your work:

- **Never set `verify=False`.** The connection is still encrypted, but you no longer know *with whom*. For an internal CA, give the client that CA: `requests.get(url, verify="/etc/ssl/internal-ca.pem")`.
- **Automate renewal.** The maximum lifetime of public certificates is falling: 200 days since 15 March 2026, 100 days from 15 March 2027, 47 days from 15 March 2029. Renewing by hand is no longer realistic. Use an ACME client such as Certbot (ACME is the renewal protocol of Let's Encrypt), or AWS Certificate Manager.
- **Monitor expiry from outside,** with an alert some weeks before the date. An expired certificate is a complete outage with a known date.
- **Post-quantum cryptography.** A large quantum computer could break today's key agreement, and traffic can be recorded now for that day. Browsers and large providers therefore already use a hybrid key agreement, which combines a classical and a quantum-resistant method. For most teams the task is to keep TLS libraries up to date.

### 1.7 Encryption at rest: three levels, three threats

**At rest** means stored on a disk, as opposed to **in transit**, on a network. "We encrypt at rest" says little until you name the threat:

| Level | How | Protects against | Does not protect against |
|---|---|---|---|
| Disk or volume | KMS-encrypted EBS, RDS, S3; transparent to the application | a stolen disk, a snapshot copied without key access | SQL injection, a stolen database password: the database decrypts for any valid user |
| Field | the application encrypts the column (§1.4, §2.2) | a database dump, a curious administrator, a leaked backup | a compromised application server |
| Client-side / end-to-end | only the client has the key | your own servers and staff | a compromised client; and you lose search and recovery |

Field encryption has a price: you cannot search or sort an encrypted column. For an exact lookup, store an additional HMAC of the value, called a **blind index**, and search for that.

Say which threat each level addresses. That's the difference between listing features and doing security.

### 1.8 The section in one minute

Sentences that carry interviews:

- "Hashing is one-way; encryption is reversible; *encoding* (base64) is neither secret nor safe. JWT payloads are encoded, not encrypted."
- "A MAC proves integrity and origin between two parties that share a key. A signature proves it to everybody."
- "AEAD, the GCM in AES-GCM, means encryption plus integrity in one: tampered ciphertext fails to decrypt rather than decrypting to garbage. Never reuse a nonce with the same key."
- "TLS is hybrid: asymmetric to authenticate and agree on keys, symmetric for the data."
- **The golden rule: don't roll your own crypto — at any layer.** Not your own cipher, but also not your own composition of correct primitives, which is where padding-oracle and nonce-reuse bugs live. In Python: `cryptography` (AES-GCM or `Fernet`), `secrets` for randomness, `hashlib` and `hmac` for the basics.

---

## 2. Key & secrets management — where security programs actually fail

### 2.1 The problem: you moved the secret, you did not remove it

You encrypted the bank account column. Where is the key? If it is in the same database, or in the same repository, whoever takes one takes both. Encryption turns the problem "protect 50 GB of data" into "protect 32 bytes". That is progress only if the 32 bytes get much better protection than the data had.

A **KMS (Key Management Service)** provides it. It keeps keys inside **HSMs** (Hardware Security Modules, devices built so that a key cannot be read out). You cannot download the key. You send a request, "decrypt this", and the service checks your identity, does the work inside, and writes an audit record.

### 2.2 Envelope encryption

Sending all data to the KMS would be slow and expensive, and AWS KMS accepts at most 4,096 bytes per direct `Encrypt` call. So two levels of keys are used:

- A **data key** encrypts the data, locally and fast.
- The **KMS key** (older texts say "master key") encrypts the data key.
- You store the *encrypted* data key next to the data.

```text
write:  app -- GenerateDataKey --> KMS
        app <- data key (plain) + data key (wrapped) --
        app: encrypt the data with the plain key, forget the plain key
        store: [ wrapped data key | nonce | ciphertext ]

read:   app -- Decrypt(wrapped data key) --> KMS     (permission check + audit record)
        app <- data key (plain) --
        app: decrypt the data
```

It is like putting a house key into an envelope that only one person can open. This model runs without AWS. `FakeKms` plays the service:

```python
import os
from dataclasses import dataclass

from cryptography.hazmat.primitives.ciphers.aead import AESGCM


class FakeKms:
    """Stands for AWS KMS: the KMS key never leaves this object, and every use is logged."""

    def __init__(self) -> None:
        self._key = AESGCM(AESGCM.generate_key(bit_length=256))
        self.enabled = True
        self.log: list[str] = []

    def generate_data_key(self, context: bytes) -> tuple[bytes, bytes]:
        plain = AESGCM.generate_key(bit_length=256)
        nonce = os.urandom(12)
        self.log.append(f"GenerateDataKey {context.decode()}")
        return plain, nonce + self._key.encrypt(nonce, plain, context)

    def decrypt(self, wrapped: bytes, context: bytes) -> bytes:
        self.log.append(f"Decrypt {context.decode()}")
        if not self.enabled:
            raise PermissionError("KMS key is disabled")
        return self._key.decrypt(wrapped[:12], wrapped[12:], context)


@dataclass(frozen=True)
class Record:                                    # what is stored in the database
    wrapped_key: bytes
    nonce: bytes
    ciphertext: bytes


def seal(kms: FakeKms, plaintext: bytes, context: bytes) -> Record:
    data_key, wrapped = kms.generate_data_key(context)
    nonce = os.urandom(12)
    return Record(wrapped, nonce, AESGCM(data_key).encrypt(nonce, plaintext, context))


def open_(kms: FakeKms, record: Record, context: bytes) -> bytes:
    data_key = kms.decrypt(record.wrapped_key, context)
    return AESGCM(data_key).decrypt(record.nonce, record.ciphertext, context)


kms = FakeKms()
ctx = b"merchant=acme"
row = seal(kms, b"CH93 0076 2011 6238 5295 7", ctx)
print("stored sizes:", len(row.wrapped_key), len(row.nonce), len(row.ciphertext))
print("read:", open_(kms, row, ctx).decode())
kms.enabled = False
try:
    open_(kms, row, ctx)
except PermissionError as exc:
    print("after disabling the key:", exc)
print(kms.log)
```

```text
stored sizes: 60 12 42
read: CH93 0076 2011 6238 5295 7
after disabling the key: KMS key is disabled
['GenerateDataKey merchant=acme', 'Decrypt merchant=acme', 'Decrypt merchant=acme']
```

What this design gives you:

1. **Access control.** The right to read the *data* is now the right to call `Decrypt`. A database dump alone is useless.
2. **One switch.** Disable the KMS key, and nothing can be unwrapped any more: all the data becomes unreadable at once. One precision: a process that already holds a plain data key in memory can continue until it forgets it.
3. **Audit.** Every unwrap leaves a record. A service that normally decrypts 50 records per minute and suddenly decrypts 50,000 is an alert.
4. **Context.** AWS calls the associated data the *encryption context*. It must be the same for encryption and decryption, and it appears in the audit log.

One KMS call per record costs time and money. The usual compromise is to use one data key for a group of records or for some minutes, and to cache it in memory. The AWS Encryption SDK for Python implements the pattern, including the cache. Use it, not this model.

### 2.3 Key rotation: three different things

Why rotate a key that nobody has stolen? Because you may not know about a theft, and rotation limits how long a stolen key is useful. It also proves that the procedure works before the day you need it in a hurry.

"Do you rotate your keys?" can mean three things:

| What rotates | What happens | Effort |
|---|---|---|
| **The KMS key material** | KMS makes a new version. New data keys use it. Old versions stay, so old wrapped keys still open. | A setting that you switch on. For customer-managed symmetric keys: every 365 days by default, configurable from 90 to 2,560 days |
| **The wrapping** | Each wrapped data key is unwrapped and wrapped under another KMS key. The data is not touched. | Small: one short key per record, 60 bytes in the model above |
| **The data key** | The data is decrypted and encrypted again. | A migration job over all data. Needed when a *data key* leaked |

So automatic rotation in KMS does **not** re-encrypt your data. It limits how much is protected by one key version. If a data key leaked, only the third row helps.

At application level, the pattern is always the same: **add the new key, use both, move the data, remove the old key**. `MultiFernet` shows it:

```python
from cryptography.fernet import Fernet, InvalidToken, MultiFernet

old, new = Fernet(Fernet.generate_key()), Fernet(Fernet.generate_key())
stored = old.encrypt(b"totp-secret-of-ana")

both = MultiFernet([new, old])                  # encrypts with the first, decrypts with any
print("step 1, both keys:", both.decrypt(stored).decode())
stored = both.rotate(stored)                    # decrypt with any key, encrypt again with the first
print("step 2, new key only:", new.decrypt(stored).decode())
try:
    old.decrypt(stored)
except InvalidToken:
    print("step 3, the old key can be destroyed")
```

```text
step 1, both keys: totp-secret-of-ana
step 2, new key only: totp-secret-of-ana
step 3, the old key can be destroyed
```

Store a key id next to every ciphertext. Then you can count how many records still need the old key before you destroy it. Destroying a key is final. For that reason AWS KMS makes you wait 7 to 30 days between scheduling the deletion and the deletion itself.

### 2.4 Secrets managers

A KMS protects *keys that stay inside*. A **secrets manager** stores *values that your application must read*: a database password, a partner's API key. AWS Secrets Manager, Parameter Store with `SecureString`, and HashiCorp Vault are the common ones. AWS Secrets Manager itself uses envelope encryption with a KMS key.

The lifecycle of a secret (it extends `week7_security_design/01_owasp_web_security.md` §4):

1. **Provision at run time.** The application reads the secret when it starts. It is not baked into an image or written into a build variable.
2. **Scope by identity.** "This Lambda may read exactly this secret."
3. **Rotate automatically.**
4. **Audit every read.** Each `GetSecretValue` call is recorded in CloudTrail, the AWS log of API calls.

Reading it in Python (needs an AWS account and `uv add boto3`):

```python
import json
import time

import boto3

client = boto3.client("secretsmanager")
_cache: tuple[float, dict[str, str]] | None = None


def database_credentials(max_age_s: float = 300) -> dict[str, str]:
    global _cache
    if _cache is None or time.monotonic() - _cache[0] > max_age_s:
        response = client.get_secret_value(SecretId="shop/prod/db")
        _cache = (time.monotonic(), json.loads(response["SecretString"]))
    return _cache[1]
```

The cache matters in two ways. Without it, every request pays a network call and a fee. With an *endless* cache, a rotated password breaks the service until the next restart. Five minutes is a common middle. In addition, clear the cache and retry once when the database refuses the password.

**How do you rotate a database password without an outage?** If you change the password of the only user, connections opened between the change and the cache refresh fail. The solution is **two users**, `app_a` and `app_b`, with the same rights. The application uses `app_a`. The rotation sets a new password for `app_b`, tests it, and writes `app_b` into the secret. The applications move over as their caches expire, and `app_a` still works. The next rotation goes the other way.

**Better still: no password.** RDS supports **IAM database authentication**, where the application gets a token that is valid for 15 minutes for opening a connection.

**Config ≠ secrets.** A feature flag or a timeout is configuration: it belongs in normal config or Parameter Store, where people can read and review it. A credential belongs in the secrets manager. If you put everything into the secrets manager, access to it becomes too broad.

### 2.5 🎯 "A developer just committed the DB password to GitHub"

The answer is an order of steps, and the order is what they check:

1. **Rotate the credential immediately.** Assume it is known. Bots find keys in public repositories within minutes. Deleting the commit is not remediation, because history, forks, clones and caches keep it.
2. **Check whether it was used.** Look in the database's connection log for unknown addresses, and in CloudTrail for a cloud key: which calls did it make since the commit? If there are signs of use, it is now a security incident with its own process, which may include a duty to notify.
3. **Clean up.** Remove the value from the code. Rewriting history is optional and comes last, because the value is already worthless.
4. **Fix the system.** A secret scanner before the commit and in CI (`gitleaks`), push protection at GitHub, and the value in a secrets manager. Ideally, remove the human from the loop with IAM authentication, so that no password exists.
5. **No blame.** If people are punished, the next one stays silent, and you lose the hours that matter most.

*Rotate first, then process* shows incident maturity.

### 2.6 The section in one minute

Data is encrypted with a **data key**, and the data key is encrypted with a **KMS key that never leaves the KMS**. You store the wrapped data key next to the data: envelope encryption. Access control, audit and the off switch are then in one place. KMS rotation creates a new key version and does not re-encrypt old data. Application secrets live in a secrets manager, are read at run time by role, cached for minutes, and rotated with two users so that nothing breaks. The best secret is the one that does not exist: a role with short-lived credentials.

---

## 3. IAM — the heart of the AWS security answer

**IAM (Identity and Access Management)** is the AWS service that decides whether an API call is allowed. In the cloud, everything is an API call: read a file, start a server, delete a database. So identity is the real perimeter, more than the network. `week3_infra/02_aws.md` §3 reads a policy line by line and implements the evaluation rules in a lab. This section gives the security view.

### 3.1 The four levers

- **Identities.** People sign in through **SSO** (single sign-on: one company login for all systems, with MFA). Programs use roles.
- **Policies.** JSON documents with *effect* (Allow or Deny), *action* (which API call), *resource* (which object) and *condition* (under which circumstances).
- **Roles.** An identity without a password. A trusted principal *assumes* it and receives credentials that expire, usually within an hour. The role's **trust policy** says who may assume it. Roles are *the* mechanism of cloud security.
- **Resource policies.** Policies attached to the thing itself, such as an S3 bucket, an SQS queue or a KMS key. They say who may use it.

### 3.2 Least privilege, concretely

"Least privilege" is a slogan until you show a policy. Here is the permission policy of a payment Lambda:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "OneTable",
      "Effect": "Allow",
      "Action": ["dynamodb:GetItem", "dynamodb:PutItem"],
      "Resource": "arn:aws:dynamodb:eu-central-2:111122223333:table/payments"
    },
    {
      "Sid": "OneSecret",
      "Effect": "Allow",
      "Action": "secretsmanager:GetSecretValue",
      "Resource": "arn:aws:secretsmanager:eu-central-2:111122223333:secret:shop/prod/partner-??????"
    },
    {
      "Sid": "OneKeyOnlyThroughSecretsManager",
      "Effect": "Allow",
      "Action": "kms:Decrypt",
      "Resource": "arn:aws:kms:eu-central-2:111122223333:key/EXAMPLE-KEY-ID",
      "Condition": {
        "StringEquals": { "kms:ViaService": "secretsmanager.eu-central-2.amazonaws.com" }
      }
    }
  ]
}
```

- An **ARN** (Amazon Resource Name) is the full name of one AWS object: service, region, account and name. `eu-central-2` is Zurich, and `111122223333` is an example account number.
- The first statement names two actions on one table. There is no `DeleteItem` and no `Scan`, so a bug or an intruder in this function cannot erase or copy the whole table.
- The `-??????` at the end of the secret's name is there because Secrets Manager adds a hyphen and six random characters to every ARN. Each `?` stands for one character. With `partner-*`, the function could also read a secret called `partner-admin`.
- The condition `kms:ViaService` says that this role may use the key only through Secrets Manager, not to decrypt arbitrary data.

The sentence to give: "My payment Lambda's execution role allows `GetItem` and `PutItem` on *that one table*, `kms:Decrypt` on *one key*, `GetSecretValue` on *one secret* — not `dynamodb:*`. The blast radius of a compromise is the role, not the account."

**How do you get there in practice?** Nobody writes a perfect policy at the first attempt. Start narrow, run the integration tests, and add the action that `AccessDenied` names. For existing roles, **IAM Access Analyzer** can propose a policy from the calls that were really made (from CloudTrail) and lists permissions that nobody has used for months.

⚠️ Some permissions look harmless and give everything. `iam:PassRole` with `Resource: "*"` lets a user start a machine with an administrator role and then use that role. The right to change policies is the right to grant oneself anything. Review these with special care.

### 3.3 The five IAM sentences that answer 80% of AWS-security questions

1. "Humans get SSO with MFA; workloads get **roles**; nobody gets long-lived access keys."
2. "Roles beat keys because credentials are short-lived, automatically rotated and never stored: EC2 instance profiles, Lambda execution roles, GitHub Actions OIDC."
3. "Everything is denied by default until something allows it, and an explicit deny beats any allow."
4. "Cross-account access needs both sides: the identity policy in the caller's account and the resource policy, or a role's trust policy, in the other. Within one account, one of the two is normally enough."
5. "CloudTrail is the audit log of API calls, and a security review starts there."

Two precisions on number 5. CloudTrail records **management events** (creating, changing, deleting resources) by default and keeps them searchable for 90 days. To keep them longer, create a trail that writes to S3. **Data events**, such as each read of an S3 object, are off by default because of their volume. Switch them on for sensitive buckets, or you cannot answer "which files did they read?" after an incident.

### 3.4 Network layers

The network is the second wall. It matches your VPC notes in `week3_infra/02_aws.md` §2.

- **Public subnets** hold only load balancers and NAT gateways. (A NAT gateway lets private machines open connections to the internet, but nobody outside can open one to them.) Applications and databases are in **private subnets**.
- **VPC endpoints** give private access to AWS services such as S3 and DynamoDB, so that traffic does not cross the public internet. An endpoint policy can also say "only our own buckets", which blocks copying data to a foreign one.
- **Egress filtering** limits where servers may connect. It weakens SSRF and data theft (`week7_security_design/01_owasp_web_security.md` §4).

The classic comparison question:

| | Security group | Network ACL (NACL) |
|---|---|---|
| Attached to | a network interface (instance, task, database) | a subnet |
| State | **stateful**: the answer to an allowed request is allowed automatically | **stateless**: you must allow the answer too, on ports 1024–65535 |
| Rules | only allow | allow and deny |
| Evaluation | all rules together | in order of number; the first match decides |
| Typical use | the main tool: "the database accepts 5432 only from the app's security group" | a coarse extra: block one address range |

Notice the typical rule: a security group can name *another security group* as source. It then follows the application when machines come and go, with no IP addresses to maintain.

### 3.5 Shared responsibility

AWS secures the cloud: buildings, hardware, the hypervisor, and patches of managed services. You secure what is *in* it: IAM, data, configuration, code. The line moves with the service. On EC2 you patch the operating system. On Lambda you do not, but your dependencies are still yours.

Most cloud breaches begin on the customer's side: a public bucket, an over-broad role, a leaked key. So the highest-value security work is boring:

- IAM hygiene, and no access keys.
- Encryption and private access as defaults. S3 blocks public access for new buckets by default, so keep that switched on for the whole account.
- CloudTrail in all regions, stored in a separate account that the workload accounts cannot change.
- Automatic checks. **AWS Config** records configurations and tests them against rules. **Security Hub** collects findings. **GuardDuty** looks for suspicious behaviour in the logs, for example instance credentials used from outside AWS.

### 3.6 The section in one minute

Identity is the perimeter. People: SSO plus MFA. Programs: roles with short-lived credentials. Policies name exact actions on exact resources. Deny by default, explicit deny wins, and cross-account needs both sides. The network adds private subnets, security groups that reference each other, endpoints and egress rules. CloudTrail, Config and GuardDuty give the evidence. AWS secures the platform, you secure identity, data, configuration and code.

---

## 4. Hardening checklists — containers and pipelines (closes the loop with Weeks 3 & tooling)

### 4.1 Containers

Assume that someone can run code inside your container, through a vulnerable library for example. Hardening decides what they can do next. `week3_infra/01_docker.md` §7 explains each mechanism. Here is the result:

```dockerfile
FROM python:3.14-slim AS build
COPY --from=ghcr.io/astral-sh/uv:0.14 /uv /bin/uv
WORKDIR /app
COPY pyproject.toml uv.lock ./
RUN uv sync --locked --no-dev --no-install-project

FROM python:3.14-slim
RUN useradd --uid 10001 --no-create-home app
WORKDIR /app
COPY --from=build /app/.venv /app/.venv
COPY src/ /app/src/
USER 10001
CMD ["/app/.venv/bin/python", "-m", "src.main"]
```

- **Two stages.** The first installs the dependencies. The second copies only the result, so build tools and caches are not in the image that runs.
- **A small base** (`slim`) means fewer programs that can have a vulnerability or help an intruder. **Distroless** images go further and contain no shell, which also makes debugging harder.
- **`USER 10001`** avoids root. A numeric id lets Kubernetes verify that the user is not root.
- For production, **pin images by digest** (`python:3.14-slim@sha256:…`), because a tag can point to other content tomorrow. Let a bot propose updates, or you will never get security patches.

**The layer-history trap.** An image is a stack of layers, and each instruction adds one. A file that is copied in one step and deleted in the next is still in the lower layer:

```dockerfile
COPY .env .
RUN ./build.sh && rm .env
```

Anyone who can pull this image can read `.env`. Build arguments (`ARG TOKEN`) are visible with `docker history --no-trunc <image>`. **Never `COPY` secrets or pass them as build arguments.** If the build needs a secret, use a secret mount (`RUN --mount=type=secret,id=token …`), which exists only during that step and is not stored. Also list `.env` in `.dockerignore`.

At run time: a read-only root file system, all Linux capabilities dropped, `no-new-privileges`, memory and process limits, and never `--privileged`. On ECS or EKS, give each service its own role (IAM again). Scan images with `trivy image <name>` in the pipeline, and again on a schedule, because new vulnerabilities are found in old images.

### 4.2 The pipeline is production

A **CI/CD** system (continuous integration and delivery) can write to production. Whoever controls the pipeline controls production, often with less supervision than an administrator has. So treat it as a production system:

```yaml
name: deploy
on:
  push:
    branches: [main]

permissions:
  contents: read

jobs:
  checks:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@<full-commit-sha>
      - uses: astral-sh/setup-uv@<full-commit-sha>
      - run: uv sync --locked
      - run: uv run pytest
      - run: uv run pip-audit

  deploy:
    needs: checks
    runs-on: ubuntu-latest
    environment: production
    permissions:
      contents: read
      id-token: write
    steps:
      - uses: actions/checkout@<full-commit-sha>
      - uses: aws-actions/configure-aws-credentials@<full-commit-sha>
        with:
          role-to-assume: arn:aws:iam::111122223333:role/shop-deploy
          aws-region: eu-central-2
      - run: ./deploy.sh
```

1. **`permissions`** limits the token that GitHub gives to the job. `contents: read` means that the job cannot push code. `id-token: write` allows it to ask for an OIDC token. Only the `deploy` job has it. The `checks` job runs test code and third-party packages, so it gets no way to reach the cloud.
2. **`needs: checks`** makes the tests and `pip-audit` a gate: if one fails, `deploy` does not start. (`pip-audit` is a development dependency of the project here.)
3. **No stored cloud key.** The AWS action exchanges the OIDC token for credentials that live one hour (`week7_security_design/02_authn_authz.md` §6). The role's trust policy accepts only this repository and this environment.
4. **`environment: production`** can require an approval by another person before the job starts.
5. **`@<full-commit-sha>`** pins the action. Replace the placeholder with the 40-character commit hash. A tag can be moved to malicious code, a hash cannot.
6. **Branch protection** on `main` requires a review and passing checks. An attacker who can merge can deploy.

Three more habits. Do not give secrets to workflows that run code from foreign pull requests. In GitHub, be careful with the trigger `pull_request_target`, which runs with the rights of your repository. Make secret scanning, dependency audit and image scanning *gates*, which means that the pipeline stops when they fail. And sign what you build: an **attestation** is a signed statement "this image was built from this commit by this workflow", and the deployment can check it. This is called **provenance**.

**Detect:** alert when the deployment role is used outside the pipeline, when branch protection is changed, and when a workflow file is changed.

### 4.3 The section in one minute

Containers: non-root user, small base, multi-stage build, no secrets in layers or build arguments, digests pinned, images scanned, read-only file system, capabilities dropped, one role per service. Pipelines: OIDC instead of stored keys, minimal token permissions, actions pinned by commit hash, protected branches with review, scanning as a gate, signed artifacts.

---

## 5. Compliance vocabulary — 60 seconds, since you touch payments

Compliance means proving to an outsider that you handle data properly. One sentence per framework is enough in most interviews. For payments and for Swiss employers, know the reasoning behind it.

### 5.1 PCI DSS: scope is the whole game

The **Payment Card Industry Data Security Standard (PCI DSS)**, currently version 4.0.1, applies to every organisation that stores, processes or transmits card data. It is a contract of the card industry, not a law. The **PAN** (primary account number) is the long number on the card.

**Scope** is the set of systems that the requirements apply to: everything that touches card data, *plus everything connected to it* that could affect its security. If one service in a flat network logs a PAN, the log system, its backups and its administrators are in scope too.

So the best control is architectural: keep card data out.

```text
Without tokenization                      With tokenization

browser -> web app -> API -> queue        browser --(card data)--> payment provider
              |        |       |              |                          |
             logs   database  worker          |<------- token -----------|
                                              v
all of these are in scope                 web app -> API -> database: token + last 4 digits
                                          out of scope, or much reduced requirements
```

**Tokenization** replaces the PAN with a random stand-in, the token. The provider keeps the real number in its vault. A token is not encryption: there is no key and no mathematics that leads back to the PAN. Someone who steals your database gets values that work only with your account at that provider.

Two rules have no exceptions. **Never store the CVV, PIN block or full track data after authorization**, not even encrypted. **Never log a PAN**; the redaction filter in `week7_security_design/01_owasp_web_security.md` §5 is the safety net. The rest, with the four techniques to reduce scope, is in `domain/01_card_payments.md` §6.

"Out of scope" does not mean "no duties". A shop that uses a hosted payment page still fills in a short self-assessment. It must also protect the page that loads the provider's form, because an injected script there could copy the card data before the provider sees it.

"We kept most systems out of scope by tokenizing at the edge" is a strong sentence, if it's true for a system you worked on. Check that before you say it about Bold, because the next question is "where exactly does the token come from?".

### 5.2 SOC 2

**SOC 2** is an audit report about how a service company protects customer data. Business customers ask for it before they buy. The auditor checks that you have controls *and that you follow them*. A **Type I** report describes one date. A **Type II** report tests a period of months, and it is the one customers want.

For an engineer it means evidence: every change has a reviewed pull request, access rights are reviewed regularly, people who leave lose access quickly, incidents have a record. "SOC 2 readiness" is mostly the hygiene in this file, plus the habit of leaving a trace.

### 5.3 GDPR and the Swiss FADP

The **GDPR** (General Data Protection Regulation) is the EU law on personal data. In Switzerland, the revised **FADP** (Federal Act on Data Protection, often written nFADP) has been in force since 1 September 2023 and follows similar principles. Three of them change your design:

- **Data minimisation.** Do not collect a field without a purpose. Data you do not have cannot leak.
- **Deletion.** A person can ask for erasure, but accounting law requires you to keep invoices for years. So you must know, per field, where it lives and which rule applies. A common result: keep the booking, and remove or pseudonymise the name and contact data that are no longer needed.
- **Residency and transfers.** In which country is the data, and who can access it from where? This question is common at Swiss banks (`domain/02_swiss_payments_and_regulation.md` §6).

**Deletion by destroying the key** (*crypto-shredding*) solves a real problem: you cannot remove one person from old backups or from an append-only event log. Encrypt each person's data with a separate data key (§2.2) and store the keys in one place that is *not* kept in long-term backups. To delete the person, delete that key. All copies become unreadable. The design must exist from the beginning, and whether it counts as erasure in a specific case is a question for the lawyers.

### 5.4 The section in one minute

PCI DSS: reduce scope. Tokenize at the provider, so that raw card numbers never enter your systems, never store the CVV, never log a PAN. SOC 2: controls plus evidence that you follow them. GDPR and FADP: collect little, know where personal data lives, be able to delete it, and know in which country it is.

---

## 6. Self-check

1. Hash vs HMAC vs encryption vs encoding — one job each; where does JWT's payload sit?
2. Explain envelope encryption and why revoking one KMS key revokes everything.
3. What threat does disk-level encryption at rest address, and what does it *not* protect against?
4. Why AEAD (AES-GCM) over plain AES-CBC? What does "don't roll your own" mean *beyond* ciphers?
5. The committed-password scenario — first action, and the three follow-ups, in order.
6. Recite the five IAM sentences. What pair of policies must agree for cross-account access?
7. Security groups vs NACLs — stateful/stateless, level, and evaluation model.
8. Shared responsibility: three things AWS owns, three you own, and where breaches actually happen.
9. Five container-hardening measures and the layer-history trap.
10. Why is CI/CD a production security surface? Name four hardening moves.
11. A webhook is HMAC-signed. How can an attacker still abuse it, and which three additions stop that?
12. Why must the receiver verify the signature over the raw request bytes?
13. When do you choose a digital signature instead of an HMAC?
14. Your KMS key rotates every year. A data key leaks. Does the rotation help? What must you do?
15. How do you rotate a database password without an outage?
16. What does PCI "scope" mean, and how does tokenization shrink it?

<details markdown="1">
<summary><strong>Answers</strong></summary>

**1.** Encoding changes the form of data and protects nothing. A hash is a fingerprint without a key: it detects accidental change. An HMAC is a fingerprint with a shared secret: it proves integrity and origin. Encryption hides content and is reversible with the key. A JWT payload is only encoded (base64url), and the signature protects it against change, not against reading.

**2.** The data is encrypted locally with a data key. The data key is encrypted (wrapped) by a KMS key that never leaves the KMS, and the wrapped key is stored next to the data. Every read must ask the KMS to unwrap. If the KMS key is disabled, no data key can be unwrapped, so all the data is unreadable. Only a process that still holds a plain data key in memory can continue for a while.

**3.** It addresses a stolen disk or a copied snapshot. It does not protect against anyone who reaches the data through the running system: SQL injection, a stolen database password, a compromised application. For these, the storage decrypts transparently.

**4.** AES-CBC hides the content but does not notice changes, and different error answers can turn a server into a padding oracle that reveals the plaintext. AES-GCM adds an authentication tag, so changed data is refused. "Don't roll your own" also covers combining correct primitives yourself, for example encryption plus a hash, a MAC in the wrong order, or your own nonce scheme.

**5.** First, rotate the credential. Then: check the logs for use since the commit; remove it from the code (rewriting history is optional); fix the system with secret scanning, push protection and a secrets manager, or IAM authentication with no password at all. No blame.

**6.** Humans get SSO with MFA, workloads get roles, nobody gets long-lived keys. Roles beat keys because the credentials are short-lived and never stored. Deny by default, and explicit deny beats allow. Cross-account access needs both sides. CloudTrail is the audit log. The pair is the identity policy in the caller's account and the resource policy (or role trust policy) in the other account.

**7.** A security group is attached to a network interface, is stateful, has only allow rules, and all rules are evaluated together. A NACL is attached to a subnet, is stateless (so return traffic needs its own rule), has allow and deny rules, and the first matching number decides.

**8.** AWS: data centres and hardware, the hypervisor, patches of managed services. You: IAM, data and its encryption settings, configuration, your code and dependencies. Breaches mostly happen on the customer's side: public buckets, over-broad roles, leaked keys.

**9.** Non-root user, small base image, multi-stage build, image pinned by digest and scanned, read-only file system with capabilities dropped. The trap: a secret that is copied in one layer and deleted in the next is still in the image, and build arguments are visible in the history.

**10.** It holds the right to change production and to publish artifacts, so controlling it means controlling production. Four moves: OIDC instead of stored cloud keys, minimal token permissions per job, actions pinned to commit hashes, protected branches with required review. Also: scanning as a gate and signed artifacts.

**11.** By replaying a captured request: the signature stays valid. Three additions: a timestamp inside the signed text, a maximum age, and storage of already seen event ids for at least that window.

**12.** The MAC is computed over bytes. Parsing JSON and writing it again changes spaces, key order or number format, so the bytes and the MAC differ. Verifying first also means that you never parse input from an unknown sender.

**13.** When the verifiers should not be able to create messages, when there are many of them, or when a third party must be convinced. Examples: JWTs verified by many services, software releases. An HMAC is enough between two parties that share a secret.

**14.** No. Rotation creates new key material for *wrapping* and does not re-encrypt data, and the leaked data key opens its data without the KMS. Encrypt the affected data again with new data keys, and treat the old copies, including backups, as exposed.

**15.** Use two database users with the same rights. While the application uses A, change the password of B, test it, and publish B in the secrets manager. Clients move as their cache expires, and A keeps working in the meantime. Next time, change A. Clients should also reload the secret and retry once after an authentication error.

**16.** Scope is every system that stores, processes or transmits card data, plus the systems connected to them that could affect their security. With tokenization the card number goes directly to the provider, and your systems store only a token that is useless elsewhere. Most services then leave the scope or have far fewer requirements.

</details>

**Q: "How do you approach security on AWS?"**
→ "Identity first, because IAM is the real perimeter: SSO with MFA for humans, roles with least-privilege policies for every workload, no long-lived keys anywhere, and CI assumes a deploy role via OIDC. Then defaults: encryption at rest with KMS on every store, TLS in transit, private subnets with security groups as tight allowlists, VPC endpoints for AWS traffic. Then evidence: CloudTrail everywhere, Config rules catching drift like a bucket going public. And the piece people skip — the pipeline itself is production: protected branches, scanned dependencies, scoped deploy roles. In payments, where I work now, three more things matter: tokenize at the edge so card data stays out of scope, sign every webhook and verify it in constant time, and scrub logs, because compliance is mostly deciding where sensitive data is *allowed to exist*. In my own part of the system I worked on ____ *(what you really did)*."
