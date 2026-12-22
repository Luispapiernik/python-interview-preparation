# Day 29 — DDD Strategic Design

> **Why this week exists:** Your CV claims DDD, Hexagonal Architecture, and Clean Architecture across three roles. Solution Architecture scored 2/4. **Interviewers probe CV claims harder than anything else**, because an unsupported claim is a credibility problem, not just a knowledge gap. This week converts three claims into three demonstrable capabilities.
>
> **Today's frame:** Most engineers who say "we do DDD" mean tactical DDD — they have Entities and Repositories in the codebase. **Strategic DDD is the half that actually matters and the half most people skip.** Leading with strategic design immediately separates you from candidates who learned DDD from a folder-structure blog post.

---

## 1. What DDD actually is

Eric Evans, *Domain-Driven Design* (2003). The core claim:

> **The primary complexity in most business software is the domain itself, not the technology. Therefore the design should be driven by a deep, evolving model of the domain, built collaboratively with domain experts, and expressed directly in the code.**

Three commitments follow:

1. **The model and the code are the same thing.** If the code says `PaymentRecord` and the business says "transaction," the model has already failed. Refactoring the code *is* refining the model.
2. **Domain experts are collaborators, not requirement sources.** You build the model *with* them, not from a document they wrote.
3. **The model is bounded.** There is no single correct model of "customer" for a whole company — see §3.

> 🎯 **The one-sentence answer:** "DDD is an approach where the structure of the software mirrors a deliberately-built model of the business domain, developed jointly with domain experts and expressed in a shared language that appears literally in the code. The part people underuse is the strategic half — deciding where the model boundaries go — because that's what determines whether your services and teams can evolve independently."

**When DDD is worth it:** complex business rules, a domain that's a competitive differentiator, long-lived systems, multiple teams. **When it isn't:** CRUD applications, simple data pipelines, short-lived projects. **Saying this unprompted matters** — DDD applied to a CRUD app is pure ceremony, and knowing that is part of knowing DDD.

---

## 2. Ubiquitous Language

**One language, used by developers and domain experts alike, in conversation, documentation, and code.**

The test is brutal and simple: **can a domain expert read your class and method names and recognise their business?**

| Business says | Bad code | Good code |
|---|---|---|
| "authorize a payment" | `PaymentManager.process(1)` | `Payment.authorize()` |
| "the payment was voided" | `payment.status = 3` | `payment.void()` → emits `PaymentVoided` |
| "settlement batch" | `DataBatch` | `SettlementBatch` |
| "a reversal" | `undoPayment()` | `Payment.reverse(reason)` |

**Your payments domain has an unusually rich vocabulary — use it as your example.** Authorization, capture, void, reversal, refund, chargeback, settlement, and reconciliation are **not synonyms**, and the fact that they're distinct concepts with distinct rules is exactly what a ubiquitous language captures:

- **Void** — cancelling an authorization *before* capture. The money never moved.
- **Refund** — returning funds *after* settlement. A new movement in the opposite direction.
- **Reversal** — undoing a transaction due to a technical failure, not a customer request.
- **Chargeback** — the issuer forcibly reverses it on the cardholder's behalf. A dispute, not a transaction.

> 🎯 **This is a genuinely strong interview moment:** "The value of the ubiquitous language shows up in a domain like payments where the vocabulary is precise. A void and a refund both look like 'undo the payment' to a naive model, so you'd end up with one `cancel()` method and a flag. But they have completely different rules — a void is only legal before capture, a refund only after settlement, and they hit different systems with different timing. If the code doesn't distinguish them, engineers will use them interchangeably and you'll get bugs that the business finds before you do. Modelling them as distinct operations makes the illegal ones unrepresentable."

**Warning sign to name:** *translation.* If your team says "capture" in meetings and the code says `finalizeTransaction`, someone is translating on every change — and translation is where bugs enter.

---

## 3. Bounded Contexts — the central strategic concept

> **A Bounded Context is an explicit boundary within which a particular model applies and the ubiquitous language is consistent.**

