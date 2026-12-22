#!/usr/bin/env python3
"""fault_proxy — a TCP proxy that makes the network lie (standard library, asyncio).

Put it between your code and anything that speaks TCP: Postgres, Redis, MQTT, your own services.

  python fault_proxy.py --listen 15432 --target 127.0.0.1:5432                 # transparent
  python fault_proxy.py --listen 15432 --target 127.0.0.1:5432 --latency-ms 100 --jitter-ms 50
  python fault_proxy.py --listen 18099 --target 127.0.0.1:8099 --lose-response-rate 0.2
  python fault_proxy.py --listen 11883 --target 127.0.0.1:1883 --reset-after-s 15   # kill every connection after 15 s

Faults (all also changeable live through the admin port):
  latency_ms / jitter_ms     delay every chunk in each direction (a request/response round trip pays it twice)
  refuse_rate                accept, then close immediately (looks like a crash during connect)
  blackhole                  accept and read, never forward, never answer (the hung dependency)
  lose_response_rate         per response: forward the request, then cut the connection when the answer
                             comes back (the server DID the work — the client will never know)
  reset_rate                 send a TCP RST at a random moment of a connection
  reset_after_s              RST every connection after N seconds (NAT timeouts, LB idle kills)
  bandwidth_kbps             throttle each direction
  down                       refuse everything (outage switch)

Admin (default port = listen + 1000):
  curl localhost:16432/stats
  curl -X POST localhost:16432/config -d '{"latency_ms": 300, "lose_response_rate": 0.1}'
  curl -X POST localhost:16432/config -d '{"down": true}'
  curl -X POST localhost:16432/reset          # all faults off, counters zeroed
"""
from __future__ import annotations

import argparse
import asyncio
import json
import random
import socket
import struct
import time

DEFAULTS = {"latency_ms": 0.0, "jitter_ms": 0.0, "refuse_rate": 0.0, "blackhole": False,
            "lose_response_rate": 0.0, "reset_rate": 0.0, "reset_after_s": 0.0, "bandwidth_kbps": 0.0,
            "down": False}
CFG = dict(DEFAULTS)


def fresh_stats():
    return {"start": time.time(), "connections": 0, "active": 0, "refused": 0, "blackholed": 0,
            "lost_responses": 0, "resets": 0, "upstream_errors": 0, "bytes_up": 0, "bytes_down": 0}


STATS = fresh_stats()
TARGET = ("127.0.0.1", 0)


def _rst(writer: asyncio.StreamWriter):
    """Close with RST instead of FIN (SO_LINGER 0)."""
    sock = writer.get_extra_info("socket")
    try:
        if sock is not None:
            sock.setsockopt(socket.SOL_SOCKET, socket.SO_LINGER, struct.pack("ii", 1, 0))
    except OSError:
        pass
    writer.transport.abort()


async def _pipe(reader, writer, direction, conn, peer_writer):
    try:
        while not conn["dead"]:
            data = await reader.read(65536)
            if not data:
                break
            if direction == "up":
                conn["awaiting"] = True           # next downstream chunk is "the response"
            elif conn["awaiting"]:
                conn["awaiting"] = False
                if random.random() < CFG["lose_response_rate"]:
                    STATS["lost_responses"] += 1
                    conn["dead"] = True
                    _rst(writer)              # client loses the answer…
                    peer_writer.close()       # …and the server sees a normal close
                    return
            if CFG["reset_rate"] and random.random() < CFG["reset_rate"]:
                STATS["resets"] += 1
                conn["dead"] = True
                _rst(writer); _rst(peer_writer)
                return
            delay = max(0.0, CFG["latency_ms"] + random.uniform(-1, 1) * CFG["jitter_ms"]) / 1000
            if CFG["bandwidth_kbps"]:
                delay += len(data) * 8 / (CFG["bandwidth_kbps"] * 1000)
            if delay:
                await asyncio.sleep(delay)
            STATS["bytes_up" if direction == "up" else "bytes_down"] += len(data)
            writer.write(data)
            await writer.drain()
    except (ConnectionError, OSError, asyncio.CancelledError):
        pass
    finally:
        if not conn["dead"]:
            try:
                writer.close()
            except Exception:  # noqa: BLE001
                pass


