# U8 · Protocols — Practice

> The tooling chapters each end with a lab; this unit turns those labs into experiments with a number at the end, and then into three projects close to your CV: a card-terminal link over raw TCP (a miniature of what stands behind the POS terminals you work with at Bold.co), real-time payment status (WebSockets/SSE), and a device fleet over MQTT (the protocol of AWS IoT Core). The fault proxy is the star here — protocols only reveal their character when the network misbehaves.

| | |
|---|---|
| **Chapters** | `tooling/01_tcp_udp_quic.md` … `tooling/06_rpc_grpc.md` |
| **Exam** | `exams/EXAM_tooling.md` — Sections A–D (transport, HTTP/TLS, WebSockets/MQTT, RPC) |
| **Practice day** | P8.1 Terminal ↔ acquirer link, P8.2 Real-time status, P8.3 MQTT fleet (short on time: P8.1 + P8.3) |
| **Feeds pypay** | the "terminal story", real-time payment status, the IoT story for interviews |
| **Setup** | `fault_proxy.py`; Compose profiles `mqtt`; `websockets`, `paho-mqtt` (2.x), `grpcio` + `grpcio-tools`, `openssl`, `curl` |

---

## Drills

### Setup for the whole unit (once)

You need the lab setup of `practice/00_PRACTICE_SYSTEM.md` §4. Install the packages of this unit in `practice-lab/`:

```bash
uv add fastapi uvicorn httpx websockets paho-mqtt "aiomqtt<3" grpcio grpcio-tools
```

Three things help in every drill:

- **The fault proxy.** `fault_proxy.py --listen A --target 127.0.0.1:B` accepts connections on port A, forwards everything to port B, and disturbs it as you ask. Its admin address is port A + 1000: `curl localhost:19765/stats` shows how many connections were cut. A *chunk* is one piece of data that arrives at the proxy, usually one small message.
- **A Linux container** for commands that macOS doesn't have, such as `ss`, or that behave differently there, such as `openssl` (macOS ships LibreSSL under this name). It sees the current folder as `/work`:

```bash
docker run --rm -it -v "$PWD":/work -w /work python:3.14 bash
apt-get update && apt-get install -y iproute2        # inside the container: gives you `ss`
```

- **More file descriptors.** Each connection needs one, and macOS allows only 256 per process by default. Run `ulimit -n 4096` in the terminal before drills with many connections.

**In zsh** (the default shell of macOS), run `setopt interactivecomments` once in each terminal. Without it, zsh doesn't accept the comments after `#` in the commands below.

Create the evidence file before each drill, for example `python harness/evidence.py new u08-d8-1 --drill --unit U8 --project D8.1 --title "UDP drops, TCP pushes back"`, and put your code into that folder.

**About the numbers in the "Expected results" blocks.** They were measured in a small Linux virtual machine. Where a stand-in was used or the result is only calculated, the block says so. The ratios and the reasons should be the same for you. If a "Say it" text contains a measured number, replace it with your own before you use it.

### D8.1 — UDP drops, TCP pushes back
- **After:** `tooling/01_tcp_udp_quic.md`
- **Time:** 40 min · **Type:** failure-first · **Tools:** `socket`
- **Question:** What happens when a sender is faster than the receiver, over UDP vs TCP?
- **Predict:** datagrams lost out of 100 000 sent as fast as possible to a receiver with `SO_RCVBUF = 8192` that sleeps 1 ms per message.

**Background.** The kernel keeps received data in a **receive buffer** until your program reads it. `SO_RCVBUF` sets its size. If the program is slower than the network, the buffer fills up, and then the two protocols differ. UDP has no way to tell the sender, so the kernel throws new datagrams away. TCP tells the sender in every acknowledgement how much space is left (the **receive window**). When it is zero, the sender's kernel stops sending, its own buffer fills, and `sendall` blocks. This is called **flow control**. (More: `tooling/01_tcp_udp_quic.md` §3.2 and §4.2.)

**Do**

1. Write `udp.py`. One thread receives, the main thread sends. Each message has 100 bytes and begins with a 4-byte number, `n.to_bytes(4, "big")`:

```text
receiver:  socket UDP, SO_RCVBUF = 8192, bind to ("127.0.0.1", 0), timeout 1 s
           loop: recv → append the number to a list → time.sleep(0.001); stop at the timeout
sender:    for n in range(100_000): sendto(...)          without any pause
at the end: print the seconds for sending, how many arrived, the loss in %, and the first missing number
```

2. Ask the kernel for the real buffer size: `sock.getsockopt(socket.SOL_SOCKET, socket.SO_RCVBUF)`.
3. Write `tcp.py` with the same slow receiver. TCP has no message boundaries, so put a 4-byte length in front of each message and read exactly that many bytes. Send only **10,000** messages. (Calculate first why 100,000 would be annoying.) Add up the time that the sender spends inside `sendall`.
4. Run the UDP version again without the `sleep` in the receiver.

**Record**

| Version | sent | received | loss | time of the sender |
|---|---|---|---|---|
| UDP, 1 ms per message | 100,000 | | | |
| UDP, no pause | 100,000 | | | |
| TCP, 1 ms per message | 10,000 | | | |

<details markdown="1">
<summary><strong>Expected results and why</strong> (open after measuring)</summary>

| Version | sent | received | loss | time of the sender |
|---|---|---|---|---|
| UDP, 1 ms per message | 100,000 | 166 | **99.83%** | 0.18 s |
| UDP, no pause | 100,000 | 99,987 | 0.01% | 0.51 s |
| TCP, 1 ms per message | 10,000 | 10,000 | 0 | **11.4 s**, all of it in `sendall` |

- **UDP:** the sender finished in 0.18 s. In that time the receiver could read about 160 messages, plus the few in the buffer (18 fitted here). The rest was thrown away. No call returned an error, on either side.
- **The buffer** was 16,384 bytes, because Linux doubles the requested value for its own bookkeeping. Each datagram costs more than its 100 bytes.
- **TCP:** about 880 messages per second, the speed of the receiver. (1 ms of sleep takes a little longer than 1 ms in reality.) The sender was slowed down without knowing why. 100,000 messages would take almost two minutes.
- **Even the fast UDP receiver lost some.** One short pause of the thread is enough.

</details>

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. Set `SO_RCVBUF` on the *receiving* socket, before `bind`. For TCP set it on the listening socket; the accepted socket inherits it.
2. A UDP receiver never learns that the sender has finished. That is why it needs the timeout.
3. `recv(n)` on TCP may return fewer than n bytes. Repeat until you have all of them.

</details>

**If it doesn't work:** `OSError: No buffer space available` in the sender on macOS → the *sending* buffer is full, which Linux handles by waiting. Catch it, count it as lost, and continue.

**Conclude:** "it works on localhost" doesn't mean that nothing is lost. A UDP protocol must number its messages, or the loss stays invisible.

**Say it:** "UDP has no flow control — when the receive buffer is full the kernel drops; I lost N % on localhost. TCP's receive window makes the sender wait instead. That's why UDP protocols that care (QUIC) rebuild flow control themselves."

### D8.2 — TIME_WAIT by the thousand
- **After:** `tooling/01_tcp_udp_quic.md` (§2 Teardown)
- **Time:** 30 min · **Type:** measurement · **Tools:** `hammer.py --new-conn`, `ss`/`netstat`
- **Question:** Why can a client run out of ports when the server is fine?
- **Predict:** sockets in TIME_WAIT after 5 000 requests with and without keep-alive.

**Background.** After a TCP connection is closed, the side that closed **first** keeps a small entry in the kernel for some time, in the state `TIME_WAIT`: 60 s on Linux, usually 30 s on macOS. So late packets of the old connection can't be mistaken for data of a new one. While it exists, this client port can't be used again for the same server address and port. For each outgoing connection the kernel takes a free port from the **ephemeral range**. (More: `tooling/01_tcp_udp_quic.md` §2, "Teardown and TIME_WAIT", and §2.4.)

`hammer.py` keeps one connection per worker open. With `--new-conn` it opens a new one for each request and closes it after the answer, so here the *client* closes first.

**Do**

```bash
python harness/flaky_server.py --port 8099 &
netstat -an | grep -c TIME_WAIT
python harness/hammer.py http://127.0.0.1:8099/x -c 20 -n 5000
netstat -an | grep -c TIME_WAIT
python harness/hammer.py http://127.0.0.1:8099/x -c 20 -n 5000 --new-conn
netstat -an | grep -c TIME_WAIT
```

`netstat -an` lists all sockets, and `grep -c` counts the lines with the word. On Linux, use `ss -Htan state time-wait | wc -l`.

1. Run the counting command *immediately* after each hammer run.
2. Find out which side owns the entries. The output has two address columns, local and remote. If the remote one is `127.0.0.1:8099`, the entry belongs to the client.
3. Read your port range: `sysctl net.inet.ip.portrange.first net.inet.ip.portrange.last` on macOS, `cat /proc/sys/net/ipv4/ip_local_port_range` on Linux.
4. Calculate: ports / seconds in TIME_WAIT = new connections per second that one client can open to one server address, for a long time.
5. Count again after 90 s.

**Record**

| | before | after keep-alive | after `--new-conn` | 90 s later |
|---|---|---|---|---|
| TIME_WAIT | | | | |
| requests/s, maximum latency | – | | | – |

