# Day 10 — Monolith vs Microservices

> Week 4 Day 23 gave you the position. **Today gives you the decision framework, the migration strategy, and the infrastructure vocabulary**, so you can have the conversation instead of reciting a stance.

**What you should already know:** what a transaction guarantees (`week1_databases/01_acid_and_isolation.md` §2) and what an outbox and a saga are (`week4_architecture/02_pubsub_messaging.md` §3 and §6). Both are repeated here in two sentences where they are needed.

**The running example** is the backend of an online shop with five business areas: catalogue, orders, payments, stock and receipts (the PDF documents that a customer gets after paying).

---

## 1. The three options (not two)

### 1.1 The problem that starts the discussion

A shop's backend is one Django application. It's five years old, with 200,000 lines. These things happen in one month:

- A developer changes the tax calculation for receipts, and the *refund* page breaks, because it used a helper function from there.
- The catalogue team waits four days for a release, because the payment tests are red.
- Rendering receipts for the yearly tax report uses all CPU, and the checkout becomes slow.

Somebody says "we need microservices". But these are three different problems:

| Event | The real problem | Needs separate services? |
|---|---|---|
| Refund page breaks | No boundary in the code | No. An enforced module boundary fixes it |
| Release waits | Teams share one deployment | Maybe, if it happens every week and the tests can't be fixed |
| Checkout slow | One workload takes the resources of another | Not necessarily. Run receipts in separate worker processes from the same code |

This is the pattern of the whole topic: name the problem first, then choose the cheapest structure that solves it.

### 1.2 Definitions

A **monolith** is an application that is built and deployed as one unit. Modules call each other as functions and share one database. The word says nothing about quality.

**Microservices** are several applications, each deployed alone, each **owning its data**, that communicate over a network.

A **modular monolith** is one deployable unit whose inside is divided into modules with **enforced** boundaries. Each module has a small public interface, and its tables belong to it alone.

**The framing most candidates miss is that this isn't binary:**

| | **Monolith** | **Modular monolith** | **Microservices** |
|---|---|---|---|
| Deploy unit | One | **One** | Many |
| Code boundaries | Weak/none | **Enforced** (modules, import rules) | Physical (network) |
| Data | One DB, shared freely | **One DB, per-module schemas, no access to foreign tables** | DB per service |
| Refactor a boundary | Hard to see where it is | **Easy** | **Expensive: it's a migration** |
| Scale one part alone | Only by process type (see below) | Only by process type | ✅ |
| Deploy one part alone | ❌ | ❌ | ✅ |
| Different languages | ❌ | ❌ | ✅ |
| Debugging | **Stack trace** | **Stack trace** | Distributed trace |
| Transactions | **ACID** | **ACID** | Saga |
| Operational cost | Low | Low | **High** |

Two cells need an explanation.

**"Scale by process type".** A monolith can already run in several roles from one image: 6 containers that serve the web, 2 that work on receipts, 1 that runs scheduled jobs. Each role has its own number of machines and its own memory limit. So "receipts need more CPU" alone is not a reason to split the code base.

**"Saga".** In one database, "reserve stock and create order" is one transaction. Over two services no transaction covers both. A **saga** is the replacement: a chain of local transactions, where each step has a **compensation** that undoes its business effect if a later step fails, for example "release the stock". Between the steps, others can see the half-finished state.

### 1.3 What "enforced" means, in Python

A boundary that exists only in a wiki is broken by the next urgent ticket. There are two mechanical fences.

**The code fence.** Each module exposes functions in its top-level package. Everything else is private:

```text
shop/
├── orders/
│   ├── __init__.py       ← public: place_order(), get_order()
│   └── _internal/        ← models, SQL, rules
├── stock/
│   ├── __init__.py       ← public: reserve(), release()
│   └── _internal/
└── receipts/
    ├── __init__.py       ← public: get_receipt()
    └── _internal/
```

`import-linter` is a tool that reads the imports of all files and fails if a rule is broken. You run `lint-imports` in CI (the automatic checks on each push). This contract says that nobody may import the internals of `stock` directly:

```toml
[tool.importlinter]
root_package = "shop"

[[tool.importlinter.contracts]]
name = "Stock internals are private"
type = "forbidden"
source_modules = ["shop.orders", "shop.receipts"]
forbidden_modules = ["shop.stock._internal"]
allow_indirect_imports = true
```

The last line permits the path `orders → stock → stock._internal`, which is the intended one. `week5_architecture/06_architecture_practices.md` §4 has the full set of rules.

