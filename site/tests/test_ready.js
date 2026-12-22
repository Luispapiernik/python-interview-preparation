// node site/tests/test_ready.js — the ready-to-interview bar: data from content.js + the status logic in ready.js
"use strict";
const path = require("path");
global.window = {};
require(path.join(__dirname, "..", "assets", "content.js"));
const C = window.CONTENT;
let pass = 0, fail = 0;
function t(name, cond, info) { if (cond) pass++; else { fail++; console.log("FAIL", name, info === undefined ? "" : info); } }

// ---------------------------------------------------------------- data
const R = C.ready || [];
t("13 items", R.length === 13, R.length);
t("ids R1..R13 in order", R.map(r => r.id).join() === Array.from({ length: 13 }, (_, i) => "R" + (i + 1)).join(), R.map(r => r.id).join());
t("4 groups", new Set(R.map(r => r.group)).size === 4, [...new Set(R.map(r => r.group))]);
t("7 automatic", R.filter(r => r.auto).length === 7);
const practiceIds = {};
(C.practice || []).forEach(u => u.drills.concat(u.projects).forEach(x => { practiceIds[x.id] = 1; }));
const examIds = {};
C.exams.forEach(e => { examIds[e.id] = e; });
R.forEach(r => {
  t(r.id + " has a due day", Number.isInteger(r.by) && r.by >= 1 && r.by <= 77, r.by);
  t(r.id + " has a description", r.html.length > 30);
  t(r.id + " doc exists", !!C.docs[r.doc]);
  if (r.auto && r.auto.kind === "practice") r.auto.ids.forEach(id => t(r.id + " practice id " + id, !!practiceIds[id]));
  if (r.auto && r.auto.kind === "exam") {
    t(r.id + " exam exists", !!examIds[r.auto.exam], r.auto.exam);
    t(r.id + " threshold", r.auto.pct >= 80 && r.auto.pct <= 100, r.auto.pct);
  }
});
// exams: bonus sections are flagged and excluded from the base points
C.exams.forEach(e => {
  const base = e.sections.filter(s => !s.bonus).reduce((a, s) => a + s.questions.reduce((b, q) => b + q.points, 0), 0);
  const bon = e.sections.filter(s => s.bonus).reduce((a, s) => a + s.questions.reduce((b, q) => b + q.points, 0), 0);
  t(e.id + " base points", e.points === base, [e.points, base]);
  t(e.id + " bonus points", (e.bonusPoints || 0) === bon, [e.bonusPoints, bon]);
});
t("week1 is 100 + 20 bonus", examIds["exams-exam-week1"].points === 100 && examIds["exams-exam-week1"].bonusPoints === 20);
t("tooling has bonus section I", examIds["exams-exam-tooling"].sections.some(s => s.bonus && /AI in the backend/.test(s.title)));

// ---------------------------------------------------------------- logic (ready.js with a stub hub)
let clicks = null;
global.document = { readyState: "loading", addEventListener: (ev, fn) => { if (ev === "click") clicks = fn; }, getElementById: () => null };
const S = { practice: {}, exams: {}, ready: {} };
let DAY = 50, routed = 0;
window.HUB = {
  C, S, esc: s => String(s == null ? "" : s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]),
  $: () => null, $$: () => [], pct: (a, b) => (b ? Math.round(a / b * 100) : 0), views: {}, nav: [], afterDoc: [], afterRoute: [],
  dashExtra: () => "", today: () => "2026-11-17", docPathId: p => Object.keys(C.docs).find(k => C.docs[k].path === p) || null,
  dayIndex: () => DAY, save: () => {}, renderNav: () => {}, route: () => { routed++; }, parseHash: () => ({ parts: ["ready"] }),
  toast: () => {}, logActivity: () => {},
};
const RD = require(path.join(__dirname, "..", "assets", "ready.js"));
const item = id => R.find(r => r.id === id);
t("module exported", !!RD && typeof RD.status === "function");
t("nothing met at start", RD.doneCount() === 0, RD.doneCount());

// practice-driven item
item("R4").auto.ids.slice(0, 3).forEach(id => { S.practice[id] = "2026-11-20"; });
t("R4 partial is not met", !RD.status(item("R4")).done);
S.practice["P10.1"] = "2026-12-05";
t("R4 met when all four are done", RD.status(item("R4")).done);

// exam-driven item, base sections only
function grade(eid, basePct, bonusFull) {
  const e = C.exams.find(x => x.id === eid), scores = {};
  const qs = e.sections.filter(s => !s.bonus).flatMap(s => s.questions);
  let need = Math.round(e.points * basePct / 100);
  qs.forEach(q => { const v = Math.min(q.points, need); scores[q.code] = v; need -= v; });
  e.sections.filter(s => s.bonus).forEach(s => s.questions.forEach(q => { scores[q.code] = bonusFull ? q.points : 0; }));
  S.exams[eid] = { scores, done: true, got: 0, max: e.points };
}
grade("exams-exam-week1", 79, true);
t("79 % base + full bonus does not meet R5", !RD.status(item("R5")).done, RD.status(item("R5")).detail);
grade("exams-exam-week1", 92, false);
t("92 % base, no bonus meets R5", RD.status(item("R5")).done, RD.status(item("R5")).detail);
t("R5 detail shows base score", /92\/100/.test(RD.status(item("R5")).detail), RD.status(item("R5")).detail);
grade("exams-exam-week5", 84, true);
t("84 % misses the 85 % architecture bar", !RD.status(item("R7")).done);
S.exams["exams-exam-week2"] = { scores: {}, done: false };
t("ungraded exam is not met", !RD.status(item("R6")).done && /not graded/.test(RD.status(item("R6")).detail));

// manual items via the click handler
t("click handler registered", typeof clicks === "function");
const fakeBtn = id => ({ target: { closest: sel => (sel === "[data-ready]" ? { getAttribute: () => id } : null) }, preventDefault() {}, stopPropagation() {} });
clicks(fakeBtn("R1"));
t("click marks R1", !!S.ready.R1 && RD.status(item("R1")).done);
t("click re-routes the Ready page", routed === 1, routed);
clicks(fakeBtn("R1"));
t("second click unmarks R1", !S.ready.R1);

// schedule
DAY = 50;
const behind = RD.behind().map(r => r.id);
t("behind on day 50 lists due, unmet items", behind.includes("R3") && behind.includes("R10") && !behind.includes("R4") && !behind.includes("R5"), behind);
DAY = 10;
t("nothing behind on day 10", RD.behind().length === 0, RD.behind().map(r => r.id));

// rendering
DAY = 50;
const html = window.HUB.views.ready.render();
t("page renders 13 rows", (html.match(/data-ready-row=/g) || []).length === 13);
t("manual items get a button", (html.match(/data-ready="/g) || []).length === 6);
t("page links paths to docs", /href="#\/doc\/[^"]+"><code>career\/01_switzerland_market_strategy\.md<\/code>/.test(html));
t("page shows behind badge", /behind · by day/.test(html));
const dash = window.HUB.dashExtra();
t("dashboard card", /Ready to interview/.test(dash) && /#\/ready/.test(dash));
t("nav entry", window.HUB.nav.some(n => n.href === "#/ready"));

console.log(pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
