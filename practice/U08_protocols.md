# U8 · Protocols — Practice

> The tooling chapters each end with a lab; this unit turns those labs into experiments with a number at the end, and then into three projects that are really your CV talking: a card-terminal link over raw TCP (your Bold.co terminal work), real-time payment status (WebSockets/SSE), and a device fleet over MQTT (your IoT background). The fault proxy is the star here — protocols only reveal their character when the network misbehaves.

| | |
|---|---|
| **Chapters** | `tooling/01_tcp_udp_quic.md` … `tooling/06_rpc_grpc.md` |
| **Exam** | `exams/EXAM_tooling.md` — Sections A–D (transport, HTTP/TLS, WebSockets/MQTT, RPC) |
| **Practice day** | P8.1 Terminal ↔ acquirer link, P8.2 Real-time status, P8.3 MQTT fleet (short on time: P8.1 + P8.3) |
| **Feeds pypay** | the "terminal story", real-time payment status, the IoT story for interviews |
| **Setup** | `fault_proxy.py`; Compose profiles `mqtt`; `websockets`, `paho-mqtt` (2.x), `grpcio` + `grpcio-tools`, `openssl`, `curl` |

---

## Drills

### D8.1 — UDP drops, TCP pushes back
- **After:** `tooling/01_tcp_udp_quic.md`
- **Time:** 40 min · **Type:** failure-first · **Tools:** `socket`
- **Question:** What happens when a sender is faster than the receiver, over UDP vs TCP?
- **Predict:** datagrams lost out of 100 000 sent as fast as possible to a receiver with `SO_RCVBUF = 8192` that sleeps 1 ms per message.

**Do**

1. UDP sender/receiver on localhost with sequence numbers; count gaps.
2. The same over TCP (length-prefixed messages); measure how long the sender blocks in `sendall`.

**Record:** UDP loss %; TCP sender throughput and total time.

**Say it:** "UDP has no flow control — when the receive buffer is full the kernel drops; I lost N % on localhost. TCP's receive window makes the sender wait instead. That's why UDP protocols that care (QUIC) rebuild flow control themselves."

### D8.2 — TIME_WAIT by the thousand
- **After:** `tooling/01_tcp_udp_quic.md` (§2 Teardown)
- **Time:** 30 min · **Type:** measurement · **Tools:** `hammer.py --new-conn`, `ss`/`netstat`
- **Question:** Why can a client run out of ports when the server is fine?
- **Predict:** sockets in TIME_WAIT after 5 000 requests with and without keep-alive.

**Do**

```bash
python harness/flaky_server.py --port 8099 &
python harness/hammer.py http://127.0.0.1:8099/x -c 20 -n 5000 --new-conn
netstat -an | grep -c TIME_WAIT        # macOS;  Linux: ss -tan state time-wait | wc -l
python harness/hammer.py http://127.0.0.1:8099/x -c 20 -n 5000; netstat -an | grep -c TIME_WAIT
```

**Record:** both counts; your ephemeral port range (`sysctl net.inet.ip.portrange` / `net.ipv4.ip_local_port_range`).

**Say it:** "The side that closes first keeps the socket in TIME_WAIT for 2×MSL so stray packets can't corrupt a new connection. A client that opens a connection per request piles them up — N thousand in my test — and can exhaust ephemeral ports. Pooling fixes it."

### D8.3 — Conditional requests: caching and optimistic locking over HTTP
- **After:** `tooling/02_http.md`
- **Time:** 45 min · **Type:** build + measurement · **Tools:** FastAPI, `curl`, `hammer.py`
- **Question:** How do ETags save bandwidth *and* prevent lost updates between API clients?
- **Predict:** bytes transferred for 100 GETs of a 50 KB resource with and without `If-None-Match`; what happens when two clients PUT with the same `If-Match`.

**Do**

1. `GET /merchants/{id}/settings` returns `ETag` (hash of the version); handle `If-None-Match` → 304.
2. `PUT` requires `If-Match`; mismatch → 412; missing → 428.
3. Two clients read, both PUT with the same ETag: one 200, one 412.

**Record:** bytes with/without revalidation; the two PUT status codes.

**Say it:** "The same validator does two jobs: `If-None-Match` turns a repeated GET into a 304 with no body, and `If-Match` makes PUT conditional — optimistic concurrency at the HTTP layer, so two dashboards can't overwrite each other."

### D8.4 — What the TLS handshake costs, and what resumption saves
- **After:** `tooling/03_tls.md`
- **Time:** 40 min · **Type:** measurement · **Tools:** `openssl s_client`, `curl -w`
- **Question:** How much latency does TLS add, and what are the three certificate failures you'll actually see?
- **Predict:** `time_appconnect − time_connect` for TLS 1.2 vs 1.3 to the same host.

**Do**

