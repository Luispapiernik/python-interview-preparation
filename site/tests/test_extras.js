// Unit tests for the pure simulator logic in assets/extras.js.  Run: node site/tests/test_extras.js
const L = require("../assets/extras.js");
let pass = 0, fail = 0;
function t(name, cond, info) { if (cond) pass++; else { fail++; console.log("FAIL", name, info === undefined ? "" : JSON.stringify(info)); } }

// --- isolation engine vs PostgreSQL semantics ---
const expect = {            // [RU, RC, RR, SER] -> anomaly?
  dirty:         [false, false, false, false],
  nonrepeatable: [true,  true,  false, false],
  phantom:       [true,  true,  false, false],
  lostupdate:    [true,  true,  false, false],
  atomic:        [false, false, false, false],
  writeskew:     [true,  true,  true,  false],
};
["RU","RC","RR","SER"].forEach((lv, i) => Object.keys(expect).forEach(sc => {
  const r = L.iso.run(sc, lv); t(`iso ${sc}@${lv}`, r.anomaly === expect[sc][i], { anomaly: r.anomaly, verdict: r.verdict });
}));
t("lostupdate RC final 90", L.iso.run("lostupdate","RC").final.alice === 90);
t("atomic RC final 80", L.iso.run("atomic","RC").final.alice === 80);
t("atomic RR → 40001", L.iso.run("atomic","RR").rows.some(r => /40001/.test(r.err)));
t("writeskew SER aborts T2 at commit", L.iso.run("writeskew","SER").rows.some(r => /read\/write dependencies/.test(r.err)));
t("phantom SER read-only T1 commits", !L.iso.run("phantom","SER").rows.some(r => r.err));

// --- MQTT ---
t("qos0 drop → lost", L.mqtt(0, {PUBLISH:1}).delivered === 0);
t("qos0 ok → once", L.mqtt(0, {}).delivered === 1);
t("qos1 lost PUBACK → duplicate", L.mqtt(1, {PUBACK:1}).delivered === 2);
t("qos1 lost PUBLISH → once", L.mqtt(1, {PUBLISH:1}).delivered === 1);
t("qos2 lost PUBREC → once", L.mqtt(2, {PUBREC:1}).delivered === 1);
t("qos2 everything lost once → once", L.mqtt(2, {PUBLISH:1,PUBREC:1,PUBREL:1,PUBCOMP:1}).delivered === 1);
t("qos2 clean = 4 packets", L.mqtt(2, {}).packets === 4);

// --- C3 (compared with CPython below) ---
const c3 = L.c3("class A: pass\nclass B(A): pass\nclass C(A): pass\nclass D(B, C): pass");
t("c3 diamond", c3.classes.find(c => c.cls === "D").mro.join(",") === "D,B,C,A,object");
t("c3 inconsistent → TypeError", /TypeError/.test(L.c3("class X: pass\nclass Y: pass\nclass A(X, Y): pass\nclass B(Y, X): pass\nclass Z(A, B): pass").classes.find(c=>c.cls==="Z").error || ""));
const deep = L.c3("class O: pass\nclass A(O): pass\nclass B(O): pass\nclass C(O): pass\nclass D(O): pass\nclass E(O): pass\nclass K1(A, B, C): pass\nclass K2(D, B, E): pass\nclass K3(D, A): pass\nclass Z(K1, K2, K3): pass");
console.log("C3_Z " + deep.classes.find(c => c.cls === "Z").mro.join(","));
console.log("C3_MIX " + L.c3("class Base: pass\nclass JSONMixin(Base): pass\nclass AuditMixin(Base): pass\nclass Model(Base): pass\nclass Payment(JSONMixin, AuditMixin, Model): pass").classes.find(c=>c.cls==="Payment").mro.join(","));

// --- TCP ---
let s = L.tcp.init();
["listen","connect","clientClose"].forEach(a => s = L.tcp.step(s, a));
t("tcp after client close: FIN_WAIT_2 / CLOSE_WAIT", s.c === "FIN_WAIT_2" && s.s === "CLOSE_WAIT", s);
s = L.tcp.step(s, "serverFinish");
t("tcp active closer in TIME_WAIT", s.c === "TIME_WAIT" && s.s === "CLOSED", s);
s = L.tcp.step(s, "wait"); t("tcp closed after 2MSL", s.c === "CLOSED");

