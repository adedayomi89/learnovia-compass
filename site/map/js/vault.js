/* LEARNOVIA VAULT. The Exemplar answers and Course Map units are stored encrypted on the website.
   After sign-in, the server hands the key only to students whose access is approved and current; this file opens the content and then starts the app.
   Without access, the app starts with an empty shell, so sign-in and the code screen still work. */
(function () {
  var me = document.currentScript, bundle = me.getAttribute('data-bundle'), stub = me.getAttribute('data-stub'), list = [];
  try { list = JSON.parse(me.getAttribute('data-scripts') || '[]'); } catch (e) { list = []; }
  var V = window.LearnoviaVault = { loaded: false }, KS = 'learnovia:vk', C = window.LearnoviaCloud;
  function ls(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lset(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* fine */ } }
  function ldel(k) { try { localStorage.removeItem(k); } catch (e) { /* fine */ } }
  function unb64(s) { var b = atob(s), a = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return a; }
  function getKey() {
    if (!C || !C.enabled || !C.hasSession()) return Promise.resolve(null);
    return C.rpc('get_content_key', {}).then(function (k) { if (k) { lset(KS, k); return k; } return null; }).catch(function (x) {
      if (x && x.network) return ls(KS);            /* offline: use the key this device already holds */
      if (x && x.signedOut) return null;
      ldel(KS); return null;                         /* the server said no: access not approved, or it has ended */
    });
  }
  function open(key) {
    if (!(window.crypto && crypto.subtle)) return Promise.resolve(null);
    return fetch(bundle, { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw 0; return r.arrayBuffer(); }).then(function (buf) {
      var a = new Uint8Array(buf);
      return crypto.subtle.importKey('raw', unb64(key), 'AES-GCM', false, ['decrypt']).then(function (k) { return crypto.subtle.decrypt({ name: 'AES-GCM', iv: a.slice(0, 12) }, k, a.slice(12)); });
    }).then(function (pt) { return new TextDecoder().decode(pt); }).catch(function () { return null; });
  }
  function add(src, attrs, inline) {
    return new Promise(function (res) {
      var s = document.createElement('script'); s.async = false;
      Object.keys(attrs || {}).forEach(function (k) { s.setAttribute(k, attrs[k]); });
      if (inline != null) { s.textContent = inline; document.head.appendChild(s); res(); return; }
      s.onload = s.onerror = function () { res(); }; s.src = src; document.head.appendChild(s);
    });
  }
  function chain() { return list.reduce(function (p, it) { return p.then(function () { return add(it.src, it.attrs); }); }, Promise.resolve()); }
  getKey().then(function (key) { return key ? open(key) : null; }).then(function (text) {
    if (text) { V.loaded = true; return add(null, null, text); }
    return add(stub);
  }).then(chain);
})();
