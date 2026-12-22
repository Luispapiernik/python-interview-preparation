# U9 · Operations & Tooling — Practice

> Frameworks, observability, scalability, Git and the toolchain: the topics where senior candidates are expected to have scars. This unit gives you some on purpose. You'll find FastAPI's hidden thread limit with a load test, watch an average hide a terrible p99, cause a cache stampede, and then run a game day where the harness breaks your system and you have to find out what happened from your own dashboards.

| | |
|---|---|
| **Chapters** | `tooling/07_mvc_django.md` … `tooling/13_toolchain.md` |
| **Exam** | `exams/EXAM_tooling.md` — Sections E–H (frameworks, architecture & scale, observability, Git & CI/CD) |
| **Practice day** | P9.1 Load test & capacity statement, P9.2 Game day, P9.3 Rate limits & cache under failure (short on time: P9.1 + P9.2) |
| **Feeds pypay** | proofs P8 and P9, caching, rate limiting, the runbook |
| **Setup** | Compose profiles `obs` (Prometheus/Grafana/Jaeger), `cache`, `chaos`; `prometheus-client`, `opentelemetry-distro` + `opentelemetry-exporter-otlp`, Django, FastAPI |

---

## Drills

### Setup for the whole unit (once)

`practice-lab/` exists since unit U0 (`practice/00_PRACTICE_SYSTEM.md` §4). Open a terminal there and add the packages of this unit:

```bash
source .venv/bin/activate
uv add django "psycopg[binary,pool]" redis prometheus-client
uv add opentelemetry-distro opentelemetry-exporter-otlp \
       opentelemetry-instrumentation-fastapi opentelemetry-instrumentation-httpx opentelemetry-instrumentation-psycopg
uv add --dev ruff flake8 isort mypy pre-commit
```

Put these two lines into every new terminal. `dc` starts and stops the containers of this unit. A **DSN** is a connection address: user, password, host, port and database.

```bash
alias dc='docker compose -f harness/docker-compose.yml --profile obs --profile cache --profile chaos --profile pool'
export DSN=postgresql://lab:lab@127.0.0.1:5432/lab
```

`dc up -d postgres redis` starts only the named services, and `dc stop` stops everything. For every drill and project, first create the evidence file and write your prediction into it (for a project, leave out `--drill`):

```bash
python harness/evidence.py new u09-d9-2 --drill --unit U9 --project D9.2 --title "FastAPI's invisible ceiling"
python harness/evidence.py add u09-d9-2 Hypothesis "/sync stops at … requests per second"
```

Your own code goes into the same folder. Run all commands from `practice-lab/`.

**About the numbers in the "Expected results" blocks.** Each block says where its numbers come from. "Stand-in" means a small server written with the standard library that has the same limits as the real one (for example 40 threads). It ran on a Linux virtual machine with the real `hammer.py`. Your numbers will differ, but the ratios and the reasons should be similar. If a "Say it" text contains a measured number, replace it with your own before you use it.

### D9.1 — The notification that was sent for a rolled-back payment
- **After:** `tooling/07_mvc_django.md`
- **Time:** 40 min · **Type:** failure-first · **Tools:** Django
- **Question:** Why should side effects wait for the commit?
- **Predict:** how many "payment confirmed" emails go out for 100 payments when 10 % of transactions roll back after the send.

**Background.** `transaction.atomic()` makes the *database* changes inside the block one unit: all or nothing. An e-mail, a webhook or a job in a queue is not part of it. A rollback can't call them back. `transaction.on_commit(fn)` stores `fn` and runs it after the outermost transaction has committed. If the transaction rolls back, `fn` never runs. (More: `tooling/07_mvc_django.md` §3.7.)

**Do**

1. Create a small project with SQLite, Django's default database:

```bash
cd u09-d9-1
django-admin startproject shop .          # creates manage.py and the folder shop/
python manage.py startapp payments        # creates the folder payments/
```

2. Add `"payments"` to `INSTALLED_APPS` in `settings.py` (folder `shop/`). In `models.py` (folder `payments/`), define `Payment` with one field `amount_minor` (an integer; the amount in rappen). Then run `python manage.py makemigrations && python manage.py migrate`.
3. In `views.py` (folder `payments/`), write `send_confirmation(payment_id: int) -> None`. It appends one line with the id to `emails.log`; this file plays the mail server. Then write the view, and connect it in `urls.py` (folder `shop/`) with `path("payments", create_payment)`:

```text
create_payment(request):                       (decorated with @csrf_exempt)
    body = the JSON of the request, for example {"n": 7, "amount": 4250}
    inside transaction.atomic():
        create the Payment
        send_confirmation(payment.pk)
        if body["n"] is divisible by 10: raise RuntimeError      ← something later fails
    return 201 with the id
```

`@csrf_exempt` (from `django.views.decorators.csrf`) switches off the check for the hidden form token. Without it, Django refuses the POST with 403.

4. Start the server in this terminal. `--noreload` gives you one process instead of two:

```bash
python manage.py runserver 8000 --noreload
```

5. In a second terminal, in `practice-lab/`, send 100 payments one after the other. `{i}` counts from 0 to 99, so exactly 10 numbers are divisible by 10. Then count:

```bash
python harness/hammer.py http://127.0.0.1:8000/payments -X POST -d '{"n": {i}, "amount": 4250}' -c 1 -n 100
wc -l u09-d9-1/emails.log
sort u09-d9-1/emails.log | uniq | wc -l                  # different payment ids in the log
(cd u09-d9-1 && python manage.py shell -c "from payments.models import Payment; print(Payment.objects.count())")
```

6. Replace the direct call with `transaction.on_commit(partial(send_confirmation, payment.pk))`, where `partial` comes from `functools`. Delete `emails.log` and all payments (`Payment.objects.all().delete()` in the shell), and repeat.
7. **The gap that remains.** Let `send_confirmation` call `os._exit(1)` *before* it writes, when a module-level counter reaches 50. `os._exit` ends the process at once, like a crash. Repeat with a clean state, and compare both numbers again.

**Record:** emails vs payments before/after.

| Version | requests | `500` answers | payments in the table | lines in `emails.log` |
|---|---|---|---|---|
| send inside the transaction | 100 | | | |
| `on_commit` | 100 | | | |
| `on_commit`, crash at number 50 | 100 | | | |

<details markdown="1">
<summary><strong>Expected results and why</strong> (open after measuring)</summary>

These numbers follow from the rules; no measurement is needed.

- **Inside the transaction:** 10 answers with `500`, **90 payments, 100 e-mails**. Ten customers have a confirmation for a payment that doesn't exist.
- The log contains only **90 different ids**. SQLite takes back the id counter together with the row, so the next payment gets the same id. The confirmation "payment 1" was sent twice, for two different customers. PostgreSQL never takes back a sequence number, so there you would see gaps instead.
- **`on_commit`:** 10 answers with `500`, 90 payments, **90 e-mails**.
- **Crash:** the process ends after the commit and before the e-mail. The table has **one payment more than the log has lines**. The client sees a broken connection, and all later requests get `refused`. Nobody will ever send that e-mail, because the callback existed only in memory.

</details>

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. `json.loads(request.body)` reads the body, and `JsonResponse({"id": payment.pk}, status=201)` answers.
2. The `raise` must be *inside* the `with transaction.atomic():` block. After the block, the payment is already committed.
3. Number of e-mails = number of requests even with `on_commit`? Look for `transaction.on_commit(send_confirmation(payment.pk))`. The parentheses call the function immediately and pass its result.

</details>

**If it doesn't work:** `404` → the path in `urls.py` must be `"payments"` without a slash at the start or end. `403` → `@csrf_exempt` is missing. `database is locked` → you used more than one client; SQLite allows one writer at a time.

**Conclude:** `on_commit` prevents messages about things that never happened. It can't prevent a lost message. If a lost message is not acceptable, write it into an **outbox** table in the same transaction and let a worker send it (`week4_architecture/02_pubsub_messaging.md` §3, drill D4.2). The worker can send twice, so the receiver must recognise repetitions.

**Say it:** "Inside a transaction, anything that leaves the database is a promise you can't take back. `on_commit` defers it until the commit succeeds — and for guaranteed delivery even across crashes, I use an outbox."

### D9.2 — FastAPI's invisible ceiling
- **After:** `tooling/08_fastapi_api_design.md`
- **Time:** 45 min · **Type:** failure-first · **Tools:** `hammer.py`, uvicorn
- **Question:** Why does a sync endpoint plateau at a few hundred requests per second no matter how many clients?
- **Predict:** max throughput of `def` endpoint that does `time.sleep(0.1)` at -c 200; of the same code in `async def`; of `async def` + `await asyncio.sleep(0.1)`.

**Background.** FastAPI calls an `async def` endpoint directly on the **event loop**, the single thread that serves all connections. It calls a `def` endpoint in a **threadpool**, which has 40 threads per process by default. `time.sleep(0.1)` stands for blocking work, for example a synchronous database driver that waits 100 ms. For the prediction you need only this: throughput = workers / time per request. (More: `tooling/08_fastapi_api_design.md` §1.3.)

**Do**

1. In `app.py` (in the folder `u09-d9-2/`), write three endpoints:

| Path | Kind | Body |
|---|---|---|
| `GET /sync` | `def` | `time.sleep(0.1)` |
| `GET /async_blocking` | `async def` | `time.sleep(0.1)` |
| `GET /async_ok` | `async def` | `await asyncio.sleep(0.1)` |

