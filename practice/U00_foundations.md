# U0 · Foundations — Practice

> The foundations chapters explain what the machine, the bytes, the network and the database actually do. This unit makes you watch each of those things happen: cache misses you can time, money that floats lose, a TCP stall caused by two well-meaning algorithms, a "failed" request that charged the customer anyway. By the exam you'll answer from what you saw.

| | |
|---|---|
| **Chapters** | `foundations/01_how_computers_run_programs.md` … `foundations/07_python_execution_model.md` |
| **Exam** | `exams/EXAM_foundations.md` |
| **Practice day** | P0.1 Money, P0.2 Unknown outcome, P0.3 HTTP from sockets (short on time: P0.1 + P0.2) |
| **Feeds pypay** | ADR-002 (money representation), the acquirer client's timeout/retry policy |
| **Setup** | `practice-lab/` repo with `harness/` copied in. Standard library only — no Docker needed for this unit |

---

## Drills

### D0.1 — The cache line you can time
- **After:** `foundations/01_how_computers_run_programs.md`
- **Time:** 40 min · **Type:** measurement · **Tools:** `bench.py`
- **Question:** Does the order in which you touch memory matter in Python, where everything is a pointer?
- **Predict:** the ratio between summing a list of 10⁷ ints in order and in a shuffled index order.

**Do**

1. In `cache.py` write `make(n, rng)` returning `(values, order)` where `order` is `list(range(n))` and a second generator `make_shuffled` with the order shuffled.
2. `def walk(values, order): return sum(values[i] for i in order)`.
3. `python harness/bench.py cache.py -f walk --gen make --sizes 1e5,1e6,1e7 --repeat 3` then the same with `--gen make_shuffled`.
4. Repeat with `values = array.array("q", …)` (contiguous) instead of a list.

**Record:** ns per element for each of the four runs; the ratio shuffled/ordered at 10⁷.

**Say it:** "Even in Python, random access over a large structure is slower because each int object lives somewhere else on the heap — I measured about N× at ten million elements."

### D0.2 — What a syscall costs
- **After:** `foundations/01_how_computers_run_programs.md`
- **Time:** 30 min · **Type:** measurement · **Tools:** `bench.py`, `strace -c` (Linux) or `dtruss` (macOS, optional)
- **Question:** Why is writing a log line per event with an unbuffered file so slow?
- **Predict:** µs per call for `os.write(fd, b"x")` vs `f.write("x")` on a buffered file object.

**Do**

1. Write three candidates writing 100 000 one-byte records: raw `os.write`, `open(..., buffering=0)`, default buffered `open`.
2. Bench them; then, on Linux, `strace -c -f python yourscript.py` and count `write` calls.

**Record:** time per record for each, number of write syscalls.

**Say it:** "A syscall is a mode switch costing on the order of a microsecond; buffering turns 100 000 of them into a handful. That's why logging libraries buffer, and why `flush()` after every line in a hot loop hurts."

### D0.3 — Lose money with floats
- **After:** `foundations/02_data_representation.md`
- **Time:** 45 min · **Type:** failure-first · **Tools:** `datagen.py money`
- **Question:** How wrong does a float total get, and what does Decimal cost?
- **Predict:** the absolute error of `sum(float(x))` over 1 000 000 CHF amounts, and the slowdown of Decimal vs integer cents.

**Do**

1. `python harness/datagen.py money --n 1000000 --out data/money`.
2. Total CHF three ways: `float`, `Decimal`, integer minor units (parse `"12.34"` → `1234` **without** going through float). Compare with `expected.json`.
3. Time each with `time.perf_counter`. Then try `round(2.675, 2)` and `Decimal("2.675").quantize(Decimal("0.01"))`.

**Record:** float error in rappen; time of each method; whether the float total ever matched.

**Say it:** "Binary floats can't represent 0.10 exactly; over a million rows my total was off by N rappen. I use integer minor units in storage and arithmetic and Decimal only at the edges where I need decimal rounding."

### D0.4 — Three rounding policies, three totals
- **After:** `foundations/02_data_representation.md`
- **Time:** 40 min · **Type:** decision · **Tools:** `datagen.py money` output
- **Question:** When converting EUR to CHF row by row, where and how do you round?
- **Predict:** whether HALF_EVEN and HALF_UP totals differ on 1 000 000 rows, and by roughly how much.

**Do**

1. Reproduce the three numbers in `expected.json` (`round_each_half_even`, `round_each_half_up`, `round_once_at_end`).
2. Write `allocate(total_minor, weights) -> list[int]` (largest-remainder) so that splitting CHF 100.00 three ways sums back to exactly 10 000.
3. Property-check it on 10 000 random cases: the parts always sum to the total and differ by at most 1 from the ideal share.

