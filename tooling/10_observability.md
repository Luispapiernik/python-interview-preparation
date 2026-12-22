# Day 11 — Observability and Monitoring

> **Not covered anywhere in the program.** You run bi-weekly on-call for a payment system, so this is daily work — and SLI/SLO/error-budget vocabulary is a strong seniority signal that most candidates don't have.

---

## 1. Monitoring vs observability

> 🎯 **"Monitoring is asking questions you prepared in advance — dashboards and alerts for failure modes you anticipated. Observability is whether you can answer questions you *didn't* anticipate, without shipping new code.
>
> The distinction matters because in a distributed system most incidents are novel. You didn't predict 'requests from one specific merchant on one specific terminal firmware version time out when the cache is cold.' **Monitoring tells you the error rate went up. Observability lets you find out why.**
>
> Practically that means high-cardinality, wide events — one structured record per request carrying every dimension you might later want to slice by — rather than pre-aggregated counters that have already thrown away the detail you need."

---

## 2. The three pillars

| | **Logs** | **Metrics** | **Traces** |
|---|---|---|---|
| What | Discrete events with context | Numeric aggregates over time | One request's path across services |
| Cardinality | **High** | **Low** (must be) | High |
| Cost | High volume | **Cheap** | Medium (sampled) |
| Answers | "What happened in this specific case?" | "Is the system healthy? What's the trend?" | "Where did *this* request spend its time?" |
| Retention | Days–weeks | Months–years | Days |

**Increasingly these converge — one instrumented event can emit all three.** That's OpenTelemetry's thesis.

### Logs — structured, always

```python
# ❌ unparseable, ungreppable at scale
logger.info(f"Payment {pid} failed for merchant {mid}: {err}")

# ✅ structured — queryable, aggregatable
logger.info("payment_failed", extra={
    "payment_id": pid, "merchant_id": mid, "error_code": err.code,
    "amount_minor": amt, "trace_id": trace_id,
})
```

**Rules:**

- **JSON to stdout.** The platform ships them. **Never write log files inside a container** (Week 3 Day 15).
- **Correlation ID on every line** — `trace_id` so logs join to traces
- **Levels mean something:** ERROR = a human must act · WARN = suspicious, self-healing · INFO = business events · DEBUG = off in prod
- ⚠️ **Never log:** passwords, tokens, `Authorization` headers, full card numbers (**PCI**), PII beyond need. **Redact at the logger, not at the call site**, because you can't audit every call site.
- **Sample high-volume paths** — logging every healthy request is expensive and low value

### Metrics — and the cardinality trap

**Types:** Counter (monotonic) · Gauge (up/down) · Histogram (distribution, gives you percentiles) · Summary (client-computed quantiles).

```python
from prometheus_client import Counter, Histogram
REQS = Counter("http_requests_total", "", ["method", "route", "status"])
LAT  = Histogram("http_request_duration_seconds", "", ["method", "route"])
```

> ⚠️ **The cardinality trap — this is the mistake that takes down monitoring systems:**
>
> "**Every unique combination of label values creates a separate time series.** Putting `user_id` or `payment_id` in a Prometheus label means a million series, and you've turned your metrics backend into a very expensive, very slow log store. I've seen this take down Prometheus.
>
> **The rule: labels are for low-cardinality dimensions** — method, route *template* (not the path with IDs in it), status class, region. **High-cardinality identifiers belong in logs and traces, which are built for it.** That's the actual reason the three pillars are separate things."

**Percentiles, not averages** — Week 5 Day 34 made this point; here's the operational version. **And percentiles don't average.** You cannot take the mean of per-instance p99s and get the fleet p99 — you need histogram buckets aggregated first, then the quantile computed. **That's a genuinely good detail.**

In Prometheus that's exactly the shape of the query:

```promql
# fleet-wide p99 latency per route over 5 minutes: sum the bucket RATES across instances first, then take the quantile
histogram_quantile(0.99, sum by (le, route) (rate(http_request_duration_seconds_bucket[5m])))
```