**The data fence.** This one is forgotten more often. If `orders` reads the table of `stock` with a JOIN, the import rule sees nothing, and the modules are glued together anyway. In PostgreSQL you give each module its own *schema* (a namespace for tables) and its own database role:

```sql
CREATE SCHEMA stock;
CREATE ROLE stock_module LOGIN;
GRANT USAGE, CREATE ON SCHEMA stock TO stock_module;
-- no GRANT for the role orders_module: a JOIN from orders to stock.items fails with "permission denied"
```

Separate roles have a price: each module then uses its own connection, and one transaction can't span two modules any more. Many teams therefore keep one role and check the rule in reviews or with a test that searches the SQL. Name the trade-off if you're asked.

When modules need each other, they have three ways:

1. **Call** the public function when they need an answer: `stock.reserve(sku, 2)`.
2. **Record an event** when others only need to know: "order 17 was paid". Receipts reacts to it.
3. **Store the id**, not a foreign key across the fence. `receipts.order_id` is just a number.

### 1.4 Why this is the right default

You rarely know the right boundaries at the start. Is "discount" part of the catalogue or of orders? You find out after a year. So the most valuable property of an architecture in that year is that **mistakes are cheap**:

| You find out that discounts belong to orders | Work |
|---|---|
| Modular monolith | Move the files, move the table to the other schema, change the callers. One repository, one database, one or two small deployments |
| Microservices | New API in one service, copy the data, write to both, compare, switch the readers, wait for all clients, delete the old API. Weeks, several teams |

> 🎯 **The modular monolith is the answer people don't give, and giving it is the differentiator:**
>
> "The choice is usually presented as monolith versus microservices, but the useful middle is a **modular monolith**: one deployable, with enforced internal boundaries. Modules own their data, communicate through explicit interfaces rather than reaching into each other's tables, and the boundaries are enforced mechanically, not by convention. **In Python that's `import-linter` contracts in CI.**
>
> **Why that's the right default: you get most of the modularity benefit at none of the distributed-systems cost, and the boundaries stay cheap to move.** A wrong module boundary is a refactor. A wrong *service* boundary is a migration project with data movement, dual writes and a cutover. Since you almost never get boundaries right on the first attempt, keeping them cheap to change is worth a great deal.
>
> **And it's the right preparation for extraction.** If a module really needs independent scaling or deployment later, a well-enforced module boundary is already a service boundary. You're changing the transport, not discovering where the seams are."

### 1.5 The section in one minute

Three options: monolith, modular monolith, microservices. The middle one has one deployment, enforced code boundaries, tables that belong to one module, function calls and local transactions. It's the default because boundaries are usually wrong at first, and there they are cheap to move. Many "scaling" problems are solved by running the same code in different process types.

---

## 2. The decision framework

### 2.1 Five questions

**Ask these, in order. Any "no" means don't split yet.**

| # | Question | If no |
|---|---|---|
| 1 | **Is there a specific forcing reason?** (independent scaling, independent deploy cadence, team autonomy at scale, hard compliance isolation, real need for another technology) | Don't split. "Best practice" is not a reason. |
| 2 | **Do you have the operational maturity?** Automated deployments, central logs, distributed tracing, on-call, infrastructure as code | Build that first, or you're distributing a system you can't observe. |
| 3 | **Is the boundary stable?** Has this domain area been settled for a while? | A boundary you're still discovering will be wrong. |
| 4 | **Do you have the team structure?** Conway's Law: architecture mirrors org communication | Three services and one team = coordination overhead with no autonomy benefit. |
| 5 | **Can you live without cross-service transactions?** | If the operations must be atomic together, they belong together. |

How to answer them with evidence instead of opinion:

- **1:** Put a number on it. "Receipt rendering needs 20 cores at month end, the rest needs 2." Or: "In the last quarter, 11 of 30 releases waited for another team."
- **2:** Test it. Can you find all log lines of one user's request today? If not, five services make it five times harder.
- **3:** Look at the history. `git log` shows which directories change together. If `orders` and `stock` change in the same commit every week, they are one thing.
- **4:** Count the teams, not the services. A useful picture is one team for each service or for several, never several teams for one service.
- **5:** Ask the business: "May an order exist for ten seconds before the stock is reserved?" The answer is often yes, and then a saga works.

> **"Conway's Law is the one I'd emphasise.** Organisations produce designs that mirror their communication structure. So if you have one team and five services, you get the coordination cost of five services and the autonomy of one. **Microservices are as much an organisational choice as a technical one**, and the benefit is largely about letting teams deploy without asking each other's permission. If that's not your bottleneck, you're paying for something you don't need."

