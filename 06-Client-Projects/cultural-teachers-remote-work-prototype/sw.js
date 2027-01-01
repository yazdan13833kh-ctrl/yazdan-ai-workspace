const CACHE_NAME = "farhangian-remote-demo-v32";
const APP_SHELL = ["./", "./index.html", "./manifest.webmanifest", "./archive.js", "./outputs.js", "./cfu-khorasan-blue.svg", "./circular-cover.jpg", "./farhangian-portal-hero.webp"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)))
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  // Never cache authenticated API responses, health checks, or private user data.
  if (url.pathname.startsWith("/api/") || url.pathname === "/health") return;
  event.respondWith(
    fetch(request).then((response) => {
      if (response && response.ok && APP_SHELL.some((item) => new URL(item, self.location.href).pathname === url.pathname)) {
        const copy = response.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
      }
      return response;
    }).catch(() => caches.match(request).then((cached) => cached || caches.match("./index.html")))
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
    for (const client of clients) if ("focus" in client) return client.focus();
    if (self.clients.openWindow) return self.clients.openWindow("./");
  }));
});
