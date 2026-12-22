# The Lab: pypay — a Small, Carefully Engineered Payment-and-Ledger Platform

> **Your proposal was the right one.** A payment-and-ledger platform with synthetic data and a simulated provider is the best showcase you can build: it's the domain you already work in, it's what Swiss payment companies hire for, and it exercises nearly every topic in this hub. It's also almost exactly what `workshop/05_pypay_capstone.md` already specified, so this chapter **replaces that plan** with a version shaped for your February deadline and for your interviews.
>
> **My suggestions on top of your proposal — three changes:**
>
> 1. **Make the failures the product.** Each property you listed becomes a *proof*: an automated test that injects the failure and asserts the invariant. `make prove` runs all of them and prints green. That's your interview demo — not slides, a terminal.
> 2. **Model real card-payment semantics** — authorize, capture, void, refund, and the *unknown outcome* resolved by a timeout reversal — instead of generic "payments". It anchors the lab in your Bold work and lets you talk about it with authority.
> 3. **Add a Swiss piece** — CHF, and reconciliation against an ISO 20022 **camt.053** bank statement (the XML file in which a Swiss bank lists the day's bookings). A Swiss interviewer sees their own world in your repo.

**How to use the three lab files.** This file is the plan: the system, the set-up and the steps of each week. `lab/01_PROOFS.md` is the specification: tables, rules, and for each proof the test to write, hints and typical mistakes. `lab/02_ARCHITECTURE_AND_DEMO.md` covers the documents and the demo. The code is yours to write. You get interfaces, configuration files, test tools and hints, but no finished solution, because an interviewer will ask you why each line is there.

---

## 1. Why this project (and not something else)

| Alternative | Why not |
|---|---|
| A generic CRUD/e-commerce app | Shows nothing that's hard |
| A Kafka-centred event platform | Too big for ten weeks; the infrastructure would swallow the domain |
| A trading / order-matching engine | Impressive, but disconnected from your experience — every answer becomes theoretical |
| A ledger library only | Too narrow — no concurrency across services, no operations story |
| **Payments + ledger (your proposal)** | **Your domain, the employers' domain, and a natural home for concurrency, persistence, messaging, reliability, deployment and architecture decisions** |

Three words in this file have a fixed meaning. An **invariant** is a rule that must hold at every moment, such as "captured is never more than authorized". A **proof** is an automated test that causes a failure on purpose and then checks an invariant. It is evidence, not mathematics: it shows that the rule survived this failure. An **ADR** (architecture decision record) is a one-page note with one decision, its alternatives and its price.

**The goal is not a large codebase.** Expect a few thousand lines of Python. The value is in the guarantees, the evidence that they hold, and the document that explains every trade-off.

---

## 2. The system

```text
                       ┌──────────────────────────── pypay ─────────────────────────────┐
  merchant client ──▶  │  API (FastAPI)                                                 │
  (k6 / curl)          │   POST /payments (authorize) · /capture · /void · /refunds     │
                       │   Idempotency-Key on every write                                │
                       │          │                                                      │
                       │          ▼  one DB transaction                                  │
                       │   DOMAIN CORE (pure Python, no I/O)                             │
                       │   Money · Payment aggregate (state machine) · Ledger (2-entry) │
                       │          │ state + journal entries + OUTBOX rows                │
                       │          ▼                                                      │
                       │   PostgreSQL ── outbox ──▶ relay ──▶ RabbitMQ ──▶ webhook       │
                       │       ▲                                         dispatcher ──┼──▶ mock merchant
                       │       │                                       (retries, DLQ) │     (fails on demand)
                       │   inbox (provider events, unique event_id)                    │
                       │       ▲                                                        │
                       │   reversal worker · reconciler (settlement report + camt.053) │
                       └───────┼────────────────────────────────────────┼──────────────┘
                               │ HTTP (via toxiproxy: latency, timeouts, drops)
                               ▼
                        mock acquirer ── ISO-8583-flavoured JSON (MTI, STAN, RRN, code 39)
                        approves / declines / times out / sends duplicate & out-of-order callbacks
                        produces a daily settlement report
```

### 2.1 Follow one payment through the picture

Alice pays CHF 42.50. Read the diagram with her payment:

1. The merchant's server sends `POST /payments` with an **idempotency key**, a random string that says "this is one logical request, even if I send it twice".
2. The API stores the payment as `authorizing` and commits. Only then does it call the **acquirer**, the company that connects us to the card networks. Here it is a small program that you write, the *mock acquirer*.
3. The acquirer approves. The API stores `authorized`, and in the same transaction a row in the **outbox**, a table of messages that must be sent. Alice now has a *hold* of 42.50 on her card; no money has moved.
4. The merchant ships the goods and calls `/capture`. Now money is owed, so the **ledger** gets a journal entry.
5. The **relay**, a separate process, reads new outbox rows and publishes them to RabbitMQ, the message broker.
6. The **webhook dispatcher** receives each event and calls the merchant's URL (a *webhook* is an HTTP request from us to them). If the merchant's server is down, it tries again later. After too many failures the delivery goes to the **DLQ** (dead letter queue), the place for messages that a human must look at.
7. If the answer in step 3 never arrives, nobody knows whether Alice has a hold. The payment becomes `unknown`, and the **reversal worker** tells the acquirer to undo it.
8. In the evening the **reconciler** compares our ledger with the acquirer's settlement report and with the bank statement.

**Toxiproxy** sits between the API and the acquirer. It is a TCP proxy that you control over HTTP: "add 2 seconds", "swallow all answers". Without it, step 7 would be impossible to test on demand.

The payment terms are explained in `domain/01_card_payments.md` §4, the outbox and the relay in `week4_architecture/02_pubsub_messaging.md` §3.

### 2.2 Components

| Component | Responsibility | CV/hub topic it exercises |
|---|---|---|
| **API** | Payment commands, idempotency, validation, cursor pagination | FastAPI internals, HTTP semantics, idempotency |
| **Domain core** | `Money`, `Payment` state machine, double-entry `Ledger` — zero I/O | DDD, hexagonal, value objects, aggregates |
| **PostgreSQL** | State, journal, outbox, inbox, idempotency records | Isolation, locking, indexes, partitioning, EXPLAIN |
| **Outbox relay** | Ships committed events to RabbitMQ; `FOR UPDATE SKIP LOCKED` | Dual-write problem, at-least-once |
| **RabbitMQ** | Transport between relay and webhook workers | **Refreshes your CV claim** (exchanges, acks, prefetch, DLX) |
| **Webhook dispatcher** | HMAC-signed delivery, exponential backoff + jitter, DLQ, replay | Your Bold webhook work |
| **Reversal worker** | Resolves *unknown* authorizations | Card payments §4 — the timeout reversal |
| **Reconciler** | Three-way match: ledger vs acquirer settlement vs camt.053 | Swiss payments, ISO 20022 |
| **Mock acquirer** | Configurable approve/decline/timeout/duplicate/out-of-order | ISO 8583 vocabulary, failure injection |
| **Mock merchant** | Webhook receiver that fails on demand | Retry/DLQ proofs |
| **Toxiproxy** | Network faults between pypay and the acquirer | Chaos engineering |
| **Observability** | OpenTelemetry traces, Prometheus metrics, Grafana, structured logs, SLO burn-rate alerts | `tooling/10_observability.md` |

### 2.3 The HTTP contract

Fix this before you write code. All proofs call these endpoints.

| Request | Body | Success | Refusals |
|---|---|---|---|
| `POST /payments` | `{"amount": "42.50", "currency": "CHF"}` | `201`, status `authorized` or `declined`; `202`, status `unknown` (no answer) or `authorizing` (the acquirer will answer later with a callback) | `409` the first copy is still running; `422` the key was used with another body |
| `POST /payments/{id}/capture` | `{"amount": "10.00"}` | `201` with the capture's `id` and the payment's totals | `409` not capturable, or more than is left |
| `POST /payments/{id}/void` | empty | `200`, status `voided` | `409` something is already captured |
| `POST /payments/{id}/refunds` | `{"amount": "5.00"}` | `201` | `409` more than was captured |
| `GET /payments/{id}` | – | `200` with status, `authorized`, `captured`, `refunded` | `404` |
| `POST /acquirer/events` | an event from the acquirer | `200` applied or duplicate, `202` parked | `401` bad signature |
| `POST /admin/webhooks/{delivery_id}/replay` | empty | `202` | `409` the delivery isn't dead |

Rules for all of them:

- **Amounts are strings** in francs with two decimals. A JSON number may become a binary float on the way, and floats can't hold 0.10 exactly (`foundations/02_data_representation.md` §3.6). Inside, you convert to an integer number of Rappen (minor units).
- **Every `POST` of a merchant needs the header `Idempotency-Key`.** Missing: `400`.
- **The merchant is the header `X-Merchant-Id`** (a UUID) until week 7. That is not security. Project P7.1 replaces it with API keys. Write it in the list of known limitations.
- **A decline is a success of our API.** The issuer said no, and we report it correctly: `201` with status `declined`. HTTP errors are for requests that we could not or would not process.
- **Errors use Problem Details** (RFC 9457): JSON with `type`, `title`, `status` and `detail`. `tooling/08_fastapi_api_design.md` §2.4 has the format.

### 2.4 The contract of the mock acquirer

You write this program in week 3. It has to be stricter than your own code, because the proofs believe what it says.

| Request | Behaviour |
|---|---|
| `POST /authorizations` with `{"mti": "0100", "stan": "000123", "terminal_id": "T0000001", "amount_minor": 4250, "currency": "CHF", "reference": "<payment id>"}` | Creates a hold and answers `{"mti": "0110", "stan": "000123", "rrn": "634812000123", "code": "00"}`. A decline has `"code": "05"` and no hold |
| `POST /reversals` with `{"mti": "0420", "original_stan": …, "terminal_id": …, "reference": …}` | Releases the hold if there is one, **remembers the reversal even if there is none**, and answers `{"mti": "0430", "code": "00"}` |
| `GET /admin/holds` | All active holds with their `reference` |
| `POST /admin/mode` with `{"mode": "approve"}` | `approve`, `decline`, or `async`: answer `202` at once and send the result later as callbacks |
| `POST /admin/settle` | Takes a list of captures and the breaks to inject; returns the settlement report and a camt.053 file (week 8) |
| `POST /admin/reset` | Forget everything |

The names come from ISO 8583, the message standard of card payments. The **MTI** (message type indicator) says what kind of message it is: `0100` authorization request, `0110` its answer, `0420` reversal, `0430` its answer. The **STAN** (system trace audit number) is a six-digit number that *we* give to each request. The **RRN** (retrieval reference number) is the twelve-character reference that comes back from the acquirer's side. `code` is field 39, the response code: `00` approved, `05` do not honor. The full message is in `domain/01_card_payments.md` §3.

An `0100` with the reference of an *already reversed* authorization must be declined. Proof P5 explains why this one line decides whether the design is correct.

---

## 3. The proofs — your list, sharpened

Each proof has a **failure it injects**, an **invariant it asserts**, and **evidence it leaves behind** (a test, a graph, an EXPLAIN plan). Full specifications are in `lab/01_PROOFS.md`.

| # | Your words | The proof |
|---|---|---|
| **P1** | Correct handling of concurrent requests | 200 concurrent partial captures on one authorization: total captured never exceeds the authorized amount; the ledger balances |
| **P2** | Idempotency | The same `Idempotency-Key` sent 50× concurrently produces one effect, and every client ends with the same response; same key with a different body → `422` |
| **P3** | Duplicate-event protection | The acquirer sends each callback 10×, some out of order: each event is applied exactly once and the final state is correct |
| **P4** | Transactional outbox and recovery after crashes | `kill -9` the API and the relay at random points under load: every committed change produces its event, no event exists for rolled-back work |
| **P5** | *(added)* The unknown outcome | The acquirer approves but the response is lost: the payment enters `unknown`, the reversal worker resolves it, no hold is left orphaned |
| **P6** | Reliable webhook retries and dead-letter handling | Merchant endpoint fails 5× then recovers → delivered once on the backoff schedule; a permanently failing endpoint → DLQ, alert, replay works |
| **P7** | *(added)* Ledger invariants | Property-based tests over random operation sequences: every journal entry sums to zero; captured ≤ authorized; balances match the postings |
| **P8** | Database query optimization | With ~10M postings seeded: balance and statement queries (*statement*: one month of bookings of a merchant) meet their latency target; before/after `EXPLAIN (ANALYZE, BUFFERS)` committed |
| **P9** | Instrumentation, alerting and operational debugging | Inject 2 s acquirer latency: the burn-rate alert fires, the trace shows the slow span, the runbook leads to the cause |
| **P10** | *(added)* Reconciliation | Inject breaks (missing settlement, amount mismatch, cut-off, duplicate, a sale we don't know): the reconciler classifies every one |
| **P11** | An architecture document explaining every major trade-off | `docs/ARCHITECTURE.md` + ADRs, each with alternatives and negative consequences (`02_ARCHITECTURE_AND_DEMO.md`) |

---

## 4. Key design decisions (write each as an ADR)

| ADR | Decision to make | My recommended starting point | Why it's interesting |
|---|---|---|---|
| 001 | Architecture style | **Modular monolith**, hexagonal, one deployable API + worker processes | Lets you argue *against* microservices with evidence |
| 002 | Money representation | Integer minor units + ISO 4217 currency in a frozen value object | `foundations/02_data_representation.md` |
| 003 | Concurrency control for captures | Try **both** `SELECT … FOR UPDATE` and an optimistic `version` column behind a flag; measure | You get numbers for the classic trade-off |
| 004 | Idempotency storage | Postgres table, unique `(merchant_id, key)`, request hash, stored response, in-progress marker | The concurrent-duplicate edge case |
| 005 | Ledger model | Append-only journal entries + postings; balances derived, plus a periodic snapshot for speed | Double-entry as a checksum on money |
| 006 | Outbox relay | Polling with `FOR UPDATE SKIP LOCKED`; Debezium/logical decoding rejected for now | Simplicity vs latency |
| 007 | Transport to workers | RabbitMQ (quorum queues, manual acks, DLX) | Refreshes your CV; compare with Postgres-only |
| 008 | Webhook retry scheduling | DB-scheduled `next_attempt_at` (durable, queryable) vs broker delays | Observability of retries |
| 009 | Isolation level | Read Committed + explicit row locks, Serializable for the reconciler's checks | Week 1, used for real |
| 010 | Sync vs async API | Start with sync endpoints + psycopg 3 in the threadpool; measure before going async | `tooling/08_fastapi_api_design.md` |
| 011 | Partitioning | Postings partitioned by month once seeding proves the need | P8 evidence decides |

**Terms in this table.** A *modular monolith* is one deployable program with strict internal borders (`tooling/09_monolith_microservices.md` §1). *Hexagonal* means that the business rules don't import the database or the web framework (`week5_architecture/03_hexagonal_clean_onion.md`). *Debezium* reads the database's change log instead of polling a table (`week4_architecture/02_pubsub_messaging.md` §3.3). A *quorum queue* is a RabbitMQ queue replicated over several nodes, and a *DLX* (dead letter exchange) receives messages that a queue gives up (`domain/03_cv_stack_refresh.md` §1). The isolation levels are in `week1_databases/01_acid_and_isolation.md` §4.

**Write the ADR after the measurement, not before.** For 003, 004, 006, 007, 010 and 011 a practice project gives you numbers. The recommended starting point is a hypothesis. If your numbers disagree, your numbers win, and you have the best interview story of all: "I expected X and measured Y."

---

## 5. Stack

Python 3.13 or newer · **uv** · FastAPI · SQLAlchemy 2.0 (Core for the locking-sensitive paths) · psycopg 3 · PostgreSQL 17 or newer · RabbitMQ 4 (pika or aio-pika) · Docker Compose · Toxiproxy · OpenTelemetry · Prometheus · Grafana · Jaeger or Tempo · k6 · pytest + **hypothesis** · ruff · mypy (strict on `domain/`) · import-linter · GitHub Actions. **Optional final milestone:** Terraform to AWS (ECS Fargate + RDS) with OIDC from GitHub Actions.

| Tool | What it does here |
|---|---|
| **uv** | Creates the project, installs packages, keeps exact versions in `uv.lock` |
| **SQLAlchemy Core** | Builds and runs SQL from Python. *Core* is the layer without objects-to-tables mapping, so you see every statement and lock |
| **psycopg 3** | The PostgreSQL driver. You may use it directly, without SQLAlchemy, for all proofs |
| **pika / aio-pika** | RabbitMQ clients, blocking and async |
| **Toxiproxy** | Network faults on command |
| **k6** | Load generator; scenarios are written in JavaScript |
| **hypothesis** | Generates random test cases and shrinks a failing one to the smallest |
| **ruff**, **mypy** | Linter and formatter; type checker |
| **import-linter** | Fails the build when a module imports something it must not |
| **testcontainers** | Starts a throw-away PostgreSQL in Docker from inside a test |

PostgreSQL 19 is the newest major version. The lab works on 17 to 19. Version 17 is the default because the practice harness uses it, so your measurements stay comparable. If you choose 18 or 19, change the volume line in the Compose file to `pgdata:/var/lib/postgresql`: since version 18 the image stores the data one level higher and refuses to start with the old path.

---

## 6. Repository layout

```text
pypay/
├── Makefile                 up · test · prove · load · chaos · seed · lint
├── docker-compose.yml       postgres · rabbitmq · toxiproxy · api · relay · dispatcher
│                            reversal-worker · reconciler · mock-acquirer · mock-merchant
│                            otel-collector · prometheus · grafana · jaeger
├── docs/
│   ├── ARCHITECTURE.md      the document you'll walk interviewers through
│   ├── adr/                 0001-…md onwards
│   ├── runbooks/            one per alert
│   └── evidence/            EXPLAIN plans, load-test reports, dashboard screenshots
├── src/pypay/
│   ├── domain/              money.py · payment.py · ledger.py · events.py · ports.py   (no I/O)
│   ├── application/         commands.py · services.py · unit_of_work.py
│   ├── adapters/            postgres/ · acquirer/ · rabbitmq/ · webhooks/ · clock.py
│   └── entrypoints/         api.py · relay.py · dispatcher.py · reversal_worker.py · reconciler.py
├── services/
│   ├── mock_acquirer/       failure modes via an admin endpoint
│   └── mock_merchant/
├── tests/
│   ├── unit/                domain only, < 1 s, no containers
│   ├── integration/         real Postgres via testcontainers
│   └── proofs/              p01_concurrency.py … p10_reconciliation.py
├── load/                    k6 scripts
└── ops/                     grafana dashboards · prometheus rules · toxiproxy config
```

The four folders under `src/pypay/` are the hexagon. `domain/` holds the rules and imports only the standard library. `application/` holds one function per command ("capture a payment") and opens the transaction. `adapters/` talks to the outside: SQL, HTTP, RabbitMQ. `entrypoints/` starts programs. Imports go only inward. All workers are the same Docker image with another start command: one codebase, several processes.

### 6.1 Create the project

You need Docker with Compose, uv, Git and `make`. Check them with `docker compose version`, `uv --version`, `git --version`, `make --version`.

```bash
uv init --package --python 3.13 pypay && cd pypay
uv add fastapi uvicorn "psycopg[binary,pool]" httpx pika prometheus-client
uv add --dev pytest hypothesis ruff mypy import-linter
mkdir -p src/pypay/{domain,application,adapters,entrypoints} services migrations load ops
mkdir -p tests/{unit,integration,proofs} docs/{adr,runbooks,evidence}
touch src/pypay/{domain,application,adapters,entrypoints}/__init__.py
```

`uv init --package` creates the `src/` layout, a `README.md` and a Git repository. `psycopg[binary,pool]` includes a compiled driver and the connection pool.

Add this to `pyproject.toml`:

```toml
[tool.pytest.ini_options]
testpaths = ["tests/unit"]                       # plain `pytest` runs only the fast tests
python_files = ["test_*.py", "p[0-9][0-9]_*.py"]  # so that p01_concurrency.py is collected
addopts = "-ra"

[tool.importlinter]
root_package = "pypay"
include_external_packages = true

[[tool.importlinter.contracts]]
name = "Layers point inward"
type = "layers"
layers = ["pypay.entrypoints", "pypay.adapters", "pypay.application", "pypay.domain"]

[[tool.importlinter.contracts]]
name = "The domain does no I/O"
type = "forbidden"
source_modules = ["pypay.domain"]
forbidden_modules = ["fastapi", "httpx", "psycopg", "pika", "sqlite3", "socket"]
```

- ⚠️ `python_files` matters. By default pytest collects only `test_*.py` and `*_test.py`. Without this line, `pytest tests/proofs` finds nothing, says "no tests ran", and you may believe that everything is fine.
- mypy needs no section here. `strict` can only be switched on for a whole run, not for one package in the configuration, so the Makefile runs mypy twice: strict for the domain, normal for the rest.
- `import-linter` is explained in `week5_architecture/06_architecture_practices.md` §4.3.

### 6.2 The Dockerfile and Compose file

One image for everything. The multi-stage version with an explanation of each line is in `week3_infra/01_docker.md` §3.4; this shorter one is enough for the lab:

```dockerfile
FROM python:3.13-slim
COPY --from=ghcr.io/astral-sh/uv:0.14 /uv /bin/uv
ENV UV_PYTHON_DOWNLOADS=0 UV_LINK_MODE=copy PYTHONUNBUFFERED=1 PATH="/app/.venv/bin:$PATH"
WORKDIR /app
COPY pyproject.toml uv.lock README.md ./
RUN uv sync --locked --no-dev --no-install-project
COPY src/ ./src/
COPY services/ ./services/
RUN uv sync --locked --no-dev
RUN useradd --uid 10001 app
USER 10001
```

The dependencies are installed before the source code is copied, so a code change doesn't download them again. `README.md` is needed because `pyproject.toml` names it as the package description.

`docker-compose.yml`. Start with `postgres`, and add each service in the week that needs it:

```yaml
x-app: &app                              # a template; services copy it with <<: *app
  build: .
  image: pypay:dev
  environment:
    DSN: postgresql://pypay:pypay@postgres:5432/pypay
    ACQUIRER_URL: http://toxiproxy:18099
    ACQUIRER_TIMEOUT_S: "5"
    ACQUIRER_WEBHOOK_SECRET: lab-secret   # the mock signs its callbacks with it, the API verifies (P3)
    AMQP_URL: amqp://guest:guest@rabbitmq:5672/
    CAPTURE_STRATEGY: ${CAPTURE_STRATEGY:-guarded}
    WEBHOOK_BASE_DELAY_S: "0.1"          # short for the proofs; the default in the code is 2
    WEBHOOK_MAX_ATTEMPTS: "8"
  depends_on:
    postgres: {condition: service_healthy}

services:
  postgres:                              # week 1
    image: postgres:17
    environment: {POSTGRES_USER: pypay, POSTGRES_PASSWORD: pypay, POSTGRES_DB: pypay}
    ports: ["127.0.0.1:5440:5432"]
    volumes:
      - pgdata:/var/lib/postgresql/data
      - ./migrations:/docker-entrypoint-initdb.d:ro
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U pypay -d pypay -h 127.0.0.1"]
      interval: 2s
      retries: 30

  api:                                   # week 2
    <<: *app
    command: uvicorn --factory pypay.entrypoints.api:create_app --host 0.0.0.0 --port 8000
    ports: ["127.0.0.1:8000:8000"]
    healthcheck:
      test: ["CMD", "python", "-c", "import urllib.request as u; u.urlopen('http://127.0.0.1:8000/health', timeout=2)"]
      interval: 2s
      retries: 15

  mock-acquirer:                         # week 3
    <<: *app
    command: uvicorn services.mock_acquirer.app:app --host 0.0.0.0 --port 8099
    ports: ["127.0.0.1:8099:8099"]

  toxiproxy:                             # week 3
    image: ghcr.io/shopify/toxiproxy:2.9.0
    command: ["-host=0.0.0.0", "-config=/config/toxiproxy.json"]
    volumes: ["./ops/toxiproxy.json:/config/toxiproxy.json:ro"]
    ports: ["127.0.0.1:8474:8474"]

  reversal-worker:                       # week 3
    <<: *app
    command: python -m pypay.entrypoints.reversal_worker

  rabbitmq:                              # week 4
    image: rabbitmq:4-management
    ports: ["127.0.0.1:5672:5672", "127.0.0.1:15672:15672"]
    healthcheck:
      test: ["CMD", "rabbitmq-diagnostics", "-q", "ping"]
      interval: 5s
      retries: 20

  relay:                                 # week 4
    <<: *app
    command: python -m pypay.entrypoints.relay

  dispatcher:                            # week 4
    <<: *app
    command: python -m pypay.entrypoints.dispatcher

  mock-merchant:                         # week 4
    <<: *app
    command: uvicorn services.mock_merchant.app:app --host 0.0.0.0 --port 8098
    ports: ["127.0.0.1:8098:8098"]

  k6:                                    # week 4: starts only on demand
    image: grafana/k6:latest
    profiles: ["load"]
    volumes: ["./load:/load:ro"]

volumes:
  pgdata:
```

What you need to know to use it:

- **PostgreSQL is on port 5440 of your machine**, because the practice harness uses 5432 to 5434. Both can run together. The API uses port 8000, like most practice services, so stop one before you start the other.
- **`migrations/` is mounted as the init folder.** The PostgreSQL image runs the `*.sql` files there in alphabetical order, but **only when the data volume is empty**. After you add or change a file, run `make reset`. Data in the lab is disposable. In production you would use Alembic and small compatible steps (`week1_databases/06_scaling.md` §7.4).
- `create_app` is a function that builds the application (`--factory`), so tests can build their own. It also needs a small endpoint `GET /health` that answers `200`; Compose calls it to find out when the API is ready.
- `${CAPTURE_STRATEGY:-guarded}` takes the value from your shell and uses `guarded` if there is none. So `CAPTURE_STRATEGY=naive docker compose up -d api` restarts the API with another strategy.
- The API reaches the acquirer only through Toxiproxy (port 18099 inside the Compose network). The tests reach the mock's admin endpoints directly on 8099.
- Services start in any order. The relay may start before RabbitMQ is ready, so every worker needs a loop that reconnects after an error and a short pause.

The file `toxiproxy.json` in the folder `ops/` creates the proxy at start:

```json
[{"name": "acquirer", "listen": "0.0.0.0:18099", "upstream": "mock-acquirer:8099", "enabled": true}]
```

### 6.3 The Makefile

A **Makefile** gives short names to long commands. `make prove` runs the lines under `prove:`. Those lines must start with a tab, not with spaces.

```makefile
SHELL = /bin/bash
COMPOSE = docker compose
export DSN = postgresql://pypay:pypay@127.0.0.1:5440/pypay
export PROFILE ?= short

.PHONY: up reset test lint prove prove-full psql seed

up:            ## build, start, wait until healthy
	$(COMPOSE) up -d --build --wait
reset:         ## throw the database away and start again
	$(COMPOSE) down -v
	$(MAKE) up
test:          ## fast tests, no containers
	uv run pytest tests/unit
lint:
	uv run ruff check .
	uv run mypy --strict src/pypay/domain
	uv run mypy src
	uv run lint-imports
prove:         ## the proofs that finish in a few minutes
	uv run pytest tests/proofs -v
prove-full:    ## long crash test, 10M rows, alert test; run it in the evening
	set -o pipefail; PROFILE=full uv run pytest tests/proofs -v | tee docs/evidence/prove-full.txt
psql:
	$(COMPOSE) exec postgres psql -U pypay pypay
seed:
	$(COMPOSE) exec -T postgres dropdb -U pypay --if-exists pypay_perf
	$(COMPOSE) exec -T postgres createdb -U pypay pypay_perf
	cat migrations/*.sql load/seed.sql | $(COMPOSE) exec -T postgres psql -q -U pypay -v ON_ERROR_STOP=1 pypay_perf
```

- `.PHONY` says that these names are commands, not files. Without it, `make test` might do nothing because a file or folder with that name exists.
- `set -o pipefail` (a feature of bash) makes the line fail when pytest fails. Without it, the result of the line is the result of `tee`, which always succeeds.
- `up --wait` returns when all services are running or healthy, and fails when one stops.
- **Two profiles.** P4 in full runs ten minutes, P8 needs ten million rows, and P9 waits for an alert. Nobody shows that live. `make prove` runs a short P4 and skips P8 and P9; `make prove-full` runs everything and keeps the log. The tests read the variable `PROFILE`.
- **`make seed` fills its own database, `pypay_perf`,** for P8. The other proofs empty the tables of `pypay` before each test, so ten million rows would not survive there.

**Check of the set-up:** after `make up`, the command `docker compose ps` shows `postgres` as `healthy`, and `make psql` opens a prompt `pypay=#` (leave it with `\q`).

*If not:* `port is already allocated` → another program uses the port; find it with `lsof -i :5440`. `missing separator` from make → spaces instead of a tab. `make up` hangs → `docker compose logs --tail 50 <service>` shows why the service doesn't become healthy. `password authentication failed` → the volume was created earlier with another password: `make reset`.

---

## 7. Milestones — fitted to the Bern Sprint

| Week | Milestone | Proofs done | Evidence to commit | Practice day that feeds it |
|---|---|---|---|---|
| **1** | Repo, CI skeleton, domain core with zero-I/O tests, ADR 001–002, compose with Postgres | — | Domain suite < 1 s | P0.1 Money, P0.2 Unknown outcome |
| **2** | API + Postgres + idempotency + concurrency control | **P1, P2** | Throughput/conflict numbers per strategy (ADR 003, 004) | P1.1 Lose money, P1.2 Concurrent duplicate |
| **3** | Mock acquirer, unknown outcome + reversal worker, inbound callbacks + inbox | **P3, P5** | Proof logs; disagreement count = 0 | P2.1 Three clients, P10.1 Unknown outcome |
| **4** | Outbox + relay + RabbitMQ + webhook dispatcher + DLQ + replay | **P4, P6** | Crash-test log; retry timeline | P4.1 Outbox under kill -9, P8.1 Terminal link |
| **5** | Ledger property tests; aggregates and hexagonal layout enforced | **P7** | Shrunk counterexample; import-linter in CI | P5.1 Aggregates, P5.2 Hexagonal core |
| **6** | Observability, SLOs, burn-rate alerts, runbooks; seed 10M postings; query optimisation; load | **P8, P9** | Grafana screenshots, EXPLAIN before/after, capacity statement, game-day postmortem | P1.3 Slow queries, P9.1 Knee, P9.2 Game day |
| **7** | `make prove`, ARCHITECTURE.md final, README, demo rehearsal | **P11** | 10-minute demo recording | P7.1 Secure the API, P7.2 Design doc |
| **8** | Reconciler with settlement report + camt.053; *(optional)* Terraform to AWS, OIDC deploy | **P10** | Recon report on injected breaks; cost note | P6.1 Recon engine, P10.2 Recon job |

**How practice and lab connect:** practice-day projects (`practice/`) are standalone experiments where you build the wrong way first and measure; the lab gets only the winning decision, ported within 48 hours with an ADR that quotes the numbers. That keeps pypay clean and makes every ADR evidence-based.

**Pace:** ~1.5 h/day on the lab on study days, plus one practice day a week whose winners you port in; the rest goes to theory, drills and applications. The lab *is* your revision: every proof forces you through a chapter of this hub. The daily tasks are in `career/00_BERN_SPRINT.md`.

**If you fall behind,** cut in this order: AWS, P10's camt.053 part, P9's second alert, P8's partitioning. Never cut P1, P2, P4 or P5. They are the four stories that payment companies ask for.

Each week below has steps, a check and typical problems. The specifications of the proofs are in `lab/01_PROOFS.md`.

### 7.1 Week 1 — the core without I/O

1. Create the project (§6.1), start PostgreSQL (§6.2), commit.
2. Write `src/pypay/domain/money.py`. `Money` is a frozen dataclass with `minor: int` and `currency: str`. It refuses floats, adds only equal currencies, and parses `"42.50"` through `Decimal`. You build it with all edge cases in project P0.1; the chapter version is in `week5_architecture/02_ddd_tactical.md` §1.4.
3. Write `src/pypay/domain/ledger.py` and `src/pypay/domain/payment.py` against the interface in `lab/01_PROOFS.md`, "The core schema", subsection "The domain interface". Copy the transition table from there into a dictionary first, then write the methods.
4. Write unit tests: one for each allowed transition, one parametrised test for *all* forbidden pairs of state and operation, one that an unbalanced entry is refused.
5. Set up CI (continuous integration: a server runs your checks on every push) in the file `.github/workflows/ci.yml`:

    - trigger on `push` and `pull_request`
    - check out the code, install uv, then run `uv sync --locked`, `make lint` and `make test`
    - the complete workflow with every key explained is in `week3_infra/04_cicd.md` §2.2

6. Write ADR-001 and ADR-002 with the template in `lab/02_ARCHITECTURE_AND_DEMO.md` §2.

**Done when** `make test` needs less than one second, and adding `import psycopg` to `src/pypay/domain/money.py` makes `make lint` fail. Remove the line again.

**Typical problems.** *The tests need two seconds:* look with `uv run pytest --durations=5`; the usual cause is an import of FastAPI through a shared helper. *`Money(0.1 + 0.2, "CHF")` is accepted:* check the type in `__post_init__`, because annotations are not checked at run time, and remember that `bool` is a subclass of `int`.

### 7.2 Week 2 — API, idempotency, concurrency (P1, P2)

1. Save the core schema as `0001_core.sql` in the folder `migrations/`. Run `make reset`, then `\d payments` in `make psql` to see the table.
2. Write `src/pypay/entrypoints/api.py` with `create_app()`: a connection pool (`psycopg_pool.ConnectionPool`, `min_size=5, max_size=20`) opened in the lifespan, and plain `def` endpoints. FastAPI runs them in 40 threads (`tooling/08_fastapi_api_design.md` §1.3).
3. Implement `POST /payments` **with a fake acquirer inside the process that always approves**. The real one comes next week. Keep the port `AcquirerGateway` so that you only exchange the adapter.
4. Write the repository and the capture use case with the guarded `UPDATE`. In the same transaction: ledger entry and postings.
5. Copy the two files from `lab/01_PROOFS.md`, "The test tools", to `tests/proofs/`. Write P1, see it pass, then break the code on purpose and see it fail.
6. Add the idempotency table logic. Write P2.
7. Add the two other locking strategies behind `CAPTURE_STRATEGY=guarded|pessimistic|optimistic`, measure, write ADR-003 and ADR-004.

**Done when** P1 and P2 are green ten times in a row (`for i in $(seq 10); do make prove || break; done`). A race that appears once in five runs is still a bug.

**Typical problems.** *`PoolTimeout: couldn't get a connection`:* a code path takes a connection and never returns it, or takes a second one while it holds the first. *Everything is green at once:* check that the requests really overlap; the P1 section shows how.

### 7.3 Week 3 — the outside world lies (P3, P5)

1. Write the mock acquirer from the contract in §2.4. Test it with `curl` alone, before you connect anything.
2. Add `toxiproxy`, and write the HTTP adapter for the port `AcquirerGateway`: one `httpx.Client` for the whole process, `timeout=ACQUIRER_TIMEOUT_S`. It translates the answer to `APPROVED` or `DECLINED`, a `202` (mode `async`) to `PENDING`, and every timeout or broken connection to `UNKNOWN`. With `PENDING` the payment stays `authorizing` until the callback arrives. A connection that was *refused* never carried the request, but treat it as `UNKNOWN` too. It costs one harmless reversal.
3. Split the authorization into two transactions with the call between them. Then add the `unknown` state, the `reversals` table, the worker and the sweeper (P5).
4. Add `POST /acquirer/events`, the inbox and the parked events (P3).

**Done when** P3 and P5 are green and the orphan count is 0, also when you kill the API in the middle of an authorization.

**Typical problems.** *All payments become `unknown`:* the API points to the mock through a proxy that doesn't exist; `curl -s localhost:8474/proxies` must list `acquirer`. *The reversal never succeeds:* the toxic from an earlier test is still active; `curl -X POST localhost:8474/reset`.

### 7.4 Week 4 — messages (P4, P6)

1. Add `INSERT INTO outbox` to every state change, in the same transaction. Write the relay (`week4_architecture/02_pubsub_messaging.md` §3.3 has a small one; yours needs reconnects and a clean stop on SIGTERM).
2. Declare the RabbitMQ objects in code at the start of the relay *and* of the dispatcher. Declaring twice with the same arguments does nothing.

    - topic exchange `pypay.events`, durable; the routing key is the event type, such as `payment.captured`
    - quorum queue `webhooks`, bound with `payment.#`, with dead letter exchange `pypay.dlx`
    - fanout exchange `pypay.dlx` and quorum queue `webhooks.dead`

3. Write the audit consumer and P4.
4. Write the mock merchant, the dispatcher in its two halves (consumer and sender) and P6.

**Done when** the short P4 shows zero lost events, and the full P4 shows zero lost events and at least one duplicate. No duplicate at all means that your kills never hit the critical moment, not that your code is perfect.

**Typical problems.** *`PRECONDITION_FAILED - inequivalent arg`:* a queue with this name exists with other arguments; delete it in the UI at http://localhost:15672 (guest/guest). *Messages vanish:* no queue was bound when the relay published; use `mandatory=True` and publisher confirms.

### 7.5 Week 5 — the model under pressure (P7)

1. Write the state machine test of P7 and run it with 200 examples.
2. Insert the bug described there, keep the shrunk counterexample in `docs/evidence/p07_shrunk.txt`, and repair the code.
3. Port the results of P4.1, P5.1 and P5.2. Write ADR-005 to ADR-009 for decisions that are already in the code.
4. Compare the domain and the database. Each rule in the `CHECK` constraints must have a test in the domain, and the other way round, or a sentence that says why not.

**Done when** CI runs P7 on every push in less than 30 seconds.

### 7.6 Week 6 — operate it (P8, P9)

1. Metrics: expose `/metrics` with a histogram per route. Traces: instrument FastAPI and httpx. The code is in `tooling/10_observability.md` §3.2, the collector, Jaeger, Prometheus and Grafana containers in §6.1. In Compose, Prometheus scrapes `api:8000`.
2. Write the recording rules and the alert (P9), one dashboard with four panels (rate, errors, p99, outbox lag) and one runbook per alert.
3. Run `make seed`, then the steps of P8. Save every plan.
4. Run the load test and write the capacity statement: "N authorizations per second at p99 < 800 ms on this machine; the limit is X."
5. Do the game day of P9.2 and write the postmortem.

**Done when** `docs/evidence/` contains the plans before and after, the load report, three screenshots and the postmortem.

### 7.7 Week 7 — tell the story (P11)

1. Fill `docs/ARCHITECTURE.md` (`lab/02_ARCHITECTURE_AND_DEMO.md` §1).
2. Clone the repository into an empty folder and run `make up && make prove`. Everything you forgot to commit shows up now.
3. Search the repository for secrets and real card numbers before you publish it. Test card numbers that fail the Luhn check (`domain/01_card_payments.md` §1.4) can't be mistaken for real ones.
4. Record the demo.

### 7.8 Week 8 — reconcile, and optionally deploy (P10)

1. Extend the mock acquirer with `/admin/settle`.
2. Port the matcher from project P6.1 and the job from P10.2. Write P10.
3. *Optional:* AWS. The plan with costs is in `workshop/05_pypay_capstone.md`, "Week 11".

---

## 8. Definition of done

- [ ] `make up && make prove` from a clean clone prints every proof of the short profile green; the log of the last `make prove-full` is in `docs/evidence/`.
- [ ] Domain tests run in under a second with no containers; import-linter enforces the dependency rule in CI.
- [ ] Every ADR lists alternatives and **negative** consequences.
- [ ] Each alert has a runbook; each proof has committed evidence.
- [ ] No real card data anywhere — synthetic PANs that fail the Luhn check, or tokens only.
- [ ] README opens with a 30-second summary, a diagram, and "how to run the proofs."
- [ ] For every proof you have seen it **fail** once, with the mechanism switched off.
- [ ] You can give the 10-minute demo (`lab/02_ARCHITECTURE_AND_DEMO.md` §3) without notes.

---

## 9. How it maps to interview questions

| They ask… | You answer from… |
|---|---|
| "Tell me about a system you designed" | The whole lab — ARCHITECTURE.md |
| "How do you handle concurrency?" | P1 and ADR 003, with numbers |
| "How do you make an API idempotent?" | P2 and the concurrent-duplicate edge case |
| "Explain the outbox pattern" | P4 — and the crash log that proves it |
| "What happens when a downstream times out?" | P5 — the unknown state and reversals |
| "How do you debug production?" | P9 — the alert, the trace, the runbook |
| "How do you optimise a slow query?" | P8 — the EXPLAIN before/after |
| "Monolith or microservices?" | ADR 001 |
| "What would you do differently?" | The negative-consequences sections of your ADRs |

Say plainly what the lab is: a personal project with synthetic data and simulated partners. Never let an interviewer believe that it ran in production. Its value is that you can show the code, the failure and the number, which you can't do with an employer's system.

---

## Self-check

1. In one sentence: why payments + ledger rather than any other showcase?
2. What are the three changes to the original proposal, and why each?
3. Name the eleven proofs from memory.
4. Which components exist only to inject failures?
5. Which ADRs are deliberately set up to produce numbers rather than opinions?
6. What does "done" mean for the lab?

<details markdown="1">
<summary><strong>Answers</strong></summary>

**1.** It is the domain you already work in and the one Swiss payment companies hire for, and it needs concurrency, persistence, messaging, reliability and operations for real reasons.

**2.** (a) Make the failures the product: each guarantee is an automated proof, because evidence convinces more than slides. (b) Real card semantics with authorize, capture, void, refund and the unknown outcome: it connects the lab to your experience and makes it specific. (c) A Swiss piece, CHF and camt.053: the interviewer sees their own world.

**3.** P1 concurrent captures, P2 idempotency, P3 duplicate and out-of-order events, P4 outbox under crashes, P5 the unknown outcome, P6 webhook retries and DLQ, P7 ledger invariants with random operations, P8 query optimisation, P9 alerting and debugging, P10 reconciliation, P11 the architecture document.

**4.** The mock acquirer (timeouts, duplicates, wrong order, settlement breaks), the mock merchant (fails on demand) and Toxiproxy (network faults). In a real system they are replaced by partners who do the same without being asked.

**5.** ADR-003 (three ways to protect captures, measured at 10, 50 and 200 clients) and ADR-011 (partition only if P8 shows the need) most clearly. ADR-010 (sync or async) also says "measure before you change". ADR-004, 006 and 007 quote numbers from the practice projects.

**6.** From a clean clone, `make up && make prove` is green; the domain tests need under a second and the dependency rule is enforced in CI; every ADR names negative consequences; every alert has a runbook and every proof has evidence; there is no real card data; and you can give the demo without notes.

</details>
