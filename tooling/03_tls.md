# Day 4 — HTTPS and TLS

> Payments means PCI, which means you will be asked about transport security. This goes past "it's encrypted."

**What you need first:** the TCP handshake and the meaning of RTT, one round trip on the network (`tooling/01_tcp_udp_quic.md` §2). The short introduction to TLS is in `foundations/03_networks_from_scratch.md` §6; this chapter goes message by message.

**Names.** TLS (Transport Layer Security) is a protocol between TCP and HTTP. HTTPS is HTTP inside TLS. SSL is the old, broken predecessor; people still say "SSL certificate" and mean TLS. Today you use **TLS 1.3** (RFC 9846, which replaced RFC 8446) and, for older clients, TLS 1.2. Versions 1.0 and 1.1 are deprecated. **PCI DSS** is the security standard of the card industry; companies that handle card data must follow it.

---

## 1. What TLS provides — three things, not one

### 1.1 The problem

Your service sends a card number to a payment provider. The bytes pass through a WiFi access point, several routers and perhaps a company proxy. Without protection, anyone on this path can do three different things:

1. **Read** the card number.
2. **Change** the bytes, for example the target account.
3. **Pretend to be** the payment provider and answer in its place.

TLS has one property against each:

| Property | Against | Mechanism |
|---|---|---|
| **Confidentiality** | Reading | Symmetric encryption (AES-GCM, ChaCha20-Poly1305) |
| **Integrity** | Changing | AEAD — authenticated encryption, so tampering is detected |
| **Authentication** | Pretending | X.509 certificates chaining to a trusted root |

### 1.2 The tools, one sentence each

- **Symmetric encryption:** both sides use the same secret key. It is very fast. The problem is how two strangers get the same key over a public network.
- **AEAD** (authenticated encryption with associated data): encryption that also adds a *tag* to each block of data. The tag depends on the key and on every bit of the data. If one bit changes on the way, the check fails and the connection is closed.
- **Asymmetric (public-key) cryptography:** a pair of keys that belong together. The **private key** stays secret; the **public key** can be given to everyone.
- **Digital signature:** a value calculated with the private key over some data. Everyone with the public key can check it. It proves "the owner of the private key signed exactly this data".
- **Certificate:** a document that says "this public key belongs to this host name", signed by an organisation that your computer trusts. X.509 is its format.

> 🎯 "People say TLS encrypts traffic, which undersells it. **Authentication is the part that matters most**, because encryption to an attacker is useless — if you can't verify who you're talking to, a man-in-the-middle just terminates your TLS and starts a new session onward. That's exactly what a corporate proxy does legitimately and what an attacker does illegitimately. The certificate chain is what makes the difference."

A **man-in-the-middle** sits between both sides and speaks TLS with each of them:

```text
your service ══ TLS session 1 ══ attacker ══ TLS session 2 ══ payment provider
                                 reads everything
```

Both sessions are perfectly encrypted. Only the certificate check in session 1 can show that you are talking to the wrong party. So `requests.get(url, verify=False)` does not make TLS "a bit weaker". It switches off the property on which the other two depend. (A company proxy works because the company installs its own authority on its computers.)

What TLS does **not** do: it does not hide the IP addresses or the amount of traffic. It does not protect data after it arrives, and it does not check what a user may do. It is protection *in transit*.

---

## 2. The handshake

The handshake must solve two problems before the first byte of HTTP: agree on a secret key that nobody else knows, and prove the identity of the server.

### 2.1 Agreeing on a secret in public: Diffie–Hellman

It sounds impossible: two parties send each other messages that everyone can read, and in the end they share a secret. The idea uses a calculation that is easy in one direction and practically impossible to reverse. With numbers, it is `G^a mod P`: easy to calculate from `a`, but for large numbers nobody knows a practical way to find `a` from the result.

```python
import secrets

P = 2**127 - 1                              # a prime; real groups are much larger or use curves
G = 3

a = secrets.randbelow(P)                    # client's secret, thrown away after the handshake
b = secrets.randbelow(P)                    # server's secret, thrown away after the handshake
A = pow(G, a, P)                            # sent in ClientHello
B = pow(G, b, P)                            # sent in ServerHello
print(pow(B, a, P) == pow(A, b, P))
```

It prints `True`. The client calculates `(G^b)^a`, and the server calculates `(G^a)^b`. Both are `G^(a·b)`. An observer has seen only `A` and `B` and cannot calculate this value.

TLS uses the same idea on elliptic curves, which need shorter numbers. The name is **ECDHE**: elliptic-curve Diffie–Hellman, *ephemeral*. Ephemeral means that `a` and `b` are new for every connection and deleted afterwards. `A` and `B` are called **key shares**, and the most common curve is **X25519**.

One gap remains. The client has a shared secret with *someone*. Diffie–Hellman does not say with whom. That is the job of the certificate and a signature.

### TLS 1.3 — one round trip

```text
Client                                    Server
  │── ClientHello ─────────────────────────▶│  supported ciphers + key share (guessed group)
  │                                          │
  │◀─ ServerHello ──────────────────────────│  chosen cipher + key share
  │◀─ {EncryptedExtensions, Certificate,     │  ← already encrypted
  │    CertificateVerify, Finished} ─────────│
  │                                          │
  │── {Finished} ──────────────────────────▶│
  │══ application data ══════════════════════│
```

Curly brackets mean "encrypted". Message by message, with the sizes from a real local connection:

| # | Message | Size | What it says |
|---|---|---|---|
| 1 | **ClientHello** | 309 B | "I speak TLS 1.3 and 1.2. I support these cipher suites. Here is my key share for X25519. I want the host `api.lab.test`" (this is SNI, §3.4) "and I speak h2 and http/1.1" (ALPN, `tooling/02_http.md` §4) |
| 2 | **ServerHello** | 122 B | "We use TLS 1.3 and AES-256-GCM. Here is my key share." Now both sides can calculate the secret, and everything after this is encrypted |
| 3 | **EncryptedExtensions** | 6 B | Further choices, such as the ALPN protocol |
| 4 | **Certificate** | 871 B | The server's certificate and the intermediate one (§3) |
| 5 | **CertificateVerify** | 80 B | **A signature over all messages so far**, made with the private key that belongs to the certificate |
| 6 | **Finished** (server) | 52 B | A checksum over the whole handshake, made with the new keys |
| 7 | **Finished** (client) | 52 B | The same from the client. The HTTP request can follow in the same packet |

Two questions a careful reader asks:

**Why is message 5 needed if the certificate was sent in message 4?** A certificate is public. Anyone can download the real certificate of a bank and send it. Only the bank can produce the signature, because it needs the private key. And the signature covers *this* handshake with *these* key shares, so an attacker cannot reuse one from another connection.

**What do the Finished messages protect?** Messages 1 and 2 were not encrypted, so an attacker could have changed them, for example to remove the strong ciphers from the list. Both sides include everything they saw in the checksum. If anything was changed, the values differ and the connection stops. This prevents **downgrade attacks**.

Why "guessed group"? The client sends its key share before it knows which curve the server accepts. If the guess is wrong, the server answers with *HelloRetryRequest*, and the handshake needs one more round trip. This is rare.

### 2.2 TLS 1.2 against 1.3

In TLS 1.2 the client first asks which algorithms the server wants, and only then sends its key share. That costs a second round trip:

```text
TLS 1.2                                           TLS 1.3
  ClientHello ───────────▶                          ClientHello + key share ──▶
  ◀── ServerHello, Certificate, key share           ◀── ServerHello + key share, {Certificate, ..., Finished}
  key share, Finished ───▶                          {Finished}, HTTP request ─▶
  ◀── Finished                                      ◀── HTTP response
  HTTP request ──────────▶
  ◀── HTTP response
```

Measured with `curl` on a link with an RTT of a little over 80 ms (the median of three):

| | TCP connected | TLS ready | First byte of the response |
|---|---|---|---|
| TLS 1.2 | 81 ms | 258 ms | 344 ms |
| TLS 1.3 | 82 ms | 173 ms | 256 ms |

TLS 1.2 needed about 177 ms for its handshake, two round trips. TLS 1.3 needed about 91 ms, one round trip.

**TLS 1.3's improvements over 1.2 — know these:**

- **1 RTT instead of 2** — the client speculatively sends a key share in the first message.
- **Forward secrecy in every full handshake** — static RSA key exchange was removed entirely (explained below).
- **Cipher suites drastically pruned** — no RC4, no 3DES, no CBC modes, no compression (which made the CRIME attack possible), no renegotiation. Only AEAD ciphers are left. RC4 and 3DES are old, weak ciphers. CBC is an older way of using a cipher that led to several attacks. *Renegotiation* changed the keys in the middle of a connection and also caused attacks.
- **More of the handshake is encrypted** — the certificate is no longer sent in the clear.
- **Simpler resumption**, with optional 0-RTT (§2.3).

A **cipher suite** in 1.3 is a short name such as `TLS_AES_256_GCM_SHA384`: the AEAD cipher and the hash function. In 1.2 the name also contains the key exchange and the signature: `ECDHE-ECDSA-AES256-GCM-SHA384`.

### Why asymmetric crypto is only used to establish a key

> "Asymmetric operations are orders of magnitude slower than symmetric ones, so TLS uses public-key crypto only for authentication and key agreement, then switches to a symmetric key — AES-GCM or ChaCha20 — for the actual data. **The handshake is the expensive part; the session is cheap.** That's also why session resumption matters: it skips the certificate and signature work."

Example numbers for one CPU core, from `openssl speed`:

| Operation | Speed |
|---|---|
| AES-256-GCM, bulk data | about 6.5 GB per second |
| RSA-2048 signature (server, once per handshake) | about 1,900 per second |
| ECDSA P-256 signature (same purpose, newer) | about 63,000 per second |

So encrypting a 10 kB response takes under 2 µs, and one RSA signature takes about 530 µs. A server that accepts thousands of *new* connections per second notices the handshakes, not the encryption. This is one more reason for keep-alive, and for ECDSA certificates. Your numbers will differ, but the relation stays.

### Forward secrecy — the concept to be precise about

An attacker can record encrypted traffic today and store it. Next year they steal the server's private key, from a backup for example. Can they read the recordings?

> "With **ephemeral** Diffie-Hellman — ECDHE — each session derives a fresh key that's discarded afterwards, and the server's long-term private key is used only to *sign* the exchange, never to encrypt it. So if an attacker records traffic today and compromises the server's private key in a year, **they still can't decrypt the recorded sessions**, because the keys that protected them were never stored.
>
> Under the old static-RSA exchange, the client encrypted the premaster secret to the server's public key — so that one private key decrypted every recorded session. **TLS 1.3 removed that mode entirely**, which is one of its most important security improvements."

(The *premaster secret* was the random value from which TLS 1.2 calculated the session keys.)

