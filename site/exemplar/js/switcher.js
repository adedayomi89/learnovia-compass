/* App switcher: a small "Apps" button in every Learnovia app's top bar, to hop between apps without signing in again. */
(function () {
  var me = document.currentScript, root = (me && me.getAttribute('data-root')) || '../', cur = (me && me.getAttribute('data-app')) || '';
  var APPS = [
    { id: 'hub', n: 'Compass home', d: 'All your apps', h: '' },
    { id: 'exemplar', n: 'Exemplar', d: 'See what good looks like', h: 'exemplar/' },
    { id: 'planner', n: 'Term Planner', d: 'Plan the term, work smarter', h: 'planner/' },
    { id: 'quiet', n: 'Quiet Room', d: 'Private check-ins and questions', h: 'quiet/' },
    { id: 'map', n: 'Course Map', d: 'Your courses, unit by unit', h: 'map/' }
  ];
  try { if (cur && cur !== 'hub' && cur !== 'admin') localStorage.setItem('learnovia:last', JSON.stringify({ id: cur, at: Date.now() })); } catch (e) { /* fine */ }

  /* Installable app: register the service worker and share the "add to home screen" prompt with the hub. */
  /* Inside the Windows and Android apps: no service worker and no "install" prompt (the app is already installed). */
  var NATIVE = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform()) || /Electron/.test(navigator.userAgent || ''); window.LearnoviaNative = NATIVE;
  var LI = window.LearnoviaInstall = window.LearnoviaInstall || { ev: null };
  LI.standalone = function () { try { return NATIVE || (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true; } catch (e) { return false; } };
  LI.ios = function () { var ua = navigator.userAgent || ''; return /iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1); };
  LI.can = function () { return !LI.standalone() && !!LI.ev; };
  LI.ask = function () { if (!LI.ev) return Promise.resolve(false); var e = LI.ev; LI.ev = null; e.prompt(); return e.userChoice.then(function (c) { document.dispatchEvent(new Event('learnovia:install')); return c && c.outcome === 'accepted'; }).catch(function () { return false; }); };
  window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); LI.ev = e; document.dispatchEvent(new Event('learnovia:install')); });
  window.addEventListener('appinstalled', function () { LI.ev = null; document.dispatchEvent(new Event('learnovia:install')); });
  setTimeout(function () { document.dispatchEvent(new Event('learnovia:install')); }, 0);
  if ('serviceWorker' in navigator && location.protocol !== 'file:' && !NATIVE) { window.addEventListener('load', function () { try { navigator.serviceWorker.register(root + 'sw.js', { scope: root }).catch(function () { /* the app works without it */ }); } catch (e) { /* fine */ } }); }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function build(isAdmin) {
    var old = document.getElementById('appsWrap'); if (old) old.remove();
    var bar = document.querySelector('.topbar-actions'); if (!bar) return;
    var list = APPS.slice(); if (isAdmin) list.push({ id: 'admin', n: 'Admin', d: 'For Learnovia staff', h: 'admin/' });
    var wrap = document.createElement('div'); wrap.className = 'apps-wrap'; wrap.id = 'appsWrap';
    wrap.innerHTML = '<button type="button" class="chip-btn apps-btn" id="btnApps" aria-expanded="false" aria-controls="appsPop"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M4 4h6v6H4z M14 4h6v6h-6z M4 14h6v6H4z M14 14h6v6h-6z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg><span>Apps</span></button>' +
      '<div class="apps-pop" id="appsPop" hidden role="menu">' + list.map(function (a) { return '<a role="menuitem" class="apps-item' + (a.id === cur ? ' on' : '') + '" href="' + root + a.h + '"><b>' + esc(a.n) + '</b><span>' + esc(a.d) + '</span></a>'; }).join('') + (LI.can() ? '<button type="button" role="menuitem" class="apps-item apps-install" id="appsInstall"><b>Install on this device</b><span>Add Compass to your home screen</span></button>' : '') + '</div>';
    bar.insertBefore(wrap, bar.firstChild);
    var ins = wrap.querySelector('#appsInstall'); if (ins) ins.addEventListener('click', function () { LI.ask(); });
    var btn = wrap.querySelector('#btnApps'), pop = wrap.querySelector('#appsPop');
    function close() { pop.hidden = true; btn.setAttribute('aria-expanded', 'false'); }
    btn.addEventListener('click', function (e) { e.stopPropagation(); pop.hidden = !pop.hidden; btn.setAttribute('aria-expanded', String(!pop.hidden)); });
    document.addEventListener('click', function (e) { if (!wrap.contains(e.target)) close(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });
  }
  function adminCheck() {
    var C = window.LearnoviaCloud; if (!C || !C.enabled || !C.hasSession()) return;
    var c = null; try { c = sessionStorage.getItem('learnovia:isadmin:' + C.userId()); } catch (e) { c = null; }
    if (c === '1') { adm = true; build(true); return; }
    C.rest('GET', 'admins?select=user_id').then(function (r) { var ok = !!(r && r.length); try { if (ok) sessionStorage.setItem('learnovia:isadmin:' + C.userId(), '1'); } catch (e) { /* fine */ } if (ok) { adm = true; build(true); } }).catch(function () { /* not an admin, or offline */ });
  }
  var adm = false; function go() { build(adm); adminCheck(); }
  document.addEventListener('learnovia:install', function () { if (document.getElementById('appsWrap')) build(adm); });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go); else go();
  window.addEventListener('hashchange', function () { if (!document.getElementById('appsWrap')) go(); });
})();
