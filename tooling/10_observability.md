# Day 11 — Observability and Monitoring

> You run bi-weekly on-call for a payment system, so this is daily work. The vocabulary of SLI, SLO and error budget is a strong seniority signal that many candidates don't have.

**What you will be able to do after this chapter:** instrument a Python service with logs, metrics and traces; read a PromQL query from the inside out; calculate a p99 from histogram buckets and an alert threshold from an SLO; and follow an incident from the page to the cause.

**One example runs through the chapter.** A `payments` service has the endpoint `POST /payments/{payment_id}/capture`. *Capturing* a card payment means collecting money that was authorised before. The service reads the payment from PostgreSQL and calls a `gateway` service, which talks to an *acquirer* (the bank that processes card payments for the merchant).

---

## 1. Monitoring vs observability

### 1.1 The problem: the dashboard says "something"

Your service counts failed captures. One evening the graph rises from 0.1 % to 0.25 %. The graph tells you *that* something is wrong. It can't tell you *for whom*, because the number was added up before you knew the question. The counter stored "one more failure" and forgot the merchant, the terminal and everything else.

**Monitoring** means asking questions you prepared in advance: dashboards, thresholds and alerts for failures you expected.

**Observability** is a property of the system: how well you can answer *new* questions about its behaviour from the data it already sends, without shipping new code.

### 1.2 The difference, in twenty lines

The program creates 20,000 ordinary requests with 0.1 % random failures. Then it adds 30 failures that share one cause: merchant `m42`, terminal firmware `4.0`, empty cache.

```python
import random
from collections import Counter

random.seed(7)
events: list[dict[str, str | int]] = [
    {
        "merchant": f"m{random.randint(1, 500)}",
        "firmware": random.choice(["3.0", "3.1", "4.0"]),
        "cache": random.choices(["hit", "miss"], weights=[95, 5])[0],
        "status": 504 if random.random() < 0.001 else 200,
    }
    for _ in range(20_000)
]
events += [{"merchant": "m42", "firmware": "4.0", "cache": "miss", "status": 504}] * 30

# Monitoring: the counter that somebody prepared in advance
print(Counter(e["status"] for e in events))

# Observability: a question that nobody prepared
failed = [e for e in events if e["status"] == 504]
for keys in (["cache"], ["merchant", "firmware", "cache"]):
    print(keys, Counter(tuple(e[k] for k in keys) for e in failed).most_common(2))
```

```text
Counter({200: 19984, 504: 46})
['cache'] [(('miss',), 32), (('hit',), 14)]
['merchant', 'firmware', 'cache'] [(('m42', '4.0', 'miss'), 30), (('m84', '3.1', 'hit'), 1)]
```

The first line is what monitoring sees: 46 failures. The second line groups the same failures by cache state: misses are 5 % of the traffic but 70 % of the failures, so this is a clue. The third line groups by three fields and finds the group: 30 of the 46 failures are one combination. The next group has one.

This was possible only because each event kept all its fields.

### 1.3 Wide events and cardinality

A record like this is called a **wide event**: one structured record per request, with every field you might later want to filter or group by (merchant, version, region, cache state, retry count, duration, result). Tens of fields are normal.

**Cardinality** is the number of different values a field can have. `status` has a few values, so its cardinality is low. `merchant` has 500 here. `payment_id` has a new value for every payment, so its cardinality has no upper limit. This word decides which tool can store which data, as §2 shows.

Wide events cost storage, because nothing is thrown away. So you need both: cheap aggregated numbers that watch the system all the time, and detailed events that explain it.

### 1.4 The section in one minute

> 🎯 **"Monitoring is asking questions you prepared in advance — dashboards and alerts for failure modes you anticipated. Observability is whether you can answer questions you *didn't* anticipate, without shipping new code.**
>
> The distinction matters because in a distributed system many incidents are new. You didn't predict 'requests from one specific merchant on one specific terminal firmware version time out when the cache is cold.' **Monitoring tells you the error rate went up. Observability lets you find out why.**
>
> In practice that means high-cardinality, wide events: one structured record per request that carries every dimension you might later want to slice by, and not only pre-aggregated counters that have already thrown the detail away."

---

## 2. The three pillars

### 2.1 One request, three kinds of data

*Telemetry* is the data a system sends about itself. There are three classic kinds, also called signals or pillars. For one slow capture they say:

```text
metric   http_request_duration_seconds_count{route="/payments/{payment_id}/capture",status="504"}  46
log      {"level":"ERROR","event":"payment_failed","payment_id":"p_81","trace_id":"4bf9…","error_code":"acquirer_timeout"}
trace    4bf9…   payments 2,012 ms  →  SELECT 12 ms  →  HTTP POST gateway 1,998 ms
```

| | **Logs** | **Metrics** | **Traces** |
|---|---|---|---|
| What | Discrete events with context | Numbers over time, already aggregated | One request's path across services |
| Cardinality | **High** is fine | **Low** (must be) | High is fine |
| Cost | Grows with traffic | **Cheap**: grows with the number of series, not with traffic | Grows with traffic, so usually sampled |
| Answers | "What happened in this specific case?" | "Is the system healthy? What's the trend?" | "Where did *this* request spend its time?" |
| Typical retention | Days to weeks | Months to years | Days |

They are used in the order metric → trace → log: the metric tells you that something is wrong and since when, a trace shows in which step, and the logs of that step show the details. This works only if they share identifiers.

### 2.2 Logs — structured, always

A log line written as a sentence is readable for one person and useless for a machine:

```python
# ❌ to count failures per merchant you now need a regular expression
logger.info(f"Payment {pid} failed for merchant {mid}: {err}")
```

A **structured log** is a record with named fields, usually one JSON object per line. A log store (for example Loki, Elasticsearch or AWS CloudWatch Logs) can then filter by field. This complete program does it with the standard library:

```python
import json
import logging
import sys
from contextvars import ContextVar
from datetime import datetime, timezone

trace_id: ContextVar[str | None] = ContextVar("trace_id", default=None)
STANDARD = set(vars(logging.makeLogRecord({}))) | {"message", "asctime", "taskName"}
SECRET = {"authorization", "password", "token", "pan", "cvv"}


class JsonFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        event: dict[str, object] = {
            "ts": datetime.fromtimestamp(record.created, timezone.utc).isoformat(timespec="milliseconds"),
            "level": record.levelname,
            "event": record.getMessage(),
            "trace_id": trace_id.get(),
        }
        for key, value in vars(record).items():
            if key not in STANDARD:
                event[key] = "[redacted]" if key.lower() in SECRET else value
        if record.exc_info:
            event["exception"] = self.formatException(record.exc_info)
        return json.dumps(event, default=str)


handler = logging.StreamHandler(sys.stdout)
handler.setFormatter(JsonFormatter())
logging.basicConfig(level=logging.INFO, handlers=[handler])
logger = logging.getLogger("payments")

trace_id.set("4bf92f3577b34da6a3ce929d0e0e4736")      # normally set by middleware, once per request
logger.error("payment_failed", extra={
    "payment_id": "p_81", "merchant_id": "m_42", "error_code": "acquirer_timeout",
    "amount_minor": 4250, "currency": "CHF", "authorization": "Bearer abc",
})
```

Output (one line, wrapped here):

```text
{"ts": "2026-12-22T20:06:35.906+00:00", "level": "ERROR", "event": "payment_failed",
 "trace_id": "4bf92f3577b34da6a3ce929d0e0e4736", "payment_id": "p_81", "merchant_id": "m_42",
 "error_code": "acquirer_timeout", "amount_minor": 4250, "currency": "CHF", "authorization": "[redacted]"}
```

How it works:

- `extra={...}` copies the fields onto the log record. The formatter prints every attribute that a normal record doesn't have.
- The event name `payment_failed` is constant and the variable parts are fields. So "how many `payment_failed` per `error_code`?" is one query.
- `trace_id` is a `ContextVar`: a variable with a separate value for each request, also when many `asyncio` tasks share one thread. Middleware sets it once, and no call site has to pass it.
- `amount_minor` is the amount in the smallest unit: 4250 rappen are CHF 42.50.
- The secret is removed in the formatter, not at the call site.

In real projects **`structlog`** is a popular library for the same job (§3.2 uses it).

**The rules**