Be precise about the limits. The stolen private key still lets the attacker *pretend to be* the server in new connections until the certificate is replaced. And forward secrecy does not help if the session keys themselves leak while they are in use.

**Quantum computers** change one part of this. A large enough one could reverse the elliptic-curve calculation from the recorded key shares, so "record now, decrypt later" becomes possible again. The answer is a **hybrid key exchange**: X25519 plus **ML-KEM**, a method that is believed to resist quantum computers. The secret is safe as long as one of the two holds. The combination is called `X25519MLKEM768`. Current browsers and OpenSSL 3.5 and later use it by default, and it is standardised in RFC 10024 (2026). You may see this name in `openssl` output.

### 2.3 Resumption and 0-RTT

- **Resumption with session tickets (PSK):** after a full handshake the server hands the client an encrypted *ticket*. On the next connection the client presents it, and both sides skip the certificate and its signature. PSK means *pre-shared key*: the ticket stands for a secret both know from last time. Normally both sides still do a fresh Diffie–Hellman exchange, so forward secrecy is kept. Resumption saves CPU and bytes, but it still takes 1 RTT.
- **0-RTT resumption** — the client also sends *data* in its first packet, encrypted with a key from the ticket. ⚠️ **Replayable, so only for requests that are safe to repeat.** An attacker can record the packet and send it again; the server cannot tell the difference, because it has not yet contributed anything fresh. This early data also has no forward secrecy. So a `GET` for a public page is fine; `POST /payments` is not. A server can answer `425 Too Early` to make the client repeat a request after the handshake.

With `openssl s_client -sess_out` and `-sess_in` you can see `Reused` (lab exercise 4, and drill D8.4 in `practice/U08_protocols.md`). In a local test, the full handshake read 1,225 bytes from the server and the resumed one 241.

### 2.4 The section in one minute

ClientHello carries the ciphers and a key share. ServerHello answers with the server's share, and from there everything is encrypted. The certificate names the server, CertificateVerify proves that it owns the private key, and Finished proves that nobody changed the messages. TLS 1.3 needs one RTT, TLS 1.2 needs two. Ephemeral keys give forward secrecy. After the handshake, only fast symmetric encryption is used. 0-RTT data can be replayed.

---

## 3. Certificates and PKI

### 3.1 The problem: whose public key is this?

The server sends a public key and a signature that matches it. An attacker can do the same with their own key pair. You need someone you already trust to confirm "this key belongs to `api.example.com`". This is a **CA** (certificate authority). The whole system of CAs, certificates and rules is called **PKI**, public key infrastructure.

Your computer comes with a list of around 150 trusted CA certificates, the **trust store**. It belongs to the operating system or the browser; in Python, `requests` brings its own list in the package `certifi`.

### 3.2 The chain of trust

**Chain of trust:** your leaf certificate → one or more intermediate CAs → a root CA in the client's trust store.

```text
Root CA            in the client's trust store; signs itself; its key is kept offline
   │ signs
Intermediate CA    sent by the server
   │ signs
Leaf               sent by the server: "api.example.com has this public key"
```

Why the middle step? The root key is extremely valuable: replacing a root means updating every device. So it is kept offline and signs only a few intermediates, which do the daily work. If an intermediate is compromised, only that one is replaced.

The client gets the leaf and the intermediate from the server, and looks for the root in its own store. It checks each signature with the public key of the certificate above.

How does a CA know that you own the name? Mostly by **domain validation**: it asks you to publish a random value at a certain URL or in DNS. The protocol for doing this automatically is **ACME**. Let's Encrypt, `certbot` and `cert-manager` in Kubernetes use it.

### 3.3 The checks

**Validation checks** (the order differs between libraries; think of it as a checklist):

1. **Signature chains to a trusted root**
2. **Not expired** (`notBefore` / `notAfter`)
3. **Hostname matches** the SAN (Subject Alternative Name) — ⚠️ **CN is deprecated and ignored by modern clients**
4. **Not revoked** (§3.5)
5. Key usage / EKU appropriate for server auth

About number 3: the old field **CN** (Common Name) held one free-text name, sometimes a host, sometimes a company. The **SAN** is a list with types, such as `DNS:api.example.com`, so it is clear and can hold several names. About number 5: **EKU** (Extended Key Usage) says what the certificate may be used for, for example `serverAuth` or `clientAuth`.

Read a certificate with `openssl`:

```bash
openssl x509 -in server.crt -noout -subject -issuer -dates -ext subjectAltName,extendedKeyUsage
```

```text
subject=CN = server
issuer=CN = Lab Intermediate CA
notBefore=Dec 22 20:15:57 2026 GMT
notAfter=Mar 22 20:15:57 2027 GMT
X509v3 Subject Alternative Name:
    DNS:api.lab.test, DNS:*.lab.test
X509v3 Extended Key Usage:
    TLS Web Server Authentication
```

`-noout` suppresses the encoded certificate, and `-ext` selects extensions. This certificate is valid for `api.lab.test`. Its CN is the meaningless word `server`, and that does not matter.

### The three certificate failures you will actually see

> "In production, TLS errors are nearly always one of three things.
>
> **Hostname mismatch** — the cert's SAN doesn't cover the name you connected to. Common with wildcards, because `*.example.com` covers `api.example.com` but **not** `a.b.example.com` — wildcards match one label only.
>
> **Incomplete chain** — the server sends the leaf but not the intermediate. **This is the nastiest one because it's environment-dependent**: browsers often have the intermediate from an earlier visit, or download it, and succeed, while `curl` or a Python client on a fresh host fails. So it looks like 'works on my machine' for a TLS problem. `openssl s_client` shows you the chain the server actually sent.
>
> **Expiry** — mundane and still the cause of major outages. The fix is automation and alerting well before expiry, not a calendar reminder."

