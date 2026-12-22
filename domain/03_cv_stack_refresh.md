# CV Stack Refresh: RabbitMQ, Celery, PySpark, GCP Functions, Redis

> **Why this chapter exists:** your CV lists Celery/RabbitMQ, GCP Cloud Functions, Dataproc/PySpark and Redis. The hub mentioned them in passing but never taught them. These are the oldest items on your CV, which makes them the ones you remember least — and an interviewer scanning for weak spots picks exactly those. Each section gives you the mental model, the failure modes interviewers probe, and one answer to rehearse.

---

## 1. RabbitMQ and the AMQP model

### The model

```
producer ──publish(routing_key)──▶ EXCHANGE ──binding──▶ QUEUE ──▶ consumer
                                       │                   ▲
                                       └──binding──▶ QUEUE ─┘
```

Producers never write to queues directly; they publish to an **exchange**, which routes copies to **queues** according to **bindings**.

| Exchange type | Routing rule | Use |
|---|---|---|
| **direct** | routing key = binding key | Work queues by task type |
| **fanout** | every bound queue gets a copy | Broadcast (pub/sub) |
| **topic** | pattern match: `*` one word, `#` zero or more (`payment.*.failed`) | Selective pub/sub |
| **headers** | match on message headers | Rare |
| **default** (`""`) | routing key = queue name | What `basic_publish(queue="tasks")` really does |

### Delivery guarantees — where the interview goes

| Mechanism | What it protects | Detail |
|---|---|---|
| **Consumer acks** | Message loss if a consumer dies | Manual ack after processing → **at-least-once**. Auto-ack → at-most-once |
| **Prefetch** (`basic.qos`) | One consumer hoarding messages | Max unacknowledged messages per consumer. Low prefetch = fairer distribution; high = throughput |
| **Publisher confirms** | Loss between producer and broker | Broker acks the publish once it's safely enqueued |
| **Durable queue + persistent message** | Loss on broker restart | Both are needed; one alone isn't enough |
| **Dead-letter exchange (DLX)** | Poison messages looping forever | Rejected/expired messages are rerouted to a DLX queue |
| **Quorum queues** | Loss on node failure | Replicated with Raft; the replacement for classic mirrored queues (removed in RabbitMQ 4.0) |

> 🎯 **Rehearse:** "RabbitMQ routes through exchanges, not straight into queues — direct for work queues, fanout for broadcast, topic for pattern-based pub/sub. For reliability you need all of it together: durable queues with persistent messages, publisher confirms so the producer knows the broker has the message, manual consumer acks after processing so a crash redelivers, a low prefetch so one slow consumer doesn't hoard work, and a dead-letter exchange so a poison message doesn't loop forever. And quorum queues if you need to survive a node loss. The result is at-least-once, so consumers have to be idempotent."

**RabbitMQ vs Kafka in one line:** RabbitMQ is a **smart broker** that routes and deletes messages once acked (work distribution); Kafka is a **replayable log** where consumers track offsets (event streams, replays, multiple independent consumers). See `week4_architecture/02_pubsub_messaging.md`.

---

## 2. Celery

### Architecture

```
web app ──task.delay(args)──▶ BROKER (RabbitMQ / Redis / SQS) ──▶ WORKERS ──▶ RESULT BACKEND (optional)
```

### The settings that decide correctness

| Setting | Default | What it means | When to change |
|---|---|---|---|
| `task_acks_late` | `False` | **Ack before running** → if the worker dies mid-task, the task is **lost** (at-most-once) | Set `True` for tasks that must run → at-least-once — **so the task must be idempotent** |
| `task_reject_on_worker_lost` | `False` | With late acks, re-queue the task if the worker process is killed | `True` alongside `acks_late`, carefully (a task that kills its worker will loop) |
| `worker_prefetch_multiplier` | `4` | Each worker process reserves 4 tasks ahead | **`1` for long tasks**, so short tasks aren't stuck behind a long one on a busy worker |
| `visibility_timeout` (Redis/SQS brokers) | 1 h (Redis) | Unacked tasks are redelivered after this | ⚠️ A task running longer than this is **delivered again while still running** — duplicates |
| `autoretry_for`, `retry_backoff`, `retry_jitter`, `max_retries` | — | Declarative retries with exponential backoff and jitter | Use instead of hand-written retry loops |
| `task_time_limit` / `task_soft_time_limit` | none | Kill / warn tasks that run too long | Always set them |

### The bugs interviewers ask about

**1. Enqueuing before the transaction commits.**

```python
# ❌ The worker may run before the row exists — or after the transaction rolled back
with transaction.atomic():
    order = Order.objects.create(...)
    send_receipt.delay(order.id)

# ✅ Enqueue only after commit (Django)
with transaction.atomic():
    order = Order.objects.create(...)
    transaction.on_commit(lambda: send_receipt.delay(order.id))
```

