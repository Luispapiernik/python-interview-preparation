# Day 6 — MQTT ⚠️ Your Daily Protocol

> **Read this first.**
>
> Your CV says you architect *"end-to-end AWS payment processing workflows (Lambda, **IoT Core**, routing rules) for new POS terminal models, handling complex transactional states including authorizations, voids, and reversions."*
>
> **AWS IoT Core is an MQTT broker.** Every POS terminal in that system is an MQTT client. The routing rules are the IoT Core rules engine acting on MQTT topics.
>
> You scored **1/4 on Cloud**. This is a protocol you operate in production, on a payment system, and it appeared twice in 96,000 words of prep as a passing mention. **If you can explain MQTT properly — QoS semantics, retained messages, Last Will, session persistence — in the specific context of a payment terminal losing power mid-transaction, that single answer plausibly moves Cloud from 1/4 to 3/4 on its own.**
>
> **This is the highest-leverage day in the entire program.**

---

## 1. What MQTT is and why it exists

**MQTT** (Message Queuing Telemetry Transport) is a **lightweight publish/subscribe protocol over TCP**, designed for constrained devices and unreliable networks.

**Design constraints it was built for** — say these, they explain every design choice:

- **Tiny devices** — kilobytes of RAM, 8-bit microcontrollers
- **Expensive, unreliable networks** — cellular, satellite, high packet loss, frequent disconnection
- **Battery power** — every byte and every wake-up costs energy

**Consequences:**

- **2-byte minimum packet header.** Compare to HTTP's hundreds of bytes of text headers.
- **Long-lived connection** — connect once, not per message. No handshake per transaction.
- **Broker-mediated pub/sub** — publishers and subscribers never know about each other (the three decouplings from Week 4 Day 23: space, time, synchronisation).
- **Built-in QoS** — because the network *will* fail and the device may not be able to retry intelligently.

> 🎯 **The opening:** "MQTT is a lightweight pub/sub protocol over TCP, built for constrained devices on unreliable networks. The design is dominated by that constraint — a 2-byte minimum header versus HTTP's hundreds, one long-lived connection instead of a handshake per request, and delivery guarantees built into the protocol rather than left to the application. **That last point is why it fits payment terminals: a POS device on cellular will lose connectivity mid-transaction, and the protocol has to have an answer for that rather than pushing it entirely onto the application.**"

---

## 2. ⚠️ QoS levels — the single most important thing here

**This is the question. Get it exactly right.**

### QoS 0 — "At most once" (fire and forget)

```
Publisher ──PUBLISH──▶ Broker
(no acknowledgement — sender never learns the outcome)
```
One transmission. **If the network drops it, it's gone.** No storage, no retry, no ack.
**Use for:** high-frequency telemetry where the next reading supersedes this one — temperature every second, a heartbeat, a signal-strength report.

### QoS 1 — "At least once"

```
Publisher ──PUBLISH (id=42)──▶ Broker
Publisher ◀──── PUBACK ────────  Broker
(if PUBACK doesn't arrive, resend with the DUP flag set)
```
**Guaranteed delivery, possible duplicates.** If the PUBACK is lost, the sender retransmits a message the broker already has — so the subscriber sees it twice.
**Use for:** almost everything. **This is the default you should reach for.**

### QoS 2 — "Exactly once"

```
Publisher ──PUBLISH (id=42)──▶ Broker      store id, don't deliver yet
Publisher ◀──── PUBREC ────────  Broker      "received"
Publisher ──── PUBREL ────────▶ Broker      "release it"
Publisher ◀──── PUBCOMP ───────  Broker      "done"
```
**Four-packet handshake.** The broker records the packet ID on PUBREC and discards a duplicate PUBLISH with the same ID, guaranteeing single delivery.
**Cost:** 4 round trips instead of 2, and **both sides must persist state between packets** — which for a battery-powered device is expensive.

### 🎯 The senior answer about QoS 2 — this is what distinguishes you