The messages in Python, and what to do:

| Message | Cause | Fix |
|---|---|---|
| `unable to get local issuer certificate` | The chain has a gap: intermediate missing, or the CA is not in the client's trust store (private CA, company proxy) | Configure the full chain on the server, or add the CA to the client |
| `self-signed certificate` | The certificate signed itself | Use a CA; in tests, trust it explicitly |
| `Hostname mismatch, certificate is not valid for '...'` | The name is not in the SAN | Connect with the right name, or issue a new certificate |
| `certificate has expired` | `notAfter` has passed | Renew **and reload the server**. Also check the client's clock |

⚠️ `verify=False` makes all four messages disappear, together with the authentication. For a private CA use `requests.get(url, verify="company-ca.pem")` or `ssl.create_default_context(cafile="company-ca.pem")`.

"Renew and reload" deserves attention. Often the new file is on the disk, but nginx still uses the old one, which it read at its start. So monitor the certificate that is **served on the port**, not the file.

**Lifetimes are becoming short.** Certificates from public CAs may be valid for at most 200 days since March 2026. The limit falls to 100 days in March 2027 and to 47 days in March 2029. Renewal by hand is no longer realistic.

### 3.4 SNI: one address, many certificates

One IP address often serves hundreds of host names. The server must choose a certificate *before* it sees the HTTP `Host` header, because that header is already encrypted. **SNI (Server Name Indication)** solves this: the client sends the requested hostname *in the clear* in the ClientHello.

The privacy leak is that **SNI reveals which site you're visiting even under TLS**. The fix is **ECH** (Encrypted Client Hello, RFC 9849, 2026): the client encrypts the real name with a public key that the site publishes in DNS. It is still rolling out.

In practice: if you connect to an IP address or forget SNI, you may get a *default* certificate and a hostname error. That is why the `openssl` commands below use `-servername`.

### 3.5 Revocation

If a private key is stolen, the certificate must become invalid before it expires. There are three ways to tell the clients:

- **CRL** (certificate revocation list): the CA publishes a signed list of revoked certificates. The lists can be large, so browser vendors distribute compact versions.
- **OCSP** (Online Certificate Status Protocol): the client asks the CA about one certificate. This costs a round trip to a third party, tells the CA which site you visit, and most clients continue if the CA does not answer.
- **OCSP stapling**: the *server* fetches a signed, recent "still valid" answer from the CA and attaches it to the handshake. This saves the client the round trip and protects its privacy.

OCSP is on its way out. Let's Encrypt switched its service off in August 2025 and uses only CRLs. Many non-browser clients, including Python's `ssl` module by default, check no revocation at all. So the reliable protection is a short lifetime.

### 3.6 mTLS: both sides show a certificate

Normally only the server proves its identity; the client logs in later with a password or token. In **mTLS (mutual TLS)** the server also sends a `CertificateRequest`. The client answers with its own certificate and a signature. The server checks them against the CA that it trusts for clients.

**It is a standard way to authenticate service to service inside a mesh** (Istio, Linkerd), and common in payments and banking integrations. A **service mesh** puts a small proxy next to each service; the proxies do mTLS and renew the certificates automatically. *"It replaces shared secrets with cryptographic identity, and it's what lets a service mesh do zero-trust networking — every call authenticated, no network-location-based trust."*

Why is it better than an API key? The private key is never sent, so it cannot leak through a log or a proxy. What it does not do is **authorisation**. The certificate says "I am the orders service". Whether orders may call `/refunds` is still your decision.

⚠️ Use a **private CA** for client certificates. Public CAs are removing `clientAuth` from their certificates, because Chrome's rules require server-only certificates for everything issued from 15 March 2027. Several CAs stop earlier. An integration that uses public certificates for mTLS must be changed.

### 3.7 Certificate pinning

**Certificate pinning** means that the client accepts only one hard-coded certificate or public key, even if another one has a valid chain. Mobile apps use it against a man-in-the-middle with a fraudulent or locally installed CA.

⚠️ **Dangerous: pin to a cert you must rotate and you brick your clients.** The server gets a new certificate, all installed apps refuse it, and you cannot fix them without an app update. Pin to the public key or an intermediate, and always ship a backup pin whose key already exists. For most APIs, normal validation is the better choice.

### 3.8 The section in one minute

A certificate binds a host name to a public key, and a CA signs it. The client follows the signatures from the leaf through the intermediate to a root that it already trusts, then checks dates, SAN, usage and perhaps revocation. Failures are nearly always a wrong name, a missing intermediate, or expiry. mTLS adds a certificate for the client. SNI sends the host name in clear text so that the server can choose the certificate.

---

## 4. Where TLS terminates — an architecture decision

### 4.1 The options

To **terminate** TLS means to be the end point that decrypts. This is often not your service but a load balancer in front of it. AWS calls its HTTP load balancer ALB (Application Load Balancer).

```text
Client ──TLS──▶ [ALB / nginx]  ──?──▶  service
                 ↑ termination here
```

| Approach | Trade-off |
|---|---|
| **Terminate at the edge** (ALB/CDN) | Simplest; certs managed in one place; **traffic inside the VPC is plaintext** |
| **Re-encrypt** to the backend | Edge terminates, then opens a new TLS session inward. Defence in depth. |
| **Passthrough (TCP mode)** | The LB never sees plaintext — but then it can't do L7 routing, header inspection, or path-based rules |
| **mTLS everywhere** (mesh) | Strongest; every hop authenticated; operational cost of certificate rotation |

