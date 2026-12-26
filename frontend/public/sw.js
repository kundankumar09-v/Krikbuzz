const CACHE_NAME = 'krikbuzz-v1';
const API_CACHE = 'krikbuzz-api-v1';

// Core shell assets cached on install (Vite hashed assets are handled by fetch fallback).
const SHELL = ['/', '/index.html', '/manifest.json', '/icon-192.svg', '/icon-512.svg'];

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL.filter(Boolean)))
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME && key !== API_CACHE)
          .map((key) => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);

  // API requests: network-first, fall back to cache (offline scorecard/balls).
  // Never cache authenticated responses: they contain one user's data and must
  // not be served to a different user from a shared offline cache.
  if (url.pathname.startsWith('/api/')) {
    const isAuthenticated = event.request.headers.get('authorization');
    event.respondWith(
      fetch(event.request).then((response) => {
        if (
          response.ok &&
          event.request.method === 'GET' &&
          !isAuthenticated
        ) {
          const clone = response.clone();
          caches.open(API_CACHE).then((cache) => cache.put(event.request, clone));
        }
        return response;
      }).catch(() => caches.match(event.request).then((cached) => cached || new Response(JSON.stringify({ error: 'offline' }), { status: 503, headers: { 'Content-Type': 'application/json' } })))
    );
    return;
  }

  // Everything else: cache-first for shell, then network, fallback to index.html (SPA)
  event.respondWith(
    caches.match(event.request).then((cached) => {
      if (cached) return cached;
      return fetch(event.request).catch(() => caches.match('/index.html'));
    })
  );
});
