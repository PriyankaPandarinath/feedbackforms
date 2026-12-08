// Service Worker for NNRG Filing Vault PWA
const CACHE_NAME = 'filing-vault-pwa-v4.3.0';
const STATIC_ASSETS = [
  '/',
  '/index.html',
  '/style.css?v=6.1.0',
  '/major-batches.js?v=1.0.0',
  '/app.js?v=8.1.0',
  '/manifest.json',
  '/icon-192.png',
  '/icon-512.png',
  '/icon-192.svg',
  '/icon-512.svg',
  '/logo.png'
];

// Install: Cache static shell
self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(STATIC_ASSETS).catch((err) => {
        console.warn('PWA: Some assets could not be precached:', err);
      });
    })
  );
});

// Activate: Clean up old caches
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.map((key) => {
          if (key !== CACHE_NAME) {
            return caches.delete(key);
          }
        })
      );
    }).then(() => self.clients.claim())
  );
});

// Fetch: Network-first with cache fallback
self.addEventListener('fetch', (event) => {
  const req = event.request;
  
  // Don't intercept non-GET or cross-origin analytics/CDN unless needed
  if (req.method !== 'GET') return;

  // For API calls, bypass SW cache
  if (req.url.includes('/api/')) {
    return;
  }

  event.respondWith(
    fetch(req)
      .then((networkRes) => {
        // Clone and save valid responses into cache
        if (networkRes && networkRes.status === 200) {
          const resClone = networkRes.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(req, resClone).catch(() => {});
          });
        }
        return networkRes;
      })
      .catch(() => {
        // Fallback to cache if offline
        return caches.match(req).then((cachedRes) => {
          if (cachedRes) return cachedRes;
          // Fallback to root index.html for navigation requests
          if (req.mode === 'navigate') {
            return caches.match('/index.html') || caches.match('/');
          }
          return null;
        });
      })
  );
});
