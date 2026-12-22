#!/usr/bin/env python3
"""hammer — a small, honest HTTP load generator (standard library only).

Examples
  python hammer.py http://localhost:8000/payments -X POST -d '{"amount": 4250}' -c 50 -n 2000
  python hammer.py http://localhost:8000/capture/p1 -X POST --idem same -c 50 -n 50     # concurrent duplicates
  python hammer.py http://localhost:8099/work -c 20 -t 30 --timeline --csv run.csv
  python hammer.py http://localhost:8099/work -c 64 --rps 400 -t 20                       # open-loop arrival rate
  python hammer.py http://localhost:8099/work --new-conn -n 5000                          # no keep-alive (watch TIME_WAIT)

Placeholders in the URL and body: {i} = request number, {uuid} = random UUID, {rand:N} = random int 1..N
  e.g. -d '{"from": {rand:1000}, "to": {rand:1000}, "amount": 1}'   or   http://host/accounts/{rand:1000}/debit
"""
from __future__ import annotations

import argparse
import csv
import random
import re
import http.client
import itertools
import json
import socket
import sys
import threading
import time
import uuid
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import urlsplit

sys.path.insert(0, __import__("os").path.dirname(__file__))
from stats import histogram, ms, summary, table  # noqa: E402


def _conn(u, timeout):
    cls = http.client.HTTPSConnection if u.scheme == "https" else http.client.HTTPConnection
    return cls(u.hostname, u.port or (443 if u.scheme == "https" else 80), timeout=timeout)


def run(url, method="GET", body=None, headers=None, concurrency=10, requests=None, duration=None,
        idem="none", timeout=10.0, new_conn=False, rps=None):
    """Returns a list of dicts: {t, latency, status, error, idem}."""
    u = urlsplit(url)
    path = (u.path or "/") + (f"?{u.query}" if u.query else "")
    headers = dict(headers or {})
    same_key = str(uuid.uuid4())
    counter, lock = itertools.count(), threading.Lock()
    local, results = threading.local(), []
    t0 = time.perf_counter()
    deadline = t0 + duration if duration else None
    total = requests if requests is not None else (None if duration else 100)

    def next_index():
        with lock:
            i = next(counter)
        if total is not None and i >= total:
            return None
        if deadline and time.perf_counter() >= deadline:
            return None
        return i

    rand_re = re.compile(r"\{rand:(\d+)\}")

    def fill(text, i):
        text = text.replace("{i}", str(i)).replace("{uuid}", str(uuid.uuid4()))
        return rand_re.sub(lambda m: str(random.randint(1, int(m.group(1)))), text)

    def one(i):
        due = None
        if rps:                                       # open loop: request i is due at t0 + i/rps
            due = t0 + i / rps
            delay = due - time.perf_counter()
            if delay > 0:
                time.sleep(delay)
        h = dict(headers)
        key = same_key if idem == "same" else str(uuid.uuid4()) if idem == "unique" else None
        if key:
            h["Idempotency-Key"] = key
        data = None
        if body is not None:
            data = fill(body, i).encode()
            h.setdefault("Content-Type", "application/json")
        start = time.perf_counter()
        status, err = None, None
        try:
            if new_conn or getattr(local, "c", None) is None:
                local.c = _conn(u, timeout)
            local.c.request(method, fill(path, i) if "{" in path else path, body=data, headers=h)
            resp = local.c.getresponse()
            resp.read()
            status = resp.status
            if new_conn or resp.getheader("Connection", "").lower() == "close":
                local.c.close(); local.c = None
        except socket.timeout:
            err = "timeout"
        except (ConnectionRefusedError,):
            err = "refused"
        except (http.client.RemoteDisconnected, ConnectionResetError, BrokenPipeError):
            err = "disconnected"
        except Exception as e:  # noqa: BLE001 — a load tool must keep going
            err = type(e).__name__
        if err and getattr(local, "c", None) is not None:
            local.c.close(); local.c = None
        end = time.perf_counter()
        # when the arrival schedule slipped (all workers busy), the user waited from `due`, not from `start`
        sched = (end - due) if due is not None else None
        return {"t": start - t0, "latency": end - start, "status": status, "error": err, "idem": key,
                "from_schedule": sched}

    def worker():
        out = []
        while (i := next_index()) is not None:
            out.append(one(i))
        return out

    with ThreadPoolExecutor(max_workers=concurrency) as ex:
        for f in [ex.submit(worker) for _ in range(concurrency)]:
            results.extend(f.result())
    results.sort(key=lambda r: r["t"])
    return results


