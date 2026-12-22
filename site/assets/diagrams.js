/* ==========================================================================
   Hand-authored SVG concept diagrams. No CDN, theme-aware via CSS variables.
   Interactivity contract (wired generically in app.js):
     [data-tab="GROUP"][data-val="V"]   -> clickable tab
     [data-panel="GROUP"][data-val="V"] -> shown when that tab is active
   ========================================================================== */
(function () {
  var DEFS =
    '<defs>' +
    '<marker id="ah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">' +
    '<path d="M0 0 L10 5 L0 10 z" fill="var(--fg-3)"/></marker>' +
    '<marker id="ahb" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">' +
    '<path d="M0 0 L10 5 L0 10 z" fill="var(--accent)"/></marker>' +
    '<marker id="ahg" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">' +
    '<path d="M0 0 L10 5 L0 10 z" fill="var(--good)"/></marker>' +
    '<marker id="ahr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">' +
    '<path d="M0 0 L10 5 L0 10 z" fill="var(--bad)"/></marker>' +
    '</defs>';

  function svg(vb, body) {
    return '<svg viewBox="' + vb + '" xmlns="http://www.w3.org/2000/svg" role="img">' + DEFS + body + '</svg>';
  }
  function box(x, y, w, h, label, sub, fill, stroke) {
    var s = '<g><rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="9" fill="' + (fill || 'var(--bg-2)') +
      '" stroke="' + (stroke || 'var(--line-2)') + '" stroke-width="1.3"/>';
    s += '<text class="s-lab" x="' + (x + w / 2) + '" y="' + (y + (sub ? h / 2 - 4 : h / 2 + 4)) + '" text-anchor="middle">' + label + '</text>';
    if (sub) s += '<text class="s-sub" x="' + (x + w / 2) + '" y="' + (y + h / 2 + 13) + '" text-anchor="middle">' + sub + '</text>';
    return s + '</g>';
  }
  function txt(x, y, t, cls, anchor) {
    return '<text class="' + (cls || 's-sub') + '" x="' + x + '" y="' + y + '"' + (anchor ? ' text-anchor="' + anchor + '"' : '') + '>' + t + '</text>';
  }
  function arrow(x1, y1, x2, y2, marker) {
    return '<path d="M' + x1 + ' ' + y1 + ' L' + x2 + ' ' + y2 + '" stroke="var(--fg-3)" stroke-width="1.5" fill="none" marker-end="url(#' + (marker || 'ah') + ')"/>';
  }

  var D = [];

  /* ---------------------------------------------------------------- 1 */
  (function () {
    var levels = [
      ['read-uncommitted', 'Read Uncommitted', [0, 0, 0, 0, 0], 'Postgres never actually gives you this — it silently behaves as Read Committed.'],
      ['read-committed', 'Read Committed', [1, 0, 0, 0, 0], 'PostgreSQL default. Each statement gets a fresh snapshot, so two reads in one transaction can differ.'],
      ['repeatable-read', 'Repeatable Read', [1, 1, 1, 1, 0], 'Postgres implements this as snapshot isolation — stronger than the standard requires: phantoms are also prevented. Write skew still slips through.'],
      ['serializable', 'Serializable', [1, 1, 1, 1, 1], 'SSI: tracks read/write dependencies and aborts transactions that would break serial order. You must be ready to retry on 40001.']
    ];
    var anomalies = ['Dirty read', 'Non-repeatable read', 'Phantom read', 'Lost update', 'Write skew'];
    var body = '';
    // header
    anomalies.forEach(function (a, i) {
      body += '<g transform="translate(' + (250 + i * 108) + ',44) rotate(-22)">' + txt(0, 0, a, 's-sub') + '</g>';
    });
    levels.forEach(function (l, r) {
      var y = 62 + r * 52;
      body += '<g data-tab="iso" data-val="' + l[0] + '" class="svg-i">';
      body += '<rect x="14" y="' + y + '" width="222" height="42" rx="8" fill="var(--bg-2)" stroke="var(--line-2)"/>';
      body += txt(30, y + 26, l[1], 's-lab');
      body += '</g>';
      l[2].forEach(function (v, c) {
        var cx = 250 + c * 108, col = v ? 'var(--good)' : 'var(--bad)';
        body += '<g><rect x="' + (cx - 24) + '" y="' + y + '" width="94" height="42" rx="8" fill="' + (v ? 'color-mix(in srgb,var(--good) 14%,var(--bg-1))' : 'color-mix(in srgb,var(--bad) 12%,var(--bg-1))') + '" stroke="' + col + '" stroke-opacity=".5"/>';
        body += '<text x="' + (cx + 23) + '" y="' + (y + 27) + '" text-anchor="middle" font-size="15" font-weight="700" fill="' + col + '">' + (v ? '✓' : '✕') + '</text></g>';
      });
    });
    body += txt(14, 30, 'prevented ✓ / possible ✕', 's-sub');
    levels.forEach(function (l) {
      body += '<g data-panel="iso" data-val="' + l[0] + '" style="display:none"><rect x="14" y="284" width="770" height="46" rx="8" fill="var(--bg-2)" stroke="var(--accent)" stroke-opacity=".45"/>' +
        '<foreignObject x="26" y="290" width="746" height="40"><div xmlns="http://www.w3.org/1999/xhtml" style="font:12.5px var(--sans);color:var(--fg-2)"><b style="color:var(--fg)">' + l[1] + '</b> — ' + l[3] + '</div></foreignObject></g>';
    });
    D.push({
      id: 'isolation', title: 'Isolation levels vs. anomalies', track: 'week1',
      caption: 'Click a level to see the trap. This grid is the single most likely whiteboard question in your re-test.',
      note: 'Say it as a trade-off: "Postgres defaults to Read Committed, which means every statement sees a new snapshot — so a report doing two reads can produce inconsistent totals. I move to Repeatable Read for reports and Serializable only where an invariant spans rows, because it costs retries."',
      svg: svg('0 0 800 340', body)
    });
  })();

  /* ---------------------------------------------------------------- 2 */
  (function () {
    var b = '';
    b += txt(14, 22, 'One physical table, three row versions — MVCC visibility by (xmin, xmax)', 's-lab');
    var rows = [
      ['id=1  balance=100', 'xmin=100', 'xmax=105', 'dead — deleted by 105', 'var(--bad)'],
      ['id=1  balance=200', 'xmin=105', 'xmax=∞', 'live — visible to T > 105', 'var(--good)'],
      ['id=2  balance=50', 'xmin=90', 'xmax=∞', 'live', 'var(--good)']
    ];
    rows.forEach(function (r, i) {
      var y = 46 + i * 56;
      b += '<rect x="14" y="' + y + '" width="330" height="44" rx="8" fill="var(--bg-2)" stroke="' + r[4] + '" stroke-opacity=".5"/>';
      b += txt(28, y + 20, r[0], 's-mono');
      b += txt(28, y + 36, r[1] + '   ' + r[2], 's-sub');
      b += txt(360, y + 27, r[3], 's-sub');
    });
    b += '<rect x="520" y="46" width="266" height="164" rx="9" fill="var(--bg-1)" stroke="var(--line-2)"/>';
    b += txt(536, 70, 'Snapshot rule', 's-lab');
    b += '<foreignObject x="532" y="80" width="248" height="126"><div xmlns="http://www.w3.org/1999/xhtml" style="font:12px var(--sans);color:var(--fg-2);line-height:1.5">A row is visible if <b>xmin</b> is committed and &lt; my snapshot, and <b>xmax</b> is either empty or not yet committed.<br/><br/><b style="color:var(--fg)">Consequences:</b> readers never block writers; rollback is O(1); dead tuples accumulate → <b>VACUUM</b>, bloat and transaction-ID wraparound.</div></foreignObject>';
    b += arrow(60, 232, 700, 232);
    b += txt(60, 252, 'T100 writes', 's-mono');
    b += txt(250, 252, 'T105 updates (old version marked dead)', 's-mono');
    b += txt(620, 252, 'VACUUM reclaims', 's-mono');
    D.push({
      id: 'mvcc', title: 'MVCC — how Postgres gives you isolation without locks', track: 'week1',
      caption: 'Every UPDATE is an insert + a tombstone. This is why rollback is free and why VACUUM exists.',
      note: 'The senior line: "MVCC is why readers don\'t block writers in Postgres. The cost is that an UPDATE writes a new tuple, so you pay in bloat and index churn — which is why HOT updates and fillfactor matter on hot tables."',
      svg: svg('0 0 800 270', b)
    });
  })();

  /* ---------------------------------------------------------------- 3 */
  (function () {
    var b = '';
    b += '<polygon points="400,40 720,290 80,290" fill="none" stroke="var(--line-2)" stroke-width="1.6"/>';
    b += '<circle cx="400" cy="40" r="7" fill="var(--accent)"/>' + txt(400, 26, 'Consistency (linearizable)', 's-lab', 'middle');
    b += '<circle cx="720" cy="290" r="7" fill="var(--accent)"/>' + txt(716, 312, 'Availability', 's-lab', 'middle');
    b += '<circle cx="80" cy="290" r="7" fill="var(--accent)"/>' + txt(86, 312, 'Partition tolerance', 's-lab', 'middle');
    b += '<text x="252" y="180" class="s-sub" transform="rotate(-38 252 180)">CP — etcd, ZooKeeper, Spanner</text>';
    b += '<text x="548" y="180" class="s-sub" transform="rotate(38 548 180)">AP — Cassandra, DynamoDB</text>';
    b += '<text x="400" y="308" class="s-sub" text-anchor="middle" fill="var(--bad)">"CA" — not a real category in a distributed system</text>';
    b += '<rect x="228" y="120" width="344" height="96" rx="10" fill="var(--bg-1)" stroke="var(--line-2)"/>';
    b += '<foreignObject x="240" y="128" width="322" height="84"><div xmlns="http://www.w3.org/1999/xhtml" style="font:12.3px var(--sans);color:var(--fg-2);line-height:1.5;text-align:center"><b style="color:var(--fg)">PACELC is the useful version</b><br/>if <b>P</b>artition → <b>A</b> or <b>C</b>; <b>E</b>lse → <b>L</b>atency or <b>C</b>onsistency.<br/>Postgres + async replicas = <b style="color:var(--accent)">PC/EL</b></div></foreignObject>';
    D.push({
      id: 'cap', title: 'CAP and PACELC', track: 'week1',
      caption: 'P is not a choice — networks partition. The real question is what you give up when they do, and what you give up when they don\'t.',
      note: 'The trap answer is "pick two". The correct framing: partitions are imposed on you, so the only design decision is C-vs-A during a partition — and PACELC adds the decision you make on every single request when there is no partition at all.',
      svg: svg('0 0 800 330', b)
    });
  })();

  /* ---------------------------------------------------------------- 4 */
  (function () {
    var q = [
      ['a1', 'WHERE a = 1', 'full seek', 'var(--good)', 'Leading column — index seek on a.'],
      ['b2', 'WHERE b = 2', 'unused', 'var(--bad)', 'No leading column. The B-tree is sorted by a first — b is only ordered *within* a value of a.'],
      ['a1c3', 'WHERE a = 1 AND c = 3', 'partial', 'var(--warn)', 'Seeks on a, then filters c inside the index (no seek on c — the gap at b breaks the chain).'],
      ['ag1b2', 'WHERE a > 1 AND b = 2', 'partial', 'var(--warn)', 'Range on a stops the seek. b becomes a filter, not a seek key.'],
      ['abc', 'WHERE a=1 AND b=2 AND c=3', 'full seek', 'var(--good)', 'All three columns used as seek keys — the ideal case.']
    ];
    var b = txt(14, 24, 'CREATE INDEX idx ON t (a, b, c)  — the left-prefix rule', 's-lab');
    b += txt(14, 44, 'Think of a phone book sorted by (last, first, middle). Searching by first name alone is a full scan.', 's-sub');
    q.forEach(function (x, i) {
      var y = 64 + i * 44;
      b += '<g data-tab="lp" data-val="' + x[0] + '" class="svg-i">';
      b += '<rect x="14" y="' + y + '" width="360" height="36" rx="7" fill="var(--bg-2)" stroke="var(--line-2)"/>';
      b += txt(28, y + 23, x[1], 's-mono');
      b += '<rect x="390" y="' + y + '" width="104" height="36" rx="7" fill="color-mix(in srgb,' + x[3] + ' 15%, var(--bg-1))" stroke="' + x[3] + '" stroke-opacity=".55"/>';
      b += '<text x="442" y="' + (y + 23) + '" text-anchor="middle" font-size="12" font-weight="700" fill="' + x[3] + '">' + x[2] + '</text>';
      b += '</g>';
      b += '<g data-panel="lp" data-val="' + x[0] + '" style="display:none"><rect x="512" y="64" width="274" height="216" rx="9" fill="var(--bg-1)" stroke="var(--accent)" stroke-opacity=".45"/>' +
        '<foreignObject x="526" y="76" width="250" height="196"><div xmlns="http://www.w3.org/1999/xhtml" style="font:12.4px var(--sans);color:var(--fg-2);line-height:1.55"><code style="font:11.5px var(--mono);color:var(--accent)">' + x[1] + '</code><br/><br/>' + x[4] + '</div></foreignObject></g>';
    });
    b += '<g data-panel="lp" data-val="__none" style="display:block"><rect x="512" y="64" width="274" height="216" rx="9" fill="var(--bg-1)" stroke="var(--line-2)" stroke-dasharray="4 4"/>' +
      '<foreignObject x="526" y="140" width="250" height="80"><div xmlns="http://www.w3.org/1999/xhtml" style="font:12.4px var(--sans);color:var(--fg-3);text-align:center">Click a predicate →<br/>equality columns before range columns, always.</div></foreignObject></g>';
    D.push({
      id: 'leftprefix', title: 'Composite index — the left-prefix rule', track: 'week1',
      caption: 'Interactive: click each predicate. Equality before range; a range stops the seek chain.',
      note: 'Also worth saying: a function on the column (`WHERE date(created_at) = X`) defeats the index unless you build an expression index — rewrite to a half-open range instead.',
      svg: svg('0 0 800 296', b)
    });
  })();

  /* ---------------------------------------------------------------- 5 */
  (function () {
    var b = '';
    b += '<rect x="14" y="14" width="772" height="120" rx="10" fill="var(--code-bg)" stroke="var(--line-2)"/>';
    b += '<text x="30" y="44" class="s-mono" font-size="12.5">Nested Loop  (cost=0.43..8821.12 <tspan fill="var(--warn)" font-weight="700">rows=4</tspan> width=64)</text>';
    b += '<text x="30" y="66" class="s-mono" font-size="12.5">             (actual time=0.21..38214.6 <tspan fill="var(--bad)" font-weight="700">rows=1204331</tspan> loops=1)</text>';
    b += '<text x="30" y="88" class="s-mono" font-size="12.5">  -&gt;  Seq Scan on customers  (rows=48210)  <tspan fill="var(--fg-3)">Rows Removed by Filter: 951790</tspan></text>';
    b += '<text x="30" y="110" class="s-mono" font-size="12.5">  -&gt;  Index Scan using idx_orders_cust  (actual time=0.24..0.78 rows=25 <tspan fill="var(--bad)" font-weight="700">loops=48210</tspan>)</text>';
    var pts = [
      ['estimate vs reality', 'rows=4 estimated, 1,204,331 actual — a 300,000× misestimate. This is the strongest signal the planner chose the wrong join.', 'var(--bad)'],
      ['loops multiply', 'Inner node cost = per-loop time × loops: 0.78 ms × 48,210 ≈ 37.6 s. Always multiply — `actual time` is per loop.', 'var(--warn)'],
      ['rows removed by filter', 'The engine read 1M rows to throw away 951,790. Missing or unusable index on the filter column.', 'var(--info)'],
      ['the fix', 'Index on customers(region); index on orders(customer_id, created_at) so the range is covered. Then ANALYZE — bad stats cause bad estimates.', 'var(--good)']
    ];
    pts.forEach(function (p, i) {
      var y = 150 + i * 62;
      b += '<rect x="14" y="' + y + '" width="772" height="52" rx="8" fill="var(--bg-1)" stroke="' + p[2] + '" stroke-opacity=".45"/>';
      b += '<rect x="14" y="' + y + '" width="4" height="52" rx="2" fill="' + p[2] + '"/>';
      b += txt(32, y + 21, p[0].toUpperCase(), 's-lab');
      b += '<foreignObject x="30" y="' + (y + 26) + '" width="740" height="26"><div xmlns="http://www.w3.org/1999/xhtml" style="font:12.2px var(--sans);color:var(--fg-2)">' + p[1] + '</div></foreignObject>';
    });
    D.push({
      id: 'explain', title: 'Reading an EXPLAIN ANALYZE plan', track: 'week1',
      caption: 'The interviewer explicitly assigned this. Four things to say, in this order, out loud.',
      note: 'Order of attack when reading any plan: (1) compare estimated vs actual rows, (2) multiply per-loop times by loops, (3) look for Rows Removed by Filter, (4) find the deepest node where the two diverge — that is your root cause.',
      svg: svg('0 0 800 404', b)
    });
  })();

  /* ---------------------------------------------------------------- 6 */
  (function () {
    var modes = {
      thread: ['Threads (CPU-bound)', [['T1', 0, 60], ['T2', 60, 60], ['T1', 120, 60], ['T2', 180, 60], ['T1', 240, 60], ['T2', 300, 60]],
        'Only one thread holds the GIL at a time. Total work is unchanged and you paid for context switches — this is why CPU-bound threading is *slower* than serial.'],
      threadio: ['Threads (I/O-bound)', [['T1 cpu', 0, 40], ['T2 cpu', 40, 40], ['T1 wait', 80, 140], ['T2 wait', 80, 140], ['T1 cpu', 230, 40], ['T2 cpu', 270, 40]],
        'The GIL is *released* around blocking I/O, so waits overlap. Threading is a genuine win here — this is the answer the interviewer wanted.'],
      proc: ['Processes', [['P1', 0, 180], ['P2', 0, 180], ['P3', 0, 180], ['P4', 0, 180]],
        'Each process has its own interpreter and its own GIL → true parallelism on multiple cores. Cost: ~10–50 MB per process and pickling across the boundary.'],
      async: ['asyncio', [['coro A', 0, 30], ['coro B', 30, 30], ['coro C', 60, 30], ['await…', 90, 130], ['resume A/B/C', 220, 70]],
        'One thread, one stack, cooperative scheduling. Thousands of concurrent sockets at ~KB each — but one blocking call freezes the whole loop.']
    };
    var b = '';
    var keys = Object.keys(modes);
    keys.forEach(function (k, i) {
      var x = 14 + i * 196;
      b += '<g data-tab="gil" data-val="' + k + '" class="svg-i"><rect x="' + x + '" y="14" width="186" height="34" rx="8" fill="var(--bg-2)" stroke="var(--line-2)"/>' +
        '<text x="' + (x + 93) + '" y="36" text-anchor="middle" class="s-lab">' + modes[k][0] + '</text></g>';
    });
    keys.forEach(function (k) {
      var m = modes[k], p = '<g data-panel="gil" data-val="' + k + '" style="display:none">';
      p += '<rect x="14" y="64" width="772" height="150" rx="10" fill="var(--bg-1)" stroke="var(--line-2)"/>';
      var lanes = [];
      m[1].forEach(function (s) { if (lanes.indexOf(s[0]) < 0) lanes.push(s[0]); });
      m[1].forEach(function (s) {
        var lane = lanes.indexOf(s[0]), y = 84 + lane * Math.min(30, 120 / lanes.length);
        var w = s[2] * 1.55, x = 110 + s[1] * 1.55;
        var isWait = /wait|await/.test(s[0]);
        p += '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="20" rx="5" fill="' + (isWait ? 'var(--bg-3)' : 'var(--accent)') + '" opacity="' + (isWait ? '.9' : '.85') + '"' + (isWait ? ' stroke="var(--line-2)" stroke-dasharray="3 3"' : '') + '/>';
      });
      lanes.forEach(function (l, i) {
        p += txt(26, 99 + i * Math.min(30, 120 / lanes.length), l, 's-mono');
      });
      p += txt(110, 206, 'time →', 's-sub');
      p += '<foreignObject x="14" y="222" width="772" height="56"><div xmlns="http://www.w3.org/1999/xhtml" style="font:12.6px var(--sans);color:var(--fg-2);line-height:1.5">' + m[2] + '</div></foreignObject>';
      b += p + '</g>';
    });
    D.push({
      id: 'gil', title: 'The GIL — threads vs processes vs asyncio', track: 'week2',
      caption: 'The flagged weakness: "struggled a bit when explaining about multi-threading." Click each mode.',
      note: 'One-sentence version: "The GIL means one thread executes Python bytecode at a time, so threads help for I/O — where the GIL is released — and hurt for CPU work, where you want processes. asyncio is the same single-thread constraint but with explicit yield points and far cheaper per-task memory."',
      svg: svg('0 0 800 282', b)
    });
  })();

  /* ---------------------------------------------------------------- 7 */
  (function () {
    var b = '';
    b += '<circle cx="200" cy="150" r="104" fill="none" stroke="var(--line-2)" stroke-width="2" stroke-dasharray="6 5"/>';
    b += txt(200, 148, 'Event loop', 's-lab', 'middle');
    b += txt(200, 166, 'single thread', 's-sub', 'middle');
    var nodes = [['Ready queue', 200, 30], ['selector / epoll', 304, 150], ['callbacks', 200, 270], ['timers (call_later)', 96, 150]];
    nodes.forEach(function (n) {
      b += '<g><rect x="' + (n[1] - 76) + '" y="' + (n[2] - 17) + '" width="152" height="34" rx="17" fill="var(--bg-2)" stroke="var(--accent)" stroke-opacity=".5"/>' +
        '<text x="' + n[1] + '" y="' + (n[2] + 5) + '" text-anchor="middle" class="s-lab">' + n[0] + '</text></g>';
    });
    b += '<path d="M276 60 A 130 130 0 0 1 276 240" class="s-line" marker-end="url(#ahb)" stroke="var(--accent)"/>';
    b += '<path d="M124 240 A 130 130 0 0 1 124 60" class="s-line" marker-end="url(#ahb)" stroke="var(--accent)"/>';
    var rules = [
      ['await = yield point', 'Control returns to the loop only at an await. No await, no concurrency.'],
      ['one blocking call kills it', 'time.sleep, requests, heavy CPU → the whole loop stalls. Use run_in_executor / asyncio.to_thread.'],
      ['gather vs TaskGroup', 'gather(return_exceptions=False) leaves siblings running on failure; TaskGroup (3.11+) cancels them — prefer it.'],
      ['"two event loops"', 'asyncio.run() inside a running loop raises. Nested/library loops → use the running loop or anyio.']
    ];
    rules.forEach(function (r, i) {
      var y = 30 + i * 66;
      b += '<rect x="392" y="' + y + '" width="394" height="56" rx="9" fill="var(--bg-1)" stroke="var(--line-2)"/>';
      b += txt(408, y + 22, r[0], 's-lab');
      b += '<foreignObject x="404" y="' + (y + 26) + '" width="376" height="30"><div xmlns="http://www.w3.org/1999/xhtml" style="font:11.8px var(--sans);color:var(--fg-3);line-height:1.4">' + r[1] + '</div></foreignObject>';
    });
    D.push({
      id: 'eventloop', title: 'The asyncio event loop', track: 'week2',
      caption: 'What actually happens between two awaits.',
      note: 'Interview framing: "A coroutine is a state machine the loop resumes at each await. Concurrency comes from the loop having something else ready while one task waits on the selector — there is no parallelism, and any synchronous blocking call inside a coroutine is a production incident waiting to happen."',
      svg: svg('0 0 800 300', b)
    });
  })();

  /* ---------------------------------------------------------------- 8 */
  (function () {
    var b = '';
    b += box(14, 20, 220, 190, '', '', 'var(--bg-1)', 'var(--line-2)');
    b += txt(30, 44, 'Reference counting', 's-lab');
    b += '<foreignObject x="26" y="52" width="198" height="152"><div xmlns="http://www.w3.org/1999/xhtml" style="font:11.9px var(--sans);color:var(--fg-2);line-height:1.5">Every object carries <code style="font-family:var(--mono)">ob_refcnt</code>. It hits 0 → freed <b>immediately</b> and deterministically.<br/><br/><b style="color:var(--fg)">Cheap, predictable, and cannot free cycles.</b></div></foreignObject>';
    b += arrow(240, 112, 282, 112);
    b += box(288, 20, 226, 190, '', '', 'var(--bg-1)', 'var(--line-2)');
    b += txt(304, 44, 'Generational GC', 's-lab');
    ['gen 0 — young, collected often', 'gen 1 — survivors', 'gen 2 — long-lived, rare sweeps'].forEach(function (g, i) {
      var y = 60 + i * 44;
      b += '<rect x="300" y="' + y + '" width="202" height="36" rx="7" fill="var(--bg-2)" stroke="var(--accent)" stroke-opacity="' + (0.6 - i * 0.15) + '"/>';
      b += '<foreignObject x="308" y="' + (y + 5) + '" width="188" height="30"><div xmlns="http://www.w3.org/1999/xhtml" style="font:11.5px var(--sans);color:var(--fg-2)">' + g + '</div></foreignObject>';
    });
    b += arrow(520, 112, 562, 112);
    b += box(568, 20, 218, 190, '', '', 'var(--bg-1)', 'var(--line-2)');
    b += txt(584, 44, 'Allocator layers', 's-lab');
    ['arena (256 KB, mmap)', 'pool (4 KB, one size class)', 'block (≤512 B → pymalloc)', '>512 B → libc malloc'].forEach(function (g, i) {
      var y = 56 + i * 38;
      b += '<rect x="' + (580 + i * 6) + '" y="' + y + '" width="' + (194 - i * 12) + '" height="30" rx="6" fill="var(--bg-2)" stroke="var(--line-2)"/>';
      b += '<foreignObject x="' + (588 + i * 6) + '" y="' + (y + 4) + '" width="' + (180 - i * 12) + '" height="26"><div xmlns="http://www.w3.org/1999/xhtml" style="font:11px var(--mono);color:var(--fg-2)">' + g + '</div></foreignObject>';
    });
    b += '<rect x="14" y="226" width="772" height="60" rx="9" fill="color-mix(in srgb,var(--warn) 9%,var(--bg-1))" stroke="var(--warn)" stroke-opacity=".45"/>';
    b += '<foreignObject x="28" y="234" width="748" height="52"><div xmlns="http://www.w3.org/1999/xhtml" style="font:12.3px var(--sans);color:var(--fg-2);line-height:1.5"><b style="color:var(--fg)">The senior detail:</b> freeing memory in Python does not necessarily return it to the OS. Empty pools return to the arena, and only a fully-empty arena is unmapped — which is why a long-running worker\'s RSS plateaus high after a spike. Fragmentation, not a leak. Mitigations: process-per-batch, <code style="font-family:var(--mono)">__slots__</code>, or moving bulk data into numpy/arrays outside the object model.</div></foreignObject>';
    D.push({
      id: 'memory', title: 'CPython memory management', track: 'deep',
      caption: 'Refcounting + cycle collector + a three-tier allocator — and why RSS never comes back down.',
      note: 'If they push further: `sys.getrefcount` is inflated by one because the argument itself is a reference; `gc.freeze()` before forking keeps copy-on-write pages shared; weakref breaks cycles without disabling the collector.',
      svg: svg('0 0 800 296', b)
    });
  })();

  /* ---------------------------------------------------------------- 9 */
  (function () {
    var b = '';
    function hexPath(cx, cy, r) {
      var p = [];
      for (var i = 0; i < 6; i++) {
        var a = Math.PI / 180 * (60 * i - 30);
        p.push((cx + r * Math.cos(a)).toFixed(1) + ' ' + (cy + r * Math.sin(a)).toFixed(1));
      }
      return 'M' + p.join(' L') + ' Z';
    }
    b += '<path d="' + hexPath(400, 165, 132) + '" fill="color-mix(in srgb,var(--accent-2) 12%,var(--bg-1))" stroke="var(--accent-2)" stroke-width="1.6"/>';
    b += '<path d="' + hexPath(400, 165, 84) + '" fill="var(--bg-2)" stroke="var(--accent)" stroke-width="1.4"/>';
    b += txt(400, 158, 'Domain model', 's-lab', 'middle');
    b += txt(400, 176, 'entities · value objects · aggregates', 's-sub', 'middle');
    b += txt(400, 74, 'Application (use cases)', 's-sub', 'middle');
    var left = [['REST / CLI', 68], ['Message consumer', 118], ['Scheduler', 168]];
    var right = [['Postgres repo', 68], ['Payment gateway', 118], ['Event publisher', 168]];
    left.forEach(function (l) {
      b += '<rect x="14" y="' + l[1] + '" width="150" height="36" rx="8" fill="var(--bg-2)" stroke="var(--good)" stroke-opacity=".55"/>';
      b += '<text x="89" y="' + (l[1] + 22) + '" text-anchor="middle" class="s-lab" font-size="11.5">' + l[0] + '</text>';
      b += arrow(168, l[1] + 18, 268, 165, 'ahg');
    });
    right.forEach(function (l) {
      b += '<rect x="636" y="' + l[1] + '" width="150" height="36" rx="8" fill="var(--bg-2)" stroke="var(--info)" stroke-opacity=".55"/>';
      b += '<text x="711" y="' + (l[1] + 22) + '" text-anchor="middle" class="s-lab" font-size="11.5">' + l[0] + '</text>';
      b += arrow(632, l[1] + 18, 534, 165);
    });
    b += txt(89, 56, 'DRIVING (primary) adapters', 's-sub', 'middle');
    b += txt(711, 56, 'DRIVEN (secondary) adapters', 's-sub', 'middle');
    b += '<rect x="14" y="238" width="772" height="66" rx="9" fill="var(--bg-1)" stroke="var(--line-2)"/>';
    b += '<foreignObject x="28" y="246" width="748" height="58"><div xmlns="http://www.w3.org/1999/xhtml" style="font:12.3px var(--sans);color:var(--fg-2);line-height:1.5"><b style="color:var(--fg)">The dependency rule:</b> source-code dependencies point <i>inwards</i> only. A port is an interface <b>owned by the domain</b>; the adapter implementing it lives outside and is injected at composition time. If your domain imports <code style="font-family:var(--mono)">psycopg</code> or <code style="font-family:var(--mono)">boto3</code>, the architecture is decorative. Test: can you run every domain test with zero I/O?</div></foreignObject>';
    D.push({
      id: 'hexagonal', title: 'Hexagonal architecture — ports and adapters', track: 'week5',
      caption: 'Your CV claims this. Expect it probed three follow-ups deep.',
      note: 'Difference to state cleanly: Hexagonal is about symmetry (driving vs driven sides); Onion is about concentric layers; Clean adds the use-case/entity split and the interface-adapter ring. All three encode the same dependency rule — the differences are vocabulary, not structure.',
      svg: svg('0 0 800 314', b)
    });
  })();

  /* ---------------------------------------------------------------- 10 */
  (function () {
    var b = '';
    b += '<rect x="14" y="20" width="368" height="228" rx="12" fill="var(--bg-1)" stroke="var(--accent)" stroke-opacity=".5" stroke-dasharray="6 4"/>';
    b += txt(30, 44, 'Payment aggregate  ·  consistency boundary', 's-lab');
    b += box(34, 60, 328, 46, 'Payment  (aggregate root)', 'the only object the outside may hold a reference to', 'var(--bg-2)', 'var(--accent)');
    b += box(34, 116, 156, 44, 'Money (VO)', 'immutable, self-validating');
    b += box(206, 116, 156, 44, 'Capture[] ', 'child entities');
    b += box(34, 170, 328, 44, 'invariant: Σ captures ≤ authorized amount', 'enforced inside the boundary, in one transaction', 'color-mix(in srgb,var(--good) 10%,var(--bg-2))', 'var(--good)');
    b += '<rect x="418" y="20" width="368" height="228" rx="12" fill="var(--bg-1)" stroke="var(--line-2)"/>';
    b += txt(434, 44, 'Outside the boundary', 's-lab');
    b += box(438, 60, 328, 44, 'Merchant  →  referenced by ID only', 'never by object reference — that couples lifecycles');
    b += box(438, 114, 328, 44, 'Ledger entry  →  eventual consistency', 'reacts to PaymentCaptured domain event');
    b += box(438, 168, 328, 46, 'rule: one aggregate per transaction', 'more than one = distributed-transaction problem in disguise', 'color-mix(in srgb,var(--warn) 10%,var(--bg-2))', 'var(--warn)');
    b += arrow(382, 84, 434, 84);
    b += '<path d="M198 214 C 198 268, 600 268, 600 214" stroke="var(--accent-2)" stroke-width="1.5" fill="none" marker-end="url(#ah)"/>';
    b += txt(400, 272, 'domain event crosses the boundary — asynchronously', 's-sub', 'middle');
    D.push({
      id: 'aggregate', title: 'DDD aggregates — the consistency boundary', track: 'week5',
      caption: 'Named in your plan as one of the seven answers "with your name on it".',
      note: 'Definition to deliver verbatim: "An aggregate is a cluster of objects treated as one unit for data changes, with a root that is the only entry point and is responsible for its invariants. The rule of one aggregate per transaction exists because the aggregate *is* the transactional boundary — needing two in one transaction means the boundary is drawn wrong."',
      svg: svg('0 0 800 290', b)
    });
  })();

  /* ---------------------------------------------------------------- 11 */
  (function () {
    var b = '';
    var layers = [['FROM python:3.12-slim', 'base image — cached forever', 'var(--line-2)'],
    ['COPY requirements.txt .', 'changes rarely → cache hit', 'var(--good)'],
    ['RUN pip install -r requirements.txt', 'the expensive layer — keep it above your source', 'var(--good)'],
    ['COPY . /app', 'changes every commit → invalidates everything below', 'var(--warn)'],
    ['CMD ["python","main.py"]', 'metadata only, no layer content', 'var(--line-2)']];
    layers.forEach(function (l, i) {
      var y = 32 + i * 44;
      b += '<rect x="14" y="' + y + '" width="440" height="36" rx="7" fill="var(--bg-2)" stroke="' + l[2] + '" stroke-opacity=".6"/>';
      b += txt(28, y + 22, l[0], 's-mono');
      b += txt(470, y + 22, l[1], 's-sub');
    });
    b += '<rect x="14" y="256" width="440" height="40" rx="7" fill="color-mix(in srgb,var(--accent) 14%,var(--bg-1))" stroke="var(--accent)"/>';
    b += txt(28, 280, 'container writable layer (copy-on-write, dies with the container)', 's-lab');
    b += txt(470, 280, 'this is the image/container distinction', 's-sub');
    b += '<rect x="14" y="308" width="772" height="52" rx="9" fill="var(--bg-1)" stroke="var(--line-2)"/>';
    b += '<foreignObject x="28" y="314" width="748" height="46"><div xmlns="http://www.w3.org/1999/xhtml" style="font:12.2px var(--sans);color:var(--fg-2);line-height:1.5"><b style="color:var(--fg)">Containers are not small VMs.</b> A VM virtualises hardware and runs its own kernel; a container is a process on the host kernel, isolated by <b>namespaces</b> (what it can see: pid, net, mnt, uts, ipc, user) and limited by <b>cgroups</b> (what it can use: cpu, memory, io). That one sentence is the whole answer to "containerization vs virtualization".</div></foreignObject>';
    D.push({
      id: 'docker', title: 'Docker layers, cache order, and what isolation actually is', track: 'week3',
      caption: 'Scored 1/4. The cache-ordering answer plus namespaces/cgroups is most of the recovery.',
      note: 'Add the security items: never bake secrets into ENV (they persist in the image history), run as a non-root USER, use multi-stage builds so the compiler toolchain never reaches production, and pin the base tag by digest.',
      svg: svg('0 0 800 370', b)
    });
  })();

  /* ---------------------------------------------------------------- 12 */
  (function () {
    var b = '';
    var st = [['commit', 'var(--fg-3)'], ['lint + type', 'var(--info)'], ['unit', 'var(--info)'], ['build image', 'var(--accent)'],
    ['integration', 'var(--info)'], ['scan', 'var(--warn)'], ['deploy staging', 'var(--accent)'], ['smoke', 'var(--info)'], ['deploy prod', 'var(--good)']];
    st.forEach(function (s, i) {
      var x = 14 + i * 87;
      b += '<rect x="' + x + '" y="34" width="76" height="42" rx="8" fill="var(--bg-2)" stroke="' + s[1] + '" stroke-opacity=".6"/>';
      b += '<foreignObject x="' + (x + 4) + '" y="42" width="68" height="34"><div xmlns="http://www.w3.org/1999/xhtml" style="font:10.8px var(--sans);color:var(--fg);text-align:center;line-height:1.25">' + s[0] + '</div></foreignObject>';
      if (i < st.length - 1) b += arrow(x + 78, 55, x + 85, 55);
    });
    b += txt(14, 24, 'The pipeline — fail fast, cheapest checks first', 's-lab');
    var strat = [
      ['Blue / green', 'Two full environments, flip the router. Instant rollback, 2× infrastructure cost during the switch.'],
      ['Canary', 'Route 1% → 10% → 100%, gated on error rate and latency SLO. Needs real observability to be meaningful.'],
      ['Rolling', 'Replace instances batch by batch. Cheapest, but two versions coexist — your API and schema must tolerate it.'],
      ['Feature flag', 'Deploy ≠ release. Ship dark, enable per cohort, kill without a rollback. The debt is flag cleanup.']
    ];
    strat.forEach(function (s, i) {
      var x = 14 + (i % 2) * 392, y = 106 + Math.floor(i / 2) * 84;
      b += '<rect x="' + x + '" y="' + y + '" width="378" height="72" rx="9" fill="var(--bg-1)" stroke="var(--line-2)"/>';
      b += txt(x + 16, y + 24, s[0], 's-lab');
      b += '<foreignObject x="' + (x + 12) + '" y="' + (y + 30) + '" width="356" height="42"><div xmlns="http://www.w3.org/1999/xhtml" style="font:11.8px var(--sans);color:var(--fg-3);line-height:1.42">' + s[1] + '</div></foreignObject>';
    });
    b += '<rect x="14" y="278" width="772" height="46" rx="9" fill="color-mix(in srgb,var(--good) 9%,var(--bg-1))" stroke="var(--good)" stroke-opacity=".4"/>';
    b += '<foreignObject x="28" y="286" width="748" height="40"><div xmlns="http://www.w3.org/1999/xhtml" style="font:12.2px var(--sans);color:var(--fg-2);line-height:1.45"><b style="color:var(--fg)">Expand / contract for schema changes:</b> add the new column nullable → dual-write → backfill → switch reads → drop the old. Every step is independently deployable and reversible. This is the answer that shows you have actually shipped migrations.</div></foreignObject>';
    D.push({
      id: 'cicd', title: 'CI/CD pipeline and release strategies', track: 'week3',
      caption: 'Order the stages by cost, then name the four release strategies and their trade-offs.',
      note: 'GitHub Actions specifics worth naming: OIDC federation instead of long-lived AWS keys, `permissions:` least-privilege at the job level, concurrency groups to cancel superseded runs, and pinning third-party actions to a commit SHA.',
      svg: svg('0 0 800 334', b)
    });
  })();

  /* ---------------------------------------------------------------- 13 */
  (function () {
    var b = '';
    b += txt(14, 24, 'TCP three-way handshake', 's-lab');
    b += '<line x1="120" y1="36" x2="120" y2="210" stroke="var(--line-2)"/><line x1="330" y1="36" x2="330" y2="210" stroke="var(--line-2)"/>';
    b += txt(120, 226, 'client', 's-sub', 'middle') + txt(330, 226, 'server', 's-sub', 'middle');
    [['SYN  seq=x', 60, 1], ['SYN-ACK  seq=y ack=x+1', 105, -1], ['ACK  ack=y+1', 150, 1], ['data', 186, 1]].forEach(function (m) {
      var x1 = m[2] > 0 ? 122 : 328, x2 = m[2] > 0 ? 328 : 122;
      b += arrow(x1, m[1], x2, m[1] + 12, 'ahb');
      b += txt(225, m[1] - 4, m[0], 's-mono', 'middle');
    });
    b += txt(430, 24, 'TLS 1.3 handshake — 1 RTT', 's-lab');
    b += '<line x1="500" y1="36" x2="500" y2="210" stroke="var(--line-2)"/><line x1="720" y1="36" x2="720" y2="210" stroke="var(--line-2)"/>';
    b += txt(500, 226, 'client', 's-sub', 'middle') + txt(720, 226, 'server', 's-sub', 'middle');
    [['ClientHello + key share', 60, 1], ['ServerHello + cert + Finished', 108, -1], ['Finished + app data', 158, 1]].forEach(function (m) {
      var x1 = m[2] > 0 ? 502 : 718, x2 = m[2] > 0 ? 718 : 502;
      b += arrow(x1, m[1], x2, m[1] + 12, 'ahg');
      b += txt(610, m[1] - 4, m[0], 's-mono', 'middle');
    });
    b += '<rect x="14" y="244" width="772" height="60" rx="9" fill="var(--bg-1)" stroke="var(--line-2)"/>';
    b += '<foreignObject x="28" y="250" width="748" height="54"><div xmlns="http://www.w3.org/1999/xhtml" style="font:12.2px var(--sans);color:var(--fg-2);line-height:1.5"><b style="color:var(--fg)">Say the consequences, not the packets:</b> TCP costs 1 RTT before any byte moves — which is why connection pooling and keep-alive matter more than any micro-optimisation. TLS 1.3 folded the old 2-RTT handshake into 1 (0-RTT on resumption, at the cost of replay exposure for non-idempotent requests). QUIC merges transport and crypto into a single handshake over UDP and fixes head-of-line blocking, which TCP cannot — the loss of one segment stalls every multiplexed HTTP/2 stream on that connection.</div></foreignObject>';
    D.push({
      id: 'handshakes', title: 'TCP and TLS handshakes', track: 'tooling',
      caption: 'Networks was never tested — the plan flags it as likely to appear next round.',
      note: 'The common follow-up is TIME_WAIT: the side that closes first holds the socket for 2×MSL so delayed duplicates cannot be delivered to a new connection with the same tuple. It is correct behaviour, not a leak — fix it with connection reuse, not by disabling it.',
      svg: svg('0 0 800 314', b)
    });
  })();

  /* ---------------------------------------------------------------- 14 */
  (function () {
    var b = '';
    b += txt(14, 24, 'Queue (SQS) — competing consumers, work is divided', 's-lab');
    b += box(14, 36, 120, 40, 'Producer');
    b += box(180, 36, 140, 40, 'Queue', 'one delivery per message');
    b += arrow(138, 56, 176, 56);
    [0, 1, 2].forEach(function (i) {
      b += box(370, 20 + i * 44, 120, 36, 'Worker ' + (i + 1));
      b += arrow(324, 56, 366, 38 + i * 44);
    });
    b += '<rect x="510" y="20" width="276" height="124" rx="9" fill="var(--bg-1)" stroke="var(--line-2)"/>';
    b += '<foreignObject x="524" y="28" width="252" height="112"><div xmlns="http://www.w3.org/1999/xhtml" style="font:11.9px var(--sans);color:var(--fg-2);line-height:1.5">Scaling a queue = adding consumers. Ordering is lost unless you use a FIFO queue with message-group IDs, and at-least-once delivery makes <b style="color:var(--fg)">idempotent handlers non-negotiable</b> — a visibility-timeout expiry redelivers a message you are still processing.</div></foreignObject>';
    b += txt(14, 186, 'Pub/Sub (SNS, Kafka topic) — fan-out, every subscriber gets a copy', 's-lab');
    b += box(14, 198, 120, 40, 'Publisher');
    b += box(180, 198, 140, 40, 'Topic', 'broadcast');
    b += arrow(138, 218, 176, 218);
    ['Email svc', 'Analytics', 'Ledger'].forEach(function (n, i) {
      b += box(370, 182 + i * 44, 120, 36, n);
      b += arrow(324, 218, 366, 200 + i * 44, 'ahb');
    });
    b += '<rect x="510" y="182" width="276" height="124" rx="9" fill="var(--bg-1)" stroke="var(--accent)" stroke-opacity=".45"/>';
    b += '<foreignObject x="524" y="190" width="252" height="112"><div xmlns="http://www.w3.org/1999/xhtml" style="font:11.9px var(--sans);color:var(--fg-2);line-height:1.5"><b style="color:var(--fg)">The gap the interviewer flagged.</b> Publisher and subscriber are decoupled in time, identity and count. For independent retry per consumer, fan out SNS → one SQS queue per consumer, each with its own DLQ. Kafka differs: a durable, replayable log with consumer-group offsets, not fire-and-forget.</div></foreignObject>';
    D.push({
      id: 'pubsub', title: 'Queue vs Pub/Sub — the flagged architecture gap', track: 'week4',
      caption: '"Minor gaps about the Publisher/Subscriber model." This is the diagram to be able to draw cold.',
      note: 'Have the concrete pattern ready: SNS topic → SQS queue per consumer → DLQ after N receives, each consumer retrying independently. Then name the delivery semantics: at-most-once, at-least-once (+ idempotency key), and why exactly-once is an end-to-end illusion built from at-least-once plus deduplication.',
      svg: svg('0 0 800 316', b)
    });
  })();

  /* ---------------------------------------------------------------- 15 */
  (function () {
    var b = '';
    var tiers = [['E2E', 6, 'var(--bad)', 'slow, brittle, highest confidence — a handful of critical journeys'],
    ['Integration', 24, 'var(--warn)', 'real DB, real broker, testcontainers — where the actual bugs live'],
    ['Unit', 70, 'var(--good)', 'fast, isolated, thousands of them — but they cannot prove the system works']];
    var y = 30;
    tiers.forEach(function (t, i) {
      var w = 120 + i * 150, x = 260 - w / 2 + 40;
      b += '<path d="M' + x + ' ' + y + ' L' + (x + w) + ' ' + y + ' L' + (x + w + 74) + ' ' + (y + 74) + ' L' + (x - 74) + ' ' + (y + 74) + ' Z" fill="color-mix(in srgb,' + t[2] + ' 15%,var(--bg-1))" stroke="' + t[2] + '" stroke-opacity=".6"/>';
      b += '<text x="300" y="' + (y + 44) + '" text-anchor="middle" class="s-lab">' + t[0] + ' · ' + t[1] + '%</text>';
      b += txt(560, y + 40, t[3], 's-sub');
      y += 82;
    });
    b += '<rect x="14" y="286" width="772" height="60" rx="9" fill="var(--bg-1)" stroke="var(--line-2)"/>';
    b += '<foreignObject x="28" y="292" width="748" height="54"><div xmlns="http://www.w3.org/1999/xhtml" style="font:12.2px var(--sans);color:var(--fg-2);line-height:1.5"><b style="color:var(--fg)">Coverage is the question they did not get to reach — have the opinion ready:</b> line coverage measures which lines executed, not which behaviours are verified; 100% coverage with no assertions is possible. Use it as a <i>ratchet</i> (never go down) and a leak detector for untested modules, not as a target. Mutation testing answers the question coverage pretends to.</div></foreignObject>';
    D.push({
      id: 'pyramid', title: 'The testing pyramid — and the coverage opinion', track: 'week4',
      caption: 'Testing scored 3/4 with "coverage and integration cases not reached". Reach them first this time.',
      note: 'Mock at the boundary you own, never deep inside the domain — mocking what you do not own couples your tests to someone else\'s API shape. For anything with I/O, prefer a real dependency in a container over a mock.',
      svg: svg('0 0 800 356', b)
    });
  })();

  /* ---------------------------------------------------------------- 16 */
  (function () {
    var b = '';
    var q = [['QoS 0', 'at most once', ['PUBLISH →'], 'Fire and forget. No ack, no retry, no storage. Telemetry where the next reading supersedes this one.', 'var(--fg-3)'],
    ['QoS 1', 'at least once', ['PUBLISH →', '← PUBACK'], 'Guaranteed delivery, possible duplicates (DUP flag on resend). The default you should reach for — pair it with an idempotent handler.', 'var(--good)'],
    ['QoS 2', 'exactly once', ['PUBLISH →', '← PUBREC', 'PUBREL →', '← PUBCOMP'], 'Four-packet flow. Genuinely exactly-once at the protocol level, at 2 round trips — reserve it for a payment capture, not a heartbeat.', 'var(--accent)']];
    q.forEach(function (x, i) {
      var y = 20 + i * 104;
      b += '<rect x="14" y="' + y + '" width="772" height="92" rx="10" fill="var(--bg-1)" stroke="' + x[4] + '" stroke-opacity=".5"/>';
      b += txt(30, y + 26, x[0] + '  —  ' + x[1], 's-lab');
      x[2].forEach(function (p, k) {
        b += '<rect x="' + (30 + k * 118) + '" y="' + (y + 38) + '" width="108" height="26" rx="6" fill="var(--bg-2)" stroke="var(--line-2)"/>';
        b += '<text x="' + (84 + k * 118) + '" y="' + (y + 55) + '" text-anchor="middle" class="s-mono" font-size="10.5">' + p + '</text>';
      });
      b += '<foreignObject x="30" y="' + (y + 66) + '" width="740" height="26"><div xmlns="http://www.w3.org/1999/xhtml" style="font:11.9px var(--sans);color:var(--fg-3)">' + x[3] + '</div></foreignObject>';
    });
    b += '<rect x="14" y="332" width="772" height="56" rx="9" fill="color-mix(in srgb,var(--warn) 9%,var(--bg-1))" stroke="var(--warn)" stroke-opacity=".45"/>';
    b += '<foreignObject x="28" y="338" width="748" height="50"><div xmlns="http://www.w3.org/1999/xhtml" style="font:12.2px var(--sans);color:var(--fg-2);line-height:1.45"><b style="color:var(--fg)">Why this one matters most for you:</b> AWS IoT Core is an MQTT broker, and your CV says you architect POS payment workflows on it. Have ready: <b>retained message</b> (last known state for new subscribers), <b>Last Will and Testament</b> (the broker publishes on ungraceful disconnect — how you detect a terminal that lost power mid-transaction), and <b>clean session = false</b> (queued QoS 1/2 messages survive the disconnect).</div></foreignObject>';
    D.push({
      id: 'mqtt', title: 'MQTT QoS levels — your daily protocol', track: 'tooling',
      caption: 'The plan calls this "plausibly worth two full bands on the Cloud score by itself".',
      note: 'The scenario question to rehearse: a POS terminal loses power between authorization and capture. Answer with QoS 1 + idempotency key on the capture, LWT to mark the terminal offline, persistent session so the queued capture is redelivered on reconnect, and a reconciliation job as the backstop.',
      svg: svg('0 0 800 398', b)
    });
  })();

  /* ---------------------------------------------------------------- 17 */
  (function () {
    var b = '';
    var s = [['S', 'Single Responsibility', 'One reason to change. Not "one method" — one *actor* whose requests cause change.', 'var(--accent)'],
    ['O', 'Open / Closed', 'Extend without editing. In Python this is usually a protocol + registry, not a class hierarchy.', 'var(--good)'],
    ['L', 'Liskov Substitution', 'A subtype must honour the supertype\'s contract: no strengthened preconditions, no weakened postconditions.', 'var(--warn)'],
    ['I', 'Interface Segregation', 'Many small protocols beat one fat ABC. A client should not depend on methods it never calls.', 'var(--info)'],
    ['D', 'Dependency Inversion', 'High-level policy owns the abstraction; the detail implements it. This is what makes hexagonal work.', 'var(--accent-2)']];
    s.forEach(function (x, i) {
      var y = 16 + i * 62;
      b += '<rect x="14" y="' + y + '" width="772" height="52" rx="9" fill="var(--bg-1)" stroke="var(--line-2)"/>';
      b += '<rect x="14" y="' + y + '" width="52" height="52" rx="9" fill="color-mix(in srgb,' + x[3] + ' 22%,var(--bg-2))"/>';
      b += '<text x="40" y="' + (y + 34) + '" text-anchor="middle" font-size="22" font-weight="800" fill="' + x[3] + '">' + x[0] + '</text>';
      b += txt(82, y + 22, x[1], 's-lab');
      b += '<foreignObject x="78" y="' + (y + 26) + '" width="700" height="26"><div xmlns="http://www.w3.org/1999/xhtml" style="font:12px var(--sans);color:var(--fg-3)">' + x[2] + '</div></foreignObject>';
    });
    b += '<rect x="14" y="326" width="772" height="46" rx="9" fill="color-mix(in srgb,var(--bad) 8%,var(--bg-1))" stroke="var(--bad)" stroke-opacity=".4"/>';
    b += '<foreignObject x="28" y="332" width="748" height="40"><div xmlns="http://www.w3.org/1999/xhtml" style="font:12.2px var(--sans);color:var(--fg-2);line-height:1.45"><b style="color:var(--fg)">The senior half of the answer is the over-application:</b> SRP taken literally produces anaemic one-method classes; DIP applied to a stable dependency (the stdlib, `datetime`) buys nothing but indirection. Name a case where you deliberately did <i>not</i> apply one — that is what separates 4/4 from 3/4.</div></foreignObject>';
    D.push({
      id: 'solid', title: 'SOLID, stated the way a senior states it', track: 'week5',
      caption: 'Definitions are table stakes. The trade-offs and the over-application are the score.',
      note: 'Python-specific: `typing.Protocol` gives you structural typing, so DIP and ISP rarely need explicit ABCs. Prefer composition and duck-typed protocols; reach for ABCs when you want the registration/`__subclasshook__` machinery or a shared implementation.',
      svg: svg('0 0 800 382', b)
    });
  })();

  window.DIAGRAMS = D;
})();
