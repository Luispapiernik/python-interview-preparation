# Day 11 — OOP, MRO, and the Diamond Problem

> Your interview covered *"Class and object"*, *"Inheritance and Multi-inheritance"*, and *"Diamond problem and MRO"* — and the coding section included **"Multi-Inheritance, Diamond problem & MRO."** You handled it. Today makes it airtight, because MRO has a precise algorithm and interviewers love asking you to trace it by hand.

**How this chapter is ordered.** §1 shows the problem that multiple inheritance creates. §2 is the algorithm that solves it, computed by hand and then checked by Python. §3 explains `super()`, which walks along the result. §4 covers mixins, the good use of all this. §5 collects the related mechanics: attribute lookup, descriptors, `__slots__`, equality and hashing, dataclasses, interfaces and class creation. §6 is the drill with tested solutions.

All examples need Python 3.12 or later. Save an example as `example.py` and run it with `python example.py`. If a subsection has several code blocks, they continue each other: put them in the same file.

---

## 1. The diamond problem

### 1.1 The vocabulary on one example

A **class** is a template: it holds the methods and the data that are shared. An **object** (or instance) is one thing made from it, with its own data in a dictionary called `__dict__`. **Inheritance** means that a class takes over everything of another class, its **base** class, and may replace parts. Replacing a method is called **overriding**.

```python
class Handler:
    def handle(self, order: str) -> str:
        return f"handled {order}"

class LoudHandler(Handler):
    def handle(self, order: str) -> str:
        return super().handle(order).upper()

handler = LoudHandler()
print(handler.handle("a-1"))
```

```text
HANDLED A-1
```

Python looks for `handle` first in `LoudHandler`, finds it and calls it. `super().handle` then continues the search after `LoudHandler` and finds the version of `Handler`. With one base class, there is one path upward and nothing to decide.

### 1.2 Two paths to the same class

A Python class may have several bases. Then this shape is possible:

```text
      A
     / \
    B   C
     \ /
      D
```

`D` inherits from both `B` and `C`, which both inherit from `A`. This creates two questions:

1. If `B` and `C` each override `A.method`, **which one does `D` get?**
2. **Is `A.__init__` called once or twice?**

The second question is not theoretical. Assume that the common base opens a database connection, and each class calls its base by name:

```python
class Service:
    def __init__(self) -> None:
        print("Service: open connection")

class Audited(Service):
    def __init__(self) -> None:
        Service.__init__(self)
        print("Audited: ready")

class Cached(Service):
    def __init__(self) -> None:
        Service.__init__(self)
        print("Cached: ready")

class PaymentService(Audited, Cached):
    def __init__(self) -> None:
        Audited.__init__(self)
        Cached.__init__(self)

PaymentService()
```

```text
Service: open connection
Audited: ready
Service: open connection
Cached: ready
```

Two connections are opened and the first one is lost. Each class did something reasonable, and the combination is wrong. That is the **diamond problem**.

### 1.3 How languages answer

- **C++** gives `D` two copies of `A`, unless `B` and `C` declare the inheritance as `virtual`.
- **Java** forbids inheriting from more than one class. A class may implement several interfaces. If two of them supply a default version of the same method, the compiler forces you to override it.
- **Python** puts all ancestors in **one ordered list**, in which each class appears exactly once. The list is called the **MRO**, the *method resolution order*. The algorithm that builds it is **C3 linearisation**.

One list answers both questions. `D` gets the first `method` in the list, and a chain of `super()` calls visits each class once (§3).

---

## 2. C3 linearisation — the algorithm

The MRO is a single ordered list of classes. Attribute lookup on the class walks it from left to right and stops at the first match. You can read it as `D.__mro__` (a tuple), `D.mro()` (a list) or `inspect.getmro(D)`.

### 2.1 Why the simple order is wrong

The obvious idea is depth first: go up the left branch to the top, then the right branch. For the diamond that gives `D, B, A, C`. Now let `C` override a method of `A`, while `B` does not. Depth first finds the general version in `A` before the special version in `C`, so the override is ignored. Very old Python versions behaved like this. A usable order must place `C` before `A`.

### 2.2 The three guarantees

1. **Children precede parents.** An override always wins over what it overrides.
2. **The left-to-right order of the bases is preserved.** In `class D(B, C)`, `B` comes before `C`. You decide the priority by the order in which you write the bases.
3. **Monotonicity.** If `X` comes before `Y` in the MRO of a class, then `X` comes before `Y` in the MRO of all its subclasses. Deriving a class never reverses an order that already worked.

### 2.3 The rule

Write `L[X]` for the MRO of `X`. For a class `D` with bases `B` and `C`:

```text
L[D] = D + merge( L[B], L[C], [B, C] )
```

In words: the class itself, followed by the merge of the MROs of its bases and the list of the bases.

The **head** of a list is its first element. The **tail** is everything after it. The merge repeats one step until all lists are empty:

1. Look at the head of the first list.
2. If this class does **not** appear in the tail of any list, take it: append it to the result and remove it from all lists.
3. If it does, skip it for now and look at the head of the next list.
4. If no head can be taken, there is no valid order, and Python raises a `TypeError`.

The test in step 2 is the core. If a class is in a tail, something must still come before it. Taking it now would put a parent before a child, or break the order of the bases.

### 2.4 Trace it by hand

```python
class A: pass
class B(A): pass
class C(A): pass
class D(B, C): pass

print([cls.__name__ for cls in D.__mro__])
```

```text
['D', 'B', 'C', 'A', 'object']
```

The working. `object` is the base of every class:

```text
L[A] = [A, object]
L[B] = [B, A, object]
L[C] = [C, A, object]

L[D] = D + merge([B, A, object], [C, A, object], [B, C])

  head B: in any tail? tails are [A, object], [A, object], [C]. No → take B.
  = D, B + merge([A, object], [C, A, object], [C])

  head A: in any tail? [A, object] is the tail of the second list. YES → skip.
  head C: in any tail? No → take C.
  = D, B, C + merge([A, object], [A, object], [])

  head A: in any tail? tails are [object], [object]. No → take A.
  = D, B, C, A + merge([object], [object])

  head object: No → take object.
  = D, B, C, A, object                                   ✅
```

**The key move is "A is skipped because it appears in the tail of another list."** That is what prevents `A` from coming before `C`. Being able to narrate that is the whole test.

### 2.5 A second trace: two diamonds in one

