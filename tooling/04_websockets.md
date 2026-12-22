# Day 5 — WebSockets and Real-Time

> **Not covered anywhere else in this program.** WebSockets come up constantly for backend roles, and the *scaling* question — "how do you run WebSockets across multiple instances?" — is where most candidates fail.

---

## 1. The problem WebSockets solve

**HTTP is request/response and client-initiated. The server cannot push.** Before WebSockets you had three workarounds:

| Technique | How | Cost |
|---|---|---|
| **Short polling** | Client asks every N seconds | Wasteful; latency = poll interval |
| **Long polling** | Server holds the request open until it has data, then client immediately re-requests | Better latency; still a full HTTP round trip per message; holds a connection anyway |
| **Streaming / SSE** | Server keeps the response open and writes events | Good — but **one-directional** |
| **WebSocket** | Upgrade to a persistent full-duplex TCP connection | **Bidirectional, low per-message overhead** |

---

## 2. The upgrade handshake

**A WebSocket connection starts as an HTTP request.** That's the key design decision — it means it traverses existing infrastructure, ports 80/443, and proxies.

```http
GET /ws HTTP/1.1
Host: example.com
Upgrade: websocket
Connection: Upgrade
Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==
Sec-WebSocket-Version: 13
Sec-WebSocket-Protocol: chat            ← optional subprotocol negotiation

HTTP/1.1 101 Switching Protocols
Upgrade: websocket
Connection: Upgrade
Sec-WebSocket-Accept: s3pPLMBiTxaQ9kYGzzhZRbK+xOo=
```