2. Start one process, and measure. `-c 200` means 200 clients that each wait for their answer before they send the next request:

```bash
uvicorn app:app --app-dir u09-d9-2 --port 8000 --log-level warning &
python harness/hammer.py http://127.0.0.1:8000/sync -c 200 -n 4000
python harness/hammer.py http://127.0.0.1:8000/async_blocking -c 200 -n 400 --timeout 60
python harness/hammer.py http://127.0.0.1:8000/async_ok -c 200 -n 4000
```

The second command needs `--timeout 60`. Each request waits about 20 seconds there, and hammer gives up after 10 seconds by default.

3. While `/async_blocking` runs, call `curl -w '%{time_total}\n' http://127.0.0.1:8000/async_ok` in another terminal. `-w` prints the total time in seconds.
4. Raise the limit. Add a **lifespan** function, which FastAPI runs at the start of the application, and set the number of threads there. Then measure `/sync` again:

```python
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

import anyio.to_thread
from fastapi import FastAPI


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    anyio.to_thread.current_default_thread_limiter().total_tokens = 200
    yield


app = FastAPI(lifespan=lifespan)
```

**Record:** throughput for the three endpoints and for `/sync` with 200 tokens.

| Endpoint | your calculation | req/s | p50 | errors |
|---|---|---|---|---|
| `/sync`, 40 threads | | | | |
| `/async_blocking` | | | | |
| `/async_ok` | | | | |
| `/sync`, 200 threads | | | | |
| `curl /async_ok` during `/async_blocking` | | – | | |

<details markdown="1">
<summary><strong>Expected results and why</strong> (open after measuring)</summary>

Measured with a stand-in (one event loop, a pool of 40 threads), not with FastAPI itself:

| Endpoint | calculation | req/s | p50 | errors |
|---|---|---|---|---|
| `/sync`, 40 threads | 40 / 0.1 s = 400 | 398 | 501 ms | 0 |
| `/async_blocking` | 1 / 0.1 s = 10 | 9.8 | 20,113 ms | 0 |
| `/async_ok` | 200 / 0.1 s = 2,000 | 1,863 | 105 ms | 0 |
| `/sync`, 200 threads | 200 / 0.1 s = 2,000 | 1,826 | 108 ms | 0 |

- **`/sync`:** 200 requests are in the house, but only 40 are being worked on. The others wait for a thread, so 100 ms of work become 500 ms. The server isn't busy: the CPU is almost idle. More clients make only the queue longer.
- **`/async_blocking`:** one thread does everything, one request after the other. The last of 200 waiting clients waits 200 × 0.1 = 20 s. Your `curl` waits about as long, although its endpoint is correct.
- **Without `--timeout 60`**, 301 of the 400 requests ended with `timeout`. The server didn't notice: it still worked on requests whose clients had left.
- FastAPI does more per request than the stand-in, so expect less than 1,800 for the two fast cases.

</details>

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. Little's law gives all four numbers: requests in progress = throughput × time per request. Ask for each endpoint: how many requests can be *in progress* at the same time?
2. If raising the limit has no effect, check that `lifespan=lifespan` is passed to `FastAPI(...)`.

</details>

**If it doesn't work:** `/async_blocking` reaches about 400 → you wrote `def`. `Too many open files` → run `ulimit -n 4096` in both terminals. `Address already in use` → an old server still runs: `lsof -i :8000`, then `kill` with its PID.

**Conclude:** the limit of 40 protects what is behind it. With 200 threads and a connection pool of 20, 180 threads would wait for a connection. The number of threads should follow the slowest shared resource, not the number of clients.

**Say it:** "FastAPI runs `def` endpoints in a threadpool limited to 40 threads by default, so 100 ms of blocking caps it near 400 rps — I measured N. Blocking inside `async def` is far worse: it serializes everything. And raising the limit only moves the bottleneck to the database pool."

### D9.3 — Offset pagination at page 10 000
- **After:** `tooling/08_fastapi_api_design.md`
- **Time:** 40 min · **Type:** measurement · **Tools:** `explain_diff.py`, the 5 M-row dataset from U1
- **Question:** Why do deep pages get slow, and what's the alternative?
- **Predict:** ms for page 1 and page 10 000 (20 per page) with OFFSET vs keyset (`WHERE (created_at, id) < (:c, :i)`).

**Background.** `LIMIT 20 OFFSET 199980` means "find 200,000 rows in order, throw away the first 199,980". **Keyset pagination** remembers the last row of the previous page and asks for the rows *after* it. An index on the sort columns leads directly to that place. The sort key must be unique, so `id` is added: many payments can have the same `created_at`. (More: `tooling/08_fastapi_api_design.md` §2.3.)

**Do**

1. Make sure that the dataset exists. If you skipped U1, this creates it (some minutes, about 2 GB on disk):

```bash
dc up -d postgres
python harness/datagen.py pg --rows 5000000 --merchants 20000 --out seed.sql
dc exec -T postgres psql -U lab lab < seed.sql
```

2. Create the index that both methods use: `dc exec postgres psql -U lab lab -c "CREATE INDEX payments_page ON lab.payments (created_at DESC, id DESC)"`.
3. Find the cursor for page 10,000. This is the last row of page 9,999:

```sql
SELECT created_at, id FROM lab.payments ORDER BY created_at DESC, id DESC LIMIT 1 OFFSET 199979;
```

4. Capture four plans. `--dir` says where the results are saved. Put your two cursor values into the last query, with all digits of the time:

```bash
X="python harness/explain_diff.py --dir u09-d9-3/results"
S="SELECT id, created_at, amount_cents FROM lab.payments"
O="ORDER BY created_at DESC, id DESC LIMIT 20"
$X capture offset-1     "$S $O OFFSET 0"
$X capture offset-10000 "$S $O OFFSET 199980"
$X capture keyset-1     "$S $O"
$X capture keyset-10000 "$S WHERE (created_at, id) < ('<created_at>', <id>) $O"
$X compare offset-10000 keyset-10000
```

In zsh, the variable `$X` is not split into words. Use `bash` for these lines, or write `${=X}`.

5. **Correctness.** Write `drift.py`. It reads ten pages of 20 rows with one method, and after each page it inserts three new payments. Then it counts the repeated ids. Repeat with deletions: after each page, delete three rows that you have already seen, and count the rows that were never shown. Do everything in one transaction and end with `conn.rollback()`, so that your dataset stays as it was. This statement inserts a valid row:

```sql
INSERT INTO lab.payments (id, merchant_id, amount_cents, currency, status, idempotency_key, created_at)
SELECT max(id) + 1, 1, 4250, 'CHF', 'pending', gen_random_uuid(), clock_timestamp() FROM lab.payments;
```

`clock_timestamp()` is the real time. `now()` would give the start time of the transaction, the same for all rows.

**Record:** four timings; duplicates/skips under concurrent inserts.

| | page 1 | page 10,000 | blocks at page 10,000 (hit + read) | repeated after inserts | skipped after deletions |
|---|---|---|---|---|---|
| offset | | | | | |
| keyset | | | | | |

<details markdown="1">
<summary><strong>Expected results and why</strong> (open after measuring)</summary>

The times are estimates. The counts in the last two columns were checked with the same logic in SQLite.

- **Page 1:** both far below a millisecond, about 20 rows and some 20 blocks.
- **Offset, page 10,000:** usually 100 ms to more than a second. There are two possible plans. Either PostgreSQL walks through 200,000 index entries and fetches each row. The rows lie all over the table, because their dates are random, so this touches up to 200,000 blocks. Or the planner decides that this is too expensive, reads the whole table and sorts. Both are bad.
- **Keyset, page 10,000:** the same as page 1. The condition appears as `Index Cond`, not as `Filter`.
- **Inserts:** offset repeats **27** rows: three new rows at the top push three old ones onto the next page, nine times. Keyset repeats none.
- **Deletions:** offset skips **27** rows. This is the worse case, because nobody notices. Keyset skips none.

</details>

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. For `drift.py`, one psycopg connection is enough. The changes of a transaction are visible to its own queries.
2. To count the skipped rows, compare the ids that you saw with a list of the first 300 ids, which you read before the first page.
3. If the keyset plan shows a `Filter` or a `Sort`, the order of the columns in the index, in `ORDER BY` and in the comparison is not the same.

</details>

**If it doesn't work:** `relation "lab.payments" does not exist` → step 1. The keyset query returns other rows than the offset query → you cut the microseconds off the timestamp.

**Conclude:** offset has two faults, and the second one is not about speed: it gives wrong results while the data changes. The price of keyset is that a user can't jump to page 500, and the sort order needs a matching index.

**Say it:** "OFFSET reads and throws away every skipped row, so page 10 000 read 200 000 rows. Keyset pagination seeks directly with an index and stays stable when rows are inserted — the cursor is the last (created_at, id) seen."

### D9.4 — The average that lied
- **After:** `tooling/10_observability.md`
- **Time:** 45 min · **Type:** measurement · **Tools:** `prometheus-client`, Prometheus/Grafana (`--profile obs`), `flaky_server.py`
- **Question:** Why do we alert on percentiles, and how do histograms work?
- **Predict:** mean vs p99 when 2 % of calls to a dependency take 2 s and the rest 20 ms.

