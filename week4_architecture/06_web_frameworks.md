# Day 27 — Python Web Frameworks and How They Serve Requests

> **Python Web Frameworks: N/A** — *"I just tested the AsyncIO knowledge."* Another untested box, and one where you have direct experience (FastAPI at Guane, API work at Bold and Headcount365). Today covers what the Week 4 exam asks: choosing between Django, FastAPI and Flask; WSGI vs ASGI; how a request travels through Django; the ORM's N+1 trap; and — the part most candidates can't answer — how many requests a deployment can actually serve at once.
>
> **Deeper versions:** Django internals and MVC in `tooling/07_mvc_django.md`, FastAPI internals and API design in `tooling/08_fastapi_api_design.md`. System design moved to Week 7 (Days 46–47), where it has a full method and six timed drills.

---

## 1. The comparison

| | **FastAPI** | **Django** | **Flask** |
|---|---|---|---|
| Style | Async-native, ASGI | Batteries-included, WSGI (+ASGI) | Microframework, WSGI |
| Validation | **Pydantic, from type hints** | Forms / DRF serializers | Manual or extensions |
| ORM | None (bring SQLAlchemy) | **Django ORM + migrations** | None |
| Admin | None | **Auto-generated admin** | None |
| Docs | **Automatic OpenAPI/Swagger** | DRF provides some | Extensions |
| Best for | APIs, microservices, high-concurrency I/O | Full applications with a data model and internal users | Small services, full control |

> 🎯 **"Which would you choose?"** — "It depends on what the application *is*. **Django** when there's a substantial data model and internal users — the admin alone saves weeks, and migrations plus auth plus permissions are solved problems you shouldn't rebuild. **FastAPI** for an API-first service, especially high-concurrency I/O, because Pydantic validation derived from type hints removes a whole category of boilerplate and the OpenAPI spec is generated rather than maintained. **Flask** when I want minimal machinery and full control, though FastAPI has largely taken that niche.
>
> The thing I'd flag is that FastAPI being async isn't automatically an advantage. If your database driver is synchronous, you get the syntax and none of the benefit — worse, you block the event loop. FastAPI runs `def` endpoints in a threadpool so it degrades gracefully, but if the whole stack isn't async, Django with more workers is often the simpler correct answer."

---

## 2. WSGI vs ASGI — and why ASGI had to exist

**WSGI** (2003) is a synchronous contract: the server calls `app(environ, start_response)` and gets the whole response back. One call = one request, start to finish, occupying its worker for the whole time. There's no way to express "keep this connection open and push messages", so WebSockets and long-polling don't fit.

**ASGI** is the async successor: the app is `async def app(scope, receive, send)`, and a connection is a conversation of events (`http.request`, `websocket.receive`, `websocket.send`…). One process can hold thousands of open connections and interleave them on an event loop. Django supports both (ASGI since 3.0, async views since 3.1); FastAPI and Starlette are ASGI-only.

| Server | Speaks | Role |
|---|---|---|
| **gunicorn** | WSGI | Process manager: forks N worker processes, restarts crashed ones, graceful reload on SIGHUP |
| **uvicorn** | ASGI | Runs an event loop and the ASGI app; production-ready on its own with `--workers`, or as a gunicorn worker class |
| `gunicorn -k uvicorn_worker.UvicornWorker` | ASGI | Classic production combination: gunicorn manages processes, uvicorn runs the loop in each (the worker now ships as the `uvicorn-worker` package; `uvicorn.workers` is deprecated) |

Using multiple cores with an async framework = **multiple processes, each with its own event loop** (Day 9).

---

## 3. How many requests can it serve at once? (exam E4)

This is the question that separates people who've operated a Python service from people who've only written one.

**Sync (WSGI) workers:** `gunicorn -w 4 app:wsgi` (default `sync` worker class) runs 4 processes, each handling **one request at a time**. Concurrency = 4. If a view makes a 10-second external call and 50 users arrive:

- 4 requests are being served (each waiting 10 s on the external call, CPU idle);
- 46 wait in the listen queue; the last of them waits ~12 rounds × 10 s ≈ 2 minutes — most hit the proxy or client timeout first, or gunicorn's worker `--timeout` (30 s) kills the worker;
- the server looks "down" while CPU sits near 0 %. **The bottleneck is concurrency, not compute.**

**Fixes, in order of preference:**

1. **Don't do slow work in the request.** Put a short timeout on the external call, and move long work to a queue (Celery, RQ, a worker reading an outbox) and return `202 Accepted` with a status URL.
2. **Add concurrency for waiting:** threaded workers (`--worker-class gthread --threads 8`: concurrency = workers × threads, cheap for I/O-bound views) or an async stack (ASGI + async views + async clients).
3. **More processes** — works, but each costs memory and a set of database connections (Day 6: total connections = processes × pool size).

**FastAPI's version of the same math:** `async def` endpoints run on the event loop (thousands of concurrent waits, as long as nothing blocks); `def` endpoints run in AnyIO's threadpool, **capped at 40 threads per process by default** — so a sync endpoint that blocks 100 ms tops out near 400 requests/second per process no matter how many clients you throw at it (drill D9.2 measures it).

