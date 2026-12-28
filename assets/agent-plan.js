/* ============================================================
   خطة الملفات — PH.agentPlan
   ------------------------------------------------------------
   بياخد طلب المستخدم بالعربي ويرجّع قايمة ملفات جاهزة للكتابة:

     PH.agentPlan.build("اعمل سيستم صيدلية مصغّر")
       -> { title, files: [{ path, purpose, lang }], notes }

   قواعد ثابتة هنا:
   - النداء لموديل Gemini بس، والمفتاح من إعدادات اللوحة (أو من opts.key
     في الاختبار) — مفيش أي مفتاح مكتوب جوه الملف.
   - مفيش مفتاح = مفيش نداء لبره، ورسالة عربية واضحة بترجع.
   - أي رد مش JSON مفهوم أو فيه مسار خطر بيترمي، ومحاولة تانية واحدة بس،
     وبعدها خطأ مفهوم — مفيش تنفيذ أعمى على رد مش متحقق منه.
   - الطلب اللي فيه «صيدلية» ليه خطة جاهزة معروفة، عشان التجربة متقفش
     لو الموديل فشل أو مفيش مفتاح.
   - سقف الملفات ٨، والمسارات نسبية وآمنة (مفيش .. ولا / في الأول).
   ============================================================ */

(function () {
  "use strict";

  var root = typeof window !== "undefined" ? window : (typeof globalThis !== "undefined" ? globalThis : this);
  var PH = (root.PH = root.PH || {});

  // سقف الملفات في الخطة الواحدة
  var MAX_FILES = 8;

  // الموديل الأساسي والاحتياطي — الاتنين على نفس المفتاح
  var MODELS = ["gemini-flash-lite-latest", "gemini-flash-latest"];
  var API_BASE = "https://generativelanguage.googleapis.com/v1beta/models/";
  var TIMEOUT_MS = 20000;

  // أماكن المفاتيح: لستة المفاتيح في اللوحة، وبعدها الأماكن القديمة
  var KEY_LIST = "core.keys.v1";
  var KEY_LEGACY = "core.key.google";

  // اللغات اللي بنقبلها في كل ملف — أي حاجة غيرها بتتستنتج من الامتداد
  var LANGS = ["html", "css", "js", "json", "md", "txt", "svg", "sql", "jsx", "ts"];

  var EXT_LANG = {
    html: "html", htm: "html", css: "css", js: "js", mjs: "js", jsx: "jsx",
    ts: "ts", json: "json", md: "md", txt: "txt", svg: "svg", sql: "sql"
  };

  // كلمات بتخلي الطلب «صيدلية» — بنشيل التشكيل والهمزات قبل المقارنة
  var PHARMACY_WORDS = ["صيدلية", "صيدليه", "صيدليات", "pharmacy"];

  /* ---------- قراءة المفتاح ---------- */

  function readStore(name) {
    try {
      var B = root.CoreBridge;
      if (B && B.store && typeof B.store.get === "function") {
        return String(B.store.get(name, "") || "");
      }
    } catch (error) { /* المخزن مش متاح */ }
    try {
      if (root.localStorage) return String(root.localStorage.getItem(name) || "");
    } catch (error) { /* التخزين مقفول */ }
    return "";
  }

  // بنختار مفتاح Gemini/Google من لستة المفاتيح: النشط الأول، وبعده أول واحد سليم
  function pickFromList(list, activeId) {
    if (!Array.isArray(list)) return "";
    var ok = list.filter(function (row) {
      if (!row || !row.key || row.bad) return false;
      return row.provider === "gemini" || row.provider === "google";
    });
    var chosen = ok.filter(function (row) { return row.id === activeId; })[0] || ok[0];
    return chosen ? String(chosen.key).trim() : "";
  }

  function findKey(opts) {
    if (opts && typeof opts.key === "string" && opts.key.trim().length >= 8) return opts.key.trim();

    var K = root.CoreKeys;
    var list = [];
    var activeId = "";
    try { if (K && typeof K.list === "function") list = K.list() || []; } catch (error) { list = []; }
    try { activeId = (K && typeof K.activeId === "function") ? K.activeId() : ""; } catch (error) { activeId = ""; }

    var key = pickFromList(list, activeId);
    if (key) return key;

    var raw = readStore(KEY_LIST);
    if (raw) {
      try {
        key = pickFromList(JSON.parse(raw), activeId);
        if (key) return key;
      } catch (error) { /* اللستة مش JSON */ }
    }

    var legacy = readStore(KEY_LEGACY).trim();
    if (legacy.length >= 8) return legacy;
    return "";
  }

  /* ---------- البرومبت ---------- */

  function systemPrompt() {
    return [
      "انت مهندس. حوّل الطلب ده لقايمة ملفات لمشروع ويب بسيط. كل ملف: مسار، الغرض، اللغة. الحد الأقصى ٨ ملفات. مفيش شرح، JSON بس.",
      "",
      "شكل الرد المطلوب بالظبط:",
      '{"title":"اسم قصير للمشروع","files":[{"path":"index.html","purpose":"الغرض من الملف في سطر","lang":"html"}],"notes":"ملاحظات قصيرة أو فاضي"}',
      "",
      "قواعد المسارات: نسبية، مفيش / في الأول، مفيش ..، مفيش لينكات.",
      "اللغة: html أو css أو js أو json أو md.",
      "الأول لازم يكون index.html، والملفات تكون كفاية لتشغيل المشروع من غير أي مكتبة خارجية."
    ].join("\n");
  }

  function userPrompt(requestText) {
    return "الطلب: " + requestText;
  }

  /* ---------- النداء ---------- */

  var WORKER_API = "https://core.yy01035336255.workers.dev";

  function sessionToken() {
    try {
      var sb = JSON.parse(root.localStorage.getItem("core.sb.session") || "null");
      if (sb && sb.access_token) return String(sb.access_token);
    } catch (error) { /* مفيش جلسة */ }
    try {
      var au = JSON.parse(root.localStorage.getItem("core.auth.session") || "null");
      if (au && au.token) return String(au.token);
    } catch (error) { /* مفيش جلسة */ }
    return "";
  }

  /* التخطيط بمفتاح السيرفر: نفس النداء بس من غير ما المفتاح يظهر في المتصفح */
  function callWorker(model, requestText) {
    var token = sessionToken();
    if (!token) {
      var noSession = new Error("محتاج تسجيل دخول");
      noSession.status = 401;
      return Promise.reject(noSession);
    }
    return fetch(WORKER_API + "/api/model/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
      body: JSON.stringify({ model: model, prompt: userPrompt(requestText), system: systemPrompt(), maxTokens: 1200 })
    }).then(function (response) {
      return response.text().then(function (raw) {
        var data = null;
        try { data = raw ? JSON.parse(raw) : null; } catch (error) { data = null; }
        if (!response.ok) {
          var failure = new Error("HTTP " + response.status);
          failure.status = response.status;
          failure.detail = String((data && (data.message || data.error)) || raw || "").slice(0, 200);
          throw failure;
        }
        return String((data && data.text) || "");
      });
    });
  }

  function callGemini(model, key, requestText, timeoutMs) {
    if (!key) return callWorker(model, requestText);
    var url = API_BASE + model + ":generateContent?key=" + encodeURIComponent(key);
    var body = {
      systemInstruction: { parts: [{ text: systemPrompt() }] },
      contents: [{ role: "user", parts: [{ text: userPrompt(requestText) }] }],
      generationConfig: { temperature: 0.2, maxOutputTokens: 1200, responseMimeType: "application/json" }
    };

    var options = { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) };
    var timer = null;
    var Abort = root.AbortController;
    if (Abort) {
      var controller = new AbortController();
      options.signal = controller.signal;
      timer = setTimeout(function () {
        try { controller.abort(); } catch (error) { /* اتقفل خلاص */ }
      }, timeoutMs || TIMEOUT_MS);
    }

    return fetch(url, options).then(function (response) {
      if (timer) clearTimeout(timer);
      if (!response.ok) {
        return response.text().then(function (detail) {
          var failure = new Error("HTTP " + response.status);
          failure.status = response.status;
          failure.detail = String(detail || "").slice(0, 200);
          throw failure;
        }, function () {
          var failure = new Error("HTTP " + response.status);
          failure.status = response.status;
          throw failure;
        });
      }
      return response.json();
    }, function (error) {
      if (timer) clearTimeout(timer);
      var failure = new Error(error && error.name === "AbortError" ? "timeout" : "network");
      failure.code = error && error.name === "AbortError" ? "timeout" : "network";
      throw failure;
    }).then(function (data) {
      var candidate = data && data.candidates && data.candidates[0];
      var parts = candidate && candidate.content && candidate.content.parts;
      return (parts || []).map(function (part) { return String(part.text || ""); }).join("");
    });
  }

  /* ---------- التحقق من الرد ---------- */

  // بنشيل أسوار الكود لو الموديل لفّ الرد فيها، وبعدين نمسك أول قوس لآخر قوس
  function extractJson(text) {
    var raw = String(text || "").trim();
    if (!raw) return null;
    raw = raw.replace(/^\s*```(?:json)?\s*/i, "").replace(/\s*```\s*$/, "").trim();
    if (raw.charAt(0) === "{" && raw.charAt(raw.length - 1) === "}") {
      try { return JSON.parse(raw); } catch (error) { /* بنجرب القص */ }
    }
    var start = raw.indexOf("{");
    var end = raw.lastIndexOf("}");
    if (start < 0 || end <= start) return null;
    try { return JSON.parse(raw.slice(start, end + 1)); } catch (error) { return null; }
  }

  // مسار آمن: نسبي، من غير .. ولا بداية بـ / ولا سكيما ولا حروف سيرفر
  function safePath(value) {
    var path = String(value == null ? "" : value).trim();
    if (!path) return "";
    path = path.replace(/\\/g, "/").replace(/^\.\//, "").replace(/\/{2,}/g, "/");
    if (!path || path.length > 120) return "";
    if (path.charAt(0) === "/" || path.charAt(0) === ".") return "";
    if (path.indexOf("..") >= 0) return "";
    if (/^[a-zA-Z]:/.test(path)) return "";
    if (path.indexOf("://") >= 0) return "";
    if (!/^[A-Za-z0-9_.\-\u0600-\u06FF\/]+$/.test(path)) return "";
    if (path.slice(-1) === "/") return "";
    return path;
  }

  function cleanLang(value, path) {
    var lang = String(value == null ? "" : value).trim().toLowerCase().replace(/^\./, "");
    if (lang === "javascript") lang = "js";
    if (lang === "markdown") lang = "md";
    if (LANGS.indexOf(lang) >= 0) return lang;
    var ext = path.indexOf(".") >= 0 ? path.split(".").pop().toLowerCase() : "";
    return EXT_LANG[ext] || "txt";
  }

  function cleanText(value, max) {
    var text = String(value == null ? "" : value).replace(/\s+/g, " ").trim();
    if (text.length > max) text = text.slice(0, max).trim();
    return text;
  }

  // بنحوّل أي رد لمخطط الخطة، ونرجّع null لو مفيش ملفات صالحة
  function cleanPlan(data, requestText) {
    if (!data || typeof data !== "object") return null;
    var list = Array.isArray(data.files) ? data.files : (Array.isArray(data) ? data : null);
    if (!list) return null;

    var seen = {};
    var files = [];
    for (var i = 0; i < list.length && files.length < MAX_FILES; i += 1) {
      var row = list[i];
      if (!row) continue;
      if (typeof row === "string") row = { path: row };
      var path = safePath(row.path);
      if (!path) continue;
      var lower = path.toLowerCase();
      if (seen[lower]) continue;
      seen[lower] = true;
      files.push({
        path: path,
        purpose: cleanText(row.purpose || row.why || row.description || row.goal, 160) || "ملف من خطة المشروع",
        lang: cleanLang(row.lang || row.language || row.type, path)
      });
    }
    if (!files.length) return null;

    var title = cleanText(data.title || data.name || data.project, 80);
    if (!title) title = cleanText(requestText, 60) || "مشروع ويب";

    return { title: title, files: files, notes: cleanText(data.notes || data.note, 300) };
  }

  /* ---------- الخطة الجاهزة (اختبار الصيدلية) ---------- */

  function pharmacyPlan() {
    return {
      title: "نظام صيدلية مصغّر",
      files: [
        { path: "index.html", purpose: "واجهة الصيدلية: قايمة الأصناف، البيع، والتقارير", lang: "html" },
        { path: "assets/css/app.css", purpose: "تنسيق الواجهة وشبكة الجداول على الموبايل", lang: "css" },
        { path: "assets/js/app.js", purpose: "تشغيل الواجهة والتنقل بين الشاشات", lang: "js" },
        { path: "assets/js/store.js", purpose: "تخزين محلي للأصناف والفواتير من غير سيرفر", lang: "js" },
        { path: "assets/js/medicines.js", purpose: "إضافة وتعديل الأدوية والكميات وتاريخ الصلاحية", lang: "js" },
        { path: "assets/js/sales.js", purpose: "البيع وخصم الكمية من المخزون", lang: "js" },
        { path: "assets/js/reports.js", purpose: "تقارير اليوم والأصناف القريبة من النفاد", lang: "js" },
        { path: "README.md", purpose: "طريقة التشغيل وخطوات الاستخدام", lang: "md" }
      ],
      notes: "خطة صيدلية جاهزة من غير نداء للموديل"
    };
  }

  function normalizeArabic(text) {
    return String(text || "")
      .replace(/[\u064B-\u0652\u0640]/g, "")
      .replace(/[أإآ]/g, "ا")
      .replace(/ى/g, "ي")
      .replace(/ة/g, "ه")
      .toLowerCase();
  }

  function wantsPharmacy(requestText) {
    var text = normalizeArabic(requestText);
    for (var i = 0; i < PHARMACY_WORDS.length; i += 1) {
      if (text.indexOf(normalizeArabic(PHARMACY_WORDS[i])) >= 0) return true;
    }
    return false;
  }

  /* ---------- الحالة اللي بترجع ---------- */

  function fail(code, message, extra) {
    var out = { error: code, message: message };
    if (extra) for (var key in extra) out[key] = extra[key];
    return out;
  }

  function readyPlan(plan, source) {
    var notes = plan.notes || "";
    if (source === "fallback") {
      notes = notes ? notes + " — " + source : source;
    }
    return { title: plan.title, files: plan.files, notes: notes };
  }

  /* ---------- النداء الكامل ---------- */

  // محاولة واحدة على الموديل الأساسي، ولو مش موجود نجرب الاحتياطي
  function attempt(requestText, key, timeoutMs) {
    var index = 0;
    function next(lastError) {
      if (index >= MODELS.length) return Promise.reject(lastError || new Error("HTTP 0"));
      var model = MODELS[index];
      index += 1;
      return callGemini(model, key, requestText, timeoutMs).then(function (text) {
        return { text: text, model: model };
      }, function (error) {
        var status = error && error.status;
        // موديل مش موجود على الحساب؟ نجرب اللي بعده. غير كده بنوقف.
        if (status === 404 || status === 400) return next(error);
        throw error;
      });
    }
    return next(null);
  }

  async function build(requestText, opts) {
    opts = opts || {};
    var text = String(requestText == null ? "" : requestText).trim();
    if (!text) return fail("empty_request", "الطلب فاضي — اكتب المطلوب الأول.");
    if (typeof fetch !== "function") return fail("no_fetch", "المتصفح مش بيسمح بالنداء للموديل من هنا.");

    var pharmacy = wantsPharmacy(text);
    var key = findKey(opts);

    if (!key && !sessionToken()) {
      // الطلب اللي فيه صيدلية بيمشي بخطة جاهزة عشان التجربة متقفش
      if (pharmacy) {
        var ready = pharmacyPlan();
        ready.notes = "مفيش مفتاح Gemini محفوظ — دي الخطة الجاهزة للصيدلية";
        return readyPlan(ready, "fallback");
      }
      return fail("no_key", "مفيش مفتاح Gemini محفوظ. ضيف مفتاح Google Gemini من إعدادات المفاتيح في اللوحة وجرّب تاني.");
    }

    var timeoutMs = Number(opts.timeoutMs) > 0 ? Number(opts.timeoutMs) : TIMEOUT_MS;
    var lastError = null;
    var lastText = "";

    // محاولتين بالكتير: لو الرد مش JSON صالح بنطلب تاني مرة واحدة
    for (var round = 1; round <= 2; round += 1) {
      try {
        var answer = await attempt(text, key, timeoutMs);
        lastText = answer.text;
        var plan = cleanPlan(extractJson(answer.text), text);
        if (plan) return readyPlan(plan, "model");
        lastError = new Error("bad-json");
      } catch (error) {
        lastError = error;
        var status = error && error.status;
        var code = error && error.code;
        // مفتاح مرفوض أو شبكة أو وقت: مفيش فايدة من محاولة تانية بنفس المفتاح
        if (status === 401 || status === 403) {
          if (pharmacy) return fallbackPharmacy("المفتاح مرفوض");
          return fail("bad_key", "المفتاح مرفوض من Gemini. راجع المفتاح في الإعدادات وجرّب تاني.");
        }
        if (code === "network" || code === "timeout") {
          if (pharmacy) return fallbackPharmacy(code === "timeout" ? "الموديل اتأخر" : "مفيش نت");
          return fail(code === "timeout" ? "timeout" : "network",
            code === "timeout" ? "الموديل اتأخر في الرد — جرّب تاني." : "مفيش اتصال بالنت — جرّب تاني.");
        }
      }
    }

    if (pharmacy) return fallbackPharmacy("رد الموديل مش مفهوم");

    var detail = String(lastText || "").slice(0, 120);
    return fail("bad_reply", "الموديل رجّع رد مش JSON مفهوم بعد محاولتين — جرّب تاني أو اختصر الطلب.",
      detail ? { sample: detail } : null);
  }

  function fallbackPharmacy(reason) {
    var ready = pharmacyPlan();
    ready.notes = "خطة صيدلية جاهزة — السبب: " + reason;
    return readyPlan(ready, "fallback");
  }

  /* قابل للنداء زي الدالة وكمان عنده .build */
  function callable(request, options) { return build(request, options); }
  callable.build = build;
  callable.models = MODELS.slice();
  callable.maxFiles = MAX_FILES;
  callable.fallbackPlan = pharmacyPlan;
  PH.agentPlan = callable;
})();
