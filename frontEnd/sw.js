const CACHE_NAME = "yourlife-frontend-v3";
const APP_ROOT = self.location.pathname.startsWith("/frontEnd/")
    ? "/frontEnd/"
    : "/";

const STATIC_ASSETS = [
    "index.html",
    "manifest.webmanifest",
    "pages/add.html",
    "pages/income.html",
    "pages/logout.html",
    "pages/logout.updated.html",
    "pages/register.html",
    "pages/rincian.html",
    "pages/yourchat.html",
    "pages/yourrCost.html",
    "Assets/styleCSS/add.css",
    "Assets/styleCSS/addTR.css",
    "Assets/styleCSS/income.css",
    "Assets/styleCSS/index.css",
    "Assets/styleCSS/logout.css",
    "Assets/styleCSS/register.css",
    "Assets/styleCSS/rincian.css",
    "Assets/styleCSS/theme.css",
    "Assets/styleCSS/transactionForm.css",
    "Assets/styleCSS/yourChat.css",
    "Assets/styleCSS/yourrcost.css",
    "Assets/function/API.js",
    "Assets/function/addTR.js",
    "Assets/function/apiConfig.js",
    "Assets/function/config.js",
    "Assets/function/income.js",
    "Assets/function/index.js",
    "Assets/function/logout.js",
    "Assets/function/register.js",
    "Assets/function/rincian.js",
    "Assets/function/routing.js",
    "Assets/function/sisa.js",
    "Assets/function/yourchatLogic.js",
    "Assets/function/yourcostLogic.js",
    "Assets/function/yourcostUI.js",
    "Assets/image/icons8-google-48.png",
    "Assets/image/yourCost.jpg",
    "Assets/image/yourchat.jpg",
    "Assets/image/yourlife.jpeg",
    "Assets/image/yourlife.jpg",
    "Assets/image/yourlife512.jpeg"
];

const cacheUrl = path =>
    new URL(`${APP_ROOT}${path}`, self.location.origin).href;

self.addEventListener("install", event => {
    event.waitUntil((async () => {
        const cache = await caches.open(CACHE_NAME);
        await cache.addAll(STATIC_ASSETS.map(cacheUrl));
        await self.skipWaiting();
    })());
});

self.addEventListener("activate", event => {
    event.waitUntil((async () => {
        const cacheNames = await caches.keys();
        await Promise.all(
            cacheNames
                .filter(name =>
                    (name.startsWith("yourlife-static-") ||
                        name.startsWith("yourlife-frontend-")) &&
                    name !== CACHE_NAME
                )
                .map(name => caches.delete(name))
        );
        await self.clients.claim();
    })());
});

self.addEventListener("fetch", event => {
    const { request } = event;
    const url = new URL(request.url);

    if (
        request.method !== "GET" ||
        url.origin !== self.location.origin ||
        url.pathname.startsWith("/api/")
    ) {
        return;
    }

    event.respondWith((async () => {
        try {
            const response = await fetch(request);
            if (response.ok && response.type === "basic") {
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
});
