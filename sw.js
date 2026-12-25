// Keeps the app working offline. Holds only the app's own files, never your data.
const CACHE = 'dailygrid-a95874b5cf', FILES = ["./", "index.html", "style.css?v=a95874b5cf", "logic.js?v=a95874b5cf", "app.js?v=a95874b5cf", "manifest.webmanifest", "icon-192.png", "icon-512.png", "icon-maskable.png"];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES))); self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('dailygrid-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin) return;
  if (r.mode === 'navigate') { e.respondWith(fetch(r).then(x => { if (x.ok) { const c = x.clone(); caches.open(CACHE).then(k => k.put('index.html', c)); } return x; }).catch(() => caches.match('index.html', { ignoreSearch: true }))); return; }
  e.respondWith(caches.match(r).then(x => x || fetch(r)));
});
