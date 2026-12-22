# Days 1–2 — TCP, UDP, QUIC

> Week 3 Day 20 gave you the survey version. This is operating depth: the things that actually page you at 3am, and the questions a senior gets asked.

---

## 1. TCP — what it actually guarantees

**Reliable, ordered, error-checked, flow-controlled, congestion-controlled byte stream between two endpoints.**

### 🎯 The nuance that separates candidates

> "TCP guarantees that bytes you send arrive in order, without duplication or corruption, or the connection errors. **What it does not guarantee is that your application processed them.** A successful `send()` means the data reached the local kernel's send buffer — nothing more. The connection can die after that, and the peer's application may never read what its kernel already ACKed.
>
> **That's why application-level acknowledgement exists**, and why 'the TCP connection succeeded' is never sufficient for a payment. It's also why at-least-once messaging and idempotency keys exist — you cannot get end-to-end exactly-once from the transport layer, no matter how reliable it is."

**And the second nuance:** TCP is a **byte stream, not a message stream.** There are no message boundaries. One `send()` of 1000 bytes may arrive as three `recv()` calls; three `send()`s may arrive as one. **Framing is your problem** — length-prefix it, delimit it, or use a protocol that does it for you. This is the single most common bug in hand-rolled TCP protocols.

---

## 2. Connection lifecycle

### Three-way handshake

```
Client                          Server
  │──── SYN (seq=x) ──────────────▶│   "I want to connect, my seq starts at x"
  │◀─── SYN-ACK (seq=y, ack=x+1) ──│   "OK, mine starts at y, I got yours"
  │──── ACK (ack=y+1) ────────────▶│   "Got it"
  │═════ connection established ═══│
```

**Cost: one full round trip before any data flows.** Add TLS (Day 4) and it's 2–3 RTTs on a cold connection. **On a cross-continent link at 150ms RTT, that's ~450ms before the first byte of your request leaves.**

> 🎯 **"That's the entire reason connection pooling and keep-alive matter so much. A service making short-lived connections to a database or an internal API pays the handshake on every call. Pooling amortises it to zero. It's also why HTTP/1.1 made keep-alive the default and why HTTP/2 multiplexes over one connection."**

**SYN flood** is worth knowing: an attacker sends SYNs and never completes the handshake, exhausting the server's half-open connection table. Mitigation is **SYN cookies** — the server encodes state into the sequence number instead of allocating a table entry, so there's nothing to exhaust.

### Teardown and TIME_WAIT

```
  │──── FIN ──────▶│
  │◀─── ACK ───────│
  │◀─── FIN ───────│
  │──── ACK ──────▶│
  │  TIME_WAIT (2×MSL, typically 60s on Linux)
```

**The side that closes first enters TIME_WAIT** and holds the socket for ~60 seconds.

**Why it exists — two reasons, and knowing both is the good answer:**

1. **Absorb delayed duplicates.** A retransmitted segment from this connection could otherwise arrive during a *new* connection reusing the same 4-tuple and corrupt it.
2. **Guarantee the final ACK is delivered.** If it's lost, the peer retransmits its FIN and needs someone still listening.

**The operational problem:** a service making many short-lived *outbound* connections accumulates TIME_WAIT sockets and exhausts **ephemeral ports** (~28,000 by default on Linux, `net.ipv4.ip_local_port_range`).

> 🎯 **The senior answer:** "You see TIME_WAIT exhaustion on a service that opens a new connection per request to a downstream. **The fix is connection pooling and keep-alive, not kernel tuning.** People reach for `tcp_tw_reuse` or, worse, `tcp_tw_recycle` — which was removed from Linux in 4.12 because it breaks badly behind NAT. Tuning is treating the symptom; the design problem is that you're not reusing connections. That's the same conclusion as the PgBouncer discussion for Postgres."

```bash
ss -tan state time-wait | wc -l      # count them
ss -s                                 # socket summary
cat /proc/sys/net/ipv4/ip_local_port_range
```

### Socket states worth recognising in `ss`/`netstat`

`LISTEN` · `SYN_SENT` · `SYN_RECV` · `ESTABLISHED` · `FIN_WAIT_1/2` · `CLOSE_WAIT` · `TIME_WAIT` · `CLOSED`

> **`CLOSE_WAIT` piling up is a specific, diagnosable bug: the peer sent FIN and *your application never called `close()`.*** It's a file-descriptor leak. Growing `CLOSE_WAIT` means look at your code, not the network. **This is a great thing to know — it's a precise diagnosis most people can't make.**

---

## 3. Flow control vs congestion control — a classic interview distinction

