# Cheat Sheet — The Final Review (5-hour edition)

> Condensed. No new material — every line here is the compressed version of something you've already studied. Read it **out loud** where marked 🗣. If any line surprises you, that's a signal: open the day file behind it, don't just reread the line.

## How to spend the 5 hours

| Hour | Part | What you do |
|---|---|---|
| 1 | **Part 1** — The five bankers + your CV's architecture claims | Read aloud. These are re-test material — zero hesitation allowed. |
| 2 | **Part 2** — Algorithms | Read the tables, then **close this file and code 3 Tier-1 drills from memory** (two-sum, bisect_left, BFS level-order). |
| 3 | **Part 3** — Security, auth & modern Python | Read aloud. Do the OWASP 60-second sweep twice. |
| 4 | **Part 4** — System design + staff signals | Read, then **speak one full drill design aloud in 10 minutes** (pick the webhook processor — it's your home turf). |
| 5 | **Part 5** — Fast reference + evidence routing + stories | Sweep, reread `MY_STORIES.md`, prepare your five questions, **then stop.** The last 30 minutes are for eating and breathing, not cramming. |

---

# PART 1 — The five they will almost certainly ask

### 1. ACID 🗣
**A** — all-or-nothing (MVCC + WAL; rollback is O(1)). **C** — constraints hold; *arguably the application's job, not the engine's*. **I** — the one that costs you; a spectrum, not a boolean. **D** — fsynced WAL; surviving the loss of the whole node additionally needs synchronous replication.

**Postgres:** default **Read Committed** (snapshot per *statement* — two identical SELECTs can disagree). **Repeatable Read** = snapshot isolation, one snapshot per *transaction*, **and it prevents phantoms unlike the standard**. **Serializable** = SSI, catches **write skew**. Anything above Read Committed → **you must retry on SQLSTATE 40001**.

### 2. CAP 🗣
**"Pick two of three" is misleading — partitions aren't optional, networks fail. P is mandatory; the choice is C or A *during* a partition.**
**C in CAP = linearizability. C in ACID = constraints. Different things.**
A = a non-error response in finite time; says nothing about latency.
CP: etcd, ZooKeeper, Spanner. AP: Cassandra, DynamoDB.
**PACELC:** else, choose Latency vs Consistency — *that's the trade-off you make every day.* Postgres + async replicas = **PC/EL**.

### 3. GIL 🗣
Mutex; one thread executes bytecode at a time. Exists because **refcount updates aren't atomic**. Released on **blocking I/O**, by **C extensions**, and every **5 ms**. → **threads for I/O, processes for CPU.**
**Doesn't make `counter += 1` safe** — several bytecodes; a passing test proves nothing (CPython only switches threads at calls/back-edges; the free-threaded build loses updates).
**3.13** free-threaded build (experimental) → **3.14 officially supported** (PEP 779) → **3.15** still opt-in, stable ABI for extensions. **3.14 also changed the Linux multiprocessing default from `fork` to `forkserver`** — forking a threaded process is fundamentally unsafe.

### 4. Pub/Sub 🗣
Publishers → topic → **every subscriber gets a copy**. Queue = work distribution, one consumer per message.
**Three decouplings: space, time, synchronisation.**
vs Observer: **the broker** — different process, no direct references, subscriber needn't be running.
**At-least-once + idempotent consumer = exactly-once effects.** True exactly-once across a network is essentially a fiction (the ack itself can be lost — Two Generals).
**Outbox:** write state + event in *one local transaction*, relay publishes after. Solves the **dual-write problem**.
**Ordering:** global order doesn't scale — **per-key ordering** (Kafka partition key, SQS FIFO group ID); pick the key that matches the invariant (per-payment yes, cross-payment no).
**DLQ:** after N failures, park the message — preserves it, unblocks the flow. **DLQ depth on a payment queue is a business alert.** Poison pill = deterministically-crashing message; maxReceiveCount + DLQ is the containment.

### 5. IaC 🗣
**Be honest, then show trajectory.** "Least hands-on ownership; I've been building it deliberately. Real experience with CloudFormation via SAM at Bold. Been working through Terraform — VPC/ECS/RDS with S3 remote state and S3-native locking (`use_lockfile`; the DynamoDB lock table is deprecated), hit the `count` vs `for_each` re-indexing trap, split state by blast radius, `plan` in CI so the diff is in the PR."
**State** maps resources → real cloud IDs. Must be **remote** (shared), **locked** (no concurrent apply corruption), **encrypted** (contains plaintext secrets).
**`for_each` over `count`** — count re-indexes on removal and destroys/recreates everything after.

---

## The architecture answers (your CV claims these — they *will* be probed)

### Aggregate 🗣
**A consistency boundary.** Cluster of objects, one root as the only entry point, enforces invariants that must hold at every instant.
**The rule: one aggregate per transaction.** Inside = immediately consistent and atomic. Across = eventually consistent, via domain events.
*Payment:* captures never exceed authorization; void legal only before capture. **Merchant daily total is deliberately a different aggregate** — forcing it into the same transaction makes every payment for a merchant contend on one row.
**Two mistakes:** aggregates too large (load a megabyte to change a flag); object references across boundaries instead of by ID.

### Bounded Context 🗣
**The boundary within which a model is coherent and the language unambiguous.** No universal "Customer."
*"Transaction" = state machine to authorization, immutable double-entry record to the ledger, fact row to analytics. Three models.*
**A bounded context is a natural service boundary; a technical layer is not.** Split by layer → distributed monolith (tells: lockstep deploys, shared DB, synchronous chains).

### Ports & Adapters 🗣
**Port = interface the application defines. Adapter = implementation or driver.**
**Driving/primary** = outside calls in (HTTP, CLI, consumer). **Driven/secondary** = app calls out (DB, queue, API, clock).
**Asymmetry:** app *implements* driving ports, *defines* driven ports.
**Ports live in `domain/`, not `infrastructure/`** — otherwise you've indirected without inverting.
*Cockburn drew a polygon, not a stack, to kill the idea that the DB is the "bottom." UI and DB are both just adapters.*

### Hexagonal vs Clean vs Onion
**"Same idea, different emphasis — I'd say that directly."** Shared core: **dependencies point inward.**
Hexagonal → best vocabulary + symmetry. Onion → explicit rings. Clean → states the Dependency Rule crisply + "screaming architecture."
**Verifiable:** `import-linter` contract in CI. *"Architecture that isn't enforced decays."*

### ACL (Anticorruption Layer) 🗣
**Translation boundary protecting your model from a foreign one.** ← **Headcount365 middleware is exactly this.**
*"Without it, every vendor's quirks leak in — a `status` field meaning four things. The ACL is the only place that knows a vendor exists. Adding a vendor = one adapter; a vendor breaking change = one file."*
**Leak test:** if `if vendor == "workday"` appears in a domain service, it's leaked.

### SOLID, one line each
**S** — one *actor* requesting change (not "does one thing"). **O** — extend by adding; registry + Protocol. **L** — no stronger preconditions, weaker postconditions, or new exceptions; tell is `isinstance` in client code. **I** — narrow protocols; `NotImplementedError` means it's too fat. **D** — depend on abstractions **the high-level module owns.**
**Every one has an over-application failure mode.** SRP → shotgun surgery. OCP → speculative generality. **Rule of Three.**

### Redundant-in-Python patterns
Singleton = a module. Strategy = a function. Decorator = syntax. Iterator = protocol. Visitor = `singledispatch`. Prototype = `deepcopy`. Command = closure/`partial`.
Adapter *converts* an interface, Facade *simplifies* one, Proxy *controls access* to the same one.

### The cost — always volunteer it
*"Mapping boilerplate and indirection. Not worth it for CRUD — Django with fat models ships faster. It earns its keep when rules are intricate enough to want testing independent of infrastructure, or when the same use case is needed from an API *and* a worker."*

### Your proof
**18 tests, every business invariant, ~30ms, zero I/O, no mock library.** That number is the argument.

---

# PART 2 — Algorithms (the round every other company runs)

### Recognition table — this must be *instant* 🗣

| You hear | Pattern | Complexity |
|---|---|---|
| pair in a **sorted** array | converging two pointers | O(n) |
| longest/shortest **contiguous** substring/subarray | sliding window | O(n) |
| count subarrays with sum k (negatives OK) | **prefix sums + hash map** (window breaks on negatives) | O(n) |
| "seen before?", count, group by | dict / set / Counter | O(n) |
| top K / Kth largest / K closest | **min-heap of size K** | O(n log K) |
| next greater element, days until warmer | **monotonic stack** | amortized O(n) |
| matching brackets, undo, nesting | stack | O(n) |
| minimum steps / shortest path, unweighted | **BFS with deque** | O(V+E) |
| spreads from many points at once | multi-source BFS (seed all sources) | O(V+E) |
| prerequisites / build order / "can it be ordered" | **Kahn's topological sort** | O(V+E) |
| cheapest path, weighted non-negative | Dijkstra + heap | O((V+E) log V) |
| islands / connected regions in a grid | flood fill — **a grid is a graph** | O(cells) |
| "min X such that condition holds", monotonic | **binary search on the answer** | O(n log range) |
| all permutations/subsets/combinations | backtracking (output-sized — say so) | O(2ⁿ)/O(n!) |
| optimum or count-of-ways, choices interact | **DP** | #states × transition |
| max/min of each window of size k | monotonic deque | O(n) |
| word ladder / state transformation | **BFS over the implicit state graph** | — |

### Complexity anchors + Python cost traps

n ≤ 20 → exponential OK · n ≤ 3,000 → O(n²) OK · n ≤ 10⁶ → O(n log n) · n ≥ 10⁸ → O(n)/O(log n).
**Traps:** `x in list` O(n) (the accidental O(n²)) · `list.pop(0)` O(n) — **`deque.popleft()` or your BFS is silently O(V²)** · string `+=` in a loop O(n²) — `"".join` · `xs[a:b]` **copies** · `heapify` O(n) · `append` amortized O(1) (geometric growth — know the word *amortized*).

### The six templates (write these cold)

```python
# bisect_left — half-open [lo, hi); left of lo < target, hi onward >= target
lo, hi = 0, len(xs)
while lo < hi:
    mid = (lo + hi) // 2
    if xs[mid] < target: lo = mid + 1
    else: hi = mid
return lo
```

```python
# variable sliding window — longest substring w/o repeats
seen, left, best = {}, 0, 0
for right, ch in enumerate(s):
    if ch in seen and seen[ch] >= left: left = seen[ch] + 1
    seen[ch] = right
    best = max(best, right - left + 1)
```
🗣 *"The window is always the largest valid one ending at `right`; both pointers only move forward, so it's O(n) despite two loops — each element enters and leaves once."* (Same amortization argument as the monotonic stack.)

```python
# BFS + level freeze
q = deque([root])
while q:
    for _ in range(len(q)):          # freezes the current level
        node = q.popleft()           # mark visited at ENQUEUE, never at pop
```

```python
# Kahn — order shortfall ⟺ cycle (cycle members never reach in-degree 0)
q = deque(i for i in range(n) if indeg[i] == 0)
while q:
    node = q.popleft(); order.append(node)
    for nb in graph[node]:
        indeg[nb] -= 1
        if indeg[nb] == 0: q.append(nb)
return order if len(order) == n else []   # else: cycle
```

```python
# Dijkstra — lazy deletion (heapq has no decrease-key)
d, node = heapq.heappop(pq)
if d > dist.get(node, inf): continue      # stale entry — skip
```
🗣 *"First pop of a node is its final distance — that's why non-negative weights matter; negatives break the greedy claim → Bellman-Ford."*

```python
# DP checklist: 1 state (one precise sentence) 2 transition 3 base 4 order 5 answer
# house robber, O(1) space:
take = skip = 0
for v in vals:
    take, skip = skip + v, max(take, skip)
return max(take, skip)
```
**"Ending at i" vs "among first i"** — LIS *must* be ending-at-i. If the transition won't write cleanly, **fix the state, not the transition.** Complexity = #states × work per transition, always.

**Backtracking knobs:** `start=i+1` subsets/combinations · `start=i` reuse allowed · `used` set → permutations. Two live-coding killers: `out.append(path)` instead of `path[:]` (aliasing — Week 2 reference semantics), and forgetting the `pop()` undo.

### Speeches that score

**Top-K:** 🗣 *"Min-heap of size K — each element competes with the weakest of the current top K. O(n log K), O(K) memory, and it streams — same shape as 'top 10 queries in a 100 GB log'."*
**LRU:** 🗣 *"Dict for O(1) lookup + doubly-linked list for O(1) recency-move and eviction — singly-linked fails because unlinking needs prev. I'll implement with OrderedDict (`move_to_end`, `popitem(last=False)`) and can hand-roll the DLL if you want. Thread-safe = one lock around both methods; TTL = store (value, expiry), evict lazily. And `functools.lru_cache` is the stdlib answer."*
**"Too slow":** 🗣 *"That means there's a known better class. Checklist: hash map to kill a nested loop → sorted? two pointers / binary search → contiguous language? window / prefix sums → repeated subproblems? memoize → only need K? heap → monotonic 'min X such that'? binary-search the answer."*
**Unknown problem:** 🗣 restate → constraints pick the complexity budget → name the pattern → brute force stated first, then improve → test edges aloud (empty, one, duplicates, boundary).
**Timsort:** stable, O(n) on nearly-sorted runs, O(n log n) worst. `key=` runs once per element. `sorted()` copies, `list.sort()` mutates and **returns None**. Multi-key: tuple keys, negate numbers for desc. Beating n log n = counting/radix when keys are small ints. Kth-smallest single query = **quickselect** O(n) avg (name it; heap for streams).

---

# PART 3 — Security, Auth & Modern Python

### OWASP Top 10:2025 — the 60-second sweep 🗣 (do it twice)

**A01 Broken Access Control** (IDOR/BOLA — checks login, not *ownership*; SSRF now here) · **A02 Security Misconfiguration** (`DEBUG=True`, open bucket, `CORS: *`) · **A03 Software Supply Chain Failures** (unpinned/typosquatted deps, mutable CI tags) · **A04 Cryptographic Failures** (MD5 passwords, secrets in git) · **A05 Injection** (f-string SQL, `shell=True`, XSS) · **A06 Insecure Design** (no OTP rate limit) · **A07 Authentication Failures** (no lockout) · **A08 Software or Data Integrity Failures** (`pickle.loads`, unsigned webhooks) · **A09 Security Logging & Alerting Failures** (no audit trail/alert — or tokens IN the logs) · **A10 Mishandling of Exceptional Conditions** (failing open, stack traces to users). *Changed from 2021: SSRF folded into A01, Misconfiguration up to #2, Supply Chain new #3, Exceptional Conditions new #10.*

### Injection 🗣
*"The vulnerability is string concatenation across a trust boundary — data becomes code. Parameterization sends template and values **separately**; the value is never parsed as SQL — that's stronger than escaping, which bets on the escaper knowing every parser quirk."*
ORMs protect **until** `.raw()` / `.extra()` / `text(f"...")`. **Identifiers can't be parameterized** — allowlist the `ORDER BY` column. Defense in depth: least-privilege DB user (the app doesn't need DROP).
Command injection: argv list, never `shell=True` + interpolation. `pickle.loads` on untrusted input = **RCE by design** → JSON + pydantic.

