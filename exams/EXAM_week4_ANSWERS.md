# Week 4 Exam — Answer Key

**How to use this key.** Finish the whole exam first. Then compare each answer with the model, and give yourself the points in "Marking" one line at a time, only for what you wrote or said. Half points are allowed. Where you lost points, read "Why" and the section named in "Re-read", and repeat the answer aloud the next day. The Python examples run as they are.

---

## Section A (20 pts)

### A1 — Pattern categories (5 pts)

**Model answer.** "**Creational** patterns are about how objects are made: Factory Method, Builder, Singleton. **Structural** patterns are about how objects are put together: Adapter, Facade, Proxy, Decorator. **Behavioural** patterns are about how objects work together: Strategy, Observer, Command, State.

Several of them are redundant in Python *as class hierarchies*, because the language already has the tool:"

| Pattern | What replaces it in Python |
|---|---|
| Strategy, simple Command | A function, or `functools.partial` when arguments are fixed in advance |
| Iterator | The iterator protocol and generators |
| Singleton | An object at module level |
| Simple Factory | A class is a callable value, so pass it, or keep a dict of classes |
| Template Method | A function that receives the varying step as an argument |
| Decorator for functions | The `@` syntax |

**Why, step by step.** The GoF book ("Gang of Four", the four authors of *Design Patterns*, 1994) used mostly C++ for its examples. In a language where functions are not convenient values, you need an object with one method to carry an algorithm. That object is Strategy. In Python a function *is* a value, so the object disappears. The idea remains: "make the algorithm replaceable" is still a good design. The sentence that shows this: "Patterns depend on the language. Part of the GoF catalogue is a list of missing language features."

**Marking.**

- 1.5 pts: half a point per category with two correct examples.
- 2.5 pts: half a point per redundant pattern with its replacement, at most five.
- 1 pt: says that the *idea* survives and only the class structure is unnecessary.

**Usual wrong answers.**

- "Python doesn't need patterns." Adapter, Repository, State and Facade are as useful as in any language.
- "The GoF Decorator and `@decorator` are the same." `@` wraps a function when it is defined. The GoF form wraps an *object* at run time, and you can choose the layers by configuration.

**Re-read:** `week4_architecture/01_patterns_solid.md` §2 and §3.2.

### A2 — SOLID + DIP flip (5 pts)

**Model answer.**

- **S**, single responsibility: a module has one reason to change, that is, one group of people who ask for changes.
- **O**, open/closed: new behaviour is added with new code, not by editing code that works.
- **L**, Liskov substitution: a subtype can be used wherever the base type is expected, without surprising the caller.
- **I**, interface segregation: several small interfaces, shaped by what each client needs, instead of one large one.
- **D**, dependency inversion: business policy and technical detail both depend on an abstraction, and the policy owns it.

```python
from dataclasses import dataclass
from typing import Protocol


# ---- domain/checkout.py: knows nothing about Stripe ----
@dataclass(frozen=True)
class Receipt:
    reference: str


class PaymentGateway(Protocol):                 # the abstraction, owned by the domain
    def charge(self, amount_minor: int) -> Receipt: ...


class CheckoutService:
    def __init__(self, gateway: PaymentGateway) -> None:     # injected
        self._gateway = gateway

    def pay(self, amount_minor: int) -> str:
        if amount_minor <= 0:
            raise ValueError("amount must be positive")
        return self._gateway.charge(amount_minor).reference


# ---- infrastructure/stripe.py: imports Receipt from the domain ----
class StripeGateway:
    def charge(self, amount_minor: int) -> Receipt:
        raise RuntimeError("would call the network")


# ---- test ----
class FakeGateway:
    def charge(self, amount_minor: int) -> Receipt:
        return Receipt(f"fake-{amount_minor}")


print(CheckoutService(FakeGateway()).pay(500))
```

```text
fake-500
```

The flip is in the **imports**:

```text
before:  domain/checkout.py ──imports──> infrastructure/stripe.py
after:   domain/checkout.py <──imports── infrastructure/stripe.py
```

**Why, step by step.** At run time the service still calls Stripe. What changed is the source code: the business file no longer mentions Stripe, so it can be tested and changed without it. This works only because `PaymentGateway` is defined next to `CheckoutService`. If the Protocol lived in the infrastructure package, the domain would still import infrastructure, and nothing would be inverted. It is the same rule as port ownership in hexagonal architecture (question C4 of week 5).

**Marking.**

- 2 pts: half a point each for S, O, L and I.
- 1 pt: D as a principle: both sides depend on an abstraction.
- 1 pt: code with an ABC or Protocol, and the dependency passed in.
- 1 pt: explains the direction: the detail imports from the domain, because the domain owns the interface.

**Usual wrong answers.**

- "DIP means that I pass dependencies in the constructor." That is dependency *injection*, a technique. If the parameter type is the concrete `StripeGateway`, you have injection without inversion.
- "S means that a class does one thing." Too vague to decide anything. Ask who requests the changes.

**Re-read:** `week4_architecture/01_patterns_solid.md` §1; `week5_architecture/04_solid_deep.md`.

### A3 — Strategy twice (5 pts)

**Model answer.**

