# P-Week 4a — AlgebraicObject and the Turing Machine Interpreter

> **Repos:** [AlgebraicObject](https://github.com/Luispapiernik/AlgebraicObject) · the C++ Turing Machine Language interpreter (on your CV)
> **Pair with:** Main program Day 32 (SOLID / LSP) and Day 11 (MRO, inheritance).
>
> These two are your **"depth" projects.** They're what you reach for when an interviewer wants to know whether there's a computer scientist under the backend engineer.

---

# Part 1 — AlgebraicObject

## 1. What it is

An implementation of finite algebraic structures — **Semigroup → Monoid → Group** — with operations, invariant checking, and cached property queries.

```
Semigroup  = (A, *) where * is associative
Monoid     = Semigroup + identity element
Group      = Monoid + every element invertible
```

**The class hierarchy mirrors the mathematical hierarchy**, and *that* is what makes this project interview-valuable — because it's a case study in when inheritance is genuinely correct.

---

## 2. 🎯 Why this is your best Liskov Substitution story

Most LSP discussions use Square/Rectangle, which is artificial. **You have a real one, and it goes the *right* way.**

> "A monoid *is* a semigroup — one with an identity element. A group *is* a monoid where every element is invertible. That's not an analogy, it's the mathematical definition: each is a strict specialisation that **adds** guarantees.
>
> **That makes it one of the rare cases where inheritance is unambiguously correct.** LSP says a subtype must honour the base type's contract — it can't strengthen preconditions or weaken postconditions. Here the subtypes literally cannot violate that, because every group *satisfies* every semigroup axiom by definition. Anywhere the code expects a semigroup, a group works. There's no Square/Rectangle problem because we're not adding constraints that break base-class assumptions — we're adding *guarantees*.
>
> **And the specialisation isn't just about behaviour, it's about performance.** `has_unit()` on a general semigroup has to search: for each candidate element, check whether it's a left and right identity for everything — that's O(n²) in the worst case. On a `Monoid`, `has_unit()` is `return True` and `unit()` is a stored attribute, O(1). Same interface, same contract, dramatically better implementation because the subtype knows more.
>
> **That's what I'd point at as the real lesson:** good inheritance isn't code reuse, it's a subtype that can honour the same contract *more cheaply* because it has stronger guarantees."

**That final sentence is a genuinely strong articulation of what inheritance is for.** Most candidates say "code reuse," which is the wrong answer.

**The same specialisation applies across the hierarchy:**

| Method | Semigroup | Monoid | Group |
|---|---|---|---|
| `has_unit()` | O(n²) search | `True` | `True` |
| `unit()` | search | stored | stored |
| `has_inverse(x)` | error — no unit | search over all elements | `True` |
| `inverse(x)` | error | search | **lookup — and it's unique** |
| `left_cancellable(x)` | O(n²) check | equivalent to invertibility | `True` |

> **The `cancellable` row is worth calling out specifically.** The README notes: *"if the semigroup has a unit, cancellable on the right or left is equivalent to invertible."* So a theorem from algebra collapses an expensive check into a cheap one. *"That's a case where knowing the mathematics is a performance optimisation — the general algorithm is O(n²) and the theorem makes it O(1)."*

---

## 3. The caching strategy

Nearly every query in the spec is cached: `has_unit`, `unit`, `check_commutativity`, `has_right_inverse`, `right_inverse`, `right_inverses`, `commutators`.

**Why caching is *safe* here is the interesting part, and it's a great thing to be able to explain:**

> "Aggressive caching is only correct because these objects are **immutable**. A finite semigroup is defined by its element set and its multiplication table, and neither changes after construction. So every derived property — whether a unit exists, whether it's abelian, what the inverses are — is a pure function of construction-time data and can be computed once and kept forever.
>
> **Immutability is what makes the cache sound.** If you could add an element after construction, every cached answer would be invalid and you'd need explicit invalidation, which is where cache bugs live. This is the same reason `frozen=True` value objects can be hashed and cached safely — and it's the same argument as `functools.cache` being unsafe on a mutable object's method.
>
> There's also a nice cache *interaction*: `commutators(x)` is expensive in general, but if `check_commutativity()` has already established the structure is abelian, then every element commutes with everything and `commutators(x)` is just the whole set. So one cached result short-circuits another. The README even flags that — **'it's very efficient if we already knew the semigroup was commutative.'** That's dependent caching, and it's the kind of thing you only see if you understand the domain."

**Ties directly to Week 2 Day 10:** `functools.cache`, and the `lru_cache`-on-a-method memory leak.

---

## 4. Validation and "making illegal states unrepresentable"

The spec requires `_check_table`, `_check_map`, and `_check_associativity` at construction, with *"appropriate errors."*

> "Every invariant is checked at construction. Associativity is the expensive one — verifying `(a*b)*c == a*(b*c)` for all triples is **O(n³)**, and there's no shortcut for a general table. But it has to happen at construction, because if you don't verify it you don't have a semigroup, you have a set with a binary operation and a false label. Every method afterwards would be silently computing nonsense.
>
> **This is 'make illegal states unrepresentable' applied to a mathematical object** — the same idea as the `Money` value object rejecting mixed currencies. Once construction succeeds, every downstream method can assume associativity without re-checking. **You pay O(n³) once instead of defending everywhere.**
>
> The trade-off is real: it makes construction expensive for large structures. If I needed to handle big tables I'd add an `unchecked` constructor for cases where the caller can prove validity — for instance, a group constructed from a known presentation. But the *default* should be safe."

**Two design decisions worth mentioning:**

**1. The dual input format.** The table can be a dict of pairs → result, or a 2D array, selected by a `format` parameter — but it's **normalised to a dict internally**. *"Accept multiple input shapes at the boundary, normalise to one internal representation immediately. That way only the constructor deals with format variance and every other method sees one thing. It's the same idea as an anticorruption layer — translate at the edge."*

**2. Warnings vs errors.** The spec says to warn if a dict contains operations outside the domain. *"Distinguishing recoverable from fatal is a real API decision — an out-of-domain entry is probably a typo you want flagged, but it doesn't make the structure invalid, so a warning is right. A missing entry makes the operation undefined, which is fatal."*

---

## 5. Honest critique

| Issue | Assessment |
|---|---|
| **O(n³) associativity check** | *"Unavoidable for a general table, but it bounds the practical size. Worth documenting the limit, and offering an unchecked constructor."* |
| **`witnesses=True` returning counterexamples** | *"Actually a design decision I'd defend — returning *why* something failed, not just that it did. That's the same instinct as putting structured attributes on an exception instead of a message string."* |
| **Cardinality restriction** | *"It only handles finite structures, which is stated up front. Infinite groups would need a completely different representation — generators and relations rather than a table."* |
| **`inverses` deliberately absent** | *"The README asks 'why is there no `inverses` function?' — because in a group, inverses are unique. `right_inverses` plural makes sense in a semigroup where several can exist; in a group it would always return one element, so the API would be lying about the structure. **That's the API reflecting the mathematics.**"* |

**That last one is a lovely detail** — the absence of a method is itself a design statement.

---

## 6. 🎯 The rehearsed answer (90 seconds)

> "It implements finite algebraic structures — semigroups, monoids, groups — with the operations, invariant checking, and property queries you'd want.
>
> **The reason it's interesting as software rather than as maths is that it's the cleanest case of inheritance I've written.** A monoid is a semigroup with an identity; a group is a monoid where everything is invertible. Each subclass is a strict specialisation that *adds* guarantees, so Liskov substitution holds by construction — there's no way for a group to violate a semigroup's contract.
>
> **And the specialisation buys performance, not just clarity.** `has_unit` on a general semigroup is an O(n²) search; on a monoid it's `return True`. Checking whether an element is left-cancellable is O(n²) in general, but there's a theorem that says with a unit it's equivalent to invertibility — so mathematics turns into an optimisation. **That's what I think inheritance is actually for: a subtype that honours the same contract more cheaply because it knows more.**
>
> **The other thing I'd point at is that immutability is what makes the caching sound.** Nearly every query is cached, and that's only safe because the structure is fixed at construction — element set and multiplication table never change, so every derived property is a pure function of construction-time data. Same reason a frozen dataclass is safely hashable.
>
> **And all the invariants are validated at construction.** Associativity is O(n³) with no shortcut, but it has to be there — if you skip it you don't have a semigroup, you have a set with an operation and a wrong label, and everything downstream computes nonsense silently. Pay once at the boundary rather than defending in every method."

---

# Part 2 — The Turing Machine Language Interpreter (C++)

> On your CV: *"Designed a custom interpreted programming language in C++. Demonstrates deep understanding of parsing, state management, and memory operations."*

**This project's job in an interview is to establish that you understand what's under the abstractions you use daily.** It's rarely the main topic, but it's the one that changes how the interviewer calibrates you.

## 7. What to be able to explain

**The interpreter pipeline** — know these stages by name:

```
source text
   │
   ▼  LEXER / TOKENIZER      character stream → tokens
   ▼  PARSER                 tokens → AST (recursive descent is the usual choice)
   ▼  [SEMANTIC ANALYSIS]    name resolution, type checks
   ▼  EVALUATOR              tree-walking interpreter, or compile to bytecode + VM
   ▼  result
```

**Be ready to say:**

- **Which parsing strategy** you used and why. Recursive descent is the standard hand-written answer — one function per grammar rule, easy to debug, good error messages. The alternative is a parser generator (yacc/bison/ANTLR).
- **Tree-walking vs bytecode VM.** Tree-walking is simpler and slower; compiling to bytecode and running a VM is what CPython does. **This connects directly to Week 2 Day 12** — *"building this is why the CPython eval loop made immediate sense to me: it's the same architecture, source → bytecode → stack machine."*
- **State management.** A Turing machine is literally a state machine plus a tape, so the interpreter's core is a transition table and a head position. **Connect it to the explicit state-transition table from the payment aggregate in Week 5** — same pattern, different domain.
- **Memory.** C++ means you owned allocation. Be ready to discuss RAII, smart pointers vs raw, and why an AST is a natural fit for `unique_ptr` with ownership flowing down the tree.

> 🎯 **The 45-second version:** "I built an interpreter for a custom Turing-machine language in C++ — lexer, recursive-descent parser producing an AST, then a tree-walking evaluator. A Turing machine is a state machine plus an infinite tape, so the runtime core is a transition table keyed on (state, symbol) and a head position over a tape structure.
>
> **What it gave me that I use constantly is that language runtimes stopped being magic.** When I later read about CPython compiling to bytecode and running a stack-based eval loop, that was recognisable rather than new — same pipeline, one extra stage. It's also why I'm comfortable reasoning about things like why `counter += 1` is four bytecodes and therefore not atomic, or why the GIL exists to protect refcounts. And doing it in C++ meant owning memory explicitly, which is the counterpoint to Python's refcounting-plus-cycle-collector model."

**That paragraph converts an old university project into direct evidence for the Python.Core weakness they flagged.** That's the point of including it.

---

## 8. Anticipated follow-ups

| Question | Answer |
|---|---|
| **Why an interpreter and not a compiler?** | Faster to build and to iterate on the language design. A compiler needs a target and a code generator; an interpreter lets you get semantics right first. |
| **Recursive descent — limitations?** | Can't handle left-recursive grammars without transformation, and it's LL so it needs limited lookahead. For expression parsing with precedence, Pratt/precedence-climbing is the cleaner extension. |
| **How would you make it faster?** | Compile to bytecode and run a VM instead of walking the tree — you stop re-dispatching on node type for every evaluation. That's exactly the CPython design. |
| **What's the hardest part of writing an interpreter?** | Error reporting, honestly. Getting a parse to work is mechanical; producing an error message that names the right line and says something useful is where the real work is — and it's the difference between a toy and something usable. |
| **How does this connect to your Python work?** | It's why the interpreter internals material is intuitive rather than memorised — bytecode, the eval loop, why certain operations aren't atomic. |
| **Would you use C++ again?** | For a runtime, yes — you need control over memory layout and allocation. For a prototype of the *language design*, I'd prototype in Python first and port once the semantics are settled. |

---

## 9. This week's work (first half)

| Day | Work |
|---|---|
| **1** | Reread the AlgebraicObject README. Write the Semigroup → Monoid → Group specialisation table from memory. |
| **2** | Implement or reread `has_unit`, `unit`, `check_commutativity` with caching. Note which cache short-circuits which. |
| **3** | Write the LSP explanation longhand. **This is your best inheritance answer — it must be fluent.** |
| **4** | Write the interpreter pipeline from memory: stages, what each consumes and produces. |
| **5** | Write the "this is why CPython internals made sense" connection. Practise saying it in 45 seconds. |
| **6–7** | Move to `05_games_and_small.md`. |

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
