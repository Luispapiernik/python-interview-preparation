# Day 27 — Python Web Frameworks and How They Serve Requests

> **Python Web Frameworks: N/A** — *"I just tested the AsyncIO knowledge."* Another untested box, and one where you have direct experience (FastAPI at Guane, API work at Bold and Headcount365). Today covers what the Week 4 exam asks: choosing between Django, FastAPI and Flask; WSGI vs ASGI; how a request travels through Django; the ORM's N+1 trap; and — the part most candidates can't answer — how many requests a deployment can actually serve at once.
>
> **Deeper versions:** Django internals and MVC in `tooling/07_mvc_django.md`, FastAPI internals and API design in `tooling/08_fastapi_api_design.md`. System design moved to Week 7 (Days 46–47), where it has a full method and six timed drills.

**How to read the code.** Blocks followed by "Output" run with the standard library alone. Blocks that import Django, Flask or FastAPI need that package and show the shape of a real project.

---

## 1. The comparison

### 1.1 What a web framework does for you

An HTTP request is text that arrives on a network connection: a method, a path, headers and perhaps a body. Your business code wants something else: "find payment p-1 for this user". Between the two there is work that every application needs:

1. **Routing**: decide from the method and the path which function runs.
2. **Parsing and validation**: turn text into typed values, and refuse bad input.
3. **Cross-cutting concerns**: authentication, logging, error handling, for all endpoints.
4. **Serialization**: turn the result back into bytes, usually JSON, with a status code and headers.

A **web framework** provides these parts, so that you write only the function in the middle. That function is called a *view* in Django and Flask, and a *path operation* or *endpoint* in FastAPI. The frameworks differ in how much more they bring.

### 1.2 The same endpoint three times

The task: `GET /payments/p-1` returns the payment as JSON, or 404 if it does not exist. `PAYMENTS` stands for the storage.

```python
# FastAPI
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel

app = FastAPI()
PAYMENTS = {"p-1": {"id": "p-1", "amount": 1_000, "internal_note": "vip"}}


class PaymentOut(BaseModel):                          # describes the response
    id: str
    amount: int


@app.get("/payments/{payment_id}")
def read_payment(payment_id: str) -> PaymentOut:      # the type hints drive validation and docs
    if payment_id not in PAYMENTS:
        raise HTTPException(status_code=404, detail="unknown payment")
    return PaymentOut(**PAYMENTS[payment_id])         # internal_note is not a field: it is not sent
```

```python
# Flask
from flask import Flask, abort, jsonify
from flask.typing import ResponseReturnValue

app = Flask(__name__)
PAYMENTS = {"p-1": {"id": "p-1", "amount": 1_000}}


@app.get("/payments/<payment_id>")
def read_payment(payment_id: str) -> ResponseReturnValue:
    if payment_id not in PAYMENTS:
        abort(404)
    return jsonify(PAYMENTS[payment_id])              # you choose the fields and the format
```

```python
# Django: the model, the view and the route live in three files of an "app"
from django.db import models
from django.http import HttpRequest, JsonResponse
from django.shortcuts import get_object_or_404
from django.urls import path


class Payment(models.Model):                          # models.py: becomes a database table
    id = models.CharField(primary_key=True, max_length=40)
    amount = models.BigIntegerField()


def read_payment(request: HttpRequest, payment_id: str) -> JsonResponse:      # views.py
    payment = get_object_or_404(Payment, pk=payment_id)
    return JsonResponse({"id": payment.id, "amount": payment.amount})


urlpatterns = [path("payments/<str:payment_id>", read_payment)]               # urls.py
```

FastAPI reads the type hints, so the contract is in the signature. Flask gives you the request and leaves the rest to you. Django already includes the database layer.

### 1.3 The table

| | **FastAPI** | **Django** | **Flask** |
|---|---|---|---|
| Style | Async-native, ASGI | Batteries-included, WSGI (+ASGI) | Microframework, WSGI |
| Validation | **Pydantic, from type hints** | Forms / DRF serializers | Manual or extensions |
| ORM | None (bring SQLAlchemy) | **Django ORM + migrations** | None |
| Admin | None | **Auto-generated admin** | None |
| Docs | **Automatic OpenAPI/Swagger** | DRF, with an extra package | Extensions |
| Best for | APIs, microservices, high-concurrency I/O | Full applications with a data model and internal users | Small services, full control |
| Version, December 2026 | 0.168 | 6.1 (LTS: 5.2) | 3.1 |

The words in the table:

- **Batteries-included** means that common needs (users, permissions, admin pages, migrations) come in the box. A **microframework** has routing and little else.
- An **ORM** (object-relational mapper) maps classes to tables and objects to rows. **Migrations** are versioned scripts that change the database schema.
- **DRF** is Django REST Framework, the usual package for JSON APIs on Django. Its *serializers* validate input and produce output.
- **OpenAPI** is a standard format that describes an HTTP API. **Swagger UI** is a web page that shows it and lets you try the calls.
- **WSGI and ASGI** are the two interfaces between a Python web server and an application (§2).
- **LTS** is long-term support: security fixes for three years. FastAPI still has a version number below 1.0, and a new minor version can break code, so pin the version.

### 1.4 How to choose

> 🎯 **"Which would you choose?"** — "It depends on what the application *is*. **Django** when there's a substantial data model and internal users — the admin alone saves weeks, and migrations plus auth plus permissions are solved problems you shouldn't rebuild. **FastAPI** for an API-first service, especially high-concurrency I/O, because Pydantic validation derived from type hints removes a whole category of boilerplate and the OpenAPI spec is generated rather than maintained. **Flask** when I want minimal machinery and full control, though FastAPI has largely taken that niche.
>
> The thing I'd flag is that FastAPI being async isn't automatically an advantage. If your database driver is synchronous, you get the syntax and none of the benefit — worse, you block the event loop. FastAPI runs `def` endpoints in a threadpool so it degrades gracefully, but if the whole stack isn't async, Django with more workers is often the simpler correct answer."

