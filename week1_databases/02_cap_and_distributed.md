# Day 2 — CAP, PACELC, and Distributed Consistency

> **Why this file exists:** The second half of your assigned homework. The interviewer specifically noted you could not answer on the CAP theorem. This one is dangerous because *the popular explanation of CAP is wrong*, and interviewers who know that are listening for whether you repeat the folk version.

**How to use this chapter.** §1 to §3 explain CAP with one concrete network failure. §4 adds PACELC, the version you use every day. §5 orders the consistency models by what a client can see. §6 is PostgreSQL replication, with a lab in which you cut the network yourself. §7 covers consensus, two-phase commit and sagas. §8 to §10 are for the interview.

**What you need before you start.** `week1_databases/01_acid_and_isolation.md` (transactions, the WAL, durability). `foundations/06_distributed_systems.md` §3 and §4 treat replication and consensus more broadly; this chapter repeats what it needs.

**Words used from the first line.** A **node** is one server that takes part in the system. A **replica** is a node that holds a copy of the data. A **cluster** is the group of nodes that serves the same data. A **client** is the program that sends requests to it, for example your API.

---

## 1. CAP, stated correctly

### 1.1 The problem: two copies and a broken link

You run a payment service in two data centres, each with a copy of the account balances. Account A holds 100. The link between the data centres fails. Both sites are healthy, and customers reach both. Then this happens:

```text
        data centre 1                    data centre 2
        +-----------+        link        +-----------+
        |  A = 100  | -------- X ------- |  A = 100  |
        +-----------+                    +-----------+
              ^                                ^
              |                                |
     customer withdraws 80            the same customer's partner
                                      withdraws 80
```

Data centre 2 receives the second request. It cannot ask data centre 1 whether anything has changed. It has two options:

- **Answer** from its own copy: approve, because it sees 100. The account is now overdrawn by 60.
- **Do not answer** correctly: return an error or keep the customer waiting until the link is back. Nothing goes wrong with the money, but a healthy server is refusing service.

There is no third option. No algorithm or product can know what happened on the other side of a broken link. That is all CAP says.

### 1.2 The theorem

Eric Brewer presented the idea in 2000. Seth Gilbert and Nancy Lynch proved it in 2002:

> In a distributed system subject to **network partitions**, you cannot simultaneously guarantee **Consistency** and **Availability**.

A **network partition** is a failure that splits the nodes into groups that cannot exchange messages. The nodes themselves keep running. The three letters have precise meanings:

| Letter | Precise meaning |
|---|---|
| **C — Consistency** | *Linearizability.* Every read returns the most recent completed write, as if there were a single copy of the data. **This is NOT the C in ACID.** |
| **A — Availability** | Every request to a **non-failing** node returns a non-error response. Note: *some* response, in *finite* time. It says nothing about latency. |
| **P — Partition tolerance** | The system continues to operate despite arbitrary network messages being dropped or delayed between nodes. |

### 1.3 The C: linearizability

**Linearizable** means that the system behaves as if there were one copy, and each operation happened at one instant between its start and its answer. The practical test is simple: *once a write has been confirmed, every read that starts later, by any client on any node, must return it (or something newer).*

```text
time ------------------------------------------------------------------>
client 1   [ write A = 20 ]  ok
client 2                         [ read A ] -> 20   linearizable
client 3                         [ read A ] -> 100  NOT linearizable:
                                                    the write was already confirmed
```

If a read overlaps the write in time, it may return the old or the new value. But once one client has seen the new value, no later read may return the old one.

**How the C in ACID differs:** it means that declared constraints hold after each transaction (`week1_databases/01_acid_and_isolation.md` §2.2). That is a statement about rules in the data. The C in CAP is a statement about how fresh a read is when there are several copies.

### 1.4 The A: stricter and weaker than it sounds

**Stricter** than "the service is up": *every* node that has not crashed must answer *every* request with a real result. One healthy node that says "I cannot serve you now" is enough to lose the A of the theorem, even if 99.9% of the users notice nothing.

**Weaker** than what your users need: the theorem sets no time limit. An answer after ten minutes counts as available. A system can be "available" in the sense of CAP and useless in practice, and the other way round.

So the availability in your **SLA** (*service level agreement*, for example "99.95% of requests succeed each month") is a different quantity. A system that chooses C can still have an excellent SLA, because partitions are rare and usually only a minority of the nodes is affected.

### 1.5 The section in one minute

During a network partition a node that cannot reach the others has two choices: answer with possibly wrong data (it gives up C) or not answer (it gives up A). C means linearizability: reads see the latest confirmed write. A means that every healthy node answers every request. Neither word has its everyday meaning.

---

## 2. The thing almost everyone gets wrong

### 2.1 "Pick two of three" is misleading

**The folk version:** "Pick two of three — CA, CP, or AP."

**Why it's wrong:** Partitions are not a design choice. Networks fail. Cables get cut, switches reboot, a cloud availability zone (one of several separate data centres in a region) becomes unreachable. If your system spans more than one machine, **P is mandatory**. You do not get to opt out of physics.

So the real statement is:

> **CAP is not "pick 2 of 3." It is: when a partition happens, you must choose between C and A. That is the only choice CAP describes.**

"CA" systems don't meaningfully exist in a distributed setting. A single-node PostgreSQL is sometimes labelled CA, but only because with one node there are no partitions to tolerate, which means CAP isn't saying anything about it.

> 🎯 **Lead with this.** Opening your answer by correcting the popular framing immediately separates you from candidates reciting a blog post.

### 2.2 What a partition looks like in real life

A partition is rarely a cut cable with a clear alarm. From the point of view of a node, it is only this: *messages to that node get no answer.* The cause may be:

- a wrong firewall rule or security group after a deployment;
- a switch or a network interface that drops packets;
- a node that stops for 30 seconds, because of a virtual machine migration or a very long garbage collection, and then continues as if nothing had happened;
- a link so overloaded that every message exceeds the timeout.

**A node cannot tell these cases apart**, and it cannot tell a partition from a crash of the other node. All it has is a timeout. This matters for the design: "the other node is dead, I take over" is a guess. If the guess is wrong, two nodes both believe that they are in charge. This is called **split-brain**, and §7 shows how a majority prevents it.

Partitions can also be **partial**. Node A reaches B, B reaches C, but A does not reach C. Or the nodes reach each other while the clients reach only some of them.

### 2.3 Three more precise statements

- **The choice exists only during a partition.** While the network works, a system can be both consistent and available. The daily trade-off is a different one (§4).
- **The choice is per operation.** The same system can refuse withdrawals and still show the product catalogue.
- **A system can also have neither.** CAP says that you cannot have both. It does not promise that you get one. A badly configured cluster can return stale data *and* errors.

---

## 3. What the choice actually looks like

### 3.1 One write, one partition, two designs

Picture a cluster of three nodes. Each holds a copy of the same record. The network splits: node A on one side, nodes B and C on the other. A write arrives at node A.

```text
   client 1                             client 2
      | write x = 5                        | read x
      v                                    v
   +-----+        partition       +-----+     +-----+
   |  A  | --------- X ---------- |  B  |-----|  C  |
   +-----+                        +-----+     +-----+
   minority: 1 of 3                 majority: 2 of 3
```

