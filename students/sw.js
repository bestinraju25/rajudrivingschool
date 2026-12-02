/* Raju Driving School app service worker (student + instructor apps).
   Network first, so the app is always up to date; a cached copy of the app
   screens is only used when the phone is offline. Live data is never cached. */
const CACHE = 'rds-app-v1';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(
  caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())
));
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return; // Supabase/CDN go straight to network
  e.respondWith(
    fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req).then((hit) => hit || new Response('You are offline. Please reconnect and try again.', { status: 503, headers: { 'content-type': 'text/plain' } })))
  );
});
