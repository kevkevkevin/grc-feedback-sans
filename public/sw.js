const CACHE_NAME = 'grc-feedback-shell-v1';
const SHELL = [
  '/', '/index.html', '/styles.css', '/app.js', '/shared.js', '/pwa.js',
  '/manifest.webmanifest', '/assets/favicon.svg', '/assets/campaign-background.jpeg',
  '/assets/icons/icon-192.png', '/assets/icons/icon-512.png',
  '/assets/icons/icon-maskable-512.png', '/assets/icons/apple-touch-icon.png',
];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(names => Promise.all(
    names.filter(name => name.startsWith('grc-feedback-shell-') && name !== CACHE_NAME)
      .map(name => caches.delete(name)),
  )).then(() => self.clients.claim()));
});

self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);
  // Only public survey resources are cached. API writes and private admin data
  // always use the network and can never appear saved when the device is offline.
  if (request.method !== 'GET' || url.origin !== self.location.origin || !SHELL.includes(url.pathname)) return;
  event.respondWith((async () => {
    try {
      const response = await fetch(request);
      if (response.status === 200 && !response.redirected) {
        try {
          const cache = await caches.open(CACHE_NAME);
          await cache.put(url.pathname, response.clone());
        } catch { /* Unavailable storage must not block a working network response. */ }
      }
      return response;
    } catch {
      const cache = await caches.open(CACHE_NAME);
      return await cache.match(url.pathname) || Response.error();
    }
  })());
});
