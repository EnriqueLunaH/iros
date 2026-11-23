const CACHE = "iros-personal-preview-v1";
const FILES = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./app.js",
  "./assets/preview.css",
  "./assets/favicon.svg",
  "./assets/icon-192.png",
  "./assets/icon-512.png",
  "./assets/bricolage-400.ttf",
  "./assets/bricolage-600.ttf",
  "./assets/bricolage-800.ttf",
  "./assets/plex-mono-500.ttf",
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)))),
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  event.respondWith(caches.match(event.request).then((cached) => cached || fetch(event.request)));
});
