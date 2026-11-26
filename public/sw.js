/* meSnooker PWA cache: public pages and static assets only. */
const CACHE = "mesnooker-cache-v2";
const PUBLIC_PAGES = new Set([
  "/", "/match", "/setup", "/settlement", "/history", "/stats", "/player", "/settings", "/about",
]);
const STATIC = [
  "/manifest.webmanifest",
  "/favicon.ico",
  "/icon.svg",
  "/apple-touch-icon.png",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/snooker-table.webp",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(STATIC)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys
      .filter((key) => key !== CACHE && /^(mesnooker-cache-|smoke-cache-)/.test(key))
      .map((key) => caches.delete(key))
    )).then(() => self.clients.claim())
  );
});

async function cacheableFetch(cache, request) {
  const response = await fetch(request);
  const policy = response.headers.get("Cache-Control") || "";
  if (response.ok && !response.redirected && !/\b(private|no-store)\b/i.test(policy)) {
    await cache.put(request, response.clone()).catch(() => {});
  }
  return response;
}

async function publicDocument(request) {
  const cache = await caches.open(CACHE);
  try {
    return await cacheableFetch(cache, request);
  } catch {
    return await cache.match(request) || await cache.match("/") || new Response(
      "<!doctype html><meta charset=utf-8><meta name=viewport content='width=device-width,initial-scale=1'><title>meSnooker offline</title><p>ออฟไลน์ · Open meSnooker online once to use it offline.</p>",
      { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } }
    );
  }
}

async function staticAsset(request) {
  const cache = await caches.open(CACHE);
  return await cache.match(request) || cacheableFetch(cache, request);
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET" || request.cache === "no-store") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate" && PUBLIC_PAGES.has(url.pathname)) {
    event.respondWith(publicDocument(request));
    return;
  }

  if (
    url.pathname.startsWith("/_next/static/") ||
    url.pathname.startsWith("/assets/") ||
    STATIC.includes(url.pathname)
  ) {
    event.respondWith(staticAsset(request));
  }
});