```python
from collections.abc import Callable
from dataclasses import dataclass
from typing import Protocol


# ---- 1. class-based ----
class DiscountPolicy(Protocol):
    def apply(self, total_minor: int) -> int: ...


@dataclass(frozen=True)
class VolumeDiscount:
    threshold: int                               # configuration carried by the object
    percent: int

    def apply(self, total_minor: int) -> int:
        if total_minor < self.threshold:
            return total_minor
        return total_minor * (100 - self.percent) // 100


def checkout(total_minor: int, policy: DiscountPolicy) -> int:
    return policy.apply(total_minor)


# ---- 2. function-based ----
Discount = Callable[[int], int]


def seasonal(total_minor: int) -> int:
    return total_minor * 90 // 100


def checkout_fn(total_minor: int, discount: Discount) -> int:
    return discount(total_minor)


print(checkout(10_000, VolumeDiscount(threshold=5_000, percent=5)))
print(checkout_fn(10_000, seasonal))
print(checkout_fn(10_000, lambda total: total))              # no discount
```

```text
9500
9000
10000
```

"I use the function by default. The class is justified when the strategy carries **configuration or state** (thresholds loaded from a database), when it needs **several related operations** (apply, explain to the customer, validate), or when strategies must be registered, named and inspected."

**Why, step by step.** In both versions the caller chooses the algorithm, and `checkout` has no `if` about discount types. So a new discount is new code, and the old code stays unchanged. The amounts are integers in the smallest unit, because money is never a float. A function can also carry configuration, through a closure or `functools.partial`. With one or two values that is fine. With several values and two operations that share them, a class says it more clearly.

**Marking.**

- 1.5 pts: class version with an interface and an injected object.
- 1.5 pts: function version with a callable parameter.
- 2 pts: two good reasons for the class (1 each).

**Usual wrong answers.**

- A `checkout` that contains `if discount_type == "seasonal"`. That is the code which Strategy removes.
- "Classes are more professional." Without state or a second method, the class adds only ceremony.

**Re-read:** `week4_architecture/01_patterns_solid.md` §2 ("Strategy in Python").

### A4 — Observer vs Pub/Sub (5 pts)

**Model answer.** "In **Observer**, the subject holds references to its observers and calls them directly, normally in the same process and the same thread. **Pub/Sub** puts a **broker** in the middle: the publisher knows only a topic, and the subscribers know only the topic. That gives three decouplings. In **space**: the two sides don't know each other. In **time**: a subscriber can be down, if the broker stores the message. In **synchronisation**: the publisher does not wait for the processing. In a distributed system this means that services can be deployed, scaled and can fail independently. The cost is one more system to run, and eventual consistency."

**Why, step by step.**

```text
Observer:   subject ──call──> observer A        a slow or failing A affects the subject
                    ──call──> observer B

Pub/Sub:    publisher ──> [ broker: topic ] ──> subscriber A   (each at its own speed)
                                            ──> subscriber B
```

With Observer, a slow observer delays the subject, an exception can prevent the next observers from running, and a crash loses the notification. The broker takes over exactly these responsibilities.

**Marking.**

- 1 pt: Observer: direct references, same process, normally synchronous.
- 1 pt: Pub/Sub: a broker or topic in the middle.
- 2 pts: the three decouplings, or their effects in a distributed system.
- 1 pt: the cost.

**Usual wrong answers.**

- "Observer is synchronous and Pub/Sub is asynchronous." Often true, but not the structural difference. An observer can start a background task and still be Observer. The broker is the difference.
- "They are the same with another name." The idea of notification is the same. The behaviour in a failure is not.

**Re-read:** `week4_architecture/02_pubsub_messaging.md` §1.3 and §1.6.

---

## Section B (30 pts) ⚠️

### B1 — Pub/Sub in 90 seconds (6 pts)

**Model answer.** "Imagine that a payment is captured. The receipt service, the ledger and the fraud check all need to know. If the payment service calls all three, it waits for all three, and it breaks when one of them breaks. So it **publishes** one event, 'payment captured', to a **topic** on a **broker**, a server that receives and distributes messages. Each interested service **subscribes** to the topic and gets its own copy.

This decouples the two sides in three ways. **Space**: the publisher doesn't know who is listening, so I can add analytics tomorrow without touching payments. **Time**: if the ledger is down, the broker keeps the message until it is back. **Synchronisation**: the publisher doesn't wait until the work is done, only until the broker has stored the message.

It isn't free. The ledger is updated a little later, so the system is *eventually* consistent. Messages can arrive twice or out of order. And a failure is no longer an exception in my request, it is a message in a queue, which I must monitor."

**Why it works for a junior.** It starts with a problem they know, a function call that has become too expensive, and each term arrives when it is needed. The definition alone ("asynchronous messaging paradigm…") explains nothing to someone who doesn't know it already. Time decoupling depends on the broker: Redis Pub/Sub stores nothing, so a subscriber that is away misses the message.

**Marking.**

- 1 pt: publisher, broker or topic, subscriber.
- 3 pts: space, time and synchronisation, each with a meaning, not only the word.
- 1 pt: one real cost.
- 1 pt: under 90 seconds, with an example, and understandable without other knowledge.

**Usual wrong answers.**

- Naming the three dimensions without explaining them.
- "Pub/Sub makes the system faster." The *request* answers sooner. The complete work takes at least as long.
- Leaving out the cost. For a senior role this is the part they wait for.

**Re-read:** `week4_architecture/02_pubsub_messaging.md` §1.

### B2 — Queue vs topic vs log (5 pts)

**Model answer.**

