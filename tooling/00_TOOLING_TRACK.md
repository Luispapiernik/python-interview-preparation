# Protocols and Tooling — 2 Weeks, Full Time

**Target:** the layer beneath the frameworks — what actually moves bytes, and what you operate every day.
**Format:** 14 days @ 4+ hrs/day. Runs **after** the main 5-week program, or slotted between Week 3 and Week 4.

---

## 1. Why this module, and what's different about it

The main program closed **scorecard gaps**. This module closes a different kind of gap: **things you use daily and can't explain.** Those are more dangerous, because an interviewer assumes competence in your daily tools and probes them hardest.

**The clearest example, and the reason this module exists:**

> Your CV says you architect *"end-to-end AWS payment processing workflows (Lambda, **IoT Core**, routing rules) for new POS terminal models."*
>
> **AWS IoT Core is an MQTT broker.** MQTT has QoS levels with genuinely different delivery semantics, retained messages, Last Will and Testament, and session persistence — every one of which matters for a payment terminal that loses connectivity mid-transaction.
>
> **In 96,000 words of prep so far, MQTT appeared twice, as a passing mention.** You operate this protocol in production on a payment system and could not currently give a five-minute account of it. That is exactly the kind of thing that produces a 1/4 on Cloud despite real experience.

Day 6 is the highest-value day in this module for you specifically.

### What's genuinely new here vs. already covered

| Topic | Status |
|---|---|
| **WebSockets, MQTT, gRPC/protobuf, MVC, OpenTelemetry, SSE, error budgets** | **New — not covered anywhere yet** |
| TCP/UDP/HTTP/TLS basics | Covered at survey depth in Week 3 Day 20 → **this module goes to operating depth** |
| Django/FastAPI | Compared in Week 4 Day 27 → **this module goes inside them** |
| Microservices | Argued in Week 4 Day 23 → **this module gives the decision framework** |
| Git/CI-CD | Covered Week 3 Day 18 → **this module adds internals and GitHub Actions specifics** |
| AI tools and LLM features | **New** — asked in nearly every 2026 loop; Day 15 |

**Where something is already covered, this module says so and goes deeper rather than repeating.**

---

## 2. The 14-day calendar

### T-Week 1 — Protocols (what moves the bytes)

| Day | Topic | File |
|---|---|---|
| 1 | TCP internals — handshake, congestion, TIME_WAIT, socket states | `01_tcp_udp_quic.md` |
| 2 | UDP, QUIC, and choosing not-TCP | `01_tcp_udp_quic.md` |
| 3 | HTTP/1.1, /2, /3 — semantics, caching, conditional requests | `02_http.md` |
| 4 | HTTPS/TLS — handshake, PKI, mTLS, the failures you'll actually see | `03_tls.md` |
| 5 | **WebSockets** — framing, scaling, vs SSE vs polling | `04_websockets.md` |
| 6 | **MQTT** ⚠️ *your daily protocol* — QoS, retained, LWT, sessions | `05_mqtt.md` |
| 7 | **RPC and gRPC** — protobuf, streaming, REST vs gRPC vs GraphQL | `06_rpc_grpc.md` |

### T-Week 2 — Tooling (what you operate)

| Day | Topic | File |
|---|---|---|
| 8 | **MVC/MVT/MVVM** + Django internals | `07_mvc_django.md` |
| 9 | FastAPI internals, ASGI, API design and versioning | `08_fastapi_api_design.md` |
| 10 | Monolith vs microservices — the decision framework | `09_monolith_microservices.md` |
| 11 | **Observability** — OTel, RED/USE, SLI/SLO/error budgets | `10_observability.md` |
| 12 | **Scalability** — capacity, LB, caching, queues, rate limiting | `11_scalability.md` |
| 13 | Git internals + **GitHub Actions** | `12_git_github_actions.md` |
| 14 | Python toolchain, debugging/profiling + **exam** | `13_toolchain.md`, `exams/EXAM_tooling.md` |
| 15 *(added 2026)* | **AI in the backend role** — your assistant workflow, LLM calls as a flaky dependency, structured output, RAG on pgvector, evals, OWASP LLM Top 10 2026 · exam bonus Section I | `14_ai_in_the_backend_role.md` |

---

## 3. The daily structure

| Block | Time | Work |
|---|---|---|
| **Read** | 60 min | The day's file. Stop at every 🎯 box and say it aloud. |
| **Observe** | 60 min | **Watch the protocol on the wire.** `tcpdump`, `curl -v`, browser devtools, `mosquitto_sub`. Every day has a lab. |
| **Build** | 60 min | Write the client/server. Break it deliberately. |
| **Rehearse** | 45 min | Record the day's interview answers in English. |

