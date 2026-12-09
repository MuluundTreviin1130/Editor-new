const CACHE_STATIC = '4writing-static-v2';
const CACHE_RUNTIME = '4writing-runtime-v2';

const IS_PREVIEW_PROXY = /^ais-(?:dev|pre)-.*\.run\.app$/i.test(self.location.hostname || '');

const PRECACHE_URLS = [
  '/start',
  '/starting-page/landing.css',
  '/starting-page/landing.js',
  '/manifest.webmanifest',
  '/public/icon.svg',
  '/public/pwa-192x192.png',
  '/public/apple-touch-icon.png',
  '/writing/shell.css',
  '/writing/workspace_presets.mjs',
  '/writing/platform_bridge.mjs',
  '/writing/offline.mjs',
  '/writing/mobile.mjs',
];

self.addEventListener('install', (event) => {
  if (!IS_PREVIEW_PROXY) {
    event.waitUntil(
      caches.open(CACHE_STATIC).then((cache) =>
        Promise.allSettled(PRECACHE_URLS.map((url) => cache.add(url).catch(() => null)))
      )
    );
  }
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => IS_PREVIEW_PROXY || (k !== CACHE_STATIC && k !== CACHE_RUNTIME))
            .map((k) => caches.delete(k))
        )
      )
      .then(() => (IS_PREVIEW_PROXY ? self.registration.unregister().catch(() => false) : self.clients.claim()))
  );
});

self.addEventListener('fetch', (event) => {
  // Never intercept requests on AI Studio / Cloud Run preview auth proxies
  if (IS_PREVIEW_PROXY) return;

  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // CacheFirst for Google Fonts so typography remains crisp offline
  if (url.origin === 'https://fonts.googleapis.com' || url.origin === 'https://fonts.gstatic.com') {
    event.respondWith(
      caches.open(CACHE_RUNTIME).then(async (cache) => {
        const hit = await cache.match(req);
        if (hit) return hit;
        try {
          const fresh = await fetch(req);
          if (fresh && (fresh.ok || fresh.type === 'opaque')) {
            cache.put(req, fresh.clone());
          }
          return fresh;
        } catch {
          return new Response('', { status: 200, headers: { 'Content-Type': 'text/css' } });
        }
      })
    );
    return;
  }

  if (url.origin !== self.location.origin) return;

  // NetworkFirst for editor modules, stylesheets, icons, and static landing files
  if (
    url.pathname.startsWith('/writing/') ||
    url.pathname.startsWith('/public/') ||
    url.pathname.startsWith('/starting-page/') ||
    url.pathname.startsWith('/assets/')
  ) {
    event.respondWith(
      caches.open(CACHE_STATIC).then(async (cache) => {
        try {
          const fresh = await fetch(req);
          if (fresh && fresh.ok && !fresh.redirected && fresh.type === 'basic') {
            cache.put(req, fresh.clone());
          }
          return fresh;
        } catch {
          return (await cache.match(req, { ignoreSearch: true })) || new Response('', { status: 503 });
        }
      })
    );
    return;
  }

  // Navigation requests: let normal online navigation pass through cleanly; fallback only when offline
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req).catch(async () => {
        const cache = await caches.open(CACHE_STATIC);
        return (
          (await cache.match(req, { ignoreSearch: true })) ||
          (await cache.match('/start')) ||
          new Response('Offline — 4writing wird aus dem lokalen Zwischenspeicher geladen.', {
            status: 200,
            headers: { 'Content-Type': 'text/plain; charset=utf-8' },
          })
        );
      })
    );
  }
});
