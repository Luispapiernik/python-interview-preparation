#!/usr/bin/env python3
"""bench — compare implementations across input sizes and estimate their growth.

Your file defines the candidates and an input generator:

    # solution.py
    def make(n, rng):              # build the input for size n (rng = random.Random(seed))
        return [rng.randrange(n) for _ in range(n)]
    def naive(xs): ...
    def fast(xs): ...

  python bench.py solution.py -f naive -f fast --sizes 1e3,1e4,1e5
  python bench.py solution.py -f naive -f fast --sizes 1e3,1e4,1e5 --mem           # peak memory (tracemalloc)
  python bench.py solution.py -f fast --gen make_sorted --sizes 1e4,1e5,1e6 --repeat 7 --max-seconds 5

Output: best-of-N time per size, ratio to the previous size, and the fitted exponent k in time ≈ c·n^k
(k≈1 linear, ≈1.1 n log n, ≈2 quadratic). A candidate is skipped at larger sizes once one run exceeds
--max-seconds, so a quadratic version can't hang the comparison.

If make() returns a tuple, it's unpacked as positional arguments. The input is rebuilt for every repeat
unless --reuse-input is given (use it when the candidate doesn't mutate its input and building is slow).
"""
from __future__ import annotations

import argparse
import gc
import importlib.util
import math
import os
import random
import sys
import time
import tracemalloc

sys.path.insert(0, os.path.dirname(__file__))
from stats import table  # noqa: E402


def load(path):
    spec = importlib.util.spec_from_file_location(os.path.splitext(os.path.basename(path))[0], path)
    mod = importlib.util.module_from_spec(spec)
    sys.path.insert(0, os.path.dirname(os.path.abspath(path)))
    spec.loader.exec_module(mod)
    return mod


def fit_exponent(sizes, times):
    """Least-squares slope of log(time) against log(n)."""
    pts = [(math.log(n), math.log(t)) for n, t in zip(sizes, times) if t and t > 0]
    if len(pts) < 2:
        return float("nan")
    mx = sum(p[0] for p in pts) / len(pts)
    my = sum(p[1] for p in pts) / len(pts)
    num = sum((x - mx) * (y - my) for x, y in pts)
    den = sum((x - mx) ** 2 for x, _ in pts)
    return num / den if den else float("nan")


def label(k):
    if k != k:
        return "—"
    for lim, name in ((0.25, "≈ constant"), (0.8, "sub-linear (log n?)"), (1.05, "≈ linear"), (1.3, "≈ n log n"),
                      (1.7, "between n log n and n²"), (2.3, "≈ quadratic"), (3.3, "≈ cubic")):
        if k < lim:
            return name
    return "worse than cubic"


def measure(fn, make, n, seed, repeat, reuse, mem):
    best, peak = float("inf"), 0
    args = None
    for r in range(repeat):
        if args is None or not reuse:
            args = make(n, random.Random(seed + r))
            if not isinstance(args, tuple):
                args = (args,)
        gc.collect()
        if mem:
            tracemalloc.start()
        t = time.perf_counter()
        fn(*args)
        el = time.perf_counter() - t
        if mem:
            peak = max(peak, tracemalloc.get_traced_memory()[1])
            tracemalloc.stop()
        best = min(best, el)
    return best, peak


def fmt_t(s):
    if s != s:
        return "skipped"
    if s < 1e-3:
        return f"{s * 1e6:.1f} µs"
    if s < 1:
        return f"{s * 1e3:.2f} ms"
    return f"{s:.2f} s"


def fmt_b(b):
    for unit in ("B", "KB", "MB", "GB"):
        if b < 1024:
            return f"{b:.0f} {unit}"
        b /= 1024
    return f"{b:.1f} TB"


def run(path, funcs, gen="make", sizes=(1000, 10000, 100000), repeat=5, seed=1, max_seconds=10.0, reuse=False,
        mem=False, out=print):
    mod = load(path)
    make = getattr(mod, gen)
    results = {}
    for name in funcs:
        fn = getattr(mod, name)
        rows, times = [], []
        stopped = False
        for n in sizes:
            if stopped:
                rows.append((n, float("nan"), 0)); times.append(float("nan")); continue
            t, peak = measure(fn, make, n, seed, repeat, reuse, mem)
            rows.append((n, t, peak)); times.append(t)
            if t > max_seconds:
                stopped = True
        results[name] = rows
    # verify candidates agree on the smallest size
    if len(funcs) > 1:
        args = make(sizes[0], random.Random(seed))
        args = args if isinstance(args, tuple) else (args,)
        import copy
        outs = {f: getattr(mod, f)(*copy.deepcopy(args)) for f in funcs}
        first = outs[funcs[0]]
        bad = [f for f in funcs[1:] if outs[f] != first]
        if bad:
            out(f"⚠  results differ from {funcs[0]} at n={sizes[0]}: {', '.join(bad)} — you're comparing different answers")
    hdr = ["n"] + [h for f in funcs for h in ((f, "×prev") + (("peak mem",) if mem else ()))]
    trs = []
    for i, n in enumerate(sizes):
        row = [f"{n:,}"]
        for f in funcs:
            _, t, peak = results[f][i]
            prev = results[f][i - 1][1] if i else float("nan")
            ratio = f"{t / prev:.1f}×" if i and t == t and prev == prev and prev > 0 else ""
            row += [fmt_t(t), ratio] + ([fmt_b(peak)] if mem else [])
        trs.append(row)
    out(table(trs, hdr))
    out("")
    for f in funcs:
        ts = [r[1] for r in results[f]]
        ns = [r[0] for r in results[f]]
        k = fit_exponent([n for n, t in zip(ns, ts) if t == t], [t for t in ts if t == t])
        out(f"{f:>20}: time ∝ n^{k:.2f}   {label(k)}")
    return results


def parse_sizes(s):
    return [int(float(x)) for x in s.split(",")]


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("file")
    ap.add_argument("-f", "--func", action="append", required=True, help="candidate function (repeatable)")
    ap.add_argument("--gen", default="make", help="input builder make(n, rng) (default: make)")
    ap.add_argument("--sizes", default="1e3,1e4,1e5", type=parse_sizes)
    ap.add_argument("--repeat", type=int, default=5)
    ap.add_argument("--seed", type=int, default=1)
    ap.add_argument("--max-seconds", type=float, default=10.0)
    ap.add_argument("--reuse-input", action="store_true")
    ap.add_argument("--mem", action="store_true", help="also report peak traced memory")
    a = ap.parse_args(argv)
    run(a.file, a.func, a.gen, a.sizes, a.repeat, a.seed, a.max_seconds, a.reuse_input, a.mem)


if __name__ == "__main__":
    main()