> "QoS 2 is exactly-once **delivery from publisher to broker to subscriber**, and it does genuinely provide that within the protocol. But I'd push back on reaching for it, for three reasons.
>
> **First, it's expensive**: four packets instead of two, plus persistent state on both ends between them, which matters on a constrained device.
>
> **Second, the guarantee usually doesn't extend as far as people think.** Exactly-once delivery to your subscriber's *network layer* isn't exactly-once *processing*. If your handler receives the message, starts writing to the database, and crashes — the broker considers it delivered. On reconnect you either lost it or you get it again, depending on your session and ack settings. **So you need application-level idempotency regardless.**
>
> **Third, once you have idempotency, QoS 1 plus a dedup key gives you exactly-once *effects* at half the cost.** That's the same conclusion as the messaging discussion generally — at-least-once delivery plus an idempotent consumer beats trying to get exactly-once from the transport.
>
> **So for payments I'd use QoS 1 with an idempotency key on the transaction, and treat a unique-constraint violation as 'already processed.'** The place I'd consider QoS 2 is a low-frequency command where duplicate execution is genuinely unacceptable *and* idempotency is hard to implement — but I'd try quite hard to make it idempotent instead."

**⚠️ The subtlety most people miss:** *"QoS is negotiated per-hop, not end-to-end. A publisher can send at QoS 2 while a subscriber subscribed at QoS 0 — and the effective QoS for that subscriber is the **minimum** of the two. So publishing at QoS 2 doesn't guarantee your subscriber gets exactly-once if they subscribed at QoS 0."* **That detail is a strong signal.**

---

## 3. Topics and wildcards

Topics are **hierarchical, slash-delimited strings** — no pre-declaration, they simply exist when published to.

```
merchants/12345/terminals/POS-9876/transactions/authorization
merchants/12345/terminals/POS-9876/status
merchants/12345/terminals/POS-9876/telemetry/battery
```

**Wildcards — subscribe only:**

| Wildcard | Meaning | Example |
|---|---|---|
| `+` | **Exactly one level** | `merchants/+/terminals/+/status` → all terminals, all merchants |
| `#` | **Multi-level, must be last** | `merchants/12345/#` → everything under that merchant |

**Topic design principles — this is a real design skill:**

- **Most general → most specific**, left to right, so wildcards are useful
- **Put the natural authorization boundary early** — `merchants/{id}/...` means an IoT policy can grant a merchant access to exactly its own subtree
- **Don't put volatile data in topics** — a topic per transaction ID means unbounded topic cardinality
- **No leading `/`** — `/a/b` and `a/b` are different topics and the leading slash creates an empty first level
- **Reserve `$SYS/`** — broker metrics live there by convention

> "Topic design is essentially the same exercise as designing a partition key or a URL hierarchy. I'd put the tenant identifier early because that's the authorization boundary — AWS IoT policies can then use policy variables like `${iot:ClientId}` to scope a device to its own topics, so a compromised terminal can't subscribe to another merchant's transaction stream. **That's a real security property that falls out of getting the topic hierarchy right.**"

On a self-hosted broker the same boundary is an **ACL**: Mosquitto's `acl_file` can say `pattern readwrite merchants/%u/#`, where `%u` is the authenticated username (or `%c` the client id), so each device can only touch its own subtree. Without an ACL, any authenticated client can subscribe to `#` and read every merchant's traffic.

---

## 4. ⚠️ Retained messages, Last Will, and sessions

**These three are what make MQTT suited to unreliable devices, and they're where you'll be probed if the interviewer knows the protocol.**

### Retained messages

A publish with the **retain flag** makes the broker **store that message as the last known value for the topic**. Any client subscribing *later* immediately receives it.

> "Without retain, a client that subscribes to `terminals/POS-9876/status` waits until the *next* status publish — which could be minutes away — so it has no idea what the current state is. With retain, it gets the last known value immediately on subscribe. **It turns a stream into a stream plus a current-state snapshot.**
>
> The gotchas: **only one retained message per topic**, so it's last-value-wins, not a history. And **retained messages persist until explicitly cleared** — you clear one by publishing a zero-length payload with the retain flag. If you don't, a decommissioned terminal's stale 'online' status sits there forever, and a new dashboard subscribing believes it's live."

### Last Will and Testament (LWT)

