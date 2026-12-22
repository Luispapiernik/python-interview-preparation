# Week 5 Exam — Answer Key

> The bar is 85 because the CV claims this. For every answer, the grader's question is: *does this sound like someone who has done it, or read about it?* Connect to Bold/Headcount365 wherever the question allows, and only with facts that are true.

**How to use this key.** Finish the whole exam first. Then compare each answer with the model, and give yourself the points in "Marking" one line at a time, only for what you wrote or said. Half points are allowed. Where you lost points, read "Why" and the section named in "Re-read", and repeat the answer aloud the next day. "Acme Pay" is the invented payment company of the Week 5 chapters.

---

## Section A (20 pts)

### A1 — DDD's claim (4 pts)

**Model answer.** "In most business software the main complexity is the **domain**, not the technology. So the design should be driven by a model of the domain that is built together with domain experts and expressed directly in the code. It is not worth it when the domain is simple: forms over tables, a pipeline that copies files, a short-lived prototype. There, modelling costs workshops, more classes and mapping code, and there are no rules that would pay it back. I separate the two halves, though. The *strategic* half, asking what a word means and to whom, costs one conversation and helps almost everywhere. The *tactical* half, with aggregates and repositories, I keep for the complicated part."

**Why, step by step.** The claim is an economic one. If misunderstanding the rules is your main risk, then time spent on understanding them is the best investment. If the risk is volume or latency, that time is spent in the wrong place. A quick test: write down the rules that can be *broken*. "Captures may not exceed the authorization" is one. If your list contains only "the name is required", framework validation is enough.

**Marking.**

- 2 pts: domain complexity is the main problem, and a shared model in the code is the answer.
- 1 pt: at least one case where DDD is not worth it.
- 1 pt: the reason: its cost, compared with few or no rules.

**Usual wrong answers.**

- "DDD means entities, repositories and value objects." That is the toolkit. You can use all of it and still have a model that no expert would recognise.
- "DDD is for microservices." It works in a monolith, and it is older than microservices.

**Re-read:** `week5_architecture/01_ddd_strategic.md` §1.

### A2 — Bounded context (6 pts)

**Model answer.** "A bounded context is an explicit boundary inside which one model applies and each word has exactly one meaning. There can't be one universal Customer, because the word names different concepts. For sales it is somebody who might buy. For billing it is a legal entity with a tax ID and payment terms. For support it is a person with a problem and a ticket history. One class for all of them collects every field and every rule, fits nobody, and forces three teams to coordinate each change.

A context is a better service boundary than a technical layer, because it follows the reason for a change. A feature such as partial refunds stays inside the payments context, so one team can build and deploy it alone. If I split by layers into an API service, a logic service and a database service, the same feature changes all three. They must be released together, which is a distributed monolith."

**Why, step by step.**

```text
split by layer                          split by context
"partial refunds" changes:              "partial refunds" changes:
  API service        X                    payments     X
  logic service      X                    onboarding
  database service   X                    ledger       only if the event changes
```

"Explicit" means that you can point at the boundary: a package with a public interface, a database schema, or a service. It doesn't have to be a service. A package inside one application is the usual start.

**Marking.**

- 1.5 pts: boundary + one model + one meaning per word.
- 2 pts: Customer with at least two different meanings (1), and the damage of a merged class (1).
- 1.5 pts: features change along contexts, not along layers.
- 1 pt: the consequence: independent teams and deployments, or the distributed monolith as the opposite.

**Usual wrong answers.**

