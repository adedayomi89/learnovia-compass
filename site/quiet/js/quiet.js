/* QUIET ROOM (Cluster 3). A private place to be honest about where you are.
   - Check-in: the student rates topics. Saved to their own account only.
   - Ask privately: the question is sent with NO link to the student. Answers come back by a code.
   - Family: the student chooses what a read-only link shows. They can switch it off at any time.
   Every rule below is plain and readable. */
(function () {
  var SUBJ = window.EXEMPLAR_SUBJECTS || {}, CFG = window.QUIET_CONFIG || {}, FAQ = window.QUIET_FAQ || [], STORIES = window.QUIET_STORIES || [];
  var CLOUD = window.LearnoviaCloud && window.LearnoviaCloud.enabled ? window.LearnoviaCloud : null;
  var main = document.getElementById('main'), tabsEl = document.getElementById('tabs'), toastEl = document.getElementById('toast');
  var S = null, A = null, tt, armed = null, rendering = false, lastCode = null, careFor = null, building = false, checking = false, shareMsg = '';
  var LV = { 1: 'Lost', 2: 'Shaky', 3: 'Okay', 4: 'Solid' };
  var FEEL = { 1: 'Heavy', 2: 'Hard', 3: 'Fine', 4: 'Good' };
  var TABS = ['', 'ask', 'stories', 'family'];

  /* ---------- helpers ---------- */
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function p2(n) { return (n < 10 ? '0' : '') + n; }
  function ymd(d) { return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()); }
  function parse(s) { var a = s.split('-'); return new Date(+a[0], +a[1] - 1, +a[2]); }
  function today() { var d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }
  function addDays(d, n) { var x = new Date(d); x.setDate(x.getDate() + n); return x; }
  function weekStart(d) { var x = new Date(d); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; }
  function fmtS(d) { return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }); }
  function get(k, d) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }
  function put(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* fine */ } }
  function say(m) { toastEl.textContent = m; toastEl.classList.add('show'); clearTimeout(tt); tt = setTimeout(function () { toastEl.classList.remove('show'); }, 3000); }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function user() { return window.ExemplarAuth && window.ExemplarAuth.user(); }
  function cname(c) { return SUBJ[c] ? SUBJ[c].name : (c || 'General'); }
  function first(u) { return String((u && u.name) || '').split(' ')[0] || 'there'; }
  function load() { var u = user(); S = get('quiet:' + u.email, { checks: [], feel: {}, del: [], share: null }); S.checks = S.checks || []; S.feel = S.feel || {}; S.del = S.del || []; A = get('quiet:ask:' + u.email, { list: [] }); A.list = A.list || []; }
  function save() { put('quiet:' + user().email, S); }
  function saveA() { put('quiet:ask:' + user().email, A); }
  function rnd(alpha, n) { var out = '', buf = new Uint32Array(n); (window.crypto || window.msCrypto).getRandomValues(buf); for (var i = 0; i < n; i++) out += alpha.charAt(buf[i] % alpha.length); return out; }
  var CODE_ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  function showCode(c) { return c.slice(0, 5) + '-' + c.slice(5); }
  function cleanCode(s) { return String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); }
  function head(eyebrow, title, sub, extra) {
    return '<header class="pl-head q-i"><div><span class="eyebrow">' + eyebrow + '</span><h1>' + title + '</h1>' + (sub ? '<p class="lead">' + sub + '</p>' : '') + '</div>' + (extra || '') + '</header>';
  }
  function lastChange(c) { var h = c.h && c.h.length ? c.h[c.h.length - 1].d : c.created; return h || ymd(today()); }
  function daysSince(s) { return Math.round((today() - parse(s)) / 864e5); }

  /* ---------- the check-in ---------- */
  function counts(list) { var n = { 1: 0, 2: 0, 3: 0, 4: 0 }; list.forEach(function (c) { n[c.level]++; }); return n; }
  function lvlBtns(id, cur) {
    return '<span class="q-lv" role="group" aria-label="How sure are you?">' + [1, 2, 3, 4].map(function (l) { return '<button type="button" class="q-l q-l' + l + (cur === l ? ' on' : '') + '" data-act="lvl" data-id="' + id + '" data-l="' + l + '" aria-pressed="' + (cur === l) + '">' + LV[l] + '</button>'; }).join('') + '</span>';
  }
  function feelRow(course) {
    var ws = weekStart(today()), out = [];
    for (var i = 5; i >= 0; i--) { var k = course + '|' + ymd(addDays(ws, -7 * i)), v = S.feel[k]; out.push('<i class="q-dot' + (v ? ' d' + v : '') + '" title="' + (v ? FEEL[v] : 'No check-in') + '"></i>'); }
    var cur = S.feel[course + '|' + ymd(ws)] || 0;
    return '<div class="q-feel"><span class="q-feel-q">How does this course feel this week?</span><span class="q-lv">' + [1, 2, 3, 4].map(function (l) { return '<button type="button" class="q-l q-f' + l + (cur === l ? ' on' : '') + '" data-act="feel" data-course="' + course + '" data-l="' + l + '" aria-pressed="' + (cur === l) + '">' + FEEL[l] + '</button>'; }).join('') + '</span><span class="q-dots" aria-label="Last six weeks">' + out.join('') + '</span></div>';
  }
  function viewCheck() {
    var u = user(), cs = u.courses, n = counts(S.checks), hr = new Date().getHours(), g = hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening';
    var h = head('My check-in', g + ', ' + esc(first(u)) + '.', 'Be honest here. Nobody grades this page, and it helps you see what to work on.');
    h += '<div class="q-priv glass q-i"><b>Private to you.</b> Teachers and admin accounts cannot open this page. A family summary only exists if you create one on the Family page.</div>';
    h += '<div class="q-stats q-i">' + [1, 2, 3, 4].map(function (l) { return '<div class="q-st q-s' + l + '"><b>' + n[l] + '</b><span>' + LV[l] + '</span></div>'; }).join('') + '</div>';
    h += '<form id="qAdd" class="q-add glass q-i" novalidate><div class="q-add-row"><label class="fld"><span>Course</span><select id="aCourse">' + cs.map(function (c) { return '<option value="' + c + '">' + esc(cname(c)) + '</option>'; }).join('') + '</select></label>' +
      '<label class="fld grow"><span>A topic or skill</span><input id="aTopic" type="text" maxlength="80" placeholder="e.g. Balancing equations" autocomplete="off"></label></div>' +
      '<div class="q-add-lv"><span class="q-add-q">How sure are you of it right now?</span><span class="q-lv" id="aLv">' + [1, 2, 3, 4].map(function (l) { return '<button type="button" class="q-l q-l' + l + (l === 2 ? ' on' : '') + '" data-act="newlv" data-l="' + l + '" aria-pressed="' + (l === 2) + '">' + LV[l] + '</button>'; }).join('') + '</span></div>' +
      '<p class="auth-err" id="aErr" role="alert"></p><button class="primary-btn" type="submit">Add to my check-in</button></form>';
    var worry = S.checks.filter(function (c) { return c.level <= 2 && daysSince(lastChange(c)) >= 7; }).sort(function (a, b) { return a.level - b.level || daysSince(lastChange(b)) - daysSince(lastChange(a)); }).slice(0, 3);
    if (worry.length) {
      h += '<section class="q-look glass q-i"><h2>Worth a closer look</h2><p>These have stayed low for a week or more. That is normal, and it is a sign to try something different, not to try harder.</p>' + worry.map(function (c) {
        return '<div class="q-look-row"><div><b>' + esc(c.topic) + '</b><span>' + esc(cname(c.course)) + ' · ' + LV[c.level] + ' for ' + daysSince(lastChange(c)) + ' days</span></div><div class="q-look-act">' +
          (CFG.EXEMPLAR_URL ? '<a class="chip-btn" href="' + esc(CFG.EXEMPLAR_URL) + '" target="_blank" rel="noopener">See good answers</a>' : '') + '<button type="button" class="chip-btn" data-act="askabout" data-id="' + c.id + '">Ask privately</button></div></div>';
      }).join('') + '</section>';
    }
    if (!S.checks.length) h += '<div class="q-empty glass q-i"><h2>Start with one topic</h2><p>Think of one thing in one course that you are not fully sure about. Add it above and rate it honestly. That is the whole first step.</p></div>';
    cs.forEach(function (c) {
      var list = S.checks.filter(function (x) { return x.course === c; }).sort(function (a, b) { return a.level - b.level; });
      h += '<section class="q-course q-i"><h2>' + esc(cname(c)) + ' <small>' + c + '</small></h2>' + feelRow(c);
      if (list.length) h += '<div class="q-list">' + list.map(function (t) {
        var prev = t.h && t.h.length > 1 ? t.h[t.h.length - 2].l : null, trend = prev == null ? '' : t.level > prev ? '<em class="up">▲ up from ' + LV[prev] + '</em>' : t.level < prev ? '<em class="dn">▼ down from ' + LV[prev] + '</em>' : '';
        return '<article class="q-card glass"><div class="q-card-top"><h3>' + esc(t.topic) + '</h3>' + trend + '</div>' + lvlBtns(t.id, t.level) +
          '<div class="q-card-foot"><span>Last updated ' + fmtS(parse(lastChange(t))) + '</span><button type="button" class="chip-btn danger" data-act="del" data-id="' + t.id + '">Delete</button></div></article>';
      }).join('') + '</div>';
      h += '</section>';
    });
    return h;
  }

  /* ---------- ask privately ---------- */
  var DISTRESS = /(kill myself|end my life|suicid|want to die|hurt myself|self[- ]?harm|cut myself|abus(e|ed|ing)\b|hits? me|beat(s|ing)? me|molest|rape|not safe|unsafe at home|no point (in )?(living|going on)|can'?t go on)/i;
  function matchFaq(text) {
    var t = ' ' + text.toLowerCase() + ' ', scored = [];
    FAQ.forEach(function (f) { var s = 0; f.k.forEach(function (k) { if (t.indexOf(k) > -1) s++; }); if (s > 0) scored.push({ f: f, s: s }); });
    return scored.sort(function (a, b) { return b.s - a.s; }).slice(0, 2).map(function (x) { return x.f; });
  }
  function faqHtml(list) {
    if (!list.length) return '';
    return '<div class="q-faq"><h3>This may already help</h3>' + list.map(function (f) { return '<details><summary>' + esc(f.q) + '</summary><p>' + esc(f.a) + '</p></details>'; }).join('') + '<p class="q-faq-by">Learnovia guidance. You can still send your question.</p></div>';
  }
  function receiptHtml(r) {
    var st = r.status === 'answered' ? '<span class="q-pill ok">Answered</span>' : r.status === 'gone' ? '<span class="q-pill">Not found</span>' : '<span class="q-pill">Waiting</span>';
    return '<article class="q-card glass"><div class="q-card-top"><h3>' + esc(r.snippet) + '</h3>' + st + '</div><p class="q-meta">' + esc(cname(r.course)) + ' · asked ' + fmtS(new Date(r.at)) + ' · code <code>' + showCode(r.code) + '</code></p>' +
      (r.answer ? '<div class="q-answer"><b>Answer</b><p>' + esc(r.answer).replace(/\n/g, '<br>') + '</p></div>' : '') +
      '<div class="q-card-foot"><button type="button" class="chip-btn" data-act="recheck" data-code="' + r.code + '">Check for an answer</button><button type="button" class="chip-btn danger" data-act="delq" data-code="' + r.code + '">Delete</button></div></article>';
  }
  function viewAsk() {
    var u = user(), cs = u.courses, h = head('Ask privately', 'Ask the question you are afraid to ask.', 'Your question is sent without your name or account attached. ' + esc(CFG.ASK_REPLY_TIME || ''));
    h += '<div class="q-priv glass q-i"><b>How this works.</b> You get a one-time code when you send. The code is the only way to read the answer, so keep it. We do not store who asked, so we cannot recover a lost code. Please do not put your name or other private details in your question.</div>';
    if (lastCode) {
      h += '<div class="q-code glass q-i"><span class="eyebrow">Sent</span><h2>Your code</h2><div class="q-code-big" id="qCode">' + showCode(lastCode) + '</div><p>Write it down or copy it. Come back to this page to see the answer. It is also kept on this device.</p><button type="button" class="chip-btn" data-act="copycode">Copy code</button><button type="button" class="chip-btn" data-act="hidecode">Done</button></div>';
    }
    h += '<div id="care">' + (careFor ? careHtml() : '') + '</div>';
    h += '<form id="qAsk" class="q-add glass q-i" novalidate><div class="q-add-row"><label class="fld"><span>About</span><select id="kCourse"><option value="">Not about one course</option>' + cs.map(function (c) { return '<option value="' + c + '"' + (prefill && prefill.course === c ? ' selected' : '') + '>' + esc(cname(c)) + '</option>'; }).join('') + '</select></label></div>' +
      '<label class="fld"><span>Your question</span><textarea id="kText" maxlength="800" rows="5" placeholder="Write it however it comes out. You do not need to make it sound clever.">' + esc(prefill ? prefill.text : '') + '</textarea></label><div class="q-count"><span id="kCount">0</span> / 800</div>' +
      '<div id="faqm">' + (prefill ? faqHtml(matchFaq(prefill.text)) : '') + '</div><p class="auth-err" id="kErr" role="alert"></p><button class="primary-btn" type="submit">Send privately</button></form>';
    prefill = null;
    h += '<section class="q-course q-i"><h2>My questions</h2>' + (A.list.length ? '<div class="q-list">' + A.list.map(receiptHtml).join('') + '</div>' : '<p class="q-none">Nothing sent yet.</p>') +
      '<form id="qCodeForm" class="q-codeform" novalidate><label class="fld grow"><span>Have a code from another device?</span><input id="cIn" type="text" maxlength="12" placeholder="XXXXX-XXXXX" autocomplete="off"></label><button class="chip-btn" type="submit">Add</button></form></section>';
    return h;
  }
  function careHtml() {
    return '<div class="q-care glass"><h2>Before you send</h2><p>' + esc(CFG.SUPPORT_NOTE || '') + '</p><p>This box is read by a person, but not instantly, and we cannot reach you because we do not know who you are. If you need help today, please speak to someone near you.</p><div class="q-care-act"><button type="button" class="primary-btn" data-act="sendanyway">Send my question anyway</button><button type="button" class="ghost-btn" data-act="notnow">Not now</button></div></div>';
  }
  var prefill = null;
  function doSend() {
    var text = careFor.text, course = careFor.course; careFor = null;
    var code = rnd(CODE_ALPHA, 10), btn = document.querySelector('#qAsk button[type=submit]'); if (btn) { btn.disabled = true; btn.textContent = 'Sending…'; }
    CLOUD.rpc('ask_question', { p_course: course || null, p_body: text, p_code: code }).then(function () {
      A.list.unshift({ code: code, course: course, snippet: text.length > 90 ? text.slice(0, 90).replace(/\s+\S*$/, '') + '…' : text, at: Date.now(), status: 'waiting' }); saveA(); lastCode = code; render(false);
    }).catch(function (x) { if (btn) { btn.disabled = false; btn.textContent = 'Send privately'; } var er = document.getElementById('kErr'); if (er) er.textContent = x && x.network ? 'We can’t reach the server. Check your connection and try again. Your text is still here.' : (x && x.message) || 'Could not send. Try again.'; });
  }
  function checkAnswers(force) {
    if (checking || !CLOUD) return; var todo = A.list.filter(function (r) { return r.status !== 'answered' && (force || r.status !== 'gone'); }).slice(0, 12); if (!todo.length) return;
    checking = true; var changed = false;
    Promise.all(todo.map(function (r) {
      return CLOUD.rpc('get_answer', { p_code: r.code }).then(function (d) {
        if (!d) { if (r.status !== 'gone') { r.status = 'gone'; changed = true; } return; }
        if (d.answer && d.answer !== r.answer) { r.answer = d.answer; r.status = 'answered'; r.answeredAt = d.answered_at; changed = true; }
      }).catch(function () { /* offline: try again later */ });
    })).then(function () { checking = false; if (changed) { saveA(); if (location.hash.replace(/^#\/?/, '') === 'ask' && !rendering) { var ae = document.activeElement; if (!ae || !/INPUT|TEXTAREA|SELECT/.test(ae.tagName)) render(false); } } });
  }

  /* ---------- stories ---------- */
  function viewStories() {
    var h = head('Stories', 'You are not the first.', 'Short stories about getting unstuck. They are composites built from common patterns, not one real student.');
    h += '<div class="q-stories">' + STORIES.map(function (s) {
      return '<article class="q-story glass q-i"><div class="q-story-top"><span class="q-pill">' + esc(s.course) + '</span><span class="q-meta">' + esc(s.read) + ' read</span></div><h2>' + esc(s.title) + '</h2>' + s.body.map(function (p) { return '<p>' + esc(p) + '</p>'; }).join('') +
        '<div class="q-try"><b>Try this tonight</b><p>' + esc(s.tries) + '</p></div></article>';
    }).join('') + '</div>';
    return h;
  }

  /* ---------- family ---------- */
  function snapHtml(snap, name, at, message) {
    var h = '';
    if (snap.message) h += '<div class="q-note glass q-i"><b>A note from ' + esc(name) + '</b><p>' + esc(snap.message) + '</p></div>';
    h += '<div class="q-courses q-i">' + (snap.courses || []).map(function (c) {
      var bar = '';
      if (c.counts) { var tot = c.counts[1] + c.counts[2] + c.counts[3] + c.counts[4]; bar = tot ? '<div class="q-bar" aria-hidden="true">' + [4, 3, 2, 1].map(function (l) { return c.counts[l] ? '<i class="q-b' + l + '" style="flex:' + c.counts[l] + '"></i>' : ''; }).join('') + '</div><p class="q-meta">' + [4, 3, 2, 1].filter(function (l) { return c.counts[l]; }).map(function (l) { return c.counts[l] + ' ' + LV[l].toLowerCase(); }).join(' · ') + ' of ' + tot + ' topics</p>' : '<p class="q-meta">No topics rated yet.</p>'; }
      var names = c.working && c.working.length ? '<p class="q-meta"><b>Working on:</b> ' + c.working.map(esc).join(', ') + '</p>' : '';
      return '<article class="q-card glass"><h3>' + esc(c.name) + '</h3>' + bar + names + '</article>';
    }).join('') + '</div>';
    if (snap.effort) h += '<div class="q-effort glass q-i"><h2>Effort in the last 7 days</h2><div class="q-stats"><div class="q-st"><b>' + snap.effort.minutes + '</b><span>minutes of focused study</span></div><div class="q-st"><b>' + snap.effort.steps + '</b><span>study steps completed</span></div></div></div>';
    if (snap.marks && snap.marks.length) h += '<div class="q-effort glass q-i"><h2>Marks so far</h2>' + snap.marks.map(function (m) { return '<p class="q-markrow"><b>' + esc(m.name) + '</b><span>average ' + m.avg + '%' + (m.target ? ' · aiming for ' + m.target + '%' : '') + '</span></p>'; }).join('') + '</div>';
    return h;
  }
  function parentTips() {
    return '<section class="q-tips glass q-i"><h2>How to help</h2><ul><li>Ask “What is one thing that got clearer this week?” before asking about marks.</li><li>Notice effort, such as study steps done and focus time, not only results.</li><li>If a topic is “lost” or “shaky”, ask what would help. A solution from you is usually less useful than a calm question.</li><li>This summary is shared by the student. Please do not use it to compare them with others.</li></ul></section>';
  }
  function optsFrom(S0) { return (S0.share && S0.share.opts) || { counts: true, names: false, effort: true, marks: false, message: '' }; }
  function viewFamily() {
    var o = optsFrom(S), sh = S.share, link = sh ? location.origin + location.pathname + '?share=' + sh.token : '';
    var h = head('Family', 'Share progress on your terms.', 'You decide whether a parent or guardian sees anything, and exactly what. They never need an account.');
    h += '<div class="q-priv glass q-i"><b>Your choice, always.</b> Only the options you tick go into the summary. It never includes your private notes, your questions, or how you rated your feelings. You can update it or switch it off whenever you like.</div>';
    h += '<form id="qShare" class="q-add glass q-i" novalidate><h2>' + (sh ? 'What your family sees' : 'Create a family link') + '</h2>' +
      '<label class="q-chk"><input type="checkbox" id="oCounts"' + (o.counts ? ' checked' : '') + '> <span><b>How sure I am, per course</b><em>Counts only, such as “3 solid, 2 shaky”</em></span></label>' +
      '<label class="q-chk"><input type="checkbox" id="oNames"' + (o.names ? ' checked' : '') + '> <span><b>Names of topics I am working on</b><em>The topics you rated Lost or Shaky</em></span></label>' +
      '<label class="q-chk"><input type="checkbox" id="oEffort"' + (o.effort ? ' checked' : '') + '> <span><b>My study effort this week</b><em>Focus minutes and steps done, from Term Planner</em></span></label>' +
      '<label class="q-chk"><input type="checkbox" id="oMarks"' + (o.marks ? ' checked' : '') + '> <span><b>My marks</b><em>Average per course, from Term Planner. Off unless you choose it</em></span></label>' +
      '<label class="fld"><span>A short note to them (optional)</span><textarea id="oMsg" maxlength="240" rows="3" placeholder="e.g. I am working on chemistry this month and would like your support.">' + esc(o.message || '') + '</textarea></label>' +
      '<p class="auth-err" id="sErr2" role="alert"></p>' + (shareMsg ? '<p class="auth-ok">' + esc(shareMsg) + '</p>' : '') +
      '<div class="q-share-act"><button class="primary-btn" type="submit"' + (building ? ' disabled' : '') + '>' + (building ? 'Working…' : sh ? 'Update what they see' : 'Create link') + '</button>' + (sh ? '<button type="button" class="chip-btn danger" data-act="unshare">Stop sharing</button>' : '') + '</div></form>';
    if (sh) {
      h += '<div class="q-link glass q-i"><h2>Your family link</h2><p>Anyone with this link can see the summary below. Send it only to people you trust. It stops working after 60 days, or sooner if you stop sharing.</p><div class="q-link-box" id="qLink">' + esc(link) + '</div><button type="button" class="chip-btn" data-act="copylink">Copy link</button><p class="q-meta">Last updated ' + fmtS(new Date(sh.at)) + '</p></div>';
      h += '<section class="q-preview q-i"><h2>What they see</h2><div class="q-preview-box">' + snapHtml(sh.snap || {}, first(user()), sh.at, '') + '</div></section>';
    }
    return h;
  }
  function buildSnapshot(o) {
    var u = user(), sn = { v: 1, message: (o.message || '').trim(), courses: [], effort: null, marks: null };
    u.courses.forEach(function (c) {
      var list = S.checks.filter(function (x) { return x.course === c; }), e = { name: cname(c), code: c };
      if (o.counts) e.counts = counts(list);
      if (o.names) e.working = list.filter(function (x) { return x.level <= 2; }).map(function (x) { return x.topic; }).slice(0, 8);
      sn.courses.push(e);
    });
    if (!(o.effort || o.marks)) return Promise.resolve(sn);
    return CLOUD.readApp('planner').then(function (doc) {
      var P = null; try { var ks = doc && doc.keys || {}; var kk = Object.keys(ks).filter(function (k) { return k.indexOf('planner:') === 0 && k.indexOf('planner:timer:') !== 0; })[0]; P = kk ? JSON.parse(ks[kk].v) : null; } catch (e) { P = null; }
      if (!P) { if (o.effort) sn.effort = { minutes: 0, steps: 0 }; if (o.marks) sn.marks = []; return sn; }
      var cut = ymd(addDays(today(), -7));
      if (o.effort) {
        var min = 0, steps = 0; (P.sessions || []).forEach(function (s) { if (s.date > cut) min += s.min || 0; });
        (P.items || []).forEach(function (it) { (it.steps || []).forEach(function (s) { if (s.done && s.doneAt && s.doneAt > cut) steps++; }); });
        sn.effort = { minutes: min, steps: steps };
      }
      if (o.marks) {
        var by = {}; (P.items || []).forEach(function (it) { if (it.mark != null && !it.example) { (by[it.course] = by[it.course] || []).push(it.mark); } });
        sn.marks = Object.keys(by).filter(function (c) { return u.courses.indexOf(c) > -1; }).map(function (c) { var a = by[c], avg = Math.round(a.reduce(function (x, y) { return x + y; }, 0) / a.length); return { name: cname(c), avg: avg, target: P.targets && P.targets[c] ? P.targets[c] : null }; });
      }
      return sn;
    });
  }
  function pushShare() {
    var o = { counts: document.getElementById('oCounts').checked, names: document.getElementById('oNames').checked, effort: document.getElementById('oEffort').checked, marks: document.getElementById('oMarks').checked, message: document.getElementById('oMsg').value.replace(/\s+/g, ' ').trim() };
    building = true; shareMsg = ''; render(false);
    buildSnapshot(o).then(function (snap) {
      var token = S.share ? S.share.token : rnd('abcdefghijkmnpqrstuvwxyz23456789', 28), now = new Date();
      return CLOUD.rest('POST', 'share_links?on_conflict=user_id', [{ user_id: CLOUD.userId(), token: token, name: first(user()), snapshot: snap, updated_at: now.toISOString(), expires_at: new Date(now.getTime() + 60 * 864e5).toISOString() }], 'resolution=merge-duplicates,return=minimal')
        .then(function () { var was = !!S.share; S.share = { token: token, opts: o, at: now.getTime(), snap: snap }; save(); shareMsg = was ? 'Updated. Your family sees the new version now.' : 'Link created. Copy it below and send it to someone you trust.'; });
    }).then(function () { building = false; render(false); })
      .catch(function (x) { building = false; render(false); var er = document.getElementById('sErr2'); if (er) er.textContent = x && x.network ? 'We can’t reach the server. Try again when you are online.' : (x && x.message) || 'Could not save. Try again.'; });
  }

  /* ---------- the parent's page: no account, read-only ---------- */
  function parentPage(token) {
    document.body.classList.add('parent-view'); document.title = 'Quiet Room · Shared progress';
    main.innerHTML = '<div class="home pl"><div class="q-wait">Opening…</div></div>';
    var done = function (inner) { main.innerHTML = '<div class="home pl fresh">' + inner + '</div>'; var i = 0; main.querySelectorAll('.q-i').forEach(function (el) { el.style.setProperty('--i', Math.min(i++, 12)); }); };
    if (!CLOUD) { done(head('Shared progress', 'This link cannot open here.', 'The server is not connected.')); return; }
    CLOUD.rpc('get_share', { p_token: token }, true).then(function (d) {
      if (!d || !d.snapshot) { done(head('Shared progress', 'This link is no longer active.', 'The student may have switched it off, or it has expired. They can send you a new one.')); return; }
      var nm = d.name || 'A student';
      done(head('Shared progress', esc(nm) + '’s progress', 'Shared by ' + esc(nm) + ' on ' + fmtS(new Date(d.updated_at)) + '. ' + esc(nm) + ' chose what appears here and can switch it off at any time.') + snapHtml(d.snapshot, nm, d.updated_at) + parentTips());
    }).catch(function (x) { done(head('Shared progress', 'We could not open this link.', x && x.network ? 'Check your internet connection and try again.' : 'Please ask the student for a new link.')); });
  }

  /* ---------- routing ---------- */
  function placeInk(h) {
    var ink = tabsEl.querySelector('.tab-ink'), cur = h.split('/')[0].split('#')[0], a = tabsEl.querySelector('[data-tab="' + (TABS.indexOf(cur) >= 0 ? cur : '') + '"]');
    tabsEl.querySelectorAll('a').forEach(function (x) { x.classList.toggle('on', x === a); });
    if (a && ink) { ink.style.width = a.offsetWidth + 'px'; ink.style.transform = 'translateX(' + a.offsetLeft + 'px)'; ink.style.opacity = 1; }
  }
  function render(fresh) {
    var h = location.hash.replace(/^#\/?/, '');
    if (window.ExemplarAuth.handle(h)) return;
    load();
    var v = h.split('#')[0].split('/')[0], html, title = 'My check-in';
    if (v === 'ask') { html = viewAsk(); title = 'Ask privately'; }
    else if (v === 'stories') { html = viewStories(); title = 'Stories'; }
    else if (v === 'family') { html = viewFamily(); title = 'Family'; }
    else html = viewCheck();
    document.title = 'Quiet Room · ' + title;
    rendering = true;
    try { if (document.activeElement && document.activeElement.blur && main.contains(document.activeElement)) document.activeElement.blur(); } catch (x) { /* fine */ }
    main.innerHTML = '<div class="home pl' + (fresh ? ' fresh' : '') + '">' + html + '</div>';
    rendering = false;
    var i = 0; main.querySelectorAll('.q-i').forEach(function (el) { el.style.setProperty('--i', Math.min(i++, 14)); });
    placeInk(v);
    var kt = document.getElementById('kText'); if (kt) { document.getElementById('kCount').textContent = kt.value.length; }
    if (fresh) window.scrollTo(0, 0);
    if (v === 'ask' && fresh) checkAnswers(false);
  }
  var shareToken = null; try { shareToken = new URLSearchParams(location.search).get('share'); } catch (e) { shareToken = null; }
  if (shareToken && /^[a-z0-9]{20,40}$/i.test(shareToken)) { parentPage(shareToken); return; }
  window.addEventListener('hashchange', function () { render(true); });
  addEventListener('resize', function () { placeInk(location.hash.replace(/^#\/?/, '')); });
  window.addEventListener('learnovia:status', function () { /* sync status line lives in the account menu */ });

  /* ---------- actions ---------- */
  var newLv = 2;
  function findC(id) { return S.checks.filter(function (x) { return x.id === id; })[0]; }
  function copy(text, ok) { try { navigator.clipboard.writeText(text).then(function () { say(ok); }, function () { say('Select the text and copy it.'); }); } catch (e) { say('Select the text and copy it.'); } }
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-act]'); if (!b || !user() || parentOnly()) return;
    var act = b.getAttribute('data-act'), id = b.getAttribute('data-id');
    if (act === 'newlv') { newLv = +b.getAttribute('data-l'); document.querySelectorAll('#aLv .q-l').forEach(function (x) { var on = +x.getAttribute('data-l') === newLv; x.classList.toggle('on', on); x.setAttribute('aria-pressed', on); }); }
    else if (act === 'lvl') { var c = findC(id), l = +b.getAttribute('data-l'); if (c && c.level !== l) { c.h = c.h || []; c.h.push({ d: ymd(today()), l: l }); c.level = l; c.u = Date.now(); save(); say(l >= 3 ? 'Good. Noting that.' : 'Honest is good. Noted.'); render(false); } }
    else if (act === 'feel') { S.feel[b.getAttribute('data-course') + '|' + ymd(weekStart(today()))] = +b.getAttribute('data-l'); save(); render(false); }
    else if (act === 'del') {
      if (armed === id) { S.checks = S.checks.filter(function (x) { return x.id !== id; }); S.del.push(id); armed = null; save(); say('Deleted.'); render(false); }
      else { armed = id; b.textContent = 'Tap again to delete'; b.classList.add('armed'); setTimeout(function () { if (armed === id) { armed = null; b.textContent = 'Delete'; b.classList.remove('armed'); } }, 3000); }
    }
    else if (act === 'askabout') { var cc = findC(id); prefill = { course: cc.course, text: 'I am finding "' + cc.topic + '" hard. ' }; location.hash = '#/ask'; }
    else if (act === 'copycode') copy(lastCode, 'Code copied.');
    else if (act === 'hidecode') { lastCode = null; render(false); }
    else if (act === 'sendanyway') { doSend(); }
    else if (act === 'notnow') { careFor = null; var cr = document.getElementById('care'); if (cr) cr.innerHTML = ''; }
    else if (act === 'recheck') { var r = A.list.filter(function (x) { return x.code === b.getAttribute('data-code'); })[0]; if (r) { if (r.status === 'gone') r.status = 'waiting'; checkAnswers(true); say('Checking…'); } }
    else if (act === 'delq') {
      var code = b.getAttribute('data-code'); if (armed === code) { armed = null; A.list = A.list.filter(function (x) { return x.code !== code; }); saveA(); (CLOUD ? CLOUD.rpc('delete_question', { p_code: code }) : Promise.resolve()).catch(function () { /* local copy is gone either way */ }); say('Deleted.'); render(false); }
      else { armed = code; b.textContent = 'Tap again to delete'; b.classList.add('armed'); setTimeout(function () { if (armed === code) { armed = null; b.textContent = 'Delete'; b.classList.remove('armed'); } }, 3000); }
    }
    else if (act === 'copylink') copy(location.origin + location.pathname + '?share=' + S.share.token, 'Link copied.');
    else if (act === 'unshare') {
      if (armed === 'unshare') { armed = null; building = true; render(false); CLOUD.rest('DELETE', 'share_links?user_id=eq.' + CLOUD.userId()).then(function () { S.share = null; save(); shareMsg = 'Sharing is off. The old link no longer works.'; }).catch(function () { shareMsg = 'Could not switch it off right now. Try again online.'; }).then(function () { building = false; render(false); }); }
      else { armed = 'unshare'; b.textContent = 'Tap again to stop sharing'; b.classList.add('armed'); setTimeout(function () { if (armed === 'unshare') { armed = null; b.textContent = 'Stop sharing'; b.classList.remove('armed'); } }, 3000); }
    }
  });
  function parentOnly() { return document.body.classList.contains('parent-view'); }
  document.addEventListener('input', function (e) {
    if (e.target.id === 'kText') {
      document.getElementById('kCount').textContent = e.target.value.length;
      var f = document.getElementById('faqm'); if (f) f.innerHTML = e.target.value.length > 12 ? faqHtml(matchFaq(e.target.value)) : '';
    }
  });
  document.addEventListener('submit', function (e) {
    var id = e.target.id; if (!user()) return;
    if (id === 'qAdd') {
      e.preventDefault(); var t = document.getElementById('aTopic').value.replace(/\s+/g, ' ').trim(), er = document.getElementById('aErr');
      if (!t) { er.textContent = 'Write the topic or skill first.'; return; }
      var course = document.getElementById('aCourse').value;
      if (S.checks.some(function (c) { return c.course === course && c.topic.toLowerCase() === t.toLowerCase(); })) { er.textContent = 'You already have that one. Update its level instead.'; return; }
      S.checks.push({ id: uid(), course: course, topic: t, level: newLv, h: [{ d: ymd(today()), l: newLv }], created: ymd(today()), u: Date.now() }); save(); say('Added. Thank you for being honest.'); render(false);
    } else if (id === 'qAsk') {
      e.preventDefault(); var text = document.getElementById('kText').value.replace(/[ \t]+/g, ' ').trim(), ke = document.getElementById('kErr');
      if (text.length < 5) { ke.textContent = 'Write a little more so we can help.'; return; }
      if (!CLOUD) { ke.textContent = 'The server is not connected.'; return; }
      careFor = { text: text, course: document.getElementById('kCourse').value };
      if (DISTRESS.test(text)) { var cr = document.getElementById('care'); cr.innerHTML = careHtml(); cr.scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
      doSend();
    } else if (id === 'qCodeForm') {
      e.preventDefault(); var cd = cleanCode(document.getElementById('cIn').value);
      if (!/^[A-HJ-NP-Z2-9]{10}$/.test(cd)) { say('That code does not look right. It has 10 letters and numbers.'); return; }
      if (A.list.some(function (r) { return r.code === cd; })) { say('That one is already here.'); return; }
      A.list.unshift({ code: cd, course: '', snippet: 'Question from another device', at: Date.now(), status: 'waiting' }); saveA(); render(false); checkAnswers(true);
    } else if (id === 'qShare') { e.preventDefault(); pushShare(); }
  });
  document.addEventListener('keydown', function (e) {
    if (!user() || /INPUT|TEXTAREA|SELECT/.test((e.target || {}).tagName || '')) return;
    var k = { '1': '#/', '2': '#/ask', '3': '#/stories', '4': '#/family' }[e.key]; if (k && !e.metaKey && !e.ctrlKey) location.hash = k;
  });

  render(true);
})();
