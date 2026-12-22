# CV Stack Refresh: RabbitMQ, Celery, PySpark, GCP Functions, Redis

> **Why this chapter exists:** your CV lists Celery/RabbitMQ, GCP Cloud Functions, Dataproc/PySpark and Redis. Most of them come from your oldest roles, which makes them the ones you remember least, and an interviewer scanning for weak spots picks exactly those. Each section starts from the problem the tool solves, explains the mechanism, shows how it fails, and ends with one answer to rehearse.
>
> **How to use it:** one section per sitting, about 40 minutes. Every Python example that shows an output below it needs only the standard library, so run it. The others need a library plus a broker, a Redis server or a cluster. The 🎯 answers contain technical statements that are true for anyone. The sentences about *your* work are only true if you did it, so change them until they are.

---

## 1. RabbitMQ and the AMQP model

### 1.1 The problem

A customer pays for an order. Your API must also send a receipt, update the analytics system and notify the merchant. If the API does all of that inside the HTTP request, the customer waits for the slowest system, and one broken system breaks the payment.

A **message broker** is a server that sits between them. The API hands it a small message, "payment 42 was captured", and answers the customer. Other processes take the message later, at their own speed. RabbitMQ is such a broker. The program that sends a message is the **producer** (or publisher). The program that receives it is the **consumer**. The broker stores waiting messages in **queues**.

### 1.2 The model: exchanges, bindings, queues

**AMQP** (Advanced Message Queuing Protocol) is the protocol most RabbitMQ clients speak. Its version 0-9-1 defines the model below. The important surprise is that a producer never writes to a queue. It publishes to an **exchange**, a router that stores nothing. The exchange copies the message to the queues that asked for it.

```text
producer ──publish(routing_key)──▶ EXCHANGE ──binding──▶ QUEUE ──▶ consumer
                                       │
                                       └─────binding──▶ QUEUE ──▶ consumer
```

- The **routing key** is a string the producer puts on the message, for example `payment.card.failed`.
- A **binding** is a rule that connects a queue to an exchange: "this queue wants messages like this".

Why the extra step? Because the producer then doesn't need to know who listens. When a fraud service is added, you create a queue and a binding. The producer's code does not change.

| Exchange type | A queue gets a copy when… | Use |
|---|---|---|
| **direct** | its binding key equals the routing key | Work queues by task type |
| **fanout** | it is bound at all; the key is ignored | Broadcast to every subscriber |
| **topic** | its binding pattern matches: `*` is exactly one word, `#` is zero or more words | Selective publish/subscribe |
| **headers** | the message headers match | Rare |
| **default** (named `""`) | its *name* equals the routing key | "Send to queue X" |

The default exchange explains a common confusion. In the Python client `pika`, tutorials write `channel.basic_publish(exchange="", routing_key="tasks", body=b"…")`. It looks like publishing to the queue `tasks`. In fact the message goes to the default exchange, and every queue is bound to that exchange automatically under its own name.

This program implements the topic rule, so you can check your reading of the patterns:

```python
def matches(pattern: str, key: str) -> bool:
    """AMQP topic matching: '*' is exactly one word, '#' is zero or more words."""

    def match(p: list[str], k: list[str]) -> bool:
        if not p:
            return not k
        if p[0] == "#":
            return match(p[1:], k) or (bool(k) and match(p, k[1:]))
        return bool(k) and p[0] in ("*", k[0]) and match(p[1:], k[1:])

    return match(pattern.split("."), key.split("."))


bindings: dict[str, str] = {
    "alerts": "payment.*.failed",
    "ledger": "payment.#",
    "refunds": "payment.refund.*",
}

for key in ("payment.card.failed", "payment.refund.failed", "payment.captured", "payout.sent"):
    queues = [queue for queue, pattern in bindings.items() if matches(pattern, key)]
    print(f"{key:24} -> {queues or 'no queue: the message is dropped'}")
```

```text
payment.card.failed      -> ['alerts', 'ledger']
payment.refund.failed    -> ['alerts', 'ledger', 'refunds']
payment.captured         -> ['ledger']
payout.sent              -> no queue: the message is dropped
```

The last line matters. If no binding matches, RabbitMQ drops the message without an error. A typing mistake in a routing key therefore loses messages silently. Publish with the flag `mandatory=True` and the broker returns the unroutable message to the producer.

Two shapes come out of this model:

- **Publish/subscribe:** one queue *per subscribing service*, all bound to the same exchange. Every service gets its own copy.
- **Work distribution:** several consumers on *one* queue. Each message goes to one of them. These are called competing consumers.

### 1.3 Where a message can be lost, and what protects each place

Follow one message and ask at every step "what if the machine dies now?"

```text
producer ──(1)──▶ broker ──(2) stored──▶ (3) delivered ──▶ consumer ──(4) processed──▶ ack
```

| Place | What can go wrong | Protection |
|---|---|---|
| (1) On the way to the broker | The connection breaks; the producer doesn't know whether the message arrived | **Publisher confirms:** the broker acknowledges each publish once the message is stored |
| (2) In the broker, restart | Queue or message existed only in memory | **Durable queue** (the definition survives) **and persistent message** (`delivery_mode=2`, the content is written to disk). One without the other isn't enough |
| (2) In the broker, node dies for good | The only copy was on that node | **Quorum queue:** copies on several nodes, usually three |
| (3)–(4) In the consumer | The process dies in the middle of the work | **Manual acknowledgement** after the work |

An **acknowledgement** (ack) is the consumer's message "done, you can delete it". With *automatic* ack, the broker deletes the message when it sends it. A crash then loses the message, so it's processed at most once. With *manual* ack after the work, the broker keeps the message until the ack comes. If the connection closes first, the message is delivered again: **at-least-once**.

A **quorum queue** counts a message as stored when a majority of its copies have it. With three copies, one node can die and nothing confirmed is lost. The copies agree through Raft, a consensus algorithm (`foundations/06_distributed_systems.md` §4). Quorum queues always write to disk. They replaced "mirrored classic queues", which were removed in RabbitMQ 4.0.

Why is the result only at-least-once? Because the consumer may finish the work and die *before* the ack. The broker can't tell this from dying before the work, so it sends the message again. **The consumer must be idempotent:** processing the same message twice must leave the same result as once. The usual way is to insert the message ID into a table with a unique constraint, in the same transaction as the effect (`week4_architecture/02_pubsub_messaging.md` §3.4 has the full code).

### 1.4 Prefetch: how much work one consumer may hold

RabbitMQ pushes messages to consumers. **Prefetch** (`channel.basic_qos(prefetch_count=N)`) limits how many unacknowledged messages one consumer may hold.

Take a queue with 100 messages and two consumers. A needs 5 ms per message, B needs 200 ms. With prefetch 100, B can receive 50 messages at once and needs 50 × 200 ms = 10 seconds for them. A finishes its 50 in 0.25 seconds and then has nothing to do. With prefetch 1, a consumer gets the next message only after an ack. A does almost everything and the queue is empty in about half a second.

So why not always 1? After each ack, the consumer waits one network round trip for the next message. With 1 ms of round trip and 0.2 ms of work, it's idle for more than 80 % of the time. Use 1 for tasks of seconds, 20–100 for tasks of milliseconds, and measure. In `pika` there is no limit unless you set one, so a consumer can receive the whole backlog into its memory.

### 1.5 Messages that always fail

A message with invalid content fails every time. If the consumer returns it to the queue (`basic_nack` with `requeue=True`), it comes back at once and fails again. This is a **poison message**, and it can keep a CPU busy forever.