Do this one on paper first. It is the size interviewers use when the first trace was too easy.

```python
class O: pass
class A(O): pass
class B(O): pass
class C(O): pass
class D(A, B): pass
class E(B, C): pass
class F(D, E): pass

print(" ".join(cls.__name__ for cls in F.__mro__))
```

```text
F D A E B C O object
```

```text
L[D] = [D, A, B, O]      L[E] = [E, B, C, O]      (object left out, it is always last)

L[F] = F + merge([D, A, B, O], [E, B, C, O], [D, E])

  D: in no tail → take.          [A, B, O]   [E, B, C, O]   [E]
  A: in no tail → take.          [B, O]      [E, B, C, O]   [E]
  B: in the tail of list 2 → skip.
  E: in no tail → take.          [B, O]      [B, C, O]      []
  B: now in no tail → take.      [O]         [C, O]
  O: in the tail of list 2 → skip.
  C: take.                       [O]         [O]
  O: take.
```

After each successful step you start again at the first list. That is why `B` is tried again as soon as `E` is gone.

### 2.6 The algorithm as code

Fifteen lines are enough, and the test against Python's own result is one line. You may be asked for it as a live-coding exercise.

```python
def c3(cls: type) -> list[type]:
    lists = [c3(base) for base in cls.__bases__] + [list(cls.__bases__)]
    result = [cls]
    while any(lists):
        lists = [items for items in lists if items]
        for items in lists:
            head = items[0]
            if not any(head in other[1:] for other in lists):
                break
        else:
            raise TypeError("no consistent order")
        result.append(head)
        lists = [[item for item in items if item is not head] for items in lists]
    return result

print(c3(D) == list(D.__mro__), c3(F) == list(F.__mro__))
```

`cls.__bases__` is the tuple of direct bases. `other[1:]` is the tail. The `else` of a `for` loop runs only if the loop ended without `break`, here: if no head was acceptable. The script prints `True True` when it follows the class definitions of §2.4 and §2.5.

### 2.7 When C3 fails

```python
class X: pass
class Y: pass
class A(X, Y): pass
class B(Y, X): pass

try:
    class C(A, B): pass
except TypeError as error:
    print(error)
```

```text
Cannot create a consistent method resolution
order (MRO) for bases X, Y
```

(Some versions print the message on one line.) `A` requires X before Y; `B` requires Y before X. After taking `A` and `B`, the merge has `[X, Y, object]` and `[Y, X, object]`. X is in the tail of the second list, Y is in the tail of the first, and no head is left. Python **refuses when the class is created**, which for a module-level class is at import. It does not wait for a call. That fail-fast behaviour is a design virtue worth mentioning.

The case you will really meet is a base written before its own child:

```python
class Base: pass
class Child(Base): pass

try:
    class Wrong(Base, Child): pass
except TypeError:
    print("TypeError")
```

```text
TypeError
```

The list of bases demands `Base` before `Child`, and guarantee 1 demands the opposite. The repair is to write `(Child, Base)`, or only `(Child)`. For the first kind of conflict, change the order of the bases in one of the two classes, or stop inheriting from both and hold one as an attribute (§5.8).

### 2.8 The section in one minute

The MRO is one list of all ancestors, each exactly once. C3 builds it: the class, then the merge of the bases' MROs and the list of bases, always taking the first head that is in no tail. It guarantees that children precede parents, that the order of the bases is kept, and that subclasses never reverse an order. For the diamond the result is `D, B, C, A, object`. If the constraints contradict each other, Python raises a `TypeError` when the class is defined.

---

## 3. `super()` — what it actually does

### 3.1 The next class in the list

**The most common misconception: `super()` does not mean "my parent class."** It means **"the class after me in the MRO of `type(self)`."**

```python
class A:
    def go(self) -> None:
        print("A")

class B(A):
    def go(self) -> None:
        print("B")
        super().go()

class C(A):
    def go(self) -> None:
        print("C")
        super().go()

class D(B, C):
    def go(self) -> None:
        print("D")
        super().go()

D().go()
print("---")
B().go()
```

```text
D
B
C
A
---
B
A
```

The code of `B.go` is the same in both runs. In the first, `super()` in `B` leads to `C`; in the second, it leads to `A`. The difference is the object: `type(self)` is `D` in the first run, with the MRO `D, B, C, A`, and `B` in the second, with the MRO `B, A`.

`B` doesn't know about `C` at all. The author of `B` may never have heard of `C`. This is why the diamond calls `A` exactly **once**: every class passes the call to the next one in a list without repetitions. The technique is called **cooperative multiple inheritance**.

### 3.2 How it finds its place

`super()` needs two facts: which class is "me", and which object this is about. The call without arguments is an abbreviation for `super(__class__, self)`:

- `__class__` is the class in whose body the method was *written*. The compiler stores it in a closure cell for every method that uses `super()`. In `B.go` it is always `B`.
- `self` is the first argument of the method. It supplies the MRO.

`super(B, self)` takes `type(self).__mro__`, finds `B` in it, and searches from the position after it. This explains two errors. `super()` in a function that was defined outside a class raises `RuntimeError: super(): __class__ cell not found`. And writing `super(type(self), self)` by hand is a bug: with a subclass, `type(self)` is always the lowest class, so the search starts at the same place each time and the method calls itself until `RecursionError`.

Inside a class method, `super()` works too; it uses `cls` in place of `self`.

### 3.3 Cooperative multiple inheritance: the discipline

Three rules make the chain work:

1. **Every class calls `super()`**, including the top one of your hierarchy.
2. **The signatures are compatible.** No class knows which class comes next, so no class knows which arguments the next one needs.
3. **Each class takes its own arguments and passes on the rest** through `**kwargs`.

```python
class Base:
    def __init__(self, **kwargs: object) -> None:
        super().__init__(**kwargs)          # reaches object at the end

class Loggable(Base):
    def __init__(self, *, log_level: str = "INFO", **kwargs: object) -> None:
        self.log_level = log_level
        super().__init__(**kwargs)          # pass the rest along

class Serializable(Base):
    def __init__(self, *, fmt: str = "json", **kwargs: object) -> None:
        self.fmt = fmt
        super().__init__(**kwargs)

class Model(Loggable, Serializable):
    pass

m = Model(log_level="DEBUG", fmt="yaml")
print(vars(m))

try:
    Model(log_levle="DEBUG")
except TypeError as error:
    print("TypeError:", error)
```

