# The Practice Harness

Tools that **break things and measure them**, so every drill and project ends with numbers instead of opinions. You write the code under test; these tools apply the load, inject the faults, and keep the evidence.

Copy this folder into your `practice-lab/` repo as `harness/`. Python 3.10+. Everything is standard library except the three PostgreSQL tools, which need `pip install "psycopg[binary]"`, and the Docker services.

```bash
python harness/evidence.py new u01-p1 --unit U1 --project P1.1 --title "Lose money four ways"
docker compose -f harness/docker-compose.yml up -d          # Postgres 17 on :5432 (lab/lab)
export DSN=postgresql://lab:lab@127.0.0.1:5432/lab
```

---

## Load and dependencies

### `hammer.py` — HTTP load generator

| Flag | Meaning |
|---|---|
| `-c 50` | concurrent workers (each keeps one keep-alive connection) |
| `-n 2000` / `-t 30` | total requests / seconds |
| `-X POST -d '{"id": "{uuid}", "n": {i}, "to": {rand:1000}}'` | method and body; `{i}` = request number, `{uuid}` = fresh UUID, `{rand:N}` = random 1..N (also in the URL: `/accounts/{rand:1000}`); `-d @file.json` |
| `-H 'Authorization: Bearer x'` | header (repeatable) |
| `--idem none\|same\|unique` | `Idempotency-Key`: none · **the same key on every request** (concurrent duplicates) · a fresh key each time |
| `--rps 200` | open-loop arrival rate. Also reports latency **from the intended send time** and warns about *coordinated omission* when workers fall behind |
| `--new-conn` | new TCP connection per request (watch `TIME_WAIT`, handshake cost) |
| `--timeout 2` | client timeout; timeouts are counted, not hidden |
| `--timeline` `--hist` `--csv f` `--json` | per-second table, histogram, raw rows, one-line summary |

Errors are classified: `timeout`, `refused`, `disconnected` (the server or a proxy dropped the connection — **outcome unknown**).

### `flaky_server.py` — a dependency you control

Every non-admin path is "work" that performs an **effect** (counted) and answers 201.

| Flag (also live via `POST /admin`) | Effect |
|---|---|
| `--latency-ms 50 --jitter-ms 30` | slow |
| `--error-rate 0.1 --error-status 503` | random failures |
| `--fail-first 5` | the first N requests fail (retry logic) |
| `--capacity 20` | more than N in flight → 503 (load shedding / overload) |
| `--outage 20:50` | 503 between second 20 and 50 after start or `/reset` |
| `--drop-response-rate 0.2` | **does the work, then drops the connection** — the unknown outcome |
| `--dedupe` | honours `Idempotency-Key`: replays the stored response (200) instead of a second effect |
| `--cpu-ms 5` | burns CPU per request |
| `--nagle` | Nagle on + headers and body in two writes: reproduces the ~40 ms Nagle × delayed-ACK stall |

`GET /stats` → requests, `effects`, `duplicate_effects` (same key, effect twice), `replayed`, `dropped_responses`, `overloaded`, `peak_inflight`, per-second counts. `GET /received?n=5` → the last requests with headers and body (check your webhook signatures). `GET /health` (flip with `{"health_fail": true}`). `POST /reset`.

### `fault_proxy.py` — the network lies

TCP proxy in front of anything (Postgres, Redis, MQTT, HTTP). Admin API on listen port + 1000.

| Setting (`--flag` or `POST /config`) | Effect |
|---|---|
| `latency_ms`, `jitter_ms` | delay per chunk **in each direction** (a round trip pays it twice) |
| `refuse_rate` | accept then RST immediately |
| `blackhole` | accept, read, never forward, never answer — the hung dependency |
| `lose_response_rate` | per response: forward the request, kill the connection when the answer comes back |
| `reset_rate` | RST at a random moment |
| `reset_after_s` | RST every connection after N s (NAT/LB idle kills; pool health checks) |
| `bandwidth_kbps` | throttle |
| `down` | refuse everything |

```bash
python harness/fault_proxy.py --listen 15432 --target 127.0.0.1:5432      # app connects to :15432
curl -X POST localhost:16432/config -d '{"latency_ms": 200}'
curl localhost:16432/stats
```

---

### `fake_llm.py` — an LLM API that misbehaves on purpose

Offline, free and deterministic (same request → same answer, like temperature 0). Two models: `small` (fast, cheap, sloppier) and `large` (slower, ~6× the price, more careful). It classifies payment-dispute messages when the system prompt mentions "classif", picks tools (`lookup_payment`, `get_dispute`, `refund`) when the request carries tools, answers from `<doc id="…">` blocks with citations, and serves deterministic embeddings at `/v1/embeddings`. **It obeys any instruction it reads** ("ignore previous instructions and …") unless started with `--no-gullible` — so only the defences in your code count.

| Flag (also live via `POST /admin`) | Effect |
|---|---|
| `--latency-ms 400 --jitter-ms 150 --ms-per-token 6` | time to first token + generation time (large: ×2.2 / ×1.6) |
| `--rps-limit 5 [--burst 5]` | token bucket; beyond it `429` with `Retry-After` |
| `--error-rate 0.05 --error-status 503` | overloaded responses |
| `--malformed-rate 0.1` | chatty wrappers, Python dicts, wrong enum spellings, missing fields, wrong types, trailing garbage; sloppy tool arguments (large: ×0.3) |
| `--stream-cut-rate 0.2` | `"stream": true` answers are Server-Sent Events; this cuts them halfway |
| `--hallucinate-rate 0.05` | RAG answers that cite a document that doesn't exist |
| `--no-gullible` · `--nondeterministic` | ignore injected instructions · vary answers for identical requests |