`le` ("less than or equal") is the bucket boundary label, and it must survive the `sum`. Two consequences worth stating: the answer is **interpolated inside a bucket**, so its precision is only as good as your bucket boundaries (buckets at 100 ms and 1 s can't tell 150 ms from 900 ms — put boundaries around your SLO threshold); and summaries computed per instance (`quantile` labels) **cannot** be aggregated at all. Sketch-based histograms (DDSketch, Prometheus native histograms) give bounded relative error without hand-picked buckets.

### Traces

```
trace_id: abc123
├── [span] api-gateway            120ms
    ├── [span] payment-service     95ms
        ├── [span] db.query        12ms
        ├── [span] acquirer.http   70ms   ← the actual cost
        └── [span] outbox.insert    3ms
```

**Concepts:** trace ID · span (a unit of work with start/end/attributes) · parent-child · **context propagation** via the W3C `traceparent` header · **sampling** — head-based (decide at the start, cheap) vs tail-based (decide after seeing the whole trace, so you can **keep all the slow and failed ones**, which is what you actually want).

> "Tail-based sampling is the one worth knowing. With head sampling at 1% you throw away 99% of traces before you know which were interesting. Tail-based buffers the trace and decides after — keep everything that errored or exceeded a latency threshold, sample the boring successes. **You want the traces of the requests that went wrong, and those are exactly the rare ones.**"

### Which identifier answers which question

One payment can be three network attempts, five spans and two events. Use a separate ID for each idea instead of overloading one:

| Identifier | Identifies | Lets you |
|---|---|---|
| Request ID | One inbound request | Find its log lines |
| Trace ID / span ID | The call chain across services / one step in it | See where the time went |
| **Operation ID** (often the idempotency key) | **One logical business operation, across all its retries** | See that three attempts were *one* payment |
| Event ID | One emitted event | Check delivery and deduplication |
| Aggregate ID (`payment_id`) | The domain entity | Read its whole history |

```text
trace_id=…  operation_id=…  payment_id=…  attempt=3
provider=acquirer  outcome=timeout  retryable=true  elapsed_ms=1200
```

The operation ID is the one teams forget — and without it, a retry looks like a second payment.

---

## 3. OpenTelemetry

**The vendor-neutral standard: one set of APIs, SDKs, and a collector for traces, metrics, and logs.**

**Why it matters:** before OTel you instrumented for a specific vendor and switching meant re-instrumenting everything. **OTel decouples instrumentation from backend** — instrument once, export to Jaeger, Datadog, Honeycomb, Grafana, whatever, by changing collector config.

```python
from opentelemetry import trace
from opentelemetry.instrumentation.fastapi import FastAPIInstrumentor
from opentelemetry.instrumentation.sqlalchemy import SQLAlchemyInstrumentor

FastAPIInstrumentor.instrument_app(app)      # auto-instrumentation: free spans
SQLAlchemyInstrumentor().instrument(engine=engine)

tracer = trace.get_tracer(__name__)

@app.post("/payments/{pid}/capture")
async def capture(pid: str):
    with tracer.start_as_current_span("capture_payment") as span:
        span.set_attribute("payment.id", pid)          # high cardinality is FINE here
        span.set_attribute("merchant.id", merchant_id)
        try:
            return await svc.capture(pid)
        except CaptureDeclined as e:
            span.set_status(trace.StatusCode.ERROR)
            span.record_exception(e)
            raise
```

**The Collector** is the piece people miss: a separate process that receives, **processes** (batching, filtering, redaction, tail sampling), and exports. *"Putting the collector in the path means you can change backends, scrub PII, and do tail sampling without touching or redeploying any application."*

---

## 4. What to measure — the standard frameworks

### RED (services)
**R**ate · **E**rrors · **D**uration. *"For any request-driven service, these three answer 'is it healthy.'"*

### USE (resources)
**U**tilisation · **S**aturation · **E**rrors. *"For CPU, memory, disk, connection pools. **Saturation is the leading indicator** — a queue that's growing tells you about a problem before utilisation hits 100%."*

### Four Golden Signals (Google SRE)
Latency · Traffic · Errors · **Saturation**. *"Effectively RED plus saturation."*

> **Have a specific point:** "**Measure latency of errors separately from successes.** A fast 500 and a slow 200 are both hidden if you aggregate them — errors that fail fast drag your latency percentiles *down* and make things look better as they get worse."

### From symptom to hypothesis: "the API went from 100 ms to 5 seconds"

The reflex to avoid is optimising Python functions. Ask first: **which resource or dependency is responsible for the latency?** Each hypothesis is a concept from Foundations 1 with something you can measure:

| Hypothesis | Underlying concept | What to look at |
|---|---|---|
| Excessive CPU work | Instruction execution, scheduling | CPU utilisation, a sampling profile (`py-spy`) |
| Slow database reads | Storage hierarchy, query plans | Query timings, `EXPLAIN (ANALYZE, BUFFERS)` |
| Swapping | Virtual memory, working set | `si`/`so` in `vmstat`, memory pressure |
| Lock contention | Threads, transactions | Waiting threads, blocked database sessions |
| Exhausted connections | File descriptors, pools | Open descriptors, pool usage and wait time |
| A slow remote service | Network latency, I/O | Traces of the dependency, timeout counts |
| Too many context switches | Scheduler overhead | Thread count, context-switch rate |

Then let the evidence narrow it:

- **CPU low, requests slow** → the workers are *waiting*: on I/O, a lock or a pool.
- **CPU high** → is it useful work, garbage collection, or something else? Profile before guessing.
- **The machine is swapping** → adding concurrency makes it worse, not better.
- **Queries blocked on row locks** → more application workers means more contention.

> 🎯 **Say this:** "I don't start by making code faster, I start by finding the constraint. Low CPU with high latency tells me we're waiting on something, so I look at traces and pool wait times before I touch a function."

---

## 5. ⚠️ SLI, SLO, error budget — the seniority vocabulary

| Term | Definition |
|---|---|
| **SLI** — indicator | A **measurement**: "proportion of requests served in <200ms" |
| **SLO** — objective | A **target**: "99.9% of requests in <200ms over 28 days" |
| **SLA** — agreement | A **contract** with financial penalties. Always looser than the SLO. |
| **Error budget** | **1 − SLO.** At 99.9%, you may fail 0.1% — about 43 minutes per month |

> 🎯 "The error budget is the concept that changes behaviour, and it's why this vocabulary is worth having.
>
> An SLO of 99.9% means you're **allowed** to fail 0.1% — roughly 43 minutes a month. That's not a failure, it's a budget. **And it converts an unwinnable argument into an arithmetic one.**
>
> The recurring conflict between product wanting to ship and engineering wanting stability has no principled resolution when it's opinion versus opinion. With an error budget it does: **budget remaining, ship freely and take risks; budget exhausted, feature work stops and reliability work starts until it recovers.** Both sides agreed to the number in advance, so nobody is arguing about whose instinct is right.
>
> The other half is that **it stops you over-investing in reliability.** If you've burned only 5% of your budget, you're probably being too cautious — you could ship faster or spend that engineering effort on features. **100% is the wrong target**: it's infinitely expensive, and your users can't tell the difference between 99.99% and 100% because their own network is less reliable than that.
>
> The practical trap is choosing SLIs that don't reflect user experience. 'CPU under 80%' is not an SLI — no user cares. **The SLI has to be something a user would notice**, which usually means request success rate and latency measured as close to the user as possible."

**Alerting philosophy — the point most people get wrong:**
> "**Alert on symptoms, not causes.** 'Error rate above SLO' should page; 'CPU at 90%' should not, because CPU at 90% while serving traffic fine is not a problem. Every page must be **actionable and urgent** — if the responder's only move is to acknowledge it, it shouldn't be a page. **Alert fatigue is a real outage risk**: a team that gets twenty pages a night stops reading them, and the twenty-first is the real one. And **burn-rate alerting** is better than a simple threshold — page when you're consuming the error budget fast enough to exhaust it, with a fast burn triggering urgently and a slow burn opening a ticket."

**Burn rate, precisely:** burn rate = observed error rate ÷ error rate the SLO allows. With a 99.9 % SLO the allowed error rate is 0.1 %; an observed 1.44 % is a burn rate of 14.4 — at that pace a 30-day budget is gone in about 2 days, and one hour of it consumes 2 % of the month's budget. The common recipe (Google SRE Workbook): **page** when the burn rate exceeds 14.4 over both the last hour and the last 5 minutes (the short window confirms it's still happening), **open a ticket** at around 1× sustained over days. The hub's error-budget calculator lets you play with the numbers.

