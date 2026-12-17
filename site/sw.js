/* Learnovia Compass service worker. Network first, so students always get the newest version when online;
   the saved copy is only used when the network fails. It never touches Supabase or any other website. */
var CACHE = 'compass-v1';
var SHELL = ['./', 'index.html', 'css/styles.css', 'css/motion.css', 'css/auth.css', 'css/switcher.css', 'css/hub.css',
  'content/subjects.js', 'content/platform-config.js', 'js/platform.js', 'js/auth.js', 'js/hub.js', 'js/switcher.js', 'js/motion.js', 'manifest.webmanifest', 'assets/pwa-192.png'];
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return Promise.all(SHELL.map(function (u) { return c.add(u).catch(function () { /* skip one that fails */ }); })); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) { return Promise.all(ks.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); })); }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  var r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== self.location.origin) return;
  e.respondWith(fetch(r).then(function (res) {
    if (res && res.ok && res.type === 'basic') { var copy = res.clone(); caches.open(CACHE).then(function (c) { c.put(r, copy); }); }
    return res;
  }).catch(function () {
    return caches.match(r).then(function (hit) {
      if (hit) return hit;
      if (r.mode === 'navigate') return caches.match(new URL('./', u.pathname.replace(/[^/]*$/, '')).pathname).then(function (p) { return p || caches.match('./'); });
      return Response.error();
    });
  }));
});
