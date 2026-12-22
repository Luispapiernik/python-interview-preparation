# Day 29 — DDD Strategic Design

> **Why this week exists:** Your CV claims DDD (Domain-Driven Design), Hexagonal Architecture, and Clean Architecture across three roles. Solution Architecture scored 2/4. **Interviewers probe CV claims harder than anything else**, because an unsupported claim is a credibility problem, not just a knowledge gap. This week converts three claims into three demonstrable capabilities.
>
> **Today's frame:** Many engineers who say "we do DDD" mean *tactical* DDD: they have classes called Entity and Repository in the codebase. **Strategic DDD, deciding where one model ends and the next begins, is the half that matters more and the half most people skip.** Leading with it separates you from candidates who learned DDD from a folder-structure blog post.

**How this chapter works.** One example runs through today and tomorrow. *Acme Pay* is an invented company of about thirty engineers. It rents card terminals to shops, authorizes the card payments, and pays the money out to the shops. You will interview its payment expert (§2), split its business into models (§3), decide where to invest (§4), draw how the models and teams relate (§5), run a workshop (§6), and end with a complete map (§7). Tomorrow you write the code for the most important part.

You need five payment words, explained in full in `domain/01_card_payments.md` §4:

- **Authorization:** the cardholder's bank (the *issuer*) approves an amount and reserves it on the card. The reservation is called a *hold*. No money moves.
- **Capture:** the shop claims all or part of the authorized amount. This is an instruction to move the money.
- **Settlement:** the money actually moves between banks, usually one to three days later.
- **Acquirer:** the bank or processor that connects the shop's side to the card networks (Visa, Mastercard).
- **Merchant:** the shop.

---

## 1. What DDD actually is

### 1.1 The problem: correct code, wrong business

A developer at Acme Pay gets a ticket: "Add a cancel button for payments." The database has a `payments` table with a `status` column, so the developer writes this:

```python
from dataclasses import dataclass


@dataclass
class PaymentRecord:
    payment_id: str
    amount_minor: int          # 4250 means CHF 42.50
    status: str                # "authorized", "settled" or "cancelled"


bank_transfers: list[tuple[str, int]] = []      # money we send out


def cancel(payment: PaymentRecord) -> None:
    bank_transfers.append((payment.payment_id, payment.amount_minor))
    payment.status = "cancelled"


coffee = PaymentRecord("pay_1", 4250, "authorized")   # money never moved
shoes = PaymentRecord("pay_2", 9000, "settled")       # money did move
cancel(coffee)
cancel(shoes)
print(bank_transfers)
```

```text
[('pay_1', 4250), ('pay_2', 9000)]
```

The code has types, it passes review, and it runs without errors. It also gives away CHF 42.50. The coffee payment was only authorized, so the customer never paid anything. The correct action was to release the hold. The function sent the customer real money instead.

No framework, database or cloud service would have prevented this. The developer did not know that the business has two different operations, a *void* and a *refund*, because nothing in the ticket or the code said so. The difficult part of this software is the business, and the business knowledge was missing from the code.

### 1.2 The central claim

Eric Evans described the response in *Domain-Driven Design* (2003). Three words first:

- The **domain** is the area of activity the software serves: here, card payments for shops.
- A **domain expert** is a person who knows how that activity works: a payment operations manager, an accountant, a dispatcher. Usually this person does not program.
- A **model** is a deliberate simplification of the domain that keeps only what is needed to solve a problem. A metro map is a model: it drops distances and streets because passengers need lines and connections.

The claim is then:

> **In most business software the main complexity is the domain itself, not the technology. Therefore the design should be driven by a deep, evolving model of the domain, built together with domain experts and expressed directly in the code.**

Three commitments follow.

1. **The model and the code are the same thing.** The model is not a diagram on a wiki. If the experts distinguish voids from refunds, the code has `void()` and `refund()`. When the understanding improves, you change the code, and changing the code is how you improve the model.
2. **Domain experts are collaborators, not a source of requirements documents.** You ask "what happens if the shop cancels after the money has moved?" while designing, because the expert will not think of writing that case down for you.
3. **The model is bounded.** One model does not have to describe the whole company. §3 explains why one shared model of "customer" or "transaction" fails.

### 1.3 The two halves: strategic and tactical

| | Strategic design (today) | Tactical design (tomorrow) |
|---|---|---|
| Question | Which models exist, where does each one end, how do they connect? | How do I write one model in code? |
| Tools | subdomains, bounded contexts, context maps, event storming | entities, value objects, aggregates, domain events, repositories |
| Mistake costs | months: wrong services, teams that block each other | days or weeks: a refactoring inside one codebase |
| Who takes part | engineers, experts, product, team leads | the engineers of one team |

The strategic half comes first because it is expensive to reverse. Moving a class between modules is an afternoon. Moving a responsibility between two services owned by two teams means a data migration, two deployments and a period in which both sides work.

### 1.4 When DDD is worth its cost

DDD costs expert time, workshops, more classes, and mapping code between the model and the database. It pays back when the rules are complicated enough that misunderstanding them is your main risk.

| Situation | Use DDD? | Reason |
|---|---|---|
| Payment lifecycle, insurance claims, freight pricing | Yes, both halves | Many rules, they interact, they change, errors cost money |
| Several teams changing one large system | Strategic half at least | The boundaries decide how often teams block each other |
| Internal tool that edits a list of office addresses | No | It is CRUD (create, read, update, delete): a form over a table has no rules to model |
| Pipeline that copies files to a warehouse | No | The difficulty is volume and failure handling, not business rules |
| Three-month prototype | Rarely | It may be deleted before the model pays back |

A quick test: write down the business rules that can be *broken*. "Captures may not exceed the authorization" is such a rule. If your list is only "the name is required", a web framework with form validation is the right tool.

The two halves have different prices. Asking "what does this word mean, and to whom?" costs one conversation and is useful almost everywhere. The full tactical toolkit is the expensive part, so keep it for the complicated part of the system.

### 1.5 The section in one minute

DDD says that the hard part of business software is the business. You build a model of it with the experts, write that model literally in the code, and limit each model to an area where it stays consistent. Strategic design chooses the areas; tactical design writes the code inside one area.

> 🎯 **The one-sentence answer:** "DDD is an approach where the structure of the software mirrors a deliberately-built model of the business domain, developed jointly with domain experts and expressed in a shared language that appears literally in the code. The part people underuse is the strategic half — deciding where the model boundaries go — because that's what determines whether your services and teams can evolve independently."

