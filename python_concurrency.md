# Python Concurrency: The Complete Guide

This guide builds from foundational concepts to advanced topics, giving you everything needed to master Python concurrency for senior-level interviews.

---

## Part 1: Foundations - Understanding the Basics

### 1.1 Process vs Thread (OS Level)

Before diving into Python, understand what the operating system provides:

**Process:**

- An independent program in execution with its own memory space
- Has its own Python interpreter, GIL, and memory heap
- Processes are isolated - one crash doesn't affect others
- Communication between processes requires serialization (IPC)

**Thread:**

- A lightweight unit of execution within a process
- Shares memory space with other threads in the same process
- Faster to create and switch between than processes
- Shared memory makes communication easy but introduces race conditions

```python
import os
import threading

# Process information
print(f"Process ID: {os.getpid()}")
print(f"Parent Process ID: {os.getppid()}")

# Thread information
print(f"Current Thread: {threading.current_thread().name}")
print(f"Active Threads: {threading.active_count()}")
```

### 1.2 CPU-Bound vs I/O-Bound Tasks

This distinction is **critical** for choosing the right concurrency model.

**CPU-Bound:** The bottleneck is the processor

- Mathematical computations
- Image/video processing
- Data parsing and transformation
- Cryptographic operations

**I/O-Bound:** The bottleneck is waiting for external resources

- Network requests (API calls, database queries)
- File system operations (reading/writing files)
- User input
- Hardware communication

```python
import time
import requests

# CPU-Bound: Processor is working hard
def cpu_bound_task():
    """Calculate sum of squares - pure computation"""
    return sum(i * i for i in range(10_000_000))

# I/O-Bound: Waiting for network response
def io_bound_task():
    """Fetch data from API - mostly waiting"""
    response = requests.get("https://api.github.com")
    return response.status_code
```

---

## Part 2: Concurrency vs Parallelism vs Asynchronous

These terms are often confused. Here's the precise distinction:

### 2.1 Concurrency

**Definition:** Managing multiple tasks that can make progress over overlapping time periods.

- Tasks may not execute simultaneously
- About **structure** - organizing code to handle multiple things
- Like a single chef preparing multiple dishes, switching between them

```
Timeline (Concurrent):
Task A: [===]     [===]     [===]
Task B:      [===]     [===]
         ─────────────────────────▶ time
         (Tasks interleave on ONE core)
```

### 2.2 Parallelism

**Definition:** Multiple tasks executing at the **exact same instant** on different processors.

- Requires multiple CPU cores
- About **execution** - actually doing multiple things simultaneously
- Like multiple chefs each preparing their own dish

```
Timeline (Parallel):
Core 1: [Task A===============]
Core 2: [Task B===============]
         ─────────────────────────▶ time
         (Tasks run simultaneously on MULTIPLE cores)
```

### 2.3 Asynchronous

**Definition:** A programming model where you initiate an operation and continue without waiting for it to complete.

- Not about multiple cores or threads
- About **not blocking** - doing useful work while waiting
- The operation notifies you when complete (callback, await, etc.)

```python
# Synchronous (blocking)
result = fetch_data()  # Program waits here doing nothing
process(result)

# Asynchronous (non-blocking)
future = fetch_data_async()  # Returns immediately
do_other_work()  # Program continues
result = await future  # Get result when ready
```

### 2.4 The Key Relationships

| Concept | What it answers | Python Implementation |
|---------|----------------|----------------------|
| Concurrency | Can I structure code to handle multiple tasks? | `threading`, `asyncio` |
| Parallelism | Can I execute tasks simultaneously? | `multiprocessing` |
| Asynchronous | Can I avoid blocking while waiting? | `asyncio`, callbacks |

**Important:** Concurrency is possible without parallelism. Asyncio is concurrent but single-threaded (no parallelism).

---

## Part 3: Python's Execution Model

### 3.1 How Python Runs Your Code

```
Source Code (.py)
       │
       ▼
   Compiler (CPython)
       │
       ▼
   Bytecode (.pyc)
       │
       ▼
   Python Virtual Machine (PVM)
       │
       ▼
   Machine Code (via interpreter)
```

The **Python Virtual Machine (PVM)** is a stack-based virtual machine that executes bytecode instructions one at a time.

```python
import dis

def example():
    x = 1
    y = 2
    return x + y

# See the bytecode
dis.dis(example)
# Output:
#   LOAD_CONST     1 (1)
#   STORE_FAST     0 (x)
#   LOAD_CONST     2 (2)
#   STORE_FAST     1 (y)
#   LOAD_FAST      0 (x)
#   LOAD_FAST      1 (y)
#   BINARY_ADD
#   RETURN_VALUE
```

### 3.2 Reference Counting - Why It Matters

Python uses **reference counting** for memory management:

```python
import sys

a = [1, 2, 3]
print(sys.getrefcount(a))  # 2 (a + getrefcount's reference)

b = a  # Another reference
print(sys.getrefcount(a))  # 3

del b  # Remove reference
print(sys.getrefcount(a))  # 2
```

*(Numbers from CPython ≤ 3.13. Since 3.14 the interpreter can borrow references to locals, so `getrefcount` may print one less — the +1 "for the argument" isn't guaranteed any more. Use it to see changes, not exact counts.)*

**The Problem:** Reference counting is NOT thread-safe. If two threads modify the reference count simultaneously:

```
Thread 1: read refcount (5)          Thread 2: read refcount (5)
Thread 1: increment to 6             Thread 2: increment to 6
Thread 1: write 6                    Thread 2: write 6
# Result: refcount is 6, but should be 7!
```

This is called a **race condition**, and it leads to memory corruption.

---

## Part 4: The GIL (Global Interpreter Lock) - Deep Dive

### 4.1 What is the GIL?

The GIL is a **mutex (mutual exclusion lock)** in CPython that allows only one thread to hold control of the Python interpreter at any time.

```
Without GIL:                         With GIL:
Thread 1 ──▶ [Python bytecode]      Thread 1 ──▶ [Python bytecode]
Thread 2 ──▶ [Python bytecode]      Thread 2 ──▶ [waiting...]
         (Race conditions!)                    (Safe, but serial)
```

### 4.2 Why Does the GIL Exist?

1. **Protects reference counting:** Prevents the race condition described above
2. **Simplifies CPython implementation:** No need for fine-grained locks on every object
3. **Makes C extensions easier:** Extension writers don't need to worry about thread safety
4. **Historical:** Python was created in 1991 when multi-core CPUs were rare

### 4.3 How the GIL Works Internally

```python
# Simplified GIL mechanism (conceptual)

# Every N bytecode instructions (or after I/O), Python:
# 1. Releases the GIL
# 2. Gives other threads a chance to acquire it
# 3. Re-acquires before continuing

import sys
print(sys.getswitchinterval())  # Default: 0.005 seconds (5ms)

# You can change it (rarely needed)
sys.setswitchinterval(0.001)  # 1ms
```

**The GIL Release Points:**

- Every ~5ms (configurable via `sys.setswitchinterval`)
- During I/O operations (file, network, etc.)
- When calling C extensions that explicitly release it
- When using `time.sleep()`

### 4.4 Demonstrating the GIL's Impact

```python
import threading
import time

counter = 0

def increment():
    global counter
    for _ in range(1_000_000):
        counter += 1  # NOT atomic! Read-modify-write

# Single-threaded
start = time.perf_counter()
increment()
increment()
print(f"Single-threaded: {counter} in {time.perf_counter() - start:.2f}s")

# Multi-threaded
counter = 0
t1 = threading.Thread(target=increment)
t2 = threading.Thread(target=increment)

start = time.perf_counter()
t1.start()
t2.start()
t1.join()
t2.join()

print(f"Multi-threaded: {counter} in {time.perf_counter() - start:.2f}s")
# Expected: 2,000,000
# Actual: Something less due to race conditions!
# Also: Not faster due to GIL
```

### 4.5 When is the GIL NOT a Problem?

1. **I/O-bound tasks:** GIL is released during I/O waits
2. **C extensions:** NumPy, Pandas release GIL during heavy computation
3. **Single-threaded code:** No contention
4. **Multiprocessing:** Each process has its own GIL

```python
import numpy as np
import threading
import time

def numpy_operation():
    """NumPy releases GIL during computation"""
    arr = np.random.rand(10000, 10000)
    return np.dot(arr, arr)

# This CAN benefit from threading because NumPy releases the GIL
threads = [threading.Thread(target=numpy_operation) for _ in range(4)]
start = time.perf_counter()
for t in threads:
    t.start()
for t in threads:
    t.join()
print(f"NumPy with threads: {time.perf_counter() - start:.2f}s")
```

### 4.6 The Future: Free-Threaded Python (PEP 703)

Python 3.13+ introduces an experimental **no-GIL mode**:

```bash
# Compile Python with --disable-gil
./configure --disable-gil
make

# Or use the free-threaded build
python3.13t  # 't' suffix for free-threaded
```

**Interview Point:** Know that this exists, but emphasize it's experimental and changes the performance characteristics entirely.

---

## Part 5: Threading in Python

### 5.1 Basic Threading

```python
import threading
import time

def worker(name, delay):
    print(f"{name} starting")
    time.sleep(delay)  # Simulates I/O - GIL is released
    print(f"{name} finished")

# Create threads
t1 = threading.Thread(target=worker, args=("Thread-1", 2))
t2 = threading.Thread(target=worker, args=("Thread-2", 2))

start = time.perf_counter()

# Start threads
t1.start()
t2.start()

# Wait for completion
t1.join()
t2.join()

print(f"Total time: {time.perf_counter() - start:.2f}s")
# Output: ~2 seconds (concurrent), not 4 seconds (sequential)
```

### 5.2 Thread Safety and Race Conditions

**Race Condition:** When the behavior depends on the timing/order of thread execution.

```python
import threading

# UNSAFE: Race condition
class UnsafeCounter:
    def __init__(self):
        self.count = 0

    def increment(self):
        # This is THREE operations: read, add, write
        self.count += 1

# SAFE: Using a lock
class SafeCounter:
    def __init__(self):
        self.count = 0
        self.lock = threading.Lock()

    def increment(self):
        with self.lock:  # Only one thread at a time
            self.count += 1

# Demonstration
unsafe = UnsafeCounter()
safe = SafeCounter()

def stress_test(counter, n=100000):
    for _ in range(n):
        counter.increment()

threads = [threading.Thread(target=stress_test, args=(unsafe,)) for _ in range(10)]
for t in threads:
    t.start()
for t in threads:
    t.join()
print(f"Unsafe counter: {unsafe.count} (expected 1,000,000)")

threads = [threading.Thread(target=stress_test, args=(safe,)) for _ in range(10)]
for t in threads:
    t.start()
for t in threads:
    t.join()
print(f"Safe counter: {safe.count} (expected 1,000,000)")
```

### 5.3 Synchronization Primitives

```python
import threading
import time

# 1. Lock - Basic mutual exclusion
lock = threading.Lock()
with lock:
    # Critical section
    pass

# 2. RLock - Reentrant lock (same thread can acquire multiple times)
rlock = threading.RLock()
with rlock:
    with rlock:  # Same thread can re-acquire
        pass

# 3. Semaphore - Allows N threads simultaneously
semaphore = threading.Semaphore(3)  # Max 3 concurrent
with semaphore:
    # At most 3 threads here at once
    pass

# 4. Event - Thread communication/signaling
event = threading.Event()

def waiter():
    print("Waiting for event...")
    event.wait()  # Blocks until set
    print("Event received!")

def setter():
    time.sleep(2)
    print("Setting event")
    event.set()

# 5. Condition - Complex synchronization
condition = threading.Condition()
items = []

def consumer():
    with condition:
        while not items:
            condition.wait()  # Release lock and wait
        item = items.pop()
        print(f"Consumed: {item}")

def producer():
    with condition:
        items.append("data")
        condition.notify()  # Wake up one waiter

# 6. Barrier - Wait for N threads to reach a point
barrier = threading.Barrier(3)

def synchronized_worker(id):
    print(f"Worker {id} preparing")
    time.sleep(id)
    barrier.wait()  # All threads wait here until 3 arrive
    print(f"Worker {id} proceeding")  # All proceed together
```

### 5.4 Deadlocks

**Deadlock:** Two or more threads waiting for each other indefinitely.

```python
import threading

lock_a = threading.Lock()
lock_b = threading.Lock()

def thread_1():
    with lock_a:
        print("Thread 1 acquired lock_a")
        with lock_b:  # Waits for lock_b
            print("Thread 1 acquired lock_b")

def thread_2():
    with lock_b:
        print("Thread 2 acquired lock_b")
        with lock_a:  # Waits for lock_a - DEADLOCK!
            print("Thread 2 acquired lock_a")

# Prevention: Always acquire locks in the same order
def thread_1_safe():
    with lock_a:
        with lock_b:
            pass

def thread_2_safe():
    with lock_a:  # Same order as thread_1
        with lock_b:
            pass
```

### 5.5 Thread-Local Data

```python
import threading

# Each thread gets its own copy
local_data = threading.local()

def worker(value):
    local_data.x = value  # Thread-local
    print(f"{threading.current_thread().name}: x = {local_data.x}")

t1 = threading.Thread(target=worker, args=(10,), name="Thread-1")
t2 = threading.Thread(target=worker, args=(20,), name="Thread-2")

t1.start()
t2.start()
t1.join()
t2.join()
# Each thread sees its own value of x
```

---

## Part 6: Multiprocessing in Python

### 6.1 Basic Multiprocessing

```python
import multiprocessing
import time
import os

def cpu_intensive(n):
    """CPU-bound task"""
    print(f"Process {os.getpid()} starting")
    total = sum(i * i for i in range(n))
    print(f"Process {os.getpid()} finished")
    return total

if __name__ == "__main__":  # Required on Windows/macOS
    # Create processes
    p1 = multiprocessing.Process(target=cpu_intensive, args=(10_000_000,))
    p2 = multiprocessing.Process(target=cpu_intensive, args=(10_000_000,))

    start = time.perf_counter()

    p1.start()
    p2.start()

    p1.join()
    p2.join()

    print(f"Total time: {time.perf_counter() - start:.2f}s")
    # Actually faster than sequential! True parallelism.
```

### 6.2 Process Communication

Since processes don't share memory, you need explicit communication:

```python
import multiprocessing

# 1. Queue - Thread/Process safe FIFO
def producer(queue):
    for i in range(5):
        queue.put(f"item-{i}")
    queue.put(None)  # Sentinel

def consumer(queue):
    while True:
        item = queue.get()
        if item is None:
            break
        print(f"Received: {item}")

if __name__ == "__main__":
    queue = multiprocessing.Queue()

    p1 = multiprocessing.Process(target=producer, args=(queue,))
    p2 = multiprocessing.Process(target=consumer, args=(queue,))

    p1.start()
    p2.start()

    p1.join()
    p2.join()
```

```python
# 2. Pipe - Two-way communication between two processes
import multiprocessing

def sender(conn):
    conn.send("Hello from sender!")
    conn.close()

def receiver(conn):
    msg = conn.recv()
    print(f"Received: {msg}")
    conn.close()

if __name__ == "__main__":
    parent_conn, child_conn = multiprocessing.Pipe()

    p1 = multiprocessing.Process(target=sender, args=(child_conn,))
    p2 = multiprocessing.Process(target=receiver, args=(parent_conn,))

    p1.start()
    p2.start()

    p1.join()
    p2.join()
```

```python
# 3. Shared Memory - For performance-critical cases
import multiprocessing

def increment_shared(shared_value, shared_array, lock):
    with lock:
        shared_value.value += 1
        for i in range(len(shared_array)):
            shared_array[i] += 1

if __name__ == "__main__":
    # Value: single shared value
    shared_value = multiprocessing.Value('i', 0)  # 'i' = integer

    # Array: shared array
    shared_array = multiprocessing.Array('d', [0.0, 1.0, 2.0])  # 'd' = double

    # Still need locks for thread safety!
    lock = multiprocessing.Lock()

    processes = [
        multiprocessing.Process(
            target=increment_shared,
            args=(shared_value, shared_array, lock)
        )
        for _ in range(4)
    ]

    for p in processes:
        p.start()
    for p in processes:
        p.join()

    print(f"Shared value: {shared_value.value}")
    print(f"Shared array: {list(shared_array)}")
```

### 6.3 Pickling - The Serialization Requirement

**Pickling** converts Python objects to bytes for transfer between processes.

```python
import pickle
import multiprocessing

# This works - function is defined at module level
def process_data(data):
    return data * 2

# This FAILS - lambdas can't be pickled
# broken = lambda x: x * 2

# This FAILS - local functions can't be pickled by default
def main():
    def local_func(x):
        return x * 2
    # multiprocessing.Process(target=local_func)  # PicklingError!

# Objects must be picklable
class PicklableClass:
    def __init__(self, value):
        self.value = value

    def __reduce__(self):
        # Custom pickling behavior
        return (self.__class__, (self.value,))

# Check if something is picklable
def is_picklable(obj):
    try:
        pickle.dumps(obj)
        return True
    except (pickle.PicklingError, TypeError):
        return False

print(is_picklable(process_data))  # True
print(is_picklable(lambda x: x))   # False
```

### 6.4 Process Pools

```python
import operator
import multiprocessing
import time

def process_item(x):
    time.sleep(0.1)  # Simulate work
    return x * x

if __name__ == "__main__":
    items = list(range(20))

    # Sequential
    start = time.perf_counter()
    sequential_results = [process_item(x) for x in items]
    print(f"Sequential: {time.perf_counter() - start:.2f}s")

    # Parallel with Pool
    start = time.perf_counter()
    with multiprocessing.Pool(processes=4) as pool:
        # map - applies function to all items
        parallel_results = pool.map(process_item, items)
    print(f"Parallel (map): {time.perf_counter() - start:.2f}s")

    # Pool methods:
    with multiprocessing.Pool(4) as pool:
        # map - blocks until all complete
        results = pool.map(process_item, items)

        # map_async - returns AsyncResult immediately
        async_result = pool.map_async(process_item, items)
        results = async_result.get()  # Block here to get results

        # imap - lazy iterator (memory efficient for large inputs)
        for result in pool.imap(process_item, items):
            print(result)

        # imap_unordered - results returned as completed (fastest)
        for result in pool.imap_unordered(process_item, items):
            print(result)

        # starmap - for functions with multiple arguments
        pairs = [(1, 2), (3, 4), (5, 6)]
        results = pool.starmap(operator.add, pairs)   # a module-level function: lambdas can't be pickled to workers
```

### 6.5 Start Methods

```python
import multiprocessing

# Different ways to start processes:

# 1. 'fork' (Unix default) - Fast, copies parent memory
#    Warning: Can cause issues with threads, locks, file handles

# 2. 'spawn' (Windows default, safest) - Fresh Python interpreter
#    Slower, but avoids fork-related bugs

# 3. 'forkserver' - Compromise between fork and spawn

# Set the start method (must be in main, before creating processes)
if __name__ == "__main__":
    multiprocessing.set_start_method('spawn')  # Recommended for portability

    # Or use context for local change
    ctx = multiprocessing.get_context('spawn')
    pool = ctx.Pool(4)
```

---

## Part 7: concurrent.futures - The High-Level Interface

`concurrent.futures` provides a clean, unified API for both threading and multiprocessing.

### 7.1 ThreadPoolExecutor

```python
from concurrent.futures import ThreadPoolExecutor, as_completed
import requests
import time

def fetch_url(url):
    response = requests.get(url, timeout=10)
    return url, response.status_code

urls = [
    "https://python.org",
    "https://github.com",
    "https://stackoverflow.com",
    "https://google.com",
]

# Sequential
start = time.perf_counter()
for url in urls:
    print(fetch_url(url))
print(f"Sequential: {time.perf_counter() - start:.2f}s")

# Concurrent with ThreadPoolExecutor
start = time.perf_counter()
with ThreadPoolExecutor(max_workers=4) as executor:
    # submit - returns Future immediately
    futures = [executor.submit(fetch_url, url) for url in urls]

    # Get results as they complete
    for future in as_completed(futures):
        url, status = future.result()
        print(f"{url}: {status}")

print(f"Concurrent: {time.perf_counter() - start:.2f}s")
```

### 7.2 ProcessPoolExecutor

```python
from concurrent.futures import ProcessPoolExecutor
import time

def cpu_task(n):
    return sum(i * i for i in range(n))

if __name__ == "__main__":
    numbers = [5_000_000] * 8

    # Sequential
    start = time.perf_counter()
    results = [cpu_task(n) for n in numbers]
    print(f"Sequential: {time.perf_counter() - start:.2f}s")

    # Parallel
    start = time.perf_counter()
    with ProcessPoolExecutor(max_workers=4) as executor:
        results = list(executor.map(cpu_task, numbers))
    print(f"Parallel: {time.perf_counter() - start:.2f}s")
```

### 7.3 Future Object

```python
from concurrent.futures import ThreadPoolExecutor, Future
import time

def slow_operation(x):
    time.sleep(2)
    if x < 0:
        raise ValueError("Negative not allowed")
    return x * 2

with ThreadPoolExecutor() as executor:
    future: Future = executor.submit(slow_operation, 5)

    # Check status
    print(f"Done: {future.done()}")        # False
    print(f"Running: {future.running()}")  # True
    print(f"Cancelled: {future.cancelled()}")  # False

    # Block and get result (with optional timeout)
    try:
        result = future.result(timeout=5)  # Raises TimeoutError if too slow
        print(f"Result: {result}")
    except Exception as e:
        print(f"Exception: {e}")

    # You can also add callbacks
    def callback(future):
        print(f"Callback received: {future.result()}")

    future2 = executor.submit(slow_operation, 10)
    future2.add_done_callback(callback)
```

---

## Part 8: Asyncio - Deep Dive

### 8.1 The Event Loop

The event loop is the core of asyncio - it manages and distributes tasks.

```python
import asyncio

# The event loop lifecycle
async def main():
    print("Hello")
    await asyncio.sleep(1)
    print("World")

# Modern way (Python 3.7+)
asyncio.run(main())  # Creates loop, runs, then closes

# Manual control (rarely needed)
loop = asyncio.new_event_loop()
asyncio.set_event_loop(loop)
try:
    loop.run_until_complete(main())
finally:
    loop.close()

# Get the running loop (from within async code)
async def inside_async():
    loop = asyncio.get_running_loop()
    print(f"Loop: {loop}")
```

### 8.2 Coroutines, Tasks, and Futures

```python
import asyncio

# COROUTINE: A function defined with async def
async def my_coroutine():
    return 42

# Calling it returns a coroutine OBJECT (doesn't execute!)
coro = my_coroutine()
print(type(coro))  # <class 'coroutine'>

# TASK: A scheduled coroutine (wrapped in Future)
async def main():
    # Create task - schedules coroutine for execution
    task = asyncio.create_task(my_coroutine())
    print(type(task))  # <class '_asyncio.Task'>

    # Task runs in background, get result with await
    result = await task
    print(result)

# FUTURE: Low-level awaitable representing eventual result
async def demo_future():
    loop = asyncio.get_running_loop()
    future = loop.create_future()

    # Set result from somewhere else
    future.set_result("done!")

    result = await future
    print(result)

asyncio.run(main())
```

### 8.3 Running Tasks Concurrently

```python
import asyncio
import time

async def fetch_data(id, delay):
    print(f"Fetching {id}...")
    await asyncio.sleep(delay)  # Non-blocking!
    print(f"Fetched {id}")
    return f"data-{id}"

async def main():
    start = time.perf_counter()

    # Method 1: asyncio.gather() - Run and collect all results
    results = await asyncio.gather(
        fetch_data(1, 2),
        fetch_data(2, 2),
        fetch_data(3, 2),
    )
    print(f"Results: {results}")
    print(f"Time: {time.perf_counter() - start:.2f}s")  # ~2s, not 6s!

    # Method 2: Create tasks manually
    start = time.perf_counter()
    task1 = asyncio.create_task(fetch_data(1, 2))
    task2 = asyncio.create_task(fetch_data(2, 2))

    # Tasks start running immediately after create_task
    # await just waits for them to complete
    result1 = await task1
    result2 = await task2
    print(f"Time: {time.perf_counter() - start:.2f}s")

asyncio.run(main())
```

### 8.4 Error Handling in Asyncio

```python
import asyncio

async def failing_task():
    await asyncio.sleep(1)
    raise ValueError("Something went wrong!")

async def main():
    # gather with return_exceptions=True
    results = await asyncio.gather(
        failing_task(),
        failing_task(),
        return_exceptions=True  # Don't raise, return exceptions
    )
    for r in results:
        if isinstance(r, Exception):
            print(f"Error: {r}")
        else:
            print(f"Success: {r}")

    # TaskGroup (Python 3.11+) - Better error handling
    try:
        async with asyncio.TaskGroup() as tg:
            task1 = tg.create_task(failing_task())
            task2 = tg.create_task(failing_task())
        # All tasks are awaited when exiting the context
    except* ValueError as eg:  # ExceptionGroup syntax
        print(f"Caught {len(eg.exceptions)} ValueError(s)")

asyncio.run(main())
```

### 8.5 Timeouts and Cancellation

```python
import asyncio

async def long_operation():
    await asyncio.sleep(10)
    return "completed"

async def main():
    # Timeout with wait_for
    try:
        result = await asyncio.wait_for(long_operation(), timeout=2.0)
    except asyncio.TimeoutError:
        print("Operation timed out!")

    # Timeout with timeout context manager (Python 3.11+)
    try:
        async with asyncio.timeout(2.0):
            await long_operation()
    except asyncio.TimeoutError:
        print("Operation timed out!")

    # Manual cancellation
    task = asyncio.create_task(long_operation())
    await asyncio.sleep(1)
    task.cancel()

    try:
        await task
    except asyncio.CancelledError:
        print("Task was cancelled")

asyncio.run(main())
```

### 8.6 Blocking the Event Loop - The Cardinal Sin

```python
import asyncio
import time

# WRONG: Blocks the entire event loop
async def blocking_task():
    print("Starting blocking task")
    time.sleep(3)  # BAD! Blocks everything
    print("Blocking task done")

# RIGHT: Use asyncio.sleep for delays
async def non_blocking_task():
    print("Starting non-blocking task")
    await asyncio.sleep(3)  # Good! Other tasks can run
    print("Non-blocking task done")

# If you MUST use blocking code, use run_in_executor
async def with_blocking_library():
    loop = asyncio.get_running_loop()

    # Run in thread pool (for I/O-bound blocking code)
    result = await loop.run_in_executor(
        None,  # Default ThreadPoolExecutor
        time.sleep,  # Blocking function
        3  # Arguments
    )

    # Or with ProcessPoolExecutor for CPU-bound
    from concurrent.futures import ProcessPoolExecutor
    with ProcessPoolExecutor() as pool:
        result = await loop.run_in_executor(pool, cpu_heavy_function, arg)

asyncio.run(with_blocking_library())
```

### 8.7 Async Generators and Context Managers

```python
import asyncio

# Async Generator
async def async_counter(n):
    for i in range(n):
        await asyncio.sleep(0.1)
        yield i

async def use_async_gen():
    async for num in async_counter(5):
        print(num)

# Async Context Manager
class AsyncResource:
    async def __aenter__(self):
        print("Acquiring resource...")
        await asyncio.sleep(1)
        return self

    async def __aexit__(self, exc_type, exc_val, exc_tb):
        print("Releasing resource...")
        await asyncio.sleep(1)
        return False  # Don't suppress exceptions

async def use_async_context():
    async with AsyncResource() as resource:
        print("Using resource")

# Using contextlib
from contextlib import asynccontextmanager

@asynccontextmanager
async def managed_resource():
    print("Setup")
    await asyncio.sleep(0.5)
    try:
        yield "resource"
    finally:
        print("Cleanup")
        await asyncio.sleep(0.5)

async def main():
    await use_async_gen()
    await use_async_context()

    async with managed_resource() as r:
        print(f"Got: {r}")

asyncio.run(main())
```

### 8.8 Asyncio Synchronization Primitives

```python
import asyncio

# Lock - Same as threading, but async
async def with_lock():
    lock = asyncio.Lock()

    async with lock:
        await asyncio.sleep(1)
        # Critical section

# Semaphore - Limit concurrent access
async def limited_fetch(semaphore, url):
    async with semaphore:
        # Only N tasks can be here at once
        await asyncio.sleep(1)
        return url

async def main():
    semaphore = asyncio.Semaphore(5)  # Max 5 concurrent

    urls = [f"url-{i}" for i in range(20)]
    tasks = [limited_fetch(semaphore, url) for url in urls]
    results = await asyncio.gather(*tasks)

# Event - Signaling between tasks
async def waiter(event):
    print("Waiting for event...")
    await event.wait()
    print("Event received!")

async def setter(event):
    await asyncio.sleep(2)
    event.set()

async def event_demo():
    event = asyncio.Event()
    await asyncio.gather(waiter(event), setter(event))

# Queue - Async producer/consumer
async def producer(queue):
    for i in range(5):
        await queue.put(i)
        print(f"Produced: {i}")
    await queue.put(None)  # Sentinel

async def consumer(queue):
    while True:
        item = await queue.get()
        if item is None:
            break
        print(f"Consumed: {item}")
        queue.task_done()

async def queue_demo():
    queue = asyncio.Queue(maxsize=2)  # Bounded queue
    await asyncio.gather(producer(queue), consumer(queue))

asyncio.run(queue_demo())
```

---

## Part 9: Choosing the Right Model - Decision Framework

```
                    Is your task...
                          │
           ┌──────────────┴──────────────┐
           │                             │
      CPU-bound?                    I/O-bound?
           │                             │
           ▼                             │
  multiprocessing            ┌───────────┴───────────┐
  or ProcessPool             │                       │
                      Need thousands          Few concurrent
                      of connections?         operations?
                             │                       │
                             ▼                       ▼
                         asyncio               threading
                                           or ThreadPool
```

### Quick Reference Table

| Scenario | Best Choice | Why |
|----------|-------------|-----|
| HTTP API with 10 concurrent requests | `threading` / `ThreadPoolExecutor` | Simple, low overhead |
| HTTP API with 10,000 concurrent requests | `asyncio` with `aiohttp` | Minimal memory per connection |
| Image processing on multiple files | `multiprocessing` / `ProcessPoolExecutor` | True parallelism for CPU work |
| Web scraping thousands of pages | `asyncio` with `aiohttp` | High concurrency I/O |
| Processing a large CSV file | `multiprocessing` | CPU-bound data transformation |
| Database queries (moderate load) | `threading` | I/O-bound, simple model |
| Real-time chat server | `asyncio` | Many persistent connections |
| Machine learning training | `multiprocessing` + NumPy | CPU-bound + NumPy releases GIL |

---

## Part 10: Common Interview Questions and Answers

### Q1: "Does Python support multi-threading?"

**Answer:** Yes, Python fully supports multi-threading via the `threading` module. However, due to the GIL, threads cannot execute Python bytecode in parallel on multiple cores. Threading is still effective for I/O-bound tasks because the GIL is released during I/O operations.

### Q2: "How would you parallelize a CPU-intensive calculation?"

**Answer:** Use `multiprocessing` or `ProcessPoolExecutor`. Each process has its own GIL and Python interpreter, allowing true parallel execution across CPU cores.

```python
from concurrent.futures import ProcessPoolExecutor

def compute(n):
    return sum(i**2 for i in range(n))

with ProcessPoolExecutor() as executor:
    results = list(executor.map(compute, [10**6] * 4))
```

### Q3: "Explain the difference between `threading` and `asyncio`."

**Answer:**

- **Threading:** Pre-emptive multitasking. The OS can interrupt threads at any time. Requires locks for shared state. Each thread has stack memory overhead (~1MB).
- **Asyncio:** Cooperative multitasking. Tasks voluntarily yield control with `await`. Single-threaded, so no locks needed for single-threaded async code. Very low memory overhead per task.

### Q4: "What happens if you call a blocking function inside an async function?"

**Answer:** The entire event loop freezes until the blocking call completes. No other tasks can run. Solution: Use `loop.run_in_executor()` to run blocking code in a thread pool.

### Q5: "How do you share data between processes?"

**Answer:**

1. **Queue/Pipe:** Message passing (data is pickled)
2. **Value/Array:** Shared memory for simple types
3. **Manager:** Shared Python objects (slower, uses proxy)
4. **Memory-mapped files:** For large data

### Q6: "What's the difference between `async def` and `def`?"

**Answer:**

- `def` creates a regular function that runs to completion when called
- `async def` creates a coroutine function that returns a coroutine object when called. The coroutine doesn't execute until awaited or scheduled with the event loop.

### Q7: "Can you have a deadlock in asyncio?"

**Answer:** Yes, but differently than threading. In asyncio, a "deadlock" is typically:

- A task waiting for another task that's waiting for the first
- A task that never yields (infinite loop without await)
- Circular awaits

```python
# Asyncio "deadlock" - neither task can proceed
async def task_a(lock_a, lock_b):
    async with lock_a:
        await asyncio.sleep(0.1)
        async with lock_b:  # Waits for task_b
            pass

async def task_b(lock_a, lock_b):
    async with lock_b:
        await asyncio.sleep(0.1)
        async with lock_a:  # Waits for task_a
            pass
```

---

## Part 11: Advanced Topics

### 11.1 Mixing Asyncio with Threading/Multiprocessing

```python
import asyncio
from concurrent.futures import ThreadPoolExecutor, ProcessPoolExecutor

def blocking_io():
    import requests
    return requests.get("https://python.org").status_code

def cpu_bound(n):
    return sum(i**2 for i in range(n))

async def main():
    loop = asyncio.get_running_loop()

    # Run blocking I/O in thread pool
    with ThreadPoolExecutor() as pool:
        result = await loop.run_in_executor(pool, blocking_io)
        print(f"I/O result: {result}")

    # Run CPU-bound in process pool
    with ProcessPoolExecutor() as pool:
        result = await loop.run_in_executor(pool, cpu_bound, 10**7)
        print(f"CPU result: {result}")

asyncio.run(main())
```

### 11.2 asyncio.to_thread (Python 3.9+)

```python
import asyncio
import time

def blocking_function():
    time.sleep(2)
    return "done"

async def main():
    # Simpler than run_in_executor for simple cases
    result = await asyncio.to_thread(blocking_function)
    print(result)

asyncio.run(main())
```

### 11.3 Debug Mode

```python
import asyncio

# Enable debug mode to catch common mistakes
asyncio.run(main(), debug=True)

# Or via environment variable
# PYTHONASYNCIODEBUG=1 python script.py

# Debug mode catches:
# - Coroutines that were never awaited
# - Callbacks taking too long (>100ms)
# - Resource leaks
```

### 11.4 Testing Async Code

```python
import asyncio
import pytest

# With pytest-asyncio
@pytest.mark.asyncio
async def test_async_function():
    result = await some_async_function()
    assert result == expected

# Manual approach
def test_async_manual():
    async def test_coro():
        result = await some_async_function()
        assert result == expected

    asyncio.run(test_coro())
```

---

## Summary Cheat Sheet

```
┌─────────────────────────────────────────────────────────────────────────┐
│                    PYTHON CONCURRENCY CHEAT SHEET                       │
├─────────────────────────────────────────────────────────────────────────┤
│                                                                         │
│  GIL: Only one thread executes Python bytecode at a time               │
│       Released during: I/O, C extensions, time.sleep()                 │
│                                                                         │
├─────────────────────────────────────────────────────────────────────────┤
│                                                                         │
│  THREADING                    │  MULTIPROCESSING                        │
│  ─────────────────────────    │  ────────────────────────────           │
│  ✓ I/O-bound tasks            │  ✓ CPU-bound tasks                      │
│  ✓ Shared memory              │  ✓ True parallelism                     │
│  ✓ Low overhead               │  ✗ High memory overhead                 │
│  ✗ GIL limits CPU             │  ✗ Requires pickling                    │
│                               │                                         │
├─────────────────────────────────────────────────────────────────────────┤
│                                                                         │
│  ASYNCIO                                                                │
│  ─────────────────────────                                              │
│  ✓ High-concurrency I/O (10K+ connections)                             │
│  ✓ Very low memory overhead                                            │
│  ✓ No race conditions (single thread)                                  │
│  ✗ Must use async libraries                                            │
│  ✗ Blocking calls freeze everything                                    │
│                                                                         │
├─────────────────────────────────────────────────────────────────────────┤
│                                                                         │
│  KEY PATTERNS:                                                          │
│  • ThreadPoolExecutor: executor.submit() / executor.map()              │
│  • ProcessPoolExecutor: Same API, different backend                    │
│  • asyncio.gather(): Run multiple coroutines concurrently              │
│  • asyncio.create_task(): Schedule coroutine as background task        │
│  • loop.run_in_executor(): Run blocking code in async context          │
│                                                                         │
└─────────────────────────────────────────────────────────────────────────┘
```
