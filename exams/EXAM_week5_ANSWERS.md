# Week 5 Exam — Answer Key

> The bar is 85 because the CV claims this. For every answer, the grader's question is: *does this sound like someone who has done it, or read about it?* Connect to Bold/Headcount365 wherever the question allows.

---

## Section A (20 pts)

### A1 — DDD's claim (4 pts)

**Claim:** the hardest part of software is the domain's complexity, so the model of the domain — expressed in the code and in a language shared with domain experts — should be the organizing center of the system. **Not worth it when:** the domain is simple or generic (CRUD forms, integrations-only glue) — DDD's cost is modeling effort and indirection, which only pays where domain logic is genuinely complex and changing. Applying aggregates and ACLs to a contact-form app is over-engineering; the *strategic* half (bounded contexts, context mapping) is cheap and nearly always useful.

### A2 — Bounded context (6 pts)

A boundary within which a model and its **ubiquitous language** are consistent — every term has exactly one meaning inside it. No universal "Customer": to Billing a customer is a payment method and credit state; to Support, a ticket history and SLA; to Marketing, a segment and consents. One merged model becomes a **god object** serving no one precisely, coupling every team. Better service boundary than a technical layer because a context is **cohesive in meaning and change**: one team, one language, one reason to change — whereas layer-boundaries (all-controllers, all-repositories) split every feature across every service and force lockstep deploys (the distributed monolith, D6).

### A3 — Subdomain triage (4 pts)

**Core** — your differentiator: model deeply, put your best people, custom-build (for Bold: payment orchestration). **Supporting** — necessary, not differentiating: build simply, keep thin (merchant onboarding). **Generic** — solved industry-wide: buy/adopt (auth, email, accounting). It's a **budgeting decision** because design effort is finite: every hour of deep modeling spent on a generic subdomain is stolen from the core — the classification tells you where sophistication *pays*.

### A4 — Anticorruption layer (6 pts)

A translation layer that converts an external system's model into *your* context's model at the boundary, so foreign concepts never leak inward. Needed when integrating legacy/third-party systems whose language would corrupt yours.
**Own example (required):** the Headcount365 middleware — each HR/finance vendor (each with its own employee/payroll model) got an adapter translating to our canonical domain model; vendor quirks lived in the adapter, and the domain never learned them. That *is* an ACL — say it with that word.
**Leak tell:** vendor vocabulary or shapes appearing inside domain code — a `workday_employee_id` on your entity, a domain conditional on `if vendor == "adp"`, or a domain model growing a field only because one vendor sends it.

---

## Section B (25 pts)

### B1 — Entity vs VO (4 pts)