| | Queue (SQS) | Topic (SNS) | Log (Kafka, Kinesis) |
|---|---|---|---|
| Who gets a message | **One** of the competing consumers | **Every** subscriber gets a copy | Every consumer group; inside a group, one member |
| After reading | Deleted | Nothing kept (standard topics) | Stays for the retention time |
| Replay | No | No | Yes: move the position back |
| Canonical use | Distribute work: create 10,000 receipts | Fan-out: tell three systems | Event backbone, analytics, rebuilding a view |

"A **consumer group** is a set of consumers that share the work of one log. Each partition is assigned to one member of the group, and the group stores its position, the *offset*, per partition. **Inside** a group the log behaves like a queue. **Between** groups it behaves like a topic, because each group reads everything. That is why a log can do the work of both."

**Why, step by step.** The three models answer one question differently: *what happens to a message after somebody has read it?* A queue deletes it, so there is no replay. A log deletes nothing on reading. The consumer only moves its own bookmark, so a new service can start from the beginning without disturbing anyone. The limit of a group follows from the assignment: with 6 partitions, at most 6 members work, and a seventh has nothing to do.

SNS has one exception worth knowing: FIFO topics can archive messages and replay them.

**Marking.**

- 3 pts: 1 per model, with the behaviour and one fitting use.
- 1 pt: inside a group, partitions are divided among the members.
- 1 pt: each group reads everything and has its own offsets.

**Usual wrong answers.**

- "Kafka is a faster queue." A classic consumer group does not delete or acknowledge single messages; it stores a position per partition.
- "More consumers in the group always means more throughput." Not beyond the number of partitions.

**Re-read:** `week4_architecture/02_pubsub_messaging.md` §1.4, §1.5 and §4.3.

### B3 — Delivery guarantees (6 pts)

**Model answer.** "**At-most-once**: acknowledge first, then process. A crash loses the message, which is acceptable for a metric. **At-least-once**: process first, then acknowledge. A crash between the two causes a redelivery, so duplicates happen. This is the practical default, because for a business event a duplicate can be repaired and a loss is silent. **Exactly-once *delivery*** cannot be guaranteed over an unreliable network. If the acknowledgement doesn't arrive, the sender cannot know whether the message was lost or only the answer. It must resend and risk a duplicate, or not resend and risk a loss.

What I can build is an **exactly-once *effect***: at-least-once delivery plus an **idempotent consumer**. The provider's event ID has a unique constraint, and I store it in the *same transaction* as the effect. A second delivery hits the constraint and does nothing. I can't stop duplicates from arriving. I make them harmless."

⚠️ Your CV mentions reliable webhook notifications at Bold, not this mechanism. Say "at Bold" only for the parts that you built or can explain in detail, because the next question will be about the table, the constraint and the transaction. Otherwise say "for payment events I would …".

**Why, step by step.** Crash the consumer at each point:

```text
1 receive   2 BEGIN   3 insert event_id   4 apply effect   5 COMMIT   6 ack

crash before 5:       everything rolls back, the ID too -> redelivery starts clean
crash between 5 and 6: redelivery -> step 3 finds the ID -> skip, only ack
ack before 5 (wrong): the broker forgets the message, the effect is lost for good
```

This is the **Two Generals** situation: over a channel that loses messages, no number of confirmations gives both sides certainty. What about Kafka's "exactly-once semantics"? It is real, but it covers reading from Kafka, processing, and writing back to Kafka. An email or a call to an acquirer is outside, so there you need your own idempotency key.

**Marking.**

- 1.5 pts: the three guarantees, each with when the ack happens or what a crash causes.
- 1 pt: at-least-once is the default, with the reason.
- 1.5 pts: why exactly-once delivery is impossible (the lost ack is ambiguous).
- 1 pt: exactly-once *effect* = at-least-once + idempotent consumer.
- 1 pt: a concrete mechanism: stable event ID, unique constraint, same transaction as the effect.

**Usual wrong answers.**

- "We use SQS FIFO, so we have exactly-once." FIFO removes duplicate *sends* within five minutes. A consumer that crashes before the delete still gets the message again.
- "I check in Redis whether I have seen the ID, then I process." Two consumers can check at the same moment. And if the process dies after the mark in Redis, the effect is lost. The mark and the effect must commit together.
- "The consumer creates an ID for each message." Then a duplicate has a different ID. The producer must create it.

**Re-read:** `week4_architecture/02_pubsub_messaging.md` §2 and §3.4.

### B4 — DLQ (5 pts)

**Model answer.** "A **dead-letter queue** receives a message after N failed attempts. The main flow continues, and the message is kept as evidence. I monitor its **depth** and the **age** of the oldest message, and for payment events I alert when the depth is above zero, because each message there is a payment that somebody is waiting for. A **poison pill** is a message that fails *every* time: invalid JSON, a missing field, a case that the code doesn't handle. Without a limit it is retried for ever. To **redrive**: read the error, fix the bug or the data, test with one message, then move the rest back to the source queue in small batches and watch whether they fail again. This is safe because the consumers are idempotent."

**Why, step by step.** Failures have two kinds with opposite treatments. A *transient* failure (the database restarts) goes away, so retry with a growing delay. A *permanent* failure does not, so attempt 1,000 fails like attempt 1. The consumer often can't tell them apart, so a maximum number of attempts decides (`maxReceiveCount` in SQS). On an ordered partition or message group a poison pill is worse: everything behind it waits.

A side effect to mention: setting one message aside breaks the order. A `refunded` event can overtake its `captured` event. So the handler must check versions, or the key must be stopped until somebody decides.

**Marking.**

