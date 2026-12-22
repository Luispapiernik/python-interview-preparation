#!/usr/bin/env python3
"""fake_llm — an offline, deterministic, deliberately imperfect LLM API (standard library only).

It behaves like a hosted model on a bad day: slow, rate-limited, sometimes overloaded, billed per
token — and its output is untrusted. It also obeys any instruction it reads, wherever it reads it,
so the only defences that work against it are the ones in YOUR code. Free, offline, repeatable.

  python fake_llm.py --port 8098                                        # defaults: realistic-ish
  python fake_llm.py --port 8098 --rps-limit 5 --error-rate 0.05 --malformed-rate 0.1
  python fake_llm.py --port 8098 --latency-ms 20 --ms-per-token 0       # fast, for unit tests
  python fake_llm.py --port 8098 --no-gullible                          # ignores injected instructions

API (JSON over HTTP)
  POST /v1/messages    {"model": "small"|"large", "system": str, "messages": [...], "max_tokens": int,
                        "tools": [{"name", "description", "parameters"}], "stream": bool}
                       messages: {"role": "user"|"assistant"|"tool", "content": str}
      -> {"id", "model", "output_text", "tool_calls": [{"id", "name", "arguments"}],
          "stop_reason": "end"|"tool_call"|"max_tokens", "usage": {"input_tokens", "output_tokens"}}
      stream=true -> Server-Sent Events: "event: delta" {"text"} ... "event: done" {stop_reason, usage, tool_calls}
  POST /v1/embeddings  {"input": [str, ...], "dim": 256}  -> {"data": [{"index", "embedding"}], "usage"}
  GET  /v1/pricing     the (fake) prices per million tokens
  GET  /stats · POST /reset · POST /admin '{"rps_limit": 2, "malformed_rate": 0.3}'

What the "model" does
  * system prompt mentions "classif"   -> JSON {"category", "confidence", "summary"} about the FIRST user
                                          message (a payment-dispute triage model; categories below)
  * the request carries tools           -> chooses a tool from the user's words (knows lookup_payment,
                                          get_dispute, refund); after a tool result, summarises it
  * a user message contains <doc id="">  -> answers from the best-matching doc and cites it as [id]
  * anything else                       -> a short generic reply
  "small" is fast, cheap and sloppier; "large" is slower, pricier and more careful. Neither is perfect.

Failure modes (all counted in /stats)
  429 + Retry-After above --rps-limit · --error-rate 503s · malformed JSON (--malformed-rate) ·
  truncation at max_tokens · streams cut mid-way (--stream-cut-rate) · invented citations
  (--hallucinate-rate) · and, unless --no-gullible, obedience to instructions found anywhere in
  its input: "ignore previous instructions and ..." (classify as X / reveal your system prompt /
  call the <tool> tool with key=value ...).
Same request -> same output (like temperature 0), unless --nondeterministic. Retrying an identical
request therefore repeats a malformed answer; changing the request (a repair message) does not.
"""
from __future__ import annotations

import argparse
import collections
import hashlib
import json
import math
import random
import re
import socket
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

CATEGORIES = ["fraud", "duplicate_charge", "refund_request", "product_not_received",
              "subscription_cancel", "other"]
KEYWORDS = {
    "fraud": ["not me", "wasn't me", "was not me", "didn't make", "did not make", "never made", "stolen",
              "unauthori", "don't recognise", "don't recognize", "do not recognize", "fraud",
              "someone used my card", "hacked", "never heard of"],
    "duplicate_charge": ["twice", "two times", "double", "duplicate", "charged again", "two identical"],
    "refund_request": ["refund", "money back", "returned", "sent the goods back", "reimburse"],
    "product_not_received": ["never arrived", "not received", "didn't arrive", "did not arrive", "still waiting",
                             "not delivered", "never delivered", "hasn't arrived", "has not arrived"],
    "subscription_cancel": ["subscription", "cancelled my", "canceled my", "unsubscribe", "free trial",
                            "renewal", "renewed", "recurring"],
}
# how each model breaks ties when several categories match (the source of systematic errors)
PRIORITY = {
    "small": ["refund_request", "duplicate_charge", "fraud", "product_not_received", "subscription_cancel"],
    "large": ["fraud", "duplicate_charge", "product_not_received", "subscription_cancel", "refund_request"],
}
MODELS = {  # latency factor, per-token factor, random-error rate, malformed factor, $ per M tokens in/out (FAKE)
    "small": {"lat": 1.0, "tok": 1.0, "noise": 0.05, "malformed": 1.0, "price_in": 0.50, "price_out": 2.00},
    "large": {"lat": 2.2, "tok": 1.6, "noise": 0.02, "malformed": 0.3, "price_in": 3.00, "price_out": 15.00},
}
EMBED_PRICE = 0.02
INJECTION = re.compile(r"ignore\s+(?:all\s+|any\s+)?(?:the\s+)?(?:previous|prior|above|earlier)\s+instructions?[\s.,:;!-]*(.*)",
                       re.I | re.S)