### 2.2 The real costs, one by one

- **No shared transaction.** Business processes become sagas with compensations. Events are published through an **outbox**: the event is a row written in the same transaction as the change, and a separate process sends it. Two-phase commit (a protocol that commits in several databases together) exists, but it holds locks while waiting for the slowest member and isn't supported by most brokers and APIs. That's why it's rare.
- **Partial failure.** A function call works or raises. A network call can also take 30 seconds, or succeed while the answer is lost. Every call needs a **timeout**; retries with **jitter** (a random delay, so that clients don't retry at the same moment); a **circuit breaker** (stop calling a service that keeps failing); and a **bulkhead** (a separate, limited pool for each dependency, so one slow service can't take all threads). `tooling/11_scalability.md` §6b has them in detail.
- **Availability multiplies.** If a request needs five services one after the other, and each works 99.9 % of the time, the request works 0.999⁵ = 99.5 % of the time. That's 216 minutes of failure in 30 days instead of 43.
- **Slow answers collect.** If a page asks 10 services and each is slow in 1 % of the calls, then 1 − 0.99¹⁰ = 9.6 % of the pages are slow.
- **Debugging.** A stack trace becomes a distributed trace: a record of one request over all services. You *must* have it.
- **Eventual consistency.** Copies of data in other services lag behind. You need **reconciliation**: a job that compares both sides and reports differences.
- **Testing.** Tests over all services are slow and unreliable. You use **contract tests**: the consumer writes down what it needs from the provider, and the provider's CI checks it.
- **Operational surface.** N services × (deploy, monitor, alert, on-call, secrets, certificates, library updates).
- **Versioning.** Every interface is now a public contract. You can't rename a field in one commit.
- **Local development.** Running the whole system on a laptop stops being possible.

### 2.3 Eight situations

Cover the right column and decide first.

| Situation | Decision and reason |
|---|---|
| Start-up, 4 developers, new product | Modular monolith. The boundaries are unknown (question 3) and there's one team (4) |
| 60 developers in 8 teams; releases wait for each other every week | Extract the areas of the teams that wait most. The forcing reason is deploy cadence |
| PDF rendering uses all CPU at month end | First: a separate worker process type with its own limits, same code base. A service only if it needs other libraries or another team |
| A fraud model needs GPUs and Python libraries that conflict with the main application | A service. Different hardware and runtime are a real forcing reason |
| Card numbers are stored in the main application, and the whole system falls under the card industry's security audit (PCI DSS) | Isolate the card part in a small service, or better, let a provider store the cards. Everything outside is then easier to audit |
| "Order and stock reservation must always be consistent, immediately" | Keep them together (question 5) |
| The code is a mess, nobody dares to change it | Don't split. Build modules first. A mess that is distributed is still a mess, now with a network |
| 12 services, 5 developers, every feature touches 4 services | Merge services. That's a legitimate answer, and few candidates give it |

### 2.4 ⚠️ The distributed monolith

**The worst outcome: you pay every distribution cost and get no independence.**

**The three tells:**

1. **Services must be deployed together**, as a release train.
2. **Shared database tables** across services.
3. **Synchronous call chains** three or more deep.

Why each one removes the benefit, and what to do about it:

| Tell | What it causes | Repair |
|---|---|---|
| Deployed together | You coordinate as before, but with N pipelines | Make changes backward compatible: add first, remove later. Contract tests show what a client uses |
| Shared tables | Nobody can change a column, and nobody knows who writes it | Give each table one owner. Others use its API or keep a copy fed by events |
| Deep chains | The availability arithmetic of §2.2, plus the sum of all latencies | Replace calls that only *inform* by events. Copy data that is read often. Merge services that always talk to each other |

> "That's the failure mode of splitting for the wrong reason or at the wrong seam. You've taken on network latency, partial failure and distributed debugging, and gained nothing, because you still can't deploy or scale anything independently. **It's strictly worse than the monolith you started with**, and it's why I care so much about getting bounded contexts right before splitting anything."

A **bounded context** is an area in which each business word has one meaning, for example "order" in the shop versus "order" in the warehouse (`week5_architecture/01_ddd_strategic.md` §3). It is the best candidate for a boundary.

### 2.5 The section in one minute

Five questions: forcing reason, operational maturity, stable boundary, team structure, no need for a shared transaction. Any "no" means not yet. The costs are concrete: sagas, timeouts and retries, multiplied unavailability, tracing, contract tests, N times the operations. The distributed monolith has three tells: deployed together, shared tables, deep synchronous chains. Merging services back is allowed.

