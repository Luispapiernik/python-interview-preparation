# Day 39 — Graphs: BFS, DFS, Topological Sort & Shortest Paths

> **Graphs are the closest algorithm topic to your actual job.** Service dependency graphs, DAG pipelines (you ran PySpark at Guane — Spark's execution plan *is* a DAG), task schedulers, IoT device meshes. Answer graph questions with that framing and you're simultaneously doing the Project Track's job: spending evidence.

---

## 1. Representation — the first thing you say

```python
from collections import defaultdict
graph: dict[int, list[int]] = defaultdict(list)
for u, v in edges:
    graph[u].append(v)
    graph[v].append(u)        # omit for directed
```

**Adjacency list** (dict of lists): O(V+E) space, iterate neighbors cheaply — the default. **Adjacency matrix**: O(V²) space, O(1) edge lookup — only for dense graphs or when the problem hands you one. **A grid is a graph** where neighbors are computed, not stored — say this explicitly when given a matrix problem; it reframes islands/maze problems instantly.

Interview opener, verbatim: "I'll build an adjacency list with a defaultdict — O(V+E) space. Is the graph directed? Can there be cycles? Disconnected components?" Three questions, all of which change the algorithm.

---

## 2. BFS vs DFS — the one decision that matters

| | BFS | DFS |
|---|---|---|
| structure | `deque` | recursion or explicit stack |
| finds | **shortest path (unweighted)** | any path; structure; cycles |
| memory | O(frontier width) | O(depth) |
| use when | "minimum steps", "nearest", levels | "exists a path", connected components, topo sort, backtracking |

```python
def bfs_shortest(graph, start, goal) -> int:
    q, seen = deque([(start, 0)]), {start}
    while q:
        node, dist = q.popleft()
        if node == goal: return dist
        for nb in graph[node]:
            if nb not in seen:
                seen.add(nb)              # mark when ENQUEUEING, not when popping
                q.append((nb, dist + 1))
    return -1
```

**The bug interviewers watch for:** marking visited on *pop* instead of on *enqueue* — a node gets queued once per incoming edge (O(E) queue entries instead of O(V)), and if the popped duplicates aren't skipped, each one is expanded again and the work grows with the number of *paths* — exponential on layered, dense graphs. Say the rule out loud as you type it.

**DFS, both forms:**

```python
def dfs_rec(graph, node, seen=None):
    seen = seen if seen is not None else set()      # NOT seen=set() — mutable default!
    seen.add(node)
    for nb in graph[node]:
        if nb not in seen:
            dfs_rec(graph, nb, seen)
    return seen

def dfs_iter(graph, start):
    seen, stack = set(), [start]
    while stack:
        node = stack.pop()
        if node in seen: continue
        seen.add(node)
        stack.extend(nb for nb in graph[node] if nb not in seen)
    return seen
```

The mutable-default trap *inside a graph problem* is a two-for-one: they get to check Week 2 knowledge. Don't hand it to them.

**Number of islands — the grid classic (know cold):** scan cells; every unvisited `'1'` is a new island — flood-fill it (DFS/BFS), counting starts. O(rows×cols). Variants: max area, rotting oranges (**multi-source BFS**: seed the queue with *all* rotten cells at distance 0 — the idiom for "spreads from many points"), walls and gates.

---

## 3. Topological sort — the DAG interview (and the real world)

**When:** "courses with prerequisites", "build order", "task dependencies". Only DAGs have topological orders; **finding out whether one exists = cycle detection.**

**Kahn's algorithm (BFS by in-degree) — prefer it live, it's harder to get wrong:**

```python
def topo_order(n: int, edges: list[tuple[int, int]]) -> list[int]:
    graph, indeg = defaultdict(list), [0] * n
    for pre, course in edges:
        graph[pre].append(course)
        indeg[course] += 1
    q = deque(i for i in range(n) if indeg[i] == 0)   # no prerequisites
    order = []
    while q:
        node = q.popleft()
        order.append(node)
        for nb in graph[node]:
            indeg[nb] -= 1
            if indeg[nb] == 0:
                q.append(nb)
    return order if len(order) == n else []           # shortfall ⟺ cycle
```

**The `len(order) < n ⟺ cycle` argument:** a cycle's nodes can never reach in-degree 0 — each waits on another member of the cycle. Clean, and it doubles as your cycle-detection answer for directed graphs. (DFS alternative: three colors — white/gray/black; a gray→gray edge is a back edge = cycle. For *undirected* cycle detection: any visited neighbor that isn't your parent.)

