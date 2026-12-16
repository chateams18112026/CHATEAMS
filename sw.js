const CACHE_NAME = 'chateams-shell-v1.2.0-rt';
const CUSTOM_ART_CACHE = 'chateams-art-v1';
const APP_SHELL = [
  './',
  './index.html',
  './manifest.json',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './vendor/tailwind.min.css',
  './vendor/lucide.min.js',
  './vendor/purify.min.js',
  './vendor/firebase-app-compat.js',
  './vendor/firebase-auth-compat.js',
  './vendor/firebase-firestore-compat.js',
  './vendor/firebase-storage-compat.js',
  './assets/custom_art/welcome/welcome_chat.webp',
  './assets/custom_art/welcome/welcome_team.webp',
  './assets/custom_art/welcome/welcome_chill.webp',
  './assets/custom_art/welcome/friends_group.webp',
  './assets/custom_art/welcome/community_hero.webp',
  './assets/custom_art/welcome/empty_chats.webp',
  './assets/custom_art/welcome/calls.webp',
  './assets/custom_art/welcome/notes.webp',
  './assets/custom_art/welcome/tasks_done.webp',
  './assets/custom_art/welcome/uploading.webp',
  './assets/custom_art/welcome/offline.webp'
];

const LAZY_ART_PATTERN = /\/assets\/custom_art\/(stickers_[^/]+|avatars|wallpapers)\//;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.allSettled(APP_SHELL.map((url) => cache.add(url)))
    ).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  const keep = new Set([CACHE_NAME, CUSTOM_ART_CACHE]);
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => !keep.has(k)).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  let url;
  try { url = new URL(event.request.url); } catch (err) { return; }
  if (url.origin !== self.location.origin) return;

  // Lazy cache-first for custom art stickers, avatars, and wallpapers (cached on demand, not in APP_SHELL)
  if (LAZY_ART_PATTERN.test(url.pathname)) {
    event.respondWith(
      caches.open(CUSTOM_ART_CACHE).then((artCache) =>
        artCache.match(event.request).then((cached) =>
          cached || fetch(event.request).then((resp) => {
            if (resp && resp.ok) {
              artCache.put(event.request, resp.clone());
            }
            return resp;
          })
        )
      )
    );
    return;
  }

  // Cache-first for pinned vendor bundles, icons, and welcome assets
  if (url.pathname.includes('/vendor/') || url.pathname.includes('/icons/') || url.pathname.includes('/assets/')) {
    event.respondWith(
      caches.match(event.request).then((cached) =>
        cached || fetch(event.request).then((resp) => {
          if (resp && resp.ok) {
            const clone = resp.clone();
            caches.open(CACHE_NAME).then((c) => c.put(event.request, clone));
          }
          return resp;
        })
      )
    );
    return;
  }

  // Network-first with offline cache fallback for HTML & manifest
  event.respondWith(
    fetch(event.request)
      .then((resp) => {
        if (resp && resp.ok) {
          const clone = resp.clone();
          caches.open(CACHE_NAME).then((c) => c.put(event.request, clone));
        }
        return resp;
      })
      .catch(() => caches.match(event.request).then((c) => c || caches.match('./index.html')))
  );
});

self.addEventListener('push', (event) => {
  let data = { title: 'CHATEAMS', body: 'New notification' };
  try { if (event.data) data = Object.assign(data, event.data.json()); } catch (e) {}
  event.waitUntil(
    self.registration.showNotification(data.title, {
      body: data.body,
      icon: './icons/icon-192.png',
      badge: './icons/icon-192.png',
      vibrate: [140, 60, 140],
      tag: data.tag || 'chateams-push',
      renotify: true
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      if (list.length > 0) return list[0].focus();
      return self.clients.openWindow('./index.html');
    })
  );
});
