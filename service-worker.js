const CACHE_NAME = 'aura-pomodoro-v1';
const APP_SHELL = [
    './',
    './index.html',
    './style.css',
    './script.js',
    './bg.png',
    './manifest.webmanifest',
    './icons/aura-icon.svg',
    './icons/aura-icon-192.png',
    './icons/aura-icon-512.png'
];

self.addEventListener('install', event => {
    event.waitUntil(
        caches.open(CACHE_NAME)
            .then(cache => cache.addAll(APP_SHELL))
            .then(() => self.skipWaiting())
    );
});

self.addEventListener('activate', event => {
    event.waitUntil(
        caches.keys()
            .then(keys => Promise.all(
                keys
                    .filter(key => key !== CACHE_NAME)
                    .map(key => caches.delete(key))
            ))
            .then(() => self.clients.claim())
    );
});

self.addEventListener('fetch', event => {
    if (event.request.method !== 'GET') return;

    const requestUrl = new URL(event.request.url);
    if (requestUrl.origin !== self.location.origin) return;

    event.respondWith(
        caches.match(event.request).then(cached => {
            if (cached) return cached;

            return fetch(event.request)
                .then(response => {
                    const responseCopy = response.clone();
                    caches.open(CACHE_NAME).then(cache => cache.put(event.request, responseCopy));
                    return response;
                })
                .catch(() => {
                    if (event.request.mode === 'navigate') {
                        return caches.match('./index.html');
                    }
                    return caches.match('./index.html');
                });
        })
    );
});
