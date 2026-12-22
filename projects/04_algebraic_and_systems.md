# P-Week 4a — AlgebraicObject and the Turing Machine Interpreter

> **Repos:** [AlgebraicObject](https://github.com/Luispapiernik/AlgebraicObject) · the C++ Turing Machine Language interpreter (on your CV)
> **Pair with:** Main program Day 32 (SOLID / LSP) and Day 11 (MRO, inheritance).
>
> These two are your **"depth" projects.** They're what you reach for when an interviewer wants to know whether there's a computer scientist under the backend engineer.

The statements about "your code" follow the public source of AlgebraicObject as of December 2026. The source of the C++ interpreter isn't public, so its details are marked **check in your code**.

---

# Part 1 — AlgebraicObject

## 1. What it is

A small Python library for finite algebraic structures: **Semigroup → Monoid → Group**. You give it a set of elements and a multiplication table, and you can ask questions about the structure. The answers are cached.

```text
Semigroup  = (A, *) where * is associative
Monoid     = Semigroup + identity element
Group      = Monoid + every element invertible
```

**The class hierarchy mirrors the mathematical hierarchy**, and that makes the project useful in an interview: it's a case where inheritance is correct.

### 1.1 The mathematics, from a backend problem

You need to add up the payments of a day. The data is split over three servers (*shards*). Each server adds its own part, and one server combines the partial results. When is that allowed?

```python
from functools import reduce


def average(a: float, b: float) -> float:
    return (a + b) / 2


amounts = [10, 20, 60]
print("sum:    ", (10 + 20) + 60, 10 + (20 + 60))
print("average:", average(average(10, 20), 60), average(10, average(20, 60)))

shards = [[10, 20], [], [60]]
print("by shard:", reduce(lambda a, b: a + b, (sum(shard) for shard in shards)))
```

Output:

```text
sum:     90 90
average: 37.5 25.0
by shard: 90
```

`reduce` combines a sequence into one value, two items at a time. The three structures describe exactly what you may do:

- **Associative** means that the grouping doesn't matter: `(a * b) * c = a * (b * c)`. The sum has this property, so each shard can work alone. The average of averages doesn't, and the result depends on how the data was split. A set with an associative operation that never leaves the set is a **semigroup**.
- An **identity element** (or *unit*, the word in your code) changes nothing: `e * a = a * e = a`. For the sum it's 0. It answers the question "what does the empty shard return?". A semigroup with an identity is a **monoid**.
- An **inverse** of `a` is a partner that brings you back to the identity: `a * b = b * a = e`. For the sum, the inverse of 60 is −60, so a payment can be removed from a total without adding everything again. A monoid in which every element has an inverse is a **group**.

One more word: an operation is **commutative** if the order doesn't matter, `a * b = b * a`. Joining strings is associative, but not commutative. A commutative group is also called *abelian*.

Here `*` is only a name for "the operation". It can be addition.

### 1.2 The multiplication table

A finite structure can be written as a table. This is addition on a clock with three hours, called Z3 in your tests. `1 * 2` means "1 plus 2, then the rest after dividing by 3", which is 0:

```text
 *  | 0  1  2
----+---------
 0  | 0  1  2
 1  | 1  2  0
 2  | 2  0  1
```

Row 0 and column 0 repeat the header, so 0 is the identity. Every row contains a 0, so every element has an inverse: 1 and 2 are partners. It's a group.

The code to build it in your library, using the default format, in which the first row and the first column are labels:

```python
from algebraic_objects.groups import Group

z3 = Group("Z3", [0, 1, 2], [[0, 0, 1, 2],
                             [0, 0, 1, 2],
                             [1, 1, 2, 0],
                             [2, 2, 0, 1]])
```

### 1.3 What is in the repository

The code is in the package `algebraic_objects`:

| File | Content |
|---|---|
| `semigroups.py` | `SemiGroup`: almost all of the code. Checks the table, answers the questions, holds the caches |
| `monoids.py` | `Monoid(SemiGroup)`: only a constructor. It raises `IsNotMonoidError` if there is no identity |
| `groups.py` | `Group(Monoid)`: only a constructor. It raises `ElementWithoutInverseError` if an element has no inverse |
| `errors.py` | The exceptions. All of them inherit from `MathError` |
| `test/` | 17 tests with `unittest`, the test library that comes with Python: 15 for `SemiGroup`, one for `Monoid`, one for `Group` |

### 1.4 How to introduce it

The README is written as an exercise statement: it names the methods, says which results need a cache, and asks the reader questions. In this chapter, "the statement" means that README. The list of methods, the cached results and the two subclasses come from it. Your job in the interview is to explain *why* each of them is right, and what you'd change.

> 🎯 **The opening sentence:** "It started from an exercise statement about finite algebraic structures. I keep it because it taught me when inheritance is right, and because I can now see what I'd change."

A project that began as an exercise is a normal thing to show. The value is in what you can explain about it.

### 1.5 The section in one minute

A finite structure is a set plus a table. Associative: semigroup. With an identity: monoid. With inverses: group. The library has one large class, `SemiGroup`, and two subclasses that check one extra guarantee each. It began as an exercise, and one sentence at the start is enough to say so.

---

## 2. 🎯 Why this is your best Liskov Substitution story

Most discussions of the Liskov substitution principle (LSP) use Square/Rectangle, which is artificial. **You have a real case, and it goes the right way.**

### 2.1 The principle, and the way it usually breaks

A function was written for a base class. Somebody passes an object of a subclass. LSP says that the function must still work.

"Work" is defined by the *contract* of each method: what the caller must provide (the *precondition*) and what the method promises (the *postcondition*). A subclass may ask for less and promise more. It may not ask for more or promise less.

The classic violation is a `Square` that inherits from a `Rectangle` with a method `set_width`. The rectangle promises that the height stays the same. The square must change the height too, so it breaks the promise, and the caller calculates a wrong area without any error. The full example with output is in `week4_architecture/01_patterns_solid.md`, under "L — Liskov Substitution".

### 2.2 Why Semigroup → Monoid → Group is correct

A group *is* a monoid, and a monoid *is* a semigroup. This is the definition and not an analogy. Everything that is true for all semigroups is true for groups. So a function that needs only associativity accepts all three:

```python
def combine(structure, items):          # needs only a semigroup
    result = items[0]
    for item in items[1:]:
        result = structure.op(result, item)
    return result
```

Two questions usually follow.

**"But the constructor of `Group` is stricter. Isn't that a stronger precondition?"** The constructor rejects tables that `SemiGroup` accepts. That's allowed, because LSP is about *existing objects* that are used through the base type. The caller of `combine` receives an object that is already built.

**"Would it still work if the objects could change?"** No. Imagine a method `set_product(a, b, c)` that changes one cell of the table. For a semigroup it could be fine, and for a group it could destroy the inverses. `Group` would have to refuse, and that's the Square problem again. **The hierarchy is safe because no method changes the structure.**

### 2.3 What the subclasses do in your code today

You might expect that `Monoid.has_unit()` is simply `return True`. It isn't. The real `Monoid` is this constructor and nothing more (docstring and default value shortened):

```python
class Monoid(SemiGroup):
    def __init__(self, name, elements, multiplicationTable, format):
        super().__init__(name, elements, multiplicationTable, format)

        if not super().has_unit():
            raise IsNotMonoidError()
```

`Group` has the same form, with a loop that calls `has_inverse` for every element. **Neither class overrides a single query method.**

So what do the subclasses give you?

- **A guarantee in the type.** A function that receives a `Monoid` can call `unit()` without handling the case "there is none".
- **A warm cache.** The constructor of `Monoid` had to find the identity, and the search result is stored. Later calls to `has_unit()` and `unit()` read it, so they take constant time, O(1). `Group` has already searched the inverses of all elements. The queries are cheap, but because of the cache and not because of an override.

### 2.4 What the mathematics would allow

The statement ends with the request to specialise the methods in the subclasses "progressively". That step isn't done. This is what it would look like. `n` is the number of elements, and O(n²) means that the work grows with the square of n:

| Method | Your `SemiGroup` (first call) | Possible override in `Monoid` | Possible override in `Group` |
|---|---|---|---|
| `has_unit()` | Search, at most O(n²) | `return True` | `return True` |
| `unit()` | The same search | Return the stored element | Return the stored element |
| `has_inverse(x)` | O(n) search; `SemigroupWithoutUnitError` if there is no identity | O(n) search; the error can't happen | `return True` |
| `inverse(x)` | O(n) search; returns `None` if there is none | The same | Always returns an element |
| `cancellable(x)` | Uses `has_inverse(x)`, see §2.5 | Correct here | `return True` |

Your `has_unit` contains a small optimisation that you can mention. An identity satisfies `e * e = e`. So the code first tests that one product, and compares a candidate with all other elements only if it passes. In a group exactly one element passes the first test. The worst case stays O(n²).

**A detail that shows understanding:** `Monoid.__init__` calls `super().has_unit()` and not `self.has_unit()`. If `Monoid` later overrides `has_unit` with `return True`, then `self.has_unit()` would always pass the check, and every table would be accepted. `super()` starts the search for the method *after* `Monoid` in the class order, so the real search runs.

### 2.5 The theorem about `cancellable`

An element `a` is **left-cancellable** if you may remove it from both sides: from `a * x = a * y` follows `x = y`. In ordinary multiplication, 3 is cancellable and 0 is not, because `0 * 5 = 0 * 7` and 5 isn't 7.

**The theorem: in a finite monoid, `a` is cancellable exactly when `a` has an inverse.** Your README mentions it, without the word *finite* in that sentence. The proof has two directions.

1. **With an inverse, you can cancel.** Multiply `a * x = a * y` on the left by the inverse `b`. Associativity gives `(b * a) * x = (b * a) * y`, so `x = y`.
2. **If you can cancel, there is an inverse.** Multiply `a` by all `n` elements. Cancellable means that the n results are all different. In a set with n elements, n different results are *all* elements. So one of them is the identity: `a * b = e`. And `b` works on the other side too: `a * (b * a) = (a * b) * a = a = a * e`, and cancelling `a` gives `b * a = e`.

*Finite* is needed in step 2. In the natural numbers with addition, everything can be cancelled, but only 0 has an inverse.

A test over all monoids with three elements in which element 0 is the identity:

```python
from itertools import product

Table = dict[tuple[int, int], int]
N = range(3)


def left_cancellable(table: Table, a: int) -> bool:
    return len({table[a, x] for x in N}) == len(N)


def invertible(table: Table, a: int) -> bool:
    return any(table[a, b] == 0 == table[b, a] for b in N)


def associative(table: Table) -> bool:
    return all(table[table[a, b], c] == table[a, table[b, c]] for a, b, c in product(N, repeat=3))


monoids: list[Table] = []
for w, x, y, z in product(N, repeat=4):
    table = {(0, a): a for a in N} | {(a, 0): a for a in N} | {(1, 1): w, (1, 2): x, (2, 1): y, (2, 2): z}
    if associative(table):
        monoids.append(table)

print("monoids:", len(monoids))
print("same answer everywhere:", all(left_cancellable(t, a) == invertible(t, a) for t in monoids for a in N))
print("most right inverses of one element:", max(sum(t[a, b] == 0 for b in N) for t in monoids for a in N))

second: Table = {(a, b): b for a in N for b in N}
print("x*y=y: associative", associative(second), "| cancellable", left_cancellable(second, 1))
```

Output:

```text
monoids: 11
same answer everywhere: True
most right inverses of one element: 1
x*y=y: associative True | cancellable True
```

`product(N, repeat=4)` produces all ways to fill the four free cells of the table. `left_cancellable` puts one row into a set: if no value repeats, the set has n members. That test takes O(n) steps and needs no theorem.

**Now look at your code.** `left_cancellable(x)` is one line: `return self.has_left_inverse(x)`. The theorem isn't an optimisation of a general method. It's the *only* implementation, and it sits in the base class. For a monoid the answer is right. For a semigroup without an identity the method raises `SemigroupWithoutUnitError`, although the question has an answer. The last line of the output is such a case: with the operation "take the second one", every element is left-cancellable and there is no identity.

> 🎯 **How to say it:** "In a finite monoid, cancellable and invertible are the same, so I answer one question with the other. Reading it again, I put that shortcut in the wrong class. It's valid only with an identity, so it belongs in `Monoid`, and `SemiGroup` needs the general test: put the row in a set and check that nothing repeats."

This shows the principle from the other side: **a method in the base class must be true for the base class.**

### 2.6 The section in one minute

> 🎯 "A monoid is a semigroup with an identity, and a group is a monoid where every element has an inverse. Each subclass keeps all the promises and adds one, so any function that accepts a semigroup accepts a group. There's no Square/Rectangle problem, because the subclass adds a guarantee and no method changes the structure.
>
> In my code the subclasses only check their extra guarantee in the constructor. The next step would be to use it: `has_unit` becomes `return True`. **That's what I think inheritance is good for: a subtype that keeps the same contract, sometimes with less work, because it knows more.** Reusing code is a side effect."

---

## 3. The caching strategy

The statement asks for a cache in most queries: `has_unit`, `unit`, `check_commutativity`, `has_right_inverse`, `right_inverse`, `right_inverses`, `commutators`.

### 3.1 How it works in your code

The constructor creates an empty place for every answer. A query looks there first and calculates only if the place is empty:

```python
# in __init__
self._unit = False                                        # False = not searched yet
self._right_inverses = {element: None for element in elements}

# in unit()
if self._unit is False:
    self.has_unit()                                       # searches and stores
return self._unit                                         # None = searched, there is none
```

There are three states: not searched, searched and found, searched and not found. A cache that forgets the third state repeats the most expensive search every time, because "nothing found" looks like "not searched". Your code handles this correctly.

⚠️ **One weak point: `False` is used as the marker.** A structure can contain the element `False`. Take the two truth values with the operation *or*: the identity is `False`. After a successful search `_unit` is `False`, which means "not searched yet", so the search runs again at each call. The answer stays right and the cache is useless. A marker must be a value that can't be an element:

```python
_NOT_SEARCHED = object()        # a new object is identical only to itself
```

### 3.2 Why caching is safe here, and what breaks it

An answer in a cache stays right as long as the data behind it doesn't change. All answers here depend on two things, the elements and the table. No method of the class changes them.

Be careful with the sentence "these objects are immutable". **That's the intention, but Python doesn't enforce it and the constructor leaves a door open.** With the dictionary format it stores the dictionary that the caller passed, not a copy:

```python
from types import MappingProxyType

table = {("a", "a"): "a"}
alias = table                                   # what your constructor does
copy = MappingProxyType(dict(table))            # a private copy, read-only

table["a", "a"] = "changed"
print(alias["a", "a"], copy["a", "a"])
try:
    copy["a", "a"] = "x"
except TypeError as error:
    print(error)
```

Output:

```text
changed a
'mappingproxy' object does not support item assignment
```

If the caller changes the table later, the cached answers are wrong and nothing reports it. In a test with a shortened copy of the class, `check_commutativity()` still returned `True` after a change that made the table non-commutative. `dict(table)` makes the copy. `MappingProxyType` is a read-only view from the standard library.

There is a second door. For a commutative structure, `commutators(x)` returns `self.elements`, the internal set itself. A caller who adds something to the result changes the structure. Returning a `frozenset`, a set that can't change, closes it.

### 3.3 One cached answer can save another calculation

`commutators(x)` returns all elements that commute with `x`. In general it compares `x` with all n elements. But if the whole structure is commutative, the answer is "all of them". Your method asks `check_commutativity()` first, and that answer is cached too. The statement gives the hint: the method is very efficient if we already know that the semigroup is commutative.

The honest limit: if commutativity is *not* known yet, the first call pays O(n²) to find out, where a direct search would cost O(n). It's a good trade if you'll ask for many elements, and a bad one if you ask once.

### 3.4 A cache that changes the answer

`check_commutativity(witnesses=True)` should return the pairs that break commutativity (the *witnesses*). For a commutative structure, your method returns this:

```text
first call:  {}
second call: True
```

The first call calculates and returns the empty dictionary of witnesses. The second call finds "it's commutative" in the cache and returns that, without looking at the parameter. The existing tests call the method with `witnesses=True` only on non-commutative tables, so they don't see it.

**The rule: a cache may change how fast the answer comes, never what the answer is.** A test for it is short: call twice and compare. The deeper cause is one method with two return types. Two methods, `is_commutative() -> bool` and `non_commuting_pairs() -> dict`, can't have this bug.

### 3.5 What the standard library offers

Today you'd write `functools.cached_property` for an answer without parameters. It calculates at the first access and stores the value in the instance. For answers with a parameter, a dictionary per instance, like yours, is still a good solution. `functools.lru_cache` on a method is the tempting alternative with a trap: its storage belongs to the *class* and keeps every instance alive (`week2_python/03_decorators_exceptions.md` §3).

### 3.6 The section in one minute

> 🎯 "Caching is correct here because the structure doesn't change after construction, so each property is calculated once. It's the same reason why a frozen dataclass can be used as a dictionary key. What I'd fix is that the constructor keeps the caller's dictionary, so somebody can change it from outside and the cached answers become wrong. A private read-only copy solves that. One cached answer also helps another: if the structure is commutative, `commutators` doesn't need a search."

---

## 4. Validation and "making illegal states unrepresentable"

The idea in the title: design a type so that a wrong object can't be created. Then no other code has to check it again. A `Money` type that refuses to add two currencies is the usual payments example (`week5_architecture/02_ddd_tactical.md` §1).

### 4.1 What your constructors check

| Check | Where | Error |
|---|---|---|
| Every pair has a result | `SemiGroup` | `ElementsWithoutOperationError` |
| Every result is an element (the operation is *closed*) | `SemiGroup` | `OperationOutOfDomainError` |
| No label appears twice in the matrix | `SemiGroup` | `MultivaluedOperationError` |
| There is an identity | `Monoid` | `IsNotMonoidError` |
| Every element has an inverse | `Group` | `ElementWithoutInverseError` |
| **The operation is associative** | **Nobody** | — |

### 4.2 The gap: associativity is not checked

`SemiGroup` has a method `_check_associativity()`. It works and it has a test. **No constructor calls it.** So this is accepted as a semigroup:

```text
subtraction modulo 3:   (0 − 0) − 1 = 2      0 − (0 − 1) = 1
```

The table is complete and closed, but the operation isn't associative. The object has the name of a semigroup and isn't one. The consequences are real: the proof that left and right inverses are equal uses associativity, and so does the theorem of §2.5. For such a table the methods return values without meaning, and no error appears.

So don't say "all invariants are validated at construction". Say which ones are: complete, closed, identity, inverses.

### 4.3 What the check costs

The definition speaks about all triples `(a, b, c)`, so the check needs n³ comparisons: 1,000 for 10 elements and 512,000 for 80. Doubling n means eight times the work.

There is a shortcut, **Light's test**. Some structures can be *generated* by a few elements: on the clock, every hour is a sum of ones, so `1` generates everything. It's enough to test the triples whose *middle* element is a generator. That's n² comparisons for each generator.

```python
from itertools import product
from time import perf_counter

Table = dict[tuple[int, int], int]


def full_check(n: int, op: Table) -> bool:
    return all(op[op[a, b], c] == op[a, op[b, c]] for a, b, c in product(range(n), repeat=3))


def light_check(n: int, op: Table, generators: list[int]) -> bool:
    return all(op[op[a, g], b] == op[a, op[g, b]] for g in generators for a in range(n) for b in range(n))


for n in (10, 20, 40, 80):
    clock = {(a, b): (a + b) % n for a in range(n) for b in range(n)}
    start = perf_counter()
    full_check(n, clock)
    middle = perf_counter()
    light_check(n, clock, [1])
    end = perf_counter()
    print(f"n={n:>2}  full {(middle - start) * 1000:6.1f} ms   Light {(end - middle) * 1000:5.2f} ms")
```

Example output. Your numbers will differ, but the full check should grow about eight times per line:

```text
n=10  full    0.2 ms   Light  0.02 ms
n=20  full    1.2 ms   Light  0.06 ms
n=40  full    9.8 ms   Light  0.23 ms
n=80  full   74.8 ms   Light  0.88 ms
```

If a structure has no small set of generators, Light's test needs up to n³ steps as well. For the interview, one sentence is enough: "The direct check is n³. If you know a few generators, Light's test needs only n² per generator."

### 4.4 How to close the gap, and the surprise in the tests

The change in `SemiGroup.__init__` looks small. It goes at the end, after the caches exist:

```python
if not self._check_associativity():
    raise NotAssociativeError()
```

(`NotAssociativeError` would be a new class in `errors.py`.)

⚠️ **This breaks most of the existing tests.** 10 of the 15 tests for `SemiGroup` build at least one non-associative table and expect the constructor to accept it. The negative test of `Monoid` and the negative test of `Group` use such tables too, and would then see the wrong error. One example is the test in which `1` has a right inverse and no left inverse. In a real finite monoid that can't happen, so the example needed an operation that isn't associative.

So the honest plan has three steps:

1. Replace the tables in the tests with associative ones. For "an element without inverse", use multiplication modulo 3, where 0 has none.
2. For the test of `_check_associativity` itself, expect the new error from the constructor.
3. Offer a second way in for trusted data, for example `SemiGroup.from_trusted_table(...)`, which skips the n³ check. Addition modulo n is a case where a proof exists. **The default is safe, and the exception has a visible name.**

This makes a good answer to "tell me about a gap that you found in your own code". The tests were written to pass, and they confirmed the wrong behaviour.

### 4.5 A smaller hole: the constructor of `Group`

`Group.__init__` calls the parent constructor, which does `set(elements)`, and then loops over `elements` again to check the inverses. With a list this works. With a *generator*, an object that delivers its values only once, the parent has already consumed everything. The loop runs zero times, and the group is accepted without a check:

```text
Group("x", [0, 1, 2], multiplication_mod_3)              → ElementWithoutInverseError
Group("x", (i for i in range(3)), multiplication_mod_3)  → accepted
```

The fix is to loop over `self.elements`. The general rule: convert an input once, at the border, and use only the converted version afterwards.

### 4.6 Two decisions about the input

**One internal format.** The table can come as a dictionary `{(a, b): result}` or as a matrix with labels. The parameter `format` says which. Inside, there is always a dictionary, so only the constructor knows that two formats exist. *"Accept several forms at the border and convert them immediately to one."* An API does the same when it converts JSON into a typed object. The idea comes from the statement, which suggests to keep the dictionary internally. The method `_table2map` does the conversion.

**Warning or error.** The statement *allows* a warning if a dictionary contains pairs that aren't in the set. **Your code gives no warning.** It ignores such pairs, unless their *result* is outside the set. In that case it raises `OperationOutOfDomainError`. So don't present warnings as a feature. You can still discuss the decision: a missing pair makes the operation undefined and must stop the program. An extra pair is probably a typing error. The structure is still valid, so `warnings.warn(...)`, which prints a message and continues, would fit.

### 4.7 The version you would write today

This is a study version with the corrections of §2 to §4. It isn't the code in your repository, so don't present it as such. Save it as `algebra.py`:

```python
from __future__ import annotations

from collections.abc import Callable, Iterable, Mapping
from functools import cached_property
from itertools import product
from types import MappingProxyType

Table = Mapping[tuple[str, str], str]


class NotASemigroup(ValueError):
    pass


class NotAMonoid(ValueError):
    pass


class NotAGroup(ValueError):
    pass


class FiniteSemigroup:
    def __init__(self, elements: Iterable[str], table: Table) -> None:
        self.elements: tuple[str, ...] = tuple(dict.fromkeys(elements))
        self.table: Table = MappingProxyType(dict(table))
        self._check_table()
        self._check_associativity()

    def _check_table(self) -> None:
        members = set(self.elements)
        for pair in product(self.elements, repeat=2):
            if pair not in self.table:
                raise NotASemigroup(f"no result for {pair}")
            if self.table[pair] not in members:
                raise NotASemigroup(f"{pair} gives {self.table[pair]!r}, outside the set")

    def _check_associativity(self) -> None:
        for a, b, c in product(self.elements, repeat=3):
            left, right = self.op(self.op(a, b), c), self.op(a, self.op(b, c))
            if left != right:
                raise NotASemigroup(f"({a}*{b})*{c} = {left}, but {a}*({b}*{c}) = {right}")

    def op(self, a: str, b: str) -> str:
        return self.table[a, b]

    @cached_property
    def unit(self) -> str | None:
        for e in self.elements:
            if all(self.op(e, a) == a == self.op(a, e) for a in self.elements):
                return e
        return None

    def has_unit(self) -> bool:
        return self.unit is not None

    def left_cancellable(self, a: str) -> bool:
        return len({self.op(a, x) for x in self.elements}) == len(self.elements)


class FiniteMonoid(FiniteSemigroup):
    def __init__(self, elements: Iterable[str], table: Table) -> None:
        super().__init__(elements, table)
        if self.unit is None:
            raise NotAMonoid("no identity element")

    def has_unit(self) -> bool:
        return True

    def inverse(self, a: str) -> str | None:
        return next((b for b in self.elements if self.op(a, b) == self.unit), None)


class FiniteGroup(FiniteMonoid):
    def __init__(self, elements: Iterable[str], table: Table) -> None:
        super().__init__(elements, table)
        for a in self.elements:
            if self.inverse(a) is None:
                raise NotAGroup(f"{a!r} has no inverse")

    def left_cancellable(self, a: str) -> bool:
        return True


def table_of(n: int, rule: Callable[[int, int], int]) -> dict[tuple[str, str], str]:
    return {(str(a), str(b)): str(rule(a, b) % n) for a in range(n) for b in range(n)}


digits = ["0", "1", "2"]
print(FiniteGroup(digits, table_of(3, lambda a, b: a + b)).unit)
times = FiniteMonoid(digits, table_of(3, lambda a, b: a * b))
print(times.unit, times.inverse("2"), times.inverse("0"))
for cls, rule in [(FiniteGroup, lambda a, b: a * b), (FiniteMonoid, lambda a, b: 0), (FiniteSemigroup, lambda a, b: a - b)]:
    try:
        cls(digits, table_of(3, rule))
    except ValueError as error:
        print(type(error).__name__, "-", error)
```

Output:

```text
0
1 2 None
NotAGroup - '0' has no inverse
NotAMonoid - no identity element
NotASemigroup - (0*0)*1 = 2, but 0*(0*1) = 1
```

What to notice:

- `dict.fromkeys(elements)` removes duplicates and keeps the order. The input is consumed once, so a generator works.
- `inverse` tests only one side. In a finite monoid that's enough, as the proof in §2.5 shows, and it's safe because associativity was checked before.
- The error contains the *counterexample*: which three elements fail, and with which results. An error that says only "not associative" would send the reader back to the table.
- The general test for `left_cancellable` is in the base class. The shortcut is in the class where it's true.

### 4.8 The section in one minute

> 🎯 "I want a wrong object to be impossible to create. `Monoid` and `Group` do that: without an identity or without inverses, the constructor raises an error. `SemiGroup` checks that the table is complete and closed, but **not** that it's associative. The method exists, and the constructor doesn't call it. It costs n³ comparisons, but only once, and without it every later method can return nonsense silently. I'd turn it on by default and give trusted data a separate constructor with a clear name."

---

## 5. Honest critique

| Issue | Assessment |
|---|---|
| **Associativity isn't checked at construction** | *"The most important gap. A method checks it, but the constructor doesn't call it. Most of my tests even use non-associative tables, so I'd have to fix the tests too."* (§4.4) |
| **The subclasses don't specialise anything** | *"They check their guarantee and inherit the rest. The statement asked for specialised versions, and I'd start with `has_unit` and `has_inverse`."* (§2.3) |
| **`cancellable` lives in the wrong class** | *"It uses a theorem that needs an identity, but it's defined for all semigroups, so it raises an error where an answer exists."* (§2.5) |
| **The table isn't protected** | *"With the dictionary format I keep the caller's object. I'd store a read-only copy, because all caches depend on it."* (§3.2) |
| **`witnesses=True` returns counterexamples** | *"A good idea: say why something failed and not only that it did. But the return type changes with the parameter, and with the state of the cache."* (§3.4) |
| **Only finite structures** | *"That's in the description. Infinite groups need another representation, for example generators and rules instead of a table."* |
| **No type hints, mixed languages** | *"Names in English, comments in Spanish, no annotations. For a public library I'd choose one language and run a type checker."* |

**Why is there no `inverses` method?** The statement asks this question, and you should have the full answer. There is `right_inverses(x)` in the plural, and `inverse(x)` only in the singular.

Suppose that `b` is a left inverse of `a` and `c` is a right inverse. Then `b = b*e = b*(a*c) = (b*a)*c = e*c = c`. So if both sides exist, they are the same element, and there is exactly one. A plural name would promise something that can't happen. A comment in your `has_inverse` contains this proof. **The absence of a method is a statement about the mathematics.** The decision came from the statement, so say "the exercise asks why", not "I decided".

⚠️ **The follow-up that catches people:** "So can an element have several *right* inverses?" In general yes, but only in *infinite* monoids. In a finite one, the proof of §2.5 shows that a right inverse is also a left inverse, so there is at most one. The experiment there found the same: the maximum was 1. In this library `right_inverses` can return more than one element only if the table isn't associative. That is one more reason for the missing check.

---

## 6. 🎯 The rehearsed answer (90 seconds)

> "It's a small Python library for finite algebraic structures: semigroups, monoids and groups. It started from an exercise statement.
>
> **As software, the interesting part is the inheritance.** A monoid is a semigroup with an identity. A group is a monoid where every element has an inverse. Each subclass keeps all the promises of its parent and adds one, so Liskov substitution holds, and it's not the artificial kind of example. The constructors enforce it: you can't create a monoid without an identity.
>
> **The second part is caching.** The structure doesn't change after construction, so each property is calculated once and stored. One answer can even save another calculation: if the whole structure is commutative, you don't have to search which elements commute.
>
> **What I'd change today:** there's a method that checks associativity, and the constructor doesn't call it. So the base class doesn't verify its own definition. It costs n cubed, but you pay once, and otherwise the results can be wrong without an error. I'd make it the default and give trusted data a separate constructor."

The last paragraph is the strongest one: you name the defect before the interviewer finds it. If you fix it first, change the ending: "I found that, fixed it, and had to rewrite most of the test data, because the tests were built on invalid tables."

---

# Part 2 — The Turing Machine Language Interpreter (C++)

> On your CV: *"Designed a custom interpreted programming language in C++. Demonstrates deep understanding of parsing, state management, and memory operations."*

**This project's job in an interview is to establish that you understand what's under the abstractions you use daily.** It's rarely the main topic, but it changes how the interviewer calibrates you.

⚠️ **This part explains the usual design of such an interpreter.** The source isn't public, and your notes say "recursive descent" and "tree-walking". Before an interview, open your code and complete this list:

| Question | Your answer (check in your code) |
|---|---|
| Lexer: written by hand, with regular expressions, or with a tool? | ____ |
| Parser: recursive descent? Is there a tree, or does it execute while it reads? | ____ |
| How is the tape stored? | ____ |
| What happens with an endless loop, or with a missing rule? | ____ |
| Raw pointers, smart pointers, or only values? | ____ |
| University project or private project? Can you show the code? | ____ |

"Can I see it?" is a normal question. If the repository is private, decide the answer before the interview.

## 7. What to be able to explain

### 7.1 What a Turing machine is

A Turing machine is a very small model of a computer. It has three parts:

- a **tape**: a row of cells without an end, with one symbol in each cell. `_` means empty here;
- a **head**, which stands on one cell, can read and write it, and moves one cell to the left or right;
- a **state**: one name from a fixed list, for example `carry`.

A program is a table of rules: *in state S, reading symbol X: write Y, move left or right, go to state T.* The machine repeats this until it reaches a halt state. This small model can compute everything that a normal computer can, if the tape is long enough. That's why it's used to study what is computable.

A language for Turing machines is therefore a good first language. The runtime is one table and one position, so you can concentrate on the path from text to execution.

### 7.2 The pipeline

**The interpreter pipeline** — know these stages by name:

```text
source text
   │
   ▼  LEXER / TOKENIZER      character stream → tokens
   ▼  PARSER                 tokens → AST (recursive descent is the usual choice)
   ▼  [SEMANTIC ANALYSIS]    name resolution, type checks
   ▼  EVALUATOR              tree-walking interpreter, or compile to bytecode + VM
   ▼  result
```

| Stage | Question it answers | Example for `1 -> 0 L carry` | Typical error |
|---|---|---|---|
| **Lexer** | Which words are there? | `1`, `->`, `0`, `L`, `carry` | Unexpected character |
| **Parser** | How do the words fit together? | One rule: read 1, write 0, move left, go to `carry` | "Expected `:`" |
| **Semantic analysis** | Does it make sense? | Is there a state called `carry`? | Unknown state |
| **Evaluator** | What does it do? | Changes the tape, the position and the state | No rule for this symbol |

A **token** is one word of the language together with its kind. An **AST** (*abstract syntax tree*) is the program as a data structure: a program contains states, and a state contains rules. "Abstract" means that details like spaces and colons are gone.

### 7.3 A complete small interpreter

This is a study example in Python with an invented mini-language. It isn't your C++ project. It has all stages in about 160 lines, so you can point at each of them. The program adds 1 to a binary number: it runs to the right end, then goes back and turns each 1 into 0 until it can write a 1.

```python
from __future__ import annotations

import re
from collections import defaultdict
from collections.abc import Iterator
from dataclasses import dataclass

SOURCE = """
start right
state right:
    0 -> 0 R right
    1 -> 1 R right
    _ -> _ L carry
state carry:
    1 -> 0 L carry
    0 -> 1 L done
    _ -> 1 L done
halt done
"""


# ---------- 1. lexer ----------
@dataclass(frozen=True)
class Token:
    kind: str
    text: str
    line: int


TOKEN = re.compile(r"(?P<arrow>->)|(?P<colon>:)|(?P<word>\w+)|(?P<newline>\n)|(?P<space>[ \t]+)|(?P<bad>.)")
KEYWORDS = {"start", "state", "halt"}


def tokenize(source: str) -> Iterator[Token]:
    line = 1
    for match in TOKEN.finditer(source):
        kind, text = str(match.lastgroup), match.group()
        if kind == "newline":
            line += 1
        elif kind == "bad":
            raise SyntaxError(f"line {line}: unexpected character {text!r}")
        elif kind != "space":
            yield Token(text if text in KEYWORDS else kind, text, line)
    yield Token("end", "", line)


# ---------- 2. syntax tree ----------
@dataclass(frozen=True)
class Rule:
    read: str
    write: str
    move: str
    target: str
    line: int


@dataclass(frozen=True)
class State:
    name: str
    rules: tuple[Rule, ...]


@dataclass(frozen=True)
class Program:
    start: str
    states: tuple[State, ...]
    halt: str


# ---------- 3. parser: one method per grammar rule ----------
class Parser:
    def __init__(self, tokens: Iterator[Token]) -> None:
        self._tokens = tokens
        self._current = next(tokens)

    def _take(self, kind: str) -> Token:
        token = self._current
        if token.kind != kind:
            raise SyntaxError(f"line {token.line}: expected {kind}, found {token.text or 'end of file'!r}")
        if kind != "end":
            self._current = next(self._tokens)
        return token

    def program(self) -> Program:
        self._take("start")
        start = self._take("word").text
        states: list[State] = []
        while self._current.kind == "state":
            states.append(self.state())
        self._take("halt")
        halt = self._take("word").text
        self._take("end")
        return Program(start, tuple(states), halt)

    def state(self) -> State:
        self._take("state")
        name = self._take("word").text
        self._take("colon")
        rules: list[Rule] = []
        while self._current.kind == "word":
            rules.append(self.rule())
        return State(name, tuple(rules))

    def rule(self) -> Rule:
        read = self._take("word")
        self._take("arrow")
        write, move, target = (self._take("word").text for _ in range(3))
        return Rule(read.text, write, move, target, read.line)


# ---------- 4. semantic analysis ----------
def check(program: Program) -> dict[tuple[str, str], Rule]:
    known = {state.name for state in program.states} | {program.halt}
    if program.start not in known:
        raise NameError(f"unknown start state {program.start!r}")
    table: dict[tuple[str, str], Rule] = {}
    for state in program.states:
        for rule in state.rules:
            if rule.target not in known:
                raise NameError(f"line {rule.line}: unknown state {rule.target!r}")
            if rule.move not in {"L", "R"}:
                raise ValueError(f"line {rule.line}: move must be L or R, not {rule.move!r}")
            if (state.name, rule.read) in table:
                raise ValueError(f"line {rule.line}: second rule for {state.name!r} reading {rule.read!r}")
            table[state.name, rule.read] = rule
    return table


# ---------- 5. evaluator ----------
def run(source: str, text: str, max_steps: int = 1_000, trace: bool = False) -> str:
    program = Parser(tokenize(source)).program()
    table = check(program)
    tape: defaultdict[int, str] = defaultdict(lambda: "_", enumerate(text))
    state, head = program.start, 0
    for step in range(max_steps):
        if state == program.halt:
            cells = "".join(tape[i] for i in range(min(tape), max(tape) + 1))
            return cells.strip("_")
        rule = table.get((state, tape[head]))
        if rule is None:
            raise RuntimeError(f"state {state!r} has no rule for {tape[head]!r}")
        if trace:
            print(f"{step}: {state:<5} head={head:>2} reads {rule.read} writes {rule.write} moves {rule.move}")
        tape[head] = rule.write
        head += 1 if rule.move == "R" else -1
        state = rule.target
    raise TimeoutError(f"no halt after {max_steps} steps")


if __name__ == "__main__":
    print("1011 + 1 =", run(SOURCE, "1011", trace=True))
    print("111 + 1 =", run(SOURCE, "111"))
    broken = {
        "missing colon": SOURCE.replace("carry:", "carry"),
        "unknown state": SOURCE.replace("L done", "L dnoe"),
        "endless loop": "start a\nstate a:\n _ -> _ R a\nhalt b\n",
    }
    for name, source in broken.items():
        try:
            run(source, "")
        except (SyntaxError, NameError, TimeoutError) as error:
            print(f"{name}: {type(error).__name__}: {error}")
```

Output:

```text
0: right head= 0 reads 1 writes 1 moves R
1: right head= 1 reads 0 writes 0 moves R
2: right head= 2 reads 1 writes 1 moves R
3: right head= 3 reads 1 writes 1 moves R
4: right head= 4 reads _ writes _ moves L
5: carry head= 3 reads 1 writes 0 moves L
6: carry head= 2 reads 1 writes 0 moves L
7: carry head= 1 reads 0 writes 1 moves L
1011 + 1 = 1100
111 + 1 = 1000
missing colon: SyntaxError: line 8: expected colon, found '1'
unknown state: NameError: line 9: unknown state 'dnoe'
endless loop: TimeoutError: no halt after 1000 steps
```

**Reading it stage by stage:**

1. **`tokenize`** goes through the text with one regular expression. Each part `(?P<name>...)` is a named group, and `match.lastgroup` says which one matched. Spaces are dropped. Each token remembers its line, and that costs nothing here and makes good errors possible later.
2. **`Parser`** has one method for each grammar rule: `program`, `state`, `rule`. `_take(kind)` means "the next token must be of this kind, otherwise it's an error". The code has the same form as the grammar, which is written below this list.
3. **`check`** finds errors that the grammar can't see. `1 -> 0 L dnoe` has the correct form, but the state doesn't exist. It also builds the runtime table with the key `(state, symbol)`.
4. **`run`** is the evaluator: look up the rule, write, move, change the state. The tape is a `defaultdict` from position to symbol. An empty cell exists only when somebody looks at it, so the tape has no end in both directions. Negative positions work too.
5. **`max_steps`** stops endless programs. No method can decide for *every* program whether it will stop. This is the *halting problem*, which Turing proved in 1936. So real systems use limits, like the time limit on a database query.

The grammar of the mini-language. `{ x }` means "zero or more times":

```text
program = "start" word { state } "halt" word
state   = "state" word ":" { rule }
rule    = word "->" word word word
```

**Look at the first error.** The colon is missing in line 7, and the message says line 8. The parser notices the problem only when it meets the next token, `1`, and that one is in the next line. A better message uses the end of the *previous* token. This is what people mean by "error messages are the hard part".

### 7.4 Recursive descent, and its limits

**Which parsing strategy did you use, and why?** *Recursive descent* is the standard way by hand: one function per grammar rule, and the functions call each other. It's easy to debug, because the call stack shows where in the grammar you are. The alternative is a *parser generator*, such as yacc, Bison or ANTLR: you write the grammar in a file, and the tool produces the parser.

Two limits:

- **Left recursion.** A rule such as `expr = expr "+" term` begins with itself. The function `expr()` would call `expr()` before reading anything, forever. You rewrite the rule as a loop: `expr = term { "+" term }`.
- **Lookahead.** The parser reads from left to right and must choose the next rule from the next token or tokens. A grammar where one token is enough is called LL(1). The example above is LL(1).

For arithmetic with priorities (`*` before `+`), *precedence climbing*, also called a Pratt parser, is shorter: one loop and a table of priorities, instead of one function per level.

### 7.5 Tree-walking against bytecode

A **tree-walking** evaluator runs by visiting the nodes of the tree. For `a + b` it visits the plus node, then `a`, then `b`. In a loop it asks "what kind of node is this?" again at every pass.

A **bytecode** design has one more stage: a compiler translates the tree into a flat list of small instructions, and a *virtual machine* (VM), a loop in software, executes them one after the other. The next instruction is the next item in a list, so there are no pointers to follow. CPython works like this, with a *stack machine*: `a + b` puts `a` and `b` on a stack, and one instruction takes both and puts back the sum.

| | Tree-walking | Bytecode + VM |
|---|---|---|
| Effort | Small | One more stage, more to debug |
| Speed | Slower: follows pointers, checks node types | Faster: flat list, small steps |
| Good for | Configuration languages, prototypes, this project | General languages with long loops |

The small interpreter above is a mix: it builds the tree once, turns it into a table, and executes the table. If your C++ version does the same, "tree-walking" is not the right word for it. **Check in your code.**

The path in CPython is described in `foundations/07_python_execution_model.md` §1. This is the connection to make: *"building this is why the CPython loop made sense to me. It's the same pipeline with one more stage."*

### 7.6 State management, and the link to payments

The core of the runtime is a **transition table**: the pair (current state, input) decides the next state. A payment has the same form: in state `authorized`, the command `capture` leads to `captured`. A pair that isn't in the table is an error, for example `void` after `capture`.

In both cases the table is *data*, not a chain of `if` statements. So you can read all allowed transitions in one place and test that every other pair is refused. The payment version is in `week5_architecture/02_ddd_tactical.md` §2.

### 7.7 Memory in C++

In Python, an object disappears when nobody refers to it any more. In C++ *you* decide who frees the memory. Four terms to have ready:

- **RAII** (*resource acquisition is initialization*): a resource belongs to an object, and the *destructor*, a function that runs automatically when the object goes out of scope, frees it. It works for memory, files and locks. Python's `with` has the same purpose, but you must write it each time.
- **Raw pointer** (`Rule*`): only an address. The type doesn't say who must free the object. Freeing it never is a leak, and twice is undefined behaviour.
- **`std::unique_ptr`**: a pointer with exactly one owner. When the owner disappears, the object is freed. It can't be copied, only moved with `std::move`, which transfers the ownership.
- **`std::shared_ptr`**: several owners with a counter. The last one frees the object. This is close to Python's reference counting, and it has the same weakness: two objects that own each other are never freed. Python has an additional collector for such cycles. C++ has none, and offers `std::weak_ptr`, a pointer that doesn't own.

A syntax tree fits `unique_ptr`, because every node has exactly one parent:

```cpp
#include <iostream>
#include <memory>
#include <string>
#include <vector>

struct Rule  { std::string read, write, target; char move; };
struct State {
    std::string name;
    std::vector<std::unique_ptr<Rule>> rules;
    ~State() { std::cout << "free state " << name << "\n"; }
};
struct Program { std::vector<std::unique_ptr<State>> states; };

std::unique_ptr<Program> parse() {
    auto program = std::make_unique<Program>();
    auto state = std::make_unique<State>();
    state->name = "carry";
    state->rules.push_back(std::make_unique<Rule>(Rule{"1", "0", "carry", 'L'}));
    program->states.push_back(std::move(state));
    return program;
}

int main() {
    {
        auto program = parse();
        std::cout << "states: " << program->states.size() << "\n";
    }
    std::cout << "after the block\n";
}
```

`g++ -std=c++17 -o ast ast.cpp && ./ast` compiles and runs it. Output:

```text
states: 1
free state carry
after the block
```

At the inner closing brace, `program` goes out of scope. That frees the `Program`, then its states, then their rules. Nobody wrote `delete`. The parser returns the tree and hands over the ownership with it.

### 7.8 What to say

> 🎯 **The 45-second version** *(adapt it to what your code really does):* "I built an interpreter in C++ for a small language that describes Turing machines. A lexer turns the text into tokens, a parser builds a syntax tree, and an evaluator runs it. A Turing machine is a table of rules plus a tape, so the core of the runtime is a lookup with the current state and symbol, and a position on the tape.
>
> **What I took from it is that language runtimes stopped being magic.** When I read later that CPython compiles to bytecode and runs it in a loop on a stack machine, I recognised the parts. It also helps me with practical questions, for example why `counter += 1` isn't atomic: it's a load, an add and a store, and another thread can run in between. And in C++ I had to decide who owns each object. Python does that with reference counts and a collector for cycles, so I know what it saves me and what it costs."

**This answer turns an old project into evidence for your Python knowledge.** That's why it's in your preparation. The follow-up is then likely to be about CPython, so read `foundations/07_python_execution_model.md` §1 first.

One precision about `counter += 1`: don't give a number of bytecodes, because it depends on the Python version. The safe statement is that the operation has several steps and Python doesn't promise that they run together.

---

## 8. Anticipated follow-ups

| Question | Answer |
|---|---|
| **Why an interpreter and not a compiler?** | "It's quicker to build and to change. A compiler also needs a target, such as machine code, and a stage that generates it. With an interpreter I could work on the meaning of the language first." |
| **Recursive descent — limitations?** | "A rule that begins with itself never ends, so I rewrite it as a loop. And the parser must choose from the next few tokens. For expressions with priorities, precedence climbing is shorter." (§7.4) |
| **How would you make it faster?** | "Measure first. For a tree-walker, the next step is to compile to bytecode, so that the loop reads a flat list instead of visiting nodes. For Turing machines a table with numbers for states and symbols is even better: the lookup becomes an array access." |
| **How did you store an infinite tape?** | "____ (check in your code)." The usual answers: a hash map from position to symbol, which is simple and needs memory only for used cells; or a `std::deque`, which grows at both ends and is faster, because neighbouring cells are near each other in memory. |
| **What if the program never stops?** | "No program can decide that in general; it's the halting problem. In practice you set a limit for steps or time and report it." |
| **What's the hardest part of writing an interpreter?** | "Good error messages. A parser notices a problem one token late, so the position must be stored with every token from the beginning." |
| **How would you test it?** | "Each stage alone: text to tokens, tokens to tree. Then complete programs with known results, such as adding 1 to a binary number. And wrong programs, with the expected message and line." |
| **How does this connect to your Python work?** | "It's why bytecode and the evaluation loop are clear to me, and why I don't trust `+=` between threads." |
| **Would you use C++ again?** | "For a runtime, yes, or Rust, because you control memory. To try out a language design I'd start with Python and move it later." |

---

## 9. This week's work (first half)

| Day | Work |
|---|---|
| **1** | Clone the repository (below) and read `semigroups.py`. Write the Semigroup → Monoid → Group definitions from memory. |
| **2** | Run the tests of your repository (below). Reproduce the two answers of `check_commutativity(True)` from §3.4. Note which cache saves which search. |
| **3** | Write the LSP explanation longhand (§2.6). **This is your best inheritance answer, so it must be fluent.** Then write the gap of §4.2 in three sentences. |
| **4** | Write the interpreter pipeline from memory: the stages, and what each consumes and produces. Complete the table at the start of Part 2 from your own source. |
| **5** | Write the "this is why CPython internals made sense" connection. Practise saying it in 45 seconds. |
| **6–7** | Move to `05_games_and_small.md`. |

**Days 1 and 2, exact steps.** Clone the repository, then run its tests:

```bash
git clone https://github.com/Luispapiernik/AlgebraicObject
cd AlgebraicObject
uv run --no-project python -m unittest discover -s test -v
```

`uv run --no-project` runs Python without installing the project. `unittest discover` looks for files named `test*.py` in the folder given with `-s`. `-v` prints one line per test. Expected: 17 lines with `ok`, one printed `None` from a forgotten `print` in a test, and `OK` at the end. Treat a failure as a finding. If the command can't find the folder `test` or the package `algebraic_objects`, you aren't in the main folder of the repository.

Then reproduce §3.4:

```bash
uv run --no-project python -c "
from algebraic_objects.semigroups import SemiGroup
z3 = SemiGroup('Z3', [0, 1, 2], [[0,0,1,2],[0,0,1,2],[1,1,2,0],[2,2,0,1]])
print(z3.check_commutativity(True))
print(z3.check_commutativity(True))
"
```

Expected output: `{}` and then `True`. If you have one more hour, fix this one first. It needs one changed line and one new test, and nothing else depends on it. The associativity check (§4.4) is the more valuable fix, but it needs an afternoon because of the tests.

<details markdown="1">
<summary><strong>A possible fix for §3.4</strong></summary>

In `check_commutativity`, replace the first block:

```python
if self.isConmutative is not None:
    return self.witnesses if witnesses else self.isConmutative
```

`self.witnesses` is already an empty dictionary for a commutative structure, so both calls return `{}`. The test:

```python
def test_witnesses_are_the_same_from_the_cache(self):
    z3 = SemiGroup("Z3", [0, 1, 2], [[0, 0, 1, 2], [0, 0, 1, 2], [1, 1, 2, 0], [2, 2, 0, 1]])
    self.assertEqual(z3.check_commutativity(True), {})
    self.assertEqual(z3.check_commutativity(True), {})
```

</details>

---

## 10. Self-check

1. Why is Semigroup → Monoid → Group a correct use of inheritance, unlike Square/Rectangle?
2. Give three methods where the subclass has a cheaper implementation, and why.
3. What theorem makes `cancellable` O(1) in a monoid?
4. Why is aggressive caching safe here? What would break it?
5. Give an example of one cached result short-circuiting another.
6. Why validate associativity at construction despite O(n³)?
7. Why is there no `inverses()` method in `Group`?
8. Name the four stages of an interpreter pipeline.
9. Tree-walking vs bytecode VM — trade-off, and which does CPython use?
10. How does the interpreter project explain your comfort with Python internals?
11. How do you introduce the project in one sentence?
12. What happens to your test suite if the constructor checks associativity, and why?
13. Can an element of a finite monoid have two right inverses?
14. Why does `check_commutativity(True)` return two different answers, and what is the general rule?
15. Which statements about the C++ interpreter must you check before you use them?

<details markdown="1">
<summary><strong>Answers</strong></summary>

**1.** A group is a monoid and a monoid is a semigroup by definition. Each subclass keeps all promises and adds one, so code for the base type works with all of them. `Square` breaks a promise of `Rectangle`: setting the width must not change the height. The condition that makes your case safe is that no method changes the structure.

**2.** What the mathematics allows: `has_unit()` in `Monoid` can return `True`, because the constructor has checked it. `has_inverse(x)` in `Group` can return `True`. `cancellable(x)` in `Group` can return `True`. **In your code none of them is overridden.** Later calls are cheap because the constructor has filled the cache. Say both parts.

**3.** In a *finite* monoid an element is cancellable exactly when it has an inverse. Cancellable means that multiplying by `a` gives n different results, so one of them is the identity. The answer is O(1) only when the inverse is already in the cache. The first search takes n steps. In your code this shortcut is in `SemiGroup`, where it raises an error if there is no identity.

**4.** All answers depend only on the elements and the table, and no method changes them. It breaks if somebody changes the table from outside. That's possible, because with the dictionary format the constructor keeps the caller's own dictionary. The solution is a private read-only copy.

**5.** `commutators(x)` first asks `check_commutativity()`. If the structure is commutative, the answer is the whole set. Another example: `has_inverse(x)` needs the identity, and `unit()` returns it from the cache.

**6.** Without associativity the object isn't a semigroup, and results like "left and right inverse are equal" are no longer true. You pay n³ once, and every later method can rely on it. **Your constructor doesn't do it today**, although the method exists. If somebody asks "do you validate it?", the answer is no.

**7.** An element of a group has exactly one inverse: `b = b*(a*c) = (b*a)*c = c`. A plural name would promise several. The statement asks this question, so present it as a question that you can answer.

**8.** Lexer (text to tokens), parser (tokens to tree), semantic analysis (do the names exist, does it make sense), evaluator (runs it, directly or through bytecode).

**9.** Tree-walking is easier to write and slower, because each step follows pointers and checks the kind of node. Bytecode needs a compiler stage and runs faster, because the loop reads a flat list. CPython uses bytecode on a stack machine.

**10.** CPython has the same stages plus a compiler to bytecode. If you've written an evaluation loop, it's clear that `counter += 1` is several steps and not atomic. In C++ you also decided who owns each object, and this makes reference counting easy to understand.

**11.** "It started from an exercise statement about finite algebraic structures. I keep it because it taught me when inheritance is right, and because I can now see what I'd change." Then go straight to the inheritance.

**12.** 10 of the 15 `SemiGroup` tests and the two negative tests of `Monoid` and `Group` fail, because they are built on tables that aren't associative. The tests described what the code did, not what a semigroup is. So the fix starts with correct test data.

**13.** No. If `a*b = e`, then multiplying by `a` reaches every element, because `a*(b*x) = x`. In a finite set this also means that no result repeats. So only one `b` can give `e`. In infinite monoids there can be several. In your library it can happen only with a table that isn't associative.

**14.** The first call returns the empty dictionary of witnesses. The second finds the cached answer "commutative" and returns `True` without looking at the parameter. The rule: a cache may change the speed of an answer, never the answer. Test it by calling twice.

**15.** That the parser is recursive descent, that the evaluator walks a tree, how the tape is stored, how memory is managed, and whether it was a university project. The source isn't public, so this chapter describes the usual design.

</details>