(The *event loop* and the *threadpool* are explained in §3.5.)

Three questions decide most real cases:

1. **Do people inside the company need screens to edit the data?** Then Django, because of the admin.
2. **Does one request mostly wait for several other services, or keep connections open?** Then an async stack, so FastAPI.
3. **What does the team already run in production?** Known operations usually beat a small technical advantage.

"Which one is faster?" is rarely the right question. In a typical endpoint the database and external calls take most of the time, and the framework takes a small part. Measure before you argue with it.

### 1.5 The section in one minute

A framework does routing, validation, cross-cutting work and serialization. Django brings ORM, migrations, auth and admin: choose it for a data model with internal users. FastAPI brings validation and documentation from type hints on an async base: choose it for APIs and for much waiting on I/O. Flask brings little and leaves you free. Async helps only if the whole path is async.

---

## 2. WSGI vs ASGI — and why ASGI had to exist

### 2.1 The problem both of them solve

A web **server** (gunicorn, uvicorn) knows about sockets, HTTP parsing and processes. A web **application** (your Django or FastAPI project) knows about payments. If every framework needed its own server, you could not combine them freely. So Python defines an interface between the two: the server promises to call the application in a fixed way. Any server then works with any framework.

### 2.2 WSGI: one function call per request

**WSGI** (Web Server Gateway Interface, PEP 333 from 2003, updated as PEP 3333) says: the application is a callable that takes two arguments, `environ` and `start_response`.

- `environ` is a dictionary with the request: method, path, headers, and the body as a file-like object.
- `start_response(status, headers)` is a function from the server. The application calls it once.
- The application returns an iterable of `bytes`: the body.

The following block has a complete WSGI application and a tiny "server" that calls it. A real server does the same, with a socket in front:

```python
from collections.abc import Callable, Iterable

Environ = dict[str, str]
StartResponse = Callable[[str, list[tuple[str, str]]], None]


def app(environ: Environ, start_response: StartResponse) -> Iterable[bytes]:
    payment_id = environ["PATH_INFO"].rsplit("/", 1)[1]
    start_response("200 OK", [("Content-Type", "application/json")])
    return [f'{{"id": "{payment_id}"}}'.encode()]


def serve_one_request(raw: bytes) -> bytes:
    method, path, _ = raw.split(b"\r\n", 1)[0].decode().split(" ")      # "GET /payments/p-1 HTTP/1.1"
    head: list[str] = []

    def start_response(status: str, headers: list[tuple[str, str]]) -> None:
        head.append(f"HTTP/1.1 {status}")
        head.extend(f"{name}: {value}" for name, value in headers)

    body = b"".join(app({"REQUEST_METHOD": method, "PATH_INFO": path}, start_response))
    return "\r\n".join(head).encode() + b"\r\n\r\n" + body


print(serve_one_request(b"GET /payments/p-1 HTTP/1.1\r\nHost: example\r\n\r\n").decode())
```

Output:

```text
HTTP/1.1 200 OK
Content-Type: application/json

{"id": "p-1"}
```

Look at the line with `app(...)`. It is an ordinary, synchronous function call. The process or thread that makes the call is busy until the function returns and the body is sent. So **one call = one request, and it occupies its worker for the whole time**, even if the function spends that time waiting for a database.

To run it with a real server, save the imports, the two type names and the function `app` as `hello.py`, then `uv add gunicorn` and `uv run gunicorn hello:app`. The argument means "module `hello`, object `app`". `curl -i http://127.0.0.1:8000/payments/p-1` shows the answer, together with some headers that gunicorn adds.

### 2.3 What WSGI cannot express

The model is *one request in, one response out*. Some features do not fit:

- **WebSocket**: a connection that stays open while both sides send messages at any time. There is no second message in a function call.
- **Long polling** and **server-sent events**: the server holds the connection open and answers when something happens. WSGI can do it by returning a slow iterator, but every waiting client occupies a whole worker. A thousand idle clients need a thousand threads.
- **`async`/`await`**: the caller is synchronous, so it cannot await the application.

### 2.4 ASGI: a conversation of events

**ASGI** (Asynchronous Server Gateway Interface) is the async successor. The application is `async def app(scope, receive, send)`:

- `scope` is a dictionary that describes the connection: its type (`http`, `websocket` or `lifespan`), path and headers.
- `await receive()` gives the next event from the client.
- `await send(event)` sends an event to the client.

An event is a dictionary with a `type`. The same example, again with a tiny server:

```python
import asyncio
from collections.abc import Awaitable, Callable
from typing import Any

Event = dict[str, Any]


async def app(scope: Event, receive: Callable[[], Awaitable[Event]],
              send: Callable[[Event], Awaitable[None]]) -> None:
    request = await receive()                                # the request body arrives as an event
    await asyncio.sleep(0.1)                                 # stands for an async database query
    body = f'{{"path": "{scope["path"]}", "received": {len(request["body"])}}}'.encode()
    await send({"type": "http.response.start", "status": 200, "headers": []})
    await send({"type": "http.response.body", "body": body})


async def serve_one(path: str) -> list[Event]:
    sent: list[Event] = []

    async def receive() -> Event:
        return {"type": "http.request", "body": b"abc", "more_body": False}

    async def send(event: Event) -> None:
        sent.append(event)

    await app({"type": "http", "method": "POST", "path": path}, receive, send)
    return sent


async def main() -> None:
    for event in await serve_one("/refunds"):
        print(event)
    started = asyncio.get_running_loop().time()
    await asyncio.gather(*(serve_one(f"/refunds/{n}") for n in range(100)))
    print(f"100 requests in one thread: {asyncio.get_running_loop().time() - started:.1f} s")


asyncio.run(main())
```

