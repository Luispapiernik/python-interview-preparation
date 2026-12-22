# Foundations 3 — Networks From Scratch: From Wires to Sockets

> This chapter builds the network stack from the bottom, defining every layer's job precisely, so that the tooling track's deep dives (TCP states, HTTP semantics, TLS, MQTT) land on prepared ground instead of memorized ground. The single organizing idea: **each layer provides a service to the layer above and hides a problem from it** — and reliable applications come from knowing *exactly where each guarantee ends*.
>
> **You should already have** Foundations 1 (processes, threads, the kernel, file descriptors) and Foundations 2 (bytes, encoding, serialization).
>
> **How to study it.** §0–§3 (the big picture, layers, IP, TCP/UDP) in one sitting; §4–§8 (DNS, sockets, TLS, latency, one payment call end to end) in another. Run Labs A and D before you take the exam.

## 0. The big picture: what happens when Python calls an API?

Start with code you already understand:

```python
import requests

response = requests.get("https://api.example.com/orders/123", timeout=5)
print(response.status_code)
```

The line *looks* like one operation, yet conceals multiple independently fallible activities:

1. The client identifies the hostname `api.example.com`, possibly resolving it through DNS.
2. It chooses an address and a reachable route, possibly through a proxy.
3. For HTTPS over HTTP/1.1 or HTTP/2, it obtains a TCP connection (potentially reusing an existing one); HTTP/3 usually uses QUIC over UDP instead.
4. It establishes or reuses an authenticated, encrypted security context.
5. It serializes an HTTP request into bytes and sends them.
6. Network devices forward packets; some may be delayed, dropped, or reordered.
7. The remote server receives bytes, reconstructs an HTTP request, invokes the application and perhaps accesses other services or databases.
8. The response travels back through a similar stack, where the client decodes bytes into HTTP metadata and a body.

**Important:** The call can fail at each step, and the application may not know how far execution progressed. A timeout is *not proof* that the server did nothing. This is one of the foundational problems of distributed systems.

```text
your code → HTTP message → TLS records → TCP byte stream → IP packets → link frames → the wire
                                                                                        │
server app ← HTTP message ← TLS records ← TCP byte stream ← IP packets ← link frames ←──┘
```

This is the **HTTP over TLS over TCP** path; each arrow is a layer wrapping the one before it. For HTTP/3, the corresponding path is HTTP/3 → QUIC (which integrates TLS 1.3) → UDP → IP → link. Networking architecture is modular, but not every protocol fits a perfectly rigid four-layer diagram.

### Three recurring questions

Whenever you encounter a protocol, ask:

1. **What exact problem does it solve?** Naming? Delivery? Ordering? Security? Interpretation?
2. **What guarantees does it offer, under what assumptions?** Does it guarantee delivery? Does it mean an app processed the message? Does it authenticate the peer?
3. **What does it intentionally not solve?** TCP doesn't define an HTTP message. DNS doesn't guarantee a healthy application. TLS doesn't prevent authorized server-side bugs.

These three questions will guide the rest of the lesson.

---

## 1. The layering idea

### 1.1 The problem before protocols: incompatible physical links

Suppose two machines can send electrical or radio signals to one another. You still haven't specified how a recipient recognizes a transmission, where its payload begins, whom it targets, how errors are detected, or how messages reach a machine on another network. Add several routers, diverse hardware vendors, applications, and security requirements: one monolithic solution becomes impractical.

**Layering** decomposes the system into agreements. An upper layer builds on a service offered by a lower layer without needing to know every implementation detail.

The practical TCP/IP stack can be described as:

| Layer | Main question | Common unit | Typical technologies |
|---|---|---|---|
| Application | What does this communication *mean*? | Message, request, response | HTTP, DNS, MQTT, gRPC |
| Transport | How do endpoints/processes exchange data? | TCP segment / UDP datagram | TCP, UDP, QUIC* |
| Internet | How does data travel across networks to a destination address? | IP packet/datagram | IPv4, IPv6, ICMP |
| Link | How does this hop carry data across a local link? | Frame | Ethernet, Wi-Fi |

*QUIC combines transport and security functions and runs over UDP; TLS usually sits above TCP and beneath HTTP. It is useful to understand these as protocol functions rather than force them into a single box.*

The OSI seven-layer model (physical, data link, network, transport, session, presentation, application) remains helpful vocabulary. The four-layer internet model is often more practical for diagnosing real web applications. Neither is a literal map of every deployed protocol.

### 1.2 Encapsulation: adding what the next layer needs

Take an HTTP request, represented as bytes:

```text
GET /health HTTP/1.1\r\n
Host: api.example.com\r\n
\r\n
```

Each layer attaches its own metadata:

```text
Ethernet frame
┌────────────────────────────────────────────────────────────┐
│ Ethernet header (local MAC addresses, type)                 │
│ ┌────────────────────────────────────────────────────────┐ │
│ │ IP header (source/destination IP, hop limit, protocol) │ │
│ │ ┌────────────────────────────────────────────────────┐ │ │
│ │ │ TCP header (ports, seq/ack numbers, flags)          │ │ │
│ │ │ HTTP application bytes                             │ │ │
│ │ └────────────────────────────────────────────────────┘ │ │
│ └────────────────────────────────────────────────────────┘ │
│ Ethernet trailer (e.g. frame check sequence)                 │
└────────────────────────────────────────────────────────────┘
```

This is simplified: actual HTTPS sends encrypted TLS records as TCP stream bytes, and a logical message can be spread over multiple segments/packets/frames. Headers are not guaranteed to align one-to-one with application writes.

**Why encapsulation matters:** The router needs the destination IP address, not the application's JSON field names. Your Django view needs the HTTP body, not the Ethernet MAC address. Changing a link technology doesn't require rewriting HTTP.

### 1.3 A useful metaphor—and its limits

Think of sending a document by international courier:

- **Application:** What the letter says.
- **Transport:** How the recipient expects a complete, ordered delivery.
- **Internet:** The destination city and route through transport hubs.
- **Link:** The specific vehicle carrying it on one leg.

The metaphor is useful for separation of responsibilities. Its limit is that actual TCP can reconstruct a byte stream from many segments, retransmit lost bytes and adapt its sending rate. The analogy does not replace the mechanisms.

**✅ Check yourself.**

If your HTTP endpoint suddenly receives malformed JSON but TLS validation and TCP connection succeed, which layer is most likely responsible for detecting the malformed application payload? **Answer:** The application/serialization layer. Lower layers have different responsibilities.

### 1.4 The section in one minute

> 📌 This is the compressed version — the form you will use in an interview. Every phrase in it was explained above; if one doesn't unpack for you, go back to it.

Networking is organized as a stack of protocols, each solving one problem on top of the previous solution. The practical **TCP/IP model** has four layers (the seven-layer OSI model is the older reference vocabulary — know the names, think in four):

| Layer | Unit | Job | Examples |
|---|---|---|---|
| **Application** | message | meaning | HTTP, DNS, TLS*, MQTT, gRPC |
| **Transport** | segment/datagram | process-to-process delivery, with chosen guarantees | TCP, UDP, QUIC |
| **Internet** | packet | host-to-host delivery across networks | IP |
| **Link** | frame | delivery on one physical network | Ethernet, Wi-Fi |

(*TLS sits between transport and application — a secure byte-stream service.)

