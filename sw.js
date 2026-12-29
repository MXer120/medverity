const CACHE_NAME = 'medverity-v1';
const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './src/styles/app.css',
  './src/data/drugs.js',
  './src/data/interactions.js',
  './src/data/myths.js',
  './src/data/i18n.js',
  './src/engine/readability.js',
  './src/engine/clinicalEngine.js',
  './src/engine/apiClient.js',
  './src/ui/charts.js',
  './src/ui/app.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Network-first with cache fallback for public government APIs
  if (
    url.hostname.includes('rxnav.nlm.nih.gov') ||
    url.hostname.includes('api.fda.gov') ||
    url.hostname.includes('connect.medlineplus.gov')
  ) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
          }
          return res;
        })
        .catch(() => caches.match(req))
    );
    return;
  }

  // Cache-first for app shell assets
  event.respondWith(
    caches.match(req).then((cached) => cached || fetch(req))
  );
});