### XSS vs CSRF — the contrast sentence 🗣
*"XSS exploits the **user's trust in the site** — injected script; defense is output encoding (autoescape; `mark_safe` is where it breaks), CSP, HttpOnly. CSRF exploits the **site's trust in the browser** — the ambient cookie; defense is proving provenance: CSRF tokens and `SameSite=Lax`. A header-token API is largely CSRF-immune — nothing attaches automatically — which is a real argument for header JWTs."*

### SSRF (you build webhook fetchers — this is yours)
Target: `169.254.169.254` → IAM credentials. Mitigations: allowlist destinations · resolve-then-validate IPs (block private ranges) · egress firewall · **IMDSv2** + minimal instance role. No redirect-following, size/time caps.

### Python security checklist (ten, rapid-fire)
`pickle`/`yaml.load`/`eval` on untrusted = RCE → JSON+pydantic / `safe_load` · `shell=True` → argv list · `assert` for validation → **stripped under `-O`** · `==` on secrets → `hmac.compare_digest` (timing) · `random` for tokens → `secrets` · SHA-256 for passwords → **argon2/bcrypt** (slow, salted, tunable work factor; pepper lives outside the DB) · `tarfile.extractall` → `filter="data"` · logging request bodies → tokens in CloudWatch · `DEBUG=True` → info disclosure · `next=` redirects → open redirect.

