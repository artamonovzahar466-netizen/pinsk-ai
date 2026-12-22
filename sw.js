"use strict";

const CACHE_NAME = "pinsk-shell-v2";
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

  // Always prefer the latest server version. Cache is only an offline fallback.
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    try {
      const response = await fetch(request, { cache: "no-store" });
      if (response && response.ok) {
        const copy = response.clone();
        event.waitUntil(cache.put(request, copy));
      }
      return response;
    } catch {
      const cached = await cache.match(request, { ignoreSearch: true });
      return cached || new Response("Pinsk is temporarily unavailable. Please reconnect.", {
        status: 503,
        headers: { "Content-Type": "text/plain; charset=utf-8" }
      });
    }
  })());
});