- Reject it with `requeue=False`. If the queue has a **dead-letter exchange** (DLX), the message is sent there and lands in a separate queue. Without one, it's deleted.
- A DLX is an ordinary exchange, named in the queue argument `x-dead-letter-exchange`. Messages also go there when they expire or when the queue's length limit is reached.
- Quorum queues count failed deliveries. After the **delivery limit** (20 by default since RabbitMQ 4.0) the message goes to the DLX, or is deleted if there's none. ⚠️ Since RabbitMQ 4.3, `basic_nack` with `requeue=True` no longer counts as a failure, while `basic_reject` with `requeue=True` and a lost connection do. If you rely on the limit, use `basic_reject`.

A dead-letter queue is useful only if somebody looks at it. Alert when it isn't empty, and keep a script that puts messages back after the bug is fixed.

⚠️ There is also a time limit. A consumer that holds a message without an ack for 30 minutes (the default `consumer_timeout`) loses it: the broker returns it to the queue and closes the subscription. Since RabbitMQ 4.3 this applies only to quorum queues. A job of one hour that acks at the end needs a larger limit or, better, smaller steps.

### 1.6 What you see in production

`rabbitmqctl list_queues name messages_ready messages_unacknowledged consumers` prints one line per queue. *Ready* messages wait for a consumer. *Unacknowledged* ones were delivered and not yet acked.

| You see | It probably means | First action |
|---|---|---|
| Ready grows, unacknowledged is small | Too few consumers, or none (`consumers` = 0) | Check that the consumers are running and connected |
| Ready grows, unacknowledged equals consumers × prefetch | Consumers are working but too slow, often waiting for a dependency | Look at the time per message before adding consumers |
| Unacknowledged stays high, nothing completes | Consumers hang, or the code forgets to ack | Look for calls without a timeout |
| Publishers block | The broker reached its memory or disk limit and stopped accepting publishes | Drain the queues; find what filled them |
| Messages out of order | Several consumers on one queue, or a redelivery | Don't depend on order, or use one queue per key range with a *single active consumer* |

### 1.7 RabbitMQ or Kafka?

RabbitMQ is a **smart broker**: it routes each message and deletes it after the ack. That fits work distribution, where a task is done once and forgotten. Kafka is a **replayable log**: messages stay for a configured time, and each consumer remembers its own position, called the offset. That fits event streams with several independent readers, replays and high volume. `week4_architecture/02_pubsub_messaging.md` §4 compares them in detail.

### 1.8 The section in one minute

> 🎯 **Rehearse:** "RabbitMQ routes through exchanges, not straight into queues: direct for work queues, fanout for broadcast, topic for pattern-based pub/sub. For reliability you need all of it together: durable queues with persistent messages, publisher confirms so the producer knows the broker has the message, manual consumer acks after processing so a crash redelivers, a low prefetch so one slow consumer doesn't hoard work, and a dead-letter exchange so a poison message doesn't loop forever. And quorum queues if you need to survive a node loss. The result is at-least-once, so consumers have to be idempotent."