- **JSON to stdout.** In a container the platform collects the standard output. A log file inside the container disappears with the container and can fill its disk (`week3_infra/01_docker.md`).
- **A correlation ID on every line.** That is any ID shared by all records of one request. The trace ID is the best choice, because it also leads to the trace.
- **Levels mean something.** ERROR: something failed that a person has to look at. WARNING: unexpected, but the system handled it (a retry succeeded). INFO: normal business events. DEBUG: details, off in production. A declined card is INFO: the system did its job. If every decline is an ERROR, nobody reads errors.
- ⚠️ **Never log** passwords, access tokens or `Authorization` headers, full card numbers (the *PAN*, primary account number) or the CVV code. The card industry's security standard PCI DSS forbids storing a PAN in readable form, and the CVV may not be kept after authorisation at all, not even encrypted. Logs are storage. Personal data beyond what you need is also a problem under data-protection law.
- **Redact at the logger, not at the call site**, because you can't check every call site forever. A list of forbidden names is a safety net with holes: a secret inside a free-text message passes. An allow-list of permitted fields is stricter.
- **Sample the boring lines.** At 1,000 requests per second and 500 bytes per line, one line per request is 1,000 × 500 × 86,400 ≈ 43 GB per day. Keep all failures and, for example, 1 % of the healthy requests.

### 2.3 Metrics: the types, with arithmetic

A **metric** is a number with a name and **labels** (key–value pairs). Each combination of name and label values is one **time series**: a list of (time, value) points.

**Prometheus** is the most used open-source metrics system. Your service keeps the current numbers in memory and shows them as text at `GET /metrics`. Prometheus *scrapes* (fetches) that page every few seconds and stores the values. Its query language is **PromQL**. **Grafana** draws the results.

| Type | Behaviour | Example | How you read it |
|---|---|---|---|
| **Counter** | Only goes up; starts again at 0 when the process restarts | requests, errors | Never the value itself, always its rate |
| **Gauge** | Goes up and down | queue length, connections in use | The value itself, or its maximum |
| **Histogram** | Counts observations into ranges called *buckets* | request duration | Percentiles and shares, calculated on the server |
| **Summary** | Calculates percentiles inside the process | request duration | Only per process: can't be combined |

**Why a counter and not "errors per second"?** Because a counter survives a missed scrape. If one fetch fails, the next value still contains everything that happened in between.

**The rate of a counter.** Prometheus scraped these values every 15 seconds:

```text
time      0 s    15 s    30 s    45 s    60 s
value    1000    1150    1300      30     180
increase       +150    +150     +30    +150     = 480 in 60 s  →  8 per second
                                 ↑ the value fell: the process restarted, so count from 0
```

`rate()` does this calculation, including the restart. (It also extrapolates a little to the edges of the time window, so real results can be fractions like 8.03.) This is also why the order must be `sum(rate(...))` and never `rate(sum(...))`: after the sum, one restarted instance looks like a small dip of the total and the restart correction goes wrong.

### 2.4 Histograms and percentiles

**Percentiles, not averages.** The *p99* is the value that 99 % of the requests don't exceed; the *p50* is the middle value, the median. If 98 requests take 50 ms and 2 take 3 s, the average is 109 ms, which no user experienced; the p99 is 3 s. The reasoning is in `week2_python/08_profiling_performance.md` §5.1. Here is the operational side: how do you get a p99 without storing every duration?

A histogram stores only counters, one per bucket. Bucket boundaries are fixed in the code. The buckets are **cumulative**: the label `le` ("less than or equal") means "how many requests took at most this long". For 1,000 requests:

```text
le (seconds)   0.05   0.1   0.2   0.3   0.5   1.0   2.0   +Inf
requests        400   800   950   980   996  1000  1000   1000
```

Find the p99 by hand:

1. The rank is 0.99 × 1,000 = the 990th fastest request.
2. The bucket `0.3` holds 980 requests, the bucket `0.5` holds 996. So number 990 lies between 0.3 s and 0.5 s.
3. The histogram doesn't know where exactly. Prometheus assumes that the 16 requests in this bucket are spread evenly: 0.3 + (0.5 − 0.3) × (990 − 980) / (996 − 980) = 0.3 + 0.2 × 10/16 = **0.425 s**.

So the answer is *interpolated inside a bucket*. It is only as precise as the bucket is narrow.

**Percentiles don't average.** Two instances of a service: A gets 90 % of the traffic and is fast, B gets 10 % and is slow. This program does the calculation above and compares:

```python
import random
from bisect import bisect_left
from math import inf


def quantile(q: float, bounds: list[float], cumulative: list[int]) -> float:
    """The calculation behind histogram_quantile() for classic buckets."""
    rank = q * cumulative[-1]
    i = next(i for i, c in enumerate(cumulative) if c >= rank)
    if bounds[i] == inf:
        return bounds[i - 1]
    low, below = (bounds[i - 1], cumulative[i - 1]) if i else (0.0, 0)
    return low + (bounds[i] - low) * (rank - below) / (cumulative[i] - below)


def histogram(values: list[float], bounds: list[float]) -> list[int]:
    counts = [0] * len(bounds)
    for v in values:
        counts[bisect_left(bounds, v)] += 1
    return [sum(counts[: i + 1]) for i in range(len(counts))]


def exact(q: float, values: list[float]) -> float:
    return sorted(values)[int(q * len(values)) - 1]


BOUNDS = [0.05, 0.1, 0.2, 0.3, 0.5, 1.0, 2.0, inf]
print("by hand:", quantile(0.99, BOUNDS, [400, 800, 950, 980, 996, 1000, 1000, 1000]))

random.seed(1)
a = [random.uniform(0.02, 0.10) for _ in range(9_000)]       # instance A: 90 % of the traffic, fast
b = [random.uniform(0.40, 0.90) for _ in range(1_000)]       # instance B: 10 % of the traffic, slow
ha, hb = histogram(a, BOUNDS), histogram(b, BOUNDS)
print("p99 of A and of B      ", round(exact(0.99, a), 3), round(exact(0.99, b), 3))
print("average of the two p99s", round((exact(0.99, a) + exact(0.99, b)) / 2, 3))
print("exact fleet p99        ", round(exact(0.99, a + b), 3))
print("from summed buckets    ", round(quantile(0.99, BOUNDS, [x + y for x, y in zip(ha, hb)]), 3))
```

```text
by hand: 0.425
p99 of A and of B       0.099 0.895
average of the two p99s 0.497
exact fleet p99         0.85
from summed buckets     0.935
```

The average of the p99s (0.497 s) describes nothing: it ignores how many requests each instance served and where the slow ones are. The summed buckets give 0.935 s. That is not exact either, because the bucket from 0.5 to 1.0 s is wide, but it is an answer to the right question. Counters can be added; percentiles can't.

Two consequences:

- **Put a bucket boundary exactly on your target.** With buckets at 0.1 and 1 s you can't tell 150 ms from 900 ms. If the target is "under 500 ms", have a boundary at 0.5. Then the *share* of requests under 500 ms is exact, without interpolation.
- **A summary can't be aggregated.** It exports finished percentiles per process, and you have just seen what averaging them does.

**Native histograms** in Prometheus (stable since version 3.8, switched on with the scrape setting `scrape_native_histograms`) avoid hand-picked boundaries: bucket widths grow exponentially, so the relative error stays bounded at every size. *DDSketch*, used by Datadog, follows the same idea.

### 2.5 Reading PromQL from the inside out

The standard query for a fleet-wide p99 per route looks difficult until you read it from the middle:

```promql
histogram_quantile(0.99, sum by (le, route) (rate(http_request_duration_seconds_bucket[5m])))
```

| Step | Expression | Result |
|---|---|---|
| 1 | `http_request_duration_seconds_bucket` | The current value of every bucket counter: one series per instance, route, status and `le` |
| 2 | `…[5m]` | For each series, all samples of the last five minutes |
| 3 | `rate(…)` | For each series, the increase per second. Restarts are handled |
| 4 | `sum by (le, route) (…)` | Adds the series that have the same `le` and `route`. The labels `instance` and `status` disappear |
| 5 | `histogram_quantile(0.99, …)` | For each route, the calculation of §2.4 on the summed buckets |

`le` must survive the sum in step 4, because step 5 needs it to know which number belongs to which bucket. Forgetting it gives an empty result.

Three more queries cover most dashboards:

```promql
# requests per second, per route
sum by (route) (rate(http_request_duration_seconds_count[5m]))

# share of requests that failed with 5xx (0.002 means 0.2 %)
sum(rate(http_request_duration_seconds_count{status=~"5.."}[5m]))
/
sum(rate(http_request_duration_seconds_count[5m]))

# share of requests answered within 500 ms
sum(rate(http_request_duration_seconds_bucket{le="0.5"}[5m]))
/
sum(rate(http_request_duration_seconds_count[5m]))
```

A histogram always comes with two extra series: `_count` (number of observations) and `_sum` (their total). So a separate request counter is often not needed. `{status=~"5.."}` filters by a regular expression: a 5 and any two characters.

