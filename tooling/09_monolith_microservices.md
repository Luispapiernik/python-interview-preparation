# Day 10 — Monolith vs Microservices

> Week 4 Day 23 gave you the position. **Today gives you the decision framework, the migration strategy, and the infrastructure vocabulary** — so you can have the conversation rather than recite a stance.

---

## 1. The three options (not two)

**The framing most candidates miss is that this isn't binary.**

| | **Monolith** | **Modular monolith** | **Microservices** |
|---|---|---|---|
| Deploy unit | One | **One** | Many |
| Code boundaries | Weak/none | **Enforced** (modules, import rules) | Physical (network) |
| Data | One DB, shared freely | **One DB, per-module schemas, no cross-module tables** | DB per service |
| Refactor a boundary | Easy | **Easy** | **Expensive — it's a migration** |
| Scale independently | ❌ | ❌ | ✅ |
| Deploy independently | ❌ | ❌ | ✅ |
| Tech heterogeneity | ❌ | ❌ | ✅ |
| Debugging | **Stack trace** | **Stack trace** | Distributed trace |
| Transactions | **ACID** | **ACID** | Saga |
| Operational cost | Low | Low | **High** |

> 🎯 **The modular monolith is the answer people don't give, and giving it is the differentiator:**
>
> "The choice is usually presented as monolith versus microservices, but the useful middle is a **modular monolith** — one deployable, with genuinely enforced internal boundaries. Modules own their data, communicate through explicit interfaces rather than reaching into each other's tables, and the boundaries are enforced mechanically, not by convention. **In Python that's `import-linter` contracts in CI**, which is the same fitness function from the architecture week.
>
> **Why that's the right default: you get most of the modularity benefit at none of the distributed-systems cost, and — critically — the boundaries stay cheap to move.** A wrong module boundary is a refactor. A wrong *service* boundary is a migration project with data movement, dual writes, and a cutover. Since you almost never get boundaries right on the first attempt, keeping them cheap to change is worth a great deal.
>
> **And it's the right preparation for extraction.** If a module genuinely needs independent scaling or deployment later, a well-enforced module boundary is already a service boundary — you're changing the transport, not discovering where the seams are."

---

## 2. The decision framework

**Ask these, in order. Any "no" means don't split yet.**

| # | Question | If no |
|---|---|---|
| 1 | **Is there a specific forcing reason?** (independent scaling, independent deploy cadence, team autonomy at scale, hard compliance isolation, genuine tech heterogeneity) | Don't split. "Best practice" is not a reason. |
| 2 | **Do you have the operational maturity?** CI/CD, centralised logging, distributed tracing, on-call, IaC | Build that first, or you're distributing a system you can't observe. |
| 3 | **Is the boundary stable?** Has this domain area been settled for a while? | A boundary you're still discovering will be wrong. |
| 4 | **Do you have the team structure?** Conway's Law: architecture mirrors org communication | Three services and one team = coordination overhead with no autonomy benefit. |
| 5 | **Can you live without cross-service transactions?** | If the operations must be atomic together, they belong together. |

> **"Conway's Law is the one I'd emphasise. Organisations produce designs that mirror their communication structure — so if you have one team and five services, you get the coordination cost of five services and the autonomy of one. **Microservices are as much an organisational choice as a technical one**, and the benefit is largely about letting teams deploy without asking each other permission. If that's not your bottleneck, you're paying for something you don't need."

### The real costs — enumerate these

- **No distributed transactions** → Sagas + compensating actions + Outbox
- **Network latency and partial failure** → timeouts, retries with jitter, circuit breakers, bulkheads
- **Debugging** → a stack trace becomes a distributed trace, and you *must* have one
- **Data consistency** → eventual, with reconciliation
- **Testing** → contract tests, because cross-service E2E is slow and flaky
- **Operational surface** → N services × (deploy, monitor, alert, on-call, secrets, certs)
- **Versioning** → every interface is now a public contract
- **Local development** → running the whole system on a laptop stops being possible

### ⚠️ The distributed monolith

**The worst outcome: you pay every distribution cost and get no independence.**

**The three tells:**

1. **Services must be deployed together** — a release train
2. **Shared database tables** across services
3. **Synchronous call chains** three or more deep

> "That's the failure mode of splitting for the wrong reason or at the wrong seam. You've taken on network latency, partial failure, and distributed debugging, and gained nothing, because you still can't deploy or scale anything independently. **It's strictly worse than the monolith you started with**, and it's why I care so much about getting bounded contexts right before splitting anything."

---

## 3. How to extract — Strangler Fig, concretely

**Never a big-bang rewrite.**