- 1 pt: purpose: isolate after N attempts, and preserve for diagnosis.
- 1.5 pts: depth and age, with an alert.
- 1 pt: poison pill = fails deterministically, not by accident.
- 1.5 pts: redrive: fix first, then replay in a controlled way, with idempotent consumers.

**Usual wrong answers.**

- "Then we replay the DLQ automatically every hour." Without a fix, the same messages fail again, and the alarm becomes noise.
- "The DLQ solves the error." It only stores it. Nobody notices without an alert.

**Re-read:** `week4_architecture/02_pubsub_messaging.md` §3.1; `week3_infra/02_aws.md` §2.9.

### B5 — Ordering (4 pts)

**Model answer.** "Global order means one sequence, processed one at a time. That allows no parallel work, so more servers don't help. The compromise is **order per key**: all events of one payment stay in order, and different payments run in parallel. In **Kafka** the unit of order is the partition. The producer sets a key, and the same key goes to the same partition. In **SQS FIFO** it is the message group, set by `MessageGroupId`: the messages of one group are processed in order, and different groups in parallel. The key must match the rule I protect: `payment_id`, if only events of the same payment depend on each other."

**Why, step by step.** Do the arithmetic. At 20 ms per event, one sequence processes 50 events per second, whatever hardware you buy. With 100 independent keys in parallel it is up to 5,000. Three limits to know:

- A **hot key** (one huge merchant as the key) becomes a small global order again.
- In Kafka, changing the **number of partitions** changes the mapping from key to partition, so the order across that moment is not guaranteed.
- Order at the broker is not order in the consumer. If it hands the messages to a thread pool, the order is lost. As a second protection, put a version number in each event and refuse to go backwards.

**Marking.**

- 1 pt: global order = one sequence = no parallelism.
- 1 pt: per-key order as the compromise, with a sensible key.
- 1 pt: Kafka: key → partition.
- 1 pt: SQS FIFO: `MessageGroupId`.

**Usual wrong answers.**

- "Kafka guarantees order." Only inside one partition.
- "I sort by timestamp in the consumer." Clocks of different servers differ, and you never know whether an earlier event is still coming.

**Re-read:** `week4_architecture/02_pubsub_messaging.md` §2.5, §4.3 and §4.4.

### B6 — Outbox (4 pts)

**Model answer.** "It closes the **dual-write** problem: I must change the database *and* publish an event, and no transaction covers both. If I commit and then crash before publishing, the payment is captured and nobody is told. If I publish first and the commit fails, I announced something that never happened. The sequence:

1. In one database transaction, update the payment **and** insert the event into an `outbox` table.
2. Commit. Both rows exist, or neither.
3. A **relay** reads the unpublished rows, sends them to the broker, waits for its confirmation, and marks them as published. It can poll the table, or read the database's change log with a tool such as Debezium (change data capture, CDC).
4. Consumers remove duplicates by event ID, because the relay publishes **at least once**."

**Why, step by step.** Why can it still publish twice? The relay can crash after the send and before the mark. After the restart it sends the row again. You cannot avoid that, because it is the same dual write between broker and database. But the remaining error is now always a *duplicate* and never a *loss*, and duplicates are the problem that you already solved in B3. A detail from people who have built one: do not remember "the last ID I published". IDs are assigned at the insert, not at the commit, so a slow transaction with a lower ID can appear later and would be skipped.

**Marking.**

- 1 pt: dual write, with the failure in at least one order.
- 1 pt: event and state in the **same local transaction**.
- 1 pt: the relay publishes and marks.
- 1 pt: at-least-once, so consumers deduplicate.

**Usual wrong answers.**

- "Publish inside the transaction, before the commit." The broker is not part of the transaction. If the commit fails, the message is already out.
- "Publish in `on_commit`." Better, but a crash between the commit and the callback still loses the event.
- "The outbox gives exactly-once." It gives at-least-once publication.

**Re-read:** `week4_architecture/02_pubsub_messaging.md` §3.2 and §3.3.

---

## Section C (20 pts)

### C1 — Pyramid (5 pts)

**Model answer.**

```text
      /\        E2E          few:   5–10 %, seconds each, the whole system
     /  \       Integration  some:  15–25 %, 10–500 ms, one real dependency
    /____\      Unit         many:  about 70 %, a few ms, my logic only
```

"The percentages are only a rough guide. When the pyramid is upside down, the *ice-cream cone*, the suite takes 40 minutes instead of one or two. A red test says 'something in checkout is broken' instead of naming the rule. Random failures teach people to press 'run again', so real failures are ignored.

**Contract tests** sit beside the integration level. They solve this problem: service A tests against a fake of service B, B renames a field, both test suites are green, and production breaks. With consumer-driven contracts, for example with **Pact**, the consumer writes down the request and the fields it needs. The provider checks this file against its real code in *its own* CI. So the rename fails before the deployment, and nobody has to start both services together."

**Why, step by step.** Time: 1,000 unit tests × 5 ms + 100 integration tests × 200 ms + 5 E2E tests × 12 s = 85 s. Compare 200 E2E tests × 12 s = 40 minutes. Reliability: if each E2E test fails without reason once in 500 runs, all 200 pass with probability 0.998²⁰⁰ ≈ 0.67. So one run in three is red although nothing is broken. The rule that follows: put each check at the lowest level that can find the bug. A wrong SQL statement needs a real database, so it belongs in an integration test. A rounding rule does not.

**Marking.**