**CP choice: refuse the write.** Node A knows that the cluster has three members and that it can reach only itself. It has no **quorum**, which is the minimum number of nodes that must take part in an operation; here, a majority of two. A returns an error or waits until the client's timeout. B and C still form a majority and continue. The data stays consistent, and one node is unavailable. This is chosen where a wrong answer is worse than no answer.

*Examples:* etcd, ZooKeeper and Consul (small stores for configuration and coordination), HBase, MongoDB with majority write concern, Google Spanner.

**AP choice: accept the write.** Node A stores `x = 5` locally and passes it on later. The system stays up, and two clients can now read different values for the same key. This requires a rule for merging the two sides (§3.4).

*Examples:* Cassandra and Riak with low consistency levels, CouchDB, DynamoDB global tables in their default mode.

The same minute, seen by the clients:

```text
time   event                     CP system                       AP system
 1     x = 1 on all nodes        read anywhere -> 1              read anywhere -> 1
 2     the network splits
 3     client 1: write x=5 at A  error or timeout                ok
 4     client 1: read x at A     error or timeout                5
 5     client 2: read x at B     1  (correct, still the latest)  1  (stale)
 6     the network heals         A copies what it missed         the nodes exchange x=5 and converge
 7     client 2: read x at B     1                               5
```

In the CP column no client ever sees something false, but client 1 could not work. In the AP column everybody could work, but at step 5 client 2 got an answer that was no longer true.

### 3.2 The senior point: it is a per-operation decision

Real systems don't have a single CAP label. They have a knob, and your job is knowing which position to turn it to for which operation.

- **Cassandra** sets the consistency level per query: `ONE` (one replica must answer), `QUORUM` (a majority), `ALL`.
- **DynamoDB** lets you ask for a strongly consistent read per request with `ConsistentRead=True`. It costs twice as many read units as the default.
- **PostgreSQL** lets you choose per transaction whether a commit waits for a standby (`SET LOCAL synchronous_commit`), and your application chooses per query whether to read from the primary or from a replica.

⚠️ **A correction to a common label.** Lists on the internet often say "DynamoDB is AP". That label belongs to *Dynamo*, an internal Amazon system described in a 2007 paper, which inspired Cassandra and Riak. DynamoDB, the AWS service, works differently inside one region. According to the paper AWS published in 2022, each partition of a table has a leader, and a write is confirmed when a majority of its replicas has stored it. So writes and strongly consistent reads behave like a CP system. What is relaxed is the *default read*, which any replica may answer and which may be slightly stale. Global tables copy data between regions; in the default mode they do it asynchronously and every region accepts writes, which is AP. Since 2025 there is also a mode with strong consistency across regions.

If you say "AP: Cassandra, Dynamo", you are right. If the interviewer asks about DynamoDB, give the version above.

### 3.3 Quorum arithmetic: R + W > N

Leaderless databases such as Cassandra send every write and every read to several replicas. Three numbers describe the setup:

- **N**, the replication factor: how many nodes hold a copy of each record.
- **W**, how many of them must confirm a write before the client gets "ok".
- **R**, how many of them must answer a read. If the answers differ, the newest one wins, decided by a timestamp stored with each value.

**The rule:** if `R + W > N`, every read asks at least one node that has the latest confirmed write.

**Why?** A write reached W nodes. The number of nodes that may have missed it is `N − W`. If you ask more than `N − W` nodes, at least one of them has it. So you need `R > N − W`, which is the same as `R + W > N`.

```text
N = 3, W = 2, R = 2

   nodes:        1      2      3
   write to:     x      x                 confirmed by nodes 1 and 2
   read from:           x      x          asks nodes 2 and 3
                        ^
                        node 2 is in both groups, so the read sees the write
```

You can check the rule by trying every possible combination:

```python
from itertools import combinations


def always_overlap(n: int, w: int, r: int) -> bool:
    nodes = range(n)
    return all(
        set(write_set) & set(read_set)
        for write_set in combinations(nodes, w)
        for read_set in combinations(nodes, r)
    )


for n, w, r in [(3, 1, 1), (3, 2, 1), (3, 2, 2), (3, 3, 1), (5, 3, 3), (5, 2, 3)]:
    print(f"N={n} W={w} R={r}  R+W>N: {r + w > n!s:5}  always overlap: {always_overlap(n, w, r)}")
```

Output:

```text
N=3 W=1 R=1  R+W>N: False  always overlap: False
N=3 W=2 R=1  R+W>N: False  always overlap: False
N=3 W=2 R=2  R+W>N: True   always overlap: True
N=3 W=3 R=1  R+W>N: True   always overlap: True
N=5 W=3 R=3  R+W>N: True   always overlap: True
N=5 W=2 R=3  R+W>N: False  always overlap: False
```

`combinations(nodes, w)` lists every group of `w` nodes. The function asks whether each possible write group shares a node with each possible read group. The two columns always agree.

What the settings mean in operation:

| N, W, R | Reads see the latest confirmed write? | Nodes that may be down for writes / reads | Typical use |
|---|---|---|---|
| 3, 1, 1 | no (1 + 1 = 2) | 2 / 2 | fast, eventually consistent: metrics, activity feeds |
| 3, 2, 2 | yes (2 + 2 = 4 > 3) | 1 / 1 | the usual balance |
| 3, 3, 1 | yes (3 + 1 = 4 > 3) | 0 / 2 | fast reads; one dead node stops all writes |

**The limit of the rule.** Many texts call `R + W > N` "strong consistency". It guarantees overlap with *confirmed* writes. It is **not** full linearizability:

- **A failed write can still be partly there.** If a write reaches one node and then times out, the client gets an error, but that node keeps the value. Some later reads return it and some do not.
- **A write in progress is visible to some.** One read hits the node that already has it, and a later read hits two nodes that do not. Cassandra prevents this case by default: if the answers of a quorum read differ, it first copies the newest value to a quorum and only then answers (*blocking read repair*).
- **Timestamps decide.** If two clients write at the same time, the one with the higher clock wins, and the other write is lost although it was confirmed (§3.4).
- **Read-modify-write stays unsafe.** Two clients can both read 100 from a quorum and both write back their own result.

For "only if the value is still X" Cassandra offers **lightweight transactions** (`UPDATE … IF balance = 100`). They run a consensus protocol among the replicas and cost several network round trips.

### 3.4 The price of AP: resolving conflicts

If both sides of a partition accept writes, the same key can have two new values when the link returns. Somebody must decide. There are three families of answers.

**Last write wins (LWW).** Keep the value with the higher timestamp. It is simple, it is what Cassandra does for every normal column, and it *silently throws away a confirmed write*. It also trusts clocks, and the clocks of two servers are never exactly equal.

```python
from dataclasses import dataclass


@dataclass(frozen=True)
class Versioned:
    value: frozenset[str]
    timestamp: float
    node: str


def last_write_wins(a: Versioned, b: Versioned) -> Versioned:
    return max(a, b, key=lambda v: (v.timestamp, v.node))


# Both sides start from the cart {book}. The clock of node A is 5 seconds fast.
on_a = Versioned(frozenset({"book", "pen"}), timestamp=1005.0, node="A")   # real time 1000
on_b = Versioned(frozenset({"book", "lamp"}), timestamp=1002.0, node="B")  # real time 1002

print("last write wins:", sorted(last_write_wins(on_a, on_b).value))
print("set union:      ", sorted(on_a.value | on_b.value))
```