---

## 6. Lab

```bash
docker compose up   # prometheus + grafana + jaeger + otel-collector
pip install opentelemetry-distro opentelemetry-exporter-otlp \
            opentelemetry-instrumentation-fastapi prometheus-client structlog
opentelemetry-bootstrap -a install
```

1. Instrument a two-service FastAPI setup with OTel. **See one trace span both services.**
2. Add a deliberate 500ms sleep in the downstream. **Find it in the flame graph.**
3. Structured logging with `structlog`, injecting `trace_id` into every line. Join a log to its trace.
4. Prometheus counter + histogram. Grafana panel with p50/p95/p99.
5. **Deliberately add a high-cardinality label** (`payment_id`). Watch series count explode in `/metrics`. **Then remove it.** *This is the lesson.*
6. Define an SLI and SLO for one endpoint. Build a Grafana panel showing **error budget remaining**.
7. Write a burn-rate alert rule.
8. Trigger an alert. Follow it to root cause using traces + logs only.

---

## 7. 🎯 Interview answers

**Q: "How do you monitor a service?"**
> "I'd start from **RED — rate, errors, duration** — as the service-level golden signals, and USE for resources, where saturation is the leading indicator. Then define **SLIs that reflect user experience** — success rate and latency at a percentile, not CPU — and set SLOs with an error budget.
>
> On instrumentation: **OpenTelemetry**, because it decouples instrumentation from vendor, with auto-instrumentation for the framework and DB and manual spans on business operations. Structured JSON logs to stdout with the trace ID on every line so logs and traces join. Metrics kept low-cardinality — route template and status class, never IDs.
>
> On alerting: **symptoms, not causes**, and burn-rate alerts against the error budget rather than static thresholds. Every page must be actionable and urgent, because alert fatigue is itself an outage risk."

**Q: "Monitoring vs observability?"** → §1.
**Q: "What's an error budget for?"** → §5. The "converts an argument into arithmetic" framing.
**Q: "Why not put user_id in a metric label?"** → §2. Cardinality explosion.
**Q: "A payment is slow. Walk me through diagnosis."** → Trace first to find the slow span; then that service's logs filtered by trace ID; then metrics for whether it's systemic or one request; then the database via `pg_stat_statements` and `EXPLAIN`.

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

**Tomorrow: scalability.**