(*VPC*: your private network at the cloud provider. *L7 routing*: decisions based on the HTTP content, such as the path. *Defence in depth*: a second protection if the first one fails.)

### 4.2 What each choice changes for your service

- **After termination, your application sees plain HTTP.** The proxy adds `X-Forwarded-Proto: https`. If your framework ignores it, it builds `http://` links or redirects to HTTPS for ever. Configure the trusted proxy (`tooling/02_http.md` §5).
- **Re-encryption is only as good as its check.** Encryption without checking the backend's certificate protects against listening, but not against a false backend. An ALB, for example, encrypts to the targets but does not validate their certificates; AWS argues that its network already prevents false senders inside a VPC. nginx checks only with `proxy_ssl_verify on`.
- **The private key lives where TLS ends.** Fewer places with the key means less risk.
- **Passthrough** moves certificates, HTTP/2 and handshake costs to your service.

### 4.3 The payments answer

> "For payments I'd re-encrypt rather than terminate-and-forward-plaintext, even inside a VPC. The VPC boundary isn't a trust boundary — it's a network boundary: one compromised machine inside could read card data. PCI DSS explicitly requires strong encryption for card data over open, public networks. For internal traffic the requirement is less direct, but unencrypted card data puts more systems into the audit's scope, and I'd discuss that with the assessor. The cost is CPU and cert management, which is exactly what a service mesh automates."

The **scope** is the set of systems that the PCI audit covers. Making it small is a main goal of payment architecture (`domain/01_card_payments.md`).

---

## 5. Lab

**Time:** about 90 minutes. **Setup:** Python 3.12 or later and OpenSSL 3. macOS ships LibreSSL under the name `openssl`, with slightly different output. A container avoids the differences:

```bash
docker run -it --rm --name tls -v "$PWD":/lab -w /lab python:3.14 bash
```

`-v "$PWD":/lab` makes your current folder visible inside the container, so start it in a new, empty folder and write the files there with your normal editor. Exercises 1 to 4 run locally. Exercise 5 needs internet access. The keys are for this lab only; never commit private keys to a repository. (If you work in zsh on macOS instead of the container, run `setopt interactivecomments` first, so that zsh accepts the `#` comments.)

### Exercise 1 — build your own PKI

**Doing that once removes all mystery from PKI.** The script creates a root CA, an intermediate CA and three leaf certificates. Save it as `make_pki.sh`:

```bash
set -e
KEY="-newkey ec -pkeyopt ec_paramgen_curve:P-256 -nodes"      # new elliptic-curve key, no password
IDS='subjectKeyIdentifier=hash\nauthorityKeyIdentifier=keyid\n'

# 1. root CA: signs itself
openssl req -x509 $KEY -days 3650 -keyout root.key -out root.crt -subj "/CN=Lab Root CA" \
  -addext "keyUsage=critical,keyCertSign,cRLSign"

# 2. intermediate CA: signed by the root
openssl req $KEY -keyout inter.key -out inter.csr -subj "/CN=Lab Intermediate CA"
printf "basicConstraints=critical,CA:TRUE,pathlen:0\nkeyUsage=critical,keyCertSign,cRLSign\n$IDS" > inter.ext
openssl x509 -req -in inter.csr -CA root.crt -CAkey root.key -CAcreateserial -days 1825 \
  -extfile inter.ext -out inter.crt

# 3. leaf certificates: signed by the intermediate.  $1 = file name, $2 = SAN, $3 = usage, $4 = days
leaf() {
  openssl req $KEY -keyout "$1.key" -out "$1.csr" -subj "/CN=$1"
  printf "subjectAltName=$2\nextendedKeyUsage=$3\n$IDS" > "$1.ext"
  openssl x509 -req -in "$1.csr" -CA inter.crt -CAkey inter.key -CAcreateserial -days "$4" \
    -extfile "$1.ext" -out "$1.crt"
  cat "$1.crt" inter.crt > "$1.chain.crt"                      # leaf first, then the intermediate
}
leaf server  "DNS:api.lab.test,DNS:*.lab.test" serverAuth 90
leaf expired "DNS:api.lab.test" serverAuth 0
leaf client  "DNS:orders.lab.test" clientAuth 90
echo "done"
```

Run `bash make_pki.sh`. What the commands do:

- `openssl req -newkey` creates a key pair and a **CSR** (certificate signing request): the public key plus the wanted name, signed with the new private key. This is what you send to a real CA. With `-x509` it creates a self-signed certificate instead.
- `openssl x509 -req ... -CA ... -CAkey ...` is the CA's step: it signs the CSR and writes the certificate. The `.ext` file lists what the CA permits. `-CAcreateserial` creates a file with the next serial number, because each certificate of a CA needs its own.
- `CA:TRUE` allows a certificate to sign others, and `pathlen:0` means "only leaves, no further CAs". A leaf has no such permission. Otherwise every website owner could issue certificates for your bank.
- The two key identifiers help clients to find the right issuer; Python 3.13 and later insist on such details.

Now check the chain, with and without the intermediate:

```bash
openssl verify -CAfile root.crt -untrusted inter.crt server.crt
openssl verify -CAfile root.crt server.crt
```

<details markdown="1">
<summary><strong>Expected result</strong></summary>