**Test: does identity matter independent of attributes?** Entity: identity over time (Payment #123 stays #123 through state changes) — equality by ID. Value object: *is* its attributes (\$10 USD equals any other \$10 USD) — equality by value, no lifecycle. Immutable because a value with identity-free equality that *mutates* corrupts every holder sharing it (aliasing — pure Week 2 reference semantics); immutability also makes VOs safely shareable, hashable, and side-effect-free.

### B2 — Money (4 pts)

`Money` makes invalid operations **unrepresentable at type level**: adding USD to EUR raises (or doesn't type-check) instead of silently producing garbage; construction can enforce currency-valid scale and rounding policy lives in one place. `Decimal` + separate currency string can drift apart — nothing stops `amount_usd + amount_eur` or a negative refund of the wrong sign. "Make illegal states unrepresentable": move invariants from runtime discipline into structure, so the bug can't be written.

### B3 — Aggregate (8 pts) — the definitional question

A **consistency boundary**: a cluster of entities/VOs treated as one unit for changes, with a single **root** entity that is the only entry point — outside code holds references only to the root, and all mutations go through it so it can enforce invariants. Properties: (1) root controls all access; (2) **invariants are consistent within the boundary at every transaction commit**; (3) external references are to the root's ID only.
**One aggregate per transaction** because the aggregate *defines* what must be transactionally consistent; if two aggregates must commit together, either the boundary is wrong or the second change belongs in an eventually-consistent reaction (domain event). Cross-aggregate transactions reintroduce the coupling and lock contention aggregates exist to prevent.
**Inside `Payment`:** "captured amount ≤ authorized amount" — must never be violated even transiently, so it lives within the boundary. **Deliberately outside:** "merchant's daily settlement total equals sum of captures" — spans many payments; enforcing it in-transaction serializes all of a merchant's payments; it's an eventually-consistent read model/reconciliation concern.

### B4 — Oversized aggregates (3 pts)

Consequences: **lock contention/serialization** (every order-line edit locks the whole Order-with-history), and loading cost (hydrate a huge graph per small change; memory + latency). Reference by **ID** because object references pull the other aggregate into your consistency boundary (and your ORM session), quietly merging transactions and enabling deep traversal coupling; IDs keep boundaries honest and let the other side be loaded/scaled/stored independently.

### B5 — Events (3 pts)

The aggregate **records** events (appends to an internal list) and the application layer publishes them **after the transaction commits** — publishing from inside the aggregate couples the domain to messaging infrastructure and risks announcing things that then roll back (phantom events). Domain events: internal, rich, may change with the model. Integration events: the published *contract* for other contexts — stable, versioned, minimal. Separate because you must be able to refactor internals without breaking subscribers.

### B6 — Anemic model (3 pts)

Entities that are bags of getters/setters with all behavior in "service" classes — object-oriented in syntax, procedural in fact. Anti-pattern because invariants can't be enforced where the data lives (any service can put the object into an illegal state) and logic scatters/duplicates. **Tell:** services full of `obj.set_x(); obj.set_y(); save(obj)` sequences — and the aggregate having public setters at all. (Honest caveat: for genuinely CRUD domains, anemic + transaction script is fine; the sin is pretending it's DDD.)

---

## Section C (20 pts)

### C1 — The single idea (4 pts)

**Dependencies point inward: the domain knows nothing about infrastructure; the outside talks to the core through interfaces the core defines.** Tests you've achieved it: (1) domain package imports no framework/ORM/HTTP (checkable with import-linter — a fitness function); (2) unit tests of business logic run **with no DB, broker, or network**, in milliseconds; (3) you can swap Postgres→DynamoDB or Flask→FastAPI by writing a new adapter, touching zero domain files.

### C2 — Ports and adapters (5 pts)

**Port:** an interface, in the application's language, describing a needed or offered interaction (`PaymentRepository`, `NotificationSender`). **Adapter:** the technology-specific implementation (Postgres repo, SES sender, FastAPI controller). **Driving** (primary): world → app (HTTP controller, CLI, consumer) — the adapter *calls* the app through its use-case port. **Driven** (secondary): app → world (DB, broker) — the app calls the port; the adapter implements it. **The application defines every port; it implements the driving ones' inner side and merely *declares* the driven ones — adapters implement those.** Cockburn drew a polygon to kill the idea of a privileged "top" and "bottom": DB and UI are *both* just outside; there are only inside, ports, and outside — many equivalent edges.

### C3 — Hexagonal vs Clean vs Onion (5 pts)

Honest framing: **they are the same idea with different diagrams and emphases.** Hexagonal (Cockburn, 2005): the inside/outside split and ports-and-adapters vocabulary; deliberately un-layered. Onion (Palermo, 2008): concentric rings — domain model at center, domain services, application services, infrastructure outermost; adds explicit ring structure. Clean (Martin, 2012): synthesizes both — entities/use-cases/interface-adapters/frameworks + the named **Dependency Rule** (source dependencies point inward only) and crossing-boundary DTO discipline. Interview move: state the equivalence *first*, then differentiate — pretending they're deeply different signals book-knowledge.

### C4 — Port ownership (3 pts)

**The domain/application layer owns the port interface** — it must live in the inner package. If it lives in infrastructure, the dependency arrow flips: the application imports infrastructure to know its own interface, the core is no longer independently compilable/testable, and the interface starts mirroring the technology (methods shaped like SQL/HTTP) instead of the domain's needs — DIP inverted back to coupling.

### C5 — Honest cost (3 pts)

Cost: more files and indirection, mapping layers (domain ↔ ORM ↔ DTO), a learning curve, and ceremony that pure CRUD doesn't repay. Skip it for: small services, prototypes, CRUD apps, code without complex domain logic. Incremental adoption in a live system: pick **one aching seam** (e.g., the payment provider), define a port, wrap current code as the first adapter, redirect callers, test the core in isolation — then repeat where it hurts next. No big-bang rewrite; the architecture arrives boundary by boundary.

---

## Section D (20 pts)

### D1 — SRP via actors (5 pts)

SRP: **a module should be responsible to exactly one actor** — one group of people who request changes. "Does one thing" is poor because "thing" has no size: it forbids nothing and justifies anything. Actor-framing gives a test: if Finance and Compliance both drive changes to the same class, it has two masters — split it. **Divergent change:** one class changes for many reasons (SRP violation, too much in one place). **Shotgun surgery:** one logical change touches many classes (responsibility smeared too thin). Opposite failure modes; good design minimizes both.

### D2 — LSP (4 pts)

Behavioral rules for a subtype: **preconditions may not strengthen; postconditions may not weaken; invariants preserved; no new exception types** callers of the base wouldn't expect. Square/Rectangle: mutable `set_width` breaks the rectangle's invariant-expectation (`set_width` then `height` unchanged) — but **immutable** shapes have no setters; `Square(4)` simply *is* a valid `Rectangle(4,4)` and no client expectation exists to violate. Client smell: `isinstance` checks or type-switches before using a subtype ("if it's a Square, do it differently") — the substitution has already failed.

### D3 — OCP in Python (3 pts)

(1) **Registry + dispatch**: a dict of handlers, new case = new registration, no `if/elif` edit; (2) **strategy via first-class functions/callables** passed in; (3) **ABC/Protocol implementations** discovered polymorphically (also: `functools.singledispatch`, plugins via entry points). **Rule of Three:** don't build the abstraction until the third concrete case — it protects against speculative generality: abstracting on one example encodes the wrong axis and OCP-ossifies the wrong seam.

### D4 — Redundant GoF patterns (3 pts)

**Strategy** → plain functions/lambdas as arguments. **Command** → callables/closures (`partial`). **Iterator** → the protocol + generators. **Singleton** → a module (one instance per process by import semantics). **Factory Method (simple cases)** → classes are callables; pass the class itself. **Decorator (structural)** → `@decorator` syntax with closures. **Template Method (often)** → passing function parameters instead of subclass hooks.

### D5 — Adapter vs Facade vs Proxy (3 pts)

Same shape — an object standing before another — three intents: **Adapter** *converts an interface* to the one the client expects (your vendor integrations). **Facade** *simplifies*: one convenient front over a complex subsystem, no conversion contract. **Proxy** *controls access* with the **same** interface — lazy loading, caching, auth, remoting.

### D6 — Distributed monolith (2 pts)

Microservices' costs (network, ops, partial failure) with a monolith's coupling (no independent deploys). Tells: (1) **lockstep releases** — services must ship together; (2) **shared database** across services; (3) synchronous chains where one service's outage cascades through all (and cross-service chatty calls for every request).

---

## Section E (15 pts)

### E1 — Quality attributes (4 pts)

Features tell you *what* to build; quality attributes decide the **shape**: the same features at 100 or 1M RPS, at 99% or 99.99%, are different architectures. Five: **availability** → redundancy, failover, multi-AZ; **scalability** → statelessness, partitioning; **latency** → caching, locality, async; **modifiability** → module boundaries, hexagonal; **security** → trust boundaries, least privilege (add: observability → structured events). **p99 over average** because averages hide the tail your users actually feel — and at scale, popular pages hit the p99 constantly; SLOs bind on percentiles, and averages let one-second outliers hide behind millions of fast requests.

### E2 — ADRs (4 pts)

Sections: **Title, Status (proposed/accepted/superseded), Context, Decision, Consequences** (± alternatives considered). Most valuable: **Context** — the constraints that made the decision right *at the time* (without it, future engineers judge the decision against today's constraints and wrongly reverse it) — and **Consequences** — the honest cost accepted, which is what future debugging/deprecation needs. Immutable because they are a *decision log*: you supersede with a new ADR rather than editing history, preserving why the system looked reasonable at every point.

### E3 — Fitness functions (3 pts)

Automated, continuously-run tests of *architectural* properties — architecture's unit tests. Examples: **import-linter** rule "domain imports nothing from infrastructure"; performance budget in CI (p99 of critical endpoint < 200 ms against a benchmark); dependency freshness/vulnerability gates (`pip-audit` fails the build); max cyclic-dependency count = 0. Unenforced architecture decays because every deadline rewards the small violation; entropy is continuous, so enforcement must be too — documentation states intent, CI *defends* it.

### E4 — Reversibility (2 pts)

Spend decision effort proportional to **reversal cost**: one-way doors need deep analysis; two-way doors need a quick decision and a willingness to revert. One-way: choice of primary datastore / public API contract (migration cost enormous). Two-way: internal library, cache policy, code-level patterns — try it, measure, revert cheaply.

### E5 — Debt quadrant (2 pts)

Deliberate-prudent ("ship now, we know the cost, ticket filed"), deliberate-reckless ("no time for design"), inadvertent-prudent ("now we know how we *should* have done it" — the inevitable kind), inadvertent-reckless (didn't know better). Getting paydown prioritized: translate to **product currency** — velocity drag, incident frequency, onboarding time; attach paydown to feature work in the same area ("boy-scout budget"); keep a visible debt register with interest estimates; reserve a standing ~20% rather than begging per-quarter.

---

## Section F (bonus, 15 pts) — graded on reasoning

### F1 — POS bounded contexts (5 pts)

A strong sketch: **Payments** (core — "transaction" = an authorization/capture/reversal lifecycle with money semantics), **Terminal/Device Fleet** (supporting — "transaction" barely exists; devices, sessions, health), **Merchant Onboarding/Accounts** (supporting — KYC states), **Settlement/Reconciliation** (core-adjacent — "transaction" = a ledger entry to match against processor reports), **Notifications, Auth** (generic). ACLs where external models intrude: the **processor/acquirer integration** (their transaction model ≠ yours — classic ACL) and any ERP/accounting export. Grade on: different meanings of "transaction" per context stated explicitly, and core-vs-generic budgeting reasoning.

### F2 — Extracting payments from a monolith (5 pts)

(1) **Find the boundary in the domain, not the code**: identify the payments ubiquitous language, map which tables/modules it touches; strengthen the boundary *in-process first* — a payments module with an explicit internal API (hexagonal seam), forbid other modules touching its tables. (2) **Strangler Fig**: route payment calls through the internal API → stand the service up → move call sites gradually (facade routes to old or new), events for what others need to *know*. (3) **Shared DB**: the hard part — first make ownership exclusive (only the payments module writes its tables), then either move tables with the service (dual-write + backfill + verified cutover, expand/contract) or temporarily accept a shared-schema read-replica for others while they migrate to events/APIs. No big bang; every step deployable and reversible; reconciliation checks running throughout.

### F3 — The steelman (5 pts)

**Steelman properly:** "Django's fat-model approach *is* a domain model — logic on the entities, one less layer of mapping; the framework gives transactions, migrations, admin for free; most of this app is CRUD; the team knows it; hexagonal adds files, indirection, and onboarding cost for a purity the business never asked for; YAGNI." A weak steelman ("they just don't like abstraction") fails the question.
**Response:** the argument is right *until* domain logic and infrastructure start changing at different rates or the domain needs testing without infrastructure. Payment state machines with money invariants shouldn't depend on ORM lifecycle; provider swaps shouldn't touch business rules.
**The deciding question:** "**How often do we need to test or change business rules independently of the framework and external providers?**" Frequently → the seam pays; rarely → fat models win. (Also acceptable: "is this subdomain core or supporting?")

---

## Grading reminders

- B3 or C2 shaky → redo that entire day (hard rule from the exam sheet).
- A4 without the Headcount365 story = half marks. The story is the point.
- Delivery-check table: three or more ❌ means the *content* was fine but the interview would still have gone badly — rehearse aloud again.
