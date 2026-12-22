# Cheat Sheet — The Final Review (5-hour edition)

> Condensed. No new material: every line is the short version of something you've already studied, and the arrow (→) names the section that explains it. Read it **out loud** where marked 🗣. If a line surprises you, that's a signal: open the section behind the arrow, don't just reread the line.

## How to spend the 5 hours

| Hour | Part | What you do |
|---|---|---|
| 1 | **Part 1** — The five bankers + your CV's architecture claims | Read aloud. These were asked before and will be asked again, so you may not hesitate. |
| 2 | **Part 2** — Algorithms | Read the tables, then **close this file and code 3 Tier-1 drills from memory** (two-sum, `bisect_left`, BFS level-order). |
| 3 | **Part 3** — Security, auth & modern Python | Read aloud. Do the OWASP 60-second sweep twice. |
| 4 | **Part 4** — System design + staff signals | Read, then **speak one full design aloud in 10 minutes**. Take the webhook processor: it's your home turf. |
| 5 | **Part 5** — Fast reference + evidence routing + stories | Read through, reread `MY_STORIES.md` (your private file of prepared stories), prepare your five questions, **then stop.** The last 30 minutes are for eating and breathing, not cramming. |

---

# PART 1 — The five they will almost certainly ask

### 1. ACID 🗣

The four guarantees of a database transaction. → `week1_databases/01_acid_and_isolation.md` §2

- **Atomicity:** all or nothing. PostgreSQL marks the transaction as aborted and everybody ignores its row versions, so a rollback costs the same for one row or a million.
- **Consistency:** the constraints you *declared* hold after every commit. Rules you didn't declare are the application's job, which is why C is arguably not the database's property.
- **Isolation:** how much concurrent transactions may see of each other. It's a scale with a price, not a yes/no.
- **Durability:** the WAL (write-ahead log, the journal of all changes) is flushed to disk before `COMMIT` returns. Surviving the loss of the whole *machine* also needs synchronous replication.

**The levels in PostgreSQL.** → same file, §4

| Level | What it does | What can still go wrong |
|---|---|---|
| **Read Committed** (default) | A new snapshot for each *statement* | Two identical SELECTs can disagree; read-compute-write in the application loses updates |
| **Repeatable Read** | One snapshot for the whole *transaction*. It prevents phantoms too, which the SQL standard doesn't require | **Write skew:** two transactions check the same rule, change *different* rows, and together break it |
| **Serializable** | Detects dangerous read-write dependencies and aborts one transaction (SSI, serializable snapshot isolation) | Nothing, but you pay with aborts |

Above Read Committed, **the application must retry the whole transaction on SQLSTATE 40001** (serialization failure). It's an expected answer, not a bug. → same file, §5.5

### 2. CAP 🗣

- **"Pick two of three" is misleading.** Networks fail whether you like it or not. So P (partition tolerance) isn't optional, and the choice is C or A *during* a partition. → `week1_databases/02_cap_and_distributed.md` §2
- **C in CAP = linearizability:** every read sees the latest confirmed write, as if there were one copy. **C in ACID = constraints hold.** Same letter, different things. → §1.3 there
- **A** = every healthy node gives a real answer, not an error. It says nothing about speed. → §1.4 there
- **CP examples:** etcd, ZooKeeper, Spanner: the side without a majority refuses. **AP examples:** Cassandra with low consistency levels, the original *Dynamo*, DynamoDB **global tables** in their default mode. ⚠️ Don't say "DynamoDB is AP": inside one region a write needs a majority of the copies, and you can ask for a strongly consistent read. → §3.2 there
- **PACELC:** if there is a **P**artition, choose **A** or **C**; **E**lse, choose **L**atency or **C**onsistency. The second half is the trade-off you make every day. PostgreSQL with asynchronous replicas is usually labelled **PC/EL**: one writer, so no conflicting data, but replicas answer fast with possibly old data. → §4.3 there

### 3. GIL 🗣

- **What:** a lock in CPython; only one thread executes Python bytecode at a time. **Why:** updating an object's reference count isn't atomic, and one lock for everything was the cheap protection. → `week2_python/01_gil_threading_multiprocessing.md` §2
- **When it's released:** around blocking I/O; by C extensions that choose to, such as NumPy on large arrays; and when another thread has waited 5 ms and asks for it. So **threads for I/O, processes for CPU work.** → §2.4 there
- **It does not make `counter += 1` safe.** That's read, add, write: several bytecodes. The simple test often passes, because CPython switches threads only at loop jumps, function starts and calls. That's luck, not a guarantee. → §5.2 there
- **Versions:** 3.13 experimental free-threaded build → 3.14 officially supported (PEP 779) → 3.15 still a separate, opt-in build, now with a stable binary interface for extensions. → §3.5 there
- **3.14 also changed how `multiprocessing` starts processes on Linux, from `fork` to `forkserver`.** `fork` copies a process but only one of its threads, so a lock held by another thread stays locked for ever in the child. → §6.3–6.4 there

### 4. Pub/Sub 🗣