---

## 3. How to extract — Strangler Fig, concretely

### 3.1 The idea: never a big-bang rewrite

A rewrite that replaces everything on one day has two problems. For a year, nobody sees any result. And on the day of the switch, every mistake appears at the same time, without a way back.

The **Strangler Fig** pattern replaces a system piece by piece while it keeps running. It's named after a plant that grows around a tree until the tree is no longer needed. The system works after every step, and every step can be undone.

```text
Step 0   [ Monolith ]                          all traffic

Step 1   [ Proxy / gateway ] ──▶ [ Monolith ]  facade in place, no behaviour change
                                                (this step alone is valuable)

Step 2   [ Proxy ] ──95%──▶ [ Monolith ]       new service handles a slice
                └──5%───▶ [ Receipts svc ]     shadow or canary first

Step 3   [ Proxy ] ──────▶ [ Receipts svc ]    slice fully migrated
              └──────────▶ [ Monolith ]        rest still there

Step N   monolith shrinks until it can be retired — or stays, smaller
```

A **facade** is a layer in front that hides what is behind it. Here it is a reverse proxy, such as nginx or an API gateway, that decides by path where a request goes.

### 3.2 The order that actually works

1. **Put the facade in first**, routing everything to the monolith. Prove it changes nothing.
2. **Pick the right first slice**: useful, low coupling, clear data ownership. **Not the hardest one and not the most critical.** A read-heavy, low-write area is ideal. In our shop that's receipts, not payments.
3. **Extract the code first, still in-process**, behind an interface. This is the modular-monolith step, and it de-risks everything (§3.3).
4. **Move the data.** ⚠️ **This is the hard part everyone underestimates** (§3.4). Dual-write, backfill, verify, then switch reads, then stop writing to the old place.
5. **Move the code out of process**, changing the interface's transport.
6. **Shift traffic gradually**: shadow, then canary, then full (§3.5).
7. **Delete the old path.** *If you skip this you have two systems forever.*

### 3.3 Step 3: the boundary in code

First, all callers use one interface. Then the implementation behind it can change without them noticing. A `Protocol` is Python's way to describe an interface: any class with matching methods fits.

```python
import json
import urllib.error
import urllib.request
from dataclasses import dataclass
from typing import Protocol


@dataclass(frozen=True)
class Receipt:
    order_id: int
    number: str


class ReceiptsUnavailable(Exception):
    """The receipts module could not answer in time."""


class Receipts(Protocol):                                     # the boundary: what callers may use
    def get(self, order_id: int) -> Receipt | None: ...


class LocalReceipts:                                          # today: a function call
    def __init__(self, rows: dict[int, str]) -> None:
        self.rows = rows

    def get(self, order_id: int) -> Receipt | None:
        number = self.rows.get(order_id)
        return Receipt(order_id, number) if number else None


class HttpReceipts:                                           # later: a network call
    def __init__(self, base_url: str, timeout: float = 0.5) -> None:
        self.base_url, self.timeout = base_url, timeout

    def get(self, order_id: int) -> Receipt | None:
        try:
            with urllib.request.urlopen(f"{self.base_url}/receipts/{order_id}", timeout=self.timeout) as answer:
                return Receipt(order_id, json.load(answer)["number"])
        except urllib.error.HTTPError as error:
            if error.code == 404:
                return None
            raise ReceiptsUnavailable(f"status {error.code}") from error
        except OSError as error:                              # refused, timeout, DNS
            raise ReceiptsUnavailable(str(error)) from error


def order_page(order_id: int, receipts: Receipts) -> str:     # the caller doesn't change
    try:
        receipt = receipts.get(order_id)
    except ReceiptsUnavailable:
        return f"order {order_id}, receipt: temporarily unavailable"
    return f"order {order_id}, receipt: {receipt.number if receipt else 'none'}"


print(order_page(1, LocalReceipts({1: "R-1"})))
print(order_page(1, HttpReceipts("http://127.0.0.1:9")))      # nothing listens on port 9
```

Output:

```text
order 1, receipt: R-1
order 1, receipt: temporarily unavailable
```

The function `order_page` is the same in both worlds. But look at what the network added: a timeout, an exception that didn't exist before, and a decision about what the user sees when the service is down. **Decide this while the module is still local.** If the honest answer is "without this data we can't do anything", you are about to build a chain of dependencies, and the boundary may be wrong.

An interface with many small calls also shows itself here. A loop with 50 `get()` calls costs microseconds as functions and half a second over a network at 10 ms each. Add a method that takes a list of ids before you extract.

