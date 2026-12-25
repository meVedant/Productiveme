// Keeps the app working offline. Holds only the app's own files, never your data.
const CACHE = 'dailygrid-f0ec4ef3a5', FILES = ["./", "index.html", "style.css?v=f0ec4ef3a5", "logic.js?v=f0ec4ef3a5", "app.js?v=f0ec4ef3a5", "manifest.webmanifest", "icon-192.png", "icon-512.png", "icon-maskable.png"];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('dailygrid-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
// The saved copy opens first, so a slow or stuck network never leaves a blank screen. A new version is fetched
// in the background and shows the next time the app is opened.
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin) return;
  const page = r.mode === 'navigate';
  e.respondWith(caches.open(CACHE).then(c => c.match(page ? 'index.html' : r, { ignoreSearch: page })).then(x => x || fetch(r)));
});