**`Sec-WebSocket-Accept` = base64(SHA1(key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"))** — a fixed magic GUID from the RFC.

> **Why that exists is a good detail:** "It's not security — the GUID is public and the key isn't secret. It proves the server **understood** the WebSocket handshake rather than being a naive HTTP server or a cache that echoed something back. It prevents cross-protocol attacks where an attacker tricks a non-WebSocket server into producing a response that looks like a valid upgrade."

**After `101`, it's no longer HTTP.** The TCP connection is now a WebSocket frame stream.

---

## 3. Framing

**WebSocket is message-oriented, not byte-oriented** — unlike raw TCP, it restores message boundaries.

**Opcodes:**

| Opcode | Meaning |
|---|---|
| `0x0` | Continuation (fragmented message) |
| `0x1` | **Text** (must be valid UTF-8) |
| `0x2` | **Binary** |
| `0x8` | **Close** (with a status code) |
| `0x9` | **Ping** |
| `0xA` | **Pong** |

**Client-to-server frames must be masked** with a random 32-bit key (`MASK` bit set). Server-to-client frames must not be.

> **Why masking exists** — another good "do you know *why*" answer: "It's not confidentiality — the mask key is sent in the clear in the same frame. It defends against **cache poisoning**: without it, an attacker in a browser could craft WebSocket payload bytes that a naive intermediary proxy would misinterpret as a new HTTP request and cache. Randomising the bytes makes that impossible to control. It's a defence against *infrastructure*, not against eavesdroppers."

**Ping/pong is your liveness mechanism.** TCP keepalive defaults to ~2 hours, which is useless. **Load balancers and NAT devices will silently drop idle connections after 30–120 seconds** — so you need application-level heartbeats to keep the path open *and* to detect a dead peer. AWS ALB's default idle timeout is 60 seconds; this is a very common source of "our WebSockets keep dropping."

---

## 4. WebSocket vs SSE vs polling — the decision

| | **WebSocket** | **Server-Sent Events** | **Long polling** |
|---|---|---|---|
| Direction | **Bidirectional** | **Server → client only** | Both (awkwardly) |
| Protocol | Own framing after upgrade | **Plain HTTP** (`text/event-stream`) | Plain HTTP |
| Reconnection | **You implement it** | **Automatic, with `Last-Event-ID` replay** | Natural |
| Proxy/CDN friendly | Sometimes problematic | **Very** — it's just HTTP | Yes |
| Binary | ✅ | ❌ text only (base64 if needed) | ✅ |
| HTTP/2 multiplexing | ❌ own connection | ✅ | ✅ |
| Browser support | Universal | Universal (not IE) | Universal |

> 🎯 **The answer that shows judgement — most candidates reach straight for WebSockets:**
>
> "I'd start by asking whether I actually need bidirectional communication, because **most 'real-time' features are server-push only** — notifications, live dashboards, progress bars, price tickers. For those, **Server-Sent Events is the better choice and it's underused**: it's plain HTTP so it traverses every proxy and CDN, it multiplexes over HTTP/2 rather than burning a dedicated connection, and critically **the browser handles reconnection automatically, including replaying missed events via `Last-Event-ID`.** With WebSockets I'd be writing that reconnect-with-backoff logic myself and probably getting the edge cases wrong.
>
> **WebSockets earn their complexity when the client also sends frequently** — chat, collaborative editing, multiplayer, or a trading interface. And for binary payloads, since SSE is text-only.
>
> **Long polling I'd only use for legacy compatibility.** It's strictly worse than SSE on modern infrastructure.
>
> The nuance for a payments context: for something like a POS terminal receiving transaction status, the connection is usually already MQTT rather than either of these — which is a different set of trade-offs again."

---

## 5. ⚠️ Scaling WebSockets — the question that separates candidates

**The problem:** WebSocket connections are **stateful and sticky**. User A is connected to instance 1; user B to instance 3. A sends a message for B. **Instance 1 has no way to reach B.**

```
        ┌──────────┐
   A ──▶│ instance1│      how does instance1 deliver to B?
        └──────────┘
        ┌──────────┐
   B ──▶│ instance3│
        └──────────┘
```

**The solution: a shared pub/sub backplane.**

```
   A ──▶ instance1 ──publish──▶ ┌─────────────┐ ──▶ instance3 ──▶ B
                                │ Redis Pub/Sub│
                                │  or NATS /   │
                                │  Kafka       │
                                └─────────────┘
   every instance subscribes to the channels its connected users care about
```

```python
# Sketch: FastAPI + Redis pub/sub backplane
import asyncio, redis.asyncio as redis
from fastapi import FastAPI, WebSocket, WebSocketDisconnect

app = FastAPI()
local: dict[str, set[WebSocket]] = {}          # room -> sockets ON THIS INSTANCE

@app.websocket("/ws/{room}/{user}")
async def ws(sock: WebSocket, room: str, user: str):
    await sock.accept()
    local.setdefault(room, set()).add(sock)
    r = redis.from_url("redis://localhost")
    pubsub = r.pubsub()
    await pubsub.subscribe(f"room:{room}")

    async def fanout():                         # broker -> this instance's sockets
        async for msg in pubsub.listen():
            if msg["type"] == "message":
                dead = set()
                for s in local[room]:
                    try:    await s.send_text(msg["data"].decode())
                    except Exception: dead.add(s)
                local[room] -= dead             # prune failed sockets

    task = asyncio.create_task(fanout())
    try:
        while True:
            text = await sock.receive_text()
            await r.publish(f"room:{room}", f"{user}: {text}")   # -> ALL instances
    except WebSocketDisconnect:
        pass
    finally:
        task.cancel()
        local[room].discard(sock)
        await pubsub.unsubscribe(f"room:{room}")
```

**The full set of scaling concerns — name several and you're clearly experienced:**

| Concern | Answer |
|---|---|
| **Cross-instance delivery** | Pub/sub backplane — Redis, NATS, Kafka |
| **Sticky sessions** | Not strictly needed *with* a backplane, but simplifies reconnection |
| **Connection limits** | Each connection is an fd + memory. Tune `ulimit -n`; ~10–100k per node depending on per-connection state |
| **LB idle timeout** | ALB default 60s — **heartbeat more often than that** |
| **Deployment** | A deploy drops every connection. Need graceful drain + client reconnect with **jittered** backoff, or you get a thundering herd on restart |
| **Backpressure** | A slow client's send buffer grows unboundedly. **Bound the queue and drop or disconnect** |
| **Authentication** | Browsers can't set headers on the WS handshake — so auth is a query-param token (**which lands in access logs**) or a cookie, or you authenticate as the first message after connect |
| **Horizontal state** | Presence ("who's online") needs shared state, not per-instance memory |

> 🎯 **"The thing that surprises people about WebSockets isn't the protocol, it's the operations. A deploy disconnects every user simultaneously, so you need graceful drain and reconnect with jittered backoff — without jitter, every client reconnects at the same instant and you've DDoSed yourself on startup. And backpressure is a real memory-exhaustion risk: if a client stops reading, the server's send buffer grows without bound, so you have to cap it and decide whether to drop messages or the connection."

### Not losing events across reconnects

A WebSocket has no memory: anything the server pushes while a client is reconnecting is simply gone. The standard fix is the same one SSE builds in:

1. The server stamps every event with a **monotonically increasing sequence number** per stream (or keeps the outbox id).
2. It keeps a short **replay buffer** (the last N events, or the last few minutes — Redis Streams works well).
3. On reconnect the client sends its **last seen sequence number**; the server replays everything after it, then continues live.
4. If the gap is older than the buffer, the server says so, and the client re-fetches current state over REST.

Clients must also tolerate **duplicates** (an event can be replayed after the client processed it) — so they apply events idempotently by sequence number. Drill D8.5 measures missed events per minute before and after this.

**Managed alternatives worth naming:** AWS API Gateway WebSocket API (connection management handled; you get `$connect`/`$disconnect`/`$default` routes to Lambda), Ably, Pusher, Soketi. *"For a small team I'd seriously consider managed, because the operational surface is the expensive part, not the protocol."*

---

## 6. Lab

```bash
pip install websockets uvicorn fastapi
# 1. Watch the upgrade handshake
curl -v -H "Connection: Upgrade" -H "Upgrade: websocket" \
     -H "Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==" \
     -H "Sec-WebSocket-Version: 13" http://localhost:8000/ws
# 2. websocat is excellent for manual testing
websocat ws://localhost:8000/ws/room1/luis
```

**Build, in order:**

1. A FastAPI echo WebSocket. Watch the 101 in devtools.
2. A broadcast chat — single instance, in-memory set of sockets.
3. **Run two instances on different ports. Confirm messages don't cross.** *(This failure is the lesson.)*
4. Add the Redis backplane from §5. Confirm they now do.
5. Add ping/pong heartbeat. Kill the network and observe detection time.
6. Simulate a slow client (don't read) and watch memory grow. Then bound the queue.
7. Implement reconnect with **jittered** exponential backoff on the client.
8. Build the same thing with **SSE** and compare the amount of code.

---

## 7. 🎯 Interview answers

**Q: "How do WebSockets work?"** → §2 handshake, §3 framing, and the *why* of the magic GUID and masking.

**Q: "WebSockets vs SSE vs polling?"** → §4. **Lead with "do I actually need bidirectional?"**

**Q: "How do you scale WebSockets across multiple servers?"** → §5. Backplane, then the operational list. **This is the differentiator question.**

**Q: "How do you authenticate a WebSocket?"** → Browsers can't set custom headers on the handshake, so: cookie (works, subject to CSRF considerations), a short-lived token in the query string (**leaks into access logs — use a single-use ticket**), or authenticate as the first message post-connect and close if it fails.

**Q: "What happens on deploy?"** → Every connection drops. Graceful drain, client reconnect with jittered backoff, and ideally a `Retry-After`-style hint so clients stagger.

---

## 8. Self-check

1. How does a WebSocket connection start, and what status code indicates success?
2. What is `Sec-WebSocket-Accept` for — and what is it *not* for?
3. Why must client→server frames be masked?
4. Name the six opcodes.
5. Why do you need application-level ping/pong when TCP has keepalive?
6. What's the AWS ALB default idle timeout and why does it matter here?
7. WebSocket vs SSE — give three reasons SSE might be the better choice.
8. What does SSE give you for free that you'd have to build with WebSockets?
9. Two instances, two users, one message. What's the problem and the solution?
10. Name four operational concerns beyond message delivery.
11. What is backpressure here and what happens without it?
12. Why do reconnects need jitter?
13. How do you authenticate a WebSocket, and what's wrong with a query-param token?

**Tomorrow: MQTT — the protocol you use in production.**