| | **Flow control** | **Congestion control** |
|---|---|---|
| Protects | **The receiver** from being overwhelmed | **The network** from being overwhelmed |
| Mechanism | Receive window (`rwnd`), advertised in every ACK | Congestion window (`cwnd`), inferred from loss/delay |
| Signal | Explicit — the peer tells you | Implicit — you infer from packet loss or RTT increase |

**Effective window = min(rwnd, cwnd).**

**Congestion control algorithms:**

- **Slow start** — cwnd doubles each RTT until loss or a threshold. Exponential, despite the name.
- **Congestion avoidance** — additive increase, multiplicative decrease (AIMD).
- **CUBIC** — Linux default; window growth is a cubic function of time since last congestion event. Better on high bandwidth-delay-product links.
- **BBR** (Google) — models bottleneck bandwidth and RTT instead of treating loss as the congestion signal. **Much better on lossy links like mobile**, where loss ≠ congestion.

> "The reason BBR matters is that loss-based congestion control assumes packet loss means congestion. On a mobile or satellite link, loss often means radio interference — so CUBIC backs off when it shouldn't and you get terrible throughput. BBR measures the actual bottleneck bandwidth instead."

**Bandwidth-delay product** = bandwidth × RTT = the bytes in flight needed to saturate the link. If your window is smaller than the BDP, you're latency-bound regardless of available bandwidth. **A 1 Gbps link at 100ms RTT needs ~12.5 MB in flight** — which is why default buffer sizes throttle long-distance transfers.

**Nagle's algorithm** buffers small writes to avoid sending tiny packets. Combined with **delayed ACK** on the other side it produces a notorious ~40ms stall. `TCP_NODELAY` disables Nagle — **most RPC and interactive protocols set it**, and knowing that pairing is a good detail.

**TCP keepalive** (default ~2 hours on Linux) detects dead peers. Too slow for most applications — **application-level heartbeats are usually the right answer**, which is exactly what WebSocket ping/pong and MQTT keepalive are for.

---

## 4. UDP

**Connectionless, unreliable, unordered, no congestion control, 8-byte header.** You get: send a datagram, maybe it arrives, maybe out of order, maybe twice. **Message boundaries are preserved** — unlike TCP, one `sendto()` is one `recvfrom()`.

**No flow control either:** if the receiving application reads slower than datagrams arrive, its socket receive buffer (`SO_RCVBUF`) fills up and the kernel **silently drops** the rest — even on localhost, with no network involved. TCP in the same situation shrinks its advertised window and the *sender* blocks instead (§3). Drill D8.1 measures both.

**Where it wins:**

| Use | Why |
|---|---|
| **DNS** | Query + response fit in one datagram; retrying is cheaper than a handshake |
| **Video/voice (RTP)** | A retransmitted frame arrives too late to be useful — better to drop it |
| **Gaming** | Latest state matters; old state is worthless |
| **Metrics (StatsD)** | Losing a datapoint is acceptable; blocking the app is not |
| **QUIC / HTTP/3** | Builds its own reliability in userspace |

> 🎯 **"UDP when timeliness beats completeness. In voice, a retransmitted packet arrives after the moment it was needed — the receiver would rather conceal a 20ms gap than play audio late. And critically, **UDP has no congestion control**, so if you build something high-volume on it, you're responsible for not melting the network. That's a real obligation people forget."

---

## 5. QUIC and HTTP/3

**QUIC is a transport protocol built on UDP that provides TCP's guarantees plus TLS, implemented in userspace.** HTTP/3 is HTTP over QUIC.

**Why build on UDP?** Not because UDP is better — because **TCP is implemented in the kernel and in middleboxes everywhere, so it's effectively unevolvable.** UDP is a thin enough substrate to build on top of, in userspace, and ship changes at application release cadence.

**What QUIC fixes:**

| Problem | TCP | QUIC |
|---|---|---|
| **Head-of-line blocking** | One lost packet stalls *all* HTTP/2 streams on the connection | **Streams are independent** — loss affects only its own stream |
| **Handshake cost** | TCP handshake *then* TLS handshake (2–3 RTT) | **Combined: 1 RTT, or 0-RTT on resumption** |
| **Connection migration** | Connection is the 4-tuple; change networks and it dies | **Connection ID** survives IP change — WiFi→cellular without dropping |
| **Evolvability** | Kernel + middleboxes | Userspace |

> 🎯 **The head-of-line blocking answer — this gets asked, and the layered version is what impresses:**
>
> "Head-of-line blocking exists at three levels and they're distinct.
>
> **HTTP/1.1** blocked at the *request* level — one request at a time per connection, so browsers opened six connections as a workaround.
>
> **HTTP/2** fixed that with multiplexed streams over one connection — but it still blocks at the *TCP* level, because TCP guarantees in-order delivery of the whole byte stream. One lost packet and the kernel holds back *every* stream's data until it's retransmitted, even streams whose packets arrived fine. So HTTP/2 made things worse than HTTP/1.1 on lossy networks in some cases.
>
> **HTTP/3 over QUIC** fixes it properly, because QUIC understands streams natively — loss on stream 3 doesn't stall stream 7. That's the actual reason HTTP/3 exists; the handshake savings are secondary."

