# Day 6 — MQTT ⚠️ Your Daily Protocol

> **Read this first.**
>
> Your CV says you architect *"end-to-end AWS payment processing workflows (Lambda, **IoT Core**, routing rules) for new POS terminal models, handling complex transactional states including authorizations, voids, and reversions."*
>
> **AWS IoT Core is an MQTT broker.** A device that talks to it is normally an MQTT client, and routing rules in IoT Core are statements of its rules engine that act on MQTT topics (§7.2).
>
> You scored **1/4 on Cloud**. This is a protocol you operate in production, on a payment system. **If you can explain MQTT properly — QoS semantics, retained messages, Last Will, session persistence — in the specific context of a payment terminal losing power mid-transaction, that single answer plausibly moves Cloud from 1/4 to 3/4 on its own.**
>
> **This is the highest-leverage day in the entire program.**

---

## 1. What MQTT is and why it exists

### 1.1 The problem: 10,000 card terminals on bad networks

A **POS terminal** (point of sale) is the card machine in a shop. Imagine 10,000 of them, connected over mobile networks. The backend must receive their transactions, send them results and new settings, and know which ones are alive.

Try it with HTTP. The terminal can call your API, but your API cannot call the terminal: it has no public address and changes networks. So the terminal must poll. If each terminal asks "anything new?" every 5 seconds, that is 2,000 requests per second, almost all with an empty answer, and the mobile data is paid per megabyte. When the signal disappears for 20 seconds in the middle of a request, HTTP has no rule for what happens next. Every team invents its own.

### 1.2 The idea: one connection to a broker

**MQTT is a lightweight publish/subscribe protocol that runs over TCP.** It was created in 1999 to monitor oil pipelines over satellite links. (The name came from "Message Queuing Telemetry Transport". There are no queues in the usual sense, and today the name is officially not an acronym.)

Three roles:

- A **client** is any program that connects: a terminal, a backend worker, a dashboard.
- The **broker** is the server in the middle. All clients connect to it, never to each other. Mosquitto, EMQX and AWS IoT Core are brokers.
- A **topic** is the address of a message, a string such as `merchants/12345/terminals/POS-9876/status`.

A client **publishes** a message to a topic. The broker sends a copy to every client that **subscribed** to that topic.

```text
 POS-9876 ──publish──▶ ┌────────┐ ──▶ transaction service (subscribed to .../transactions)
                       │ broker │
 POS-9876 ◀── result ──└────────┘ ◀──publish── backend (topic .../commands)
                            │
                            └──────▶ dashboard (subscribed to .../status)
```

Publishers and subscribers do not know each other. They are decoupled in space (no addresses), in time (they do not have to be online together, if the broker keeps messages), and in synchronisation (nobody waits for the other). `week4_architecture/02_pubsub_messaging.md` §1 discusses these three decouplings in general.

Because the *terminal* opened the connection and keeps it open, the backend can send to it at any moment. This solves the "server cannot start" problem for devices.

### 1.3 The design constraints and what follows from them

Say these, because they explain every design choice:

- **Tiny devices** — kilobytes of memory, slow processors
- **Expensive, unreliable networks** — cellular, satellite, frequent disconnection
- **Battery power** — every byte and every wake-up of the radio costs energy

The consequences:

- **A 2-byte minimum packet header.** One byte holds the packet type and flags, and the next one to four hold the length.
- **One long-lived connection.** TCP and TLS handshakes happen once, not per message.
- **The broker does the hard work**, such as remembering subscriptions, storing messages and detecting dead clients.
- **Delivery guarantees in the protocol** (QoS, §2), because the network *will* fail.

### 1.4 How small is it really?

This script builds one status message as an MQTT packet, by hand, and as an HTTP request:

```python
"""size.py: one status message as an MQTT packet and as an HTTP request."""


def remaining_length(n: int) -> bytes:
    out = bytearray()
    while True:
        n, digit = divmod(n, 128)
        out.append(digit | 0x80 if n else digit)
        if not n:
            return bytes(out)


def publish(topic: str, payload: bytes, *, qos: int = 0, packet_id: int = 0,
            retain: bool = False, dup: bool = False) -> bytes:
    first = 0x30 | dup << 3 | qos << 1 | retain
    name = topic.encode()
    body = len(name).to_bytes(2, "big") + name
    if qos:
        body += packet_id.to_bytes(2, "big")
    body += payload
    return bytes([first]) + remaining_length(len(body)) + body


payload = b'{"state":"online"}'
packet = publish("m/123/t/POS-1/status", payload, qos=1, packet_id=42)
http = (
    b"POST /m/123/t/POS-1/status HTTP/1.1\r\n"
    b"Host: api.example.com\r\n"
    b"Authorization: Bearer " + b"x" * 200 + b"\r\n"
    b"Content-Type: application/json\r\n"
    b"Content-Length: 18\r\n\r\n" + payload
)
print(packet[:4].hex(" "), "...")
print("payload:", len(payload), " MQTT packet:", len(packet), " HTTP request:", len(http))
```

Output:

```text
32 2a 00 14 ...
payload: 18  MQTT packet: 44  HTTP request: 356
```

- `32` is binary `0011 0010`. The first four bits, `3`, mean PUBLISH. The next bit is **DUP** (a repeated delivery), the next two are the **QoS** level (here `01`), and the last is **RETAIN** (§4.1).
- `2a` is 42, the number of bytes that follow. Lengths above 127 use more bytes: 7 bits of the number per byte, and the top bit says "more follows".
- `00 14` is the topic length, 20. Then come the topic, a 2-byte packet id, and the payload.

So the envelope is 26 bytes, and 20 of them are the topic. The HTTP request needs 338, mostly for the login token that is sent every time. In MQTT you log in once, when you connect.

The payload is just bytes. MQTT does not care whether it is JSON, protobuf or an image.

> 🎯 **The opening:** "MQTT is a lightweight pub/sub protocol over TCP, built for constrained devices on unreliable networks. The design is dominated by that constraint — a 2-byte minimum header versus HTTP's hundreds, one long-lived connection instead of a handshake per request, and delivery guarantees built into the protocol rather than left to the application. **That last point is why it fits payment terminals: a POS device on cellular will lose connectivity mid-transaction, and the protocol has to have an answer for that rather than pushing it entirely onto the application.**"

---

## 2. ⚠️ QoS levels — the single most important thing here

**This is the question. Get it exactly right.**

### 2.1 Why TCP is not enough

"MQTT runs over TCP, and TCP is reliable. Why does it need its own guarantees?"

Because TCP's promise ends with the connection. The terminal writes a message into its socket, and the operating system accepts it. Then the signal disappears. Were the bytes delivered? TCP cannot tell the application. Even if they arrived in the broker's buffer, the broker may have crashed before reading them. After reconnecting there is a *new* TCP connection, which knows nothing about the old one.

So MQTT adds acknowledgements at the level of messages, and they survive a reconnect. The publisher chooses the **quality of service (QoS)** for each message: 0, 1 or 2.

### 2.2 QoS 0 — "At most once" (fire and forget)

```text
Publisher ──PUBLISH──▶ Broker
(no acknowledgement — sender never learns the outcome)
```