**The insight:** there is no single, universal model of "Customer." Trying to build one produces a class with 60 fields that nobody understands and every team fights over.

```
┌──────────────────┐  ┌──────────────────┐  ┌──────────────────┐
│  SALES CONTEXT   │  │ BILLING CONTEXT  │  │ SUPPORT CONTEXT  │
│                  │  │                  │  │                  │
│ Customer:        │  │ Customer:        │  │ Customer:        │
│  - lead source   │  │  - tax ID        │  │  - ticket history│
│  - pipeline stage│  │  - payment terms │  │  - satisfaction  │
│  - opportunity   │  │  - credit limit  │  │  - entitlement   │
│                  │  │                  │  │                  │
│ "Customer" means │  │ "Customer" means │  │ "Customer" means │
│ someone we might │  │ a legal entity   │  │ a person with    │
│ sell to          │  │ we can invoice   │  │ a problem        │
└──────────────────┘  └──────────────────┘  └──────────────────┘
        └──────── same word, three different concepts ────────┘
```

**They share only an identifier.** Each context owns its own model, its own database schema, and — crucially — its own definition of the word.

> 🎯 **The answer:** "A bounded context is the boundary within which a model is coherent and the language is unambiguous. The reason it matters is that the same word means different things to different parts of a business. In a payments company, 'transaction' to the authorization service is a state machine over an authorization lifecycle; to the ledger it's an immutable double-entry record; to analytics it's a row in a fact table. Those are three genuinely different models, and trying to unify them produces an object that serves none of them well and that three teams have to coordinate on to change.
>
> Bounded contexts are also why DDD and microservices get discussed together — **a bounded context is the right candidate for a service boundary**, because it's a boundary that already has low coupling by construction. The mistake is going the other way: drawing service boundaries by technical layer or by team org chart, and then discovering you have a distributed monolith where every feature needs three deploys."

**That last point is the money line.** *A bounded context is a natural service boundary; a technical layer is not.*

---

## 4. Subdomains — where to spend your best people

**Distinguish the problem space (subdomains) from the solution space (bounded contexts).**

| Subdomain type | Definition | Strategy |
|---|---|---|
| **Core** | Your competitive differentiator. Why customers choose you. | **Build it yourself. Best engineers. Full DDD. Invest heavily.** |
| **Supporting** | Necessary, specific to you, but not differentiating | Build simply, or outsource. Lighter modelling. |
| **Generic** | Every company needs it; nobody wins by doing it better | **Buy it.** Auth0, Stripe, SendGrid, a payroll SaaS. |

**Applied to a payments company:**

- **Core** — routing rules, risk/fraud scoring, transaction state machine, reconciliation. *This is where DDD earns its cost.*
- **Supporting** — merchant onboarding, terminal fleet management, reporting.
- **Generic** — identity, email, document storage, log aggregation.

> **The strategic point that impresses:** "The reason to classify subdomains is that it tells you where to spend modelling effort and where to spend money instead. Rich domain modelling is expensive — if you apply it uniformly you've wasted your best engineers writing an authentication service that Auth0 already does better. The failure mode I've seen most is a team lovingly hand-building a generic subdomain while the core domain accumulates a decade of conditionals. The classification is a budget allocation decision."

---

## 5. Context Mapping — how contexts relate

Once you have multiple contexts, the relationships between them are architecture. **These patterns are the most under-known part of DDD and therefore the highest-signal thing to know.**

| Pattern | Relationship | When |
|---|---|---|
| **Partnership** | Two teams succeed or fail together; coordinated planning | Closely coupled goals |
| **Shared Kernel** | A shared subset of the model, jointly owned | **Use sparingly** — shared code across teams means shared release cycles |
| **Customer/Supplier** | Downstream's needs are prioritised in upstream's planning | Upstream has organisational incentive to help |
| **Conformist** | Downstream simply adopts upstream's model, no translation | Upstream won't change (a big vendor, a legacy core) and translation isn't worth it |
| **Anticorruption Layer (ACL)** | Downstream builds a translation layer to protect its model | **Upstream's model is bad or foreign — the most valuable pattern to know** |
| **Open Host Service** | Upstream publishes a well-defined protocol for many consumers | Many downstreams; don't build bespoke integrations |
| **Published Language** | A shared, well-documented interchange format (schemas, events) | Often paired with Open Host Service |
| **Separate Ways** | No integration at all; duplicate rather than couple | Integration cost exceeds the benefit |

