// Guarda la app para que abra sin conexión. Con internet siempre usa la última versión.
const CACHE = 'plato-1';
const FILES = ['./', 'index.html', 'styles.css', 'app.js', 'foods.js', 'nutrition.js', 'vision.js', 'embeddings.json', 'manifest.json', 'icons/icon-180.png', 'icons/icon-192.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  // Solo borra versiones viejas de la app; la caché del modelo de IA es de transformers.js.
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('plato-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (url.origin === location.origin) {
    e.respondWith(fetch(e.request).then(r => {
      if (r.ok) { const copy = r.clone(); e.waitUntil(caches.open(CACHE).then(c => c.put(e.request, copy))); }
      return r;
    }).catch(async () => (await caches.match(e.request, { ignoreSearch: true })) || (e.request.mode === 'navigate' ? caches.match('index.html') : Response.error())));
  } else if (url.hostname === 'cdn.jsdelivr.net') {
    // Direcciones con versión fija: no cambian nunca.
    e.respondWith(caches.match(e.request).then(hit => hit || fetch(e.request).then(r => {
      if (r.ok) { const copy = r.clone(); e.waitUntil(caches.open(CACHE).then(c => c.put(e.request, copy))); }
      return r;
    })));
  }
});