Output:

```text
last write wins: ['book', 'pen']
set union:       ['book', 'lamp', 'pen']
```

The lamp was added two seconds *after* the pen. It is lost because the clock of node A runs five seconds fast. The customer saw "added to cart" and the lamp is gone.

**Detect the conflict and let somebody merge it.** A **version vector** (often called a *vector clock*) is a counter per node, stored with the value, such as `{A: 3, B: 1}`. If one vector is greater or equal in every position, that version is newer and replaces the other. If each vector is ahead in one position, the writes were concurrent. Then the database keeps both and the application merges them. Example: `{A: 3, B: 1}` and `{A: 2, B: 2}` are concurrent. `foundations/06_distributed_systems.md` §2 explains the mechanism.

**Use a data type that merges by itself.** A **CRDT** (*conflict-free replicated data type*) is designed so that merging in any order gives the same result. The set union above is the simplest one. A counter works too, if each node counts only its own increments and the total is the sum over the nodes. CRDTs fit counters, sets and collaborative text. They cannot enforce "the balance must not go below zero", because that rule needs knowledge of the other side at the moment of the decision.

That last sentence is the reason why money usually lives on the CP side.

### 3.5 The section in one minute

A partition puts some nodes in a minority. CP: the minority refuses, so nothing false is ever returned. AP: every node answers, and the differences are merged later by last-write-wins, version vectors or CRDTs. The choice is per operation: Cassandra per query, DynamoDB per read, PostgreSQL per transaction.

With N copies, W write confirmations and R read answers, `R + W > N` means that every read overlaps the latest confirmed write: 2 + 2 > 3 does, 1 + 1 does not.

---

## 4. PACELC — the extension that matters more in practice

### 4.1 The problem: CAP is silent almost all the time

CAP describes what happens *during a partition*. A well-run system may see a few minutes of that per year. But every single day somebody complains that a replica shows old data, or that saving takes 200 ms because the second region must confirm. No partition is involved, so CAP has nothing to say.

Daniel Abadi filled the gap with **PACELC** (pronounced "pass-elk"):

> **If there is a Partition (P), choose between Availability (A) and Consistency (C);**
> **Else (E), choose between Latency (L) and Consistency (C).**

### 4.2 Why consistency costs latency

To be sure that a read elsewhere sees a write, the write must reach the other copies *before* the client gets "ok". That takes at least one **round trip**: a message there and an answer back. The distance sets the minimum.

Light in glass fibre travels about 200,000 km per second. From Zurich to the AWS region in Northern Virginia it is roughly 6,700 km in a straight line:

```text
one way:     6,700 km / 200,000 km/s = 0.0335 s = 33.5 ms
round trip:  2 x 33.5 ms             = 67 ms       (the physical minimum)
```

Real cables are longer and routers add time, so expect around 90 to 100 ms. Typical orders of magnitude:

| Between | Round trip | One client writing one after another, at most |
|---|---|---|
| two servers in one availability zone | below 0.5 ms | 2,000 writes per second and more |
| two availability zones in one region | about 1 ms | about 1,000 per second |
| Europe and the US east coast | about 90 ms | 1000 / 90 ≈ 11 per second |

The last column is the painful one. Writes to the *same row* must follow each other. If each one waits 90 ms for the other continent while it holds the row lock, that row accepts about 11 updates per second, whatever hardware you buy.

This is the E branch: **wait for the other copies (C) or answer first and copy later (L).** Synchronous replication chooses C. Asynchronous replication chooses L and lets a replica serve stale data.

### 4.3 Reading the four letters

A classification has two halves. `PA/EL` means: during a partition it chooses availability, otherwise latency.

| System | Classification | Reading |
|---|---|---|
| PostgreSQL (sync replication) | PC/EC | A commit waits for the standby; if the standby is unreachable, commits stop. Pays latency on every write |
| PostgreSQL (async replication) | PC/EL | Only one node accepts writes, so the data never forks; reads on replicas can be stale |
| Cassandra | PA/EL | Tunable, but the defaults favour availability and latency |
| DynamoDB, default reads | often listed as PA/EL | Inherited from the older Dynamo; inside one region the writes need a majority (§3.2) |
| MongoDB (majority write concern) | PC/EC | Consistency first. Abadi's paper from 2012 listed MongoDB as PA/EC, because of the defaults at that time |
| Google Spanner | PC/EC | Consistent globally. Each commit waits a few milliseconds so that clock uncertainty cannot reorder transactions; GPS receivers and atomic clocks ("TrueTime") keep that wait short |

**Treat the labels as a starting point, not as facts.** They depend on the configuration and on which operation you look at. PostgreSQL with async replicas is the best example, and a likely interview question:

- *Writes* go to one primary. If a replica is cut off, the primary simply continues. There is no second writer, so no conflicting data. That is the reason for "PC".
- *Reads from a replica* continue during a partition and return old data. For those reads the behaviour is that of an AP system.
- *Failover* can lose confirmed commits (§6.5). Strictly speaking, that breaks consistency too.

An answer that names these three points is worth more than the label.

### 4.4 The section in one minute

> 🎯 **This is the paragraph that makes you sound senior:** "CAP only describes behaviour during partitions, which are rare. PACELC is more useful day to day, because it names the trade-off you're always making — consistency versus latency. Choosing async read replicas isn't a CAP decision, it's the E-branch decision: accepting stale reads to avoid paying a cross-zone round trip on every write."

---

## 5. Consistency models, ordered from strong to weak

### 5.1 Why you need more than two words

A **consistency model** is a contract: it says which results a client may see when there are several copies. "Strong" and "eventual" are only the two ends. Most applications need something in between, and it is much cheaper than the strong end. "Eventually consistent" is far too coarse a term for a design discussion.

| Model | Guarantee |
|---|---|
| **Linearizable** (strong) | Reads return the latest completed write. The system behaves as one copy. Needs coordination on every operation, so it is costly. |
| **Sequential** | All nodes see operations in the same order, but that order need not match real time. |
| **Causal** | Causally related operations are seen in order by everyone; concurrent ones may be seen in any order. |
| **Read-your-writes** | A client always sees its own prior writes. Cheap, and prevents the most common user-visible bug ("I saved it and it's gone"). |
| **Monotonic reads** | You never see time go backwards: once you've read a value, you won't later read an older one. |
| **Eventual** | If writes stop, replicas converge. Says nothing about *when*, or what you see meanwhile. |

The next sections show what a client sees when each guarantee is missing.

### 5.2 Linearizable, and what breaks without it

A customer's card is blocked at 10:00:00, and the app confirms it. At 10:00:01 a shop terminal asks another node.

```text
10:00:00  phone     block card  -> confirmed
10:00:01  terminal  card status -> linearizable: "blocked"
                                   anything weaker: possibly "active"
```

The two clients never talk to each other through the system. Only real time connects them, and only linearizability respects real time. Use it for locks, for uniqueness ("this username is taken") and for the balance check at a withdrawal.

### 5.3 Sequential: one order for all, but possibly late

