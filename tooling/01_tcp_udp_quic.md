# Days 1–2 — TCP, UDP, QUIC

> Week 3 Day 20 gave you the survey version. This is operating depth: the things that actually page you at 3am, and the questions a senior gets asked.

**How to use this chapter.** Day 1 is §1–§3 (TCP). Day 2 is §4–§5 (UDP, QUIC) and the lab in §6. You need `foundations/03_networks_from_scratch.md` §3 and §5: what a port and a socket are, and why IP loses packets. Everything else is explained here.

**Words used on every page:**

- **RTT (round-trip time)**: the time for a small packet to reach the other machine and for the reply to come back. Inside one data centre it is below 1 ms. Between Zürich and the US east coast it is about 90 ms.
- **Segment**: one TCP packet, meaning a TCP header plus a piece of your data. On normal Ethernet it carries at most 1,460 bytes of data, or 1,448 when the common timestamp option is on.
- **Kernel**: the core of the operating system. TCP runs there. Your Python program only exchanges bytes with the kernel through a socket.
- **ACK (acknowledgement)**: the message "I have received your bytes up to here".

The packet traces in this chapter are real. They were recorded between two Linux network stacks with an artificial delay of about 40 ms in each direction, so one RTT is a little over 80 ms.

---

## 1. TCP — what it actually guarantees

**Reliable, ordered, error-checked, flow-controlled, congestion-controlled byte stream between two endpoints.**

### 1.1 The problem, and what each word means

IP delivers packets on a best-effort basis. A packet can be lost, arrive twice, or overtake another one. If a payment service had to handle this in every program, nobody would write network code. TCP (Transmission Control Protocol) solves it once, in the kernel:

| Word | What TCP does | How |
|---|---|---|
| Reliable | Lost bytes are sent again | Every byte has a number; the receiver ACKs; missing ACKs cause a retransmission |
| Ordered | Your program reads bytes in the order they were sent | The receiving kernel holds early bytes back until the gap is filled |
| Error-checked | Damaged segments are dropped, then sent again | A 16-bit checksum. It is weak; TLS adds a strong check (`tooling/03_tls.md` §1) |
| Flow-controlled | A fast sender cannot flood a slow receiver | The receiver announces its free buffer space (§3) |
| Congestion-controlled | Senders slow down when the network is full | Each sender estimates what the path can carry (§3) |
| Byte stream | There are no messages, only a sequence of bytes | See §1.3 |

TCP cannot repair a dead network. If ACKs stop coming, it retries with growing pauses and finally reports an error. On Linux, with data waiting to be acknowledged, this takes about 15 minutes by default. That is why applications set their own timeouts.

### 🎯 The nuance that separates candidates

> "TCP guarantees that bytes you send arrive in order, without duplication or corruption, or the connection errors. **What it does not guarantee is that your application processed them.** A successful `send()` means the data reached the local kernel's send buffer — nothing more. The connection can die after that, and the peer's application may never read what its kernel already ACKed.
>
> **That's why application-level acknowledgement exists**, and why 'the TCP connection succeeded' is never sufficient for a payment. It's also why at-least-once messaging and idempotency keys exist — you cannot get end-to-end exactly-once from the transport layer, no matter how reliable it is."

### 1.2 Why a successful `send()` proves so little

Your bytes pass through two kernels. A program can crash at any of the gaps between these steps:

```text
your program ──sendall()──▶ your kernel's ──network──▶ peer kernel's ──recv()──▶ peer program ──▶ database
                            send buffer                receive buffer
                  ▲                          ▲                         ▲                      ▲
           sendall() returns            peer kernel                program has           payment is
           at this point                sends the ACK              the bytes             really stored
```

`sendall()` returns at the first arrow. The TCP ACK is sent at the second. Neither says anything about the third and the fourth. This program shows the extreme case. The server accepts the connection in its kernel, but the server *program* never reads anything:

```python
import socket

server = socket.create_server(("127.0.0.1", 0))      # port 0: the OS picks a free port
client = socket.create_connection(server.getsockname())
client.sendall(b"CHARGE 1050 CHF")                    # returns without an error
print("sendall returned; the server program has not even called accept()")
server.close()                                        # the server process dies now
try:
    print("reply:", client.recv(100))
except ConnectionResetError as e:
    print("no reply:", e)
```

Output on Linux:

```text
sendall returned; the server program has not even called accept()
no reply: [Errno 104] Connection reset by peer
```

The client sent a charge, got no error from `sendall`, and nobody ever saw the charge. Now imagine the opposite: the server stored the charge and crashed before it replied. **The client sees exactly the same error.** So after a lost connection the client cannot know what happened.

The solution lives in the application, not in TCP:

1. The server replies only after the payment is committed. This reply is the **application-level acknowledgement**.
2. If no reply comes, the client sends the same request again. This is **at-least-once** delivery: the request may arrive more than once.
3. Each request carries an **idempotency key**, a unique ID chosen by the client. The server stores the key together with the result, so the second copy returns the stored result and does not charge again.

### 1.3 A stream has no messages: framing

**And the second nuance:** TCP is a **byte stream, not a message stream.** One `send()` of 1,000 bytes may arrive as three `recv()` calls; three `send()`s may arrive as one. The kernel cuts the stream into segments as it likes, and `recv(4096)` returns whatever is there, *up to* 4,096 bytes.

**Framing** means marking where one message ends and the next begins. You have three choices:

| Method | Example | Weak point |
|---|---|---|
| Length prefix | 4 bytes with the length, then the message | You must limit the length, or a client can ask you to reserve 4 GB |
| Delimiter | Each message ends with `\n`, as in Redis commands or JSON lines | The delimiter must not appear inside the message, or must be escaped |
| A protocol that does it for you | HTTP, WebSocket, gRPC | Some overhead, but almost always the right choice |

The bug is common because it hides in tests. On localhost, small messages usually arrive one per `recv()`. In production, under load, two arrive together or one arrives in two parts, and the parser fails once a day. **This is the single most common bug in hand-rolled TCP protocols.** You will produce it and fix it in lab exercise 1 (§6).

### 1.4 The section in one minute

TCP gives a reliable, ordered byte stream between two *kernels*. It does not tell you that the peer *program* read the bytes, and it has no message boundaries. So a payment needs an application-level reply plus an idempotency key for safe retries, and a custom protocol needs framing: a length prefix with a maximum, or a delimiter.

---

## 2. Connection lifecycle

Before two programs can exchange bytes, both kernels must agree that a connection exists and at which number each side starts counting. When they finish, both must agree that nothing more will come. The costs and the strange states you see in production come from these two moments.

### Three-way handshake

Each side counts its bytes with **sequence numbers**. The first number is random, not 0. A random start makes it hard for an attacker to inject forged segments, and it separates this connection from an older one. The handshake exchanges both starting numbers:

```text
Client                          Server
  │──── SYN (seq=x) ──────────────▶│   "I want to connect, my seq starts at x"
  │◀─── SYN-ACK (seq=y, ack=x+1) ──│   "OK, mine starts at y, I got yours"
  │──── ACK (ack=y+1) ────────────▶│   "Got it"
  │═════ connection established ═══│
```

SYN ("synchronise") and ACK are flags, single bits in the TCP header. An ACK number always means **"the next byte I expect"**. A SYN counts as one byte, so the answer to `seq=x` is `ack=x+1`.

Why three messages and not two? Both sides must know that their own starting number arrived. The client learns it from message 2. The server learns it only from message 3.

### 2.1 Reading a real connection in `tcpdump`

`tcpdump` prints the packets that pass a network interface. Here the client sends `CHARGE 1050\n` (12 bytes), the server answers `OK 42\n` (6 bytes), and the client closes. The first column is seconds since the start. The capture point was in the middle of the path, so a packet and its answer are half an RTT apart here, about 40 ms:

```text
0.000  client > server  [S]   seq 3939804881, win 64240, options [mss 1460,sackOK,wscale 7]
0.044  server > client  [S.]  seq 3645573117, ack 3939804882, win 65160, options [mss 1460,sackOK,wscale 7]
0.087  client > server  [.]   ack 1
0.087  client > server  [P.]  seq 1:13, ack 1, length 12
0.132  server > client  [.]   ack 13
0.132  server > client  [P.]  seq 1:7, ack 13, length 6
0.172  client > server  [.]   ack 7
0.172  client > server  [F.]  seq 13, ack 7
0.213  server > client  [F.]  seq 7, ack 14
0.258  client > server  [.]   ack 8
```

The letters in brackets are the flags: `S` = SYN, `F` = FIN ("I have finished sending"), `P` = PSH (push: give this to the application now), `R` = RST (reset: this connection is broken or unknown), and `.` = ACK.

Step by step:

1. **0.000 to 0.087: the handshake.** The client waits one full RTT before it may send anything. The options in the first two packets are settings: `mss 1460` is the largest piece of data per segment, `sackOK` allows selective ACKs (§3.3), and `wscale 7` means "multiply my window numbers by 2⁷ = 128" (§3.2).
2. **After the handshake, `tcpdump` shows relative numbers**, so both sides start at 1.
3. **`seq 1:13, length 12`**: bytes 1 to 12. The second number is the first byte *not* included. The server answers `ack 13`: "I have everything before 13".
4. **`ack 13` arrives before the reply `OK 42`.** The kernel sent the ACK. The program sent the reply. They are different things, exactly as in §1.2.
5. **The FINs.** A FIN also counts as one byte, so FIN 13 is answered by `ack 14`. Here the server's ACK and its own FIN travel in one packet, so closing took three packets instead of four.

### 2.2 What the handshake costs, and why pools exist

**Cost: one full round trip before any data flows.** TLS, which encrypts the connection, needs more: one RTT in version 1.3 and two in version 1.2 (`tooling/03_tls.md` §2). On a link with 150 ms RTT:

| Step | TLS 1.3 | TLS 1.2 |
|---|---|---|
| TCP handshake | 150 ms | 150 ms |
| TLS handshake | 150 ms | 300 ms |
| **Your request leaves after** | **300 ms** | **450 ms** |
| Request and reply | 150 ms | 150 ms |
| **First byte of the reply after** | **450 ms** | **600 ms** |

On an open connection the reply comes after 150 ms.

> 🎯 **"That's the entire reason connection pooling and keep-alive matter so much. A service making short-lived connections to a database or an internal API pays the handshake on every call. Pooling amortises it to nearly zero. It's also why HTTP/1.1 made keep-alive the default and why HTTP/2 multiplexes over one connection."**

**Keep-alive** (in HTTP) means that the connection stays open after a response, so the next request can use it. A **connection pool** is a set of open connections that a program lends to its tasks and takes back. In Python you get one by creating a single `requests.Session()` or `httpx.Client()` and reusing it. Calling `requests.get()` creates and closes a connection each time.

⚠️ A pool brings one new failure. The server, or a load balancer between you, closes a connection that was idle for, say, 60 seconds. At the same moment your client sends a request on it and receives a reset. The rule: **the client's idle timeout must be shorter than the server's.**

### 2.3 When the handshake fails

