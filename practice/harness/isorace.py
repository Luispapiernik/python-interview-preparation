#!/usr/bin/env python3
"""isorace — replay an exact interleaving of PostgreSQL sessions and watch what each isolation level does.

  python isorace.py races/lost_update.race                        # level from the file (or READ COMMITTED)
  python isorace.py races/write_skew.race --level "REPEATABLE READ"
  python isorace.py races/write_skew.race --all-levels            # RC vs RR vs SERIALIZABLE, side by side
  python isorace.py races/idempotency_unique.race --dsn postgresql://lab:lab@localhost:5432/lab

A .race file:

    # one-line description
    -- setup
    DROP TABLE IF EXISTS acct; CREATE TABLE acct (id int PRIMARY KEY, balance int NOT NULL);
    INSERT INTO acct VALUES (1, 100);
    -- steps
    A: BEGIN ISOLATION LEVEL {level}
    B: BEGIN ISOLATION LEVEL {level}
    A: SELECT balance FROM acct WHERE id = 1      -> a_bal
    B: SELECT balance FROM acct WHERE id = 1      -> b_bal
    A: UPDATE acct SET balance = {a_bal} - 30 WHERE id = 1
    B: UPDATE acct SET balance = {b_bal} - 50 WHERE id = 1
    A: COMMIT
    B: COMMIT
    -- check
    SELECT balance AS final, 20 AS expected FROM acct WHERE id = 1

`-> name` stores the first column of the first row so a later step can use {name} — that's how you
script "the application read a value, computed, and wrote it back". Steps run strictly in file order;
a step that doesn't finish within --block-ms is shown as BLOCKED and the script moves on; when it
finishes later you see when and with what result. Each session is its own connection.
"""
from __future__ import annotations

import argparse
import os
import queue
import re
import sys
import threading
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pgdriver import SQLSTATE_HINTS, DBError, connect  # noqa: E402

LEVELS = ["READ COMMITTED", "REPEATABLE READ", "SERIALIZABLE"]
STEP_RE = re.compile(r"^([A-Z]):\s*(.+?)(?:\s*->\s*(\w+))?\s*$")


def split_sql(text):
    """Split on ';' at statement level, respecting quotes and $$-bodies."""
    out, buf, i, q, dollar = [], [], 0, None, False
    while i < len(text):
        c = text[i]
        if not q and text.startswith("$$", i):
            dollar = not dollar; buf.append("$$"); i += 2; continue
        if not dollar and c in ("'", '"'):
            q = None if q == c else (c if q is None else q)
        if c == ";" and not q and not dollar:
            stmt = "".join(buf).strip()
            if stmt:
                out.append(stmt)
            buf = []
        else:
            buf.append(c)
        i += 1
    stmt = "".join(buf).strip()
    if stmt:
        out.append(stmt)
    return out


def substitute(sql, level, vars_):
    def rep(m):
        k = m.group(1)
        if k == "level":
            return level
        if k not in vars_:
            raise KeyError(k)
        v = vars_[k]
        return str(v) if not isinstance(v, str) else "'" + v.replace("'", "''") + "'"
    return re.sub(r"\{(\w+)\}", rep, sql)


def parse_race(text):
    title, sections, cur = "", {"setup": [], "steps": [], "check": [], "teardown": []}, None
    level = None
    for raw in text.splitlines():
        line = raw.rstrip()
        if not line.strip():
            continue
        if line.startswith("#") and not title and cur is None:
            title = line.lstrip("# ").strip(); continue
        m = re.match(r"^--\s*(setup|steps|check|teardown)\s*$", line.strip(), re.I)
        if m:
            cur = m.group(1).lower(); continue
        m = re.match(r"^--\s*level:\s*(.+)$", line.strip(), re.I)
        if m:
            level = m.group(1).strip().upper(); continue
        if line.strip().startswith("--") or line.strip().startswith("#"):
            continue
        if cur is None:
            raise ValueError(f"line outside a section: {line!r}")
        if cur == "steps":
            m = STEP_RE.match(line.strip())
            if not m:
                raise ValueError(f"bad step (expected 'A: SQL [-> var]'): {line!r}")
            sections["steps"].append({"s": m.group(1), "sql": m.group(2), "var": m.group(3)})
        else:
            sections[cur].append(line)
    for k in ("setup", "check", "teardown"):
        sections[k] = split_sql("\n".join(sections[k]))
    return title, level, sections


class Session(threading.Thread):
    def __init__(self, name, conn):
        super().__init__(daemon=True)
        self.name_, self.conn, self.q, self.busy = name, conn, queue.Queue(), threading.Event()
        self.result = None

    def run(self):
        while True:
            item = self.q.get()
            if item is None:
                return
            sql, done = item
            t = time.perf_counter()
            try:
                cols, rows = self.conn.execute(sql)
                res = {"ok": True, "cols": cols, "rows": rows}
            except DBError as e:
                res = {"ok": False, "sqlstate": e.sqlstate, "msg": e.message}
            except Exception as e:  # noqa: BLE001
                res = {"ok": False, "sqlstate": None, "msg": f"{type(e).__name__}: {e}"}
            res["ms"] = (time.perf_counter() - t) * 1000
            self.result = res
            self.busy.clear()
            done.set()

    def submit(self, sql):
        done = threading.Event()
        self.busy.set()
        self.q.put((sql, done))
        return done