```text
{'log_level': 'DEBUG', 'fmt': 'yaml'}
TypeError: object.__init__() takes exactly one argument (the instance to initialize)
```

The path of the arguments along the MRO `Model, Loggable, Serializable, Base, object`:

```text
Model(log_level="DEBUG", fmt="yaml")
  Loggable.__init__      takes log_level     passes on {fmt: "yaml"}
  Serializable.__init__  takes fmt           passes on {}
  Base.__init__          takes nothing       passes on {}
  object.__init__        receives nothing    ✅
```

The arguments are keyword-only (the `*`), because positions have no meaning when you don't know who is next. The second call shows a bonus: a misspelled name is taken by nobody, reaches `object.__init__`, and raises an error there.

### 3.4 The failure mode: one class forgets `super()`

```python
class Loggable:
    def __init__(self) -> None:
        self.log_level = "INFO"             # super().__init__() is missing

class Serializable:
    def __init__(self) -> None:
        self.fmt = "json"
        super().__init__()

class Model(Loggable, Serializable):
    pass

m = Model()
print(vars(m))
try:
    m.fmt
except AttributeError as error:
    print(error)
```

```text
{'log_level': 'INFO'}
'Model' object has no attribute 'fmt'
```

The chain stops at `Loggable`. `Serializable.__init__` never runs. Nothing fails at construction. The error appears later, in another place, as a missing attribute. Note which class is guilty: the error message mentions `fmt`, but the bug is in the class that has nothing to do with `fmt`.

> 🎯 **The failure mode to name:** "If one class in the chain forgets to call `super().__init__()`, everything after it in the MRO is silently never initialised. There's no error, only missing attributes later. That's why I prefer composition for most cases and reserve multiple inheritance for genuine mixins that follow the cooperative discipline."

### 3.5 The section in one minute

`super()` returns a proxy that continues the attribute search after the current class in the MRO of the *object's* class. In a diamond, `super()` in `B` therefore calls `C`. The current class comes from the `__class__` cell, the MRO from `self`. For cooperative `__init__` methods: everybody calls `super()`, all arguments are keywords, each class takes its own and forwards `**kwargs`. One missing call silently cuts the chain.

---

## 4. Mixins — the legitimate use of multiple inheritance

### 4.1 The problem and the idea

`User`, `Invoice` and `Shipment` have nothing in common as concepts, but all three need an "updated at" timestamp and a conversion to a dictionary. A common base class for all of them would be artificial. A **mixin** is a small class that adds one capability to the class that inherits from it, and that makes no sense alone:

```python
from datetime import UTC, datetime
from typing import Any

class TimestampMixin:
    updated_at: datetime | None = None

    def touch(self) -> None:
        self.updated_at = datetime.now(UTC)

class SerializerMixin:
    def to_dict(self) -> dict[str, Any]:
        return {name: value for name, value in vars(self).items() if not name.startswith("_")}

class Account:
    def __init__(self, name: str) -> None:
        self.name = name
        self._password_hash = "…"

class User(TimestampMixin, SerializerMixin, Account):
    pass

user = User("Ada")
print(user.to_dict())
user.touch()
print(sorted(user.to_dict()))
```

```text
{'name': 'Ada'}
['name', 'updated_at']
```

`datetime.now(UTC)` returns the time with its time zone. Without the argument you get a "naive" value that depends on the server's local settings.

`updated_at` on the mixin is a class attribute, a default shared by all instances. `touch` assigns to `self`, which creates an instance attribute. So the mixin needs no `__init__` and cannot break the chain of §3.4.

### 4.2 Why the mixin stands before the main class

The first match in the MRO wins. A mixin that wants to extend a method of the main class must come first:

```python
class Repository:
    def save(self, item: str) -> str:
        return f"saved {item}"

class AuditMixin:
    def save(self, item: str) -> str:
        return super().save(item) + " + audit entry"

class Right(AuditMixin, Repository):
    pass

class Wrong(Repository, AuditMixin):
    pass

print(Right().save("order"))
print(Wrong().save("order"))
```

```text
saved order + audit entry
saved order
```

In `Wrong`, `Repository.save` is found first and does not call `super()`. The mixin is present and has no effect, without any error. In Django the same mistake is a security bug: `class OrderView(DetailView, LoginRequiredMixin)` does not check the login, because the check is in the mixin's `dispatch` method, which is never reached.

`AuditMixin` calls `super().save`, although its only base is `object`, which has no `save`. That is correct: the next class is decided by the final class. A type checker will complain here, unless you give the mixin a base class or a `Protocol` that declares `save`.

### 4.3 The conventions, and the limit

- One narrow responsibility for each mixin, visible in the name (`…Mixin`).
- No `__init__` and no state of its own where possible.
- Never instantiated alone.
- Listed **before** the main base class.
- If it overrides a method, it calls `super()`.

The limit: a mixin silently depends on the names of its host. `SerializerMixin` needs `__dict__`, `AuditMixin` needs a `save` further on. Two mixins that both define `validate` override each other without a warning. When a class has five mixins, a reader can no longer say where a method comes from. Then use composition: give the class an `Auditor` object as an attribute and call it explicitly (§5.8).

> 🎯 **The interview position:** "I use multiple inheritance for mixins: small, stateless, orthogonal capability bundles. I avoid it for modelling domain relationships, because that's where the diamond ambiguity actually bites and where composition is clearer. The heuristic is: if I'd struggle to explain the MRO to a reviewer, the design is wrong."

---

## 5. Related OOP mechanics they may probe

### 5.1 Attribute lookup order (full precedence)

**The question behind it:** you write `order.total`. The name may exist on the instance, on the class, on a base class, or as a property. Which one wins?

One term first. A **descriptor** is an object that is stored *in a class* and whose own type defines `__get__`, `__set__` or `__delete__`. When you access the attribute through an instance, Python calls these methods and does not hand you the object itself. There are two kinds:

- A **data descriptor** defines `__set__` or `__delete__` (usually with `__get__`). Example: `property`.
- A **non-data descriptor** defines only `__get__`. Examples: plain functions, `classmethod`, `staticmethod`, `functools.cached_property`.

For `obj.name`, `object.__getattribute__` does this:

1. Search `name` in the **class**, along the MRO. If the result is a **data descriptor**, call its `__get__` and stop.
2. Otherwise look in the **instance `__dict__`**. If the name is there, return the value.
3. Otherwise use what step 1 found: if it is a **non-data descriptor**, call its `__get__`; if it is any other object, return it as it is.
4. If nothing was found, raise `AttributeError`. If the class defines **`__getattr__`**, Python calls it now, and its result is used.

The example forces a conflict in each case by writing directly into the instance dictionary:

```python
class Order:
    status = "class value"

    @property
    def total(self) -> str:
        return "property"

    def ship(self) -> str:
        return "method"

    def __getattr__(self, name: str) -> str:
        return f"fallback for {name}"

order = Order()
order.__dict__.update(status="instance value", total="instance value", ship="instance value")

print("total: ", order.total)
print("status:", order.status)
print("ship:  ", order.ship)
print("weight:", order.weight)
```

```text
total:  property
status: instance value
ship:   instance value
weight: fallback for weight
```

A `property` cannot be hidden by an instance attribute, because it is a data descriptor (step 1 comes before step 2). A method can, because a function has only `__get__` (step 2 comes before step 3). That is why `order.ship = fake_ship` works in a test.

`cached_property` uses step 2 on purpose. It has no `__set__`. The first access computes the value and writes it into the instance `__dict__` under the same name. From then on step 2 finds it, and the function never runs again.

**Assignment** is simpler: `obj.name = value` calls `__set__` if the class has a data descriptor of that name; otherwise it writes into the instance `__dict__`. It never changes the class.

**`__getattribute__` or `__getattr__`?** The first one runs at *every* access and contains the algorithm above. You almost never override it. The second runs only *after* the normal search failed. Use it for proxies, such as a client object that forwards unknown names to another object. Confusing them is a common error. A classic bug with both: reading an attribute that doesn't exist inside the method itself calls the method again, without end.

One exception to the whole algorithm: for operators and built-in functions, Python looks for the special method **on the type only**. `len(obj)` uses `type(obj).__len__`. Assigning `obj.__len__ = …` on an instance has no effect.

### 5.2 Descriptors: what `property` really is

`self` in a method comes from a descriptor. Functions have `__get__`, and it returns a **bound method**, which remembers the instance:

```python
class Greeter:
    def greet(self, name: str) -> str:
        return f"Hello {name}"

g = Greeter()
plain = Greeter.__dict__["greet"]
print(g.greet("Ada") == plain.__get__(g, Greeter)("Ada") == plain(g, "Ada"))
print(g.greet.__self__ is g, g.greet.__func__ is plain)
```

```text
True
True True
```

`property` is the descriptor you use every day. It turns an access into a function call:

```python
class Temperature:
    def __init__(self, celsius: float) -> None:
        self.celsius = celsius              # goes through the setter

    @property
    def celsius(self) -> float:
        return self._celsius

    @celsius.setter
    def celsius(self, value: float) -> None:
        if value < -273.15:
            raise ValueError("below absolute zero")
        self._celsius = value

t = Temperature(20.0)
t.celsius = 25.0
print(t.celsius)
try:
    Temperature(-300.0)
except ValueError as error:
    print(error)
```

```text
25.0
below absolute zero
```

`t.celsius` looks like an ordinary attribute, but it runs your function. So you can start with a plain attribute and add validation later without changing any caller. Java-style `get_x()` and `set_x()` methods are therefore unnecessary in Python. In `__init__`, assign to `self.celsius`, not to `self._celsius`, or the first value is never checked. Keep properties cheap: nobody expects `order.customer` to run a database query.

A property belongs to one attribute. If ten fields need the same rule, write your own descriptor once:

```python
from typing import Any

class Positive:
    def __set_name__(self, owner: type, name: str) -> None:
        self.name = name

    def __get__(self, instance: Any, owner: type | None = None) -> Any:
        if instance is None:
            return self
        return instance.__dict__[self.name]

    def __set__(self, instance: Any, value: int) -> None:
        if value <= 0:
            raise ValueError(f"{self.name} must be positive")
        instance.__dict__[self.name] = value

class Parcel:
    weight_g = Positive()
    price_minor = Positive()

    def __init__(self, weight_g: int, price_minor: int) -> None:
        self.weight_g = weight_g
        self.price_minor = price_minor

print(Parcel(500, 900).weight_g)
try:
    Parcel(500, 0)
except ValueError as error:
    print(error)
```

```text
500
price_minor must be positive
```

- `__set_name__` is called once for each descriptor when the class is created, with the attribute's name.
- The descriptor object is shared by all parcels, so the value must be stored in the instance, not in `self`. Storing it in `self` is the classic mistake: all parcels would then have the same weight.
- Because `__set__` exists, step 1 of the lookup wins, and the entry with the same name in the instance `__dict__` causes no conflict.

SQLAlchemy's mapped columns use this technique. `User.name` on the class (`instance is None`) gives a column object for building queries, and `user.name` on an instance gives the value.

### 5.3 `__slots__`

Each ordinary instance has a dictionary for its attributes. That is flexible and costs memory. If you create millions of small objects, declare the names instead:

```python
class Point:
    __slots__ = ("x", "y")

    def __init__(self, x: int, y: int) -> None:
        self.x = x
        self.y = y

class SubPoint(Point):
    pass

p = Point(1, 2)
print(hasattr(p, "__dict__"), hasattr(SubPoint(1, 2), "__dict__"))
try:
    p.z = 3
except AttributeError as error:
    print("AttributeError")
```

```text
False True
AttributeError
```

Python reserves a fixed place for `x` and `y` in the object and creates a data descriptor for each name in the class. Advantages: clearly less memory for a small object (how much depends on the Python version; drill 6.4 measures it), slightly faster access, and a misspelled attribute raises an error.

Costs:

- No attributes outside the list. `cached_property` does not work, because it needs `__dict__`.
- No weak references unless you add `"__weakref__"` to the list.
- **A subclass without its own `__slots__` gets a `__dict__` again**, which silently cancels the saving. The same happens if a *base* class has no `__slots__`.
- Two base classes with non-empty `__slots__` cannot be combined: `TypeError: multiple bases have instance lay-out conflict`.

### 5.4 `@classmethod` vs `@staticmethod`

