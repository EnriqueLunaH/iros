const home = new URL(self.registration.scope);
const businessPath = new URL('business', home).pathname;
const fallback = {{ fallback | tojson }};
const language = {{ language | tojson }};

self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.mode !== 'navigate' || request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== home.origin || (url.pathname !== home.pathname && url.pathname !== businessPath
    && !url.pathname.startsWith(businessPath + '/'))) return;

  event.respondWith(fetch(request).catch(() => new Response(fallback, {
    status: 503,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Language': language,
      'Cache-Control': 'no-store',
    },
  })));
});