- "A bounded context is a microservice." The context is a boundary of *meaning*, and deployment is a second decision.
- "Duplicating Customer violates DRY." The three classes share a name, not a concept. DRY (don't repeat yourself) is about knowledge, and the knowledge here is different.

**Re-read:** `week5_architecture/01_ddd_strategic.md` §3.

### A3 — Subdomain triage (4 pts)

**Model answer.** "**Core**: why customers choose us. Build it ourselves, with the best people and deep modelling. **Supporting**: necessary and specific to us, but nobody chooses us for it. Build it plainly. **Generic**: every company needs the same, such as login, email or payroll. Buy it. For a company that processes card payments, the payment lifecycle and routing are core, merchant onboarding is supporting, and login is generic. It is a **budgeting decision**, because good engineers and expert time are limited. Each week of deep modelling spent on a login system is missing in the core."

**Why, step by step.** Two questions sort most cases. *If we did this twice as well as our competitors, would customers notice and pay?* Yes: core. *If not, could we buy it without changing how we work?* Yes: generic. No: supporting. The class depends on the company: card processing is generic for a shoe shop and core for a payment provider. So give the company with each example, and give the reason, because the label alone can be argued.

If you use Bold as the example, say which part you consider core *and why*. It is your judgement about your employer, so check it against what the company says about itself.

**Marking.**

- 3 pts: 1 per type: half for the definition, half for the strategy.
- 1 pt: budgeting: limited capacity goes where it makes a difference.

**Usual wrong answers.**

- "Core means the most critical for operation." Login is critical, because nothing works without it, and it is still generic. Core means *differentiating*.
- "Supporting parts can be low quality." They get simple design, not careless code.

**Re-read:** `week5_architecture/01_ddd_strategic.md` §4.

### A4 — Anticorruption layer (6 pts)

**Model answer.** "An Anticorruption Layer (ACL) is a translation layer at the boundary to another system. It converts their model into mine, so their words and structures never enter my domain. I need one when the other model is bad, foreign or unstable, when I can't influence it, and when the part behind it is worth protecting.

My example is the vendor-agnostic middleware at Headcount365. We integrated HR and finance data from several external APIs, each with its own model of an employee. Each vendor had an adapter that translated into our own model. The domain never saw a vendor's field. So a new vendor means a new adapter, and a changed vendor API means a change in one adapter."

Your CV supports the vendor-agnostic middleware for HR and finance data. Keep "each vendor had an adapter" only if your code was built like that. Then add **one real quirk** that you translated: a status code with two meanings, a paging bug, a time zone mistake. Prepare it now, because the interviewer will ask for it.

"The design rule: the domain never imports the vendor's SDK, never sees its field names, and never contains its name. If I find `if vendor == "workday"` in a domain service, the layer has leaked."

**Why, step by step.** The translation covers *meaning*, not only field names. If a vendor sends `stat_cd = "P"` for "provisional", somebody must decide whether a provisional employee is active for us. The ACL is the one place where this decision is written down. It must also refuse what it can't translate: an unknown code goes to quarantine with an alert. A default of "active" would be a guess that pays salaries. You can check part of the rule in CI by searching the domain folder for vendor words. A subtler leak passes that check: a nullable domain field that exists only because one vendor sends it.

**Marking.**

- 1 pt: translates a foreign model into yours at the boundary.
- 1 pt: when: you can't change the other side, and your model is worth protecting.
- 3 pts: your own example: situation (1), what was translated (1), what it saved (1). **Without it, the maximum is 3 of 6.**
- 1 pt: the leak rule.

**Usual wrong answers.**

- "It's the Adapter pattern." An adapter makes one *interface* fit another. An ACL protects a *model*. It is usually built from adapters.
- "I put one in front of every API." If the other model is good, or the data only passes through, the layer copies fields with the same meaning and protects nothing.

**Re-read:** `week5_architecture/01_ddd_strategic.md` §5.6; `career/02_knowledge_ownership.md`.

---

## Section B (25 pts)

### B1 — Entity vs VO (4 pts)

**Model answer.** "The test: *if all attributes are equal, is it the same thing?* Yes: a value object. No: an entity. An **entity** has an identity that survives change. Payment 123 is the same payment before and after the capture, so I compare it by ID. A **value object** *is* its attributes. Ten francs are ten francs, so I compare by value, and it has no lifecycle.

Value objects must be immutable because they are shared. If two invoices hold the same `Money` object and somebody changes the amount for one, the other changes too, without any line of code that mentions it."

**Why, step by step.** This is Python's normal behaviour with references: two names, one object (*aliasing*). With an immutable value, "a different amount" is always a *new* object, so sharing is safe. Two more benefits follow. The value is hashable, so it can be a dict key. And it is validated once, when it is created, and stays valid. In Python: `@dataclass(frozen=True)`.

The answer to the test depends on the context. A banknote is a value for a shop and an entity for the central bank, which tracks serial numbers.

**Marking.**

- 1 pt: entity: identity over time, equality by ID.
- 1 pt: value object: equality by attributes, no lifecycle.
- 2 pts: immutability: the aliasing problem (1) with an example or its consequence (1).

**Usual wrong answers.**

- "Entities are stored in the database, value objects are not." Both are stored. The amount of a payment is a column.
- "Immutable for performance." It is for correctness.

**Re-read:** `week5_architecture/02_ddd_tactical.md` §1.

### B2 — Money (4 pts)

**Model answer.**

```python
from dataclasses import dataclass


@dataclass(frozen=True)
class Money:
    amount_minor: int                    # 10.50 CHF is 1050
    currency: str

    def __post_init__(self) -> None:
        if self.currency not in {"CHF", "EUR", "JPY"}:
            raise ValueError(f"unknown currency {self.currency!r}")

    def __add__(self, other: "Money") -> "Money":
        if self.currency != other.currency:
            raise ValueError(f"cannot add {other.currency} to {self.currency}")
        return Money(self.amount_minor + other.amount_minor, self.currency)


print(Money(1050, "CHF") + Money(200, "CHF"))
try:
    Money(1050, "CHF") + Money(200, "EUR")
except ValueError as error:
    print("refused:", error)
```

```text
Money(amount_minor=1250, currency='CHF')
refused: cannot add EUR to CHF
```

"With a `Decimal` and a separate string, nothing stops me from adding francs to euros: `Decimal + Decimal` works. The two values can also be separated, when a function passes on the amount and forgets the currency. And each place does its own rounding. `Money` keeps both together, refuses the wrong operation, and has the rounding in one place.

*Making illegal states unrepresentable* means: design the types so that the wrong value cannot be built, instead of checking for it everywhere and hoping that no path was missed. After construction, each function that receives a `Money` can rely on it."

**Why, step by step.** Be precise about *when* the error appears. Adding EUR to CHF is refused at **run time**, by a check inside the class. Passing a plain `int` where a `Money` is expected is found **before running**, but only if a type checker is used, because Python doesn't enforce hints. The minor unit is an integer, so `0.1 + 0.2` problems cannot appear. The number of decimals depends on the currency: JPY has none.

**Marking.**

- 2 pts: two concrete mistakes that are prevented (mixing currencies, a lost currency, different rounding, invalid values).
- 1 pt: the rules are in one place and checked at construction.
- 1 pt: "illegal states unrepresentable" explained: structure instead of repeated checks.

**Usual wrong answers.**

- "`Decimal` is wrong for money." It is a correct number type. The missing part is the currency and the rules.
- "`Money` never allows negative amounts." That depends on your model: a refund or a ledger entry may be negative. Decide it and write it down.

**Re-read:** `week5_architecture/02_ddd_tactical.md` §1.4 and §1.6.

### B3 — Aggregate (8 pts) — the definitional question

**Model answer.** "An aggregate is a **consistency boundary**: a cluster of entities and value objects that is changed as one unit. One entity is the **root**. All access from outside goes through it, so it can check the rules at every change. The three properties:

1. The root is the only entry point. Nobody outside changes an internal object.
2. The aggregate enforces its **invariants**, the rules that must always be true. They hold at every commit.
3. One transaction changes one aggregate. Other aggregates are referenced only by the ID of their root, and they follow a little later, usually through domain events.

*One aggregate per transaction* is the rule because the boundary *defines* what must be consistent immediately. If two aggregates must always be saved together, either the boundary is wrong, or one of the changes may happen later. And whatever is inside one boundary is changed by one transaction at a time. The larger the unit, the more unrelated requests wait for each other.

**Inside `Payment`:** the captured total never exceeds the authorized amount. If that is wrong for one minute, we charge money that nobody approved. **Deliberately outside:** the merchant's daily total. If it is late by a second, a number on a dashboard is late. If I put it inside, all payments of one merchant wait for the same row."

**Why, step by step.**

- **How to decide the boundary:** take each rule and ask the expert, "If this is wrong for one minute, what happens, and who repairs it?" Real damage: inside. "The report is a bit late": outside.
- **The price of a large boundary:** if one capture holds the merchant's row for 10 ms, that merchant can do at most 1,000 / 10 = 100 captures per second, with any number of servers.
- **What the aggregate does not do:** it checks the rule *in memory*. Two requests can load the same payment at the same time, both see "0 captured", and both capture. So saving needs a version check (optimistic locking) or a row lock. Say this unprompted, because it is the usual follow-up question.
- **"At every commit"** is the precise wording. During a method, the object may be incomplete for a moment. Nobody outside may ever see it like that.

**Marking.**

- 2 pts: consistency boundary (1), and the role of the root as the only door that enforces the rules (1).
- 1.5 pts: the three properties, half a point each.
- 2 pts: why one per transaction: the boundary defines immediate consistency (1), contention and coupling otherwise (1).
- 1.25 pts: an invariant inside `Payment`, **with the justification**.
- 1.25 pts: a rule outside, **with the justification**.

**Usual wrong answers.**

- "A group of related objects", "an entity with its children." Relation is not the criterion. A merchant and its payments are related and are different aggregates. The criterion is a shared invariant.
- "The aggregate prevents race conditions." Only together with a version check or a lock.
- "Outside, because it's less important." The reason is that it may be true a little later, not that it doesn't matter.

If you scored less than 6, the rule on the exam sheet applies: redo the day.

**Re-read:** `week5_architecture/02_ddd_tactical.md` §2.

### B4 — Oversized aggregates (3 pts)

**Model answer.** "First, **contention**: two cashiers of one shop capture two different payments, and one must wait or retry, because both change the same `Merchant` aggregate. Second, **loading cost**: I read thousands of payments to change one field. I reference other aggregates by **ID**, because an object reference pulls the other aggregate into my transaction. Somebody writes `payment.merchant.rename(...)`, and one transaction changes two aggregates without a decision. With only a `MerchantId`, this line cannot be written."

**Why, step by step.** The contention doesn't show in tests, because one user never waits. It appears under load at the largest customer. IDs have a second benefit: the other aggregate can live in another table, another database or another service later, and `Payment` doesn't change.

**Marking.** 1 pt per consequence (contention, loading cost, or many conflicts with optimistic locking), 1 pt for the reason for IDs.

**Usual wrong answers.**

- "The class becomes hard to read." True, but the important damage is at run time.
- "IDs because of performance, objects need a join." Lazy loading would hide the join. The point is the boundary of the transaction.

**Re-read:** `week5_architecture/02_ddd_tactical.md` §2.6 and §2.7.

### B5 — Events (3 pts)

**Model answer.** "The aggregate only appends the event to a list. If it published directly, the domain would depend on a message broker. Worse, the message could be out before the commit, and if the commit fails, we announced something that never happened. The application layer collects the events, stores them in an **outbox** table in the same transaction as the payment, and a relay publishes them afterwards.

A **domain event** is internal: rich, with my own types, and I may change it with the model. An **integration event** is a contract with other contexts: small, stable, versioned, with plain types. I keep them separate so that I can refactor my model without breaking another team."

**Why, step by step.** "Publish after the commit" alone is not enough. A crash between commit and publish means that the payment is captured and nobody is told. That is the dual-write problem, and the outbox closes it (week 4, question B6). A small function translates at the boundary, for example `PaymentCaptured` into `payment.captured.v1`. Adding an optional field to the contract is safe. Renaming one requires `v2` next to `v1`, until all consumers have moved.

**Marking.**

- 1.5 pts: why record: no dependency on the broker (0.75), no announcement of something that is rolled back (0.75).
- 1.5 pts: domain event is internal, integration event is a public versioned contract (1), and why separate (0.5).

**Usual wrong answers.**

- "Domain events are synchronous, integration events asynchronous." Often so, but the difference is the audience and the contract.
- "The repository publishes on save." Then the storage adapter depends on messaging, and the order between commit and publish is still open.

**Re-read:** `week5_architecture/02_ddd_tactical.md` §3.

### B6 — Anemic model (3 pts)

**Model answer.** "An anemic model has classes with only data, and all the rules are in service classes. It is an anti-pattern because the rules are not where the data is. Any service can put the object into an illegal state, and the same check is copied into several services until one forgets it. You pay for a domain model, with classes and mapping, and get none of its benefit. The tell: services full of `payment.set_status(...)`, `payment.set_amount(...)`, `save(payment)`, and unit tests for services but none for entities. For a CRUD screen without rules, plain data classes and a function are the right design."

**Why, step by step.** Compare `payment.status = "captured"` with `payment.capture(amount)`. The first line lets each caller decide whether the change is legal. In the second, the object decides, and there is only one place to read, test and repair. A `@dataclass` is not the problem in itself. The question is who checks the rules.

**Marking.**

- 1 pt: data without behaviour, logic in services.
- 1 pt: consequence: rules cannot be enforced, and they are duplicated.
- 1 pt: a tell in the code.

**Usual wrong answers.**

- "Services are bad." An application service that loads, calls the aggregate and saves is correct. The *rule* must not be in it.
- Leaving out the case where it is fine. This exam rewards the limit.

**Re-read:** `week5_architecture/02_ddd_tactical.md` §5.6.

---

## Section C (20 pts)

### C1 — The single idea (4 pts)

**Model answer.** "All dependencies in the source code point **inwards**. The business rules know nothing about databases, HTTP or frameworks. The outside depends on the inside, through interfaces that the inside defines. Three tests:

1. The domain tests run without a database, a network or a mocking library, in milliseconds.
2. I can replace the PostgreSQL repository by an in-memory one, or Flask by FastAPI, without changing a domain file.
3. No domain file imports an infrastructure library. `grep` shows it, and an `import-linter` rule in CI keeps it true."

**Why, step by step.** At run time the calls still go outwards: the use case saves to the database. What is inverted is the *import*. In a layered architecture, business code imports data access, so you can't load it without the database. Here the business code declares an interface, and the database code imports and implements it. The three tests all check the same arrow in different ways: can I run it alone, can I replace the outside, and does the text of the files prove it?

**Marking.** 1 pt for the idea (direction of the source-code dependencies). 1 pt per test, if somebody could really perform it.

**Usual wrong answers.**

- "Separation of concerns." True for every good architecture, so it distinguishes nothing.
- "We have the folders domain, application and infrastructure." Folder names prove nothing. If `payment.py` in the domain folder imports SQLAlchemy, the arrow points outwards.

**Re-read:** `week5_architecture/03_hexagonal_clean_onion.md` §1.

### C2 — Ports and adapters (5 pts)

**Model answer.** "A **port** is an interface in the language of the application, for example `PaymentRepository` or `AcquirerGateway`. An **adapter** connects a port with a technology: an SQL repository, an HTTP route. **Driving** means that the outside calls the application: a route, a command line, a queue consumer, a test. **Driven** means that the application calls out: database, broker, acquirer, clock.

**The application defines both kinds of ports.** It *implements* the driving ports, and the adapters call them. It only *defines* the driven ports, and the adapters implement them.

Cockburn drew a polygon to remove the idea of top and bottom. The user interface and the database are both outside, and neither is the foundation. The number six has no meaning."

**Why, step by step.**

```text
              DRIVING                                        DRIVEN
HTTP route ──calls──> [ port: PaymentUseCases ]
                         implemented by the
                         APPLICATION
                         uses [ port: PaymentRepository ] <──implements── SQL adapter
                              defined by the APPLICATION
```

To classify something, ask **who starts the conversation**. A queue can be on both sides: a consumer that calls my use case is driving, and a publisher that my use case calls is driven. In Python the driving port is often not written as a separate `Protocol`, because there is only one implementation. The public methods of the application service *are* the port.

**Marking.**

- 1 pt: port = interface owned by the application; adapter = technology side.
- 1 pt: driving and driven, with an example each.
- 2 pts: defines both (1); implements the driving ports and not the driven ones (1).
- 1 pt: polygon = no top and bottom, symmetry of UI and database.

**Usual wrong answers.**

- "Ports are inputs, adapters are outputs." Both sides have ports and adapters.
- "The database adapter defines the repository interface." Then the application imports infrastructure (see C4).
- "Hexagon, because there are six kinds of adapters."

If you missed the 2 points for the asymmetry, redo the day, as the exam sheet says.

**Re-read:** `week5_architecture/03_hexagonal_clean_onion.md` §2.

### C3 — Hexagonal vs Clean vs Onion (5 pts)

**Model answer.** "They are the same idea with different drawings: business rules in the centre, dependencies pointing inwards, technology outside. They differ in emphasis. **Hexagonal**, Cockburn 2005, has only inside and outside, and gives us the words port, adapter, driving and driven. It doesn't say how to structure the inside. **Onion**, Palermo 2008, draws rings: the domain model in the centre, then domain services, then application services, and infrastructure outside. **Clean**, Martin 2012, summarises the earlier ones with the rings entities, use cases, interface adapters, and frameworks, and states the Dependency Rule explicitly. In a project I use the port vocabulary from the first and the distinction between domain and application from the others."

**Why, step by step.** Why the framing first? The interviewer wants to see whether you recognise a common principle behind three names. If you start with ring names, it sounds as if you had to choose between three competing designs, and the follow-up "so which is better?" becomes difficult. The same files fit all three: `Payment` is "inside", "domain model" and "entity", and `CapturePayment` is "inside", "application service" and "use case".

**Marking.**

- 2 pts: says first that the idea is the same, and which idea.
- 3 pts: 1 per architecture for its own emphasis.

**Usual wrong answers.**

- "Clean has more layers, so it's for larger projects." The rings are a scheme. Martin says himself that the number is not fixed.
- "Hexagonal is for microservices." It describes the inside of one application, whatever its size.

**Re-read:** `week5_architecture/03_hexagonal_clean_onion.md` §4.

### C4 — Port ownership (3 pts)

**Model answer.** "The inside owns it: the domain or application package. If `PaymentRepository` lives in the infrastructure package, my service must import infrastructure to know its own interface. The dependency then points outwards again. I can't test, release or understand the core without that package. And the interface starts to describe the technology, with methods like `execute_query(sql)` instead of `get(payment_id)`."

**Why, step by step.**

```text
wrong:   domain/service.py ──> infrastructure/interfaces.py <── infrastructure/sql_repo.py
right:   domain/service.py ──> domain/ports.py              <── infrastructure/sql_repo.py
```

Both versions have an interface. Only in the second does the arrow *between the packages* point inwards. The first is indirection without inversion. Ownership is also a question of language: a port in the domain folder with the method `publish(topic_arn, attributes)` still describes AWS. Test: would somebody from the business understand the method names?

**Marking.**

- 1 pt: the inside owns it.
- 1 pt: otherwise the core imports infrastructure (the direction is wrong).
- 1 pt: the interface takes the shape of the technology, or the core can't be tested alone.

**Usual wrong answers.**

- "A shared `interfaces` package." Then nobody owns it, and it grows with the needs of everyone.
- "It doesn't matter in Python, because of duck typing." The adapter doesn't have to *inherit* from the Protocol. Your service still needs to import it from somewhere for its annotations.

**Re-read:** `week5_architecture/04_solid_deep.md` §D ("Who owns the abstraction?").

### C5 — Honest cost (3 pts)

**Model answer.** "It costs files, indirection and mapping between domain objects, database rows and API messages, and new colleagues need time to find their way. In the example of the Week 5 chapter, one small feature such as 'void a payment' changes seven source files, before the HTTP route. I would not use it for forms over tables, prototypes or a thin API over a stable schema. There, Django with its admin is faster to build and easier to maintain.

In a live system I introduce it in steps. I pick one use case that hurts, write characterization tests that record today's behaviour, extract **one** port around the most annoying dependency, and move the existing code unchanged into the first adapter. Then I release, and repeat where it hurts next. The system runs in production after each step."

**Why, step by step.** The price is paid on *every* change, so it needs a benefit on many changes: rules that you test often, an external API that changes, or the same use case called from HTTP, a queue and a batch job. The last one is the most common practical reason. Characterization tests come first, because without them you can't know whether moving the code changed its behaviour.

**Marking.**

- 1 pt: concrete costs.
- 1 pt: when not.
- 1 pt: step by step, one port first, no big rewrite.

**Usual wrong answers.**

- "The cost is only at the beginning." The mapping code changes with every new field.
- "We stop features for two months and restructure." That project is usually cancelled before it shows a result.

**Re-read:** `week5_architecture/03_hexagonal_clean_onion.md` §6.

---

## Section D (20 pts)

### D1 — SRP via actors (5 pts)

**Model answer.** "A module should be responsible to one **actor**, that is, one person or group that asks for changes. 'One thing' is a poor formulation because 'thing' has no size. Someone can call 'handle payments' one thing, and someone else can demand one method per class. The actor gives me a question with an answer: who will ask me to change this file? If Finance changes the fee calculation and Compliance changes the export format in the same class, it has two masters, and their changes collide.

**Divergent change**: one class is edited for many different reasons. There is too little separation. **Shotgun surgery**: one logical change needs edits in many classes. The responsibility is spread too thinly. They are opposite mistakes, and the rule between them is: what changes together belongs together."

**Why, step by step.** An example of the second mistake: someone splits `FeePolicy` into `FeeRateProvider`, `FeeRounder`, `FeeCalculator` and `FeeValidator`. All four serve Finance. For a new minimum fee, all four change. "One thing per class" would approve of this split. The actor question shows that it is wrong.

**Marking.**

- 1.5 pts: one actor = one source of change requests.
- 1 pt: "one thing" is vague and has no test.
- 1.25 pts: divergent change. 1.25 pts: shotgun surgery (meaning and cause).

**Usual wrong answers.**

- "A class should have only one reason to change." An older wording by the same author. It is accepted if you add *whose* reason.
- Mixing up the two smells. Memory aid: *divergent* = many reasons meet in one class; *shotgun* = one shot hits many classes.

**Re-read:** `week5_architecture/04_solid_deep.md` §S.

### D2 — LSP (4 pts)

**Model answer.** "A subtype must work wherever the base type is expected. The four rules:

1. It may not **strengthen preconditions**: it can't demand more from the caller.
2. It may not **weaken postconditions**: it must deliver at least what was promised.
3. It must keep the **invariants** of the base type.
4. **History constraint**: it may not allow state changes that the base type forbids.

A new kind of exception that the caller doesn't expect also breaks the contract.

A mutable `Square` breaks the promise of `Rectangle.set_width`, that the height stays the same. If both are immutable, there is no setter, so there is no such promise. `with_width(5)` returns a new `Rectangle`, and nobody is surprised. The smell in client code is `isinstance`: 'if it's a Square, do something else' means that the substitution has already failed."

**Why, step by step.** Mathematically a square *is* a rectangle, and that is the trap. Subtyping is about **behaviour**, not about the category. A function that sets width 5 and height 4 expects the area 20. With a mutable `Square` it gets 16. The caller did nothing wrong. Rules 1 and 2 are easy to remember from the caller's side: a replacement may ask for less and give more, never the opposite.

**Marking.**

- 2 pts: half a point per rule. "No unexpected exceptions" is accepted in place of one of them.
- 1 pt: without setters, the broken promise doesn't exist.
- 1 pt: `isinstance` checks, or a method that raises `NotImplementedError`.

**Usual wrong answers.**

- "The subclass must have the same methods with the same types." A type checker verifies that. `Square` passes this check and still violates the principle.
- "LSP is only about inheritance." It also applies to each class that satisfies a `Protocol`, and to your test fakes.

**Re-read:** `week5_architecture/04_solid_deep.md` §L.

### D3 — OCP in Python (3 pts)

**Model answer.** "Open/closed means that a new case is new code, not an edit in working code. Three ways in Python: a **registry**, a dict from a key to a handler; a **function passed as an argument**, the light form of Strategy; and **classes that satisfy a common `Protocol`**. `functools.singledispatch`, which chooses the implementation by the type of the argument, is a fourth.

The **Rule of Three** says: write the first case directly, tolerate the second, and extract the abstraction with the third. It protects me against *speculative generality*: flexibility that is paid for and never used. With one example I don't know yet what will vary, so I would guess, and a wrong abstraction is harder to remove than repeated code."

```python
from collections.abc import Callable


def visanet(amount: int) -> str:
    return f"visanet approved {amount}"


def redeban(amount: int) -> str:
    return f"redeban approved {amount}"


ACQUIRERS: dict[str, Callable[[int], str]] = {"visanet": visanet, "redeban": redeban}


def capture(acquirer: str, amount: int) -> str:
    return ACQUIRERS[acquirer](amount)          # no if/elif; a new acquirer is one new entry


print(capture("redeban", 500))
```

```text
redeban approved 500
```

**Why, step by step.** `capture` doesn't change when an acquirer is added. Something must change, of course: one function and one line in the table. OCP removes edits from the *tested logic*, not from the whole project.

**Marking.**

- 1.5 pts: half a point per way.
- 1.5 pts: Rule of Three (0.5) and what it prevents, with the reason (1).

**Usual wrong answers.**

- "Never modify existing classes." Bug fixes and changed requirements modify code. The principle is about adding *variants*.
- "Subclass and override." That is one way, and often the weakest one in Python, because the subclass depends on the internals of the base class.

**Re-read:** `week5_architecture/04_solid_deep.md` §O.

### D4 — Redundant GoF patterns (3 pts)

**Model answer.**

| Pattern | Replacement in Python |
|---|---|
| Strategy | A function passed as an argument |
| Command (simple) | A callable, or `functools.partial` with preset arguments |
| Iterator | `__iter__`/`__next__` and generators |
| Singleton | An object at module level; a module is executed once per process |
| Factory Method (simple) | The class itself is a callable value, or a dict of classes |
| Template Method | A function that takes the varying step as a parameter |
| Prototype | `copy.deepcopy`, `dataclasses.replace` |
| Visitor | `functools.singledispatch` |

"The *problem* behind each pattern still exists. Python solves it without the class structure. If a strategy needs configuration and several methods, I still write a class."

**Why, step by step.** Most of these patterns carry *behaviour* in an object, because in most mainstream languages of 1994 passing a function as a value was awkward or impossible. Where functions, classes and modules are ordinary values, the extra object is unnecessary.

**Marking.** 0.75 pt per pattern with its replacement, for four. Only 0.25 if the replacement is missing or wrong.

**Usual wrong answers.**

- "Adapter." It is not redundant. Two different interfaces must be connected in every language.
- "Decorator, because Python has `@`." Half right. `@` covers functions and classes at definition time. Wrapping an *object* with layers chosen at run time is still the GoF pattern.

**Re-read:** `week5_architecture/05_design_patterns.md` §1 and §3; `week4_architecture/01_patterns_solid.md` §3.2.

### D5 — Adapter vs Facade vs Proxy (3 pts)

**Model answer.** "All three put an object in front of another one. **Adapter** *converts*: it gives an existing object the interface that my code expects, for example an acquirer's SDK behind my `AcquirerGateway`. **Facade** *simplifies*: one easy entry point in front of several objects, for example an application service. **Proxy** *controls access*, with the **same** interface: lazy loading, permissions, caching, a remote call. Django's `request.user` is one: a lazy stand-in that loads the user at the first access."

**Why, step by step.** Compare the interface in front with the one behind. Different: Adapter. New and smaller, over several objects: Facade. The same: Proxy. (Decorator also has the same interface. Its purpose is to *add* behaviour in layers that somebody assembles from outside.)

**Marking.** 1 pt per intent. Half a point if only an example is given without the intent.

**Usual wrong answers.**

- "A facade is a big adapter." An adapter must match an interface that already exists. A facade invents a new one.
- "A proxy changes the interface." Then the client would notice, and it would not be a proxy.

**Re-read:** `week5_architecture/05_design_patterns.md` §2.5.

### D6 — Distributed monolith (2 pts)

**Model answer.** "Several services that can only change together. You pay for the network, partial failures and operations, and get no independence. The tells: services must be **released together**, they **share database tables**, and a request runs through a **long synchronous chain**, so one failure stops everything."

**Why, step by step.** The chain can be calculated: four services in a row with 99.9 % availability each give 0.999⁴ ≈ 99.6 %, which is about 35 hours of failure per year instead of about 9. The usual cause is a split by technical layer, or before the boundaries were understood. The cure is to merge the services or to move the boundary, not to add more technology.

**Marking.** 0.5 pt for the definition, 0.5 pt per tell.

**Usual wrong answers.**

- "A monolith that runs on several servers." That is a horizontally scaled monolith, and it is fine.
- "Microservices that call each other." Calls are normal. The problem is that no service can change or work alone.

**Re-read:** `week5_architecture/05_design_patterns.md` §5; `tooling/09_monolith_microservices.md`.

---

## Section E (15 pts)

### E1 — Quality attributes (4 pts)

**Model answer.** "Features say *what* to build. Quality attributes decide the *structure*. 'Accept a payment' can be one process with one database, or a system in several regions. The difference is how available, how fast and how secure it must be. Five examples:

| Attribute | Design choice it drives |
|---|---|
| Availability | Redundant instances in several zones, automatic failover |
| Scalability | Stateless services, partitioned data |
| Latency | Caching, data close to the user, slow work moved out of the request |
| Modifiability | Module boundaries, ports around unstable dependencies |
| Security | Isolated zones, least privilege, encryption |

I look at p99 instead of the average, because the average describes nobody. If 98 of 100 requests take 40 ms and 2 take 2 seconds, the average is 79 ms, and it hides the two users who waited. The p99 shows 2 seconds."

**Why, step by step.** The tail matters more as a system grows. If one page needs ten internal calls and each is slow 1 % of the time, the page meets at least one slow call in 1 − 0.99¹⁰ ≈ 9.6 % of cases. A rare problem of one service becomes a frequent problem of the user. The attributes also conflict: more redundancy costs money, and stronger consistency costs latency. That is why they must be written with a number ("p99 under 300 ms at 200 requests per second"). "Fast" cannot be designed or tested.

**Marking.**

- 1 pt: same features, different attributes, different architecture.
- 2 pts: five attributes with a design choice each (three or four: 1 pt).
- 1 pt: the average hides the slow users; bonus thought: fan-out.

**Usual wrong answers.**

- A list of attributes without the design that each one forces.
- "p99 is the maximum." It is the value that 99 % of the requests stay below. One percent is slower.

**Re-read:** `week5_architecture/06_architecture_practices.md` §1.

### E2 — ADRs (4 pts)

**Model answer.** "An ADR, an architecture decision record, has a **title**, a **status** (proposed, accepted, rejected, deprecated, superseded), the **context**, the **decision** and the **consequences**, and usually the **alternatives considered**. For me the two most valuable are the *alternatives with the reasons against them*, because they stop the team from discussing the same rejected option every six months, and the *consequences, including the negative ones*, because a decision without a cost was not analysed. ADRs are immutable because they are a log. If the decision changes, I write a new ADR and mark the old one as superseded. So the reader sees what we believed at that time, and why it changed."

**Why, step by step.** Imagine an engineer in two years who finds a strange constraint. Without a record, they think it is a leftover, remove it, and bring back the incident that it prevented. The code shows *what* was decided, and only the ADR shows *why*. If you edit the text later, you destroy this evidence. Only the status line changes.

**Marking.**

- 1 pt: the sections (at least title or status, context, decision, consequences).
- 2 pts: two sections, 1 each **for the reason**. *Context* is an equally good choice: it records the constraints that made the decision right at that time.
- 1 pt: immutable: a log of the reasoning; supersede, don't edit.

**Usual wrong answers.**

- "The decision is the most valuable part." You can see the decision in the code.
- "Immutable, so a wrong decision can't be changed." The *document* stays. The decision can be replaced at any time.

**Re-read:** `week5_architecture/06_architecture_practices.md` §2.

### E3 — Fitness functions (3 pts)

**Model answer.** "A fitness function is an automatic check of an *architectural* property, as a unit test is for behaviour. Examples: an `import-linter` contract that fails the build if the domain imports infrastructure; a nightly load test that fails if p99 exceeds 300 ms; `pip-audit`, which fails on a dependency with a known vulnerability. Architecture that is only documented decays, because under time pressure the violation is the fastest way, and nobody sees it. A failing build is seen at once."

**Why, step by step.** No single violation is dramatic. One import "only this time" is followed by the next one, because now there is an example to copy. A check makes the first one visible, when it costs five minutes to repair. In old code with many violations, use a ratchet: accept today's list, fail on each new one, and shorten the list over time. Choose checks that give the same result each time. A latency test on a shared CI machine fails at random, and people learn to ignore it.

**Marking.**

- 1 pt: automatic and repeated check of an architectural property.
- 1 pt: three concrete examples, each with a condition that can fail.
- 1 pt: why decay happens without it.

**Usual wrong answers.**

- "Code review checks the architecture." People get tired and are in a hurry. A review finds what no rule can express.
- "High test coverage." That says nothing about the structure.

**Re-read:** `week5_architecture/06_architecture_practices.md` §4.

### E4 — Reversibility (2 pts)

**Model answer.** "I spend effort on a decision in proportion to what it costs to undo it. A **one-way door** is hard to reverse, so it gets an analysis, an ADR and broad agreement: a public API contract, a shard key, the primary data store. A **two-way door** is cheap to reverse, so I decide quickly and correct later: an internal library, a cache lifetime, the inner structure of a module."

**Why, step by step.** Three questions show which door it is. Does somebody outside depend on it? Is data stored in this form? Can I hide it behind an interface? With a yes to the last one, you can often turn a one-way door into a two-way door. That is worth more than a longer discussion.

**Marking.** 1 pt for the heuristic, 0.5 pt per example with the right class.

**Usual wrong answers.**

- "Every important decision needs an ADR and a meeting." Then small decisions block the work.
- "With microservices everything is reversible." Moving a boundary between services is a migration of data and contracts.

**Re-read:** `week5_architecture/06_architecture_practices.md` §3.2.

### E5 — Debt quadrant (2 pts)

**Model answer.**

| | Reckless | Prudent |
|---|---|---|
| **Deliberate** | "We have no time for design" | "We ship now and repair after the launch; the ticket exists" |
| **Inadvertent** | "What is layering?" | "Now we know how we should have built it" |

"To get refactoring prioritised, I translate it into the language of the person who decides: how many incidents come from this module, how much longer a feature takes here, which item on the roadmap needs this boundary anyway. And I attach it to feature work in the same area, with a small fixed share of each sprint, instead of asking for a refactoring project."

**Why, step by step.** Deliberate and prudent debt is a loan: chosen, written down, with a plan for repayment. Inadvertent and prudent debt is normal, because you learn the right design by building the first one. A separate refactoring project competes with features and usually loses, since its benefit is invisible to the business. Say only numbers that you really have, or say "for example".

**Marking.** 1 pt for the four quadrants (0.25 each), 1 pt for the argument in business terms *or* for attaching the work to features (full point for both or for one with an example).

**Usual wrong answers.**

- "The code is ugly." An aesthetic reason wins no priority.
- "All debt is bad." Then you would never ship.

**Re-read:** `week5_architecture/06_architecture_practices.md` §5.

---

## Section F (bonus, 15 pts) — graded on reasoning

### F1 — POS bounded contexts (5 pts)

**Model answer.** A good sketch for a company that offers card terminals to shops (POS = point of sale). Other divisions are fine if you can defend them.

| Context | Type | "Transaction" means here |
|---|---|---|
| **Payments** (authorization, capture, void, refund) | Core: correct states and approval rate are the product | A payment with a lifecycle and rules |
| **Ledger** | Core: payouts must be right | A booking whose entries sum to zero; it never changes |
| **Settlement and reconciliation** | Core, for the same reason | A line in the acquirer's file that must match one of ours |
| **Terminal management** | Supporting: specific, but nobody buys because of it | A message that a device sent, or nothing at all |
| **Merchant onboarding** | Supporting | Not used; the word here is "application" |
| **Merchant notifications** | Supporting | The subject of a webhook |
| **Login, email, log storage** | Generic: buy | Not used |

"An **ACL** is necessary where a foreign model meets a core context: between the **acquirer's API** and Payments (its response codes and message formats), and between the **settlement file** and Reconciliation (its own IDs, signs and rounding). It is also useful for an export to a customer's accounting system. Between Payments and Ledger I need no ACL. Both are ours, so a published, versioned event is enough."

**Why, step by step.** The word "transaction" is the tool for finding the boundaries. Ask each team what it means. If one says "it can still be voided" and another says "it is never changed", you have found two models. Whether the ledger is core can be argued: accounting rules are standard and can be bought. Say so. The argument earns the point.

**Marking.**

- 1.5 pts: at least four sensible contexts.
- 1 pt: each classified, with a reason.
- 1.5 pts: at least three different meanings of "transaction".
- 1 pt: an ACL at the acquirer or processor, with the reason.

**Usual wrong answers.**

- Contexts such as "API", "database", "frontend". Those are layers.
- An ACL between all contexts. It is for models that you can't influence and don't want to accept.

**Re-read:** `week5_architecture/01_ddd_strategic.md` §3.3, §4.3 and §7.

### F2 — Extracting payments from a monolith (5 pts)

**Model answer.** "First I ask *why* the business wants a service: separate releases, stricter security, scaling? The answer decides whether a clean module would be enough.

**1. Find the boundary and prove it inside the monolith.** I listen to the language: what belongs to payments, who owns which data. I list the code and tables that payments touches, and who else touches them. Then I build a payments *module* with a small public interface, move the calls of other modules to this interface, and forbid the internal imports in CI. Moving a wrong boundary is a refactoring now, and a data migration later.

**2. Migrate with the Strangler Fig.** A router stands in front. The new service first takes one small, read-only capability. In *shadow mode* both versions compute the answer, the old one is returned, and differences are logged. Then I move writes for 5 % of the merchants, then 50 %, then all. Each step can be switched back.

**3. The shared database** is the hard part. Before the split, only the payments module may write *and read* its tables. Others use the interface or receive events. Then I move the tables: copy the existing rows, keep the copy current with change data capture or an outbox, compare both sides, and switch the writer at one moment. At any time there is exactly **one** system that may write a table. Afterwards the monolith gets what it needs through the API or events, not through SQL.

During the whole migration a reconciliation job compares both sides, because money is involved."

**Why, step by step.** Some joins and transactions that were free now disappear. An order and its payment can no longer be saved in one transaction, so you need an outbox and events, a saga where several steps must succeed or be compensated, and idempotent handlers. It is better to discover these places while everything is still in one process. Remember the limit of "switch back": it works only if the old side also has the data that was written in the meantime.

**Marking.**

- 1.5 pts: boundary by language and data ownership, first enforced inside the monolith.
- 1.5 pts: Strangler Fig in reversible steps, starting small.
- 1.5 pts: data: one owner and one writer per table, copy, compare, switch.
- 0.5 pt: verification or rollback, or the question whether a service is needed.

**Usual wrong answers.**

- "The new service uses the same database for now." As a permanent state that is a distributed monolith. As a short step it needs one writer and an end date.
- "Both systems write during the migration." Two sets of rules for the same data, and every crash between the two writes creates a difference.
- "We rewrite it and switch on a weekend." A long time without value, and no way back.

**Re-read:** `week5_architecture/05_design_patterns.md` §4.7; `week5_architecture/06_architecture_practices.md` §4.6; `week4_architecture/02_pubsub_messaging.md` §6.3.

### F3 — The steelman (5 pts)

A **steelman** is the strongest version of the other side's argument, as opposed to a *straw man*, the weak version that is easy to defeat.

**Model answer.**

**Steelman.** "A Django model with methods *is* a domain model. `payment.capture(amount)` can check the invariant exactly there, so it isn't anemic. The framework gives us transactions, migrations, validation and the admin, tested by thousands of teams. Our database will not change, so a port for it protects us against something that doesn't happen. pytest with a real PostgreSQL runs in seconds. And each new Django developer understands the code on the first day. Hexagonal means two representations of each object, mapping code for each field and more files for each feature. Most of this application is CRUD. If we ever need the boundary, we can extract it then."

**Response.** "For most of this application I agree, and I would leave it as it is. My concern is one area: the payment lifecycle. It has many rules, it talks to an acquirer that is slow and sometimes unavailable, and it is called from the API, a queue consumer and a nightly job. There I want to test each rule without a database, and I want the acquirer behind an interface that we own. So I propose no new architecture for the whole code base. One port around the acquirer, and the rules in plain Python objects. Then we compare how the next two features feel."

**The question that decides it.** "**How often do we need to change or test business rules independently of the framework and the external systems?** Often: the boundary pays. Rarely: fat models win." Another good question: "Is this part core or supporting?"

**Why, step by step.** The steelman is worth points because it shows that you know the price of your own position. The response accepts the part that is right, which makes the rest credible. It narrows the claim to one place and offers a cheap experiment instead of a principle. And a deciding question turns "your taste against mine" into something that both sides can check.

**Marking.**

- 2 pts: the steelman: your colleague would say "yes, that is my argument". It needs at least three real advantages.
- 1.5 pts: a response with concessions, limited to where it pays.
- 1.5 pts: a question whose answer could change *your* mind.

**Usual wrong answers.**

- "They just don't like abstraction." That is a straw man, and gives 0 of 2.
- "Hexagonal is best practice." An appeal to authority, not a reason.
- A question that has only one possible answer, such as "Do we want clean code?"

**Re-read:** `week5_architecture/03_hexagonal_clean_onion.md` §6.

---

## Grading reminders

- B3 or C2 shaky → redo that entire day (hard rule from the exam sheet).
- A4 without the Headcount365 story = half marks. The story is the point.
- Section F is a bonus: write it separately, or add it to the total and stop at 100.
- Delivery-check table: three or more ❌ means the *content* was fine but the interview would still have gone badly — rehearse aloud again.