```python
from typing import Self

class Money:
    def __init__(self, amount_minor: int, currency: str) -> None:
        self.amount_minor = amount_minor
        self.currency = currency

    @classmethod
    def parse(cls, text: str) -> Self:
        currency, amount = text.split()
        return cls(cls.to_minor(amount), currency)

    @staticmethod
    def to_minor(amount: str) -> int:
        francs, _, cents = amount.partition(".")
        return int(francs) * 100 + int(cents.ljust(2, "0"))

class LoggedMoney(Money):
    pass

m = LoggedMoney.parse("CHF 12.5")
print(type(m).__name__, m.amount_minor)
```

```text
LoggedMoney 1250
```

A **class method** receives the class as its first argument, `cls`. Use it for alternative constructors: `Model.from_json(…)`, `dict.fromkeys(…)`. Because it calls `cls(…)` and not `Money(…)`, a subclass gets an object of its own type. `Self` (3.11+) is the annotation for exactly that.

A **static method** receives nothing extra. It is a plain function stored in the class for order. If it never needs the class, a function at module level is often the better place.

### 5.5 Dunder methods worth naming

"Dunder" means *double underscore*. Python calls these methods for you: `len(x)` calls `__len__`, `x[k]` calls `__getitem__`, `x()` calls `__call__`, `with x` calls `__enter__` and `__exit__`, and `for` calls `__iter__` and then `__next__`. Three groups are asked about.

**`__new__` and `__init__`.** `Order(1)` does two things. `Order.__new__(Order, 1)` creates the empty object, and `__init__` fills it. You rarely write `__new__`. You need it for subclasses of immutable types, because a `str` or a `tuple` already has its final value when `__init__` runs, and to return an existing object instead of a new one (a singleton). If `__new__` returns an object of another class, `__init__` is skipped.

**`__repr__` and `__str__`.** `__repr__` is for developers: unambiguous, ideally the code that would create the object. `__str__` is for users. `print` uses `__str__` and falls back to `__repr__`; containers and the debugger always use `__repr__`. If you write only one, write `__repr__`.

**`__eq__` and `__hash__`.** By default, two objects are equal only if they are the same object. If you define `__eq__`, you change that, and Python then sets **`__hash__` to `None`** in this class: instances cannot be put in a set or used as dictionary keys.

```python
class Sku:
    def __init__(self, code: str) -> None:
        self.code = code

    def __eq__(self, other: object) -> bool:
        if not isinstance(other, Sku):
            return NotImplemented
        return self.code == other.code

class HashableSku(Sku):
    def __hash__(self) -> int:
        return hash(self.code)

try:
    {Sku("A")}
except TypeError as error:
    print(error)

item = HashableSku("A")
stock = {item: 10}
print(stock[HashableSku("A")])
item.code = "B"
print(item in stock)
```

```text
unhashable type: 'Sku'
10
False
```

Why so strict? A dictionary stores a key in a position calculated from its hash. Later it looks in that position and compares with `==`. This gives the **contract: equal objects must have equal hashes.** The default hash comes from the object's identity, so two equal `Sku` objects would land in different positions, and the lookup would fail. Python prefers to forbid it.

The last line shows the second rule: the hash must not change while the object is in a dictionary. After `item.code = "B"`, the entry still exists, but it sits in the position for `"A"` and cannot be found. So hash only fields that never change. The easy way is a frozen dataclass (§5.7).

### 5.6 Operator dispatch: `NotImplemented` and the reflected methods

What happens in `left + right`, if one of the two is your own class?

1. Python calls `left.__add__(right)`.
2. If the method doesn't exist or returns the special value `NotImplemented`, Python calls the **reflected** method of the other side: `right.__radd__(left)`.
3. If that gives nothing either, Python raises `TypeError: unsupported operand type(s)`.

One exception: if `type(right)` is a subclass of `type(left)` and provides its own version of the reflected method, the right side is asked first, so that a subclass can refine the result.

```python
class Score:
    def __init__(self, value: int) -> None:
        self.value = value

    def __add__(self, other: object) -> "Score":
        if isinstance(other, Score):
            return Score(self.value + other.value)
        if isinstance(other, int):
            return Score(self.value + other)
        return NotImplemented

    __radd__ = __add__

print((Score(3) + 4).value, sum([Score(1), Score(2)]).value)
try:
    Score(3) + "x"
except TypeError as error:
    print(error)
```

```text
7 3
unsupported operand type(s) for +: 'Score' and 'str'
```

`sum` starts with the integer 0, so it evaluates `0 + Score(1)`. `int` does not know `Score` and returns `NotImplemented`; then `Score.__radd__` answers. Without `__radd__`, `sum` would fail.

**`NotImplemented` is a value that you return**; it means "I don't know this combination, ask the other side". **`NotImplementedError` is an exception that you raise**; it means "a subclass must supply this method". If you raise an exception in `__add__`, the other side never gets its chance. `__eq__` follows the same protocol; if both sides return `NotImplemented`, Python compares identity and gives `False`.

### 5.7 Dataclasses

A class that mainly holds data needs `__init__`, `__repr__` and `__eq__`, and all three repeat the field names. `@dataclass` is a class decorator that writes them from the annotations:

```python
from dataclasses import dataclass, field, replace

@dataclass(frozen=True, slots=True, kw_only=True)
class Money:
    amount_minor: int
    currency: str = "CHF"

    def __post_init__(self) -> None:
        if self.amount_minor < 0:
            raise ValueError("amount must not be negative")

price = Money(amount_minor=990)
print(price, price == Money(amount_minor=990), len({price, Money(amount_minor=990)}))
print(replace(price, currency="EUR"))
try:
    price.currency = "USD"
except AttributeError as error:
    print(type(error).__name__, error)

@dataclass
class Cart:
    items: list[Money] = field(default_factory=list)

print(Cart().items is Cart().items)
```

```text
Money(amount_minor=990, currency='CHF') True 1
Money(amount_minor=990, currency='EUR')
FrozenInstanceError cannot assign to field 'currency'
False
```

- **`frozen=True`** makes assignment raise an error. Together with the generated `__eq__`, it also generates `__hash__` from the fields. The object is hashable if all its fields are: a frozen dataclass with a `list` field raises `TypeError` in `hash()`. And "frozen" only protects the fields, not the content: that list can still be changed.
- Without `frozen`, a dataclass is unhashable, for the reason in §5.5.
- **`slots=True`** (3.10+) generates `__slots__`. The decorator must create a new class for this, so it returns another class object than the one you wrote.
- **`kw_only=True`** forces `Money(amount_minor=990)`. It prevents swapped arguments and lets a subclass add fields without a default after fields with one.
- **`field(default_factory=list)`** is for mutable defaults. The factory is called for each new object. A bare `= []` raises `ValueError` when the class is created: the dataclass version of the mutable-default-argument trap.
- **`__post_init__`** runs after the generated `__init__`: the place for checks.
- **`replace`** creates a changed copy, and the checks run again.

