# Workshop Project 6 — fleetpulse: An IoT Telemetry Platform

> **Mission:** build Drill 5: thousands of simulated devices reporting over MQTT, a real-time dashboard and an archival analytics path. It is close to the POS-terminal and AWS IoT Core work on your CV (IoT Core is a managed MQTT broker), but here you run every part yourself. **Portfolio pitch:** shows range beyond CRUD-and-payments — streaming, async at scale, the hot-path/cold-path split, and a protocol most engineers can't discuss. It's also your asyncio showcase: 2,000 concurrent simulated devices is where the event loop earns its keep.

**Stack:** Python asyncio, an MQTT broker (Mosquitto or EMQX in compose), `aiomqtt`, Redis, FastAPI + SSE, Parquet (pyarrow) + DuckDB, a small web dashboard. **Repo name:** `fleetpulse`. **Effort:** 2 weeks.

**Prerequisites:** `tooling/05_mqtt.md` §2 to §5, `week2_python/02_asyncio.md` §5 and §6, `tooling/04_websockets.md` §4, and Drill 5 in `week7_security_design/05_system_design_drills.md`. Project P8.3 in `practice/U08_protocols.md` is a good warm-up with the same client library.

**What is given here and what you write.** The page gives the message formats, the storage layout, the configuration files, the tests for the two difficult parts, and the page of the dashboard. You write the Python code of the simulator, the ingestion, the API and the archive.

| Word | Meaning here |
|---|---|
| **Broker** | The MQTT server. Devices publish messages to *topics*, and subscribers get them |
| **QoS 1** | "At least once": the sender repeats a message until it is acknowledged, so duplicates are possible |
| **Retained** | The broker keeps the last message of a topic and gives it to every new subscriber |
| **LWT** (Last Will and Testament) | A message that a device leaves with the broker, to be published if the device disappears without a goodbye |
| **Keepalive** | The device promises to send something at least every N seconds. After 1.5 × N the broker gives up |
| **SSE** (Server-Sent Events) | One long HTTP response through which the server sends events to a browser |
| **Parquet** | A file format that stores a table column by column |
| **DuckDB** | A database for analysis that runs inside your Python process and reads Parquet files directly |

---

## Architecture (the hot/cold split is the whole idea)

```text
2000× async device simulators ──MQTT QoS1──▶ broker ──▶ ingestion service (asyncio)
   (retained status, LWT)                                    │
                                          ┌─────────────────┴─────────────────┐
                                    HOT PATH                              COLD PATH
                              rolling aggregates → Redis            batch → Parquet (partitioned
                              → SSE → live dashboard                by date and type) → DuckDB queries
```

**Why two paths?** The two users ask different questions. An operator asks "which terminals are offline *now*?". That needs a small amount of current data, in milliseconds. An analyst asks "which model failed most often in the last 90 days?". That needs all the data, and one minute later is fine. One database for both would be too slow for the first or too expensive for the second. And a heavy analysis must never slow down the live picture.

### The numbers first

```text
messages             2,000 devices / 30 s             =  67 per second
per day              2,000 x 2,880                    =  5.76 million
bytes                67/s x 200 bytes                 =  13 kB per second, 1.2 GB per day as JSON
connections          2,000 open at the same time, almost always idle
```

The message rate is small. The interesting number is the 2,000 connections, and that is the case for asyncio: each connection waits nearly all the time (`week2_python/02_asyncio.md` §1).

### Topics and messages

`{id}` is for example `pos-0042`.

| Topic | QoS, retained | Payload | When |
|---|---|---|---|
| `fleet/{id}/status` | 1, yes | `{"boot": "9f2c", "seq": 17, "type": "pos", "model": "B2", "battery": 81, "device_time": "…", "sent_at": 1797936000.123}` | Directly after each connect, then every 30 s |
| `fleet/{id}/errors` | 1, no | `{"boot": "9f2c", "seq": 4, "code": "PRINTER_JAM", "device_time": "…"}` | When an error happens |
| `fleet/{id}/conn` | 1, yes | `{"state": "online", "boot": "9f2c"}`; the *will*: `{"state": "offline", "boot": "9f2c"}` | At connect; the will by the broker |

- `boot` is a random id that the simulated device chooses when it starts. `seq` counts up from 1 within one boot, separately for each topic. Together they identify a message.
- `device_time` comes from the device's own clock, which is wrong on purpose (see M1).
- `sent_at` exists only in this lab. All processes run on one machine and share one clock, so `now - sent_at` is the true delay. With real devices you couldn't measure it like this.

### Repository layout

```text
fleetpulse/
├── compose.yml  mosquitto.conf  pyproject.toml  README.md
├── docs/  design.md  adr/  load-test.md
├── src/fleetpulse/
│   ├── devices.py       M1  the simulator:  python -m fleetpulse.devices --count 2000 --interval 30
│   ├── messages.py      M1  the payloads as pydantic models or dataclasses, parse and dump
│   ├── sequence.py      M2  duplicates and gaps         (no I/O)
│   ├── ingest.py        M2  the consumer:   python -m fleetpulse.ingest
│   ├── hot.py           M2  everything that touches Redis
│   ├── liveness.py      M3  online, suspect, offline    (no I/O)
│   ├── api.py           M3  FastAPI: snapshot, SSE, the page
│   ├── archive.py       M4  the Parquet writer and the daily compaction
│   └── history.py       M4  generates 90 days of the past
├── static/index.html    M3
├── analysis/            M4  SQL files and one notebook
└── tests/
```

