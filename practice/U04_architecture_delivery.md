# U4 · Architecture & Delivery — Practice

> Week 4 covers patterns, messaging, testing, process and leadership — topics that are easy to talk about vaguely. The antidote is numbers: how many events a dual write loses when the process dies, how long each layer of the test pyramid takes, how many mutants your "100 % coverage" suite lets survive. You'll also turn one practice project into a STAR story, so the behavioural round is backed by work you just did.

| | |
|---|---|
| **Chapters** | `week4_architecture/01_patterns_solid.md` … `06_web_frameworks.md` |
| **Exam** | `exams/EXAM_week4.md` |
| **Practice day** | P4.1 Outbox under kill -9, P4.2 Poison messages and DLQs, P4.3 Test strategy under fire (short on time: P4.1 + P4.3) |
| **Feeds pypay** | ADR-006 (outbox relay), ADR-007 (transport), ADR-008 (retry scheduling), the test strategy · proofs P4, P6 |
| **Setup** | Compose profiles `mq` (RabbitMQ) and default Postgres; `pika` (or `aio-pika`); `pytest`, `hypothesis`, `mutmut`, `testcontainers`. The commands are at the start of the drills |

---

## Drills

**Before the first drill.** You need `practice-lab/` as described in `practice/00_PRACTICE_SYSTEM.md` §4. Install the packages of this unit once:

```bash
uv add pika django djangorestframework
uv add --dev pytest pytest-cov pytest-randomly hypothesis mutmut "testcontainers[postgres]"
```

`pika` is a Python client for RabbitMQ. `mutmut` creates small bugs in your code and checks whether a test notices them. `testcontainers` starts a Docker container from inside a test. `pytest-randomly` runs the tests in a random order. `pytest-cov` measures coverage.

Create an evidence file for each drill before you start, and write your prediction into it:

```bash
python harness/evidence.py new u04-d4-1 --drill --unit U4 --project D4.1 --title "The cost of adding a payment method"
python harness/evidence.py add u04-d4-1 Hypothesis "if/elif: 3 files, 6 lines; registry: 2 files, 10 lines"
```

Put the code of the drill into the same folder. All commands run from `practice-lab/`, unless a step says otherwise.

**RabbitMQ for D4.2, D4.3, P4.1 and P4.2.** RabbitMQ is a **message broker**: a program that takes messages from producers, keeps them in queues, and gives them to consumers. Start it, and define shortcuts in every new terminal:

```bash
export COMPOSE_PROFILES=mq                                  # makes Compose see the service rabbitmq
alias dc='docker compose -f harness/docker-compose.yml'
alias pg='docker compose -f harness/docker-compose.yml exec postgres psql -U lab'
export DSN=postgresql://lab:lab@127.0.0.1:5432/lab
dc up -d
dc exec rabbitmq rabbitmqctl list_queues name messages_ready messages_unacknowledged
```

- `dc up -d` starts PostgreSQL and RabbitMQ. RabbitMQ needs 10 to 20 seconds. If the last command prints an error, wait and repeat it.
- `messages_ready` counts messages that wait in the queue. `messages_unacknowledged` counts messages that a consumer has received but not confirmed.
- The web interface is at `http://127.0.0.1:15672`, user `guest`, password `guest`. To empty a queue between runs, use `dc exec rabbitmq rabbitmqctl purge_queue NAME`.

**About the numbers in the "Expected results" blocks.** Each block says where its numbers come from: a real run, a run of a small stand-in without RabbitMQ or PostgreSQL, a calculation, or an estimate. Your own measurement is the evidence.

### D4.1 — The cost of adding a payment method
- **After:** `week4_architecture/01_patterns_solid.md`
- **Time:** 45 min · **Type:** measurement · **Tools:** `git diff --stat`
- **Question:** What does the Strategy pattern buy you, in files touched?
- **Predict:** files and lines changed to add "TWINT" to an if/elif fee calculator vs a strategy registry.

**Background.** The **Strategy pattern** puts each variant of a behaviour behind the same interface, so the caller doesn't know which variant it has. A **registry** is a dictionary from a name (`"card"`) to the object that implements it. **Open/closed** is the principle behind it: you add a case by adding code, not by editing code that works. The cost of a design becomes visible when the *second change* arrives, so this drill measures a change, not a design. (More: `week4_architecture/01_patterns_solid.md` §1 and §2.)

**Do**

1. In the folder `u04-d4-1/`, write the if/elif version in three modules, because in a real service the three rules live in different places. The numbers are invented for the exercise:

| Module and function | card | sepa | qr_bill |
|---|---|---|---|
| `fees.py`: `fee(method, amount_minor) -> int` | 1.5% + 10 rappen | 25 rappen | 90 rappen |
| `settlement.py`: `settlement_days(method) -> int` | 2 | 1 | 1 |
| `refunds.py`: `refundable(method, days_since_capture) -> bool` | up to 180 days | up to 56 days | never |

Each function ends with `raise ValueError(method)`. Write one test for each rule. Commit.

2. Add TWINT (1.3%, 1 day, refundable up to 365 days) with its tests. Commit, then count. `--stat` prints one line per changed file, and `HEAD~1` is the commit before the current one:

```bash
git add u04-d4-1 && git commit -m "D4.1 add TWINT to if/elif"
git diff --stat HEAD~1 -- u04-d4-1
```

3. Remove TWINT again: `git revert --no-edit HEAD` creates a commit that undoes the last one.
4. Refactor to a package `methods/`: `base.py` with this interface, one module per method, and the registry in `__init__.py`. Commit.

```python
from typing import Protocol


class PaymentMethod(Protocol):
    def fee(self, amount_minor: int) -> int: ...
    def settlement_days(self) -> int: ...
    def refundable(self, days_since_capture: int) -> bool: ...
```

5. Add TWINT to this version, commit, and count again.
6. Now make the opposite change in both versions: a **fourth rule** for all methods, `max_amount_minor`. Count the files.

**Record:** files/lines changed in each version; tests you had to touch.

| Change | if/elif: files, lines | registry: files, lines | *existing* files edited (if/elif, registry) |
|---|---|---|---|
| add TWINT | | | |
| add a fourth rule | | | |

<details markdown="1">
<summary><strong>Expected results and why</strong> (open after measuring)</summary>

A real run of one such version, without the tests:

| Change | if/elif: files, lines | registry: files, lines | existing files edited |
|---|---|---|---|
| add TWINT | 3 files, 6 lines | 2 files, 11 lines | 3 against 1 |
| add a fourth rule (counted, not run) | 1 new file | 5 files (`base.py` and 4 methods) | 0 against 5 |

- **The registry needs more lines.** The gain is not less code. It is that only one existing file changes, and there you add two lines, an import and a dictionary entry. Nobody has to find the three places.
- **The dangerous error is the forgotten place.** With if/elif, nothing tells you that `refunds.py` also needs a branch. You notice when a customer wants a TWINT refund. With the protocol, a type checker reports a class that lacks a method.
- **The second row turns the result around.** The registry makes new *methods* cheap and new *rules* expensive. The if/elif version does the opposite. So the question is: which kind of change arrives more often?

</details>

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. In the refactored version, the old functions become one line: look up the method in the registry, call it, and turn a `KeyError` into your own error.
2. Annotate the registry as `dict[str, PaymentMethod]`. Then a type checker such as `mypy` compares each class with the protocol.
3. If you test all methods with one parametrized test over `REGISTRY`, a new method gets the general tests for free (for example "a fee is never negative").

</details>

**If it doesn't work:** `git diff --stat` prints nothing → the change is not committed yet, or the path after `--` is wrong.

**Conclude:** a pattern is a bet on the kind of change that will come. Wait for the second or third variant, then refactor with tests as protection.

**Say it:** "Open/closed in practice: with the registry, a new method is one new file and one registration. I measured three existing files edited before and one after. The registry has more lines, and a new rule for all methods becomes more expensive, so I don't start with the pattern. I refactor to it when the second or third variant shows up."

### D4.2 — Lose events with a dual write
- **After:** `week4_architecture/02_pubsub_messaging.md`
- **Time:** 50 min · **Type:** failure-first · **Tools:** RabbitMQ (`--profile mq`), `os._exit`
- **Question:** "Save to the database, then publish the event" — what's wrong with it?
- **Predict:** events lost per 1 000 payments when the process dies at a random point 5 % of the time.

**Background.** A **dual write** changes two systems, here PostgreSQL and RabbitMQ, without one transaction that covers both. If the process dies between the two steps, one system has the change and the other doesn't. No error is logged, because the program that could log it is gone. (More: `week4_architecture/02_pubsub_messaging.md` §3.2.)

**Do**

1. Create the table. `pg lab` opens a database prompt, and `\q` leaves it:

```sql
DROP TABLE IF EXISTS payments;
CREATE TABLE payments (id int PRIMARY KEY, amount_minor bigint NOT NULL);
```

2. Save this helper as `broker.py` (in the folder `u04-d4-2/`). It hides the parts of `pika` that are not the topic:

```python
import json

import pika
from pika.adapters.blocking_connection import BlockingChannel


def open_channel(queue: str) -> BlockingChannel:
    # heartbeat=0 switches off RabbitMQ's "are you alive?" checks. Good for a short experiment only.
    parameters = pika.ConnectionParameters("127.0.0.1", heartbeat=0)
    channel = pika.BlockingConnection(parameters).channel()
    channel.queue_declare(queue, durable=True)      # creates the queue if it doesn't exist
    channel.confirm_delivery()                      # basic_publish now waits for the broker's answer
    return channel


def publish(channel: BlockingChannel, queue: str, event: dict[str, object]) -> None:
    channel.basic_publish(
        exchange="",                                # the default exchange: routing key = queue name
        routing_key=queue,
        body=json.dumps(event).encode(),
        properties=pika.BasicProperties(delivery_mode=pika.DeliveryMode.Persistent),
        mandatory=True,                             # raise if no queue takes the message
    )
```

3. Write `dual.py` with this loop. The file `next.txt` contains the number of the next payment, so a restarted process continues where the dead one stopped:

```text
order, total = command line                          (A or B, 1000)
start = content of next.txt, or 1
for id in start … total:
    write id + 1 into next.txt
    order A:  insert the payment and commit  →  5 %: os._exit(1)  →  publish payment.created
    order B:  publish payment.created  →  5 %: os._exit(1)  →  insert the payment and commit
```

`os._exit(1)` ends the process at once, without `finally` blocks and without closing connections. That is close to a crash. `sys.exit` would clean up first.

4. Run it until it reaches the end. `until COMMAND; do …; done` repeats the command as long as it fails:

```bash
rm -f next.txt && until python u04-d4-2/dual.py A 1000; do echo crashed; done
```

5. Write `compare.py`. It reads all messages from the queue with `channel.basic_get(queue, auto_ack=True)` until it returns `(None, None, None)`, and collects the ids in a set. Print the size of `paid - published` (lost events) and of `published - paid` (phantom events).
6. Empty the table and repeat with order B.

**Record:** DB rows vs events, both orders.

| Order | crashes | payments in the database | events | lost | phantom |
|---|---|---|---|---|---|
| A: commit, then publish | | | | | |
| B: publish, then commit | | | | | |

<details markdown="1">
<summary><strong>Expected results and why</strong> (open after measuring)</summary>

Three runs per order of a stand-in, with SQLite instead of PostgreSQL and a text file instead of the broker. The logic is the same:

| Order | crashes | payments | events | lost | phantom |
|---|---|---|---|---|---|
| A | 49 / 63 / 44 | 1,000 | 951 / 937 / 956 | 49 / 63 / 44 | 0 |
| B | 37 / 43 / 49 | 963 / 957 / 951 | 1,000 | 0 | 37 / 43 / 49 |

- **Every crash between the two steps costs exactly one event** (or creates one phantom). The expected number is 1,000 × 5% = 50.
- **The order only decides which system is wrong.** With A, the payment exists and nobody hears of it. With B, other services hear of a payment that doesn't exist: a ledger books it, a customer gets a mail.
- **Your table looks perfect in case A.** You find the error only if you compare the two systems. Production code rarely does that.

A `try/except` around the publish does not help, because a dead process executes no handler. A retry doesn't help either: after the restart, nobody knows that something is missing. The information "this must still be published" has to survive the crash, so it must be in the database. That is the outbox, which you build in P4.1.

</details>

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. Open the database connection and the channel once at the start, not for each payment.
2. With `psycopg`, use `with conn.transaction():` around the insert. The commit happens at the end of the block, so the crash must come *after* the block.
3. `random.random() < 0.05` is true in 5% of the cases. Don't set a fixed seed, or each restarted process will crash at the same relative position.

</details>

**If it doesn't work:** the loop never ends → `next.txt` is not written before the crash, so each new process dies early again. `AMQPConnectionError` → RabbitMQ is not running or still starting. Many more events than payments → the queue still contains messages of an earlier run; purge it.

**Conclude:** two systems without a shared transaction will disagree. Make one of them the only place where you write, and derive the other from it.

**Say it:** "Two systems, no shared transaction: whichever order I choose, a crash between the steps leaves them disagreeing. I lost N events one way and got N phantom events the other. The outbox puts the event in the same database transaction."

### D4.3 — Acks, prefetch and the consumer that dies
- **After:** `week4_architecture/02_pubsub_messaging.md`
- **Time:** 45 min · **Type:** failure-first · **Tools:** RabbitMQ
- **Question:** What do auto-ack and prefetch actually decide?
- **Predict:** messages lost when a consumer with `auto_ack=True` is killed after receiving 100; throughput with prefetch 1 vs 50.

**Background.** An **acknowledgement** (ack) tells the broker that it may forget a message. With **auto-ack**, the broker counts a message as done when it has *sent* it. With **manual ack**, your code calls `basic_ack` when the work is finished. **Prefetch** is the maximum number of messages that one consumer may have received but not acknowledged. (More: `week4_architecture/02_pubsub_messaging.md` §4.2.)

**Do**

1. Write `publish_n.py`, which publishes 1,000 messages `{"id": 1}` … `{"id": 1000}` to the queue `d43`. Use `broker.py` from D4.2.
2. Write `consumer.py` with this command line: `python consumer.py --ack auto|manual --prefetch N --ms 50 --log FILE`. The central part:

```python
import argparse
import json
import time

from broker import open_channel

parser = argparse.ArgumentParser()
parser.add_argument("--ack", choices=["auto", "manual"], default="manual")
parser.add_argument("--prefetch", type=int, default=1)
parser.add_argument("--ms", type=float, default=50)
parser.add_argument("--log", default="processed.txt")
args = parser.parse_args()
log = open(args.log, "a", buffering=1)              # buffering=1: write after every line


def on_message(ch, method, properties, body: bytes) -> None:
    time.sleep(args.ms / 1000)                      # the "work"
    log.write(f"{json.loads(body)['id']} {method.redelivered}\n")
    if args.ack == "manual":
        ch.basic_ack(method.delivery_tag)           # the tag identifies this delivery on this channel


channel = open_channel("d43")
channel.basic_qos(prefetch_count=args.prefetch)
channel.basic_consume("d43", on_message, auto_ack=args.ack == "auto")
channel.start_consuming()
```

3. **Auto-ack.** Publish 1,000 messages and start the consumer with `--ack auto --log first.txt`. After about five seconds, look at the queue with `rabbitmqctl list_queues …`, then kill the consumer from another terminal: `pkill -9 -f consumer.py`. (`pkill -9 -f TEXT` kills every process whose command line contains the text.) Start a second consumer with `--log second.txt` and count the lines of both files with `wc -l`.
4. **Manual ack.** Delete the log files, purge the queue, and repeat with `--ack manual --prefetch 10`.
5. **Prefetch.** Publish 1,000 messages. Start a fast consumer (`--ms 5`) and a slow one (`--ms 200`) at the same time, first both with `--prefetch 1`, then both with `--prefetch 50`. Note the messages per consumer and the time until the queue is completely empty, including unacknowledged messages.

**Record:** lost messages (auto vs manual); distribution and time for both prefetch values.

| Run | processed by the first | processed by the second | lost | processed twice |
|---|---|---|---|---|
| auto-ack, killed | | | | |
| manual ack, killed | | | | |

| Prefetch | fast consumer | slow consumer | total time |
|---|---|---|---|
| 1 | | | |
| 50 | | | |

<details markdown="1">
<summary><strong>Expected results and why</strong> (open after measuring)</summary>

