/* ============================================================
   الخزنة — كلمات السر مشفرة على الجهاز
   PBKDF2 (SHA-256, 200k) + AES-GCM 256. المفتاح من كلمة سر المستخدم
   ومش بيتخزن في أي مكان. مفيش سيرفر، مفيش استرجاع.
   ============================================================ */
(function () {
  "use strict";
  var KEY = "khazna.v1";
  var $ = function (id) { return document.getElementById(id); };
  var el = function (t, c, x) { var n = document.createElement(t); if (c) n.className = c; if (x != null) n.textContent = x; return n; };

  var vaultKey = null;      // CryptoKey في الذاكرة بس
  var entries = [];
  var editingId = null;
  var lockTimer = null;

  /* ---------- أدوات ---------- */
  function toast(m) {
    var t = $("toast"); t.textContent = m; t.hidden = false;
    clearTimeout(t._t); t._t = setTimeout(function () { t.hidden = true; }, 2300);
  }
  function b64(buf) {
    var b = new Uint8Array(buf), s = "";
    for (var i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
    return btoa(s);
  }
  function unb64(str) {
    var bin = atob(str), out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  var enc = new TextEncoder(), dec = new TextDecoder();

  async function deriveKey(pass, salt) {
    var base = await crypto.subtle.importKey("raw", enc.encode(pass), "PBKDF2", false, ["deriveKey"]);
    return crypto.subtle.deriveKey(
      { name: "PBKDF2", salt: salt, iterations: 200000, hash: "SHA-256" },
      base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]
    );
  }

  function stored() {
    try { return JSON.parse(localStorage.getItem(KEY) || "null"); } catch (e) { return null; }
  }

  async function persist() {
    var blob = stored() || {};
    var salt = blob.salt ? unb64(blob.salt) : crypto.getRandomValues(new Uint8Array(16));
    var iv = crypto.getRandomValues(new Uint8Array(12));
    var ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv: iv }, vaultKey, enc.encode(JSON.stringify(entries)));
    localStorage.setItem(KEY, JSON.stringify({ v: 1, salt: b64(salt), iv: b64(iv), ct: b64(ct), at: Date.now() }));
  }

  /* ---------- فتح / إنشاء ---------- */
  function hasVault() { return !!stored(); }

  function showLock(mode) {
    $("lockScreen").hidden = false;
    $("app").hidden = true;
    $("btnLock").hidden = true;
    $("pass2Wrap").hidden = mode !== "new";
    $("lockTitle").textContent = mode === "new" ? "اعمل خزنة جديدة" : "افتح الخزنة";
    $("lockHint").textContent = mode === "new"
      ? "اختار كلمة سر قوية. هي المفتاح الوحيد — لو ضاعت، البيانات مش هتتفتح تاني."
      : "اكتب كلمة السر بتاعتك. كل حاجة بتتفك على جهازك بس.";
    $("pass").value = ""; $("pass2").value = "";
    $("lockMsg").textContent = "";
    setTimeout(function () { $("pass").focus(); }, 150);
  }

  async function unlock() {
    var pass = $("pass").value;
    if (pass.length < 6) { $("lockMsg").textContent = "كلمة السر لازم 6 حروف على الأقل"; return; }
    var blob = stored();

    if (!blob) {
      if ($("pass2").value !== pass) { $("lockMsg").textContent = "التأكيد مش مطابق"; return; }
      $("lockMsg").textContent = "بنجهّز المفتاح…";
      var salt = crypto.getRandomValues(new Uint8Array(16));
      vaultKey = await deriveKey(pass, salt);
      entries = [];
      localStorage.setItem(KEY, JSON.stringify({ v: 1, salt: b64(salt), iv: b64(crypto.getRandomValues(new Uint8Array(12))), ct: "" }));
      await persist();
      enterApp();
      return;
    }

    $("lockMsg").textContent = "بنجهّز المفتاح…";
    try {
      vaultKey = await deriveKey(pass, unb64(blob.salt));
      var plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(blob.iv) }, vaultKey, unb64(blob.ct));
      entries = JSON.parse(dec.decode(plain)) || [];
      enterApp();
    } catch (e) {
      vaultKey = null;
      $("lockMsg").textContent = "كلمة السر غلط — جرّب تاني";
    }
  }

  function enterApp() {
    $("lockScreen").hidden = true;
    $("app").hidden = false;
    $("btnLock").hidden = false;
    $("pass").value = ""; $("pass2").value = "";
    render();
    resetLockTimer();
  }

  function lockNow() {
    vaultKey = null;
    entries = [];
    clearTimeout(lockTimer);
    showLock(hasVault() ? "open" : "new");
    toast("اتقفلت");
  }

  function resetLockTimer() {
    clearTimeout(lockTimer);
    lockTimer = setTimeout(function () {
      if (vaultKey) lockNow();
    }, 5 * 60 * 1000);
  }
  ["click", "keydown", "touchstart"].forEach(function (ev) {
    document.addEventListener(ev, function () { if (vaultKey) resetLockTimer(); });
  });

  /* ---------- القائمة ---------- */
  function render() {
    var q = ($("search").value || "").trim().toLowerCase();
    var box = $("list");
    box.innerHTML = "";
    var list = entries.filter(function (e) {
      if (!q) return true;
      return (e.site + " " + e.user).toLowerCase().indexOf(q) > -1;
    });
    if (!list.length) {
      box.appendChild(el("p", "empty", entries.length ? "مفيش نتائج" : "الخزنة فاضية — اضغط «+ جديد»"));
    }
    list.forEach(function (e) {
      var row = el("div", "entry");
      var ico = el("div", "ico", (e.site || "?").trim().charAt(0).toUpperCase());
      var txt = el("div", "txt");
      txt.appendChild(el("b", null, e.site || "(بدون اسم)"));
      txt.appendChild(el("small", null, e.user || "—"));
      var acts = el("div", "acts");

      var cp = el("button", "btn btn-sm", "نسخ");
      cp.type = "button";
      cp.addEventListener("click", function () {
        copy(e.pass);
        toast("اتنقلت كلمة سر " + e.site);
      });
      acts.appendChild(cp);

      var sh = el("button", "btn btn-sm btn-ghost", "👁");
      sh.type = "button"; sh.title = "إظهار";
      sh.addEventListener("click", function () {
        if (sh.textContent === "👁") { sh.textContent = e.pass; sh.classList.add("btn"); }
        else { sh.textContent = "👁"; }
      });
      acts.appendChild(sh);

      var ed = el("button", "btn btn-sm btn-ghost", "تعديل");
      ed.type = "button";
      ed.addEventListener("click", function () { openEditor(e.id); });
      acts.appendChild(ed);

      row.appendChild(ico); row.appendChild(txt); row.appendChild(acts);
      box.appendChild(row);
    });
    $("status").textContent = entries.length + " عنصر · متشفرين AES-GCM · المفتاح مش متخزن في أي مكان";
  }

  function copy(txt) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(txt).catch(function () { fallback(txt); });
    } else fallback(txt);
  }
  function fallback(txt) {
    var ta = document.createElement("textarea");
    ta.value = txt; document.body.appendChild(ta); ta.select();
    try { document.execCommand("copy"); } catch (e) {}
    ta.remove();
  }

  /* ---------- محرر ---------- */
  function openEditor(id) {
    editingId = id || null;
    var e = id ? entries.find(function (x) { return x.id === id; }) : null;
    $("mTitle").textContent = e ? "تعديل" : "إضافة";
    $("eSite").value = e ? e.site : "";
    $("eUser").value = e ? e.user : "";
    $("ePass").value = e ? e.pass : "";
    $("eNote").value = e ? e.note || "" : "";
    $("mDel").hidden = !e;
    $("mHint").textContent = "";
    $("modal").hidden = false;
    setTimeout(function () { $("eSite").focus(); }, 120);
  }

  async function saveEntry() {
    var site = $("eSite").value.trim();
    var user = $("eUser").value.trim();
    var pass = $("ePass").value;
    if (!site) { $("mHint").textContent = "اكتب اسم الموقع"; return; }
    if (!pass) { $("mHint").textContent = "اكتب كلمة السر أو اضغط «ولّد»"; return; }
    if (editingId) {
      var e = entries.find(function (x) { return x.id === editingId; });
      e.site = site; e.user = user; e.pass = pass; e.note = $("eNote").value.trim(); e.updated = Date.now();
    } else {
      entries.unshift({
        id: "k" + Date.now() + Math.floor(Math.random() * 999),
        site: site, user: user, pass: pass, note: $("eNote").value.trim(), updated: Date.now()
      });
    }
    await persist();
    $("modal").hidden = true;
    render();
    toast(editingId ? "اتعدلت" : "اتضافت");
    editingId = null;
  }

  async function deleteEntry() {
    if (!editingId) return;
    if (!confirm("تحذف العنصر ده نهائي؟")) return;
    entries = entries.filter(function (x) { return x.id !== editingId; });
    await persist();
    $("modal").hidden = true;
    render();
    toast("اتحذف");
  }

  /* ---------- مولّد كلمات السر ---------- */
  function genPassword(len) {
    var sets = ["abcdefghijkmnopqrstuvwxyz", "ABCDEFGHJKLMNPQRSTUVWXYZ", "23456789", "!@#$%&*?-_"];
    var all = sets.join("");
    var out = [];
    var buf = crypto.getRandomValues(new Uint8Array(len));
    for (var i = 0; i < len; i++) out.push(all[buf[i] % all.length]);
    /* نضمن حرف من كل مجموعة */
    for (var j = 0; j < sets.length; j++) {
      var r = crypto.getRandomValues(new Uint8Array(1))[0];
      out[j] = sets[j][r % sets[j].length];
    }
    return out.join("");
  }

  /* ---------- نسخة / تغيير كلمة السر ---------- */
  function exportVault() {
    var blob = stored();
    if (!blob) return;
    var data = new Blob([JSON.stringify(blob, null, 2)], { type: "application/json" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(data);
    a.download = "khazna-backup-" + new Date().toISOString().slice(0, 10) + ".json";
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
    toast("نزلت نسخة مشفرة — محتاجة نفس كلمة السر");
  }

  function importVault(file) {
    var r = new FileReader();
    r.onload = function () {
      try {
        var d = JSON.parse(r.result);
        if (!d || !d.ct || !d.salt) throw new Error("bad");
        if (!confirm("استرجاع خزنة؟ لازم تكون عارف كلمة سرها.")) return;
        localStorage.setItem(KEY, JSON.stringify(d));
        toast("اترجعت — افتحها بكلمة سرها");
        showLock("open");
      } catch (e) { toast("الملف مش نسخة خزنة"); }
    };
    r.readAsText(file);
  }

  async function changePass() {
    var cur = prompt("كلمة السر الحالية:");
    if (!cur) return;
    var blob = stored();
    try {
      var oldKey = await deriveKey(cur, unb64(blob.salt));
      await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(blob.iv) }, oldKey, unb64(blob.ct));
    } catch (e) { toast("كلمة السر الحالية غلط"); return; }
    var next = prompt("كلمة السر الجديدة (6 حروف على الأقل):");
    if (!next || next.length < 6) { toast("كلمة السر الجديدة قصيرة"); return; }
    var salt = crypto.getRandomValues(new Uint8Array(16));
    vaultKey = await deriveKey(next, salt);
    localStorage.setItem(KEY, JSON.stringify({ v: 1, salt: b64(salt), iv: b64(crypto.getRandomValues(new Uint8Array(12))), ct: "" }));
    await persist();
    toast("اتغيرت كلمة السر");
  }

  /* ---------- ربط ---------- */
  function bind() {
    $("btnUnlock").addEventListener("click", unlock);
    $("pass").addEventListener("keydown", function (e) { if (e.key === "Enter") unlock(); });
    $("pass2").addEventListener("keydown", function (e) { if (e.key === "Enter") unlock(); });
    $("btnLock").addEventListener("click", lockNow);
    $("btnAdd").addEventListener("click", function () { openEditor(null); });
    $("btnGen").addEventListener("click", function () {
      $("ePass").value = genPassword(18);
      $("mHint").textContent = "كلمة سر 18 حرف — احفظها في مكان آمن كمان.";
    });
    $("mSave").addEventListener("click", saveEntry);
    $("mDel").addEventListener("click", deleteEntry);
    $("mClose").addEventListener("click", function () { $("modal").hidden = true; });
    $("search").addEventListener("input", render);
    $("btnExport").addEventListener("click", exportVault);
    $("btnChange").addEventListener("click", changePass);
    $("btnWipe").addEventListener("click", function () {
      if (!confirm("تمسح الخزنة كلها من الجهاز؟ مفيش رجوع إلا من نسخة احتياطية.")) return;
      localStorage.removeItem(KEY);
      entries = []; vaultKey = null;
      showLock("new");
    });
    $("btnImportVault").addEventListener("click", function () { $("vaultFile").click(); });
    $("vaultFile").addEventListener("change", function (e) {
      if (e.target.files && e.target.files[0]) importVault(e.target.files[0]);
      e.target.value = "";
    });
    $("modal").addEventListener("click", function (e) { if (e.target === $("modal")) $("modal").hidden = true; });
  }

  document.addEventListener("DOMContentLoaded", function () {
    bind();
    showLock(hasVault() ? "open" : "new");
  });
})();