- 1.5 pts: three levels in the right order with rough proportions.
- 1.5 pts: inverted: slow, hard to locate the fault, flaky (half a point each).
- 1 pt: contract tests: the problem (a fake that no longer matches the real service).
- 1 pt: contract tests: how it works (consumer states, provider verifies, separately).

**Usual wrong answers.**

- "Contract tests check that the other service works correctly." They check the *form* of the conversation. The provider tests its own logic.
- "E2E tests are bad." A few for the critical journeys are necessary, because only they show that the parts are connected correctly.

**Re-read:** `week4_architecture/03_testing.md` §1 and §2.3.

### C2 — Test doubles (5 pts)

**Model answer.**

- **Stub**: returns prepared answers.
- **Spy**: records the calls, and the test looks at the record afterwards.
- **Mock**: contains the expected calls, and the check of these calls is the test.
- **Fake**: a small working implementation, such as an in-memory repository.

"The **London** school (*mockists*) tests each class alone. It replaces all collaborators with mocks and checks the interactions. The **Detroit** school, also called Chicago or classicist, uses the real collaborators where that is practical and checks the resulting state. Heavy mocking hurts when the tests describe *how* the code works: each refactoring breaks tests although the behaviour is the same. And a mock repeats my belief about the other side, so the tests stay green when the real service behaves differently. I stub inputs, use fakes for storage, and check calls only where the call *is* the requirement, such as 'an event was published'."

**Why, step by step.** Today the service calls `payments.get(id)`. Tomorrow you replace this with `payments.get_many([id])` for speed. The result is identical. A test with `payments.get.assert_called_once_with("p-1")` fails. A test that reads the stored state from a fake repository passes. The first test protects the implementation, the second the behaviour. London style has a real strength too: when you design from the outside inwards, writing the mock first shows which interface you need.

The names come from where the styles grew: London's Extreme Programming groups, and the Chrysler project in Detroit where Extreme Programming began.

**Marking.**

- 2 pts: half a point per double.
- 1.5 pts: London = isolation and interactions; Detroit = real collaborators and state.
- 1.5 pts: when mocking hurts: coupling to the implementation (1), false confidence (0.5).

**Usual wrong answers.**

- "Mock is the general word for all of them." In conversation yes, but the question asks for the difference. A stub *answers*, a mock *checks*.
- "A fake is a stub with more answers." A fake has real behaviour: what you save, you can read again.

**Re-read:** `week4_architecture/03_testing.md` §3.

### C3 — Coverage (4 pts)

**Model answer.**

```python
def unit_price(total: float, qty: int) -> float:
    if qty:
        total = total / qty
    return total


assert unit_price(100, 2) == 50        # this one test runs every line
print(unit_price(100, 0))              # the case that nobody tested
```

```text
100
```

"The test with `qty=2` executes every line, so **line coverage is 100 %**. But the `if` has two exits, and only one was used. With `qty=0` the function returns the total as if it were the price of one piece. It should raise an error. **Branch coverage** counts both exits, reports the missing one, and leads me to the test that finds the bug.

A coverage *target* is a bad KPI (key performance indicator, a number by which people are judged), because it measures that code *ran*, not that anything was *checked*. People reach 90 % with tests that have no assertions. That is Goodhart's law: when a measure becomes a target, it stops being a good measure. I use coverage as a map of what is untested."

**Why, step by step.** Follow the lines: `if` → `total = …` → `return` with `qty=2`. The jump from `if` directly to `return` never happens. The tool `coverage.py` records jumps between lines. That is why the body of the `if` stands on its own line here: written as `if qty: total = total / qty`, both paths have the same line numbers and the tool cannot see the missing one. Turn branches on with `--cov-branch` in `pytest-cov`.

Even 100 % branch coverage would not prove that the results are right. Mutation testing checks that: it changes the code and asks whether a test fails.

**Marking.**

- 1.5 pts: a function where one test reaches 100 % line coverage and a bug remains.
- 1 pt: explains which branch was not taken.
- 1.5 pts: running is not checking (1), Goodhart or tests without assertions (0.5).

**Usual wrong answers.**

- An example whose untested part is on its own line, such as an `else:` block. Line coverage already finds that one.
- "Coverage is useless." Low coverage is a reliable warning. High coverage is not a proof. A *floor* that must not fall is reasonable.

**Re-read:** `week4_architecture/03_testing.md` §5.

### C4 — pytest fixtures (3 pts)

**Model answer.** "A fixture is a function that prepares something. A test asks for it by naming it as a parameter. Compared with `setUp` and `tearDown`: each test gets only what it asks for, fixtures can use other fixtures, they work across files, and the code after `yield` is the teardown, next to the setup, and it runs even if the test fails. `conftest.py` holds fixtures for all tests in its directory tree, without an import, and a deeper `conftest.py` can override them. The scopes are `function` (the default), `class`, `module`, `package` and `session`. The risk of `session` is **shared state**: one test changes the object, and the next test sees the change. Then tests pass alone and fail together, or depend on their order."

**Why, step by step.** `setUp` belongs to a class, so sharing it means inheritance, and all tests of the class pay for everything in it. A fixture is found by name, so it can be combined freely. A `session` scope is right for something expensive that tests don't change: a database *container*. Isolate the *data* per test, with a `function`-scoped fixture that opens a transaction and rolls it back at the end.

**Marking.**

- 1 pt: two advantages over setUp/tearDown (composition, only on request, teardown with `yield`, scope).
- 0.5 pt: `conftest.py`: shared by directory, no import.
- 0.5 pt: at least four of the five scopes.
- 1 pt: shared mutable state, with its symptom.