**Likely follow-ups:** "What if no queue is bound?" (dropped, unless `mandatory`). "Does a publisher confirm mean the message was processed?" (No. It means the broker has taken responsibility for it.) "How would you do delayed retries?" (Dead-letter the message into a waiting queue with a time-to-live and no consumer. When it expires, it's dead-lettered back to the work queue.)

---

## 2. Celery

### 2.1 What Celery adds to a broker

With RabbitMQ alone you write the message format, the consumer loop, the retries and the scheduling yourself. **Celery** is a Python library that does this. You mark a function as a **task**. Calling `task.delay(args)` doesn't run it: it sends a message "run this function with these arguments". A **worker** is a separate process that receives the message and runs the function.

```text
web app ──task.delay(args)──▶ BROKER (RabbitMQ / Redis / SQS) ──▶ WORKERS ──▶ RESULT BACKEND (optional)
```

- The **broker** stores the waiting tasks. Celery isn't a broker; it uses one.
- The **result backend** (Redis or a database) stores return values and states such as `SUCCESS` and `FAILURE`. You need it only if someone reads the result. For fire-and-forget tasks, set `ignore_result=True` and save the traffic.
- A worker has one main process, which talks to the broker, and a **pool** of child processes, which run tasks. `celery -A app worker --concurrency=4` starts four children. This default pool is called *prefork*. Separate processes suit CPU-bound code, because each has its own GIL. For tasks that mostly wait for the network, thread or greenlet pools (`--pool=threads`, `--pool=gevent`) allow more parallel tasks per process.
- **Celery beat** is a scheduler process that sends periodic tasks, like cron.

### 2.2 When the ack happens decides everything

By default, a worker acknowledges the message **just before it starts the task**. If the worker dies during the task, the broker has already deleted the message, and the task is lost. With `task_acks_late=True` the ack comes **after** the task. The same crash now leads to a redelivery.

This model shows both settings with a crash before and after the effect:

```python
from collections import deque


class Crash(Exception):
    """The worker process was killed."""


def run_worker(queue: deque[str], ledger: list[str], *, acks_late: bool, crash_at: str | None) -> None:
    """Process the queue once. A message that was never acknowledged goes back."""
    while queue:
        task = queue.popleft()
        acked = not acks_late  # default Celery: ack just before the task body
        try:
            if crash_at == "before effect":
                raise Crash
            ledger.append(task)
            if crash_at == "after effect":
                raise Crash
            acked = True  # late ack: only now
        except Crash:
            if not acked:
                queue.appendleft(task)  # the broker redelivers
            return


for acks_late in (False, True):
    for crash_at in ("before effect", "after effect"):
        queue, ledger = deque(["charge-42"]), []
        run_worker(queue, ledger, acks_late=acks_late, crash_at=crash_at)
        run_worker(queue, ledger, acks_late=acks_late, crash_at=None)  # a new worker takes over
        print(f"acks_late={acks_late!s:5} crash {crash_at:13} -> effect happened {len(ledger)} time(s)")
```

```text
acks_late=False crash before effect -> effect happened 0 time(s)
acks_late=False crash after effect  -> effect happened 1 time(s)
acks_late=True  crash before effect -> effect happened 1 time(s)
acks_late=True  crash after effect  -> effect happened 2 time(s)
```

Row 1 is a lost task and row 4 is a duplicate. Neither setting gives exactly one effect for both crash moments. You choose which error you can handle. A duplicate can be made harmless with an idempotent task, but a lost task can't be repaired by the task itself. So: late acks *and* idempotent tasks for work that must happen, early acks for work where a repeat is worse than a loss.

### 2.3 The settings that decide correctness

| Setting | Default | What it means | When to change |
|---|---|---|---|
| `task_acks_late` | `False` | Ack before running: a crash loses the task (at-most-once) | `True` for tasks that must run. Then it's at-least-once, **so the task must be idempotent** |
| `task_reject_on_worker_lost` | `False` | Even with late acks, if only the *child process* is killed, the surviving main process acks the task and it is lost | `True` together with `acks_late`. Careful: a task that always kills its process comes back again and again |
| `worker_prefetch_multiplier` | `4` | Each worker reserves 4 × concurrency tasks | **`1` for long tasks**, so short tasks don't wait behind a long one in a busy worker |
| `visibility_timeout` (Redis and SQS brokers) | 1 h (Redis) | A task not acked within this time is delivered again | Longer than your longest task and your longest `countdown` |
| `task_time_limit` / `task_soft_time_limit` | none | Hard limit: the child process is killed. Soft limit: `SoftTimeLimitExceeded` is raised inside the task, so it can clean up | Always set both, soft lower than hard |
| `broker_transport_options={"confirm_publish": True}` | off | Publisher confirms (§1.3) for RabbitMQ | Turn on; without it a message can disappear silently when the broker is short of resources |

**Child process or whole worker?** The usual reason for a killed child is memory: the operating system's out-of-memory killer ends the process. The main process is still alive and by default marks the task as failed and acks it. If the whole container is killed, nobody acks. The connection closes and RabbitMQ redelivers a late-ack task without any extra setting. Since Celery 5.7 there's also `task_retry_on_worker_lost`, which sends the task again as a normal retry, so `max_retries` limits the loop.

**The visibility timeout.** RabbitMQ knows when a worker dies, because the connection closes. Redis has no such mechanism, so Celery uses a clock: a message that isn't acked within the timeout is delivered to another worker. Now combine that with late acks. A two-hour task on a Redis broker isn't acked after one hour, so a second worker starts it **while the first is still running**. With default early acks the running task is safe, but a task scheduled with `countdown=7200` has the same problem: it waits unacknowledged in a worker's memory.

### 2.4 Retries done declaratively

```python
import httpx
from celery import Celery

app = Celery("receipts", broker="amqp://guest:guest@localhost//")
app.conf.update(
    task_acks_late=True,
    task_reject_on_worker_lost=True,
    worker_prefetch_multiplier=1,
    task_soft_time_limit=50,
    task_time_limit=60,
    broker_transport_options={"confirm_publish": True},
)


@app.task(
    autoretry_for=(httpx.TransportError,),
    retry_backoff=2,
    retry_backoff_max=300,
    retry_jitter=True,
    max_retries=6,
    ignore_result=True,
)
def send_receipt(order_id: int) -> None:
    response = httpx.post(
        "https://mail.example/v1/messages",
        json={"template": "receipt", "order_id": order_id},
        headers={"Idempotency-Key": f"receipt-{order_id}"},
        timeout=10,
    )
    if response.status_code >= 500:
        raise httpx.TransportError(f"mail provider answered {response.status_code}")
    response.raise_for_status()
```

Reading it:

- `autoretry_for` lists the exceptions that mean "try again": here network errors, timeouts and 5xx answers. A 400 raises a different exception (`HTTPStatusError`), so the task fails at once. Retrying a wrong request can't help.
- `retry_backoff=2` waits up to 2, 4, 8, 16, 32 and 64 seconds, never more than `retry_backoff_max`. This **exponential backoff** gives the other system time to recover.
- `retry_jitter=True` (the default) picks a random delay between zero and that value. Without it, a thousand tasks that failed together would all come back in the same second.
- `max_retries=6` is the end. Then the task is marked as failed and the message is gone. ⚠️ **Celery doesn't put it in a dead-letter queue for you.** Handle the final failure: store it in a table in `on_failure`, or alert on it. The default is 3 retries.
- The `Idempotency-Key` header is the same in every attempt, so a provider that supports such keys sends one mail.

To run it you need a RabbitMQ on localhost and `uv add celery httpx`. Save the code as `receipts.py`, start `uv run celery -A receipts worker --loglevel=INFO` in one terminal, and call `send_receipt.delay(42)` from a Python shell in a second one. The host `mail.example` doesn't exist, so the worker log shows `Task receipts.send_receipt[…] retry: Retry in …s` with growing random delays. That's the behaviour described above.

### 2.5 The bugs interviewers ask about

**1. Enqueuing before the transaction commits.**

```python
# ❌ The worker may run before the row exists, or after the transaction rolled back
with transaction.atomic():
    order = Order.objects.create(customer=customer)
    send_receipt.delay(order.id)

# ✅ Enqueue only after commit (Django)
with transaction.atomic():
    order = Order.objects.create(customer=customer)
    transaction.on_commit(lambda: send_receipt.delay(order.id))
```

`transaction.atomic()` is Django's database transaction. Other connections see the new row only after the block ends and commits. The broker isn't part of that transaction, so the message leaves immediately and a fast worker looks for a row that isn't visible yet:

```text
web:     BEGIN ── INSERT order 42 ── delay(42) ─────────────── COMMIT
worker:                                  └─▶ SELECT order 42 → DoesNotExist
```

`transaction.on_commit(f)` runs `f` only after a successful commit. In Django projects, Celery 5.4 and later also offer `send_receipt.delay_on_commit(order.id)`, which does the same.

> This is the **dual-write problem** in miniature: the database and the broker are two systems, and no transaction covers both. `on_commit` fixes the order of events, but a crash between the commit and the enqueue still loses the task. The full fix is the **outbox pattern**: write the message into a table in the same transaction, and let a separate process publish it and retry until the broker confirms. The lab builds it, and `week4_architecture/02_pubsub_messaging.md` §3.2 explains it.

**2. Passing objects instead of IDs.** Arguments are serialised, by default as JSON, so an ORM object raises an error. If you enable pickle, it works and is worse: the task gets a copy from the moment of the call, and saving it later overwrites newer changes. Accepting pickle also lets anyone who can write to the broker run code in your worker. Pass the ID and read the row again.

**3. Two beat schedulers.** Beat has no built-in election. If you deploy it with two replicas, every periodic task is sent twice. Run exactly one, or use a scheduler with a lock such as RedBeat. And make periodic tasks idempotent per period, for example with a unique key `(report, date)`.

**4. Non-idempotent tasks.** Late acks, retries and visibility timeouts all produce duplicates by design. If the effect is in your database, use a unique constraint, or a conditional state change:

```sql
UPDATE payments SET status = 'captured' WHERE id = 42 AND status = 'authorized';
```

The second run changes zero rows, so the task knows that the work is done. If the effect is outside, in a mail or a card charge, send a stable idempotency key.

**5. Waiting for a task inside a task.** `other.delay().get()` blocks a pool process until another task finishes. If all pool processes wait like this, nobody is left to run the tasks they wait for: a deadlock. Use a chain (`first.s(1) | second.s()`), which starts the second task when the first is done.

### 2.6 What you see in production

Watch the queue length and, better, the age of the oldest message. Add the failure and retry rate per task and the run time per task.

- `celery -A app inspect active` shows what each worker is running now, and `inspect reserved` what it has prefetched. One worker with many reserved tasks while others are idle points to prefetch.
- A short task that takes minutes to *start* is waiting behind long ones. Give long and short tasks different queues (`task_routes`) and different workers (`celery -A app worker -Q reports`).
- Memory that grows over days: `worker_max_tasks_per_child=500` replaces each child after 500 tasks. It hides a leak; it doesn't fix it.

**When not Celery?** For a few jobs per minute, a table and a cron job may be enough. For a business process that takes days with many steps and compensations, use a workflow engine such as Temporal or AWS Step Functions, because Celery doesn't store the state of a process between tasks.

### 2.7 The section in one minute

> 🎯 **Rehearse (your Guane story):** "We used FastAPI for the request path and Celery with RabbitMQ for anything slow or retryable. The things I'd configure deliberately today are late acks, so a worker crash redelivers instead of losing the task, with idempotent tasks, because late acks mean at-least-once; a prefetch multiplier of one for long tasks so they don't block short ones; retries with exponential backoff and jitter; time limits; and enqueueing on transaction commit, or better through an outbox, so the worker never sees a row that doesn't exist yet."

"I'd configure today" is deliberate: it doesn't claim that the 2021 system had all of this. If they ask "did you have late acks then?", answer with what you know, including "I don't remember".

```quiz
Q: With Celery's default settings (task_acks_late = False), what happens if a worker process is killed in the middle of a task?
- [ ] The broker redelivers the task to another worker
- [x] The task is lost, because it was acknowledged just before it started
- [ ] The task is retried automatically with exponential backoff
- [ ] The task result is marked FAILURE and re-queued
> By default Celery acks just before execution, which gives at-most-once delivery: a crash mid-task loses it. acks_late moves the ack to after execution, giving at-least-once — and requiring idempotent tasks.

Q: A Celery task enqueued inside a Django transaction.atomic() block sometimes fails with "Order.DoesNotExist". Why?
- [ ] The result backend is out of sync
- [x] The worker can pick the task up before the transaction commits, so the row isn't visible yet
- [ ] Celery serialises arguments with pickle
- [ ] The prefetch multiplier is too high
> The broker and the database are separate systems. Use transaction.on_commit to enqueue only after commit — and an outbox if a crash between commit and enqueue must not lose the task.
```

---

## 3. Spark, PySpark and Dataproc

### 3.1 The problem, and the idea

You have two years of payments, 2 TB in files, and need the revenue per country. The country is in a second, small table of merchants. One machine reads perhaps 500 MB per second, so reading alone takes more than an hour, and the data doesn't fit into memory.

**Apache Spark** splits the work over many machines. The data is cut into **partitions**, blocks of rows (often about 128 MB of input). Each partition is processed by one **task** on one CPU core. A hundred cores process a hundred partitions at the same time.

- The **driver** is the process that runs your program. It plans the work and hands out tasks.
- **Executors** are processes on the cluster machines. They run the tasks and hold cached data.
- **PySpark** is the Python interface. You write Python on the driver. The built-in operations run in Spark's own engine, on the Java virtual machine (JVM), not in Python.
- A **DataFrame** is a table with named columns, spread over the partitions.

### 3.2 Lazy evaluation

```python
from pyspark.sql import SparkSession
from pyspark.sql import functions as F

spark = SparkSession.builder.appName("revenue").getOrCreate()

payments = spark.read.parquet("gs://example-bucket/payments/")       # 1
merchants = spark.read.parquet("gs://example-bucket/merchants/")

revenue = (
    payments.where(F.col("day") >= "2026-01-01")                      # 2
    .where(F.col("status") == "captured")
    .join(F.broadcast(merchants), "merchant_id")                      # 3
    .groupBy("country")                                               # 4
    .agg(F.sum("amount_minor").alias("revenue_minor"))
)

revenue.explain()                                                     # 5
revenue.write.mode("overwrite").parquet("gs://example-bucket/revenue/")  # 6
```

**Parquet** is a file format that stores data by column, with the minimum and maximum of each block. `gs://` is a path in Google Cloud Storage.

Lines 1–4 read no payment rows. `where`, `join` and `groupBy` are **transformations**: they only extend a plan. Line 6 is an **action**: it needs a result, so now Spark runs the whole plan. Other actions are `count()`, `collect()` and `show()`.

Why lazy? Because Spark sees the complete plan before it starts and can improve it. Here it notices that only four payment columns are needed, and that the filters can be applied while reading. A program that executed line by line would have read everything first.

Two consequences surprise people. An error in the data appears at the action, not at the line that caused it. And each action runs the plan again from the start: `df.count()` followed by `df.write` reads the input twice, unless you cache.

### 3.3 Stages and shuffles

Filtering needs only the row itself. Each partition can be handled alone. That's a **narrow** transformation, and Spark runs a chain of them in one go.

Grouping by country is different. Rows of the same country are spread over all partitions, but one task must see them all to compute the sum. So every task splits its output by the hash of the key and writes the pieces to local disk. Then each task of the next step fetches its pieces from all the others over the network. This is a **shuffle**.

```text
 stage 1 (narrow)                      shuffle                   stage 2
 partition 1: read→filter→join ──┬──▶ CH rows ────────────▶ task A: sum per country
 partition 2: read→filter→join ──┼──▶ DE rows ────────────▶ task B: sum per country
 partition 3: read→filter→join ──┘
```

A **stage** is a chain of work without a shuffle. **Every shuffle ends one stage and starts the next**, and the second stage can't begin to compute before all tasks of the first have finished. The whole plan is a DAG, a directed acyclic graph: steps with arrows and no cycles.

| Transformation | Data movement | Cost |
|---|---|---|
| **Narrow:** `filter`, `select`, `withColumn` | None between partitions | Cheap, runs inside one stage |
| **Wide:** `groupBy`, `distinct`, `orderBy`, `repartition`, most joins | **Shuffle** across the network | Expensive: serialisation, disk, network, and waiting for the slowest task |

For sums and counts, Spark first aggregates inside each partition and shuffles only the partial results, so our `groupBy` moves a few rows per partition. Moving all the rows, as in a join of two large tables, is the expensive case.

After a shuffle there are 200 partitions by default (`spark.sql.shuffle.partitions`). **Adaptive Query Execution** (AQE, on by default since Spark 3.2) measures the real sizes after each shuffle and merges partitions that are too small.

### 3.4 Joins

- **Sort-merge join:** both tables are shuffled by the join key, sorted, and merged. It works for any size and costs two shuffles.
- **Broadcast hash join:** Spark sends the complete small table to every executor, which keeps it in a hash table. The large table stays where it is, so there's no shuffle.

Joining 2 TB of payments with 5 MB of merchants by sort-merge moves about 2 TB over the network. With a broadcast to 50 executors it moves 50 × 5 MB = 250 MB.

Spark broadcasts by itself when it estimates a table below 10 MB (`spark.sql.autoBroadcastJoinThreshold`). `F.broadcast(df)` asks for it explicitly. Not for a large table: it's first collected on the driver and must fit into the memory of the driver and of each executor.

### 3.5 Skew: one task runs forever

A hash spreads *keys* evenly, not *rows*. If one marketplace has 40 % of all payments, its rows all have the same key and all go to one partition. This is **data skew**. More machines don't help, because one task does the work.

**Salting** breaks the key. You add a random number to the hot key, so its rows go to many partitions. A simulation with one million payments:

```python
import random
import statistics
import zlib
from collections import Counter

PARTITIONS = 200
SALTS = 50
rng = random.Random(7)


def partition_of(key: str) -> int:
    return zlib.crc32(key.encode()) % PARTITIONS


# 1,000,000 payments. One marketplace, m0, has 40 % of them; 5,000 merchants share the rest.
rows = ["m0" if rng.random() < 0.4 else f"m{rng.randint(1, 5000)}" for _ in range(1_000_000)]

plain = Counter(partition_of(merchant) for merchant in rows)
salted = Counter(
    partition_of(f"{merchant}#{rng.randrange(SALTS)}" if merchant == "m0" else merchant) for merchant in rows
)

for name, sizes in (("plain", plain), ("salted", salted)):
    median = statistics.median(sizes.values())
    print(f"{name:6} median={median:,.0f}  largest={max(sizes.values()):,}  ratio={max(sizes.values()) / median:.0f}x")
```

```text
plain  median=3,006  largest=402,002  ratio=134x
salted median=3,252  largest=21,091  ratio=6x
```

Without salt, one task has 134 times the normal work, and the stage waits for it. With salt the largest partition has about 21,000 rows. (That is two pieces of the hot key that fell into the same partition.)

Salting has a price. An aggregation needs a second step that adds the 50 partial results. In a join, the other table must be copied 50 times, once for each salt, so that every piece finds its partner.

For joins, try AQE first. It splits a partition that is larger than 256 MB *and* more than five times the median, without a change to your code. It handles skew in joins, not every skewed `groupBy`.

### 3.6 The optimisations interviewers expect you to name

| Problem | Fix | How to confirm it |
|---|---|---|
| Large table joined to a small one | **Broadcast join** | `explain()` shows `BroadcastHashJoin` instead of `SortMergeJoin` |
| **Skew** | AQE skew join, or **salting** | In the Spark UI, the maximum task time is near the median |
| Reading too much data | **Partition pruning**: files in folders like `day=2026-01-01/`, so whole folders are skipped. **Predicate pushdown**: the filter is given to the Parquet reader, which skips blocks by their min/max | `explain()` lists `PartitionFilters` and `PushedFilters`; "input size" in the UI falls |
| Python functions per row (UDFs) are slow | Use **built-in functions** from `pyspark.sql.functions` | The plan no longer contains `BatchEvalPython` or `ArrowEvalPython` |
| The same DataFrame computed several times | `cache()`, and `unpersist()` when done | The Storage tab lists it; the plan shows `InMemoryTableScan` |
| Too many tiny output files | `coalesce(n)` before writing merges partitions without a shuffle | Count the files |
| Too few or uneven partitions | `repartition(n, "col")`, which does shuffle | Task sizes in the UI |

**UDF** means user-defined function. A plain Python UDF is slow because the rows leave the JVM, travel to a Python process, are handled one by one, and travel back. A **pandas UDF** gets whole columns at once through Apache Arrow, a memory format that both sides can read. Since Spark 4.2, plain Python UDFs also use Arrow for the transport by default, so the gap is smaller. They still run Python code per row, and Spark still can't look inside them to optimise. Built-in functions stay the first choice.

⚠️ `coalesce(1)` can slow down the whole last stage: with only one output partition, one task does all the work back to the last shuffle. If the computation is heavy, use `repartition(1)`: the work stays parallel and only the result is moved.

### 3.7 How to debug a slow job

`explain()` prints the physical plan, read from the bottom up. For our query it looks like this (shortened and illustrative, not from a run):

```text
HashAggregate(keys=[country], functions=[sum(amount_minor)])
+- Exchange hashpartitioning(country, 200)
   +- HashAggregate(keys=[country], functions=[partial_sum(amount_minor)])
      +- BroadcastHashJoin [merchant_id], [merchant_id], Inner, BuildRight
         :- FileScan parquet [...] PartitionFilters: [day >= 2026-01-01], PushedFilters: [EqualTo(status,captured)]
         +- BroadcastExchange
            +- FileScan parquet [merchant_id, country]
```

`Exchange` is a shuffle. There's one, for the final sum, and it moves only partial sums. The join has none.

Then the **Spark UI**, the web page of the driver:

1. **Which stage is slow?** Sort the stages by duration.
2. **All tasks or one?** Compare the median and the maximum task time. One slow task is skew. All slow is too much data or slow code.
3. **Shuffle read and write** show how much data moves.
4. **Spill** means that a task's data didn't fit into memory and went to disk. Use more, smaller partitions, or more memory per task.

Two typical crashes: the *driver* runs out of memory after `collect()` or `toPandas()`, which bring all rows to one process. Write to storage instead, or use `limit()`. An *executor* out of memory usually means skew or partitions that are too large.

### 3.8 Dataproc

**Dataproc** is Google's managed Spark and Hadoop: you ask for a cluster and get machines with Spark installed in a few minutes. In 2026 Google renamed it to **Managed Service for Apache Spark**. The name covers the cluster product and the serverless one. Say "Dataproc" for your old role and mention the new name.

The usual pattern is one short-lived cluster per job:

```bash
gcloud dataproc clusters create daily-revenue --region=europe-west6 \
    --num-workers=2 --num-secondary-workers=8 --secondary-worker-type=spot --max-idle=30m
gcloud dataproc jobs submit pyspark gs://example-bucket/jobs/revenue.py \
    --cluster=daily-revenue --region=europe-west6 -- --day=2026-12-21
gcloud dataproc clusters delete daily-revenue --region=europe-west6 --quiet
```

The first command creates two normal workers and eight cheap ones (`europe-west6` is Zurich). `--max-idle` deletes the cluster after 30 idle minutes, in case the last command never runs. In the second, everything after `--` is passed to your script.

- **Data in Cloud Storage, not in HDFS.** HDFS is Hadoop's file system on the disks of the cluster. Data there dies with the cluster. With the data outside, clusters are disposable, and two versions of Spark can read the same files.
- **Spot (preemptible) machines** cost much less and can be taken away at any time. Use them for secondary workers only. Spark repeats the lost tasks, but if the machine held shuffle files, part of an earlier stage runs again too. With many spot machines, a long job with large shuffles can become slower than without them. The driver runs on the master node, which must be a normal machine.
- **Autoscaling** adds and removes workers from a policy. **Serverless** mode takes only the job and manages no cluster at all. It's a good first choice for a scheduled batch job without special needs.

**When not Spark?** If the data fits on one large machine, DuckDB or Polars is simpler and often faster, because there's no network. If it's already in a warehouse such as BigQuery, SQL there needs no cluster.

### 3.9 The section in one minute

> 🎯 **Rehearse:** "Spark is lazy: transformations build a plan, actions run it, and the plan is cut into stages at every shuffle, so performance work is mostly about avoiding or shrinking shuffles. The usual wins: broadcast the small side of a join, fix skew with AQE or salting, read Parquet partitioned by the filter column so pruning skips most of the data, and replace Python UDFs with built-in functions. I'd confirm each with `explain()` and the Spark UI rather than guessing. On Dataproc I'd run ephemeral clusters per job with data in GCS and spot workers for the retryable parts."

If they ask what *you* optimised at Guane, tell the real case. If you don't remember it, say so and describe how you'd find the problem today (`career/02_knowledge_ownership.md` §5).

```quiz
Q: In the Spark UI, one task in a stage takes 40 minutes while the other 199 finish in under a minute. Most likely cause and fix?
- [ ] Too much executor memory; reduce spark.executor.memory
- [x] Data skew on the join/group key; use AQE skew-join handling or salt the hot key
- [ ] Python UDF overhead; switch to Scala
- [ ] The broadcast threshold is too low; raise it to 1 GB
> One straggler task among many fast ones is the signature of skew: one partition holds most of the rows for a hot key. AQE can split skewed partitions; salting spreads the hot key across many partitions.

Q: Which operation does NOT cause a shuffle?
- [ ] groupBy("merchant_id").agg(...)
- [ ] join on a large table without broadcast
- [x] filter(col("amount") > 100)
- [ ] repartition(200, "merchant_id")
> filter is a narrow transformation — each output partition depends on exactly one input partition. groupBy, non-broadcast joins and repartition are wide and require a shuffle.
```

---

## 4. GCP Cloud Functions (now Cloud Run functions) and Pub/Sub

### 4.1 The problem and the idea

A partner uploads a CSV file to a storage bucket a few times a day, and each file must be validated and loaded. A server that waits all day for three files is mostly idle and still has to be patched and paid for.

A **cloud function** is code that the provider runs when an event happens. You deploy a Python function and say which event triggers it. The provider starts an **instance** (a container with your code), runs the function, starts more instances when many events arrive, and removes them when nothing happens. "Scale to zero" means that you pay nothing for idle time.

In 2024 Google renamed Cloud Functions (2nd generation) to **Cloud Run functions**. They run on Cloud Run, Google's service for containers, and **Eventarc** delivers the events. If you used Cloud Functions in 2021–2022, that was most likely the 1st generation. Say so if they ask.

```python
import functions_framework
from cloudevents.http import CloudEvent


@functions_framework.cloud_event
def on_file_uploaded(event: CloudEvent) -> None:
    bucket: str = event.data["bucket"]
    name: str = event.data["name"]
    generation: str = event.data["generation"]
    load_file(bucket, name, generation)   # your code; must be idempotent
```

A **CloudEvent** is a standard envelope for events: an `id`, a `source`, a `type` and the `data`. For a storage event the data contains the bucket, the object name and the *generation*, a number that changes each time the object is overwritten. The function reports success by returning, and failure by raising an exception.

### 4.2 What to know about the behaviour

| Aspect | Detail |
|---|---|
| **Triggers** | HTTP, Pub/Sub, Cloud Storage, Firestore, and other Eventarc sources |
| **Delivery** | Event-triggered functions are **at-least-once**, so handlers must be idempotent |
| **Retries** | A setting of the trigger. Without retries, a failed event is dropped. With them, it's sent again with growing pauses until the retention time ends (24 hours by default for Eventarc) |
| **Concurrency** | One instance can serve up to 1,000 requests at a time if you allow it. The default for functions is 1, while Cloud Run *services* default to 80 or more |
| **Cold starts** | The first request to a new instance waits while the container starts and your imports run |

**Making it idempotent.** The same upload event can arrive twice. Use `(bucket, name, generation)` as the key: insert it into a table with a unique constraint in the transaction that loads the rows. The second run hits the constraint and stops. For other events, `source` plus `id` identifies the event.

**Retries need an exit.** A file with a broken header fails every time. With retries on, the function runs again and again for a day, and you pay for it. So separate two kinds of failure. *Permanent* (bad content): record it, alert, and return normally, because a retry can't help. *Temporary* (database not reachable): raise, so the event is retried. For the cases you didn't foresee, configure a **dead-letter topic** on the Pub/Sub subscription behind the trigger. After a number of attempts the event is moved there.

**Cold starts.** Keep dependencies few, import heavy libraries only where they are needed, and create clients once at module level so the next request reuses them. `--min-instances=1` keeps one instance warm, and you pay for it.

**Connections.** A hundred instances with a pool of five connections each can open 500 connections to PostgreSQL. Set a maximum number of instances (`--max-instances`), use small pools, and put a connection pooler in front.

### 4.3 Compared with AWS Lambda

Both run code on events, deliver asynchronous events at least once, scale to zero, and punish handlers that aren't idempotent. The differences:

| | Cloud Run functions | AWS Lambda |
|---|---|---|
| Requests per instance | Configurable, up to 1,000 | One at a time in the standard model |
| Module-level state | Shared by parallel requests once concurrency is above 1 | Reused by later requests, never by parallel ones |
| Packaging | Always becomes a container on Cloud Run | Zip file or container image |
| Event plumbing | Eventarc, Pub/Sub | EventBridge, SQS, SNS |

Why the first row matters: suppose you store the current request's user in a global variable. On standard Lambda this happens to work. With concurrency 20, request B overwrites the variable while A is still running, and A reads B's user. A connection pool in a global is fine, because it's made for sharing. Anything that belongs to one request isn't. The advantage of concurrency is that requests which wait for a database share one instance, so there are fewer cold starts and lower cost.

(AWS added *Lambda Managed Instances* at the end of 2025, a variant that runs several requests per environment. For Python it uses one process per parallel request. If you say "one at a time", say "standard Lambda".)

### 4.4 Google Cloud Pub/Sub

Pub/Sub is Google's managed messaging service. A producer publishes to a **topic**. Each **subscription** on the topic gets every message and hands each one to one of its subscribers. So a topic plays the role of a RabbitMQ exchange, and a subscription the role of a queue.

- **Pull or push.** With pull, your process asks for messages. With push, Pub/Sub calls your HTTP endpoint, and a 2xx answer is the ack. Eventarc triggers use push.
- **At-least-once by default.** A message not acked within the **ack deadline** (10 seconds by default, at most 600) is delivered again. The client libraries extend the deadline while your handler is working.
- **Ordering keys** keep the order of messages with the same key, for example one payment. The price: if one message fails, the later ones with that key wait.
- **Dead-letter topics** take a message after N failed attempts (5 to 100).
- **Exactly-once delivery** is an option for pull subscriptions within one region. It means that a successfully acked message isn't delivered again. If your process charges a card and dies before the ack, the message comes back. Your side effects still need idempotency.

### 4.5 The section in one minute

> 🎯 **Rehearse (your Guane story):** "We used Cloud Functions triggered by storage and Pub/Sub events for data processing. *(Keep only the triggers you really used.)* The design rules are the same as Lambda: assume at-least-once and make the handler idempotent, configure retries deliberately and pair them with a dead-letter topic so a poison event doesn't retry until the window ends, and keep functions small to manage cold starts. The GCP-specific point today is that these functions run on Cloud Run and can take concurrent requests per instance if you allow it, so module-level state is shared: fine for a connection pool, dangerous for anything request-specific."

---

## 5. Redis — the deeper refresh

### 5.1 What it is, and why it is fast

Redis is a server that keeps data structures in memory and lets many processes share them. A PostgreSQL read parses SQL, plans it and walks an index. Redis hashes a key and returns the value from memory, usually in well under a millisecond including the network. That makes it a natural cache, counter, rate limiter and small queue. The caching patterns, and how caches fail, are in `tooling/11_scalability.md` §4. This section covers what interviews ask beyond them.

| Type | What it holds | Typical use | Example |
|---|---|---|---|
| **String** | Bytes or a number | Cache entry, counter | `SET k v EX 60`, `INCR hits` |
| **Hash** | Fields of one object | A session | `HSET session:9 user 17` |
| **List** | Ordered items, fast at both ends | A simple queue | `LPUSH q job`, `BRPOP q 5` |
| **Set** | Unique members | Tags, "seen already" | `SADD seen evt_1` |
| **Sorted set** | Unique members, each with a score, kept in order | Leaderboard, sliding-window rate limit, delayed jobs | `ZADD due 1767225600 job:7` |
| **Stream** | An append-only log with consumer groups | Light event log | `XADD events * type paid` |
| **HyperLogLog** | An estimate of how many distinct items it saw, in 12 KB | Unique visitors | `PFADD day:21 user17` |

A sorted set makes a delayed-job queue with two commands. The score is the time when the job is due. `ZRANGE due -inf <now> BYSCORE LIMIT 0 10` returns what's due, and `ZREM due job:7` answers 1 only to the worker that removed it, so only that worker runs it. (If this worker then dies, the job is lost. That's at-most-once again.)

