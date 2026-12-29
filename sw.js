/* ============================================================
   مستر يوسف — عامل الخدمة (Service Worker)
   ------------------------------------------------------------
   بيدي: فتح فوري، شغل من غير نت (الواجهة)، وإشعارات من المتصفح
   حتى لو التاب في الخلفية على أندرويد.
   الكاش بيتحدث لوحده مع كل إصدار، ومفيش أي بيانات حساب بتتخزن هنا.
   ============================================================ */

/* اسم الكاش من رقم البناء نفسه، مش اسم ثابت — عشان كل نشر يسيب كاش نضيف
   والقديم يتمسح في activate. لو version.json مش متاح، بنرجع لاسم افتراضي. */
var CACHE_PREFIX = "core-";
var CACHE = CACHE_PREFIX + "boot";
var SHELL = ["./", "index.html", "downloads/", "manifest.webmanifest", "assets/styles.min.css", "assets/logo.svg", "assets/bundle.min.js"];

self.addEventListener("install", function (event) {
  event.waitUntil(
    fetch("./version.json", { cache: "no-store" })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) {
        var v = String((j && j.version) || "").replace(/[^0-9A-Za-z._-]/g, "");
        if (v) CACHE = CACHE_PREFIX + v;
      })
      .catch(function () {})
      .then(function () { return caches.open(CACHE); })
      .then(function (cache) {
      return Promise.all(SHELL.map(function (url) {
        return cache.add(new Request(url, { cache: "reload" })).catch(function () {});
      }));
    }).then(function () { return self.skipWaiting(); })
  );
});

// التطبيق بيطلب من العامل الجديد ياخد المكان على طول
self.addEventListener("message", function (event) {
  if (event.data && event.data.type === "skip-waiting") self.skipWaiting();
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (key) { return key !== CACHE && key.indexOf(CACHE_PREFIX) === 0; }).map(function (key) { return caches.delete(key); }));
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

  // صفحات: الشبكة الأول، ولو مفيش نت نرجّع نفس الصفحة المحفوظة (مش الصفحة الرئيسية)
  if (request.mode === "navigate") {
    event.respondWith(
      // no-store: الصفحة تيجي من الشبكة دايمًا لو فيه نت، عشان أي إصدار جديد يظهر فورًا
      fetch(new Request(request, { cache: "no-store" })).then(function (response) {
        var copy = response.clone();
        caches.open(CACHE).then(function (cache) {
          cache.put(request, copy);            // الصفحة بنفس عنوانها
          return cache.put("index.html", response.clone()); // ونسخة احتياطية للرئيسية
        });
        return response;
      }).catch(function () {
        return caches.match(request).then(function (hit) {
          return hit || caches.match("index.html") || caches.match("./");
        });
      })
    );
    return;
  }

  // ملفات: الشبكة الأول (عشان أي إصدار جديد يظهر على طول)، والكاش لو مفيش نت
  event.respondWith(
    fetch(url.pathname.indexOf("/shared/") > -1 ? new Request(request, { cache: "no-store" }) : request).then(function (response) {
      if (response && response.ok) {
        var copy = response.clone();
        caches.open(CACHE).then(function (cache) { cache.put(request, copy); });
      }
      return response;
    }).catch(function () {
      return caches.match(request).then(function (cached) {
        return cached || Response.error();
      });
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