**Record:** the three totals and their differences; your allocation's worst-case deviation.

**Say it:** "Rounding is a business rule, not a technicality: I showed three defensible totals for the same data. I fix the policy in one place — the Money type — and allocation uses largest remainder so nothing is lost."

### D0.5 — Zürich is not Zürich
- **After:** `foundations/02_data_representation.md`
- **Time:** 30 min · **Type:** failure-first · **Tools:** Python REPL
- **Question:** Why can two identical-looking strings fail an equality check and break a fixed-width field?
- **Predict:** `len()` and `len(s.encode())` for "Zürich" in NFC and NFD form.

**Do**

1. Build both forms with `unicodedata.normalize`; compare with `==`; look them up in a dict.
2. Truncate the UTF-8 bytes of "Müller-Lüdenscheidt" to 10 bytes and decode — read the error.
3. Write `fit_field(name, n_bytes)` that truncates to at most n bytes without splitting a character (the cardholder-name field problem in ISO 8583).

**Record:** the four lengths; the exception text; your function's output for 10 and 11 bytes.

**Say it:** "Characters, code points and bytes are three different counts. I normalize to NFC at the boundary and truncate on character boundaries when a protocol gives me a byte budget."

### D0.6 — The handshake tax
- **After:** `foundations/03_networks_from_scratch.md`
- **Time:** 40 min · **Type:** measurement · **Tools:** `flaky_server.py`, `fault_proxy.py`, `hammer.py`
- **Question:** What does keep-alive save when the network is 25 ms away?
- **Predict:** p50 with and without keep-alive through a proxy adding 25 ms each way.

**Do**

```bash
python harness/flaky_server.py --port 8099 &
python harness/fault_proxy.py --listen 18099 --target 127.0.0.1:8099 --latency-ms 25 &
python harness/hammer.py http://127.0.0.1:18099/x -c 10 -n 500
python harness/hammer.py http://127.0.0.1:18099/x -c 10 -n 500 --new-conn
```

**Record:** p50/p99 both ways, and the difference expressed in round trips.

**Say it:** "A new TCP connection costs a round trip before the first byte; TLS adds one more (TLS 1.3) or two (1.2). Over 25 ms of latency that dominated my p50, which is why clients pool connections."

### D0.7 — The 40-millisecond mystery
- **After:** `foundations/03_networks_from_scratch.md`
- **Time:** 30 min · **Type:** failure-first · **Tools:** `flaky_server.py --nagle`, `hammer.py`
- **Question:** Why does a server that "does nothing" answer in ~40 ms?
- **Predict:** p50 for `--latency-ms 0` with and without `--nagle`.

**Do**

1. `python harness/flaky_server.py --port 8099 --nagle &` → `python harness/hammer.py http://127.0.0.1:8099/x -c 1 -n 200`.
2. Restart without `--nagle`, measure again. Read `setup()` and `_send()` in `flaky_server.py` to see the two differences.

**Record:** both p50s.

**Say it:** "Nagle's algorithm holds back a small segment until the previous one is acknowledged, and the receiver delays its ACK hoping to piggyback it — together that's a ~40 ms stall for a response written in two pieces. Fix: one write, or TCP_NODELAY."

### D0.8 — fsync and group commit
- **After:** `foundations/04_database_internals.md`
- **Time:** 40 min · **Type:** measurement · **Tools:** `bench.py` or plain timing
- **Question:** Why can a database commit thousands of transactions per second when one fsync takes milliseconds?
- **Predict:** records/second with an fsync after every record vs one fsync per 100 records.

**Do**

