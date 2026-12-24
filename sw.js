/* Offline shell: the app opens without a network after the first visit. */
const CACHE = 'darbeel-v1.0-042875b0';
const SHELL = [
  './',
  './index.html',
  './app-office.js?v=1.0-cbf9be36',
  './manifest.webmanifest',
  './icon-192.png',
  './icon-512.png',

  './vendor/leaflet/leaflet.js',
  './vendor/leaflet/leaflet.css',
  './vendor/leaflet/images/marker-icon.png',
  './vendor/leaflet/images/marker-shadow.png'
];

const LIB_CACHE = 'darbeel-lib';
const LIB_BOOT = [];   /* the cloud libraries are cached on first use, when a cloud project is set */
const LIB_ALL = LIB_BOOT.concat([
  './vendor/xlsx/0.20.3/xlsx.full.min.js',
  './vendor/exceljs/4.4.0/exceljs.min.js',
  './vendor/jszip/3.10.1/jszip.min.js',
  './vendor/fonts/readex-pro/readex-pro-arabic-400-normal.woff2',
  './vendor/fonts/readex-pro/readex-pro-arabic-600-normal.woff2',
  './vendor/fonts/readex-pro/readex-pro-arabic-700-normal.woff2',
  './vendor/fonts/readex-pro/readex-pro-latin-400-normal.woff2',
  './vendor/fonts/readex-pro/readex-pro-latin-600-normal.woff2',
  './vendor/fonts/readex-pro/readex-pro-latin-700-normal.woff2'
]);
const LIB_PATHS = ['/vendor/firebase/', '/vendor/xlsx/', '/vendor/exceljs/', '/vendor/jszip/', '/vendor/fonts/'];
function libMissing(c, list){ return Promise.all(list.map(function (u) { return c.match(u).then(function (h) { return h ? null : u; }); })).then(function (L) { return L.filter(Boolean); }); }

const LAZY = ['/vendor/maplibre/', '/vendor/three/', '/vendor/protomaps/', '/templates/', '/i18n/', '/layers/'];

self.addEventListener('install', function (e) {
  e.waitUntil(
    Promise.all([
      caches.open(CACHE).then(function (c) {
        return Promise.all(SHELL.map(function (u) {
          return c.add(new Request(u, { cache: 'reload', credentials: 'same-origin' }))
                  .catch(function () {  });
        }));
      }),

      caches.open(LIB_CACHE).then(function (c) {
        return libMissing(c, LIB_BOOT).then(function (miss) { return Promise.all(miss.map(function (u) { return c.add(u).catch(function () {}); })); });
      })
    ]).then(function () { return self.skipWaiting(); })
  );
});

const KEEP = ['darbeel-basemap', LIB_CACHE];

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k.indexOf('darbeel-') === 0 && k !== CACHE && KEEP.indexOf(k) === -1; })
                             .map(function (k) { return caches.delete(k); }));
    }).then(function () {

      return caches.open(LIB_CACHE).then(function (c) { return c.keys().then(function (ks) {
        const want = LIB_ALL.map(function (u) { return new URL(u, self.registration.scope).pathname; });
        return Promise.all(ks.filter(function (r) { return want.indexOf(new URL(r.url).pathname) === -1; }).map(function (r) { return c.delete(r); }));
      }); }).catch(function () {});
    }).then(function () { return self.clients.claim(); })
  );
});

function fetchWithTimeout(req, ms) {
  return new Promise(function (resolve, reject) {
    const t = setTimeout(function () { reject(new Error('timeout')); }, ms);
    fetch(req).then(function (res) { clearTimeout(t); resolve(res); },
                    function (err) { clearTimeout(t); reject(err); });
  });
}

self.addEventListener('message', function (e) {
  if (!e.data || e.data.type !== 'drb-warm-libs') return;
  e.waitUntil(caches.open(LIB_CACHE).then(function (c) {
    return libMissing(c, LIB_ALL).then(function (miss) { return Promise.all(miss.map(function (u) { return c.add(u).catch(function () {}); })).then(function () { return miss.length; }); });
  }).then(function (n) { if (e.source && e.source.postMessage) e.source.postMessage({ type:'drb-libs-warm', fetched:n }); }));
});

self.addEventListener('notificationclick', function (e) {
  var key = (e.notification && e.notification.data && e.notification.data.key) || '';
  if (e.notification) e.notification.close();
  e.waitUntil(self.clients.matchAll({ type:'window', includeUncontrolled:true }).then(function (L) {
    L = L.filter(function (w) { return w.url.indexOf(self.registration.scope) === 0; });
    for (var i = 0; i < L.length; i++){ if ('focus' in L[i]){ L[i].postMessage({ type:'drb-chat-open', key:key }); return L[i].focus(); } }
    if (self.clients.openWindow) return self.clients.openWindow('./');
  }));
});

