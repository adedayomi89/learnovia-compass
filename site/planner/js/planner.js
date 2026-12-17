/* TERM PLANNER (Cluster 2 prototype). Local-first: everything is saved in this browser, per signed-in student.
   Rules, not magic: every date, step and number below comes from a plain rule you can read in this file. */
(function () {
  var SUBJ = window.EXEMPLAR_SUBJECTS || {}, METH = window.PLANNER_METHODS || [], CFG = window.PLANNER_CONFIG || {};
  var main = document.getElementById('main'), tabsEl = document.getElementById('tabs'), toastEl = document.getElementById('toast');
  var S = null, tt, armed = null, popId = null, rendering = false;

  /* ---------- helpers ---------- */
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function p2(n) { return (n < 10 ? '0' : '') + n; }
  function ymd(d) { return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()); }
  function parse(s) { var a = s.split('-'); return new Date(+a[0], +a[1] - 1, +a[2]); }
  function today() { var d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }
  function addDays(d, n) { var x = new Date(d); x.setDate(x.getDate() + n); return x; }
  function diff(a, b) { return Math.round((a - b) / 864e5); }
  function weekStart(d) { var x = new Date(d); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function fmt(d) { return d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }); }
  function fmtS(d) { return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }); }
  function rel(n) { return n < 0 ? (-n) + (n === -1 ? ' day ago' : ' days ago') : n === 0 ? 'today' : n === 1 ? 'tomorrow' : 'in ' + n + ' days'; }
  function get(k, d) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }
  function put(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* fine */ } }
  function say(m) { toastEl.textContent = m; toastEl.classList.add('show'); clearTimeout(tt); tt = setTimeout(function () { toastEl.classList.remove('show'); }, 2800); }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function user() { return window.ExemplarAuth && window.ExemplarAuth.user(); }
  function load() { var u = user(); S = get('planner:' + u.email, { items: [], targets: {}, sessions: [] }); if (!S.sessions) S.sessions = []; }
  function save() { put('planner:' + user().email, S); }
  function cname(c) { return SUBJ[c] ? SUBJ[c].name : c; }

  /* ---------- the rules ---------- */
  var TYPES = {
    'Test': { h: 8, steps: ['List the topics and gather past questions', 'Close the book: self-test by topic', 'Fix the gaps the self-test showed', 'Do a timed practice paper', 'Light review, then rest'], methods: ['retrieval', 'spaced', 'errors'] },
    'Exam': { h: 12, steps: ['List every topic and gather past papers', 'Close the book: self-test by topic', 'Fix the gaps the self-test showed', 'Do a timed practice paper', 'Review the error log', 'Light review, then rest'], methods: ['spaced', 'retrieval', 'errors'] },
    'Quiz': { h: 3, steps: ['Review the notes once', 'Close the book and self-test', 'Redo what you missed'], methods: ['retrieval'] },
    'Lab report': { h: 6, steps: ['Read the rubric and plan the sections', 'Process the data and draw the graphs', 'Write the analysis and conclusion', 'Check each part against the rubric', 'Final read and submit'], methods: ['rubric', 'explain'], exemplar: true },
    'Essay': { h: 8, steps: ['Unpack the question and read the rubric', 'Gather evidence and sources', 'Outline your argument', 'Write the first draft', 'Revise against the rubric', 'Final read and submit'], methods: ['rubric', 'practice'], exemplar: true },
    'Assignment': { h: 5, steps: ['Read the task and rubric', 'Do the main work', 'Check it against the rubric', 'Final read and submit'], methods: ['rubric', 'practice'], exemplar: true },
    'Presentation': { h: 5, steps: ['Decide your one key message', 'Build slides and notes', 'Rehearse out loud', 'Rehearse with a timer and a listener', 'Final check'], methods: ['explain', 'practice'] }
  };
  var TYPE_NAMES = Object.keys(TYPES);

  function plan(item, keep) {
    var t = TYPES[item.type] || TYPES.Assignment, td = today(), due = parse(item.due), avail = diff(due, td);
    var span = clamp(Math.ceil((item.hours || t.h) / 1.5) + 2, 3, 14);
    span = Math.min(span, Math.max(avail, 1));
    var start = addDays(due, -span); if (start < td) start = td;
    var n = t.steps.length, done = {};
    (keep || []).forEach(function (s) { if (s.done) done[s.t] = true; });
    return t.steps.map(function (text, i) {
      var off = n === 1 ? 0 : Math.round(i / (n - 1) * (span - 1));
      var d = addDays(start, off); if (avail >= 1 && d >= due) d = addDays(due, -1);
      return { t: text, date: ymd(d), done: !!done[text] };
    });
  }
  function weightOf(it) { return it.weight == null ? 10 : it.weight; }
  function itemDone(it) { return !!it.done; }
  function priority(it) { var left = Math.max(1, diff(parse(it.due), today())); return weightOf(it) / left; }
  function stepsDone(it) { return it.steps.filter(function (s) { return s.done; }).length; }

  function weekLoads(weeks) {
    var ws = weekStart(today()), out = [];
    for (var i = 0; i < weeks; i++) {
      var a = addDays(ws, i * 7), b = addDays(a, 7);
      var its = S.items.filter(function (it) { var d = parse(it.due); return !it.done && d >= a && d < b; });
      var load = its.reduce(function (s, it) { return s + weightOf(it); }, 0);
      out.push({ start: a, items: its, load: load, crunch: its.length >= 3 || load >= 40 });
    }
    return out;
  }

  /* ---------- pieces ---------- */
  function tag(it) { return '<span class="tag course">' + esc(it.course) + '</span><span class="tag">' + esc(it.type) + '</span>'; }
  function stepRow(it, s, i, showDate) {
    var td = today(), d = parse(s.date), od = !s.done && d < td;
    return '<li class="pl-step' + (s.done ? ' done' : '') + (od ? ' late' : '') + '">' +
      '<button type="button" class="pl-check' + (popId === it.id + ':' + i ? ' pop' : '') + '" data-act="step" data-id="' + it.id + '" data-i="' + i + '" role="checkbox" aria-checked="' + s.done + '" aria-label="' + esc(s.t) + '"><svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg></button>' +
      '<span class="pl-step-t">' + esc(s.t) + (showDate ? '<small>' + (od ? 'Overdue · was ' : '') + fmt(d) + '</small>' : '') + '</span></li>';
  }
  function whyLine(it) {
    var n = diff(parse(it.due), today());
    return 'Due ' + rel(n) + (it.weight != null ? ' · worth ' + it.weight + '% of your term mark' : '') + ' · ' + stepsDone(it) + ' of ' + it.steps.length + ' steps done';
  }
  function exemplarLink(it) {
    return CFG.EXEMPLAR_URL && TYPES[it.type] && TYPES[it.type].exemplar ? '<a class="pl-link" href="' + esc(CFG.EXEMPLAR_URL) + '" target="_blank" rel="noopener">See what Level 4 looks like →</a>' : '';
  }
  function empty() {
    return '<div class="pl-empty glass pl-i"><div class="pl-empty-art" aria-hidden="true"><i></i><i></i><i></i></div><h2>Your term starts here</h2>' +
      '<p>Add the assessments you know about, with their due dates. The planner puts them on one timeline, breaks each into steps, and warns you before the heavy weeks.</p>' +
      '<div class="pl-empty-actions"><a class="primary-btn" href="#/add">Add your first assessment</a><button type="button" class="ghost-btn" data-act="example">Try an example term</button></div></div>';
  }
  function head(eyebrow, title, sub, extra) {
    return '<header class="pl-head pl-i"><div><span class="eyebrow">' + eyebrow + '</span><h1>' + title + '</h1>' + (sub ? '<p class="lead">' + sub + '</p>' : '') + '</div>' + (extra || '') + '</header>';
  }
  function addBtn() { return '<a class="primary-btn" href="#/add">+ Add assessment</a>'; }

  /* ---------- views ---------- */
  function viewToday(fresh) {
    var u = user(), hr = new Date().getHours(), g = hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening';
    var open = S.items.filter(function (it) { return !it.done; });
    if (!S.items.length) return head('Today', g + ', ' + esc(u.name.split(' ')[0]) + '.', 'Know what to study today, not just what to worry about.') + empty();
    var td = today(), steps = [];
    var tds = ymd(td);
    open.forEach(function (it) { it.steps.forEach(function (s, i) { if (!s.done || s.doneAt === tds) steps.push({ it: it, s: s, i: i, d: parse(s.date) }); }); });
    steps.sort(function (a, b) { return a.d - b.d || priority(b.it) - priority(a.it); });
    var now = steps.filter(function (x) { return x.d <= td || x.s.doneAt === tds; }), soon = steps.filter(function (x) { return !x.s.done && x.d > td && diff(x.d, td) <= 3; });
    var todo = now.filter(function (x) { return !x.s.done; });
    var pastDue = open.filter(function (it) { return parse(it.due) < td; });
    var next7 = open.filter(function (it) { var n = diff(parse(it.due), td); return n >= 0 && n <= 7; }).length;
    var loads = weekLoads(8), crunches = loads.filter(function (w) { return w.crunch; });

    function group(list, cls) {
      var by = {}, order = [];
      list.forEach(function (x) { if (!by[x.it.id]) { by[x.it.id] = []; order.push(x.it); } by[x.it.id].push(x); });
      order.sort(function (a, b) { return priority(b) - priority(a); });
      return order.map(function (it) {
        return '<article class="pl-task glass ' + (cls || '') + ' pl-i"><div class="pl-task-head"><div class="pl-tags">' + tag(it) + '</div><h3>' + esc(it.title) + '</h3><p>' + whyLine(it) + '</p></div>' +
          '<ul class="pl-steps">' + by[it.id].map(function (x) { return stepRow(it, x.s, x.i, x.d < td); }).join('') + '</ul>' + exemplarLink(it) + '</article>';
      }).join('');
    }

    var top = (todo[0] || soon[0] || {}).it, mids = top ? (TYPES[top.type] || TYPES.Assignment).methods.slice(0, 2).map(function (id) { return METH.filter(function (m) { return m.id === id; })[0]; }).filter(Boolean) : [];
    var strip = '<section class="pl-strip glass pl-i"><div class="pl-strip-head"><h2>The next eight weeks</h2><span>' + (crunches.length ? '<b class="warn">' + crunches.length + ' heavy ' + (crunches.length === 1 ? 'week' : 'weeks') + '</b>' : 'No crunch weeks ahead') + '</span></div><div class="pl-bars">' +
      loads.map(function (w, i) {
        var h = clamp(w.load / 60, .06, 1) * 100;
        return '<div class="pl-bar' + (w.crunch ? ' crunch' : '') + (i === 0 ? ' now' : '') + '" title="' + (w.items.length ? w.items.length + ' due, ' + w.load + '% of term weight' : 'Nothing due') + '"><i style="--h:' + h.toFixed(0) + '%;--j:' + i + '"></i><span>' + (i === 0 ? 'This wk' : fmtS(w.start)) + '</span></div>';
      }).join('') + '</div>' +
      (crunches.length ? '<ul class="pl-warn">' + crunches.slice(0, 3).map(function (w) {
        var big = w.items.slice().sort(function (a, b) { return weightOf(b) - weightOf(a); })[0], st = big.steps[0] ? parse(big.steps[0].date) : null;
        return '<li><b>Week of ' + fmtS(w.start) + ':</b> ' + w.items.length + ' things due (' + w.items.map(function (it) { return esc(it.title); }).join(', ') + '). ' + (st ? 'Start “' + esc(big.title) + '” by ' + fmt(st) + '.' : '') + '</li>';
      }).join('') + '</ul>' : '') + '</section>';

    return head('Today · ' + fmt(td), g + ', ' + esc(u.name.split(' ')[0]) + '.', todo.length ? 'You have <b>' + todo.length + '</b> ' + (todo.length === 1 ? 'step' : 'steps') + ' for today. Start at the top.' : now.length ? 'Everything planned for today is done. Well done.' : 'Nothing is due to start today. Here is what is coming.', addBtn()) +
      '<div class="pl-stats pl-i"><div><b>' + next7 + '</b><span>due in the next 7 days</span></div><div><b>' + todo.length + '</b><span>steps left today</span></div><div><b>' + open.length + '</b><span>assessments open</span></div></div>' +
      (pastDue.length ? '<aside class="pl-alert pl-i"><b>Past due:</b> ' + pastDue.map(function (it) { return esc(it.title); }).join(', ') + '. Mark it done, or update the date.</aside>' : '') +
      '<div class="pl-cols"><div class="pl-colmain">' +
      '<h2 class="msec pl-i">Do these today</h2>' + (now.length ? group(now) : '<p class="msub pl-i">Nothing to start today. Use the quiet time to start the next one early.</p>') +
      (soon.length ? '<h2 class="msec pl-i">Coming in the next three days</h2>' + group(soon, 'soon') : '') +
      '</div><aside class="pl-side">' + strip +
      (mids.length ? '<section class="pl-methods glass pl-i"><h3>For “' + esc(top.title) + '”</h3>' + mids.map(function (m) { return '<a href="#/methods#' + m.id + '"><b>' + esc(m.name) + '</b><span>' + esc(m.instead) + '</span></a>'; }).join('') + '</section>' : '') +
      '</aside></div>';
  }

  function viewTerm() {
    var td = today();
    if (!S.items.length) return head('Timeline', 'Everything due this term', '', addBtn()) + empty();
    var open = S.items.filter(function (it) { return !it.done; }).sort(function (a, b) { return a.due < b.due ? -1 : a.due > b.due ? 1 : 0; });
    var done = S.items.filter(itemDone);
    var groups = [], map = {};
    open.forEach(function (it) {
      var d = parse(it.due), label;
      if (d < td) label = 'Overdue';
      else { var ws = weekStart(d), w0 = weekStart(td), k = diff(ws, w0) / 7; label = k === 0 ? 'This week' : k === 1 ? 'Next week' : 'Week of ' + fmtS(ws); }
      if (!map[label]) { map[label] = []; groups.push(label); }
      map[label].push(it);
    });
    function card(it) {
      var d = parse(it.due), n = diff(d, td), pct = it.steps.length ? Math.round(100 * stepsDone(it) / it.steps.length) : 0;
      return '<article class="pl-item glass pl-i' + (it.done ? ' isdone' : '') + (n < 0 && !it.done ? ' late' : '') + '"><div class="pl-date"><b>' + d.getDate() + '</b><span>' + d.toLocaleDateString('en-GB', { month: 'short' }) + '</span></div>' +
        '<div class="pl-main"><div class="pl-tags">' + tag(it) + '</div><h3>' + esc(it.title) + '</h3><p>' + fmt(d) + ' · ' + rel(n) + (it.weight != null ? ' · ' + it.weight + '% of term' : '') + '</p>' +
        '<div class="pl-prog" aria-hidden="true"><i style="width:' + pct + '%"></i></div>' +
        '<details class="pl-det"><summary>' + stepsDone(it) + ' of ' + it.steps.length + ' steps done</summary><ul class="pl-steps">' + it.steps.map(function (s, i) { return stepRow(it, s, i, true); }).join('') + '</ul>' + exemplarLink(it) + '</details></div>' +
        '<div class="pl-actions"><button type="button" class="chip-btn" data-act="done" data-id="' + it.id + '">' + (it.done ? 'Reopen' : 'Mark done') + '</button><a class="chip-btn" href="#/edit/' + it.id + '">Edit</a><button type="button" class="chip-btn danger" data-act="del" data-id="' + it.id + '">Delete</button></div></article>';
    }
    var hasEx = S.items.some(function (it) { return it.example; });
    return head('Timeline', 'Everything due this term', 'Open an item to see its steps.', addBtn() + (hasEx ? '<button type="button" class="ghost-btn" data-act="clear-ex">Remove examples</button>' : '')) +
      groups.map(function (g) { return '<section class="pl-group"><h2 class="msec pl-i' + (g === 'Overdue' ? ' late' : '') + '">' + g + '</h2><div class="pl-list">' + map[g].map(card).join('') + '</div></section>'; }).join('') +
      (done.length ? '<section class="pl-group"><h2 class="msec pl-i">Completed</h2><div class="pl-list">' + done.map(card).join('') + '</div></section>' : '');
  }

  function courseStats(code) {
    var its = S.items.filter(function (it) { return it.course === code; }), target = S.targets[code] || 80;
    var marked = its.filter(function (it) { return it.mark != null && it.weight != null; });
    var wDone = marked.reduce(function (s, it) { return s + it.weight; }, 0), pts = marked.reduce(function (s, it) { return s + it.weight * it.mark / 100; }, 0);
    var o = { its: its, target: target, wDone: wDone, pts: pts, avg: wDone ? pts / wDone * 100 : null, msg: '' };
    if (!its.length) o.msg = 'Add assessments for this course to start tracking.';
    else if (!wDone) o.msg = 'Enter a mark and a weight to see where you stand.';
    else if (wDone >= 100) o.msg = 'All weighted work is marked. Final: ' + (pts).toFixed(1) + '%.';
    else {
      var need = (target - pts) / (100 - wDone) * 100;
      o.need = need;
      o.msg = need <= 0 ? 'You have already secured ' + target + '%. Keep going.' : need > 100 ? target + '% is out of reach with the work left. Aim for ' + Math.round(clamp((pts + (100 - wDone)) , 0, 100)) + '% as the best case, and look at a lower target.' : 'To finish on ' + target + '%, aim for about <b>' + Math.ceil(need) + '%</b> on the remaining ' + (100 - wDone) + '% of the term.';
    }
    return o;
  }
  function viewMarks() {
    var cs = user().courses;
    return head('Marks', 'How your effort turns into marks', 'Enter each mark and its weight (from your teacher). The planner shows your average so far and what you need next.') +
      '<div class="pl-marks">' + cs.map(function (c) {
        var st = courseStats(c), pct = st.avg == null ? 0 : clamp(st.avg, 0, 100);
        return '<section class="pl-course glass pl-i"><div class="pl-course-head"><div><span class="tag course">' + c + '</span><h3>' + esc(cname(c)) + '</h3></div>' +
          '<div class="pl-ring" style="--p:' + pct.toFixed(0) + '"><b>' + (st.avg == null ? '–' : Math.round(st.avg) + '%') + '</b><small>so far</small></div></div>' +
          '<label class="pl-target">Target <input type="number" min="50" max="100" value="' + st.target + '" data-act="target" data-course="' + c + '" aria-label="Target mark for ' + esc(cname(c)) + '">%</label>' +
          (st.its.length ? '<table class="pl-tbl"><thead><tr><th>Assessment</th><th>Weight %</th><th>Mark %</th></tr></thead><tbody>' + st.its.map(function (it) {
            return '<tr><td>' + esc(it.title) + '<small>' + fmtS(parse(it.due)) + '</small></td><td><input type="number" min="0" max="100" step="1" value="' + (it.weight == null ? '' : it.weight) + '" placeholder="–" data-act="weight" data-id="' + it.id + '" aria-label="Weight"></td><td><input type="number" min="0" max="100" step="0.5" value="' + (it.mark == null ? '' : it.mark) + '" placeholder="–" data-act="mark" data-id="' + it.id + '" aria-label="Mark"></td></tr>';
          }).join('') + '</tbody></table>' : '') +
          st.its.filter(function (it) { return it.mark != null && it.mark < 90; }).map(function (it) {
            return '<div class="pl-cause"><small>What cost you marks on “' + esc(it.title) + '”?</small><div>' + Object.keys(CAUSES).map(function (k) { var on = (it.causes || []).indexOf(k) >= 0; return '<button type="button" class="pl-chip' + (on ? ' on' : '') + '" data-act="cause" data-id="' + it.id + '" data-c="' + k + '" aria-pressed="' + on + '">' + CAUSES[k] + '</button>'; }).join('') + '</div></div>';
          }).join('') +
          '<p class="pl-msg">' + st.msg + '</p></section>';
      }).join('') + '</div><p class="msub pl-i">Weights are a share of your term mark, so they should add up to 100 across the term. Use the numbers your teacher gave you.</p>';
  }

  function viewForm(it) {
    var cs = user().courses, e = it || { course: cs[0], type: 'Test', title: '', due: '', weight: null, hours: null };
    return head(it ? 'Edit' : 'New assessment', it ? 'Edit assessment' : 'Add an assessment', 'Put it in now. The planner works out the steps and the dates.') +
      '<form class="pl-form glass pl-i" id="plForm" novalidate>' +
      '<label class="fld"><span>Course</span><select id="fCourse">' + cs.map(function (c) { return '<option value="' + c + '"' + (c === e.course ? ' selected' : '') + '>' + c + ' · ' + esc(cname(c)) + '</option>'; }).join('') + '</select></label>' +
      '<label class="fld"><span>Type</span><select id="fType">' + TYPE_NAMES.map(function (t) { return '<option' + (t === e.type ? ' selected' : '') + '>' + t + '</option>'; }).join('') + '</select></label>' +
      '<label class="fld wide"><span>Title</span><input id="fTitle" type="text" maxlength="80" placeholder="e.g. Unit 2 test" value="' + esc(e.title) + '"></label>' +
      '<label class="fld"><span>Due date</span><input id="fDue" type="date" value="' + esc(e.due) + '"></label>' +
      '<label class="fld"><span>Weight (% of term, optional)</span><input id="fWeight" type="number" min="0" max="100" placeholder="e.g. 15" value="' + (e.weight == null ? '' : e.weight) + '"></label>' +
      '<label class="fld"><span>Hours you expect to need (optional)</span><input id="fHours" type="number" min="1" max="60" placeholder="auto" value="' + (e.hours == null ? '' : e.hours) + '"></label>' +
      '<p class="auth-err wide" id="fErr" role="alert"></p>' +
      '<div class="pl-form-actions wide"><button class="primary-btn" type="submit">' + (it ? 'Save changes' : 'Add to my term') + '</button><a class="ghost-btn" href="#/term">Cancel</a></div></form>';
  }


  /* ---------- effort data ---------- */
  var CAUSES = { gaps: 'Content gaps', misread: 'Misread the question', thinking: "Didn't show thinking", time: 'Ran out of time', late: 'Started too late' };
  var CAUSE_METHODS = { gaps: ['retrieval', 'errors'], misread: ['practice', 'errors'], thinking: ['rubric', 'explain'], time: ['practice'], late: ['spaced'] };
  var CAUSE_WHY = { gaps: 'you said content gaps cost you marks', misread: 'you said misreading the question cost you marks', thinking: "you said you didn't show your thinking", time: 'you said you ran out of time', late: 'you said you started too late' };
  function mins(m) { var h = Math.floor(m / 60), r = Math.round(m % 60); return h ? h + 'h ' + (r ? r + 'm' : '') : r + 'm'; }
  function sessionsBetween(a, b) { return S.sessions.filter(function (x) { var d = parse(x.date); return d >= a && d < b; }); }
  function stepsBetween(a, b) {
    var n = 0; S.items.forEach(function (it) { it.steps.forEach(function (st) { if (st.done && st.doneAt) { var d = parse(st.doneAt); if (d >= a && d < b) n++; } }); }); return n;
  }
  function itemEffort(it) {
    return { min: S.sessions.filter(function (x) { return x.itemId === it.id; }).reduce(function (t, x) { return t + x.min; }, 0), steps: stepsDone(it), total: it.steps.length };
  }

  /* ---------- adaptive study methods ---------- */
  function recommend() {
    var sc = {}, td = today();
    function add(id, pts, why, first) { if (!sc[id]) sc[id] = { id: id, pts: 0, why: [] }; sc[id].pts += pts; if (why && sc[id].why.indexOf(why) < 0) { if (first) sc[id].why.unshift(why); else sc[id].why.push(why); } }
    S.items.filter(function (it) { return !it.done; }).forEach(function (it) {
      var n = diff(parse(it.due), td); if (n < 0 || n > 21) return;
      var wt = (n <= 7 ? 3 : 1.5) + weightOf(it) / 20;
      ((TYPES[it.type] || TYPES.Assignment).methods).forEach(function (id, k) { add(id, wt - k * .4, 'you have ' + (/^[aeiou]/i.test(it.type) ? 'an ' : 'a ') + it.type.toLowerCase() + ' ' + rel(n) + ' (' + it.title + ')'); });
    });
    var late = 0; S.items.forEach(function (it) { if (!it.done) it.steps.forEach(function (st) { if (!st.done && parse(st.date) < td) late++; }); });
    if (late >= 2) add('spaced', 4, 'you have ' + late + ' steps that slipped past their date', true);
    var cc = {}; S.items.forEach(function (it) { (it.causes || []).forEach(function (c) { cc[c] = (cc[c] || 0) + 1; }); });
    Object.keys(cc).forEach(function (c) { (CAUSE_METHODS[c] || []).forEach(function (id, k) { add(id, (3 - k * .5) * Math.min(cc[c], 3), CAUSE_WHY[c] + (cc[c] > 1 ? ' on ' + cc[c] + ' assessments' : ' on one assessment'), true); }); });
    user().courses.forEach(function (c) { var st = courseStats(c); if (st.avg != null && st.avg < st.target - 5) { add('rubric', 2.5, cname(c) + ' is at ' + Math.round(st.avg) + '%, below your ' + st.target + '% target'); add('practice', 2.5, cname(c) + ' is below your target, and practising the real task closes that gap fastest'); } });
    var wk = sessionsBetween(addDays(td, -6), addDays(td, 1)).reduce(function (t, x) { return t + x.min; }, 0), upcoming = S.items.some(function (it) { var n = diff(parse(it.due), td); return !it.done && n >= 0 && n <= 7; });
    if (upcoming && wk < 60) add('retrieval', 1.5, 'you have logged ' + mins(wk) + ' of focused time this week and something is due soon: short self-tests are the best use of an hour');
    var list = Object.keys(sc).map(function (k) { return sc[k]; }).sort(function (a, b) { return b.pts - a.pts; });
    return { list: list.slice(0, 3), personal: list.length > 0 };
  }

  /* ---------- focus timer ---------- */
  var T = null, tick = 0, TK = '';
  function timerLoad() {
    TK = 'planner:timer:' + user().email;
    T = get(TK, null) || { mode: 'focus', total: 25, running: false, endAt: 0, left: 25 * 60000, itemId: '' };
    if (T.running && Date.now() >= T.endAt) finishTimer(true);
    if (T.running) startTick();
  }
  function timerSave() { put(TK, T); }
  function startTick() { if (!tick) tick = setInterval(onTick, 500); }
  function stopTick() { clearInterval(tick); tick = 0; }
  function leftMs() { return T.running ? Math.max(0, T.endAt - Date.now()) : T.left; }
  function clock(ms) { var s = Math.ceil(ms / 1000); return p2(Math.floor(s / 60)) + ':' + p2(s % 60); }
  function chime() { try { var a = new (window.AudioContext || window.webkitAudioContext)(), t = a.currentTime; [660, 880].forEach(function (f, i) { var o = a.createOscillator(), g = a.createGain(); o.frequency.value = f; o.connect(g); g.connect(a.destination); g.gain.setValueAtTime(0, t + i * .22); g.gain.linearRampToValueAtTime(.16, t + i * .22 + .03); g.gain.exponentialRampToValueAtTime(.001, t + i * .22 + .7); o.start(t + i * .22); o.stop(t + i * .22 + .75); }); } catch (e) { /* fine */ } }
  function logSession(min) { if (min < 1) return; load(); S.sessions.push({ id: uid(), date: ymd(today()), min: Math.round(min), itemId: T.itemId || null }); save(); }
  function finishTimer(silent) {
    stopTick();
    var wasFocus = T.mode === 'focus', total = T.total;
    T.running = false; T.endAt = 0;
    if (wasFocus) { logSession(total); T.mode = 'break'; T.total = 5; } else { T.mode = 'focus'; T.total = 25; }
    T.left = T.total * 60000; timerSave();
    if (!silent) { chime(); say(wasFocus ? 'Focus session logged: ' + mins(total) + '. Take five.' : 'Break over. Ready when you are.'); }
    if (/^#\/(focus|progress)?$/.test(location.hash) || location.hash === '') render(false);
    pill();
  }
  function onTick() {
    if (!T || !T.running) { stopTick(); return; }
    var l = leftMs(); if (l <= 0) { finishTimer(false); return; }
    var el = document.getElementById('tmTime'); if (el) el.textContent = clock(l);
    var r = document.getElementById('tmRing'); if (r) r.style.setProperty('--p', (100 * (1 - l / (T.total * 60000))).toFixed(2));
    pill();
  }
  function pill() {
    var host = document.querySelector('.topbar-actions'); if (!host) return;
    var el = document.getElementById('tmPill'), show = T && T.running && !/^#\/focus/.test(location.hash) && user();
    if (!show) { if (el) el.remove(); return; }
    if (!el) { el = document.createElement('a'); el.id = 'tmPill'; el.className = 'tm-pill'; el.href = '#/focus'; host.insertBefore(el, host.firstChild); }
    el.innerHTML = '<i></i>' + (T.mode === 'focus' ? 'Focus ' : 'Break ') + clock(leftMs());
  }

  function viewFocus() {
    var td = today(), open = S.items.filter(function (it) { return !it.done; });
    var l = leftMs(), pct = 100 * (1 - l / (T.total * 60000));
    var today_s = sessionsBetween(td, addDays(td, 1)), tm = today_s.reduce(function (t, x) { return t + x.min; }, 0);
    function cls(it) {
      var n = diff(parse(it.due), td), late = it.steps.some(function (st) { return !st.done && parse(st.date) < td; });
      var urgent = n <= 4 || late, imp = weightOf(it) >= 15; return urgent && imp ? 0 : imp ? 1 : urgent ? 2 : 3;
    }
    var cells = [['Do now', 'Urgent and worth a lot'], ['Plan it', 'Worth a lot, not urgent yet'], ['Quick win', 'Urgent, smaller'], ['Later', 'Neither, for now']];
    var by = [[], [], [], []]; open.forEach(function (it) { by[cls(it)].push(it); });
    var presets = T.mode === 'focus' ? [15, 25, 45] : [5, 10];
    return head('Focus', 'One thing. Full attention.', 'Pick what you are working on, start the timer, and every finished session is counted toward your progress.') +
      '<div class="pl-cols"><div class="pl-colmain"><section class="tm glass pl-i"><div class="tm-modes"><button type="button" class="' + (T.mode === 'focus' ? 'on' : '') + '" data-act="tmode" data-m="focus">Focus</button><button type="button" class="' + (T.mode === 'break' ? 'on' : '') + '" data-act="tmode" data-m="break">Break</button></div>' +
      '<div class="tm-ring" id="tmRing" style="--p:' + pct.toFixed(2) + '"><div><b id="tmTime">' + clock(l) + '</b><small>' + (T.running ? 'running' : 'ready') + '</small></div></div>' +
      '<div class="tm-presets">' + presets.map(function (m) { return '<button type="button" class="chip-btn' + (T.total === m ? ' on' : '') + '" data-act="tpreset" data-m="' + m + '"' + (T.running ? ' disabled' : '') + '>' + m + ' min</button>'; }).join('') + '</div>' +
      (T.mode === 'focus' ? '<label class="tm-for">Working on <select id="tmItem" data-act="titem"><option value="">Something else</option>' + open.map(function (it) { return '<option value="' + it.id + '"' + (T.itemId === it.id ? ' selected' : '') + '>' + esc(it.title) + '</option>'; }).join('') + '</select></label>' : '') +
      '<div class="tm-actions">' + (T.running ? '<button type="button" class="primary-btn" data-act="tpause">Pause</button>' : '<button type="button" class="primary-btn" data-act="tstart">' + (l < T.total * 60000 ? 'Resume' : 'Start') + '</button>') +
      '<button type="button" class="ghost-btn" data-act="tstop">' + (T.mode === 'focus' ? 'Stop and log' : 'Skip break') + '</button></div>' +
      '<p class="msub tm-total">Today: <b>' + mins(tm) + '</b> focused in ' + today_s.length + ' ' + (today_s.length === 1 ? 'session' : 'sessions') + '</p></section></div>' +
      '<aside class="pl-side"><section class="pl-strip glass pl-i"><div class="pl-strip-head"><h2>What first?</h2><span>Urgent and important</span></div>' +
      (open.length ? '<div class="eis">' + cells.map(function (c, i) { return '<div class="eis-c e' + i + '"><h3>' + c[0] + '</h3><small>' + c[1] + '</small>' + (by[i].length ? by[i].map(function (it) { return '<button type="button" class="eis-i" data-act="tpick" data-id="' + it.id + '">' + esc(it.title) + '</button>'; }).join('') : '<em>Nothing here</em>') + '</div>'; }).join('') + '</div><p class="msub" style="margin-top:10px">Urgent means due within four days or running behind. Worth a lot means 15% or more of the term. Tap one to work on it.</p>' : '<p class="msub">Add assessments and this sorts them for you.</p>') + '</section></aside></div>';
  }

  /* ---------- weekly progress ---------- */
  function viewProgress() {
    var td = today(), ws = weekStart(td), W = 8, weeks = [];
    for (var i = W - 1; i >= 0; i--) {
      var a = addDays(ws, -i * 7), b = addDays(a, 7), ss = sessionsBetween(a, b), m = ss.reduce(function (t, x) { return t + x.min; }, 0);
      var marked = S.items.filter(function (it) { var d = parse(it.due); return it.mark != null && d >= a && d < b; });
      weeks.push({ a: a, min: m, n: ss.length, steps: stepsBetween(a, b), marked: marked, cur: i === 0 });
    }
    var max = Math.max.apply(null, weeks.map(function (w) { return w.min; }).concat([60]));
    var cur = weeks[W - 1], prev = weeks[W - 2], totalMin = S.sessions.reduce(function (t, x) { return t + x.min; }, 0), totalSteps = weeks.reduce(function (t, w) { return t + w.steps; }, 0);
    function delta(c, p, unit) { if (c === 0 && p === 0) return ''; var d = c - p; return '<em class="' + (d >= 0 ? 'up' : 'down') + '">' + (d >= 0 ? '▲ ' : '▼ ') + (Math.round(Math.abs(d) * 10) / 10) + (unit || '') + ' vs last week</em>'; }
    var pairs = S.items.filter(function (it) { return it.mark != null; }).map(function (it) { var e = itemEffort(it); return { it: it, e: e, score: e.min + e.steps * 15 }; }).filter(function (x) { return x.score > 0; });
    var insight = 'Log a few focus sessions and tick steps, then add the marks for finished work. This page will show whether the effort is paying off.';
    if (pairs.length >= 3) {
      var sorted = pairs.slice().sort(function (a, b) { return b.score - a.score; }), h = Math.ceil(sorted.length / 2), hi = sorted.slice(0, h), lo = sorted.slice(h);
      var avg = function (l) { return l.reduce(function (t, x) { return t + x.it.mark; }, 0) / l.length; }, dm = avg(hi) - avg(lo);
      insight = dm >= 3 ? 'The assessments where you put in more effort averaged <b>' + Math.round(avg(hi)) + '%</b>, against <b>' + Math.round(avg(lo)) + '%</b> where you put in less. Your effort is turning into marks.' : dm <= -3 ? 'More effort has not meant higher marks yet (' + Math.round(avg(hi)) + '% against ' + Math.round(avg(lo)) + '%). That usually points to <em>how</em> you are studying, not how much. Check the Study methods page.' : 'Marks are similar whether you put in more or less effort so far (about ' + Math.round(avg(hi)) + '%). A few more marked assessments will make the pattern clearer.';
    } else if (pairs.length) insight = 'You have ' + pairs.length + ' marked ' + (pairs.length === 1 ? 'assessment' : 'assessments') + ' with effort logged. With three or more, the planner can compare effort and marks.';
    return head('Progress', 'Your effort, week by week', 'Focused time and finished steps for the last eight weeks, with your marks beside them.') +
      '<div class="pl-stats pl-i"><div><b>' + mins(cur.min) + '</b><span>focused this week ' + delta(Math.round(cur.min / 60 * 10) / 10, Math.round(prev.min / 60 * 10) / 10, 'h') + '</span></div><div><b>' + cur.steps + '</b><span>steps finished this week ' + delta(cur.steps, prev.steps) + '</span></div><div><b>' + mins(totalMin) + '</b><span>focused in total · ' + totalSteps + ' steps in 8 weeks</span></div></div>' +
      '<section class="pl-strip glass pl-i"><div class="pl-strip-head"><h2>Focused time per week</h2><span>bars = time · below = steps and marks</span></div>' +
      '<div class="wk">' + weeks.map(function (w, i) {
        return '<div class="wk-c' + (w.cur ? ' now' : '') + '"><div class="wk-bar"><i style="--h:' + (w.min ? Math.max(4, w.min / max * 100) : 0).toFixed(0) + '%;--j:' + i + '" title="' + mins(w.min) + ' in ' + w.n + ' sessions"></i></div><b>' + (w.min ? mins(w.min) : '–') + '</b><small>' + (w.cur ? 'This week' : fmtS(w.a)) + '</small><span class="wk-steps">' + w.steps + (w.steps === 1 ? ' step' : ' steps') + '</span>' +
          (w.marked.length ? w.marked.map(function (it) { return '<span class="wk-mark" title="' + esc(it.title) + '">' + Math.round(it.mark) + '%</span>'; }).join('') : '<span class="wk-none"> </span>') + '</div>';
      }).join('') + '</div></section>' +
      '<aside class="pl-insight glass pl-i"><h3>Is it paying off?</h3><p>' + insight + '</p></aside>' +
      (pairs.length ? '<section class="pl-i"><h2 class="msec">Effort and mark, assessment by assessment</h2><div class="pl-list">' + pairs.sort(function (a, b) { return a.it.due < b.it.due ? 1 : -1; }).map(function (x) {
        return '<article class="pl-item glass" style="grid-template-columns:1fr auto"><div class="pl-main"><div class="pl-tags">' + tag(x.it) + '</div><h3>' + esc(x.it.title) + '</h3><p>' + mins(x.e.min) + ' focused · ' + x.e.steps + ' of ' + x.e.total + ' steps done</p></div><div class="pl-ring" style="--p:' + Math.round(x.it.mark) + ';width:64px;height:64px"><b>' + Math.round(x.it.mark) + '%</b></div></article>';
      }).join('') + '</div></section>' : '');
  }

  function viewMethods() {
    var rec = recommend(), byId = {}; METH.forEach(function (m) { byId[m.id] = m; });
    function card(m, why) {
      return '<article class="pl-m glass pl-i" id="m-' + m.id + '"><span class="pl-instead">' + esc(m.instead) + '</span><h3>' + esc(m.name) + '</h3>' + (why ? '<p class="pl-because"><b>Why this, for you:</b> ' + why + '.</p>' : '') + '<p>' + esc(m.why) + '</p>' +
        '<details><summary>How to do it · ' + esc(m.time) + '</summary><ol>' + m.how.map(function (h) { return '<li>' + esc(h) + '</li>'; }).join('') + '</ol></details></article>';
    }
    var recIds = rec.list.map(function (r) { return r.id; });
    var top = rec.list.length ? '<h2 class="msec pl-i">Recommended for you right now</h2><div class="pl-meth">' + rec.list.map(function (r) { return card(byId[r.id], r.why.slice(0, 2).join('; and ')); }).join('') + '</div>' : '<aside class="pl-insight glass pl-i"><h3>These will adapt to you</h3><p>Add your assessments, mark the finished ones, and say what cost you marks. The three habits shown here will change to match, with the reason beside each. Until then, these are good starting points.</p></aside><h2 class="msec pl-i">Good places to start</h2><div class="pl-meth">' + ['retrieval', 'practice', 'spaced'].map(function (id) { return card(byId[id], ''); }).join('') + '</div>';
    var rest = METH.filter(function (m) { return recIds.indexOf(m.id) < 0 && (rec.list.length || ['retrieval', 'practice', 'spaced'].indexOf(m.id) < 0); });
    return head('Study methods', 'Same hours. Better marks.', 'Habits that match how you are marked. The first three change as your term changes.', '<span class="tag review ok">Course teacher verified</span>') + top +
      (rest.length ? '<h2 class="msec pl-i">All study methods</h2><div class="pl-meth">' + rest.map(function (m) { return card(m, ''); }).join('') + '</div>' : '');
  }

  /* ---------- router ---------- */
  var TABS = ['', 'term', 'focus', 'progress', 'marks', 'methods'];
  function placeInk(h) {
    var ink = tabsEl.querySelector('.tab-ink'), cur = h.split('/')[0].split('#')[0], a = tabsEl.querySelector('[data-tab="' + (TABS.indexOf(cur) >= 0 ? cur : (cur === 'add' || cur === 'edit' ? 'term' : '')) + '"]');
    tabsEl.querySelectorAll('a').forEach(function (x) { x.classList.toggle('on', x === a); });
    if (a && ink) { ink.style.width = a.offsetWidth + 'px'; ink.style.transform = 'translateX(' + a.offsetLeft + 'px)'; ink.style.opacity = 1; }
  }
  function render(fresh) {
    var h = location.hash.replace(/^#\/?/, '');
    if (window.ExemplarAuth.handle(h)) return;
    load(); if (!T || TK !== 'planner:timer:' + user().email) { stopTick(); timerLoad(); }
    var parts = h.split('#')[0].split('/'), v = parts[0], html, title = 'Today';
    if (v === 'term') { html = viewTerm(); title = 'Timeline'; }
    else if (v === 'focus') { html = viewFocus(); title = 'Focus'; }
    else if (v === 'progress') { html = viewProgress(); title = 'Progress'; }
    else if (v === 'marks') { html = viewMarks(); title = 'Marks'; }
    else if (v === 'methods') { html = viewMethods(); title = 'Study methods'; }
    else if (v === 'add') { html = viewForm(null); title = 'Add assessment'; }
    else if (v === 'edit') { var it = S.items.filter(function (x) { return x.id === parts[1]; })[0]; if (!it) { location.hash = '#/term'; return; } html = viewForm(it); title = 'Edit'; }
    else html = viewToday();
    document.title = 'Term Planner · ' + title;
    rendering = true;
    try { if (document.activeElement && document.activeElement.blur && main.contains(document.activeElement)) document.activeElement.blur(); } catch (x) { /* fine */ }
    main.innerHTML = '<div class="home pl' + (fresh ? ' fresh' : '') + '">' + html + '</div>';
    rendering = false;
    var i = 0; main.querySelectorAll('.pl-i').forEach(function (el) { el.style.setProperty('--i', Math.min(i++, 14)); });
    placeInk(v); pill();
    if (fresh) { window.scrollTo(0, 0); var m = h.split('#')[1]; if (m) { var t = document.getElementById('m-' + m); if (t) setTimeout(function () { t.scrollIntoView({ behavior: 'smooth', block: 'center' }); }, 400); } }
    popId = null;
  }
  window.addEventListener('hashchange', function () { render(true); });
  addEventListener('resize', function () { placeInk(location.hash.replace(/^#\/?/, '')); });

  /* ---------- actions ---------- */
  function find(id) { return S.items.filter(function (x) { return x.id === id; })[0]; }
  function sample() {
    var cs = user().courses, td = today(), defs = [
      ['Unit test', 'Test', 3, 15], ['Lab report', 'Lab report', 6, 10], ['Essay draft', 'Essay', 7, 15], ['Quiz', 'Quiz', 8, 5], ['Presentation', 'Presentation', 14, 10], ['Midterm exam', 'Exam', 23, 20]];
    defs.forEach(function (d, i) {
      var c = cs[i % cs.length], it = { id: uid(), course: c, type: d[1], title: cname(c) + ' · ' + d[0], due: ymd(addDays(td, d[2])), weight: d[3], hours: null, done: false, mark: null, example: true };
      it.steps = plan(it); S.items.push(it);
    });
    /* a little history, so the Progress page shows how effort builds */
    var past = [['Quiz 1', 'Quiz', -38, 5, 58, 1], ['Lab report 1', 'Lab report', -24, 10, 66, 3], ['Unit 1 test', 'Test', -10, 15, 76, 5]];
    past.forEach(function (d, i) {
      var c = cs[i % cs.length], it = { id: uid(), course: c, type: d[1], title: cname(c) + ' · ' + d[0], due: ymd(addDays(td, d[2])), weight: d[3], hours: null, done: true, mark: d[4], example: true };
      var t = TYPES[d[1]], n = t.steps.length, k = Math.min(n, d[5] + 1);
      it.steps = t.steps.map(function (text, j) { var dd = addDays(parse(it.due), -(n - j)); return { t: text, date: ymd(dd), done: j < k, doneAt: j < k ? ymd(dd) : undefined }; });
      it.causes = d[4] < 70 ? ['gaps', 'late'] : [];
      S.items.push(it);
            for (var j = 0; j < d[5] + 1; j++) S.sessions.push({ id: uid(), date: ymd(addDays(parse(it.due), -(n - j) - 1)), min: 25, itemId: it.id, example: true });
    });
    for (var w = 6; w >= 1; w--) { var cnt = Math.max(0, 7 - w - 1); for (var q = 0; q < cnt; q++) S.sessions.push({ id: uid(), date: ymd(addDays(td, -w * 7 + q + 1)), min: 25 + (q % 2) * 20, itemId: null, example: true }); }
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-act]'); if (!b || !user()) return;
    var act = b.getAttribute('data-act'), id = b.getAttribute('data-id');
    if (act === 'step') { var it = find(id), i = +b.getAttribute('data-i'); it.steps[i].done = !it.steps[i].done; if (it.steps[i].done) it.steps[i].doneAt = ymd(today()); else delete it.steps[i].doneAt; popId = it.steps[i].done ? id + ':' + i : null; save(); render(false); }
    else if (act === 'done') { var it2 = find(id); it2.done = !it2.done; save(); say(it2.done ? 'Marked done. Nice work.' : 'Reopened.'); render(false); }
    else if (act === 'del') {
      if (armed === id) { S.items = S.items.filter(function (x) { return x.id !== id; }); armed = null; save(); say('Deleted.'); render(false); }
      else { armed = id; b.textContent = 'Tap again to delete'; b.classList.add('armed'); setTimeout(function () { if (armed === id) { armed = null; b.textContent = 'Delete'; b.classList.remove('armed'); } }, 3000); }
    }
    else if (act === 'tstart') { if (T.running) return; var ms = leftMs(); T.running = true; T.endAt = Date.now() + ms; timerSave(); startTick(); say(T.mode === 'focus' ? 'Focus started. One thing at a time.' : 'Break started.'); render(false); }
    else if (act === 'tpause') { T.left = leftMs(); T.running = false; T.endAt = 0; timerSave(); stopTick(); render(false); pill(); }
    else if (act === 'tstop') { if (T.mode === 'focus') { var el = T.total * 60000 - leftMs(); var ranMin = Math.floor(el / 60000); stopTick(); T.running = false; T.endAt = 0; if (ranMin >= 1) { logSession(ranMin); say('Logged ' + ranMin + ' min.'); } T.left = T.total * 60000; timerSave(); render(false); pill(); } else { T.mode = 'focus'; T.total = 25; T.running = false; T.left = 25 * 60000; stopTick(); timerSave(); render(false); pill(); } }
    else if (act === 'tmode') { if (T.running) return; T.mode = b.getAttribute('data-m'); T.total = T.mode === 'focus' ? 25 : 5; T.left = T.total * 60000; timerSave(); render(false); }
    else if (act === 'tpreset') { if (T.running) return; T.total = +b.getAttribute('data-m'); T.left = T.total * 60000; timerSave(); render(false); }
    else if (act === 'tpick') { if (T.running) return; T.mode = 'focus'; T.itemId = id; if (T.total < 15) { T.total = 25; } T.left = T.total * 60000; timerSave(); say('Ready to work on it. Press Start.'); render(false); }
    else if (act === 'cause') { var it3 = find(id), c = b.getAttribute('data-c'); it3.causes = it3.causes || []; var ix = it3.causes.indexOf(c); if (ix >= 0) it3.causes.splice(ix, 1); else it3.causes.push(c); save(); render(false); }
    else if (act === 'example') { sample(); save(); say('Example term added. Remove it any time from the Timeline.'); render(false); }
    else if (act === 'clear-ex') { S.items = S.items.filter(function (x) { return !x.example; }); S.sessions = S.sessions.filter(function (x) { return !x.example; }); save(); say('Examples removed.'); render(false); }
  });
  document.addEventListener('change', function (e) {
    var t = e.target, act = t.getAttribute && t.getAttribute('data-act'); if (!act || !user() || rendering) return;
    if (act === 'titem') { T.itemId = t.value; timerSave(); return; }
    if (act === 'target') { S.targets[t.getAttribute('data-course')] = clamp(+t.value || 80, 50, 100); }
    else { var it = find(t.getAttribute('data-id')); if (!it) return; var v = t.value === '' ? null : clamp(+t.value, 0, 100); if (act === 'weight') it.weight = v; else { it.mark = v; if (v != null && !it.done) it.done = true; } }
    save(); render(false);
  });
  document.addEventListener('submit', function (e) {
    if (e.target.id !== 'plForm' || !user()) return;
    e.preventDefault();
    var title = document.getElementById('fTitle').value.replace(/\s+/g, ' ').trim(), due = document.getElementById('fDue').value;
    var w = document.getElementById('fWeight').value, hr = document.getElementById('fHours').value;
    function bad(m) { var er = document.getElementById('fErr'); er.textContent = m; var c = er.closest('.pl-form'); c.classList.remove('shake'); void c.offsetWidth; c.classList.add('shake'); }
    if (!title) return bad('Give it a short title.');
    if (!due) return bad('Choose the due date.');
    var h = location.hash.replace(/^#\/?/, '').split('/'), editing = h[0] === 'edit' ? find(h[1]) : null;
    var data = { course: document.getElementById('fCourse').value, type: document.getElementById('fType').value, title: title, due: due, weight: w === '' ? null : clamp(+w, 0, 100), hours: hr === '' ? null : clamp(+hr, 1, 60) };
    if (editing) { Object.assign(editing, data); editing.steps = plan(editing, editing.steps); editing.example = false; say('Saved.'); }
    else { var it = Object.assign({ id: uid(), done: false, mark: null }, data); it.steps = plan(it); S.items.push(it); say('Added. Your steps are on the Today page.'); }
    save(); location.hash = '#/term';
  });
  document.addEventListener('keydown', function (e) {
    if (!user() || /INPUT|TEXTAREA|SELECT/.test((e.target || {}).tagName || '')) return;
    var k = { '1': '#/', '2': '#/term', '3': '#/focus', '4': '#/progress', '5': '#/marks', '6': '#/methods', 'n': '#/add' }[e.key]; if (k && !e.metaKey && !e.ctrlKey) location.hash = k;
  });

  render(true);
})();
