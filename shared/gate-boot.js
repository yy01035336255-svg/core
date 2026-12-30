/* الإعداد — نفس قيم assets/backend-config.js، لأن الأقسام مش بتحمّل الباندل */
if (!window.YC_CONFIG) {
  window.YC_CONFIG = {
    backend: "firebase",
    fallback: null,
    firebase: {
      apiKey: "AIzaSyBJ4mcGtnn1SLZWrbsxbB4KkJ05vHYNR0c",
      authDomain: "youssef-core.firebaseapp.com",
      projectId: "youssef-core",
      storageBucket: "youssef-core.firebasestorage.app",
      messagingSenderId: "534401738647",
      appId: "1:534401738647:web:ef8ea3303cec770a46c6d2"
    },
    supabase: { url: "https://jbmhwoxrvcokvsaerlla.supabase.co", key: "sb_publishable_OSzoNao4Kz4uGyq3m-Lx3g_P4VwBqqa" },
    settingsDoc: "owner",
    legacySettingsPrefix: "user_id_"
  };
  window.YC = window.YC || {};
  window.YC.config = window.YC_CONFIG;
}

/* ============================================================
   تحميل طبقة Firebase مع كل قسم — قبل أي كود تاني في الصفحة.
   الأقسام بتحمّل الملف ده، فبنضيف الإعداد وطبقة Firestore والتوافق
   هنا بترتيبهم، وبكده مفيش صفحة محتاجة تتعدّل.
   ============================================================ */
(function () {
  try {
    var me = (document.currentScript && document.currentScript.src) || "";
    var base = me.replace(/shared\/gate-boot\.js.*$/, "");
    if (!base) return;
    var srcs = ["assets/backend-config.js", "assets/fb-rest.js", "assets/data-api.js?v=1.5.0", "assets/sb-compat.js", "assets/latin-digits.js"];
    for (var i = 0; i < srcs.length; i++) {
      /* الفحص بالاسم من غير ?v= — الصفحة بتحمّل نفس الملف بنسخة تانية،
         وكنا بنحطّه تاني فبيتحمّل مرتين وبيتنفّذ مرتين (data-api و fb-rest). */
      var bare = String(srcs[i]).replace(/\?.*$/, "");
      if (document.querySelector('script[src*="' + bare + '"]')) continue;
      if (document.querySelector('script[data-fb-compat-boot="' + srcs[i] + '"]')) continue;
      document.write('<script data-fb-compat-boot="' + srcs[i] + '" src="' + base + srcs[i] + '"><\/script>');
    }
  } catch (e) {}
})();

/* ============================================================
   بوابة الدخول الموحّد — مستر يوسف
   ------------------------------------------------------------
   بتشتغل مع shared/auth.js: أول ما أي صفحة تفتح، لو الجهاز
   مش مفتوح، بتظهر شاشة الرمز. تدخل مرة واحدة، وكل المواقع
   بتفتح على طول (نفس الأصل، ونفس الجلسة في localStorage).
   ============================================================ */
(function (root) {
  "use strict";
  var doc = root.document;
  var A = root.CoreAuth;
  if (!A || !doc) return;

  try { if (A.isSignedIn()) return; } catch (e) { return; }

  /* الرئيسية: قائمة البرامج على الجنب — بتتحمّل من هنا عشان index.html مايتلمسش */
  (function loadPrograms() {
    try {
      var p = String(root.location.pathname || "").replace(/index\.html$/, "");
      if (!/\/core\/$/.test(p)) return;
      if (doc.querySelector('script[data-programs]')) return;
      var s = doc.createElement("script");
      s.src = "shared/home.js?v=3.99.8";
      s.setAttribute("data-programs", "1");
      (doc.head || doc.documentElement).appendChild(s);
    } catch (e) {}
  })();

  doc.documentElement.classList.add("my-pending");

  /* بوابة حقيقية: مفيش فتح تلقائي — أي صفحة قسم من غير جلسة بتوقف على شاشة الدخول */
  if (!A.isSignedIn()) {
    var walled = A.wall ? A.wall({ appName: appName() }) : A.gate({ appName: appName() });
    Promise.resolve(walled).then(function () {
      doc.documentElement.classList.remove("my-pending");
      doc.dispatchEvent(new CustomEvent("core:unlocked"));
    }).catch(function () { boot(); });
    return;
  }

  function appName() {
    var t = (doc.title || "").replace(/^إيجنت\s*/, "").trim();
    return t || "مستر يوسف";
  }

  function boot() {
    try {
      A.gate({ appName: appName() }).then(function () {
        /* الدور من السيرفر قبل ما الصفحة ترسم: لو اتغير في القاعدة يبان فورًا */
        var T = root.CoreTenant;
        var pulled = (T && T.refreshRole) ? T.refreshRole() : null;
        return Promise.resolve(pulled).catch(function () {}).then(function () {
          doc.documentElement.classList.remove("my-pending");
          doc.dispatchEvent(new CustomEvent("core:unlocked"));
        });
      });
    } catch (e) {
      doc.documentElement.classList.remove("my-pending");
    }
  }

  if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", boot);
  else boot();
})(typeof window !== "undefined" ? window : globalThis);
