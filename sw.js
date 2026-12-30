// Holt die App immer frisch aus dem Netz und nimmt ohne Internet die letzte gespeicherte Fassung.
const VORRAT = 'wtd-app-1';
const DATEIEN = ['./', 'index.html', 'style.css', 'app.js', 'mp3.js', 'config.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VORRAT).then(c => c.addAll(DATEIEN)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(namen => Promise.all(namen.filter(n => n.startsWith('wtd-app-') && n !== VORRAT).map(n => caches.delete(n))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const vorrat = await caches.open(VORRAT);
    try {
      const antwort = await fetch(e.request, { cache: 'no-cache' });
      if (antwort.ok) vorrat.put(e.request, antwort.clone());
      return antwort;
    } catch (fehler) {
      const alt = await vorrat.match(e.request, { ignoreSearch: true });
      if (alt) return alt;
      throw fehler;
    }
  })());
});
