# Foundations 3 — Networks From Scratch: From Wires to Sockets

> This chapter builds the network stack from the bottom, defining every layer's job precisely, so that the tooling track's deep dives (TCP states, HTTP semantics, TLS, MQTT) land on prepared ground instead of memorized ground. The single organizing idea: **each layer provides a service to the layer above and hides a problem from it.**

---

## 1. The layering idea

Networking is organized as a stack of protocols, each solving one problem on top of the previous solution. The practical **TCP/IP model** has four layers (the seven-layer OSI model is the older reference vocabulary — know the names, think in four):

| Layer | Unit | Job | Examples |
|---|---|---|---|
| **Application** | message | meaning | HTTP, DNS, TLS*, MQTT, gRPC |
| **Transport** | segment/datagram | process-to-process delivery, with chosen guarantees | TCP, UDP, QUIC |
| **Internet** | packet | host-to-host delivery across networks | IP |
| **Link** | frame | delivery on one physical network | Ethernet, Wi-Fi |

(*TLS sits between transport and application — a secure byte-stream service.)

**Encapsulation:** each layer wraps the layer above's data with its own header — an HTTP request rides inside a TCP segment inside an IP packet inside an Ethernet frame. Routers look only at IP headers; your application looks only at HTTP. This division of ignorance is what lets the internet evolve piecewise.

---

## 2. The link and internet layers: best-effort packets

The **link layer** delivers frames between devices on one physical network, addressing by MAC address. You mostly inherit it; two facts matter upward: frames have a maximum size (MTU, ~1500 bytes — the reason large messages fragment), and Wi-Fi loses frames routinely (the "random loss" that confuses TCP's congestion logic — tooling track's BBR discussion).

