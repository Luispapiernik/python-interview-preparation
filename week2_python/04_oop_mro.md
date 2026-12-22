# Day 11 — OOP, MRO, and the Diamond Problem

> Your interview covered *"Class and object"*, *"Inheritance and Multi-inheritance"*, and *"Diamond problem and MRO"* — and the coding section included **"Multi-Inheritance, Diamond problem & MRO."** You handled it. Today makes it airtight, because MRO has a precise algorithm and interviewers love asking you to trace it by hand.

---

## 1. The diamond problem

```
      A
     / \
    B   C
     \ /
      D
```

`D` inherits from both `B` and `C`, which both inherit from `A`. If `B` and `C` each override `A.method`, **which one does `D` get?** And is `A.__init__` called once or twice?

Languages answer differently: C++ requires `virtual` inheritance; Java forbids multiple class inheritance entirely. **Python answers with the C3 linearisation algorithm.**

---

## 2. C3 linearisation — the algorithm

The MRO is a single ordered list of classes. Attribute lookup walks it left to right and stops at the first match.

**C3 guarantees three properties:**

1. **Children precede parents.**
2. **Left-to-right order of bases is preserved.**
3. **Monotonicity** — a class's MRO is consistent with the MRO of all its subclasses.

**The rule, informally:** the MRO of a class is the class itself, followed by a **merge** of the MROs of its parents and the list of parents. The merge repeatedly takes the head of the first list that **does not appear in the tail of any other list.**

### Trace it by hand

```python
class A: pass
class B(A): pass
class C(A): pass
class D(B, C): pass

D.__mro__   # (D, B, C, A, object)
```

Working:
```
L[A] = [A, object]
L[B] = [B, A, object]
L[C] = [C, A, object]

L[D] = D + merge(L[B], L[C], [B, C])
     = D + merge([B,A,object], [C,A,object], [B,C])

  head B — in the tail of any other list? No  → take B
  = D, B + merge([A,object], [C,A,object], [C])
  head A — appears in the TAIL of [C,A,object]? YES → skip
  head C — in any tail? No → take C
  = D, B, C + merge([A,object], [A,object], [])
  head A — in any tail? No → take A
  = D, B, C, A, object                                    ✅
```

**The key move is "A is skipped because it appears in the tail of another list."** That's what prevents `A` from coming before `C`. Being able to narrate that is the whole test.

### When C3 fails

```python
class X: pass
class Y: pass
class A(X, Y): pass
class B(Y, X): pass
class C(A, B): pass
# TypeError: Cannot create a consistent method resolution
# order (MRO) for bases X, Y
```

`A` requires X before Y; `B` requires Y before X. No consistent linear order exists, so Python **refuses at class creation time**, not at call time. That fail-fast behaviour is a design virtue worth mentioning.

---

## 3. `super()` — what it actually does

**The most common misconception: `super()` does not mean "my parent class."** It means **"the next class in the MRO of `type(self)`."**

```python
class A:
    def go(self): print("A")
class B(A):
    def go(self): print("B"); super().go()
class C(A):
    def go(self): print("C"); super().go()
class D(B, C):
    def go(self): print("D"); super().go()

D().go()      # D B C A
```

**In `B.go`, `super()` resolves to `C` — not to `A`** — because the MRO of the actual instance is `D → B → C → A`. `B` doesn't know about `C` at all. This is why the diamond calls `A` exactly **once**, not twice: cooperative multiple inheritance.

`super()` with no args is sugar for `super(__class__, self)`, using the implicit `__class__` cell the compiler creates. That's why bare `super()` only works inside a class body.

### Cooperative multiple inheritance — the discipline

For this to work, **every class in the hierarchy must call `super()`**, and signatures must be compatible. The standard technique is `**kwargs` pass-through:

```python
class Base:
    def __init__(self, **kwargs):
        super().__init__(**kwargs)      # ← even the base calls super(), reaching object

class Loggable(Base):
    def __init__(self, *, log_level="INFO", **kwargs):
        self.log_level = log_level
        super().__init__(**kwargs)      # pass the rest along

class Serializable(Base):
    def __init__(self, *, fmt="json", **kwargs):
        self.fmt = fmt
        super().__init__(**kwargs)

class Model(Loggable, Serializable):
    pass

m = Model(log_level="DEBUG", fmt="yaml")   # both mixins initialise, once each
```

> **The failure mode to name:** "If one class in the chain forgets to call `super().__init__()`, everything after it in the MRO is silently never initialised. There's no error — you just get missing attributes later. That's why I prefer composition for most cases and reserve multiple inheritance for genuine mixins that follow the cooperative discipline."

---

## 4. Mixins — the legitimate use of multiple inheritance