| What you see | What happened | Where to look |
|---|---|---|
| `ConnectionRefusedError`, at once | The machine answered the SYN with RST: no program listens on this port | Is the service running? Right port? Bound only to `127.0.0.1`? |
| Timeout while connecting | No answer at all. The kernel repeats the SYN after about 1 s, with growing pauses, for one to two minutes | A firewall, or a security group (AWS's firewall rules), drops packets; wrong address; host down |
| `ConnectionResetError` later | An existing connection received RST | The peer crashed, or a proxy dropped an idle connection |

**SYN flood** is worth knowing. A server must remember each connection that has sent a SYN but not the final ACK. This list has a limit. An attacker sends many SYNs with false source addresses and never completes the handshake, so the list fills and real clients are ignored. The mitigation is **SYN cookies**: when the list is full, the server stores nothing. It calculates its sequence number `y` from the addresses, the ports and a secret. A real client returns `y+1` in its ACK. The server repeats the calculation, sees that the number is right, and only then creates the connection. Linux has this on by default (`net.ipv4.tcp_syncookies = 1`) as a fallback for a full list.

### Teardown and TIME_WAIT

Each direction closes separately. Sending a FIN means "I will send no more", but the side that sent it can still receive. So a full close normally needs a FIN and an ACK in each direction:

```text
Client (closes first)            Server
  │──── FIN ──────────────────────▶│   client: FIN_WAIT_1
  │◀─── ACK ───────────────────────│   client: FIN_WAIT_2     server: CLOSE_WAIT
  │                                │   ... the server program finishes and calls close()
  │◀─── FIN ───────────────────────│   server: LAST_ACK
  │──── ACK ──────────────────────▶│   server: CLOSED
  │  TIME_WAIT (60 s on Linux)     │
```

**The side that closes first enters TIME_WAIT** and keeps the connection's entry for 60 seconds on Linux. The standard says 2 × MSL. MSL is the *maximum segment lifetime*, the longest time a packet is assumed to survive in the network. Your program has already closed the socket; only a small kernel entry remains.

**Why it exists — two reasons, and knowing both is the good answer:**

1. **Absorb delayed duplicates.** A connection is identified by its **4-tuple**: source IP, source port, destination IP, destination port. A late copy of a segment from this connection could otherwise arrive during a *new* connection with the same 4-tuple and be taken for its data.
2. **Guarantee the final ACK is delivered.** If the last ACK is lost, the peer sends its FIN again. Somebody must still be there to answer, or the peer gets a reset instead of a clean close.

### 2.4 When TIME_WAIT becomes a problem

For each outgoing connection the kernel picks a free local port, an **ephemeral port**. The default Linux range is 32768 to 60999, so there are 28,232. A port in TIME_WAIT cannot normally be used again **to the same destination address and port**. The arithmetic:

```text
28,232 ports ÷ 60 s in TIME_WAIT ≈ 470 new connections per second to one destination
```

Above that rate, `connect()` fails with `EADDRNOTAVAIL`, "Cannot assign requested address". A typical victim is a service, or a reverse proxy such as nginx, that opens a new connection for every request to one internal address. The *server* side has no such limit, because every client brings a different address or port.

> 🎯 **The senior answer:** "You see TIME_WAIT exhaustion on a service that opens a new connection per request to a downstream. **The fix is connection pooling and keep-alive, not kernel tuning.** People reach for `tcp_tw_reuse` or, worse, `tcp_tw_recycle` — which was removed from Linux in 4.12 because it breaks badly behind NAT. Tuning is treating the symptom; the design problem is that you're not reusing connections. That's the same conclusion as the PgBouncer discussion for Postgres."

What these settings do:

- `net.ipv4.tcp_tw_reuse` lets a new *outgoing* connection take a port in TIME_WAIT if TCP timestamps prove that old segments can be recognised. The default value 2 allows it for loopback only. The kernel documentation says not to change it without expert advice.
- `tcp_tw_recycle` dropped connections whose timestamps seemed to go backwards. **NAT** (network address translation) puts many machines behind one public address, each with its own clock, so real users were dropped at random.
- **PgBouncer** is a connection pooler placed in front of PostgreSQL. See `week1_databases/06_scaling.md` §2.

Some thousand TIME_WAIT entries are normal on a busy machine and cost little memory. They matter only when the ports run out.

```bash
ss -tan state time-wait | wc -l      # count them (one line is the header)
ss -s                                # summary: sockets per state
cat /proc/sys/net/ipv4/ip_local_port_range
```

`ss` lists sockets on Linux. `-t` means TCP, `-a` all states, `-n` numbers instead of names, and `-p` adds the process. macOS has no `ss`; use `netstat -an -p tcp`.

### Socket states worth recognising in `ss`/`netstat`

| State | Meaning | Many of them suggest |
|---|---|---|
| `LISTEN` | A server socket waits for connections | – |
| `SYN_SENT` | We sent a SYN, no answer yet | The destination is unreachable or a firewall drops packets |
| `SYN_RECV` | We answered a SYN, the last ACK is missing | SYN flood, or very bad links |
| `ESTABLISHED` | Open in both directions | Normal; check it against your pool sizes |
| `FIN_WAIT_1/2` | We closed first and wait for the peer | The *peer* does not close |
| `CLOSE_WAIT` | The peer closed, our program has not | **A bug in our program** |
| `LAST_ACK` | We closed second and wait for the last ACK | – |
| `TIME_WAIT` | We closed first; the entry waits 60 s | Many short connections |
| `CLOSED` | No connection; never shown in a list | – |

`ss` writes the names with hyphens: `CLOSE-WAIT`.

> **`CLOSE_WAIT` piling up is a specific, diagnosable bug: the peer sent FIN and *your application never called `close()`.*** It's a file-descriptor leak. Growing `CLOSE_WAIT` means look at your code, not the network. **This is a great thing to know — it's a precise diagnosis most people can't make.**

This program creates three of them on purpose. The clients hang up, and the server forgets to close its side:

```python
import socket
import time

server = socket.create_server(("127.0.0.1", 9500))
clients = [socket.create_connection(("127.0.0.1", 9500)) for _ in range(3)]
conns = [server.accept()[0] for _ in clients]
for c in clients:
    c.close()                  # the peer hangs up; the server "forgets" conn.close()
print("look now: ss -tan | grep 9500")
time.sleep(60)
```

In a second terminal, `ss -tan | grep 9500` shows both halves of each connection:

```text
State      Recv-Q Send-Q  Local Address:Port   Peer Address:Port
LISTEN     0      128     127.0.0.1:9500       0.0.0.0:*
CLOSE-WAIT 1      0       127.0.0.1:9500       127.0.0.1:51946
CLOSE-WAIT 1      0       127.0.0.1:9500       127.0.0.1:51950
CLOSE-WAIT 1      0       127.0.0.1:9500       127.0.0.1:51958
FIN-WAIT-2 0      0       127.0.0.1:51946      127.0.0.1:9500
FIN-WAIT-2 0      0       127.0.0.1:51950      127.0.0.1:9500
FIN-WAIT-2 0      0       127.0.0.1:51958      127.0.0.1:9500
```

`Recv-Q 1` is the unread FIN, which counts as one byte. No timer ends CLOSE_WAIT; only your program can. When all file descriptors are used, `accept()` fails with "Too many open files" and the service stops answering. Typical causes in Python are an HTTP response that is never closed, an error path without `with`, and a handler that hangs before its cleanup. To find the process, run `ss -tanp state close-wait` as root.

### 2.5 The section in one minute

Opening costs one RTT, plus one or two for TLS, so reuse connections. Closing takes a FIN and an ACK per direction. The side that closes first waits in TIME_WAIT for 60 s, for two reasons: old duplicates and a lost final ACK. With about 28,000 ephemeral ports this limits you to about 470 new connections per second to one destination; pooling fixes that. TIME_WAIT is normal. A growing CLOSE_WAIT is a missing `close()` in your code.

---

## 3. Flow control vs congestion control — a classic interview distinction

### 3.1 Two limits on the sender

A sender could push all its data into the network at once. Two things can go wrong. The *receiving program* may be too slow, so its buffer overflows. Or a *router on the way* may be too slow, so it drops packets, including those of other users. TCP keeps one limit for each problem. Both are called a **window**: the number of bytes that may be **in flight**, meaning sent but not yet acknowledged.

| | **Flow control** | **Congestion control** |
|---|---|---|
| Protects | **The receiver** from being overwhelmed | **The network** from being overwhelmed |
| Mechanism | Receive window (`rwnd`), advertised in every ACK | Congestion window (`cwnd`), kept privately by the sender |
| Signal | Explicit — the peer tells you | Implicit — you infer from packet loss or RTT increase |

**Effective window = min(rwnd, cwnd).**

(One exception to "implicit": with **ECN**, explicit congestion notification, routers can mark packets instead of dropping them. Both ends and the router must support it.)

### 3.2 Flow control: the receive window

The receiving kernel has a buffer per connection. Data waits there until the program calls `recv()`. Every ACK carries the free space: "ack 5000, win 2000" means "I have everything before byte 5000, and you may send up to byte 6999".

```text
receiver buffer: 4,000 bytes. The program reads nothing at first.

sender ── bytes 1–2000 ─────▶  ◀── ack 2001, win 2000 ──
sender ── bytes 2001–4000 ──▶  ◀── ack 4001, win 0 ─────   "stop, I am full"
sender waits, and asks with small probes from time to time
                               the program calls recv() and reads 3,000 bytes
                               ◀── ack 4001, win 3000 ──   "go on"
```

The window field in the TCP header has only 16 bits, so its maximum is 65,535. That was enough in 1981. Today both sides agree in the handshake on a factor, the *window scale*. In the connection of §2.1 the factor is 128 (`wscale 7`), so a later packet with `win 502` means 502 × 128 = 64,256 bytes.

What does your program notice? When the receiver's buffer and your own send buffer are both full, **`sendall()` blocks**. This is **backpressure**: the slow side slows the fast side without losing data. Measure it:

```python
import socket
import threading
import time

server = socket.create_server(("127.0.0.1", 0))
client = socket.create_connection(server.getsockname())
conn, _ = server.accept()

def slow_reader() -> None:
    time.sleep(2)                       # the application is busy and does not read
    while conn.recv(65536):
        pass

threading.Thread(target=slow_reader, daemon=True).start()
sent, start = 0, time.perf_counter()
for _ in range(200):
    t = time.perf_counter()
    client.sendall(b"x" * 65536)
    sent += 65536
    if time.perf_counter() - t > 0.5:
        print(f"sendall blocked for {time.perf_counter() - t:.2f} s after {sent / 1e6:.1f} MB")
print(f"all {sent / 1e6:.1f} MB accepted after {time.perf_counter() - start:.2f} s")
```

```text
sendall blocked for 2.00 s after 2.6 MB
all 13.1 MB accepted after 2.01 s
```

About 2.6 MB fitted into the two buffers; on your machine the number will differ. Then the sender had to wait for the reader. In an asyncio server the equivalent is `await writer.drain()`. If you forget it, the data collects in your process's memory instead.

### 3.3 How TCP detects and repairs a loss

The next trace loads a 40 kB file. One segment was dropped on purpose. Only the important packets are shown:

```text
0.134  server > client  seq 1653:3101
0.134  server > client  seq 3101:4549
0.134  server > client  seq 4549:5997      ← dropped on the way
0.134  server > client  seq 5997:7445
       ... four more segments, up to byte 13236
0.174  client > server  ack 4549           "I have everything before 4549"
0.174  client > server  ack 4549, sack 5997:13237
0.216  server > client  ... eight new segments ...
0.217  server > client  seq 4549:5997      ← sent again
0.258  client > server  ack 24821          the gap is closed: one ACK for everything
```

Read it slowly:

1. ACKs are **cumulative**. The client cannot acknowledge byte 5997 with the normal ACK number, because 4549 is missing. So it repeats `ack 4549`, a **duplicate ACK**.
2. The **SACK** option (selective acknowledgement) adds: "but I also have 5997 to 13236". The sender now knows exactly which piece is missing.
3. The sender repeats only this piece. This is a **fast retransmit**. It cost about one extra RTT.
4. During that RTT the client's kernel already had bytes 5997 and later. **It did not give them to the program**, because TCP promises order. This waiting is *head-of-line blocking*. It returns in §5.

What if no later packets arrive, for example when the last segment of a reply is lost? Then there are no duplicate ACKs. The sender must wait for a timer, the **RTO (retransmission timeout)**. On Linux it is at least 200 ms and doubles after each failure: 200, 400, 800 ms. This explains a common puzzle: an internal API with a median of 2 ms and a few requests at about 200 ms. Those requests often lost a packet. `nstat` prints the kernel's network counters; `nstat -az TcpRetransSegs` shows the number of retransmitted segments on a Linux host.

### 3.4 Congestion control: finding a speed nobody told you

No router tells the sender "I can carry 80 Mbit/s". The sender must find out by trying. The classic method has two phases:

- **Slow start** — `cwnd` begins at 10 segments and doubles each RTT until a loss or a threshold. It is exponential, despite the name. "Slow" describes the start, not the growth.
- **Congestion avoidance** — add about one segment per RTT; after a loss, cut the window (in the classic algorithm, by half). This is AIMD, *additive increase, multiplicative decrease*. It lets several connections share a link fairly.

Slow start in a real trace, a 200 kB file with an RTT of about 84 ms:

| RTT number | Segments sent | Bytes in this round | Total so far |
|---|---|---|---|
| 1 | 10 | 13,237 | 13 kB |
| 2 | 20 | 28,960 | 42 kB |
| 3 | 40 | 57,920 | 100 kB |
| 4 | 70 (the rest of the file) | 100,088 | 200 kB |

The transfer needed **four round trips because of the window, not because of the bandwidth**. On a 10 times faster link it would take the same time. Two practical consequences:

- A response below about 14 kB fits into the first round. This is why people try to keep the first part of a web page that small.
- A connection that is already warm has a large `cwnd`. This is a second reason to reuse connections, besides the handshake.

**Congestion control algorithms** you should be able to name:

- **CUBIC** — the Linux default (RFC 9438). After a loss it cuts the window by 30 %. Then it grows as a cubic function of the *time* since the loss: fast at first, flat near the old maximum, then faster again. Growth does not depend on the RTT, so it uses long, fast links better than plain AIMD.
- **BBR** (Google) — builds a model of the path. It measures the highest delivery rate and the lowest RTT, and sends at that rate. **It does not treat every loss as congestion**, so it does much better on links with random loss, such as mobile. It is available in Linux but is not the default, and versions differ in how fairly they share a link with CUBIC.

> "The reason BBR matters is that loss-based congestion control assumes packet loss means congestion. On a mobile or satellite link, loss often means radio interference — so CUBIC backs off when it shouldn't and you get terrible throughput. BBR measures the actual bottleneck bandwidth instead."

See your setting with `sysctl net.ipv4.tcp_congestion_control`. `ss -ti` prints the algorithm, `cwnd` and measured RTT for each connection.

### 3.5 Bandwidth-delay product: why a fast link can be slow

**Bandwidth-delay product (BDP)** = bandwidth × RTT = the bytes in flight needed to keep the link full. After sending one window, the sender must wait for ACKs, which take one RTT. So:

```text
maximum throughput = window ÷ RTT

Window 64 KiB (65,536 bytes), RTT 100 ms:   65,536 × 8 bits ÷ 0.1 s ≈ 5.2 Mbit/s
BDP of a 1 Gbit/s link with 100 ms RTT:     1,000,000,000 × 0.1 ÷ 8 = 12.5 MB
```

With a 64 KiB window you use about 0.5 % of that gigabit link. If your window is smaller than the BDP, you are latency-bound regardless of available bandwidth. Linux grows its buffers automatically, but only up to a maximum. For receiving, the default maximum was 6 MB for many years (`net.ipv4.tcp_rmem`, third number); newer kernels allow more. **That is why default buffer sizes can throttle long-distance transfers.**

You notice this when copying a backup to another continent is slow while the CPU and the link are idle. The fixes are several connections in parallel (S3 multipart upload does this: it sends a large file in pieces at the same time), larger maximum buffers, or moving the data closer.

### 3.6 Nagle, delayed ACK and the 40 ms stall

A program that writes one byte at a time would send 1 byte of data with 40 bytes of headers. **Nagle's algorithm** prevents this: *if earlier data is still unacknowledged, keep a small write in the buffer until the ACK comes or a full segment is ready.*

**Delayed ACK** is an idea on the other side: *do not send an ACK alone at once; wait a little, because the program may reply and the ACK can travel with the reply.* On Linux the wait is usually about 40 ms.

Each idea is good. Together they can block each other. A client sends one request in two small writes, a header and a body:

```text
client: write(header)  ──────────────▶  server has half a request, so the program sends no reply
client: write(body)    held by Nagle    server kernel delays the ACK, hoping for a reply
        waiting for the ACK ...         waiting for the program ...
                       ◀──────────────  after 40 ms the ACK timer ends the deadlock
client: sends the body ──────────────▶
```

Measured on localhost, where the RTT is far below 1 ms (the script is lab exercise 5):

```text
two writes, Nagle on (default)   median  44.934 ms
two writes, TCP_NODELAY          median   0.048 ms
one write, Nagle on              median   0.048 ms
```

The best fix is to build the whole message and call `sendall()` once. The general fix is the socket option `TCP_NODELAY`, which disables Nagle: `sock.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)`. **Most RPC and interactive protocols set it**, and asyncio does so by default for TCP. A latency of almost exactly 40 ms is the clue in production.

### 3.7 TCP keepalive: is the peer still there?

If the peer loses power, it sends no FIN. An idle connection then looks healthy for ever. **TCP keepalive** sends an empty probe after a time of silence and closes the connection after several unanswered probes.

It must be switched on per socket (`SO_KEEPALIVE`). The Linux defaults are 2 hours of silence, then 9 probes, 75 seconds apart. So a dead peer is found after about 2 hours and 11 minutes. That is too slow for most applications. You can shorten the times per socket (`TCP_KEEPIDLE`, `TCP_KEEPINTVL`, `TCP_KEEPCNT`), which also stops firewalls and NAT devices from forgetting an idle connection.

A keepalive probe is answered by the *kernel*, so it says nothing about a program that hangs. **Application-level heartbeats are usually the right answer**, which is exactly what WebSocket ping/pong (`tooling/04_websockets.md`) and MQTT keepalive (`tooling/05_mqtt.md`) are for.

⚠️ Two different things share a name. *HTTP keep-alive* means "reuse this connection". *TCP keepalive* means "check whether the peer is alive".

### 3.8 The section in one minute

Flow control protects the receiver, which announces its free buffer (`rwnd`). Congestion control protects the network; the sender guesses a limit (`cwnd`) from loss or delay. The sender uses the smaller one. Slow start doubles from 10 segments, so short transfers are limited by round trips. CUBIC reacts to loss, BBR to measured bandwidth and RTT. Throughput cannot exceed window ÷ RTT, so long links need windows as large as the BDP. Nagle plus delayed ACK gives a 40 ms stall: write once, or set `TCP_NODELAY`.

---

## 4. UDP

### 4.1 What it is

**UDP (User Datagram Protocol) is connectionless, unreliable and unordered, has no congestion control, and has an 8-byte header.** The header holds the two ports, a length and a checksum, and nothing else. You send a **datagram**, one independent packet. Maybe it arrives, maybe out of order, maybe twice. There is no handshake, so the first packet already carries data.

**Message boundaries are preserved** — unlike TCP, one `sendto()` is one `recvfrom()`. You never need framing. But a datagram must fit: above roughly 1,200 to 1,400 bytes, IP may have to cut it into fragments, and losing one fragment loses the whole datagram. A small working sender and receiver is in `foundations/03_networks_from_scratch.md` §3.

### 4.2 Nobody slows the sender down

**There is no flow control either.** If the receiving application reads more slowly than datagrams arrive, its socket receive buffer (size option `SO_RCVBUF`) fills up. The kernel then **silently drops** the rest — even on localhost, with no network involved. TCP in the same situation shrinks its advertised window and the *sender* blocks instead (§3.2).

```python
import socket
import threading
import time

rx = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
rx.setsockopt(socket.SOL_SOCKET, socket.SO_RCVBUF, 65536)
rx.bind(("127.0.0.1", 0))
rx.settimeout(1)
got: list[int] = []

def reader() -> None:
    try:
        while True:
            data, _ = rx.recvfrom(2048)
            got.append(int.from_bytes(data[:4], "big"))
            time.sleep(0.0001)          # 0.1 ms of "work" per message
    except TimeoutError:
        pass

t = threading.Thread(target=reader)
t.start()
tx = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
for n in range(20_000):
    tx.sendto(n.to_bytes(4, "big") + b"x" * 96, rx.getsockname())
t.join()
print(f"sent 20000, received {len(got)}, lost {20_000 - len(got)}")
```

```text
sent 20000, received 316, lost 19684
```

The sender got no error for any of the 19,684 lost messages. Your numbers will differ. Drill D8.1 in `practice/U08_protocols.md` measures UDP and TCP side by side. On a Linux server, `nstat -az UdpRcvbufErrors` counts these drops.

### 4.3 Where it wins

| Use | Why |
|---|---|
| **DNS** | Query + response usually fit in one datagram each; retrying is cheaper than a handshake |
| **Video/voice (RTP)** | A retransmitted frame arrives too late to be useful — better to drop it |
| **Gaming** | Latest state matters; old state is worthless |
| **Metrics (StatsD)** | Losing a datapoint is acceptable; blocking the app is not |
| **QUIC / HTTP/3** | Builds its own reliability in userspace |

(RTP is the Real-time Transport Protocol for audio and video. StatsD is a small service that receives counters and timings from applications.)

> 🎯 **"UDP when timeliness beats completeness.** In voice, a retransmitted packet arrives after the moment it was needed — the receiver would rather conceal a 20ms gap than play audio late. And critically, **UDP has no congestion control**, so if you build something high-volume on it, you're responsible for not melting the network. That's a real obligation people forget."

**When not:** for anything that must arrive, such as orders, payments or audit events. You would have to add numbering, ACKs, retransmission, flow control and congestion control yourself. You would then have written a worse TCP. "UDP is faster" is not a good argument either: packets travel at the same speed. UDP only avoids waiting for handshakes and retransmissions.

---

## 5. QUIC and HTTP/3

**QUIC is a transport protocol built on UDP that provides TCP's guarantees plus TLS, usually implemented in userspace.** HTTP/3 is HTTP over QUIC. (*Userspace* means inside the application, for example in the browser, and not in the kernel.) QUIC is RFC 9000 and HTTP/3 is RFC 9114.

### 5.1 The problem QUIC solves

A page or a mobile app loads many things at once. HTTP/2 sends them as separate **streams** through one TCP connection: a piece of response A, a piece of B, a piece of A, and so on. This is called **multiplexing**. But TCP knows nothing about streams. It sees one row of bytes and promises to deliver them in order.

Here is the consequence, measured. A server sends six pieces, alternating between streams A and B, with an RTT of about 85 ms. The third piece, `A1`, is lost once:

```text
one TCP connection for both          one connection per stream
(as in HTTP/2)                       (what QUIC streams behave like)

   0 ms  A0                             0 ms  A0
   3 ms  B0                             1 ms  B0
  98 ms  A1   ← sent again              7 ms  B1   ← B continues
  98 ms  B1   ← was here at ~7 ms      11 ms  B2
  98 ms  A2                           112 ms  A1   ← only A waits
  98 ms  B2                           112 ms  A2
```

On the left, `B1` and `B2` reached the client's kernel in time. The kernel kept them, because an earlier byte was missing. Stream B waited for a packet that did not belong to it. That is **head-of-line blocking at the TCP level**. The right side used two TCP connections to imitate independent streams.

### 5.2 Why build on UDP?

Not because UDP is better — because **TCP is implemented in the kernel and in middleboxes everywhere, so it is very hard to change.** A **middlebox** is a device between client and server that looks into packets: firewall, NAT device, load balancer. Many of them drop TCP packets with options they do not know, and most drop a completely new protocol next to TCP and UDP. Changing TCP would also need a kernel update on billions of devices.

UDP passes through most networks and adds almost nothing. So QUIC puts its own packets inside UDP datagrams, and a browser can ship a new version with its normal update. QUIC also encrypts nearly all of its transport information, so middleboxes cannot come to depend on it.

### 5.3 What QUIC fixes, and how

| Problem | TCP | QUIC |
|---|---|---|
| **Head-of-line blocking** | One lost packet stalls *all* HTTP/2 streams on the connection | **Streams are independent** — loss affects only the streams whose data was in the lost packet |
| **Handshake cost** | TCP handshake *then* TLS handshake (2–3 RTT) | **Combined: 1 RTT, or 0-RTT on resumption** |
| **Connection migration** | Connection is the 4-tuple; change networks and it dies | **Connection ID** survives IP change — WiFi→cellular without dropping |
| **Evolvability** | Kernel + middleboxes | Userspace |

The mechanisms:

- **Streams.** A QUIC packet contains **frames**. A STREAM frame says "stream 4, offset 2000, these bytes". Order is kept per stream, so a gap in stream 4 does not stop stream 8. Flow control exists per stream and for the whole connection. Congestion control is still shared: a loss slows the *sending rate* of all streams, but does not hold back data that has arrived.
- **Combined handshake.** The first packet already contains the TLS ClientHello, the message that starts encryption (`tooling/03_tls.md` §2). There is no separate transport handshake.

```text
TCP + TLS 1.3: 2 RTT                      QUIC: 1 RTT
client            server                  client            server
  │── SYN ─────────▶│                       │── ClientHello ──▶│
  │◀─ SYN-ACK ──────│                       │◀─ ServerHello,   │
  │── ACK,          │                       │   certificate ───│
  │   ClientHello ─▶│                       │── HTTP request ─▶│
  │◀─ ServerHello,  │
  │   certificate ──│
  │── HTTP request ▶│
```

- **Connection ID.** Every packet carries an ID chosen by the endpoints. When a phone moves from WiFi to mobile data, its IP address and port change. The server recognises the ID, checks that the new address answers, and continues. With TCP, the 4-tuple changes, so the connection is lost.

**0-RTT caveat worth naming:** a client that has talked to the server before can send its request in the very first packet, encrypted with a key from last time. The server has contributed nothing fresh yet, so it cannot tell a new packet from a recorded copy. 0-RTT resumption data is **replayable by an attacker**, so it must only carry requests that are safe to repeat. *"You don't put a payment POST in 0-RTT data."*

### 5.4 When QUIC does not help

- **Inside a data centre** there is almost no loss, and the RTT is below 1 ms. HTTP/2 over TCP is fine there, and normal for gRPC.
- **It costs more CPU per byte** in many setups, because TCP has decades of kernel and network-card optimisation.
- **Some company networks block UDP port 443.** Clients must fall back to TCP, so a server offers HTTP/3 *in addition to* HTTP/2.

How does a client know that HTTP/3 is available? The first response over TCP contains the header `Alt-Svc: h3=":443"` ("alternative service: HTTP/3 on UDP port 443"), or DNS says so in an `HTTPS` record. In practice you switch it on at the CDN or load balancer. Your Python service behind it often still receives HTTP/1.1.

### 5.5 Head-of-line blocking in three layers

> 🎯 **The head-of-line blocking answer — this gets asked, and the layered version is what impresses:**
>
> "Head-of-line blocking exists at three levels and they're distinct.
>
> **HTTP/1.1** blocked at the *request* level — one request at a time per connection, so browsers opened six connections as a workaround.
>
> **HTTP/2** fixed that with multiplexed streams over one connection — but it still blocks at the *TCP* level, because TCP guarantees in-order delivery of the whole byte stream. One lost packet and the kernel holds back *every* stream's data until it's retransmitted, even streams whose packets arrived fine. So on lossy networks HTTP/2 could do worse than HTTP/1.1 with its six connections.
>
> **HTTP/3 over QUIC** fixes it properly, because QUIC understands streams natively — loss on stream 3 doesn't stall stream 7. That's the main reason HTTP/3 exists; the faster handshake is the second."

---

## 6. Lab — watch it happen

**Time:** about 90 minutes. **Goal:** see framing, the handshake, the cost of a connection, TIME_WAIT and the Nagle stall yourself.

**Setup.** Exercises 1 and 5 need only Python 3.12 or later, on macOS or Linux. The others need Linux tools. A container gives you all of them:

```bash
docker run -it --rm --name tcp --cap-add NET_ADMIN --cap-add NET_RAW -v "$PWD":/lab -w /lab python:3.14 bash
apt-get update && apt-get install -y curl iproute2 tcpdump     # inside the container
```

`NET_ADMIN` allows changing network settings inside the container, and `NET_RAW` allows capturing packets. `-v "$PWD":/lab` makes your current folder visible inside, so you can write files with your normal editor. Open a second terminal with `docker exec -it tcp bash`.

### Exercise 1 — framing (the most important one)

**Python socket exercise (do this — it makes framing concrete).** First send three messages without framing and look at what `recv` returns. Then write `send_message` and `recv_message` with a length prefix: 4 bytes with the length, then the message. `struct.pack("!I", n)` turns a number into 4 bytes (`!` = network byte order, `I` = unsigned 32-bit integer), and `struct.unpack` reads them back. Start with this file, `framing.py`:

```python
import socket
import time

server = socket.create_server(("127.0.0.1", 0))
client = socket.create_connection(server.getsockname())
conn, _ = server.accept()

for msg in (b"hello", b"world", b"again"):
    client.sendall(msg)
time.sleep(0.1)
print("one recv returns:", conn.recv(4096))
```

Your version must also survive a message of 500,000 bytes, and must refuse a length above 1,000,000.

<details markdown="1">
<summary><strong>Solution</strong></summary>

The first part prints `one recv returns: b'helloworldagain'`: three sends, one receive. Add this to the file:

```python
import struct
import threading

MAX_MESSAGE = 1_000_000

def recv_exactly(conn: socket.socket, n: int) -> bytes:
    data = bytearray()
    while len(data) < n:
        chunk = conn.recv(n - len(data))        # never ask for more than is missing
        if not chunk:                           # b"" means: the peer closed
            raise ConnectionError(f"connection closed after {len(data)} of {n} bytes")
        data += chunk
    return bytes(data)

def send_message(conn: socket.socket, payload: bytes) -> None:
    conn.sendall(struct.pack("!I", len(payload)) + payload)

def recv_message(conn: socket.socket) -> bytes:
    (length,) = struct.unpack("!I", recv_exactly(conn, 4))
    if length > MAX_MESSAGE:
        raise ValueError(f"message of {length} bytes refused")
    return recv_exactly(conn, length)

for msg in (b"hello", b"world", b"again"):
    send_message(client, msg)
print("framed messages: ", [recv_message(conn) for _ in range(3)])

threading.Thread(target=send_message, args=(client, b"x" * 500_000)).start()
time.sleep(0.1)
print("large message:   ", len(recv_message(conn)), "bytes")
```

```text
one recv returns: b'helloworldagain'
framed messages:  [b'hello', b'world', b'again']
large message:    500000 bytes
```

**Conclusion.** The loop in `recv_exactly` is the whole lesson. `recv(n)` may return less than `n`, so you must repeat until you have everything. The large message is sent from a thread because `sendall` would block when the buffers are full (§3.2).

</details>

### Exercise 2 — the handshake on the wire

Terminal 1 starts a server and the capture. Terminal 2 makes a request.

```bash
# terminal 1
python3 -m http.server 8080 --bind 127.0.0.1 > /dev/null 2>&1 &
tcpdump -i lo -nn 'tcp port 8080'
# terminal 2
curl -sS http://127.0.0.1:8080/ > /dev/null
```

`-i lo` selects the loopback interface, and `-nn` prints numbers instead of names. Find the SYN, the SYN-ACK, the request, and the FINs. To see only the start and end of connections, use the filter `'tcp port 8080 and tcp[tcpflags] & (tcp-syn|tcp-fin) != 0'`.

<details markdown="1">
<summary><strong>What you should see</strong></summary>

The same pattern as in §2.1: `[S]`, `[S.]`, `[.]`, then `[P.]` with the request, `[P.]` with the answer, and `[F.]` from both sides. If nothing appears, check that the server runs (`ss -tln`) and that both terminals are in the same container.

</details>

### Exercise 3 — what a new connection costs

The server from exercise 2 must still be running. Add a delay of 40 ms to every packet on the loopback interface and measure the phases:

```bash
tc qdisc add dev lo root netem delay 40ms
curl -so /dev/null -w 'connect %{time_connect}  first byte %{time_starttransfer}  total %{time_total}\n' http://127.0.0.1:8080/
tc qdisc del dev lo root          # remove the delay again
```

`tc` ("traffic control") configures how the kernel sends packets, and `netem` is its network emulator. `curl -w` prints times in seconds since the start. Predict both numbers first. How large would the first-byte time be with TLS 1.3?

<details markdown="1">
<summary><strong>Expected result</strong></summary>

About `connect 0.08  first byte 0.16`. The delay applies in both directions, so one RTT is 80 ms. The connection costs one RTT, the request another one. TLS 1.3 adds one more: about 0.24.

If `tc` answers `Specified qdisc kind is unknown`, your kernel has no `netem` module. Measure a distant public site instead and take `time_connect` minus `time_namelookup` as the RTT.

</details>

### Exercise 4 — TIME_WAIT, with and without reuse

```bash
ss -tan state time-wait | wc -l
for i in $(seq 1 200); do curl -s -o /dev/null http://127.0.0.1:8080/; done    # 200 connections
ss -tan state time-wait | wc -l
ss -tan | awk '{print $1}' | sort | uniq -c | sort -rn                          # count per state
```

Then compare one process that makes 200 requests with a server that supports keep-alive. `-p HTTP/1.1` switches it on in Python's test server:

```bash
python3 -m http.server 8081 --bind 127.0.0.1 -p HTTP/1.1 > /dev/null 2>&1 &
curl -s -o /dev/null -w '%{num_connects}\n' "http://127.0.0.1:8081/?n=[1-200]" | sort | uniq -c
```

`[1-200]` makes curl request 200 URLs in one run. `num_connects` is the number of new connections for each request.

<details markdown="1">
<summary><strong>Expected result</strong></summary>

The first loop adds about 200 entries, or up to 400 when both sides close at the same moment. They disappear after 60 seconds. In the second run almost every line is `0` and one line is `1`: one connection for all 200 requests, so at most one or two new TIME_WAIT entries. **That is the fix from §2.4, seen in numbers.** Drill D8.2 repeats it with 5,000 requests.

</details>

### Exercise 5 — the 40 ms stall

Write a server that answers `ok` after each 200 bytes. Write a client that sends each request as two writes of 100 bytes and measures the time to the reply. Compare it with `TCP_NODELAY`, and with one write of 200 bytes.

<details markdown="1">
<summary><strong>Solution</strong></summary>

```python
import socket
import threading
import time

def serve(server: socket.socket) -> None:
    while True:
        conn, _ = server.accept()
        with conn:
            buf = b""
            while chunk := conn.recv(4096):
                buf += chunk
                while len(buf) >= 200:             # one request = 100 + 100 bytes
                    buf = buf[200:]
                    conn.sendall(b"ok")

server = socket.create_server(("127.0.0.1", 0))
threading.Thread(target=serve, args=(server,), daemon=True).start()

def measure(label: str, nodelay: bool, one_write: bool) -> None:
    with socket.create_connection(server.getsockname()) as c:
        c.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, int(nodelay))
        times: list[float] = []
        for _ in range(50):
            start = time.perf_counter()
            if one_write:
                c.sendall(b"h" * 100 + b"b" * 100)
            else:
                c.sendall(b"h" * 100)              # header
                c.sendall(b"b" * 100)              # body
            c.recv(10)
            times.append((time.perf_counter() - start) * 1000)
    times.sort()
    print(f"{label:32} median {times[25]:7.3f} ms")

measure("two writes, Nagle on (default)", False, False)
measure("two writes, TCP_NODELAY", True, False)
measure("one write, Nagle on", False, True)
```

The output on Linux is in §3.6: about 45 ms, 0.05 ms and 0.05 ms. macOS uses other delayed-ACK rules, so the first number can differ. Run the script in the container if you see no stall.

</details>

### Exercise 6 — HTTP/2 and HTTP/3

This one needs internet access. `-w '%{http_version}'` prints the version that was really used.

```bash
curl -so /dev/null -w '%{http_version}\n' --http2 https://cloudflare.com
curl -so /dev/null -w '%{http_version}\n' --http3 https://cloudflare.com
curl -sI https://cloudflare.com | grep -i alt-svc
```

<details markdown="1">
<summary><strong>Expected result</strong></summary>

`2`, then `3`, then an `alt-svc: h3=":443"; ma=86400` line (`ma` is "max age" in seconds). Many curl builds have no HTTP/3 and say `option --http3: the installed libcurl version doesn't support this`. The `alt-svc` header still shows that the server offers it.

</details>

---

## 7. 🎯 Interview answers

**Q: "What happens when I type a URL and press enter?"** — the classic. Structure it:
> "DNS resolution — browser cache, OS cache, `/etc/hosts`, then the recursive resolver, which asks root, TLD and authoritative servers if it has nothing cached. Then a TCP handshake to the resolved IP, one round trip. Then TLS — in 1.3 that's another single round trip, or zero on resumption with early data. With HTTP/3, transport and TLS share one round trip. Then the HTTP request; on HTTP/2 it's multiplexed over that one connection. The server responds, possibly from a CDN edge rather than origin. Then the browser parses HTML, discovers subresources, and fetches them — reusing the connection, which is why keep-alive matters. **The thing I'd emphasise is that most of the latency on a cold connection is round trips, not bandwidth — that's why CDNs and connection reuse dominate perceived performance.**"

**Q: "TCP vs UDP?"**
> "TCP gives a reliable, ordered byte stream with flow and congestion control, and pays with a handshake and with waiting for retransmissions. UDP gives independent datagrams with no guarantees. I use TCP by default. I choose UDP when timeliness beats completeness: voice, live metrics, DNS. And if I send a lot over UDP, congestion control is my job, which is one reason to use QUIC instead of raw UDP."

**Q: "What's TIME_WAIT and why do I care?"**
> "The side that closes first keeps the connection's entry for 60 seconds on Linux. It absorbs late duplicates that could corrupt a new connection with the same 4-tuple, and it can answer if the final ACK was lost. I care when a service opens a new connection per request to one destination: with about 28,000 ephemeral ports I run out at roughly 470 connections per second. The fix is pooling, not tuning."

**Q: "Explain head-of-line blocking."** → §5.5. Three layers: request level in HTTP/1.1, TCP level in HTTP/2, solved between streams in HTTP/3.

**Q: "Flow control vs congestion control?"**
> "Flow control protects the receiver, and it's explicit: every ACK says how much buffer is free. Congestion control protects the network, and it's inferred: the sender keeps its own window and adjusts it on loss or delay. The sender uses the smaller of the two."

**Q: "Why do I see lots of CLOSE_WAIT?"**
> "My application isn't calling `close()` after the peer sent FIN. It's an fd leak in my code, not a network problem. I'd find the process with `ss -tanp state close-wait` and look for responses or connections that aren't closed on an error path."

**Q: "Our API is fast inside the region, but customers in Asia say it's slow. Why?"**
> "I'd count round trips first. At 200 ms RTT, a new connection with TLS 1.3 needs 600 ms before the first byte, whatever the server does. Then I'd check whether clients reuse connections, how many sequential calls they make, and whether responses are large enough for slow start to matter. The fixes are keep-alive, TLS termination at an edge location near them, and fewer sequential calls."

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
15. A 200 kB response needs four round trips on a new connection, although the link is fast. Why?
16. `connect()` fails with "connection refused" in one case and with a timeout in another. What is the difference?

<details markdown="1">
<summary><strong>Answers</strong></summary>

**1.** The bytes arrive in order, once and undamaged, at the peer's kernel, or the connection reports an error. It does not guarantee that the peer's application read or processed them, and it keeps no message boundaries. You need an application-level reply, and idempotency keys for retries.

**2.** TCP delivers a stream of bytes. `recv` returns whatever has arrived, so one message can come in parts and several can come together. You mark the boundaries with a length prefix or a delimiter. In UDP one `sendto` is one datagram and one `recvfrom`, so the boundary is already there.

**3.** SYN with `seq=x`; SYN-ACK with `seq=y, ack=x+1`; ACK with `ack=y+1`. It costs one RTT before data can flow, plus one RTT for TLS 1.3 or two for TLS 1.2. A pool pays this once and then reuses the connection, which also keeps the larger congestion window.

**4.** It absorbs delayed duplicates, which could be mistaken for data of a new connection with the same 4-tuple. And it keeps someone there to repeat the final ACK if it was lost and the peer sends its FIN again.

**5.** Reuse connections: keep-alive and pooling. TIME_WAIT is only the trace of many short connections, so tuning treats the symptom and you still pay a handshake per request. `tcp_tw_recycle` even broke clients behind NAT and was removed in Linux 4.12.

**6.** The peer closed its side and our program never called `close()`. It is a file-descriptor leak in our code. No timer removes these sockets.

**7.** Flow control protects the receiver and learns from the window that the receiver announces in every ACK. Congestion control protects the network and learns indirectly, from loss or a growing RTT. The sender may have min(rwnd, cwnd) bytes in flight.

**8.** CUBIC treats a loss as a sign of congestion and cuts its window. On a radio link many losses come from interference, so it slows down for no reason. BBR measures the delivery rate and the minimum RTT and sends at that rate, so a random loss changes little.

**9.** Bandwidth × RTT: the bytes that must be in flight to keep the link full. For 1 Gbit/s and 100 ms it is 12.5 MB. With a smaller window the throughput is window ÷ RTT, for example 5.2 Mbit/s with 64 KiB, however fast the link is.

**10.** Nagle holds back a small write while earlier data is unacknowledged. Delayed ACK holds back an ACK for about 40 ms, hoping to send it with a reply. If a request is sent in two small writes, each side waits for the other until the 40 ms timer ends. Send the request in one write, or set `TCP_NODELAY`.

**11.** Any three of: DNS queries, live voice and video, game state, metrics that may be lost, and as the base of QUIC.

**12.** Firewalls and NAT devices drop unknown protocols, and a kernel protocol would need updates on every device. UDP passes through most networks and adds only ports and a checksum, so QUIC can be built above it in the application and updated with it.

**13.** HTTP/1.1: one response must finish before the next on the same connection. HTTP/2: streams share one TCP connection, so one lost packet holds back the bytes of all streams. HTTP/3: QUIC orders bytes per stream, so a loss only delays the streams whose data was in the lost packet.

**14.** An attacker can record the first packet and send it again, and the server cannot see that it is a copy, because it has not yet added anything fresh to the exchange. If the request is safe to repeat, the copy does no harm. A payment could be made twice.

**15.** Slow start. The congestion window begins at 10 segments, about 14 kB, and doubles each RTT: about 13, 29 and 58 kB, then the remaining 100 kB. The number of round trips limits the transfer, not the bandwidth.

**16.** Refused: the machine answered with RST, so it is reachable but nothing listens on that port. Timeout: no answer came, so a firewall drops the packets, the address is wrong, or the host is down.

</details>

**Tomorrow: HTTP — semantics, caching, and the version differences that actually matter.**
