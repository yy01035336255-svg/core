/* ============================================================
   مستر يوسف — المسار (v3.62.0)
   ------------------------------------------------------------
   من الفكرة للينك شغال، خطوة خطوة: اسم ونبذة، شكل، معاينة،
   نشر. الموقع بيتولّد محلياً على الجهاز من غير أي مفتاح،
   والنشر على حساب صاحبه — مقفول افتراضياً، والعام اختيار صريح.
   ============================================================ */

(function () {
  "use strict";

  var B = window.CoreBridge;
  if (!B) return;

  var $ = B.$;
  var store = B.store;

  var KEY = "path.project.v1";
  var WS_KEY = "workspace.projects.v1";
  var SITE_HOST = "https://jbmhwoxrvcokvsaerlla.supabase.co";
  var FORMS_URL = SITE_HOST + "/functions/v1/forms";
  var ORDER_FIELDS = [
    { key: "name", label: "الاسم", type: "text", required: true },
    { key: "phone", label: "الموبايل", type: "tel", required: true },
    { key: "order", label: "الطلب أو الحجز", type: "long", required: true },
    { key: "note", label: "ملاحظات (اختياري)", type: "text", required: false }
  ];

  var STYLES = {
    calm: {
      label: "هادئ",
      hint: "أبيض وأخضر — مناسب للشغل والخدمات",
      bg: "#f7f6f3", ink: "#16221f", muted: "#5d6b66", accent: "#0f6b5c",
      accent2: "#e7f1ef", card: "#ffffff", line: "#e3e1da"
    },
    dark: {
      label: "داكن",
      hint: "أسود وفيروزي — شكله حديث",
      bg: "#0f1419", ink: "#f2f5f7", muted: "#9fb0b8", accent: "#111",
      accent2: "#16232a", card: "#172029", line: "#233039"
    },
    warm: {
      label: "دافئ",
      hint: "بيج وبرتقالي — مناسب للأكل والحرف",
      bg: "#fdf6ee", ink: "#2a1d12", muted: "#7a6653", accent: "#c2681f",
      accent2: "#fbe9d7", card: "#fffaf4", line: "#eddfcd"
    }
  };

  function esc(text) {
    return String(text == null ? "" : text)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  function digitsOnly(text) {
    return String(text == null ? "" : text).replace(/[^0-9]/g, "");
  }

  function arNum(value) {
    return String(value).replace(/[0-9]/g, function (d) { return "٠١٢٣٤٥٦٧٨٩"[Number(d)]; });
  }

  function splitPoints(pitch) {
    return String(pitch || "")
      .split(/\r?\n|،|,|\.|؛|;/)
      .map(function (part) { return part.trim(); })
      .filter(function (part) { return part.length > 2; })
      .slice(0, 3);
  }

  function slugify(name) {
    // مفتاح التخزين لازم يكون حروف لاتينية وأرقام بس — الاسم العربي بيظهر في الصفحة نفسها
    var base = String(name || "").trim().toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 32);
    return (base || "site") + "-" + Date.now().toString(36);
  }

  /* ---------- الموقع نفسه (محلي، بدون أي خدمة) ---------- */
  // أيقونة PNG مربعة بلون الموقع وحرف الاسم — بتتولد على الجهاز من غير أي خدمة
  function makeIcon(size, style, letter) {
    try {
      var canvas = document.createElement("canvas");
      canvas.width = size; canvas.height = size;
      var ctx = canvas.getContext("2d");
      if (!ctx) return "";
      ctx.fillStyle = style.accent;
      ctx.fillRect(0, 0, size, size);
      ctx.fillStyle = "#ffffff";
      ctx.font = "700 " + Math.round(size * 0.5) + "px 'Segoe UI',Tahoma,sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(letter, size / 2, size / 2 + size * 0.03);
      return canvas.toDataURL("image/png");
    } catch (error) { return ""; }
  }

  function manifestFor(project, style) {
    var name = String(project.name || "موقعي").trim() || "موقعي";
    var letter = name.slice(0, 1);
    var icon192 = makeIcon(192, style, letter);
    var icon512 = makeIcon(512, style, letter);
    var icons = [];
    if (icon192) icons.push({ src: icon192, sizes: "192x192", type: "image/png", purpose: "any" });
    if (icon512) icons.push({ src: icon512, sizes: "512x512", type: "image/png", purpose: "any" });
    var manifest = {
      name: name,
      short_name: name.slice(0, 12),
      lang: "ar",
      dir: "rtl",
      display: "standalone",
      background_color: style.bg,
      theme_color: style.accent,
      icons: icons
    };
    if (project.url) manifest.start_url = project.url;
    return { json: JSON.stringify(manifest), icon192: icon192, name: name };
  }

  function buildSite(project) {
    var p = project || {};
    var style = STYLES[p.style] || STYLES.calm;
    var name = String(p.name || "").trim() || "مشروعي";
    var pitch = String(p.pitch || "").trim();
    var points = splitPoints(pitch);
    var phone = digitsOnly(p.phone);
    var whatsapp = phone.length >= 8 ? "https://wa.me/" + phone : "";
    var intro = pitch ? esc(pitch) : "اكتب هنا نبذة قصيرة عن نشاطك.";
    var manifest = manifestFor(p, style);
    var cards = points.map(function (point) {
      return "<article class='card'><h3>" + esc(point.slice(0, 60)) + "</h3></article>";
    }).join("");
    var contact = whatsapp
      ? "<a class='cta' href='" + whatsapp + "' rel='noopener noreferrer' target='_blank'>كلّمنا على واتساب</a>"
      : "<p class='muted'>ضيف رقم واتساب من اللوحة عشان يظهر زر التواصل.</p>";
    var orders = "";
    if (p.takesOrders) {
      var slugValue = p.formSlug ? esc(p.formSlug) : "";
      orders = "<section class='wrap' id='order'><h2 class='h2'>اطلب أو احجز</h2>" +
        "<form class='order' method='POST' action='" + FORMS_URL + "?slug=" + encodeURIComponent(slugValue) + "'>" +
        "<input type='hidden' name='action' value='submit'>" +
        "<label>الاسم<input name='name' required></label>" +
        "<label>الموبايل<input name='phone' type='tel' required></label>" +
        "<label>الطلب أو الحجز<textarea name='order' rows='3' required></textarea></label>" +
        "<label>ملاحظات (اختياري)<input name='note'></label>" +
        "<button type='submit'>ابعت الطلب</button>" +
        (p.formSlug ? "" : "<p class='muted small'>الفورم بيشتغل بعد ما تنشر الموقع.</p>") +
        "</form></section>\n";
    }
    return "<!doctype html>\n<html lang='ar' dir='rtl'>\n<head>\n" +
      "<meta charset='utf-8'>\n" +
      "<meta name='viewport' content='width=device-width, initial-scale=1'>\n" +
      "<meta name='theme-color' content='" + style.accent + "'>\n" +
      "<meta name='apple-mobile-web-app-capable' content='yes'>\n" +
      "<meta name='apple-mobile-web-app-title' content='" + esc(String(name).slice(0, 14)) + "'>\n" +
      "<meta name='mobile-web-app-capable' content='yes'>\n" +
      "<link rel='manifest' href='data:application/manifest+json;charset=utf-8," + encodeURIComponent(manifest.json) + "'>\n" +
      (manifest.icon192 ? "<link rel='apple-touch-icon' href='" + manifest.icon192 + "'>\n" : "") +
      "<title>" + esc(name) + "</title>\n" +
      "<style>\n" +
      "*{box-sizing:border-box}\n" +
      "html,body{margin:0;padding:0}\n" +
      "body{background:" + style.bg + ";color:" + style.ink + ";font-family:'Segoe UI',Tahoma,'Noto Sans Arabic',system-ui,sans-serif;line-height:1.8}\n" +
      ".wrap{max-width:880px;margin:0 auto;padding:0 18px}\n" +
      "header{padding:56px 0 40px;background:linear-gradient(180deg," + style.accent2 + ",transparent)}\n" +
      "h1{font-size:clamp(26px,6vw,44px);margin:0 0 12px;line-height:1.25}\n" +
      ".lead{font-size:clamp(15px,2.4vw,19px);color:" + style.muted + ";margin:0 0 24px;white-space:pre-line}\n" +
      ".cta{display:inline-block;background:" + style.accent + ";color:#fff;text-decoration:none;padding:13px 22px;border-radius:12px;font-weight:700}\n" +
      "section{padding:28px 0}\n" +
      ".grid{display:grid;gap:12px;grid-template-columns:repeat(auto-fit,minmax(220px,1fr))}\n" +
      ".card{background:" + style.card + ";border:1px solid " + style.line + ";border-radius:14px;padding:16px}\n" +
      ".card h3{margin:0;font-size:16px}\n" +
      ".muted{color:" + style.muted + "}\n" +
      "footer{border-top:1px solid " + style.line + ";padding:22px 0;color:" + style.muted + ";font-size:13px}\n" +
      ".h2{font-size:20px;margin:0 0 12px}\n" +
      ".order{display:grid;gap:10px;background:" + style.card + ";border:1px solid " + style.line + ";border-radius:14px;padding:16px}\n" +
      ".order label{display:grid;gap:6px;font-size:13px;color:" + style.muted + "}\n" +
      ".order input,.order textarea{width:100%;padding:12px;border:1px solid " + style.line + ";border-radius:10px;font:inherit;background:#fff;color:var(--ink, #1c1c1c)}\n" +
      ".order button{padding:13px;border:0;border-radius:12px;background:" + style.accent + ";color:#fff;font:inherit;font-weight:700}\n" +
      ".small{font-size:12px}\n" +
      "</style>\n</head>\n<body>\n" +
      "<header><div class='wrap'>\n" +
      "<h1>" + esc(name) + "</h1>\n" +
      "<p class='lead'>" + intro + "</p>\n" +
      contact + "\n" +
      "</div></header>\n" +
      "<section class='wrap'><div class='grid'>" + cards + "</div></section>\n" +
      orders +
      "<footer><div class='wrap'>© " + arNum(new Date().getFullYear()) + " " + esc(name) + " — كل الحقوق محفوظة.</div></footer>\n" +
      "<script>if('serviceWorker' in navigator){navigator.serviceWorker.register('/core/sites/sw.js',{scope:'/core/sites/'}).catch(function(){});}</script>\n" +
      "</body>\n</html>";
  }

  /* ---------- النشر ---------- */
  function session() {
    try {
      var parsed = JSON.parse(store.get("core.sb.session", ""));
      if (parsed && parsed.access_token && parsed.user && parsed.user.id) return parsed;
      return null;
    } catch (error) { return null; }
  }

  /* ---------- النشر على GitHub Pages (في مستودع صاحبه) ---------- */
  // من نفس مكان الإعدادات اللي في app.js — مش سطر مكرر هنا
  var GH_OWNER = (window.CoreRepo && window.CoreRepo.owner) || "yy01035336255-svg";
  var GH_REPO = (window.CoreRepo && window.CoreRepo.repo) || "core";
  var GH_BRANCH = "main";
  var GH_PAGES = (window.CoreRepo && window.CoreRepo.pagesBase) ? window.CoreRepo.pagesBase.replace(/\/$/, "") : "https://yy01035336255-svg.github.io/core";
  /* التوكن مش بيتحفظ في المتصفح خلاص:
     بيتخزن في صف المستخدم في سوبابيز (settings.data.keys.github) محمي بـRLS،
     ويفضل في الذاكرة بس للتاب الحالي. أي نسخة قديمة في التخزين المحلي بتتشال أول تحميل. */
  var GH_TOKEN_KEY = "path.gh.token";
  var GH_LEGACY = ["path.gh.token", "core.gh.videoToken"];
  var ghTokenCache = "";

  function ghToken() { return ghTokenCache ? String(ghTokenCache) : ""; }

  function sbSession() {
    /* الجلستين شكلهم مختلف: core.auth.session فيها uid، وcore.sb.session فيها
       user.id. كان بياخد user.id من الأولى فبيطلع فاضي، والفلتر يبقى فاضي،
       وصف المفاتيح ميجيش خالص — فالتوكن يفضل فاضي. */
    var raw = null;
    try { raw = JSON.parse(store.get("core.auth.session") || "null"); } catch (e) { raw = null; }
    if (raw && raw.token) {
      var aid = raw.uid || (raw.user && raw.user.id) || "";
      if (aid) return { token: raw.token, id: String(aid) };
    }
    try { raw = JSON.parse(store.get("core.sb.session") || "null"); } catch (e) { raw = null; }
    if (raw && raw.access_token) {
      var bid = (raw.user && raw.user.id) || raw.uid || "";
      if (bid) return { token: raw.access_token, id: String(bid) };
    }
    return null;
  }

  function sbCfg() { return (window.YC_CONFIG && window.YC_CONFIG.supabase) || {}; }
  function sbHeaders(s) {
    return { apikey: sbCfg().key || "", Authorization: "Bearer " + s.token, "Content-Type": "application/json" };
  }
  function sbUrl() { return (sbCfg().url || "") + "/rest/v1"; }

  function dropLegacy() {
    GH_LEGACY.forEach(function (k) {
      try { store.remove(k); } catch (e) {}
      try { localStorage.removeItem(k); } catch (e) {}
    });
  }

  function readSettings(s) {
    /* عميل الصفحة الأول (YC.rest): fetch خام بالمفتاح العام بيرجع 401 مع الجلسة
       الحالية، وده كان بيخلي YC.ghToken فاضي وكل وظايف GitHub ميتة. */
    if (window.YC && typeof YC.rest === "function") {
      return Promise.resolve(YC.rest("/rest/v1/settings?select=data&user_id=eq." + encodeURIComponent(s.id)))
        .then(function (res) {
          var rows = res && res.body ? res.body : res;
          return Array.isArray(rows) ? rows : [];
        }).catch(function () { return []; });
    }
    return fetch(sbUrl() + "/settings?select=data&user_id=eq." + encodeURIComponent(s.id), { headers: sbHeaders(s) })
      .then(function (r) { return r.ok ? r.json() : []; });
  }

  /* ---------- مفاتيح السيرفر عبر الـWorker (ciphertext بس) ---------- */
  var WORKER_API = "https://core.yy01035336255.workers.dev";

  function workerToken() {
    try {
      var sb = JSON.parse(localStorage.getItem("core.sb.session") || "null");
      if (sb && sb.access_token) return String(sb.access_token);
    } catch (e) {}
    try {
      var au = JSON.parse(localStorage.getItem("core.auth.session") || "null");
      if (au && au.token) return String(au.token);
    } catch (e) {}
    return "";
  }

  async function workerKeys(method, keys) {
    var token = workerToken();
    if (!token) return null;
    var headers = { "Authorization": "Bearer " + token };
    var init = { method: method, headers: headers };
    if (keys) { headers["Content-Type"] = "application/json"; init.body = JSON.stringify({ keys: keys }); }
    try {
      var res = await fetch(WORKER_API + "/api/settings/keys", init);
      if (!res.ok) return null;
      return await res.json().catch(function () { return null; });
    } catch (e) { return null; }
  }

  /* مفاتيح السيرفر بقت مشفّرة برمز الخزنة (settings.data.keys).
     لو الخزنة مقفولة بنرفض نكتب نص مكشوف — الفشل الآمن أحسن من تسريب. */
  async function plainKeysServer(pack) {
    if (!pack) return {};
    if (pack.enc) {
      try {
        var V = window.CoreVault;
        var out = (V && V.decryptJSON) ? await V.decryptJSON(pack) : null;
        return out || {};
      } catch (e) { return {}; }
    }
    return Object.assign({}, pack);
  }

  /* قراءة المفاتيح: الـWorker الأول، وسوبابيز (النسخة القديمة) كخطة تانية */
  async function serverKeys() {
    var pack = await workerKeys("GET");
    if (pack && pack.keys) return await plainKeysServer(pack.keys);
    var s = sbSession();
    if (!s || !s.id || !sbUrl()) return null;
    try {
      var rows = await readSettings(s);
      var data = (rows && rows[0] && rows[0].data) || {};
      return await plainKeysServer(data.keys);
    } catch (e) { return null; }
  }

  async function saveServerToken(value) {
    try {
      var current = await serverKeys();
      var keys = Object.assign({}, current || {});
      if (value) { keys.github = value; } else { delete keys.github; }
      var V = window.CoreVault;
      var pack = (V && V.encryptJSON) ? await V.encryptJSON(keys) : null;
      if (!pack) return false;
      /* نتأكد إننا نقدر نفك اللي كتبناه قبل الكتابة */
      var check = await V.decryptJSON(pack);
      if (!check || JSON.stringify(check) !== JSON.stringify(keys)) return false;
      var saved = await workerKeys("PUT", pack);
      return !!(saved && saved.ok);
    } catch (e) { return false; }
  }

  /* أول تحميل: بننقل أي توكن قديم من التخزين المحلي للسيرفر، وبعدها بنمسحه من المتصفح.
     لو السيرفر فيه توكن بالفعل، السيرفر هو اللي بيكسب والنسخة المحلية بتتشال. */
  function legacyToken() {
    var found = "";
    GH_LEGACY.forEach(function (k) {
      try { var a = store.get(k, ""); if (a) found = String(a); } catch (e) {}
      try { var b = localStorage.getItem(k); if (b) found = String(b); } catch (e) {}
    });
    return found;
  }

  async function loadGhToken() {
    var legacy = legacyToken();
    var keys = await serverKeys();
    var token = (keys && keys.github) || "";
    if (token) { ghTokenCache = String(token); dropLegacy(); return ghTokenCache; }
    if (legacy) {
      ghTokenCache = legacy;
      var ok = await saveServerToken(legacy);
      if (ok) dropLegacy();
      return ghTokenCache;
    }
    dropLegacy();
    return "";
  }

  function setGhToken(token) {
    var clean = String(token || "").trim();
    ghTokenCache = clean;
    dropLegacy();
    saveServerToken(clean);
    return !!clean;
  }

  window.YC = window.YC || {};
  window.YC.ghToken = { get: ghToken, set: setGhToken, load: loadGhToken, clear: function () { return setGhToken(""); } };
  /* جسر مؤقت (٢٧/١٢/٢٠٢٦): المصدر الحقيقي للتوكن هو settings في سوبابيز، والذاكرة للتاب الحالي.
     الجسر ده عشان كود قديم لسه بيقرا localStorage.getItem("path.gh.token") — بياخده من الذاكرة.
     اللي يعدّل بعد كده: استخدم window.YC.ghToken.get() وامسح الجسر. */
  try {
    var _getItem = Storage.prototype.getItem;
    Storage.prototype.getItem = function (key) {
      if (key === "path.gh.token" || key === "core.gh.videoToken") return ghTokenCache || null;
      return _getItem.call(this, key);
    };
  } catch (e) {}
  try {
    document.addEventListener("core:auth-changed", function () { loadGhToken(); });
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", function () { loadGhToken(); });
    else loadGhToken();
  } catch (e) {}

  function ghHeaders(token) {
    return {
      "Authorization": "Bearer " + token,
      "Accept": "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "Content-Type": "application/json"
    };
  }

  function ghCheck(token) {
    var headers = ghHeaders(token);
    return fetch("https://api.github.com/user", { headers: headers }).then(function (response) {
      if (response.status === 401) throw new Error("المفتاح مش مقبول — اتأكد إنك نسخته كامل.");
      if (!response.ok) throw new Error("مش قادر أتأكد من المفتاح — جرّب تاني.");
      return response.json();
    }).then(function (user) {
      return fetch("https://api.github.com/repos/" + GH_OWNER + "/" + GH_REPO, { headers: headers }).then(function (response) {
        if (!response.ok) throw new Error("المفتاح مش عنده وصول للمستودع بتاعك — اختار " + GH_REPO + " وقت إنشاء المفتاح.");
        return { login: user && user.login ? user.login : "" };
      });
    });
  }

  function toBase64(text) {
    try {
      return btoa(unescape(encodeURIComponent(text)));
    } catch (error) {
      return "";
    }
  }

  /* ---------- الطلبات: نفس نظام الفورمات الموجود في اللوحة ---------- */
  function createOrderForm(project) {
    var sess = session();
    if (!sess) {
      return Promise.reject(new Error("عشان الموقع ياخد طلبات، محتاج تدخل بحسابك المجاني في اللوحة مرة واحدة (الإعدادات ← الحساب والمزامنة) وبعدها ارجع انشر."));
    }
    var name = String(project.name || "مشروعي").slice(0, 50) + " — طلبات";
    return fetch(FORMS_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": "Bearer " + sess.access_token },
      body: JSON.stringify({ action: "create_form", name: name, slug: slugify(project.name), fields: ORDER_FIELDS })
    }).then(function (response) {
      if (response.status === 401) throw new Error("الحساب محتاج تسجيل دخول تاني — ادخل من الإعدادات وجرب.");
      if (!response.ok) throw new Error("مش قادر أجهّز الفورم — جرّب تاني.");
      return response.json();
    }).then(function (data) {
      var form = data && data.form;
      if (!form || !form.slug) throw new Error("مش قادر أجهّز الفورم — جرّب تاني.");
      return fetch(FORMS_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": "Bearer " + sess.access_token },
        body: JSON.stringify({ action: "toggle", id: form.id, open: true })
      }).then(function () {
        return { slug: form.slug, id: form.id };
      });
    });
  }

  function ensureOrderForm(project) {
    if (project.formSlug) return Promise.resolve({ slug: project.formSlug, id: project.formId || "" });
    return createOrderForm(project).then(function (form) {
      project.formSlug = form.slug;
      project.formId = form.id;
      save();
      return form;
    });
  }

  function openFormsSection() {
    var item = document.querySelector('.section-item[data-open="forms"]');
    if (item) { item.click(); return true; }
    return false;
  }

  function ghPathOf(slug) {
    return "sites/" + slug + ".html";
  }

  function publish(html, name, isPublic) {
    var token = ghToken();
    if (!token) return Promise.reject(new Error("محتاج تحط مفتاح جيت هاب مرة واحدة عشان يبقى فيه لينك."));
    var path = ghPathOf(name);
    var content = toBase64(html);
    var api = "https://api.github.com/repos/" + GH_OWNER + "/" + GH_REPO + "/contents/" + path;
    var want = String(content).replace(/\s+/g, "");

    /* ١) نجيب sha الملف لو موجود — من غيره جيت هاب بيرفض التعديل بـ422
          والكود القديم كان بيعتبر الـ422 نجاح ويرجّع لينك وهمي. */
    return fetch(api + "?ref=" + GH_BRANCH, { headers: ghHeaders(token) })
      .then(function (response) {
        if (response.status === 404) return null;
        if (response.status === 401 || response.status === 403) throw new Error("المفتاح مش مسموح له يقرا المستودع — اتأكد إن صلاحية Contents = Read and write.");
        return response.ok ? response.json() : null;
      })
      .then(function (existing) {
        var body = { message: "site: " + name, content: content, branch: GH_BRANCH };
        if (existing && existing.sha) body.sha = existing.sha;
        return fetch(api, { method: "PUT", headers: ghHeaders(token), body: JSON.stringify(body) });
      })
      .then(function (response) {
        if (response.status === 401 || response.status === 403) throw new Error("المفتاح مش مسموح له يكتب في المستودع — اتأكد إن صلاحية Contents = Read and write.");
        if (response.status === 409 || response.status === 422) throw new Error("الملف اتغيّر من حد تاني وقت النشر — اضغط انشر تاني.");
        if (!response.ok) throw new Error("مش قادر أنشر الموقع (HTTP " + response.status + ") — جرّب تاني بعد شوية.");
        return true;
      })
      /* ٢) تحقق فعلي: نقرا الملف من الريبو ونقارن المحتوى. مفيش «تم» من غير ده. */
      .then(function () {
        return fetch(api + "?ref=" + GH_BRANCH + "&cb=" + Date.now(), { headers: ghHeaders(token) })
          .then(function (response) { return response.ok ? response.json() : null; })
          .then(function (file) {
            var got = file && file.content ? String(file.content).replace(/\s+/g, "") : "";
            if (!got || got !== want) {
              throw new Error("النشر ما اتأكدش — الملف اللي في الريبو مش مطابق اللي اتبعت. جرّب تاني، ولو اتكرر قول لمستر يوسف.");
            }
            return { path: path, url: GH_PAGES + "/" + path, isPublic: true, verified: true };
          });
      });
  }

  function unpublish(path) {
    var token = ghToken();
    if (!token) return Promise.reject(new Error("محتاج مفتاح جيت هاب الأول."));
    if (!path) return Promise.reject(new Error("مفيش موقع منشور."));
    var headers = ghHeaders(token);
    var api = "https://api.github.com/repos/" + GH_OWNER + "/" + GH_REPO + "/contents/" + path;
    return fetch(api + "?ref=" + GH_BRANCH, { headers: headers }).then(function (response) {
      if (response.status === 404) return { sha: "" };
      if (!response.ok) throw new Error("مش قادر أوصل للملف — جرّب تاني.");
      return response.json();
    }).then(function (file) {
      if (!file || !file.sha) return { removed: true };
      return fetch(api, {
        method: "DELETE",
        headers: headers,
        body: JSON.stringify({ message: "site removed: " + path, sha: file.sha, branch: GH_BRANCH })
      }).then(function (response) {
        if (!response.ok && response.status !== 404) throw new Error("مش قادر أقفل الموقع — جرّب تاني.");
        return { removed: true };
      });
    });
  }

  /* ---------- المشروع في مساحة المشروع (نفس الموديل) ---------- */
  function syncWorkspace(project) {
    try {
      var raw = store.get(WS_KEY, "");
      var data = raw ? JSON.parse(raw) : { projects: [], activeId: "" };
      if (!data || !Array.isArray(data.projects)) data = { projects: [], activeId: "" };
      var id = project.workspaceId;
      var existing = data.projects.find(function (p) { return p.id === id; });
      var tasks = [
        { id: "t-brief", text: "اكتب الفكرة", done: true },
        { id: "t-build", text: "اعمل الموقع", done: !!project.html },
        { id: "t-publish", text: "انشر وخد اللينك", done: !!project.url }
      ];
      if (existing) {
        existing.name = project.name || existing.name;
        existing.brief = project.pitch || existing.brief;
        existing.tasks = tasks;
        existing.updatedAt = new Date().toISOString();
        if (project.url) {
          var has = existing.links.some(function (l) { return l.url === project.url; });
          if (!has) existing.links.unshift({ id: "l-" + Date.now().toString(36), label: "لينك الموقع", url: project.url, at: new Date().toISOString() });
        }
      } else {
        id = "p" + Date.now().toString(36) + Math.floor(Math.random() * 1000).toString(36);
        project.workspaceId = id;
        data.projects.unshift({
          id: id,
          name: project.name || "مشروع",
          brief: project.pitch || "",
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          tasks: tasks,
          notes: [],
          links: project.url ? [{ id: "l-" + Date.now().toString(36), label: "لينك الموقع", url: project.url, at: new Date().toISOString() }] : []
        });
      }
      store.set(WS_KEY, JSON.stringify(data));
      return true;
    } catch (error) { return false; }
  }

  function initPathPanel() {
    var nameEl = $("pt-name"), pitchEl = $("pt-pitch"), phoneEl = $("pt-phone");
    var stylesEl = $("pt-styles"), previewEl = $("pt-preview"), linkEl = $("pt-link");
    var statusEl = $("pt-status"), noteEl = $("pt-built-note"), authNote = $("pt-auth-note");
    if (!nameEl || !stylesEl) return;

    var project = { step: 1, name: "", pitch: "", phone: "", style: "calm", html: "", url: "", path: "", isPublic: false, workspaceId: "" };

    // رقم التواصل بيتبعت بس لو هو كتبه بنفسه. الحقل الفاضي يفضل فاضي،
    // والأوتوفيل بتاع المتصفح مابيحطش رقمه في مشروع من غير ما يطلبه.
    var phoneTouched = false;
    if (phoneEl) phoneEl.addEventListener("input", function () { phoneTouched = true; });
    function readPhone() {
      if (!phoneTouched) return String(project.phone || "").slice(0, 20);
      return digitsOnly(phoneEl ? phoneEl.value : "").slice(0, 20);
    }

    function setStatus(text, tone) {
      if (!statusEl) return;
      statusEl.textContent = text || "";
      statusEl.className = "status" + (tone ? " " + tone : "");
    }

    function save() {
      try { return store.set(KEY, JSON.stringify(project)); } catch (error) { return false; }
    }

    function load() {
      try {
        var raw = store.get(KEY, "");
        if (!raw) return false;
        var data = JSON.parse(raw);
        if (!data || typeof data !== "object") return false;
        project = {
          step: Number(data.step) || 1,
          name: String(data.name || "").slice(0, 120),
          pitch: String(data.pitch || "").slice(0, 2000),
          phone: digitsOnly(data.phone).slice(0, 20),
          style: STYLES[data.style] ? data.style : "calm",
          html: String(data.html || ""),
          url: String(data.url || ""),
          path: String(data.path || ""),
          isPublic: !!data.isPublic,
          workspaceId: String(data.workspaceId || "")
        };
        return true;
      } catch (error) { return false; }
    }

    function showStep(step) {
      project.step = step;
      [1, 2, 3, 4].forEach(function (n) {
        var block = $("pt-step-" + n);
        if (block) block.hidden = n !== step;
      });
      var steps = document.querySelectorAll("#pt-steps li");
      Array.prototype.forEach.call(steps, function (li) {
        var n = Number(li.getAttribute("data-step"));
        li.className = n === step ? "pt-step-on" : (n < step ? "pt-step-done" : "");
      });
      save();
    }

    function renderStyles() {
      stylesEl.innerHTML = "";
      Object.keys(STYLES).forEach(function (key) {
        var style = STYLES[key];
        var btn = document.createElement("button");
        btn.type = "button";
        btn.className = "pt-style" + (project.style === key ? " pt-style-on" : "");
        btn.setAttribute("data-style", key);
        btn.setAttribute("aria-pressed", project.style === key ? "true" : "false");
        var dot = document.createElement("span");
        dot.className = "pt-dot";
        dot.style.background = style.accent;
        var name = document.createElement("span");
        name.className = "pt-style-name";
        name.textContent = style.label;
        var hint = document.createElement("span");
        hint.className = "pt-style-hint";
        hint.textContent = style.hint;
        btn.appendChild(dot);
        btn.appendChild(name);
        btn.appendChild(hint);
        stylesEl.appendChild(btn);
      });
    }

    function refreshPreview() {
      if (!previewEl) return;
      if (!project.html) { previewEl.removeAttribute("srcdoc"); return; }
      previewEl.setAttribute("srcdoc", project.html);
    }

    function refreshAuthNote() {
      if (authNote) authNote.hidden = true;
      var settingsBtn = $("pt-open-settings");
      if (settingsBtn) settingsBtn.hidden = true;
    }

    function bindPublicNow() {
      var publicNow = $("pt-public-now");
      if (!publicNow) return;
      publicNow.addEventListener("change", function () {
        var warnNow = $("pt-public-now-warn");
        if (warnNow) warnNow.hidden = !publicNow.checked;
        var btn = $("pt-publish");
        if (btn) btn.textContent = publicNow.checked ? "انشر وخد اللينك" : "احفظ الموقع";
        project.isPublic = publicNow.checked;
        save();
        if (publicNow.checked && !ghToken()) showTokenPanel(true);
        else if (!publicNow.checked) showTokenPanel(false);
      });
    }

    function showTokenPanel(show) {
      var wrap = $("pt-token-wrap");
      if (!wrap) return;
      wrap.hidden = !show;
      if (show) {
        var field = $("pt-token");
        if (field && !field.value) field.value = "";
        var wrapEl = wrap;
        if (wrapEl.scrollIntoView) { try { wrapEl.scrollIntoView({ behavior: "smooth", block: "center" }); } catch (error) { /* مفيش */ } }
      }
    }

    function refreshTokenState() {
      var has = !!ghToken();
      var clearBtn = $("pt-token-clear");
      if (clearBtn) clearBtn.hidden = !has;
      var note = $("pt-token-state");
      if (note) {
        note.textContent = has ?"المفتاح محفوظ على جهازك":"لسه مفيش مفتاح محفوظ.";
        note.className = "hint" + (has ? " pt-ok" : "");
      }
    }

    function refreshLink() {
      if (linkEl) linkEl.value = project.url || "";
      var row = $("pt-link-row");
      if (row) row.hidden = !project.url;
      var pub = $("pt-public");
      if (pub) pub.checked = !!project.isPublic;
      var warn = $("pt-public-warn");
      if (warn) warn.hidden = !project.isPublic;
      var done = $("pt-done-note");
      if (done) {
        done.textContent = project.url
          ? "ده لينك موقعك — شغال على أي متصفح. تقدر تقفله في أي وقت."
          : "الموقع محفوظ على حسابك ومقفول — مفيش لينك يفتح لحد دلوقتي. فعّل الخيار تحت لو عايز لينك.";
      }
    }

    function build() {
      var name = String(nameEl.value || "").trim();
      var pitch = String(pitchEl.value || "").trim();
      if (name.length < 2) { setStatus("اكتب اسم المشروع الأول.", "bad"); showStep(1); nameEl.focus(); return false; }
      if (pitch.length < 10) { setStatus("اكتب سطرين عن اللي بتقدمه — ١٠ حروف على الأقل.", "bad"); showStep(1); pitchEl.focus(); return false; }
      project.name = name.slice(0, 120);
      project.pitch = pitch.slice(0, 2000);
      project.phone = readPhone();
      project.html = buildSite(project);
      save();
      syncWorkspace(project);
      if (noteEl) noteEl.textContent = "الموقع جاهز — " + arNum(Math.max(1, Math.round(project.html.length / 1024))) + " كيلو، وشغال على الموبايل والكمبيوتر. بص عليه تحت، ولو عايز تعدّل ارجع للخطوة الأولى.";
      refreshPreview();
      refreshAuthNote();
      showStep(3);
      setStatus("", "");
      return true;
    }

    /* ---------- الأزرار ---------- */
    var next1 = $("pt-next-1");
    if (next1) next1.addEventListener("click", function () {
      var name = String(nameEl.value || "").trim();
      var pitch = String(pitchEl.value || "").trim();
      if (name.length < 2) { setStatus("اكتب اسم المشروع الأول.", "bad"); nameEl.focus(); return; }
      if (pitch.length < 10) { setStatus("اكتب سطرين عن اللي بتقدمه.", "bad"); pitchEl.focus(); return; }
      project.name = name.slice(0, 120);
      project.pitch = pitch.slice(0, 2000);
      project.phone = readPhone();
      save();
      syncWorkspace(project);
      renderStyles();
      showStep(2);
      setStatus("تمام — اختار الشكل دلوقتي.", "ok");
    });

    stylesEl.addEventListener("click", function (event) {
      var btn = event.target.closest ? event.target.closest("[data-style]") : null;
      if (!btn) return;
      project.style = btn.getAttribute("data-style");
      renderStyles();
      save();
    });

    var back2 = $("pt-back-2");
    if (back2) back2.addEventListener("click", function () { showStep(1); setStatus("", ""); });

    var buildBtn = $("pt-build");
    if (buildBtn) buildBtn.addEventListener("click", build);

    var editBtn = $("pt-edit"), editBtn2 = $("pt-edit-2");
    [editBtn, editBtn2].forEach(function (btn) {
      if (!btn) return;
      btn.addEventListener("click", function () {
        nameEl.value = project.name;
        pitchEl.value = project.pitch;
        if (phoneEl) phoneEl.value = project.phone;
        showStep(1);
        setStatus("عدّل اللي عايزه ودوس كمّل تاني.", "");
      });
    });

    var downloadBtn = $("pt-download");
    if (downloadBtn) {
      downloadBtn.addEventListener("click", function () {
        if (!project.html) { setStatus("اعمل الموقع الأول.", "bad"); return; }
        try {
          var blob = new Blob([project.html], { type: "text/html;charset=utf-8" });
          var url = URL.createObjectURL(blob);
          var link = document.createElement("a");
          link.href = url;
          link.download = (project.name || "site") + ".html";
          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);
          setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
          setStatus("نزّل ملف الموقع — تقدر تحتفظ بيه.","ok");
        } catch (error) { setStatus("التنزيل اتمنع.", "bad"); }
      });
    }

    var publishBtn = $("pt-publish");
    if (publishBtn) {
      publishBtn.addEventListener("click", function () {
        if (!project.html) { setStatus("اعمل الموقع الأول.", "bad"); showStep(1); return; }
        var wantPublic = !!($("pt-public-now") && $("pt-public-now").checked);
        if (!wantPublic) {
          project.url = "";
          project.path = "";
          project.isPublic = false;
          save();
          syncWorkspace(project);
          refreshLink();
          showStep(4);
          setStatus("الموقع جاهز ومحفوظ عندك — مفيش لينك لحد دلوقتي، وتقدر تعمل لينك في أي وقت.","ok");
          return;
        }
        if (!ghToken()) {
          showTokenPanel(true);
          setStatus("عشان يبقى فيه لينك، محتاج مفتاح جيت هاب مرة واحدة — الخطوات تحت.", "bad");
          return;
        }
        publishBtn.disabled = true;
        setStatus(project.takesOrders ? "بجهّز الفورم وبينشر…" : "بينشر…", "ok");
        var ready = project.takesOrders
          ? ensureOrderForm(project).then(function () {
              project.html = buildSite(project);
              save();
              refreshPreview();
            })
          : Promise.resolve();
        ready.then(function () {
          return publish(project.html, slugify(project.name), wantPublic);
        }).then(function (result) {
          project.url = result.url;
          project.path = result.path;
          project.isPublic = result.isPublic;
          save();
          syncWorkspace(project);
          refreshLink();
          showStep(4);
          var ordersBtn = $("pt-see-orders");
          if (ordersBtn) ordersBtn.hidden = !project.formSlug;
          setStatus(project.formSlug
            ?"الموقع اتنشر والفورم شغال — أي طلب جديد هيظهر في «فورمات» عندك."
            :"الموقع اتنشر — اللينك تحت، وبيبقى شغال خلال دقيقة تقريبًا.","ok");
        }).catch(function (error) {
          setStatus(String((error && error.message) || "النشر فشل — جرّب تاني."), "bad");
        }).then(function () { publishBtn.disabled = false; });
      });
    }

    var ordersSwitch = $("pt-orders");
    if (ordersSwitch) {
      ordersSwitch.addEventListener("change", function () {
        project.takesOrders = ordersSwitch.checked;
        var note = $("pt-orders-note");
        if (note) note.hidden = false;
        save();
        if (project.html) {
          project.html = buildSite(project);
          refreshPreview();
        }
      });
    }

    var seeOrders = $("pt-see-orders");
    if (seeOrders) {
      seeOrders.addEventListener("click", function () {
        if (!openFormsSection()) setStatus("الطلبات في قسم «فورمات» جوه اللوحة.", "");
      });
    }

    var copyBtn = $("pt-copy");
    if (copyBtn) {
      copyBtn.addEventListener("click", function () {
        if (!project.url) { setStatus("مفيش لينك لسه.", "bad"); return; }
        try {
          navigator.clipboard.writeText(project.url);
          setStatus("اللينك اتنسخ","ok");
        } catch (error) {
          if (linkEl) linkEl.select();
          setStatus("اختار اللينك وانسخه من الإدخال.", "");
        }
      });
    }

    var publicEl = $("pt-public");
    if (publicEl) {
      publicEl.addEventListener("change", function () {
        var warn = $("pt-public-warn");
        if (warn) warn.hidden = !publicEl.checked;
        if (publicEl.checked && !ghToken()) {
          publicEl.checked = false;
          showTokenPanel(true);
          setStatus("محتاج مفتاح جيت هاب مرة واحدة عشان اللينك — الخطوات تحت.", "bad");
          return;
        }
        setStatus("بنحدّث…", "ok");
        var action = publicEl.checked
          ? publish(project.html, project.path ? project.path.split("/").pop().replace(/\.html$/, "") : slugify(project.name), true)
          : unpublish(project.path).then(function () { return { url: "", path: "", isPublic: false }; });
        action.then(function (result) {
          project.url = result.url;
          project.path = result.path;
          project.isPublic = result.isPublic;
          save();
          syncWorkspace(project);
          refreshLink();
          setStatus(result.isPublic ? "بقى فيه لينك — أي حد معاه اللينك يفتحه، وبيشتغل خلال دقيقة." : "اللينك اتشال — مفيش حد يفتح الموقع دلوقتي.", "ok");
        }).catch(function (error) {
          publicEl.checked = !publicEl.checked;
          setStatus(String((error && error.message) || "مش قادر أغيّر الخصوصية."), "bad");
        });
      });
    }

    var downBtn = $("pt-take-down");
    if (downBtn) {
      downBtn.addEventListener("click", function () {
        if (!project.path) { setStatus("مفيش موقع منشور.", "bad"); return; }
        if (!window.confirm("هتقفل اللينك ومحدش هيفتحه تاني. متأكد؟")) return;
        unpublish(project.path).then(function () {
          project.url = "";
          project.path = "";
          project.isPublic = false;
          save();
          refreshLink();
          showStep(3);
          setStatus("اللينك اتقفل — الموقع اتشال، وتقدر تنشره تاني في أي وقت.","ok");
        }).catch(function (error) {
          setStatus(String((error && error.message) || "مش قادر أقفل اللينك."), "bad");
        });
      });
    }


    var tokenSave = $("pt-token-save");
    if (tokenSave) {
      tokenSave.addEventListener("click", function () {
        var field = $("pt-token");
        var value = field ? String(field.value || "").trim() : "";
        var tStatus = $("pt-token-status");
        function tokenMsg(text, tone) {
          if (!tStatus) return;
          tStatus.textContent = text;
          tStatus.className = "status" + (tone ? " " + tone : "");
        }
        if (value.length < 20) { tokenMsg("الصق المفتاح كامل — بيبدأ بـ github_pat_ أو ghp_.", "bad"); return; }
        tokenMsg("بتأكد من المفتاح…", "ok");
        ghCheck(value).then(function (info) {
          setGhToken(value);
          refreshTokenState();
          showTokenPanel(false);
          tokenMsg("", "");
          setStatus("المفتاح اتظبط — دوس انشر تاني.","ok");
          if (field) field.value = "";
        }).catch(function (error) {
          tokenMsg(String((error && error.message) || "المفتاح مش مقبول."), "bad");
        });
      });
    }

    var tokenClear = $("pt-token-clear");
    if (tokenClear) {
      tokenClear.addEventListener("click", function () {
        setGhToken("");
        refreshTokenState();
        setStatus("المفتاح اتشال من جهازك.", "ok");
      });
    }

    /* ---------- استرجاع ---------- */
    var had = load();
    if (had) {
      nameEl.value = project.name;
      pitchEl.value = project.pitch;
      if (phoneEl) phoneEl.value = project.phone;
      renderStyles();
      refreshPreview();
      refreshLink();
      refreshAuthNote();
      if (ordersSwitch) ordersSwitch.checked = !!project.takesOrders;
      var ordersBtn = $("pt-see-orders");
      if (ordersBtn) ordersBtn.hidden = !project.formSlug;
      if (project.step === 4 && project.url) showStep(4);
      else if (project.html) showStep(3);
      else showStep(1);
      if (noteEl && project.html) noteEl.textContent = "ده آخر موقع عملته — تقدر تنشره أو تعدّله.";
    } else {
      renderStyles();
      showStep(1);
      setStatus("ابدأ باسم المشروع، وبعدين سطرين عن اللي بتقدمه.", "");
    }
    refreshAuthNote();
    refreshTokenState();
    bindPublicNow();
  }

  window.CorePath = {
    init: initPathPanel,
    buildSite: buildSite,
    publish: publish,
    unpublish: unpublish,
    ghToken: ghToken,
    setGhToken: setGhToken,
    ghCheck: ghCheck,
    toBase64: toBase64,
    GH_TOKEN_KEY: GH_TOKEN_KEY,
    esc: esc,
    splitPoints: splitPoints,
    digitsOnly: digitsOnly,
    slugify: slugify,
    syncWorkspace: syncWorkspace,
    STYLES: STYLES,
    KEY: KEY
  };

  try { initPathPanel(); } catch (error) { console.error("path panel failed", error); }
})();