One transmission. **If the connection breaks at that moment, it's gone.** No storage, no retry, no ack.

**Use for:** frequent measurements where the next value replaces this one, such as signal strength every 10 seconds.

### 2.3 QoS 1 — "At least once"

```text
Publisher ──PUBLISH (id=42)──▶ Broker
Publisher ◀──── PUBACK (42) ── Broker
```

The publisher **stores the message until the PUBACK arrives**. The packet id connects the two. If the connection breaks first, the publisher sends the message again after reconnecting, with the **DUP** flag set.

**Guaranteed delivery, possible duplicates.** Here is how a duplicate appears:

```text
Publisher                              Broker
  |── PUBLISH id=42 ─────────────────────▶|  received, passed on to subscribers
  |          X◀──────────── PUBACK 42 ────|  the connection dies here
  |                                       |
  |── reconnect ─────────────────────────▶|
  |── PUBLISH id=42 DUP=1 ───────────────▶|  passed on AGAIN
  |◀──────────────────────── PUBACK 42 ───|
```

The publisher cannot know whether the PUBLISH or the PUBACK was lost. It must assume the worse case and repeat.

⚠️ Do not use the DUP flag or the packet id to remove duplicates in your application. The flag only says "I may have sent this before". The packet id is a 16-bit number that is reused as soon as its exchange is finished. Both belong to one hop, between one client and the broker. Put your own id in the payload.

**Use for:** almost everything. **This is the default you should reach for.**

### 2.4 QoS 2 — "Exactly once"

```text
Publisher ──PUBLISH (id=42)──▶ Broker      "here is message 42"
Publisher ◀──── PUBREC (42) ── Broker      "received, and I remember id 42"
Publisher ──PUBREL (42) ─────▶ Broker      "good, I will not send it again; forget the id"
Publisher ◀──── PUBCOMP (42) ─ Broker      "forgotten, done"
```

The trick is that the receiver **remembers the id** between PUBLISH and PUBREL. If the same PUBLISH arrives again in that time, the receiver recognises it and does not deliver it a second time. The second half (PUBREL and PUBCOMP) exists only so that both sides agree when the id may be forgotten and reused.

**Cost:** four packets, which is **two round trips instead of one**, and both sides must store state between them. For a battery-powered device that is expensive.

### 2.5 See the three guarantees

This simulation sends 10,000 messages from a publisher to a broker, and every packet has a 10 % chance of being lost. It simplifies one thing: it repeats immediately, while real clients repeat after a reconnect. The guarantees are the same.

```python
"""qos_sim.py: publisher -> broker over a link that loses 10 % of all packets."""
import random
from collections import Counter

LOSS = 0.10
MESSAGES = 10_000


class Link:
    def __init__(self) -> None:
        self.packets = 0

    def arrives(self) -> bool:
        self.packets += 1
        return random.random() >= LOSS


def qos0(link: Link, delivered: Counter[int]) -> None:
    for n in range(MESSAGES):
        if link.arrives():                       # PUBLISH, and that is all
            delivered[n] += 1


def qos1(link: Link, delivered: Counter[int]) -> None:
    for n in range(MESSAGES):
        while True:
            if link.arrives():                   # PUBLISH (DUP is set on a repetition)
                delivered[n] += 1                # the receiver cannot tell it is a repetition
                if link.arrives():               # PUBACK came back
                    break


def qos2(link: Link, delivered: Counter[int]) -> None:
    for n in range(MESSAGES):
        seen = False                             # the receiver stores the packet id
        while True:
            if link.arrives():                   # PUBLISH
                if not seen:
                    delivered[n] += 1
                    seen = True
                if link.arrives():               # PUBREC came back
                    break
        while not (link.arrives() and link.arrives()):   # PUBREL, PUBCOMP
            pass


random.seed(7)
print("QoS   lost  duplicated  packets per message")
for name, protocol in (("0", qos0), ("1", qos1), ("2", qos2)):
    link, delivered = Link(), Counter()
    protocol(link, delivered)
    lost = MESSAGES - len(delivered)
    duplicated = sum(1 for times in delivered.values() if times > 1)
    print(f"{name:3} {lost:6} {duplicated:11} {link.packets / MESSAGES:20.2f}")
```

Output:

```text
QoS   lost  duplicated  packets per message
0      983           0                 1.00
1        0         987                 2.34
2        0           0                 4.69
```

QoS 0 loses about 10 %. QoS 1 loses nothing but duplicates about 10 %, the cases where the PUBACK was lost. QoS 2 has neither problem and needs twice as many packets as QoS 1.

### 2.6 QoS is per hop, not end to end

A message makes two trips: publisher → broker, and broker → subscriber. **Each trip has its own QoS exchange.** The publisher chooses the level of the first trip. The subscriber names a *maximum* level when it subscribes. For the second trip the broker uses **the minimum of the two**.

```text
publisher ──QoS 2──▶ broker ──QoS min(2, 0) = 0──▶ subscriber that subscribed with QoS 0
```

**⚠️ The subtlety most people miss:** *"QoS is negotiated per-hop, not end-to-end. A publisher can send at QoS 2 while a subscriber subscribed at QoS 0 — and the effective QoS for that subscriber is the **minimum** of the two. So publishing at QoS 2 doesn't guarantee your subscriber gets exactly-once if they subscribed at QoS 0."* **That detail is a strong signal.**

It also means that a PUBACK tells the terminal only one thing: *the broker has it*. It does not say that your backend processed it, or that anyone was subscribed at all. If the terminal needs a business answer ("approved"), the backend must publish a separate result message.

### 2.7 Delivery is not processing

Suppose you have perfect QoS 2 on both hops. The subscriber receives a capture request for CHF 42.50 and starts to write to the database. It crashes. Two orders are possible:

- **Acknowledge first, then process.** After the crash the broker thinks the message is done. The capture is lost.
- **Process first, then acknowledge.** The database commit succeeds, then the crash comes before the acknowledgement. The message is delivered again. The capture happens twice.

No protocol can close this gap, because the broker cannot be part of your database transaction. The solution is on your side: **process first, acknowledge second, and make the processing idempotent.** *Idempotent* means that doing it twice has the same effect as doing it once.

```python
"""handler.py: a consumer that may receive the same message twice."""
import json
import sqlite3

db = sqlite3.connect(":memory:")
db.executescript("""
    CREATE TABLE processed (message_id TEXT PRIMARY KEY);
    CREATE TABLE captures  (payment_id TEXT, amount_minor INTEGER);
""")


def handle(raw: str) -> str:
    msg = json.loads(raw)
    try:
        with db:                                 # one transaction: both inserts or neither
            db.execute("INSERT INTO processed VALUES (?)", (msg["message_id"],))
            db.execute("INSERT INTO captures VALUES (?, ?)", (msg["payment_id"], msg["amount_minor"]))
    except sqlite3.IntegrityError:
        return "duplicate: already done, acknowledge it"
    return "captured"


message = '{"message_id": "POS-9876-000042", "payment_id": "p_1", "amount_minor": 4250}'
print(handle(message))
print(handle(message))
print("rows in captures:", db.execute("SELECT count(*) FROM captures").fetchone()[0])
```

Output:

```text
captured
duplicate: already done, acknowledge it
rows in captures: 1
```