How long should the window in `[5m]` be? At least four times the scrape interval, so that a missed scrape still leaves enough points. A longer window is smoother but reacts later.

### 2.6 Metrics — and the cardinality trap

The definitions, with the real client library `prometheus_client`:

```python
from prometheus_client import Counter, Histogram

LATENCY = Histogram(
    "http_request_duration_seconds",
    "Time to answer an HTTP request",
    ["method", "route", "status"],
    buckets=(0.05, 0.1, 0.2, 0.3, 0.5, 1.0, 2.0, 5.0),
)
DECLINES = Counter("payment_declines_total", "Declined captures", ["acquirer", "reason"])

LATENCY.labels("POST", "/payments/{payment_id}/capture", "200").observe(0.087)
DECLINES.labels("acq-north", "insufficient_funds").inc()
```

`observe()` adds one duration to its bucket. `inc()` adds one to the counter. The text in second place is the description shown on `/metrics`.

Now count the series. A classic histogram with 8 boundaries exports 11 series per label combination: 8 buckets, `+Inf`, `_sum` and `_count`.

```text
20 routes × 2 methods × 5 statuses × 10 instances        =       2,000 combinations
2,000 × 11                                               =      22,000 series        fine

add the label merchant_id with 5,000 merchants
22,000 × 5,000                                           = 110,000,000 series        Prometheus is dead
```

(The second number is the worst case. Series exist only for combinations that occurred, but every one that occurred stays.) Prometheus keeps an index entry and recent samples in memory for each active series. A few kilobytes per series is a common rule of thumb, so one million series need several gigabytes, and 110 million need more than any normal server has.

> ⚠️ **The cardinality trap:** "**Every unique combination of label values creates a separate time series.** Putting `user_id` or `payment_id` in a Prometheus label means millions of series, and you've turned your metrics backend into a very expensive, very slow log store. This takes monitoring systems down.
>
> **The rule: labels are for low-cardinality dimensions** — method, route *template* (not the path with IDs in it), status, region. **High-cardinality identifiers belong in logs and traces, which are built for it.** That's the actual reason the three pillars are separate things."

Watch for the hidden versions: the raw URL path (`/payments/p_81/capture` instead of the template), error *messages* as labels, and 404 requests from scanners that invent a new path each time. To notice the problem, watch the number of active series, `prometheus_tsdb_head_series`. To find the guilty metric:

```promql
topk(10, count by (__name__) ({__name__=~".+"}))
```

`__name__` is the internal label that holds the metric name, `count by` counts the series per name, and `topk` keeps the ten largest. The query touches every series, so don't put it on a dashboard. The fix is to remove the label in the code; as a first aid, Prometheus can drop it while scraping (`metric_relabel_configs`).

**When you want one number per merchant anyway:** a label for the 20 largest merchants and `other` for the rest, or a query over the logs.

### 2.7 Traces

A **trace** is the record of one request through all services. It consists of **spans**. A span is one unit of work with a name, a start, a duration, *attributes* (key–value pairs) and a status. Every span except the first knows its parent, so together they form a tree:

```text
trace_id: abc123                          0 ms                                       120 ms
└── [span] api-gateway            120 ms  |==========================================|
    └── [span] payment-service     95 ms     |=================================|
        ├── [span] db.query        12 ms      |===|
        ├── [span] acquirer.http   70 ms           |=======================|   ← the actual cost
        └── [span] outbox.insert    3 ms                                    |=|
```

Read it in three steps:

1. **Follow the longest child** from the top down: gateway → payment service → acquirer. This path decides the total time.
2. **Look at the gaps.** The children of `payment-service` add up to 85 ms, the span itself takes 95 ms. The missing 10 ms are its own code or uninstrumented waiting, for example for a database connection. A *large* gap is itself a finding.
3. **Look at the shape.** Many short spans in a row are an N+1 problem (one query per row). Spans that overlap ran in parallel.

This picture is called a *waterfall* or timeline. (A *flame graph* is a similar drawing, but it comes from a profiler and shows functions.)

### 2.8 How the trace crosses the network: context propagation

How does the gateway know that its work belongs to the trace of `payments`? The caller tells it, in an HTTP header. This is **context propagation**. The header is `traceparent`, standardised by the W3C:

```text
traceparent: 00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01
             │  │                                │                └ flags: 01 = this trace is recorded
             │  │                                └ ID of the calling span = the parent of the next one
             │  └ trace ID, the same in every service (16 bytes as hex)
             └ version
```

A miniature tracer shows the whole mechanism. Both "services" run in one process here, but they share nothing except the headers:

```python
import secrets
import time
from collections.abc import Iterator
from contextlib import contextmanager
from contextvars import ContextVar
from dataclasses import dataclass, field


@dataclass
class Span:
    service: str
    name: str
    trace_id: str
    parent_id: str | None
    span_id: str = field(default_factory=lambda: secrets.token_hex(8))
    start: float = field(default_factory=time.perf_counter)
    ms: float = 0.0


current: ContextVar[Span | None] = ContextVar("current", default=None)
finished: list[Span] = []                               # plays the role of the tracing backend


@contextmanager
def span(service: str, name: str, traceparent: str | None = None) -> Iterator[Span]:
    parent = current.get()
    if traceparent:                                     # the parent lives in another process
        _version, trace_id, parent_id, _flags = traceparent.split("-")
    elif parent:                                        # the parent is in this process
        trace_id, parent_id = parent.trace_id, parent.span_id
    else:                                               # nobody above us: start a new trace
        trace_id, parent_id = secrets.token_hex(16), None
    s = Span(service, name, trace_id, parent_id)
    token = current.set(s)
    try:
        yield s
    finally:
        s.ms = (time.perf_counter() - s.start) * 1000
        current.reset(token)
        finished.append(s)


def inject() -> dict[str, str]:
    s = current.get()
    return {"traceparent": f"00-{s.trace_id}-{s.span_id}-01"} if s else {}


def acquirer_gateway(headers: dict[str, str]) -> None:
    current.set(None)                                   # another process knows nothing about ours
    with span("gateway", "POST /captures", headers.get("traceparent")):
        time.sleep(0.070)


def payments_api() -> None:
    with span("payments", "POST /payments/{id}/capture"):
        with span("payments", "SELECT payment"):
            time.sleep(0.012)
        with span("payments", "HTTP POST gateway") as client:
            acquirer_gateway(inject())
            current.set(client)                         # back in our own process


def show(parent_id: str | None = None, depth: int = 0) -> None:
    for s in sorted((s for s in finished if s.parent_id == parent_id), key=lambda s: s.start):
        print(f"{'  ' * depth}{s.service:<9}{s.name:<{34 - 2 * depth}}{s.ms:5.0f} ms")
        show(s.span_id, depth + 1)


payments_api()
print("distinct trace ids:", len({s.trace_id for s in finished}))
show()
```

```text
distinct trace ids: 1
payments POST /payments/{id}/capture          88 ms
  payments SELECT payment                     13 ms
  payments HTTP POST gateway                  75 ms
    gateway  POST /captures                   75 ms
```

Follow the IDs. Inside one process the parent comes from the `ContextVar`. Across the network it comes from the header. The backend receives four separate spans, from different services and in any order, and builds the tree from `trace_id` and `parent_id`. Remove the header (`acquirer_gateway({})`) and you get two trace IDs: the trace is *broken*. A broken trace in production nearly always means that something between the services dropped the header: a proxy, an uninstrumented HTTP client, a thread that didn't receive the context, or a message queue.

### 2.9 Sampling: which traces to keep

Tracing every request of a busy system costs a lot of network and storage. So you keep a part.

**Head-based sampling** decides at the *start* of the trace, for example "keep 1 %", and sends the decision along in the flags of `traceparent`. It is cheap. But suppose 10 of 100,000 requests fail. With 1 %, you expect to keep 0.1 of those 10 failed traces, so most likely none.

**Tail-based sampling** decides at the *end*. A central process holds all spans of a trace in memory for some seconds, looks at the result and then decides: keep everything that failed or was slow, and 1 % of the rest.

> "With head sampling at 1 % you throw away 99 % of traces before you know which were interesting. Tail-based sampling buffers the trace and decides after. **You want the traces of the requests that went wrong, and those are exactly the rare ones.**"

The price: every span must first travel to the sampling process; it needs memory (new traces per second × waiting time × size of a trace); and all spans of one trace must reach the *same* instance, so several instances need a router in front that distributes by trace ID. Very long traces may be decided before their last span arrives.

### 2.10 Which identifier answers which question

One payment can be three network attempts, five spans and two events. Use a separate ID for each idea instead of overloading one:

| Identifier | Identifies | Lets you |
|---|---|---|
| Request ID | One inbound request | Find its log lines |
| Trace ID / span ID | The call chain across services / one step in it | See where the time went |
| **Operation ID** (often the idempotency key) | **One logical business operation, across all its retries** | See that three attempts were *one* payment |
| Event ID | One emitted event | Check delivery and deduplication |
| Aggregate ID (`payment_id`) | The domain entity | Read its whole history |

An *idempotency key* is an ID that the client creates once per operation and repeats on every retry, so that the server performs the operation only once.

```text
trace_id=…  operation_id=…  payment_id=…  attempt=3
provider=acquirer  outcome=timeout  retryable=true  elapsed_ms=1200
```

The operation ID is the one teams forget. Without it, a retry looks like a second payment.

### 2.11 The section in one minute

- **Logs**: one JSON object per line to stdout, constant event name, fields, trace ID on every line, redaction in the logger.
- **Metrics**: counters (read with `rate`), gauges, histograms. Low-cardinality labels only: series = product of the label values.
- **Percentiles** come from histogram buckets that are summed first. Never average percentiles. The precision is the bucket width, so put a boundary on the target.
- **Traces**: a tree of spans, connected across services by the `traceparent` header. Tail sampling keeps the failed and slow ones.
- Metric says *that*, trace says *where*, log says *why*. The shared trace ID connects them.

---

## 3. OpenTelemetry

### 3.1 The problem it solves, and its parts

For a long time, every monitoring vendor had its own library. Changing the vendor meant changing the instrumentation in every service. **OpenTelemetry** (OTel) is the vendor-neutral standard for producing and transporting traces, metrics and logs. *Instrumentation* is the code that creates telemetry. OTel separates it from the *backend* that stores and shows the data (Jaeger, Grafana Tempo, Datadog, Honeycomb).

| Part | What it does |
|---|---|
| **API** | The functions your code calls: `get_tracer`, `start_as_current_span`. Without an SDK they do nothing, so a library can use them safely |
| **SDK** | The implementation: creates spans, applies head sampling, batches and exports |
| **Instrumentation libraries** | Create spans for FastAPI, httpx, SQLAlchemy, psycopg, without changes in your handlers |
| **OTLP** (OpenTelemetry Protocol) | The wire format. Port 4317 for gRPC, 4318 for HTTP |
| **Collector** | A separate process that receives, processes and forwards telemetry |

In Python, traces and metrics are stable, while the logs part is still marked as in development in the official documentation (December 2026). So this chapter uses OTel for traces, `prometheus_client` for metrics and `structlog` for logs, joined by the trace ID. That is a common combination. OTel can also produce the metrics.

### 3.2 A complete instrumented service

Three files. You will run them in the lab (§6). The first configures telemetry and is shared by both services.

```python
# telemetry.py
import structlog
from fastapi import FastAPI
from opentelemetry import trace
from opentelemetry.exporter.otlp.proto.http.trace_exporter import OTLPSpanExporter
from opentelemetry.instrumentation.fastapi import FastAPIInstrumentor
from opentelemetry.instrumentation.httpx import HTTPXClientInstrumentor
from opentelemetry.sdk.resources import Resource
from opentelemetry.sdk.trace import TracerProvider
from opentelemetry.sdk.trace.export import BatchSpanProcessor
from structlog.typing import EventDict, WrappedLogger

SECRET = {"authorization", "password", "token", "pan", "cvv"}


def add_trace_ids(_logger: WrappedLogger, _method: str, event: EventDict) -> EventDict:
    context = trace.get_current_span().get_span_context()
    if context.is_valid:
        event["trace_id"] = trace.format_trace_id(context.trace_id)
        event["span_id"] = trace.format_span_id(context.span_id)
    return event


def redact(_logger: WrappedLogger, _method: str, event: EventDict) -> EventDict:
    return {k: "[redacted]" if k.lower() in SECRET else v for k, v in event.items()}


def configure(service_name: str, app: FastAPI) -> None:
    provider = TracerProvider(resource=Resource.create({"service.name": service_name}))
    provider.add_span_processor(BatchSpanProcessor(OTLPSpanExporter()))
    trace.set_tracer_provider(provider)
    FastAPIInstrumentor.instrument_app(app, excluded_urls="metrics", exclude_spans=["send", "receive"])
    HTTPXClientInstrumentor().instrument()
    structlog.configure(processors=[
        structlog.processors.add_log_level,
        structlog.processors.TimeStamper(fmt="iso"),
        add_trace_ids,
        redact,
        structlog.processors.JSONRenderer(),
    ])
```

- The `Resource` describes who sends the data. `service.name` is the most important attribute: backends group by it.
- `BatchSpanProcessor` collects finished spans in memory and sends them from a background thread, so requests don't wait for the export. If the process is killed, spans that were not sent yet are lost.
- `OTLPSpanExporter()` sends to `http://localhost:4318/v1/traces` by default. The environment variable `OTEL_EXPORTER_OTLP_ENDPOINT` changes the address.
- `FastAPIInstrumentor` creates a server span per request and reads an incoming `traceparent`. `exclude_spans` removes the small internal spans for each piece of the request and response (ASGI messages, the format in which Uvicorn talks to FastAPI). `HTTPXClientInstrumentor` creates a client span per outgoing call and writes `traceparent`. This pair is the `inject()` and the header parsing of §2.8.
- `structlog` passes each event, a dictionary, through a list of functions called *processors*. The last one prints JSON.

```python
# payments.py
import time
from collections.abc import Awaitable, Callable

import httpx
import structlog
from fastapi import FastAPI, HTTPException, Request, Response
from opentelemetry import trace
from prometheus_client import CONTENT_TYPE_LATEST, Histogram, generate_latest

from telemetry import configure

app = FastAPI()
configure("payments", app)
log = structlog.get_logger()
tracer = trace.get_tracer(__name__)
gateway = httpx.AsyncClient(base_url="http://localhost:8001", timeout=2.0)

LATENCY = Histogram(
    "http_request_duration_seconds",
    "Time to answer an HTTP request",
    ["method", "route", "status"],
    buckets=(0.05, 0.1, 0.2, 0.3, 0.5, 1.0, 2.0, 5.0),
)


@app.middleware("http")
async def measure(request: Request, call_next: Callable[[Request], Awaitable[Response]]) -> Response:
    start, status = time.perf_counter(), 500            # 500 stays if the handler raises
    try:
        response = await call_next(request)
        status = response.status_code
        return response
    finally:
        route = request.scope.get("route")              # the template, never the raw path
        path = route.path if route else "unmatched"
        LATENCY.labels(request.method, path, str(status)).observe(time.perf_counter() - start)


@app.get("/metrics")
def metrics() -> Response:
    return Response(generate_latest(), media_type=CONTENT_TYPE_LATEST)


@app.post("/payments/{payment_id}/capture")
async def capture(payment_id: str, merchant_id: str = "m_1") -> dict[str, str]:
    with tracer.start_as_current_span("capture_payment") as span:
        span.set_attribute("payment.id", payment_id)    # high cardinality is fine here
        span.set_attribute("merchant.id", merchant_id)
        try:
            answer = await gateway.post("/captures", json={"payment_id": payment_id})
        except httpx.TimeoutException as exc:
            log.error("capture_outcome_unknown", payment_id=payment_id, merchant_id=merchant_id)
            raise HTTPException(504, "gateway timeout") from exc
        outcome = "declined" if answer.status_code == 402 else "captured" if answer.is_success else "failed"
        span.set_attribute("payment.outcome", outcome)
    log.info("capture_finished", payment_id=payment_id, merchant_id=merchant_id, outcome=outcome)
    if outcome != "captured":
        raise HTTPException(402 if outcome == "declined" else 502, outcome)
    return {"payment_id": payment_id, "status": outcome}
```

```python
# gateway.py
import asyncio
import os
import random

import structlog
from fastapi import FastAPI, HTTPException

from telemetry import configure

app = FastAPI()
configure("gateway", app)
log = structlog.get_logger()
DELAY = float(os.getenv("DELAY_MS", "20")) / 1000
FAIL_RATE = float(os.getenv("FAIL_RATE", "0"))


@app.post("/captures")
async def captures(body: dict[str, str]) -> dict[str, str]:
    await asyncio.sleep(DELAY)
    if random.random() < FAIL_RATE:
        log.error("acquirer_unavailable", payment_id=body["payment_id"])
        raise HTTPException(503, "acquirer unavailable")
    return {"result": "approved"}
```

**Automatic and manual spans.** The libraries give you the server span and the client span for free. They know HTTP, not payments. So you add *manual* spans around business operations, with attributes such as `payment.id`. Don't wrap every function: a trace with 500 spans is hard to read.

