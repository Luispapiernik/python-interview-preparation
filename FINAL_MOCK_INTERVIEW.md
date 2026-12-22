# Day 28 — Full Mock Interview

> A simulated EPAM senior technical interview, structured to mirror the one you already had — same section order, same emphasis, with **extra weight on every area you scored below 3/4**.
>
> **How to run this:** timed, out loud, in English, recorded. Ideally with another person reading the questions. If alone, record yourself answering before checking anything. **Do not read ahead, and don't open an answer before you have spoken yours.**
>
> **Score sheet is at the end.**

**Time.** The section times add up to 2 hours 30 minutes without Section 5b, and almost 3 hours with it. Two sittings work well: Sections 1–3, then the rest. The time of a section is a limit, not a promise that all questions fit. Ask the ones marked ⚠️ first, then the others in order, about 90 seconds each. Mark what you didn't reach and begin with it next time. In Section 4, the design (question 45) takes 20 minutes; add ten minutes if you want to ask the other questions too.

**What you need.** A recorder, paper, an empty editor without autocompletion for question 13, and two items to hand over: question B2 in `exams/EXAM_week1.md` (a query plan, for question 25) and question A3 in `exams/EXAM_week3.md` (a Dockerfile, for question 47).

**The answers.** After each section there is one collapsed block per question, with four parts:

- **Model answer:** what a strong candidate says, in 60–90 seconds. Learn the structure, not the words. A blank, `____`, is a fact that only you know. Sentences about your work come from your CV and this program: delete everything that isn't true for you.
- **Marks:** what an answer worth 2, 3 or 4 contains. 1 means that the core was missing or wrong.
- **Follow-ups:** the next questions, each with a short answer.
- **Read again:** the section that explains it.

**With a partner:** they read the question, wait, ask one follow-up, and note a mark and one sentence. They interrupt at three minutes. They open the answers only after the section.

---

## Section 1 — Warm-up and background (10 min)

