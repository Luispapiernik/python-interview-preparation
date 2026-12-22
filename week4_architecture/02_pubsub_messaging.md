# Day 23 — Pub/Sub, Messaging, and Microservices

> **The precise gap:** *"The candidate answered almost all my questions given the time, and some minor gaps about the Publisher/Subscriber model."*
>
> This is a small, well-defined hole. One focused day closes it — and Pub/Sub is central to the payment/webhook work you already do, so this should become one of your strongest answers rather than a gap.

---

## 1. Publisher/Subscriber — the model

**Publishers emit messages to a topic. Subscribers register interest in a topic. Neither knows the other exists.** A broker sits between them.

```
Publisher ──> [ Topic ] ──> Subscriber A
                    ├─────> Subscriber B
                    └─────> Subscriber C
```

**The three decouplings — say all three, this is the core of the answer:**

1. **Space** — publisher doesn't know who the subscribers are, how many there are, or where they run.
2. **Time** — subscribers needn't be running when the message is published. The broker holds it.
3. **Synchronisation** — the publisher doesn't block waiting for subscribers to process.

### Pub/Sub vs point-to-point queue — the distinction they'll probe

| | **Queue (point-to-point)** | **Pub/Sub (topic)** |
|---|---|---|
| Consumers | Compete; **each message goes to exactly one** | **Every subscriber gets a copy** |
| Purpose | Distribute work | Broadcast events |
| Scaling | Add consumers to go faster | Add subscribers to add *reactions* |
| Example | SQS, Celery workers | SNS, Kafka topics, Redis Pub/Sub |

> 🎯 **The one-liner:** "A queue is for *work distribution* — N consumers compete and each message is processed once, so adding consumers increases throughput. A topic is for *event broadcast* — every subscriber gets its own copy, so adding subscribers adds independent reactions to the same event. The tell is: if adding a consumer should make things faster, it's a queue. If adding a consumer should make something *new happen*, it's a topic."

### Observer vs Pub/Sub — a favourite follow-up

> "Observer is the in-process version: the subject holds direct references to its observers and calls them synchronously, in the same thread. Pub/Sub introduces a **broker in the middle**, so publisher and subscriber never reference each other, can live in different processes or machines, and don't have to be running at the same time. Observer is a design pattern; Pub/Sub is an architectural pattern. The broker is the entire difference."

---

## 2. Delivery semantics — the most important thing to get right

| Guarantee | Reality | Cost |
|---|---|---|
| **At-most-once** | Fire and forget. Messages can be lost. | Fastest, no dedup |
| **At-least-once** | **Never lost, may be duplicated.** The practical default. | **Consumers must be idempotent** |
| **Exactly-once** | Each message effected once | Expensive, and mostly a fiction end-to-end |

> **The senior answer, and the one that will impress:** "Exactly-once delivery is generally not achievable across a network — the two-generals problem means the sender can never know for certain whether the receiver got it, so it must either risk losing it or risk sending it twice. What systems actually provide is **at-least-once delivery plus idempotent processing**, which produces exactly-once *effects*. Kafka's 'exactly-once semantics' is real but scoped: it works within Kafka via idempotent producers and transactional writes across topic partitions. The moment your side effect is an external API call, you're back to needing idempotency on your side.
>
> So the design rule I follow is: **assume duplicates, and make the handler idempotent.** For payments that's an idempotency key with a unique constraint — process the event, record the ID in the same transaction, and treat a unique violation as 'already done.' Then duplicate delivery is a non-event."

**Ordering** is the related trap: most systems only guarantee ordering within a partition or FIFO group, not globally. SQS FIFO orders within a message group ID; Kafka orders within a partition. **Global ordering means one partition, which means no parallelism.** That trade-off is worth stating.

---

## 3. The reliability toolkit

### Dead letter queues
After N failed processing attempts, move the message to a DLQ instead of retrying forever. **Without a DLQ, one poison message blocks the queue indefinitely** — or, on an ordered stream, blocks the whole partition.

**Operational point:** a DLQ with no alarm on it is a DLQ nobody looks at. Alarm on depth > 0.

### The Outbox pattern — the answer to the hardest messaging question

**Q: "How do you atomically update the database *and* publish an event?"**

You can't — they're different systems, and a distributed transaction across them blocks. The Outbox pattern sidesteps it:

```
BEGIN;
  UPDATE payments SET status = 'captured' WHERE id = $1;
  INSERT INTO outbox (aggregate_id, event_type, payload) VALUES (...);
COMMIT;                    -- ← both, or neither. One local ACID transaction.

-- A separate relay process polls outbox (or reads the WAL via CDC/Debezium)
-- and publishes to the broker, marking rows as sent.
```

> "The failure you're avoiding is the dual-write problem: if you write to the database and then publish, a crash in between means the state changed but nobody was told. If you publish first and then write, a crash means you announced something that didn't happen. Outbox makes the event part of the same local transaction, so the two can't diverge. The relay gives at-least-once publishing, which is fine because consumers are idempotent anyway."