self.addEventListener('fetch', function (e) {
  const req = e.request;
  if (req.method !== 'GET') return;

  if (req.url.indexOf('googleapis.com') !== -1 || req.url.indexOf('firebaseapp.com') !== -1 || req.url.indexOf('firebaseio.com') !== -1) {
    return;
  }

  if (LIB_PATHS.some(function (p) { return req.url.indexOf(p) !== -1; })) {
    e.respondWith(caches.open(LIB_CACHE).then(function (c) {
      return c.match(req, { ignoreSearch: true }).then(function (hit) {
        return hit || fetch(req).then(function (res) { if (res && res.ok) c.put(req, res.clone()); return res; })
          .catch(function () { return new Response('', { status: 504 }); });
      });
    }));
    return;
  }

  if (LAZY.some(function (p2) { return req.url.indexOf(p2) !== -1; })) {
    e.respondWith(caches.match(req).then(function (hit) {
      return hit || fetch(req).then(function (res) {
        if (res && res.ok) { const c2 = res.clone(); caches.open(CACHE).then(function (c) { c.put(req, c2); }); }
        return res;
      }).catch(function () { return new Response('', { status: 504 }); });
    }));
    return;
  }

  if (req.url.indexOf('basemaps.cartocdn.com') !== -1 || req.url.indexOf('tiles.openfreemap.org') !== -1
      || req.url.indexOf('elevation-tiles-prod') !== -1) {
    e.respondWith(fetch(req).catch(function () { return new Response('', { status: 504 }); }));
    return;
  }

  const isFile = /\.(pdf|docx?|xlsx?|pptx?|zip|kmz|kml|csv|png|jpe?g)(\?|#|$)/i.test(req.url.split('#')[0].split('?')[0]);
  if (isFile && (req.url.indexOf('/specs/') !== -1 || req.url.indexOf('/docs/') !== -1)) {
    e.respondWith(
      fetch(new Request(req.url, { cache: 'reload' }))
        .then(function (res) {
          if (res && res.status === 200) { const copy = res.clone(); caches.open(CACHE).then(function (c) { c.put(req, copy); }); }
          return res;
        })
        .catch(function () { return caches.match(req).then(function (h) { return h || new Response('', { status: 504 }); }); })
    );
    return;
  }
  const isNav = (req.mode === 'navigate' && !isFile) || req.url.indexOf('index.html') !== -1;
  const isShellPage = isNav || req.url.indexOf('manifest.webmanifest') !== -1;
  if (isShellPage) {
    e.respondWith(
      caches.match(req).then(function (hit) { return hit || (isNav ? caches.match('./index.html') : null); }).then(function (hit) {
        if (hit) return hit;
        return fetchWithTimeout(new Request(req.url, { cache: 'reload', credentials: 'same-origin' }), 15000).then(function (res) {
          if (res && res.status === 200) {
            const copy = res.clone();
            caches.open(CACHE).then(function (c) { c.put(req, copy); });
          }
          return res;
        }).catch(function () { return new Response('', { status: 504 }); });
      })
    );
    return;
  }

  if (req.url.indexOf('/docs/') !== -1) {
    e.respondWith(
      fetch(new Request(req.url, { cache: 'reload' }))
        .then(function (res) {
          if (res && res.status === 200) {
            const copy = res.clone();
            caches.open(CACHE).then(function (c) { c.put(req, copy); });
          }
          return res;
        })
        .catch(function () { return caches.match(req).then(function (h) { return h || new Response('', { status: 504 }); }); })
    );
    return;
  }

  if (req.url.indexOf('sw.js') !== -1) {
    e.respondWith(fetch(new Request(req.url, { cache: 'reload' }))
      .catch(function () { return new Response('', { status: 504 }); }));
    return;
  }

  if (req.url.indexOf('/maps/') !== -1) {
    e.respondWith(fetch(new Request(req.url, { cache: 'reload' })).catch(function () { return new Response('', { status: 504 }); }));
    return;
  }

  e.respondWith(
    caches.match(req).then(function (hit) {
      if (hit) return hit;
      return fetch(req).then(function (res) {
        if (res && res.status === 200) {
          const copy = res.clone();
          caches.open(CACHE).then(function (c) { c.put(req, copy); });
        }
        return res;
      }).catch(function () { return new Response('', { status: 504 }); });
    })
  );
});
