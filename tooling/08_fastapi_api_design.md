# Day 9 — FastAPI Internals and API Design

> Week 4 Day 27 compared frameworks. Today goes inside FastAPI, then covers API design as a discipline: versioning, pagination, errors, idempotency. The lab puts everything into one small service.

**What you should already know:** what a coroutine and an event loop are (`week2_python/02_asyncio.md` §1), and the HTTP methods and status codes (`tooling/02_http.md` §1 and §2).

**The running example** is a payments API for merchants. A client creates a payment, reads it and lists its payments. Amounts are integers in the smallest unit of the currency (`amount_minor`: 12950 means CHF 129.50), so no float is involved.

---

## 1. FastAPI internals

### 1.1 What FastAPI is made of

You write a Python function with type hints. FastAPI reads the hints once, when the application starts, and derives everything else from them. It is a thin layer over two libraries:

| Part | Its job |
|---|---|
| **Starlette** | The web toolkit: routing, middleware, requests and responses, WebSockets |
| **Pydantic** | Converts and validates data by type hints |
| **FastAPI itself** | Connects both: reads function signatures, resolves dependencies, produces the API description |

The API description is an **OpenAPI** document: a JSON file, in a standard format, that lists every path, parameter, body and response (§2.8).

One request passes these steps:

```text
uvicorn → middleware → router finds the function
        → dependencies run (database connection, current user)
        → path, query, headers and body are validated ── invalid → 422, your function never runs
        → your function
        → the return value is validated and filtered by the response model → JSON
```

### 1.2 WSGI vs ASGI

FastAPI needs an ASGI server. Both names are interfaces between a Python web server and a Python application.

| | **WSGI** | **ASGI** |
|---|---|---|
| Model | Synchronous, one request per thread at a time | **Async, many concurrent requests per process** |
| Signature | `app(environ, start_response)` | `async app(scope, receive, send)` |
| Protocols | HTTP only | **HTTP, WebSocket, lifespan** (start and stop events) |
| Servers | gunicorn, uWSGI | uvicorn, hypercorn, granian |
| Frameworks | Flask, Django | FastAPI, Starlette, Django (also) |

A WSGI application is one function call per request. While it waits for the database, its thread can do nothing else. An ASGI application is a coroutine. While it awaits the database, the event loop runs other requests in the same thread. `week4_architecture/06_web_frameworks.md` §2 builds both by hand.

**Production serving:**

```bash
uvicorn main:app --workers 4                              # uvicorn starts and watches 4 processes
gunicorn main:app -k uvicorn_worker.UvicornWorker -w 4    # gunicorn manages them; needs the package uvicorn-worker
```

`main:app` means "the object `app` in the module `main`". `-w 4` or `--workers 4` is the number of processes, and `-k` selects gunicorn's worker type. The path `uvicorn.workers.UvicornWorker` that you find in older articles has been deprecated since uvicorn 0.30 in favour of the separate package. Recent gunicorn versions also have their own ASGI worker, `-k asgi`.

> "A process manager gives me several processes, restarts crashed ones and replaces them during a deployment. Inside each process, uvicorn runs one event loop. **That's how you use multiple cores with an async framework: processes for parallelism, the event loop for concurrency within each.** One worker per core is the starting point. In Kubernetes I'd run one worker per container and let Kubernetes do the managing."

### 1.3 ⚠️ The `def` vs `async def` rule — the most important FastAPI detail

**The situation.** A service has 50 endpoints. One of them calls an old supplier with the library `requests`, which blocks for one second. Somebody wrote it as `async def`. Under load, *all 50* endpoints become slow, including the health check, and Kubernetes restarts the service.

**The mechanism.** FastAPI treats the two kinds of functions differently:

- `async def`: called directly **on the event loop**. There is one loop and one thread per process. Between two `await`s nothing else runs.
- `def`: called in a **threadpool**, a set of waiting threads. The event loop only awaits the result and stays free. The same is true for dependencies written with `def`.

```python
@app.get("/a")
async def a():
    return sync_db.query(...)          # ❌ BLOCKS THE EVENT LOOP for every concurrent request

@app.get("/b")
def b():
    return sync_db.query(...)          # ✅ FastAPI runs plain `def` in a threadpool

@app.get("/c")
async def c():
    return await async_db.fetch(...)   # ✅ correct async all the way down
```

Three requests of 1 second each, arriving together:

```text
/a   request 1 |████|              all three share one thread:
     request 2      |████|         3 seconds in total,
     request 3           |████|    and every other endpoint waits too

/b   request 1 |████|              three threads:
/c   request 2 |████|              1 second in total
     request 3 |████|              (/c: one thread, three waiting coroutines)
```

> 🎯 "FastAPI inspects your handler. A plain `def` endpoint runs in a threadpool, so blocking I/O in it is safe. An `async def` endpoint runs directly on the event loop, so **any blocking call in it stalls every other concurrent request on that worker.**
>
> The failure mode is nasty because it's invisible under low load. Tests pass, staging looks fine, and then latency grows *linearly* with the number of concurrent requests instead of staying flat, because everything is serialised onto one thread. **The tell is that p99 tracks concurrency** while the CPU is almost idle.
>
> So the rule is: if everything inside awaits, use `async def`. If a dependency is synchronous, like a sync DB driver, a legacy SDK or `requests`, use plain `def` and let FastAPI thread it, or wrap the call in `await asyncio.to_thread(...)`."

(*p99* is the latency that 99 % of the requests stay below.)

**The ceiling nobody mentions.** The threadpool for `def` functions has **40 threads per process** by default. It is the default limit of AnyIO, the async library under Starlette. If an endpoint blocks for 100 ms, one thread serves 10 requests per second, so a process tops out at 40 × 10 = 400 requests per second, no matter how many clients connect. Further requests wait for a thread.

You can raise the limit in the start-up code (the lifespan function, §1.5): `anyio.to_thread.current_default_thread_limiter().total_tokens = 100`. But every extra thread may need its own database connection. Size it with **Little's law**: requests in progress = throughput × time per request. For 300 requests per second at 50 ms you need 300 × 0.05 = 15 threads and 15 connections. More threads would only wait in front of the connection pool. Drill D9.2 in `practice/U09_operations.md` measures the plateau.

### 1.4 Dependency injection

**The problem.** Nearly every endpoint needs a database session and the current user. If each one creates them, the code is repeated, one endpoint forgets the check, and tests need a real token.

With `Depends`, a function declares what it needs, and FastAPI provides it:

```python
from collections.abc import AsyncIterator
from typing import Annotated

from fastapi import Depends, FastAPI, Header, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

app = FastAPI()
engine = create_async_engine("postgresql+asyncpg://localhost/shop", pool_size=10)     # connects lazily
SessionLocal = async_sessionmaker(engine)


async def get_db() -> AsyncIterator[AsyncSession]:
    async with SessionLocal() as session:
        yield session                                  # the endpoint runs while we wait here
                                                       # leaving the block closes the session

Db = Annotated[AsyncSession, Depends(get_db)]          # a reusable name


async def current_user(db: Db, authorization: Annotated[str, Header()]) -> str:
    if authorization != "Bearer demo":                 # a real one verifies a token and loads the user
        raise HTTPException(status_code=401, detail="invalid token")
    return "ana"


@app.get("/orders")
async def list_orders(db: Db, user: Annotated[str, Depends(current_user)]) -> dict[str, str]:
    return {"owner": user}
```