**This is a genuinely strong answer and directly relevant to your Bold webhook work.** Learn it properly.

**Related:** the **Inbox pattern** on the consumer side — record processed message IDs in the same transaction as the effect, so replays are naturally deduplicated.

**The relay still publishes twice sometimes.** It can publish an event and crash before marking the row as sent; after a restart it publishes again. That isn't a flaw in the pattern, it's the price of not needing a distributed transaction: the outbox gives **at-least-once publication**, so every event needs a stable ID and every consumer deduplicates on it.

**An outbox is not event sourcing.** An outbox stores events that must be *published* because state changed; current state still lives in ordinary tables. In event sourcing, the events *are* the state, and tables are derived from them. You can use either without the other.

### Acknowledge after the commit — the consumer's side

The order of two steps decides whether you lose messages or duplicate them:

1. Receive the message.
2. Begin a database transaction.
3. Insert the deduplication marker (`event_id`, unique).
4. Apply the business effect — only if the marker was new.
5. Commit.
6. **Then** acknowledge to the broker.

Crash between 5 and 6 → the broker redelivers, the marker says "already done", nothing happens twice. Acknowledge *before* the commit, and a crash in between loses the effect for good: the broker believes the work is finished.

**Celery is no exception.** By default a task is acknowledged just *before* it runs (so a worker crash loses it); with `acks_late=True` it's acknowledged after it finishes (so a crash can repeat it). Neither is "exactly once", and a unique task ID doesn't deduplicate anything by itself: the check has to live where the effect happens.

### Replay and reconciliation

Keeping events makes it possible to replay them — which is only safe if you can answer:

- Is every consumer idempotent, *including* the external side effects? (Replaying `payment.captured` must not send the receipt again.)
- Can today's consumer still read last year's event schema?
- Does replay keep the order per aggregate?
- How do you notice an event that was **never** published or consumed? Something has to compare the two sides on a schedule — reconciliation, not trust.

### Other essentials
**Idempotency keys** · **Poison message handling** (bisect-on-error for streams) · **Backpressure** (bounded queues) · **Consumer groups** (Kafka: partitions distributed across a group; adding consumers beyond partition count does nothing — a good gotcha) · **Message versioning** (schema registry, backward/forward compatibility).

---

## 4. Broker comparison

| | **Kafka** | **RabbitMQ** | **SQS/SNS** | **Redis Pub/Sub** |
|---|---|---|---|---|
| Model | Distributed log | Broker with exchanges | Managed queue / topic | In-memory fanout |
| **Retention** | **Configurable — replay from any offset** | Deleted on ack | 14 days max | **None — no subscriber, message gone** |
| Ordering | Per partition | Per queue | FIFO queues only | None |
| Throughput | Very high | High | High | Very high |
| Routing | Consumer-side by topic/partition | **Rich — direct, topic, fanout, headers** | Basic + filter policies | Pattern matching |
| Ops burden | High (or use MSK/Confluent) | Medium | **None** | Low |

**Key distinctions to state:**

- **Kafka is a log, not a queue.** Consumers track their own offset, messages aren't deleted on read, and you can replay history. That's what enables event sourcing, adding a new consumer that processes all past events, and reprocessing after a bug fix.
- **RabbitMQ has the richest routing** — topic exchanges with wildcard binding keys (`payment.*.failed`).
- **Redis Pub/Sub is fire-and-forget with no persistence.** If a subscriber is down, the message is gone forever. **Redis Streams** is the persistent alternative — knowing the difference matters, because people reach for Redis Pub/Sub and are surprised by data loss.
- **SNS→SQS fan-out** is the AWS idiom (Day 16): SNS broadcasts, each SQS queue buffers for one consumer with independent retry and DLQ.

### RabbitMQ mechanics — what actually happens to a message

**Producers publish to an exchange, never to a queue.** The exchange routes copies to the queues **bound** to it: a `direct` exchange by exact routing key, a `topic` exchange by pattern (`payment.*.failed`, `payment.#`), a `fanout` exchange to every bound queue. Pub/Sub in RabbitMQ = one queue per subscriber, all bound to the same exchange; work distribution = several consumers on one queue.

**Acknowledgements decide when the broker forgets a message:**

- **Auto-ack** — the message counts as done the moment it's *delivered*. If the consumer crashes mid-processing, the message is gone: at-most-once.
- **Manual ack** — the consumer calls `basic_ack` *after* processing. If the connection dies first, RabbitMQ redelivers the message to another consumer (flagged `redelivered`): **at-least-once**, so the handler must be idempotent.
- **`basic_nack(requeue=True)`** puts a failed message straight back at the head of the queue. With a message that *always* fails, that's an infinite hot loop — a **poison message** burning CPU and starving everything else. Use `requeue=False` plus a **dead-letter exchange (DLX)**, and on **quorum queues** (the replicated queue type to use for anything important) a **delivery limit** that dead-letters a message after N redeliveries.
- **Delayed retries** without a plugin: dead-letter into a "retry" queue with a message TTL whose own DLX points back at the work queue — the message waits out the TTL, then returns.