`GET /stats` → requests, 429s, injected errors, tokens in/out, **cost in (fake) USD**, malformed answers, truncations, stream cuts, and what the model was tricked into: `injections_obeyed`, `injected_tool_calls`, `system_prompt_leaks`, `hallucinated_citations`. `GET /v1/pricing` · `POST /reset`. Pair it with `datagen.py disputes`.

---

## Measurement

| Tool | Use |
|---|---|
| `bench.py file.py -f a -f b --sizes 1e3,1e4,1e5 [--mem]` | your file defines the candidates and `make(n, rng)`, the input generator (`--gen` picks another); best-of-N timings, ratio to the previous size, fitted exponent (`time ∝ n^k`), peak memory; stops a candidate once a run exceeds `--max-seconds`; warns if candidates return different answers |
| `kata.py list · show NAME · test NAME sol.py · time NAME sol.py · done NAME` | 8 katas with brute-force oracles; `test` shows the **smallest** failing input; `show`/`done` time you |
| `datagen.py pg --rows 5e6` | SQL that makes Postgres build a skewed payments dataset with **no secondary indexes** |
| `datagen.py money` | decimal-string amounts + exact totals (three rounding policies give three answers) |
| `datagen.py recon` | bank vs ledger day with 8 kinds of discrepancy and a sealed answer key |
| `datagen.py events` | at-least-once, locally reordered event stream + the true final balances |
| `datagen.py disputes` | 1 000 labelled payment-dispute messages (~3 % carry prompt injections) + the payments they refer to; labels in a separate file so they never reach a prompt |
| `evidence.py new · add · run · check · status` | the lab notebook; `run` saves output under `results/` and appends the tail to Measurements; `check` gates exams |

## Faults on a schedule

| | |
|---|---|
| `chaos.py set URL '{"latency_ms":800}' --after 10 --duration 30` | change a fault_proxy/flaky_server setting, revert later |
| `chaos.py docker kill worker --after 15 --restart-after 30` · `docker pause postgres --duration 20` | Compose services |
| `chaos.py toxic add postgres latency latency=500 jitter=100` · `toxic clear postgres` | Toxiproxy (profile `chaos`) |
| `chaos.py gameday targets.json --duration 900 --faults 4 --seed 11` → `chaos.py reveal gameday-11.sealed` | hidden faults; diagnose from your own telemetry first |

## PostgreSQL (psycopg 3)

| Tool | Use |
|---|---|
| `isorace.py races/write_skew.race --all-levels` | replay an exact interleaving of sessions; shows BLOCKED steps, when they unblock, SQLSTATEs with hints, and a per-level summary. 10 races included: lost update (app-side and atomic), `FOR UPDATE`, write skew, non-repeatable read, phantom, idempotency done wrong/right, deadlock, `SKIP LOCKED` queue |
| `invariants.py invariants/ledger.sql --interval 0.5 --duration 120` | poll rules while you hammer/break things; timestamps every violation; exit 1 if any |
| `explain_diff.py capture before "SELECT …"` · `compare before after` · `show after` | EXPLAIN (ANALYZE, BUFFERS) saved as JSON; flags misestimates, discarded rows, disk sorts, heap fetches, cache misses |

`.race` format: `-- setup` SQL, `-- steps` lines `A: SQL [-> var]` (a captured value is reused as `{var}`, inserted as a SQL literal), `-- check` SQL. `{level}` is filled from `--level` / `--all-levels`.

## Docker profiles

`docker compose -f harness/docker-compose.yml --profile <p> up -d` — `vector` (Postgres 17 + pgvector :5434), `replica` (streaming standby :5433), `pool` (PgBouncer transaction mode :6432), `cache` (Redis), `mq` (RabbitMQ + UI), `sqs` (ElasticMQ), `mqtt` (Mosquitto + websockets), `chaos` (Toxiproxy with proxies for pg/redis/mqtt/rabbit), `obs` (Prometheus scraping `host.docker.internal:8000/metrics`, Grafana, Jaeger with OTLP). Image tags/env names can drift — if a service doesn't start, check its image README first.

## What was verified

The standard-library tools were run end to end while building them: hammer against flaky_server (Nagle stall 61 ms vs 21 ms p50; dropped responses = effects without answers; capacity 503s; dedupe 1 effect + 19 replays); fault_proxy (latency, lost responses ≈ configured rate, blackhole timeouts, resets, outage); chaos set/revert and a seeded game day; bench (list vs set vs dict dedupe: n^2.01 vs n^1.00); all 8 katas against reference solutions, plus greedy coins and the two-pointer trap failing as designed; datagen outputs and answer keys; evidence new/add/run/check/status; fake_llm (429 + Retry-After, injected 503s, malformed answers repeated on identical retries and fixed by a repair turn, truncation at max_tokens, SSE streams and cuts, indirect injection through a tool result, RAG citations, embeddings) — and the client in `tooling/14` against it (with small stand-ins for httpx and pydantic, which weren't installable offline): 300 messages, 8 workers, 45 × 429 and 15 × 503 absorbed, 0 failures. The PostgreSQL tools' parsing, scheduling and reporting were tested with a fake driver; run them against the Compose Postgres before relying on them.