### Sessions vs JWT — the verdict 🗣
*"Single web app: **sessions** — instant revocation, simplicity; Redis-backed sessions scale fine. Gateway + microservices: **JWT** — local verification without a shared store is the point. In practice: 5–15 min access JWT + server-side revocable rotating refresh token — compromise dies within minutes; a small gateway denylist covers instant kill."*
**JWT traps:** `alg:none` · RS/HS confusion (public key as HMAC secret) — `PyJWT` with explicit `algorithms=["RS256"]`, **never let the token pick** · no `exp/aud/iss` checks · tokens in `localStorage` (XSS-readable) · secrets in payload — **base64 ≠ encryption**.
**401 = who are you. 403 = you can't. (404 sometimes hides 403 to avoid confirming existence.)**

### OAuth2 + PKCE — the one question 🗣
*"Why the code dance instead of returning the token in the redirect? The front channel leaks — URLs, history, referrers. The code is useless without the verifier/secret, exchanged server-to-server over TLS. `state` stops callback CSRF; PKCE extends it to clients that can't hold a secret."*
OAuth2 = delegated **authorization**. OIDC = the **identity** layer on top (signed `id_token` — "Sign in with Google"). Client credentials = no user, service-to-service.

### AuthZ
RBAC (roles — default, auditable) · ABAC (attribute policies — "void < $100 in own store") · ReBAC (relationships — Google Docs sharing).
**IDOR is OWASP #1 because it's an absence.** Fix at the **data layer**: tenant/owner scoping on every queryset so a forgotten check **fails closed**. ← Headcount365 sentence: "every query was tenant-scoped at the ORM layer — authz enforced once, not per-endpoint."

