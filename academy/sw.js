/* ============================================================
   أكاديمية مستر يوسف — عامل الخدمة (v2.4)
   الأوفلاين بيشتغل من أول زيارة: كل ملفات الأكاديمية بتتحفظ
   وقت التثبيت (install)، مش بعد أول استخدام لكل صفحة.
   المحتوى بقى على مرحلتين: content/index.json (فهرس) و content/paths/<id>.json
   (مسار كامل). الاتنين بيتحفظوا هنا عشان الأوفلاين يفضل شغال بالكامل.
   لما تعدّل أي ملف: غيّر CACHE و CONTENT_V في app.js.
   ============================================================ */
var CACHE = "academy-v5.35";
var ASSETS = [
  "./",
  "./index.html",
  "./style.css",
  "./app.js",
  "./checks.js",
  "./cloud.js",
  "./icons.js",
  "./account/index.html",
  "./account/style.css",
  "./account/app.js",
  "./account/adapter.js",
  "./account/backend.js",
  "./logo.svg",
  "./logo.png",
  "./assets/cover.jpg",
  "./assets/certs/cert-a4-1.jpg",
  "./assets/icons/icon-192.png",
  "./assets/icons/icon-512.png",
  "./assets/logos/js.svg",
  "./assets/logos/py.svg",
  "./assets/logos/web.svg",
  "./assets/logos/ai.svg",
  "./assets/logos/data.svg",
  "./assets/logos/mob.svg",
  "./assets/logos/db.svg",
  "./assets/logos/sec.svg",
  "./assets/logos/agt.svg",
  "./assets/logos/prj.svg",
  "./vendor/html2canvas.min.js",
  "./vendor/jspdf.umd.min.js",
  "./content-a.js",
  "./content-b.js",
  "./content-c.js",
  "./content-d.js",
  "./content-e.js",
  "./exams.json",
  "./privacy.html",
  "./content/index.json",
  "./content/ui.json",
  "./content/v2.json",
  "./content/challenges.json",
  "./content/paths/js.json",
  "./content/paths/py.json",
  "./content/paths/web.json",
  "./content/paths/ai.json",
  "./content/paths/data.json",
  "./content/paths/mob.json",
  "./content/paths/db.json",
  "./content/paths/sec.json",
  "./content/paths/agt.json",
  "./content/paths/prj.json",
  "./manifest.webmanifest",
  "./icon.svg"
];

self.addEventListener("install", function (event) {
  event.waitUntil(
    caches.open(CACHE).then(function (cache) {
      /* addAll بيفشل كله لو ملف واحد رجع 404 — بنسجّل كل ملف لوحده */
      return Promise.all(ASSETS.map(function (url) {
        return cache.add(new Request(url, { cache: "reload" })).catch(function () {});
      }));
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (k) {
        return k === CACHE ? null : caches.delete(k);
      }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener("fetch", function (event) {
  var req = event.request;
  if (req.method !== "GET") return;
  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.slice(-6) === "/sw.js") return;

  /* /academy/v2/ صفحة واحدة مش محتاجة أوفلاين — الكاش هنا بيكسر كل تحديث،
     فبنسيبها للشبكة على طول ومن غير أي تدخّل من الـSW. */
  if (url.pathname.indexOf("/academy/v2/") > -1) return;

  /* الصفحة نفسها: الشبكة الأول (عشان التحديثات)، والكاش لو مفيش نت */
  if (req.mode === "navigate" || req.destination === "document") {
    event.respondWith(
      fetch(req).then(function (res) {
        var copy = res.clone();
        caches.open(CACHE).then(function (c) { c.put("./index.html", copy); });
        return res;
      }).catch(function () {
        return caches.match("./index.html", { ignoreSearch: true }).then(function (hit) {
          return hit || caches.match("./", { ignoreSearch: true });
        });
      })
    );
    return;
  }

  /* الملفات: الكاش بنفس الرابط الأول، وبعده الشبكة (عشان ?v= الجديد
     يوصل للمستخدم فورًا بعد أي نشر)، وبعدها أي نسخة محفوظة كخط أخير */
  event.respondWith(
    caches.match(req).then(function (exact) {
      if (exact) return exact;
      return fetch(req).then(function (res) {
        if (res && res.ok) {
          var copy = res.clone();
          caches.open(CACHE).then(function (c) { c.put(req, copy); });
        }
        return res;
      }).catch(function () {
        return caches.match(req, { ignoreSearch: true }).then(function (hit) {
          return hit || caches.match("./index.html", { ignoreSearch: true });
        });
      });
    })
  );
});