Dataclasses do **not** check types at runtime: `Money(amount_minor="x")` fails here only because `"x" < 0` is an error. For data from outside, use pydantic at the boundary. `python_typing_modern_features.md` §4 compares the options.

### 5.8 Composition over inheritance

Inheritance says "**is a**"; composition says "**has a**": the object holds another object and calls it. **Prefer composition** unless the subclass can really stand in for the base everywhere.

Why? Suppose that you want payments that are sent by HTTP or by a queue, and optionally logged, and optionally retried. With inheritance you need a class for each combination: `HttpPayment`, `LoggedHttpPayment`, `LoggedRetryingHttpPayment`, and the same for the queue. That is 2 × 2 × 2 = 8 classes. With composition there are four small parts, and you combine them where the program starts:

```python
from typing import Protocol

class Sender(Protocol):
    def send(self, payment: str) -> str: ...

class HttpSender:
    def send(self, payment: str) -> str:
        return f"http:{payment}"

class LoggedSender:
    def __init__(self, inner: Sender) -> None:
        self.inner = inner

    def send(self, payment: str) -> str:
        print("sending", payment)
        return self.inner.send(payment)

class PaymentService:
    def __init__(self, sender: Sender) -> None:
        self.sender = sender

    def pay(self, payment: str) -> str:
        return self.sender.send(payment)

print(PaymentService(LoggedSender(HttpSender())).pay("tx-1"))
```

```text
sending tx-1
http:tx-1
```

Three more arguments for the interview:

- **Coupling.** A subclass depends on the internal details of its base. If the base method `add_all` stops calling `add`, a subclass that counts in `add` breaks. This is called the *fragile base class* problem.
- **Interface.** A subclass inherits every public method, also those that make no sense. `class Stack(list)` still has `insert(0, x)`.
- **Tests.** A composed object accepts a fake `Sender`. A subclass always brings its base with it.

Inheritance is right when there is a true "is a" relation and callers use the base type (exception hierarchies), or when a framework requires it (Django models). The rule behind "can stand in for" is the Liskov substitution principle, in `week5_architecture/04_solid_deep.md`.

### 5.9 Interfaces: ABCs vs Protocols

You want to say "any payment gateway with an `authorize` method". Python has two tools:

```python
from abc import ABC, abstractmethod
from typing import Protocol, runtime_checkable

class PaymentGateway(ABC):                  # nominal: implementations must INHERIT
    @abstractmethod
    def authorize(self, amount_minor: int) -> str: ...

@runtime_checkable
class Acquirer(Protocol):                   # structural: a matching method is enough
    def authorize(self, amount_minor: int) -> str: ...

class Incomplete(PaymentGateway):
    pass

class ThirdPartyClient:                     # knows neither of them
    def authorize(self, amount_minor: int) -> str:
        return "ok"

class WrongSignature:
    def authorize(self) -> None: ...

try:
    Incomplete()
except TypeError:
    print("TypeError: abstract method not implemented")

print(isinstance(ThirdPartyClient(), PaymentGateway), isinstance(ThirdPartyClient(), Acquirer))
print(isinstance(WrongSignature(), Acquirer))
```

```text
TypeError: abstract method not implemented
False True
True
```

- An **ABC** (*abstract base class*) is **nominal** typing: a class belongs to it because it names it. Python refuses to **instantiate** a subclass that has not implemented every `@abstractmethod`. That is a runtime guarantee. The price: implementations must import and inherit your class. An ABC can also contain shared code.
- A **Protocol** is **structural** typing: a class fits because it has the right methods. The check is done by the type checker (mypy or pyright) before the program runs. A third-party class that you can't modify satisfies it without knowing it.
- `isinstance` with a Protocol works only with `@runtime_checkable`, and it checks only that the names exist. The last line shows it: the wrong signature passes.

Rule of thumb: Protocols for the dependencies you inject (the *ports* of a hexagonal architecture, `week5_architecture/03_hexagonal_clean_onion.md`); ABCs when you ship a base class with shared code that others extend, and you want the runtime check.

### 5.10 Hooking class creation: `__init_subclass__`, class decorators, metaclasses

A class is an object too, and something creates it. When a `class` statement runs, Python executes the body and collects the names in a dictionary, the *namespace*. Then it calls the **metaclass**, by default `type`, to build the class object: `type(name, bases, namespace)`.

```python
def ship(self) -> str:
    return "shipped"

Parcel = type("Parcel", (), {"ship": ship})     # the same as a class statement with one method
print(Parcel().ship(), type(Parcel()).__name__, type(Parcel).__name__)
```

```text
shipped Parcel type
```

An instance is created by its class, and a class is created by its metaclass. You can hook into this moment in three ways, from simple to powerful. The typical task is a **registry**: a table of all payment handlers that fills itself.

```python
class Handler:
    registry: dict[str, type] = {}

    def __init_subclass__(cls, *, kind: str, **kwargs: object) -> None:
        super().__init_subclass__(**kwargs)
        Handler.registry[kind] = cls

class CardHandler(Handler, kind="card"): ...
class TwintHandler(Handler, kind="twint"): ...

print({kind: cls.__name__ for kind, cls in Handler.registry.items()})
```

```text
{'card': 'CardHandler', 'twint': 'TwintHandler'}
```

- **`__init_subclass__`** (3.6+) runs on the parent each time a subclass is defined. The keywords in the class line are passed to it. It covers registries, checks on subclasses and plugin systems. **Reach for this first.** One trap: it runs only when the module with the subclass is imported. A handler in a file that nobody imports is missing from the registry.
- A **class decorator** receives the finished class and returns it or a replacement. `@dataclass` is one. It works on the class you mark, not on its subclasses.
- A **metaclass** (`class Model(metaclass=ModelMeta)`, where `ModelMeta` inherits from `type`) controls the creation itself. Its `__new__` can change the bases and the namespace before the class exists, and its `__prepare__` supplies the dictionary in which the body runs. Django models and SQLAlchemy's `DeclarativeBase` use one. The cost: a class can have only one metaclass, so combining two libraries that each bring their own raises `TypeError: metaclass conflict`.