### Secrets & IAM — the five sentences 🗣
1. Humans get SSO+MFA; workloads get **roles**; nobody gets long-lived keys.
2. Roles beat keys: short-lived, auto-rotated, never stored — instance profile, Lambda execution role, **GitHub Actions OIDC**.
3. Explicit deny > any allow; deny-by-default.
4. Cross-account needs identity **and** resource policy to agree.
5. CloudTrail is where security review starts.
**Committed secret scenario: ROTATE FIRST** — history rewriting is cleanup, not remediation (forks/scrapers already have it). Then audit usage, then gitleaks in CI, then remove humans from the loop (secrets manager + IAM auth).
**Envelope encryption:** data key encrypts data; KMS master key (never leaves HSM) encrypts the data key; revoke the master → everything revoked. Encryption-at-rest levels answer different threats: disk (stolen hardware) / field (DB dump) / client-side (server never sees it).
**The arc that ties it all:** 🗣 *"The industry direction is killing long-lived static secrets in favor of short-lived, identity-bound credentials — app tokens, IAM roles, CI OIDC. Same principle three layers."*

### Typing & Modern Python (senior probes)

**Protocol vs ABC** 🗣: *"Protocol = structural — anything with the right shape conforms, zero import coupling; that's exactly the hexagonal-ports argument. ABC = nominal — inherit, register, share implementation. Protocol when I own the interface, not the implementations; ABC when I want shared base behavior."*
**`Any` vs `object`:** Any silences the checker both directions and spreads; object is the honest top type — narrow before use.
**Boundary rule** 🗣: *"pydantic at the edges where data is untrusted; frozen slotted dataclasses inside. Validate exactly once, at the edge."* `frozen=True` → value objects + hashable; `slots=True` → the Week-2 memory win.
Accept `Sequence`/`Mapping`, return concrete. `@cache` needs hashable args, watch unbounded memory. `ParamSpec` = typed decorators.
**Version headlines** 🗣: 3.10 match/case + `X|Y` · 3.11 **10–60% faster** (specializing interpreter) + ExceptionGroup/TaskGroup · 3.12 PEP 695 generics (`def first[T](xs: list[T]) -> T`) · 3.13 free-threaded build + JIT (both experimental) + new REPL · 3.14 free-threading supported, subinterpreters in stdlib, deferred annotations by default, Linux default → forkserver · **3.15 (Oct 2026)** `lazy import`, `frozendict`, UTF-8 default encoding, built-in sampling profiler (Tachyon).
*Through-line: "3.11→3.15 is Python systematically attacking the speed and GIL criticisms — specializing interpreter, then JIT, then free-threading — while typing matures into the default."*
**match/case:** destructuring + binding + guards, not a switch — `case {"type": "payment", "amount": int(a)} if a > 0:` — great for event dispatch.

