PROMPT = """
Sliding-window rate limiter (sliding log).
solve(times, limit, window) -> list[bool]
  times: non-decreasing request timestamps (ints, ms). A request at time t is accepted if fewer than
  `limit` ACCEPTED requests have timestamps in (t - window, t]. Rejected requests don't count.
  Return accepted/rejected for each request.
Target: O(n) total with a deque. Then compare in words: fixed window, sliding log, token bucket — memory per
key, burst behaviour at the window edge, and which one you'd put in Redis.
"""
SIZES = [10_000, 100_000, 1_000_000]


def brute(times, limit, window):
    acc, out = [], []
    for t in times:
        n = sum(1 for a in acc if t - window < a <= t)
        ok = n < limit
        out.append(ok)
        if ok:
            acc.append(t)
    return out


def gen(rng, n):
    t, times = 0, []
    for _ in range(n):
        t += rng.choice([0, 0, 1, 2, 5, 10, 50])
        times.append(t)
    return times, rng.randint(1, 4), rng.randint(1, 60)