The first command prints `server.crt: OK`. The second prints an error with `unable to get local issuer certificate`: the leaf names an issuer that nobody provided. `-untrusted` means "use this to build the chain, but do not trust it by itself", which is exactly the role of an intermediate sent by a server.

</details>

### Exercise 2 — produce every failure on purpose

Save as `tls_lab.py` in the same folder. It starts four TLS servers and calls them in nine ways. Before you run it, write down for each `call` line whether it works.

```python
import socket
import ssl
import threading

def start_server(cert: str, key: str, client_ca: str | None = None) -> int:
    """Serve TLS on a free port and return the port."""
    context = ssl.create_default_context(ssl.Purpose.CLIENT_AUTH)
    context.load_cert_chain(cert, key)
    if client_ca:                                        # mutual TLS: demand a client certificate
        context.load_verify_locations(client_ca)
        context.verify_mode = ssl.CERT_REQUIRED
    listener = socket.create_server(("127.0.0.1", 0))

    def handle(raw: socket.socket) -> None:
        try:
            with context.wrap_socket(raw, server_side=True) as conn:
                peer = conn.getpeercert() or {}
                names = [value for _, value in peer.get("subjectAltName", ())]
                conn.recv(100)
                conn.sendall(f"hello {names[0] if names else 'anonymous'}".encode())
        except OSError:
            pass                                         # the client shows the error

    def accept() -> None:
        while True:
            threading.Thread(target=handle, args=(listener.accept()[0],), daemon=True).start()

    threading.Thread(target=accept, daemon=True).start()
    return listener.getsockname()[1]

def call(label: str, port: int, host: str, ca: str | None = "root.crt",
         client_cert: tuple[str, str] | None = None) -> None:
    context = ssl.create_default_context(cafile=ca)      # ca=None: only the system's CAs
    if client_cert:
        context.load_cert_chain(*client_cert)
    try:
        with socket.create_connection(("127.0.0.1", port), timeout=5) as raw:
            with context.wrap_socket(raw, server_hostname=host) as conn:
                conn.sendall(b"hi")
                print(f"{label:22} OK    {conn.version()}  {conn.recv(100).decode()}")
    except ssl.SSLCertVerificationError as e:
        print(f"{label:22} FAIL  {e.verify_message}")
    except OSError as e:
        print(f"{label:22} FAIL  {e}")

good = start_server("server.chain.crt", "server.key")
no_chain = start_server("server.crt", "server.key")
expired = start_server("expired.chain.crt", "expired.key")
mutual = start_server("server.chain.crt", "server.key", client_ca="root.crt")

call("correct", good, "api.lab.test")
call("CA not trusted", good, "api.lab.test", ca=None)
call("incomplete chain", no_chain, "api.lab.test")
call("wrong host name", good, "api.other.test")
call("wildcard, one label", good, "shop.lab.test")
call("wildcard, two labels", good, "a.b.lab.test")
call("expired", expired, "api.lab.test")
call("mTLS, no client cert", mutual, "api.lab.test")
call("mTLS, client cert", mutual, "api.lab.test", client_cert=("client.chain.crt", "client.key"))
```

`create_default_context()` switches on certificate and hostname checks. `server_hostname` is used for two things: it is sent as SNI, and it is compared with the SAN.

<details markdown="1">
<summary><strong>Expected result</strong></summary>

```text
correct                OK    TLSv1.3  hello anonymous
CA not trusted         FAIL  unable to get local issuer certificate
incomplete chain       FAIL  unable to get local issuer certificate
wrong host name        FAIL  Hostname mismatch, certificate is not valid for 'api.other.test'.
wildcard, one label    OK    TLSv1.3  hello anonymous
wildcard, two labels   FAIL  Hostname mismatch, certificate is not valid for 'a.b.lab.test'.
expired                FAIL  certificate has expired
mTLS, no client cert   FAIL  [SSL: TLSV13_ALERT_CERTIFICATE_REQUIRED] tlsv13 alert certificate required (_ssl.c:2591)
mTLS, client cert      OK    TLSv1.3  hello orders.lab.test
```

**What to conclude:**

- "CA not trusted" and "incomplete chain" give **the same message**. The client only knows that a link is missing. `openssl s_client` (exercise 3) shows which one.
- In the mTLS case without a certificate, the error comes only when the client *reads*. In TLS 1.3 the client finishes its handshake before the server has judged the client's certificate. Depending on the timing you may see `EOF occurred in violation of protocol` or a connection reset instead of the clear message.
- With mTLS the server knows the caller's name, `orders.lab.test`, without any password.

If "expired" works, less than a second has passed since you created the certificate. Run it again. If every call fails, check that you run it in the folder with the certificates.

</details>

### Exercise 3 — read `openssl s_client`

Start a test server in one terminal. `-www` makes it answer HTTP requests with a status page. (It asks for port 9443; use another if it is taken.)

```bash
openssl s_server -accept 9443 -cert server.crt -cert_chain inter.crt -key server.key -www
```

If you use the container, open the second terminal with `docker exec -it tls bash`; it starts in the same folder. Then:

```bash
openssl s_client -connect 127.0.0.1:9443 -servername api.lab.test \
  -CAfile root.crt -verify_hostname api.lab.test </dev/null
```

`-connect` is the address, `-servername` the SNI value, `-CAfile` the trusted root, and `</dev/null` ends the program after the handshake. The important parts of the output:

```text
Certificate chain
 0 s:CN = server
   i:CN = Lab Intermediate CA
 1 s:CN = Lab Intermediate CA
   i:CN = Lab Root CA
...
Server Temp Key: X25519, 253 bits
...
Verification: OK
Verified peername: api.lab.test
---
New, TLSv1.3, Cipher is TLS_AES_256_GCM_SHA384
...
Verify return code: 0 (ok)
```

