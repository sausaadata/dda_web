// DDA HQ web app — service worker.
// Pages: network first, the saved copy when offline. Site files (CSS, JS, fonts, icons): cache first.
// Images: cached as they are viewed, up to a limit, so visited posts keep their pictures offline.
const VERSION = "v46";
const CORE = `dda-core-${VERSION}`;
const PAGES = `dda-pages-${VERSION}`;
const IMAGES = `dda-images-${VERSION}`;
const IMAGE_LIMIT = 300;

const CORE_FILES = [
  "/",
  "/posts/",
  "/offline/",
  "/tools/",
  "/tools/apps/dome-layout/",
  "/assets/css/style.css",
  "/assets/css/fonts.css",
  "/assets/js/app.js",
  "/assets/js/records.js",
  "/assets/js/shop.js",
  "/assets/js/booking.js",
  "/assets/fonts/ibm-plex-mono-latin-400-normal.woff2",
  "/assets/fonts/ibm-plex-mono-latin-700-normal.woff2",
  "/assets/icons/icon-192.png",
  "/manifest.webmanifest",
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CORE).then((c) => c.addAll(CORE_FILES)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  const keep = [CORE, PAGES, IMAGES];
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => !keep.includes(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

async function trim(cacheName, max) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - max; i++) await cache.delete(keys[i]);
}

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.pathname.startsWith("/records/app/")) return; // music: straight from the network

  // Pages: try the network, keep a copy, fall back to the copy or the offline page.
  if (req.mode === "navigate") {
    e.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(PAGES).then((c) => c.put(req, copy));
          return res;
        })
        .catch(async () => (await caches.match(req)) || (await caches.match("/offline/")))
    );
    return;
  }

  // Images (our own and the photos still served by Pika's image server).
  if (req.destination === "image") {
    e.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok || res.type === "opaque") {
              const copy = res.clone();
              caches.open(IMAGES).then((c) => c.put(req, copy)).then(() => trim(IMAGES, IMAGE_LIMIT));
            }
            return res;
          })
      )
    );
    return;
  }

  // Our own CSS, JS and fonts: cache first.
  if (url.origin === self.location.origin && url.pathname.startsWith("/assets/")) {
    e.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            const copy = res.clone();
            caches.open(CORE).then((c) => c.put(req, copy));
            return res;
          })
      )
    );
  }
});