**Killing the consumer** (follows from RabbitMQ's rules, not measured):

- **Auto-ack: about 900 of 1,000 are lost**, not only the message in progress. Prefetch has no effect with auto-ack, so the broker pushes all 1,000 small messages to the consumer at once and forgets them. `list_queues` shows 0 while the consumer has processed only 100. The rest waits in memory and network buffers and dies with the process.
- **Manual ack: nothing is lost.** The broker notices the broken connection and puts the unacknowledged messages, at most 10, back into the queue. They arrive at the second consumer with `redelivered = True`. At most one message was processed by both consumers: the one that was finished but not yet acknowledged. So the total is 1,000 or 1,001 lines.

**Prefetch** (from a small simulation with the same numbers, without network time):

| Prefetch | fast | slow | total time |
|---|---|---|---|
| 1 | 975 | 25 | 5.0 s |
| 10 | 967 | 33 | 6.6 s |
| 50 | 929 | 71 | 14.2 s |

With prefetch 50, the slow consumer always holds 50 messages. The fast one empties the queue after 4.6 seconds and then has nothing to do, while the slow one still works on its 50: 50 × 200 ms = 10 s. A message at the end of a slow consumer's buffer waits although another consumer is free.

Why not always 1? With prefetch 1, the consumer waits one network round trip after each message. If the work takes 0.2 ms and the round trip 1 ms, it is idle most of the time. In step 5 the work is so long that you don't see this cost. Repeat the fast consumer alone with `--ms 0` and prefetch 1 against 50 to see it.

</details>

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. `python` puts the folder of the script on the import path, so `from broker import …` needs a copy of `broker.py` next to `consumer.py`.
2. To measure the total time, let each consumer write a timestamp in every line. The difference between the first and the last timestamp of both files is the time.
3. Which messages were processed twice? `sort first.txt second.txt | cut -d' ' -f1 | uniq -d` prints ids that appear more than once.

</details>

**If it doesn't work:** the second consumer gets messages after the auto-ack kill → a few may still have been in the queue if your messages are large; compare the total with 1,000. Both consumers get equal shares with prefetch 1 → check that `basic_qos` is called *before* `basic_consume`.

**Conclude:** the moment of the ack is the moment when responsibility changes hands. Ack after the work, and make the work repeatable.

**Say it:** "Auto-ack means the broker forgets the message on delivery. I killed a consumer after 100 of 1,000 messages and lost all the others, because they were already in its buffer. Manual ack after the work gives at-least-once, so the handler must be idempotent. Prefetch is the in-flight window: high is good for short tasks, but a slow consumer then holds messages that a free one could take."

### D4.4 — The pyramid, timed
- **After:** `week4_architecture/03_testing.md`
- **Time:** 50 min · **Type:** measurement · **Tools:** `pytest --durations`, `hypothesis`
- **Question:** What does each layer of tests cost, and what does it catch?
- **Predict:** ms per test for a domain unit test, a Postgres integration test, and an HTTP end-to-end test of the same rule ("can't capture more than authorized").

**Background.** The **test pyramid** is a rule for how many tests you have of each kind: many fast tests of the domain, fewer that use a real database, and very few that go through the whole system. The reason is cost, and this drill measures it. A **flaky** test sometimes passes and sometimes fails with the same code. A **property-based test** states a rule for all inputs, and the library Hypothesis searches for an input that breaks it. (More: `week4_architecture/03_testing.md` §1 and §5.)

**Do**

1. Build the smallest version of the rule in three layers, in the folder `u04-d4-4/`:

```text
domain.py       Payment(authorized_minor, captured_minor), capture(amount) raises CaptureExceedsAuthorization
repository.py   capture(conn, payment_id, amount):
                UPDATE payments SET captured_minor = captured_minor + :a
                WHERE id = :id AND captured_minor + :a <= authorized_minor   → 0 rows: raise the same error
api.py          POST /payments/{id}/capture  {"amount": n}   → 200, or 409 if the error is raised
```

The table, which you create once with `pg lab`:

```sql
DROP TABLE IF EXISTS payments;
CREATE TABLE payments (
    id               int    PRIMARY KEY,
    authorized_minor bigint NOT NULL,
    captured_minor   bigint NOT NULL DEFAULT 0
);
```

2. Write the same three tests for each layer, in `test_domain.py`, `test_repository.py` and `test_e2e.py`: capture less than authorized, exactly the authorized amount, and one rappen more. The database tests use the real PostgreSQL from `DSN`, each in a transaction that is rolled back. The end-to-end tests call the running API with `httpx`. Start it yourself with `uvicorn api:app --app-dir u04-d4-4 --port 8000`.
3. Measure. `--durations=0` lists the time of every test, and `-vv` shows also those below 5 ms:

```bash
python -m pytest u04-d4-4/test_domain.py --durations=0 -vv
python -m pytest u04-d4-4/test_repository.py --durations=0 -vv
python -m pytest u04-d4-4/test_e2e.py --durations=0 -vv
```

pytest rounds to 10 ms, so the domain tests show `0.00s`. For a real number, put a loop of 10,000 repetitions into one test and divide.

4. Look for flaky tests: `for i in $(seq 20); do python -m pytest -q u04-d4-4 || echo "FAIL $i"; done`. `pytest-randomly` changes the order each time, which shows tests that depend on each other. (`-p no:randomly` switches it off.)
5. Copy `money.py` from P0.1. Write a Hypothesis test: for any amount and any list of weights, the sum of `allocate` equals the amount. `week4_architecture/03_testing.md` §5.3 has the form. Then break `allocate` on purpose, by rounding each share separately, and run the test again.

**Record:** ms/test per layer; flake count; the counterexample Hypothesis found.

| Layer | call time per test | setup and start time | flakes in 20 runs | a bug that only this layer finds |
|---|---|---|---|---|
| domain | | | | |
| repository | | | | |
| end to end | | | | |

<details markdown="1">
<summary><strong>Expected results and why</strong> (open after measuring)</summary>

Estimates, not measured. The distances between the layers are the point:

| Layer | call time per test | setup and start time | a bug that only this layer finds |
|---|---|---|---|
| domain | about 0.001 ms | none | none, but it names the broken rule exactly |
| repository | 1–10 ms | 50 ms to connect, seconds if a container starts | `<` instead of `<=` in the SQL, a missing column |
| end to end | 5–30 ms | 1–3 s until the server runs | wrong route, wrong status code, JSON field with another name |

- The domain test is thousands of times faster, because it makes no system call. The other layers wait for the network and the database.
- For a suite of 2,000 tests, 5 ms per test is 10 s and 0.001 ms is nothing. The *setup* often costs more than the tests.
- **Note that the rule now exists twice**, in `domain.py` and in the `WHERE` clause. The domain test can't see an error in the SQL. That is why you need some tests at the second layer, for the boundary at least.
- **Hypothesis** reduces the failing input to something very small, typically an amount of 1 and two equal weights: each share is 0.5, both are rounded to 0, and one rappen is lost.

</details>

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. A fixture for the rollback: open the connection, `yield` it to the test, then call `conn.rollback()` and close it. The repository must not commit by itself.
2. The end-to-end test needs its own payment. Insert it with a committed transaction and a new id, for example from a sequence, so that tests don't share data.
3. `st.lists(st.integers(min_value=1, max_value=100), min_size=1, max_size=6)` generates weights.

</details>

**If it doesn't work:** the end-to-end test doesn't find the payment → the repository fixture has rolled it back; the API uses another connection and sees only committed rows. All three files fail with `ModuleNotFoundError` → use `python -m pytest` with the path, as shown.

**Conclude:** put a rule where its test is cheapest, and prove at the next layer only what the lower one can't see.

**Say it:** "Same rule, three layers: N ms, M ms, K ms. I put business rules in fast domain tests, prove the wiring with a few integration tests against a real database, and keep end-to-end to the critical paths."

### D4.5 — Mutants your coverage missed
- **After:** `week4_architecture/03_testing.md`
- **Time:** 45 min · **Type:** failure-first · **Tools:** `mutmut`
- **Question:** Does 100 % line coverage mean the tests check anything?
- **Predict:** surviving mutants in your Money module with its current tests.

**Background.** **Line coverage** is the share of lines that ran during the tests. A test without a single `assert` can reach 100%. **Mutation testing** changes one small thing in your code, for example `<=` to `<`, and runs the tests. This changed copy is a **mutant**. If a test fails, the mutant is *killed*. If all pass, it *survived*, and you have found a bug that nobody would notice. (More: `week4_architecture/03_testing.md` §5.3.)

**Do**

1. `mutmut` wants the code and the tests in separate folders. Give it a small project of its own:

```bash
mkdir -p u04-d4-5/src u04-d4-5/tests
cp p0-1-money/money.py u04-d4-5/src/
cp p0-1-money/test_money.py u04-d4-5/tests/
```

2. Save this as `u04-d4-5/pyproject.toml`. `source_paths` is the code to change, and `pythonpath` lets the tests import `money`:

```toml
[project]
name = "money-mutants"
version = "0.1.0"
requires-python = ">=3.12"

[tool.pytest.ini_options]
pythonpath = ["src"]
testpaths = ["tests"]

[tool.mutmut]
source_paths = ["src/"]
pytest_add_cli_args_test_selection = ["tests/"]
```

3. Run the normal tests with coverage first. `term-missing` prints the numbers of the lines that did not run:

```bash
cd u04-d4-5
python -m pytest -q --cov=money --cov-report=term-missing
```

4. Run the mutants, still in this folder:

```bash
mutmut run
mutmut browse
```

`mutmut run` prints one counter per result: 🎉 killed, 🙁 survived, 🫥 no test reaches this code, ⏰ too slow (often an endless loop, which counts as noticed). `mutmut browse` opens a list in the terminal. Select a survivor to see its change as a diff.

5. For each survivor, decide: is a test missing, or is the mutant **equivalent**? An equivalent mutant behaves exactly like the original, so no test can kill it. Add the missing assertions and run again. At the end, go back to `practice-lab/` with `cd ..`.

**Record:** coverage %, mutants killed/survived before and after.

| | line coverage | mutants | killed | survived | of these equivalent |
|---|---|---|---|---|---|
| tests as they are | | | | | |
| after your new tests | | | | | |

<details markdown="1">
<summary><strong>Expected results and why</strong> (open after measuring)</summary>

An example with one `Money` module and the six example tests of P0.1. A small mutation program that changes only operators and numbers was used instead of `mutmut`, so you will see more mutants:

| | mutants | survived |
|---|---|---|
| the six tests of P0.1 | 37 | 15 |
| after seven more tests | 37 | 4 |

The survivors of the first run show what nobody had asked: multiplication was never tested, negative amounts were never tested, `allocate` with a zero or negative weight was never tested, and no test said *which* share gets the extra rappen.

The four that remained are instructive. Two changed `"-" if amount < 0` so that zero prints as `-0.00`. A test for `"0.00"` kills both. One changed the number of decimals of EUR, which no test had used. The last one changed the calculation of the remainders, and the examples happened to give the same shares. More varied weights kill it.

So 100% is not the goal. The goal is that you can explain every survivor.

</details>

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. Most survivors sit on boundaries. For each `<` or `<=` in your code, write one test exactly at the limit and one directly next to it.
2. A test that only checks `sum(parts) == total` accepts any distribution. Add one with the exact expected list, for example 100 split by `[1, 1, 1]`.
3. Changed error messages are mutants too (`"XXtoo many decimalsXX"`). Decide whether the text matters. If not, ignore these survivors.

</details>

**If it doesn't work:** the first test run of `mutmut` fails → run `pytest` in the same folder; it must be green before mutants make sense. A method produces no mutants → depending on the version, `mutmut` skips decorated functions such as class methods; move the body into a module-level function and call it from the method. Results look old → delete the folder `mutants/` and run again. Older texts show `--paths-to-mutate`, `mutmut results` and `mutmut show ID`: that is version 2, and version 3 is configured as above.

**Conclude:** coverage finds code that is *not* tested. Only a deliberately broken version tells you whether the rest is checked.

**Say it:** "Coverage says the line ran; mutation testing says a test would notice if it were wrong. At 100 % coverage I still had N surviving mutants, mostly boundary conditions I never asserted. I use it on the code that handles money, not on the whole repository, because it is slow."

### D4.6 — Count queries in a DRF/Django view
- **After:** `week4_architecture/06_web_frameworks.md`
- **Time:** 45 min · **Type:** failure-first · **Tools:** Django + DRF, `assertNumQueries`
- **Question:** Why is the list endpoint slow when the serializer looks innocent?
- **Predict:** queries for listing 100 payments with a nested merchant serializer.

**Background.** **DRF** (Django REST Framework) turns model objects into JSON with **serializers**. A *nested* serializer puts a related object inside another one. Django loads related objects only when they are used, one at a time. So one query for the list becomes one more query for each row: the **N+1 problem**. `select_related` loads a foreign key with a JOIN in the first query. `prefetch_related` loads a list of related objects with one additional query. (More: `week4_architecture/06_web_frameworks.md`, "The ORM's N+1 — and the two fixes".)

**Do**

1. Create the project. SQLite is fine, because only the number of queries matters:

```bash
mkdir -p u04-d4-6 && cd u04-d4-6
django-admin startproject shop .
python manage.py startapp payments
```

2. Add `"rest_framework"` and `"payments"` to `INSTALLED_APPS` in `settings.py` (in the folder `shop/`). Save the models as `models.py` (in the folder `payments/`), and create the tables' description with `python manage.py makemigrations`:

```python
from django.db import models


class Merchant(models.Model):
    name = models.CharField(max_length=100)


class Payment(models.Model):
    merchant = models.ForeignKey(Merchant, on_delete=models.PROTECT, related_name="payments")
    amount_minor = models.BigIntegerField()


class Refund(models.Model):
    payment = models.ForeignKey(Payment, on_delete=models.PROTECT, related_name="refunds")
    amount_minor = models.BigIntegerField()
```

3. Write `MerchantSerializer` and `PaymentSerializer` (both `ModelSerializer`), with `merchant = MerchantSerializer(read_only=True)` in the second one. Write a `ListAPIView` with `queryset = Payment.objects.all()`, and connect it to `/payments/`.
4. Save the test as `tests.py` (in the folder `payments/`) and run it with `python manage.py test`:

```python
import time

from django.test import TestCase

from payments.models import Merchant, Payment


class PaymentListTests(TestCase):
    @classmethod
    def setUpTestData(cls) -> None:
        merchants = [Merchant.objects.create(name=f"shop-{n}") for n in range(20)]
        Payment.objects.bulk_create(
            Payment(merchant=merchants[n % 20], amount_minor=1000 + n) for n in range(100)
        )

    def test_number_of_queries(self) -> None:
        with self.assertNumQueries(1):
            response = self.client.get("/payments/")
        self.assertEqual(len(response.json()), 100)

    def test_time(self) -> None:
        start = time.perf_counter()
        for _ in range(20):
            self.client.get("/payments/")
        print(f"\n{(time.perf_counter() - start) / 20 * 1000:.1f} ms per request")
```

5. Read the failure. It contains the number and the text of all queries. Fix the queryset of the view, and run again.
6. Add a list of refunds to `PaymentSerializer`, with a nested `RefundSerializer(many=True, read_only=True)`. The test fails again. Fix this one too, and change the expected number in the test. Then go back to `practice-lab/` with `cd ..`.

**Record:** queries and ms before/after.

| Version | queries | ms per request |
|---|---|---|
| nested merchant, `objects.all()` | | |
| with `select_related` | | |
| plus refunds, not prefetched | | |
| plus refunds, with `prefetch_related` | | |

<details markdown="1">
<summary><strong>Expected results and why</strong> (open after measuring)</summary>

The counts follow from Django's rules:

| Version | queries | why |
|---|---|---|
| nested merchant, `objects.all()` | 101 | 1 for the payments + 1 per payment |
| with `select_related` | 1 | a JOIN brings the merchant's columns along |
| plus refunds, not prefetched | 101 | 1 + 1 per payment for its refunds |
| plus refunds, with `prefetch_related` | 2 | one more query with `WHERE payment_id IN (…)` |

- It is 101 and not 21, although there are only 20 merchants. Each payment object loads its own merchant. Django does not keep a common store of loaded objects.
- In the test, a query costs perhaps 0.1 ms, because SQLite runs inside the same process. In production each one also needs a network round trip. With 1 ms, 100 extra queries are 100 ms on every request.
- If you switch on pagination, add one query for the `COUNT(*)`.

</details>

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. The fix belongs in the view (`queryset = Payment.objects.select_related("merchant")`), not in the serializer. The serializer only reads attributes.
2. The rule for the choice: one related object → `select_related`, a list of related objects → `prefetch_related`.
3. Without `related_name="refunds"`, the reverse relation would be called `refund_set`.

</details>

**If it doesn't work:** `TemplateDoesNotExist: rest_framework/api.html` → `"rest_framework"` is missing in `INSTALLED_APPS`. `no such table` → you forgot `makemigrations`; the test runner applies the migrations itself. A `404` → check the slash at the end of the URL.

**Conclude:** a serializer is code that runs queries. Pin the number of queries for every list endpoint, so that a new field can't change it silently.

**Say it:** "Nested serializers trigger a query per row unless the queryset prefetches. I pin query counts in tests, so a harmless-looking field can't reintroduce N+1."

### D4.7 — Estimate, then measure your estimate
- **After:** `week4_architecture/04_sdlc_methodologies.md` and `05_leadership_star.md`
- **Time:** 30 min (+5 min after the practice day) · **Type:** calibration · **Tools:** your evidence files
- **Question:** How good are your estimates, and what story does this unit give you?
- **Predict:** before the practice day, estimate each project in hours as a range (best / likely / worst).

**Background.** An estimate as a single number hides its uncertainty. A **three-point estimate** has a best, a likely and a worst case. Its mean is (best + 4 × likely + worst) / 6. **Calibration** means that you compare estimates with reality and learn your personal factor. **STAR** is a form for stories in interviews: Situation, Task, Action, Result. (More: `week4_architecture/04_sdlc_methodologies.md` §2.5 and `week4_architecture/05_leadership_star.md` §2.)

**Do**

1. Write the three ranges in `estimates.md` now. Read the project first, and split it into its parts (build the wrong way, break it, decide, fix, measure, write up). Estimate the parts, not the whole. Commit the file, so that you can't change it afterwards.
2. After the practice day, record actual time and compute actual ÷ likely.
3. Draft a STAR story from P4.1 or P4.3: Situation (dual writes lose events), Task, Action (what you measured and decided), Result (numbers).

**Record:** the three ratios; the STAR draft (≤ 200 words).

| Project | best | likely | worst | mean | actual | actual ÷ likely | inside the range? |
|---|---|---|---|---|---|---|---|
| P4.1 | | | | | | | |
| P4.2 | | | | | | | |
| P4.3 | | | | | | | |

<details markdown="1">
<summary><strong>How to read your result</strong> (open after the practice day)</summary>

An example of the calculation with invented numbers: best 2 h, likely 2.5 h, worst 5 h gives a mean of (2 + 10 + 5) / 6 = 2.8 h. If you needed 3.75 h, the ratio is 3.75 / 2.5 = 1.5, and the result was inside the range.

- **Ratios of 1.3 to 1.6, all in the same direction:** you are optimistic by a stable factor. Multiply your next likely value by it.
- **Ratios in both directions:** the problem is not optimism. You didn't know the work well enough. Split it further, or try the unknown part for 30 minutes before you estimate.
- **Outside your own worst case:** your ranges are too narrow. Ask "what would make this take twice as long?" before you write the third number.
- Three values are a beginning, not statistics. Keep the table and add every practice day.

Look at *which part* took longer. It is often not the code but the setup, the measuring or the writing, and people forget to estimate these.

</details>

<details markdown="1">
<summary><strong>A frame for the STAR draft</strong></summary>

```text
S  I was building a payment service as a practice project. It saved a payment and then published an event.
T  I wanted to know whether events can get lost, and to fix it without a distributed transaction.
A  I killed the process under load N times and compared the table with the received events. …
   I considered A, B and C. I chose … because …, and accepted … as the cost.
R  Before: N lost of M. After: 0 lost, K duplicates, all absorbed by the inbox. …
   What I would do differently: …
```

Say honestly that it was a practice project. The interviewer wants to see how you decide, and invented production experience falls apart at the second question.

</details>

**Conclude:** an estimate gets better through feedback, not through more thinking.

**Say it:** "I estimate in ranges and track my ratio — on this unit I was at ×N. And here's a recent example of a decision I made with evidence…"

---

## Practice day

The setup is the one from the start of the drills: `dc up -d` with `COMPOSE_PROFILES=mq`, and `DSN` in every terminal. Read each project once completely before you begin. The times contain the writing of the evidence file.

### P4.1 — Outbox vs dual write under kill -9
- **Type:** failure-first + strategy comparison · **Time:** 150 min · **Tools:** `chaos.py`, `hammer.py`, `invariants.py`, RabbitMQ
- **Question:** "How do you reliably publish an event when you write to the database?"
- **Hypothesis to write first:** lost events per 10 000 payments for dual write vs outbox, with the API killed every 20 s; duplicate deliveries with the outbox.

**Background.** Drill D4.2 crashed the program on purpose between two steps. Here a real service runs under load, and `kill -9` hits it at a random moment. The **transactional outbox** writes the event as a row into a table `outbox`, in the same transaction as the payment. A separate process, the **relay**, reads the rows, publishes them and marks them as published. If the relay dies between publishing and marking, it publishes again after the restart. So consumers get some events twice, and they need an **inbox**: a table of event ids that they have already processed. (More: `week4_architecture/02_pubsub_messaging.md` §3.2 to §3.4.)

**Prepare** (15 min)

1. Save this as `schema.sql` (in the folder `p4-1-outbox/`) and load it before **every** run:

```sql
DROP TABLE IF EXISTS payments, received_events;
CREATE TABLE payments (
    id            uuid        PRIMARY KEY,          -- also the event id in this experiment
    amount_minor  bigint      NOT NULL,
    created_at    timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE received_events (                      -- every delivery, duplicates included
    delivery_id   bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    event_id      uuid        NOT NULL,
    received_at   timestamptz NOT NULL DEFAULT clock_timestamp()
);
```

```bash
dc exec -T postgres psql -U lab lab < p4-1-outbox/schema.sql
dc exec rabbitmq rabbitmqctl purge_queue payments
```

Before the first run, the queue doesn't exist yet and `purge_queue` prints an error. That is fine.

`clock_timestamp()` is the real time at that moment. `now()` would be the start of the transaction, which is less exact for measuring a delay.

2. Copy `broker.py` from D4.2. FastAPI runs `def` handlers in a pool of 40 threads, and a `pika` connection must not be shared between threads. This gives each thread its own channel:

```python
import threading

from pika.adapters.blocking_connection import BlockingChannel

from broker import open_channel

_local = threading.local()                          # an object with separate attributes per thread


def channel_for_this_thread(queue: str) -> BlockingChannel:
    channel = getattr(_local, "channel", None)
    if channel is None or channel.is_closed:
        channel = _local.channel = open_channel(queue)
    return channel
```

3. The harness has no Compose service for *your* API. Let a loop in the shell restart it whenever it dies, like a supervisor does in production:

```bash
while true; do uvicorn service:app --app-dir p4-1-outbox --port 8000 --log-level warning; sleep 1; done
```

To stop it, close the terminal, or press `Ctrl-C` twice.

**Build the wrong way** (25 min). `POST /payments` inserts and then publishes to RabbitMQ (dual write). A consumer records every event id in Postgres (`received_events`).

```text
POST /payments {"amount": n}:
    id = uuid4()
    with a transaction: INSERT INTO payments
    publish {"event_id": id} to the queue "payments"      ← after the commit
    return 201 {"id": id}

consumer.py (manual ack, prefetch 50):
    for each message: INSERT INTO received_events, commit, then ack
```

Commit and tag it `p4.1-wrong`.

**Break it** (20 min). Start API and consumer. In a third terminal, start the load in the background and kill the API five times:

```bash
python harness/hammer.py http://127.0.0.1:8000/payments -X POST -d '{"amount": 100}' --idem unique -c 20 --rps 200 -t 120 &
for i in 1 2 3 4 5; do sleep 20; pkill -9 -f "uvicorn service:app"; done
wait
```

- `--rps 200` sends 200 requests per second, whatever the service does. Without it, the 20 workers would send thousands of failing requests per second while the API is down.
- `pkill -9 -f` kills the process whose command line contains the text. `-9` is the signal SIGKILL: the process can't react to it.
- If your API runs in a container, use `docker compose kill api` and `docker compose start api` instead.

Compare `payments` with `received_events` (count and a set difference). Wait until the queue is empty first:

```sql
SELECT count(*) AS payments FROM payments;
SELECT count(*) AS deliveries, count(DISTINCT event_id) AS events FROM received_events;
SELECT count(*) AS lost FROM payments p
 WHERE NOT EXISTS (SELECT 1 FROM received_events r WHERE r.event_id = p.id);
SELECT count(DISTINCT event_id) AS phantom FROM received_events r
 WHERE NOT EXISTS (SELECT 1 FROM payments p WHERE p.id = r.event_id);
```

You will probably find **very few** lost events. Don't conclude that the design is fine. Add `time.sleep(0.02)` between the commit and the publish, and run again. Then write down a formula for the number of lost events from the request rate, the length of the gap and the number of kills.

One more test without any crash: `python harness/chaos.py docker pause rabbitmq --duration 30 --file harness/docker-compose.yml` during a run. What does the client see, and what is lost?

**Decisions you make live**

1. Relay: polling with `FOR UPDATE SKIP LOCKED` (batch size? interval?), LISTEN/NOTIFY to wake it, or logical decoding (Debezium) — ADR-006.
2. Several relay instances: duplicates and ordering per aggregate — acceptable? How do consumers dedupe (inbox)?
3. Marking published: delete, `published_at`, or a high-water mark?
4. Outbox table growth and cleanup.

The terms: `LISTEN`/`NOTIFY` is PostgreSQL's built-in signal between connections; it can wake the relay, but it is not stored. **Logical decoding** reads committed changes from PostgreSQL's log, and **Debezium** is a program that does this and publishes them. A **high-water mark** is "the last id that I published".

**Fix and re-measure** (60 min). Outbox row in the same transaction; relay process (also killed by chaos); consumer with an inbox table. Measure: lost (must be 0), duplicates delivered (expected > 0 — prove the inbox absorbs them), publish latency p50/p99 from commit to consume.

1. Write the tables `outbox` and `inbox` yourself and add them to `schema.sql`. For the measurement you also need a table for the *effect*, for example `ledger_entries(event_id, amount_minor)` **without** a unique constraint, so that a double booking would be visible.
2. The relay, as pseudocode:

```text
loop:
    begin
        rows = SELECT … FROM outbox WHERE published_at IS NULL ORDER BY id LIMIT 100 FOR UPDATE SKIP LOCKED
        publish each row, wait for the confirm
        UPDATE outbox SET published_at = clock_timestamp() WHERE id = ANY(ids)
    commit
    if there were no rows: sleep 200 ms
```

3. The consumer: one transaction with the insert into `received_events`, the insert into `inbox` with `ON CONFLICT DO NOTHING`, and the ledger entry only if the inbox insert created a row. Ack after the commit.
4. Run the relay in a restart loop too, and kill both processes: `pkill -9 -f "uvicorn service:app"; pkill -9 -f relay.py`. Kill them at different moments as well.
5. Measure the delay between commit and first delivery. `percentile_cont(0.99) WITHIN GROUP (ORDER BY x)` is the 99th percentile of `x`:

```sql
SELECT percentile_cont(0.50) WITHIN GROUP (ORDER BY d) AS p50,
       percentile_cont(0.99) WITHIN GROUP (ORDER BY d) AS p99
FROM (SELECT extract(epoch FROM min(r.received_at) - p.created_at) * 1000 AS d
      FROM payments p JOIN received_events r ON r.event_id = p.id
      GROUP BY p.id, p.created_at) AS delays;
```

**Failure cases to provoke:** two relays without `SKIP LOCKED` (blocking or double publish?); relay dead for 60 s then restarted (backlog drain time); RabbitMQ down for 30 s (`chaos.py docker pause rabbitmq --duration 30`).

For the backlog, look every second: `SELECT count(*) FROM outbox WHERE published_at IS NULL`. Calculate the drain time before you measure it:

```text
backlog    = rate × outage                      = 200/s × 60 s = 12,000 events
drain time = backlog / (relay speed − rate)     = 12,000 / (800 − 200) = 20 s   for a relay with 800/s
```

If the relay is slower than the incoming rate, the backlog never drains. So measure your relay's maximum speed.

**Record**

| Strategy | payments | lost | duplicates delivered | duplicates applied | latency p50 / p99 |
|---|---|---|---|---|---|
| dual write, API killed 5× | | | | | |
| dual write + 20 ms gap | | | | | |
| dual write, broker paused 30 s | | | | | |
| outbox, API and relay killed 5× | | | | | |
| outbox, broker paused 30 s | | | | | |

"Duplicates applied" is the number of events with more than one row in `ledger_entries`.

<details markdown="1">
<summary><strong>Expected results and why</strong> (open after measuring)</summary>

From a run of a stand-in with the real `hammer.py` and five kills in 20 seconds: a small Python HTTP server, SQLite, and a file instead of RabbitMQ.

| Strategy | payments | lost | duplicates delivered |
|---|---|---|---|
| dual write, 3 ms between commit and publish | 3,486 | 3 | 0 |
| dual write, 20 ms | 3,484 | 20 | 0 |
| outbox, both processes killed | 3,482 | 0 | 6 |

**The formula: lost ≈ rate × gap × kills.** 200/s × 0.003 s × 5 = 3, and 200/s × 0.02 s × 5 = 20. This is the most useful result of the project. The loss is tiny, so no test and no dashboard shows it. But it happens at every deployment that kills a process and at every crash, and each lost event is one customer's money.

- **The client's view:** in each run `hammer.py` also counted about 100 `disconnected` requests: 20 open connections × 5 kills. Their outcome is unknown. With the 20 ms gap, the database had 21 more payments than the client had received `201` answers.
- **The paused broker is worse than a crash** (reasoning, not measured). The payment is committed, then the publish waits for a confirm that doesn't come. All 20 connections of `hammer.py` hang within a fraction of a second, so for 30 seconds nobody can pay. After 10 seconds `hammer.py` counts them as `timeout`, although these payments are in the database. A slow side system has taken down your payments. If you add a timeout to the publish, requests finish again, but each payment of these 30 seconds loses its event.
- **Outbox, broker paused:** the API notices nothing. The outbox grows to about 6,000 rows (200/s × 30 s) and drains afterwards.
- **Duplicates:** at most one batch for each kill of the relay, because everything since the last commit is sent again. A batch of 100 means up to 100 duplicates per kill; on average it is about half a batch if the relay is always busy, and only a few if it is mostly idle, as here.
- **Latency** (calculated): with an interval of 200 ms, an event waits 0 to 200 ms, so p50 is about 100 ms plus the time for sending, and p99 a little above 200 ms.

**Two relays without `SKIP LOCKED`:** with plain `FOR UPDATE`, the second relay waits for the first one's commit. It then checks its rows again, finds that they are now published, and gets an empty or smaller batch. Nothing is sent twice, but the second relay adds no speed. Without any lock, both read the same rows and publish everything twice.

</details>

<details markdown="1">
<summary><strong>Model answers for the decisions</strong> (open after writing yours)</summary>

1. **Polling**, batch 100, interval 200 ms. It needs no new infrastructure, and a query on a partial index over unpublished rows is cheap. Add `NOTIFY` only if 200 ms is too slow, and keep the polling, because a notification is lost if nobody listens at that moment. Debezium is worth it when many tables or services need events, or when you already run Kafka.
2. **One active relay** as long as it is fast enough; order is then kept. With several, two events of the same payment can be published in the wrong order. Then either divide the work by `aggregate_id`, or make the consumers independent of the order. Duplicates are always possible, so the inbox is needed in every variant.
3. **`published_at`.** It keeps a history for debugging. Deleting is fine too and keeps the table small. A high-water mark is wrong: ids are given at `INSERT` and become visible at `COMMIT`, so a slow transaction with a smaller id is skipped for ever.
4. Delete published rows older than some days in small batches, or partition by day and drop old partitions. Alert on the *age* of the oldest unpublished row, not on the number of rows.

</details>

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. In the relay, one connection with `with conn.transaction():` around select, publish and update. If publishing raises an exception, the transaction rolls back and the rows stay unpublished.
2. Kill the relay while it is busy. With 200 events per second it is idle most of the time. Stop it for 10 seconds, start it, and kill it during the catch-up.
3. The relay is slow because each `basic_publish` waits for one confirm. Ways out: several relays, or an asynchronous client (`aio-pika`) that sends the whole batch and then waits for all confirms.
4. In the consumer, `INSERT … ON CONFLICT DO NOTHING RETURNING event_id` returns a row only the first time.
5. Create the partial index: `CREATE INDEX ON outbox (id) WHERE published_at IS NULL`.

</details>

**If it doesn't work:** `lost` is large → the queue is not empty yet, or the consumer has stopped. `StreamLostError` in the API → a channel was closed; the next request opens a new one. `pkill` kills nothing → look at the real command line with `ps aux | grep uvicorn`. `chaos.py` prints `no such service: rabbitmq` → `COMPOSE_PROFILES=mq` is not set in this terminal.

**Done when**

- [ ] Table: strategy → lost, duplicates delivered, duplicates applied, publish latency
- [ ] Backlog drain time after a 60 s relay outage
- [ ] `evidence.py check` passes

**Say it:** "I ran the dual write under load and killed the process. The loss was small, about request rate times the gap between commit and publish, which is exactly why nobody notices it. With the outbox the event is a row in the same transaction, so I lost none. The relay can publish twice after a crash. I counted N duplicate deliveries, and an inbox table in the consumer's transaction absorbed all of them."

**Feeds the lab:** ADR-006, ADR-007 and proof P4.

### P4.2 — Poison messages, retries and dead letters
- **Type:** failure-first · **Time:** 120 min · **Tools:** RabbitMQ (`--profile mq`), management UI on :15672
- **Question:** "A message makes your consumer crash every time. What happens, and how do you design for it?"
- **Hypothesis to write first:** what one poison message does to throughput with `basic_nack(requeue=True)`.

**Background.** A **poison message** fails every time, for example because its content is invalid. If the consumer gives it back with `requeue=True`, RabbitMQ puts it at or near the **front** of the queue and delivers it again at once. A **dead letter exchange** (DLX) is where a queue sends messages that it gives up on, and the queue behind it is the **dead letter queue** (DLQ). A message is dead-lettered when a consumer rejects it with `requeue=False`, when its time to live (**TTL**) in the queue ends, or when a quorum queue reaches its **delivery limit**. (More: `week4_architecture/02_pubsub_messaging.md` §3.1 and §4.2.)

**Build the wrong way** (25 min). A consumer that raises on any message with `"amount": -1` and `nack(requeue=True)` on exceptions. Publish 10 000 good messages and 1 poison one.

1. `publish_mix.py --good 10000 --poison 1` declares the queue `work` (durable, a classic queue, which is the default type here) and publishes the poison message **first**.
2. `consumer_wrong.py --prefetch N` works 1 ms per message. It counts good and poison deliveries, and prints both numbers and the elapsed time once per second. The handler:

```text
try:     handle(message)          raises ValueError if amount < 0
         ack
except:  nack(requeue=True)       "somebody else may have more luck"
```

3. Commit and tag it `p4.2-wrong`.

**Break it** (20 min). Watch the management UI: redelivery rate, CPU, how long the good messages take behind the poison loop.

Predict first, then run: prefetch 1 with 1 poison message; prefetch 50 with 1; prefetch 50 with 50 (`--poison 50`). Purge the queue between runs. Stop a run after 60 seconds if it makes no progress. In the UI, open *Queues* → `work`: the chart "Message rates" has a line *Redelivered*. `docker stats` shows the CPU of the containers.

**Decisions you make live**

1. Max attempts: where do you count them (`x-death` header, your own header, a DB table)?
2. Delayed retries: TTL + dead-letter-exchange retry queues (1 s, 10 s, 60 s) vs DB-scheduled `next_attempt_at` (ADR-008).
3. The parking lot: how a human inspects, fixes and replays dead letters.
4. Which errors are retryable at all (validation error vs downstream timeout).

`x-death` is a header that RabbitMQ adds when it dead-letters a message. It is a list with one entry for each pair of queue and reason, and each entry has a `count`. A **parking lot** is a last queue that no program reads, only a human.

**Fix and re-measure** (60 min). Quorum queue with a delivery limit or explicit retry queues + DLX. Same run: good messages' throughput unaffected; the poison message lands in the DLQ after N attempts with its error.

**Variant A: the delivery limit** (15 min). Declare a queue `work.q` with the arguments `x-queue-type: quorum`, `x-delivery-limit: 5`, `x-dead-letter-exchange: ""` and `x-dead-letter-routing-key: work.dead`. Let the consumer use `basic_reject(requeue=True)`. The broker counts the attempts.

⚠️ Use `basic_reject`, not `basic_nack`, if you rely on the limit. Since RabbitMQ 4.3, `basic_nack(requeue=True)` no longer counts as a failed delivery, so the loop would be endless again. The harness uses the image `rabbitmq:3-management`, where both count. Classic queues have no delivery limit at all.

**Variant B: retry queues with delays** (45 min). The names and arguments are the design. Nobody consumes from the `retry` queues; messages only wait there until their TTL ends:

```text
                    ValueError (permanent) ────────────────────────────────┐
                                                                           ▼
work2 ──▶ consumer ─┬─ ok ─▶ ack                                     work2.dead (a human)
  ▲                 │                                                      ▲
  │                 └─ Timeout (transient), attempt n ─┬─ n > 3 ───────────┘
  │                                                    ├─ n = 1 ─▶ work2.retry.1s   (TTL  1,000 ms)
  │                                                    ├─ n = 2 ─▶ work2.retry.10s  (TTL 10,000 ms)
  │                                                    └─ n = 3 ─▶ work2.retry.60s  (TTL 60,000 ms)
  └───────────── TTL over: dead-lettered to "" with routing key work2 ◀────┘
```

| Queue | Arguments |
|---|---|
| `work2` | none |
| `work2.retry.1s` (and 10s, 60s) | `x-message-ttl`: 1000 · `x-dead-letter-exchange`: `""` · `x-dead-letter-routing-key`: `work2` |
| `work2.dead` | none |

The consumer publishes the message into the right retry queue with two headers of its own, `x-attempt` and `x-error`. It waits for the confirm, and only then acks the original. Test it with a third kind of message, `"amount": -2`, which raises `TimeoutError` twice and then succeeds.

**Replay.** Write `replay.py`: it reads `work2.dead`, prints each message with its error, and publishes it to `work2` with `x-attempt` set back to 0. "Fix the bug" by letting the handler accept `-1`, replay, and check that the message is processed once.

**Record**

| Design | prefetch | poison messages | good messages per second | poison deliveries | poison ends in |
|---|---|---|---|---|---|
| requeue loop | 1 | 1 | | | |
| requeue loop | 50 | 1 | | | |
| requeue loop | 50 | 50 | | | |
| delivery limit | 50 | 50 | | | |
| retry queues | 50 | 50 | | | |

<details markdown="1">
<summary><strong>Expected results and why</strong> (open after measuring)</summary>

From a small model of the queue, not from RabbitMQ. In the model, requeued messages go to the front, the network takes no time, and a poison message costs as much work as a good one. "Slower" compares with the same run without poison messages:

| Prefetch | poison | result of the requeue loop |
|---|---|---|
| 1 | 1 | **0 good messages.** Total standstill |
| 10 | 1 | all good messages, 11% slower, 1,112 poison deliveries |
| 50 | 1 | all good messages, 2% slower, 205 poison deliveries |
| 50 | 10 | all good messages, 25% slower |
| 50 | 49 | 50 times slower |
| 50 | 50 | **0 good messages** |

- **Prefetch 1:** the poison message is always the next one. Nothing behind it is ever delivered.
- **Prefetch 50:** the poison message takes one of 50 places, so it costs about 1/50 of the capacity. This is why the bug stays hidden for months: the system is slightly slower, and one CPU core is a bit warmer.
- **As many poison messages as places:** they fill the window, and the consumer stops. This happens when a producer deploys a bug and *every* new message is invalid.
- **After the good messages are finished,** the loop continues with full speed: thousands of redeliveries per second and a log file that grows quickly. In a real system this is often the first visible symptom.
- **Delivery limit:** each poison message costs a handful of deliveries, then it is in `work.dead`. The rest is unaffected. (The limit counts redeliveries, so expect 5 or 6 attempts in total.) But all attempts happen within milliseconds, which is useless against a dependency that is down for 30 seconds.
- **Retry queues:** a permanent error goes to the DLQ after one attempt. A transient one is tried again after 1, 10 and 60 seconds, and the good messages never wait for it.

</details>

<details markdown="1">
<summary><strong>Model answers for the decisions</strong> (open after writing yours)</summary>

1. A header of your own, if the consumer publishes the retries itself, as here. Read `x-death` if the broker moves the messages, that is, if you reject into a DLX. A database table if support must see the attempts.
2. Retry queues are good for a few fixed delays and need no other system. `next_attempt_at` in a table is better when delays are long or individual, and when people ask "why hasn't this merchant received its event?" A table can be queried, and a queue can't. For pypay's webhooks that decides for the database (proof P6).
3. Store with the message: error text, number of attempts, original queue, time. Alert when the DLQ contains more than zero messages. Replay with a script that a second person can read, and only after the fix is deployed.
4. Ask "can the same message succeed later without a change?" Timeouts, `503`, deadlocks: yes. Invalid JSON, a missing field, an unknown currency: no. An unexpected exception: treat it as transient with few attempts.

</details>

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. The arguments of an existing queue can't be changed. If you declare it with others, the channel closes with `PRECONDITION_FAILED`. Delete the queue in the UI, or use a new name.
2. Headers are in `properties.headers`, which is `None` if there are none. Copy the dictionary before you change it.
3. Don't sleep in the handler for a delayed retry. The message would occupy a place in the prefetch window, and the consumer would do nothing else.
4. Use one queue for each delay. RabbitMQ removes expired messages only at the front of a queue, so with mixed TTLs in one queue, a message with 60 s blocks one with 1 s behind it.
5. Between "publish to the retry queue" and "ack the original", a crash creates a duplicate. So the handler must be idempotent here as well.

</details>

**Failure cases to provoke:** kill the consumer during the retries (is anything lost?); publish the retry *after* the ack and kill in between (now something is); replay the same dead letter twice.

**If it doesn't work:** messages vanish from a retry queue and don't return → the routing key is wrong; the default exchange silently drops dead letters for a queue that doesn't exist. `x-delivery-limit` has no effect → the queue is a classic one; check the type in the UI.

**Done when**

- [ ] Throughput of good messages with the poison loop vs with the DLX design
- [ ] A replay of the dead letter after "fixing" the bug, delivered once
- [ ] `evidence.py check` passes

**Say it:** "With requeue, the poison message returns to the front at once. With prefetch 1, my consumer stopped completely. With 50, it was only slightly slower, which is worse, because nobody notices. Now I separate permanent from transient errors: permanent ones go to the dead letter queue after one attempt, transient ones are retried with growing delays. The dead letter queue has an alarm and a replay script."

**Feeds the lab:** proof P6 and ADR-008.

### P4.3 — A test strategy that catches real bugs
- **Type:** strategy comparison + failure-first · **Time:** 150 min · **Tools:** `pytest`, `testcontainers`, `hypothesis`, `mutmut`, `flaky_server.py`
- **Question:** "How do you test a payment service? Where do you use mocks?"
- **Hypothesis to write first:** which of three planted bugs a mock-heavy suite catches.

**Background.** A **mock** is an object that you program in the test: "when `find` is called, return `None`". It answers what *you believe* the real thing answers. A **fake** is a small working implementation, for example a repository with a dictionary. A **port** is the interface that your business code uses, and an **adapter** is one implementation of it. A **contract test** is a set of tests for the port that runs against every adapter, so a fake can't promise more than the real database does. (More: `week4_architecture/03_testing.md` §3 and §4.6.)

**The service under test** (20 min). Use your P1.1/P1.2 code, in this shape. If you don't have it, this is the minimum, in the folder `p4-3-testing/`. Put the first protocol and its adapters into `repository.py`, the second one into `acquirer.py`, and the service into `service.py`:

```python
from typing import Protocol


class PaymentRepository(Protocol):
    def claim_key(self, key: str) -> bool:
        """Store the idempotency key. Return False if it exists already."""

    def add(self, payment_id: str, authorized_minor: int) -> None: ...

    def capture(self, payment_id: str, amount_minor: int) -> bool:
        """Add to the captured amount. Return False if this would exceed the authorized amount."""

    def captured(self, payment_id: str) -> int: ...


class Acquirer(Protocol):
    def charge(self, amount_minor: int, idempotency_key: str) -> str:
        """Return "ok", "declined" or "unknown"."""
```

- `PaymentService(repository, acquirer)` has `pay(key, amount) -> str` (claim the key, then charge) and `capture(payment_id, amount)` (raises `CaptureExceedsAuthorization`).
- `PostgresRepository` uses `INSERT … ON CONFLICT DO NOTHING` for the key and the guarded `UPDATE` from D4.4 for the capture.
- `HttpAcquirer` sends `POST /charge` with the header `Idempotency-Key`. After a timeout or a broken connection it tries again, at most three times, with the same key.

**Build the wrong way** (20 min). For your P1.1/P1.2 service, a suite that mocks the repository and the acquirer client everywhere: fast and green. Write about ten tests. `HttpAcquirer` gets a test too, with a mocked HTTP client that returns a `201`. This is what a typical one looks like:

```python
from unittest.mock import Mock

from service import PaymentService


def test_second_request_with_the_same_key_does_not_charge() -> None:
    repository, acquirer = Mock(), Mock()
    repository.claim_key.return_value = False          # we TELL the mock what the database would say
    result = PaymentService(repository, acquirer).pay("key-1", 4250)
    assert result == "duplicate"
    acquirer.charge.assert_not_called()
```

Commit and tag it `p4.3-wrong`.

**Break it** (15 min). Plant three bugs: a missing unique constraint (idempotency), a wrong SQL `WHERE` in the guarded UPDATE, and an acquirer client that doesn't send the idempotency key. Run the mock suite — what's caught?

| Bug | The change | Effect in production |
|---|---|---|
| 1 | `CREATE TABLE` without `PRIMARY KEY` on the key column. Because `ON CONFLICT (key)` would then fail with an error, use the plain form `ON CONFLICT DO NOTHING` | every duplicate request charges again |
| 2 | `WHERE id = %s AND captured_minor <= authorized_minor` (the new amount is forgotten) | captures above the authorized amount |
| 3 | `HttpAcquirer` without the header | a retry after a lost answer charges twice |

Put each bug on a branch of its own (`git switch -c bug-1`), so that you can run both suites against each.

**Decisions you make live**

1. Which seams get fakes (in-memory adapters that pass the same contract tests) vs real dependencies (Postgres via Testcontainers) vs a simulator (`flaky_server` as the acquirer)?
2. Contract tests for ports: one test suite run against every adapter.
3. Speed budget: domain suite < 1 s; whole suite < N s.
4. What you never mock (the database for SQL logic) and why.

**Fix and re-measure** (75 min). Rebuild the suite as: domain unit + property tests, contract tests run against in-memory and Postgres adapters, two acquirer tests against `flaky_server --dedupe` / `--drop-response-rate`. Measure runtime, flakiness over 30 runs, mutation score.

1. **Service tests with fakes.** `InMemoryRepository` uses a set and a dictionary. The tests check results (`captured(...) == 60`), not calls.
2. **Contract tests** (`test_repository_contract.py`) for both adapters. The fixture below starts one container for the whole run. `getfixturevalue` asks for a fixture by name, so the container starts only if a test needs it:

```python
from collections.abc import Iterator

import psycopg
import pytest
from testcontainers.postgres import PostgresContainer

from repository import SCHEMA, InMemoryRepository, PaymentRepository, PostgresRepository


@pytest.fixture(scope="session")
def database_url() -> Iterator[str]:
    with PostgresContainer("postgres:17", driver=None) as container:    # driver=None: a plain postgresql:// URL
        url = container.get_connection_url()
        with psycopg.connect(url) as conn:
            conn.execute(SCHEMA)
        yield url


@pytest.fixture
def connection(database_url: str) -> Iterator[psycopg.Connection]:
    with psycopg.connect(database_url) as conn:
        yield conn
        conn.rollback()                                                 # leave no data behind


@pytest.fixture(params=["memory", "postgres"])                          # every test runs once per value
def repository(request: pytest.FixtureRequest) -> PaymentRepository:
    if request.param == "memory":
        return InMemoryRepository()
    return PostgresRepository(request.getfixturevalue("connection"))
```

The tests to write: the first claim of a key returns `True` and the second one `False`; capture up to exactly the limit works; one more rappen returns `False` **and leaves the amount unchanged**; two partial captures add up.

3. **Acquirer tests against the simulator.** A fixture starts the server as a separate process and stops it at the end:

```python
import json
import subprocess
import sys
import time
import urllib.request
from collections.abc import Iterator

import pytest

URL = "http://127.0.0.1:8098"


@pytest.fixture
def acquirer_server() -> Iterator[str]:
    process = subprocess.Popen([
        sys.executable, "harness/flaky_server.py", "--port", "8098",
        "--dedupe", "--drop-response-rate", "0.5",
    ])
    try:
        for _ in range(50):                                             # wait until it answers
            try:
                urllib.request.urlopen(f"{URL}/health", timeout=1)
                break
            except OSError:
                time.sleep(0.1)
        yield URL
    finally:
        process.terminate()
        process.wait()


def effects() -> int:
    with urllib.request.urlopen(f"{URL}/stats") as response:
        return json.load(response)["effects"]
```

With this server, half of the answers are lost after the charge. Test 1: 30 payments through `HttpAcquirer` give `effects() == 30`. Test 2: a client that has used all its attempts returns `"unknown"`, never `"declined"`. For this one, start the server with `--drop-response-rate 1` and without `--dedupe`.

4. **Measure** both suites. `time` prints the duration. The loop counts flaky runs:

```bash
time python -m pytest -q p4-3-testing
for i in $(seq 30); do python -m pytest -q p4-3-testing > /dev/null || echo FLAKY; done | wc -l
```

`pytest-randomly` is active automatically and prints a line `Using --randomly-seed=…`. To repeat a failing order, add this option with the printed number, for example `--randomly-seed=1234`.

5. The mutation score is killed / (all mutants − equivalent ones). Run `mutmut` on the service and the domain only, as in D4.5, not on the SQL adapter.

**Record**

| Suite | bug 1 | bug 2 | bug 3 | runtime | flakes in 30 runs | mutation score |
|---|---|---|---|---|---|---|
| mocks everywhere | | | | | | |
| fakes + contract + simulator | | | | | | |

<details markdown="1">
<summary><strong>Expected results and why</strong> (open after measuring)</summary>

The bug columns follow from the design of the suites. The times are estimates:

| Suite | bug 1 | bug 2 | bug 3 | runtime |
|---|---|---|---|---|
| mocks everywhere | missed | missed | missed | about 0.3 s |
| fakes + contract + simulator | caught by the contract test "second claim returns False" | caught by "one more rappen returns False" | caught by `effects() == 30` | 5–10 s, mostly the start of the container |

- **All three bugs are in the parts that the mocks replace.** The mock suite doesn't execute the `CREATE TABLE`, the `WHERE` clause or a real HTTP request.
- Bug 3 is caught by a mock only if somebody wrote an assertion on the header. That needs a person who already thought of the bug.
- **The mutation score of the mock suite can be good.** The logic of `PaymentService` is covered by mocks. The score says nothing about code that is outside the measured folder. So use both: mutation testing for logic, contract tests for adapters.
- With bug 3, `effects` is about 50 instead of 30: with half of the answers lost, three attempts give 1 + 0.5 + 0.25 = 1.75 charges per payment on average, so 30 payments give about 52. (One run with a small client gave 58.)
- **Test 1 needs a careful assertion.** With a loss rate of 0.5, the first answer is lost in half of the cases, but with `--dedupe` a repeated key is answered from memory and that answer is never dropped. So every payment ends with "ok" after at most two attempts, and the test is not flaky although the server is random.

</details>

<details markdown="1">
<summary><strong>Model answers for the decisions</strong> (open after writing yours)</summary>

1. Repository: a fake for the service tests, plus real PostgreSQL in the contract tests. Acquirer: a fake for the service tests, plus the simulator for the HTTP client. Mocks only where the *call itself* is the result, for example "the alert was sent once".
2. One module, one fixture with `params`. If the fake and the database disagree, one of the two variants fails and names the difference.
3. Service and domain below 1 s, so you run them after every change. Everything below 30 s on your computer, otherwise people stop running it. Mark slow tests with `@pytest.mark.integration` and select with `-m "not integration"`.
4. The database when the logic is in SQL: constraints, `WHERE` guards, locking. A mock returns what I think the statement does, and the bug is exactly the difference between that and the truth.

</details>

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. If a contract test fails only for the in-memory variant, the fake is wrong. That is a success of the contract.
2. Tests that need two connections (two simultaneous claims of the same key) can't use the rollback fixture. Commit, and delete the rows at the end.
3. Give `HttpAcquirer` its base URL and timeout as constructor arguments. Then the test can point it to port 8098 and use a short timeout.
4. Create the key once, outside the retry loop.

</details>

**If it doesn't work:** `Error while fetching server API version` → Docker isn't running. The simulator test fails only in the loop → the port is still in use by the previous server; check that `process.wait()` runs. `ON CONFLICT DO NOTHING` still refuses duplicates with bug 1 → the old table with its primary key still exists; the container of Testcontainers is new for each run, but the database in Compose is not.

**Done when**

- [ ] Table: suite → bugs caught (of 3), runtime, flakes in 30 runs, mutation score
- [ ] `evidence.py check` passes

**Say it:** "I planted three real bugs in a payment service: a missing unique constraint, a wrong `WHERE` and a missing idempotency key. The mock suite was green for all three, because the bugs were in the parts that the mocks replaced. Now the service tests use fakes, the same contract tests run against the fake and against PostgreSQL, and the HTTP client is tested against a server that loses answers. That caught all three in N seconds."

**Feeds the lab:** pypay's `docs/TESTING.md` and test layout.

---

## Exam gate

To see your state, run `python harness/evidence.py status .` in `practice-lab/`. It lists every evidence file with ✓ or the number of gaps.

- [ ] D4.2 and D4.3 done (messaging guarantees are asked every time)
- [ ] P4.1 and one other project pass `evidence.py check`
- [ ] STAR story from D4.7 rehearsed once out loud
- [ ] Then: `exams/EXAM_week4.md`
