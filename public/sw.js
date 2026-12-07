const CACHE_NAME = "monii-app-v3-brand";
const OFFLINE_URL = "/offline.html";
const STATIC_ASSETS = [
  OFFLINE_URL,
  "/icons/icon-192.png?v=3",
  "/icons/icon-512.png?v=3",
  "/icons/icon-dark-192.png?v=3",
  "/icons/icon-32.png?v=3",
  "/icons/icon-dark-32.png?v=3",
  "/icons/icon-maskable-512.png?v=3",
  "/icons/icon-monochrome-512.png?v=3",
  "/icons/apple-touch-icon.png?v=3",
  "/icons/apple-touch-icon-dark.png?v=3",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(STATIC_ASSETS)),
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((key) => caches.delete(key)),
        ),
      ),
  );
  self.clients.claim();
});

self.addEventListener("message", (event) => {
  if (event.data?.type !== "REFRESH_APP_CACHE") return;
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.map((key) => caches.delete(key))))
      .then(() => caches.open(CACHE_NAME))
      .then((cache) => cache.addAll(STATIC_ASSETS))
      .then(() => event.ports[0]?.postMessage({ refreshed: true })),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  if (request.mode === "navigate") {
    event.respondWith(fetch(request).catch(() => caches.match(OFFLINE_URL)));
    return;
  }

  const url = new URL(request.url);
  // Next.js development bundles can change without changing their URL.
  if (url.origin === self.location.origin &&
      ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) &&
      url.pathname.startsWith("/_next/static/")) {
    event.respondWith(fetch(request, { cache: "no-store" }));
    return;
  }
  const isStaticAsset =
    url.origin === self.location.origin &&
    (url.pathname.startsWith("/_next/static/") ||
      url.pathname.startsWith("/icons/"));

  if (!isStaticAsset) return;

  event.respondWith(
    caches.match(request).then((cached) => {
      const fresh = fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => cached ?? Response.error());
      return cached ?? fresh;
    }),
  );
});