The client registers a message **at connect time** that the broker publishes **if the client disconnects ungracefully** — network drop, power loss, keepalive timeout. Not sent on a clean `DISCONNECT`.

```
CONNECT:
  will_topic:   merchants/12345/terminals/POS-9876/status
  will_payload: {"state": "offline", "reason": "unexpected"}
  will_qos:     1
  will_retain:  true
```

> 🎯 **The killer example, and it's your actual domain:**
>
> "LWT is how a POS terminal that loses power is detected. The device registers its will when it connects — 'if I vanish, publish offline to my status topic, retained.' Then when the terminal is unplugged mid-transaction, the broker notices the keepalive lapse and publishes that on its behalf. **The device announces its own death.**
>
> **Combining it with retain is the important part**: the last-known status is always available on the topic, so a monitoring dashboard subscribing at any moment sees the true current state rather than waiting for the next heartbeat.
>
> The design detail I'd flag is that **LWT fires on keepalive timeout, not instantly** — so detection latency is roughly 1.5× the keepalive interval. For a payment terminal you'd tune keepalive down to get faster detection, and trade battery and network chatter for it. That's a real trade-off with a number attached."

### Clean session vs persistent session

| | `clean_session=True` (MQTT 3.1.1) / `cleanStart=True` (v5) | `clean_session=False` |
|---|---|---|
| Subscriptions | Discarded on disconnect | **Retained by the broker** |
| QoS 1/2 messages while offline | **Lost** | **Queued and delivered on reconnect** |
| In-flight message state | Discarded | Preserved |
| Use for | Stateless consumers, dashboards | **Devices that must not miss messages** |

> ⚠️ **"This is the setting that determines whether a terminal that loses connectivity for thirty seconds misses the transaction results that arrived meanwhile. With a persistent session and QoS 1, the broker queues them and delivers on reconnect. With a clean session, they're gone.
>
> The cost is broker-side state — the broker holds a queue per offline client, so a fleet of devices that disconnect and never return leaks memory. **MQTT 5 fixed that with session expiry intervals**, so you can say 'keep my session for one hour, then discard it,' which is the right shape: persistent enough to survive a tunnel, bounded enough not to leak."

---

## 5. Keepalive and connection lifecycle

**`keepalive` is set by the client in CONNECT.** The client must send *something* — a PUBLISH or a PINGREQ — within that interval. **If the broker sees nothing for 1.5× keepalive, it declares the client dead and fires the LWT.**

```
Client ──PINGREQ──▶ Broker
Client ◀─PINGRESP── Broker
```

**The trade-off is explicit and worth stating with numbers:** short keepalive = fast failure detection, more radio wake-ups, more battery and cellular data. Long keepalive = cheap, but a dead device looks alive for minutes. *"For a POS terminal on cellular I'd start around 30–60 seconds and tune based on how quickly the business needs to know a terminal is down."*

---

## 6. MQTT 5 — worth knowing you know it exists

Released 2019; AWS IoT Core supports it. Key additions:

| Feature | Why it matters |
|---|---|
| **Reason codes on every ack** | v3.1.1 gave you a bare CONNACK failure with almost no detail. **v5 tells you *why*.** Enormous debugging improvement. |
| **Session expiry interval** | Bounded persistent sessions — fixes the leak above |
| **Message expiry interval** | Queued messages that become worthless can self-discard |
| **Topic aliases** | Replace a long topic with a 2-byte integer after first use — meaningful on constrained links |
| **User properties** | Arbitrary key/value metadata — **this is where you put a correlation ID or trace context** |
| **Request/response pattern** | `ResponseTopic` + `CorrelationData` as first-class protocol fields |
| **Shared subscriptions** (`$share/group/topic`) | **Load-balance across consumers** — turns a topic into a competing-consumers queue. Big deal for scaling backend consumers. |
| **Flow control** | `ReceiveMaximum` bounds in-flight messages — backpressure |

> **Shared subscriptions are the one to highlight for backend work:** *"Normally every subscriber to a topic gets every message — that's pub/sub. Shared subscriptions let a group of consumers compete for messages instead, so you can horizontally scale a backend consumer without each instance processing everything. It's MQTT gaining a queue semantic alongside its topic semantic — the same distinction as SNS versus SQS."*

