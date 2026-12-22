# Day 5 — WebSockets and Real-Time

> **Not covered anywhere else in this program.** WebSockets come up constantly for backend roles, and the *scaling* question — "how do you run WebSockets across multiple instances?" — is where most candidates fail.

What you need before starting: TCP gives you an ordered stream of bytes (`foundations/03_networks_from_scratch.md` §3), and HTTP puts requests and responses on top of it. This chapter explains what to do when the *server* has something to say first.

---

## 1. The problem WebSockets solve

### 1.1 The server cannot start a conversation

A shop owner has a dashboard open in the browser. A customer pays at the counter. The backend knows about the payment within milliseconds. How does the open dashboard learn about it?

With plain HTTP it cannot be told. **HTTP is request/response, and the client always starts.** The server can only answer a question it was asked. It also cannot open a connection to the browser: the browser has no public address, sits behind a router that rejects incoming connections (NAT, `foundations/03_networks_from_scratch.md` §2.6), and does not listen on any port.

So every solution has the same shape: **the client opens a connection, and the server uses it later.** The techniques differ in how long that connection lives and who may write on it.

### 1.2 Short polling: ask again and again

The page calls `GET /payments?after=41` every 5 seconds.

The cost is easy to calculate. Suppose 10,000 dashboards are open and each shop gets one payment per minute:

```text
requests per second = 10,000 clients / 5 s                  = 2,000 req/s
useful answers      = 10,000 payments / 60 s                =   167 per s
wasted              = (2,000 - 167) / 2,000                 =   92 %
average delay       = half the interval                     =   2.5 s
```

If you want a smaller delay, you pay proportionally more requests. Polling is still a good choice when a delay of 30 seconds is acceptable: it has no state, and every tool understands it.

### 1.3 Long polling: ask once, wait for the answer

The client sends the same request, but the server **does not answer until it has data** or until about 30 seconds pass. The client then immediately asks again.

```text
client                              server
  | GET /payments?after=41            |
  |---------------------------------->|   nothing new: keep the request open
  |                                   |   ... 12 s later, payment 42 arrives
  |<---------- 200 [payment 42] ------|
  | GET /payments?after=42            |
  |---------------------------------->|   wait again
```

The delay falls to about one network trip. The price is one complete HTTP request, with all its headers, per message, plus one open request per client on the server. Under a thread-per-request server each open request occupies a thread, so you need an async server.

### 1.4 Streaming: one response that never ends

An HTTP response may be sent in pieces. The server can answer `GET /events` with headers, keep the response open, and write a small text block whenever something happens. **Server-Sent Events (SSE)** is the standard format for this, and browsers have a built-in client for it. It works in **one direction only**: server to client. §4 shows it in detail.

### 1.5 WebSocket: both sides may write at any time

A **WebSocket** starts as one HTTP request and then turns the TCP connection into a two-way message channel. "Full-duplex" means both sides can send at the same moment without waiting for each other. After the start there are no HTTP headers: a short message costs 2 to 6 extra bytes instead of hundreds.

| Technique | How | Cost |
|---|---|---|
| **Short polling** | Client asks every N seconds | Wasteful; average delay is half the interval |
| **Long polling** | Server holds the request open until it has data, then the client asks again | Good delay; a full HTTP exchange per message; holds a connection anyway |
| **Streaming / SSE** | Server keeps the response open and writes events | Good, but **one-directional** |
| **WebSocket** | Upgrade to a persistent full-duplex channel over one TCP connection | **Bidirectional, very low per-message overhead**, but a stateful connection you must operate |

---

## 2. The upgrade handshake

### 2.1 Why it starts as HTTP

A completely new protocol on a new port would fail in practice. Company firewalls often allow only ports 80 and 443, and proxies expect HTTP there. So the designers let the connection **begin as a normal HTTP request** and then switch. It uses the usual ports, passes the usual load balancer, and carries the usual cookies.

A WebSocket address uses its own scheme: `ws://host/path` (port 80, no encryption) or `wss://host/path` (port 443, inside TLS). Use `wss://` in production. Besides secrecy, TLS hides the traffic from old proxies that would not understand it.

### 2.2 The request and the answer

The client sends:

```http
GET /ws HTTP/1.1
Host: example.com
Upgrade: websocket
Connection: Upgrade
Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==
Sec-WebSocket-Version: 13
Sec-WebSocket-Protocol: chat
```

The server agrees:

```http
HTTP/1.1 101 Switching Protocols
Upgrade: websocket
Connection: Upgrade
Sec-WebSocket-Accept: s3pPLMBiTxaQ9kYGzzhZRbK+xOo=
Sec-WebSocket-Protocol: chat
```

Line by line:

- `Upgrade: websocket` names the protocol the client wants to change to. It is a general HTTP/1.1 mechanism.
- `Connection: Upgrade` says the `Upgrade` header is meant for the *next* machine only, not to be forwarded blindly. This is why a reverse proxy must be configured to pass the upgrade on. In nginx that means `proxy_http_version 1.1;`, `proxy_set_header Upgrade $http_upgrade;` and `proxy_set_header Connection "upgrade";`. A missing setting here is the usual reason for "it works locally, but not behind nginx".
- `Sec-WebSocket-Key` is 16 random bytes in base64 (a text encoding for binary data). The client makes a new one for each connection.
- `Sec-WebSocket-Version: 13` is the only version in use. It is the one defined by RFC 6455, the WebSocket standard.
- `Sec-WebSocket-Protocol` is optional. The client lists **subprotocols** it can speak, which are names for the message format used inside the channel (for example `mqtt`, or `graphql-transport-ws`). The server picks one or omits the header.
- `101 Switching Protocols` is the success status. Any other status means there is no WebSocket: `401` for missing login, `403` for a forbidden origin, `404` for a wrong path.

**After the empty line that follows `101`, it is no longer HTTP.** The same TCP connection now carries WebSocket frames (§3).

### 2.3 What `Sec-WebSocket-Accept` proves

The server calculates it from the client's key:

**`Sec-WebSocket-Accept` = base64(SHA1(key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"))**

The long string is a fixed constant (a GUID, "globally unique identifier") written in the standard. SHA-1 is a hash function: any input gives a 20-byte fingerprint.

```python
import base64
import hashlib

GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"


def accept_value(key: str) -> str:
    digest = hashlib.sha1((key + GUID).encode("ascii")).digest()
    return base64.b64encode(digest).decode("ascii")


print(accept_value("dGhlIHNhbXBsZSBub25jZQ=="))
```

Output, the same value as in the answer above:

```text
s3pPLMBiTxaQ9kYGzzhZRbK+xOo=
```

Why do this calculation if everything in it is public? Because a server that knows nothing about WebSockets would never produce that value.

> **Why that exists is a good detail:** "It's not security — the GUID is public and the key isn't secret. It proves the server **understood** the WebSocket handshake rather than being a naive HTTP server or a cache that echoed something back. It prevents cross-protocol attacks where an attacker tricks a non-WebSocket server into producing a response that looks like a valid upgrade."

It is also **not authentication**. It says nothing about who the user is. That is your job (§5.6).

### 2.4 HTTP/2 and HTTP/3

HTTP/2 runs many exchanges ("streams") over one TCP connection, so one of them cannot take over the whole connection with `101`. RFC 8441 (2018) defines another way: an extended `CONNECT` request turns *one HTTP/2 stream* into a WebSocket channel. RFC 9220 does the same for HTTP/3. Support in proxies and Python servers is uneven, so most deployments still use the HTTP/1.1 upgrade and one TCP connection per WebSocket. Knowing that the option exists is enough.

### 2.5 The section in one minute

A WebSocket starts as an HTTP/1.1 `GET` with `Upgrade: websocket` and a random `Sec-WebSocket-Key`. The server answers **`101 Switching Protocols`** with `Sec-WebSocket-Accept`, a hash of the key and a fixed GUID. That proves the server understood the handshake; it is neither encryption nor login. Starting as HTTP lets it use ports 80/443 and existing proxies, if they are configured to forward the upgrade. From then on the connection carries frames, not HTTP.

---

## 3. Framing

### 3.1 Why frames are needed

TCP delivers bytes, not messages. If you send `{"a":1}` and `{"b":2}`, the receiver may read `{"a":1}{"b"` first and `:2}` later. Someone has to mark where each message ends (`foundations/03_networks_from_scratch.md` §3.4).

**WebSocket does this for you.** It is message-oriented: one `send` on one side becomes one complete `receive` on the other. It does so by putting a small header in front of each piece of data. Header plus data is a **frame**.

### 3.2 The frame header, bit by bit

```text
byte 0:  F R R R O O O O      F = FIN: this is the last frame of the message
                              R = reserved (one is used by the compression extension)
                              O = opcode: what kind of frame
byte 1:  M L L L L L L L      M = MASK: the payload is masked, a 4-byte key follows
                              L = length 0-125
                                  126 -> the real length is in the next 2 bytes
                                  127 -> the real length is in the next 8 bytes
then:    extended length (0, 2 or 8 bytes), mask key (0 or 4 bytes), payload
```

**Opcodes:**

| Opcode | Meaning |
|---|---|
| `0x0` | **Continuation**: another piece of a message that was split |
| `0x1` | **Text** (must be valid UTF-8) |
| `0x2` | **Binary** |
| `0x8` | **Close** (with a status code) |
| `0x9` | **Ping** |
| `0xA` | **Pong** |

The first three carry your data. The last three are **control frames**: at most 125 bytes, and allowed between the pieces of a split message, so a ping does not wait behind a large upload.

A long message can be **fragmented**: the first frame has opcode text or binary and `FIN=0`, the following ones have opcode `0x0`, and the last has `FIN=1`. Libraries join the pieces, so your code normally sees whole messages.

### 3.3 Build a frame by hand

```python
"""frames.py: build and read WebSocket frames by hand (standard library only)."""
import struct


def encode(payload: bytes, opcode: int, *, mask: bytes | None = None, fin: bool = True) -> bytes:
    first = (0x80 if fin else 0) | opcode
    mask_bit = 0x80 if mask else 0
    n = len(payload)
    if n < 126:
        head = struct.pack("!BB", first, mask_bit | n)
    elif n < 65_536:
        head = struct.pack("!BBH", first, mask_bit | 126, n)
    else:
        head = struct.pack("!BBQ", first, mask_bit | 127, n)
    if mask is None:
        return head + payload
    return head + mask + bytes(b ^ mask[i % 4] for i, b in enumerate(payload))


server = encode(b"Hello", 0x1)
client = encode(b"Hello", 0x1, mask=bytes.fromhex("37fa213d"))
print("server -> client:", server.hex(" "))
print("client -> server:", client.hex(" "))
print("200-byte message, header:", encode(b"x" * 200, 0x1)[:4].hex(" "))
```

Output:

```text
server -> client: 81 05 48 65 6c 6c 6f
client -> server: 81 85 37 fa 21 3d 7f 9f 4d 51 58
200-byte message, header: 81 7e 00 c8
```

`struct.pack("!BBH", …)` writes numbers as bytes: `!` means network byte order, `B` one byte, `H` two bytes, `Q` eight bytes.

Reading the first line: `81` is binary `1000 0001`, so FIN is set and the opcode is `1` (text). `05` is the length with no mask bit. Then the five letters of `Hello`. The whole overhead is **two bytes**.

In the second line, `85` is `05` plus the mask bit. The next four bytes `37 fa 21 3d` are the mask key. The payload is masked: `48 XOR 37 = 7f`, `65 XOR fa = 9f`, and so on. XOR ("exclusive or") combines bits so that applying the same key twice gives the original back. The overhead is six bytes.

In the third line, `7e` is 126, which means "read the next two bytes": `00 c8` is 200.

### 3.4 Why client frames are masked

**Client-to-server frames must be masked** with a new, unpredictable 4-byte key per frame. Server-to-client frames must not be. The key travels in the same frame, so everyone can read the message. What is it for?

Imagine there is an old proxy between browser and server that does not know WebSockets. It sees a TCP connection and tries to find HTTP in it. A malicious web page opens a WebSocket to the attacker's own server and sends text that looks exactly like `GET /script.js HTTP/1.1 …`. The attacker's server answers with something that looks like a JavaScript file. The confused proxy may store that answer as `/script.js` of some other site and give it to other users. This is **cache poisoning**.

The attacker needs to control the exact bytes on the wire. The browser picks a random mask that the page cannot see, so those bytes become unpredictable, and the attack fails.

> **Why masking exists** — another good "do you know *why*" answer: "It's not confidentiality — the mask key is sent in the clear in the same frame. It defends against **cache poisoning**: without it, an attacker in a browser could craft WebSocket payload bytes that a naive intermediary proxy would misinterpret as a new HTTP request and cache. Randomising the bytes makes that impossible to control. It's a defence against *infrastructure*, not against eavesdroppers."

Confidentiality comes from `wss://` (TLS).

### 3.5 Ping, pong and dead connections

A laptop goes to sleep, or a phone loses signal. No packet says goodbye. The server still has an open socket and believes the user is online. This is a **half-open connection**. The server only notices when it sends data and TCP gives up retransmitting, which can take many minutes.

TCP has its own idle check, *TCP keepalive*, but it is off unless the program enables it, and Linux waits **2 hours** by default before the first probe. That is too late.

There is a second problem in the middle of the path. Load balancers, routers and NAT devices keep a table of active connections and **delete entries that stay quiet**, often after 30 to 350 seconds. AWS's Application Load Balancer (ALB) closes a connection after **60 seconds** without data by default (configurable from 1 to 4,000 seconds). This is a very common cause of "our WebSockets keep dropping after a minute".

**Ping/pong solves both.** One side sends a ping frame; the other must answer with a pong that repeats the ping's payload. The traffic keeps the path open, and a missing pong reveals a dead peer.

```text
server                                  client
  |------------- ping -------------------->|
  |<------------ pong ---------------------|     t = 0 s     alive
  |                                        X     t = 3 s     phone loses signal
  |------------- ping --------------> ...        t = 20 s    no answer
  |                                              t = 40 s    timeout: close the socket
```

With an interval of 20 seconds and a timeout of 20 seconds, detection takes between 20 and 40 seconds. Those are the defaults of the Python `websockets` library and of Uvicorn (`--ws-ping-interval`, `--ws-ping-timeout`). **Rule: the ping interval must be clearly shorter than the shortest idle timeout on the path.** 20 seconds against ALB's 60 is fine.

One limitation: browsers answer pings automatically, but JavaScript cannot send a ping or see one. If the *page* must notice a dead server, send a small normal message such as `{"type":"heartbeat"}` from the server every 20 seconds, and let the page reconnect when none has arrived for 45.

### 3.6 Closing properly

Either side sends a **close frame** with a 2-byte status code and an optional reason. The other side answers with a close frame, and then TCP is closed. The codes you will meet:

| Code | Meaning | What the client should do |
|---|---|---|
| 1000 | Normal, finished | Nothing |
| 1001 | Going away: server restarts, or the page was closed | Reconnect after a random delay |
| 1006 | **Never sent.** Reported locally when the connection died without a close frame | Reconnect after a random delay |
| 1008 | Policy violation, often used for "not allowed" | Do not retry; get a new login |
| 1009 | Message too big | Fix the client |
| 1011 | Unexpected server error | Reconnect with backoff |
| 1013 | Try again later: overload, or a client that was too slow | Reconnect with backoff |

Many `1006` in your logs mean that something between the two sides is cutting connections. Check the idle timeouts first.

### 3.7 The section in one minute

WebSocket adds **message boundaries** on top of TCP. A frame has a 2-byte minimum header with the FIN flag, a 4-bit opcode, the mask bit and the length. Six opcodes: continuation, text, binary, close, ping, pong. Client frames are XOR-masked with a random key, to stop attackers from controlling the bytes that a confused proxy sees. Masking is not encryption. **Ping/pong keeps idle paths open and detects dead peers**, because TCP keepalive waits two hours and ALB cuts idle connections after 60 seconds.

---

## 4. WebSocket vs SSE vs polling — the decision

### 4.1 How Server-Sent Events work

SSE is one HTTP response of type `text/event-stream` that stays open. The body is plain text. Each event is a few `name: value` lines, and an empty line ends it:

```text
HTTP/1.1 200 OK
Content-Type: text/event-stream
Cache-Control: no-cache

retry: 3000

id: 41
event: payment
data: {"amount_minor": 4250, "currency": "CHF"}

: this line starts with a colon, so it is a comment (used as a heartbeat)

id: 42
event: payment
data: {"amount_minor": 990, "currency": "CHF"}
```

- `data` is the message. It is text; binary data would need base64.
- `event` is a name, so the page can register one function per event type.
- `id` is the position in the stream. The browser remembers the last one it received.
- `retry` tells the browser how many milliseconds to wait before reconnecting.

In the browser the whole client is this:

```js
const feed = new EventSource("/payments/stream");
feed.addEventListener("payment", (e) => console.log(e.lastEventId, e.data));
```

**When the connection drops, the browser reconnects by itself** and sends the header `Last-Event-ID: 42`. The server can then continue at 43.

Be exact about who does what here. The browser remembers the position and sends it. **The server must still store the events and replay them.** `Last-Event-ID` is a standard way to ask, not a storage system.

### 4.2 An SSE endpoint in FastAPI

FastAPI has built-in SSE support since version 0.135:

```python
"""sse.py: a payment feed with Server-Sent Events (needs FastAPI 0.135 or newer)."""
import asyncio
from collections.abc import AsyncIterable
from typing import Annotated

from fastapi import FastAPI, Header
from fastapi.sse import EventSourceResponse, ServerSentEvent

app = FastAPI()
events: list[str] = [f"payment-{n} captured" for n in range(1, 6)]     # stands for a database table


@app.get("/payments/stream", response_class=EventSourceResponse)
async def stream(last_event_id: Annotated[int, Header()] = 0) -> AsyncIterable[ServerSentEvent]:
    cursor = last_event_id
    while True:
        for number, text in enumerate(events[cursor:], start=cursor + 1):
            yield ServerSentEvent(data=text, event="payment", id=str(number))
            cursor = number
        await asyncio.sleep(1)
```

Reading it:

- The function is an async generator. Each `yield` becomes one event on the wire.
- `last_event_id: Annotated[int, Header()]` reads the `Last-Event-ID` header. FastAPI converts underscores to hyphens. The value is 0 on the first visit.
- The loop sends everything after the cursor, then sleeps and looks again. A real service would wait for a notification instead of sleeping.
- FastAPI sends a comment line every 15 seconds when nothing else happens, which keeps idle connections open. It also sets `Cache-Control: no-cache` and `X-Accel-Buffering: no`. The second header tells nginx not to collect the response in a buffer. **Buffering in a proxy is the most common SSE bug**: everything works locally, and in production the events arrive in one block minutes later.

Test the resume from a terminal. `-N` tells curl to print data as it arrives, and `-H` adds a header:

```bash
curl -N -H "Last-Event-ID: 3" http://localhost:8000/payments/stream
```

Expected output, then silence with a heartbeat comment every 15 seconds:

```text
event: payment
data: "payment-4 captured"
id: 4

event: payment
data: "payment-5 captured"
id: 5
```

(The order of the lines inside one event does not matter.)

### 4.3 The limits of SSE

- **One direction.** The client uses ordinary `POST` requests to send. For many applications that is an advantage: those requests keep their validation, logging and status codes.
- **Connection limit on HTTP/1.1.** Browsers open about 6 connections per host. Six tabs with one SSE stream each use them all, and the seventh tab hangs. Over HTTP/2 the streams share one connection, and the problem disappears. So serve SSE over HTTP/2.
- **No custom headers.** `EventSource` cannot send `Authorization`. Use a cookie, or read the stream with `fetch()` and lose the automatic reconnection.
- **It gives up on errors.** The browser reconnects after a lost connection, but not after an HTTP error status such as `401` or `500`. The status `204` is the official way to say "stop reconnecting".

### 4.4 The comparison

| | **WebSocket** | **Server-Sent Events** | **Long polling** |
|---|---|---|---|
| Direction | **Bidirectional** | **Server → client only** | Both (awkwardly) |
| Protocol | Own framing after upgrade | **Plain HTTP** (`text/event-stream`) | Plain HTTP |
| Reconnection | **You implement it** | **Automatic in the browser, which sends `Last-Event-ID`**; you store and replay | Natural: every request is a new start |
| Proxy/CDN friendly | Needs upgrade support | **Good**, if response buffering is off | Yes |
| Binary | ✅ | ❌ text only (base64 if needed) | ✅ |
| HTTP/2 multiplexing | Rare in practice (RFC 8441); normally its own connection | ✅ | ✅ |
| Client heartbeat | Ping/pong frames | Comment lines | The timeout of each request |
| Browser support | All current browsers | All current browsers (never Internet Explorer) | Everything |

> 🎯 **The answer that shows judgement — most candidates reach straight for WebSockets:**
>
> "I'd start by asking whether I actually need bidirectional communication, because **most 'real-time' features are server-push only** — notifications, live dashboards, progress bars, price tickers. For those, **Server-Sent Events is the better choice and it's underused**: it's plain HTTP so it goes through existing proxies, it multiplexes over HTTP/2 rather than using a dedicated connection, and **the browser reconnects automatically and tells the server the last event it saw via `Last-Event-ID`**, so the server can replay what was missed. With WebSockets I'd be writing the reconnect-with-backoff logic myself and probably getting the edge cases wrong.
>
> **WebSockets earn their complexity when the client also sends frequently** — chat, collaborative editing, multiplayer, or a trading interface. And for binary payloads, since SSE is text-only.
>
> **Long polling I'd only use for legacy compatibility.**
>
> The nuance for a payments context: for something like a POS terminal receiving transaction status, the connection is usually already MQTT rather than either of these — which is a different set of trade-offs again."

### 4.5 The section in one minute

Ask first: **does the client need to push often, or only the server?** Server only → SSE: plain HTTP, automatic reconnect with `Last-Event-ID`, works with HTTP/2, but text only and one-way. Both → WebSocket: two-way and binary, but you write reconnection, resume, heartbeats and authentication yourself. Data that may be 30 seconds old → plain polling is fine. In all three push techniques, someone must store events if a client may not miss any.

---

## 5. ⚠️ Scaling WebSockets — the question that separates candidates

### 5.1 Why adding a second instance breaks the application

An HTTP request can go to any instance, because the state is in the database. A WebSocket is different: **it is an open socket inside one process.** User A is connected to instance 1 and user B to instance 3. A sends a message for B. Instance 1 looks through its own sockets and does not find B.

```text
        ┌──────────┐
   A ──▶│ instance1│      how does instance1 deliver to B?
        └──────────┘
        ┌──────────┐
   B ──▶│ instance3│
        └──────────┘
```

It is a nasty bug because nothing fails. With one instance in development it works. In production with three instances, about two of three messages between random users disappear without an error.

"Sticky sessions" (the load balancer sends a returning client to the same instance) do not help. A WebSocket already stays on one instance for its whole life. The problem is that A and B are on *different* ones.

### 5.2 The solution: a shared backplane

**A shared pub/sub system connects the instances.** Pub/sub ("publish/subscribe") means that a sender publishes a message under a channel name, and every subscriber of that channel receives a copy (`week4_architecture/02_pubsub_messaging.md` §1). In this role it is called a **backplane**.

```text
   A ──▶ instance1 ──publish──▶ ┌──────────────┐ ──▶ instance3 ──▶ B
                                │ Redis Pub/Sub│
                                │  or NATS /   │ ──▶ instance1 ──▶ its own clients
                                │  Kafka       │
                                └──────────────┘
   every instance subscribes; whoever holds the recipient's socket delivers
```

Instance 1 does not need to know where B is. It publishes to the channel `room:42`. All instances receive the message, and each one writes it to its local sockets in that room. Instance 1 receives its own message back too, so local and remote delivery use the same code.

### 5.3 A complete implementation

```python
"""chat.py: rooms that work across several instances (FastAPI + Redis Pub/Sub)."""
import asyncio
import contextlib
from collections import defaultdict
from collections.abc import AsyncIterator

import redis.asyncio as redis
from fastapi import FastAPI, WebSocket, WebSocketDisconnect

MAX_QUEUED = 100
SEND_TIMEOUT_S = 5
type Outbox = asyncio.Queue[str | None]          # None means "close this client"

rooms: defaultdict[str, set[Outbox]] = defaultdict(set)      # only the sockets of THIS instance
bus = redis.Redis(host="localhost", decode_responses=True)


def deliver(room: str, text: str) -> None:
    """Hand one message to every local client of the room. Never waits for a slow one."""
    for outbox in list(rooms.get(room, ())):     # .get: do not create an entry for a foreign room
        try:
            outbox.put_nowait(text)
        except asyncio.QueueFull:
            print(f"dropping a slow client in room {room}")
            rooms[room].discard(outbox)
            while not outbox.empty():
                outbox.get_nowait()
            outbox.put_nowait(None)


async def listen_to_bus() -> None:
    """One Redis subscription for the whole instance, however many sockets it holds."""
    while True:
        try:
            async with bus.pubsub() as pubsub:
                await pubsub.psubscribe("room:*")
                async for msg in pubsub.listen():
                    if msg["type"] == "pmessage":
                        deliver(msg["channel"].removeprefix("room:"), msg["data"])
                        await asyncio.sleep(0)   # give the writer tasks a turn
        except redis.ConnectionError:
            await asyncio.sleep(1)               # messages published meanwhile are lost


async def write_to_socket(sock: WebSocket, outbox: Outbox) -> None:
    try:
        while (text := await outbox.get()) is not None:
            async with asyncio.timeout(SEND_TIMEOUT_S):
                await sock.send_text(text)
    except TimeoutError:
        pass                                     # the client stopped reading
    except WebSocketDisconnect:
        return                                   # it left; the reader loop cleans up
    await sock.close(code=1013, reason="client too slow")


@contextlib.asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    task = asyncio.create_task(listen_to_bus())
    yield
    task.cancel()


app = FastAPI(lifespan=lifespan)


@app.websocket("/ws/{room}/{user}")
async def chat(sock: WebSocket, room: str, user: str) -> None:
    await sock.accept()
    outbox: Outbox = asyncio.Queue(maxsize=MAX_QUEUED)
    rooms[room].add(outbox)
    writer = asyncio.create_task(write_to_socket(sock, outbox))
    try:
        while True:
            text = await sock.receive_text()
            await bus.publish(f"room:{room}", f"{user}: {text}")
    except WebSocketDisconnect:
        pass
    finally:
        rooms[room].discard(outbox)
        writer.cancel()
```

The parts that matter:

1. **One Redis subscription per instance**, started once in `lifespan` (the FastAPI hook that runs at startup and shutdown). A frequent mistake is to subscribe inside the WebSocket handler. Then an instance with two clients in a room has two subscriptions, each one forwards to both clients, and everybody sees every message twice.
2. `psubscribe("room:*")` subscribes to a *pattern*, so the instance receives all rooms. That is simple and enough for small systems. With thousands of rooms, subscribe to a room when its first local client joins and unsubscribe when the last one leaves. Otherwise every instance processes all traffic.
3. **Each client has its own bounded queue** (`outbox`) and its own writer task. `deliver` puts the message in the queue and never waits, so one slow phone cannot delay the others. §5.4 explains the limit.
4. The receive loop also detects the end of the connection. `receive_text()` raises `WebSocketDisconnect`, and `finally` removes the client. Without this cleanup, dead entries collect in `rooms`.
5. **Redis Pub/Sub does not store anything.** If an instance is disconnected from Redis for one second, the messages of that second are lost for its clients. That is acceptable for typing indicators, and not for payment events. §5.5 fixes it.

Which backplane? Redis Pub/Sub if you already run Redis. NATS is a small messaging server made for this pattern. Kafka or Redis Streams if you also need the history for replay.

### 5.4 Backpressure: the slow client

**Backpressure** means that a slow receiver makes the sender slow down, instead of letting data pile up between them.

A user on a train receives 2 KB/s, while your server produces 20 KB/s for that user. TCP's flow control stops the server from sending more than the phone accepts. The remaining 18 KB/s stay **in your server's memory**. After one hour:

```text
18 KB/s × 3,600 s = 64,800 KB ≈ 65 MB for one client
500 such clients  ≈ 32 GB
```

The process is killed for using too much memory, and all users of that instance lose their connection because of a few slow phones.

The rule is: **bound the queue and decide in advance what happens when it is full.** There are three policies:

| Policy | Good for |
|---|---|
| Drop old messages, keep the newest | Prices, positions, presence: only the latest value matters |
| Merge messages (send "3 updates" once) | Notifications, dashboards |
| **Disconnect the client** and let it reconnect and resume | Events that must not have holes |

`chat.py` uses the third one. When 100 messages are waiting, the client is removed. A client that accepts nothing for 5 seconds is closed with code 1013.

### 5.5 Not losing events across reconnects

A WebSocket has no memory: anything the server pushes while a client is reconnecting is gone. The standard fix is the same idea that SSE has built in:

1. The server gives every event an **increasing sequence number** per stream.
2. It keeps a short **replay buffer**: the last N events or the last few minutes. With several instances the buffer must be shared; a Redis Stream works well, because it is an ordered log with ids (`XADD` appends, `XREAD` reads everything after a given id).
3. On reconnect the client sends its **last seen sequence number**. The server replays everything after it, then continues live.
4. If the gap is older than the buffer, the server says so, and the client loads the current state again over REST.

Here is a complete server with the buffer in memory. The trick is that replay and live delivery are the *same loop*: each connection has a cursor and always asks for "everything after my cursor". So nothing can be lost or doubled in the moment between "replay finished" and "live started".

```python
"""resume_server.py: every event has a number; a client continues from the last one it saw."""
import asyncio
import json
from collections import deque

from websockets.asyncio.server import ServerConnection, serve
from websockets.exceptions import ConnectionClosed


class EventLog:
    """The last `size` events, numbered 1, 2, 3, ..."""

    def __init__(self, size: int = 1_000) -> None:
        self._events: deque[tuple[int, str]] = deque(maxlen=size)
        self.newest = 0
        self._changed = asyncio.Condition()

    async def append(self, data: str) -> None:
        async with self._changed:
            self.newest += 1
            self._events.append((self.newest, data))
            self._changed.notify_all()

    async def after(self, last_seq: int) -> tuple[bool, list[tuple[int, str]]]:
        """Wait until something newer than last_seq exists. Return (gap, events)."""
        async with self._changed:
            await self._changed.wait_for(lambda: self.newest > last_seq)
            oldest = self._events[0][0]
            gap = last_seq + 1 < oldest
            return gap, [(seq, data) for seq, data in self._events if seq > last_seq]


log = EventLog()


async def handler(ws: ServerConnection) -> None:
    hello = json.loads(await ws.recv())          # {"last_seq": 41}, or null for "only new events"
    cursor: int = log.newest if hello["last_seq"] is None else hello["last_seq"]
    try:
        while True:
            gap, events = await log.after(cursor)
            if gap:
                await ws.send(json.dumps({"type": "resync"}))
            for seq, data in events:
                await ws.send(json.dumps({"type": "event", "seq": seq, "data": data}))
                cursor = seq
    except ConnectionClosed:
        pass


async def produce(rate_per_s: float) -> None:
    n = 0
    while True:
        n += 1
        await log.append(f"payment-{n}")
        await asyncio.sleep(1 / rate_per_s)


async def main() -> None:
    async with serve(handler, "127.0.0.1", 8765):
        await produce(rate_per_s=20)


if __name__ == "__main__":
    asyncio.run(main())
```

How it works:

- `deque(maxlen=1000)` is a list that throws away its oldest element when it is full. That is the replay buffer.
- `asyncio.Condition` lets many tasks sleep until something changes. `append` calls `notify_all()`, and each waiting connection wakes up and checks whether there is something newer than its cursor.
- `gap` is true when the client's next event has already left the buffer.
- A slow client needs no queue here. Its cursor falls behind. If it falls behind by more than 1,000 events, it gets `resync`. Memory use stays bounded.

And the client:

```python
"""resume_client.py [--no-resume]: reconnect with jitter, continue from last_seq, count gaps."""
import asyncio
import json
import random
import sys

from websockets.asyncio.client import connect
from websockets.exceptions import WebSocketException

URI = "ws://127.0.0.1:18765"            # the fault proxy, not the server
RESUME = "--no-resume" not in sys.argv


def reconnect_delay(attempt: int, base: float = 2.0, cap: float = 30.0) -> float:
    return random.uniform(0, min(cap, base * 2 ** min(attempt, 10)))


async def main() -> None:
    last_seq: int | None = None
    received = missed = attempt = 0
    while True:
        try:
            async with connect(URI) as ws:
                await ws.send(json.dumps({"last_seq": last_seq if RESUME else None}))
                async for raw in ws:
                    attempt = 0                          # data flows, so the connection is healthy
                    msg = json.loads(raw)
                    if msg["type"] == "resync":
                        print("gap older than the buffer: reload state over REST")
                        continue
                    if last_seq is not None:
                        if msg["seq"] <= last_seq:
                            continue                     # duplicate: already applied
                        missed += msg["seq"] - last_seq - 1
                    last_seq = msg["seq"]
                    received += 1
        except (OSError, WebSocketException):
            pass
        delay = reconnect_delay(attempt)
        attempt += 1
        print(f"disconnected: received={received} missed={missed}, retry in {delay:.2f}s")
        await asyncio.sleep(delay)


if __name__ == "__main__":
    asyncio.run(main())
```

This is the last line of each after 20 seconds, with 20 events per second and a proxy that cuts every connection after 3 seconds. (Example numbers; yours will differ a little. §6 step 7 shows how to run it.)

```text
with resume:     disconnected: received=332 missed=0, retry in 1.73s
--no-resume:     disconnected: received=287 missed=67, retry in 0.58s
```

Clients must also tolerate **duplicates**: an event can arrive again after the client processed it but before it saved its position. So they apply events by sequence number and ignore old numbers. Drill D8.5 measures missed events per minute before and after this.

### 5.6 Authentication and the Origin check

The browser's `new WebSocket(url)` **cannot set headers**, so the usual `Authorization: Bearer …` is impossible. (Other clients, such as Python programs, can set headers.) The options:

| Method | Problem |
|---|---|
| Token in the URL: `wss://…/ws?token=…` | URLs are written to access logs, proxies and monitoring tools. A long-lived token leaks. |
| **Session cookie** | The browser sends it automatically, even when *another* site opens the socket. You must check `Origin`. |
| **One-time ticket** | One extra request, otherwise clean |
| First message contains the token | The connection is open before login: set a short timeout and close if nothing valid arrives |

The one-time ticket works like this. The page calls `POST /ws-ticket` with its normal login. The server stores a random value in Redis for 30 seconds and returns it. The page opens `wss://…/ws?ticket=<value>`. The server reads and deletes the value in one step (`GETDEL` in Redis). If the ticket appears in a log, it is already used.

**The Origin check** matters for cookies. The browser's same-origin rules (CORS) do **not** apply to WebSockets. A malicious page can open a socket to your server, and the browser attaches your user's cookie. This attack is called *cross-site WebSocket hijacking*. The browser always sends the header `Origin: https://the-page-that-asked`, and a page cannot change it. So the server compares it with a list of allowed origins and rejects the handshake otherwise.

Also plan for long life. A socket that opened yesterday may belong to a user who was blocked today. Check the token's expiry on a timer, or close the sockets of a user when permissions change.

### 5.7 Deploys and the reconnect storm

A new version of your service replaces the old processes. Every WebSocket on them drops. If 30,000 clients reconnect in the same second, each one needs a TLS handshake, a login check and perhaps a database query for its initial state. The new instances are overloaded, connections time out, the clients retry, and the overload continues. You attacked your own system. This is a **thundering herd**.

Two measures:

**Jittered backoff in the client.** *Exponential backoff* means that the maximum wait doubles after each failure. *Jitter* means that the real wait is random between zero and that maximum:

```python
import random


def reconnect_delay(attempt: int, base: float = 2.0, cap: float = 30.0) -> float:
    """Full jitter: a random delay between 0 and an exponentially growing ceiling."""
    return random.uniform(0, min(cap, base * 2 ** min(attempt, 10)))
```

A simulation with 10,000 clients shows why the random part matters more than the waiting:

```text
fixed 5 s delay, busiest second:    10000
random 0-30 s delay, busiest second: 376
```

With a fixed delay everyone comes back together, only 5 seconds later.

How wide should the window be? Calculate it. With 30,000 clients and three instances that can each accept 500 connections per second, the window must be at least 30,000 / 1,500 = **20 seconds**. The first window of `reconnect_delay` is only 2 seconds, which is right for one user in a tunnel and wrong for a deploy. So let the server help: before closing, send a message such as `{"type":"reconnect","within_s":30}`.

**Graceful drain in the server.** On shutdown (`SIGTERM`, the signal that asks a process to stop):

1. Report "not ready" in the health check, so the load balancer sends no new connections.
2. Close the existing sockets **in small groups** with code 1001 over the drain period, not all at once.
3. Exit when they are gone or the grace period ends. In Kubernetes that is `terminationGracePeriodSeconds`, 30 by default. Increase it if the drain needs longer.

Replace instances one after another, not together.

### 5.8 The operational checklist

**Name several of these and you're clearly experienced:**

| Concern | Answer |
|---|---|
| **Cross-instance delivery** | Pub/sub backplane — Redis, NATS, Kafka (§5.2) |
| **Sticky sessions** | Not needed *with* a backplane and shared replay buffer. Needed only if a fallback such as long polling keeps state in one instance |
| **Connection limits** | Each connection is a **file descriptor** (the number by which the OS identifies an open file or socket) plus memory. The default limit per process is often 1,024; raise it with `ulimit -n` or in the service unit. A well-tuned async process can hold tens of thousands; measure your own memory per connection |
| **LB idle timeout** | ALB default 60 s — **heartbeat more often than that** (§3.5) |
| **Balancing** | New connections go to new instances, old ones stay. After scaling out, the old instances are still full. Autoscale on *connection count*, not on CPU, and close connections after some hours so that they spread |
| **Deployment** | Drain + jittered backoff (§5.7) |
| **Backpressure** | Bounded queue, then drop or disconnect (§5.4) |
| **Authentication** | Cookie + Origin check, or a one-time ticket (§5.6) |
| **Presence** ("who's online") | Shared state, not per-instance memory. Each instance writes `online:<user>` in Redis with a 60 s expiry and renews it every 20 s. If the instance crashes, the entries expire on their own |
| **Monitoring** | Open connections, connects per second, closes by code, queue length, dropped clients |

> 🎯 **"The thing that surprises people about WebSockets isn't the protocol, it's the operations.** A deploy disconnects every user on an instance, so you need graceful drain and reconnect with jittered backoff — without jitter, every client reconnects at the same instant and you've DDoSed yourself on startup. And backpressure is a real memory-exhaustion risk: if a client stops reading, the server's send buffer grows without bound, so you have to cap it and decide whether to drop messages or the connection."

### 5.9 When to buy it

**Managed alternatives worth naming:** AWS API Gateway WebSocket API, Ably, Pusher, or Soketi (open source, compatible with Pusher's protocol). With API Gateway, AWS holds the connections. It calls your Lambda function for three standard routes: `$connect` (someone arrived; accept or reject), `$disconnect`, and `$default` (a message came in). To push, your backend sends an HTTP request with the connection id. Your code holds no sockets, so deploys disconnect nobody.

*"For a small team I'd seriously consider managed, because the operational surface is the expensive part, not the protocol."*

### 5.10 The section in one minute

A socket lives in one process, so a message for a user on another instance needs a **pub/sub backplane**: publish once, every instance delivers to its own sockets. Then the operations: **heartbeats** shorter than the load balancer's idle timeout, a **bounded queue** per client, **sequence numbers and a replay buffer** for lost events, **jittered reconnects and a slow drain** for deploys, a **cookie with Origin check or a one-time ticket** for login, and shared state with expiry for presence.

---

## 6. Lab

**Goal:** see the handshake, reproduce the multi-instance bug, fix it, and watch each failure from §3 and §5 happen. About two hours.

**Setup.** You need `uv` and Docker (only for Redis). `fault_proxy.py` is in this repo under `practice/harness/`.

```bash
uv init ws-lab && cd ws-lab
uv add fastapi "uvicorn[standard]" websockets redis
docker run --rm -d --name ws-redis -p 6379:6379 redis:8
```

`uvicorn[standard]` includes the WebSocket support. The plain `uvicorn` package answers every WebSocket request with an error.

**Step 1. Echo server and the handshake.** Save as `echo.py`:

```python
from fastapi import FastAPI, WebSocket, WebSocketDisconnect

app = FastAPI()


@app.websocket("/ws")
async def echo(sock: WebSocket) -> None:
    await sock.accept()
    try:
        while True:
            await sock.send_text(await sock.receive_text())
    except WebSocketDisconnect:
        print("client left")
```

Start it with `uv run uvicorn echo:app --port 8000`. In a second terminal, send the handshake by hand:

```bash
curl -i -N --http1.1 --max-time 2 \
     -H "Connection: Upgrade" -H "Upgrade: websocket" \
     -H "Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==" \
     -H "Sec-WebSocket-Version: 13" http://localhost:8000/ws
```

`-i` prints the response headers, `--http1.1` forces the version that supports `Upgrade`, and `--max-time 2` stops curl after two seconds, because the connection would otherwise stay open. Expected (the header order may differ):

```text
HTTP/1.1 101 Switching Protocols
Upgrade: websocket
Connection: Upgrade
Sec-WebSocket-Accept: s3pPLMBiTxaQ9kYGzzhZRbK+xOo=
```

It is the value from §2.3, because the key is the same. curl then reports a timeout, which is fine. Now talk to the server with the interactive client that comes with the library, and type a line:

```bash
uv run python -m websockets ws://localhost:8000/ws
```

(`websocat ws://localhost:8000/ws` is a popular alternative, installed with `brew install websocat`.) You can also open the browser's developer tools, tab *Network*, filter *WS*, and see each frame.

**Step 2. Broadcast in one process.** Save as `broadcast.py`:

```python
from fastapi import FastAPI, WebSocket, WebSocketDisconnect

app = FastAPI()
clients: set[WebSocket] = set()


@app.websocket("/ws/{user}")
async def chat(sock: WebSocket, user: str) -> None:
    await sock.accept()
    clients.add(sock)
    try:
        while True:
            text = await sock.receive_text()
            for other in list(clients):
                await other.send_text(f"{user}: {text}")
    except WebSocketDisconnect:
        pass
    finally:
        clients.discard(sock)
```

Run it on port 8001. Connect `ws://localhost:8001/ws/ana` and `ws://localhost:8001/ws/bo` from two terminals. Both see every message.

**Step 3. Break it.** Start a second instance of `broadcast.py` on port 8002. Connect ana to 8001 and bo to 8002. **Bo sees nothing, and no error appears anywhere.** This failure is the lesson.

**Step 4. Fix it.** Stop both instances. Save `chat.py` from §5.3 and start it twice:

```bash
uv run uvicorn chat:app --port 8001
uv run uvicorn chat:app --port 8002
```

Connect to `ws://localhost:8001/ws/room1/ana` and `ws://localhost:8002/ws/room1/bo`. The messages cross now. If they do not, check Redis with `docker exec ws-redis redis-cli PING`, which must print `PONG`. To watch the backplane, run `docker exec -it ws-redis redis-cli PSUBSCRIBE 'room:*'`.

**Step 5. Detect a dead client.** Restart `echo.py` with short heartbeats:

```bash
uv run uvicorn echo:app --port 8000 --ws-ping-interval 5 --ws-ping-timeout 5
```

Connect a client in another terminal. In a third terminal, freeze it. `kill -STOP` pauses a process without closing its sockets, which looks to the server like a phone without signal:

```bash
pkill -STOP -f "websockets ws://localhost:8000"
```

The server gives up after 5 to 10 seconds: up to 5 until the next ping, plus 5 without a pong. Then it prints `client left`; closing a socket whose other end is silent can add some seconds. `pkill -CONT -f …` with the same text wakes the client up, and it finds its connection closed. Repeat with `--ws-ping-interval 600`: now the server believes for up to ten minutes that the frozen client is online.

**Step 6. The slow client.** Keep one instance of `chat.py` running on 8001. Connect a client to `room1` and freeze it as in step 5 (`pkill -STOP -f "websockets ws://localhost:8001"`). Then publish 200 MB directly into Redis, with `flood.py`:

```python
import time

import redis

bus = redis.Redis()
for _ in range(2_000):
    bus.publish("room:room1", "x" * 100_000)
    time.sleep(0.01)
```

Expected: after the kernel's socket buffers and the 100-message queue are full, the server prints `dropping a slow client in room room1`. Now see the alternative. Set `MAX_QUEUED = 0` (for `asyncio.Queue` that means unlimited) and `SEND_TIMEOUT_S = 3600`, restart with `--ws-ping-interval 600`, and repeat. Watch the memory of the server, in kilobytes:

```bash
while true; do ps -o rss= -p "$(pgrep -f 'uvicorn chat:app' | tail -1)"; sleep 1; done
```

It grows by about 10 MB per second, because of a single client that does not read.

**Step 7. Reconnect and resume.** Save the two programs from §5.5. In three terminals:

```bash
uv run python resume_server.py
uv run python /path/to/repo/practice/harness/fault_proxy.py --listen 18765 --target 127.0.0.1:8765 --reset-after-s 3
uv run python resume_client.py
```

The proxy listens on 18765, forwards to the server, and cuts every connection after 3 seconds. `missed` stays 0. Stop the client and start it with `--no-resume`: `missed` grows with each reconnect, by about 20 events per second of waiting.

**Step 8. The same feed with SSE.** Run `sse.py` from §4.2 with uvicorn and use the curl command shown there. Compare the amount of code with step 7. The SSE version has no reconnect loop, no framing and no heartbeat of its own.

**What to conclude:** the protocol took five minutes. Steps 3, 5, 6 and 7 are the real work, and they are what the interviewer asks about.

Clean up with `docker stop ws-redis`.

---

## 7. 🎯 Interview answers

**Q: "How do WebSockets work?"**

> "It starts as an HTTP/1.1 GET with `Upgrade: websocket` and a random key. The server answers 101 and returns a hash of the key, which proves that it speaks the protocol. After that the TCP connection carries frames: a small header with an opcode and a length, so message boundaries are preserved. Both sides can send at any time. Client frames are masked to protect badly written proxies from cache poisoning, and ping/pong frames keep the connection alive and detect dead peers."

**Q: "WebSockets vs SSE vs polling?"** → §4.4. **Lead with "do I actually need bidirectional?"**

**Q: "How do you scale WebSockets across multiple servers?"** **This is the differentiator question.**

> "The connection lives in one process, so a message for a user on another instance needs a backplane. Each instance subscribes to Redis Pub/Sub or NATS, and whoever holds the socket delivers. That is the easy half. The other half is operations: heartbeats shorter than the load balancer's idle timeout, a bounded send queue per client so a slow phone can't exhaust memory, sequence numbers with a replay buffer because Pub/Sub doesn't store anything, and draining slowly on deploy with jittered reconnects."

**Q: "How do you authenticate a WebSocket?"** → Browsers can't set custom headers on the handshake, so: a cookie (works, but **check `Origin`**, because CORS does not cover WebSockets), a token in the query string (**leaks into access logs — use a single-use ticket**), or authenticate as the first message after connecting and close if it fails.

**Q: "What happens on deploy?"** → Every connection on the replaced instance drops. Stop accepting new ones, close the old ones in groups with code 1001, and tell clients over how many seconds to spread their reconnects. Clients use jittered backoff and resume from their last sequence number.

**Q: "A user says the live updates stop after about a minute. Where do you look?"** → An idle timeout on the path. Look at the close codes: `1006` at a regular interval points to a proxy or load balancer. ALB's default is 60 seconds and nginx's `proxy_read_timeout` is also 60 seconds. Send heartbeats every 20–30 seconds.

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
14. A client was offline for 10 seconds. How does it get the events it missed, and what happens if it was offline for an hour?
15. Your WebSocket uses a session cookie. Which attack must you prevent, and how?

<details markdown="1">
<summary><strong>Answers</strong></summary>

**1.** As an HTTP/1.1 `GET` request with `Upgrade: websocket`, `Connection: Upgrade`, `Sec-WebSocket-Version: 13` and a random `Sec-WebSocket-Key`. Success is `101 Switching Protocols`. After it, the TCP connection carries WebSocket frames.

**2.** It is base64(SHA-1(key + fixed GUID)). It proves that the server understood the WebSocket handshake and is not a plain HTTP server or a cached answer. It is not encryption, not authentication and not secret.

**3.** So that a malicious page cannot choose the exact bytes on the wire. Otherwise it could send text that looks like an HTTP request, and an old proxy might cache a false response (cache poisoning). The key is in the frame, so masking hides nothing from an eavesdropper.

**4.** Continuation `0x0`, text `0x1`, binary `0x2`, close `0x8`, ping `0x9`, pong `0xA`.

**5.** TCP keepalive is off by default, and on Linux it waits 2 hours before the first probe. Load balancers and NAT devices drop quiet connections after a minute or a few minutes. Ping/pong every 20–30 seconds keeps the path open and shows within seconds that the peer is dead.

**6.** 60 seconds without data, configurable from 1 to 4,000. A WebSocket that is quiet for longer gets closed by the load balancer, although both ends are healthy. The ping interval must be shorter.

**7.** It is plain HTTP, so proxies, logging and authentication by cookie work as usual. The browser reconnects automatically and sends `Last-Event-ID`. Several streams share one connection over HTTP/2. Also valid: less code on both sides. It fits when only the server pushes.

**8.** Reconnection in the browser, and a standard way to tell the server the last event received. Event names and a server-controlled retry delay are included too. Storing and replaying the events is still your work.

**9.** Each socket lives inside one process, so instance 1 cannot reach a user connected to instance 2, and the message disappears silently. Solution: a pub/sub backplane. Instance 1 publishes, all instances receive, and the one with the recipient's socket delivers.

**10.** Any four of: idle timeouts and heartbeats, backpressure from slow clients, draining on deploy, reconnect storms, file descriptor and memory limits, uneven balance after scaling out, authentication and token expiry, presence, replay of missed events, monitoring by close code.

**11.** The client reads more slowly than the server produces. The unsent data collects in the server's memory: 18 KB/s of surplus is 65 MB per hour for one client. Without a limit the process runs out of memory and everyone on it is disconnected. Limit the queue, then drop old messages, merge them, or disconnect the client.

**12.** After a deploy or an outage, all clients lose their connection at the same moment. With equal delays they all return at the same moment and overload the server again. A random delay spreads them: in the simulation the busiest second fell from 10,000 connections to 376.

**13.** Browsers cannot set an `Authorization` header on the handshake. Use a session cookie plus an `Origin` check, a one-time ticket in the URL, or a login message right after connecting. A normal token in the URL is written to access logs and monitoring tools, where others can read and reuse it.

**14.** Events have sequence numbers and the server keeps a replay buffer. The client reconnects with its last number and receives everything after it. After an hour the buffer no longer contains the next event. The server tells the client, and the client loads the current state over REST and continues live from there.

**15.** Cross-site WebSocket hijacking: another website opens a socket to your server, and the browser attaches the user's cookie. CORS does not protect WebSockets. Compare the `Origin` header with a list of allowed origins during the handshake. `SameSite` cookies help as a second layer.

</details>

**Tomorrow: MQTT — the protocol you use in production.**
