#!/usr/bin/env python3
"""explain_diff — capture EXPLAIN (ANALYZE, BUFFERS) runs and compare them.

  python explain_diff.py capture before "SELECT … FROM lab.payments WHERE merchant_id = 42 ORDER BY created_at DESC LIMIT 20"
  #   … CREATE INDEX …
  python explain_diff.py capture after  "SELECT … same query …"
  python explain_diff.py compare before after
  python explain_diff.py show after

  capture options: --runs 5 (keep the fastest; the first run warms the cache), --setup "SET work_mem='1MB'",
                   --cold (report the FIRST run instead — what a cache miss costs), --dir results/explain

`show` prints the plan tree with actual vs estimated rows and flags the usual suspects:
  ⚑ misestimate ≥10×   ⚑ seq scan discarding most rows   ⚑ sort spilled to disk   ⚑ heap fetches in an
  index-only scan   ⚑ nested loop with many loops   ⚑ most blocks read from disk rather than cache
"""
from __future__ import annotations

import argparse
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from stats import table  # noqa: E402


def walk(node, depth=0, under_limit=False):
    node["_under_limit"] = under_limit
    yield depth, node
    for ch in node.get("Plans", []) or []:
        yield from walk(ch, depth + 1, under_limit or node.get("Node Type") == "Limit")


def flags(n):
    f = []
    est, act, loops = n.get("Plan Rows", 0), n.get("Actual Rows", 0), n.get("Actual Loops", 1) or 1
    # below a Limit, nodes legitimately stop early — "actual < estimate" there is not a misestimate
    if est and act is not None and not (n.get("_under_limit") and act < est):
        ratio = max(est, 1) / max(act, 1) if est > act else max(act, 1) / max(est, 1)
        if ratio >= 10:
            f.append(f"misestimate {ratio:.0f}× (est {est:,} vs actual {act:,})")
    removed = n.get("Rows Removed by Filter", 0)
    if n.get("Node Type") == "Seq Scan" and removed and removed > 10 * max(act * loops, 1):
        f.append(f"seq scan discarded {removed * loops:,} rows to return {act * loops:,}")
    if "external" in str(n.get("Sort Method", "")).lower() or n.get("Sort Space Type") == "Disk":
        f.append(f"sort spilled to disk ({n.get('Sort Space Used', '?')} kB)")
    if n.get("Node Type") == "Index Only Scan" and n.get("Heap Fetches", 0) > 0:
        f.append(f"{n['Heap Fetches']:,} heap fetches (visibility map stale? VACUUM)")
    if n.get("Node Type") == "Nested Loop":
        inner = (n.get("Plans") or [{}, {}])[-1]
        if (inner.get("Actual Loops") or 0) > 1000:
            f.append(f"inner side ran {inner['Actual Loops']:,} times")
    hit, read = n.get("Shared Hit Blocks", 0), n.get("Shared Read Blocks", 0)
    if read > 1000 and read > hit:
        f.append(f"{read:,} blocks from disk vs {hit:,} cached")
    if n.get("Workers Planned") and n.get("Workers Launched", 0) < n.get("Workers Planned"):
        f.append("fewer parallel workers launched than planned")
    return f


def summarize(doc):
    root = doc["Plan"]
    nodes = list(walk(root))
    return {
        "execution_ms": doc.get("Execution Time"),
        "planning_ms": doc.get("Planning Time"),
        "rows": root.get("Actual Rows"),
        "shared_hit": root.get("Shared Hit Blocks", 0),
        "shared_read": root.get("Shared Read Blocks", 0),
        "temp_written": root.get("Temp Written Blocks", 0),
        "nodes": [n.get("Node Type") + (f" on {n['Relation Name']}" if n.get("Relation Name") else "")
                  + (f" using {n['Index Name']}" if n.get("Index Name") else "") for _, n in nodes],
        "flags": [x for _, n in nodes for x in flags(n)],
    }