```
Step 0   [ Monolith ]                          all traffic

Step 1   [ Proxy / gateway ] ──▶ [ Monolith ]  facade in place, no behaviour change
                                                (this step alone is valuable)

Step 2   [ Proxy ] ──95%──▶ [ Monolith ]       new service handles a slice
                └──5%───▶ [ Payments svc ]     shadow or canary first

Step 3   [ Proxy ] ──────▶ [ Payments svc ]    slice fully migrated
              └──────────▶ [ Monolith ]        rest still there

Step N   monolith shrinks until it can be retired
```

**The order that actually works:**

1. **Put the facade in first**, routing everything to the monolith. Prove it changes nothing.
2. **Pick the right first slice** — high value, low coupling, clear data ownership. **Not the hardest one and not the most critical.** A read-heavy, low-write area is ideal.
3. **Extract the code first, still in-process**, behind an interface. This is the modular-monolith step and it de-risks everything.
4. **Move the data.** ⚠️ **This is the hard part everyone underestimates.** Dual-write, backfill, verify, then cut reads over, then stop writing to the old.
5. **Move the code out of process**, changing the interface's transport.
6. **Cut traffic gradually** — shadow, then canary, then full.
7. **Delete the old path.** *If you skip this you have two systems forever.*

> **"The step people get wrong is the data. Splitting the code is comparatively easy; splitting the database is where you discover the foreign keys nobody documented and the reporting query that joins across what you thought were separate domains. **I'd expect data separation to be the majority of the effort**, and I'd do it while everything is still in one process, because dual-writing across a network is much harder to make correct than dual-writing locally."

---

## 4. The infrastructure vocabulary

**Know what each thing is *for*:**

| Component | Purpose | When you need it |
|---|---|---|
| **API Gateway** | Single entry point — routing, authn, rate limiting, TLS termination | Almost immediately with >2 services |
| **BFF** (Backend for Frontend) | A gateway tailored per client type (web/mobile) | When clients have genuinely different needs |
| **Service mesh** (Istio, Linkerd) | Sidecar proxies handling mTLS, retries, circuit breaking, traffic shifting, telemetry — **without application code** | At meaningful scale; **it's overhead below ~10 services** |
| **Service discovery** | How services find each other (DNS, Consul, k8s Services) | Always |
| **Config / secrets** | Externalised config, rotation | Always |
| **Distributed tracing** | Correlate a request across services | **Before you split, not after** |
| **Message broker** | Async decoupling | When you want temporal decoupling |
| **Schema registry** | Versioned event contracts | With event-driven integration |

> **On service mesh:** "The value is that cross-cutting concerns — mTLS, retries, circuit breaking, traffic shifting, golden metrics — move out of every service's code into the platform. So you get consistency, and a Python service and a Go service behave the same. **The cost is a real one: a sidecar per pod, added latency, and a genuinely complex control plane to operate.** Below roughly ten services I'd use libraries and a gateway instead — the mesh's fixed cost isn't amortised yet."

---

## 5. 🎯 The interview answer

**Q: "Would you build this as a monolith or microservices?"**

> "I'd default to a **modular monolith** and extract services when there's a specific forcing reason.
>
> The reasons I'd accept: a component needs to scale independently on a different axis; a team needs to deploy on a different cadence and coordination is genuinely the bottleneck; there's a compliance boundary that demands isolation; or a workload genuinely needs a different runtime. **'Microservices are best practice' isn't a reason** — it's a trade, and the costs are concrete: no distributed transactions, so Sagas and Outbox; partial failure, so timeouts, retries with jitter, and circuit breakers; and debugging becomes a distributed trace rather than a stack trace.
>
> The modular monolith gets you most of the modularity — enforced boundaries, per-module data ownership, clear interfaces — with none of that, **and it keeps the boundaries cheap to move.** That last part matters most, because you rarely get boundaries right first time. A wrong module boundary is a refactor; a wrong service boundary is a data migration.
>
> **I'd also weight Conway's Law heavily.** If we have one team and five services, we've bought coordination cost and no autonomy. The benefit of microservices is largely organisational — teams shipping without asking permission — so if that isn't the bottleneck, we're paying for something we don't need.
>
> **When I do extract**, Strangler Fig: put a facade in first with no behaviour change, extract the module in-process behind an interface, then split the data — which is the hard part and where most of the effort goes — then move it out of process, then shift traffic gradually with shadow and canary. And delete the old path, because otherwise you run two systems forever.
>
> **The outcome I'd be actively steering away from is a distributed monolith** — services that deploy together, share tables, or chain synchronously three deep. That's every cost with no benefit, and it's strictly worse than where you started."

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

**Tomorrow: observability.**
