/* عامل الخدمة — بيخلي الموقع يفتح من الشاشة الرئيسية ويفتح أوفلاين */
var CACHE = "core-site-v1";
self.addEventListener("install", function () { self.skipWaiting(); });
self.addEventListener("activate", function (event) { event.waitUntil(self.clients.claim()); });
self.addEventListener("fetch", function (event) {
  var url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.origin !== location.origin) return;
  event.respondWith(
    fetch(event.request).then(function (res) {
      var copy = res.clone();
      caches.open(CACHE).then(function (cache) { cache.put(event.request, copy); }).catch(function () {});
      return res;
    }).catch(function () { return caches.match(event.request); })
  );
});
