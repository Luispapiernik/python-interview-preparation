# Day 23 — Pub/Sub, Messaging, and Microservices

> **The precise gap:** *"The candidate answered almost all my questions given the time, and some minor gaps about the Publisher/Subscriber model."*
>
> This is a small, well-defined hole. One focused day closes it — and Pub/Sub is central to the payment/webhook work you already do, so this should become one of your strongest answers rather than a gap.

---

## 1. Publisher/Subscriber — the model

### 1.1 The problem: one capture, four phone calls

A customer pays CHF 42.50 and your API captures the payment (it takes the money that was reserved earlier). Four other parts of the company need to know: the ledger must book it, the merchant must get a webhook (an HTTP call to the merchant's server), analytics must count it, and audit must record it.

The first version calls them one after the other:

```text
POST /capture
   ├─ UPDATE payment            10 ms
   ├─ HTTP call to ledger       40 ms
   ├─ HTTP call to webhooks    300 ms   ← a slow merchant server
   ├─ HTTP call to analytics    30 ms
   └─ HTTP call to audit        20 ms
                               ------
                               400 ms before the customer gets an answer
```

Three things are wrong:

- **Latency adds up.** The customer waits for analytics, which has nothing to do with the payment.
- **Availability multiplies down.** If each of the four services is up 99.9 % of the time and the capture needs all of them, it works 0.999⁴ ≈ 99.6 % of the time. That is about 2.9 hours of failure per 30 days instead of 43 minutes.
- **The capture code knows everybody.** A fifth consumer means changing, testing and deploying the payment service.

The fix is to separate "this happened" from "these are the reactions". The payment service announces one fact, and an intermediary passes it on.

### 1.2 The vocabulary

- A **message** is a piece of data sent from one program to another through an intermediary: usually a small JSON or binary body, plus headers (an ID, a type, a timestamp).
- The **broker** is that intermediary: a server program, such as RabbitMQ or Kafka, that accepts messages, stores them, and hands them to receivers.
- A **producer** (or **publisher**) sends messages. A **consumer** (or **subscriber**) receives and processes them.
- A **command** is a message that asks for something: `SendReceipt`. It has one intended receiver, and the sender cares that it is done.
- An **event** is a message that states a fact in the past: `payment.captured`. The sender does not know who reacts, or whether anybody does.

**Publishers emit messages to a topic. Subscribers register interest in a topic. Neither knows the other exists.** A **topic** is a named channel inside the broker; a **subscription** is the registered interest of one subscriber in it.

```text
Publisher ──> [ Topic ] ──> Subscriber A
                    ├─────> Subscriber B
                    └─────> Subscriber C
```

With this model the capture does two things: update the payment and publish `payment.captured`. (§3.2 shows how to do both safely.) The answer goes back in about 15 ms, analytics can be down for an hour without failing one payment, and a fifth consumer subscribes without touching the payment service.

### 1.3 The three decouplings — say all three, this is the core of the answer

1. **Space.** The publisher doesn't know who the subscribers are, how many there are, or where they run.
2. **Time.** Subscribers needn't be running when the message is published, *provided the broker stores it for them*. Most brokers do. Redis Pub/Sub doesn't (§4.5), so this decoupling is a property of the broker, not of the word "pub/sub".
3. **Synchronisation.** The publisher doesn't block while subscribers do their work. It waits only for the broker to say "stored".

You pay for all three. There is one more system to operate. The effects are **eventually consistent**: for a short time the payment is captured and the ledger doesn't show it yet. And a failure is no longer an exception in your request; it is a message sitting somewhere, which you must notice by monitoring.

**When not to use it:** when the caller needs the answer to continue. "Is this card authorised?" is a question, so it is a synchronous call with a timeout. Messaging is for work and facts that may be handled a little later.

### 1.4 Pub/Sub vs point-to-point queue — the distinction they'll probe

A **queue** is a waiting line. Several consumers can read from it, and they *compete*: each message goes to one of them. A topic *copies*: each subscription gets its own.

| | **Queue (point-to-point)** | **Pub/Sub (topic)** |
|---|---|---|
| Consumers | Compete; **each message goes to one of them** | **Every subscription gets a copy** |
| Purpose | Distribute work | Broadcast events |
| Scaling | Add consumers to go faster | Add subscriptions to add *reactions* |
| Example | SQS, Celery task queues | SNS, Redis Pub/Sub, a Kafka topic read by several consumer groups (§4.3) |

This small program contains both. Notice that the topic is built out of queues: that is how real brokers do it too.

```python
from collections import deque


class Queue:
    """Point-to-point: consumers compete for messages."""

    def __init__(self) -> None:
        self.messages: deque[str] = deque()

    def send(self, message: str) -> None:
        self.messages.append(message)

    def receive(self) -> str | None:
        return self.messages.popleft() if self.messages else None


class Topic:
    """Pub/sub: every subscription has its own queue and gets its own copy."""

    def __init__(self) -> None:
        self.subscriptions: dict[str, Queue] = {}

    def subscribe(self, name: str) -> Queue:
        return self.subscriptions.setdefault(name, Queue())

    def publish(self, message: str) -> None:
        for queue in self.subscriptions.values():
            queue.send(message)


jobs = Queue()
for n in range(1, 5):
    jobs.send(f"receipt-{n}")
for worker in ("worker-A", "worker-B", "worker-A", "worker-B"):
    print(worker, "got", jobs.receive())

events = Topic()
ledger = events.subscribe("ledger")
webhook = events.subscribe("webhook")
events.publish("payment.captured pay-1")
print("ledger  got", ledger.receive())
print("webhook got", webhook.receive())

analytics = events.subscribe("analytics")
print("analytics got", analytics.receive())
```

Output:

```text
worker-A got receipt-1
worker-B got receipt-2
worker-A got receipt-3
worker-B got receipt-4
ledger  got payment.captured pay-1
webhook got payment.captured pay-1
analytics got None
```

- The two workers split four receipts. A third worker would make the same work finish sooner.
- `ledger` and `webhook` both got the *same* event. Neither took it from the other.
- `analytics` subscribed after the event was published, so it got nothing. A classic topic delivers only from the moment of subscription.

In production you combine the two: one topic, one queue per subscribing service, and several competing instances of the service on its queue.

> 🎯 **The one-liner:** "A queue is for *work distribution*: N consumers compete and each message goes to one of them, so adding consumers increases throughput. A topic is for *event broadcast*: every subscriber gets its own copy, so adding subscribers adds independent reactions to the same event. The tell is: if adding a consumer should make things faster, it's a queue. If adding a consumer should make something *new happen*, it's a topic."

### 1.5 The third shape: the log

A queue deletes a message once it is processed. A **log** doesn't. It is an append-only file of messages, numbered 0, 1, 2, …, and each consumer remembers the number it has reached. Reading changes nothing in the log.

```text
log:        [0] [1] [2] [3] [4] [5] [6]
ledger is here ───────────────────────^ (next: 6)
analytics is here ────────^             (next: 3, it is slower)
a new consumer starts here: 0           (it can read the past)
```

One structure gives both behaviours. Different services read the log independently, which is pub/sub. Instances of the same service split it, which is work distribution. Kafka is the best-known log, and §4.3 shows how the split works. The new ability is **replay**: a consumer added today can process last week's events, as long as they are still kept.

### 1.6 Observer vs Pub/Sub — a favourite follow-up

The **Observer** design pattern looks similar: an object (the *subject*) keeps a list of callbacks and calls each one when something changes. If one observer is slow, the subject waits. If one raises an exception, the others may not run. If the process dies, everything is lost.

> "Observer is the in-process version: the subject holds references to its observers and normally calls them synchronously, in the same thread. Pub/Sub introduces a **broker in the middle**, so publisher and subscriber never reference each other, can live in different processes or machines, and don't have to be running at the same time. Observer is a design pattern; Pub/Sub is an architectural pattern. The broker is the essential difference."

### 1.7 The section in one minute

Direct calls add latency, multiply failure and couple the caller to every reaction. A broker decouples producer and consumer in space, time and synchronisation, and costs you eventual consistency and one more system to run. Queue: consumers compete, one gets each message. Topic: every subscription gets a copy. Log: messages stay and each consumer tracks its own position, so it can do both and replay. Use a synchronous call when you need the answer now.

---

## 2. Delivery semantics — the most important thing to get right

### 2.1 The question nobody can answer: did it arrive?

A consumer receives `payment.captured`, books it in the ledger, and tells the broker "done". That confirmation is called an **acknowledgement** (**ack**). Now the ack gets lost, or the consumer dies just before sending it:

```text
broker                          consumer
  │── payment.captured ──────────>│
  │                               │ books CHF 42.50 in the ledger
  │        (no ack arrives)       ✗ crash
  │
  │  Was it processed? The broker cannot know.
```

"Processed, then crashed" and "crashed before processing" look exactly the same from the broker's side: silence. This is the **two generals problem**: over a channel that can lose messages, no number of confirmations makes both sides certain that both know. So the broker has two options: give up, and risk a loss; or send again, and risk a duplicate. (`foundations/06_distributed_systems.md` §1 develops this.)

| Guarantee | Reality | Cost |
|---|---|---|
| **At-most-once** | Fire and forget. Messages can be lost, never repeated. | Cheapest; no deduplication needed |
| **At-least-once** | **Not lost once the broker has stored it, but may be duplicated.** The practical default. | **Consumers must be idempotent** |
| **Exactly-once** | Each message takes effect once | Available inside some systems, not across arbitrary ones |

### 2.2 The two failure timelines

The whole difference is **when the ack is sent**.

```text
AT-MOST-ONCE: ack first, work second

 t1  broker delivers message M
 t2  consumer acks M               broker deletes M
 t3  consumer crashes              the work was never done
 t4  consumer restarts             M is gone → LOST

AT-LEAST-ONCE: work first, ack second

 t1  broker delivers message M
 t2  consumer does the work        ledger row written
 t3  consumer crashes              no ack was sent
 t4  broker redelivers M           it is still stored
 t5  consumer does the work again  → DUPLICATE
```

Losing one temperature reading is fine: another arrives in ten seconds. Losing a payment event is not, so for business events you choose the second timeline and then deal with t5.

### 2.3 Idempotency: making t5 harmless

An operation is **idempotent** if doing it twice leaves the same state as doing it once. `UPDATE payments SET status = 'captured'` is idempotent. `UPDATE accounts SET balance = balance + 4250` isn't. Four ways to make a handler safe, from cheapest to most general:

1. **Write the final state, not a change.** Set a value instead of adding to it.
2. **Use a conditional transition.** `UPDATE payments SET status = 'captured' WHERE id = … AND status = 'authorized'`. The second delivery matches zero rows.
3. **Record the event ID under a unique constraint**, in the same transaction as the effect. If the ID is already there, skip. This is the *inbox* of §3.4, and it works for any database effect.
4. **Pass an idempotency key to external systems.** Your transaction can't cover someone else's API. Send the same key (for example the event ID) on every attempt, and the provider recognises the repeat, if it supports such keys. If it doesn't, query it before retrying, and reconcile afterwards.

The ID must come from the *producer* and stay the same on every attempt. An ID generated at each send makes the duplicates look like different events.

### 2.4 What "exactly-once" really means

> **The senior answer, and the one that will impress:** "Exactly-once *delivery* is generally not achievable across an unreliable network: the sender can never know for certain whether the receiver got it, so it must either risk losing it or risk sending it twice. What systems actually provide is **at-least-once delivery plus idempotent processing**, which produces exactly-once *effects*. Kafka's 'exactly-once semantics' is real but scoped: it covers reading from Kafka, processing, and writing back to Kafka, through idempotent producers and transactions. The moment your side effect is an external API call, you're back to needing idempotency on your side.
>
> So the design rule I follow is: **assume duplicates, and make the handler idempotent.** For payments that's an idempotency key with a unique constraint: process the event, record the ID in the same transaction, and treat a unique violation as 'already done.' Then duplicate delivery is a non-event."

### 2.5 Ordering: why events arrive out of order

A payment is authorised, captured, then refunded. If the consumer sees the refund before the capture, a careless handler ends with status `captured`. Order breaks in three common ways:

- **Parallel consumers.** Worker A takes event 1, worker B takes event 2, and B finishes first.
- **Retries.** Event 1 fails and waits 30 seconds for its retry. Event 2 is processed meanwhile.
- **Several producers.** Two servers publish at about the same time, and nothing defines which was first.

Most systems therefore guarantee order only inside a small unit: Kafka inside a **partition** (one slice of a topic, §4.3), SQS FIFO inside a **message group** (messages that share a group ID, §4.4). You put the entity's ID there, for example `payment_id`. All events of one payment stay in order, and different payments run in parallel.

**Global ordering means one sequence, processed one at a time, which means no parallelism.** With 20 ms per event, one ordered sequence handles 50 events per second, however many servers you own. That trade-off is worth stating. You almost never need global order; you need order *per entity*.

Even then, protect the state itself. Give each event a version number that increases per entity, and refuse to go backwards:

```python
import sqlite3

conn = sqlite3.connect(":memory:")
conn.execute("CREATE TABLE payment_view (payment_id TEXT PRIMARY KEY, status TEXT NOT NULL, version INTEGER NOT NULL)")

UPSERT = """
INSERT INTO payment_view (payment_id, status, version) VALUES (?, ?, ?)
ON CONFLICT (payment_id) DO UPDATE
SET status = excluded.status, version = excluded.version
WHERE excluded.version > payment_view.version
"""

arrivals = [("pay-1", "authorized", 1), ("pay-1", "refunded", 3), ("pay-1", "captured", 2)]
for event in arrivals:
    changed = conn.execute(UPSERT, event).rowcount
    print(event, "applied" if changed else "ignored: older than what we have")
print(conn.execute("SELECT * FROM payment_view").fetchone())
```

Output:

```text
('pay-1', 'authorized', 1) applied
('pay-1', 'refunded', 3) applied
('pay-1', 'captured', 2) ignored: older than what we have
('pay-1', 'refunded', 3)
```

`ON CONFLICT (payment_id) DO UPDATE` means: if a row with this ID exists, update it instead of failing. `excluded` is the row we tried to insert. The final `WHERE` applies the update only if the new version is higher. The late `captured` event changes nothing.

⚠️ This works when each event carries the *whole* current state and only the latest matters. If each event is a change that must be applied ("add CHF 10"), skipping one is a loss. Then you must notice the gap (version 3 arrived, 2 is missing) and wait, or fetch the state from the owner.

### 2.6 The section in one minute

A missing ack is ambiguous, so a broker either risks loss (ack before work, at-most-once) or duplicates (ack after work, at-least-once). Business events use at-least-once plus idempotent handlers: final-state writes, conditional transitions, a unique event ID in the same transaction, idempotency keys for external calls. "Exactly-once" is an effect you build, or a guarantee inside one system such as Kafka. Order exists per partition or message group, so choose the entity ID as the key, and use versions to reject stale updates.

---

## 3. The reliability toolkit

### 3.1 Retries and dead letter queues

A handler fails for one of two reasons, and they need opposite treatment.

- **Transient:** the database is restarting, an API answers 503. The same message will succeed later, so retry with a growing, randomised delay (`foundations/06_distributed_systems.md` §5).
- **Permanent:** the body is not valid JSON, a required field is missing. The thousandth attempt fails like the first. This is a **poison message**.

Without a limit, a poison message is retried forever. On a queue it burns CPU and takes a consumer's time again and again. On an ordered stream it is worse: the consumer can't move past it without breaking the order, so everything behind it in that partition or message group waits.

A **dead letter queue** (**DLQ**) is a separate queue where a message goes after N failed attempts. The main flow continues, and the failed message is kept as evidence.

What to do with a DLQ, step by step:

1. **Alarm when its depth is above 0.** A DLQ with no alarm is a DLQ nobody looks at.
2. Store the reason with the message: error text, attempt count, original queue, time.
3. Fix the cause: a bug, a bad producer, missing data.
4. **Redrive**: move the messages back to the original queue. This is safe because the handler is idempotent.

⚠️ A DLQ breaks ordering. If the `captured` event is set aside, `refunded` overtakes it. For strictly ordered data, either stop that one entity until a person decides, or make handlers cope with gaps (§2.5).

### 3.2 The Outbox pattern — the answer to the hardest messaging question

**Q: "How do you atomically update the database *and* publish an event?"**

Look at the obvious code first:

```text
Order A: commit, then publish          Order B: publish, then commit

 UPDATE payment; COMMIT                 publish(payment.captured)
 ✗ crash                                ✗ crash, or the commit fails
 publish(payment.captured)              UPDATE payment; COMMIT

 The payment is captured,               The merchant is told about
 nobody is ever told.                   a capture that doesn't exist.
```

This is the **dual-write problem**: two systems, two writes, and no transaction that covers both. No order of the two steps is safe. A **distributed transaction** (two-phase commit: a coordinator asks both systems to prepare, then to commit) could cover both, but most brokers and cloud queues don't offer it, and participants hold their locks while the coordinator is down.

The **transactional outbox** avoids the second system. The event is written as a row in the *same database*, in the *same transaction* as the state change. Another process publishes it afterwards.

```sql
CREATE TABLE outbox (
    id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    event_id     uuid        NOT NULL UNIQUE DEFAULT gen_random_uuid(),
    event_type   text        NOT NULL,
    aggregate_id text        NOT NULL,
    payload      jsonb       NOT NULL,
    created_at   timestamptz NOT NULL DEFAULT now(),
    published_at timestamptz
);

CREATE INDEX outbox_unpublished ON outbox (id) WHERE published_at IS NULL;
```

- `event_id` is the stable identity that consumers deduplicate on. It is created once, here.
- `aggregate_id` is the entity the event belongs to, for example the payment ID. An **aggregate** is a group of objects changed together as one unit. If the broker is Kafka, it becomes the partition key (§4.3).
- `published_at` stays `NULL` until the broker has confirmed the event.
- The index is **partial**: it contains only unpublished rows, so it stays tiny when the table holds millions of old ones.

The write side:

```sql
BEGIN;

UPDATE payments
SET status = 'captured', captured_at = now()
WHERE id = 'pay-1' AND status = 'authorized';
-- the application checks that exactly 1 row changed, and rolls back if not

INSERT INTO outbox (event_type, aggregate_id, payload)
VALUES ('payment.captured', 'pay-1',
        '{"schema_version": 1, "payment_id": "pay-1", "amount_minor": 4250}');

COMMIT;   -- both rows, or neither: one local ACID transaction
```

`amount_minor` is the amount in the smallest unit, 4250 centimes, because money is never a float.

### 3.3 The relay: getting events out of the table

The **relay** is a small process that reads unpublished rows and sends them to the broker. This version uses PostgreSQL through `psycopg` and RabbitMQ through `pika`, its Python client:

```python
import json

import pika
import psycopg
from pika.adapters.blocking_connection import BlockingChannel

BATCH = 100


def publish_batch(conn: psycopg.Connection, channel: BlockingChannel) -> int:
    with conn.transaction():
        rows = conn.execute(
            """
            SELECT id, event_id, event_type, payload
            FROM outbox
            WHERE published_at IS NULL
            ORDER BY id
            LIMIT %s
            FOR UPDATE SKIP LOCKED
            """,
            (BATCH,),
        ).fetchall()
        for _, event_id, event_type, payload in rows:
            channel.basic_publish(
                exchange="payments",
                routing_key=event_type,
                body=json.dumps(payload).encode(),
                properties=pika.BasicProperties(
                    message_id=str(event_id),
                    content_type="application/json",
                    delivery_mode=pika.DeliveryMode.Persistent,
                ),
                mandatory=True,
            )
        conn.execute(
            "UPDATE outbox SET published_at = now() WHERE id = ANY(%s)",
            ([row[0] for row in rows],),
        )
    return len(rows)


def main() -> None:
    conn = psycopg.connect("dbname=payments", autocommit=True)
    connection = pika.BlockingConnection(pika.ConnectionParameters("localhost"))
    channel = connection.channel()
    channel.confirm_delivery()
    while True:
        if publish_batch(conn, channel) == 0:
            connection.sleep(0.2)


if __name__ == "__main__":
    main()
```

Step by step:

1. `conn.transaction()` opens a database transaction; it commits when the block ends and rolls back on an exception.
2. `FOR UPDATE` locks the selected rows. `SKIP LOCKED` tells a second relay to pass over locked rows instead of waiting, so two relays never take the same batch at the same time.
3. `basic_publish` sends to the **exchange** `payments` (RabbitMQ's entry point, §4.2). `message_id` carries the stable event ID. `Persistent` asks the broker to write the message to disk.
4. `main` puts the channel in confirm mode once, with `confirm_delivery()`. From then on, `basic_publish` waits for the broker's confirmation and raises an exception if the broker refuses the message, or if no queue would receive it (`mandatory=True`).
5. Only then are the rows marked.

`main` repeats this for ever, and waits 200 ms when a batch was empty. `connection.sleep` is `pika`'s own sleep: it keeps answering the broker's heartbeats (small "are you alive?" messages), so the connection isn't closed. `autocommit=True` means that no transaction is open except the ones we start with `conn.transaction()`. The exchange must exist already; §4.2 has the code that creates it.

**The relay still publishes twice sometimes.** If it crashes between step 3 and the commit of step 5, the rows are still unmarked, and after a restart it sends them again. That isn't a flaw in the pattern, it's the price of not needing a distributed transaction. The outbox gives **at-least-once publication**, so every event needs a stable ID and every consumer deduplicates on it.

**Three details that separate people who have built one:**

- **Don't remember "the last ID I published".** IDs are assigned at `INSERT`, not at `COMMIT`. Transaction 1 takes ID 10 and is slow; transaction 2 takes ID 11 and commits. A relay that moves its marker to 11 never sees row 10. Selecting on `published_at IS NULL` has no such hole.
- **Two relays can break the order.** Relay A holds rows 1–100 and relay B rows 101–200, with events of the same payment in both. If order matters, run one active relay, or give each relay its own subset of aggregates.
- **The table grows.** Delete published rows older than some days in small batches, or partition the table by day and drop old partitions.

**Polling or CDC?** The code above polls. **Change data capture** (**CDC**) reads the database's own change log instead. PostgreSQL records every change in the write-ahead log (WAL), and a tool such as **Debezium** reads committed changes from it and publishes them, usually to Kafka. CDC adds no polling queries and has low delay, but it is another system to run, and a stopped reader makes PostgreSQL keep old WAL files until the disk fills. Start with polling. It is enough for most services.

> "The failure you're avoiding is the dual-write problem: if you write to the database and then publish, a crash in between means the state changed but nobody was told. If you publish first and then write, a crash means you announced something that didn't happen. Outbox makes the event part of the same local transaction, so the two can't diverge. The relay gives at-least-once publishing, which is fine because consumers are idempotent anyway."

**An outbox is not event sourcing.** An outbox stores events that must be *published* because state changed; the current state still lives in ordinary tables. In **event sourcing**, the events *are* the state, and tables are derived from them (§5.1). You can use either without the other.

### 3.4 Acknowledge after the commit — the Inbox pattern on the consumer's side

The **inbox** is the consumer's half: a table of event IDs already processed, written in the same transaction as the effect.

```sql
CREATE TABLE inbox (
    consumer     text        NOT NULL,
    event_id     uuid        NOT NULL,
    processed_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (consumer, event_id)
);
```

`consumer` is part of the key because two handlers that share a database must each process the event once.

```python
import json

import pika
import psycopg
from pika.adapters.blocking_connection import BlockingChannel


class PermanentError(Exception):
    """The message can never succeed: unknown type, missing field."""


LEDGER_KINDS = {"payment.captured": "capture", "payment.refunded": "refund"}


def apply_event(conn: psycopg.Connection, event_type: str, event: dict[str, object]) -> None:
    if event_type not in LEDGER_KINDS:
        raise PermanentError(f"unexpected type {event_type}")
    conn.execute(
        "INSERT INTO ledger_entries (payment_id, kind, amount_minor) VALUES (%s, %s, %s)",
        (event["payment_id"], LEDGER_KINDS[event_type], event["amount_minor"]),
    )


def process(conn: psycopg.Connection, event_id: str, event_type: str, event: dict[str, object]) -> bool:
    """Return True if the event was applied, False if it was a duplicate."""
    with conn.transaction():
        marker = conn.execute(
            "INSERT INTO inbox (consumer, event_id) VALUES ('ledger', %s) "
            "ON CONFLICT DO NOTHING RETURNING event_id",
            (event_id,),
        ).fetchone()
        if marker is None:
            return False
        apply_event(conn, event_type, event)
        return True


def main() -> None:
    conn = psycopg.connect("dbname=ledger", autocommit=True)
    connection = pika.BlockingConnection(pika.ConnectionParameters("localhost"))
    channel = connection.channel()
    channel.basic_qos(prefetch_count=20)

    def on_message(
        ch: BlockingChannel,
        method: pika.spec.Basic.Deliver,
        properties: pika.BasicProperties,
        body: bytes,
    ) -> None:
        try:
            process(conn, str(properties.message_id), str(method.routing_key), json.loads(body))
        except (PermanentError, KeyError, json.JSONDecodeError):
            ch.basic_reject(method.delivery_tag, requeue=False)  # to the dead letter queue
        else:
            ch.basic_ack(method.delivery_tag)  # the commit has already happened

    channel.basic_consume(queue="ledger", on_message_callback=on_message)
    channel.start_consuming()


if __name__ == "__main__":
    main()
```

The order of the steps decides whether you lose messages, duplicate them, or neither:

1. Receive the message.
2. Begin a database transaction.
3. Insert the marker. `ON CONFLICT DO NOTHING RETURNING event_id` returns a row if the marker is new, and no row if it already exists.
4. Apply the business effect, only if the marker was new.
5. Commit.
6. **Then** acknowledge to the broker.

Now crash it at each point. Before 5: the transaction rolls back, marker included, and the redelivery starts clean. Between 5 and 6: the broker redelivers, step 3 finds the marker, and the handler only acks. If you acknowledged *before* the commit instead, a crash in between would lose the effect for good, because the broker believes the work is finished.

**What if two consumers get the same event at the same moment?** Both insert the same key. PostgreSQL makes the second wait until the first transaction ends. If the first commits, the second gets no row and skips. If the first rolls back, the second inserts and does the work. The unique constraint is what makes this correct. A `SELECT` followed by an `INSERT` would let both through.

**What about other errors, such as a lost database connection?** The code lets them escape. The process ends, its supervisor (Kubernetes, systemd) restarts it, and the unacknowledged message is redelivered. A production handler would reconnect and wait before retrying, so that a ten-minute database outage doesn't push good messages into the DLQ.

**Clean-up:** markers can be deleted once no duplicate can arrive any more. Keep them longer than the broker can hold a message, and longer than the age of the oldest message you would ever redrive or replay.

### 3.5 Celery is no exception

Celery is the common Python library for background tasks; it sends each task as a message through RabbitMQ, Redis or SQS. By default a task is acknowledged just *before* it runs, so a crash loses it: at-most-once. With `acks_late=True` it is acknowledged after it finishes, so a crash can repeat it: at-least-once.

⚠️ One more setting matters. If the operating system kills the child process that runs the task (for example because it used too much memory), Celery still acknowledges the task, even with late acks, unless `task_reject_on_worker_lost=True`. With that setting, a task that always kills its worker is redelivered again and again.

The sending side has a gap too. Publisher confirms (§4.2) are off by default in Celery with RabbitMQ, so a task can disappear before the broker has stored it. `broker_transport_options={"confirm_publish": True}` turns them on.

Neither mode is "exactly once", and a unique task ID doesn't deduplicate anything by itself: the check has to live where the effect happens. More Celery settings are in `domain/03_cv_stack_refresh.md` §2.

### 3.6 Replay and reconciliation

**Replay** means processing old events again: to repair data after a bug, or to fill a new service. It is only safe if you can answer:

- Is every consumer idempotent, *including* the external side effects? Replaying `payment.captured` must not send the receipt e-mail again. A common solution is a separate consumer for e-mails that you leave out of the replay.
- If you *want* the events to be processed again, what do you do about the inbox, which will skip them all? Use a new consumer name, or build the new table from empty.
- Can today's consumer still read last year's event format (§3.7)?
- Does the replay keep the order per aggregate?

**Reconciliation** answers a different question: how do you notice an event that was *never* published or consumed? No retry helps, because nothing failed visibly. Something has to compare the two sides on a schedule:

```sql
SELECT p.id, p.captured_at
FROM payments p
LEFT JOIN ledger_entries l
       ON l.payment_id = p.id AND l.kind = 'capture'
WHERE p.captured_at < now() - interval '15 minutes'
  AND l.payment_id IS NULL;
```

It lists payments captured more than 15 minutes ago with no ledger entry. The delay gives normal processing time to finish, so the query doesn't report work in progress. Run the opposite direction too (ledger entries with no captured payment), and compare amounts. If the two tables live in different services, compare daily exports. A result that isn't empty is an alarm.

### 3.7 Message versioning: changing an event without breaking anyone

Producer and consumers are deployed at different times, and old messages wait in queues and logs. So for a while, new code reads old messages and old code reads new ones.

- **Backward compatible:** *new* consumers can read *old* messages. Needed for replay and for messages already waiting.
- **Forward compatible:** *old* consumers can read *new* messages. Needed whenever the producer is deployed first.

| Change | Safe? |
|---|---|
| Add an optional field | Yes, if consumers ignore unknown fields and have a default for the missing one |
| Add a required field | No: old messages don't have it |
| Remove or rename a field | No: old consumers still read it. Add the new one, publish both, move the consumers, then remove the old one |
| Change a meaning or unit (`amount` from francs to centimes) | The worst kind: nothing fails, the numbers are wrong. Use a new field name |

A consumer that accepts two versions:

```python
import json
from dataclasses import dataclass


@dataclass(frozen=True)
class PaymentCaptured:
    payment_id: str
    amount_minor: int
    currency: str


def parse(raw: str) -> PaymentCaptured:
    event = json.loads(raw)
    version = event.get("schema_version", 1)
    if version == 1:
        # Version 1 had no currency: every payment was in CHF.
        event["currency"] = "CHF"
    elif version != 2:
        raise ValueError(f"unsupported schema_version {version}")
    return PaymentCaptured(event["payment_id"], event["amount_minor"], event["currency"])


print(parse('{"payment_id": "pay-1", "amount_minor": 4250}'))
print(parse('{"schema_version": 2, "payment_id": "pay-2", "amount_minor": 990, "currency": "EUR", "channel": "pos"}'))
```

Output:

```text
PaymentCaptured(payment_id='pay-1', amount_minor=4250, currency='CHF')
PaymentCaptured(payment_id='pay-2', amount_minor=990, currency='EUR')
```

`parse` turns every version into one internal class, so the rest of the code knows only the newest form. The unknown field `channel` in the second message is ignored. An unsupported version raises an error, and the message goes to the DLQ instead of being misread.

A **schema registry** automates this for binary formats such as Avro and Protobuf. It is a service that stores each version of a message's schema (its fields and types) and rejects a new version that breaks the compatibility rule you chose. With plain JSON, do the same with a test in CI that parses saved samples of every old version.

### 3.8 Lag and backpressure: noticing that you are falling behind

**Lag** is how far a consumer is behind the newest message. A queue hides overload: nothing fails, results only get later. So measure two things: how many messages wait, and **how old the oldest one is**. The age is better for an alarm, because it is what users feel, and because 10,000 waiting messages may be two seconds of work or two hours.

The arithmetic is worth doing aloud. Messages arrive at 300/s and consumers handle 500/s. After an outage, 120,000 wait. The backlog shrinks by 500 − 300 = 200 per second, so it takes 120,000 / 200 = 600 seconds: ten minutes. If consumers handled only 300/s, it would *never* shrink. That is why you need spare capacity, not only enough for the average.

When lag grows, check in this order: did arrivals jump, did each message get slower (a slow query, a slow external API), are consumers failing and retrying, or is one partition hot while the others are idle? Then add consumers (up to the partition count in Kafka), process in batches, or fix the slow step.

**Backpressure** is the signal in the other direction: the consumer or the queue tells the producer to slow down. A limited queue that rejects new messages, a prefetch limit (§4.2) and an HTTP `429 Too Many Requests` are examples. Without it, overload becomes full memory or a full disk.

### 3.9 The section in one minute

Retry transient failures with a delay; send permanent ones to a DLQ with an alarm. Updating a database and publishing are a dual write, unsafe in either order, so store the event in an outbox in the same transaction and let a relay publish it at least once. The consumer inserts the event ID and the effect in one transaction, commits, then acks. Reconcile on a schedule, because a missing event raises no error. Change schemas by adding optional fields. Alarm on the age of the oldest message.

---

## 4. Broker comparison

### 4.1 The table

| | **Kafka** | **RabbitMQ** | **SQS/SNS** | **Redis Pub/Sub** |
|---|---|---|---|---|
| Model | Distributed log | Broker with exchanges and queues | Managed queue / topic | In-memory fan-out |
| **Retention** | **Configurable (default 7 days); replay from any kept offset** | Until acked (its *streams* keep messages) | SQS: 4 days by default, 14 max | **None: no subscriber, message gone** |
| Ordering | Per partition | Per queue, with one consumer and no redelivery | FIFO: per message group | Per connection, nothing stored |
| Throughput | Very high | High | High, scales by itself | Very high |
| Routing | By topic and key | **Rich: direct, topic, fanout, headers** | SNS filter policies | Channel name or pattern |
| Ops burden | High (or buy MSK/Confluent) | Medium | **Almost none** | Low |

*Fan-out* means one message copied to many receivers. MSK is Amazon's managed Kafka; Confluent is a company that sells a managed one.

### 4.2 RabbitMQ mechanics — what actually happens to a message

**Routing.** A producer publishes to an **exchange**, never directly to a queue. The exchange stores nothing. It looks at the message's **routing key**, a string such as `payment.captured`, and copies the message to the queues **bound** to it. A **binding** is a rule "this queue wants messages like this".

| Exchange type | A queue gets the message when… |
|---|---|
| `direct` | its binding key equals the routing key |
| `topic` | its binding pattern matches: `*` is exactly one word, `#` is zero or more words |
| `fanout` | it is bound at all; the key is ignored |
| `headers` | the message headers match (rare) |

```text
                                   binding "payment.*.failed"
publish("payment.card.failed") ──> [topic exchange] ─────────────> queue: alerts
                                         │  binding "payment.#"
                                         └───────────────────────> queue: ledger
```

`payment.card.failed` matches both patterns, so both queues get a copy. `payment.captured` matches only `payment.#`. So pub/sub in RabbitMQ is **one queue per subscribing service**, all bound to the same exchange. Work distribution is **several consumers on one queue**.

A complete setup for the ledger, with a dead letter queue:

```python
import pika

connection = pika.BlockingConnection(pika.ConnectionParameters("localhost"))
channel = connection.channel()

# Where failed messages go
channel.exchange_declare("payments.dlx", exchange_type="fanout", durable=True)
channel.queue_declare("ledger.dead", durable=True, arguments={"x-queue-type": "quorum"})
channel.queue_bind("ledger.dead", "payments.dlx")

# The main flow
channel.exchange_declare("payments", exchange_type="topic", durable=True)
channel.queue_declare(
    "ledger",
    durable=True,
    arguments={
        "x-queue-type": "quorum",
        "x-dead-letter-exchange": "payments.dlx",
        "x-delivery-limit": 5,
    },
)
channel.queue_bind("ledger", "payments", routing_key="payment.captured")
channel.queue_bind("ledger", "payments", routing_key="payment.refunded")
connection.close()
```

`durable=True` means the exchange or queue definition survives a broker restart. Messages also need the persistent flag, as in the relay of §3.3. (Quorum queues always write messages to disk.) A **dead letter exchange** (**DLX**) is an ordinary exchange to which the queue sends messages it gives up on.

**Quorum queues** are the replicated queue type, the one for anything important. Each queue has copies on several nodes (usually three), and a message counts as stored when a majority has it. The copies agree through Raft, a consensus algorithm (`foundations/06_distributed_systems.md` §4). One of three nodes can die without losing confirmed messages. The older "mirrored classic queues" were removed in RabbitMQ 4.0.

**Acknowledgements decide when the broker forgets a message:**

- **Automatic ack:** the message counts as done the moment it is *sent* to the consumer. If the consumer crashes while processing, it is gone: at-most-once.
- **Manual ack:** the consumer calls `basic_ack` *after* processing. If the connection dies first, RabbitMQ delivers the message again, marked `redelivered`: **at-least-once**.
- **Requeue** (`basic_nack` or `basic_reject` with `requeue=True`): "I failed, put it back". It returns near the front and is delivered again at once. A message that always fails turns into a hot loop that burns CPU.
- **Reject** with `requeue=False`: "I give up". The message goes to the DLX, or is deleted if there is none.

**The delivery limit** protects against the hot loop: after N failed deliveries, a quorum queue sends the message to the DLX. The default has been 20 since RabbitMQ 4.0. ⚠️ Since RabbitMQ 4.3, `basic_nack(requeue=True)` no longer counts toward this limit, but `basic_reject(requeue=True)` and a lost connection do. A consumer that relies on the limit should use `basic_reject`.

**Delayed retries.** Since 4.3, a quorum queue can hold a returned message for a while by itself: set `x-delayed-retry-type` to `all`, plus a minimum and maximum delay in milliseconds. On older versions, build it from two queues: dead-letter the message into a "wait" queue that has no consumer and a time-to-live (TTL) of 30 seconds, and make *that* queue dead-letter back to the work queue only: `x-dead-letter-exchange` set to `""` (the default exchange, which delivers to the queue named in the routing key) and `x-dead-letter-routing-key` set to `ledger`. When the TTL expires, the message returns. ⚠️ Don't send it back through the main exchange: every other subscriber would receive the event again.

**Prefetch** (`basic_qos(prefetch_count=N)`) is the maximum number of unacknowledged messages the broker sends to one consumer. Suppose consumer A needs 5 ms per message and B needs 200 ms. With prefetch 100, B receives up to 100 messages and needs 20 seconds for them, while A has nothing to do. With prefetch 1, each gets a new message only after finishing one, so A does most of the work. The price of 1 is that a consumer waits one network round trip between messages. Use 1 for long tasks, 20–100 for short ones, and measure.

**Publisher confirms** are the same idea on the producer's side: the broker tells the producer that it has stored the message. Without them, a message published during a broker failure can disappear silently. The outbox relay may mark a row only after the confirm.

### 4.3 Kafka mechanics — the log, partitions and offsets

**Partitions.** A Kafka **topic** is split into **partitions**. Each partition is one append-only log, stored on a broker and copied to others. The number of a record inside its partition is its **offset**.

```text
topic "payments", 3 partitions

partition 0: [pay-1 auth][pay-4 auth][pay-1 capture]...
partition 1: [pay-2 auth][pay-2 capture]...
partition 2: [pay-3 auth][pay-3 fail]...
```

A record's **key** decides the partition: `hash(key) % number_of_partitions`. With `payment_id` as the key, all events of one payment go to one partition, **in order**. A record without a key goes to any partition. ⚠️ Adding partitions later changes the result of the formula, so new events of `pay-1` may go to another partition than the old ones, and the order across that moment is lost. Choose enough partitions at the start.

**Consumer groups.** Consumers with the same `group.id` form a **group** and share the partitions: each partition is read by exactly one consumer of the group. So parallelism is limited by the partition count. A ninth consumer on an eight-partition topic sits idle. Different groups (webhooks, ledger, analytics) each read the whole topic: that is Kafka's pub/sub.

**Offsets.** The group regularly saves its position for each partition; this is an **offset commit**, stored in Kafka itself. After a crash, the new owner continues from the last commit. Commit *after* processing and a crash replays some records: at-least-once. Commit *before*, and a crash skips them: at-most-once.

```python
from confluent_kafka import Consumer

consumer = Consumer({
    "bootstrap.servers": "localhost:9092",
    "group.id": "ledger",
    "enable.auto.commit": False,
    "auto.offset.reset": "earliest",
})
consumer.subscribe(["payments"])

while True:
    record = consumer.poll(1.0)
    if record is None:
        continue
    if record.error():
        raise RuntimeError(record.error())
    handle(record.key(), record.value())  # commits its own database transaction
    consumer.commit(message=record, asynchronous=False)
```

- `handle` is your function. It uses an inbox, as in §3.4, because records can come twice.
- `enable.auto.commit` is true by default. The client then commits on a timer (every 5 seconds). Turning it off lets you decide the moment.
- `auto.offset.reset` says where a *new* group starts: `earliest` is the oldest kept record, `latest` means only new ones.
- Committing after every record is clear but slow. In practice, process a batch and commit once.

**A failing record blocks its partition**, because an offset says "everything before this is done"; you can't ack one record in the middle. Ordinary consumers have no built-in DLQ. Your code writes the failed record to another topic (`payments.dlq`) and moves on.

**Rebalancing.** When a consumer joins, leaves or is considered dead, the partitions are distributed again. Records that were processed but not committed are read again by the new owner, which is one more source of duplicates. A consumer is considered dead if its heartbeats stop, or if it doesn't call `poll` for `max.poll.interval.ms` (5 minutes by default). So one very slow batch can trigger a rebalance, and then repeat for ever on the next consumer. Use smaller batches. In the older *classic* protocol, a rebalance can pause the whole group. Kafka 4.0 made a new protocol ready for production, in which only the moved partitions stop; you enable it in the client with `group.protocol=consumer`.

**Replication and `acks`.** Each partition has one **leader** broker, which takes the writes, and **followers**, which copy it. The followers that are up to date form, with the leader, the **in-sync replicas** (**ISR**). The producer chooses how long to wait:

| `acks` | The producer waits for | What can be lost |
|---|---|---|
| `0` | nothing | anything |
| `1` | the leader only | the record, if the leader dies before a follower copies it |
| `all` | every replica currently in the ISR | nothing, as long as one in-sync copy survives |

`all` has a trap: if the ISR has shrunk to the leader alone, "all" is one copy. The topic setting `min.insync.replicas` closes it. With three replicas and `min.insync.replicas=2`, one broker can fail and writes continue; if two fail, the producer gets an error instead of a false "stored". That is the standard setup for data you can't lose.

**Idempotent producer.** If the producer's request succeeds but the answer is lost, the client sends again, and the record would be in the log twice. With `enable.idempotence=true`, the producer has an ID and numbers its records per partition, so the broker drops a repeat. It is on by default in the Java client since Kafka 3.0. In librdkafka, the C library under Python's `confluent-kafka`, you switch it on yourself. ⚠️ It only covers the client's own retries. If your *relay* restarts and publishes the event again, that is a new record to Kafka. The consumer's inbox handles it.

**Transactions** let a program read from one topic, write to another, and commit its input offsets, all or nothing. Consumers that set `isolation.level=read_committed` don't see records of aborted transactions. This is Kafka's "exactly-once", and it ends at Kafka's border. A row in PostgreSQL or a call to a bank isn't part of the transaction.

**Retention** is by time or size, not by consumption: 7 days by default. A topic can instead use **log compaction**, which keeps at least the latest record per key, useful for "the current state of every customer".

**KRaft.** A cluster needs one agreed answer to "which brokers exist, and who leads each partition?". Until version 3.x, a separate system, ZooKeeper, could hold it. Since Kafka 4.0, ZooKeeper support is gone: a few Kafka nodes act as **controllers** and agree through Kafka's own version of Raft, called KRaft. For you it means one system fewer to operate.

**Share groups** (production-ready since Kafka 4.2) let several consumers read the *same* partition and ack single records, like a queue. You get more consumers than partitions and give up ordering. If someone says "Kafka can't be a queue", this is the update.

### 4.4 SQS and SNS

**SQS** (Simple Queue Service) is AWS's managed queue. **SNS** (Simple Notification Service) is its managed topic: it keeps nothing for later reading, it pushes a copy to every subscription.

```python
import json

import boto3

sqs = boto3.client("sqs")
QUEUE_URL = "https://sqs.eu-central-2.amazonaws.com/123456789012/ledger"

while True:
    response = sqs.receive_message(QueueUrl=QUEUE_URL, MaxNumberOfMessages=10, WaitTimeSeconds=20)
    for message in response.get("Messages", []):
        handle(json.loads(message["Body"]))  # must be idempotent; if it raises, this message is not deleted
        sqs.delete_message(QueueUrl=QUEUE_URL, ReceiptHandle=message["ReceiptHandle"])
```

- `WaitTimeSeconds=20` is **long polling**: the call waits up to 20 seconds for a message. Without it you pay for many empty answers.
- A received message isn't deleted. It becomes invisible for the **visibility timeout** (30 seconds by default). `delete_message` is the ack. If it doesn't come in time, the message appears again. So the timeout must be longer than your processing time, or a second consumer starts while the first is still working. Here that means the time for the whole batch: the clock starts for all ten messages when they are received, and the last one waits for the nine before it.
- A **redrive policy** names a DLQ and `maxReceiveCount`, the number of receives before a message moves there.

A **standard** queue delivers at least once and only roughly in order. A **FIFO** queue (first in, first out) keeps the order inside each `MessageGroupId` and drops a second message with the same deduplication ID, but only within 5 minutes. A replay an hour later passes, so the consumer still needs its inbox. While one message of a group is being processed, the rest of that group waits.

**SNS→SQS fan-out** is the AWS idiom (`week3_infra/02_aws.md`): SNS copies the event to one SQS queue per consumer, and each consumer has its own buffer, speed, retries and DLQ. A **filter policy** on a subscription, such as `{"event_type": ["payment.refunded"]}`, makes SNS send only messages whose attributes match (attributes are the headers of an SNS message). ⚠️ By default, SNS wraps your event in its own JSON envelope before it reaches SQS, with the event as a string in the field `Message`. Turn on *raw message delivery* on the subscription to get your body unchanged; the code above expects that.

### 4.5 Redis Pub/Sub and Redis Streams

**Redis Pub/Sub is fire-and-forget with no persistence.** `PUBLISH` sends the message to the clients connected at that moment. A subscriber that is restarting misses it for ever. That is fine for "refresh this browser tab" and wrong for a payment.

**Redis Streams** is the persistent alternative: `XADD` appends to a log, `XREADGROUP` reads as part of a consumer group, `XACK` acknowledges, and `XAUTOCLAIM` takes over messages of a dead consumer. It is at-least-once, but only as durable as your Redis configuration. With the append-only file synced every second, a crash can lose about the last second of writes; with periodic snapshots only, it can lose minutes. People reach for Pub/Sub because of its name and are surprised by the loss.

### 4.6 Choosing one

- Background jobs with retries, complex routing, one team: **RabbitMQ**.
- Already on AWS, and you want nothing to operate: **SQS**, with **SNS** in front for several consumers.
- Many consumers of the same events, replay, high volume, analytics: **Kafka**, preferably managed.
- A signal that may be lost, and Redis is already there: **Redis Pub/Sub**.
- A few jobs per second and a PostgreSQL you already have: a table read with `FOR UPDATE SKIP LOCKED` may be enough. No new system.

> 🎯 "RabbitMQ is a smart broker: it routes messages and forgets them once they're acked, so it fits work distribution. Kafka is a replayable log: consumers track their own offsets and messages stay, so it fits event streams with several independent readers. On AWS I'd start with SNS to SQS, because there's nothing to run. I'd need a reason such as replay or volume to take on Kafka."

### 4.7 The section in one minute

RabbitMQ: exchange → binding → queue; manual acks, prefetch, publisher confirms, quorum queues, DLX and a delivery limit. Kafka: topic → partitions; the key gives order, the partition count limits a group's parallelism, offsets are committed after processing, `acks=all` plus `min.insync.replicas=2` protects data; idempotence and transactions stop at Kafka's border. SQS: visibility timeout, delete as ack, redrive to a DLQ; SNS in front for fan-out. Redis Pub/Sub stores nothing; Streams does.

---

## 5. Event-driven architecture

An **event-driven architecture** is a system in which services react to each other's events instead of calling each other. Two design questions come up every time: what goes into an event, and who controls a process with several steps.

### 5.1 What goes into the event

| Style | Content | Good | Bad |
|---|---|---|---|
| **Event notification** (thin) | "Payment pay-1 changed" | Small; the reader always fetches the current state | Every consumer calls back, so the source must be up and gets a burst of reads |
| **Event-carried state transfer** (fat) | The payment's amount, status, merchant | No call back; consumers work while the source is down | The copy can be stale; the schema is a public contract; personal data spreads |
| **Event sourcing** | The events *are* the stored truth | Full history; any past state can be rebuilt | Harder queries, and old event versions must stay readable for ever |

In the first two, a normal table holds the current state. In event sourcing, there is only the list of events, and the current state is a **projection**: the result of applying them in order. A bank account works like this: the balance is the sum of the entries. Use it where the history itself is the product, such as a ledger, not as a default.

A good middle for payments is an event with an ID, a type, a version, the time and the fields most consumers need, and an API for the rest.

### 5.2 Choreography vs orchestration

Take an order: reserve stock, charge the card, create the shipment. If the shipment fails, the charge must be refunded and the stock released.

**Choreography:** each service listens and reacts. Stock hears `order.placed` and publishes `stock.reserved`; payment hears that and publishes `payment.captured`; and so on. **Orchestration:** one coordinator holds the list of steps. It tells each service what to do, records the result, and decides what is next.

| | Choreography | Orchestration |
|---|---|---|
| Control | Each service reacts to events independently | A central coordinator drives the steps |
| Coupling | Loose | The coordinator knows the whole flow |
| Visibility | **Hard: no single place shows the flow** | Easy: the state machine is the documentation |
| Tools | Events + brokers | Step Functions, Temporal, Camunda |

**Step Functions** is AWS's managed state machine: you describe steps, retries and error branches in a JSON document, and AWS runs and records each execution. **Temporal** lets you write the flow as ordinary code and saves every step, so it continues after a crash. **Camunda** runs business processes drawn as diagrams.

> "Choreography is more decoupled, but the business process exists nowhere explicitly: you reconstruct it by reading six services. Orchestration centralises the flow, which is a coupling cost but a huge operational win when a payment fails at 3am and you need to know which step it died in. For payment flows I'd take orchestration, and Step Functions is exactly that."

The two mix well: orchestrate the steps that must all succeed, and publish events for reactions that nobody waits for, such as analytics or e-mails.

With choreography, put a **correlation ID** in every message: one ID created at the first request and copied into each event and log line. It lets you find the whole story of one order later (`tooling/10_observability.md`).

### 5.3 The section in one minute

Thin events are small but cause call-backs; fat events make consumers independent but can be stale; event sourcing stores the events as the truth. Choreography is loosely coupled and hard to see; orchestration is visible and central. Orchestrate the money, choreograph the reactions, and carry a correlation ID everywhere.

---

## 6. Microservices — the checklist item

### 6.1 What they are and what they buy

A **monolith** is one application, deployed as one unit. **Microservices** split it into small applications, each deployed alone and each owning its data. The second half matters most: if two services share tables, neither can change them alone, and you have a *distributed monolith*, with the costs of both designs.

**When to use:**

- **Different scaling.** Receipt rendering needs 20 machines, the admin pages need one.
- **Independent deploys.** Team A releases without waiting for team B's tests.
- **Team autonomy** when there are many teams. For one team of six, it solves a problem you don't have.
- **Different technology** that is really needed, such as a model that runs on GPUs.
- **Fault isolation.** A memory leak in reporting doesn't take down payments.

### 6.2 What they cost

- A function call becomes a network call: slower, and it can fail or time out with an unknown result.
- A transaction over two services doesn't exist any more. You need a **saga**: a series of local transactions, where each step has a **compensation** that undoes its business effect (refund the charge, release the stock) if a later step fails. Between the steps, others can see the half-finished state.
- Debugging needs distributed tracing, because one request leaves logs in six places.
- Each service needs its own pipeline, alerts, dependencies and on-call knowledge.
- **A wrong service boundary is far more expensive to fix than a wrong module boundary.** Moving a function between modules is an afternoon. Moving it between services means changing APIs, moving data and coordinating deploys.

### 6.3 How to extract one safely

The **Strangler Fig** pattern replaces a part of a system gradually. It is named after a plant that grows around a tree until it stands alone:

1. Put a routing layer (a proxy, or an interface in the code) in front of the old part.
2. Build the new service for *one* capability.
3. Send a small share of traffic to it, compare results with the old path, and increase step by step.
4. Move the ownership of the data, then delete the old code. Skipping this last step leaves you with two systems.

**Conway's Law** says that a system's structure ends up copying the communication structure of the organisation that builds it. So draw service boundaries where team boundaries are, or will be.

> 🎯 **The position:** "I'd default to a well-modularised monolith and extract services when there's a specific forcing reason. Microservices trade a code-organisation problem, which is annoying but local, for a distributed-systems problem, which is hard. Conway's Law is real: service boundaries end up mirroring team boundaries, so if you don't have the teams, you're paying the cost without getting the benefit.
>
> When I do extract, I'd use **Strangler Fig**: route a slice of traffic through the new service, expand gradually, retire the old path. And I'd expect to need **Saga** for anything transactional across the boundary, plus **Outbox** so state changes and events stay consistent."

---

## 7. Draw this (do it today)

### 7.1 The drawing

**Sketch a payment event system on paper and narrate it in 5 minutes:**

```text
POS terminal ──MQTT──> IoT Core ──rule──> Lambda (auth)
                                            │
                                    ┌───────┴────────┐
                                    │ BEGIN          │
                                    │  UPDATE payment│
                                    │  INSERT outbox │  ← atomic
                                    │ COMMIT         │
                                    └───────┬────────┘
                                            │
                                     relay / CDC
                                            │
                                          SNS topic  (payment.captured)
                                     ┌──────┼────────┬──────────┐
                                    SQS    SQS      SQS        SQS
                                  webhook  ledger  analytics  audit
                                     │       │        │         │
                                   Lambda  Lambda   Lambda    Lambda
                                     │
                                    DLQ  ── alarm on depth > 0
```

The names: a **POS terminal** is the card machine in the shop (point of sale). **MQTT** is a light publish/subscribe protocol for devices (`tooling/05_mqtt.md`). **IoT Core** is AWS's managed MQTT broker, and a **rule** in it forwards matching messages to a target. **Lambda** runs a function per event without a server you manage. Every queue has a DLQ; the drawing shows one to stay readable.

**Be able to explain, unprompted:**

- **Why the outbox is there.** Updating the payment and publishing are a dual write. The outbox makes them one transaction (§3.2).
- **Why SNS→SQS instead of SNS→Lambda directly.** Each consumer gets its own stored buffer, retry policy and DLQ, and you can limit how fast it works. If the merchant webhooks are slow for an hour, only the webhook queue grows; the ledger isn't affected.
- **Why each consumer is idempotent.** The relay can publish twice, and SNS and standard SQS queues can deliver twice. Each consumer records the event ID with its effect.
- **What happens to a poison message.** It is received `maxReceiveCount` times, then moves to that consumer's DLQ and fires an alarm. The other consumers have already finished with their own copies.
- **Which parts are CP and which AP.** CP and AP name the choice during a network failure: refuse to answer (consistency) or answer with possibly old data (availability). The payment row and its outbox row are the CP part: if the database can't confirm the commit, we refuse the capture. Everything after the topic behaves like AP: it accepts being behind and catches up.

### 7.2 Lab: a tiny outbox, and the crash that proves you need idempotency

**Goal:** see the same event go out twice after a crash, and see an inbox table absorb it. **Needs:** Python 3.10 or newer, nothing to install. **Time:** 30 minutes.

**Step 1.** In an empty folder, save this as `outbox_lab.py`. Read it first: `complete` is the business transaction, `relay` is the publisher, `consume` is the consumer. The broker is a text file with one message per line.

```python
"""Outbox lab. State lives in lab.db; the fake broker is the file broker.jsonl."""
import json
import os
import sqlite3
import sys
import uuid
from pathlib import Path

DB = Path("lab.db")
BROKER = Path("broker.jsonl")

SCHEMA = """
CREATE TABLE IF NOT EXISTS work_orders (id TEXT PRIMARY KEY, status TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS outbox_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    event_id TEXT NOT NULL UNIQUE,
    type TEXT NOT NULL,
    payload TEXT NOT NULL,
    published_at TEXT
);
CREATE TABLE IF NOT EXISTS processed_events (event_id TEXT PRIMARY KEY);
CREATE TABLE IF NOT EXISTS invoices (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    work_order_id TEXT NOT NULL
);
"""


def connect() -> sqlite3.Connection:
    conn = sqlite3.connect(DB)
    conn.executescript(SCHEMA)
    return conn


def complete(conn: sqlite3.Connection, work_order_id: str) -> None:
    event = (str(uuid.uuid4()), "WorkOrderCompleted", json.dumps({"work_order_id": work_order_id}))
    with conn:  # one transaction: commit on success, roll back on an exception
        conn.execute("INSERT INTO work_orders VALUES (?, 'completed')", (work_order_id,))
        conn.execute("INSERT INTO outbox_events (event_id, type, payload) VALUES (?, ?, ?)", event)


def relay(conn: sqlite3.Connection, crash: bool) -> None:
    rows = conn.execute(
        "SELECT id, event_id, type, payload FROM outbox_events WHERE published_at IS NULL ORDER BY id"
    ).fetchall()
    for row_id, event_id, event_type, payload in rows:
        message = {"event_id": event_id, "type": event_type, "payload": json.loads(payload)}
        with BROKER.open("a") as broker:
            broker.write(json.dumps(message) + "\n")
        print("sent", event_id[:8])
        if crash:
            print("crash before marking the row", flush=True)
            os._exit(1)  # ends the process at once: no cleanup, no commit
        with conn:
            conn.execute("UPDATE outbox_events SET published_at = datetime('now') WHERE id = ?", (row_id,))


def consume(conn: sqlite3.Connection, dedup: bool) -> None:
    for line in BROKER.read_text().splitlines():
        message = json.loads(line)
        with conn:
            if dedup:
                cursor = conn.execute(
                    "INSERT OR IGNORE INTO processed_events VALUES (?)", (message["event_id"],)
                )
                if cursor.rowcount == 0:
                    print("skip duplicate", message["event_id"][:8])
                    continue
            conn.execute(
                "INSERT INTO invoices (work_order_id) VALUES (?)", (message["payload"]["work_order_id"],)
            )
            print("invoiced", message["payload"]["work_order_id"])


def status(conn: sqlite3.Connection) -> None:
    unpublished = conn.execute("SELECT count(*) FROM outbox_events WHERE published_at IS NULL").fetchone()[0]
    in_broker = len(BROKER.read_text().splitlines()) if BROKER.exists() else 0
    invoices = conn.execute("SELECT count(*) FROM invoices").fetchone()[0]
    print(f"unpublished={unpublished} in_broker={in_broker} invoices={invoices}")


def main() -> None:
    conn = connect()
    match sys.argv[1:]:
        case ["complete", work_order_id]:
            complete(conn, work_order_id)
        case ["relay", *flags]:
            relay(conn, crash="--crash" in flags)
        case ["consume", *flags]:
            consume(conn, dedup="--no-dedup" not in flags)
        case ["reset-invoices"]:
            with conn:
                conn.execute("DELETE FROM invoices")
        case ["status"]:
            pass
        case _:
            sys.exit("usage: complete ID | relay [--crash] | consume [--no-dedup] | reset-invoices | status")
    status(conn)


if __name__ == "__main__":
    main()
```

SQLite notes: `with conn:` commits at the end, or rolls back on an exception. `INSERT OR IGNORE` is SQLite's form of `ON CONFLICT DO NOTHING`, and `rowcount` is 0 when the row was already there.

**Step 2.** Complete a work order. State and event are saved together:

```bash
python outbox_lab.py complete WO-1
```

```text
unpublished=1 in_broker=0 invoices=0
```

**Step 3.** Run the relay and let it die *after* sending and *before* marking. Then look at the state:

```bash
python outbox_lab.py relay --crash
python outbox_lab.py status
```

```text
sent fdee4f2b
crash before marking the row
unpublished=1 in_broker=1 invoices=0
```

Your ID will differ. The broker has the event, but the outbox still says "unpublished".

**Step 4.** Restart the relay. The event goes out a second time:

```bash
python outbox_lab.py relay
```

```text
sent fdee4f2b
unpublished=0 in_broker=2 invoices=0
```

**Step 5.** Consume without deduplication, and see the damage:

```bash
python outbox_lab.py consume --no-dedup
```

```text
invoiced WO-1
invoiced WO-1
unpublished=0 in_broker=2 invoices=2
```

The customer gets two invoices for one work order.

**Step 6.** Delete the invoices and consume again, this time with the `processed_events` table. Then replay everything once more:

```bash
python outbox_lab.py reset-invoices
python outbox_lab.py consume
python outbox_lab.py consume
```

```text
unpublished=0 in_broker=2 invoices=0
invoiced WO-1
skip duplicate fdee4f2b
unpublished=0 in_broker=2 invoices=1
skip duplicate fdee4f2b
skip duplicate fdee4f2b
unpublished=0 in_broker=2 invoices=1
```

**Step 7.** Write down why no ordering of "send" and "mark" avoids both loss and duplication. Then compare:

<details markdown="1">
<summary><strong>Model answer</strong></summary>

Send first, mark second: a crash in between leaves the row unmarked, so it is sent again. That is a duplicate.

Mark first, send second: a crash in between leaves the row marked but never sent. That is a loss, and nothing will ever notice it except reconciliation.

The file and the database are two systems without a shared transaction, so there is always a moment when one step is done and the other isn't. We choose duplicates, because a duplicate can be detected by its ID and a loss can't.

</details>

**If something goes wrong:** to start again, delete `lab.db` and `broker.jsonl`. An error `UNIQUE constraint failed: work_orders.id` means you completed the same work order twice; use another ID.

The measured version, under `kill -9` and with an invariant checker, is project P4.1 in `practice/U04_architecture_delivery.md`.

---

## 8. Self-check

1. Define Pub/Sub. Name the three decouplings.
2. Queue vs topic — and the "tell" for which you need.
3. Observer vs Pub/Sub — what's the actual difference?
4. Three delivery semantics. Why is exactly-once mostly a fiction?
5. What makes at-least-once safe in practice?
6. What is a DLQ and what happens without one?
7. Explain the dual-write problem and how Outbox solves it.
8. What is the Inbox pattern?
9. Kafka vs RabbitMQ vs SQS/SNS vs Redis Pub/Sub — one distinguishing property each.
10. What's the risk of Redis Pub/Sub, and what's the alternative?
11. Why does adding consumers beyond the partition count do nothing in Kafka?
12. Choreography vs orchestration — trade-off and when you'd pick each.
13. When would you extract a microservice, and what does it cost?
14. Auto-ack vs manual ack in RabbitMQ — what does each guarantee if the consumer crashes?
15. What does `nack(requeue=True)` do to a poison message, and what do you use instead?
16. What does prefetch control, and what's the trade-off between 1 and 100?
17. How does a Kafka record's key affect ordering, and when does a consumer commit its offset?
18. A relay remembers the highest outbox ID it published. Which event can it lose?
19. What does `min.insync.replicas=2` add to `acks=all`?
20. Backward vs forward compatible: which one do you need for a replay?
21. 90,000 messages wait, 200 arrive per second, consumers handle 350 per second. When is the backlog gone?

<details markdown="1">
<summary><strong>Answers</strong></summary>

**1.** Publishers send messages to a topic in a broker, and every subscription gets its own copy. Publisher and subscriber are decoupled in space (they don't know each other), in time (the subscriber may be offline, if the broker stores messages) and in synchronisation (the publisher doesn't wait for processing).

**2.** In a queue, consumers compete and one gets each message; it distributes work. A topic copies each message to every subscription; it broadcasts facts. If a new consumer should make things faster, use a queue. If it should make something new happen, use a topic.

**3.** The broker. In Observer, the subject holds references to its observers and calls them in the same process, normally synchronously. In Pub/Sub, a broker stands between them, so they can be on different machines and run at different times.

**4.** At-most-once (may lose), at-least-once (may repeat), exactly-once. A lost acknowledgement looks the same as a lost message, so the sender must risk either a loss or a repeat. Exactly-once exists inside some systems, such as Kafka to Kafka, but not for an arbitrary external effect.

**5.** Idempotent handlers. Record the producer's event ID under a unique constraint in the same transaction as the effect, or use conditional updates, or pass an idempotency key to the external API.

**6.** A separate queue for messages that failed N times, with the reason, an alarm and a way to send them back. Without it, a poison message is retried for ever, and on an ordered partition or group it blocks everything behind it.

**7.** The database and the broker have no common transaction, so a crash between the two writes leaves them different: a change nobody hears about, or an event about something that didn't happen. The outbox saves the event in the same database transaction. A relay publishes it afterwards, at least once.

**8.** The consumer stores each processed event ID in a table, in the same transaction as the effect. A redelivery finds the ID and does nothing. It acks after the commit.

**9.** Kafka: a log that is kept, so you can replay. RabbitMQ: rich routing through exchanges, and per-message acks. SQS/SNS: nothing to operate. Redis Pub/Sub: very fast, stores nothing.

**10.** A subscriber that isn't connected at that moment never gets the message. Redis Streams stores messages and has consumer groups and acks. For important data, use a broker with replicated storage.

**11.** Inside one group, each partition is read by exactly one consumer. With 8 partitions, the ninth has nothing to read. Add partitions, make each consumer faster, or use a share group if order doesn't matter.

**12.** Choreography: loose coupling, but the flow is invisible. Good for independent reactions. Orchestration: a coordinator knows the flow, which couples it but shows where each case is. Good for multi-step processes that need compensation, such as payments.

**13.** When there is a concrete reason: different scaling, independent deploys for separate teams, fault isolation, special technology. It costs network failures, sagas instead of transactions, tracing, more operations, and expensive mistakes in the boundary.

**14.** Automatic ack: the message counts as done when it is sent, so a crash loses it (at-most-once). Manual ack after processing: the broker redelivers it, so it may be processed twice (at-least-once).

**15.** It puts the message back near the front, so it fails again at once: a hot loop. Use `basic_reject(requeue=False)` with a dead letter exchange for permanent errors, delayed retries for transient ones, and a delivery limit as the safety net. Since RabbitMQ 4.3, `nack` with requeue doesn't count toward that limit.

**16.** The number of unacknowledged messages one consumer may hold. 1 is fair, but each message costs a network round trip. 100 is fast for short tasks, but a slow consumer holds many messages that others could process, and more are redelivered if it crashes.

**17.** The key chooses the partition, and order exists only inside a partition, so the same key means the same order (until the partition count changes). Commit after processing for at-least-once; before it, a crash loses records.

**18.** One whose transaction took a lower ID but committed later. ID 11 commits first, the relay moves to 11, then 10 commits and is never selected. Select unpublished rows instead.

**19.** `all` means "all replicas that are in sync now", and that can be only the leader. `min.insync.replicas=2` makes the write fail unless at least two copies are in sync, so a success always means two copies.

**20.** Backward compatible: the new consumer must read old messages. Forward compatibility is for old consumers that receive messages from a newer producer.

**21.** It shrinks by 350 − 200 = 150 per second. 90,000 / 150 = 600 seconds, so ten minutes.

</details>

**Tomorrow: testing strategy — you scored 3/4; this holds the line and covers what time ran out on.**