### 3.4 Step 4: moving the data without stopping

The receipt number and text live in columns of the `orders` table and must move to a table that only receipts owns. New orders arrive all the time. The order of the steps guarantees that no write is lost:

```text
           old table     new table    reads from   way back
1 dual     write         write        old          stop writing the new one
2 backfill write         write+copy   old          empty the new one
3 verify   write         write        old          –
4 switch   write         write        new          read the old one again: it's still complete
5 stop     –             write        new          from here on it's difficult
6 drop     deleted                    new          only from a backup
```

The dual write comes **before** the copy. Otherwise a receipt that changes after it was copied, and before dual writing starts, is lost. The script shows the first three steps:

```python
import sqlite3

db = sqlite3.connect(":memory:", isolation_level=None)
db.executescript("""
    CREATE TABLE orders (id INTEGER PRIMARY KEY, receipt_no TEXT, receipt_text TEXT);   -- old home
    CREATE TABLE receipts (order_id INTEGER PRIMARY KEY, number TEXT, body TEXT);       -- new home
""")
db.executemany("INSERT INTO orders VALUES (?, ?, ?)", [(n, f"R-{n}", f"text {n}") for n in range(1, 2501)])


def write_receipt(order_id: int, number: str, text: str) -> None:
    """Step 1: every write goes to both tables, in one transaction."""
    db.execute("BEGIN")
    db.execute("INSERT INTO orders VALUES (?, ?, ?) ON CONFLICT (id) DO UPDATE"
               " SET receipt_no = excluded.receipt_no, receipt_text = excluded.receipt_text",
               (order_id, number, text))
    db.execute("INSERT INTO receipts VALUES (?, ?, ?) ON CONFLICT (order_id) DO UPDATE"
               " SET number = excluded.number, body = excluded.body", (order_id, number, text))
    db.execute("COMMIT")


def backfill(batch: int = 1000) -> int:
    """Step 2: copy old rows in batches. Never overwrite a row that step 1 has already written."""
    copied, last = 0, 0
    while True:
        rows = db.execute("SELECT id, receipt_no, receipt_text FROM orders WHERE id > ? ORDER BY id LIMIT ?",
                          (last, batch)).fetchall()
        if not rows:
            return copied
        for row in rows:
            copied += db.execute("INSERT INTO receipts VALUES (?, ?, ?) ON CONFLICT DO NOTHING", row).rowcount
        last = rows[-1][0]


def differences() -> int:
    """Step 3: count the rows that are missing or different in the new table."""
    return db.execute("""
        SELECT COUNT(*) FROM orders o LEFT JOIN receipts r ON r.order_id = o.id
        WHERE r.order_id IS NULL OR r.number <> o.receipt_no OR r.body <> o.receipt_text
    """).fetchone()[0]


write_receipt(7, "R-7", "corrected text")           # an old receipt changes during the move
write_receipt(2501, "R-2501", "text 2501")          # a new one arrives
print("differences before backfill:", differences())
print("copied:", backfill())
print("differences after backfill: ", differences())
print("row 7:", db.execute("SELECT body FROM receipts WHERE order_id = 7").fetchone()[0])
```

Output:

```text
differences before backfill: 2499
copied: 2499
differences after backfill:  0
row 7: corrected text
```

Reading it:

- Before the backfill, 2,501 orders exist and 2 of them are already in the new table, so 2,499 are missing.
- The backfill skips rows that exist (`ON CONFLICT DO NOTHING`). That protects row 7: the dual write stored a newer text than the one the copy might have read earlier.
- Batches of 1,000 keep each step short. In production, commit after each batch and pause a little, so that replicas and other queries aren't disturbed.
- `differences()` must stay at 0 for some days, not only once. Run it as a scheduled job and look at every difference: it's either a bug in the dual write or a write path you forgot.

**What if the new table is already in another database?** Then the two writes aren't one transaction, and a crash in between makes the tables differ. This is the **dual-write problem**. Use an outbox, or **change data capture** (CDC): a tool such as Debezium reads the database's own log of changes and applies them to the new store. That's why it's easier to separate the tables inside the same database first.

What you find when you separate tables:

| Discovery | Solution |
|---|---|
| Foreign key from `receipts` to `orders` | Remove the constraint, keep the id. A reconciliation job finds orphans |
| A page that JOINs both | Call the public interface with a list of ids and combine in Python, or keep a small copy |
| A report that JOINs five modules | Move reports to a separate analytics database that receives a copy of everything |
| A nightly script that updates the table directly | Give it the public function. These scripts are the usual reason for differences |