**Encapsulation:** each layer wraps the layer above's data with its own header — an HTTP request rides inside a TCP segment inside an IP packet inside an Ethernet frame. To forward a packet, a router needs only the IP header (firewalls and load balancers may look deeper); your application sees only HTTP. This division of ignorance is what lets the internet evolve piecewise.

---

## 2. The link and internet layers: best-effort packets

### 2.1 The first problem: getting data onto one link

A network interface translates packets into signals appropriate to its medium—electrical, optical or wireless. A link-layer technology frames the data so a receiver can recognize a unit and detect certain transmission errors.

Ethernet typically uses **MAC addresses** to identify link-layer endpoints. They are not the same as IP addresses. A MAC address matters on a local link; an IP address serves end-to-end network routing (subject to NAT, tunneling and other transformations).

**A detail people get wrong:** Wi-Fi and Ethernet have different reliability mechanisms: Wi-Fi may retransmit frames locally. An observed TCP loss is not necessarily identical to every radio-layer loss.

### 2.2 How can a machine send an IP packet to a local neighbor?

On an IPv4 Ethernet LAN, it commonly uses **ARP (Address Resolution Protocol)** to determine the link-layer address corresponding to the next-hop IPv4 address. IPv6 uses Neighbor Discovery (ND), based on ICMPv6.

Suppose your laptop wants to contact `203.0.113.5`, which is not on the local subnet:

1. The host consults its routing table.
2. It chooses a next hop, commonly the default gateway.
3. It resolves the *gateway's* local link address.
4. It sends a link-layer frame to that gateway, containing an IP packet whose destination is still the remote server.

**Subtle but essential:** The Ethernet destination on the first hop is usually the gateway's MAC address, *not* the remote server's MAC address. Each routed hop rebuilds the link-layer framing as needed.

### 2.3 MTU: why packets cannot be arbitrarily large

The **Maximum Transmission Unit (MTU)** limits the size of the packet payload a link can carry without additional fragmentation or other handling. Ethernet commonly has an IP MTU of 1500 bytes, but this varies (for example tunnels, VPNs, jumbo frames).

For an illustrative IPv4 TCP packet without options:

```text
Ethernet link IP MTU:  1500 bytes
IPv4 header:             20 bytes
TCP header:              20 bytes
Possible TCP data:     1460 bytes
```

This value is the **MSS (Maximum Segment Size)** under those assumptions. Real links and headers can alter it.

A larger application payload is usually **segmented by TCP**; it does not mean every large HTTP body must be fragmented at the IP layer. IPv6 routers do not fragment transit packets, and Path MTU Discovery helps avoid packet sizes that cannot traverse the path.

**Production failure:** A tunnel reduces available MTU, but Path MTU Discovery signals are blocked. Small requests succeed, while larger transfers stall. This produces an apparent application-level mystery whose actual cause is a lower-layer size mismatch.

### 2.4 Why LAN addressing isn't enough

Imagine a global network of independently operated networks: homes, cellular carriers, universities, cloud providers. A single flat local addressing scheme cannot efficiently describe reachability across them.

**Internet Protocol (IP)** provides globally meaningful (though not always globally reachable) addressing and forwarding across multiple networks.

An IP packet includes a source and destination address. Routers examine forwarding information and decide a next hop. Routing may change along the path; the originating application typically doesn't choose every intermediate router.

### 2.5 Best-effort delivery: the promise IP does *not* make

IP is a **best-effort datagram service**. It attempts delivery but does not promise arrival, order, uniqueness or bounded delay. Packets can be:

- **Lost:** never arrive.
- **Delayed:** arrive after a long or variable interval.
- **Reordered:** B arrives before A even if A was sent first.
- **Duplicated:** equivalent packet data may appear more than once, for example through network behavior or retransmission at other layers.

A route can also become unreachable. Payloads can exceed supported MTU; packets can expire due to hop limits; firewalls can drop traffic.

This isn't just a defect. It is a deliberate boundary: IP focuses on scalable forwarding rather than maintaining end-to-end conversation state in every router.

**Why the abstraction is powerful:** A simple network core supports many different upper-layer policies. Video calls may prefer timeliness; file transfers may require exact, ordered content. The transport/application layers can choose different solutions.

### 2.6 IPv4, IPv6 and NAT

IPv4 addresses contain 32 bits; IPv6 addresses contain 128 bits. The huge IPv6 address space improves address availability, but addressing and reachability still depend on network policies.

**NAT** translates addresses (and commonly ports in NAPT/PAT) across a boundary, often letting many private IPv4 hosts share one public address.

NAT is **not a firewall by definition**. Typical stateful NAT configurations make unsolicited inbound connectivity difficult, but security policy must be implemented and analyzed separately. Port mappings, explicit forwards and traversal techniques can permit inbound access.

```text
Laptop: 192.168.1.20:53000
             │
             ▼ Home gateway/NAT
Public: 198.51.100.7:62001
             │
             ▼
Server: 203.0.113.10:443
```

The gateway tracks how returning traffic maps back to the internal endpoint. This is why peer-to-peer protocols and direct inbound connections behind NAT can need coordination, relays or port mapping.

### 2.7 CIDR and subnets

CIDR notation gives an address plus prefix length. `10.0.0.0/16` means the first 16 bits define the prefix, with the remaining 16 bits variable within that block.

For IPv4 `/24`, the first 24 bits are fixed and the last 8 are host-address bits; a block comprises `2^8 = 256` addresses. Usability depends on the network environment—many cloud VPCs reserve several addresses beyond conventional network/broadcast reservations.

**Why backend engineers care:** VPC network design, security group rules, routing tables, private database subnets and service accessibility all rely on subnet and routing concepts.

### 2.8 ICMP is not just ping

**ICMP** carries diagnostic and control information about IP operation. `ping` uses echo messages (when allowed), and `traceroute`-style tools use hop-limit/TTL expiration and related responses, though implementations vary.

Certain ICMP messages also help with Path MTU Discovery. Blocking all ICMP indiscriminately can make networks harder to debug and sometimes break connectivity.

#### Debugging thought experiment

A service's hostname resolves, but connections time out. DNS is working; what remains? Potential causes include routing failure, blocked ports, firewall rules, unreachable load balancers, missing return routes, upstream outages or a transport handshake failure. DNS success is only one step.

### 2.9 The section in one minute

> 📌 This is the compressed version — the form you will use in an interview. Every phrase in it was explained above; if one doesn't unpack for you, go back to it.

The **link layer** delivers frames between devices on one physical network, addressing by MAC address. You mostly inherit it; two facts matter upward: frames have a maximum size (MTU, ~1500 bytes — the reason TCP cuts large messages into segments), and Wi-Fi loses frames routinely (the "random loss" that confuses TCP's congestion logic — tooling track's BBR discussion).