Everybody sees the same sequence of events, and each client's own operations keep their order. But the whole view of a node may lag. In the card example the terminal may still see "active". What cannot happen is that one client sees "blocked, then renamed" while another sees "renamed, then blocked".

A PostgreSQL standby is close to this: it replays the WAL in exactly the primary's order, so it always shows a state that the primary once had, only later. ZooKeeper is the usual product example. Its writes are linearizable; a read is answered by the node you are connected to and may be stale, unless you call `sync` first.

### 5.4 Causal: never show the answer before the question

Two events are **causally related** if the second could have been influenced by the first, for example because its author had read the first.

```text
Anna   posts     "Shall we move the release to Friday?"      event 1
Ben    reads it and answers  "Yes"                           event 2, caused by event 1

Carla, on another replica, without causal consistency:   sees "Yes" and no question
Carla, with causal consistency:                          sees event 1, or both, never event 2 alone
```

If Dora posts something unrelated at the same time, it is *concurrent*, and Carla may see it before or after. **Causal consistency is the sweet spot for many apps.** It is, roughly speaking, the strongest model a system can offer while every node keeps answering during a partition, because it never has to ask the other side. It only has to delay showing an event until its causes have arrived.

### 5.5 Session guarantees: the cheap ones that users notice

These two apply to one client's own view, called a **session**.

**Read-your-writes.** The user saves a profile, the page reloads from a replica, and the old name appears:

```text
time   user                         primary          replica
 1     rename to "Lucia"  ------->  Lucia            Lucy
 2     "saved"                      Lucia            Lucy   (change is on its way)
 3     reload page  ------------------------------>  Lucy   the user thinks the change is lost
 4                                  Lucia            Lucia  0.2 s later
```

**Monotonic reads.** The user reloads twice, and a load balancer sends each request to a different replica:

```text
reload 1 -> replica 1 (up to date)   the new comment is there
reload 2 -> replica 2 (3 s behind)   the comment has disappeared
```

Time appears to run backwards. Eventual consistency allows both. The fixes are inexpensive:

| Problem | Fix |
|---|---|
| Read-your-writes | After a write, send this user's reads to the primary for a few seconds; or remember the position of the write and use only replicas that have reached it (§6.4) |
| Monotonic reads | Always send the same user to the same replica, for example by a hash of the user id |

**Why this matters practically:** the "I updated my profile and it still shows the old name" bug is a read-your-writes violation, typically caused by round-robin load balancing across async replicas. The fix isn't strong consistency for everybody. It is a routing rule for one user's reads.

### 5.6 Eventual: a promise without a date

**Eventual consistency** promises only that the copies become equal *if* writes stop and messages arrive. The delay is usually milliseconds, but nothing limits it. Good uses are search indexes, view counters, recommendation lists and dashboards. Bad uses are all decisions that cannot be taken back.

A useful question for product owners is: "How old may this number be, and what does it cost us if it is wrong?" The answer selects the model.

### 5.7 The section in one minute

From strong to weak: linearizable (one copy, real time), sequential (one order, possibly late), causal (causes before effects), session guarantees (my own writes, no going backwards), eventual (equal at some point). Most applications need linearizability for a few operations and session guarantees for the rest.

---

## 6. Replication in practice — what PostgreSQL actually does

The theory above becomes concrete the moment you add a replica.

### 6.1 Physical (streaming) replication

The server that accepts writes is the **primary**. It writes every change to its **WAL** (write-ahead log, see `week1_databases/01_acid_and_isolation.md` §2.4). A second server, the **standby**, connects and receives the WAL as a stream. It replays the records in the same order and so produces a byte-for-byte copy of the whole cluster.

```text
 clients: writes + reads                      clients: reads only
          |                                            |
          v                                            v
    +-----------+    WAL stream over TCP       +---------------+
    |  primary  | ---------------------------> | hot standby   |
    +-----------+  <--- "received up to ..."   +---------------+
     writes WAL         "replayed up to ..."    replays WAL
```

A standby that answers read-only queries while it replays is a **hot standby**, also called a *read replica*. Every position in the WAL has an address, the **LSN** (*log sequence number*), written like `0/3A2B1C8`. Think of it as "how far into history this server is". LSNs only grow, so two of them can be compared with `<` and `>=`.

### 6.2 Logical replication

**Logical replication** sends row changes ("in table orders, row 7 now has status paid") for chosen tables instead of raw bytes. The source declares a *publication* and the target a *subscription*. The target is a normal, writable database and may run a different major version. It is used for upgrades across major versions, for feeding other systems, or for copying a subset of the tables. It is not the usual tool for high availability, because it does not copy everything: schema changes, for example, are not replicated. `week1_databases/06_scaling.md` §3 compares the two in more detail.

### 6.3 Synchronous vs asynchronous

This is the PACELC "else" choice as a setting:

| Mode | COMMIT returns when… | Cost | What you can lose if the primary dies |
|---|---|---|---|
| Async (default) | the primary has flushed its own WAL | lowest latency | the last few transactions the replica hadn't received |
| Sync (`synchronous_standby_names` + `synchronous_commit = on`) | a standby has also flushed the WAL | +1 network round trip per commit | nothing that was acknowledged |
| `remote_apply` | a standby has *applied* it (visible to reads there) | slowest | nothing; and reads on that standby see the write |

**RPO** (*recovery point objective*) is the amount of recent data you accept to lose in a disaster, measured in time. Async replication has an RPO above zero; sync replication brings it to zero.

`synchronous_standby_names` lists the standbys that count. `'*'` accepts any. `'ANY 1 (s1, s2)'` waits for whichever of the two answers first. With only *one* synchronous standby, the failure of that standby stops all commits on a healthy primary. That is why production setups use at least two and wait for one.

Note the row "Sync": the standby has *stored* the WAL, but perhaps not yet replayed it. A read there may still be stale. Only `remote_apply` closes that gap.

**Replication lag** is how far a replica is behind, in bytes of WAL or in seconds.

```sql
-- on the primary: one row per connected standby
SELECT client_addr, state, sync_state,
       pg_wal_lsn_diff(pg_current_wal_lsn(), replay_lsn) AS bytes_behind,
       replay_lag
FROM pg_stat_replication;

-- on the replica
SELECT now() - pg_last_xact_replay_timestamp() AS time_since_last_replayed_commit;
```

`pg_wal_lsn_diff` subtracts two LSNs and returns bytes. ⚠️ The second query measures the age of the last replayed commit. If nobody writes on the primary, the value grows although the replica is completely up to date. Do not base an alert on it alone.

Lag grows with bursts of writes, with slow networks, and with long queries on the replica that conflict with the replay. In that last case PostgreSQL either pauses the replay for a while (up to `max_standby_streaming_delay`, 30 s by default) or cancels the query. With async replication the lag is never guaranteed to be zero.

### 6.4 Read-your-writes with LSNs

This is the precise fix for the profile bug of §5.5. Remember how far the WAL was after the user's write, and read from a replica only if it has got that far.