---

## 7. AWS IoT Core specifics — your production environment

**Know these, because "I use IoT Core" invites them:**

| Concept | Detail |
|---|---|
| **Rules engine** | SQL-like statements over MQTT topics: `SELECT * FROM 'merchants/+/terminals/+/transactions/#' WHERE amount > 100`, routing to Lambda, DynamoDB, Kinesis, SNS, SQS, Step Functions. **This is what "routing rules" on your CV means.** |
| **Device Shadow** | A JSON document holding `desired` and `reported` state, so you can set configuration on a device that's currently offline and it reconciles when it reconnects. **This is the CRDT-ish answer to intermittent connectivity.** |
| **Auth** | **X.509 client certificates per device** (mTLS — Day 4) rather than shared credentials. Also SigV4 and custom authorizers. |
| **IoT policies** | Topic-scoped, with policy variables like `${iot:Connection.Thing.ThingName}` so a device can only publish to its own topics |
| **Limits worth knowing** | **128 KB max message payload** (rejected above that with `PAYLOAD_LIMIT_EXCEEDED`); **QoS 2 is not supported** — QoS 0 and 1 only |
| **The QoS 2 failure mode** | ⚠️ Request QoS 2 and the broker simply **doesn't send a PUBACK or SUBACK** — it doesn't cleanly reject you, your client just hangs waiting for an ack that never comes. **That's a nasty debugging experience and a great war-story detail.** |
| **Shared subscriptions** | Supported, and AWS **added message queuing for them in 2025** — so an offline shared-subscription consumer group can now have messages queued rather than dropped |
| **Basic Ingest** | Skips the pub/sub broker for rules-only traffic — cheaper |
| **Fleet provisioning** | Bootstrapping certificates onto devices at manufacture or first boot |

> ⚠️ **"AWS IoT Core doesn't support QoS 2" is a fact worth knowing cold** — it means the exactly-once discussion in §2 isn't even available to you in that environment, which *forces* the QoS 1 + idempotency design. **That's a great thing to say**: "The decision was made for me by the platform, and I think it's the right one anyway."

---

## 8. 🎯 The full rehearsed answer — the POS terminal story

**Q: "Tell me about the terminal communication architecture."**

> "The terminals talk MQTT to AWS IoT Core, which is a managed MQTT broker, and the rules engine routes messages to Lambda based on topic patterns.
>
> **MQTT rather than HTTP because of the constraints.** A POS terminal is on cellular, frequently loses connectivity, and can't afford a TLS handshake per transaction. MQTT holds one long-lived connection, and the header is a couple of bytes rather than hundreds. And it's bidirectional — the backend pushes configuration and transaction results down to the device, which is awkward with request/response HTTP.
>
> **Topics are structured tenant-first** — `merchants/{id}/terminals/{id}/...` — because that's the authorization boundary. IoT policies use policy variables to scope each device to its own subtree, so a compromised terminal can't subscribe to another merchant's transaction stream. Each device authenticates with its own X.509 certificate, so it's mutual TLS, not a shared secret.
>
> **On delivery guarantees: QoS 1, at-least-once, plus application-level idempotency.** IoT Core doesn't support QoS 2 at all, but I'd have chosen QoS 1 regardless — exactly-once delivery to the network layer isn't exactly-once *processing*, since the handler can crash after receiving and before committing. So the transaction carries an idempotency key, the handler writes it in the same transaction as the state change, and a duplicate becomes a unique-constraint violation we treat as success. **At-least-once plus idempotency gives you exactly-once effects at half the protocol cost.**
>
> **For device state, the interesting pieces are Last Will and retained messages.** Each terminal registers a will at connect — 'if I disappear, publish offline to my status topic, retained.' So when a terminal is unplugged mid-transaction, the broker publishes that on its behalf once keepalive lapses, and because it's retained, any dashboard subscribing later immediately sees the true current state instead of waiting for a heartbeat. Detection latency is about 1.5× keepalive, so keepalive is a tunable trade between how fast we notice a dead terminal and how much battery and cellular data we spend.
>
> **And persistent sessions matter for correctness:** with `clean_session` false and QoS 1, a terminal that drops for thirty seconds gets its queued messages on reconnect rather than losing them. The cost is broker-side state per offline device, which MQTT 5's session expiry bounds properly.
>
> **What I'd flag as the hard part** is that none of this makes the *business* logic simpler. The protocol gets bytes there reliably; the payment state machine still has to handle a terminal that authorized but never confirmed capture, which is a reconciliation problem, not a transport one."

