/* LEARNOVIA ADMIN. Overview, students, anonymous Quiet Room questions, and the Course Map board.
   Everything here runs through database functions that check you are an admin. It never shows students' private check-ins. */
(function () {
  var SUBJ = window.EXEMPLAR_SUBJECTS || {}, CLOUD = window.LearnoviaCloud && window.LearnoviaCloud.enabled ? window.LearnoviaCloud : null;
  var main = document.getElementById('main'), tabsEl = document.getElementById('tabs'), toastEl = document.getElementById('toast');
  var D = { ov: null, st: null, qs: null, bd: null, ac: null }, made = {}, opt = { hours: 72, days: 120 }, err = '', adminOk = null, tt, rendering = false, filt = { st: '', q: 'wait', b: 'wait' };
  var TABS = ['', 'access', 'students', 'questions', 'board'];
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function fmt(s) { return s ? new Date(s).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : 'never'; }
  function ago(s) { if (!s) return 'never'; var d = (Date.now() - new Date(s)) / 864e5; return d < 1 ? 'today' : d < 2 ? 'yesterday' : Math.floor(d) + ' days ago'; }
  function cname(c) { return SUBJ[c] ? SUBJ[c].name : (c || 'General'); }
  function say(m) { toastEl.textContent = m; toastEl.classList.add('show'); clearTimeout(tt); tt = setTimeout(function () { toastEl.classList.remove('show'); }, 3000); }
  function user() { return window.ExemplarAuth && window.ExemplarAuth.user(); }
  function head(eyebrow, title, sub) { return '<header class="pl-head q-i"><div><span class="eyebrow">' + eyebrow + '</span><h1>' + title + '</h1>' + (sub ? '<p class="lead">' + sub + '</p>' : '') + '</div></header>'; }
  function call(fn, args) { return CLOUD.rpc(fn, args || {}); }
  function fail(x) { err = x && x.network ? 'We can’t reach the server.' : /not allowed/i.test((x && x.message) || '') ? 'not-admin' : ((x && x.message) || 'Something went wrong.'); }

  function loadTab(v) {
    var map = { '': ['ov', 'admin_overview'], access: ['ac', 'admin_access'], students: ['st', 'admin_students'], questions: ['qs', 'admin_questions'], board: ['bd', 'admin_board'] }, m = map[v] || map[''];
    err = ''; return call(m[1]).then(function (d) { D[m[0]] = d; adminOk = true; }).catch(fail);
  }

  /* ---------- CSV export (opens in Excel and Google Sheets) ---------- */
  function cell(v) { var s = v == null ? '' : String(v); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; }
  function csv(rows) { return '\ufeff' + rows.map(function (r) { return r.map(cell).join(','); }).join('\r\n'); }
  function iso(s) { return s ? new Date(s).toISOString().slice(0, 10) : ''; }
  function save(name, text) {
    var b = new Blob([text], { type: 'text/csv;charset=utf-8' }), a = document.createElement('a');
    a.href = URL.createObjectURL(b); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
  }
  function stFiltered() { var q = filt.st.toLowerCase().trim(); return (D.st || []).filter(function (s) { return !q || (s.name + ' ' + s.email + ' ' + (s.courses || []).join(' ')).toLowerCase().indexOf(q) > -1; }); }
  function exportStudents() {
    var l = stFiltered(), rows = [['Name', 'Email', 'Joined', 'Courses chosen', 'Course codes', 'Last saved', 'Used Exemplar', 'Used Term Planner', 'Used Course Map']];
    l.forEach(function (s) { var u = s.apps_used || []; rows.push([s.name || '', s.email, iso(s.created_at), (s.courses || []).length, (s.courses || []).join('; '), iso(s.last_active), u.indexOf('exemplar') > -1 ? 'yes' : 'no', u.indexOf('planner') > -1 ? 'yes' : 'no', u.indexOf('map') > -1 ? 'yes' : 'no']); });
    save('compass-students-' + new Date().toISOString().slice(0, 10) + '.csv', csv(rows)); say('Downloaded ' + l.length + ' students.');
  }
  function exportSummary() {
    var o = D.ov || {}, names = { exemplar: 'Exemplar', planner: 'Term Planner', quiet: 'Quiet Room', map: 'Course Map' }, rows = [['Section', 'Item', 'Count']];
    rows.push(['Students', 'Total students', o.students], ['Students', 'Joined in last 7 days', o.new7], ['Students', 'Joined in last 30 days', o.new30], ['Students', 'No courses chosen yet', o.no_courses], ['Students', 'Active in last 7 days', o.active_users7]);
    Object.keys(names).forEach(function (k) { rows.push(['Saved something in last 7 days', names[k], (o.active7 || {})[k] || 0]); });
    (o.by_course || []).forEach(function (c) { rows.push(['Students per course', cname(c.course) + ' (' + c.course + ')', c.n]); });
    rows.push(['Waiting for you', 'Quiet Room questions', o.questions_waiting], ['Waiting for you', 'Course Map board posts', o.board_waiting]);
    save('compass-summary-' + new Date().toISOString().slice(0, 10) + '.csv', csv(rows)); say('Summary downloaded.');
  }
  function viewOverview() {
    var o = D.ov, h = head('Overview', 'How Learnovia is doing', 'Counts only. Students’ private check-ins are never shown here.');
    h = h.replace('</header>', '<div class="pl-actions"><button type="button" class="chip-btn" data-act="exsum" id="exSum">Download summary (CSV)</button></div></header>');
    if (!o) return h + '<p class="q-none">Loading…</p>';
    var tot = function (a) { return a ? '<b>' + a + '</b>' : '<b>0</b>'; }, ac = o.active7 || {}, mx = Math.max.apply(null, [1].concat(Object.keys(ac).map(function (k) { return ac[k]; }))), mc = Math.max.apply(null, [1].concat((o.by_course || []).map(function (c) { return c.n; })));
    h += '<div class="q-stats ad-stats q-i"><div class="q-st"><b>' + o.students + '</b><span>students</span></div><div class="q-st"><b>' + o.new7 + '</b><span>joined in 7 days</span></div><div class="q-st"><b>' + o.active_users7 + '</b><span>active in 7 days</span></div><div class="q-st"><b>' + o.no_courses + '</b><span>no courses chosen yet</span></div></div>';
    h += '<div class="ad-todo q-i"><a class="glass ad-todo-card" href="#/access"><b>' + (o.pending || 0) + '</b><span>students waiting for approval</span></a><a class="glass ad-todo-card" href="#/questions"><b>' + o.questions_waiting + '</b><span>Quiet Room questions waiting</span></a><a class="glass ad-todo-card" href="#/board"><b>' + o.board_waiting + '</b><span>board questions waiting</span></a></div>';
    var names = { exemplar: 'Exemplar', planner: 'Term Planner', quiet: 'Quiet Room', map: 'Course Map' };
    h += '<section class="ad-sec glass q-i"><h2>Students who saved something in the last 7 days, by app</h2>' + ['exemplar', 'planner', 'quiet', 'map'].map(function (k) { var n = ac[k] || 0; return '<div class="ad-row"><span>' + names[k] + '</span><div class="ad-bar"><i style="width:' + Math.round(n / mx * 100) + '%"></i></div><b>' + n + '</b></div>'; }).join('') + '</section>';
    h += '<section class="ad-sec glass q-i"><h2>Students per course</h2>' + ((o.by_course || []).length ? o.by_course.map(function (c) { return '<div class="ad-row"><span>' + esc(cname(c.course)) + ' <small>' + c.course + '</small></span><div class="ad-bar"><i style="width:' + Math.round(c.n / mc * 100) + '%"></i></div><b>' + c.n + '</b></div>'; }).join('') : '<p class="q-none">No course choices yet.</p>') + '</section>';
    return h;
  }

  /* ---------- access: approve students and send their code ---------- */
  var SITE = window.LearnoviaNative ? 'https://learnovia-compass.netlify.app/' : location.origin + location.pathname.replace(/admin\/?$/, '').replace(/\/?$/, '/');
  var MAIL_SUBJECT = 'Your Learnovia Compass access code';
  /* Edit this message to change what every email says. {code}, {site}, {valid} and {days} are filled in for you. */
  var MAIL_BODY = 'Hello,\n\nThank you for applying for Learnovia Compass. Your application has been approved.\n\nYour access code: {code}\n\nHow to use it:\n1. Open {site}\n2. Sign in with this email address.\n3. Type the code on the screen that asks for it.\n\nThe code works once and must be used within {valid}. After you use it, you have {days} of access.\n\nIf anything does not work, just reply to this email.\n\nLearnovia Scholars Academy';
  function plural(n, w) { return n + ' ' + w + (n === 1 ? '' : 's'); }
  function validText(h) { return h % 24 === 0 ? plural(h / 24, 'day') : plural(h, 'hour'); }
  function daysText(d) { return d % 30 === 0 && d >= 60 ? plural(d / 30, 'month') : plural(d, 'day'); }
  function mailText(code, hours, days) { return MAIL_BODY.replace('{code}', code).replace('{site}', SITE).replace('{valid}', validText(hours)).replace('{days}', daysText(days)); }
  function mailto(email, code, hours, days) { return 'mailto:' + encodeURIComponent(email).replace(/%40/g, '@') + '?subject=' + encodeURIComponent(MAIL_SUBJECT) + '&body=' + encodeURIComponent(mailText(code, hours, days).replace(/\n/g, '\r\n')); }
  function hoursLeft(s) { var h = Math.max(0, Math.round((new Date(s) - Date.now()) / 36e5)); return h >= 48 ? Math.round(h / 24) + ' days' : h + ' hours'; }
  function codeBlock(s) {
    var c = made[s.id] || (s.code ? { code: s.code, hours: Math.max(1, Math.round((new Date(s.code_expires_at) - Date.now()) / 36e5)), days: s.code_days || opt.days } : null);
    if (!c) return '';
    return '<div class="ad-code"><b class="ad-code-v">' + esc(c.code) + '</b><span class="q-meta">Valid for ' + hoursLeft(s.code_expires_at || new Date(Date.now() + c.hours * 36e5)) + ' more</span>' +
      '<div class="q-card-foot"><button type="button" class="chip-btn" data-act="copycode" data-code="' + esc(c.code) + '">Copy code</button><a class="primary-btn" href="' + esc(mailto(s.email, c.code, c.hours, c.days)) + '">Email this code</a></div></div>';
  }
  function acCard(s, waiting) {
    var has = s.access_until && new Date(s.access_until) > new Date(), ended = s.access_until && !has;
    return '<article class="q-card glass ad-student"><div class="q-card-top"><h3>' + esc(s.name || '(no name)') + '</h3>' + (has ? '<span class="q-pill ok">Access until ' + fmt(s.access_until) + '</span>' : ended ? '<span class="q-pill">Access ended ' + fmt(s.access_until) + '</span>' : '<span class="q-pill">Waiting</span>') + '</div>' +
      '<p class="q-meta">' + esc(s.email) + ' · applied ' + fmt(s.created_at) + '</p><div class="hub-chips">' + ((s.courses || []).length ? s.courses.map(function (c) { return '<span class="q-pill">' + c + '</span>'; }).join('') : '<span class="q-pill">no courses yet</span>') + '</div>' +
      codeBlock(s) +
      '<div class="q-card-foot"><button type="button" class="chip-btn danger" data-act="delst" data-id="' + s.id + '">Delete student</button><span>' + (has ? '<button type="button" class="chip-btn" data-act="revoke" data-id="' + s.id + '">Remove access</button> ' : '') + '<button type="button" class="primary-btn" data-act="mkcode" data-id="' + s.id + '">' + (s.code ? 'New code' : has ? 'Code to extend' : 'Generate code') + '</button></span></div></article>';
  }
  function viewAccess() {
    var h = head('Access', 'Approve students', 'New sign-ups wait here. Generate a code, then tap “Email this code”. It opens your email app with the message ready.');
    if (!D.ac) return h + '<p class="q-none">Loading…</p>';
    var wait = D.ac.filter(function (s) { return !(s.access_until && new Date(s.access_until) > new Date()); }), has = D.ac.filter(function (s) { return s.access_until && new Date(s.access_until) > new Date(); });
    h += '<div class="q-add glass q-i ad-opts"><label class="fld"><span>Code can be used within</span><select id="oHours">' + [[24, '1 day'], [72, '3 days'], [168, '7 days'], [336, '14 days']].map(function (o) { return '<option value="' + o[0] + '"' + (opt.hours === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></label>' +
      '<label class="fld"><span>Access lasts</span><select id="oDays">' + [[30, '1 month'], [90, '3 months'], [120, '4 months (a term)'], [180, '6 months'], [365, '1 year']].map(function (o) { return '<option value="' + o[0] + '"' + (opt.days === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></label></div>';
    h += '<h2 class="msec q-i">Waiting for approval (' + wait.length + ')</h2>' + (wait.length ? '<div class="ad-list q-i">' + wait.map(function (s) { return acCard(s); }).join('') + '</div>' : '<div class="q-empty glass q-i"><h2>No one is waiting</h2><p>New sign-ups will appear here.</p></div>');
    h += '<h2 class="msec q-i">Has access (' + has.length + ')</h2>' + (has.length ? '<div class="ad-list q-i">' + has.map(function (s) { return acCard(s); }).join('') + '</div>' : '<p class="q-none">No one yet.</p>');
    return h;
  }
  function viewStudents() {
    var h = head('Students', 'Everyone who has signed up', 'Name, email, courses and when they last saved anything.');
    h = h.replace('</header>', '<div class="pl-actions"><button type="button" class="chip-btn" data-act="exst" id="exSt">Download as spreadsheet (CSV)</button></div></header>');
    if (!D.st) return h + '<p class="q-none">Loading…</p>';
    h += '<div class="q-add glass q-i"><label class="fld"><span>Search name, email or course</span><input id="sQ" type="search" value="' + esc(filt.st) + '" placeholder="Type to filter"></label></div><div id="stList" class="ad-list q-i">' + stList() + '</div>';
    return h;
  }
  function stList() {
    var q = filt.st.toLowerCase().trim(), l = D.st.filter(function (s) { return !q || (s.name + ' ' + s.email + ' ' + (s.courses || []).join(' ')).toLowerCase().indexOf(q) > -1; });
    if (!l.length) return '<p class="q-none">No one matches.</p>';
    return '<p class="q-meta">' + l.length + ' of ' + D.st.length + ' students</p>' + l.map(function (s) {
      return '<article class="q-card glass ad-student"><div class="q-card-top"><h3>' + esc(s.name || '(no name)') + '</h3><span class="q-meta">joined ' + fmt(s.created_at) + '</span></div><p class="q-meta">' + esc(s.email) + '</p><div class="hub-chips">' + ((s.courses || []).length ? s.courses.map(function (c) { return '<span class="q-pill">' + c + '</span>'; }).join('') : '<span class="q-pill">no courses yet</span>') + '</div><p class="q-meta">Last saved: ' + ago(s.last_active) + '</p></article>';
    }).join('');
  }
  function viewQuestions() {
    var h = head('Quiet Room questions', 'Anonymous questions', 'These have no name or account attached. Answers appear for the student when they enter their code.');
    if (!D.qs) return h + '<p class="q-none">Loading…</p>';
    var l = D.qs.filter(function (q) { return filt.q === 'all' || (filt.q === 'wait' ? !q.answer : !!q.answer); });
    h += '<div class="q-add-row q-i" style="margin-bottom:16px">' + ['wait', 'done', 'all'].map(function (k) { return '<button type="button" class="q-l' + (filt.q === k ? ' on' : '') + '" data-act="fq" data-k="' + k + '">' + { wait: 'Waiting', done: 'Answered', all: 'All' }[k] + '</button>'; }).join('') + '</div>';
    h += l.length ? '<div class="ad-list">' + l.map(function (q) {
      return '<article class="q-card glass q-i"><div class="q-card-top"><h3>' + esc(q.body) + '</h3>' + (q.answer ? '<span class="q-pill ok">Answered</span>' : '<span class="q-pill">Waiting</span>') + '</div><p class="q-meta">' + esc(cname(q.course)) + ' · asked ' + fmt(q.created_at) + '</p>' +
        '<label class="fld"><span>Your answer</span><textarea rows="4" id="qa' + q.id + '" maxlength="2000">' + esc(q.answer || '') + '</textarea></label><div class="q-card-foot"><span></span><button type="button" class="primary-btn" data-act="sendq" data-id="' + q.id + '">' + (q.answer ? 'Update answer' : 'Send answer') + '</button></div></article>';
    }).join('') + '</div>' : '<div class="q-empty glass q-i"><h2>Nothing here</h2><p>' + (filt.q === 'wait' ? 'No questions are waiting. Nice.' : 'No questions yet.') + '</p></div>';
    return h;
  }
  function viewBoard() {
    var h = head('Board', 'Course Map board', 'Answering a post publishes it. Tick “shown” to publish without an answer, or untick to hide it.');
    if (!D.bd) return h + '<p class="q-none">Loading…</p>';
    var l = D.bd.filter(function (p) { return filt.b === 'all' || (filt.b === 'wait' ? !p.approved && !p.answer : filt.b === 'live' ? p.approved : false); });
    h += '<div class="q-add-row q-i" style="margin-bottom:16px">' + ['wait', 'live', 'all'].map(function (k) { return '<button type="button" class="q-l' + (filt.b === k ? ' on' : '') + '" data-act="fb" data-k="' + k + '">' + { wait: 'Waiting', live: 'Published', all: 'All' }[k] + '</button>'; }).join('') + '</div>';
    h += l.length ? '<div class="ad-list">' + l.map(function (p) {
      return '<article class="q-card glass q-i"><div class="q-card-top"><h3>' + esc(p.body) + '</h3>' + (p.approved ? '<span class="q-pill ok">Published</span>' : '<span class="q-pill">Hidden</span>') + '</div><p class="q-meta">' + esc(cname(p.course)) + (p.unit ? ' · ' + esc(p.unit) : '') + ' · ' + fmt(p.created_at) + '</p>' +
        '<label class="fld"><span>Answer</span><textarea rows="4" id="ba' + p.id + '" maxlength="2000">' + esc(p.answer || '') + '</textarea></label><label class="q-chk"><input type="checkbox" id="bp' + p.id + '"' + (p.approved ? ' checked' : '') + '> <span><b>Shown to students</b></span></label>' +
        '<div class="q-card-foot"><button type="button" class="chip-btn danger" data-act="delb" data-id="' + p.id + '">Delete</button><button type="button" class="primary-btn" data-act="saveb" data-id="' + p.id + '">Save</button></div></article>';
    }).join('') + '</div>' : '<div class="q-empty glass q-i"><h2>Nothing here</h2><p>No posts in this view.</p></div>';
    return h;
  }
  function placeInk(v) {
    var ink = tabsEl.querySelector('.tab-ink'), a = tabsEl.querySelector('[data-tab="' + (TABS.indexOf(v) >= 0 ? v : '') + '"]');
    tabsEl.querySelectorAll('a').forEach(function (x) { x.classList.toggle('on', x === a); });
    if (a && ink) { ink.style.width = a.offsetWidth + 'px'; ink.style.transform = 'translateX(' + a.offsetLeft + 'px)'; ink.style.opacity = 1; }
  }
  function render(fresh, reload) {
    var h = location.hash.replace(/^#\/?/, '');
    if (window.ExemplarAuth.handle(h)) return;
    var v = h.split('#')[0].split('/')[0]; if (TABS.indexOf(v) < 0) v = '';
    var html;
    if (adminOk === false || err === 'not-admin') html = head('Admin', 'This area is for Learnovia admins.', 'Your account is not set up as an admin. If you should have access, ask the site owner.');
    else if (err) html = head('Admin', 'Something went wrong', esc(err)) + '<p><button class="chip-btn" data-act="retry">Try again</button></p>';
    else html = v === 'access' ? viewAccess() : v === 'students' ? viewStudents() : v === 'questions' ? viewQuestions() : v === 'board' ? viewBoard() : viewOverview();
    document.title = 'Learnovia Admin';
    rendering = true; try { if (document.activeElement && main.contains(document.activeElement)) document.activeElement.blur(); } catch (e) { /* fine */ }
    main.innerHTML = '<div class="home pl' + (fresh ? ' fresh' : '') + '">' + html + '</div>'; rendering = false;
    var i = 0; main.querySelectorAll('.q-i').forEach(function (el) { el.style.setProperty('--i', Math.min(i++, 14)); });
    placeInk(v); if (fresh) window.scrollTo(0, 0);
    if (fresh || reload) { var cur = v; loadTab(v).then(function () { if (location.hash.replace(/^#\/?/, '').split('/')[0] === cur || (!cur && !location.hash.replace(/^#\/?/, ''))) { var ae = document.activeElement; if (!ae || !/INPUT|TEXTAREA|SELECT/.test(ae.tagName)) render(false); } }); }
  }
  window.addEventListener('hashchange', function () { err = ''; render(true); });
  addEventListener('resize', function () { placeInk(location.hash.replace(/^#\/?/, '').split('/')[0]); });
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-act]'); if (!b || !user()) return; var act = b.getAttribute('data-act'), id = b.getAttribute('data-id');
    if (act === 'retry') { err = ''; render(true); }
    else if (act === 'mkcode') { var hrs = +document.getElementById('oHours').value, dys = +document.getElementById('oDays').value; opt.hours = hrs; opt.days = dys; b.disabled = true; call('admin_make_code', { p_user: id, p_code_hours: hrs, p_access_days: dys }).then(function (r) { made[id] = { code: r.code, hours: hrs, days: dys }; say('Code ready.'); return loadTab('access'); }).then(function () { render(false); }).catch(function (x) { b.disabled = false; say((x && x.message) || 'Could not make a code.'); }); }
    else if (act === 'copycode') { var cd = b.getAttribute('data-code'); (navigator.clipboard ? navigator.clipboard.writeText(cd) : Promise.reject()).then(function () { say('Code copied.'); }).catch(function () { say('Copy it by hand: ' + cd); }); }
    else if (act === 'revoke' || act === 'delst') { if (b.getAttribute('data-armed')) { call(act === 'revoke' ? 'admin_revoke_access' : 'admin_delete_student', { p_user: id }).then(function () { delete made[id]; say(act === 'revoke' ? 'Access removed.' : 'Student deleted.'); D.st = null; return loadTab('access'); }).then(function () { render(false); }).catch(function (x) { say((x && x.message) || 'Could not do that.'); }); } else { var lab = b.textContent; b.setAttribute('data-armed', '1'); b.textContent = 'Tap again to confirm'; setTimeout(function () { b.removeAttribute('data-armed'); b.textContent = lab; }, 3000); } }
    else if (act === 'exst') exportStudents(); else if (act === 'exsum') exportSummary();
    else if (act === 'fq') { filt.q = b.getAttribute('data-k'); render(false); } else if (act === 'fb') { filt.b = b.getAttribute('data-k'); render(false); }
    else if (act === 'sendq') { call('admin_answer_question', { p_id: +id, p_answer: document.getElementById('qa' + id).value }).then(function () { say('Answer saved.'); return loadTab('questions'); }).then(function () { render(false); }).catch(function (x) { fail(x); say('Could not save.'); }); }
    else if (act === 'saveb') { var post = (D.bd || []).filter(function (x) { return String(x.id) === id; })[0] || {}, ans = document.getElementById('ba' + id).value, ap = document.getElementById('bp' + id).checked; if (ans.trim() && !post.approved) ap = true; /* answering publishes */ call('admin_board_update', { p_id: +id, p_answer: ans, p_approved: ap }).then(function () { say('Saved.'); return loadTab('board'); }).then(function () { render(false); }).catch(function (x) { fail(x); say('Could not save.'); }); }
    else if (act === 'delb') { if (b.getAttribute('data-armed')) { call('admin_board_delete', { p_id: +id }).then(function () { say('Deleted.'); return loadTab('board'); }).then(function () { render(false); }); } else { b.setAttribute('data-armed', '1'); b.textContent = 'Tap again to delete'; setTimeout(function () { b.removeAttribute('data-armed'); b.textContent = 'Delete'; }, 3000); } }
  });
  document.addEventListener('change', function (e) { if (e.target.id === 'oHours') opt.hours = +e.target.value; if (e.target.id === 'oDays') opt.days = +e.target.value; });
  document.addEventListener('input', function (e) { if (e.target.id === 'sQ') { filt.st = e.target.value; var el = document.getElementById('stList'); if (el) el.innerHTML = stList(); } });
  render(true);
})();
