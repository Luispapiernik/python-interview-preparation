"""Shared statistics and table helpers for the practice harness (standard library only)."""
from __future__ import annotations

import math
import statistics


def percentile(values: list[float], p: float) -> float:
    """Linear-interpolated percentile, p in [0, 100]."""
    if not values:
        return float("nan")
    xs = sorted(values)
    if len(xs) == 1:
        return xs[0]
    k = (len(xs) - 1) * p / 100.0
    lo, hi = math.floor(k), math.ceil(k)
    return xs[lo] + (xs[hi] - xs[lo]) * (k - lo)


def summary(values: list[float]) -> dict:
    if not values:
        return {"n": 0}
    return {
        "n": len(values),
        "min": min(values),
        "mean": statistics.fmean(values),
        "p50": percentile(values, 50),
        "p90": percentile(values, 90),
        "p95": percentile(values, 95),
        "p99": percentile(values, 99),
        "max": max(values),
        "stdev": statistics.pstdev(values) if len(values) > 1 else 0.0,
    }


def ms(seconds: float) -> str:
    return "—" if seconds != seconds else f"{seconds * 1000:.1f} ms"


def table(rows: list[list], headers: list[str]) -> str:
    cells = [[str(h) for h in headers]] + [[str(c) for c in r] for r in rows]
    widths = [max(len(r[i]) for r in cells) for i in range(len(headers))]
    line = lambda r: "  ".join(c.rjust(w) if _num(c) else c.ljust(w) for c, w in zip(r, widths))
    out = [line(cells[0]), "  ".join("-" * w for w in widths)]
    out += [line(r) for r in cells[1:]]
    return "\n".join(out)


def _num(s: str) -> bool:
    """True for cells that look numeric ('12', '1,000', '3.5 ms', '2.1×', '40%', '681 KB') -> right-aligned."""
    head = s.strip().split(" ")[0] if s.strip() else ""
    try:
        float(head.replace("%", "").replace("×", "").replace(",", ""))
        return True
    except ValueError:
        return False


def histogram(values: list[float], buckets: int = 10, width: int = 40, unit: float = 1000.0, label: str = "ms") -> str:
    """ASCII histogram; values in seconds by default, shown in ms."""
    if not values:
        return "(no data)"
    lo, hi = min(values), max(values)
    if hi == lo:
        return f"all {len(values)} values = {lo * unit:.2f} {label}"
    step = (hi - lo) / buckets
    counts = [0] * buckets
    for v in values:
        counts[min(buckets - 1, int((v - lo) / step))] += 1
    peak = max(counts)
    rows = []
    for i, c in enumerate(counts):
        a, b = (lo + i * step) * unit, (lo + (i + 1) * step) * unit
        rows.append(f"{a:9.2f}–{b:<9.2f}{label} | {'#' * max(0, round(width * c / peak)):<{width}} {c}")
    return "\n".join(rows)
