# Day 3 — HTTP

> Week 3 Day 20 covered methods, status codes, and versions at survey level. **Today is caching, conditional requests, and the semantics that actually cause production bugs.**

**What you need first:** `tooling/01_tcp_udp_quic.md` §1 and §2 (streams, framing, the cost of a connection). HTTP is defined in RFC 9110 (the meaning of methods, codes and headers) and RFC 9111 (caching). The versions 1.1, 2 and 3 only differ in how the same messages are put on the wire.

---

## 1. Method semantics — the two properties that matter

### 1.1 What an HTTP message looks like

HTTP (Hypertext Transfer Protocol) is a protocol of requests and responses. In version 1.1 both are text. You can write a request by hand and send it through a socket:

```python
import http.server
import socket
import threading

class Handler(http.server.BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def do_GET(self) -> None:
        body = b'{"status": "ok"}'
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, format: str, *args: object) -> None:
        pass

server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler)
threading.Thread(target=server.serve_forever, daemon=True).start()

request = (
    "GET /health?verbose=1 HTTP/1.1\r\n"
    "Host: api.example.test\r\n"
    "Accept: application/json\r\n"
    "Connection: close\r\n"
    "\r\n"
)
with socket.create_connection(server.server_address) as s:
    s.sendall(request.encode("ascii"))
    reply = b""
    while chunk := s.recv(4096):
        reply += chunk
print(reply.decode())
```

```text
HTTP/1.1 200 OK
Server: BaseHTTP/0.6 Python/3.10.12
Date: Tue, 22 Dec 2026 20:11:15 GMT
Content-Type: application/json
Content-Length: 16

{"status": "ok"}
```

Line by line:

- **Request line:** the *method* (`GET`), the *target* (`/health?verbose=1`) and the version.
- **Headers:** `Name: value` lines. Names are not case-sensitive. `Host` is required in HTTP/1.1, because one address can serve many sites.
- **An empty line** ends the headers. Each line ends with `\r\n`.
- **Status line** of the response: version, *status code*, and a short text that programs ignore.
- **`Content-Length: 16`** says how many bytes of body follow. This is the framing that TCP does not give you. If the length is not known in advance, the server sends `Transfer-Encoding: chunked` instead: each piece starts with its own length, and a piece of length 0 ends the body.
- **`Connection: close`** asks the server to close after this response. Without it, HTTP/1.1 keeps the connection open for the next request.

⚠️ If a proxy and the backend disagree about where a body ends, for example because a request has both `Content-Length` and `Transfer-Encoding`, an attacker can hide a second request inside the first. This is **request smuggling**. The defence is to keep proxies and servers updated and to reject such ambiguous requests.

### 1.2 Safe and idempotent

The method tells everyone on the way, not only your server, what may be done with the request.

| Method | Safe | Idempotent | Cacheable | Body |
|---|---|---|---|---|
| GET | ✅ | ✅ | ✅ | no |
| HEAD (like GET, but the response has no body) | ✅ | ✅ | ✅ | no |
| OPTIONS (asks what is allowed) | ✅ | ✅ | ❌ | rarely |
| QUERY (a read with a body, new in 2026) | ✅ | ✅ | ✅ | yes |
| **PUT** (replace the whole resource) | ❌ | **✅** | ❌ | yes |
| **DELETE** | ❌ | **✅** | ❌ | normally no |
| **POST** (process this, often: create) | ❌ | **❌** | rarely | yes |
| PATCH (change a part) | ❌ | **❌** | rarely | yes |

- **Safe** = the client asks for no change. A crawler can call it freely. The server may still write a log line.
- **Idempotent** = N identical requests have the same intended effect as one. It is about the *state on the server*, not about the response: the first `DELETE /items/7` may return 204 and the second 404, and DELETE is still idempotent.

These are promises that *you* must keep. If your `GET /items/7/delete` deletes something, a browser that preloads links will delete your data.

**QUERY** (RFC 10008, June 2026) closes an old gap. A complex search does not fit into a URL, so people use POST, and then nobody may cache or retry it. QUERY carries a body like POST and is safe and idempotent like GET. Support in frameworks, proxies and CDNs is still incomplete, so check yours before you use it.

### 1.3 Why idempotency decides about retries

A client sends a request and gets a timeout. Three things are possible: the request never arrived, the server is still working, or the work is finished and only the answer was lost. The client cannot tell which.

- For `PUT /limits/42 {"max": 500}` it can send again. The limit is 500 after one or two requests.
- For `POST /payments {"amount": 1050}` a second request may charge the customer twice.

> 🎯 **Why this is not trivia:** "Idempotency determines whether a client, proxy, or load balancer may safely **retry**. That's not academic — it's why so many payment APIs have an `Idempotency-Key` header. POST isn't idempotent, so a client that times out cannot know whether the charge happened. With an idempotency key the server deduplicates and the retry is safe. **That's the same problem as at-least-once message delivery and the same solution: a unique constraint on a key.**
>
> And PATCH being non-idempotent surprises people. `PUT` replaces the whole resource, so repeating it converges. `PATCH` applies a change, and 'append this tag' applied twice is different from once. **A JSON Merge Patch is idempotent; a JSON Patch may not be.**"

The two PATCH formats:

- **JSON Merge Patch** (`application/merge-patch+json`) sends the new values: `{"price": 1100}`. Applying it twice gives the same result.
- **JSON Patch** (`application/json-patch+json`) sends a list of operations. `[{"op": "add", "path": "/tags/-", "value": "sale"}]` appends to a list, so two requests leave two tags.

### 1.4 The server side of an idempotency key

The client creates a random key per *payment*, not per *attempt*, and sends the same key with every retry:

```http
POST /payments HTTP/1.1
Idempotency-Key: 7f9c2b1e-4d0a-4a55-9a63-0c1f8e2d7b11
Content-Type: application/json

{"amount": 1050, "currency": "CHF"}
```

The server stores the key in a table with a **unique constraint**, a database rule that forbids a second row with the same value:

```sql
CREATE TABLE idempotency_keys (
    client_id     text  NOT NULL,
    key           text  NOT NULL,
    request_hash  text  NOT NULL,     -- to detect "same key, different body"
    status_code   int,                -- NULL while the first request is running
    response_body jsonb,
    PRIMARY KEY (client_id, key)
);

INSERT INTO idempotency_keys (client_id, key, request_hash)
VALUES ('shop-1', '7f9c2b1e-...', 'sha256-of-the-body')
ON CONFLICT DO NOTHING;               -- 1 row inserted: we are first; 0 rows: a duplicate
```