def show(doc, out=print):
    for depth, n in walk(doc["Plan"]):
        name = n.get("Node Type")
        if n.get("Relation Name"):
            name += f" on {n['Relation Name']}"
        if n.get("Index Name"):
            name += f" using {n['Index Name']}"
        t = n.get("Actual Total Time")
        loops = n.get("Actual Loops", 1)
        tm = f"  time {t:.2f} ms" if t is not None else ""
        lp = f" ×{loops} loops" if loops and loops > 1 else ""
        out(f"{'  ' * depth}→ {name}  rows est {n.get('Plan Rows', 0):,} / actual {n.get('Actual Rows', 0):,}{lp}{tm}")
        for cond in ("Index Cond", "Filter", "Hash Cond", "Join Filter", "Sort Key"):
            if n.get(cond):
                out(f"{'  ' * depth}    {cond}: {n[cond]}")
        for fl in flags(n):
            out(f"{'  ' * depth}    ⚑ {fl}")
    out(f"planning {doc.get('Planning Time', 0):.2f} ms · execution {doc.get('Execution Time', 0):.2f} ms")


def path(d, name):
    return os.path.join(d, name + ".json")


def cmd_capture(a):
    from pgdriver import connect
    conn = connect(a.dsn, "explain_diff")
    for s in a.setup:
        conn.execute(s)
    runs = []
    for _ in range(a.runs):
        _, rows = conn.execute(f"EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) {a.query}")
        doc = rows[0][0]
        doc = json.loads(doc) if isinstance(doc, str) else doc
        runs.append(doc[0])
    chosen = runs[0] if a.cold else min(runs, key=lambda d: d.get("Execution Time", 1e18))
    os.makedirs(a.dir, exist_ok=True)
    json.dump({"query": a.query, "setup": a.setup, "runs": [r.get("Execution Time") for r in runs],
               "cold": a.cold, "plan": chosen}, open(path(a.dir, a.name), "w"), indent=1)
    show(chosen)
    print(f"saved {path(a.dir, a.name)}  (runs: {', '.join(f'{r:.1f}' for r in (x.get('Execution Time') for x in runs))} ms)")


def load(d, name):
    return json.load(open(path(d, name)))


def cmd_show(a):
    s = load(a.dir, a.name)
    print(s["query"])
    show(s["plan"])


def compare(b, c, out=print):
    sb, sc = summarize(b["plan"]), summarize(c["plan"])

    def ratio(x, y):
        return f"{x / y:.1f}× faster" if y and x and x > y else (f"{y / x:.1f}× slower" if x and y and y > x else "")
    rows = [["execution", f"{sb['execution_ms']:.2f} ms", f"{sc['execution_ms']:.2f} ms", ratio(sb["execution_ms"], sc["execution_ms"])],
            ["planning", f"{sb['planning_ms']:.2f} ms", f"{sc['planning_ms']:.2f} ms", ""],
            ["rows returned", sb["rows"], sc["rows"], "" if sb["rows"] == sc["rows"] else "⚠ different results?"],
            ["shared hit blocks", sb["shared_hit"], sc["shared_hit"], ""],
            ["shared read blocks", sb["shared_read"], sc["shared_read"], ""],
            ["flags", len(sb["flags"]), len(sc["flags"]), ""]]
    out(table(rows, ["", "before", "after", ""]))
    out("\nbefore: " + " → ".join(sb["nodes"]))
    out("after:  " + " → ".join(sc["nodes"]))
    for nm, s in (("before", sb), ("after", sc)):
        for fl in s["flags"]:
            out(f"⚑ {nm}: {fl}")


def cmd_compare(a):
    compare(load(a.dir, a.before), load(a.dir, a.after))


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--dir", default="results/explain")
    ap.add_argument("--dsn")
    sub = ap.add_subparsers(dest="cmd", required=True)
    s = sub.add_parser("capture"); s.add_argument("name"); s.add_argument("query")
    s.add_argument("--runs", type=int, default=3); s.add_argument("--setup", action="append", default=[])
    s.add_argument("--cold", action="store_true"); s.set_defaults(fn=cmd_capture)
    s = sub.add_parser("show"); s.add_argument("name"); s.set_defaults(fn=cmd_show)
    s = sub.add_parser("compare"); s.add_argument("before"); s.add_argument("after"); s.set_defaults(fn=cmd_compare)
    a = ap.parse_args(argv)
    a.fn(a)


if __name__ == "__main__":
    main()
