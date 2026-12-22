# Day 39 — Graphs: BFS, DFS, Topological Sort & Shortest Paths

> **Graphs are the closest algorithm topic to your actual job.** Service dependency graphs, pipelines of tasks (you ran PySpark at Guane, and Spark's execution plan *is* a graph without cycles), task schedulers, IoT device meshes. Answer graph questions with that framing and you're simultaneously doing the Project Track's job: spending evidence.

**How to use this chapter.** Each section starts with a problem, explains one idea, shows it running and derives its cost. Then come practice problems. Work on a problem for 15 to 20 minutes before you open the hints, and open them one at a time. The code blocks build on each other and imports are written once, so keep one file open and add each block to it.

**The map of the chapter.** Almost every graph question is one of these four:

| Question | Tool | Section |
|---|---|---|
| What can I reach, and in how many steps? | BFS or DFS | §2 |
| In which order can I do things that depend on each other? | topological sort | §3 |
| What is the cheapest way, when steps have different costs? | Dijkstra | §4 |
| Which things belong together, while connections are added? | Union-Find | §5 |

---

## 1. Representation — the first thing you say

### 1.1 What a graph is

Your payment API is slow, and you want to know which services could be the cause. The API calls `auth` and `ledger`. Both read from `db`. The ledger also writes to `queue`. A list can't express "who calls whom". A graph can:

```text
            ┌──► auth ─────┐
   api ─────┤              ▼
            └──► ledger ─► db
                   │
                   └─────► queue
```

A **graph** is a set of **nodes** (also called *vertices*: the services) and **edges** (the connections). The words you need:

| Word | Meaning | In the picture |
|---|---|---|
| directed / undirected | an edge has a direction, or works both ways | directed: `api` calls `auth`, not the reverse |
| neighbour | a node you reach with one edge | neighbours of `ledger`: `db`, `queue` |
| path | a chain of edges, following their direction | `api → ledger → db` |
| cycle | a path that comes back to its start | none here |
| connected component | in an undirected graph: a group of nodes that can all reach each other | ignoring directions, one component |
| in-degree | number of edges that arrive at a node | `db`: 2, `api`: 0 |
| weighted | each edge has a number: cost, time, distance | not here |

In complexity formulas, **V** is the number of nodes and **E** the number of edges. A tree is a special graph: connected, without cycles, with exactly V − 1 edges. If you walk a tree from parents to children, you can't visit a node twice. In a graph you can, and most graph bugs come from there.

### 1.2 Three ways to store it

Interview inputs usually give you an **edge list**: `[("api", "auth"), ("api", "ledger"), …]`. It is a bad form to work with, because finding the neighbours of one node means reading all edges, O(E). So the first step is nearly always to build an **adjacency list**: a dict from each node to the list of its neighbours.

```python
from collections import defaultdict


def build_graph(edges: list[tuple[str, str]], directed: bool = True) -> dict[str, list[str]]:
    graph: defaultdict[str, list[str]] = defaultdict(list)
    for u, v in edges:
        graph[u].append(v)
        if directed:
            graph[v]                     # reading creates an empty list, so v exists as a key
        else:
            graph[v].append(u)           # undirected: store the edge in both directions
    return dict(graph)


CALLS = [("api", "auth"), ("api", "ledger"), ("auth", "db"), ("ledger", "db"), ("ledger", "queue")]
services = build_graph(CALLS)
print(services)
```

```text
{'api': ['auth', 'ledger'], 'auth': ['db'], 'ledger': ['db', 'queue'], 'db': [], 'queue': []}
```

The third form is an **adjacency matrix**: a table with one row and one column per node, where `m[u][v]` is 1 if there is an edge from u to v.

| | Adjacency list | Adjacency matrix |
|---|---|---|
| Space | O(V + E): one list per node, one entry per edge (two if undirected) | O(V²): one cell per *possible* edge |
| Visit all neighbours of u | O(number of neighbours) | O(V): read the whole row |
| "Is there an edge u → v?" | O(number of neighbours), or O(1) with sets | O(1) |
| Choose it when | almost always | the graph is *dense* (E near V²), or the problem gives you one |

An example with numbers: 100,000 customers with 10 transfers each. The list has 1 million entries. The matrix has 10 billion cells, and 99.99 % of them are 0.

⚠️ **The `defaultdict` trap.** Reading a missing key creates it. Inside `for node in graph:` a read like `graph[other]` can therefore add a key while you iterate, and Python raises `RuntimeError: dictionary changed size during iteration`. Two safe ways: create all keys first and return a plain `dict`, as above, or read with `graph.get(node, [])`.

### 1.3 A grid is a graph

Many problems give a matrix of cells: land and water, free floor and walls. **A grid is a graph** where the neighbours are computed, not stored. Each cell is a node, and it is connected with the cells above, below, left and right. Say this explicitly when you get a matrix problem, because then all the tools of this chapter apply.

```python
from collections.abc import Iterator

Cell = tuple[int, int]


def around(row: int, col: int, rows: int, cols: int) -> Iterator[Cell]:
    for dr, dc in ((1, 0), (-1, 0), (0, 1), (0, -1)):        # down, up, right, left
        r, c = row + dr, col + dc
        if 0 <= r < rows and 0 <= c < cols:                  # stay on the grid
            yield r, c


print(list(around(0, 0, 3, 3)))
```

```text
[(1, 0), (0, 1)]
```

A grid with R rows and C columns has V = R·C nodes and fewer than 2·R·C connections, because each cell has at most four neighbours and each connection is shared by two cells. So O(V + E) is O(R·C). The bounds check matters in Python: `grid[-1][0]` is not an error. It silently reads the last row.

### 1.4 The questions to ask

🎯 Interview opener, verbatim: "I'll build an adjacency list with a defaultdict — O(V+E) space. Is the graph directed? Can there be cycles? Disconnected components?" Each answer changes the algorithm:

- **Directed?** Decides whether you store each edge once or twice, and which cycle check is right (§3.4 and §3.5).
- **Cycles?** Decides whether a topological order exists. You need a `seen` set in any case, unless the graph is a tree.
- **Disconnected?** Then one traversal from one start does not see everything. You need an outer loop over all nodes.
- **Weighted?** Decides between BFS and Dijkstra.
- And, as always, the size. A deep graph breaks recursion in Python (§2.4).

### 1.5 The section in one minute

A graph is nodes plus edges. Convert the edge list to an adjacency list, a dict of lists: O(V + E) space, and neighbours are cheap to visit. A matrix costs O(V²) and is only good for dense graphs or many "is there an edge" questions. A grid is a graph with computed neighbours. Ask: directed, cycles, disconnected, weighted, how large.

---

## 2. BFS vs DFS — the one decision that matters

### 2.1 The problem: visit everything once

A request arrives at `api`. Which services can it touch? You must follow edges from node to node, and some nodes can be reached in several ways: `db` through `auth` and through `ledger`. Two rules solve this. Remember which nodes you have already seen. Keep a collection of nodes that you have found but not yet processed.

The only difference between the two traversals is which node you take next from that collection:

- **BFS** (*breadth-first search*) takes the **oldest**, with a queue. It visits the graph in rings: all nodes one step away, then all nodes two steps away.
- **DFS** (*depth-first search*) takes the **newest**, with a stack or with recursion. It follows one path to its end and then goes back.

### 2.2 BFS: the shortest path in steps

*Problem.* Return the smallest number of edges from `start` to `goal`, or −1 if there is no path.

```python
from collections import deque


def bfs_shortest(graph: dict[str, list[str]], start: str, goal: str) -> int:
    q, seen = deque([(start, 0)]), {start}
    while q:
        node, dist = q.popleft()
        if node == goal:
            return dist
        for nb in graph[node]:
            if nb not in seen:
                seen.add(nb)              # mark when ENQUEUEING, not when popping
                q.append((nb, dist + 1))
    return -1


print(bfs_shortest(services, "api", "queue"), bfs_shortest(services, "db", "api"))
```

```text
2 -1
```

| Step | popped | new neighbours | queue afterwards |
|---|---|---|---|
| 1 | api, 0 | auth, ledger | (auth, 1) (ledger, 1) |
| 2 | auth, 1 | db | (ledger, 1) (db, 2) |
| 3 | ledger, 1 | queue (`db` is already seen) | (db, 2) (queue, 2) |
| 4 | db, 2 | none | (queue, 2) |
| 5 | queue, 2 | goal: return 2 | |

**Why is the first arrival the shortest?** The invariant: *the distances in the queue never decrease from front to back, and they differ by at most 1.* At the start there is only a 0. When you pop distance d, you append only d + 1, and everything already in the queue is d or d + 1. So all nodes at distance d are processed before any node at distance d + 1. A node is therefore found first by a shortest path.

**To return the path itself**, store for each node where you came from, and walk back from the goal. The dict replaces `seen`:

```python
def bfs_path(graph: dict[str, list[str]], start: str, goal: str) -> list[str]:
    came_from: dict[str, str | None] = {start: None}
    q = deque([start])
    while q:
        node = q.popleft()
        if node == goal:
            path: list[str] = []
            step: str | None = goal
            while step is not None:
                path.append(step)
                step = came_from[step]
            return path[::-1]            # collected backwards
        for nb in graph[node]:
            if nb not in came_from:
                came_from[nb] = node
                q.append(nb)
    return []


print(bfs_path(services, "api", "queue"))
```

```text
['api', 'ledger', 'queue']
```

Don't put the whole path into each queue entry. Copying it at every step costs O(V) time and memory per node.

### 2.3 The bug interviewers watch for

**Marking visited on *pop* instead of on *enqueue*.** Between the moment a node is added and the moment it is popped, other nodes can add it again. This program counts the queue entries on a graph of layers with 3 nodes each, where every node points to all 3 nodes of the next layer:

```python
def queue_entries(layers: int, mark_on_enqueue: bool) -> int:
    nxt = {(i, j): [(i + 1, k) for k in range(3)] if i + 1 < layers else []
           for i in range(layers) for j in range(3)}
    q, seen, entries = deque([(0, 0)]), {(0, 0)}, 1
    while q:
        node = q.popleft()
        seen.add(node)
        for nb in nxt[node]:
            if nb not in seen:
                if mark_on_enqueue:
                    seen.add(nb)
                q.append(nb)
                entries += 1
    return entries


for layers in (3, 6, 12):
    print(layers, "layers:", queue_entries(layers, True), "vs", queue_entries(layers, False))
```

```text
3 layers: 7 vs 13
6 layers: 16 vs 364
12 layers: 34 vs 265720
```

In the wrong version, a node enters the queue once for every *path* that leads to it, and the number of paths triples with each layer. The answer is still correct, so small tests pass. The time is exponential.

If you do mark on pop, you must also skip a popped node that is already marked (`if node in seen: continue`). Then each node is expanded once, but the queue can still hold O(E) entries instead of O(V). Marking on enqueue avoids both. Say the rule out loud as you type it.

### 2.4 DFS, both forms

*Problem.* Return all nodes that can be reached from a start.

```python
def dfs_rec(graph: dict[str, list[str]], node: str, seen: set[str] | None = None) -> set[str]:
    seen = seen if seen is not None else set()      # NOT seen=set() — mutable default!
    seen.add(node)
    for nb in graph[node]:
        if nb not in seen:
            dfs_rec(graph, nb, seen)
    return seen


def dfs_iter(graph: dict[str, list[str]], start: str) -> set[str]:
    seen: set[str] = set()
    stack = [start]
    while stack:
        node = stack.pop()
        if node in seen:                 # it can be on the stack more than once
            continue
        seen.add(node)
        stack.extend(nb for nb in graph[node] if nb not in seen)
    return seen


print(sorted(dfs_rec(services, "ledger")), sorted(dfs_iter(services, "ledger")))
```

```text
['db', 'ledger', 'queue'] ['db', 'ledger', 'queue']
```

The recursive call sequence for `api`: enter api → enter auth → enter db → leave db → leave auth → enter ledger → (db is seen) → enter queue → leave queue → leave ledger → leave api. **The nodes that are entered but not yet left are exactly the current path from the start.** Remember this sentence. It is the reason why DFS can find cycles (§3.4).

Three details:

- **The mutable default.** Python creates a default value once, when the function is defined. With `seen=set()`, the second call of the function would start with the nodes of the first call, and miss them. The mutable-default trap *inside a graph problem* is a two-for-one: they get to check Week 2 knowledge. Don't hand it to them.
- **The recursion limit.** Python stops at about 1,000 nested calls with a `RecursionError`. A chain of 1,000 nodes, or one long island in a grid, is enough. Use the iterative form when the depth is not known to be small.
- **Mark on pop is right here.** To visit in a true depth-first order, a node must count as visited when you start with it, not when you find it. (The iterative form goes through the neighbours from last to first. Use `reversed` if you need the same order as the recursion.) The price is a stack of up to O(E) entries. If you need only reachability, not the order, you can mark on push and get O(V).

### 2.5 The cost, derived

Both traversals process each node once: V steps. When a node is processed, its neighbour list is read once. Over all nodes, that is the total length of all lists, which is E (or 2E if undirected). **Time: O(V + E).** Don't multiply V by E: the lists are not all read for every node.

**Space: O(V)** for `seen`. On top of that, BFS holds the *frontier*, the nodes found but not processed. In a wide graph (one account with a million counterparties), this is nearly everything. Recursive DFS holds the current path. In a long chain, that is nearly everything.

| | BFS | DFS |
|---|---|---|
| structure | `deque` | recursion or explicit stack |
| finds | **shortest path (unweighted)** | any path; structure; cycles |
| memory besides `seen` | O(frontier width) | O(depth); the iterative form up to O(E) |
| use when | "minimum steps", "nearest", levels | "exists a path", connected components, topological sort (§3), backtracking (Day 40) |

If the question only asks *what* is reachable, both are right. Take the one you write without errors.

### 2.6 Connected components: number of islands

*Problem.* A grid contains `"1"` (land) and `"0"` (water). An island is a group of land cells connected horizontally or vertically. Count the islands. This is the grid classic: know it cold.

One traversal finds one island. So scan all cells. Every land cell that was not visited yet belongs to a new island: count it, and visit the whole island, so that it is never counted again. Marking a complete region like this is called **flood fill**.

```python
def num_islands(grid: list[str]) -> int:
    if not grid:
        return 0
    rows, cols = len(grid), len(grid[0])
    seen: set[Cell] = set()
    islands = 0
    for r in range(rows):
        for c in range(cols):
            if grid[r][c] != "1" or (r, c) in seen:
                continue
            islands += 1                 # an unvisited land cell: a new island
            seen.add((r, c))
            stack = [(r, c)]
            while stack:
                cell = stack.pop()
                for nb in around(*cell, rows, cols):
                    if grid[nb[0]][nb[1]] == "1" and nb not in seen:
                        seen.add(nb)
                        stack.append(nb)
    return islands


print(num_islands(["11000",
                   "11000",
                   "00100",
                   "00011"]), num_islands([]))
```

```text
3 0
```

Trace: the scan reaches (0,0) first, counts 1 and marks the four cells of the left block. The next three land cells are already seen. (2,2) is new: 2. Its neighbours are all water, because diagonal contact does not count. (3,3) is new: 3, and it marks (3,4).

**Why nothing is counted twice:** the inner loop marks *all* cells that are connected with the first one. So a later unmarked land cell can't belong to a counted island. **Cost:** each cell is scanned once, pushed at most once, and has at most four neighbours: O(R·C) time and space. Some solutions overwrite the visited land with `"0"` to save the set. That destroys the caller's data, so ask first.

### 2.7 Multi-source BFS

Sometimes something spreads from several places at once. The solution is not one BFS per source. **Put all sources into the queue at distance 0**, then run a normal BFS. The invariant of §2.2 still holds, so every cell gets its distance to the *nearest* source. You can picture an extra node connected with all sources. The cost stays O(V + E), for any number of sources.

### 2.8 Problems

#### Problem 2-A: The largest island

Same grid of `"1"` and `"0"`. Return the number of cells of the largest island, or 0 if there is no land.

`["110", "010", "001"]` → 3. `["00"]` → 0.

<details markdown="1">
<summary><strong>Hints</strong> (read one, then try again)</summary>

**Hint 1.** You already visit each island completely, exactly once. What else can you do during that visit?

**Hint 2.** Count the cells that you pop from the stack for this island, and keep the maximum.

</details>

<details markdown="1">
<summary><strong>Solution</strong></summary>

```python
def largest_island(grid: list[str]) -> int:
    rows, cols = len(grid), len(grid[0]) if grid else 0
    seen: set[Cell] = set()
    best = 0
    for r in range(rows):
        for c in range(cols):
            if grid[r][c] != "1" or (r, c) in seen:
                continue
            seen.add((r, c))
            stack, size = [(r, c)], 0
            while stack:
                cell = stack.pop()
                size += 1                # each cell is popped once
                for nb in around(*cell, rows, cols):
                    if grid[nb[0]][nb[1]] == "1" and nb not in seen:
                        seen.add(nb)
                        stack.append(nb)
            best = max(best, size)
    return best


print(largest_island(["110", "010", "001"]), largest_island(["00"]))
```

```text
3 0
```

O(R·C) time and space. `size` counts correctly because cells are marked when they are pushed, so no cell is popped twice.

</details>

#### Problem 2-B: Rotting oranges

A grid holds 0 (empty), 1 (fresh orange) and 2 (rotten orange). Every minute, each fresh orange directly next to a rotten one becomes rotten. After how many minutes is no fresh orange left? Return −1 if some orange never rots.

`[[2,1,1],[1,1,0],[0,1,1]]` → 4. `[[2,0,1]]` → −1. `[[0,2]]` → 0, because nothing is fresh at the start.

<details markdown="1">
<summary><strong>Hints</strong> (read one, then try again)</summary>

**Hint 1.** You could scan the whole grid once per minute. That is O((R·C)²) in the worst case. Which cells can really change in the next minute?

**Hint 2.** Only the neighbours of the oranges that became rotten in the last minute. That is a BFS frontier. How many starting points does it have?

**Hint 3.** Put all rotten oranges into the queue at minute 0. Count the fresh ones before you start, to know whether any is left.

</details>

<details markdown="1">
<summary><strong>Solution</strong></summary>

```python
def minutes_to_rot(grid: list[list[int]]) -> int:
    rows, cols = len(grid), len(grid[0])
    cells = [(r, c) for r in range(rows) for c in range(cols)]
    fresh = {(r, c) for r, c in cells if grid[r][c] == 1}
    q = deque((cell, 0) for cell in cells if grid[cell[0]][cell[1]] == 2)
    last = 0
    while q:
        cell, last = q.popleft()         # minutes come out in increasing order
        for nb in around(*cell, rows, cols):
            if nb in fresh:
                fresh.remove(nb)         # doubles as "seen", and the input stays unchanged
                q.append((nb, last + 1))
    return -1 if fresh else last


print(minutes_to_rot([[2, 1, 1], [1, 1, 0], [0, 1, 1]]), minutes_to_rot([[2, 0, 1]]), minutes_to_rot([[0, 2]]))
```

```text
4 -1 0
```

`last` ends with the time of the last popped orange, which is the largest distance. O(R·C) time and space. The common bug is to run a BFS from one rotten orange only, or to forget the −1 case.

</details>

#### Problem 2-C: Walls and gates

A floor plan contains `"."` (free), `"#"` (wall) and `"G"` (gate). For every cell, return the number of steps to the nearest gate: 0 for a gate, −1 for walls and for cells that can't reach a gate.

`["G..", "##.", "..."]` → `[[0, 1, 2], [-1, -1, 3], [6, 5, 4]]`.

<details markdown="1">
<summary><strong>Hints</strong> (read one, then try again)</summary>

**Hint 1.** One BFS from each free cell works, and costs O((R·C)²). Turn the question around: who can start the search instead?

**Hint 2.** Start from the gates, all at once. The first time you reach a cell, you know its distance to the nearest gate.

</details>

<details markdown="1">
<summary><strong>Solution</strong></summary>

```python
def gate_distances(plan: list[str]) -> list[list[int]]:
    rows, cols = len(plan), len(plan[0])
    dist = [[-1] * cols for _ in range(rows)]
    q: deque[Cell] = deque()
    for r in range(rows):
        for c in range(cols):
            if plan[r][c] == "G":
                dist[r][c] = 0
                q.append((r, c))
    while q:
        r, c = q.popleft()
        for nr, nc in around(r, c, rows, cols):
            if plan[nr][nc] == "." and dist[nr][nc] == -1:
                dist[nr][nc] = dist[r][c] + 1
                q.append((nr, nc))
    return dist


print(gate_distances(["G..", "##.", "..."]))
```

```text
[[0, 1, 2], [-1, -1, 3], [6, 5, 4]]
```

The result table is also the `seen` structure: −1 means "not reached". O(R·C). Write `[[-1] * cols for _ in range(rows)]`, not `[[-1] * cols] * rows`: the second form repeats a reference to *one* row, and a write to it appears in all rows.

</details>

### 2.9 The section in one minute

BFS takes the oldest node (queue) and visits in rings, so the first arrival is a shortest path when all edges count the same. DFS takes the newest (stack, recursion) and follows one path to the end. Both cost O(V + E), because each node is processed once and each neighbour list read once. In BFS, mark nodes when you enqueue them. Components: loop over all nodes and start a traversal at each unseen one. "Spreads from many points": put all sources into the queue at distance 0.

---

## 3. Topological sort — the DAG interview (and the real world)

### 3.1 The problem: an order that respects dependencies

You release five components. The database migration (0) must run before `auth` (1) and `ledger` (2). `api` (3) needs both of them. `reports` (4) needs the ledger. In which order do you deploy?

```text
        ┌──► 1 auth ────┐
   0 ───┤               ├──► 3 api
        └──► 2 ledger ──┘
                 │
                 └─────────► 4 reports
```

An edge `u → v` means "u must come before v". A **topological order** is a list of all nodes in which every edge points forward: `0, 1, 2, 3, 4` or `0, 2, 4, 1, 3`. Usually there are several.

If two components wait for each other, there is no such order. So a topological order exists only in a **DAG**, a *directed acyclic graph*: directed, and without cycles. **Finding out whether an order exists is the same as cycle detection.**

**When you hear** "courses with prerequisites", "build order", "task dependencies", "can everything be finished" → topological sort. In problem collections the classic is called *Course schedule*: given n courses and prerequisite pairs, return a valid order, or an empty list if it is impossible.

### 3.2 Kahn's algorithm

The idea is how you would do it by hand: do something that waits for nothing, cross it out, and look at what is free now. "Waits for nothing" means **in-degree 0**: no incoming edges. Prefer it live: it's harder to get wrong than the DFS version.

```python
def topo_order(n: int, edges: list[tuple[int, int]]) -> list[int]:
    graph: defaultdict[int, list[int]] = defaultdict(list)
    indeg = [0] * n
    for before, after in edges:
        graph[before].append(after)
        indeg[after] += 1
    q = deque(i for i in range(n) if indeg[i] == 0)   # no prerequisites
    order: list[int] = []
    while q:
        node = q.popleft()
        order.append(node)
        for nb in graph[node]:
            indeg[nb] -= 1                            # one prerequisite less
            if indeg[nb] == 0:
                q.append(nb)
    return order if len(order) == n else []           # shortfall ⟺ cycle


RELEASE = [(0, 1), (0, 2), (1, 3), (2, 3), (2, 4)]
print(topo_order(5, RELEASE), topo_order(3, [(0, 1), (1, 2), (2, 1)]))
```

```text
[0, 1, 2, 3, 4] []
```

| popped | in-degrees afterwards (0 1 2 3 4) | queue afterwards |
|---|---|---|
| start | 0 1 1 2 1 | 0 |
| 0 | 0 0 0 2 1 | 1, 2 |
| 1 | 0 0 0 **1** 1 | 2 (3 still waits for the ledger) |
| 2 | 0 0 0 0 0 | 3, 4 |
| 3 | no change | 4 |
| 4 | no change | empty: 5 of 5 done |

**Invariant:** `indeg[v]` is the number of prerequisites of v that are not yet in `order`. So a node enters the queue exactly when all its prerequisites are done, and every edge points forward in the result.

**Cost:** each node is queued once and each edge reduced once: O(V + E) time and space. The order of removal does not matter for correctness, so a stack works too. With a heap instead of the queue, you always take the smallest free number and get the first valid order in dictionary order. Each node goes through the heap once, so this costs O(V log V + E).

⚠️ Read the input carefully. Many statements give pairs as `[course, prerequisite]`, which is the edge in the reverse direction. Say "the edge goes from the prerequisite to the course" before you code.

### 3.3 Why a shortfall means a cycle

`len(order) < n ⟺ there is a cycle`. Both directions, in words you can say:

- **A cycle leads to a shortfall.** Each node of the cycle waits for the previous one. None of them can be the first to reach in-degree 0, so none is ever queued.
- **A shortfall means a cycle.** Take a node that was never output. It still has a prerequisite that was never output either. Go to that one, and repeat. The nodes are finite, so you must come back to a node you have seen. That is a cycle.

Nodes that are *behind* a cycle are missing too, although they are not part of it. So the missing nodes are not the cycle itself. To report the exact cycle, use the next method.

### 3.4 Directed cycles with DFS and three colours

In §2.4 we saw that the nodes entered but not left are the current path. Give them a colour:

- **white:** not visited yet;
- **gray:** entered, not finished: on the current path;
- **black:** finished, and everything reachable from it too.

An edge from the current node (gray) to a gray node leads back into the current path: a **back edge**, which closes a cycle. An edge to a black node is harmless: two paths that meet, like `db` in §1. A plain `seen` set can't distinguish these two cases. That is the typical bug: it reports a cycle for `api → auth → db`, `api → ledger → db`.

```python
WHITE, GRAY, BLACK = 0, 1, 2


def has_cycle(graph: dict[str, list[str]]) -> bool:
    colour = dict.fromkeys(graph, WHITE)

    def visit(node: str) -> bool:
        colour[node] = GRAY
        for nb in graph[node]:
            if colour[nb] == GRAY:
                return True              # back into the current path
            if colour[nb] == WHITE and visit(nb):
                return True
        colour[node] = BLACK
        return False
    return any(colour[node] == WHITE and visit(node) for node in graph)


print(has_cycle(services), has_cycle({"a": ["b"], "b": ["c"], "c": ["a"]}))
```

```text
False True
```

O(V + E): black nodes are never visited again. DFS also gives a topological order: write down each node when it turns black, and reverse the list at the end. A node turns black only after everything that depends on it, so in the reversed list it comes before them.

### 3.5 Undirected cycles

In an undirected graph, every edge can be walked back, so from b you always see a, where you came from. That is not a cycle. The rule is therefore: **a visited neighbour that is not your parent means a cycle**, where the *parent* is the node from which you entered.

```python
def has_cycle_undirected(graph: dict[str, list[str]]) -> bool:
    seen: set[str] = set()
    for start in graph:
        if start in seen:
            continue
        seen.add(start)
        stack: list[tuple[str, str | None]] = [(start, None)]
        while stack:
            node, parent = stack.pop()
            for nb in graph[node]:
                if nb == parent:
                    continue
                if nb in seen:
                    return True          # a second way to reach nb
                seen.add(nb)
                stack.append((nb, node))
    return False


print(has_cycle_undirected(build_graph([("a", "b"), ("b", "c")], directed=False)),
      has_cycle_undirected(build_graph([("a", "b"), ("b", "c"), ("c", "a")], directed=False)))
```

```text
False True
```

Why does a second way prove a cycle? Both nodes already hang on the same visited tree, so there is a path between them. The new edge is a second connection, and the two together form a ring. (The code assumes at most one edge between two nodes.) A shortcut: a connected undirected graph with V nodes has no cycle exactly when it has V − 1 edges.

### 3.6 In real systems

🎯 **Real-world bridge (say it):** "This is what Airflow does with the tasks of a DAG, what Terraform does with resources, and what pip does when it installs dependencies before the packages that need them. And the circular import that every Python dev has met is the same cycle, found by a depth-first traversal."

The details behind that sentence, in case of a follow-up:

- **Airflow** (a scheduler for data pipelines) refuses a DAG file that contains a cycle, and starts a task when its upstream tasks are done.
- **Terraform** (creates cloud resources from configuration files) builds a graph of resources, works through it in dependency order, in parallel where possible, and stops with a `Cycle` error if there is one. `terraform graph` prints the graph as text.
- **pip** installs in topological order, but tolerates cycles between packages and breaks them somewhere.
- **Python imports** are a DFS. A module that is still being executed is gray. If another module imports from it at this moment, you get `ImportError: cannot import name … from partially initialized module … (most likely due to a circular import)`.
- **Spark** cuts a job into stages and starts a stage when the stages before it have written their output.

In production Python you don't write Kahn yourself. `graphlib.TopologicalSorter` is in the standard library since 3.9:

```python
from graphlib import CycleError, TopologicalSorter

needs = {"auth": {"db"}, "ledger": {"db"}, "api": {"auth", "ledger"}}     # node -> its PREREQUISITES
ts = TopologicalSorter(needs)
ts.prepare()                             # checks for cycles
while ts.is_active():
    ready = ts.get_ready()               # everything that can run now, in parallel
    print(sorted(ready))
    ts.done(*ready)

try:
    list(TopologicalSorter({"a": {"b"}, "b": {"a"}}).static_order())
except CycleError as error:
    print("cycle of length", len(error.args[1]) - 1)
```

```text
['db']
['auth', 'ledger']
['api']
cycle of length 2
```

Note the direction: its dict maps a node to what must come *before* it. `static_order()` returns the complete order at once. `error.args[1]` is the cycle as a list whose first and last nodes are equal. In an interview, mention the module, then offer to write the algorithm by hand.

### 3.7 Problems

#### Problem 3-A: Deployment waves

n components and pairs `(before, after)`. Components without open dependencies can be deployed at the same time, in one *wave*. Return the waves, each sorted, or an empty list if the dependencies are circular.

`n = 5`, the edges of §3.1 → `[[0], [1, 2], [3, 4]]`. `n = 2, [(0, 1), (1, 0)]` → `[]`. `n = 2, []` → `[[0, 1]]`.

<details markdown="1">
<summary><strong>Hints</strong> (read one, then try again)</summary>

**Hint 1.** In Kahn's algorithm, which nodes are in the queue at the very beginning? That is wave 1.

**Hint 2.** Process the queue level by level: handle everything that is in it now, and collect the newly free nodes for the next wave.

</details>

<details markdown="1">
<summary><strong>Solution</strong></summary>

```python
def waves(n: int, edges: list[tuple[int, int]]) -> list[list[int]]:
    graph: defaultdict[int, list[int]] = defaultdict(list)
    indeg = [0] * n
    for before, after in edges:
        graph[before].append(after)
        indeg[after] += 1
    wave = [i for i in range(n) if indeg[i] == 0]
    result: list[list[int]] = []
    while wave:
        result.append(sorted(wave))
        following: list[int] = []
        for node in wave:
            for nb in graph[node]:
                indeg[nb] -= 1
                if indeg[nb] == 0:
                    following.append(nb)
        wave = following
    return result if sum(map(len, result)) == n else []


print(waves(5, RELEASE), waves(2, [(0, 1), (1, 0)]), waves(2, []))
```

```text
[[0], [1, 2], [3, 4]] [] [[0, 1]]
```

A node is in wave k when its longest chain of prerequisites has k nodes, itself included. So the number of waves is the longest chain, and no plan can be faster than that, even with unlimited parallel workers. O(V + E), plus the sorting of the waves.

</details>

#### Problem 3-B: Report the circular dependency

Given a graph as a dict (every node is a key), return one cycle as a list whose first and last elements are equal, or an empty list if there is none.

`{"a": ["b"], "b": ["c"], "c": ["d", "b"], "d": []}` → `["b", "c", "b"]`. Note that `a` is not part of the cycle.

<details markdown="1">
<summary><strong>Hints</strong> (read one, then try again)</summary>

**Hint 1.** Kahn tells you that a cycle exists, but its missing nodes include nodes behind the cycle. Which algorithm knows the current path?

**Hint 2.** DFS with colours. Keep the gray nodes in a list, in order of entry.

**Hint 3.** When you meet a gray neighbour, the cycle is the part of the list from that neighbour to the end.

</details>

<details markdown="1">
<summary><strong>Solution</strong></summary>

```python
def find_cycle(graph: dict[str, list[str]]) -> list[str]:
    colour = dict.fromkeys(graph, WHITE)
    path: list[str] = []                 # the gray nodes, in order

    def visit(node: str) -> list[str]:
        colour[node] = GRAY
        path.append(node)
        for nb in graph[node]:
            if colour[nb] == GRAY:
                return path[path.index(nb):] + [nb]
            if colour[nb] == WHITE:
                cycle = visit(nb)
                if cycle:
                    return cycle
        path.pop()
        colour[node] = BLACK
        return []

    for node in graph:
        if colour[node] == WHITE:
            cycle = visit(node)
            if cycle:
                return cycle
    return []


print(find_cycle({"a": ["b"], "b": ["c"], "c": ["d", "b"], "d": []}), find_cycle(services))
```

```text
['b', 'c', 'b'] []
```

Trace: enter a, b, c. d is entered, finished, removed from the path. Then c → b, and b is gray at index 1 of `[a, b, c]`: the cycle is `[b, c]` plus b. O(V + E); `path.index` runs only once.

</details>

### 3.8 The section in one minute

A topological order lists all nodes so that every edge points forward. It exists exactly when the directed graph has no cycle. Kahn: count in-degrees, queue the zeros, remove a node, reduce its neighbours, queue new zeros. Fewer than n nodes in the output means a cycle, because the nodes of a cycle wait for each other. DFS alternative: three colours; an edge to a gray node is a back edge and therefore a cycle. Undirected graphs: a visited neighbour that isn't your parent. O(V + E). In real code: `graphlib.TopologicalSorter`.

---

## 4. Weighted graphs — Dijkstra is the ceiling in Python interviews

### 4.1 The problem: fewest steps is not cheapest

Money can be routed over several intermediate banks, and each transfer costs a fee:

```text
        4
   A ───────► B ──┐ 1
   │          ▲   ▼
 1 │        2 │   D
   ▼          │   ▲
   C ─────────┘   │ 5
   └──────────────┘
```

From A to B, BFS finds the direct edge: 1 step, cost 4. The route A → C → B has 2 steps and costs 3. BFS counts edges, so it is wrong as soon as edges have different costs. The cost of an edge is its **weight**.

**Unweighted → BFS. Weighted, non-negative → Dijkstra.**

### 4.2 The algorithm

BFS works because the queue delivers nodes in the order of their distance. With weights, a plain queue no longer does that. A **min-heap** does: it always gives you the smallest element (`week6_algorithms/02_hashmaps_heaps_stacks.md` §2). So **Dijkstra is BFS with a heap**: always take the unfinished node that is nearest to the start, and check whether the way through it improves its neighbours.

```python
import heapq

Weighted = dict[str, list[tuple[str, int]]]          # node -> [(neighbour, weight), ...]


def dijkstra(graph: Weighted, start: str) -> dict[str, int]:
    dist = {start: 0}                                # best distance known so far
    pq = [(0, start)]                                # (distance, node)
    while pq:
        d, node = heapq.heappop(pq)
        if d > dist[node]:                           # stale entry: skip (lazy deletion)
            continue
        for nb, w in graph[node]:
            nd = d + w
            if nd < dist.get(nb, float("inf")):
                dist[nb] = nd
                heapq.heappush(pq, (nd, nb))
    return dist


fees: Weighted = {"A": [("B", 4), ("C", 1)], "B": [("D", 1)], "C": [("B", 2), ("D", 5)], "D": []}
print(dijkstra(fees, "A"))
```

```text
{'A': 0, 'B': 3, 'C': 1, 'D': 4}
```

| popped | what happens | `dist` afterwards | heap afterwards |
|---|---|---|---|
| (0, A) | B = 4, C = 1 | A0 B4 C1 | (1,C) (4,B) |
| (1, C) | B: 1 + 2 = 3 is better; D = 6 | A0 B3 C1 D6 | (3,B) (4,B) (6,D) |
| (3, B) | D: 3 + 1 = 4 is better | A0 B3 C1 D4 | (4,B) (4,D) (6,D) |
| (4, B) | stale: 4 > 3, skip | no change | (4,D) (6,D) |
| (4, D) | no neighbours | no change | (6,D) |
| (6, D) | stale, skip | no change | empty |

Nodes that can't be reached are missing in the result. If you need only one goal, you can return when the goal is *popped*. Returning when it is first *pushed* is a bug: D was pushed with 6 first. For the route itself, store `came_from[nb] = node` at every improvement and walk back, as in §2.2.

### 4.3 Why it is correct, and what it costs

**The claim: when a node is popped for the first time, its distance is final.** Suppose x is the first node for which this goes wrong: it is popped with d, but a cheaper route to x exists. This route must leave the set of finished nodes somewhere. Let y be the first unfinished node on it. When the finished node before y was processed, y was pushed with the cost of the route up to y. The rest of the route costs zero or more, so this value is at most the cost of the whole route, and that is smaller than d. Then the heap would have delivered y before x. Contradiction.

"The rest costs zero or more" is the only place where the weights matter. Non-negative weights are exactly what the proof needs.

**The lazy-deletion line is the senior detail.** When we find a better way to B, the old entry (4, B) should be replaced. Textbooks call this *decrease-key*. `heapq` has no such operation, because it can't find an element inside the heap. So we push a second entry and ignore the old one when it comes out. It is easy to recognise: its distance is larger than `dist[node]`. Without the check the result is still right, but nodes are expanded again.

**Cost.** Each edge pushes at most one entry, so the heap handles at most E + 1 entries, and each costs O(log E). E is at most V², so log E ≤ 2·log V, and the class is the same: **O((V + E) log V)** time, O(V + E) space.

Two traps: entries with equal distance are compared by node, which raises `TypeError` for objects without `<` (add a counter, `week6_algorithms/02_hashmaps_heaps_stacks.md` §2.5). And `(node, distance)` in the wrong order sorts by name.

### 4.4 Negative weights: Bellman-Ford

A negative weight means that a step gives something back: a discount, a refund. Take S → A with 2, S → B with 3, and B → A with −2. Dijkstra pops A first with 2 and calls it final. But S → B → A costs 1. **The greedy "settled" claim breaks**, because the rest of a route can now make it cheaper.

What happens in code depends on the version. If you keep a set of finished nodes, or stop at the goal's first pop, the answer is wrong. Our version without such a set processes A again and finds 1, but it can need exponential time, and it never ends if a cycle has a negative sum. So don't use it.

**Bellman-Ford** makes no greedy choice. It goes through *all* edges and improves what it can, and repeats this V − 1 times. After round k, every shortest route that has at most k edges has been found. A shortest route without a cycle has at most V − 1 edges, so V − 1 rounds are enough. If one more round still improves something, there is a **negative cycle**: you can go around it forever and pay less each time, so no shortest path exists.

```python
def bellman_ford(nodes: list[str], edges: list[tuple[str, str, int]], start: str) -> dict[str, float] | None:
    dist = {node: float("inf") for node in nodes}
    dist[start] = 0
    for round_no in range(len(nodes)):               # V - 1 rounds plus one to check
        changed = False
        for u, v, w in edges:
            if dist[u] + w < dist[v]:
                dist[v] = dist[u] + w
                changed = True
        if not changed:
            return dist                              # stable: nothing can improve any more
    return None                                      # still improving in round V: negative cycle


print(bellman_ford(["S", "A", "B"], [("S", "A", 2), ("S", "B", 3), ("B", "A", -2)], "S"))
print(bellman_ford(["S", "A"], [("S", "A", 1), ("A", "S", -2)], "S"))
```

```text
{'S': 0, 'A': 1, 'B': 3}
None
```

Up to V rounds over E edges: **O(V·E)**. A famous use is currency arbitrage. A round trip through exchange rates earns money if the product of the rates is above 1. With `weight = -log(rate)`, products become sums, and such a trip becomes a negative cycle.

### 4.5 Awareness tier: name, don't implement

- **A\*** ("A star") is Dijkstra with a hint. The heap is ordered by `distance so far + estimate of the rest`. With a good estimate, such as the straight-line distance on a map, it explores much less. The result is optimal if the estimate is never too high; such an estimate is called *admissible*.
- **Floyd-Warshall** computes the distances between *all* pairs with three nested loops, O(V³). It is good for a few hundred nodes and allows negative weights.
- **Minimum spanning tree**, Kruskal's algorithm: connect all nodes with the cheapest total cost. Sort the edges by weight, and take each edge that connects two groups that are still separate. Union-Find (§5.2) answers that question.

### 4.6 Problems

#### Problem 4-A: Network delay

n devices, numbered 1 to n, and links `(u, v, ms)`: a message from u reaches v after `ms` milliseconds. Device k sends a message, and every device passes it on over all its links at once. After how many milliseconds has every device received it? Return −1 if some device never does.

`n = 4, links = [(2,1,1), (2,3,1), (3,4,1)], k = 2` → 2. `n = 2, [(1,2,1)], k = 2` → −1.

<details markdown="1">
<summary><strong>Hints</strong> (read one, then try again)</summary>

**Hint 1.** When does one device receive the message for the first time? Over the fastest route.

**Hint 2.** So you need the shortest distance to every device, and then one number out of these distances.

</details>

<details markdown="1">
<summary><strong>Solution</strong></summary>

```python
def network_delay(n: int, links: list[tuple[int, int, int]], k: int) -> int:
    graph: defaultdict[int, list[tuple[int, int]]] = defaultdict(list)
    for u, v, ms in links:
        graph[u].append((v, ms))
    done: dict[int, int] = {}            # device -> final time
    pq = [(0, k)]
    while pq:
        t, node = heapq.heappop(pq)
        if node in done:
            continue
        done[node] = t                   # first pop is final
        for nb, ms in graph[node]:
            if nb not in done:
                heapq.heappush(pq, (t + ms, nb))
    return max(done.values()) if len(done) == n else -1


print(network_delay(4, [(2, 1, 1), (2, 3, 1), (3, 4, 1)], 2), network_delay(2, [(1, 2, 1)], 2))
```

```text
2 -1
```

This is the second common way to write Dijkstra: write the distance down when the node is popped, and skip nodes that are already done. It is shorter, and pushes a few more entries. O((V + E) log V). The answer is the *maximum* of the shortest times, because the last device decides.

</details>

#### Problem 4-B: Cheapest route with at most k flights

Flights `(from, to, price)`. Return the lowest price from `src` to `dst` that uses at most k flights, or −1.

`flights = [("A","B",100), ("B","C",100), ("A","C",500)]`: from A to C with k = 2 → 200, with k = 1 → 500. From C to A → −1.

<details markdown="1">
<summary><strong>Hints</strong> (read one, then try again)</summary>

**Hint 1.** Why does plain Dijkstra fail? It keeps only the cheapest way to B. This way may have used too many flights already.

**Hint 2.** Which algorithm of this section knows something about "at most k edges"?

**Hint 3.** Bellman-Ford with k rounds. But inside one round, an improvement must not be used again by a later edge. Read from a copy of the previous round.

</details>

<details markdown="1">
<summary><strong>Solution</strong></summary>

```python
def cheapest_route(flights: list[tuple[str, str, int]], src: str, dst: str, k: int) -> int:
    best = {src: 0}                      # cheapest with at most `round` flights
    for _ in range(k):
        updated = dict(best)
        for u, v, price in flights:
            if u in best and best[u] + price < updated.get(v, float("inf")):
                updated[v] = best[u] + price       # read old values, write new ones
        best = updated
    return best.get(dst, -1)


trips = [("A", "B", 100), ("B", "C", 100), ("A", "C", 500)]
print(cheapest_route(trips, "A", "C", 2), cheapest_route(trips, "A", "C", 1), cheapest_route(trips, "C", "A", 5))
```

```text
200 500 -1
```

O(k·(V + E)). Without the copy, one round could use A → B and then B → C immediately, and k = 1 would wrongly return 200. The alternative is Dijkstra over the state `(node, flights used)`, an example of §5.3.

</details>

### 4.7 The section in one minute

BFS counts edges. With different non-negative costs use Dijkstra: a min-heap delivers the nearest unfinished node, and its distance is final at the first pop, because the rest of any other route can't be negative. `heapq` has no decrease-key, so push a new entry and skip stale ones. O((V + E) log V). Negative weights break the claim: Bellman-Ford, O(V·E), which also finds negative cycles. With a good estimate of the remaining distance: A\*.

---

## 5. Recognition table

### 5.1 From the phrase to the algorithm

| Problem phrase | Algorithm |
|---|---|
| "minimum number of steps/moves" | BFS |
| "spreads from multiple sources simultaneously" | multi-source BFS |
| "can task order exist" / "prerequisites" | topological sort (Kahn) |
| "cheapest path, weighted" | Dijkstra (non-negative) |
| "cheapest path, some weights negative" or "at most k edges" | Bellman-Ford |
| "islands / connected regions in a grid" | flood fill (DFS/BFS) |
| "are these connected / merge groups over time" | Union-Find |
| "circular dependency?" | cycle detection (colors / Kahn shortfall) |
| "word ladder / state transformation" | BFS over implicit state graph |

The last three rows need more explanation. Cycle detection was §3. The other two follow here.

### 5.2 Union-Find: groups that grow

*Situation.* A fraud team links accounts that share a device. New links arrive all day, and between them somebody asks: "do accounts 17 and 90 belong to the same group?" A BFS per question costs O(V + E) each time. **Union-Find** (also *disjoint set union*) answers in nearly constant time.

Each group has one representative, its **root**. Every element stores a `parent`; the root is its own parent. Two operations:

- `find(x)`: follow the parents up to the root. Two elements are in the same group exactly when they have the same root.
- `union(a, b)`: find both roots, and hang one under the other.

```python
class UnionFind:
    def __init__(self, n: int) -> None:
        self.parent = list(range(n))     # everybody is their own root
        self.size = [1] * n
        self.groups = n

    def find(self, x: int) -> int:
        while self.parent[x] != x:
            self.parent[x] = self.parent[self.parent[x]]     # path compression, simple form ("path halving")
            x = self.parent[x]
        return x

    def union(self, a: int, b: int) -> bool:
        ra, rb = self.find(a), self.find(b)
        if ra == rb:
            return False                 # already together: this edge closes a cycle
        if self.size[ra] < self.size[rb]:
            ra, rb = rb, ra
        self.parent[rb] = ra             # the smaller tree goes under the larger one
        self.size[ra] += self.size[rb]
        self.groups -= 1
        return True


uf = UnionFind(5)
for a, b in [(0, 1), (2, 3), (1, 3), (0, 2)]:
    print((a, b), uf.union(a, b), uf.parent, uf.groups)
```

```text
(0, 1) True [0, 0, 2, 3, 4] 4
(2, 3) True [0, 0, 2, 2, 4] 3
(1, 3) True [0, 0, 0, 2, 4] 2
(0, 2) False [0, 0, 0, 2, 4] 2
```

Third line: `find(1)` is 0, `find(3)` is 2, so 2 is hung under 0. The parent of 3 is still 2, but following the chain 3 → 2 → 0 gives the right root. Fourth line: 0 and 2 already have the same root.

**Why it is fast.** Hanging the smaller tree under the larger one limits the height: the depth of an element grows by 1 only when its group at least doubles, which can happen at most log₂ n times. So `find` is O(log n). **Path compression** also makes the path shorter on every `find`. With both, the average cost per operation is "near O(1)": it grows so slowly that it stays below 5 for every input that fits into a computer. (The formal name is the inverse Ackermann function. Some books use *union by rank*, a height estimate, instead of the size. The effect is the same.)

**When not:** Union-Find can't remove a link, doesn't know the path between two elements, and ignores directions. For one static question, a BFS is simpler.

### 5.3 The graph is often implicit

The last row is the deep one. Sometimes nobody mentions nodes or edges, and you have to find them. Ask two questions: **What describes the situation completely?** That is a node, called a **state**. **What can I do in one move?** Those are the edges. "Fewest moves" is then a BFS over states, and you compute the neighbours when you need them.

| Problem | State (node) | Move (edge) |
|---|---|---|
| word ladder: change `hit` into `cog`, one letter at a time, using only words from a list | the current word | change one letter |
| sliding puzzle | the arrangement of all tiles | slide one tile |
| maze with keys and doors | `(cell, keys_held)` | one step |
| cheapest route with at most k flights | `(city, flights_used)` | one flight, weighted, so Dijkstra |

The word ladder is problem 14 of the drill gauntlet (`week6_algorithms/06_python_idioms_drills.md` §4), with full statement and solution.

**The usual mistake is a state that is too small.** In the maze with keys, you may have to return to the same cell with a new key. If `seen` contains only the cell, the way back is forbidden and you miss the solution. Test: *if two situations have the same state, are the possible futures the same?* If not, something is missing in the state.

The cost is the same formula: number of states + number of moves. So count the states first. The maze with R·C cells and k keys has R·C·2ᵏ states: fine for 6 keys, impossible for 40. If you can say "the graph here is the state space, and I'll BFS it", hard problems collapse.

### 5.4 Problems

#### Problem 5-A: Groups over time

n accounts, numbered from 0, start unconnected. Links arrive one by one. Return the number of groups after each link.

`n = 4, links = [(0,1), (2,3), (1,0), (1,2)]` → `[3, 2, 2, 1]`.

<details markdown="1">
<summary><strong>Hints</strong> (read one, then try again)</summary>

**Hint 1.** Counting the components again after each link costs O(m·(n + m)) for m links. How does one link change the number of groups?

**Hint 2.** By −1 or by 0, depending on whether the two were already connected.

</details>

<details markdown="1">
<summary><strong>Solution</strong></summary>

```python
def group_counts(n: int, links: list[tuple[int, int]]) -> list[int]:
    uf = UnionFind(n)
    counts: list[int] = []
    for a, b in links:
        uf.union(a, b)
        counts.append(uf.groups)
    return counts


print(group_counts(4, [(0, 1), (2, 3), (1, 0), (1, 2)]))
```

```text
[3, 2, 2, 1]
```

O(n + m) for practical purposes, O(n) space. Two variants use the same class: "which link closes a cycle?" (the first `union` that returns `False`) and "when is everybody connected?" (`groups == 1`).

</details>

#### Problem 5-B: Maze with keys

A maze contains `@` (start), `#` (wall), `.` (free), keys `a`–`f` and doors `A`–`F`. You can pass a door only if you hold its key. Return the fewest steps to collect all keys, or −1.

`["@.a", "##A", "b.."]` → 6: two steps to `a`, then through door `A` down to `b`. `["@A.", "..a"]` → 3. `["@A", "#a"]` → −1.

<details markdown="1">
<summary><strong>Hints</strong> (read one, then try again)</summary>

**Hint 1.** "Fewest steps" means BFS. Is the cell enough as a state?

**Hint 2.** No. With a new key, a cell you visited before has a different future. Use `(row, col, keys)`.

**Hint 3.** `keys` must be hashable, so that the state can go into `seen`, and must not depend on the order of collection. A `frozenset`, a set that can't be changed, is both.

</details>

<details markdown="1">
<summary><strong>Solution</strong></summary>

```python
def all_keys(maze: list[str]) -> int:
    rows, cols = len(maze), len(maze[0])
    flat = [(r, c, maze[r][c]) for r in range(rows) for c in range(cols)]
    total = sum(ch.islower() for _, _, ch in flat)
    start = next((r, c) for r, c, ch in flat if ch == "@")
    State = tuple[Cell, frozenset[str]]
    first: State = (start, frozenset())
    q: deque[tuple[State, int]] = deque([(first, 0)])
    seen: set[State] = {first}
    while q:
        (cell, keys), steps = q.popleft()
        if len(keys) == total:
            return steps
        for nb in around(*cell, rows, cols):
            ch = maze[nb[0]][nb[1]]
            if ch == "#" or (ch.isupper() and ch.lower() not in keys):
                continue
            state = (nb, keys | {ch} if ch.islower() else keys)
            if state not in seen:
                seen.add(state)
                q.append((state, steps + 1))
    return -1


print(all_keys(["@.a", "##A", "b.."]), all_keys(["@A.", "..a"]), all_keys(["@A", "#a"]))
```

```text
6 3 -1
```

At most R·C·2ᵏ states with four moves each, so O(R·C·2ᵏ) time and space, with k ≤ 6. A faster form of the key set is an integer with one bit per key.

</details>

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
11. Union-Find: what do `find` and `union` do, what makes them fast, and what can the structure not do?
12. How do you test whether a BFS state is complete?

<details markdown="1">
<summary><strong>Answers</strong></summary>

**1.** List: O(V + E) space, edge lookup O(number of neighbours), or O(1) with sets. Matrix: O(V²) space, lookup O(1), but visiting neighbours always costs O(V). The list wins for sparse graphs, which is nearly every real one. The matrix wins for small dense graphs with many "is there an edge?" questions.

**2.** Between enqueue and pop, other nodes can find the same node and add it again. If duplicates are not skipped, a node is processed once per path that leads to it: exponential in layered graphs (265,720 entries instead of 34 in §2.3). If they are skipped, the time is fine, but the queue can grow to O(E) instead of O(V).

**3.** BFS holds the frontier, so wide graphs are expensive. DFS holds the current path, so deep graphs are expensive, and recursive DFS fails in Python at a depth of about 1,000. Both also need O(V) for `seen`.

**4.** Compute in-degrees, queue all nodes with 0. Pop a node, output it, reduce the in-degree of its neighbours, queue those that reach 0. If a node is missing at the end, it has a prerequisite that is missing too, and so on backwards. The nodes are finite, so this walk repeats a node: a cycle.

**5.** Gray means "on the current path". An edge from the current node to a gray one goes back into the path, so the path plus this edge is a cycle. An edge to a black node is only a second path to a finished node, not a cycle.

**6.** Every improvement pushes a new entry with a smaller distance, so the smallest entry of a node comes out first and is the correct one. Later entries are larger than `dist[node]` and can be ignored. The proof that the first pop is final needs "the rest of a route costs at least 0". A negative edge breaks that. Bellman-Ford, O(V·E), replaces it and detects negative cycles.

**7.** All sources enter the queue at distance 0 and are marked as seen before the loop starts. The rest is unchanged. Each node then gets the distance to its nearest source. Rotting oranges, nearest gate, spreading of a fire or a failure. O(V + E), not multiplied by the number of sources.

**8.** O(R·C) time and space: every cell is scanned once, pushed at most once and has four neighbours. The traversal marks the complete island before the scan continues, so the next unmarked land cell belongs to another island.

**9.** Each undirected edge is stored in both directions, so the node you came from always appears as a visited neighbour. That is the same edge, not a cycle. Any *other* visited neighbour is reached by a second route, and two routes between the same nodes form a cycle.

**10.** Model answer: "At Guane I worked with PySpark on Dataproc, Google's managed Spark service. Spark turns a job into a DAG of stages, cut where data must be shuffled between machines. A stage starts when the stages it reads from have finished, which is topological order: Kahn's 'in-degree zero' is 'no unfinished parent stage'." Other honest examples: database migrations that depend on each other, services in a Compose file with `depends_on`, and Python imports.

**11.** `find` follows the parents to the root of the group. `union` finds both roots and hangs one under the other. Union by size keeps the trees low, path compression shortens the paths, and together the average cost is nearly constant. It can't remove links, can't return a path, and ignores direction.

**12.** Ask: if two situations have the same state, are the possible futures the same? In the maze with keys, the cell alone fails this test, because a door opens in one situation and not in the other. The keys must be part of the state.

</details>

---

## 7. Talking through a problem in the interview

### 7.1 What to say for graphs

The six steps from Day 36 (`week6_algorithms/01_complexity_arrays_strings.md` §9) stay the same: restate, ask, brute force, name the wasted work, code with the invariant, trace. For graphs, four sentences must come before the code:

1. "The nodes are …, the edges are …." This shows that you see the graph, above all when it is implicit.
2. "It is directed / undirected, weighted / unweighted, and may contain cycles."
3. "I need the fewest steps / any reachability / an order / the cheapest cost, so I use …."
4. "That is O(V + E), and here V is … and E is …." Translate into the terms of the problem: R·C for a grid, services and calls for a system.

### 7.2 A worked example

*"You get a list of pairs (caller, callee) of our services. One service goes down. Which services are affected, directly or indirectly? Show the nearest ones first."*

> **Restate.** "If `db` is down, `auth` and `ledger` call it directly, and `api` calls those two. So the answer for `db` is auth, ledger, api."
>
> **Ask.** "Can services call each other in a circle? Does the failed service itself belong in the answer? What if it isn't in the list?" *(Circles are possible; no; return an empty list.)*
>
> **Model.** "The nodes are services, the edges are calls, directed, unweighted, with possible cycles. The failure moves *against* the direction of the calls, from the callee to the caller. So I store the graph reversed: for each service, who calls it."
>
> **Algorithm.** "'Nearest first' means order of distance, so BFS from the failed service. The seen set handles the circles. O(V + E): each service and each call once."

```python
def affected(calls: list[tuple[str, str]], failed: str) -> list[str]:
    callers: defaultdict[str, list[str]] = defaultdict(list)
    for caller, callee in calls:
        callers[callee].append(caller)   # reversed edge
    seen, order, q = {failed}, [], deque([failed])
    while q:
        for service in callers[q.popleft()]:
            if service not in seen:
                seen.add(service)        # mark when enqueueing
                order.append(service)
                q.append(service)
    return order


print(affected(CALLS, "db"), affected(CALLS, "api"), affected([("a", "b"), ("b", "a")], "a"))
```

```text
['auth', 'ledger', 'api'] [] ['b']
```

> **Trace.** "From db: auth and ledger, both at distance 1. From auth: api. From ledger: api is already seen. Nobody calls api, so its result is empty. With a circle between a and b, b is reported once and a, the failed one, is not added again."
>
> **Close.** "O(V + E) time and space. If this runs for every service, I build the reversed graph once. In practice I'd also ask which calls are optional: a service with a fallback isn't affected, so those edges don't belong in the graph."

The reversal is what this question tests. Candidates who start coding before they say what an edge means answer the opposite question: "what does the failed service need?"

### 7.3 The answer to have ready

**Q: "How would you find the shortest path between two nodes?"**
→ "First question: are edges weighted? Unweighted, it's plain BFS — the frontier expands in distance order, so first arrival is shortest, O(V+E). Non-negative weights, Dijkstra with a min-heap, O((V+E) log V) — in Python I push duplicates and skip stale pops since heapq has no decrease-key. Negative weights, Bellman-Ford. And if it's a huge graph with a good distance estimate — road maps — A* cuts the explored space with a heuristic. The graph is often implicit: for something like word-ladder I BFS over the state space rather than a stored graph."