1. **One row inserted:** this is the first request. Do the work and store the response in the row.
2. **No row inserted:** load the stored row. If `request_hash` differs, return 422: the client reused a key by mistake. If the row has a response, return it. If `status_code` is still NULL, the first request is running: return 409 and let the client retry later.

When do you commit the key? It depends on the work:

- **The work is only in your database.** Do everything in one transaction: insert the key, create the payment, store the response, commit. A parallel duplicate waits at its `INSERT` until this transaction ends, and then finds the response. If the first one fails and rolls back, the key disappears too, and the retry starts again.
- **The work calls another system**, such as a card provider. Commit the key first, then call, then store the result. If your process dies in between, the row stays at NULL, and nobody knows whether the provider charged. So send the provider an idempotency key too, and ask it for the status before you try again.

Why not `SELECT` first and then `INSERT`? Two copies can arrive at the same moment, both see "no row", and both charge. The unique constraint makes the database decide. The full treatment is in `foundations/06_distributed_systems.md` §1.

`Idempotency-Key` is a convention made popular by Stripe and others. The IETF, which publishes the RFCs, has a draft for it, but in December 2026 it is not a standard yet.

### 1.5 The section in one minute

A message is a start line, headers, an empty line and a body whose end is given by `Content-Length` or chunks. Safe means "asks for no change"; idempotent means "repeating changes nothing more". GET, HEAD, OPTIONS and QUERY are both. PUT and DELETE are idempotent only. POST and PATCH are neither. Idempotent requests may be retried automatically. POST needs an idempotency key, stored under a unique constraint.

---

## 2. Status codes — the ones with real semantics

Clients, proxies and monitoring read the code, not your error text. A wrong code causes wrong behaviour: a `200` with `{"error": ...}` is counted as a success, and a `500` for bad input makes clients retry something that can never work. The first digit gives the class.

**2xx, it worked**

| Code | Use |
|---|---|
| `200` OK | Normal answer with a body |
| `201` Created | Something new exists. Send its URL in the `Location` header |
| `202` Accepted | The work is queued, not done. Give the client a URL to ask for the result |
| `204` No Content | Done, no body. Common for DELETE |
| `206` Partial Content | Answer to a `Range: bytes=0-999` request; used to resume downloads |

**3xx, look elsewhere**

| Code | Permanent? | Method after the redirect |
|---|---|---|
| `301` | yes | A POST usually becomes GET (historical behaviour) |
| `302` | no | A POST usually becomes GET |
| `303` See Other | no | Always GET. For "form accepted, see the result page" |
| `307` | no | **Kept** |
| `308` | yes | **Kept** |
| `304` Not Modified | – | Not a redirect: "your cached copy is still good" (§3) |

⚠️ **A wrong `301` is close to unfixable.** Browsers may keep it for a very long time, because it has no expiry unless you send one. You can correct your server, but a browser that has cached the redirect no longer asks your server. Start with `302` or `307`, or send `Cache-Control: max-age=3600` with the 301, and make it permanent when you are sure.

**4xx, the client must change something**

| Code | Meaning |
|---|---|
| `400` | Malformed, for example broken JSON |
| **`401`** | **Not authenticated**: "who are you?" The server should say how to log in, in `WWW-Authenticate` |
| **`403`** | **Authenticated, but not allowed**: "I know who you are, no". Logging in again does not help |
| `404` | Not found. Also used to hide that something exists |
| `405` | This URL exists, but not with this method |
| `409` | Conflict with the current state: a duplicate, or a payment that is already refunded |
| `410` | Gone, deliberately and for good |
| `412` / `428` | Conditional write failed / condition required (§3) |
| `415` | The server does not accept this `Content-Type` |
| `422` | Well-formed, but the content is not valid. FastAPI's validation errors use it |
| **`429`** | Too many requests. **Pair it with `Retry-After`** |

**5xx, the server's side failed**

| Code | Who sends it, and why | Look at |
|---|---|---|
| `500` | Your application: an unhandled exception | The application log |
| **`502`** Bad Gateway | The proxy: the application's answer was invalid, or the connection was refused or broken | Crashes, restarts, wrong port |
| **`503`** Unavailable | The proxy or application: nobody can take the request now. `Retry-After` applies | Capacity, health checks, deliberate load shedding |
| **`504`** Gateway Timeout | The proxy: the application did not answer in time | Slow queries and slow dependencies |

> **The 502/503/504 distinction is a real diagnostic.** 504 means look at the upstream's latency; 502 means look at what the upstream is *returning*, or whether it dies; 503 usually means your own capacity or a deliberate shed.

(*Upstream* is the server behind the proxy.) ⚠️ After a 504 your code may still be running and may still commit. For the client it is the "timeout" case of §1.3.

**Which errors may a client retry?** 429 and 503 after the time in `Retry-After`. 502 and 504 only if the request is idempotent or has an idempotency key. Other 4xx codes never without a change. Retries need growing pauses with some randomness, so that all clients do not come back at the same second.

---

## 3. Caching — the part most backend engineers are weakest on

### 3.1 The problem and the players

A product page is read 10,000 times and changed once a day. Without caching, your service computes the same answer 10,000 times, and a user far away waits a full round trip each time. HTTP has rules that let others answer in your place:

```text
browser cache  ──▶  CDN / reverse proxy cache  ──▶  your service ("origin")
private: one user    shared: many users
```

A **CDN** (content delivery network) is a set of servers near the users that keep copies of your responses. A cache stores a response under the method and the URL. Two questions control everything:

1. **Freshness:** may I use my copy *without asking*?
2. **Validation:** if not, is my copy *still right*? Then I need no new body.

You answer both with response headers. If you send none, caches may guess: with a `Last-Modified` header, a browser may treat a page as fresh for some time. So **send `Cache-Control` on every response**, even if it says `no-store`.

### `Cache-Control` directives

```http
Cache-Control: public, max-age=3600, stale-while-revalidate=86400
Cache-Control: private, no-cache
Cache-Control: no-store
```

| Directive | Meaning |
|---|---|
| `public` / `private` | Shared caches (CDN/proxy) may store / **only the browser may** |
| `max-age=N` | Fresh for N seconds |
| `s-maxage=N` | Overrides `max-age` **for shared caches only** |
| **`no-cache`** | **May store, but must revalidate before use.** ⚠️ Not "don't cache" |
| **`no-store`** | **Actually don't store.** This is the one for sensitive data |
| `must-revalidate` | Once stale, don't serve without revalidating |
| `immutable` | Do not revalidate while fresh — for content-hashed asset URLs |
| `stale-while-revalidate=N` | For N seconds after it became stale, serve the old copy and refresh it in the background |

