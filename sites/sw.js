/* شل المواقع المنشورة — يخلي صفحة الموقع تفتح من غير نت بعد أول زيارة.
   ملف واحد بيخدم كل الصفحات اللي تحت /core/sites/.

   التحديث ٣١/١٢/٢٠٢٦ — النسخة بتنضّف نفسها:
   - الصفحات بقت «الشبكة الأول» مش الكاش الأول. أي صفحة اتشالت من الموقع
     بترجع 404 من السيرفر، والنسخة القديمة بتتمسح من الكاش في نفس اللحظة
     بدل ما تفضل تتعرض للأبد من الكاش.
   - اسم الكاش بقى فيه رقم نسخة، وكل كاش قديم بيتمسح في activate.
   - من غير نت: بيفضل يرجّع النسخة المحفوظة زي الأول (شغل أوفلاين زي ما هو). */

const VERSION = "v2";
const CACHE = "sites-shell-" + VERSION;
const LEGACY_PREFIX = "sites-shell-";

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys
      .filter((key) => key.indexOf(LEGACY_PREFIX) === 0 && key !== CACHE)
      .map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  if (new URL(request.url).origin !== self.location.origin) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const response = await fetch(request, { cache: "no-store" });
      if (response && response.ok) {
        cache.put(request, response.clone());
      } else if (response && (response.status === 404 || response.status === 410)) {
        // الصفحة اتشالت من الموقع — بنمسح نسختها القديمة من الكاش
        await cache.delete(request, { ignoreSearch: true });
      }
      return response;
    } catch (error) {
      // مفيش نت: النسخة المحفوظة، ولو مفيش، رسالة واضحة
      const fallback = await cache.match(request, { ignoreSearch: true });
      if (fallback) return fallback;
      return new Response("<!doctype html><meta charset='utf-8'><p style='font-family:sans-serif;text-align:center;padding:40px'>الصفحة مش متاحة من غير نت — افتحها أول مرة بالنت.</p>", {
        status: 200,
        headers: { "Content-Type": "text/html; charset=utf-8" }
      });
    }
  })());
});