def report(results, timeline=False, hist=False):
    if not results:
        print("no requests made"); return
    dur = max(r["t"] + r["latency"] for r in results)
    codes = Counter(r["status"] for r in results if r["status"] is not None)
    errs = Counter(r["error"] for r in results if r["error"])
    lat_all = [r["latency"] for r in results]
    lat_ok = [r["latency"] for r in results if r["status"] and r["status"] < 400]
    print(f"requests {len(results)}  ·  duration {dur:.2f} s  ·  throughput {len(results) / dur:.1f} req/s")
    print("status   " + ("  ".join(f"{k}: {v}" for k, v in sorted(codes.items())) or "none"))
    print("errors   " + ("  ".join(f"{k}: {v}" for k, v in errs.most_common()) or "none"))
    rows = []
    sched = [r["from_schedule"] for r in results if r.get("from_schedule") is not None]
    groups = [("all", lat_all), ("2xx/3xx", lat_ok)]
    if sched:
        groups.append(("from schedule", sched))
    for name, vals in groups:
        s = summary(vals)
        if s["n"]:
            rows.append([name, s["n"], ms(s["p50"]), ms(s["p90"]), ms(s["p99"]), ms(s["max"])])
    print(table(rows, ["latency", "n", "p50", "p90", "p99", "max"]))
    if sched:
        gap = summary(sched)["p99"] - summary(lat_all)["p99"]
        if gap > 0.010:
            print(f"⚠  p99 measured from the intended send time is {ms(gap)} worse: the workers couldn't keep "
                  "up with the arrival rate, so requests queued in the client (coordinated omission). "
                  "Raise -c or lower --rps — and remember real users don't wait politely.")
    if hist:
        print(histogram(lat_all))
    if timeline:
        per = defaultdict(list)
        for r in results:
            per[int(r["t"])].append(r)
        rows = []
        for sec in sorted(per):
            rs = per[sec]
            s = summary([r["latency"] for r in rs])
            bad = sum(1 for r in rs if r["error"] or (r["status"] or 0) >= 500)
            rows.append([sec, len(rs), bad, ms(s["p50"]), ms(s["p99"])])
        print(table(rows, ["second", "requests", "5xx+errors", "p50", "p99"]))


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("url")
    ap.add_argument("-X", "--method", default="GET")
    ap.add_argument("-d", "--data", help="request body; @file reads a file; {i} and {uuid} are substituted")
    ap.add_argument("-H", "--header", action="append", default=[], help="'Name: value' (repeatable)")
    ap.add_argument("-c", "--concurrency", type=int, default=10)
    ap.add_argument("-n", "--requests", type=int)
    ap.add_argument("-t", "--duration", type=float, help="seconds (instead of -n)")
    ap.add_argument("--idem", choices=["none", "same", "unique"], default="none", help="Idempotency-Key header policy")
    ap.add_argument("--rps", type=float, help="target arrival rate (open loop, bounded by -c)")
    ap.add_argument("--timeout", type=float, default=10.0)
    ap.add_argument("--new-conn", action="store_true", help="new TCP connection per request (no keep-alive)")
    ap.add_argument("--csv", help="write one row per request")
    ap.add_argument("--timeline", action="store_true", help="per-second breakdown")
    ap.add_argument("--hist", action="store_true", help="latency histogram")
    ap.add_argument("--json", action="store_true", help="print a JSON summary line at the end")
    a = ap.parse_args(argv)
    body = a.data
    if body and body.startswith("@"):
        body = open(body[1:]).read()
    headers = dict(h.split(":", 1) for h in a.header)
    headers = {k.strip(): v.strip() for k, v in headers.items()}
    res = run(a.url, a.method, body, headers, a.concurrency, a.requests, a.duration, a.idem, a.timeout, a.new_conn, a.rps)
    report(res, a.timeline, a.hist)
    if a.csv:
        with open(a.csv, "w", newline="") as f:
            w = csv.DictWriter(f, fieldnames=["t", "latency", "status", "error", "idem", "from_schedule"])
            w.writeheader(); w.writerows(res)
        print(f"wrote {a.csv}")
    if a.json:
        s = summary([r["latency"] for r in res])
        print(json.dumps({"n": len(res), "p50": s.get("p50"), "p99": s.get("p99"),
                          "errors": sum(1 for r in res if r["error"]),
                          "5xx": sum(1 for r in res if (r["status"] or 0) >= 500)}))


if __name__ == "__main__":
    main()