**0-RTT caveat worth naming:** 0-RTT resumption data is **replayable by an attacker**, so it must only carry idempotent requests. *"You don't put a POST in 0-RTT data."*

---

## 6. Lab — watch it happen

```bash
# 1. The handshake, on the wire
sudo tcpdump -i any -n 'tcp port 443 and (tcp[tcpflags] & (tcp-syn|tcp-ack) != 0)' -c 10 &
curl -sS https://example.com > /dev/null

# 2. Full connection lifecycle with timing breakdown
curl -w 'dns:%{time_namelookup} connect:%{time_connect} tls:%{time_appconnect} ttfb:%{time_starttransfer} total:%{time_total}\n' \
     -o /dev/null -s https://example.com
#    Run twice — the second is faster. Why? (connection reuse / TLS session resumption)

# 3. TIME_WAIT accumulation
ss -tan state time-wait | wc -l
for i in $(seq 1 200); do curl -s -o /dev/null http://example.com; done   # no reuse
ss -tan state time-wait | wc -l                                           # watch it climb

# 4. Socket states
ss -tan | awk '{print $1}' | sort | uniq -c | sort -rn

# 5. HTTP/2 vs HTTP/3
curl -sI --http2 https://cloudflare.com | head -1
curl -sI --http3 https://cloudflare.com | head -1     # needs a curl built with HTTP/3

# 6. Nagle: write a socket echo server, send many small writes with and without TCP_NODELAY
```

**Python socket exercise (do this — it makes framing concrete):**

```python
# Server: demonstrate that TCP has NO message boundaries
import socket
s = socket.socket(); s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
s.bind(("127.0.0.1", 9999)); s.listen()
conn, _ = s.accept()
while chunk := conn.recv(4096):
    print(f"recv {len(chunk)} bytes: {chunk[:40]!r}")   # NOT one-per-send

# Client: three sends
c = socket.create_connection(("127.0.0.1", 9999))
for msg in [b"hello", b"world", b"again"]:
    c.send(msg)          # may coalesce into ONE recv on the server
```
**Then fix it with length-prefix framing** — `struct.pack("!I", len(payload)) + payload` — and read exactly that many bytes. **That exercise is the whole lesson.**

---

## 7. 🎯 Interview answers

**Q: "What happens when I type a URL and press enter?"** — the classic. Structure it:
> "DNS resolution — browser cache, OS cache, `/etc/hosts`, then the recursive resolver, root, TLD, authoritative. Then a TCP handshake to the resolved IP, one round trip. Then TLS — in 1.3 that's another single round trip, or zero on resumption. Then the HTTP request; on HTTP/2 it's multiplexed over that one connection. The server responds, possibly from a CDN edge rather than origin. Then the browser parses HTML, discovers subresources, and fetches them — reusing the connection, which is why keep-alive matters. **The thing I'd emphasise is that most of the latency on a cold connection is round trips, not bandwidth — that's why CDNs and connection reuse dominate perceived performance.**"

**Q: "TCP vs UDP?"** → §4 + the "timeliness vs completeness" framing.

**Q: "What's TIME_WAIT and why do I care?"** → §2. Both reasons. And the fix is pooling, not tuning.

**Q: "Explain head-of-line blocking."** → §5. Three layers.

**Q: "Flow control vs congestion control?"** → §3. Receiver vs network; explicit vs inferred.

**Q: "Why do I see lots of CLOSE_WAIT?"** → Your application isn't calling `close()` after the peer sent FIN. An fd leak in your code, not a network problem.

---

## 8. Self-check

1. What does TCP guarantee — and what does it explicitly not?
2. Why is framing your problem in TCP but not UDP?
3. Draw the handshake. What does it cost, and why does that make pooling important?
4. Two reasons TIME_WAIT exists.
5. What's the correct fix for TIME_WAIT exhaustion, and why is kernel tuning the wrong instinct?
6. What does growing `CLOSE_WAIT` tell you specifically?
7. Flow vs congestion control — what does each protect, and how does each learn?
8. Why does BBR beat CUBIC on mobile links?
9. What is bandwidth-delay product and why does it matter over long distances?
10. What are Nagle and delayed ACK, and what happens when they interact?
11. Name three cases where UDP is correct.
12. Why is QUIC built on UDP rather than being a new transport?
13. Explain head-of-line blocking at three layers.
14. Why must 0-RTT data be idempotent?

**Tomorrow: HTTP — semantics, caching, and the version differences that actually matter.**