- **Pub/Sub:** publishers → topic → **every subscription gets a copy**. **Queue:** consumers share the work, one of them gets each message. → `week4_architecture/02_pubsub_messaging.md` §1.4
- **Three decouplings:** *space* (nobody knows the other's address), *time* (they needn't run at the same moment), *synchronisation* (the publisher doesn't wait). → §1.3 there
- **Against Observer:** Observer is direct method calls inside one process, and the subject holds references to its observers. Pub/Sub has **a broker** in between. → §1.6 there
- **At-least-once delivery + idempotent consumer = exactly-once *effect*.** Exactly-once *delivery* across a network can't be promised, because the acknowledgement can be lost too. → §2.4 there
- **Outbox:** the state change and the event are written in *one local transaction*; a relay publishes afterwards. It solves the **dual write**: a crash between "save" and "publish" loses one of them. → §3.2 there
- **Order** exists only per key (Kafka partition key, SQS FIFO message group). Choose the key that carries the rule: per payment yes, across payments no. → §2.5 there
- **DLQ** (dead-letter queue): after N failures the message is parked. That keeps it and lets the others pass. A **poison message** fails every time; the attempt limit plus the DLQ contain it. On a payment queue, a message in the DLQ is a *business* alert. → §3.1 there

### 5. IaC 🗣

- **Be honest, then show the trajectory:** *"It's the area where I've had the least hands-on ownership, and I've worked on it deliberately. My real experience is AWS-native: serverless deployments through ____ (SAM, which is CloudFormation underneath?). In labs I've worked through Terraform: remote state with locking, drift, import and the `count` against `for_each` trap. I know why teams split state by blast radius and run `plan` in CI: the diff is then in the pull request."* ⚠️ Say only the parts that are true on the day; the Terraform part needs Labs 1 to 6. → `week3_infra/03_iac.md` §4
- **State** maps each resource in the code to its real cloud ID. Keep it **remote** (shared), **locked** (`use_lockfile`; the DynamoDB lock table is deprecated) and **encrypted**, because it contains secrets in plain text. → §2.5 there
- **`for_each`, not `count`,** for named things. `count` numbers them, so removing one from the middle renumbers the rest, and Terraform destroys and recreates everything after it. → §2.8 there
- **Blast radius** = how much one mistake can destroy. Small separate states keep it small.

---

## The architecture answers (your CV claims these — they *will* be probed)

### Aggregate 🗣

- **A consistency boundary:** a cluster of objects with one root as the only entry point. The root enforces the invariants, the rules that must be true at every commit. → `week5_architecture/02_ddd_tactical.md` §2
- **One transaction changes one aggregate.** Inside: atomic and immediately consistent. Between aggregates: eventually consistent, through domain events.
- *Payment:* captures never exceed the authorization, and a void is legal only before capture. **The merchant's daily total is deliberately a different aggregate.** In the same transaction, every payment of a merchant would wait for one row.
- **Two mistakes:** too large (you load a megabyte to change a flag), and object references across boundaries instead of IDs.

### Bounded Context 🗣

- **The area in which one model holds and each word has one meaning.** There is no universal "Customer". → `week5_architecture/01_ddd_strategic.md` §3
- *"Transaction" is a state machine for authorization, an unchangeable double-entry record for the ledger, and a row in a table for analytics. Three models.*
- **A bounded context is a natural service boundary; a technical layer isn't.** Split by layer and you get a distributed monolith. Its three signs: services deployed together, shared tables, long synchronous chains. → `tooling/09_monolith_microservices.md` §2.4

### Ports & Adapters 🗣

- **Port** = an interface that the application owns. **Adapter** = the code that connects a port to a technology. → `week5_architecture/03_hexagonal_clean_onion.md` §2
- **Driving** (primary) adapters call the application: HTTP, a command line, a message consumer. **Driven** (secondary) adapters are called by it: database, broker, external API, clock.
- **The asymmetry:** the application *implements* its driving ports and only *defines* its driven ports; adapters implement those.
- **Port interfaces live with the domain, not in `infrastructure/`.** Otherwise the core still imports from the outside: you've added a layer and inverted nothing. → §3.4 there
- *Cockburn drew a hexagon to say "many equal sides": the database isn't "the bottom", it's one adapter like the user interface.* → §2.3 there

### Hexagonal vs Clean vs Onion

- **"Same idea, different emphasis, and I'd say that directly."** In all three, dependencies in the code point inward. → `week5_architecture/03_hexagonal_clean_onion.md` §4
- Hexagonal gives the best vocabulary (port, adapter). Onion draws explicit rings. Clean states the dependency rule most clearly and adds "screaming architecture": the folder names show the business, not the framework.
- **Checkable:** a contract for `import-linter` (a tool that fails the build on forbidden imports). *"Architecture that isn't enforced decays."* → `week5_architecture/06_architecture_practices.md` §4

### ACL (Anticorruption Layer) 🗣

- **A translation layer that protects your model from a foreign one.** ← the vendor-agnostic middleware at Headcount365 is this pattern. → `week5_architecture/01_ddd_strategic.md` §5.6
- *"Without it, every vendor's quirks leak in, like a `status` field that means four things. Only the adapter knows that a vendor exists. A new vendor is a new adapter, and a breaking change at a vendor stays in one place."*
- **Leak test:** `if vendor == "workday"` in a domain service means that it has leaked.

### SOLID, one line each

→ all five with refactorings: `week5_architecture/04_solid_deep.md`

- **S**ingle responsibility: one *group of people* that asks for changes, not "does one thing".
- **O**pen/closed: new behaviour by adding code. In Python, a dictionary of handlers plus a Protocol.
- **L**iskov substitution: a subtype asks for no more, promises no less, and raises no new kinds of errors. The sign of a violation is `isinstance` in the calling code.
- **I**nterface segregation: small interfaces. A method that raises `NotImplementedError` shows that one is too big.
- **D**ependency inversion: depend on abstractions **that the high-level module owns.**
- **Each can be overdone.** Too much S: one change touches ten files (*shotgun surgery*). Too much O: extension points nobody uses. **Rule of three:** abstract at the third case, not the first.

### Redundant-in-Python patterns

- Singleton = a module. Strategy = a function parameter. Iterator = the language itself. Visitor = `functools.singledispatch` or `match`. Prototype = `copy.deepcopy`. Command = a closure or `functools.partial`. The Decorator pattern still exists as an object wrapper; `@` syntax is a related but different thing. → `week5_architecture/05_design_patterns.md` §1–3
- **Four wrappers by intent:** Adapter *converts* an interface, Facade *simplifies* several, Proxy *controls access* to the same one, Decorator *adds behaviour* to the same one. → §2.5 there

### The cost — always volunteer it

*"Mapping code and indirection on every change. For CRUD it isn't worth it: Django with its own models ships faster. It pays when the rules are complicated enough to test without infrastructure, or when an API and a worker need the same use case."* → `week5_architecture/03_hexagonal_clean_onion.md` §6

### Your proof

**The refactoring repository: 18 tests, the business invariants, a few hundredths of a second, no I/O, no mock library.** Run it before the interview and say the time that you saw. → `week5_architecture/07_refactoring_project.md` §6

---

# PART 2 — Algorithms (the round every other company runs)

### Recognition table — this must be *instant* 🗣

*n* is the input size, V and E are the numbers of nodes and edges.

| You hear | Pattern | Complexity | Explained in |
|---|---|---|---|
| pair in a **sorted** array | two pointers that move towards each other | O(n) | `week6_algorithms/01_complexity_arrays_strings.md` §2 |
| longest/shortest **contiguous** part | sliding window | O(n) | same, §3 |
| count subarrays with sum k (negatives allowed) | **prefix sums + hash map**; a window breaks with negatives | O(n) | same, §6.2 |
| "min X such that a condition holds", and it stays true for larger X | **binary search on the answer** | O(n log range) | same, §5.3 |
| "seen before?", count, group by | dict, set, `Counter` | O(n) | `week6_algorithms/02_hashmaps_heaps_stacks.md` §1 |
| top K, Kth largest, K closest | **min-heap of size K** | O(n log K) | same, §2.4 |
| next greater element, days until warmer | **monotonic stack** | O(n) amortized | same, §3.3 |
| matching brackets, undo, nesting | stack | O(n) | same, §3.2 |
| max/min of each window of size k | monotonic deque | O(n) | same, §4.3 |
| fewest steps, every step costs the same | **BFS with a deque** | O(V+E) | `week6_algorithms/04_graphs.md` §2 |
| spreads from many points at once | BFS with all sources in the queue at the start | O(V+E) | same, §2.7 |
| islands, connected regions in a grid | flood fill: **a grid is a graph** | O(cells) | same, §2.6 |
| prerequisites, build order, "can it be ordered?" | **Kahn's topological sort** | O(V+E) | same, §3 |
| cheapest path, weights not negative | Dijkstra + heap | O((V+E) log V) | same, §4 |
| word ladder, state transformation | **BFS over states**; neighbours are computed | states + transitions | same, §5.3 |
| all permutations, subsets, combinations | backtracking; the output itself is this large, so say it | O(2ⁿ) or O(n!) × n to copy | `week6_algorithms/05_recursion_dp_greedy.md` §2 |
| best value or number of ways, choices influence each other | **DP** (dynamic programming) | number of states × work per state | same, §3 |

### Complexity anchors + Python cost traps

- **From the input size to the budget:** n ≤ 20 → exponential is fine · n ≤ 3,000 → O(n²) · n ≤ 10⁶ → O(n log n) · n ≥ 10⁸ → O(n) or O(log n). → `week6_algorithms/01_complexity_arrays_strings.md` §1.6
- **Hidden loops in Python** → §1.7 there: `x in some_list` is O(n), so inside a loop it becomes O(n²) · `list.pop(0)` is O(n), so use `deque.popleft()` or your BFS becomes O(V²) · string `+=` in a loop can be O(n²), so use `"".join` · a slice `xs[a:b]` **copies**.
- `heapify` is O(n), not O(n log n). `append` is **amortized** O(1): a rare expensive copy is spread over the many cheap appends before it. → §1.5 there

### The six templates (write these cold)

Each block is a complete function; run them once, then write them without looking.

```python
def bisect_left(xs: list[int], target: int) -> int:
    lo, hi = 0, len(xs)                  # half-open [lo, hi)
    while lo < hi:
        mid = (lo + hi) // 2
        if xs[mid] < target:
            lo = mid + 1                 # everything left of lo is < target
        else:
            hi = mid                     # everything from hi on is >= target
    return lo                            # first position with xs[i] >= target
```

```python
def longest_without_repeat(s: str) -> int:
    last_seen: dict[str, int] = {}
    left = best = 0
    for right, ch in enumerate(s):
        if last_seen.get(ch, -1) >= left:     # the repeat is inside the window
            left = last_seen[ch] + 1
        last_seen[ch] = right
        best = max(best, right - left + 1)
    return best
```

🗣 *"The window is always the largest valid one that ends at `right`. Both edges only move forward, so each element enters and leaves at most once: O(n)."* → `week6_algorithms/01_complexity_arrays_strings.md` §3.4

```python
from collections import deque


def bfs_levels(graph: dict[int, list[int]], start: int) -> list[list[int]]:
    queue, seen, levels = deque([start]), {start}, []
    while queue:
        level: list[int] = []
        for _ in range(len(queue)):      # len() is read once: exactly this level
            node = queue.popleft()
            level.append(node)
            for nb in graph[node]:
                if nb not in seen:
                    seen.add(nb)         # mark when you ENQUEUE, not when you pop
                    queue.append(nb)
        levels.append(level)
    return levels
```

```python
from collections import deque


def topological_order(n: int, edges: list[tuple[int, int]]) -> list[int]:
    graph: list[list[int]] = [[] for _ in range(n)]
    indegree = [0] * n                   # how many prerequisites are still open
    for before, after in edges:
        graph[before].append(after)
        indegree[after] += 1
    queue = deque(i for i in range(n) if indegree[i] == 0)
    order: list[int] = []
    while queue:
        node = queue.popleft()
        order.append(node)
        for nb in graph[node]:
            indegree[nb] -= 1
            if indegree[nb] == 0:
                queue.append(nb)
    return order if len(order) == n else []   # too short: a cycle, nobody in it reached 0
```

```python
import heapq


def dijkstra(graph: dict[str, list[tuple[str, int]]], start: str) -> dict[str, int]:
    dist = {start: 0}
    heap = [(0, start)]
    while heap:
        d, node = heapq.heappop(heap)
        if d > dist[node]:
            continue                     # an old entry; heapq can't update, so we skip
        for nb, weight in graph[node]:
            if d + weight < dist.get(nb, float("inf")):
                dist[nb] = d + weight
                heapq.heappush(heap, (d + weight, nb))
    return dist
```

🗣 *"When a node is popped for the first time, its distance is final, because every other route is already longer and weights can't make it shorter. Negative weights break that argument, and then I need Bellman-Ford."* → `week6_algorithms/04_graphs.md` §4.3

```python
def rob(values: list[int]) -> int:       # best sum without two neighbours
    take = skip = 0                      # best so far, with / without the last house
    for v in values:
        take, skip = skip + v, max(take, skip)
    return max(take, skip)
```

- **DP checklist:** 1 state in one exact sentence · 2 transition · 3 base cases · 4 order · 5 where the answer is. → `week6_algorithms/05_recursion_dp_greedy.md` §3.2
- **"Among the first i" or "ending exactly at i"?** The longest increasing subsequence *needs* "ending at i", because the next choice depends on the last value. If the transition is hard to write, **change the state, not the transition.** → §3.5 there
- **Backtracking knobs:** recurse with `i + 1` for subsets and combinations, with `i` if reuse is allowed, with a `used` list for permutations. Two bugs that end interviews: `out.append(path)` instead of `path[:]` (all results are the same list), and a forgotten `pop()`. → §2.3 there

### Speeches that score

- **Top K** 🗣 *"A min-heap of size K: each new element competes with the weakest of the current top K. O(n log K) time, O(K) memory, and it works on a stream, so the top 10 of a 100 GB log is the same code once I have the counts."* → `week6_algorithms/02_hashmaps_heaps_stacks.md` §2.4
- **LRU cache** 🗣 *"A dict finds the entry in O(1), and a doubly linked list keeps the order, so moving and evicting are O(1). A singly linked list fails, because unlinking needs the previous node. I'd write it with `OrderedDict` (`move_to_end`, `popitem(last=False)`) and can build the list by hand if you want. For threads, one lock around both methods. For a TTL (time to live), I store the expiry time and drop old entries on reading. In real code, `functools.lru_cache`."* → `week6_algorithms/03_linkedlists_trees.md` §2
- **"Too slow"** 🗣 *"Then there's a better class. My checklist: a hash map to remove an inner loop; if it's sorted, two pointers or binary search; if it's contiguous, a window or prefix sums; repeated subproblems, memoize; only K needed, a heap; 'smallest X such that', binary search on the answer."* → `week6_algorithms/06_python_idioms_drills.md` §5.2
- **Unknown problem** 🗣 Restate it → let the input size give the budget → name the pattern → say the brute force first, then improve → test the edges aloud: empty, one element, duplicates, limits. → `week6_algorithms/01_complexity_arrays_strings.md` §9
- **Sorting facts:** Timsort is stable (equal elements keep their order), O(n log n), and O(n) on nearly sorted input. `key=` runs once per element. `sorted()` returns a new list; `list.sort()` changes the list and **returns `None`**. Several criteria: a tuple as key, minus for descending numbers. Faster than n log n only without comparisons (counting sort for small integers). One Kth smallest: **quickselect**, O(n) on average. → `week6_algorithms/06_python_idioms_drills.md` §1, §3

---

# PART 3 — Security, Auth & Modern Python

### OWASP Top 10:2025 — the 60-second sweep 🗣 (do it twice)

Name plus one example each. → `week7_security_design/01_owasp_web_security.md` §1

| # | Category | One example |
|---|---|---|
| A01 | **Broken Access Control** | The endpoint checks the login but not whether payment 123 is *yours* (IDOR, insecure direct object reference; in APIs also called BOLA). SSRF (see below) belongs here now |
| A02 | **Security Misconfiguration** | `DEBUG=True` in production; a public bucket; CORS that copies any `Origin` into the answer and allows credentials |
| A03 | **Software Supply Chain Failures** | Unpinned or misspelled packages; CI actions used by a movable tag |
| A04 | **Cryptographic Failures** | Passwords stored as a fast hash; secrets in Git; `verify=False` |
| A05 | **Injection** | SQL built with an f-string; `shell=True`; unescaped HTML (XSS) |
| A06 | **Insecure Design** | No limit on attempts for a one-time code: the code is fine, the plan forgot the attacker |
| A07 | **Authentication Failures** | No rate limit on login, no second factor |
| A08 | **Software or Data Integrity Failures** | `pickle.loads` on untrusted bytes; webhooks accepted without a signature |
| A09 | **Security Logging & Alerting Failures** | No audit trail, nobody alerted, or tokens *in* the logs |
| A10 | **Mishandling of Exceptional Conditions** | An error handler that grants access (*failing open*); stack traces shown to users |

*Changed from 2021: SSRF went into A01, Misconfiguration rose to second place, Supply Chain (A03) and Exceptional Conditions (A10) are the new names.*

### Injection 🗣

- *"The weakness is joining strings across a trust boundary: data becomes code. With bound parameters, the template and the values travel **separately**, so the value is never read as SQL. That's stronger than escaping, which must know every special case."* → `week7_security_design/01_owasp_web_security.md` §2.3
- An ORM (object-relational mapper) binds values for you **until** you use `.raw()`, `.extra()` or `text(f"…")`. → §2.4 there
- **Table and column names can't be parameters.** For a sortable list, check the column against an allow-list. → §2.5 there
- Second layer: the application's database user has only the rights it needs, so it can't `DROP` anything.
- Commands: a list of arguments, never `shell=True` with user text. `pickle.loads` on untrusted bytes **runs code by design**; use JSON plus a pydantic schema. → §2.6–2.7 there

### XSS vs CSRF — the contrast sentence 🗣

- XSS = cross-site scripting, CSRF = cross-site request forgery. *"XSS exploits the **user's trust in the site**: a foreign script runs in my page. The defence is output encoding, which templates do automatically until someone writes `mark_safe`, plus a Content Security Policy and `HttpOnly` cookies. CSRF exploits the **site's trust in the browser**: another page triggers a request, and the browser attaches the cookie. The defence is to prove that the request came from my page: `SameSite` cookies, CSRF tokens, a check of the `Origin` header."* → `week7_security_design/01_owasp_web_security.md` §3
- An API that takes its token from the `Authorization` header is largely immune to CSRF, because browsers attach nothing by themselves. → §3.4 there

### SSRF (you build webhook senders — this is yours)

- **Server-side request forgery:** a user chooses a URL, and *your server* fetches it from inside your network. The classic target is `169.254.169.254`, the cloud metadata address, which hands out the machine's temporary credentials. → `week7_security_design/01_owasp_web_security.md` §4.1
- **Defence, in order:** an allow-list of destinations if possible · otherwise resolve the name, check *every* IP address, and connect to exactly that address · refuse redirects · limit time and size · egress rules in the firewall · **IMDSv2** (a metadata service that requires a session token) and a role with few rights.

### Python security checklist (ten, rapid-fire)

→ each with a check and a fix: `week7_security_design/01_owasp_web_security.md` §5

| Don't | Because | Do |
|---|---|---|
| `pickle`, `yaml.load`, `eval` on foreign input | runs the sender's code | JSON + schema, `yaml.safe_load` |
| `shell=True` with user text | the shell interprets it | a list of arguments |
| `assert` for validation | `python -O` removes it | `if …: raise …` |
| `==` on secrets | the time reveals the matching prefix | `hmac.compare_digest` |
| `random` for tokens | predictable | `secrets` |
| SHA-256 for passwords | billions of guesses per second | **Argon2id**: slow, salted, memory-hard |
| extract foreign archives blindly | files land outside the folder | `tarfile` with `filter="data"` |
| log whole requests | tokens end up in the logs | named fields and redaction |
| `DEBUG=True` in production | shows code and settings | a generic error with an error ID |
| follow `next=` to any URL | your domain sends users to a phishing page | relative paths only; refuse `//host`, backslashes and control characters |

*Salt:* a random value per user, so equal passwords get different hashes. *Pepper:* one secret for all, kept outside the database. → `week7_security_design/02_authn_authz.md` §2.2

### Sessions vs JWT — the verdict 🗣

- *"For a single web app: **sessions**. I can revoke them at once, they're simple, and Redis-backed sessions scale. For several services: **JWT**, because each service can verify it without a shared store. In practice: an access token that lives 5–15 minutes, plus a refresh token that the server can revoke and that changes on each use. If something leaks, access ends within minutes. For an instant stop, a small deny-list at the gateway."* → `week7_security_design/02_authn_authz.md` §3.5–3.8
- A **JWT** (JSON Web Token) is a signed text that carries the user's ID, rights and expiry time. **JWT mistakes** → §3.4 there: accepting `alg: none` · letting the token choose the algorithm, so that a public RSA key is used as an HMAC secret (fix the list: `algorithms=["RS256"]`) · not checking `exp`, `iss`, `aud` · tokens in `localStorage`, where any injected script reads them · secrets in the payload, because **base64 is encoding, not encryption**.
- **401** = I don't know who you are. **403** = I know, and you may not. **404** instead of 403 hides that the object exists. → §1 there

### OAuth2 + PKCE — the one question 🗣

- *"Why a code first, and not the token in the redirect? Because URLs leak: browser history, logs, referrer headers. The code alone is useless. My app exchanges it over a direct TLS connection and must show the PKCE verifier, a one-time secret whose hash it sent at the start. `state` protects the callback against CSRF."* → `week7_security_design/02_authn_authz.md` §4.2–4.3
- **PKCE** protects a stolen code, first for apps that can't keep a client secret. Today it's recommended for all clients.
- **OAuth 2.0** delegates *access*. **OIDC** adds *identity*: a signed ID token that says who logged in ("Sign in with Google"). **Client credentials** = no user, one service calls another. → §4.4–4.5 there

### AuthZ

- **RBAC:** rights come from roles; the default, and easy to audit. **ABAC:** rules over attributes ("may void below 100 francs in their own shop"). **ReBAC:** rights come from relations, as in shared documents. → `week7_security_design/02_authn_authz.md` §5
- **IDOR is so common because it's something *missing*:** no test fails when a check was forgotten. Fix it in the **data layer**: every query carries the tenant (the customer organisation) or owner, so a forgotten check returns nothing. That's *failing closed*. → §5.4 there
- If it's true for your system, say: "every query was scoped by tenant in the ORM layer, so authorization was enforced once and not per endpoint." The CV doesn't mention it, so check your memory first.

### Secrets & IAM — the five sentences 🗣

→ `week7_security_design/03_secrets_crypto_cloud.md` §3.3

1. People get single sign-on with a second factor; programs get **roles**; nobody gets long-lived keys.
2. Roles beat keys: short-lived, rotated automatically, never stored. Examples: EC2 instance profile, Lambda execution role, **GitHub Actions with OIDC**.
3. Everything is denied by default, and an explicit deny beats any allow.
4. Access from another account needs both sides to agree: the caller's policy *and* the resource policy, or the role's trust policy.
5. CloudTrail is the log of API calls, and a security review starts there.

- **A secret was committed: rotate it FIRST.** Bots and forks already have it, so deleting the commit doesn't help. Then check whether it was used, clean up, add a scanner (`gitleaks`) to CI, and move the value to a secrets manager. → §2.5 there
- **Envelope encryption:** a *data key* encrypts the data, and a master key that never leaves the KMS (key management service) encrypts the data key. Access control, audit and the off switch are in one place. → §2.2 there
- **"Encrypted at rest" against what?** Disk: a stolen disk. Field: a leaked database dump. Client-side: your own servers. → §1.7 there
- **The line that connects it** 🗣 *"The direction is away from long-lived static secrets, towards short-lived credentials bound to an identity: access tokens, IAM roles, OIDC in CI. One principle on three levels."*

### Typing & Modern Python (senior probes)

- **Protocol vs ABC** 🗣 *"A Protocol is structural: any class with the right methods fits, without importing my interface. That's the port in hexagonal architecture. An abstract base class is nominal: you inherit from it, you can share code, and Python refuses to create an incomplete object. Protocol when I own the interface but not the implementations, ABC when I want shared behaviour."* → `python_typing_modern_features.md` §2
- **`Any` vs `object`:** `Any` switches the checker off in both directions, and that spreads. `object` accepts everything too, but you must check the type before you use it. → §3.8 there
- **Boundary rule** 🗣 *"pydantic at the edges, where data is untrusted; frozen dataclasses with slots inside. Validate exactly once, at the edge."* `frozen=True` gives immutable, hashable value objects; `slots=True` saves memory. → §4.5 there
- **Signatures:** accept `Sequence` or `Mapping`, return `list` or `dict`. → §2.5 there. `ParamSpec` lets a decorator keep the signature of the function it wraps. → §3.7 there
- `functools.cache` needs hashable arguments and never forgets, so on a long-running service use `lru_cache(maxsize=…)`. → `week2_python/03_decorators_exceptions.md` §3.5
- **match/case** takes data apart and binds names; it isn't a `switch`. `case {"type": "payment", "amount": int(a)} if a > 0:` checks the shape, the type and a condition. ⚠️ A bare name in a pattern is a new variable, not a constant. → `python_typing_modern_features.md` §5.3

**Version headlines** 🗣 → `python_typing_modern_features.md` §5.1

| Version | Remember |
|---|---|
| 3.10 | `match`/`case`; unions written with a vertical bar instead of `Union` |
| 3.11 | 10–60 % faster (instructions specialise on the types they see), `ExceptionGroup`, `TaskGroup` |
| 3.12 | Short generics: `def first[T](xs: list[T]) -> T` |
| 3.13 | Free-threaded build and JIT compiler, both experimental; a better interactive prompt |
| 3.14 | Free-threading officially supported; subinterpreters in the standard library; annotations evaluated only on demand; `forkserver` on Linux |
| **3.15** (October 2026) | `lazy import`, `frozendict`, UTF-8 as default encoding, a built-in sampling profiler (Tachyon) |

*The thread through it: "From 3.11 to 3.15, Python works on its two old criticisms, speed and the GIL, while typing becomes the normal way to write it."*

---

# PART 4 — System Design + Staff Signals

### The 40-minute skeleton 🗣 (use it even for "quick" questions)

→ `week7_security_design/04_system_design_method.md` §1

| Phase | Minutes | What you produce |
|---|---|---|
| Requirements | 5 | 3–4 features and the numbers: users, requests per second, read:write, latency, consistency; and what must never happen |
| Estimation | 3 | Traffic and storage, each ending in a decision |
| API + data model | 5 | The main calls, the tables, the key |
| High level | 10 | Boxes, and ONE request told from end to end |
| Deep dives | 12 | The 2–3 hard parts with trade-offs; let them steer |
| Wrap | 5 | The bottleneck, the single points of failure, what you'd monitor |

- **What fails people:** drawing before asking · product names before problems · silence · designing for 100× the stated load · never deciding. → §1.8 there
- **Three phrases to reuse:** *"let me check the requirement before I choose"* · *"the trade-off here is"* · *"I'll start simple and show where it breaks."*

### Estimation card

→ `week7_security_design/04_system_design_method.md` §2

- 1M requests/day ≈ **12 per second** · 100M/day ≈ 1,200 · peak = 2–5 × average · 1 KB × 1 million = 1 GB · 1 KB × 1 billion = 1 TB.
- **Latency:** RAM 100 ns · SSD 100 μs · same data centre 0.5 ms · between continents 80–150 ms. RAM is about 1,000× faster than SSD, which is why caches work. The same data centre is 150–300× faster than another region, which is why data should be near its users.
- **One node, roughly:** PostgreSQL thousands of write transactions per second · Redis about 100,000 simple operations · one Python web instance hundreds of requests, so you run several.
- **Little's law:** requests in progress = requests per second × seconds each. 300/s × 0.2 s = 60 at the same time. It sizes every pool. → §2.3 there
- 🗣 *"10 million daily users × 10 reads is about 1,200 reads per second, 3,500 at peak. One write each at 1 KB is 10 GB a day, 3.65 TB a year, about 11 TB with three copies. It's read-heavy, ten to one, so cache first: about 20 GB covers the popular part."*

### Decision one-liners 🗣

→ with "what would change it": `week7_security_design/04_system_design_method.md` §5

| Question | Committed answer |
|---|---|
| SQL or NoSQL? | "Postgres until an access pattern breaks it; the transactional core stays relational." |
| Microservices? | "Monolith first. Split when teams block each other or a part must scale alone, along domain boundaries." |
| Sync or async? | "What the user waits for is sync. A side effect that can wait 100 ms goes through a queue, which gives me retries and smooths peaks." |
| Push or pull feeds? | "Write into followers' feeds for normal users, read at request time for celebrities. Each pure version collapses." |
| Strong or eventual? | "Per kind of data: money strong, timelines eventual." |
| Cache everything? | "Only what is read often, with a measured hit rate. Caching rare items costs complexity and gives nothing." |
| Second data system? | "Not until the first one demonstrably fails: Postgres full-text search before OpenSearch." |
| Build or buy? | "For real workflow needs I'd evaluate Temporal (a workflow engine) before building." |

### "X dies — then what?" (have one sentence per box)

→ `week7_security_design/04_system_design_method.md` §4.2

- **Cache** → read from the database, **with a stampede guard** so that a thousand requests don't recompute the same key: one request computes and the others wait, or serve the old value meanwhile; random expiry times (*jitter*). → `tooling/11_scalability.md` §4.4–4.6
- **Database primary** → the managed service promotes the standby; expect about half a minute to two minutes without writes. Clients retry, and idempotency makes that safe. With asynchronous replication the last moments can be lost: say that RPO (*recovery point objective*, the data you may lose).
- **Region** → active-passive with a stated RTO (*recovery time objective*, how long you may be down) and RPO. Active-active only if the business pays for resolving conflicts.
- **"I saved it and it's gone"** (read-your-own-writes) → send this user's reads to the primary for a few seconds. → `week1_databases/06_scaling.md` §3.4
- **Close with observability, unprompted** 🗣 (p99 = the time that 99 % of requests stay under) *"I'd watch p99 per endpoint, error rate by class, and the age of the oldest queued message, plus one business metric: payments authorized per minute."* → `week7_security_design/04_system_design_method.md` §4.4

### Drill nuggets (the memorable details from Day 47)

Full model answers: `week7_security_design/05_system_design_drills.md`, one section per drill.

- **URL shortener (Drill 1):** 100M new links a month at 500 bytes are 50 GB a month, 600 GB a year, 6 TB in ten years. That's modest, so it's a **latency problem, not a storage problem**. **301** is cached by browsers, so you lose click counts and control; **302** brings every click to you. Naming that trade-off *is* the answer. Clicks are counted through events, never in the redirect.
- **Rate limiter (Drill 2):** a token bucket is two numbers per key. It allows the burst *plus* the refill, so it isn't a hard limit per minute. Several servers need one shared counter, in Redis. `INCR` then `EXPIRE` are two commands; a crash between them leaves a counter that never expires, so use a **Lua script**, which runs as one step. If Redis is down, **fail open or fail closed is a business decision**. Answer 429 with `Retry-After`.
- **Feed (Drill 3):** one post by an account with 10M followers is 10M inserts, hence the hybrid. The feed list in Redis is a **cache you can rebuild**, not data you can lose. Page with a cursor, never with `OFFSET`.
- **Payment webhooks (Drill 4; yours, so flawless):** verify the HMAC signature (a hash that needs the shared secret) in constant time → **store the raw event durably, then answer 200**; no business work before the answer, because a slow handler makes the provider send again → process from the inbox table or a queue → **event ID under a unique constraint, in the same transaction as the effect** → a state machine refuses events that arrive out of order → DLQ with a *business* alert → **daily reconciliation with the provider's report**.
- **IoT telemetry (Drill 5):** 500,000 devices every 30 s ≈ **17,000 messages per second; say the number first**. MQTT QoS 1, a retained status topic, and a **Last Will** that the broker publishes when a device disappears. Live view (Redis) and history (Parquet files in S3, queried with Athena) are separate on purpose. Offline is the *absence* of messages, so also sweep for old `last_seen` values. Order by the time you received it, because device clocks are wrong. One X.509 certificate per device.
- **Job scheduler (Drill 6):** **`SELECT … FOR UPDATE SKIP LOCKED`** lets N schedulers share one table: each skips the rows that another has locked. Move `next_fire_at` in the same transaction. After a full batch, a scheduler claims the next one at once instead of waiting a second. The scheduler only claims; workers execute, at least once, so jobs must be idempotent. Spread the peak at minute :00 with jitter. 1M hourly jobs are about 280 per second: PostgreSQL handles that, and you should say so.
- **Payment core (Drill 7):** **a timeout isn't a decline.** The state is `unknown` until the acquirer answers a query or confirms a reversal. No database connection is held while you wait for the acquirer.

### Staff signals 🗣

- **The transform for every story:** *class of problem → artefact that outlived you (decision record, pattern, tool) → other people changed what they do → a result.* → `week7_security_design/06_staff_engineer.md` §2
- **Shape for your webhook story, blanks only you can fill:** *"Lost or duplicate notifications are a class of problem in every integration. I designed ____, wrote it down as ____, and ____ used it for ____. Before, ____; after, ____."* If a part is missing, tell it as a strong senior story. Don't claim adoption or incident numbers that you can't show.
- **Six dimensions, senior → staff:** scope (my service → several teams) · time (quarter → 1–2 years) · influence (mentoring → decisions without authority) · ambiguity (executes → defines) · trade-offs (technical → business) · failure (fixes the bug → fixes what allowed it). → §1.2 there
- **Influence, cheapest tool first:** write it down → prototype → measure → talk to the skeptics alone before the meeting → choose your battles and commit visibly. → §4 there
- **Executives:** conclusion first, in money, risk and time, one recommendation and one alternative. *"March with the current architecture, or May with the one that halves the AWS bill and unblocks the EU. I recommend May, and this is the risk."* → §4.4 there
- **"Tell me about being wrong":** a real technical bet, a real cost, then what changed in the *system*, such as a rule or a check. Never a hidden boast. → §3.2 there
- **Every technical answer gets one sentence of business context.** Not "I used Kafka" but, as a pattern: "refunds overtook captures and created support tickets, so events are partitioned by payment ID."

---

# PART 5 — Fast Reference + Evidence

**EXPLAIN** → `week1_databases/04_explain_analyze.md` §2

- Compare estimated with actual rows first: a wrong estimate makes every decision above it wrong. Repair the *estimate* (statistics), not the join type.
- **`actual time` and `rows` are averages per loop, so multiply by `loops`.** `shared hit` = page found in PostgreSQL's cache, `read` = fetched from outside it. A high `Rows Removed by Filter` means that the index doesn't cover the condition.

**Index on `(a, b, c)`** → `week1_databases/03_indexes.md` §3

- It's sorted by a, then b, then c, so it seeks on `a`, `a,b` or `a,b,c`: the *left prefix*. **Equality columns first, then the range or sort column.** Since PostgreSQL 18, *skip scan* can sometimes help without `a`, if `a` has few distinct values.
- `CREATE INDEX CONCURRENTLY` in production: it doesn't block writes. If it fails it leaves an `INVALID` index, which you drop. → §4.7 there

**Scaling ladder** → `week1_databases/06_scaling.md` §1

- Measure → fix queries and indexes → connection pooling → bigger machine → cache → read replicas → partition → **shard last**.
- More application instances mean more connections, and each PostgreSQL connection is a process. So autoscaling can *cause* the database outage. **A pooler (PgBouncer, RDS Proxy) comes before autoscaling.** → §2 there

**Triggers and procedures** → `week1_databases/05_schema_triggers_sp.md` §4–5

- A `BEFORE` trigger can change or cancel the row; an `AFTER` trigger is for audit. Good for rules that must hold for *every* writer. Bad for e-mails, HTTP calls and business workflows.
- A `PROCEDURE` can commit in the middle, so it suits long jobs in batches. A `FUNCTION` can't.

**Docker** → `week3_infra/01_docker.md`

- A VM virtualises hardware and has its own kernel. A container is a process on the host's kernel: **namespaces limit what it sees, cgroups what it uses.** → §1 there
- Image = read-only template; container = running instance plus a thin writable layer that disappears with it. → §2 there
- On a **user-defined network** containers find each other **by name**; `-p` is only for access from outside. → §5 there
- Copy the lock file or `requirements.txt` before the code, so the dependency layer stays cached. **Run as a non-root `USER`.** → §3 there
- Use the exec form `CMD ["…"]`. With the shell form, a shell is process 1 and doesn't pass on SIGTERM. Even then your program must *handle* SIGTERM. → §3.5–3.6 there
- Never put a secret into the image: the history shows it. → §7.2 there

**AWS** → `week3_infra/02_aws.md`

- SQS = queue, one consumer handles each message. SNS = a copy to every subscriber. EventBridge = routing by content. Kinesis = a log you can replay, ordered per shard. **The usual fan-out: SNS → one SQS queue per consumer, each with its DLQ.** → §2.8 there
- Lambda: the event can arrive twice, so the handler must be idempotent. Create clients at module level, so that they're reused. Many environments open many database connections, so add RDS Proxy. → §4 there
- Security group: per instance, stateful (answers are allowed automatically), only allow rules. Network ACL: per subnet, stateless, allow and deny. → §2.3 there

**Deployment** → `week3_infra/04_cicd.md` §3

- **Rolling** replaces instances in batches. **Blue/green** switches between two environments: fast rollback, double cost during the change. **Canary** sends a small share of traffic first: small damage, needs good metrics. **Feature flags** separate deploying from releasing.
- **Two versions run at once, so changes must be backward compatible → expand/contract:** add the new column (nullable) → write both → backfill → read the new one → stop writing the old one → drop it. → §3.6 there
- **CI** = everybody merges small, tested changes often. **Continuous delivery** = every green build *could* go live; a person decides. **Continuous deployment** = it goes live without a person. → §1 there

**Methodologies** → `week4_architecture/04_sdlc_methodologies.md` §1–2

- **Waterfall fits when** requirements are really stable, the contract is fixed-price, hardware has to be ordered, or evidence and sign-offs are required, as in regulated work. ⚠️ Standards such as DO-178C (aviation) and IEC 62304 (medical software) demand documents and evidence, *not* Waterfall. *Royce, usually cited as its inventor, called the pure form risky.*
- **Scrum** = fixed sprints with a goal. **Kanban** = continuous flow with a limit on work in progress. Support and integration work, which arrives unplanned, fits Kanban.

**Testing** → `week4_architecture/03_testing.md`

- Pyramid: many unit tests, some integration tests, few end-to-end tests. Turned over, you get hours of unreliable tests that don't say *where* the bug is. → §1 there
- **Stub** answers, **mock** expects calls, **fake** works (an in-memory repository). Prefer fakes behind your own port, and don't mock libraries you don't own. London school checks interactions, Detroit school checks state. → §3 there
- **Coverage shows what never ran, not what was checked.** Branch coverage beats line coverage. As a target it produces tests without assertions (Goodhart's law). **Mutation testing** changes the code and asks whether a test notices. → §5 there
- **Contract tests** find a breaking change between two services without starting both. → §2.3 there
- Same result every time: inject the clock and the random generator, replace HTTP at the transport level. → §6 there

**Resilience** → `week3_infra/06_networks.md` §8, `tooling/11_scalability.md` §6b

- Timeout → retry with growing pauses and **jitter**, so that clients don't all come back at the same moment → circuit breaker (stop calling a service that keeps failing) → bulkhead (separate pools, so that one slow dependency can't use them all). **Retries need idempotency.**

**Web frameworks** → `week4_architecture/06_web_frameworks.md`

- Django = everything included, and the admin alone justifies it for internal tools. FastAPI = async, validation and OpenAPI from type hints. Flask = small and free. → §1 there
- **WSGI** is one function call per request, so a request occupies a worker until it ends. **ASGI** is a conversation of events, so one process can hold 10,000 idle connections and WebSockets. gunicorn manages worker processes; uvicorn runs the ASGI event loop. → §2 there
- 4 sync workers × a 10-second external call = 0.4 requests per second, so you're down with an idle CPU. Set a timeout, move the work to a queue and answer 202, or go async all the way. → §3 there
- **FastAPI:** a blocking call inside `async def` freezes **every** request of that process. A test with one request never shows it. → §5.4 there
- **N+1:** one query for the list and one more per row. `select_related` = JOIN for to-one relations; `prefetch_related` = a second query for to-many. **`assertNumQueries` in a test keeps it fixed.** `F("balance") - 10` does the arithmetic in SQL, which prevents the lost update. → `tooling/07_mvc_django.md` §3.4–3.5

---

## Protocols (your daily tools — probed hardest)

**MQTT** (⚠️ AWS IoT Core *is* an MQTT broker) → `tooling/05_mqtt.md`

- **QoS** (delivery level) **0** = sent once, may be lost · **1** = repeated until confirmed (PUBACK), duplicates possible · **2** = exactly once *per hop*, with a four-packet exchange. A subscriber gets **the lower of the publish and the subscribe QoS**. **AWS IoT Core supports only 0 and 1.** → §2 there
- **Use QoS 1 plus an idempotency key.** QoS 2 protects one hop to or from the broker, not your processing. The same answer fits SQS, webhooks and gRPC retries: **one principle, four protocols** 🗣. → §2.7 there
- **Retained** = the broker keeps the last message of a topic for new subscribers. **Last Will** = published by the broker when a client vanishes, about 1.5 × the keepalive after its last packet. **Retain the will**, so that a dashboard opened later still sees `offline`. → §4 there
- A **persistent session** keeps subscriptions and QoS 1 messages while the client is away; MQTT 5 gives it an expiry time. → §4.4 there

**WebSockets** → `tooling/04_websockets.md`

- Starts as HTTP with `Upgrade`, answered with **101**. Clients mask their frames so that attackers can't choose the bytes a proxy sees (*cache poisoning*). Masking isn't encryption. → §2–3 there
- **Several servers need a shared channel** (*pub/sub backplane*, often Redis), because a socket lives in one process. → §5.2 there
- **Operations:** heartbeats with an expiry for presence · sequence numbers and replay after a reconnect · a bounded queue per slow client · slow draining on deploys. → §5.8 there
- **Ask first whether the client must push. If not, SSE** (server-sent events): plain HTTP, and the browser reconnects by itself and sends `Last-Event-ID`; your server must replay what was missed. → §4 there

**gRPC** → `tooling/06_rpc_grpc.md`

- Protobuf messages over HTTP/2 with generated code. **The field *number* is the contract:** rename freely, never reuse a number, mark deleted ones `reserved`. → §2.4 there
- A plain proto3 `int32` can't tell 0 from "not set"; `optional` can. For money, "0" and "no amount" are different. → §2.5 there
- Four call types: unary, server streaming, client streaming, both. **Pass the remaining deadline on** instead of a new timeout per hop. **`DEADLINE_EXCEEDED` doesn't mean that nothing happened** → idempotency. → §2.7–2.9 there
- Browsers can't read HTTP trailers, where gRPC puts its status, so they need a gRPC-Web proxy. → §2.6 there

**TCP** → `tooling/01_tcp_udp_quic.md`

- It delivers bytes to the other *kernel*, **not to the application**, so a successful send says nothing about the payment. It's a byte stream **without message boundaries**: you add a length or a delimiter. → §1 there
- `TIME_WAIT` is normal on the side that closed first; too many mean that you should **reuse connections** (a pool), not tune the kernel. A growing number of `CLOSE_WAIT` means that **your code doesn't call `close()`**. → §2 there
- **Head-of-line blocking** (one slow item stops all behind it): HTTP/1.1 per connection, HTTP/2 when a TCP packet is lost, HTTP/3 (QUIC) only inside the affected stream. → §5.5 there

**HTTP** → `tooling/02_http.md`

- **`no-cache` stores and asks again before reuse; `no-store` doesn't store.** For data of one user, `private` or `no-store` is the first protection. The leak happens when such a response is marked cacheable (`public`, `s-maxage`), or the CDN (the provider's cache near the user) is forced to store it, *and* `Vary: Authorization` is missing. → §3.3 there
- **`ETag` + `If-Match` → 412** if somebody changed the resource: HTTP's version column against lost updates. → §3.4 there
- Safe (no change requested): GET, HEAD, OPTIONS. Idempotent: these plus PUT and DELETE. **POST is neither. After a timeout the client can't know whether it was executed, so it sends an idempotency key.** → §1.2–1.4 there

