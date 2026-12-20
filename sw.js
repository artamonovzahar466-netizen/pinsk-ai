"use strict";

const CACHE_NAME = "pinsk-shell-v1";
const APP_FILES = [
  "/",
  "/index.html",
  "/chat.html",
  "/style.css",
  "/app.js"
];

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(APP_FILES))
      .catch(error => console.warn("Pinsk cache install:", error))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(key => key.startsWith("pinsk-shell-") && key !== CACHE_NAME).map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  const isAppDocument = request.mode === "navigate" &&
    (url.pathname === "/" || url.pathname === "/index.html" || url.pathname === "/chat.html");

  const isAppAsset = ["/style.css", "/app.js"].includes(url.pathname);
  if (!isAppDocument && !isAppAsset) return;

  if (isAppAsset) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(request);
      const network = fetch(request).then(response => {
        if (response && response.ok) cache.put(request, response.clone());
        return response;
      }).catch(() => null);
      if (cached) {
        event.waitUntil(network.then(() => undefined));
        return cached;
      }
      return (await network) || new Response("Pinsk is temporarily unavailable. Please reconnect.", {
        status: 503,
        headers: { "Content-Type": "text/plain; charset=utf-8" }
      });
    })());
    return;
  }

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(request, { ignoreSearch: true });
    const network = fetch(request).then(response => {
      if (response && response.ok) cache.put(request, response.clone());
      return response;
    }).catch(() => null);

    if (cached) {
      event.waitUntil(network.then(() => undefined));
      return cached;
    }

    return (await network) || new Response("Pinsk is temporarily unavailable. Please reconnect.", {
      status: 503,
      headers: { "Content-Type": "text/plain; charset=utf-8" }
    });
  })());
});