**Usual wrong answers.**

- "Import the fixtures from `conftest.py`." pytest finds them by itself. An import can register them twice.
- "`session` is always faster, so use it everywhere." Fast tests that depend on each other cost more time than they save.

**Re-read:** `week4_architecture/03_testing.md` §4.3 and §4.6.

### C5 — Determinism (3 pts)

**Model answer.**

| Source | Best way | Tool for code you can't change |
|---|---|---|
| **Time** | Pass a clock: `clock: Callable[[], datetime]`, or pass `now` as an argument | `freezegun`, `time-machine` |
| **Randomness** | Pass a generator: `rng: random.Random`; the test uses `random.Random(42)` | Seed the global generator with `random.seed(42)` |
| **HTTP** | Put the client behind a port and use a fake; test the adapter with a mock *transport* | `respx` (for httpx), `responses` (for requests), `vcrpy` (records a real answer and replays it) |

**Why, step by step.** All three have the same fault: the function has a hidden input. `datetime.now()` is an argument that doesn't appear in the signature, so the test cannot set it. Make it visible, and the test controls it:

```python
from collections.abc import Callable
from datetime import UTC, datetime, timedelta


def is_expired(created: datetime, clock: Callable[[], datetime]) -> bool:
    return clock() - created > timedelta(minutes=15)


created = datetime(2026, 12, 1, 12, 0, tzinfo=UTC)
print(is_expired(created, clock=lambda: created + timedelta(minutes=15)))
print(is_expired(created, clock=lambda: created + timedelta(minutes=15, seconds=1)))
```

```text
False
True
```

The test checks the exact limit, on any day and without `sleep`. In production you pass `lambda: datetime.now(UTC)`. For HTTP, replacing only the transport keeps your own code under test: building the URL, reading the status code, translating errors. Include the timeout as a case.

**Marking.** 1 pt per source: half for the technique (inject it), half for a concrete tool or example.

**Usual wrong answers.**

- "`time.sleep(1)` and a tolerance." Slow, and it still fails on a busy CI machine.
- "The tests call the provider's sandbox." Then your build is red when their sandbox is down. Run a few such tests separately, once a day.
- A fixed seed for security tokens in production code. Tokens come from the `secrets` module, which has no seed.

**Re-read:** `week4_architecture/03_testing.md` §6.

---

## Section D (15 pts)

### D1 — Waterfall (5 pts) ⚠️ free points

**Model answer.** "**Requirements → design → implementation → verification → maintenance.** Each phase is finished and signed off before the next begins. It is a reasonable choice when the requirements are stable and can be known at the start, and when a late change is very expensive: fixed-price contracts, where the specification is the contract; hardware-coupled products; and safety-critical software such as medical or aviation systems, where an authority wants evidence for each requirement.

It has two structural weaknesses. **Feedback arrives at the end**: the users see working software only after everything is built, so a wrong requirement is found when it costs most. And it has **no way to adapt**: learning something new is treated as a deviation that needs a change request, and all integration risk comes together in one big delivery at the end.

I choose by where I can afford feedback. For a fixed-scope compliance integration I would work in phases. For product discovery I would iterate."

**Why, step by step.** A mistake in the requirements of month 1 is found in month 10. By then, design, code and tests are built on it. That is a property of the *order*, not of lazy people. Two details give extra credit. Winston Royce, whose 1970 paper is cited as the origin, presented the pure sequence as risky and recommended a pilot version first. And the **V-Model** is Waterfall with each design phase paired with its test level (requirements with acceptance tests, system design with system tests, component design with integration tests).

**Marking.**

- 1.5 pts: the phases in order, with a sign-off between them.
- 1.5 pts: at least two contexts where it fits, **with the reason**.
- 2 pts: the two weaknesses, 1 each.

**Usual wrong answers.**

- "Waterfall is never right." This is what the question is testing. Without a legitimate use you lose the most important points.
- "The regulator requires Waterfall." Too strong. The standard for medical software, IEC 62304, asks for activities and evidence and leaves the process model open.
- "Weakness: too much documentation." That is a symptom. The structure is the problem: late feedback and expensive change.

**Re-read:** `week4_architecture/04_sdlc_methodologies.md` §1.

### D2 — Scrum vs Kanban (4 pts)

**Model answer.**

| | Scrum | Kanban |
|---|---|---|
| **Cadence** | Fixed sprints, one month or less | Continuous flow |
| **WIP control** (work in progress) | Indirect: what the team selects for the sprint | Direct: a limit per column |
| **Roles** | Product Owner, Scrum Master, Developers | None prescribed |
| **Change policy** | Not during the sprint if it endangers the Sprint Goal | At any time, when a place is free |

"I'd pick **Scrum** for a product team that builds a feature over several weeks, can plan in batches, and benefits from a regular demo to stakeholders. I'd pick **Kanban** where work arrives unpredictably: support, on-call, a platform team. A two-week commitment makes no sense when half of the capacity is interrupts."

From your own experience: your CV names bi-weekly support cycles at Bold. If the planned work there runs in sprints, say so: planned work in sprints, support work that flows like Kanban. That mix is a good example, if it is true for your team.

**Why, step by step.** Why does a WIP limit help? Little's law: average cycle time = work in progress / throughput. A team that finishes 5 items a week with 15 in progress needs 3 weeks per item. With 5 in progress it needs 1 week. The people don't work faster, the items wait less.