```python
import psycopg


def rename_user(primary: psycopg.Connection, user_id: int, name: str) -> str:
    """Write on the primary and return the WAL position that contains the commit."""
    with primary.transaction():
        primary.execute("UPDATE profile SET name = %s WHERE id = %s", (name, user_id))
    row = primary.execute("SELECT pg_current_wal_insert_lsn()::text").fetchone()
    assert row is not None
    return row[0]


def read_name(
    primary: psycopg.Connection,
    replica: psycopg.Connection,
    user_id: int,
    min_lsn: str | None,
) -> str | None:
    """Read from the replica if it already contains min_lsn, otherwise from the primary."""
    source = replica
    if min_lsn is not None:
        row = replica.execute(
            "SELECT pg_last_wal_replay_lsn() >= %s::pg_lsn", (min_lsn,)
        ).fetchone()
        if row is None or not row[0]:
            source = primary
    found = source.execute("SELECT name FROM profile WHERE id = %s", (user_id,)).fetchone()
    return None if found is None else found[0]
```

Step by step:

1. `rename_user` commits first. *After* the commit it asks for `pg_current_wal_insert_lsn()`, the end of the WAL at this moment. The commit is before that position. Asking before the commit would be a bug, because the commit record would come later.
2. The API returns the LSN to the client or keeps it in the user's session, for example in Redis or in a signed cookie.
3. `read_name` asks the replica whether its replay position, `pg_last_wal_replay_lsn()`, has reached that LSN. If yes, the replica contains the write. If not, the function reads from the primary.
4. A user who has not written anything has `min_lsn = None` and always uses the replica. The primary is relieved of almost all reads.

Both queries of `read_name` must go to the *same* replica. If a load balancer sits between them, the check may ask one replica and the read another.

**PostgreSQL 19** (released in November 2026) has a command for this. On the replica, before the read:

```sql
WAIT FOR LSN '0/3A2B1C8' WITH (TIMEOUT '200ms', NO_THROW);
```

It returns `success` as soon as the replica has replayed that position, or `timeout` after 200 ms; then you read from the primary. A third answer, `not in recovery`, means that this server is a primary, for example because it was just promoted. Without `NO_THROW` the last two are errors. Send the command on its own, outside a Repeatable Read or Serializable transaction. On older versions, use the comparison above.

The simpler alternative is **stickiness**: after a write, send this user's reads to the primary for, say, five seconds. It needs no LSN, and it fails when the lag exceeds the five seconds.

### 6.5 Failover

**Failover** means that a standby takes over when the primary dies. *Promoting* a standby ends its replay mode and makes it accept writes. PostgreSQL can promote a standby on command, but it does not decide *when*. Making that decision safely is hard, for the reason given in §2.2: an unreachable primary may still be alive.

Tools such as **Patroni** make the decision. Patroni runs next to each PostgreSQL server and uses a consensus store (etcd, Consul or ZooKeeper, §7). The rule is:

1. The primary holds a *leader key* in the store. The key expires after some seconds unless it is renewed. Such a lock with an expiry date is called a **lease**.
2. If the primary cannot renew the key, it must step down and stop accepting writes, *even if it feels healthy*.
3. When the key has expired, the standbys compete for it. The store grants it to exactly one, which is promoted.

The store runs on a majority principle, so two nodes cannot both hold the key. A small risk remains: a primary that freezes and wakes up may believe for a moment that it is still the leader. For this case Patroni supports a *watchdog*, a device that resets the machine if Patroni stops responding.

**With async replication, failover loses data.** Whatever the standby had not received is gone, although the client was told "committed":

```text
time   primary                         standby
 1     commit payment 501 -> "ok"      has everything up to 500
 2     dies before sending 501
 3                                     promoted: continues with 500 payments
 4                                     the customer has a receipt for a payment that does not exist
```

That is the real meaning of "async replication has an RPO". For a ledger, this pushes you to synchronous replication, or to a managed service that does it, such as Amazon RDS in a Multi-AZ deployment. It also pushes you to a design in which repeated requests are harmless (idempotency) and differences are found by reconciliation.

### 6.6 Lab — cut the network yourself

**Goal:** see a stale read, a refused write and a split-brain with your own eyes. **Time:** about 45 minutes. **You need:** Docker and two terminals. This lab uses its own containers and does not touch `pg-lab` from Day 1.

**Step 1. A network and a primary.**

```bash
docker network create pg-rep
docker run -d --name pg-primary --network pg-rep -e POSTGRES_PASSWORD=lab postgres:18
```

A user-defined Docker network lets containers reach each other by name. Wait about ten seconds, until `docker exec pg-primary psql -U postgres -h 127.0.0.1 -c 'SELECT 1'` answers. (During the first start the server runs once for its own setup and then restarts.) Then allow replication:

```bash
docker exec -u postgres pg-primary bash -c 'echo "host replication replicator all scram-sha-256" >> "$PGDATA/pg_hba.conf"'
docker exec pg-primary psql -U postgres \
  -c "CREATE ROLE replicator WITH REPLICATION LOGIN PASSWORD 'rep'" \
  -c "CREATE TABLE profile (id int PRIMARY KEY, name text)" \
  -c "INSERT INTO profile VALUES (1, 'Lucy')" \
  -c "SELECT pg_reload_conf()"
```

`pg_hba.conf` is the list of who may connect from where. The new line lets the user `replicator` open replication connections from any address with a password. `pg_reload_conf()` makes the server read the file again.

**Step 2. A standby.**

```bash
docker run -d --name pg-standby --network pg-rep --user postgres -e PGPASSWORD=rep postgres:18 \
  bash -c 'if [ ! -s "$PGDATA/PG_VERSION" ]; then
             pg_basebackup -h pg-primary -U replicator -D "$PGDATA" -R -X stream || exit 1
             chmod 0700 "$PGDATA"
           fi
           exec postgres'
```

`pg_basebackup` copies the whole data directory of the running primary. `-X stream` includes the WAL written during the copy. `-R` writes the connection settings and the marker file that tells the new server "you are a standby". Then the server starts. Open one session on each server:

```bash
docker exec -it pg-primary psql -U postgres     # terminal 1
docker exec -it pg-standby psql -U postgres     # terminal 2
```

**Step 3. Check that it works.** On the primary:

```sql
SELECT state, sync_state FROM pg_stat_replication;
```

```text
   state   | sync_state
-----------+------------
 streaming | async
```

On the standby, `SELECT pg_is_in_recovery();` returns `t`, and `SELECT name FROM profile;` returns `Lucy`. A write there fails with `ERROR:  cannot execute UPDATE in a read-only transaction`.

*If the first query returns no row,* look at `docker logs pg-standby`. A message about `no pg_hba.conf entry` means that step 1 was incomplete. Remove the container with `docker rm -f -v pg-standby` and repeat from the missing command.

**Step 4. A stale read, on demand.** Freeze the replay, so that you do not have to be faster than the network:

| Primary | Standby |
|---|---|
| | `SELECT pg_wal_replay_pause();` |
| `UPDATE profile SET name = 'Lucia' WHERE id = 1;` | |
| `SELECT pg_current_wal_insert_lsn();` → for example `0/3049A60` | |
| | `SELECT name FROM profile;` → **`Lucy`** (stale) |
| | `SELECT pg_last_wal_replay_lsn() >= '0/3049A60';` → `f` |
| | `SELECT pg_wal_replay_resume();` |
| | `SELECT pg_last_wal_replay_lsn() >= '0/3049A60';` → `t` |
| | `SELECT name FROM profile;` → `Lucia` |

