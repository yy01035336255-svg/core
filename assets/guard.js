/* ============================================================
   مستر يوسف — شبكة أمان: مفيش فشل في صمت
   ------------------------------------------------------------
   أي خطأ في أي سكربت، أو أي وعد بيرفض من غير ما حد يمسكه،
   بيظهر في شريط واضح فوق الصفحة برسالة مفهومة — بدل ما يضيع
   في الكونسول والمستخدم يفضل مستني.
   ============================================================ */
(function () {
  "use strict";

  var LOG_KEY = "core.errors.v1";

  function remember(message) {
    try {
      var list = JSON.parse(localStorage.getItem(LOG_KEY) || "[]");
      list.unshift({ at: new Date().toISOString(), message: String(message || "").slice(0, 300) });
      localStorage.setItem(LOG_KEY, JSON.stringify(list.slice(0, 20)));
    } catch (e) {}
  }

  function friendly(message) {
    var text = String(message || "");
    if (/quota|QuotaExceeded/i.test(text)) return "التخزين في المتصفح امتلأ — نزّل نسخة احتياطية وامسح القديم.";
    if (/Failed to fetch|NetworkError|network/i.test(text)) return "النت قطع — العملية محتاجة إنترنت. البيانات المحلية زي ما هي.";
    if (/no-key|مفتاح/i.test(text)) return "العملية دي محتاجة مفتاح موديل — حطّه من الإعدادات.";
    if (!text) return "حصل خطأ غير متوقع.";
    return text.slice(0, 160);
  }

  function banner(message) {
    var text = friendly(message);
    remember(text);
    var old = document.getElementById("guard-banner");
    if (old) old.remove();
    var bar = document.createElement("div");
    bar.id = "guard-banner";
    bar.style.cssText = "position:fixed;top:0;right:0;left:0;z-index:200;background:#7f1d1d;color:#fff;padding:10px 14px;font-size:.85rem;display:flex;gap:10px;align-items:center;justify-content:space-between";
    var msg = document.createElement("span");
    msg.textContent = ""+ text;
    var close = document.createElement("button");
    close.type = "button";
    close.textContent = "";
    close.style.cssText = "background:transparent;border:1px solid #fff;color:#fff;border-radius:8px;padding:2px 8px;cursor:pointer";
    close.addEventListener("click", function () { bar.remove(); });
    bar.appendChild(msg);
    bar.appendChild(close);
    document.body.appendChild(bar);
    return bar;
  }

  function recent() {
    try { return JSON.parse(localStorage.getItem(LOG_KEY) || "[]"); } catch (e) { return []; }
  }

  window.addEventListener("error", function (event) {
    // أخطاء تحميل الصور/الملفات الخارجية مش بتهم المستخدم
    if (event && event.target && event.target !== window && event.target.tagName) return;
    banner((event && event.message) || "خطأ في الصفحة");
  });

  window.addEventListener("unhandledrejection", function (event) {
    var reason = event && event.reason;
    var message = reason && (reason.message || reason.toString ? reason.message || String(reason) : "");
    banner(message || "عملية فشلت من غير رسالة");
  });

  window.CoreGuard = { banner: banner, recent: recent, friendly: friendly };
})();