> 🎯 **Say this:** "A metaclass is the class of a class, `type` by default, and it runs when the `class` statement executes. Most things people used metaclasses for are simpler with `__init_subclass__` or a class decorator, so I use those unless I need to control the class namespace itself, like an ORM does."

The deep dive `python_metaclass_and_lazy_evaluation.md` (Parts 5–6) goes further into descriptors and metaclasses.

### 5.11 The section in one minute

Lookup: data descriptor on the class, instance `__dict__`, non-data descriptor or class attribute, then `__getattr__`. Functions are non-data descriptors, which is how `self` is bound; `property` is a data descriptor. `__slots__` replaces the instance dictionary and is defeated by a subclass without slots. Defining `__eq__` sets `__hash__` to `None`; equal objects must have equal hashes, and hashed fields must not change. Return `NotImplemented` from operators you don't support. A frozen dataclass is the easy value object. Compose by default, inherit for true "is a" relations. An ABC checks at instantiation and requires inheritance; a Protocol is checked by the type checker and requires only the methods. For class creation, use `__init_subclass__` before a metaclass.

---

## 6. Drill

**Setup:** one empty folder, only the standard library, Python 3.12+. For each exercise, write your answer on paper or in a file before you open the solution. Plan about 60 minutes for all six.

### 6.1 Predict the MRO by hand

Write down the MRO of `D` and `E`. Then decide whether `F` works, and why. Only then run it.

```python
class A: pass
class B(A): pass
class C(A): pass
class D(B, C): pass
class E(C, B): pass

for k in (D, E):
    print(k.__name__, [c.__name__ for c in k.__mro__])

try:
    class F(D, E): pass
except TypeError:
    print("F: TypeError")
```

<details markdown="1">
<summary><strong>Solution</strong></summary>

```text
D ['D', 'B', 'C', 'A', 'object']
E ['E', 'C', 'B', 'A', 'object']
F: TypeError
```

`L[F] = F + merge([D, B, C, A, object], [E, C, B, A, object], [D, E])`. Take `D`. Then `B` is in the tail of the second list, so skip it; take `E`. Now the lists are `[B, C, A, object]` and `[C, B, A, object]`. `B` is in the tail of the second, `C` in the tail of the first. No head can be taken.

In words: `D` promises B before C, `E` promises C before B, and monotonicity (§2.2) says that `F` must keep both promises. `import inspect; inspect.getmro(D)` and `D.mro()` show the same order as `__mro__`.

</details>

### 6.2 Confirm that `A.__init__` runs once

Write the diamond with a cooperative `__init__` in each class that prints its name. Then replace `super().__init__()` in `B` and `C` by `A.__init__(self)` and compare.

<details markdown="1">
<summary><strong>Solution</strong></summary>

```python
class A:
    def __init__(self) -> None:
        print("A", end=" ")
        super().__init__()

class B(A):
    def __init__(self) -> None:
        print("B", end=" ")
        super().__init__()

class C(A):
    def __init__(self) -> None:
        print("C", end=" ")
        super().__init__()

class D(B, C):
    def __init__(self) -> None:
        print("D", end=" ")
        super().__init__()

D()
print()
```

```text
D B C A
```

With `A.__init__(self)` in `B` and `C`, the output is `D B A`. `C` is skipped: `B` jumps directly to `A`, and nobody calls `C`. If `D` also called `B.__init__` and `C.__init__` by name, you would see `D B A C A`: `A` runs twice, as in §1.2.

</details>

### 6.3 A cooperative hierarchy, then break it

Write `Base`, `Timed(timeout=…)`, `Tagged(tag=…)` and `class Job(Timed, Tagged)`, all with keyword arguments and `**kwargs`. Create `Job(timeout=5, tag="mail")`. Then delete the `super()` call in `Timed` and run it again.

<details markdown="1">
<summary><strong>Solution</strong></summary>

```python
class Base:
    def __init__(self, **kwargs: object) -> None:
        super().__init__(**kwargs)

class Timed(Base):
    def __init__(self, *, timeout: int, **kwargs: object) -> None:
        self.timeout = timeout
        super().__init__(**kwargs)

class Tagged(Base):
    def __init__(self, *, tag: str, **kwargs: object) -> None:
        self.tag = tag
        super().__init__(**kwargs)

class Job(Timed, Tagged):
    pass

print(vars(Job(timeout=5, tag="mail")))
```

```text
{'timeout': 5, 'tag': 'mail'}
```

After you delete the line in `Timed`, the output is `{'timeout': 5}`. There is no error, although `tag="mail"` was passed: `**kwargs` swallowed it. That is the silent failure of §3.4.

</details>

### 6.4 Measure what `__slots__` saves

Create one million instances of a class with two attributes, with and without `__slots__`, and measure the memory per instance. `tracemalloc` is a standard module that records every memory allocation made by Python. `start()` begins the recording and `get_traced_memory()` returns the current and the peak number of bytes.

<details markdown="1">
<summary><strong>Solution</strong></summary>

```python
import tracemalloc

class Plain:
    def __init__(self, x: int, y: int) -> None:
        self.x = x
        self.y = y

class Slotted:
    __slots__ = ("x", "y")

    def __init__(self, x: int, y: int) -> None:
        self.x = x
        self.y = y

for cls in (Plain, Slotted):
    tracemalloc.start()
    points = [cls(1, 2) for _ in range(1_000_000)]
    current, _ = tracemalloc.get_traced_memory()
    tracemalloc.stop()
    print(f"{cls.__name__}: {current / 1_000_000:.0f} bytes per instance")
```

```text
Plain: 160 bytes per instance
Slotted: 56 bytes per instance
```

This is a run on Python 3.10. The numbers include 8 bytes per object for the reference in the list. Your numbers will differ, because the storage of ordinary instances became smaller in 3.11 and later. The slotted class should still need clearly less. The integers are shared by all instances and do not count.

What to conclude: with a thousand objects the saving is irrelevant. With ten million it decides whether the process fits in its container.

</details>

### 6.5 `__getattr__` against a property

Predict the three lines before running. Then explain each one with the steps of §5.1.

```python
class Config:
    @property
    def port(self) -> int:
        return 5432

    @property
    def host(self) -> str:
        return self._hots              # a spelling mistake

    def __getattr__(self, name: str) -> str:
        return f"no {name}"

c = Config()
c.__dict__["port"] = 1
print(c.port)
print(c.user)
print(c.host)
```

