#!/usr/bin/env python3
"""chaos — inject faults on a schedule, and run hidden-fault game days (standard library only).

Targets are the harness's own fault_proxy / flaky_server admin APIs (no Docker needed), Docker Compose
services, or Toxiproxy proxies from docker-compose.yml.

One-off faults
  python chaos.py set http://127.0.0.1:19099 '{"latency_ms": 800}' --after 10 --duration 30   # fault_proxy admin
  python chaos.py set http://127.0.0.1:8099 '{"error_rate": 0.5}' --duration 20               # flaky_server admin
  python chaos.py docker kill worker --after 15 --restart-after 30
  python chaos.py docker pause postgres --after 5 --duration 20
  python chaos.py toxic add postgres latency latency=500 jitter=100
  python chaos.py toxic add redis timeout timeout=0          # blackhole
  python chaos.py toxic clear postgres

Game day (you don't know what's coming — diagnose from your own dashboards/logs, then reveal)
  python chaos.py gameday targets.json --duration 900 --faults 4 --seed 11
  python chaos.py reveal gameday-11.sealed

targets.json:
  {"proxies": {"postgres": "http://127.0.0.1:16432", "acquirer": "http://127.0.0.1:19099"},
   "servers": {"acquirer-api": "http://127.0.0.1:8099"},
   "docker":  ["worker", "redis"]}
"""
from __future__ import annotations

import argparse
import base64
import json
import random
import subprocess
import sys
import threading
import time
import urllib.request


def http(method, url, body=None):
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(url, data=data, method=method, headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=5) as r:
        raw = r.read()
        return json.loads(raw) if raw else None


def admin_path(base):
    """fault_proxy exposes /config, flaky_server /admin — /stats tells them apart."""
    base = base.rstrip("/")
    try:
        st = http("GET", base + "/stats")
    except Exception as e:  # noqa: BLE001
        raise SystemExit(f"{base}/stats did not answer ({e}) — is the admin URL right?")
    if "config" in st:
        return base + "/config", st["config"]
    if "params" in st:
        return base + "/admin", st["params"]
    raise SystemExit(f"{base}: not a fault_proxy or flaky_server admin endpoint")


def log(msg, quiet=False):
    if not quiet:
        print(time.strftime("%H:%M:%S"), msg, flush=True)


# ------------------------------------------------------------------------------ admin-API faults
def apply_set(base, change, after=0.0, duration=0.0, quiet=False):
    time.sleep(after)
    url, before = admin_path(base)
    prev = {k: before.get(k) for k in change}
    http("POST", url, change)
    log(f"SET {base} {json.dumps(change)}", quiet)
    if duration:
        time.sleep(duration)
        http("POST", url, prev)
        log(f"REVERT {base} {json.dumps(prev)}", quiet)


def cmd_set(a):
    apply_set(a.base, json.loads(a.change), a.after, a.duration)


# ------------------------------------------------------------------------------ docker faults
def compose(*args, file=None):
    cmd = ["docker", "compose"] + (["-f", file] if file else []) + list(args)
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode:
        raise SystemExit(f"{' '.join(cmd)} failed: {r.stderr.strip()}")


def docker_fault(action, service, after=0.0, duration=0.0, restart_after=0.0, file=None, quiet=False):
    time.sleep(after)
    if action == "kill":
        compose("kill", service, file=file); log(f"KILL {service}", quiet)
        if restart_after:
            time.sleep(restart_after); compose("start", service, file=file); log(f"START {service}", quiet)
    elif action == "pause":
        compose("pause", service, file=file); log(f"PAUSE {service}", quiet)
        time.sleep(duration or 10)
        compose("unpause", service, file=file); log(f"UNPAUSE {service}", quiet)
    elif action == "stop":
        compose("stop", service, file=file); log(f"STOP {service}", quiet)
        if restart_after:
            time.sleep(restart_after); compose("start", service, file=file); log(f"START {service}", quiet)


def cmd_docker(a):
    docker_fault(a.action, a.service, a.after, a.duration, a.restart_after, a.file)


# ------------------------------------------------------------------------------ toxiproxy
def cmd_toxic(a):
    base = a.toxiproxy.rstrip("/")
    if a.op == "clear":
        for t in http("GET", f"{base}/proxies/{a.proxy}/toxics") or []:
            http("DELETE", f"{base}/proxies/{a.proxy}/toxics/{t['name']}")
            print(f"removed {t['name']}")
        return
    def num(v):
        try:
            return int(v)                      # Toxiproxy wants integers for latency, jitter, rate …
        except ValueError:
            try:
                return float(v)                # … and floats only for things like toxicity
            except ValueError:
                return v
    attrs = {k: num(v) for k, v in (x.split("=", 1) for x in a.attrs)}
    body = {"name": f"{a.type}_{a.stream}", "type": a.type, "stream": a.stream, "toxicity": a.toxicity,
            "attributes": attrs}
    print(json.dumps(http("POST", f"{base}/proxies/{a.proxy}/toxics", body)))


# ------------------------------------------------------------------------------ game day
MENU_PROXY = [
    ("latency spike", lambda r: {"latency_ms": r.choice([300, 600, 1200]), "jitter_ms": 100}),
    ("lost responses", lambda r: {"lose_response_rate": r.choice([0.1, 0.2, 0.3])}),
    ("hard outage", lambda r: {"down": True}),
    ("blackhole (hangs)", lambda r: {"blackhole": True}),
    ("connection resets", lambda r: {"reset_rate": 0.05}),
    ("bandwidth starvation", lambda r: {"bandwidth_kbps": 64}),
]
MENU_SERVER = [
    ("error burst", lambda r: {"error_rate": r.choice([0.2, 0.5]), "error_status": r.choice([500, 503])}),
    ("slow dependency", lambda r: {"latency_ms": r.choice([500, 1500]), "jitter_ms": 200}),
    ("capacity collapse", lambda r: {"capacity": 3}),
    ("effect-then-drop", lambda r: {"drop_response_rate": 0.2}),
    ("health check lies", lambda r: {"health_fail": True}),
]
MENU_DOCKER = [("kill + restart", "kill"), ("freeze (pause)", "pause")]