**When it is worth it:** complex business rules, a domain that is a competitive differentiator, long-lived systems, multiple teams. **When it isn't:** CRUD applications, simple data pipelines, short-lived projects. **Say this without being asked.** DDD applied to a CRUD app is ceremony, and knowing that is part of knowing DDD.

---

## 2. Ubiquitous Language

### 2.1 The problem: every change needs a translator

At Acme Pay the operations team says "capture". The API says `finalize`, the service method is `completeTransaction()`, and the column is `status = 3`. When operations reports "partial captures are rejected on Mondays", somebody has to remember that all four names mean the same thing. That person is translating, and each translation is a chance to change the wrong code.

A **ubiquitous language** removes the translation. It is **one vocabulary, used by developers and domain experts alike, in conversation, documentation and code.** "Ubiquitous" means "present everywhere".

It is not a glossary that developers write and publish. It comes from talking to experts, and it changes when a conversation shows that a word was imprecise.

### 2.2 Worked example: an interview with the expert

Nadia runs payment operations at Acme Pay. Read the conversation once for the content. Then read it again and look at what the developer does with *words*.

> **Dev:** What happens when a shop wants to cancel a payment?
>
> **Nadia:** Depends. Did it go out already?
>
> **Dev:** What is "it", and where does it go?
>
> **Nadia:** The money. In the evening the captured payments go to the acquirer. If the cashier notices the mistake right after the card was approved, we void it. The customer never sees a booking.
>
> **Dev:** So a void is only possible before the capture?
>
> **Nadia:** In our company, yes. Before capture we only have a hold, and a void releases it. Once it is captured and settled, we need a refund. That is a new payment in the other direction.
>
> **Dev:** Can a refund be for less than the payment?
>
> **Nadia:** Sure. One of three shirts comes back. You can refund several times, but never more than we captured.
>
> **Dev:** And when the terminal loses its connection in the middle?
>
> **Nadia:** That is not a cancel. Nobody decided anything. The terminal doesn't know whether the bank said yes, so the system sends a reversal.
>
> **Dev:** And when the customer complains to their bank?
>
> **Nadia:** Chargeback. That one is done *to* us. The bank takes the money back, and we can only dispute it with evidence.

Four techniques made this productive:

1. **Ask about an event, not about data.** "What happens when…" gets rules. "Which fields do you need?" gets a table.
2. **Stop at every vague word.** "Did *it* go out?" hid the most important rule in the system.
3. **Repeat the rule in your own words with a limit in it:** "so *only before* the capture?" The expert confirms or corrects you.
4. **Ask who starts it.** Shop, system or bank: the answer separated void, reversal and chargeback.

### 2.3 From the conversation to a language

The word "cancel" has now split into four:

| Term | Who starts it | Allowed when | Effect on money |
|---|---|---|---|
| **Void** | the shop | authorized, nothing captured | none moved; the hold is released |
| **Refund** | the shop | settled | a new movement back to the customer, up to the captured amount |
| **Reversal** | the system | the outcome of a request is unknown, or it failed technically | none moved; a possible hold is released |
| **Chargeback** | the cardholder's bank | after settlement, on a dispute | taken back from the shop |

⚠️ These are Acme Pay's rules. Other processors draw some lines elsewhere. Many accept a void after capture as long as the evening file has not been sent, and many accept a refund request immediately after capture. The definitions in the table are the common core. The exact limits are a question for *your* domain expert, and asking it is the skill.

Now the code uses the words, and each word has its rule:

```python
from dataclasses import dataclass


class NotAllowed(Exception):
    pass


@dataclass
class Payment:
    payment_id: str
    amount_minor: int
    status: str = "authorized"

    def void(self) -> str:
        if self.status != "authorized":
            raise NotAllowed(f"cannot void a {self.status} payment")
        self.status = "voided"
        return "release the hold"

    def refund(self) -> str:
        if self.status != "settled":
            raise NotAllowed(f"cannot refund a {self.status} payment")
        self.status = "refunded"
        return f"send {self.amount_minor} back"


coffee = Payment("pay_1", 4250)
print(coffee.void())

lunch = Payment("pay_3", 1800)
try:
    lunch.refund()
except NotAllowed as error:
    print("rejected:", error)
```

```text
release the hold
rejected: cannot refund a authorized payment
```

The gift of CHF 42.50 from §1.1 is no longer possible through these methods. There is no generic `cancel()` to misuse, and `refund()` refuses a payment that has not settled. This class is only a sketch: anyone can still write `coffee.status = "settled"`. Tomorrow's aggregate closes that hole.

### 2.4 How to know whether you have one

The test is short: **can a domain expert read your class and method names and recognise their business?** Show Nadia the method list `authorize, capture, void, refund`. She should be able to say "you forgot partial refunds".

| Business says | Bad code | Good code |
|---|---|---|
| "authorize a payment" | `PaymentManager.process(1)` | `Payment.authorize()` |
| "the payment was voided" | `payment.status = 3` | `payment.void()` → emits `PaymentVoided` |
| "settlement batch" | `DataBatch` | `SettlementBatch` |
| "a reversal" | `undoPayment()` | `Payment.reverse(reason)` |

"Emits" means that the object records the fact that something happened, so that other parts of the system can react. `week5_architecture/02_ddd_tactical.md` §3 shows the mechanism.

Warning signs in a codebase:

- **Vague suffixes:** `Manager`, `Processor`, `Handler`, `Data`, `Info`. They often hide the fact that nobody knew the business word.
- **Numbers or flags for business states:** `type=2`, `is_cancelled_v2`.
- **Two words for one thing** (`merchant` and `shop_client`), or one word for two things (`cancel`).
- **Translation in meetings:** "when they say capture, they mean finalize".

When you find a wrong name in old code, rename it in small steps. Start with the methods and classes you touch anyway. Leave public API fields and database columns for last, because other systems read them. Until then, translate the old name in one place at the edge.

### 2.5 The section in one minute

One language, used by experts and developers, in speech and in code. You get it by interviewing experts about what happens and by stopping at every vague word. **Warning sign to name:** *translation.* If your team says "capture" in meetings and the code says `finalizeTransaction`, someone translates on every change, and bugs enter there.

Payments is a good example because the vocabulary is precise. Void, refund, reversal and chargeback are **not synonyms**: they differ in who starts them, when they are legal and whether money moves.

