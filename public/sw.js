/* Only cache rendered screens and versioned assets, never game API data. */
const PREFIX = "syndicate-nights-bingo-";
const CACHE = PREFIX + "v3.1";
const MAX_ITEMS = 150;
self.addEventListener("install", event => event.waitUntil(self.skipWaiting()));
self.addEventListener("activate", event => event.waitUntil((async () => {
  for (const key of await caches.keys()) {
    if ((key.startsWith(PREFIX) && key !== CACHE) || key.startsWith("workbox-precache")) {
      await caches.delete(key);
    }
  }
  await self.clients.claim();
})()));
async function save(cache, request, response) {
  if (!response.ok || response.redirected) return;
  await cache.put(request, response);
  const keys = await cache.keys();
  for (const key of keys.slice(0, Math.max(0, keys.length - MAX_ITEMS))) await cache.delete(key);
}
self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || request.method !== "GET" ||
    url.pathname.startsWith("/api/") || url.pathname === "/sw.js") return;
  const page = request.mode === "navigate";
  if (!page && !url.pathname.startsWith("/_next/static/") &&
    !url.pathname.startsWith("/bingo-icons-small/") && !url.pathname.startsWith("/icons/")) return;
  event.respondWith((async () => {
    let cache;
    try { cache = await caches.open(CACHE); } catch { return fetch(request); }
    if (!page) {
      const hit = await cache.match(request);
      if (hit) return hit;
    }
    try {
      const response = await fetch(request);
      if (response.ok && !response.redirected) {
        try { await save(cache, request, response.clone()); } catch {}
      }
      return response;
    } catch (err) {
      const fallback = await cache.match(request);
      if (fallback) return fallback;
      if (page) return new Response(
        "<!doctype html><meta name=viewport content='width=device-width, initial-scale=1'><title>Syndicate Nights Bingo offline</title><main><h1>You’re offline</h1><p>Reconnect and reopen the game or card link.</p></main>",
        {status:503,headers:{"Content-Type":"text/html; charset=utf-8"}}
      );
      throw err;
    }
  })());
});