```python
class TimestampMixin:
    def touch(self): self.updated_at = datetime.now()

class SerializerMixin:
    def to_dict(self): return {k: v for k, v in self.__dict__.items()
                               if not k.startswith("_")}

class User(TimestampMixin, SerializerMixin, BaseModel):
    ...
```

**Mixin conventions:** narrow single responsibility, no `__init__` state of their own where possible, never instantiated directly, and **listed before the main base class** so their methods take precedence in the MRO.

> 🎯 **The interview position:** "I use multiple inheritance for mixins — small, stateless, orthogonal capability bundles. I avoid it for modelling domain relationships, because that's where the diamond ambiguity actually bites and where composition is clearer. The heuristic is: if I'd struggle to explain the MRO to a reviewer, the design is wrong."

---

## 5. Related OOP mechanics they may probe

### Attribute lookup order (full precedence)

For `obj.name`, `object.__getattribute__` does this:

1. Look `name` up on the **class**, walking the MRO. If it's a **data descriptor** (defines `__get__` **and** `__set__` or `__delete__` — e.g. `property`), call its `__get__` and stop.
2. Otherwise look in the **instance `__dict__`** — if found, return it.
3. Otherwise use what step 1 found on the class: a **non-data descriptor** (only `__get__` — plain functions, which is how methods get bound, `staticmethod`, `classmethod`) is called; any other class attribute is returned as is.
4. Nothing found → call **`__getattr__`** if the class defines it, else raise `AttributeError`.

That ordering explains why a `property` can't be shadowed by an instance attribute but a method can.

`__getattribute__` intercepts *every* access; `__getattr__` is the fallback. Confusing them is a common error.

### Descriptors: what `property` really is

A **descriptor** is an object with `__get__` (and optionally `__set__`/`__delete__`) stored *on a class*; Python calls those methods when the attribute is accessed on an instance. `property` is the one you use every day:

```python
class Temperature:
    def __init__(self, celsius):
        self._celsius = celsius

    @property
    def celsius(self):
        return self._celsius

    @celsius.setter
    def celsius(self, value):
        if value < -273.15:
            raise ValueError("below absolute zero")
        self._celsius = value
```

`temperature.celsius` looks like ordinary attribute access, but it invokes descriptor behavior. This lets a class preserve a stable public attribute interface while enforcing validation or computing values internally.

### `__slots__`

```python
class Point:
    __slots__ = ("x", "y")     # no __dict__ → less memory, faster access
```

Saves substantial memory at scale (no per-instance dict) and prevents typo-attributes. Costs: no dynamic attributes, no `__weakref__` unless declared, and **subclasses without `__slots__` regain a `__dict__`**, silently undoing the saving.

### `@classmethod` vs `@staticmethod`

`classmethod` receives `cls` — use for alternative constructors (`Model.from_json`), and it respects inheritance so a subclass gets its own class. `staticmethod` receives nothing — it's a plain function namespaced in the class; if it never needs the class, that's a hint it might belong at module level.

### Dunder methods worth naming

`__init__` vs **`__new__`** (allocation; needed for immutable subclasses and singletons) · `__repr__` (unambiguous, for developers) vs `__str__` (readable, for users) · `__eq__` + `__hash__` (**define `__eq__` and `__hash__` becomes `None` unless you set it — instances become unhashable**) · `__enter__`/`__exit__` · `__iter__`/`__next__` · `__call__` · `__getitem__`.

### Operator dispatch: `NotImplemented` and the reflected methods

For:

```python
result = left + right
```

Python does not blindly call `left.__add__(right)` and stop. It follows the binary-operation dispatch rules. The left operand gets an opportunity, and the right operand may get an opportunity through a reflected method such as `__radd__`, especially when the left operation is unsupported or the right type has priority due to subclass relationships.

A method can return `NotImplemented` to say that it does not support the operation for this operand combination. This is different from raising `NotImplementedError`.

A custom numeric-like class might define:

```python
class Score:
    def __init__(self, value):
        self.value = value

    def __add__(self, other):
        if isinstance(other, Score):
            return Score(self.value + other.value)
        if isinstance(other, int):
            return Score(self.value + other)
        return NotImplemented
```

Returning `NotImplemented` allows Python to continue the operator-dispatch process rather than forcing an exception too early.

### Dataclasses

```python
from dataclasses import dataclass, field

@dataclass(frozen=True, slots=True, kw_only=True)
class Money:
    amount_minor: int
    currency: str = "CHF"
```

`frozen=True` → immutable and hashable. `slots=True` (3.10+) → the `__slots__` benefit for free. **`field(default_factory=list)` for mutable defaults** — a bare `= []` raises at class creation, which is the dataclass version of the mutable-default-argument trap.