---

# PART 4 — System Design + Staff Signals

### The 40-minute skeleton 🗣 (use it even for "quick" questions)
**Requirements 5'** (3–4 features + the numbers: users, RPS, read:write, latency, consistency) → **Estimate 3'** → **API + data model 5'** → **High-level 10'** (narrate ONE request end-to-end) → **Deep dives 12'** (let them steer; 2–3 hard parts with trade-offs) → **Wrap 5'** (bottleneck, SPOFs, what you'd monitor).
Anti-patterns that fail people: boxes before requirements · product names before problems · silence · designing for 100× stated scale · never committing.
The three recurring phrases: *"let me check the requirement before choosing"* · *"the trade-off here is"* · *"I'll start simple and show where it breaks."*

### Estimation card
1M req/day ≈ **12 RPS** · 100M/day ≈ 1,200 RPS · peak ×2–5. 1 KB × 1M = 1 GB · × 1B = 1 TB.
**Latency ladder:** RAM 100 ns · SSD 100 μs · same-DC 0.5 ms · cross-region 80–150 ms. **RAM ≈ 1000× SSD (why caching works) · same-DC ≈ 150–300× cross-region (why locality matters).**
Ballparks: Postgres low-thousands TPS · Redis ~100k ops/s · Python app server ~hundreds RPS/instance (GIL → scale horizontally — connect it to Week 2).
🗣 Worked cadence: *"10M DAU × 10 reads ≈ 1,200 read RPS, ×3 peak ≈ 4k; 1 KB writes → ~36 TB/yr raw, ×3 replicated ≈ 100 TB; 10:1 read-heavy → cache-first, ~20 GB covers the hot set."*

### Decision one-liners 🗣

| Question | Committed answer |
|---|---|
| SQL or NoSQL? | "Postgres until an access pattern breaks it; transactional core stays relational." |
| Microservices? | "Monolith first; split on team-scale or independent-deploy pressure, along domain boundaries, not tech enthusiasm." |
| Sync or async? | "User-facing reads sync; side effects that tolerate 100 ms go through a queue — retries and smoothing for free." |
| Push or pull feeds? | "Fan-out-on-write for normal users, on-read for celebrities — hybrid; both pure versions collapse." |
| Strong or eventual? | "Per-entity: money strong, timelines eventual." |
| Cache everything? | "The read-heavy hot set with a measured hit rate; caching the long tail is complexity without payoff." |
| Second data system? | "Not until the first one demonstrably fails — Postgres FTS before OpenSearch." |
| Build or buy? | "For real workflow needs I'd evaluate Temporal before building" (the sentence itself is the staff signal). |

### "X dies — then what?" (have one sentence per box)
**Cache cluster** → fall through to DB **with a stampede guard** (single-flight lock / stale-while-revalidate / TTL jitter), degrade, warm on recovery. **DB primary** → managed failover, ~30–120 s window, idempotent retries make it invisible; async lag = honest small RPO. **Region** → active-passive with stated RTO/RPO; active-active only if the business pays for conflict resolution. **Read-your-own-writes** → route the author's reads to primary briefly.
**Observability close, unprompted** 🗣: *"I'd watch p99 per endpoint, error rate by class, queue depth and consumer lag — plus one business metric: payments authorized per minute."*

### Drill nuggets (the memorable details from Day 47)
- **URL shortener:** it's a latency problem, not storage (600 GB/decade — say it). **301 caches (kills analytics) vs 302 keeps control** — the trade-off IS the answer. Analytics off the hot path via events.
- **Rate limiter:** token bucket = 2 numbers/key; distributed = Redis; **`INCR`+`EXPIRE` has a race → Lua script**. Redis down: **fail-open vs fail-closed is a business answer, not a technical one** — saying that sentence is the point. 429 + `Retry-After`.
- **Feed:** celebrity breaks write-fanout (10M inserts/post) → hybrid. Redis feed list is a **rebuildable cache, not data loss**. Cursor pagination, never offset.
- **Payment webhooks (yours — flawless):** verify HMAC constant-time → **persist raw + 200 fast, no business work in the handler** (slow handler ⇒ provider retries ⇒ self-inflicted duplicates) → queue → **idempotency key in a unique constraint, same transaction as the side effect** → state machine defends against out-of-order → DLQ with *business* alerting → **daily reconciliation against provider reports** (the sentence that proves production payments experience).
- **IoT telemetry:** 500k / 30 s ≈ **17k msg/s — say the number first**. QoS 1 + retained status + **LWT flags ungraceful disconnects** (detection ≈ 1.5× keepalive). Hot path (Redis dashboards) / cold path (S3 Parquet + Athena) split on purpose. Offline detection is an **absence** problem — LWT + last-seen sweep. Server receive-time for ordering (clock skew), per-device X.509.
- **Job scheduler:** **`SELECT … FOR UPDATE SKIP LOCKED`** — N schedulers share one table, no coordinator. Claimer enqueues; workers execute (visibility timeout = at-least-once ⇒ idempotent executions, exposed as an API-level guarantee choice). Jitter at :00. 1M jobs ≈ hundreds of fires/s — Postgres survives, say so.

### Staff signals 🗣

**The transform — apply it to every story:** *class of problem → artifact that outlived you (ADR / pattern / tool) → other people changed behavior → number.*
*"Idempotent webhooks started as my implementation and became the documented pattern other integrations adopted — that incident class went to zero."*
**Six dimensions:** scope (service→problem space) · time (quarter→years) · influence (mentoring→shifting decisions without authority) · ambiguity (executes→defines) · trade-offs (technical→business) · failure (fixes bug→fixes the system that produced it).
**Influence tools, cost order:** write it down → prototype → data → coalition (pre-socialize with skeptics 1:1) → pick battles / visibly commit.
**Exec rule:** conclusion first, in risk/money/time, one recommendation + one alternative — *"March on the current architecture, or May with the one that halves the AWS bill and unblocks EU; I recommend May, and here's the risk of not."*
**"Tell me about being wrong":** a real technical bet, real cost, then the **system change** ("every major decision now gets an ADR with reversal criteria"). Never a humblebrag, never a mere bug.
**Every technical answer gets one sentence of business context.** Not "I used Kafka" — "refunds racing captures created support tickets, so: Kafka partitioned by payment ID."

---

# PART 5 — Fast Reference + Evidence

**EXPLAIN:** estimated vs actual rows (misestimate = planner made every downstream call on bad data) · **`actual time` is PER LOOP — multiply by `loops`** · `Buffers` for hit vs read · `Rows Removed by Filter` = wrong index columns · fix the *estimate*, not the join type.

**Index `(a,b,c)`:** left-prefix rule. **Equality columns first, range last.** `CREATE INDEX CONCURRENTLY` in production.

**Scaling ladder:** measure → queries/indexes → pooling → vertical → cache → replicas → partition → **shard last**. Autoscaling the app tier can *cause* the DB outage — **PgBouncer/RDS Proxy is a precondition, not an optimisation.**

**Triggers:** BEFORE can modify/cancel; AFTER for audit. Right for invariants that must hold via *every* access path. Wrong for external side effects. `PROCEDURE` vs `FUNCTION` = **transaction control**.

**Docker:** VM virtualises hardware, container virtualises the OS — **namespaces (what you see) + cgroups (what you use)**. Image = template, container = instance + writable layer. Containers resolve each other **by name on a user-defined network**; no `-p` needed. **`USER app` — never root.** Copy `requirements.txt` before code (layer cache). Exec-form CMD or PID 1 is a shell and **SIGTERM never arrives**. Never `ENV` a secret — it's in the image history forever.

**AWS:** SQS = queue (consumed once). SNS = fanout. EventBridge = routing. Kinesis = **replayable stream, ordered per shard**. **SNS→SQS fanout with per-queue DLQs** is the idiom. Roles not access keys. Lambda: idempotent handler (at-least-once!), clients at module level, RDS Proxy. SG = stateful allowlist, instance-level; NACL = stateless, subnet-level.

**Deployment:** blue/green = instant rollback, 2× cost. Canary = limited blast radius, needs metrics. Flags = decouple deploy from release. **All of them need backward compatibility → expand/contract** (add nullable → dual-write → backfill → switch reads → remove).

**CI/CD ladder:** CI = merge triggers tests · Delivery = every green build *deployable*, human presses the button · Deployment = the button is gone.

**Waterfall is right when:** regulated/safety-critical (DO-178C, IEC 62304), fixed-price contracts, hardware-coupled, genuinely stable requirements. *Royce actually argued against the pure sequential model.* Scrum = cadence + predictability; Kanban = flow + WIP limits — your integration-support work is Kanban-shaped, say so.

**Testing:** pyramid (unit many / integration some / E2E few); inverted = hours-long flaky suites that don't localize. Mock the process boundary, fake the repository, don't mock what you own. London = interactions, Detroit = state. **Coverage: branch > line; a coverage KPI produces assertion-free tests (Goodhart). Mutation testing is the honest measure.** Contract tests = cross-service breakage without spinning up both. Time → freezegun/inject the clock · randomness → seed/inject · HTTP → responses/vcr — or a port + fake adapter (hexagonal pays again).

**Resilience:** timeouts → retries with **jitter** (synchronized retry waves re-kill the recovering service) → circuit breaker → bulkhead. **Retries require idempotency.**

**Web frameworks:** Django = batteries + admin (the admin alone justifies it for internal CRUD) · FastAPI = async + pydantic + OpenAPI free · Flask = minimal. WSGI = sync request/response; **ASGI exists because WSGI structurally can't hold 10k idle connections** — gunicorn (WSGI manager) vs uvicorn (ASGI). 4 sync workers × 10 s external call = 0.4 req/s = down: queue the work (202 + status) or go async end-to-end. FastAPI: blocking call inside `async def` freezes **every** request; invisible in tests because a single request never contends. `select_related` = JOIN (to-one) · `prefetch_related` = second query (to-many) · **catch N+1 with `assertNumQueries` in CI** — a performance property turned failing test. `F()` = atomic update in SQL = the lost-update fix.

---

## Protocols (your daily tools — probed hardest)

**MQTT (⚠️ IoT Core IS MQTT).** QoS **0** at-most-once · **1** at-least-once, PUBACK, dupes possible · **2** exactly-once, 4-packet handshake. **Effective QoS = min(publisher, subscriber).** **AWS IoT Core supports 0 and 1 only.** **Use QoS 1 + idempotency key** — QoS 2 protects only the broker hop and costs throughput; it's the same at-least-once + idempotency answer as SQS, webhooks, and gRPC retries — **one principle, four protocols** 🗣. **Retained** = last-known-value for late subscribers. **LWT** = broker publishes on *ungraceful* disconnect; detection ≈ 1.5× keepalive; **combine with retain** so a dashboard that connects later still sees `offline`. Persistent session queues QoS 1 while offline; MQTT 5 session expiry fixes the binary choice.

**WebSockets.** HTTP `Upgrade` → **101**. Masking defends against **cache-poisoning proxies**, not eavesdroppers. **Scaling = pub/sub backplane** (Redis) — two instances can't see each other's sockets. Operational four: presence (TTL heartbeats), reconnect + replay (sequence numbers), backpressure on slow clients, graceful drain on deploy. **Ask first: do I need bidirectional? If not, SSE** — plain HTTP, auto-reconnect with `Last-Event-ID`.

**gRPC.** protobuf + HTTP/2. **Field *numbers* are the contract** — rename freely, never reuse; `reserved`. proto3: unset int32 ≡ 0 — `optional` for presence (matters for money: "0 amount" ≠ "no amount"). Four modes. **Deadline propagation** beats per-hop timeouts. **`DEADLINE_EXCEEDED` ≠ server didn't act** → idempotency. Browsers can't speak it (no trailer access) → gRPC-Web proxy.

**TCP.** Guarantees delivery to the kernel buffer — **not that your app processed it** (payment consequence: TCP success proves nothing about the charge). Byte stream, **no message boundaries** → framing is yours. TIME_WAIT fix = **pooling, not tuning**. `CLOSE_WAIT` piling up = **your code isn't calling `close()`**. HOL blocking: HTTP/1.1 request-level → HTTP/2 TCP-level → HTTP/3/QUIC per-stream recovery.

**HTTP.** **`no-cache` still stores** — `no-store` for secrets. Missing `Vary: Authorization` on a CDN leaks one user's data to another. **ETag + `If-Match` = optimistic concurrency, 412** — the HTTP version of a version column. Safe: GET/HEAD/OPTIONS. Idempotent: + PUT/DELETE. **POST is neither — and a timed-out client can't know if it executed → idempotency keys** (the Bold answer).

**TLS.** Hybrid: asymmetric to establish trust, symmetric (AES-GCM = AEAD: tamper → decrypt fails) for bulk. **Forward secrecy = past traffic safe even if the key leaks later; TLS 1.3 removed static-RSA to guarantee it.** Never roll your own — including your own *composition* of correct primitives.

**Observability.** Monitoring = known failure modes; observability = answering questions you didn't predefine. **Metrics low-cardinality** (user_id in labels = TSDB explosion — traces/logs hold that). **You can't average p99s** — merge histograms. Tail sampling keeps the interesting traces. **Error budget: 1 − SLO; 99.9%/30d = 43 min** 🗣 — converts ship-vs-stability from opinion into arithmetic; 100% is the wrong target (each nine ×10 cost, zero budget = zero deploys). Alert on **symptoms**, page on **burn rate**; alert fatigue is an outage risk.

**Git.** Four objects: blob/tree/commit/tag. **Snapshots, not diffs** → fast checkout, tamper-evident hashes, computed diffs. Branch = a 41-byte pointer file. Rebase = new hashes → **never rebase published history**. `reflog` = local journal, recovers "lost" commits. `bisect run` = ~10 automated runs for 1000 commits. **Actions: OIDC kills stored cloud keys · pin to SHAs (tags move) · `pull_request_target` + fork checkout = secret exfiltration.**

---

## Your three rules

**1. Lead with the trade-off, not the definition.**
**2. Route every abstract question back to your own systems** — Bold payments, Headcount365 middleware, Guane pipelines, the C++ interpreter, the multiprocessing fractal renderer. *You had the evidence last time and didn't spend it.*
**3. "I haven't used X. I've used adjacent Y — here's my understanding, correct me."** That reads senior. Bluffing does not.

---

## Project routing — abstract question → concrete evidence

| Topic | Project | Hook |
|---|---|---|
| GIL / multiprocessing | **Fractales** | `imap` chunksize defaults to **1** → 2.26 s vs 0.034 s, ~66× |
| Optimisation instinct | **Fractales** | Mandelbrot symmetry = free 2×, from the *problem* not the code |
| Framework / DIP / OCP | **PyCellsLib** | 5 ABCs; concrete automata in a **separate repo** = the boundary is real |
| Race condition / MVCC | **PyCellsLib** | Simultaneous update; `flip()` swaps roles not contents, O(1) |
| Pipelines / observability | **Comics Translator** | 5 fallible stages compound; dumped every intermediate |
| Ports & adapters | **Comics Translator** | **Your own TODO describes it** before you knew the name |
| Inheritance / LSP | **AlgebraicObject** | Subtypes *add* guarantees; `has_unit` O(n²) → O(1) |
| Caching | **AlgebraicObject** | Immutability is what makes it sound |
| Internals | **Turing Machine (C++)** | Lexer→parser→AST→eval; why CPython bytecode is intuitive |
| Graphs / DAGs | **Guane PySpark** | "Spark's execution plan IS a topological sort — same algorithm as Airflow and pip" |
| Wrong choice, owned | **Fractales** | *"NumPy would have beaten multiprocessing. It taught me the constraint."* |

| Question type | Your material |
|---|---|
| Isolation / concurrency / lost update | Payment auth, void, reversion state transitions at Bold |
| Idempotency / exactly-once | Webhook processing at Bold; vendor middleware at Headcount365 — **"I can't stop duplicates arriving; I make them harmless"** |
| CAP / consistency trade-off | Auth path CP, webhook path AP — same system, opposite choices |
| Hexagonal / DDD / testability | The technical-debt refactoring you led at Bold + **the refactoring repo** |
| Anticorruption Layer | Vendor-agnostic middleware, Headcount365 |
| Aggregates / invariants | Payment auth/capture/void state machine |
| Security in practice | Constant-time webhook signatures, PCI scope minimization by tokenizing at the edge, scrubbed logs |
| ADRs / decision-making | The two ADRs you wrote on Day 34 |
| GIL / multiprocessing | Fractal renderer — chunking vs load balance vs IPC cost |
| asyncio / sync boundary | FastAPI + Celery + RabbitMQ at Guane |
| Incidents / on-call | Bi-weekly support cycle, hotfixes on a live payment system |
| Mentoring / influence | Python Studio, Team International; review culture as the freelance lead |
| Low-level / systems depth | C++ interpreter; physics/HPC background, CUDA coursework |
| Staff scope | Idempotency pattern adopted across integrations; hexagonal middleware as a business bet on vendor onboarding speed |

---

## Before you walk in

- Reread `MY_STORIES.md`. Every story needs **one number**.
- Have five questions for them (one should be about the team's biggest problem space — it's a staff signal).
- If asked something you don't know: **say so, then reason.** Do not bluff — they will find the edge in two follow-ups regardless, and how you handle it *is* the test.
- Slow down. The B2 English grade is partly pace — you have the vocabulary, and rushing costs you clarity.
- In the coding round: **restate → edge cases → complexity → code → self-test.** Narrate. Silence is the only way to fail a problem you can solve.
- **You already passed once.** This round is about converting a pass into a strong one, not about survival. Answer like someone who belongs in the role.
