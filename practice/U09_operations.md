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

### D9.1 — The notification that was sent for a rolled-back payment
- **After:** `tooling/07_mvc_django.md`
- **Time:** 40 min · **Type:** failure-first · **Tools:** Django
- **Question:** Why should side effects wait for the commit?
- **Predict:** how many "payment confirmed" emails go out for 100 payments when 10 % of transactions roll back after the send.

**Do**

1. View inside `transaction.atomic()`: create payment, `send_confirmation()` (append to a file), then raise for 10 % of requests.
2. Count emails vs committed payments.
3. Use `transaction.on_commit(lambda: send_confirmation(p.id))`; repeat. Then think: what if the process dies right after commit? (→ outbox, U4.)

**Record:** emails vs payments before/after.

**Say it:** "Inside a transaction, anything that leaves the database is a promise you can't take back. `on_commit` defers it until the commit succeeds — and for guaranteed delivery even across crashes, I use an outbox."

### D9.2 — FastAPI's invisible ceiling
- **After:** `tooling/08_fastapi_api_design.md`
- **Time:** 45 min · **Type:** failure-first · **Tools:** `hammer.py`, uvicorn
- **Question:** Why does a sync endpoint plateau at a few hundred requests per second no matter how many clients?
- **Predict:** max throughput of `def` endpoint that does `time.sleep(0.1)` at -c 200; of the same code in `async def`; of `async def` + `await asyncio.sleep(0.1)`.

**Do**

```bash
uvicorn app:app --port 8000 &
python harness/hammer.py http://127.0.0.1:8000/sync -c 200 -n 4000
python harness/hammer.py http://127.0.0.1:8000/async_blocking -c 200 -n 400
python harness/hammer.py http://127.0.0.1:8000/async_ok -c 200 -n 4000
```
Then raise the threadpool: `anyio.to_thread.current_default_thread_limiter().total_tokens = 200` at startup, rerun `/sync`.

**Record:** throughput for the three endpoints and for `/sync` with 200 tokens.

**Say it:** "FastAPI runs `def` endpoints in a threadpool limited to 40 threads by default, so 100 ms of blocking caps it near 400 rps — I measured N. Blocking inside `async def` is far worse: it serializes everything. And raising the limit only moves the bottleneck to the database pool."

### D9.3 — Offset pagination at page 10 000
- **After:** `tooling/08_fastapi_api_design.md`
- **Time:** 40 min · **Type:** measurement · **Tools:** `explain_diff.py`, the 5 M-row dataset from U1
- **Question:** Why do deep pages get slow, and what's the alternative?
- **Predict:** ms for page 1 and page 10 000 (20 per page) with OFFSET vs keyset (`WHERE (created_at, id) < (:c, :i)`).

**Do:** capture both queries at both depths with `explain_diff.py capture`; then insert rows during pagination and see which method skips or repeats rows.

**Record:** four timings; duplicates/skips under concurrent inserts.

**Say it:** "OFFSET reads and throws away every skipped row, so page 10 000 read 200 000 rows. Keyset pagination seeks directly with an index and stays stable when rows are inserted — the cursor is the last (created_at, id) seen."

### D9.4 — The average that lied
- **After:** `tooling/10_observability.md`
- **Time:** 45 min · **Type:** measurement · **Tools:** `prometheus-client`, Prometheus/Grafana (`--profile obs`), `flaky_server.py`
- **Question:** Why do we alert on percentiles, and how do histograms work?
- **Predict:** mean vs p99 when 2 % of calls to a dependency take 2 s and the rest 20 ms.

**Do**

1. FastAPI endpoint calling `flaky_server` (`--latency-ms 20`); every 50th request you add 2 s (or use `chaos.py set … --duration`).
2. Expose a `Histogram` (buckets 5 ms … 5 s) and a `Counter` of errors; scrape with Prometheus; Grafana panel with `histogram_quantile(0.99, sum(rate(…_bucket[1m])) by (le))` and the mean.

**Record:** mean vs p99 from Prometheus and from `hammer.py` (do they agree? bucket resolution!).

**Say it:** "The mean said ~60 ms; p99 said 2 s — one user in fifty waits two seconds. I instrument RED metrics with histograms and alert on the percentile against an SLO, knowing the estimate is only as good as the buckets."

### D9.5 — Find the slow span
- **After:** `tooling/10_observability.md`
- **Time:** 40 min · **Type:** game · **Tools:** OpenTelemetry, Jaeger (`--profile obs`), `fault_proxy.py`
- **Question:** A request is slow — in which hop?
- **Predict:** nothing — someone else (the script) picks the fault.