1. Append 2 000 small JSON records to a file: (a) `flush()+os.fsync()` after each, (b) after every 100, (c) never.
2. Compute records/s for each. (On macOS, `os.fsync` doesn't force the disk cache; try `fcntl.fcntl(fd, fcntl.F_FULLFSYNC)` too and compare.)

**Record:** three throughputs; on macOS the F_FULLFSYNC number.

**Say it:** "Durability costs a flush to stable storage. Databases amortize it — many transactions share one WAL flush (group commit), and `synchronous_commit = off` trades the last few hundred ms of commits for speed."

### D0.9 — NOT IN and the NULL that ate the report
- **After:** `foundations/05_relational_model_sql.md`
- **Time:** 30 min · **Type:** failure-first · **Tools:** `sqlite3` (standard library)
- **Question:** Why does `WHERE id NOT IN (SELECT payment_id FROM refunds)` suddenly return nothing?
- **Predict:** the row count before and after one refund with `payment_id = NULL` is inserted.

**Do**

1. In an in-memory SQLite DB create `payments(id)` with 1..10 and `refunds(payment_id)` with 2 and 5. Run the `NOT IN` query.
2. Insert `NULL` into refunds and run it again. Then rewrite with `NOT EXISTS` and with a `LEFT JOIN … IS NULL`.

**Record:** the three counts.

**Say it:** "`x NOT IN (…, NULL)` is never true under three-valued logic, so one NULL empties the result. I use `NOT EXISTS`, and I make columns NOT NULL unless absence means something."

### D0.10 — The GIL doesn't make your code atomic
- **After:** `foundations/07_python_execution_model.md`
- **Time:** 40 min · **Type:** failure-first · **Tools:** `dis`, `threading`
- **Question:** Can two threads lose increments of a shared counter in CPython?
- **Predict:** lost increments for 8 threads × 100 000 `counter += 1`, then for a version that calls a function between read and write.

**Do**

1. `dis.dis` the increment — find the separate load, add and store.
2. Run version A (`counter += 1`). Then version B: `v = counter; noop(); counter = v + 1`. Then `sys.setswitchinterval(1e-6)` and run both again.
3. Fix with `threading.Lock` and time the cost.

**Record:** lost increments for each run; lock overhead per increment.

**Say it:** "The GIL protects the interpreter's internals, not my read-modify-write. A thread switch can land between the load and the store — I lost N increments in my test — so shared mutable state needs a lock, a queue, or no sharing."

### D0.11 — "It failed" doesn't mean it didn't happen
- **After:** `foundations/06_distributed_systems.md`
- **Time:** 40 min · **Type:** failure-first · **Tools:** `flaky_server.py --drop-response-rate`, `hammer.py`
- **Question:** If a request times out, did the charge happen?
- **Predict:** with a 20 % drop rate on 1 000 requests: how many client errors, and how many effects on the server.

**Do**

```bash
python harness/flaky_server.py --port 8099 --drop-response-rate 0.2 &
python harness/hammer.py http://127.0.0.1:8099/charge -X POST -d '{}' -c 10 -n 1000
curl -s localhost:8099/stats
```
Then write a 15-line client that retries every `disconnected` error once, and check `effects` again.

**Record:** client errors vs `effects` vs `dropped_responses`; effects after your naive retry.

**Say it:** "A timeout is an unknown outcome, not a failure. In my test about 20 % of 'failed' requests had actually been executed, and a blind retry doubled them. The fix is an idempotency key the server honours, or asking the server what happened before retrying."

---

## Practice day

### P0.1 — A Money type that can't lose a rappen
- **Type:** failure-first + build · **Time:** 150 min · **Tools:** `datagen.py money`, `bench.py`, `evidence.py`
- **Question:** "How do you represent money in code and in the database?"
- **Hypothesis to write first:** how far off a float implementation is on 1 000 000 rows; how much slower Decimal is than int.

**Build the wrong way.** `money_float.py`: a `Money` that stores `float` and rounds with `round(x, 2)` when printing. Sum `data/money/amounts.csv` per currency and convert to CHF with `fx.csv`. Commit it.

**Break it.**
```bash
python harness/datagen.py money --n 1000000 --out data/money
python harness/evidence.py run p0-1-money --label float -- python money_float.py data/money
```
Compare every total with `expected.json`. Then write five property tests the float version fails (e.g. `Money("0.1") + Money("0.2") == Money("0.3")`, allocation sums back to the total).

**Decisions you make live** (in `## Decisions`, before the fix)

1. Storage: integer minor units, `Decimal`, or a (units, exponent) pair? What about currencies with 0 or 3 decimals (JPY, BHD)?
2. Where rounding happens and which mode — and who owns that decision.
3. Allocation algorithm for splits and fees.
4. What happens on `CHF + EUR`: exception, implicit conversion, or impossible by type?
5. JSON representation (`"42.50"` string, `4250` int with currency, or both) and why not a float.

**Fix and re-measure.** `money.py`: frozen dataclass, `amount_minor: int`, `currency: str`, constructors `from_str` / `from_minor`, `+ - *` with currency check, `allocate()`, `to_str()`. Re-run the same totals; benchmark int vs Decimal implementations with `bench.py`.

**Failure cases to provoke:** `Money.from_str("1.005")` in CHF (reject or round?), negative zero, `allocate` with a zero weight, 3-decimal currency, a 20-digit amount.

**Done when**

- [ ] Float and int totals table in Measurements, with the error in rappen
- [ ] ≥ 10 property tests (Hypothesis or a seeded loop) pass on the fixed version and ≥ 3 fail on the float one
- [ ] int vs Decimal timing on 1 M rows
- [ ] `evidence.py check` passes

**Feeds the lab:** ADR-002 "Money representation" — paste your numbers into its Consequences.

### P0.2 — Timeouts, retries and the unknown outcome
- **Type:** failure-first + strategy comparison · **Time:** 150 min · **Tools:** `flaky_server.py`, `fault_proxy.py`, `hammer.py`
- **Question:** "Your call to the payment provider timed out. What do you do?"
- **Hypothesis to write first:** duplicate charges per 1 000 payments with a naive "retry 3 times on any error" client when 20 % of responses are lost.

**Build the wrong way.** `client_naive.py`: `authorize(amount)` POSTs to the acquirer with `urllib`/`httpx`, timeout 10 s, retries up to 3 times on *any* exception, no idempotency key. A driver calls it 1 000 times with 20 threads.

**Break it.** Run four scenarios, each against a fresh server (`curl -X POST localhost:8099/reset`):
```bash
python harness/flaky_server.py --port 8099 --drop-response-rate 0.2            # lost answers
python harness/flaky_server.py --port 8099 --error-rate 0.3 --error-status 503  # transient errors
python harness/flaky_server.py --port 8099 --latency-ms 50 --jitter-ms 2000     # slow tail
python harness/fault_proxy.py --listen 18099 --target 127.0.0.1:8099 --blackhole  # hung dependency
```
After each run, compare your client's view (successes, failures) with `/stats` (`effects`, `duplicate_effects`).

**Decisions you make live**

1. Which failures are *safe* to retry (connection refused before sending) vs *unknown* (timeout after sending, disconnect) vs *definitive* (4xx)?
2. Timeout values: derive them from the dependency's measured p99, not a round number. Connect vs read timeouts.
3. Retry policy: max attempts, exponential backoff with jitter, total deadline.
4. For unknown outcomes: idempotency key + retry, or query-then-decide, or reverse?
5. What the caller sees while the outcome is unknown.

**Fix and re-measure.** `client.py`: classified errors, `Idempotency-Key` per logical payment (reused across retries), backoff with full jitter, overall deadline. Re-run all four scenarios with the server in `--dedupe` mode. Target: `duplicate_effects == 0` and every unknown resolved.

**Failure cases to provoke:** the server is down for 30 s (`--outage 5:35`) while 20 threads retry — count requests per second during the outage (retry storm?); then add a retry budget or circuit breaker and compare (the hub's retry-storm simulator shows the same effect).

**Done when**

- [ ] A table: scenario × client version → successes, client-visible failures, server effects, duplicates
- [ ] Your timeout numbers justified from measured latency
- [ ] Requests/s during the outage, before and after the retry budget
- [ ] `evidence.py check` passes

**Feeds the lab:** the pypay acquirer client and proof P5 (unknown outcome).

### P0.3 — HTTP from sockets
- **Type:** build + failure-first · **Time:** 150 min · **Tools:** `hammer.py`, `fault_proxy.py`
- **Question:** "What happens when a request reaches a server? How does a server handle many clients?"
- **Hypothesis to write first:** throughput of a single-threaded blocking server with 50 concurrent clients and 20 ms of work per request.

**Build the wrong way.** `server_v1.py`: `socket.socket`, `bind`, `listen`, `accept` in a loop; read until `\r\n\r\n`, parse the request line and headers, `time.sleep(0.02)`, respond with `Content-Length`; one request per connection; handle one client at a time.

**Break it.**
```bash
python harness/hammer.py http://127.0.0.1:8080/ -c 50 -n 1000 --timeline
python harness/fault_proxy.py --listen 18080 --target 127.0.0.1:8080 --bandwidth-kbps 1 &
#   one slow client through the proxy (curl) + hammer directly: does everyone wait? (slowloris)
```
Also send a request whose headers arrive in two TCP segments (`nc` and type slowly) — does your parser assume one `recv()` = one request?

**Decisions you make live**

1. Concurrency model: thread per connection, thread pool, or `selectors`/asyncio event loop?
2. Timeouts: header read timeout, idle keep-alive timeout, max header size.
3. Keep-alive support and how you know where one request ends (Content-Length).
4. What to do when you're overloaded: queue, reject with 503, or stop accepting?

**Fix and re-measure.** v2 with a bounded thread pool and timeouts; v3 with `selectors` (or asyncio streams). Same hammer runs: throughput, p99, behaviour with one slow client.

**Done when**

- [ ] v1/v2/v3 table: throughput and p99 at -c 50, and with one slowloris client
- [ ] Your parser survives requests split across reads and two requests in one read
- [ ] `evidence.py check` passes

**Feeds the lab:** your answer to "what happens when you type a URL" and the reason uvicorn/gunicorn are configured the way they are in pypay.

---

## Exam gate

- [ ] At least 7 of the 11 drills done, each with its number in an evidence file
- [ ] Two practice-day projects pass `python harness/evidence.py check`
- [ ] Your 60-second answers for P0.1 and P0.2 recorded once in the interview simulator
- [ ] Then: `exams/EXAM_foundations.md`
