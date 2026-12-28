/* المستشار — عامل الخدمة: بيستقبل الإشعار وهو الموقع مقفول. */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch (error) { data = {}; }
  const title = String(data.title || "المستشار");
  const body = String(data.body || "");
  event.waitUntil(self.registration.showNotification(title, {
    body: body,
    icon: "../icon-192.png",
    badge: "../icon-192.png",
    tag: String(data.tag || "almostashar"),
    data: { url: "./" }
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil((async () => {
    const list = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const client of list) {
      if (String(client.url).indexOf("almostashar") > -1) return client.focus();
    }
    return self.clients.openWindow("./");
  })());
});