The `message_id` is made by the terminal *once*, when the transaction starts, and stays the same in every repetition. The primary key makes the database reject the second insert. The id and the business change are in **one transaction**, so there is never an id without its capture or a capture without its id. Terminal name plus a counter that survives a restart is a good id.

### 🎯 The senior answer about QoS 2 — this is what distinguishes you

> "QoS 2 is exactly-once **per hop, between a client and the broker**, and it does genuinely provide that within the protocol. But I'd push back on reaching for it, for three reasons.
>
> **First, it's expensive**: four packets instead of two, plus persistent state on both ends between them, which matters on a constrained device.
>
> **Second, the guarantee usually doesn't extend as far as people think.** Exactly-once delivery to your subscriber's *network layer* isn't exactly-once *processing*. If your handler receives the message, starts writing to the database, and crashes, you either lost it or you get it again, depending on when you acknowledge. **So you need application-level idempotency regardless.**
>
> **Third, once you have idempotency, QoS 1 plus a dedup key gives you exactly-once *effects* at half the cost.** That's the same conclusion as the messaging discussion generally — at-least-once delivery plus an idempotent consumer beats trying to get exactly-once from the transport.
>
> **So for payments I'd use QoS 1 with an idempotency key on the transaction, and treat a unique-constraint violation as 'already processed.'** The place I'd consider QoS 2 is a low-frequency command where duplicate execution is genuinely unacceptable *and* idempotency is hard to implement — but I'd try quite hard to make it idempotent instead."

### 2.8 The section in one minute

**QoS 0**: PUBLISH, no answer, may be lost. **QoS 1**: PUBLISH/PUBACK, repeated until acknowledged, may be duplicated. **QoS 2**: PUBLISH/PUBREC/PUBREL/PUBCOMP, no loss and no duplicate on that hop, for twice the packets and stored state. QoS applies **per hop**, and a subscriber gets the **minimum** of publish and subscribe QoS. Delivery is not processing, so use **QoS 1 with an idempotent handler**.

---

## 3. Topics and wildcards

### 3.1 Topic names

Topics are **hierarchical strings with slashes between the levels**. Nobody creates them in advance. A topic exists because someone publishes to it. They are case-sensitive.

```text
merchants/12345/terminals/POS-9876/transactions/authorization
merchants/12345/terminals/POS-9876/status
merchants/12345/terminals/POS-9876/telemetry/battery
```

### 3.2 Wildcards

A subscription uses a **topic filter**, which may contain wildcards. Publishing always needs one exact topic.

| Wildcard | Meaning | Example |
|---|---|---|
| `+` | **Exactly one level** | `merchants/+/terminals/+/status` → all terminals, all merchants |
| `#` | **All remaining levels; must be last** | `merchants/12345/#` → everything under that merchant |

The rules fit into a few lines of code:

```python
"""topics.py: does a topic filter match a topic?"""


def matches(topic_filter: str, topic: str) -> bool:
    if topic.startswith("$") and topic_filter[0] in "+#":
        return False                              # system topics need an explicit filter
    wanted, actual = topic_filter.split("/"), topic.split("/")
    for i, part in enumerate(wanted):
        if part == "#":
            return True                           # this level and everything below
        if i >= len(actual) or part not in ("+", actual[i]):
            return False
    return len(wanted) == len(actual)


for topic_filter, topic in [
    ("merchants/+/terminals/+/status", "merchants/12345/terminals/POS-9876/status"),
    ("merchants/+/status", "merchants/12345/terminals/POS-9876/status"),
    ("merchants/12345/#", "merchants/12345/terminals/POS-9876/status"),
    ("merchants/12345/#", "merchants/12345"),
    ("merchants/12345/#", "merchants/99999/terminals/POS-1/status"),
    ("#", "$SYS/broker/clients/connected"),
]:
    print(f"{topic_filter:32} {topic:44} {matches(topic_filter, topic)}")
```

Output:

```text
merchants/+/terminals/+/status   merchants/12345/terminals/POS-9876/status    True
merchants/+/status               merchants/12345/terminals/POS-9876/status    False
merchants/12345/#                merchants/12345/terminals/POS-9876/status    True
merchants/12345/#                merchants/12345                              True
merchants/12345/#                merchants/99999/terminals/POS-1/status       False
#                                $SYS/broker/clients/connected                False
```

The second line is false because `+` never matches more than one level. The fourth line is true in the standard: `#` includes the parent level. AWS IoT Core differs here and does *not* match the parent. The last line shows that topics starting with `$` are special. `$SYS/…` holds the broker's own statistics by convention, and AWS uses `$aws/…`.

### 3.3 Designing a topic tree

- **Most general → most specific**, left to right, so that wildcards are useful.
- **Put the authorization boundary early.** `merchants/{id}/…` means one rule can give a merchant exactly its own subtree.
- **Separate directions and purposes.** Give device-to-cloud (`…/transactions`) and cloud-to-device (`…/commands`) different branches. Then a device can have permission to publish to one and only read the other, and it never receives its own messages.
- **Don't put values that never repeat in topics.** A topic per transaction id creates millions of topics. The transaction id belongs in the payload. Identities such as merchant and terminal belong in the topic.
- **No leading `/`.** `/a/b` and `a/b` are different topics, and the first one starts with an empty level.
- **No personal data.** Topics appear in logs and policies.

> "Topic design is essentially the same exercise as designing a partition key or a URL hierarchy. I'd put the tenant identifier early because that's the authorization boundary — AWS IoT policies can then use policy variables to scope a device to its own topics, so a compromised terminal can't subscribe to another merchant's transaction stream. **That's a real security property that falls out of getting the topic hierarchy right.**"

### 3.4 Enforcing the boundary

A topic tree protects nothing until the broker checks permissions. **Without rules, any authenticated client can subscribe to `#` and read every merchant's traffic.**

On a self-hosted Mosquitto broker the rules are in an **ACL** (access control list), a text file named by the `acl_file` setting:

```text
pattern readwrite merchants/%u/#
```

`pattern` applies the line to every client. `%u` is replaced by the username that the client logged in with (`%c` would be its client id). So user `12345` can touch only `merchants/12345/…`.

On AWS the same rule is an **IoT policy**, a JSON document attached to the device's certificate. §7.3 shows one.

### 3.5 The section in one minute

Topics are slash-separated names without prior declaration. In subscriptions, `+` matches one level and `#` everything below, at the end only. Order the levels from general to specific, with the **tenant first**, because it is the security boundary. Separate directions. Keep unique values in the payload. Then enforce the tree with an ACL or IoT policy.

---

## 4. ⚠️ Retained messages, Last Will, and sessions

**These three are what make MQTT suited to unreliable devices, and they're where you'll be probed if the interviewer knows the protocol.** Each one answers a different question:

| Question | Feature |
|---|---|
| I just connected. What is the state *now*? | Retained message |
| Who tells the others when a device dies? | Last Will |
| What happens to messages sent while I was offline? | Persistent session |

### 4.1 Retained messages

A support employee opens a dashboard that subscribes to `merchants/12345/terminals/POS-9876/status`. The terminal published `online` two hours ago and has nothing new to say. The dashboard shows an empty field, because pub/sub only delivers messages that are published *after* you subscribe.

