/* EXEMPLAR: "My own assignment" screens (general rubrics).
   Self-contained: it reads content/general.js and the task list, writes only inside <main> and the breadcrumb,
   and saves ticks in this browser only. app.js calls ExemplarMine.render(id) for the routes #/mine and #/mine/<id>. */
(function () {
  var G = window.EXEMPLAR_GENERAL;
  var C = window.EXEMPLAR_CONTENT;
  var main = document.getElementById('main');
  var crumbs = document.getElementById('crumbs');
  var current = null;      // family being shown
  var store = null;        // { ticks: {idx:true}, own: [{t, ok}] }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
  }
  function key(id) { return 'exemplar:mine:' + id; }
  function load(id) {
    try { var v = localStorage.getItem(key(id)); var o = v ? JSON.parse(v) : null; if (o && o.ticks && o.own) return o; } catch (e) { /* fine */ }
    return { ticks: {}, own: [] };
  }
  function save() { try { localStorage.setItem(key(current.id), JSON.stringify(store)); } catch (e) { /* fine */ } }

  var CAT = { K: 'Knowledge', T: 'Thinking', C: 'Communication', A: 'Application' };
  function dots(cat) {
    return cat.split(' ').map(function (c) { return '<i class="mdot" data-cat="' + c + '" title="' + CAT[c] + '"></i>'; }).join('');
  }
  function catNames(cat) { return cat.split(' ').map(function (c) { return CAT[c]; }).join(' · '); }

  function family(id) { return G.families.filter(function (f) { return f.id === id; })[0]; }

  function chooser() {
    current = null;
    document.title = 'Exemplar · My own assignment';
    crumbs.innerHTML = '<a href="#/">All tasks</a><span class="sep">›</span><span class="here">My own assignment</span>';
    main.innerHTML =
      '<div class="home mine">' +
      '<section class="mine-hero">' +
        '<span class="eyebrow">Your own assignment</span>' +
        '<h1>Got something to write? Start with <em>what it is.</em></h1>' +
        '<p class="lead">The model answers in Exemplar are for the tasks we have written. For your own assignment, choose what kind of writing it is and get the rubric in plain words, a checklist to test your draft against, and models to study.</p>' +
      '</section>' +
      '<div class="mine-cards">' +
        G.families.map(function (f) {
          var n = f.examples.filter(exists).length;
          return '<a class="mine-card glass" href="#/mine/' + f.id + '">' +
            '<span class="mine-ask">' + esc(f.ask) + '</span>' +
            '<h3>' + esc(f.name) + '</h3>' +
            '<p>' + esc(f.what) + '</p>' +
            '<span class="mine-foot">' + f.criteria.length + ' criteria · ' + n + ' model' + (n === 1 ? '' : 's') + ' to study</span>' +
          '</a>';
        }).join('') +
      '</div>' + disclaimer() +
      '</div>';
    window.scrollTo(0, 0);
  }

  function disclaimer() {
    return '<aside class="mine-note glass"><b>Read this first.</b> These are general guides built from the analysed model answers and the four Ontario achievement-chart categories. ' +
      'They are not your teacher’s rubric, and they cannot tell you your mark. If your teacher gave you criteria, those come first, and you can add them to your checklist. ' +
      '<span class="tag review ok">Course teacher verified</span></aside>';
  }

  function exists(id) { return C.tasks.some(function (t) { return t.id === id && t.status === 'live'; }); }

  function progress() {
    var total = current.criteria.length + store.own.length;
    var done = current.criteria.filter(function (c, i) { return store.ticks[i]; }).length + store.own.filter(function (o) { return o.ok; }).length;
    return { done: done, total: total };
  }

  function critHTML(c, i) {
    var on = !!store.ticks[i];
    return '<details class="mcrit' + (on ? ' ticked' : '') + '" data-i="' + i + '">' +
      '<summary>' +
        '<button type="button" class="mtick" data-tick="' + i + '" role="checkbox" aria-checked="' + on + '" aria-label="My draft covers: ' + esc(c.name) + '">' + (on ? '✓' : '') + '</button>' +
        '<span class="mname"><span class="mdots">' + dots(c.cat) + '</span>' + esc(c.name) + '<small>' + catNames(c.cat) + '</small></span>' +
        '<span class="mchev" aria-hidden="true">▾</span>' +
      '</summary>' +
      '<div class="mbody">' +
        '<p class="mplain">' + esc(c.plain) + '</p>' +
        '<div class="mpair">' +
          '<div class="mstrong"><b>Strong</b>' + esc(c.strong) + '</div>' +
          '<div class="mweak"><b>Weak</b>' + esc(c.weak) + '</div>' +
        '</div>' +
        '<p class="mask"><b>Ask yourself</b> ' + esc(c.ask) + '</p>' +
      '</div></details>';
  }

  function ownHTML() {
    return store.own.map(function (o, i) {
      return '<li class="mown' + (o.ok ? ' ticked' : '') + '">' +
        '<button type="button" class="mtick" data-owntick="' + i + '" role="checkbox" aria-checked="' + !!o.ok + '" aria-label="Covered: ' + esc(o.t) + '">' + (o.ok ? '✓' : '') + '</button>' +
        '<span>' + esc(o.t) + '</span>' +
        '<button type="button" class="mdel" data-owndel="' + i + '" aria-label="Remove this criterion">×</button></li>';
    }).join('');
  }

  function meterHTML() {
    var p = progress();
    return '<div class="mmeter" role="status"><b>' + p.done + ' of ' + p.total + '</b> covered in my draft' +
      '<span class="mbar"><i style="width:' + (p.total ? Math.round(100 * p.done / p.total) : 0) + '%"></i></span></div>';
  }

  function detail(id) {
    var f = family(id);
    if (!f) { chooser(); return; }
    current = f; store = load(id);
    document.title = 'Exemplar · ' + f.name;
    crumbs.innerHTML = '<a href="#/">All tasks</a><span class="sep">›</span><a href="#/mine">My own assignment</a><span class="sep">›</span><span class="here">' + esc(f.name) + '</span>';
    var ex = f.examples.filter(exists).map(function (id) {
      return C.tasks.filter(function (t) { return t.id === id; })[0];
    });
    main.innerHTML =
      '<div class="home mine">' +
      '<section class="mine-hero">' +
        '<span class="eyebrow">General rubric</span>' +
        '<h1>' + esc(f.name) + '</h1>' +
        '<p class="lead">' + esc(f.what) + '</p>' +
      '</section>' +
      '<div class="mine-grid">' +
        '<div class="mine-main">' +
          '<h2 class="msec">What the levels mean in general</h2>' +
          '<div class="mlevels">' + G.levels.map(function (l) {
            return '<div class="mlevel" data-l="' + l.l + '"><b>' + l.l + '</b><span>' + esc(l.label) + '</span><p>' + esc(l.plain) + '</p></div>';
          }).join('') + '</div>' +
          '<h2 class="msec">The criteria, in plain words</h2>' +
          '<p class="msub">Open each one. Tick it when your draft really does it.</p>' +
          '<div class="mcrits">' + f.criteria.map(critHTML).join('') + '</div>' +
          '<h2 class="msec">Common traps</h2>' +
          '<ul class="mtraps">' + f.traps.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ul>' +
        '</div>' +
        '<aside class="mine-side">' +
          '<div class="mside-box glass" id="mineMeter">' + meterHTML() + '</div>' +
          '<div class="mside-box glass">' +
            '<h3>My teacher’s criteria</h3>' +
            '<p class="msub">Paste or type a criterion from your assignment sheet, one at a time, to check it with the rest.</p>' +
            '<ul class="mowns" id="mineOwn">' + ownHTML() + '</ul>' +
            '<form class="mform" id="mineForm"><input type="text" id="mineInput" maxlength="160" placeholder="e.g. Uses at least three sources" aria-label="Add a criterion from your teacher">' +
            '<button class="chip-btn" type="submit">Add</button></form>' +
          '</div>' +
          (ex.length ? '<div class="mside-box glass"><h3>Study a model</h3><p class="msub">Open one to see the four levels and the reasons behind each mark.</p>' +
            ex.map(function (t) {
              return '<a class="mex" href="#/task/' + t.id + '"><b>' + esc(t.course) + '</b><span>' + esc(t.title) + '</span></a>';
            }).join('') + '</div>' : '') +
        '</aside>' +
      '</div>' + disclaimer() +
      '</div>';
    window.scrollTo(0, 0);
  }

  function refresh() {
    var m = document.getElementById('mineMeter'); if (m) m.innerHTML = meterHTML();
    var o = document.getElementById('mineOwn'); if (o) o.innerHTML = ownHTML();
  }

  document.addEventListener('click', function (e) {
    if (!current) return;
    var t = e.target.closest('[data-tick],[data-owntick],[data-owndel]');
    if (!t) return;
    e.preventDefault();
    if (t.hasAttribute('data-tick')) {
      var i = +t.getAttribute('data-tick');
      store.ticks[i] = !store.ticks[i];
      var d = t.closest('.mcrit');
      d.classList.toggle('ticked', !!store.ticks[i]);
      t.setAttribute('aria-checked', String(!!store.ticks[i]));
      t.textContent = store.ticks[i] ? '✓' : '';
    } else if (t.hasAttribute('data-owntick')) {
      var j = +t.getAttribute('data-owntick'); store.own[j].ok = !store.own[j].ok;
    } else {
      store.own.splice(+t.getAttribute('data-owndel'), 1);
    }
    save(); refresh();
  });

  document.addEventListener('submit', function (e) {
    if (!current || e.target.id !== 'mineForm') return;
    e.preventDefault();
    var inp = document.getElementById('mineInput');
    var v = inp.value.replace(/\s+/g, ' ').trim();
    if (!v) return;
    if (store.own.length >= 20) return;
    store.own.push({ t: v, ok: false });
    inp.value = '';
    save(); refresh();
    inp.focus();
  });

  window.ExemplarMine = {
    render: function (id) { if (id) detail(id); else chooser(); },
    leave: function () { current = null; }
  };
})();
