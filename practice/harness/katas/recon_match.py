PROMPT = """
Reconciliation matching (the core of P10 in the lab).
solve(bank, ledger) -> list[tuple[int, int]]
  bank:   list of (date: int day number, amount_cents: int, reference: str)
  ledger: list of (date, amount_cents, reference)
  Process bank lines in order. Each bank line i matches the unmatched ledger entry j with the same amount
  AND the same reference AND |date difference| <= 1 day; if several qualify, take the one with the smallest
  index j. Each ledger entry can be matched at most once. Return the (i, j) pairs in bank order.
Target: about O(n + m) expected (beyond sorting candidates). The brute force is O(n·m) — measure both at 10^5.
Interview follow-ups: split payments (one bank line = two ledger entries), fees netted from amounts, T+2 dates.
"""
SIZES = [1_000, 10_000, 100_000]


def brute(bank, ledger):
    used, out = set(), []
    for i, (d, a, r) in enumerate(bank):
        for j, (d2, a2, r2) in enumerate(ledger):
            if j not in used and a == a2 and r == r2 and abs(d - d2) <= 1:
                used.add(j); out.append((i, j)); break
    return out


def gen(rng, n):
    refs = [f"RF{rng.randint(10, 10 + max(3, n // 2))}" for _ in range(max(2, n // 2))]
    ledger = [(rng.randint(0, 30), rng.choice([500, 1000, 1500, 2000]), rng.choice(refs)) for _ in range(n)]
    bank = []
    for d, a, r in ledger:
        if rng.random() < 0.8:
            bank.append((d + rng.choice([-1, 0, 0, 1, 2]), a, r))
    rng.shuffle(bank)
    bank += [(rng.randint(0, 30), 999, "RF0") for _ in range(n // 10)]
    return bank, ledger