If the terminal sets the **retain flag** when it publishes, the broker **stores that message as the last known value of the topic**. Every client that subscribes later receives it immediately.

```text
t=0    POS-9876 publishes  status = online   (retain)     broker stores it
t=2h   dashboard subscribes                               broker sends "online" at once, with the retain flag set
```

The delivered copy has its retain flag set only when it comes from storage. So the subscriber can tell "this is the stored state" from "this just happened".

> "Without retain, a client that subscribes to `terminals/POS-9876/status` waits until the *next* status publish — which could be minutes away — so it has no idea what the current state is. With retain, it gets the last known value immediately on subscribe. **It turns a stream into a stream plus a current-state snapshot.**
>
> The gotchas: **only one retained message per topic**, so it's last-value-wins, not a history. And **retained messages persist until explicitly cleared** — you clear one by publishing a zero-length payload with the retain flag. If you don't, a decommissioned terminal's stale 'online' status sits there forever, and a new dashboard subscribing believes it's live."

Retain *state* ("online", "firmware 4.2"), never *events or commands*. A retained "print receipt" command would be executed again at every reconnect.

### 4.2 Last Will and Testament (LWT)

The retained `online` creates a new problem. Someone pulls the plug of the terminal. It has no chance to publish `offline`, so the broker keeps telling everybody `online`.

The solution is to write the message in advance. **When it connects, the client gives the broker a message, the will.** The broker keeps it and publishes it **if the connection ends without a clean `DISCONNECT`**.

```text
CONNECT:
  will_topic:   merchants/12345/terminals/POS-9876/status
  will_payload: {"state": "offline", "reason": "unexpected"}
  will_qos:     1
  will_retain:  true
```

Exactly when does it fire?

| What happens | Will published? | When |
|---|---|---|
| Client sends `DISCONNECT` and closes | **No.** The broker deletes the will | – |
| The process crashes, but the device still runs | Yes | At once: the operating system closes the TCP connection, and the broker sees that |
| Power loss, signal loss, cable pulled | Yes | After **1.5 × keepalive** without any packet (§5): nobody is left to close the connection |
| Another client connects with the **same client id** | Yes, for the old connection | At once: the broker closes the old one |

Because a clean disconnect deletes the will, a terminal that shuts down normally should first publish its own retained `offline` with reason `shutdown`.

> 🎯 **The killer example, and it's your actual domain:**
>
> "LWT is how a POS terminal that loses power is detected. The device registers its will when it connects — 'if I vanish, publish offline to my status topic, retained.' Then when the terminal is unplugged mid-transaction, the broker notices the keepalive lapse and publishes that on its behalf. **The device announces its own death.**
>
> **Combining it with retain is the important part**: the last-known status is always available on the topic, so a monitoring dashboard subscribing at any moment sees the current state rather than waiting for the next heartbeat.
>
> The design detail I'd flag is that **on power loss LWT fires on keepalive timeout, not instantly** — the broker waits 1.5× the keepalive interval. For a payment terminal you'd tune keepalive down to get faster detection, and trade battery and network chatter for it. That's a real trade-off with a number attached."

### 4.3 The reconnect race

There is a trap with wills on mobile networks. The terminal loses its signal, finds another cell, and reconnects within 10 seconds, long before the broker has noticed that the old connection is dead:

```text
t=0    old connection loses its network; the broker does not know yet
t=10   terminal reconnects with the same client id
       broker accepts it and closes the OLD connection -> publishes the old will: "offline"
t=10   terminal publishes "online" (retain)
```

If the two messages are processed in the wrong order, a healthy terminal is shown as offline until it publishes again. Three defences:

- Publish `online` *after* the broker has accepted the connection (in the `on_connect` callback), never before.
- Put a session id or start time in both payloads, and ignore a will that belongs to an older session.
- Do not act immediately on `offline`. Wait a few seconds and check the state again before sending an alarm. MQTT 5 has a setting for this, the **will delay interval**: the broker waits that long and drops the will if the client is back.

### 4.4 Clean session vs persistent session

A **session** is what the broker remembers about a client: its subscriptions, the QoS 1 and 2 messages that wait for it, and the exchanges that were interrupted halfway. It is stored under the **client id**, a string that each client sends in CONNECT and that must be unique. The question is whether the session survives a disconnect.

| | `clean_session=True` (MQTT 3.1.1) | `clean_session=False`: a **persistent session** |
|---|---|---|
| In MQTT 5 | Clean Start = 1, Session Expiry = 0 | Clean Start = 0, Session Expiry > 0 |
| Subscriptions | Discarded on disconnect | **Kept by the broker** |
| QoS 1/2 messages while offline | **Lost** | **Queued and delivered on reconnect** |
| QoS 0 messages while offline | Lost | Usually lost (the standard lets the broker choose) |
| Half-finished QoS exchanges | Discarded | Continued |
| Use for | Dashboards, consumers that can reload state | **Devices that must not miss messages** |

For queuing you need **three things together**: a persistent session, the *same* client id on every connect, and QoS 1 on *both* the publish and the subscription. A frequent bug is a client id with a random suffix. Each connect then creates a new session, nothing is ever delivered from the old one, and the old ones accumulate in the broker. The opposite bug is two clients with the same id: each connect throws the other one out, and both reconnect forever.

> ⚠️ **"This is the setting that determines whether a terminal that loses connectivity for thirty seconds misses the transaction results that arrived meanwhile.** With a persistent session and QoS 1, the broker queues them and delivers on reconnect. With a clean session, they're gone.
>
> The cost is broker-side state — the broker holds a queue per offline client, so a fleet of devices that disconnect and never return leaks storage. **MQTT 5 fixed that with session expiry intervals**, so you can say 'keep my session for one hour, then discard it,' which is the right shape: persistent enough to survive a tunnel, bounded enough not to leak."

⚠️ **Queued is not always good.** Imagine the command "charge CHF 42.50" waiting in the queue while the terminal is offline for 40 minutes. The customer has paid in cash and left. Then the terminal comes back and starts the payment. Messages that lose their meaning need an expiry time: the message expiry interval of MQTT 5 (§6), or an `expires_at` field in the payload that the terminal checks.

### 4.5 The section in one minute

**Retained**: the broker stores the last message of a topic and gives it to new subscribers; clear it with an empty retained message. **Last Will**: the client leaves a message at connect, and the broker publishes it if the client disappears without `DISCONNECT`. Together, with the will retained, they keep a status topic correct even when the device cannot speak. **Persistent session**: subscriptions and QoS 1 messages survive a disconnect, under a stable client id. Bound it with an expiry, and give time-sensitive messages their own expiry.

---

## 5. Keepalive and connection lifecycle

### 5.1 The life of a connection

```text
Client                                         Broker
  |── TCP + TLS handshake ───────────────────────▶|
  |── CONNECT (client id, clean?, will, keepalive=60) ▶|
  |◀───────────── CONNACK (ok, session present = 1) ──|   "I still have your session"
  |── SUBSCRIBE commands, QoS 1 ─────────────────▶|       not needed if the session was present
  |◀──────────────────────────────── SUBACK ──────|       the granted QoS
  |── PUBLISH … PUBACK … ────────────────────────▶|
  |── PINGREQ ───────────────────────────────────▶|       nothing sent for a while
  |◀─────────────────────────────── PINGRESP ─────|
  |── DISCONNECT ────────────────────────────────▶|       the will is deleted
```