Use your own LSN. The comparison told you *before* the read whether the read would be stale. That is the whole idea of §6.4.

**Step 5. Choose C, then cut the network.** Make the standby synchronous, on the primary:

```sql
ALTER SYSTEM SET synchronous_standby_names = '*';
SELECT pg_reload_conf();
SELECT state, sync_state FROM pg_stat_replication;   -- sync_state is now: sync (repeat the query if it still says async)
```

`ALTER SYSTEM` writes a setting to a configuration file of the server. Now create the partition from a third terminal:

```bash
docker network disconnect pg-rep pg-standby
```

Both servers are alive, and `docker exec` still reaches both. They cannot reach each other.

| Primary | Standby |
|---|---|
| `UPDATE profile SET name = 'Lucille' WHERE id = 1;` *(hangs)* | |
| | `SELECT name FROM profile;` → `Lucia` |

The write hangs because the primary may not confirm what the standby has not stored: consistency before availability. The standby still answers, and its answer is the last confirmed value. Now press `Ctrl+C` in the primary's session:

```text
WARNING:  canceling wait for synchronous replication due to user request
DETAIL:  The transaction has already committed locally, but might not have been replicated to the standby.
UPDATE 1
```

Read this message twice. The commit was *not* undone. Only the waiting was cancelled. The client has the famous unknown result: it cannot conclude from a timeout that nothing happened.

**Step 6. Choose A.** On the primary:

```sql
ALTER SYSTEM SET synchronous_standby_names = '';
SELECT pg_reload_conf();
UPDATE profile SET name = 'Lucinda' WHERE id = 1;    -- returns at once
```

The primary is available again, and the standby falls behind. You changed one setting and moved from PC to the behaviour of an async setup.

**Step 7. Split-brain.** The network is still cut. Pretend that an impatient operator decides "the primary is dead" and promotes the standby:

| Primary | Standby |
|---|---|
| | `SELECT pg_promote();` → `t` |
| | `UPDATE profile SET name = 'Lucrezia' WHERE id = 1;` → `UPDATE 1` |
| `SELECT name FROM profile;` → `Lucinda` | `SELECT name FROM profile;` → `Lucrezia` |

Two servers now accept writes for the same data, both confirmed them, and the histories have separated for good. Connecting the network again does not merge them: one side must be thrown away and copied anew. This is what the majority rule in §7 prevents.

**Clean up.** `-v` also removes the data:

```bash
docker rm -f -v pg-primary pg-standby
docker network rm pg-rep
```

### 6.7 The section in one minute

> 🎯 **Say this:** "Postgres streams its WAL to replicas. Async is the default, so replicas lag and a failover can lose acknowledged commits; sync replication closes that gap at the cost of a round trip per commit. For read-your-writes I return the write's LSN and only read from a replica whose replay LSN has passed it — otherwise I read from the primary."

---

## 7. Consensus: how CP systems stay consistent

### 7.1 The problem: who decides?

If you claim CP, something has to decide what "the truth" is. In step 7 of the lab two servers each believed that they were the primary, and no one could say which was right. **Consensus** means that a group of nodes agrees on one value, or on one order of operations, in such a way that a decision once made never changes, even if some nodes crash or messages are lost.

Typical questions it answers: Who is the leader? Which write comes first? Who holds this lock?

### 7.2 Why a majority?

The trick is one line of arithmetic: **two majorities of the same group always share at least one member.** With 5 nodes a majority is 3, and 3 + 3 = 6 is more than 5, so two such groups cannot be disjoint. Two consequences follow:

- **Only one side of a partition can decide.** If 5 nodes split into 2 and 3, only the group of 3 has a majority. That side continues to operate, and the minority refuses writes. The cluster cannot make two contradictory decisions. **Split-brain in the committed data becomes structurally impossible.**
- **Decisions are remembered.** Every later majority contains at least one node that took part in the earlier decision.

**Why an odd number of nodes?** The number of failures a cluster survives is its size minus the majority:

```python
for n in range(1, 8):
    quorum = n // 2 + 1
    print(f"nodes={n} quorum={quorum} failures tolerated={n - quorum}")
```

```text
nodes=1 quorum=1 failures tolerated=0
nodes=2 quorum=2 failures tolerated=0
nodes=3 quorum=2 failures tolerated=1
nodes=4 quorum=3 failures tolerated=1
nodes=5 quorum=3 failures tolerated=2
nodes=6 quorum=4 failures tolerated=2
nodes=7 quorum=4 failures tolerated=3
```

Corollary that gets asked: **always use an odd number of nodes.** 3 nodes tolerate 1 failure; 4 nodes *also* tolerate only 1, because the quorum is 3. The fourth node adds cost and no fault tolerance. It even adds a new problem: a split of 2 and 2 leaves no side with a majority, so everything stops.

Two nodes are the trap for beginners. They tolerate no failure at all, because the survivor alone is not a majority of two. That is why a two-server database cluster needs a third vote from somewhere, often a small *witness* node that stores no data.

### 7.3 Raft, step by step

**Raft** (designed to be understandable) and **Paxos** (older, harder) both rest on majorities. Raft works like this:

1. **Elect a leader.** All nodes start as *followers*. The leader sends a regular *heartbeat* message. A follower that hears nothing for a random time (in the original paper 150 to 300 ms) becomes a *candidate* and asks the others for their votes. With a majority of votes it is the leader.
2. **Number the terms.** Each election starts a new *term*, a counter that only grows. Every message carries its term. A node that sees a higher term than its own knows that it is out of date, and a leader in that situation steps down.
3. **All writes go through the leader.** It appends the write to its log and sends the entry to the followers.
4. **Wait for a majority.** When a majority (including the leader) has stored the entry, it is **committed**. Only now does the client get "ok".
5. **Protect the history.** A node refuses its vote to a candidate whose log is behind its own. So a new leader always has every committed entry.

Here is the partition again, now with five nodes, where the old leader ends up on the smaller side:

```text
          A (leader, term 1)   B      |  partition  |     C      D      E
time
 1        write x=5 arrives at A. A can store it on A and B only: 2 of 5, not committed.
          The client waits and gets a timeout.
 2                                          C, D, E hear no heartbeat. C asks for votes,
                                            gets 3 of 5 and is the leader of term 2.
 3                                          write x=9 arrives at C, stored on C, D, E:
                                            3 of 5, committed. The client gets "ok".
 4        The network heals. A receives a message with term 2 and steps down.
          A and B delete the uncommitted x=5 and copy x=9.
 5        Every node has x=9.
```

For about as long as an election takes, nobody can write: CP pays with a short outage. Note step 1 as well. The client with the timeout knows nothing. In this run its write was lost, but in another run it could still have been committed later. It must repeat the request with an idempotency key.

⚠️ **Reads need care too.** During step 3 node A still believes that it is the leader. If it answered a read from its own memory, the value would be stale. Real systems therefore let the leader confirm with a majority that it is still in charge before it answers, or they rely on a time-limited lease.

