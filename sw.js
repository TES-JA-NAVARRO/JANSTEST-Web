const CACHE = 'janstest-web-v13';
const ASSETS = ['./', 'index.html', 'app.js?v=12', 'legal.html', 'icon.png', 'icon-192.png', 'manifest.webmanifest'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin !== self.location.origin) return;
  // Red primero y sin caché HTTP para HTML/JS: las actualizaciones llegan al abrir;
  // la copia guardada solo sirve sin conexión.
  const fresco = e.request.mode === 'navigate' || /\.(html|js)$/.test(url.pathname);
  e.respondWith(fetch(e.request, fresco ? { cache: 'no-store' } : undefined).then(r => {
    const copy = r.clone();
    caches.open(CACHE).then(c => c.put(e.request, copy));
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