The **session present** flag in CONNACK tells the client whether the broker remembered it. If it is 0, the client must subscribe again.

### 5.2 How keepalive works

An idle TCP connection looks exactly like a dead one. So **the client sets `keepalive`, a number of seconds, in CONNECT, and promises to send something at least that often**: any packet, or a `PINGREQ` (2 bytes) if it has nothing to say. **If the broker sees nothing for 1.5 × keepalive, it closes the connection and publishes the will.**

The client library sends the pings. The client also notices a dead *broker*, because the `PINGRESP` does not come.

### 5.3 Choosing the number

The timeout counts from the *last packet*, not from the moment of death. If the terminal dies right after a packet, you wait the full 1.5 × keepalive. If it dies just before its next ping, most of the time has already passed. So the delay after the power loss is between 0.5 and 1.5 times the keepalive:

| Keepalive | Death noticed after | Idle traffic per day (4 bytes of MQTT per exchange, about 100 with TLS, TCP and IP headers) |
|---|---|---|
| 30 s | 15–45 s | 2,880 pings, about 0.3–0.6 MB |
| 60 s | 30–90 s | 1,440 pings, about half of that |
| 600 s | 5–15 min | 144 pings, almost nothing |

There is also a limit from outside. Mobile networks and routers drop quiet connections, some after a few minutes (`foundations/03_networks_from_scratch.md` §2.6 explains NAT). If the keepalive is longer than that, the connection dies while both ends believe in it.

The trade-off, with numbers: short keepalive = fast failure detection, more radio wake-ups, more battery and cellular data. Long keepalive = cheap, but a dead device looks alive for minutes. *"For a POS terminal on cellular I'd start around 30–60 seconds and tune based on how quickly the business needs to know a terminal is down."* On AWS IoT Core a value below 30 is treated as 30, so about 45 seconds is the best worst case there.

### 5.4 Reconnecting

After an outage of the broker or the mobile network, all terminals return at the same time. They need exponential backoff with **jitter** (a random part), exactly as in `tooling/04_websockets.md` §5.7. In `paho-mqtt`, the common Python client, `reconnect_delay_set(min_delay=1, max_delay=120)` controls the backoff. It doubles the delay but adds no random part, so for a large fleet add one yourself.

---

## 6. MQTT 5 — worth knowing you know it exists

### 6.1 Which version is in use

MQTT **3.1.1** (2014) is still very common. **MQTT 5** became a standard in 2019 (there is no version 4 by name), and AWS IoT Core supports both. The client selects the version when it connects.

| Feature | What it does and why it matters |
|---|---|
| **Reason codes on every ack** | In 3.1.1 a PUBACK had no error field: a broker that refused your message could only stay silent or cut the connection. **v5 tells you *why***: "not authorized", "quota exceeded", "packet too large". An enormous debugging improvement |
| **Session expiry interval** | The session is kept for N seconds after a disconnect. Bounded persistent sessions, which fixes the leak of §4.4 |
| **Message expiry interval** | A queued message is thrown away after N seconds. For results and commands that become worthless or dangerous |
| **Will delay interval** | The broker waits before publishing the will. Fixes the reconnect race of §4.3 |
| **Topic aliases** | Replace a long topic with a 2-byte number after its first use. In §1.4 that would save about 20 of 44 bytes per message |
| **User properties** | Free key/value metadata, like HTTP headers. **This is where you put a correlation ID or trace context** |
| **Request/response** | Two standard fields: `Response Topic` ("send the answer here") and `Correlation Data` ("this is my request number") |
| **Shared subscriptions** (`$share/group/topic`) | **Load-balance across consumers** — see below |
| **Flow control** | `Receive Maximum` limits how many unacknowledged QoS 1/2 messages may be on the way. That is backpressure: a slow receiver is not flooded |

### 6.2 Shared subscriptions

Your backend service processes the topic `merchants/+/terminals/+/transactions/#`. One instance is not fast enough, so you start three. In normal pub/sub **each instance receives every message**, and every payment is processed three times.

With a shared subscription, all three subscribe to `$share/payments/merchants/+/terminals/+/transactions/#`. The part `$share/payments/` names a group. The broker gives each message to **one member of the group**. Other groups and normal subscribers still get their own copy.

> *"Normally every subscriber to a topic gets every message — that's pub/sub. Shared subscriptions let a group of consumers compete for messages instead, so you can horizontally scale a backend consumer without each instance processing everything. It's MQTT gaining a queue semantic alongside its topic semantic — the same distinction as SNS versus SQS."*

