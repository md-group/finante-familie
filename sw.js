const CACHE_NAME = "finante-familie-shell-v34";

const SHELL_ASSETS = [
  "/",
  "/app.css?v=mobile-summary-10",
  "/app.js",
  "/boot-guard.js",
  "/manifest.js",
  "/manifest.json",
  "/manifest-member.json",
  "/icon-192.png",
  "/icon-512.png",
  "/apple-touch-icon.png",
  "/favicon-32.png",
  "/modules/backup.js",
  "/modules/accounts.js",
  "/modules/auth.js",
  "/modules/config.js",
  "/modules/csv-transfer.js",
  "/modules/csv.js",
  "/modules/data-validation.js",
  "/modules/investments.js",
  "/modules/local-state.js",
  "/modules/member-access.js",
  "/modules/metadata-sync.js",
  "/modules/planning.js",
  "/modules/reports.js",
  "/modules/savings.js",
  "/modules/reminders.js",
  "/modules/supabase-public-config.js",
  "/modules/supabase.js",
  "/modules/transaction-outbox.js",
  "/modules/transactions.js",
  "/modules/transaction-sync.js",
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
  if (url.origin !== self.location.origin) return false;
  return !url.pathname.startsWith("/api/");
}

function updateCache(request, cache, cacheKey) {
  return fetch(request)
    .then(async (response) => {
      if (response && response.ok && !response.redirected) {
        await cache.put(cacheKey, response.clone());
      }
      return response;
    })
    .catch(() => null);
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (!isCacheableStaticRequest(request, url)) return;

  const cacheKey = request.mode === "navigate" ? "/" : request;
  const cachePromise = caches.open(CACHE_NAME);
  const updatePromise = cachePromise.then((cache) => updateCache(request, cache, cacheKey));
  event.waitUntil(updatePromise.then(() => undefined));

  event.respondWith(
    cachePromise.then(async (cache) => {
      const cachedResponse = await cache.match(cacheKey);
      if (cachedResponse) return cachedResponse;
      return (await updatePromise) || Response.error();
    })
  );
});