**TLS** → `tooling/03_tls.md`

- Asymmetric cryptography proves who the server is and agrees on a key; symmetric encryption (AES-GCM) carries the data. AES-GCM also detects changes: altered data fails to decrypt. → §2 there
- **Forward secrecy:** traffic recorded today stays secret even if the server's private key leaks later, because each session uses temporary keys. **TLS 1.3 removed the RSA key exchange that didn't have it.** → §2 there
- Never invent cryptography, and don't invent your own *combination* of correct parts either. → `week7_security_design/03_secrets_crypto_cloud.md` §1

**Observability** → `tooling/10_observability.md`

- Monitoring answers questions that you prepared. Observability lets you ask new ones without new code. → §1 there
- **Metric labels need few values.** A user ID as label creates one time series per user; IDs belong in traces and logs. → §2.6 there
- **You can't average p99 values;** add the histogram buckets and calculate again. *Tail sampling* decides at the end of a trace, so it keeps the slow and failed ones. → §2.4, §2.9 there
- **Error budget = 1 − SLO** (service level objective, the target you set). **99.9 % over 30 days leaves 43 minutes** 🗣. Budget left: ship. Budget gone: reliability work. 100 % is the wrong target, because each extra nine costs much more and leaves no room to change anything. → §5.3 there
- Alert on **symptoms** that users feel, and page on the **burn rate**, the speed at which the budget is used. Too many alerts teach people to ignore them. → §5.4–5.5 there