### 5.2 One thread runs the commands

Redis executes commands **one after another on a single thread**. Since version 6.0, extra threads can read from and write to the network, but the commands themselves still run one at a time.

Two consequences follow:

- **Every command is atomic.** `INCR` can't lose an update, because no other command runs in the middle of it.
- **One slow command blocks everybody.** `KEYS *` walks through all keys. With millions of keys, every client waits until it's finished. Use `SCAN`, which returns a few keys per call. The same goes for `SMEMBERS` on a set with a million members, or `DEL` on a huge key (`UNLINK` frees the memory in the background). `SLOWLOG GET 10` shows the slowest recent commands.

Atomic means one *command*. `GET` followed by `SET` from your code is two commands, and another client can write in between. There are three ways to combine steps:

| Tool | What it does | Limit |
|---|---|---|
| `MULTI` … `EXEC` | Queues commands and runs them together without interruption | You can't use the result of one command to decide the next. **No rollback:** if one command fails, the others still take effect |
| `WATCH key` before `MULTI` | Optimistic lock: `EXEC` does nothing if the key changed since `WATCH` | Your code must retry |
| **Lua script** (`EVAL`) | Runs a small program inside Redis, atomically, with conditions | It blocks the server while it runs, so keep it short |

Lua is the usual choice for "check, then change", such as a token bucket (`tooling/11_scalability.md` §6.3 has a complete one).