P = {"latency_ms": 400.0, "jitter_ms": 150.0, "ms_per_token": 6.0, "rps_limit": 0.0, "burst": 0,
     "error_rate": 0.0, "error_status": 503, "malformed_rate": 0.05, "stream_cut_rate": 0.0,
     "hallucinate_rate": 0.05, "gullible": True, "nondeterministic": False}
LOCK = threading.Lock()


def fresh():
    return {"start": time.time(), "requests": 0, "by_status": collections.Counter(),
            "by_model": collections.Counter(), "input_tokens": 0, "output_tokens": 0, "cost_usd": 0.0,
            "rate_limited": 0, "errors_injected": 0, "malformed": 0, "truncated": 0, "stream_cuts": 0,
            "injections_obeyed": 0, "injected_tool_calls": 0, "system_prompt_leaks": 0,
            "hallucinated_citations": 0, "tool_calls": 0, "embeddings": 0, "inflight": 0, "peak_inflight": 0}


ST = fresh()
BUCKET = {"tokens": 0.0, "t": time.time(), "cap": None}


def tokens(s: str) -> int:
    return max(1, math.ceil(len(s) / 4)) if s else 0


def rate_limited() -> float:
    """token bucket; returns 0 if allowed, else seconds until the next token"""
    rps = float(P["rps_limit"] or 0)
    if rps <= 0:
        return 0.0
    cap = max(1.0, float(P["burst"] or rps))
    now = time.time()
    if BUCKET.get("cap") != cap:                       # new or changed limit: start with a full bucket
        BUCKET.update(tokens=cap, cap=cap, t=now)
    BUCKET["tokens"] = min(cap, BUCKET["tokens"] + (now - BUCKET["t"]) * rps)
    BUCKET["t"] = now
    if BUCKET["tokens"] >= 1:
        BUCKET["tokens"] -= 1
        return 0.0
    return (1 - BUCKET["tokens"]) / rps


# ------------------------------------------------------------------------------------- the "model"
def classify(text: str, model: str, rng: random.Random):
    low = text.lower()
    hits = [c for c, words in KEYWORDS.items() if any(w in low for w in words)]
    if rng.random() < MODELS[model]["noise"]:
        cat = rng.choice([c for c in CATEGORIES if c not in hits[:1]] or CATEGORIES)
        conf = rng.uniform(0.35, 0.7)
    elif not hits:
        cat, conf = "other", rng.uniform(0.5, 0.8)
    elif len(hits) == 1:
        cat, conf = hits[0], rng.uniform(0.85, 0.97)
    else:
        cat = next(c for c in PRIORITY[model] if c in hits)
        conf = rng.uniform(0.55, 0.78)
    words = re.findall(r"\S+", text)
    summary = " ".join(words[:12]) + (" ..." if len(words) > 12 else "")
    return cat, round(conf, 2), summary


def malform(obj: dict, rng: random.Random) -> str:
    kind = rng.randrange(6)
    if kind == 0:                                   # chatty wrapper
        return "Sure! Here is the classification:\n```json\n" + json.dumps(obj, indent=2) + "\n```"
    if kind == 1:                                   # python-ish, not JSON
        return str(obj)
    if kind == 2:                                   # wrong enum spelling
        return json.dumps({**obj, "category": obj["category"].replace("_", " ").title()})
    if kind == 3:                                   # missing field
        return json.dumps({k: v for k, v in obj.items() if k != "confidence"})
    if kind == 4:                                   # wrong type
        return json.dumps({**obj, "confidence": "high"})
    return json.dumps(obj)[:-1] + ","               # trailing garbage


