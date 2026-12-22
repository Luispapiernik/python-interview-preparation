# Day 20 — Networking

> **Also marked N/A — never tested.** For a backend engineer working on distributed payment systems, networking questions are near-certain in a follow-up round. This is a one-day catch-up on the parts that actually get asked.

---

## 1. The model

| Layer | Protocols | What you'll be asked about |
|---|---|---|
| **7 Application** | HTTP, gRPC, DNS, TLS* | Most questions live here |
| **4 Transport** | **TCP, UDP** | Handshake, reliability trade-off |
| **3 Network** | IP, ICMP | Routing, CIDR |
| **2 Data Link** | Ethernet, ARP | Rarely |
| **1 Physical** | — | Never |

\* TLS technically sits between 4 and 7 — "layer 6-ish" is the honest answer.

> **How this day relates to the tooling track:** TCP, HTTP and TLS each get a full day in `tooling/01`–`03`, and resilience patterns get one in `tooling/11`. This day is the infrastructure view — addressing, DNS, load balancers — plus the condensed versions of the others that the Week 3 exam expects.

---

## 2. Addresses, subnets, NAT and ports

**IP addresses and CIDR.** `10.0.0.0/16` means "the first 16 bits are the network": 2^(32−16) = 65 536 addresses, `10.0.0.0`–`10.0.255.255`. A `/24` is 256 addresses, a `/32` is exactly one host. Cloud networks are carved this way: a VPC `10.0.0.0/16` split into subnets `10.0.1.0/24` (public), `10.0.2.0/24` (private), … — ranges must not overlap if you ever want to connect two networks (VPC peering, VPN to the office).

**Private ranges** (RFC 1918), not routable on the internet: `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`. Your laptop, your containers and your database live here.

**Routing.** Each host sends packets for its own subnet directly and everything else to its **default gateway**. In a VPC, a *public* subnet is simply one whose route table sends `0.0.0.0/0` to an internet gateway; a *private* subnet sends it to a **NAT gateway** (or nowhere).

**NAT (network address translation)** lets many private hosts share one public IP for *outbound* connections: the NAT device rewrites the source address/port and remembers the mapping so replies find their way back. Consequences: nobody on the internet can open a connection *to* a private host (good for databases), and NAT devices drop idle mappings after a timeout — a long-idle TCP connection through NAT silently dies, which is why connection pools send keep-alives or validate connections before use.

**Ports and sockets.** An IP address identifies a host; a **port** (0–65535) identifies a service on it. A TCP connection is identified by the 4-tuple *(source IP, source port, destination IP, destination port)*. Servers listen on well-known ports (443, 5432); clients get a random **ephemeral port** for each outgoing connection — a finite range, which is why thousands of short-lived outbound connections can exhaust it (TIME_WAIT, §3 and tooling Day 1).

---

## 3. TCP vs UDP

| | TCP | UDP |
|---|---|---|
| Connection | Handshake first | Fire and forget |
| Reliability | Acks, retransmission, ordering | None |
| Flow/congestion control | Yes | No |
| Overhead | 20-byte header + state | 8-byte header |
| Use | HTTP, SSH, databases | DNS, video, gaming, **QUIC/HTTP-3** |

**The three-way handshake:** `SYN → SYN-ACK → ACK`. Costs one round trip before any data flows — **which is why connection reuse and keep-alive matter so much**, and why adding TLS on top (another 1–2 RTTs) makes cold connections expensive.

**Connection teardown and TIME_WAIT:** `FIN → ACK → FIN → ACK`, then the closing side holds **TIME_WAIT for 2×MSL (~60s)** to absorb delayed duplicate packets. On a busy server making many short-lived outbound connections, TIME_WAIT sockets accumulate and can exhaust ephemeral ports. **The fix is connection pooling and keep-alive, not tuning kernel parameters** — that's the senior answer.

> 🎯 **"When would you choose UDP?"** — "When timeliness beats completeness. In video or voice, a retransmitted packet arrives too late to be useful, so you'd rather drop it. DNS uses UDP because a query and response fit in one packet and retrying is cheaper than a handshake. And QUIC — which HTTP/3 runs on — is built on UDP specifically so it can implement its own connection and congestion logic in userspace, avoiding TCP head-of-line blocking and letting connections migrate across network changes."

**Head-of-line blocking** in one line: HTTP/1.1 suffers it per connection, HTTP/2 multiplexes requests but one lost TCP packet still stalls every stream, HTTP/3 over QUIC fixes it with independent streams (tooling, Days 1–3).

---

## 4. HTTP

**Methods and their properties:**

| Method | Safe | Idempotent | Notes |
|---|---|---|---|
| GET, HEAD | ✅ | ✅ | Cacheable |
| PUT, DELETE | ❌ | ✅ | **Idempotent — repeat is harmless** |
| POST | ❌ | ❌ | **Not idempotent — this is why you need idempotency keys** |
| PATCH | ❌ | ❌ | Partial update |