**What is an error?** `start_as_current_span` already records an exception that leaves the block and sets the span status to ERROR. You don't need to do it again by hand. And decide consciously: a *declined* card is a correct result, so here it is an attribute, not an error. If you mark declines as errors, your error rate measures your customers' bank accounts.

**One process or several?** `prometheus_client` keeps its numbers in the memory of one process. With four Uvicorn workers behind one port, each scrape reaches a random worker, and the counters seem to jump. Run one worker per container, or use the library's multiprocess mode (a shared directory set with `PROMETHEUS_MULTIPROC_DIR`).

`opentelemetry-instrument uvicorn payments:app` is the zero-code alternative: a wrapper command that finds the installed instrumentation libraries and configures the SDK from environment variables. Good for a start; explicit code is easier to control and test.

### 3.3 Queues: carry the context yourself

HTTP instrumentation can't help when the work goes through a queue or an outbox table. (An *outbox* is a table in which you store events in the same transaction as the data, and a separate process publishes them.) Write the context into the message and read it on the other side:

```python
from opentelemetry import propagate, trace

tracer = trace.get_tracer(__name__)


def headers_for_message() -> dict[str, str]:
    headers: dict[str, str] = {}
    propagate.inject(headers)                       # writes the traceparent of the current span
    return headers                                  # store it with the message or in the outbox row


def consume(headers: dict[str, str], body: bytes) -> None:
    context = propagate.extract(headers)            # the parent span from the other process
    with tracer.start_as_current_span("process payment.captured", context=context):
        ...                                         # handle the message
```

Instrumentation packages exist for several message clients (pika, aio-pika, Celery, kafka-python). An outbox of your own always needs this code.

### 3.4 The Collector

The **Collector** is the part people miss: a separate process between your services and the backend. This configuration receives OTLP, deletes a sensitive attribute, does tail sampling and forwards to Jaeger, an open-source trace store with a web interface:

```yaml
# collector.yaml
receivers:
  otlp:
    protocols:
      http:
        endpoint: 0.0.0.0:4318

processors:
  attributes/scrub:
    actions:
      - key: http.request.header.authorization
        action: delete
  tail_sampling:
    decision_wait: 10s
    policies:
      - name: keep-errors
        type: status_code
        status_code: {status_codes: [ERROR]}
      - name: keep-slow
        type: latency
        latency: {threshold_ms: 500}
      - name: some-of-the-rest
        type: probabilistic
        probabilistic: {sampling_percentage: 10}
  batch: {}

exporters:
  otlp_grpc:                      # called "otlp" in older Collector versions
    endpoint: jaeger:4317
    tls: {insecure: true}         # plain text, only inside the lab network

service:
  pipelines:
    traces:
      receivers: [otlp]
      processors: [attributes/scrub, tail_sampling, batch]
      exporters: [otlp_grpc]
```

Read it from the bottom: the *pipeline* connects the named blocks in order. A trace waits 10 seconds (`decision_wait`) and is kept if *any* of the three policies says yes. `tail_sampling` is part of the *contrib* distribution of the Collector, not of the small core one.

*"Putting the Collector in the path means you can change backends, scrub personal data and do tail sampling without touching or redeploying any application."* The cost: one more thing to run and monitor. If it is down, the SDK retries for a short time and then drops data. Telemetry must never block a payment.

### 3.5 The section in one minute

OTel decouples instrumentation from the backend: one API and SDK, one protocol (OTLP), automatic spans for the framework, HTTP client and database, manual spans for business operations. HTTP propagation is automatic; for queues and the outbox you inject and extract the context yourself. The Collector receives, scrubs, samples and exports in one central place.

---

## 4. What to measure — the standard frameworks

A service can export a thousand metrics. When you are paged at night you need the ten that matter. Three checklists answer "which ones?".

### 4.1 RED (services)

**R**ate · **E**rrors · **D**uration. *"For any request-driven service, these three answer 'is it healthy.'"* For `payments`: captures per second, share of 5xx answers, p50 and p99 of the duration. The histogram of §3.2 delivers all three.

A queue worker has no requests, but the idea carries over: messages processed per second, share of failures, processing time, plus the **age of the oldest message**, which says how far behind it is.

### 4.2 USE (resources)

**U**tilisation · **S**aturation · **E**rrors, for each resource: CPU, memory, disk, connection pool.

- *Utilisation* is the share of the resource that is busy: 15 of 20 database connections in use = 75 %.
- *Saturation* is work that has to wait because the resource is full: 40 requests waiting for a connection.
- *Errors* are failures of the resource: connection timeouts.

*"**Saturation is the leading indicator** — a queue that's growing tells you about a problem before anything returns an error."* The average utilisation can hide it: a pool that is 100 % busy for 6 seconds and then idle for 54 shows 10 % per minute, although requests were waiting.

### 4.3 Four Golden Signals (Google SRE)

Latency · Traffic · Errors · **Saturation**. *"Effectively RED plus saturation."* The name comes from Google's book on *site reliability engineering* (SRE), the discipline of running systems with engineering methods and explicit reliability targets.

> **Have a specific point:** "**Measure the latency of errors separately from successes.** Errors that fail fast pull your latency percentiles *down* and make things look better as they get worse."

With numbers: 1,000 requests, of which 20 take 2 s and 980 take 100 ms, have a p99 of 2 s. Now the database refuses connections and half of all requests fail in 1 ms, including half of the slow ones. Of 1,000 requests, 10 are slow. The p99 falls from 2 s to about 100 ms while half of the users see errors. That is why the histogram has the label `status`.

### 4.4 From symptom to hypothesis: "the API went from 100 ms to 5 seconds"

The reflex to avoid is optimising Python functions. Ask first: **which resource or dependency is responsible for the latency?** Each hypothesis is a concept from `foundations/01_how_computers_run_programs.md` with something you can measure:

| Hypothesis | Underlying concept | What to look at |
|---|---|---|
| Excessive CPU work | Instruction execution, scheduling | CPU utilisation, a sampling profile (`py-spy top --pid <pid>` shows which functions run now) |
| Slow database reads | Storage hierarchy, query plans | Query timings, `EXPLAIN (ANALYZE, BUFFERS)`: runs the query and shows time and pages per step |
| Swapping | Virtual memory, working set | Columns `si`/`so` of `vmstat 1`: memory moved from and to disk. Not zero for long = trouble |
| Lock contention | Threads, transactions | Waiting threads; sessions with `wait_event_type = 'Lock'` in `pg_stat_activity` |
| Exhausted connections | File descriptors, pools | Open descriptors, pool usage and wait time |
| A slow remote service | Network latency, I/O | Traces of the dependency, timeout counts |
| Too many context switches | Scheduler overhead | Thread count, `cswch/s` in `pidstat -w 1` |

Then let the evidence narrow it:

- **CPU low, requests slow** → the workers are *waiting*: on I/O, a lock or a pool.
- **CPU high** → is it useful work, garbage collection, or something else? Profile before guessing.
- **The machine is swapping** → adding concurrency makes it worse, not better.
- **Queries blocked on row locks** → more application workers mean more contention.

> 🎯 **Say this:** "I don't start by making code faster, I start by finding the constraint. Low CPU with high latency tells me we're waiting on something, so I look at traces and pool wait times before I touch a function."

---

## 5. ⚠️ SLI, SLO, error budget — the seniority vocabulary

### 5.1 The problem: "is this bad enough to wake somebody?"

0.2 % of the captures failed in the last ten minutes. Is that an incident, a ticket or normal life? Without an agreed target the answer depends on who is on call. Four terms solve this:

| Term | Definition |
|---|---|
| **SLI** — service level indicator | A **measurement**: "proportion of captures answered correctly within 500 ms" |
| **SLO** — service level objective | A **target** for it: "99.9 % over 30 days" |
| **SLA** — service level agreement | A **contract** with the customer, with penalties. Should be looser than the SLO, so that you notice before it costs money |
| **Error budget** | **1 − SLO**: what may fail. At 99.9 %, 0.1 % of the requests |

### 5.2 Choosing the SLI

An SLI is a fraction: **good events ÷ valid events**. For the capture endpoint:

- *Valid*: all capture requests. (Leave out load tests and health checks.)
- *Good*: the status is not 5xx **and** the answer came within 500 ms.
- A decline (402) counts as good: the system worked. A 4xx caused by the client is usually good too, but watch for a sudden rise, because your own release may have broken the client contract.

The trap is choosing SLIs that don't reflect user experience. "CPU under 80 %" is not an SLI, because no user cares. Measure as close to the user as you can: the load balancer sees failures that a crashed application can no longer report.

In PromQL, with the histogram of §3.2:

```promql
sum(rate(http_request_duration_seconds_bucket{route="/payments/{payment_id}/capture", status!~"5..", le="0.5"}[30d]))
/
sum(rate(http_request_duration_seconds_count{route="/payments/{payment_id}/capture"}[30d]))
```

The numerator counts requests that were not 5xx (`!~` means "doesn't match") and took at most 0.5 s. This works only because 0.5 is a bucket boundary.

**Which target?** Start from what the service achieves today and from what users notice. Remember the dependencies: if every capture needs the gateway and the database, and each is available 99.95 % of the time independently, then both work 0.9995 × 0.9995 = 99.90 % of the time. The whole budget is gone before your own code makes a mistake.

### 5.3 The error budget, in numbers

| SLO | Budget | Total outage per 30 days | Failed requests, at 100 captures/s |
|---|---|---|---|
| 99 % | 1 % | 7.2 hours | 2,592,000 |
| 99.9 % | 0.1 % | **43.2 minutes** | 259,200 |
| 99.95 % | 0.05 % | 21.6 minutes | 129,600 |
| 99.99 % | 0.01 % | 4.3 minutes | 25,920 |

The arithmetic: 30 days × 1,440 minutes × 0.001 = 43.2 minutes. The requests: 100 × 86,400 × 30 = 259.2 million per month, × 0.001 = 259,200. Teams also use 28 days, because every window then has the same number of weekends (40.3 minutes at 99.9 %).

Look at 99.99 %: in 4.3 minutes a person wakes up, but doesn't fix anything. Such a target needs automatic failover.

> 🎯 "The error budget is the concept that changes behaviour, and it's why this vocabulary is worth having.
>
> An SLO of 99.9 % means you're **allowed** to fail 0.1 %, roughly 43 minutes a month. That's not a failure, it's a budget. **And it converts an unwinnable argument into an arithmetic one.**
>
> The recurring conflict between product wanting to ship and engineering wanting stability has no principled resolution when it's opinion versus opinion. With an error budget it does: **budget remaining, ship freely and take risks; budget exhausted, feature work stops and reliability work starts until it recovers.** Both sides agreed to the number in advance, so nobody is arguing about whose instinct is right.
>
> The other half is that **it stops you over-investing in reliability.** If you've burned only 5 % of your budget, you're probably being too cautious. **100 % is the wrong target**: each additional nine costs much more than the last one, and your users can't tell 99.999 % from 100 %, because their own phone and network fail more often than that."

An honest limit: in payments, some errors have no budget. A double charge or a wrong ledger balance is not "0.1 % acceptable". Error budgets are for availability and latency; correctness is checked by constraints and reconciliation.

### 5.4 Alert on symptoms, not causes

> "**'Error rate above the SLO' should page; 'CPU at 90 %' should not**, because CPU at 90 % while serving traffic fine is not a problem. Every page must be **actionable and urgent** — if the responder's only move is to acknowledge it, it shouldn't be a page. **Alert fatigue is a real outage risk**: a team that gets twenty pages a night stops reading them, and the twenty-first is the real one."

A *page* wakes a person. A *ticket* waits for working hours. Causes such as CPU, pool usage or queue length belong on the dashboard you open *after* the page. Exception: a cause that will certainly hurt soon and leaves time to act, for example "the disk is full in 4 hours".

Every alert links to a **runbook**: a short page that says what the alert means, where to look first and how to reduce the damage.

### 5.5 Burn rate, calculated

A simple rule such as "page if the error rate is above 0.1 % for 10 minutes" is too nervous. Ten minutes at 0.1 % use only 10 / 43,200 = 0.02 % of the monthly budget. You want to be paged when a *relevant part of the budget* disappears quickly.

**Burn rate = observed error rate ÷ error rate the SLO allows.** With 99.9 % the allowed rate is 0.1 %:

| Observed error rate | Burn rate | The 30-day budget lasts |
|---|---|---|
| 0.1 % | 1 | 30 days |
| 0.6 % | 6 | 5 days |
| 1.44 % | 14.4 | 2 days and 2 hours |
| 100 % | 1,000 | 43 minutes |

The number 14.4 looks strange but has a simple origin. Somebody decided: "page if 2 % of the monthly budget is gone within one hour". A month has 720 hours, so spending 2 % in one hour is 0.02 × 720 = **14.4** times faster than allowed. The usual starting values, from Google's *Site Reliability Workbook*:

| Budget used | in | Burn rate | Short window | Reaction |
|---|---|---|---|---|
| 2 % | 1 hour | 14.4 | 5 minutes | Page |
| 5 % | 6 hours | 0.05 × 720 / 6 = 6 | 30 minutes | Page |
| 10 % | 3 days | 0.10 × 720 / 72 = 1 | 6 hours | Ticket |

**Why two windows?** The long window proves that the damage is relevant. But its average stays high for up to an hour after the problem is solved. The short window (1/12 of the long one) proves that the problem is *still happening*, so the alert stops soon after the repair. Both must be above the threshold.

**How fast does it fire?** In a total outage, the one-hour average reaches 1.44 % after 0.0144 × 60 = 0.86 minutes, about 52 seconds. With 10 % errors it takes 8.6 minutes. Large damage pages fast, small damage slowly. A fixed threshold can't do that.

**When it doesn't fit:** a service with 10 requests per hour. One failure is an error rate of 10 %, a burn rate of 100, and pages somebody. For low traffic, use longer windows, combine several services, or send artificial test requests.

### 5.6 The alert as a Prometheus rule

```yaml
# rules.yaml
groups:
  - name: capture-slo
    interval: 30s
    rules:
      - record: capture:bad:ratio_rate5m
        expr: |
          1 - sum(rate(http_request_duration_seconds_bucket{route="/payments/{payment_id}/capture", status!~"5..", le="0.5"}[5m]))
            / sum(rate(http_request_duration_seconds_count{route="/payments/{payment_id}/capture"}[5m]))
      - record: capture:bad:ratio_rate1h
        expr: |
          1 - sum(rate(http_request_duration_seconds_bucket{route="/payments/{payment_id}/capture", status!~"5..", le="0.5"}[1h]))
            / sum(rate(http_request_duration_seconds_count{route="/payments/{payment_id}/capture"}[1h]))
      - alert: CaptureBudgetBurnFast
        expr: |
          capture:bad:ratio_rate1h > 14.4 * 0.001
          and
          capture:bad:ratio_rate5m > 14.4 * 0.001
        labels:
          severity: page
        annotations:
          summary: "Captures burn the 30-day error budget at more than 14.4 times the allowed speed"
          runbook: "https://wiki.example.com/runbooks/capture-budget-burn"
```

- `record` is a *recording rule*: Prometheus calculates the expression every 30 seconds and stores the result under a new name. Dashboards and alerts then read one cheap series. The colons in the name are the convention for calculated series.
- `alert` fires while its expression returns a result. Prometheus sends it to the **Alertmanager**, a separate program that groups alerts, silences them and calls the pager or chat, depending on `severity`.
- The 6-hour and 3-day rules have the same form with other windows and factors.
- ⚠️ If the service sends *no data*, the expression returns nothing, and nothing means "no alert". So every service also needs an alert on `up == 0`. Prometheus sets `up` to 0 when a scrape fails. If the target disappears completely, use `absent(up{job="payments"})`.

### 5.7 One incident, from the alert to the cause

An invented incident with realistic numbers. `payments` handles 100 captures per second with a total of 20 database connections. A capture normally holds a connection for 50 ms.

**02:05.** The acquirer "north", which gets 10 % of the captures, starts to answer in 6 seconds instead of 40 ms.

**02:07. The page.** `CaptureBudgetBurnFast`. The runbook links to the RED dashboard: about 69 % of the captures fail with 503 and the others take 5 seconds or more, on all instances. For the SLI, practically every capture is bad. Traffic is normal, so it isn't a traffic peak.

**02:09. Is it everywhere?** Split the metric by its labels:

```promql
sum by (route, status) (rate(http_request_duration_seconds_count{status=~"5.."}[5m]))
```

Only the capture route fails. The deployment marker on the dashboard (a vertical line drawn at each release) shows nothing in the last 24 hours. The USE panel shows: CPU 8 %, database CPU 5 %, **connection pool 20 of 20 in use, about 500 requests waiting**. Low CPU and high latency: the service is waiting (§4.4).

**02:11. Where? Traces.** The filter "service = payments, status = error" shows many like this:

```text
POST /payments/{payment_id}/capture                    5,004 ms   ERROR   acquirer=south
└── pool.acquire                                       5,000 ms   ERROR   PoolTimeout
```

