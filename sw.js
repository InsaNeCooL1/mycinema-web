'use strict';

const CACHE = 'mycinema-web-v5';
const CACHE_PREFIX = 'mycinema-web-';
const SHELL = [
  './',
  './index.html',
  './styles.css',
  './bundle.js',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-192-maskable.png',
  './icons/icon-512-maskable.png',
  './icons/icon-180.png'
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => Promise.all(SHELL.map((u) => c.add(u).catch((err) => {
        console.warn('[sw] precache failed:', u, err && err.message);
      }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys
        .filter((k) => k.startsWith(CACHE_PREFIX) && k !== CACHE)
        .map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function cachePut(req, res) {
  if (!res || !res.ok || res.status === 206 || res.type === 'opaque') return;
  const copy = res.clone();
  caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req).then((res) => {
        /* Кешуємо під фактичним URL навігації, а не під index.html,
           інакше player.html перезаписує офлайн-оболонку застосунку. */
        if (res.ok) e.waitUntil(caches.open(CACHE).then((c) => c.put(req, res.clone())));
        return res;
      }).catch(() => caches.match(req).then((r) => r || caches.match('./index.html')).then((r) => r || Response.error()))
    );
    return;
  }

  const isCode = /\/bundle\.js|\/styles\.css/.test(url.pathname);
  if (isCode) {
    e.respondWith(
      fetch(req).then((res) => {
        if (res && res.ok) e.waitUntil(caches.open(CACHE).then((c) => c.put(req, res.clone())));
        return res;
      }).catch(() => caches.match(req))
    );
    return;
  }

  e.respondWith(
    caches.match(req).then((cached) => {
      const network = fetch(req).then((res) => {
        if (res && res.ok) cachePut(req, res);
        return res;
      }).catch(() => cached);
      return cached || network;
    })
  );
});
