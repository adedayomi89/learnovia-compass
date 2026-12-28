/* EXEMPLAR · sign-in and course choice (v0.10).
   IMPORTANT: this version stores accounts in THIS BROWSER ONLY (localStorage). It is the real screen flow and the
   real rules (max 5 courses; swap when you have 5; add when you have fewer), ready to be pointed at a server
   (Supabase) when the mega app is built. Passwords are salted and hashed, never stored as typed.
   app.js calls ExemplarAuth.handle(hash) first on every route: it returns true when it drew a screen. */
(function () {
  var SUBJ = window.EXEMPLAR_SUBJECTS || {};
  var CLOUD = window.LearnoviaCloud && window.LearnoviaCloud.enabled ? window.LearnoviaCloud : null;
  var MAX = 5;   /* the one place to change the course limit (the database has the same limit) */
  var main = document.getElementById('main');
  var crumbs = document.getElementById('crumbs');
  var toastEl = document.getElementById('toast');
  var topActions = document.querySelector('.topbar-actions');
  var mode = null;            // 'login' | 'signup' | 'pick' | 'profile'
  var draft = { name: '', email: '', pw: '' };
  var picked = [];
  var edit = null;            // profile: {kind:'swap'|'add', code}

  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function get(k, d) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }
  function put(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }
  function users() { return get('exemplar:users', {}); }
  function sessionEmail() { return get('exemplar:session', null); }
  function me() { if (CLOUD && !CLOUD.hasSession()) return null; var e = sessionEmail(); return e ? users()[e] || null : null; }
  /* cloud mode: the signed-in student's record is kept here as a local copy so the screens stay instant and work offline */
  function mirror(pr) { var all = users(); all[pr.email] = { name: pr.name, email: pr.email, salt: '', hash: '', courses: pr.courses, admin: !!pr.admin, access: pr.access !== false, until: pr.until || null, created: Date.now() }; put('exemplar:users', all); put('exemplar:session', pr.email); }
  function busy(btn, on, label) { if (!btn) return; btn.disabled = on; if (on) { btn.dataset.l = btn.textContent; btn.textContent = label; } else if (btn.dataset.l) { btn.textContent = btn.dataset.l; } }
  function netMsg(e) { return e && e.network ? 'We can’t reach the server. Check your internet connection and try again.' : (e && e.message) || 'Something went wrong. Try again.'; }
  function saveMe(u) { var all = users(); all[u.email] = u; put('exemplar:users', all); }
  var tt;
  function say(msg) { toastEl.textContent = msg; toastEl.classList.add('show'); clearTimeout(tt); tt = setTimeout(function () { toastEl.classList.remove('show'); }, 3200); }

  /* ---------- hashing ---------- */
  function b64(buf) { var a = new Uint8Array(buf), s = ''; for (var i = 0; i < a.length; i++) s += String.fromCharCode(a[i]); return btoa(s); }
  function unb64(s) { var b = atob(s), a = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return a; }
  function hashPw(pw, saltB64) {
    var salt = saltB64 ? unb64(saltB64) : crypto.getRandomValues(new Uint8Array(16));
    var out = { salt: b64(salt) };
    if (window.crypto && crypto.subtle) {
      return crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveBits']).then(function (k) {
        return crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: salt, iterations: 120000 }, k, 256);
      }).then(function (bits) { out.hash = b64(bits); return out; });
    }
    var h = 5381, str = out.salt + pw; for (var i = 0; i < str.length; i++) h = ((h * 33) ^ str.charCodeAt(i)) >>> 0;
    out.hash = 'x' + h; return Promise.resolve(out);
  }

  /* ---------- course helpers ---------- */
  function codes() { return Object.keys(SUBJ); }
  function groups() {
    var g = {}, order = [];
    codes().forEach(function (c) { var n = SUBJ[c].group; if (!g[n]) { g[n] = []; order.push(n); } g[n].push(c); });
    return order.map(function (n) { return { name: n, codes: g[n] }; });
  }
  function tile(c, on, disabled, extra) {
    return '<button type="button" class="ctile' + (on ? ' on' : '') + '" data-code="' + c + '" aria-pressed="' + !!on + '"' + (disabled ? ' data-full="1"' : '') + (extra || '') + '>' +
      '<span class="ctile-code">' + c + '</span><span class="ctile-name">' + esc(SUBJ[c].name) + '</span>' +
      '<span class="ctile-tick" aria-hidden="true"><svg viewBox="0 0 24 24" width="14" height="14"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg></span></button>';
  }
  function grid(sel, exclude) {
    var full = sel.length >= MAX;
    return groups().map(function (g) {
      var list = g.codes.filter(function (c) { return !(exclude && exclude.indexOf(c) >= 0); });
      if (!list.length) return '';
      return '<div class="cgroup"><h3>' + esc(g.name) + '</h3><div class="cgrid">' + list.map(function (c) {
        var on = sel.indexOf(c) >= 0; return tile(c, on, full && !on);
      }).join('') + '</div></div>';
    }).join('');
  }

  /* ---------- shell ---------- */
  var BRAND = (document.title.split(/\s+(?:by|·|—)\s+/)[0] || 'Learnovia').trim();
  function reset(title) {
    document.body.classList.remove('has-task', 'compare');
    var sc = document.getElementById('scrim'); if (sc) sc.hidden = true;
    document.title = BRAND + ' · ' + title;
    window.scrollTo(0, 0);
  }
  function side() {
    return '<aside class="auth-side"><img class="auth-logo" src="assets/logo-small.png" alt="" width="64" height="68">' +
      '<h2>See how it’s <em>marked.</em></h2>' +
      '<p>Model answers at every level, with the reason behind every mark. Choose up to five courses and start where you need it most.</p>' +
      '<div class="auth-stairs" aria-hidden="true"><i data-l="1"></i><i data-l="2"></i><i data-l="3"></i><i data-l="4"></i></div></aside>';
  }
  function field(id, label, type, ph, auto, val) {
    return '<label class="fld"><span>' + label + '</span><input id="' + id + '" name="' + id + '" type="' + type + '" placeholder="' + ph + '" autocomplete="' + auto + '" value="' + esc(val || '') + '" required></label>';
  }
  function pwField(id, label, auto, ph) {
    return '<label class="fld"><span>' + label + '</span><span class="pwrap"><input id="' + id + '" type="password" placeholder="' + ph + '" autocomplete="' + auto + '" required>' +
      '<button type="button" class="pwshow" data-pwshow="' + id + '" aria-label="Show password" aria-pressed="false">Show</button></span></label>';
  }
  function frame(inner) {
    main.innerHTML = '<div class="auth">' + side() + '<section class="auth-card glass">' + inner + '</section></div>';
  }

  function login() {
    mode = 'login'; reset('Sign in');
    frame('<h1>Welcome back</h1><p class="auth-sub">Sign in to pick up where you left off.</p>' +
      '<form id="fLogin" novalidate>' +
      field('lEmail', 'Email', 'email', 'you@example.com', 'email', draft.email) +
      pwField('lPw', 'Password', 'current-password', 'Your password') +
      (CLOUD ? '<p class="auth-forgot"><a href="#/forgot">Forgot your password?</a></p>' : '') +
      '<p class="auth-err" id="lErr" role="alert"></p>' +
      '<button class="primary-btn wide" type="submit">Sign in</button></form>' +
      '<p class="auth-alt">New here? <a href="#/signup">Create an account</a></p>');
  }
  function forgot() {
    mode = 'forgot'; reset('Reset password');
    var expired = CLOUD && CLOUD.recoveryError;
    frame('<h1>Reset your password</h1><p class="auth-sub">' + (expired ? 'That link has expired or was already used. Enter your email and we will send a new one.' : 'Enter the email you signed up with. We will send you a link to choose a new password.') + '</p>' +
      '<form id="fForgot" novalidate>' + field('fEmail', 'Email', 'email', 'you@example.com', 'email', draft.email) +
      '<p class="auth-err" id="fErr" role="alert"></p><p class="auth-ok" id="fOk" role="status"></p>' +
      '<button class="primary-btn wide" type="submit">Send reset link</button></form>' +
      '<p class="auth-alt"><a href="#/login">Back to sign in</a></p>');
  }
  function resetView() {
    mode = 'reset'; reset('New password');
    frame('<h1>Choose a new password</h1><p class="auth-sub">Pick something you have not used here before.</p>' +
      '<form id="fReset" novalidate>' + pwField('rPw', 'New password', 'new-password', 'At least 8 characters') +
      '<div class="pwmeter" aria-hidden="true"><i></i><i></i><i></i><i></i></div>' +
      '<p class="auth-err" id="rErr" role="alert"></p>' +
      '<button class="primary-btn wide" type="submit">Save and sign in</button></form>');
  }
  function signup() {
    mode = 'signup'; reset('Create account');
    frame('<div class="steps-dots" aria-label="Step 1 of 2"><i class="on"></i><i></i></div><h1>Create your account</h1><p class="auth-sub">Step 1 of 2. Then you choose your courses.' + (CLOUD ? ' New accounts are approved by us, and we email you an access code.' : '') + '</p>' +
      '<form id="fSignup" novalidate>' +
      field('sName', 'Your name', 'text', 'First name is fine', 'given-name', draft.name) +
      field('sEmail', 'Email', 'email', 'you@example.com', 'email', draft.email) +
      pwField('sPw', 'Password', 'new-password', 'At least 8 characters') +
      '<div class="pwmeter" aria-hidden="true"><i></i><i></i><i></i><i></i></div>' +
      '<p class="auth-err" id="sErr" role="alert"></p>' +
      '<button class="primary-btn wide" type="submit">Continue</button></form>' +
      '<p class="auth-alt">Already have an account? <a href="#/login">Sign in</a></p>');
  }
  function pick() {
    mode = 'pick'; reset('Choose courses');
    frame('<div class="steps-dots" aria-label="Step 2 of 2"><i class="on"></i><i class="on"></i></div><h1>Choose your courses</h1>' +
      '<p class="auth-sub">Step 2 of 2. Pick up to ' + MAX + '. If you pick ' + MAX + ', you can swap any of them later in your profile. If you pick fewer, you can add more there.</p>' +
      '<div id="pickGrid">' + grid(picked) + '</div>' +
      '<div class="pickbar"><span class="pickcount" id="pickCount"></span><button class="primary-btn" type="button" id="pickGo">Start learning</button></div>');
    pickUI();
  }
  function pickUI() {
    var c = document.getElementById('pickCount'), b = document.getElementById('pickGo');
    if (c) c.innerHTML = '<b>' + picked.length + '</b> of ' + MAX + ' chosen';
    if (b) { b.disabled = picked.length < 1; }
    var g = document.getElementById('pickGrid'); if (g) g.setAttribute('data-full', picked.length >= MAX ? '1' : '0');
  }

  /* ---------- waiting for approval ---------- */
  function locked() {
    mode = 'locked'; reset('Waiting for approval');
    var u = me(), ended = u.until && new Date(u.until) <= new Date();
    crumbs.innerHTML = '';
    frame('<h1>' + (ended ? 'Your access has ended' : 'Your application is in') + '</h1>' +
      '<p class="auth-sub">' + (ended ? 'Your access period finished on ' + esc(new Date(u.until).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })) + '. Ask for a new code to continue.' : 'Thank you, ' + esc(u.name) + '. We will review it and email an access code to <b>' + esc(u.email) + '</b>. Type the code here when it arrives.') + '</p>' +
      '<form id="fCode" novalidate><label class="fld"><span>Access code</span><input id="cCode" type="text" placeholder="XXXXX-XXXXX" autocomplete="one-time-code" autocapitalize="characters" spellcheck="false" maxlength="14" required></label>' +
      '<p class="auth-err" id="cErr" role="alert"></p><button class="primary-btn wide" type="submit">Unlock Compass</button></form>' +
      '<p class="auth-alt">Used a different email on your application? Sign in with the one we wrote to. <a href="#" data-logout="1">Sign out</a> · <a href="/delete-account.html">Delete my account</a></p>');
  }

  function profile() {
    mode = 'profile'; reset('Profile');
    var u = me(), cs = u.courses, full = cs.length >= MAX;
    crumbs.innerHTML = '<a href="#/">All tasks</a><span class="sep">›</span><span class="here">My profile</span>';
    var slots = '';
    for (var i = 0; i < MAX; i++) {
      var c = cs[i];
      slots += c
        ? '<div class="slot filled"><span class="ctile-code">' + c + '</span><span class="slot-name">' + esc(SUBJ[c] ? SUBJ[c].name : c) + '</span>' + (full ? '<button type="button" class="chip-btn" data-swap="' + c + '">Swap</button>' : '') + '</div>'
        : '<button type="button" class="slot empty" data-add="1"><span class="plus">+</span><span>Add a course</span></button>';
    }
    var panel = '';
    if (edit) {
      var title = edit.kind === 'swap' ? 'Swap ' + esc(SUBJ[edit.code].name) + ' for…' : 'Add a course';
      panel = '<div class="glass editpanel"><div class="editpanel-head"><h3>' + title + '</h3><button type="button" class="chip-btn" data-cancel="1">Cancel</button></div>' +
        '<div id="editGrid">' + groups().map(function (g) {
          var list = g.codes.filter(function (c) { return cs.indexOf(c) < 0; });
          return list.length ? '<div class="cgroup"><h3>' + esc(g.name) + '</h3><div class="cgrid">' + list.map(function (c) { return tile(c, false, false, ' data-choose="' + c + '"'); }).join('') + '</div></div>' : '';
        }).join('') + '</div></div>';
    }
    main.innerHTML = '<div class="home profile">' +
      '<section class="prof-head"><span class="avatar big" aria-hidden="true">' + esc(u.name.charAt(0).toUpperCase()) + '</span>' +
      '<div><h1>' + esc(u.name) + '</h1><p>' + esc(u.email) + '</p></div></section>' +
      '<section><h2 class="msec">My courses</h2>' + (u.admin ? '<p class="msub">You are an admin, so every course is open to you. Nothing here needs choosing.</p><div class="hub-chips">' + cs.map(function (c) { return '<span class="q-pill">' + esc(SUBJ[c] ? SUBJ[c].name : c) + ' · ' + c + '</span>'; }).join('') + '</div>' : '<p class="msub">' + (full ? 'You chose ' + MAX + ' courses, so you can swap any of them for another.' : 'You have ' + cs.length + ' of ' + MAX + '. You can add ' + (MAX - cs.length) + ' more.') + '</p>' +
      '<div class="slots">' + slots + '</div>' + panel) + '</section>' +
      '<section class="prof-foot"><a class="ghost-btn" href="#/">Back to my courses</a><button type="button" class="ghost-btn" data-logout="1">Sign out</button></section>' +
      (CLOUD && !u.admin ? '<section class="prof-danger"><button type="button" class="link-btn" data-delacct="1">Delete my account</button>' +
        '<div class="del-panel glass" id="delPanel" hidden><p><b>This permanently deletes your account</b> and everything saved to it: your courses, answers, plans and notes. It cannot be undone.</p>' +
        '<label class="fld"><span>Type DELETE to confirm</span><input id="delTxt" type="text" autocomplete="off" autocapitalize="characters" spellcheck="false"></label>' +
        '<button type="button" class="danger-btn" id="delGo">Delete everything</button></div></section>' : '') + '</div>';
  }

  /* ---------- account button in the top bar ---------- */
  var acct = document.createElement('div'); acct.className = 'acct'; acct.id = 'acct';
  if (topActions) topActions.appendChild(acct);
  function refreshAcct() {
    var u = me();
    document.body.classList.toggle('signed-out', !u);
    if (!u) { acct.innerHTML = ''; return; }
    acct.innerHTML = '<button type="button" class="avatar" id="acctBtn" aria-haspopup="true" aria-expanded="false" aria-label="Account menu">' + esc(u.name.charAt(0).toUpperCase()) + '</button>' +
      '<div class="acct-menu glass" id="acctMenu" hidden><div class="acct-who"><b>' + esc(u.name) + '</b><span>' + esc(u.email) + '</span></div>' +
      '<a href="#/profile">My profile and courses</a><button type="button" data-logout="1">Sign out</button>' + (CLOUD ? '<span class="acct-sync" id="acctSync"></span>' : '') + '</div>';
  }
  function menu(open) {
    var m = document.getElementById('acctMenu'), b = document.getElementById('acctBtn'); if (!m) return;
    m.hidden = !open; b.setAttribute('aria-expanded', String(open));
  }

  /* sealed content is only fetched at page load: after a successful sign-in or code, reload once so it can be opened */
  function reopen(pr) { var V = window.LearnoviaVault; if (V && !V.loaded && pr && pr.access) { setTimeout(function () { location.reload(); }, 250); } }
  function go(h) { if (location.hash === h) window.dispatchEvent(new HashChangeEvent('hashchange')); else location.hash = h; }
  function err(id, msg) {
    var e = document.getElementById(id); if (!e) return;
    e.textContent = msg;
    var card = e.closest('.auth-card'); card.classList.remove('shake'); void card.offsetWidth; card.classList.add('shake');
  }
  var emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

  /* ---------- events ---------- */
  document.addEventListener('submit', function (e) {
    if (e.target.id === 'fLogin') {
      e.preventDefault();
      var em = document.getElementById('lEmail').value.trim().toLowerCase(), pw = document.getElementById('lPw').value;
      draft.email = em;
      if (CLOUD) {
        if (!emailRe.test(em) || !pw) { err('lErr', 'Enter your email and password.'); return; }
        var lb = e.target.querySelector('button[type=submit]'); busy(lb, true, 'Signing in…');
        CLOUD.signIn(em, pw).then(function () { return CLOUD.profile(); })
          .then(function (pr) { mirror(pr); return CLOUD.pull().then(function () { return pr; }); })
          .then(function (pr) { draft = { name: '', email: '', pw: '' }; refreshAcct(); say('Welcome back, ' + pr.name + '.'); go('#/'); reopen(pr); })
          .catch(function (x) { busy(lb, false); err('lErr', x.badLogin ? 'That email and password don’t match. Try again.' : netMsg(x)); });
        return;
      }
      var u = users()[em];
      if (!emailRe.test(em) || !pw) { err('lErr', 'Enter your email and password.'); return; }
      if (!u) { err('lErr', 'We can’t find an account with that email. Check it, or create one.'); return; }
      hashPw(pw, u.salt).then(function (h) {
        if (h.hash !== u.hash) { err('lErr', 'That password doesn’t match. Try again.'); return; }
        put('exemplar:session', em); draft = { name: '', email: '', pw: '' };
        refreshAcct(); say('Welcome back, ' + u.name + '.'); go('#/');
      });
    } else if (e.target.id === 'fCode') {
      e.preventDefault();
      var cv = document.getElementById('cCode').value.trim();
      if (cv.replace(/[^A-Za-z0-9]/g, '').length < 6) { err('cErr', 'Type the code from your email.'); return; }
      var cb = e.target.querySelector('button[type=submit]'); busy(cb, true, 'Checking…');
      CLOUD.redeem(cv).then(function () { return CLOUD.profile(); })
        .then(function (pr) { mirror(pr); return CLOUD.pull().then(function () { return pr; }); })
        .then(function (pr) { refreshAcct(); say('You’re in, ' + pr.name + '. Welcome to Compass.'); go('#/'); reopen(pr); })
        .catch(function (x) { busy(cb, false); err('cErr', netMsg(x)); });
    } else if (e.target.id === 'fForgot') {
      e.preventDefault();
      var fe = document.getElementById('fEmail').value.trim().toLowerCase(); draft.email = fe;
      if (!emailRe.test(fe)) { err('fErr', 'That email doesn’t look right.'); return; }
      var fb = e.target.querySelector('button[type=submit]'); busy(fb, true, 'Sending…');
      CLOUD.recover(fe).then(function () { busy(fb, false); document.getElementById('fErr').textContent = ''; document.getElementById('fOk').textContent = 'If that email has an account, a reset link is on its way. Check your inbox and spam folder. The link works once.'; })
        .catch(function (x) { busy(fb, false); err('fErr', netMsg(x)); });
    } else if (e.target.id === 'fReset') {
      e.preventDefault();
      var rp = document.getElementById('rPw').value;
      if (rp.length < 8) { err('rErr', 'Use at least 8 characters for your password.'); return; }
      var rb = e.target.querySelector('button[type=submit]'); busy(rb, true, 'Saving…');
      CLOUD.resetPassword(rp).then(function () { return CLOUD.profile(); })
        .then(function (pr) { mirror(pr); return CLOUD.pull().then(function () { return pr; }); })
        .then(function (pr) { refreshAcct(); say('Password changed. Welcome back, ' + pr.name + '.'); go('#/'); reopen(pr); })
        .catch(function (x) { busy(rb, false); if (x && (x.expired || !CLOUD.hasRecovery())) { say(x.message); go('#/forgot'); } else err('rErr', netMsg(x)); });
    } else if (e.target.id === 'fSignup') {
      e.preventDefault();
      var n = document.getElementById('sName').value.replace(/\s+/g, ' ').trim(), em2 = document.getElementById('sEmail').value.trim().toLowerCase(), p = document.getElementById('sPw').value;
      draft.name = n; draft.email = em2;
      if (!n) { err('sErr', 'Add your name so we can greet you.'); return; }
      if (!emailRe.test(em2)) { err('sErr', 'That email doesn’t look right.'); return; }
      if (p.length < 8) { err('sErr', 'Use at least 8 characters for your password.'); return; }
      if (CLOUD) {
        var sb = e.target.querySelector('button[type=submit]'); busy(sb, true, 'Creating your account…');
        CLOUD.signUp(n, em2, p).then(function (r) {
          if (r.needsConfirm) { busy(sb, false); say('Check your email to confirm your account, then sign in.'); go('#/login'); return; }
          mirror({ name: n, email: em2, courses: [] }); refreshAcct(); picked = []; pick();
        }).catch(function (x) { busy(sb, false); err('sErr', x.exists ? 'There is already an account with that email. Try signing in.' : x.weak ? x.message : netMsg(x)); });
        return;
      }
      if (users()[em2]) { err('sErr', 'There is already an account with that email. Try signing in.'); return; }
      draft.pw = p; picked = []; pick();
    }
  });

  document.addEventListener('input', function (e) {
    if (e.target.id === 'sPw' || e.target.id === 'rPw') {
      var v = e.target.value, s = 0;
      if (v.length >= 8) s++; if (v.length >= 12) s++; if (/[A-Z]/.test(v) && /[a-z]/.test(v)) s++; if (/\d/.test(v) && /[^A-Za-z0-9]/.test(v)) s++;
      var bars = document.querySelectorAll('.pwmeter i'); for (var i = 0; i < bars.length; i++) bars[i].className = i < s ? 'on s' + s : '';
    }
    if (e.target.id === 'cCode') { var cv2 = e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, ''); if (cv2 !== e.target.value) e.target.value = cv2; }
    var er = document.querySelector('.auth-err'); if (er && er.textContent) er.textContent = '';
  });

  document.addEventListener('click', function (e) {
    var t = e.target, el;
    if (!(el = t.closest && t.closest('#acct')) ) menu(false);
    if ((el = t.closest('#acctBtn'))) { var m = document.getElementById('acctMenu'); menu(m.hidden); return; }
    if ((el = t.closest('[data-pwshow]'))) {
      var inp = document.getElementById(el.getAttribute('data-pwshow')), show = inp.type === 'password';
      inp.type = show ? 'text' : 'password'; el.textContent = show ? 'Hide' : 'Show'; el.setAttribute('aria-pressed', String(show)); return;
    }
    if ((el = t.closest('[data-delacct]'))) { var dp = document.getElementById('delPanel'); if (dp) { dp.hidden = !dp.hidden; if (!dp.hidden) { var dt = document.getElementById('delTxt'); if (dt) dt.focus(); } } return; }
    if ((el = t.closest('#delGo'))) {
      var dv = document.getElementById('delTxt');
      if (!dv || dv.value.trim().toUpperCase() !== 'DELETE') { say('Type DELETE to confirm.'); return; }
      busy(el, true, 'Deleting…');
      CLOUD.deleteAccount().then(function () { draft = { name: '', email: '', pw: '' }; refreshAcct(); say('Your account has been deleted.'); go('#/login'); })
        .catch(function (x) { busy(el, false); say(netMsg(x)); });
      return;
    }
    if ((el = t.closest('[data-logout]'))) {
      draft = { name: '', email: '', pw: '' };
      if (CLOUD) { CLOUD.signOut().then(function () { refreshAcct(); say('Signed out.'); go('#/login'); }); return; }
      try { localStorage.removeItem('exemplar:session'); } catch (x) { /* fine */ }
      refreshAcct(); say('Signed out.'); go('#/login'); return;
    }
    if (mode === 'pick') {
      if ((el = t.closest('.ctile'))) {
        var c = el.getAttribute('data-code'), i = picked.indexOf(c);
        if (i >= 0) picked.splice(i, 1);
        else if (picked.length >= MAX) { say('You can choose up to ' + MAX + ' courses. Deselect one to change.'); el.classList.remove('nope'); void el.offsetWidth; el.classList.add('nope'); return; }
        else picked.push(c);
        document.getElementById('pickGrid').innerHTML = grid(picked); pickUI(); return;
      }
      if (t.closest('#pickGo')) {
        if (!picked.length) return;
        if (CLOUD) {
          var gb = t.closest('#pickGo'); busy(gb, true, 'Saving…');
          CLOUD.addCourses(picked.slice()).then(function () { return CLOUD.profile(); })
            .then(function (pr) { mirror(pr); return CLOUD.pull(); })
            .then(function () { refreshAcct(); say(me().access === false ? 'Courses saved. Your application is in.' : 'You’re in, ' + me().name + '. Your courses are ready.'); go('#/'); })
            .catch(function (x) { busy(gb, false); say(netMsg(x)); });
          return;
        }
        hashPw(draft.pw).then(function (h) {
          saveMe({ name: draft.name, email: draft.email, salt: h.salt, hash: h.hash, courses: picked.slice(), created: Date.now() });
          put('exemplar:session', draft.email);
          var nm = draft.name; draft = { name: '', email: '', pw: '' };
          refreshAcct(); say('You’re in, ' + nm + '. Your courses are ready.'); go('#/');
        });
        return;
      }
    }
    if (mode === 'profile') {
      var u = me();
      if ((el = t.closest('[data-swap]'))) { edit = { kind: 'swap', code: el.getAttribute('data-swap') }; profile(); return; }
      if ((el = t.closest('[data-add]'))) { edit = { kind: 'add' }; profile(); return; }
      if (t.closest('[data-cancel]')) { edit = null; profile(); return; }
      if ((el = t.closest('[data-choose]'))) {
        var nc = el.getAttribute('data-choose');
        if (CLOUD) {
          var isSwap = edit && edit.kind === 'swap', oldC = edit && edit.code;
          if (!isSwap && u.courses.length >= MAX) return;
          (isSwap ? CLOUD.swapCourse(oldC, nc) : CLOUD.addCourses([nc])).then(function () {
            if (isSwap) u.courses[u.courses.indexOf(oldC)] = nc; else u.courses.push(nc);
            say((isSwap ? 'Swapped to ' : 'Added ') + SUBJ[nc].name + '.'); saveMe(u); edit = null; profile();
          }).catch(function (x) { say(netMsg(x)); });
          return;
        }
        if (edit && edit.kind === 'swap') { u.courses[u.courses.indexOf(edit.code)] = nc; say('Swapped to ' + SUBJ[nc].name + '.'); }
        else if (u.courses.length < MAX) { u.courses.push(nc); say(SUBJ[nc].name + ' added.'); }
        saveMe(u); edit = null; profile(); return;
      }
    }
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') menu(false); });
  window.addEventListener('learnovia:status', function () {
    var el = document.getElementById('acctSync'); if (!el || !CLOUD) return;
    var s = CLOUD.status; el.textContent = s === 'saved' ? 'Saved to your account' : s === 'offline' ? 'Offline. Will save when you are back online.' : s === 'error' ? 'Could not save just now. Retrying.' : '';
  });

  /* ---------- public ---------- */
  window.ExemplarAuth = {
    user: me,
    courses: function () { var u = me(); return u ? u.courses.slice() : null; },
    handle: function (h) {
      refreshAcct();
      if (CLOUD && h === 'reset') { if (CLOUD.hasRecovery()) { resetView(); } else { go('#/forgot'); } return true; }
      var u = me();
      if (CLOUD && h === 'forgot' && !u) { forgot(); return true; }
      if (!u) {
        crumbs.innerHTML = '';
        if (h === 'signup') { if (mode !== 'pick') signup(); else signup(); } else login();
        return true;
      }
      if (u.courses.length === 0 && !u.admin) { if (mode !== 'pick') { picked = []; pick(); } return true; }
      if (CLOUD && !u.admin && u.access === false) { locked(); return true; }
      if (h === 'login' || h === 'signup' || h === 'forgot') { go('#/'); return true; }
      if (h === 'profile') { edit = null; profile(); return true; }
      mode = null; return false;
    }
  };

  /* cloud mode: on every visit, refresh the student's record and bring in anything saved from another device */
  if (CLOUD && CLOUD.hasSession()) {
    CLOUD.profile().then(function (pr) {
      var old0 = users()[pr.email] || {}, before = JSON.stringify(old0.courses || []), accBefore = old0.access;
      mirror(pr);
      return (pr.access ? CLOUD.pull() : Promise.resolve(false)).then(function (changed) {
        if (changed || before !== JSON.stringify(pr.courses) || accBefore !== pr.access) { refreshAcct(); window.dispatchEvent(new HashChangeEvent('hashchange')); }
      });
    }).catch(function (x) { if (x && x.signedOut) { refreshAcct(); go('#/login'); } });
  }
})();