**IP** stitches networks into an internet: every host gets an **IP address**, every packet carries source and destination, and **routers** forward packets hop by hop toward the destination network using routing tables. The service IP provides is **best-effort, connectionless delivery**: packets may be **lost, duplicated, reordered, or delayed — arbitrarily**. Memorize that four-word failure list; *every* distributed-systems difficulty in this program (Week 1's CAP, Week 4's delivery guarantees, the tooling track's fallacies of distributed computing) is that list wearing different clothes.

Supporting cast, one line each: **IPv4 vs IPv6** — 32-bit addresses (exhausted, hence NAT) vs 128-bit. **NAT** — a router rewriting private addresses to a shared public one per connection, which incidentally blocks unsolicited inbound (why peers need relays). **CIDR notation** — `10.0.0.0/16` = "first 16 bits are the network"; the subnetting language of Week 3's VPCs. **ICMP** — the control protocol under `ping` and `traceroute`.

---

## 3. The transport layer: giving processes a conversation

### 3.1 Hosts versus endpoints

An IP address identifies a network interface/address in a routing context, not uniquely one application. One server can run Nginx, PostgreSQL, Redis, an SSH daemon and multiple Python workers simultaneously.

Transport protocols use **ports** (16-bit numbers) to help distinguish communication endpoints or services. A listening socket normally binds a local IP/address family and port, possibly with wildcard addresses, and receives connection requests.

**Do not equate a port with a process ID.** A port is not a PID, multiple processes may participate in serving a port (under specific configurations), and one process may own many sockets.

### 3.2 UDP: messages without a delivery guarantee

UDP adds source and destination ports, a length field and a checksum. Each UDP send corresponds to a datagram/message boundary at the receiving API, subject to size limits and truncation if the read buffer is insufficient.

UDP does not supply TCP-like ordered reliable delivery, retransmission or congestion control on behalf of the application. That makes it useful where low-level applications want control over timing and recovery or where application-level reliability is built separately.

Applications include classic DNS queries, real-time media and QUIC's UDP substrate. **UDP does not guarantee low latency**: packets still encounter physical propagation, congestion, queues, system scheduling and losses.

#### Example: a UDP receiver

```python
import socket

with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as sock:
    sock.bind(("127.0.0.1", 9999))
    data, address = sock.recvfrom(4096)
    print(f"Received from {address}: {data!r}")
```

Client:

```python
import socket

with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as sock:
    sock.sendto(b"one complete datagram", ("127.0.0.1", 9999))
```

A successful send says the local network stack accepted the datagram; it does not prove a remote application received it.

### 3.3 TCP: converting unreliable packets into a reliable byte stream

TCP's central service is an **ordered, reliable byte stream** between connection endpoints for as long as the connection remains viable. It detects missing data, retransmits as appropriate, reorders received bytes and avoids exposing duplicate bytes to the receiving application.

Why a *stream*? An application may write `b"ABC"` and then `b"DEF"`, but the receiver can observe `b"AB"`, then `b"CDEF"`, or all six bytes in one read. TCP preserves byte order, not your `send()` boundaries.

#### Sequence numbers

TCP counts positions in its byte stream. If a sender transmits bytes starting at sequence number 1000, and the receiver has received the contiguous bytes through 1499, an acknowledgment can indicate that the next expected byte is 1500.

Sequence numbers allow TCP to reconstruct correct order and identify duplicate or missing portions. The actual sequence-number space wraps and includes additional details for SYN/FIN.

#### Acknowledgments and retransmission

If acknowledgment evidence indicates bytes have not been delivered, a TCP sender retransmits according to its loss-detection and recovery algorithms. These include timeouts and modern selective acknowledgment-based mechanisms. The old shorthand 'three duplicate ACKs triggers retransmit' is a useful historical idea, not a complete description of every contemporary implementation.

**Important:** The receiver's TCP acknowledgment does not certify that the HTTP application read the bytes, validated a transaction or committed data to a database.

#### The three-way handshake

```text
CLIENT                                     SERVER
  |                                           |
  |---------------- SYN --------------------->|
  |<------------- SYN + ACK ------------------|
  |---------------- ACK --------------------->|
  |                                           |
               TCP connection established
```

The peers agree on initial sequence-number state and establish the connection. A fresh TCP handshake generally costs around one **round trip time (RTT)** before an ordinary application sends data, although protocols and TCP features can modify the timeline.

#### Flow control versus congestion control

These are distinct and often confused:

| Mechanism | Problem | Signal/constraint | Who it protects |
|---|---|---|---|
| Flow control | Receiver can't consume incoming bytes quickly enough | Advertised receive window | Receiving endpoint/buffers |
| Congestion control | Network path cannot sustain sending rate | Congestion signals, pacing and sender algorithms | Network path and competing traffic |

Example: The receiver may have plenty of buffer space while an intermediate router is overloaded. Flow control alone doesn't protect that router. Conversely, an uncongested network does not mean the application receiver can read infinitely fast.

TCP sender behavior is governed by several constraints, including a receive window and congestion-control state. Different algorithms (for instance CUBIC or BBR) estimate usable capacity differently; 'additive increase / multiplicative decrease' describes classic mechanisms, not every implementation.

#### Why TCP cannot promise completion after all failures

TCP can attempt reliable delivery but cannot force the network to become operational. Connections can break; timeouts can expire; either endpoint can crash. A reliable transport means the service reconstructs the ordered stream while the connection operates—it does not guarantee that every send eventually succeeds no matter what happens.

If a client sends `POST /payments` and times out, it may be impossible to tell from the timeout alone whether the server:

1. Never saw the request.
2. Saw it but didn't act.
3. Committed the payment and lost the response.

The appropriate application solution often involves **idempotency keys**, durable state, well-defined retries and reconciliation—not simply extending the socket timeout.

### 3.4 TCP is a stream: framing messages yourself

Imagine writing:

```python
sock.sendall(b"HELLO")
sock.sendall(b"WORLD")
```

The receiver must **not** assume that two `recv()` calls yield `HELLO` and `WORLD` separately.

For custom protocols, one common approach is length-prefix framing:

```text
[4-byte unsigned length][exactly N bytes of payload]
```

Example:

```python
import struct

payload = b'{"event":"created"}'
frame = struct.pack("!I", len(payload)) + payload
```

The `!I` format encodes a network-order, unsigned 32-bit length. The receiver first reads exactly four bytes, decodes the length, validates it against a maximum size, then reads exactly that number of payload bytes.

**Security note:** Never accept an arbitrary length from an untrusted peer and allocate that much memory without a hard cap. Framing is part of resource and DoS protection.

#### The `recv` trap

```python
chunk = sock.recv(4096)
```

This can return fewer than 4096 bytes. A `b""` result from a blocking TCP socket indicates orderly end-of-stream (subject to socket mode and usage). A send can also accept fewer bytes than requested when calling low-level `send`; `sendall` loops to send the full buffer or raises if unsuccessful.

**Reasoning rule:** `recv(n)` asks for *up to* `n` bytes, not necessarily *exactly* `n`.

### 3.5 TCP close and operational states

TCP supports graceful closing using FIN and abrupt termination using RST. Each direction of the connection can close independently.

Two diagnostic states:

- **CLOSE_WAIT:** The local endpoint received a FIN from the peer, but the local application has not yet fully closed its side. Large persistent counts commonly suggest an application/resource-lifecycle problem.
- **TIME_WAIT:** One endpoint retains connection state for a period after close, helping handle delayed duplicates and connection teardown. TIME_WAIT is expected and is not inherently a leak.

A service exhibiting thousands of CLOSE_WAIT sockets deserves investigation into resource management. A host with TIME_WAIT entries may simply have high connection churn; diagnose the actual constraints before changing kernel settings.

### 3.6 What rides on top: HTTP/1.1, HTTP/2, HTTP/3

An HTTP request means something: method, target, headers, and possibly a body. TCP doesn't know that `POST /orders` is a request or that a `201` response means a resource was created. Those meanings belong to HTTP and to the application built on it.

The full HTTP session is `tooling/02_http.md`. For this foundation, understand how HTTP depends on reliable transport, framing, and security.

- **HTTP/1.1:** Textual message syntax; request/response framing via protocol rules; persistent connections possible.
- **HTTP/2:** Binary framing and multiplexed logical streams over one TCP connection; TCP packet loss can still block the whole ordered byte stream beneath them.
- **HTTP/3:** HTTP semantics over QUIC, which runs over UDP and has stream-level delivery ordering, integrated TLS-based security, and transport features including connection migration.

### 3.7 Why QUIC was designed

Multiplexing several HTTP/2 streams over one TCP connection can still incur **transport-level head-of-line blocking**: when a TCP segment is missing, the application cannot receive later bytes in order even if they belong to an unrelated HTTP/2 stream.

QUIC enables independent stream delivery ordering so packet loss affecting one stream need not block delivering bytes already available for a different stream. QUIC still has connection-wide congestion control, packet-level effects and shared bottlenecks; the improvement does **not** mean every stream is immune to all delays.

QUIC uses UDP as a substrate but implements its own reliability, loss recovery, flow control, congestion control and encryption mechanisms. It is *not* just an unreliable UDP version of HTTP.

See [RFC 9000: QUIC transport](https://www.rfc-editor.org/rfc/rfc9000).

### 3.8 The section in one minute

> 📌 This is the compressed version — the form you will use in an interview. Every phrase in it was explained above; if one doesn't unpack for you, go back to it.

IP delivers to a *host*; transport delivers to a *process*, via **ports** — 16-bit numbers naming endpoints (80 HTTP, 443 HTTPS, 5432 Postgres). A communication endpoint (address + port), exposed to your program as a file descriptor, is a **socket** — the point where networking meets Foundations 1's process model.

**UDP** adds only ports and a checksum to IP: unreliable, unordered, connectionless — but message boundaries are preserved and there's no connection state. Right when you can tolerate loss and crave latency (DNS queries, telemetry, media) or when you're building your own reliability (QUIC).

**TCP** builds, on top of lossy IP, the service everything above assumes: a **reliable, ordered, duplicate-free byte stream** between two processes. The mechanisms, each answering one line of IP's failure list:

- **Sequence numbers** order bytes and detect duplicates (reordering, duplication → solved).
- **Acknowledgments + retransmission** recover losses: unacked data is resent when a timeout or the ACK pattern (duplicate/selective ACKs) says it was lost (loss → solved).
- **The three-way handshake** (SYN, SYN-ACK, ACK) establishes the connection and initial sequence numbers; teardown uses FIN exchanges — with the states (TIME_WAIT, CLOSE_WAIT) whose production meanings the tooling track reads like tea leaves.
- **Flow control:** the receiver advertises how much buffer it has (the *receive window*); the sender never exceeds it. This is per-connection **backpressure** — protecting the *receiver*.
- **Congestion control:** the sender probes the *network's* capacity (slow start, then additive-increase/multiplicative-decrease on loss signals), protecting the *shared* network. Flow control protects the peer; congestion control protects everyone else — an interview-favorite distinction.

**The two limits of TCP's promise** (both re-taught by the tooling track, both worth knowing from first principles): it guarantees delivery *to the receiving kernel's buffer*, not that the application processed anything — application-level acknowledgment is a separate design problem (the payments consequence); and it preserves **no message boundaries** — you send bytes, and "messages" require framing you build yourself (length prefixes) or inherit (HTTP, WebSockets).

**QUIC** (under HTTP/3): reimplements reliability per-stream over UDP, so a lost packet doesn't block the *other* streams' data — removing TCP's head-of-line blocking, though congestion control is still per connection — and folds the TLS handshake in. Know it as "TCP's lessons, redesigned with 40 years of hindsight."

---

## 4. Names: DNS

### 4.1 Why IP addresses are not enough

A human wants to contact `api.example.com`, not memorize a changing IP address. An organization wants to move workloads between servers or regions without changing every client. **DNS (Domain Name System)** is a distributed naming system that maps names to records, including address records.

Names don't always map directly to one machine. A DNS answer can contain multiple addresses, point to an alias or change over time; load balancers, CDNs and proxies complicate the relationship further.

### 4.2 Recursive resolution, step by step

A simplified cold-cache lookup:

```text
application        recursive resolver        root        .com TLD      authoritative
    │  api.example.com?  │                     │             │               │
    ├───────────────────▶│  where is .com?     │             │               │
    │                    ├────────────────────▶│             │               │
    │                    │◀── ask the TLD ─────┤             │               │
    │                    │  where is example.com?            │               │
    │                    ├──────────────────────────────────▶│               │
    │                    │◀── ask its authoritative server ──┤               │
    │                    │  api.example.com A/AAAA?          │               │
    │                    ├──────────────────────────────────────────────────▶│
    │                    │◀────────── the records, with a TTL ───────────────┤
    │◀── the address ────┤             │             │               │
```

**Important:** The client typically asks a configured **recursive resolver**, and that resolver performs iterative lookups if its cache lacks the answer. Your operating system or browser may cache results or use other resolution mechanisms. The full recursive walk doesn't happen on every request.

The root and TLD stages primarily provide **delegation**, rather than directly finding the final server address.

### 4.3 Record types and why they exist

| Record | Meaning | Common use |
|---|---|---|
| `A` | IPv4 address | Web/API endpoints |
| `AAAA` | IPv6 address | IPv6-enabled endpoints |
| `CNAME` | Alias to a canonical name | Indirection, infrastructure providers |
| `MX` | Mail exchange | Email routing |
| `TXT` | Text values | Domain ownership, SPF/DKIM-related policy/data |
| `NS` | Name-server delegation | Domain authority |
| `SOA` | Zone authority metadata | Zone management and negative caching |
| `SRV` | Service location | Certain service-discovery protocols |

DNS also has **negative caching**: a response saying a name does not exist can itself be cached under relevant rules. That matters during deployments where a name was just created.

### 4.4 TTL is about cache lifetime, not application health

Records have **time-to-live (TTL)** values that guide cache retention. Lower TTLs can permit quicker propagation of changed answers after caches expire, but do not guarantee instantaneous failover. Resolver policies, client caching, already-open connections, DNS propagation mechanics and application behavior affect the outcome.

A service may switch its A record from region A to region B, but existing TCP connections to region A do not automatically teleport to B.

**Design insight:** DNS-based traffic steering is useful but coarse. For low-latency or very fast failover, you may need health-aware load balancing, connection-level failover and application retries in addition to DNS.

### 4.5 DNS itself can use multiple transports

Classic DNS commonly uses UDP for queries, with TCP available and necessary for some cases. Modern deployments also support DNS over TLS and DNS over HTTPS. DNS resolution is therefore not synonymous with a single UDP packet.

### 4.6 Python experiment: inspect resolution

```python
import socket

for family, socktype, proto, canonname, sockaddr in socket.getaddrinfo(
    "example.com", 443, type=socket.SOCK_STREAM
):
    print(family, sockaddr)
```

This uses the platform's name-resolution facilities and can return multiple IPv4/IPv6 candidates. That doesn't mean each address is equally reachable or will be chosen; clients often implement address-family and connection-attempt strategies.

Terminal diagnostics (availability depends on OS/tools):

```bash
nslookup example.com
# Or, where available:
dig example.com A
dig example.com AAAA
```

**Think:** If DNS resolves quickly but TLS fails with a certificate-name error, is DNS necessarily wrong? No. The connection may have reached a server whose presented certificate does not authenticate the requested hostname. Investigate the whole configuration, not just the resolution result.

### 4.7 The section in one minute

> 📌 This is the compressed version — the form you will use in an interview. Every phrase in it was explained above; if one doesn't unpack for you, go back to it.

Humans use names; packets need addresses. **DNS** is the internet's distributed, hierarchical, aggressively cached name database. Resolution of `api.example.com`: your resolver asks a root server (→ "ask .com"), the .com TLD server (→ "ask example.com's authoritative server"), then the authoritative server (→ the record). Every answer carries a **TTL** and is cached at every level — resolver, OS, browser.

Record types to know: **A/AAAA** (name → IPv4/IPv6), **CNAME** (alias to another name), **MX** (mail), **TXT** (free text — where domain-verification and email-security records live), **NS** (delegation). Operational consequences: DNS is a *load-balancing and failover lever* (return different addresses per query or per health state) but a slow one — caches honor old TTLs, so failover is at best as fast as the TTL chosen earlier — and often slower, because some clients ignore TTLs and open connections don't move. Low TTL = fast failover, more query load; the trade-off is standard interview material.

---

## 5. Sockets in practice: what your code actually does

A **socket** is an OS-supported communication endpoint represented by an object in Python and commonly backed by a file descriptor or analogous system handle.

This connects directly to Foundations 1: the socket is a resource associated with the process; Python's socket methods trigger OS behavior; reads may block a thread; readiness APIs can integrate many sockets into one event loop.

### 5.1 A minimal TCP echo server

```python
# echo_server.py
import socket

HOST, PORT = "127.0.0.1", 8765

with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as server:
    server.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    server.bind((HOST, PORT))
    server.listen()
    print(f"Listening on {HOST}:{PORT}")

    conn, addr = server.accept()  # new connected socket
    with conn:
        print("Client:", addr)
        while True:
            data = conn.recv(4096)
            if not data:
                break
            conn.sendall(data)
```

Client:

```python
# echo_client.py
import socket

with socket.create_connection(("127.0.0.1", 8765), timeout=3) as sock:
    sock.sendall(b"hello networking")
    sock.shutdown(socket.SHUT_WR)  # signal no more outbound bytes
    pieces = []
    while chunk := sock.recv(4096):
        pieces.append(chunk)
    print(b"".join(pieces))
```

**What each call means:**

- `socket()` asks for a TCP endpoint.
- `bind()` assigns a local address/port to the listening socket.
- `listen()` prepares to accept incoming connections.
- `accept()` returns a **new socket** for a particular connection; the original listening socket remains available for new clients.
- `connect()` initiates a connection from the client.
- `recv()` and `sendall()` exchange stream bytes.
- `shutdown(SHUT_WR)` indicates this side will send no more data but may continue receiving.
- `close()` releases a handle; actual kernel teardown depends on state and references.

This example handles one client at a time. Production servers normally coordinate concurrency, resource limits, cancellation and graceful shutdown.

### 5.2 The TCP connection four-tuple

A TCP connection in the usual discussion is identified by:

```text
(source IP, source port, destination IP, destination port)
```

The protocol is also relevant when distinguishing endpoints across different transport protocols and address families. A server can accept connections on port 443 from many clients because each has a different endpoint tuple.

**Important nuance:** Port exhaustion is not exclusively a client problem. Outbound connection churn, NAT mappings, local binding and proxy/load-balancer architectures can all hit ephemeral port or connection-tracking constraints. Connection reuse often helps, but the right mitigation depends on where exhaustion occurs.

### 5.3 Blocking I/O versus readiness-driven I/O

Blocking `recv()` waits until data is available, the peer closes, an error occurs or a timeout intervenes. In a thread-per-connection architecture, this can tie up many threads when clients are mostly idle.

Operating systems expose readiness facilities such as Linux `epoll`, BSD/macOS `kqueue`, or other platform-specific APIs. Python's `selectors` module abstracts some of this; `asyncio` uses event-loop machinery to organize concurrent operations.

Readiness means an operation may be able to proceed **without blocking now**; it does not by itself promise that the complete application message has arrived.

#### Senior-level question

Why can an asyncio server support thousands of mostly idle connections but still become unresponsive if one coroutine calls a slow synchronous database client? Because the blocking call occupies the event-loop thread; the event loop cannot schedule other coroutines until control returns.

### 5.4 The section in one minute

> 📌 This is the compressed version — the form you will use in an interview. Every phrase in it was explained above; if one doesn't unpack for you, go back to it.

The server ritual: create socket → `bind` to address:port → `listen` → `accept` (returns a *new* socket per client) → read/write → close. The client: create → `connect` → read/write → close. Two facts with system-design consequences:

1. **A connection is identified by the 4-tuple** (src IP, src port, dst IP, dst port). A server on one port serves millions of connections — each distinguished by the client side of the tuple. Port exhaustion hits whoever *opens* connections — a client, or a proxy/NAT acting as one — because each needs an ephemeral port. Connection churn (no pooling) exhausts them; the first fix is reuse, not kernel tuning.
2. **Reads and writes blockingly wait by default.** One thread per waiting connection is the naive model; readiness APIs (`epoll`) let one thread wait on thousands of sockets — the substrate of the event loop from Foundations 1 §5 and Week 2's asyncio.

**Connection cost accounting** (memorize the shape, not exact numbers): a fresh HTTPS request pays DNS (cached: ~0) + TCP handshake (1 RTT) + TLS handshake (1 RTT in 1.3) + request/response (1 RTT). At 80 ms cross-region RTT that's ~240 ms before any work happens — *the* argument for connection pooling and keep-alive everywhere, and a number you can derive live in a design interview.

---

## 6. Security infrastructure: TLS in one pass

### 6.1 What's wrong with plain TCP?

TCP primarily solves reliable ordered transport, not secrecy or identity. Without an additional protection layer, an attacker positioned to observe or modify traffic on the path may learn application payloads or tamper with them.

The application needs three broad properties:

- **Confidentiality:** unauthorized observers cannot practically read the protected data.
- **Integrity:** undetected changes to protected records are prevented with cryptographic authentication.
- **Peer authentication:** the client can validate the identity it intended to contact (subject to the trust system and correct configuration).

TLS is designed to supply these properties for application protocols. With HTTPS, TLS protects HTTP traffic, but does **not** fix a server's authorization bugs, malicious input handling or database errors.

### 6.2 Why symmetric and asymmetric cryptography both appear

Symmetric cryptography uses shared secret keys and is efficient for bulk data encryption. Asymmetric cryptography and digital signatures support secure authentication and key-agreement constructions.

The simplified TLS 1.3 story:

1. Client and server exchange handshake messages, including supported algorithms and key shares.
2. The server presents authentication credentials, commonly a certificate chain.
3. The client validates trust, hostname and other certificate constraints.
4. Ephemeral key agreement derives secrets used to protect the session.
5. Application data is protected with authenticated encryption, such as AES-GCM or ChaCha20-Poly1305.

**Clarification:** The certificate is not simply 'the public key signed by the CA.' An X.509 certificate includes a subject/public key, identity claims, validity details and extensions within a signed structure; correct validation also involves the chain and name constraints. TLS 1.3 generally uses ephemeral key agreement for standard full handshakes, while PSK-only modes and 0-RTT introduce different forward-secrecy properties.

### 6.3 What a certificate actually proves

Suppose you connect to `api.example.com`.

The client evaluates whether the server's certificate is valid for that hostname, signed through a trusted chain, within applicable validity conditions, and otherwise acceptable under configured verification policy.

**A certificate doesn't prove that the server is benevolent or its code is correct.** It helps authenticate that the peer controls credentials accepted for the particular identity under the client trust model.

**Never solve a production certificate problem by globally disabling verification.** That removes a core security boundary. Correct the certificate, server name, chain, trust roots or deployment configuration.

### 6.4 Forward secrecy

A good key-agreement design aims to ensure that obtaining a server's long-term private key later doesn't let an attacker decrypt previously recorded sessions. This is **forward secrecy** under appropriate assumptions. It doesn't protect a session if its ephemeral secrets or endpoint are compromised while the session is live.

### 6.5 TLS 1.3 handshake and 0-RTT nuances

A fresh full TLS 1.3 handshake typically requires **one RTT** after the underlying TCP connection is available before the client can safely rely on the full established security context and ordinary request/response flow. Precise timing depends on message scheduling and the client/server implementation.

TLS 1.3 session resumption and **0-RTT early data** can reduce delay, but 0-RTT requests have weaker replay protections and lack some forward-secrecy properties. Replay-sensitive operations such as creating a payment should not be naively performed through replayable early data.

The updated TLS 1.3 specification, [RFC 9846](https://www.rfc-editor.org/rfc/rfc9846), and the earlier [RFC 8446](https://www.rfc-editor.org/rfc/rfc8446) explain these details.

### 6.6 Testing the TLS connection

```python
import socket
import ssl

context = ssl.create_default_context()
with socket.create_connection(("example.com", 443), timeout=5) as raw:
    with context.wrap_socket(raw, server_hostname="example.com") as secure:
        print("TLS:", secure.version())
        print("Cipher:", secure.cipher())
        print("Peer:", secure.getpeercert().get("subject"))
```

This example requires network access and a valid certificate. `create_default_context()` enables appropriate verification defaults, and `server_hostname` enables hostname checking/SNI usage as supported.

### 6.7 The section in one minute

> 📌 This is the compressed version — the form you will use in an interview. Every phrase in it was explained above; if one doesn't unpack for you, go back to it.

**TLS** upgrades a byte stream with three guarantees: **confidentiality** (eavesdroppers see noise), **integrity** (tampering is detected), **authentication** (you're talking to who the certificate says). Mechanism in four sentences: the server presents a **certificate** — its public key signed by a **certificate authority** your system already trusts (a chain of signatures ending at a root store). The parties use asymmetric cryptography to agree on ephemeral session keys (**forward secrecy**: today's traffic stays safe even if the server's long-term key leaks later — TLS 1.3 made ephemeral exchange mandatory). Bulk data then flows under fast symmetric authenticated encryption (AES-GCM). Certificates expire and name specific hosts, which is why "certificate validation errors" are usually deployment problems, not attacks — and why *disabling* validation is never the fix.

The tooling track's TLS chapter deepens this; Week 7 builds the applied-crypto rules on it. From this chapter keep the architecture: **asymmetric to establish trust, symmetric for bulk, certificates to distribute trust.**

---

## 7. Latency, bandwidth, and the numbers that design systems

### 7.1 Latency isn't bandwidth

**Latency** is delay until a response or unit of work progresses. **Bandwidth** is the rate of data transfer over time. A high-bandwidth network can still have high propagation latency.

A first-order approximation for one request or transfer is:

```text
T ≈ (round trips × RTT) + (data size ÷ effective throughput) + processing time
```

Real performance also includes queueing, congestion, slow starts, protocol overhead, disk I/O, connection establishment and parallel transfers.

### 7.2 Physical distance imposes a lower bound

Light travels slower in fiber than in vacuum, roughly around 200,000 km/s in many fibers. A 100 km **one-way** fiber path therefore has an ideal propagation time of about 0.5 ms, implying around 1 ms round-trip for an ideal 100 km one-way route. Real paths are longer and have additional delays.

You cannot eliminate the propagation lower bound by choosing a faster Python library. You can change *where* computation happens and how many sequential round trips it requires.

### 7.3 RTT accounting for a new HTTPS connection

For a simplified fresh HTTP/1.1 + TCP + TLS 1.3 connection without resumption or reuse:

- DNS: variable, perhaps cached.
- TCP handshake: approximately 1 RTT.
- TLS 1.3 full handshake: approximately 1 RTT.
- HTTP request reaches server and response returns: roughly 1 RTT plus processing and transmission, as a first approximation.

If the network RTT is 80 ms, the simplified non-DNS, no-processing cost is near **3 × 80 = 240 ms**. This is a teaching approximation, not a universal measurement of time-to-first-byte: implementations can overlap work, reuse connections, send data at different handshake stages or use QUIC.

The design consequence remains correct: avoid unnecessary connection setup and sequential remote round trips.

### 7.4 Bandwidth-delay product

A subtle but useful engineering concept is the **bandwidth-delay product (BDP)**: the amount of data that can be in flight while the network waits for an acknowledgment.

`BDP = bandwidth × RTT`

For a 100 Mbps path and 100 ms RTT:

`100,000,000 bits/s × 0.1 s = 10,000,000 bits`

That's approximately **1.25 MB** in flight. To approach the path's capacity, transport windows and congestion behavior need to permit enough in-flight data. A large bandwidth number alone does not guarantee high throughput on long-RTT paths.

### 7.5 An N+1 network-call example

Suppose one backend request must fetch 100 user records from another service:

```python
for user_id in user_ids:
    remote_api.get_user(user_id)  # one call at a time
```

If each sequential call takes 80 ms, the network waiting alone can approach 8 seconds, ignoring processing. Batching, concurrency with limits, caching, or moving work closer to the data can reduce latency dramatically.

But there are tradeoffs: excessive concurrency can overload the remote service; larger batches may increase payload sizes and memory usage; caching introduces consistency and invalidation concerns.

### 7.6 CDNs and locality

A **Content Delivery Network (CDN)** places cacheable content near clients, reducing the geographical path for many requests. It improves latency and can reduce origin load. It does not automatically make every dynamic authenticated request cacheable, and caching policies must respect sensitive content.

### 7.7 The section in one minute

> 📌 This is the compressed version — the form you will use in an interview. Every phrase in it was explained above; if one doesn't unpack for you, go back to it.

**Latency** — time for data to make the trip (physics-bound: ~1 ms per 100 km of fiber, round-trip; cross-region 80–150 ms is *not negotiable by engineering*). **Bandwidth** — volume per time (negotiable: buy more). They compose into the transfer time of anything: `latency + size/bandwidth`. Small payloads are latency-dominated (RTTs rule — batch and pipeline); large payloads are bandwidth-dominated (compress, parallelize, move less).

This pair explains, in one breath each: why chatty APIs die cross-region (RTT × round trips), why CDNs exist (move content near users — cut latency by cutting distance), why batch endpoints and N+1 query elimination matter (round trips), and why Week 7's estimation card carries the latency ladder as a *design* tool, not trivia.

---

## 8. Putting it together: one payment API call

### 8.1 Why retries are hard regardless of transport

Even with HTTPS and reliable TCP/QUIC, an application can face an ambiguous outcome:

```text
Client                      Payment service
  | POST /charge (key=K)             |
  |--------------------------------->|
  |                                  | writes charge
  |                                  | commits database
  |  <--- response packet lost ---   |
  |                                  |
  | timeout                          |
```

If the client retries without a stable identity for the intended operation, it may create a duplicate charge.

A common design is an **idempotency key**:

1. The client generates a stable unique key for one intended logical operation.
2. The server atomically records and checks the key alongside the operation.
3. Repeated attempts with the same key return the prior result or a clearly specified in-progress/conflict response.
4. The system defines retention duration, payload consistency and race behavior.

This is an application-level guarantee. TCP retransmission doesn't replace it.

### 8.2 The same call, layer by layer

Imagine a Python service processing an order:

```python
response = session.post(
    "https://payments.example.com/charge",
    json={"order_id": "ord-123", "amount_minor_units": 2500, "currency": "USD"},
    headers={"Idempotency-Key": "logical-payment-123"},
    timeout=(3, 5),
)
```

This example is illustrative: the header name/semantics depend on the payment API, and the tuple timeout means library-specific connect/read settings, **not** a universal 8-second total deadline.

**Representation (Foundations 2):** The payload is serialized into JSON bytes. Monetary amounts use integer minor units instead of unsafe binary-float currency arithmetic.

**DNS layer:** The hostname is translated to address candidates, possibly from cache.

**Transport:** An existing pooled TCP connection might be used. Otherwise, the client opens one, establishing a new ephemeral local port and a connection endpoint tuple.

**TLS:** The client validates the peer's identity and negotiates encryption. This prevents easy interception/tampering on the path but does not validate payment business logic.

**HTTP:** A structured request is sent. A load balancer may route it to a Python worker. The worker validates it and records the operation.

**Persistence and concurrency (Foundations 1):** The payment service must coordinate competing requests, persist the operation atomically and preserve idempotency state.

**Failure:** If the client times out after the server commits, a retry must not produce a second charge. The idempotency design—not TCP—is what protects that invariant.

**Senior-level conclusion:** Correctness crosses boundaries. A transport-layer success is not a business-level success, and a transport-layer failure is not a business-level rollback.

**When it breaks.** Two follow-ups live where you will use them: the symptom → layer → check table and the diagnostic command ladder are in `week3_infra/06_networks.md` §9; timeout budgets, deadlines and retry storms are in `tooling/11_scalability.md` §6b.

---

## 9. Labs

These experiments require only Python plus a terminal unless otherwise noted. Run servers on loopback (`127.0.0.1`) to avoid exposing demonstration services publicly.

### 9.1 Lab A: Observe TCP stream framing

1. Run the echo server from §5.1.
2. Have the client perform several `sendall()` calls with different short byte strings.
3. Change the receiver's `recv()` size from `4096` to `2`.
4. Explain why your received chunk boundaries differ from application send boundaries.
5. Implement a `recv_exact(sock, n)` helper and test it with a 4-byte length prefix.

Reference implementation:

```python
def recv_exact(sock, n):
    result = bytearray()
    while len(result) < n:
        chunk = sock.recv(n - len(result))
        if not chunk:
            raise EOFError("Connection closed before complete frame")
        result.extend(chunk)
    return bytes(result)
```

Extension: Reject messages above 1 MiB, apply a timeout, and discuss memory/DoS risks.

### 9.2 Lab B: Investigate DNS caching

Resolve the same hostname several times with `dig` or a comparable tool. Compare the reported TTL values and the resolver used. Remember that a TTL you observe is not necessarily the original authoritative TTL.

Questions: Why can a newly changed record continue resolving to its old address? Can a live TCP connection follow DNS changes without reconnecting?

### 9.3 Lab C: Inspect a TLS handshake

Use `openssl s_client -connect example.com:443 -servername example.com` on a system with OpenSSL. Inspect certificate subject alternative names, verification result, and negotiated protocol. Do not disable verification in application code.

Question: How is authentication of a hostname different from encrypting a channel?

### 9.4 Lab D: Estimate network performance

Calculate these values manually:

1. What is the ideal propagation RTT for a 2,000 km fiber path, ignoring route detours and equipment?
2. For RTT 120 ms, what is the approximate handshake+request lower-order cost for a fresh HTTP/1.1 over TCP/TLS 1.3 connection before server processing?
3. For 200 Mbps and 80 ms RTT, what is the bandwidth-delay product?
4. If 80 sequential requests each take 75 ms of remote latency, what latency is attributable to serial network waiting?

Answers: about 20 ms ideal RTT; about 360 ms; 16 Mb ≈ 2 MB; about 6 seconds. Actual results can be higher or lower depending on reuse and overlap.

### 9.5 Lab E: Simulate ambiguous payment outcomes

Design a small in-memory server model where the client sends `charge(order_id, key)`; the server commits a charge but you intentionally drop the response. Then retry. Implement a stable idempotency mapping and assert exactly one charge is created.

For production, explain why an in-memory dictionary is not enough if multiple workers or crashes are possible. What durable uniqueness and transaction guarantees are required?

---

## 10. Precision notes: the shortcut and the accurate version

| The shortcut | The accurate version |
|---|---|
| 'Routers only look at IP headers' | Basic IP forwarding primarily relies on IP routing fields, but real devices can inspect transport headers or higher-layer metadata for firewalls, NAT, load balancing and policy. |
| 'Large messages fragment because MTU is 1500 bytes' | TCP normally segments streams according to MSS/PMTU; IP fragmentation is a separate mechanism and is often avoided. |
| 'IP delivers to a host; port delivers to a process' | IP provides network-layer addressing; transport ports help demultiplex sockets/endpoints, not directly identify a PID. |
| 'UDP adds only ports and checksum' | UDP also includes length information and formally defined header/checksum rules; it preserves datagram boundaries but may lose or truncate data. |
| 'TCP guarantees delivery' | TCP provides reliable ordered stream behavior while the connection operates but cannot guarantee success under permanent failures, nor application processing. |
| 'Loss recovery is timeout or duplicate ACK' | Contemporary TCP uses more sophisticated loss detection, selective acknowledgments and recovery algorithms. |
| 'Port exhaustion is client-side' | Common for outbound connections, but source port, NAT/proxy, load-balancer and mapping exhaustion can occur in other roles. |
| 'DNS failover is bounded by TTL' | TTL matters greatly but client behavior, open connections, resolver policies, negative caching and implementation details prevent a universal bound. |
| 'TLS 1.3 uses ephemeral exchange in every mode' | Full handshakes commonly use ephemeral exchange; PSK-only and 0-RTT modes have distinct forward-secrecy/replay characteristics. |
| 'QUIC loss stalls only its own stream' | QUIC avoids TCP cross-stream head-of-line blocking, but connection-level congestion, shared lost packets and other constraints can affect multiple streams. |
| 'DNS + TCP 1 RTT + TLS 1 RTT + HTTP 1 RTT always' | Useful conceptual cost model for one fresh traditional HTTPS request, but connection reuse, resumption, HTTP/3, 0-RTT, proxies and overlap change timing. |

---

## 11. Self-check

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

### 11.1 Interview practice — answer aloud, then open

<details markdown="1"><summary><strong>Why is networking layered?</strong></summary>

Because link delivery, routing, transport guarantees and application semantics are distinct problems. Stable interfaces permit different protocols and implementations to evolve independently, with carefully bounded responsibilities.

</details>

<details markdown="1"><summary><strong>What does IP guarantee?</strong></summary>

Best-effort packet forwarding; it does not guarantee delivery, ordering, deduplication or bounded delay. Other protocols address additional needs.

</details>

<details markdown="1"><summary><strong>What is the difference between a MAC address and an IP address?</strong></summary>

A MAC address commonly identifies an endpoint at a local link-layer hop. An IP address supplies network-layer addressing for forwarding across networks. On a routed path, link-layer destination addresses change per hop while the destination IP generally remains directed toward the remote endpoint (subject to NAT and tunneling).

</details>

<details markdown="1"><summary><strong>TCP versus UDP?</strong></summary>

TCP provides an ordered reliable byte stream with flow and congestion control. UDP provides datagram boundaries and ports/checksum without the same built-in delivery/order guarantees. Higher protocols can add their own guarantees over UDP.

</details>

<details markdown="1"><summary><strong>What does a TCP ACK prove?</strong></summary>

That the peer's TCP stack acknowledges bytes at the transport layer—not necessarily that an application received, validated, persisted or acted on those bytes.

</details>

<details markdown="1"><summary><strong>Why can a single TCP `recv()` fail to return a whole message?</strong></summary>

Because TCP is a byte stream, not an application-message protocol. Message framing must be defined above TCP; reads may return partial data or multiple logical messages together.

</details>

<details markdown="1"><summary><strong>What is the difference between congestion and flow control?</strong></summary>

Congestion control manages the path's sustainable sending rate; flow control respects the receiver's capacity. They have distinct signals and constraints.

</details>

<details markdown="1"><summary><strong>What happens during DNS resolution?</strong></summary>

A client typically consults a recursive resolver; if needed the resolver discovers authoritative data through root and TLD delegations. Cached records and TTLs reduce work. DNS resolution does not certify the health of the application at the returned address.

</details>

<details markdown="1"><summary><strong>What does TLS provide, and what doesn't it provide?</strong></summary>

TLS protects data confidentiality/integrity and authenticates peers under a trust model. It does not validate application authorization, prevent duplicate payment execution or guarantee database transactions.

</details>

<details markdown="1"><summary><strong>Why doesn't HTTP/3 simply use TCP?</strong></summary>

QUIC provides independently ordered streams on top of UDP and avoids transport-level cross-stream head-of-line blocking that HTTP/2 over one TCP stream can experience. QUIC also integrates modern security and connection-management features.

</details>

<details markdown="1"><summary><strong>What is the practical meaning of TIME_WAIT and CLOSE_WAIT?</strong></summary>

TIME_WAIT is part of normal TCP teardown and can reveal connection churn. Persistent CLOSE_WAIT typically indicates the local application has not finished closing a connection after a peer FIN. Diagnose actual state before tuning.

</details>

<details markdown="1"><summary><strong>What happens when you type a URL and press Enter? (90-second senior answer)</strong></summary>

*The browser parses the URL and checks whether existing caches, proxies or connections can serve the request. If needed it resolves the hostname to addresses, commonly through a recursive DNS resolver. It then establishes or reuses the relevant transport—TCP for HTTP/1.1 or HTTP/2, QUIC over UDP for HTTP/3—and validates a secure connection using TLS. HTTP messages are serialized and sent through transport, IP routing and local link framing. A server, CDN, gateway or load balancer receives the request; the application processes it, possibly using databases or other services, and returns an HTTP response. At every step there are independent limits: DNS names don't guarantee health, TCP acknowledgments don't mean business commits, and TLS authenticates the channel rather than business logic. Caching, keep-alive, multiplexing, deadlines and request design reduce RTT cost; idempotency and transactions handle ambiguous outcomes.*

</details>

<details markdown="1"><summary><strong>Design question: an API intermittently takes 8 seconds</strong></summary>

Structure your investigation: instrument DNS, connect, TLS, request-send, first-byte, response-body and server processing times; inspect client pools, TCP retransmission/RTT, upstream timeouts, lock contention and dependent services. Compare affected versus unaffected requests. Don't assume 'network issue' without stage-specific evidence.

</details>

<details markdown="1"><summary><strong>Design question: multi-region payments</strong></summary>

Explain how cross-region RTT affects serialized calls, why connection pooling alone can't remove propagation delay, and why retries must cooperate with durable idempotency to avoid double charging. Identify appropriate places to make consistency-sensitive decisions close to authoritative state.

</details>

### 11.2 The interview answer

**Q: "What happens when you type a URL and press enter?"** *(the classic — answer in layers, 90 seconds)*
→ "DNS first: the browser resolves the name, usually from cache, otherwise recursively root → TLD → authoritative, each hop cached with a TTL. Then transport: a TCP three-way handshake with the server — or QUIC over UDP — then the TLS handshake: certificate chain validated against the trust store, ephemeral keys agreed, giving confidentiality, integrity, and server authentication. Then application: an HTTP request; the server — typically a load balancer routing to an app instance — returns a response that may come from a CDN or cache. The browser parses, then fetches subresources over the same kept-alive connection, which is the point of pooling: the handshakes cost two round trips before any byte of work, and at 100 ms cross-region RTT you feel every one. Each layer solved one problem and hid it from the next — that layering is the answer's real content."

### 11.3 Where this comes back

- **Concurrency / asyncio:** socket readiness, blocking calls, task scheduling and graceful shutdown.
- **Databases:** remote round trips, connection pools, timeout budgets, transaction ambiguity.
- **Distributed systems:** retries, idempotency, delivery semantics, partial failure, network partitions.
- **Cloud / Docker / Kubernetes:** network namespaces, service discovery, VPC routing, NAT, ingress, load balancers.
- **System design:** CDN placement, multi-region latency, TCP/QUIC tradeoffs, backpressure and capacity estimation.
- **Security:** TLS identity, certificate rotation, hostname validation, replay and application authorization.

> **Never infer a guarantee from the wrong layer.** A DNS answer doesn't guarantee reachability. A completed TCP handshake doesn't guarantee a valid certificate. A valid TLS session doesn't guarantee successful business logic. A TCP acknowledgment doesn't guarantee an application commit. A timeout doesn't prove an operation didn't happen. Robust systems explicitly define and verify these boundaries.

### 11.4 Going further (optional — the standards)

- [RFC 9293 — Transmission Control Protocol](https://www.rfc-editor.org/rfc/rfc9293)
- [RFC 9000 — QUIC: A UDP-Based Multiplexed and Secure Transport](https://www.rfc-editor.org/rfc/rfc9000)
- [RFC 9846 — The Transport Layer Security (TLS) Protocol Version 1.3](https://www.rfc-editor.org/rfc/rfc9846)
- [Python documentation — socket](https://docs.python.org/3/library/socket.html)
- [Python documentation — ssl](https://docs.python.org/3/library/ssl.html)
- [Python documentation — asyncio](https://docs.python.org/3/library/asyncio.html)
