#!/usr/bin/env python3
"""invariants — poll SQL invariants while an experiment runs and timestamp every violation.

  python invariants.py invariants/ledger.sql --interval 0.5 --duration 120    # alongside hammer/chaos
  python invariants.py invariants/accounts.sql --var expected_total=200000 --once
  python invariants.py invariants/ledger.sql --until-ctrl-c --csv results/invariants.csv

An invariants file is a list of named queries. Each query returns the rows that VIOLATE the rule;
zero rows means the rule holds:

    -- name: entries_balance
    -- why: the postings of every journal entry sum to zero
    SELECT entry_id, sum(amount_minor) FROM postings GROUP BY entry_id HAVING sum(amount_minor) <> 0;

{name} placeholders are filled from --var name=value. Exit code 1 if any rule was ever violated —
so you can put it in CI after a soak test.
"""
from __future__ import annotations

import argparse
import csv
import os
import re
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pgdriver import DBError, connect  # noqa: E402
from stats import table  # noqa: E402


def parse_file(text, vars_=None):
    vars_ = vars_ or {}
    rules, cur = [], None
    for line in text.splitlines():
        m = re.match(r"^\s*--\s*name:\s*(\S+)", line)
        if m:
            cur = {"name": m.group(1), "why": "", "sql": []}
            rules.append(cur); continue
        m = re.match(r"^\s*--\s*why:\s*(.+)", line)
        if m and cur:
            cur["why"] = m.group(1).strip(); continue
        if line.strip().startswith("--") or cur is None:
            continue
        cur["sql"].append(line)
    for r in rules:
        sql = "\n".join(r["sql"]).strip().rstrip(";")

        def rep(m):
            if m.group(1) not in vars_:
                raise SystemExit(f"rule {r['name']} needs --var {m.group(1)}=…")
            return vars_[m.group(1)]
        r["sql"] = re.sub(r"\{(\w+)\}", rep, sql)
    return rules


def ts():
    t = time.time()
    return time.strftime("%H:%M:%S", time.localtime(t)) + f".{int(t * 1000) % 1000:03d}"


def poll(conn, rules, state, writer=None, out=print):
    for r in rules:
        st = state.setdefault(r["name"], {"polls": 0, "bad_polls": 0, "first": None, "max_rows": 0, "bad": False})
        st["polls"] += 1
        try:
            cols, rows = conn.execute(r["sql"])
            rows = rows or []
        except DBError as e:
            out(f"{ts()}  ! {r['name']}: query failed: {e}")
            continue
        n = len(rows)
        if writer:
            writer.writerow([time.time(), r["name"], n])
        if n:
            st["bad_polls"] += 1
            st["max_rows"] = max(st["max_rows"], n)
            if not st["bad"]:
                st["first"] = st["first"] or ts()
                sample = ", ".join(str(tuple(x)) for x in rows[:3])
                out(f"{ts()}  ✗ {r['name']}: {n} violating row(s)  e.g. {sample}")
            st["bad"] = True
        elif st["bad"]:
            out(f"{ts()}  ✓ {r['name']} holds again")
            st["bad"] = False


def report(state, out=print):
    rows = [[k, v["polls"], v["bad_polls"], v["first"] or "—", v["max_rows"]] for k, v in state.items()]
    out(table(rows, ["invariant", "polls", "violated polls", "first violation", "max rows"]))
    return any(v["bad_polls"] for v in state.values())


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("file")
    ap.add_argument("--dsn")
    ap.add_argument("--interval", type=float, default=1.0)
    ap.add_argument("--duration", type=float, default=60)
    ap.add_argument("--once", action="store_true")
    ap.add_argument("--until-ctrl-c", action="store_true")
    ap.add_argument("--var", action="append", default=[], help="name=value (repeatable)")
    ap.add_argument("--csv")
    a = ap.parse_args(argv)
    vars_ = dict(v.split("=", 1) for v in a.var)
    rules = parse_file(open(a.file).read(), vars_)
    print(f"{len(rules)} invariants: " + ", ".join(r["name"] for r in rules))
    conn = connect(a.dsn, "invariants")
    writer = csv.writer(open(a.csv, "w", newline="")) if a.csv else None
    if writer:
        writer.writerow(["unix_time", "invariant", "violating_rows"])
    state = {}
    end = time.time() + a.duration
    try:
        while True:
            poll(conn, rules, state, writer)
            if a.once or (not a.until_ctrl_c and time.time() >= end):
                break
            time.sleep(a.interval)
    except KeyboardInterrupt:
        pass
    bad = report(state)
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
