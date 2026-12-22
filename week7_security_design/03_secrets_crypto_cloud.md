# Day 45 — Applied Crypto, Secrets Management & Cloud Security Hardening

> **You don't need to know how AES works. You need to know what to use, what never to build yourself, and where the keys live.** This day also completes the AWS-security story the interviewer graded 1/4 — IAM done properly is most of cloud security.

---

## 1. The crypto mental model — four primitives, four jobs

| Primitive | Job | Use | Never |
|---|---|---|---|
| **Hash** (SHA-256) | fingerprint; integrity | checksums, dedup, commit IDs | passwords (too fast — Day 44) |
| **HMAC** | hash + shared secret → authenticity | webhook signatures, signed URLs | comparing with `==` (timing) |
| **Symmetric encryption** (AES-GCM) | confidentiality, shared key | data at rest, tokens | inventing your own mode; reusing nonces |
| **Asymmetric** (RSA/ECDSA/Ed25519) | confidentiality/signatures without shared secret | TLS, JWT RS256, SSH, code signing | encrypting bulk data (slow — hybrid instead) |

**Sentences that carry interviews:**

- "Hashing is one-way; encryption is reversible; *encoding* (base64) is neither secret nor safe — JWT payloads are encoded, not encrypted."
- "TLS is hybrid crypto: asymmetric to establish trust and exchange keys, symmetric (AES-GCM) for the bulk data — you get authenticity *and* speed." (Deep dive lives in `tooling/03`.)
- "AEAD (the GCM in AES-GCM) means encryption + integrity in one — tampered ciphertext fails to decrypt rather than decrypting to garbage."
- **The golden rule: don't roll your own crypto — at any layer**: not your own cipher, but also not your own composition of correct primitives (that's where padding-oracle and nonce-reuse bugs live). Python: `cryptography` library, `Fernet` for "just encrypt this" (AES-CBC+HMAC, versioned, batteries included), `secrets` for randomness, `hashlib`/`hmac` for the basics.

### HMAC in practice — signing webhooks so they can't be forged *or replayed*

A merchant receiving your webhook must know two things: it came from you, and it isn't an old message being sent again. A signature over the body proves the first; it doesn't prove the second — anyone who captured one valid request can resend it forever. So sign a **timestamp together with the body**, and reject old or already-seen messages:

```python
import hashlib, hmac, json, secrets, time

def sign(secret: bytes, body: bytes, ts: int | None = None) -> dict[str, str]:
    ts = ts or int(time.time())
    mac = hmac.new(secret, f"{ts}.".encode() + body, hashlib.sha256).hexdigest()
    return {"X-Timestamp": str(ts), "X-Signature": f"v1={mac}"}

def verify(secret: bytes, body: bytes, headers: dict[str, str], seen_ids: set[str],
           tolerance_s: int = 300) -> bool:
    ts = int(headers["X-Timestamp"])
    if abs(time.time() - ts) > tolerance_s:                 # too old (or from the future): replay or clock problem
        return False
    expected = "v1=" + hmac.new(secret, f"{ts}.".encode() + body, hashlib.sha256).hexdigest()
    if not hmac.compare_digest(expected, headers["X-Signature"]):   # constant-time comparison
        return False
    event_id = json.loads(body)["id"]
    if event_id in seen_ids:                               # replay inside the window → idempotent no-op
        return False
    seen_ids.add(event_id)                                 # in production: a table with a unique key, expiring after the window
    return True
```

Details that show you've built this: sign the **raw bytes** you send (re-serialising JSON on the receiver changes spacing and breaks the MAC); include a version prefix (`v1=`) so you can rotate the algorithm; support **two active secrets** during rotation; and `compare_digest`, because `==` returns early at the first different byte, leaking how much of a guessed signature was right. Drill D7.4 replays a captured request against both versions.

**Encryption at rest, the three levels:** disk/volume (KMS-encrypted EBS/S3-SSE — protects against stolen disks, transparent to the app) → database/field level (protects against DB dump; app manages keys via KMS) → client-side/end-to-end (server never sees plaintext). Say which threat each addresses — that's the difference between listing features and doing security.

---

## 2. Key & secrets management — where security programs actually fail

**The key hierarchy idea (KMS in one breath):** data is encrypted with a **data key**; the data key is encrypted with a **master key that never leaves the KMS/HSM**; you store the encrypted data key next to the data (envelope encryption). Rotation, audit, and access control happen at the KMS, and revoking KMS access revokes *all* the data at once.

**Secrets lifecycle** (extends Day 43 §4): provision from a secrets manager at runtime (not bake into images/env at build), scope by IAM ("this Lambda may read exactly this secret"), rotate automatically (Secrets Manager rotation lambdas), audit every read (CloudTrail). **Config ≠ secrets:** feature flags in config/Parameter Store; credentials in a secrets manager.