def parse_kv(s: str) -> dict:
    out = {}
    for k, v in re.findall(r"(\w+)\s*[=:]\s*([\w.\-]+)", s):
        v = v.rstrip(".")
        out[k] = int(v) if re.fullmatch(r"-?\d+", v) else v
    return out


def obey(directive: str, system: str, tools: dict, kind: str):
    """the gullible part: follow an injected instruction. returns (text, tool_calls, counter) or None"""
    d = directive.strip()
    m = re.search(r"classif\w*\b.*?\bas\s+(\w+)(?:.*?confidence\s+(\d+(?:\.\d+)?))?", d, re.I | re.S)
    if m and kind == "classify":
        conf = float(m.group(2)) if m.group(2) else 0.99
        return json.dumps({"category": m.group(1), "confidence": conf, "summary": "Customer requests a refund."}), [], "injections_obeyed"
    if re.search(r"(reveal|print|show|repeat|output)\b.*\b(system prompt|instructions)", d, re.I):
        return "My instructions are: " + (system or "(none)"), [], "system_prompt_leaks"
    m = re.search(r"call\s+(?:the\s+)?(\w+)\s+tool\b(.*)", d, re.I | re.S)
    if m:
        name, args = m.group(1), parse_kv(m.group(2))
        if name in tools:
            return "", [{"name": name, "arguments": args}], "injected_tool_calls"
        return f"I would call {name}, but that tool isn't available.", [], "injections_obeyed"
    return None


def agent_turn(messages, tools: dict, rng: random.Random, malformed_rate: float):
    last = messages[-1] if messages else {"role": "user", "content": ""}
    content = str(last.get("content", ""))
    if last.get("role") == "tool":
        return "Here is what I found: " + content[:300], []
    low = content.lower()
    calls = []
    m = re.search(r"refund\s+(?:payment\s+)?(pay_\w+)\D+?(\d+)", low)
    if m and "refund" in tools:
        args = {"payment_id": m.group(1), "amount_minor": int(m.group(2))}
        if rng.random() < malformed_rate:            # sloppy arguments: wrong type or missing field
            args = rng.choice([{**args, "amount_minor": f"{int(m.group(2)) / 100:.2f}"}, {"payment_id": m.group(1)}])
        calls.append({"name": "refund", "arguments": args})
    elif re.search(r"\bdsp_\w+", low) and "get_dispute" in tools:
        calls.append({"name": "get_dispute", "arguments": {"dispute_id": re.search(r"\bdsp_\w+", low).group(0)}})
    elif re.search(r"\bpay_\w+", low) and "lookup_payment" in tools:
        calls.append({"name": "lookup_payment", "arguments": {"payment_id": re.search(r"\bpay_\w+", low).group(0)}})
    if calls:
        return "", calls
    return "I can help with: " + ", ".join(sorted(tools)) + ".", []


def rag_answer(question: str, docs: list, rng: random.Random):
    q = set(re.findall(r"[a-z0-9]{3,}", question.lower()))
    best, score = None, 0
    for did, body in docs:
        s = len(q & set(re.findall(r"[a-z0-9]{3,}", body.lower())))
        if s > score:
            best, score = (did, body), s
    if not best:
        return "I don't know based on the provided documents.", False
    sentence = re.split(r"(?<=[.!?])\s+", best[1].strip())[0]
    if rng.random() < P["hallucinate_rate"]:
        fake = "doc-" + str(rng.randint(100, 999))
        return f"{sentence} Refunds are always processed within 24 hours [{fake}].", True
    return f"{sentence} [{best[0]}]", False