**The tools of the "Observe" block.** Each chapter explains its own commands and their output. So that you can install them in advance:

| Tool | What it shows |
|---|---|
| `tcpdump` | Every network packet that passes your machine, one line each. Needs `sudo` |
| `curl -v` | One HTTP request with all details: the connection, the TLS handshake, request and response headers |
| Browser devtools, tab *Network* (F12) | The same for everything a web page loads, with a time bar for each request |
| `mosquitto_sub`, `mosquitto_pub` | Command-line clients for MQTT: receive and send messages. Part of the Mosquitto broker |
| `docker` | Starts the servers for the experiments (a database, a broker) without installing them |

> **The "Observe" block is what makes this module stick.** You can read about the TCP handshake forever; watching `SYN → SYN-ACK → ACK` scroll past in `tcpdump` once is what makes it permanent. **Every day here has a command you run and watch.**

---

## 4. The framing that runs through the whole module

**For every protocol, be able to answer four questions.** This is the shape of a senior protocol answer, and it's what the files drill:

| # | Question | Why it's asked |
|---|---|---|
| **1** | **What problem does it solve?** | Anyone can recite a spec. Knowing the *why* means you can choose. |
| **2** | **What does it guarantee, and what does it not?** | This is where bugs live. TCP guarantees delivery to the *kernel buffer*, not to your application logic. |
| **3** | **What does it cost?** | Round trips, header overhead, connection state, operational burden. |
| **4** | **When would you pick something else?** | The trade-off. Always end here. |

🎯 **Worked example — the shape you're aiming for:**
> "TCP gives you reliable, ordered, flow-controlled delivery over an unreliable network. What it *doesn't* give you is any guarantee your application processed the message — a successful `send()` means it reached the kernel's buffer, and the connection can die before it's read. That's why application-level acknowledgement exists and why 'the TCP connection succeeded' is never sufficient for a payment. The cost is a round trip before any data flows, plus per-connection kernel state, which is why connection pooling matters so much. I'd pick UDP when timeliness beats completeness — or QUIC when I want reliability without TCP's head-of-line blocking."

---

## 5. Files

```text
tooling/
├── 00_TOOLING_TRACK.md        ← you are here
├── 01_tcp_udp_quic.md         Days 1–2
├── 02_http.md                 Day 3
├── 03_tls.md                  Day 4
├── 04_websockets.md           Day 5
├── 05_mqtt.md                 Day 6  ⚠️ highest value for you
├── 06_rpc_grpc.md             Day 7
├── 07_mvc_django.md           Day 8
├── 08_fastapi_api_design.md   Day 9
├── 09_monolith_microservices.md  Day 10
├── 10_observability.md        Day 11
├── 11_scalability.md          Day 12
├── 12_git_github_actions.md   Day 13
├── 13_toolchain.md            Day 14
└── 14_ai_in_the_backend_role.md  Day 15 (added 2026)
```

Exam: `exams/EXAM_tooling.md` + answer key.

---

## 6. The success test

By day 14 you should be able to:

- [ ] Draw the TCP handshake and teardown, and explain TIME_WAIT and why pooling fixes it
- [ ] Explain head-of-line blocking at three layers (HTTP/1.1, HTTP/2-over-TCP, and why QUIC fixes it)
- [ ] Walk the TLS handshake and explain why forward secrecy matters
- [ ] Choose between WebSockets, SSE, and polling, with reasons
- [ ] **Explain MQTT QoS 0/1/2 precisely, including why QoS 2 is rarely the right answer** ⚠️
- [ ] **Explain retained messages, Last Will, and clean vs persistent sessions in terms of a POS terminal losing power mid-transaction** ⚠️
- [ ] Explain the four gRPC streaming modes and when REST beats gRPC
- [ ] Explain MVC vs Django's MVT and why the naming differs
- [ ] Give the monolith-vs-microservices decision framework without dogma
- [ ] Define SLI, SLO, and error budget, and explain what an error budget is *for*
- [ ] Do back-of-envelope capacity estimation out loud
- [ ] Explain Git's object model and recover committed work after a bad reset, rebase or branch deletion with `reflog`
- [ ] Write a GitHub Actions workflow with matrix, caching, and OIDC — no long-lived AWS keys
- [ ] Describe your Python toolchain and defend each choice, including lock files for applications and ranges for libraries
- [ ] *(Day 15)* Explain what you build around an LLM call, how RAG and evals work, and why prompt injection must be contained instead of filtered

**Start with `01_tcp_udp_quic.md`.**