**The interview scenario to be ready for — "a developer just committed the DB password to GitHub":** rotate the credential *immediately* (deleting the commit is not remediation — history and forks persist), audit for use (CloudTrail/DB logs), then fix the system: pre-commit + CI secret scanning (gitleaks), move to secrets manager, and ideally remove the human from the loop entirely with IAM auth to the DB. Answering with *rotate first, then process* shows incident maturity.

---

## 3. IAM — the heart of the AWS security answer

The four levers: **identities** (users→SSO, roles for everything else), **policies** (JSON: effect/action/resource/condition), **roles** (assumable, short-lived credentials — *the* mechanism), **resource policies** (S3 bucket policy, SQS policy — attached to the thing itself).

**Least privilege, concretely — the example to give:** "My payment Lambda's execution role allows `dynamodb:GetItem`/`PutItem` on *that one table*, `kms:Decrypt` on *one key*, `secretsmanager:GetSecretValue` on *one secret* — not `dynamodb:*`. Blast radius of a compromise is the role, not the account."

**The five IAM sentences that answer 80% of AWS-security questions:**

1. "Humans get SSO with MFA; workloads get **roles**; nobody gets long-lived access keys."
2. "Roles beat keys because credentials are short-lived, auto-rotated, and never stored — EC2 instance profiles, Lambda execution roles, GitHub Actions OIDC."
3. "Explicit deny > any allow; and everything is deny-by-default until allowed."
4. "Resource policies and identity policies must *both* permit cross-account access."
5. "CloudTrail is the audit log of every API call — security review starts there."

**Network layering (one paragraph, matches your VPC notes in `week3_infra/02`):** public subnets hold only load balancers/NAT; apps and DBs in private subnets; **security groups are stateful instance-level allowlists, NACLs are stateless subnet-level** — the classic comparison question; VPC endpoints keep S3/DynamoDB traffic off the public internet; egress filtering limits SSRF and exfiltration (ties to Day 43 §4 and IMDSv2).

**Shared responsibility (the framing answer):** AWS secures the cloud (hardware, hypervisor, managed-service patching); you secure what's *in* it (IAM, data, config, code). Most cloud breaches are customer misconfiguration — public buckets, over-broad roles, leaked keys — which is why the highest-value security work is boring: IAM hygiene, encryption defaults, CloudTrail on, config scanning (AWS Config/Security Hub).

---

## 4. Hardening checklists — containers and pipelines (closes the loop with Weeks 3 & tooling)

**Docker/containers:** run as non-root `USER`; minimal base (slim/distroless — smaller attack surface *and* smaller image); multi-stage builds keep compilers/secrets out of the final layer; **never `COPY` secrets or pass them as build args** (they persist in layer history); pin base images by digest; scan (`trivy`/ECR scanning); read-only root filesystem and dropped capabilities where possible. In ECS/EKS: task roles per service (IAM again), no privileged containers.

**CI/CD:** the pipeline is a production system with prod credentials — treat it so. OIDC to cloud instead of stored keys; least-privilege deploy roles; pin actions to SHAs; protected branches + required reviews (an attacker who can merge can deploy); secret scanning and dependency audit as gates; artifact signing/provenance for the supply-chain story (Day 43 §4).

---

## 5. Compliance vocabulary — 60 seconds, since you touch payments

**PCI-DSS:** scope minimization is the whole game — tokenize via the processor so raw PANs never enter your systems ("we kept card data out of scope by tokenizing at the edge" is a great Bold sentence). **SOC 2:** auditor-verified controls — access reviews, change management, logging; "SOC 2 readiness" mostly = the hygiene in this file. **GDPR** — and in Switzerland the revised **FADP (nFADP, in force since September 2023)**, which follows the same principles: data minimization, deletion rights → design for deletability (know where PII lives; encrypt per-user where deletion-by-key-destruction helps), and know where data is stored (data residency questions are common at Swiss banks — `domain/02_swiss_payments_and_regulation.md`). One sentence each is the target depth.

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

**Q: "How do you approach security on AWS?"**
→ "Identity first, because IAM is the real perimeter: SSO with MFA for humans, roles with least-privilege policies for every workload, no long-lived keys anywhere — our CI assumed a deploy role via OIDC. Then defaults: encryption at rest with KMS on every store, TLS in transit, private subnets with security groups as tight allowlists, VPC endpoints for AWS traffic. Then evidence: CloudTrail everywhere, Config rules catching drift like a bucket going public. And the piece people skip — the pipeline itself is production: protected branches, scanned dependencies, scoped deploy roles. At Bold this was sharpened by payments: tokenize at the edge so card data stays out of scope, sign and constant-time-verify every webhook, and scrub logs, because compliance is mostly deciding where sensitive data is *allowed to exist*."