Port range: ____ to ____ → ____ ports → ____ new connections per second.

<details markdown="1">
<summary><strong>Expected results and why</strong> (open after measuring)</summary>

| | before | after keep-alive | after `--new-conn` | 90 s later |
|---|---|---|---|---|
| TIME_WAIT | 1 | 21 | **4,943** | about 0 |
| requests/s, maximum latency | – | 13,189, 8 ms | 4,095, **1,216 ms** | – |

- With keep-alive there were 20 workers and 20 connections, so 20 new entries for 5,000 requests.
- With `--new-conn` there is almost one entry per request, all on the client side. The server's port 8099 is not used up, because the server doesn't choose new ports.
- **The arithmetic** for Linux: 60999 − 32768 + 1 = 28,232 ports / 60 s ≈ 470 new connections per second. On macOS, 49152 to 65535 are 16,384 ports, and with 30 s that is about 546 per second. In a short test you can be faster, because the range is still empty.
- **The maximum of 1.2 s** is another effect: the server's queue for new connections was full, the kernel dropped the first packet, and the client repeated it after one second.

</details>

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. Far fewer entries on macOS than expected? The systems differ in how they treat connections to the own machine. Repeat the drill in the Linux container from the setup, with server and hammer in the same container.
2. `Can't assign requested address` (macOS) or `Cannot assign requested address` (Linux) is the error when the ports are used up. On macOS, provoke it with `-n 40000 --new-conn`, and wait a minute afterwards. On Linux the same command finishes without an error, because for connections to the own machine the kernel may use such a port again after one second (`cat /proc/sys/net/ipv4/tcp_tw_reuse` prints `2`). Towards another computer, the limit from step 4 is real.

</details>

**Conclude:** when a service gets this error, look for the client that opens a connection for each request, for example `httpx.get(...)` in a loop instead of one shared `httpx.Client`. Changing kernel settings treats the symptom.

**Say it:** "The side that closes first keeps the socket in TIME_WAIT for 2×MSL so stray packets can't corrupt a new connection. A client that opens a connection per request piles them up — N thousand in my test — and can exhaust ephemeral ports. Pooling fixes it."

### D8.3 — Conditional requests: caching and optimistic locking over HTTP
- **After:** `tooling/02_http.md`
- **Time:** 45 min · **Type:** build + measurement · **Tools:** FastAPI, `curl`, `hammer.py`
- **Question:** How do ETags save bandwidth *and* prevent lost updates between API clients?
- **Predict:** bytes transferred for 100 GETs of a 50 KB resource with and without `If-None-Match`; what happens when two clients PUT with the same `If-Match`.

**Background.** An **ETag** is a response header with a short label for the current version of a resource, for example `"7"` (the quotes belong to it). The client sends it back in one of two headers:

- `If-None-Match: "7"` with a GET means "send the body only if the version is *not* 7". If nothing has changed, the server answers `304 Not Modified` without a body.
- `If-Match: "7"` with a PUT means "write only if the version is *still* 7". Otherwise the server answers `412 Precondition Failed`. This prevents the **lost update**: two people load the same settings, both save, and the second save silently destroys the first.

With `428 Precondition Required` the server refuses a PUT without a condition. (More: `tooling/02_http.md` §3 and §3.4. The lab in §6 of that chapter contains a similar application with one weakness. Here you measure the weakness and remove it.)

**Do**

1. Write `settings_api.py` (in your drill folder) with FastAPI. Keep one merchant in memory: `version = 7` and a dictionary with a phone number and a filler text of 50,000 characters. `GET /merchants/{id}/settings` returns the settings and `ETag: "<version>"`, or `304`.
2. `PUT` on the same path: no `If-Match` → 428; not the current version → 412; otherwise store it, increase the version, and return the new ETag. First write it as check, then `time.sleep(0.002)` (it stands for the database call), then write. Declare the handler with `def`, so that FastAPI uses several threads.
3. Start it with `uvicorn settings_api:app --app-dir u08-d8-3 --port 8000` and measure the bytes. `curl` prints with `-w` the size of headers and body for each request, and `awk` adds them up:

```bash
U=http://127.0.0.1:8000/merchants/1/settings
total() { awk '{h += $1; b += $2} END {print "headers", h, "bytes, bodies", b, "bytes"}'; }
for i in $(seq 100); do curl -s -o /dev/null -w '%{size_header} %{size_download}\n' $U; done | total
for i in $(seq 100); do curl -s -o /dev/null -w '%{size_header} %{size_download}\n' -H 'If-None-Match: "7"' $U; done | total
```

4. Two clients one after the other: send the same PUT twice with `If-Match: "7"`.

```bash
for phone in 111 222; do
  curl -s -o /dev/null -w '%{http_code}\n' -X PUT -H 'Content-Type: application/json' -H 'If-Match: "7"' \
    -d "{\"phone\": \"$phone\"}" $U
done
```

5. Now at the same time. Restart the server, so that the version is 7 again, and let 20 clients write together:

```bash
python harness/hammer.py $U -X PUT -d '{"phone": "{i}"}' -H 'If-Match: "7"' -c 20 -n 20
```

6. Make check and write **one atomic step** and repeat step 5 with a fresh server.

**Record**

| | header bytes | body bytes |
|---|---|---|
| 100 × GET | | |
| 100 × GET with `If-None-Match` | | |

| PUT with the same `If-Match` | 200 | 412 |
|---|---|---|
| two, one after the other | | |
| 20 at once, check then write | | |
| 20 at once, atomic | | |

<details markdown="1">
<summary><strong>Expected results and why</strong> (open after measuring)</summary>

Measured with a stand-in on `http.server`:

| | header bytes | body bytes |
|---|---|---|
| 100 × GET | 15,900 | 5,002,600 |
| 100 × GET with `If-None-Match` | 11,400 | **0** |

| PUT with the same `If-Match` | 200 | 412 |
|---|---|---|
| two, one after the other | 1 | 1 |
| 20 at once, check then write | **15** | 5 |
| 20 at once, atomic | 1 | 19 |

- Revalidation still costs a round trip and the headers, so it saves bytes and not latency. The server may also save the work of building the body, but only if it can find out the version cheaply.
- In the middle row, 15 clients were told "200, saved", and 14 of these updates are lost. All 15 read version 7 before the first one had increased it. The protocol was used correctly, and the implementation had a race. Step 4 alone would never have shown it.

</details>

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. In memory, one `threading.Lock` around check and write is enough.
2. With a database there is no need for a lock: `UPDATE merchants SET …, version = version + 1 WHERE id = %s AND version = %s`. If the row count is 0, answer 412.
3. A counter is the best source for the ETag if you have one. A hash of the body works too, but you must build the body first. The time of the last change is dangerous: two changes in the same millisecond look equal.

</details>

**If it doesn't work:** all PUTs give `422` → the JSON or the `Content-Type` is wrong. All give `412` → the version is no longer 7; restart the server. More than one 200 in step 5 is the expected result there, and an error only in step 6.

**Conclude:** `If-Match` moves the version check from your user interface into the contract of the API. The guarantee is only as good as the atomic step behind it.

**Say it:** "The same validator does two jobs: `If-None-Match` turns a repeated GET into a 304 with no body, and `If-Match` makes PUT conditional — optimistic concurrency at the HTTP layer, so two dashboards can't overwrite each other. The check and the write must be one atomic step: my first version let 15 of 20 simultaneous writers through."

### D8.4 — What the TLS handshake costs, and what resumption saves
- **After:** `tooling/03_tls.md`
- **Time:** 40 min · **Type:** measurement · **Tools:** `openssl s_client`, `curl -w`
- **Question:** How much latency does TLS add, and what are the three certificate failures you'll actually see?
- **Predict:** `time_appconnect − time_connect` for TLS 1.2 vs 1.3 to the same host.

**Background.** TLS encrypts a TCP connection and proves the server's identity with a **certificate**: a public key plus names, signed by a **CA** (certificate authority) that the client trusts. Before the first byte of HTTP, client and server run a **handshake**. In TLS 1.3 it takes one round trip, in TLS 1.2 two. If the client comes back, it can present a **session ticket** from last time. This is **resumption**: the certificate is not sent again. (More: `tooling/03_tls.md` §2.2, §2.3 and §3.)

**Do**

1. *A real server.* `curl` measures the time from the start to the end of each phase. `time_connect` is the end of the TCP handshake and `time_appconnect` the end of the TLS handshake. `--tls-max 1.2` forbids the newer version:

```bash
W='tcp %{time_connect}  tls %{time_appconnect}\n'
for i in 1 2 3 4 5; do curl -so /dev/null -w "1.2  $W" --tlsv1.2 --tls-max 1.2 https://example.com; done
for i in 1 2 3 4 5; do curl -so /dev/null -w "1.3  $W" --tlsv1.3 https://example.com; done
```

Calculate `tls − tcp` for each line and take the median. Compare it with the round trip time, which is about `time_connect` minus the time for DNS.

2. *The same with a known distance.* On macOS, do steps 2 to 4 inside the Linux container from the setup, all in one shell: it has `curl` and OpenSSL 3, and the commands with `&` run in the background. Define `W` again there. Create the certificates with the script `make_pki.sh` from `tooling/03_tls.md` §5, exercise 1, in the folder `u08-d8-4/`. It makes a small CA (`root.crt`), a certificate for `*.lab.test` and an expired one. Then put the fault proxy with 25 ms per direction, so 50 ms per round trip, in front of a local TLS server. `--resolve` tells curl to use `127.0.0.1` for the invented name:

```bash
cd u08-d8-4 && bash make_pki.sh
openssl s_server -accept 9443 -cert server.crt -cert_chain inter.crt -key server.key -www > /dev/null &
python ../harness/fault_proxy.py --listen 19443 --target 127.0.0.1:9443 --latency-ms 25 &
lab() { curl -so /dev/null --cacert root.crt --resolve api.lab.test:19443:127.0.0.1 "$@" https://api.lab.test:19443/; }
lab -w "1.2  $W" --tlsv1.2 --tls-max 1.2
lab -w "1.3  $W" --tlsv1.3
```

3. *Resumption.* `-sess_out` saves the ticket and `-sess_in` uses it. In TLS 1.3 the ticket arrives *after* the handshake, so the connection must stay open for a moment, which is the job of `sleep`:

```bash
session() { openssl s_client -connect 127.0.0.1:19443 -servername api.lab.test -CAfile root.crt "$@" 2>/dev/null; }
(sleep 1) | session -sess_out s.pem | grep -E '^(New|Reused)|handshake has read'
(sleep 1) | session -sess_in s.pem | grep -E '^(New|Reused)|handshake has read'
```

4. *The certificate errors.* Create a self-signed certificate too, and save this server as `tls_files.py`:

```bash
openssl req -x509 -newkey rsa:2048 -nodes -days 30 -subj "/CN=api.lab.test" \
  -addext "subjectAltName=DNS:api.lab.test" -keyout self.key -out self.crt
```

```python
"""A TLS file server for the lab. Usage: python tls_files.py CERT KEY PORT"""
import ssl
import sys
from http.server import HTTPServer, SimpleHTTPRequestHandler

context = ssl.create_default_context(ssl.Purpose.CLIENT_AUTH)     # settings for the server side
context.load_cert_chain(sys.argv[1], sys.argv[2])
server = HTTPServer(("127.0.0.1", int(sys.argv[3])), SimpleHTTPRequestHandler)
server.socket = context.wrap_socket(server.socket, server_side=True)
print(f"{sys.argv[1]} on port {sys.argv[3]}", flush=True)
server.serve_forever()
```

```bash
python tls_files.py server.chain.crt server.key 9444 &
python tls_files.py expired.chain.crt expired.key 9445 &
python tls_files.py self.crt self.key 9446 &
```

It serves the files of the current folder, so also the test keys, but only to your own machine. Stop it afterwards.

5. Write the client `check.py` with a function `try_connect(port, host, ca) -> str`. It returns `ok` and the TLS version, or the error message. Call it four times: port 9446 (self-signed), 9444 with the right name, 9444 with the name `api.other.test`, and 9445 (expired). Use `ca="root.crt"` each time.

**Record**

| Server | TLS 1.2: `tls − tcp` | TLS 1.3: `tls − tcp` | difference in round trips |
|---|---|---|---|
| example.com | | | |
| local, 50 ms round trip | | | |

Resumption: bytes read, full ____ / resumed ____. The three error messages: ____

<details markdown="1">
<summary><strong>Expected results and why</strong> (open after measuring)</summary>

| Server | TLS 1.2 | TLS 1.3 | difference |
|---|---|---|---|
| a real server 80 ms away (from `tooling/03_tls.md` §2.2) | 177 ms | 91 ms | one round trip |
| local, 50 ms round trip | 113 ms | 58 ms | one round trip |