**Real-world bridge (say it):** "This is exactly what Airflow does with task DAGs, what `terraform graph` does with resources, and what pip does with dependencies — and the cycle-detection failure mode is the 'circular import' every Python dev has met."

---

## 4. Weighted graphs — Dijkstra is the ceiling in Python interviews

**Unweighted → BFS. Weighted, non-negative → Dijkstra.** Greedy + min-heap: always settle the nearest unsettled node.

```python
import heapq
def dijkstra(graph: dict[int, list[tuple[int, int]]], start: int) -> dict[int, int]:
    dist = {start: 0}
    pq = [(0, start)]                       # (distance, node)
    while pq:
        d, node = heapq.heappop(pq)
        if d > dist.get(node, float("inf")):   # stale entry — skip (lazy deletion)
            continue
        for nb, w in graph[node]:
            nd = d + w
            if nd < dist.get(nb, float("inf")):
                dist[nb] = nd
                heapq.heappush(pq, (nd, nb))
    return dist
```

O((V+E) log V). **The lazy-deletion line is the senior detail:** `heapq` can't decrease-key, so we push duplicates and skip stale pops — cheaper and simpler than an indexed heap; be ready to explain why that's correct (first pop of a node is always its final distance, because edge weights are non-negative). Which is also *why Dijkstra fails on negative weights* — one sentence: "the greedy 'settled' claim breaks; you'd use Bellman-Ford (O(VE)), which also detects negative cycles."

Awareness tier (name, don't implement): **A*** = Dijkstra + admissible heuristic; **Union-Find** for dynamic connectivity/Kruskal — know `find` with path compression + union by rank gives near-O(1) amortized; **Floyd-Warshall** all-pairs O(V³).

---

## 5. Recognition table

| Problem phrase | Algorithm |
|---|---|
| "minimum number of steps/moves" | BFS |
| "spreads from multiple sources simultaneously" | multi-source BFS |
| "can task order exist" / "prerequisites" | topological sort (Kahn) |
| "cheapest path, weighted" | Dijkstra (non-negative) |
| "islands / connected regions in a grid" | flood fill (DFS/BFS) |
| "are these connected / merge groups over time" | Union-Find |
| "circular dependency?" | cycle detection (colors / Kahn shortfall) |
| "word ladder / state transformation" | BFS over implicit state graph |

The last row is the deep one: **the graph is often implicit.** Word-ladder nodes are words, edges are one-letter changes; puzzle states, `(node, keys_held)` states, currency-exchange rates — modelling the state space *is* the problem. If you can say "the graph here is the state space, and I'll BFS it", hard problems collapse.

---

## 6. Self-check

1. Adjacency list vs matrix: space, edge lookup, and when each wins.
2. Why must BFS mark visited at enqueue time? What goes wrong on pop-marking?
3. BFS vs DFS memory profiles — which explodes on wide graphs, which on deep ones?
4. Walk Kahn's algorithm; prove `len(order) < n` implies a cycle.
5. Directed cycle detection with DFS colors — what does a gray→gray edge mean?
6. In Dijkstra, why is lazy deletion (skip stale pops) correct? Why do negative weights break it, and what replaces it?
7. Multi-source BFS: what changes vs normal BFS and for which problems?
8. Number of islands: complexity, and why flood fill never double-counts.
9. Undirected cycle detection: why the "visited neighbor that isn't parent" rule?
10. Give a real system from your own work that is a DAG problem, and name the algorithm that runs under it.

**Q: "How would you find the shortest path between two nodes?"**
→ "First question: are edges weighted? Unweighted, it's plain BFS — the frontier expands in distance order, so first arrival is shortest, O(V+E). Non-negative weights, Dijkstra with a min-heap, O((V+E) log V) — in Python I push duplicates and skip stale pops since heapq has no decrease-key. Negative weights, Bellman-Ford. And if it's a huge graph with a good distance estimate — road maps — A* cuts the explored space with a heuristic. The graph is often implicit: for something like word-ladder I BFS over the state space rather than a stored graph."
