#!/usr/bin/env python3
"""kata — timed algorithm practice against a brute-force oracle.

A kata definition (harness/katas/<name>.py, written by the hub) provides:
    PROMPT                 the problem statement
    brute(*args)           a slow, obviously-correct reference
    gen(rng, n)            a random input of size n (returns a tuple of args)
    equal(a, b)            optional: how to compare answers (default ==)
    SIZES                  optional: sizes for the timing table

Your solution file defines solve(*args) (or the name given with --func).

  python kata.py list
  python kata.py show top_k                         # prints the prompt and starts the clock
  python kata.py test top_k my_top_k.py             # 300 random cases vs the oracle, smallest failing case shown
                                                    # (inputs up to n = 8; use --max-n 25 for lru_cache_ops)
  python kata.py time top_k my_top_k.py             # timing table + growth exponent across sizes
  python kata.py done top_k                         # stops the clock, prints elapsed time

Rules when practising: say your plan out loud before typing, state the complexity before running `time`,
and write the first failing case down in your evidence file before fixing it.
"""
from __future__ import annotations

import argparse
import copy
import importlib.util
import json
import os
import random
import sys
import time
import traceback

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from bench import fit_exponent, fmt_t, label  # noqa: E402
from stats import table  # noqa: E402

KATAS = os.path.join(HERE, "katas")
CLOCK = os.path.join(os.path.expanduser("~"), ".kata_clock.json")


def load(path, name=None):
    spec = importlib.util.spec_from_file_location(name or os.path.splitext(os.path.basename(path))[0], path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def kata(name):
    p = os.path.join(KATAS, name + ".py")
    if not os.path.exists(p):
        sys.exit(f"no kata '{name}'. Try: python kata.py list")
    return load(p, "kata_" + name)


def _clock():
    try:
        return json.load(open(CLOCK))
    except (OSError, ValueError):
        return {}


def cmd_list(_):
    for f in sorted(os.listdir(KATAS)):
        if f.endswith(".py") and not f.startswith("_"):
            k = load(os.path.join(KATAS, f))
            first = k.PROMPT.strip().splitlines()[0]
            print(f"{f[:-3]:<22} {first}")


def cmd_show(a):
    k = kata(a.name)
    print(k.PROMPT.strip())
    c = _clock(); c[a.name] = time.time()
    json.dump(c, open(CLOCK, "w"))
    print(f"\n⏱  clock started for {a.name}. Say your approach and its complexity out loud before coding.")


def cmd_done(a):
    c = _clock()
    if a.name not in c:
        sys.exit("clock not started (python kata.py show NAME)")
    el = time.time() - c.pop(a.name)
    json.dump(c, open(CLOCK, "w"))
    print(f"{a.name}: {int(el // 60)} min {int(el % 60)} s")


def run_tests(k, fn, cases=300, max_n=8, seed=0):
    """Returns (passed, failure) where failure = (n, args, expected, got_or_exc) for the smallest failing n."""
    eq = getattr(k, "equal", lambda x, y: x == y)
    rng = random.Random(seed)
    failure = None
    for i in range(cases):
        n = 1 + (i * max_n) // cases if i < cases // 2 else rng.randint(0, max_n)
        args = k.gen(rng, n)
        args = args if isinstance(args, tuple) else (args,)
        want = k.brute(*copy.deepcopy(args))
        try:
            got = fn(*copy.deepcopy(args))
            ok = eq(want, got)
        except Exception:  # noqa: BLE001
            got, ok = traceback.format_exc(limit=3), False
        if not ok and (failure is None or n < failure[0]):
            failure = (n, args, want, got)
    return failure is None, failure


def cmd_test(a):
    k = kata(a.name)
    fn = getattr(load(a.solution), a.func)
    ok, fail = run_tests(k, fn, a.cases, a.max_n, a.seed)
    if ok:
        print(f"✓ {a.cases} random cases match the oracle (n ≤ {a.max_n}). Next: python kata.py time {a.name} {a.solution}")
        return 0
    n, args, want, got = fail
    print(f"✗ smallest failing case (n={n}):")
    print("  input:    " + ", ".join(repr(x) for x in args))
    print(f"  expected: {want!r}")
    print(f"  got:      {got if isinstance(got, str) and 'Traceback' in got else repr(got)}")
    return 1


def cmd_time(a):
    k = kata(a.name)
    fn = getattr(load(a.solution), a.func)
    sizes = [int(float(s)) for s in a.sizes.split(",")] if a.sizes else getattr(k, "SIZES", [1000, 10000, 100000])
    rows, ns, ts = [], [], []
    for n in sizes:
        args = k.gen(random.Random(n), n)
        args = args if isinstance(args, tuple) else (args,)
        best = float("inf")
        for _ in range(a.repeat):
            cp = copy.deepcopy(args)
            t = time.perf_counter(); fn(*cp); best = min(best, time.perf_counter() - t)
        prev = ts[-1] if ts else None
        rows.append([f"{n:,}", fmt_t(best), f"{best / prev:.1f}×" if prev else ""])
        ns.append(n); ts.append(best)
        if best > a.max_seconds:
            print(f"(stopping: n={n:,} took {fmt_t(best)})"); break
    print(table(rows, ["n", "best", "×prev"]))
    kexp = fit_exponent(ns, ts)
    print(f"time ∝ n^{kexp:.2f}  {label(kexp)}")


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("list").set_defaults(fn=cmd_list)
    s = sub.add_parser("show"); s.add_argument("name"); s.set_defaults(fn=cmd_show)
    s = sub.add_parser("done"); s.add_argument("name"); s.set_defaults(fn=cmd_done)
    for nm, f in (("test", cmd_test), ("time", cmd_time)):
        s = sub.add_parser(nm); s.add_argument("name"); s.add_argument("solution")
        s.add_argument("--func", default="solve")
        s.set_defaults(fn=f)
        if nm == "test":
            s.add_argument("--cases", type=int, default=300); s.add_argument("--max-n", type=int, default=8)
            s.add_argument("--seed", type=int, default=0)
        else:
            s.add_argument("--sizes"); s.add_argument("--repeat", type=int, default=3)
            s.add_argument("--max-seconds", type=float, default=5.0)
    a = ap.parse_args(argv)
    sys.exit(a.fn(a) or 0)


if __name__ == "__main__":
    main()