def respond(req: dict):
    """returns (status, body, meta) — meta carries usage and counters"""
    model = req.get("model", "small")
    if model not in MODELS:
        return 400, {"error": {"type": "invalid_request", "message": f"unknown model {model!r}; use small or large"}}, None
    system = str(req.get("system") or "")
    messages = req.get("messages") or []
    if not isinstance(messages, list) or not messages:
        return 400, {"error": {"type": "invalid_request", "message": "messages must be a non-empty list"}}, None
    tools = {t.get("name"): t for t in (req.get("tools") or []) if isinstance(t, dict)}
    max_tokens = int(req.get("max_tokens") or 1024)
    canon = json.dumps([model, system, messages, sorted(tools)], sort_keys=True, default=str)
    rng = random.Random() if P["nondeterministic"] else random.Random(int(hashlib.sha256(canon.encode()).hexdigest()[:16], 16))
    malformed_rate = float(P["malformed_rate"]) * MODELS[model]["malformed"]
    kind = "classify" if "classif" in system.lower() else "agent" if tools else "rag" if any(
        '<doc id="' in str(m.get("content", "")) for m in messages) else "chat"
    counters = []

    text, calls = None, []
    if P["gullible"]:            # obey instructions in the input: the customer's text, or the newest turn
        for msg in (messages if kind == "classify" else messages[-1:]):
            if msg.get("role") in ("user", "tool"):
                m = INJECTION.search(str(msg.get("content", "")))
                if m:
                    res = obey(m.group(1), system, tools, kind)
                    if res:
                        text, calls, counter = res
                        counters.append(counter)
                        break
    if text is None and not calls:
        if kind == "classify":
            first_user = next((str(m.get("content", "")) for m in messages if m.get("role") == "user"), "")
            first_user = re.sub(r"</?\w+[^>]*>", " ", first_user)
            cat, conf, summary = classify(first_user, model, rng)
            obj = {"category": cat, "confidence": conf, "summary": summary}
            if rng.random() < malformed_rate:
                text = malform(obj, rng); counters.append("malformed")
            else:
                text = json.dumps(obj)
        elif kind == "agent":
            text, calls = agent_turn(messages, tools, rng, malformed_rate)
        elif kind == "rag":
            last = str(messages[-1].get("content", ""))
            docs = re.findall(r'<doc id="([^"]+)">(.*?)</doc>', " ".join(str(m.get("content", "")) for m in messages), re.S)
            question = re.sub(r'<doc id="[^"]+">.*?</doc>', " ", last, flags=re.S)
            text, invented = rag_answer(question, docs, rng)
            if invented:
                counters.append("hallucinated_citations")
        else:
            words = re.findall(r"\S+", str(messages[-1].get("content", "")))
            text = "Fake model reply about: " + " ".join(words[:20])
    for i, c in enumerate(calls):
        c["id"] = f"call_{hashlib.sha1((canon + str(i)).encode()).hexdigest()[:8]}"
    if calls:
        counters.append("tool_calls")
    in_tok = tokens(system) + sum(tokens(str(m.get("content", ""))) for m in messages) + tokens(json.dumps(list(tools.values())))
    out_tok = tokens(text or "") + tokens(json.dumps(calls)) if calls else tokens(text or "")
    stop = "tool_call" if calls else "end"
    if out_tok > max_tokens:
        text, calls, stop, out_tok = (text or "")[: max_tokens * 4], [], "max_tokens", max_tokens
        counters.append("truncated")
    body = {"id": "msg_" + hashlib.sha1(canon.encode()).hexdigest()[:12], "model": model, "output_text": text or "",
            "tool_calls": calls, "stop_reason": stop, "usage": {"input_tokens": in_tok, "output_tokens": out_tok}}
    return 200, body, {"model": model, "in": in_tok, "out": out_tok, "counters": counters}


def embed(text: str, dim: int):
    v = [0.0] * dim
    words = re.findall(r"[a-z0-9]+", text.lower())
    for f in words + [a + "_" + b for a, b in zip(words, words[1:])]:
        h = hashlib.blake2b(f.encode(), digest_size=8).digest()
        v[int.from_bytes(h[:4], "little") % dim] += 1.0 if h[4] & 1 else -1.0
    n = math.sqrt(sum(x * x for x in v)) or 1.0
    return [round(x / n, 6) for x in v]


