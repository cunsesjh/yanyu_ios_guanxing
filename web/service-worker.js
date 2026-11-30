'use strict';

const BUILD_ID = '__BUILD_ID__';
const CACHE_PREFIX = 'ios-guanxing-pwa-';
const CACHE_NAME = CACHE_PREFIX + BUILD_ID;
const APP_SHELL = [
    './',
    './index.html',
    './home.css',
    './home.js',
    './pwa.js',
    './pwa-theme.css',
    './manifest.webmanifest',
    './assets/iosGuanxing.png',
    './shared/version.js',
    './shared/archive_state.js',
    './shared/save_decrypt.js',
    './shared/har_decode.js',
    './shared/har_decode_worker.js',
    './shared/pako.min.js',
    './shared/sql-wasm.js',
    './shared/sql-wasm-embed.js'
];

self.addEventListener('install', event => {
    event.waitUntil(caches.open(CACHE_NAME).then(cache =>
        cache.addAll(APP_SHELL)
    ));
});

self.addEventListener('activate', event => {
    event.waitUntil(caches.keys().then(keys => Promise.all(
        keys.filter(key => key.startsWith(CACHE_PREFIX)
            && key !== CACHE_NAME).map(key => caches.delete(key))
    )).then(() => self.clients.claim()));
});

self.addEventListener('message', event => {
    if (event.data && event.data.type === 'SKIP_WAITING') {
        self.skipWaiting();
    }
});

self.addEventListener('fetch', event => {
    const request = event.request;
    if (request.method !== 'GET') return;
    const url = new URL(request.url);
    if (url.origin !== self.location.origin
        || !url.pathname.startsWith(new URL('./', self.location.href).pathname)
        || url.pathname.includes('/api/')) return;

    if (request.mode === 'navigate') {
        event.respondWith(fetch(request).then(response => {
            const copy = response.clone();
            caches.open(CACHE_NAME).then(cache => cache.put(request, copy));
            return response;
        }).catch(async () => (await caches.match(request))
            || caches.match('./index.html')));
        return;
    }

    event.respondWith(caches.match(request).then(cached => {
        const network = fetch(request).then(response => {
            if (response.ok) {
                const copy = response.clone();
                caches.open(CACHE_NAME).then(cache => cache.put(request, copy));
            }
            return response;
        });
        return cached || network;
    }));
});
