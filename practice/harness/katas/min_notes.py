PROMPT = """
Fewest coins/notes.
solve(amount, denoms) -> int
  Return the minimum number of coins (unlimited supply of each denomination) that sum to `amount`, or -1.
Greedy is optimal for CHF (5, 10, 20, 50 rappen, 1, 2, 5 francs …) but NOT for arbitrary systems: with
[1, 3, 4] and amount 6, greedy gives 4+1+1 (3 coins) while 3+3 is 2. Write the greedy version first,
watch the oracle reject it, then write the DP: O(amount · len(denoms)).
"""
SIZES = [1_000, 10_000, 100_000]


def brute(amount, denoms):
    from functools import lru_cache
    import sys
    sys.setrecursionlimit(10000)

    @lru_cache(None)
    def f(a):
        if a == 0:
            return 0
        best = -1
        for d in denoms:
            if d <= a:
                r = f(a - d)
                if r >= 0 and (best < 0 or r + 1 < best):
                    best = r + 1
        return best
    return f(amount)


# amount and coin system are random at every size, so the exponent of `kata.py time` means nothing here.
# To measure the growth, use bench.py with amount = n and one fixed coin system (drill D6.5).
def gen(rng, n):
    pool = [[1, 3, 4], [5, 10, 20, 50, 100, 200, 500], [2, 7, 11], [3, 5], [1, 5, 6, 9], [4, 6]]
    d = tuple(rng.choice(pool))
    return rng.randint(0, max(12, n * 3)), d
