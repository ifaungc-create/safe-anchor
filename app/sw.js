// Keeps the app working offline. Map tiles are not cached (they load as needed).
const V = 'safeanchor-v6';
const SHELL = ['/', '/index.html', '/manifest.webmanifest', '/assets/css/app.css', '/assets/js/app.js', '/assets/js/i18n.js', '/assets/js/util.js', '/assets/js/map.js', '/assets/js/map-style.js', '/assets/js/content.js', '/assets/js/native.js',
  '/assets/vendor/maplibre-gl-csp.js', '/assets/vendor/maplibre-gl-csp-worker.js', '/assets/vendor/maplibre-gl.css', '/assets/vendor/pmtiles.js', '/assets/vendor/qrcode.js',
  '/assets/data/places-v1.json', '/assets/img/mark.svg', '/assets/fonts/archivo-latin-500-normal.woff2', '/assets/fonts/archivo-latin-700-normal.woff2',
  '/assets/fonts/archivo-latin-800-normal.woff2', '/assets/fonts/archivo-latin-900-normal.woff2'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(V).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== V).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const r = e.request; const u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin || r.headers.has('range') || u.pathname.startsWith('/tiles/')) return;
  if (r.mode === 'navigate') { const home = u.pathname === '/' || u.pathname === '/index.html'; e.respondWith(fetch(r).then((res) => { if (home && res.ok) { const c = res.clone(); caches.open(V).then((ca) => ca.put('/index.html', c)); } return res; }).catch(() => caches.match(home ? '/index.html' : r).then((hit) => hit || caches.match('/index.html')))); return; }
  e.respondWith(caches.match(r).then((hit) => {
    const net = fetch(r).then((res) => { if (res.ok) { const c = res.clone(); caches.open(V).then((ca) => ca.put(r, c)); } return res; }).catch(() => hit);
    return hit || net;
  }));
});