Output:

```text
{'type': 'http.response.start', 'status': 200, 'headers': []}
{'type': 'http.response.body', 'body': b'{"path": "/refunds", "received": 3}'}
100 requests in one thread: 0.1 s
```

Each request waits 0.1 s, and one hundred of them together also take 0.1 s, in one thread. While one request waits at an `await`, the event loop runs another one. That is the gain of ASGI.

A WebSocket uses the same three arguments with other events, in a loop:

```text
receive → websocket.connect            the client asks to open
send    → websocket.accept
receive → websocket.receive "ping"     any number of times, in any order
send    → websocket.send    "pong"
receive → websocket.disconnect         the client left
```

`lifespan` is the third scope type: one conversation per process, with a startup and a shutdown event. Applications open and close their connection pools there (§5.5).

Django supports both interfaces (ASGI since 3.0, async views since 3.1). FastAPI is ASGI-only. It is built on **Starlette**, a small ASGI toolkit that provides its routing, middleware and WebSockets. Flask is WSGI. It accepts `async def` views, but each request still occupies a worker; its ASGI relative is called Quart.

### 2.5 Which server runs what

In the default build of Python, one process executes Python code on one CPU core at a time, because of the **GIL** (global interpreter lock). (The separate free-threaded build has no GIL, but servers and libraries are normally run on the default one.) To use several cores you run several **worker processes**. So production needs something that starts workers, restarts crashed ones and replaces them during a deployment: a **process manager**.

| Server | Speaks | Role |
|---|---|---|
| **gunicorn** | WSGI, and ASGI with `-k asgi` | Process manager: forks N worker processes, restarts crashed ones, graceful reload on SIGHUP |
| **uvicorn** | ASGI | Runs an event loop and the ASGI app; production-ready on its own with `--workers` |
| `gunicorn -k uvicorn_worker.UvicornWorker` | ASGI | Classic combination: gunicorn manages processes, uvicorn runs the loop in each |

*SIGHUP* is a Unix signal; gunicorn reacts by starting new workers with the new code and letting the old ones finish their requests.

```bash
gunicorn shop.wsgi:application -w 4                        # Django over WSGI, 4 processes
uvicorn main:app --workers 4                               # FastAPI, 4 processes, each with an event loop
gunicorn main:app -k asgi -w 4                             # FastAPI on gunicorn's own ASGI worker (stable since 2026)
gunicorn main:app -k uvicorn_worker.UvicornWorker -w 4     # needs the package uvicorn-worker
```

The last form used to be written `uvicorn.workers.UvicornWorker`. That path is deprecated in favour of the separate `uvicorn-worker` package. In Kubernetes, many teams start one worker per container and let Kubernetes be the process manager.

Using multiple cores with an async framework = **multiple processes, each with its own event loop** (Day 9).

In front of these servers there is normally a **reverse proxy** or load balancer such as nginx or an AWS ALB. It ends the TLS encryption and distributes the requests. nginx can also serve static files, and by default it reads a slow client's whole request first and only then occupies a worker.

### 2.6 The section in one minute

WSGI: `app(environ, start_response)`, a synchronous call; one request occupies one worker until it finishes. ASGI: `async app(scope, receive, send)`, a conversation of events; one process keeps thousands of connections open and interleaves them. ASGI can express WebSockets, long-lived connections and `await`. gunicorn manages processes, uvicorn runs an event loop with an ASGI app; several cores need several processes in both worlds.

---

## 3. How many requests can it serve at once? (exam E4)

This is the question that separates people who've operated a Python service from people who've only written one.

### 3.1 Two different numbers

**Concurrency** is how many requests are in progress at the same moment. **Throughput** is how many finish per second. They are connected by **Little's law**:

```text
concurrency = throughput × latency

100 requests/s × 0.2 s each = 20 requests in progress at any moment
```

Read in the other direction, it gives the limit of a server. If at most 4 requests can be in progress and each takes 0.2 s, the maximum is 4 / 0.2 = 20 requests per second. The CPU does not appear in this formula. A server can be full while its CPU sleeps.

### 3.2 Sync workers: the exam question

`gunicorn -w 4 app:wsgi` uses the default worker class, `sync`. It runs 4 processes, each handling **one request at a time**. Concurrency = 4. Now a view makes a 10-second external call and 50 users arrive.

A model of it, with four threads as the four workers and a time scale of 1 : 50:

```python
import time
from concurrent.futures import ThreadPoolExecutor

WORKERS, USERS, CALL = 4, 50, 0.20               # 0.20 s here stands for 10 s
start = time.perf_counter()


def view(user: int) -> float:
    waited = time.perf_counter() - start         # time spent in the queue
    time.sleep(CALL)                             # the external call: waiting, no CPU
    return waited


with ThreadPoolExecutor(WORKERS) as workers:
    waits = sorted(workers.map(view, range(USERS)))

print("served immediately :", sum(wait < CALL / 2 for wait in waits))
print("longest queue time :", int(waits[-1] / CALL) * 10, "s")
print("all finished after :", int((time.perf_counter() - start) / CALL) * 10, "s")
```

Output:

```text
served immediately : 4
longest queue time : 120 s
all finished after : 130 s
```