This request belongs to a healthy acquirer and never got a connection. So it is a victim. Who holds the connections? Filter for *slow* and successful traces:

```text
POST /payments/{payment_id}/capture                   10,930 ms           acquirer=north
├── pool.acquire                                       4,870 ms   ← waited like everybody else
└── db.transaction                                     6,050 ms
    ├── SELECT … FOR UPDATE                                5 ms
    ├── HTTP POST gateway                              6,010 ms   ← slow, and inside the transaction
    └── UPDATE payments                                    6 ms
```

**02:14. Why? Logs** of the gateway for this `trace_id`: `{"event": "acquirer_slow", "acquirer": "north", "elapsed_ms": 6004}`. Grouping the event by `acquirer` shows only `north`.

**The arithmetic confirms it.** Little's law (`tooling/11_scalability.md` §2) says: items in progress = arrival rate × time each one stays.

```text
normal      100/s × 0.050 s                                = 5 connections in use, of 20
now         average holding time 0.9 × 0.05 + 0.1 × 6      = 0.645 s
possible    20 connections / 0.645 s                       = 31 captures per second, of 100  →  69 % fail
```

The other 31 % succeed only after waiting nearly 5 seconds in the queue. 100 arrivals per second × 5 s of waiting = the 500 waiting requests on the dashboard. One slow dependency with 10 % of the traffic takes down the whole service.

**02:23. Mitigation first.** A feature flag switches acquirer `north` off. Its merchants get an honest "try again later", and everybody else works again. The error rate falls within a minute, and the alert resolves about five minutes later, when the short window is clean.

**The damage.** 18 minutes in which practically no capture was good: 18 / 43.2 = 42 % of the monthly budget.

**Afterwards: the causes, not the culprit.** (1) The remote call moves out of the transaction, so no connection is held while waiting. (2) The gateway client gets a 2 s timeout, a circuit breaker and a limit per acquirer (`tooling/11_scalability.md` §6b). (3) "Waiting for a pool connection" becomes a metric. (4) The captures that timed out have an *unknown* outcome and must be reconciled with the acquirer.

Notice the order: symptom (metric) → scope (labels) → place (trace) → reason (log) → check with arithmetic → mitigate → fix. If you can mitigate earlier, do it earlier: a rollback or a flag comes before full understanding.

### 5.8 The section in one minute

- **SLI** = good ÷ valid events, something a user notices. **SLO** = the target. **SLA** = the contract, looser. **Error budget** = 1 − SLO; 99.9 % over 30 days = 43.2 minutes.
- Budget left: ship. Budget gone: reliability work. The number was agreed in advance.
- Page on symptoms that are urgent and actionable. Causes go to dashboards.
- **Burn rate** = observed ÷ allowed error rate. At 99.9 %, 1.44 % errors are a burn rate of 14.4: the budget lasts about 2 days, and one hour uses 2 % of it.
- The common recipe: **page** above 14.4 over one hour *and* 5 minutes, page above 6 over 6 hours *and* 30 minutes, **ticket** at 1 over 3 days *and* 6 hours.

The hub's error-budget calculator lets you play with the numbers.

---

## 6. Lab

**Goal:** see one request in all three signals, break the service, and find the cause with telemetry only. About 2.5 hours. You need Docker and `uv`. The practice drills D9.4 and D9.5 in `practice/U09_operations.md` go further.

### 6.1 Setup

```bash
mkdir obs-lab && cd obs-lab
uv init --bare --python 3.13
uv add fastapi uvicorn httpx prometheus-client structlog \
       opentelemetry-sdk opentelemetry-exporter-otlp-proto-http \
       opentelemetry-instrumentation-fastapi opentelemetry-instrumentation-httpx
```

Create `telemetry.py`, `payments.py` and `gateway.py` from §3.2, `collector.yaml` from §3.4 and `rules.yaml` from §5.6. Two more files:

```yaml
# prometheus.yaml
global:
  scrape_interval: 5s
  evaluation_interval: 5s
rule_files: [/etc/prometheus/rules.yaml]
scrape_configs:
  - job_name: payments
    static_configs: [{targets: ["host.docker.internal:8000"]}]
```

```yaml
# compose.yaml
services:
  collector:
    image: otel/opentelemetry-collector-contrib:latest
    command: ["--config=/etc/collector.yaml"]
    volumes: ["./collector.yaml:/etc/collector.yaml:ro"]
    ports: ["4318:4318"]
  jaeger:
    image: cr.jaegertracing.io/jaegertracing/jaeger:2.23.0
    ports: ["16686:16686"]
  prometheus:
    image: prom/prometheus:latest
    command: ["--config.file=/etc/prometheus/prometheus.yaml"]
    volumes:
      - ./prometheus.yaml:/etc/prometheus/prometheus.yaml:ro
      - ./rules.yaml:/etc/prometheus/rules.yaml:ro
    ports: ["9090:9090"]
    extra_hosts: ["host.docker.internal:host-gateway"]
  grafana:
    image: grafana/grafana:latest
    environment:
      GF_AUTH_ANONYMOUS_ENABLED: "true"
      GF_AUTH_ANONYMOUS_ORG_ROLE: Admin
    ports: ["3000:3000"]
```

`host.docker.internal` is the name under which a container reaches your own machine, where the Python services run. Start everything, each `uvicorn` in its own terminal:

```bash
docker compose up -d
uv run uvicorn gateway:app  --host 0.0.0.0 --port 8001 --no-access-log
uv run uvicorn payments:app --host 0.0.0.0 --port 8000 --no-access-log
```

**Check:** http://localhost:9090/targets shows `payments` as UP, and http://localhost:16686 shows the Jaeger page.

*If not:* a port conflict means the practice harness is still running (`docker compose --profile obs down` in its folder). `docker compose logs collector` shows configuration errors: if the Collector doesn't know `otlp_grpc`, your image is old, so write `otlp`. The target is DOWN: open http://localhost:8000/metrics in the browser first.

The load comes from the repo's generator. Set a variable for its path once:

```bash
HAMMER="/path/to/this/repo/practice/harness/hammer.py"
URL='http://localhost:8000/payments/p_{uuid}/capture'      # {uuid} is replaced for every request
```

### 6.2 The steps

1. **One trace across two services.** Run `python3 "$HAMMER" "$URL" -X POST -n 100 -c 5`. Wait 10 seconds (the `decision_wait`), choose service `payments` in Jaeger and press *Find Traces*. Expect about 10 traces, because the Collector keeps 10 % of the healthy ones. Open one: the spans of `payments` and `gateway` are in one tree.
2. **Find a slow hop.** Restart the gateway with `DELAY_MS=500` in front of the command and repeat. Now all 100 traces are kept, because each takes more than 500 ms. The longest bar is the gateway's `POST /captures`.
3. **From log to trace.** Copy a `trace_id` from the terminal of `payments` and paste it into the search field at the top of Jaeger. If the trace isn't found, it was sampled away: use one from a slow request. Then restart the gateway without `DELAY_MS`.
4. **Metrics in Grafana.** At http://localhost:3000 add a data source of type Prometheus with the URL `http://prometheus:9090`. Create a panel with the p99 query of §2.5, and the same with 0.5 and 0.95. Run load for a minute: `python3 "$HAMMER" "$URL" -X POST -c 10 --rps 50 -t 60`. Compare the p99 with the one `hammer.py` prints. They differ by up to the bucket width.
5. **Deliberately add a high-cardinality label.** Add `"payment_id"` to the labels of `LATENCY` and pass `request.path_params.get("payment_id", "")` in `measure`. Restart, send 500 requests, and count: `curl -s localhost:8000/metrics | grep -c '^http_request_duration'`. Before: a few dozen lines. After: more than 5,000, at least 11 per payment. **Then remove it.** *This is the lesson.*
6. **Error budget remaining.** Panel type *Stat*, query `1 - capture:bad:ratio_rate1h / 0.001`, unit *percent (0.0–1.0)*. The lab uses a budget of one hour instead of 30 days. The slow requests of step 2 are bad events too, so the panel is far below zero for an hour. To start clean, empty Prometheus with `docker compose up -d --force-recreate -V prometheus` (`-V` also replaces its data volume) and run normal load for a minute: now it shows about 100 %.
7. **Burn-rate alert.** Restart the gateway with `FAIL_RATE=0.2` and run load for two minutes. http://localhost:9090/alerts shows `CaptureBudgetBurnFast` as *firing* within seconds. The one-hour window contains only the few minutes of data that exist, so it reacts faster than in production. The budget panel falls far below zero: 20 % failures are a burn rate of 200.
8. **Diagnose blind.** This line starts the gateway with one of three states, without telling you which. Run load, and find out what is wrong with metrics, traces and logs only. Write down each step.