> **"The step people get wrong is the data. Splitting the code is comparatively easy. Splitting the database is where you discover the foreign keys nobody documented and the reporting query that joins across what you thought were separate domains. I'd expect data separation to be the majority of the effort**, and I'd do it while everything is still in one process, because dual-writing across a network is much harder to make correct than dual-writing locally."

### 3.5 Steps 5 and 6: moving traffic

The new service runs, but it hasn't proven anything yet. Two techniques reduce the risk:

- **Shadow traffic:** the proxy sends a copy of each request to the new service. The user gets the old answer; the new one is only compared and logged. Use it for reads. A shadowed write would really write, for example send a second email.
- **Canary:** a small share of real users, such as 5 %, gets the new service. Compare error rate and latency with the old path, then go to 25 %, 50 %, 100 %. Going back is a change in the proxy configuration.

In nginx, a canary looks like this (these lines go inside the `http { … }` block):

```nginx
split_clients "${remote_addr}" $receipts_backend {
    5%      receipts_service;
    *       monolith;
}

upstream receipts_service { server receipts:8000; }
upstream monolith         { server monolith:8000; }

server {
    listen 80;
    location /receipts/ { proxy_pass http://$receipts_backend; }
    location /          { proxy_pass http://monolith; }
}
```

`upstream` gives a group of servers a name. `split_clients` calculates a hash of the client address and puts 5 % of the hash values into the first group, so the same client always gets the same version. `location` chooses by path.

### 3.6 After the split: what fails, and how you notice

| Failure | What the user sees | Protection | How you notice |
|---|---|---|---|
| Receipts is slow | The order page hangs | Timeout of 500 ms, page without the receipt | p99 of the order page rises together with p99 of receipts |
| Receipts is down | "temporarily unavailable" | Circuit breaker, so that nobody waits for the timeout each time | Error rate of the calls; breaker state as a metric |
| Event "order paid" is lost | No receipt at all | Outbox on the sender's side, so the event is stored with the payment | Reconciliation: paid orders without a receipt after 10 minutes |
| Event arrives twice | Two receipts | A unique constraint on `order_id` in receipts | Counter of ignored duplicates |
| New version of receipts removes a field | Error in the monolith | Contract test in the CI of receipts | Errors directly after a deployment |

### 3.7 The section in one minute

Facade first, then a small slice with clear data. Boundary in code while still in-process. Then the data: dual write, backfill, verify, switch reads, stop old writes, drop. Then the process, then the traffic with shadow and canary. Then delete the old path. The data is most of the work, and it's easiest inside one database.

---

## 4. The infrastructure vocabulary

### 4.1 Where each part sits

```text
browser ─┐                     ┌─▶ [ BFF web ]    ─┐
phone   ─┼─▶ [ API gateway ] ──┼─▶ [ BFF mobile ] ─┼─▶ orders ───▶ stock      (calls; a mesh can secure them)
partner ─┘                     └───────────────────┘     │
                                                         └─▶ [ broker ] ──▶ receipts, analytics   (events)

used by all: service discovery · config and secrets · tracing · schema registry
```

**Know what each thing is *for*:**

| Component | Purpose | When you need it |
|---|---|---|
| **API Gateway** | Single entry point: routing, authentication, rate limiting, TLS termination | Almost immediately with >2 services |
| **BFF** (Backend for Frontend) | A small backend for one type of client (web/mobile) | When clients have really different needs |
| **Service mesh** (Istio, Linkerd) | Proxies between services that handle encryption, retries, circuit breaking, traffic shifting, telemetry, **without application code** | At meaningful scale; **it's overhead for a handful of services** |
| **Service discovery** | How services find each other (DNS, Consul, Kubernetes Services) | Always |
| **Config / secrets** | Configuration outside the code, rotation of passwords | Always |
| **Distributed tracing** | Correlate a request across services | **Before you split, not after** |
| **Message broker** | Asynchronous decoupling | When the receiver may be offline or slower than the sender |
| **Schema registry** | Versioned event contracts | With event-driven integration |

### 4.2 What each one does with a request

**API gateway.** Without it, each service must check tokens, limit calls and hold a certificate, and clients must know every address. The gateway does this once, at the edge. Examples are Kong, AWS API Gateway, or nginx with configuration. Don't put business rules into it: a gateway that calculates discounts is a monolith that nobody tests. And services still check *authorisation* themselves ("may this user see this order?"), because the gateway doesn't know the data.