> This is the **dual-write problem** in miniature: the database and the broker are two systems. `on_commit` fixes the ordering, but a crash between commit and enqueue still loses the task — the full fix is the **outbox pattern** (the lab builds it).

**2. Passing objects instead of IDs.** Arguments are serialised; a pickled ORM object is stale by the time the task runs. Pass IDs and re-read.

**3. Two Celery beat schedulers.** Beat is a single scheduler; run two and every periodic task fires twice. Use exactly one (or a locking scheduler).

**4. Non-idempotent tasks with late acks.** Late acks + retries + visibility timeouts all produce duplicates by design. Make the task safe to run twice: idempotency key, unique constraint, or "check-and-set" state transitions.

> 🎯 **Rehearse (your Guane story):** "We used FastAPI for the request path and Celery with RabbitMQ for anything slow or retryable. The things I'd configure deliberately today are late acks — so a worker crash redelivers instead of losing the task — with idempotent tasks, because late acks mean at-least-once; prefetch multiplier of one for long tasks so they don't block short ones; retries with exponential backoff and jitter; time limits; and enqueueing on transaction commit, or better through an outbox, so the worker never sees a row that doesn't exist yet."

```quiz
Q: With Celery's default settings (task_acks_late = False), what happens if a worker process is killed in the middle of a task?
- [ ] The broker redelivers the task to another worker
- [x] The task is lost, because it was acknowledged when the worker received it
- [ ] The task is retried automatically with exponential backoff
- [ ] The task result is marked FAILURE and re-queued
> By default Celery acks on receipt, which gives at-most-once delivery: a crash mid-task loses it. acks_late moves the ack to after execution, giving at-least-once — and requiring idempotent tasks.

Q: A Celery task enqueued inside a Django transaction.atomic() block sometimes fails with "Order.DoesNotExist". Why?
- [ ] The result backend is out of sync
- [x] The worker can pick the task up before the transaction commits, so the row isn't visible yet
- [ ] Celery serialises arguments with pickle
- [ ] The prefetch multiplier is too high
> The broker and the database are separate systems. Use transaction.on_commit to enqueue only after commit — and an outbox if a crash between commit and enqueue must not lose the task.
```

---

## 3. Spark, PySpark and Dataproc

### The mental model

- A **driver** builds a plan; **executors** run tasks on **partitions** of the data.
- **Transformations are lazy** (`filter`, `select`, `join`, `groupBy`) — they build a logical plan. **Actions** (`count`, `collect`, `write`) trigger execution.
- The plan becomes a **DAG of stages**. **Stage boundaries are shuffles.**

| Transformation | Data movement | Cost |
|---|---|---|
| **Narrow** — `map`, `filter`, `select`, `withColumn` | Each output partition depends on one input partition | Cheap, pipelined in one stage |
| **Wide** — `groupBy`, `join`, `distinct`, `orderBy`, `repartition` | Data must be **shuffled** across the network | Expensive: disk, network, serialisation |

### The optimisations interviewers expect you to name

| Problem | Fix |
|---|---|
| Big table joined to a small table | **Broadcast join** — ship the small table to every executor, no shuffle (auto below `spark.sql.autoBroadcastJoinThreshold`, 10 MB by default; or `broadcast(df)`) |
| **Skew** — one key has most of the rows, one task runs forever | **Adaptive Query Execution** skew-join handling (AQE is on by default since Spark 3.2), or **salting** the hot key |
| Reading too much data | **Predicate pushdown** and **partition pruning** with columnar formats (Parquet) partitioned by a commonly filtered column (e.g. date) |
| Python UDFs are slow | Each row is serialised to a Python worker. Prefer **built-in functions**; if you need Python, use **pandas UDFs** (vectorised, Arrow-based) |
| Recomputing the same DataFrame | `cache()` / `persist()` — and `unpersist()` when done |
| Too many tiny output files | `coalesce(n)` before writing (avoids a shuffle) |
| Too few / unbalanced partitions | `repartition(n, col)` (shuffles) |

**Debugging:** `df.explain()` (look for `Exchange` = shuffle, `BroadcastHashJoin` vs `SortMergeJoin`) and the **Spark UI** (stage durations; one task much longer than the rest = skew).

### Dataproc

Google's managed Spark/Hadoop. Patterns worth knowing:

- **Ephemeral clusters per job** — create, run, delete; you pay only for the job. Persistent clusters only for interactive work.
- **Store data in Cloud Storage (GCS), not HDFS** — so clusters are disposable.
- **Preemptible / spot secondary workers** for cheap capacity — fine for retryable batch work, never for the driver.
- **Autoscaling policies**, and Dataproc Serverless for Spark if you don't want to manage clusters at all.