**Background.** The **p99** is the value that 99 % of the requests don't exceed. A service can't keep every duration, so it counts. A Prometheus **histogram** has fixed borders, called **buckets**, and one counter per border: "how many requests took at most 0.1 s?". Prometheus reads the counters every few seconds (it **scrapes** them), and the function `histogram_quantile` estimates the percentile from them. The estimate assumes that the requests are spread evenly inside a bucket. (More: `tooling/10_observability.md` §2.4 and §2.5.)

**Do**

1. Start the dependency, Prometheus and Grafana:

```bash
python harness/flaky_server.py --port 8099 --latency-ms 20 &
dc up -d prometheus grafana
```

2. In `app.py` (in the folder `u09-d9-4/`), write the endpoint `GET /pay`. It calls `http://127.0.0.1:8099/charge` with a shared `httpx.AsyncClient`. A module-level counter adds `await asyncio.sleep(2)` to every 50th request. Measure the whole handler with these metrics, and give them a page:

```python
from fastapi import Response
from prometheus_client import CONTENT_TYPE_LATEST, Counter, Histogram, generate_latest

BUCKETS = (0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1.0, 2.5, 5.0)
LATENCY = Histogram("pay_duration_seconds", "Time to answer GET /pay", buckets=BUCKETS)
ERRORS = Counter("pay_errors_total", "Failed calls to the acquirer")


@app.get("/metrics")
def metrics() -> Response:
    return Response(generate_latest(), media_type=CONTENT_TYPE_LATEST)
```