### 5.3 What survives a crash

Memory is empty after a restart, so Redis can write to disk in two ways:

- **RDB snapshots:** a compact copy of everything, from time to time. A crash loses all writes since the last snapshot, possibly minutes.
- **AOF** (append-only file): a log of every write. With the usual setting `appendfsync everysec` it's flushed to disk once per second, so a crash loses about one second. `always` flushes before answering and is much slower.

By default, RDB is on and AOF is off. For a cache that's enough. For a queue or for sessions, turn on AOF.

**Replication** copies writes to another server, but **asynchronously**: the primary answers OK first and sends the write to the replica afterwards.

```text
client  ── SET lock:42 ──▶ primary ── OK ──▶ client
                            ✗ dies here, before the replica received the write
                            replica becomes primary, without lock:42
```

An acknowledged write can disappear in a failover. This is the second reason, after expiry, why a Redis lock can't protect money.

- **Sentinel** is a set of small processes that watch one primary and promote a replica when it dies.
- **Cluster** splits the data over several primaries. Each key belongs to one of 16,384 **hash slots**, and each primary owns a range of slots. Commands and scripts on several keys work only if the keys are in the same slot. A **hash tag** forces that: `{merchant7}:tokens` and `{merchant7}:limit` are hashed only by the part in braces.