---

## 4. A request through Django (exam E3)

```
client → gunicorn worker → WSGIHandler
       → middleware (request phase, top → bottom: security, sessions, CSRF, auth …)
       → URL resolver (urls.py) picks the view
       → view (function or class; DRF: authentication → permissions → throttling → handler)
       → ORM queries (lazy QuerySets, executed when iterated)
       → template render / DRF serializer → HttpResponse
       → middleware (response phase, bottom → top)
       → client
```

- **Cross-cutting concerns** (request IDs, logging, auth, timing) belong in **middleware**; business rules belong in the domain/service layer, not in views or signals.
- **`transaction.atomic()`** wraps a block in a transaction; `ATOMIC_REQUESTS = True` wraps every view. Side effects that must happen only if the transaction commits (emails, publishing events) go in **`transaction.on_commit(…)`** — otherwise a rollback leaves a "payment confirmed" email for a payment that doesn't exist (drill D9.1).

### The ORM's N+1 — and the two fixes

QuerySets are lazy, and following a relation on each object runs a query per object:

```python
# 1 query for 100 payments + 100 queries for their merchants
for p in Payment.objects.all()[:100]:
    print(p.merchant.name)

Payment.objects.select_related("merchant")[:100]    # FK / one-to-one → one query with a JOIN
Merchant.objects.prefetch_related("payments")       # reverse FK / many-to-many → a second query with IN (…)
```

DRF makes this invisible: a nested serializer (`MerchantSerializer` inside `PaymentSerializer`) triggers the extra query per row unless the view's `get_queryset()` adds `select_related`/`prefetch_related`. Pin it with `self.assertNumQueries(2)` (or `django_assert_num_queries` in pytest-django) so it can't regress — drill D4.6. Same problem, same cure as SQLAlchemy's `joinedload`/`selectinload` (Week 1, Day 7).

---

## 5. FastAPI essentials

Pydantic models for request/response with automatic validation and serialization · **dependency injection via `Depends`** (composable, cached per request, ideal for auth and DB sessions) · `BackgroundTasks` for small post-response work (not a job queue — it dies with the process) · middleware · **lifespan** handlers for startup/shutdown (create the connection pool there, not at import).

**Pydantic v2** has a Rust core and is many times faster than v1; `model_validate` / `model_dump` replaced `parse_obj` / `dict`.

**The async trap, in code:**

```python
@app.get("/x")
async def endpoint():
    return sync_db.query(...)     # ❌ blocks the event loop for every concurrent request

@app.get("/x")
def endpoint():                    # ✅ plain def → FastAPI runs it in the threadpool
    return sync_db.query(...)
```

**Knowing that `def` endpoints get a threadpool and `async def` endpoints do not is the single most valuable FastAPI detail.**

---

## 6. API design in one paragraph

Model resources, not RPC verbs · version in the URL path (pragmatic and visible) · **cursor (keyset) pagination** for large or changing sets — offset gets slower with depth and skips or repeats rows when data shifts · **idempotency keys** on every POST that moves money · `429` + `Retry-After` for rate limits · one consistent error format (RFC 9457 Problem Details) · REST for public APIs, gRPC for typed internal calls, GraphQL when clients' data needs vary widely. Each of these gets a full treatment in `tooling/08_fastapi_api_design.md`.

---

## 7. Self-check

1. FastAPI vs Django vs Flask — when each?
2. WSGI vs ASGI — what can ASGI express that WSGI can't? Where do gunicorn and uvicorn fit?
3. `gunicorn -w 4` with sync workers, a view that waits 10 s on an external API, 50 users arrive. What happens, and what are three fixes?
4. What limits concurrency for FastAPI `def` endpoints, and for `async def` endpoints?
5. Walk a request through Django from the worker to the response. Where do cross-cutting concerns go?
6. `select_related` vs `prefetch_related` — when each, and how do you stop an N+1 from coming back?
7. Why does sending an email inside `transaction.atomic()` cause bugs, and what's the fix?
8. Why is `BackgroundTasks` not a job queue?

**Next: the Week 4 practice day (`practice/U04_architecture_delivery.md`), then the exam.**

```quiz
Q: A Django app runs `gunicorn -w 4` with the default sync workers. Each request to `/report` waits 10 s on an external API. How many `/report` requests can be in progress at the same moment?
- [ ] About 50 — the CPU is idle while waiting
- [x] 4 — one per worker process; the rest queue
- [ ] 40 — gunicorn adds 10 threads per worker by default
> The sync worker class handles one request per process. Waiting on I/O doesn't free the worker. Use `gthread` workers, an async stack, or move the slow call off the request path.
```

```quiz
Q: Which call fixes an N+1 when listing payments with their merchant (a ForeignKey)?
- [x] `Payment.objects.select_related("merchant")`
- [ ] `Payment.objects.prefetch_related("merchant")` is the only option for foreign keys
- [ ] `Payment.objects.only("merchant")`
> `select_related` follows forward FK/one-to-one with a JOIN in the same query. `prefetch_related` also works for FKs but uses a second query; it's the tool for reverse FKs and many-to-many.
```
