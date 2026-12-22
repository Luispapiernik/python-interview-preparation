#!/usr/bin/env python3
"""flaky_server — a dependency you can make slow, broken, overloaded or treacherous.

Use it as: a downstream API your client calls, an "acquirer", a merchant webhook endpoint.
Every non-admin request is "work": it may succeed (performing an *effect*), fail, or —
the nasty one — perform the effect and then drop the connection without answering.

  python flaky_server.py --port 8099 --latency-ms 50 --jitter-ms 30 --error-rate 0.1
  python flaky_server.py --port 8099 --capacity 20                 # >20 in flight -> 503
  python flaky_server.py --port 8099 --outage 20:50                # down from t=20 s to t=50 s
  python flaky_server.py --port 8099 --drop-response-rate 0.2      # effect happens, response lost
  python flaky_server.py --port 8099 --dedupe                      # honour Idempotency-Key
  python flaky_server.py --port 8099 --nagle                       # Nagle × delayed ACK: +~40 ms per response

Control while running:
  curl localhost:8099/stats                 counters, duplicates, peak concurrency, per-second load
  curl localhost:8099/received?n=5          last requests (method, path, headers, body) — e.g. check HMAC
  curl -X POST localhost:8099/admin -d '{"error_rate": 0.5, "latency_ms": 200}'
  curl -X POST localhost:8099/reset
"""
from __future__ import annotations

import argparse
import collections
import json
import random
import socket
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

P = {"latency_ms": 0.0, "jitter_ms": 0.0, "error_rate": 0.0, "error_status": 500, "fail_first": 0,
     "capacity": 0, "outage": None, "drop_response_rate": 0.0, "dedupe": False, "cpu_ms": 0.0,
     "health_fail": False, "nagle": False}
LOCK = threading.Lock()


def fresh():
    return {"start": time.time(), "requests": 0, "by_status": collections.Counter(), "effects": 0,
            "duplicate_effects": 0, "replayed": 0, "dropped_responses": 0, "overloaded": 0,
            "inflight": 0, "peak_inflight": 0, "per_second": collections.Counter(),
            "keys": {}, "received": collections.deque(maxlen=1000)}


