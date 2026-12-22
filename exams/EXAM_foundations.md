# Foundations Checkpoint Exam — The From-Scratch Layer

**Time: 2 hours. No notes. Answer out loud first, then write.**
**Total: 100 points.** Target ≥ 80 before starting Week 1 — everything later assumes this layer is solid. Below 80: redo the specific chapter, not the whole track.

---

## Section A — Machines and memory (25 pts)

**A1. (5 pts)** Recite the memory hierarchy with rough latencies from registers to cross-region network. State the two ratios that drive caching (RAM against SSD) and locality (a call inside one data centre against a cross-region call), and one design choice that each ratio justifies.

**A2. (5 pts)** Define process and thread in full standard form. What exactly do threads share, and derive one benefit and one danger directly from that sharing.

**A3. (5 pts)** Define race condition, give the `counter += 1` interleaving concretely, and name the form the same anomaly takes in a database, plus the fix in each case (threads, database).

**A4. (5 pts)** Define virtual memory, page, page fault, and thrashing. What are RSS vs virtual size, and which one do you alert on?

**A5. (5 pts)** Why does `write()` returning not guarantee durability? Name the mechanism databases use to close this gap and the rule it obeys, and map Atomicity, Durability, and Isolation to the two raw problems behind them: a crash in the middle of a write, and concurrent writers that interleave.

---

## Section B — Representation and networks (25 pts)

**B1. (5 pts)** Why does `0.1 + 0.2 != 0.3`? State the professional rules for float comparison and for money, with the representation reasoning for each.

**B2. (5 pts)** Distinguish character set from encoding. Define code point and UTF-8's three winning properties, and state the boundary rule with the two failure modes it prevents.

**B3. (5 pts)** State the hashable contract, and the two additional properties that make a hash cryptographic. Give one system or data structure built on each of the two tiers.

**B4. (5 pts)** Recite IP's four-word failure list. Map each of TCP's mechanisms (sequence numbers, ACK/retransmit, windows) to the failures it answers, and state the two things TCP does *not* promise even when the connection works.

**B5. (5 pts)** Derive the cost, in round trips (RTT) and in milliseconds, of a fresh cross-region HTTPS request (TLS 1.3, RTT = 100 ms, DNS already cached), and name the practice it justifies. Then: flow control vs congestion control — who does each protect?

---

## Section C — Databases and distribution (30 pts)

**C1. (6 pts)** Derive the B-tree from the problem "find one row in a billion": the trick, the resulting height, and two properties (range scans, left-prefix rule) that fall out of sortedness. Why does every index tax writes?

**C2. (6 pts)** State the WAL rule and derive four consequences from it (fast commits, crash recovery, cheap rollback, replication).

**C3. (6 pts)** Explain MVCC mechanically (versions, snapshot, visibility). Derive Read Committed vs Repeatable Read from snapshot timing, and state what SSI adds and which anomaly it uniquely catches.

**C4. (6 pts)** Prove exactly-once delivery impossible via Two Generals, list the delivery-semantics menu, and give the exactly-once-*effect* construction precisely (where does the key live, what enforces it).

**C5. (6 pts)** Recite the consistency ladder (linearizability → eventual) with one-sentence definitions, and place: an account balance, a product page, a social feed. Then state CAP honestly and PACELC's addition.

---

## Section D — Python's execution model (20 pts)

**D1. (5 pts)** Walk the CPython pipeline (four stages), defining code object, frame, and function object. When are default arguments evaluated, and what trap follows?

**D2. (5 pts)** Define call-by-object-reference (also called *call by object sharing*) with the mutation-vs-rebinding demonstration. Explain the aliasing consequence and the `is` vs `==` rule with the interning caveat.

**D3. (5 pts)** Recite LEGB and the compile-time-locality rule; explain an UnboundLocalError mechanically. Show the closure lambda-loop trap and both fixes.

**D4. (5 pts)** Iterable vs iterator vs generator, standard definitions. Map `with`, `for`, `x[k]`, and `x + y` to their protocols, and give the full attribute-lookup order.

---

## Scoring

| Range | Verdict |
|---|---|
| 90–100 | The foundation is real. Start Week 1. |
| 80–89 | Start Week 1; re-drill the missed items this week. |
| 65–79 | Redo the specific chapters you missed — they are load-bearing. |
| < 65 | Redo the track. Weeks 1–7 will silently assume all of this. |

**Hard rule:** C4 (exactly-once) and A3 (race conditions) must be *fluent* — they are the two ideas this entire program re-teaches in five costumes each (the same problem in threads, SQL, queues, webhooks and so on). If either was shaky, work through the two tables under "Retention rule" at the end of the answer key before moving on.

**Answers: `exams/EXAM_foundations_ANSWERS.md`.** Each answer contains a model answer, the reasoning, a point-by-point marking list and the section to re-read.