### 5.4 When memory is full

`maxmemory` sets the limit. What happens at the limit is the **eviction policy**:

| Policy | Behaviour | Use |
|---|---|---|
| `noeviction` (default) | Writes fail with `OOM command not allowed`; reads still work | Data that must not disappear: queues, locks |
| `allkeys-lru` | Removes keys that weren't used recently | General cache |
| `allkeys-lfu` | Removes keys that are used rarely | Cache with a stable set of popular keys |
| `volatile-lru`, `volatile-ttl` | Considers only keys that have an expiry | Mixed use, which is better avoided |

⚠️ By default `maxmemory` isn't set at all on 64-bit systems. Redis then grows until the operating system kills it. Set the limit, choose the policy, and don't keep a cache and a queue in the same instance: they need opposite policies. `INFO memory` shows the use, and `INFO stats` shows `evicted_keys`, `keyspace_hits` and `keyspace_misses`.

### 5.5 Pub/Sub or Streams

**Redis Pub/Sub** sends a message to the clients that are connected at that moment and stores nothing. A subscriber that restarts misses everything in between. Good for "refresh this screen", wrong for a payment.

**Streams** store the entries. A consumer group hands each entry to one consumer and remembers it as *pending* until it's acknowledged:

```text
XGROUP CREATE events billing $ MKSTREAM              group "billing", starting with new entries
XADD events * type paid payment 42                   append; * means "make an ID"
XREADGROUP GROUP billing worker-1 COUNT 10 STREAMS events >      read entries nobody got yet
XACK events billing 1767225600000-0                  done with this entry
XAUTOCLAIM events billing worker-2 60000 0           take over entries pending for more than 60 s
```