`sequence.py` and `liveness.py` contain the difficult decisions and know nothing about MQTT, Redis or time. The time comes in as an argument. That is why their tests need no broker and no waiting.

### Setup

```yaml
# compose.yml
services:
  broker:
    image: eclipse-mosquitto:2
    ports: ["1883:1883"]
    volumes: ["./mosquitto.conf:/mosquitto/config/mosquitto.conf:ro"]
    ulimits: {nofile: 8192}        # each connection needs a file descriptor
  redis:
    image: redis:7-alpine
    ports: ["6379:6379"]
```

```text
# mosquitto.conf
listener 1883
allow_anonymous true
max_queued_messages 50000
```

`allow_anonymous true` is for the laptop only. `max_queued_messages` limits how many messages the broker keeps for a subscriber that is offline. The default is 1,000. At 67 messages per second that is full after 15 seconds, and the rest is thrown away silently. With 50,000 the ingestion service may be away for 12 minutes.

```bash
uv init --package fleetpulse && cd fleetpulse
uv add "aiomqtt>=2.5,<3" redis "fastapi[standard]>=0.135" pyarrow duckdb pydantic
uv add --dev pytest ruff mypy
docker compose up -d
ulimit -n 4096                     # in every terminal that runs the simulator
```

⚠️ **Pin `aiomqtt` below version 3.** Version 3 is available as a pre-release and has a different interface (`client.messages()` instead of `client.messages`, manual acknowledgement, MQTT 5 only). This page describes version 2.

**Check the setup.** In one terminal `docker compose exec broker mosquitto_sub -t 'fleet/#' -v`, in another `docker compose exec broker mosquitto_pub -t fleet/test/status -m hello`. The first one prints `fleet/test/status hello`.

## Milestones

| Days | Milestone | The proof that it is done |
|---|---|---|
| 85 | M1 | 2,000 clients in the broker's statistics, 67 messages per second |
| 86–88 | M2 | The counters agree although messages are repeated and the service is restarted |
| 89–92 | M3 | Pull the plug of 100 devices and watch the dashboard |
| 93–95 | M4 | Three analyses find the facts that you hid in the data |
| 96–98 | M5 | A table with the limit, the bottleneck, and the second measurement; the post |

### M1 — The device fleet (Day 85)

2,000 simulated devices as asyncio tasks (this is the point — one thread, thousands of concurrent connections, the event-loop model from Foundations 1/Week 2 at real scale): each connects with a **Last Will** message (retain set), publishes status every 30 s at **QoS 1**, and occasionally "dies" (drops without disconnecting) so LWT fires. Bounded with a semaphore; clean cancellation on shutdown. **Say the number: 2,000 devices × every 30 s ≈ 67 msg/s sustained** — compute it in the README before choosing anything.

**One device, as pseudocode:**

```text
device(i):
    boot = random hex, clock_error = random between -600 and +600 seconds
    wait a random time between 0 and the interval          (otherwise 2,000 reports arrive in one moment)
    loop for ever:
        connect with will = conn/offline, keepalive 20     (at most 50 connects at a time: a semaphore)
        publish conn/online, then a status report at once
        every interval: publish a status report
        connection lost → wait a random time up to min(60, 2^attempt) seconds, count the attempt, again
```

**Steps**

1. `messages.py`: the three payloads, with `parse(bytes)` and `dump()`. A broken payload raises *one* exception type of yours.
2. One device, without any error handling. Watch it with `mosquitto_sub`.
3. The reconnect loop. Stop the broker (`docker compose stop broker`), start it again, and see the device come back.
4. All devices in one `asyncio.TaskGroup`. Hold the semaphore only during the connect, not for the life of the connection. Otherwise only 50 devices are ever online.
5. The clean end: `SIGINT` and `SIGTERM` cancel the group, and every device publishes `conn/offline` itself before it disconnects, because a clean goodbye deletes the will (`week2_python/02_asyncio.md` §5).
6. **Death.** `async with client:` always says goodbye. For a real death you need a process that dies: start `--count 100 --first 1900` in a second process, and use the signals below.

| What you simulate | How | What the broker sees |
|---|---|---|
| The device program crashes | `kill -9 <pid>` | The operating system closes the TCP connection; the will comes at once |
| Power or network is gone | `kill -STOP <pid>` (freezes the process) | Nothing. The will comes after 1.5 × keepalive |
| Bad network | The devices connect through `fault_proxy.py --listen 11883 --target 127.0.0.1:1883 --reset-rate 0.01` (folder `practice/harness/`) | Connections break at random |

**Measure:** `docker compose exec broker mosquitto_sub -t '$SYS/broker/clients/connected' -C 1` prints the number of clients (`-C 1` ends after one message; the value is refreshed every 10 seconds). Count the messages per second with a tiny subscriber of your own.