> ⚠️ **`no-cache` vs `no-store` is the most common confusion in HTTP, and it's a security question.** `no-cache` permits storage — it just requires revalidation. **If a response contains a bank balance or a token, `no-cache` may still write it to disk.** You want `no-store`. Being precise here is a genuine signal.

Four good defaults:

| Response | Header |
|---|---|
| Balance, card data, tokens | `no-store` |
| A user's own, less sensitive data | `private, no-cache` plus an `ETag` |
| Public data that changes, such as a price list | `public, max-age=60, stale-while-revalidate=300` |
| Files with a hash in the name (`app.3f9a1c.js`) | `public, max-age=31536000, immutable` |

The last row is the best trick against stale files. You never change a file; you publish a new name. The HTML page that names the files has a short lifetime.

### Conditional requests — how revalidation actually works

When a copy is stale, the client does not need to download everything again. The server gave the version a label, the **ETag** (entity tag), often a hash or a version number. The client sends it back and asks "still this one?":

```http
# First response
ETag: "abc123"
Last-Modified: Wed, 29 Jul 2026 10:00:00 GMT

# Client revalidates
If-None-Match: "abc123"          →  304 Not Modified (no body — bandwidth saved)
If-Modified-Since: Wed, 29 Jul…  →  304
```

`If-None-Match` reads as "send it only if *none* of these tags matches". If both headers are present, the ETag wins. `Last-Modified` is weaker, because it has a resolution of one second.

What a 304 saves: the body, but **not** the round trip, and not always the work. If your server runs the full query to calculate the hash, only bandwidth is saved. A version column in the database gives a cheap ETag.

**ETags:** strong (`"abc"` — byte-identical) vs weak (`W/"abc"` — semantically equivalent). Weak is right when gzip or a timestamp changes bytes but not meaning.

### 3.2 A traced example: browser, CDN and origin

`GET /products/42` is answered with:

```http
Cache-Control: public, max-age=60, s-maxage=300
ETag: "v7"
```

So browsers may use it for 60 seconds and the CDN for 300 seconds.

| Time | Who asks | What happens | Origin works? |
|---|---|---|---|
| 0 s | Anna | Browser: nothing. CDN: nothing (**miss**). Origin sends 200 with `"v7"`. Both store it | yes |
| 30 s | Anna | Browser copy is 30 s old, fresh. **No request at all** | no |
| 40 s | Ben | Browser: nothing. CDN copy is fresh (**hit**). CDN sends 200 with `Age: 40` | no |
| 90 s | Anna | Browser copy is stale. It sends `If-None-Match: "v7"`. The CDN copy is fresh and has the same tag: **304 from the CDN** | no |
| 200 s | – | The price changes in the database: `"v8"`. No cache knows this | – |
| 250 s | Ben | The CDN still answers with `"v7"`: **the old price** | no |
| 310 s | Clara | The CDN copy is stale. The CDN asks the origin with `If-None-Match: "v7"`. The tag does not match: 200 with `"v8"` | yes |

What to learn from it:

- The origin worked twice for six reads.
- **The lifetime (`max-age`, `s-maxage`) is the time you accept old data.** Between 200 s and 310 s users saw the old price. If that is wrong for you, use a shorter time or tell the CDN to delete its copy (a **purge**, through the CDN's API). A purge does not reach browsers.
- **`Age`** is the time that the response has already spent in caches. It counts: Ben's browser at 40 s may use its copy for only 20 more seconds.
- The price in the *checkout* must be read from the database, never from this cache.

### 3.3 `Vary`: when the same URL has several answers

**`Vary`** tells caches which request headers change the response: `Vary: Accept-Encoding, Accept-Language`. The cache then keeps one copy per combination. Without `Vary: Accept-Encoding`, a client that cannot read Brotli compression could receive a Brotli copy.

The dangerous case is data of one user. RFC 9111 protects you a little: a *shared* cache must not reuse the response to a request with an `Authorization` header, **unless** the response allows it with `public`, `s-maxage` or `must-revalidate`. So the accident needs one more mistake, and these are common:

- Someone adds `public` or `s-maxage` to "make it faster".
- The CDN is configured to cache a path whatever the headers say.
- The login travels in a **cookie**. The rule above only speaks about `Authorization`.

Then `GET /me` for user A is stored, and user B gets A's data. **Forgetting `Vary: Authorization` on such a cached response means serving one user's data to another** — a real and serious bug. The better protection is `Cache-Control: private` or `no-store` on everything that depends on the user. With `Vary: Authorization` each token gets its own copy, so a shared cache saves almost nothing.

### 3.4 ETags against lost updates

**ETags also give you optimistic concurrency — this is the underused part.** Two employees open the same merchant settings. Anna changes the limit and saves. Ben, who still sees the old values, changes the phone number and saves the *whole* object. Anna's limit is gone, and nobody gets an error. This is a **lost update**.

```http
PUT /resource
If-Match: "abc123"      →  412 Precondition Failed if it changed underneath you
```

`If-Match` reads as "do this only if the current version is still this one". Ben's PUT carries the tag of the version that Ben read. Anna's change produced a new tag, so Ben gets 412, loads the new version and decides again.

A server that *requires* conditional writes answers a PUT without `If-Match` with **428 Precondition Required** — that's how you force clients into optimistic concurrency instead of hoping they opt in.

> "That's the HTTP-level version of the version-column optimistic locking from the database work — same pattern, different layer. It's how you prevent lost updates in a REST API without holding a lock."

The check and the write must be **one atomic step**. If you compare the tag in Python and then write, two requests can pass the check together. Let the database do both:

```sql
UPDATE merchants SET phone = '+41 31 000 00 00', version = version + 1
WHERE id = 42 AND version = 7;        -- 0 rows updated → answer 412
```

### 3.5 The section in one minute

Freshness (`max-age`, `s-maxage`) lets a cache answer without asking. Validation (`ETag` with `If-None-Match`, answer 304) saves the body when the copy is stale. `no-cache` stores and revalidates; `no-store` does not store, and is the one for sensitive data. `private` keeps user data out of shared caches, and `Vary` separates variants. `If-Match` on writes prevents lost updates: 412 if the version changed, 428 if the client sent no condition.

---

## 4. Versions — what actually differs

### 4.1 The comparison

Methods, codes and headers are the same in all versions. Only the transport of the messages changes.

| | **HTTP/1.1** | **HTTP/2** | **HTTP/3** |
|---|---|---|---|
| Transport | TCP | TCP | **QUIC (UDP)** |
| Format | Text | **Binary framing** | Binary |
| Concurrency | One request at a time per connection; browsers open ~6 | **Multiplexed streams** | Multiplexed, **independent** |
| Head-of-line | At request level | **At TCP level** | **Solved between streams** |
| Headers | Repeated in full every request | **HPACK compression** | QPACK |
| Push | — | Server push (**removed from Chrome and Firefox** — it mostly didn't help) | In the standard, not used by browsers |
| Handshake | TCP + TLS | TCP + TLS | **Combined, 1-RTT or 0-RTT** |
| Specification | RFC 9112 | RFC 9113 | RFC 9114 |

**Head-of-line blocking** means that one late item stops everything behind it. The three levels are explained and measured in `tooling/01_tcp_udp_quic.md` §5.

### 4.2 The problem of HTTP/1.1

On one HTTP/1.1 connection, the second response cannot start before the first has finished. If one report takes 3 seconds, ten quick requests behind it wait 3 seconds. The text format has no way to say "this piece belongs to response 2". Clients work around it with several connections, and each one costs handshakes, memory and its own slow start.

### 4.3 HTTP/2: frames and streams

HTTP/2 cuts every message into **frames**. Each frame begins with 9 bytes: length (3), type (1), flags (1) and **stream number** (4). A **stream** is one request with its response. Because every frame names its stream, frames of different streams can be mixed on one connection:

```text
connection: [HEADERS s1][HEADERS s3][DATA s3][DATA s1][DATA s1][DATA s3 END]...
```

The frames you should know:

| Frame | Purpose |
|---|---|
| `HEADERS` | Method, path, status and headers, compressed |
| `DATA` | A piece of a body |
| `SETTINGS` | Limits of each side, for example how many streams may be open |
| `WINDOW_UPDATE` | Flow control per stream and connection: "you may send N more bytes" |
| `RST_STREAM` | Cancel one stream without closing the connection |
| `PING` | Is the peer alive? How long is the RTT? |
| `GOAWAY` | "I am closing; streams above N were not processed." Used for clean deployments |

The start line became **pseudo-headers**: `:method`, `:path`, `:scheme`, `:authority` (the old `Host`), and `:status` in responses.

**HPACK** compresses headers. Both sides keep the same two tables: a fixed *static table* with common fields (entry 2 is `:method: GET`), and a *dynamic table* that grows with the fields already sent on this connection. A field that was sent before becomes one byte, an index into the table.

### 4.4 Speak HTTP/2 by hand

This script (save it as `h2_frames.py`) sends two requests as raw frames and prints every frame that comes back. The first request contains a token of 100 bytes. The second repeats it.

```python
"""Send two HTTP/2 requests by hand and print every frame."""
import socket
import ssl
import struct
import sys

HOST = sys.argv[1] if len(sys.argv) > 1 else "cloudflare.com"
NAMES = {0: "DATA", 1: "HEADERS", 3: "RST_STREAM", 4: "SETTINGS", 6: "PING", 7: "GOAWAY", 8: "WINDOW_UPDATE"}

def frame(kind: int, flags: int, stream: int, payload: bytes = b"") -> bytes:
    return struct.pack("!I", len(payload))[1:] + bytes([kind, flags]) + struct.pack("!I", stream) + payload

def literal(index: int, value: bytes, name: bytes = b"") -> bytes:
    """An HPACK field that the peer must also store in its dynamic table (values under 127 bytes)."""
    head = bytes([0x40 | index]) + (bytes([len(name)]) + name if not index else b"")
    return head + bytes([len(value)]) + value

def connect() -> socket.socket:
    if len(sys.argv) > 2:                                   # local test server without TLS
        return socket.create_connection((HOST, int(sys.argv[2])), timeout=5)
    context = ssl.create_default_context()
    context.set_alpn_protocols(["h2"])
    return context.wrap_socket(socket.create_connection((HOST, 443), timeout=5), server_hostname=HOST)

token = b"t" * 100
# 0x82 = ":method: GET", 0x87 = ":scheme: https", 0x84 = ":path: /", all from the static table
first = b"\x82\x87\x84" + literal(1, HOST.encode()) + literal(0, token, b"x-demo-token")
second = b"\x82\x87\x84" + b"\xbf\xbe"                      # entries 63 and 62 of the dynamic table
print(f"header block of request 1: {len(first)} bytes, of request 2: {len(second)} bytes")

with connect() as s:
    s.sendall(b"PRI * HTTP/2.0\r\n\r\nSM\r\n\r\n" + frame(4, 0, 0))     # preface, empty SETTINGS
    s.sendall(frame(1, 0x05, 1, first) + frame(1, 0x05, 3, second))      # END_STREAM | END_HEADERS
    reader, finished = s.makefile("rb"), set()
    while len(finished) < 2:
        head = reader.read(9)
        if len(head) < 9:                                   # the server closed the connection
            break
        length, kind, flags = int.from_bytes(head[:3], "big"), head[3], head[4]
        stream = int.from_bytes(head[5:9], "big") & 0x7FFFFFFF
        payload = reader.read(length)
        print(f"{NAMES.get(kind, kind):14} stream={stream} flags={flags:#04x} length={length}")
        if kind in (3, 7):
            break
        if kind in (0, 1) and flags & 0x01:                 # END_STREAM
            finished.add(stream)
```

Output against a small local HTTP/2 server. A public site sends more frames and other lengths:

```text
header block of request 1: 129 bytes, of request 2: 5 bytes
SETTINGS       stream=0 flags=0x00 length=0
SETTINGS       stream=0 flags=0x01 length=0
HEADERS        stream=1 flags=0x04 length=34
HEADERS        stream=3 flags=0x04 length=3
DATA           stream=1 flags=0x01 length=8
DATA           stream=3 flags=0x01 length=8
```

- **129 bytes against 5.** The second request says "the same host and the same token as before". The server does it too: its response headers need 34 bytes the first time and 3 the second.
- **Stream 0** is the connection itself. Client streams have odd numbers: 1, 3, 5.
- The second `SETTINGS` with flag `0x01` is an acknowledgement of ours.
- The answers are mixed: both `HEADERS`, then both `DATA`. In HTTP/1.1 the second answer would start after the first had ended.
- Flag `0x01` on `DATA` means `END_STREAM`: this stream is complete.

How do both sides agree on version 2? During the TLS handshake, the client lists the protocols it speaks (`h2`, `http/1.1`) and the server picks one. This extension is **ALPN**, application-layer protocol negotiation. It costs no extra round trip.

### 4.5 Practical consequences

- **HTTP/2 makes domain sharding and sprite sheets counterproductive** — those were HTTP/1.1 workarounds for the 6-connection limit. *Sharding* spreads files over several host names to get more connections. A *sprite sheet* packs many icons into one image. On HTTP/2 sharding *hurts*, because you lose multiplexing and header compression across the split and pay extra handshakes.
- **Header compression matters more than people think.** With cookies and auth tokens, headers can exceed the body on small API calls. HPACK's dynamic table makes repeated headers nearly free.
- **HTTP/2 requires TLS in practice for browsers** — the spec allows cleartext (*h2c*) but no browser implements it. Between services, h2c is common: gRPC inside a cluster often uses it.
- **Load balancing changes.** With one long connection per client, a load balancer that only sees TCP connections (L4) sends all requests of a client to the same backend. You need one that understands HTTP/2 requests (L7), or balancing in the client. This is a classic gRPC problem (`tooling/06_rpc_grpc.md`).
- **Your Python service usually speaks HTTP/1.1.** The proxy in front speaks HTTP/2 or 3 with the clients and keeps a pool of HTTP/1.1 connections to you. uvicorn, for example, speaks HTTP/1.1 by default; its HTTP/2 support is new, must be switched on (`--http zttp --http2`) and relies on a parser that is still marked experimental. That is normally fine, because the RTT behind the proxy is tiny.

### 4.6 The section in one minute

The semantics are the same; the transport differs. HTTP/1.1 is text with one request at a time per connection. HTTP/2 cuts messages into numbered frames, so many streams share one TCP connection, and HPACK compresses repeated headers to a byte or so. One lost TCP packet still stops all streams. HTTP/3 moves the streams into QUIC, so a loss only stops its own stream, and the handshake is one RTT.

---

## 5. Headers a backend engineer must know

### 5.1 The table

| Header | Purpose / gotcha |
|---|---|
| `Authorization: Bearer <jwt>` | Credentials. **Never log this.** |
| `Content-Type` / `Accept` | The format of this body / the formats I can read (§5.2) |
| `Content-Encoding` / `Accept-Encoding` | Compression: gzip, br (Brotli), zstd (Zstandard) |
| `Transfer-Encoding: chunked` | Streaming without a known length (HTTP/1.1 only) |
| **`X-Forwarded-For` / `Forwarded`** | Original client IP behind proxies. **Client-spoofable — only trust the hops you control** (§5.3) |
| `X-Request-ID` / `traceparent` | **Correlation across services — the W3C Trace Context standard is `traceparent`** (Day 11, `tooling/10_observability.md` §2) |
| `Retry-After` | With 429 and 503. Seconds or an HTTP date. |
| `Idempotency-Key` | Not a finished standard but a de-facto convention (Stripe et al.), see §1.4 |
| `Location` | With 201 and 3xx |
| `Strict-Transport-Security` | HSTS — tells browsers to use only HTTPS for this host for `max-age` seconds. **`preload` puts your domain into a list built into browsers and is very hard to undo** |
| `Content-Security-Policy` | Tells the browser which sources of scripts are allowed; limits the damage of XSS (injected scripts, `week7_security_design/01_owasp_web_security.md` §3) |

### 5.2 Content negotiation

One URL can have several representations. The client says what it can read, with weights from 0 to 1 (`q`, default 1). The server chooses:

```http
GET /reports/7 HTTP/1.1
Accept: text/csv, application/json;q=0.5
Accept-Encoding: br, gzip

HTTP/1.1 200 OK
Content-Type: text/csv; charset=utf-8
Content-Encoding: gzip
Vary: Accept, Accept-Encoding
```

The client prefers CSV, and JSON is acceptable. The server sent CSV, compressed with gzip, and told caches that both headers matter. If nothing fits, the server may answer 406 Not Acceptable. If a *request* body has a format the server cannot read, the code is 415. Most APIs only offer JSON and ignore `Accept`; negotiation of compression is used everywhere.

### 5.3 `X-Forwarded-For`: reading the client address correctly

Behind a load balancer, the TCP peer of your service is the load balancer. So each proxy **appends** the address it saw:

```text
attacker 203.0.113.7 sends:   X-Forwarded-For: 1.2.3.4            (a lie)
load balancer adds its view:  X-Forwarded-For: 1.2.3.4, 203.0.113.7
your service sees the peer:   10.0.0.5 (the load balancer)
```

If you take the **first** entry, the attacker chooses the address you see. They can avoid your rate limit with a new false address per request and put any address into your audit log. **Count from the right end**, and skip only addresses of proxies that you control:

```python
import ipaddress

TRUSTED = [ipaddress.ip_network("10.0.0.0/8")]        # the network of our own proxies

def client_ip(peer: str, forwarded_for: str) -> str:
    hops = [h.strip() for h in forwarded_for.split(",") if h.strip()] + [peer]
    for hop in reversed(hops):
        if not any(ipaddress.ip_address(hop) in net for net in TRUSTED):
            return hop
    return hops[0]

print(client_ip("10.0.0.5", "1.2.3.4, 203.0.113.7"))   # through the load balancer
print(client_ip("198.51.100.9", "1.2.3.4"))            # direct access with a false header
```

```text
203.0.113.7
198.51.100.9
```

In practice your server does this for you if you configure the trusted proxies: nginx with `set_real_ip_from`, uvicorn with `--forwarded-allow-ips`. `Forwarded` is the standardised header (RFC 7239) with the same purpose; `X-Forwarded-For` is what most products send.

### 5.4 CORS, step by step

**CORS** (cross-origin resource sharing) is the one people misunderstand. Start with the rule that it relaxes.

**1. The same-origin policy.** An **origin** is scheme + host + port: `https://shop.example` and `https://api.example` are two origins, and so are `http://localhost:8000` and `http://localhost:8001`. You are logged in at your bank. You open `evil.example`. Its JavaScript calls `fetch("https://bank.example/balance", {credentials: "include"})`, which asks the browser to attach your bank cookies. Without a rule, the evil page could read your balance. So the browser says: *a script may not read responses from another origin.*

**2. The server can allow it.** Your own front end at `https://shop.example` must read from `https://api.example`. The API says so in the response:

```text
page on https://shop.example             browser                         https://api.example
  fetch("https://api.example/items") ──▶ GET /items
                                         Origin: https://shop.example ──▶ the server runs the request
                                                                      ◀── 200, body
                                                                          Access-Control-Allow-Origin: https://shop.example
  ◀── the script gets the body           header matches the origin: OK
```

If the header is missing, **the request was still sent and the server still did the work**. The browser only refuses to give the response to the script.

**3. The preflight.** For a request that changes data, "blocked after the fact" is too late. So the browser asks first, with an `OPTIONS` request, whenever the request is something an old HTML form could not have sent: a method other than GET, HEAD or POST, a header such as `Authorization`, or a `Content-Type` other than the three that a form can produce: `application/x-www-form-urlencoded`, `multipart/form-data` and `text/plain`. **`application/json` is not one of the three, so nearly every JSON POST has a preflight.**

```http
OPTIONS /payments HTTP/1.1
Host: api.example
Origin: https://shop.example
Access-Control-Request-Method: POST
Access-Control-Request-Headers: content-type, authorization

HTTP/1.1 204 No Content
Access-Control-Allow-Origin: https://shop.example
Access-Control-Allow-Methods: GET, POST
Access-Control-Allow-Headers: Content-Type, Authorization
Access-Control-Max-Age: 7200
Vary: Origin
```

Only after this answer does the browser send the POST. The preflight costs one RTT, so let the browser remember it with `Access-Control-Max-Age`. The default is 5 seconds; Chrome accepts at most 7,200 seconds and Firefox 86,400.

**4. Cookies need more.** With `credentials: "include"` the server must also send `Access-Control-Allow-Credentials: true`, and `Access-Control-Allow-Origin` must be the exact origin; `*` is refused. ⚠️ Do not copy the `Origin` header blindly into the response: that allows every site. Compare it with a list. `Vary: Origin` is needed because the response differs per origin.

> 🎯 "CORS is enforced **by the browser**, not by the server. It is *not* a security boundary for your API — a curl request or any non-browser client ignores it entirely. The same-origin policy exists to stop a malicious *page* from reading responses from another origin using the user's credentials, and CORS is how a server loosens it. So 'we have CORS configured' is never an answer to 'is this endpoint secured.' The **preflight** `OPTIONS` request happens for non-simple requests — custom headers, JSON bodies, or methods beyond GET/POST/HEAD — and caching it with `Access-Control-Max-Age` matters for latency."

CORS also does not stop **CSRF** (cross-site request forgery), where an evil page *sends* a request with your cookies and does not need the answer. The protections there are `SameSite` cookies, which the browser does not attach to requests that come from other sites, and CSRF tokens, secret values in your own forms that an evil page cannot know.

When the browser console shows a CORS error, check these causes in this order:

| Cause | How to recognise it |
|---|---|
| The API failed with a 500 or 502, and the error response has no CORS headers | The network tab shows the status code. Fix the error, not CORS |
| The preflight gets 401 | The authentication middleware also checks `OPTIONS`, but a preflight never carries credentials |
| The origin differs in scheme, port or `www.` | Compare the `Origin` header letter by letter |
| A header is not in `Access-Control-Allow-Headers` | The console names it |

### 5.5 The section in one minute

Negotiation: `Accept` asks, `Content-Type` answers, `Vary` informs caches. Take the client address from the right end of `X-Forwarded-For`, skipping only your own proxies. CORS is a browser rule: the server lists the origins whose scripts may read its responses, and the browser asks first with `OPTIONS` for anything beyond a simple form request. It protects users of browsers; it does not authenticate anyone.

---

## 6. Lab

**Time:** about 90 minutes. **Setup:** `curl` and `uv` (the Python project tool, `tooling/13_toolchain.md`). Exercises 1 and 2 are local. Exercise 3 needs a browser. Exercise 4 needs internet access.

**In zsh** (the default shell of macOS), run `setopt interactivecomments` once in each terminal. Without it, zsh doesn't accept the comments after `#` in the commands below.

### Exercise 1 — ETag, 304 and lost updates

Build a tiny FastAPI endpoint that returns proper ETag + 304 handling and refuses blind overwrites. Save this as `app.py`:

```python
# ETag + conditional GET + optimistic concurrency, in FastAPI
import hashlib
import json

from fastapi import FastAPI, HTTPException, Request, Response

app = FastAPI()
DB: dict[str, dict] = {"1": {"name": "widget", "price": 1050}}

def etag_for(obj: dict) -> str:
    raw = json.dumps(obj, sort_keys=True).encode()
    return '"' + hashlib.sha256(raw).hexdigest()[:16] + '"'

def matches(header: str, tag: str) -> bool:
    """The header may hold '*' or a list of ETags; W/ marks a weak one."""
    tags = [t.strip().removeprefix("W/") for t in header.split(",")]
    return header.strip() == "*" or tag in tags

@app.get("/items/{item_id}", response_model=None)
def get_item(item_id: str, request: Request, response: Response) -> dict | Response:
    if item_id not in DB:
        raise HTTPException(404, "no such item")
    item = DB[item_id]
    headers = {"ETag": etag_for(item), "Cache-Control": "private, no-cache"}
    if matches(request.headers.get("if-none-match", ""), headers["ETag"]):
        return Response(status_code=304, headers=headers)      # no body: bandwidth saved
    response.headers.update(headers)
    return item

@app.put("/items/{item_id}")
def put_item(item_id: str, body: dict, request: Request, response: Response) -> dict:
    if item_id not in DB:
        raise HTTPException(404, "no such item")
    expected = request.headers.get("if-match")
    if expected is None:
        raise HTTPException(428, "send If-Match with the ETag you read")
    if expected != etag_for(DB[item_id]):
        raise HTTPException(412, "resource changed since you read it")   # lost update prevented
    DB[item_id] = body
    response.headers["ETag"] = etag_for(body)
    return body
```

(`response_model=None` tells FastAPI not to build a schema from the return type, because one branch returns a raw `Response`.)

Start it, and use a second terminal for the client:

```bash
uv run --with fastapi --with uvicorn uvicorn app:app --port 8000

# second terminal
U=http://127.0.0.1:8000/items/1
curl -si $U                                                       # 1. -i also prints the response headers
TAG=$(curl -si $U | tr -d '\r' | awk 'tolower($1)=="etag:"{print $2}'); echo "$TAG"
curl -si -H "If-None-Match: $TAG" $U                              # 2. unchanged?
J='Content-Type: application/json'
curl -si -X PUT -H "$J" -d '{"name":"widget","price":1100}' $U    # 3. without a condition
curl -si -X PUT -H "$J" -H "If-Match: $TAG" -d '{"name":"widget","price":1100}' $U    # 4. Anna
curl -si -X PUT -H "$J" -H "If-Match: $TAG" -d '{"name":"gadget","price":1050}' $U    # 5. Ben
curl -si -H "If-None-Match: $TAG" $U                              # 6. the old tag
```

Predict the six status codes first.

<details markdown="1">
<summary><strong>Expected result</strong></summary>

1. `200` with `etag: "32e86291a4161641"` and the body.
2. `304`, the same ETag, no body.
3. `428`: a condition is required.
4. `200`: Anna's tag is current. The response has a new ETag.
5. `412`: Ben's tag is old. Without the check, this PUT would have reset Anna's price to 1050.
6. `200` with the new body, because the old tag no longer matches.

If you get 422, the JSON body or its `Content-Type` is broken; check the quotes.

**One weakness remains.** FastAPI runs `def` endpoints in several threads. Two PUTs with the same valid tag could pass the comparison together. With a database, use the conditional `UPDATE` from §3.4. Drill D8.3 in `practice/U08_protocols.md` continues here.

</details>

### Exercise 2 — caching on paper

A response has `Cache-Control: public, max-age=10, s-maxage=60, stale-while-revalidate=30`. It is stored by a CDN at time 0. For requests that reach the CDN at 5, 70 and 100 seconds, say what the CDN does. Assume that nobody else asks.

<details markdown="1">
<summary><strong>Solution</strong></summary>

The CDN uses `s-maxage`, so its copy is fresh until 60 s and may be served stale until 60 + 30 = 90 s.

- **5 s:** fresh. A hit, with `Age: 5`.
- **70 s:** stale, but within the extra 30 s. The CDN sends the old copy at once and refreshes it in the background. The new copy counts from about 70 s.
- **100 s:** the refreshed copy is about 30 s old, so it is fresh. Without the request at 70 s the copy would be 100 s old, too old even for `stale-while-revalidate`, and the client would wait for the origin.

</details>

### Exercise 3 — see CORS and the preflight

Save as `cors_demo.py`. One process serves a page on port 8000 and an "API" on port 8001. Different ports are different origins.

```python
"""A page on http://localhost:8000 calls an API on http://localhost:8001."""
import http.server
import threading

PAGE = b"""<!doctype html><title>CORS demo</title><pre id=out></pre><script>
const log = (t) => { document.getElementById("out").textContent += t + "\\n"; };
const api = "http://localhost:8001";
const run = (name, url, opts) => fetch(url, opts)
  .then(r => r.text()).then(t => log(name + ": " + t))
  .catch(e => log(name + ": blocked (" + e.message + ")"));
(async () => {
  await run("simple GET, no CORS header  ", api + "/closed");
  await run("simple GET, origin allowed  ", api + "/open");
  await run("JSON POST, preflight allowed", api + "/open",
            {method: "POST", headers: {"Content-Type": "application/json"}, body: "{}"});
  await run("JSON POST, preflight refused", api + "/closed",
            {method: "POST", headers: {"Content-Type": "application/json"}, body: "{}"});
})();
</script>"""

class Page(http.server.BaseHTTPRequestHandler):
    def do_GET(self) -> None:
        self.send_response(200)
        self.send_header("Content-Type", "text/html")
        self.end_headers()
        self.wfile.write(PAGE)

class Api(http.server.BaseHTTPRequestHandler):
    def reply(self, status: int, body: bytes = b"") -> None:
        self.send_response(status)
        if self.path == "/open":
            self.send_header("Access-Control-Allow-Origin", "http://localhost:8000")
            self.send_header("Access-Control-Allow-Methods", "GET, POST")
            self.send_header("Access-Control-Allow-Headers", "Content-Type")
            self.send_header("Access-Control-Max-Age", "600")
            self.send_header("Vary", "Origin")
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self) -> None:
        self.reply(204)

    def do_GET(self) -> None:
        self.reply(200, b"secret data")

    def do_POST(self) -> None:
        self.rfile.read(int(self.headers["Content-Length"]))      # read the body before answering
        self.reply(200, b"created")

if __name__ == "__main__":
    api = http.server.ThreadingHTTPServer(("localhost", 8001), Api)
    threading.Thread(target=api.serve_forever, daemon=True).start()
    http.server.ThreadingHTTPServer(("localhost", 8000), Page).serve_forever()
```

1. Stop the server of exercise 1, then run `python3 cors_demo.py`.
2. Open `http://localhost:8000` in a browser, and look at the page and at the terminal, where each request is logged.
3. Run `curl http://localhost:8001/closed`.

Before you look: which of the four calls are blocked, and which reach the server?

<details markdown="1">
<summary><strong>Expected result</strong></summary>

The page shows two blocked calls, the first and the last (the text in brackets depends on the browser):

```text
simple GET, no CORS header  : blocked (Failed to fetch)
simple GET, origin allowed  : secret data
JSON POST, preflight allowed: created
JSON POST, preflight refused: blocked (Failed to fetch)
```

The terminal shows what reached the API: `GET /closed`, `GET /open`, `OPTIONS /open`, `POST /open`, `OPTIONS /closed`. So the blocked GET **was executed**; only the reading was refused. The refused POST never arrived.

`curl` prints `secret data`: it is not a browser and does not know CORS. **That is why CORS is not access control.**

If the page stays empty, open the developer tools (F12) and look at the console. If you opened `127.0.0.1:8000` instead of `localhost:8000`, that is another origin, and all calls are blocked.

</details>

### Exercise 4 — a real site, in two versions

```bash
curl -v https://example.com 2>&1 | head -40                 # lines with > are sent, with < received, with * are comments
curl -sI --http1.1 https://cloudflare.com | head -1         # -I sends HEAD, -s hides the progress bar
curl -sI --http2   https://cloudflare.com | head -1
python3 h2_frames.py cloudflare.com                         # the script from §4.4
```

<details markdown="1">
<summary><strong>Expected result</strong></summary>

The first lines of the two versions are like `HTTP/1.1 301 Moved Permanently` and `HTTP/2 301`. HTTP/2 has no reason text. In the `-v` output you find DNS, TCP, TLS with the line `ALPN: server accepted h2`, the request and the response. The TLS part is explained in `tooling/03_tls.md` §5.

The script prints the same header sizes as in §4.4, except that the host name has another length. You will also see `WINDOW_UPDATE` frames. If it ends with `RST_STREAM` or `GOAWAY`, the site refused the request; try another host.

</details>

---

## 7. 🎯 Interview answers

**Q: "Explain HTTP caching."**
> "Two mechanisms that work together. **Freshness** — `Cache-Control: max-age` says how long a response can be served without asking. **Validation** — when it goes stale, the client revalidates with `If-None-Match` against an ETag, and the server returns 304 with no body if nothing changed, so you pay a round trip but not the payload.
>
> The distinction I'd flag is `no-cache` versus `no-store`: `no-cache` still permits storage, it just requires revalidation before use. For anything sensitive you need `no-store`, and confusing the two is a real leak.
>
> `Vary` is the other one people miss — it tells shared caches which request headers change the response. And user-specific data must be `private` or `no-store`. **If someone marks a personal response `public` on a CDN without varying on the user, one user's response is served to another**, which is about as bad as it gets.
>
> And ETags aren't only for caching — `If-Match` on a PUT gives you optimistic concurrency and returns 412 if the resource changed underneath you. That's the HTTP-layer version of a version column."

**Q: "Why is POST not idempotent, and what do you do about it?"**
> "POST means 'process this', so two requests can create two payments. After a timeout the client can't know whether the first one worked. So the client sends an idempotency key, the same for every retry. The server inserts the key under a unique constraint in the same transaction as the payment, and stores the response. A duplicate gets the stored response. The constraint matters: checking with a SELECT first is a race."

**Q: "Difference between HTTP/2 and HTTP/3?"**
> "Same semantics, different transport. HTTP/2 multiplexes streams over one TCP connection, so one lost packet holds back all streams, because TCP delivers bytes in order. HTTP/3 runs over QUIC on UDP, where order is kept per stream, so a loss only affects its own stream. It also merges the transport and TLS handshakes into one round trip and survives a change of network. Inside a data centre the difference is small; on mobile it's visible."

**Q: "Is CORS a security feature?"**
> "It's a controlled exception to the browser's same-origin policy, which protects users from malicious pages. It's not a boundary for my API: curl or another service ignores it. Authentication and authorisation still happen on the server for every request."

**Q: "Users see 504s during a report export. What do you do?"**
> "A 504 comes from the proxy: my service took the request and didn't answer in time. I'd check that endpoint's latency and its slowest query. Raising the timeout only hides it. If the export really takes long, I'd make it asynchronous: return 202 with a status URL, let a worker do it, and let the client fetch the result. And I'd check what happens to work that continues after the 504."

---

## 8. Self-check

1. Safe vs idempotent. Which methods are which? Why isn't PATCH idempotent?
2. Why does POST need idempotency keys, and how is that implemented server-side?
3. 401 vs 403. 502 vs 503 vs 504 — and what each tells you to investigate.
4. Why is a wrong 301 nearly unfixable?
5. `no-cache` vs `no-store` — and why it's a security question.
6. What does `Vary` do, and what breaks without `Vary: Authorization`?
7. How do ETags give you optimistic concurrency? What status code?
8. Strong vs weak ETags — when is weak correct?
9. Why is domain sharding harmful on HTTP/2?
10. Is CORS a security boundary? What does it actually protect against?
11. Why is `X-Forwarded-For` untrustworthy, and how do you use it correctly?
12. When does a browser send a preflight, and why does almost every JSON POST have one?
13. A response has `max-age=60, s-maxage=300`. The data changes. How long can users see the old value, and what can you do?
14. What is an HTTP/2 frame, and how does it make multiplexing possible?

<details markdown="1">
<summary><strong>Answers</strong></summary>

**1.** Safe: the client asks for no change (GET, HEAD, OPTIONS, QUERY). Idempotent: repeating has the same intended effect as one request (the safe methods plus PUT and DELETE). PATCH describes a change, and some changes add up, such as appending to a list. A merge patch that sets values is idempotent in practice, but the method does not promise it.

**2.** After a timeout the client does not know whether the POST was processed, so a retry could do it twice. The client sends the same key with each attempt. The server inserts the key under a unique constraint and stores the response with it, in one transaction with the work if the work is only in the database. If the insert finds an existing key, it returns the stored response, or 409 while the first request is still running.

**3.** 401: not authenticated, log in. 403: authenticated but not allowed. 502: the proxy got an invalid or broken answer, so look for crashes and restarts. 503: nobody can serve the request, so look at capacity, health checks or load shedding. 504: the backend was too slow, so look at its latency and its dependencies.

**4.** Browsers cache it, possibly for a very long time, and then go directly to the new URL without asking your server. So your correction does not reach them. Use 302 or 307 first, or give the 301 a short `max-age`.

**5.** `no-cache` allows storing and requires a check before each use. `no-store` forbids storing. With `no-cache`, a balance or token can remain on the disk of a shared computer.

**6.** It lists the request headers that change the response, so a cache keeps separate copies. If a shared cache is allowed to store a personal response (`public`, `s-maxage` or a CDN rule) and does not separate by user, one user receives another user's data. By default RFC 9111 forbids shared reuse for requests with `Authorization`, but cookies are not covered. Use `private` or `no-store` for personal data.

**7.** The client sends the ETag it read in `If-Match` with its PUT. If the resource has changed, the tags differ and the server answers 412 Precondition Failed. The server can require the header with 428. The check and the write must be atomic, for example `UPDATE ... WHERE version = 7`.

**8.** Strong means byte-identical, weak means equivalent in meaning. Weak is right when the bytes may differ without importance, for example after compression or with a generated timestamp. `If-Match` needs strong tags.

**9.** It spreads requests over several connections. Each needs its own handshake and slow start, and HPACK tables are per connection, so headers are sent in full again. One multiplexed connection avoids all of this.

**10.** No. Only browsers enforce it. The same-origin policy stops a malicious page from *reading* responses with the user's credentials, and CORS lets a server allow chosen origins. It does not stop curl, other servers, or requests that are only *sent* (CSRF).

**11.** The client can send any value, and proxies append to it. So the left side can be false. Start at the right end, skip the addresses of your own proxies, and take the first address that is not yours.

**12.** Before any cross-origin request that an HTML form could not send: other methods than GET, HEAD and POST, extra headers such as `Authorization`, or a `Content-Type` beyond the three form types. `application/json` is not among them.

**13.** The CDN can serve the old value for up to 300 seconds after it stored it. The `Age` header makes a browser's copy stale at 60 seconds of total age, and it then asks the CDN again. So the total is about 300 seconds. To shorten it, lower `s-maxage` or purge the CDN when the data changes. Critical decisions such as a checkout read the database.

**14.** A block with a 9-byte head (length, type, flags, stream number) and a payload. Because each frame names its stream, frames of many requests and responses can be mixed on one connection and put together again at the other end.

</details>

**Tomorrow: TLS.**