async def handle(client_r, client_w):
    STATS["connections"] += 1
    if CFG["down"] or random.random() < CFG["refuse_rate"]:
        STATS["refused"] += 1
        _rst(client_w)
        return
    if CFG["blackhole"]:
        STATS["blackholed"] += 1
        try:
            while await client_r.read(65536):
                pass
        finally:
            client_w.close()
        return
    try:
        up_r, up_w = await asyncio.open_connection(*TARGET)
    except OSError:
        STATS["upstream_errors"] += 1
        _rst(client_w)
        return
    for w in (client_w, up_w):
        s = w.get_extra_info("socket")
        if s is not None:
            s.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
    STATS["active"] += 1
    conn = {"dead": False, "awaiting": False}
    tasks = [asyncio.create_task(_pipe(client_r, up_w, "up", conn, client_w)),
             asyncio.create_task(_pipe(up_r, client_w, "down", conn, up_w))]
    if CFG["reset_after_s"]:
        async def killer():
            await asyncio.sleep(CFG["reset_after_s"])
            if not conn["dead"]:
                STATS["resets"] += 1
                conn["dead"] = True
                _rst(client_w); _rst(up_w)
        tasks.append(asyncio.create_task(killer()))
    done, pending = await asyncio.wait(tasks[:2], return_when=asyncio.ALL_COMPLETED)
    for t in tasks[2:]:
        t.cancel()
    STATS["active"] -= 1


async def admin(reader, writer):
    global STATS
    try:
        head = await reader.readuntil(b"\r\n\r\n")
        lines = head.decode().split("\r\n")
        method, path, _ = lines[0].split(" ", 2)
        length = 0
        for ln in lines[1:]:
            if ln.lower().startswith("content-length:"):
                length = int(ln.split(":", 1)[1])
        body = await reader.readexactly(length) if length else b""
        if path.startswith("/stats"):
            out = {**STATS, "uptime_s": round(time.time() - STATS["start"], 1), "config": CFG,
                   "target": f"{TARGET[0]}:{TARGET[1]}"}
        elif path.startswith("/config"):
            if method == "POST":
                upd = json.loads(body or b"{}")
                unknown = set(upd) - set(DEFAULTS)
                if unknown:
                    raise ValueError(f"unknown keys {sorted(unknown)}; valid: {sorted(DEFAULTS)}")
                CFG.update(upd)
            out = CFG
        elif path.startswith("/reset") and method == "POST":
            CFG.clear(); CFG.update(DEFAULTS); STATS = fresh_stats()
            out = {"reset": True}
        else:
            out = {"error": "GET /stats, GET|POST /config, POST /reset"}
        code = "200 OK"
    except Exception as e:  # noqa: BLE001
        out, code = {"error": str(e)}, "400 Bad Request"
    data = json.dumps(out).encode()
    writer.write(f"HTTP/1.1 {code}\r\nContent-Type: application/json\r\nContent-Length: {len(data)}\r\n"
                 f"Connection: close\r\n\r\n".encode() + data)
    await writer.drain()
    writer.close()


async def amain(a):
    global TARGET
    host, port = a.target.rsplit(":", 1)
    TARGET = (host, int(port))
    srv = await asyncio.start_server(handle, a.host, a.listen)
    adm = await asyncio.start_server(admin, a.host, a.admin or a.listen + 1000)
    print(f"fault_proxy {a.host}:{a.listen} -> {a.target}   admin http://{a.host}:{a.admin or a.listen + 1000}"
          f"   config={json.dumps(CFG)}", flush=True)
    async with srv, adm:
        await asyncio.gather(srv.serve_forever(), adm.serve_forever())


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--host", default="127.0.0.1")
    ap.add_argument("--listen", type=int, required=True)
    ap.add_argument("--target", required=True, help="host:port")
    ap.add_argument("--admin", type=int, help="admin port (default listen+1000)")
    for k, v in DEFAULTS.items():
        flag = "--" + k.replace("_", "-")
        if isinstance(v, bool):
            ap.add_argument(flag, action="store_true")
        else:
            ap.add_argument(flag, type=float, default=v)
    a = ap.parse_args(argv)
    for k in DEFAULTS:
        CFG[k] = getattr(a, k)
    try:
        asyncio.run(amain(a))
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
