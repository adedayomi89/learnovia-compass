/* EXEMPLAR · motion system (v0.11). Cosmetic only: never changes content or routes.
   Remove the script tag in index.html to switch it off. */
(function () {
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var fine = window.matchMedia && matchMedia('(hover: hover) and (pointer: fine)').matches;
  var main = document.getElementById('main');
  if (!main) return;
  document.documentElement.classList.add('mo-ready');
  if (reduce) return;

  var now = function () { return performance.now(); };
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

  /* ================= physics loop: pointer effects ease toward their targets with weight ================= */
  var cards = new Map();          // el -> {t:{rx,ry,ly,sc,mx,my}, c:{...}}
  var glow = null, glowT = { x: 0, y: 0 }, glowC = { x: 0, y: 0 };
  var mags = new Map();           // el -> {tx,ty,cx,cy}
  var loop = 0, last = 0;
  function kick() { if (!loop) { last = now(); loop = requestAnimationFrame(frame); } }
  function frame(t) {
    var dt = Math.min(0.05, (t - last) / 1000); last = t;
    var k = 1 - Math.exp(-dt * 9), kSlow = 1 - Math.exp(-dt * 5), busy = false;
    cards.forEach(function (s, el) {
      var c = s.c, g = s.t, kk = k;
      ['rx', 'ry', 'ly', 'sc'].forEach(function (p) { c[p] += (g[p] - c[p]) * kk; });
      c.mx += (g.mx - c.mx) * kSlow; c.my += (g.my - c.my) * kSlow;
      el.style.setProperty('--rx', c.rx.toFixed(3) + 'deg'); el.style.setProperty('--ry', c.ry.toFixed(3) + 'deg');
      el.style.setProperty('--ly', c.ly.toFixed(2) + 'px'); el.style.setProperty('--sc', c.sc.toFixed(4));
      el.style.setProperty('--mx', c.mx.toFixed(1) + '%'); el.style.setProperty('--my', c.my.toFixed(1) + '%');
      var settled = Math.abs(g.rx - c.rx) < .01 && Math.abs(g.ry - c.ry) < .01 && Math.abs(g.ly - c.ly) < .05 && Math.abs(g.sc - c.sc) < .0005;
      if (settled && !s.hover) { el.style.removeProperty('--rx'); el.style.removeProperty('--ry'); el.style.removeProperty('--ly'); el.style.removeProperty('--sc'); cards.delete(el); }
      else busy = true;
    });
    if (glow) {
      var kg = 1 - Math.exp(-dt * 4.5);
      glowC.x += (glowT.x - glowC.x) * kg; glowC.y += (glowT.y - glowC.y) * kg;
      glow.style.transform = 'translate3d(' + glowC.x.toFixed(1) + 'px,' + glowC.y.toFixed(1) + 'px,0)';
      if (Math.abs(glowT.x - glowC.x) > .5 || Math.abs(glowT.y - glowC.y) > .5) busy = true;
    }
    mags.forEach(function (m, el) {
      m.cx += (m.tx - m.cx) * k; m.cy += (m.ty - m.cy) * k;
      el.style.translate = m.cx.toFixed(2) + 'px ' + m.cy.toFixed(2) + 'px';
      if (Math.abs(m.tx - m.cx) < .05 && Math.abs(m.ty - m.cy) < .05 && m.tx === 0 && m.ty === 0) { el.style.translate = ''; mags.delete(el); } else busy = true;
    });
    loop = busy ? requestAnimationFrame(frame) : 0;
  }
  function cardState(el) {
    var s = cards.get(el);
    if (!s) { s = { hover: true, c: { rx: 0, ry: 0, ly: 0, sc: 1, mx: 50, my: 0 }, t: { rx: 0, ry: 0, ly: 0, sc: 1, mx: 50, my: 0 } }; cards.set(el, s); }
    return s;
  }
  var CARD = '.card, .mine-card';
  var SPOT = '.card, .mine-card, .pain, .mine-banner';
  if (fine) {
    document.addEventListener('pointermove', function (e) {
      glowT.x = e.clientX; glowT.y = e.clientY;
      if (glow) { glow.classList.add('on'); }
      var el = e.target.closest && e.target.closest(SPOT);
      if (el) {
        var r = el.getBoundingClientRect(), px = (e.clientX - r.left) / r.width, py = (e.clientY - r.top) / r.height;
        var s = cardState(el); s.hover = true;
        s.t.mx = px * 100; s.t.my = py * 100;
        if (el.matches(CARD)) { s.t.ry = (px - .5) * 6; s.t.rx = (.5 - py) * 4; s.t.ly = -5; }
      }
      var b = e.target.closest && e.target.closest('.hero .primary-btn, .hero .ghost-btn');
      if (b) {
        var br = b.getBoundingClientRect(), m = mags.get(b) || { cx: 0, cy: 0, tx: 0, ty: 0 };
        m.tx = (e.clientX - br.left - br.width / 2) * .14; m.ty = (e.clientY - br.top - br.height / 2) * .24; mags.set(b, m);
      }
      kick();
    }, { passive: true });
    document.addEventListener('pointerout', function (e) {
      var el = e.target.closest && e.target.closest(SPOT);
      if (el && !el.contains(e.relatedTarget)) { var s = cards.get(el); if (s) { s.hover = false; s.t.rx = 0; s.t.ry = 0; s.t.ly = 0; s.t.sc = 1; kick(); } }
      var b = e.target.closest && e.target.closest('.hero .primary-btn, .hero .ghost-btn');
      if (b && !b.contains(e.relatedTarget)) { var m = mags.get(b); if (m) { m.tx = 0; m.ty = 0; kick(); } }
    });
    document.addEventListener('pointerdown', function (e) { var el = e.target.closest && e.target.closest(CARD); if (el) { var s = cardState(el); s.t.sc = .985; kick(); } }, true);
    document.addEventListener('pointerup', function () { cards.forEach(function (s) { s.t.sc = 1; }); kick(); }, true);
    document.addEventListener('pointercancel', function () { cards.forEach(function (s) { s.t.sc = 1; }); kick(); }, true);
  }

  /* cursor light + progress */
  glow = fine ? document.createElement('div') : null;
  if (glow) { glow.className = 'mo-glow'; glow.setAttribute('aria-hidden', 'true'); document.body.appendChild(glow); }
  var prog = document.createElement('div'); prog.className = 'mo-prog'; prog.setAttribute('aria-hidden', 'true'); document.body.appendChild(prog);
  var bar = document.createElement('div'); bar.className = 'mo-bar'; bar.setAttribute('aria-hidden', 'true'); document.body.appendChild(bar);
  function sweep() { bar.classList.remove('go'); void bar.offsetWidth; bar.classList.add('go'); }

  /* ================= inertial smooth scroll (mouse and trackpad; touch keeps native) ================= */
  var sT = 0, sC = 0, sRun = false, sLast = 0;
  function maxScroll() { return document.documentElement.scrollHeight - innerHeight; }
  function canScrollInside(el, dy) {
    while (el && el !== document.body && el !== document.documentElement) {
      if (el.nodeType === 1) {
        var tag = el.tagName; if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
        var oy = getComputedStyle(el).overflowY;
        if ((oy === 'auto' || oy === 'scroll') && el.scrollHeight > el.clientHeight + 1) {
          if (dy < 0 && el.scrollTop > 0) return true;
          if (dy > 0 && el.scrollTop + el.clientHeight < el.scrollHeight - 1) return true;
        }
      }
      el = el.parentNode;
    }
    return false;
  }
  function sTick(t) {
    var dt = Math.min(0.05, (t - sLast) / 1000); sLast = t;
    sC += (sT - sC) * (1 - Math.exp(-dt * 7.5));
    if (Math.abs(sT - sC) < .4) { sC = sT; sRun = false; }
    window.scrollTo(0, sC);
    if (sRun) requestAnimationFrame(sTick);
  }
  if (fine) {
    addEventListener('wheel', function (e) {
      if (e.ctrlKey || e.defaultPrevented) return;
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      if (document.querySelector('dialog[open]')) return;
      if (canScrollInside(e.target, e.deltaY)) return;
      var dy = e.deltaMode === 1 ? e.deltaY * 34 : e.deltaMode === 2 ? e.deltaY * innerHeight : e.deltaY;
      dy = clamp(dy, -240, 240);
      e.preventDefault();
      if (!sRun) { sC = scrollY; sT = sC; sRun = true; sLast = now(); requestAnimationFrame(sTick); }
      sT = clamp(sT + dy, 0, maxScroll());
    }, { passive: false });
  }
  var st = 0;
  function onScroll() {
    st = 0;
    if (!sRun) { sC = scrollY; sT = scrollY; }
    var h = maxScroll();
    prog.style.transform = 'scaleX(' + (h > 0 ? Math.min(1, scrollY / h) : 0) + ')';
    document.documentElement.style.setProperty('--py', (Math.min(scrollY, 500) * 0.09).toFixed(2));
    var tb = document.querySelector('.topbar'); if (tb) tb.classList.toggle('mo-scrolled', scrollY > 6);
  }
  addEventListener('scroll', function () { if (!st) st = requestAnimationFrame(onScroll); }, { passive: true });

  /* ================= hero words, reveals ================= */
  function splitH1() {
    var h = main.querySelector('.hero h1'); if (!h || h.dataset.split) return;
    h.dataset.split = '1'; var i = 0;
    (function walk(node) {
      Array.prototype.slice.call(node.childNodes).forEach(function (n) {
        if (n.nodeType === 3) {
          var frag = document.createDocumentFragment();
          n.textContent.split(/(\s+)/).forEach(function (p) {
            if (!p) return;
            if (/^\s+$/.test(p)) { frag.appendChild(document.createTextNode(p)); return; }
            var s = document.createElement('span'); s.className = 'w'; s.style.setProperty('--i', i++); s.textContent = p; frag.appendChild(s);
          });
          node.replaceChild(frag, n);
        } else if (n.nodeType === 1 && n.tagName !== 'EM') walk(n);
      });
    })(h);
  }
  var io = ('IntersectionObserver' in window) ? new IntersectionObserver(function (es) {
    es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } });
  }, { rootMargin: '0px 0px -8% 0px', threshold: 0.06 }) : null;
  function prep() {
    main.querySelectorAll('.cards, .mine-cards').forEach(function (c) {
      Array.prototype.forEach.call(c.children, function (k, n) { k.style.setProperty('--i', n); });
    });
    if (!io) return;
    main.querySelectorAll('.pains .pain, .course-head, .mine-banner, .home-foot, .mside-box, .msec, .mlevel, .mcrit, .mine-note').forEach(function (el, n) {
      if (el.getBoundingClientRect().top < innerHeight * 0.9) return;
      el.classList.add('mo-r'); el.style.setProperty('--d', ((n % 3) * 0.08) + 's'); io.observe(el);
    });
  }

  /* ================= page transitions ================= */
  var vtActive = false, busy = false, last2 = '';
  var canVT = typeof document.startViewTransition === 'function';
  function sharedSource(a) {
    var c = a.closest('.card'); if (c) return c.querySelector('h3');
    var h = main.querySelector('.task-head h1'); return h;
  }
  function sharedTarget(href, fromTaskId) {
    var m = href.match(/^#\/task\/([\w-]+)/);
    if (m) return main.querySelector('.task-head h1');
    if (fromTaskId) return main.querySelector('a.card[href="#/task/' + fromTaskId + '"] h3');
    return null;
  }
  document.addEventListener('click', function (e) {
    if (!canVT || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    var a = e.target.closest && e.target.closest('a[href^="#/"]'); if (!a) return;
    var href = a.getAttribute('href'); if (href === location.hash || vtActive) return;
    e.preventDefault();
    var curTask = (location.hash.match(/^#\/task\/([\w-]+)/) || [])[1];
    var src = null;
    try { src = sharedSource(a); if (src) src.style.viewTransitionName = 'mo-shared'; } catch (x) { src = null; }
    vtActive = true;
    var vt = document.startViewTransition(function () {
      return new Promise(function (res) {
        var done = false, to, ob;
        function fin() {
          if (done) return; done = true; ob.disconnect(); clearTimeout(to);
          splitH1(); prep();
          var tgt = sharedTarget(href, curTask);
          if (src) src.style.viewTransitionName = '';
          if (tgt && src) tgt.style.viewTransitionName = 'mo-shared';
          window.scrollTo(0, 0);
          res();
        }
        ob = new MutationObserver(fin); ob.observe(main, { childList: true });
        to = setTimeout(fin, 900);
        location.hash = href;
      });
    });
    var clear = function () { vtActive = false; if (src) src.style.viewTransitionName = ''; var n = main.querySelector('[style*="mo-shared"]'); if (n) n.style.viewTransitionName = ''; };
    vt.finished.then(clear, clear);
    sweep();
  }, false);

  /* fallback and non-link navigation (back button, keyboard): soft fade-up */
  new MutationObserver(function () {
    if (busy) return; busy = true;
    requestAnimationFrame(function () {
      busy = false; var key = location.hash || '#/';
      splitH1(); prep();
      if (vtActive) { last2 = key; return; }
      if (key !== last2) {
        last2 = key; sweep();
        main.classList.remove('mo-enter'); void main.offsetWidth; main.classList.add('mo-enter');
        setTimeout(function () { main.classList.remove('mo-enter'); }, 900);
      }
    });
  }).observe(main, { childList: true });

  /* ================= small things ================= */
  document.addEventListener('pointerdown', function (e) {
    var t = e.target; if (!t.closest) return;
    var b = t.closest('.primary-btn, .ghost-btn, .chip-btn');
    if (b) {
      var r = b.getBoundingClientRect(), s = Math.max(r.width, r.height) * 2, d = document.createElement('span'); d.className = 'mo-rip';
      d.style.cssText = 'width:' + s + 'px;height:' + s + 'px;left:' + (e.clientX - r.left - s / 2) + 'px;top:' + (e.clientY - r.top - s / 2) + 'px';
      b.appendChild(d); setTimeout(function () { d.remove(); }, 950);
    }
    if (t.closest('a, button, summary, .hl, .ctile, .slot, [data-level]')) {
      var ring = document.createElement('span'); ring.className = 'mo-ring'; ring.style.left = e.clientX + 'px'; ring.style.top = e.clientY + 'px';
      document.body.appendChild(ring); setTimeout(function () { ring.remove(); }, 850);
      if (navigator.vibrate && e.pointerType === 'touch') { try { navigator.vibrate(6); } catch (x) { /* fine */ } }
    }
  }, true);

  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('[data-scrollto]'); if (!a) return;
    e.preventDefault(); e.stopPropagation();
    var t = document.getElementById(a.getAttribute('data-scrollto')); if (!t) return;
    sRun = false;
    scrollTo({ top: t.getBoundingClientRect().top + scrollY - 84, behavior: 'smooth' });
  }, true);

  var curLevel = null;
  function setDir(n) { var dir = curLevel == null ? 0 : (n > curLevel ? 1 : -1); curLevel = n; document.documentElement.style.setProperty('--dir', dir); }
  document.addEventListener('click', function (e) { var b = e.target.closest && e.target.closest('#seg [data-level]'); if (b) setDir(+b.getAttribute('data-level')); }, true);
  document.addEventListener('keydown', function (e) {
    if (/^[1-4]$/.test(e.key) && !e.shiftKey && !/INPUT|TEXTAREA/.test((e.target || {}).tagName || '')) setDir(+e.key);
  }, true);
  new MutationObserver(function () { var s = document.getElementById('seg'); if (s) curLevel = +s.getAttribute('data-active') || curLevel; }).observe(main, { childList: true });

  function watchMeter() {
    var m = document.getElementById('mineMeter'); if (!m || m.dataset.mo) return; m.dataset.mo = '1';
    var f = m.querySelector('.mbar i'), prev = f ? f.style.width : '0%';
    new MutationObserver(function () {
      var i = m.querySelector('.mbar i'); if (!i) return;
      var to = i.style.width; i.style.width = prev; void i.offsetWidth; i.style.width = to; prev = to;
    }).observe(m, { childList: true });
  }
  new MutationObserver(watchMeter).observe(main, { childList: true });
  watchMeter();
})();
