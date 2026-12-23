/* ==========================================================================
   Study Hub extras — concept simulators, chapter quizzes, interactive
   self-checks, the interview simulator and the in-browser Python runner.
   Hand-written; never touched by rebuild.py. Pure logic lives in `L` and is
   exported for Node tests (site/tests/test_extras.js).
   ========================================================================== */
(function (root) {
  "use strict";

  /* ======================================================================
     PURE LOGIC
     ====================================================================== */
  var L = {};

  L.rng = function (seed) {                       // mulberry32 — deterministic simulations
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
  L.hash = function (s) {                         // FNV-1a + murmur3 finaliser
    var h = 0x811c9dc5;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
    h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
    return h >>> 0;
  };

  /* ---------------- 1. isolation levels: a tiny MVCC engine ---------------- */
  L.iso = (function () {
    var LV = { RU: "READ UNCOMMITTED", RC: "READ COMMITTED", RR: "REPEATABLE READ", SER: "SERIALIZABLE" };
    var SC = {
      dirty: {
        title: "Dirty read", init: { alice: 100 },
        steps: [
          { t: 1, op: "begin" },
          { t: 1, op: "write", key: "alice", set: 500, sql: "UPDATE accounts SET balance = 500 WHERE name = 'alice'" },
          { t: 2, op: "begin" },
          { t: 2, op: "read", key: "alice", tag: "a", sql: "SELECT balance FROM accounts WHERE name = 'alice'" },
          { t: 1, op: "rollback" },
          { t: 2, op: "read", key: "alice", tag: "b", sql: "SELECT balance FROM accounts WHERE name = 'alice'" },
          { t: 2, op: "commit" }],
        judge: function (v) {
          var saw = v.filter(function (x) { return x.v === 500; }).length;
          return { anomaly: saw > 0, verdict: saw ? "T2 read 500 — a value that was rolled back." : "T2 never saw the uncommitted 500. PostgreSQL never exposes uncommitted row versions at any level; READ UNCOMMITTED behaves exactly like READ COMMITTED." };
        }
      },
      nonrepeatable: {
        title: "Non-repeatable read", init: { alice: 100 },
        steps: [
          { t: 1, op: "begin" },
          { t: 1, op: "read", key: "alice", tag: "a", sql: "SELECT balance FROM accounts WHERE name = 'alice'" },
          { t: 2, op: "begin" },
          { t: 2, op: "write", key: "alice", set: 200, sql: "UPDATE accounts SET balance = 200 WHERE name = 'alice'" },
          { t: 2, op: "commit" },
          { t: 1, op: "read", key: "alice", tag: "b", sql: "SELECT balance FROM accounts WHERE name = 'alice'" },
          { t: 1, op: "commit" }],
        judge: function (v) {
          var a = v.filter(function (x) { return x.tag === "a"; })[0], b = v.filter(function (x) { return x.tag === "b"; })[0];
          return a.v !== b.v ? { anomaly: true, verdict: "T1 read the same row twice and got " + a.v + " then " + b.v + ". Read Committed takes a new snapshot for every statement." }
            : { anomaly: false, verdict: "T1 saw " + a.v + " both times: one snapshot for the whole transaction." };
        }
      },
      phantom: {
        title: "Phantom read", init: { alice: 100, bob: 150 },
        steps: [
          { t: 1, op: "begin" },
          { t: 1, op: "count", pred: function (v) { return v > 50; }, tag: "a", sql: "SELECT count(*) FROM accounts WHERE balance > 50" },
          { t: 2, op: "begin" },
          { t: 2, op: "insert", key: "carol", set: 300, sql: "INSERT INTO accounts VALUES ('carol', 300)" },
          { t: 2, op: "commit" },
          { t: 1, op: "count", pred: function (v) { return v > 50; }, tag: "b", sql: "SELECT count(*) FROM accounts WHERE balance > 50" },
          { t: 1, op: "commit" }],
        judge: function (v) {
          var a = v[0].v, b = v[1].v;
          return a !== b ? { anomaly: true, verdict: "The same query returned " + a + " then " + b + " rows: a phantom appeared." }
            : { anomaly: false, verdict: "Both counts returned " + a + ". PostgreSQL's Repeatable Read prevents phantoms — stricter than the SQL standard requires." };
        }
      },
      lostupdate: {
        title: "Lost update (read, compute in Python, write)", init: { alice: 100 },
        steps: [
          { t: 1, op: "begin" }, { t: 2, op: "begin" },
          { t: 1, op: "read", key: "alice", sql: "SELECT balance … → app computes balance − 10" },
          { t: 2, op: "read", key: "alice", sql: "SELECT balance … → app computes balance − 10" },
          { t: 1, op: "write", key: "alice", fromRead: -10, sql: "UPDATE accounts SET balance = :computed" },
          { t: 1, op: "commit" },
          { t: 2, op: "write", key: "alice", fromRead: -10, sql: "UPDATE accounts SET balance = :computed" },
          { t: 2, op: "commit" }],
        judge: function (v, f, T) {
          if (T[2].state === "aborted") return { anomaly: false, verdict: "T2 failed with 40001 because the row changed after its snapshot. The application must retry the whole transaction — and on retry it reads 90 and writes 80." };
          return f.alice === 80 ? { anomaly: false, verdict: "Final balance 80 — both debits applied." } : { anomaly: true, verdict: "Final balance " + f.alice + ", but two debits of 10 should leave 80. T1's update was silently overwritten. Fix: SELECT … FOR UPDATE, an atomic UPDATE, a version column, or Repeatable Read." };
        }
      },
      atomic: {
        title: "Same debits, atomic UPDATE", init: { alice: 100 },
        steps: [
          { t: 1, op: "begin" }, { t: 2, op: "begin" },
          { t: 2, op: "read", key: "alice", sql: "SELECT balance … (T2's snapshot starts here)" },
          { t: 1, op: "write", key: "alice", atomic: -10, sql: "UPDATE accounts SET balance = balance - 10" },
          { t: 1, op: "commit" },
          { t: 2, op: "write", key: "alice", atomic: -10, sql: "UPDATE accounts SET balance = balance - 10" },
          { t: 2, op: "commit" }],
        judge: function (v, f, T) {
          if (T[2].state === "aborted") return { anomaly: false, verdict: "T2 failed with 40001: at Repeatable Read and above, updating a row that changed after your snapshot is a serialization failure. Retry, and it succeeds." };
          return f.alice === 80 ? { anomaly: false, verdict: "Final balance 80. Under Read Committed, PostgreSQL re-reads the latest committed row for an UPDATE (EvalPlanQual), so the atomic decrement can't be lost." } : { anomaly: true, verdict: "Final balance " + f.alice + "." };
        }
      },
      writeskew: {
        title: "Write skew (doctors on call)", init: { alice: 1, bob: 1 },
        steps: [
          { t: 1, op: "begin" }, { t: 2, op: "begin" },
          { t: 1, op: "count", pred: function (v) { return v === 1; }, sql: "SELECT count(*) FROM doctors WHERE on_call   -- 2, so Alice may leave" },
          { t: 2, op: "count", pred: function (v) { return v === 1; }, sql: "SELECT count(*) FROM doctors WHERE on_call   -- 2, so Bob may leave" },
          { t: 1, op: "write", key: "alice", set: 0, sql: "UPDATE doctors SET on_call = false WHERE name = 'alice'" },
          { t: 2, op: "write", key: "bob", set: 0, sql: "UPDATE doctors SET on_call = false WHERE name = 'bob'" },
          { t: 1, op: "commit" }, { t: 2, op: "commit" }],
        judge: function (v, f, T) {
          var on = (f.alice ? 1 : 0) + (f.bob ? 1 : 0);
          if (T[2].state === "aborted") return { anomaly: false, verdict: "SSI detected the read/write dependency cycle and aborted T2 at commit. One doctor stays on call; T2 retries and now sees only one doctor." };
          return on === 0 ? { anomaly: true, verdict: "Both committed: nobody is on call. Each transaction was valid alone; together they broke the invariant. Snapshot isolation can't see it — only SERIALIZABLE (SSI) catches write skew." } : { anomaly: false, verdict: on + " doctor(s) on call." };
        }
      }
    };

    function run(id, level) {
      var sc = SC[id], rr = level === "RR" || level === "SER", ser = level === "SER";
      var seq = 0, ver = {};
      Object.keys(sc.init).forEach(function (k) { ver[k] = [{ v: sc.init[k], s: 0 }]; });
      function mk() { return { snap: null, start: null, w: {}, r: {}, last: {}, ins: false, state: "idle", commit: null }; }
      var T = { 1: mk(), 2: mk() }, rows = [], vals = [];
      function latest(k) { var l = ver[k]; return l && l.length ? l[l.length - 1] : null; }
      function vis(t, k) {
        if (k in t.w) return t.w[k];
        var lim = rr ? t.snap : seq, l = ver[k] || [];
        for (var i = l.length - 1; i >= 0; i--) if (l[i].s <= lim) return l[i].v;
        return undefined;
      }
      function touch(t) { if (t.snap === null) { t.snap = seq; t.start = seq; } }
      function keys(t) { var o = {}; Object.keys(ver).concat(Object.keys(t.w)).forEach(function (k) { o[k] = 1; }); return Object.keys(o); }
      sc.steps.forEach(function (st) {
        var t = T[st.t], row = { t: st.t, sql: st.sql || st.op.toUpperCase(), out: "", err: "" };
        if (t.state === "aborted" && st.op !== "rollback") { row.out = "— (transaction already aborted)"; rows.push(row); return; }
        if (st.op === "begin") { t.state = "active"; row.sql = "BEGIN ISOLATION LEVEL " + LV[level]; }
        else if (st.op === "read") {
          touch(t); var v = vis(t, st.key); t.r[st.key] = 1; t.last[st.key] = v; row.out = "→ " + v;
          vals.push({ t: st.t, tag: st.tag, v: v });
        } else if (st.op === "count") {
          touch(t); var n = 0;
          keys(t).forEach(function (k) { var v2 = vis(t, k); t.r[k] = 1; if (v2 !== undefined && st.pred(v2)) n++; });
          t.r["#pred"] = 1; row.out = "→ " + n; vals.push({ t: st.t, tag: st.tag, v: n });
        } else if (st.op === "write" || st.op === "insert") {
          touch(t);
          var L0 = latest(st.key);
          if (rr && st.op === "write" && L0 && L0.s > t.snap) {
            t.state = "aborted"; row.err = "ERROR: could not serialize access due to concurrent update (SQLSTATE 40001)"; rows.push(row); return;
          }
          var nv;
          if (st.set !== undefined) nv = st.set;
          else if (st.atomic !== undefined) nv = (rr ? vis(t, st.key) : (st.key in t.w ? t.w[st.key] : L0.v)) + st.atomic;
          else nv = t.last[st.key] + st.fromRead;
          t.w[st.key] = nv; if (st.op === "insert") t.ins = true;
          row.out = st.op === "insert" ? "INSERT 0 1" : "UPDATE 1   (row → " + nv + ")";
        } else if (st.op === "commit") {
          if (ser) {
            var o = T[st.t === 1 ? 2 : 1];
            if (o.state === "committed" && o.commit > t.start) {
              var oW = Object.keys(o.w).concat(o.ins ? ["#pred"] : []), tW = Object.keys(t.w).concat(t.ins ? ["#pred"] : []);
              var a = oW.some(function (k) { return t.r[k]; }), b = tW.some(function (k) { return o.r[k]; });
              if (a && b) { t.state = "aborted"; row.err = "ERROR: could not serialize access due to read/write dependencies among transactions (SQLSTATE 40001)"; rows.push(row); return; }
            }
          }
          seq++;
          Object.keys(t.w).forEach(function (k) { (ver[k] = ver[k] || []).push({ v: t.w[k], s: seq }); });
          t.commit = seq; t.state = "committed"; row.out = "COMMIT";
        } else if (st.op === "rollback") { t.state = "aborted"; t.w = {}; row.out = "ROLLBACK"; }
        rows.push(row);
      });
      var final = {};
      Object.keys(ver).forEach(function (k) { final[k] = latest(k).v; });
      var res = sc.judge(vals, final, T);
      return { rows: rows, final: final, anomaly: res.anomaly, verdict: res.verdict, level: level };
    }
    return { scenarios: SC, levels: LV, run: run };
  })();

  /* ---------------- 2. MQTT QoS packet flow ---------------- */
  L.mqtt = function (qos, drops) {
    drops = drops || {};
    var used = {}, ev = [], delivered = 0, stored = false;
    function send(from, pkt, suffix) {
      var lost = !!drops[pkt] && !used[pkt];
      if (lost) used[pkt] = 1;
      ev.push({ from: from, pkt: pkt, label: pkt + (suffix || ""), lost: lost });
      return !lost;
    }
    function note(t) { ev.push({ note: t }); }
    var i;
    if (qos === 0) {
      if (send("C", "PUBLISH")) { delivered++; note("broker delivers to subscribers"); }
      else note("lost — QoS 0 never retransmits");
    } else if (qos === 1) {
      for (i = 0; i < 6; i++) {
        if (send("C", "PUBLISH", i ? " (DUP)" : "")) {
          delivered++; note("broker delivers (delivery #" + delivered + ")");
          if (send("B", "PUBACK")) break;
          note("PUBACK lost — client times out and retransmits");
        } else note("PUBLISH lost — client times out and retransmits");
      }
    } else {
      for (i = 0; i < 6; i++) {
        if (send("C", "PUBLISH", i ? " (DUP)" : "")) {
          if (!stored) { stored = true; delivered++; note("broker stores the packet id and delivers once"); }
          else note("packet id already stored — duplicate NOT delivered");
          if (send("B", "PUBREC")) break;
          note("PUBREC lost — client retransmits PUBLISH");
        } else note("PUBLISH lost — client retransmits");
      }
      for (i = 0; i < 6; i++) {
        if (send("C", "PUBREL", i ? " (resend)" : "")) {
          stored = false;
          if (send("B", "PUBCOMP")) break;
          note("PUBCOMP lost — client resends PUBREL; broker answers PUBCOMP again");
        } else note("PUBREL lost — client resends PUBREL");
      }
    }
    return { events: ev, delivered: delivered, packets: ev.filter(function (e) { return e.pkt; }).length,
      verdict: delivered === 0 ? "lost" : delivered === 1 ? "exactly once" : "duplicated ×" + delivered };
  };

  /* ---------------- 3. C3 linearisation ---------------- */
  L.c3 = function (src) {
    var defs = {}, order = [], errors = [];
    String(src).split("\n").forEach(function (line) {
      line = line.replace(/#.*/, "").trim();
      if (!line) return;
      var m = line.match(/^(?:class\s+)?([A-Za-z_]\w*)\s*(?:\(([^)]*)\))?\s*:?\s*(?:pass|\.\.\.)?\s*$/);
      if (!m) { errors.push("Can't parse: " + line); return; }
      defs[m[1]] = (m[2] || "").split(",").map(function (x) { return x.trim(); }).filter(function (x) { return x && x !== "object"; });
      order.push(m[1]);
    });
    var memo = {}, traces = {};
    function lin(c, stack) {
      if (memo[c]) return memo[c];
      if (!(c in defs)) throw new Error("NameError: name '" + c + "' is not defined");
      if (stack.indexOf(c) >= 0) throw new Error("Cycle in the class graph at " + c);
      var bases = defs[c];
      var seqs = bases.map(function (b) { return lin(b, stack.concat(c)).slice(); });
      seqs.push(bases.slice());
      var res = [c], steps = [];
      for (;;) {
        seqs = seqs.filter(function (s) { return s.length; });
        if (!seqs.length) break;
        var cand = null;
        for (var i = 0; i < seqs.length && cand === null; i++) {
          var h = seqs[i][0];
          if (!seqs.some(function (s) { return s.indexOf(h) > 0; })) cand = h;
        }
        steps.push({ lists: seqs.map(function (s) { return s.slice(); }), pick: cand });
        if (cand === null) {
          var heads = [];                          // CPython names the conflicting heads, not the direct bases
          seqs.forEach(function (s) { if (heads.indexOf(s[0]) < 0) heads.push(s[0]); });
          var e = new Error("TypeError: Cannot create a consistent method resolution order (MRO) for bases " + heads.join(", "));
          e.steps = steps; throw e;
        }
        res.push(cand);
        seqs.forEach(function (s) { if (s[0] === cand) s.shift(); });
      }
      traces[c] = steps;
      return (memo[c] = res);
    }
    var classes = order.map(function (c) {
      try { return { cls: c, mro: lin(c, []).concat("object"), steps: traces[c] || [] }; }
      catch (e) { return { cls: c, error: e.message, steps: e.steps || [] }; }
    });
    return { classes: classes, errors: errors };
  };

  /* ---------------- 4. TCP connection lifecycle ---------------- */
  L.tcp = (function () {
    var A = {
      listen:      { label: "Server: listen()", ok: function (s) { return s.s === "CLOSED" && s.c === "CLOSED"; },
                     go: [["s", "LISTEN", null]] },
      connect:     { label: "Client: connect()", ok: function (s) { return s.c === "CLOSED" && s.s === "LISTEN"; },
                     go: [["c", "SYN_SENT", "SYN →"], ["s", "SYN_RECEIVED", "← SYN-ACK"], ["c", "ESTABLISHED", "ACK →"], ["s", "ESTABLISHED", null]] },
      clientClose: { label: "Client: close() first", ok: function (s) { return s.c === "ESTABLISHED" && s.s === "ESTABLISHED"; },
                     go: [["c", "FIN_WAIT_1", "FIN →"], ["s", "CLOSE_WAIT", "← ACK"], ["c", "FIN_WAIT_2", null]] },
      serverClose: { label: "Server: close() first", ok: function (s) { return s.c === "ESTABLISHED" && s.s === "ESTABLISHED"; },
                     go: [["s", "FIN_WAIT_1", "← FIN"], ["c", "CLOSE_WAIT", "ACK →"], ["s", "FIN_WAIT_2", null]] },
      serverFinish:{ label: "Server app: close() after peer", ok: function (s) { return s.s === "CLOSE_WAIT"; },
                     go: [["s", "LAST_ACK", "← FIN"], ["c", "TIME_WAIT", "ACK →"], ["s", "CLOSED", null]] },
      clientFinish:{ label: "Client app: close() after peer", ok: function (s) { return s.c === "CLOSE_WAIT"; },
                     go: [["c", "LAST_ACK", "FIN →"], ["s", "TIME_WAIT", "← ACK"], ["c", "CLOSED", null]] },
      wait:        { label: "Wait 2×MSL (~60 s on Linux)", ok: function (s) { return s.c === "TIME_WAIT" || s.s === "TIME_WAIT"; },
                     go: null },
      reset:       { label: "Reset", ok: function () { return true; }, go: null }
    };
    var NOTE = {
      CLOSED: "No connection.", LISTEN: "Waiting for SYNs on a port.", SYN_SENT: "Sent SYN, awaiting SYN-ACK.",
      SYN_RECEIVED: "Half-open: SYN-ACK sent. A SYN flood fills this table — SYN cookies defend it.",
      ESTABLISHED: "Data flows. The handshake cost one round trip — why connection pools matter.",
      FIN_WAIT_1: "Sent FIN, awaiting its ACK.", FIN_WAIT_2: "Our side is closed; waiting for the peer's FIN.",
      CLOSE_WAIT: "The peer closed. If this side stays here, the APPLICATION never called close() — a leak in your code.",
      LAST_ACK: "Sent our FIN, awaiting the final ACK.",
      TIME_WAIT: "The active closer waits 2×MSL so late duplicates die and the final ACK can be resent. Many short outbound connections pile these up — pool connections."
    };
    function init() { return { c: "CLOSED", s: "CLOSED", log: [] }; }
    function step(st, a) {
      var n = { c: st.c, s: st.s, log: st.log.slice() };
      if (a === "reset") return init();
      if (!A[a] || !A[a].ok(st)) return st;
      if (a === "wait") {
        if (n.c === "TIME_WAIT") n.c = "CLOSED"; if (n.s === "TIME_WAIT") n.s = "CLOSED";
        n.log.push({ pkt: "", text: "2×MSL elapsed → CLOSED" }); return n;
      }
      A[a].go.forEach(function (g) { n[g[0]] = g[1]; if (g[2]) n.log.push({ pkt: g[2], text: (g[0] === "c" ? "client " : "server ") + "→ " + g[1] }); else n.log.push({ pkt: "", text: (g[0] === "c" ? "client " : "server ") + "→ " + g[1] }); });
      return n;
    }
    function actions(st) { return Object.keys(A).filter(function (k) { return k !== "reset" && A[k].ok(st); }); }
    return { A: A, NOTE: NOTE, init: init, step: step, actions: actions };
  })();

  /* ---------------- 5. consistent hashing vs mod-N ---------------- */
  L.ring = function (nodes, vnodes, keys) {
    function build(n) {
      var pts = [];
      for (var i = 0; i < n; i++) for (var v = 0; v < vnodes; v++) pts.push({ h: L.hash("node-" + i + "#" + v), n: i });
      pts.sort(function (a, b) { return a.h - b.h; });
      return pts;
    }
    function owner(pts, h) {
      var lo = 0, hi = pts.length;
      while (lo < hi) { var mid = (lo + hi) >> 1; if (pts[mid].h < h) lo = mid + 1; else hi = mid; }
      return pts[lo % pts.length].n;
    }
    var A = build(nodes), B = build(nodes + 1), mr = 0, mm = 0, la = [], lb = [], i;
    for (i = 0; i < nodes; i++) la.push(0);
    for (i = 0; i <= nodes; i++) lb.push(0);
    for (var k = 0; k < keys; k++) {
      var h = L.hash("key:" + k), a = owner(A, h), b = owner(B, h);
      if (a !== b) mr++;
      la[a]++; lb[b]++;
      if (h % nodes !== h % (nodes + 1)) mm++;
    }
    var mean = keys / nodes;
    return { movedRing: mr / keys, movedMod: mm / keys, ideal: 1 / (nodes + 1), loadBefore: la, loadAfter: lb,
      maxOverMean: Math.max.apply(null, la) / mean };
  };

  /* ---------------- 6. retries, jitter and circuit breakers ---------------- */
  L.breaker = function (strategy, seed) {
    var R = L.rng(seed || 7), TICKS = 140, NEW = 40, CAP = 60, OUT0 = 20, OUT1 = 50, MAXA = 4;   // same retry budget for every strategy
    var queue = {}, series = { load: [], ok: [], fail: [], state: [] }, gaveUp = 0, succeeded = 0, failFast = 0;
    var hist = [], open = 0, half = false;
    function delay(a) {
      if (strategy === "immediate") return 1;
      var base = Math.pow(2, a);
      return strategy === "backoff" ? base : 1 + Math.floor(R() * base);
    }
    for (var t = 0; t < TICKS; t++) {
      var reqs = [];
      for (var n = 0; n < NEW; n++) reqs.push(0);
      (queue[t] || []).forEach(function (a) { reqs.push(a); });
      var state = "closed", send = reqs;
      if (strategy === "breaker") {
        if (open > 0) { state = "open"; open--; if (!open) half = true; }
        else if (half) state = "half-open";
        if (state === "open") { failFast += reqs.length; send = []; }
        else if (state === "half-open") { failFast += Math.max(0, reqs.length - 5); send = reqs.slice(0, 5); }
      }
      var outage = t >= OUT0 && t < OUT1, okN = 0, failN = 0, failed = [];
      var pFail = outage ? 1 : send.length > CAP ? (send.length - CAP) / send.length : 0;
      send.forEach(function (a) {
        if (R() < pFail) { failN++; failed.push(a); } else { okN++; succeeded++; }
      });
      if (strategy !== "none") failed.forEach(function (a) {
        if (a + 1 >= MAXA) { gaveUp++; return; }
        var at = t + delay(a + 1); (queue[at] = queue[at] || []).push(a + 1);
      }); else gaveUp += failed.length;
      if (strategy === "breaker") {
        hist.push([okN, failN]); if (hist.length > 5) hist.shift();
        var tot = hist.reduce(function (s, x) { return s + x[0] + x[1]; }, 0), bad = hist.reduce(function (s, x) { return s + x[1]; }, 0);
        if (state === "half-open") { if (failN === 0 && okN > 0) { half = false; hist = []; } else { open = 8; half = false; } }
        else if (state === "closed" && tot > 20 && bad / tot > 0.5) { open = 8; hist = []; }
      }
      series.load.push(send.length); series.ok.push(okN); series.fail.push(failN); series.state.push(state);
    }
    var peakAfter = Math.max.apply(null, series.load.slice(OUT1, OUT1 + 25)), during = series.load.slice(OUT0, OUT1);
    var peakDuring = Math.max.apply(null, during), meanDuring = during.reduce(function (a, b) { return a + b; }, 0) / during.length;
    var sdDuring = Math.sqrt(during.reduce(function (a, b) { return a + (b - meanDuring) * (b - meanDuring); }, 0) / during.length);
    var rec = -1;
    for (var i = OUT1; i < TICKS; i++) { var tl = series.ok[i] + series.fail[i]; if (tl && series.fail[i] / tl < 0.05) { rec = i - OUT1; break; } }
    return { series: series, cap: CAP, outage: [OUT0, OUT1], peakAfter: peakAfter, recoverTicks: rec, peakDuring: peakDuring, meanDuring: meanDuring, sdDuring: sdDuring,
      totalLoad: series.load.reduce(function (a, b) { return a + b; }, 0), gaveUp: gaveUp, failFast: failFast, succeeded: succeeded };
  };

  /* ---------------- 7. token bucket ---------------- */
  L.bucket = function (cap, rate, pattern, seconds) {
    seconds = seconds || 30;
    var dt = 0.1, tokens = cap, acc = 0, out = [];
    function arrivalRate(t) {
      if (pattern === "steady") return 15;
      if (pattern === "burst") return (t >= 5 && t < 5.5) || (t >= 18 && t < 18.5) ? 200 : 3;
      return 40 * t / seconds;                                     // ramp
    }
    for (var s = 0; s < seconds; s++) out.push({ ok: 0, rej: 0, tokens: 0 });
    for (var t = 0; t < seconds - 1e-9; t += dt) {
      tokens = Math.min(cap, tokens + rate * dt);
      acc += arrivalRate(t) * dt;
      var sec = out[Math.min(seconds - 1, Math.floor(t + 1e-9))];
      while (acc >= 1) { acc -= 1; if (tokens >= 1) { tokens -= 1; sec.ok++; } else sec.rej++; }
      sec.tokens = tokens;
    }
    var ok = out.reduce(function (a, x) { return a + x.ok; }, 0), rej = out.reduce(function (a, x) { return a + x.rej; }, 0);
    return { perSecond: out, accepted: ok, rejected: rej, maxBurst: Math.max.apply(null, out.map(function (x) { return x.ok; })) };
  };

  /* ---------------- 8. dual writes vs the outbox ---------------- */
  L.dualWrite = function (strategy, crashAfter) {
    var S = {
      "db-then-publish": ["COMMIT order row", "publish OrderCreated to the broker"],
      "publish-then-db": ["publish OrderCreated to the broker", "COMMIT order row"],
      "outbox": ["COMMIT order row + outbox row (one transaction)", "relay publishes OrderCreated", "relay marks the outbox row published"]
    }[strategy];
    var done = S.map(function (_, i) { return !crashAfter || i < crashAfter; }), db = false, pub = 0, notes = [];
    if (strategy === "db-then-publish") { db = done[0]; pub = done[1] ? 1 : 0; }
    else if (strategy === "publish-then-db") { pub = done[0] ? 1 : 0; db = done[1]; }
    else {
      db = done[0];
      if (db) {
        pub = done[1] ? 1 : 0;
        if (crashAfter === 1) { notes.push("relay restarts, finds the unpublished row, publishes it"); pub = 1; }
        if (crashAfter === 2) { notes.push("relay restarts, row not marked published → publishes AGAIN"); pub = 2; }
      }
    }
    var outcome;
    if (db && pub === 0) outcome = { kind: "lost", text: "LOST EVENT — the order exists but nobody downstream will ever hear about it." };
    else if (!db && pub > 0) outcome = { kind: "phantom", text: "PHANTOM EVENT — downstream acts on an order that doesn't exist." };
    else if (db && pub > 1) outcome = { kind: "dup", text: "Duplicate delivery — harmless, because consumers deduplicate on event_id (inbox). Consistent." };
    else if (db && pub === 1) outcome = { kind: "ok", text: "Consistent: one order, one event." };
    else outcome = { kind: "ok", text: "Consistent: nothing happened, nothing announced." };
    return { steps: S.map(function (s, i) { return { label: s, done: done[i] }; }), db: db, published: pub, notes: notes, outcome: outcome };
  };

  /* ---------------- 9. idempotency under a concurrent retry ---------------- */
  L.idem = function (strategy) {
    var T = {
      none: { steps: [["R1", "charge card, INSERT payment"], ["R2", "charge card, INSERT payment"], ["R1", "200 OK"], ["R2", "200 OK"]], charges: 2,
        why: "Nothing identifies the retry as the same request." },
      check: { steps: [["R1", "SELECT … WHERE key = K → none"], ["R2", "SELECT … WHERE key = K → none"], ["R1", "charge card, INSERT key + payment"], ["R2", "charge card, INSERT key + payment"]], charges: 2,
        why: "Check-then-act is a race: both checks run before either insert. Without a unique constraint both succeed; with one, R2 fails only after it has already charged the card." },
      unique: { steps: [["R1", "BEGIN; INSERT key K ON CONFLICT DO NOTHING → inserted"], ["R2", "BEGIN; INSERT key K … → WAITS on R1's uncommitted row"], ["R1", "charge, write payment + stored response; COMMIT"], ["R2", "conflict → nothing inserted; SELECT stored response"], ["R2", "returns R1's response — identical"]], charges: 1,
        why: "The unique key is claimed in the same transaction as the effect; PostgreSQL makes the duplicate wait and then see the committed result. (For an external call, commit the claim first and return 409 to duplicates in flight.)" }
    }[strategy];
    return T;
  };

  /* ---------------- 10. error budget and back-of-envelope ---------------- */
  L.budget = function (slo, days, rpd, peak, bytes, retention) {
    var frac = 1 - slo / 100, mins = frac * days * 1440, qps = rpd / 86400;
    return {
      minutes: mins, perDay: mins / days, failedReqs: Math.round(rpd * days * frac), qps: qps, peakQps: qps * peak,
      storageGB: rpd * bytes * retention / 1e9, mbps: qps * peak * bytes * 8 / 1e6,
      burn: [{ name: "Page (fast)", rate: 14.4, win: "1 h, confirmed over 5 min" }, { name: "Page (slow)", rate: 6, win: "6 h, confirmed over 30 min" }, { name: "Ticket", rate: 1, win: "3 days, confirmed over 6 h" }]
        .map(function (b) { return { name: b.name, rate: b.rate, win: b.win, exhaustDays: days / b.rate }; })
    };
  };

  /* ---------------- 11. multiprocessing chunksize (Mandelbrot costs) ---------------- */
  L.mandelCosts = function (w, h, maxIt) {
    var c = [];
    for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
      var cr = -2 + 2.6 * x / w, ci = -1.2 + 2.4 * y / h, zr = 0, zi = 0, it = 0;
      while (it < maxIt && zr * zr + zi * zi <= 4) { var t = zr * zr - zi * zi + cr; zi = 2 * zr * zi + ci; zr = t; it++; }
      c.push(it + 1);
    }
    return c;
  };
  L.chunks = function (costs, workers, chunk, perChunk, perItem) {
    var free = [], i, total = 0;
    for (i = 0; i < workers; i++) free.push(0);
    for (i = 0; i < costs.length; i += chunk) {
      var work = perChunk, end = Math.min(costs.length, i + chunk);
      for (var j = i; j < end; j++) work += costs[j] + perItem;
      var w = 0; for (var k = 1; k < workers; k++) if (free[k] < free[w]) w = k;
      free[w] += work;
    }
    for (i = 0; i < costs.length; i++) total += costs[i];
    var makespan = Math.max.apply(null, free);
    return { makespan: makespan, sequential: total, speedup: total / makespan, busy: free };
  };

  if (typeof module !== "undefined" && module.exports) module.exports = L;
  var HUB = root.HUB;
  if (!HUB) return;

  /* ======================================================================
     UI HELPERS
     ====================================================================== */
  var C = HUB.C, S = HUB.S, esc = HUB.esc, $ = HUB.$, $$ = HUB.$$;
  S.quiz = S.quiz || {}; S.interview = S.interview || {}; S.py = S.py || {};
  function opt(v, label, cur) { return '<option value="' + esc(v) + '"' + (String(v) === String(cur) ? " selected" : "") + ">" + esc(label) + "</option>"; }
  function line(series, o) {
    o = o || {}; var W = o.w || 640, H = o.h || 150, max = o.max || 1, P = 24;
    series.forEach(function (s) { s.data.forEach(function (v) { if (v > max) max = v; }); });
    var n = series[0].data.length, svg = '<svg viewBox="0 0 ' + W + " " + H + '" class="sim-chart">';
    (o.bands || []).forEach(function (b) {
      var x0 = P + (W - 2 * P) * b[0] / (n - 1), x1 = P + (W - 2 * P) * b[1] / (n - 1);
      svg += '<rect x="' + x0 + '" y="6" width="' + Math.max(1, x1 - x0) + '" height="' + (H - 30) + '" fill="' + b[2] + '" opacity=".14"/>';
    });
    if (o.hline !== undefined) { var hy = H - 24 - (H - 30) * o.hline / max; svg += '<line x1="' + P + '" x2="' + (W - P) + '" y1="' + hy + '" y2="' + hy + '" stroke="var(--fg-3)" stroke-dasharray="4 4"/><text x="' + (W - P) + '" y="' + (hy - 4) + '" text-anchor="end" font-size="10" fill="var(--fg-3)">' + esc(o.hlabel || "") + "</text>"; }
    series.forEach(function (s) {
      var d = s.data.map(function (v, i) { return (i ? "L" : "M") + (P + (W - 2 * P) * i / Math.max(1, n - 1)).toFixed(1) + "," + (H - 24 - (H - 30) * v / max).toFixed(1); }).join("");
      svg += '<path d="' + d + '" fill="none" stroke="' + s.color + '" stroke-width="1.8"/>';
    });
    svg += '<text x="' + P + '" y="' + (H - 6) + '" font-size="10" fill="var(--fg-3)">' + esc(o.xlabel || "") + "</text>";
    svg += '<text x="' + (W - P) + '" y="' + (H - 6) + '" text-anchor="end" font-size="10" fill="var(--fg-3)">' + series.map(function (s) { return s.label; }).join(" · ") + "</text>";
    return svg + "</svg>";
  }
  function bars(vals, o) {
    o = o || {}; var W = o.w || 640, H = o.h || 110, max = Math.max.apply(null, vals.concat([1])), bw = (W - 20) / vals.length;
    var svg = '<svg viewBox="0 0 ' + W + " " + H + '" class="sim-chart">';
    vals.forEach(function (v, i) {
      var bh = (H - 22) * v / max;
      svg += '<rect x="' + (10 + i * bw + 1) + '" y="' + (H - 16 - bh) + '" width="' + Math.max(1, bw - 2) + '" height="' + bh + '" rx="2" fill="' + (o.color ? o.color(i, v) : "var(--accent)") + '"><title>' + esc((o.label ? o.label(i) : i) + ": " + v) + "</title></rect>";
    });
    return svg + (o.caption ? '<text x="10" y="' + (H - 3) + '" font-size="10" fill="var(--fg-3)">' + esc(o.caption) + "</text>" : "") + "</svg>";
  }
  function pct(x, d) { return (100 * x).toFixed(d === undefined ? 1 : d) + "%"; }

  /* ======================================================================
     SIMULATORS
     ====================================================================== */
  var SIMS = {};
  function sim(id, def) { def.id = id; SIMS[id] = def; }

  sim("isolation", {
    title: "Isolation levels — a step-through MVCC engine", track: "week1",
    blurb: "Pick an anomaly and an isolation level, then step through two concurrent transactions. The engine models snapshots, first-updater-wins and SSI the way PostgreSQL does.",
    docs: ["week1_databases/01_acid_and_isolation.md", "foundations/04_database_internals.md", "lab/01_PROOFS.md"],
    mount: function (el) {
      var st = { sc: "lostupdate", lv: "RC", shown: 99 };
      function draw() {
        var r = L.iso.run(st.sc, st.lv), sc = L.iso.scenarios[st.sc], n = Math.min(st.shown, r.rows.length);
        var h = '<div class="sim-ctl"><label>Scenario <select data-k="sc">' + Object.keys(L.iso.scenarios).map(function (k) { return opt(k, L.iso.scenarios[k].title, st.sc); }).join("") + "</select></label>" +
          '<label>Level <select data-k="lv">' + Object.keys(L.iso.levels).map(function (k) { return opt(k, L.iso.levels[k], st.lv); }).join("") + "</select></label>" +
          '<button class="btn sm" data-a="step">Step</button><button class="btn sm" data-a="all">Run all</button><button class="btn sm" data-a="cmp">Compare all levels</button></div>' +
          '<div class="sim-init">Initial rows: ' + Object.keys(sc.init).map(function (k) { return "<code>" + k + " = " + sc.init[k] + "</code>"; }).join(" ") + "</div>" +
          '<div class="tw"><table class="tl"><tr><th>#</th><th>T1</th><th>T2</th></tr>';
        for (var i = 0; i < n; i++) {
          var row = r.rows[i], cell = "<code>" + esc(row.sql) + "</code>" + (row.out ? ' <span class="res">' + esc(row.out) + "</span>" : "") + (row.err ? '<div class="err">' + esc(row.err) + "</div>" : "");
          h += "<tr><td>" + (i + 1) + "</td><td>" + (row.t === 1 ? cell : "") + "</td><td>" + (row.t === 2 ? cell : "") + "</td></tr>";
        }
        h += "</table></div>";
        if (n >= r.rows.length) {
          h += '<div class="sim-out ' + (r.anomaly ? "bad" : "good") + '"><b>' + (r.anomaly ? "Anomaly" : "Prevented") + " · " + esc(L.iso.levels[st.lv]) + "</b> — " + esc(r.verdict) +
            ' <span class="muted">Final: ' + Object.keys(r.final).map(function (k) { return k + "=" + r.final[k]; }).join(", ") + "</span></div>";
        }
        if (st.cmp) {
          h += '<div class="tw"><table class="tl"><tr><th>Level</th><th>Outcome</th></tr>' + Object.keys(L.iso.levels).map(function (k) {
            var x = L.iso.run(st.sc, k); return "<tr><td>" + esc(L.iso.levels[k]) + '</td><td class="' + (x.anomaly ? "bad" : "good") + '">' + (x.anomaly ? "anomaly" : "prevented") + " — " + esc(x.verdict) + "</td></tr>";
          }).join("") + "</table></div>";
        }
        el.innerHTML = h;
      }
      el.addEventListener("change", function (e) { var k = e.target.getAttribute("data-k"); if (k) { st[k] = e.target.value; st.shown = 99; st.cmp = false; draw(); } });
      el.addEventListener("click", function (e) {
        var a = e.target.getAttribute && e.target.getAttribute("data-a"); if (!a) return;
        if (a === "step") { st.shown = st.shown >= 99 ? 1 : st.shown + 1; }
        if (a === "all") st.shown = 99;
        if (a === "cmp") { st.cmp = !st.cmp; st.shown = 99; }
        draw();
      });
      draw();
    }
  });

  sim("mqtt", {
    title: "MQTT QoS — lose a packet, watch what happens", track: "tooling",
    blurb: "Choose a QoS level and drop packets on the publisher → broker hop. See whether the message is lost, delivered once or duplicated — and why QoS 1 + idempotency is the usual answer.",
    docs: ["tooling/05_mqtt.md", "domain/01_card_payments.md"],
    mount: function (el) {
      var st = { qos: 1, sub: 1, drops: {}, ka: 30 };
      var DR = { 0: ["PUBLISH"], 1: ["PUBLISH", "PUBACK"], 2: ["PUBLISH", "PUBREC", "PUBREL", "PUBCOMP"] };
      function draw() {
        var r = L.mqtt(st.qos, st.drops), eff = Math.min(st.qos, st.sub);
        var h = '<div class="sim-ctl"><label>Publish QoS <select data-k="qos">' + [0, 1, 2].map(function (q) { return opt(q, "QoS " + q, st.qos); }).join("") + "</select></label>" +
          '<label>Subscriber QoS <select data-k="sub">' + [0, 1, 2].map(function (q) { return opt(q, "QoS " + q, st.sub); }).join("") + "</select></label>" +
          '<span class="muted">Drop the first:</span>' + DR[st.qos].map(function (p) { return '<label class="chk"><input type="checkbox" data-drop="' + p + '"' + (st.drops[p] ? " checked" : "") + "> " + p + "</label>"; }).join("") + "</div>";
        h += '<div class="mq">' + r.events.map(function (e) {
          if (e.note) return '<div class="mq-note">' + esc(e.note) + "</div>";
          return '<div class="mq-pkt ' + (e.from === "C" ? "r" : "l") + (e.lost ? " lost" : "") + '"><span>' + (e.from === "C" ? "publisher" : "") + "</span><b>" + (e.from === "C" ? "" : "◀ ") + esc(e.label) + (e.from === "C" ? " ▶" : "") + (e.lost ? " ✗ lost" : "") + "</b><span>" + (e.from === "C" ? "" : "broker") + "</span></div>";
        }).join("") + "</div>";
        h += '<div class="sim-out ' + (r.delivered === 1 ? "good" : "bad") + '"><b>Delivered ' + esc(r.verdict) + "</b> · " + r.packets + " packets on the wire · effective QoS for the subscriber = min(" + st.qos + ", " + st.sub + ") = <b>" + eff + "</b>." +
          (st.qos === 2 ? " <span class='muted'>Note: AWS IoT Core doesn't support QoS 2 — it never sends a PUBACK/SUBACK for it.</span>" : st.qos === 1 && r.delivered > 1 ? " <span class='muted'>This is why QoS 1 consumers must be idempotent.</span>" : "") + "</div>";
        h += '<div class="sim-ctl" style="margin-top:10px"><label>Keepalive <input type="number" min="5" max="1200" step="5" data-k="ka" value="' + st.ka + '"> s</label><span class="muted">Ungraceful disconnect → the broker declares the client dead after ~1.5 × keepalive = <b>' + (st.ka * 1.5).toFixed(0) + " s</b> and publishes its Last Will. Shorter keepalive = faster detection, more battery and data.</span></div>";
        el.innerHTML = h;
      }
      el.addEventListener("change", function (e) {
        var k = e.target.getAttribute("data-k"), d = e.target.getAttribute("data-drop");
        if (k) { st[k] = +e.target.value; if (k === "qos") st.drops = {}; }
        if (d) st.drops[d] = e.target.checked;
        draw();
      });
      draw();
    }
  });

  sim("c3", {
    title: "C3 linearisation — compute any MRO, with the merge steps", track: "week2",
    blurb: "Type class definitions; get each class's MRO exactly as Python computes it, the merge trace, and Python's TypeError when no consistent order exists.",
    docs: ["week2_python/04_oop_mro.md", "python_metaclass_and_lazy_evaluation.md"],
    mount: function (el) {
      var PRE = {
        diamond: "class A: pass\nclass B(A): pass\nclass C(A): pass\nclass D(B, C): pass",
        mixins: "class Base: pass\nclass JSONMixin(Base): pass\nclass AuditMixin(Base): pass\nclass Model(Base): pass\nclass Payment(JSONMixin, AuditMixin, Model): pass",
        broken: "class X: pass\nclass Y: pass\nclass A(X, Y): pass\nclass B(Y, X): pass\nclass Z(A, B): pass",
        deep: "class O: pass\nclass A(O): pass\nclass B(O): pass\nclass C(O): pass\nclass D(O): pass\nclass E(O): pass\nclass K1(A, B, C): pass\nclass K2(D, B, E): pass\nclass K3(D, A): pass\nclass Z(K1, K2, K3): pass"
      };
      var src = PRE.diamond;
      el.innerHTML = '<div class="sim-ctl"><label>Preset <select data-k="pre">' + opt("diamond", "Diamond", "diamond") + opt("mixins", "Mixins", "") + opt("deep", "Classic C3 example (Z)", "") + opt("broken", "Inconsistent order (error)", "") + "</select></label></div>" +
        '<textarea class="sim-ta" spellcheck="false" rows="6">' + esc(src) + '</textarea><div class="c3-out"></div>';
      var ta = el.querySelector("textarea"), out = el.querySelector(".c3-out");
      function draw() {
        var r = L.c3(ta.value), h = r.errors.map(function (e) { return '<div class="err">' + esc(e) + "</div>"; }).join("");
        h += r.classes.map(function (c) {
          var steps = c.steps.length ? '<details><summary>merge steps (' + c.steps.length + ')</summary><ol class="c3s">' + c.steps.map(function (s) {
            return "<li>merge(" + s.lists.map(function (l) { return "[" + l.join(", ") + "]"; }).join(", ") + ") → " + (s.pick ? "take <b>" + esc(s.pick) + "</b>" : '<span class="err">no valid head</span>') + "</li>";
          }).join("") + "</ol></details>" : "";
          return '<div class="c3-row"><b>' + esc(c.cls) + ".__mro__</b> " + (c.error ? '<span class="err">' + esc(c.error) + "</span>" : "<code>(" + c.mro.join(", ") + ")</code>") + steps + "</div>";
        }).join("");
        out.innerHTML = h;
      }
      ta.addEventListener("input", draw);
      el.addEventListener("change", function (e) { if (e.target.getAttribute("data-k") === "pre") { ta.value = PRE[e.target.value]; draw(); } });
      draw();
    }
  });

  sim("tcp", {
    title: "TCP lifecycle — handshake, teardown, TIME_WAIT and CLOSE_WAIT", track: "tooling",
    blurb: "Drive both ends of a connection. See who ends up in TIME_WAIT, and what a CLOSE_WAIT that never goes away means.",
    docs: ["tooling/01_tcp_udp_quic.md", "foundations/03_networks_from_scratch.md", "week3_infra/06_networks.md"],
    mount: function (el) {
      var st = L.tcp.init();
      function box(who, s) { return '<div class="tcp-end"><div class="muted">' + who + '</div><div class="tcp-st st-' + s + '">' + s + '</div><div class="muted small">' + esc(L.tcp.NOTE[s] || "") + "</div></div>"; }
      function draw() {
        var acts = L.tcp.actions(st);
        el.innerHTML = '<div class="tcp">' + box("client", st.c) + box("server", st.s) + "</div>" +
          '<div class="sim-ctl">' + Object.keys(L.tcp.A).map(function (k) { return '<button class="btn sm" data-a="' + k + '"' + (k === "reset" || acts.indexOf(k) >= 0 ? "" : " disabled") + ">" + esc(L.tcp.A[k].label) + "</button>"; }).join("") + "</div>" +
          '<div class="mq">' + st.log.map(function (l) { return '<div class="mq-note">' + (l.pkt ? "<b>" + esc(l.pkt) + "</b> " : "") + esc(l.text) + "</div>"; }).join("") + "</div>";
      }
      el.addEventListener("click", function (e) { var a = e.target.getAttribute && e.target.getAttribute("data-a"); if (a) { st = L.tcp.step(st, a); draw(); } });
      draw();
    }
  });

  sim("ring", {
    title: "Consistent hashing vs hash mod N", track: "week1",
    blurb: "Add one node to a cluster and count how many keys have to move. Then turn up virtual nodes and watch the load even out.",
    docs: ["week1_databases/06_scaling.md", "tooling/11_scalability.md", "foundations/06_distributed_systems.md"],
    mount: function (el) {
      var st = { n: 5, v: 50 };
      function draw() {
        var r = L.ring(st.n, st.v, 20000);
        el.innerHTML = '<div class="sim-ctl"><label>Nodes <input type="range" min="2" max="20" data-k="n" value="' + st.n + '"> ' + st.n + "</label>" +
          '<label>Virtual nodes per node <input type="range" min="1" max="200" data-k="v" value="' + st.v + '"> ' + st.v + "</label></div>" +
          '<div class="kpis"><div><b>' + pct(r.movedMod) + "</b><span>keys moved with hash mod N</span></div><div><b>" + pct(r.movedRing) + "</b><span>keys moved with the ring</span></div><div><b>" + pct(r.ideal) + "</b><span>ideal (1 / (N+1))</span></div><div><b>" + r.maxOverMean.toFixed(2) + "×</b><span>busiest node vs mean</span></div></div>" +
          bars(r.loadBefore, { caption: "keys per node before adding node " + (st.n + 1) + " — more virtual nodes ⇒ flatter bars", label: function (i) { return "node " + i; } });
      }
      el.addEventListener("input", function (e) { var k = e.target.getAttribute("data-k"); if (k) { st[k] = +e.target.value; draw(); } });
      draw();
    }
  });

  sim("breaker", {
    title: "Retry storms, jitter and circuit breakers", track: "tooling",
    blurb: "40 clients call a dependency with capacity 60/tick. It fails completely from tick 20 to 50. Compare what different retry strategies do to it during and after the outage.",
    docs: ["tooling/11_scalability.md", "week3_infra/06_networks.md", "tooling/09_monolith_microservices.md"],
    mount: function (el) {
      var st = { s: "immediate" };
      var NAMES = { none: "No retries", immediate: "Immediate retries (×3)", backoff: "Exponential backoff, no jitter", jitter: "Backoff + full jitter", breaker: "Backoff + jitter + circuit breaker" };
      function draw() {
        var r = L.breaker(st.s, 11), sr = r.series, bands = [[r.outage[0], r.outage[1], "var(--bad)"]];
        if (st.s === "breaker") sr.state.forEach(function (s, i) { if (s === "open") bands.push([i, i + 1, "var(--warn)"]); });
        el.innerHTML = '<div class="sim-ctl"><label>Strategy <select data-k="s">' + Object.keys(NAMES).map(function (k) { return opt(k, NAMES[k], st.s); }).join("") + "</select></label></div>" +
          line([{ data: sr.load, color: "var(--accent)", label: "requests sent / tick" }, { data: sr.ok, color: "var(--good)", label: "succeeded" }], { hline: r.cap, hlabel: "capacity", bands: bands, xlabel: "ticks (red = outage" + (st.s === "breaker" ? ", amber = breaker open" : "") + ")" }) +
          (function () {
            var A = { pd: 0, md: 0, sd: 0, rec: 0, load: 0, failed: 0 }, N = 12;
            for (var sd = 1; sd <= N; sd++) { var x = L.breaker(st.s, sd); A.pd += x.peakDuring; A.md += x.meanDuring; A.sd += x.sdDuring; A.rec += Math.max(0, x.recoverTicks); A.load += x.totalLoad; A.failed += x.gaveUp + x.failFast; }
            return '<div class="kpis"><div><b>' + Math.round(A.md / N) + "</b><span>mean load during the outage (normal = 40)</span></div><div><b>" + (A.sd / N).toFixed(1) + "</b><span>load variability during the outage (waves)</span></div><div><b>" + (A.rec / N).toFixed(1) + " ticks</b><span>to recover after it ends</span></div><div><b>" + Math.round(A.load / N) + "</b><span>total requests sent</span></div><div><b>" + Math.round(A.failed / N) + "</b><span>requests that ultimately failed</span></div></div>" +
              '<p class="muted small">Chart: one run. Numbers: averaged over ' + N + " runs. Every strategy gets the same budget of 4 attempts.</p>";
          })() +
          '<div class="sim-out">' + ({
            none: "No retries: the dependency never sees more than normal load and recovery is instant — but every transient failure reaches the user.",
            immediate: "Immediate retries spend the whole retry budget against a dead service: load during the outage is about 4× normal. Because the budget is used up so fast, little backlog is left when it recovers — the damage is during the outage, and to anything sharing that capacity.",
            backoff: "Backoff stops the hammering, but without jitter clients that failed together retry together: the load arrives in synchronized waves (the highest variability here), and the delayed backlog lands after recovery and keeps the service above capacity the longest.",
            jitter: "Full jitter de-synchronizes the retries: smoother load than plain backoff and a faster recovery, while still retrying long enough to rescue more requests than immediate retries do.",
            breaker: "The breaker fails fast while the dependency is down — load drops to almost nothing — then probes in half-open state, so there's no spike when it recovers and the lowest total load. The trade-off: more individual requests fail with a fast error. It protects the dependency, not each request."
          })[st.s] + "</div>";
      }
      el.addEventListener("change", function (e) { if (e.target.getAttribute("data-k")) { st.s = e.target.value; draw(); } });
      draw();
    }
  });

  sim("bucket", {
    title: "Token bucket rate limiter", track: "tooling",
    blurb: "Capacity bounds the burst; refill rate bounds the average. Try a burst of 100 requests against different settings.",
    docs: ["tooling/11_scalability.md", "tooling/08_fastapi_api_design.md"],
    mount: function (el) {
      var st = { cap: 20, rate: 10, p: "burst" };
      function draw() {
        var r = L.bucket(st.cap, st.rate, st.p, 30), ps = r.perSecond;
        el.innerHTML = '<div class="sim-ctl"><label>Capacity <input type="range" min="1" max="200" data-k="cap" value="' + st.cap + '"> ' + st.cap + "</label>" +
          '<label>Refill /s <input type="range" min="1" max="50" data-k="rate" value="' + st.rate + '"> ' + st.rate + "</label>" +
          '<label>Traffic <select data-k="p">' + opt("burst", "Two bursts of ~100", st.p) + opt("steady", "Steady 15 req/s", st.p) + opt("ramp", "Ramp 0 → 40 req/s", st.p) + "</select></label></div>" +
          line([{ data: ps.map(function (x) { return x.ok; }), color: "var(--good)", label: "accepted/s" }, { data: ps.map(function (x) { return x.rej; }), color: "var(--bad)", label: "rejected (429)/s" }, { data: ps.map(function (x) { return x.tokens; }), color: "var(--fg-3)", label: "tokens" }], { xlabel: "seconds" }) +
          '<div class="kpis"><div><b>' + r.accepted + "</b><span>accepted</span></div><div><b>" + r.rejected + "</b><span>rejected with 429</span></div><div><b>" + r.maxBurst + "</b><span>most accepted in one second</span></div></div>";
      }
      el.addEventListener("input", function (e) { var k = e.target.getAttribute("data-k"); if (k) { st[k] = k === "p" ? e.target.value : +e.target.value; draw(); } });
      el.addEventListener("change", function (e) { if (e.target.getAttribute("data-k") === "p") { st.p = e.target.value; draw(); } });
      draw();
    }
  });

  sim("dualwrite", {
    title: "The dual-write problem and the outbox", track: "week4",
    blurb: "Write to the database and publish an event — then crash between the steps. See which designs lose events, invent events, or stay consistent.",
    docs: ["week4_architecture/02_pubsub_messaging.md", "lab/01_PROOFS.md", "domain/03_cv_stack_refresh.md", "week5_architecture/02_ddd_tactical.md"],
    mount: function (el) {
      var st = { s: "db-then-publish", c: 1 };
      var NAMES = { "db-then-publish": "Commit, then publish", "publish-then-db": "Publish, then commit", "outbox": "Transactional outbox + relay" };
      function draw() {
        var r = L.dualWrite(st.s, st.c), nSteps = r.steps.length;
        el.innerHTML = '<div class="sim-ctl"><label>Design <select data-k="s">' + Object.keys(NAMES).map(function (k) { return opt(k, NAMES[k], st.s); }).join("") + "</select></label>" +
          '<label>Crash <select data-k="c">' + opt(0, "no crash", st.c) + r.steps.map(function (s, i) { return i < nSteps - 1 ? opt(i + 1, "after step " + (i + 1), st.c) : ""; }).join("") + "</select></label></div>" +
          '<ol class="dw">' + r.steps.map(function (s) { return '<li class="' + (s.done ? "done" : "skip") + '">' + esc(s.label) + (s.done ? "" : " — <i>didn't happen (crash)</i>") + "</li>"; }).join("") + "</ol>" +
          (r.notes.length ? '<div class="muted">' + r.notes.map(esc).join("<br>") + "</div>" : "") +
          '<div class="sim-out ' + (r.outcome.kind === "ok" || r.outcome.kind === "dup" ? "good" : "bad") + '"><b>Order in DB: ' + (r.db ? "yes" : "no") + " · events published: " + r.published + "</b> — " + esc(r.outcome.text) + "</div>";
      }
      el.addEventListener("change", function (e) { var k = e.target.getAttribute("data-k"); if (k) { st[k] = k === "c" ? +e.target.value : e.target.value; if (k === "s") st.c = 1; draw(); } });
      draw();
    }
  });

  sim("idem", {
    title: "Idempotency keys under a concurrent retry", track: "tooling",
    blurb: "A client times out and retries while the first request is still running. How many times is the card charged?",
    docs: ["tooling/08_fastapi_api_design.md", "lab/01_PROOFS.md", "domain/01_card_payments.md", "tooling/02_http.md"],
    mount: function (el) {
      var st = { s: "check" };
      var NAMES = { none: "No idempotency key", check: "Check, then insert", unique: "Unique key claimed in the effect's transaction" };
      function draw() {
        var r = L.idem(st.s);
        el.innerHTML = '<div class="sim-ctl"><label>Strategy <select data-k="s">' + Object.keys(NAMES).map(function (k) { return opt(k, NAMES[k], st.s); }).join("") + "</select></label></div>" +
          '<div class="tw"><table class="tl"><tr><th>#</th><th>Request 1</th><th>Request 2 (retry)</th></tr>' + r.steps.map(function (x, i) { return "<tr><td>" + (i + 1) + "</td><td>" + (x[0] === "R1" ? esc(x[1]) : "") + "</td><td>" + (x[0] === "R2" ? esc(x[1]) : "") + "</td></tr>"; }).join("") + "</table></div>" +
          '<div class="sim-out ' + (r.charges === 1 ? "good" : "bad") + '"><b>Card charged ' + r.charges + "×.</b> " + esc(r.why) + "</div>";
      }
      el.addEventListener("change", function (e) { if (e.target.getAttribute("data-k")) { st.s = e.target.value; draw(); } });
      draw();
    }
  });

  sim("budget", {
    title: "Error budget and back-of-envelope calculator", track: "tooling",
    blurb: "Turn an SLO into minutes, a traffic estimate into QPS and storage, and see how fast each burn rate exhausts the budget.",
    docs: ["tooling/10_observability.md", "week7_security_design/04_system_design_method.md", "tooling/11_scalability.md", "lab/01_PROOFS.md"],
    mount: function (el) {
      var st = { slo: 99.9, days: 30, rpd: 10000000, peak: 3, bytes: 2000, ret: 365 };
      function f(n, d) { return Number(n).toLocaleString("en-US", { maximumFractionDigits: d === undefined ? 1 : d }); }
      function draw() {
        var r = L.budget(st.slo, st.days, st.rpd, st.peak, st.bytes, st.ret);
        el.querySelector(".bo").innerHTML = '<div class="kpis"><div><b>' + f(r.minutes) + " min</b><span>error budget per " + st.days + " days</span></div><div><b>" + f(r.perDay, 2) + " min</b><span>per day</span></div><div><b>" + f(r.failedReqs, 0) + "</b><span>failed requests allowed</span></div><div><b>" + f(r.qps) + " / " + f(r.peakQps) + "</b><span>QPS average / peak</span></div><div><b>" + f(r.storageGB) + " GB</b><span>storage over retention</span></div><div><b>" + f(r.mbps, 2) + " Mbit/s</b><span>peak write bandwidth</span></div></div>" +
          '<div class="tw"><table class="tl"><tr><th>Alert</th><th>Burn rate</th><th>Window</th><th>Budget gone in</th></tr>' + r.burn.map(function (b) { return "<tr><td>" + b.name + "</td><td>" + b.rate + "×</td><td>" + b.win + "</td><td>" + f(b.exhaustDays * 24, 1) + " h</td></tr>"; }).join("") + "</table></div>";
      }
      function inp(k, label, step) { return '<label>' + label + ' <input type="number" step="' + step + '" data-k="' + k + '" value="' + st[k] + '"></label>'; }
      el.innerHTML = '<div class="sim-ctl">' + inp("slo", "SLO %", "0.01") + inp("days", "Window (days)", "1") + inp("rpd", "Requests/day", "1000") + inp("peak", "Peak factor", "0.5") + inp("bytes", "Bytes/record", "100") + inp("ret", "Retention (days)", "1") + '</div><div class="bo"></div>';
      el.addEventListener("input", function (e) { var k = e.target.getAttribute("data-k"); if (k && e.target.value !== "") { st[k] = +e.target.value; draw(); } });
      draw();
    }
  });

  sim("chunks", {
    title: "Pool.imap chunksize on a Mandelbrot workload", track: "week2",
    blurb: "Real Mandelbrot iteration counts as task costs, a fixed IPC cost per chunk, and a dynamic scheduler. Find the chunksize that balances overhead against load imbalance — your Fractales story.",
    docs: ["week2_python/01_gil_threading_multiprocessing.md", "projects/01_fractales.md", "python_concurrency.md"],
    mount: function (el) {
      var costs = L.mandelCosts(80, 50, 120), st = { w: 4, perChunk: 400, perItem: 4 };
      function draw() {
        var n = costs.length, sizes = [1, 2, 4, 8, 16, 32, 64, 128, Math.floor(n / 25), 256, 512, Math.ceil(n / st.w)];
        sizes = sizes.filter(function (v, i, a) { return v >= 1 && a.indexOf(v) === i; }).sort(function (a, b) { return a - b; });
        var res = sizes.map(function (c) { return { c: c, r: L.chunks(costs, st.w, c, st.perChunk, st.perItem) }; });
        var best = res.reduce(function (a, b) { return b.r.makespan < a.r.makespan ? b : a; });
        var seq = res[0].r.sequential;
        el.innerHTML = '<div class="sim-ctl"><label>Workers <input type="range" min="1" max="16" data-k="w" value="' + st.w + '"> ' + st.w + "</label>" +
          '<label>Cost per chunk (pickle + IPC) <input type="range" min="0" max="2000" step="50" data-k="perChunk" value="' + st.perChunk + '"> ' + st.perChunk + "</label></div>" +
          '<div class="tw"><table class="tl"><tr><th>chunksize</th><th>chunks</th><th>speedup vs sequential</th><th></th></tr>' + res.map(function (x) {
            var sp = x.r.speedup, w = Math.max(2, Math.min(100, sp / st.w * 100));
            return "<tr" + (x === best ? ' class="hl-row"' : "") + "><td>" + x.c + (x.c === 1 ? " (imap default)" : x.c === Math.floor(n / 25) ? " (n // 25)" : x.c === Math.ceil(n / st.w) ? " (one chunk per worker)" : "") + "</td><td>" + Math.ceil(n / x.c) + "</td><td>" + sp.toFixed(2) + '×</td><td><div class="bar" style="width:160px"><i style="width:' + w + '%;background:' + (sp < 1 ? "var(--bad)" : "var(--good)") + '"></i></div></td></tr>';
          }).join("") + "</table></div>" +
          '<div class="sim-out">Best here: chunksize <b>' + best.c + "</b> (" + best.r.speedup.toFixed(2) + "× on " + st.w + " workers; " + n + " pixels, " + seq.toLocaleString() + " iterations of real work). Small chunks drown in per-chunk overhead — below 1× means slower than not parallelising at all. One chunk per worker suffers load imbalance: the Mandelbrot interior costs the full iteration limit while the outside escapes in a few steps.</div>";
      }
      el.addEventListener("input", function (e) { var k = e.target.getAttribute("data-k"); if (k) { st[k] = +e.target.value; draw(); } });
      draw();
    }
  });

  function mountSim(id, host) {
    var s = SIMS[id]; if (!s) return;
    var box = document.createElement("div");
    box.className = "sim"; box.id = "sim-" + id;
    box.innerHTML = '<div class="sim-h"><span class="sim-badge">simulator</span><h3>' + esc(s.title) + "</h3></div><p class=\"sim-blurb\">" + esc(s.blurb) + '</p><div class="sim-body"></div>';
    host.appendChild(box);
    try { s.mount(box.querySelector(".sim-body")); } catch (err) { box.querySelector(".sim-body").innerHTML = '<div class="err">Simulator error: ' + esc(err.message) + "</div>"; console.error(err); }
  }
  HUB.sims = SIMS;

  HUB.views.labs = {
    title: "Simulators",
    render: function (r) {
      var list = Object.keys(SIMS);
      return '<div class="hero fade" style="padding:22px 24px"><h1 style="font-size:25px">Concept simulators</h1><p>' + list.length +
        " interactive models of the ideas interviewers probe hardest. Each also appears inside the chapters it belongs to. Change the inputs and watch the guarantees hold — or break.</p></div>" +
        '<div class="filterbar">' + list.map(function (k) { return '<a class="fbtn" href="#/labs#sim-' + k + '">' + esc(SIMS[k].title.split(" — ")[0]) + "</a>"; }).join("") + '</div><div id="simhost"></div>';
    },
    after: function (r) {
      var host = $("#simhost"); Object.keys(SIMS).forEach(function (k) { mountSim(k, host); });
      if (r.anchor) { var t = document.getElementById(r.anchor); if (t) setTimeout(function () { t.scrollIntoView({ behavior: "smooth" }); }, 40); }
    }
  };

  /* ======================================================================
     QUIZZES (inline ```quiz blocks + the chapter bank)
     ====================================================================== */
  var QZ = {};
  (C.quizzes || []).forEach(function (q) { QZ[q.id] = q; });
  HUB.quizById = function (id) { return QZ[id]; };
  function order(q) {
    var idx = q.options.map(function (_, i) { return i; }), R = L.rng(L.hash(q.id));
    for (var i = idx.length - 1; i > 0; i--) { var j = Math.floor(R() * (i + 1)), t = idx[i]; idx[i] = idx[j]; idx[j] = t; }
    return idx;
  }
  function quizHTML(q) {
    var prev = S.quiz[q.id];
    return '<div class="qz" data-qz="' + esc(q.id) + '"><div class="qz-q">' + q.q +
      (prev ? ' <span class="tag ' + (prev.ok ? "ok" : "no") + '">' + (prev.ok ? "answered ✓" : "missed before") + "</span>" : "") + '</div><div class="qz-opts">' +
      order(q).map(function (i) { return '<button class="qz-o" data-qo="' + i + '">' + q.options[i].h + "</button>"; }).join("") +
      '</div><div class="qz-ex" hidden>' + (q.explain ? "<b>Why:</b> " + q.explain : "") + "</div></div>";
  }
  function answerQuiz(card, i) {
    var q = QZ[card.getAttribute("data-qz")]; if (!q || card.classList.contains("done")) return;
    var ok = !!q.options[i].c, k = "quiz|" + q.id;
    card.classList.add("done");
    $$(".qz-o", card).forEach(function (b) {
      var bi = +b.getAttribute("data-qo");
      if (q.options[bi].c) b.classList.add("ok");
      if (bi === i && !ok) b.classList.add("bad");
      if (bi === i) b.classList.add("pick");
    });
    card.querySelector(".qz-ex").hidden = false;
    var prev = S.quiz[q.id] || { n: 0 };
    S.quiz[q.id] = { ok: ok, n: prev.n + 1, ts: HUB.today() };
    if (!ok) { S.missed[k] = { kind: "quiz", qid: q.id, box: 1, due: Date.now(), ts: HUB.today() }; HUB.toast("Added to your review queue"); }
    else if (S.missed[k] && S.missed[k].box >= 2) { delete S.missed[k]; }
    HUB.logActivity(1); HUB.save(); HUB.renderNav();
    var sum = $("#qz-sum"); if (sum) sum.innerHTML = quizSummary(card.closest("[data-doc-quiz]") ? card.closest("[data-doc-quiz]").getAttribute("data-doc-quiz") : null);
  }
  function quizSummary(did) {
    if (!did) return "";
    var qs = (C.quizzes || []).filter(function (q) { return q.doc === did; });
    var ans = qs.filter(function (q) { return S.quiz[q.id]; }), ok = ans.filter(function (q) { return S.quiz[q.id].ok; });
    return "<b>" + ok.length + " / " + qs.length + "</b> correct on your latest attempts · " + (qs.length - ans.length) + " not yet answered";
  }
  HUB.renderQuizReview = function (q, flipped) {
    return '<div class="fc"><div class="fc-meta"><span class="trk-dot" style="background:var(--warn)"></span><span>chapter quiz</span><span>·</span><a href="#/doc/' + q.doc + '">' + esc((C.docs[q.doc] || {}).title || "") + "</a></div>" +
      '<div class="fq">' + q.q + '</div><ol class="qz-rev">' + q.options.map(function (o) { return "<li" + (flipped && o.c ? ' class="ok"' : "") + ">" + o.h + (flipped && o.c ? " ✓" : "") + "</li>"; }).join("") + "</ol>" +
      (flipped && q.explain ? '<div class="fa prose"><b>Why:</b> ' + q.explain + "</div>" : "") + "</div>";
  };
  document.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest(".qz-o");
    if (b) { answerQuiz(b.closest(".qz"), +b.getAttribute("data-qo")); return; }
    var r = e.target.closest && e.target.closest("[data-qz-retry]");
    if (r) { var host = r.closest(".qz-block"); if (host) $$(".qz", host).forEach(function (c) { var q = QZ[c.getAttribute("data-qz")]; if (q) c.outerHTML = quizHTML(q); }); }
  });

  /* ======================================================================
     DOC HOOK: simulators panel, quizzes, interactive self-check
     ====================================================================== */
  function norm(s) { return String(s).toLowerCase().replace(/[`*_"'“”‘’]/g, "").replace(/\s+/g, " ").trim(); }
  HUB.afterDoc.push(function (did) {
    var d = C.docs[did], prose = $("#prose"); if (!d || !prose) return;
    // 1. simulators for this chapter
    var mine = Object.keys(SIMS).filter(function (k) { return SIMS[k].docs.indexOf(d.path) >= 0; });
    if (mine.length) {
      var det = document.createElement("details");
      det.className = "sim-panel"; det.open = true;
      det.innerHTML = "<summary>🧪 " + mine.length + " interactive simulator" + (mine.length > 1 ? "s" : "") + " for this chapter</summary>";
      prose.insertBefore(det, prose.firstChild);
      mine.forEach(function (k) { mountSim(k, det); });
    }
    // 2. inline quiz placeholders
    $$(".quiz-ph", prose).forEach(function (ph) {
      var qs = (ph.getAttribute("data-qids") || "").split(",").map(function (id) { return QZ[id]; }).filter(Boolean);
      ph.outerHTML = '<div class="qz-block" data-doc-quiz="' + did + '"><div class="qz-title">✅ Check yourself <button class="btn sm" data-qz-retry="1">Reset</button></div>' + qs.map(quizHTML).join("") + "</div>";
    });
    // 3. chapter quiz from the bank
    var bank = (C.quizzes || []).filter(function (q) { return q.doc === did && !q.inline; });
    if (bank.length) {
      var sec = document.createElement("div");
      sec.innerHTML = '<h2 id="chapter-quiz">Chapter quiz</h2><p id="qz-sum" class="muted">' + quizSummary(did) + '</p><div class="qz-block" data-doc-quiz="' + did + '"><div class="qz-title">' + bank.length + ' questions — wrong answers join your review queue <button class="btn sm" data-qz-retry="1">Reset</button></div>' + bank.map(quizHTML).join("") + "</div>";
      while (sec.firstChild) prose.appendChild(sec.firstChild);
      var toc = $("#toclist"); if (toc) toc.insertAdjacentHTML("beforeend", '<a href="#/doc/' + did + '#chapter-quiz" class="lv2">Chapter quiz</a>');
    }
    // 4. interactive self-check
    var h2 = $$("h2", prose).filter(function (h) { return /self-check/i.test(h.textContent); })[0];
    if (h2) {
      var el = h2.nextElementSibling, ol = null;
      while (el && el.tagName !== "H2" && !ol) { if (el.tagName === "OL") ol = el; else el = el.nextElementSibling; }
      if (ol) {
        var cards = C.cards.filter(function (c) { return c.doc === did && c.kind === "recall"; });
        h2.insertAdjacentHTML("afterend", '<p class="muted sc-help">Answer each out loud, then grade yourself. <b>Shaky</b> and <b>Missed</b> go to your review queue; <b>Where?</b> jumps to the section that answers it.</p>');
        $$(":scope > li", ol).forEach(function (li) {
          var card = cards.filter(function (c) { return norm(c.q) === norm(li.textContent); })[0];
          var st = card && S.cards[card.id];
          li.insertAdjacentHTML("beforeend", '<span class="sc-ctl"' + (card ? ' data-card="' + card.id + '"' : "") + ">" +
            (card ? '<button data-sc="2">Got it</button><button data-sc="1">Shaky</button><button data-sc="0">Missed</button>' : "") +
            '<button data-where="1">Where?</button>' + (st && st.seen ? '<span class="muted small"> box ' + st.box + "</span>" : "") + "</span>");
        });
      }
    }
  });

  var backPos = null;
  document.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest(".sc-ctl button");
    if (!b) { var bk = e.target.closest && e.target.closest("#sc-back"); if (bk) { window.scrollTo({ top: backPos, behavior: "smooth" }); bk.remove(); } return; }
    var ctl = b.parentNode, li = ctl.parentNode;
    if (b.hasAttribute("data-where")) {
      var did = HUB.parseHash().parts[1], d = C.docs[did], q = norm(li.textContent.replace(ctl.textContent, ""));
      var words = q.split(/[^a-z0-9]+/).filter(function (w) { return w.length > 3 && "what when where which with does that this from your into than then they them have".indexOf(w) < 0; });
      var best = null, bs = 0;
      d.sections.forEach(function (s) { if (!s.a || /self-check|chapter quiz/i.test(s.t)) return; var x = (s.t + " " + s.x).toLowerCase(), sc = 0; words.forEach(function (w) { if (x.indexOf(w) >= 0) sc += 1 + (s.t.toLowerCase().indexOf(w) >= 0 ? 2 : 0); }); if (sc > bs) { bs = sc; best = s; } });
      if (best) {
        backPos = window.scrollY;
        var tgt = document.getElementById(best.a); if (tgt) tgt.scrollIntoView({ behavior: "smooth", block: "start" });
        if (!$("#sc-back")) document.body.insertAdjacentHTML("beforeend", '<button id="sc-back" class="btn primary">↩ back to the self-check</button>');
      } else HUB.toast("No single section matched — skim the chapter headings");
      return;
    }
    var id = ctl.getAttribute("data-card"), g = +b.getAttribute("data-sc"), st = HUB.cardState(id);
    st.box = g === 0 ? 1 : Math.min(5, (st.box || 0) + (g === 1 ? 0 : 1));
    st.seen = (st.seen || 0) + 1;
    st.due = Date.now() + [0, 1, 2, 4, 8, 16][Math.min(5, st.box)] * 864e5 * (g === 2 ? 1 : 0);
    HUB.logActivity(1); HUB.save(); HUB.renderNav();
    $$("button[data-sc]", ctl).forEach(function (x) { x.classList.toggle("on", x === b); });
    HUB.toast(g === 2 ? "Nice — scheduled further out" : "In your review queue now");
  });

  /* ======================================================================
     INTERVIEW SIMULATOR
     ====================================================================== */
  var IV = { pool: null, cfg: { tracks: {}, kinds: { exam: 1, card: 1, recall: 0 }, mode: 120, n: 10, rec: false }, run: null, timer: null, stream: null };
  function examTrack(e) {
    var m = /EXAM_([a-z0-9]+)/i.exec(e.path || ""); var t = m && m[1].replace(/_ANSWERS$/i, "");
    return t && HUB.trackById(t) ? t : "exams";
  }
  function ivPool() {
    if (IV.pool) return IV.pool;
    var P = [];
    C.exams.forEach(function (e) {
      var tr = examTrack(e);
      e.sections.forEach(function (s) { s.questions.forEach(function (q) { P.push({ kind: "exam", id: e.id + "|" + q.code, track: tr, src: e.title + " · " + q.code, html: q.html, answer: q.answer, exam: e.id, code: q.code }); }); });
    });
    C.cards.forEach(function (c) { P.push({ kind: c.kind === "interview" ? "card" : "recall", id: c.id, track: c.track, src: c.docTitle, html: "<p>" + esc(c.q) + "</p>", answer: c.a, doc: c.doc }); });
    return (IV.pool = P);
  }
  function ivFiltered() {
    var tr = IV.cfg.tracks, any = Object.keys(tr).some(function (k) { return tr[k]; });
    return ivPool().filter(function (p) { return IV.cfg.kinds[p.kind] && (any ? tr[p.track] : String(p.track).indexOf("fin") !== 0);   /* finance only when chosen */ });
  }
  function ivStart() {
    var items = ivFiltered(), seen = (S.interview.seen = S.interview.seen || {}), R = Math.random;
    items = items.map(function (p) { return { p: p, k: (seen[p.id] || 0) + R() * 864e5 * 3 }; }).sort(function (a, b) { return a.k - b.k; }).slice(0, IV.cfg.n).map(function (x) { return x.p; });
    if (!items.length) { HUB.toast("No questions match — widen the filters"); return; }
    IV.run = { items: items, i: 0, phase: "ready", left: IV.cfg.mode, grades: [], audio: {}, t0: Date.now() };
    if (IV.cfg.rec && navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
      navigator.mediaDevices.getUserMedia({ audio: true }).then(function (s) { IV.stream = s; }).catch(function () { IV.cfg.rec = false; HUB.toast("Microphone unavailable — continuing without recording"); });
    }
    ivDraw();
  }
  function ivTick() {
    var r = IV.run; if (!r || r.phase !== "answering") return;
    r.left = Math.max(0, IV.cfg.mode - Math.round((Date.now() - r.started) / 1000));
    var el = $("#iv-timer"); if (el) { el.textContent = Math.floor(r.left / 60) + ":" + ("0" + (r.left % 60)).slice(-2); el.className = "iv-timer" + (r.left <= 15 ? " low" : ""); }
    if (!r.left) { HUB.toast("Time's up"); ivAdvance(); }
  }
  function ivAdvance() {
    var r = IV.run; if (!r) return;
    if (r.phase === "ready") {
      r.phase = "answering"; r.started = Date.now();
      if (IV.stream && window.MediaRecorder) {
        try { var chunks = []; r.mr = new MediaRecorder(IV.stream); r.mr.ondataavailable = function (e) { chunks.push(e.data); }; r.mr.onstop = function () { r.audio[r.i] = URL.createObjectURL(new Blob(chunks, { type: r.mr.mimeType || "audio/webm" })); ivDraw(); }; r.mr.start(); } catch (err) { r.mr = null; }
      }
      clearInterval(IV.timer); IV.timer = setInterval(ivTick, 250);
    } else if (r.phase === "answering") {
      r.phase = "review"; r.spent = Math.round((Date.now() - r.started) / 1000); clearInterval(IV.timer);
      if (r.mr && r.mr.state === "recording") r.mr.stop();
    }
    ivDraw();
  }
  function ivGrade(g) {
    var r = IV.run; if (!r || r.phase !== "review") return;
    var it = r.items[r.i]; r.grades[r.i] = g;
    (S.interview.seen = S.interview.seen || {})[it.id] = Date.now();
    if (g <= 1) {
      if (it.kind === "exam") S.missed[it.exam + "|" + it.code] = { exam: it.exam, code: it.code, box: 1, due: Date.now(), ts: HUB.today() };
      else { var st = HUB.cardState(it.id); st.box = 1; st.seen = (st.seen || 0) + 1; st.due = Date.now(); }
    }
    HUB.logActivity(1);
    r.i++; r.phase = r.i >= r.items.length ? "done" : "ready";
    if (r.phase === "done") {
      var sc = r.grades.reduce(function (a, b) { return a + b; }, 0);
      (S.interview.sessions = S.interview.sessions || []).push({ ts: HUB.today(), n: r.items.length, score: sc, max: r.items.length * 3, mode: IV.cfg.mode });
      if (S.interview.sessions.length > 60) S.interview.sessions.shift();
      if (IV.stream) { IV.stream.getTracks().forEach(function (t) { t.stop(); }); IV.stream = null; }
    }
    HUB.save(); HUB.renderNav(); ivDraw();
  }
  function ivSetup() {
    var tracks = {}; ivPool().forEach(function (p) { tracks[p.track] = (tracks[p.track] || 0) + 1; });
    var cfg = IV.cfg, hist = (S.interview.sessions || []).slice(-8);
    return '<div class="card iv-setup"><h3>Set up a session</h3>' +
      '<div class="iv-row"><span class="lab">Topics</span>' + Object.keys(tracks).map(function (t) { var tt = HUB.trackById(t) || { title: t }; return '<button class="fbtn' + (cfg.tracks[t] ? " on" : "") + '" data-ivt="' + t + '">' + esc(tt.title.replace(" · ", " ")) + " (" + tracks[t] + ")</button>"; }).join("") + '<span class="muted small">none selected = all</span></div>' +
      '<div class="iv-row"><span class="lab">Question types</span>' + [["exam", "Exam questions (model answers)"], ["card", "Interview answers (scripted)"], ["recall", "Recall prompts"]].map(function (k) { return '<button class="fbtn' + (cfg.kinds[k[0]] ? " on" : "") + '" data-ivk="' + k[0] + '">' + k[1] + "</button>"; }).join("") + "</div>" +
      '<div class="iv-row"><span class="lab">Time per answer</span>' + [[60, "Rapid · 1 min"], [120, "Standard · 2 min"], [240, "Deep · 4 min"]].map(function (k) { return '<button class="fbtn' + (cfg.mode === k[0] ? " on" : "") + '" data-ivm="' + k[0] + '">' + k[1] + "</button>"; }).join("") + "</div>" +
      '<div class="iv-row"><span class="lab">Questions</span>' + [5, 10, 20].map(function (n) { return '<button class="fbtn' + (cfg.n === n ? " on" : "") + '" data-ivn="' + n + '">' + n + "</button>"; }).join("") +
      '<label class="chk" style="margin-left:14px"><input type="checkbox" data-ivrec="1"' + (cfg.rec ? " checked" : "") + "> 🎙 Record my answers (kept in memory only, never saved)</label></div>" +
      '<div class="doc-actions"><button class="btn primary" data-iv="start">Start — ' + ivFiltered().length + " questions match</button></div></div>" +
      (hist.length ? '<div class="sec-title">Recent sessions</div><div class="card">' + bars(hist.map(function (s) { return Math.round(100 * s.score / s.max); }), { h: 90, caption: "score % per session (last " + hist.length + ")", color: function (i, v) { return v >= 80 ? "var(--good)" : v >= 60 ? "var(--warn)" : "var(--bad)"; } }) + "</div>" : "");
  }
  function ivDraw() {
    var host = $("#ivhost"); if (!host) return;
    var r = IV.run;
    if (!r) { host.innerHTML = ivSetup(); return; }
    if (r.phase === "done") {
      var sc = r.grades.reduce(function (a, b) { return a + b; }, 0), max = r.items.length * 3, per = {};
      r.items.forEach(function (it, i) { var t = per[it.track] = per[it.track] || [0, 0]; t[0] += r.grades[i]; t[1] += 3; });
      host.innerHTML = '<div class="card" style="text-align:center;padding:28px"><h3 style="font-size:20px">' + Math.round(100 * sc / max) + "% — " + sc + " / " + max + "</h3><p>" + r.grades.filter(function (g) { return g <= 1; }).length + " answers graded Missed or Partial were added to your review queue.</p></div>" +
        '<div class="tw"><table class="tl"><tr><th>Topic</th><th>Score</th></tr>' + Object.keys(per).map(function (t) { return "<tr><td>" + esc((HUB.trackById(t) || { title: t }).title) + "</td><td>" + Math.round(100 * per[t][0] / per[t][1]) + "%</td></tr>"; }).join("") + "</table></div>" +
        '<div class="sec-title">Your answers</div>' + r.items.map(function (it, i) { return '<div class="card iv-sum"><div class="muted small">' + esc(it.src) + " · graded " + ["Missed", "Partial", "Solid", "Nailed"][r.grades[i]] + "</div>" + it.html + (r.audio[i] ? '<audio controls src="' + r.audio[i] + '"></audio>' : "") + "</div>"; }).join("") +
        '<div class="doc-actions"><button class="btn primary" data-iv="again">Another session</button><a class="btn" href="#/review">Open the review queue</a></div>';
      return;
    }
    var it = r.items[r.i], tr = HUB.trackById(it.track) || {};
    var h = '<div class="iv-head"><span>Question ' + (r.i + 1) + " / " + r.items.length + '</span><div class="bar" style="flex:1;margin:0 14px"><i style="width:' + (100 * r.i / r.items.length) + '%"></i></div><span id="iv-timer" class="iv-timer">' + Math.floor(IV.cfg.mode / 60) + ":" + ("0" + IV.cfg.mode % 60).slice(-2) + "</span></div>" +
      '<div class="fc iv-q"><div class="fc-meta"><span class="trk-dot" style="background:' + (tr.color || "var(--fg-3)") + '"></span><span>' + esc(tr.title || it.track) + "</span><span>·</span><span>" + esc(it.src) + '</span><span class="tag" style="margin-left:auto">' + ({ exam: "exam question", card: "interview question", recall: "recall prompt" })[it.kind] + "</span></div>" +
      '<div class="fq prose">' + it.html + "</div>";
    if (r.phase === "ready") h += '<p class="muted">Read the question, then start the clock and answer <b>out loud, in English</b>, as if the interviewer were listening.' + (IV.stream ? " Recording starts with the clock." : "") + '</p></div><div class="fc-ctl"><button class="btn primary" data-iv="adv">Start the clock <kbd>space</kbd></button><button class="btn" data-iv="skip">Skip</button></div>';
    else if (r.phase === "answering") h += '<p class="muted">Answering… structure: claim → mechanism → trade-off → your own example.' + (r.mr ? " 🎙 recording" : "") + '</p></div><div class="fc-ctl"><button class="btn primary" data-iv="adv">Done — show the model answer <kbd>space</kbd></button></div>';
    else h += '<div class="fa prose"><div class="muted small" style="margin-bottom:6px">Model answer · you spoke for ' + r.spent + " s</div>" + (it.answer || '<p class="muted">No scripted answer for this one — check the chapter and grade yourself.</p>') + (r.audio[r.i] ? '<p><b>Your answer:</b></p><audio controls src="' + r.audio[r.i] + '"></audio>' : "") + "</div></div>" +
      '<div class="fc-ctl"><button class="btn" data-ivg="0">Missed <kbd>1</kbd></button><button class="btn" data-ivg="1">Partial <kbd>2</kbd></button><button class="btn primary" data-ivg="2">Solid <kbd>3</kbd></button><button class="btn" data-ivg="3">Nailed <kbd>4</kbd></button></div>';
    host.innerHTML = h;
    ivTick();
  }
  HUB.views.interview = {
    title: "Interview simulator",
    render: function () {
      return '<div class="hero fade" style="padding:22px 24px"><h1 style="font-size:25px">Interview simulator</h1><p>Random questions from every exam and chapter, a speaking clock, optional recording, and the model answer to grade yourself against. Anything you grade <b>Missed</b> or <b>Partial</b> goes to the review queue. Say every answer out loud — fluency is the skill being trained.</p></div><div id="ivhost"></div>';
    },
    after: function () { if (IV.run && IV.run.phase === "done") IV.run = null; ivDraw(); }
  };
  document.addEventListener("click", function (e) {
    var a = e.target.closest && e.target.closest("[data-iv],[data-ivg],[data-ivt],[data-ivk],[data-ivm],[data-ivn]"); if (!a) return;
    if (a.hasAttribute("data-ivt")) { var t = a.getAttribute("data-ivt"); IV.cfg.tracks[t] = !IV.cfg.tracks[t]; ivDraw(); return; }
    if (a.hasAttribute("data-ivk")) { var k = a.getAttribute("data-ivk"); IV.cfg.kinds[k] = IV.cfg.kinds[k] ? 0 : 1; ivDraw(); return; }
    if (a.hasAttribute("data-ivm")) { IV.cfg.mode = +a.getAttribute("data-ivm"); ivDraw(); return; }
    if (a.hasAttribute("data-ivn")) { IV.cfg.n = +a.getAttribute("data-ivn"); ivDraw(); return; }
    if (a.hasAttribute("data-ivg")) { ivGrade(+a.getAttribute("data-ivg")); return; }
    var v = a.getAttribute("data-iv");
    if (v === "start") ivStart();
    if (v === "adv") ivAdvance();
    if (v === "skip") {                       // drop the question from this session entirely
      var rr = IV.run; rr.items.splice(rr.i, 1);
      rr.phase = rr.i >= rr.items.length ? (rr.items.length ? "done" : "empty") : "ready";
      if (rr.phase === "empty") { IV.run = null; HUB.toast("Session ended — every question was skipped"); }
      ivDraw();
    }
    if (v === "again") { IV.run = null; ivDraw(); }
  });
  document.addEventListener("change", function (e) { if (e.target.hasAttribute && e.target.hasAttribute("data-ivrec")) IV.cfg.rec = e.target.checked; });
  document.addEventListener("keydown", function (e) {
    if (/input|textarea|select/i.test(e.target.tagName || "") || HUB.parseHash().parts[0] !== "interview" || !IV.run) return;
    if (e.key === " " && (IV.run.phase === "ready" || IV.run.phase === "answering")) { e.preventDefault(); ivAdvance(); }
    else if (IV.run.phase === "review" && "1234".indexOf(e.key) >= 0 && e.key) { ivGrade(+e.key - 1); }
  });

  /* ======================================================================
     PYTHON RUNNER (Pyodide in a Web Worker; CDN, or vendored for offline use)
     ====================================================================== */
  var PY_VERSIONS = ["v0.27.7", "v0.27.5", "v0.27.2", "v0.27.0", "v0.26.4"];
  var PY_WORKER = [
    "var py = null;",
    "async function init(urls) {",
    "  var last = null;",
    "  for (var i = 0; i < urls.length; i++) {",
    "    try {",
    "      importScripts(urls[i] + 'pyodide.js');",
    "      py = await loadPyodide({ indexURL: urls[i] });",
    "      py.setStdout({ batched: function (s) { postMessage({ type: 'out', text: s + '\\n' }); } });",
    "      py.setStderr({ batched: function (s) { postMessage({ type: 'err', text: s + '\\n' }); } });",
    "      postMessage({ type: 'ready', version: py.version, url: urls[i] }); return;",
    "    } catch (e) { last = e; }",
    "  }",
    "  postMessage({ type: 'fatal', text: String(last && last.message || last) });",
    "}",
    "self.onmessage = async function (e) {",
    "  var m = e.data;",
    "  if (m.type === 'init') return init(m.urls);",
    "  try {",
    "    try { await py.loadPackagesFromImports(m.code); } catch (pe) { postMessage({ type: 'err', text: 'package load: ' + pe.message + '\\n' }); }",
    "    var ns = py.globals.get('dict')(); ns.set('__name__', '__main__');",
    "    var r = await py.runPythonAsync(m.code, { globals: ns });",
    "    postMessage({ type: 'done', result: r === undefined || r === null ? null : String(r) });",
    "    if (r && r.destroy) r.destroy(); ns.destroy();",
    "  } catch (err) { postMessage({ type: 'error', text: String(err && err.message || err) }); }",
    "};"
  ].join("\n");
  var PY = { w: null, ready: null, cur: null, version: null };
  function pyUrls() {
    var u = [];
    if (/^https?:$/.test(location.protocol)) u.push(new URL("assets/pyodide/", location.href).href);
    PY_VERSIONS.forEach(function (v) { u.push("https://cdn.jsdelivr.net/pyodide/" + v + "/full/"); });
    return u;
  }
  function pyEnsure() {
    if (PY.ready) return PY.ready;
    PY.ready = new Promise(function (res, rej) {
      try { PY.w = new Worker(URL.createObjectURL(new Blob([PY_WORKER], { type: "text/javascript" }))); }
      catch (err) { PY.ready = null; rej(err); return; }
      PY.w.onmessage = function (e) {
        var m = e.data;
        if (m.type === "ready") { PY.version = m.version; res(m); }
        else if (m.type === "fatal") { PY.ready = null; rej(new Error(m.text)); }
        else if (PY.cur) PY.cur(m);
      };
      PY.w.onerror = function (e) { PY.ready = null; rej(new Error(e.message || "worker failed to start")); };
      PY.w.postMessage({ type: "init", urls: pyUrls() });
    });
    return PY.ready;
  }
  function pyTransform(code) {                    // top-level await instead of asyncio.run(...)
    var lines = code.split("\n"), inMain = false;
    return lines.map(function (ln) {
      if (/^if\s+__name__\s*==\s*["']__main__["']\s*:/.test(ln)) { inMain = true; return ln; }
      if (inMain && /^\S/.test(ln)) inMain = false;
      var m = ln.match(/^(\s*)asyncio\.run\((.*)\)\s*$/);
      if (m && (m[1] === "" || inMain)) return m[1] + "await " + m[2];
      return ln;
    }).join("\n");
  }
  function pyStop(msg) {
    if (PY.w) PY.w.terminate();
    var cur = PY.cur; PY.w = null; PY.ready = null; PY.cur = null;
    if (cur) cur({ type: "error", text: msg || "Stopped — the interpreter was restarted." });
  }
  function pyRun(code, onMsg, timeoutS) {
    return pyEnsure().then(function () {
      return new Promise(function (res) {
        var to = setTimeout(function () { pyStop("Stopped after " + timeoutS + " s — possible infinite loop. The interpreter was restarted."); }, (timeoutS || 30) * 1000);
        PY.cur = function (m) { onMsg(m); if (m.type === "done" || m.type === "error") { clearTimeout(to); PY.cur = null; res(m); } };
        PY.w.postMessage({ type: "run", code: pyTransform(code) });
      });
    });
  }
  function runnerHTML(code, id) {
    return '<div class="pyr" data-pyr="' + id + '"><textarea class="pyr-ed" spellcheck="false">' + esc(code) + "</textarea>" +
      '<div class="pyr-bar"><button class="btn sm primary" data-py="run">▶ Run <kbd>⌘↵</kbd></button><button class="btn sm" data-py="stop">■ Stop</button><button class="btn sm" data-py="clear">Clear output</button>' +
      (id === "scratch" ? "" : '<button class="btn sm" data-py="close">Close editor</button>') + '<span class="pyr-st muted small"></span></div><pre class="pyr-out"></pre></div>';
  }
  function pyExec(box) {
    var out = box.querySelector(".pyr-out"), stEl = box.querySelector(".pyr-st"), code = box.querySelector(".pyr-ed").value;
    out.textContent = ""; out.classList.remove("err");
    stEl.textContent = PY.version ? "running…" : "loading Python in your browser (first run downloads ~10 MB from the CDN)…";
    var t0 = performance.now();
    pyRun(code, function (m) {
      if (m.type === "out") out.textContent += m.text;
      else if (m.type === "err") out.textContent += m.text;
      else if (m.type === "error") { out.textContent += "\n" + m.text; out.classList.add("err"); }
      else if (m.type === "done" && m.result) out.textContent += m.result + "\n";
    }, 30).then(function (m) {
      stEl.textContent = (m.type === "error" ? "error" : "done") + " · " + Math.round(performance.now() - t0) + " ms · Pyodide " + (PY.version || "");
    }).catch(function (err) {
      stEl.textContent = "";
      out.classList.add("err");
      out.textContent = "Couldn't start Python: " + err.message + "\n\nThe runner loads Pyodide from cdn.jsdelivr.net on first use, so it needs internet once. For fully offline use: run site/vendor_pyodide.sh, then open the hub through site/serve.sh (http://localhost) instead of double-clicking index.html.";
    });
  }
  HUB.afterRoute.push(function () {
    $$(".cb").forEach(function (cb) {
      var lang = (cb.getAttribute("data-lang") || "").toLowerCase(), bar = cb.querySelector(".cb-bar");
      if (cb._py || !bar || (lang !== "python" && lang !== "py")) return;
      cb._py = 1;
      var b = document.createElement("button"); b.className = "cb-copy cb-run"; b.textContent = "▶ run";
      bar.insertBefore(b, bar.firstChild);
      b.addEventListener("click", function () {
        var pre = cb.querySelector("pre"), id = "b" + Math.random().toString(36).slice(2, 8);
        cb.insertAdjacentHTML("afterend", runnerHTML(pre ? pre.innerText : "", id));
        cb.style.display = "none";
        var box = cb.nextElementSibling; box._cb = cb; pyExec(box);
      });
    });
  });
  var PY_EXAMPLES = {
    "Money is never a float": "from decimal import Decimal\n\nprint(0.1 + 0.2 == 0.3, 0.1 + 0.2)\nprint(Decimal('0.10') + Decimal('0.20') == Decimal('0.30'))\n\n# integer minor units: CHF 42.50 -> 4250 Rappen\namount_minor = 4250\nprint(f'CHF {amount_minor // 100}.{amount_minor % 100:02d}')\n\n# Swiss cash rounding to 0.05\ndef round_cash(minor: int) -> int:\n    return int((Decimal(minor) / 5).quantize(Decimal('1'), rounding='ROUND_HALF_UP')) * 5\nprint(round_cash(4253), round_cash(4247))",
    "asyncio TaskGroup + except*": "import asyncio\n\nasync def worker(n):\n    await asyncio.sleep(0.05 * n)\n    if n == 3:\n        raise ValueError(f'task {n} failed')\n    print('finished', n)\n    return n\n\nasync def main():\n    try:\n        async with asyncio.TaskGroup() as tg:\n            for i in range(6):\n                tg.create_task(worker(i))\n    except* ValueError as eg:\n        print('caught:', [str(e) for e in eg.exceptions], '— siblings were cancelled')\n\nasyncio.run(main())",
    "C3 MRO and super()": "class A:\n    def hello(self): return ['A']\nclass B(A):\n    def hello(self): return ['B'] + super().hello()\nclass C(A):\n    def hello(self): return ['C'] + super().hello()\nclass D(B, C):\n    def hello(self): return ['D'] + super().hello()\n\nprint([k.__name__ for k in D.__mro__])\nprint(D().hello())   # super() follows D's MRO, so B calls C, not A",
    "QR-bill reference check digit": "TABLE = [0, 9, 4, 6, 8, 2, 7, 1, 3, 5]\n\ndef mod10_recursive(digits: str) -> int:\n    carry = 0\n    for d in digits:\n        carry = TABLE[(carry + int(d)) % 10]\n    return (10 - carry) % 10\n\ndef is_valid_qr_reference(ref: str) -> bool:\n    ref = ref.replace(' ', '')\n    return len(ref) == 27 and ref.isdigit() and mod10_recursive(ref[:26]) == int(ref[26])\n\nprint(is_valid_qr_reference('21 00000 00003 13947 14300 09017'))\nprint(is_valid_qr_reference('21 00000 00003 13947 14300 09018'))",
    "EMV TLV parser": "def parse_tlv(data: bytes) -> dict:\n    out, i = {}, 0\n    while i < len(data):\n        tag = data[i:i+1]; i += 1\n        if tag[0] & 0x1F == 0x1F:\n            tag += data[i:i+1]; i += 1\n        length = data[i]; i += 1\n        if length & 0x80:\n            n = length & 0x7F\n            length = int.from_bytes(data[i:i+n], 'big'); i += n\n        out[tag.hex().upper()] = data[i:i+length]; i += length\n    return out\n\nblob = bytes.fromhex('9F0206000000004250' '5F2A020756' '9F360200A3')\nfor tag, value in parse_tlv(blob).items():\n    print(tag, value.hex())",
    "Idempotency with a dict (the idea)": "import hashlib, json\n\nstore = {}\ncharges = []\n\ndef create_payment(key: str, body: dict):\n    h = hashlib.sha256(json.dumps(body, sort_keys=True).encode()).hexdigest()\n    if key in store:\n        saved_hash, response = store[key]\n        if saved_hash != h:\n            return 422, {'error': 'idempotency key reused with a different body'}\n        return 200, response                      # replay the stored response\n    charges.append(body['amount'])                # the effect\n    response = {'id': f'pay_{len(charges)}', 'amount': body['amount']}\n    store[key] = (h, response)\n    return 201, response\n\nprint(create_payment('k1', {'amount': 4250}))\nprint(create_payment('k1', {'amount': 4250}))   # retry -> same response, no new charge\nprint(create_payment('k1', {'amount': 9900}))   # same key, different body -> 422\nprint('charges:', charges)",
    "Descriptors": "class Positive:\n    def __set_name__(self, owner, name):\n        self.name = '_' + name\n    def __get__(self, obj, objtype=None):\n        return getattr(obj, self.name)\n    def __set__(self, obj, value):\n        if value <= 0:\n            raise ValueError(f'{self.name[1:]} must be positive')\n        setattr(obj, self.name, value)\n\nclass Payment:\n    amount = Positive()\n    def __init__(self, amount):\n        self.amount = amount\n\np = Payment(100)\nprint(p.amount)\ntry:\n    p.amount = -5\nexcept ValueError as e:\n    print('rejected:', e)"
  };
  HUB.views.python = {
    title: "Python runner",
    render: function () {
      var code = S.py.code || PY_EXAMPLES["asyncio TaskGroup + except*"];
      return '<div class="hero fade" style="padding:22px 24px"><h1 style="font-size:25px">Python runner</h1><p>A real CPython (Pyodide) running in your browser, in a background worker. Every Python block in the chapters also has a <b>▶ run</b> button. It needs internet the first time; for fully offline use, run <code>site/vendor_pyodide.sh</code> once and open the hub via <code>site/serve.sh</code>.</p>' +
        '<p class="muted small">Limits: no threads or multiprocessing, no sockets; <code>asyncio.run(main())</code> at top level is rewritten to <code>await main()</code> automatically; runs are stopped after 30 s.</p></div>' +
        '<div class="sim-ctl"><label>Example <select id="pyex">' + opt("", "— load an example —", "") + Object.keys(PY_EXAMPLES).map(function (k) { return opt(k, k, ""); }).join("") + "</select></label></div>" + runnerHTML(code, "scratch");
    },
    after: function () {
      var box = $('[data-pyr="scratch"]'), ta = box.querySelector(".pyr-ed");
      ta.addEventListener("input", function () { S.py.code = ta.value; HUB.save(); });
      $("#pyex").addEventListener("change", function (e) { if (e.target.value) { ta.value = PY_EXAMPLES[e.target.value]; S.py.code = ta.value; HUB.save(); } });
    }
  };
  document.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest("[data-py]"); if (!b) return;
    var box = b.closest(".pyr"), a = b.getAttribute("data-py");
    if (a === "run") pyExec(box);
    if (a === "stop") pyStop();
    if (a === "clear") box.querySelector(".pyr-out").textContent = "";
    if (a === "close") { if (box._cb) box._cb.style.display = ""; box.remove(); }
  });
  document.addEventListener("keydown", function (e) {
    var t = e.target;
    if (!t.classList || !t.classList.contains("pyr-ed")) return;
    if (e.key === "Tab") { e.preventDefault(); var s = t.selectionStart; t.value = t.value.slice(0, s) + "    " + t.value.slice(t.selectionEnd); t.selectionStart = t.selectionEnd = s + 4; }
    if ((e.metaKey || e.ctrlKey) && e.key === "Enter") { e.preventDefault(); pyExec(t.closest(".pyr")); }
  });

  /* ======================================================================
     DASHBOARD + NAV
     ====================================================================== */
  var MOVE = new Date(2027, 1, 1);
  var DEFAULT_START = new Date(2026, 10, 16);
  /* the Bern Sprint start date — 16 Nov 2026 unless a fresh run chose another (S.sprintStart = "YYYY-MM-DD") */
  HUB.sprintStart = function () {
    if (S.sprintStart && /^\d{4}-\d{2}-\d{2}$/.test(S.sprintStart)) {
      var p = S.sprintStart.split("-");
      return new Date(+p[0], +p[1] - 1, +p[2]);
    }
    return DEFAULT_START;
  };
  function dayIndex() { var t = new Date(); t.setHours(12, 0, 0, 0); var s = HUB.sprintStart(); s.setHours(12, 0, 0, 0); return Math.round((t - s) / 864e5) + 1; }
  HUB.dayIndex = dayIndex;

  /* ------------------------------------------------------------- reset dialog (fresh run) */
  function isoLocal(d) { return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }
  function nextMonday() { var d = new Date(); d.setHours(12, 0, 0, 0); var add = (8 - d.getDay()) % 7; d.setDate(d.getDate() + (add === 0 ? 0 : add)); return d; }
  function countProgress() {
    var n = function (o) { return o ? Object.keys(o).length : 0; };
    return { read: n(S.read), cards: n(S.cards), exams: n(S.exams), days: n(S.days), notes: n(S.notes), missed: n(S.missed), quiz: n(S.quiz), interview: n(S.interview), practice: n(S.practice), ready: n(S.ready) };
  }
  HUB.openReset = function () {
    var old = document.getElementById("reset-dlg"); if (old) old.remove();
    var c = countProgress(), today = isoLocal(new Date()), monday = isoLocal(nextMonday());
    var dlg = document.createElement("dialog");
    dlg.id = "reset-dlg"; dlg.className = "reset-dlg";
    dlg.innerHTML =
      '<form method="dialog">' +
      '<h2>Start a fresh run?</h2>' +
      '<p>This erases <b>all progress stored in this browser</b>. It can\'t be undone (except from a backup file).</p>' +
      '<ul class="reset-list">' +
      "<li>Documents marked read: <b>" + c.read + "</b> · flashcards with history: <b>" + c.cards + "</b></li>" +
      "<li>Exams answered: <b>" + c.exams + "</b> · quiz answers: <b>" + c.quiz + "</b> · review-queue items: <b>" + c.missed + "</b></li>" +
      "<li>Sprint days ticked: <b>" + c.days + "</b> · drills/projects done: <b>" + c.practice + "</b> · ready-bar ticks: <b>" + c.ready + "</b> · interview sessions: <b>" + c.interview + "</b></li>" +
      "<li>Personal notes: <b>" + c.notes + "</b>, plus the activity heatmap</li></ul>" +
      '<label class="reset-opt"><input type="checkbox" id="reset-backup" checked> Download a backup of my current progress first</label>' +
      '<label class="reset-opt"><input type="checkbox" id="reset-restart" checked> Restart the Bern Sprint calendar on ' +
      '<input type="date" id="reset-date" value="' + (new Date().getDay() === 1 ? today : monday) + '"> (day 1 of 77)</label>' +
      '<p class="muted small">Your theme is kept. Content (chapters, exams, practice units) is not affected — only your progress.</p>' +
      '<div class="reset-actions"><button class="btn" value="cancel" id="reset-cancel">Cancel — keep my progress</button>' +
      '<button class="btn danger" value="confirm" id="reset-confirm">Yes, erase everything and start fresh</button></div>' +
      "</form>";
    document.body.appendChild(dlg);
    dlg.querySelector("#reset-confirm").addEventListener("click", function (e) {
      e.preventDefault();
      if (dlg.querySelector("#reset-backup").checked) {
        var blob = new Blob([JSON.stringify(S, null, 2)], { type: "application/json" });
        var url = URL.createObjectURL(blob), link = document.createElement("a");
        link.href = url; link.download = "study-hub-progress-backup-" + isoLocal(new Date()) + ".json"; link.click();
      }
      var restart = dlg.querySelector("#reset-restart").checked, date = dlg.querySelector("#reset-date").value;
      ["read", "cards", "exams", "days", "log", "missed", "notes", "quiz", "interview", "practice", "ready", "open"].forEach(function (k) { S[k] = {}; });
      S.py = {}; S.lastDoc = null;
      if (restart && /^\d{4}-\d{2}-\d{2}$/.test(date)) S.sprintStart = date;
      HUB.save();
      dlg.close(); dlg.remove();
      HUB.renderNav();
      if (location.hash === "#/" || location.hash === "") HUB.route(); else location.hash = "#/";   // the hashchange routes
      HUB.toast(restart ? "Fresh run started — day 1 is " + date : "All progress erased");
    });
    dlg.querySelector("#reset-cancel").addEventListener("click", function (e) { e.preventDefault(); dlg.close(); dlg.remove(); });
    dlg.addEventListener("cancel", function () { dlg.remove(); });
    if (dlg.showModal) dlg.showModal(); else dlg.setAttribute("open", "");
  };
  HUB.heroExtra = function () {
    var left = Math.max(0, Math.ceil((MOVE - new Date()) / 864e5));
    return '<div class="quote">Target: a senior Python role in Switzerland — Bern, February 2027 · <b>' + left + " days</b> to go. Lead with payments and reliability; prove it with the lab.</div>" +
      '<div class="doc-actions" style="margin-bottom:8px"><a class="btn" href="#/track/bern">Bern Sprint</a><a class="btn" href="#/track/lab">The Lab</a><a class="btn" href="#/practice">🛠 Practice</a><a class="btn" href="#/ready">⚑ Ready bar</a><a class="btn" href="#/interview">🎙 Interview simulator</a><a class="btn" href="#/labs">🧪 Simulators</a><a class="btn" href="#/python">▶ Python runner</a><button class="btn" data-act="reset" title="Erase all progress and start a fresh run">↺ Reset progress</button></div>';
  };
  HUB.dashExtra = function () {
    var n = dayIndex(), week = null, day = null;
    C.calendar.forEach(function (w) { if (w.track === "bern") w.days.forEach(function (d) { if (d.day === n) { week = w; day = d; } }); });
    var h = '<div class="sec-title">Today in the Bern Sprint</div>';
    if (!day) return h + '<div class="card"><p>' + (n < 1 ? "The sprint starts on " + HUB.sprintStart().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }) + "." : "The 77-day sprint is complete — keep the review queue and the interview simulator going.") + ' <a href="#/plan">Open the plan →</a></p></div>';
    var key = week.title + "|" + day.day, done = !!S.days[key], target = null;
    for (var i = 0; i < day.files.length && !target; i++) target = HUB.docPathId(day.files[i]);
    return h + '<div class="card today"><div class="muted small">' + esc(week.title) + " · Day " + day.day + " of 77</div><h3>" + esc(day.topic) + "</h3>" +
      '<p>' + (/practice day/i.test(day.topic) ? "Practice day: 15 min review queue · project A 2–2.5 h · project B 2–2.5 h · 30 min evidence check + 60-second answers · 30 min applications. Hypothesis before code, decision before fix." :
        /exam/i.test(day.topic) ? "Exam day: the exam (closed book) · mark it · misses go to the review queue · applications · 15 min interview simulator · port the practice-day winners into pypay." :
        "Shape of the day: 15 min review queue · 15 min CV walk · 1 h theory + simulators + chapter quiz · 45 min drill · 1.5 h lab · 45 min applications + interview simulator.") + "</p>" +
      '<div class="doc-actions">' + (target ? '<a class="btn primary" href="#/' + (/^exams-/.test(target) && !/answers/.test(target) ? "exam" : "doc") + "/" + target + '">Open today\'s material</a>' : "") +
      '<button class="btn' + (done ? " done" : "") + '" data-day="' + esc(key) + '">' + (done ? "✓ Day done" : "Mark day done") + '</button><a class="btn" href="#/review">Review queue</a><a class="btn" href="#/interview">Interview simulator</a></div></div>';
  };
  HUB.nav.push({ href: "#/interview", icon: "mic", label: "Interview simulator" });
  HUB.nav.push({ href: "#/labs", icon: "flask", label: "Simulators", count: function () { return Object.keys(SIMS).length; } });
  HUB.nav.push({ href: "#/python", icon: "play", label: "Python runner" });

  if (document.readyState !== "loading" && document.getElementById("nav")) { HUB.renderNav(); HUB.route(); }
})(typeof window !== "undefined" ? window : globalThis);
