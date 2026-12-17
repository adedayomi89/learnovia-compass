/* ==========================================================
   EXEMPLAR by Learnovia — app logic
   Content lives in content/tasks.js. This file only renders it.
   ========================================================== */
(function () {
  'use strict';

  var C = window.EXEMPLAR_CONTENT;
  var main = document.getElementById('main');
  var crumbs = document.getElementById('crumbs');
  var scrim = document.getElementById('scrim');
  var toastEl = document.getElementById('toast');
  var btnRubric = document.getElementById('btnRubric');
  var shortcuts = document.getElementById('shortcuts');

  var KIND_LABEL = { good: 'Earns marks', partial: 'Partly there', gap: 'Costs marks' };
  var CAT_ORDER = ['K', 'T', 'C', 'A'];

  var state = {
    taskId: null,
    level: 4,
    left: 2,
    compare: false,
    sel: null,          // { col: 'L' | 'R', id: 'a1' }
    rubricOpen: false,
    checks: {}
  };

  /* ---------- helpers ---------- */
  function $(s, el) { return (el || document).querySelector(s); }
  function $$(s, el) { return Array.prototype.slice.call((el || document).querySelectorAll(s)); }
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }
  function load(key, fallback) {
    try { var v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; } catch (e) { return fallback; }
  }
  function save(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) { /* storage unavailable: fine */ }
  }
  function task() { return C.tasks.filter(function (t) { return t.id === state.taskId; })[0]; }
  function isDrawer() { return state.compare || window.matchMedia('(max-width: 1280px)').matches; }
  /* Equations: text between \( and \) is maths. It is drawn by KaTeX (loaded only for maths tasks);
     if KaTeX is unavailable the LaTeX source is shown instead. Text without \( is escaped exactly as before. */
  function mathHTML(src) {
    if (window.katex) {
      try { return window.katex.renderToString(src, { throwOnError: false, output: 'htmlAndMathml' }); } catch (e) { /* fall through */ }
    }
    return '<span class="mathfb">' + esc(src) + '</span>';
  }
  function rich(s) {
    s = String(s);
    if (s.indexOf('\\(') < 0) return esc(s);
    var out = '', i = 0;
    while (i < s.length) {
      var a = s.indexOf('\\(', i);
      if (a < 0) { out += esc(s.slice(i)); break; }
      var b = s.indexOf('\\)', a + 2);
      if (b < 0) { out += esc(s.slice(i)); break; }
      out += esc(s.slice(i, a)) + mathHTML(s.slice(a + 2, b));
      i = b + 2;
    }
    return out;
  }
  function plain(s) { return String(s).replace(/\\\(|\\\)/g, ''); }
  function lines(s) { return String(s).split('\n').map(rich).join('<br>'); }
  function tableHTML(tb, cls) {
    return '<table class="' + (cls || 'ice') + '"><thead><tr>' +
      tb.head.map(function (h) { return '<th>' + rich(h) + '</th>'; }).join('') +
      '</tr></thead><tbody>' +
      tb.rows.map(function (r) {
        return '<tr>' + r.map(function (c) { return '<td>' + rich(c) + '</td>'; }).join('') + '</tr>';
      }).join('') + '</tbody></table>';
  }

  /* Subject registry (content/subjects.js) */
  var SUBJ = window.EXEMPLAR_SUBJECTS || {};
  var REVIEWS = window.EXEMPLAR_REVIEWS || {};
  function catName(cat, t) {
    t = t || task();
    var s = t && SUBJ[t.course];
    return (s && s.catNames && s.catNames[cat]) || C.categories[cat].name;
  }
  function reviewTag(t) {
    var r = REVIEWS[t.id];
    return '<span class="tag review ok" title="' + (r && r.by ? 'Checked by ' + esc(r.by) : 'Checked by the course teacher') + '">' +
      '<svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg> Course teacher verified</span>';
  }
  function trunc(s, n) { return s.length > n ? s.slice(0, n - 1).replace(/\s+\S*$/, '') + '…' : s; }

  var toastTimer;
  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('show'); }, 3200);
  }

  var chevSvg = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  var checkSvg = '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  var tapSvg = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M9 11V5.5a1.5 1.5 0 013 0V10m0 0V9a1.5 1.5 0 013 0v1m0 0a1.5 1.5 0 013 0v4.5A6.5 6.5 0 0111.5 21h-1A6.5 6.5 0 015 16.5v-3a1.5 1.5 0 013 0V15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  /* ---------- routing ---------- */
  function route() {
    var h = location.hash.replace(/^#\/?/, '');
    if (window.ExemplarAuth && window.ExemplarAuth.handle(h)) { if (window.ExemplarMine) window.ExemplarMine.leave(); state.taskId = null; return; }
    var mm = h.match(/^mine(?:\/([\w-]+))?\/?$/);
    if (mm && window.ExemplarMine) {
      state.taskId = null; state.compare = false; state.sel = null; state.rubricOpen = false;
      document.body.classList.remove('has-task', 'compare');
      scrim.hidden = true;
      window.ExemplarMine.render(mm[1]);
      return;
    }
    if (window.ExemplarMine) window.ExemplarMine.leave();
    var m = h.match(/^task\/([\w-]+)/);
    if (m) {
      var t = C.tasks.filter(function (x) { return x.id === m[1] && x.status === 'live'; })[0];
      if (t) { withMath(t, function () { renderTask(t); }); return; }
    }
    renderHome();
  }

  /* KaTeX is loaded only when a maths task is opened (keeps data use low for everything else). */
  var mathState = 0, mathQueue = [];
  function loadMath(cb) {
    if (window.katex || mathState === 2) { cb(); return; }
    mathQueue.push(cb);
    if (mathState === 1) return;
    mathState = 1;
    var done = function () { mathState = 2; var q = mathQueue; mathQueue = []; q.forEach(function (f) { f(); }); };
    var l = document.createElement('link');
    l.rel = 'stylesheet'; l.href = 'vendor/katex/katex.min.css';
    document.head.appendChild(l);
    var s = document.createElement('script');
    s.src = 'vendor/katex/katex.min.js';
    s.onload = done; s.onerror = done; /* on failure, equations show as plain source */
    document.head.appendChild(s);
  }
  function withMath(t, cb) {
    if (!t.math) { cb(); return; }
    main.innerHTML = '<div class="loading" role="status">Loading equations…</div>';
    loadMath(cb);
  }

  /* ---------- HOME ---------- */
  function cardHTML(t) {
    var live = t.status === 'live';
    var inner =
      '<span class="type">' + esc(t.type) + '</span>' +
      '<h3>' + esc(t.title) + '</h3>' +
      '<p class="topic">' + esc(t.topic) + '</p>' +
      '<p class="unit">' + esc(t.unit) + '</p>' +
      '<div class="foot"><span class="dots" aria-hidden="true"><i></i><i></i><i></i><i></i></span>' +
      '<span class="state ' + (live ? 'live' : 'soon') + '">' + (live ? 'Open' : 'Written · loads next') + '</span></div>';
    return live
      ? '<a class="card live" href="#/task/' + t.id + '">' + inner + '</a>'
      : '<button type="button" class="card soon" data-soon="' + t.id + '">' + inner + '</button>';
  }

  function renderHome() {
    state.taskId = null; state.compare = false; state.sel = null; state.rubricOpen = false;
    document.body.classList.remove('has-task', 'compare');
    scrim.hidden = true;
    document.title = "Exemplar by Learnovia: see how it's marked";
    crumbs.innerHTML = '';

    var courses = [];
    C.tasks.forEach(function (t) { if (courses.indexOf(t.course) < 0) courses.push(t.course); });
    var mineC = window.ExemplarAuth && window.ExemplarAuth.courses();
    if (mineC) courses = courses.filter(function (c) { return mineC.indexOf(c) >= 0; });
    var homeTasks = C.tasks.filter(function (t) { return courses.indexOf(t.course) >= 0; });
    var order = Object.keys(SUBJ);
    courses.sort(function (p, q) { var i = order.indexOf(p), j = order.indexOf(q); return (i < 0 ? 99 : i) - (j < 0 ? 99 : j); });
    var chips = courses.length > 1
      ? '<div class="subjchips" id="subjects" role="group" aria-label="Filter by subject"><button type="button" class="schip on" data-course="all">' + (mineC ? 'All my courses' : 'All subjects') + '</button>' +
        courses.map(function (code) {
          return '<button type="button" class="schip" data-course="' + code + '">' + esc((SUBJ[code] && SUBJ[code].name) || code) + '</button>';
        }).join('') + '</div>'
      : '';
    var blocks = courses.map(function (code) {
      var list = C.tasks.filter(function (t) { return t.course === code; });
      return '<section class="course-block" data-course="' + code + '" aria-labelledby="h-' + code + '">' +
        '<div class="course-head"><h2 id="h-' + code + '">' + code + '</h2><span>' + esc(list[0].courseName) + '</span></div>' +
        '<div class="cards">' + list.map(cardHTML).join('') + '</div></section>';
    }).join('');


    main.innerHTML =
      '<div class="home">' +
      '<section class="hero">' +
        '<div>' +
          '<span class="eyebrow">Grade 12 · OSSD university-pathway courses</span>' +
          '<h1>See how it\'s <em>marked.</em></h1>' +
          '<p class="lead">You already know the content. Exemplar shows you what a Level 2, 3 and 4 answer actually looks like, and exactly why each one earns its mark.</p>' +
          '<div class="hero-actions">' +
            '<a class="primary-btn" href="#subjects" data-scrollto="subjects">Choose your subject</a>' +
            (window.EXEMPLAR_GENERAL ? '<a class="ghost-btn" href="#/mine">Use it on my own assignment</a>' : '') +
          '</div>' +
          '<p class="hero-note">' + courses.length + (courses.length === 1 ? ' subject' : ' subjects') + ' \u00b7 ' + homeTasks.length + ' worked tasks \u00b7 every one at four levels</p>' +
        '</div>' +
        '<div class="stairs" aria-hidden="true">' +
          '<div class="stair" data-l="1"><b>1</b><span>Limited</span></div>' +
          '<div class="stair" data-l="2"><b>2</b><span>Some</span></div>' +
          '<div class="stair" data-l="3"><b>3</b><span>Considerable</span></div>' +
          '<div class="stair" data-l="4"><img class="stair-logo" src="assets/logo-small.png" alt=""><b>4</b><span>High</span></div>' +
        '</div>' +
      '</section>' +
      '<section class="pains" aria-label="Sound familiar?">' +
        '<div class="pain glass"><q>I got 85 in WAEC-style tests, so why is my first lab report a 62?</q><p>A different system rewards different things. Now you can see which.</p></div>' +
        '<div class="pain glass"><q>The teacher says I ‘didn’t show thinking.’ What does that even mean?</q><p>Every note explains it in plain words, tied to the exact sentence.</p></div>' +
        '<div class="pain glass"><q>I know the content. I don\'t know what you want me to do with it.</q><p>Compare two levels side by side and see the climb, one move at a time.</p></div>' +
      '</section>' +
      (window.EXEMPLAR_GENERAL ? '<a class="mine-banner glass" href="#/mine"><span><b>Writing your own assignment?</b> Choose what kind it is and get the rubric in plain words, with a checklist for your draft.</span><span class="mine-go">Open the general rubric \u2192</span></a>' : '') +
      chips + blocks +
      '<footer class="home-foot"><span>Exemplar by Learnovia</span><span>Model answers are written for teaching. They are not real student work.</span></footer>' +
      '</div>';
    window.scrollTo(0, 0);
  }

  /* ---------- TASK ---------- */
  function renderTask(t) {
    state.taskId = t.id; state.level = 4; state.left = 2; state.compare = false; state.sel = null; state.rubricOpen = false;
    state.checks = load('exemplar:checks:' + t.id, {});
    document.body.classList.add('has-task');
    document.body.classList.remove('compare');
    document.title = 'Exemplar · ' + t.course + ' ' + t.type.toLowerCase();

    crumbs.innerHTML =
      '<a href="#/">All tasks</a><span class="sep">›</span><span>' + esc(t.course) + '</span><span class="sep">›</span><span class="here">' + esc(t.type) + '</span>';

    var dataHTML = (t.data || []).map(function (d) { return '<li>' + rich(d) + '</li>'; }).join('');
    var hasData = (t.data && t.data.length) || t.dataTable;
    var dataTableHTML = t.dataTable ? tableHTML(t.dataTable, 'dtable') : '';

    main.innerHTML =
      '<div class="task">' +
        '<aside class="rubric glass" id="rubricPane" aria-label="Rubric in plain language"></aside>' +
        '<section class="task-main">' +
          '<div class="task-head">' +
            '<div class="meta"><span class="tag course">' + esc(t.course) + '</span><span class="tag">' + esc(t.type) + '</span><span class="tag">' + esc(t.unit) + '</span>' + reviewTag(t) + '</div>' +
            '<h1>' + esc(t.title) + '<small>' + esc(t.topic) + '</small></h1>' +
          '</div>' +
          '<div class="taskcard glass" id="taskcard">' +
            '<button type="button" aria-expanded="false"><span>' + (hasData ? 'The task and the data' : 'The task') + ' <small style="font-weight:600;color:var(--muted);margin-left:8px">select to read the prompt</small></span><span class="chev">' + chevSvg + '</span></button>' +
            '<div class="body"><p class="prompt">' + lines(t.prompt) + '</p>' + (dataHTML ? '<ul>' + dataHTML + '</ul>' : '') + dataTableHTML +
            (hasData ? '<p class="dataflag">Values are invented for teaching. Check them against your own course.</p>' : '') + '</div>' +
          '</div>' +
          '<div class="controls">' +
            '<div class="seg" id="seg" role="group" aria-label="Choose a level" data-active="4"><span class="thumb"></span>' +
              [1, 2, 3, 4].map(function (l) {
                return '<button type="button" data-level="' + l + '" aria-pressed="false"><b>' + l + '</b><span>' + esc(C.levels[l].label) + '</span></button>';
              }).join('') +
            '</div>' +
            '<button type="button" class="toggle" id="btnCompare" aria-pressed="false"><span class="sw"></span>Compare levels <kbd>C</kbd></button>' +
          '</div>' +
          '<div class="legend" aria-label="How to read the highlights">' +
            '<span><i class="good"></i>Earns marks</span><span><i class="partial"></i>Partly there</span><span><i class="gap"></i>Costs marks</span>' +
            '<span>Press <kbd>1</kbd>–<kbd>4</kbd> to switch level</span>' +
          '</div>' +
          '<div class="glass climb" id="climb"><h3>Where you are on the climb</h3><div class="track" id="track"><span class="fill"></span>' +
            [1, 2, 3, 4].map(function (l) { return '<span class="node" data-l="' + l + '">' + l + '</span>'; }).join('') +
          '</div></div>' +
          '<div class="reader-wrap" id="reader"></div>' +
          '<div class="glass steps" id="steps"></div>' +
        '</section>' +
        '<aside class="panel glass" id="panel" aria-label="Notes on the answer" aria-live="polite"></aside>' +
      '</div>';

    renderRubric();
    renderAll();
    window.scrollTo(0, 0);
  }

  /* ----- data helpers ----- */
  function columns() {
    return state.compare
      ? [{ col: 'L', level: state.left }, { col: 'R', level: state.level }]
      : [{ col: 'R', level: state.level }];
  }
  function notesFor(level) {
    var a = task().answers[level], i = 0, out = [];
    a.parts.forEach(function (p) {
      if (p.n) { i++; out.push({ idx: i, id: p.n, text: p.t, q: p.q, missing: !!p.missing, note: a.notes[p.n] }); }
    });
    return out;
  }
  function flat() {
    var out = [];
    columns().forEach(function (c) {
      notesFor(c.level).forEach(function (n) { out.push({ col: c.col, level: c.level, idx: n.idx, id: n.id, text: n.text, q: n.q, missing: n.missing, note: n.note }); });
    });
    return out;
  }
  function selected() {
    if (!state.sel) return null;
    var f = flat().filter(function (n) { return n.col === state.sel.col && n.id === state.sel.id; });
    return f[0] || null;
  }

  function indexOfSel(all) {
    if (!state.sel) return -1;
    for (var i = 0; i < all.length; i++) {
      if (all[i].col === state.sel.col && all[i].id === state.sel.id) return i;
    }
    return -1;
  }

  /* ----- render: everything that depends on level/compare ----- */
  function renderAll() {
    document.body.classList.toggle('compare', state.compare);
    renderReader();
    renderSteps();
    syncControls();
    renderPanel();
    syncRubric();
  }

  function paperHTML(t, c) {
    var a = t.answers[c.level], L = C.levels[c.level], i = 0;
    var body = a.parts.map(function (p) {
      if (!p.n) return p.table ? tableHTML(p.table) : lines(p.t);
      i++;
      var n = a.notes[p.n];
      var cls = 'hl' + (p.table ? ' blk tbl' : (p.missing ? ' blk missing' : (p.block ? ' blk' : '')));
      var inner = p.table ? tableHTML(p.table) : lines(p.t);
      var label = p.missing ? 'Missing from this answer' : KIND_LABEL[n.kind];
      return '<span class="' + cls + '" role="button" tabindex="0" data-col="' + c.col + '" data-id="' + p.n + '" data-kind="' + n.kind + '" data-crit="' + n.crit + '" aria-pressed="false" aria-label="Note ' + i + ': ' + esc(label) + '. ' + esc(trunc(plain(p.t), 70)) + '">' +
        inner + '<span class="n" aria-hidden="true">' + i + '</span></span>';
    }).join(' ');
    var mini = state.compare
      ? '<div class="mini-seg" role="group" aria-label="Level for this column">' +
        [1, 2, 3, 4].map(function (l) {
          return '<button type="button" data-mini="' + c.col + '" data-l="' + l + '" aria-pressed="' + (l === c.level) + '">' + l + '</button>';
        }).join('') + '</div>'
      : '';
    return '<article class="paper" aria-label="Level ' + c.level + ' model answer">' +
      '<div class="paper-head"><div class="lvl"><span class="badge" data-l="' + c.level + '">' + c.level + '</span><span>Level ' + c.level + '<small>' + esc(L.blurb) + '</small></span></div>' + mini + '</div>' +
      '<div class="paper-body enter">' + body + '</div>' +
      '<div class="paper-foot">Model answer written for teaching, not real student work · ' + i + ' notes: select a highlighted phrase</div>' +
      '</article>';
  }

  function renderReader() {
    var t = task();
    $('#reader').innerHTML = columns().map(function (c) { return paperHTML(t, c); }).join('');
    applySelectionMarks();
  }

  function applySelectionMarks() {
    $$('.hl').forEach(function (el) {
      var on = !!state.sel && state.sel.col === el.dataset.col && state.sel.id === el.dataset.id;
      el.classList.toggle('sel', on);
      el.setAttribute('aria-pressed', String(on));
    });
  }

  function renderSteps() {
    var t = task(), box = $('#steps');
    var lo = Math.min(state.left, state.level), hi = Math.max(state.left, state.level);
    if (!state.compare) { box.innerHTML = ''; return; }
    if (lo === hi) {
      box.innerHTML = '<h3>The climb</h3><p style="color:var(--ink-2)">Both columns show Level ' + lo + '. Pick a lower level on the left and a higher one on the right to see exactly what changes.</p>';
      return;
    }
    var html = '<h3>The climb from Level ' + lo + ' to Level ' + hi + '</h3>';
    for (var l = lo; l < hi; l++) {
      html += '<div class="step"><div class="arrow"><b data-l="' + l + '">' + l + '</b>→<b data-l="' + (l + 1) + '">' + (l + 1) + '</b></div><p>' + rich(t.answers[l].moveUp) + '</p></div>';
    }
    box.innerHTML = html;
  }

  function syncControls() {
    var seg = $('#seg');
    seg.dataset.active = String(state.level);
    $$('button', seg).forEach(function (b) { b.setAttribute('aria-pressed', String(+b.dataset.level === state.level)); });
    $('#btnCompare').setAttribute('aria-pressed', String(state.compare));

    var lo = Math.min(state.left, state.level), hi = Math.max(state.left, state.level);
    $$('#track .node').forEach(function (n) {
      var l = +n.dataset.l;
      var on = state.compare ? (l === state.left || l === state.level) : l === state.level;
      n.classList.toggle('on', on);
      n.classList.toggle('mid', state.compare && l > lo && l < hi);
    });
    var fill = $('#track .fill');
    if (state.compare && hi > lo) {
      fill.style.left = ((lo - 1) * 25 + 12.5) + '%';
      fill.style.width = ((hi - lo) * 25) + '%';
    } else {
      fill.style.left = ((state.level - 1) * 25 + 12.5) + '%';
      fill.style.width = '0%';
    }
  }

  /* ----- side panel ----- */
  function renderPanel() {
    var t = task(), cols = columns(), all = flat(), sel = selected();
    var html = '<div class="panel-top"><h2>Why it earned its level</h2></div>';

    if (sel) {
      var n = sel.note, pos = indexOfSel(all);
      html += '<div class="note" data-kind="' + n.kind + '">' +
        '<div class="row"><span class="pill kind-' + n.kind + '">' + KIND_LABEL[n.kind] + '</span>' +
        '<span class="pill cat" data-cat="' + n.cat + '">' + catName(n.cat) + '</span>' +
        '<span class="pill lv">Level ' + sel.level + '</span></div>' +
        '<div class="critline">Rubric: ' + rich(critName(t, n.crit)) + '</div>' +
        (sel.missing
          ? '<div class="quote">Missing · ' + rich(quoteText(sel)) + '</div>'
          : '<div class="quote">“' + rich(quoteText(sel)) + '”</div>') +
        '<p>' + lines(n.text) + '</p>' +
        '<div class="nav"><button type="button" data-step="-1"' + (pos <= 0 ? ' disabled' : '') + '>← Previous</button>' +
        '<span>Note ' + sel.idx + ' of ' + notesFor(sel.level).length + (state.compare ? ' · L' + sel.level : '') + '</span>' +
        '<button type="button" data-step="1"' + (pos >= all.length - 1 ? ' disabled' : '') + '>Next →</button></div>' +
        '</div>';
    } else {
      html += '<div class="hint">' + tapSvg + '<span>Select any highlighted phrase to see why it earned, or lost, marks. Use <kbd style="font-family:inherit;font-size:11px;font-weight:700;padding:2px 6px;border-radius:6px;background:rgba(255,255,255,.14)">←</kbd> <kbd style="font-family:inherit;font-size:11px;font-weight:700;padding:2px 6px;border-radius:6px;background:rgba(255,255,255,.14)">→</kbd> to step through the notes.</span></div>';
    }

    html += '<div class="notegroups">' + cols.map(function (c) {
      var list = notesFor(c.level);
      return '<div class="notegroup">' + (state.compare ? '<small>Level ' + c.level + '</small>' : '<small>All notes</small>') +
        '<div class="notelist">' + list.map(function (x) {
          var on = state.sel && state.sel.col === c.col && state.sel.id === x.id;
          return '<button type="button" data-note-col="' + c.col + '" data-note-id="' + x.id + '" data-kind="' + x.note.kind + '" class="' + (on ? 'on' : '') + '" aria-label="Note ' + x.idx + ' at Level ' + c.level + ': ' + KIND_LABEL[x.note.kind] + '">' + x.idx + '</button>';
        }).join('') + '</div></div>';
    }).join('') + '</div>';

    html += '<div><h2 style="margin-bottom:10px">How the marks split</h2><div class="score">' + scoreHTML(t, cols, sel) + '</div></div>';

    if (!state.compare) {
      var a = t.answers[state.level];
      html += '<div class="moveup"><h2>' + (state.level === 4 ? 'The target' : 'What would move it up') + '</h2><p>' + rich(a.moveUp) + '</p></div>';
    }
    $('#panel').innerHTML = html;
  }

  function quoteText(sel) {
    if (sel.q) return sel.q;
    var s = sel.text;
    if (s.indexOf('\\(') < 0) return trunc(s, 120);
    /* cut only between pieces, never inside an equation */
    var out = '', i = 0, LIMIT = 120;
    while (i < s.length) {
      var a = s.indexOf('\\(', i), b = a < 0 ? -1 : s.indexOf('\\)', a + 2);
      var piece, isMath = false;
      if (a === i && b > 0) { piece = s.slice(i, b + 2); isMath = true; }
      else { piece = s.slice(i, a < 0 || b < 0 ? s.length : a); }
      if (out.length + piece.length > LIMIT) {
        if (!isMath && out.length < LIMIT - 20) out += trunc(piece, LIMIT - out.length).replace(/…$/, '');
        return out.replace(/\s+$/, '') + '…';
      }
      out += piece; i += piece.length;
    }
    return out;
  }
  function critName(t, id) {
    var c = t.rubric.filter(function (r) { return r.id === id; })[0];
    return c ? c.name : '';
  }

  function scoreHTML(t, cols, sel) {
    return CAT_ORDER.map(function (cat) {
      var lit = sel && sel.note.cat === cat;
      var inner;
      if (cols.length === 1) {
        inner = '<p>' + rich(t.answers[cols[0].level].score[cat]) + '</p>';
      } else {
        inner = '<div class="two">' + cols.map(function (c) {
          return '<div><b data-l="' + c.level + '">L' + c.level + '</b><p>' + rich(t.answers[c.level].score[cat]) + '</p></div>';
        }).join('') + '</div>';
      }
      return '<div class="score-row' + (lit ? ' lit' : '') + '" data-cat="' + cat + '"><h3><i></i>' + catName(cat) + '</h3>' + inner + '</div>';
    }).join('');
  }

  /* ----- rubric pane ----- */
  function renderRubric() {
    var t = task(), pane = $('#rubricPane');
    var items = t.rubric.map(function (r) {
      var checked = !!state.checks[r.id];
      return '<div class="crit' + (checked ? ' checked' : '') + '" data-crit="' + r.id + '">' +
        '<div class="crit-head">' +
          '<button type="button" class="check" role="checkbox" aria-checked="' + checked + '" aria-label="My draft covers: ' + esc(plain(r.name)) + '" data-check="' + r.id + '">' + checkSvg + '</button>' +
          '<button type="button" class="crit-title" data-toggle-crit="' + r.id + '" aria-expanded="false">' + rich(r.name) +
            '<small>' + r.cats.map(function (c) { return '<i data-cat="' + c + '">' + catName(c) + '</i>'; }).join('') + '</small></button>' +
          '<button type="button" class="chev" data-toggle-crit="' + r.id + '" aria-label="Show details">' + chevSvg + '</button>' +
        '</div>' +
        '<div class="crit-body"><p class="plain">' + rich(r.plain) + '</p>' +
          '<div class="ex earns"><b>A sentence that earns it</b>' + rich(r.earns) + '</div>' +
          '<div class="ex misses"><b>A sentence that doesn’t</b>' + rich(r.misses) + '</div>' +
        '</div></div>';
    }).join('');

    pane.innerHTML =
      '<header><h2>The rubric, in plain words</h2><p>Use it as a self-check: tick each point your own draft covers.</p></header>' +
      '<div class="meter"><div class="bar"><i id="meterFill"></i></div><small id="meterText"></small></div>' +
      '<div class="crit-list">' + items + '</div>' +
      '<p class="rubric-note">Hover a criterion to see where it shows up in the answer. Always check the wording against the current Ontario achievement chart and your parent school’s expectations.</p>';
    updateMeter();

    $$('.crit', pane).forEach(function (el) {
      var id = el.dataset.crit;
      el.addEventListener('mouseenter', function () { setFocus(id); });
      el.addEventListener('mouseleave', function () { setFocus(null); });
      el.addEventListener('focusin', function () { setFocus(id); });
      el.addEventListener('focusout', function () { setFocus(null); });
    });
  }

  function updateMeter() {
    var t = task(), total = t.rubric.length;
    var n = t.rubric.filter(function (r) { return state.checks[r.id]; }).length;
    var fill = $('#meterFill'), txt = $('#meterText');
    if (fill) fill.style.width = (n / total * 100) + '%';
    if (txt) txt.textContent = n === total ? 'All ' + total + ' points covered. Nice.' : n + ' of ' + total + ' points covered in your draft';
  }

  function setFocus(id) {
    var wrap = $('#reader');
    if (!wrap) return;
    var matches = id ? $$('.hl[data-crit="' + id + '"]', wrap) : [];
    wrap.classList.toggle('focus', matches.length > 0);
    $$('.hl', wrap).forEach(function (h) { h.classList.toggle('focus', !!id && h.dataset.crit === id); });
  }

  function syncRubric() {
    var pane = $('#rubricPane');
    if (!pane) return;
    pane.classList.toggle('open', state.rubricOpen);
    btnRubric.setAttribute('aria-expanded', String(state.rubricOpen));
    scrim.hidden = !(state.rubricOpen && isDrawer());
  }

  /* ---------- actions ---------- */
  function setLevel(l) {
    if (l === state.level) return;
    state.level = l; state.sel = null;
    renderAll();
  }
  function setLeft(l) {
    if (!state.compare || l === state.left) return;
    state.left = l; state.sel = null;
    renderAll();
  }
  function toggleCompare() {
    state.compare = !state.compare;
    state.sel = null; state.rubricOpen = false;
    if (state.compare) {
      if (state.level === 1) { state.level = 3; state.left = 1; }
      else { state.left = Math.max(1, state.level - 2); }
    }
    renderAll();
  }
  function select(col, id, scroll) {
    state.sel = { col: col, id: id };
    applySelectionMarks();
    renderPanel();
    if (scroll) {
      var el = $('.hl[data-col="' + col + '"][data-id="' + id + '"]');
      if (el) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    } else if (window.innerWidth <= 980) {
      var p = $('#panel');
      if (p) p.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }
  function stepNote(dir) {
    var all = flat();
    if (!all.length) return;
    var cur = indexOfSel(all), pos = cur >= 0 ? cur + dir : (dir > 0 ? 0 : all.length - 1);
    if (pos < 0 || pos >= all.length) return;
    select(all[pos].col, all[pos].id, true);
  }
  function toggleRubric(force) {
    if (!state.taskId) return;
    state.rubricOpen = typeof force === 'boolean' ? force : !state.rubricOpen;
    syncRubric();
  }
  function openHelp() {
    if (shortcuts.showModal) shortcuts.showModal(); else shortcuts.setAttribute('open', '');
  }

  /* ---------- events ---------- */
  document.addEventListener('click', function (e) {
    var t = e.target, el;

    if ((el = t.closest('.hl'))) { select(el.dataset.col, el.dataset.id); return; }
    if ((el = t.closest('[data-note-id]'))) { select(el.dataset.noteCol, el.dataset.noteId, true); return; }
    if ((el = t.closest('[data-step]'))) { stepNote(+el.dataset.step); return; }
    if ((el = t.closest('#seg [data-level]'))) { setLevel(+el.dataset.level); return; }
    if ((el = t.closest('[data-mini]'))) {
      var l = +el.dataset.l;
      if (el.dataset.mini === 'L') setLeft(l); else setLevel(l);
      return;
    }
    if ((el = t.closest('.schip'))) {
      var want = el.dataset.course;
      $$('.schip').forEach(function (b) { b.classList.toggle('on', b === el); });
      $$('.course-block').forEach(function (b) { b.hidden = want !== 'all' && b.dataset.course !== want; });
      return;
    }
    if (t.closest('#btnCompare')) { toggleCompare(); return; }
    if ((el = t.closest('.taskcard > button'))) {
      var card = el.parentNode, open = !card.classList.contains('open');
      card.classList.toggle('open', open);
      el.setAttribute('aria-expanded', String(open));
      return;
    }
    if ((el = t.closest('[data-check]'))) {
      var id = el.dataset.check, on = !state.checks[id];
      state.checks[id] = on;
      save('exemplar:checks:' + state.taskId, state.checks);
      el.setAttribute('aria-checked', String(on));
      el.closest('.crit').classList.toggle('checked', on);
      updateMeter();
      return;
    }
    if ((el = t.closest('[data-toggle-crit]'))) {
      var box = el.closest('.crit'), isOpen = !box.classList.contains('open');
      box.classList.toggle('open', isOpen);
      $('.crit-title', box).setAttribute('aria-expanded', String(isOpen));
      return;
    }
    if ((el = t.closest('[data-soon]'))) {
      toast('This pack is written and waiting to be loaded. The prototype opens with the SCH4U lab conclusion.');
      return;
    }
    if (t.closest('#btnRubric')) { toggleRubric(); return; }
    if (t.closest('#btnHelp')) { openHelp(); return; }
    if (t === scrim) { toggleRubric(false); return; }
  });

  document.addEventListener('keydown', function (e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    var tag = (e.target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
    if (shortcuts.open) return;

    if (e.target.classList && e.target.classList.contains('hl') && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      select(e.target.dataset.col, e.target.dataset.id);
      return;
    }
    if (e.key === '?') { openHelp(); return; }
    if (!state.taskId) return;

    var m = /^Digit([1-4])$/.exec(e.code || '');
    if (m) {
      var l = +m[1];
      if (state.compare) { if (e.shiftKey) setLeft(l); else setLevel(l); }
      else if (!e.shiftKey) setLevel(l);
      e.preventDefault();
      return;
    }
    switch (e.key) {
      case 'c': case 'C': toggleCompare(); e.preventDefault(); break;
      case 'r': case 'R': if (isDrawer()) toggleRubric(); e.preventDefault(); break;
      case 'ArrowRight': stepNote(1); e.preventDefault(); break;
      case 'ArrowLeft': stepNote(-1); e.preventDefault(); break;
      case 'Escape':
        if (state.rubricOpen && isDrawer()) toggleRubric(false);
        else if (state.sel) { state.sel = null; applySelectionMarks(); renderPanel(); }
        break;
    }
  });

  window.addEventListener('resize', function () { if (state.taskId) syncRubric(); });
  window.addEventListener('hashchange', route);

  route();
})();