How to read it:

- **`Certificate chain`** is what the *server sent*. `s:` is the subject and `i:` the issuer. **The issuer of each entry must be the subject of the next one.** The last issuer must be in your trust store. If you see only entry 0 and its issuer is not a root, the chain is incomplete.
- **`Server Temp Key`** is the server's ephemeral key share. Newer versions print `Negotiated TLS1.3 group` instead, perhaps with `X25519MLKEM768` (§2).
- **`New`** means a full handshake; `Reused` means resumption.
- **`Verify return code`** is the result. ⚠️ `s_client` continues even if the verification fails, and it checks the host name only if you pass `-verify_hostname`. So always read this line.

Now restart the server **without** `-cert_chain inter.crt` and run the client again. Then try `-verify_hostname wrong.test` against the first server.

<details markdown="1">
<summary><strong>Expected result</strong></summary>

Without the chain, only entry `0` is listed, and the result is `Verify return code: 21 (unable to verify the first certificate)`. **This is the incomplete-chain bug, seen from the outside.** The fix is always on the server: configure the file that contains leaf plus intermediate. In nginx, `ssl_certificate` must point to `fullchain.pem`, not to `cert.pem`.

With the wrong name: `Verify return code: 62 (hostname mismatch)`.

</details>

### Exercise 4 — see the resumption

```bash
c() { openssl s_client -connect 127.0.0.1:9443 -servername api.lab.test -CAfile root.crt "$@"; }
(sleep 1) | c -sess_out session.pem 2>/dev/null | grep -E '^(New|Reused)|handshake has read'
(sleep 1) | c -sess_in session.pem  2>/dev/null | grep -E '^(New|Reused)|handshake has read'
```

`c` is a small shell function that adds the common options. `-sess_out` saves the ticket to a file and `-sess_in` uses it. The `sleep` keeps the connection open for a second, because in TLS 1.3 the ticket arrives *after* the handshake.

<details markdown="1">
<summary><strong>Expected result</strong></summary>

```text
SSL handshake has read 1225 bytes and written 394 bytes
New, TLSv1.3, Cipher is TLS_AES_256_GCM_SHA384
SSL handshake has read 241 bytes and written 665 bytes
Reused, TLSv1.3, Cipher is TLS_AES_256_GCM_SHA384
```

The server sent about 1,000 bytes less, because it sent no certificate and no signature. The client sent more, because the ticket travels in its ClientHello. Your byte counts will differ, especially with a post-quantum key exchange. If the second line says `New`, the ticket was not saved; use a longer `sleep`.

</details>

### Exercise 5 — a real site

```bash
# 1. The chain that the SERVER actually sends
openssl s_client -connect example.com:443 -servername example.com </dev/null 2>/dev/null \
  | grep -E '^ *[0-9]+ s:|^ +i:'

# 2. Names and expiry of the certificate
openssl s_client -connect example.com:443 -servername example.com </dev/null 2>/dev/null \
  | openssl x509 -noout -subject -issuer -dates -ext subjectAltName

# 3. Version and cipher, for each protocol version
for v in -tls1_2 -tls1_3; do
  openssl s_client -connect example.com:443 -servername example.com $v </dev/null 2>/dev/null | grep '^New'
done

# 4. The cost of the handshake, in seconds since the start
curl -so /dev/null -w 'tcp %{time_connect}  tls %{time_appconnect}  first byte %{time_starttransfer}\n' https://example.com

# 5. Everything together
curl -v https://example.com -o /dev/null
```

In command 4, `tls` minus `tcp` is the time of the TLS handshake: about one RTT with TLS 1.3. The output of `curl -v` looks like this one from a similar local server (shortened):

```text
* Connected to api.lab.test (127.0.0.1) port 8443
* ALPN, offering h2
* ALPN, offering http/1.1
* TLSv1.3 (OUT), TLS handshake, Client hello (1):
* TLSv1.3 (IN), TLS handshake, Server hello (2):
* TLSv1.3 (IN), TLS handshake, Encrypted Extensions (8):
* TLSv1.3 (IN), TLS handshake, Certificate (11):
* TLSv1.3 (IN), TLS handshake, CERT verify (15):
* TLSv1.3 (IN), TLS handshake, Finished (20):
* TLSv1.3 (OUT), TLS handshake, Finished (20):
* SSL connection using TLSv1.3 / TLS_AES_256_GCM_SHA384
* Server certificate:
*  subject: CN=api.lab.test
*  expire date: Mar 22 20:14:58 2027 GMT
*  subjectAltName: host "api.lab.test" matched cert's "api.lab.test"
*  issuer: CN=Lab Intermediate CA
*  SSL certificate verify ok.
> GET / HTTP/1.1
> Host: api.lab.test:8443
< HTTP/1.1 200 OK
```

<details markdown="1">
<summary><strong>Questions and answers</strong></summary>

**Which lines are the seven messages of §2?** Those with `TLS handshake`, in the same order as the table. `OUT` is sent by curl and `IN` is received.

**Where does curl check the certificate?** The block `Server certificate` shows the result: the name match (`subjectAltName`), the date and the chain (`verify ok`).

**What is the difference between a failure before and after `Client hello`?** Before it, the problem is DNS or TCP. After it, the problem is TLS: no common version, or the certificate.