**Do**

1. `opentelemetry-instrument --traces_exporter otlp --service_name pypay uvicorn app:app` with psycopg + httpx instrumentation; Postgres via `fault_proxy` on :15432, acquirer via `fault_proxy` on :18099.
2. Ask a friend — or `chaos.py gameday` with a `targets.json` listing only the two proxies, `--faults 1 --duration 120` — to add latency to one of them.
3. Find the slow span in Jaeger before you `reveal`.

**Record:** time to identify the hop; the span durations.

**Say it:** "Metrics told me p99 went up; the trace showed which span — the Postgres query took 600 ms while the acquirer call was normal. Traces answer 'where', metrics answer 'how much and how often'."

### D9.6 — The cache stampede
- **After:** `tooling/11_scalability.md`
- **Time:** 45 min · **Type:** failure-first · **Tools:** Redis (`--profile cache`), `hammer.py`
- **Question:** What happens when a hot cache key expires under load?
- **Predict:** database queries in the second after a hot key expires, at 500 rps, with plain cache-aside and a 200 ms query.

**Do**

1. `GET /merchants/{id}/summary` cache-aside with TTL 10 s; count DB queries per second (a counter or `pg_stat_statements`).
2. `hammer.py … -c 100 --rps 500 -t 40 --timeline`; look at the seconds when the key expires.
3. Fix: single-flight lock (`SET key:lock NX PX 500`), then stale-while-revalidate, then TTL jitter for many keys.

**Record:** max DB queries/s at expiry per strategy; p99 at expiry.

**Say it:** "When a hot key expires, every concurrent request misses and hits the database at once — I saw N queries in one second instead of one. A lock so only one request recomputes, or serving stale while one refreshes, flattens it."

### D9.7 — Bisect a regression in 6 steps
- **After:** `tooling/12_git_github_actions.md`
- **Time:** 35 min · **Type:** measurement · **Tools:** `git bisect run`, `git reflog`
- **Question:** How do you find which of 100 commits broke something — and recover from a bad reset?
- **Predict:** how many steps `git bisect` needs for 100 commits.

**Do**

1. Script 100 commits to a scratch repo; commit 63 changes `allocate()` to drop a rappen. Write `check.sh` that exits 1 if the test fails.
2. `git bisect start HEAD HEAD~100 && git bisect run ./check.sh`.
3. `git reset --hard HEAD~20`, then recover the lost commits with `git reflog`.

**Record:** steps taken; the reflog entry you restored.

**Say it:** "Bisect is a binary search over history: about log₂(100) ≈ 7 steps, automated with `bisect run`. And almost nothing is lost in Git for 90 days — reflog remembers where HEAD has been."

### D9.8 — The toolchain, timed
- **After:** `tooling/13_toolchain.md`
- **Time:** 30 min · **Type:** measurement · **Tools:** `uv`, `pip`, `ruff`, `flake8`, `pre-commit`
- **Question:** Do the fast new tools matter in practice?
- **Predict:** cold install time of your lab's dependencies with pip vs uv, and lint time with flake8 + isort vs ruff.

**Do:** fresh venv + `pip install -r requirements.txt` (clear cache), then `uv pip install -r requirements.txt`; `time flake8 .` vs `time ruff check .`; install `pre-commit` with ruff + mypy hooks and time a commit.

**Record:** the four timings and the pre-commit overhead.

**Say it:** "uv installed in N s vs M s for pip, and ruff linted the repo in milliseconds. Faster feedback changes behaviour: people run hooks they'd otherwise skip."

---

## Practice day

### P9.1 — Find the knee: load test and capacity statement
- **Type:** measurement + strategy comparison · **Time:** 150 min · **Tools:** `hammer.py --rps`, Prometheus/Grafana, `pg_stat_statements`
- **Question:** "How many requests can your service handle? How do you know?"
- **Hypothesis to write first:** the rps at which p99 of `POST /transfers` (P1.1, atomic variant) crosses 100 ms on your laptop, and the first bottleneck.

**Do.** An open-loop sweep — never closed-loop for capacity:
```bash
for r in 50 100 200 400 800 1200 1600; do
  python harness/evidence.py run p9-1 --label "rps=$r" -- \
    python harness/hammer.py http://127.0.0.1:8000/transfers -X POST \
      -d '{"from": {rand:1000}, "to": {rand:1000}, "amount": 1}' -c 200 --rps $r -t 30 --json
done
```
Plot throughput and p99 (from schedule) against offered rps; find the knee.

