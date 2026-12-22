/* practice.js — drills, practice-day projects and exam gates in the study hub.
   Data: window.CONTENT.practice (built by rebuild.py from practice/Uxx_*.md).
   State: S.practice[id] = "YYYY-MM-DD" when done (inside the same localStorage key as everything else). */
(function (root) {
  "use strict";
  var HUB = root.HUB;
  if (!HUB || !HUB.C) return;
  var C = HUB.C, S = HUB.S, esc = HUB.esc, $ = HUB.$, $$ = HUB.$$;
  var UNITS = C.practice || [];
  if (!S.practice) S.practice = {};

  var ITEMS = {}, UNIT_OF = {}, BY_DOC = {}, BY_EXAM = {}, UNIT_BY_DOC = {};
  UNITS.forEach(function (u) {
    UNIT_BY_DOC[u.doc] = u;
    u.drills.concat(u.projects).forEach(function (it) { ITEMS[it.id] = it; UNIT_OF[it.id] = u; });
    u.drills.forEach(function (d) { if (d.afterDoc) (BY_DOC[d.afterDoc] = BY_DOC[d.afterDoc] || []).push(d); });
    u.exams.forEach(function (e) { (BY_EXAM[e] = BY_EXAM[e] || []).push(u); });
  });
  var ALL_D = [], ALL_P = [];
  UNITS.forEach(function (u) { ALL_D = ALL_D.concat(u.drills); ALL_P = ALL_P.concat(u.projects); });

  function dayIndex() {
    if (HUB.dayIndex) return HUB.dayIndex();
    var t = new Date(); t.setHours(12, 0, 0, 0); return Math.floor((t - new Date(2026, 10, 16, 12)) / 864e5) + 1;
  }
  function bernDays() {
    var out = [];
    C.calendar.forEach(function (w) { if (w.track === "bern") w.days.forEach(function (d) { out.push({ week: w, day: d }); }); });
    return out;
  }
  function idsIn(text) { return (String(text).match(/\b[DP]\d+\.\d+\b/g) || []).filter(function (id) { return ITEMS[id]; }); }

  function isDone(id) { return !!S.practice[id]; }
  function count(list) { return list.filter(function (x) { return isDone(x.id); }).length; }
  function href(it) { return "#/doc/" + UNIT_OF[it.id].doc + "#" + it.anchor; }
  function gate(u) { var need = Math.min(2, u.projects.length), got = count(u.projects); return { need: need, got: got, ok: got >= need }; }

  function toggle(id) {
    var on = isDone(id);
    return '<button class="btn sm prx-t' + (on ? " done" : "") + '" data-prx="' + esc(id) + '" title="' +
      (id[0] === "P" ? "Done = evidence.py check passes" : "Done = the number is in your evidence file") + '">' +
      (on ? "✓ done" : (id[0] === "P" ? "mark done" : "mark done")) + "</button>";
  }
  function row(it, showChapter) {
    var u = UNIT_OF[it.id], ch = "";
    if (showChapter && it.afterDoc && C.docs[it.afterDoc]) ch = ' · after <a href="#/doc/' + it.afterDoc + '">' + esc(C.docs[it.afterDoc].title) + "</a>";
    return '<div class="prx-row' + (isDone(it.id) ? " is-done" : "") + '" data-prx-row="' + esc(it.id) + '">' + toggle(it.id) +
      '<span class="prx-id ' + (it.id[0] === "P" ? "p" : "d") + '">' + esc(it.id) + "</span>" +
      '<div class="prx-main"><a href="' + href(it) + '">' + esc(it.title) + "</a>" +
      '<div class="muted small">' + esc([it.time, it.type].filter(Boolean).join(" · ")) + (it.tools ? " · " + esc(it.tools) : "") + ch + "</div>" +
      (it.question ? '<div class="prx-q">' + esc(it.question) + "</div>" : "") + "</div></div>";
  }
  function bar(u, kind) {
    var list = kind === "d" ? u.drills : u.projects, got = count(list), pc = list.length ? Math.round(100 * got / list.length) : 0;
    return '<div class="prx-bar" data-prx-bar="' + u.id + ":" + kind + '"><span class="lbl">' + (kind === "d" ? "Drills" : "Projects") +
      '</span><span class="trk"><i style="width:' + pc + '%"></i></span><span class="num">' + got + "/" + list.length + "</span></div>";
  }
  function gateHTML(u) {
    if (!u.exams.length) return '<span class="prx-gate">' + esc(u.examNote || "Chapter quizzes") + "</span>";
    var g = gate(u);
    return '<span class="prx-gate ' + (g.ok ? "ok" : "warn") + '" data-prx-gate="' + u.id + '">' + (g.ok ? "✓ exam gate open" : "exam gate: " + g.got + "/" + g.need + " projects") + "</span>";
  }
  function nextPracticeDay() {
    var n = dayIndex(), best = null;
    bernDays().forEach(function (x) { if (!best && x.day.day >= n && /practice day/i.test(x.day.topic)) best = x; });
    return best;
  }
  function currentUnits() {
    var n = dayIndex(), w = null, set = {};
    bernDays().forEach(function (x) { if (x.day.day === n) w = x.week; });
    if (!w) return set;
    w.days.forEach(function (d) { idsIn(d.topic).forEach(function (id) { set[UNIT_OF[id].id] = 1; }); });
    return set;
  }

  /* ------------------------------------------------------------------ the Practice page */
  HUB.views.practice = {
    title: "Practice",
    render: function () {
      var nd = count(ALL_D), np = count(ALL_P), nxt = nextPracticeDay(), cur = currentUnits();
      var sys = HUB.docPathId("practice/00_PRACTICE_SYSTEM.md"), har = HUB.docPathId("practice/harness/README.md");
      var h = '<div class="hero fade" style="padding:22px 24px"><h1 style="font-size:25px">Practice — build it, break it, decide, keep the evidence</h1>' +
        "<p>Every unit ends with practice <b>before</b> its exam: a short drill on most study days, a practice day of two projects at the end of the week. " +
        "Predict with a number, build the wrong way first, break it with the harness, write the decision, fix and re-measure. You write all the solution code; the specs and tools are here.</p>" +
        '<div class="doc-actions">' + (sys ? '<a class="btn primary" href="#/doc/' + sys + '">How the practice system works</a>' : "") +
        (har ? '<a class="btn" href="#/doc/' + har + '">The harness (tools)</a>' : "") + '<a class="btn" href="#/track/bern">Bern Sprint</a></div></div>';
      h += '<div class="prx-stats">' +
        '<div class="card"><div class="big">' + nd + "<small>/" + ALL_D.length + "</small></div><div class=\"muted small\">drills done</div></div>" +
        '<div class="card"><div class="big">' + np + "<small>/" + ALL_P.length + "</small></div><div class=\"muted small\">projects with evidence</div></div>" +
        '<div class="card"><div class="big">' + UNITS.filter(function (u) { return u.exams.length && gate(u).ok; }).length + "<small>/" + UNITS.filter(function (u) { return u.exams.length; }).length + "</small></div><div class=\"muted small\">exam gates open</div></div>" +
        '<div class="card">' + (nxt ? '<div class="muted small">Next practice day</div><b>Day ' + nxt.day.day + "</b> · " + esc(nxt.week.title.split(" — ")[0]) + '<div class="small">' + idsIn(nxt.day.topic).map(function (id) { return '<a href="' + href(ITEMS[id]) + '">' + id + "</a>"; }).join(" · ") + "</div>" : '<div class="muted small">No practice day left in the sprint — pick from the extras.</div>') + "</div></div>";
      h += '<div class="sec-title">Units</div>';
      UNITS.forEach(function (u) {
        h += '<details class="prx-unit card"' + (cur[u.id] ? " open" : "") + "><summary>" +
          '<span class="prx-uid">' + u.id + '</span><span class="prx-ut">' + esc(u.title) + "</span>" + gateHTML(u) +
          '<span class="prx-bars">' + bar(u, "d") + bar(u, "p") + "</span></summary>" +
          '<div class="doc-actions" style="margin:10px 0"><a class="btn sm" href="#/doc/' + u.doc + '">Open the unit</a>' +
          u.exams.map(function (e) { return '<a class="btn sm" href="#/exam/' + e + '">' + esc((C.docs[e] || {}).title || "Exam") + "</a>"; }).join("") + "</div>" +
          '<div class="prx-h">' + (u.exams.length ? "Practice day" : "Projects") + "</div>" + u.projects.map(function (it) { return row(it, false); }).join("") +
          '<div class="prx-h">Drills</div>' + u.drills.map(function (it) { return row(it, true); }).join("") + "</details>";
      });
      return h;
    }
  };

  /* ------------------------------------------------------------------ chapters and unit docs */
  HUB.afterDoc.push(function (did) {
    var prose = $("#prose"); if (!prose) return;
    var mine = BY_DOC[did];
    if (mine && mine.length) {
      var box = document.createElement("details");
      box.className = "prx-box"; box.open = true;
      box.innerHTML = "<summary>🛠 Practise this chapter — " + mine.length + " drill" + (mine.length > 1 ? "s" : "") +
        ' <span class="muted small">(same day, 30–60 min, prediction first)</span></summary>' + mine.map(function (it) { return row(it, false); }).join("");
      prose.insertBefore(box, prose.firstChild);       // above the simulators: short, and it's today's task
    }
    var u = UNIT_BY_DOC[did];
    if (u) {
      u.drills.concat(u.projects).forEach(function (it) {
        var hd = document.getElementById(it.anchor);
        if (hd && !hd.querySelector(".prx-t")) hd.insertAdjacentHTML("beforeend", " " + toggle(it.id));
      });
      var top = document.createElement("div");
      top.className = "prx-top card";
      top.innerHTML = '<span class="prx-uid">' + u.id + "</span>" + bar(u, "d") + bar(u, "p") + gateHTML(u) + '<a class="btn sm" href="#/practice">All units</a>';
      prose.insertBefore(top, prose.firstChild);
    }
    // link D1.1 / P1.1 mentions in tables (the Bern Sprint calendar, the lab milestones…)
    if (!u) {
      $$("td", prose).forEach(function (td) {
        if (!/\b[DP]\d+\.\d+\b/.test(td.textContent) || td.querySelector("a.prx-ref")) return;
        var walker = document.createTreeWalker(td, NodeFilter.SHOW_TEXT), nodes = [], n;
        while ((n = walker.nextNode())) if (/\b[DP]\d+\.\d+\b/.test(n.nodeValue) && !(n.parentNode.closest && n.parentNode.closest("a,code"))) nodes.push(n);
        nodes.forEach(function (tn) {
          var span = document.createElement("span");
          span.innerHTML = esc(tn.nodeValue).replace(/\b([DP]\d+\.\d+)\b/g, function (m) {
            return ITEMS[m] ? '<a class="prx-ref' + (isDone(m) ? " done" : "") + '" href="' + href(ITEMS[m]) + '" title="' + esc(ITEMS[m].title) + '">' + m + "</a>" : m;
          });
          tn.parentNode.replaceChild(span, tn);
        });
      });
    }
  });

  /* ------------------------------------------------------------------ exams, progress, exam list */
  HUB.afterRoute.push(function (r) {
    var v = $("#view"); if (!v) return;
    if (r.parts[0] === "exam" && BY_EXAM[r.parts[1]]) {
      var units = BY_EXAM[r.parts[1]], open = units.every(function (u) { return gate(u).ok; });
      var b = document.createElement("div");
      b.className = "prx-banner card " + (open ? "ok" : "warn");
      b.innerHTML = "<b>" + (open ? "✓ Practice gate open." : "Practice before the exam.") + "</b> " +
        (open ? "Answer from what you measured — your evidence files are your best revision." : "The rule: two practice-day projects pass <code>evidence.py check</code> before this exam. You can still take it — but you'll answer from memory instead of evidence.") +
        units.map(function (u) { return '<div class="prx-h">' + u.id + " · " + esc(u.title) + " " + gateHTML(u) + "</div>" + u.projects.map(function (it) { return row(it, false); }).join(""); }).join("");
      var hero = v.querySelector(".hero");
      if (hero && hero.nextSibling) v.insertBefore(b, hero.nextSibling); else v.insertBefore(b, v.firstChild);
    }
    if (r.parts[0] === "exams") {
      $$('a[href^="#/exam/"]', v).forEach(function (a) {
        var id = a.getAttribute("href").split("/")[2], us = BY_EXAM[id];
        if (!us || a.querySelector(".prx-gate")) return;
        var ok = us.every(function (u) { return gate(u).ok; });
        a.insertAdjacentHTML("beforeend", ' <span class="prx-gate ' + (ok ? "ok" : "warn") + '">' + (ok ? "✓ practice done" : "practice first") + "</span>");
      });
    }
    if (r.parts[0] === "progress") {
      var c = document.createElement("div");
      c.innerHTML = '<div class="sec-title">Practice</div><div class="card prx-prog">' + UNITS.map(function (u) {
        return '<div class="prx-prow"><a href="#/doc/' + u.doc + '"><b>' + u.id + "</b> " + esc(u.title) + "</a>" + bar(u, "d") + bar(u, "p") + gateHTML(u) + "</div>";
      }).join("") + '<p class="muted small" style="margin-top:8px">' + count(ALL_D) + "/" + ALL_D.length + " drills · " + count(ALL_P) + "/" + ALL_P.length + ' projects. Marks are part of Export/Import.</p></div>';
      var hero2 = v.querySelector(".hero");
      while (c.firstChild) { if (hero2 && hero2.nextSibling) v.insertBefore(c.lastChild, hero2.nextSibling); else v.appendChild(c.firstChild); }
    }
  });

  /* ------------------------------------------------------------------ dashboard */
  var baseDash = HUB.dashExtra;
  HUB.dashExtra = function () {
    var h = baseDash ? baseDash() : "", n = dayIndex(), today = null;
    bernDays().forEach(function (x) { if (x.day.day === n) today = x; });
    var ids = today ? idsIn(today.day.topic) : [], nxt = nextPracticeDay();
    h += '<div class="sec-title">Today\'s practice</div><div class="card">';
    if (ids.length) {
      h += ids.map(function (id) { return row(ITEMS[id], id[0] === "D"); }).join("");
    } else {
      h += '<p class="muted">No drill scheduled today.' + (nxt ? " Next practice day: <b>day " + nxt.day.day + "</b> — " + idsIn(nxt.day.topic).map(function (id) { return '<a href="' + href(ITEMS[id]) + '">' + id + " " + esc(ITEMS[id].title) + "</a>"; }).join(" · ") : "") + "</p>";
    }
    h += '<div class="doc-actions" style="margin-top:10px"><a class="btn sm" href="#/practice">Practice · ' + count(ALL_D) + "/" + ALL_D.length + " drills · " + count(ALL_P) + "/" + ALL_P.length + " projects</a></div></div>";
    return h;
  };

  /* ------------------------------------------------------------------ toggles */
  function refresh() {
    $$("[data-prx]").forEach(function (b) {
      var on = isDone(b.getAttribute("data-prx"));
      b.classList.toggle("done", on); b.textContent = on ? "✓ done" : "mark done";
      var rw = b.closest("[data-prx-row]"); if (rw) rw.classList.toggle("is-done", on);
    });
    $$("[data-prx-bar]").forEach(function (el) {
      var p = el.getAttribute("data-prx-bar").split(":"), u = null;
      UNITS.forEach(function (x) { if (x.id === p[0]) u = x; });
      if (!u) return;
      var list = p[1] === "d" ? u.drills : u.projects, got = count(list);
      el.querySelector("i").style.width = (list.length ? Math.round(100 * got / list.length) : 0) + "%";
      el.querySelector(".num").textContent = got + "/" + list.length;
    });
    $$("[data-prx-gate]").forEach(function (el) {
      var u = null, id = el.getAttribute("data-prx-gate");
      UNITS.forEach(function (x) { if (x.id === id) u = x; });
      if (u) el.outerHTML = gateHTML(u);
    });
    $$("a.prx-ref").forEach(function (a) { var m = a.textContent; a.classList.toggle("done", isDone(m)); });
  }
  document.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest("[data-prx]"); if (!b) return;
    e.preventDefault(); e.stopPropagation();
    var id = b.getAttribute("data-prx");
    if (isDone(id)) delete S.practice[id];
    else {
      S.practice[id] = HUB.today();
      HUB.logActivity(id[0] === "P" ? 3 : 1);
      HUB.toast(id[0] === "P" ? id + " done — port the winning decision into pypay within 48 h" : id + " done — the number goes in your evidence file");
    }
    HUB.save(); refresh(); HUB.renderNav();
  });

  HUB.nav.push({ href: "#/practice", icon: "target", label: "Practice", count: function () { return count(ALL_D) + count(ALL_P) + "/" + (ALL_D.length + ALL_P.length); } });
  HUB.practice = { units: UNITS, items: ITEMS, gate: gate, idsIn: idsIn };

  if (typeof module !== "undefined" && module.exports) module.exports = HUB.practice;
  if (document.readyState !== "loading" && document.getElementById("nav")) { HUB.renderNav(); HUB.route(); }
})(typeof window !== "undefined" ? window : globalThis);
