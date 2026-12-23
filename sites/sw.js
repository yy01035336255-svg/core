/* شل المواقع المنشورة — يخلي صفحة الموقع تفتح من غير نت بعد أول زيارة.
   ملف واحد بيخدم كل الصفحات اللي تحت /core/sites/. */
const CACHE = "sites-shell-v1";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  if (new URL(request.url).origin !== self.location.origin) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(request);
    if (hit) return hit;
    try {
      const response = await fetch(request);
      if (response && response.ok) cache.put(request, response.clone());
      return response;
    } catch (error) {
      const fallback = await cache.match(request, { ignoreSearch: true });
      if (fallback) return fallback;
      return new Response("<!doctype html><meta charset='utf-8'><p style='font-family:sans-serif;text-align:center;padding:40px'>الصفحة مش متاحة من غير نت — افتحها أول مرة بالنت.</p>", {
        status: 200,
        headers: { "Content-Type": "text/html; charset=utf-8" }
      });
    }
  })());
});