That is at-least-once, with idempotent consumers as always. A stream grows until you trim it (`XADD events MAXLEN ~ 100000 * …`).

### 5.6 Distributed locks — the classic deep question

**The situation.** Two instances of a job must not run at the same time. A lock inside one process doesn't help, because the instances are on different machines. So they use a key in Redis: whoever creates it holds the lock.

```python
import uuid

import redis


def acquire(r: redis.Redis, name: str, ttl_ms: int = 10_000) -> str | None:
    token = str(uuid.uuid4())
    return token if r.set(name, token, nx=True, px=ttl_ms) else None   # atomic SET NX PX


RELEASE = """
if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end
"""


def release(r: redis.Redis, name: str, token: str) -> bool:
    return bool(r.eval(RELEASE, 1, name, token))    # only the owner can release
```

Each detail prevents a specific failure:

- `nx=True` sets the key only if it doesn't exist. Check and set are one atomic command, so two clients can't both win.
- `px=ttl_ms` lets the key expire. Without an expiry, a crashed holder would keep the lock for ever.
- The random **token** marks the owner. Suppose A's lock expires and B takes it. If A then called a plain `DEL`, it would delete B's lock. The script deletes the key only if it still contains A's token. (Redis 8.4 added a single command for this, `DELEX name IFEQ token`.)

**What remains broken.** The expiry can't know whether the holder is still working. A can pause for longer than the expiry, through a garbage collection, an overloaded machine or a slow network call, and then continue without noticing. This program plays that sequence, once without and once with a **fencing token**: a number that grows with every acquisition and is checked by the resource itself.

```python
from dataclasses import dataclass


@dataclass
class LockServer:
    """A lock with an expiry. Every successful acquire hands out a larger number."""

    expires_at: float = 0.0
    counter: int = 0

    def acquire(self, now: float, ttl: float) -> int | None:
        if now < self.expires_at:
            return None
        self.expires_at = now + ttl
        self.counter += 1
        return self.counter


@dataclass
class Account:
    """The protected resource. It remembers the largest token it has seen."""

    balance: int = 100
    highest_token: int = 0

    def write(self, balance: int, token: int, *, check_token: bool) -> str:
        if check_token and token < self.highest_token:
            return f"REJECTED token {token}, already saw {self.highest_token}"
        self.highest_token = max(self.highest_token, token)
        self.balance = balance
        return f"accepted, balance={balance}"


for check_token in (False, True):
    print(f"--- resource checks tokens: {check_token}")
    lock, account = LockServer(), Account()
    a = lock.acquire(now=0, ttl=10)
    seen_by_a = account.balance            # A reads 100, then pauses for 15 seconds
    b = lock.acquire(now=12, ttl=10)       # A's lock has expired, so B gets it
    assert a is not None and b is not None
    print("B:", account.write(account.balance - 30, b, check_token=check_token))
    print("A:", account.write(seen_by_a - 50, a, check_token=check_token))   # A wakes up at t=15
```

```text
--- resource checks tokens: False
B: accepted, balance=70
A: accepted, balance=50
--- resource checks tokens: True
B: accepted, balance=70
A: REJECTED token 1, already saw 2
```

In the first run B's payment of 30 is lost: the right balance after both is 20, not 50. In the second run the resource refuses the late write.

"Could A check before writing that it still has the lock?" No. The pause can come between the check and the write. Only the resource can decide, because it sees the writes in their real order.

> ⚠️ **The senior answer:** "A Redis lock with a TTL is fine for *efficiency*, to avoid duplicate work, but not for *correctness*. If the lock holder pauses for longer than the TTL, the lock expires, a second process takes it, and both now believe they hold it. For correctness you need a **fencing token**, a monotonically increasing number checked by the resource being protected, or you push the guarantee into the database with a unique constraint or `SELECT … FOR UPDATE`. In payments I'd rely on the database, not on a Redis lock."

*TTL* is "time to live", the expiry. If they mention **Redlock**: it takes the lock on a majority of several independent Redis servers. That helps when one server dies. It doesn't solve the paused holder, because it gives you no fencing token.

### 5.7 Redis or Valkey