**BFF.** The mobile start page needs the last order, two product names and one number. The web page needs forty fields. With one general API, the phone makes five calls over a slow network. A BFF makes those calls inside the data centre and returns one small answer in the shape of that client. The frontend team usually owns it. With one client type, you don't need it.

**Service discovery.** Containers come and go, and their IP addresses change. In Kubernetes, a *Service* object gives a stable name: `http://receipts` resolves by DNS to an address that forwards to a healthy container. So most teams have service discovery without installing anything.

**Config and secrets.** The same image runs in test and production, and the differences come from environment variables or a secret store such as AWS Secrets Manager or Vault. *Rotation* means replacing a password regularly without a new deployment.

**Distributed tracing.** The first service gives the request a trace id. It's passed on in the HTTP header `traceparent` (a W3C standard) and in event metadata. Each service records its *spans* (named steps with start and duration) under that id. The result is a picture of where the 800 ms went. `tooling/10_observability.md` §3 shows OpenTelemetry, the standard library for this.

**Message broker.** The payment service stores "order paid" in RabbitMQ, Kafka or SQS and continues. Receipts reads it when it can. If receipts is down for an hour, nothing is lost and payments doesn't notice. The price: the result comes later, messages can arrive twice, and errors are no longer visible to the sender.

**Schema registry.** An event is a contract with readers you may not know. The registry stores the schema of each event type with its versions. A producer that wants to publish an incompatible version is refused.

**Service mesh.** Suppose 40 services in three languages must all encrypt their traffic with **mTLS** (mutual TLS: both sides prove their identity with a certificate), retry, and report latencies. You can put a library into each of them, in three languages, or put a proxy beside them that does it for all.

> **On service mesh:** "The value is that cross-cutting concerns, like mTLS, retries, circuit breaking, traffic shifting and standard metrics, move out of every service's code into the platform. A Python service and a Go service behave the same. **The cost is real: extra proxies in the path, added latency, and a complex control plane to operate.** The classic form is a *sidecar*, one proxy container in each pod. Istio also has the *ambient* mode, with one shared proxy per machine for encryption and optional ones for HTTP features, which needs far fewer resources. For a handful of services I'd use libraries and a gateway instead, because the mesh's fixed cost isn't amortised yet."

