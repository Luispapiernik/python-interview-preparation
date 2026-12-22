# Day 3 — HTTP

> Week 3 Day 20 covered methods, status codes, and versions at survey level. **Today is caching, conditional requests, and the semantics that actually cause production bugs.**

---

## 1. Method semantics — the two properties that matter

| Method | Safe | Idempotent | Cacheable | Body |
|---|---|---|---|---|
| GET | ✅ | ✅ | ✅ | no |
| HEAD | ✅ | ✅ | ✅ | no |
| OPTIONS | ✅ | ✅ | ❌ | no |
| **PUT** | ❌ | **✅** | ❌ | yes |
| **DELETE** | ❌ | **✅** | ❌ | maybe |
| **POST** | ❌ | **❌** | rarely | yes |
| PATCH | ❌ | **❌** | ❌ | yes |

- **Safe** = no side effects. A crawler can call it freely.
- **Idempotent** = N identical requests have the same effect as one.

> 🎯 **Why this is not trivia:** "Idempotency determines whether a client, proxy, or load balancer may safely **retry**. That's not academic — it's why every payment API has an `Idempotency-Key` header. POST isn't idempotent, so a client that times out cannot know whether the charge happened. With an idempotency key the server deduplicates and the retry is safe. **That's the same problem as at-least-once message delivery and the same solution: a unique constraint on a key.**
>
> And PATCH being non-idempotent surprises people. `PUT` replaces the whole resource, so repeating it converges. `PATCH` applies a delta — and `{"op": "increment", "value": 1}` applied twice is different from once. **A JSON Merge Patch happens to be idempotent; a JSON Patch generally isn't.**"

---

## 2. Status codes — the ones with real semantics

**2xx** — `200` · `201` (with `Location`) · `202` accepted-async · `204` no content · `206` partial (range requests)

