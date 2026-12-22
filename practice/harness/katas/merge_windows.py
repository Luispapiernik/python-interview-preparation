PROMPT = """
Merge maintenance windows.
solve(windows) -> list[tuple[int, int]]
  windows: list of (start, end) with start <= end, unsorted, possibly overlapping or touching.
  Return the union as sorted, non-overlapping windows. Touching windows merge: (1,3),(3,5) -> (1,5).
Target: O(n log n). Then: how would you answer "is time t inside any window?" for a million queries?
"""
SIZES = [10_000, 100_000, 1_000_000]


def brute(windows):
    covered = set()
    for s, e in windows:
        for x in range(2 * s, 2 * e + 1):     # half-steps so touching windows merge, gaps don't
            covered.add(x)
    out, x = [], None
    for p in sorted(covered):
        if x is None or p != x[1] + 1:
            if x:
                out.append(x)
            x = [p, p]
        else:
            x[1] = p
    if x:
        out.append(x)
    return [(a // 2, b // 2) for a, b in out]


def gen(rng, n):
    span = max(4, n * 3)
    res = []
    for _ in range(n):
        s = rng.randint(0, span)
        res.append((s, s + rng.randint(0, max(1, span // max(1, n)) * 2)))
    return (res,)
