/* Urithi offline support. Pages: network first, saved copy when offline. Static files: saved copy first.
   Never touches /api, so nothing about money or claims is ever served from a cache. */
const VERSION = "urithi-v2";
const PAGES = ["/", "/start", "/check", "/privacy", "/terms"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(VERSION).then((c) => Promise.all(PAGES.map((p) => c.add(p).catch(() => undefined)))),
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/labs/")) return;

  if (req.mode === "navigate") {
    // Network first, so families get the latest rules. But on a slow connection, don't make them wait:
    // after 3 seconds, show the copy already on this phone, and let the network answer refresh it.
    event.respondWith(
      (async () => {
        const network = fetch(req).then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(VERSION).then((c) => c.put(req, copy));
          }
          return res;
        });
        event.waitUntil(network.catch(() => undefined));
        const saved = await caches.match(req);
        const timeout = new Promise((resolve) => setTimeout(() => resolve(saved), saved ? 3000 : 15000));
        try {
          const first = await Promise.race([network, timeout]);
          if (first) return first;
          return await network;
        } catch {
          return saved || (await caches.match("/start")) || (await caches.match("/")) || Response.error();
        }
      })(),
    );
    return;
  }

  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/")) {
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok) {
              const copy = res.clone();
              caches.open(VERSION).then((c) => c.put(req, copy));
            }
            return res;
          }),
      ),
    );
  }
});