`Annotated[X, ...]` is standard Python: the type is `X`, and the rest is information for FastAPI. For `GET /orders`, FastAPI does this:

1. It reads the signatures and sees that `list_orders` needs `get_db` and `current_user`, and that `current_user` needs `get_db` and a header.
2. It runs `get_db` up to `yield` and keeps the session.
3. It runs `current_user` with that session. If it raises, the endpoint doesn't run.
4. It runs the endpoint with the same session, sends the response, and then resumes `get_db`, which closes the session.

**Why it's good:**

- **Composable.** Dependencies have dependencies; FastAPI resolves the graph.
- **Cached per request by default.** `get_db` ran once although two functions asked for it. `Depends(get_db, use_cache=False)` turns that off.
- **`yield` gives you setup and teardown.** The session closes even after an exception.
- **Overridable in tests.** `app.dependency_overrides[get_db] = fake_db` replaces it everywhere. **That's the testing payoff, and it's dependency inversion at framework level.**

⚠️ **Don't commit after `yield`.** By default that code runs after the response has been sent. If the commit fails there, the client already holds a success answer. Commit in the endpoint or the service.

### 1.5 Lifespan

Some things exist once per process: a connection pool, an HTTP client, a loaded model. **Lifespan** is the place for them. The code before `yield` runs before the first request, the code after it when the process stops.

```python
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

import asyncpg
from fastapi import FastAPI


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    app.state.pool = await asyncpg.create_pool("postgresql://localhost/shop", max_size=10)     # start-up
    yield
    await app.state.pool.close()                                                               # shutdown


app = FastAPI(lifespan=lifespan)
```

Why not create the pool at import time? Importing a module must not open connections: tests and scripts import it too, and there is no running event loop yet. And if a server imports the application before it creates its worker processes, all workers share the same open sockets, and their messages get mixed.

> "Creating connection pools at import time breaks with multiple workers and makes testing painful. Lifespan is the correct hook, and it's the composition root from the hexagonal work: the one place where concrete things are created and connected."

### 1.6 Pydantic v2

A request body is untrusted text. **Pydantic** turns it into a typed object or into a precise list of errors:

```python
from datetime import date
from typing import Annotated, Self

from pydantic import BaseModel, ConfigDict, Field, ValidationError, field_validator, model_validator


class ReportRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")                  # unknown fields are an error
    merchant: Annotated[str, Field(min_length=3)]
    start: date
    end: date

    @field_validator("merchant")                               # one field, after its type check
    @classmethod
    def normalise(cls, value: str) -> str:
        return value.strip().lower()

    @model_validator(mode="after")                             # the whole object
    def check_order(self) -> Self:
        if self.end < self.start:
            raise ValueError("end must not be before start")
        return self


print(ReportRequest.model_validate({"merchant": " ACME ", "start": "2026-01-01", "end": "2026-01-31"}))
for bad in (
    {"merchant": "ac", "end": "2026-01-31", "debug": True},
    {"merchant": "acme", "start": "2026-02-01", "end": "2026-01-31"},
):
    try:
        ReportRequest.model_validate(bad)
    except ValidationError as error:
        print([(e["loc"], e["msg"]) for e in error.errors()])
```

Expected output:

```text
merchant='acme' start=datetime.date(2026, 1, 1) end=datetime.date(2026, 1, 31)
[(('merchant',), 'String should have at least 3 characters'), (('start',), 'Field required'), (('debug',), 'Extra inputs are not permitted')]
[((), 'Value error, end must not be before start')]
```

What to notice:

- The strings became `date` objects. By default Pydantic converts safe cases, so the string `"5"` is accepted for an `int`. `Field(strict=True)` turns that off, which is a good idea for money.
- **All** field errors come in one answer, not only the first. The model validator runs only when every field is valid.
- By default, unknown fields are *ignored* silently. `extra="forbid"` tells a client that it wrote `ammount`.

**From v1 to v2.** The core was rewritten in Rust, and the authors report **5–50× faster** validation than v1. The names changed: `model_validate` and `model_dump` replaced `parse_obj` and `dict`. `field_validator` and `model_validator` replaced `validator` and `root_validator`. `model_config = ConfigDict(...)` replaced the inner class `Config`.

**Use separate request and response models:**

| Model | Contains | Used for |
|---|---|---|
| `OrderCreate` | What a client may choose. No id, no status, no timestamps | Body of `POST` |
| `OrderUpdate` | The changeable fields, all optional | Body of `PATCH` |
| `OrderRead` | Everything the client may see | Every response |

**Reusing one model for all three leaks internal fields and lets clients set server-controlled values.** With a shared model, a client can send `"status": "paid"`. This is a real security issue called *mass assignment*, not only untidy code.

In a `PATCH`, "field not sent" and "field set to null" are different wishes. `body.model_dump(exclude_unset=True)` returns only the fields that the client really sent.

**`response_model` also acts as an output filter.** With `@app.get("/users/{id}", response_model=UserRead)`, fields that are not in `UserRead` are removed from the answer. If your function returns a database row with a password hash, the hash doesn't leave the server.

Validation checks the *form* of the input. "You can't refund more than was captured" needs the database, so it belongs in the service.

### 1.7 The section in one minute

FastAPI = Starlette (web) + Pydantic (validation) + OpenAPI, all driven by type hints. Several cores need several processes, each with its own event loop. `async def` runs on the loop and must never block; `def` runs in a pool of 40 threads. `Depends` builds a graph of dependencies, cached per request, with cleanup after `yield` and overrides in tests. Pools are created in the lifespan. Separate create, update and read models protect the server's fields in both directions.

---

## 2. API design

### 2.1 The problem: you can't change your clients

Inside your own code, renaming a field is a small refactoring. In an API it breaks programs that you can't see, can't deploy and sometimes can't even list. So API design means making decisions that you can live with for years: names, errors, page formats, and what happens when a client repeats a request.

The base is **resources and standard methods**. The URL names a thing, the method says what to do with it:

| Request | Meaning | Success |
|---|---|---|
| `POST /v1/payments` | Create one | `201` with a `Location` header that points to it |
| `GET /v1/payments/pay_123` | Read one | `200`, or `404` |
| `GET /v1/payments?limit=50` | Read a page of the list | `200`, also when the list is empty |
| `PATCH /v1/payments/pay_123` | Change some fields | `200` |
| `POST /v1/payments/pay_123/refunds` | An operation, modelled as a new thing | `201` |

The last row is the useful trick. "Refund" is not a field to overwrite. A refund has its own amount, time and status, so it becomes a resource that can be created, read and listed.

