# Python Mastery: From Functions to Metaprogramming

> A comprehensive guide for engineers who want to understand Python at its deepest level. This document builds from foundational concepts to advanced metaprogramming, connecting Python's design to its functional programming roots.

---

## Table of Contents

1. [Part 1: Foundations - Functions as First-Class Citizens](#part-1-foundations---functions-as-first-class-citizens)
2. [Part 2: Iterators, Generators & Lazy Evaluation](#part-2-iterators-generators--lazy-evaluation)
3. [Part 3: Decorators - The Wrapper Pattern](#part-3-decorators---the-wrapper-pattern)
4. [Part 4: Context Managers - Resource Management](#part-4-context-managers---resource-management)
5. [Part 5: Descriptors - The Hidden Power](#part-5-descriptors---the-hidden-power)
6. [Part 6: Metaclasses - The DNA of Classes](#part-6-metaclasses---the-dna-of-classes)
7. [Part 7: Advanced Metaprogramming](#part-7-advanced-metaprogramming)

---

## Part 1: Foundations - Functions as First-Class Citizens

Before diving into decorators, generators, and metaclasses, you must understand the fundamental principle that makes all of Python's "magic" possible: **functions are objects**.

### 1.1 What Does "First-Class" Mean?

In Python, functions are first-class citizens. This means they can be:

1. **Assigned to variables**
2. **Passed as arguments to other functions**
3. **Returned from other functions**
4. **Stored in data structures**

```python
# Functions are objects with attributes
def greet(name):
    """A simple greeting function."""
    return f"Hello, {name}"

# Assign to a variable
say_hello = greet
print(say_hello("World"))  # Hello, World

# Functions have attributes
print(greet.__name__)      # greet
print(greet.__doc__)       # A simple greeting function.
print(type(greet))         # <class 'function'>

# Store in data structures
operations = {
    'add': lambda x, y: x + y,
    'sub': lambda x, y: x - y,
    'mul': lambda x, y: x * y,
}
print(operations['add'](5, 3))  # 8
```

### 1.2 Higher-Order Functions

A **higher-order function** is a function that either:

- Takes one or more functions as arguments, OR
- Returns a function as its result

This concept comes directly from **lambda calculus** and is foundational to functional programming.

```python
from typing import Callable, List, TypeVar

T = TypeVar('T')
R = TypeVar('R')

# A function that takes a function as an argument
def apply_twice(func: Callable[[T], T], value: T) -> T:
    """Apply a function twice to a value."""
    return func(func(value))

def add_ten(x: int) -> int:
    return x + 10

print(apply_twice(add_ten, 5))  # 25 (5 + 10 + 10)

# A function that returns a function
def make_multiplier(factor: int) -> Callable[[int], int]:
    """Factory function that creates multiplier functions."""
    def multiplier(x: int) -> int:
        return x * factor
    return multiplier

double = make_multiplier(2)
triple = make_multiplier(3)

print(double(5))   # 10
print(triple(5))   # 15
print(double(triple(5)))  # 30
```

**The FP Connection**: Higher-order functions are the backbone of functional programming. Python's `map`, `filter`, `reduce`, and `sorted` (with `key=`) are all higher-order functions inherited from Lisp and Haskell.

### 1.3 Closures and Lexical Scoping

A **closure** is a function that "remembers" the variables from its enclosing scope, even after that scope has finished executing. This is possible because Python uses **lexical scoping** (also called static scoping).

```python
def outer_function(message: str):
    """The outer function defines a variable."""

    def inner_function():
        """The inner function 'closes over' the outer variable."""
        print(f"Message: {message}")

    return inner_function

# The outer function has finished executing, but...
my_func = outer_function("Hello from the closure!")
my_func()  # Message: Hello from the closure!

# The closure still has access to 'message'
print(my_func.__closure__)  # (<cell at 0x...: str object at 0x...>,)
print(my_func.__closure__[0].cell_contents)  # Hello from the closure!
```

**Critical Insight**: Closures are why decorators work. When a decorator wraps a function, it creates a closure that "remembers" the original function.

#### The `nonlocal` Keyword

To modify variables in an enclosing scope (not global), use `nonlocal`:

```python
def counter():
    """Create a counter using closure."""
    count = 0

    def increment():
        nonlocal count  # Without this, we'd get UnboundLocalError
        count += 1
        return count

    return increment

my_counter = counter()
print(my_counter())  # 1
print(my_counter())  # 2
print(my_counter())  # 3

# Each call to counter() creates a NEW closure
another_counter = counter()
print(another_counter())  # 1 (independent state)
```

#### Common Closure Pitfall: Late Binding

```python
# WRONG: All functions capture the SAME variable
functions = []
for i in range(3):
    functions.append(lambda: i)

print([f() for f in functions])  # [2, 2, 2] - NOT [0, 1, 2]!

# FIX: Use default argument to capture current value
functions = []
for i in range(3):
    functions.append(lambda x=i: x)  # x captures i's VALUE at each iteration

print([f() for f in functions])  # [0, 1, 2]
```

### 1.4 The LEGB Rule

Python resolves variable names using the LEGB rule:

1. **L**ocal: Variables inside the current function
2. **E**nclosing: Variables in enclosing functions (closures)
3. **G**lobal: Variables at the module level
4. **B**uilt-in: Python's built-in names (`len`, `print`, etc.)

```python
x = "global"

def outer():
    x = "enclosing"

    def inner():
        x = "local"
        print(f"Inner sees: {x}")  # local

    inner()
    print(f"Outer sees: {x}")  # enclosing

outer()
print(f"Module sees: {x}")  # global
```

---

## Part 2: Iterators, Generators & Lazy Evaluation

In fintech and large-scale data processing, memory is often your most expensive bottleneck. Moving from **Eager Evaluation** (loading everything now) to **Lazy Evaluation** (calculating only what you need, when you need it) is the hallmark of a Senior Engineer.

### 2.1 The Core Philosophy: Eager vs. Lazy

In traditional imperative programming, when you create a list, the computer allocates memory for every element immediately (**Eager**).

In **Functional Programming** (FP), we treat data as a stream. Concepts like **Lazy Evaluation** (pioneered by languages like Haskell) mean an expression is not evaluated as soon as it is bound to a variable, but when the evaluator is forced to produce a value.

**Why this matters for Fintech:**

| Aspect | Eager (List) | Lazy (Generator) |
|--------|--------------|------------------|
| **Time Complexity** | Must wait for full load | Start processing immediately |
| **Memory Complexity** | O(n) | O(1) |
| **Infinite Sequences** | Impossible | Trivial |
| **Composability** | Limited | Excellent |

```python
import sys

# Eager: Creates 10 million integers in memory
eager_list = [x for x in range(10_000_000)]
print(f"List size: {sys.getsizeof(eager_list):,} bytes")  # ~89,000,000 bytes

# Lazy: Creates a generator object (tiny)
lazy_gen = (x for x in range(10_000_000))
print(f"Generator size: {sys.getsizeof(lazy_gen)} bytes")  # ~200 bytes
```

### 2.2 The Iterator Protocol

To master lazy evaluation, you must distinguish between the **Container** and the **Pointer**.

**Iterable**: An object capable of returning its members one at a time. It implements `__iter__()` which returns an iterator.

**Iterator**: The object that does the actual work. It remembers its state (where it is in the sequence) and implements both `__iter__()` (returns self) and `__next__()`.

```python
# Demonstrating the protocol manually
my_list = [1, 2, 3]

# Get an iterator from the iterable
iterator = iter(my_list)  # Calls my_list.__iter__()

# Get values one by one
print(next(iterator))  # 1 - Calls iterator.__next__()
print(next(iterator))  # 2
print(next(iterator))  # 3
# print(next(iterator))  # StopIteration exception

# What Python does behind the scenes in a for loop:
# for x in my_list:
#     ...
# Is equivalent to:
iterator = iter(my_list)
while True:
    try:
        x = next(iterator)
        # ... loop body
    except StopIteration:
        break
```

#### Building a Custom Iterator

```python
class CountDown:
    """A custom iterator that counts down from n to 0."""

    def __init__(self, start: int):
        self.current = start

    def __iter__(self):
        """Return the iterator object (self)."""
        return self

    def __next__(self):
        """Return the next value or raise StopIteration."""
        if self.current < 0:
            raise StopIteration
        value = self.current
        self.current -= 1
        return value

# Usage
for num in CountDown(5):
    print(num)  # 5, 4, 3, 2, 1, 0

# Manual iteration
countdown = CountDown(3)
print(next(countdown))  # 3
print(next(countdown))  # 2
print(list(countdown))  # [1, 0] - consumes the rest
```

#### Separating Iterable from Iterator (Best Practice)

For reusable iterables, separate the container from the iterator:

```python
class TransactionLog:
    """An iterable container of transactions."""

    def __init__(self, transactions: list):
        self.transactions = transactions

    def __iter__(self):
        """Return a NEW iterator each time."""
        return TransactionLogIterator(self.transactions)

class TransactionLogIterator:
    """The iterator that maintains state."""

    def __init__(self, transactions: list):
        self.transactions = transactions
        self.index = 0

    def __iter__(self):
        return self

    def __next__(self):
        if self.index >= len(self.transactions):
            raise StopIteration
        value = self.transactions[self.index]
        self.index += 1
        return value

# Now the iterable can be used multiple times
log = TransactionLog(["tx1", "tx2", "tx3"])
print(list(log))  # ['tx1', 'tx2', 'tx3']
print(list(log))  # ['tx1', 'tx2', 'tx3'] - Works again!
```

### 2.3 Generators: The Lazy Powerhouse

Generators are functions that use `yield` instead of `return`. They provide a cleaner syntax for creating iterators.

When a generator function is called, it returns a **generator object** without executing the function body. The function only runs until it hits `yield`, "pauses" its state (including local variables and instruction pointer), and hands the value back to the caller.

```python
def stream_transaction_logs(file_path: str):
    """Process a massive file line by line."""
    with open(file_path, "r") as file:
        for line_num, line in enumerate(file, 1):
            # Only ONE line is in RAM at a time
            yield {
                "line_num": line_num,
                "data": line.strip().split(",")
            }

# Usage - memory efficient even for 10GB files
for transaction in stream_transaction_logs("huge_ledger.csv"):
    process(transaction)
    if transaction["line_num"] >= 1000:
        break  # Early exit - we never loaded the whole file
```

#### Generator State Machine

```python
def simple_generator():
    print("Starting...")
    yield 1
    print("Resuming after first yield...")
    yield 2
    print("Resuming after second yield...")
    yield 3
    print("Generator exhausted")

gen = simple_generator()
print(type(gen))  # <class 'generator'>

print(next(gen))  # Starting... -> 1
print(next(gen))  # Resuming after first yield... -> 2
print(next(gen))  # Resuming after second yield... -> 3
# print(next(gen))  # Generator exhausted -> StopIteration
```

### 2.4 Generator Expressions

Think of these as **Lazy List Comprehensions**:

```python
import sys

# List Comprehension (Eager) - DON'T do this for large ranges
# eager = [x**2 for x in range(10**9)]  # MemoryError!

# Generator Expression (Lazy) - Safe for any size
lazy = (x**2 for x in range(10**9))
print(sys.getsizeof(lazy))  # ~200 bytes regardless of range

# They work anywhere an iterable is expected
print(sum(x**2 for x in range(1000)))  # No intermediate list created
print(max(x for x in range(1000) if x % 7 == 0))  # 994
```

### 2.5 Advanced Generator Features

#### `yield from`: Delegating to Sub-generators

`yield from` flattens nested generators and properly handles exceptions:

```python
def flatten(nested_list):
    """Flatten a nested list structure."""
    for item in nested_list:
        if isinstance(item, list):
            yield from flatten(item)  # Delegate to recursive call
        else:
            yield item

nested = [1, [2, 3, [4, 5]], 6, [7]]
print(list(flatten(nested)))  # [1, 2, 3, 4, 5, 6, 7]

# Without yield from, you'd need:
def flatten_old(nested_list):
    for item in nested_list:
        if isinstance(item, list):
            for sub_item in flatten_old(item):  # Manual iteration
                yield sub_item
        else:
            yield item
```

#### `send()`: Two-Way Communication

Generators can receive values through `send()`:

```python
def accumulator():
    """A generator that accumulates values sent to it."""
    total = 0
    while True:
        value = yield total  # yield current total, receive new value
        if value is not None:
            total += value

acc = accumulator()
print(next(acc))       # 0 - Must call next() first to start
print(acc.send(10))    # 10
print(acc.send(20))    # 30
print(acc.send(5))     # 35

# Practical example: Running average
def running_average():
    total = 0.0
    count = 0
    average = None
    while True:
        value = yield average
        if value is not None:
            total += value
            count += 1
            average = total / count

avg = running_average()
next(avg)  # Initialize
print(avg.send(10))  # 10.0
print(avg.send(20))  # 15.0
print(avg.send(30))  # 20.0
```

#### `throw()` and `close()`: Exception Handling

```python
def resilient_generator():
    """A generator that handles exceptions gracefully."""
    try:
        while True:
            try:
                value = yield
                print(f"Received: {value}")
            except ValueError as e:
                print(f"Handled ValueError: {e}")
    finally:
        print("Generator cleanup performed")

gen = resilient_generator()
next(gen)  # Start the generator

gen.send("Hello")  # Received: Hello
gen.throw(ValueError, "Bad value!")  # Handled ValueError: Bad value!
gen.close()  # Generator cleanup performed
```

### 2.6 Async Generators (Python 3.6+)

For asynchronous iteration (I/O-bound operations):

```python
import asyncio

async def async_stream_data(urls: list[str]):
    """Asynchronously yield data from multiple URLs."""
    for url in urls:
        data = await fetch_data(url)  # Non-blocking I/O
        yield data

async def process_stream():
    async for data in async_stream_data(["url1", "url2"]):
        await process_data(data)

# Also supports async comprehensions
# async_gen = (x async for x in async_stream_data(urls))
```

### 2.7 Functional Programming Influence

Python's `map`, `filter`, and `zip` are direct descendants of Lisp and Haskell. In Python 3, these are all **lazy** (return iterators, not lists).

| Concept | FP Origin | Python Implementation |
|---------|-----------|----------------------|
| Mapping | Higher-order function applying f(x) to a stream | `map(func, iterable)` |
| Filtering | Predicate logic to discard elements | `filter(pred, iterable)` |
| Reduction | Fold/reduce a sequence to a single value | `functools.reduce(func, iterable)` |
| Infinite Sequences | Streams that never end | `itertools.count()` |
| Pipelines | Composing functions to transform data | Generator Chaining |

```python
from functools import reduce

# Map: Transform each element
numbers = [1, 2, 3, 4, 5]
squared = map(lambda x: x**2, numbers)  # Returns iterator
print(list(squared))  # [1, 4, 9, 16, 25]

# Filter: Keep elements matching predicate
evens = filter(lambda x: x % 2 == 0, numbers)  # Returns iterator
print(list(evens))  # [2, 4]

# Reduce: Combine all elements into one
total = reduce(lambda acc, x: acc + x, numbers, 0)
print(total)  # 15

# Combining them (lazy until consumed)
result = reduce(
    lambda acc, x: acc + x,
    filter(lambda x: x % 2 == 0,
           map(lambda x: x**2, range(1, 100))),
    0
)
print(result)  # Sum of squares of even numbers from 1-99
```

### 2.8 Generator Chaining (The "Fintech Pipeline")

You can "pipe" generators into each other. Data flows through the pipeline **element-by-element**, never materializing the full list in memory.

```python
def parse_line(line: str) -> dict:
    parts = line.strip().split(",")
    return {"id": parts[0], "amount": float(parts[1]), "status": parts[2]}

def is_valid(record: dict) -> bool:
    return record["amount"] > 0 and record["status"] == "COMPLETED"

def calculate_fee(record: dict) -> dict:
    record["fee"] = record["amount"] * 0.02
    return record

# The Pipeline
raw_data = (line for line in open("huge_ledger.csv"))
parsed = (parse_line(line) for line in raw_data)
valid = (record for record in parsed if is_valid(record))
with_fees = (calculate_fee(record) for record in valid)

# NO WORK HAS BEEN DONE YET!
# The first line is processed only when we do:
first_record = next(with_fees)

# Or process all lazily:
for record in with_fees:
    save_to_database(record)
```

### 2.9 Mastering `itertools`

For a Senior role, knowing `yield` isn't enough. You must master the `itertools` library—Python's **Standard Library for Functional Programming**.

#### Infinite Iterators

```python
from itertools import count, cycle, repeat

# count: Infinite counter
for i in count(10, 2):  # 10, 12, 14, 16, ...
    if i > 20:
        break
    print(i)

# cycle: Infinite cycling through an iterable
colors = cycle(['red', 'green', 'blue'])
for _, color in zip(range(7), colors):
    print(color)  # red, green, blue, red, green, blue, red

# repeat: Repeat a value (optionally n times)
for x in repeat("Hello", 3):
    print(x)  # Hello, Hello, Hello
```

#### Finite Iterators

```python
from itertools import islice, chain, takewhile, dropwhile, groupby, accumulate

# islice: Slice a generator without consuming the whole thing
gen = (x**2 for x in range(1000000))
first_five = list(islice(gen, 5))  # [0, 1, 4, 9, 16]
next_three = list(islice(gen, 3))  # [25, 36, 49] - continues from where we left

# chain: Connect multiple iterables into one stream
log1 = ["entry1", "entry2"]
log2 = ["entry3", "entry4"]
all_logs = chain(log1, log2)  # No list concatenation in memory
print(list(all_logs))  # ['entry1', 'entry2', 'entry3', 'entry4']

# chain.from_iterable: Chain from an iterable of iterables
files = ["log1.txt", "log2.txt", "log3.txt"]
all_lines = chain.from_iterable(open(f) for f in files)

# takewhile / dropwhile: Take/skip while predicate is true
data = [1, 3, 5, 7, 2, 4, 6]
print(list(takewhile(lambda x: x < 6, data)))  # [1, 3, 5]
print(list(dropwhile(lambda x: x < 6, data)))  # [7, 2, 4, 6]

# groupby: Group consecutive elements (MUST be sorted first!)
from operator import itemgetter
transactions = [
    {"type": "BUY", "amount": 100},
    {"type": "BUY", "amount": 200},
    {"type": "SELL", "amount": 150},
    {"type": "BUY", "amount": 50},
]
# Sort first!
sorted_tx = sorted(transactions, key=itemgetter("type"))
for tx_type, group in groupby(sorted_tx, key=itemgetter("type")):
    print(f"{tx_type}: {list(group)}")

# accumulate: Running totals
print(list(accumulate([1, 2, 3, 4])))  # [1, 3, 6, 10]
print(list(accumulate([1, 2, 3, 4], lambda a, b: a * b)))  # [1, 2, 6, 24]
```

#### Combinatoric Generators

```python
from itertools import product, permutations, combinations, combinations_with_replacement

# product: Cartesian product
print(list(product("AB", "12")))  # [('A','1'), ('A','2'), ('B','1'), ('B','2')]

# permutations: All orderings
print(list(permutations("ABC", 2)))  # [('A','B'), ('A','C'), ('B','A'), ...]

# combinations: Subsets without replacement
print(list(combinations("ABC", 2)))  # [('A','B'), ('A','C'), ('B','C')]

# combinations_with_replacement: Subsets with replacement
print(list(combinations_with_replacement("AB", 2)))  # [('A','A'), ('A','B'), ('B','B')]
```

### 2.10 Real-World Application: The 10GB CSV Challenge

If you were to process this in a Lambda environment (which has strict RAM limits), your strategy would look like this:

```python
import csv
from itertools import islice
from typing import Iterator, Dict, Any

def read_csv_lazy(file_path: str) -> Iterator[Dict[str, Any]]:
    """Memory-efficient CSV reader using generators."""
    with open(file_path, "r", newline="") as file:
        reader = csv.DictReader(file)
        for row in reader:
            yield row

def validate_transaction(tx: Dict[str, Any]) -> bool:
    """Business logic validation."""
    return float(tx.get("amount", 0)) > 0

def transform_transaction(tx: Dict[str, Any]) -> Dict[str, Any]:
    """Transform to domain object."""
    return {
        "id": tx["transaction_id"],
        "amount": float(tx["amount"]),
        "timestamp": tx["created_at"],
        "processed": True
    }

def batch_generator(iterable: Iterator, batch_size: int) -> Iterator[list]:
    """Yield batches of items for bulk operations."""
    iterator = iter(iterable)
    while True:
        batch = list(islice(iterator, batch_size))
        if not batch:
            break
        yield batch

# The Complete Pipeline
def process_massive_file(file_path: str, batch_size: int = 1000):
    """Process a 10GB file with O(1) memory complexity."""
    # Step 1: Lazy file reading
    raw_data = read_csv_lazy(file_path)

    # Step 2: Filter invalid records
    valid_data = (tx for tx in raw_data if validate_transaction(tx))

    # Step 3: Transform to domain objects
    transformed = (transform_transaction(tx) for tx in valid_data)

    # Step 4: Batch for bulk inserts
    batches = batch_generator(transformed, batch_size)

    # Step 5: Process batches
    total_processed = 0
    for batch in batches:
        # bulk_insert_to_dynamodb(batch)
        total_processed += len(batch)
        print(f"Processed {total_processed} records...")

    return total_processed

# Pro Tip: Pandas with chunking
def pandas_chunked_processing(file_path: str, chunksize: int = 10000):
    """Use pandas with chunking for large files."""
    import pandas as pd

    # Returns TextFileReader (an iterator), NOT a DataFrame
    chunks = pd.read_csv(file_path, chunksize=chunksize)

    for chunk_df in chunks:
        # Process each chunk (a DataFrame)
        valid = chunk_df[chunk_df['amount'] > 0]
        # ... further processing
        yield valid
```

---

## Part 3: Decorators - The Wrapper Pattern

If closures are the foundation, decorators are the first floor. A decorator is simply a **higher-order function** that takes a function and returns a modified version of it.

### 3.1 Basic Function Decorators

```python
def simple_decorator(func):
    """A decorator that wraps a function with logging."""
    def wrapper(*args, **kwargs):
        print(f"Calling {func.__name__}")
        result = func(*args, **kwargs)
        print(f"{func.__name__} returned {result}")
        return result
    return wrapper

# Using @ syntax (syntactic sugar)
@simple_decorator
def add(a, b):
    return a + b

# Equivalent to: add = simple_decorator(add)

add(3, 4)
# Output:
# Calling add
# add returned 7
```

### 3.2 The Critical Role of `functools.wraps`

Without `functools.wraps`, your decorated function loses its identity:

```python
def bad_decorator(func):
    def wrapper(*args, **kwargs):
        return func(*args, **kwargs)
    return wrapper

@bad_decorator
def my_function():
    """My docstring."""
    pass

print(my_function.__name__)  # wrapper (WRONG!)
print(my_function.__doc__)   # None (WRONG!)

# The fix:
import functools

def good_decorator(func):
    @functools.wraps(func)  # Copies metadata from func to wrapper
    def wrapper(*args, **kwargs):
        return func(*args, **kwargs)
    return wrapper

@good_decorator
def my_function():
    """My docstring."""
    pass

print(my_function.__name__)  # my_function (CORRECT!)
print(my_function.__doc__)   # My docstring. (CORRECT!)
```

### 3.3 Decorators with Arguments (Parameterized Decorators)

When you need to pass arguments to a decorator, you need **three levels of nesting**:

```python
import functools
import time

def retry(max_attempts: int = 3, delay: float = 1.0):
    """Decorator factory that creates a retry decorator."""
    def decorator(func):
        @functools.wraps(func)
        def wrapper(*args, **kwargs):
            last_exception = None
            for attempt in range(1, max_attempts + 1):
                try:
                    return func(*args, **kwargs)
                except Exception as e:
                    last_exception = e
                    print(f"Attempt {attempt} failed: {e}")
                    if attempt < max_attempts:
                        time.sleep(delay)
            raise last_exception
        return wrapper
    return decorator

@retry(max_attempts=5, delay=2.0)
def unreliable_api_call():
    """A function that might fail."""
    import random
    if random.random() < 0.7:
        raise ConnectionError("Network timeout")
    return "Success!"
```

### 3.4 Decorators for Methods (Handling `self`)

When decorating methods, remember that `self` is passed as the first argument:

```python
import functools
import time

def timed_method(func):
    """Decorator that works on both functions and methods."""
    @functools.wraps(func)
    def wrapper(*args, **kwargs):
        start = time.perf_counter()
        result = func(*args, **kwargs)
        elapsed = time.perf_counter() - start
        print(f"{func.__name__} took {elapsed:.4f}s")
        return result
    return wrapper

class Calculator:
    @timed_method
    def slow_add(self, a, b):
        time.sleep(0.1)
        return a + b

calc = Calculator()
calc.slow_add(3, 4)  # slow_add took 0.1001s
```

### 3.5 Class Decorators

Decorators can also be applied to classes:

```python
import functools
def singleton(cls):
    """Class decorator that makes a class a singleton."""
    instances = {}

    @functools.wraps(cls)
    def get_instance(*args, **kwargs):
        if cls not in instances:
            instances[cls] = cls(*args, **kwargs)
        return instances[cls]

    return get_instance

@singleton
class DatabaseConnection:
    def __init__(self, url: str):
        self.url = url
        print(f"Connecting to {url}")

# Only one instance is ever created
db1 = DatabaseConnection("postgres://localhost")  # Connecting to postgres://localhost
db2 = DatabaseConnection("postgres://localhost")  # No output - returns existing instance
print(db1 is db2)  # True
```

### 3.6 Decorator Stacking and Order

Decorators are applied **bottom-up** but execute **top-down**:

```python
import functools
def decorator_a(func):
    @functools.wraps(func)
    def wrapper(*args, **kwargs):
        print("A: before")
        result = func(*args, **kwargs)
        print("A: after")
        return result
    return wrapper

def decorator_b(func):
    @functools.wraps(func)
    def wrapper(*args, **kwargs):
        print("B: before")
        result = func(*args, **kwargs)
        print("B: after")
        return result
    return wrapper

@decorator_a
@decorator_b
def greet():
    print("Hello!")

# Equivalent to: greet = decorator_a(decorator_b(greet))

greet()
# Output:
# A: before
# B: before
# Hello!
# B: after
# A: after
```

### 3.7 Class-Based Decorators

Using a class as a decorator provides more control:

```python
import functools

class CountCalls:
    """A decorator that counts how many times a function is called."""

    def __init__(self, func):
        functools.update_wrapper(self, func)
        self.func = func
        self.call_count = 0

    def __call__(self, *args, **kwargs):
        self.call_count += 1
        print(f"Call {self.call_count} of {self.func.__name__}")
        return self.func(*args, **kwargs)

@CountCalls
def say_hello():
    print("Hello!")

say_hello()  # Call 1 of say_hello \n Hello!
say_hello()  # Call 2 of say_hello \n Hello!
print(say_hello.call_count)  # 2
```

### 3.8 Practical Decorator Patterns

#### Authentication Decorator

```python
from functools import wraps
from typing import Callable

def require_auth(permission: str = None):
    """Decorator that enforces authentication and optional permissions."""
    def decorator(func: Callable) -> Callable:
        @wraps(func)
        def wrapper(request, *args, **kwargs):
            if not request.user.is_authenticated:
                raise PermissionError("Authentication required")
            if permission and permission not in request.user.permissions:
                raise PermissionError(f"Permission '{permission}' required")
            return func(request, *args, **kwargs)
        return wrapper
    return decorator

@require_auth(permission="admin")
def delete_user(request, user_id):
    """Delete a user from the system."""
    pass
```

#### Memoization (Caching) Decorator

```python
from functools import wraps
from typing import Callable

def memoize(func: Callable) -> Callable:
    """Cache function results based on arguments."""
    cache = {}

    @wraps(func)
    def wrapper(*args, **kwargs):
        # Create a hashable key from arguments
        key = (args, tuple(sorted(kwargs.items())))
        if key not in cache:
            cache[key] = func(*args, **kwargs)
        return cache[key]

    wrapper.cache = cache  # Expose cache for inspection
    wrapper.cache_clear = lambda: cache.clear()
    return wrapper

@memoize
def fibonacci(n: int) -> int:
    if n < 2:
        return n
    return fibonacci(n - 1) + fibonacci(n - 2)

print(fibonacci(100))  # Instant! Without memoization, this would take forever
print(fibonacci.cache)  # View the cache
```

**Note**: For production, use `functools.lru_cache` which provides bounded caching:

```python
from functools import lru_cache

@lru_cache(maxsize=128)
def expensive_computation(x, y):
    return x ** y
```

---

## Part 4: Context Managers - Resource Management

A context manager ensures that "what goes up must come down." They guarantee cleanup even when exceptions occur.

### 4.1 The `with` Statement Protocol

The `with` statement calls two special methods:

```python
# When you write:
with expression as var:
    ...  # body

# Python does (simplified from PEP 343):
manager = expression
enter, exit_ = type(manager).__enter__, type(manager).__exit__   # looked up on the type
var = enter(manager)
try:
    ...  # body
except BaseException as e:
    if not exit_(manager, type(e), e, e.__traceback__):
        raise                  # __exit__ returned a falsy value → the exception propagates
else:
    exit_(manager, None, None, None)
```

`__exit__` receives the exception (or three `None`s) and can **suppress** it by returning a true value — that's how `contextlib.suppress` works.

### 4.2 Implementing Custom Context Managers

#### Class-Based Implementation

```python
class DatabaseTransaction:
    """Context manager for database transactions."""

    def __init__(self, connection):
        self.connection = connection
        self.cursor = None

    def __enter__(self):
        """Set up the resource. Return value becomes the 'as' variable."""
        print("BEGIN TRANSACTION")
        self.cursor = self.connection.cursor()
        return self.cursor

    def __exit__(self, exc_type, exc_val, exc_tb):
        """
        Clean up the resource.

        Args:
            exc_type: Exception class if an exception occurred, else None
            exc_val: Exception instance if an exception occurred, else None
            exc_tb: Traceback if an exception occurred, else None

        Returns:
            True to suppress the exception, False to propagate it
        """
        if exc_type is not None:
            print(f"ROLLBACK due to: {exc_val}")
            self.connection.rollback()
        else:
            print("COMMIT")
            self.connection.commit()

        self.cursor.close()
        return False  # Don't suppress exceptions

# Usage:
# with DatabaseTransaction(conn) as cursor:
#     cursor.execute("INSERT INTO users VALUES (?)", ("Alice",))
#     # If an exception occurs, transaction is rolled back
#     # Otherwise, it's committed
```

#### Generator-Based Implementation with `@contextmanager`

For simpler cases, use `contextlib.contextmanager`:

```python
from contextlib import contextmanager
import time

@contextmanager
def timer(label: str):
    """Context manager that times a block of code."""
    start = time.perf_counter()
    try:
        yield  # This is where the 'with' block executes
    finally:
        elapsed = time.perf_counter() - start
        print(f"{label}: {elapsed:.4f}s")

# Usage:
with timer("Database query"):
    time.sleep(0.5)
    # ... do work
# Output: Database query: 0.5001s
```

```python
from contextlib import contextmanager
@contextmanager
def temporary_directory():
    """Create and clean up a temporary directory."""
    import tempfile
    import shutil

    path = tempfile.mkdtemp()
    try:
        yield path
    finally:
        shutil.rmtree(path)

with temporary_directory() as tmpdir:
    # Use tmpdir...
    print(f"Working in {tmpdir}")
# Directory is automatically deleted
```

### 4.3 Exception Handling in Context Managers

```python
import os
from contextlib import contextmanager

@contextmanager
def suppressed_errors(*exceptions):
    """Suppress specific exceptions."""
    try:
        yield
    except exceptions as e:
        print(f"Suppressed: {e}")

with suppressed_errors(ValueError, TypeError):
    raise ValueError("This is suppressed")

print("Execution continues!")

# Using contextlib.suppress (built-in):
from contextlib import suppress

with suppress(FileNotFoundError):
    os.remove("nonexistent_file.txt")
# No exception raised
```

### 4.4 Async Context Managers

For async resources:

```python
class AsyncDatabaseConnection:
    async def __aenter__(self):
        print("Connecting asynchronously...")
        await self.connect()
        return self

    async def __aexit__(self, exc_type, exc_val, exc_tb):
        print("Disconnecting...")
        await self.disconnect()
        return False

# Usage:
async def main():
    async with AsyncDatabaseConnection() as db:
        await db.query("SELECT * FROM users")
```

Using `@asynccontextmanager`:

```python
from contextlib import asynccontextmanager

@asynccontextmanager
async def async_timer(label: str):
    import asyncio
    loop = asyncio.get_running_loop()      # inside a coroutine; get_event_loop() is the legacy spelling
    start = loop.time()
    try:
        yield
    finally:
        elapsed = loop.time() - start
        print(f"{label}: {elapsed:.4f}s")
```

### 4.5 `ExitStack`: Dynamic Context Management

When you need to manage a dynamic number of context managers:

```python
from contextlib import ExitStack

def process_files(filenames: list[str]):
    """Process multiple files, ensuring all are closed."""
    with ExitStack() as stack:
        files = [stack.enter_context(open(f)) for f in filenames]
        # All files are open here
        for f in files:
            print(f.read())
    # All files are automatically closed

# Advanced: Callbacks on exit
with ExitStack() as stack:
    stack.callback(print, "Goodbye!")  # Called on exit
    stack.callback(cleanup_function, arg1, arg2)
    # ... do work
# "Goodbye!" is printed
```

### 4.6 Reentrant vs Reusable Context Managers

**Reusable**: Can be used in multiple `with` statements, but not nested:

```python
import time
class ReusableTimer:
    def __enter__(self):
        self.start = time.time()
        return self

    def __exit__(self, *args):
        print(f"Elapsed: {time.time() - self.start}")

timer = ReusableTimer()
with timer:
    pass
with timer:  # Works fine
    pass
```

**Reentrant**: Can be used in nested `with` statements:

```python
from threading import RLock

lock = RLock()  # Reentrant lock

with lock:
    with lock:  # Same thread can acquire again
        print("Nested!")
```

---

## Part 5: Descriptors - The Hidden Power

Descriptors are the mechanism behind `@property`, `@classmethod`, `@staticmethod`, and much more. Understanding descriptors is key to understanding how Python's attribute access really works.

### 5.1 The Descriptor Protocol

A descriptor is any object that implements at least one of:

- `__get__(self, obj, objtype=None)` → Called when attribute is accessed
- `__set__(self, obj, value)` → Called when attribute is assigned
- `__delete__(self, obj)` → Called when attribute is deleted

```python
class Verbose:
    """A descriptor that logs all access."""

    def __set_name__(self, owner, name):
        """Called when descriptor is assigned to a class attribute."""
        self.name = name
        self.private_name = f"_{name}"

    def __get__(self, obj, objtype=None):
        if obj is None:
            return self  # Accessed from class, not instance
        value = getattr(obj, self.private_name, None)
        print(f"Getting {self.name}: {value}")
        return value

    def __set__(self, obj, value):
        print(f"Setting {self.name} to {value}")
        setattr(obj, self.private_name, value)

    def __delete__(self, obj):
        print(f"Deleting {self.name}")
        delattr(obj, self.private_name)

class Person:
    name = Verbose()
    age = Verbose()

p = Person()
p.name = "Alice"  # Setting name to Alice
p.age = 30        # Setting age to 30
print(p.name)     # Getting name: Alice -> Alice
del p.age         # Deleting age
```

### 5.2 Data vs Non-Data Descriptors

**Data Descriptor**: Implements both `__get__` and `__set__` (or `__delete__`)
**Non-Data Descriptor**: Implements only `__get__`

This distinction affects attribute lookup order:

1. Data descriptors
2. Instance `__dict__`
3. Non-data descriptors
4. Class `__dict__`

```python
class DataDescriptor:
    def __get__(self, obj, objtype=None):
        return "data descriptor"
    def __set__(self, obj, value):
        pass

class NonDataDescriptor:
    def __get__(self, obj, objtype=None):
        return "non-data descriptor"

class MyClass:
    data = DataDescriptor()
    non_data = NonDataDescriptor()

obj = MyClass()
obj.__dict__['data'] = "instance value"
obj.__dict__['non_data'] = "instance value"

print(obj.data)      # data descriptor (Data descriptor wins!)
print(obj.non_data)  # instance value (Instance dict wins!)
```

### 5.3 How `@property` Works

`property` is a built-in data descriptor:

```python
class PropertyImplementation:
    """Simplified implementation of the property descriptor."""

    def __init__(self, fget=None, fset=None, fdel=None, doc=None):
        self.fget = fget
        self.fset = fset
        self.fdel = fdel
        self.__doc__ = doc or (fget.__doc__ if fget else None)

    def __get__(self, obj, objtype=None):
        if obj is None:
            return self
        if self.fget is None:
            raise AttributeError("can't get attribute")
        return self.fget(obj)

    def __set__(self, obj, value):
        if self.fset is None:
            raise AttributeError("can't set attribute")
        self.fset(obj, value)

    def __delete__(self, obj):
        if self.fdel is None:
            raise AttributeError("can't delete attribute")
        self.fdel(obj)

    def getter(self, fget):
        return type(self)(fget, self.fset, self.fdel, self.__doc__)

    def setter(self, fset):
        return type(self)(self.fget, fset, self.fdel, self.__doc__)

    def deleter(self, fdel):
        return type(self)(self.fget, self.fset, fdel, self.__doc__)
```

### 5.4 Practical Descriptor Patterns

#### Type-Validated Attributes

```python
class Typed:
    """Descriptor that enforces type checking."""

    def __init__(self, expected_type):
        self.expected_type = expected_type

    def __set_name__(self, owner, name):
        self.name = name
        self.private_name = f"_{name}"

    def __get__(self, obj, objtype=None):
        if obj is None:
            return self
        return getattr(obj, self.private_name, None)

    def __set__(self, obj, value):
        if not isinstance(value, self.expected_type):
            raise TypeError(
                f"{self.name} must be {self.expected_type.__name__}, "
                f"got {type(value).__name__}"
            )
        setattr(obj, self.private_name, value)

class Integer(Typed):
    def __init__(self):
        super().__init__(int)

class String(Typed):
    def __init__(self):
        super().__init__(str)

class Person:
    name = String()
    age = Integer()

    def __init__(self, name: str, age: int):
        self.name = name
        self.age = age

p = Person("Alice", 30)  # OK
# p = Person("Alice", "thirty")  # TypeError: age must be int, got str
```

#### Lazy/Cached Property

```python
class LazyProperty:
    """Descriptor that computes a value once and caches it."""

    def __init__(self, func):
        self.func = func
        self.__doc__ = func.__doc__

    def __set_name__(self, owner, name):
        self.name = name

    def __get__(self, obj, objtype=None):
        if obj is None:
            return self
        # Compute and cache in instance __dict__
        value = self.func(obj)
        obj.__dict__[self.name] = value  # Replace descriptor with value
        return value

class DataProcessor:
    def __init__(self, data):
        self.data = data

    @LazyProperty
    def processed(self):
        """Expensive computation, only done once."""
        print("Computing...")
        return sum(x ** 2 for x in self.data)

dp = DataProcessor(range(1000000))
print(dp.processed)  # Computing... -> result
print(dp.processed)  # result (no "Computing..." - cached!)
```

**Note**: Python 3.8+ provides `functools.cached_property` for this pattern.

#### Descriptors in ORMs

This is how Django and SQLAlchemy define model fields:

```python
class Field:
    """Base descriptor for ORM-style fields."""

    def __init__(self, column_type: str, nullable: bool = True):
        self.column_type = column_type
        self.nullable = nullable

    def __set_name__(self, owner, name):
        self.name = name
        self.column_name = name  # Could be customized

        # Register this field with the model
        if not hasattr(owner, '_fields'):
            owner._fields = {}
        owner._fields[name] = self

    def __get__(self, obj, objtype=None):
        if obj is None:
            return self
        return obj.__dict__.get(self.name)

    def __set__(self, obj, value):
        if value is None and not self.nullable:
            raise ValueError(f"{self.name} cannot be null")
        obj.__dict__[self.name] = value

class CharField(Field):
    def __init__(self, max_length: int, **kwargs):
        super().__init__("VARCHAR", **kwargs)
        self.max_length = max_length

    def __set__(self, obj, value):
        if value is not None and len(value) > self.max_length:
            raise ValueError(f"{self.name} exceeds max length {self.max_length}")
        super().__set__(obj, value)

class IntegerField(Field):
    def __init__(self, **kwargs):
        super().__init__("INTEGER", **kwargs)

    def __set__(self, obj, value):
        if value is not None and not isinstance(value, int):
            raise TypeError(f"{self.name} must be an integer")
        super().__set__(obj, value)

class User:
    name = CharField(max_length=100)
    age = IntegerField(nullable=False)

user = User()
user.name = "Alice"
user.age = 30
print(User._fields)  # {'name': <CharField>, 'age': <IntegerField>}
```

---

## Part 6: Metaclasses - The DNA of Classes

This is where we stop just writing code and start **writing code that writes code**. If decorators are the "skin" of a function, metaclasses are the "DNA" of an object.

### 6.1 Understanding `type()`

In Python, **everything is an object**, including classes. If a class creates instances, what creates classes?

```python
# type() has two forms:
# 1. Get the type of an object
print(type(42))        # <class 'int'>
print(type("hello"))   # <class 'str'>

# 2. Dynamically create a new class
# type(name, bases, dict)
MyClass = type('MyClass', (object,), {'x': 10, 'greet': lambda self: "Hello"})

obj = MyClass()
print(obj.x)       # 10
print(obj.greet()) # Hello
print(type(MyClass))  # <class 'type'>
```

**Key Insight**: `type` is the metaclass of all classes by default.

```python
class Foo:
    pass

print(type(Foo))           # <class 'type'>
print(type(type))          # <class 'type'> - type is its own metaclass!
print(isinstance(Foo, type))  # True - classes are instances of type
```

### 6.2 How Classes Are Created

When Python encounters a class definition:

```python
class MyClass(BaseClass):
    attr = "value"

    def method(self):
        pass
```

It executes:

1. **Prepare namespace**: Call `metaclass.__prepare__(name, bases)` to get the namespace dict
2. **Execute class body**: Run the class body in this namespace
3. **Create class**: Call `metaclass(name, bases, namespace)`

```python
# This is roughly what Python does:
namespace = type.__prepare__('MyClass', (BaseClass,))
exec("""
attr = "value"
def method(self):
    pass
""", namespace)
MyClass = type('MyClass', (BaseClass,), namespace)
```

### 6.3 Creating a Custom Metaclass

A metaclass is a class that inherits from `type`:

```python
class MyMeta(type):
    """A custom metaclass."""

    def __new__(mcs, name, bases, namespace):
        """
        Called to create the class object.

        Args:
            mcs: The metaclass itself
            name: The name of the class being created
            bases: Tuple of base classes
            namespace: Dict of class attributes
        """
        print(f"Creating class: {name}")
        print(f"Bases: {bases}")
        print(f"Namespace: {list(namespace.keys())}")

        # Create the class
        cls = super().__new__(mcs, name, bases, namespace)
        return cls

    def __init__(cls, name, bases, namespace):
        """Called to initialize the class after creation."""
        print(f"Initializing class: {name}")
        super().__init__(name, bases, namespace)

    def __call__(cls, *args, **kwargs):
        """Called when the class is instantiated."""
        print(f"Instantiating {cls.__name__} with args={args}")
        instance = super().__call__(*args, **kwargs)
        return instance

class MyClass(metaclass=MyMeta):
    x = 10

    def __init__(self, value):
        self.value = value

# Output during class creation:
# Creating class: MyClass
# Bases: ()
# Namespace: ['__module__', '__qualname__', 'x', '__init__']
# Initializing class: MyClass

obj = MyClass(42)
# Output: Instantiating MyClass with args=(42,)
```

### 6.4 `__prepare__`: Custom Class Namespaces

The `__prepare__` method lets you provide a custom namespace for the class body:

```python
from collections import OrderedDict

class OrderedMeta(type):
    """Metaclass that preserves attribute definition order."""

    @classmethod
    def __prepare__(mcs, name, bases):
        """Return an ordered dict to track definition order."""
        return OrderedDict()

    def __new__(mcs, name, bases, namespace):
        cls = super().__new__(mcs, name, bases, dict(namespace))
        cls._fields = list(namespace.keys())
        return cls

class Record(metaclass=OrderedMeta):
    first = "Field 1"
    second = "Field 2"
    third = "Field 3"

print(Record._fields)  # ['__module__', '__qualname__', 'first', 'second', 'third']
```

**Advanced Use Case**: Automatically number Enum-like values:

```python
class AutoNumber(dict):
    """A dict that auto-assigns incrementing values."""

    def __init__(self):
        super().__init__()
        self._counter = 0

    def __getitem__(self, key):
        try:
            return super().__getitem__(key)
        except KeyError:
            if key.startswith('_'):
                raise
            value = self._counter
            self._counter += 1
            self[key] = value
            return value

class AutoEnumMeta(type):
    @classmethod
    def __prepare__(mcs, name, bases):
        return AutoNumber()

    def __new__(mcs, name, bases, namespace):
        return super().__new__(mcs, name, bases, dict(namespace))

class Color(metaclass=AutoEnumMeta):
    RED
    GREEN
    BLUE

print(Color.RED)    # 0
print(Color.GREEN)  # 1
print(Color.BLUE)   # 2
```

### 6.5 `__init_subclass__`: The Modern Alternative

Python 3.6+ introduced `__init_subclass__` as a simpler alternative to metaclasses for many use cases:

```python
class Plugin:
    """Base class that auto-registers all subclasses."""

    _registry = {}

    def __init_subclass__(cls, register_name=None, **kwargs):
        """Called when a class inherits from Plugin."""
        super().__init_subclass__(**kwargs)
        name = register_name or cls.__name__.lower()
        Plugin._registry[name] = cls
        print(f"Registered plugin: {name}")

class AudioPlugin(Plugin, register_name="audio"):
    pass

class VideoPlugin(Plugin):
    pass

print(Plugin._registry)  # {'audio': <class 'AudioPlugin'>, 'video': <class 'VideoPlugin'>}
```

**When to use `__init_subclass__` vs Metaclass**:

| Use `__init_subclass__` when | Use metaclass when |
|-----------------------------|--------------------|
| Registering subclasses | Controlling class creation itself |
| Adding class attributes | Modifying the class namespace |
| Simple validation | Complex transformations |
| Single inheritance chain | Need `__prepare__` or `__call__` |

### 6.6 Metaclass Patterns

#### Pattern 1: Strict Interface Enforcer

```python
class InterfaceMeta(type):
    """Ensure subclasses implement required methods."""

    required_methods = []

    def __new__(mcs, name, bases, namespace):
        cls = super().__new__(mcs, name, bases, namespace)

        # Skip the base class itself
        if bases:
            missing = []
            for method in mcs.required_methods:
                if not callable(getattr(cls, method, None)):
                    missing.append(method)
            if missing:
                raise TypeError(
                    f"{name} must implement: {', '.join(missing)}"
                )
        return cls

class ProcessorMeta(InterfaceMeta):
    required_methods = ['process', 'validate']

class BaseProcessor(metaclass=ProcessorMeta):
    pass

class GoodProcessor(BaseProcessor):
    def process(self): pass
    def validate(self): pass

# class BadProcessor(BaseProcessor):
#     def process(self): pass
#     # Missing validate() -> TypeError!
```

#### Pattern 2: Automatic Registration (Framework Pattern)

```python
registry = {}

class RegistryMeta(type):
    """Auto-register all classes with this metaclass."""

    def __init__(cls, name, bases, namespace):
        super().__init__(name, bases, namespace)
        # Don't register the base class
        if bases:
            registry[name.lower()] = cls

class Model(metaclass=RegistryMeta):
    pass

class User(Model):
    pass

class Product(Model):
    pass

print(registry)  # {'user': <class 'User'>, 'product': <class 'Product'>}

# Factory function using registry
def create_model(name: str, **kwargs):
    cls = registry.get(name.lower())
    if cls is None:
        raise ValueError(f"Unknown model: {name}")
    return cls(**kwargs)
```

#### Pattern 3: Singleton

```python
class SingletonMeta(type):
    """Metaclass that makes classes singletons."""

    _instances = {}

    def __call__(cls, *args, **kwargs):
        if cls not in cls._instances:
            cls._instances[cls] = super().__call__(*args, **kwargs)
        return cls._instances[cls]

class DatabaseConnection(metaclass=SingletonMeta):
    def __init__(self):
        print("Connecting to database...")
        self.connected = True

# Only one instance ever created
db1 = DatabaseConnection()  # Connecting to database...
db2 = DatabaseConnection()  # No output
print(db1 is db2)  # True
```

#### Pattern 4: Attribute Injection (Ghost Methods)

```python
class AutoGetterMeta(type):
    """Automatically generate getter methods for declared fields."""

    def __new__(mcs, name, bases, namespace):
        fields = namespace.get('_fields', [])

        for field in fields:
            # Create getter
            def make_getter(f):
                return lambda self: getattr(self, f)
            namespace[f'get_{field}'] = make_getter(field)

            # Create setter
            def make_setter(f):
                return lambda self, value: setattr(self, f, value)
            namespace[f'set_{field}'] = make_setter(field)

        return super().__new__(mcs, name, bases, namespace)

class Product(metaclass=AutoGetterMeta):
    _fields = ['price', 'stock', 'name']

    def __init__(self, name, price, stock):
        self.name = name
        self.price = price
        self.stock = stock

p = Product("Widget", 100, 10)
print(p.get_price())  # 100 - Method was generated!
print(p.get_name())   # Widget
p.set_stock(20)
print(p.get_stock())  # 20
```

#### Pattern 5: Method Naming Conventions

```python
class APIValidationMeta(type):
    """Ensure all public methods follow naming conventions."""

    def __new__(mcs, name, bases, namespace):
        for attr_name, attr_value in namespace.items():
            # Skip private/magic methods
            if attr_name.startswith('_'):
                continue

            # Check naming convention
            if callable(attr_value) and not attr_name.islower():
                raise TypeError(
                    f"Method '{attr_name}' must be lowercase (snake_case)"
                )

        return super().__new__(mcs, name, bases, namespace)

class WebScanner(metaclass=APIValidationMeta):
    def scan_network(self): pass  # OK
    def validate_input(self): pass  # OK
    # def ScanNetwork(self): pass  # TypeError on import!
```

### 6.7 Combining Decorators and Metaclasses

Automatically apply a decorator to all methods:

```python
import functools
import time

def timed(func):
    """Decorator that times function execution."""
    @functools.wraps(func)
    def wrapper(*args, **kwargs):
        start = time.perf_counter()
        result = func(*args, **kwargs)
        elapsed = time.perf_counter() - start
        print(f"[TIMER] {func.__name__}: {elapsed:.6f}s")
        return result
    return wrapper

def skip_timing(func):
    """Marker decorator to exclude from auto-timing."""
    func._skip_timer = True
    return func

class AutoTimerMeta(type):
    """Metaclass that applies timing to all methods."""

    def __new__(mcs, name, bases, namespace):
        for attr_name, attr_value in namespace.items():
            if callable(attr_value) and not attr_name.startswith('__'):
                if not getattr(attr_value, '_skip_timer', False):
                    namespace[attr_name] = timed(attr_value)

        return super().__new__(mcs, name, bases, namespace)

class HeavyProcessor(metaclass=AutoTimerMeta):
    def slow_calculation(self):
        time.sleep(0.1)
        return sum(i**2 for i in range(10000))

    def network_call(self):
        time.sleep(0.5)
        return "data"

    @skip_timing
    def internal_helper(self):
        """This won't be timed."""
        return "helper"

proc = HeavyProcessor()
proc.slow_calculation()   # [TIMER] slow_calculation: 0.100234s
proc.network_call()       # [TIMER] network_call: 0.500456s
proc.internal_helper()    # No timing output
```

### 6.8 Runtime Type Validation with Metaclasses

```python
import functools
import inspect
from typing import get_type_hints

def validate_types(func):
    """Decorator that validates type hints at runtime."""
    hints = get_type_hints(func)

    @functools.wraps(func)
    def wrapper(*args, **kwargs):
        # Get parameter names
        sig = inspect.signature(func)
        bound = sig.bind(*args, **kwargs)
        bound.apply_defaults()

        # Validate each argument
        for param_name, value in bound.arguments.items():
            if param_name in hints and param_name != 'return':
                expected_type = hints[param_name]
                if not isinstance(value, expected_type):
                    raise TypeError(
                        f"Argument '{param_name}' must be {expected_type.__name__}, "
                        f"got {type(value).__name__}"
                    )

        result = func(*args, **kwargs)

        # Validate return type
        if 'return' in hints:
            expected_return = hints['return']
            if not isinstance(result, expected_return):
                raise TypeError(
                    f"Return type must be {expected_return.__name__}, "
                    f"got {type(result).__name__}"
                )

        return result
    return wrapper

class TypeSafeMeta(type):
    """Metaclass that enables runtime type checking."""

    def __new__(mcs, name, bases, namespace):
        for attr_name, attr_value in namespace.items():
            if callable(attr_value) and not attr_name.startswith('_'):
                # Check if function has type hints
                if get_type_hints(attr_value):
                    namespace[attr_name] = validate_types(attr_value)

        return super().__new__(mcs, name, bases, namespace)

class Calculator(metaclass=TypeSafeMeta):
    def add(self, a: int, b: int) -> int:
        return a + b

    def divide(self, a: float, b: float) -> float:
        return a / b

calc = Calculator()
print(calc.add(3, 4))      # 7
# calc.add("3", 4)         # TypeError: Argument 'a' must be int, got str
# calc.add(3, 4.0)         # TypeError: Argument 'b' must be int, got float
```

---

## Part 7: Advanced Metaprogramming

Beyond metaclasses, Python offers several more powerful metaprogramming techniques.

### 7.1 `exec()` and `compile()`: Dynamic Code Execution

```python
# exec() executes code in a given namespace
namespace = {}
code = """
def greet(name):
    return f"Hello, {name}!"

class Calculator:
    def add(self, a, b):
        return a + b
"""
exec(code, namespace)

print(namespace['greet']("World"))  # Hello, World!
print(namespace['Calculator']().add(3, 4))  # 7

# compile() creates a code object for later execution
code_obj = compile(
    "x = 1 + 2",
    "<string>",  # Filename for error messages
    "exec"       # Mode: exec, eval, or single
)
exec(code_obj)
print(x)  # 3

# Using eval() for expressions
result = eval("2 ** 10")
print(result)  # 1024
```

**Security Warning**: Never use `exec()` or `eval()` with untrusted input!

### 7.2 Abstract Syntax Tree (AST) Manipulation

The `ast` module lets you parse, analyze, and modify Python code:

```python
import ast

code = """
def calculate(x, y):
    result = x + y
    return result * 2
"""

# Parse code into AST
tree = ast.parse(code)
print(ast.dump(tree, indent=2))

# Analyze the AST
class FunctionAnalyzer(ast.NodeVisitor):
    def __init__(self):
        self.functions = []
        self.variables = []

    def visit_FunctionDef(self, node):
        self.functions.append(node.name)
        self.generic_visit(node)  # Continue visiting children

    def visit_Name(self, node):
        if isinstance(node.ctx, ast.Store):
            self.variables.append(node.id)
        self.generic_visit(node)

analyzer = FunctionAnalyzer()
analyzer.visit(tree)
print(f"Functions: {analyzer.functions}")  # ['calculate']
print(f"Variables: {analyzer.variables}")  # ['result']
```

#### AST Transformation

```python
class DebugTransformer(ast.NodeTransformer):
    """Add print statements before every assignment."""

    def visit_Assign(self, node):
        # Create a print call
        target_name = node.targets[0].id if isinstance(node.targets[0], ast.Name) else "unknown"
        print_call = ast.Expr(
            value=ast.Call(
                func=ast.Name(id='print', ctx=ast.Load()),
                args=[ast.Constant(value=f"Assigning to {target_name}")],
                keywords=[]
            )
        )
        ast.fix_missing_locations(print_call)
        return [print_call, node]  # Insert print before assignment

code = """
x = 10
y = 20
z = x + y
"""

tree = ast.parse(code)
transformed = DebugTransformer().visit(tree)
ast.fix_missing_locations(transformed)

exec(compile(transformed, "<ast>", "exec"))
# Output:
# Assigning to x
# Assigning to y
# Assigning to z
```

### 7.3 Import Hooks

Customize how Python imports modules:

```python
import sys
import importlib.abc
import importlib.machinery

class UppercaseFinder(importlib.abc.MetaPathFinder):
    """Import hook that handles 'uppercase' imports."""

    def find_spec(self, fullname, path, target=None):
        if fullname.startswith('uppercase_'):
            return importlib.machinery.ModuleSpec(fullname, UppercaseLoader())
        return None

class UppercaseLoader(importlib.abc.Loader):
    def create_module(self, spec):
        return None  # Use default module creation

    def exec_module(self, module):
        # Dynamically create module with uppercase string methods
        module.shout = lambda s: s.upper() + "!"
        module.whisper = lambda s: s.lower() + "..."

# Install the import hook
sys.meta_path.insert(0, UppercaseFinder())

# Now we can import our custom module!
import uppercase_utils
print(uppercase_utils.shout("hello"))    # HELLO!
print(uppercase_utils.whisper("HELLO"))  # hello...
```

### 7.4 Frame Introspection

Access the call stack and local variables:

```python
import sys
import inspect

def get_caller_info():
    """Get information about the calling function."""
    frame = sys._getframe(1)  # 1 = caller's frame
    return {
        'function': frame.f_code.co_name,
        'filename': frame.f_code.co_filename,
        'line': frame.f_lineno,
        'locals': dict(frame.f_locals),
    }

def outer():
    x = 10
    inner()

def inner():
    y = 20
    info = get_caller_info()
    print(f"Called from {info['function']} at line {info['line']}")
    print(f"Caller's locals: {info['locals']}")

outer()

# Using inspect module (safer and more portable)
def show_stack():
    for frame_info in inspect.stack():
        print(f"  {frame_info.function} at {frame_info.lineno}")
```

### 7.5 `__getattr__` and `__getattribute__` for Dynamic Attributes

```python
class DynamicAPI:
    """Object that generates methods on-the-fly."""

    def __init__(self, base_url):
        self.base_url = base_url

    def __getattr__(self, name):
        """Called when attribute is not found normally."""
        def method(*args, **kwargs):
            return f"Calling {self.base_url}/{name} with {args}, {kwargs}"
        return method

api = DynamicAPI("https://api.example.com")
print(api.users(id=123))       # Calling https://api.example.com/users with (), {'id': 123}
print(api.products(1, 2, 3))   # Calling https://api.example.com/products with (1, 2, 3), {}
```

### 7.6 `__class_getitem__` for Generic Types

```python
from typing import TypeVar, Generic

T = TypeVar('T')

class Container:
    """A class that supports subscript syntax."""

    def __class_getitem__(cls, item):
        """Called when using Container[SomeType]."""
        print(f"Creating Container specialized for {item}")
        return type(f"Container[{item.__name__}]", (cls,), {'_item_type': item})

# Usage
IntContainer = Container[int]
print(IntContainer._item_type)  # <class 'int'>
```

### 7.7 Slots and `__slots__`

For memory optimization and attribute restriction:

```python
class Point:
    __slots__ = ('x', 'y')  # Only allow these attributes

    def __init__(self, x, y):
        self.x = x
        self.y = y

p = Point(1, 2)
print(p.x, p.y)  # 1 2
# p.z = 3  # AttributeError: 'Point' object has no attribute 'z'

# Memory comparison
import sys

class PointWithDict:
    def __init__(self, x, y):
        self.x = x
        self.y = y

p1 = Point(1, 2)
p2 = PointWithDict(1, 2)
print(f"With __slots__: {sys.getsizeof(p1)} bytes")      # ~56 bytes
print(f"With __dict__: {sys.getsizeof(p2.__dict__)} bytes extra")  # ~104 bytes
```

### 7.8 Putting It All Together: A Mini ORM

```python
"""
A complete mini ORM demonstrating metaclasses, descriptors, and more.
"""

class Field:
    """Base descriptor for ORM fields."""

    def __init__(self, column_name: str = None, primary_key: bool = False):
        self.column_name = column_name
        self.primary_key = primary_key

    def __set_name__(self, owner, name):
        self.name = name
        if self.column_name is None:
            self.column_name = name

    def __get__(self, obj, objtype=None):
        if obj is None:
            return self
        return obj.__dict__.get(self.name)

    def __set__(self, obj, value):
        obj.__dict__[self.name] = value

class IntegerField(Field):
    def __set__(self, obj, value):
        if value is not None and not isinstance(value, int):
            raise TypeError(f"{self.name} must be int")
        super().__set__(obj, value)

class StringField(Field):
    def __init__(self, max_length: int = 255, **kwargs):
        super().__init__(**kwargs)
        self.max_length = max_length

    def __set__(self, obj, value):
        if value is not None:
            if not isinstance(value, str):
                raise TypeError(f"{self.name} must be str")
            if len(value) > self.max_length:
                raise ValueError(f"{self.name} exceeds max length {self.max_length}")
        super().__set__(obj, value)

class ModelMeta(type):
    """Metaclass for ORM models."""

    _models = {}

    def __new__(mcs, name, bases, namespace):
        # Collect fields
        fields = {}
        for key, value in namespace.items():
            if isinstance(value, Field):
                fields[key] = value

        # Create the class
        cls = super().__new__(mcs, name, bases, namespace)
        cls._fields = fields
        cls._table_name = name.lower() + 's'

        # Register model
        if bases:  # Don't register base Model class
            mcs._models[name] = cls

        return cls

    @classmethod
    def get_model(mcs, name: str):
        return mcs._models.get(name)

class Model(metaclass=ModelMeta):
    """Base class for all models."""

    def __init__(self, **kwargs):
        for key, value in kwargs.items():
            if key in self._fields:
                setattr(self, key, value)
            else:
                raise AttributeError(f"Unknown field: {key}")

    def __repr__(self):
        fields = ', '.join(f"{k}={getattr(self, k)!r}" for k in self._fields)
        return f"{self.__class__.__name__}({fields})"

    def to_sql_insert(self) -> str:
        """Generate INSERT SQL statement."""
        columns = []
        values = []
        for name, field in self._fields.items():
            value = getattr(self, name)
            if value is not None:
                columns.append(field.column_name)
                values.append(repr(value))

        return f"INSERT INTO {self._table_name} ({', '.join(columns)}) VALUES ({', '.join(values)})"

# Usage
class User(Model):
    id = IntegerField(primary_key=True)
    name = StringField(max_length=100)
    email = StringField(max_length=255)

class Product(Model):
    id = IntegerField(primary_key=True)
    name = StringField(max_length=200)
    price = IntegerField()

# Create instances
user = User(id=1, name="Alice", email="alice@example.com")
product = Product(id=1, name="Widget", price=99)

print(user)  # User(id=1, name='Alice', email='alice@example.com')
print(product)  # Product(id=1, name='Widget', price=99)

print(user.to_sql_insert())
# INSERT INTO users (id, name, email) VALUES (1, 'Alice', 'alice@example.com')

print(ModelMeta._models)  # {'User': <class 'User'>, 'Product': <class 'Product'>}

# Type validation works
try:
    user.name = 12345
except TypeError as e:
    print(f"Caught: {e}")  # Caught: name must be str
```

---

## Summary: When to Use What

| Technique | Use When |
|-----------|----------|
| **Generators** | Processing large data streams with O(1) memory |
| **Decorators** | Adding behavior to functions without modifying them |
| **Context Managers** | Resource management (files, locks, transactions) |
| **Descriptors** | Custom attribute access logic, validation, lazy properties |
| **`__init_subclass__`** | Simple class registration or validation |
| **Metaclasses** | Complex class creation control, framework building |
| **AST Manipulation** | Code analysis, linting, transformation |
| **Import Hooks** | Custom module loading, DSLs |

---

## Further Reading

1. **Python Data Model**: https://docs.python.org/3/reference/datamodel.html
2. **Descriptor HowTo**: https://docs.python.org/3/howto/descriptor.html
3. **Metaclasses in Python 3**: https://realpython.com/python-metaclasses/
4. **itertools Recipes**: https://docs.python.org/3/library/itertools.html#itertools-recipes
5. **functools Module**: https://docs.python.org/3/library/functools.html
6. **contextlib Module**: https://docs.python.org/3/library/contextlib.html
7. **PEP 487 - `__init_subclass__`**: https://peps.python.org/pep-0487/
8. **PEP 3115 - Metaclasses in Python 3**: https://peps.python.org/pep-3115/

---

*This document covers Python's metaprogramming capabilities from fundamentals to advanced techniques. Mastering these concepts will give you deep insight into how frameworks like Django, SQLAlchemy, and FastAPI work under the hood.*
