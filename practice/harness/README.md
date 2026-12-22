# The Practice Harness

Tools that **break things and measure them**, so every drill and project ends with numbers instead of opinions. You write the code under test; these tools apply the load, inject the faults, and keep the evidence.

Copy this folder into your `practice-lab/` repo as `harness/`. Python 3.10+. Everything is standard library except the three PostgreSQL tools, which need the driver `psycopg` (`uv add "psycopg[binary]"`, or `pip install "psycopg[binary]"`), and the Docker services. The complete setup is in `practice/00_PRACTICE_SYSTEM.md` §4.

```bash
python harness/evidence.py new u01-p1 --unit U1 --project P1.1 --title "Lose money four ways"
docker compose -f harness/docker-compose.yml up -d          # Postgres 17 on :5432 (lab/lab)
export DSN=postgresql://lab:lab@127.0.0.1:5432/lab
```

- `evidence.py new` creates a folder with an empty lab notebook.
- `docker compose -f FILE up -d` starts the services of that file in the background; without a profile that is only PostgreSQL. User, password and database are all called `lab`.
- `DSN` is the connection address that the PostgreSQL tools read from the environment. Each of them also accepts `--dsn`.

Run everything from the folder `practice-lab/`. Every tool prints its own help with `--help`, for example `python harness/hammer.py --help`.

**Which tool for which question?**

| Question | Tool |
|---|---|
| How does my service behave under load or with duplicate requests? | `hammer.py` |
| How does my client behave when a dependency is slow, broken or silent? | `flaky_server.py`, or `fault_proxy.py` in front of a real service |
| Which of two functions is faster, and how does it grow? | `bench.py` |
| What exactly happens when two transactions overlap? | `isorace.py` |
| Does a rule in the database hold during the whole experiment? | `invariants.py` |
| What did my index change? | `explain_diff.py` |
| Can I detect a fault that I don't know about? | `chaos.py gameday` |

**The normal arrangement** is a chain. Each part is one program on its own port:

```text
hammer.py ──▶ your service :8000 ──▶ fault_proxy.py :18099 ──▶ flaky_server.py :8099
 (load)        (code under test)       (bad network)             (bad dependency)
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

**How to read the output.** A real run against a server with 50 ± 30 ms latency:

```bash
python harness/hammer.py http://127.0.0.1:8099/work -c 5 --rps 200 -t 5
```

```text
requests 463  ·  duration 5.08 s  ·  throughput 91.2 req/s
status   201: 463
errors   none
latency        n    p50        p90        p99        max
-------------  ---  ---------  ---------  ---------  ---------
all            463    53.4 ms    77.7 ms    84.1 ms    90.4 ms
2xx/3xx        463    53.4 ms    77.7 ms    84.1 ms    90.4 ms
from schedule  463  1400.5 ms  2435.8 ms  2708.8 ms  2765.1 ms
```

- `throughput` counts all finished requests, including errors. A service that fails fast has a wonderful throughput, so read `status` and `errors` first.
- `p99 84.1 ms` means that 99% of the requests needed 84.1 ms or less.
- `2xx/3xx` contains only successful requests. Compare it with `all` when there are errors.
- The run asked for 200 requests per second, but five workers with 53 ms per request can send only about 5 / 0.053 = 94. The requests queued inside the load generator. The line `from schedule` measures from the moment when each request *should* have been sent. A user who arrives at that moment waits 1.4 s, not 53 ms. Hiding this waiting time is called **coordinated omission**.

**Closed or open loop?** Without `--rps`, each worker waits for its answer before it sends the next request (*closed loop*). If the service gets slower, the load falls automatically. This is good for finding the maximum throughput. With `--rps`, requests start at fixed times, whatever the service does (*open loop*), like independent users. This is better for latency under realistic load. (More: `tooling/11_scalability.md` §8.2.)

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

```bash
curl -s localhost:8099/stats | python -m json.tool                                          # counters, one value per line
curl -s -X POST localhost:8099/admin -d '{"error_rate": 0.5, "latency_ms": 200}'            # change settings live
curl -s -X POST localhost:8099/reset                                                        # counters to zero, settings stay
```

In `/admin`, the names are the flags with `_` instead of `-`. Four details that matter when you interpret the counters:

- An **effect** stands for something real and irreversible, such as a charge on a card. Compare `effects` with the number of logical payments of your client.
- `duplicate_effects` counts only repeated `Idempotency-Key` values. If your client sends no key, the counter stays 0 although customers pay twice.
- Injected errors (`--error-rate`, `--capacity`, `--outage`, `--fail-first`) happen **before** the effect. Only `--drop-response-rate` performs the effect and then hides it.
- With `--dedupe`, a repeated key is answered from memory with status 200, and that answer is never dropped.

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
| `down` | refuse every **new** connection |

```bash
python harness/fault_proxy.py --listen 15432 --target 127.0.0.1:5432      # app connects to :15432
curl -X POST localhost:16432/config -d '{"latency_ms": 200}'
curl localhost:16432/stats
```

`curl -X POST localhost:16432/reset` switches all faults off and sets the counters to zero. A *chunk* is one piece of data as it arrives from the socket, usually one request or one answer. **RST** is the TCP packet that ends a connection abruptly; the program sees `Connection reset`.

⚠️ **Three faults apply only to new connections:** `down`, `blackhole` and `refuse_rate` are checked when a connection is accepted. A client that already has an open connection, for example in a pool, continues to work through it. To see the fault at once, set it before the client starts, use `--new-conn`, or combine it with `reset_after_s`. `reset_after_s` too is read once, when a connection is opened. `bandwidth_kbps` delays a whole chunk and then sends it in one piece; it doesn't split the data.

⚠️ **What the proxy can't simulate.** Your client connects to the proxy on the same machine, so the TCP handshake itself is not delayed. The proxy delays only data. A new plain-HTTP connection therefore looks almost free, while a TLS handshake, which is data for the proxy, is delayed correctly. Drill D0.6 in `practice/U00_foundations.md` shows both.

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
| `kata.py list · show NAME · test NAME sol.py · time NAME sol.py · done NAME` | 8 katas with brute-force oracles; `test` shows the **smallest** failing input (`--max-n 25` tries longer inputs than the default 8, which `lru_cache_ops` needs); `show`/`done` time you |
| `datagen.py pg --rows 5e6` | SQL that makes Postgres build a skewed payments dataset with **no secondary indexes** |
| `datagen.py money` | decimal-string amounts + exact totals (three rounding policies give three answers) |
| `datagen.py recon` | bank vs ledger day with 8 kinds of discrepancy and a sealed answer key |
| `datagen.py events` | at-least-once, locally reordered event stream + the true final balances |
| `datagen.py disputes` | 1 000 labelled payment-dispute messages (~3 % carry prompt injections) + the payments they refer to; labels in a separate file so they never reach a prompt |
| `evidence.py new · add · run · check · status` | the lab notebook; `run` saves output under `results/` and appends the tail to Measurements; `check` gates exams |

**`bench.py`, a complete example.** Two ways to remove duplicates from a list:

```python
import random


def make(n: int, rng: random.Random) -> list[int]:
    return [rng.randrange(n) for _ in range(n)]


def with_list(xs: list[int]) -> list[int]:
    seen: list[int] = []
    for x in xs:
        if x not in seen:                  # walks through the list
            seen.append(x)
    return seen


def with_dict(xs: list[int]) -> list[int]:
    return list(dict.fromkeys(xs))
```

```bash
python harness/bench.py dedupe.py -f with_list -f with_dict --sizes 1e3,2e3,4e3
```

```text
n      with_list  ×prev  with_dict  ×prev
-----  ---------  -----  ---------  -----
1,000    1.08 ms           23.4 µs
2,000    4.32 ms   4.0×    44.9 µs   1.9×
4,000   17.46 ms   4.0×    89.1 µs   2.0×

           with_list: time ∝ n^2.01   ≈ quadratic
           with_dict: time ∝ n^0.96   ≈ linear