> 🎯 **This is a strong interview moment:** "The value of the ubiquitous language shows up in a domain like payments where the vocabulary is precise. A void and a refund both look like 'undo the payment' to a naive model, so you'd end up with one `cancel()` method and a flag. But they have completely different rules — a void releases a hold before capture, a refund is a new movement of money after settlement, and they hit different systems with different timing. If the code doesn't distinguish them, engineers will use them interchangeably and you'll get bugs that the business finds before you do. Modelling them as distinct operations puts each rule in one named place, and the illegal call is refused there."

---

## 3. Bounded Contexts — the central strategic concept

### 3.1 The problem: one class for the whole company

The ubiquitous language has a limit. Nadia (operations) and Reto (accounting) both say "transaction", and they do not mean the same thing.

- For **Nadia**, a transaction is a card payment that is in some state now and can still change: authorized, captured, voided.
- For **Reto**, a transaction is a booking in the accounts. It never changes. If it was wrong, a second booking corrects it.
- For the **reporting** team, a transaction is a row with a date, a merchant and an amount, to be counted and grouped.

The natural reaction of a programmer is to remove the "duplication" and build one `Transaction` class and one table. At first it has 12 columns. Two years later:

- It has 60 columns. Most are empty for any given row, and nobody knows which ones may be empty when.
- Nadia's team must update rows, and Reto's auditors require that rows are never updated. Each new flag is a compromise.
- Renaming a column needs the agreement of three teams, so nobody renames anything.
- A slow report locks up connections on the table that authorizes payments.

No team did anything stupid. The mistake was assuming that one word means one model.

### 3.2 The definition

> **A Bounded Context is an explicit boundary within which a particular model applies and the ubiquitous language is consistent.**

Inside the boundary each word has exactly one meaning. Outside it, the same word may mean something else, and that is allowed. The same effect with "Customer":

```text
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

A boundary is "explicit" when you can point at it: a Python package with a public interface, a separate database schema, or a separate service. A box in a slide deck is not enough.

### 3.3 "Transaction" as three models

```python
from dataclasses import dataclass


# payments context: something with a lifecycle and rules
@dataclass
class Payment:
    payment_id: str
    authorized_minor: int
    captured_minor: int
    status: str                      # changes over time


# finance context: a permanent record of money between accounts
@dataclass(frozen=True)
class LedgerTransaction:
    reference: str                   # carries the payment ID
    entries: tuple[tuple[str, int], ...]     # (account, signed amount)

    def __post_init__(self) -> None:
        if sum(amount for _, amount in self.entries) != 0:
            raise ValueError("entries must sum to zero")


# reporting context: one flat row, good for counting and grouping
@dataclass(frozen=True)
class TransactionFact:
    day: str
    merchant_name: str
    country: str
    amount_minor: int


booking = LedgerTransaction(
    reference="pay_2",
    entries=(("acquirer_receivable", 9000), ("merchant_payable", -8820), ("fee_income", -180)),
)
print(sum(amount for _, amount in booking.entries))
```

```text
0
```

The finance model needs one explanation. **Double-entry bookkeeping** writes every movement as two or more entries that sum to zero, so money can never appear or disappear in the books. Here the acquirer owes Acme Pay CHF 90.00, of which CHF 88.20 is owed to the merchant and CHF 1.80 is Acme Pay's fee. A **ledger** is the list of all such bookings.

The three classes have almost no fields in common, and their rules contradict each other: `Payment` must change and `LedgerTransaction` must not (`frozen=True` makes Python refuse assignments after creation). Duplicated *code* was never the issue here, because the three classes describe different concepts.

### 3.4 What contexts share, and how data moves

**They share an identifier and agreed messages, nothing more.** Each context owns its model, its tables and its definition of the words. The payment ID `pay_2` appears in all three contexts, so a person can follow one payment through the company.

The flow for one captured payment:

```text
payments context               finance context              reporting context
----------------               ---------------              -----------------
Payment pay_2 captured
writes its own table
publishes "payment captured,
 pay_2, 9000 CHF"  ----------> books LedgerTransaction
                               with reference pay_2
                   ----------------------------------------> inserts TransactionFact