**Expected:** about 2,000 clients plus your subscriber, and 67 messages per second without spikes. One Python process with a CPU load far below one core.

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. `aiomqtt.Client(hostname, identifier=…, will=aiomqtt.Will(topic, payload, qos=1, retain=True), keepalive=20)`. The identifier must be the same after each reconnect.
2. A lost connection appears as `aiomqtt.MqttError`, from `publish` or at the end of `async with`. Put the `try` around the whole `async with`.
3. Create the client object once per device and enter `async with client:` again after a loss. The library allows this, and QoS 1 messages without an acknowledgement stay in the object.
4. Sleep until a *planned* time (`next_at += interval`), not for a fixed duration. Otherwise each device drifts by its own publishing time.

</details>

<details markdown="1">
<summary><strong>If it doesn't work</strong></summary>

- **`Too many open files`:** `ulimit -n 4096` in this terminal, then start again.
- **Devices connect and lose the connection all the time:** two devices have the same identifier. The broker throws the older one out.
- **The start takes long:** version 2 of the library makes each connect in a thread of a small pool. 2,000 connects need some time, and that is realistic. Real fleets are slow to reconnect too.
- **All reports arrive in one second:** the random start is missing.

</details>

### M2 — Ingestion (Day 86–88)

An async consumer: dedup by `(device_id, seq)` (at-least-once → idempotent, the five-costume idea in its MQTT costume), use **server receive time** for ordering (device clock skew — Foundations 6), update rolling aggregates in Redis. Backpressure: bounded queues, and a documented drop/shed policy when a burst exceeds capacity.

(*The five costumes*: idempotency appears in this program as an HTTP key, a database constraint, a queue consumer, an ETL job and here as an MQTT handler. It is always the same idea: recognise the repetition.)

**The flow in the process**

```text
MQTT reader ──▶ bounded queue (10,000) ──▶ processor: parse → sequence gate ──▶ batch of up to 500 messages or 100 ms
                  full? policy below                                              ├──▶ Redis, one pipeline
                                                                                  └──▶ archive buffer (M4)
```

**Part 1: the sequence gate.** It answers two questions about each message: is it new, and how many are missing before it?

```python
from dataclasses import dataclass


@dataclass(frozen=True, slots=True)
class Verdict:
    is_new: bool
    missed: int            # how many numbers were skipped directly before this one


class SequenceGate:
    def check(self, device_id: str, boot: str, seq: int) -> Verdict: ...
```

These tests describe it completely. Copy them to `tests/test_sequence.py`:

```python
from fleetpulse.sequence import SequenceGate, Verdict


def test_repetition_is_old() -> None:
    gate = SequenceGate()
    assert gate.check("d1", "boot-a", 1) == Verdict(is_new=True, missed=0)
    assert gate.check("d1", "boot-a", 1) == Verdict(is_new=False, missed=0)


def test_gap_is_counted_and_a_late_message_is_old() -> None:
    gate = SequenceGate()
    gate.check("d1", "boot-a", 1)
    assert gate.check("d1", "boot-a", 4) == Verdict(is_new=True, missed=2)
    assert gate.check("d1", "boot-a", 3) == Verdict(is_new=False, missed=0)


def test_a_restart_may_begin_at_one_again() -> None:
    gate = SequenceGate()
    gate.check("d1", "boot-a", 900)
    assert gate.check("d1", "boot-b", 1) == Verdict(is_new=True, missed=0)
    assert gate.check("d1", "boot-a", 901) == Verdict(is_new=False, missed=0)     # late, from before the restart


def test_devices_are_independent() -> None:
    gate = SequenceGate()
    gate.check("d1", "boot-a", 7)
    assert gate.check("d2", "boot-a", 7).is_new
```

A late message counts as old. For the hot path that is right, because a newer state is already there. The archive must decide for itself (M4).

**Part 2: Redis.** Four keys, all written by `hot.py`:

| Key | Type | Content | Why |
|---|---|---|---|
| `device:{id}` | hash | `type`, `model`, `battery`, `last_seen`, `state`, `boot`, `seq` | One line of the dashboard, and the memory of the gate after a restart |
| `last_seen` | sorted set, score = receive time | all device ids | "Who was silent for 75 s?" is one range query: `ZRANGEBYSCORE last_seen -inf <limit>` |
| `minute:{unix minute}` | hash of counters | `received`, `new`, `old`, `missed`, `dropped`, `battery_sum` | Rolling values: the last five minutes are the sum of five hashes. `EXPIRE` after one hour removes old ones |
| `fleet.changes` | pub/sub channel | device lines that changed | Feeds M3 |

A **rolling aggregate** is a number over the last N minutes. You don't store every message for it, but one counter per minute, and you add the counters. Store sum and count, not the average, because averages can't be added.

Send the commands of a whole batch in one *pipeline*, which means in one round trip:

```text
one command group per message    1 round trip, about 0.5 ms  →  at most 2,000 messages per second
500 messages per pipeline        1 round trip + the work     →  the round trip is no longer the limit
```

**Part 3: when the queue is full.** Decide before it happens, and write it into an ADR (a one-page record of a decision).

⚠️ **What the library does.** `aiomqtt` 2 puts every incoming message into its own queue. This queue has *no limit* by default, so a slow consumer lets the memory grow. With `max_queued_incoming_messages=N`, it **discards** new messages when the queue is full, with a log line. And QoS 1 messages are acknowledged when they arrive, *before* your code has processed them. So a crash of the ingestion loses what was in memory, although "QoS 1" stands in the design.

