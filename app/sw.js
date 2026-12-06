// Service worker: guarda la app para abrirla sin conexión. El tiempo siempre se pide a la red.
const VERSION = 'viole-v5';
const SHELL = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/app.css',
  'js/app.js',
  'js/catalog.js',
  'js/db.js',
  'js/image.js',
  'js/color.js',
  'js/detect.js',
  'js/engine.js',
  'js/weather.js',
  'js/backup.js',
  'js/plans.js',
  'icons/icon.svg',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'icons/apple-touch-icon.png',
  'fonts/playfair-display-latin-900-normal.woff2',
  'fonts/libre-caslon-text-latin-400-normal.woff2',
  'fonts/libre-caslon-text-latin-400-italic.woff2',
  'fonts/libre-caslon-text-latin-700-normal.woff2',
  'fonts/source-serif-4-latin-400-normal.woff2',
  'fonts/source-serif-4-latin-400-italic.woff2',
  'fonts/source-serif-4-latin-600-normal.woff2',
  'fonts/libre-franklin-latin-400-normal.woff2',
  'fonts/libre-franklin-latin-500-normal.woff2',
  'fonts/libre-franklin-latin-600-normal.woff2',
  'fonts/libre-franklin-latin-700-normal.woff2',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // Open Meteo y demás: directo a la red.

  // Primero la copia guardada; en segundo plano se actualiza para la próxima vez.
  e.respondWith(
    caches.open(VERSION).then(async cache => {
      const key = req.mode === 'navigate' ? 'index.html' : req;
      const cached = await cache.match(key, { ignoreSearch: true });
      const fresh = fetch(req).then(res => {
        if (res && res.ok && res.type === 'basic') cache.put(key, res.clone());
        return res;
      }).catch(() => null);
      if (cached) { e.waitUntil(fresh); return cached; }
      const res = await fresh;
      return res || new Response('Sin conexión', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    }),
  );
});
