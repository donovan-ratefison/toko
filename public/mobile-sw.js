// Service worker of the phone page (change mobile-access). Hand-written, no plugin.
// Network first for same-origin GET requests, the cache when the network fails, so the page opens offline
// after one online visit. Never touches /api/ (the relay) or /ca.crt.
/* global self, caches, fetch, URL, Response */
const CACHE = "toko-mobile-v1";

// The built page and the hashed files it loads (/assets/...): the first visit is not controlled yet.
async function precache() {
  const cache = await caches.open(CACHE);
  const page = await fetch("/", { cache: "no-store" });
  if (!page.ok) return;
  const html = await page.clone().text();
  await cache.put("/", page);
  const assets = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((match) => match[1]);
  await cache.addAll(["/mobile.webmanifest", "/mobile-icon-192.png", ...assets]);
}

self.addEventListener("install", (event) => {
  event.waitUntil(precache().then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.filter((name) => name !== CACHE).map((name) => caches.delete(name))))
      .then(() => self.clients.claim()),
  );
});

// ponytail: old hashed assets stay in the cache after an update; prune by the page links if the cache grows.
self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/") || url.pathname === "/ca.crt") return;
  // "/" and every path without a dot is the page (mobile.html): one cache entry.
  const key = url.pathname.split("/").pop().includes(".") ? request : "/";
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      try {
        const response = await fetch(request);
        if (response.ok) await cache.put(key, response.clone());
        return response;
      } catch {
        return (await cache.match(key)) ?? Response.error();
      }
    })(),
  );
});