1. `curl -so /dev/null -w '%{time_connect} %{time_appconnect}\n' --tlsv1.2 --tls-max 1.2 https://example.com` × 5, then `--tlsv1.3` × 5.
2. Resumption: `echo | openssl s_client -connect example.com:443 -sess_out s.pem`, then the same with `-sess_in s.pem` — look for `Reused`.
3. Locally: a self-signed cert (`openssl req -x509 …`) served by `python -m http.server` wrapped in TLS — connect with Python `ssl` and read the error; then a hostname mismatch; then an expired cert (`-days 0`… or `faketime`).

**Record:** handshake ms for 1.2/1.3; whether resumption happened; the three error messages.

**Say it:** "TLS 1.3 needs one round trip instead of two, and resumption skips the certificate exchange. In production the failures are almost always chain, hostname or expiry — and I can read each error message."

### D8.5 — WebSockets that miss events
- **After:** `tooling/04_websockets.md`
- **Time:** 45 min · **Type:** failure-first · **Tools:** `websockets`, `fault_proxy.py --reset-after-s`
- **Question:** What happens to pushed events while a client is reconnecting?
- **Predict:** events missed by a client that reconnects every 5 s while the server pushes 20 events/s.

**Do**

1. Server pushes `{"seq": n, …}` to all clients at 20/s. Client connects through `fault_proxy --reset-after-s 5`, reconnects on close, and logs sequence gaps.
2. Add resume: the client sends its last seq on connect; the server replays from a ring buffer of the last 1 000 events.

**Record:** missed events per minute before/after.

**Say it:** "A WebSocket is a stream with no memory: anything pushed during a reconnect is gone — I lost N per minute. Clients send their last sequence number and the server replays from a buffer, or the client re-fetches state over REST."

### D8.6 — MQTT QoS under a flaky link
- **After:** `tooling/05_mqtt.md`
- **Time:** 50 min · **Type:** measurement · **Tools:** Mosquitto (`--profile mqtt`), `paho-mqtt`, `fault_proxy.py`
- **Question:** What do QoS 0, 1 and 2 actually guarantee when connections drop?
- **Predict:** lost and duplicated messages out of 10 000 for each QoS, publishing through a proxy that resets connections at 2 % per chunk.

**Do**

1. `python harness/fault_proxy.py --listen 11884 --target 127.0.0.1:1883 --reset-rate 0.02` (or the Toxiproxy `mosquitto` proxy on :11883).
2. Publisher through the proxy with auto-reconnect, numbered payloads; subscriber connected directly to :1883 with QoS 2.
3. Run for QoS 0, 1, 2; count missing and duplicate numbers.

**Record:** loss/duplicates per QoS; messages/s per QoS.

**Say it:** "QoS 0 lost N %, QoS 1 lost nothing but delivered duplicates, QoS 2 neither — at a lower throughput, because every message needs the four-packet PUBLISH/PUBREC/PUBREL/PUBCOMP exchange (I measured X vs Y msgs/s). And QoS is per hop: publisher-to-broker and broker-to-subscriber are negotiated separately."

### D8.7 — The same RPC as REST/JSON and gRPC/protobuf
- **After:** `tooling/06_rpc_grpc.md`
- **Time:** 50 min · **Type:** strategy comparison · **Tools:** `grpcio`, FastAPI, `hammer.py`
- **Question:** When is gRPC worth it?
- **Predict:** payload bytes and p50 for `GetPayment` returning 20 fields, JSON vs protobuf; behaviour when the client's deadline is 50 ms and the server takes 100 ms.

**Do**

1. `payment.proto` with `GetPayment`; generate stubs; implement server and client.
2. Same data via FastAPI JSON. Measure serialized size and 5 000 sequential calls each.
3. Set a 50 ms deadline on the gRPC call against a slow handler — what does the server see (`context.is_active()`)?

**Record:** bytes, p50/p99 both ways; the deadline status code.

**Say it:** "Protobuf was N× smaller and calls were faster over a persistent HTTP/2 channel, but the bigger win is the contract and deadlines that propagate. For public APIs I still prefer REST/JSON — browsers and partners speak it."

---

## Practice day

### P8.1 — The terminal ↔ acquirer link over raw TCP
- **Type:** failure-first + build · **Time:** 150 min · **Tools:** `fault_proxy.py`, `domain/01_card_payments.md`
- **Question:** "Tell me about the card terminal integration." — answered by building a miniature of it.
- **Hypothesis to write first:** how many messages a naive "one `recv()` = one message" reader mis-parses out of 10 000 through a bandwidth-throttled proxy.

**Build the wrong way.** A TCP "acquirer" that reads messages framed as a 2-byte big-endian length + body (an ISO 8583-like `0100` with a few fields as JSON is fine), answers `0110`. The terminal client sends, then calls `sock.recv(4096)` once and parses.

