/* LEARNOVIA PLATFORM · cloud client (v1).
   Talks to Supabase with plain fetch calls (no library). It does three jobs:
     1. real accounts (sign up, sign in, sign out), 2. the student's courses (max 5, rules enforced by the database),
     3. saving the student's app data to the server so it follows them between devices.
   The apps keep working from this browser's storage, and this file quietly keeps the server in step.
   If LEARNOVIA_CLOUD is not set (content/platform-config.js), nothing here runs and the apps behave as before. */
(function () {
  var CFG = window.LEARNOVIA_CLOUD || {};
  var enabled = !!(CFG.URL && CFG.KEY);
  var API = {};
  window.LearnoviaCloud = API;
  API.enabled = enabled;
  if (!enabled) { API.hasSession = function () { return false; }; API.rpc = function () { return Promise.reject(new Error('The server is not connected.')); }; API.rest = API.rpc; API.readApp = function () { return Promise.resolve(null); }; return; }

  var AK = 'learnovia:auth', SK = 'learnovia:sync:' + (CFG.APP || 'app');
  var rawSet = Storage.prototype.setItem, rawRemove = Storage.prototype.removeItem;
  function lget(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lset(k, v) { try { rawSet.call(localStorage, k, v); } catch (e) { /* storage full or blocked */ } }
  function ldel(k) { try { rawRemove.call(localStorage, k); } catch (e) { /* fine */ } }
  function jget(k, d) { try { var v = lget(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }
  function now() { return Date.now(); }

  var auth = jget(AK, null);
  API.hasSession = function () { return !!(auth && auth.access_token); };
  API.userId = function () { return auth && auth.user ? auth.user.id : null; };
  API.email = function () { return auth && auth.user ? auth.user.email : null; };

  /* ---------- http ---------- */
  function http(method, path, body, extra) {
    var ctl = ('AbortController' in window) ? new AbortController() : null, to = ctl && setTimeout(function () { ctl.abort(); }, 15000);
    var h = { apikey: CFG.KEY, 'Content-Type': 'application/json' };
    if (extra && extra.token) h.Authorization = 'Bearer ' + extra.token;
    else if (auth && auth.access_token && !(extra && extra.anon)) h.Authorization = 'Bearer ' + auth.access_token;
    if (extra && extra.prefer) h.Prefer = extra.prefer;
    return fetch(CFG.URL + path, { method: method, headers: h, body: body === undefined ? undefined : JSON.stringify(body), signal: ctl ? ctl.signal : undefined })
      .then(function (r) { if (to) clearTimeout(to); return r.text().then(function (t) { var d = null; try { d = t ? JSON.parse(t) : null; } catch (e) { d = null; } return { ok: r.ok, status: r.status, data: d }; }); })
      .catch(function () { if (to) clearTimeout(to); var e = new Error('network'); e.network = true; throw e; });
  }
  function errText(r) { var d = r.data || {}; return d.message || d.msg || d.error_description || d.error || ('Error ' + r.status); }
  function fail(r, fallback) { var e = new Error(errText(r) || fallback); e.status = r.status; e.code = (r.data && (r.data.error_code || r.data.code)) || ''; throw e; }

  function storeSession(d) {
    auth = { access_token: d.access_token, refresh_token: d.refresh_token, expires_at: d.expires_at || (Math.floor(now() / 1000) + (d.expires_in || 3600)), user: { id: d.user.id, email: (d.user.email || '').toLowerCase() } };
    lset(AK, JSON.stringify(auth));
  }
  function ensureToken() {
    if (!auth) return Promise.reject(new Error('signed-out'));
    if (auth.expires_at - 60 > Math.floor(now() / 1000)) return Promise.resolve();
    return http('POST', '/auth/v1/token?grant_type=refresh_token', { refresh_token: auth.refresh_token }, { anon: true }).then(function (r) {
      if (!r.ok) { clearAuth(); var e = new Error('signed-out'); e.signedOut = true; throw e; }
      storeSession(r.data);
    });
  }
  function clearAuth() { auth = null; ldel(AK); }
  function authed(method, path, body, extra) { return ensureToken().then(function () { return http(method, path, body, extra); }); }

  /* ---------- accounts ---------- */
  API.signUp = function (name, email, pw) {
    return http('POST', '/auth/v1/signup', { email: email, password: pw, data: { name: name } }, { anon: true }).then(function (r) {
      if (!r.ok) {
        var t = errText(r);
        if (/already|registered|exists/i.test(t) || (r.data && r.data.error_code === 'user_already_exists')) { var e = new Error('exists'); e.exists = true; throw e; }
        if (/password/i.test(t)) { var e2 = new Error(t); e2.weak = true; throw e2; }
        fail(r);
      }
      if (r.data && r.data.access_token) { storeSession(r.data); return { session: true }; }
      return { needsConfirm: true };
    });
  };
  API.signIn = function (email, pw) {
    return http('POST', '/auth/v1/token?grant_type=password', { email: email, password: pw }, { anon: true }).then(function (r) {
      if (!r.ok) { var e = new Error(errText(r)); e.badLogin = (r.status === 400 || r.status === 401); throw e; }
      storeSession(r.data); return true;
    });
  };
  /* Permanently deletes the signed-in student's account and everything saved to it, then clears this device. */
  API.deleteAccount = function () {
    return authed('POST', '/rest/v1/rpc/delete_my_account', {}).then(function (r) { if (!r.ok) fail(r); clearAuth(); clearLocalData(); return true; });
  };
  API.signOut = function () {
    return Promise.resolve(API.flush ? API.flush(true) : null).catch(function () { /* offline: sign out here anyway */ })
      .then(function () { return auth ? http('POST', '/auth/v1/logout?scope=local', {}).catch(function () { /* fine */ }) : null; })
      .then(function () { clearAuth(); clearLocalData(); });
  };


  /* ---------- forgotten password ---------- */
  /* The email link brings the student back to this page with the recovery token after the # sign. We take it out of the
     address straight away (so it is not left in history or bookmarks) and hold it in memory only. */
  var recovery = null; API.recoveryError = false;
  (function () {
    var h = location.hash || '';
    if (h.indexOf('type=recovery') > -1 && h.indexOf('access_token=') > -1) {
      var q = {}; h.replace(/^#\/?/, '').split('&').forEach(function (kv) { var i = kv.indexOf('='); if (i > 0) q[kv.slice(0, i)] = decodeURIComponent(kv.slice(i + 1)); });
      if (q.access_token) recovery = { access_token: q.access_token, refresh_token: q.refresh_token, expires_in: +q.expires_in || 3600 };
      try { history.replaceState(null, '', location.pathname + location.search + '#/reset'); } catch (e) { location.hash = '#/reset'; }
    } else if (h.indexOf('error_code=') > -1 && (h.indexOf('otp_expired') > -1 || h.indexOf('access_denied') > -1)) {
      API.recoveryError = true;
      try { history.replaceState(null, '', location.pathname + location.search + '#/forgot'); } catch (e) { location.hash = '#/forgot'; }
    }
  })();
  API.hasRecovery = function () { return !!recovery; };
  API.recover = function (email) {
    var back = location.origin + location.pathname;
    return http('POST', '/auth/v1/recover?redirect_to=' + encodeURIComponent(back), { email: email }, { anon: true }).then(function (r) {
      if (!r.ok) { var t = errText(r), e = new Error(/rate|seconds|too many/i.test(t) || r.status === 429 ? 'Too many requests. Wait a minute, then try again.' : 'We could not send the email just now. Try again shortly.'); e.rate = r.status === 429; throw e; }
      return true; /* same answer whether or not the email has an account, so nobody can probe for accounts */
    });
  };
  API.resetPassword = function (pw) {
    if (!recovery) return Promise.reject(new Error('This reset link is no longer valid. Ask for a new one.'));
    return http('PUT', '/auth/v1/user', { password: pw }, { token: recovery.access_token }).then(function (r) {
      if (!r.ok) { var t = errText(r), e = new Error(/different|same/i.test(t) ? 'Choose a password you have not used before.' : /password/i.test(t) ? t : 'This reset link has expired. Ask for a new one.'); e.expired = /expired|invalid|jwt/i.test(t); throw e; }
      storeSession({ access_token: recovery.access_token, refresh_token: recovery.refresh_token, expires_in: recovery.expires_in, user: r.data });
      recovery = null; return true;
    });
  };

  /* ---------- profile and courses ---------- */
  API.profile = function () {
    var id = auth.user.id;
    return Promise.all([
      authed('GET', '/rest/v1/profiles?select=name&id=eq.' + id),
      authed('GET', '/rest/v1/enrollments?select=course_code&user_id=eq.' + id + '&order=id.asc'),
      authed('GET', '/rest/v1/admins?select=user_id').catch(function () { return { ok: false }; }),
      authed('GET', '/rest/v1/access?select=expires_at&user_id=eq.' + id).catch(function () { return { ok: false }; })
    ]).then(function (rs) {
      if (!rs[0].ok) fail(rs[0]); if (!rs[1].ok) fail(rs[1]);
      var admin = !!(rs[2] && rs[2].ok && rs[2].data && rs[2].data.length), courses = (rs[1].data || []).map(function (x) { return x.course_code; });
      /* Admins can open every course (this is a view only: nothing is written to their enrollments). */
      if (admin) courses = Object.keys(window.EXEMPLAR_SUBJECTS || {});
      /* Access: admins always; students only while their approved period (set when you give them a code) has not ended. */
      var until = rs[3] && rs[3].ok && rs[3].data && rs[3].data[0] ? rs[3].data[0].expires_at : null, hasAcc = admin || (!!until && new Date(until) > new Date());
      return { name: (rs[0].data && rs[0].data[0] && rs[0].data[0].name) || (auth.user.email.split('@')[0]), email: auth.user.email, courses: courses, admin: admin, access: hasAcc, until: until };
    });
  };
  API.redeem = function (code) { return authed('POST', '/rest/v1/rpc/redeem_access_code', { p_code: code }).then(function (r) { if (!r.ok) fail(r); return r.data; }); };
  API.addCourses = function (codes) {
    var id = auth.user.id;
    return authed('POST', '/rest/v1/enrollments', codes.map(function (c) { return { user_id: id, course_code: c }; }), { prefer: 'return=minimal' }).then(function (r) { if (!r.ok) fail(r); return true; });
  };
  API.swapCourse = function (oldC, newC) {
    var id = auth.user.id;
    return authed('PATCH', '/rest/v1/enrollments?user_id=eq.' + id + '&course_code=eq.' + encodeURIComponent(oldC), { course_code: newC }, { prefer: 'return=minimal' }).then(function (r) { if (!r.ok) fail(r); return true; });
  };

  /* ---------- small helpers for the apps that need the server directly ---------- */
  API.rest = function (method, path, body, prefer) { return authed(method, '/rest/v1/' + path, body, { prefer: prefer }).then(function (r) { if (!r.ok) fail(r); return r.data; }); };
  API.rpc = function (name, args, anon) { return (anon ? http('POST', '/rest/v1/rpc/' + name, args, { anon: true }) : authed('POST', '/rest/v1/rpc/' + name, args)).then(function (r) { if (!r.ok) fail(r); return r.data; }); };
  API.readApp = function (app) { return authed('GET', '/rest/v1/app_data?select=data&user_id=eq.' + auth.user.id + '&app=eq.' + app).then(function (r) { return (r.ok && r.data && r.data[0] && r.data[0].data) || null; }).catch(function () { return null; }); };

  /* ---------- keeping app data in step with the server ---------- */
  var PREFIX = CFG.PREFIX || [], EXCL = CFG.EXCLUDE || [];
  function synced(k) { return PREFIX.some(function (p) { return k.indexOf(p) === 0; }) && !EXCL.some(function (p) { return k.indexOf(p) === 0; }); }
  function meta() { return jget(SK, { t: {}, dirty: false }); }
  function saveMeta(m) { lset(SK, JSON.stringify(m)); }
  function localKeys() { var out = []; try { for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); if (synced(k)) out.push(k); } } catch (e) { /* fine */ } return out; }
  function allKeys() { var out = []; try { for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); if (PREFIX.some(function (pp) { return k.indexOf(pp) === 0; })) out.push(k); } } catch (e) { /* fine */ } return out; }
  function clearLocalData() {
    allKeys().forEach(function (k) { ldel(k); });
    /* One site now hosts every Learnovia app, so signing out wipes every app's private data from this device, not just this app's. */
    try { for (var i = localStorage.length - 1; i >= 0; i--) { var k = localStorage.key(i); if (k && (CFG.WIPE || []).concat(['learnovia:sync:', 'learnovia:vk']).some(function (pp) { return k.indexOf(pp) === 0; })) ldel(k); } } catch (e) { /* fine */ }
    ldel(SK); ['exemplar:users', 'exemplar:session'].forEach(ldel);
  }

  var timer = 0, pushing = false;
  Storage.prototype.setItem = function (k, v) {
    rawSet.call(this, k, v);
    if (this === localStorage && enabled && API.hasSession() && synced(String(k))) { var m = meta(); m.t[k] = now(); m.dirty = true; saveMeta(m); schedule(); }
  };
  Storage.prototype.removeItem = function (k) {
    rawRemove.call(this, k);
    if (this === localStorage && enabled && API.hasSession() && synced(String(k))) { var m = meta(); m.t[k] = now(); m.gone = m.gone || {}; m.gone[k] = now(); m.dirty = true; saveMeta(m); schedule(); }
  };
  function schedule() { clearTimeout(timer); timer = setTimeout(function () { API.flush(false); }, 1500); }

  function mergeBlob(k, a, b) {   /* a = local, b = remote (both strings). Union lists by id so nothing added on either device is lost. */
    try {
      var A = JSON.parse(a), B = JSON.parse(b);
      if (A && B && Array.isArray(A.items) && Array.isArray(B.items)) {
        var ids = {}; A.items.forEach(function (x) { ids[x.id] = 1; }); B.items.forEach(function (x) { if (!ids[x.id]) A.items.push(x); });
        var sid = {}; (A.sessions || []).forEach(function (x) { sid[x.id] = 1; }); A.sessions = A.sessions || []; (B.sessions || []).forEach(function (x) { if (!sid[x.id]) A.sessions.push(x); });
        A.targets = Object.assign({}, B.targets || {}, A.targets || {});
        return JSON.stringify(A);
      }
      if (A && B && Array.isArray(A.checks) && Array.isArray(B.checks)) {   /* Quiet Room: union self-checks by id, keep the one touched last, honour deletions from either device */
        var gone = {}; (A.del || []).concat(B.del || []).forEach(function (i) { gone[i] = 1; });
        var by = {}; A.checks.concat(B.checks).forEach(function (c) { var o = by[c.id]; if (!o || (c.u || 0) > (o.u || 0)) by[c.id] = c; });
        A.checks = Object.keys(by).filter(function (i) { return !gone[i]; }).map(function (i) { return by[i]; });
        A.del = Object.keys(gone); A.feel = Object.assign({}, B.feel || {}, A.feel || {});
        if (!A.share && B.share) A.share = B.share;
        return JSON.stringify(A);
      }
    } catch (e) { /* not mergeable: caller falls back to newest wins */ }
    return null;
  }

  API.flush = function (force) {
    if (!API.hasSession() || pushing) return Promise.resolve();
    var m = meta(); if (!m.dirty && !force) return Promise.resolve();
    pushing = true; var keys = {};
    localKeys().forEach(function (k) { keys[k] = { v: lget(k), t: m.t[k] || now() }; });
    return authed('POST', '/rest/v1/app_data?on_conflict=user_id,app', [{ user_id: auth.user.id, app: CFG.APP, data: { keys: keys } }], { prefer: 'resolution=merge-duplicates,return=minimal' })
      .then(function (r) { pushing = false; if (r.ok) { var mm = meta(); mm.dirty = false; mm.at = now(); saveMeta(mm); API.status = 'saved'; } else { API.status = 'error'; } fire(); return r.ok; })
      .catch(function () { pushing = false; API.status = 'offline'; fire(); return false; });
  };
  API.pull = function () {
    if (!API.hasSession()) return Promise.resolve(false);
    return authed('GET', '/rest/v1/app_data?select=data&user_id=eq.' + auth.user.id + '&app=eq.' + CFG.APP).then(function (r) {
      if (!r.ok) return false;
      var remote = (r.data && r.data[0] && r.data[0].data && r.data[0].data.keys) || {}, m = meta(), changed = false, localHas = localKeys();
      Object.keys(remote).forEach(function (k) {
        if (!synced(k)) return;
        var lv = lget(k), rv = remote[k].v, rt = remote[k].t || 0, lt = m.t[k] || 0;
        if (lv === rv) return;
        if (lv == null) { lset(k, rv); m.t[k] = rt; changed = true; return; }
        var merged = mergeBlob(k, lv, rv);
        if (merged != null) { if (merged !== lv) { lset(k, merged); changed = true; } m.t[k] = now(); m.dirty = true; return; }
        if (rt > lt) { lset(k, rv); m.t[k] = rt; changed = true; } else { m.dirty = true; }
      });
      localHas.forEach(function (k) { if (!(k in remote)) m.dirty = true; });   /* local-only data (for example from before accounts existed): upload it */
      saveMeta(m);
      return (m.dirty ? API.flush(false) : Promise.resolve()).then(function () { return changed; });
    }).catch(function () { return false; });
  };
  function fire() { try { window.dispatchEvent(new CustomEvent('learnovia:status')); } catch (e) { /* fine */ } }

  window.addEventListener('online', function () { API.flush(false); });
  window.addEventListener('beforeunload', function () { var m = meta(); if (m.dirty && API.hasSession()) { try { API.flush(false); } catch (e) { /* fine */ } } });
  setInterval(function () { if (meta().dirty) API.flush(false); }, 30000);
})();