**That last paragraph is what makes it a senior answer** — it distinguishes what the protocol solves from what it doesn't.

---

## 9. Lab

```bash
# Broker + clients
docker run -it -p 1883:1883 -p 9001:9001 eclipse-mosquitto
# (may need a mosquitto.conf with `listener 1883` and `allow_anonymous true`)
brew install mosquitto        # or: apt install mosquitto-clients
pip install paho-mqtt
```

**Do all of these — each demonstrates one concept:**

```bash
# 1. Basic pub/sub
mosquitto_sub -h localhost -t 'merchants/+/terminals/+/status' -v &
mosquitto_pub -h localhost -t 'merchants/123/terminals/POS-1/status' -m '{"state":"online"}'

# 2. Retained: subscribe AFTER publishing and still receive it
mosquitto_pub -h localhost -t 'test/retained' -m 'I persist' -r
mosquitto_sub -h localhost -t 'test/retained' -C 1        # receives it immediately

# 3. Clear a retained message (zero-length payload + retain)
mosquitto_pub -h localhost -t 'test/retained' -n -r

# 4. Wildcards
mosquitto_sub -h localhost -t 'merchants/#' -v

# 5. QoS + DUP flag: watch retransmission with -d
mosquitto_pub -h localhost -t 'test/qos' -m 'hi' -q 1 -d
```

```python
# 6. Last Will — the important one. Run this, then kill -9 it.
import paho.mqtt.client as mqtt, time
c = mqtt.Client(client_id="POS-9876", clean_session=False)
c.will_set("merchants/123/terminals/POS-9876/status",
           '{"state":"offline","reason":"unexpected"}', qos=1, retain=True)
c.connect("localhost", 1883, keepalive=10)
c.publish("merchants/123/terminals/POS-9876/status",
          '{"state":"online"}', qos=1, retain=True)
c.loop_forever()
# In another terminal:  mosquitto_sub -h localhost -t 'merchants/#' -v
# Then:  kill -9 <pid>   → after ~15s (1.5 × keepalive) the will fires. WATCH THIS HAPPEN.
```

```python
# 7. Persistent session: prove queued delivery
#    a) connect with clean_session=False, subscribe qos=1, disconnect
#    b) publish 5 messages while it's offline
#    c) reconnect with the SAME client_id → receive all 5
#    d) repeat with clean_session=True → receive none. That contrast IS the lesson.
```

---

## 10. Self-check — you must be fluent on all of these

1. Why MQTT rather than HTTP for a constrained device? Three reasons.
2. Describe QoS 0, 1, and 2 — the packet flow for each.
3. **Why is QoS 2 usually the wrong choice, and what do you do instead?**
4. What is the effective QoS when a publisher uses 2 and a subscriber subscribed at 0?
5. What is a retained message, and how do you clear one?
6. What happens if you never clear a decommissioned device's retained status?
7. What is Last Will and Testament? When does it fire and when does it *not*?
8. Why combine LWT with retain?
9. What determines LWT detection latency, and what's the trade-off in tuning it?
10. Clean vs persistent session — what specifically is lost with clean?
11. What problem does MQTT 5's session expiry solve?
12. What are shared subscriptions and what do they enable?
13. Name three MQTT 5 features and why each matters.
14. What is the IoT Core rules engine and what does it do in your system?
15. What is a Device Shadow for?
16. How does a device authenticate to IoT Core?
17. **Which QoS levels does IoT Core support?**
18. Design a topic hierarchy for a multi-tenant terminal fleet and justify the ordering.

**Tomorrow: RPC and gRPC.**
