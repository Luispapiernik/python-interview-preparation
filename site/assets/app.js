/* ==========================================================================
   Senior Python Engineer — Interactive Study Hub
   Plain ES5-ish classic script so it runs from file:// with zero tooling.
   ========================================================================== */
(function () {
  "use strict";
  var C = window.CONTENT, DG = window.DIAGRAMS || [];
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]; }); };

  /* ------------------------------------------------------------------ store */
  var MEM = {};
  var LS = (function () {
    try { localStorage.setItem("__t", "1"); localStorage.removeItem("__t"); return localStorage; }
    catch (e) { return { getItem: function (k) { return MEM[k] || null; }, setItem: function (k, v) { MEM[k] = v; } }; }
  })();
  var KEY = "epam-study-hub-v1";
  var S = (function () {
    var d = { read: {}, cards: {}, exams: {}, days: {}, theme: "dark", open: {}, lastDoc: null, log: {}, missed: {}, notes: {}, quiz: {}, interview: {}, py: {}, practice: {}, ready: {}, sprintStart: null };
    try { var raw = JSON.parse(LS.getItem(KEY) || "{}"); for (var k in d) if (raw[k] !== undefined) d[k] = raw[k]; } catch (e) { }
    return d;
  })();
  var save = function () { try { LS.setItem(KEY, JSON.stringify(S)); } catch (e) { } };
  function today() { return new Date().toISOString().slice(0, 10); }
  function logActivity(n) { var t = today(); S.log[t] = (S.log[t] || 0) + (n || 1); save(); }

  /* ------------------------------------------------------------------ util */
  function fmt(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ","); }
  function pct(a, b) { return b ? Math.round(a / b * 100) : 0; }
  function toast(msg) {
    var t = $("#toast"); t.textContent = msg; t.classList.add("on");
    clearTimeout(t._h); t._h = setTimeout(function () { t.classList.remove("on"); }, 1900);
  }
  function docsOf(tid) { var t = trackById(tid); return t ? t.docs.map(function (i) { return C.docs[i]; }) : []; }
  function trackById(id) { for (var i = 0; i < C.tracks.length; i++) if (C.tracks[i].id === id) return C.tracks[i]; return null; }
  function allDocIds() { var a = []; C.tracks.forEach(function (t) { a = a.concat(t.docs); }); return a; }
  /* the finance curriculum is long and has its own goal: it gets its own counter, so the interview percentage stays honest */
  function isFinance(id) { var d = C.docs[id]; return !!d && String(d.track).indexOf("fin-") === 0; }
  function programIds() { return allDocIds().filter(function (i) { return !isFinance(i); }); }
  function financeIds() { return allDocIds().filter(isFinance); }
  function readOf(ids) { return ids.filter(function (i) { return S.read[i]; }).length; }
  function readCount() { return readOf(programIds()); }
  function docPathId(p) {
    p = String(p).replace(/^\.\//, "");
    for (var k in C.docs) if (C.docs[k].path === p) return k;
    var base = p.split("/").pop();
    for (var k2 in C.docs) if (C.docs[k2].path.split("/").pop() === base) return k2;
    return null;
  }

  /* ------------------------------------------------------------------ svg charts */
  function ring(v, max, size, label, color) {
    size = size || 108; var r = size / 2 - 7, c = 2 * Math.PI * r, p = max ? v / max : 0;
    return '<svg class="ring" width="' + size + '" height="' + size + '" viewBox="0 0 ' + size + ' ' + size + '">' +
      '<circle class="bgc" cx="' + size / 2 + '" cy="' + size / 2 + '" r="' + r + '"/>' +
      '<circle class="fgc" cx="' + size / 2 + '" cy="' + size / 2 + '" r="' + r + '" stroke="' + (color || 'var(--accent)') + '" stroke-dasharray="' + (c * p).toFixed(1) + ' ' + c.toFixed(1) + '"/>' +
      '<g transform="rotate(90 ' + size / 2 + ' ' + size / 2 + ')">' +
      '<text x="' + size / 2 + '" y="' + (size / 2 + 2) + '" text-anchor="middle" font-size="' + (size / 4.6) + '" font-weight="700" fill="var(--fg)">' + Math.round(p * 100) + '%</text>' +
      (label ? '<text x="' + size / 2 + '" y="' + (size / 2 + 18) + '" text-anchor="middle" font-size="9.5" fill="var(--fg-3)">' + esc(label) + '</text>' : '') +
      '</g></svg>';
  }

  function scoreBars(rows) {
    var w = 760, rowH = 30, h = rows.length * rowH + 34;
    var colors = { 1: "var(--bad)", 2: "var(--warn)", 3: "var(--accent)", 4: "var(--good)" };
    var s = '<svg viewBox="0 0 ' + w + ' ' + h + '" style="width:100%;height:auto">';
    [0, 1, 2, 3, 4].forEach(function (i) {
      var x = 258 + i * 108;
      s += '<line x1="' + x + '" y1="18" x2="' + x + '" y2="' + (h - 18) + '" stroke="var(--line)" stroke-dasharray="2 3"/>';
      s += '<text x="' + x + '" y="12" text-anchor="middle" font-size="10" fill="var(--fg-3)">' + i + '</text>';
    });
    rows.forEach(function (r, i) {
      var y = 22 + i * rowH;
      s += '<text x="0" y="' + (y + 15) + '" font-size="12" font-weight="600" fill="var(--fg)">' + esc(r.area) + '</text>';
      if (r.score) {
        s += '<rect x="258" y="' + (y + 4) + '" width="' + (r.score * 108) + '" height="16" rx="4" fill="' + colors[r.score] + '" opacity=".9"/>';
        s += '<text x="' + (258 + r.score * 108 + 8) + '" y="' + (y + 16) + '" font-size="11" font-weight="700" fill="' + colors[r.score] + '">' + r.raw + '</text>';
      } else {
        s += '<rect x="258" y="' + (y + 4) + '" width="' + (4 * 108) + '" height="16" rx="4" fill="var(--bg-3)" opacity=".55"/>';
        s += '<text x="266" y="' + (y + 16) + '" font-size="10.5" fill="var(--fg-3)">' + esc(r.raw) + ' — never tested</text>';
      }
      if (r.pri) s += '<text x="' + (w - 4) + '" y="' + (y + 16) + '" text-anchor="end" font-size="10.5" font-weight="700" fill="var(--fg-3)">' + esc(r.pri) + '</text>';
    });
    return s + "</svg>";
  }

  function radar(rows) {
    var pts = rows.filter(function (r) { return r.score; });
    var cx = 210, cy = 205, R = 148, n = pts.length, s = '<svg viewBox="0 0 420 400" style="width:100%;max-width:420px;height:auto">';
    function P(i, v) {
      var a = -Math.PI / 2 + i * 2 * Math.PI / n, rr = R * (v / 4);
      return [cx + rr * Math.cos(a), cy + rr * Math.sin(a)];
    }
    [1, 2, 3, 4].forEach(function (lv) {
      var d = [];
      for (var i = 0; i < n; i++) { var p = P(i, lv); d.push(p[0].toFixed(1) + "," + p[1].toFixed(1)); }
      s += '<polygon points="' + d.join(" ") + '" fill="none" stroke="var(--line)" stroke-width="1"/>';
    });
    var cur = [], tgt = [];
    for (var i = 0; i < n; i++) {
      var p = P(i, pts[i].score); cur.push(p[0].toFixed(1) + "," + p[1].toFixed(1));
      var q = P(i, 4); tgt.push(q[0].toFixed(1) + "," + q[1].toFixed(1));
      var lp = P(i, 4.62);
      var an = lp[0] < cx - 12 ? "end" : (lp[0] > cx + 12 ? "start" : "middle");
      s += '<text x="' + lp[0].toFixed(0) + '" y="' + (lp[1] + 3).toFixed(0) + '" text-anchor="' + an + '" font-size="9.6" fill="var(--fg-3)">' + esc(pts[i].area.replace(" Implementation", "").replace("Software Dev ", "")) + '</text>';
      s += '<line x1="' + cx + '" y1="' + cy + '" x2="' + q[0].toFixed(1) + '" y2="' + q[1].toFixed(1) + '" stroke="var(--line)"/>';
    }
    s += '<polygon points="' + cur.join(" ") + '" fill="color-mix(in srgb,var(--accent) 26%,transparent)" stroke="var(--accent)" stroke-width="2"/>';
    for (var j = 0; j < n; j++) { var pp = P(j, pts[j].score); s += '<circle cx="' + pp[0].toFixed(1) + '" cy="' + pp[1].toFixed(1) + '" r="3.4" fill="var(--accent)"/>'; }
    s += '<polygon points="' + tgt.join(" ") + '" fill="none" stroke="var(--good)" stroke-width="1.4" stroke-dasharray="5 4"/>';
    s += '<text x="210" y="392" text-anchor="middle" font-size="10.5" fill="var(--fg-3)">solid = interview scorecard · dashed = 4/4 target</text>';
    return s + "</svg>";
  }

  function heat(logObj) {
    var days = 84, cell = 13, cols = Math.ceil(days / 7);
    var s = '<svg viewBox="0 0 ' + (cols * cell + 4) + ' ' + (7 * cell + 4) + '" style="width:100%;max-width:100%;height:auto">';
    var t = new Date(); t.setHours(12, 0, 0, 0);
    for (var i = days - 1; i >= 0; i--) {
      var d = new Date(t.getTime() - i * 864e5), k = d.toISOString().slice(0, 10);
      var idx = days - 1 - i, col = Math.floor(idx / 7), row = idx % 7;
      var v = logObj[k] || 0, o = v ? Math.min(1, 0.25 + v / 16) : 0;
      s += '<rect x="' + (col * cell + 2) + '" y="' + (row * cell + 2) + '" width="' + (cell - 3) + '" height="' + (cell - 3) + '" rx="2.5" fill="' + (v ? 'var(--good)' : 'var(--bg-3)') + '" opacity="' + (v ? o : 1) + '"><title>' + k + ' — ' + v + ' actions</title></rect>';
    }
    return s + "</svg>";
  }

  /* ------------------------------------------------------------------ search */
  /* Documents and the search text live in their own files (assets/docs/<id>.js, assets/search.js) and are
     loaded with script tags, so this also works when index.html is opened from disk. */
  var IDX = [], waiting = {}, searchState = "";
  function loadScript(src, fail) {
    var el = document.createElement("script"); el.src = src; el.async = true;
    el.onerror = function () { el.remove(); fail(); };
    document.head.appendChild(el);
  }
  window.DOC_LOADED = function (x) {
    var d = C.docs[x.id]; if (d) { d.html = x.html; d.sections = x.sections; }
    (waiting[x.id] || []).forEach(function (fn) { fn(true); }); delete waiting[x.id];
  };
  function loadDoc(id, cb) {
    if (!C.docs[id] || C.docs[id].html !== undefined) return cb(true);
    if (waiting[id]) { waiting[id].push(cb); return; }
    waiting[id] = [cb];
    loadScript("assets/docs/" + id + ".js", function () { var w = waiting[id] || []; delete waiting[id]; w.forEach(function (fn) { fn(false); }); });
  }
  window.SEARCH_LOADED = function (all) {
    for (var id in all) {
      var d = C.docs[id]; if (!d) continue;
      all[id].forEach(function (s) {
        IDX.push({ doc: id, t: d.title, h: s.t, a: s.a, x: s.x, track: d.track, low: (d.title + " " + s.t + " " + s.x).toLowerCase() });
      });
    }
    searchState = "ready"; if ($("#pal") && $("#pal").classList.contains("on")) runPal();
  };
  function loadSearch() {
    if (searchState === "loading" || searchState === "ready") return;
    searchState = "loading";
    loadScript("assets/search.js", function () { searchState = "failed"; runPal(); });
  }
  function search(q, limit) {
    q = q.trim().toLowerCase(); if (q.length < 2) return [];
    var terms = q.split(/\s+/), out = [];
    for (var i = 0; i < IDX.length; i++) {
      var e = IDX[i], sc = 0, ok = true;
      for (var t = 0; t < terms.length; t++) {
        var tm = terms[t];
        if (e.low.indexOf(tm) < 0) { ok = false; break; }
        if (e.t.toLowerCase().indexOf(tm) >= 0) sc += 9;
        if ((e.h || "").toLowerCase().indexOf(tm) >= 0) sc += 6;
        var c = e.x.toLowerCase().split(tm).length - 1; sc += Math.min(c, 8);
      }
      if (ok) out.push({ e: e, sc: sc });
    }
    out.sort(function (a, b) { return b.sc - a.sc; });
    return out.slice(0, limit || 40);
  }
  function snippet(text, q) {
    var terms = q.trim().toLowerCase().split(/\s+/), low = text.toLowerCase(), at = -1;
    for (var i = 0; i < terms.length && at < 0; i++) at = low.indexOf(terms[i]);
    if (at < 0) at = 0;
    var s = Math.max(0, at - 70), frag = text.slice(s, s + 210);
    frag = esc(frag);
    terms.forEach(function (t) {
      if (t.length < 2) return;
      frag = frag.replace(new RegExp("(" + t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + ")", "gi"), "<mark>$1</mark>");
    });
    return (s > 0 ? "…" : "") + frag + "…";
  }

  /* ------------------------------------------------------------------ palette */
  var palSel = 0, palRes = [];
  function openPal(pref) {
    var o = $("#pal"); o.classList.add("on"); loadSearch();
    var inp = $("#palq"); inp.value = pref || ""; inp.focus(); inp.select(); runPal();
  }
  function closePal() { $("#pal").classList.remove("on"); }
  function runPal() {
    var q = $("#palq").value, box = $("#palres");
    if (searchState !== "ready") {
      palRes = [];
      box.innerHTML = '<div style="padding:22px;color:var(--fg-3);font-size:13px">' + (searchState === "failed" ? "The search index could not be loaded. Check your connection and open the search again." : "Loading the search index…") + "</div>";
      return;
    }
    if (q.trim().length < 2) {
      palRes = [];
      box.innerHTML = '<div style="padding:22px;color:var(--fg-3);font-size:13px">Type at least 2 characters — searches every heading of all ' +
        C.meta.docs + ' documents (' + fmt(C.meta.words) + ' words), including code blocks.</div>' +
        '<div style="padding:0 12px 14px"><div style="font-size:10.5px;text-transform:uppercase;letter-spacing:.08em;color:var(--fg-3);font-weight:700;margin-bottom:6px">Try</div>' +
        ["ACID", "MVCC", "GIL", "EXPLAIN ANALYZE", "aggregate", "idempotency", "QoS", "Terraform state", "MRO"].map(function (t) {
          return '<button class="fbtn" data-suggest="' + t + '" style="margin:0 5px 5px 0">' + t + '</button>';
        }).join("") + "</div>";
      return;
    }
    palRes = search(q, 40); palSel = 0;
    if (!palRes.length) { box.innerHTML = '<div style="padding:22px;color:var(--fg-3);font-size:13px">No match for <b>' + esc(q) + '</b>.</div>'; return; }
    box.innerHTML = palRes.map(function (r, i) {
      var e = r.e, tr = trackById(e.track) || {};
      return '<button class="pal-item' + (i === 0 ? " sel" : "") + '" data-go="#/doc/' + e.doc + (e.a ? "#" + e.a : "") + '" data-i="' + i + '">' +
        '<div class="t"><span style="width:7px;height:7px;border-radius:2px;background:' + (tr.color || 'var(--fg-3)') + ';display:inline-block"></span>' +
        esc(e.h || e.t) + '</div>' +
        '<div class="c">' + snippet(e.x, q) + "</div>" +
        '<div class="p">' + esc(e.t) + (e.h ? "  ·  " + esc(tr.title || "") : "") + "</div></button>";
    }).join("");
  }
  function palMove(d) {
    var items = $$("#palres .pal-item"); if (!items.length) return;
    items[palSel] && items[palSel].classList.remove("sel");
    palSel = (palSel + d + items.length) % items.length;
    items[palSel].classList.add("sel"); items[palSel].scrollIntoView({ block: "nearest" });
  }

  /* ------------------------------------------------------------------ sidebar */
  function icon(n) {
    var p = {
      compass: '<circle cx="12" cy="12" r="9"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/>',
      flag: '<path d="M5 21V4"/><path d="M5 4h12l-2.5 4L17 12H5"/>',
      database: '<ellipse cx="12" cy="6" rx="8" ry="3"/><path d="M4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6"/><path d="M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>',
      python: '<path d="M12 3c-3 0-5 1-5 3v3h5v1H6c-2 0-3 2-3 5s1 5 3 5h2v-3c0-2 1-3 3-3h4c2 0 3-1 3-3V6c0-2-2-3-6-3z"/>',
      microscope: '<path d="M6 18h12M9 18V9m6 9V9M8 9h8M12 3v3"/>',
      server: '<rect x="3" y="4" width="18" height="7" rx="2"/><rect x="3" y="13" width="18" height="7" rx="2"/><path d="M7 7.5h.01M7 16.5h.01"/>',
      layers: '<path d="M12 3l9 5-9 5-9-5 9-5z"/><path d="M3 13l9 5 9-5"/>',
      hexagon: '<path d="M12 2l8.5 5v10L12 22l-8.5-5V7z"/>',
      plug: '<path d="M9 3v6M15 3v6M6 9h12v3a6 6 0 01-12 0z"/><path d="M12 18v3"/>',
      folder: '<path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2z"/>',
      clipboard: '<rect x="6" y="4" width="12" height="17" rx="2"/><path d="M9 4V3h6v1"/><path d="M9 10h6M9 14h4"/>',
      code: '<path d="M8 8l-4 4 4 4M16 8l4 4-4 4"/>',
      cards: '<rect x="3" y="6" width="13" height="14" rx="2"/><path d="M8 3h11a2 2 0 012 2v11"/>',
      repeat: '<path d="M17 2l4 4-4 4"/><path d="M3 11v-1a4 4 0 014-4h14"/><path d="M7 22l-4-4 4-4"/><path d="M21 13v1a4 4 0 01-4 4H3"/>',
      book: '<path d="M4 19.5A2.5 2.5 0 016.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 014 19.5v-15A2.5 2.5 0 016.5 2z"/>',
      bookmark: '<path d="M19 21l-7-5-7 5V5a2 2 0 012-2h10a2 2 0 012 2z"/>',
      chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
      cal: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
      shape: '<circle cx="8" cy="8" r="4"/><rect x="13" y="12" width="8" height="8" rx="2"/>',
      sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M19 5l-1.5 1.5M6.5 17.5L5 19"/>',
      moon: '<path d="M20 14A8 8 0 019 3a8 8 0 108 11z"/>',
      menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
      search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
      mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0014 0M12 18v3"/>',
      flask: '<path d="M9 3h6M10 3v6L4.5 18.5A2 2 0 006.2 21h11.6a2 2 0 001.7-2.5L14 9V3"/><path d="M7 15h10"/>',
      play: '<path d="M7 4l13 8-13 8z"/>',
      target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>'
    }[n] || "";
    return '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' + p + "</svg>";
  }

  function renderNav() {
    var h = "";
    h += '<div class="nav-sec">';
    var items = [["#/", "compass", "Dashboard", ""], ["#/plan", "cal", "Study plan", C.calendar.reduce(function (a, w) { return a + w.days.length; }, 0) + " d"],
    ["#/review", "repeat", "Review queue", queueCount() || ""]];
    HUB.nav.forEach(function (n) { items.push([n.href, n.icon, n.label, typeof n.count === "function" ? n.count() : (n.count || "")]); });
    items.concat([["#/cards", "cards", "Flashcards", fmt(C.cards.length)], ["#/exams", "clipboard", "Exams", C.exams.length],
    ["#/diagrams", "shape", "Diagrams", DG.length], ["#/code", "code", "Source code", C.code.length],
    ["#/progress", "chart", "Progress", pct(readCount(), programIds().length) + "%"]]).forEach(function (i) {
      h += '<a class="nav-item" href="' + i[0] + '" data-nav="' + i[0] + '">' + icon(i[1]) + "<span>" + i[2] + '</span><span class="cnt">' + i[3] + "</span></a>";
    });
    h += "</div>";
    h += '<div class="nav-label">Study material</div>';
    C.tracks.forEach(function (t) {
      if (t.code) return;
      var done = t.docs.filter(function (d) { return S.read[d]; }).length;
      h += '<div class="trk' + (S.open[t.id] ? " open" : "") + '" data-trk="' + t.id + '">' +
        '<button class="trk-head" data-toggle="' + t.id + '"><span class="trk-dot" style="background:' + t.color + '"></span><span>' + esc(t.title) + '</span>' +
        '<span class="cnt">' + done + "/" + t.docs.length + '</span><span class="trk-chev">▶</span></button><div class="trk-body">';
      var here = parseHash().parts, group = "";
      t.docs.forEach(function (id) {
        var d = C.docs[id];
        if ((d.group || "") !== group) {
          if (group) h += "</details>";
          group = d.group || "";
          if (group) {
            var mine = t.docs.filter(function (x) { return C.docs[x].group === group; });
            h += '<details class="trk-group"' + (here[0] === "doc" && mine.indexOf(here[1]) >= 0 ? " open" : "") + "><summary><span>" + esc(group) + '</span><span class="cnt">' +
              mine.filter(function (x) { return S.read[x]; }).length + "/" + mine.length + "</span></summary>";
          }
        }
        h += '<a class="trk-doc' + (S.read[id] ? " done" : "") + '" href="#/doc/' + id + '" data-doc="' + id + '"><span class="tick">✓</span><span>' + esc(d.title.replace(/^Day \d+ — /, "")) + "</span></a>";
      });
      if (group) h += "</details>";
      h += "</div></div>";
    });
    $("#nav").innerHTML = h;
    syncNavActive();
  }
  function syncNavActive() {
    var hash = location.hash || "#/";
    $$("#nav .nav-item").forEach(function (a) { a.classList.toggle("active", a.getAttribute("data-nav") === hash.split("#")[1] ? true : (a.getAttribute("href") === hash)); });
    $$("#nav .trk-doc").forEach(function (a) {
      var on = hash.indexOf("#/doc/" + a.getAttribute("data-doc")) === 0;
      a.classList.toggle("active", on);
      if (on) { var grp = a.closest(".trk-group"); if (grp) grp.open = true; var trk = a.closest(".trk"); if (trk && !trk.classList.contains("open")) { trk.classList.add("open"); S.open[trk.getAttribute("data-trk")] = 1; save(); } }
    });
  }

  /* ------------------------------------------------------------------ views */
  var V = {};
  /* hook API for assets/extras.js (simulators, quizzes, interview simulator, Python runner) */
  var HUB = window.HUB = {
    C: C, S: S, V: V, DG: DG, save: save, esc: esc, $: $, $$: $$, toast: toast, logActivity: logActivity, today: today,
    fmt: fmt, pct: pct, trackById: trackById, docPathId: docPathId, cardState: cardState, icon: icon,
    renderNav: function () { renderNav(); }, route: function () { route(); }, parseHash: function () { return parseHash(); },
    views: {}, nav: [], afterDoc: [], afterRoute: [],
    heroExtra: function () { return ""; }, dashExtra: function () { return ""; }
  };

  V.dashboard = function () {
    var totalDocs = programIds().length, rd = readCount(), finAll = financeIds(), finRead = readOf(finAll);
    var due = queueCount();
    var examsDone = Object.keys(S.exams).filter(function (k) { return S.exams[k] && S.exams[k].done; }).length;
    var last = S.lastDoc && C.docs[S.lastDoc];
    var next = allDocIds().filter(function (i) { return !S.read[i]; })[0];

    var h = '<div class="hero fade"><h1>Senior Python Engineer — Study Hub</h1>' +
      '<p>Every artefact of the program in one place: <b>' + C.meta.docs + ' documents</b>, ' + fmt(C.meta.words) + ' words, ' +
      C.exams.length + ' checkpoint exams (' + C.exams.reduce(function (a, e) { return a + e.questionCount; }, 0) + ' questions), ' +
      fmt(C.cards.length) + ' flashcards, ' + DG.length + ' concept diagrams and the full hexagonal refactoring codebase.</p>' +
      HUB.heroExtra() +
      '<div class="doc-actions">' +
      (last ? '<a class="btn primary" href="#/doc/' + last.id + '">Resume: ' + esc(last.title.slice(0, 42)) + '</a>' : '<a class="btn primary" href="#/doc/' + allDocIds()[0] + '">Start the program</a>') +
      (next ? '<a class="btn" href="#/doc/' + next + '">Next unread →</a>' : "") +
      '<button class="btn" data-act="pal">Search everything <kbd>⌘K</kbd></button>' +
      (due ? '<a class="btn" href="#/review">Review queue: ' + due + " due</a>" : '<a class="btn" href="#/cards">Study flashcards</a>') + "</div></div>";

    h += '<div class="grid g4" style="margin-bottom:8px">' +
      stat(rd + "/" + totalDocs, "Interview documents read", pct(rd, totalDocs) + "% · finance " + finRead + "/" + finAll.length) +
      stat(fmt(C.meta.words), "Words of prep", "≈ " + Math.round(C.meta.words / 190 / 60) + " h of reading") +
      stat(examsDone + "/" + C.exams.length, "Exams completed", examBanner()) +
      stat(fmt(cardsLearned()) + "/" + fmt(C.cards.length), "Cards learned", due + " items in the review queue") +
      "</div>";

    h += HUB.dashExtra();
    h += '<div class="sec-title">Where you started — the July 2026 interview scorecard</div>';
    h += '<div class="grid" style="grid-template-columns:minmax(0,1.35fr) minmax(0,1fr)">' +
      '<div class="card"><h3 style="margin-bottom:14px">Interview scorecard, decoded</h3>' + scoreBars(C.scorecard) +
      '<p style="margin-top:12px">Bars are the interviewer\'s 4-block rubric. Greyed rows were never tested — the plan treats them as likely next-round material.</p></div>' +
      '<div class="card"><h3 style="margin-bottom:6px">Gap shape</h3><p style="margin-bottom:6px">Where the month has to move you.</p>' + radar(C.scorecard) + "</div></div>";

    h += '<div class="sec-title">Priority map — what each gap costs</div><div class="grid g2">';
    C.scorecard.filter(function (r) { return r.pri; }).sort(function (a, b) { return a.pri.localeCompare(b.pri); }).slice(0, 8).forEach(function (r) {
      var col = r.score === 1 ? "var(--bad)" : r.score === 2 ? "var(--warn)" : r.score === 3 ? "var(--accent)" : "var(--fg-3)";
      h += '<div class="card" style="border-left:3px solid ' + col + '"><h3>' + esc(r.area) + ' <span class="tag" style="margin-left:6px">' + esc(r.raw) + '</span> <span class="tag" style="background:' + col + ';color:#fff">' + esc(r.pri) + '</span></h3><p>' + esc(r.evidence) + "</p></div>";
    });
    h += "</div>";

    h += '<div class="sec-title">Progress by track</div><div class="grid g2">';
    C.tracks.forEach(function (t) {
      if (t.code) return;
      var d = t.docs.filter(function (x) { return S.read[x]; }).length;
      h += '<a class="card" href="#/track/' + t.id + '"><h3><span class="trk-dot" style="background:' + t.color + ';display:inline-block;margin-right:8px"></span>' + esc(t.title) + "</h3><p>" + esc(t.subtitle) + "</p>" +
        '<div class="bar" style="margin-top:12px"><i style="width:' + pct(d, t.docs.length) + "%;background:" + t.color + '"></i></div>' +
        '<div class="foot"><span>' + d + "/" + t.docs.length + " read</span><span>" + fmt(t.words) + " words</span><span>≈" + Math.round(t.words / 190) + " min</span></div></a>";
    });
    h += "</div>";

    h += '<div class="sec-title">The seven answers with your name on them</div>';
    h += '<div class="card"><p style="margin-bottom:12px">Target on the final mock is ≥ 85% with <b>zero</b> misses on these:</p><div class="grid g3">';
    [["ACID + isolation", "isolation"], ["CAP / PACELC", "cap"], ["EXPLAIN ANALYZE", "explain"], ["GIL & threading", "gil"],
    ["Pub/Sub", "pubsub"], ["Aggregates", "aggregate"], ["Ports vs adapters", "hexagonal"]].forEach(function (x) {
      h += '<a class="card" href="#/diagrams#' + x[1] + '" style="padding:11px 13px"><h3 style="font-size:13.4px;margin:0">' + x[0] + "</h3></a>";
    });
    h += "</div></div>";

    if (C.images.length) {
      h += '<div class="sec-title">The feedback that started this</div><div class="grid g2">';
      C.images.forEach(function (im) {
        h += '<div class="card" style="padding:8px"><img src="' + im.src + '" alt="EPAM interview feedback" style="width:100%;border-radius:8px;cursor:zoom-in" data-zoom="' + im.src + '"/></div>';
      });
      h += "</div>";
    }
    h += '<div class="sec-title">Activity</div><div class="card">' + heat(S.log) + '<p style="margin-top:10px">Last 12 weeks. A square fills when you read a file, grade an exam answer or review a card.</p></div>';
    return h;
  };
  function stat(v, k, d) { return '<div class="stat"><div class="v">' + v + '</div><div class="k">' + k + '</div>' + (d ? '<div class="d">' + d + "</div>" : "") + "</div>"; }
  function examBanner() {
    var ks = Object.keys(S.exams).filter(function (k) { return S.exams[k] && S.exams[k].done; });
    if (!ks.length) return "none graded yet";
    var tot = 0, mx = 0;
    ks.forEach(function (k) { tot += S.exams[k].got; mx += S.exams[k].max; });
    return "avg " + pct(tot, mx) + "% across graded";
  }

  /* ---------------------------------------------------------------- track */
  V.track = function (id) {
    var t = trackById(id); if (!t) return "<div class='empty'>Unknown track</div>";
    if (t.code) return V.code();
    var done = t.docs.filter(function (d) { return S.read[d]; }).length;
    var h = '<div class="hero fade" style="padding:22px 24px"><h1 style="font-size:25px">' + esc(t.title) + "</h1><p>" + esc(t.subtitle) + "</p>" +
      '<div class="bar" style="margin-top:16px;max-width:420px"><i style="width:' + pct(done, t.docs.length) + "%;background:" + t.color + '"></i></div>' +
      '<div style="margin-top:8px;font-size:12.5px;color:var(--fg-3)">' + done + " of " + t.docs.length + " read · " + fmt(t.words) + " words · ≈" + Math.round(t.words / 190) + " min</div></div>";
    h += '<div class="grid g2">';
    var group = "", perDoc = {};
    C.cards.forEach(function (c) { perDoc[c.doc] = (perDoc[c.doc] || 0) + 1; });
    t.docs.forEach(function (id2, i) {
      var d = C.docs[id2], cards = perDoc[id2] || 0;
      if (d.group && d.group !== group) { group = d.group; h += '</div><div class="sec-title" style="margin-top:24px">' + esc(group) + '</div><div class="grid g2">'; }
      h += '<a class="card" href="#/doc/' + id2 + '"' + (S.read[id2] ? ' style="border-left:3px solid var(--good)"' : "") + ">" +
        '<h3>' + (S.read[id2] ? '<span style="color:var(--good)">✓ </span>' : "") + esc(d.title) + "</h3><p>" + esc(d.subtitle) + "</p>" +
        '<div class="foot"><span class="tag">' + d.minutes + " min</span><span>" + fmt(d.words) + " words</span>" +
        (d.codeBlocks ? "<span>" + d.codeBlocks + " code blocks</span>" : "") + (cards ? "<span>" + cards + " cards</span>" : "") + "</div></a>";
    });
    return h + "</div>";
  };

  /* ---------------------------------------------------------------- doc */
  V.doc = function (id) {
    var d = C.docs[id]; if (!d) return "<div class='empty'>Not found</div>";
    S.lastDoc = id; save();
    var t = trackById(d.track) || {}, ids = t.docs || [], i = ids.indexOf(id);
    var prev = i > 0 ? C.docs[ids[i - 1]] : null, next = i >= 0 && i < ids.length - 1 ? C.docs[ids[i + 1]] : null;
    var cards = C.cards.filter(function (c) { return c.doc === id; });
    var dgs = DG.filter(function (g) { return g.track === d.track; });

    var h = '<div class="reader fade"><div><div class="doc-head">' +
      '<div class="meta"><span class="tag" style="background:' + (t.color || "var(--bg-3)") + ';color:#fff">' + esc(t.title || "") + '</span>' +
      '<span class="pill">' + d.minutes + ' min read</span><span class="pill">' + fmt(d.words) + ' words</span>' +
      (d.codeBlocks ? '<span class="pill">' + d.codeBlocks + " code blocks</span>" : "") +
      '<span class="pill" style="font-family:var(--mono);font-size:10.5px">' + esc(d.path) + "</span></div>" +
      "<h1 style='font-size:29px;margin:0;letter-spacing:-.025em'>" + esc(d.title) + "</h1>" +
      '<p class="sub">' + esc(d.subtitle) + "</p>" +
      '<div class="doc-actions">' +
      '<button class="btn ' + (S.read[id] ? "done" : "primary") + '" data-act="read" data-id="' + id + '">' + (S.read[id] ? "✓ Marked as read" : "Mark as read") + "</button>" +
      (cards.length ? '<a class="btn" href="#/cards?doc=' + id + '">Drill ' + cards.length + " cards from this file</a>" : "") +
      (dgs.length ? '<a class="btn" href="#/diagrams#' + dgs[0].id + '">Related diagrams</a>' : "") +
      '<button class="btn" data-act="top">Top ↑</button></div></div>' +
      '<details class="card" style="margin:0 0 18px;padding:10px 14px"' + (S.notes[id] ? " open" : "") + '>' +
      '<summary style="cursor:pointer;font-size:12.8px;font-weight:600">📝 My notes on this file' +
      (S.notes[id] ? ' <span style="color:var(--fg-3);font-weight:400">(' + S.notes[id].split(/\s+/).filter(Boolean).length + ' words)</span>' : "") +
      ' <span id="notesaved" style="color:var(--fg-3);font-weight:400;font-size:11px"></span></summary>' +
      '<textarea id="docnotes" data-notedoc="' + id + '" placeholder="Write the things YOU keep forgetting about this topic — saved locally, listed on the Progress page, included in the export." ' +
      'style="width:100%;min-height:' + (S.notes[id] ? 110 : 60) + 'px;margin-top:10px;background:var(--bg-2);color:var(--fg);border:1px solid var(--line);border-radius:8px;padding:10px;font:inherit;font-size:13px;line-height:1.55;resize:vertical">' +
      esc(S.notes[id] || "") + "</textarea></details>" +
      '<div class="prose" id="prose">' + d.html + "</div>";

    h += '<div class="pager">' +
      (prev ? '<a href="#/doc/' + prev.id + '"><small>← Previous</small><b>' + esc(prev.title) + "</b></a>" : "<span></span>") +
      (next ? '<a class="nx" href="#/doc/' + next.id + '"><small>Next →</small><b>' + esc(next.title) + "</b></a>" : "<span></span>") + "</div></div>";

    h += '<aside class="toc"><div class="toc-t">On this page</div><div id="toclist">' +
      d.headings.map(function (x) { return '<a href="#/doc/' + id + "#" + x.id + '" class="lv' + x.level + '" data-h="' + x.id + '">' + esc(x.text) + "</a>"; }).join("") +
      "</div></aside></div>";
    return h;
  };

  /* ---------------------------------------------------------------- plan */
  function isExam(id) { for (var i = 0; i < C.exams.length; i++) if (C.exams[i].id === id) return true; return false; }
  function linkFor(id) { return (isExam(id) ? "#/exam/" : "#/doc/") + id; }
  V.plan = function () {
    var h = '<div class="hero fade" style="padding:22px 24px"><h1 style="font-size:25px">The study plan</h1>' +
      '<p>4 h focused study + 1 h active recall per day. Every session ends with you explaining the topic out loud, in English, without notes. Click a day to open its material; click the circle to mark it done.</p></div>';
    var totalDays = 0, doneDays = 0;
    C.calendar.forEach(function (w) { w.days.forEach(function (d) { totalDays++; if (S.days[w.title + "|" + d.day]) doneDays++; }); });
    var mainDays = 0, toolDays = 0;
    C.calendar.forEach(function (w) { if (w.track === "main") mainDays += w.days.length; if (w.track === "tooling") toolDays += w.days.length; });
    h += '<div class="card" style="display:flex;gap:20px;align-items:center;margin-bottom:20px">' + ring(doneDays, totalDays, 84, "days") +
      '<div><h3 style="margin:0 0 4px">' + doneDays + " of " + totalDays + ' days complete</h3><p>Main program: ' + mainDays + ' days. Tooling module: ' + toolDays + ' days. Project track runs in parallel in the evenings.</p></div></div>';
    C.calendar.forEach(function (w) {
      h += '<div class="cal-week"><div class="sec-title" style="margin-top:24px">' + esc(w.title) + "</div><div class='cal-grid'>";
      w.days.forEach(function (d) {
        var key = w.title + "|" + d.day, done = !!S.days[key];
        var target = null;
        for (var i = 0; i < d.files.length && !target; i++) target = docPathId(d.files[i]);
        h += '<div class="day' + (done ? " done" : "") + '">' +
          '<div class="n"><span>' + (typeof d.day === "number" ? "Day " + d.day : d.day) + "</span>" +
          '<button class="sbtn" data-day="' + esc(key) + '" style="padding:1px 8px;font-size:10.5px">' + (done ? "done" : "mark") + "</button></div>" +
          '<div class="tp">' + esc(d.topic) + "</div>" +
          (target ? '<a href="' + linkFor(target) + '" style="font-size:11.5px;display:inline-block;margin-top:7px">' + (isExam(target) ? "take the exam →" : "open material →") + "</a>" : (d.pairs ? '<div style="font-size:11px;color:var(--fg-3);margin-top:6px">' + esc(d.pairs) + "</div>" : "")) +
          (d.files.length > 1 ? d.files.slice(1).map(function (f) { var t2 = docPathId(f); return t2 ? ' <a href="' + linkFor(t2) + '" style="font-size:11.5px">+ ' + esc(f.split("/").pop().replace(".md", "")) + "</a>" : ""; }).join("") : "") +
          "</div>";
      });
      h += "</div></div>";
    });
    return h;
  };

  /* ---------------------------------------------------------------- exams */
  V.exams = function () {
    var h = '<div class="hero fade" style="padding:22px 24px"><h1 style="font-size:25px">Checkpoint exams</h1>' +
      '<p>Grade honestly — the rule from the program: below 60% redo the week, 60–80% advance but re-drill, above 80% advance clean. Week 5 carries a higher bar at 85% because it defends claims already on your CV.</p></div><div class="grid g2">';
    C.exams.forEach(function (e) {
      var st = S.exams[e.id];
      h += '<a class="card" href="#/exam/' + e.id + '"><h3>' + esc(e.title) + "</h3>" +
        "<p>" + e.sections.filter(function (s) { return s.questions.length; }).length + " sections · " + e.questionCount + " questions · " + e.points + " points" + (e.bonusPoints ? " + " + e.bonusPoints + " bonus" : "") + (e.hasKey ? " · full answer key" : "") + "</p>" +
        (st && st.done ? '<div class="bar" style="margin-top:12px"><i style="width:' + pct(st.got, st.max) + "%;background:" + (pct(st.got, st.max) >= 80 ? "var(--good)" : pct(st.got, st.max) >= 60 ? "var(--warn)" : "var(--bad)") + '"></i></div><div class="foot"><span>last score <b>' + st.got + "/" + st.max + " = " + pct(st.got, st.max) + "%</b></span><span>" + esc(st.ts || "") + "</span></div>"
          : '<div class="foot"><span class="tag">not graded</span></div>') + "</a>";
    });
    h += "</div>";
    var mock = C.docs["final-mock-interview"];
    if (mock) h += '<div class="sec-title">Final mock</div><a class="card" href="#/doc/' + mock.id + '"><h3>' + esc(mock.title) + "</h3><p>" + esc(mock.subtitle) + "</p></a>";
    return h;
  };

  V.exam = function (id) {
    var e = null; C.exams.forEach(function (x) { if (x.id === id) e = x; });
    if (!e) return "<div class='empty'>Exam not found</div>";
    var st = S.exams[e.id] || (S.exams[e.id] = { scores: {}, done: false, got: 0, max: e.points });
    var h = '<div class="fade"><div class="exam-hud" id="hud"></div>';
    h += '<div class="prose wide" style="margin-bottom:22px">' + e.head + "</div>";
    e.sections.forEach(function (s) {
      h += '<div class="sec-title">' + esc(s.title) + "</div>";
      if (s.intro) h += '<div class="prose wide" style="margin-bottom:14px">' + s.intro + "</div>";
      s.questions.forEach(function (q) {
        var cur = st.scores[q.code];
        h += '<div class="exam-q" id="q-' + q.code + '"><div class="qh"><span class="qcode">' + q.code + '</span><span class="tag">' + q.points + " pts</span>" +
          '<div style="flex:1"></div>' + (q.answer ? '<button class="btn sm" data-ans="' + q.code + '">Show model answer</button>' : '<span class="tag" style="opacity:.6">self-graded</span>') + "</div>" +
          '<div class="qbody prose">' + q.html + "</div>" +
          (q.answer ? '<div class="qans prose" id="a-' + q.code + '"><div style="font-size:11px;text-transform:uppercase;letter-spacing:.08em;color:var(--fg-3);font-weight:700;margin-bottom:8px">Answer key — ' + esc(q.answerTitle) + "</div>" + q.answer + "</div>" : "") +
          '<div class="score-row"><span class="hud-lab" style="margin-right:6px">Self-score</span>' +
          [0, Math.round(q.points / 2), q.points].filter(function (v, i, a) { return a.indexOf(v) === i; }).map(function (v) {
            return '<button class="sbtn' + (cur === v ? " on " + (v === 0 ? "zero" : v === q.points ? "" : "half") : "") + '" data-score="' + q.code + '" data-v="' + v + '" data-max="' + q.points + '">' + v + " pts</button>";
          }).join("") + "</div></div>";
      });
    });
    h += '<div class="card" style="margin-top:24px"><h3>Finish and grade</h3><p>Scoring bands from the program: &lt;60% redo the week · 60–80% advance and re-drill · &gt;80% advance clean.</p>' +
      '<div class="doc-actions"><button class="btn primary" data-act="grade" data-id="' + e.id + '">Save result</button>' +
      '<button class="btn" data-act="resetexam" data-id="' + e.id + '">Reset answers</button>' +
      '<a class="btn" href="#/doc/' + e.docId + '">Read as a document</a></div><div id="result"></div></div></div>';
    return h;
  };
  function examHud(e) {
    var st = S.exams[e.id], got = 0, ans = 0, bon = 0;
    e.sections.forEach(function (s) {
      s.questions.forEach(function (q) { if (st.scores[q.code] !== undefined) { if (s.bonus) bon += st.scores[q.code]; else got += st.scores[q.code]; ans++; } });
    });
    var p = pct(got, e.points);
    var col = p >= 80 ? "var(--good)" : p >= 60 ? "var(--warn)" : "var(--bad)";
    $("#hud").innerHTML =
      '<div><div class="hud-num" style="color:' + col + '">' + got + "<span style='color:var(--fg-3);font-size:15px'>/" + e.points + "</span></div><div class='hud-lab'>self-score</div></div>" +
      '<div><div class="hud-num">' + p + '%</div><div class="hud-lab">percent</div></div>' +
      (e.bonusPoints ? '<div><div class="hud-num">+' + bon + "<span style='color:var(--fg-3);font-size:15px'>/" + e.bonusPoints + "</span></div><div class='hud-lab'>bonus</div></div>" : "") +
      '<div><div class="hud-num">' + ans + "<span style='color:var(--fg-3);font-size:15px'>/" + e.questionCount + "</span></div><div class='hud-lab'>graded</div></div>" +
      '<div style="flex:1;min-width:180px"><div class="bar"><i style="width:' + p + "%;background:" + col + '"></i></div>' +
      '<div class="hud-lab" style="margin-top:6px">' + esc(e.title) + "</div></div>";
  }

  /* ---------------------------------------------------------------- cards */
  var deck = { list: [], i: 0, flipped: false, filter: { track: "all", kind: "all", doc: null, due: false } };
  function cardState(id) { return S.cards[id] || (S.cards[id] = { box: 0, seen: 0, due: 0 }); }
  function dueCards() {
    var now = Date.now();
    return C.cards.filter(function (c) {
      if (deck.filter.track === "all" && String(c.track).indexOf("fin") === 0) return false;
      var s = S.cards[c.id]; return !s || !s.due || s.due <= now;
    });
  }
  function cardsLearned() { var n = 0; for (var k in S.cards) if (S.cards[k].box >= 3) n++; return n; }
  /* review queue: only cards you've SEEN and that are due again (lapsed/scheduled) — new cards are a choice, not a debt */
  function reviewDueCards() {
    var now = Date.now();
    return C.cards.filter(function (c) { var s = S.cards[c.id]; return s && s.seen > 0 && s.box < 5 && (!s.due || s.due <= now); });
  }
  function missedItems(dueOnly) {
    var out = [], now = Date.now();
    for (var k in S.missed) {
      if (S.missed[k].kind === "quiz") {
        var qz = HUB.quizById && HUB.quizById(S.missed[k].qid);
        if (!qz) continue;
        if (dueOnly && S.missed[k].due && S.missed[k].due > now) continue;
        out.push({ key: k, kind: "quiz", quiz: qz, st: S.missed[k], exam: { id: qz.doc, title: (C.docs[qz.doc] || {}).title || "Chapter quiz" }, q: { code: "quiz", points: 1 } });
        continue;
      }
      var m = S.missed[k], e = null;
      C.exams.forEach(function (x) { if (x.id === m.exam) e = x; });
      if (!e) continue;
      var q = null;
      e.sections.forEach(function (s) { s.questions.forEach(function (qq) { if (qq.code === m.code) q = qq; }); });
      if (!q) continue;
      if (dueOnly && m.due && m.due > now) continue;
      out.push({ key: k, exam: e, q: q, st: m });
    }
    return out;
  }
  function queueCount() { return reviewDueCards().length + missedItems(true).length; }
  /* weak-topic detection: lapsed cards per doc + exams graded below 80% flag their week's docs */
  function examTrackId(e) { var m = /EXAM_(week\d+|tooling)/.exec(e.path || ""); return m ? m[1] : null; }
  function weakDocs(limit) {
    var per = {}, why = {};
    C.cards.forEach(function (c) {
      var s = S.cards[c.id];
      if (s && s.seen > 0 && s.box <= 1) { per[c.doc] = (per[c.doc] || 0) + 1; why[c.doc] = "lapsed cards"; }
    });
    C.exams.forEach(function (e) {
      var st = S.exams[e.id];
      if (st && st.done && pct(st.got, st.max) < 80) {
        var tid = examTrackId(e), t = tid && trackById(tid);
        if (t) t.docs.forEach(function (did) {
          per[did] = (per[did] || 0) + 2;
          why[did] = why[did] ? why[did] + " + exam < 80%" : "exam below 80%";
        });
      }
    });
    var out = [];
    for (var did2 in per) if (C.docs[did2]) out.push({ doc: C.docs[did2], score: per[did2], reason: why[did2] });
    out.sort(function (a, b) { return b.score - a.score; });
    return out.slice(0, limit || 6);
  }
  function buildDeck() {
    var f = deck.filter;
    deck.list = C.cards.filter(function (c) {
      if (f.doc && c.doc !== f.doc) return false;
      var fin = String(c.track).indexOf("fin") === 0;
      if (f.track === "all" ? (fin && !f.doc) : f.track === "fin-all" ? !fin : c.track !== f.track) return false;
      if (f.kind !== "all" && c.kind !== f.kind) return false;
      if (f.due) { var s = S.cards[c.id]; if (s && s.due && s.due > Date.now()) return false; }
      return true;
    });
    deck.i = 0; deck.flipped = false;
  }
  V.cards = function (qs) {
    if (qs && qs.doc) { deck.filter.doc = qs.doc; deck.filter.track = "all"; }
    buildDeck();
    var h = '<div class="fade"><div class="hero" style="padding:20px 24px"><h1 style="font-size:24px">Flashcards</h1>' +
      '<p>' + fmt(C.cards.length) + ' cards mined from every file: <b>interview answers</b> (the “Q:” boxes, with the full scripted answer) and <b>recall prompts</b> (the self-check questions). Leitner boxes: a card you get right moves up and comes back later; a miss drops it to box 1.</p></div>';
    h += '<div class="filterbar" id="cardfilters"></div><div class="fc-wrap" id="fcwrap"></div></div>';
    return h;
  };
  function renderFilters() {
    var f = deck.filter, h = "";
    h += '<button class="fbtn' + (f.track === "all" && !f.doc ? " on" : "") + '" data-cf="track" data-v="all">Interview program</button>';
    h += '<button class="fbtn' + (f.track === "fin-all" ? " on" : "") + '" data-cf="track" data-v="fin-all">All of finance</button>';
    C.tracks.forEach(function (t) {
      if (t.code) return;
      var n = C.cards.filter(function (c) { return c.track === t.id; }).length;
      if (!n) return;
      h += '<button class="fbtn' + (f.track === t.id ? " on" : "") + '" data-cf="track" data-v="' + t.id + '">' + esc(t.title.replace(" · ", " ")) + " (" + n + ")</button>";
    });
    h += '<span style="width:14px"></span>';
    h += '<button class="fbtn' + (f.kind === "interview" ? " on" : "") + '" data-cf="kind" data-v="interview">Interview answers</button>';
    h += '<button class="fbtn' + (f.kind === "recall" ? " on" : "") + '" data-cf="kind" data-v="recall">Recall prompts</button>';
    h += '<button class="fbtn' + (f.due ? " on" : "") + '" data-cf="due" data-v="1">Due only (' + dueCards().length + ")</button>";
    h += '<button class="fbtn" data-cf="shuffle" data-v="1">⤨ Shuffle</button>';
    if (f.doc) h += '<button class="fbtn on" data-cf="cleardoc" data-v="1">file: ' + esc((C.docs[f.doc] || {}).title || "") + " ✕</button>";
    $("#cardfilters").innerHTML = h;
  }
  function renderCard() {
    renderFilters();
    var w = $("#fcwrap"); if (!w) return;
    if (!deck.list.length) { w.innerHTML = '<div class="empty">No cards match this filter.</div>'; return; }
    if (deck.i >= deck.list.length) {
      w.innerHTML = '<div class="card" style="text-align:center;padding:40px"><h3 style="font-size:19px">Deck finished — ' + deck.list.length + ' cards</h3>' +
        '<p style="margin:10px 0 18px">' + cardsLearned() + " of " + C.cards.length + ' cards are now in box 3+.</p>' +
        '<button class="btn primary" data-cf="restart" data-v="1">Go again</button></div>';
      return;
    }
    var c = deck.list[deck.i], st = cardState(c.id), tr = trackById(c.track) || {};
    var boxes = ["new", "box 1", "box 2", "box 3", "box 4", "learned"];
    w.innerHTML =
      '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;font-size:12.5px;color:var(--fg-3)">' +
      "<span>" + (deck.i + 1) + " / " + deck.list.length + '</span><div class="bar" style="flex:1;margin:0 16px"><i style="width:' + pct(deck.i, deck.list.length) + '%"></i></div>' +
      '<span class="box-pill">' + boxes[Math.min(5, st.box)] + "</span></div>" +
      '<div class="fc" id="fc"><div class="fc-meta"><span class="trk-dot" style="background:' + (tr.color || "var(--fg-3)") + '"></span>' +
      '<span>' + esc(tr.title || "") + "</span><span>·</span><a href='#/doc/" + c.doc + "'>" + esc(c.docTitle) + "</a>" +
      '<span class="tag" style="margin-left:auto">' + (c.kind === "interview" ? "scripted answer" : "recall prompt") + "</span></div>" +
      '<div class="fq">' + esc(c.q) + "</div>" +
      (deck.flipped ? '<div class="fa prose">' + (c.a || '<p style="color:var(--fg-3)">This is a recall prompt — no scripted answer. Say your answer out loud, then open <a href="#/doc/' + c.doc + '">' + esc(c.docTitle) + "</a> and check yourself.</p>") + "</div>" : "") +
      "</div>" +
      '<div class="fc-ctl">' +
      (deck.flipped
        ? '<button class="btn" data-grade="0">Again <kbd>1</kbd></button><button class="btn" data-grade="1">Hard <kbd>2</kbd></button><button class="btn primary" data-grade="2">Good <kbd>3</kbd></button><button class="btn" data-grade="3">Easy <kbd>4</kbd></button>'
        : '<button class="btn primary" data-act="flip">Reveal answer <kbd>space</kbd></button><button class="btn" data-grade="skip">Skip</button>') +
      "</div>";
  }
  function gradeCard(g) {
    var c = deck.list[deck.i]; if (!c) return;
    if (g !== "skip") {
      var st = cardState(c.id);
      st.box = g === 0 ? 1 : Math.min(5, (st.box || 0) + (g === 1 ? 0 : g === 2 ? 1 : 2));
      st.seen = (st.seen || 0) + 1;
      st.due = Date.now() + [0, 1, 2, 4, 8, 16][Math.min(5, st.box)] * 864e5;
      logActivity(1); save();
    }
    deck.i++; deck.flipped = false; renderCard();
  }

  /* ---------------------------------------------------------------- review queue */
  var rq = { list: [], i: 0, flipped: false };
  function buildQueue() {
    var items = [];
    missedItems(true).forEach(function (m) { items.push({ type: "exam", m: m }); });
    reviewDueCards().forEach(function (c) { items.push({ type: "card", card: c }); });
    rq.list = items; rq.i = 0; rq.flipped = false;
  }
  V.review = function () {
    buildQueue();
    var weak = weakDocs(6);
    var h = '<div class="hero fade" style="padding:22px 24px"><h1 style="font-size:25px">Review queue</h1>' +
      '<p>Your single “what should I review right now” page: <b>' + missedItems(true).length + ' exam questions you missed</b> (they resurface until you\'ve nailed them twice) and <b>' +
      reviewDueCards().length + ' flashcards due</b> by the Leitner schedule. New, never-seen cards stay in <a href="#/cards">Flashcards</a> — this page is only your debts.</p></div>';
    if (weak.length) {
      h += '<div class="sec-title">Re-read these first — where you\'re weakest</div><div class="grid g3" style="margin-bottom:18px">';
      weak.forEach(function (w) {
        h += '<a class="card" href="#/doc/' + w.doc.id + '" style="padding:12px 14px"><h3 style="font-size:13.2px;margin:0 0 4px">' + esc(w.doc.title) + '</h3>' +
          '<p style="font-size:11.5px;margin:0">' + esc(w.reason) + ' · ' + w.doc.minutes + ' min re-read</p></a>';
      });
      h += "</div>";
    }
    h += '<div class="fc-wrap" id="rqwrap"></div>';
    return h;
  };
  function renderReview() {
    var w = $("#rqwrap"); if (!w) return;
    if (!rq.list.length) {
      w.innerHTML = '<div class="card" style="text-align:center;padding:40px"><h3 style="font-size:19px">Queue clear 🎉</h3>' +
        '<p style="margin:10px 0 18px">Nothing due. Learn new cards, take an exam, or come back tomorrow — the schedule will refill this page.</p>' +
        '<a class="btn primary" href="#/cards">Study new flashcards</a> <a class="btn" href="#/exams">Take an exam</a></div>';
      return;
    }
    if (rq.i >= rq.list.length) {
      w.innerHTML = '<div class="card" style="text-align:center;padding:40px"><h3 style="font-size:19px">Session done — ' + rq.list.length + ' items reviewed</h3>' +
        '<p style="margin:10px 0 18px">' + queueCount() + ' still due (items you graded “again” come straight back).</p>' +
        '<button class="btn primary" data-rq="restart">Continue</button> <a class="btn" href="#/">Dashboard</a></div>';
      return;
    }
    var it = rq.list[rq.i];
    var head = '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;font-size:12.5px;color:var(--fg-3)">' +
      "<span>" + (rq.i + 1) + " / " + rq.list.length + '</span><div class="bar" style="flex:1;margin:0 16px"><i style="width:' + pct(rq.i, rq.list.length) + '%"></i></div>';
    if (it.type === "card") {
      var c = it.card, st = cardState(c.id), tr = trackById(c.track) || {};
      var boxes = ["new", "box 1", "box 2", "box 3", "box 4", "learned"];
      w.innerHTML = head + '<span class="box-pill">' + boxes[Math.min(5, st.box)] + "</span></div>" +
        '<div class="fc"><div class="fc-meta"><span class="trk-dot" style="background:' + (tr.color || "var(--fg-3)") + '"></span>' +
        '<span>flashcard</span><span>·</span><a href="#/doc/' + c.doc + '">' + esc(c.docTitle) + "</a></div>" +
        '<div class="fq">' + esc(c.q) + "</div>" +
        (rq.flipped ? '<div class="fa prose">' + (c.a || '<p style="color:var(--fg-3)">Recall prompt — say it out loud, then check yourself in <a href="#/doc/' + c.doc + '">' + esc(c.docTitle) + "</a>.</p>") + "</div>" : "") + "</div>" +
        reviewCtl();
    } else if (it.m.kind === "quiz") {
      w.innerHTML = head + '<span class="box-pill">missed in a chapter quiz</span></div>' +
        (HUB.renderQuizReview ? HUB.renderQuizReview(it.m.quiz, rq.flipped) : "<div class='fc'>" + it.m.quiz.q + "</div>") + reviewCtl();
    } else {
      var m = it.m;
      w.innerHTML = head + '<span class="box-pill">missed on exam</span></div>' +
        '<div class="fc"><div class="fc-meta"><span class="trk-dot" style="background:var(--bad)"></span>' +
        '<span>' + esc(m.exam.title) + '</span><span>·</span><a href="#/exam/' + m.exam.id + '#q-' + m.q.code + '">' + m.q.code + " · " + m.q.points + " pts</a></div>" +
        '<div class="fa prose" style="border-top:0;padding-top:0;margin-top:0">' + m.q.html + "</div>" +
        (rq.flipped ? '<div class="fa prose">' + (m.q.answer ? '<div style="font-size:11px;text-transform:uppercase;letter-spacing:.08em;color:var(--fg-3);font-weight:700;margin-bottom:8px">Answer key — ' + esc(m.q.answerTitle) + "</div>" + m.q.answer
          : '<p style="color:var(--fg-3)">No written key for this one — check the day file, then grade yourself.</p>') + "</div>" : "") + "</div>" +
        reviewCtl();
    }
  }
  function reviewCtl() {
    return '<div class="fc-ctl">' + (rq.flipped
      ? '<button class="btn" data-rqg="0">Again <kbd>1</kbd></button><button class="btn" data-rqg="1">Hard <kbd>2</kbd></button><button class="btn primary" data-rqg="2">Good <kbd>3</kbd></button><button class="btn" data-rqg="3">Easy <kbd>4</kbd></button>'
      : '<button class="btn primary" data-rq="flip">Reveal answer <kbd>space</kbd></button><button class="btn" data-rqg="skip">Skip</button>') + "</div>";
  }
  function gradeReview(g) {
    var it = rq.list[rq.i]; if (!it) return;
    if (g !== "skip") {
      var iv = [0, 1, 2, 4, 8, 16];
      if (it.type === "card") {
        var st = cardState(it.card.id);
        st.box = g === 0 ? 1 : Math.min(5, (st.box || 0) + (g === 1 ? 0 : g === 2 ? 1 : 2));
        st.seen = (st.seen || 0) + 1;
        st.due = Date.now() + iv[Math.min(5, st.box)] * 864e5;
        if (g === 0) rq.list.push(it);          // "again" -> comes back this session
      } else {
        var m = it.m.st;
        m.box = g === 0 ? 1 : Math.min(4, (m.box || 1) + (g === 1 ? 0 : 1));
        m.due = Date.now() + iv[Math.min(5, m.box)] * 864e5;
        if (g >= 2 && m.box >= 3) { delete S.missed[it.key]; toast("Mastered — removed from the queue"); }
        else if (g === 0) rq.list.push(it);
      }
      logActivity(1); save(); renderNav();
    }
    rq.i++; rq.flipped = false; renderReview();
  }

  /* ---------------------------------------------------------------- diagrams */
  V.diagrams = function () {
    var h = '<div class="hero fade" style="padding:22px 24px"><h1 style="font-size:25px">Concept diagrams</h1>' +
      '<p>' + DG.length + ' hand-drawn, interactive diagrams for the answers you must be able to draw on a whiteboard. Several respond to clicks — try the isolation grid and the GIL timeline.</p></div>';
    h += '<div class="filterbar">' + '<button class="fbtn on" data-dgf="all">All</button>' +
      C.tracks.filter(function (t) { return DG.some(function (d) { return d.track === t.id; }); }).map(function (t) {
        return '<button class="fbtn" data-dgf="' + t.id + '">' + esc(t.title) + "</button>";
      }).join("") + "</div>";
    DG.forEach(function (d) {
      var tr = trackById(d.track) || {};
      h += '<div class="dgm" id="' + d.id + '" data-track="' + d.track + '">' +
        '<div style="display:flex;align-items:center;gap:10px;margin-bottom:2px"><span class="trk-dot" style="background:' + (tr.color || "var(--fg-3)") + '"></span>' +
        "<h3>" + esc(d.title) + '</h3><a class="tag" style="margin-left:auto" href="#/track/' + d.track + '">' + esc(tr.title || "") + "</a></div>" +
        '<p class="cap">' + esc(d.caption) + "</p>" + d.svg +
        (d.note ? '<div class="note"><b>Say it like this →</b> ' + esc(d.note) + "</div>" : "") + "</div>";
    });
    return h;
  };

  /* ---------------------------------------------------------------- code */
  V.code = function (qs) {
    var files = C.code.slice().sort(function (a, b) { return a.path.localeCompare(b.path); });
    var cur = (qs && qs.f) || files[0] && files[0].id;
    var h = '<div class="hero fade" style="padding:20px 24px"><h1 style="font-size:24px">Refactoring project — source</h1>' +
      '<p>The Week 5 deliverable: a legacy payment service refactored into a hexagonal, DDD-shaped codebase. ' + files.length + ' files, ' +
      fmt(files.reduce(function (a, f) { return a + f.lines; }, 0)) + ' lines. Compare <code>legacy/payment_service.py</code> against <code>src/domain/</code> — that contrast is the story you tell.</p></div>';
    h += '<div class="grid" style="grid-template-columns:270px minmax(0,1fr);align-items:start">';
    h += '<div class="card" style="padding:10px">';
    var group = "";
    files.forEach(function (f) {
      var dir = f.path.split("/").slice(0, -1).join("/");
      if (dir !== group) { group = dir; h += '<div class="nav-label" style="padding:8px 6px 3px">' + esc(dir.replace("week5_architecture/refactoring_project/", "") || "root") + "</div>"; }
      h += '<a class="trk-doc' + (f.id === cur ? " active" : "") + '" href="#/code?f=' + f.id + '"><span style="font-family:var(--mono);font-size:11.5px">' + esc(f.name) + "</span>" +
        '<span class="cnt" style="margin-left:auto">' + f.lines + "</span></a>";
    });
    h += "</div>";
    var f2 = null; files.forEach(function (f) { if (f.id === cur) f2 = f; });
    h += '<div><div class="card" style="margin-bottom:12px;display:flex;align-items:center;gap:12px">' +
      '<h3 style="margin:0;font-family:var(--mono);font-size:13.5px">' + esc(f2 ? f2.path.replace("week5_architecture/", "") : "") + "</h3>" +
      '<span class="tag" style="margin-left:auto">' + (f2 ? f2.lines : 0) + " lines</span></div>" +
      '<div class="prose wide">' + (f2 ? f2.html : "") + "</div></div>";
    return h + "</div>";
  };

  /* ---------------------------------------------------------------- progress */
  V.progress = function () {
    var totalDocs = programIds().length, rd = readCount(), finAll = financeIds(), finRead = readOf(finAll);
    var boxes = [0, 0, 0, 0, 0, 0];
    C.cards.forEach(function (c) { var s = S.cards[c.id]; boxes[s ? Math.min(5, s.box) : 0]++; });
    /* count only day-marks that still exist in the current calendar (stale keys from renamed weeks don't inflate) */
    var validDayKeys = {}, totalCalDays = 0, doneCalDays = 0;
    C.calendar.forEach(function (w) { w.days.forEach(function (d) { validDayKeys[w.title + "|" + d.day] = 1; totalCalDays++; }); });
    for (var dk in S.days) if (validDayKeys[dk]) doneCalDays++;
    var h = '<div class="hero fade" style="padding:22px 24px"><h1 style="font-size:25px">Progress</h1><p>Everything tracked locally in this browser. Nothing leaves your machine. Export regularly — and the export now includes your notes and review-queue state.</p></div>';
    h += '<div class="grid g3" style="margin-bottom:20px">' +
      '<div class="card" style="text-align:center">' + ring(rd, totalDocs, 120, "documents") + '<h3 style="margin-top:10px">Reading</h3><p>' + rd + " of " + totalDocs + " interview files · finance curriculum " + finRead + " of " + finAll.length + "</p></div>" +
      '<div class="card" style="text-align:center">' + ring(cardsLearned(), C.cards.length, 120, "cards", "var(--accent-2)") + '<h3 style="margin-top:10px">Recall</h3><p>' + cardsLearned() + " cards in box 3+ · " + queueCount() + " items in the review queue</p></div>" +
      '<div class="card" style="text-align:center">' + ring(doneCalDays, totalCalDays, 120, "days", "var(--good)") + '<h3 style="margin-top:10px">Calendar</h3><p>' + doneCalDays + " days marked done</p></div></div>";

    var weak = weakDocs(6);
    if (weak.length) {
      h += '<div class="sec-title">Suggested re-reads — weakest first</div><div class="grid g3">';
      weak.forEach(function (w2) {
        h += '<a class="card" href="#/doc/' + w2.doc.id + '" style="border-left:3px solid var(--warn);padding:12px 14px"><h3 style="font-size:13.2px;margin:0 0 4px">' + esc(w2.doc.title) + '</h3>' +
          '<p style="font-size:11.5px;margin:0">' + esc(w2.reason) + ' · ' + w2.doc.minutes + ' min</p></a>';
      });
      h += "</div>";
    }

    h += '<div class="sec-title">By track</div><div class="card">';
    C.tracks.forEach(function (t) {
      if (t.code) return;
      var d = t.docs.filter(function (x) { return S.read[x]; }).length;
      h += '<div style="display:flex;align-items:center;gap:12px;margin-bottom:10px"><span style="width:190px;font-size:12.8px">' + esc(t.title) + "</span>" +
        '<div class="bar" style="flex:1"><i style="width:' + pct(d, t.docs.length) + "%;background:" + t.color + '"></i></div>' +
        '<span style="font-size:12px;color:var(--fg-3);width:52px;text-align:right">' + d + "/" + t.docs.length + "</span></div>";
    });
    h += "</div>";

    h += '<div class="sec-title">Leitner distribution</div><div class="card"><div style="display:flex;gap:8px;align-items:flex-end;height:150px">';
    var mx = Math.max.apply(null, boxes) || 1;
    ["new", "box 1", "box 2", "box 3", "box 4", "learned"].forEach(function (n, i) {
      h += '<div style="flex:1;text-align:center"><div style="height:' + (boxes[i] / mx * 116) + 'px;background:' + (i >= 3 ? "var(--good)" : i === 0 ? "var(--bg-3)" : "var(--accent)") + ';border-radius:6px 6px 0 0"></div>' +
        '<div style="font-size:11px;margin-top:6px;color:var(--fg-3)">' + n + "<br><b style='color:var(--fg)'>" + boxes[i] + "</b></div></div>";
    });
    h += "</div></div>";

    h += '<div class="sec-title">Exam results</div><div class="grid g2">';
    C.exams.forEach(function (e) {
      var st = S.exams[e.id];
      var p = st && st.done ? pct(st.got, st.max) : null;
      h += '<a class="card" href="#/exam/' + e.id + '"><h3>' + esc(e.title) + "</h3>" +
        (p === null ? "<p>Not graded yet.</p>" :
          '<p style="color:' + (p >= 80 ? "var(--good)" : p >= 60 ? "var(--warn)" : "var(--bad)") + ';font-weight:600">' + st.got + "/" + st.max + " — " + p + "% · " + (p >= 80 ? "advance clean" : p >= 60 ? "advance, re-drill the misses" : "redo the week") + "</p>") + "</a>";
    });
    h += "</div>";
    var noteIds = Object.keys(S.notes).filter(function (k) { return C.docs[k]; });
    h += '<div class="sec-title">My notes (' + noteIds.length + ')</div>';
    if (noteIds.length) {
      h += '<div class="grid g2">';
      noteIds.forEach(function (nid) {
        var nd = C.docs[nid], txt = S.notes[nid];
        h += '<a class="card" href="#/doc/' + nid + '"><h3 style="font-size:13.4px">📝 ' + esc(nd.title) + '</h3>' +
          '<p style="font-size:12px;white-space:pre-wrap">' + esc(txt.length > 260 ? txt.slice(0, 260) + "…" : txt) + "</p></a>";
      });
      h += "</div>";
    } else {
      h += '<div class="card"><p>No notes yet. Every document has a "My notes" panel at the top — use it for the things <i>you</i> keep forgetting; they all collect here.</p></div>';
    }
    h += '<div class="sec-title">Activity</div><div class="card">' + heat(S.log) + "</div>";
    h += '<div class="sec-title">Data</div><div class="card"><p>Progress lives in this browser only — export before switching browsers or clearing site data; import restores everything (read marks, card boxes, exam scores, notes, review queue).</p><div class="doc-actions">' +
      '<button class="btn" data-act="export">Export progress (JSON)</button>' +
      '<button class="btn" data-act="import">Import progress</button>' +
      '<input type="file" id="importfile" accept="application/json" style="display:none"/>' +
      '<button class="btn" data-act="reset">Reset everything</button></div></div>';
    return h;
  };

  /* ---------------------------------------------------------- glossary + trail */
  var GL = {};
  (C.glossary || []).forEach(function (g) { GL[g.id] = g; });

  function locTitle(hash) {
    var raw = (hash || "#/").slice(1), anchor = "";
    var hp = raw.indexOf("#");
    if (hp >= 0) { anchor = raw.slice(hp + 1); raw = raw.slice(0, hp); }
    raw = raw.split("?")[0];
    var p = raw.replace(/^\/|\/$/g, "").split("/").filter(Boolean);
    if (!p.length) return "Dashboard";
    if (p[0] === "doc") {
      var d = C.docs[p[1]];
      if (p[1] === "glossary" && anchor && GL[anchor]) return "Glossary · " + GL[anchor].term;
      return d ? d.title.replace(/^(Day \d+|Foundations \d+) — /, "") : "Document";
    }
    if (p[0] === "track") { var t = trackById(p[1]); return t ? t.title : "Track"; }
    if (p[0] === "exam") { var d2 = C.docs[p[1]]; return d2 ? d2.title : "Exam"; }
    var names = { plan: "Study plan", cards: "Flashcards", review: "Review queue", exams: "Exams", diagrams: "Diagrams", code: "Source", progress: "Progress" };
    return names[p[0]] || p[0];
  }

  var trail = [];
  function pushTrail(hash) {
    if (!hash) return;
    if (trail.length && trail[trail.length - 1].hash === hash) return;
    trail.push({ hash: hash, t: locTitle(hash) });
    if (trail.length > 12) trail.shift();
    renderTrail();
  }
  function renderTrail() {
    var el = $("#trail"); if (!el) return;
    if (!trail.length) { el.className = ""; el.innerHTML = ""; return; }
    el.className = "on";
    var items = trail.slice(-5);
    el.innerHTML = '<span class="trail-lab">↩ trail</span>' + items.map(function (x, i) {
      return '<button class="trail-chip" data-trail="' + esc(x.hash) + '" title="' + esc(x.hash) + '">' +
        esc(x.t.length > 34 ? x.t.slice(0, 34) + "…" : x.t) + "</button>" + (i < items.length - 1 ? '<span class="trail-sep">›</span>' : "");
    }).join("");
  }

  /* ------------------------------------------------------------------ router */
  function parseHash() {
    var raw = (location.hash || "#/").slice(1);
    var anchor = "", qs = {};
    var hashPos = raw.indexOf("#");
    if (hashPos >= 0) { anchor = raw.slice(hashPos + 1); raw = raw.slice(0, hashPos); }
    var qp = raw.indexOf("?");
    if (qp >= 0) {
      raw.slice(qp + 1).split("&").forEach(function (kv) { var p = kv.split("="); qs[decodeURIComponent(p[0])] = decodeURIComponent(p[1] || ""); });
      raw = raw.slice(0, qp);
    }
    return { parts: raw.replace(/^\/|\/$/g, "").split("/").filter(Boolean), qs: qs, anchor: anchor };
  }

  function crumb(items) { $("#crumb").innerHTML = items.map(function (i, n) { return (n ? '<span style="opacity:.5">/</span>' : "") + (i.href ? '<a href="' + i.href + '">' + esc(i.t) + "</a>" : "<b>" + esc(i.t) + "</b>"); }).join(" "); }

  var prevHash = null;
  function route() {
    if (prevHash !== null && prevHash !== location.hash) pushTrail(prevHash);
    prevHash = location.hash || "#/";
    var r = parseHash(), p = r.parts, v = $("#view"), html = "", cr = [{ t: "Dashboard", href: "#/" }];
    if (!p.length) { html = V.dashboard(); cr = [{ t: "Dashboard" }]; }
    else if (p[0] === "track") { html = V.track(p[1]); cr.push({ t: (trackById(p[1]) || {}).title || p[1] }); }
    else if (p[0] === "doc") {
      var d = C.docs[p[1]];
      if (d && d.html === undefined) {
        var at = location.hash;
        v.innerHTML = '<div class="empty"><div class="spin" style="margin:0 auto 12px"></div>Loading…</div>'; crumb([{ t: "Dashboard", href: "#/" }, { t: d.title }]); syncNavActive();
        document.body.classList.remove("nav-open");
        loadDoc(p[1], function (ok) {
          if (location.hash !== at) return;
          if (ok) route();
          else v.innerHTML = '<div class="empty">This document could not be loaded. Check your connection, then <a href="' + esc(at) + '" onclick="location.reload();return false">try again</a>.</div>';
        });
        return;
      }
      html = V.doc(p[1]);
      if (d) { var t = trackById(d.track); cr.push({ t: t.title, href: "#/track/" + t.id }); cr.push({ t: d.title }); }
    }
    else if (p[0] === "plan") { html = V.plan(); cr.push({ t: "Study plan" }); }
    else if (p[0] === "exams") { html = V.exams(); cr.push({ t: "Exams" }); }
    else if (p[0] === "exam") { html = V.exam(p[1]); cr.push({ t: "Exams", href: "#/exams" }); cr.push({ t: (C.docs[p[1]] || {}).title || "" }); }
    else if (p[0] === "cards") { html = V.cards(r.qs); cr.push({ t: "Flashcards" }); }
    else if (p[0] === "review") { html = V.review(); cr.push({ t: "Review queue" }); }
    else if (p[0] === "diagrams") { html = V.diagrams(); cr.push({ t: "Diagrams" }); }
    else if (p[0] === "code") { html = V.code(r.qs); cr.push({ t: "Source code" }); }
    else if (p[0] === "progress") { html = V.progress(); cr.push({ t: "Progress" }); }
    else if (HUB.views[p[0]]) { html = HUB.views[p[0]].render(r); cr.push({ t: HUB.views[p[0]].title }); }
    else { html = '<div class="empty">Nothing here. <a href="#/">Back to the dashboard</a></div>'; }

    v.innerHTML = html; crumb(cr); syncNavActive();
    document.body.classList.remove("nav-open");

    if (p[0] === "doc") { afterDoc(r.anchor); }
    if (p[0] === "cards") { renderCard(); }
    if (p[0] === "review") { renderReview(); }
    if (p[0] === "exam") { var e = null; C.exams.forEach(function (x) { if (x.id === p[1]) e = x; }); if (e) examHud(e); }
    if (p[0] === "diagrams") { wireDiagrams(r.anchor); }
    if (HUB.views[p[0]] && HUB.views[p[0]].after) HUB.views[p[0]].after(r);
    if (!r.anchor || p[0] === "doc") { if (!r.anchor) window.scrollTo(0, 0); }
    if (r.anchor && p[0] !== "doc" && p[0] !== "diagrams") {
      var t2 = document.getElementById(r.anchor); if (t2) t2.scrollIntoView();
    }
    wireCode();
    HUB.afterRoute.forEach(function (fn) { try { fn(r); } catch (err) { console.error(err); } });
  }

  function afterDoc(anchor) {
    wireCode();
    var hookDoc = parseHash().parts[1];
    HUB.afterDoc.forEach(function (fn) { try { fn(hookDoc); } catch (err) { console.error(err); } });
    // scroll spy
    var links = $$("#toclist a"), map = {};
    links.forEach(function (a) { map[a.getAttribute("data-h")] = a; });
    var hs = $$("#prose h2[id], #prose h3[id], #prose h4[id]");
    if (window.IntersectionObserver && hs.length) {
      var cur = null;
      var io = new IntersectionObserver(function (ents) {
        ents.forEach(function (en) {
          if (en.isIntersecting) {
            if (cur) cur.classList.remove("on");
            cur = map[en.target.id]; if (cur) { cur.classList.add("on"); }
          }
        });
      }, { rootMargin: "-60px 0px -70% 0px" });
      hs.forEach(function (x) { io.observe(x); });
    }
    if (anchor) {
      var el = document.getElementById(anchor);
      if (el) setTimeout(function () { el.scrollIntoView({ behavior: "smooth", block: "start" }); }, 30);
    } else window.scrollTo(0, 0);
  }

  function wireCode() {
    $$(".cb").forEach(function (cb) {
      if (cb._w) return; cb._w = 1;
      var lang = cb.getAttribute("data-lang") || "";
      var bar = document.createElement("div");
      bar.className = "cb-bar";
      bar.innerHTML = (lang ? '<span class="cb-lang">' + esc(lang) + "</span>" : "") + '<button class="cb-copy">copy</button>';
      cb.appendChild(bar);
      bar.querySelector(".cb-copy").addEventListener("click", function () {
        var txt = cb.querySelector("pre") ? cb.querySelector("pre").innerText : "";
        var b = this;
        function ok() { b.textContent = "copied"; b.classList.add("ok"); setTimeout(function () { b.textContent = "copy"; b.classList.remove("ok"); }, 1400); }
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(ok, fallback);
        else fallback();
        function fallback() {
          var ta = document.createElement("textarea"); ta.value = txt; document.body.appendChild(ta); ta.select();
          try { document.execCommand("copy"); ok(); } catch (e) { }
          document.body.removeChild(ta);
        }
      });
    });
  }

  function wireDiagrams(anchor) {
    $$("[data-tab]").forEach(function (el) {
      el.addEventListener("click", function () {
        var g = el.getAttribute("data-tab"), v = el.getAttribute("data-val");
        $$('[data-tab="' + g + '"]').forEach(function (x) {
          var r = x.querySelector("rect");
          if (r) { r.setAttribute("stroke", x === el ? "var(--accent)" : "var(--line-2)"); r.setAttribute("stroke-width", x === el ? "2" : "1.3"); }
        });
        $$('[data-panel="' + g + '"]').forEach(function (x) { x.style.display = x.getAttribute("data-val") === v ? "block" : "none"; });
      });
    });
    // default-activate first tab of each group
    var seen = {};
    $$("[data-tab]").forEach(function (el) {
      var g = el.getAttribute("data-tab");
      if (!seen[g]) { seen[g] = 1; if (g !== "lp") el.dispatchEvent(new MouseEvent("click")); }
    });
    if (anchor) { var t = document.getElementById(anchor); if (t) setTimeout(function () { t.scrollIntoView({ behavior: "smooth" }); }, 40); }
    else window.scrollTo(0, 0);
  }

  /* ------------------------------------------------------------------ events */
  document.addEventListener("click", function (ev) {
    var t = ev.target, a;

    if ((a = t.closest("[data-toggle]"))) {
      var id = a.getAttribute("data-toggle"), w = a.closest(".trk");
      w.classList.toggle("open"); S.open[id] = w.classList.contains("open") ? 1 : 0; save(); return;
    }
    if ((a = t.closest("[data-go]"))) { location.hash = a.getAttribute("data-go"); closePal(); return; }
    if ((a = t.closest("[data-suggest]"))) { $("#palq").value = a.getAttribute("data-suggest"); runPal(); return; }
    if ((a = t.closest("[data-zoom]"))) {
      var src = a.getAttribute("data-zoom");
      var o = $("#zoom"); o.innerHTML = '<img src="' + src + '" style="max-width:94vw;max-height:88vh;border-radius:10px;border:1px solid var(--line-2)"/>';
      o.classList.add("on"); return;
    }
    if (t.id === "zoom" || t.closest("#zoom")) { $("#zoom").classList.remove("on"); }

    if ((a = t.closest("[data-act]"))) {
      var act = a.getAttribute("data-act");
      if (act === "pal") { openPal(); return; }
      if (act === "top") { window.scrollTo({ top: 0, behavior: "smooth" }); return; }
      if (act === "theme") { setTheme(S.theme === "dark" ? "light" : "dark"); return; }
      if (act === "nav") {
        if (window.innerWidth <= 900) document.body.classList.toggle("nav-open");
        else document.body.classList.toggle("nav-collapsed");
        return;
      }
      if (act === "read") {
        var id2 = a.getAttribute("data-id");
        S.read[id2] = !S.read[id2]; if (S.read[id2]) logActivity(2); save(); renderNav();
        a.className = "btn " + (S.read[id2] ? "done" : "primary");
        a.textContent = S.read[id2] ? "✓ Marked as read" : "Mark as read";
        toast(S.read[id2] ? "Marked as read" : "Unmarked"); return;
      }
      if (act === "flip") { deck.flipped = true; renderCard(); return; }
      if (act === "grade") {
        var eid = a.getAttribute("data-id"), e = null; C.exams.forEach(function (x) { if (x.id === eid) e = x; });
        var st = S.exams[eid], got = 0, bonusGot = 0, newMisses = 0;
        e.sections.forEach(function (s) { s.questions.forEach(function (q) { if (s.bonus) bonusGot += (st.scores[q.code] || 0); else got += (st.scores[q.code] || 0); }); });
        st.got = got; st.max = e.points; st.bonus = bonusGot; st.done = true; st.ts = today();   /* bonus sections never change the percentage */
        /* every graded-below-full question becomes a review-queue item; full marks clear old ones */
        e.sections.forEach(function (s) {
          s.questions.forEach(function (q) {
            var sc = st.scores[q.code], k = e.id + "|" + q.code;
            if (sc !== undefined && sc < q.points) {
              if (!S.missed[k]) newMisses++;
              S.missed[k] = { exam: e.id, code: q.code, box: 1, due: Date.now(), ts: today() };
            } else if (sc === q.points && S.missed[k]) { delete S.missed[k]; }
          });
        });
        logActivity(3); save(); renderNav();
        var p = pct(got, e.points);
        $("#result").innerHTML = '<div style="margin-top:16px;padding:16px;border-radius:10px;border:1px solid ' +
          (p >= 80 ? "var(--good)" : p >= 60 ? "var(--warn)" : "var(--bad)") + '"><h3 style="margin:0 0 6px">' + got + " / " + e.points + " = " + p + "%" + (e.bonusPoints ? ' <span style="font-size:14px;color:var(--fg-3)">· bonus ' + bonusGot + "/" + e.bonusPoints + "</span>" : "") + "</h3><p>" +
          (p >= 80 ? "Advance clean. Re-drill anything you hesitated on anyway — hesitation under low pressure becomes failure under high pressure."
            : p >= 60 ? "Advance, but re-drill every missed item during next week's recall block." :
              "Below 60 — the program says redo the week before advancing.") + "</p>" +
          (newMisses ? '<p style="margin-top:8px"><b>' + newMisses + ' missed question' + (newMisses > 1 ? "s" : "") + '</b> added to your <a href="#/review">review queue</a> — they\'ll resurface until you\'ve nailed them.</p>' : "") +
          "</div>";
        toast("Result saved"); return;
      }
      if (act === "resetexam") {
        var eid2 = a.getAttribute("data-id"); S.exams[eid2] = { scores: {}, done: false, got: 0, max: 0 }; save(); route(); return;
      }
      if (act === "export") {
        var blob = new Blob([JSON.stringify(S, null, 2)], { type: "application/json" });
        var url = URL.createObjectURL(blob), link = document.createElement("a");
        link.href = url; link.download = "study-hub-progress.json"; link.click(); return;
      }
      if (act === "import") {
        var fi = $("#importfile"); if (!fi) return;
        fi.onchange = function () {
          var f = fi.files && fi.files[0]; if (!f) return;
          var rd = new FileReader();
          rd.onload = function () {
            try {
              var raw = JSON.parse(rd.result);
              if (!raw || typeof raw !== "object" || !raw.read && !raw.cards && !raw.exams) throw new Error("not a progress file");
              ["read", "cards", "exams", "days", "open", "log", "missed", "notes", "quiz", "interview", "py", "practice", "ready", "sprintStart"].forEach(function (k) { if (raw[k]) S[k] = raw[k]; });
              if (raw.theme) S.theme = raw.theme;
              if (raw.lastDoc) S.lastDoc = raw.lastDoc;
              save(); renderNav(); route(); toast("Progress imported");
            } catch (err) { toast("Import failed — not a valid progress file"); }
          };
          rd.readAsText(f);
        };
        fi.click(); return;
      }
      if (act === "reset") {
        if (HUB.openReset) { HUB.openReset(); return; }
        if (confirm("Erase all local progress (read marks, card boxes, exam scores, notes, review queue, practice marks)?")) {
          S.read = {}; S.cards = {}; S.exams = {}; S.days = {}; S.log = {}; S.missed = {}; S.notes = {}; S.quiz = {}; S.interview = {}; S.practice = {}; S.lastDoc = null; save(); renderNav(); route();
        } return;
      }
    }

    if ((a = t.closest("[data-ans]"))) {
      var box = $("#a-" + a.getAttribute("data-ans"));
      if (box) { box.classList.toggle("on"); a.textContent = box.classList.contains("on") ? "Hide model answer" : "Show model answer"; }
      return;
    }
    if ((a = t.closest("[data-score]"))) {
      var code = a.getAttribute("data-score"), v = +a.getAttribute("data-v"), mx = +a.getAttribute("data-max");
      var r = parseHash(), e2 = null; C.exams.forEach(function (x) { if (x.id === r.parts[1]) e2 = x; });
      var st2 = S.exams[e2.id];
      st2.scores[code] = st2.scores[code] === v ? undefined : v;
      if (st2.scores[code] === undefined) delete st2.scores[code];
      logActivity(1); save();
      $$('[data-score="' + code + '"]').forEach(function (b) {
        var bv = +b.getAttribute("data-v"), on = st2.scores[code] === bv;
        b.className = "sbtn" + (on ? " on " + (bv === 0 ? "zero" : bv === mx ? "" : "half") : "");
      });
      examHud(e2); return;
    }
    if ((a = t.closest("[data-day]"))) {
      var k = a.getAttribute("data-day");
      S.days[k] = !S.days[k]; if (!S.days[k]) delete S.days[k]; else logActivity(2);
      save(); route(); return;
    }
    if ((a = t.closest("[data-cf]"))) {
      var f = a.getAttribute("data-cf"), v2 = a.getAttribute("data-v");
      if (f === "track") { deck.filter.track = v2; deck.filter.doc = null; }
      if (f === "kind") { deck.filter.kind = deck.filter.kind === v2 ? "all" : v2; }
      if (f === "due") { deck.filter.due = !deck.filter.due; }
      if (f === "cleardoc") { deck.filter.doc = null; }
      if (f === "restart") { buildDeck(); renderCard(); return; }
      buildDeck();
      if (f === "shuffle") { for (var i = deck.list.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), tmp = deck.list[i]; deck.list[i] = deck.list[j]; deck.list[j] = tmp; } }
      renderCard(); return;
    }
    if ((a = t.closest("[data-grade]"))) {
      var g = a.getAttribute("data-grade");
      gradeCard(g === "skip" ? "skip" : +g); return;
    }
    if ((a = t.closest("[data-rq]"))) {
      var rv = a.getAttribute("data-rq");
      if (rv === "flip") { rq.flipped = true; renderReview(); }
      if (rv === "restart") { buildQueue(); renderReview(); }
      return;
    }
    if ((a = t.closest("[data-rqg]"))) {
      var g2 = a.getAttribute("data-rqg");
      gradeReview(g2 === "skip" ? "skip" : +g2); return;
    }
    if ((a = t.closest("[data-trail]"))) {
      var th = a.getAttribute("data-trail");
      // remove the clicked entry and everything after it, then navigate
      for (var ti = trail.length - 1; ti >= 0; ti--) { if (trail[ti].hash === th) { trail.length = ti; break; } }
      renderTrail();
      location.hash = th; return;
    }
    if ((a = t.closest("[data-dgf]"))) {
      var f2 = a.getAttribute("data-dgf");
      $$("[data-dgf]").forEach(function (b) { b.classList.toggle("on", b === a); });
      $$(".dgm").forEach(function (d) { d.style.display = (f2 === "all" || d.getAttribute("data-track") === f2) ? "" : "none"; });
      return;
    }
    if (t.id === "pal") closePal();
  });

  document.addEventListener("keydown", function (e) {
    var inField = /input|textarea/i.test((e.target.tagName || ""));
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); openPal(); return; }
    if ($("#pal").classList.contains("on")) {
      if (e.key === "Escape") { closePal(); return; }
      if (e.key === "ArrowDown") { e.preventDefault(); palMove(1); return; }
      if (e.key === "ArrowUp") { e.preventDefault(); palMove(-1); return; }
      if (e.key === "Enter") { var s = $("#palres .pal-item.sel"); if (s) { location.hash = s.getAttribute("data-go"); closePal(); } return; }
      return;
    }
    if (inField) return;
    if (e.key === "/") { e.preventDefault(); openPal(); return; }
    if (e.key === "Escape") { $("#zoom").classList.remove("on"); return; }
    if (e.key.toLowerCase() === "t") { setTheme(S.theme === "dark" ? "light" : "dark"); return; }
    var r = parseHash();
    if (r.parts[0] === "cards") {
      if (e.key === " ") { e.preventDefault(); if (!deck.flipped) { deck.flipped = true; renderCard(); } else gradeCard(2); return; }
      if (deck.flipped && "1234".indexOf(e.key) >= 0) { gradeCard(+e.key - 1); return; }
      if (e.key === "ArrowRight") { gradeCard("skip"); return; }
    }
    if (r.parts[0] === "review") {
      if (e.key === " ") { e.preventDefault(); if (!rq.flipped) { rq.flipped = true; renderReview(); } else gradeReview(2); return; }
      if (rq.flipped && "1234".indexOf(e.key) >= 0) { gradeReview(+e.key - 1); return; }
      if (e.key === "ArrowRight") { gradeReview("skip"); return; }
    }
    if (r.parts[0] === "doc") {
      var d = C.docs[r.parts[1]], t2 = d && trackById(d.track), ids = t2 ? t2.docs : [], i = ids.indexOf(r.parts[1]);
      if (e.key === "[" && i > 0) location.hash = "#/doc/" + ids[i - 1];
      if (e.key === "]" && i >= 0 && i < ids.length - 1) location.hash = "#/doc/" + ids[i + 1];
      if (e.key.toLowerCase() === "m") { var b = $('[data-act="read"]'); if (b) b.click(); }
    }
  });

  /* glossary hover previews */
  var tipTimer;
  document.addEventListener("mouseover", function (e) {
    var a = e.target.closest && e.target.closest("a.gl");
    var tip = $("#gltip");
    if (!tip) return;
    if (a) {
      clearTimeout(tipTimer);
      var g = GL[a.getAttribute("data-gl")];
      if (!g) return;
      tipTimer = setTimeout(function () {
        tip.innerHTML = '<div class="gltip-term">' + esc(g.term) + '</div><div class="prose">' + g.html + "</div>" +
          '<div class="gltip-foot">click to open in the glossary — the trail brings you back</div>';
        tip.classList.add("on");
        var r2 = a.getBoundingClientRect(), w = Math.min(430, window.innerWidth - 24);
        tip.style.maxWidth = w + "px";
        var x = Math.min(r2.left, window.innerWidth - w - 12);
        var below = r2.bottom + 8, above = window.innerHeight - r2.top + 8;
        if (r2.bottom < window.innerHeight * 0.6) { tip.style.top = below + "px"; tip.style.bottom = "auto"; }
        else { tip.style.bottom = above + "px"; tip.style.top = "auto"; }
        tip.style.left = Math.max(12, x) + "px";
      }, 220);
    } else if (!e.target.closest("#gltip")) {
      clearTimeout(tipTimer);
      tip.classList.remove("on");
    }
  });

  /* notes autosave (debounced) */
  var noteTimer;
  document.addEventListener("input", function (e) {
    var t = e.target;
    if (t && t.id === "docnotes") {
      clearTimeout(noteTimer);
      noteTimer = setTimeout(function () {
        var id = t.getAttribute("data-notedoc"), v = t.value;
        if (v.trim()) { if (!S.notes[id]) logActivity(1); S.notes[id] = v; } else delete S.notes[id];
        save();
        var lbl = $("#notesaved"); if (lbl) { lbl.textContent = "saved ✓"; clearTimeout(lbl._h); lbl._h = setTimeout(function () { lbl.textContent = ""; }, 1600); }
      }, 500);
    }
  });

  var palTimer;
  function setTheme(t) {
    S.theme = t; save();
    document.documentElement.className = "theme-" + t;
    var b = $("#themebtn"); if (b) b.innerHTML = icon(t === "dark" ? "sun" : "moon");
  }

  /* ------------------------------------------------------------------ boot */
  function boot() {
    document.documentElement.className = "theme-" + (S.theme || "dark");
    $("#app").innerHTML =
      '<aside id="sidebar"><div class="brand"><div class="brand-row"><div class="brand-logo">Py</div>' +
      '<div><h1>Senior Python · CH</h1><small>Study hub — Bern 2027</small></div></div></div>' +
      '<button class="searchbtn" data-act="pal">' + icon("search") + "<span>Search everything…</span><kbd>⌘K</kbd></button>" +
      '<nav id="nav"></nav>' +
      '<div class="side-foot"><button class="icon-btn" id="themebtn" data-act="theme" title="Toggle theme (t)"></button>' +
      '<a class="icon-btn" href="#/progress" title="Progress">' + icon("chart") + "</a>" +
      '<button class="icon-btn reset-btn" data-act="reset" title="Reset progress — start a fresh run">↺</button>' +
      '<span style="margin-left:auto;font-size:10.5px;color:var(--fg-3)">' + C.meta.docs + " docs · " + fmt(C.meta.words) + " words</span></div></aside>" +
      '<main><div class="topbar"><button class="icon-btn navtoggle" data-act="nav">' + icon("menu") + "</button>" +
      '<div class="crumb" id="crumb"></div><div class="sp"></div>' +
      '<button class="btn sm" data-act="pal">Search <kbd>⌘K</kbd></button></div>' +
      '<div class="view" id="view"></div></main>' +
      '<div class="overlay" id="pal"><div class="palette" onclick="event.stopPropagation()">' +
      '<input id="palq" placeholder="Search ' + C.meta.docs + ' documents — concepts, code, exam questions…" autocomplete="off" spellcheck="false"/>' +
      '<div class="pal-res" id="palres"></div>' +
      '<div class="pal-foot"><span><kbd>↑</kbd><kbd>↓</kbd> navigate</span><span><kbd>↵</kbd> open</span><span><kbd>esc</kbd> close</span><span style="margin-left:auto">searching ' + fmt(C.meta.sections) + " sections</span></div></div></div>" +
      '<div class="overlay" id="zoom" style="align-items:center"></div>' +
      '<div class="toast" id="toast"></div>' +
      '<div id="trail"></div><div id="gltip"></div>';
    setTheme(S.theme || "dark");
    renderNav();
    $("#palq").addEventListener("input", function () { clearTimeout(palTimer); palTimer = setTimeout(runPal, 90); });
    window.addEventListener("hashchange", route);
    route();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
})();