```

`×prev` is the ratio to the previous size. The size doubles in each row, so a factor near 4 means quadratic growth, and a factor near 2 linear growth. The last lines say the same as an exponent. Two sizes that are close together, or times below some microseconds, give an unreliable exponent. A cache that becomes too small can raise it as well.

**`datagen.py`** always creates the same data for the same flags and `--seed`, so a "before" and an "after" run see identical input. Open the answer keys (`expected.json`, `answer_key.json`, `labels.json`) only after your program has produced its own result.

**`evidence.py`** is explained with examples in `practice/00_PRACTICE_SYSTEM.md` §5.

## Faults on a schedule

| | |
|---|---|
| `chaos.py set URL '{"latency_ms":800}' --after 10 --duration 30` | change a fault_proxy/flaky_server setting, revert later |
| `chaos.py docker kill worker --after 15 --restart-after 30` · `docker pause postgres --duration 20` | Compose services |
| `chaos.py toxic add postgres latency latency=500 jitter=100` · `toxic clear postgres` | Toxiproxy (profile `chaos`) |
| `chaos.py gameday targets.json --duration 900 --faults 4 --seed 11` → `chaos.py reveal gameday-11.sealed` | hidden faults; diagnose from your own telemetry first |

An example with real output. A load test runs through the proxy, and after two seconds the latency rises by 200 ms in each direction for two seconds. The URL is the proxy's **admin** port, which is the listen port + 1000:

```bash
python harness/chaos.py set http://127.0.0.1:19099 '{"latency_ms": 200}' --after 2 --duration 2 &
python harness/hammer.py http://127.0.0.1:18099/work -c 5 -t 6 --timeline
```

```text
second  requests  5xx+errors  p50       p99
------  --------  ----------  --------  --------
     0        89           0   62.0 ms   84.1 ms
     1        97           0   50.0 ms  279.6 ms
     2        10           0  469.6 ms  496.1 ms
     3        10           0  449.4 ms  491.3 ms
     4        83           0   55.0 ms   85.5 ms
     5       100           0   50.5 ms   79.5 ms
```

The throughput falls to a tenth without a single error. If you alert only on errors, you don't notice this incident.

For a game day, `targets.json` lists what may be broken. The keys are names of your choice, and the values are admin addresses:

```json
{
  "proxies": {"acquirer-network": "http://127.0.0.1:19099"},
  "servers": {"acquirer-api": "http://127.0.0.1:8099"},
  "docker": ["redis"]
}
```

The tool picks faults at random and writes the plan into a `.sealed` file, which is only encoded, not encrypted, so don't look. For each incident write down the start time, what you saw, your diagnosis and what you would do. Then run `reveal` and compare.

`docker kill` ends a container at once, as in a crash. `docker pause` freezes it: connections stay open and nothing answers, which is often the harder case for your client. Run these two from the folder of the Compose file, or add `--file harness/docker-compose.yml`. For a service in a profile, name the profile in the same terminal first, for example `export COMPOSE_PROFILES=mq` for `rabbitmq` or `COMPOSE_PROFILES=cache` for `redis`. Otherwise Compose answers `no such service`.

## PostgreSQL (psycopg 3)

| Tool | Use |
|---|---|
| `isorace.py races/write_skew.race --all-levels` | replay an exact interleaving of sessions; shows BLOCKED steps, when they unblock, SQLSTATEs with hints, and a per-level summary. 10 races included: lost update (app-side and atomic), `FOR UPDATE`, write skew, non-repeatable read, phantom, idempotency done wrong/right, deadlock, `SKIP LOCKED` queue |
| `invariants.py invariants/ledger.sql --interval 0.5 --duration 120` | poll rules while you hammer/break things; timestamps every violation; exit 1 if any |
| `explain_diff.py capture before "SELECT …"` · `compare before after` · `show after` | EXPLAIN (ANALYZE, BUFFERS) saved as JSON; flags misestimates, discarded rows, disk sorts, heap fetches, cache misses |

`.race` format: `-- setup` SQL, `-- steps` lines `A: SQL [-> var]` (a captured value is reused as `{var}`, inserted as a SQL literal), `-- check` SQL. `{level}` is filled from `--level` / `--all-levels`.

⚠️ **The race files delete tables.** They start with `DROP TABLE IF EXISTS acct` (or `idem`, `jobs`, `pay`, `payouts`). Run them in a database of their own, so that they can't destroy the table of an experiment:

```bash
docker compose -f harness/docker-compose.yml exec postgres createdb -U lab race
python harness/isorace.py harness/races/lost_update.race --all-levels --dsn postgresql://lab:lab@127.0.0.1:5432/race
```

**How to read `isorace.py`.** This is the form of the output (illustrative times):

```text
=== Lost update: two clerks read the balance, compute in the app, write it back   [REPEATABLE READ] ===
      6 ms A  5  UPDATE acct SET balance = 100 - 30 WHERE id = 1    ok
    307 ms B  6  UPDATE acct SET balance = 100 - 50 WHERE id = 1    ⏳ BLOCKED (waiting for a lock)
    309 ms A  7  COMMIT                                             ok
    310 ms   ↳ B step 6 unblocked after 303 ms: ERROR 40001: could not serialize access due to concurrent update   ← serialization_failure — retry the whole transaction
    311 ms B  8  COMMIT                                             ok