**What if command 3 prints `New, (NONE), Cipher is (NONE)`?** No handshake took place: the server refused this protocol version, or your own OpenSSL does not allow it.

</details>

---

## 6. 🎯 Interview answers

**Q: "Walk me through the TLS handshake."**
> "In TLS 1.3, the client sends a ClientHello with its supported ciphers, the host name and an ephemeral key share. The server answers with its own key share, and from that point both can derive the same keys, so the rest is encrypted: the certificate chain, a signature over the handshake that proves it owns the private key, and a Finished message that protects against changes. The client validates the certificate, sends its Finished, and the request can go in the same flight. That's one round trip; TLS 1.2 needed two. Asymmetric crypto is only used to agree on keys and to authenticate. The data uses symmetric AEAD encryption."

**Q: "What is forward secrecy and why does it matter?"**
> "Someone can record my traffic today and steal the server's private key next year. With ephemeral Diffie-Hellman that key only signed the handshakes, and the session keys were discarded, so the recordings stay unreadable. With the old RSA key exchange, one stolen key opened everything. TLS 1.3 removed that mode."

**Q: "How does certificate validation work?"**
> "The client builds a chain from the leaf through the intermediates to a root in its trust store and checks each signature. Then it checks the dates, that the host name is in the SAN, that the certificate may be used for servers, and, depending on the client, revocation. In practice it fails for three reasons: wrong name, missing intermediate, or expiry."

**Q: "You're getting a TLS error in production but it works locally. Debug it."**
> "I'd read the exact error first. The usual suspect is an incomplete chain. The server is sending the leaf without the intermediate, and my browser has the intermediate from a previous session while the production client doesn't. `openssl s_client` shows exactly what the server sends. The same message can also mean that the container has no or an old CA bundle, or that a company proxy is in between. Second guess is a hostname/SAN mismatch — especially with wildcards, since `*.example.com` doesn't cover a two-level subdomain. Third is expiry, or a clock skew making a valid cert look expired. What I would not do is disable verification."

**Q: "What's mTLS and when would you use it?"**
> "Both sides present certificates, so the server knows cryptographically which service is calling. I'd use it between internal services, usually through a mesh that rotates the certificates, and for bank or payment integrations. It authenticates; authorisation is still separate. The real cost is the certificate lifecycle, so I wouldn't introduce it without automation, and I'd use a private CA."

**Q: "Our certificate expired and the site was down. How do you prevent it?"**
> "Automatic renewal with ACME, well before expiry, including the reload of the server. Then independent monitoring that connects to the real port and alerts, for example, at 21 and 7 days, because the renewal itself can fail silently. And an inventory: outages usually come from the internal or partner certificate that nobody remembered."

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
14. The server sends its certificate. Why must it also send CertificateVerify?
15. What does mTLS prove, and what does it not decide?

<details markdown="1">
<summary><strong>Answers</strong></summary>

**1.** Confidentiality, integrity and authentication. Authentication matters most, because without it you may have a perfectly encrypted connection to an attacker who passes the data on.

**2.** One RTT, after the TCP handshake. With 0-RTT, a returning client sends data in its first packet. An attacker can replay that data, and it has no forward secrecy, so use it only for requests that are safe to repeat.

**3.** It is far slower than symmetric encryption. TLS uses it to agree on a key and to prove identity, and then encrypts the data with a fast symmetric cipher.

**4.** Every connection uses fresh Diffie–Hellman secrets that are discarded, and the long-term key only signs. So someone who recorded traffic and steals the private key later cannot decrypt the recordings.

**5.** Static RSA key exchange (no forward secrecy), old ciphers such as RC4, 3DES and CBC modes (known attacks), compression (the CRIME attack) and renegotiation (complex and attacked). It also removed one round trip.

**6.** The chain of signatures leads to a trusted root; the current time is within the validity dates; the host name is in the SAN; the certificate is not revoked, if the client checks this; key usage and EKU allow server authentication. Libraries may use another order.

**7.** CN is a single free-text field that was also used for things other than host names. SAN is a typed list, so it is unambiguous and allows several names. Modern clients ignore the CN.

**8.** No. A wildcard replaces exactly one label. You need `*.b.example.com` or the exact name.

**9.** The server sends its leaf without the intermediate certificate. Clients that know the intermediate from an earlier visit, or can download it, succeed. Fresh clients such as `curl` or Python in a container fail. The fix is to configure the full chain on the server.

**10.** The server attaches a recent, signed "not revoked" statement from the CA to the handshake. The client does not have to ask the CA, which saves a round trip and does not tell the CA which site is visited. OCSP is being replaced by CRLs and short lifetimes; Let's Encrypt ended it in 2025.

**11.** The host name, because it is sent unencrypted in the ClientHello. Encrypted Client Hello (ECH, RFC 9849) encrypts it with a key published in DNS.

**12.** Termination at the edge: simple, but plaintext behind it. Re-encryption: protects the inner path and still allows HTTP routing, at the cost of CPU and more certificates, and it needs a check of the backend's certificate. Passthrough: the load balancer sees nothing, so it cannot route by path or header, and the service handles the certificates.

**13.** If the pinned certificate or key changes, all installed clients refuse the server until they are updated. Pin a public key or an intermediate, and include a backup pin.

**14.** A certificate is public, so anyone can send a copy. CertificateVerify is a signature over this handshake with the private key, and only the real owner can make it.

**15.** It proves the identity of both sides through their private keys. It does not decide what the caller may do; authorisation remains the job of the application or the mesh's policy.

</details>

**Tomorrow: WebSockets.**
