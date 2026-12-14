const CACHE_NAME = "olho-na-via-v1.9.18-1797216167057";
const BASE_URL = "/Olho-na-Via";
const CORE_ASSETS = [
  `${BASE_URL}/`,
  `${BASE_URL}/index.html`,
  `${BASE_URL}/manifest.webmanifest`,
  `${BASE_URL}/icons/icon-192.png`,
  `${BASE_URL}/icons/icon-512.png`,
  `${BASE_URL}/icons/icon-maskable-512.png`,
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(CORE_ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (!url.pathname.startsWith(`${BASE_URL}/`)) return;

  if (request.mode === 'navigate' || url.pathname === `${BASE_URL}/index.html`) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => caches.match(`${BASE_URL}/index.html`))
    );
    return;
  }

  const isStaticAsset =
    url.pathname.startsWith(`${BASE_URL}/_expo/`) ||
    url.pathname.startsWith(`${BASE_URL}/fonts/`) ||
    url.pathname.startsWith(`${BASE_URL}/icons/`) ||
    url.pathname === `${BASE_URL}/manifest.webmanifest`;

  if (isStaticAsset) {
    event.respondWith(
      caches.match(request).then((cached) => {
        const networkFetch = fetch(request)
          .then((response) => {
            if (response && response.ok) {
              const copy = response.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
            }
            return response;
          })
          .catch(() => cached);

        return cached || networkFetch;
      })
    );
  }
});