### The Anticorruption Layer — know this one cold

**The ACL is the single most practically useful pattern in strategic DDD**, and it is *exactly what you built at Headcount365.*

> "The vendor-agnostic middleware I architected at Headcount365 is an Anticorruption Layer at system scale. We integrated HR and finance data across a set of external APIs, each with its own model, its own quirks, and none of which I controlled. Without a translation boundary, every vendor's idiosyncrasies leak into your domain — you end up with a `status` field that means four different things depending on which vendor produced the record, and nullable fields that exist only because one API returns them.
>
> So the ACL's job is to be the only place in the system that knows a given vendor's model exists. It translates their representation into ours at the boundary, and our domain never sees their concepts. The payoff is concrete: adding a vendor means writing one adapter, and a vendor changing their API means changing one file. Without it, a vendor's breaking change is a change across the whole codebase."

**That's a 4/4 answer to "explain the Anticorruption Layer" and it's *your own work*.** Rehearse it.

```python
# The shape of an ACL
# --- our domain model, clean ---
@dataclass(frozen=True)
class Employee:
    id: EmployeeId
    full_name: str
    employment_status: EmploymentStatus     # our enum, our meaning

# --- the ACL: the only place that knows Workday exists ---
class WorkdayEmployeeTranslator:
    _STATUS_MAP = {
        "A": EmploymentStatus.ACTIVE,
        "T": EmploymentStatus.TERMINATED,
        "L": EmploymentStatus.ON_LEAVE,
        "P": EmploymentStatus.ACTIVE,        # "provisional" — we treat as active
    }

    def to_domain(self, payload: dict) -> Employee:
        return Employee(
            id=EmployeeId(payload["worker_id"]),
            full_name=f"{payload['legal_first']} {payload['legal_last']}".strip(),
            employment_status=self._STATUS_MAP[payload["stat_cd"]],
        )
```

> **The design rule:** the domain must never import the vendor's SDK, see the vendor's field names, or contain the vendor's name. If `if vendor == "workday"` appears in a domain service, the ACL has leaked and you've lost the benefit.

---

## 6. Event Storming — how the model actually gets built

A workshop technique (Alberto Brandolini) for discovering the domain fast, with domain experts in the room and sticky notes on a wall.