**Composition over inheritance** — say this explicitly. Python's protocol/duck-typing culture plus `typing.Protocol` (structural subtyping) means you often don't need inheritance for polymorphism at all.

### Interfaces: ABCs vs Protocols

```python
from abc import ABC, abstractmethod
from typing import Protocol

class PaymentGateway(ABC):                 # nominal: implementations must INHERIT from it
    @abstractmethod
    def authorize(self, amount_minor: int) -> str: ...

class Acquirer(Protocol):                  # structural: anything with a matching method fits
    def authorize(self, amount_minor: int) -> str: ...
```

- An **ABC** refuses to instantiate a subclass that hasn't implemented every `@abstractmethod` (`TypeError` at construction) — a runtime guarantee, at the cost of coupling implementations to your base class.
- A **Protocol** is checked by the type checker (mypy/pyright) only: a third-party class you can't modify satisfies it just by having the right methods. Add `@runtime_checkable` if you need `isinstance` (it checks method names only, not signatures).
- Rule of thumb: Protocols for ports/dependencies you inject (Week 5, hexagonal); ABCs when you ship a base class others extend and you want the runtime check.

### Hooking class creation: `__init_subclass__`, class decorators, metaclasses

When a `class` statement runs, Python collects the body into a namespace and calls the **metaclass** (by default `type`) to build the class object: `type(name, bases, namespace)`. Classes are objects; `type` is the class of classes. You can hook that moment three ways, from simplest to most powerful:

```python
class Handler:
    registry: dict[str, type] = {}
    def __init_subclass__(cls, *, kind: str, **kwargs):     # runs once per subclass definition
        super().__init_subclass__(**kwargs)
        Handler.registry[kind] = cls

class CardHandler(Handler, kind="card"): ...
class TwintHandler(Handler, kind="twint"): ...
Handler.registry       # {'card': CardHandler, 'twint': TwintHandler}
```

- **`__init_subclass__`** (3.6+) — runs on the parent whenever a subclass is created. Covers registries, validation of subclasses and plugin systems. **Reach for this first.**
- **Class decorator** — a function that receives the finished class and returns it (or a replacement). `@dataclass` is one.
- **Metaclass** (`class Model(metaclass=ModelMeta)`) — controls the creation of the class itself (`__new__`/`__init__` of the metaclass, even `__prepare__` for the namespace). Django models and SQLAlchemy's declarative base use one. Needed rarely: metaclasses conflict when combining two libraries that each bring one.

> 🎯 **Say this:** "A metaclass is the class of a class — `type` by default — and it runs when the `class` statement executes. Most things people used metaclasses for are simpler with `__init_subclass__` or a class decorator, so I use those unless I need to control the class namespace itself, like an ORM does."

The deep dive `python_metaclass_and_lazy_evaluation.md` (Parts 5–6) goes further into descriptors and metaclasses.

---

## 6. Drill

```python
# 1. Predict the MRO by hand BEFORE running each of these.
class A: pass
class B(A): pass
class C(A): pass
class D(B, C): pass
class E(C, B): pass
class F(D, E): pass          # ← does this even work? Why or why not?

for k in (D, E):
    print(k.__name__, [c.__name__ for c in k.__mro__])

# 2. Add a print to each class's __init__ and confirm A runs ONCE.
# 3. Build a cooperative **kwargs hierarchy; then remove one super() call
#    and observe the silent failure.
# 4. Measure __slots__ memory savings across 1,000,000 instances (use tracemalloc).
# 5. Write a class where __getattr__ and a property interact — confirm the
#    precedence order from §5.
```

Also: `import inspect; inspect.getmro(D)` and `D.mro()` — same thing, both worth knowing.

---

## 7. Self-check

1. What is the diamond problem, and how does Python resolve it?
2. State C3's three guarantees.
3. Trace `L[D]` for `class D(B, C)` by hand, showing the merge steps.
4. When does Python raise an MRO `TypeError`, and at what moment?
5. Why does `super()` in `B` call `C` and not `A` in a diamond?
6. What breaks if one class in a cooperative hierarchy omits `super().__init__()`?
7. Full attribute lookup precedence, including data vs non-data descriptors.
8. `__getattr__` vs `__getattribute__`.
9. What silently defeats `__slots__`?
10. What happens to `__hash__` when you define `__eq__`?
11. When is multiple inheritance appropriate, and when is composition better?
12. ABC vs Protocol — what does each check, and when?
13. What is a metaclass, and what would you use instead for a plugin registry?

**Tomorrow: interpreter internals and memory — you already have deep notes; the goal is compression into speakable answers.**