**Break it.**
```bash
python harness/fault_proxy.py --listen 15000 --target 127.0.0.1:5000 --bandwidth-kbps 64     # fragments
python harness/fault_proxy.py --listen 15000 --target 127.0.0.1:5000 --lose-response-rate 0.05  # lost 0110
python harness/fault_proxy.py --listen 15000 --target 127.0.0.1:5000 --reset-after-s 30        # idle kills
```
Send 10 000 authorizations; count mis-parsed messages, lost responses, and what your client did about them.

**Decisions you make live**

1. Framing: a read loop that accumulates until `length` bytes are available (`readexactly`).
2. Response timeout, and what happens after it: reversal (`0400`) keyed by STAN/RRN, retried until acknowledged (`0410`).
3. Keep-alive: echo/network-management messages (`0800`/`0810`) every N seconds, reconnect on missing echo.
4. Matching responses to requests on one connection: STAN, and what happens if a late `0110` arrives after you sent a reversal.

**Fix and re-measure.** Same three runs. Targets: 0 mis-parsed; every timed-out authorization either confirmed or reversed; reconnects visible in logs.

**Done when**

- [ ] Table: scenario → mis-parsed, timeouts, reversals sent, reversals acknowledged
- [ ] A 60-second answer connecting this to your real terminal work at Bold.co
- [ ] `evidence.py check` passes

**Feeds the lab:** the "unknown outcome" story (proof P5) and your strongest CV narrative.

### P8.2 — Real-time payment status: poll, SSE or WebSocket
- **Type:** strategy comparison · **Time:** 150 min · **Tools:** `hammer.py`, `fault_proxy.py`, FastAPI
- **Question:** "Merchants want to see payment status change live in their dashboard. How?"
- **Hypothesis to write first:** server requests/second and median notification delay for 500 dashboards with polling every 2 s vs SSE vs WebSocket.

**Build.** A status source emitting 50 status changes/s. Three delivery paths: `GET /payments/{id}` polling, `GET /events` SSE (with `id:` lines and `Last-Event-ID` resume), WebSocket with seq resume (from D8.5). A load script simulating 500 dashboards (asyncio).

**Break it.** Measure server requests/s, CPU, notification delay (event time → client receipt). Then put the clients behind `fault_proxy --reset-after-s 20` and count missed events per path.

**Decisions you make live**

1. Which transport for browsers, which for server-to-server (webhooks)?
2. Proxies and load balancers: idle timeouts, HTTP/1.1 connection limits per browser, sticky sessions for WebSockets.
3. Fan-out across multiple API instances (Redis pub/sub? Postgres LISTEN/NOTIFY?).

**Done when**

- [ ] Table: path → server req/s, CPU, p50/p99 delay, missed events under resets
- [ ] The recommendation and when you'd change it
- [ ] `evidence.py check` passes

**Feeds the lab:** pypay's real-time status endpoint choice.

### P8.3 — A device fleet over MQTT
- **Type:** build + game day · **Time:** 150 min · **Tools:** Mosquitto, `paho-mqtt`/`aiomqtt`, `chaos.py`
- **Question:** "Design telemetry and command delivery for 1 000 IoT devices on unreliable networks." (Your IoT background, made concrete.)
- **Hypothesis to write first:** telemetry lost and commands lost during a 30 s broker restart with clean sessions vs persistent sessions.

**Build.** 1 000 simulated devices (asyncio) publishing telemetry every 5 s to `fleet/{id}/telemetry` (QoS 0) and subscribing to `fleet/{id}/cmd` (QoS 1); LWT on `fleet/{id}/status` = `offline` (retained); `online` retained on connect. A backend that tracks online devices and sends commands.

**Break it.**
```bash
python harness/chaos.py docker kill mosquitto --after 60 --restart-after 30 -f harness/docker-compose.yml
```
Also: 100 devices behind `fault_proxy --reset-rate 0.01`.

**Decisions you make live**

1. QoS per topic (telemetry vs commands vs status) and why.
2. Clean vs persistent sessions (`clean_start=False` + session expiry in MQTT 5) for command delivery while offline.
3. Retained messages: what should be retained and what must never be.
4. Topic design and ACLs: can device 7 publish to device 8's command topic?
5. Reconnect storms: 1 000 devices reconnecting at once — jittered backoff.

**Fix and re-measure.** Persistent sessions + QoS 1 for commands; jittered reconnect. Measure commands delivered after the outage, offline detection time via LWT, reconnect spike.

**Done when**

- [ ] Commands delivered after the outage: clean vs persistent sessions
- [ ] Offline detection time (LWT) and reconnect spike with/without jitter
- [ ] `evidence.py check` passes

**Feeds the lab:** your IoT interview story (and `workshop/06_fleetpulse.md` if you build it further).

---

## Exam gate

- [ ] D8.2, D8.5 and D8.6 done
- [ ] P8.1 passes `evidence.py check`, plus one other project
- [ ] Then: Sections A–D of `exams/EXAM_tooling.md` (E–H come after U9)
