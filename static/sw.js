/* Khattet service worker: offline app shell + offline map tiles. Bump VERSION on each release. */
const VERSION = 'khattet-v1.0.0';
const TILES = 'khattet-tiles-v1'; // must match js/offline.js
const FONTS = 'khattet-fonts-v1';
const SHELL = [
  '/', '/index.html', '/manifest.webmanifest', '/css/app.css',
  '/js/app.js', '/js/store.js', '/js/i18n.js', '/js/ui.js', '/js/geo.js', '/js/router.js', '/js/theme.js',
  '/js/trips.js', '/js/map.js', '/js/offline.js', '/js/navtext.js', '/js/ai.js', '/js/shop.js', '/js/settings.js', '/js/pdf.js',
  '/vendor/leaflet/leaflet.js', '/vendor/leaflet/leaflet.css', '/vendor/Sortable.min.js',
  '/vendor/leaflet/images/layers.png', '/vendor/leaflet/images/layers-2x.png', '/vendor/leaflet/images/marker-icon.png',
  '/icons/icon-192.png', '/icons/icon-512.png',
];
const TILE_RE = /\/\d{1,2}\/\d+\/\d+(@2x)?\.(png|jpe?g|webp)(\?.*)?$/i;
const BLANK = Uint8Array.from(atob('R0lGODlhAQABAIAAAOjmdwAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw=='), (c) => c.charCodeAt(0));

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => Promise.all(SHELL.map((u) => c.add(u).catch(() => {})))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (![VERSION, TILES, FONTS].includes(k)) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // map tiles: saved regions first, then network
  if (url.origin !== location.origin && TILE_RE.test(url.pathname + url.search)) {
    e.respondWith((async () => {
      const hit = await (await caches.open(TILES)).match(req.url, { ignoreVary: true });
      if (hit) return hit;
      try { return await fetch(req); } catch (err) { return new Response(BLANK, { headers: { 'Content-Type': 'image/gif' } }); }
    })());
    return;
  }

  // Google Fonts: stale-while-revalidate
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    e.respondWith((async () => {
      const c = await caches.open(FONTS);
      const hit = await c.match(req);
      const net = fetch(req).then((r) => { if (r.ok || r.type === 'opaque') c.put(req, r.clone()); return r; }).catch(() => hit);
      return hit || net;
    })());
    return;
  }

  if (url.origin !== location.origin) return;

  // config is useful offline; the rest of the API is network only
  if (url.pathname.startsWith('/api/')) {
    if (url.pathname === '/api/config') {
      e.respondWith(fetch(req).then((r) => { const copy = r.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); return r; }).catch(() => caches.match(req)));
    }
    return;
  }

  // app shell: network first (fresh when online), cache when offline
  e.respondWith((async () => {
    try {
      const r = await fetch(req);
      if (r.ok) { const copy = r.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); }
      return r;
    } catch (err) {
      const hit = await caches.match(req, { ignoreSearch: true });
      if (hit) return hit;
      if (req.mode === 'navigate') return (await caches.match('/index.html')) || Response.error();
      return Response.error();
    }
  })());
});