- 4 requests are being served, each waiting 10 s on the external call, with the CPU idle.
- 46 wait in the **listen queue**, the operating system's list of connections that no worker has accepted yet. 50 users / 4 workers = 12.5, so there are 13 rounds. The last users start after 12 rounds × 10 s = 120 s.
- Most of them never see an answer, because the proxy or the client gives up earlier; 60 s is a common proxy limit. **The worker still processes their requests later**, for nobody.
- Every other endpoint is dead too. `/health` waits in the same queue, so the orchestrator may restart a healthy process and make it worse.
- The server looks "down" while CPU sits near 0 %. **The bottleneck is concurrency, not compute.**

gunicorn's `--timeout` (30 s by default) is a different limit. It concerns a sync worker that has been busy with *one* request for longer than that: the master process kills it and logs `WORKER TIMEOUT`. A 10-second call does not reach it. A provider that hangs for ever does, and the user gets an error from the proxy.

**How you notice it in production:** latency rises for all endpoints at once, CPU is low, and the proxy reports 502 or 504 errors. The measurement that shows it directly is the number of busy workers compared with the total.

### 3.3 The fixes, in order of preference

1. **Don't do slow work in the request.** Put a short timeout on the external call, for example 2 s. Move long work to a **queue**: a separate worker process (Celery, RQ, or one that reads an outbox table) does the job. The endpoint returns `202 Accepted` with a URL where the client can ask for the status.
2. **Add concurrency for waiting.** Threads are cheap for this: `--worker-class gthread --threads 8` gives workers × threads = 32 requests at the same time. A thread that waits for I/O releases the GIL, so the others can run. Or use an async stack: ASGI, async views *and* async clients.
3. **More processes.** This works too, but each one costs memory (often 100–300 MB for a Django application) and its own database connections (Day 6: total connections = processes × pool size).

With fix 2, the 50 users need 50 / 32 → 2 rounds: 20 s instead of 130 s. Better, but still bad. Only fix 1 removes the cause.

### 3.4 Sizing workers and threads

Start with the kind of work:

| Work | Limit | Starting point |
|---|---|---|
| CPU-bound (images, big JSON, encryption) | CPU cores | Processes ≈ cores; threads do not help under the GIL |
| I/O-bound, sync | Requests in progress | gunicorn's documentation suggests (2 × cores) + 1 processes; add threads |
| I/O-bound, async | Event loop time, connection pool | One process per core |

Then calculate with Little's law and check the database. Example: 120 requests/s, 250 ms each, on 3 servers with 2 cores.

```text
in progress:   120 × 0.25 = 30 on average; plan about twice that for peaks → 60
per server:    60 / 3 = 20   → 3 processes × 8 threads = 24
connections:   3 servers × 3 processes × 8 threads = 72 database connections at most
```

PostgreSQL allows 100 connections by default, so 72 fits, but a fourth server or a batch job brings it close to the limit. A **connection pooler** such as PgBouncer lets many clients share few database connections (`week1_databases/06_scaling.md`).

More is not always better. If the database handles 20 queries at once, 200 threads only move the queue from the web server to the database, where it does more damage. Change one number, run a load test, look again.

Two related options: `--max-requests 1000 --max-requests-jitter 100` restarts each worker after about 1,000 requests, which limits the effect of memory leaks. The *jitter* is a random addition, so that the workers do not all restart at once. And in containers, count the CPU limit of the container and not the cores of the machine.

### 3.5 The async version of the same math

In an async server, one thread runs the **event loop**: it starts a request, and when that request reaches an `await` that must wait, the loop continues another one. Nothing interrupts a request that does not `await`. So a single blocking call stops everybody:

```python
import asyncio
import time


async def blocking() -> None:
    time.sleep(0.1)                              # e.g. a sync database driver or requests.get()


async def awaiting() -> None:
    await asyncio.sleep(0.1)                     # e.g. an async driver


async def in_thread() -> None:
    await asyncio.to_thread(time.sleep, 0.1)     # blocking code moved to a worker thread


async def main() -> None:
    for handler in (blocking, awaiting, in_thread):
        start = time.perf_counter()
        await asyncio.gather(*(handler() for _ in range(5)))
        print(f"5 requests with {handler.__name__:<9}: {time.perf_counter() - start:.1f} s")


asyncio.run(main())
```

Output:

```text
5 requests with blocking : 0.5 s
5 requests with awaiting : 0.1 s
5 requests with in_thread: 0.1 s
```

`blocking` serves one request after the other, like a single sync worker. It is worse than that, because health checks and open WebSockets in the same process also stop.

**FastAPI's rules:**

- `async def` endpoints run on the event loop: thousands of concurrent waits, as long as nothing blocks.
- `def` endpoints run in a **threadpool**, a fixed group of threads that take jobs from a queue. FastAPI uses the pool of the AnyIO library, **capped at 40 threads per process by default**.

So a `def` endpoint that blocks for 100 ms reaches at most 40 / 0.1 s = 400 requests per second per process, no matter how many clients you add. Request 41 waits for a free thread. Plain `def` dependencies use the same 40 threads. Drill D9.2 in `practice/U09_operations.md` measures the plateau and shows how to raise the limit. If you raise it, compare with the size of the database pool first.

The async side has a limit too: if the pool has 10 database connections, request 11 waits for a connection, even with a free event loop. Async removes the limit of threads, not the limits behind them.

### 3.6 The section in one minute

Concurrency = throughput × latency. Sync workers: concurrency is the number of processes, times threads with `gthread`. Four sync workers and a 10-second call: 4 in progress, 46 queued, idle CPU, and a dead health check. Fix the cause first (timeout, queue and 202), then add threads or async, then processes. FastAPI: `async def` on the loop, never block it; `def` in 40 threads per process. The next limit is always the database pool.