3. Start it with `uvicorn app:app --app-dir u09-d9-4 --host 0.0.0.0 --port 8000 --log-level warning`. `0.0.0.0` accepts connections from the containers too. Open http://localhost:9090/targets. The target `host.docker.internal:8000` must be `UP`; `:8001` is `DOWN`, and that's fine.
4. Run a load of two minutes: `python harness/hammer.py http://127.0.0.1:8000/pay -c 10 -t 120`.
5. In Grafana (http://localhost:3000), open *Explore*, choose *Prometheus*, and enter one query after the other:

```promql
histogram_quantile(0.99, sum(rate(pay_duration_seconds_bucket[1m])) by (le))
sum(rate(pay_duration_seconds_sum[1m])) / sum(rate(pay_duration_seconds_count[1m]))
```

The first is the p99. The second is the mean: seconds spent per second, divided by requests per second. Build a dashboard panel with both.

6. Calculate the p99 by hand from the counters: `curl -s localhost:8000/metrics | grep pay_duration`.
7. Change the bucket borders `1.0, 2.5` to `1.9, 2.1`, restart, and repeat. Then set them back and slow down only every 200th request.

**Record:** mean vs p99 from Prometheus and from `hammer.py` (do they agree? bucket resolution!).

| Run | mean (Prometheus) | p99 (Prometheus) | p99 (`hammer.py`) |
|---|---|---|---|
| every 50th slow, buckets 1.0 and 2.5 | | | |
| every 50th slow, buckets 1.9 and 2.1 | | | |
| every 200th slow | | | |

<details markdown="1">
<summary><strong>Expected results and why</strong> (open after measuring)</summary>

The first row was measured with a stand-in and `hammer.py` (9,449 requests), the second is calculated from its counters:

| Run | mean | p99 from the buckets | p99 from `hammer.py` |
|---|---|---|---|
| buckets 1.0 and 2.5 | 63 ms | **1.75 s** | **2.02 s** |
| buckets 1.9 and 2.1 | 63 ms | 2.00 s | 2.02 s |

- **The mean:** 0.98 × 23 ms + 0.02 × 2,023 ms = 63 ms. No request took 63 ms. The number looks healthy, and 1 of 50 customers waits two seconds.
- **Why 1.75?** 9,261 requests are below 1.0 s, and all 9,449 are below 2.5 s. The p99 is number 0.99 × 9,449 = 9,354.5. That is the fraction (9,354.5 − 9,261) / 188 = 0.50 of the way through the bucket: 1.0 + 0.50 × 1.5 = 1.75. Prometheus can't know that all 188 slow requests took 2.02 s.
- `hammer.py` keeps every duration, so it is exact.
- **Every 200th slow (0.5 %):** the p99 falls to about 25 ms. The problem still exists for 1 of 200 customers, but it is behind the 99 % line. Any percentile hides what is beyond it.

</details>

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. `with LATENCY.time():` around the body of the handler measures it, also for `async` code.
2. An empty graph right after the start is normal. `rate(...[1m])` needs at least two scrapes, and the lab scrapes every 5 seconds.
3. The query without `by (le)` gives no result, because `le` is the label with the bucket border.

</details>

**If it doesn't work:** the target is `DOWN` → open http://localhost:8000/metrics in the browser first, and check `--host 0.0.0.0`. The counters jump up and down → you started uvicorn with several workers, and each has its own counters.

**Conclude:** put a bucket border exactly on your target. With a border at 0.5 s, "which share of the requests was faster than 500 ms?" is exact, without any estimate. An alert should use this share (`tooling/10_observability.md` §5).

**Say it:** "The mean said ~60 ms; p99 said 2 s — one user in fifty waits two seconds. I instrument RED metrics with histograms and alert on the percentile against an SLO, knowing the estimate is only as good as the buckets." (RED = rate, errors, duration. An SLO, service level objective, is the target you promise.)

### D9.5 — Find the slow span
- **After:** `tooling/10_observability.md`
- **Time:** 40 min · **Type:** game · **Tools:** OpenTelemetry, Jaeger (`--profile obs`), `fault_proxy.py`
- **Question:** A request is slow — in which hop?
- **Predict:** nothing — someone else (the script) picks the fault.

**Background.** A **trace** is the record of one request. It consists of **spans**: each span has a name, a start, a duration and a parent. A database query is one span, a call to the acquirer another one, both inside the span of the whole request. **OpenTelemetry** (OTel) is the standard library for producing them, **OTLP** is its transfer format, and **Jaeger** stores and draws them. The command `opentelemetry-instrument` starts your program and patches the known libraries, so that they create spans without any change to your code. (More: `tooling/10_observability.md` §2.7 and §3.)

**Do**

1. Start the parts, each program in its own terminal or with `&`. The app reaches both dependencies only through a proxy:

```text
hammer ──▶ app :8000 ──┬─▶ proxy :15432 ──▶ PostgreSQL :5432       (admin :16432)
                       └─▶ proxy :18099 ──▶ flaky_server :8099     (admin :19099)
```

```bash
dc up -d postgres jaeger
python harness/flaky_server.py --port 8099 --latency-ms 40 &
python harness/fault_proxy.py --listen 15432 --target 127.0.0.1:5432 &
python harness/fault_proxy.py --listen 18099 --target 127.0.0.1:8099 &
```

2. In `app.py` (in the folder `u09-d9-5/`), write `GET /pay`. It runs `SELECT pg_sleep(0.01)` through an `AsyncConnectionPool` on port **15432**, and then sends a `POST` to `http://127.0.0.1:18099/charge` with one shared `httpx.AsyncClient`. Create the pool with `kwargs={"autocommit": True}`. Otherwise psycopg also sends `BEGIN` and `COMMIT`, and each is another round trip through the proxy.
3. Start the app with instrumentation:

```bash
opentelemetry-instrument --traces_exporter otlp --metrics_exporter none --logs_exporter none \
  --service_name pypay uvicorn app:app --app-dir u09-d9-5 --port 8000 --log-level warning
```

Jaeger stores only traces. Without the two `none` options, the exporter would also try to send metrics and logs to it, and print errors.

4. Check the normal state first. Send ten requests with `hammer.py`, open http://localhost:16686, choose the service `pypay` and press *Find Traces*. You must see one span for `SELECT` and one for `POST`. Note both durations.
5. Let chance choose the slow hop, start a load, and start your stopwatch:

```bash
[ $((RANDOM % 2)) = 0 ] && ADMIN=16432 || ADMIN=19099
python harness/chaos.py set http://127.0.0.1:$ADMIN '{"latency_ms": 300}' --after 10 --duration 90 > /dev/null &
python harness/hammer.py http://127.0.0.1:8000/pay -c 5 -t 100 --timeline
```

6. Find the slow span in Jaeger. Filter with *Min Duration* = `500ms`. Write down your answer, and only then look: `echo $ADMIN` (16432 = database, 19099 = acquirer).
7. **Harder.** Now the kind of fault is unknown as well. Save this as `targets.json` in the folder `u09-d9-5/`, and run the game day with a load beside it:

```json
{"proxies": {"postgres": "http://127.0.0.1:16432", "acquirer-net": "http://127.0.0.1:19099"}}
```

```bash
python harness/chaos.py gameday u09-d9-5/targets.json --faults 1 --duration 120
python harness/chaos.py reveal gameday-<seed>.sealed
```

**Record:** time to identify the hop; the span durations.

| Round | `SELECT` span | `POST` span | whole request | your diagnosis | true? | time needed |
|---|---|---|---|---|---|---|
| normal | | | | – | – | – |
| step 5 | | | | | | |
| step 7 | | | | | | |

<details markdown="1">
<summary><strong>Expected results and why</strong> (open after measuring)</summary>

Calculated from the settings:

- **Normal:** `SELECT` a little more than 10 ms, `POST` a little more than 40 ms, the request about 55 ms.
- **Step 5:** the chosen span is about **600 ms** longer, not 300. The proxy delays each direction, and a round trip has two. The other span doesn't change. (If your `POST` has a body, httpx may send headers and body as two pieces, and the proxy delays each piece: up to 900 ms.)
- **The span alone doesn't say why.** A slow network and a slow query give the same picture. To separate them, compare with the time on the server: `pg_stat_statements` still shows about 10 ms for the query, so the time was lost on the way.
- **Step 7:** the tool chooses one of six faults. *Latency* and *bandwidth* give long spans. *Lost responses* and *connection resets* give short spans with an error mark. *Hard outage* and *blackhole* hit only **new** connections. Connections that are already open in a pool continue to work, so you may see nothing at all. Project P9.2 deals with that.

If a part of the request has no span, the trace shows a gap. The time is then in your own code, or it is spent waiting, for example for a free connection of the pool. A gap is information too.

</details>

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. Open the pool in the lifespan function: `await pool.open()` before the `yield`, `await pool.close()` after it. Create it with `open=False`.
2. The instrumentation must be active before your module creates the client and the pool. That is the case with `opentelemetry-instrument`, but don't use `--reload` or `--workers`: they start other processes.
3. In Jaeger, the longest bar without a child bar of nearly the same length is the place to look.

</details>

**If it doesn't work:** no service `pypay` in Jaeger → spans are sent in batches, wait five seconds; then check that `4317` appears in `dc ps`. The spans for `SELECT` are missing → `opentelemetry-instrumentation-psycopg` isn't installed in this environment (`uv pip list | grep opentelemetry`). The `POST` is missing → the same for `httpx`.

**Conclude:** measure the time until your diagnosis. With metrics alone you know *that* it is slow; without the trace you would have to guess between two dependencies.

**Say it:** "Metrics told me p99 went up; the trace showed which span — the Postgres query took 600 ms while the acquirer call was normal. Traces answer 'where', metrics answer 'how much and how often'."

### D9.6 — The cache stampede
- **After:** `tooling/11_scalability.md`
- **Time:** 45 min · **Type:** failure-first · **Tools:** Redis (`--profile cache`), `hammer.py`
- **Question:** What happens when a hot cache key expires under load?
- **Predict:** database queries in the second after a hot key expires, at 500 rps, with plain cache-aside and a 200 ms query.

**Background.** **Cache-aside** means: read the cache; on a miss, read the database and store the result with a lifetime, the **TTL** (time to live). A **hot key** is one that many requests read. When it expires, the first request needs 200 ms to rebuild it. All requests that arrive in these 200 ms miss as well and start the same query. This is a **stampede**. (More: `tooling/11_scalability.md` §4.4.)

**Do**

1. `dc up -d postgres redis`. In `app.py` (in the folder `u09-d9-6/`), write `GET /merchants/{merchant_id}/summary?mode=plain`:
    - The database query is `SELECT count(*), pg_sleep(0.2) FROM lab.payments WHERE id <= 100`. The sleep makes it slow in a controlled way. (No dataset? `SELECT 42, pg_sleep(0.2)` works too.)
    - Use an `AsyncConnectionPool` with `max_size=20` and `redis.asyncio.Redis`. The cache key is `summary:{merchant_id}`, the TTL 10 s.
    - Before each query, add 1 to `queries[int(time.time())]`, a `collections.Counter`. The endpoint `GET /queries` returns the counter and clears it.
2. Start it with `uvicorn app:app --app-dir u09-d9-6 --port 8000 --log-level warning` and measure. 40 seconds contain about four expiries:

```bash
curl -s localhost:8000/queries > /dev/null
python harness/hammer.py 'http://127.0.0.1:8000/merchants/42/summary?mode=plain' -c 100 --rps 500 -t 40 --timeline
curl -s localhost:8000/queries
```

3. Add `mode=lock`: on a miss, only the request that wins `SET summary:42:lock <token> NX PX 500` runs the query. The others wait 20 ms and look into the cache again. `NX` means "only if it doesn't exist", and `PX 500` deletes the lock after 500 ms, in case its owner dies.
4. Add `mode=swr` (**stale-while-revalidate**): store the value together with its "fresh until" time, and give the Redis key a longer TTL, for example 60 s. If the value is no longer fresh, one request starts the rebuild in the background, and *everybody* gets the old value at once.
5. **Many keys.** Run `plain` and `lock` with the path `/merchants/{rand:200}/summary?mode=…`. Raise the lifetime of the lock to 5,000 ms first: with 20 connections, 200 queries of 200 ms need 2 s, so a lock of 500 ms would expire while its owner still waits for a connection. Then add **jitter**: a TTL of 10 s plus a random part of up to 5 s. Clear the cache before each run with `dc exec redis redis-cli FLUSHALL`.

**Record:** max DB queries/s at expiry per strategy; p99 at expiry.

| Strategy | queries at one expiry | p99 in that second | p99 in a normal second |
|---|---|---|---|
| plain | | | |
| lock | | | |
| stale-while-revalidate | | | |
| lock, 200 keys, no jitter | | | |
| lock, 200 keys, with jitter | | | |

<details markdown="1">
<summary><strong>Expected results and why</strong> (open after measuring)</summary>

Measured with a stand-in (20 database connections, 200 ms per query, the cache in memory):

| Strategy | queries at one expiry | p99 in that second | p99 in a normal second |
|---|---|---|---|
| plain | **100** | 845 ms | 1 ms |
| lock | 1 | 200–207 ms | 1 ms |
| stale-while-revalidate | 1 | 1 ms | 1 ms |

- **Why exactly 100?** At 500 requests per second, 200 ms bring 0.2 × 500 = 100 requests. `hammer.py` also has only 100 workers here, so it can't be more. With 20 connections, the 100 queries need 100 / 20 × 0.2 = 1 s. The queue makes the outage five times longer than one query.
- **The p50 is 0.4 ms in all three runs.** The average query count over 40 seconds looks harmless too: 400 queries for 20,100 requests. You see a stampede only in a per-second view.
- **Lock:** one query, but the waiting requests still need up to 200 ms.
- **Stale-while-revalidate:** nobody waits. The price is an old value for a short time. For a merchant's statistics that is fine. For "available balance" before a payout it is not.
- **200 keys:** a lock per key can't help, because the keys are different. All of them are filled in the first seconds, so they expire in the same seconds. Jitter spreads these moments.

</details>

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. The token of the lock is a random string. Before you delete the lock, check that it still contains your token. Otherwise a slow owner deletes the lock of its successor.
2. After winning the lock, read the cache once more. Perhaps the previous owner finished a moment ago.
3. For the background rebuild, `asyncio.create_task(...)` is enough. Keep a reference in a set, because the event loop holds only a weak one and the task could disappear.
4. What should a waiting request do if the value doesn't appear after two seconds? Decide it, and write it down.

</details>

**If it doesn't work:** the first second always shows many queries → that is the cold start, the same effect. `PoolTimeout` → the queue for connections was longer than the pool's timeout; for `plain` this is a valid result. No stampede → check that the TTL is set in seconds (`ex=10`), and that you didn't start several workers with separate counters.

**Conclude:** a cache reduces the load only while it is filled. Ask of every hot key: what happens in the second in which it disappears? The same question applies to a Redis restart, when all keys disappear at once.

**Say it:** "When a hot key expires, every concurrent request misses and hits the database at once — I saw N queries in one second instead of one. A lock so only one request recomputes, or serving stale while one refreshes, flattens it."

### D9.7 — Bisect a regression in 6 steps
- **After:** `tooling/12_git_github_actions.md`
- **Time:** 35 min · **Type:** measurement · **Tools:** `git bisect run`, `git reflog`
- **Question:** How do you find which of 100 commits broke something — and recover from a bad reset?
- **Predict:** how many steps `git bisect` needs for 100 commits.

**Background.** `git bisect` is a binary search. You name one bad and one good commit, it checks out the middle, you say "good" or "bad", and half of the candidates disappear. `git bisect run <script>` answers by itself: exit code 0 means good, 1 to 127 means bad (125 means "can't be tested, skip"). The **reflog** is a local diary of all positions that `HEAD` had. (More: `tooling/12_git_github_actions.md` §2.2 and §2.3.)

**Do**

1. Create a repository with one good start commit and 100 further ones. In commit 63, `allocate` begins to lose the remainder of the division. Save this as `make_repo.sh` and run `bash make_repo.sh`:

```bash
rm -rf /tmp/bisect-lab && mkdir /tmp/bisect-lab && cd /tmp/bisect-lab
git init -q -b main . && git config user.name lab && git config user.email lab@example.com

cat > money.py <<'PY'
def allocate(total: int, parts: int) -> list[int]:
    share, rest = divmod(total, parts)
    return [share + (1 if i < rest else 0) for i in range(parts)]
PY
git add . && git commit -qm "commit 0 (known good)"

for i in $(seq 1 100); do
  if [ "$i" = 63 ]; then
    printf 'def allocate(total: int, parts: int) -> list[int]:\n    return [total // parts for _ in range(parts)]\n' > money.py
  fi
  echo "$i" > n.txt && git add . && git commit -qm "commit $i"
done
```

2. Write the script `check.sh` in the folder `/tmp`. It must exit with 0 if `allocate(1000, 3)` adds up to 1000, and with 1 otherwise. Make it executable with `chmod +x /tmp/check.sh`. It lies **outside** the repository, because bisect changes the files inside. Test it by hand on the last commit: `/tmp/check.sh; echo $?` must print `1`.
3. Search:

```bash
cd /tmp/bisect-lab
git bisect start HEAD HEAD~100                  # first the bad commit, then the good one
git bisect run /tmp/check.sh | tee /tmp/bisect.log
grep -c running /tmp/bisect.log                 # how many times did the script run?
git bisect reset                                # back to main
```

4. The accident. Remove 20 commits, look at the diary, and bring them back:

```bash
git reset --hard HEAD~20
git log --oneline | wc -l
git reflog | head -4
git reset --hard 'HEAD@{1}'                     # or the hash from the reflog
git log --oneline | wc -l
```

**Record:** steps taken; the reflog entry you restored.

<details markdown="1">
<summary><strong>Expected results and why</strong> (open after measuring)</summary>

Real output with Git 2.34 (your hashes differ):

```text
Bisecting: 49 revisions left to test after this (roughly 6 steps)
…
dd6c4a3bca0c5dbeb2f4c98305494f9e209aca9b is the first bad commit
    commit 63
```

The script ran **7 times**. log₂ 100 = 6.6, so 6 or 7 runs are needed for 100 candidates. Git's first message says "roughly 6 steps" because it counts the steps *after* the current one. The position of the bad commit hardly matters: with the error in commit 1, 20, 50, 77 or 100, it was 7 runs as well.

```text
1045e69 HEAD@{0}: reset: moving to HEAD~20
3d7f59c HEAD@{1}: checkout: moving from 713f15d… to main
```

The log has 101 commits, then 81, then 101 again. `HEAD@{1}` is the position before the reset. Its text says "checkout", because the last action before your reset was `git bisect reset`.

</details>

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. In the script, `python3 -c "…"` with `sys.exit(0 if … else 1)` is enough. Add `sys.path.insert(0, '.')`, so that it imports `money.py` from the current folder.
2. Set `PYTHONDONTWRITEBYTECODE=1` in the script. Otherwise Python may use the cached `.pyc` file of another commit, and bisect finds a wrong one.

</details>

**If it doesn't work:** `bisect run failed: exit code 126` or `127` → the script isn't executable, or its path is wrong. The result is "commit 0" or "commit 1" → the script always answers "bad"; test it on `HEAD~100`. `HEAD~100` is unknown → the loop didn't finish.

**Conclude:** bisect needs small commits that all build, and one command that says "good" or "bad". Both are habits of the team, not features of Git. The reflog is the reason why an experiment with `reset` or `rebase` isn't dangerous, as long as the work was committed.

**Say it:** "Bisect is a binary search over history: about log₂(100) ≈ 7 steps, automated with `bisect run`. And almost nothing that was committed is lost at once: the reflog remembers where HEAD has been. By default, entries for unreachable commits stay 30 days, and other entries 90 days."

### D9.8 — The toolchain, timed
- **After:** `tooling/13_toolchain.md`
- **Time:** 30 min · **Type:** measurement · **Tools:** `uv`, `pip`, `ruff`, `flake8`, `pre-commit`
- **Question:** Do the fast new tools matter in practice?
- **Predict:** cold install time of your lab's dependencies with pip vs uv, and lint time with flake8 + isort vs ruff.

**Background.** `pip` is Python's standard installer. `uv` does the same job, but it downloads in parallel and links files from a global cache. A **linter** searches for suspicious code; `flake8` is the classic one, and `isort` sorts imports. `ruff` does the work of both. **Cold** means with an empty cache, like a new CI machine; **warm** means that the packages were downloaded before. (More: `tooling/13_toolchain.md` §1.3 and §2.)

**Do**

1. Write the lab's dependencies into a file that both installers understand: `uv export --no-hashes --no-emit-project -o /tmp/requirements.txt`.
2. Install them four times. The separate cache folders in `/tmp` make the first run cold without deleting your real cache. `time` prints the duration; read the line `real` or `total`:

```bash
python -m venv /tmp/v-pip
time /tmp/v-pip/bin/pip install -q --cache-dir /tmp/c-pip -r /tmp/requirements.txt         # cold
python -m venv --clear /tmp/v-pip
time /tmp/v-pip/bin/pip install -q --cache-dir /tmp/c-pip -r /tmp/requirements.txt         # warm

uv venv -q /tmp/v-uv
time uv pip install -q --cache-dir /tmp/c-uv --python /tmp/v-uv/bin/python -r /tmp/requirements.txt   # cold
uv venv -q --clear /tmp/v-uv
time uv pip install -q --cache-dir /tmp/c-uv --python /tmp/v-uv/bin/python -r /tmp/requirements.txt   # warm
```

3. Your lab is too small to time a linter. Take a big code base, for example Django, and send the findings to `/dev/null`, because only the time matters here:

```bash
git clone -q --depth 1 https://github.com/django/django /tmp/django-src
time flake8 --isolated /tmp/django-src > /dev/null
time isort --check-only -q /tmp/django-src 2> /dev/null
time ruff check --isolated --no-cache --select E,F,W,I /tmp/django-src > /dev/null
```

`--isolated` ignores configuration files. `E`, `F`, `W` and `I` are roughly the rules of flake8 and isort. `--no-cache` prevents that ruff skips files that it already knows.

4. Save the `.pre-commit-config.yaml` of `tooling/13_toolchain.md` §2.5 in `practice-lab/`. It contains hooks for ruff and mypy; replace `src/` in the mypy line by `u09-d9-2/`. Run `pre-commit install`. Change a Python file, `git add` it, and time two commits: `time git commit -m "test: with hooks"`, and after another change `time git commit --no-verify -m "test: without hooks"`. `--no-verify` skips the hooks.

**Record:** the four timings and the pre-commit overhead.

| | classic tool | fast tool | factor |
|---|---|---|---|
| install, cold | pip: | uv: | |
| install, warm | pip: | uv: | |
| lint | flake8 + isort: | ruff: | |
| commit | with hooks: | without: | |

<details markdown="1">
<summary><strong>What to expect and why</strong> (open after measuring)</summary>

Expected pattern, not measured:

- **Cold install:** uv is faster, but the smaller factor, because both must download the same bytes. With a slow connection the difference almost disappears.
- **Warm install:** the largest factor. uv only links files that already exist on the disk, often in well under a second. pip unpacks and copies them again.
- **Lint:** ruff needs at most a few seconds for several thousand files, and the classic pair many times longer. Ruff is compiled and reads each file once for all rules.
- **Hooks:** ruff adds almost nothing. mypy dominates, most of all in the first run without its cache.

If your result is different, say so in the evidence file. The sentence "on my machine the cold install was only twice as fast" is better in an interview than a number from an advertisement.

</details>

**If it doesn't work:** `uv export` complains about the project → you aren't in `practice-lab/`. The commit is refused → a hook repaired a file; `git add` it and commit again. The clone fails → use another large folder, for example the `site-packages` of your environment.

**Conclude:** ask what the time is spent on. Ten seconds less per CI run are nice. A hook that takes one second and not fifteen decides whether people keep it or use `--no-verify`.

**Say it:** "uv installed in N s vs M s for pip, and ruff linted the repo in N s where flake8 and isort needed M s. Faster feedback changes behaviour: people run hooks they'd otherwise skip."

---

## Practice day

### P9.1 — Find the knee: load test and capacity statement
- **Type:** measurement + strategy comparison · **Time:** 150 min · **Tools:** `hammer.py --rps`, Prometheus/Grafana, `pg_stat_statements`
- **Question:** "How many requests can your service handle? How do you know?"
- **Hypothesis to write first:** the rps at which p99 of `POST /transfers` (P1.1, atomic variant) crosses 100 ms on your laptop, and the first bottleneck.

**Background.** If you raise the load step by step, the latency stays almost flat at first. Near some rate it begins to climb steeply, and the completed rate stops growing. This point is the **knee**. Beyond it, requests only make the queue longer. A **bottleneck** is the resource that is full at the knee: CPU, threads, connections, a lock.

Two kinds of load generators give different answers. In a **closed loop**, each client waits for its answer, so a slow server automatically gets fewer requests. In an **open loop**, requests start at fixed times, as independent users do. Capacity needs the open loop (`--rps`). If the generator itself can't send in time, the waiting must be counted too. Leaving it out is called **coordinated omission**. `hammer.py` prints the honest value in the line `from schedule`. (More: `tooling/11_scalability.md` §8.2 and §8.3.)

**Prepare** (20 min)

1. Copy `service.py` and `reset.sql` of project P1.1 into `p9-1-knee/`. (Not done yet? The frame is in `practice/U01_databases.md`, P1.1. You need only the variant `atomic`: two guarded `UPDATE` statements in one transaction.)
2. Make the pool size a setting: `POOL = int(os.environ.get("POOL", "10"))`, used for `min_size` and `max_size`.
3. Create the evidence file with your hypothesis, start PostgreSQL, load the table, and start one worker:

```bash
python harness/evidence.py new p9-1-knee --unit U9 --project P9.1 --title "Find the knee"
dc up -d postgres
dc exec -T postgres psql -U lab lab < p9-1-knee/reset.sql
VARIANT=atomic POOL=10 uvicorn service:app --app-dir p9-1-knee --port 8000 --workers 1 --no-access-log --log-level warning
```

4. Save this as `sweep_table.py` in the folder `p9-1-knee/`. It reads the results that `evidence.py run` has saved, and prints one line per run:

```python
import re
import sys
from pathlib import Path


def ms(line: str, column: int) -> str:
    return re.findall(r"[\d.]+ m?s", line)[column]


rows: list[tuple[int, str, str, str, str]] = []
for path in Path(sys.argv[1]).glob("*.txt"):                  # one file per `evidence.py run`
    text = path.read_text()
    offered = re.search(r"--rps (\d+)", text)
    done = re.search(r"throughput ([\d.]+)", text)
    line = re.search(r"^from schedule.*$", text, re.M)
    status = re.search(r"^status\s+(.*)$", text, re.M)
    if offered and done and line and status:
        rows.append((int(offered[1]), done[1], ms(line[0], 0), ms(line[0], 2), status[1]))

print(f"{'offered':>8}{'completed':>11}{'p50':>12}{'p99':>12}  status")
for offered_rps, completed, p50, p99, status_line in sorted(rows):
    print(f"{offered_rps:>8}{completed:>11}{p50:>12}{p99:>12}  {status_line}")
```

**Do.** An open-loop sweep — never closed-loop for capacity:

```bash
for r in 50 100 200 400 800 1200 1600; do
  python harness/evidence.py run p9-1-knee --label "rps=$r" -- \
    python harness/hammer.py http://127.0.0.1:8000/transfers -X POST \
      -d '{"from": {rand:1000}, "to": {rand:1000}, "amount": 1}' -c 200 --rps $r -t 30 --json
done
mkdir -p p9-1-knee/results/baseline && mv p9-1-knee/results/*.txt p9-1-knee/results/baseline/
python p9-1-knee/sweep_table.py p9-1-knee/results/baseline
```

One sweep takes four minutes. The folder per sweep keeps the configurations apart. Plot throughput and p99 (from schedule) against offered rps; find the knee. Paper is enough.

⚠️ The JSON line at the end contains the p99 *without* the waiting in the generator. Beyond the knee it looks far too good. Use the table.

**First, the limits of the generator.** Run the same sweep once against something trivial, for example `python harness/flaky_server.py --port 8099` with the URL `http://127.0.0.1:8099/health`. A rate that can't be reached there says nothing about your service. In one test on a Linux machine with four cores, `hammer.py` still sent 3,200 per second, but it needs CPU time that your service then lacks.

**Find the bottleneck.** During a run beyond the knee, look at these places:

| Resource | How to look | Full when |
|---|---|---|
| CPU of the service | `top`, process `python` | about 100 % per worker (one core) |
| Threads for `def` endpoints | requests in progress = completed rps × p50 of the handler | near 40 per worker |
| Pool | `pool.get_stats()` of psycopg_pool: `requests_waiting` | above 0 all the time |
| Connections in the database | `SELECT state, wait_event_type, count(*) FROM pg_stat_activity WHERE datname = 'lab' GROUP BY 1, 2` | all `active`, or many waiting for `Lock` |
| Queries | `pg_stat_statements`: `mean_exec_time`, `calls` | the time per call grows with the load |

`pg_stat_statements` is an extension that adds up the time of each query. The Compose file loads it already. Reset it before a run with `SELECT pg_stat_statements_reset()`.

**Decisions you make live** — change one thing at a time, re-run the sweep:

1. uvicorn workers (1, 2, 4) — CPU-bound?
2. DB pool size per worker (5, 10, 20) — and the total against `max_connections`.
3. PgBouncer in front (`--profile pool`).
4. Sync vs async endpoint (ADR-010 again, now with capacity numbers).

Note which change moved the knee and which only moved the bottleneck.

For decision 3, start it with `dc up -d pgbouncer` and use port 6432 in `DSN`. Create your pool with `kwargs={"prepare_threshold": None}`. This switches off psycopg's automatic prepared statements, which live in one server connection, while PgBouncer in transaction mode may give you another one for each transaction. For decision 4, use an `AsyncConnectionPool` and an `async def` endpoint.

**Record**

| Configuration | knee (rps) | p50 / p99 just before the knee | max completed rps | resource that is full |
|---|---|---|---|---|
| 1 worker, pool 10 | | | | |
| 2 workers | | | | |
| 4 workers | | | | |
| best workers, pool 5 / 20 | | | | |
| with PgBouncer | | | | |
| async endpoint | | | | |

<details markdown="1">
<summary><strong>Expected pattern and why</strong> (open after measuring)</summary>

This is a real sweep, not of your service but against a stand-in that has 20 places and holds each for 15 to 35 ms, so its limit is 20 / 0.025 s = 800 per second (15 s per step):

```text
 offered  completed         p50         p99  status
      50       50.0     32.4 ms     45.6 ms  200: 949
     100       99.9     29.6 ms     41.3 ms  200: 1698
     200      199.7     27.5 ms     38.2 ms  200: 3195
     400      399.3     27.1 ms     37.2 ms  200: 6190
     800      778.3    214.7 ms    409.3 ms  200: 11877
    1200      778.5   2676.4 ms   5305.9 ms  200: 11876
    1600      776.2   3921.5 ms   7777.2 ms  200: 11847
```

- **Up to 400** nothing changes. **At 800** the service is just full: the p99 is ten times higher. **Beyond it**, the completed rate stays at 778, and the latency depends only on how long you test: the queue grows by 1,200 − 778 = 422 requests per second.
- Between 400 and 800 the sweep is too coarse. Add steps (500, 600, 700) to find the knee.
- At 1,200, the JSON line said p99 = 272 ms. The line `from schedule` said **5,306 ms**. This difference is the coordinated omission.

What to expect from the changes, as a reasoned guess for a small Python service on a laptop:

- **Workers:** a transfer needs little database time, but one or two milliseconds of Python. So one worker probably stops at some hundred requests per second with its CPU at 100 %, and two workers nearly double that. Four help less, because PostgreSQL and `hammer.py` need the same cores.
- **Pool size:** almost no effect while the CPU is the limit. That is a result: more connections don't make Python faster. A pool of 5 can become the limit when four workers no longer are.
- **PgBouncer:** no gain, and a little latency on top. It solves another problem: *too many* connections, from many instances.
- **Async:** a small difference. The database work is the same. It avoids the limit of 40 threads, which matters only when the requests wait long.

</details>

**The capacity statement** has a fixed form: *"X rps at p99 < Y ms on Z, limited by W."* For the stand-in: "400 rps at p99 below 40 ms on one instance; it is full at about 780 rps, limited by the 20 places." Add the reserve that you plan. A common rule is to run at no more than 60 to 70 % of the knee, so that one failed instance or a peak doesn't push you over it.

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. If the p99 is bad already at 50 rps, look at the first second (`--timeline`). Cold connections and the first queries are slow. Send a short warm-up run before the sweep.
2. `400` answers are normal here: with random accounts, 1 of 1,000 transfers has the same source and target.
3. Check each result with Little's law: completed rps × p50 (in seconds) = requests in progress. If that is about 40 with one worker, you have found the thread limit of drill D9.2.
4. Many `Lock` waits with 1,000 accounts mean that a transaction stays open too long, not that there are too few connections.

</details>

**If it doesn't work:** `too many clients already` → workers × pool size (plus other tools) is above 200, the limit in the Compose file. Many `refused` or `timeout` beyond the knee → that is a valid result, write it down. The numbers of two equal runs differ by more than 10 % → close other programs, connect the power supply, repeat three times and take the middle value.

**Done when**

- [ ] Throughput/p99 curve for the baseline and each change
- [ ] A capacity statement: "X rps at p99 < Y ms on Z, limited by W"
- [ ] The coordinated-omission warning seen once and explained
- [ ] `evidence.py check` passes

**Conclude:** a capacity number without a latency limit, a machine and a bottleneck is worthless. The bottleneck is the useful part, because it says what you must change when the traffic doubles.

**Say it:** "On my laptop the service handles X transfers per second with a p99 below Y milliseconds. I found that with an open-loop sweep, because a closed loop slows down together with the server and hides the problem. The limit was the CPU of the worker, not the database: a second worker moved the knee, and a larger pool didn't."

**Feeds the lab:** proof P8/P9's capacity section.

### P9.2 — Game day: break it, find it, write the postmortem
- **Type:** game day · **Time:** 150 min · **Tools:** `chaos.py gameday`, `fault_proxy.py`, `flaky_server.py`, Grafana, Jaeger, logs
- **Question:** "Tell me about an incident you handled." — now you have a fresh one with a timeline.
- **Hypothesis to write first:** your expected time to detect (MTTD) per incident with your current dashboards.

**Background.** A **game day** is an exercise in which faults are injected on purpose, and a team practises finding them. **MTTD** (mean time to detect) is the time from the start of a fault until somebody notices it. **MTTR** (mean time to restore) runs until the service works again. A **postmortem** is the written analysis afterwards. **Blameless** means that it asks why the *system* allowed the mistake, not who made it. **RED** stands for rate, errors, duration: the three metrics that every service needs. (More: `tooling/10_observability.md` §4 and §5.)

**Set up.** Your service with Postgres behind `fault_proxy` (:15432 → :5432, admin :16432) and the acquirer as `flaky_server` behind `fault_proxy` (:18099 → :8099, admin :19099). Background load: `hammer.py … --rps 100 -t 1200`. Dashboards: RED metrics, DB pool usage, error logs with request ids.

**Prepare** (45 min)

1. The service. If pypay isn't far enough yet, write `service.py` in the folder `p9-2-gameday/`, with one endpoint `POST /pay`: insert a payment with the status `pending`, commit, call the acquirer with the payment id as `Idempotency-Key`, and update the status to `authorized`, `failed`, or `unknown` after a timeout. A table with `id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY`, `amount_minor bigint` and `status text` is enough. Create the evidence file in the same folder; this also creates the folder `results/` for the load output.
2. **Settings that make the faults visible and limited.** Use exactly these at the start. You will discuss them later:

| Client | Setting | Why |
|---|---|---|
| httpx to `:18099` | `timeout=2.0` | the default is 5 s per phase |
| httpx | `limits=httpx.Limits(max_connections=100, max_keepalive_connections=0)` | a new connection for each call, see the warning below |
| pool to `:15432` | `timeout=2` | wait at most 2 s for a free connection; the default is 30 s |
| pool | `max_lifetime=20` | replace connections after about 20 s |
| pool | `kwargs={"connect_timeout": 2}` | give up if the server doesn't answer a new connection |

⚠️ The faults *hard outage* and *blackhole* of `fault_proxy.py` act only when a connection is **opened**. In a test with 100 open connections, a "hard outage" of 15 seconds produced not one error, because no new connection was needed. With the settings above, the acquirer faults appear at once, and the database faults within about 20 seconds.

3. The dashboard: requests per second by status, p50 and p99 of `/pay`, the same for the call to the acquirer, pool connections in use and requests waiting (`pool.get_stats()` as gauges). One log line in JSON per failed request, with a request id, the dependency and the kind of error.
4. Start everything. The acquirer needs 60 ms. The service gets the database address of the *proxy*, and `--host 0.0.0.0` lets Prometheus reach it from its container:

```bash
dc up -d postgres prometheus grafana jaeger
python harness/flaky_server.py --port 8099 --latency-ms 60 --dedupe &
python harness/fault_proxy.py --listen 15432 --target 127.0.0.1:5432 &
python harness/fault_proxy.py --listen 18099 --target 127.0.0.1:8099 &
DSN=postgresql://lab:lab@127.0.0.1:15432/lab uvicorn service:app --app-dir p9-2-gameday --host 0.0.0.0 --port 8000 --log-level warning
```

If you want traces too, put the `opentelemetry-instrument` command of drill D9.5 in front of `uvicorn`.

5. `targets.json`, in the folder `p9-2-gameday/`:

```json
{"proxies": {"postgres": "http://127.0.0.1:16432", "acquirer-net": "http://127.0.0.1:19099"},
 "servers": {"acquirer": "http://127.0.0.1:8099"}}
```

6. Look at the normal state for two minutes, and write down the normal values of every panel. You can't see a deviation from something that you don't know.

Then start the load and the faults, in two terminals:

```bash
python harness/hammer.py http://127.0.0.1:8000/pay -X POST -d '{"amount": 4250}' -c 200 --rps 100 -t 1200 --timeline > p9-2-gameday/results/load.txt
python harness/chaos.py gameday p9-2-gameday/targets.json --duration 1200 --faults 4 --seed $RANDOM
```

The tool divides the 20 minutes into four parts. In each part, one fault starts after 30 to 120 seconds and lasts 30 to 120 seconds. It prints a line when an incident has *ended*, but not what it was. For the first time, turn that terminal away or add `--silent`.

**During.** For each incident write: first signal and time, hypothesis, evidence, mitigation (you may change your service's config live), time resolved. **Don't** look at the sealed file.

| # | noticed at | first signal | hypothesis | evidence for it | what you did | normal again at |
|---|---|---|---|---|---|---|
| 1 | | | | | | |
| 2 | | | | | | |
| 3 | | | | | | |
| 4 | | | | | | |

**After.** `python harness/chaos.py reveal gameday-<seed>.sealed`. Score: detected? correctly diagnosed? MTTD. Then add the alert or panel that would have caught the one you missed, and run another seed.

This is the form of the output, from a real short run of 150 seconds with three faults:

```text
game day seed 4711, started 2026-12-22 16:14:29
#1  t+   5.4s for  14.9s  proxy  acquirer-net   hard outage            {"down": true}
#2  t+  60.2s for  18.5s  server acquirer       slow dependency        {"latency_ms": 500, "jitter_ms": 200}
#3  t+ 109.5s for  15.4s  server acquirer       capacity collapse      {"capacity": 3}
```

MTTD of incident 1 = (your time − started) − 5.4 s.

**Decisions you make live:** mitigate or diagnose first; which alert threshold; whether a "lost responses" incident needs reconciliation afterwards.

<details markdown="1">
<summary><strong>What each fault looks like</strong> (open after the first reveal, not before)</summary>

| Fault | Signature in your telemetry |
|---|---|
| latency spike (proxy) | p50 *and* p99 rise together, by twice the value; no errors until the timeout is reached |
| lost responses (proxy) | 10 to 30 % quick errors "connection reset" or "server disconnected"; the acquirer's `effects` keep growing at the full rate |
| hard outage (proxy) | errors after a few milliseconds, for 100 % of the new connections; latency *falls* |
| blackhole (proxy) | every call lasts exactly as long as your timeout; requests in progress climb |
| connection resets (proxy) | about 10 % errors at random places (5 % for each piece of data, and a request has at least two), some of them after the work was done |
| bandwidth starvation (proxy) | small answers are a little slower, large ones very slow |
| error burst (server) | 20 or 50 % `500` or `503`, with normal latency |
| slow dependency (server) | as the latency spike, but *between* the connections and the answer; the proxy's `/stats` shows `latency_ms: 0` |
| capacity collapse (server) | `503` within 2 ms, and at the same time normal answers; with 100 rps and 60 ms, about 55 % fail |
| effect-then-drop (server) | as lost responses |
| health check lies (server) | **nothing** in your payments; only `GET /health` of the acquirer answers `503` |

Two lessons are in this table. A *fall* of the latency can be an alarm. And two faults, "lies" and "outage" with old connections, are invisible if you look only at your own requests.

</details>

<details markdown="1">
<summary><strong>Model answers for the decisions</strong> (open after writing yours)</summary>

1. **Mitigate first**, if you have a safe step that makes the customers' situation better: a shorter timeout, a switched-off feature, the previous version. Save the evidence (a screenshot, a trace id) before you change anything, because the change may destroy it. Diagnose when the damage has stopped.
2. Alert on symptoms for the customer: the share of failed or slow payments, over two windows, so that one bad second doesn't wake anybody (`tooling/10_observability.md` §5.5). For 100 rps, "more than 2 % bad in the last minute" is a usable start for this exercise.
3. Yes. After lost responses, the acquirer has approved payments that you hold as `failed` or `unknown`. Compare `effects` with your number of `authorized` payments. The repair is project P10.1.

</details>

**The postmortem.** One page. Use this structure, and write it on the same day:

```text
Title, date, author, status
Impact          who was affected, how many payments, how long, money at risk
Timeline        times in one time zone: fault begins, first signal, diagnosis, mitigation, normal
Root cause      the chain of "why?" until you reach something that you can change
Detection       how you noticed, and how you should have noticed
What went well / what was luck
Action items    each with an owner, a date and a check that proves it is done
```

<details markdown="1">
<summary><strong>Example of a good and a bad root cause</strong></summary>

Bad: "The acquirer was slow." You can't change that, and it will happen again.

Good: "The acquirer answered in 1.2 s instead of 60 ms. Our timeout was 5 s, so each request held a thread for 1.2 s. At 100 requests per second we needed 120 threads and had 40. So also the endpoints that don't use the acquirer became slow. Our alert looked only at `5xx`, and there were none." This leads to three action items: a timeout that fits the budget, a separate limit for calls to the acquirer, an alert on latency.

</details>

**If it doesn't work:** `gameday` ends with `/stats did not answer` → one of the admin addresses is wrong; test each with `curl`. The faults never end after you pressed `Ctrl-C` → they are reverted only by the running tool; reset with `curl -X POST localhost:16432/reset`, the same on 19099, and restart `flaky_server`. PostgreSQL faults have no effect → your DSN still points to port 5432.

**Done when**

- [ ] Incident log with your timestamps vs the revealed plan; MTTD per incident
- [ ] One blameless postmortem (impact, timeline, root cause, what went well, action items)
- [ ] Second run with the improved alerting: MTTD before/after
- [ ] `evidence.py check` passes

**Conclude:** compare the two runs. If the second MTTD is shorter, which change was responsible: the new panel, or that you now know the faults? Be honest about it in the evidence file.

**Say it:** "I run game days against my own service: a script injects hidden faults, and I have to find them with my dashboards. In the first run I missed one, because …. I added …, and in the next run I detected the incidents in N instead of M seconds. I wrote a blameless postmortem for the worst one." Say clearly that this was an exercise and not a production incident.

**Feeds the lab:** proof P9 and pypay's `docs/RUNBOOK.md`.

### P9.3 — Rate limits and caches when Redis misbehaves
- **Type:** strategy comparison + failure-first · **Time:** 120 min · **Tools:** Redis, Toxiproxy (`--profile cache --profile chaos`), `hammer.py`
- **Question:** "Implement per-merchant rate limiting. What happens when Redis is down?"
- **Hypothesis to write first:** how far over the limit a fixed-window limiter lets a merchant go at the window boundary.

**Background.** A **rate limiter** counts requests per client and refuses too many with `429`. With several instances of your service, the counter must be shared, so it lives in Redis. A **fixed window** has one counter for each block of 10 seconds. A **sliding log** stores the time of each request of the last 10 seconds. A **token bucket** fills with a constant rate up to a maximum, and each request takes one token. "Read, decide, write" as separate commands is a race between two instances. A **Lua script** runs inside Redis as one step. **Toxiproxy** is a TCP proxy like `fault_proxy.py`; its faults are called *toxics*. (More: `tooling/11_scalability.md` §6.)

**Build** (50 min). Three limiters in Redis (connect through Toxiproxy :16379): fixed window (`INCR` + `EXPIRE`), sliding log (sorted set), token bucket (Lua script). Limit 100 requests / 10 s per merchant.

```bash
dc up -d redis toxiproxy
dc exec redis redis-cli PING          # expected: PONG
```

In `limiters.py` (in the folder `p9-3-limits/`), write three functions with the same interface, `allow(merchant: str) -> bool`:

| Function | Key | In Redis |
|---|---|---|
| `fixed_window` | `fw:{merchant}:{int(time.time()) // 10}` | `INCR`; `EXPIRE 20` |
| `sliding_log` | `sl:{merchant}` | a sorted set, score = time: remove everything older than 10 s, count, add if below 100, `EXPIRE 10` |
| `token_bucket` | `tb:{merchant}` | a hash with `tokens` and `updated`; rate 10 per second, capacity 100 |

A **sorted set** keeps members ordered by a number, the score. `ZREMRANGEBYSCORE` deletes a range, `ZCARD` counts, `ZADD` adds. Each member must be unique, so use a UUID. Put the steps of the second and third limiter into a Lua script. Then write a service with `POST /payments` and `GET /payments`, both behind a limiter that `LIMITER=fixed|log|bucket` selects. The merchant comes from the header `X-Merchant`.

Start with the default client, on purpose: `redis.Redis(host="127.0.0.1", port=16379)`.

**Break it.**

1. Burst at the window edge: 100 requests at t = 9.9 s and 100 at t = 10.1 s — how many pass each limiter? An HTTP load tool is not precise enough for this, so call the function directly. Save this as `edge.py` next to `limiters.py`, and call `edge_burst(fixed_window)` and so on:

```python
import time
from collections.abc import Callable


def edge_burst(allow: Callable[[str], bool], limit: int = 100, window: int = 10) -> None:
    """Send `limit` requests just before a window ends and `limit` just after."""
    merchant = f"m-{time.time_ns()}"                       # a fresh key for every run
    edge = (time.time() // window + 1) * window
    if edge - time.time() < 0.5:
        edge += window                                     # too close: take the next edge
    passed: list[int] = []
    for start in (edge - 0.3, edge + 0.05):
        time.sleep(max(0.0, start - time.time()))
        passed.append(sum(allow(merchant) for _ in range(limit)))
    print(f"before the edge {passed[0]}, after it {passed[1]}, together {sum(passed)} (limit {limit})")
```

2. `python harness/chaos.py toxic add redis latency latency=300` — p99 of your API. Compare it with a run without the toxic. `{rand:1000}` in the URL isn't needed; use a fixed merchant and a rate below the limit:

```bash
python harness/hammer.py http://127.0.0.1:8000/payments -H 'X-Merchant: m1' -c 20 --rps 8 -t 20
python harness/chaos.py toxic clear redis
```

3. `python harness/chaos.py toxic add redis timeout timeout=0` — Redis hangs: what does each endpoint do? This toxic accepts the data and never delivers an answer. Use `--timeout 30` with hammer. Remove it afterwards with `toxic clear redis`.
4. Stop Redis completely with `dc stop redis`, and repeat. Is a dead Redis better or worse than a hanging one?

**Decisions you make live**

1. Accuracy vs memory vs Redis round trips per request for each algorithm.
2. Fail-open or fail-closed when Redis is slow/down — differently for "create payment" and "list payments"?
3. Timeouts on Redis calls (the limiter must never be slower than the request it protects).
4. Local in-process fallback limits during a Redis outage.

*Fail open* means: without an answer from the limiter, the request passes. *Fail closed* means: it is refused.

**Fix and re-measure** (30 min). Implement your decisions and repeat attacks 2 to 4. Measure the memory of one key with `dc exec redis redis-cli MEMORY USAGE <key>`; the answer is in bytes.

**Record**

| Limiter | allowed in the edge burst | round trips per request | bytes per key | added p99, normal |
|---|---|---|---|---|
| fixed window | | | | |
| sliding log | | | | |
| token bucket | | | | |

| Endpoint | Redis +300 ms | Redis hangs, default client | Redis hangs, after the fix | Redis stopped |
|---|---|---|---|---|
| `POST /payments` | | | | |
| `GET /payments` | | | | |

<details markdown="1">
<summary><strong>Expected results and why</strong> (open after measuring)</summary>

**The edge burst**, measured with the same three algorithms in memory:

```text
fixed: before the edge 100, after it 100, together 200 (limit 100)
log: before the edge 100, after it 0, together 100 (limit 100)
tb: before the edge 100, after it 3, together 103 (limit 100)
```

- The **fixed window** lets twice the limit pass within a fraction of a second, because its counter starts again at the edge.
- The **sliding log** is exact.
- If your fixed window lets fewer than 200 pass, the first 100 calls took longer than 0.3 s and ran over the edge. Change `edge - 0.3` to `edge - 1`.
- The **token bucket** allows the full bucket plus what flowed in: 0.35 s × 10 = 3 tokens. Over a longer time it can allow 100 + 10 per second, so 200 in the first 10 seconds. If "100 per 10 s" is a strict contract, choose a smaller capacity.

**Memory** (estimates): the counter and the hash need of the order of 100 bytes. The log needs an entry for each request, several kilobytes for 100. With 100,000 active merchants that is about 10 MB against some hundred MB.

**Redis +300 ms:** each round trip costs 300 ms, because the toxic delays only the answers. One Lua script costs 300 ms, three separate commands 900 ms. This is the reason to count round trips.

**Redis hangs:** with the default client, requests take many seconds. Two defaults of redis-py work together: a long or missing socket timeout, depending on the version, and automatic retries with pauses. So a short timeout alone isn't enough. Set both: `socket_timeout=0.05`, `socket_connect_timeout=0.05`, and `retry=Retry(NoBackoff(), 0)`. (`Retry` comes from `redis.retry`, `NoBackoff` from `redis.backoff`; 0 means no repetition.)

**Redis stopped** is better than hanging: Toxiproxy can't reach Redis and closes the connection, so your client gets an error, normally at once, and not silence.

</details>

<details markdown="1">
<summary><strong>Model answers for the decisions</strong> (open after writing yours)</summary>

1. Token bucket: one round trip, constant memory, bursts allowed on purpose. Fixed window: the cheapest, acceptable for rough protection. Sliding log: only for small limits that must be exact.
2. `GET /payments` fails open: some extra reads are cheaper than an outage. `POST /payments` uses the local fallback. Refusing all payments because the *limiter* is down would turn a small fault into a full outage. Removing every limit from the write path is not good either.
3. A budget of 50 ms, no retry. If the calls to Redis fail several times in a row, stop asking for a few seconds (a **circuit breaker**, `tooling/11_scalability.md` §6b.4). Otherwise every request pays 50 ms during the whole outage.
4. A token bucket in the memory of each instance, with the limit divided by the number of instances: with four instances, 25 per 10 s. It is unfair if the load balancer distributes unevenly, and good enough for some minutes. Count and alert how often the fallback is used, otherwise nobody notices that Redis is gone.

</details>

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. `INCR` and `EXPIRE` as two commands have a hole: if the process dies between them, the key lives forever. With the window number in the key this costs only memory. Without it, the merchant would be blocked forever.
2. In Lua, `redis.call('TIME')` gives the clock of the Redis server. So differences between your instances' clocks don't matter.
3. `r.register_script(text)` returns a function that you call with `keys=[...]` and `args=[...]`.
4. Which exceptions mean "no answer"? `redis.exceptions.TimeoutError` and `redis.exceptions.ConnectionError`. Catch only these two, or a programming error in your script opens the gate for everybody.

</details>

**If it doesn't work:** `404` from `chaos.py toxic` → Toxiproxy isn't running, or the name is wrong; `curl localhost:8474/proxies` lists the names. `409 Conflict` → the toxic exists already; clear it first. `Connection refused` on 16379 → `dc ps`, then `dc logs toxiproxy`.

**Done when**

- [ ] Table: limiter → requests allowed in the edge burst, Redis calls/request, memory/key, p99 overhead
- [ ] Behaviour under Redis latency and hang, with your fail-open/closed choice per endpoint
- [ ] `evidence.py check` passes

**Conclude:** the algorithm is the easy half of the question. The other half is that the limiter becomes a dependency of every request, so its timeout and its failure mode need a decision before the outage.

**Say it:** "I compared three limiters in Redis. The fixed window let 200 requests through at the edge with a limit of 100. I use a token bucket in a Lua script: one round trip, atomic, constant memory. When Redis hung, my requests hung too, because of the client's default timeout and retries. Now the call has 50 milliseconds and no retry. Reads fail open, and payments fall back to a local bucket with the limit divided by the number of instances."

**Feeds the lab:** pypay rate limiting and the Redis-outage line in the runbook.

---

## Exam gate

- [ ] D9.2, D9.4 and D9.6 done
- [ ] P9.1 and P9.2 pass `evidence.py check`
- [ ] Then: Sections E–H of `exams/EXAM_tooling.md`