```

Two consequences follow.

- **No context reads another one's tables.** If finance ran `SELECT … FROM payments.payments`, every column of that table would become a public promise, and the boundary would exist only on paper. Finance uses the published message or an API.
- **The contexts are not updated at the same instant.** For a short time the payment is captured and the booking does not exist yet. This is *eventual consistency*: the copies agree after a delay. Someone must decide that the delay is acceptable. For a report it is; tomorrow's §2 shows how to decide for business rules.

### 3.5 How to find the boundaries

Use these signals in this order. One alone is weak; three together are strong.

1. **The language changes.** The same word needs a qualifier ("the *accounting* transaction"), or two experts correct each other's sentences.
2. **The authority changes.** Ask "who decides whether this value is right?" Operations decides the payment status. Accounting decides the balance.
3. **The rules contradict.** "Must be editable" against "must never be edited".
4. **The reason for change differs.** New card-network rules change payments. New tax rules change finance. Things that change together for the same business reason belong together.
5. **The process has a handover.** "And then accounting takes it from there" marks a boundary in the expert's own words.

Weak reasons to draw a boundary: a class is long, a table is big, a noun exists ("we have invoices, so we need an invoice service"), or a team wants to try another language.

### 3.6 Context, module, service, team

A bounded context is a boundary of *meaning*. Whether it also becomes a separate deployable program is a second decision.

| Form | What the boundary is | Choose it when |
|---|---|---|
| Package in one application (a *modular monolith*) | a public Python module plus an import rule checked in CI (the automated build) | one or a few teams; the default start |
| Separate service | a network API or messages, own database | a team needs its own deployments, scaling or security zone |

The useful rule is one-directional: **a service should not contain half a context, and a context should not be spread over several services that must change together.** One team may own several contexts. Two teams sharing one context will block each other, because both change the same model.

This is also why contexts are better service boundaries than **technical layers**. Suppose you split Acme Pay into an "API service", a "business logic service" and a "database service". Adding partial refunds now changes all three, in a coordinated release. That is a **distributed monolith**: the parts are deployed separately but can only change together, so you pay for the network and get no independence. Split by context, the same feature changes the payments context. Finance changes only if the message it receives changes.

Teams and boundaries influence each other. Conway's law is the observation that systems end up looking like the communication structure of the organisation that builds them. Copying today's org chart into services is therefore risky, because charts change for political reasons. The better order is: find the contexts, then give each one a single owning team.

### 3.7 The section in one minute

A bounded context is the area in which one model holds and each word has one meaning. There is no universal "Customer" or "Transaction", and trying to build one produces a 60-field class that every team must agree on. Contexts share IDs and agreed messages, never tables. Find them by listening for a change in language, authority and rules.

> 🎯 **The answer:** "A bounded context is the boundary within which a model is coherent and the language is unambiguous. The reason it matters is that the same word means different things to different parts of a business. In a payments company, 'transaction' to the authorization service is a state machine over an authorization lifecycle; to the ledger it's an immutable double-entry record; to analytics it's a row in a fact table. Those are three genuinely different models, and trying to unify them produces an object that serves none of them well and that three teams have to coordinate on to change.
>
> Bounded contexts are also why DDD and microservices get discussed together — **a bounded context is the right candidate for a service boundary**, because most changes to one business capability stay inside it. The mistake is going the other way: drawing service boundaries by technical layer, or copying the current org chart, and then discovering you have a distributed monolith where every feature needs three deploys."

(A *state machine* is a set of allowed states plus the allowed moves between them. A *fact table* is the central table of an analytics database, with one row per measured event.)

**The line to remember:** *a bounded context is a natural service boundary; a technical layer is not.*

---

## 4. Subdomains — where to spend your best people

### 4.1 The problem: equal care for everything

Acme Pay has two very strong engineers. For three months they build a login system with password reset, two-factor codes and an admin screen. It works well. In the same three months the payment routing code, which decides which acquirer gets each payment, receives its fortieth `if` statement from whoever had time.

No merchant chooses Acme Pay because of its login page. Merchants do choose it because payments get approved and the payout is correct. The company spent its best people on the wrong part.

A **subdomain** is one part of the business problem: "routing payments", "logging people in", "managing terminals". Classifying subdomains tells you how much modelling each part deserves.

### 4.2 The three kinds

| Subdomain type | Definition | Strategy |
|---|---|---|
| **Core** | Your competitive differentiator. Why customers choose you. | **Build it yourself. Best engineers. Full DDD. Invest heavily.** |
| **Supporting** | Necessary, specific to you, but not differentiating | Build it plainly, or outsource. Lighter modelling. |
| **Generic** | Every company needs it; nobody wins by doing it better | **Buy it** or use open source. Auth0 (login), SendGrid (email), a payroll product. |

Two questions classify most cases:

1. *If we did this twice as well as our competitors, would customers notice and pay for it?* Yes: core.
2. *If not, could we buy it without changing how we work?* Yes: generic. No, because it is too specific to us: supporting.

The answer depends on the company. Card payment processing is generic for a shoe shop, which should buy Stripe. For Acme Pay it is the core.

### 4.3 Applied to Acme Pay

| Subdomain | Type | Reasoning | What you do |
|---|---|---|---|
| Payment lifecycle and routing | Core | Approval rate and correct states are the product | aggregates, workshops, senior engineers |
| Fraud and risk scoring | Core | Losing less to fraud allows lower prices | invest; buying a signal provider as an input is fine |
| Ledger, settlement, reconciliation | Core | Merchants leave when payouts are wrong | full modelling, strict tests |
| Merchant onboarding | Supporting | Local rules and forms, needed but not a reason to choose us | plain CRUD application plus a workflow |
| Terminal fleet management | Supporting | Specific to our devices | plain service |
| Login, email, log storage | Generic | Everybody has the same need | buy, behind a thin interface of your own |

**Reconciliation** means comparing two independent records of the same money, for example our ledger and the acquirer's file, and explaining each difference.

Some rows can be argued. The accounting *rules* of a ledger are old and standard, so a company could call the ledger generic and buy one. Acme Pay calls it core because correct and fast payouts are its promise. In an interview, the reasoning earns the point, not the label.

### 4.4 Subdomain or bounded context?

They answer different questions:

- A **subdomain** belongs to the *problem space*. It exists even if you have no software: a paper-based payment company also has to handle disputes.
- A **bounded context** belongs to the *solution space*. It is a boundary you decide to draw around a model.

The clean situation is one context per subdomain. Real systems differ. An old application may be one context (one model, one language) that covers four subdomains. Listing both next to each other shows the problem: "our core routing logic lives in the same model as the terminal inventory".

### 4.5 Traps

- **Calling everything core.** If six of seven subdomains are core, nobody has decided anything. Force a ranking.
- **Confusing "critical" with "core".** Login is critical, because nobody works when it is down. It is still generic. Critical means it needs reliability; core means it needs modelling.
- **Never revisiting.** Subdomains move. Online card acceptance was a differentiator once and is now a product you buy.
- **Buying without a boundary.** A bought product brings its own model. Put a translation layer in front of it (§5.6), or its words will spread through your code.

### 4.6 The section in one minute

Subdomains are parts of the business problem. Core parts make customers choose you: build them with your best people and full DDD. Supporting parts are needed but not special: build them plainly. Generic parts are the same everywhere: buy them.

> 🎯 **The strategic point that impresses:** "The reason to classify subdomains is that it tells you where to spend modelling effort and where to spend money instead. Rich domain modelling is expensive — if you apply it uniformly you've wasted your best engineers writing an authentication service that Auth0 already does better. The classic failure mode is a team lovingly hand-building a generic subdomain while the core domain accumulates a decade of conditionals. The classification is a budget allocation decision."

---

## 5. Context Mapping — how contexts relate

### 5.1 The problem: the other team changed something

On Tuesday the payments team renames a field in its "payment captured" message from `amount` to `captured_amount`. On Wednesday finance has no bookings. Payments says "we announced it". Finance says "nobody asked us". Nobody had ever agreed whether payments may change that message, who must be asked, and who pays for the adaptation.

A **context map** answers this. It is a diagram of the bounded contexts with a named relationship on every connection. The names cover technology *and* team politics: who depends on whom, and who has to adapt.

Two words are needed first. If a change in context A can force work in context B, then A is **upstream** and B is **downstream**. Think of a river: what is thrown in upstream arrives downstream. In this example payments is upstream of finance.

⚠️ Upstream does not mean "the one who makes the call". If your service calls a bank's API, you start every call, and the bank is still upstream, because its changes hit you.

### 5.2 The patterns on one page

| Pattern | Relationship | When |
|---|---|---|
| **Partnership** | Two teams succeed or fail together; coordinated planning | Closely coupled goals |
| **Shared Kernel** | A shared subset of the model, jointly owned | **Use sparingly** — shared code across teams means shared release cycles |
| **Customer/Supplier** | Downstream's needs are prioritised in upstream's planning | Upstream has an organisational incentive to help |
| **Conformist** | Downstream adopts upstream's model, no translation | Upstream won't change (a big vendor, a legacy core) and its model is good enough |
| **Anticorruption Layer (ACL)** | Downstream builds a translation layer to protect its model | **Upstream's model is bad or foreign — the most valuable pattern to know** |
| **Open Host Service** | Upstream publishes a well-defined protocol for many consumers | Many downstreams; don't build bespoke integrations |
| **Published Language** | A shared, well-documented interchange format (schemas, events) | Often paired with Open Host Service |
| **Separate Ways** | No integration at all; duplicate rather than couple | Integration cost exceeds the benefit |

The next three subsections give each pattern a situation with two teams.

### 5.3 When both teams can talk: Partnership, Shared Kernel, Customer/Supplier

**Partnership.** Acme Pay launches a new terminal model. The terminals team must send a new message, and the payments team must accept it. If either half is late, there is no launch. So the two teams plan together, test together and release on an agreed date. The price is constant coordination. Use it for a period with a shared goal, and dissolve it afterwards.

**Shared Kernel.** Payments and finance both need `Money` with the same rounding rules. They put `Money` and `Currency` into one small library that both own. No change is merged without both teams' approval, and its tests run in both builds. The danger is growth: someone adds `Merchant`, then `Payment`, and after a year the two teams cannot release separately. A good kernel is small and almost never changes. If it changes every month, it is not a kernel.

**Customer/Supplier.** Finance needs the fee amount in the "payment captured" message. Payments is upstream (the supplier), finance is downstream (the customer). Finance puts its request into payments' planning, and payments treats it as real work with a priority. Finance also gives payments automated tests that describe the message it needs, so a breaking change fails in payments' build and not in production (these are called *consumer-driven contract tests*). The pattern works only when the supplier has a reason to care, such as a common manager or a paying customer.

### 5.4 When upstream will not adapt: Conformist or Anticorruption Layer

**Conformist.** The reporting team loads the acquirer's daily file. The acquirer will not change its format for one small company. Its columns are clear and reporting only counts and groups them. So reporting uses the acquirer's column names directly and writes no translation. That is a deliberate choice to save work. The price is that every change of the file changes the reports.

**Anticorruption Layer.** The payments team receives data from the same acquirer. There, response code `51` means "insufficient funds" and `91` means "the issuer is not reachable", and one field mixes business refusals with technical failures. If payments adopted those codes, its rules would be written as `if code in ("51", "61", "65")`. Payments therefore builds a layer that translates the codes into its own terms, `Declined` and `OutcomeUnknown`. The price is code to write and maintain. The gain is that the core model stays in its own language.

The same upstream can have a conformist and an ACL downstream. The deciding question is *what gets damaged if their model enters mine*. For a report, little. For a core domain, a lot.

### 5.5 When there are many consumers, or none: Open Host Service, Published Language, Separate Ways

**Open Host Service.** Five teams and two hundred merchants want to know when a payment is captured. Building a special integration for each is impossible. Payments, as upstream, offers *one* documented, versioned API and one set of webhooks (HTTP calls that Acme Pay sends to a URL chosen by the merchant). Every consumer uses the same one. Payments' internal model stays hidden behind it.

**Published Language.** This is the *format* used on that connection: a documented vocabulary that neither side's internal classes define. It can be your own (a JSON schema for `payment.captured.v1`) or an industry standard, such as ISO 20022, the message standard banks use for payments. An Open Host Service answers "where and how do I connect?", and the Published Language answers "what do the messages mean?". They usually appear together.

**Separate Ways.** Support wants the merchant's opening hours. The onboarding system has them, but behind an old application that needs weeks of integration work. Support needs 300 values that rarely change. They keep their own small table, and the two copies may differ. That is acceptable when a wrong value costs little. It would not be acceptable for a bank account number.

One more name belongs on honest maps: a **Big Ball of Mud** is an area without clear models or boundaries, usually an old system. You mark it so that everybody knows not to let its model spread, and you put an ACL between it and new code.

**How to choose**, as the downstream team:

```text
Do we need the integration at all? -- no --> Separate Ways
        | yes
