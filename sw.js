const CACHE_NAME = "finante-familie-shell-v1";
const SUPABASE_CDN_PREFIX = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.119.2/";

const SHELL_ASSETS = [
  "/",
  "/index.html",
  "/app.css?v=mobile-summary-4",
  "/app.js",
  "/manifest.js",
  "/manifest.json",
  "/manifest-member.json",
  "/icon-192.png",
  "/icon-512.png",
  "/apple-touch-icon.png",
  "/favicon-32.png",
  "/modules/backup.js",
  "/modules/config.js",
  "/modules/csv.js",
  "/modules/investments.js",
  "/modules/local-state.js",
  "/modules/member-access.js",
  "/modules/reports.js",
  "/modules/supabase-public-config.js",
  "/modules/supabase.js",
  "/modules/transaction-outbox.js",
  "/modules/utilities.js"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(SHELL_ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

function isCacheableStaticRequest(request, url) {
  if (request.method !== "GET") return false;
  if (url.origin === self.location.origin) {
    return !url.pathname.startsWith("/api/");
  }
  return request.url.startsWith(SUPABASE_CDN_PREFIX);
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (!isCacheableStaticRequest(request, url)) return;

  if (request.mode === "navigate") {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const cachedPage = await cache.match("/index.html") || await cache.match("/");
        const networkPromise = fetch(request)
          .then((response) => {
            if (response && response.ok && url.pathname === "/") {
              cache.put("/index.html", response.clone());
            }
            return response;
          })
          .catch(() => cachedPage);
        return cachedPage || networkPromise;
      })
    );
    return;
  }

  event.respondWith(
    caches.open(CACHE_NAME).then(async (cache) => {
      const cachedResponse = await cache.match(request);
      const networkPromise = fetch(request)
        .then((response) => {
          if (response && (response.ok || response.type === "opaque")) {
            cache.put(request, response.clone());
          }
          return response;
        })
        .catch(() => cachedResponse);
      return cachedResponse || networkPromise;
    })
  );
});
