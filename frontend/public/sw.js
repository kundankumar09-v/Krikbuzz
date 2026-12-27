const CACHE_NAME = 'krikbuzz-v3';
const API_CACHE = 'krikbuzz-api-v2';
const USER_API_CACHE_PREFIX = 'krikbuzz-api-user-';

async function apiCacheName(request) {
  const authorization = request.headers.get('authorization');
  if (!authorization) return API_CACHE;
  if (!self.crypto?.subtle) return null;

  const bytes = new TextEncoder().encode(authorization);
  const digest = await self.crypto.subtle.digest('SHA-256', bytes);
  const hash = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${USER_API_CACHE_PREFIX}${hash}`;
}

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
          .filter((key) => key !== CACHE_NAME
            && key !== API_CACHE
            && !key.startsWith(USER_API_CACHE_PREFIX))
          .map((key) => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('message', (event) => {
  if (event.data?.type !== 'CLEAR_USER_API_CACHES') return;
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(
      keys
        .filter((key) => key.startsWith(USER_API_CACHE_PREFIX))
        .map((key) => caches.delete(key))
    ))
  );
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);

  // API requests: network-first, with private, per-token offline caches.
  if (url.pathname.startsWith('/api/')) {
    event.respondWith(
      fetch(event.request).then((response) => {
        if (response.ok && event.request.method === 'GET') {
          return apiCacheName(event.request).then((cacheName) => {
            if (cacheName) {
              return caches.open(cacheName).then((cache) => {
                return cache.put(event.request, response.clone()).then(() => response);
              });
            }
            return response;
          }).catch((err) => {
            console.error('Offline API cache write failed:', err);
            return response;
          });
        }
        return response;
      }).catch(() => apiCacheName(event.request).then((cacheName) => {
        if (!cacheName) return null;
        return caches.open(cacheName).then((cache) => cache.match(event.request));
      }).then((cached) => cached || new Response(JSON.stringify({ error: 'offline' }), { status: 503, headers: { 'Content-Type': 'application/json' } })).catch((err) => {
        console.error('Offline API cache lookup failed:', err);
        return new Response(JSON.stringify({ error: 'offline' }), { status: 503, headers: { 'Content-Type': 'application/json' } });
      }))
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