check  final=70  correct=20
```

A and B are two database sessions, and the number is the step in the file. A step that has not finished after 300 ms (`--block-ms`) is shown as blocked, and the script continues with the next step. The `COMMIT` of B prints `ok` although its transaction had failed: PostgreSQL then performs a rollback. With `--all-levels`, a table at the end summarises the errors (`B6:40001` = session B, step 6), the number of blocked steps, and the check for each level.

**Your own race** is a text file with the same three sections. Two rules: the steps run strictly in the written order, so write the interleaving that you fear; and a session that is blocked can't execute a later step until it is released.

**How to read `invariants.py`.** Each named query returns the rows that *break* its rule, so no rows means "holds". The tool prints a line when a rule breaks and another one when it holds again, then a table with the number of polls and violations. A violation shorter than `--interval` can be missed. Put a final check after the experiment with `--once`.

**How to read `explain_diff.py`.** The plan is a tree, with the innermost step at the bottom. `rows est 270,000 / actual 0` compares the planner's guess with reality. `⚑` marks typical problems. `compare` shows `shared hit blocks` (pages of 8 KB found in PostgreSQL's cache) and `shared read blocks` (pages from outside the cache). The flags `--dsn` and `--dir` belong before the word `capture`, and `--runs`, `--cold` and `--setup` after the query.

## Docker profiles

`docker compose -f harness/docker-compose.yml --profile <p> up -d` — `vector` (Postgres 17 + pgvector :5434), `replica` (streaming standby :5433), `pool` (PgBouncer transaction mode :6432), `cache` (Redis), `mq` (RabbitMQ + UI), `sqs` (ElasticMQ), `mqtt` (Mosquitto + websockets), `chaos` (Toxiproxy with proxies for pg/redis/mqtt/rabbit), `obs` (Prometheus scraping `host.docker.internal:8000/metrics`, Grafana, Jaeger with OTLP). Image tags/env names can drift — if a service doesn't start, check its image README first.

A **profile** is a group of optional services. You can combine several: `--profile cache --profile chaos`. Useful commands, all with the same `-f harness/docker-compose.yml`:

| Command | Effect |
|---|---|
| `ps` | list the running services and their ports |
| `logs postgres` | messages of one service; the first thing to read when it doesn't start |
| `exec postgres psql -U lab lab` | open a database prompt inside the container |
| `stop` | stop the services, keep everything |
| `down` | remove the containers, **keep** the data |
| `down -v` | remove the containers **and all data** |

For services in a profile, repeat the `--profile` flag with `stop` and `down`; otherwise Compose ignores them.

| Service | From your computer | From another container |
|---|---|---|
| PostgreSQL | `127.0.0.1:5432` | `postgres:5432` |
| Replica | `127.0.0.1:5433` | `postgres-replica:5432` |
| PgBouncer | `127.0.0.1:6432` | `pgbouncer:6432` |

## What was verified

- **Standard-library tools:** run end to end on Linux, including all eight katas with reference solutions. On macOS, expect other times; the ratios should be similar.
- **PostgreSQL tools** (`isorace.py`, `invariants.py`, `explain_diff.py`): tested only with a stand-in for the driver. Before you rely on them, run `lost_update.race` with `--all-levels` and compare the final balances with the table in drill D1.1 (`practice/U01_databases.md`).

## When something doesn't work

| Message | Reason and solution |
|---|---|
| `Address already in use` | An old process has the port. `lsof -i :8099` shows it; stop it with `kill <PID>` |
| `command not found: python` | The virtual environment isn't active: `source .venv/bin/activate` |
| `psycopg 3 is required` | The same, or the package is missing: `uv add "psycopg[binary]"` |
| `Connection refused` on 5432 | The container isn't running or is still starting: `docker compose -f harness/docker-compose.yml ps` |
| `port is already allocated` | Another PostgreSQL uses 5432, for example a lab container of a chapter: `docker ps`, then `docker stop <name>` |
| hammer reports many `disconnected` against your own server | Your server closes the connection without the header `Connection: close`, so the next request goes into a dead connection |
| hammer shows a maximum near 1,000 ms with `--new-conn` | The server's queue for new connections was full. The kernel dropped the first packet, and the client sent it again after one second |
| `Too many open files` | Too many connections for the shell's limit: `ulimit -n 4096` in the same terminal |
| `could not resize shared memory segment` | Docker's 64 MB of shared memory are too small for a parallel plan: `--setup "SET max_parallel_workers_per_gather = 0"` |
| `replica`: `insufficient parameter settings` | The replica was started with a lower `max_connections` than the primary. Copy the current `config/pg-replica.sh`, remove the replica's container and volume, and start it again |