For status reports this is acceptable: the next one comes in 30 seconds, and the lost ones are counted by `missed`. For errors it isn't. The policy of this project:

| Message | Queue full | Crash of the ingestion |
|---|---|---|
| `status` | Discard the *oldest* message in the queue and count `dropped`: a newer report of the same device follows anyway | Accept the loss |
| `errors` | Never drop. A connection of its own, small and slow is fine | Must survive: acknowledge only after storing |

For `errors` you need manual acknowledgement. `paho-mqtt`, the library below `aiomqtt`, has it: `Client(..., manual_ack=True)`, and `client.ack(message.mid, message.qos)` after the write. Run this small consumer in its own thread or process.

**Steps**

1. The gate, until its tests are green.
2. The reader and the processor with a queue, without Redis: print the counters every 10 seconds.
3. `hot.py` with one function `apply(batch)`, which builds one pipeline.
4. A persistent session: `identifier="ingest"`, `clean_session=False`, subscriptions with QoS 1. The broker then keeps messages while the service restarts.
5. The queue limit and the policy. Test it with an artificial `await asyncio.sleep` in the processor.
6. The error consumer.

**Acceptance test, by hand:**

| Do | Expected |
|---|---|
| Run 5 minutes without faults | about 20,000 `received` (4,000 per minute), `missed` = 0 |
| Devices for 5 minutes through `fault_proxy.py --listen 11883 --target 127.0.0.1:1883 --lose-response-rate 0.02`, which delivers a message and then loses the answer | `old` > 0: the device got no acknowledgement and repeats |
| `docker compose restart redis` | The service reconnects and doesn't die. The device hashes come back within 30 s |
| Stop the ingestion with `Ctrl-C` for 60 s | `missed` stays near 0: the broker kept about 4,000 messages |
| The same with `max_queued_messages` at its default | `missed` ≈ 3,000: only 1,000 were kept |

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. The gate needs the last `seq`, the current boot and the *previous* boot of each device. Without the previous one, a late message from the old boot looks like another restart.
2. Collect a batch like this: wait for the first message without a limit, then take more with `asyncio.timeout_at` until 100 ms are over or 500 are collected.
3. Discarding the oldest: `queue.get_nowait()`, then `queue.put_nowait(new)`. There is no `await` between them, so no other task can interfere.
4. The gate works in memory. At the start, fill it with `boot` and `seq` from the device hashes. Write these two fields in the same pipeline as the counters, with `transaction=True`, so that both change together or not at all.

</details>

<details markdown="1">
<summary><strong>If it doesn't work</strong></summary>

- **After a restart, dead devices look alive:** on subscribing, the broker sends the *retained* status of every device, also of those that died yesterday. Messages with `message.retain == True` are stored state, not a sign of life. Use them only to fill in devices that Redis doesn't know. They don't go through the gate and don't touch `last_seen`.
- **After a restart of the simulator, `old` rises and `new` stands still:** the devices count from 1 again but use the same `boot`. It must be chosen at each start.
- **`missed` rises together with `dropped`:** that is correct. A message that you discard before the gate is a gap for the gate.
- **The numbers are twice as high as expected:** two ingestion processes are running. In MQTT, each subscriber gets every message. To share the work, use a shared subscription (`tooling/05_mqtt.md` §6).

</details>

### M3 — Hot path + dashboard (Day 89–92)