Each value is the number of round trips × 50 ms, plus 5 to 15 ms for the calculations. (`time_connect` is almost 0 here, because the proxy is on your machine and can't delay the TCP handshake.)

```text
SSL handshake has read 1225 bytes and written 394 bytes
New, TLSv1.3, Cipher is TLS_AES_256_GCM_SHA384
SSL handshake has read 241 bytes and written 665 bytes
Reused, TLSv1.3, Cipher is TLS_AES_256_GCM_SHA384
```

Resumption in TLS 1.3 saves bytes and CPU time, but **not a round trip**. Only 0-RTT does that, and its first data can be replayed.

```text
9446  self-signed certificate
9444  ok TLSv1.3
9444  Hostname mismatch, certificate is not valid for 'api.other.test'.
9445  certificate has expired
```

There is a fourth message that you will meet in practice, `unable to get local issuer certificate`: the server forgot to send the intermediate certificate. Serve `server.crt` instead of `server.chain.crt` to see it.

</details>

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. `ssl.create_default_context(cafile=ca)` makes a client context that checks everything. `context.wrap_socket(raw, server_hostname=host)` runs the handshake and compares the name.
2. Catch `ssl.SSLCertVerificationError` and return its attribute `verify_message`.
3. With `openssl s_client`, always read the line `Verify return code`. The program continues after a failed check.

</details>

**If it doesn't work:** `Reused` never appears on macOS → that is LibreSSL. Use the container from the setup, or OpenSSL from Homebrew. example.com gives `tls 0.000000` → the connection failed; run it without `-so /dev/null` and with `-v`. `expired` is accepted → less than a second has passed since you created it.

**Conclude:** the handshake is paid per *connection*. So the first optimisation is to keep connections open, the second is TLS 1.3, and only then comes resumption. For the errors, never use `verify=False`: each of the three has a real fix.

**Say it:** "TLS 1.3 needs one round trip instead of two, and resumption skips the certificate exchange. In production the failures are almost always chain, hostname or expiry — and I can read each error message."

### D8.5 — WebSockets that miss events
- **After:** `tooling/04_websockets.md`
- **Time:** 45 min · **Type:** failure-first · **Tools:** `websockets`, `fault_proxy.py --reset-after-s`
- **Question:** What happens to pushed events while a client is reconnecting?
- **Predict:** events missed by a client that reconnects every 5 s while the server pushes 20 events/s.

**Background.** A **WebSocket** is one long TCP connection over which both sides send messages at any time. It has no memory. If the server pushes an event while the client is reconnecting, the event goes to nobody. To repair that, both sides need two things: a **sequence number** on each event, and a **replay buffer** on the server with the last N events. The client says after each connect "I have seen everything up to 41", and the server continues with 42. (More: `tooling/04_websockets.md` §5.5. That section also contains a complete server and client. Try it yourself first and use them to compare.)

How many events you lose depends on the *time without a connection*, not on the number of disconnects. A client that reconnects at once loses almost nothing on localhost, and that would hide the problem. Real clients wait before they reconnect, so yours waits a random time between 0 and 2 s.

**Do**

1. Write `server.py` with the library `websockets` on port 8765. One task creates an event `{"seq": n}` every 50 ms, so 20 per second, and sends it to all connected clients:

```text
serve(handler, "127.0.0.1", 8765)      from websockets.asyncio.server
handler(ws):   add ws to a set → wait until it is closed → remove it
producer():    every 50 ms: seq += 1, broadcast(clients, json)     from websockets.asyncio.server
```

2. Write `client.py`. It connects to port **18765** (the proxy), reads messages, and reconnects after each loss. It keeps `last_seq` over all connections and counts `missed += seq - last_seq - 1`. After 60 s it prints connections, received and missed.
3. Start everything in three terminals. The proxy cuts each connection after 5 s:

```bash
python u08-d8-5/server.py
python harness/fault_proxy.py --listen 18765 --target 127.0.0.1:8765 --reset-after-s 5
python u08-d8-5/client.py
```

4. Calculate the expected loss before you look: number of reconnects × average waiting time × 20 events per second.
5. Add **resume**. The client's first message is `{"last_seq": n}`, or `null` at the very first connect. The server keeps the last 1,000 events in a `deque(maxlen=1000)`, sends everything after `n`, and then continues live. Measure again.
6. Provoke the limit: set the buffer to 20 events. What must the client do now?

**Record**

| Version | connections in 60 s | received | missed per minute |
|---|---|---|---|
| no resume, reconnect at once | | | |
| no resume, wait 0–2 s | | | |
| resume, wait 0–2 s | | | |

<details markdown="1">
<summary><strong>Expected results and why</strong> (open after measuring)</summary>

Measured with another WebSocket library (`tornado`) and the same design:

| Version | connections in 60 s | received | missed per minute |
|---|---|---|---|
| no resume, reconnect at once | 12 | 1,157 | 1 |
| no resume, wait 0–2 s | 10 | 966 | **192** |
| resume, wait 0–2 s | 10 | 1,147 | **0** |

- The calculation: 9 to 10 reconnects × about 1 s × 20 per second ≈ 200. It fits.
- The first row shows why nobody finds this bug on a laptop.
- With resume, the events are not faster. They arrive after the reconnect, in one group. So a client must be able to handle a burst.
- With a buffer of 20 events, one second of history, a longer pause leaves a gap that the server can't fill. It must *say so*, for example with `{"type": "resync"}`, and the client loads the current state over REST.

</details>

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. The client gets a `ConnectionClosed` exception from `websockets.exceptions` when the proxy cuts the line, and an `OSError` when the connect itself fails. With `async for`, a normal close ends the loop without an exception.
2. The dangerous moment is between "replay finished" and "live started". An event that is created exactly there is lost or sent twice. Two ways out: add the client to the set *before* the replay and ignore old numbers in the client, or give each connection a cursor and one loop that always sends "everything after my cursor".
3. Ignore a message with `seq <= last_seq`. It is a duplicate.
4. A client that has not received any event yet has no position to resume from. Let the server send its current number as the first message.

</details>

**If it doesn't work:** `missed` stays 0 without resume → the client is connected to 8765 instead of 18765, or it doesn't wait. The connection breaks after about 40 s without the proxy → that is the library's ping timeout; one side is blocked and doesn't answer pings.

**Conclude:** the transport gives you order inside one connection. Completeness over several connections is your job: number, buffer, resume, and a full reload as the last way out.

**Say it:** "A WebSocket is a stream with no memory: anything pushed during a reconnect is gone — I lost N per minute. Clients send their last sequence number and the server replays from a buffer, or the client re-fetches state over REST."

### D8.6 — MQTT QoS under a flaky link
- **After:** `tooling/05_mqtt.md`
- **Time:** 50 min · **Type:** measurement · **Tools:** Mosquitto (`--profile mqtt`), `paho-mqtt`, `fault_proxy.py`
- **Question:** What do QoS 0, 1 and 2 actually guarantee when connections drop?
- **Predict:** lost and duplicated messages out of 10 000 for each QoS, publishing through a proxy that resets connections at 2 % per chunk.

**Background.** In MQTT, clients don't talk to each other. They publish to **topics** on a **broker** (here Mosquitto), and the broker passes the messages to the subscribers. The **quality of service** (QoS) is chosen for each message:

| QoS | Packets | Promise between one client and the broker |
|---|---|---|
| 0 | PUBLISH | at most once: no answer, no repetition |
| 1 | PUBLISH, PUBACK | at least once: repeated until acknowledged |
| 2 | PUBLISH, PUBREC, PUBREL, PUBCOMP | exactly once: the broker remembers the message id until the end of the exchange |

The memory for QoS 2 belongs to the **session**, which the broker stores under the client's id. With a *clean session* it forgets everything at a disconnect. (More: `tooling/05_mqtt.md` §2 and §4.4.)

**Do**

1. Start the broker and the bad network. The proxy cuts a connection with a probability of 2% for each chunk, in both directions:

```bash
docker compose -f harness/docker-compose.yml --profile mqtt up -d
python harness/fault_proxy.py --listen 11884 --target 127.0.0.1:1883 --reset-rate 0.02
```

(The Compose file also has a Toxiproxy with a `mosquitto` proxy on :11883. You don't need it here.)

2. Write `subscriber.py`. It connects **directly** to port 1883, subscribes to `lab/qos` with QoS 2, and counts each number in a `collections.Counter`. After 10 s without a message, it prints missing numbers and duplicates out of 10,000. The second hop is then perfect, and every error comes from the first one.
3. Write `publisher.py QOS`. It connects to port **11884**. This is the setup with `paho-mqtt` 2.x; the sending loop is yours:

```python
import sys

import paho.mqtt.client as mqtt

QOS, CLEAN = int(sys.argv[1]), "--clean" in sys.argv
client = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2, client_id="lab-publisher", clean_session=CLEAN)
client.reconnect_delay_set(min_delay=1, max_delay=4)      # wait before a reconnect, in seconds
client.connect("127.0.0.1", 11884, keepalive=10)
client.loop_start()                                       # a background thread sends, receives and reconnects
# for n in range(10_000): client.publish("lab/qos", str(n), qos=QOS), about 1,000 per second
# at the end: wait until all messages are out, then disconnect() and loop_stop()
```

4. Send at a fixed rate of about 1,000 per second. Without a pause, hundreds of messages end up in one chunk, and you measure something else.
5. Run QoS 0 twice: once publishing blindly, and once waiting while `client.is_connected()` is false. Then QoS 1 and QoS 2. Start the subscriber again before each run.
6. Run QoS 2 again with `--clean`. Predict first.
7. Measure the throughput without the proxy (port 1883) and without a pause, for each QoS.

**Record**

| Publisher | lost of 10,000 | duplicates | messages/s without faults |
|---|---|---|---|
| QoS 0, blind | | | |
| QoS 0, waits for the connection | | | – |
| QoS 1 | | | |
| QoS 2, persistent session | | | |
| QoS 2, clean session | | | – |

<details markdown="1">
<summary><strong>Expected results and why</strong> (open after measuring)</summary>

These numbers come from a small stand-in, not from Mosquitto. It speaks the same exchanges as MQTT, through the real `fault_proxy.py`, with a reconnect wait of 0.1 s:

| Publisher | lost of 10,000 | duplicates | connections |
|---|---|---|---|
| QoS 0, blind | **6,122** | 0 | 59 |
| QoS 0, waits for the connection | 386 | 0 | 62 |
| QoS 1 | 0 | **759** | 87 |
| QoS 2, persistent session | 0 | 0 | 178 |
| QoS 2, clean session | 0 | **2,928** | 192 |

With a wait of one second or more, as in your setup, the first number is even higher, and the runs take several minutes for QoS 2.

- **QoS 0, blind:** most messages were lost *between* two connections, not on the wire. `publish()` with QoS 0 throws the message away when there is no connection, and only its return code says so.
- **QoS 0, waiting:** the rest are messages that were on their way when the line was cut.
- **QoS 1:** nothing is lost. A message is sent twice when the PUBACK got lost, or when the connection broke before it came. Up to 20 messages are on the way at once, so one cut can produce several duplicates.
- **QoS 2** needs four packets for each message, so more chunks and more cuts. The broker recognises the repeated id, so there are no duplicates.
- **QoS 2 with a clean session** is the trap: the most expensive level with more duplicates than QoS 1. After each reconnect the broker has forgotten the ids, and a repeated PUBLISH looks new.

**Throughput without faults** (not measured here): QoS 0 is the fastest. QoS 1 and 2 are limited by the number of messages on the way: at most 20 per round trip for QoS 1 and about half of that for QoS 2. On localhost you hardly notice it. At 50 ms per round trip it is 20 / 0.05 = 400 per second.

</details>

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. `publish()` returns an object with `rc` and the method `wait_for_publish(timeout)`. Keep all of them in a list, and wait for each one at the end.
2. Call `subscribe` in the `on_connect` callback, not after `connect()`. Otherwise it is missing after a reconnect.
3. For a fixed rate, calculate when message n should be sent, `start + n / 1000`, and sleep until then.
4. If a run was interrupted, the persistent session still holds old messages. Use a new `client_id` for the next run, or connect once with a clean session to delete it.

</details>

**If it doesn't work:** `Connection refused` on 1883 → `docker compose … --profile mqtt ps` shows whether the broker runs. `Unsupported callback API version` → the first argument of `Client` is missing. No duplicates with QoS 1 → you publish to 1883 and not through the proxy. Messages are missing with QoS 1 or 2 → the subscriber was too slow: Mosquitto keeps at most 1,000 waiting messages for each client and drops the rest. Do only the counting in the callback, without `print`.

**Conclude:** choose QoS 1 and make the receiver idempotent: the publisher puts a unique id into the payload, and the database refuses the second one. That protects you against duplicates on *both* hops, and also when your own consumer crashes, which no QoS can do. On AWS IoT Core you have no choice anyway: it doesn't support QoS 2.

**Say it:** "QoS 0 lost N %, QoS 1 lost nothing but delivered duplicates, QoS 2 neither — at a lower throughput, because every message needs the four-packet PUBLISH/PUBREC/PUBREL/PUBCOMP exchange (I measured X vs Y msgs/s). And QoS is per hop: publisher-to-broker and broker-to-subscriber are negotiated separately."

### D8.7 — The same RPC as REST/JSON and gRPC/protobuf
- **After:** `tooling/06_rpc_grpc.md`
- **Time:** 50 min · **Type:** strategy comparison · **Tools:** `grpcio`, FastAPI, `hammer.py`
- **Question:** When is gRPC worth it?
- **Predict:** payload bytes and p50 for `GetPayment` returning 20 fields, JSON vs protobuf; behaviour when the client's deadline is 50 ms and the server takes 100 ms.

**Background.** **RPC** (remote procedure call) makes a call to another service look like a function call. **gRPC** does this over HTTP/2. The contract is a `.proto` file, and a generator makes the client and server code from it. The messages are **protobuf**: binary, with a number in place of each field name. A **deadline** is the time at which the client stops waiting. gRPC sends the remaining time to the server with each call. (More: `tooling/06_rpc_grpc.md` §2 and §2.8.)

**Do**

1. Save this as `payment.proto` (in the folder `u08-d8-7/`):

```protobuf
syntax = "proto3";
package lab;

service Payments {
  rpc GetPayment(GetPaymentRequest) returns (Payment);
}

message GetPaymentRequest { string id = 1; }

message Payment {
  string id = 1;
  string merchant_id = 2;
  int64 amount_minor = 3;
  string currency = 4;
  string status = 5;
  int64 created_at = 6;
  int64 updated_at = 7;
  int64 captured_at = 8;
  string card_brand = 9;
  string card_last4 = 10;
  string terminal_id = 11;
  int64 stan = 12;
  string rrn = 13;
  string auth_code = 14;
  string response_code = 15;
  string country = 16;
  int64 fee_minor = 17;
  int64 refunded_minor = 18;
  string reference = 19;
  bool live = 20;
}
```

2. Generate the code. `-I` is the folder with the `.proto` file, and the `_out` options say where the results go. You get `payment_pb2.py` with the messages and `payment_pb2_grpc.py` with the client (`PaymentsStub`) and the server base class (`PaymentsServicer`):

```bash
cd u08-d8-7
python -m grpc_tools.protoc -I. --python_out=. --pyi_out=. --grpc_python_out=. payment.proto
```

3. Write one dictionary with realistic values for the 20 fields. Use it in both servers: a gRPC server on port 50051, and a FastAPI application on port 8000 with `GET /payments/{id}`. If the id is `slow`, both sleep for 100 ms first.
4. Compare the sizes: `len(message.SerializeToString())` against `len(json.dumps(values, separators=(",", ":")).encode())`. Then both again after `gzip.compress`.
5. Make 5,000 calls one after the other. For gRPC, write a loop with **one** channel and measure each call with `time.perf_counter()`. For REST, use one worker:

```bash
python ../harness/hammer.py http://127.0.0.1:8000/payments/p1 -c 1 -n 5000
```

6. Call `GetPayment` with the id `slow` and `timeout=0.05`. In the server, print `context.is_active()` and `context.time_remaining()` before *and after* the sleep.

**Record**

| | protobuf / gRPC | JSON / FastAPI |
|---|---|---|
| bytes | | |
| bytes with gzip | | |
| p50 / p99 of 5,000 calls | | |

Deadline: status code at the client ____, `is_active()` before / after the sleep ____ / ____, did the handler run to its end? ____

<details markdown="1">
<summary><strong>Expected results and why</strong> (open after measuring)</summary>

Sizes and conversion times were measured with the `protobuf` library, the calls were not:

| | protobuf | JSON |
|---|---|---|
| bytes | 137 | 404 |
| bytes with gzip | 151 | 268 |
| to bytes / from bytes | 1.3 µs / 0.4 µs | 2.6 µs / 2.5 µs |

- **Size:** 2.9 times smaller. Of the 404 bytes of JSON, more than half are field names, quotes and commas. gzip makes the small protobuf message *larger*, because its own header costs more than it saves.
- **Time per call:** expect both far below 5 ms on localhost, with gRPC clearly faster. Don't explain the difference with the encoding: it is only a few microseconds. The rest is the framework: FastAPI validates and runs more Python code for each request.
- **Deadline:** the client gets `DEADLINE_EXCEEDED` after 50 ms. In the server, `is_active()` is `True` before and **`False` after** the sleep, and `time_remaining()` is 0 or slightly more. But the handler ran to its end. Python doesn't stop a running function. If it had written to the database, the write would have happened, although the client saw an error.

</details>

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. Server: `grpc.server(futures.ThreadPoolExecutor(max_workers=10))`, then `add_PaymentsServicer_to_server(...)`, `add_insecure_port("127.0.0.1:50051")`, `start()`, `wait_for_termination()`.
2. Client: `with grpc.insecure_channel("127.0.0.1:50051") as channel:`, then `PaymentsStub(channel).GetPayment(request, timeout=1)`.
3. Errors arrive as `grpc.RpcError`. `error.code()` gives the status.
4. A handler with several steps should check `context.is_active()` before each expensive one and return early. It should also pass the remaining time on to its own calls.

</details>

**If it doesn't work:** `No module named 'payment_pb2'` → start the programs in the folder with the generated files. An error about the version of the generated code → `protobuf` is older than the generator; run `uv add -U protobuf grpcio grpcio-tools` and generate again.

**Conclude:** in Python services the strict contract and the deadlines are the main gain, and speed is a bonus. A deadline is an *unknown outcome* for a call that changes something, exactly like an HTTP timeout, so you still need an idempotency key.

**Say it:** "Protobuf was N× smaller and calls were faster over a persistent HTTP/2 channel, but the bigger win is the contract and deadlines that propagate. For public APIs I still prefer REST/JSON — browsers and partners speak it."

---

## Practice day

Before each project, create its evidence file, for example `python harness/evidence.py new p8-1-terminal --unit U8 --project P8.1 --title "The terminal and acquirer link over raw TCP"`, and write Question and Hypothesis. The folders in the commands below are `p8-1-terminal/`, `p8-2-realtime/` and `p8-3-fleet/`.

### P8.1 — The terminal ↔ acquirer link over raw TCP
- **Type:** failure-first + build · **Time:** 150 min · **Tools:** `fault_proxy.py`, `domain/01_card_payments.md`
- **Question:** "Tell me about the card terminal integration." — answered by building a miniature of it.
- **Hypothesis to write first:** how many messages a naive "one `recv()` = one message" reader mis-parses out of 10 000 through a bandwidth-throttled proxy.

**Background.** The **acquirer** processes card payments for a merchant. Terminals and acquirers talk with **ISO 8583** messages, often over a TCP connection that stays open. The first four digits say what a message is: `0100` asks for an authorization, `0110` answers it. `0400` is a **reversal**, "cancel this if it exists", and `0410` confirms it. `0800`/`0810` is an echo test, "are you still there?". The **STAN** is a number from the terminal that identifies the transaction. (More: `domain/01_card_payments.md` §3 and §4, "The reversal is the one to understand deeply".)

TCP delivers a **stream** of bytes, without message boundaries. `recv(4096)` returns whatever is there: half a message, one, or three and a half. So the protocol needs **framing**, here a 2-byte length in front of each message. (More: `tooling/01_tcp_udp_quic.md` §1.3.)

**The protocol of this project**

```text
frame     2 bytes length (big-endian, struct.pack("!H", n)) + n bytes of JSON
request   {"mti": "0100", "stan": 1234, "amount": 4250, "token": "tok_1"}      about 65 bytes
answer    {"mti": "0110", "stan": 1234, "rc": "00"}                            rc 00 = approved, 94 = duplicate
reversal  {"mti": "0400", "stan": 1234}   →   {"mti": "0410", "stan": 1234, "rc": "00"}
echo      {"mti": "0800", "stan": 1235}   →   {"mti": "0810", "stan": 1235}
```

(A real message uses a bitmap instead of JSON. For this experiment that makes no difference.)

**Build the wrong way** (40 min)

1. `acquirer.py`, on port **5100**. (The classic 5000 is taken on macOS by the AirPlay receiver.) One thread per connection. Read frames correctly here, because the acquirer is not the one under test. Keep a dictionary from STAN to state:

```text
0100   STAN unknown          → state "approved", answer rc 00
       STAN already reversed → answer rc 94, no approval           (the reversal has overtaken the request)
0400   any state, also unknown → state "reversed", answer rc 00
0800   → 0810
options:  --split      write the 2 length bytes and the body with two sendall() calls, 2 ms apart
          --delay-ms N wait a random time from 0 to N ms before each answer
on Ctrl-C: print how many STANs are "approved" and how many "reversed"
```

2. `terminal_naive.py PORT COUNT WINDOW`. It sends WINDOW requests in a row, then calls `sock.recv(4096)` **once per expected answer** and parses each result as exactly one message. The socket has a timeout of 0.5 s. Count: correct, mis-parsed (invalid JSON or the wrong STAN), timeouts, broken connections. After a timeout or a broken connection it reconnects and continues with the next window.

A window larger than 1 is normal in reality: one connection from a shop or a gateway carries the payments of many terminals.

**Break it** (30 min). Restart the acquirer before each run, so that its counters start at zero:

```bash
# A: direct, one at a time
python p8-1-terminal/terminal_naive.py 5100 10000 1
# B: the acquirer writes length and body separately (start it with --split)
python p8-1-terminal/terminal_naive.py 5100 1000 1
# C: direct, ten requests in a row
python p8-1-terminal/terminal_naive.py 5100 1000 10
# D: a slow line, first with window 1, then with window 10
python harness/fault_proxy.py --listen 15000 --target 127.0.0.1:5100 --bandwidth-kbps 64
python p8-1-terminal/terminal_naive.py 15000 300 1
python p8-1-terminal/terminal_naive.py 15000 300 10
# E: 5% of the answers are lost
python harness/fault_proxy.py --listen 15000 --target 127.0.0.1:5100 --lose-response-rate 0.05
python p8-1-terminal/terminal_naive.py 15000 10000 1
# F: every connection is cut after 3 s
python harness/fault_proxy.py --listen 15000 --target 127.0.0.1:5100 --reset-after-s 3 --latency-ms 5
python p8-1-terminal/terminal_naive.py 15000 1000 1
```

For E and F, compare two numbers: payments that the terminal believes are approved, and `approved` at the acquirer. The difference is money that is blocked on customers' cards for nothing.

**Decisions you make live** (15 min, written before the fix)

1. Framing: a read loop that accumulates until `length` bytes are available (`readexactly`).
2. Response timeout, and what happens after it: reversal (`0400`) keyed by STAN/RRN, retried until acknowledged (`0410`).
3. Keep-alive: echo/network-management messages (`0800`/`0810`) every N seconds, reconnect on missing echo.
4. Matching responses to requests on one connection: STAN, and what happens if a late `0110` arrives after you sent a reversal.

(The **RRN**, retrieval reference number, is a second identification that is unique for longer than the STAN.)

**Fix and re-measure** (60 min). `terminal.py`, as pseudocode:

```text
read_exactly(n):   repeat recv(n - received) until n bytes are there; b"" means "connection closed"
read_message():    length = 2 bytes; refuse a length above the maximum; body = read_exactly(length)

authorize(stan):
    store "stan is pending" on disk                     # before sending, so that a crash can't lose it
    send 0100, wait for the answer with this STAN until the timeout
    answer 0110          → approved or declined
    timeout or closed    → state = reversal_pending; the cashier sees "failed"
                           repeat 0400 with waiting times, on a new connection if needed, until 0410
a 0110 for a STAN that is not waiting any more → log it, never approve
no traffic for N seconds → send 0800; no 0810 → close and reconnect
```

Run A to F again with the same numbers. Targets: 0 mis-parsed; every timed-out authorization either confirmed or reversed; reconnects visible in logs. For the last run, restart the *terminal* in the middle of E. It must find its pending STANs on the disk and reverse them.

**Record**

| Scenario | client | correct | mis-parsed | timeouts / closed | reversals sent / acknowledged | approved at the acquirer, unknown to the terminal |
|---|---|---|---|---|---|---|
| A direct, window 1 | naive | | | | – | |
| B split writes | naive / fixed | | | | | |
| C window 10 | naive / fixed | | | | | |
| D 64 kbit/s, window 1 / 10 | naive / fixed | | | | | |
| E lost answers | naive / fixed | | | | | |
| F cut after 3 s | naive / fixed | | | | | |

<details markdown="1">
<summary><strong>Expected results and why</strong> (open after measuring)</summary>

| Scenario | client | correct | mis-parsed | timeouts / closed | reversals sent / acknowledged | approved, but unknown to the terminal |
|---|---|---|---|---|---|---|
| A direct, 10,000 | naive | 10,000 | **0** | 0 | – | 0 |
| B split, 1,000 | naive | 0 | **1,000** | 0 | – | |
| C window 10, 1,000 | naive | 47 | 268 | 100 | – | |
| D 64 kbit/s, window 1, 300 | naive | 300 | **0** | 0 | – | 0 |
| D 64 kbit/s, window 10, 300 | naive | 13 | 47 | 30 | – | |
| E lost answers, 10,000 | naive | 9,474 | 0 | 526 | – | **526** |
| E lost answers, 10,000 | fixed | 9,498 | 0 | 502 | 530 / 502 | **0** |
| F cut after 3 s, 1,000 | naive | 997 | 0 | 3 | – | 2 |
| F cut after 3 s, 1,000 | fixed | 996 | 0 | 4 | 4 / 4 | **0** |

- **A is the dangerous row.** The wrong reader is perfect as long as one small message is on the way and the other side writes it with one call. All your tests pass.
- **B:** the first `recv` returns only the two length bytes. Every message is broken, because the acquirer changed something that the specification never promised.
- **C:** several answers arrive in one `recv`. They are parsed as one, which fails, and the next calls find nothing. So each window ends in a timeout. (The three numbers count `recv` calls and don't add up to 1,000.)
- **D:** a slow line alone breaks nothing. The proxy delays each chunk and then forwards it whole, so with a window of 1 it can't cut a message. With a window of 10 the answers pile up as in C. On a real network, long messages are also cut at the size of a packet, about 1,460 bytes.
- **E, naive:** the acquirer approved all 10,000. For 526 payments the terminal says "failed", and the customers' money is reserved.
- **E, fixed:** 502 unknown outcomes and 530 reversals, because some answers to reversals were lost as well. Repeating a reversal is safe, so in the end 9,498 approved at the acquirer equals 9,498 at the terminal.
- **F:** of the three broken naive requests, two had reached the acquirer and one had not. The terminal can't see the difference, and that is why it must reverse all of them.

</details>

<details markdown="1">
<summary><strong>Model answers for the decisions</strong> (open after writing yours)</summary>

1. Length prefix and a loop. Also a maximum length, for example 4 KB: with 2 bytes, a broken length could otherwise make you wait for up to 65,535 bytes that never come, and with 4 bytes for gigabytes.
2. The timeout comes from the measured p99 of the acquirer plus a reserve, often 15 to 30 s for real authorizations, because an issuing bank is behind it. After it: never repeat the `0100`, because that could reserve the money twice. Store the reversal first, then send it, and repeat it with growing waits until `0410`.
3. An echo every 30 to 60 s of silence, shorter than the idle timeout of routers and firewalls on the way. After one or two missing answers, close and reconnect. TCP itself may notice a dead line only after many minutes.
4. A table from STAN to the waiting request. A late `0110` for a transaction in `reversal_pending` is logged and changes nothing: the cashier has already seen "failed", and the reversal is on its way. Approving it now would mean goods paid with a cancelled payment.

</details>

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. `recv(n - len(data))` never reads into the next message. If you prefer a large buffer, keep what is left over for the next call.
2. With `asyncio`, `await reader.readexactly(2)` and `await reader.readexactly(length)` do the framing for you.
3. After a timeout on a connection, the late answer may still arrive on it. Either close the connection, which is simple, or match by STAN, which you need as soon as the window is larger than 1.
4. For the storage, a SQLite table `pending(stan PRIMARY KEY, state)` is enough. On start: every row that is still `pending` gets a reversal.
5. The reversal must use the STAN of the original, not a new one.

</details>

**Failure cases to provoke:** start the acquirer with `--delay-ms 1000` and a terminal timeout of 0.5 s: about half of the answers are late. Is each of them ignored? Send a reversal *before* its authorization, by hand: the authorization must get `94`. Stop the acquirer for 20 s: how many reversals are waiting, and do they all leave afterwards?

**If it doesn't work:** the proxy ends with an error about the address → port 15000 or its admin port 16000 is taken. The naive client seems to hang in C → it doesn't; each window waits for a timeout, so 1,000 messages need about a minute.

**Done when**

- [ ] Table: scenario → mis-parsed, timeouts, reversals sent, reversals acknowledged
- [ ] A 60-second answer connecting this to your real terminal work at Bold.co
- [ ] `evidence.py check` passes

**Conclude:** a protocol has two layers of correctness. Framing makes sure that you read what was sent. Reversals make sure that both sides end with the same belief about the money. The first is a loop of six lines. The second is the real work.

For the 60-second answer, use the model in `domain/01_card_payments.md` §11 and follow its warning: say only what you really did there. "I built a miniature of this link to understand it better" is a strong and honest sentence for the parts that a processor did for you.

**Say it:** "TCP is a stream, so I frame messages with a length and read until it is complete. A reader that takes one recv as one message passed 10,000 requests in my test, and failed completely when the other side split its writes. The harder part is the lost answer: with 5% lost, 526 of 10,000 payments were approved at the acquirer and failed at the terminal. After the timeout I send a reversal with the same STAN, stored first and repeated until it is acknowledged, and the difference was zero."

**Feeds the lab:** the "unknown outcome" story (proof P5) and your strongest CV narrative.

### P8.2 — Real-time payment status: poll, SSE or WebSocket
- **Type:** strategy comparison · **Time:** 150 min · **Tools:** `hammer.py`, `fault_proxy.py`, FastAPI
- **Question:** "Merchants want to see payment status change live in their dashboard. How?"
- **Hypothesis to write first:** server requests/second and median notification delay for 500 dashboards with polling every 2 s vs SSE vs WebSocket.

**Background.** Three ways to bring a change from the server to a browser:

- **Polling:** the browser asks every N seconds. Each question is a normal, independent request.
- **SSE** (Server-Sent Events): one HTTP response that never ends. The server writes text blocks into it. The browser's `EventSource` reconnects by itself and sends the last `id:` that it saw in the header `Last-Event-ID`.
- **WebSocket:** a connection for messages in both directions. Reconnect and resume are your code, as in drill D8.5.

**Fan-out** means that one event goes to many receivers. (More: `tooling/04_websockets.md` §4 and §5.)

**Calculate first.** With 500 dashboards and one question every 2 s, polling costs 500 / 2 = 250 requests per second, even when nothing happens. An event appears at a random moment between two questions, so the average delay is about 1 s and the maximum about 2 s. For the push variants, the load depends on the number of events. If each of the 500 dashboards belongs to a *different* merchant and sees only its own payments, 50 changes per second are 50 messages per second. If all 500 see everything, it is 50 × 500 = 25,000 messages per second. Say which case you build. Here it is the first one, one dashboard for each of 500 merchants.

**Build** (60 min)

1. `app.py` with FastAPI. A background task creates 50 status changes per second, each for a random merchant from 0 to 499. Every event has a global, increasing `seq` and the time of its creation:

```python
{"seq": 4711, "merchant": 17, "payment": "p_4711", "status": "captured", "t": 1797940867.123}   # t = time.time()
```

2. Three ways to deliver the same events:

```text
GET /merchants/{m}/events?after=SEQ     polling: {"events": [...]} with everything newer than SEQ
GET /merchants/{m}/stream               SSE: "id: SEQ", "data: {...}", empty line; reads Last-Event-ID
WS  /merchants/{m}/ws                   first message from the client {"last_seq": SEQ or null}
GET /stats                              number of HTTP requests, time.process_time(), number of events per merchant
```

A dashboard that asks only for the *current* status (`GET /payments/{id}`) is polling too. It can't miss the final state, but it doesn't see the steps in between.

3. `dashboards.py MODE BASE_URL SECONDS`, an asyncio program with 500 clients. Each client records `time.time() - event["t"]` for each event, and all `seq` numbers. At the end, compare the numbers with the server's list, and print p50, p99 and missed events. Polling clients start at a random moment within the first 2 s, or all 500 ask at the same time.

**Break it** (45 min)

```bash
ulimit -n 4096                                            # in every terminal: 500 clients need 500 descriptors
uvicorn app:app --app-dir p8-2-realtime --port 8000 --log-level warning
python p8-2-realtime/dashboards.py poll http://127.0.0.1:8000 30
python p8-2-realtime/dashboards.py sse  http://127.0.0.1:8000 30
python p8-2-realtime/dashboards.py ws   http://127.0.0.1:8000 30
```

Read `/stats` before and after each run. Requests per second and CPU are the differences divided by the seconds. Then put the clients behind a proxy that cuts every connection after 20 s, for 60 s per run, with and without resume. After each cut, a client waits 1 to 3 s, which is similar to what browsers do:

```bash
python harness/fault_proxy.py --listen 18000 --target 127.0.0.1:8000 --reset-after-s 20
python p8-2-realtime/dashboards.py sse http://127.0.0.1:18000 60
```

**Decisions you make live** (15 min)

1. Which transport for browsers, which for server-to-server (webhooks)?
2. Proxies and load balancers: idle timeouts, HTTP/1.1 connection limits per browser, sticky sessions for WebSockets.
3. Fan-out across multiple API instances (Redis pub/sub? Postgres LISTEN/NOTIFY?).

(**Sticky session**: the load balancer sends a client always to the same server. **LISTEN/NOTIFY**: PostgreSQL's own small message function between its connections.)

**Record**

| Path | requests/s at the server | CPU | p50 delay | p99 delay | missed with resets, no resume | missed with resume |
|---|---|---|---|---|---|---|
| polling every 2 s | | | | | – | |
| SSE | | | | | | |
| WebSocket | | | | | | |

<details markdown="1">
<summary><strong>Expected results and why</strong> (open after measuring)</summary>

Measured with a server written with `tornado` instead of FastAPI, 500 dashboards, and about 2,700 events in each run with resets:

| Path | requests/s at the server | CPU | p50 delay | p99 delay | missed with resets, no resume | missed with resume |
|---|---|---|---|---|---|---|
| polling every 2 s | 250 | 15–19% | 0.93 s | 1.98 s | – | **0** |
| SSE | 0 | 2.5% | 1 ms | 1 ms | 201 (7.5%) | 21 |
| WebSocket | 0 | 2.5% | 1 ms | 1 ms | 193 (7%) | 21 |

- **Polling** behaves exactly as calculated. Its load doesn't depend on the number of events, and it is the only path that survives resets without any extra code, because each question contains the position. For 500 clients, 250 small requests per second are not a problem at all.
- **SSE and WebSocket** are equal in speed and cost. The difference is the code that you had to write.
- **Without resume**, 7 to 8% are lost. A cycle is 20 s connected and about 2 s not connected: 2 / 22 = 9%, and a little less here, because each run begins with 20 s without a cut.
- **Why still 21 missed with resume?** These clients had not received any event before the cut. They had no position, so they said "only new events", and lost what happened during the pause. The fix: the server sends its current position directly after the connect, before any event. For SSE, a block with only the line `id: SEQ` does it: the browser stores the number and reports no event.
- With resume, the p99 under resets rises to about 1.8 s. These are the events that waited for the reconnect.

</details>

<details markdown="1">
<summary><strong>Model answers for the decisions</strong> (open after writing yours)</summary>

1. SSE for the dashboard: the data flows in one direction, it is normal HTTP with normal authentication by cookie, and the browser does the reconnect. WebSocket if the client sends often too. For servers of merchants, webhooks: a server can be reached, can answer with a status, and shouldn't hold a connection for days. Polling stays as a fallback and as a way to reload the state.
2. A load balancer closes connections without traffic, often after 60 s, so send a comment line or a ping every 15 to 30 s. Over HTTP/1.1 a browser opens about six connections per host, so the seventh tab with SSE hangs; use HTTP/2. Switch off response buffering in the proxy for the stream. Sticky sessions are not necessary if every server can replay the events from a shared store.
3. An event is created on one server, and the dashboard is connected to another. Redis pub/sub is simple and fast, but it forgets, so it needs a replay source, for example the events table or a Redis Stream. LISTEN/NOTIFY needs no additional system and fits a few hundred events per second; the payload is limited to about 8,000 bytes, and `LISTEN` doesn't work through PgBouncer in transaction mode. In both cases send only "merchant 17 has something new" and read the events from the table. Then a lost notification costs time and not data.

**The recommendation:** SSE with resume, plus a reload over REST. Change it to polling when a delay of 10 to 30 s is acceptable, because that is the least work, and to WebSocket when the dashboard becomes interactive.

</details>

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. Polling and both push variants can share one function: `events_after(merchant, seq)`. Replay and live delivery are then the same loop: wait for a signal, send everything after the cursor, wait again.
2. Use one `asyncio.Event` or a small queue for each connection, stored in a dictionary from merchant to connections. Remove it in a `finally` block, or closed connections pile up.
3. FastAPI 0.135 and later has `EventSourceResponse` in `fastapi.sse`; `tooling/04_websockets.md` §4.2 shows it.
4. For the SSE client, `httpx.AsyncClient().stream("GET", …)` with `aiter_lines()` and `timeout=None`. By default, `httpx` allows only 100 connections, so set `limits=httpx.Limits(max_connections=None)`.
5. Client and server must run on the same machine for the delay, because you compare two clocks.

</details>

**If it doesn't work:** the delay grows during the run → the load script itself is too slow; start two processes with 250 clients each. Exactly 100 clients receive events → the connection limit of `httpx`, hint 4. WebSocket answers `404` or an error → plain `uvicorn` has no WebSocket support; the package `websockets` must be installed.

**Done when**

- [ ] Table: path → server req/s, CPU, p50/p99 delay, missed events under resets
- [ ] The recommendation and when you'd change it
- [ ] `evidence.py check` passes

**Conclude:** the transport decides the delay. The *position*, a sequence number that the client sends, decides whether something gets lost. Polling has it built in, SSE has a standard header for it, and with WebSockets you build it.

**Say it:** "I'd ask first how fresh it must be and who sends. For a dashboard only the server sends, so I use Server-Sent Events. In my test with 500 dashboards, polling every two seconds cost 250 requests per second and about one second of delay, and SSE one millisecond. But when connections were cut, push without resume lost 7% of the events. So every event has a number, the browser sends the last one back, and after a longer gap it reloads the state."

**Feeds the lab:** pypay's real-time status endpoint choice.

### P8.3 — A device fleet over MQTT
- **Type:** build + game day · **Time:** 150 min · **Tools:** Mosquitto, `paho-mqtt`/`aiomqtt`, `chaos.py`
- **Question:** "Design telemetry and command delivery for 1 000 IoT devices on unreliable networks." (Your IoT background, made concrete.)
- **Hypothesis to write first:** telemetry lost and commands lost during a 30 s broker restart with clean sessions vs persistent sessions.

**Background.** The terms of `tooling/05_mqtt.md` §4 and §5 in one line each:

- **Retained message:** the broker keeps the last message of a topic and gives it to every new subscriber.
- **LWT** (Last Will and Testament): a message that the client leaves with the broker when it connects. The broker publishes it if the client disappears without saying goodbye.
- **Keepalive:** the client promises to send something at least every N seconds. After 1.5 × N without a packet, the broker considers it dead.
- **Persistent session:** the broker remembers subscriptions and waiting QoS 1 messages of a client id while it is offline. A **clean session** is deleted at the disconnect.

One more fact decides this experiment: Mosquitto keeps sessions, queues and retained messages **in memory**, and writes them to disk when it stops normally and otherwise every 30 minutes (`autosave_interval`, 1,800 s). `docker kill` is not a normal stop.

**Calculate first:** 1,000 devices / 5 s = 200 telemetry messages per second. An outage of 30 s costs about 6,000 of them with QoS 0.

**Prepare** (10 min)

```bash
ulimit -n 4096                                             # in each terminal
export COMPOSE_PROFILES=mqtt                               # the same as writing --profile mqtt each time
docker compose -f harness/docker-compose.yml up -d
docker compose -f harness/docker-compose.yml exec mosquitto mosquitto_sub -t 'fleet/#' -v     # shows all traffic; Ctrl-C ends it
```

**Build** (50 min). 1,000 simulated devices as asyncio tasks in one process, and a backend in another.

1. `fleet.py COUNT [--clean] [--port P] [--first ID] [--fixed-delay]`. The connection of one device; the loop around it is yours:

```python
import aiomqtt


def make_client(device: int, port: int, clean: bool) -> aiomqtt.Client:
    return aiomqtt.Client(
        "127.0.0.1",
        port,
        identifier=f"device-{device}",                     # must be the same after every reconnect
        clean_session=clean,
        keepalive=10,
        will=aiomqtt.Will(f"fleet/{device}/status", payload="offline", qos=1, retain=True),
    )
```

```text
device(i):
    wait a random time from 0 to 10 s                       # don't connect 1,000 clients in one moment
    loop for ever:
        connect; subscribe to fleet/{i}/cmd with QoS 1; publish "online" to fleet/{i}/status, QoS 1, retained
        at the same time:  every 5 s publish telemetry {"seq": n, "t": …} with QoS 0
                           for each command: store its id in a set, count duplicates
        connection lost → wait (version 1: always 2 s; version 2: random, see below) → again
at the end: print received commands, duplicates, and connects per second
```

2. `backend.py`. It subscribes to `fleet/+/status` and `fleet/+/telemetry` (`+` stands for exactly one level), keeps a dictionary device → online/offline with the time of the change, and counts telemetry. It sends commands `{"id": "<uuid>", "action": "refresh_config"}` with QoS 1 to random devices, 10 per second, and writes every id to a file. If the broker is away, it must keep the command and send it later.

**Break it** (40 min)

*Experiment 1: devices are offline, the broker is fine.* Start 900 devices in one process and 100 in a second one (`--first 900`). Stop the second process for 30 s with `Ctrl-C`, let the backend send three commands to each of these 100 devices, and start it again. Once with `--clean`, once without. Give a clean session a fair chance: the devices subscribe again after each connect.

*Experiment 2: the broker dies.*

```bash
python harness/chaos.py docker kill mosquitto --after 60 --restart-after 30 -f harness/docker-compose.yml
```

Run it with persistent sessions while 100 devices are offline and have waiting commands. Then repeat it with a normal stop, `chaos.py docker stop mosquitto …` with the same options.

*Experiment 3: how fast do you notice a dead device?* Start ten devices in their own process and note its process id. Measure the time until `offline` arrives, first after `kill -9 PID`, then after `kill -STOP PID`. The first is a crash: the operating system still closes the connection. The second freezes the process, like a device that has lost its power.

*Experiment 4: a bad line.* 100 devices through a proxy (`--port 11884`), and watch how often their status changes:

```bash
python harness/fault_proxy.py --listen 11884 --target 127.0.0.1:1883 --reset-rate 0.01
```

*Experiment 5: the reconnect storm.* After the restart in experiment 2, count the new connections per second in the log of the broker. Each line begins with the time in seconds:

```bash
docker compose -f harness/docker-compose.yml logs --no-log-prefix mosquitto \
  | grep 'New client connected' | cut -d: -f1 | sort | uniq -c | sort -rn | head -5
```

**Decisions you make live** (15 min)

1. QoS per topic (telemetry vs commands vs status) and why.
2. Clean vs persistent sessions (`clean_start=False` + session expiry in MQTT 5) for command delivery while offline.
3. Retained messages: what should be retained and what must never be.
4. Topic design and ACLs: can device 7 publish to device 8's command topic?
5. Reconnect storms: 1 000 devices reconnecting at once — jittered backoff.

Test decision 4 before you answer: `docker compose -f harness/docker-compose.yml exec mosquitto mosquitto_pub -i device-7-test -t fleet/8/cmd -m '{"id": "x"}'`. An **ACL** (access control list) is the broker's file with the rights for each user.

**Fix and re-measure** (30 min). Persistent sessions + QoS 1 for commands; jittered reconnect: a random wait between 0 and a maximum that doubles after each failure, from 2 s up to 30 s. And make the broker save its state. In **your copy** of `harness/config/mosquitto.conf` add two lines, then restart the broker:

```text
autosave_on_changes true
autosave_interval 1
```

With `autosave_on_changes`, the interval is no longer a time. It counts changes, so `1` saves after practically every change. That is right for this experiment. In production it would write too often, and you'd choose a larger number, or a broker cluster. Measure commands delivered after the outage, offline detection time via LWT, reconnect spike.

**Record**

| Experiment | variant | commands sent / received / duplicates | telemetry lost |
|---|---|---|---|
| 1 devices offline 30 s | clean | | |
| 1 devices offline 30 s | persistent | | |
| 2 broker killed | persistent | | |
| 2 broker stopped normally | persistent | | |
| 2 broker killed, autosave | persistent | | |

| Experiment | variant | result |
|---|---|---|
| 3 detection | `kill -9` / `kill -STOP` | s / s |
| 5 most connects in one second | fixed 2 s / jitter | / |

<details markdown="1">
<summary><strong>Expected results and why</strong> (open after measuring)</summary>

These results follow from the rules of the protocol and of Mosquitto. They were not measured. The last table is a simulation.

| Experiment | variant | commands | telemetry |
|---|---|---|---|
| 1 | clean | 300 sent, **0** received | 100 devices × 6 messages = 600 not sent |
| 1 | persistent | 300 sent, 300 received | the same |
| 2 killed | persistent | the waiting commands are **lost** | about 6,000 lost |
| 2 stopped | persistent | all received | about 6,000 lost |
| 2 killed + autosave | persistent | all received, or almost | about 6,000 lost |

- **Experiment 1:** with a clean session the broker has no subscription for the offline device, so it throws the command away. The backend still gets its PUBACK! It only means "the broker has it".
- **Experiment 2 is the surprise.** "Persistent" means that the session survives a disconnect of the *client*. After `kill`, the broker starts with the state of its last save, so sessions, waiting commands and retained statuses since then are gone. Devices that subscribed only once, at their first connect, are now connected and deaf. Subscribing after every connect is the safe habit.
- **Nobody publishes the wills when the broker itself dies.** During these 30 s, your backend sees no `offline` at all. It must watch its own connection too.
- **Experiment 3:** `kill -9`: immediately. `kill -STOP`: about 10 to 15 s. The limit is 1.5 × 10 s = 15 s since the last packet, and a device that sends every 5 s may have sent its last one up to 5 s before the freeze.
- **Experiment 4:** each cut publishes the will at once, and `online` follows after the reconnect. The status flickers. An alarm should wait some seconds; MQTT 5 has the *will delay* for this.
- **Experiment 5**, simulated with 1,000 clients:

| Waiting before the reconnect | most connects in one second |
|---|---|
| fixed 2 s | 1,000 |
| random 0–10 s | 116 |
| random 0–30 s | 49 |

</details>

<details markdown="1">
<summary><strong>Model answers for the decisions</strong> (open after writing yours)</summary>

1. Telemetry QoS 0: the next value comes in 5 s, and an old one is worthless. Commands QoS 1 with an id, so that the device can ignore a repetition. Status QoS 1 and retained, because a lost `offline` would stay wrong for hours.
2. Persistent for the devices, with a limit: a session expiry of, for example, one day in MQTT 5, or devices that never come back fill the broker. Give each command its own expiry too. "Restart now" from yesterday must not be executed today. Mosquitto also keeps at most 1,000 waiting messages per client by default.
3. Retain the state: status, current configuration, firmware version. Never retain commands or events: every reconnect would execute the command again.
4. In the lab: yes, because the broker allows anonymous clients everything. In production, each device has its own login or certificate, and the ACL allows `pattern read fleet/%u/cmd`, `pattern write fleet/%u/telemetry` and `pattern write fleet/%u/status`, where `%u` is replaced by the user name.
5. A random wait up to a growing maximum. Calculate the maximum: devices / connections per second that the broker accepts with TLS. For 100,000 devices and 2,000 per second, it must be at least 50 s.

</details>

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. `aiomqtt` raises `aiomqtt.MqttError` when the connection is lost, from `publish` and from `async for message in client.messages`. Put the `try` around the whole `async with client:` block.
2. Run the telemetry loop and the command loop in one `asyncio.TaskGroup`. If one fails, the other is cancelled. The error then arrives as an `ExceptionGroup`, so catch it with `except* aiomqtt.MqttError`.
3. `async with client:` sends a normal DISCONNECT at the end, and then no will is published. To test the will, the process must be killed.
4. In the backend, first write the command to the file with the state "new", then publish, and mark it as sent when `publish` returns. Send everything that is still "new" again after a reconnect. This is an outbox in miniature, and it creates duplicates, which is why the device needs the set of ids.
5. To compare sent and received, let `fleet.py` write the ids to a file, and use `sort` and `comm -23 sent.txt received.txt`, which prints the lines that are only in the first file.

</details>

**If it doesn't work:** devices throw each other out all the time → two processes use the same ids. `Too many open files` → `ulimit -n 4096` before the start. The `chaos.py` command says that the service has no container → `COMPOSE_PROFILES` isn't set in this terminal, or the broker is not running. Old commands appear in a new run → sessions from the last run; delete everything with `docker compose -f harness/docker-compose.yml rm -sfv mosquitto` and start again.

**Done when**

- [ ] Commands delivered after the outage: clean vs persistent sessions
- [ ] Offline detection time (LWT) and reconnect spike with/without jitter
- [ ] `evidence.py check` passes

**Conclude:** the guarantee of a command goes through three memories: the backend's (is it stored until the broker has it?), the broker's (does it survive a crash?), and the device's (does it recognise a repetition?). One missing memory breaks the chain.

**Say it:** "Telemetry goes with QoS 0, because the next value replaces it. Commands go with QoS 1, a persistent session and an id for deduplication. Status is retained, with a last will, so a device announces its own death after at most 1.5 times the keepalive. I tested it with 1,000 simulated devices: with clean sessions, commands to offline devices were gone although the broker had acknowledged them. And persistent sessions didn't survive a killed broker until it saved its state to disk. Reconnects have jitter, or all devices come back in the same second."

**Feeds the lab:** your IoT interview story (and `workshop/06_fleetpulse.md` if you build it further).

---

## Exam gate

`python harness/evidence.py status .` lists all evidence files with ✓ or the number of gaps.

- [ ] D8.2, D8.5 and D8.6 done
- [ ] P8.1 passes `evidence.py check`, plus one other project
- [ ] Then: Sections A–D of `exams/EXAM_tooling.md` (E–H come after U9)