A `404` for somebody else's payment is deliberate. `403` would confirm that the id exists.

### 2.2 Versioning

| Approach | Example | Assessment |
|---|---|---|
| **URL path** | `/v1/orders` | **Pragmatic, visible, cache-friendly. What I'd use.** |
| Header | `Accept: application/vnd.api.v1+json` | Purer REST; harder to test and cache; easy to get wrong |
| Query param | `/orders?version=1` | Rarely used; easy to forget, and then the server must guess |

First decide **what needs a version at all**:

| Change | Breaks clients? |
|---|---|
| New endpoint, new optional parameter, new field in a response | No, if clients ignore unknown fields. Say so in your documentation |
| Remove or rename a field, change its type or its meaning | Yes |
| Make an optional input required, or tighten a validation rule | Yes |
| New value in an enumeration, for example a new `status` | Often yes: clients with a complete `if/else` fall through |

In code, a version is a prefix on a router. Version 2 gets its own models and calls the same service functions, so the business logic exists once:

```python
v1 = APIRouter(prefix="/v1/payments")
v2 = APIRouter(prefix="/v2/payments")      # other request/response models, same service
app.include_router(v1)
app.include_router(v2)
```

To retire a version: announce a date, send the response headers `Deprecation` (RFC 9745) and `Sunset` (RFC 8594, the date when it stops working), log which API keys still use it, contact those clients, and then remove it.

> "URL versioning, and I'd defend it on practicality: it's visible in logs, trivially routable at the gateway, cacheable, and a developer can paste it into a browser. **The more important question is what you version.** I'd version the API surface, not every internal change. Additive changes shouldn't need a version bump at all, which is exactly protobuf's compatibility discipline applied to JSON. Add fields freely; never remove or repurpose one without a version."

### 2.3 Pagination

A list endpoint without a limit works until a merchant has 400,000 payments. Then one request loads all of them into memory. So every list has a maximum page size. The question is how the client asks for the next page.

```http
GET /orders?limit=50&cursor=eyJpZCI6MTIzfQ==
```

| | **Offset** | **Cursor / keyset** |
|---|---|---|
| Query | `ORDER BY … LIMIT 50 OFFSET 10000` | `WHERE (created_at, id) < (?, ?) ORDER BY … LIMIT 50` |
| Meaning | "Skip 10,000 rows" | "Continue after this row" |
| Deep pages | **Degrades: the database reads and discards 10,000 rows** | **Nearly the same at any depth** |
| Concurrent inserts | **Skips or duplicates rows** | Stable |
| Jump to page N | ✅ | ❌ |

A **cursor** is the sort key of the last row, packed into a string. The one above is Base64 for `{"id":123}`. Clients must treat it as opaque and send it back unchanged, so you can change its content later. It's not a secret: anyone can decode it. Therefore the server must still filter by account, and must handle a manipulated cursor.

Three details make it correct:

- **The sort key must be unique.** Many rows can share one `created_at`. Without `id` as a tie-breaker, the rows with the same timestamp at a page border are lost.
- **`(created_at, id) < (?, ?)` compares like words in a dictionary**: first `created_at`, and `id` only if those are equal. PostgreSQL and SQLite use the index for this form. MySQL accepts it, but with another condition in front (`account_id = ?`) it uses the index only for that condition; there you write `created_at < ? OR (created_at = ? AND id < ?)`.
- **An index on the same columns in the same order**, here `(account_id, created_at, id)`. The database goes directly to the position and reads 50 entries (`week1_databases/03_indexes.md` §3).

This script measures both on one million rows and shows the duplicate:

```python
import sqlite3
import time

db = sqlite3.connect(":memory:")
db.execute("CREATE TABLE payments (id INTEGER PRIMARY KEY, created_at INTEGER, reference TEXT)")
db.execute("CREATE INDEX page ON payments (created_at, id)")
db.executemany(
    "INSERT INTO payments VALUES (?, ?, ?)",
    ((n, n // 3, f"INV-{n}") for n in range(1, 1_000_001)),     # three payments share each timestamp
)

OFFSET = "SELECT id, created_at, reference FROM payments ORDER BY created_at DESC, id DESC LIMIT 50 OFFSET ?"
KEYSET = ("SELECT id, created_at, reference FROM payments WHERE (created_at, id) < (?, ?)"
          " ORDER BY created_at DESC, id DESC LIMIT 50")


def timed(sql: str, args: tuple[int, ...]) -> tuple[float, list[tuple]]:
    start = time.perf_counter()
    rows = db.execute(sql, args).fetchall()
    return (time.perf_counter() - start) * 1000, rows


for page in (1, 1_000, 10_000):
    skipped = (page - 1) * 50
    offset_ms, by_offset = timed(OFFSET, (skipped,))
    previous_id = 1_000_001 - skipped                           # the last row of the previous page
    keyset_ms, by_keyset = timed(KEYSET, (previous_id // 3, previous_id))
    print(f"page {page:>6}: offset {offset_ms:7.2f} ms   keyset {keyset_ms:5.2f} ms   same rows: {by_offset == by_keyset}")

first = [row[0] for row in timed(OFFSET, (0,))[1]]
db.execute("INSERT INTO payments VALUES (1000001, 333333, 'new')")
second = [row[0] for row in timed(OFFSET, (50,))[1]]
print("offset repeats:", set(first) & set(second))
after_first = [row[0] for row in timed(KEYSET, (first[-1] // 3, first[-1]))[1]]
print("keyset repeats:", set(first) & set(after_first) or "nothing")
```