FastAPI **SSE** endpoint streaming fleet health; a live dashboard (fleet map/grid, per-device last-seen, online count). Argue SSE over WebSockets in the README (one-directional → simpler, auto-reconnect, plain HTTP — Week 7's exact reasoning). **Offline detection is an *absence* problem** (Drill 5): LWT reports a broken connection, at once after a crash and after 1.5 × keepalive when the power is gone; a sweep over Redis `last_seen` catches the rest; grace periods prevent flapping — implement all three.

**Part 1: the state of a device.** *Absence* means: you must notice that something did *not* arrive. No event will tell you. *Flapping* means that a device with a weak connection changes between online and offline every few seconds, and everybody stops looking at the alerts.

```text
             report                      will, or no report for 75 s
  (new) ───────────────▶  ONLINE  ─────────────────────────────────▶  SUSPECT
                            ▲ ▲                                          │   │
                            │ └────────────── report ────────────────────┘   │ 30 s without a report
                            │                                                ▼
                            └──────────────── report ─────────────────  OFFLINE
```

Only the changes to ONLINE and to OFFLINE are published. SUSPECT is internal. The interface and its tests:

```python
from dataclasses import dataclass


@dataclass(frozen=True, slots=True)
class Change:
    device_id: str
    state: str                       # "online" or "offline"


class Liveness:
    def __init__(self, stale_after: float, grace: float) -> None: ...
    def on_report(self, device_id: str, boot: str, now: float) -> None: ...
    def on_will(self, device_id: str, boot: str, now: float) -> None: ...
    def sweep(self, now: float) -> list[Change]: ...      # call it every 5 seconds
```

```python
from fleetpulse.liveness import Change, Liveness


def tracker() -> Liveness:
    return Liveness(stale_after=75, grace=30)


def test_crash_becomes_offline_only_after_the_grace_period() -> None:
    fleet = tracker()
    fleet.on_report("d1", "boot-a", now=0)
    fleet.sweep(now=0)
    fleet.on_will("d1", "boot-a", now=10)
    assert fleet.sweep(now=39) == []
    assert fleet.sweep(now=40) == [Change("d1", "offline")]
    assert fleet.sweep(now=45) == []                      # one change, one message


def test_a_short_interruption_is_silent() -> None:
    fleet = tracker()
    fleet.on_report("d1", "boot-a", now=0)
    fleet.sweep(now=0)
    fleet.on_will("d1", "boot-a", now=10)
    fleet.on_report("d1", "boot-a", now=25)
    assert fleet.sweep(now=60) == []


def test_silence_without_a_will_is_found_by_the_sweep() -> None:
    fleet = tracker()
    fleet.on_report("d1", "boot-a", now=0)
    fleet.sweep(now=0)
    assert fleet.sweep(now=75) == []
    assert fleet.sweep(now=76) == []                      # suspect now, the grace period begins
    assert fleet.sweep(now=106) == [Change("d1", "offline")]


def test_the_will_of_an_old_connection_is_ignored() -> None:
    fleet = tracker()
    fleet.on_report("d1", "boot-b", now=0)
    fleet.sweep(now=0)
    fleet.on_will("d1", "boot-a", now=1)
    fleet.on_report("d1", "boot-b", now=30)
    assert fleet.sweep(now=40) == []


def test_return_is_reported_at_once() -> None:
    fleet = tracker()
    fleet.on_report("d1", "boot-a", now=0)
    assert fleet.sweep(now=0) == [Change("d1", "online")]
    fleet.on_will("d1", "boot-a", now=1)
    assert fleet.sweep(now=31) == [Change("d1", "offline")]
    fleet.on_report("d1", "boot-b", now=50)
    assert fleet.sweep(now=50) == [Change("d1", "online")]
```

This class keeps its state in memory, which is the simplest correct version. The Redis set `last_seen` has the same information for the time after a restart: load it once at the start. If you later run several ingestion processes, the sweep must run on Redis, and only one process may do it.

**How long does it take?** Predict it from the numbers: reports every 30 s, keepalive 20 s, limit 75 s, grace 30 s, sweep every 5 s.

<details markdown="1">
<summary><strong>Expected detection times, and why</strong> (open after your prediction)</summary>

| Case | Fastest | Average | Slowest |
|---|---|---|---|
| Crash (`kill -9`) | 30 s | 32 s | 35 s |
| Power gone (`kill -STOP`) | 40 s | 54 s | 65 s |
| Connected, but the reporting task hangs | 75 s | 93 s | 110 s |

These values come from a simulation of the rules with 4,000 random moments per case.

- *Crash:* the will arrives at once. Then 30 s grace, and up to 5 s until the next sweep.
- *Power:* the broker waits 30 s (1.5 × 20) from the last packet, which was up to 20 s before the death. So the will comes 10 to 30 s after it, plus grace and sweep.
- *Hang:* the connection is healthy and still sends its pings, so the broker never publishes the will. Only the 75 s limit helps, counted from the last report.

To be faster you can shorten the grace period (more false alarms), the keepalive (more traffic and battery) or the report interval (more messages, more cost). There is no free choice. This is the best part of the interview story.

</details>

**Part 2: the API.**

| Endpoint | Answer |
|---|---|
| `GET /` | the page |
| `GET /fleet` | `{"devices": [{"id", "state", "battery", "last_seen"}, …]}` |
| `GET /fleet/stream` | SSE: first one event `snapshot` with all devices, then once per second an event `changes` |

An event `changes` contains `devices` (only the changed ones), `online`, `offline`, `per_second` and `as_of`, the time of the data. The page shows `as_of`. If the ingestion stands still, the number stops, and nobody takes old data for new data.

**Why a snapshot at the start of each stream?** Browsers reconnect an SSE stream by themselves. If the first event is always the complete state, a lost event doesn't matter, and you need no numbering of events. This works because the state is small: 2,000 devices are about 200 kB.

**Why once per second?** 67 changes per second would cause 67 repaints. A person can't read that. Collecting for one second also turns five changes of one device into one.

FastAPI's `EventSourceResponse` and `ServerSentEvent` are explained in `tooling/04_websockets.md` §4. Give `data=` the dictionary itself: FastAPI turns it into JSON, and a string that is already JSON would be encoded twice. Each API process has *one* subscription to `fleet.changes` and passes the events to a small queue per browser (`maxsize=10`). If a browser's queue is full, close its stream. It reconnects and gets a new snapshot.

The page is given. Save it as `static/index.html`:

```html
<!doctype html>
<meta charset="utf-8">
<title>fleetpulse</title>
<style>
  #grid { display: grid; grid-template-columns: repeat(50, 12px); gap: 2px; }
  #grid i { height: 12px; background: #bbb; }
  #grid i.online { background: #2a9d5c; }
  #grid i.offline { background: #d1343c; }
</style>
<p id="text">Connecting …</p>
<div id="grid"></div>
<script>
const grid = document.getElementById("grid"), text = document.getElementById("text");
const cells = new Map();
function show(device) {
  let cell = cells.get(device.id);
  if (!cell) {
    cell = document.createElement("i");
    cells.set(device.id, cell);
    grid.append(cell);
  }
  cell.className = device.state;
  cell.title = `${device.id}: ${device.state}, last seen ${device.last_seen}, battery ${device.battery} %`;
}
const source = new EventSource("/fleet/stream");
source.addEventListener("snapshot", (e) => {
  grid.replaceChildren();
  cells.clear();
  JSON.parse(e.data).devices.forEach(show);
});
source.addEventListener("changes", (e) => {
  const data = JSON.parse(e.data);
  data.devices.forEach(show);
  text.textContent = `${data.online} online, ${data.offline} offline, ${data.per_second} messages/s, data from ${data.as_of}`;
});
source.onerror = () => { text.textContent = "Connection lost, trying again …"; };
</script>
```

`EventSource` is the browser's SSE client. It calls a function for each event name and reconnects by itself. Each device is one coloured square, and its title shows the details when the mouse is over it.

**Steps:** 1. `Liveness` with the tests. 2. Connect it: reports and wills in, changes to Redis and to the channel. 3. `GET /fleet`. 4. The stream, first tested with `curl -N http://localhost:8000/fleet/stream`. 5. The page. 6. A test that opens a stream, closes it, and checks that no queue and no task is left (this bug is exercise 7 in `workshop/08_debugging_gym.md`).

**Acceptance:** kill the process with 100 devices. Two rows of the grid turn red after 30 to 35 seconds, in one or two events. Start it again: green within seconds. Five open browser tabs don't change the load on Redis.

<details markdown="1">
<summary><strong>If it doesn't work</strong></summary>

- **Everything red after a restart of the ingestion:** you started the sweep before the first reports came in. Load `last_seen` from Redis, or wait 75 seconds before the first sweep.
- **Devices turn red and green although they are fine:** the grace period is shorter than the time a device needs to reconnect and report. In M1 the device must report *directly* after the connect.
- **The seventh tab hangs:** browsers open about six connections per host with HTTP/1.1, and every stream needs one. Use another browser for the test.
- **Events arrive in blocks behind a proxy:** the proxy collects the response. `X-Accel-Buffering: no` tells nginx not to.

</details>

### M4 — Cold path (Days 93–95)

Batch raw telemetry to **Parquet**, partitioned by date and device type; query 90 days of history with **DuckDB** (columnar analytics in-process — a data-engineering literacy checkbox the reading barely touched). One notebook of real analyses: fleet uptime, per-model failure rates, the daily heartbeat pattern.

**Why by column?** A normal table file stores row after row. The question "average battery per model" needs two of seven columns, but must read all of them. Parquet stores the values of one column together. The query reads only two columns, and similar values next to each other compress well. The price: you can't change one row, and writing single rows makes no sense. So you write batches and never edit a file.

**Why partitions?** Each file lies in a directory whose name contains a value:

```text
data/status/date=2026-12-22/type=pos/part-7c1e-0001.parquet
data/status/date=2026-12-22/type=scanner/part-7c1e-0001.parquet
data/status/date=2026-12-23/type=pos/…
```

A query with `WHERE date = '2026-12-22'` doesn't open the other directories. This is called **partition pruning**, and the naming style `key=value` is called Hive partitioning.

**Why not by device?** Because of the number of files:

```text
by date and device    90 days x 2,000 devices           =  180,000 files, with some kB each
by date and type      90 days x 3 types                 =      270 files (after compaction)
one file every 5 min  90 days x 3 types x 288 per day   =   77,760 files (without compaction)
```

Each file costs an open, a read of its metadata, and a close. Many tiny files are slower than few large ones, and this is the most common mistake with such storage. So the writer makes small files during the day, and a job at night merges the files of yesterday (*compaction*).

**The columns:** `device_id` string, `model` string, `boot` string, `seq` int64, `battery` int8, `device_time` and `received_at` as timestamp with time zone UTC. `date` and `type` are not in the file, because the directory has them. The date comes from `received_at`. If you partitioned by the device's clock, one device with a wrong year would create the directory `date=2001-01-01`.

**Steps**

1. `ArchiveBuffer.add(rows)` in the ingestion. It gets every message, also those that the gate calls old: a late report belongs to the history, and the compaction removes the real duplicates. Every 5 minutes or at 50,000 rows it gives the full batch away and starts an empty one. The writing happens in `asyncio.to_thread`. Exercise 9 of the debugging gym shows the bug that nearly everybody builds here.
2. Write to `….parquet.tmp` and rename it with `os.replace` when it is complete. The rename is atomic (it happens completely or not at all), so a reader never sees half a file.
3. The compaction: read all files of one directory, remove duplicates by `(device_id, boot, seq)`, sort by `device_id` and `received_at`, write one file, then delete the small ones.
4. `history.py`: 90 days take 90 days, so generate them. 2,000 devices with one report every 5 minutes are 576,000 rows per day and 51.8 million rows in total. Write one file per day and type. Hide these facts in it, from a fixed random seed:

| Hidden fact | Value |
|---|---|
| Uptime of normal devices | 99 % of the reports exist |
| Uptime of model `B2` | 95 % |
| One day (day 60), 08:00–10:00 UTC | all `scanner` devices silent |
| Shops are closed 22:00–06:00 UTC | 40 % of the `pos` devices are switched off |

5. Analyse. The first query is given, the others are yours:

```sql
SELECT type, count(*) AS reports, count(DISTINCT device_id) AS devices
FROM read_parquet('data/status/*/*/*.parquet', hive_partitioning = true)
WHERE date = DATE '2026-12-22'
GROUP BY type
ORDER BY type;
```

In Python: `duckdb.sql(query).show()`. `read_parquet` takes a pattern of files. `hive_partitioning = true` turns the directory names into the columns `date` and `type`.

| Question | What the result must show |
|---|---|
| Uptime per model: existing reports / expected reports, only 06:00–22:00 | `B2` about 95 %, the others about 99 % (without the outage of day 60) |
| Reports per hour of the day, by type | The night valley of `pos` |
| Hours in which a type has under 50 % of the reports that are normal for it at this time of day | Exactly day 60, 08:00 and 09:00, `scanner` |
| Longest silence per device, top 10 | `lag(received_at) OVER (PARTITION BY device_id ORDER BY received_at)` gives the previous report |

6. **Measure what the design brings.** Write 10 days of the same rows as CSV too. Compare size on disk, the time for one day, for all days, and the time with `date` in the `WHERE` against `received_at` in the `WHERE`. Put `EXPLAIN ANALYZE` before a query, and DuckDB shows the plan with real times.

<details markdown="1">
<summary><strong>Expected results, and why</strong> (open after measuring)</summary>

- **Size:** Parquet is several times smaller than CSV. Sorted by `device_id`, the column of ids nearly disappears, because equal values follow each other. Try it unsorted.
- **One day of 90 with `date`:** only the files of this day are read. The time is near 1/90 of the full query, plus a fixed part for the start.
- **With `received_at` instead of `date`:** all files must be opened. Parquet stores the minimum and maximum of each column per block, so DuckDB can still skip the data, but not the opening.
- **`avg(battery)` against `SELECT *`:** the first reads one column of seven.
- **The analyses** must find the hidden facts. If uptime comes out at 105 %, duplicates are still inside. If it is about 86 % for `pos`, you forgot that shops close at night: an analysis needs to know what "expected" means.

</details>

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. `pyarrow.Table.from_pylist(rows, schema=schema)`, then `pyarrow.parquet.write_table(table, path, compression="zstd")`. Define the schema by hand. If pyarrow guesses it, a batch in which all values are missing gets another type, and the files don't fit together.
2. For `history.py`, let DuckDB do the work: `range()` creates numbers, a cross join of devices and time steps creates the rows, and `COPY (…) TO 'data/status' (FORMAT parquet, PARTITION_BY (date, type))` writes the directories. Python loops over 52 million rows take many minutes.
3. The number of rows after the compaction must be `count(DISTINCT (device_id, boot, seq))` from before. Check it before you delete anything.

</details>

### M5 — Load to failure (Days 96–97) + write-up (Day 98)

Scale simulators until ingestion falls behind; watch lag on the dashboard; find and name the bottleneck; fix one thing; re-measure. **Blog post 6:** *"2,000 devices, one event loop: an MQTT platform in Python."*

**How to raise the load.** Keep 2,000 connections and shorten the interval. Then you change one thing only, the message rate:

| Interval | 30 s | 10 s | 5 s | 2 s | 1 s | 0.5 s |
|---|---|---|---|---|---|---|
| Messages per second | 67 | 200 | 400 | 1,000 | 2,000 | 4,000 |

**Steps**

1. **Rule out the simulator.** It is a Python process too and may reach its limit first. From 1,000 messages per second, use four processes with 500 devices each. If the *sent* rate is below the planned rate, you are measuring your simulator.
2. Run each step for three minutes. Write down the last minute.
3. Stop when the lag grows without end. That is the limit: work arrives faster than it is finished (`tooling/11_scalability.md` §8).
4. Name the bottleneck *with evidence*: `docker stats` for broker and Redis, and `sudo py-spy top --pid <pid>` for the ingestion. One Python process at 100 % CPU is the limit of one core.
5. Fix **one** thing and repeat all steps.

**What to record**

| Column | Definition |
|---|---|
| Sent | Messages per second that the simulators really published |
| Processed | `new` per second, from the minute counters |
| Lag p50, p99 | `now - sent_at` at the moment when the Redis batch is written |
| Queue | Largest length of the queue in this minute |
| Dropped, missed | From the counters |
| CPU | Ingestion, broker, Redis, each in percent of one core |

| Interval | Sent /s | Processed /s | Lag p50 / p99 | Queue | Dropped | CPU ing. / broker / Redis |
|---|---|---|---|---|---|---|
| 30 s | | | | | | |
| … | | | | | | |

<details markdown="1">
<summary><strong>What to expect</strong> (open after measuring)</summary>

No exact numbers, because they depend on your machine. The shape is always the same:

- Below the limit, processed = sent, and the p99 lag is near the batch time (about 0.1 to 0.2 s).
- Near the limit, p99 grows first, while p50 still looks good.
- Above the limit, the queue is full, `dropped` rises, and the lag stays at about queue length / processing rate. With 10,000 in the queue and 3,000 per second, that is 3.3 s. **A bounded queue bounds the lag.** Without a limit, the lag and the memory would grow until the process dies.

Likely bottlenecks, in this order: the CPU of the ingestion process (JSON parsing and the client library), then single Redis round trips if you didn't batch. Broker and Redis are usually far from their limits.

Good "one things": a faster JSON library such as `orjson` or `msgspec`; larger batches; *conflation*, which means keeping only the newest waiting report per device in a dictionary, so that at most 2,000 can wait; two ingestion processes with a shared subscription. The last one breaks the sequence gate, because messages of one device now go to different processes. Naming this consequence is worth more in an interview than the speed-up.

</details>

**The post** (800 to 1,200 words): the question, the diagram, the numbers from the first page, one thing that surprised you with its graph, the before/after table, what you'd do differently for 500,000 devices. Say clearly that the devices are simulated on one machine.

### The demo (four minutes)

1. The README's first number and the diagram: "2,000 devices, 67 messages per second, two paths." (30 s)
2. The dashboard, all green. Show the number of clients in the broker. (30 s)
3. `kill -9` the process with 100 devices. *While you wait 30 seconds, explain the three mechanisms and why you don't raise the alarm at once.* The rows turn red. (75 s)
4. Restart the ingestion. "The broker kept the messages": `missed` is still 0. (45 s)
5. One DuckDB query over 90 days, with its time and the number of rows. (30 s)
6. The table of the load test, the bottleneck in one sentence. (30 s)

Record it once, because live demos fail. Practise step 3 until the explanation fills the waiting time.

### ADRs and checklist

Four decisions that deserve an ADR: QoS 1 with automatic acknowledgement for reports, and manual acknowledgement for errors · SSE instead of WebSockets · partitions by date and type · what is dropped under overload.

- [ ] CI runs the tests of `sequence.py` and `liveness.py` without Docker
- [ ] A new clone runs with `docker compose up -d` and two commands
- [ ] README with the calculation, the diagram, a recording and the load-test table
- [ ] Gym session 3 done on a branch (`workshop/08_debugging_gym.md`)

## Concepts exercised

MQTT QoS 0/1/2 and why 1+idempotency wins · retained messages, Last Will, session persistence · asyncio at scale (thousands of tasks, semaphores, cancellation, backpressure) · the hot-path/cold-path pattern · SSE vs WebSockets, chosen with reasons · absence-detection · clock skew and server-time ordering · columnar storage + Parquet partitioning + DuckDB (data-engineering literacy) · streaming ingestion and load analysis.

## Interview stories this buys

"You mention IoT Core on your CV — how does MQTT work?" → a running fleet with LWT and retained status, not a definition. · "Design a telemetry system" → you've built the hot/cold split. · "Real-time to the browser?" → SSE, with the trade-off argued. · "asyncio at scale?" → 2,000 concurrent devices on one loop, and the bottleneck you found. · "How do you detect a device is offline?" → the three-mechanism absence answer, implemented.

> 🎯 **"How do you detect that a device is offline?"** "You can't receive an event that says 'nothing came', so I combine three things. The MQTT Last Will: the broker publishes a message for the device when its connection breaks. After a crash that is immediate, after a power cut it takes up to 1.5 times the keepalive. Second, a sweep over the last-seen times, because a device can be connected while its reporting has stopped. Third, a grace period of 30 seconds, so that a short radio gap doesn't raise an alarm. In my simulation with 2,000 devices, a crash is shown after about 30 seconds and a hanging device after about 90. To get faster I'd pay with more false alarms or more messages." (Say *your* measured times.)

> 🎯 **"QoS 1 means that nothing gets lost, right?"** "Only between the client and the broker. My consumer library acknowledges a message when it arrives, not when I've processed it. So a crash can still lose what's in memory. For status reports I accept that, because the next one comes in 30 seconds, and I count the gaps with sequence numbers. For error events I acknowledge manually after the write, and the handler is idempotent."

## Stretch

Per-device X.509 auth (the fleet-security answer, real) · a time-series DB (Timescale/Influx) as a third middle path, benchmarked against the Parquet cold path · anomaly alerts feeding gatekeeper-protected notifications · replay: reprocess a day of Parquet through the hot path (event-sourcing intuition).

**Where to start with each:**

- **X.509** (a signed file that proves an identity): create your own certificate authority with `openssl`, one certificate per device, and set `require_certificate true` and `use_identity_as_username true` in Mosquitto. Then the ACL rule `pattern write fleet/%u/#` allows each device only its own topics (`tooling/05_mqtt.md` §3). Test: device 7 can't publish as device 8.
- **Time-series database:** load the same 10 days into TimescaleDB, a PostgreSQL extension that splits a table by time. Compare one question, "the last 24 hours of one device", with the Parquet files. This is the question that files answer badly.
- **Anomaly alerts:** start with a rule, not with machine learning: more than 5 % of a type go offline within one minute → *one* alert.
- **Replay:** read one day from Parquet and publish it through the same processor with another key prefix in Redis. The result must be equal to the live counters of that day. If it isn't, something in your processing depends on the time at which it runs.