Will upstream plan work for us?    -- yes -> Customer/Supplier (or Partnership,
        | no                                 if both must deliver together)
Would their model damage ours?     -- no --> Conformist
        | yes
        v
Anticorruption Layer
```

As the upstream team, the question is how many consumers you have. With one or two, talk to them. With many, publish an Open Host Service.

### 5.6 The Anticorruption Layer — know this one cold

**The ACL is the single most practically useful pattern in strategic DDD**, and it is *exactly what you built at Headcount365.*

**The problem it solves.** An HR system reports employee status in a field `stat_cd` with the values `A`, `T`, `L` and `P`. A second vendor sends `"active": true` and a leave date. Without a boundary, both formats travel inward. Months later a payroll rule reads `if emp.stat_cd in ("A", "P") or emp.active`, nobody remembers what `P` was, and removing a vendor means searching the whole codebase.

**The mechanism.** All data from the vendor enters through one component. It does three jobs: it reads the foreign format, it translates foreign *meanings* into yours, and it refuses what it cannot translate.

```text
vendor API --> client (HTTP, auth, retries) --> translator --> Employee --> domain rules
               |                                         |
               +------ Anticorruption Layer -------------+
               only this part knows the vendor's words
```

The example uses Workday, a widely used HR product, with invented field names:

```python
from collections.abc import Mapping
from dataclasses import dataclass
from enum import StrEnum


# ---------- our domain model: no vendor words ----------
class EmploymentStatus(StrEnum):
    ACTIVE = "active"
    ON_LEAVE = "on_leave"
    TERMINATED = "terminated"


@dataclass(frozen=True)
class EmployeeId:
    value: str


@dataclass(frozen=True)
class Employee:
    id: EmployeeId
    full_name: str
    employment_status: EmploymentStatus


# ---------- the ACL: the only code that knows this vendor's format ----------
class UntranslatablePayload(Exception):
    """The vendor sent something we have no agreed meaning for."""


