/* ready.js — the ready-to-interview bar (career/04_ready_to_interview.md) in the study hub.
   Data: window.CONTENT.ready (built by rebuild.py). Automatic items read S.practice and S.exams;
   manual items are stored as S.ready[id] = "YYYY-MM-DD" (inside the same localStorage key as everything else). */
(function (root) {
  "use strict";
  var HUB = root.HUB;
  if (!HUB || !HUB.C) return;
  var C = HUB.C, S = HUB.S, esc = HUB.esc, $ = HUB.$, $$ = HUB.$$;
  var ITEMS = C.ready || [];
  if (!ITEMS.length) return;
  if (!S.ready) S.ready = {};
  if (!S.practice) S.practice = {};
  var EXAMS = {};
  (C.exams || []).forEach(function (e) { EXAMS[e.id] = e; });
  var DOC = ITEMS[0].doc;

  function dayIndex() { return HUB.dayIndex ? HUB.dayIndex() : 0; }

  /* base-section score of an exam's last saved result (bonus sections never count) */
  function examBase(eid) {
    var e = EXAMS[eid], st = S.exams[eid];
    if (!e || !st || !st.done) return null;
    var got = 0;
    e.sections.forEach(function (s) {
      if (!s.bonus) s.questions.forEach(function (q) { got += st.scores[q.code] || 0; });
    });
    return { got: got, max: e.points, pct: HUB.pct(got, e.points) };
  }

  function status(it) {
    var a = it.auto;
    if (a && a.kind === "practice") {
      var have = a.ids.filter(function (id) { return !!S.practice[id]; });
      return { done: have.length === a.ids.length, auto: true, have: have, detail: have.length + "/" + a.ids.length + " marked done" };
    }
    if (a && a.kind === "exam") {
      var r = examBase(a.exam);
      return { done: !!r && r.pct >= a.pct, auto: true, detail: r ? "last result " + r.got + "/" + r.max + " = " + r.pct + " % (base sections)" : "not graded yet" };
    }
    return { done: !!S.ready[it.id], auto: false, detail: S.ready[it.id] ? "ticked on " + S.ready[it.id] : "" };
  }
  function doneCount() { return ITEMS.filter(function (it) { return status(it).done; }).length; }
  function expectedNow() { var n = dayIndex(); return ITEMS.filter(function (it) { return it.by && it.by <= n; }); }
  function behind() { return expectedNow().filter(function (it) { return !status(it).done; }); }

  function linkPaths(html) {
    return html.replace(/<code>([\w./-]+\.md)<\/code>/g, function (m, p) {
      var id = HUB.docPathId(p);
      return id ? '<a href="#/doc/' + id + '"><code>' + esc(p) + "</code></a>" : m;
    });
  }
  function headingHref(prefix) {
    var d = C.docs[DOC], h = null;
    if (d) d.headings.forEach(function (x) { if (!h && x.text.indexOf(prefix) === 0) h = x; });
    return "#/doc/" + DOC + (h ? "#" + h.id : "");
  }
  function autoLinks(it, st) {
    var a = it.auto;
    if (!a) return "";
    if (a.kind === "exam") {
      var e = EXAMS[a.exam];
      return '<span class="rdy-src">auto · <a href="#/exam/' + a.exam + '">' + esc(e ? e.title : "exam") + "</a> ≥ " + a.pct + " % · " + esc(st.detail) + "</span>";
    }
    var P = HUB.practice && HUB.practice.items ? HUB.practice.items : {};
    return '<span class="rdy-src">auto · ' + a.ids.map(function (id) {
      var it2 = P[id], u = null;
      if (it2 && HUB.practice.units) HUB.practice.units.forEach(function (x) { if (x.drills.concat(x.projects).indexOf(it2) >= 0) u = x; });
      var href = it2 && u ? "#/doc/" + u.doc + "#" + it2.anchor : "#/practice";
      return '<a class="prx-ref' + (S.practice[id] ? " done" : "") + '" href="' + href + '"' + (it2 ? ' title="' + esc(it2.title) + '"' : "") + ">" + id + "</a>";
    }).join(" ") + " · " + esc(st.detail) + "</span>";
  }
  function card(it) {
    var st = status(it), n = dayIndex(), late = !st.done && it.by && it.by < n;
    var btn = st.auto
      ? '<span class="btn sm rdy-t auto' + (st.done ? " done" : "") + '" title="Ticks itself from your practice marks and exam results">' + (st.done ? "✓ met" : "auto") + "</span>"
      : '<button class="btn sm rdy-t' + (st.done ? " done" : "") + '" data-ready="' + it.id + '" title="Tick it only when it\'s honestly true">' + (st.done ? "✓ met" : "mark met") + "</button>";
    return '<div class="rdy-row' + (st.done ? " is-done" : "") + '" data-ready-row="' + it.id + '">' + btn +
      '<span class="rdy-id">' + it.id + "</span>" +
      '<div class="rdy-main"><div class="rdy-title">' + esc(it.title) +
      (it.by ? ' <span class="rdy-by' + (late ? " late" : "") + '">' + (late ? "behind · " : "") + "by day " + it.by + "</span>" : "") + "</div>" +
      '<div class="rdy-desc">' + linkPaths(it.html) + "</div>" + autoLinks(it, st) + "</div></div>";
  }

  HUB.views.ready = {
    title: "Ready to interview",
    render: function () {
      var got = doneCount(), n = dayIndex(), exp = expectedNow(), late = behind();
      var h = '<div class="hero fade" style="padding:22px 24px"><h1 style="font-size:25px">Ready to interview — ' + got + " of " + ITEMS.length + "</h1>" +
        "<p>Thirteen items that cover what Swiss loops test: the screening call, technical depth, system design and the formats. " +
        "This isn't a gate for applying — applications start in week 1. It tells you when you're at full strength for final rounds, and what to do first when time runs short. " +
        "Items marked <b>auto</b> tick themselves from your practice marks and exam results; tick the others only when they're honestly true.</p>" +
        '<div class="doc-actions"><a class="btn primary" href="#/doc/' + DOC + '">Read the bar</a>' +
        '<a class="btn" href="' + headingHref("3.") + '">The critical path</a>' +
        '<a class="btn" href="' + headingHref("4.") + '">Interview mode</a>' +
        '<a class="btn" href="#/practice">Practice</a></div></div>';
      h += '<div class="prx-stats">' +
        '<div class="card"><div class="big">' + got + "<small>/" + ITEMS.length + '</small></div><div class="muted small">items met</div></div>' +
        '<div class="card"><div class="big">' + (n >= 1 && n <= 77 ? n : "–") + '<small>/77</small></div><div class="muted small">Bern Sprint day</div></div>' +
        '<div class="card"><div class="big">' + exp.length + '</div><div class="muted small">expected by today</div></div>' +
        '<div class="card"><div class="big' + (late.length ? " rdy-warn" : "") + '">' + late.length + '</div><div class="muted small">behind schedule' +
        (late.length ? ": " + late.map(function (it) { return it.id; }).join(", ") : "") + "</div></div></div>";
      var groups = [];
      ITEMS.forEach(function (it) { if (groups.indexOf(it.group) < 0) groups.push(it.group); });
      groups.forEach(function (g) {
        h += '<div class="sec-title">' + esc(g) + '</div><div class="card rdy-group">' +
          ITEMS.filter(function (it) { return it.group === g; }).map(card).join("") + "</div>";
      });
      h += '<p class="muted small" style="margin-top:12px">Checkpoints: <b>day 49</b> (about 8 of 13) and <b>day 70</b> (all 13). Manual ticks are part of Export/Import and are cleared by ↺ Reset progress.</p>';
      return h;
    }
  };

  /* ------------------------------------------------------------------ dashboard card */
  var baseDash = HUB.dashExtra;
  HUB.dashExtra = function () {
    var h = baseDash ? baseDash() : "", got = doneCount(), late = behind(), n = dayIndex(), next = null;
    ITEMS.forEach(function (it) { if (!status(it).done && it.by && it.by >= n && (!next || it.by < next.by)) next = it; });
    h += '<div class="sec-title">Ready to interview</div><div class="card rdy-dash">' +
      '<div class="prx-bar"><span class="lbl">Bar</span><span class="trk"><i style="width:' + Math.round(100 * got / ITEMS.length) + '%"></i></span><span class="num">' + got + "/" + ITEMS.length + "</span></div>" +
      (late.length ? ' <span class="prx-gate warn">behind: ' + late.map(function (it) { return it.id + " " + esc(it.title); }).join(" · ") + "</span>"
        : ' <span class="prx-gate ok">on schedule</span>') +
      (next ? '<div class="muted small" style="margin-top:6px">Next due: <b>' + next.id + " " + esc(next.title) + "</b> by day " + next.by + "</div>" : "") +
      '<div class="doc-actions" style="margin-top:10px"><a class="btn sm" href="#/ready">Open the bar</a></div></div>';
    return h;
  };

  /* ------------------------------------------------------------------ manual ticks */
  function refresh() {
    $$("[data-ready-row]").forEach(function (row) {
      var id = row.getAttribute("data-ready-row"), it = null;
      ITEMS.forEach(function (x) { if (x.id === id) it = x; });
      if (it) row.outerHTML = card(it);
    });
  }
  document.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest("[data-ready]"); if (!b) return;
    e.preventDefault(); e.stopPropagation();
    var id = b.getAttribute("data-ready");
    if (S.ready[id]) delete S.ready[id];
    else { S.ready[id] = HUB.today(); HUB.logActivity(1); HUB.toast(id + " met — " + doneCount() + "/" + ITEMS.length); }
    HUB.save(); HUB.renderNav();
    if ((HUB.parseHash().parts || [])[0] === "ready") HUB.route(); else refresh();
  });

  HUB.nav.push({ href: "#/ready", icon: "flag", label: "Ready bar", count: function () { return doneCount() + "/" + ITEMS.length; } });
  HUB.ready = { items: ITEMS, status: status, doneCount: doneCount, examBase: examBase, behind: behind };

  if (typeof module !== "undefined" && module.exports) module.exports = HUB.ready;
  if (document.readyState !== "loading" && document.getElementById("nav")) { HUB.renderNav(); HUB.route(); }
})(typeof window !== "undefined" ? window : globalThis);