In March 2024 Redis left its open BSD licence. The Linux Foundation then started **Valkey**, a fork of the last BSD version, 7.2. The large clouds offer it, often cheaper than Redis. Since version 8.0 (May 2025), Redis can again be used under an open-source licence, the AGPL. For the commands in this section except `DELEX`, the two behave the same. Newer features differ, so check them before you switch.

### 5.8 The section in one minute

> 🎯 **Rehearse:** "Redis runs commands on one thread, so each command is atomic and one slow command blocks everyone. For check-then-change I use a Lua script. Persistence is snapshots, which can lose minutes, or an append-only file, which loses about a second. Replication is asynchronous, so a failover can lose acknowledged writes. For a cache I set maxmemory and an LRU or LFU policy, because the default refuses writes when it's full. Pub/Sub stores nothing; Streams have consumer groups and acks. And I use Redis locks to avoid duplicate work, never as the only protection for money."

```quiz
Q: Why is a Redis lock with a TTL insufficient on its own to guarantee that only one process charges a card?
- [ ] Redis commands aren't atomic
- [x] A paused holder can outlive the TTL, so two processes may both believe they hold the lock; correctness needs fencing tokens or a database constraint
- [ ] SET NX doesn't work in Redis Cluster
- [ ] Locks are lost on every Redis restart
> Expiry-based locks can't know whether the holder is still working. A fencing token checked by the protected resource — or a unique constraint / row lock in the database — makes the guarantee hold even when a lock holder stalls.

Q: Your Redis cache returns "OOM command not allowed when used memory > 'maxmemory'". What's the likely configuration issue?
- [ ] AOF persistence is enabled
- [x] The eviction policy is noeviction (the default), so writes fail when memory is full
- [ ] The cluster has fewer than 16,384 slots
- [ ] Sentinel is not configured
> With noeviction Redis refuses writes at maxmemory. A cache usually wants allkeys-lru or allkeys-lfu so old keys are evicted instead.
```

---

## Self-check

1. Exchange vs queue vs binding — and what the default exchange does.
2. List five RabbitMQ mechanisms that together give reliable at-least-once delivery.
3. What does `task_acks_late` change, and what must be true of tasks once you enable it?
4. Why can a long Celery task on a Redis broker run twice at the same time?
5. Why use `transaction.on_commit` for Celery tasks, and what does it still not fix?
6. Narrow vs wide transformations; what marks a stage boundary?
7. Name four Spark optimisations and how you'd confirm each worked.
8. What's the Dataproc pattern for cheap, disposable clusters?
9. How do GCP Cloud Run functions differ from Lambda in concurrency, and why does it matter?
10. Redis Pub/Sub vs Streams — when each?
11. Why is a TTL-based Redis lock not enough for correctness, and what is a fencing token?
12. Rehearse the Guane story using Celery, Cloud Functions and PySpark in under two minutes.
13. A queue has many ready messages, and unacknowledged equals consumers × prefetch. What does that tell you?
14. A Celery task fails for the last time. Where does the message go?
15. What does Redis do when it reaches `maxmemory`, and why shouldn't a cache and a queue share one instance?

<details markdown="1">
<summary><strong>Answers</strong></summary>

**1.** The exchange receives a published message and routes it, but stores nothing. A queue stores messages until a consumer acks them. A binding is the rule that connects a queue to an exchange, usually with a key or a pattern. The default exchange (`""`) has every queue bound to it under the queue's own name, so publishing with `routing_key="tasks"` reaches the queue `tasks`.

**2.** Durable queues; persistent messages; publisher confirms; manual acks after processing; a dead-letter exchange so that poison messages don't block the rest. For the loss of a node, quorum queues. Prefetch isn't about loss, but it keeps the distribution fair.

**3.** It moves the ack from just before the task to just after it. A crash in the middle now causes a redelivery instead of a loss, so delivery is at-least-once. Every task must be idempotent. If only the child process can be killed, for example for using too much memory, you also need `task_reject_on_worker_lost`.

**4.** Redis can't notice that a worker died, so Celery uses a visibility timeout, one hour by default. With late acks, a task that runs longer isn't acked in time and is given to a second worker while the first is still working. Fix: a timeout longer than the longest task, shorter tasks, and idempotency in any case. With default early acks this doesn't happen to a running task, but it does to one waiting for a long `countdown`.

**5.** Inside the transaction the row isn't visible to others, so a fast worker finds nothing, and after a rollback the task would refer to a row that never existed. `on_commit` sends the message only after a successful commit. A crash between commit and sending still loses the task. The outbox pattern closes that gap, because the message is stored in the same transaction.

**6.** In a narrow transformation (`filter`, `select`) each output partition depends on one input partition, so no data moves. In a wide one (`groupBy`, most joins, `orderBy`) rows with the same key must come together from all partitions. That movement is a shuffle, and each shuffle is a stage boundary.

**7.** Broadcast join: the plan shows `BroadcastHashJoin` and no `Exchange` for the join. Skew handling: the maximum task time comes close to the median in the Spark UI. Partition pruning and pushdown: `PartitionFilters` and `PushedFilters` in the plan, and a smaller input size. Built-in functions instead of UDFs: no `BatchEvalPython` or `ArrowEvalPython` in the plan. In all cases, compare the total run time before and after.

**8.** One cluster per job: create it, submit the job, delete it, with `--max-idle` as a safety net. The data is in Cloud Storage, not on the cluster. Two normal workers plus spot machines as secondary workers. If you need no control over the cluster, use the serverless mode.

**9.** A Cloud Run function can be configured to serve many requests per instance at the same time, although the default is one. Standard Lambda gives each environment one event at a time. With concurrency, module-level variables are shared by requests that run in parallel. That's right for a connection pool and a bug for anything that belongs to one request.

**10.** Pub/Sub for signals that may be lost, when only connected clients matter: "invalidate your local cache", "refresh". Streams when a consumer that was offline must still get the message: they store entries and have consumer groups, acks and a list of pending entries.

**11.** The lock expires after a fixed time whether or not the holder has finished. A paused holder continues after a second process took the lock, and both write. A fencing token is a number that increases with each acquisition. The protected resource stores the highest one it has seen and rejects smaller ones. A database constraint or row lock gives the same protection with less machinery.

**12.** There's no model answer, because only you know the facts. Use this order and fill the blanks with things you remember: (a) the system in one sentence: "At Guane I worked on services that ____ for ____"; (b) the request path: FastAPI answers, Celery with RabbitMQ does the slow part, one example of a task: ____; (c) events: a Cloud Function started when ____ and did ____; (d) analytics: a PySpark job on Dataproc that computed ____ from about ____ of data; (e) one problem and what you did: ____; (f) what you'd do differently today, from §2.7, §3.9 and §4.5. Good: under two minutes, one concrete problem, and a clear line between what the system had and what you'd do now. Not good: a list of technologies, or a detail you can't explain at the next question.

**13.** Every consumer is holding as many messages as it may, so the consumers are the bottleneck, not the broker. They are slow or stuck. Look at the time per message and at what they wait for, often a database or an API without a timeout. Add consumers only if the dependency can take more load.

**14.** Nowhere. After `max_retries`, Celery marks the task as failed and acks the message. It doesn't use a dead-letter queue for this by itself. Record the failure yourself, for example in `on_failure`, and alert on it.

**15.** It follows the eviction policy. The default, `noeviction`, makes writes fail. An LRU or LFU policy deletes keys to make room. A cache wants deletion. A queue or a lock must never be deleted silently. One instance has one policy, so one of the two would be wrong.

</details>