(SNS and SQS are AWS's topic service and queue service.) The price is order: two messages of the same terminal may go to different instances and be processed in the wrong order. If order matters, put a sequence number in the payload, or route the messages into a queue that is ordered per terminal (SQS FIFO, or a Kafka partition).

---

## 7. AWS IoT Core specifics — your production environment

**Know these, because "I use IoT Core" invites them.**

### 7.1 What it is

AWS IoT Core is an MQTT broker that AWS operates, plus the parts around it: device identities, permissions, and a rules engine that passes messages to other AWS services. You do not see servers. You pay per message and per connection minute.

```text
POS terminal ──MQTT over TLS──▶ IoT Core broker ──▶ rules engine ──▶ SQS ──▶ Lambda ──▶ database
   (X.509 certificate)               ▲                    └────────▶ S3 (archive)
                                     └── backend publishes results and commands
```

A backend service does not need an MQTT connection to answer. It can publish with one HTTPS call, `boto3.client("iot-data").publish(topic=…, qos=1, payload=…)`.

### 7.2 The rules engine

A **rule** is an SQL-like statement that runs on each message, plus one or more actions:

```sql
SELECT *, topic(2) AS merchant_id, topic(4) AS terminal_id, timestamp() AS received_at
FROM 'merchants/+/terminals/+/transactions/#'
WHERE amount_minor > 10000
```

- `FROM` is a topic filter (§3.2), not a table.
- `SELECT *` takes all fields of the JSON payload. `topic(2)` is the second level of the topic, so the merchant id comes from the topic, where the policy controls it, and not from the payload, which the device could fake. `timestamp()` is the server's time in milliseconds.
- `WHERE` filters. Here only amounts above 100.00 pass.

The actions send the result to Lambda, SQS, SNS, DynamoDB, Kinesis, S3, Step Functions, or another topic. **An interviewer will read "routing rules" on your CV as this**, so check that it matches what you built.

⚠️ A rule does not wait for your code. It calls Lambda asynchronously. If an action fails, the message is lost unless you configured an **error action**, a second target for failed messages. For payments, a safer design is rule → SQS queue → Lambda, because the queue keeps the message until it is processed, and a dead-letter queue catches the ones that fail repeatedly.

### 7.3 Identity and permissions

Each device has its own **X.509 client certificate** and private key. During the TLS handshake the server proves its identity, as always, and then the *device* proves its own. This is **mutual TLS (mTLS)**, see `tooling/03_tls.md`. No password is shared between devices. If a terminal is stolen, you deactivate one certificate.

(IoT Core also accepts AWS-signed requests, called SigV4, which backend services use, and custom authorizers, where a Lambda function of yours checks a token.)

An **IoT policy** attached to the certificate says what the device may do:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": "iot:Connect",
      "Resource": "arn:aws:iot:eu-central-1:123456789012:client/${iot:Connection.Thing.ThingName}"
    },
    {
      "Effect": "Allow",
      "Action": ["iot:Publish", "iot:Receive", "iot:RetainPublish"],
      "Resource": "arn:aws:iot:eu-central-1:123456789012:topic/merchants/${iot:Connection.Thing.Attributes[merchantId]}/terminals/${iot:Connection.Thing.ThingName}/*"
    },
    {
      "Effect": "Allow",
      "Action": "iot:Subscribe",
      "Resource": "arn:aws:iot:eu-central-1:123456789012:topicfilter/merchants/${iot:Connection.Thing.Attributes[merchantId]}/terminals/${iot:Connection.Thing.ThingName}/commands"
    }
  ]
}
```

A **thing** is the entry for a device in the AWS registry, with a name and attributes. The `${…}` parts are **policy variables**: AWS fills them in for each connection. So one policy serves the whole fleet, and each terminal can still reach only its own subtree. Resources are ARNs, the AWS format for names. `topic/…` is used for publishing and receiving, `topicfilter/…` for subscribing. `iot:RetainPublish` is a separate permission for retained messages. The `/*` keeps the example short, but it also lets a terminal publish to its own `commands` topic. For the strict separation of §3.3, list only `…/status` and `…/transactions/*` under `iot:Publish`.

`${iot:ClientId}` also exists, but the *device* chooses its client id. It is only safe if the `iot:Connect` statement restricts which id this certificate may use.

**Fleet provisioning** answers the question of how 10,000 certificates get onto 10,000 devices: the device leaves the factory with a temporary shared certificate, and exchanges it for its own at the first start.

### 7.4 Device Shadow

You want to change a setting on a terminal that is offline. A **Device Shadow** is a JSON document that AWS stores for the device, with two halves:

```json
{
  "state": {
    "desired":  {"tip_enabled": true, "volume": 3},
    "reported": {"tip_enabled": false, "volume": 3},
    "delta":    {"tip_enabled": true}
  },
  "version": 17
}
```

The backend writes `desired`. The device writes `reported`. AWS calculates `delta`, the difference. When the terminal comes online, it reads the delta, turns tips on, and reports the new value. Then the delta is empty.

It is the same idea as Kubernetes: you declare the target state, and someone works until the real state matches. The `version` number lets a writer say "only if it is still version 17", so two writers do not overwrite each other. Use a shadow for *settings*, where only the final value matters. Do not use it for transactions, where every single message matters.

### 7.5 Where IoT Core differs from the standard

This list is what separates "I read about MQTT" from "I run it on AWS":

| Topic | IoT Core behaviour |
|---|---|
| **QoS 2** | **Not supported** — QoS 0 and 1 only |
| **The QoS 2 failure mode** | ⚠️ When QoS 2 is requested, the broker **doesn't send a PUBACK or SUBACK**. An MQTT 3.1.1 client gets no clear error and waits. With MQTT 5 the CONNACK announces `Maximum QoS = 1`, so a good client library can refuse at once |
| **Retained messages and wildcards** | ⚠️ A subscription **with a wildcard does not receive retained messages**. Only an exact topic does. A dashboard for all terminals cannot subscribe to `merchants/+/terminals/+/status` and expect the current states. Load them from a table that a rule fills, or call `GetRetainedMessage` per topic |
| **Persistent sessions (3.1.1)** | Expire **one hour** after the disconnect by default (adjustable for the account) |
| **Stored messages** | Delivered at a maximum of 10 per second after a reconnect. 300 waiting messages need 30 seconds |
| **Duplicates** | Possible even with QoS 0, and without the DUP flag |
| **Order** | Not guaranteed |
| **`a/#`** | Does not match `a` itself |
| **Payload** | **128 KB maximum**; larger messages disconnect the client with a client error (`PAYLOAD_LIMIT_EXCEEDED`). Put big files in S3 and send the link |
| **Shared subscriptions** | Supported. If at least one member of the group has a persistent session, QoS 1 messages are **queued** while no member is online (added in 2025) |
| **Presence** | AWS publishes its own events on `$aws/events/presence/connected/{clientId}` and `…/disconnected/{clientId}`, with a reason (for example `MQTT_KEEP_ALIVE_TIMEOUT`) and a version number for ordering. AWS recommends them over the will for connection state, because wills can arrive out of order during a reconnect |
| **Basic Ingest** | Publish to `$aws/rules/{rule name}/…`. The message goes straight to the rule and not through pub/sub, which saves the messaging fee. Nobody can subscribe to it |

> ⚠️ **"AWS IoT Core doesn't support QoS 2" is a fact worth knowing cold** — it means the exactly-once option in §2 isn't even available in that environment, which *forces* the QoS 1 + idempotency design. **That's a great thing to say**: "The decision was made for me by the platform, and I think it's the right one anyway."

---

## 8. 🎯 The full rehearsed answer — the POS terminal story

### 8.1 Follow one payment, with the power cut in the middle

Before the answer itself, here is the situation the interviewer will push you into:

```text
t0   terminal creates message_id = POS-9876-000042, saves it, publishes the authorization request, QoS 1
t1   broker stores it, answers PUBACK          -> only means: the broker has it
t2   rule -> queue -> Lambda: message_id is new, ask the acquirer (the merchant's bank side)
t3   ⚡ the terminal loses power
t4   the acquirer approves; the backend stores AUTHORIZED and publishes the result, QoS 1
t5   the broker sends the result, gets no PUBACK, and keeps it, because the session is persistent
t6   1.5 × keepalive after the last packet, the broker publishes the will: offline (retained)
t7   the terminal starts again, finds 000042 unfinished on its disk, reconnects
t8a  back quickly: it receives the queued result, or asks for the state of 000042, and finishes
t8b  back too late: the backend has already reversed the authorization, so the hold on the card is gone
```

What each party knows is the key point. The broker guarantees that messages are not lost. It does **not** decide at t8 whether the payment is still wanted. That needs a rule in the payment logic: *if the terminal does not confirm within N seconds, reverse the authorization*. A **reversal** cancels an authorization whose outcome one side does not know (`domain/01_card_payments.md` §4).

### 8.2 The answer

⚠️ **Before you tell it:** this is a model answer about how such a system is built, not a description of yours. Compare each claim with the system you really worked on: topic structure, QoS, keepalive value, use of the will, session type, direct Lambda or a queue. Change what is different. "We did not use the will; we used AWS presence events" is a stronger sentence than a perfect answer that breaks at the first follow-up.

**Q: "Tell me about the terminal communication architecture."**

> "The terminals talk MQTT to AWS IoT Core, which is a managed MQTT broker, and the rules engine routes messages to Lambda based on topic patterns.
>
> **MQTT rather than HTTP because of the constraints.** A POS terminal is on cellular, frequently loses connectivity, and shouldn't pay for a TLS handshake per transaction. MQTT holds one long-lived connection, and the header is a couple of bytes rather than hundreds. And it's bidirectional — the backend pushes configuration and transaction results down to the device, which is awkward with request/response HTTP.
>
> **I'd structure topics tenant-first** — `merchants/{id}/terminals/{id}/...` — because that's the authorization boundary. IoT policies use policy variables to scope each device to its own subtree, so a compromised terminal can't subscribe to another merchant's transaction stream. Each device authenticates with its own X.509 certificate, so it's mutual TLS, not a shared secret.
>
> **On delivery guarantees: QoS 1, at-least-once, plus application-level idempotency.** IoT Core doesn't support QoS 2 at all, but I'd have chosen QoS 1 regardless — exactly-once delivery to the network layer isn't exactly-once *processing*, since the handler can crash after receiving and before committing. So the transaction carries an idempotency key, the handler writes it in the same transaction as the state change, and a duplicate becomes a unique-constraint violation that counts as success. **At-least-once plus idempotency gives you exactly-once effects at half the protocol cost.**
>
> **For device state, the interesting pieces are Last Will and retained messages.** A terminal registers a will at connect — 'if I disappear, publish offline to my status topic, retained.' So when a terminal is unplugged mid-transaction, the broker publishes that on its behalf once keepalive lapses, and because it's retained, anyone who subscribes to that terminal's status later sees the current state instead of waiting for a heartbeat. The broker waits 1.5× keepalive, so keepalive is a tunable trade between how fast we notice a dead terminal and how much battery and cellular data we spend.
>
> **And persistent sessions matter for correctness:** with `clean_session` false and QoS 1, a terminal that drops for thirty seconds gets its queued messages on reconnect rather than losing them. The cost is broker-side state per offline device, which a session expiry bounds.
>
> **What I'd flag as the hard part** is that none of this makes the *business* logic simpler. The protocol gets bytes there reliably; the payment state machine still has to handle a terminal that authorized but never confirmed capture, which is a reconciliation problem, not a transport one."

**That last paragraph is what makes it a senior answer** — it distinguishes what the protocol solves from what it doesn't.

### 8.3 The follow-ups

**"What does the PUBACK mean for the terminal?"** That the broker has stored the message. Nothing about the payment. The approval is a separate message from the backend.

**"The result message arrives 20 minutes late. What does the terminal do?"** It compares the time and the transaction's state. The sale is no longer open, so it does not print a receipt. The backend should already have reversed the authorization after its timeout.

**"How do you find out that a rule loses messages?"** An error action on each rule that writes to a queue, an alarm on that queue, and a daily reconciliation: compare the transactions the terminals counted with those the backend stored.

**"When would you not use MQTT?"** For a few requests per day per client, HTTP is easier to operate. For large files, use HTTP with S3. Between backend services, use a queue or a log such as SQS or Kafka, which keep messages for days and can replay them.

---

## 9. Lab

**Goal:** see each guarantee with your own eyes: retained state, a will in both of its forms, queued messages, and a shared subscription. About 90 minutes.

**Setup.** You need Docker and `uv`. Mosquitto version 2 accepts only local connections until it has a configuration file, so create one. A line `listener 1883` opens the standard MQTT port, and `allow_anonymous true` permits clients without login (**for a lab only**).

```bash
mkdir mqtt-lab && cd mqtt-lab
printf 'listener 1883\nallow_anonymous true\n' > mosquitto.conf
docker run --rm -d --name mq -p 1883:1883 \
  -v "$PWD/mosquitto.conf:/mosquitto/config/mosquitto.conf" eclipse-mosquitto:2
uv init . && uv add paho-mqtt
```

The command-line clients are inside the container. These two aliases make them short to type. Run them in **every terminal** you open:

```bash
alias sub='docker exec -it mq mosquitto_sub'
alias pub='docker exec -it mq mosquitto_pub'
```

Options used below: `-t` topic, `-m` message, `-q` QoS, `-r` retain, `-n` empty message, `-v` print the topic too, `-i` client id, `-c` keep the session, `-C 1` stop after one message, `-d` show the packets.

**In zsh** (the default shell of macOS), run `setopt interactivecomments` once in each terminal. Without it, zsh doesn't accept the comments after `#` in the commands below.

**Step 1. Publish and subscribe.** Terminal A:

```bash
sub -t 'merchants/+/terminals/+/status' -v
```

Terminal B:

```bash
pub -t 'merchants/123/terminals/POS-1/status' -m '{"state":"online"}'
```

Terminal A prints `merchants/123/terminals/POS-1/status {"state":"online"}`. If B says "Connection refused", check with `docker logs mq` that the configuration was loaded.

**Step 2. Retained.** Publish first, subscribe afterwards:

```bash
pub -t 'test/retained' -m 'I persist' -r
sub -t 'test/retained' -C 1        # prints "I persist" at once
pub -t 'test/retained' -n -r       # clears it
sub -t 'test/retained' -C 1 -W 3   # -W 3: give up after 3 seconds; prints nothing
```

**Step 3. Look at the packets.**

```bash
pub -t 'test/qos' -m 'hi' -q 1 -d
pub -t 'test/qos' -m 'hi' -q 2 -d
```

Expected for the second command, shortened (the exact format depends on the version):

```text
sending CONNECT
received CONNACK (0)
sending PUBLISH (d0, q2, r0, m1, 'test/qos', ... (2 bytes))
received PUBREC (Mid: 1)
sending PUBREL (m1)
received PUBCOMP (Mid: 1, RC:0)
sending DISCONNECT
```

`d0` is the DUP flag, `m1` the packet id. With `-q 1` there is one PUBACK instead of the three packets after PUBLISH. You will not see DUP=1 here, because it needs a broken connection. Drill D8.6 in `practice/U08_protocols.md` does that with a fault proxy.

**Step 4. Last Will — the important one.** Save as `terminal.py`:

```python
"""terminal.py: a terminal with a status topic and a Last Will."""
import os
from typing import Any

import paho.mqtt.client as mqtt

STATUS = "merchants/123/terminals/POS-9876/status"


def on_connect(client: mqtt.Client, userdata: Any, flags: mqtt.ConnectFlags,
               reason_code: Any, properties: Any) -> None:
    print("connected:", reason_code, "| session present:", flags.session_present)
    client.publish(STATUS, '{"state":"online"}', qos=1, retain=True)


client = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2, client_id="POS-9876", clean_session=False)
client.will_set(STATUS, '{"state":"offline","reason":"unexpected"}', qos=1, retain=True)
client.on_connect = on_connect
client.connect("localhost", 1883, keepalive=10)
print("pid", os.getpid())
client.loop_forever()
```

`CallbackAPIVersion.VERSION2` selects the function signatures of `paho-mqtt` 2.x; examples written for 1.x leave it out and fail. `will_set` must come before `connect`, because the will is part of the CONNECT packet. `loop_forever` runs the network loop, including pings and reconnects.

In terminal A, run `sub -t 'merchants/#' -v`. In terminal B, start `uv run python terminal.py` and note the pid. In terminal C, do two experiments:

1. `kill -9 <pid>` kills the process. **The will appears at once.** The operating system closed the TCP connection, and the broker saw it.
2. Start the terminal again. Now `kill -STOP <pid>`. This freezes the process, but its connection stays open, like a device without power. **The will appears after 5 to 15 seconds**: 1.5 × 10, counted from the last packet (§5.3). (Later, `kill -9` the frozen process.)

Then open a *new* subscriber with `sub -t 'merchants/123/terminals/POS-9876/status' -C 1`. It immediately prints the offline status. That is the retained will.

**Step 5. Persistent session.**

```bash
sub -t 'lab/orders' -q 1 -i backend-1 -c            # subscribe with a kept session, then press Ctrl-C
for i in 1 2 3 4 5; do pub -t 'lab/orders' -q 1 -m "order $i"; done
sub -t 'lab/orders' -q 1 -i backend-1 -c            # prints order 1 to order 5
```

Do it again without `-c` in both `sub` commands and with `-i backend-2`: nothing is printed. Do it a third time *with* `-c` and `-i backend-3`, but publish with `-q 0`: Mosquitto does not queue QoS 0 by default, so again nothing. **That contrast is the lesson**: session, client id and QoS must all be right.

**Step 6. Shared subscription.** In two terminals, run `sub -t '$share/workers/jobs' -v`. The single quotes stop the shell from replacing `$share`. In a third terminal, run `for i in 1 2 3 4 5 6; do pub -t jobs -m "job $i"; done`. Each job appears in only one of the two.

**Step 7. An idempotent consumer.** Run `handler.py` from §2.7. Then break it on purpose: remove the insert into `processed`, run it again, and see two rows. Next, think about this variant: two *separate* `with db:` blocks, first the id, then the capture. What happens if the program crashes between them?

<details markdown="1">
<summary><strong>Answer to step 7</strong></summary>

The id is stored, the capture is not. When the message is delivered again, the handler finds the id, says "duplicate", and acknowledges. The capture is lost for ever, and nothing reports an error. In the reverse order (first the capture, then the id), a crash between them creates a second capture on redelivery. Only one common transaction is correct.

</details>

Clean up with `docker stop mq`.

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
19. The terminal received a PUBACK for its authorization request. What does it know, and what does it not know?
20. On IoT Core, a dashboard subscribes to `merchants/+/terminals/+/status` and shows nothing until a terminal changes state. Why, and what do you do?
21. A healthy terminal is sometimes shown as offline right after it changed the mobile cell. Explain.

<details markdown="1">
<summary><strong>Answers</strong></summary>

**1.** Any three: one long-lived connection, so no new TCP and TLS handshake per message; an envelope of a few bytes instead of hundreds; the backend can push to the device at any time; delivery guarantees that survive a reconnect; the broker detects dead devices and stores messages for offline ones.

**2.** QoS 0: PUBLISH, nothing else. QoS 1: PUBLISH, PUBACK; the sender keeps the message and repeats it after a reconnect until the PUBACK arrives, so duplicates are possible. QoS 2: PUBLISH, PUBREC, PUBREL, PUBCOMP; the receiver remembers the packet id until PUBREL and ignores a repeated PUBLISH.

**3.** It needs twice the packets and stored state on both sides. It covers only one hop. And it does not cover processing: a crash between receiving and committing still loses or repeats the work. So you need an idempotent handler anyway, and with that, QoS 1 is enough. Store the message id and the business change in one transaction, and treat a unique-constraint violation as "already done".

**4.** QoS 0 on the way from broker to subscriber: the minimum of both. The publisher's hop was still exactly-once.

**5.** The last message published to a topic with the retain flag. The broker stores one per topic and sends it to every new subscriber at once. You clear it by publishing an empty payload with the retain flag to the same topic.

**6.** The broker keeps it without a time limit (unless it was published with an MQTT 5 message expiry). Every new dashboard sees a terminal as "online" that no longer exists. Clearing the retained status must be part of decommissioning.

**7.** A message that the client gives to the broker at CONNECT. The broker publishes it when the connection ends without a clean DISCONNECT: crash, network loss, keepalive timeout, or another client that takes over the same client id. It is not published after a clean DISCONNECT.

**8.** The will is one message at one moment. A dashboard that connects later would miss it, and would even receive the old retained `online`. If the will is retained, it replaces `online`, and the stored state is right.

**9.** On power or network loss, the broker waits 1.5 × keepalive after the last packet. With 60 s, the terminal is reported 30 to 90 seconds after it died. A shorter keepalive detects faster and costs more battery and data. If only the process dies, the connection closes and the will fires at once.

**10.** On disconnect the broker forgets the subscriptions, the QoS 1/2 messages that arrive while the client is offline, and half-finished QoS exchanges. The client must subscribe again and never sees the missed messages.

**11.** In 3.1.1 a session is either deleted at once or kept without a limit in the protocol. Devices that never return leave queues in the broker for ever. MQTT 5 lets each client set a time, for example one hour: long enough for a tunnel, short enough not to collect garbage.

**12.** A subscription of the form `$share/group/filter`. The broker gives each message to only one member of the group. So you can run several consumers of the same topic and share the load, like a queue. The order across members is not guaranteed.

**13.** For example: reason codes (you learn *why* a publish was refused), message expiry (an old command does not execute an hour later), session expiry (no endless sessions), user properties (trace id without changing the payload), shared subscriptions (scale consumers), receive maximum (backpressure).

**14.** It runs an SQL-like statement on messages whose topic matches a filter, can select and enrich fields, and sends the result to other AWS services. In the terminal system it routes transaction messages from the device topics to the Lambda functions that process them. It does not wait for the result, so configure an error action.

**15.** For settings of devices that may be offline. The backend writes the desired state, the device reports the real one, and AWS computes the difference. The device applies it when it reconnects. It is not a message queue: only the final state counts.

**16.** With its own X.509 certificate and private key, in mutual TLS. A policy attached to the certificate limits the client id and the topics. Lost devices are blocked by deactivating their certificate.

**17.** 0 and 1. For QoS 2 it sends no PUBACK or SUBACK; an MQTT 5 client learns the maximum in the CONNACK.

**18.** `merchants/{merchant}/terminals/{terminal}/{status|transactions|commands|telemetry}`. The merchant is first, because it is the security boundary, and one policy with variables can cover a merchant's subtree. The terminal is second, so a device is limited to its own branch. The purpose is last, so `merchants/+/terminals/+/status` selects one purpose for the fleet, and up and down directions have separate permissions. The transaction id is in the payload.

**19.** It knows that the broker accepted the message. It does not know whether a rule matched, whether the backend processed it, or whether the bank approved. It must wait for the result message, and after a timeout treat the outcome as *unknown* and ask or reverse. It must not simply start a new payment.

**20.** IoT Core does not deliver retained messages to subscriptions with wildcards. The dashboard only sees changes after it subscribed. Let a rule write each status into a table, load the table when the page opens, and use the subscription for changes. Or use fleet indexing, or subscribe to exact topics for a few devices.

**21.** The reconnect race. The new connection with the same client id makes the broker close the old one, which publishes the old will `offline`. If it is processed after the new `online`, the status is wrong. Publish `online` after CONNACK, include a session id or time in the payload, wait a few seconds before you react to `offline`, or use a will delay (MQTT 5) or the AWS presence events with their version number.

</details>

**Tomorrow: RPC and gRPC.**