**Marking.**

- 2 pts: half a point per dimension.
- 2 pts: one concrete situation for each, with the reason (1 each).

**Usual wrong answers.**

- "Kanban is Scrum without meetings", or "Kanban is a board." Without WIP limits it is a to-do list with columns.
- "In Scrum nothing may change during the sprint." Scope can be renegotiated with the Product Owner, as long as the goal is safe.

**Re-read:** `week4_architecture/04_sdlc_methodologies.md` §2.2 and §2.3.

### D3 — Ceremonies (3 pts)

**Model answer.**

- **Sprint Planning**: agree on a goal and choose the work for it.
- **Daily Scrum** (standup): the *team* checks its progress toward the goal and adjusts the plan for the day.
- **Sprint Review**: show working software to stakeholders and decide together what comes next.
- **Retrospective**: improve *how* the team works, with one or two actions.

Many teams add **backlog refinement**: preparing the coming stories (splitting them, clarifying criteria, estimating) so that planning is short. The Scrum Guide treats it as an ongoing activity, not as an event.

"When standup becomes a report to the lead, people talk *upwards* instead of to each other. They list activities to look busy, nobody listens to the others, and blockers are not mentioned because they sound like failure. The fix: walk the board from right to left and ask for each item 'what does it need to be finished?'. The lead speaks last, or not at all."

**Why, step by step.** Each event exists to inspect one thing and adapt it: planning the goal, the daily meeting the plan, the review the *product*, and the retrospective the *process*. If you remember those four objects, you can't confuse review and retrospective.

**Marking.**

- 2 pts: half a point per event with its purpose.
- 1 pt: what goes wrong with the status report (no coordination, hidden blockers).

**Usual wrong answers.**

- "The review is where we discuss what went badly." That is the retrospective.
- "Standup: yesterday, today, blockers." That is a format. The question asks for the purpose.

**Re-read:** `week4_architecture/04_sdlc_methodologies.md` §2.2.

### D4 — DoR vs DoD (3 pts)

**Model answer.** "The **Definition of Ready** says what a story needs *before* the team starts it: user and reason are clear, acceptance criteria are written, dependencies are known, it is small enough. The Product Owner prepares it and the team agrees on it. The **Definition of Done** says when *any* story is finished. The team owns it, because the team is responsible for the quality. Two items that protect quality: 'the new behaviour has tests and they pass in CI', and 'logs, a metric and an alert exist for the new failure cases'."

**Why, step by step.** Progress items say that something moved: 'merged', 'demoed'. Quality items prevent a hidden cost later: tests, review, security check, migration tested on staging, monitoring. Don't confuse the DoD with **acceptance criteria**. Those belong to one story ("a refund above the captured amount returns 409"), and the DoD applies to all. The DoD is part of Scrum. The DoR is a common addition and is not in the Scrum Guide. Used too strictly, it becomes a small Waterfall gate: "we don't talk until everything is specified".

**Marking.**

- 1 pt: before the start, or at the end, with an example of each.
- 1 pt: owners: Product Owner with the team for the DoR, the team for the DoD.
- 1 pt: two DoD items about quality (0.5 each).

**Usual wrong answers.**

- "Done = the acceptance criteria are met." That covers this story's behaviour, not the general standard.
- DoD items such as "ticket moved to the Done column". That is progress, not quality.

**Re-read:** `week4_architecture/04_sdlc_methodologies.md` §3.2.

---

## Section E (15 pts)

### E1 — Framework identities (5 pts)

**Model answer.** "**Django** is the complete package: ORM, migrations, authentication and an admin interface. **FastAPI** is an API framework on an async base: type hints give validation (Pydantic) and OpenAPI documentation. **Flask** is a small core, and I choose the other parts myself.

- (a) Admin-heavy internal tool: **Django**. The admin alone saves weeks, and users, permissions and migrations exist already.
- (b) Public JSON API with many simultaneous requests: **FastAPI**. While a request waits for I/O, the event loop serves others, and the contract is generated from the code. This holds only if the database driver and the HTTP client are async too.
- (c) 50-line webhook receiver: **Flask**, or FastAPI if I want the payload validated. Django's machinery would be larger than the program."

**Why, step by step.** The reasoning is always "which parts does this problem need, and who already built them?". For (b), be careful with the word *fast*. The framework is a small part of a typical request, and the database takes most of the time. Async helps with **concurrency while waiting**, not with computation. One blocking call inside an `async def` endpoint stops the whole event loop. A good last sentence: "And I'd look at what the team already runs in production. That often decides it."

**Marking.**

- 1.5 pts: half a point per identity.
- 3 pts: 1 per case: half for a defensible choice, half for the reason.
- 0.5 pt: one honest limit (async only helps if the whole path is async; team knowledge).

**Usual wrong answers.**

- "FastAPI, because it is the fastest." Without "the work is I/O and the libraries are async", this is marketing.
- "Django can't do APIs." It does, with Django REST Framework (DRF).
- One framework for all three cases. The question tests whether you match the tool to the need.

**Re-read:** `week4_architecture/06_web_frameworks.md` §1.

### E2 — WSGI vs ASGI (4 pts)

**Model answer.** "Both are interfaces between a Python web server and an application. **WSGI** is synchronous: the server calls the application once per request and gets the response back. One request occupies one worker until it is finished. **ASGI** is asynchronous: the application is a coroutine that *receives and sends events*. One process can keep thousands of connections open.

