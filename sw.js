/* ===== La Molienda · Service Worker (modo sin internet) =====
   Guardar junto a index.html, en la misma carpeta, con el nombre exacto: sw.js
   - La app abre sin internet (HTML, Firebase SDK y fuentes quedan en caché).
   - Los datos los siguen guardando localStorage + Firestore (cola offline);
     cuando vuelve internet la app sube sola los cambios pendientes.
   - Al publicar una versión nueva de index.html, cambia solo APP_CACHE si quieres limpiar la caché. */

var APP_CACHE = 'molienda-v1';

var PRECACHE = [
  './',
  './index.html',
  'https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js',
  'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore-compat.js',
  'https://fonts.googleapis.com/css2?family=Barlow:wght@400;500;600&family=Barlow+Condensed:wght@500;600;700&display=swap'
];

self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(APP_CACHE).then(function (c) {
      /* Cada archivo por separado: si uno falla (p. ej. fuentes) no se cae toda la instalación */
      return Promise.all(PRECACHE.map(function (u) {
        var abs = /^https?:/.test(u);
        return fetch(new Request(u, abs ? { mode: 'no-cors' } : { cache: 'reload' }))
          .then(function (r) { if (r && (r.ok || r.type === 'opaque')) return c.put(u, r); })
          .catch(function () {});
      }));
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (ks) {
      return Promise.all(ks.filter(function (k) { return k !== APP_CACHE; }).map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);

  /* Firestore / Auth: NO tocar, el SDK maneja su propia cola offline */
  if (/firestore\.googleapis\.com|identitytoolkit|securetoken|firebaseinstallations/.test(url.hostname)) return;

  /* Página (index.html): primero red (así se detectan versiones nuevas); sin red, la copia guardada */
  if (req.mode === 'navigate' || (url.origin === location.origin && /(^|\/)(index\.html)?$/.test(url.pathname))) {
    e.respondWith(
      fetch(req).then(function (r) {
        if (r && r.ok) { var cp = r.clone(); caches.open(APP_CACHE).then(function (c) { c.put('./index.html', cp); }); }
        return r;
      }).catch(function () {
        return caches.match('./index.html').then(function (m) { return m || caches.match('./'); });
      })
    );
    return;
  }

  /* Resto (Firebase SDK, fuentes, íconos, etc.): de caché al instante y se actualiza en segundo plano */
  e.respondWith(
    caches.match(req).then(function (hit) {
      var net = fetch(req).then(function (r) {
        if (r && (r.ok || r.type === 'opaque')) { var cp = r.clone(); caches.open(APP_CACHE).then(function (c) { c.put(req, cp); }); }
        return r;
      }).catch(function () { return hit; });
      return hit || net;
    })
  );
});