---

## 4. A request through Django (exam E3)

### 4.1 The path, step by step

```text
client → gunicorn worker → WSGIHandler
       → middleware (request phase, top → bottom: security, sessions, CSRF, auth …)
       → URL resolver (urls.py) picks the view
       → view (function or class; DRF: authentication → permissions → throttling → handler)
       → ORM queries (lazy QuerySets, executed when iterated)
       → template render / DRF serializer → HttpResponse
       → middleware (response phase, bottom → top)
       → client
```

Follow `GET /payments/p-1` through it:

1. A gunicorn worker accepts the connection and parses the HTTP text. It calls Django's `WSGIHandler`, which is the WSGI application of §2.2. Django builds an `HttpRequest` object from `environ`.
2. The request passes the **middleware**, in the order of the `MIDDLEWARE` list in `settings.py`. `SecurityMiddleware` redirects HTTP to HTTPS if configured. `SessionMiddleware` loads the session from the cookie. `CsrfViewMiddleware` protects forms against requests that another website sends in the user's name (CSRF, cross-site request forgery). `AuthenticationMiddleware` sets `request.user`.
3. The **URL resolver** compares the path with `urlpatterns` from top to bottom. The first match wins and gives the view and its arguments, here `payment_id="p-1"`. No match means 404.
4. The **view** runs. A DRF view first checks who the caller is (*authentication*), whether they may do this (*permissions*) and whether they call too often (*throttling*), and then calls your method.
5. The view uses the **ORM**. A `QuerySet` describes a query. It is *lazy*: the SQL is sent only when the data is needed, for example in a `for` loop.
6. The view returns an `HttpResponse`: HTML from a **template**, or JSON from a serializer.
7. The response passes the middleware again, in reverse order, and goes back to the client.

If the view raises an exception, Django converts it into a response: `Http404` becomes 404, `PermissionDenied` becomes 403, and an unknown exception becomes 500.

### 4.2 Middleware: where cross-cutting concerns go

A **cross-cutting concern** is something that every request needs and that has nothing to do with the business: request IDs, logging, timing, authentication. If each view does it, one view will forget it.

A **middleware** wraps the rest of the application like the layer of an onion. In Django it is a function that receives the next layer and returns a new function:

```python
import time
from collections.abc import Callable

from django.http import HttpRequest, HttpResponse


def timing_middleware(get_response: Callable[[HttpRequest], HttpResponse]):
    # code here runs once, when the server starts
    def middleware(request: HttpRequest) -> HttpResponse:
        start = time.perf_counter()                     # request phase
        response = get_response(request)                # the inner layers and the view
        elapsed_ms = (time.perf_counter() - start) * 1000
        response.headers["Server-Timing"] = f"app;dur={elapsed_ms:.1f}"      # response phase
        return response
    return middleware
```

To activate it, add its import path, such as `"shop.middleware.timing_middleware"`, to `MIDDLEWARE`. The same construction without Django shows the order:

```python
from collections.abc import Callable

Handler = Callable[[str], str]


def layer(name: str, inner: Handler, stop: bool = False) -> Handler:
    def handle(request: str) -> str:
        print(f"{name}: request")
        if stop:
            return "401"                                # answers itself; inner layers never run
        response = inner(request)
        print(f"{name}: response")
        return response
    return handle


def view(request: str) -> str:
    print("view")
    return "200"


print(layer("security", layer("auth", view))("GET /"))
print("---")
print(layer("security", layer("auth", view, stop=True))("GET /"))
```

Output:

```text
security: request
auth: request
view
auth: response
security: response
200
---
security: request
auth: request
security: response
401
```

So the order in the list matters. `AuthenticationMiddleware` must come after `SessionMiddleware`, because it reads the session.

**Business rules do not belong in middleware**, and not in views or signals either (a Django *signal* is a callback that runs, for example, after each `save()`). They belong in the domain or service layer. A rule in a view does not protect the management command or the queue worker that performs the same operation. In one line: middleware for what is true for every request, views for HTTP, services for the business.

### 4.3 Transactions and side effects

**`transaction.atomic()`** wraps a block in a database transaction: it commits at the end, or rolls back if the block raises. The setting `ATOMIC_REQUESTS = True` wraps every view.

The trap is everything that is not the database:

```python
from django.core.mail import send_mail
from django.db import transaction


def capture(payment: "Payment", email: str) -> None:
    with transaction.atomic():
        payment.status = "captured"
        payment.save()
        send_mail("Payment confirmed", "...", "shop@example.com", [email])      # ❌ already sent
        write_ledger_entry(payment)                     # raises → rollback, but the email is out
```

An email cannot be rolled back. The customer has a confirmation for a payment that does not exist. The fix is to register the side effect for after the commit:

```python
        transaction.on_commit(lambda: send_mail("Payment confirmed", "...", "shop@example.com", [email]))
```

If the transaction rolls back, the function never runs (drill D9.1). The same applies to starting a Celery task: inside the transaction, the worker may look for a row that is not committed yet.

`on_commit` has one gap: if the process dies between the commit and the function, the email is lost. When that is not acceptable, write the message into an **outbox** table in the same transaction and let a separate process send it (`week4_architecture/02_pubsub_messaging.md`).

One limit of async Django belongs here: transactions do not work in async code yet. Put the block in a normal function and call it with `sync_to_async(...)`, which runs it in a thread.

### The ORM's N+1 — and the two fixes

QuerySets are lazy, and following a relation on each object runs a query per object:

```python
# 1 query for 100 payments + 100 queries for their merchants
for p in Payment.objects.all()[:100]:
    print(p.merchant.name)

Payment.objects.select_related("merchant")[:100]    # FK / one-to-one → one query with a JOIN
Merchant.objects.prefetch_related("payments")       # reverse FK / many-to-many → a second query with IN (…)
```

`p.merchant` looks like an attribute, but the first access loads the merchant from the database. With 1 ms per query the loop adds 100 ms; with 5,000 rows in an export, 5 s. Your test data has three rows, so you do not notice.

What the three versions send, counted with SQLite:

```python
import sqlite3

db = sqlite3.connect(":memory:")
db.executescript("""
    CREATE TABLE merchant (id INTEGER PRIMARY KEY, name TEXT);
    CREATE TABLE payment (id INTEGER PRIMARY KEY, merchant_id INTEGER REFERENCES merchant);
""")
db.executemany("INSERT INTO merchant VALUES (?, ?)", [(n, f"shop-{n}") for n in range(20)])
db.executemany("INSERT INTO payment VALUES (?, ?)", [(n, n % 20) for n in range(100)])

queries: list[str] = []
db.set_trace_callback(queries.append)                    # record every SQL statement


def count(label: str) -> None:
    print(f"{label:<17}{len(queries):>4} queries")
    queries.clear()


for _, merchant_id in db.execute("SELECT id, merchant_id FROM payment").fetchall():
    db.execute("SELECT name FROM merchant WHERE id = ?", (merchant_id,)).fetchone()
count("N+1")

db.execute("SELECT p.id, m.name FROM payment p JOIN merchant m ON m.id = p.merchant_id").fetchall()
count("select_related")

ids = [row[0] for row in db.execute("SELECT id FROM merchant").fetchall()]
marks = ", ".join("?" * len(ids))
db.execute(f"SELECT id, merchant_id FROM payment WHERE merchant_id IN ({marks})", ids).fetchall()
count("prefetch_related")
```

Output:

```text
N+1               101 queries
select_related      1 queries
prefetch_related    2 queries
```

**Why two different fixes?** A payment has *one* merchant, so a JOIN keeps one row per payment. A merchant has *many* payments. A JOIN would repeat the merchant's columns in every payment row, so Django sends a second query and connects the objects in Python.

DRF makes the problem invisible: a nested serializer (`MerchantSerializer` inside `PaymentSerializer`) triggers the extra query per row unless the view's `get_queryset()` adds `select_related`/`prefetch_related`.

**Keep it fixed.** A test pins the number of queries, so that it can't regress: `with self.assertNumQueries(2): self.client.get("/payments")` in a Django `TestCase`, or the fixture `django_assert_num_queries` in `pytest-django`. Drill D4.6 does this. During development, `django-debug-toolbar` shows the queries of each page. Since Django 6.1 there is one more tool: `Payment.objects.fetch_mode(models.FETCH_PEERS)` loads a missing relation for all objects of the same QuerySet at once, and `FETCH_RAISE` raises an exception instead of querying silently.

Same problem, same cure as SQLAlchemy's `joinedload`/`selectinload` (Week 1, Day 7).

### 4.4 The same request in Flask

Flask is also a WSGI application, with fewer steps:

```text
server → Flask app: creates the request context (request, session, g) and matches the URL
       → before_request functions, in order; one may return a response and stop
       → view function (or 404 if no URL matched)
       → after_request functions (receive and return the response)
       → teardown functions: always run, also after an error; close the database session here
```

Two things surprise people. First, `request` is imported, not passed: `from flask import request`. It is a *proxy* that finds the current request of this thread or task, so two requests never mix. Second, `g` is an empty object for the current request, where `before_request` can store, for example, the user. `before_request` and `after_request` play the role of Django's middleware.

### 4.5 The section in one minute

Server → handler → middleware down → URL resolver → view → ORM → serializer or template → middleware up. Middleware holds what every request needs; business rules live in services. `atomic()` protects only the database, so side effects go to `on_commit`, or to an outbox if they must not be lost. N+1 comes from lazy relations in a loop: `select_related` joins single-valued relations, `prefetch_related` uses a second query for many-valued ones, and a query-count test keeps it fixed.

---

## 5. FastAPI essentials

### 5.1 The path of a request

```text
client → uvicorn (event loop) → ASGI middleware, outermost first
       → router finds the path operation
       → dependencies are resolved (Depends), in order of need
       → path, query, headers and JSON body are validated by Pydantic ── invalid → 422, your code never runs
       → endpoint: async def on the event loop, def in the threadpool
       → return value validated and filtered by the response model → JSON
       → response is sent → background tasks, cleanup of dependencies with yield
```

422 means "I understand the format, but the content is not valid". The body lists each field and its problem.

FastAPI's middleware is ASGI middleware from Starlette. `@app.middleware("http")` registers a function `async def timing(request, call_next)`, with the same onion shape as in §4.2. One difference: the middleware you add **last** is the **outermost**.

### 5.2 Pydantic: validation from type hints

**Pydantic** turns untrusted input into typed objects. You write a class with annotations, and creating an instance checks and converts the data:

```python
from pydantic import BaseModel, Field, ValidationError


class RefundIn(BaseModel):
    payment_id: str
    amount: int = Field(gt=0, le=1_000_000)              # greater than 0, at most 1,000,000


print(RefundIn.model_validate({"payment_id": "p-1", "amount": "400"}))
try:
    RefundIn.model_validate({"payment_id": "p-1", "amount": -5})
except ValidationError as error:
    print(error.errors()[0]["loc"], error.errors()[0]["msg"])
```

