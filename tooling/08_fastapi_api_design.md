# Day 9 — FastAPI Internals and API Design

> Week 4 Day 27 compared frameworks. Today goes inside FastAPI, then covers API design as a discipline — versioning, pagination, errors, idempotency.

---

## 1. FastAPI internals

**The stack:** Starlette (ASGI toolkit — routing, middleware, WebSockets) + Pydantic (validation from type hints) + `typing` + automatic OpenAPI.

### WSGI vs ASGI

| | **WSGI** | **ASGI** |
|---|---|---|
| Model | Synchronous, one request per worker at a time | **Async, many concurrent per worker** |
| Signature | `app(environ, start_response)` | `async app(scope, receive, send)` |
| Protocols | HTTP only | **HTTP, WebSocket, lifespan** |
| Servers | gunicorn, uWSGI | uvicorn, hypercorn, granian |

**Production serving — the standard answer:**
```bash
gunicorn app:app -k uvicorn_worker.UvicornWorker -w 4    # pip install gunicorn uvicorn-worker
uvicorn app:app --workers 4                              # or let uvicorn manage the processes itself
```
*(`uvicorn.workers.UvicornWorker` still works but has been deprecated since uvicorn 0.30 in favour of the separate `uvicorn-worker` package — a detail interviewers who run FastAPI in production notice.)*
> "Gunicorn manages the process pool — multi-core use, worker restarts, graceful reload — and uvicorn runs the event loop inside each worker. **That's how you get multiple cores out of an async framework: processes for parallelism, the event loop for concurrency within each.** One worker per core is the starting point, though for I/O-bound work you can often go lower than the CPU-bound rule of thumb because each worker handles many concurrent requests."

### ⚠️ The `def` vs `async def` rule — the most important FastAPI detail

```python
@app.get("/a")
async def a():
    return sync_db.query(...)      # ❌ BLOCKS THE EVENT LOOP for every concurrent request

@app.get("/b")
def b():
    return sync_db.query(...)      # ✅ FastAPI runs plain `def` in a threadpool

@app.get("/c")
async def c():
    return await async_db.fetch(...)   # ✅ correct async all the way down
```

> 🎯 **"FastAPI inspects your handler. A plain `def` endpoint is run in an external threadpool, so blocking I/O in it is safe. An `async def` endpoint runs directly on the event loop, so **any blocking call in it stalls every other concurrent request on that worker.**
>
> The failure mode is nasty because it's invisible under low load — tests pass, staging looks fine, and then under concurrency latency degrades *linearly* instead of staying flat, because you've serialised everything onto one thread. **The tell is that p99 tracks concurrency.**
>
> So the rule is: if your dependencies are async, use `async def`. If any of them are synchronous — a sync DB driver, a legacy SDK, `requests` — either use plain `def` and let FastAPI thread it, or wrap the call in `await asyncio.to_thread(...)`."

**The ceiling nobody mentions:** the threadpool for `def` endpoints is AnyIO's default thread limiter — **40 threads per process**. A `def` endpoint that blocks for 100 ms therefore tops out around 400 requests/second per worker process, no matter how many clients connect; extra requests queue for a thread. You can raise it at startup (`anyio.to_thread.current_default_thread_limiter().total_tokens = 100`), but every extra thread is another concurrent DB connection — size it against your pool (Little's law: concurrency = throughput × latency). Drill D9.2 measures the plateau.

**This connects straight to Week 2 Day 9.** Say so.

### Dependency injection

```python
async def get_db() -> AsyncIterator[AsyncSession]:
    async with SessionLocal() as session:
        yield session                     # code after yield = teardown

async def current_user(token: str = Depends(oauth2), db = Depends(get_db)) -> User:
    ...                                    # dependencies compose

@app.get("/orders")
async def list_orders(user: User = Depends(current_user), db = Depends(get_db)):
    ...
```

**Why it's good:**

- **Composable** — dependencies depend on dependencies; FastAPI resolves the graph
- **Cached per request by default** — `get_db` above resolves once even though two things ask for it (`use_cache=False` to opt out)
- **`yield` gives you setup/teardown** — the session closes even on exception
- **Overridable in tests** — `app.dependency_overrides[get_db] = fake_db`. **That's the testing payoff, and it's dependency inversion at framework level.**

**Lifespan** — do startup/shutdown here, not at import:
```python
@asynccontextmanager
async def lifespan(app: FastAPI):
    app.state.pool = await create_pool()      # startup
    yield
    await app.state.pool.close()              # shutdown
```
> "Creating connection pools at import time breaks with multiple workers and makes testing painful. Lifespan is the correct hook — and it's the composition root from the hexagonal work."

### Pydantic v2
Rewritten core in Rust, **5–50× faster than v1**. `model_validate` / `model_dump` replaced `parse_obj` / `dict`. `Field(...)` for constraints, `field_validator` / `model_validator` for custom rules, `ConfigDict` replaces the inner `Config` class.

**Use separate request and response models.** `OrderCreate` (no id, no timestamps) vs `OrderRead` (everything) vs `OrderUpdate` (all optional). **Reusing one model for all three leaks internal fields and lets clients set server-controlled values** — a real security issue, not just tidiness.

