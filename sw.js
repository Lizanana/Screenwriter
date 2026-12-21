/* Offline cache. Opens instantly from the saved copy, then quietly fetches updates in the background.
   Bump VERSION when you deploy a change. New files take effect the second time you open the app. */
var VERSION = 'screenwriter-v4';
var ASSETS = ['./', 'index.html', 'style.css', 'fountain.js', 'app.js', 'extras.js', 'extras.css', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png'];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(VERSION).then(function (c) { return c.addAll(ASSETS); }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== VERSION; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

// Stale-while-revalidate: answer from the cache at once, refresh the cache from the network behind the scenes.
self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(VERSION).then(function (cache) {
    return cache.match(e.request, { ignoreSearch: true }).then(function (cached) {
      var net = fetch(e.request).then(function (res) {
        if (res && res.ok) cache.put(e.request, res.clone());
        return res;
      }).catch(function () { return cached || cache.match('index.html'); });
      return cached || net;
    });
  }));
});