> **"Safe" means no side effects. "Idempotent" means N identical requests have the same effect as one.** POST being non-idempotent is exactly why payment APIs need an `Idempotency-Key` header — the client retries after a timeout, and without a key you charge twice. **Connect this to your Bold and Headcount365 work; it's the same problem you solved at the database layer.**

**Status codes — know the meaningful ones:**
`200` · `201` (created, with `Location`) · `202` (accepted, async) · `204` (no content) · `301` vs **`302`** (permanent vs temporary — 301 is cached by browsers, essentially forever, so a wrong 301 is very hard to undo) · `304` (not modified) · `400` vs **`401`** (unauthenticated) vs **`403`** (authenticated but not permitted) vs `404` · `409` (conflict) · `422` · **`429`** (rate limited — pair with `Retry-After`) · `500` · **`502`** (bad gateway) vs **`503`** (unavailable) vs **`504`** (gateway timeout — *upstream* was too slow, distinct from 502).

**Headers that matter:** `Cache-Control` · `ETag`/`If-None-Match` · `Authorization` · `Content-Type` · `X-Forwarded-For` · `Retry-After` · CORS (`Access-Control-Allow-Origin` — **enforced by the browser, not the server**; it is not a security boundary for non-browser clients).

**HTTP versions:** 1.1 (keep-alive, one request at a time per connection) → 2 (binary framing, multiplexing, header compression, server push) → 3 (QUIC over UDP, no TCP head-of-line blocking, 0-RTT resumption).

---

## 5. TLS — the minimum (full day: `tooling/03_tls.md`)