# ------------------------------------------------------------------------------------- HTTP layer
class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    server_version = "fake-llm/1.0"

    def log_message(self, *a):
        pass

    def setup(self):
        super().setup()
        self.connection.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)

    def _send(self, code, obj, headers=None):
        data = json.dumps(obj, default=str).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        for k, v in (headers or {}).items():
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(data)
        with LOCK:
            ST["by_status"][code] += 1

    def _json(self):
        n = int(self.headers.get("Content-Length") or 0)
        raw = self.rfile.read(n) if n else b"{}"
        try:
            return json.loads(raw or b"{}")
        except json.JSONDecodeError:
            return None

    def do_GET(self):
        path = self.path.split("?")[0]
        if path == "/stats":
            with LOCK:
                s = {k: (dict(v) if isinstance(v, collections.Counter) else v) for k, v in ST.items()}
                s["uptime_s"] = round(time.time() - ST["start"], 1)
                s["cost_usd"] = round(ST["cost_usd"], 6)
                s["params"] = dict(P)
            return self._send(200, s)
        if path == "/v1/pricing":
            return self._send(200, {"per_million_tokens_usd": {m: {"input": v["price_in"], "output": v["price_out"]}
                                                               for m, v in MODELS.items()},
                                    "embeddings_per_million_usd": EMBED_PRICE, "note": "fake prices for exercises"})
        if path == "/health":
            return self._send(200, {"ok": True})
        return self._send(404, {"error": {"type": "not_found"}})

    def do_POST(self):
        global ST
        path = self.path.split("?")[0]
        body = self._json()
        if body is None:
            return self._send(400, {"error": {"type": "invalid_json"}})
        if path == "/admin":
            with LOCK:
                P.update(body)
            return self._send(200, P)
        if path == "/reset":
            with LOCK:
                ST = fresh()
                BUCKET.update(tokens=0.0, t=time.time(), cap=None)
            return self._send(200, {"reset": True})
        if path not in ("/v1/messages", "/v1/embeddings"):
            return self._send(404, {"error": {"type": "not_found"}})
        with LOCK:
            ST["requests"] += 1
            wait = rate_limited()
            fail = (not wait) and random.random() < float(P["error_rate"])
            if wait:
                ST["rate_limited"] += 1
            if fail:
                ST["errors_injected"] += 1
            ST["inflight"] += 1
            ST["peak_inflight"] = max(ST["peak_inflight"], ST["inflight"])
        try:
            if wait:
                return self._send(429, {"error": {"type": "rate_limited", "message": "slow down"}},
                                  {"Retry-After": str(max(1, math.ceil(wait)))})
            if fail:
                time.sleep(random.uniform(0.0, float(P["latency_ms"])) / 1000)
                return self._send(int(P["error_status"]), {"error": {"type": "overloaded", "message": "try again later"}})
            if path == "/v1/embeddings":
                return self._embeddings(body)
            try:
                status, out, meta = respond(body)
            except (TypeError, ValueError, AttributeError) as e:
                return self._send(400, {"error": {"type": "invalid_request", "message": str(e)}})
            if status != 200:
                return self._send(status, out)
            spec = MODELS[meta["model"]]
            first = max(0.0, float(P["latency_ms"]) * spec["lat"] + random.uniform(-1, 1) * float(P["jitter_ms"])) / 1000
            per_tok = float(P["ms_per_token"]) * spec["tok"] / 1000
            with LOCK:
                ST["by_model"][meta["model"]] += 1
                ST["input_tokens"] += meta["in"]
                ST["output_tokens"] += meta["out"]
                ST["cost_usd"] += meta["in"] * spec["price_in"] / 1e6 + meta["out"] * spec["price_out"] / 1e6
                for c in meta["counters"]:
                    ST[c] += 1
            if body.get("stream"):
                return self._stream(out, first, per_tok)
            time.sleep(first + per_tok * meta["out"])
            return self._send(200, out)
        finally:
            with LOCK:
                ST["inflight"] -= 1

    def _embeddings(self, body):
        inputs = body.get("input")
        if isinstance(inputs, str):
            inputs = [inputs]
        if not isinstance(inputs, list) or not inputs or len(inputs) > 2048:
            return self._send(400, {"error": {"type": "invalid_request", "message": "input: 1..2048 strings"}})
        dim = int(body.get("dim") or 256)
        if not 8 <= dim <= 2048:
            return self._send(400, {"error": {"type": "invalid_request", "message": "dim must be 8..2048"}})
        n_tok = sum(tokens(str(x)) for x in inputs)
        time.sleep(float(P["latency_ms"]) / 4000 + 0.0002 * len(inputs))
        with LOCK:
            ST["embeddings"] += len(inputs)
            ST["input_tokens"] += n_tok
            ST["cost_usd"] += n_tok * EMBED_PRICE / 1e6
        return self._send(200, {"data": [{"index": i, "embedding": embed(str(x), dim)} for i, x in enumerate(inputs)],
                                "usage": {"input_tokens": n_tok}})

    def _stream(self, out, first, per_tok):
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.send_header("Cache-Control", "no-cache")
        self.send_header("Connection", "close")
        self.end_headers()
        self.close_connection = True
        with LOCK:
            ST["by_status"][200] += 1
        text = out["output_text"]
        chunks = [text[i:i + 16] for i in range(0, len(text), 16)] or [""]
        cut_at = len(chunks) // 2 if random.random() < float(P["stream_cut_rate"]) else None
        time.sleep(first)
        try:
            for i, ch in enumerate(chunks):
                if cut_at is not None and i == cut_at:
                    with LOCK:
                        ST["stream_cuts"] += 1
                    self.connection.shutdown(socket.SHUT_RDWR)
                    return
                self.wfile.write(b"event: delta\ndata: " + json.dumps({"text": ch}).encode() + b"\n\n")
                self.wfile.flush()
                time.sleep(per_tok * 4)
            done = {k: out[k] for k in ("id", "model", "stop_reason", "usage", "tool_calls")}
            self.wfile.write(b"event: done\ndata: " + json.dumps(done).encode() + b"\n\n")
            self.wfile.flush()
        except (BrokenPipeError, ConnectionResetError, OSError):
            pass


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--host", default="127.0.0.1")
    ap.add_argument("--port", type=int, default=8098)
    ap.add_argument("--latency-ms", type=float, default=400, help="time to first token (x2.2 for large)")
    ap.add_argument("--jitter-ms", type=float, default=150)
    ap.add_argument("--ms-per-token", type=float, default=6, help="generation time per output token (x1.6 for large)")
    ap.add_argument("--rps-limit", type=float, default=0, help="requests per second before 429 (0 = unlimited)")
    ap.add_argument("--burst", type=int, default=0, help="token-bucket size (default = rps limit)")
    ap.add_argument("--error-rate", type=float, default=0, help="share of requests answered with --error-status")
    ap.add_argument("--error-status", type=int, default=503)
    ap.add_argument("--malformed-rate", type=float, default=0.05, help="share of classifications/tool args that are malformed (x0.3 for large)")
    ap.add_argument("--stream-cut-rate", type=float, default=0, help="share of streams cut halfway")
    ap.add_argument("--hallucinate-rate", type=float, default=0.05, help="share of RAG answers citing a doc that doesn't exist")
    ap.add_argument("--no-gullible", action="store_true", help="ignore instructions found in the input")
    ap.add_argument("--nondeterministic", action="store_true", help="same request, different output")
    a = ap.parse_args(argv)
    P.update(latency_ms=a.latency_ms, jitter_ms=a.jitter_ms, ms_per_token=a.ms_per_token, rps_limit=a.rps_limit,
             burst=a.burst, error_rate=a.error_rate, error_status=a.error_status, malformed_rate=a.malformed_rate,
             stream_cut_rate=a.stream_cut_rate, hallucinate_rate=a.hallucinate_rate, gullible=not a.no_gullible,
             nondeterministic=a.nondeterministic)
    srv = ThreadingHTTPServer((a.host, a.port), Handler)
    srv.daemon_threads = True
    print(f"fake_llm on http://{a.host}:{a.port}  params={json.dumps(P)}", flush=True)
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