Expected output:

```text
payment_id='p-1' amount=400
('amount',) Input should be greater than 0
```

The string `"400"` became the integer 400, because the default mode converts safe cases. An endpoint with a parameter `refund: RefundIn` does this with the request body.

**Pydantic v2** has a core written in Rust and is many times faster than v1. The method names changed: `model_validate` / `model_dump` replaced `parse_obj` / `dict`. `model_dump()` turns an object back into a dictionary.

Validation checks the *form* of the input. "You cannot refund more than was captured" needs the database, so it belongs in the service.

### 5.3 Dependency injection with `Depends`

**The problem.** Most endpoints need a database session and the current user. Creating them inside each endpoint repeats code and makes tests hard. With `Depends`, the endpoint declares what it needs, and FastAPI provides it:

```python
from collections.abc import Iterator
from typing import Annotated

from fastapi import Depends, FastAPI, Header, HTTPException

app = FastAPI()


class Session:                                            # stands for a real database session
    def close(self) -> None: ...


def get_session() -> Iterator[Session]:
    session = Session()
    try:
        yield session                                     # the endpoint runs while we wait here
    finally:
        session.close()                                   # cleanup, also after an error


SessionDep = Annotated[Session, Depends(get_session)]     # a reusable name


def current_user(session: SessionDep, authorization: Annotated[str, Header()]) -> str:
    if authorization != "Bearer demo-token":              # a real one verifies a signed token
        raise HTTPException(status_code=401)
    return "ana"


@app.get("/payments")
def list_payments(session: SessionDep, user: Annotated[str, Depends(current_user)]) -> dict[str, str]:
    return {"owner": user}
```

What happens for `GET /payments`:

1. FastAPI reads the signature. `list_payments` needs `session` and `user`; `current_user` needs `session` and the `Authorization` header.
2. It calls `get_session` up to the `yield`. The result is **cached for this request**, so the user check and the endpoint get the same session.
3. It calls `current_user`. If that raises, the endpoint does not run and the client gets 401. If the header is missing completely, validation fails first and the answer is 422.
4. It calls the endpoint, sends the response, and then runs the code after `yield`.

`Annotated[X, ...]` is standard Python typing: the type is `X`, and the rest is extra information that FastAPI reads.

⚠️ **Do not commit in the cleanup code.** By default the code after `yield` runs *after the response is sent*. If the commit fails there, the client already has a success answer. Commit in the endpoint or in the service. If the cleanup must happen before the response, use `Depends(get_session, scope="function")`.

**The payoff in tests:** `app.dependency_overrides[current_user] = lambda: "test-user"` replaces a dependency everywhere, without patching. Then `TestClient(app).get("/payments")` calls the application in the same process, without a network. It is the injection of `week4_architecture/03_testing.md` §3, provided by the framework.

### 5.4 The async trap, in code

```python
@app.get("/x")
async def endpoint():
    return sync_db.query(...)     # ❌ blocks the event loop for every concurrent request

@app.get("/x")
def endpoint():                    # ✅ plain def → FastAPI runs it in the threadpool
    return sync_db.query(...)
```

**Knowing that `def` endpoints get a threadpool and `async def` endpoints do not is the single most valuable FastAPI detail.** §3.5 measured the difference. The rule for choosing:

| What the endpoint calls | Write |
|---|---|
| Only async libraries (`asyncpg`, an async HTTP client, SQLAlchemy's `AsyncSession`) | `async def` and `await` |
| Any blocking library (`requests`, a sync driver, `boto3`) | `def` |
| Mostly async, and one blocking call | `async def`, with `await asyncio.to_thread(blocking_function, arg)` |
| Heavy CPU work | Neither: a process pool or a queue worker |

**How you notice the mistake:** with one user everything is fast. Under load, the latency of *all* endpoints grows with the number of clients, while the CPU is almost idle. During development, start Python with `PYTHONASYNCIODEBUG=1`: asyncio then logs every step that blocks the loop for more than 100 ms.

### 5.5 Lifespan and background tasks

**Lifespan** is the code that runs once when the process starts and once when it stops. Create the connection pool there, not at import:

```python
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

import asyncpg
from fastapi import FastAPI


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    app.state.pool = await asyncpg.create_pool("postgresql://localhost/shop", max_size=10)
    yield                                                 # the application serves requests here
    await app.state.pool.close()


app = FastAPI(lifespan=lifespan)
```

Why not at import? Importing a module should not open connections: tests and command-line tools import it too. And if a server imports the application before it creates its worker processes, the workers would share the same open sockets, which corrupts the protocol. With `max_size=10` and 4 processes, this service uses up to 40 connections.

**`BackgroundTasks`** runs a function after the response is sent: `background.add_task(write_audit_line, refund_id)`. It is good for small work that you can afford to lose. It is **not a job queue**: the task lives in the memory of the web process. A deployment or a crash can lose it, nobody retries it, and it uses the same threads or event loop as your requests. Work that must happen goes to a real queue with its own workers.

### 5.6 The section in one minute

Pydantic models for request and response, with automatic validation, filtering and serialization. Dependencies via `Depends`: composable, cached per request, with cleanup after `yield`, and replaceable in tests; ideal for auth and DB sessions, but commit before the cleanup. `async def` only if everything inside awaits; otherwise `def`. Pools are created in the lifespan handler. `BackgroundTasks` is for small work after the response, not a job queue.

---

## 6. API design in one paragraph

Model resources, not RPC verbs · version in the URL path (pragmatic and visible) · **cursor (keyset) pagination** for large or changing sets — offset gets slower with depth and skips or repeats rows when data shifts · **idempotency keys** on every POST that moves money · `429` + `Retry-After` for rate limits · one consistent error format (RFC 9457 Problem Details) · REST for public APIs, gRPC for typed internal calls, GraphQL when clients' data needs vary widely. Each of these gets a full treatment in `tooling/08_fastapi_api_design.md`.

The same paragraph with the reasons:

- **Resources, not verbs.** `POST /payments/p-1/refunds` creates a refund. `POST /doRefund` is a remote procedure call (RPC) in disguise. With resources, the HTTP methods already say whether a call reads (`GET`), creates (`POST`) or deletes (`DELETE`).
- **Version in the path.** `/v1/payments` is visible in logs, documentation and routing rules. A new version is needed only for breaking changes; adding a field is not one.
- **Cursor pagination.** With `OFFSET 100000 LIMIT 50` the database reads and throws away 100,000 rows. If a row is inserted while the client pages, one row appears twice. A cursor remembers the last row seen and asks for the next ones: `WHERE (created_at, id) < (:last_created_at, :last_id) ORDER BY created_at DESC, id DESC LIMIT 50`. An index finds the start directly.
- **Idempotency key.** The client sends a unique ID in a header with its `POST`. If the answer is lost and the client repeats the request, the server recognises the ID and returns the first result, instead of paying twice.
- **Rate limits.** Status 429 means "too many requests", and the header `Retry-After: 30` tells the client how many seconds to wait.
- **One error format.** RFC 9457 defines a JSON body with `type`, `title`, `status`, `detail` and `instance`, sent as `application/problem+json`. Clients then need one error parser.
- **gRPC** sends compact binary messages, defined in a schema file, over HTTP/2. **GraphQL** lets the client name exactly the fields it wants in a query. Both cost more tooling than REST.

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
9. What are the arguments of a WSGI and of an ASGI application, and what does each side do with them?
10. 120 requests/s with 250 ms each: how many requests are in progress, and what do you check before you add threads?
11. In FastAPI, what does `Depends` with `yield` do, and why should you not commit after the `yield`?

<details markdown="1">
<summary><strong>Answers</strong></summary>

**1.** Django for an application with a substantial data model and internal users: ORM, migrations, auth, permissions and admin are included. FastAPI for an API-first service, especially with much concurrent I/O: validation and OpenAPI come from type hints. Flask for a small service with full control over each part. Async is an advantage only if the drivers and clients are async too. What the team already operates is a strong argument.

**2.** WSGI is one synchronous call per request, so it cannot express a connection that stays open with messages in both directions (WebSocket), and long waits block a worker. ASGI is an exchange of events on an event loop, so one process holds thousands of connections. gunicorn is a process manager that serves WSGI, and ASGI through a worker class. uvicorn is an ASGI server that runs the event loop; it can start several processes itself.

**3.** Four requests are in progress and 46 wait in the listen queue. The last ones start after about 120 s and would finish after 130 s, but proxy or client give up before. All other endpoints, including the health check, wait too, while the CPU is idle. Fixes: a short timeout plus moving the call to a queue with `202 Accepted`; more concurrency for waiting with `gthread` threads or an async stack; more processes, at the price of memory and database connections. The 30-second worker timeout does not trigger, because it applies to the time one request occupies the worker.

**4.** `def` endpoints: the AnyIO threadpool, 40 threads per process by default, shared with `def` dependencies; at 100 ms of blocking that is about 400 requests per second. `async def` endpoints: no thread limit, but one blocking call stops all of them, and the connection pool limits the database work.

**5.** gunicorn worker → `WSGIHandler` builds the `HttpRequest` → middleware from top to bottom → URL resolver → view (in DRF: authentication, permissions, throttling) → ORM queries, sent when the data is used → template or serializer → `HttpResponse` → middleware from bottom to top. Cross-cutting concerns (request ID, logging, timing, authentication) belong in middleware, because a view can forget them. Business rules belong in the service layer.

**6.** `select_related` for single-valued relations (foreign key, one-to-one): one query with a JOIN. `prefetch_related` for many-valued relations (reverse foreign key, many-to-many): a second query with `IN (…)`, joined in Python, because a JOIN would multiply the parent rows. To keep it fixed, assert the number of queries in a test with `assertNumQueries`.

**7.** The email leaves the system immediately, but the transaction can still roll back; then the customer has a confirmation for something that did not happen. It also keeps the transaction and its locks open while the mail server answers. Register the send with `transaction.on_commit(...)`. If it must not be lost when the process dies after the commit, write it to an outbox table in the same transaction.

**8.** The tasks live in the memory of the web process. There is no storage, no retry, no visibility and no separate scaling: a deployment or crash can lose them, and they compete with requests for threads or the event loop. Use it for small work that may be lost, and a queue with workers for everything else.

**9.** WSGI: `app(environ, start_response)`. The server passes a dictionary with the request and a function for status and headers; the application returns an iterable of bytes. ASGI: `await app(scope, receive, send)`. The server describes the connection in `scope`; the application awaits events from the client with `receive()` and sends events with `send()`, as many as it needs.

**10.** Little's law: 120 × 0.25 = 30 on average, so plan for about twice that at peaks. Before adding threads, check that the work is waiting and not CPU, and that servers × processes × threads stays below the database's connection limit; PostgreSQL's default is 100. Otherwise the queue only moves to the database.

**11.** The code before `yield` creates a resource, the endpoint uses it, and the code after `yield` cleans up, even after an error. FastAPI resolves the tree of dependencies and creates each one once per request. By default the cleanup runs after the response is sent, so a commit that fails there comes too late: the client has already received success.

</details>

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