def cmd_gameday(a):
    targets = json.load(open(a.targets))
    rng = random.Random(a.seed)
    options = []
    for name, base in targets.get("proxies", {}).items():
        options += [("proxy", name, base, label, fn) for label, fn in MENU_PROXY]
    for name, base in targets.get("servers", {}).items():
        options += [("server", name, base, label, fn) for label, fn in MENU_SERVER]
    for svc in targets.get("docker", []):
        options += [("docker", svc, None, label, act) for label, act in MENU_DOCKER]
    if not options:
        sys.exit("targets.json lists nothing to break")
    n = min(a.faults, len(options))
    picks = rng.sample(options, n)
    slot = a.duration / n
    plan = []
    for i, (kind, name, base, label, fn) in enumerate(picks):
        start = round(i * slot + rng.uniform(0.1, 0.4) * slot, 1)
        dur = round(min(slot * 0.6, rng.uniform(a.min_fault, a.max_fault)), 1)
        change = fn(rng) if kind != "docker" else fn
        plan.append({"n": i + 1, "start_s": start, "duration_s": dur, "kind": kind, "target": name,
                     "fault": label, "change": change})
    sealed = f"gameday-{a.seed}.sealed"
    with open(sealed, "w") as f:
        f.write(base64.b64encode(json.dumps({"seed": a.seed, "started": time.strftime("%Y-%m-%d %H:%M:%S"),
                                             "plan": plan}).encode()).decode())
    print(f"GAME DAY seed={a.seed}: {n} hidden faults over {a.duration:.0f} s. Plan sealed in {sealed}.")
    print("Watch your own telemetry. Write down, for each incident: when it started, what you saw, "
          "your diagnosis, your mitigation. Then: python chaos.py reveal " + sealed)
    t0 = time.time()
    threads = []
    for p in plan:
        def go(p=p):
            delay = p["start_s"] - (time.time() - t0)
            if p["kind"] == "docker":
                docker_fault(p["change"], p["target"], after=max(0, delay), duration=p["duration_s"],
                             restart_after=p["duration_s"], file=a.file, quiet=True)
            else:
                base = targets["proxies" if p["kind"] == "proxy" else "servers"][p["target"]]
                apply_set(base, p["change"], after=max(0, delay), duration=p["duration_s"], quiet=True)
            if not a.silent:
                print(f"{time.strftime('%H:%M:%S')}  incident #{p['n']} has ended (what was it?)", flush=True)
        th = threading.Thread(target=go, daemon=True); th.start(); threads.append(th)
    for th in threads:
        th.join()
    print("All faults reverted. Finish your notes, then reveal.")


def cmd_reveal(a):
    d = json.loads(base64.b64decode(open(a.sealed).read()))
    print(f"game day seed {d['seed']}, started {d['started']}")
    for p in d["plan"]:
        print(f"#{p['n']}  t+{p['start_s']:>6.1f}s for {p['duration_s']:>5.1f}s  {p['kind']:<6} {p['target']:<14} "
              f"{p['fault']:<22} {json.dumps(p['change']) if p['kind'] != 'docker' else p['change']}")


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    s = sub.add_parser("set", help="change a fault_proxy/flaky_server setting, optionally revert later")
    s.add_argument("base"); s.add_argument("change"); s.add_argument("--after", type=float, default=0)
    s.add_argument("--duration", type=float, default=0); s.set_defaults(fn=cmd_set)
    s = sub.add_parser("docker"); s.add_argument("action", choices=["kill", "pause", "stop"]); s.add_argument("service")
    s.add_argument("--after", type=float, default=0); s.add_argument("--duration", type=float, default=10)
    s.add_argument("--restart-after", type=float, default=0); s.add_argument("--file", "-f")
    s.set_defaults(fn=cmd_docker)
    s = sub.add_parser("toxic"); s.add_argument("op", choices=["add", "clear"]); s.add_argument("proxy")
    s.add_argument("type", nargs="?", default="latency",
                   help="latency | bandwidth | slow_close | timeout | reset_peer | slicer | limit_data")
    s.add_argument("attrs", nargs="*", help="key=value toxic attributes")
    s.add_argument("--stream", default="downstream", choices=["downstream", "upstream"])
    s.add_argument("--toxicity", type=float, default=1.0); s.add_argument("--toxiproxy", default="http://127.0.0.1:8474")
    s.set_defaults(fn=cmd_toxic)
    s = sub.add_parser("gameday"); s.add_argument("targets"); s.add_argument("--duration", type=float, default=900)
    s.add_argument("--faults", type=int, default=4); s.add_argument("--seed", type=int, default=None)
    s.add_argument("--min-fault", type=float, default=30); s.add_argument("--max-fault", type=float, default=120)
    s.add_argument("--file", "-f"); s.add_argument("--silent", action="store_true")
    s.set_defaults(fn=cmd_gameday)
    s = sub.add_parser("reveal"); s.add_argument("sealed"); s.set_defaults(fn=cmd_reveal)
    a = ap.parse_args(argv)
    if getattr(a, "seed", 0) is None:
        a.seed = random.randrange(1000, 9999)
    a.fn(a)


if __name__ == "__main__":
    main()