class WorkdayEmployeeTranslator:
    _STATUS_MAP = {
        "A": EmploymentStatus.ACTIVE,
        "T": EmploymentStatus.TERMINATED,
        "L": EmploymentStatus.ON_LEAVE,
        "P": EmploymentStatus.ACTIVE,      # "provisional": we treat it as active
    }

    def to_domain(self, payload: Mapping[str, str]) -> Employee:
        try:
            worker_id = payload["worker_id"]
            code = payload["stat_cd"]
            first, last = payload["legal_first"], payload["legal_last"]
        except KeyError as error:
            raise UntranslatablePayload(f"missing field {error}") from error
        if code not in self._STATUS_MAP:
            raise UntranslatablePayload(f"unknown stat_cd {code!r}")
        return Employee(
            id=EmployeeId(worker_id),
            full_name=f"{first} {last}".strip(),
            employment_status=self._STATUS_MAP[code],
        )


translator = WorkdayEmployeeTranslator()
row = {"worker_id": "881", "legal_first": "Mara", "legal_last": "Keller", "stat_cd": "P"}
print(translator.to_domain(row))
try:
    translator.to_domain({**row, "stat_cd": "X"})
except UntranslatablePayload as error:
    print("quarantined:", error)
```

```text
Employee(id=EmployeeId(value='881'), full_name='Mara Keller', employment_status=<EmploymentStatus.ACTIVE: 'active'>)
quarantined: unknown stat_cd 'X'
```

Reading it from top to bottom:

- `EmploymentStatus`, `EmployeeId` and `Employee` form the domain model. Delete the vendor and they do not change.
- `_STATUS_MAP` contains a business decision: a provisional employee counts as active. It is written in one place, where an HR expert can confirm it.
- An unknown code raises `UntranslatablePayload`. The caller stores the raw message in a **quarantine** table, raises an alert and continues with the next record. The alternative, defaulting to `ACTIVE`, would pay salaries to people based on a guess.
- The client that performs the HTTP call is not shown. It also belongs to the ACL, because login, paging and error codes are vendor knowledge too.

In a system with several vendors, the ID needs translation as well. Employee `881` in one system and `E-77` in another may be the same person. The ACL keeps a mapping table from `(vendor, vendor_id)` to your own `EmployeeId`.

> **The design rule:** the domain must never import the vendor's SDK (its client library), see the vendor's field names, or contain the vendor's name. If `if vendor == "workday"` appears in a domain service, the ACL has leaked and you've lost the benefit.

You can check the rule in CI:

```bash
grep -rniE "workday|stat_cd|worker_id" src/domain/
```

`-r` searches all files below the directory, `-n` prints line numbers, `-i` ignores upper and lower case, and `-E` enables the `|` for "or". No output means no leak. `grep` exits with an error code when it finds *nothing*, which is the wrong way round for a CI check. Write `if grep -rniE "…" src/domain/; then exit 1; fi`, and the build fails only when there is a match. (The shorter `! grep …` is a trap: a shell that stops at the first error, `set -e`, ignores commands that start with `!`, so a match in the middle of a script would pass.) A subtler leak passes this check: a domain field that exists only because one vendor sends it, for example a nullable `cost_center_2`.

**When not to build one.** The upstream model is good and stable, the data only passes through, or the downstream part is a report. An ACL that copies ten fields with the same names and meanings adds work and protects nothing.

**ACL or Adapter?** The *Adapter* design pattern makes one interface fit another, inside a program. An ACL is a boundary between two *models*. It is usually built from adapters and translators, and its purpose is to protect meaning, not only method signatures.

> 🎯 "The vendor-agnostic middleware I architected at Headcount365 is an Anticorruption Layer at system scale. We integrated HR and finance data across a set of external APIs, each with its own model, its own quirks, and none of which I controlled. Without a translation boundary, every vendor's idiosyncrasies leak into your domain — you end up with a `status` field that means four different things depending on which vendor produced the record, and nullable fields that exist only because one API returns them.
>
> So the ACL's job is to be the only place in the system that knows a given vendor's model exists. It translates their representation into ours at the boundary, and our domain never sees their concepts. The payoff is concrete: adding a vendor means writing one adapter, and a vendor changing their API means changing one adapter. Without it, a vendor's breaking change is a change across the whole codebase."

**That's a 4/4 answer to "explain the Anticorruption Layer" and it's *your own work*.** Rehearse it, and prepare one specific vendor quirk that you translated. A specific case is more convincing than the general description.

### 5.7 The section in one minute

A context map names the relationship on every connection between contexts. Upstream's changes affect downstream. Teams that cooperate choose Partnership, Shared Kernel (small!) or Customer/Supplier. If upstream won't adapt, downstream conforms or builds an ACL. With many consumers, upstream publishes an Open Host Service with a Published Language. If integration costs more than it brings, the contexts go Separate Ways.

---

## 6. Event Storming — how the model actually gets built

### 6.1 The problem: nobody knows the whole process

Nadia knows payments. Reto knows bookings. A developer knows what the code really does. Each of them believes that their own picture is complete. If you interview them separately, you get three consistent stories that contradict each other, and you find the contradiction in production.

**Event storming** is a workshop technique by Alberto Brandolini. It puts the experts and the developers in front of one long wall, and together they build the process out of sticky notes. A first session takes two to four hours.

### 6.2 The colours

| Colour | Element |
|---|---|
| 🟧 Orange | **Domain Event** — something that happened, past tense: `PaymentAuthorized` |
| 🟦 Blue | **Command** — an intent that causes an event: `AuthorizePayment` |
| 🟨 Yellow | **Aggregate** — what handles the command and enforces the rules |
| 🟪 Purple | **Policy** — "whenever X happens, then do Y" |
| 🟩 Green | **Read model** — the information someone needs to decide |
| 🟥 **Red** | **Hot spot** — a disagreement, an unknown, an "it depends" |

Two more notes are common: a small yellow one for the **actor** (the person who gives the command) and a wide pink one for an **external system**. Colours vary between teams, especially for hot spots: many use a bright pink or purple note, turned by 45 degrees. Put a legend on the wall. In an interview, know the *elements*. The orange event is the one colour on which everybody agrees.

An **aggregate** is the object that decides whether a command is allowed. For now, read it as "the thing with the rules". `week5_architecture/02_ddd_tactical.md` §2 defines it properly.

### 6.3 A worked session at Acme Pay

**Preparation.** Invite the people with the questions and the people with the answers: here Nadia, Reto, someone from support, two developers and one facilitator, who asks questions and watches the time. Six to ten people work well. You need a wall with several metres of paper, or an online whiteboard, and *no chairs*, because people who sit stop writing. Define the scope in one sentence: "from the card touching the terminal to the money arriving at the merchant".

**Step 1: collect events (30 minutes).** Everybody writes events on orange notes, alone and in silence, in the past tense, one per note. Then all notes go on the wall in rough time order. Duplicates are welcome, because two different names for one event are a finding.

```text
time ------------------------------------------------------------------------------>
Payment      Payment     Payment    Settlement     Payout        Money        Payment
authorized   captured    voided     file received  calculated    arrived      charged back
             Terminal               Payment        Payout
             lost connection        settled        sent
