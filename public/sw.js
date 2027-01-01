const CACHE_NAME = 'mineralvault-v2';
const ASSETS_TO_CACHE = [
  '/manifest.json',
];

const STATIC_EXTENSIONS = /\.(?:svg|png|jpg|jpeg|webp|ico|woff2|woff|ttf)$/i;

function isCacheablePublicAsset(request, url) {
  // Nunca cachear navegaciones HTML ni payloads RSC autenticados
  if (request.mode === 'navigate') return false;
  if (request.headers.get('RSC') || request.headers.get('Next-Router-State-Tree')) return false;

  const { pathname } = url;

  if (
    pathname.startsWith('/api/') ||
    pathname.startsWith('/auth/') ||
    pathname.startsWith('/_next/webpack-hmr')
  ) {
    return false;
  }

  if (pathname === '/manifest.json' || pathname === '/favicon.ico') return true;
  if (pathname.startsWith('/icons/')) return true;
  if (pathname.startsWith('/_next/static/')) return true;
  if (STATIC_EXTENSIONS.test(pathname)) return true;

  return false;
}

// Instalar Service Worker y cachear únicamente recursos estáticos públicos
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(ASSETS_TO_CACHE);
    })
  );
  self.skipWaiting();
});

// Activar y purgar cachés antiguas (incluye mineralvault-v1 con HTML cacheado)
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames.map((cacheName) => {
          if (cacheName !== CACHE_NAME) {
            return caches.delete(cacheName);
          }
        })
      );
    })
  );
  self.clients.claim();
});

// Interceptar solo activos estáticos públicos (Network First)
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  if (!isCacheablePublicAsset(event.request, url)) return;

  event.respondWith(
    fetch(event.request)
      .then((response) => {
        if (response.status === 200 && response.type === 'basic') {
          const responseClone = response.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(event.request, responseClone);
          });
        }
        return response;
      })
      .catch(() => caches.match(event.request))
  );
});
