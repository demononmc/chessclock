// Network first, so updates show right away; the saved copy is for offline.
const CACHE = 'chessclock-1';
const FILES = ['/', '/manifest.webmanifest', '/icon-192.png', '/icon-512.png', '/apple-touch-icon.png'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => clients.claim()));
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  const font = /^fonts\.(googleapis|gstatic)\.com$/.test(url.hostname);
  // Sign-in, rankings and everything else live always go to the network.
  if (e.request.method !== 'GET' || (!font && (url.origin !== location.origin || url.pathname.startsWith('/api/')))) return;
  const key = e.request.mode === 'navigate' ? '/' : e.request;
  e.respondWith(caches.open(CACHE).then(async cache => {
    const saved = await cache.match(key);
    const fresh = fetch(e.request).then(r => {
      if ((r.ok && !r.redirected) || r.type === 'opaque') cache.put(key, r.clone());
      return r;
    });
    if (!saved) return fresh;
    // A very slow connection shouldn't keep the clock from opening.
    const late = new Promise(done => setTimeout(() => done(saved), 3000));
    return Promise.race([fresh.then(r => (r.ok ? r : saved)).catch(() => saved), late]);
  }));
});