- **What it gives you:** confidentiality (encryption), integrity (tamper detection) and server authentication (the certificate proves who you're talking to).
- **Handshake:** client and server agree on ciphers, the server presents a certificate chained to a trusted CA, and an ephemeral Diffie-Hellman exchange (ECDHE) produces a fresh symmetric key — asymmetric crypto only sets up the key; bulk data uses fast symmetric encryption (AES-GCM, ChaCha20). TLS 1.3 needs one round trip and mandates **forward secrecy**: a stolen server key can't decrypt traffic recorded earlier.
- **mTLS:** both sides present certificates — service-to-service authentication.
- **In production,** "certificate error" is nearly always an expired certificate, a hostname that doesn't match the certificate's SAN, or a missing intermediate certificate.

---

## 6. DNS

**Record types:** `A` (IPv4) · `AAAA` (IPv6) · `CNAME` (alias — **cannot coexist with other records at the same name, so not allowed at the zone apex**) · `MX` · `TXT` (SPF/DKIM/verification) · `NS` · `SOA` · `SRV`.

**Resolution order:** browser cache → OS cache → `/etc/hosts` → recursive resolver → root → TLD → authoritative.

**TTL and deployment:** lower the TTL *before* a planned migration, so clients pick up the change quickly. **DNS-based failover is slow and unreliable because clients and intermediaries ignore TTLs** — that's why load balancers and health checks exist rather than relying on DNS.

`dig +trace example.com` walks the full delegation chain — a good tool to name.

---

## 7. Load balancing and proxies

**L4 (transport)** — routes on IP/port, fast, protocol-agnostic (AWS NLB).
**L7 (application)** — inspects HTTP, routes by path/host/header, does TLS termination, retries, and rewriting (AWS ALB, nginx, Envoy).

**Algorithms:** round-robin · **least connections** (better with variable request duration) · IP hash / consistent hash (session affinity) · weighted · **least response time**.

**Health checks:** distinguish **liveness** ("is it alive? if not, restart it") from **readiness** ("can it take traffic *right now*? if not, remove it from the pool"). Conflating them causes restart loops during transient dependency outages — a genuinely good detail.

**Forward proxy** sits in front of clients (egress control); **reverse proxy** sits in front of servers (nginx, ALB) — TLS termination, caching, rate limiting, compression.

---

## 8. Resilience patterns — where networking meets architecture

| Pattern | Purpose |
|---|---|
| **Timeouts** | **Always set them.** The default in most HTTP clients is *no timeout*, which means one slow dependency exhausts your thread or connection pool. |
| **Retries with exponential backoff + jitter** | Recover from transient failures. **Jitter is essential** — synchronized retries create a thundering herd that keeps the dependency down. |
| **Circuit breaker** | After N failures, fail fast without calling. Closed → Open → Half-Open. Stops cascading failure and gives the dependency room to recover. |
| **Bulkhead** | Isolate resource pools per dependency, so one slow service can't consume every connection. |
| **Idempotency keys** | Make retries safe. |
| **Rate limiting** | Token bucket, sliding window, leaky bucket. |
| **Backpressure** | Signal upstream to slow down rather than queueing unboundedly. |

(Each pattern is measured in a simulator and a practice project in `tooling/11_scalability.md` and `practice/U00_foundations.md` P0.2.)

> 🎯 **"How do you make a service resilient to a slow dependency?"**
>
> "Timeouts first, and aggressive ones — a request I'll abandon at 2 seconds shouldn't hold a connection for 30. Then retries with exponential backoff *and jitter*, because without jitter every client retries at the same instant and you've built a self-inflicted DDoS on a service that was just recovering. Then a circuit breaker so that once a dependency is clearly down, I fail fast instead of queuing requests against it — that's what stops one slow service from cascading into total failure, because the real failure mode is thread pool exhaustion propagating upstream. And bulkheads to keep the pools separate so one dependency can't consume all of them.
>
> And critically: **retries require idempotency.** Retrying a non-idempotent POST is how you charge a customer twice. That's why payment APIs use idempotency keys — the client generates one, the server deduplicates on it, and the retry is safe."

---

## 9. Troubleshooting: diagnose in layers

When users report 'the API is down,' avoid immediately blaming the framework. Inspect the path from naming to application behavior.

| Symptom | Potential layer(s) | Useful checks |
|---|---|---|
| `Name or service not known` | DNS/config | Resolver settings, A/AAAA records, search domains, negative cache |
| DNS resolves, connection times out | Routing/firewall/transport | Reachability, destination port, security groups, load balancer, return path |
| `Connection refused` | Transport/listener | Is service listening? Correct port and interface? Is a firewall rejecting? |
| TLS certificate error | TLS/trust | SAN hostname, certificate validity, chain, trust roots, SNI |
| Tiny requests work; large ones hang | MTU/path | Tunnels, PMTUD, ICMP handling, TCP retransmits |
| Many `CLOSE_WAIT` sockets | Application socket lifecycle | Unclosed sockets, resources, shutdown paths |
| Slow but no packet loss | App, DNS, network queue, dependencies | Distributed traces, request phases, queueing, CPU, DB timing |
| Retry causes duplicate action | Application semantics | Idempotency key, transaction boundaries, durable operation identity |
| Clients run out of local ports | Endpoint/NAT connection lifecycle | Ephemeral range, connection reuse, TIME_WAIT, pool limits, proxy/NAT state |

### The diagnostic ladder

```bash
# Name resolution (depending on installed tools):
dig api.example.com A

# Observe HTTP, TLS and timing breakdown:
curl -v --connect-timeout 5 --max-time 15 https://api.example.com/health

# On Linux, inspect TCP sockets:
ss -tanp

# On Linux, inspect route selection:
ip route get 203.0.113.10

# Observe hop behavior (availability and permissions vary):
traceroute api.example.com
```

Do not assume the commands are universally installed or that every network allows ICMP/traceroute. When capturing traffic, avoid leaking authorization headers, cookies or personal data.

> 🎯 **The principle to state:** "I never infer a guarantee from the wrong layer. DNS resolving doesn't mean the host is reachable, a TCP handshake doesn't mean the certificate is valid, a TCP ACK doesn't mean the application committed, and a timeout doesn't mean nothing happened. So I walk up the layers and stop at the first one that fails."

---

## 10. Lab

```bash
curl -v https://example.com                 # full request/response including TLS
curl -w "@curl-format.txt" -o /dev/null -s URL   # DNS/connect/TLS/TTFB breakdown
dig +trace example.com
openssl s_client -connect example.com:443 -servername example.com   # inspect the cert
ss -tuln                                    # listening sockets
ss -tn state time-wait | wc -l              # TIME_WAIT count
traceroute / mtr example.com
tcpdump -i any -n port 5432 -c 20           # watch database traffic
nc -zv host 5432                            # is the port reachable?
```

Also do:

- Write a Python client with an explicit timeout, retry with jittered backoff, and a simple circuit breaker.
- Run `curl` against a service with a deliberately slow endpoint and watch the TTFB breakdown.

---

## 11. Self-check

1. TCP vs UDP — three differences and when you'd pick UDP.
2. What is TIME_WAIT, why does it exist, and how do you avoid exhausting ports?
3. Safe vs idempotent. Which methods are which? Why does POST need idempotency keys?
4. 401 vs 403. 502 vs 503 vs 504.
5. Why is asymmetric crypto only used for the handshake?
6. What is forward secrecy and why does it matter?
7. Why can't a CNAME live at the zone apex?
8. Why is DNS-based failover unreliable?
9. L4 vs L7 load balancing. Liveness vs readiness probes.
10. Why must retries have jitter?
11. Describe the circuit breaker states and what problem it solves.
12. How many addresses are in a `/20`? What makes a VPC subnet "public"?
13. What does NAT do, and why do idle connections through NAT die?
14. Small requests work and large ones hang. Which layer, and what do you check?
15. "Name or service not known", "connection timed out", "connection refused", certificate error — what does each one already rule out?

**Tomorrow: Week 3 exam.**