**The colour convention (know it — it shows you've done this, not read about it):**

| Colour | Element |
|---|---|
| 🟧 Orange | **Domain Event** — something that happened, past tense: `PaymentAuthorized` |
| 🟦 Blue | **Command** — an intent that causes an event: `AuthorizePayment` |
| 🟨 Yellow | **Aggregate** — what handles the command and enforces the rules |
| 🟪 Purple | **Policy** — "whenever X happens, then do Y" |
| 🟩 Green | **Read model** — the information someone needs to decide |
| 🟥 **Red** | **Hot spot** — a disagreement, an unknown, a "it depends" |

**The process:** flood the wall with orange events in rough time order → find the commands that cause them → cluster into aggregates → the natural seams between clusters become **bounded context candidates**.

> **The insight to offer:** "What makes event storming valuable isn't the diagram — it's the red stickies. The hot spots are where two domain experts disagree about how the business works, and those are precisely the places where the requirements were going to be wrong. Surfacing them in a two-hour workshop is dramatically cheaper than discovering them in production six months later. I'd also say the events-first ordering matters: asking 'what happens?' gets you a much better model than asking 'what data do you store?', because the second question gets you a database schema and calls it a domain."

---

## 7. Applied to your work — build this today

Sketch the bounded contexts for a POS payments company. Here's a starting point; **refine it with what you actually know from Bold**:

```
┌─────────────────────┐  ┌──────────────────────┐  ┌────────────────────┐
│ TERMINAL MANAGEMENT │  │  AUTHORIZATION       │  │  LEDGER            │
│ (Supporting)        │  │  (CORE)              │  │  (CORE)            │
│                     │  │                      │  │                    │
│ device registry     │→ │ payment state machine│→ │ double-entry books │
│ firmware, config    │  │ routing rules        │  │ immutable postings │
│ health, telemetry   │  │ auth/capture/void    │  │ balances           │
└─────────────────────┘  └──────────────────────┘  └────────────────────┘
                                   │                        │
                                   ↓                        ↓
                         ┌──────────────────────┐  ┌────────────────────┐
                         │ NOTIFICATION         │  │ SETTLEMENT &       │
                         │ (Supporting)         │  │ RECONCILIATION     │
                         │ webhooks, retries    │  │ (CORE)             │
                         └──────────────────────┘  └────────────────────┘

External: card networks / acquirers  ──ACL──> Authorization
Generic (buy, don't build): identity, email, log aggregation, secrets
```

**Then answer these about your own diagram — this is the interview:**

- What does "transaction" mean in each context? Where does the meaning shift?
- Which relationships are ACL, which are Open Host Service, which are Published Language?
- Which contexts are core and therefore deserve full tactical DDD?
- If you had to split one service into two, where's the cheapest seam and why?

---

## 8. 🎯 Interview answers

**Q: "You mention DDD on your CV. What does that mean to you in practice?"**

> "Two halves, and the strategic half matters more.
>
> **Strategically**, it's about deciding where model boundaries go. The central idea is the bounded context — the boundary inside which a model is coherent and the language is unambiguous. In payments, 'transaction' means a state machine to the authorization service, an immutable double-entry record to the ledger, and a fact row to analytics. Those are three different models, and forcing one shared model produces something that serves none of them and requires three teams to coordinate on every change. Getting those boundaries right is what determines whether services can evolve independently — which is also why bounded contexts, not technical layers, are the right candidate for service boundaries.
>
> **Tactically**, it's the building blocks — entities, value objects, aggregates as consistency boundaries, domain events. That's the part most teams mean when they say they do DDD.
>
> What I'd emphasise from the refactoring work I led at Bold is that the practical payoff is testability and change cost. When the payment domain stopped importing boto3 and started expressing rules in the business's own vocabulary, two things happened: the domain became unit-testable without simulating AWS, and the code became reviewable by someone who understood payments but not our infrastructure. Those are the outcomes I'd point at, rather than the folder structure."

**Q: "When would you not use DDD?"**
> "When the domain isn't the complexity. A CRUD app, a reporting pipeline, a thin API over a well-understood schema — modelling those richly is pure overhead. DDD costs real time in workshops and indirection, and it pays off when business rules are intricate, long-lived, and a competitive differentiator. That's also the point of classifying subdomains: apply the expensive modelling to the core and buy or build-simply everywhere else."

**Q: "How do you find bounded context boundaries?"**
> "Language first. Where the same word starts meaning different things, or where a term needs a qualifier to be unambiguous, there's usually a boundary. Then data ownership — which team is the authority for this concept. Then rate and cause of change — things that change together for the same business reason belong together. Event storming is the fastest way to surface all three, because the clusters of events and the hot spots where experts disagree tend to fall on the seams."

---

## 9. Self-check

1. What is DDD's central claim, in one sentence?
2. When is DDD not worth it?
3. What is the ubiquitous language, and what's the test for whether you have one?
4. In payments: distinguish void, refund, reversal, chargeback. Why does the distinction matter to the model?
5. Define a bounded context. Why can't there be one universal "Customer"?
6. Why is a bounded context a better service boundary than a technical layer?
7. Core vs supporting vs generic subdomain — and the strategy for each.
8. Name five context mapping patterns.
9. What is an Anticorruption Layer, and when do you need one? *(Use your Headcount365 story.)*
10. What's the design rule that tells you an ACL has leaked?
11. In event storming, what do orange, blue, yellow, and red stickies represent?
12. Why are the red stickies the most valuable output?

**Tomorrow: tactical DDD — aggregates, value objects, domain events, in Python.**