Output from one run (the times vary, the rest doesn't):

```text
page      1: offset    0.08 ms   keyset  0.08 ms   same rows: True
page   1000: offset    1.02 ms   keyset  0.03 ms   same rows: True
page  10000: offset   10.17 ms   keyset  0.03 ms   same rows: True
offset repeats: {999951}
keyset repeats: nothing
```

Offset grows with the depth: page 10,000 skips 499,950 entries. The table is in memory here; with cold data on disk the difference is much larger. In the second part, a new payment arrived after the client had read page 1. Every row moved down by one, so the last row of page 1 is also the first row of page 2. With a deletion the opposite happens and one row is never shown.

> "Cursor pagination for anything large or changing. Offset has two problems. It gets slower the deeper you go, because the database still reads and discards the skipped rows. And it's **incorrect under concurrent writes**: an insert before your position repeats an item, a deletion makes you skip one. Cursor pagination is a `WHERE` on an indexed sort key, so its cost hardly depends on depth, and it's stable. **You lose the ability to jump to page 47, which is almost never a real requirement.**"

For a small internal table, offset is fine and gives page numbers for free. A total count is a separate decision: `COUNT(*)` over millions of rows is slow on PostgreSQL, so return `next_cursor` instead of a total.

### 2.4 Errors — RFC 9457 Problem Details

If every endpoint invents its own error format, each client needs special code for each endpoint. **RFC 9457** defines one JSON format for errors, sent with the content type `application/problem+json`:

```json
{
  "type": "https://api.example.com/errors/insufficient-funds",
  "title": "Insufficient funds",
  "status": 402,
  "detail": "Account balance CHF 12.00 is below the required CHF 50.00",
  "instance": "/payments/p_123",
  "balance": 1200,
  "required": 5000
}
```

| Member | Meaning | Who uses it |
|---|---|---|
| `type` | A URI that identifies the *kind* of problem. It never changes | The client's code branches on it |
| `title` | Short text for the kind | Humans |
| `status` | The HTTP status again, for logs | Tools |
| `detail` | What happened in this case | Humans |
| `instance` | Which occurrence | Support |
| `balance`, `required` | *Extension members*: your own structured data | The client's code |

(`402 Payment Required` is formally "reserved for future use" in the HTTP standard. Payment APIs use it for declined payments; `409` or `422` are also defensible. The `type` carries the meaning.)

> "A consistent, machine-readable error envelope. The key property is a **stable `type` URI that clients branch on**, never the human-readable message, because that's for humans and will get reworded. And extension members carry structured data, so the client doesn't parse prose to decide whether to retry. **Same principle as putting structured attributes on an exception rather than formatting everything into the message string.**"

By default, FastAPI answers `{"detail": ...}`. To get one format everywhere, register exception handlers for three sources: your own errors, `RequestValidationError` (invalid input) and Starlette's `HTTPException` (unknown path, wrong method). The lab does it. For an unexpected exception, return a plain 500 with a request id, and put the stack trace in the log, not in the answer.

### 2.5 Idempotency

**The problem.** A client sends `POST /payments` and gets a timeout. Did the payment happen?

```text
client                      server
  │── POST /payments ─────────▶│  creates pay_1
  │          ✗ ◀── 201 ────────│  the answer is lost
  │  timeout: retry            │
  │── POST /payments ─────────▶│  creates pay_2      ❌ the customer pays twice
```

The client can't know, so it must be able to repeat the request safely. `GET`, `PUT` and `DELETE` are idempotent by definition: repeating them leaves the same state. `POST` isn't, so the client adds a unique key for each *intention*:

```http
POST /payments
Idempotency-Key: 8f14e45f-ea2b-4c78-9b6a-1c2d3e4f5a6b
```

The same key means "the same attempt again". A second purchase gets a new key. The header is used by many payment providers. It's still an IETF draft (version 09 of November 2026), not yet an RFC. The draft puts the value in double quotes; many existing APIs, and the lab below, use the bare value.

**The server's algorithm**, in one database transaction:

1. Insert a row with the key. A **unique constraint** on (account, endpoint, key) makes this succeed only once.
2. Succeeded? Do the work, store the response in the same row, commit, answer `201`.
3. Failed because the key exists? Compare a hash of the request body, the *fingerprint*. If it differs, the client has a bug: answer `422`. If it's equal, return the stored response.

If the work fails, the rollback removes the key row too, so the client can try again with the same key.

**Why not first `SELECT`, then `INSERT`?** Two identical requests can arrive at the same moment, for example when a load balancer retries. Both read "no such key" and both create a payment. **A read-then-write check is itself a race.** With the constraint, PostgreSQL makes the second `INSERT` wait until the first transaction ends. After the commit, the second one sees the conflict and returns the stored answer.

**When the work includes a call to another system**, such as a card network, the transaction can't cover it, and you shouldn't hold it open during the call. Then the key row needs a state:

```text
transaction 1:  insert the key with state "in progress", insert the payment as "pending"
remote call:    send the payment to the provider, with OUR idempotency key for THEM
transaction 2:  store the result, set the key to "done"
```

A duplicate that arrives in the middle finds "in progress" and gets `409` with `Retry-After`. If the process dies after transaction 1, a background job finds old "in progress" rows and asks the provider what happened. The simplest design avoids the state: answer `201` with `"status": "pending"` at once, and let a worker make the remote call (outbox, `week4_architecture/02_pubsub_messaging.md` §3). The lab of this chapter answers `pending` in this way, but it has no worker, so its payments stay pending.

> "Client generates a key, server stores it with the response in the same transaction as the effect, and a repeat returns the stored response rather than re-executing. **Two details people miss:** the key should be scoped per endpoint and per account, so keys can't collide across resources. And you need to handle the *concurrent* duplicate, two identical requests in flight at the same time. That means a unique constraint and treating the violation as 'in progress' or 'already done', not just a pre-check."

Keys don't live forever: delete them after a documented time, for example 24 hours. It must be longer than the longest retry period of your clients.

### 2.6 Rate limiting

One client with a bug can send 5,000 requests per second and take the capacity of all others. A **rate limit** gives each client a budget. The usual algorithm is the **token bucket**: a bucket holds up to `capacity` tokens and refills at a fixed rate; each request takes one. A quiet client can send a short burst, but not a permanent flood.

```python
import time
from collections.abc import Callable


class TokenBucket:
    def __init__(self, capacity: float, per_second: float, now: Callable[[], float] = time.monotonic) -> None:
        self.capacity, self.per_second, self.now = capacity, per_second, now
        self.tokens, self.updated = capacity, now()

    def take(self) -> float:
        """Take one token. Return 0 if allowed, otherwise the seconds to wait."""
        t = self.now()
        self.tokens = min(self.capacity, self.tokens + (t - self.updated) * self.per_second)
        self.updated = t
        if self.tokens >= 1:
            self.tokens -= 1
            return 0.0
        return (1 - self.tokens) / self.per_second


clock = 0.0
bucket = TokenBucket(capacity=3, per_second=0.5, now=lambda: clock)
print([bucket.take() for _ in range(4)])       # a burst of four calls at second 0
clock = 2.0
print(bucket.take(), bucket.take())            # two seconds later: one new token
```

Output:

```text
[0.0, 0.0, 0.0, 2.0]
0.0 2.0
```

Three calls pass at once, because the bucket was full. The fourth must wait 2 seconds, because one token takes 1 / 0.5 = 2 seconds. That number goes into the answer:

```http
HTTP/1.1 429 Too Many Requests
Retry-After: 2
Content-Type: application/problem+json
```

`Retry-After` is the standard header. Many APIs also announce the remaining budget in *every* answer, so that good clients slow down early. An IETF draft defines two fields for this, `RateLimit-Policy` and `RateLimit`. You will also meet older non-standard names such as `X-RateLimit-Remaining`.

⚠️ This class counts in the memory of one process. With 4 workers on 3 machines, a client gets 12 budgets. In production the counter lives in Redis and is updated atomically, or the API gateway does it. `tooling/11_scalability.md` §6 has the algorithms and the Redis script. Limit by account or API key; many innocent users can share one IP address.

### 2.7 The rest

- **Filtering and sorting:** `GET /payments?status=failed&sort=-created_at`. Use an allowlist: `Literal["created_at", "-created_at"]` in the signature rejects everything else. Never put a client's column name into SQL. Values go in as parameters, but column names can't be parameters, which is how injection happens here.
- **Partial responses:** `?fields=id,total` returns only some fields. Useful for mobile clients with large objects. It makes caching and testing harder, so add it only when somebody needs it.
- **HATEOAS** (hypermedia as the engine of application state): the response contains links to the next possible actions, such as `"refund": "/payments/p_1/refunds"`. Know the term, and be honest that it's rarely implemented completely.
- **Bulk endpoints:** accept an array and return a status *per item*, because partial failure is the normal case. Item 17 of 100 has an invalid IBAN; the other 99 are fine. Also set a maximum size.
- **Long operations:** a report that takes two minutes doesn't fit into one request. Answer `202 Accepted` with a `Location` such as `/reports/r_7`. The client polls it until `status` is `done`, or you call the client's webhook.

### 2.8 OpenAPI: the contract as a file

FastAPI generates the OpenAPI document from your signatures. It serves it at `/openapi.json`, with an interactive page at `/docs`. Three uses matter more than the pretty page:

1. **Generated clients.** Tools create a typed client library in TypeScript, Kotlin or Python from the file.
2. **Review.** Export the file and commit it. A pull request then shows a change of the API as a diff.
3. **A gate in CI.** A tool such as `oasdiff` compares the old and the new file and fails the build when a change is breaking, for example a removed field.

This exports the file from the application of the lab, without starting a server:

```bash
uv run python -c "import json; from main import app; print(json.dumps(app.openapi(), indent=2))" > openapi.json
```

Document the errors too. FastAPI knows only the success model and the 422. Other answers are declared with `responses={404: {"model": ProblemModel}}` in the decorator. If your handler changes the format of the 422, declare that as well, otherwise the document describes the wrong format.

### 2.9 The section in one minute

- Resources and standard methods; model operations such as a refund as new resources.
- Version in the path. Additive changes need no new version; removing, renaming, or tightening does.
- Keyset pagination with a unique sort key and a matching index. Offset is slow at depth and wrong under writes.
- One error format (RFC 9457). Clients branch on `type`, never on the text.
- `Idempotency-Key`: unique constraint, stored response in the same transaction, fingerprint of the body, a plan for the concurrent duplicate.
- `429` with `Retry-After`; counters shared between processes.
- The OpenAPI file is a contract: commit it and check it for breaking changes.

---

## 3. Lab

**Goal:** measure the async trap, then build and test one complete small service. **Time:** about 2 hours. **You need** `uv` and Python 3.12 or newer; the database is SQLite, so nothing else has to be installed.

```bash
uv init --python 3.14 payments-api && cd payments-api
uv add fastapi "uvicorn[standard]"
uv add --dev pytest httpx
```

`httpx` is the HTTP client that FastAPI's test client uses. Recent Starlette versions prefer its successor `httpx2` and print a deprecation warning when only `httpx` is installed. If you see that warning, run `uv add --dev httpx2`.

### 3.1 The async trap

Save this as `trap.py`:

```python
import asyncio
import time

from fastapi import FastAPI

app = FastAPI()


@app.get("/blocking")
async def blocking() -> dict[str, bool]:       # ❌ blocks the event loop
    time.sleep(1)
    return {"ok": True}


@app.get("/threaded")
def threaded() -> dict[str, bool]:             # ✅ runs in the threadpool
    time.sleep(1)
    return {"ok": True}


@app.get("/proper")
async def proper() -> dict[str, bool]:         # ✅ gives the loop back while it waits
    await asyncio.sleep(1)
    return {"ok": True}
```

And this as `fire.py`. It sends 10 requests at the same time to each path and measures the total:

```python
import sys
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor


def call(url: str) -> None:
    with urllib.request.urlopen(url, timeout=60) as response:
        response.read()


for path in sys.argv[1:]:
    start = time.perf_counter()
    with ThreadPoolExecutor(max_workers=10) as pool:       # 10 requests at the same time
        list(pool.map(call, [f"http://127.0.0.1:8000{path}"] * 10))
    print(f"{path:<10} {time.perf_counter() - start:5.1f} s")
```

1. Terminal 1: `uv run uvicorn trap:app --workers 1`
2. Predict the three times.
3. Terminal 2: `uv run python fire.py /blocking /threaded /proper`

Expected output (± 0.2 s):

```text
/blocking   10.0 s
/threaded    1.0 s
/proper      1.0 s
```

Now start `fire.py /blocking` again, and during those 10 seconds call `/proper` once with `curl`. It waits too, although its own code is correct. This is how one bad endpoint takes down a whole service.

**That measurement is the whole lesson, and it's a number you can quote.** If `/blocking` needs only 1 second, you probably started more than one worker or wrote `def`.

### 3.2 The service: storage first

The service has three files. `store.py` contains the rules and the SQL, and it knows nothing about HTTP. So you can test it alone, and a queue worker could use it too.

```python
# store.py
"""Payments in SQLite. This file knows nothing about HTTP."""
import base64
import binascii
import hashlib
import json
import sqlite3
import uuid
from collections.abc import Iterator
from contextlib import contextmanager
from datetime import datetime, timezone

SCHEMA = """
CREATE TABLE IF NOT EXISTS payments (
    id TEXT PRIMARY KEY, account_id TEXT NOT NULL, amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
    currency TEXT NOT NULL, reference TEXT NOT NULL, status TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS payments_page ON payments (account_id, created_at, id);
CREATE TABLE IF NOT EXISTS idempotency_keys (
    account_id TEXT NOT NULL, endpoint TEXT NOT NULL, key TEXT NOT NULL,
    fingerprint TEXT NOT NULL, response TEXT,
    PRIMARY KEY (account_id, endpoint, key)
);
"""
COLUMNS = "id, amount_minor, currency, reference, status, created_at"


class KeyReused(Exception):
    """The same idempotency key came with a different request."""


class BadCursor(Exception):
    """The cursor was not produced by this API."""


def connect(path: str) -> sqlite3.Connection:
    conn = sqlite3.connect(path, timeout=5, isolation_level=None, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    return conn


@contextmanager
def transaction(conn: sqlite3.Connection) -> Iterator[None]:
    conn.execute("BEGIN IMMEDIATE")
    try:
        yield
    except BaseException:
        conn.execute("ROLLBACK")
        raise
    conn.execute("COMMIT")


def create_payment(
    conn: sqlite3.Connection, account_id: str, key: str, data: dict[str, object]
) -> tuple[dict[str, object], bool]:
    """Return (payment, replayed)."""
    fingerprint = hashlib.sha256(json.dumps(data, sort_keys=True).encode()).hexdigest()
    scope = (account_id, "POST /v1/payments", key)
    with transaction(conn):
        inserted = conn.execute(
            "INSERT INTO idempotency_keys (account_id, endpoint, key, fingerprint) VALUES (?, ?, ?, ?)"
            " ON CONFLICT DO NOTHING",
            (*scope, fingerprint),
        ).rowcount
        if inserted == 0:
            row = conn.execute(
                "SELECT fingerprint, response FROM idempotency_keys"
                " WHERE account_id = ? AND endpoint = ? AND key = ?", scope
            ).fetchone()
            if row["fingerprint"] != fingerprint:
                raise KeyReused(key)
            return json.loads(row["response"]), True
        payment: dict[str, object] = {
            "id": f"pay_{uuid.uuid4().hex}", **data, "status": "pending",
            "created_at": datetime.now(timezone.utc).isoformat(timespec="microseconds"),
        }
        conn.execute(
            f"INSERT INTO payments (account_id, {COLUMNS})"
            " VALUES (:account_id, :id, :amount_minor, :currency, :reference, :status, :created_at)",
            {"account_id": account_id, **payment},
        )
        conn.execute(
            "UPDATE idempotency_keys SET response = ? WHERE account_id = ? AND endpoint = ? AND key = ?",
            (json.dumps(payment), *scope),
        )
    return payment, False


def get_payment(conn: sqlite3.Connection, account_id: str, payment_id: str) -> dict[str, object] | None:
    row = conn.execute(
        f"SELECT {COLUMNS} FROM payments WHERE id = ? AND account_id = ?", (payment_id, account_id)
    ).fetchone()
    return dict(row) if row else None


def encode_cursor(created_at: str, payment_id: str) -> str:
    return base64.urlsafe_b64encode(json.dumps([created_at, payment_id]).encode()).decode()


def decode_cursor(cursor: str) -> tuple[str, str]:
    try:
        created_at, payment_id = json.loads(base64.urlsafe_b64decode(cursor))
    except (binascii.Error, ValueError, TypeError) as error:
        raise BadCursor(cursor) from error
    return str(created_at), str(payment_id)


def list_payments(
    conn: sqlite3.Connection, account_id: str, limit: int, cursor: str | None = None
) -> tuple[list[dict[str, object]], str | None]:
    """Return one page, newest first, and the cursor of the next page."""
    where, args = "account_id = ?", [account_id]
    if cursor is not None:
        where += " AND (created_at, id) < (?, ?)"
        args += decode_cursor(cursor)
    rows = conn.execute(
        f"SELECT {COLUMNS} FROM payments WHERE {where} ORDER BY created_at DESC, id DESC LIMIT ?",
        (*args, limit + 1),                                # one extra row: is there a next page?
    ).fetchall()
    page = [dict(row) for row in rows[:limit]]
    has_more = len(rows) > limit
    return page, encode_cursor(str(page[-1]["created_at"]), str(page[-1]["id"])) if has_more else None
```

Read these places slowly:

- **`connect`**: `isolation_level=None` means that this code controls transactions itself. `check_same_thread=False` is needed because FastAPI may run the dependency and the endpoint in two different threads of the pool. That's safe here, because each request has its own connection and uses it in one thread at a time.
- **`transaction`**: `BEGIN IMMEDIATE` takes SQLite's write lock at the start. A second writer waits up to 5 seconds (`timeout=5`).
- **`create_payment`**: `ON CONFLICT DO NOTHING` turns the constraint violation into "0 rows inserted" (`rowcount`). PostgreSQL has the same clause. There it's important, because a real error would abort the transaction. The fingerprint uses `sort_keys=True`, so the order of JSON fields doesn't matter.
- **`get_payment`**: the account is part of the `WHERE`. A foreign payment is "not found".
- **`list_payments`**: it reads `limit + 1` rows. If the extra row exists, there is a next page. The extra row itself is not returned.
- **`decode_cursor`**: everything that isn't a valid cursor becomes one error type. A forged but well-formed cursor only moves the position inside the caller's own payments.

**Check it without any web framework.** Save as `check_store.py` and run `uv run python check_store.py`. Twenty threads send the same key at the same time:

```python
import tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import store

path = str(Path(tempfile.mkdtemp()) / "check.db")
conn = store.connect(path)
conn.executescript(store.SCHEMA)
data: dict[str, object] = {"amount_minor": 12950, "currency": "CHF", "reference": "INV-1"}


def attempt(_: int) -> tuple[object, bool]:
    own = store.connect(path)
    payment, replayed = store.create_payment(own, "acc_ana", "key-1", data)
    own.close()
    return payment["id"], replayed


with ThreadPoolExecutor(max_workers=20) as pool:
    results = list(pool.map(attempt, range(20)))
print("different payments:", len({payment_id for payment_id, _ in results}))
print("really created:    ", sum(not replayed for _, replayed in results))
```

Output:

```text
different payments: 1
really created:     1
```

### 3.3 The service: HTTP

`main.py` translates HTTP into calls of `store` and back:

```python
# main.py
import os
import sqlite3
from collections.abc import AsyncIterator, Iterator
from contextlib import asynccontextmanager
from datetime import datetime
from http import HTTPStatus
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, FastAPI, Header, Query, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, ConfigDict, Field
from starlette.exceptions import HTTPException as StarletteHTTPException

import store


# --- models: the contract with the client -----------------------------------------------------
class PaymentCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    amount_minor: Annotated[int, Field(gt=0, le=100_000_000, strict=True)]     # 12950 = CHF 129.50
    currency: Literal["CHF", "EUR"]
    reference: Annotated[str, Field(min_length=1, max_length=35)]


class PaymentRead(BaseModel):
    id: str
    amount_minor: int
    currency: str
    reference: str
    status: Literal["pending", "succeeded", "failed"]
    created_at: datetime


class PaymentPage(BaseModel):
    items: list[PaymentRead]
    next_cursor: str | None


# --- errors: one format for all of them (RFC 9457) --------------------------------------------
class Problem(Exception):
    def __init__(self, status: int, slug: str, title: str, detail: str, **extra: object) -> None:
        super().__init__(detail)
        self.status, self.slug, self.title, self.detail, self.extra = status, slug, title, detail, extra


def problem_response(request: Request, problem: Problem, headers: dict[str, str] | None = None) -> JSONResponse:
    body = {
        "type": f"https://api.example.com/errors/{problem.slug}", "title": problem.title,
        "status": problem.status, "detail": problem.detail, "instance": request.url.path, **problem.extra,
    }
    return JSONResponse(body, problem.status, headers=headers, media_type="application/problem+json")


# --- start-up and dependencies ----------------------------------------------------------------
@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    app.state.db_path = os.environ.get("PAYMENTS_DB", "payments.db")
    conn = store.connect(app.state.db_path)
    conn.executescript(store.SCHEMA)
    conn.close()
    yield                                                   # the service answers requests here


def get_conn(request: Request) -> Iterator[sqlite3.Connection]:
    conn = store.connect(request.app.state.db_path)
    try:
        yield conn
    finally:
        conn.close()


TOKENS = {"demo-ana": "acc_ana", "demo-bob": "acc_bob"}     # demo only: a real service verifies signed tokens
bearer = HTTPBearer(auto_error=False)


def current_account(credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)]) -> str:
    account = TOKENS.get(credentials.credentials) if credentials else None
    if account is None:
        raise Problem(401, "unauthenticated", "Unauthenticated", "Send a valid bearer token.")
    return account


Conn = Annotated[sqlite3.Connection, Depends(get_conn)]
Account = Annotated[str, Depends(current_account)]

# --- endpoints: translate HTTP to a call and back ---------------------------------------------
router = APIRouter(prefix="/v1/payments", tags=["payments"])


@router.post("", status_code=201, response_model=PaymentRead)
def create_payment(
    body: PaymentCreate, conn: Conn, account: Account, response: Response,
    idempotency_key: Annotated[str, Header(min_length=8, max_length=100)],
) -> dict[str, object]:
    try:
        payment, replayed = store.create_payment(conn, account, idempotency_key, body.model_dump())
    except store.KeyReused:
        raise Problem(422, "idempotency-key-reused", "Idempotency key reused",
                      "This key was already used with a different request body.") from None
    response.headers["Location"] = f"/v1/payments/{payment['id']}"
    if replayed:
        response.headers["Idempotent-Replayed"] = "true"
    return payment


@router.get("/{payment_id}", response_model=PaymentRead)
def read_payment(payment_id: str, conn: Conn, account: Account) -> dict[str, object]:
    payment = store.get_payment(conn, account, payment_id)
    if payment is None:
        raise Problem(404, "payment-not-found", "Payment not found", f"No payment {payment_id}.")
    return payment


@router.get("", response_model=PaymentPage)
def list_payments(
    conn: Conn, account: Account,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
    cursor: str | None = None,
) -> dict[str, object]:
    try:
        items, next_cursor = store.list_payments(conn, account, limit, cursor)
    except store.BadCursor:
        raise Problem(400, "invalid-cursor", "Invalid cursor", "Use next_cursor exactly as received.") from None
    return {"items": items, "next_cursor": next_cursor}


# --- the application --------------------------------------------------------------------------
app = FastAPI(title="Payments API", version="1.0.0", lifespan=lifespan)
app.include_router(router)


@app.exception_handler(Problem)
async def on_problem(request: Request, exc: Problem) -> JSONResponse:
    return problem_response(request, exc, {"WWW-Authenticate": "Bearer"} if exc.status == 401 else None)


@app.exception_handler(RequestValidationError)
async def on_validation_error(request: Request, exc: RequestValidationError) -> JSONResponse:
    errors = [{"field": ".".join(map(str, e["loc"])), "message": e["msg"]} for e in exc.errors()]
    return problem_response(request, Problem(422, "invalid-request", "Invalid request",
                                             "One or more fields are invalid.", errors=errors))


@app.exception_handler(StarletteHTTPException)              # unknown path, wrong method
async def on_http_error(request: Request, exc: StarletteHTTPException) -> JSONResponse:
    title = HTTPStatus(exc.status_code).phrase
    slug = title.lower().replace(" ", "-")
    return problem_response(request, Problem(exc.status_code, slug, title, str(exc.detail)), exc.headers)
```

What to notice:

- All endpoints are `def`, because `sqlite3` blocks. FastAPI runs them in the threadpool. The lifespan and the exception handlers don't wait for anything slow, so `async def` is fine there.
- `Conn` and `Account` are annotated types. An endpoint that needs an account can't forget the check, because the check is what delivers the value.
- `HTTPBearer` reads `Authorization: Bearer <token>` and also puts a login button into `/docs`. `auto_error=False` lets our own code create the 401, in our format.
- The parameter `idempotency_key` becomes the header `Idempotency-Key`. It has no default, so a missing header gives 422. (The IETF draft suggests 400 for this. Either is fine if you document it.)
- `raise ... from None` hides the original exception from the traceback, because it was expected.
- The handler for `StarletteHTTPException` also catches FastAPI's own `HTTPException`, which is a subclass.

Start it with `uv run uvicorn main:app --reload` (`--reload` restarts the server when a file changes; for development only). In a second terminal:

```bash
curl -i http://127.0.0.1:8000/v1/payments \
  -H "Authorization: Bearer demo-ana" -H "Idempotency-Key: order-1001-try" \
  -H "Content-Type: application/json" \
  -d '{"amount_minor": 12950, "currency": "CHF", "reference": "INV-1"}'
```

`-i` prints the response headers, `-H` adds a request header, and `-d` sends a body and makes the request a `POST`. Expected output, shortened (id and time differ):

```text
HTTP/1.1 201 Created
location: /v1/payments/pay_5f0c…
content-type: application/json

{"id":"pay_5f0c…","amount_minor":12950,"currency":"CHF","reference":"INV-1","status":"pending","created_at":"2026-12-22T14:03:11.123456Z"}
```

Now try these and predict the status before each one:

| Change | Result |
|---|---|
| Send exactly the same command again | `201`, same id, plus `idempotent-replayed: true` |
| Same key, other amount | `422`, type `…/idempotency-key-reused` |
| New key, `"amount_minor": 0` | `422`, type `…/invalid-request`, `errors` names `body.amount_minor` |
| New key, `"status": "succeeded"` added to the body | `422`, "Extra inputs are not permitted" |
| No `Authorization` header | `401` with `www-authenticate: Bearer` |
| `GET /v1/payments/<id>` with `Bearer demo-bob` | `404`: Bob can't see that Ana's payment exists |
| `GET /v1/payments?cursor=abc` with a valid token | `400`, type `…/invalid-cursor` |
| `GET /nothing` | `404`, also as `application/problem+json` |

Then open `http://127.0.0.1:8000/docs` and find the constraints of `amount_minor` in the schema.

### 3.4 The service: tests

```python
# test_main.py
from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from main import app, current_account

BODY = {"amount_minor": 12950, "currency": "CHF", "reference": "INV-2026-117"}


@pytest.fixture
def client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Iterator[TestClient]:
    monkeypatch.setenv("PAYMENTS_DB", str(tmp_path / "test.db"))     # a fresh database for each test
    app.dependency_overrides[current_account] = lambda: "acc_test"   # no token needed in tests
    with TestClient(app) as test_client:                             # "with" runs the lifespan
        yield test_client
    app.dependency_overrides.clear()


def post(client: TestClient, key: str, **changes: object):
    return client.post("/v1/payments", json=BODY | changes, headers={"Idempotency-Key": key})


def test_create_and_read(client: TestClient) -> None:
    created = post(client, "key-00001")
    assert created.status_code == 201
    assert created.json()["status"] == "pending"
    assert client.get(created.headers["Location"]).json() == created.json()


def test_repeat_returns_the_same_payment(client: TestClient) -> None:
    first, second = post(client, "key-00001"), post(client, "key-00001")
    assert second.json() == first.json()
    assert second.headers["Idempotent-Replayed"] == "true"
    assert len(client.get("/v1/payments").json()["items"]) == 1


def test_same_key_other_body(client: TestClient) -> None:
    post(client, "key-00001")
    response = post(client, "key-00001", amount_minor=1)
    assert response.status_code == 422
    assert response.json()["type"].endswith("/idempotency-key-reused")


@pytest.mark.parametrize(
    "changes", [{"amount_minor": 0}, {"amount_minor": "12950"}, {"currency": "USD"}, {"status": "succeeded"}]
)
def test_invalid_bodies(client: TestClient, changes: dict[str, object]) -> None:
    response = post(client, "key-00001", **changes)
    assert response.status_code == 422
    assert response.headers["content-type"] == "application/problem+json"
    assert response.json()["errors"][0]["field"] == f"body.{next(iter(changes))}"


def test_pages_have_no_gaps(client: TestClient) -> None:
    for n in range(5):
        post(client, f"key-{n:05}", reference=f"R{n}")
    seen: list[str] = []
    cursor: str | None = None
    while True:
        params = {"limit": 2} | ({"cursor": cursor} if cursor else {})
        page = client.get("/v1/payments", params=params).json()
        seen += [item["reference"] for item in page["items"]]
        cursor = page["next_cursor"]
        if cursor is None:
            break
    assert seen == ["R4", "R3", "R2", "R1", "R0"]


def test_token_is_required(client: TestClient) -> None:
    app.dependency_overrides.clear()                                 # use the real check
    response = client.get("/v1/payments")
    assert response.status_code == 401
    assert response.headers["WWW-Authenticate"] == "Bearer"
```

Run `uv run pytest -q`. Expected: `9 passed` (six functions, one of them with four cases).

`TestClient` calls the application in the same process, without a network or a running server. `with TestClient(app)` is important: without `with`, the lifespan doesn't run, the table doesn't exist, and you get `no such table`. `dependency_overrides` replaces the login in most tests, and the last test removes the override to check the real one.

**What these tests can't show:** the async trap (one request at a time) and the concurrent duplicate. That's why §3.1 and `check_store.py` exist.

### 3.5 Extensions, each with a hint

1. **Rate limit.** Write a dependency `limited(account: Account)` that keeps one `TokenBucket` (§2.6) per account in a dictionary and raises `Problem(429, …)`.
2. **Refunds.** Add `POST /v1/payments/{id}/refunds`.
3. **Compare pagination.** Run the script of §2.3 with five million rows.

<details markdown="1">
<summary><strong>Hints and solutions</strong></summary>

**Extension 1.** Put the class `TokenBucket` of §2.6, `import math` and `BUCKETS: dict[str, TokenBucket] = {}` in `main.py`. The dependency:

```python
def limited(account: Account) -> None:
    bucket = BUCKETS.setdefault(account, TokenBucket(capacity=10, per_second=5))
    wait = bucket.take()
    if wait > 0:
        raise Problem(429, "rate-limited", "Too many requests", "Slow down.", retry_after=math.ceil(wait))
```

Attach it to all routes of the router with `APIRouter(prefix="/v1/payments", dependencies=[Depends(limited)])`. In `on_problem`, copy `exc.extra["retry_after"]` into the header `Retry-After`. Two weaknesses to name: two threads can enter `take` at the same time, so a `threading.Lock` is needed for exact counts; and each worker process has its own dictionary, so production uses Redis or the gateway.

**Extension 2.** The table `refunds` has `id`, `payment_id`, `amount_minor`, `created_at`. The rule "the sum of refunds must not exceed the payment" must be checked inside the write transaction: read the sum, compare, insert. In SQLite, `BEGIN IMMEDIATE` prevents a second writer in between. In PostgreSQL, lock the payment row first with `SELECT … FOR UPDATE`. Too much is a `409` with a type such as `refund-exceeds-payment` and the extension member `refundable_minor`. The endpoint needs an idempotency key too, with its own `endpoint` value in the key table.

**Extension 3.** Keyset stays at hundredths of a millisecond, and offset grows in proportion to the number of skipped rows. In PostgreSQL, compare both plans with `EXPLAIN (ANALYZE, BUFFERS)`: for offset, the index scan returns `offset + 50` rows and the `Limit` node throws most of them away. Drill D9.3 does exactly this.

</details>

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
12. A `def` endpoint blocks for 200 ms. What is the maximum throughput of one process, and what limits raising it?
13. Why shouldn't you commit in the code after `yield` of a dependency?
14. Why must the sort key of a cursor be unique?
15. The same idempotency key arrives with a different body. What do you answer, and how do you detect it?
16. Your rate limiter works in development but lets through 12 times the limit in production. Why?

<details markdown="1">
<summary><strong>Answers</strong></summary>

**1.** WSGI is one synchronous function call per request, so a waiting request occupies a thread. ASGI is a coroutine that exchanges events, so one process interleaves many requests and can also hold WebSockets. For several cores you start several processes, with `uvicorn --workers`, gunicorn or one container per process. Each has its own event loop.

**2.** `async def` runs directly on the event loop. `def` runs in a threadpool, 40 threads per process by default, while the loop only waits for the result. So blocking code is safe in `def` and harmful in `async def`.

**3.** The latency of all endpoints grows with the number of concurrent requests, while the CPU is almost idle. Tests send one request at a time, so nobody waits behind the blocked loop.

**4.** Dependencies compose into a graph, are cached per request, and have cleanup with `yield`. For tests, `app.dependency_overrides` replaces a database session or a login everywhere, without patching.

**5.** For things that exist once per process: pools, clients, models. At import there is no running event loop, tests and scripts open connections without wanting to, and worker processes that are forked afterwards share sockets.

**6.** The client may choose fewer fields than it may see. With one shared model, a client could set `status` or `id` (mass assignment), and internal fields could appear in responses.

**7.** From leaking data. Fields that aren't in the model are removed from the response, for example a password hash in a returned database row. It also validates what you return.

**8.** Cost: the database reads and discards all skipped rows, so deep pages are slow. Correctness: rows inserted or deleted between two requests shift the positions, so items are repeated or skipped.

**9.** On the stable `type` URI, or an equivalent code. The message is for humans, will be reworded or translated, and must stay free to change.

**10.** Scope the key by account and endpoint, so that keys can't collide. Handle the concurrent duplicate with a unique constraint, because a check followed by an insert is a race. A third one: compare a fingerprint of the body, and store the response in the same transaction as the effect.

**11.** The public surface: removed or renamed fields, changed types or meanings, stricter validation. New optional parameters, new response fields and new endpoints don't need a new version, provided clients ignore unknown fields.

**12.** 40 threads / 0.2 s = 200 requests per second. You can raise the number of threads, but each blocked thread usually holds a database connection, so the pool and the database become the next limit.

**13.** By default it runs after the response was sent. If the commit fails then, the client already has a `201` for something that doesn't exist.

**14.** Rows with the same `created_at` have no defined order among themselves. If the page border falls between them, "older than the last one" excludes the rest of the group and they are never shown. Adding the `id` gives every row its own position.

**15.** `422` with its own problem type. A hash of the original body is stored with the key and compared. Returning the old response would hide a bug in the client.

**16.** The counter is in the memory of each process. With 4 workers on 3 machines, there are 12 counters. Use one shared, atomically updated counter, for example in Redis, or limit at the gateway.

</details>

**Tomorrow: monolith vs microservices.**