ST = fresh()


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    server_version = "flaky/1.0"

    def log_message(self, *a):  # quiet
        pass

    def setup(self):
        super().setup()
        if not P["nagle"]:
            self.connection.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)

    def _send(self, code, obj):
        data = json.dumps(obj, default=str).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        if P["nagle"]:                      # headers and body as two small writes, Nagle on:
            self.end_headers()              # the classic Nagle × delayed-ACK stall (~40 ms on Linux)
            self.wfile.write(data)
        else:                               # one write: headers + body in the same segment
            self._headers_buffer.append(b"\r\n" + data)
            self.flush_headers()

    def _body(self):
        n = int(self.headers.get("Content-Length") or 0)
        return self.rfile.read(n) if n else b""

    # ---- admin endpoints -------------------------------------------------------
    def _admin(self, body) -> bool:
        global ST
        path = self.path.split("?")[0]
        if path == "/stats" and self.command == "GET":
            with LOCK:
                now = int(time.time() - ST["start"])
                s = {k: v for k, v in ST.items() if k not in ("keys", "received", "per_second", "by_status")}
                s["uptime_s"] = round(time.time() - ST["start"], 1)
                s["by_status"] = dict(ST["by_status"])
                s["per_second"] = [[t, ST["per_second"][t]] for t in range(max(0, now - 120), now + 1)]
                s["params"] = P
            self._send(200, s); return True
        if path == "/received" and self.command == "GET":
            n = int((self.path.split("n=")[1] if "n=" in self.path else "20").split("&")[0])
            with LOCK:
                items = list(ST["received"])[-n:]
            self._send(200, items); return True
        if path == "/admin":
            if self.command == "POST":
                with LOCK:
                    P.update(json.loads(body or b"{}"))
            self._send(200, P); return True
        if path == "/reset" and self.command == "POST":
            with LOCK:
                ST = fresh()
            self._send(200, {"reset": True}); return True
        if path == "/health":
            self._send(503 if P["health_fail"] else 200, {"ok": not P["health_fail"]}); return True
        return False

    # ---- simulated work --------------------------------------------------------
    def _work(self):
        body = self._body()
        if self._admin(body):
            return
        key = self.headers.get("Idempotency-Key")
        with LOCK:
            ST["requests"] += 1
            t = time.time() - ST["start"]
            ST["per_second"][int(t)] += 1
            ST["received"].append({"t": round(t, 3), "method": self.command, "path": self.path,
                                   "headers": dict(self.headers), "body": body.decode(errors="replace")})
            if P["capacity"] and ST["inflight"] >= P["capacity"]:
                ST["overloaded"] += 1; ST["by_status"][503] += 1
                overloaded = True
            else:
                overloaded = False
                ST["inflight"] += 1
                ST["peak_inflight"] = max(ST["peak_inflight"], ST["inflight"])
        if overloaded:
            return self._send(503, {"error": "overloaded"})
        try:
            delay = max(0.0, P["latency_ms"] + random.uniform(-1, 1) * P["jitter_ms"]) / 1000
            time.sleep(delay)
            if P["cpu_ms"]:
                end = time.perf_counter() + P["cpu_ms"] / 1000
                while time.perf_counter() < end:
                    pass
            with LOCK:
                out = P["outage"]
                down = False
                if out:
                    a, b = (float(x) for x in str(out).split(":"))
                    down = a <= t < b
                fail = down or (P["fail_first"] > 0) or (random.random() < P["error_rate"])
                if P["fail_first"] > 0 and not down:
                    P["fail_first"] -= 1
                if fail:
                    code = 503 if down else int(P["error_status"])
                    ST["by_status"][code] += 1
                elif key and key in ST["keys"] and P["dedupe"]:
                    ST["replayed"] += 1; ST["by_status"][200] += 1
                    stored = ST["keys"][key]
                    replay = True
                else:
                    replay = False
                    ST["effects"] += 1
                    if key and key in ST["keys"]:
                        ST["duplicate_effects"] += 1
                    stored = {"effect_id": ST["effects"], "key": key}
                    if key:
                        ST["keys"][key] = stored
                    drop = random.random() < P["drop_response_rate"]
                    if drop:
                        ST["dropped_responses"] += 1
                    else:
                        ST["by_status"][201] += 1
            if fail:
                return self._send(code, {"error": "outage" if down else "injected failure"})
            if replay:
                return self._send(200, {**stored, "replayed": True})
            if drop:                                   # the effect happened; the caller will never know
                self.close_connection = True
                try:
                    self.connection.shutdown(socket.SHUT_RDWR)
                except OSError:
                    pass
                return
            return self._send(201, stored)
        finally:
            with LOCK:
                ST["inflight"] -= 1

    do_GET = do_POST = do_PUT = do_DELETE = do_PATCH = _work


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--host", default="127.0.0.1")
    ap.add_argument("--port", type=int, default=8099)
    ap.add_argument("--latency-ms", type=float, default=0)
    ap.add_argument("--jitter-ms", type=float, default=0)
    ap.add_argument("--error-rate", type=float, default=0)
    ap.add_argument("--error-status", type=int, default=500)
    ap.add_argument("--fail-first", type=int, default=0, help="the first N work requests fail")
    ap.add_argument("--capacity", type=int, default=0, help="max requests in flight; beyond -> 503")
    ap.add_argument("--outage", help="'start:end' seconds since start (or since /reset): return 503")
    ap.add_argument("--drop-response-rate", type=float, default=0, help="perform the effect, then drop the connection")
    ap.add_argument("--dedupe", action="store_true", help="replay stored responses for a repeated Idempotency-Key")
    ap.add_argument("--cpu-ms", type=float, default=0, help="burn CPU per request")
    ap.add_argument("--nagle", action="store_true",
                    help="leave Nagle on and write headers/body separately (reproduces the ~40 ms stall)")
    a = ap.parse_args(argv)
    P.update(latency_ms=a.latency_ms, jitter_ms=a.jitter_ms, error_rate=a.error_rate, error_status=a.error_status,
             fail_first=a.fail_first, capacity=a.capacity, outage=a.outage, drop_response_rate=a.drop_response_rate,
             dedupe=a.dedupe, cpu_ms=a.cpu_ms, nagle=a.nagle)
    srv = ThreadingHTTPServer((a.host, a.port), Handler)
    srv.daemon_threads = True
    print(f"flaky_server on http://{a.host}:{a.port}  params={json.dumps(P)}", flush=True)
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
