# Day 4 — HTTPS and TLS

> Payments means PCI, which means you will be asked about transport security. This goes past "it's encrypted."

---

## 1. What TLS provides — three things, not one

| Property | Mechanism |
|---|---|
| **Confidentiality** | Symmetric encryption (AES-GCM, ChaCha20-Poly1305) |
| **Integrity** | AEAD — authenticated encryption, so tampering is detected |
| **Authentication** | X.509 certificates chaining to a trusted root |

> 🎯 **"People say TLS encrypts traffic, which undersells it. **Authentication is the part that actually matters most**, because encryption to an attacker is useless — if you can't verify who you're talking to, a man-in-the-middle just terminates your TLS and starts a new session onward. That's exactly what a corporate proxy does legitimately and what an attacker does illegitimately. The certificate chain is what makes the difference."

---

## 2. The handshake

### TLS 1.3 — one round trip

```
Client                                    Server
  │── ClientHello ─────────────────────────▶│  supported ciphers + key share (guessed group)
  │                                          │
  │◀─ ServerHello ──────────────────────────│  chosen cipher + key share
  │◀─ {EncryptedExtensions, Certificate,     │  ← already encrypted
  │    CertificateVerify, Finished} ─────────│
  │                                          │
  │── {Finished} ──────────────────────────▶│
  │══ application data ═══════════════════════│
```

**TLS 1.3's improvements over 1.2 — know these:**

- **1 RTT instead of 2** — the client speculatively sends a key share in the first message.
- **Resumption with session tickets (PSK):** after a full handshake the server hands the client an encrypted *ticket*; on the next connection the client presents it and both sides skip certificate verification and the expensive asymmetric work. With `openssl s_client -sess_out/-sess_in` you can see `Reused` (drill D8.4).
- **0-RTT resumption** — send data immediately on a resumed session. ⚠️ **Replayable, so idempotent requests only.**
- **Forward secrecy is mandatory** — static RSA key exchange was removed entirely.
- **Cipher suites drastically pruned** — no RC4, no 3DES, no CBC modes, no compression (which killed CRIME), no renegotiation.
- **More of the handshake is encrypted** — the certificate is no longer sent in the clear.

### Why asymmetric crypto is only used to establish a key

> "Asymmetric operations are orders of magnitude slower than symmetric ones, so TLS uses public-key crypto only for authentication and key agreement, then switches to a symmetric key — AES-GCM or ChaCha20 — for the actual data. **The handshake is the expensive part; the session is cheap.** That's also why session resumption matters so much: it skips the asymmetric work entirely."

### Forward secrecy — the concept to be precise about

> "With **ephemeral** Diffie-Hellman — ECDHE — each session derives a fresh key that's discarded afterwards, and the server's long-term private key is used only to *sign* the exchange, never to encrypt it. So if an attacker records traffic today and compromises the server's private key in a year, **they still can't decrypt the recorded sessions**, because the keys that protected them never existed on disk.
>
> Under the old static-RSA exchange, the client encrypted the premaster secret to the server's public key — so that one private key decrypted every session, past and future. **TLS 1.3 removed that mode entirely**, which is the single biggest security improvement in the version."

---

## 3. Certificates and PKI

**Chain of trust:** your leaf certificate → one or more intermediate CAs → a root CA in the client's trust store.

**Validation checks, in the order they typically fail:**

1. **Signature chains to a trusted root**
2. **Not expired** (`notBefore` / `notAfter`)
3. **Hostname matches** the SAN (Subject Alternative Name) — ⚠️ **CN is deprecated and ignored by modern clients**
4. **Not revoked** — CRL, OCSP, or **OCSP stapling** (server presents a signed freshness proof, avoiding a client-side round trip to the CA)
5. Key usage / EKU appropriate for server auth

### The three certificate failures you will actually see

> "In production, TLS errors are nearly always one of three things.
>
> **Hostname mismatch** — the cert's SAN doesn't cover the name you connected to. Common with wildcards, because `*.example.com` covers `api.example.com` but **not** `a.b.example.com` — wildcards match one label only.
>
> **Incomplete chain** — the server sends the leaf but not the intermediate. **This is the nastiest one because it's environment-dependent**: browsers often cache intermediates from previous sessions and succeed, while `curl` or a Java client on a fresh host fails. So it looks like 'works on my machine' for a TLS problem. `openssl s_client` shows you the chain the server actually sent.
>
> **Expiry** — mundane and still the cause of major outages. The fix is automation and alerting well before expiry, not a calendar reminder."

**SNI (Server Name Indication)** — the client sends the requested hostname *in the clear* in the ClientHello, so one IP can host many certificates. **The privacy leak is that SNI reveals which site you're visiting even under TLS**; ECH (Encrypted Client Hello) is the fix, still rolling out.

