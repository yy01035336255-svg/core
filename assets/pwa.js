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

  // ١) عامل الخدمة — وده كمان اللي بيخلّي أي تحديث يوصل لوحده
  function updateLine(show) {
    var line = document.getElementById("update-line");
    if (line) line.hidden = !show;
  }

  function takeOver(worker) {
    try { worker.postMessage({ type: "skip-waiting" }); } catch (error) {}
  }

  function checkForUpdate() {
    if (!registration) return;
    try { registration.update(); } catch (error) {}
    if (registration.waiting && navigator.serviceWorker.controller) {
      // فيه نسخة جديدة مستنية — بنخليها تاخد المكان، والريفريش بيحصل مرة واحدة تحت
      takeOver(registration.waiting);
      updateLine(true);
    }
  }

  // فحص الإصدار من غير ما نعتمد على عامل الخدمة خالص:
  // بنجيب رقم النسخة اللي على السيرفر (no-store) ونقارنه بالرقم اللي شغال قدامنا.
  // لو مختلف: ريفريش واحد. لو فضل مختلف بعد الريفريش: بنعرض سطر التحديث بدل ما نلف في حلقة.
  function versionCheck() {
    var current = (window.APP_VERSION_RUNNING || "").trim();
    if (!current) return;
    fetch("version.json?t=" + Date.now(), { cache: "no-store" })
      .then(function (response) { return response.ok ? response.json() : null; })
      .then(function (data) {
        var remote = data && String(data.version || "").trim();
        if (!remote || remote === current) return;
        var tried = "";
        try { tried = sessionStorage.getItem("core.reloadFor") || ""; } catch (error) {}
        if (tried === remote) {
          updateLine(true);
          return;
        }
        try { sessionStorage.setItem("core.reloadFor", remote); } catch (error) {}
        updateLine(true);
        window.location.reload();
      })
      .catch(function () {});
  }

  window.addEventListener("load", function () { setTimeout(versionCheck, 1200); });
  document.addEventListener("visibilitychange", function () {
    if (!document.hidden) versionCheck();
  });
  setInterval(function () { if (!document.hidden) versionCheck(); }, 5 * 60 * 1000);

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", function () {
      navigator.serviceWorker.register("sw.js", { scope: "./", updateViaCache: "none" }).then(function (reg) {
        registration = reg;
        window.CorePWA.registration = reg;
        try { reg.update(); } catch (error) {}

        reg.addEventListener("updatefound", function () {
          var worker = reg.installing;
          if (!worker) return;
          worker.addEventListener("statechange", function () {
            if (worker.state === "installed" && navigator.serviceWorker.controller) {
              // نسخة أحدث اتنصّبت — بنعرض سطر ونخليها تاخد المكان
              updateLine(true);
              takeOver(worker);
            }
          });
        });

        // أول ما عامل جديد يمسك الصفحة: ريفريش واحد بس، والرقم اللي في الشارة يبقى هو اللي شغال فعلاً
        if (!window.__coreSwReloaded) {
          navigator.serviceWorker.addEventListener("controllerchange", function () {
            if (window.__coreSwReloaded) return;
            window.__coreSwReloaded = true;
            try { sessionStorage.setItem("core.sw.reloaded", String(Date.now())); } catch (error) {}
            window.location.reload();
          });
        }

        // فحص التحديث كل ما يرجع للتطبيق، وكل نص ساعة وهو مفتوح
        document.addEventListener("visibilitychange", function () {
          if (!document.hidden) checkForUpdate();
        });
        setInterval(checkForUpdate, 30 * 60 * 1000);

        var updateBtn = document.getElementById("update-now");
        if (updateBtn) {
          updateBtn.addEventListener("click", function () {
            try { sessionStorage.removeItem("core.sw.reloaded"); } catch (error) {}
            window.__coreSwReloaded = false;
            if (registration && registration.waiting) takeOver(registration.waiting);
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