1. Walk me through your background. *(Target: 2 minutes. Not a chronological CV recital — a narrative that lands on why you're a fit for senior backend work.)*
2. Tell me about the most technically interesting system you've built.
3. What are you looking for in your next role?

### Answers to Section 1

Open each one only after you have answered aloud.

<details markdown="1">
<summary><strong>1. Your background, in two minutes</strong></summary>

**Model answer.** "I'm a senior backend engineer working in Python. At the moment I'm at Bold, where I work on payment processing for POS terminals on AWS: authorizations, voids and reversals, plus the on-call rotation. Before that I built middleware at Headcount365 that connected HR and finance systems of different vendors. The hard part there was that vendors time out and repeat, so idempotency and reconciliation were the real work. Earlier, at Team International, I refactored and profiled Python code and mentored junior developers, and at Guane I built FastAPI services with Celery and RabbitMQ. I studied physics, and outside work I build things to understand them, like a cellular-automata framework and an interpreter in C++. I'm looking for a role where ____ *(payments, reliability, design)* is central, and ____ *(one specific fact about this company)* is why I'm here."

The facts come from your CV; check that every opinion is really yours. Three steps: now, before, why here.

**Marks.**

- **2:** a list of jobs in order, or longer than three minutes.
- **3:** under two minutes, a clear line, ends with this role.
- **4:** also plants two topics you *want* to be asked about, such as idempotency and the refactoring.

**Follow-ups.**

- *"What was the most difficult part at Headcount365?"* One vendor quirk and how you handled it: ____.
- *"Why so many different roles?"* Name the thread: each step had more responsibility for correctness.

**Read again:** `week4_architecture/05_leadership_star.md` §4.2

</details>

<details markdown="1">
<summary><strong>2. The most interesting system you've built</strong></summary>

**Model answer.** *Work version.* "The payment path for POS terminals at Bold. A terminal sends a message over MQTT, a rule passes it to a Lambda function, and the payment moves through its states. What makes it interesting is the unknown outcome: when an answer is lost, I don't know whether the card was charged. So repeated messages must be harmless, and an unclear authorization must be reversed until that's confirmed. My part was ____."

*Project version, if work is confidential.* "PyCellsLib, a framework for cellular automata. I split the definition into four abstract classes and one coordinator that only knows those interfaces. The finished automata are in a separate repository. The hardest bug source was that all cells must change at the same moment, so I use two buffers that swap roles."

**Marks.**

- **2:** describes features or a list of services.
- **3:** one hard problem, your own decision, and its price.
- **4:** explains the problem so that somebody outside the field understands it, and says what you'd change today.

**Follow-ups.**

- *"What would you do differently?"* For the project: whole-array operations instead of a Python loop per cell. For work: ____.
- *"What exactly was your part?"* One sentence with "I", one with "the team".

**Read again:** `career/02_knowledge_ownership.md` §2, `projects/02_pycellslib.md` §8

</details>

<details markdown="1">
<summary><strong>3. What you're looking for</strong></summary>

**Model answer.** "Three things. A domain where correctness matters, because that's the work I enjoy: payments or something with the same kind of consequences. A team that reviews designs and writes decisions down. And room to own a part of the system from design to operation. From your ad, ____ sounds like that. What does ownership look like in this team?" Replace the three with your true ones.

**Marks.**

- **2:** "a new challenge", or salary first.
- **3:** concrete, and connected to this job.
- **4:** ends with a question that starts a real conversation.

**Follow-ups.**

- *"Would you also do other work, for example frontend?"* Say what you'd accept and what you wouldn't. An honest limit is better than a surprise in month two.
- *"Where are you in three years?"* Describe the work, not the title: owning a critical part, designs others build on, colleagues who grew.

**Read again:** `week4_architecture/05_leadership_star.md` §4.3

</details>

---

## Section 2 — Python Core (25 min)

4. Explain the GIL — what it is, why it exists, what it means practically. ⚠️
5. Name three circumstances under which the GIL is released.
6. Does the GIL make `counter += 1` thread-safe? Justify at the bytecode level.
7. Threads, processes, asyncio — how do you choose? Give a scenario for each.
8. What changed in Python 3.13, 3.14 and 3.15 regarding the GIL and multiprocessing defaults?
9. What's the difference between a coroutine, a task, and a future?
10. **When would you create two event loops?** ⚠️
11. `gather` vs `TaskGroup` — what happens to siblings when one fails?
12. You have a CPU-bound function in a coroutine. Where does it go and why isn't a thread pool the answer?
13. Write a `@retry` decorator with exponential backoff. *(Live, 10 min, narrate.)*
14. What does `functools.wraps` preserve and what breaks without it?
15. Given `class D(B, C)` where both inherit `A` — what's the MRO? Show the C3 merge. Why is `A.__init__` called once?
16. Why does Python need both reference counting and a cycle collector?
17. How would you debug a memory leak in a long-running service?

### Answers to Section 2

Open each one only after you have answered aloud.

<details markdown="1">
<summary><strong>4. The GIL</strong></summary>

**Model answer.** "The GIL is a lock in CPython that lets only one thread execute Python bytecode at a time, also on a machine with many cores. It exists because CPython manages memory by reference counting, and changing a count isn't atomic: two threads could lose an update, and then an object is freed too early or never. One lock per object was tried and made single-threaded code much slower. In practice, threads don't speed up computation in Python, but they help with I/O, because the lock is released while a thread waits. So: threads or asyncio for waiting, processes for computing. Since 3.14 there's an officially supported build without the GIL, but it isn't the default. In my fractal renderer, four threads took as long as one, and processes only helped after I sent the work in larger pieces."

⚠️ Use the last sentence only after you've repeated the measurement yourself (`projects/PROJECT_QA_BANK.md` §H.2).

**Marks.**

- **2:** "only one thread runs at a time", without the reason.
- **3:** what, why, consequence, in that order and in about a minute.
- **4:** the free-threaded build and its price, and an own example with a number that you measured yourself.

**Follow-ups.**

- *"Do other Python implementations have it?"* It's a property of CPython, not of the language. Jython, for example, has none.
- *"Why not simply remove it?"* Single-threaded code gets a little slower, and C extensions rely on it. That's why it's a separate build.

**Read again:** `week2_python/01_gil_threading_multiprocessing.md` §2

</details>

<details markdown="1">
<summary><strong>5. Three cases in which the GIL is released</strong></summary>

**Model answer.** "First, around blocking I/O: before a thread waits for a socket, a file or `time.sleep`, CPython releases the lock and takes it back afterwards. Second, inside C extensions that choose to, such as NumPy on large arrays, `zlib` or `hashlib` with large inputs. Third, on request: if another thread has waited five milliseconds, it sets a flag, and the running thread gives the lock up at the next safe point."

**Marks.**

- **2:** only I/O.
- **3:** all three.
- **4:** explains where the safe points are: loop jumps, function starts and calls.

**Follow-ups.**

- *"Can you change the five milliseconds?"* Yes, `sys.setswitchinterval`. It rarely helps, because the total work stays the same.
- *"Does `requests.get` in ten threads run in parallel?"* The waiting does. Building the result objects doesn't.

**Read again:** `week2_python/01_gil_threading_multiprocessing.md` §2.4–2.5

</details>

<details markdown="1">
<summary><strong>6. Is counter += 1 thread-safe?</strong></summary>

**Model answer.** "No. It's four steps in bytecode: load the value, load 1, add, store. If another thread runs between load and store, both write the same number and one update is lost. The confusing part is that a simple test usually gives the right result on current CPython, because the interpreter only switches threads at loop jumps, function starts and calls, and none of those lies between the two steps. That's an accident of the implementation. Put a function call in between, or use the free-threaded build, and you lose updates. I'd use a `Lock`, or better no shared state: a queue."

**Marks.**

- **2:** "No, because of race conditions."
- **3:** names load, add, store and shows where the switch happens.
- **4:** knows why the usual demonstration passes, and says that a passing test proves nothing.

**Follow-ups.**

- *"How do you look at the bytecode?"* `import dis; dis.dis(function)`.
- *"The same problem in a database?"* The lost update: read, compute, write in the application. The repair is an atomic `UPDATE … SET n = n + 1` or `SELECT … FOR UPDATE`.

**Read again:** `week2_python/01_gil_threading_multiprocessing.md` §5

</details>

<details markdown="1">
<summary><strong>7. Threads, processes or asyncio?</strong></summary>

**Model answer.** "I ask first what the program waits for. If it computes, processes: a pricing rule in pure Python over ten million rows, on eight cores. If it waits and the library is synchronous, a thread pool: 50 calls with `boto3`. If it waits for thousands of things at once and the libraries are async, asyncio: a gateway with 10,000 open WebSockets. The costs: processes need memory and must pickle everything they exchange. Threads need locks around shared data. In asyncio one blocking call stops everything. And often the best answer is outside the program: a queue and more workers."

**Marks.**

- **2:** definitions without examples.
- **3:** one scenario for each, with the reason.
- **4:** adds the cost of each and the mixed case: async server, process pool for the heavy part.

**Follow-ups.**

- *"10,000 threads instead of asyncio?"* Each thread has its own stack and the system must schedule them all. A few hundred are fine.
- *"Can asyncio use several cores?"* One loop uses one. Run several processes with one loop each.

**Read again:** `week2_python/01_gil_threading_multiprocessing.md` §3.4

</details>

<details markdown="1">
<summary><strong>8. Changes in 3.13, 3.14 and 3.15</strong></summary>

**Model answer.** "3.13 brought the free-threaded build as an experiment. In 3.14 it became officially supported, still as a separate build. In 3.15 it's still opt-in, and extensions get a stable binary interface for it. 3.14 also put subinterpreters into the standard library: several interpreters in one process, each with its own GIL. And 3.14 changed the default way to start processes on Linux from `fork` to `forkserver`. `fork` copies the memory but only one thread, so a lock that another thread held stays locked in the child for ever. The change can break code that relied on global variables being inherited."

**Marks.**

- **2:** "the GIL was removed."
- **3:** the three versions right, and the start method.
- **4:** explains why `fork` with threads is dangerous and what breaks after the change.

**Follow-ups.**

- *"Would you use the free-threaded build in production today?"* Only for a CPU-heavy service whose extensions support it, after measuring. For a normal web service the gain is small.
- *"What do macOS and Windows use?"* `spawn`, a completely new interpreter, as before.

**Read again:** `week2_python/01_gil_threading_multiprocessing.md` §3.5, §6.4

</details>

<details markdown="1">
<summary><strong>9. Coroutine, task, future</strong></summary>

**Model answer.** "Calling an `async def` function gives me a **coroutine**: an object that can run, and nothing has run yet. A **future** is a place for a result that comes later. A **task** is a future that drives a coroutine: `create_task` hands it to the event loop, and it runs concurrently with the rest. If I only `await` a coroutine, it runs inside my current task, one after the other. The practical trap: `create_task` without keeping a reference. The loop holds only a weak one, so the task can disappear in the middle."

**Marks.**

- **2:** mixes up coroutine and task.
- **3:** all three, and the difference between `await` and `create_task`.
- **4:** the weak reference, or the lost exception of a task that nobody awaits.

**Follow-ups.**

- *"What happens if you forget `await`?"* Nothing runs, and Python warns "coroutine … was never awaited".
- *"Who fulfils a future?"* Usually the loop, when a socket is ready or a timer fires. In normal code I rarely create one myself.

**Read again:** `week2_python/02_asyncio.md` §2

</details>

<details markdown="1">
<summary><strong>10. When would you create two event loops?</strong></summary>

**Model answer.** "In a normal application, never: one loop per thread is the design. A second loop in the *same* thread can't run anyway; asyncio raises a `RuntimeError`. The legitimate cases have a second thread or process. The most common one is a bridge: synchronous code, such as a Celery task, needs an async client. Then a loop runs in a background thread and I send coroutines to it with `asyncio.run_coroutine_threadsafe`. Others are an async part inside a GUI or threaded program, and one loop per process to use several cores. If somebody wants a second loop because `asyncio.run` fails inside running code, the border between sync and async is in the wrong place."

**Marks.**

- **2:** "never", or "for more speed".
- **3:** one per thread, plus one valid case.
- **4:** names the consequence that locks and connection pools belong to the loop they were made for.

**Follow-ups.**

- *"What about `nest_asyncio`?"* It patches the loop so that calls can be nested. It hides the design problem, so I'd avoid it outside notebooks.
- *"How do you call sync code from async?"* `asyncio.to_thread` for blocking calls, a process pool for computing.

**Read again:** `week2_python/02_asyncio.md` §3

</details>

<details markdown="1">
<summary><strong>11. gather or TaskGroup?</strong></summary>

**Model answer.** "With `TaskGroup`, when one task fails, the others are cancelled, the block waits until they've cleaned up, and I get an `ExceptionGroup` with all errors. With `gather`, the first exception is raised to me, but the siblings keep running in the background, and nobody looks at them any more. So `TaskGroup` is my default since 3.11. I use `gather(..., return_exceptions=True)` when I want every result, failures included, for example when I ask five price services and three answers are enough."

**Marks.**

- **2:** "TaskGroup is newer."
- **3:** cancelled against still running.
- **4:** when `return_exceptions=True` is right, and that `except*` handles the group.

**Follow-ups.**

- *"Can a task refuse the cancellation?"* It can catch `CancelledError`, and that's a bug unless it raises it again: timeouts and shutdown depend on it.
- *"How do you limit the number at the same time?"* An `asyncio.Semaphore`, or a fixed number of workers that read from a queue.

**Read again:** `week2_python/02_asyncio.md` §2.3

</details>

<details markdown="1">
<summary><strong>12. A CPU-bound function inside a coroutine</strong></summary>

**Model answer.** "It must leave the event loop, because while it computes, no other request moves. A thread pool isn't the answer for pure Python code: the thread needs the GIL to compute, so it competes with the loop, and the total work isn't faster. So `loop.run_in_executor` with a `ProcessPoolExecutor`: another process, another GIL. If it takes more than about a second, I'd send it to a job queue, answer 202, and let the client ask for the result. One exception: if the work is inside a C library that releases the GIL, such as NumPy or a hash of a large file, a thread is fine."

**Marks.**

- **2:** "`asyncio.to_thread`", without the GIL.
- **3:** process pool, and why threads don't help.
- **4:** the exception for C code, the cost of pickling, and the job queue for long work.

**Follow-ups.**

- *"What's the cost of the process pool?"* Arguments and results are pickled and copied. For small functions that costs more than the work.
- *"How do you notice it in production?"* Export the event-loop lag as a metric; asyncio's debug mode logs slow steps.

**Read again:** `week2_python/02_asyncio.md` §4

</details>

<details markdown="1">
<summary><strong>13. Write @retry with exponential backoff</strong></summary>

**Model answer.** Say the plan first: "Three levels: settings, the function, the call. I retry only the exceptions I'm told to, wait longer each time with a random part, and let the last error through."

```python
import functools
import random
import time
from collections.abc import Callable


def retry[**P, R](
    times: int,
    delay: float,
    exceptions: tuple[type[Exception], ...],
    max_delay: float = 30.0,
) -> Callable[[Callable[P, R]], Callable[P, R]]:
    if times < 1:
        raise ValueError("times must be at least 1")

    def decorator(func: Callable[P, R]) -> Callable[P, R]:
        @functools.wraps(func)
        def wrapper(*args: P.args, **kwargs: P.kwargs) -> R:
            for attempt in range(times):
                try:
                    return func(*args, **kwargs)
                except exceptions:
                    if attempt == times - 1:
                        raise                          # the last failure reaches the caller
                    limit = min(max_delay, delay * 2**attempt)
                    time.sleep(random.uniform(0, limit))
            raise AssertionError("unreachable")        # for the type checker

        return wrapper

    return decorator


calls = 0


@retry(times=3, delay=0.01, exceptions=(ConnectionError,))
def flaky() -> str:
    global calls
    calls += 1
    if calls < 3:
        raise ConnectionError("try again")
    return f"ok after {calls} calls"


print(flaky())
```

```text
ok after 3 calls
```

`def retry[**P, R]` is the short generic syntax of Python 3.12: `P` stands for all parameters of the wrapped function and `R` for its result, so a type checker still knows the signature. In the interview, `Callable[..., Any]` is good enough.

Then test it aloud: success at the third attempt; an exception of another type passes at once; the last failure reaches the caller. Finish with the warning: "Only for operations that are safe to repeat. A payment needs an idempotency key first."

**Marks.**

- **2:** works for the simple case with help; forgets `wraps` or swallows the last error.
- **3:** correct and typed, with backoff and `raise` at the end, while talking.
- **4:** brings up jitter, the limit on the pause and idempotency without being asked.

**Follow-ups.**

- *"How would you do it for async functions?"* The wrapper becomes `async def`, with `await func(...)` and `await asyncio.sleep(...)`.
- *"Why the random part?"* Clients that failed together would come back together and overload the service again.
- *"How do you test it without waiting?"* Pass the sleep function as a parameter and give the test one that only records.

**Read again:** `week2_python/03_decorators_exceptions.md` §2.2, §5.2

</details>

<details markdown="1">
<summary><strong>14. functools.wraps</strong></summary>

**Model answer.** "A decorator returns a new function, so without help it has the wrapper's name. `wraps` copies `__name__`, `__qualname__`, `__module__`, `__doc__`, the annotations and the `__dict__`, and it sets `__wrapped__` to the original. Without it, logs and tracebacks say `wrapper`, `help()` shows nothing useful, and `inspect.signature` shows `*args, **kwargs`. That breaks frameworks: Flask uses the function name as endpoint name, so two decorated views collide, and FastAPI reads the signature to know the parameters."

**Marks.**

- **2:** "it keeps the name".
- **3:** name, docstring, and one thing that breaks.
- **4:** `__wrapped__` and a framework example.

**Follow-ups.**

- *"What do you use `__wrapped__` for?"* To call the original in a test, without the decorator.
- *"Does `wraps` change speed?"* No, it runs once, at decoration.

**Read again:** `week2_python/03_decorators_exceptions.md` §1.5

</details>

<details markdown="1">
<summary><strong>15. MRO of class D(B, C)</strong></summary>

**Model answer.** "`D, B, C, A, object`. The rule is: take the first head that isn't in the tail of any other list."

```text
L[A] = [A, object]     L[B] = [B, A, object]     L[C] = [C, A, object]

L[D] = D + merge([B, A, object], [C, A, object], [B, C])
  B is in no tail                          -> take B
  A is in the tail of [C, A, object]       -> skip; C is in no tail -> take C
  A is in no tail now                      -> take A
  only object is left                      -> take object
     = D, B, C, A, object
```

"A is called once because the MRO contains it once. `super()` in B doesn't mean 'my parent A' but 'the next class in the MRO of this object', and that's C. C then calls A. It only works if every class calls `super().__init__()`."

**Marks.**

- **2:** the right order, without the merge.
- **3:** the merge aloud, and "next in the MRO".
- **4:** what happens when one class doesn't call `super()`: the chain ends silently and the rest is never initialised.

**Follow-ups.**

- *"When does Python refuse to create the class?"* When the orders contradict each other, for example `class X(A, B)` with `B` a subclass of `A`: a `TypeError` at the definition.
- *"How do you pass different arguments?"* Keyword arguments; each class takes its own and forwards `**kwargs`.

**Read again:** `week2_python/04_oop_mro.md` §2–3

</details>

<details markdown="1">
<summary><strong>16. Why reference counting *and* a cycle collector?</strong></summary>

**Model answer.** "Reference counting frees an object the moment the last reference disappears. That's simple and predictable. But it can't handle cycles: a parent refers to its child and the child back to the parent. When nobody else uses them, each still has a count of one. So a second mechanism looks at container objects from time to time: it subtracts the references that come from inside a group, and a group that has nothing left from outside is garbage. It has three generations, because most objects die young."

**Marks.**

- **2:** knows that both exist.
- **3:** a concrete cycle and why the count never reaches zero.
- **4:** how the collector decides, or the cost: a pause on a large heap.

**Follow-ups.**

- *"Can you switch the collector off?"* Yes, `gc.disable()`. Some services do it to avoid pauses, and then every cycle is a leak.
- *"How do you avoid cycles?"* A weak reference for the way back, from child to parent.

**Read again:** `week2_python/05_internals_memory.md` §3.1–3.3

</details>

<details markdown="1">
<summary><strong>17. A memory leak in a long-running service</strong></summary>

**Model answer.** "First I confirm that it is one: memory under *constant* load that keeps growing, not only a high level. High but stable memory is often the allocator, which keeps partly used arenas. Then I ask what grows: two `tracemalloc` snapshots some minutes apart, compared, show the lines that allocated the difference. Then who holds it: `gc.get_objects()` counted by type, and `gc.get_referrers` on one example. The usual suspects are a cache without a limit, a global list, callbacks that are never removed, and tasks that nobody awaits. If `tracemalloc` shows nothing, it's memory of a C library, and I'd use `memray`. After the fix I repeat the same measurement."

**Marks.**

- **2:** "I'd restart it" or only names a tool.
- **3:** confirm, compare snapshots, find the holder.
- **4:** the difference between leak and fragmentation, and a safe way in production: one instance, with the overhead in mind.

**Follow-ups.**

- *"What do you do tonight, while you search?"* Recycle workers after a number of requests, for example gunicorn's `max_requests`. That limits the damage and isn't the repair.
- *"How do you prevent the next one?"* Bounded caches (`lru_cache(maxsize=…)`), and an alert on memory growth.

**Read again:** `week2_python/05_internals_memory.md` §3.10

</details>

---

## Section 3 — Databases (30 min) ⚠️⚠️ *the flagged area — expect the most time here*

18. Explain the ACID properties. Which is arguably not the database's responsibility? ⚠️
19. What's PostgreSQL's default isolation level, and what specifically can go wrong at it?
20. Define write skew. Which isolation level prevents it, and how?
21. What is SQLSTATE 40001 and whose problem is it?
22. Explain the CAP theorem. Why is "pick two of three" misleading? ⚠️
23. How does the C in CAP differ from the C in ACID?
24. What's PACELC, and how would you classify Postgres with async replicas?
25. Here is a query plan *(hand them B2 from `exams/EXAM_week1.md`)*. Read it and tell me what's wrong. ⚠️
26. What's the difference between `EXPLAIN` and `EXPLAIN ANALYZE`? Any dangers in production?
27. You have an index on `(a, b, c)`. Which queries can use it?
28. Name five reasons Postgres might correctly ignore an index.
29. When would you use a trigger, and when would you avoid one? ⚠️
30. What's the difference between a `FUNCTION` and a `PROCEDURE` in Postgres?
31. Your database is saturating and traffic will triple. Walk me through your approach. ⚠️
32. A user saves a profile and sees stale data. Diagnose it and give three fixes.
33. Name four things you lose when you shard.
34. How do you add a NOT NULL foreign key to a 500M-row table without downtime?

### Answers to Section 3

Open each one only after you have answered aloud.

<details markdown="1">
<summary><strong>18. ACID</strong></summary>

**Model answer.** "Atomicity: a transaction happens completely or not at all. PostgreSQL marks it as aborted, and everybody ignores its row versions. Consistency: all declared constraints hold after each commit. Isolation: concurrent transactions don't disturb each other, to the degree I choose. Durability: after `COMMIT` returns, the data survives a crash, because the write-ahead log was flushed first. Consistency is the odd one: the engine can only enforce the rules I declared. 'A refund never exceeds the capture' is my responsibility until I write it as a constraint."

**Marks.**

- **2:** four words, four definitions.
- **3:** a mechanism for each, and C as the application's part.
- **4:** an example from payments, and the limits: `synchronous_commit = off`, or losing the whole machine.

**Follow-ups.**

- *"Is a rollback of a million rows slow?"* No. Nothing is undone; the transaction is only marked. VACUUM cleans up later.
- *"Does durability protect against a burnt-down server?"* No. That needs a synchronous replica and backups elsewhere.

**Read again:** `week1_databases/01_acid_and_isolation.md` §2

</details>

<details markdown="1">
<summary><strong>19. PostgreSQL's default isolation level</strong></summary>

**Model answer.** "Read Committed. Every *statement* gets a new snapshot. So two identical SELECTs in one transaction can give different results, and a report with several queries can mix two moments. The expensive one is the lost update: two requests read a balance of 100, both subtract 10 in Python, both write 90. The repair is to let the database calculate: `UPDATE accounts SET balance = balance - 10 WHERE id = 1 AND balance >= 10`. The second one waits for the row lock and then checks the condition on the new value. If the logic is more complex, `SELECT … FOR UPDATE`, or Repeatable Read with a retry."

**Marks.**

- **2:** names the level.
- **3:** explains the lost update and one repair.
- **4:** knows what the waiting UPDATE does after the lock is released, and compares the repairs.

**Follow-ups.**

- *"Does Read Committed prevent dirty reads?"* Yes, and PostgreSQL never shows uncommitted data at any level.
- *"Atomic update or `FOR UPDATE`?"* The atomic update if one condition is enough. It's one round trip and holds the lock for a shorter time.

**Read again:** `week1_databases/01_acid_and_isolation.md` §4.3, §5.4

</details>

<details markdown="1">
<summary><strong>20. Write skew</strong></summary>

**Model answer.** "Two transactions read the same data, check the same rule, and then change *different* rows. Each is right alone; together they break the rule. The classic example: two doctors are on call and at least one must stay. Both check 'two are on call', both sign off. No row was written twice, so row locks and Repeatable Read don't notice. Serializable prevents it: PostgreSQL tracks who read what the other one wrote, and aborts one transaction with 40001. Without Serializable, I lock the rows that the rule is about with `SELECT … FOR UPDATE`, or store the rule as a constraint."

**Marks.**

- **2:** confuses it with the lost update.
- **3:** an example with different rows, and Serializable.
- **4:** the mechanism (read-write dependencies) and an alternative without Serializable.

**Follow-ups.**

- *"The rule concerns rows that don't exist yet, such as 'no overlapping booking'?"* There's nothing to lock. Use an exclusion constraint, or Serializable.
- *"Does Serializable make everything wait?"* No. In PostgreSQL it doesn't use locks for reading; the price is aborts and retries.

**Read again:** `week1_databases/01_acid_and_isolation.md` §3.5–3.7

</details>

<details markdown="1">
<summary><strong>21. SQLSTATE 40001</strong></summary>

**Model answer.** "`serialization_failure`. At Repeatable Read or Serializable, PostgreSQL says: I can't put your transaction into a correct order, please run it again. It's the *application's* job. The whole transaction must run again from the beginning, because its reads may be different now, with a limit on the attempts and a random pause. The same loop should handle 40P01, a deadlock. Two conditions: nothing with an outside effect inside the transaction, no e-mail and no card charge, and the retry sits around the transaction, not around one statement."

**Marks.**

- **2:** "an error of the database".
- **3:** retry the whole transaction, by the application.
- **4:** limit, jitter, no side effects inside, and measuring the rate.

**Follow-ups.**

- *"How often is normal?"* It depends on the contention. If more than a few percent fail, I look for the hot row and make the transactions shorter.
- *"Can the database retry by itself?"* No, it doesn't know the program logic between the statements.

**Read again:** `week1_databases/01_acid_and_isolation.md` §5.5

</details>

<details markdown="1">
<summary><strong>22. The CAP theorem</strong></summary>

**Model answer.** "If a network partition separates the copies of my data, each side must choose: answer, perhaps with old data, or refuse. It can't be both consistent and available. 'Pick two of three' suggests that I could give up P, but partitions happen whether I like it or not. So the choice is only between C and A, and only while the partition lasts. etcd and ZooKeeper refuse on the minority side. Cassandra, with its low consistency levels, answers and merges later. And it's a choice per operation: for a payment authorization I refuse when I'm not sure, for a notification I'd rather send twice."

**Marks.**

- **2:** the three words, "pick two".
- **3:** only during a partition, C or A, with an example of each.
- **4:** per operation, with an own example, and precise definitions of C and A.

**Follow-ups.**

- *"Is DynamoDB AP?"* That label belongs to the older Dynamo. In one region a write needs a majority, and I can ask for strongly consistent reads. Global tables in their default mode are AP.
- *"And a single PostgreSQL server?"* CAP says nothing about it; there are no copies that could be separated.

**Read again:** `week1_databases/02_cap_and_distributed.md` §1–3

</details>

<details markdown="1">
<summary><strong>23. C in CAP against C in ACID</strong></summary>

**Model answer.** "In CAP, C means linearizability: all copies behave like one, and each read sees the latest confirmed write. It's about *several copies* of a value. In ACID, C means that the declared rules hold after a transaction: no negative balance, no order without a customer. It's about *relations between* values, also on a single server. A replica can satisfy every constraint and still be two seconds old: consistent in the ACID sense, not in the CAP sense."

**Marks.**

- **2:** "they're different".
- **3:** both definitions.
- **4:** an example in which one holds and the other doesn't.

**Follow-ups.**

- *"And eventual consistency?"* A weaker promise than CAP's C: the copies become equal at some time, if no new writes come.

**Read again:** `week1_databases/02_cap_and_distributed.md` §1.3

</details>

<details markdown="1">
<summary><strong>24. PACELC</strong></summary>

**Model answer.** "It extends CAP: if there's a **P**artition, choose **A** or **C**; **E**lse, choose **L**atency or **C**onsistency. The second half matters every day, because partitions are rare. PostgreSQL with asynchronous replicas is usually called PC/EL: there's one writer, so the data never splits, but a commit doesn't wait for the replicas, and they may serve old data. With synchronous replication it's PC/EC: every commit pays a round trip. I'd treat the labels as a start, because a read from a replica behaves differently from a write."

**Marks.**

- **2:** knows the letters.
- **3:** classifies PostgreSQL with the reason.
- **4:** names the weak point of the label: replica reads, and a failover that loses the last commits.

**Follow-ups.**

- *"What does a synchronous standby in another zone cost?"* About a millisecond per commit. On another continent about 90 ms, which limits one hot row to about 11 updates per second.

**Read again:** `week1_databases/02_cap_and_distributed.md` §4

</details>

<details markdown="1">
<summary><strong>25. Read this plan</strong></summary>

**Model answer.** *(The plan is in question B2 of the week 1 exam.)* "I look at three things. First, estimates against reality: 4 rows expected, 1.2 million delivered. The planner decided on wrong information. Second, time × loops: the inner index scan takes 0.78 ms, but runs 48,210 times. That's about 37.6 of the 38.2 seconds. Third, rows thrown away: each loop reads 1,205 rows and keeps 25, because the index knows the customer but not the date. So: a composite index on `(customer_id, created_at)`, then `ANALYZE`, then measure again. An index on `customers(region)` also helps, but at most 88 ms, so it isn't urgent."

**Marks.**

- **2:** "there's a sequential scan, that's bad".
- **3:** multiplies by loops and proposes the composite index.
- **4:** also says what *not* to do first, and predicts the new time.

**Follow-ups.**

- *"Why not switch nested loops off?"* Good for a diagnosis, wrong as a repair: 48,210 cheap lookups are fine.
- *"Why `(customer_id, created_at)` and not the other way round?"* Equality first, then the range. Then the seven days of one customer lie side by side.

**Read again:** `week1_databases/04_explain_analyze.md` §2, §5.2

</details>

<details markdown="1">
<summary><strong>26. EXPLAIN and EXPLAIN ANALYZE</strong></summary>

**Model answer.** "`EXPLAIN` shows the plan and the estimates and doesn't run the query. `EXPLAIN ANALYZE` runs it and adds real times and row counts. So the danger: an `UPDATE` or `DELETE` really happens. I wrap it in `BEGIN … ROLLBACK`, and even then it takes locks and calls triggers. A slow query also runs to its end, so I set a `statement_timeout` or use a replica. And I always add `BUFFERS`, because pages are a more stable number than time."

**Marks.**

- **2:** estimates against real.
- **3:** the danger with writes, and the rollback.
- **4:** locks, triggers and load during the run, and buffers.

**Follow-ups.**

- *"How do you get the plan of a query that was slow last night?"* `auto_explain` logs plans above a time limit; `pg_stat_statements` shows which queries cost most in total.

**Read again:** `week1_databases/04_explain_analyze.md` §1, §6

</details>

<details markdown="1">
<summary><strong>27. Index on (a, b, c)</strong></summary>

**Model answer.** "It's sorted by a, inside that by b, inside that by c, like a phone book by surname and first name. So it's fully used for `a`, `a and b`, and `a, b and c` with equality. `a = 1 AND c = 3` seeks on a and only filters on c. `a > 1 AND b = 2` seeks on a; b can't narrow the search much, because the range comes first. `b = 2` alone has no starting point. Since PostgreSQL 18, a skip scan can help if a has few distinct values. It also delivers the order: `WHERE a = 1 ORDER BY b` needs no sort."

**Marks.**

- **2:** "left prefix".
- **3:** right for equality, gap and range.
- **4:** ordering, skip scan, or covering columns.

**Follow-ups.**

- *"How do you choose the order of the columns?"* Equality first, then the range or sort column. Among equality columns, the order that serves the most queries.

**Read again:** `week1_databases/03_indexes.md` §3

</details>

<details markdown="1">
<summary><strong>28. Five reasons why PostgreSQL rightly ignores an index</strong></summary>

**Model answer.** "One: too many rows match, so reading the whole table is cheaper. Two: the table is so small that it's only a few pages. Three: the column is inside a function or a cast, such as `date(created_at) = …`. Four: the pattern starts with a wildcard, `LIKE '%foo'`. Five: the query has no left prefix. Also: an `OR` with a column that has no index, a partial index whose condition isn't in the query, or an `INVALID` index after a failed concurrent build. Old statistics are a different case, because then the planner is *wrong*. To find out whether it can't or doesn't want to, I set `enable_seqscan = off` in a test transaction."

**Marks.**

- **2:** two or three.
- **3:** five, with an example each.
- **4:** separates "can't" from "doesn't want to" and shows the test.

**Follow-ups.**

- *"How do you repair the function case?"* Write it as a range, `created_at >= … AND created_at < …`, or build an expression index.

**Read again:** `week1_databases/03_indexes.md` §5

</details>

<details markdown="1">
<summary><strong>29. Triggers: when, and when not?</strong></summary>

**Model answer.** "A trigger runs in the same transaction for *every* writer, also for a script or somebody with `psql`. So it's right for things that must never be forgotten: an audit table, `updated_at`, a rule across several rows that no constraint can express. It's wrong for outside effects, such as e-mail or HTTP, because the transaction may still roll back and holds locks while it waits. And it's wrong for business workflows, because nobody sees them in the code. `BEFORE` can change or refuse the row, `AFTER` sees the final row, so audits belong there."

**Marks.**

- **2:** "triggers are bad", or only the definition.
- **3:** a right and a wrong use, with the reason.
- **4:** the price: hidden work, slow bulk loads, contention on a counter; and constraints first.

**Follow-ups.**

- *"Trigger or application code for the audit?"* Trigger, if several programs write. In the application if I need to know *who* and *why*, or I pass the user with `set_config`.
- *"What happens if a trigger fails?"* The whole statement fails. An audit problem can therefore stop payments.

**Read again:** `week1_databases/05_schema_triggers_sp.md` §4

</details>

<details markdown="1">
<summary><strong>30. FUNCTION or PROCEDURE?</strong></summary>

**Model answer.** "A function is called inside a query, returns a value, and runs in the transaction of the caller, so it can't commit. A procedure is called with `CALL` and can commit in the middle. That's the reason for it: deleting ten million rows in batches of 10,000, each with its own commit, without one giant transaction. Functions also have a volatility label: `IMMUTABLE`, `STABLE` or `VOLATILE`. A wrong label gives wrong results or prevents the use of an index."

**Marks.**

- **2:** "a procedure returns nothing".
- **3:** transaction control, with the batch example.
- **4:** volatility, or the discussion about business logic in the database.

**Follow-ups.**

- *"Would you put business logic into the database?"* Only work close to the data. Tests, reviews and deployments are easier in the application.

**Read again:** `week1_databases/05_schema_triggers_sp.md` §5

</details>

<details markdown="1">
<summary><strong>31. The database is saturated, and traffic will triple</strong></summary>

**Model answer.** "I measure first: which resource is exhausted? CPU, memory, disk, connections or locks. `pg_stat_statements`, sorted by total time, shows the queries. Then I climb in the order of cost. One: repair the worst queries, indexes and N+1; often ten times better within days. Two: connection pooling with PgBouncer. Three: a bigger machine, which buys time for one restart. Four: a cache for what is read often. Five: read replicas, and I decide which reads may be old. Six: partition the large tables by time. Sharding comes last, because I lose joins, transactions and unique constraints across shards. For tripled traffic, the first four are often enough. Before I say so, I'd run a load test with three times the traffic."

**Marks.**

- **2:** starts with sharding or microservices.
- **3:** measures first and gives the order with reasons.
- **4:** numbers, a load test, and "autoscaling the application can make it worse".

**Follow-ups.**

- *"Why can autoscaling make it worse?"* Each new instance opens its connections, and every connection is a process in PostgreSQL.
- *"It's the writes. What then?"* Batch them, remove indexes that nobody uses, move large event tables elsewhere, then partition, then shard.

**Read again:** `week1_databases/06_scaling.md` §1

</details>

<details markdown="1">
<summary><strong>32. The user saves a profile and sees old data</strong></summary>

**Model answer.** "Probably the write went to the primary and the next read to a replica that's a little behind. I check it: is the value right on the primary, how large is the replication lag, and does it correct itself after a second? It could also be a cache that wasn't invalidated, or the browser. Three repairs for the replica. One: this user's reads go to the primary for some seconds after a write. Two: remember the log position (LSN) of the write and use only a replica that has reached it. Three: return the saved profile in the answer of the write, so the page needs no read. I wouldn't make replication synchronous just for this; every commit would pay for it."

**Marks.**

- **2:** "replication lag", without a check.
- **3:** diagnosis and three repairs.
- **4:** the other possible causes, and the price of each repair.

**Follow-ups.**

- *"And if the cache is the cause?"* Delete the key after the commit, and give it a TTL as a second protection.

**Read again:** `week1_databases/06_scaling.md` §3.4–3.5

</details>

<details markdown="1">
<summary><strong>33. Four things you lose when you shard</strong></summary>

**Model answer.** "Joins across shards: I must copy data or join in the application. Transactions across shards: I need sagas or two-phase commit. Unique constraints over all data: each shard checks only its own rows, so IDs need another scheme. Simple aggregates: a count asks every shard, and an average must be built from sums and counts. Then there's operation: moving data between shards, migrations that run N times, backups that don't show one common moment. And the shard key is nearly impossible to change, so I'd choose the one that is in almost every query, usually the customer."

**Marks.**

- **2:** two items.
- **3:** four, with a consequence each.
- **4:** choosing the key, hot shards, and a map from many small buckets to servers.

**Follow-ups.**

- *"One customer is half of the traffic?"* Give them their own shard. With buckets that's a change of the map.

**Read again:** `week1_databases/06_scaling.md` §5

</details>

<details markdown="1">
<summary><strong>34. A NOT NULL foreign key on 500 million rows</strong></summary>

**Model answer.** "In small steps, and with a short `lock_timeout`, so that a waiting `ALTER` can't stop all other queries. One: add the column, nullable; that's immediate. Two: deploy code that fills it for new rows. Three: add the foreign key as `NOT VALID`, so only new rows are checked. Four: fill the old rows in batches by primary key, 5,000 at a time with a pause. That's 100,000 batches, five or six hours at 0.2 seconds each. Five: add `CHECK (col IS NOT NULL) NOT VALID`. Six: `VALIDATE` both constraints; that reads the table but lets writes continue. Seven: `SET NOT NULL`, which now needs no scan, and drop the check. Eight: reset the `lock_timeout` and create the index with `CONCURRENTLY`; a timeout in the middle would leave an invalid index. Each step can stand alone, and each can be stopped."

**Marks.**

- **2:** "`ALTER TABLE … NOT NULL` at night".
- **3:** nullable, backfill, validate.
- **4:** lock timeout, batches by primary key, watching the replication lag, and the index.

**Follow-ups.**

- *"Why is the `lock_timeout` important?"* The `ALTER` waits for a long query, and everything behind it waits for the `ALTER`.
- *"What do you watch during the backfill?"* Replication lag, dead rows and latency. If they rise, a longer pause.

**Read again:** `week1_databases/06_scaling.md` §7.3–7.5

</details>

---

## Section 4 — Architecture and design (25 min)

35. Explain the Publisher/Subscriber model. How does it differ from a point-to-point queue? ⚠️
36. What's the difference between Pub/Sub and the Observer pattern?
37. Explain the three delivery semantics. Is exactly-once achievable?
38. How do you atomically update a database and publish an event? ⚠️
39. What's a DLQ and what happens without one?
40. Kafka vs RabbitMQ vs SQS/SNS — when would you use each?
41. When would you extract a microservice from a monolith? What does it cost?
42. What's the Saga pattern? Why not 2PC?
43. Explain dependency inversion and how it affects testability.
44. Which GoF patterns are redundant in Python, and why?
45. **Design a payment processing system for POS terminals.** *(20 min, on a whiteboard or paper. Use the six phases of `week7_security_design/04_system_design_method.md` §1, shortened to 20 minutes.)*

### Answers to Section 4

Open each one only after you have answered aloud.

<details markdown="1">
<summary><strong>35. Pub/Sub against a queue</strong></summary>

**Model answer.** "In Pub/Sub, a publisher sends an event to a topic, and *every* subscription gets a copy. In a queue, consumers share the work: each message goes to one of them. So 'payment captured' is a topic: accounting, notifications and analytics each need it. 'Send this e-mail' is a queue: one worker does it. The gain is decoupling in three ways: the publisher doesn't know who listens, they needn't run at the same time, and it doesn't wait. The price is eventual consistency and one more system to run. On AWS I combine both: SNS copies the event into one SQS queue per consumer."

**Marks.**

- **2:** "publisher, subscriber, topic".
- **3:** copy against sharing, with an example for each.
- **4:** the three decouplings, the price, and the combination.

**Follow-ups.**

- *"And Kafka?"* A log that does both. Within a consumer group the partitions are shared; several groups each read everything, and they can read it again.
- *"When would you not use it?"* When I need the answer now, such as "is the card approved?".

**Read again:** `week4_architecture/02_pubsub_messaging.md` §1

</details>

<details markdown="1">
<summary><strong>36. Pub/Sub against Observer</strong></summary>

**Model answer.** "Observer is a pattern inside one process: the subject has a list of observers and calls their methods, normally at once and one after the other. If one is slow or raises an error, the subject feels it. Pub/Sub has a broker between them, usually in different processes. The two sides don't know each other, the consumer may be down, and the message waits. Django signals are Observer; SNS or Kafka is Pub/Sub."

**Marks.**

- **2:** "nearly the same".
- **3:** the broker, and in-process against distributed.
- **4:** the consequences for failure and transactions: an observer runs in my transaction, a subscriber doesn't.

**Follow-ups.**

- *"Is an in-process event bus Pub/Sub?"* It decouples the names, but not time or failure. I'd call it a mediator inside the process.

**Read again:** `week4_architecture/02_pubsub_messaging.md` §1.6

</details>

<details markdown="1">
<summary><strong>37. The three delivery semantics</strong></summary>

**Model answer.** "At most once: acknowledge first, then work. A crash loses the message. At least once: work first, then acknowledge. A lost acknowledgement gives a duplicate. Exactly once as *delivery* over a network isn't possible, because the sender can never know whether the last acknowledgement arrived. What I can build is an exactly-once *effect*: at-least-once delivery, and a consumer that stores the event ID under a unique constraint, in the same transaction as the change. The second copy finds the ID and does nothing. Kafka's 'exactly once' is true inside Kafka and ends when I call another system."

**Marks.**

- **2:** three definitions.
- **3:** why exactly-once delivery is impossible, and the idempotent consumer.
- **4:** where the ID is stored and why in the same transaction; the limit of Kafka's guarantee.

**Follow-ups.**

- *"The effect is a call to another API?"* Then no transaction covers both. I pass an idempotency key to that API and reconcile the unclear cases.

**Read again:** `week4_architecture/02_pubsub_messaging.md` §2

</details>

<details markdown="1">
<summary><strong>38. Update the database and publish an event atomically</strong></summary>

**Model answer.** "Two systems can't share one simple transaction. If I save and then publish, a crash in between loses the event. If I publish first, I may announce something that's never saved. The answer is the **transactional outbox**: in the same transaction I change the state and insert the event into an `outbox` table. A separate process, the relay, reads that table, publishes, and marks the row as sent. If it crashes after publishing, it sends again, so the event arrives at least once, and consumers must be idempotent. The relay can poll with `FOR UPDATE SKIP LOCKED`, or read the database log, which is called change data capture (Debezium does it)."

**Marks.**

- **2:** "in one transaction", without saying how.
- **3:** outbox, relay, at least once.
- **4:** polling against change data capture, order, cleaning up the table, and an alert on the age of the oldest row.

**Follow-ups.**

- *"Why not two-phase commit?"* Most brokers don't support it, and participants keep their locks if the coordinator dies.
- *"How does the order stay right?"* Publish in the order of the ID per entity, and use the entity as partition key.

**Read again:** `week4_architecture/02_pubsub_messaging.md` §3.2–3.3

</details>

<details markdown="1">
<summary><strong>39. The dead-letter queue</strong></summary>

**Model answer.** "After a number of failed attempts the broker moves a message to a separate queue. Without it, one message that always fails, a *poison message*, comes back for ever. It wastes work, and in an ordered queue everything behind it waits. Or it's dropped, and nobody knows. With a DLQ the flow continues and the message is still there. But it's only useful with an alarm, an owner and a way to send messages again after the repair. For payments, a message in the DLQ is somebody's money, so it's a business alert."

**Marks.**

- **2:** "a queue for failed messages".
- **3:** what happens without it, plus the alarm.
- **4:** temporary against permanent errors, and sending again safely because the consumers are idempotent.

**Follow-ups.**

- *"How many attempts?"* Enough to survive a short outage, for example five with growing pauses. A validation error goes to the DLQ at once, because it never gets better.

**Read again:** `week4_architecture/02_pubsub_messaging.md` §3.1

</details>

<details markdown="1">
<summary><strong>40. Kafka, RabbitMQ or SQS/SNS?</strong></summary>

**Model answer.** "RabbitMQ distributes work: flexible routing, each message is deleted after its acknowledgement. I'd take it for background jobs, for example with Celery. Kafka is a log: messages stay, many consumer groups read at their own speed, and I can replay. I'd take it for event streams with several readers and high volume. SQS and SNS have nothing to operate, so on AWS that's my start: SNS for the copies, SQS per consumer. I'd need a reason such as replay to run Kafka. And for a few jobs per second, a PostgreSQL table with `SKIP LOCKED` may be enough."

**Marks.**

- **2:** "Kafka is faster".
- **3:** queue against log, and one case for each.
- **4:** the cost of operating it, and the smaller solution.

**Follow-ups.**

- *"What gives you order in each?"* Kafka per partition; SQS FIFO per message group; RabbitMQ per queue, as long as one consumer reads and nothing is put back.

**Read again:** `week4_architecture/02_pubsub_messaging.md` §4

</details>

<details markdown="1">
<summary><strong>41. When would you extract a service?</strong></summary>

**Model answer.** "When I can name the reason: a part needs its own scaling, its own release rhythm, another security zone, or a team that is blocked by the others. And its boundary must be stable, because a border is cheap to move inside one program and expensive between services. The costs: network errors instead of function calls, no common transaction, tracing, contract tests, one more deployment. I'd start with a modular monolith, one deployment with clear borders, and extract in steps: a border in the code, then separate the data, then move the traffic gradually. The data is the hard part."

**Marks.**

- **2:** "for scalability".
- **3:** a reason and honest costs.
- **4:** modular monolith first, the order of extraction, and the signs of a distributed monolith.

**Follow-ups.**

- *"How do you know that a split was wrong?"* The two are always deployed together, or they read the same tables. Then merging them again is a good decision.

**Read again:** `tooling/09_monolith_microservices.md` §2–3

</details>

<details markdown="1">
<summary><strong>42. Saga, and why not 2PC?</strong></summary>

**Model answer.** "A saga is a business process as a chain of local transactions. If step three fails, earlier steps are compensated by opposite actions: release the reserved stock, refund the payment. Two-phase commit asks all participants to prepare and then to commit. It gives real atomicity, but everybody holds locks between the phases. If the coordinator dies there, they're blocked. And most external APIs, a card acquirer for example, don't offer it. The price of the saga: no isolation. Others see the intermediate state, so I need states like `pending`, and the compensations must be idempotent. For money I'd use orchestration, one component that knows the process, because then I can see where each case is."

**Marks.**

- **2:** "a distributed transaction".
- **3:** compensation, and why 2PC blocks.
- **4:** no isolation, orchestration against choreography, and steps that can't be undone placed last.

**Follow-ups.**

- *"What if the compensation fails?"* Retry until it works, then alert a person. That's why it must be idempotent.

**Read again:** `week1_databases/02_cap_and_distributed.md` §7.4–7.5, `week4_architecture/02_pubsub_messaging.md` §5.2

</details>

<details markdown="1">
<summary><strong>43. Dependency inversion and testing</strong></summary>

**Model answer.** "The business code shouldn't import the database or an SDK. It defines the interface it needs, for example a `PaymentRepository` with `get` and `save`, and the technical code implements it. At run time the core still uses the database, but in the source code the arrow points inwards. For tests, that means I can pass a repository that stores in a dictionary. The test of 'a capture never exceeds the authorization' then runs in milliseconds without patches, and it fails only when the rule is broken. The real repository gets its own integration test against PostgreSQL."

**Marks.**

- **2:** "depend on abstractions".
- **3:** who owns the interface, and the fake in the test.
- **4:** the limit: a fake can differ from reality, so both run through the same contract tests.

**Follow-ups.**

- *"Do you need a framework for it?"* No. Constructor parameters and one place where everything is connected.

**Read again:** `week5_architecture/03_hexagonal_clean_onion.md` §1, §3.9–3.10

</details>

<details markdown="1">
<summary><strong>44. GoF patterns that Python makes redundant</strong></summary>

**Model answer.** "Several exist because older languages had no functions as values. Strategy is a function parameter, like `sorted(key=…)`. Command is a function or `functools.partial`. Iterator is in the language with `yield`. Singleton is a module, because it's loaded once. Factory is often a dictionary from name to class. Prototype is `copy.deepcopy`. Visitor is `singledispatch` or `match`. What stays useful are the patterns about *structure*: Adapter, Facade, Proxy, and at a higher level Repository and Outbox. I still use the names, because they make a discussion short."

**Marks.**

- **2:** Singleton only.
- **3:** four, each with the Python form.
- **4:** says why, and which ones remain valuable.

**Follow-ups.**

- *"Is the Decorator pattern the same as `@decorator`?"* Related. The pattern wraps an *object* with the same interface at run time; the syntax replaces a function or class when it's defined.

**Read again:** `week5_architecture/05_design_patterns.md` §1–3

</details>

<details markdown="1">
<summary><strong>45. Design payment processing for POS terminals</strong></summary>

**Model answer.** **1. Requirements (4 min).** "Terminals authorize, capture, void and refund. I assume 50,000 terminals and 40 payments a day each. An answer in under three seconds, because a customer is waiting. A payment must never be charged twice or lost. Terminals have bad networks. What must happen when we're down: refuse, or accept small amounts offline?"

**2. Estimate (1 min).** 50,000 × 40 = 2 million payments a day, about 23 per second, 5× at peak ≈ 115. "That's small for one PostgreSQL primary. The difficulty is correctness, not load."

**3. Interface and data (3 min).** The terminal creates a payment ID *before* it sends and repeats the same ID. Tables: `payments` (state, amounts in minor units, unique `(terminal_id, payment_id)`), `ledger_entries`, `outbox`.

**4. High level, with one payment from end to end (4 min).**

```text
terminal ──MQTT──► broker ──rule──► payment service ──► PostgreSQL primary
   ▲                                     │                payments, ledger, outbox
   └────────── result topic ◄────────────┤                      │ relay
                                         ▼                      ▼
                                      acquirer             topic ─► webhooks to merchants
   resolver: finds "unknown", asks or reverses                 └──► analytics
```

Transaction 1 stores the payment as `authorizing`. Then the acquirer is called, outside of any transaction, with our reference and a timeout. Transaction 2 stores the result and the outbox row. Then the terminal gets its answer. If the same ID arrives again, it gets the stored result.

**5. Deep dives (6 min).** *Timeout:* no answer isn't a decline. The state is `unknown`; a resolver asks the acquirer or sends a reversal and repeats it until it's confirmed. *Two captures at once:* one guarded statement, `UPDATE … SET captured = captured + :amt, state = 'captured' WHERE id = :id AND state IN ('authorized', 'captured') AND captured + :amt <= authorized`. Zero changed rows means: refuse. *Terminal loses power after sending:* after the restart it asks for the state of the last payment ID. *Consistency:* authorization is CP, we refuse when we aren't sure; notifications are AP, late and repeated is fine.

**6. Wrap (2 min).** Card data is encrypted in the terminal and goes to the acquirer; we store only a token. Every day we compare our ledger, the acquirer's file and the bank statement. I'd watch p99, approval rate per acquirer, the age of the oldest `unknown`, and payments per minute. The weakest point is the dependency on one acquirer.

**Marks.**

- **2:** boxes and product names, no failure case; "timeout = declined".
- **3:** requirements first, idempotency, a state machine, and the lost answer.
- **4:** brings up the unknown outcome, reconciliation and the CP/AP choice without being asked, and stays within the time.

**Follow-ups.**

- *"Why MQTT and not HTTPS?"* One long connection instead of a new handshake per payment, and we can reach the terminal, for example with a new configuration. HTTPS would also work and is simpler to operate.
- *"The acquirer is down for ten minutes."* A circuit breaker refuses quickly. A second acquirer only for *new* payments, never for one whose first outcome is unknown.
- *"Ten times more?"* About 1,150 per second at peak. Partition by month, move reports away, then shard by merchant.

**Read again:** `week7_security_design/05_system_design_drills.md` (Drill 7), `domain/01_card_payments.md` §4, `week7_security_design/04_system_design_method.md` §1

</details>

---

## Section 5 — Infrastructure (25 min)

46. Containerization vs virtualization — what's actually virtualised in each? ⚠️
47. Here's a Dockerfile *(hand them A3 from `exams/EXAM_week3.md`)*. What's wrong with it?
48. How do two containers communicate by name? Do you need to publish ports?
49. What's your experience with Infrastructure as Code? ⚠️⚠️
50. What is Terraform state, why is it required, and why must it be locked?
51. `count` vs `for_each` — what's the failure mode?
52. Terraform vs CloudFormation vs CDK — when each?
53. Describe a system you've built on AWS. ⚠️
54. SQS vs SNS vs EventBridge vs Kinesis. Design fan-out to three consumers.
55. What are your cloud security principles?
56. Why must a Lambda handler be idempotent? Why does Lambda + RDS need a proxy?
57. Blue/green vs canary vs feature flags — when each?
58. Why does rolling deployment require backward compatibility?
59. Merge vs rebase — and the golden rule.
60. SIGTERM vs SIGKILL. Why does this matter for containers?
61. "The server is slow." Walk me through your diagnostic process.

### Answers to Section 5

Open each one only after you have answered aloud.

<details markdown="1">
<summary><strong>46. Containers against virtual machines</strong></summary>

**Model answer.** "A VM virtualises *hardware*: a hypervisor gives each guest its own kernel, a complete operating system. A container virtualises the *operating system*: it's a normal process on the host's kernel. Namespaces limit what it sees: its own processes, network and file system. Cgroups limit what it uses: CPU and memory. So a container starts in well under a second and needs little memory, but the isolation is weaker, because all share one kernel. That's why platforms with foreign code run containers inside small VMs, as AWS does for Lambda with Firecracker."

**Marks.**

- **2:** "containers are lighter".
- **3:** hardware against operating system, namespaces and cgroups.
- **4:** the security consequence, and why Docker on a Mac runs a Linux VM.

**Follow-ups.**

- *"Can a Linux container run on a Windows kernel?"* No, it needs a Linux kernel. Docker Desktop starts a small Linux VM.

**Read again:** `week3_infra/01_docker.md` §1

</details>

<details markdown="1">
<summary><strong>47. What's wrong with this Dockerfile?</strong></summary>

**Model answer.** *(The file is in question A3 of the week 3 exam.)* "Four things. One: `COPY . /app` comes before `pip install`, so every change in the code installs all packages again. Copy `requirements.txt` first. Two: a password in `ENV` stays in the image, and everybody who can pull it can read it. Pass it at run time, and change this one, because it's leaked. Three: no `USER`, so it runs as root, on a large base image. Use `slim` and a numeric user. Four: `CMD python …` is the shell form. A shell becomes process 1 and doesn't pass on SIGTERM, so each stop ends in SIGKILL after the grace period. Use `CMD ["python", "main.py"]`."

**Marks.**

- **2:** two problems.
- **3:** four, each with its repair.
- **4:** process 1 ignores SIGTERM without a handler, also in exec form; plus `.dockerignore` and pinned versions.

**Follow-ups.**

- *"Delete the password in a later layer?"* The earlier layer still contains it. Layers are only added.

**Read again:** `week3_infra/01_docker.md` §3, §7

</details>

<details markdown="1">
<summary><strong>48. Containers that find each other by name</strong></summary>

**Model answer.** "On a user-defined network, Docker runs a small DNS server, so the web container connects to `db:5432`, and `db` is the container or service name. Docker Compose creates such a network by itself. The old default bridge doesn't resolve names. I don't need to publish ports for this: `-p` opens a port on the *host*, for access from outside. Publishing the database port is a common and unnecessary risk. And `localhost` inside a container means that container, not the host."

**Marks.**

- **2:** "with docker-compose".
- **3:** user-defined network, DNS, no `-p`.
- **4:** the default bridge, `localhost`, and `EXPOSE` being only documentation.

**Follow-ups.**

- *"How does a container reach the host?"* `host.docker.internal` on Docker Desktop; on Linux with `--add-host=host.docker.internal:host-gateway`.

**Read again:** `week3_infra/01_docker.md` §5

</details>

<details markdown="1">
<summary><strong>49. Your experience with Infrastructure as Code</strong></summary>

**Model answer.** "It's the area where I've had the least hands-on ownership, and I've worked on it deliberately. My real experience is on the AWS side: our serverless deployments go out through ____ *(SAM, which is CloudFormation underneath?)*, and I've worked with templates for ____ *(functions, roles, event sources?)*. With Terraform I've worked through labs with remote state, locking, drift and import, and I've planned a VPC with a database. I've seen how `count` replaces resources when you remove one from the middle. What matters to me is the practice: infrastructure changes go through the same review as code, and the plan is what we review."

⚠️ Say only what's true on the day. The Terraform part becomes true when you do Labs 1 to 6 in `week3_infra/03_iac.md` §5. The next question will be about a detail.

**Marks.**

- **2:** "I've used Terraform a bit", or claims that break at the first follow-up.
- **3:** an honest gap, real nearby experience, one concrete problem.
- **4:** talks about the way of working: plan in the pull request, small states, detecting drift.

**Follow-ups.**

- *"Tell me about a deployment that failed."* A real one from your work or from a lab: what failed, how it rolled back, what you changed: ____.
- *"What would you do in your first month here?"* Read the state layout and the pipeline, then make one small change through the normal process.

**Read again:** `week3_infra/03_iac.md` §4

</details>

<details markdown="1">
<summary><strong>50. Terraform state</strong></summary>

**Model answer.** "State connects each resource in the code with the real object in the cloud: `aws_sqs_queue.orders` is this URL. Without it, Terraform can't know whether to create, change or delete. It must be remote, so that the team and the pipeline share one version. It must be locked, because two applies at the same time overwrite each other's state, and then resources exist that nobody manages. With S3 that's `use_lockfile`; the DynamoDB table for locks is deprecated. And it must be encrypted and restricted, because it contains attributes in plain text, passwords too."

**Marks.**

- **2:** "it stores the infrastructure".
- **3:** the mapping, and why locked.
- **4:** secrets, splitting by blast radius, versioning the bucket for recovery.

**Follow-ups.**

- *"Somebody changed something by hand."* Drift: the next plan shows it. Then either apply or adopt it in the code.
- *"The state file is lost."* Restore the previous version from the bucket. Without one: `import` each resource again.

**Read again:** `week3_infra/03_iac.md` §2.5–2.7

</details>

<details markdown="1">
<summary><strong>51. count against for_each</strong></summary>

**Model answer.** "`count` identifies resources by number: `queue[0]`, `queue[1]`, `queue[2]`. If I remove the first name from the list, everything moves up, and Terraform sees that each remaining number has another name. For a queue, that means delete and create again, with all messages lost. `for_each` identifies by key: `queue["refunds"]`. If I remove one key, only that one goes. So `for_each` for things with names, and `count` for zero or one."

**Marks.**

- **2:** "`for_each` is better".
- **3:** the renumbering, step by step.
- **4:** how to change without destroying: `moved` blocks, and reading the plan for "must be replaced".

**Follow-ups.**

- *"How do you change an existing `count` to `for_each`?"* Add `moved` blocks from each number to its key, and check that the plan changes nothing.

**Read again:** `week3_infra/03_iac.md` §2.8

</details>

<details markdown="1">
<summary><strong>52. Terraform, CloudFormation or CDK?</strong></summary>

**Model answer.** "CloudFormation: only AWS. AWS keeps the state and rolls back automatically when a deployment fails. The templates are long. SAM is a shorter form of it for serverless. CDK: I write Python or TypeScript, and it generates CloudFormation; good for teams of developers on AWS, but loops and classes can hide what is created. Terraform: works with many providers, AWS, Cloudflare, Datadog, and has a clear plan, but I manage the state, and there's no automatic rollback. For a mixed environment I'd take Terraform; for pure serverless on AWS, SAM or CDK. The strongest argument is what the team already uses."

**Marks.**

- **2:** names without a reason.
- **3:** state, rollback and scope compared.
- **4:** a decision with a condition, and the team as a factor.

**Follow-ups.**

- *"And OpenTofu?"* A community-run fork of Terraform from 2023, with mostly the same language and commands.

**Read again:** `week3_infra/03_iac.md` §3

</details>

<details markdown="1">
<summary><strong>53. A system you've built on AWS</strong></summary>

**Model answer.** "Payment processing for POS terminals at Bold. The terminal publishes over MQTT to IoT Core, a rule passes the message to a Lambda function, and flows with several steps, where a void or a reversal must follow in order, are coordinated ____ *(by Step Functions? in code?)*. The state is in ____ *(which database?)*. Webhooks to merchants go through a separate asynchronous path, because a late notification is acceptable and a wrong payment isn't. The failure cases are the real work: a repeated message mustn't charge twice, many parallel functions can use up the database connections, and a message that always fails goes to a dead-letter queue."

⚠️ Check every sentence against your own work, and delete what you didn't do or see.

**Marks.**

- **2:** a list: "EC2, S3, Lambda".
- **3:** a path, one decision with its reason, two failure cases.
- **4:** numbers (load, latency, cost) and what you'd change.

**Follow-ups.**

- *"Why Lambda on a payment path, with cold starts?"* Simple operation and scaling against rare slow starts; provisioned concurrency for the critical function, smaller packages.
- *"What did it cost?"* ____. If you don't know: "I don't have the figure. I'd look first at requests and logs, which often cost more than the computing."

**Read again:** `week3_infra/02_aws.md` §1

</details>

<details markdown="1">
<summary><strong>54. SQS, SNS, EventBridge, Kinesis; fan-out to three</strong></summary>

**Model answer.** "SQS is a queue: each message is processed by one consumer and then deleted. SNS copies a message to all its subscribers. EventBridge routes events by their content, with rules, also from AWS services and partners. Kinesis is an ordered log per shard that several consumers can read again. For three consumers: one SNS topic, three SQS queues, each with its own DLQ. If accounting is down for an hour, its queue waits, and the others don't notice. I'd choose EventBridge if the consumers want different events, and Kinesis if they need order and replay."

**Marks.**

- **2:** SNS and SQS mixed up.
- **3:** the design with a queue per consumer, and why.
- **4:** visibility timeout, DLQ alarms, filter policies, or the cost and delay of EventBridge.

**Follow-ups.**

- *"Why not SNS directly to Lambda?"* It works, but the queue gives me control over speed and a visible backlog.

**Read again:** `week3_infra/02_aws.md` §2.8–2.9

</details>

<details markdown="1">
<summary><strong>55. Your cloud security principles</strong></summary>

**Model answer.** "Identity first. People log in with single sign-on and a second factor; programs use roles with short-lived credentials; nobody has permanent keys. Least privilege: exact actions on exact resources. Several layers: private subnets, security groups that refer to each other, encryption, limited outgoing traffic. Secrets are in a secrets manager and are rotated. Everything is recorded in CloudTrail and somebody gets an alert. And I assume that one part will be broken into one day, so I ask: how far does the attacker get from there?"

**Marks.**

- **2:** "encryption and firewalls".
- **3:** roles, least privilege, layers, audit.
- **4:** blast radius, OIDC for the pipeline, and an example of a policy that was too wide.

**Follow-ups.**

- *"A key was found in GitHub."* Rotate first, then check in CloudTrail what it was used for, then clean up, then add a scanner.

**Read again:** `week3_infra/02_aws.md` §3, `week7_security_design/03_secrets_crypto_cloud.md` §3

</details>

<details markdown="1">
<summary><strong>56. Lambda: idempotency and the database proxy</strong></summary>

**Model answer.** "Idempotent, because the same event can come twice: asynchronous calls are retried twice by default, SQS shows a message again if the function dies before deleting it, and IoT with QoS 1 may repeat. So I store the event ID with a unique constraint, in the same transaction as the effect. The proxy: one environment handles one event at a time, so 500 parallel events are 500 environments and 500 connections. A PostgreSQL connection is a process, so the database gives up long before that. RDS Proxy shares a small pool. I'd also limit the concurrency of the function, so that the queue waits and not the database."

**Marks.**

- **2:** one of the two.
- **3:** both, with the mechanism.
- **4:** numbers, reserved concurrency, and what breaks connection sharing: session state such as `SET`.

**Follow-ups.**

- *"Where do you create the client?"* At module level, so that the environment uses it again. Not in the handler.

**Read again:** `week3_infra/02_aws.md` §4

</details>

<details markdown="1">
<summary><strong>57. Blue/green, canary, feature flags</strong></summary>

**Model answer.** "Blue/green: two complete environments, and I switch the traffic. The way back takes seconds, but I pay double during the change. Good when a failure is expensive. Canary: one percent of the traffic first, then more, while I compare errors and latency. It limits the damage, but it needs enough traffic and good metrics. Feature flags work on another level: the code is deployed but switched off, and I turn it on for internal users, then for ten percent. For a new payment flow: canary for the deployment and a flag for the feature."

**Marks.**

- **2:** definitions.
- **3:** when to use which, with the cost.
- **4:** combines them, and says that all need a database schema that fits both versions.

**Follow-ups.**

- *"The disadvantage of flags?"* Old flags stay in the code and double the paths to test. Each needs an owner and a date.
- *"What about 100 requests an hour?"* A canary of one percent would see one request. Then blue/green with automatic checks.

**Read again:** `week3_infra/04_cicd.md` §3

</details>

<details markdown="1">
<summary><strong>58. Rolling deployment and backward compatibility</strong></summary>

**Model answer.** "Because for some minutes the old and the new version run side by side, on the same database and the same queues. If the new version renames a column, the old instances fail at once, and a rollback fails too. So I use expand and contract: add the new column, write both, fill the old rows, read the new one, stop writing the old one, drop it, in several deployments. The same holds for messages: new consumers must understand old events that are still in the queue."

**Marks.**

- **2:** "so that it doesn't break".
- **3:** both versions at once, and the steps.
- **4:** messages, API clients and the rollback, not only the schema.

**Follow-ups.**

- *"When may you drop the column?"* When no running version uses it, and you're sure that you won't roll back beyond that point.

**Read again:** `week3_infra/04_cicd.md` §3.6, `week1_databases/06_scaling.md` §7.6

</details>

<details markdown="1">
<summary><strong>59. Merge or rebase, and the golden rule</strong></summary>

**Model answer.** "Merge joins two lines with one extra commit and changes nothing that exists. Rebase copies my commits onto a new base, so they get new hashes, and the history is a straight line. The golden rule: never rebase commits that others have already pulled. They still have the old ones, and the next pull brings duplicates and conflicts. In practice: I rebase my own branch before the review, and `main` is changed only by merge or squash. If I must push after a rebase, `--force-with-lease`, which stops if somebody else has pushed in the meantime."

**Marks.**

- **2:** "rebase is cleaner".
- **3:** new hashes, and the reason for the rule.
- **4:** `--force-with-lease`, and squash with its price: small steps disappear from the history.

**Follow-ups.**

- *"You rebased and lost commits."* `git reflog`, find the old hash, `git reset --hard` to it, or a new branch.

**Read again:** `week3_infra/04_cicd.md` §4

</details>

<details markdown="1">
<summary><strong>60. SIGTERM against SIGKILL</strong></summary>

**Model answer.** "SIGTERM is a request: the program can catch it, stop taking new work, finish what is running, and exit. SIGKILL can't be caught; the kernel ends the process at once. When Docker or Kubernetes stops a container, it sends SIGTERM, waits, 10 seconds in Docker and 30 in Kubernetes by default, and then SIGKILL. In containers the typical bug is the shell form of `CMD`: the shell is process 1 and doesn't pass the signal on, so every deployment cuts running requests. Process 1 also ignores SIGTERM if the program has no handler. So: exec form, and a handler or a server that has one."

**Marks.**

- **2:** "SIGKILL is stronger".
- **3:** catchable or not, and the grace period.
- **4:** process 1, plus the short delay before a pod stops, because the load balancer still sends requests.

**Follow-ups.**

- *"Exit code 137?"* 128 + 9, SIGKILL: often the memory limit.

**Read again:** `week3_infra/05_unix.md` §1.3, `week3_infra/01_docker.md` §3.6

</details>

<details markdown="1">
<summary><strong>61. "The server is slow"</strong></summary>

**Model answer.** "First I make it precise: what is slow, for whom, since when, and what changed? A look at the latest deployment often ends the search. Then from outside to inside. Metrics: is it p99 or everything, one endpoint or all? If one trace shows the time in the database, I go there. On the machine: `uptime` against the number of cores, `vmstat 1` to see whether it computes, waits for the disk or swaps, `free -h`, `df -h`. Then the process: `py-spy dump` shows what each thread of a Python service is doing right now. Often the machine is idle and all threads wait for a connection from the pool. I change one thing at a time. If users suffer, a rollback comes before the explanation."

**Marks.**

- **2:** a list of commands.
- **3:** an order: clarify, narrow down, prove.
- **4:** low CPU with high latency means waiting; mitigation first; and an alert that would have found it earlier.

**Follow-ups.**

- *"The CPU is at 5 %, but requests take 10 seconds."* It waits: the pool, locks, or an external service without a timeout.

**Read again:** `week3_infra/05_unix.md` §3, `week2_python/08_profiling_performance.md` §5

</details>

---

## Section 5b — Architecture depth (25 min) ⚠️⚠️ *CV claims — expect these*

> **Run this section only after Week 5.** On the Day 28 diagnostic pass, skip it and note the gap.

45a. Your CV mentions Domain-Driven Design. What does that mean to you in practice? ⚠️
45b. **What is an aggregate?** ⚠️⚠️ *(The definitional question. Consistency boundary, one-per-transaction.)*
45c. Give me an invariant that belongs inside a Payment aggregate — and one that deliberately shouldn't. Why?
45d. What's a bounded context? Why can't there be one universal Customer model?
45e. Why is a bounded context a better service boundary than a technical layer?
45f. What's an Anticorruption Layer? Have you built one? ⚠️
45g. Entity vs value object. Why must value objects be immutable?
45h. **Explain hexagonal architecture.** What's a port, what's an adapter? ⚠️⚠️
45i. Driving vs driven — which does the application implement and which does it define?
45j. **Where do the port interfaces live, and why does it matter?** ⚠️
45k. What's the difference between hexagonal, clean, and onion architecture? ⚠️
45l. How do you stop the architecture decaying? What's a fitness function?
45m. What does this architecture cost, and when would you not use it? ⚠️
45n. What's an anemic domain model? Have you written one?
45o. Which GoF patterns are redundant in Python?
45p. Walk me through the refactoring project on your GitHub. ⚠️ *(3 min, rehearsed)*
45q. Tell me about an architectural decision you regret.
45r. How do you get refactoring prioritised when the roadmap is full?

### Answers to Section 5b

Open each one only after you have answered aloud.

<details markdown="1">
<summary><strong>45a. DDD in practice</strong></summary>

**Model answer.** "For me it means that the code uses the words and the rules of the business. In payments, `void`, `refund` and `reversal` are three operations with different rules, not one `cancel()` with a flag. Two halves: the strategic part finds the areas in which one model holds, and the tactical part writes the code inside, with aggregates and value objects. At Bold I led refactoring work in that direction. The starting point was ____ *(for example: payment rules mixed with AWS calls)*, and we ____ *(the first boundary, and what changed)*. And I wouldn't use it for a simple admin tool."

**Marks.**

- **2:** a list of patterns.
- **3:** language and boundaries first, with one example.
- **4:** says when it's not worth it, and tells a real step from work.

**Follow-ups.**

- *"Who defined the terms?"* The people from the business, in conversations: ____. If it was only developers, say that and what you'd do better.

**Read again:** `week5_architecture/01_ddd_strategic.md` §1–2

</details>

<details markdown="1">
<summary><strong>45b. What is an aggregate?</strong></summary>

**Model answer.** "A consistency boundary. It's a group of objects with one root, and changes go only through the root, which protects the rules that must hold at every commit. One transaction changes one aggregate. Everything between aggregates follows later, through events. Example: `Payment` with its captures. The rule 'captures never exceed the authorization' needs both in one transaction, so they're one aggregate. The size is a trade-off: too large, and requests wait for each other; too small, and a rule falls between two transactions."

**Marks.**

- **2:** "a group of related objects".
- **3:** consistency boundary, root, one per transaction, example.
- **4:** connects it to locks and contention, and to the version check on saving.

**Follow-ups.**

- *"Two requests load the same aggregate?"* The aggregate alone doesn't stop them. A version column or `FOR UPDATE` does.
- *"Two aggregates must change together?"* First ask whether they really must. Then an event through the outbox, or the boundary is wrong.

**Read again:** `week5_architecture/02_ddd_tactical.md` §2

</details>

<details markdown="1">
<summary><strong>45c. An invariant inside, and one outside</strong></summary>

**Model answer.** "Inside: the sum of captures is never larger than the authorized amount. If two requests break it for one second, money is wrong, so it must hold at each commit. Outside, deliberately: the daily total of the merchant. If it were in the same transaction, every payment of a large merchant would wait for the same row. A total that's two seconds late hurts nobody. The question I ask is: what does it cost if this is wrong for a moment?"

**Marks.**

- **2:** only the inner one.
- **3:** both, with reasons.
- **4:** the question about the cost, and the contention with a number: 20 ms per transaction allow at most 50 payments per second for that merchant.

**Follow-ups.**

- *"And a daily *limit* that must not be exceeded?"* Then it's a real rule. Options: a separate aggregate that reserves amounts, or accept a small overshoot and check afterwards. The business decides.

**Read again:** `week5_architecture/02_ddd_tactical.md` §2.6–2.7

</details>

<details markdown="1">
<summary><strong>45d. Bounded context, and no universal Customer</strong></summary>

**Model answer.** "A bounded context is the area in which a word has exactly one meaning. For support, a customer is a person with tickets. For billing, it's a company with a tax number and payment terms. For risk, it's a score and a history. One class for all of them gets 60 fields, most of them empty in each case, and every change needs three teams. So each context has its own small model, and they share only an ID and agreed messages."

**Marks.**

- **2:** "a module" or "a microservice".
- **3:** one meaning per context, with the example.
- **4:** how to find the borders: listen for a change of words, of responsibility and of rules.

**Follow-ups.**

- *"Isn't that duplicate data?"* Some values are copied on purpose. One context owns each fact, and the others receive it.

**Read again:** `week5_architecture/01_ddd_strategic.md` §3

</details>

<details markdown="1">
<summary><strong>45e. Bounded context against technical layer as service boundary</strong></summary>

**Model answer.** "Because a change in the business usually stays inside one context. 'Refunds need an approval' is one service. If I split by layers, a UI service, a logic service and a data service, the same change touches all three, and I must deploy them together. That's a distributed monolith: the cost of the network without the independence. The rule of thumb: what changes together belongs together."

**Marks.**

- **2:** "because DDD says so".
- **3:** follows one change through both designs.
- **4:** the signs of a distributed monolith, and that a context can also be a module, not always a service.

**Follow-ups.**

- *"One service per aggregate?"* Usually too small. A context normally has several aggregates.

**Read again:** `week5_architecture/01_ddd_strategic.md` §3.6, `tooling/09_monolith_microservices.md` §2.4

</details>

<details markdown="1">
<summary><strong>45f. Anticorruption Layer</strong></summary>

**Model answer.** "A translation layer that protects my model from somebody else's. At Headcount365 the middleware connected HR and finance systems of different vendors. Each has its own names, codes and errors. The middleware was vendor-agnostic: ____ *(for example: one adapter per vendor translated into our own model, and the core knew only that)*. The difficult part isn't renaming fields but *meaning*: 'inactive' at one vendor can be 'on leave' at another. For example ____ *(one real quirk)*. The test for whether it leaks: search for a vendor's name in the core."

**Marks.**

- **2:** "an adapter".
- **3:** the purpose, and the project.
- **4:** a concrete difference in meaning, and the price: mapping code and tests with real payloads.

**Follow-ups.**

- *"When would you not build one?"* If the other model is good and stable, I'd simply use it. That's called conformist.

**Read again:** `week5_architecture/01_ddd_strategic.md` §5.6

</details>

<details markdown="1">
<summary><strong>45g. Entity against value object</strong></summary>

**Model answer.** "An entity has an identity that survives changes: payment 42 is the same payment after a refund. I compare by ID. A value object is only its values: 10 francs are 10 francs. I compare by content. It must be immutable because it's shared: if two payments refer to the same `Money` object and one changes it, the other changes too, without any check. With an immutable object, a change is a new object. It also validates once, at creation, so everybody who receives a `Money` can trust it. In Python: `@dataclass(frozen=True)`."

**Marks.**

- **2:** identity against values.
- **3:** sharing as the reason for immutability.
- **4:** validation at creation, use as dictionary key, and typed IDs.

**Follow-ups.**

- *"Is an address an entity?"* It depends on the context. For delivery it's a value; for a land registry, it has an identity.

**Read again:** `week5_architecture/02_ddd_tactical.md` §1

</details>

<details markdown="1">
<summary><strong>45h. Hexagonal architecture</strong></summary>

**Model answer.** "The application with its business rules is inside, technology is outside, and the dependencies in the code point inwards. A **port** is an interface that belongs to the application: 'I need to store payments'. An **adapter** connects a port to a technology: PostgreSQL, or an in-memory version for tests. There are two kinds: adapters that call the application, such as an HTTP controller, and adapters that the application calls, such as a repository. The gain: I can test rules without infrastructure, and one use case can serve an API and a queue worker. The price: mapping code."

**Marks.**

- **2:** "layers".
- **3:** port, adapter, direction, one example of each side.
- **4:** the price, and how it's enforced.

**Follow-ups.**

- *"Where does the transaction belong?"* The application service begins and ends it, through a port. The domain doesn't know about it.
- *"Why a hexagon?"* Only to show several equal sides. The number six has no meaning.

**Read again:** `week5_architecture/03_hexagonal_clean_onion.md` §2–3

</details>

<details markdown="1">
<summary><strong>45i. Driving against driven</strong></summary>

**Model answer.** "Driving adapters start something: an HTTP request, a command, a message. The application *implements* the driving port; the use case `CapturePayment` is that interface. Driven adapters are used by the application: database, acquirer, clock. Here the application only *defines* the port, and the adapter implements it. A memory aid: who starts the conversation?"

**Marks.**

- **2:** the wrong way round, or only the names.
- **3:** both sides with an example, and who implements what.
- **4:** a message broker can be both: the consumer is driving, the publisher is driven.

**Follow-ups.**

- *"Is a scheduler driving or driven?"* Driving: it starts the use case.

**Read again:** `week5_architecture/03_hexagonal_clean_onion.md` §2.2

</details>

<details markdown="1">
<summary><strong>45j. Where do the ports live?</strong></summary>

**Model answer.** "With the code that needs them: in the domain or application package, not in `infrastructure/`. If the interface lies beside the PostgreSQL code, the core must import from there, and the dependency points outwards again. I'd have added a layer and inverted nothing. The interface also gets another language: in the domain it says `get(payment_id)`, beside the database it tends to become `execute(query)`."

**Marks.**

- **2:** "in a folder for interfaces".
- **3:** in the core, because of the direction of imports.
- **4:** the difference between having an interface and inverting a dependency, and how a tool checks it.

**Follow-ups.**

- *"Domain or application?"* A repository that the domain talks about: domain. Transaction and event publishing: often application. It matters little, as long as both are inside.

**Read again:** `week5_architecture/03_hexagonal_clean_onion.md` §3.1, §3.4

</details>

<details markdown="1">
<summary><strong>45k. Hexagonal, Clean or Onion?</strong></summary>

**Model answer.** "The same idea with a different emphasis, and I'd say that directly. All three put the business rules in the centre and let dependencies point inwards. Hexagonal has the best words: port and adapter, two sides. Onion draws the rings inside the core: domain model, domain services, application services. Clean Architecture names four rings, states the dependency rule most strictly, and wants the folders to show the business and not the framework. In a project I take the vocabulary the team knows. What matters is that one check in CI protects the direction."

**Marks.**

- **2:** tries hard to find big differences.
- **3:** the common core, and one emphasis each.
- **4:** doesn't make a religion of it; turns to the rule that can be checked.

**Follow-ups.**

- *"And the classic three layers?"* There, the logic depends on the data layer below. That's exactly the arrow that the three turn round.

**Read again:** `week5_architecture/03_hexagonal_clean_onion.md` §4

</details>

<details markdown="1">
<summary><strong>45l. How do you stop the decay?</strong></summary>

**Model answer.** "With checks that run by themselves. A *fitness function* is an automatic test for a property of the architecture. The first one I'd add: `import-linter` in CI, with the contract 'domain imports nothing from infrastructure'. Others: a limit on the number of queries per request, a time limit for the test suite, no cycles between modules. In old code there are violations already, so I record today's list and forbid only new ones, and the list may only get shorter. Documents and reviews help too, but only a red build works on a Friday evening."

**Marks.**

- **2:** "code reviews".
- **3:** the concept, with a concrete rule in CI.
- **4:** how to introduce it in existing code.

**Follow-ups.**

- *"The build is red, and the deadline is today."* An exception with a ticket and an owner, visible in the file. Not switching off the check.

**Read again:** `week5_architecture/06_architecture_practices.md` §4

</details>

<details markdown="1">
<summary><strong>45m. What does it cost, and when not?</strong></summary>

**Model answer.** "Mapping between database rows and domain objects, more files, more jumps while reading, and time until new people understand it. For a small service with forms and few rules, I'd use Django as it comes and be faster. It's worth it with real rules, several entry points, or external systems that change. I also wouldn't introduce it everywhere at once: one use case, one port, at the place that hurts most."

**Marks.**

- **2:** no cost, or "it takes longer".
- **3:** concrete costs, and a case against it.
- **4:** a threshold and a gradual start.

**Follow-ups.**

- *"The team finds it too complicated."* I'd listen, because they may be right. One example side by side, with the test before and after, is a better argument than theory.

**Read again:** `week5_architecture/03_hexagonal_clean_onion.md` §6

</details>

<details markdown="1">
<summary><strong>45n. Anemic domain model</strong></summary>

**Model answer.** "Classes that contain only data, while the rules are in services around them. `payment.status = 'voided'` can be written anywhere, so each service must remember the check, and one forgets it. The repair is to move the rule to the data: `payment.void()` checks the state and raises an error. Yes, I've written it; it's the natural result of putting everything into Django models and service functions. For simple CRUD that's fine. It becomes a problem when the same check exists in three places." Keep the personal sentence only if it's true.

**Marks.**

- **2:** the definition.
- **3:** the danger with an example, and the repair.
- **4:** honest about own code, and says when it's acceptable.

**Follow-ups.**

- *"Isn't logic in Django models the same as a rich model?"* Partly. The rules are at the right place, but they're tied to the database, so tests need it.

**Read again:** `week5_architecture/02_ddd_tactical.md` §5.6

</details>

<details markdown="1">
<summary><strong>45o. Redundant patterns (asked again)</strong></summary>

**Model answer.** This is question 44 in another section. Interviewers do repeat a question to see whether the answer is stable. Give the short version: "Strategy and Command are functions, Iterator is `yield`, Singleton is a module, Visitor is `singledispatch`. Adapter, Facade, Repository and Outbox stay useful, because they solve a problem of structure and not a missing feature of the language." Then add something new: "In the refactoring project I use Adapter and Repository, and Strategy only as a function."

**Marks.**

- **2:** other examples than before, or hesitation.
- **3:** the same content, shorter.
- **4:** connects it to code you've written.

**Follow-ups.**

- *"Which pattern do people overuse in Python?"* Abstract factories and classes with one method. A function would do.

**Read again:** `week5_architecture/05_design_patterns.md` §1–3

</details>

<details markdown="1">
<summary><strong>45p. The refactoring project</strong></summary>

**Model answer.** "It's an exercise I built: a payment service, refactored from a deliberately bad start. One class opened its own database connection, called the acquirer directly and kept money as floats. First I wrote characterization tests to record the behaviour; they showed a real bug: with floats, the third capture of 0.10 on an authorization of 0.30 was refused. Then, one commit at a time: a `Money` value object, the `Payment` aggregate with all rules, ports in the domain package, an application service, and fakes. The result: 18 tests for the business rules in a few hundredths of a second, without a database or mocks, and `import-linter` protects the direction. The cost is mapping code. For a CRUD service I wouldn't do it."

Adapt every sentence to what your commits show.

**Marks.**

- **2:** describes the folders.
- **3:** before, steps, result, in three minutes.
- **4:** names the cost and a remaining weakness: the reference asks the acquirer for the money *before* the aggregate checks the limit.

**Follow-ups.**

- *"Why not a rewrite?"* On a live system I must be able to stop after every step. The commits show that way of working.
- *"What would you add next?"* The order bug above, then an outbox instead of publishing directly.

**Read again:** `week5_architecture/07_refactoring_project.md` §6

</details>

<details markdown="1">
<summary><strong>45q. An architecture decision you regret</strong></summary>

**Model answer.** *Fallback from your projects:* "In my cellular-automata framework I let a cell carry named numbers next to its state, for physical quantities. It looked flexible. It made every method signature more complicated and caused a real bug, and none of my published automata uses it for a calculation. Today I'd wait for a second real case before I build an extension point." *Work version:* "At ____ I decided ____, because ____. It cost ____. I noticed it when ____. We changed ____, and since then I ____."

**Marks.**

- **2:** no regret, or somebody else's decision.
- **3:** a real decision, its cost, what you learned.
- **4:** also what *signal* you missed, and what is different in your way of working now.

**Follow-ups.**

- *"Why did nobody stop you?"* An honest answer about the review: ____. For the project: nobody reviewed it, which is part of the lesson.

**Read again:** `projects/02_pycellslib.md` §6, `week4_architecture/05_leadership_star.md` §3

</details>

<details markdown="1">
<summary><strong>45r. Getting refactoring prioritised</strong></summary>

**Model answer.** "I don't argue with beauty. I translate: how much longer do features in this area take, how many incidents come from it, which planned feature needs this border anyway? Then I attach the work to a feature that touches the same code, in small steps, instead of asking for a refactoring project that competes with features and loses. For larger parts I show a calculation: two weeks now, a day saved per new vendor. And I accept a no, but the debt and its condition for repayment are written down."

**Marks.**

- **2:** "I explain that it's important."
- **3:** business language, and work in small steps.
- **4:** a number, a trade, and what you did when the answer was no.

**Follow-ups.**

- *"Your manager says: no time, ever."* I make the cost visible for a month, for example the hours lost in this module, and ask again with the data.

**Read again:** `week5_architecture/06_architecture_practices.md` §5.5–5.6

</details>

---

## Section 6 — Process and testing (15 min)

62. Unittest vs pytest — pros and cons.
63. Integration test vs E2E test — what's the difference and when do you use each?
64. What's the right code coverage target? ⚠️ *(trap question)*
65. Stub vs mock vs fake. When does asserting on mocks become a problem?
66. Describe TDD and tell me honestly how you use it.
67. What methodologies have you worked with?
68. **What is Waterfall, and when is it the right choice?** ⚠️
69. Scrum vs Kanban — and what does a WIP limit actually accomplish?
70. What are the DORA metrics?

### Answers to Section 6

Open each one only after you have answered aloud.

<details markdown="1">
<summary><strong>62. unittest or pytest?</strong></summary>

**Model answer.** "pytest, nearly always. A test is a function with a plain `assert`, and the failure shows both values. Fixtures are the main reason: a test names what it needs, fixtures can use each other, and the scope decides whether a database container starts once per run or once per test. `parametrize` turns twelve similar tests into a table. The advantage of `unittest`: it's in the standard library, and the structure with classes is familiar from other languages. pytest runs `unittest` tests too, so a change can be gradual."

**Marks.**

- **2:** "pytest is shorter".
- **3:** fixtures, parametrize, and one advantage of `unittest`.
- **4:** the disadvantage of pytest: fixtures from `conftest.py` can hide where a value comes from.

**Follow-ups.**

- *"How do you clean up in a fixture?"* Code after `yield`; it runs even when the test fails.

**Read again:** `week4_architecture/03_testing.md` §4

</details>

<details markdown="1">
<summary><strong>63. Integration test or E2E test?</strong></summary>

**Model answer.** "An integration test checks *one* component with *one* real dependency, for example my repository against a real PostgreSQL in a container. It finds what a fake can't show: wrong SQL, constraints, locks. An E2E test goes through the whole running system like a user: create a payment, capture it, see the webhook. It proves that the parts fit together, but it's slow, fails for many reasons and doesn't say where. So: many unit tests, integration tests for every adapter, and E2E only for the few paths that must never break."

**Marks.**

- **2:** "E2E is bigger".
- **3:** what each one finds, and how many.
- **4:** contract tests as a cheaper replacement for many E2E tests between services.

**Follow-ups.**

- *"Where do you mock the acquirer?"* In integration tests at the HTTP level. For E2E, its sandbox or a simulator that also delays and drops answers.

**Read again:** `week4_architecture/03_testing.md` §2

</details>

<details markdown="1">
<summary><strong>64. The right coverage target</strong></summary>

**Model answer.** "I don't believe in one number as a target. Coverage shows which code was *never* run, and that's useful. It doesn't show that a result was checked: a test without an assertion gives coverage too. If a number becomes the goal, people write tests for the number. What I'd do: measure branch coverage, don't let it fall, look at the coverage of *changed* lines in a review, and demand near complete coverage for the payment rules, but not for glue code. To see whether tests really catch errors, mutation testing on the critical module."

**Marks.**

- **2:** "80 percent".
- **3:** signal, not target, with the reason.
- **4:** branch coverage, new code, mutation testing, and different demands by risk.

**Follow-ups.**

- *"Management wants a number."* Then a floor that only rises, and a second number that matters more: defects found after the release.

**Read again:** `week4_architecture/03_testing.md` §5

</details>

<details markdown="1">
<summary><strong>65. Stub, mock, fake</strong></summary>

**Model answer.** "A stub gives prepared answers: the exchange rate is 0.95. A mock expects calls and fails if they don't come. A fake is a small working implementation, such as a repository with a dictionary. Asserting on mocks becomes a problem when the test repeats the implementation: 'calls `save` once with these arguments'. Then every refactoring breaks tests, although the behaviour is right, and a wrong mock hides a real error. I check results and state, and I check calls only when the call *is* the behaviour: exactly one refund was sent to the acquirer."

**Marks.**

- **2:** uses "mock" for everything.
- **3:** the three, and the problem.
- **4:** the one legitimate case, and `create_autospec` against wrong method names.

**Follow-ups.**

- *"How do you keep a fake honest?"* Run the same tests against the fake and the real repository.

**Read again:** `week4_architecture/03_testing.md` §3

</details>

<details markdown="1">
<summary><strong>66. TDD, honestly</strong></summary>

**Model answer.** "Red: a test that fails for the right reason. Green: the least code that passes. Refactor: improve it, with the tests as a net. How I use it: for clear rules with inputs and outputs, and for every bug, where I first write the test that shows it. When I don't know the shape of the solution yet, I try something first, and then write the tests. What I hold to is that the tests exist before the pull request. The main gain for me is the design: if a test is hard to write, the code has too many dependencies." Change it to your real habits.

**Marks.**

- **2:** claims to do it always.
- **3:** the cycle, and an honest limit.
- **4:** the effect on the design, with an example.

**Follow-ups.**

- *"A colleague writes tests afterwards. A problem?"* Not if they can fail. I'd check that in the review: break the code and see whether a test turns red.

**Read again:** `week4_architecture/03_testing.md` §7

</details>

<details markdown="1">
<summary><strong>67. Which methodologies have you worked with?</strong></summary>

**Model answer.** "Mostly Scrum and Kanban. At Bold we ____ *(plan in sprints?)*, and next to that there's the support rotation, which is closer to Kanban: work arrives unplanned, so it helps to limit how much is open. Scrum helps when work can be planned in batches and somebody wants to see progress regularly. Kanban fits interrupts. More important than the name are short feedback loops: does the retrospective change something, is the build fast, do we release often?" Check the details against your team.

**Marks.**

- **2:** "Agile".
- **3:** both, with when they fit.
- **4:** a real change that came out of a retrospective: ____.

**Follow-ups.**

- *"Something in the middle of the sprint is urgent."* A production problem goes first, and we decide openly what drops out.

**Read again:** `week4_architecture/04_sdlc_methodologies.md` §2, §4

</details>

<details markdown="1">
<summary><strong>68. Waterfall</strong></summary>

**Model answer.** "Phases one after the other: requirements, design, implementation, test, operation, each signed off before the next. It fails for most software because the first real feedback comes at the end, when changes are most expensive. It's right when requirements are really stable and changing is expensive anyway: a fixed-price contract, ordered hardware, or work where evidence and sign-off are demanded. Two details: Royce, who's cited as the inventor in 1970, called the pure form risky. And safety standards such as IEC 62304 demand documents and evidence, but not Waterfall."

**Marks.**

- **2:** "old and bad".
- **3:** the phases, the weakness, and a legitimate case.
- **4:** Royce, the standards, or a mix: fixed milestones outside, short cycles inside.

**Follow-ups.**

- *"The customer insists on a fixed scope and price."* A clear process for changes, and early partial deliveries, so that misunderstandings show in month one.

**Read again:** `week4_architecture/04_sdlc_methodologies.md` §1

</details>

<details markdown="1">
<summary><strong>69. Scrum, Kanban and the WIP limit</strong></summary>

**Model answer.** "Scrum works in fixed periods with a goal, and measures at the end. Kanban is a continuous flow with a limit on work in progress. What does the limit do? Little's law: time per item = items in progress divided by items finished per week. With 12 open and 4 finished per week, each takes three weeks; with 6 open, one and a half. People also switch less, and it becomes visible where work stops: if the review column is full, nobody starts something new, they review."

**Marks.**

- **2:** "Kanban has a board".
- **3:** the difference, and shorter times.
- **4:** the calculation, and that the bottleneck becomes visible.

**Follow-ups.**

- *"Isn't it bad if somebody has nothing to do?"* A short pause costs less than ten half-finished tasks. And there's something to do: help at the full column.

**Read again:** `week4_architecture/04_sdlc_methodologies.md` §2.2–2.3

</details>

<details markdown="1">
<summary><strong>70. DORA metrics</strong></summary>

**Model answer.** "They measure how well a team delivers. Throughput: how often we deploy, how long a change takes from commit to production, and how quickly we recover from a failed deployment. Instability: how many deployments cause a failure, and the rework rate, which counts unplanned deployments to repair something. Older articles show only four, without the rework rate, and count recovery as stability. The main finding is that speed and stability go together, because small changes are easier to check and to take back. I'd use them to see our own trend, not to compare teams, because then people optimise the number."

**Marks.**

- **2:** two of them.
- **3:** the original four, with speed and stability.
- **4:** the fifth, the finding, and the danger of a target.

**Follow-ups.**

- *"Which one first?"* Lead time, because it shows where changes wait: usually in the review or in the test.

**Read again:** `week4_architecture/04_sdlc_methodologies.md` §3.6, `week3_infra/04_cicd.md` §1.4

</details>

---

## Section 7 — Behavioural (20 min) ⚠️⚠️

71. Tell me about a technical decision you drove that others initially disagreed with. ⚠️
72. Describe a conflict with a colleague and how you resolved it. ⚠️
73. How do you proceed when requirements are unclear or missing? ⚠️
74. Walk me through how you chose a technology for a project. What did you reject? ⚠️
75. Tell me about a production incident you handled.
76. What do you look for in a code review? How do you deliver hard feedback? ⚠️
77. Tell me about a significant mistake you made. ⚠️
78. How have you mentored someone?
79. Why are you leaving your current role?
80. **What questions do you have for me?** ⚠️ *(Scored. Have five.)*

### Answers to Section 7

Open each one only after you have answered aloud.

<details markdown="1">
<summary><strong>71. A decision that others disagreed with at first</strong></summary>

**Model answer.** *Use story 1, the refactoring at Bold, and fill the blanks.* "The problem was ____ *(for example: payment rules mixed with AWS calls, so that a test needed mocked services)*. I suggested ____ *(for example: separating the rules step by step, not a rewrite)*. The objection was ____ *(for example: features have priority)*, and it was fair. So I proposed one boundary, ____, together with a feature that touched that code anyway. We compared ____ *(tests before and after)*. The team then ____. What I'd do differently: ____."

**Marks.**

- **2:** "I convinced them", without their argument.
- **3:** their objection in fair words, a small trial, a result.
- **4:** what you changed in your own proposal because of them.

**Follow-ups.**

- *"What if they had still said no?"* I'd have written down the risk and supported the decision. And asked again when the next incident or feature showed the cost.
- *"What does that colleague say about it today?"* Prepare an honest sentence: ____.

**Read again:** `week4_architecture/05_leadership_star.md` §3 (story 1)

</details>

<details markdown="1">
<summary><strong>72. A conflict with a colleague</strong></summary>

**Model answer.** *There's no event in this program; choose a real one.* "We had to decide ____. A colleague wanted ____, I wanted ____. I first repeated their reason in my words, to be sure that I understood: ____. We agreed on the goal and disagreed about ____ *(a risk, a cost)*. So we agreed on a test: ____, with the result that would decide it. It showed ____, and we did ____. We still work well together; ____."

**Marks.**

- **2:** you were right, they were wrong.
- **3:** their view presented fairly, and a method instead of a fight.
- **4:** you changed your mind about something, and can say what.

**Follow-ups.**

- *"And if it's personal, not technical?"* A talk in private, soon, about one concrete situation and its effect, without judging the person. A manager comes later, and openly.

**Read again:** `week4_architecture/05_leadership_star.md` §3 (story 2)

</details>

<details markdown="1">
<summary><strong>73. Unclear or missing requirements</strong></summary>

**Model answer.** "I first sort: what's unknown, and what happens if we guess wrong? If it's easy to change, I make an assumption, write it down, tell the others, and start. If it's expensive to change, such as a data model or a public API, I ask until it's clear. At Headcount365 I integrated ____ *(kind of vendor)*, and its documentation didn't say ____ *(one real gap)*. I tested it in ____, and ____ *(for example: the vendor code sat behind an adapter, so a wrong assumption stayed in one place)*. I also show something early: people react better to an example than to a question."

**Marks.**

- **2:** "I ask the product manager."
- **3:** sorts by the cost of being wrong, with an example.
- **4:** assumptions in writing, and how you noticed a wrong one.

**Follow-ups.**

- *"Nobody answers your questions."* I write my assumption with a date: "without an answer by Thursday I'll do X". That usually brings the answer.

**Read again:** `week4_architecture/05_leadership_star.md` §3 (story 3)

</details>

<details markdown="1">
<summary><strong>74. Choosing a technology</strong></summary>

**Model answer.** "At Guane we had FastAPI with Celery and RabbitMQ for slow work behind an API. I ____ *(chose / evaluated / inherited)* it. The way I'd decide today: criteria first. What does the team know, who operates it at night, which guarantees do we need, what does it cost? The options would be RabbitMQ, a managed queue, or Kafka. I'd reject Kafka here: background jobs rarely need replay, and it's a lot to operate. RabbitMQ gives routing and retries. On a cloud I'd look at the managed queue first. The weak point of our solution was ____."

**Marks.**

- **2:** "it's modern and fast".
- **3:** criteria, alternatives, a reason for the rejection.
- **4:** what would change the decision, and what turned out wrong.

**Follow-ups.**

- *"And if you inherited it?"* Say so, and answer the better question: would I choose it again?

**Read again:** `week4_architecture/05_leadership_star.md` §3 (story 4), `week4_architecture/02_pubsub_messaging.md` §4.6

</details>

<details markdown="1">
<summary><strong>75. A production incident</strong></summary>

**Model answer.** *Tell it as a timeline, with your own facts.* "I was on call at Bold when ____ *(alert or report)*. The effect: ____ couldn't ____. First I checked how large it was and told ____. The quickest safe way to stop it was ____ *(rollback, flag, hotfix)*, after ____ minutes. Then I looked for the cause: ____ pointed to ____. Because it was about payments, we also checked which ones were left in a wrong state, with ____, and corrected ____. Afterwards we wrote it down without blame and added ____, so that this would now ____."

**Marks.**

- **2:** "I found the bug and fixed it."
- **3:** mitigation before cause, times, and a lasting change.
- **4:** the check of the affected payments, and why no alert had seen it before.

**Follow-ups.**

- *"How did you know that it was really over?"* The number that showed the problem was normal again for ____, and a test case went through.
- *"What was your own mistake in it?"* Have one: too late to inform, too long on one theory: ____.

**Read again:** `week4_architecture/05_leadership_star.md` §3 (story 5), `week4_architecture/04_sdlc_methodologies.md` §3.5

</details>

<details markdown="1">
<summary><strong>76. Code review and hard feedback</strong></summary>

**Model answer.** "In this order: does it solve the right problem? Is it correct in the difficult cases, errors, retries, two requests at once, money? Would the tests fail if the code were wrong? Will somebody understand it in a year? Style is for tools. In my comments I separate what blocks from what I only suggest, and I explain with an example: 'if this message comes twice, we'd refund twice'. If the whole approach is wrong, I don't write forty comments. I talk to the person the same day, in private, say what's good, and offer to sketch another way together. One review that mattered: ____."

**Marks.**

- **2:** "clean code and conventions".
- **3:** the order, and blocking against optional.
- **4:** a real catch, and what you do when *your* code gets hard feedback.

**Follow-ups.**

- *"The author disagrees."* I ask for the case in which my worry can't happen. If there is one, I was wrong. If we stay stuck, a third person decides quickly.

**Read again:** `week4_architecture/05_leadership_star.md` §3 (story 7), `career/05_take_home_and_code_review.md` §10

</details>

<details markdown="1">
<summary><strong>77. A significant mistake</strong></summary>

**Model answer.** *Prefer a real one from work:* "In ____ I ____ *(the mistake in one sentence, with 'I')*. I noticed it when ____, and I told ____ within ____. The cost was ____. I limited it by ____. 'Being more careful' isn't a repair, so I ____ *(test, constraint, check in CI)*." *Fallback:* "In my comics translator I built five steps in a row and could only judge the final picture. So I couldn't say which step was bad. Today I'd label fifty pages first and measure every step."

**Marks.**

- **2:** a hidden strength ("I care too much").
- **3:** a real mistake, told quickly, with a repair.
- **4:** the repair is in the system, and you can say whether it has worked since.

**Follow-ups.**

- *"Why did nobody notice?"* Speak about the missing check, not about people.

**Read again:** `week4_architecture/05_leadership_star.md` §3 (story 8)

</details>

<details markdown="1">
<summary><strong>78. How you've mentored</strong></summary>

**Model answer.** "At Team International I mentored junior developers in the Python Studio. One of them ____ *(one concrete difficulty, no name)*. I first watched how they worked and saw that the real problem was ____. We worked together ____ *(how often)*: they had the keyboard, and I asked what they expected before they ran the code. After ____ they could ____ alone. I learned that ____." The method is a suggestion; tell the one that you used.

**Marks.**

- **2:** "I answered their questions."
- **3:** one person, one problem, a visible result.
- **4:** something you tried that didn't work, and what you changed.

**Follow-ups.**

- *"And somebody who doesn't improve?"* First ask whether the task or my way of explaining is the problem. Then a clear, kind conversation about what is missing, with the manager informed.

**Read again:** `week4_architecture/05_leadership_star.md` §3 (story 6)

</details>

<details markdown="1">
<summary><strong>79. Why are you leaving?</strong></summary>

**Model answer.** "I've learned a lot at Bold about running payments in production. The next step I want is ____ *(true for you: scope, scale, ownership)*, and I'm relocating to Bern, so it's the right moment to look for it here. What attracted me to you is ____." One good thing about the present, then where you're going. Nothing negative, even if they ask twice.

**Marks.**

- **2:** complaints about people, processes or pay.
- **3:** forward-looking and short.
- **4:** connects to something specific in this job.

**Follow-ups.**

- *"You've been there only a short time."* Be factual: the move is the reason, and you're looking for a place to stay.
- *"Would you stay if they made an offer?"* "It isn't about the offer; it's about the move and the kind of work."

**Read again:** `week4_architecture/05_leadership_star.md` §4.3

</details>

<details markdown="1">
<summary><strong>80. Your questions for us</strong></summary>

**Model answer.** Have five and ask two or three. "What would make someone in this role clearly successful after six months?" · "How are technical decisions made here, and do you write them down?" · "What did your last postmortem change?" · "How often do you deploy, and what stops you from deploying more often?" · "What's the largest problem this team has in the next year?" Then *listen*, and ask one more question about the answer. That's the part that shows interest.

**Marks.**

- **2:** "No, everything is clear", or only holidays and salary.
- **3:** two good questions.
- **4:** a follow-up that uses what they said earlier in the conversation.

**Follow-ups.**

- *"Which answers should worry you?"* "We don't really have incidents", no example of a changed decision, or different answers from different people.

**Read again:** `week4_architecture/05_leadership_star.md` §4.4

</details>

---

# Score Sheet

**First each question, then the section.** Give every question a mark from 1 to 4 with the list in its answer block. Take one mark off (but not below 1) if you needed more than three minutes or stopped in the middle. The mark of the section is the *median*: sort the marks and take the middle one. A single brilliant answer doesn't hide three gaps, and one accident doesn't ruin the section. Then write down the two questions with the lowest marks. They're your work for the next days.

Rate each **section** 1–4 using EPAM's own scale:

| | Meaning |
|---|---|
| **1** | Novice — significant gaps, couldn't answer core questions |
| **2** | Intermediate — knows the concepts, thin on depth and trade-offs |
| **3** | Strong — fluent, gives trade-offs, connects to real experience |
| **4** | Expert — teaches the interviewer something; anticipates follow-ups |

Which questions belong to which row: Python Core 4–17 · Databases 18–34 · Architecture / Pub-Sub 35–45 · DDD / Hexagonal / SOLID 43 and 45a–45r · Docker 46–48 · Cloud / AWS 53–56 · DevOps / IaC 49–52 and 57–59 · Unix / Networks 60–61 · Testing 62–66 · SDLC 67–70 · Leadership 1–3 and 71–80.

| Section | Previous | Target | Attempt 1 (day 28) | Attempt 2 (day 35) |
|---|---|---|---|---|
| Python Core | 3 | **4** | ___ | ___ |
| Databases | **2** | **3–4** | ___ | ___ |
| Architecture / Pub-Sub | 2 | **3–4** | ___ | ___ |
| **DDD / Hexagonal / SOLID** | 2 | **4** ⚠️ | *(skip)* | ___ |
| Docker | 1 | **3** | ___ | ___ |
| Cloud / AWS | 1 | **3** | ___ | ___ |
| DevOps / IaC | 1 | **2–3** | ___ | ___ |
| Testing | 3 | **3–4** | ___ | ___ |
| SDLC / Methodologies | 1 | **3** | ___ | ___ |
| Leadership / Behavioural | 1 | **3** | ___ | ___ |
| Unix / Networks | N/A | **3** | ___ | ___ |
| **English fluency** | B2 | **C1** | ___ | ___ |

**The delta between the two attempts is the point.** (The day numbers belong to the seven-week plan in `00_START_HERE.md`. In `SEMESTER_PLAN.md` the mocks are on days 84, 106 and 110.) Run attempt 1 on day 28 as a diagnostic — it tells you where Week 5 and your remaining recall blocks should go. Run attempt 2 on day 35. If the numbers didn't move, the problem is rehearsal, not material.

### Also score yourself on delivery — this is where the "struggled" verdict came from

| | ✅ / ❌ |
|---|---|
| Did I lead with trade-offs rather than definitions? | |
| Did I connect abstract questions to my own systems, unprompted? | |
| Did I say "I don't know" cleanly where true, then reason from what I do know? | |
| Did I avoid filler, backtracking, and long silences? | |
| Did I ask clarifying questions before designing or coding? | |
| Did I finish answers rather than trailing off? | |

---

## Interpreting the result

**If Databases, Pub/Sub, or IaC scored below 3:** those are the three the interviewer named explicitly. Go back to those days and redo the rehearsal blocks — not the reading.

**If DDD/Hexagonal scored below 4:** this is the one section where 3 isn't good enough, because you claimed expertise rather than being assessed into a gap. Redo Days 30 and 31 (`week5_architecture/02_ddd_tactical.md`, `week5_architecture/03_hexagonal_clean_onion.md`), and make sure the refactoring repo is pushed — "here's the code" outranks any verbal answer.

**If a section scored well in writing but poorly out loud:** that's the actual pattern in your original feedback. The fix is repetition of *speaking*, not more study. Record, listen, re-record.

**If everything is 3+:** you've converted "meets the expectation" into a strong senior signal. The remaining work is keeping it warm — one section per day until the interview.

---

## The final 48 hours

- **Do not learn anything new.** Nothing you cram in two days will surface under pressure.
- Reread `CHEATSHEET.md` and `MY_STORIES.md` (your private file of prepared stories) only.
- Re-record the five highest-risk answers: ACID, CAP, GIL, Pub/Sub, IaC.
- Sleep. Fluency degrades faster with fatigue than knowledge does.
