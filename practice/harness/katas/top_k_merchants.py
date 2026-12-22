PROMPT = """
Top-k merchants by volume.
solve(txns, k) -> list[str]
  txns: list of (merchant_id: str, amount_cents: int); a merchant can appear many times.
  Return the k merchant ids with the largest total amount, largest first; ties broken by merchant id
  ascending. If there are fewer than k merchants, return all of them.
Target: O(n log k) time. Say why a heap of size k beats sorting when k << number of merchants.
Follow-up for the interview: the stream doesn't fit in memory — what changes? (count-min sketch, sharding)
"""
SIZES = [10_000, 100_000, 1_000_000]


def brute(txns, k):
    tot = {}
    for m, a in txns:
        tot[m] = tot.get(m, 0) + a
    return [m for m, _ in sorted(tot.items(), key=lambda x: (-x[1], x[0]))][:k]


def gen(rng, n):
    merchants = [f"m{i:05d}" for i in range(max(1, n // 10 if n > 50 else 4))]
    txns = [(rng.choice(merchants), rng.randint(1, 50) * (100 if n > 50 else 1)) for _ in range(n)]
    return txns, rng.randint(1, 5)