**3xx** — **`301` permanent** (browsers cache this aggressively and effectively forever — **a wrong 301 is close to unfixable**) · `302`/`307` temporary (307 preserves the method; 302 historically didn't) · `304` not modified · `308` permanent, method-preserving

**4xx** — `400` malformed · **`401` unauthenticated** ("who are you?") vs **`403` authorised-but-forbidden** ("I know who you are, no") · `404` · `409` conflict · `410` gone (deliberately, permanently) · `422` semantically invalid · **`429` rate limited — pair with `Retry-After`**

**5xx** — `500` · **`502` bad gateway** (upstream returned garbage) vs **`503` unavailable** (we're down/overloaded, `Retry-After` applies) vs **`504` gateway timeout** (upstream was too slow)

> **The 502/503/504 distinction is a real diagnostic.** 504 means look at the upstream's latency; 502 means look at what the upstream is *returning*; 503 usually means your own capacity or a deliberate shed.

---

## 3. Caching — the part most backend engineers are weakest on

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
| `immutable` | Never revalidate — for content-hashed asset URLs |
| `stale-while-revalidate=N` | Serve stale for N seconds while refreshing in background |

> ⚠️ **`no-cache` vs `no-store` is the most common confusion in HTTP, and it's a security question.** `no-cache` permits storage — it just requires revalidation. **If a response contains a bank balance or a token, `no-cache` still writes it to disk.** You want `no-store`. Being precise here is a genuine signal.

### Conditional requests — how revalidation actually works

```http
# First response
ETag: "abc123"
Last-Modified: Wed, 29 Jul 2026 10:00:00 GMT

# Client revalidates
If-None-Match: "abc123"          →  304 Not Modified (no body — bandwidth saved)
If-Modified-Since: Wed, 29 Jul…  →  304
```

**ETags:** strong (`"abc"` — byte-identical) vs weak (`W/"abc"` — semantically equivalent). Weak is right when gzip or a timestamp changes bytes but not meaning.

**ETags also give you optimistic concurrency — this is the underused part:**
```http
PUT /resource
If-Match: "abc123"      →  412 Precondition Failed if it changed underneath you
```

A server that *requires* conditional writes answers a PUT without `If-Match` with **428 Precondition Required** — that's how you force clients into optimistic concurrency instead of hoping they opt in.
> "That's the HTTP-level version of the version-column optimistic locking from the database work — same pattern, different layer. It's how you prevent lost updates in a REST API without holding a lock."

**`Vary`** tells caches which request headers change the response: `Vary: Accept-Encoding, Authorization`. **Forgetting `Vary: Authorization` on a shared cache means serving one user's data to another** — a real and serious bug.

---

## 4. Versions — what actually differs

| | **HTTP/1.1** | **HTTP/2** | **HTTP/3** |
|---|---|---|---|
| Transport | TCP | TCP | **QUIC (UDP)** |
| Format | Text | **Binary framing** | Binary |
| Concurrency | One request at a time per connection; browsers opened ~6 | **Multiplexed streams** | Multiplexed, **independent** |
| Head-of-line | At request level | **At TCP level** | **Solved** |
| Headers | Repeated in full every request | **HPACK compression** | QPACK |
| Push | — | Server push (**deprecated/removed in browsers** — it mostly didn't help) | — |
| Handshake | TCP + TLS | TCP + TLS | **Combined, 1-RTT or 0-RTT** |

**Practical consequences worth stating:**

- **HTTP/2 makes domain sharding and sprite sheets counterproductive** — those were HTTP/1.1 workarounds for the 6-connection limit. On HTTP/2 they *hurt*, because you lose multiplexing and header compression across the split.
- **Header compression matters more than people think.** With cookies and auth tokens, headers can exceed the body on small API calls. HPACK's dynamic table makes repeated headers nearly free.
- **HTTP/2 requires TLS in practice** — the spec allows cleartext (h2c) but no browser implements it.

---

## 5. Headers a backend engineer must know

| Header | Purpose / gotcha |
|---|---|
| `Authorization: Bearer <jwt>` | **Never log this.** |
| `Content-Type` / `Accept` | Content negotiation |
| `Content-Encoding` / `Accept-Encoding` | gzip, br, zstd |
| `Transfer-Encoding: chunked` | Streaming without a known length |
| **`X-Forwarded-For` / `Forwarded`** | Original client IP behind proxies. **Client-spoofable — only trust the hops you control**, and count from the right end. Getting this wrong breaks rate limiting and audit logs. |
| `X-Request-ID` / `traceparent` | **Correlation across services — the W3C Trace Context standard is `traceparent`** (Day 11) |
| `Retry-After` | With 429 and 503. Seconds or an HTTP date. |
| `Idempotency-Key` | Not a standard header but a de-facto convention (Stripe et al.) |
| `Location` | With 201 and 3xx |
| `Strict-Transport-Security` | HSTS — forces HTTPS for a max-age; **`preload` is very hard to undo** |
| `Content-Security-Policy` | XSS mitigation |

**CORS** — the one people misunderstand:
> "CORS is enforced **by the browser**, not by the server. It is *not* a security boundary — a curl request or any non-browser client ignores it entirely. It exists to stop a malicious *page* from reading responses from another origin using the user's credentials. So 'we have CORS configured' is never an answer to 'is this endpoint secured.' The **preflight** `OPTIONS` request happens for non-simple requests — custom headers, or methods beyond GET/POST/HEAD — and caching it with `Access-Control-Max-Age` matters for latency."

---

## 6. Lab

```bash
# 1. Watch the full exchange
curl -v https://example.com 2>&1 | head -40

# 2. Conditional requests: get the ETag, then use it
ETAG=$(curl -sI https://example.com | grep -i etag | cut -d' ' -f2 | tr -d '\r')
curl -sI -H "If-None-Match: $ETAG" https://example.com | head -1     # → 304

# 3. Compare versions
curl -sI --http1.1 https://cloudflare.com | head -1
curl -sI --http2   https://cloudflare.com | head -1

# 4. See header compression benefit: compare bytes on the wire for 10 requests
#    with HTTP/1.1 vs HTTP/2 to the same host (use tcpdump byte counts)

# 5. Trigger a CORS preflight in the browser devtools and watch the OPTIONS request

# 6. Build a tiny FastAPI endpoint that returns proper ETag + 304 handling
```

```python
# ETag + conditional GET + optimistic concurrency, in FastAPI
from fastapi import FastAPI, Response, Request, HTTPException
import hashlib, json

app = FastAPI()
DB = {"1": {"name": "widget", "version": 1}}

def etag_for(obj) -> str:
    return '"' + hashlib.sha256(json.dumps(obj, sort_keys=True).encode()).hexdigest()[:16] + '"'

@app.get("/items/{item_id}")
def get_item(item_id: str, request: Request, response: Response):
    item = DB[item_id]
    tag = etag_for(item)
    if request.headers.get("if-none-match") == tag:
        return Response(status_code=304)          # no body — bandwidth saved
    response.headers["ETag"] = tag
    response.headers["Cache-Control"] = "private, no-cache"
    return item

@app.put("/items/{item_id}")
def put_item(item_id: str, body: dict, request: Request):
    current = DB[item_id]
    if request.headers.get("if-match") != etag_for(current):
        raise HTTPException(412, "resource changed since you read it")   # lost-update prevented
    DB[item_id] = body
    return body
```

---

## 7. 🎯 Interview answers

**Q: "Explain HTTP caching."**
> "Two mechanisms that work together. **Freshness** — `Cache-Control: max-age` says how long a response can be served without asking. **Validation** — when it goes stale, the client revalidates with `If-None-Match` against an ETag, and the server returns 304 with no body if nothing changed, so you pay a round trip but not the payload.
>
> The distinction I'd flag is `no-cache` versus `no-store`: `no-cache` still permits storage, it just requires revalidation before use. For anything sensitive you need `no-store`, and confusing the two is a real leak.
>
> `Vary` is the other one people miss — it tells shared caches which request headers change the response. **Omitting `Vary: Authorization` on a CDN means one user's response can be served to another**, which is about as bad as it gets.
>
> And ETags aren't only for caching — `If-Match` on a PUT gives you optimistic concurrency and returns 412 if the resource changed underneath you. That's the HTTP-layer version of a version column."

**Q: "Why is POST not idempotent, and what do you do about it?"** → §1, into idempotency keys and the unique-constraint implementation.

**Q: "Difference between HTTP/2 and HTTP/3?"** → §4 + head-of-line blocking from Day 1.

**Q: "Is CORS a security feature?"** → §5. Browser-enforced, not a boundary.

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

**Tomorrow: TLS.**