// --- consistent hashing ---
const r = L.ring(5, 100, 20000);
t("ring moves ~1/(N+1)", Math.abs(r.movedRing - 1/6) < 0.06, r.movedRing);
t("mod-N moves most keys", r.movedMod > 0.7, r.movedMod);
t("vnodes flatten load", L.ring(5, 200, 20000).maxOverMean < L.ring(5, 1, 20000).maxOverMean);

// --- breaker ---
const imm = L.breaker("immediate", 11), jit = L.breaker("jitter", 11), br = L.breaker("breaker", 11), none = L.breaker("none", 11);
t("immediate retries overload after outage", imm.peakAfter > imm.cap, imm.peakAfter);
t("breaker sends less load than immediate", br.totalLoad < imm.totalLoad, [br.totalLoad, imm.totalLoad]);
t("none: recovers instantly", none.recoverTicks === 0, none.recoverTicks);
console.log("BREAKER peak/recover/load: imm", imm.peakAfter, imm.recoverTicks, imm.totalLoad, "| backoff", L.breaker("backoff",11).peakAfter, L.breaker("backoff",11).recoverTicks, "| jitter", jit.peakAfter, jit.recoverTicks, "| breaker", br.peakAfter, br.recoverTicks, br.totalLoad);

// --- token bucket ---
const b = L.bucket(20, 10, "burst", 30);
t("bucket: burst capped by capacity+refill", b.maxBurst <= 20 + 10 + 3, b.maxBurst);
t("bucket: some rejections on burst", b.rejected > 0);
t("bucket steady under rate: none rejected", L.bucket(20, 20, "steady", 30).rejected === 0);

// --- dual write ---
t("db-then-publish crash → lost", L.dualWrite("db-then-publish", 1).outcome.kind === "lost");
t("publish-then-db crash → phantom", L.dualWrite("publish-then-db", 1).outcome.kind === "phantom");
t("outbox crash after commit → ok", L.dualWrite("outbox", 1).outcome.kind === "ok");
t("outbox crash after publish → dup", L.dualWrite("outbox", 2).outcome.kind === "dup");
t("idem unique → 1 charge", L.idem("unique").charges === 1 && L.idem("check").charges === 2);

// --- budget ---
const bu = L.budget(99.9, 30, 10e6, 3, 2000, 365);
t("budget 99.9/30d = 43.2 min", Math.abs(bu.minutes - 43.2) < 1e-9, bu.minutes);
t("10M/day ≈ 115.7 QPS", Math.abs(bu.qps - 115.74) < 0.01, bu.qps);
t("14.4x burn exhausts 30d budget in ~50h", Math.abs(bu.burn[0].exhaustDays * 24 - 50) < 0.01);

// --- chunksize ---
const costs = L.mandelCosts(80, 50, 120);
const one = L.chunks(costs, 4, 1, 400, 4), mid = L.chunks(costs, 4, Math.floor(costs.length / 25), 400, 4), coarse = L.chunks(costs, 4, Math.ceil(costs.length / 4), 400, 4);
t("chunksize 1 slower than sequential", one.speedup < 1, one.speedup);
t("n//25 beats chunksize 1 by a lot", mid.speedup / one.speedup > 5, [mid.speedup, one.speedup]);
t("n//25 beats one-chunk-per-worker (imbalance)", mid.speedup > coarse.speedup, [mid.speedup, coarse.speedup]);
console.log("CHUNKS speedup: 1 →", one.speedup.toFixed(2), "| n//25 →", mid.speedup.toFixed(2), "| n/4 →", coarse.speedup.toFixed(2));


// averaged retry-strategy properties the simulator's explanations rely on
function avg(st, key) { let a = 0; for (let sd = 1; sd <= 12; sd++) { const r = L.breaker(st, sd); a += key === "rec" ? Math.max(0, r.recoverTicks) : key === "failed" ? r.gaveUp + r.failFast : r[key]; } return a / 12; }
t("immediate ≈ 4× load during outage", avg("immediate", "meanDuring") > 3.5 * 40, avg("immediate", "meanDuring"));
t("backoff is wavier than jitter", avg("backoff", "sdDuring") > avg("jitter", "sdDuring"));
t("jitter recovers faster than plain backoff", avg("jitter", "rec") < avg("backoff", "rec"));
t("jitter rescues more requests than immediate", avg("jitter", "failed") < avg("immediate", "failed"));
t("breaker: lowest load during outage", avg("breaker", "meanDuring") < avg("none", "meanDuring"));
t("breaker: no recovery spike", avg("breaker", "peakAfter") <= 60);
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