**Where you meet it:** etcd (the store behind Kubernetes) and Consul use Raft, ZooKeeper uses a related protocol called Zab, and Kafka manages its cluster metadata with a Raft variant (KRaft). You will rarely implement consensus. You will often operate something that depends on it. And because each decision costs a round trip to a majority, systems use it for small, important facts, or split their data into many groups that each run their own.

### 7.4 Two-phase commit: atomic, but it can block

**Two-phase commit (2PC)** solves a different problem. Consensus lets several copies agree on the *same* thing. 2PC lets several participants with *different* data finish one transaction together: all commit or all abort. Example: the orders database and the stock database.

A **coordinator** leads the protocol:

```text
coordinator                 orders DB                   stock DB
    |---- prepare ------------>|                            |
    |---- prepare ----------------------------------------->|
    |                      does the work,               does the work,
    |                      writes it to disk,           writes it to disk,
    |                      keeps its locks              keeps its locks
    |<--- "yes, I can" --------|                            |
    |<--- "yes, I can" -------------------------------------|
    |  writes the decision COMMIT to its own log
    |---- commit ------------->| releases its locks         |
    |---- commit ------------------------------------------>| releases its locks
```

If one participant votes "no" or does not answer, the coordinator decides "abort". A "yes" is a binding promise: from then on the participant must be able to commit, even after a crash, and it may no longer decide alone.

**Its fatal flaw:** if the coordinator dies after everyone has voted yes, the participants are **blocked while holding their locks**. They may not abort, because the coordinator may have decided "commit" and told one of them. They may not commit, because it may have decided "abort". They wait until the coordinator is back.

PostgreSQL offers the participant's side as SQL. You can see the promise in `psql`:

```sql
BEGIN;
UPDATE accounts SET balance = balance - 80 WHERE id = 'A';
PREPARE TRANSACTION 'order-501';         -- phase 1: the "yes" vote, now stored on disk

SELECT gid, prepared FROM pg_prepared_xacts;   -- lists open promises

COMMIT PREPARED 'order-501';             -- phase 2, from any session; or ROLLBACK PREPARED
```

Between the two steps the row of account A stays locked, even if you close the session or restart the server. The feature is switched off by default (`max_prepared_transactions = 0`), because a forgotten prepared transaction holds its locks and stops `VACUUM` without end. To try it, set the value to 10 with `ALTER SYSTEM` and restart the server.

2PC is reasonable *inside* one product that controls all participants and makes its coordinator fault-tolerant. Spanner, for example, runs 2PC between groups that each use consensus internally. Between independent services it is a bad fit: every service must support it, all must be up at the same time, and the slowest one determines how long everybody's locks are held.

### 7.5 Sagas: several local commits and a way back

A **saga** replaces one large transaction by a sequence of small local ones. Each step commits immediately in its own service. If a later step fails, the saga runs **compensating transactions** for the finished steps, in reverse order.

| Step | Action | Compensation |
|---|---|---|
| 1. Payment | authorize 80 francs | void the authorization |
| 2. Stock | reserve one item | release the reservation |
| 3. Shipping | book a courier | cancel the booking |

```python
from collections.abc import Callable
from dataclasses import dataclass


@dataclass(frozen=True)
class Step:
    name: str
    action: Callable[[], None]
    compensate: Callable[[], None]


def run_saga(steps: list[Step]) -> bool:
    done: list[Step] = []
    for step in steps:
        try:
            step.action()
        except Exception as exc:
            print(f"{step.name} failed: {exc}")
            for finished in reversed(done):
                finished.compensate()
            return False
        done.append(step)
    return True


def no_capacity() -> None:
    raise RuntimeError("no courier available")


ok = run_saga([
    Step("payment", lambda: print("payment: authorize 80"), lambda: print("payment: void 80")),
    Step("stock", lambda: print("stock: reserve 1"), lambda: print("stock: release 1")),
    Step("shipping", no_capacity, lambda: print("shipping: cancel")),
])
print("order confirmed" if ok else "order cancelled")
```

Output:

```text
payment: authorize 80
stock: reserve 1
shipping failed: no courier available
stock: release 1
payment: void 80
order cancelled
```

A real saga stores its progress in a database after each step, so that it can continue after a crash. The version above would forget everything.

**What you give up is isolation.** Between step 1 and the compensation, other users see that the money is reserved and the item is gone. A compensation is a new action, not an undo: you can refund a payment, but the customer sees two lines on the statement, and an e-mail cannot be unsent. Three design rules follow:

- Put steps that are hard to compensate at the end, for example the capture of the money or the e-mail.
- Make every step and every compensation idempotent, because after a timeout each may run twice.
- Compensations must succeed in the end. Retry them, and alert a human when they keep failing.

A saga can be led by one component that calls the others (**orchestration**), or each service can react to the events of the previous one (**choreography**). `foundations/06_distributed_systems.md` §4 compares them, and Week 4 returns to the topic.

### 7.6 The section in one minute

- **Consensus** (Raft, Paxos): copies agree on one history. A leader sends each entry to the followers; a majority of acknowledgements commits it. Two majorities always overlap, so a 2/3 split has only one side that can decide. Use odd numbers: 3 nodes survive 1 failure, 5 survive 2.
- **2PC**: different participants commit together. Prepare, vote, decide. If the coordinator dies after the votes, the participants are blocked and hold their locks.
- **Saga**: local commits plus compensations. No global locks and no isolation. This is exactly why microservice architectures favour sagas over distributed 2PC. Expect this to come up under Solution Architecture too — see Week 4.

---

## 8. Connecting to your own work

### 8.1 Payments: two paths, two choices

Bold.co payments is a genuinely good CAP story. Use it:

> "Payment processing forces the CAP conversation constantly. Authorization has to be CP — if I can't reach a quorum, I must decline rather than risk double-charging, because an incorrect authorization costs real money and a declined one costs a retry. But the webhook notification pipeline for those same events is deliberately AP: I'd rather deliver a notification twice than not at all, so it's at-least-once delivery with idempotency keys on the consumer side. Same system, opposite choices, because the cost of being wrong is asymmetric between the two paths."

**The terms, in case they ask.** *At-least-once delivery* means that the sender repeats a message until it is confirmed, so the receiver may get it twice. The *idempotency key* is a unique id in each message, which lets the receiver recognise the second copy and ignore it (`week1_databases/01_acid_and_isolation.md` §7).