> 🎯 **Rehearse:** "Spark is lazy: transformations build a plan, actions run it, and the plan is cut into stages at every shuffle — so performance work is mostly about avoiding or shrinking shuffles. The usual wins: broadcast the small side of a join, fix skew with AQE or salting, read Parquet partitioned by the filter column so pruning skips most of the data, and replace Python UDFs with built-in or pandas UDFs. I'd confirm each with `explain()` and the Spark UI rather than guessing. On Dataproc I'd run ephemeral clusters per job with data in GCS and spot workers for the retryable parts."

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

Google renamed **Cloud Functions (2nd gen) to "Cloud Run functions"** in 2024 — they run on Cloud Run with **Eventarc** delivering events. The concepts are what matter:

| Aspect | Detail |
|---|---|
| **Triggers** | HTTP, Pub/Sub, Cloud Storage, Firestore, and other Eventarc sources |
| **Delivery** | Event-triggered functions are **at-least-once** → handlers must be idempotent |
| **Retries** | Event functions can be configured to retry on failure; without it, a failed event is dropped. With it, a permanently failing event retries until the retry window ends — so pair it with a dead-letter topic |
| **Concurrency** | 2nd gen can serve many concurrent requests per instance (unlike 1st gen / classic Lambda's one-per-instance), which changes connection-pool and global-state assumptions |
| **Cold starts** | Mitigate with **minimum instances**, small dependencies, lazy imports |

**Comparison with AWS Lambda — the interview version:** both are event-driven, at-least-once, scale to zero, and punish non-idempotent handlers. The practical differences: Cloud Run functions can handle concurrent requests per instance (so in-process state is shared between requests); Lambda processes one event per execution environment at a time. And the event plumbing differs: Eventarc/Pub/Sub on GCP vs. EventBridge/SQS/SNS on AWS.

### Google Cloud Pub/Sub

- **At-least-once** by default; messages redelivered if not acked within the **ack deadline**.
- **Ordering keys** guarantee order per key (at some throughput cost).
- **Dead-letter topics** after N delivery attempts.
- An **exactly-once delivery** option exists for pull subscriptions in a region — but like Kafka's, it's scoped; your side effects still need idempotency.

> 🎯 **Rehearse (your Guane story):** "We used Cloud Functions triggered by storage and Pub/Sub events for data processing. The design rules are the same as Lambda: assume at-least-once and make the handler idempotent, configure retries deliberately and pair them with a dead-letter topic so a poison event doesn't retry forever, and keep functions small to manage cold starts. The GCP-specific point is that second-generation functions run on Cloud Run and can take concurrent requests per instance, so module-level state is shared — fine for a connection pool, dangerous for anything request-specific."

---

## 5. Redis — the deeper refresh

Redis appears all over the hub as a cache; interviews about Redis go further.

| Topic | Know this |
|---|---|
| **Data types** | Strings, hashes, lists, sets, **sorted sets** (leaderboards, rate-limit windows, delayed jobs), **streams**, bitmaps, HyperLogLog |
| **Execution model** | Commands execute on a **single thread** (I/O threading since 6.0 only parallelises network reads/writes) — every command is atomic; one slow command (`KEYS *`, a huge `SMEMBERS`) blocks everyone |
| **Atomicity** | Single commands are atomic; `MULTI/EXEC` queues commands (**no rollback** on error); **Lua scripts** run atomically — the right tool for check-and-set logic like rate limiters |
| **Persistence** | **RDB** snapshots (compact, can lose minutes) · **AOF** append-only log (`everysec` = up to ~1 s loss) · both combined |
| **Eviction** | Default `noeviction` (writes fail when full). Caches usually want `allkeys-lru` or `allkeys-lfu` |
| **Replication & HA** | Asynchronous replication — **acknowledged writes can be lost on failover**. **Sentinel** = failover for one primary; **Cluster** = sharding across 16,384 hash slots |
| **Pub/Sub vs Streams** | Pub/Sub is fire-and-forget (no subscriber, message gone). **Streams** persist with consumer groups, acks (`XACK`) and a pending-entries list — a lightweight log |
| **Licensing** | In 2024 Redis moved away from its BSD licence; the Linux Foundation fork **Valkey** followed and is now offered by major clouds alongside Redis |

### Distributed locks — the classic deep question

```python
import uuid

def acquire(r, name, ttl_ms=10_000):
    token = str(uuid.uuid4())
    return token if r.set(name, token, nx=True, px=ttl_ms) else None   # atomic SET NX PX

RELEASE = """
if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end
"""
def release(r, name, token):
    return r.eval(RELEASE, 1, name, token)    # only the owner can release
```

> ⚠️ **The senior answer:** "A Redis lock with a TTL is fine for *efficiency* — avoiding duplicate work — but not for *correctness*. If the lock holder pauses for longer than the TTL (a GC pause, a slow network), the lock expires, a second process takes it, and both now believe they hold it. For correctness you need a **fencing token** — a monotonically increasing number checked by the resource being protected — or you push the guarantee into the database with a unique constraint or `SELECT … FOR UPDATE`. In payments I'd rely on the database, not on a Redis lock."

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