<details markdown="1">
<summary><strong>Solution</strong></summary>

```text
5432
no user
no _hots
```

- `port`: a property is a data descriptor, so it wins over the instance dictionary (step 1).
- `user`: found nowhere, so `__getattr__` answers (step 4).
- `host`: the property runs, and inside it `self._hots` is not found, so `__getattr__` answers for `_hots`. The spelling mistake is hidden. That is the danger of a `__getattr__` that answers everything. A good one knows which names it supports and raises `AttributeError(name)` for the others.

</details>

### 6.6 Live coding: a value object with correct equality

Without `@dataclass`, write an immutable `Money(amount_minor, currency)` that supports `==`, use in a set, `+` for the same currency (a `ValueError` for different ones), and a useful `repr`. Time: 10 minutes. This check must pass:

```text
a, b = Money(100, "CHF"), Money(100, "CHF")
assert a == b and len({a, b}) == 1 and a != 100
assert a + b == Money(200, "CHF")
assert repr(a) == "Money(100, 'CHF')"
for action, expected in (
    (lambda: a + Money(1, "EUR"), ValueError),
    (lambda: a + 5, TypeError),
    (lambda: setattr(a, "currency", "EUR"), AttributeError),
):
    try:
        action()
    except expected:
        continue
    raise AssertionError(expected)
print("ok")
```

<details markdown="1">
<summary><strong>Solution</strong></summary>

```python
class Money:
    __slots__ = ("_amount_minor", "_currency")

    def __init__(self, amount_minor: int, currency: str) -> None:
        self._amount_minor = amount_minor
        self._currency = currency

    @property
    def amount_minor(self) -> int:
        return self._amount_minor

    @property
    def currency(self) -> str:
        return self._currency

    def __eq__(self, other: object) -> bool:
        if not isinstance(other, Money):
            return NotImplemented
        return (self._amount_minor, self._currency) == (other._amount_minor, other._currency)

    def __hash__(self) -> int:
        return hash((self._amount_minor, self._currency))

    def __add__(self, other: object) -> "Money":
        if not isinstance(other, Money):
            return NotImplemented
        if self._currency != other._currency:
            raise ValueError(f"cannot add {other._currency} to {self._currency}")
        return Money(self._amount_minor + other._amount_minor, self._currency)

    def __repr__(self) -> str:
        return f"Money({self._amount_minor}, {self._currency!r})"
```

Narrate the decisions. Properties without a setter make the public names read-only; the underscore names are private only by convention. `__eq__` and `__hash__` use the same fields. A wrong *type* gives `NotImplemented`, which becomes a `TypeError`; a wrong *currency* is a business error, so it raises. Then finish with: "In real code I would write a frozen dataclass and add only `__add__`."

</details>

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
14. Why must a mixin be listed before the main base class?
15. How does `self` get into a method call?
16. What is the difference between returning `NotImplemented` and raising `NotImplementedError`?
17. When is a frozen dataclass not hashable, and what does "frozen" not protect?

<details markdown="1">
<summary><strong>Answers</strong></summary>

**1.** A class inherits from two classes that share a base. It is unclear which override wins, and the shared base could be initialised twice. Python computes one linear order of all ancestors, the MRO, with C3. Each class appears once. Lookup takes the first match, and cooperative `super()` calls visit each class once.

**2.** Children precede parents; the left-to-right order of the bases is preserved; and monotonicity: a subclass never reverses an order from its bases' MROs.

**3.** `D + merge([B, A, object], [C, A, object], [B, C])`. Take B, which is in no tail. A is in the tail of the second list, so skip it. Take C. Now A is in no tail: take it. Then object. Result: `D, B, C, A, object`.

**4.** When the constraints contradict each other, for example `A(X, Y)`, `B(Y, X)`, `C(A, B)`, or when a base is listed before its own subclass. It is raised when the `class` statement runs, usually at import, not when a method is called.

**5.** `super()` means "the class after the current one in the MRO of `type(self)`". For a `D` object the MRO is `D, B, C, A`, and after `B` comes `C`. For a plain `B` object the same code calls `A`.

**6.** All classes after it in the MRO are never initialised. There is no error at construction. Attributes are missing later, and arguments passed for those classes may vanish in `**kwargs`.

**7.** (1) Search the class along the MRO; a data descriptor (`__set__` or `__delete__`, such as `property`) wins. (2) The instance `__dict__`. (3) What was found on the class: a non-data descriptor through `__get__` (functions, `classmethod`, `cached_property`), or a plain class attribute. (4) `__getattr__` if defined, otherwise `AttributeError`.

**8.** `__getattribute__` runs at every access and implements the lookup. `__getattr__` runs only if the lookup failed. Override the second for proxies and dynamic attributes, almost never the first.

**9.** A subclass that doesn't declare `__slots__`, or a base class without them. The instances then have a `__dict__` again.

**10.** Python sets it to `None` in that class, so instances are unhashable. Define `__hash__` over the same fields, and only if they never change, because equal objects must have equal hashes.

**11.** Multiple inheritance fits small, stateless mixins that add one independent capability. Composition is better for domain relationships, for behaviour that varies or combines, and whenever the subclass could not replace the base everywhere.

**12.** An ABC is nominal: the class must inherit from it, and Python refuses to instantiate it while abstract methods are missing (runtime). A Protocol is structural: the type checker verifies methods and signatures before the program runs. With `@runtime_checkable`, `isinstance` checks only that the names exist.

**13.** The class of a class, `type` by default. It builds the class object when the `class` statement runs. For a registry, use `__init_subclass__` in the base class, or a class decorator.

**14.** The first match in the MRO wins. If the main class comes first and its method doesn't call `super()`, the mixin's version is never reached, and nothing tells you.

**15.** Functions are non-data descriptors. `obj.method` calls `function.__get__(obj, type(obj))`, which returns a bound method. Calling it inserts `obj` as the first argument.

**16.** `NotImplemented` is a value returned by operator methods: "I can't handle this operand, ask the other side". Python then tries the reflected method and finally raises `TypeError`. `NotImplementedError` is an exception for a method that a subclass must supply.

**17.** When one of its fields is not hashable, for example a list. `frozen` only prevents assigning to the fields. A mutable object inside a field can still be changed.

</details>

**Tomorrow: interpreter internals and memory — you already have deep notes; the goal is compression into speakable answers.**
