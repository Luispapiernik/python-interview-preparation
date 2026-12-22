# Day 38 — Linked Lists, Trees & BSTs

> **Linked lists test pointer discipline; trees test recursion discipline.** Python hides pointers, which is exactly why interviewers use these problems on Python candidates — they reveal whether you understand references (you do — it's the same object model as in `week2_python/05_internals_memory.md` §1: names are references, assignment never copies).

**How to use this chapter.** The code blocks build on each other, so keep one file open and add each block to it. Solve each problem yourself before opening the hints, and draw the picture first: for linked lists and trees, a drawing with arrows is the fastest debugger.

---

## 1. Linked lists — four techniques cover everything

### 1.1 What a linked list is, and what it is good for

A Python `list` keeps all its references next to each other in memory. To remove the first element it must move all others. A **linked list** has no such block. Each element is a separate object, a **node**, that holds a value and a reference to the next node. The last node refers to `None`. The list is known by its first node, the **head**.

```text
head
 │
 ▼
┌───┬───┐    ┌───┬───┐    ┌───┬──────┐
│ 1 │ ●─┼───►│ 2 │ ●─┼───►│ 3 │ None │
└───┴───┘    └───┴───┘    └───┴──────┘
 val  next
```

To insert or remove, you change one reference. To reach the 100th element, you must walk there.

| Operation | array (`list`) | singly linked | doubly linked (also has `prev`) |
|---|---|---|---|
| element at position i | O(1) | O(n) | O(n) |
| insert/remove at the front | O(n) | O(1) | O(1) |
| remove a node you already hold | O(n) | O(n): you need the node before it | O(1) |

```python
from collections.abc import Iterable


class Node:
    def __init__(self, val: int = 0, nxt: "Node | None" = None) -> None:
        self.val, self.next = val, nxt


def from_values(values: Iterable[int]) -> Node | None:
    head: Node | None = None
    for v in reversed(list(values)):
        head = Node(v, head)             # each new node points to the list built so far
    return head


def to_values(node: Node | None) -> list[int]:
    out: list[int] = []
    while node:
        out.append(node.val)
        node = node.next
    return out


print(to_values(from_values([1, 2, 3])))
```

```text
[1, 2, 3]
```

(`"Node | None"` is in quotes because the class does not exist yet while its body is executed. From Python 3.14 on, annotations are evaluated only when needed, and the quotes are optional.)

**The one rule for all linked-list code:** `cur = cur.next` moves *your name* and does not change the list. `cur.next = x` changes *the list*. Before you overwrite a `next`, ask whether anything else still refers to the node behind it. If nothing does, the rest of the list is lost.

**The Python honesty point (drop this once, naturally):** "In production Python I'd almost never hand-roll a linked list — `list` and `deque` cover it, and `deque` *is* a linked structure of blocks. The interview value is pointer reasoning, which in Python is reference reasoning."

### 1.2 Technique 1 — the dummy head

*Problem.* Remove every node with a given value. `1 → 1 → 2 → 1`, value 1 → `2`.

To remove a node, you change the `next` of the node *before* it. The first node has none before it, so it would need its own code, and a second special case is the empty list. A **dummy head** is an extra node that you put in front. Now every real node has one before it, and both special cases disappear.

```python
def remove_all(head: Node | None, target: int) -> Node | None:
    dummy = Node(0, head)
    cur = dummy                          # cur is the last node we decided to keep
    while cur.next:
        if cur.next.val == target:
            cur.next = cur.next.next     # unlink; do not move, the new next is unchecked
        else:
            cur = cur.next
    return dummy.next


print(to_values(remove_all(from_values([1, 1, 2, 1]), 1)), to_values(remove_all(None, 1)))
```

```text
[2] []
```

For `D → 1 → 1 → 2 → 1` (D is the dummy):

| cur | cur.next | action | list |
|---|---|---|---|
| D | 1 | unlink | D → 1 → 2 → 1 |
| D | 1 | unlink | D → 2 → 1 |
| D | 2 | keep, move | D → 2 → 1 |
| 2 | 1 | unlink | D → 2 |

**The common bug** is to move `cur` after unlinking: then the second 1 is skipped. Return `dummy.next` and not `head`, because the original head may be gone. O(n) time, O(1) space.

### 1.3 Technique 2 — iterative reversal

*Problem.* Reverse a linked list. `1 → 2 → 3` becomes `3 → 2 → 1`. This is probably the most-asked linked-list question.

Walk through the list once and turn each arrow around. When `cur.next` is overwritten, the way forward is lost, so it must be saved first. That gives three references: the node before (`prev`), the current one (`cur`), and the next one.

```python
def reverse(head: Node | None) -> Node | None:
    prev: Node | None = None
    cur = head
    while cur:
        nxt = cur.next                   # save the way forward
        cur.next = prev                  # turn the arrow around
        prev, cur = cur, nxt             # move both one step
    return prev


print(to_values(reverse(from_values([1, 2, 3]))), reverse(None))
```

```text
[3, 2, 1] None
```

| After step | reversed part (`prev`) | rest (`cur`) |
|---|---|---|
| 0 | None | 1 → 2 → 3 |
| 1 | 1 | 2 → 3 |
| 2 | 2 → 1 | 3 |
| 3 | 3 → 2 → 1 | None |

**Invariant:** `prev` is the head of the reversed part and `cur` the head of the untouched part. Together they contain every node. At the end `cur` is `None`, so return `prev`. Returning `head` is the usual bug: it is now the *last* node.

The body also fits in one line: `cur.next, prev, cur = prev, cur, cur.next`. Python first evaluates the whole right side, then assigns **from left to right**. So `cur.next` must be the first target. With `prev, cur, cur.next = cur, cur.next, prev`, the name `cur` has already moved when `cur.next` is assigned, and the wrong node is changed. Use the version with `nxt` unless you can explain this.

Say it: "I walk the list once, flipping each `next` pointer backwards. `prev` trails behind as the head of the already-reversed part. O(n) time, O(1) space. The recursive version is also O(n) time but O(n) stack — and Python's recursion limit (~1000) makes it genuinely risky for long lists, so I default to iterative."

### 1.4 Technique 3 — slow/fast pointers

You can't ask a linked list for its length without walking through it. Two references that move at different speeds, or with a distance between them, answer several questions in one pass.

**The middle.** `fast` moves two steps while `slow` moves one. When `fast` reaches the end, `slow` has gone half the way.

**Is there a cycle?** A **cycle** means that some `next` refers back to an earlier node, so a walk never ends. The easy check stores visited nodes in a set, O(n) space. **Floyd's algorithm** needs O(1) space: if there is a cycle, `fast` meets `slow` inside it.

```python
def middle(head: Node | None) -> Node | None:
    slow = fast = head
    while fast and fast.next:
        slow, fast = slow.next, fast.next.next
    return slow                          # for an even length: the second of the two


def has_cycle(head: Node | None) -> bool:
    slow = fast = head
    while fast and fast.next:
        slow, fast = slow.next, fast.next.next
        if slow is fast:                 # the same node, not an equal value
            return True
    return False


print(middle(from_values([1, 2, 3])).val, middle(from_values([1, 2, 3, 4])).val)
ring = from_values([1, 2, 3, 4])
ring.next.next.next.next = ring.next     # 4 points back to 2
print(has_cycle(ring), has_cycle(from_values([1, 2, 3])))
```

```text
2 3
True False
```

**Why must they meet?** Once both are in the cycle, look at the distance that `fast` still has to go, in walking direction, to reach `slow`. In each round `fast` moves 2 and `slow` moves 1, so this distance shrinks by exactly 1. It can't jump over 0, so it reaches 0 after at most one length of the cycle. With `fast` moving 3 steps, the distance would shrink by 2, and this simple argument would fail. O(n) time, O(1) space.

`while fast and fast.next` is needed because the loop reads `fast.next.next`. Compare nodes with `is`: two different nodes can hold the same value.

**Kth from the end:** move `fast` k steps ahead, then move both until `fast` is at the end. The distance stays k (Problem 1-B).

### 1.5 Technique 4 — merge two sorted lists

*Problem.* Merge two sorted linked lists into one by relinking the existing nodes. `1 → 4` and `2 → 3 → 5` → `1 → 2 → 3 → 4 → 5`.

The smallest unused node is always at the front of one of the lists. Take the smaller of the two fronts and hang it on the end of the result (`tail`). A dummy head avoids the special case for the first node.

```python
def merge_two(a: Node | None, b: Node | None) -> Node | None:
    dummy = tail = Node()
    while a and b:
        if a.val <= b.val:               # <= takes equal values from a first: stable
            tail.next, a = a, a.next
        else:
            tail.next, b = b, b.next
        tail = tail.next
    tail.next = a or b                   # one list is empty; append the rest of the other
    return dummy.next


print(to_values(merge_two(from_values([1, 4]), from_values([2, 3, 5]))))
```

```text
[1, 2, 3, 4, 5]
```

O(n + m) time, O(1) space. After the loop you do not copy the rest node by node: one assignment links the whole remainder.

### 1.6 Problems

#### Problem 1-A: Where does the cycle begin?

Return the node where the cycle begins, or `None` if there is no cycle. O(1) space. In `1 → 2 → 3 → 4 → back to 2`, it is the node 2.

<details markdown="1">
<summary><strong>Hints</strong> (read one, then try again)</summary>

**Hint 1.** First find a meeting point of slow and fast, as in §1.4.

**Hint 2.** Let a be the number of steps from the head to the entry, and b from the entry to the meeting point. How far has each pointer walked? What do you know about the difference?

**Hint 3.** Put one pointer back to the head, and let both move one step at a time.

</details>

<details markdown="1">
<summary><strong>Solution</strong></summary>

```python
def cycle_entry(head: Node | None) -> Node | None:
    slow = fast = head
    while fast and fast.next:
        slow, fast = slow.next, fast.next.next
        if slow is fast:
            slow = head                  # second phase: both move at speed 1
            while slow is not fast:
                slow, fast = slow.next, fast.next
            return slow
    return None


print(cycle_entry(ring).val, cycle_entry(from_values([1, 2])))
```

```text
2 None
```

**Proof.** When they meet, slow has walked a + b steps and fast twice as many, 2(a + b). Both are at the same place in the cycle, so the difference, a + b, is a whole number of rounds. Now take a more steps from the meeting point. You are then a + b steps after the entry, which is a whole number of rounds: exactly at the entry. The pointer that started at the head also needs a steps to the entry. So they meet there.

O(n) time, O(1) space. In the interview, give the procedure and offer the proof.

</details>

#### Problem 1-B: Remove the kth node from the end

Remove the kth node from the end in one pass and return the head. `1 → 2 → 3 → 4 → 5`, k = 2 → `1 → 2 → 3 → 5`. `1`, k = 1 → empty list. You may assume 1 ≤ k ≤ length.

<details markdown="1">
<summary><strong>Hints</strong></summary>

**Hint 1.** Keep a fixed distance between two pointers.

**Hint 2.** To remove a node you need the one *before* it. How large must the distance be?

**Hint 3.** What if the first node must go? §1.2.

</details>

<details markdown="1">
<summary><strong>Solution</strong></summary>

```python
def remove_kth_from_end(head: Node | None, k: int) -> Node | None:
    dummy = Node(0, head)
    slow = fast = dummy
    for _ in range(k):
        fast = fast.next                 # fast is k nodes ahead
    while fast.next:                     # until fast is the LAST node
        slow, fast = slow.next, fast.next
    slow.next = slow.next.next           # slow stands before the kth from the end
    return dummy.next


print(to_values(remove_kth_from_end(from_values([1, 2, 3, 4, 5]), 2)),
      to_values(remove_kth_from_end(from_values([1]), 1)))
```

```text
[1, 2, 3, 5] []
```

When `fast` is the last node, `slow` is k places before it, so `slow.next` is the kth from the end. O(n) time, O(1) space. If k can be too large, check for `fast is None` in the first loop.

</details>

#### Problem 1-C: Merge K sorted linked lists

Merge K sorted linked lists into one. `1 → 4`, `1 → 3`, `2` → `1 → 1 → 2 → 3 → 4`.

<details markdown="1">
<summary><strong>Hints</strong></summary>

**Hint 1.** With two lists you compare two fronts. With K lists, which structure gives the smallest of K fronts?

**Hint 2.** `(node.val, node)` in a heap fails when two values are equal. Day 37 §2.5.

</details>

<details markdown="1">
<summary><strong>Solution</strong></summary>

```python
import heapq


def merge_k_lists(heads: list[Node | None]) -> Node | None:
    heap = [(node.val, i, node) for i, node in enumerate(heads) if node]
    heapq.heapify(heap)
    dummy = tail = Node()
    while heap:
        _, i, node = heapq.heappop(heap)
        tail.next = node
        tail = node
        if node.next:
            heapq.heappush(heap, (node.next.val, i, node.next))
    return dummy.next


print(to_values(merge_k_lists([from_values([1, 4]), from_values([1, 3]), None, from_values([2])])))
```

```text
[1, 1, 2, 3, 4]
```

The list number `i` breaks ties, because `Node` objects can't be compared with `<`. Each list has at most one node in the heap, so two entries never share an `i`. The last node taken has `next = None` already, so the result ends properly. N nodes in total: O(N log K) time, O(K) space.

</details>

### 1.7 The section in one minute

Array: fast access by position. Linked list: fast changes next to a node you hold. Dummy head: every node has one before it, so the first node and the empty list are no special cases. Reversal: save next, turn the arrow, move both; return `prev`. Slow/fast: the middle, a cycle (the distance shrinks by 1 per round, so they must meet), the cycle entry (one pointer back to the head, both at speed 1), and the kth from the end (fixed distance). Merging: hang the smaller front on the tail; for K lists use a heap with a tie-break.

---

## 2. LRU cache — the crossover problem

### 2.1 The problem

*Statement.* Build a cache with a fixed capacity. `get(key)` returns the value, or −1 if the key is absent. `put(key, value)` stores or replaces a value. If the cache is over capacity after a `put`, remove the entry that was **least recently used** (LRU). Both `get` and `put` count as use. **Both must be O(1).**

A cache has limited memory and must throw something out. LRU assumes that what was used recently will be used again soon. The question combines linked lists, hash maps and the design of an interface, which is why it is asked so often.

With capacity 2:

| Call | Result | Order (oldest → newest) |
|---|---|---|
| `put(1, "a")` | | 1 |
| `put(2, "b")` | | 1, 2 |
| `get(1)` | `"a"` | 2, **1** |
| `put(3, "c")` | removes 2 | 1, 3 |
| `get(2)` | −1 | 1, 3 |

### 2.2 The design

Two questions must be answered in O(1), and no single simple structure does both:

- *Where is the entry for this key?* → a hash map.
- *Which entry is the oldest, and how do I make this one the newest?* → a list in the order of use, where any element can be taken out of the middle in O(1).

**Structure:** hash map `key -> node` + doubly linked list in recency order. The map finds the node without walking. The list unlinks it and puts it at the "newest" end by changing a few references.

Why not something simpler?

- A **Python list** for the order: finding and removing a key in the middle is O(n).
- A **singly linked list**: to unlink a node you must change the node *before* it, and you can't get there without walking from the head. The `prev` reference solves that.
- A **timestamp per key**: `get` is O(1), but finding the oldest is O(n), or O(log n) with a heap.

### 2.3 The short version: `OrderedDict`

`collections.OrderedDict` is this combination, implemented in C: a dict that also links its keys in a doubly linked list. `move_to_end(key)` makes a key the newest, and `popitem(last=False)` removes the oldest.

```python
from collections import OrderedDict


class LRUCache:
    def __init__(self, capacity: int) -> None:
        if capacity < 1:
            raise ValueError("capacity must be at least 1")
        self._cap = capacity
        self._d: OrderedDict[int, object] = OrderedDict()

    def get(self, key: int) -> object:
        if key not in self._d:
            return -1
        self._d.move_to_end(key)              # mark as most recent
        return self._d[key]

    def put(self, key: int, value: object) -> None:
        self._d[key] = value                  # a new key goes to the end, an old one stays
        self._d.move_to_end(key)              # so move it there in both cases
        if len(self._d) > self._cap:
            self._d.popitem(last=False)       # evict the least recent


def replay(cache) -> list[object]:
    cache.put(1, "a")
    cache.put(2, "b")
    first = cache.get(1)
    cache.put(3, "c")
    return [first, cache.get(2), cache.get(1), cache.get(3)]


print(replay(LRUCache(2)))
```

```text
['a', -1, 'a', 'c']
```

The common bug is forgetting `move_to_end` when `put` replaces the value of an existing key. In your own code, prefer to return `None` or raise `KeyError` for a missing key: −1 could be a real value.

### 2.4 The long version: dict + doubly linked list

If the interviewer says "without `OrderedDict`", write this. The trick is two **sentinels**, dummy nodes at both ends. Then every real node always has a neighbour on each side, and there are no special cases for the first, the last or the only node.

```text
oldest side                                  newest side
┌──────┐ ⇄ ┌─────────┐ ⇄ ┌─────────┐ ⇄ ┌──────┐
│ head │   │ key=2   │   │ key=1   │   │ tail │
└──────┘   └─────────┘   └─────────┘   └──────┘
 sentinel   next to be removed           sentinel
```

```python
class _Entry:
    __slots__ = ("key", "value", "prev", "next")     # fixed attributes, less memory

    def __init__(self, key: int = 0, value: object = None) -> None:
        self.key, self.value = key, value
        self.prev: "_Entry" = self
        self.next: "_Entry" = self


class LinkedLRUCache:
    def __init__(self, capacity: int) -> None:
        if capacity < 1:
            raise ValueError("capacity must be at least 1")
        self._cap = capacity
        self._map: dict[int, _Entry] = {}
        self._head, self._tail = _Entry(), _Entry()
        self._head.next, self._tail.prev = self._tail, self._head

    def _unlink(self, e: _Entry) -> None:
        e.prev.next, e.next.prev = e.next, e.prev

    def _append(self, e: _Entry) -> None:            # insert just before the tail
        last = self._tail.prev
        last.next = e
        e.prev, e.next = last, self._tail
        self._tail.prev = e

    def get(self, key: int) -> object:
        e = self._map.get(key)
        if e is None:
            return -1
        self._unlink(e)
        self._append(e)
        return e.value

    def put(self, key: int, value: object) -> None:
        e = self._map.get(key)
        if e is not None:
            e.value = value
            self._unlink(e)
        else:
            if len(self._map) == self._cap:
                oldest = self._head.next
                self._unlink(oldest)
                del self._map[oldest.key]            # this is why the node stores its key
            e = self._map[key] = _Entry(key, value)
        self._append(e)


print(replay(LinkedLRUCache(2)))
```

```text
['a', -1, 'a', 'c']
```

Every method changes a fixed number of references and does one or two dict operations: O(1) average. Space is O(capacity). "Why does the node store the key?" is a popular follow-up: when you remove the oldest node, you must also delete it from the map, and you need its key for that.

### 2.5 Strategy and follow-ups

**State the dict + linked-list design first**, implement with `OrderedDict` for speed, and offer to write the list by hand.

- **"Does Python have this already?"** For caching function results, yes: `@functools.lru_cache(maxsize=128)` above a function stores results by arguments. The arguments must be hashable. Knowing what the stdlib already solves is a senior signal.
- **"Make it thread-safe."** One `threading.Lock` around both methods. `get` needs it too, because it changes the order. Each method makes several changes that belong together.
- **"Add a time to live (TTL)."** Store `(value, expires_at)`, using `time.monotonic()`, a clock that never jumps backwards. When `get` finds an expired entry, delete it and report a miss. Expired entries that nobody asks for stay until LRU removes them.
- **"Several servers?"** Each process has its own cache, so they can disagree. Then use a shared cache such as Redis.

### 2.6 The section in one minute

LRU: `get` and `put` in O(1) with removal of the least recently used entry. The hash map finds the node, the doubly linked list keeps the order and unlinks from the middle in O(1). Singly linked fails, because unlinking needs the previous node. Two sentinels remove all special cases, and the node stores its key so that eviction can delete the map entry. `OrderedDict` with `move_to_end` and `popitem(last=False)` is this structure ready-made.

---

## 3. Trees — recursion with a shape

### 3.1 The words

Folders in folders, a JSON document, a category with sub-categories: data that contains smaller data of the same kind is a **tree**. A tree has one top node, the **root**. Every other node has exactly one **parent**. A node without children is a **leaf**. A node together with everything below it is a **subtree**. In a **binary tree** each node has at most two children, `left` and `right`.

The **depth** of a node is its distance from the root. The **height** h of a tree is the number of levels here (some books count the steps between levels, one less; ask). A tree with n nodes has a height between about log₂ n, when all levels are full, and n, when every node has one child. The second case is called *degenerate*: it is a linked list.

```python
class T:
    def __init__(self, val: int = 0, left: "T | None" = None, right: "T | None" = None) -> None:
        self.val, self.left, self.right = val, left, right


tree = T(4, T(2, T(1), T(3)), T(6, None, T(7)))
```

```text
        4
      /   \
     2     6
    / \     \
   1   3     7
```

This tree is used in all examples below.

### 3.2 The recursive template

The children of a node are roots of smaller trees. So if you can answer a question for both subtrees, you often need only one more step for the whole tree. Every tree problem is: (1) what do I ask my children for, (2) how do I combine their answers, (3) what's the base case?

*Example: the height.* Ask each child for its height, take the larger one, add 1 for this node. An empty tree has height 0.

```python
def height(node: T | None) -> int:
    if node is None:
        return 0
    return 1 + max(height(node.left), height(node.right))


print(height(tree), height(None))
```

```text
3 0
```

```text
height(4) = 1 + max(height(2), height(6))
              height(2) = 1 + max(height(1), height(3)) = 1 + max(1, 1) = 2
              height(6) = 1 + max(height(None), height(7)) = 1 + max(0, 1) = 2
          = 1 + max(2, 2) = 3
```

Do not follow the calls into the depth while you write. Trust that the call is right for the smaller tree, and check only the combination and the base case. The number of nodes is the same pattern: `1 + size(left) + size(right)`.

**Complexity of nearly every tree recursion:** O(n) time, because each node is visited once with constant work. O(h) space, for the open calls on the path from the root. In Python, a degenerate tree with more than about 1,000 levels raises `RecursionError`. Using `None` as the base case, and not "is a leaf", avoids special code for nodes with one child.

### 3.3 The four traversals

A **traversal** visits every node once. The recursive ones differ only in *when* the node is visited relative to its subtrees.

| Traversal | Order | Example tree | Use it when |
|---|---|---|---|
| pre-order | node, L, R | 4 2 1 3 6 7 | copy/serialize a tree (parents before children) |
| in-order | L, node, R | 1 2 3 4 6 7 | **BST → sorted order** (§4) |
| post-order | L, R, node | 1 3 2 7 6 4 | delete/aggregate children first |
| level-order (BFS) | by depth | 4, 2 6, 1 3 7 | nearest node, "by level" output |

```python
from collections.abc import Iterator


def in_order(node: T | None) -> Iterator[int]:
    if node:
        yield from in_order(node.left)
        yield node.val                   # move this line up or down: pre-order, post-order
        yield from in_order(node.right)


print(list(in_order(tree)))
```

```text
[1, 2, 3, 4, 6, 7]
```

(`yield` makes the function a generator, which delivers one value at a time. `yield from` passes on all values of another generator. The price: each value travels up through all open calls above it, so this short form costs up to O(n · h) in total. That is no problem for a balanced tree. For a deep one, append to a shared list or use the loop of §3.5, both O(n).)

Pre-, in- and post-order are **depth-first (DFS)**: they go down one branch to the end before the next. Level-order is **breadth-first (BFS)** and uses a queue.

### 3.4 Level order

*Problem.* Return the values level by level: `[[4], [2, 6], [1, 3, 7]]`.

```python
from collections import deque


def level_order(root: T | None) -> list[list[int]]:
    if root is None:
        return []
    out: list[list[int]] = []
    q = deque([root])
    while q:
        level: list[int] = []
        for _ in range(len(q)):              # freeze the current level size
            n = q.popleft()
            level.append(n.val)
            if n.left:
                q.append(n.left)
            if n.right:
                q.append(n.right)
        out.append(level)
    return out


print(level_order(tree))
```

```text
[[4], [2, 6], [1, 3, 7]]
```

**Invariant:** when the `while` body starts, the queue holds exactly one complete level. `range(len(q))` is calculated once, before the loop, so the children that are added during the loop wait for the next round. The `for _ in range(len(q))` level-freeze idiom is worth memorizing — it converts plain BFS into per-level BFS with two lines. The variants are small: the largest value of each level, the last of each level ("right side view"), or stop at the first leaf (minimum depth).

O(n) time. The space is the widest level, up to about n/2 nodes. DFS needs O(h). So DFS is cheaper for wide, flat trees, and BFS for deep, thin ones.

### 3.5 Depth-first without recursion

For the "no recursion" follow-up, your own list replaces the call stack.

```python
def pre_order_iter(root: T | None) -> list[int]:
    out: list[int] = []
    st = [root] if root else []
    while st:
        node = st.pop()
        out.append(node.val)
        if node.right:                       # push right first, so left is popped first
            st.append(node.right)
        if node.left:
            st.append(node.left)
    return out


def in_order_iter(root: T | None) -> Iterator[int]:
    st: list[T] = []
    node = root
    while st or node:
        while node:                          # go left as far as possible
            st.append(node)
            node = node.left
        node = st.pop()                      # nothing smaller is left: visit
        yield node.val
        node = node.right                    # then the right subtree, by the same rule


print(pre_order_iter(tree), list(in_order_iter(tree)))
```

```text
[4, 2, 1, 3, 6, 7] [1, 2, 3, 4, 6, 7]
```

In-order, step by step: push 4, 2, 1. Pop 1 and visit it; it has no right child. Pop 2, visit, go to 3. Push 3, pop, visit. Pop 4, visit, go to 6, and so on. **The stack holds the ancestors whose left side is being processed**, which are the nodes the recursion would come back to.

### 3.6 "Answer I return" and "answer I record"

*Problem.* A **path** is a chain of connected nodes that uses each node at most once. It can start and end anywhere and does not need to pass the root. Values can be negative. Return the largest sum of a path with at least one node.

```text
      -10
      /  \
     9    20           best path: 15 → 20 → 7, sum 42
         /  \
        15   7
```

The template of §3.2 has a problem here. The best path of a subtree may turn around inside it (15 → 20 → 7). The parent can't extend such a path, because a path has no branches. What the parent can use is a path that goes *straight down* from the child. So each node handles two different numbers:

- **It returns** the best path that starts here and goes down on one side: `val + max(left, right)`. The parent can extend this.
- **It records** the best path whose highest point is here: `val + left + right`. This is a candidate for the final answer.

A child with a negative contribution is left out: `max(0, …)`.

```python
def max_path_sum(root: T) -> int:
    best = root.val

    def down(node: T | None) -> int:
        nonlocal best                        # assign to the variable of the outer function
        if node is None:
            return 0
        left = max(0, down(node.left))
        right = max(0, down(node.right))
        best = max(best, node.val + left + right)       # record
        return node.val + max(left, right)              # return
    down(root)
    return best


print(max_path_sum(T(-10, T(9), T(20, T(15), T(7)))), max_path_sum(T(-3)))
```

```text
42 -3
```

| Node (post-order) | left, right | records | returns |
|---|---|---|---|
| 9 | 0, 0 | 9 | 9 |
| 15 | 0, 0 | 15 | 15 |
| 7 | 0, 0 | 7 | 7 |
| 20 | 15, 7 | **42** | 35 |
| −10 | 9, 35 | 34 | 25 |

Starting with `best = 0` is the usual bug: a tree with only negative values would give 0. O(n) time, O(h) space. The same distinction solves the *diameter* (longest path counted in steps) and "is the tree balanced?". It is the general trick for dynamic programming on trees.

### 3.7 Problems

#### Problem 3-A: Invert a tree

Mirror a binary tree, so that every left and right child change places, and return the root. The example tree becomes 4 with children 6 (left child 7) and 2 (children 3 and 1).

<details markdown="1">
<summary><strong>Hints</strong></summary>

**Hint 1.** Assume that both subtrees are already mirrored. What is left to do at this node?

</details>

<details markdown="1">
<summary><strong>Solution</strong></summary>

```python
def invert(node: T | None) -> T | None:
    if node:
        node.left, node.right = invert(node.right), invert(node.left)
    return node


print(level_order(invert(T(4, T(2, T(1), T(3)), T(6, None, T(7))))))
```

```text
[[4], [6, 2], [7, 3, 1]]
```

The right side is evaluated completely before the assignment, so nothing is lost. As two separate lines without a temporary name, the second would read the child that was already replaced. O(n) time, O(h) space. It changes the tree in place; ask whether that is allowed.

</details>

#### Problem 3-B: Same tree, symmetric tree

(a) Return `True` if two trees have the same shape and values. (b) Return `True` if one tree is its own mirror image. `1` with children `2` and `2` is symmetric. If both 2s have only a *left* child 3, it is not.

<details markdown="1">
<summary><strong>Hints</strong></summary>

**Hint 1.** Recurse on *pairs* of nodes. Which pairs can you decide at once?

**Hint 2.** For the mirror, compare the left child of one with the right child of the other.

</details>

<details markdown="1">
<summary><strong>Solution</strong></summary>

```python
def same(a: T | None, b: T | None) -> bool:
    if a is None or b is None:
        return a is b                        # True only if both are None
    return a.val == b.val and same(a.left, b.left) and same(a.right, b.right)


def symmetric(root: T | None) -> bool:
    def mirror(a: T | None, b: T | None) -> bool:
        if a is None or b is None:
            return a is b
        return a.val == b.val and mirror(a.left, b.right) and mirror(a.right, b.left)
    return root is None or mirror(root.left, root.right)


print(same(tree, tree), symmetric(T(1, T(2, T(3)), T(2, None, T(3)))),
      symmetric(T(1, T(2, T(3)), T(2, T(3)))))
```

```text
True True False
```

O(n) time (it stops at the first difference), O(h) space. The bug to avoid is reading `a.val` before both are checked for `None`.

</details>

#### Problem 3-C: Root-to-leaf path with a given sum

Return `True` if some path from the root down to a **leaf** has exactly the given sum. In the example tree, 9 → `True` (4 + 2 + 3), and 10 → `False` (4 + 6 = 10, but 6 is not a leaf).

<details markdown="1">
<summary><strong>Hints</strong></summary>

**Hint 1.** Pass information *down*: what sum is still missing below this node?

**Hint 2.** Where do you decide: at `None` or at a leaf? Test your idea with the sum 10.

</details>

<details markdown="1">
<summary><strong>Solution</strong></summary>

```python
def has_path_sum(node: T | None, target: int) -> bool:
    if node is None:
        return False
    if node.left is None and node.right is None:         # a leaf decides
        return node.val == target
    rest = target - node.val
    return has_path_sum(node.left, rest) or has_path_sum(node.right, rest)


print(has_path_sum(tree, 9), has_path_sum(tree, 10), has_path_sum(None, 0))
```

```text
True False False
```

Here the base case *must* look at the leaf. "At `None`, return whether the rest is 0" would accept 4 → 6 through the missing left child of 6. O(n) time, O(h) space.

</details>

#### Problem 3-D: Lowest common ancestor

Given a tree and two of its nodes p and q, return the lowest node that has both of them in its subtree. A node counts as its own ancestor. In the example tree: 1 and 3 → 2; 1 and 7 → 4; 2 and 3 → 2.

<details markdown="1">
<summary><strong>Hints</strong></summary>

**Hint 1.** Ask each subtree: "Do you contain p or q? If yes, give me what you found."

**Hint 2.** If both sides give an answer, what does this mean for the current node?

**Hint 3.** If the current node *is* p, do you still have to look below it?

</details>

<details markdown="1">
<summary><strong>Solution</strong></summary>

```python
def lca(node: T | None, p: T, q: T) -> T | None:
    if node is None or node is p or node is q:
        return node
    left, right = lca(node.left, p, q), lca(node.right, p, q)
    if left and right:
        return node                          # one on each side: they meet here
    return left or right                     # both on one side, or only one found


one, three, seven = tree.left.left, tree.left.right, tree.right.right
print(lca(tree, one, three).val, lca(tree, one, seven).val, lca(tree, tree.left, three).val)
```

```text
2 4 2
```

The call returns the answer if both nodes are below, the one it found if only one is below, and `None` otherwise. When it reaches p, it can stop: if q is below p, then p is the answer, and if q is somewhere else, a higher node sees one result from each side. This relies on both nodes being in the tree. O(n) time, O(h) space. For a binary *search* tree there is a faster way: Problem 4-B.

</details>

### 3.8 The section in one minute

A subtree is a tree, so: ask the children, combine, base case `None`. O(n) time, O(h) space, and h can be n. Pre-order visits parents first, post-order children first, in-order gives sorted values in a BST, level-order uses a queue and freezes `len(q)`. When the parent can't use the same number that you want as the answer, return one and record the other. Without recursion: a stack; push the right child first for pre-order.

---

## 4. BSTs — the ordering invariant

### 4.1 The problem and the rule

A sorted list finds a value in O(log n) with binary search, but an insertion moves elements, O(n). A **binary search tree (BST)** puts the binary search into the shape of a tree, so that an insertion adds one node and moves nothing.

**Invariant:** left subtree < node < right subtree, *for the entire subtree*, not just the child. At each node, one comparison tells you on which side a value must be.

```python
def search(node: T | None, target: int) -> T | None:
    while node and node.val != target:
        node = node.left if target < node.val else node.right
    return node


def insert(node: T | None, val: int) -> T:
    if node is None:
        return T(val)                        # the free place where the search ended
    if val < node.val:
        node.left = insert(node.left, val)
    elif val > node.val:
        node.right = insert(node.right, val)
    return node                              # an equal value is already there: ignore


bst: T | None = None
for v in (4, 2, 6, 1, 3, 7):
    bst = insert(bst, v)
print(same(bst, tree), search(bst, 3).val, search(bst, 5))
```

```text
True 3 None
```

Searching 3: 3 < 4, go left; 3 > 2, go right; found. Searching 5: right to 6, left to `None`: absent.

Deletion has three cases. A leaf is removed. A node with one child is replaced by that child. A node with two children takes the value of the next larger node (go right once, then left as far as possible), and that node, which has at most one child, is removed instead.

### 4.2 Height is everything

Search, insert and delete walk down one path: **O(h)**. With full levels, h is about log₂ n: 20 for a million nodes. But the shape depends on the order of insertion. Insert 1, 2, 3 and every value goes to the right:

```text
sorted inserts                 after one rotation at 1
1                                     2
 \                                   / \
  2              ---->              1   3
   \
    3
```

The left tree is a linked list: h = n, and every operation is **O(n)**. Sorted input is common in practice (timestamps, increasing IDs).

**Self-balancing trees** prevent this. After each change they check a balance rule and repair the shape with **rotations**, as in the picture: a child moves up, its parent moves down, and the order of the values stays the same. An **AVL tree** keeps the heights of the two sides of each node within 1. A **red-black tree** has a looser rule, based on node colours, and needs fewer repairs. Both guarantee O(log n). Know the problem they solve and the guarantee. You will rarely be asked to write rotations in a Python interview. A database B-tree solves the same problem with many keys per node (`foundations/04_database_internals.md` §3).

### 4.3 Validation: the classic trap

*Problem.* Return `True` if a binary tree is a valid BST (all values different).

The broken solution compares each node only with its children:

```text
      5
     / \
    1   8          every child is on the correct side of its parent,
       / \         but 4 is in the right subtree of 5 and 4 < 5
      4   9
```

The rule is about the whole subtree. Each step down limits the allowed range: to the right of 5 everything must be > 5, and to the left of 8 also < 8. So pass the range down.

```python
def is_valid_bst(node: T | None, lo: float = float("-inf"), hi: float = float("inf")) -> bool:
    if node is None:
        return True
    if not lo < node.val < hi:
        return False
    return (is_valid_bst(node.left, lo, node.val)
            and is_valid_bst(node.right, node.val, hi))


print(is_valid_bst(tree), is_valid_bst(T(5, T(1), T(8, T(4), T(9)))))
```

```text
True False
```

At the node 4 the range is (5, 8), so the answer is `False`. (`float("-inf")` is smaller than every number, so the root has no limits.) The alternative: an in-order traversal must be strictly increasing. Compare each value with the one before. Both are O(n) time and O(h) space.

### 4.4 Trees in real Python code

**Say the Python angle:** "Python has no stdlib balanced BST; `sorted list + bisect` or `sortedcontainers.SortedList` fill the niche. A dict beats a BST for pure lookup — a BST earns its keep when you need *ordered* operations: range queries, floor/ceiling, rank."

- *Floor/ceiling* of x: the largest value ≤ x, and the smallest ≥ x. *Rank*: how many values are smaller than x.
- `bisect.insort` keeps a list sorted. The insertion is O(n), but it is one fast block move in C, good up to many thousands of elements.
- `sortedcontainers` is a third-party package. Its `SortedList` is made of many short sorted lists, so an insertion moves only a small part.

### 4.5 Tries

A **trie** (or prefix tree) stores words letter by letter, and words with the same beginning share a path. It answers "is there a word with this prefix?" in time proportional to the length of the prefix, whatever the number of words. Uses: autocomplete, spellcheck, longest-prefix matching such as finding the card issuer from the first digits of a card number.

```text
words: to, tea, ten            root
                                └─ t
                                   ├─ o *
                                   └─ e
                                      ├─ a *         * = a word ends here
                                      └─ n *
```

In Python a node is a dict from a letter to the next node, plus an end marker. Problem 4-C builds one.

### 4.6 Problems

#### Problem 4-A: Kth smallest value in a BST

Return the kth smallest value, counting from 1. You may assume 1 ≤ k ≤ n. In the example tree, k = 1 → 1 and k = 5 → 6.

<details markdown="1">
<summary><strong>Hints</strong></summary>

**Hint 1.** Which traversal visits a BST in sorted order?

**Hint 2.** You do not need the whole list. Which version of the traversal can stop early?

</details>

<details markdown="1">
<summary><strong>Solution</strong></summary>

```python
from itertools import islice


def kth_smallest(root: T | None, k: int) -> int:
    return next(islice(in_order_iter(root), k - 1, None))


print(kth_smallest(tree, 1), kth_smallest(tree, 5))
```

```text
1 6
```

`in_order_iter` (§3.5) is a generator, so it does only the work that is asked for. `islice(it, k - 1, None)` skips k − 1 values, and `next` takes the following one. In an interview, writing the loop of `in_order_iter` with a counter is just as good. O(h + k) time, O(h) space. For many such questions on a changing tree, store the subtree size in each node: then one walk down, O(h), is enough.

</details>

#### Problem 4-B: Lowest common ancestor in a BST

The same question as 3-D, for a BST and two values p and q that are in the tree. Use the order. O(h) time, O(1) space.

<details markdown="1">
<summary><strong>Hints</strong></summary>

**Hint 1.** If both values are smaller than the current node, where is the answer?

**Hint 2.** What does it mean if they are not both on the same side?

</details>

<details markdown="1">
<summary><strong>Solution</strong></summary>

```python
def lca_bst(node: T, p: int, q: int) -> T:
    while True:
        if p < node.val and q < node.val:
            node = node.left
        elif p > node.val and q > node.val:
            node = node.right
        else:
            return node                      # they separate here, or node is one of them


print(lca_bst(tree, 1, 3).val, lca_bst(tree, 1, 7).val, lca_bst(tree, 2, 3).val)
```

```text
2 4 2
```

The first node whose value lies between p and q (or equals one of them) is the last node that both search paths share. O(h) time: one path instead of the whole tree.

</details>

#### Problem 4-C: Implement a trie

Write a class with `insert(word)`, `contains(word)` and `starts_with(prefix)`. After inserting "tea" and "ten": `contains("tea")` → `True`, `contains("te")` → `False`, `starts_with("te")` → `True`.

<details markdown="1">
<summary><strong>Hints</strong></summary>

**Hint 1.** Nested dicts: `{"t": {"e": {"a": {}, "n": {}}}}`.

**Hint 2.** This picture can't tell "te" from "tea". What must be marked?

**Hint 3.** Both queries walk along the letters. They differ only at the end.

</details>

<details markdown="1">
<summary><strong>Solution</strong></summary>

```python
class Trie:
    _END = ""                                # can't collide with a one-letter key

    def __init__(self) -> None:
        self._root: dict = {}

    def insert(self, word: str) -> None:
        node = self._root
        for ch in word:
            node = node.setdefault(ch, {})   # get the child, create it if missing
        node[self._END] = True

    def _walk(self, text: str) -> dict | None:
        node = self._root
        for ch in text:
            if ch not in node:
                return None
            node = node[ch]
        return node

    def contains(self, word: str) -> bool:
        node = self._walk(word)
        return node is not None and self._END in node

    def starts_with(self, prefix: str) -> bool:
        return self._walk(prefix) is not None


trie = Trie()
trie.insert("tea")
trie.insert("ten")
print(trie.contains("tea"), trie.contains("te"), trie.starts_with("te"), trie.starts_with("x"))
```

```text
True False True False
```

Every operation is O(length of the word). Space is at most the total number of letters. A set of words is simpler and as fast for `contains`; the trie is worth it for prefixes. (With an empty trie, `starts_with("")` returns `True`. Mention such an edge case and ask.)

</details>

### 4.7 The section in one minute

BST: everything left is smaller, everything right is larger, for whole subtrees. Search, insert and delete are O(h): log n if balanced, n if values arrive sorted. AVL and red-black trees guarantee log n with rotations. Validate with a range that gets narrower on the way down, or with a strictly increasing in-order traversal. Kth smallest: in-order, stop at k. LCA: the first node between the two values. Python has no balanced tree in the stdlib: use a dict for lookup, and a sorted list with `bisect` or `SortedList` for ordered questions. Trie: one dict per letter, plus an end marker.

---

## 5. Serialization — the design-flavored tree question

### 5.1 The problem

To **serialize** is to turn an object into text or bytes, so that it can be stored or sent. To *deserialize* is to build it again. *Statement:* write both functions for any binary tree of integers, so that `deserialize(serialize(t))` gives an equal tree. The format is your choice.

The pre-order values alone are not enough. Both of these trees give `1,2`:

```text
  1            1
 /              \
2                2
```

What is missing is the information "there is nothing here". So write a marker, `#`, for every missing child. The first tree becomes `1,2,#,#,#` and the second `1,#,2,#,#`.

### 5.2 The solution

```python
def serialize(root: T | None) -> str:
    parts: list[str] = []

    def walk(node: T | None) -> None:
        if node is None:
            parts.append("#")
            return
        parts.append(str(node.val))
        walk(node.left)
        walk(node.right)
    walk(root)
    return ",".join(parts)


def deserialize(s: str) -> T | None:
    vals = iter(s.split(","))

    def build() -> T | None:
        v = next(vals)
        if v == "#":
            return None
        node = T(int(v))
        node.left = build()                  # uses up exactly the tokens of the left subtree
        node.right = build()                 # continues where the left one stopped
        return node
    return build()


text = serialize(tree)
print(text)
print(same(deserialize(text), tree), serialize(None), deserialize("#"))
```

```text
4,2,1,#,#,3,#,#,6,#,7,#,#
True # None
```

Read `4,2,1,#,#,3,#,#,6,#,7,#,#` as `build` does: 4 is the root. Its left subtree starts with 2, whose left is 1 with two empty children, and whose right is 3 with two empty children. Now the left side of 4 is complete, *without any marker for "end of left side"*, because every subtree ends exactly when its last child is known. The next token, 6, starts the right side.

**The shared iterator** is the elegant part: all recursive calls take tokens from the same `vals`. Every `next` moves one place forward for everybody, so no index has to be passed around and returned.

A tree with n nodes has n + 1 missing children, so the text has 2n + 1 tokens. O(n) time and space for both functions. Collecting parts in a list matters: returning `f"{node.val},{left},{right}"` from each call copies the text of the subtree again at every level, which is O(n²) for a degenerate tree.

### 5.3 Follow-ups

- **"What if the tree is very deep?"** The recursion hits Python's limit at about 1,000 levels. Use an explicit stack, or a level-order format with a queue.
- **"What if the values are strings?"** A value could contain a comma or be `#`. Escape them, or write the length before each value, or use JSON.
- **"Can a BST be shorter?"** Yes. The pre-order values alone are enough, because the order of the values tells you where the left subtree ends.
- **"What if the input comes from outside?"** Check it: `next` raises `StopIteration` if tokens are missing, and tokens left over at the end mean a damaged text. Never use `pickle` for data you don't trust, because loading it can run code.

Bridge to real life: a stream of bytes has no structure of its own, so every format must say where things end or that they are absent. Null markers are one way. Writing the length first, as many network protocols do, is another.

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
11. What is the space complexity of a recursive tree function, and when does it become a problem in Python?
12. In the hand-written LRU cache, why does each node store its key, and what are the two sentinels for?

<details markdown="1">
<summary><strong>Answers</strong></summary>

**1.** To remove or insert a node you change the `next` of the node before it. With a dummy in front, every real node has one before it. The two cases that disappear: changing the first node, and an empty list. Return `dummy.next`.

**2.** See §1.3: save `cur.next`, point `cur.next` to `prev`, move `prev` and `cur`, return `prev`. The recursive version uses one call frame per node, so O(n) memory, and it fails with `RecursionError` at about 1,000 nodes with default settings.

**3.** When both are in the cycle, the distance that fast needs to reach slow shrinks by exactly 1 per round, because fast moves 2 and slow moves 1. So it becomes 0 and can't be jumped over. Entry: put one pointer back to the head and move both one step at a time; they meet at the entry. Reason: with a steps from head to entry and b from entry to the meeting point, a + b is a whole number of rounds, so a more steps from the meeting point end exactly at the entry.

**4.** The dict finds the entry for a key in O(1). The list keeps the order of use, and a doubly linked node can be taken out of the middle in O(1). In a singly linked list you must find the previous node first, which is O(n). `OrderedDict` is a dict with such a list inside: `move_to_end` marks a key as newest, `popitem(last=False)` removes the oldest.

**5.** In-order: left, node, right. For the kth smallest, run it iteratively with a stack (§3.5) and stop at the kth value: O(h + k).

**6.** The rule holds for whole subtrees. Counterexample: root 5, right child 8, and 8 has the left child 4. Each child is on the correct side of its parent, but 4 is to the right of 5. Fix: pass the allowed range `(lo, hi)` down, or check that the in-order traversal is strictly increasing.

**7.** A large height. Inserting sorted values makes every node a right child, and the tree becomes a linked list with h = n. Self-balancing trees (AVL, red-black, B-trees) repair the shape after changes and guarantee O(log n).

**8.** `while q:` then `for _ in range(len(q)):` pop one node and append its children. At the start of the `while` body, the queue holds exactly one level. `len(q)` is evaluated once, so it is the size of this level, and the children added meanwhile belong to the next round.

**9.** The best path through a node can use both sides, but a parent can only continue a path that goes down on one side. So the node returns `val + max(left, right)`, which can be extended, and records `val + left + right`, which is a finished candidate.

**10.** Without markers, different trees give the same values: 1 with left child 2 and 1 with right child 2 are both `1,2`. With markers, each subtree is complete in itself. All recursive calls share the iterator, so after the left subtree is built, it stands exactly at the start of the right one. No index is needed.

**11.** O(h), one frame per level on the current path: log n for a balanced tree, n for a degenerate one. At about 1,000 levels Python raises `RecursionError`. Then use an explicit stack.

**12.** When the oldest node is removed, its entry in the dict must be deleted too, and for this you need the key. The sentinels are dummy nodes at both ends, so every real node has two neighbours and linking or unlinking needs no `None` checks.

</details>

---

## 7. Talking through a problem in the interview

### 7.1 What to say for lists and trees

The six steps are in `week6_algorithms/01_complexity_arrays_strings.md` §9. For the problems of this chapter, add these:

- **Draw.** Three or four nodes with arrows. For a tree, include a node with only one child.
- **For linked lists**, say which reference you save before you overwrite it, and what each name points to after the step.
- **For trees**, say the contract of your function in one sentence before the code: "`down(node)` returns the best path that starts at this node and goes down." Most tree bugs are functions with two half-contracts.
- **Edge cases to name:** empty input, one node, a node with one child, a chain (recursion depth), equal values.
- **Ask:** "May I change the input?", "Are the values unique?", "How deep can the tree be?"

### 7.2 A worked example

*"A company has a tree of cost centres. Is the tree balanced: at every node, do the heights of the two sides differ by at most 1?"*

> **Restate.** "At *every* node, not only at the root. The empty tree is balanced."
>
> **Brute force.** "A height function, called at each node for both sides. In a chain, the height at each level walks through everything below, so that's O(n²)."
>
> **Wasted work.** "The heights are computed again and again. If a call returns the height, the parent can use it directly. That's post-order: children first. O(n)."
>
> **Contract.** "`check(node)` returns the height of the subtree if it is balanced, and −1 if it is not."

```python
def is_balanced(root: T | None) -> bool:
    def check(node: T | None) -> int:
        if node is None:
            return 0
        left = check(node.left)
        if left == -1:
            return -1                        # already broken below: stop early
        right = check(node.right)
        if right == -1 or abs(left - right) > 1:
            return -1
        return 1 + max(left, right)
    return check(root) != -1


chain = T(1, None, T(2, None, T(3)))
print(is_balanced(tree), is_balanced(chain), is_balanced(None))
```

```text
True False True
```

> **Trace.** "In the chain, 3 returns 1. Node 2 has heights 0 and 1, so it returns 2. Node 1 has 0 and 2, a difference of 2, so −1: not balanced."
>
> **Close.** "O(n) time, each node once. O(h) space for the recursion. If the tree can be thousands of levels deep, I'd use an explicit stack."

This is again "return one thing, use it for another" from §3.6: the function returns the height, although the question asks for yes or no.

### 7.3 The answer to have ready

**Q: "How do you reverse a linked list, and what are the trade-offs?"**
→ "Iteratively with two pointers — prev starts None, and I flip each node's next to point backwards as I walk, one pass, O(n) time, O(1) space. Recursion is also O(n) time but costs O(n) call stack, and CPython's ~1000-frame recursion limit makes that a real failure mode for long lists, not a theoretical one. In actual Python code I'd reach for list/deque and never hand-roll — but the pointer reasoning is the point of the exercise, and it's the same reasoning as Python's reference semantics."
