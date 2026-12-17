/* LEARNOVIA HUB. One sign-in, four apps. Each app answers one thing students told us hurts. */
(function () {
  var SUBJ = window.EXEMPLAR_SUBJECTS || {}, main = document.getElementById('main'), toastEl = document.getElementById('toast');
  var APPS = [
    { id: 'exemplar', path: 'exemplar/', n: 'Exemplar', pain: 'I don’t know what good looks like.', d: 'See real model answers at four levels, with the rubric in plain words, for every course.', cta: 'Open Exemplar', tone: 'a' },
    { id: 'planner', path: 'planner/', n: 'Term Planner', pain: 'I’m working hard but not smart.', d: 'Turn every deadline into small daily steps, track your marks, and use study methods that fit.', cta: 'Open Planner', tone: 'b' },
    { id: 'quiet', path: 'quiet/', n: 'Quiet Room', pain: 'I’m afraid to be seen struggling.', d: 'A private place to be honest about where you are, ask without your name, and share progress with family.', cta: 'Open Quiet Room', tone: 'c' },
    { id: 'map', path: 'map/', n: 'Course Map', pain: 'My resources don’t match my syllabus.', d: 'Your courses unit by unit in plain words, pace checks, help hours in your time zone, and a question board.', cta: 'Open Course Map', tone: 'd' }
  ];
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function user() { return window.ExemplarAuth && window.ExemplarAuth.user(); }
  function last() { try { return JSON.parse(localStorage.getItem('learnovia:last') || 'null'); } catch (e) { return null; } }

  /* ---------- first-time tour ---------- */
  var STEPS = [
    { e: 'Welcome', t: 'One sign-in, four tools.', p: ['Compass is built around what Grade 12 students told us hurts most. Each tool answers one of those worries, and they all share the account you just made.', 'This takes about a minute. You can skip it and replay it any time from the bottom of this page.'] },
    { e: 'Exemplar', t: 'See what good looks like.', q: '“I don’t know what good looks like.”', p: ['Real model answers at four levels for each course, with the marking rubric explained in plain words. Open one before you write your own.'] },
    { e: 'Term Planner', t: 'Work smarter, not just harder.', q: '“I’m working hard but not smart.”', p: ['Add your deadlines and get small daily steps. Track your marks and see which study methods fit you.'] },
    { e: 'Quiet Room', t: 'Honest, and private.', q: '“I’m afraid to be seen struggling.”', p: ['Your check-ins are for you. Nobody at school sees them. You can ask a question without your name, and only choose to share progress with family if you want to.'] },
    { e: 'Course Map', t: 'Your syllabus, in plain words.', q: '“My resources don’t match my syllabus.”', p: ['Your courses unit by unit, a pace check, help hours shown in your own time, and a question board.'] },
    { e: 'Last thing', t: 'Keep it on your phone.', p: ['You can add Compass to your home screen so it opens like an app. Look for the “Put Compass on your phone” card on this page, or “Install on this device” in the Apps menu. Your courses are under your profile (top right), up to 5.'] }
  ];
  var tourEl = null, tourI = 0, tourPrevFocus = null;
  function tourKey() { var u = user(); return 'learnovia:tour:' + (u && u.email || ''); }
  function tourSeen() { try { return localStorage.getItem(tourKey()) === '1'; } catch (e) { return false; } }
  function tourDone() { try { localStorage.setItem(tourKey(), '1'); } catch (e) { /* fine */ } }
  function tourStop() {
    if (!tourEl) return; tourDone(); var el = tourEl; tourEl = null; document.removeEventListener('keydown', tourKeys, true);
    el.style.transition = 'opacity .35s'; el.style.opacity = '0'; setTimeout(function () { el.remove(); }, 360);
    document.body.style.overflow = ''; if (tourPrevFocus && tourPrevFocus.focus) { try { tourPrevFocus.focus(); } catch (e) { /* fine */ } }
  }
  function tourKeys(e) {
    if (!tourEl) return;
    if (e.key === 'Escape') { e.preventDefault(); tourStop(); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); tourGo(1); } else if (e.key === 'ArrowLeft') { e.preventDefault(); tourGo(-1); }
    else if (e.key === 'Tab') { var f = tourEl.querySelectorAll('button'); if (!f.length) return; var a = f[0], z = f[f.length - 1]; if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); } else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); } }
  }
  function tourGo(d) { var n = tourI + d; if (n < 0) return; if (n >= STEPS.length) { tourStop(); return; } tourI = n; tourDraw(); }
  function tourDraw() {
    var s = STEPS[tourI], last = tourI === STEPS.length - 1;
    tourEl.querySelector('.tour-card').innerHTML = '<div class="tour-step" aria-live="polite"><span class="eyebrow">' + esc(s.e) + ' · ' + (tourI + 1) + ' of ' + STEPS.length + '</span><h2 id="tourT">' + esc(s.t) + '</h2>' + (s.q ? '<p class="tour-quote">' + esc(s.q) + '</p>' : '') + s.p.map(function (x) { return '<p>' + esc(x) + '</p>'; }).join('') + '</div>' +
      '<div class="tour-dots" aria-hidden="true">' + STEPS.map(function (x, i) { return '<i' + (i === tourI ? ' class="on"' : '') + '></i>'; }).join('') + '</div>' +
      '<div class="tour-nav">' + (last ? '' : '<button type="button" class="tour-skip" data-tour="skip">Skip tour</button>') + (tourI > 0 ? '<button type="button" class="ghost-btn" data-tour="back">Back</button>' : '') + '<button type="button" class="primary-btn" data-tour="next">' + (last ? 'Start using Compass' : 'Next') + '</button></div>';
    var nb = tourEl.querySelector('[data-tour=next]'); if (nb) nb.focus();
  }
  function tour() {
    if (tourEl) return; tourI = 0; tourPrevFocus = document.activeElement;
    tourEl = document.createElement('div'); tourEl.className = 'tour'; tourEl.setAttribute('role', 'dialog'); tourEl.setAttribute('aria-modal', 'true'); tourEl.setAttribute('aria-labelledby', 'tourT');
    tourEl.innerHTML = '<div class="tour-card"></div>'; document.body.appendChild(tourEl); document.body.style.overflow = 'hidden';
    tourEl.addEventListener('click', function (e) { var b = e.target.closest && e.target.closest('[data-tour]'); if (!b) { if (e.target === tourEl) tourStop(); return; } var a = b.getAttribute('data-tour'); if (a === 'skip') tourStop(); else tourGo(a === 'back' ? -1 : 1); });
    document.addEventListener('keydown', tourKeys, true); tourDraw();
  }
  /* ---------- install card ---------- */
  function installCard() {
    var LI = window.LearnoviaInstall; if (!LI || LI.standalone()) return '';
    if (LI.can()) return '<div class="hub-install glass q-i" id="hubInstall"><div><b>Put Compass on your phone</b><span>Opens like an app, straight from your home screen.</span></div><button type="button" class="primary-btn" data-act="install">Install</button></div>';
    if (LI.ios()) return '<div class="hub-install glass q-i" id="hubInstall"><div><b>Put Compass on your phone</b><span>In Safari, tap the Share button, then “Add to Home Screen”.</span></div></div>';
    return '';
  }
  function render(fresh) {
    var h = location.hash.replace(/^#\/?/, '');
    if (window.ExemplarAuth.handle(h)) return;
    var u = user(), hr = new Date().getHours(), g = hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening', l = last(), lapp = l && APPS.filter(function (a) { return a.id === l.id; })[0];
    var html = '<header class="pl-head q-i"><div><span class="eyebrow">Learnovia Compass</span><h1>' + g + ', ' + esc(String(u.name || '').split(' ')[0] || 'there') + '.</h1><p class="lead">Four tools, one sign-in. Pick whichever matches how today feels.</p></div></header>';
    if (lapp) html += '<a class="hub-last glass q-i" href="' + lapp.path + '"><span class="eyebrow">Pick up where you left off</span><b>' + esc(lapp.n) + '</b><span class="hub-arrow" aria-hidden="true">→</span></a>';
    html += '<div class="hub-grid">' + APPS.map(function (a) {
      return '<a class="hub-card hub-' + a.tone + ' glass q-i" href="' + a.path + '"><span class="hub-pain">“' + esc(a.pain) + '”</span><h2>' + esc(a.n) + '</h2><p>' + esc(a.d) + '</p><span class="hub-cta">' + esc(a.cta) + ' <i aria-hidden="true">→</i></span></a>';
    }).join('') + '</div>';
    html = html.replace('<div class="hub-grid">', installCard() + '<div class="hub-grid">');
    html += '<section class="hub-courses q-i"><h2>Your courses</h2><div class="hub-chips">' + (u.courses || []).map(function (c) { return '<span class="q-pill">' + esc(SUBJ[c] ? SUBJ[c].name : c) + ' · ' + esc(c) + '</span>'; }).join('') + '</div><p class="q-meta">Change them in your profile (top right). You can have up to 5.</p><div class="hub-extra"><button type="button" class="chip-btn" data-act="tour">Take the tour again</button></div></section>';
    document.title = 'Learnovia Compass · Your Grade 12 toolkit';
    main.innerHTML = '<div class="home pl' + (fresh ? ' fresh' : '') + '">' + html + '</div>';
    var i = 0; main.querySelectorAll('.q-i').forEach(function (el) { el.style.setProperty('--i', Math.min(i++, 14)); });
    if (fresh) window.scrollTo(0, 0);
    if (!tourSeen()) setTimeout(function () { if (user() && !tourSeen() && !document.querySelector('.tour')) tour(); }, 700);
  }
  document.addEventListener('click', function (e) { var b = e.target.closest && e.target.closest('[data-act]'); if (!b || !main.contains(b)) return; var a = b.getAttribute('data-act'); if (a === 'tour') tour(); else if (a === 'install' && window.LearnoviaInstall) window.LearnoviaInstall.ask(); });
  document.addEventListener('learnovia:install', function () { var el = document.getElementById('hubInstall'), c = installCard(); if (!el && c) { var g = main.querySelector('.hub-grid'); if (g) g.insertAdjacentHTML('beforebegin', c); } else if (el && !c) el.remove(); else if (el && c) el.outerHTML = c; });
  window.addEventListener('hashchange', function () { render(true); });
  render(true);
})();
