PROMPT = """
LRU cache simulator.
solve(capacity, ops) -> list
  ops: list of ("get", key) or ("put", key, value). get returns the value or -1 and marks the key as most
  recently used; put inserts/updates and marks it most recently used; when size exceeds capacity, evict
  the least recently used key. Return the list of results of the get operations, in order.
Target: O(1) per operation. Build it twice: with OrderedDict, then with a dict + doubly linked list.
Interview follow-up: functools.lru_cache — what does it key on, why is it thread-safe-ish, what leaks?
"""
SIZES = [10_000, 100_000, 1_000_000]


def brute(capacity, ops):
    order, data, out = [], {}, []
    for op in ops:
        if op[0] == "get":
            k = op[1]
            if k in data:
                order.remove(k); order.append(k); out.append(data[k])
            else:
                out.append(-1)
        else:
            _, k, v = op
            if k in data:
                order.remove(k)
            data[k] = v; order.append(k)
            if len(order) > capacity:
                del data[order.pop(0)]
    return out


def gen(rng, n):
    keys = max(2, n // 3 if n > 30 else 5)
    ops = []
    for i in range(n):
        k = rng.randrange(keys)
        ops.append(("get", k) if rng.random() < 0.5 else ("put", k, i))
    return rng.randint(1, 4 if n < 30 else 1000), ops
