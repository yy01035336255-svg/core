/* ============================================================
   مستر يوسف — عامل الخدمة (Service Worker)
   ------------------------------------------------------------
   بيدي: فتح فوري، شغل من غير نت (الواجهة)، وإشعارات من المتصفح
   حتى لو التاب في الخلفية على أندرويد.
   الكاش بيتحدث لوحده مع كل إصدار، ومفيش أي بيانات حساب بتتخزن هنا.
   ============================================================ */

var CACHE = "youssef-shell-v1";
var SHELL = ["./", "index.html", "manifest.webmanifest", "assets/styles.css", "assets/logo.svg"];

self.addEventListener("install", function (event) {
  event.waitUntil(
    caches.open(CACHE).then(function (cache) {
      return Promise.all(SHELL.map(function (url) {
        return cache.add(new Request(url, { cache: "reload" })).catch(function () {});
      }));
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (key) { return key !== CACHE; }).map(function (key) { return caches.delete(key); }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener("fetch", function (event) {
  var request = event.request;
  if (request.method !== "GET") return;
  var url;
  try { url = new URL(request.url); } catch (e) { return; }
  // بنلمس ملفات الموقع بس — سوبابيز وجيت هاب والموديلات بيفضلوا زي ما هما
  if (url.origin !== self.location.origin) return;

  // صفحات: الشبكة الأول، ولو مفيش نت نرجّع الصفحة المحفوظة
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).then(function (response) {
        var copy = response.clone();
        caches.open(CACHE).then(function (cache) { cache.put("index.html", copy); });
        return response;
      }).catch(function () {
        return caches.match("index.html").then(function (cached) {
          return cached || caches.match("./");
        });
      })
    );
    return;
  }

  // ملفات: من الكاش فوراً مع تحديث في الخلفية
  event.respondWith(
    caches.match(request).then(function (cached) {
      var network = fetch(request).then(function (response) {
        if (response && response.ok) {
          var copy = response.clone();
          caches.open(CACHE).then(function (cache) { cache.put(request, copy); });
        }
        return response;
      }).catch(function () { return cached; });
      return cached || network;
    })
  );
});

// ضغطة على الإشعار: نفتح التطبيق أو نركّز على تاب مفتوح
self.addEventListener("notificationclick", function (event) {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(function (list) {
      for (var i = 0; i < list.length; i++) {
        if ("focus" in list[i]) return list[i].focus();
      }
      if (self.clients.openWindow) return self.clients.openWindow("./?src=notification");
    })
  );
});
