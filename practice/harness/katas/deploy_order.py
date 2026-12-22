PROMPT = """
Deployment order.
solve(services, deps) -> list[str] | None
  services: list of names. deps: list of (a, b) meaning "a must be deployed before b".
  Return an order that respects every dependency; when several services are ready at the same time, pick
  the alphabetically smallest first (so the answer is unique). Return None if there is a cycle.
Target: O((V + E) log V) with Kahn's algorithm and a heap. Then: how do you report WHICH services form the
cycle? (DFS colours.)
"""
SIZES = [1_000, 10_000, 100_000]


def brute(services, deps):
    indeg = {s: 0 for s in services}
    for a, b in deps:
        indeg[b] += 1
    done, order = set(), []
    while len(order) < len(services):
        ready = sorted(s for s in services if s not in done and indeg[s] == 0)
        if not ready:
            return None
        s = ready[0]
        done.add(s); order.append(s)
        for a, b in deps:
            if a == s:
                indeg[b] -= 1
    return order


def gen(rng, n):
    services = [f"svc{i:05d}" for i in range(max(1, n))]
    rank = services[:]
    rng.shuffle(rank)
    deps = set()
    for _ in range(n * 2):
        i, j = sorted(rng.sample(range(len(rank)), 2)) if len(rank) > 1 else (0, 0)
        if i != j:
            deps.add((rank[i], rank[j]))
    deps = list(deps)
    if n > 2 and n < 50 and rng.random() < 0.3:
        deps.append((rank[-1], rank[0]))       # sometimes a cycle (small cases only)
    return services, deps
