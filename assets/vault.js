/* ============================================================
   مستر يوسف — خزنة المفاتيح (v3.100.0)
   ------------------------------------------------------------
   المشكلة اللي بيحلها الملف ده:
   كل الصفحات على نفس الأصل (نفس الدومين)، والتخزين المحلي
   (localStorage) مشترك بينها. يعني أي صفحة تانية على نفس الأصل
   كانت تقدر تقرا لستة مفاتيح الموديلات وهي مكتوبة نص صريح.

   الحل:
   • اللستة بتتخزن مشفّرة (AES-GCM ٢٥٦) في core.vault.v1.
   • المفتاح بيتولّد من رمز بيكتبه المستخدم بنفسه، بـ PBKDF2-SHA256
     (٣١٠ ألف لفة) وملح عشوائي ١٦ بايت. الرمز نفسه مش بيتخزن في أي مكان.
   • المفاتيح بتبان للصفحة دي بس في الذاكرة، ومفيش نسخة نص صريح على القرص.
   • مفتاح الجلسة بيتحفظ في sessionStorage (للتاب الحالي بس) عشان
     ميسألش كل تحديث صفحة، وبيتقفل لوحده بعد ٣٠ دقيقة سكون.
   ============================================================ */
(function () {
  "use strict";

  var B = window.CoreBridge;
  if (!B || !B.store) return;
  var store = B.store;

  var VAULT_KEY = "core.vault.v1";
  var SESSION_KEY = "core.vault.sk";
  var ITER = 310000;
  var IDLE_MS = 30 * 60 * 1000;
  /* الحاجات اللي بتتحفظ في الخزنة: لستة المفاتيح، المفتاح المعلّق، والمفتاح النشط */
  var BUNDLE = ["core.keys.v1", "core.keys.pending.v1", "core.keys.active"];

  var state = { key: null, salt: "", pack: null, timer: 0, saveTimer: 0, ready: false };

  function enc() { return new TextEncoder(); }
  function dec() { return new TextDecoder(); }

  function b64(buf) {
    var bytes = new Uint8Array(buf);
    var out = "";
    for (var i = 0; i < bytes.length; i += 1) out += String.fromCharCode(bytes[i]);
    return btoa(out);
  }
  function unb64(text) {
    var bin = atob(String(text || ""));
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
    return bytes;
  }

  function supported() {
    try { return !!(window.crypto && window.crypto.subtle && window.TextEncoder); }
    catch (e) { return false; }
  }

  async function derive(pin, saltBytes) {
    var base = await crypto.subtle.importKey("raw", enc().encode(String(pin)), "PBKDF2", false, ["deriveKey"]);
    return crypto.subtle.deriveKey(
      { name: "PBKDF2", salt: saltBytes, iterations: ITER, hash: "SHA-256" },
      base,
      { name: "AES-GCM", length: 256 },
      true,
      ["encrypt", "decrypt"]
    );
  }

  function readPack() {
    try { return JSON.parse(localStorage.getItem(VAULT_KEY) || "null"); }
    catch (e) { return null; }
  }

  function snapshot() {
    var payload = {};
    BUNDLE.forEach(function (name) {
      if (Object.prototype.hasOwnProperty.call(store._mem, name)) payload[name] = String(store._mem[name]);
    });
    return payload;
  }

  /* بنحط اللي اتفك تشفيره في ذاكرة المتجر — كل الأدوات بتقرا من هناك زي ما هي */
  function hydrate(payload) {
    BUNDLE.forEach(function (name) {
      if (payload && payload[name] != null) store._mem[name] = String(payload[name]);
      else delete store._mem[name];
    });
    state.ready = true;
    try { if (window.CoreKeys && window.CoreKeys.render) window.CoreKeys.render(); } catch (e) {}
    try { document.dispatchEvent(new CustomEvent("core:vault-state", { detail: { locked: !state.key } })); } catch (e) {}
  }

  async function persistNow() {
    if (!state.key || !state.salt) return false;
    try {
      var payload = snapshot();
      var iv = crypto.getRandomValues(new Uint8Array(12));
      var ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv: iv }, state.key, enc().encode(JSON.stringify(payload)));
      localStorage.setItem(VAULT_KEY, JSON.stringify({
        v: 1, iter: ITER, salt: state.salt, iv: b64(iv), ct: b64(ct), at: new Date().toISOString()
      }));
      return true;
    } catch (e) { return false; }
  }

  function schedulePersist() {
    if (!state.key) return;
    clearTimeout(state.saveTimer);
    state.saveTimer = setTimeout(function () { persistNow(); }, 350);
  }

  function touch() {
    state.timer = Date.now();
  }

  function rememberKey(key) {
    try {
      crypto.subtle.exportKey("raw", key).then(function (raw) {
        try { sessionStorage.setItem(SESSION_KEY, b64(raw)); } catch (e) {}
      }).catch(function () {});
    } catch (e) {}
  }

  async function forgetKey() {
    try { sessionStorage.removeItem(SESSION_KEY); } catch (e) {}
    state.key = null;
  }

  /* ---------- واجهة الخزنة ---------- */

  function styles() {
    if (document.getElementById("core-vault-css")) return;
    var st = document.createElement("style");
    st.id = "core-vault-css";
    st.textContent =
      "html.core-locked #core-vault,html.core-locked #core-vault-chip{visibility:visible !important}" +
      "#core-vault{position:fixed;inset:0;z-index:2147483600;display:flex;align-items:center;justify-content:center;padding:18px;background:rgba(58,50,20,.42);backdrop-filter:blur(3px);direction:rtl}" +
      "#core-vault .cv-card{width:100%;max-width:380px;background:#fffaeb;border:1px solid #f3e6bd;border-top:3px solid #facc15;border-radius:18px;padding:20px 18px;box-shadow:0 18px 50px rgba(90,72,20,.18);font-family:inherit;color:#2a2418}" +
      "#core-vault h2{margin:0 0 6px;font-size:1.05rem;font-weight:800;color:#2a2418}" +
      "#core-vault p{margin:0 0 12px;font-size:.86rem;line-height:1.8;color:#6b6047}" +
      "#core-vault input{width:100%;box-sizing:border-box;padding:12px 13px;border:1px solid #e8dcb8;background:#fffdf7;border-radius:12px;font:inherit;margin-bottom:8px;direction:ltr;text-align:left;color:#2a2418}" +
      "#core-vault .cv-row{display:flex;gap:8px;margin-top:6px}" +
      "#core-vault button{flex:1;padding:12px 14px;border-radius:12px;border:0;font:inherit;font-weight:800;cursor:pointer}" +
      "#core-vault .cv-ok{background:#2a2418;color:#fffdf7}" +
      "#core-vault .cv-ghost{background:#fffdf7;color:#5a5140;border:1px solid #e8dcb8}" +
      "#core-vault .cv-msg{min-height:18px;margin-top:8px;font-size:.8rem;color:#a32a1c}" +
      "#core-vault-chip{position:fixed;bottom:16px;left:16px;z-index:2147483000;border:1px solid #f3e6bd;border-right:3px solid #facc15;border-radius:999px;padding:10px 14px;background:#fffaeb;color:#2a2418;font:inherit;font-weight:800;font-size:.82rem;box-shadow:0 8px 22px rgba(90,72,20,.18);cursor:pointer}";
    (document.head || document.documentElement).appendChild(st);
  }

  function close() {
    var el = document.getElementById("core-vault");
    if (el) el.remove();
  }

  function chip(text, action) {
    styles();
    var btn = document.getElementById("core-vault-chip");
    if (!text) { if (btn) btn.remove(); return; }
    if (!btn) {
      btn = document.createElement("button");
      btn.id = "core-vault-chip";
      btn.type = "button";
      document.body.appendChild(btn);
    }
    btn.textContent = text;
    btn.onclick = function () { (action || open)(); };
  }

  /* mode: "setup" (أول مرة) أو "unlock" */
  function open(mode) {
    if (!document.body) return;
    styles();
    close();
    var isSetup = mode !== "unlock";
    var host = document.createElement("div");
    host.id = "core-vault";
    host.setAttribute("role", "dialog");
    host.setAttribute("aria-modal", "true");
    host.innerHTML =
      '<div class="cv-card">' +
        "<h2>" + (isSetup ? "🔐 اقفل مفاتيحك" : "🔒 خزنة المفاتيح مقفولة") + "</h2>" +
        "<p>" + (isSetup
          ? "عندك مفاتيح محفوظة على الجهاز ده، ومكتوبة نص صريح — أي صفحة تانية على نفس الدومين تقدر تقراها. اعمل رمز للخزنة مرة واحدة، وبعدها المفاتيح بتتشفّر على جهازك."
          : "اكتب رمز الخزنة عشان المفاتيح ترجع تشتغل في الصفحة دي.") + "</p>" +
        '<input id="cv-pin" type="password" autocomplete="' + (isSetup ? "new-password" : "current-password") + '" placeholder="الرمز (٦ حروف أو أرقام على الأقل)" inputmode="text">' +
        (isSetup ? '<input id="cv-pin2" type="password" autocomplete="new-password" placeholder="اكتب الرمز تاني">' : "") +
        '<div class="cv-row">' +
          '<button type="button" class="cv-ok" id="cv-go">' + (isSetup ? "احفظ واقفل المفاتيح" : "افتح الخزنة") + "</button>" +
          '<button type="button" class="cv-ghost" id="cv-later">مش دلوقتي</button>' +
        "</div>" +
        '<div class="cv-msg" id="cv-msg"></div>' +
      "</div>";
    document.body.appendChild(host);

    var msg = host.querySelector("#cv-msg");
    function say(text) { if (msg) msg.textContent = text || ""; }

    host.querySelector("#cv-later").addEventListener("click", function () {
      close();
      if (isSetup) {
        /* المستخدم رفض دلوقتي: بنرجّع المفاتيح نص صريح زي ما كانت عشان مفيش حاجة تضيع */
        var payload = snapshot();
        BUNDLE.forEach(function (name) {
          try {
            if (payload[name] != null) localStorage.setItem(name, payload[name]);
          } catch (e) {}
        });
        chip("🔓 أأمّن المفاتيح");
      } else {
        chip("🔒 افتح الخزنة");
      }
    });

    host.querySelector("#cv-go").addEventListener("click", async function () {
      var pin = String((host.querySelector("#cv-pin") || {}).value || "");
      if (pin.length < 6) { say("الرمز لازم ٦ حروف أو أرقام على الأقل."); return; }
      if (isSetup) {
        var again = String((host.querySelector("#cv-pin2") || {}).value || "");
        if (pin !== again) { say("الرمزين مش زي بعض."); return; }
        say("بشفّر…");
        try {
          var salt = crypto.getRandomValues(new Uint8Array(16));
          state.salt = b64(salt);
          state.key = await derive(pin, salt);
          var ok = await persistNow();
          if (!ok) { say("مش قادر أحفظ الخزنة — التخزين ممتلئ؟"); return; }
          /* بنتأكد إن اللي اتكتب بيفتح بنفس الرمز قبل ما نمسح النسخة النصية */
          var check = await decryptWith(state.key);
          if (!check) { say("التحقق فشل — المفاتيح زي ما هي."); return; }
          BUNDLE.forEach(function (name) { try { localStorage.removeItem(name); } catch (e) {} });
          rememberKey(state.key);
          hydrate(check);
          close();
          chip("🔒 اقفل الخزنة", lock);
        } catch (e) { say("فشل: " + (e && e.message ? e.message : "خطأ غير متوقع")); }
        return;
      }
      /* فتح */
      say("بفتح…");
      var pack = readPack();
      if (!pack) { say("مفيش خزنة على الجهاز ده."); return; }
      try {
        var key = await derive(pin, unb64(pack.salt));
        var payload = await decryptWith(key);
        if (!payload) { say("الرمز غلط."); return; }
        state.key = key;
        state.salt = pack.salt;
        rememberKey(key);
        hydrate(payload);
        close();
        chip("🔒 اقفل الخزنة", lock);
      } catch (e) { say("الرمز غلط."); }
    });

    var first = host.querySelector("#cv-pin");
    if (first) setTimeout(function () { try { first.focus(); } catch (e) {} }, 60);
  }

  async function decryptWith(key) {
    var pack = readPack();
    if (!pack || !pack.ct) return null;
    try {
      var plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(pack.iv) }, key, unb64(pack.ct));
      return JSON.parse(dec().decode(plain));
    } catch (e) { return null; }
  }

  function lock() {
    /* بنمسح المفاتيح من ذاكرة الصفحة، والقفل بيتم على طول */
    forgetKey();
    BUNDLE.forEach(function (name) { delete store._mem[name]; });
    try { if (window.CoreKeys && window.CoreKeys.render) window.CoreKeys.render(); } catch (e) {}
    open("unlock");
  }

  /* بنوسّع فلتر الأسرار في المتجر نفسه: لستة المفاتيح والمفتاح المعلّق
     ميتكتبوش نص صريح في التخزين المحلي أبدًا (كانوا بيعدّوا من الفلتر القديم). */
  try {
    store._secret = /^(core\.key\.|core\.prov\.key\.|path\.gh\.|core\.gh\.|core\.keys\.v1$|core\.keys\.pending\.v1$)/;
  } catch (e) {}

  /* ---------- الحراسة: مفيش كتابة على الخزنة وهي مقفولة ---------- */

  var rawSet = store.set.bind(store);
  var rawRemove = store.remove.bind(store);

  store.set = function (name, value) {
    var guarded = BUNDLE.indexOf(name) > -1;
    if (guarded && !state.key) {
      if (!readPack()) {
        /* مفيش خزنة لسه: بنحفظ في الذاكرة ونفتح إعداد الخزنة على طول */
        rawSet(name, value);
        open("setup");
        return true;
      }
      /* مقفولة: بنرفض الكتابة عشان لستة فاضية ماتمسحش المفاتيح */
      open("unlock");
      return false;
    }
    var ok = rawSet(name, value);
    if (guarded) { touch(); schedulePersist(); }
    return ok;
  };

  store.remove = function (name) {
    var guarded = BUNDLE.indexOf(name) > -1;
    if (guarded && !state.key) { open("unlock"); return; }
    rawRemove(name);
    if (guarded) { touch(); schedulePersist(); }
  };

  /* ---------- التشغيل ---------- */

  async function start() {
    if (!supported()) return;
    var pack = readPack();
    var plain = BUNDLE.some(function (name) {
      try { return localStorage.getItem(name) != null; } catch (e) { return false; }
    });

    if (!pack && !plain) { state.ready = true; return; }

    if (!pack && plain) {
      /* أول مرة: بنرفع المفاتيح من التخزين النصي لذاكرة الصفحة، ونسأل على رمز */
      BUNDLE.forEach(function (name) {
        try {
          var raw = localStorage.getItem(name);
          if (raw != null) store._mem[name] = raw;
        } catch (e) {}
      });
      open("setup");
      return;
    }

    /* فيه خزنة: بنحاول نفتحها بمفتاح التاب الحالي، وإلا بنسأل */
    var saved = "";
    try { saved = sessionStorage.getItem(SESSION_KEY) || ""; } catch (e) {}
    if (saved) {
      try {
        var key = await crypto.subtle.importKey("raw", unb64(saved), { name: "AES-GCM", length: 256 }, true, ["encrypt", "decrypt"]);
        var payload = await decryptWith(key);
        if (payload) {
          state.key = key;
          state.salt = pack.salt;
          hydrate(payload);
          chip("🔒 اقفل الخزنة", lock);
          return;
        }
      } catch (e) {}
    }
    open("unlock");
  }

  /* قفل تلقائي بعد ٣٠ دقيقة من غير استخدام */
  setInterval(function () {
    if (!state.key) return;
    if (Date.now() - state.timer > IDLE_MS) lock();
  }, 60000);
  ["click", "keydown", "touchstart"].forEach(function (evt) {
    document.addEventListener(evt, touch, { passive: true });
  });

  /* ---------- تشفير أي كائن بمفتاح الخزنة ----------
     بيستخدمه حساب المالك: مفاتيح المزوّدين على السيرفر (settings.data.keys)
     كانت بتتخزن نص مكشوف، ودلوقتي بتتخزن كائن مشفّر بنفس رمز الخزنة. */
  async function encryptJSON(obj) {
    if (!state.key) return null;
    try {
      var iv = crypto.getRandomValues(new Uint8Array(12));
      var ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv: iv }, state.key, enc().encode(JSON.stringify(obj || {})));
      return { v: 1, enc: b64(iv) + "." + b64(ct) };
    } catch (e) { return null; }
  }

  async function decryptJSON(pack) {
    if (!pack) return null;
    if (!pack.enc) return (typeof pack === "object") ? pack : null; /* نسخة قديمة نص صريح */
    if (!state.key) return null;
    try {
      var parts = String(pack.enc).split(".");
      var plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(parts[0]) }, state.key, unb64(parts[1]));
      return JSON.parse(dec().decode(plain));
    } catch (e) { return null; }
  }

  window.CoreVault = {
    isUnlocked: function () { return !!state.key; },
    hasVault: function () { return !!readPack(); },
    lock: lock,
    open: open,
    encryptJSON: encryptJSON,
    decryptJSON: decryptJSON,
    isEncrypted: function (pack) { return !!(pack && pack.enc); },
    /* للاختبار والنسخ الاحتياطي بس */
    _snapshot: snapshot
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
