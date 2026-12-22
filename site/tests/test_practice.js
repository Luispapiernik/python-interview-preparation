// node site/tests/test_practice.js — integrity checks for the practice data in content.js
"use strict";
const path = require("path");
global.window = {};
require(path.join(__dirname, "..", "assets", "content.js"));
const C = window.CONTENT;
let pass = 0, fail = 0;
function t(name, cond, info) { if (cond) pass++; else { fail++; console.log("FAIL", name, info || ""); } }

const P = C.practice || [];
t("12 units", P.length === 12, P.length);
const ids = {};
P.forEach(u => {
  t(u.id + " doc exists", !!C.docs[u.doc]);
  t(u.id + " has drills", u.drills.length > 0);
  t(u.id + " has projects", u.projects.length > 0);
  u.exams.forEach(e => t(u.id + " exam " + e, !!C.docs[e]));
  u.drills.concat(u.projects).forEach(x => {
    t("unique " + x.id, !ids[x.id]); ids[x.id] = 1;
    t(x.id + " id matches unit", x.id.slice(1).split(".")[0] === u.id.slice(1));
    t(x.id + " anchor exists", C.docs[u.doc].headings.some(h => h.id === x.anchor), x.anchor);
    t(x.id + " has time", /\d+\s*min/.test(x.time), x.time);
    t(x.id + " has question", x.question.length > 10);
  });
  u.drills.forEach(d => t(d.id + " after-doc exists", !!C.docs[d.afterDoc], d.after));
});
const nD = P.reduce((a, u) => a + u.drills.length, 0), nP = P.reduce((a, u) => a + u.projects.length, 0);
t("88 drills", nD === 88, nD);
t("34 projects", nP === 34, nP);

// every D/P id mentioned in the Bern Sprint calendar resolves, and each practice day names two projects
const bern = C.calendar.filter(w => w.track === "bern");
t("11 B-weeks", bern.length === 11, bern.length);
let days = 0, practiceDays = 0;
bern.forEach(w => w.days.forEach(d => {
  days++;
  (d.topic.match(/\b[DP]\d+\.\d+\b/g) || []).forEach(id => t("calendar id " + id + " (day " + d.day + ")", !!ids[id]));
  if (/practice day/i.test(d.topic)) {
    practiceDays++;
    t("practice day " + d.day + " names 2 projects", (d.topic.match(/\bP\d+\.\d+\b/g) || []).length === 2, d.topic);
    t("practice day " + d.day + " links a unit file", d.files.some(f => /^practice\/U\d\d_/.test(f)), d.files);
  }
}));
t("77 days", days === 77, days);
t("9 practice days", practiceDays === 9, practiceDays);
// a practice day comes right before each exam day in weeks 2-9
bern.filter(w => w.days.some(d => /practice day/i.test(d.topic))).forEach(w => {
  const ex = w.days.find(d => /\bexam\b/i.test(d.topic) && /exams\//.test(d.files.join(" ")));
  if (!ex) return;
  const prev = w.days.find(d => d.day === ex.day - 1);
  t(w.title + ": practice day before the exam", prev && /practice day/i.test(prev.topic), prev && prev.topic);
});
console.log(pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