**Git** → `tooling/12_git_github_actions.md`

- Four objects: blob (content), tree (directory), commit, tag. **Commits are snapshots, not diffs.** A branch is a small file with one commit hash. → §1 there
- Rebase creates *new* commits with new hashes, so **never rebase what others have pulled**. → §1.10 there
- `git reflog` lists where your branches pointed and brings back "lost" commits. `git bisect run` finds the bad commit among 1,000 in about 10 automatic runs. → §2.2–2.3 there
- **Actions:** OIDC instead of stored cloud keys · pin actions to a commit SHA, because tags can move · `pull_request_target` has your secrets, so never run a fork's code in it. → §3.8 there

---

## Your three rules

**1. Lead with the trade-off, not the definition.**

**2. Bring every abstract question back to your own systems:** Bold payments, the Headcount365 middleware, the Guane pipelines, the C++ interpreter, the fractal renderer. *You had the evidence last time and didn't use it.*

**3. "I haven't used X. I've used Y, which is close. Here's my understanding, correct me."** That sounds senior. Bluffing doesn't.

---

## Project routing — abstract question → concrete evidence

The full table with question numbers is in `projects/06_synthesis_story_bank.md` §1.

| Topic | Project | The detail to say | Read again |
|---|---|---|---|
| GIL / multiprocessing | **Fractales** | `imap` sends one item per message by default: 2.26 s against 0.034 s with larger chunks, about 66×. That shows how bad the default is; against the plain loop the gain is only about 3× on four cores. Repeat the benchmark (`projects/PROJECT_QA_BANK.md` §H.2) before you say "I measured" | `projects/01_fractales.md` §2 |
| Optimisation instinct | **Fractales** | The Mandelbrot set is symmetric, so half of the picture is free: a gain from the *problem*, not from the code. Know the flaw: for even heights the mirrored half is one row off | same, §3 |
| Framework / DIP / OCP | **PyCellsLib** | Four abstract classes (cell, space, neighbourhood, rule) and one concrete coordinator, `Automaton`. Example automata live in a **separate repository** that installs the library from PyPI | `projects/02_pycellslib.md` §2 |
| Read-write hazard, compare with MVCC | **PyCellsLib** | All cells change at the same moment, so it uses two buffers. `flip()` swaps their roles and copies nothing: O(1) | same, §3 |
| Pipelines / observability | **Comics Translator** | Five steps that can each fail multiply their errors, so every intermediate picture is saved | `projects/03_comics_translator.md` §3 |
| Ports & adapters | **Comics Translator** | **A TODO in the code describes the idea** before you knew its name | same, §5 |
| Inheritance / LSP | **AlgebraicObject** | Semigroup → Monoid → Group: each subtype *adds* guarantees and takes nothing away | `projects/04_algebraic_and_systems.md` §2 |
| Caching | **AlgebraicObject** | The first `has_unit` call searches, O(n²); later calls read the **cached** answer, O(1). That's correct only while nobody changes the table, and the class doesn't enforce it | same, §3 |
| Internals | **Turing Machine (C++)** | Lexer → parser → syntax tree → evaluator, which makes CPython's bytecode easy to understand | same, §7 |
| Graphs / DAGs | **Guane PySpark** | "A Spark job is a graph of stages without cycles, and a stage starts when its inputs are ready. That's topological order, as in Airflow." | `domain/03_cv_stack_refresh.md` §3 |
| Wrong choice, owned | **Fractales** | *"One NumPy process would have beaten my four workers. The project taught me the constraint."* | `projects/01_fractales.md` §6 |