```

**Step 2: walk the timeline (30 minutes).** One person tells the story from left to right, and the others interrupt. This is where problems appear:

> **Support:** "Payment voided" also happens after the settlement file. Shops call us the next day.
>
> **Nadia:** Then it is not a void, it is a refund.
>
> **Support:** Our screen has a button called "void" for it.

Nobody solves this now. The facilitator writes "void after settlement?" on a **red** note, puts it at that point, and the story continues.

**Step 3: ask what causes each event (30 minutes).** Put a blue command to the left of the event, with the actor who gives it. Some events have no human actor. "Terminal lost connection" leads to "Authorization reversed" without anybody deciding. That is a purple **policy**: *whenever the outcome of an authorization is unknown, reverse it*. For human decisions, ask what the person looks at. That gives the green read models: to give a refund, the support agent needs the captured amount and the earlier refunds.

```text
[actor]    [command]           [aggregate]   [event]               [policy]
Cashier -> Authorize payment -> Payment   -> Payment authorized
Cashier -> Void payment      -> Payment   -> Payment voided
System  -> Capture payment   -> Payment   -> Payment captured  ---> whenever captured,
                                                                     book it in the ledger
Acquirer (external system)                -> Settlement file received
System  -> Match file        -> Settlement
                                batch     -> Difference found  ---> whenever a difference
                                                                     is found, open a case
```

**Step 4: find the aggregates (30 minutes).** For each command, ask "what do we have to know to accept or refuse this?" *Void* needs the state and the captures of one payment. *Refund* needs the captures and earlier refunds of one payment. So both belong to `Payment`. *Match file* needs the file and the expected amounts, which is a different object: `SettlementBatch`.

**Step 5: look for the seams (20 minutes).** Boundary candidates appear where:

- the group of people who talk changes. Nadia goes quiet at "Payout calculated", and Reto starts;
- the vocabulary changes, from "payment" to "booking";
- one event is the only connection between two clusters, here `Payment captured`;
- time passes: the settlement file arrives the next morning.

Here the wall splits into payments, ledger, and settlement and reconciliation. These are the contexts in §7.

### 6.4 After the session: work the hot spots

The orange notes mostly confirm what people knew. The red notes are the result. Acme Pay had three:

| Hot spot | Who decides | Decision | Effect on the model |
|---|---|---|---|
| Support has a "void" button after settlement | Nadia | It is a refund; rename the button | `void()` refuses settled payments |
| What happens if a refund exceeds the merchant's balance? | Reto | Allow it; the balance goes negative and the next payout is reduced | not a rule of `Payment`; the ledger must allow negative merchant balances |
| Who notices that a settlement file did not arrive? | nobody so far | New policy: alert at 09:00 if it is missing | a new event, `SettlementFileOverdue` |

Give each red note an owner and a date before people leave the room. Photograph the wall. Then write a first version of the code within days, while everybody remembers the words.

### 6.5 What goes wrong

- **The people who know are missing.** Without an expert, the developers model their existing database.
- **Notes contain data or screens:** "payment table updated", "user clicked save". Ask "what does that mean for the business?"
- **The group solves the first hot spot for an hour.** The facilitator parks it on a red note.
- **The method is too big for the problem.** For one feature with three rules, a 30-minute conversation with the expert is enough.

You can practise this alone in drill D5.1 of `practice/U05_architecture_depth.md`.

### 6.6 The section in one minute

Collect the events in time order, tell the story, find commands and policies, group them by the thing that enforces the rules, and look for the seams. The clusters become **bounded context candidates**, and the red notes become questions with an owner.

> 🎯 **The insight to offer:** "What makes event storming valuable isn't the diagram — it's the red stickies. The hot spots are where two domain experts disagree about how the business works, and those are precisely the places where the requirements were going to be wrong. Surfacing them in a two-hour workshop is dramatically cheaper than discovering them in production six months later. I'd also say the events-first ordering matters: asking 'what happens?' gets you a much better model than asking 'what data do you store?', because the second question gets you a database schema and calls it a domain."

⚠️ Say "I've run one" only if you have. Otherwise: "I know the technique and would use it here", followed by how you would set it up.

---

## 7. Applied to your work — build this today

### 7.1 A complete context map to start from

This is the result for Acme Pay. Your own exercise comes in §7.4: **refine it with what you actually know from Bold.**

```text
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