ASGI had to exist because the WSGI call has the shape 'one request in, one response out'. A WebSocket, where both sides send at any time, doesn't fit into that shape. An idle long-polling client would occupy a whole worker. And a synchronous caller can't `await`.

**gunicorn** is a process manager: it starts worker processes, restarts crashed ones and reloads them. Its classic workers speak WSGI. **uvicorn** is an ASGI server: it runs the event loop and the application. They can be combined, with uvicorn workers under gunicorn. Uvicorn can also start several workers itself."

**Why, step by step.** Compare the signatures:

```text
WSGI:   app(environ, start_response) -> iterable of bytes       one call, one answer
ASGI:   await app(scope, receive, send)                          a conversation of events
```

`receive` can be awaited many times, so a second message from the client has a place. Neither interface uses several CPU cores by itself. For that you start several processes in both worlds. Django supports both (ASGI since 3.0), and FastAPI needs ASGI. Recent gunicorn versions also have their own ASGI worker (`-k asgi`), so "gunicorn is WSGI only" is no longer exact.

**Marking.**

- 1 pt: WSGI: synchronous, one request per worker (or thread).
- 1 pt: ASGI: async, events, many open connections.
- 1 pt: why: WebSockets, long connections or `await` do not fit into WSGI.
- 1 pt: gunicorn manages processes, uvicorn runs ASGI.

**Usual wrong answers.**

- "ASGI is faster." For a CPU-heavy view it is not. It holds more *waiting* connections.
- "WSGI can only handle one request at a time." One per *worker or thread*. With 4 workers and 8 threads each it is 32.

**Re-read:** `week4_architecture/06_web_frameworks.md` §2.

### E3 — Request walk (3 pts)

**Model answer.** "The server calls Django's handler. The request goes through the **middleware** from top to bottom: security, session, CSRF, authentication. The **URL resolver** finds the view. The **view** reads the input, checks permissions, and calls a service with the business rules. The service uses the **ORM**, which sends SQL. The result becomes JSON through a **serializer**, or HTML through a **template**. The response then passes the middleware again, in reverse order.

Cross-cutting concerns, the things that *every* request needs, such as request IDs, logging, timing and authentication, belong in middleware. In views they would be copied into each one, and the next new view would forget them. For an API, permissions and throttling go into DRF's classes, set as defaults."

**Why, step by step.** Middleware is like an onion: each layer calls the next and gets its response back. So a layer can stop a request before the view (401) or measure the total time. The order matters: authentication needs the session, so it comes after it. Business rules belong neither in middleware nor in views, but in a service, because a queue worker or a management command must obey them too.

Database transactions are a special case. `ATOMIC_REQUESTS` wraps each view, but a transaction around the exact service operation is usually better, with emails and events sent after the commit (`transaction.on_commit`) or through an outbox.

**Marking.**

- 1.5 pts: the path in the right order, with the way back through the middleware.
- 0.5 pt: cross-cutting concerns in middleware (or DRF classes, decorators).
- 1 pt: why not in views: duplicated, and forgotten in the next one.

**Usual wrong answers.**

- "Business validation goes into middleware, so it is always applied." It isn't applied in the queue worker, and it ties your rules to HTTP.
- Leaving out the response phase.

**Re-read:** `week4_architecture/06_web_frameworks.md` §4.

### E4 — The blocking view (3 pts)

**Model answer.** "A sync worker handles one request at a time, so 4 workers = 4 requests in progress. Each takes 10 seconds, so the throughput is 4 / 10 = **0.4 requests per second**. Of the 50 users, 4 are served immediately and 46 wait in the queue. The last ones start after 120 seconds and finish after 130. Most have seen a timeout from the proxy by then. The CPU is almost idle, and all other endpoints, `/health` too, wait in the same queue.

Fix 1: take the call out of the request. Enqueue a job, answer `202 Accepted`, and let the client ask for the status or receive a webhook. In any case set a short timeout. Fix 2: add concurrency for waiting, with threads (`--worker-class gthread --threads 8` gives 32 at once) or an async stack from end to end."

**Why, step by step.** 50 users / 4 workers = 12.5, so there are 13 rounds of 10 seconds: the last round starts at 12 × 10 = 120 s. With 32 threads there are 2 rounds, so the last user waits 20 s in total. That is better and still bad, which is why fix 1 comes first. More processes work too, but each costs memory and its own database connections.

⚠️ gunicorn's 30-second worker timeout does not help here. It limits how long *one* request may occupy a sync worker, not how long a request waits in the queue.

**Marking.**

- 1.5 pts: only 4 at a time, the rest queue, with one correct number (0.4 requests/s, or 120–130 s).
- 0.5 pt: the CPU is idle, or other endpoints are blocked as well.
- 1 pt: two fixes (0.5 each).

**Usual wrong answers.**

- "Django is slow, so I'd use FastAPI." The same blocking call in an `async def` endpoint is worse: it blocks one event loop for everybody.
- "Bigger machine." The CPU is not the limit.
- "A cache." Only if the external answer can be reused. It does not help for a payment.

**Re-read:** `week4_architecture/06_web_frameworks.md` §3.

---

## Grading reminder

Section B: 30 points, and B3 (6 points) is the single answer most likely to be re-tested from your original feedback. If it wasn't smooth, redo the rehearsal block of Day 23 (`week4_architecture/02_pubsub_messaging.md` §2.4 and §3.4) *tonight*.

Add the five sections for your score out of 100, and read the verdict in the table of `exams/EXAM_week4.md`.