**mTLS (mutual TLS)** — both sides present certificates. **The standard for service-to-service authentication inside a mesh** (Istio, Linkerd), and common in payments and banking integrations. *"It replaces shared secrets with cryptographic identity, and it's what lets a service mesh do zero-trust networking — every call authenticated, no network-location-based trust."*

**Certificate pinning** — hardcode the expected cert or public key. Used in mobile apps against MITM. ⚠️ **Dangerous: pin to a cert you must rotate and you brick your clients.** Pin to the public key or an intermediate, and always ship a backup pin.

---

## 4. Where TLS terminates — an architecture decision

```
Client ──TLS──▶ [ALB / nginx]  ──?──▶  service
                 ↑ termination here
```

| Approach | Trade-off |
|---|---|
| **Terminate at the edge** (ALB/CDN) | Simplest; certs managed in one place; **traffic inside the VPC is plaintext** |
| **Re-encrypt** to the backend | Edge terminates, then opens a new TLS session inward. Defence in depth. |
| **Passthrough (TCP mode)** | The LB never sees plaintext — but then it can't do L7 routing, header inspection, or path-based rules |
| **mTLS everywhere** (mesh) | Strongest; every hop authenticated; operational cost of certificate rotation |

> "For payments I'd re-encrypt rather than terminate-and-forward-plaintext, even inside a VPC. The VPC boundary isn't a trust boundary — it's a network boundary, and PCI scoping generally expects encryption in transit for cardholder data regardless of where the wire runs. The cost is CPU and cert management, which is exactly what a service mesh automates."

---

## 5. Lab

```bash
# 1. Inspect the full chain and the negotiated parameters
openssl s_client -connect example.com:443 -servername example.com </dev/null 2>/dev/null \
  | openssl x509 -noout -text | head -30

# 2. Show the chain the SERVER actually sends (catches the incomplete-chain bug)
openssl s_client -connect example.com:443 -servername example.com -showcerts </dev/null 2>/dev/null \
  | grep -E "^( 0| 1| 2) s:|^( 0| 1| 2) i:"

# 3. Check expiry
echo | openssl s_client -connect example.com:443 -servername example.com 2>/dev/null \
  | openssl x509 -noout -dates

# 4. Negotiated version and cipher
echo | openssl s_client -connect example.com:443 -servername example.com 2>/dev/null \
  | grep -E "Protocol|Cipher"

# 5. Force a version to see the difference
openssl s_client -connect example.com:443 -tls1_2 </dev/null 2>/dev/null | grep Protocol
openssl s_client -connect example.com:443 -tls1_3 </dev/null 2>/dev/null | grep Protocol

# 6. Prove hostname validation works: connect with the wrong SNI
openssl s_client -connect example.com:443 -servername wrong.example.com </dev/null 2>&1 | grep -i verify

# 7. Measure the handshake cost
curl -w 'connect:%{time_connect} tls:%{time_appconnect} delta:%{time_appconnect}\n' \
     -o /dev/null -s https://example.com
```

**Also do:** generate a local CA and a leaf cert with `openssl`, run a Python TLS server with it, and connect — first failing verification, then passing with the CA trusted. **Doing that once removes all mystery from PKI.**

---

## 6. 🎯 Interview answers

**Q: "Walk me through the TLS handshake."** → §2. Emphasise: 1.3 is one RTT, forward secrecy is mandatory, asymmetric only establishes a symmetric key.

**Q: "What is forward secrecy and why does it matter?"** → §2. The "record now, decrypt later" attack is the concrete framing.

**Q: "How does certificate validation work?"** → §3, the five checks, then the three real-world failures.

**Q: "You're getting a TLS error in production but it works locally. Debug it."**
> "Almost certainly an incomplete chain. The server is sending the leaf without the intermediate, and my browser has the intermediate cached from a previous session while the production client doesn't. `openssl s_client -showcerts` shows exactly what the server sends. Second guess is a hostname/SAN mismatch — especially with wildcards, since `*.example.com` doesn't cover a two-level subdomain. Third is expiry, or a clock skew making a valid cert look expired."

**Q: "What's mTLS and when would you use it?"** → §3. Service-to-service identity; the mesh answer.

---

## 7. Self-check

1. Three properties TLS provides. Which is most important and why?
2. How many round trips is a TLS 1.3 handshake? What about 0-RTT, and its caveat?
3. Why is asymmetric crypto only used for the handshake?
4. Explain forward secrecy and the attack it prevents.
5. What did TLS 1.3 remove, and why?
6. Name the certificate validation checks in order.
7. Why is CN deprecated in favour of SAN?
8. Does `*.example.com` cover `a.b.example.com`?
9. What is an incomplete chain and why is it environment-dependent?
10. What is OCSP stapling and what problem does it solve?
11. What does SNI leak, and what's the fix?
12. Termination vs re-encryption vs passthrough — trade-offs.
13. What's the risk of certificate pinning?

**Tomorrow: WebSockets.**
