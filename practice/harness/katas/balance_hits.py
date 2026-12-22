PROMPT = """
How many periods net to exactly k?
solve(deltas, k) -> int
  deltas: list of signed balance movements (cents). Count the contiguous sub-arrays whose sum is exactly k.
Target: O(n) with prefix sums and a hash map of counts. The brute force is O(n²) — and the obvious
two-pointer trick is WRONG here (negative numbers). Prove it with the oracle before you believe it.
"""
SIZES = [10_000, 100_000, 1_000_000]


def brute(deltas, k):
    c = 0
    for i in range(len(deltas)):
        s = 0
        for j in range(i, len(deltas)):
            s += deltas[j]
            c += s == k
    return c


def gen(rng, n):
    return [rng.randint(-3, 3) for _ in range(n)], rng.randint(-3, 3)