**Decisions you make live** — change one thing at a time, re-run the sweep:

1. uvicorn workers (1, 2, 4) — CPU-bound?
2. DB pool size per worker (5, 10, 20) — and the total against `max_connections`.
3. PgBouncer in front (`--profile pool`).
4. Sync vs async endpoint (ADR-010 again, now with capacity numbers).

Note which change moved the knee and which only moved the bottleneck.

**Done when**

- [ ] Throughput/p99 curve for the baseline and each change
- [ ] A capacity statement: "X rps at p99 < Y ms on Z, limited by W"
- [ ] The coordinated-omission warning seen once and explained
- [ ] `evidence.py check` passes

**Feeds the lab:** proof P8/P9's capacity section.

### P9.2 — Game day: break it, find it, write the postmortem
- **Type:** game day · **Time:** 150 min · **Tools:** `chaos.py gameday`, `fault_proxy.py`, `flaky_server.py`, Grafana, Jaeger, logs
- **Question:** "Tell me about an incident you handled." — now you have a fresh one with a timeline.
- **Hypothesis to write first:** your expected time to detect (MTTD) per incident with your current dashboards.

**Set up.** Your service with Postgres behind `fault_proxy` (:15432 → :5432, admin :16432) and the acquirer as `flaky_server` behind `fault_proxy` (:18099 → :8099, admin :19099). Background load: `hammer.py … --rps 100 -t 1200`. Dashboards: RED metrics, DB pool usage, error logs with request ids.

`targets.json`:
```json
{"proxies": {"postgres": "http://127.0.0.1:16432", "acquirer-net": "http://127.0.0.1:19099"},
 "servers": {"acquirer": "http://127.0.0.1:8099"}}
```
```bash
python harness/chaos.py gameday targets.json --duration 1200 --faults 4 --seed $RANDOM
```

**During.** For each incident write: first signal and time, hypothesis, evidence, mitigation (you may change your service's config live), time resolved. **Don't** look at the sealed file.

**After.** `python harness/chaos.py reveal gameday-<seed>.sealed`. Score: detected? correctly diagnosed? MTTD. Then add the alert or panel that would have caught the one you missed, and run another seed.

**Decisions you make live:** mitigate or diagnose first; which alert threshold; whether a "lost responses" incident needs reconciliation afterwards.

**Done when**

- [ ] Incident log with your timestamps vs the revealed plan; MTTD per incident
- [ ] One blameless postmortem (impact, timeline, root cause, what went well, action items)
- [ ] Second run with the improved alerting: MTTD before/after
- [ ] `evidence.py check` passes

**Feeds the lab:** proof P9 and pypay's `docs/RUNBOOK.md`.

### P9.3 — Rate limits and caches when Redis misbehaves
- **Type:** strategy comparison + failure-first · **Time:** 120 min · **Tools:** Redis, Toxiproxy (`--profile cache --profile chaos`), `hammer.py`
- **Question:** "Implement per-merchant rate limiting. What happens when Redis is down?"
- **Hypothesis to write first:** how far over the limit a fixed-window limiter lets a merchant go at the window boundary.

**Build.** Three limiters in Redis (connect through Toxiproxy :16379): fixed window (`INCR` + `EXPIRE`), sliding log (sorted set), token bucket (Lua script). Limit 100 requests / 10 s per merchant.

**Break it.**

1. Burst at the window edge: 100 requests at t = 9.9 s and 100 at t = 10.1 s — how many pass each limiter?
2. `python harness/chaos.py toxic add redis latency latency=300` — p99 of your API.
3. `python harness/chaos.py toxic add redis timeout timeout=0` — Redis hangs: what does each endpoint do?

**Decisions you make live**

1. Accuracy vs memory vs Redis round trips per request for each algorithm.
2. Fail-open or fail-closed when Redis is slow/down — differently for "create payment" and "list payments"?
3. Timeouts on Redis calls (the limiter must never be slower than the request it protects).
4. Local in-process fallback limits during a Redis outage.

**Done when**

- [ ] Table: limiter → requests allowed in the edge burst, Redis calls/request, memory/key, p99 overhead
- [ ] Behaviour under Redis latency and hang, with your fail-open/closed choice per endpoint
- [ ] `evidence.py check` passes

**Feeds the lab:** pypay rate limiting and the Redis-outage line in the runbook.

---

## Exam gate

- [ ] D9.2, D9.4 and D9.6 done
- [ ] P9.1 and P9.2 pass `evidence.py check`
- [ ] Then: Sections E–H of `exams/EXAM_tooling.md`
