/* COURSE MAP (Cluster 4). Your courses unit by unit, in plain words.
   - My courses: units in order, "can do" checklists, where your class is, and a pace check.
   - Help hours: your teacher's help times, shown in YOUR local time.
   - Ask the board: questions about a unit. Mr Segun approves and answers; answers are public to signed-in students, with no names. */
(function () {
  var SUBJ = window.EXEMPLAR_SUBJECTS || {}, MAP = window.COURSE_MAP || {}, CFG = window.MAP_CONFIG || {}, HELP = window.HELP_HOURS || { sessions: [] };
  var CLOUD = window.LearnoviaCloud && window.LearnoviaCloud.enabled ? window.LearnoviaCloud : null;
  var main = document.getElementById('main'), tabsEl = document.getElementById('tabs'), toastEl = document.getElementById('toast');
  var S = null, tt, rendering = false, board = null, boardLoading = false, boardErr = '', sending = false, boardPrefill = null, filt = { c: '', q: '' }, armed = null, clock = null;
  var ST = { 0: 'Not started', 1: 'In class now', 2: 'Done' };
  var TABS = ['', 'help', 'board'];

  /* ---------- helpers ---------- */
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function p2(n) { return (n < 10 ? '0' : '') + n; }
  function ymd(d) { return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()); }
  function parse(s) { var a = s.split('-'); return new Date(+a[0], +a[1] - 1, +a[2]); }
  function today() { var d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }
  function fmtS(d) { return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }); }
  function get(k, d) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }
  function put(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* fine */ } }
  function say(m) { toastEl.textContent = m; toastEl.classList.add('show'); clearTimeout(tt); tt = setTimeout(function () { toastEl.classList.remove('show'); }, 3000); }
  function user() { return window.ExemplarAuth && window.ExemplarAuth.user(); }
  function cname(c) { return SUBJ[c] ? SUBJ[c].name : (c || 'General'); }
  function first(u) { return String((u && u.name) || '').split(' ')[0] || 'there'; }
  function load() { var u = user(); S = get('map:' + u.email, { courses: {} }); S.courses = S.courses || {}; }
  function save() { put('map:' + user().email, S); }
  function cs(code) { var c = S.courses[code]; if (!c) c = S.courses[code] = { order: null, status: {}, ticks: {}, start: '', end: '' }; c.status = c.status || {}; c.ticks = c.ticks || {}; return c; }
  function unitsOf(code) {
    var m = MAP[code]; if (!m) return []; var c = cs(code), by = {}; m.units.forEach(function (u) { by[u.id] = u; });
    var order = (c.order || []).filter(function (id) { return by[id]; }); m.units.forEach(function (u) { if (order.indexOf(u.id) < 0) order.push(u.id); });
    return order.map(function (id) { return by[id]; });
  }
  function unitProg(code, u) { var t = (cs(code).ticks[u.id] || []).length; return u.can.length ? t / u.can.length : 0; }
  function courseProg(code) { var us = unitsOf(code), s = 0; us.forEach(function (u) { s += cs(code).status[u.id] === 2 ? 1 : unitProg(code, u); }); return us.length ? s / us.length : 0; }
  function head(eyebrow, title, sub, extra) { return '<header class="pl-head q-i"><div><span class="eyebrow">' + eyebrow + '</span><h1>' + title + '</h1>' + (sub ? '<p class="lead">' + sub + '</p>' : '') + '</div>' + (extra || '') + '</header>'; }

  /* ---------- pace ---------- */
  function pace(code) {
    var c = cs(code), us = unitsOf(code), n = us.length; if (!c.start || !c.end || !n) return null;
    var a = parse(c.start), b = parse(c.end), t = today(), total = (b - a) / 864e5; if (total <= 0) return null;
    var f = Math.max(0, Math.min(1, (t - a) / 864e5 / total)), exp = Math.min(n - 1, Math.floor(f * n));
    var cur = -1; us.forEach(function (u, i) { if (c.status[u.id] === 1) cur = i; });
    if (cur < 0) { var done = 0; us.forEach(function (u, i) { if (c.status[u.id] === 2) done = i + 1; }); cur = Math.min(n - 1, done); }
    var diff = cur - exp, state = f >= 1 ? 'end' : diff > 0 ? 'ahead' : diff < 0 ? 'behind' : 'on';
    return { exp: exp, cur: cur, diff: diff, state: state, n: n, f: f, expUnit: us[exp], curUnit: us[cur] };
  }
  function paceMsg(code) {
    var p = pace(code); if (!p) return '';
    if (p.state === 'end') return 'Your course dates have passed. Check the end date is right.';
    var base = 'An even spread of units over your dates puts you around unit ' + (p.exp + 1) + ' of ' + p.n + ' now (' + esc(p.expUnit.t) + ').';
    if (p.state === 'on') return base + ' Your class is there too, so you are on that pace.';
    if (p.state === 'ahead') return base + ' Your class is on unit ' + (p.cur + 1) + ', ' + p.diff + (p.diff > 1 ? ' units' : ' unit') + ' ahead of an even pace.';
    return base + ' Your class is on unit ' + (p.cur + 1) + ', ' + (-p.diff) + (p.diff < -1 ? ' units' : ' unit') + ' behind an even pace. That is common; pick the next unit and plan a little each day.';
  }

  /* ---------- views: my courses ---------- */
  /* Addresses typed without "https://" would be read as pages inside this site, so we add it. A blank address uses the sibling tool on this same site. */
  function fixUrl(u, fallback) { u = String(u || '').trim(); if (!u) return fallback; if (/^(https?:)?\/\//i.test(u) || /^[./]/.test(u)) return u; return 'https://' + u; }
  function link(url, label, same) { var u = same ? fixUrl(url, same) : (url ? fixUrl(url, '') : ''); return u ? '<a class="chip-btn" href="' + esc(u) + '"' + (same ? '' : ' target="_blank" rel="noopener"') + '>' + label + '</a>' : ''; }
  function viewHome() {
    var u = user(), hr = new Date().getHours(), g = hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening';
    var h = head('My courses', g + ', ' + esc(first(u)) + '.', 'Each course, unit by unit. Tell the app where your class is, and see what to focus on.');
    h += '<div class="q-courses q-i">' + u.courses.map(function (code) {
      var us = unitsOf(code), c = cs(code), done = us.filter(function (x) { return c.status[x.id] === 2; }).length, now = us.filter(function (x) { return c.status[x.id] === 1; })[0], p = pace(code), pr = Math.round(courseProg(code) * 100);
      var bar = '<div class="m-seg" aria-hidden="true">' + us.map(function (x) { var s = c.status[x.id] || 0; return '<i class="m-s' + s + '"></i>'; }).join('') + '</div>';
      return '<article class="q-card glass m-course"><div class="q-card-top"><h3>' + esc(cname(code)) + '</h3><span class="q-pill">' + code + '</span></div>' + bar +
        '<p class="q-meta">' + done + ' of ' + us.length + ' units done · ' + pr + '% of the checklist</p>' +
        '<p class="m-now">' + (now ? 'Your class is on <b>' + esc(now.t) + '</b>' : 'Set where your class is') + '</p>' +
        (p ? '<span class="q-pill m-p-' + p.state + '">' + (p.state === 'on' ? 'On pace' : p.state === 'ahead' ? 'Ahead of an even pace' : p.state === 'behind' ? 'Behind an even pace' : 'Dates passed') + '</span>' : '') +
        '<div class="q-card-foot"><a class="primary-btn" href="#/c/' + code + '">Open map</a></div></article>';
    }).join('') + '</div>';
    h += '<p class="m-foot q-i">Units follow the Ontario Ministry of Education curriculum. Schools teach in different orders, so you can reorder units to match your class.</p>';
    return h;
  }
  function viewCourse(code) {
    var m = MAP[code], u = user();
    if (!m || u.courses.indexOf(code) < 0) return head('Course', 'That course is not in your list.', '') + '<p><a class="chip-btn" href="#/">Back to my courses</a></p>';
    var c = cs(code), us = unitsOf(code), p = pace(code);
    var h = head(code, esc(cname(code)), esc(m.note), '<a class="chip-btn" href="#/">All courses</a>');
    h += '<form id="mDates" class="q-add glass q-i" novalidate><div class="q-add-row"><label class="fld"><span>Course starts</span><input id="dStart" type="date" value="' + esc(c.start) + '"></label><label class="fld"><span>Course ends</span><input id="dEnd" type="date" value="' + esc(c.end) + '"></label><button class="chip-btn" type="submit" style="align-self:flex-end">Save dates</button></div>' +
      '<p class="q-meta">With dates set, I can check your pace.</p>' + (p ? '<p class="m-pace m-p-' + p.state + '">' + paceMsg(code) + '</p>' : '') + '</form>';
    h += '<div class="m-units">' + us.map(function (x, i) {
      var st = c.status[x.id] || 0, ticks = c.ticks[x.id] || [], pr = Math.round(unitProg(code, x) * 100);
      return '<article class="q-card glass m-unit m-st' + st + ' q-i"><div class="m-unit-top"><span class="m-num">' + (i + 1) + '</span><div class="m-unit-title"><h3>' + esc(x.t) + '</h3><p>' + esc(x.d) + '</p></div>' +
        '<span class="m-move"><button type="button" class="m-arrow" data-act="mv" data-c="' + code + '" data-u="' + x.id + '" data-d="-1" aria-label="Move up"' + (i === 0 ? ' disabled' : '') + '>↑</button><button type="button" class="m-arrow" data-act="mv" data-c="' + code + '" data-u="' + x.id + '" data-d="1" aria-label="Move down"' + (i === us.length - 1 ? ' disabled' : '') + '>↓</button></span></div>' +
        '<div class="q-lv m-status" role="group" aria-label="Where is your class?">' + [0, 1, 2].map(function (s) { return '<button type="button" class="q-l m-stb' + s + (st === s ? ' on' : '') + '" data-act="st" data-c="' + code + '" data-u="' + x.id + '" data-s="' + s + '" aria-pressed="' + (st === s) + '">' + ST[s] + '</button>'; }).join('') + '</div>' +
        '<div class="m-can"><div class="m-can-head"><b>By the end of this unit I can…</b><span>' + ticks.length + ' of ' + x.can.length + '</span></div>' +
        x.can.map(function (t, k) { var on = ticks.indexOf(k) > -1; return '<label class="q-chk m-chk"><input type="checkbox" data-act="tick" data-c="' + code + '" data-u="' + x.id + '" data-k="' + k + '"' + (on ? ' checked' : '') + '> <span>' + esc(t) + '</span></label>'; }).join('') + '</div>' +
        '<div class="m-bar" aria-hidden="true"><i style="width:' + pr + '%"></i></div>' +
        '<div class="q-card-foot"><span class="m-links">' + link(CFG.EXEMPLAR_URL, 'See good answers', '../exemplar/') + link(CFG.PLANNER_URL, 'Plan it', '../planner/') + link(CFG.QUIET_URL, 'Check how sure I am', '../quiet/') + '</span><button type="button" class="chip-btn" data-act="askunit" data-c="' + code + '" data-u="' + x.id + '">Ask the board</button></div></article>';
    }).join('') + '</div>';
    return h;
  }

  /* ---------- views: help hours (shown in the student's own time) ---------- */
  var WAT = 1; /* Lagos is UTC+1 all year, no daylight saving. Change here if your help hours use another zone. */
  function nextAt(sess) {
    var hm = sess.time.split(':'), now = Date.now(), L = new Date(now + WAT * 36e5);
    for (var k = 0; k < 9; k++) {
      var d = new Date(Date.UTC(L.getUTCFullYear(), L.getUTCMonth(), L.getUTCDate() + k));
      if (d.getUTCDay() !== sess.day) continue;
      var t = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), +hm[0] - WAT, +hm[1]);
      if (t + sess.mins * 6e4 > now) return t;
    }
    return null;
  }
  function inTime(ms) {
    var d = ms - Date.now(); if (d <= 0) return 'happening now'; var m = Math.round(d / 6e4), dd = Math.floor(m / 1440), hh = Math.floor((m % 1440) / 60), mm = m % 60;
    return 'in ' + (dd ? dd + 'd ' : '') + (hh ? hh + 'h ' : '') + (!dd ? mm + 'm' : '');
  }
  function viewHelp() {
    var u = user(), tz = ''; try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) { tz = ''; }
    var h = head('Help hours', 'Help, at a time that works for you.', 'Times are set in ' + esc(HELP.tzLabel || 'Lagos') + ' time and shown here in yours' + (tz ? ' (' + esc(tz.replace(/_/g, ' ')) + ')' : '') + '.');
    if (HELP.sample) h += '<div class="q-care glass q-i"><b>Sample times.</b> These help hours are examples. Mr Segun will replace them with real ones.</div>';
    var list = (HELP.sessions || []).map(function (s) { return { s: s, at: nextAt(s) }; }).filter(function (x) { return x.at; }).sort(function (a, b) { return a.at - b.at; });
    var mine = list.filter(function (x) { return x.s.course === 'ALL' || u.courses.indexOf(x.s.course) > -1; });
    var fmtD = new Intl.DateTimeFormat(undefined, { weekday: 'long', day: 'numeric', month: 'short' }), fmtT = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit', timeZoneName: 'short' });
    function card(x) {
      var end = x.at + x.s.mins * 6e4, L = new Date(x.at + WAT * 36e5), lagos = p2(L.getUTCHours()) + ':' + p2(L.getUTCMinutes());
      return '<article class="q-card glass q-i m-help"><div class="q-card-top"><h3>' + esc(x.s.label) + '</h3><span class="q-pill">' + (x.s.course === 'ALL' ? 'All courses' : x.s.course) + '</span></div>' +
        '<p class="m-when"><b>' + fmtD.format(new Date(x.at)) + '</b>, ' + fmtT.format(new Date(x.at)) + ' to ' + fmtT.format(new Date(end)) + '</p>' +
        '<p class="q-meta">' + esc(x.s.who || '') + ' · ' + x.s.mins + ' minutes · ' + lagos + ' ' + esc(HELP.tzLabel || 'Lagos') + ' time · <span class="m-in" data-at="' + x.at + '">' + inTime(x.at) + '</span></p></article>';
    }
    h += mine.length ? '<div class="q-list m-helplist">' + mine.map(card).join('') + '</div>' : '<div class="q-empty glass q-i"><h2>No help hours for your courses yet</h2><p>Ask the board a question and it will be answered when someone is online.</p></div>';
    var rest = list.filter(function (x) { return mine.indexOf(x) < 0; });
    if (rest.length) h += '<section class="q-course q-i"><h2>Other courses</h2><div class="q-list m-helplist">' + rest.map(card).join('') + '</div></section>';
    h += '<p class="m-foot q-i">Can\'t make a time? Use the <a href="#/board">board</a> and check back for an answer.</p>';
    return h;
  }

  /* ---------- views: the board ---------- */
  function fetchBoard() {
    if (!CLOUD || boardLoading) return; boardLoading = true; boardErr = '';
    CLOUD.rpc('board_list', {}).then(function (d) { board = d || []; }).catch(function (x) { boardErr = x && x.network ? 'We can’t reach the server. Check your connection.' : 'Could not load the board.'; })
      .then(function () { boardLoading = false; if (location.hash.replace(/^#\/?/, '') === 'board' && !rendering) { var ae = document.activeElement; if (!ae || !/INPUT|TEXTAREA|SELECT/.test(ae.tagName)) render(false); else patchBoardList(); } });
  }
  function postHtml(p) {
    return '<article class="q-card glass m-post' + (p.mine && !p.approved ? ' m-mine' : '') + '"><div class="q-card-top"><h3>' + esc(p.body) + '</h3>' + (p.answer ? '<span class="q-pill ok">Answered</span>' : p.mine ? '<span class="q-pill">Waiting</span>' : '') + '</div>' +
      '<p class="q-meta">' + esc(cname(p.course)) + (p.unit ? ' · ' + esc(p.unit) : '') + ' · ' + fmtS(new Date(p.created_at)) + (p.mine ? ' · yours' : '') + '</p>' +
      (p.answer ? '<div class="q-answer"><b>Answer</b><p>' + esc(p.answer).replace(/\n/g, '<br>') + '</p></div>' : p.mine ? '<p class="q-meta">Only you can see this until it is answered.</p>' : '') +
      (p.mine ? '<div class="q-card-foot"><span></span><button type="button" class="chip-btn danger" data-act="delpost" data-id="' + p.id + '">Delete</button></div>' : '') + '</article>';
  }
  function filteredBoard() {
    var q = filt.q.toLowerCase().trim();
    return (board || []).filter(function (p) { return (!filt.c || p.course === filt.c) && (!q || (p.body + ' ' + (p.answer || '') + ' ' + (p.unit || '')).toLowerCase().indexOf(q) > -1); });
  }
  function patchBoardList() { var el = document.getElementById('bList'); if (el) el.innerHTML = listHtml(); }
  function listHtml() { var l = filteredBoard(); return l.length ? l.map(postHtml).join('') : '<p class="q-none">' + (board && board.length ? 'Nothing matches that search.' : 'No questions yet. Be the first to ask.') + '</p>'; }
  function viewBoard() {
    var u = user(), h = head('Ask the board', 'Ask about a unit. Anyone can learn from the answer.', 'Mr Segun reads every question and answers when he can. Answers are shown to signed-in students, without names.');
    h += '<div class="q-priv glass q-i"><b>Keep it about the course.</b> Do not put your name, phone number or other private details in a question. For something private, use Quiet Room instead. Questions are visible only to you until they are answered.</div>';
    var units = []; u.courses.forEach(function (c) { unitsOf(c).forEach(function (x) { units.push({ c: c, t: x.t }); }); });
    var pf = boardPrefill;
    h += '<form id="bAsk" class="q-add glass q-i" novalidate><div class="q-add-row"><label class="fld"><span>Course</span><select id="bCourse">' + u.courses.map(function (c) { return '<option value="' + c + '"' + (pf && pf.c === c ? ' selected' : '') + '>' + esc(cname(c)) + '</option>'; }).join('') + '</select></label>' +
      '<label class="fld grow"><span>Unit (optional)</span><select id="bUnit"><option value="">Not about one unit</option>' + unitOpts(pf ? pf.c : u.courses[0], pf && pf.t) + '</select></label></div>' +
      '<label class="fld"><span>Your question</span><textarea id="bText" maxlength="600" rows="4" placeholder="Say what you tried and where you got stuck."></textarea></label><div class="q-count"><span id="bCount">0</span> / 600</div>' +
      '<p class="auth-err" id="bErr" role="alert"></p><button class="primary-btn" type="submit"' + (sending ? ' disabled' : '') + '>' + (sending ? 'Sending…' : 'Post question') + '</button></form>';
    h += '<section class="q-course q-i"><h2>Questions and answers</h2><div class="q-add-row"><label class="fld grow"><span>Search</span><input id="bQ" type="search" placeholder="Search questions and answers" value="' + esc(filt.q) + '"></label>' +
      '<label class="fld"><span>Course</span><select id="bF"><option value="">All</option>' + u.courses.map(function (c) { return '<option value="' + c + '"' + (filt.c === c ? ' selected' : '') + '>' + esc(cname(c)) + '</option>'; }).join('') + '</select></label></div>' +
      (boardErr ? '<p class="auth-err">' + esc(boardErr) + '</p>' : '') + '<div class="q-list m-boardlist" id="bList">' + (board ? listHtml() : '<p class="q-none">Loading…</p>') + '</div></section>';
    return h;
  }
  function unitOpts(code, sel) { return unitsOf(code).map(function (x) { return '<option value="' + esc(x.t) + '"' + (sel === x.t ? ' selected' : '') + '>' + esc(x.t) + '</option>'; }).join(''); }

  /* ---------- routing ---------- */
  function placeInk(v) {
    var ink = tabsEl.querySelector('.tab-ink'), a = tabsEl.querySelector('[data-tab="' + (TABS.indexOf(v) >= 0 ? v : '') + '"]');
    tabsEl.querySelectorAll('a').forEach(function (x) { x.classList.toggle('on', x === a); });
    if (a && ink) { ink.style.width = a.offsetWidth + 'px'; ink.style.transform = 'translateX(' + a.offsetLeft + 'px)'; ink.style.opacity = 1; }
  }
  function render(fresh) {
    var h = location.hash.replace(/^#\/?/, '');
    if (window.ExemplarAuth.handle(h)) return;
    load();
    var parts = h.split('#')[0].split('/'), v = parts[0], html, title = 'My courses';
    if (v !== 'board') boardPrefill = null;
    if (v === 'c') { html = viewCourse(parts[1]); title = cname(parts[1]); }
    else if (v === 'help') { html = viewHelp(); title = 'Help hours'; }
    else if (v === 'board') { html = viewBoard(); title = 'Ask the board'; }
    else html = viewHome();
    document.title = 'Course Map · ' + title;
    rendering = true;
    try { if (document.activeElement && document.activeElement.blur && main.contains(document.activeElement)) document.activeElement.blur(); } catch (x) { /* fine */ }
    main.innerHTML = '<div class="home pl' + (fresh ? ' fresh' : '') + '">' + html + '</div>';
    rendering = false;
    var i = 0; main.querySelectorAll('.q-i').forEach(function (el) { el.style.setProperty('--i', Math.min(i++, 14)); });
    placeInk(v === 'c' ? '' : v);
    if (fresh) window.scrollTo(0, 0);
    clearInterval(clock); if (v === 'help') clock = setInterval(function () { document.querySelectorAll('.m-in').forEach(function (el) { el.textContent = inTime(+el.getAttribute('data-at')); }); }, 30000);
    if (v === 'board' && (fresh || !board)) fetchBoard();
  }
  window.addEventListener('hashchange', function () { render(true); });
  addEventListener('resize', function () { var v = location.hash.replace(/^#\/?/, '').split('/')[0]; placeInk(v === 'c' ? '' : v); });

  /* ---------- actions ---------- */
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-act]'); if (!b || !user()) return;
    var act = b.getAttribute('data-act'), code = b.getAttribute('data-c'), uid = b.getAttribute('data-u');
    if (act === 'st') { var c = cs(code), s = +b.getAttribute('data-s'); if (s === 1) { Object.keys(c.status).forEach(function (k) { if (c.status[k] === 1) c.status[k] = 0; }); } c.status[uid] = s; save(); render(false); }
    else if (act === 'mv') {
      var us = unitsOf(code).map(function (x) { return x.id; }), i = us.indexOf(uid), d = +b.getAttribute('data-d'), j = i + d; if (j < 0 || j >= us.length) return;
      var t = us[i]; us[i] = us[j]; us[j] = t; cs(code).order = us; save(); render(false); say('Order updated to match your class.');
    }
    else if (act === 'askunit') { var un = unitsOf(code).filter(function (x) { return x.id === uid; })[0]; boardPrefill = { c: code, t: un && un.t }; location.hash = '#/board'; }
    else if (act === 'delpost') {
      var id = b.getAttribute('data-id'); if (armed === id) { armed = null; CLOUD.rpc('board_delete', { p_id: +id }).then(function () { board = (board || []).filter(function (p) { return String(p.id) !== id; }); say('Deleted.'); render(false); }).catch(function () { say('Could not delete right now.'); }); }
      else { armed = id; b.textContent = 'Tap again to delete'; b.classList.add('armed'); setTimeout(function () { if (armed === id) { armed = null; b.textContent = 'Delete'; b.classList.remove('armed'); } }, 3000); }
    }
  });
  document.addEventListener('change', function (e) {
    if (!user() || rendering) return; var t = e.target;
    if (t.getAttribute && t.getAttribute('data-act') === 'tick') {
      var code = t.getAttribute('data-c'), uid = t.getAttribute('data-u'), k = +t.getAttribute('data-k'), c = cs(code), arr = c.ticks[uid] || [], i = arr.indexOf(k);
      if (t.checked && i < 0) arr.push(k); if (!t.checked && i > -1) arr.splice(i, 1); c.ticks[uid] = arr;
      var us = unitsOf(code).filter(function (x) { return x.id === uid; })[0]; if (us && arr.length === us.can.length && !c.status[uid]) { c.status[uid] = 2; say('Every box ticked. Marked this unit as done.'); }
      save(); render(false);
    } else if (t.id === 'bCourse') { var s = document.getElementById('bUnit'); if (s) s.innerHTML = '<option value="">Not about one unit</option>' + unitOpts(t.value); }
    else if (t.id === 'bF') { filt.c = t.value; patchBoardList(); }
  });
  document.addEventListener('input', function (e) {
    if (e.target.id === 'bText') document.getElementById('bCount').textContent = e.target.value.length;
    else if (e.target.id === 'bQ') { filt.q = e.target.value; patchBoardList(); }
  });
  document.addEventListener('submit', function (e) {
    var id = e.target.id; if (!user()) return;
    if (id === 'mDates') {
      e.preventDefault(); var code = location.hash.replace(/^#\/?/, '').split('/')[1], a = document.getElementById('dStart').value, b = document.getElementById('dEnd').value;
      if (a && b && b <= a) { say('The end date must be after the start date.'); return; }
      var c = cs(code); c.start = a; c.end = b; save(); say('Dates saved.'); render(false);
    } else if (id === 'bAsk') {
      e.preventDefault(); var text = document.getElementById('bText').value.replace(/[ \t]+/g, ' ').trim(), er = document.getElementById('bErr');
      if (text.length < 10) { er.textContent = 'Write a little more so we can help.'; return; }
      if (!CLOUD) { er.textContent = 'The server is not connected.'; return; }
      sending = true; var sb = e.target.querySelector('button[type=submit]'); sb.disabled = true; sb.textContent = 'Sending…';
      CLOUD.rpc('board_post', { p_course: document.getElementById('bCourse').value, p_unit: document.getElementById('bUnit').value || null, p_body: text }).then(function () {
        sending = false; board = null; boardPrefill = null; say('Posted. You will see the answer here.'); render(false); fetchBoard();
      }).catch(function (x) { sending = false; sb.disabled = false; sb.textContent = 'Post question'; er.textContent = x && x.network ? 'We can’t reach the server. Your text is still here.' : /limit|too many|5/i.test((x && x.message) || '') ? 'You have asked a few questions today. Please try again tomorrow, or come to help hours.' : (x && x.message) || 'Could not post. Try again.'; });
    }
  });
  document.addEventListener('keydown', function (e) {
    if (!user() || /INPUT|TEXTAREA|SELECT/.test((e.target || {}).tagName || '')) return;
    var k = { '1': '#/', '2': '#/help', '3': '#/board' }[e.key]; if (k && !e.metaKey && !e.ctrlKey) location.hash = k;
  });
  render(true);
})();