def fmt_res(res, maxrows=3):
    if not res["ok"]:
        hint = SQLSTATE_HINTS.get(res["sqlstate"] or "", "")
        return f"ERROR {res['sqlstate']}: {res['msg']}" + (f"   ← {hint}" if hint else "")
    if res["cols"] is None:
        return "ok"
    rows = res["rows"]
    shown = ", ".join("(" + ", ".join(str(v) for v in r) + ")" for r in rows[:maxrows])
    more = f" …+{len(rows) - maxrows}" if len(rows) > maxrows else ""
    return f"{len(rows)} row{'s' if len(rows) != 1 else ''}: {shown}{more}" if rows else "0 rows"


def run_race(sections, level, connect_fn, block_ms=300, timeout_s=10, out=print):
    """Returns a summary dict {errors: [...], check: [...], blocked: n}."""
    admin = connect_fn("isorace-admin")
    for q in sections["setup"]:
        admin.execute(q)
    names = sorted({st["s"] for st in sections["steps"]})
    sess = {n: Session(n, connect_fn(f"isorace-{n}")) for n in names}
    for s in sess.values():
        s.start()
    vars_, pending, errors, blocked_count = {}, {}, [], 0
    t0 = time.perf_counter()

    def stamp():
        return f"{(time.perf_counter() - t0) * 1000:7.0f} ms"

    def collect(n, idx, var):
        res = sess[n].result
        if var and res["ok"] and res["rows"]:
            vars_[var] = res["rows"][0][0]
        if not res["ok"]:
            errors.append((n, idx, res["sqlstate"]))
        return res

    def check_pending():
        for n, (idx, ev, var) in list(pending.items()):
            if ev.is_set():
                res = collect(n, idx, var)
                out(f"{stamp()}   ↳ {n} step {idx} unblocked after {res['ms']:.0f} ms: {fmt_res(res)}")
                del pending[n]

    for idx, st in enumerate(sections["steps"], 1):
        n = st["s"]
        if n in pending:                           # this session is still stuck on an earlier step
            idx0, ev, var = pending[n]
            if not ev.wait(timeout_s):
                out(f"{stamp()} {n}: step {idx} can't start — step {idx0} still blocked after {timeout_s} s "
                    "(the script order itself deadlocks)")
                break
            check_pending()
        try:
            sql = substitute(st["sql"], level, vars_)
        except KeyError as e:
            out(f"{stamp()} {n}: step {idx} needs {e} which no earlier step produced (did that step fail?)")
            errors.append((n, idx, "VAR"))
            continue
        ev = sess[n].submit(sql)
        if ev.wait(block_ms / 1000):
            res = collect(n, idx, st["var"])
            out(f"{stamp()} {n}{idx:>3}  {sql[:70]:<70}  {fmt_res(res)}")
        else:
            blocked_count += 1
            pending[n] = (idx, ev, st["var"])
            out(f"{stamp()} {n}{idx:>3}  {sql[:70]:<70}  ⏳ BLOCKED (waiting for a lock)")
        check_pending()
    deadline = time.time() + timeout_s
    while pending and time.time() < deadline:
        time.sleep(0.02)
        check_pending()
    for n in pending:
        out(f"{stamp()} {n}: still blocked at the end of the script")
    checks = []
    for q in sections["check"]:
        try:
            cols, rows = admin.execute(q)
            checks.append((cols, rows))
            if cols:
                out("check  " + "  ".join(f"{c}={v}" for r in rows[:5] for c, v in zip(cols, r)))
        except DBError as e:
            out(f"check  ERROR {e}")
    for q in sections["teardown"]:
        admin.execute(q)
    for s in sess.values():
        s.q.put(None)
        try:
            s.conn.close()
        except Exception:  # noqa: BLE001
            pass
    try:
        admin.close()
    except Exception:  # noqa: BLE001
        pass
    return {"errors": errors, "check": checks, "blocked": blocked_count}


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("race")
    ap.add_argument("--dsn")
    ap.add_argument("--level", help="'READ COMMITTED' | 'REPEATABLE READ' | 'SERIALIZABLE'")
    ap.add_argument("--all-levels", action="store_true")
    ap.add_argument("--block-ms", type=int, default=300)
    ap.add_argument("--timeout", type=float, default=10)
    a = ap.parse_args(argv)
    title, file_level, sections = parse_race(open(a.race).read())
    levels = LEVELS if a.all_levels else [(a.level or file_level or "READ COMMITTED").upper()]
    summary = []
    for lv in levels:
        print(f"\n=== {title or a.race}   [{lv}] ===")
        r = run_race(sections, lv, lambda app: connect(a.dsn, app), a.block_ms, a.timeout)
        chk = "; ".join(" ".join(f"{c}={v}" for c, v in zip(cols, rows[0])) for cols, rows in r["check"] if cols and rows)
        summary.append([lv, ", ".join(f"{n}{i}:{s}" for n, i, s in r["errors"]) or "none", r["blocked"], chk])
    if len(levels) > 1:
        print()
        from stats import table
        print(table(summary, ["level", "errors", "blocked steps", "check"]))


if __name__ == "__main__":
    main()
