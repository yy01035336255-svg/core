/* ============================================================
   إشعارات التليفون (Web Push حقيقي)
   ------------------------------------------------------------
   لما يشغّلها، المتصفح بيعمل اشتراك مع خدمة الإشعارات بتاعته
   (FCM/APNs)، والاشتراك بيتحفظ في حسابك على سوبابيز. بعد كده
   Edge Function على سوبابيز بتبعت الإشعار — والتطبيق مقفول.

   المفتاح العام لـ VAPID هنا (مفتاح عام عادي). المفتاح الخاص
   في أسرار سوبابيز بس، وعمره ما بيظهر في الصفحة ولا في المستودع.
   ============================================================ */

(function () {
  "use strict";

  var B = window.CoreBridge;
  if (!B) return;
  var store = B.store, $ = B.$ , el = B.el;

  var SB_URL = "https://jbmhwoxrvcokvsaerlla.supabase.co";
  var SB_KEY = "sb_publishable_OSzoNao4Kz4uGyq3m-Lx3g_P4VwBqqa";
  var VAPID_PUBLIC = "BG1cjf8l2XG1_WKYD5dxWBmUswz5AE3Tmy5gJOrXeomiM5b0rIyhBrpZBQ3nQ8bXFkvcDLHUol1NNibClpNYkHU";

  var statusEl;

  function session() {
    try {
      var parsed = JSON.parse(store.get("core.sb.session", ""));
      return parsed && parsed.access_token ? parsed : null;
    } catch (e) { return null; }
  }

  function setStatus(text, kind) {
    if (!statusEl) return;
    statusEl.textContent = text || "";
    statusEl.className = "status" + (kind ? " " + kind : "");
  }

  function keyBytes(base64) {
    var padded = String(base64).replace(/-/g, "+").replace(/_/g, "/");
    while (padded.length % 4) padded += "=";
    var raw = atob(padded);
    var out = new Uint8Array(raw.length);
    for (var i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
    return out;
  }

  function b64u(bytes) {
    var binary = "";
    var view = new Uint8Array(bytes);
    for (var i = 0; i < view.length; i++) binary += String.fromCharCode(view[i]);
    return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  function supported() {
    return "serviceWorker" in navigator && "PushManager" in window && typeof Notification !== "undefined";
  }

  async function saveSubscription(sub) {
    var s = session();
    var json = sub.toJSON ? sub.toJSON() : { endpoint: sub.endpoint, keys: { p256dh: b64u(sub.getKey("p256dh")), auth: b64u(sub.getKey("auth")) } };
    /* Firebase الأول — لو فيه دخول بحساب المالك */
    if (window.YC && window.YC.fb && (window.YC_CONFIG || {}).backend === "firebase") {
      try {
        var fbUser = await window.YC.fb.user();
        if (fbUser) {
          await window.YC.fb.setDoc("push_subs", window.YC.fb.hash(json.endpoint), {
            user_id: fbUser.uid,
            email: fbUser.email || "",
            endpoint: json.endpoint,
            p256dh: json.keys.p256dh,
            auth: json.keys.auth,
            user_agent: String(navigator.userAgent || "").slice(0, 200),
            at: new Date().toISOString()
          });
          store.set("core.push.on", new Date().toISOString());
          return;
        }
      } catch (fbError) { /* Firebase مش متاح — نكمل على Supabase */ }
    }
    var url = String(store.get("core.sb.url", "") || SB_URL).replace(/\/+$/, "");
    // من غير دخول: الحفظ عن طريق دالة على السيرفر
    if (!s) {
      var anon = await fetch(url + "/rest/v1/rpc/save_push_sub", {
        method: "POST",
        headers: {
          "apikey": store.get("core.sb.key", "") || SB_KEY,
          "Authorization": "Bearer " + (store.get("core.sb.key", "") || SB_KEY),
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ p_endpoint: json.endpoint, p_p256dh: json.keys.p256dh, p_auth: json.keys.auth, p_agent: String(navigator.userAgent || "").slice(0, 200) })
      });
      var anonData = null;
      try { anonData = await anon.json(); } catch (e) { anonData = null; }
      if (!anon.ok || !anonData || anonData.ok !== true) throw new Error("مش قادر أحفظ الإشعار (HTTP " + anon.status + ").");
      store.set("core.push.on", new Date().toISOString());
      return;
    }
    var response = await fetch(url + "/rest/v1/push_subs?on_conflict=endpoint", {
      method: "POST",
      headers: {
        "apikey": store.get("core.sb.key", "") || SB_KEY,
        "Authorization": "Bearer " + s.access_token,
        "Content-Type": "application/json",
        "Prefer": "resolution=merge-duplicates,return=minimal"
      },
      body: JSON.stringify([{
        user_id: s.user.id,
        endpoint: json.endpoint,
        p256dh: json.keys.p256dh,
        auth: json.keys.auth,
        user_agent: String(navigator.userAgent || "").slice(0, 200)
      }])
    });
    if (!response.ok) throw new Error("الحفظ في حسابك فشل (HTTP " + response.status + ").");
    store.set("core.push.on", new Date().toISOString());
  }

  async function enable() {
    if (!supported()) {
      setStatus("المتصفح ده مابيدعمش إشعارات الخلفية. على آيفون لازم تكون مثبّت التطبيق على الشاشة (iOS 16.4+).", "bad");
      return;
    }
    setStatus("بطلب إذن الإشعارات…");
    var permission = Notification.permission;
    if (permission !== "granted") permission = await Notification.requestPermission();
    if (permission !== "granted") {
      setStatus("المتصفح رفض الإشعارات. تقدر تفتحها من إعدادات الموقع في المتصفح.", "bad");
      return;
    }
    try {
      var registration = await navigator.serviceWorker.ready;
      var existing = await registration.pushManager.getSubscription();
      var sub = existing || await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: keyBytes(VAPID_PUBLIC)
      });
      await saveSubscription(sub);
      setStatus("إشعارات التليفون شغالة ✓ — هتوصلك حتى لو التطبيق مقفول.", "ok");
      var btn = $("push-enable");
      if (btn) { btn.textContent = "الإشعارات شغالة ✓"; btn.disabled = true; }
    } catch (error) {
      setStatus("مش قادر أفعّل الإشعارات: " + (error && error.message ? error.message : "خطأ"), "bad");
    }
  }

  async function disable() {
    try {
      var registration = await navigator.serviceWorker.ready;
      var sub = await registration.pushManager.getSubscription();
      if (sub) {
        var endpoint = sub.endpoint;
        await sub.unsubscribe();
        var s = session();
        if (s) {
          var url = String(store.get("core.sb.url", "") || SB_URL).replace(/\/+$/, "");
          await fetch(url + "/rest/v1/push_subs?endpoint=eq." + encodeURIComponent(endpoint), {
            method: "DELETE",
            headers: { "apikey": store.get("core.sb.key", "") || SB_KEY, "Authorization": "Bearer " + s.access_token }
          });
        }
      }
      store.remove("core.push.on");
      setStatus("اتوقفت. مش هيوصلك إشعار لحد ما تشغّلها تاني.", "ok");
      var btn = $("push-enable");
      if (btn) { btn.textContent = "شغّل إشعارات التليفون"; btn.disabled = false; }
    } catch (error) {
      setStatus("مش قادر أوقفها: " + (error && error.message ? error.message : "خطأ"), "bad");
    }
  }

  function init() {
    statusEl = $("push-status");
    var onBtn = $("push-enable");
    var offBtn = $("push-disable");
    if (!onBtn) return;

    if (store.get("core.push.on", "")) {
      onBtn.textContent = "الإشعارات شغالة ✓";
      onBtn.disabled = true;
      if (statusEl) statusEl.textContent = "مفعّلة — هتوصلك حتى لو التطبيق مقفول.";
    }
    onBtn.addEventListener("click", enable);
    if (offBtn) offBtn.addEventListener("click", disable);
  }

  try { init(); } catch (error) { console.error("push failed", error); }

  window.CorePush = { enable: enable, disable: disable, supported: supported };
})();
