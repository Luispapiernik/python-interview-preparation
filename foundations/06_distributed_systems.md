# Foundations 6 — Distributed Systems: The Honest Fundamentals

> Week 1's CAP, Week 4's delivery guarantees, and Week 7's design drills all stand on a small set of impossibility facts and coping patterns. This chapter derives them in order, so that "at-least-once + idempotency" stops being a slogan and becomes the only conclusion left standing. Foundations 3 (IP's failure list) is assumed.
>
> **The mental model to keep in view:** a distributed application is a set of independent processes that learn about one another only through messages. A process can act only on what it has received, and the network can't always tell it whether a message was delayed, lost or duplicated, or whether the other side has stopped. Everything here is about containing that uncertainty.
>
> **How to study it.** §1–§2 (why it's hard; time) in one sitting, §3–§4 (replication, consistency, consensus) in a second, §5 (the patterns) and the labs in a third. For each mechanism ask: *which fact about distributed computation makes this necessary?*

## 1. What makes a system "distributed," and why that's a problem

### 1.1 The definition, and the three absences

A **distributed system** is a set of independent computing processes, usually running on different machines, that cooperate by exchanging messages to provide a service or maintain shared logical state.

Examples include:

- A Django API running on several application servers, all connected to one database.
- A payment service calling an external payment provider.
- A database that replicates writes to multiple nodes.
- A message broker delivering events to independent consumers.
- A browser, API, worker, database, cache, and object-storage service collaborating to complete one user action.
- A cluster of nodes maintaining one logical key-value store.

A system does not need to have hundreds of machines to have distributed-systems problems. A single API server calling a third-party HTTP service already crosses a boundary where the other side can fail independently and communication can be uncertain.

#### The three absences

The classic mental model identifies three properties that distinguish distributed computation from ordinary code executing inside one process:

1. **No shared memory.** Components cannot directly inspect or mutate one another's memory. They communicate through messages, network calls, queues, files, or another explicit boundary.
2. **No globally shared clock.** Each machine has its own clock. There is no universally authoritative clock that every process can read to determine the exact global order of events.
3. **Independent failure.** One component can fail while others continue. A database can be unreachable while the API process remains alive; a worker can crash while the broker remains healthy; a network path can fail while both endpoints are running.

Each absence breaks an assumption that local programming often lets us make implicitly.

| Local-programming assumption | Distributed reality | Consequence |
|---|---|---|
| I can read another component's state directly. | I only know what a message tells me. | Messages can be delayed, lost, duplicated, or reordered. |
| The current time gives a reliable global order. | Clocks drift and can be corrected. | Timestamps do not establish causality. |
| A failed operation tells me whether it happened. | A timeout may hide a completed operation or a dead peer. | Retrying can duplicate effects. |
| A function call either returns or raises in one execution context. | A request may execute remotely even if its response never arrives. | The caller and callee can disagree about the outcome. |

The last row is especially important. Consider this sequence:

1. Your API sends `POST /charges` to a payment provider.
2. The provider receives the request and charges the customer.
3. The provider sends a response.
4. The response is lost, or the network connection breaks before your API receives it.
5. Your API sees a timeout.

What does the API know? Only that it did not receive a response before its deadline. It does **not** know whether the provider never received the request, received it but did not process it, processed it and failed before responding, or processed it and sent a response that was lost.

This is the central difference between a local exception and a distributed failure: **the caller may not know whether the remote side performed the operation.**

#### Partial failure: the defining difficulty

In a single process, a fatal process failure usually stops the whole computation. In a distributed system, failures are partial:

- The API is healthy, but the database is unavailable.
- The database is healthy, but one API instance cannot reach it.
- A worker is alive but cannot reach the broker.
- The broker accepts messages, but one consumer is stuck.
- One region is isolated from another while both regions continue serving local requests.

The system may be neither fully alive nor fully dead. It may be in a degraded state where some operations work and others do not.

This means a health check that says `process is running` is not the same as `the service can successfully perform its job`. Production systems need to distinguish process health, dependency health, readiness to receive traffic, and the health of individual capabilities.

#### A timeout is not a diagnosis

Suppose process A sends a message to process B and waits. A timeout occurs. From A's point of view, these situations can be observationally equivalent:

- B crashed before receiving the message.
- B received the message but crashed before processing it.
- B processed it but crashed before replying.
- B replied, but the response was lost.
- B is healthy but delayed by CPU pressure, garbage collection, a queue, a network problem, or overload.

A cannot reliably distinguish these cases using only the timeout.

This is sometimes summarized as **a slow node and a failed node are indistinguishable to an observer in a fully asynchronous system**. The phrase does not mean operators can never make useful judgments. It means no finite wait gives mathematical certainty when message delay has no known upper bound.

In practice, systems use timeouts and failure detectors that make *suspicions* based on observed behavior. A timeout says, "I am no longer willing to wait," not, "I have proved the remote process is dead."

#### Synchronous and asynchronous timing assumptions

These terms have precise meanings in distributed-systems theory and should not be confused with `async def` in Python.

- In a **synchronous model**, the system assumes known upper bounds on processing time, message delay, and (often) clock drift.
- In an **asynchronous model**, there is no known upper bound on message delivery or process execution time.
- In a **partially synchronous model**, useful bounds hold eventually or under certain operating conditions, but may not hold at every moment.

Real networks are not perfectly synchronous. They can be extremely slow relative to an application's deadline, and congestion or failures can make delay unpredictable. Many practical consensus protocols are designed around partial synchrony: they preserve safety despite delay, while making progress once the system is sufficiently well behaved.

Do not confuse distributed asynchrony with Python's asynchronous programming model. Python `asyncio` is a concurrency mechanism inside a program. A distributed protocol can be synchronous or asynchronous in the theoretical sense regardless of whether its client uses `asyncio`, threads, or blocking sockets.

### 1.2 The impossibility results: what they actually say

Impossibility results are not academic decorations. They establish boundaries that architecture must respect. They tell us which guarantees cannot all be obtained under a given model.

#### The Two Generals problem and common knowledge

Imagine two generals who need to coordinate an attack. They are separated and can communicate only through messengers. The messengers may be captured, so messages can be lost. Both generals need certainty that the other has received the plan before acting.

General A sends: "Attack at dawn."

B receives it and sends an acknowledgment: "I received the plan."

But now B does not know whether that acknowledgment arrived — if it was lost, A won't attack, and B would attack alone. A can acknowledge the acknowledgment, but then A does not know whether *that* message arrived. The process can continue indefinitely.

The issue is not that they cannot exchange useful information. They can. The issue is that over an unreliable channel they cannot establish **common knowledge** with finite certainty: A knows that B knows; B knows that A knows that B knows; and so on without end.

The last acknowledgment can always be lost. Therefore no finite exchange establishes the required certainty that both parties know the other knows that both will act.

##### What this does and does not prove

The Two Generals problem is a useful intuition for why communication cannot create absolute certainty over an unreliable channel. It is not, by itself, a complete formal proof of every claim about message delivery in every real-world system. The practical engineering lesson is narrower and extremely important:

**A sender cannot infer from a missing acknowledgment that the receiver did not perform the operation.**

This creates the fundamental retry dilemma:

- If the sender does not retry, an operation may be lost when the first request never arrived.
- If the sender retries after uncertainty, the receiver may perform the operation more than once.

The same ambiguity appears in HTTP requests, message queues, payment APIs, webhooks, background jobs, and RPC frameworks.

#### Delivery semantics: at-most-once and at-least-once

A delivery guarantee describes how a messaging system handles attempts to deliver a message. It does not automatically describe how many times the business operation takes effect.

**At-most-once delivery** means the system will not deliver the same message more than once, but a message may be lost. It favors avoiding duplicates over avoiding loss.

**At-least-once delivery** means the system retries until delivery is acknowledged according to its protocol. The message should not be silently lost under the assumptions of that protocol, but duplicates are possible.

| Semantics | Duplicate delivery? | Message loss possible? | Typical consequence |
|---|---:|---:|---|
| At-most-once | No, by contract | Yes | Consumer may never see an operation. |
| At-least-once | Yes | Not under the stated retry/acknowledgment assumptions | Consumer must tolerate duplicates. |
| Exactly-once delivery | Claims one delivery | Requires carefully scoped guarantees and assumptions | Often misleading if scope is not stated. |

A message broker may offer an exactly-once feature within a particular transaction boundary or processing model. That does not magically guarantee exactly-once effects in an unrelated database, payment provider, email service, or external API. Always ask: **exactly once, where, and across which atomic boundary?**

#### Delivery is not processing, and processing is not effect

It helps to separate three stages:

1. **Delivery:** the consumer receives the message.
2. **Processing:** the consumer executes its handler.
3. **Effect:** the intended business-state change occurs.

A broker can redeliver a message even if the consumer already completed its database transaction but crashed before acknowledging the broker. The message was delivered and processed, and the effect may have committed, but the broker did not observe the acknowledgment.

Conversely, a consumer can receive a message and crash before doing anything. Acknowledging too early can lose the operation; acknowledging too late can cause a duplicate attempt.

The reliable design target is usually not exactly-once delivery. It is:

> **At-least-once attempts, with an exactly-once business effect inside a well-defined transactional boundary.**

#### Idempotency: make repetition safe

An operation is **idempotent** if performing it multiple times has the same intended effect as performing it once.

Mathematically, for an operation `f` over state `x`:

`f(f(x)) = f(x)`

Examples:

- `SET account_status = 'suspended'` is naturally idempotent when repeated.
- `DELETE /resource/123` can be designed to be idempotent: after the first deletion, repeating the request leaves the resource deleted.
- `balance = 100` is idempotent as a state assignment.
- `balance += 100` is not idempotent: repeating it changes the balance again.
- `send_email()` is not naturally idempotent: each call may send another email.

Idempotency is not the same as "the code does not crash" or "the endpoint uses POST." It is a property of the externally observable effect.

##### Idempotency keys

For operations that are not naturally idempotent, the caller supplies a stable identifier for the logical operation, commonly called an **idempotency key**.

Example:

```http
POST /payments
Idempotency-Key: 9d9f0a2e-...
Content-Type: application/json

{"account_id": "A123", "amount": "49.00", "currency": "USD"}
```

If the caller retries the same logical payment, it must reuse the same key. A new key means a new logical operation.

The receiver stores the key and the result. When it sees the same key again, it returns the previously recorded outcome instead of repeating the side effect.

A robust record often includes:

- The idempotency key, unique within the relevant scope.
- A hash or canonical representation of the request parameters.
- The operation status (`in_progress`, `succeeded`, `failed`, or a carefully designed state machine).
- The resulting resource ID or response data.
- Timestamps and retention metadata.

Why store a request fingerprint? Because a client must not reuse one key for two different logical requests. If key `K` first means "charge $49" and later means "charge $490," returning the first response without detecting the mismatch is dangerous. The server should reject reuse of the same key with a different request payload.

##### The atomicity requirement

The idempotency record and the business effect must be committed atomically whenever they live in the same database.

A simplified relational design:

```sql
CREATE TABLE idempotency_records (
    scope              TEXT NOT NULL,
    idempotency_key    TEXT NOT NULL,
    request_hash       TEXT NOT NULL,
    status             TEXT NOT NULL,
    response_json      JSONB,
    resource_id        UUID,
    created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (scope, idempotency_key)
);
```

Within one database transaction, the handler should:

1. Attempt to claim the key using the unique constraint.
2. If the key already exists, compare the request hash and return or report the recorded state.
3. If this request owns the key, perform the business mutation.
4. Store the final result.
5. Commit both together.

The unique constraint is essential. A check-then-insert sequence without a uniqueness guarantee can race:

- Request A checks: key does not exist.
- Request B checks: key does not exist.
- Both proceed and perform the effect.

A database uniqueness constraint turns the claim into a concurrency-safe operation.

##### What if the side effect is external?

The hard case is when the business effect occurs in another system. Your database transaction cannot atomically commit both a local idempotency row and a remote provider's charge.

There are several strategies:

- Pass the same idempotency key to the external provider if it supports one.
- Use a durable local operation state machine and reconcile uncertain outcomes with the provider.
- Use a transactional outbox for the local intent, then a worker that retries delivery with a stable operation ID.
- Query the provider using a stable merchant reference before attempting a potentially duplicate action.
- Design compensating actions for effects that cannot be made idempotent.

An idempotency key is not magic. It works only if the receiver stores and enforces it correctly, the key's scope is clear, and the record outlives the possible retry window.

#### Exactly-once effect: a scoped engineering construction

A common construction is:

**At-least-once delivery + stable operation ID + receiver-side deduplication + atomic commit of deduplication record and business effect.**

For example, a consumer receives `InvoicePaid(event_id=E123)`:

```sql
BEGIN;

INSERT INTO processed_events (event_id, processed_at)
VALUES ('E123', now())
ON CONFLICT (event_id) DO NOTHING
RETURNING event_id;

-- One row back  → this transaction claimed the event: run the UPDATE.
-- No row back   → already applied before: skip the UPDATE, just COMMIT.

UPDATE invoices
SET status = 'paid'
WHERE id = 'INV-9';

COMMIT;
```

The `RETURNING` clause is what tells the application whether it claimed the event; the update runs only if it did. Both actions must be in the same transaction. If the transaction rolls back, neither the deduplication record nor the business mutation survives. If it commits and the worker crashes before acknowledging the broker, the broker may redeliver, but the duplicate is suppressed.

This gives an exactly-once *effect within that database transaction*, under the assumptions that the event ID is stable and unique and that all relevant effects are inside the same atomic boundary.

It does **not** make a later email, remote payment, or call to another database exactly once. That requires another idempotency boundary or a larger protocol.

#### FLP: deterministic consensus cannot always guarantee termination

The **FLP impossibility result** (Fischer, Lynch, and Paterson) states, in simplified terms, that in a fully asynchronous message-passing system, no deterministic consensus protocol can guarantee termination if even one process may crash.

Consensus means processes must agree on one value while satisfying properties such as:

- **Agreement:** no two correct processes decide different values.
- **Validity:** the decided value must be valid according to the protocol's rules.
- **Termination:** every correct process eventually decides.

FLP does not say consensus is useless or that real clusters cannot reach agreement. It says that under the fully asynchronous model, an algorithm cannot guarantee all of the desired properties in every possible execution with a crash failure.

The subtlety is the distinction between **safety** and **liveness**:

- Safety: nothing bad happens, such as two leaders committing conflicting decisions.
- Liveness: something good eventually happens, such as the cluster making progress.

A safe protocol can refuse to decide while uncertainty remains. But if it must always make progress in an asynchronous system, an adversarially delayed message can make it choose incorrectly. FLP exposes this tension.

Real systems make progress by adding assumptions or mechanisms:

- **Timeouts and failure suspicion:** useful in practice, but not proof of death.
- **Partial synchrony:** assume message delays eventually become bounded enough for progress.
- **Randomization:** probabilistic techniques can avoid certain deterministic deadlocks.
- **Quorums and protocol rules:** preserve safety despite a minority of failures.

The practical lesson is not "consensus is impossible." It is:

> A consensus protocol must be explicit about its failure model, and during sufficiently bad communication conditions it may preserve safety by sacrificing progress.

### 1.3 The section in one minute

> 📌 This is the compressed version — the form you will use in an interview. Every phrase in it was explained above; if one doesn't unpack for you, go back to it.

A **distributed system** is components on multiple machines cooperating by **message passing** — with **no shared memory, no shared clock, and independent failures**. Each absence breaks an assumption single-machine programming silently relies on:

1. **No shared memory** → all knowledge travels in messages, which (Foundations 3) can be lost, duplicated, reordered, delayed.
2. **No shared clock** → "at the same time" is undefined; timestamps from different machines aren't comparable at fine grain.
3. **Independent failures** → parts die while others continue — and, critically, **a dead node and a slow network are indistinguishable from the outside**. A timeout tells you *something* is wrong, never *what*.

That third point is the generator of most of this chapter. Formally: in an **asynchronous** system (no bound on message delay), you cannot build a perfect failure detector — and the **FLP result** shows no deterministic consensus protocol can *guarantee to terminate* if even one process may crash. Practice escapes with timeouts, randomness, and majority votes; the impossibilities tell you what *must* be traded, not that nothing works.

**The Two Generals problem** — the second load-bearing impossibility: two parties communicating over a lossy channel can never reach *certain* agreement that both will act, because the last acknowledgment can always be lost, regresing infinitely. Consequence for a sender: a missing acknowledgment never proves the operation didn't happen, so **exactly-once *delivery* can't be assumed**. Any sender must retry-on-doubt (introducing duplicates) or not (risking loss). The entire delivery-semantics menu — at-most-once, at-least-once — is just choosing which; and **exactly-once *effect*** is engineered on top: at-least-once delivery + duplicate suppression at the receiver via an **idempotency key** stored transactionally with the side effect. Week 4 B3, the tooling track's MQTT QoS and gRPC deadlines, and your Bold webhooks are this one paragraph, four times.

---

## 2. Time and order

### 2.1 Why physical clocks do not give global order

Every machine has a clock, but those clocks are imperfect measurements of physical time.

#### Clock drift and clock skew

A physical clock is driven by an oscillator. Oscillators run slightly faster or slower than the ideal rate, so clocks drift. If two machines start synchronized, their clocks can diverge over time.

**Clock skew** is the difference between clocks at a particular moment. **Clock drift** is the rate at which that difference changes.

Time synchronization protocols such as NTP reduce skew, but they do not create a perfect shared clock. Network delay makes it difficult to know exactly how far the local clock is from a reference. Synchronization quality varies with network conditions, host load, virtualization, and configuration.

Clock correction can also affect the clock's behavior:

- A clock may be **slewed**, gradually adjusting its rate.
- A clock may be **stepped**, changing its displayed time abruptly.
- Depending on the implementation and configuration, a wall clock can move backward.

Therefore, comparing timestamps from different machines at millisecond resolution and treating the result as exact global order is unsafe.

#### Wall clocks vs monotonic clocks

Two kinds of clock serve different purposes:

- A **wall clock** answers, approximately, "What calendar time is it?" It is useful for logs, audit timestamps, and human-facing dates.
- A **monotonic clock** measures elapsed time and is designed not to move backward. It is useful for timeouts, durations, and measuring latency.

In Python:

```python
import time

started = time.monotonic()
sum(range(1_000_000))            # the operation being measured
elapsed_seconds = time.monotonic() - started

wall_time = time.time()  # Unix timestamp; useful for approximate event time
```

Use a monotonic clock to decide whether a deadline has expired. Do not calculate a timeout by subtracting two wall-clock readings if clock adjustments could occur.

Even monotonic clocks on different machines are not directly comparable as a global timeline. Their strength is local elapsed-time measurement.

#### Why timestamps cannot prove causality

Imagine two services:

- Service A records an event at `10:00:00.120`.
- Service B records another event at `10:00:00.110`.

Can we conclude B's event happened first? No. If B's clock runs 30 milliseconds *behind* A's, B's event really happened at `10:00:00.140` on A's clock — after A's. The stamps can't tell you, because each one came from a different clock.

Even perfectly synchronized clocks would not solve the deeper issue: two events may be concurrent, meaning neither caused or observed the other. There may be no meaningful answer to "which happened first?"

Distributed systems need a way to represent **causal order**, not merely physical timestamps.

### 2.2 Happened-before: the foundation of logical time

Leslie Lamport introduced the **happened-before** relation to reason about event order in distributed systems.

Write `a → b` to mean event `a` happened before event `b` in the causal sense. The relation is defined by three rules:

1. **Program order:** If two events occur in the same process and event `a` occurs before event `b`, then `a → b`.
2. **Message order:** If event `a` sends a message and event `b` receives that message, then `a → b`.
3. **Transitivity:** If `a → b` and `b → c`, then `a → c`.

If neither `a → b` nor `b → a`, the events are **concurrent**.

#### A concrete example

Suppose an order service emits an `OrderCreated` event. A billing service receives it and creates an invoice. A notification service independently sends a welcome notification after reading the order.

The send of `OrderCreated` causally precedes its receipt by billing. The receipt precedes the invoice creation in billing's process. Therefore the event send causally precedes the invoice creation.

But if notification and billing process the event independently, the notification send and invoice creation may be concurrent. Unless one service's action influences the other, there is no causal basis for declaring one globally earlier.

A diagram makes this clearer:

```text
Order service:       create order ---- send event ----------------
                                      \
                                       \ message
                                        \
Billing service:                         receive ---- create invoice

Notification service:                   receive ---- send notification
```

The event send precedes both receives. Within each consumer, receive precedes its local action. But the invoice creation and notification send are not necessarily ordered relative to each other.

#### Concurrency is not a bug

Concurrent events are normal. The goal is not to force every event into a universal order. The goal is to know when order matters and preserve the necessary relationships.

For example:

- Two users editing different documents can proceed independently.
- Two commands changing the same bank account balance may need serialization.
- A comment may be created concurrently with a like; the application may not care which came first.
- Two updates to the same inventory count may require conflict detection or atomic updates.

The domain determines which concurrent operations are safe and which need coordination.

### 2.3 Lamport clocks and vector clocks

#### Lamport logical clocks

A Lamport clock gives each process a counter. It does not measure seconds. It creates timestamps that respect causal order.

Each process follows these rules:

1. Increment its local counter before each local event.
2. Attach the current counter to every outgoing message.
3. When receiving a message with timestamp `t`, set the local counter to `max(local, t) + 1` before recording the receive event.

Example:

```python
class LamportClock:
    def __init__(self):
        self.value = 0

    def local_event(self):
        self.value += 1
        return self.value

    def send_timestamp(self):
        return self.local_event()

    def receive(self, remote_timestamp: int):
        self.value = max(self.value, remote_timestamp) + 1
        return self.value
```

The important property is:

`a → b` implies `L(a) < L(b)`.

The converse is not guaranteed. If `L(a) < L(b)`, we cannot conclude that `a` caused `b`. Two concurrent events can receive different Lamport timestamps because counters happen to differ.

If an application needs a deterministic total ordering, it can compare `(lamport_timestamp, process_id)` as a tie-breaker. That creates a consistent arbitrary order, not proof of causality.

**Use Lamport clocks when:** you need an ordering consistent with causality, such as deterministic ordering of events or reasoning about distributed logs, and do not need to identify concurrency precisely.

#### Vector clocks

A vector clock tracks one logical counter per process (or per tracked participant). For three processes, a vector might look like `[2, 1, 0]`.

Each process:

- Increments its own component for a local event.
- Sends its vector with a message.
- On receipt, takes the component-wise maximum of its local vector and the received vector, then increments its own component.

To compare vectors A and B:

- A happened before B if every component of A is less than or equal to the corresponding component of B, and at least one component is strictly smaller.
- B happened before A under the symmetric condition.
- If neither vector dominates the other, the events are concurrent.

Example:

- A = `[2, 1, 0]`
- B = `[2, 2, 0]`

A is before B because no component decreases and one increases.

But:

- C = `[3, 1, 0]`
- D = `[2, 2, 0]`

Neither dominates the other. One reflects more events from process 1; the other reflects more events from process 2. They are concurrent according to the vector-clock relation.

**Use vector clocks when:** you need to detect concurrent updates and preserve enough causal metadata to resolve them. They are conceptually associated with Dynamo-style distributed data stores and versioning systems.

Vector clocks have costs: metadata grows with the number of tracked participants, membership changes complicate the representation, and production systems often use variants such as dotted version vectors or bounded causal metadata.

#### Comparison

| Mechanism | What it tells you | What it cannot tell you |
|---|---|---|
| Wall-clock timestamp | Approximate physical time | Reliable global causal order |
| Monotonic clock | Local elapsed duration | Comparable global time across machines |
| Lamport clock | An order consistent with happened-before | Whether two events are concurrent |
| Vector clock | Causal order and concurrency | A universal physical-time ordering |

#### Last-write-wins and its hidden assumption

A common conflict policy is **last-write-wins (LWW)**: keep the value with the greatest timestamp.

This is simple and can be a reasonable product decision. But it silently assumes that timestamp comparison is an acceptable proxy for choosing a winner. If two users update the same record concurrently, a clock skew can cause the logically older write to win. Even if timestamps are perfect, LWW intentionally discards one concurrent update.

The important question is not "is LWW correct?" It is:

**Is discarding one concurrent update an acceptable business rule for this data?**

For a low-stakes presence indicator, perhaps. For bank balances, inventory, or contractual records, probably not without stronger safeguards.

#### Why systems usually promise local ordering

A global total order requires coordination. If every event across the whole platform must wait for one global sequencer or one consensus decision, that sequencer becomes a throughput and availability constraint.

Many systems instead provide ordering within a key, partition, or entity:

- Events for `payment_id=123` are processed in order.
- Events for one Kafka partition are ordered by offset.
- A database serializes conflicting updates to one row or key.
- A queue partition is selected by aggregate ID.

This is often exactly what the domain needs. A payment's state transitions must be ordered relative to that payment, but unrelated payments can proceed in parallel.

A useful design question is:

> What is the smallest scope in which operations must be ordered to preserve the business invariant?

That scope is often the aggregate ID, account ID, order ID, or another stable partition key.

### 2.4 The section in one minute

> 📌 This is the compressed version — the form you will use in an interview. Every phrase in it was explained above; if one doesn't unpack for you, go back to it.

Wall clocks (**physical clocks**) drift, and NTP corrections make them *jump — backwards included*; comparing timestamps across machines at millisecond grain is fiction. What replaces them is *logical* time:

- **Happened-before** (Lamport's relation, the honest primitive): a → b if a precedes b in one process, or a is a send and b its receive, or transitively. Events unrelated by → are **concurrent** — neither is "first," and no clock fix will change that; it's an ontological fact about distributed events.
- **Lamport clocks**: each process counts events; messages carry the count; receivers take max(local, received)+1. Gives a total order *consistent with* happened-before — enough for "process in some agreed order."
- **Vector clocks**: one counter per node; comparison reveals *whether* two events are ordered or concurrent — the tool for conflict *detection* (Dynamo-style stores use them to spot concurrent writes needing resolution).

Design consequences you'll reuse: last-write-wins by timestamp silently drops concurrent updates (know that you're accepting it); ordering guarantees in real systems are **per-key/per-partition**, not global (Week 4 B5 — global order = one serialization point = no scale); and "the event with the later timestamp happened later" is only true within one process.

---

## 3. Replication: copies and their price

### 3.1 Why replicate data?

**Replication** means maintaining multiple copies of data on different nodes.

We replicate for several reasons:

1. **Durability and fault tolerance:** a node can fail without losing the only copy.
2. **Availability:** another node may serve requests when one is unavailable.
3. **Read scalability:** many replicas can serve read traffic.
4. **Geographic latency:** users can read from a nearby region.
5. **Maintenance and recovery:** replicas can support failover, backups, and rolling upgrades.

But replication creates a new problem: the copies can disagree.

If a user changes an account's email address on one node, when will the other nodes observe the change? What happens if two nodes accept conflicting writes? Which copy is authoritative after a failure?

Replication trades a single-copy simplicity for a coordination problem.

### 3.2 Single-leader replication

In a **single-leader** (primary/replica) architecture, one node accepts writes. It records them in its local durable log and streams the changes to followers.

A relational database commonly uses a write-ahead log (WAL) or an equivalent replication log. The leader records changes in a sequence; followers receive and replay them.

```text
                 writes
Application --------------> Leader
                              |
                              | replication stream
                    +---------+---------+
                    |                   |
                    v                   v
                Follower A          Follower B
                    |                   |
                 reads               reads
```

The leader gives the system a clear place to serialize writes. Followers can serve reads, depending on the consistency contract.

#### Synchronous replication

With synchronous replication, the leader waits for acknowledgment from one or more followers before reporting a write as committed (the exact acknowledgment rule depends on the database).

Benefits:

- Acknowledged writes are present on the required replicas.
- Failover can avoid losing those acknowledged writes, assuming the failover protocol respects the replication guarantee.

Costs:

- Write latency includes network round trips.
- A slow or unavailable required follower can block writes.
- Availability becomes coupled to the required replica set.

Synchronous does not necessarily mean every replica must acknowledge. Some systems wait for a configured quorum or a designated synchronous standby.

#### Asynchronous replication

With asynchronous replication, the leader acknowledges a write before followers have necessarily received it.

Benefits:

- Lower write latency.
- A slow follower is less likely to block the leader.
- The system can often continue accepting writes while replicas catch up.

Costs:

- Followers can be stale.
- A read from a follower may not include a recent write.
- If the leader fails before a recent write reaches the promoted replica, that write may be lost during failover.

This is the source of **replication lag**. Lag may be measured in bytes, log sequence numbers, or elapsed time, depending on the system.

#### Failover is harder than copying data

A production failover process must answer at least three questions:

1. **Failure detection:** Is the leader unavailable, or merely slow/unreachable from this observer?
2. **Leader election:** Which replica is allowed to become the new leader?
3. **Old-leader fencing:** How do we prevent the old leader from returning and accepting writes as if it were still authoritative?

The third problem is split-brain.

#### Split-brain

**Split-brain** occurs when two nodes both believe they are the legitimate leader and both accept writes for the same logical data.

For example:

- The current leader becomes isolated from the cluster but remains alive.
- The other nodes cannot reach it and elect a new leader.
- The old leader still accepts writes from clients that can reach it.
- The new leader also accepts writes.

Now two histories are being created. Reconciling them may be impossible without losing or merging business data.

Preventing split-brain requires more than a health check. Common tools include:

- **Quorum-based election:** a leader must be selected by a majority under the protocol's membership and term rules.
- **Fencing:** an old leader is prevented from performing writes after a newer leader has taken over.
- **Epochs/terms/generations:** every leadership period has a monotonically increasing identifier, and resources reject stale leaders.
- **STONITH ("shoot the other node in the head")** in some cluster designs: forcibly power off or isolate a node believed to be acting as an obsolete leader.

Quorums prevent two disjoint majorities from both winning when membership is stable and the protocol is correctly designed. Fencing protects the resource from stale actors that may still be alive.

### 3.3 Multi-leader and leaderless replication

#### Multi-leader replication

In a multi-leader design, more than one node or region can accept writes. This can improve geographic write availability and reduce latency for local users.

The price is that two leaders can accept concurrent writes to the same logical record. The system needs conflict detection and resolution.

Possible strategies include:

- **Last-write-wins:** choose a value using a timestamp or version rule.
- **Application merge:** combine changes according to domain semantics.
- **Conflict-free replicated data types (CRDTs):** use data structures and merge operations designed to converge under concurrent updates.
- **Manual conflict resolution:** expose the conflict to a user or operator when automatic resolution would be unsafe.

Multi-leader replication is not automatically better. It moves coordination from the write path into conflict handling and application semantics.

#### Leaderless replication

In leaderless designs, clients or coordinators may send writes to multiple replicas without a single permanent leader for every key. Dynamo-inspired systems use replication factors and quorum-like read/write rules.

Let:

- `N` = number of replicas for a key.
- `W` = number of replicas that must acknowledge a write.
- `R` = number of replicas consulted for a read.

If `W + R > N`, the read set and write set must overlap **when both are drawn from the same fixed replica set and the protocol follows the simple quorum assumptions**.

Example:

- `N = 3`
- `W = 2`
- `R = 2`
- `W + R = 4 > 3`

At least one replica belongs to both sets.

This overlap is useful, but it does not by itself prove linearizability or guarantee that a read returns the newest value. The result also depends on version handling, concurrent writes, replica membership, sloppy quorums, hinted handoff, read repair, and the protocol's rules for selecting a value.

**Careful:** the inequality `W + R > N` is an overlap condition, not a complete consistency proof. Do not claim that any system configured with this inequality is automatically strongly consistent.

#### Read repair and anti-entropy

Replicas can diverge temporarily. Systems may repair divergence in two ways:

- **Read repair:** when a read discovers that replicas disagree, the system updates stale replicas.
- **Anti-entropy:** background processes compare replica state and reconcile differences, sometimes using Merkle trees to identify differing ranges efficiently.

These mechanisms help replicas converge, but convergence does not necessarily mean every read was fresh while divergence existed.

### 3.4 Consistency models: what does a read promise?

The word **consistency** is overloaded. In this chapter it refers to the guarantees a replicated system provides about the values and ordering observed by clients.

A consistency model is a contract. It tells application developers what histories are allowed.

#### Linearizability

A system is **linearizable** if each operation appears to take effect atomically at some instant between its invocation and its response, and the resulting order respects real-time precedence.

Informally, the system behaves like one correct copy of the data, even though many replicas may exist internally.

If a write completes before a later read begins, the read must observe that write or a later one.

Example:

1. Client A writes account status `active` and receives success.
2. Client B starts a read after that response.
3. Client B must not see the old status `pending`.

Linearizability is a strong and intuitive guarantee, but maintaining it across machines generally requires coordination and can increase latency or reduce availability during partitions.

For a bank account balance or a payment state transition, linearizable behavior may be appropriate at the relevant account or transaction boundary.

#### Sequential consistency

A system is **sequentially consistent** if all operations appear in one global sequential order that preserves the program order of each individual process.

Unlike linearizability, this order does not have to respect real-time order between operations from different clients.

That distinction matters. If one client completes a write before another client begins a read, sequential consistency alone does not necessarily require the read to see that write. Linearizability does.

#### Causal consistency

A system is **causally consistent** if causally related operations are observed in an order that respects their cause-and-effect relationship. Concurrent operations may be observed in different orders by different clients.

Example:

1. Alice posts, "I am going to the meeting."
2. Bob reads the post and replies, "I will join you."

A causally consistent system should not show Bob's reply to a user who has not yet seen Alice's original post if doing so would violate the causal dependency.

#### Session guarantees

Session guarantees are useful promises made within a client's session:

- **Read-your-writes:** after you successfully write a value, your subsequent reads see that value or something newer.
- **Monotonic reads:** once you have seen a version, you do not later see an older version.
- **Monotonic writes:** your writes are applied in the order you issued them.
- **Writes-follow-reads:** a write that follows a read is ordered after the version that was read.

These guarantees can improve user experience without requiring every operation to be globally linearizable.

#### Eventual consistency

A system is **eventually consistent** if, when no new updates occur and communication/repair proceeds, replicas eventually converge to the same value.

This is a convergence promise, not a freshness promise. It does not say how stale a read may be or when convergence must occur unless the system defines additional bounds.

Eventual consistency can be appropriate for:

- Social feeds and reaction counts.
- Search indexes.
- Analytics projections.
- Product catalog replicas.
- Cached profile data.

It may be inappropriate for an invariant where stale data could authorize a duplicate charge or oversell a limited resource.

#### A practical ladder

| Model | Core promise | Typical fit |
|---|---|---|
| Linearizability | Operations appear atomic in real-time order. | Account balance, critical state transitions, unique ownership. |
| Sequential consistency | One global order preserves each process's program order. | Some shared-memory-like abstractions and coordinated replicated state. |
| Causal consistency | Cause-and-effect order is preserved. | Collaborative/social interactions with causal dependencies. |
| Session guarantees | A user's own observed history does not move backward in specified ways. | Read-your-writes UX, profile edits, shopping carts. |
| Eventual consistency | Replicas converge if updates stop and repair succeeds. | Feeds, indexes, analytics, noncritical projections. |

The correct model is not always the strongest one. Stronger guarantees can require more coordination, latency, and failure coupling. The senior-engineering task is to identify the minimum guarantee that preserves the business invariant and user experience.

#### Do not confuse database consistency with consistency models

In ACID, **consistency** means transactions preserve declared application/database invariants: a valid state transitions to another valid state.

In distributed systems, **consistency models** describe what clients may observe across replicated operations.

The same word refers to related but different concepts. Be explicit about which one you mean.

### 3.5 CAP: the partition trade-off, stated precisely

CAP is often summarized as "you can choose only two of consistency, availability, and partition tolerance." That slogan is misleading.

A more useful statement is:

> When a network partition occurs, a replicated data system cannot guarantee both linearizability and availability for every request to every non-failing node.

Here:

- **Consistency (C)** means linearizability in the formal CAP framing, not the broad ACID meaning.
- **Availability (A)** means every request received by a non-failing node eventually receives a successful response. It is a strong formal definition, not simply "the service is up most of the time."
- **Partition tolerance (P)** means the system continues to operate despite messages being lost or delayed between groups of nodes. In a real distributed system, partitions are not an optional feature you can turn off.

#### Why the trade-off appears

Imagine replicas A and B are separated by a network partition.

A client writes `balance = 50` to A. Another client reads from B.

If B answers immediately with its old value, the system remains available on B's side, but the read may violate linearizability.

If B refuses to answer until it can confirm the latest value with A or a quorum, the system preserves the stronger consistency guarantee but sacrifices availability for that request during the partition.

This is the CAP trade-off.

#### CAP is about behavior during a partition

If there is no partition, the system may be able to provide both linearizable behavior and successful responses. CAP does not say every system must permanently choose only two properties.

The key is that when communication is partitioned, the system must decide which requests to reject, delay, or answer with potentially stale data.

#### PACELC: the everyday trade-off

PACELC extends the conversation:

- **If Partition (P):** choose between Availability (A) and Consistency (C).
- **Else (E):** choose between Latency (L) and Consistency (C).

Even without a partition, synchronous coordination across replicas adds network round trips. A system that waits for a quorum before confirming a write pays a latency cost in normal operation. A system that responds before replication finishes can be faster but may expose stale reads or risk losing recent writes during failover.

PACELC is a useful architectural lens, not a complete formal characterization of every database. Use it to ask two questions:

1. During a partition, which operations must stop rather than return potentially stale or conflicting results?
2. During healthy operation, how much latency are we willing to pay for stronger consistency?

#### Make the choice per operation, not only per product

A system does not have to use one consistency policy for every feature.

For a maintenance-management platform:

- A payment capture or invoice settlement may need strict protection against duplicate effects.
- A work-order status transition may need serialization per work order.
- A dashboard's aggregate counts can tolerate a short delay.
- A search index can be eventually consistent with the primary database.
- A public product or service catalog may serve stale cached content during a dependency outage.

The product and domain determine which degradation is acceptable.

### 3.6 The section in one minute

> 📌 This is the compressed version — the form you will use in an interview. Every phrase in it was explained above; if one doesn't unpack for you, go back to it.

Replicate for durability (survive node loss), availability (serve despite failures), latency (serve near users), and read scale. The price is the **consistency problem**: copies that can disagree. The standard configurations:

- **Single-leader**: all writes to one leader, shipped (WAL, Foundations 4) to followers. Simple, ordered, the relational default. *Synchronous* followers → no loss on failover but write latency and availability coupling; *asynchronous* → fast writes, replication lag, and possible loss of recent commits on failover. **Failover is the hard part**: detecting leader death (timeouts — see §1's indistinguishability), electing a successor (consensus, §4), and fencing the old leader against **split-brain** (two nodes believing they lead → divergent writes; prevented by quorums and fencing tokens).
- **Multi-leader / leaderless** (Dynamo-family): writes at multiple nodes; conflicts are structural, resolved by vector clocks + merge, CRDTs, or last-write-wins. **Quorums** make overlap arithmetic: with N replicas, a W-node write and an R-node read share at least one node when **W + R > N** — necessary for reading the latest write, not by itself a proof of linearizability.

**Consistency models — the contract vocabulary**, strongest first: **Linearizability** — every operation appears to occur atomically at some instant between invocation and response; the system behaves as one copy (CAP's C). **Sequential** — some global order consistent with each process's order, not real time. **Causal** — causally-related operations seen in order everywhere; concurrent ones may differ. **Session guarantees** — read-your-own-writes, monotonic reads (never see older after newer). **Eventual** — replicas converge, eventually; nothing promised meanwhile. Interviews are won by *placing systems and needs* on this ladder: money wants linearizable-per-account; feeds want eventual with read-your-own-writes.

**CAP, stated honestly** (Week 1's version, now derivable): during a **P**artition — which §1 makes unavoidable — a replicated system must refuse some requests (**C**: stay linearizable, sacrifice availability) or answer from both sides (**A**: stay available, sacrifice linearizability). No partition, no dilemma — hence **PACELC**: *else*, the everyday trade is **L**atency vs **C**onsistency (synchronous replication costs every write an RTT; asynchronous costs staleness).

---

## 4. Agreement: consensus, leases, and the systems that sell it

### 4.1 What consensus solves

**Consensus** is the problem of having multiple nodes agree on a value or an ordered sequence of values despite certain failures.

It is used to coordinate decisions that must not be made independently by multiple nodes:

- Which node is the current leader?
- Which configuration is authoritative?
- Which log entries are committed?
- Which node owns a shard or partition?
- Which operation is next in a replicated state machine?

Consensus is not a general-purpose way to make every piece of application data consistent. It is a coordination mechanism for decisions where disagreement would violate system correctness.

#### Replicated state machines

A common way to build a fault-tolerant service is the **replicated state machine** pattern:

1. Replicas start from the same initial state.
2. They receive the same ordered command log.
3. They apply commands deterministically in the same order.
4. Therefore they produce the same logical state.

The hard part is agreeing on the order of commands. Consensus protocols such as Paxos and Raft solve that ordering/commit problem under their stated failure assumptions.

A deterministic state machine is important. If replicas apply the same command but depend on local wall-clock time, random values, or unreplicated external state, they can diverge.

### 4.2 Paxos and Raft: the conceptual model

#### Paxos at a high level

Paxos is a family of consensus algorithms. Its classic single-decree form has proposers, acceptors, and learners. It uses numbered proposals and quorum responses to ensure that once a value is chosen, later successful proposals cannot contradict it.

The intuition is that a proposer first establishes a sufficiently high proposal number with a quorum, learns about any previously accepted values, and then proposes the value that protocol rules require it to preserve. A value is chosen when a quorum accepts it.

Paxos is mathematically important and foundational, but the full protocol has subtleties that are beyond a first introduction. The key concepts to retain are:

- Proposal numbers establish generations of attempts.
- Quorums overlap.
- Later proposals must respect information from earlier accepted proposals.
- Safety is preserved even when messages are delayed or nodes fail, under the protocol's assumptions.

#### Why majorities work

For a cluster of `N` voting nodes, a majority is:

`floor(N / 2) + 1`

Any two majorities in the same fixed membership set must overlap in at least one node.

For five nodes, a majority is three. Two groups of three drawn from five cannot be disjoint.

This intersection is the key safety property. A later quorum must encounter at least one participant from an earlier quorum, and the protocol uses that participant's recorded state to prevent conflicting decisions.

A majority can tolerate up to `floor((N - 1) / 2)` unavailable voting nodes, assuming the remaining nodes can communicate and the protocol's membership rules are satisfied.

| Voting nodes | Majority needed | Maximum unavailable voters while retaining a majority |
|---:|---:|---:|
| 3 | 2 | 1 |
| 5 | 3 | 2 |
| 7 | 4 | 3 |

Adding nodes does not make every operation faster. It increases fault tolerance only in a controlled way and can increase coordination overhead.

#### Raft: a consensus algorithm designed to be understandable

Raft organizes a cluster around three roles:

- **Follower:** responds to requests from a leader or candidate and normally does not initiate log replication.
- **Candidate:** starts an election when it has not heard from a leader within its election timeout.
- **Leader:** accepts client commands and replicates log entries to followers.

Each election happens in a numbered **term**. Terms act like generations. A node that learns about a higher term updates its term and steps down if necessary.

A simplified Raft lifecycle:

1. A follower stops hearing heartbeats from the leader.
2. Its election timeout expires, so it becomes a candidate and increments its term.
3. It requests votes from other nodes.
4. A candidate that receives votes from a majority becomes leader for that term.
5. The leader accepts commands, appends them to its log, and sends replication requests to followers.
6. Once an entry is stored on a majority and Raft's commit rules are satisfied, it is committed.
7. The leader applies committed entries to its state machine and communicates the commit index to followers.

This is a simplified teaching sequence; actual Raft includes log-matching rules, election restrictions, term handling, snapshots, membership changes, and details about when entries from previous terms can be considered committed.

#### Why a new Raft leader has committed entries

A candidate cannot win votes from a majority unless its log is sufficiently up to date compared with the voters' logs. Because a committed entry was stored on a majority, any future election majority intersects the previous committing majority. The election restriction and log-matching rules ensure that a leader cannot be elected with a log that would discard committed history.

This is why the safety claim is not merely "a majority has a copy." It is the combination of quorum intersection and protocol rules governing who may lead and which log may be extended.

#### Consensus is not the same as replication

Replication copies data. Consensus coordinates which history is authoritative and which entries are committed.

Some replication mechanisms do not use consensus and accept temporary divergence. Consensus-based replication generally uses agreement to establish a single committed order.

A single-leader database can use consensus for leader election and still replicate data asynchronously to some read replicas. The architecture may combine different guarantees for different purposes.

#### Why consensus is kept off the ordinary data path

A consensus decision usually requires communication with a quorum. That adds network round trips and makes the decision dependent on quorum availability.

If every page view, counter increment, cache read, or low-value analytics update required a consensus round, throughput and latency would suffer.

Use consensus for relatively infrequent coordination decisions:

- Electing a leader.
- Changing cluster membership.
- Publishing authoritative configuration.
- Assigning ownership of a shard.
- Committing a critical replicated log entry.

Do not introduce a global coordination point when per-key atomicity or eventual consistency is sufficient.

### 4.3 ZooKeeper, etcd, leases, and fencing tokens

Systems such as **ZooKeeper** and **etcd** package consensus-backed coordination into services that expose primitives such as:

- Leader election.
- Distributed configuration.
- Membership and service discovery.
- Watches for changes.
- Locks or lock-like ownership records.
- Monotonically increasing revisions or generations.

They are useful because application teams should not casually invent their own consensus protocol.

#### Why a distributed lock is not just a mutex

A local mutex works because threads share one process's memory and synchronization primitives. A distributed lock is different: a process obtains a remote claim, but messages can be delayed and the process can pause for a long time.

Imagine:

1. Worker A acquires a lock with a lease that expires after 30 seconds.
2. A pauses for 45 seconds because of a long garbage-collection pause, VM suspension, or network issue.
3. The lease expires.
4. Worker B acquires the lock and begins processing.
5. Worker A resumes and continues as if it still owns the lock.

Now A and B both believe they may act. A lock service alone cannot prevent a stale holder from performing work after its lease expires.

#### Leases

A **lease** is a time-limited grant of ownership. It expires unless renewed, commonly through periodic heartbeats.

Leases are useful because a crashed holder does not retain ownership forever. But expiry is based on the coordination system's timing and protocol, and the old holder may resume after its lease has expired.

Therefore a lease is not enough when stale work can corrupt a resource.

#### Fencing tokens

A **fencing token** is a monotonically increasing number associated with each new ownership grant.

Example:

- Worker A gets token `41`.
- A pauses; its lease expires.
- Worker B gets token `42`.
- B writes to the protected resource with token `42`.
- A resumes and attempts a write with token `41`.
- The resource rejects token `41` because it has already accepted token `42`.

The protected resource must enforce the rule. It stores the highest accepted token and rejects requests carrying an older token.

Conceptually:

```sql
UPDATE protected_resource
SET payload = :new_payload,
    highest_fencing_token = :token
WHERE id = :resource_id
  AND highest_fencing_token <= :token;   -- "=" lets the current owner write more than once
```

Zero rows updated means "you are a stale owner". The invariant is the key: **once a newer fencing token has been accepted, an older owner cannot overwrite it.**

This is stronger than asking the lock service whether a lock is currently held. The resource itself rejects stale actors.

#### The distinction to remember

- A **lease** says: "You may act during this time-limited ownership period."
- A **fencing token** says: "The resource will reject actions from any ownership period older than the newest one it has observed."

When correctness matters, use lease + fencing, not a lease alone.

### 4.4 Distributed transactions: 2PC and sagas

A transaction inside one relational database can atomically update several tables. But what if one business operation spans multiple independent databases or services?

Example: a customer purchases a maintenance contract. The workflow may need to:

1. Reserve a payment.
2. Create a contract.
3. Allocate a technician or capacity.
4. Send a confirmation.

There is no ordinary SQL transaction that atomically commits all those independent systems.

#### Two-phase commit (2PC)

Two-phase commit is a protocol for coordinating one atomic transaction across multiple transactional participants.

It has two phases:

**Phase 1 — Prepare**

1. A coordinator asks each participant to prepare the transaction.
2. Each participant performs the work needed to promise it can commit, often recording prepared state durably and holding relevant locks/resources.
3. Each participant votes `YES` or `NO`.

**Phase 2 — Decision**

- If all participants vote `YES`, the coordinator tells them to commit.
- If any participant votes `NO`, or the protocol decides to abort, the coordinator tells them to abort.

The goal is atomic outcome: participants should not independently commit or abort contrary to the global decision.

#### Why 2PC can block

Suppose all participants vote `YES`, then the coordinator crashes before sending the final decision. Participants may remain in a prepared state. They cannot safely decide on their own whether to commit or abort because the coordinator may have decided to commit and the decision message may simply be delayed.

Prepared participants can hold locks and resources while waiting for recovery or coordinator resolution. This is the blocking problem.

2PC can be appropriate in environments designed for distributed transactions, but it introduces operational complexity and availability coupling. It is not a free extension of a local database transaction.

#### Sagas

A **saga** models a long-running business transaction as a sequence of local transactions. Each step commits locally. If a later step fails, the workflow executes **compensating actions** for earlier steps where possible.

Example:

| Forward action | Possible compensation |
|---|---|
| Reserve payment | Release payment authorization |
| Reserve technician slot | Cancel reservation |
| Create provisional contract | Mark contract cancelled |
| Send confirmation email | Send correction/cancellation email, if appropriate |

A saga does not provide a single atomic rollback across all services. The intermediate states are real and may be visible. Compensation is a new business action, not a time machine.

For example, if an email has been sent, you cannot unsend it. You can send a correction. If a payment has been captured, refunding it is not equivalent to the original transaction never having happened; fees, settlement timing, and customer notifications may remain.

#### Saga orchestration vs choreography

Two common ways to coordinate a saga:

- **Orchestration:** a central workflow component tells each participant what step to execute and decides what happens next.
- **Choreography:** services react to events from other services and trigger the next local action.

Orchestration makes the workflow explicit and easier to inspect, but the orchestrator becomes an important component. Choreography reduces central control but can make the overall process harder to understand as event chains grow.

Choose based on workflow complexity, observability, ownership, and the need for explicit state transitions—not ideology.

#### When to use which

| Situation | Likely approach |
|---|---|
| Several tables in one database | One local ACID transaction. |
| Multiple resources that support coordinated transactions and require atomic commit | Consider 2PC or the platform's distributed transaction facility. |
| Long-running workflow across independent services | Saga, often with durable orchestration. |
| Publish an event after a local database update | Transactional outbox. |
| Read data from several services for a view | API composition or a materialized read model, with explicit freshness expectations. |

### 4.5 The section in one minute

> 📌 This is the compressed version — the form you will use in an interview. Every phrase in it was explained above; if one doesn't unpack for you, go back to it.

**Consensus** — nodes agreeing on one value/order despite failures — underlies leader election, distributed locks, atomic configuration, and replicated state machines. **Paxos** proved it possible (majority quorums, two phases); **Raft** made it teachable: nodes are follower/candidate/leader; a candidate wins an election by majority vote in a numbered *term*; the leader replicates a log, entries committing once a majority store them; a failed leader's successor is guaranteed (by election rules) to hold all committed entries. Majorities are the trick — any two majorities intersect, so decisions survive minority failure. Cost: every decision is a quorum round-trip — consensus is expensive; use it for *coordination*, not data-path traffic.

Practical packaging: **ZooKeeper/etcd** are consensus-backed stores exposing primitives — leader election, locks, watches, configuration. **Leases** are the honest distributed lock: a lock *with an expiry*, renewed by heartbeat, so a dead holder's lock frees itself; correctness against the resurrected-holder race needs **fencing tokens** (monotonic numbers checked by the resource). Say "lease + fencing token" instead of "distributed lock" and you sound like you've been burned properly.

**Distributed transactions**: **two-phase commit** (coordinator: prepare-all, then commit-all) gives cross-resource atomicity but **blocks** — participants hold locks while a crashed coordinator is in doubt. Modern designs prefer the **saga**: a sequence of local transactions with compensating actions (Week 4/5's pattern), trading atomicity for availability plus explicit failure choreography.

---

## 5. The coping patterns (why every design drill answer looks alike)

### 5.1 Timeouts, deadlines, retries, and backoff

Because a timeout is a suspicion rather than a diagnosis, every remote call needs a deliberate waiting policy.

#### Timeouts prevent infinite waiting

Without a timeout, a thread, task, or connection can wait indefinitely. Under load, stuck requests consume finite resources and can cause cascading failure.

Set timeouts for:

- DNS resolution where controllable.
- Connection establishment.
- TLS handshake where separately configurable.
- Request/response or read operations.
- Database queries and lock waits.
- Queue processing and external API calls.

The exact timeout should reflect the operation's latency budget and the system's behavior. A timeout that is too short creates false failure suspicions and unnecessary retries. A timeout that is too long ties up resources and delays recovery.

#### Use deadlines, not unrelated per-hop timeouts

A **timeout** is a maximum wait for one operation. A **deadline** is the absolute time by which the overall operation must finish.

Suppose an incoming API request has a 2-second budget. It calls service A, which calls service B. If each hop independently gets a 2-second timeout, the overall request can take much longer than 2 seconds.

Instead, propagate a deadline or remaining time budget. Each downstream call receives only the time remaining, leaving room for response handling and cleanup.

This prevents work from continuing after the caller has already given up.

#### Retry only when it is safe and useful

Retries are appropriate for failures that may be transient, such as a brief connection reset or temporary service unavailability. They are not appropriate for every error.

Usually do not blindly retry:

- Validation errors.
- Authentication/authorization failures.
- Business-rule rejections.
- Malformed requests.
- Operations whose outcome is unknown and which are not idempotent.

A retry policy needs:

- A maximum attempt count or total deadline.
- A classification of retryable errors.
- An idempotency strategy.
- Backoff between attempts.
- Observability of retry volume and final outcomes.

#### Exponential backoff

A common schedule is:

`delay = min(max_delay, base_delay * 2^attempt)`

For example, with a 100 ms base and a 2-second cap:

- Attempt 0: 100 ms.
- Attempt 1: 200 ms.
- Attempt 2: 400 ms.
- Attempt 3: 800 ms.
- Attempt 4: 1,600 ms.
- Later attempts: capped at 2 seconds.

This reduces pressure on a dependency that may be recovering.

#### Jitter prevents synchronized retry storms

If thousands of clients fail at the same moment and all retry after exactly 1 second, they may all hit the recovering service together. This is a **thundering herd**.

Add randomness (jitter) to spread retries over time. One common full-jitter strategy is:

`delay = random(0, min(max_delay, base_delay * 2^attempt))`

The exact strategy can vary. The objective is to avoid synchronized retry waves.

#### Retry amplification and cascading failure

Retries increase traffic precisely when a dependency is unhealthy. If each layer retries independently, one user request can fan out into many downstream attempts.

For example:

- API retries a worker call three times.
- Worker retries a database call three times.
- Database client retries internally three times.

A single logical request can create a multiplicative number of attempts. Retries must be coordinated across layers and constrained by a total deadline and retry budget.

A useful rule: **retry at the layer that understands whether the operation is safe to repeat and has enough context to decide whether another attempt is worthwhile.**

### 5.2 Backpressure and bounded queues

A queue absorbs temporary differences between production and consumption rates. It does not create infinite processing capacity.

Let:

- `λ` (lambda) = average arrival rate, messages per second.
- `μ` (mu) = average service rate, messages processed per second.

If `λ > μ` for a sustained period, backlog grows. If the queue is unbounded, it can consume memory or durable storage until the system becomes unstable. If the queue is bounded, it eventually applies backpressure or rejects new work.

#### Backpressure

**Backpressure** is a mechanism by which a downstream component communicates that it cannot accept more work at the current rate.

Examples:

- A bounded queue blocks or rejects producers when full.
- A streaming system reduces upstream demand.
- An HTTP API returns `429 Too Many Requests` or `503 Service Unavailable` with retry guidance.
- A worker pool limits concurrent jobs.

Backpressure makes overload visible instead of hiding it in an ever-growing backlog.

### 5.3 Event logs and the transactional outbox

A common backend requirement is:

> Update local state and notify another service that the update happened.

A naive implementation performs two independent writes:

1. Commit the database update.
2. Publish a message to the broker.

This creates a **dual-write problem**.

#### The dual-write failure window

If the database commit succeeds but broker publication fails, the state changes but no event is published.

If the event is published first but the database transaction later rolls back, consumers observe an event describing a change that never committed.

No ordering of two independent operations eliminates both failure windows.

#### Transactional outbox

The **transactional outbox** pattern writes the business change and an event record into the same local database transaction.

```sql
BEGIN;

UPDATE work_orders
SET status = 'completed'
WHERE id = 'WO-123';

INSERT INTO outbox_events (
    event_id,
    event_type,
    aggregate_id,
    payload,
    created_at
)
VALUES (
    'evt-456',
    'WorkOrderCompleted',
    'WO-123',
    '{"work_order_id":"WO-123"}',
    now()
);

COMMIT;
```

A separate publisher reads unsent outbox records and publishes them to the broker. After publication, it records progress.

The database transaction guarantees that the business update and the intent to publish either both commit or both roll back.

#### Why the outbox publisher still needs idempotency

The publisher can publish an event successfully and crash before marking the outbox row as published. It will publish the same event again after restart.

Therefore the outbox usually provides **at-least-once publication**, not exactly-once delivery. Consumers need stable event IDs and deduplication/idempotent effects.

This is not a flaw in the pattern. It is the expected result of making the dual write recoverable without a distributed transaction.

### 5.4 Ordering, partitioning, and the scope of invariants

Global ordering is expensive because it creates a global coordination point. A common alternative is to partition work by the identifier whose state must be serialized.

Examples:

- `payment_id` for payment lifecycle events.
- `account_id` for account ledger operations.
- `work_order_id` for work-order transitions.
- `inventory_item_id` or warehouse-item key for stock updates.

If events with the same key always go to the same ordered partition, the consumer can process that entity's history in order while different entities process in parallel.

#### The key must match the invariant

Suppose inventory is tracked per `(warehouse_id, item_id)`. Partitioning only by `item_id` may serialize the same item across all warehouses unnecessarily. Partitioning only by `warehouse_id` is also correct but serializes unrelated items in the same warehouse. Partitioning by something that does *not* contain the pair — `order_id`, say — lets two orders for the same item in the same warehouse run in parallel and race.

Choose a partition key based on the smallest domain boundary that must preserve ordering.

#### Ordering does not solve every concurrency problem

A queue's per-partition order does not automatically protect a database from another writer bypassing the queue. Nor does it guarantee that retries, duplicate messages, or manual updates cannot create invalid state.

Use database constraints, conditional updates, optimistic concurrency/version columns, or transactions to enforce critical invariants at the authoritative state boundary.

### 5.5 Explicit degradation: fail open or fail closed

When a dependency is unavailable, the system needs a policy for each capability.

- **Fail closed:** reject the operation when the safety check cannot be completed.
- **Fail open:** allow the operation despite the missing check, usually to preserve availability or user experience.

Examples:

| Feature | Likely degradation choice | Reason |
|---|---|---|
| Payment authorization | Fail closed | Do not claim a payment is authorized without confirmation. |
| Access-control check | Usually fail closed | Avoid granting access when authorization cannot be established. |
| Public catalog browsing | Often serve stale/cache or fail open for noncritical personalization | Availability may matter more than perfect freshness. |
| Analytics event collection | Often drop or buffer boundedly | Do not take down core workflows for noncritical telemetry. |
| Rate limiting | Depends on threat model | Failing open preserves service but may expose it to abuse; failing closed can deny legitimate users. |
| Feature-flag lookup | Depends on feature criticality | A safe default must be chosen per feature. |

There is no universal rule that all systems should fail open or fail closed. The correct choice depends on the harm caused by an incorrect allow/deny decision, the operation's reversibility, and the business's availability requirements.

#### Degrade by capability

A platform may be partially functional:

- Users can view existing work orders but cannot create new ones because the database is unavailable.
- Users can browse cached reports but cannot generate fresh ones.
- Users can create local drafts, but synchronization is delayed.
- Payment capture is disabled while nonfinancial browsing remains available.

This is often better than treating the whole application as either "up" or "down."

**Where each pattern is developed further:**

| Pattern | Go to |
|---|---|
| Circuit breakers, bulkheads, load shedding, bounded concurrency, deadlines across hops | `tooling/11_scalability.md` §6–§6b |
| Acknowledging messages after the commit, Celery, outbox replay and reconciliation | `week4_architecture/02_pubsub_messaging.md` §3 |
| All of it applied to one payment, step by step | `domain/01_card_payments.md` §10b |
| The review checklist for a distributed workflow | `week7_security_design/04_system_design_method.md` §5b |
| Transactions, row locks and remote calls in Django | `tooling/07_mvc_django.md` §3 |

### 5.6 The section in one minute

> 📌 This is the compressed version — the form you will use in an interview. Every phrase in it was explained above; if one doesn't unpack for you, go back to it.

From §1–§4, the standard moves — each is "which impossibility am I routing around":

- **Timeout + retry + exponential backoff + jitter** — the only failure detector you get, made safe (idempotency, §1) and herd-proof (jitter — Week 3 E5).
- **Idempotency keys everywhere effects happen** — the Two Generals tax, paid once per side effect.
- **Per-key ordering, not global** — §2's concurrency fact, embraced (partition by payment ID).
- **Quorums for the control plane, leases+fencing for exclusivity** — §4 without overpaying.
- **Event logs + outbox** — turn "update state and tell others" from a dual-write race into local-transaction + replay (Week 4 B6).
- **Backpressure and bounded queues** — unbounded buffering converts overload into memory death (Foundations 3's flow control, generalized).
- **Degrade explicitly** — pick per-feature what happens under partition/overload: serve stale, shed load, fail closed for money and open for browsing (Week 7's fail-open/closed rate-limiter question is this pattern surfacing).

---

## 6. Labs

Four small programs that make the ideas physical. The full projects on the same ground are P0.2 and D0.11 in `practice/U00_foundations.md`; the outbox and overload labs are in `week4_architecture/02_pubsub_messaging.md` §7 and `tooling/11_scalability.md` §9.

### 6.1 Reproduce the ambiguous timeout

Build two small Python programs or two HTTP endpoints:

- A client sends a request with a unique operation ID.
- A server records the operation in a database or in-memory store.
- The server intentionally delays or drops the response after recording the operation.
- The client times out and retries.

First, implement the server without deduplication. Observe duplicate effects.

Then add a unique idempotency key and ensure the operation is recorded once. Finally, make the server reject reuse of a key with a different request payload.

Questions:

1. At what exact point does the client know the server received the request?
2. At what exact point does the client know the effect committed?
3. What if the server commits and crashes before sending the response?
4. What if two retries arrive concurrently?
5. Which database constraint prevents both requests from claiming the same key?

### 6.2 Model a consumer with at-least-once delivery

Create a consumer that receives event IDs. Simulate a crash after the database transaction commits but before the broker acknowledgment.

Expected behavior:

- The broker redelivers the message.
- The consumer sees the event ID in its processed-event table.
- It does not repeat the business effect.
- It acknowledges the duplicate delivery.

Then deliberately move the acknowledgment before the database commit. Observe how a crash can lose the effect.

### 6.3 Compare wall-clock and monotonic time

Write a small timing utility using `time.time()` and `time.monotonic()`.

Measure elapsed duration with both. Read Python's documentation on clock behavior and explain why monotonic time is the correct choice for deadlines.

Do not attempt to alter the machine's system clock on a production computer. The goal is to understand the API contract, not to induce a clock fault.

### 6.4 Build a Lamport clock simulation

Simulate three processes that send messages to one another. Attach Lamport timestamps to messages and implement the receive rule.

Create two concurrent events and show that their Lamport timestamps may still be ordered numerically. Explain why numerical ordering does not prove causality.

Extend the simulation with vector clocks and detect whether two events are concurrent.

---

## 7. Interview traps and precision notes

**❌ "Exactly once is impossible."** Too broad. Say exactly-once *delivery* or globally exactly-once effects across arbitrary independent systems cannot be assumed. A system can provide exactly-once effects within a defined transactional boundary using deduplication, stable IDs, and atomic commits. Some brokers provide scoped exactly-once processing guarantees under specific assumptions.

**❌ "A timeout means the server failed."** No. It means the caller did not receive a response within its deadline. The remote operation may have completed.

**❌ "CAP says choose any two."** State the trade-off during a partition between linearizability and availability. Partition tolerance is not a convenient optional feature in a networked system.

**❌ "Quorums guarantee the latest value because W + R > N."** The inequality gives overlap under simple fixed-replica assumptions. Versioning, conflict resolution, membership, sloppy quorums, and read/write protocol rules determine the actual consistency guarantee.

**❌ "Lamport clocks tell you which event happened first."** They produce an order consistent with causality. If two events are concurrent, their numeric timestamps can still differ. The ordering does not establish a causal relationship.

**❌ "A distributed lock prevents two workers from writing."** A paused worker can resume after its lease expires. The protected resource needs fencing-token enforcement to reject stale owners.

**❌ "A saga rolls back the distributed transaction."** Compensation is a new business action, not a rollback of history. Some effects cannot be undone; they can only be compensated or corrected.

**❌ "We use a message broker, so events are processed once."** Ask about acknowledgment timing, redelivery, consumer crashes, deduplication, and the transaction boundary. A broker's delivery semantics do not automatically make external side effects exactly once.

### 7.1 The accurate version of ten common claims

1. **Two Generals and exactly-once delivery:** The Two Generals problem illustrates the impossibility of establishing common knowledge over an unreliable channel. The practical exactly-once problem is best explained through the ambiguous outcome of a request and acknowledgment. Avoid presenting the Two Generals result as a complete standalone proof for every broker or transaction model.
2. **FLP:** It is deterministic consensus termination in a fully asynchronous message-passing system with even one crash failure that cannot be guaranteed. It does not say consensus cannot be achieved in practical systems; practical protocols rely on partial synchrony, timeouts, and related assumptions while preserving safety.
3. **Exactly-once effect:** This is always scoped. A database can atomically deduplicate an event and update its own rows. It cannot atomically include an unrelated email provider or payment gateway without an additional protocol or idempotency boundary.
4. **Quorum arithmetic:** `W + R > N` gives set overlap in the simple fixed-replica model. It does not, on its own, guarantee linearizability or a latest-value read.
5. **CAP:** C means linearizability in the formal CAP theorem. A means a formal availability property for requests to non-failing nodes, not just general uptime. The trade-off matters during a partition.
6. **Consistency ladder:** Sequential consistency and linearizability are distinct because linearizability respects real-time precedence across operations; sequential consistency only preserves each process's program order in one global order.
7. **Raft:** A new leader's safety is not explained by majority intersection alone. It also depends on voting restrictions, term rules, log freshness, and log-matching/commit rules.
8. **Leases:** Expiration does not stop an old process from executing after it resumes. The protected resource must enforce fencing tokens.
9. **Sagas:** Compensation is not a rollback. It is a new action that attempts to restore a business-acceptable state, and some effects are irreversible.
10. **Timestamps:** Wall-clock timestamps remain useful for approximate human time and audit records. Use monotonic clocks for local elapsed time and logical clocks or protocol sequence numbers for causal/order reasoning.

---

## 8. The model to keep

The entire chapter can be compressed into a small set of reasoning rules:

1. **A timeout creates uncertainty, not knowledge.** A remote operation may have happened even when its response did not arrive.
2. **Retries create duplicate attempts.** Therefore side effects need idempotency, deduplication, or reconciliation.
3. **There is no perfect global clock.** Use causal relations and protocol-defined ordering instead of treating timestamps as truth.
4. **Replication creates disagreement.** Decide what stale reads and conflicting writes mean for each domain operation.
5. **Strong coordination costs communication.** Use consensus for decisions that genuinely require agreement, not for every ordinary request.
6. **A lease does not stop a stale process.** The resource must enforce fencing.
7. **Independent systems do not share one ordinary ACID transaction.** Use outbox, sagas, idempotency, and reconciliation with explicit guarantees.
8. **Queues do not create capacity.** Bound them and apply backpressure before overload becomes failure.
9. **Failure behavior is a product decision.** Decide what each capability does when its dependencies are unavailable.
10. **State your guarantees precisely.** Say what is exactly once, within which boundary, under which assumptions, and how recovery works.

The most important shift in mindset is this:

> Do not design a distributed system around the assumption that every component will eventually respond in the expected way. Design it around the fact that you may never know exactly what happened elsewhere, and make the business outcome safe anyway.

---

## 9. Self-check

1. State the three absences defining a distributed system and one broken assumption per absence.
2. Why are a dead node and a slow network indistinguishable, and what's the only detector available?
3. Prove exactly-once delivery impossible (Two Generals). Derive the full delivery-semantics menu and the exactly-once-*effect* construction.
4. Why are cross-machine timestamps unreliable? Define happened-before and concurrency; Lamport vs vector clocks — what does each buy?
5. Sync vs async single-leader replication: name each side's cost, and the three hard parts of failover.
6. Define split-brain and its two preventions. State the quorum inequality and what it guarantees.
7. Recite the consistency ladder with one-sentence definitions; place a bank balance, a product page, and a social feed.
8. State CAP honestly, then PACELC. Which trade-off do you pay on every request even without partitions?
9. Raft in five sentences. Why majorities? Why is consensus kept off the data path?
10. Why is a lease more honest than a lock, and what does the fencing token specifically prevent? 2PC vs saga — what's traded?

### 9.1 Answers to the ten questions — say yours first

<details markdown="1"><summary><strong>1. State the three absences defining a distributed system and one broken assumption per absence.</strong></summary>

- No shared memory: state must cross message boundaries, and messages can be delayed, lost, duplicated, or reordered.
- No shared global clock: timestamps cannot establish exact global order or causality.
- Independent failures: a component can fail while others continue, and a timeout cannot prove whether a remote operation happened.

</details>

<details markdown="1"><summary><strong>2. Why are a dead node and a slow network indistinguishable, and what detector is available?</strong></summary>

In a fully asynchronous model, there is no known upper bound on message delay. A missing response could mean the process crashed or the message is delayed. A timeout is a practical suspicion/failure detector, not mathematical proof.

</details>

<details markdown="1"><summary><strong>3. Explain the Two Generals intuition and derive delivery semantics.</strong></summary>

An acknowledgment can be lost, and acknowledging the acknowledgment merely moves uncertainty to another message. The sender must choose between not retrying (possible loss) and retrying (possible duplicates). At-most-once avoids duplicate delivery but may lose messages; at-least-once retries but can duplicate. Exactly-once effects are built using stable operation IDs and atomic deduplication with the effect.

</details>

<details markdown="1"><summary><strong>4. Why are cross-machine timestamps unreliable? Explain happened-before, Lamport clocks, and vector clocks.</strong></summary>

Physical clocks drift and can be corrected. Happened-before defines causal order through program order, message send/receive, and transitivity. Lamport clocks preserve causal order but cannot identify concurrency. Vector clocks can distinguish ordered from concurrent events, at the cost of metadata.

</details>

<details markdown="1"><summary><strong>5. Compare synchronous and asynchronous single-leader replication. What makes failover hard?</strong></summary>

Synchronous replication waits for configured followers/quorum before acknowledgment, improving durability guarantees but increasing latency and availability coupling. Asynchronous replication is faster and less coupled but permits lag and possible loss of recent writes on failover. Failover must detect failure, elect a successor, and fence the old leader.

</details>

<details markdown="1"><summary><strong>6. Define split-brain and explain quorum and fencing.</strong></summary>

Split-brain means multiple nodes act as leader for the same data. Quorum election prevents two disjoint majorities from both winning under a stable membership and correct protocol. Fencing tokens make the protected resource reject stale leaders or lock holders.

</details>

<details markdown="1"><summary><strong>7. Define the consistency ladder and place common application data on it.</strong></summary>

Linearizability respects real-time operation order. Sequential consistency gives one global order preserving each process's order. Causal consistency preserves cause-and-effect. Session guarantees preserve selected properties within a client session. Eventual consistency promises convergence after updates stop and repair proceeds. A bank balance may require linearizable behavior per account; a product page may tolerate stale reads; a social feed may use causal/session guarantees plus eventual convergence.

</details>

<details markdown="1"><summary><strong>8. State CAP honestly, then PACELC.</strong></summary>

During a partition, a replicated system cannot guarantee both linearizability and availability for every request to every non-failing node. PACELC adds that even without a partition, systems often trade latency against consistency because coordination costs round trips.

</details>

<details markdown="1"><summary><strong>9. Explain Raft in five sentences and why majorities matter.</strong></summary>

Raft nodes are followers, candidates, or leaders. A candidate starts an election in a new term and must obtain a majority of votes. The leader appends commands to its log and replicates them to followers. Entries are committed according to quorum and log-safety rules, then applied to the replicated state machine. Majorities intersect, and Raft's voting/log rules ensure a new leader cannot discard committed history.

</details>

<details markdown="1"><summary><strong>10. Why is a lease more honest than a lock, what does fencing prevent, and how do 2PC and sagas differ?</strong></summary>

A lease makes ownership explicitly time-limited, but an old holder may resume after expiry. A fencing token is monotonically increasing and checked by the protected resource, preventing stale owners from writing. 2PC coordinates atomic commit but can block participants while the coordinator's decision is unknown. A saga uses local transactions and compensating business actions, accepting visible intermediate states and non-atomic recovery.

</details>

### 9.2 The interview answer

**Q: "How do you handle failures in a distributed system?"**
→ "Start from what's impossible and design backwards. I can't distinguish slow from dead — so everything gets timeouts, and every retry assumes duplicates, which means every side effect carries an idempotency key stored transactionally. I can't get exactly-once delivery — so I aim for exactly-once effect. I can't order events globally without a serialization point — so I choose per-key ordering, partitioned by the ID whose invariants matter. Coordination that genuinely needs agreement — leader election, locks — goes through a consensus service, as leases with fencing tokens, and stays off the data path. And failure behavior is a per-feature product decision made in advance: payments fail closed, browsing degrades to stale. The pattern underneath: route around impossibilities instead of pretending reliability, and make every 'what if this half fails?' answerable before production asks it."

<details markdown="1"><summary><strong>The longer version — invariants, consistency per path, overload</strong></summary>

> I start by identifying what the system cannot know. A timeout cannot distinguish a dead service from a slow one, and it cannot tell me whether a remote operation completed before the response was lost. So I use explicit deadlines and bounded retries, but I make every retry safe through idempotency keys or naturally idempotent operations. For message processing, I assume at-least-once delivery and make deduplication atomic with the local business effect. For effects outside that database, I use provider idempotency, durable operation state, and reconciliation rather than claiming global exactly-once behavior.
>
> I also identify the scope of each invariant. If ordering matters only for one payment or work order, I partition by that entity instead of introducing a global sequencer. I choose a consistency model per read and write path: critical financial transitions need stronger coordination, while dashboards and search projections can often be eventually consistent. Consensus is reserved for genuine coordination decisions such as leader election or authoritative configuration. Where leases are used, I require fencing tokens at the resource so an expired owner cannot continue writing.
>
> Finally, I design for overload and partial availability: deadlines, exponential backoff with jitter, bounded queues, backpressure, bulkheads, circuit breakers, and explicit fail-open/fail-closed behavior. I make incomplete work observable and reconcilable through durable state, outbox events, and replay. The goal is not to pretend failures disappear; it is to preserve the business invariants while the system is uncertain or degraded.

</details>
