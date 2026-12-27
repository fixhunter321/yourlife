const CACHE_NAME = "yourlife-static-v2";
const STATIC_ASSETS = [
    "/frontEnd/index.html",
    "/frontEnd/Assets/styleCSS/index.css",
    "/frontEnd/Assets/function/index.js",
    "/frontEnd/Assets/image/yourlife.jpg",
    "/manifest.webmanifest"
];

self.addEventListener("install", event => {
    event.waitUntil(
        caches.open(CACHE_NAME).then(cache => cache.addAll(STATIC_ASSETS))
    );
    self.skipWaiting();
});

self.addEventListener("activate", event => {
    event.waitUntil(
        caches.keys().then(keys =>
            Promise.all(
                keys
                    .filter(key => key !== CACHE_NAME)
                    .map(key => caches.delete(key))
            )
        )
    );
    self.clients.claim();
});

self.addEventListener("fetch", event => {
    const { request } = event;
    const url = new URL(request.url);

    // Jangan cache request non-GET atau API/Auth Supabase / backend
    if (
        request.method !== "GET" ||
        url.hostname.includes("supabase.co") ||
        url.pathname.startsWith("/api/")
    ) {
        return;
    }

    if (request.destination === "script" && url.origin === self.location.origin) {
        event.respondWith((async () => {
            try {
                const response = await fetch(request);
                if (response.ok) {
                    const cache = await caches.open(CACHE_NAME);
                    await cache.put(request, response.clone());
                }
                return response;
            } catch (error) {
                const cached = await caches.match(request);
                if (cached) return cached;
                throw error;
            }
        })());
        return;
    }

    // Navigasi HTML: network-first dengan fallback cache
    if (request.mode === "navigate") {
        event.respondWith(
            fetch(request).catch(() => caches.match("/frontEnd/index.html"))
        );
        return;
    }

    // Aset statis same-origin: cache-first
    if (url.origin === self.location.origin) {
        event.respondWith(
            caches.match(request).then(cached => {
                if (cached) return cached;
                return fetch(request).then(response => {
                    if (response.ok) {
                        const copy = response.clone();
                        caches.open(CACHE_NAME).then(cache => cache.put(request, copy));
                    }
                    return response;
                });
            })
        );
    }
});