External: card networks / acquirers  ──ACL──> Authorization, Settlement
Generic (buy, don't build): identity, email, log aggregation, secrets
```

The arrows point from upstream to downstream. A *posting* is one entry in the ledger, and *telemetry* is the measurements a device sends about itself. "Authorization" is the payments context of §3; it owns the whole `Payment` lifecycle, not only the first step.

### 7.2 The relationships, named

| Connection | Pattern | Why |
|---|---|---|
| Acquirer → Authorization | ACL | Foreign codes and message formats; the acquirer will not adapt; this is our core |
| Acquirer → Settlement | ACL | The settlement file has its own IDs, signs and rounding |
| Terminals → Authorization | Customer/Supplier; Partnership during a device launch | Terminals in shops update slowly, so Authorization must accept old message versions for a long time |
| Authorization → Ledger, Notification | Open Host Service + Published Language | Several consumers use the same versioned event `payment.captured.v1` |
| Ledger → Settlement | Customer/Supplier | The same finance group plans both |
| Notification → merchants | Open Host Service + Published Language | One documented webhook format for every merchant |
| Email product → Notification | Conformist, behind one small module | Sending an email has no model worth protecting |

### 7.3 Four questions about the map — this is the interview

Try each one aloud before you open the answers.

- What does "transaction" mean in each context? Where does the meaning shift?
- Which relationships are ACL, which are Open Host Service, which are Published Language?
- Which contexts are core and therefore deserve full tactical DDD?
- If you had to split one service into two, where's the cheapest seam and why?

<details markdown="1">
<summary><strong>Model answers for Acme Pay</strong></summary>

**What does "transaction" mean?** In Terminal Management it is one message exchange with the device. In Authorization it is a payment with a lifecycle. In the Ledger it is an immutable, balanced booking. In Settlement it is a line in the acquirer's file that must be matched. In Notification it is something that happened and has to be delivered. The most important shift is between Authorization and Ledger, because the thing stops being changeable there. One payment also becomes several bookings: capture, fee, refund.

**Which patterns?** ACL where the acquirer's model enters, both for live messages and for files. Open Host Service where Authorization serves several contexts and where Notification serves merchants. Published Language is the versioned event and webhook schema used on those connections.

**Which are core?** Authorization, Ledger, and Settlement and Reconciliation. They have rules that interact, and mistakes cost money. Within them, the parts that *decide* deserve aggregates. Terminal Management and Notification have few business rules: ordinary services with good error handling are enough.

**Where is the cheapest seam?** Notification. It already receives everything it needs through an event, it never has to answer Authorization, and a delay of some seconds is acceptable. It also fails for a different reason (slow merchant servers) and scales differently. The most expensive split would go through the middle of Authorization, for example capture in one service and refund in another, because both need the captured amount in the same transaction.

</details>

### 7.4 Your turn: the map of your own system

Time: 60 minutes. You need paper, or any drawing tool.

1. **List events** (10 min). Write 15 to 25 past-tense events of the payment flow you worked on, from the terminal to the merchant's notification.
2. **Mark the language shifts** (10 min). Write down every word that means two things. Candidates: transaction, amount, status, account, terminal.
3. **Draw the contexts** (10 min). At most seven boxes. Write one sentence in each: what does this context decide?
4. **Classify and connect** (15 min). Core, supporting or generic. Then an arrow from upstream to downstream and a pattern name on every connection.
5. **Mark reality** (5 min). Use a second colour where the real system differs from your map: shared tables, one module covering two contexts, leaked external codes.
6. **Explain it aloud** in three minutes, starting with the core (10 min).

**Check the result.** Each word has one meaning per box. Each arrow has a name. At least one context is not core. You can point at the weakest boundary and say what you would change first. Keep confidential details out of the drawing. In an interview, describe the structure and not the employer's numbers.

**If you get stuck** because everything seems to belong together, go back to §3.5 and ask only one question: who decides whether this value is right?

---

## 8. 🎯 Interview answers

Say these in your own words. Each answer starts with the claim, gives one example and ends with a consequence. (*boto3*, mentioned below, is the AWS client library for Python.)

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

**Q: "What is the difference between a subdomain and a bounded context?"**

> "A subdomain is a part of the business problem, and it exists even without software: a payment company has to handle disputes on paper too. A bounded context is a boundary I draw in the solution, around one model and one language. Ideally they line up. In older systems one model often covers several subdomains, and seeing that mismatch tells me where to start cutting."

**Q: "How do you introduce this into an existing system?"**

> "Incrementally. I start with the area we're already changing, agree on the words with the domain expert, and put a boundary around that one model. An anticorruption layer keeps the old model outside, so the new code can be clean while the old code still runs. You can't stop a payment system to re-architect it, and boundaries introduced around real feature work get maintained. A six-month rewrite with no visible result usually gets cancelled."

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
13. What do upstream and downstream mean on a context map? You call a bank's API: who is upstream?
14. When is Conformist a better choice than an ACL?
15. Two contexts need the same data. Why shouldn't one read the other's tables?

<details markdown="1">
<summary><strong>Answers</strong></summary>

**1.** The main complexity of most business software is the domain, so the design should follow a model of the domain that is built with experts and written directly in the code.

**2.** When the domain is not the difficult part: CRUD applications, thin APIs, copy pipelines, short-lived prototypes. Workshops, extra classes and mapping code cost time, and there are no interacting rules to pay it back. Asking what the words mean remains useful even there.

**3.** One vocabulary shared by developers and experts in speech, documents and code. Test: an expert reads the class and method names and recognises the business. Warning sign: somebody translates between meeting words and code words.

**4.** Void: the shop cancels before capture, and the hold is released. Refund: the shop returns money after settlement, as a new movement. Reversal: the system undoes a request whose outcome is unknown or that failed technically. Chargeback: the cardholder's bank takes the money back in a dispute. They differ in who starts them, when they are legal and whether money moves. One `cancel()` with a flag mixes those rules, and then somebody sends money back that never arrived.

**5.** An explicit boundary within which one model applies and every word has one meaning. "Customer" is a prospect in sales, a legal entity with a tax ID in billing, and a person with a ticket in support. One class for all of them collects every field and every rule, some of which contradict each other, and three teams must agree on each change.

**6.** Most changes to one business capability stay inside one context, so one team can deliver them alone. With layer services, each feature changes the API, logic and data services together. That is a distributed monolith.

**7.** Core: why customers choose you; build it with your best people and full DDD. Supporting: necessary and specific, but not a differentiator; build it plainly. Generic: the same for everybody; buy it. The classification depends on the company: card processing is generic for a shop and core for a payment company.

**8.** Any five of: Partnership, Shared Kernel, Customer/Supplier, Conformist, Anticorruption Layer, Open Host Service, Published Language, Separate Ways. Give one situation for each (§5.3 to §5.5).

**9.** A translation layer owned by the downstream context. It converts a foreign model into yours and is the only place that knows the foreign words. You need it when the upstream model is foreign or bad, upstream won't adapt, and your model is worth protecting. Example: the vendor-agnostic middleware at Headcount365, where each HR or finance vendor got one adapter and the domain never saw vendor concepts.

**10.** The domain never imports the vendor's SDK, never uses its field names and never contains its name. `if vendor == "workday"` in a domain service is a leak. So is a domain field that exists only because one vendor sends it.

**11.** Orange: a domain event in the past tense. Blue: a command, the intent that causes an event. Yellow: the aggregate that accepts or refuses the command. Red: a hot spot, meaning a disagreement or an open question. (Many teams use pink or purple for hot spots.)

**12.** They mark the places where experts disagree or nobody knows the answer. Requirements there would have been wrong, and finding that out on paper costs minutes instead of a production incident. Each one needs an owner and a date.

**13.** Upstream is the side whose changes force work on the other side; downstream is the side that has to react. The bank is upstream although you start the call, because its changes affect you and yours do not affect it.

**14.** When upstream's model is good enough and does no damage in yours, for example in a report that only counts and groups rows. You save the translation code and accept that their changes reach you directly.

**15.** Every column would become a public promise, so the owner could no longer change its own schema. The reader would also bypass the owner's rules and might misread the meaning of a column. Use an API or a published event with an agreed, versioned format.

</details>

**Tomorrow: tactical DDD — aggregates, value objects, domain events, in Python.**