**IP** stitches networks into an internet: every host gets an **IP address**, every packet carries source and destination, and **routers** forward packets hop by hop toward the destination network using routing tables. The service IP provides is **best-effort, connectionless delivery**: packets may be **lost, duplicated, reordered, or delayed — arbitrarily**. Memorize that four-word failure list; *every* distributed-systems difficulty in this program (Week 1's CAP, Week 4's delivery guarantees, the tooling track's fallacies of distributed computing) is that list wearing different clothes.

Supporting cast, one line each: **IPv4 vs IPv6** — 32-bit addresses (exhausted, hence NAT) vs 128-bit. **NAT** — a router rewriting private addresses to a shared public one per connection, which incidentally blocks unsolicited inbound (why peers need relays). **CIDR notation** — `10.0.0.0/16` = "first 16 bits are the network"; the subnetting language of Week 3's VPCs. **ICMP** — the control protocol under `ping` and `traceroute`.

---

## 3. The transport layer: giving processes a conversation

IP delivers to a *host*; transport delivers to a *process*, via **ports** — 16-bit numbers naming endpoints (80 HTTP, 443 HTTPS, 5432 Postgres). A communication endpoint (address + port), exposed to your program as a file descriptor, is a **socket** — the point where networking meets Foundations 1's process model.

**UDP** adds only ports and a checksum to IP: unreliable, unordered, connectionless — but message boundaries are preserved and there's no connection state. Right when you can tolerate loss and crave latency (DNS queries, telemetry, media) or when you're building your own reliability (QUIC).

**TCP** builds, on top of lossy IP, the service everything above assumes: a **reliable, ordered, duplicate-free byte stream** between two processes. The mechanisms, each answering one line of IP's failure list:

- **Sequence numbers** order bytes and detect duplicates (reordering, duplication → solved).
- **Acknowledgments + retransmission** recover losses: unacked data is resent after a timeout or duplicate-ACK signal (loss → solved).
- **The three-way handshake** (SYN, SYN-ACK, ACK) establishes the connection and initial sequence numbers; teardown uses FIN exchanges — with the states (TIME_WAIT, CLOSE_WAIT) whose production meanings the tooling track reads like tea leaves.
- **Flow control:** the receiver advertises how much buffer it has (the *receive window*); the sender never exceeds it. This is per-connection **backpressure** — protecting the *receiver*.
- **Congestion control:** the sender probes the *network's* capacity (slow start, then additive-increase/multiplicative-decrease on loss signals), protecting the *shared* network. Flow control protects the peer; congestion control protects everyone else — an interview-favorite distinction.

**The two limits of TCP's promise** (both re-taught by the tooling track, both worth knowing from first principles): it guarantees delivery *to the receiving kernel's buffer*, not that the application processed anything — application-level acknowledgment is a separate design problem (the payments consequence); and it preserves **no message boundaries** — you send bytes, and "messages" require framing you build yourself (length prefixes) or inherit (HTTP, WebSockets).

**QUIC** (under HTTP/3): reimplements reliability per-stream over UDP, so one lost packet stalls only its own stream — removing TCP's head-of-line blocking — and folds the TLS handshake in. Know it as "TCP's lessons, redesigned with 40 years of hindsight."

---

## 4. Names: DNS

Humans use names; packets need addresses. **DNS** is the internet's distributed, hierarchical, aggressively cached name database. Resolution of `api.example.com`: your resolver asks a root server (→ "ask .com"), the .com TLD server (→ "ask example.com's authoritative server"), then the authoritative server (→ the record). Every answer carries a **TTL** and is cached at every level — resolver, OS, browser.

Record types to know: **A/AAAA** (name → IPv4/IPv6), **CNAME** (alias to another name), **MX** (mail), **TXT** (free text — where domain-verification and email-security records live), **NS** (delegation). Operational consequences: DNS is a *load-balancing and failover lever* (return different addresses per query or per health state) but a slow one — caches honor old TTLs, so failover latency is bounded by TTL choices made earlier. Low TTL = fast failover, more query load; the trade-off is standard interview material.

---

## 5. Sockets in practice: what your code actually does

The server ritual: create socket → `bind` to address:port → `listen` → `accept` (returns a *new* socket per client) → read/write → close. The client: create → `connect` → read/write → close. Two facts with system-design consequences:

1. **A connection is identified by the 4-tuple** (src IP, src port, dst IP, dst port). A server on one port serves millions of connections — each distinguished by the client side of the tuple. Port exhaustion is a *client-side* phenomenon (ephemeral ports), which is why connection churn (no pooling) exhausts them and why the fix is reuse, not kernel tuning.
2. **Reads and writes blockingly wait by default.** One thread per waiting connection is the naive model; readiness APIs (`epoll`) let one thread wait on thousands of sockets — the substrate of the event loop from Foundations 1 §5 and Week 2's asyncio.

**Connection cost accounting** (memorize the shape, not exact numbers): a fresh HTTPS request pays DNS (cached: ~0) + TCP handshake (1 RTT) + TLS handshake (1 RTT in 1.3) + request/response (1 RTT). At 80 ms cross-region RTT that's ~240 ms before any work happens — *the* argument for connection pooling and keep-alive everywhere, and a number you can derive live in a design interview.

---

## 6. Security infrastructure: TLS in one pass

**TLS** upgrades a byte stream with three guarantees: **confidentiality** (eavesdroppers see noise), **integrity** (tampering is detected), **authentication** (you're talking to who the certificate says). Mechanism in four sentences: the server presents a **certificate** — its public key signed by a **certificate authority** your system already trusts (a chain of signatures ending at a root store). The parties use asymmetric cryptography to agree on ephemeral session keys (**forward secrecy**: today's traffic stays safe even if the server's long-term key leaks later — TLS 1.3 made ephemeral exchange mandatory). Bulk data then flows under fast symmetric authenticated encryption (AES-GCM). Certificates expire and name specific hosts, which is why "certificate validation errors" are usually deployment problems, not attacks — and why *disabling* validation is never the fix.

The tooling track's TLS chapter deepens this; Week 7 builds the applied-crypto rules on it. From this chapter keep the architecture: **asymmetric to establish trust, symmetric for bulk, certificates to distribute trust.**

---

## 7. Latency, bandwidth, and the numbers that design systems

**Latency** — time for data to make the trip (physics-bound: ~1 ms per 100 km of fiber, round-trip; cross-region 80–150 ms is *not negotiable by engineering*). **Bandwidth** — volume per time (negotiable: buy more). They compose into the transfer time of anything: `latency + size/bandwidth`. Small payloads are latency-dominated (RTTs rule — batch and pipeline); large payloads are bandwidth-dominated (compress, parallelize, move less).

This pair explains, in one breath each: why chatty APIs die cross-region (RTT × round trips), why CDNs exist (move content near users — cut latency by cutting distance), why batch endpoints and N+1 query elimination matter (round trips), and why Week 7's estimation card carries the latency ladder as a *design* tool, not trivia.

---

## 8. Self-check

1. Name the four layers, each one's unit and job, and the encapsulation story of one HTTP request.
2. Recite IP's four-word failure list. Name three later topics in this program that are that list in disguise.
3. UDP vs TCP: what exactly does each add to IP? When is UDP the right answer?
4. Map TCP's mechanisms (sequence numbers, ACKs, handshake, windows) to the specific IP failures each answers.
5. Flow control vs congestion control — who does each protect, and how does each learn its limit?
6. State TCP's two promise-limits and one production consequence of each.
7. Walk a full DNS resolution with caching. What does TTL trade off, and how is DNS a failover lever?
8. Why is port exhaustion a client-side problem, and what's the correct fix?
9. Derive the cost of a fresh cross-region HTTPS request in RTTs. What practice does the number justify?
10. TLS: the three guarantees, the asymmetric/symmetric division of labor, what a certificate actually is, and what forward secrecy promises.

**Q: "What happens when you type a URL and press enter?"** *(the classic — answer in layers, 90 seconds)*
→ "DNS first: the browser resolves the name, usually from cache, otherwise recursively root → TLD → authoritative, each hop cached with a TTL. Then transport: a TCP three-way handshake with the server — or QUIC over UDP — then the TLS handshake: certificate chain validated against the trust store, ephemeral keys agreed, giving confidentiality, integrity, and server authentication. Then application: an HTTP request; the server — typically a load balancer routing to an app instance — returns a response that may come from a CDN or cache. The browser parses, then fetches subresources over the same kept-alive connection, which is the point of pooling: the handshakes cost two round trips before any byte of work, and at 100 ms cross-region RTT you feel every one. Each layer solved one problem and hid it from the next — that layering is the answer's real content."