**`response_model` also acts as an output filter** — fields not on the model are stripped, so it's a guard against accidentally serialising a password hash.

---

## 2. API design

### Versioning

| Approach | Example | Assessment |
|---|---|---|
| **URL path** | `/v1/orders` | **Pragmatic, visible, cache-friendly. What I'd use.** |
| Header | `Accept: application/vnd.api.v1+json` | Purer REST; harder to test and cache; easy to get wrong |
| Query param | `/orders?version=1` | Discouraged |

> "URL versioning, and I'd defend it on practicality: it's visible in logs, trivially routable at the gateway, cacheable, and a developer can paste it into a browser. **The more important question is what you version.** I'd version the API surface, not every internal change — additive changes shouldn't need a version bump at all, which is exactly protobuf's compatibility discipline applied to JSON. Add fields freely; never remove or repurpose one without a version."

### Pagination

```http
GET /orders?limit=50&cursor=eyJpZCI6MTIzfQ==
```

| | **Offset** | **Cursor / keyset** |
|---|---|---|
| Query | `LIMIT 50 OFFSET 10000` | `WHERE (created_at, id) < (?, ?) LIMIT 50` |
| Deep pages | **Degrades — the DB scans and discards 10,000 rows** | **Constant time** |
| Concurrent inserts | **Skips or duplicates rows** | Stable |
| Jump to page N | ✅ | ❌ |

> "Cursor pagination for anything large or real-time. Offset has two problems: it gets slower the deeper you go, because the database still scans and discards the skipped rows, and it's **incorrect under concurrent writes** — a row inserted before your position shifts everything and you silently skip an item between page 1 and page 2. Cursor pagination is a `WHERE` on an indexed sort key, so it's constant time and stable. **You lose the ability to jump to page 47, which is almost never a real requirement.**" *(Ties to Week 1 Day 3 — the index must cover the sort key.)*

### Errors — RFC 9457 Problem Details

```json
{
  "type": "https://api.example.com/errors/insufficient-funds",
  "title": "Insufficient funds",
  "status": 402,
  "detail": "Account balance CHF 12.00 is below the required CHF 50.00",
  "instance": "/payments/p_123",
  "balance": 1200, "required": 5000
}
```
> "A consistent, machine-readable error envelope. The key property is a **stable `type` URI that clients branch on** — never the human-readable message, because that's for humans and will get reworded. And extension members carry structured data so the client doesn't parse prose to decide whether to retry. **Same principle as putting structured attributes on an exception rather than formatting everything into the message string.**"

### Idempotency

```http
POST /payments
Idempotency-Key: 8f14e45f-ea2b-4c78-9b6a-1c2d3e4f5a6b
```
> "Client generates a key, server stores it with the response in the same transaction as the effect, and a repeat returns the stored response rather than re-executing. **Two details people miss:** the key should be scoped per endpoint and per account so keys can't collide across resources, and you need to handle the *concurrent* duplicate — two identical requests in flight simultaneously — which means a unique constraint and treating the violation as 'in progress' or 'already done,' not just a pre-check. **A read-then-write check is itself a race.**"

### The rest
**Rate limiting** — `429` + `Retry-After` + `RateLimit-*` headers. **Filtering/sorting** — allowlist fields; never interpolate into SQL. **Partial responses** — `?fields=id,total`. **HATEOAS** — know the term, be honest that it's rarely implemented. **Bulk endpoints** — accept arrays; return per-item status, because partial failure is the normal case. **`202 Accepted` + a status URL** for long operations.

---

## 3. Lab

```python
# Prove the async trap. Run with: uvicorn m:app --workers 1
import time, asyncio
from fastapi import FastAPI
app = FastAPI()

@app.get("/blocking")
async def blocking():          # ❌
    time.sleep(1); return {"ok": True}

@app.get("/threaded")
def threaded():                # ✅ threadpool
    time.sleep(1); return {"ok": True}

@app.get("/proper")
async def proper():            # ✅
    await asyncio.sleep(1); return {"ok": True}
```
```bash
pip install httpx
# Fire 10 concurrent requests at each. Compare total wall time.
# /blocking ≈ 10s   |   /threaded ≈ 1s   |   /proper ≈ 1s
```
**That measurement is the whole lesson — and it's a number you can quote.**

**Also build:** DI with `yield` teardown; override a dependency in a test; separate Create/Read/Update models; cursor pagination over 100k rows and benchmark against offset at page 1 vs page 1000; an RFC 9457 exception handler; an `Idempotency-Key` middleware backed by a unique constraint.

---

## 4. Self-check

1. WSGI vs ASGI. How do you use multiple cores with an async framework?
2. What does FastAPI do differently with `def` vs `async def` handlers?
3. What's the symptom of blocking the event loop, and why doesn't it show in tests?
4. Three benefits of FastAPI's DI. How does it help testing?
5. What is `lifespan` for and what breaks if you do setup at import?
6. Why separate request and response models?
7. What does `response_model` protect you from?
8. Offset vs cursor pagination — two reasons offset is worse.
9. What should a client branch on in an error response, and why not the message?
10. Two subtle requirements for correct idempotency-key handling.
11. What would you version, and what shouldn't require a version bump?

**Tomorrow: monolith vs microservices.**