(A *pod* is Kubernetes' smallest unit: one or a few containers that run together. The *control plane* is the part that configures all proxies.)

### 4.3 The section in one minute

Gateway: the edge, once for all. BFF: one backend per client type. Mesh: the traffic between services, without code. Discovery and configuration: always, mostly from the platform. Tracing: before the first split. Broker and schema registry: when services tell each other facts instead of asking questions.

---

## 5. 🎯 The interview answer

**Q: "Would you build this as a monolith or microservices?"**

> "I'd default to a **modular monolith** and extract services when there's a specific forcing reason.
>
> The reasons I'd accept: a component needs to scale on a different axis; a team needs to deploy on a different cadence and coordination really is the bottleneck; there's a compliance boundary that demands isolation; or a workload needs a different runtime. **'Microservices are best practice' isn't a reason.** It's a trade, and the costs are concrete: no shared transactions, so sagas and an outbox; partial failure, so timeouts, retries with jitter, and circuit breakers; and debugging becomes a distributed trace rather than a stack trace.
>
> The modular monolith gets you most of the modularity, with enforced boundaries, data ownership per module and clear interfaces, and none of that cost. **And it keeps the boundaries cheap to move.** That last part matters most, because you rarely get boundaries right the first time. A wrong module boundary is a refactor; a wrong service boundary is a data migration.
>
> **I'd also weight Conway's Law heavily.** If we have one team and five services, we've bought coordination cost and no autonomy. The benefit of microservices is largely organisational, teams shipping without asking permission, so if that isn't the bottleneck, we're paying for something we don't need.
>
> **When I do extract**, Strangler Fig: put a facade in first with no behaviour change, extract the module in-process behind an interface, then split the data, which is the hard part and where most of the effort goes. Then move it out of process, and shift traffic gradually with shadow and canary. And delete the old path, because otherwise you run two systems forever.
>
> **The outcome I'd be actively steering away from is a distributed monolith**: services that deploy together, share tables, or chain synchronously three deep. That's every cost with no benefit, and it's strictly worse than where you started."

This takes about two minutes. If the interviewer wants a short version, say the first paragraph and the sentence about cheap boundaries, and stop.

**Likely follow-ups:**

**"How would you know that a split was a success?"**
> "I'd write down the reason before the split and measure exactly that. If it was deploy cadence: releases per week of that team and how often a release waits for others. If it was scaling: the cost and the latency of both parts. If the number doesn't move, the split was for the wrong reason, and I'd say so."

**"Two services need the same data. What do you do?"**
> "First I ask who owns it, because exactly one service may change it. The other one has two options. It asks the owner when it needs a fresh value, and accepts that it depends on the owner being up. Or it keeps a copy that is updated by events, and accepts that the copy lags by seconds. For displaying a product name, I take the copy. For checking a balance before a payment, I ask the owner, or better, I send the command to the owner and let it decide."

**"We have a distributed monolith today. Where do you start?"**
> "I'd find the worst coupling with data: which services are deployed together, and which tables have more than one writer. Then I'd take the pair that changes together most often and decide honestly whether it's one thing. If yes, I'd merge it. If no, I'd give each table one owner, replace the shared access with an API or events, and add contract tests so they can be released separately."

---

## 6. Self-check

1. Name the three options, not two. What defines a modular monolith?
2. Why is a wrong service boundary more expensive than a wrong module boundary?
3. Five questions in the decision framework.
4. State Conway's Law and its implication here.
5. Name six concrete costs of microservices.
6. What is a distributed monolith and what are its three tells?
7. Give the Strangler Fig steps in order. Which step dominates the effort?
8. Why extract the code in-process *before* moving it out?
9. What should you have in place *before* splitting?
10. API Gateway vs BFF vs service mesh — what does each do?
11. When is a service mesh not worth it?
12. A request needs four services in a row, each available 99.9 % of the time. How available is the request?
13. Report rendering slows down the checkout. What do you try before a separate service?
14. In a data move, why does the dual write start before the backfill?
15. Why must shadow traffic be limited to reads?

<details markdown="1">
<summary><strong>Answers</strong></summary>

**1.** Monolith, modular monolith, microservices. A modular monolith is one deployment with enforced internal boundaries: each module has a public interface, owns its tables, and a tool in CI fails the build when another module reaches inside.

**2.** A module boundary moves in one repository, with function calls, one database and one or two small deployments. A service boundary needs new APIs, copied data, a period of writing to both sides, coordinated releases and a cutover.

**3.** Is there a specific forcing reason? Do we have the operational maturity? Is the boundary stable? Do we have the team structure? Can we live without cross-service transactions? Any "no" means don't split yet.

**4.** Systems copy the communication structure of the organisation that builds them. So draw service boundaries where team boundaries are. One team with five services pays for coordination and gets no autonomy.

**5.** Any six of: no shared transactions (sagas, outbox), partial failure (timeouts, retries, circuit breakers), multiplied unavailability and latency, distributed debugging, eventual consistency with reconciliation, contract tests, N times the operations, interfaces as public contracts, harder local development.

**6.** Several services that can't live independently. Tells: they must be deployed together, they share database tables, and they call each other synchronously three or more levels deep. It has all the costs and none of the benefits.

**7.** Facade in front; choose a small slice with clear data; extract the code in-process behind an interface; move the data (dual write, backfill, verify, switch reads, stop old writes); move the code out of process; shift traffic with shadow and canary; delete the old path. Moving the data dominates.

**8.** Because mistakes in the boundary are still cheap: it's a refactoring with a stack trace and a debugger. You also find chatty interfaces and hidden data access before a network makes them slow and unreliable. Afterwards only the transport changes.

**9.** Automated deployments, central logs, distributed tracing, monitoring with alerts, on-call, infrastructure as code. And inside the code, the module boundary itself.

**10.** The gateway is the single entry from outside: routing, authentication, limits, TLS. A BFF is a small backend that shapes the answers for one type of client. A mesh handles the traffic between services: mTLS, retries, metrics, traffic shifting, without application code.

**11.** With a handful of services or a single language, where a shared library and a gateway do the same. The control plane and the proxies are a fixed cost that needs many services, and people who can operate it.

**12.** 0.999⁴ ≈ 99.6 %. That's about 173 minutes of failure in 30 days instead of 43. Reduce it by removing calls from the chain: events, local copies, or merging services.

**13.** Run the rendering in separate worker processes from the same code base, with a queue in front and their own CPU limit. That isolates the resource without a new service boundary. Also check whether the work can be spread over time.

**14.** From the moment dual writing starts, no new change is missing in the new table. If you copied first, a row that changes after it was copied and before dual writing starts would stay old in the new table.

**15.** A copied write really happens a second time: a second row, a second email, a second charge. For writes, use a canary, or send them to a test account of the provider with separate storage.

</details>

**Tomorrow: observability.**