**Prefetch (`basic_qos(prefetch_count=N)`)** caps how many unacknowledged messages a consumer holds. `1` gives fair distribution (a slow consumer never hoards work) at the cost of a round trip per message; larger values raise throughput but let one slow consumer sit on a pile of messages others could be processing.

**Publisher confirms** are the producer-side counterpart of acks: the broker confirms it has safely stored the message. Without them, a publish during a broker failover can be silently lost — and an outbox relay must only mark a row as published after the confirm arrives.

### Kafka mechanics — the log, partitions and offsets

- A **topic** is split into **partitions**; each partition is an append-only, ordered log stored on brokers and replicated. A record's **key** decides its partition (`hash(key) % partitions`), so all events for one `payment_id` land in one partition **in order**.
- A **consumer group** shares a topic's partitions: each partition is read by exactly one consumer in the group. Parallelism is therefore capped by the partition count — a ninth consumer on an eight-partition topic sits idle. Different groups (webhooks, ledger, analytics) each read the whole topic independently: that's Kafka's pub/sub.
- Consumers track their position as an **offset** per partition and **commit** it. Commit *after* processing → at-least-once (a crash replays the uncommitted records). Commit *before* → at-most-once. Hence, again, idempotent handlers.
- **Rebalancing:** when consumers join or leave, partitions are reassigned; records being processed during a rebalance can be delivered to the new owner too — another source of duplicates.
- **Retention** is by time or size, not by consumption, so a new consumer group — or a fixed bug — can **replay** history from any offset.

---

## 5. Event-driven architecture

**Event notification** (thin: "order 123 changed, go look") vs **event-carried state transfer** (fat: the whole order in the payload — no callback needed, but the payload can go stale) vs **event sourcing** (the event log *is* the source of truth; state is a projection).

**Choreography vs orchestration:**

| | Choreography | Orchestration |
|---|---|---|
| Control | Each service reacts to events independently | A central coordinator drives the steps |
| Coupling | Loose | Coordinator knows the whole flow |
| Visibility | **Hard — no single place shows the flow** | Easy — the state machine is the documentation |
| Tools | Events + brokers | Step Functions, Temporal, Camunda |

> "Choreography is more decoupled but the business process exists nowhere explicitly — you reconstruct it by reading six services. Orchestration centralises the flow, which is a coupling cost but a huge operational win when a payment fails at 3am and you need to know which step it died in. For payment flows I'd take orchestration, and Step Functions is exactly that."

---

## 6. Microservices — the checklist item

**When to use:** independent scaling of different components · independent deploy cadence · team autonomy at organisational scale · genuine technology heterogeneity · fault isolation.

**What it costs:** distributed transactions (→ Saga) · network latency and partial failure · distributed tracing and debugging · data consistency · operational overhead per service · **and the fact that a wrong service boundary is far more expensive to fix than a wrong module boundary.**

> 🎯 **The position:** "I'd default to a well-modularised monolith and extract services when there's a specific forcing reason. Microservices trade a code-organisation problem — which is annoying but local — for a distributed-systems problem, which is genuinely hard. Conway's Law is real: service boundaries end up mirroring team boundaries, so if you don't have the teams, you're paying the cost without getting the benefit.
>
> When I do extract, I'd use **Strangler Fig** — route a slice of traffic through the new service, expand gradually, retire the old path. And I'd expect to need **Saga** for anything transactional across the boundary, plus **Outbox** so state changes and events stay consistent."

---

## 7. Draw this (do it today)

**Sketch a payment event system on paper and narrate it in 5 minutes:**

```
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
                                   Lambda  Lambda   Firehose  Lambda
                                     │
                                    DLQ  ── alarm on depth > 0
```

**Be able to explain, unprompted:** why Outbox is there, why SNS→SQS instead of SNS→Lambda directly (per-consumer retry and buffering), why each consumer is idempotent, what happens to a poison message, and which parts are CP vs AP.

### Lab: a tiny outbox, and the crash that proves you need idempotency

1. Two tables: `work_orders` (state) and `outbox_events` (`event_id`, `type`, `payload`, `published_at`).
2. In **one** transaction, complete a work order and insert the event.
3. Write a publisher: select unpublished rows, "send" them to a fake broker (append to a file), mark them published.
4. Kill it *after* sending and *before* marking. Restart. The event goes out twice — write down why no ordering of those two steps avoids both loss and duplication.
5. Make the consumer idempotent with a `processed_events` table and show that the effect happens once.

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

**Tomorrow: testing strategy — you scored 3/4; this holds the line and covers what time ran out on.**
