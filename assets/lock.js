/* ============================================================
   مستر يوسف — قفل PIN + نسخة احتياطية مشفّرة
   ------------------------------------------------------------
   النسخة بتتشفر على الجهاز بـ AES-GCM ومفتاح مشتق من الـ PIN
   بـ PBKDF2 (١٢٠ ألف لفة). الـ PIN نفسه مش بيتخزن في أي مكان،
   ولو نسيته النسخة المشفرة مش هتفتح — ده مقصود.
   ============================================================ */
(function () {
  "use strict";

  var B = window.CoreBridge;
  if (!B) return;

  var $ = B.$;
  var KEY_STORE = "core.backup.enc";
  var ITER = 120000;

  function toB64(buf) {
    var bytes = new Uint8Array(buf);
    var out = "";
    for (var i = 0; i < bytes.length; i += 1) out += String.fromCharCode(bytes[i]);
    return btoa(out);
  }

  function fromB64(text) {
    var bin = atob(text);
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
    return bytes;
  }

  async function deriveKey(pin, salt) {
    var enc = new TextEncoder();
    var base = await crypto.subtle.importKey("raw", enc.encode(String(pin)), "PBKDF2", false, ["deriveKey"]);
    return crypto.subtle.deriveKey(
      { name: "PBKDF2", salt: salt, iterations: ITER, hash: "SHA-256" },
      base,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"]
    );
  }

  /* بياخد كائن البيانات وبيرجّع حزمة نصية آمنة للتخزين */
  async function encrypt(pin, data) {
    if (!pin || String(pin).length < 4) throw new Error("الـ PIN لازم ٤ أرقام على الأقل");
    var salt = crypto.getRandomValues(new Uint8Array(16));
    var iv = crypto.getRandomValues(new Uint8Array(12));
    var key = await deriveKey(pin, salt);
    var enc = new TextEncoder();
    var ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv: iv }, key, enc.encode(JSON.stringify(data)));
    return { v: 1, salt: toB64(salt), iv: toB64(iv), ct: toB64(ct), at: new Date().toISOString() };
  }

  async function decrypt(pin, pack) {
    if (!pack || !pack.ct) throw new Error("مفيش نسخة مشفرة");
    var salt = fromB64(pack.salt);
    var iv = fromB64(pack.iv);
    var key = await deriveKey(pin, salt);
    var plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: iv }, key, fromB64(pack.ct));
    return JSON.parse(new TextDecoder().decode(plain));
  }

  function save(pack) {
    try { localStorage.setItem(KEY_STORE, JSON.stringify(pack)); return true; }
    catch (e) { return false; }
  }

  function loadPack() {
    try { return JSON.parse(localStorage.getItem(KEY_STORE) || "null"); }
    catch (e) { return null; }
  }

  function status(text, tone) {
    var el = $("lock-status");
    if (!el) return;
    el.textContent = text || "";
    el.className = "status" + (tone ? " " + tone : "");
  }

  function ui() {
    var host = document.getElementById("bk-file");
    var box = host ? host.closest(".auto-card") || host.parentElement : null;
    if (!box || document.getElementById("lock-pin")) return;
    var wrap = document.createElement("div");
    wrap.style.cssText = "display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin:8px 0";
    var pin = document.createElement("input");
    pin.type = "password";
    pin.id = "lock-pin";
    pin.inputMode = "numeric";
    pin.placeholder = "PIN (٤ أرقام)";
    pin.setAttribute("aria-label", "PIN");
    pin.style.cssText = "max-width:150px";
    var makeBtn = document.createElement("button");
    makeBtn.type = "button";
    makeBtn.className = "mini";
    makeBtn.textContent = "🔒 اعمل نسخة مشفرة";
    var openBtn = document.createElement("button");
    openBtn.type = "button";
    openBtn.className = "mini";
    openBtn.textContent = "🔓 افتح النسخة المشفرة";
    var note = document.createElement("span");
    note.className = "status";
    note.id = "lock-status";
    wrap.appendChild(pin);
    wrap.appendChild(makeBtn);
    wrap.appendChild(openBtn);
    wrap.appendChild(note);
    box.appendChild(wrap);

    makeBtn.addEventListener("click", async function () {
      try {
        var data = window.CoreData && window.CoreData.dumpAll ? window.CoreData.dumpAll() : null;
        if (!data) { status("مفيش بيانات تتعمله نسخة.", "bad"); return; }
        var pack = await encrypt(pin.value, data);
        if (!save(pack)) { status("مقدرتش أحفظ النسخة المشفرة — التخزين ممتلئ.", "bad"); return; }
        status("اتعملت نسخة مشفرة (" + Math.round(JSON.stringify(pack).length / 1024) + " كيلو). احفظ الـ PIN — من غيره مش هتفتح.", "ok");
      } catch (e) { status("فشل: " + e.message, "bad"); }
    });

    openBtn.addEventListener("click", async function () {
      try {
        var pack = loadPack();
        if (!pack) { status("مفيش نسخة مشفرة محفوظة.", "bad"); return; }
        var data = await decrypt(pin.value, pack);
        var ok = window.CoreData && window.CoreData.restoreAll ? window.CoreData.restoreAll(data) : false;
        var keys = Object.keys(data || {}).length;
        status(ok === false ? "النسخة اتفتحت بس الرجوع فشل — التخزين ممكن يكون ممتلئ." : "اتفتحت النسخة ورجّعت " + keys + " قسم من البيانات.", ok === false ? "bad" : "ok");
      } catch (e) { status("الـ PIN غلط أو النسخة تالفة.", "bad"); }
    });
  }

  window.CoreLock = { encrypt: encrypt, decrypt: decrypt, save: save, loadPack: loadPack, ui: ui };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", function () { try { ui(); } catch (e) {} });
  else { try { ui(); } catch (e) {} }
})();