```bash
unset DELAY_MS FAIL_RATE
case $((RANDOM % 3)) in
  0) export DELAY_MS=900 ;;
  1) export FAIL_RATE=0.15 ;;
  2) export DELAY_MS=2500 ;;
esac
uv run uvicorn gateway:app --host 0.0.0.0 --port 8001 --no-access-log --log-level error
```

<details markdown="1">
<summary><strong>What you should see in step 8</strong></summary>

- **`DELAY_MS=900`:** no 5xx at all, but the alert fires, because answers slower than 500 ms are bad events in the SLI. The p50 panel is far above normal too, so *all* requests are slow, not only a few. (All of them fall into the bucket from 0.5 to 1.0 s, so Grafana shows a p50 of 0.75 s although every request takes 0.9 s: interpolation, §2.4.) The trace shows 900 ms in the gateway.
- **`FAIL_RATE=0.15`:** `payments` answers about 15 % with 502, the latency is normal. The traces with errors show the gateway span with status 503, and the gateway logs `acquirer_unavailable` with the same `trace_id`.
- **`DELAY_MS=2500`:** `payments` answers 504 after 2.0 s, its client timeout. In the trace, the gateway span is *longer* than its parent (2.5 s against 2.0 s): the gateway kept working for a caller that had already left. The log says `capture_outcome_unknown`. Those captures need reconciliation.

Conclusion: the metric told you *that* and *how much*, the trace *where*, the log *what exactly*.

</details>

Clean up with `docker compose down`.

---

## 7. 🎯 Interview answers

**Q: "How do you monitor a service?"**

> "I'd start from **RED — rate, errors, duration** — as the service-level signals, and USE for resources, where saturation is the leading indicator. Then define **SLIs that reflect user experience** — the share of requests that succeed within a latency threshold, not CPU — and set SLOs with an error budget.
>
> On instrumentation: **OpenTelemetry**, because it decouples instrumentation from vendor, with auto-instrumentation for the framework and DB and manual spans on business operations. Structured JSON logs to stdout with the trace ID on every line so logs and traces join. Metrics kept low-cardinality — route template and status, never IDs.
>
> On alerting: **symptoms, not causes**, and burn-rate alerts against the error budget rather than static thresholds. Every page must be actionable and urgent, because alert fatigue is itself an outage risk."

**Q: "Monitoring vs observability?"**

> "Monitoring answers questions I prepared: is the error rate above the target? Observability means I can answer a question I didn't prepare, like 'only this merchant on this firmware with a cold cache', without a deployment. For that I need wide events with high-cardinality fields, because a counter has already thrown the detail away."

**Q: "What's an error budget for?"**

> "It turns an argument into arithmetic. With 99.9 % I may fail 43 minutes in 30 days. While budget is left, we ship and take risks. When it's gone, reliability work has priority until it recovers. Both sides agreed to the number before the incident."

**Q: "Why not put user_id in a metric label?"**

> "Because every label combination is its own time series, held in memory by Prometheus. A million users times eleven series per histogram is eleven million series for one metric. IDs belong in logs and traces."

**Q: "A payment is slow. Walk me through diagnosis."**

> "First, is it one payment or many? The latency metric per route tells me. Then a trace, to find the slow span, and I look at gaps as well, because waiting for a pool connection often has no span. Then the logs of that service for the trace ID. If it's the database: `pg_stat_statements` shows which statements take the most total time, `EXPLAIN (ANALYZE, BUFFERS)` shows why one is slow, and `pg_stat_activity` shows whether it's just waiting for a lock. If users are suffering, I mitigate before I fully understand."

---

## 8. Self-check

1. Monitoring vs observability — and why the distinction matters in distributed systems.
2. The three pillars: what each is good at, and their cardinality profiles.
3. Why must metrics be low-cardinality? What happens if they aren't?
4. Why can't you average percentiles across instances?
5. Head vs tail sampling — why is tail better, and what's the cost?
6. What does OpenTelemetry decouple, and what is the Collector for?
7. RED vs USE vs Four Golden Signals.
8. Why measure error latency separately from success latency?
9. SLI vs SLO vs SLA. What's an error budget, numerically, at 99.9%?
10. What argument does an error budget resolve, and how?
11. Why is 100% availability the wrong target?
12. Why alert on symptoms rather than causes? What's burn-rate alerting?
13. Name five things you must never log.
14. Read this query from the inside out: `histogram_quantile(0.99, sum by (le, route) (rate(x_bucket[5m])))`.
15. How does a service know that its span belongs to the caller's trace? What about a message queue?
16. The SLO is 99.9 % over 30 days and 0.6 % of the requests fail. What is the burn rate, how long does the budget last, and does it page?
17. CPU is at 8 %, all captures are slow, only one acquirer is slow. What is your hypothesis, and how do you prove it?

<details markdown="1">
<summary><strong>Answers</strong></summary>

**1.** Monitoring answers questions prepared in advance (dashboards, thresholds). Observability means you can answer new questions from the existing data, without new code. In distributed systems many failures are new combinations of version, customer, dependency and timing, so you can't prepare a dashboard for each.

**2.** Logs: details of one event, high cardinality is fine, cost grows with traffic. Metrics: cheap numbers over time for health, trends and alerts, only low-cardinality labels. Traces: the path and the timing of one request across services, high cardinality is fine, usually sampled.

**3.** Every combination of label values is a separate time series with its own index entry and samples in memory. An ID as a label creates a series per user or payment. Prometheus runs out of memory, queries become slow, and you lose monitoring, often during the incident.

**4.** A percentile is a position in a sorted list. The average of two positions ignores how many requests each instance had and how they were distributed. In §2.4 the average was 0.497 s, the true fleet p99 0.85 s. Sum the histogram buckets first, then calculate the quantile.

**5.** Head sampling decides at the start, when nobody knows if the request will fail, so rare failures are mostly lost. Tail sampling decides after seeing the whole trace and keeps all failed and slow ones. Cost: all spans travel to the Collector and wait in memory, and all spans of one trace must reach the same Collector instance.

**6.** It separates the instrumentation in your code from the backend that stores the data. The Collector is a process in between that receives, scrubs, samples, batches and exports, so these things change without touching the applications.

**7.** RED (rate, errors, duration) is for services that handle requests. USE (utilisation, saturation, errors) is for resources such as CPU or a connection pool. The Four Golden Signals (latency, traffic, errors, saturation) are RED plus saturation.

**8.** Errors often return in a millisecond. Mixed with the successes, they pull the percentiles down, so the latency graph improves while the service breaks. Errors can also be slow (timeouts), and then they hide how fast the successes are.

**9.** SLI: the measurement, good events ÷ valid events. SLO: the internal target. SLA: the contract with penalties, looser than the SLO. At 99.9 % the budget is 0.1 %: 43.2 minutes of full outage in 30 days, or 1 of 1,000 requests.

**10.** "Ship features or improve reliability?" The number is agreed in advance. Budget left: ship. Budget exhausted: reliability work first. Nobody has to win an argument of opinions.

**11.** Each additional nine costs much more, users can't notice the last ones because their own network fails more often, and zero budget means that no change is allowed, because changes cause most failures.

**12.** A cause such as high CPU may hurt nobody, and you can't list all causes in advance. The symptom covers unknown causes too. Burn-rate alerting pages when the error budget is consumed so fast that a relevant part disappears soon, for example 14.4 times the allowed rate over one hour and five minutes.

**13.** Passwords; access tokens, API keys and `Authorization` headers; full card numbers; CVV codes; personal data you don't need (addresses, health data, ID documents). Also session cookies and private keys. Redact centrally in the logger.

**14.** Take the last five minutes of every bucket counter; turn each into increase per second, handling restarts; add the instances but keep `le` and `route`; find the bucket that contains the 99th percentile for each route and interpolate inside it.

**15.** The caller sends the header `traceparent` with the trace ID and its own span ID, and the receiver uses them as trace and parent. A queue has no automatic header in general: inject the context into the message (or outbox row) and extract it in the consumer.

**16.** 0.6 % ÷ 0.1 % = burn rate 6. The budget lasts 30 ÷ 6 = 5 days. The fast rule (14.4) stays silent. The rule "above 6 over six hours and 30 minutes" is right at its limit: slightly more, sustained, and it pages.

**17.** The service is waiting, not computing. Hypothesis: calls to the slow acquirer hold a shared resource, probably database connections, and everybody else waits for it. Proof: pool in use = maximum with requests waiting; traces of healthy acquirers show the time in `pool.acquire`; traces of the slow one show the HTTP call inside the transaction. Little's law gives the same numbers.

</details>

**Tomorrow: scalability.**
