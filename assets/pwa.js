/* ============================================================
   التطبيق على الموبايل: تثبيت + إشعارات
   ------------------------------------------------------------
   بيسجّل عامل الخدمة (sw.js) اللي بيدي فتح فوري وشغل من غير نت،
   وبيظهر زرار «ثبّت على الشاشة» لما المتصفح يسمح، وبيوجّه
   الإشعارات عبر عامل الخدمة عشان توصل والتاب في الخلفية.
   ============================================================ */

(function () {
  "use strict";

  var B = window.CoreBridge;
  var $ = B && B.$ ? B.$ : function (id) { return document.getElementById(id); };

  var installBtn = $("install-app");
  var installHint = $("install-hint");
  var netStatus = $("net-status");
  var deferred = null;
  var registration = null;

  function isIos() {
    return /iPad|iPhone|iPod/.test(navigator.userAgent);
  }

  function standalone() {
    return (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) || navigator.standalone === true;
  }

  function hint(text) {
    if (installHint) installHint.textContent = text;
  }

  function net(text, kind) {
    if (!netStatus) return;
    netStatus.textContent = text || "";
    netStatus.className = "status" + (kind ? " " + kind : "");
  }

  // ١) عامل الخدمة
  if ("serviceWorker" in navigator) {
    window.addEventListener("load", function () {
      navigator.serviceWorker.register("sw.js", { scope: "./" }).then(function (reg) {
        registration = reg;
        window.CorePWA.registration = reg;
        try { reg.update(); } catch (error) {}
        // لو نسخة جديدة من عامل الخدمة خدت مكان القديمة: نعمل refresh مرة واحدة بس
        // عشان أحدث ملفات (وآخر رقم إصدار) تظهر من غير ما حد يعمل حاجة.
        if (!window.__coreSwReloaded) {
          navigator.serviceWorker.addEventListener("controllerchange", function () {
            if (window.__coreSwReloaded) return;
            window.__coreSwReloaded = true;
            window.location.reload();
          });
        }
        if (standalone()) hint("التطبيق متثبت على الشاشة ✓");
        else if (!installBtn) hint("التطبيق جاهز يتثبت على الشاشة من قائمة المتصفح.");
      }).catch(function (error) {
        hint("العمل من غير نت مش متاح في المتصفح ده (" + (error && error.message ? error.message : "خطأ") + ").");
      });
      navigator.serviceWorker.addEventListener("message", function (event) {
        if (event.data && event.data.type === "reports") window.dispatchEvent(new CustomEvent("core:reports-push", { detail: event.data }));
      });
    });
  } else {
    hint("المتصفح ده مابيدعمش العمل من غير نت.");
  }

  // ٢) زرار التثبيت
  window.addEventListener("beforeinstallprompt", function (event) {
    event.preventDefault();
    deferred = event;
    if (installBtn) {
      installBtn.hidden = false;
      installBtn.disabled = false;
      installBtn.textContent = "ثبّت التطبيق على الشاشة";
    }
    hint("اضغط «ثبّت التطبيق» عشان يبقى أيقونة على شاشتك.");
  });

  window.addEventListener("appinstalled", function () {
    deferred = null;
    if (installBtn) {
      installBtn.textContent = "متثبت ✓";
      installBtn.disabled = true;
    }
    hint("التطبيق اتثبت على الشاشة ✓");
  });

  if (installBtn) {
    installBtn.addEventListener("click", async function () {
      if (deferred) {
        deferred.prompt();
        try {
          var choice = await deferred.userChoice;
          if (choice && choice.outcome === "accepted") hint("التطبيق اتثبت ✓");
        } catch (e) {}
        deferred = null;
        return;
      }
      if (isIos()) hint("آيفون: زرار المشاركة (المربع اللي فوق) → «إضافة إلى الشاشة الرئيسية».");
      else hint("من قائمة المتصفح (النقاط التلاتة) → «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية».");
    });
  }

  if (standalone()) hint("التطبيق مفتوح كتطبيق مستقل ✓");
  else if (isIos()) hint("آيفون: المشاركة → «إضافة إلى الشاشة الرئيسية».");

  // ٣) حالة الاتصال
  function paintNet() {
    if (navigator.onLine) net("متصل", "ok");
    else net("من غير نت — الواجهة شغالة، والبيانات هتتزامن لما يرجع", "bad");
  }
  window.addEventListener("online", paintNet);
  window.addEventListener("offline", paintNet);
  paintNet();

  // ٤) إشعارات عبر عامل الخدمة (بتوصل والتاب في الخلفية على أندرويد)
  async function notify(title, body, tag) {
    var payload = { title: title || "مستر يوسف", body: body || "", tag: tag || "core" };
    try {
      var reg = registration || (navigator.serviceWorker && await navigator.serviceWorker.ready);
      if (reg && reg.showNotification) {
        await reg.showNotification(payload.title, { body: payload.body, tag: payload.tag, icon: "icon-192.png", badge: "icon-192.png", dir: "rtl", lang: "ar" });
        return true;
      }
    } catch (e) {}
    try {
      if (typeof Notification !== "undefined" && Notification.permission === "granted") {
        new Notification(payload.title, { body: payload.body, tag: payload.tag });
        return true;
      }
    } catch (e) {}
    return false;
  }

  window.CorePWA = { notify: notify, registration: null, standalone: standalone, isIos: isIos };
})();