| Question type | Your material |
|---|---|
| Isolation, concurrency, lost update | Authorization, void and reversal states at Bold |
| Idempotency, "exactly once" | Webhook notifications at Bold; the vendor middleware at Headcount365: **"I can't stop duplicates arriving; I make them harmless"** |
| CAP / consistency | Payments: authorization chooses consistency, notifications choose availability. → `week1_databases/02_cap_and_distributed.md` §8 |
| Hexagonal / DDD / testability | The refactoring you led at Bold + **the refactoring repository** |
| Anticorruption Layer | The vendor-agnostic middleware at Headcount365 |
| Aggregates / invariants | The payment state machine: authorize, capture, void |
| Security in practice | Signed webhooks, tokenization to keep card data out of your systems, logs without secrets. Say "we did" only for what your team really had |
| Decision-making | Two decision records (ADRs) written on Day 34. → `week5_architecture/06_architecture_practices.md` §2 |
| asyncio, sync boundary, queues | FastAPI + Celery + RabbitMQ at Guane. → `domain/03_cv_stack_refresh.md` §1–2 |
| Incidents, on-call | The on-call rotation and hotfixes on a live payment system at Bold |
| Mentoring, influence | The Python Studio at Team International; your freelance work, if you led others there |
| Low-level depth | The C++ interpreter; physics background; CUDA coursework |
| Staff scope | The middleware as a bet on faster vendor onboarding: cost at the start ____, next vendor took ____. Fill it in or tell the senior version |

What each line of your CV can lead to is in `career/02_knowledge_ownership.md`.

---

## Before you walk in

- Reread `MY_STORIES.md`. Every story needs **one number**, or an honest before/after. → `week4_architecture/05_leadership_star.md` §2.4
- Have five questions for them. One is about the team's biggest problem, which is a staff signal. → §4.4 there
- If you don't know something: **say so, then reason aloud.** Don't bluff. They find the edge within two follow-ups anyway, and how you handle it *is* the test.
- Slow down. The B2 grade for English was partly pace. You have the vocabulary, and rushing costs you clarity.
- In the coding round: **restate → edge cases → complexity → code → test it yourself.** Keep talking. Silence is how people fail a problem that they can solve.
- **You already passed once.** This round turns a pass into a strong one; it isn't about survival. Answer like someone who belongs in the role.
