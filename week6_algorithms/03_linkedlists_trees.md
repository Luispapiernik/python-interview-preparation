# Day 38 — Linked Lists, Trees & BSTs

> **Linked lists test pointer discipline; trees test recursion discipline.** Python hides pointers, which is exactly why interviewers use these problems on Python candidates — they reveal whether you understand references (you do — it's the same object model from `python_memory_management.md`: names are references, assignment never copies).

---

## 1. Linked lists — four techniques cover everything

```python
class Node:
    def __init__(self, val=0, nxt=None):
        self.val, self.next = val, nxt
```

**Technique 1 — the dummy head.** Kills every "empty list / modify first node" edge case:

```python
def remove_all(head: Node | None, target: int) -> Node | None:
    dummy = Node(0, head)
    cur = dummy
    while cur.next:
        if cur.next.val == target:
            cur.next = cur.next.next     # unlink
        else:
            cur = cur.next
    return dummy.next
```

**Technique 2 — iterative reversal.** The most-asked linked-list question in existence. Three pointers, narrate every rewire:

```python
def reverse(head: Node | None) -> Node | None:
    prev, cur = None, head
    while cur:
        cur.next, prev, cur = prev, cur, cur.next   # Python tuple swap = no temp var
    return prev
```

Say it: "I walk the list once, flipping each `next` pointer backwards. `prev` trails behind as the head of the already-reversed part. O(n) time, O(1) space. The recursive version is also O(n) time but O(n) stack — and Python's recursion limit (~1000) makes it genuinely risky for long lists, so I default to iterative."

**Technique 3 — slow/fast pointers.**

- **Middle:** fast moves 2, slow moves 1; when fast hits the end, slow is at the middle.
- **Cycle detection (Floyd):** if there's a cycle, fast laps slow — they must meet. Why: inside the cycle the gap shrinks by 1 each step. The senior follow-up — *find the cycle start*: after meeting, reset one pointer to head; advance both by 1; they meet at the entry. (Provable with modular arithmetic; know the *procedure* and offer the proof sketch.)
- **Kth from end:** advance fast by k first, then move both.

**Technique 4 — merge two sorted lists.** Dummy head + tail pointer, splice the smaller node. Basis of merge-K (with a heap of `(val, i, node)` — the counter trick from Day 37 reappears).

**The Python honesty point (drop this once, naturally):** "In production Python I'd almost never hand-roll a linked list — `list` and `deque` cover it, and `deque` *is* a linked structure of blocks. The interview value is pointer reasoning, which in Python is reference reasoning."

---

## 2. LRU cache — the crossover problem

Asked as: linked lists + hash maps + API design in one. **Requirement: `get` and `put` in O(1)** with capacity eviction.

**Structure:** hash map `key -> DLL node` + doubly-linked list in recency order. Map gives O(1) lookup; DLL gives O(1) move-to-front and evict-from-back. A singly-linked list fails (can't unlink a node without its predecessor); a list fails (O(n) removal).

```python
from collections import OrderedDict

class LRUCache:
    def __init__(self, capacity: int):
        self.cap, self.d = capacity, OrderedDict()

    def get(self, key):
        if key not in self.d: return -1
        self.d.move_to_end(key)              # mark most-recent
        return self.d[key]

    def put(self, key, value):
        if key in self.d: self.d.move_to_end(key)
        self.d[key] = value
        if len(self.d) > self.cap:
            self.d.popitem(last=False)       # evict least-recent
```

Interview strategy: **state the dict+DLL design first**, implement with `OrderedDict` for speed, and offer to hand-roll the DLL if they want. Mention `functools.lru_cache` exists — knowing what the stdlib already solves is a senior signal. (Staff follow-up: "make it thread-safe" → one `threading.Lock` around both methods; "TTL?" → store `(value, expiry)`, lazily evict on get.)

---

## 3. Trees — recursion with a shape

```python
class T:
    def __init__(self, val=0, left=None, right=None):
        self.val, self.left, self.right = val, left, right
```

**Every tree problem is:** (1) what do I ask my children for, (2) how do I combine their answers, (3) what's the base case. Height, size, mirror, path sums — all the same template:

```python
def height(node: T | None) -> int:
    if node is None: return 0
    return 1 + max(height(node.left), height(node.right))
```

**The traversals and what each is *for*:**

| Traversal | Order | Use it when |
|---|---|---|
| pre-order | node, L, R | copy/serialize a tree |
| in-order | L, node, R | **BST → sorted order** |
| post-order | L, R, node | delete/aggregate children first |
| level-order (BFS) | by depth | shortest path, "by level" output |

```python
def level_order(root: T | None) -> list[list[int]]:
    if not root: return []
    out, q = [], deque([root])
    while q:
        out.append([])
        for _ in range(len(q)):              # freeze current level size
            n = q.popleft()
            out[-1].append(n.val)
            if n.left: q.append(n.left)
            if n.right: q.append(n.right)
    return out
```

The `for _ in range(len(q))` level-freeze idiom is worth memorizing — it converts plain BFS into per-level BFS with two lines.

**DFS iteratively (stack) — know it for the "no recursion" follow-up:** push right child before left so left pops first (pre-order). In-order iteratively: run to the leftmost while pushing, pop, visit, switch to right subtree.

**Classic set to have cold:**

- **Invert tree:** swap children, recurse. 4 lines.
- **Same tree / symmetric tree:** structural recursion on pairs of nodes.
- **Max path sum** (hard-tier): post-order; each node returns best *downward* path; best *through* path updates a nonlocal max. The distinction between "answer I return" and "answer I record" is the general trick for tree-DP.
- **Lowest common ancestor:** if both targets are below different children, current node is the LCA; if below one side, recurse there. In a **BST**, compare against the value range instead — O(h).

---

## 4. BSTs — the ordering invariant

**Invariant:** left subtree < node < right subtree, *for the entire subtree*, not just the child. The classic broken validator only checks the child — the fix is range propagation:

```python
def is_valid_bst(node: T | None, lo=float("-inf"), hi=float("inf")) -> bool:
    if node is None: return True
    if not (lo < node.val < hi): return False
    return (is_valid_bst(node.left, lo, node.val)
            and is_valid_bst(node.right, node.val, hi))
```

(Alternative: in-order traversal must be strictly increasing — same cost, arguably clearer.)

- Search/insert: O(h). **h = log n only when balanced**; a sorted insert sequence degenerates the tree into a linked list, O(n). That's *why* AVL/red-black trees exist — know the problem they solve and the O(log n) guarantee; you will not be asked to implement rotations in a Python interview.
- **Kth smallest = in-order, stop at k.**
- **Say the Python angle:** "Python has no stdlib balanced BST; `sorted list + bisect` or `sortedcontainers.SortedList` fill the niche. A dict beats a BST for pure lookup — a BST earns its keep when you need *ordered* operations: range queries, floor/ceiling, rank."
- **Tries** (one sentence of awareness): prefix trees for autocomplete/spellcheck; node = dict of children; O(word length) ops. Implement = nested dicts + an end-marker key.

---

## 5. Serialization — the design-flavored tree question

"Serialize/deserialize a binary tree": pre-order with explicit `None` markers ("#") makes reconstruction unambiguous with a single forward iterator:

```python
def serialize(node: T | None) -> str:
    return "#" if node is None else f"{node.val},{serialize(node.left)},{serialize(node.right)}"

def deserialize(s: str) -> T | None:
    vals = iter(s.split(","))
    def build():
        v = next(vals)
        if v == "#": return None
        n = T(int(v)); n.left = build(); n.right = build()
        return n
    return build()
```

The `iter()`-shared-between-recursive-calls idiom is Python-elegant — narrate it. Bridge to real life: "this is what `pickle`/protobuf do conceptually; explicit null markers are the same trick as length-prefixing in wire protocols."

---

## 6. Self-check

1. Why does a dummy head node simplify list mutations? Name the two edge cases it kills.
2. Write iterative reversal from memory; state why you prefer it over the recursive version *in Python specifically*.
3. Floyd's algorithm: why must fast and slow meet if a cycle exists? How do you find the cycle *entry*?
4. LRU cache: why dict + doubly-linked list? Why does singly-linked fail? What does `OrderedDict` give you?
5. Which traversal yields sorted order from a BST, and how do you get the kth smallest?
6. Why is the child-only BST check wrong? Give the counterexample shape and the fix.
7. What degrades BST operations to O(n), and what class of structures prevents it?
8. The level-freeze idiom in BFS — write it and explain what `len(q)` captures.
9. In max-path-sum, why does each node *return* one thing and *record* another?
10. Serialize/deserialize: why does pre-order need explicit None markers, and why does an iterator make deserialization clean?

**Q: "How do you reverse a linked list, and what are the trade-offs?"**
→ "Iteratively with two pointers — prev starts None, and I flip each node's next to point backwards as I walk, one pass, O(n) time, O(1) space. Recursion is also O(n) time but costs O(n) call stack, and CPython's ~1000-frame recursion limit makes that a real failure mode for long lists, not a theoretical one. In actual Python code I'd reach for list/deque and never hand-roll — but the pointer reasoning is the point of the exercise, and it's the same reasoning as Python's reference semantics."
