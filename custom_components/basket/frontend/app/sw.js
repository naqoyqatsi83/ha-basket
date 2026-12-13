// Basket shop app service worker: keeps the app's files on the phone so the
// app opens without a connection. Served by the integration with the version
// filled in; a new version installs a new cache and drops the old one.
// Home Assistant's API (/api, /auth) is never cached: the lists themselves
// are kept by the app.

const VERSION = "__VERSION__";
const CACHE = `basket-app-${VERSION}`;
const FILES = [
  "./",
  `./manifest.webmanifest?v=${VERSION}`,
  `../basket_files/app/basket-app.js?v=${VERSION}`,
  `../basket_files/basket-ui.js?v=${VERSION}`,
  `../basket_files/basket-i18n.js?v=${VERSION}`,
  `../basket_files/basket-qr.js?v=${VERSION}`,
  `../basket_files/app/icon-192.png?v=${VERSION}`,
  `../basket_files/app/icon-512.png?v=${VERSION}`,
  // the texts, as in basket-i18n.js
  ...["en", "cs", "de", "es", "fr", "it", "nl", "pl", "pt", "sk", "uk", "zh-Hans"]
    .map((lang) => `../basket_files/translations/${lang}.json?v=${VERSION}`),
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("basket-app-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== location.origin) return;
  if (req.mode === "navigate") {
    // The app page from the cache (fast, also offline); the login callback carries ?code=..., same page.
    const app = new URL("./", location.href).href;
    if (url.href.startsWith(app)) {
      event.respondWith(caches.match("./", { cacheName: CACHE }).then((hit) => hit || fetch(req)));
    }
    return;
  }
  if (/\/(api|auth)\//.test(url.pathname)) return;
  event.respondWith(caches.match(req, { cacheName: CACHE }).then((hit) => hit || fetch(req)));
});
