/* ============================================================
   مستر يوسف — المنفّذ المتوازي (v1.0.0)
   ------------------------------------------------------------
   المخطِّط (PH.agentPlan) بيطلّع قايمة ملفات. الملف ده بياخدها،
   بيكتب كل ملف بموديل في نداء لوحده، أربعة في نفس اللحظة كحد أقصى،
   وبيجمّع مشروع شغال: index.html موجود، وكل <script> و <link>
   بيشاوروا على مسارات موجودة فعلًا.

   قواعد ثابتة هنا:
   - المفتاح من إعدادات المنصة أو الخزنة — مفيش مفتاح في الكود.
   - مفيش eval على محتوى الموديل: الملفات بترجع كنص بس.
   - مفيش كتابة ولا نشر من هنا: اللي بينادي هو المسؤول عن الكتابة.
   - فشل ملف مبيوقفش الباقي: بيتسجل في errors والتنفيذ بيكمّل.
   - مفيش مكتبات خارجية، ومفيش أي شبكة غير نداء الموديل.
   ============================================================ */
(function () {
  "use strict";

  var root = typeof window !== "undefined" ? window : (typeof globalThis !== "undefined" ? globalThis : this);

  var VERSION = "1.0.0";
  var ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models/";
  var MODELS = ["gemini-flash-lite-latest", "gemini-flash-latest"];
  var MAX_PARALLEL = 4;      // حد الـrate limit: مفيش أكتر من كده في نفس اللحظة
  var MAX_FILES = 12;        // سقف أمان لو الخطة جت كبيرة
  var FILE_TIMEOUT_MS = 90000;
  var MAX_TOKENS = 8192;
  var RETRY_DELAY_MS = 1200;

  // أماكن مفتاح Google القديمة (قبل لستة المفاتيح)
  var KEY_NAMES = ["core.key.google", "core.key.gemini", "core.key.google.ai"];
  var KEYS_STORE = "core.keys.v1";

  var SYSTEM = "انت مبرمج دقيق. بتكتب ملف واحد بس، كامل. " +
    "بترد بمحتوى الملف نفسه بس، من غير أي شرح، ومن غير علامات ```.";

  /* ---------- أدوات صغيرة ---------- */
  function noop() {}

  function safeCall(fn, args) {
    if (typeof fn !== "function") return;
    try { fn.apply(null, args || []); } catch (error) { /* الواجهة مش مسؤولية المحرّك */ }
  }

  function now() {
    try { return Date.now(); } catch (error) { return 0; }
  }

  function sleep(ms) {
    return new Promise(function (resolve) { setTimeout(resolve, ms); });
  }

  function trim(text) {
    return String(text == null ? "" : text).replace(/^\s+|\s+$/g, "");
  }

  function esc(text) {
    return String(text == null ? "" : text)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function ext(path) {
    var m = /\.([A-Za-z0-9]+)$/.exec(String(path || ""));
    return m ? m[1].toLowerCase() : "";
  }

  function base(path) {
    var parts = String(path || "").split("/");
    return (parts[parts.length - 1] || "").toLowerCase();
  }

  /* ---------- المفتاح: من الإعدادات/الخزنة بس ---------- */
  function storeGet(name) {
    try {
      var bridge = root.CoreBridge;
      if (bridge && bridge.store && typeof bridge.store.get === "function") {
        var value = bridge.store.get(name, "");
        if (value) return String(value);
      }
    } catch (error) { /* المخزن مش جاهز */ }
    try { return String(root.localStorage.getItem(name) || ""); } catch (error) { return ""; }
  }

  function pickGoogle(list, activeId) {
    var usable = (list || []).filter(function (row) {
      return row && row.provider === "google" && !row.bad && row.key && String(row.key).trim().length > 10;
    });
    var chosen = usable.filter(function (row) { return row.id === activeId; })[0]
      || usable.filter(function (row) { return row.tested === true; })[0]
      || usable[0] || null;
    return chosen ? String(chosen.key).trim() : "";
  }

  function keyInfo() {
    var keys = root.CoreKeys;
    var activeId = "";
    var list = [];
    try { if (keys && typeof keys.activeId === "function") activeId = keys.activeId() || ""; } catch (error) { activeId = ""; }
    try { if (keys && typeof keys.list === "function") list = keys.list() || []; } catch (error) { list = []; }

    var fromList = pickGoogle(list, activeId);
    if (fromList) return { key: fromList, from: "list" };

    // اللستة ممكن تكون لسه ما اتحمّلتش في الصفحة: بنقراها من المخزن مباشرة
    try {
      var raw = storeGet(KEYS_STORE);
      var saved = raw ? JSON.parse(raw) : null;
      if (Array.isArray(saved)) {
        var direct = pickGoogle(saved, activeId);
        if (direct) return { key: direct, from: "list" };
      }
    } catch (error) { /* اللستة مش موجودة */ }

    for (var i = 0; i < KEY_NAMES.length; i += 1) {
      var legacy = trim(storeGet(KEY_NAMES[i]));
      if (legacy.length > 10) return { key: legacy, from: "legacy" };
    }
    return null;
  }

  /* ---------- المسارات ---------- */
  function cleanPath(path) {
    var raw = trim(path).replace(/\\/g, "/");
    // مسار مطلق أو طالع بره المشروع: مرفوض من الأول، مش بنصلّحه
    if (/^\//.test(raw)) return "";
    var value = raw.replace(/^\.\//, "");
    if (!value || value.length > 120) return "";
    if (value.indexOf("..") !== -1) return "";
    if (!/^[A-Za-z0-9._\/-]+$/.test(value)) return "";
    if (/\/$/.test(value)) return "";
    return value;
  }

  function norm(path) {
    return String(path == null ? "" : path).replace(/\\/g, "/").replace(/^\.\//, "").replace(/^\/+/, "").toLowerCase();
  }

  /* ---------- الخطة ---------- */
  function normalizePlan(plan) {
    var source = Array.isArray(plan) ? plan : (plan && Array.isArray(plan.files) ? plan.files : []);
    var title = trim(plan && plan.title) || "مشروع";
    var notes = [];
    var files = [];
    var seen = {};

    source.forEach(function (item) {
      var path = cleanPath(item && item.path);
      if (!path) {
        notes.push("مسار مرفوض: " + trim(item && item.path));
        return;
      }
      if (seen[path]) return;
      seen[path] = true;
      files.push({
        path: path,
        purpose: trim(item && (item.purpose || item.spec)) || "ملف في المشروع",
        lang: trim(item && item.lang) || ext(path)
      });
    });

    if (files.length > MAX_FILES) {
      notes.push("الخطة فيها " + files.length + " ملف، واتنفذ أول " + MAX_FILES + " بس.");
      files = files.slice(0, MAX_FILES);
    }
    return { title: title, files: files, notes: notes };
  }

  /* ---------- البرومبت: كل ملف لوحده ---------- */
  function projectSummary(plan) {
    var lines = plan.files.map(function (file) {
      return "- " + file.path + ": " + file.purpose;
    });
    return "«" + plan.title + "»\n" + lines.join("\n");
  }

  function rulesFor(path) {
    var kind = ext(path);
    if (kind === "html") {
      return "قواعد: HTML كامل من <!DOCTYPE html> لآخره، واربط ملفات CSS و JS بالأسماء اللي فوق، وواجهة عربي RTL.";
    }
    if (kind === "css") {
      return "قواعد: CSS بس، من غير وسم <style>، ومن غير أي رابط خارجي.";
    }
    if (kind === "js") {
      return "قواعد: JavaScript بس، من غير وسم <script>، من غير مكتبات خارجية، والتخزين localStorage.";
    }
    if (kind === "json") {
      return "قواعد: JSON صالح بس، من غير أي كلام حواليه.";
    }
    return "قواعد: محتوى الملف كامل، من غير أي كلام حواليه.";
  }

  function filePrompt(plan, file) {
    return "اكتب محتوى الملف ده بالكامل.\n" +
      "المسار: " + file.path + "\n" +
      "الغرض: " + file.purpose + "\n" +
      "المشروع كله: " + projectSummary(plan) + "\n" +
      "مفيش شرح، الكود بس.\n" +
      rulesFor(file.path);
  }

  /* ---------- تنظيف الرد ---------- */
  function stripFence(text) {
    var value = trim(text);
    if (!value) return "";

    // الموديل لافّ الملف كله في ```lang ... ```
    var whole = value.match(/^```[A-Za-z0-9+#._-]*[ \t]*\r?\n([\s\S]*?)\r?\n?```$/);
    if (whole) return trim(whole[1]);

    var lines = value.split(/\r?\n/);
    if (/^```/.test(trim(lines[0]))) lines.shift();
    while (lines.length && trim(lines[lines.length - 1]) === "") lines.pop();
    if (lines.length && /^```\s*$/.test(trim(lines[lines.length - 1]))) lines.pop();
    return trim(lines.join("\n"));
  }

  /* ---------- نداء الموديل ---------- */
  function friendly(error) {
    var status = error && error.status;
    // أخطاء من عندنا (مش من المزوّد): رسالتها جاهزة بالعربي
    if (error && error.internal) return trim(error.message) || "خطأ مش معروف";
    if (error && error.truncated) return "الملف طويل والموديل قطعه قبل ما يخلص";
    if (status === 429) return "الموديل مشغول (حد الطلبات) — جرّب بعد شوية";
    if (status === 401 || status === 403) return "المفتاح مرفوض أو مش مفعّل على الموديل";
    if (status === 404) return "الموديل مش متاح على المفتاح ده";
    if (status === 504) return "الموديل اتأخر أكتر من المسموح";
    if (status >= 500) return "خطأ من مزوّد الموديل";
    return trim(error && error.message) || "خطأ مش معروف";
  }

  function codeOf(error) {
    if (error && error.truncated) return "truncated";
    if (error && error.internal) return error.code || "failed";
    if (error && error.status === 429) return "rate_limited";
    if (error && (error.status === 401 || error.status === 403)) return "bad_key";
    if (error && error.status === 404) return "no_model";
    if (error && error.status === 504) return "timeout";
    if (error && error.status >= 500) return "provider_error";
    return "failed";
  }

  /* ---------- نداء الموديل عن طريق الـWorker (مفتاح السيرفر) ---------- */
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

  async function callWorker(model, prompt) {
    var token = sessionToken();
    if (!token) {
      var noSession = new Error("محتاج تسجيل دخول عشان أستخدم مفتاح السيرفر");
      noSession.status = 401;
      throw noSession;
    }
    var response;
    try {
      response = await fetch(WORKER_API + "/api/model/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
        body: JSON.stringify({ model: model, prompt: prompt, system: SYSTEM, maxTokens: MAX_TOKENS })
      });
    } catch (error) {
      var offline = new Error("الشبكة قطعت");
      offline.status = 503;
      throw offline;
    }
    var text = "";
    try { text = await response.text(); } catch (error) { text = ""; }
    var data = null;
    try { data = text ? JSON.parse(text) : null; } catch (error) { data = null; }
    if (!response.ok) {
      var problem = new Error((data && (data.message || data.error)) || ("HTTP " + response.status));
      problem.status = response.status;
      throw problem;
    }
    return String((data && data.text) || "");
  }

  async function callModel(model, prompt, key) {
    if (!key) return callWorker(model, prompt);
    var url = ENDPOINT + encodeURIComponent(model) + ":generateContent?key=" + encodeURIComponent(key);
    var options = {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM }] },
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.2, maxOutputTokens: MAX_TOKENS }
      })
    };

    var controller = null;
    var timer = 0;
    if (typeof AbortController === "function") {
      controller = new AbortController();
      options.signal = controller.signal;
      timer = setTimeout(function () { try { controller.abort(); } catch (error) { noop(); } }, FILE_TIMEOUT_MS);
    }

    try {
      var response;
      try {
        response = await fetch(url, options);
      } catch (error) {
        var failure = new Error(error && error.name === "AbortError" ? "الموديل اتأخر" : "الشبكة قطعت");
        failure.status = error && error.name === "AbortError" ? 504 : 503;
        throw failure;
      }

      var text = "";
      try { text = await response.text(); } catch (error) { text = ""; }
      var data = null;
      try { data = text ? JSON.parse(text) : null; } catch (error) { data = null; }

      if (!response.ok) {
        var message = (data && data.error && data.error.message) || ("HTTP " + response.status);
        var problem = new Error(String(message).slice(0, 160));
        problem.status = response.status;
        throw problem;
      }
      if (!data) {
        var broken = new Error("رد مش مفهوم من الموديل");
        broken.status = 502;
        broken.internal = true;
        broken.code = "bad_response";
        throw broken;
      }
      if (data.promptFeedback && data.promptFeedback.blockReason) {
        var blocked = new Error("الموديل رفض الطلب (حماية)");
        blocked.status = 502;
        blocked.internal = true;
        blocked.code = "blocked";
        throw blocked;
      }

      var candidate = data.candidates && data.candidates[0];
      var parts = (candidate && candidate.content && candidate.content.parts) || [];
      var content = parts.map(function (part) { return String(part.text || ""); }).join("");
      var reason = candidate && candidate.finishReason;

      if (!trim(content)) {
        var empty = new Error(reason === "SAFETY" ? "الموديل رفض يكتب الملف (حماية)" : "رد فاضي من الموديل");
        empty.status = 502;
        empty.internal = true;
        empty.code = "empty";
        throw empty;
      }
      if (reason === "MAX_TOKENS") {
        var cut = new Error("الملف طويل والموديل قطعه قبل ما يخلص");
        cut.status = 502;
        cut.truncated = true;
        cut.internal = true;
        throw cut;
      }
      return content;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  async function generate(plan, file, key, models) {
    var last = null;
    for (var i = 0; i < models.length; i += 1) {
      try {
        return await callModel(models[i], filePrompt(plan, file), key);
      } catch (error) {
        last = error;
        var status = error && error.status;
        // الموديل مش متاح على المفتاح ده؟ بنجرب الاحتياطي. غير كده بنطلع للمحاولة التانية.
        if (status === 404 || status === 400) continue;
        throw error;
      }
    }
    throw last || new Error("مفيش موديل رد");
  }

  /* ---------- وكيل ملف واحد ---------- */
  async function writeOne(plan, file, key, models, hooks) {
    var started = now();
    safeCall(hooks.onFileStart, [file.path]);
    try {
      var content = "";
      try {
        content = stripFence(await generate(plan, file, key, models));
      } catch (first) {
        if (first && first.status === 429) await sleep(RETRY_DELAY_MS);
        // محاولة تانية للملف ده لوحده، والباقي مبيستناش
        content = stripFence(await generate(plan, file, key, models));
      }
      if (!content) {
        var blank = new Error("الملف رجع فاضي");
        blank.status = 502;
        blank.internal = true;
        blank.code = "empty";
        throw blank;
      }
      var ms = now() - started;
      safeCall(hooks.onFileDone, [file.path, ms]);
      return { ok: true, path: file.path, content: content, ms: ms };
    } catch (error) {
      var message = friendly(error);
      safeCall(hooks.onFileError, [file.path, message]);
      return { ok: false, path: file.path, code: codeOf(error), message: message, ms: now() - started };
    }
  }

  /* ---------- بركة الوكلاء: ٤ في نفس اللحظة ---------- */
  async function pool(items, limit, worker) {
    var results = new Array(items.length);
    var cursor = 0;
    var lanes = [];
    var width = Math.max(1, Math.min(limit, items.length));

    async function lane() {
      while (cursor < items.length) {
        var index = cursor;
        cursor += 1;
        results[index] = await worker(items[index], index);
      }
    }

    for (var i = 0; i < width; i += 1) lanes.push(lane());
    await Promise.allSettled(lanes);
    return results;
  }

  /* ---------- التجميع ---------- */
  function isCss(path) { return ext(path) === "css"; }
  function isJs(path) { return ext(path) === "js"; }

  function buildIndex(plan, files) {
    var css = files.filter(function (file) { return isCss(file.path); });
    var js = files.filter(function (file) { return isJs(file.path); });
    var lines = [];
    lines.push("<!DOCTYPE html>");
    lines.push('<html lang="ar" dir="rtl">');
    lines.push("<head>");
    lines.push('<meta charset="utf-8">');
    lines.push('<meta name="viewport" content="width=device-width, initial-scale=1">');
    lines.push("<title>" + esc(plan.title) + "</title>");
    css.forEach(function (file) {
      lines.push('<link rel="stylesheet" href="' + esc(file.path) + '">');
    });
    lines.push("</head>");
    lines.push("<body>");
    lines.push('<main id="app"></main>');
    js.forEach(function (file) {
      lines.push('<script src="' + esc(file.path) + '"></script>');
    });
    lines.push("</body>");
    lines.push("</html>");
    return lines.join("\n") + "\n";
  }

  // كل المسارات الموجودة، ومفتاح تاني بالاسم بس (لتصحيح الروابط الغلط)
  function indexPaths(files) {
    var byPath = {};
    var byBase = {};
    files.forEach(function (file) {
      byPath[norm(file.path)] = file.path;
      var key = base(file.path);
      if (!byBase[key]) byBase[key] = file.path;
    });
    return { byPath: byPath, byBase: byBase };
  }

  function isRemote(url) {
    return /^(https?:)?\/\//i.test(url) || /^data:/i.test(url) || /^#/i.test(url) || /^mailto:/i.test(url);
  }

  // بيصلّح روابط <script src> و <link rel=stylesheet href> على المسارات الحقيقية
  function fixRefs(html, files, warnings) {
    var paths = indexPaths(files);
    var used = {};

    function fix(url) {
      var clean = trim(url);
      if (!clean || isRemote(clean)) return clean;
      var key = norm(clean);
      if (paths.byPath[key]) { used[norm(paths.byPath[key])] = true; return paths.byPath[key]; }
      var byBase = paths.byBase[base(clean)];
      if (byBase) {
        used[norm(byBase)] = true;
        warnings.push("رابط غلط اتصلّح: " + clean + " ← " + byBase);
        return byBase;
      }
      warnings.push("رابط على ملف مش موجود اتشال: " + clean);
      return "";
    }

    var out = String(html).replace(/<script\b[^>]*\bsrc\s*=\s*["']([^"']+)["'][^>]*>\s*<\/script>/gi, function (tag, url) {
      var fixed = fix(url);
      if (!fixed) return "";
      return tag.replace(url, fixed);
    });

    out = out.replace(/<link\b[^>]*>/gi, function (tag) {
      if (!/rel\s*=\s*["']?[^"'>]*stylesheet/i.test(tag)) return tag;
      var match = tag.match(/\bhref\s*=\s*["']([^"']+)["']/i);
      if (!match) return tag;
      var fixed = fix(match[1]);
      if (!fixed) return "";
      return tag.replace(match[1], fixed);
    });

    return { html: out, used: used };
  }

  function addLangDir(html) {
    return String(html).replace(/<html\b([^>]*)>/i, function (tag, attrs) {
      var next = attrs;
      if (!/\blang\s*=/i.test(next)) next += ' lang="ar"';
      if (!/\bdir\s*=/i.test(next)) next += ' dir="rtl"';
      return "<html" + next + ">";
    });
  }

  function assemble(plan, files) {
    var warnings = [];
    var index = files.filter(function (file) { return norm(file.path) === "index.html"; })[0] || null;

    if (!index) {
      var built = buildIndex(plan, files);
      warnings.push("الموديل مبعتلوش index.html — اتبنى من قايمة الملفات");
      files.push({ path: "index.html", content: built });
      return { files: files, warnings: warnings };
    }

    var fixed = fixRefs(index.content, files, warnings);
    var html = addLangDir(fixed.html);

    // ملفات موجودة ومحدش رابطها: بنضيفها بنفسنا عشان الصفحة متبقاش ميتة
    var missing = files.filter(function (file) {
      if (norm(file.path) === "index.html") return false;
      if (!isCss(file.path) && !isJs(file.path)) return false;
      return !fixed.used[norm(file.path)];
    });

    missing.forEach(function (file) {
      var tag = isCss(file.path)
        ? '<link rel="stylesheet" href="' + esc(file.path) + '">'
        : '<script src="' + esc(file.path) + '"></script>';
      var anchor = isCss(file.path) ? /<\/head>/i : /<\/body>/i;
      if (anchor.test(html)) {
        html = html.replace(anchor, tag + "\n$&");
      } else {
        html = html + "\n" + tag;
      }
      warnings.push("ملف مكنش مربوط اتضاف: " + file.path);
    });

    index.content = html;
    return { files: files, warnings: warnings };
  }

  /* ---------- معاينة بتفتح وتشتغل: كل حاجة مدمجة في مستند واحد ---------- */
  function inlineHtml(files) {
    var byPath = {};
    files.forEach(function (file) { byPath[norm(file.path)] = file.content; });
    var index = byPath["index.html"];
    if (!index) return "";
    var html = String(index);
    /* المستند بيتفتح معزول (من غير allow-same-origin) عشان كود الموديل ما يوصلش
       لبيانات اللوحة. localStorage مش موجود هناك، فبنديله مخزن في الذاكرة بنفس الواجهة. */
    var shim = "<script>(function(){try{window.localStorage.setItem('__p','1');window.localStorage.removeItem('__p');}catch(e){" +
      "var m={},api={getItem:function(k){return Object.prototype.hasOwnProperty.call(m,k)?m[k]:null;}," +
      "setItem:function(k,v){m[k]=String(v);},removeItem:function(k){delete m[k];},clear:function(){m={};}," +
      "key:function(i){var ks=Object.keys(m);return i<ks.length?ks[i]:null;}};" +
      "try{Object.defineProperty(window,'localStorage',{value:api,configurable:true});}catch(e2){window.localStorage=api;}}})();<\/script>";
    if (/<head[^>]*>/i.test(html)) html = html.replace(/<head[^>]*>/i, function (tag) { return tag + shim; });
    else html = shim + html;
    html = html.replace(/<link\b[^>]*href=["']([^"']+)["'][^>]*>/gi, function (tag, href) {
      var key = norm(href);
      return byPath[key] != null ? "<style>\n" + byPath[key] + "\n</style>" : tag;
    });
    html = html.replace(/<script\b[^>]*src=["']([^"']+)["'][^>]*>\s*<\/script>/gi, function (tag, src) {
      var key = norm(src);
      return byPath[key] != null ? "<script>\n" + byPath[key] + "\n<\/script>" : tag;
    });
    return html;
  }

  function previewLink(files) {
    try {
      var html = inlineHtml(files);
      if (!html) return "";
      if (typeof URL === "undefined" || typeof Blob !== "function") return "";
      return URL.createObjectURL(new Blob([html], { type: "text/html;charset=utf-8" }));
    } catch (error) { return ""; }
  }

  function summaryText(plan, files, errors) {
    var title = (plan && plan.title) || "من غير عنوان";
    var names = files.map(function (file) { return file.path; }).join("، ");
    var text = "بنيت مشروع «" + title + "» — " + files.length + " ملف: " + names + ".";
    if (errors && errors.length) {
      text += " وفشل " + errors.length + " ملف: " + errors.map(function (e) {
        return (e.path || "؟") + " (" + (e.message || "خطأ") + ")";
      }).join("، ");
    }
    return text;
  }

  /* ---------- الواجهة ---------- */
  async function run(plan, hooks) {
    hooks = hooks || {};
    var started = now();
    var models = Array.isArray(hooks.models) && hooks.models.length ? hooks.models.slice(0, 2) : MODELS;
    var limit = Math.max(1, Math.min(MAX_PARALLEL, Number(hooks.concurrency) || MAX_PARALLEL));
    var errors = [];
    var notes = [];

    var normalized = normalizePlan(plan);
    notes = normalized.notes.slice();

    if (!normalized.files.length) {
      return {
        files: [],
        ok: false,
        errors: [{ path: "", code: "no_files", message: "الخطة مفيهاش أي ملف صالح" }],
        notes: notes,
        ms: now() - started
      };
    }

    var key = trim(hooks.apiKey) || "";
    var source = "option";
    if (!key) {
      var info = keyInfo();
      key = info ? info.key : "";
      source = info ? info.from : "";
    }
    if (!key && !sessionToken()) {
      return {
        files: [],
        ok: false,
        errors: [{
          path: "",
          code: "no_key",
          message: "محتاج مفتاح Google — افتح «المفاتيح» في اللوحة وأضف مفتاح Google، وبعدها أعد المحاولة."
        }],
        text: "محتاج مفتاح Google — افتح «المفاتيح» في اللوحة وأضف مفتاح Google، وبعدها أعد المحاولة.",
        link: "",
        notes: notes,
        ms: now() - started
      };
    }

    var results = await pool(normalized.files, limit, function (file) {
      return writeOne(normalized, file, key, models, hooks);
    });

    var files = [];
    results.forEach(function (result) {
      if (result && result.ok) files.push({ path: result.path, content: result.content });
      else if (result) errors.push({ path: result.path, code: result.code, message: result.message });
      else errors.push({ path: "", code: "failed", message: "الوكيل مقفلش شغل الملف" });
    });

    var assembled = { files: files, warnings: [] };
    try {
      assembled = assemble(normalized, files);
    } catch (error) {
      errors.push({ path: "index.html", code: "assemble_failed", message: "التجميع وقع: " + friendly(error) });
    }

    var finalFiles = assembled.files || files;
    var ok = errors.length === 0 && finalFiles.length > 0;

    var allNotes = notes.concat(assembled.warnings || []);
    return {
      files: finalFiles,
      ok: ok,
      errors: errors,
      notes: allNotes,
      ms: now() - started,
      title: normalized.title,
      keySource: source,
      models: models,
      text: summaryText(normalized, finalFiles, errors),
      link: ok ? previewLink(finalFiles) : ""
    };
  }

  function hasKey() {
    return !!keyInfo() || !!sessionToken();
  }

  var api = {
    version: VERSION,
    run: run,
    hasKey: hasKey,
    keyInfo: function () {
      var info = keyInfo();
      return info ? { from: info.from } : null;
    },
    models: MODELS.slice(),
    maxParallel: MAX_PARALLEL,
    // أدوات داخلية مفيدة للاختبار والربط، مش جزء من العقد
    _stripFence: stripFence,
    _cleanPath: cleanPath,
    _assemble: assemble,
    _inlineHtml: inlineHtml,
    _normalizePlan: normalizePlan
  };

  /* قابل للنداء زي الدالة وكمان عنده .run:
     PH.agentExec(plan, hooks) · PH.agentExec(raw, plan, hooks) · PH.agentExec.run(plan, hooks) */
  function callable(a, b, c) {
    var plan = a;
    var hooks = b;
    if (typeof a === "string") { plan = b; hooks = c; }
    return run(plan, hooks || {});
  }
  Object.keys(api).forEach(function (key) { callable[key] = api[key]; });

  root.PH = root.PH || {};
  root.PH.agentExec = callable;
})();