**A follow-up you should expect:** "Would you really decline every payment when a dependency is down?" A good answer shows that this is a business decision with a price. Declining costs sales and annoys customers. Approving without a check costs money when the card has no funds. Card networks know both sides: with *stand-in processing*, the network answers for an issuer (the cardholder's bank) that cannot be reached, within limits agreed in advance. In CAP terms that is a deliberate choice of A with a cap on the possible loss. So the mature sentence is: "CP by default, and if the business wants availability, then with an amount limit and a reconciliation afterwards."

### 8.2 Middleware: budget for the inconsistency

And Headcount365:

> "The vendor-agnostic middleware was integrating external APIs I didn't control and couldn't make consistent. So the design accepted eventual consistency and invested in reconciliation instead — error-reconciliation workflows that detect and repair divergence. That's the practical shape of choosing A over C: you're not avoiding the inconsistency, you're budgeting to detect and fix it."

**Reconciliation** means comparing two systems record by record at regular intervals and repairing what differs. If the interviewer asks how it works, name the four parts: a list from each side for the same period, a key to match the records, rules for each kind of difference (missing here, missing there, different value), and a queue for the cases that a human must decide.

---

## 9. 🎯 The 90-second answer

**Q: "Explain the CAP theorem."**

> "CAP says that in a distributed system experiencing a network partition, you can't have both consistency and availability.
>
> I'd start by flagging that the popular 'pick two of three' framing is misleading. Partitions aren't something you choose — networks fail, that's a given. So P is mandatory for any real distributed system, and the actual statement is narrower: *when a partition occurs*, you choose between C and A. There's no meaningful 'CA' distributed system.
>
> Also, the C in CAP is linearizability — every read sees the latest write, as though there's one copy. That's a different thing from the C in ACID, which is about constraints. People conflate them constantly.
>
> Concretely: partition splits the cluster, a write arrives at a minority node. CP means refuse it — etcd, ZooKeeper, Spanner. AP means accept it and reconcile later — Cassandra, or the original Dynamo. And it's usually per-operation, not per-system: DynamoDB lets you ask for a strongly consistent read; Cassandra gives you R + W > N as a tunable knob.
>
> In practice I find PACELC more useful. It adds: *else*, when there's no partition, you're still choosing between latency and consistency. That's the trade-off you make every day — synchronous replication costs milliseconds on every write, async gives you stale replica reads. Partitions are rare; that latency decision is constant."

**Follow-ups to have ready:**

- *"Is Postgres CP or AP?"* → Single node: CAP doesn't apply. With sync replication it's PC/EC; with async replicas it's PC/EL, since you accept stale reads for latency. Only the primary accepts writes, so data never conflicts, but reads on a cut-off replica are stale and a failover can lose the last commits.
- *"What's the C in CAP vs the C in ACID?"* → CAP's C is linearizability, a distributed-systems ordering property. ACID's C is constraint satisfaction, a single-node integrity property. Unrelated despite sharing a letter.
- *"How do CP systems avoid split-brain?"* → Majority quorum. Two disjoint majorities can't coexist, so only one side can commit. Hence odd node counts.
- *"Does R + W > N give you linearizability?"* → Not quite. It guarantees that a read overlaps the latest confirmed write. Failed writes that reached one node, concurrent writes and clock-based conflict resolution still cause surprises. For compare-and-set you need consensus, for example Cassandra's lightweight transactions.
- *"What does a client know after a timeout?"* → Nothing. The write may be lost, done, or done later. Repeat it with an idempotency key.
- *"What's eventual consistency, and is it good enough?"* → Replicas converge if writes stop. Usually too weak a guarantee on its own — most apps actually need read-your-writes and monotonic reads, which are cheap to add and prevent the bugs users actually notice.
- *"Why not 2PC across microservices?"* → Coordinator failure blocks participants holding locks. Sagas with compensating transactions trade atomicity for availability, which is the right trade at service boundaries.

---

## 10. Self-check

1. Why is "pick two of three" a misleading description of CAP?
2. What exactly does the C in CAP mean, and how does it differ from ACID's C?
3. What does the A in CAP guarantee — and what does it *not* guarantee?
4. Give the PACELC classification of Postgres with async replicas, and justify it.
5. In Cassandra with N=3, give an R/W pair that's strongly consistent and one that isn't.
6. Why does a 4-node cluster tolerate no more failures than a 3-node one?
7. A user updates their profile and immediately sees the old value. Which consistency model was violated, and what's the cheapest fix?
8. Why do microservices prefer Sagas to 2PC?
9. What can you lose when an async replica is promoted after the primary dies — and what does synchronous replication cost?
10. How do you guarantee read-your-writes with replicas using LSNs?
11. Why does `R + W > N` not give full linearizability?
12. A five-node Raft cluster splits 2/3 and the leader is on the side with two nodes. What happens to writes on each side, and what happens when the network heals?
13. A commit with synchronous replication hangs, and the client gives up. Was the transaction committed?
14. Why can last-write-wins lose a write that the client saw confirmed?

<details markdown="1">
<summary><strong>Answers</strong></summary>

**1.** It suggests that partition tolerance is optional. Networks fail whether you want it or not, so any system with more than one node must deal with partitions. The real choice is between consistency and availability, and only while a partition lasts. (§2.1)

**2.** It means linearizability: once a write is confirmed, every later read on any node returns it or something newer, as if there were one copy. ACID's C means that declared constraints hold after each transaction. One is about the freshness of copies, the other about rules in the data. (§1.3)

**3.** Every request to a node that has not failed gets a non-error answer. It does not guarantee that the answer is current, says nothing about how fast it comes, and is not the same as the uptime percentage in an SLA. (§1.4)

**4.** PC/EL. Only the primary accepts writes, so a partition cannot create conflicting data. In normal operation commits do not wait for the replicas, which is the choice for latency, and replicas may serve stale reads. The caveat: failover can lose confirmed commits. (§4.3)

**5.** W=2, R=2 is strongly consistent in Cassandra's terms: 4 > 3, so each read overlaps the latest confirmed write. W=1, R=1 is not: 2 is not greater than 3, and the read may ask a node the write has not reached. (§3.3)

**6.** A majority of 4 is 3, so only one node may fail. A majority of 3 is 2, so again one node may fail. The fourth node adds cost, and a 2/2 split stops the whole cluster. (§7.2)

**7.** Read-your-writes. The cheapest fix is to send that user's reads to the primary for a few seconds after a write. The precise one is to compare the write's LSN with the replica's replay position. (§5.5, §6.4)

**8.** With 2PC, all services must be up and hold locks until the coordinator decides, and a dead coordinator blocks them. A saga commits locally at each step and compensates on failure. The price is that intermediate states are visible. (§7.4, §7.5)

**9.** The commits that the replica had not received, although the clients were told "committed". Synchronous replication prevents this. It costs one network round trip per commit, and commits stop if no synchronous standby can be reached. (§6.3, §6.5)

**10.** After the commit, read `pg_current_wal_insert_lsn()` on the primary and keep it with the user's session. Before a read, check on the replica that `pg_last_wal_replay_lsn()` is at least that value, or use `WAIT FOR LSN` from PostgreSQL 19 on. Otherwise read from the primary. (§6.4)

**11.** The rule covers confirmed writes only. A write that failed after reaching one node can appear in some reads and not in others, a write in progress can be seen and then not seen, and concurrent writes are decided by clocks. (§3.3)

**12.** The old leader can store writes on two nodes only, so nothing it receives is committed, and its clients get timeouts. The three nodes elect a new leader with a higher term and continue. After healing, the old leader sees the higher term, steps down, deletes its uncommitted entries and copies the new ones. (§7.3)

**13.** On the primary, yes: the commit record is in the local WAL, and only the wait for the standby was cancelled. Whether it survives a failover is unknown. The client must treat the result as unknown and repeat the request with an idempotency key. (§6.6)

**14.** It keeps the version with the higher timestamp and deletes the other, even if both were confirmed. Because clocks differ, the deleted one may even be the one that was really written later. (§3.4)

</details>

**Tomorrow: indexes — the mechanical foundation for Day 4's `EXPLAIN ANALYZE`, which is the other item the interviewer named.**
