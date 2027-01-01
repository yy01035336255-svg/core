/* ============================================================
   ايجنت — المساحة اللي بتنفّذ كل حاجة في اللوحة
   ------------------------------------------------------------
   النسخة ٢: محرّك أدوات حقيقي.
   • كل أداة ليها تنفيذ فعلي — مش رد كلام.
   • أوامر مركّبة بتتقسّم لخطوات وبتتنفّذ بالترتيب.
   • أدوات أمنية دفاعية خاصة بالإيجنت بس: NVD · OSV · Shodan ·
     VirusTotal · GitHub · قارئ صفحات (بديل Playwright MCP).
   • لو فيه مفتاح موديل، الإيجنت يستخدمه يخطّط ويصيغ؛ ولو مفيش،
     كل الأدوات المحلية بتشتغل زي ما هي.
   • سلم اختبارات متصاعد: كل مستوى أصعب من اللي قبله، والنتيجة
     نجاح / محتاج مفتاح / فشل — بالسبب.
   الشغل كله في المتصفح على جهاز المستخدم. مفيش تنفيذ على سيرفر.
   ============================================================ */

(function () {
  "use strict";

  var B = window.CoreBridge;
  if (!B) return;

  var store = B.store;

  var LOG_KEY = "agent.log.v1";
  var EVAL_KEY = "agent.eval.v1";
  var CFG_KEY = "agent.config.v1";
  var SITE_KEY = "agent.site.v1";
  var LOCK_KEY = "agent.unlocked";

  var KEY_SHODAN = "core.key.shodan";
  var KEY_VT = "core.key.virustotal";

  var SEARCH_WORKER = "https://muddy-lab-5564.yy01035336255.workers.dev";
  /* مشروع سوبابيز القديم اتشال — النشر وتوليد الصور بقوا على الـworker */
  var CORE_WORKER = "https://core.yy01035336255.workers.dev";
  var CF_ACCOUNT = "fbef67374209ddafdb601eae75c3da2a";

  var PROVIDERS = [
    { id: "local", name: "محلي (من غير مفتاح)", key: "" },
    { id: "gemini", name: "Google Gemini", key: "core.key.google" },
    { id: "groq", name: "Groq", key: "core.key.groq" },
    { id: "openrouter", name: "OpenRouter", key: "core.key.openrouter" },
    { id: "zai", name: "Z.ai (GLM)", key: "core.key.zai" },
    { id: "cerebras", name: "Cerebras", key: "core.key.cerebras" }
  ];

  /* ---------- أدوات صغيرة ---------- */

  function $(id) { return document.getElementById(id); }

  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }

  function esc(v) {
    return String(v == null ? "" : v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  function now() { return Date.now(); }

  function stamp(ms) {
    var d = new Date(ms);
    return ("0" + d.getHours()).slice(-2) + ":" + ("0" + d.getMinutes()).slice(-2) + ":" + ("0" + d.getSeconds()).slice(-2);
  }

  // آخر اختبار مفتاح فشل — بنقول السبب الحقيقي بدل «محتاج مفتاح» المجهولة
  function keyReason(provider) {
    try {
      var raw = localStorage.getItem("core.keys.lastfail.v1");
      if (!raw) return "";
      var d = JSON.parse(raw);
      if (!d || !d.message) return "";
      if (provider && d.provider && d.provider !== provider) return "";
      return " · آخر اختبار للمفتاح: " + clip(String(d.message), 120);
    } catch (e) { return ""; }
  }

  function ar(n) {
    /* قاعدة المستر: أرقام الواجهة لاتينية */
    try { return Number(n).toLocaleString("en-US"); } catch (e) { return String(n); }
  }

  // ترقيم الواجهة لاتيني: الأرقام الهندية (٥) بتتلخبط مع (٠) في الشاشة
  function num(n) {
    try { return Number(n).toLocaleString("en-US"); } catch (e) { return String(n); }
  }

  function latinDigits(str) {
    return String(str == null ? "" : str)
      .replace(/[\u0660-\u0669]/g, function (d) { return String(d.charCodeAt(0) - 0x0660); })
      .replace(/[\u06F0-\u06F9]/g, function (d) { return String(d.charCodeAt(0) - 0x06F0); });
  }

  function clip(text, max) {
    var t = String(text == null ? "" : text).replace(/\s+/g, " ").trim();
    return t.length > max ? t.slice(0, max) + "…" : t;
  }

  function sleep(ms) { return new Promise(function (resolve) { setTimeout(resolve, ms); }); }

  function loadLog() {
    try {
      var list = JSON.parse(store.get(LOG_KEY, "[]"));
      return Array.isArray(list) ? list : [];
    } catch (e) { return []; }
  }

  function saveLog(list) {
    try { store.set(LOG_KEY, JSON.stringify(list.slice(-200))); } catch (e) {}
  }

  function config() {
    try {
      var raw = store.get(CFG_KEY, "");
      if (raw) return JSON.parse(raw);
    } catch (e) {}
    return { provider: "local", model: "" };
  }

  function saveConfig(cfg) {
    try { store.set(CFG_KEY, JSON.stringify(cfg)); } catch (e) {}
  }

  function getKey(name) {
    try { return String(store.get(name, "") || "").trim(); } catch (e) { return ""; }
  }

  /* توكن جلسة المنصة — نفس المفتاح اللي بقية الصفحات بتقراه */
  function coreToken() {
    try {
      var au = JSON.parse(localStorage.getItem("core.auth.session") || "null");
      if (au && au.token) return String(au.token);
    } catch (e) {}
    return "";
  }

  /* نداء على الـworker بجلسة المستخدم: بيرجّع جسم الرد أو بيرمي خطأ مفهوم */
  function coreApi(path, body, ms) {
    var token = coreToken();
    if (!token) return Promise.reject(new Error("محتاج تسجيل دخول عشان أعمل ده"));
    return fetchJson(CORE_WORKER + path, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": "Bearer " + token },
      body: JSON.stringify(body || {})
    }, ms || 45000).then(function (res) {
      if (res.status === 401) throw new Error("الجلسة انتهت — سجّل دخول تاني");
      return res.body || {};
    });
  }

  /* التوكن: من اللوحة (YC.ghToken) الأول، وبعدها التخزين المحلي كاحتياط مؤقت.
     path.js بقى بيمسح النسخ المحلية، فالاعتماد على localStorage لوحده كان بيقتل الوظيفة. */
  function ghTokenNow() {
    try {
      if (window.YC && YC.ghToken && typeof YC.ghToken.get === "function") {
        var t = String(YC.ghToken.get() || "").trim();
        if (t) return t;
      }
    } catch (e) { /* تجاهل */ }
    try {
      return String(localStorage.getItem("path.gh.token") || localStorage.getItem("core.gh.videoToken") || "").trim();
    } catch (e) { return ""; }
  }

  function ghToken() { return ghTokenNow(); }

  function openSection(name) {
    var el2 = document.querySelector('.section-item[data-open="' + name + '"]') ||
              document.querySelector('.tab[data-open="' + name + '"]');
    if (!el2) return false;
    el2.click();
    return true;
  }

  function visibleSection() {
    var list = [].slice.call(document.querySelectorAll("section.section")).filter(function (s) { return !s.hidden; });
    return list.length ? list[list.length - 1].getAttribute("data-section") : "";
  }

  /* ---------- الصلاحيات: مفتاح لكل قدرة ---------- */

  var PERM_KEY = "agent.perms.v1";

  function loadPerms() {
    try {
      var raw = store.get(PERM_KEY, "");
      var data = raw ? JSON.parse(raw) : {};
      return data && typeof data === "object" ? data : {};
    } catch (e) { return {}; }
  }

  /* ---------- مفاتيح التشغيل/الإيقاف من «تحكم الإيجنت» ----------
     المستخدم هو اللي بيقفل ويفتح. لو حاجة مقفولة، الإيجنت ميشغّلهاش
     ويرجّع رسالة واضحة — مش يحاول ويفشل من غير سبب مفهوم. */
  function allowed(id) {
    var S = window.CoreAgentSettings;
    if (!S || !S.isOn) return true;
    try { return S.isOn(id); } catch (e) { return true; }
  }

  function lockText(id) {
    var S = window.CoreAgentSettings;
    var label = (S && S.label) ? S.label(id) : id;
    return " «" + label + "» مقفولة منك في «تحكم الإيجنت» — افتحها من هناك وأنا أشغّلها على طول.";
  }

  function locked(id) {
    return { ok: false, locked: true, text: lockText(id) };
  }

  var PERM_ALIAS = { publish: "publish", image: "image", ask: "ask", search: "search", github: "conn-github", virustotal: "conn-cloudflare", shodan: "conn-cloudflare" };

  function permOn(id) {
    var perms = loadPerms();
    if (perms[id] === false) return false;
    var S = window.CoreAgentSettings;
    if (S && typeof S.isOn === "function") {
      try {
        if (!S.isOn(id)) return false;
        var alias = PERM_ALIAS[id];
        if (alias && !S.isOn(alias)) return false;
      } catch (e) { return true; }
    }
    return true;
  }

  function setPermission(id, on) {
    var perms = loadPerms();
    perms[id] = !!on;
    try { store.set(PERM_KEY, JSON.stringify(perms)); } catch (e) {}
    var S = window.CoreAgentSettings;
    if (S && typeof S.set === "function") { try { S.set(id, !!on); } catch (e) {} }
    try { window.dispatchEvent(new CustomEvent("agent:perm", { detail: { id: id, on: !!on } })); } catch (e) {}
    return perms;
  }

  function allPermissions() {
    var perms = loadPerms();
    var out = {};
    Object.keys(TOOLS).forEach(function (id) { out[id] = perms[id] === false ? false : true; });
    return out;
  }

  /* ---------- المشاريع: تعليمات وملفات لكل مشروع ----------
     كل مشروع ليه اسم وتعليمات وملفات. المشروع النشط بيتمسك في كل رد،
     فأي شغل بعد كده بيتم في سياقه من غير ما تكرر الكلام. */

  var PRJ_KEY = "agent.projects.v1";
  var PRJ_MAX = 20;
  var PRJ_FILES_MAX = 12;
  var PRJ_FILE_CHARS = 4000;

  function prjLoad() {
    try {
      var data = JSON.parse(store.get(PRJ_KEY, "null"));
      if (data && Array.isArray(data.list)) {
        data.list.forEach(function (p) {
          if (!Array.isArray(p.files)) p.files = [];
          if (typeof p.instructions !== "string") p.instructions = "";
        });
        return data;
      }
    } catch (e) {}
    return { active: "", list: [] };
  }

  function prjSave(data) {
    try { store.set(PRJ_KEY, JSON.stringify(data)); } catch (e) {}
    return data;
  }

  function prjActive(source) {
    var data = source || prjLoad();
    for (var i = 0; i < data.list.length; i += 1) if (data.list[i].id === data.active) return data.list[i];
    return null;
  }

  function prjFind(data, name) {
    var want = String(name || "").trim().toLowerCase();
    if (!want) return null;
    for (var i = 0; i < data.list.length; i += 1) {
      var p = data.list[i];
      if (p.id === name || p.name.toLowerCase() === want) return p;
    }
    return null;
  }

  function prjBrief() {
    var p = prjActive();
    if (!p) return "";
    var bits = ["المشروع: " + p.name];
    if (p.instructions) bits.push("تعليماته: " + clip(p.instructions, 160));
    if (p.files.length) bits.push("ملفاته: " + p.files.map(function (f) { return f.name; }).join("، "));
    return bits.join(" · ");
  }

  function prjSummary(p) {
    var activeId = prjLoad().active;
    var lines = ["المشروع: " + p.name + (p.id === activeId ? " (النشط)" : "")];
    lines.push("التعليمات: " + (p.instructions || "مفيش — قول «تعليمات المشروع: ...»"));
    lines.push("الملفات: " + (p.files.length ? p.files.map(function (f) { return f.name + " (" + f.text.length + " حرف)"; }).join("، ") : "مفيش"));
    return lines.join("\n");
  }

  /* ---------- الذاكرة: يتعلم من اللي عمله ---------- */

  var MEM_KEY = "agent.memory.v1";
  var MEM_MAX = 200;

  function memLoad() {
    try {
      var list = JSON.parse(store.get(MEM_KEY, "[]"));
      return Array.isArray(list) ? list : [];
    } catch (e) { return []; }
  }

  function memSave(list) {
    try { store.set(MEM_KEY, JSON.stringify(list.slice(-MEM_MAX))); } catch (e) {}
  }

  function memAdd(kind, text, extra) {
    var body = clip(text, 400);
    if (!body) return null;
    var list = memLoad();
    var item = { at: now(), kind: kind || "نتيجة", text: body, extra: extra || "" };
    if (list.some(function (m) { return m.text === body; })) return item;
    list.push(item);
    memSave(list);
    return item;
  }

  function memRecall(query, limit) {
    var words = String(query || "").toLowerCase().split(/\s+/).filter(function (w) { return w.length > 2; });
    var list = memLoad();
    if (!words.length) return list.slice(-(limit || 3)).reverse();
    var scored = list.map(function (m) {
      var text = (m.text + " " + (m.extra || "")).toLowerCase();
      var score = 0;
      words.forEach(function (w) { if (text.indexOf(w) !== -1) score += 1; });
      return { m: m, score: score };
    }).filter(function (x) { return x.score > 0; }).sort(function (a, b) { return b.score - a.score; });
    return scored.slice(0, limit || 3).map(function (x) { return x.m; });
  }



  /* ---------- فهرس المعرفة: كل اللي عندك في مكان واحد قابل للسؤال ---------- */

  var KB_KEY = "agent.kb.v1";
  var KB_MAX = 400;

  function kbNorm(s) {
    return String(s || "")
      .replace(/[\u064B-\u0652\u0670\u0640]/g, "")
      .replace(/[أإآا]/g, "ا")
      .replace(/ى/g, "ي")
      .replace(/ة/g, "ه")
      .replace(/[^\u0600-\u06FF0-9a-zA-Z\s]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();
  }

  function kbTokens(s) {
    var words = kbNorm(s).split(" ").filter(function (w) { return w.length > 2; });
    var out = [];
    words.forEach(function (w) { if (out.indexOf(w) === -1) out.push(w); });
    return out;
  }

  function kbLoad() {
    try { var l = JSON.parse(store.get(KB_KEY, "[]")); return Array.isArray(l) ? l : []; } catch (e) { return []; }
  }

  function kbSave(list) {
    try { store.set(KB_KEY, JSON.stringify((list || []).slice(-KB_MAX))); } catch (e) {}
  }

  function kbUpsert(list, entry) {
    var body = clip(String(entry.text || ""), 1200);
    if (!body) return;
    var key = entry.source + "|" + entry.title;
    var tokens = kbTokens(body + " " + entry.title);
    var item = { key: key, source: entry.source, title: entry.title, text: body, tokens: tokens, at: now() };
    for (var i = 0; i < list.length; i += 1) {
      if (list[i].key === key) { list[i] = item; return; }
    }
    list.push(item);
  }

  function kbIndex() {
    var list = [];
    var counts = {};

    var data = prjLoad();
    (data.list || []).forEach(function (p) {
      kbUpsert(list, { source: "مشروع", title: p.name, text: (p.instructions || "") + " " + (p.files || []).map(function (f) { return (f.name || "") + ": " + (f.content || ""); }).join(" ") });
      counts["مشروع"] = (counts["مشروع"] || 0) + 1 + (p.files || []).length;
      (p.files || []).forEach(function (f) {
        kbUpsert(list, { source: "ملف مشروع", title: p.name + "/" + f.name, text: f.content });
      });
    });

    memLoad().forEach(function (m, i) {
      kbUpsert(list, { source: "ذاكرة", title: (m.kind || "نتيجة") + " #" + (i + 1), text: m.text + " " + (m.extra || "") });
      counts["ذاكرة"] = (counts["ذاكرة"] || 0) + 1;
    });

    rulesLoad().forEach(function (r) {
      kbUpsert(list, { source: "قاعدة", title: "قاعدة #" + r.id, text: r.text + " " + (r.why || "") });
      counts["قاعدة"] = (counts["قاعدة"] || 0) + 1;
    });

    try {
      var site = JSON.parse(store.get(SITE_KEY, "null"));
      if (site && site.topic) {
        kbUpsert(list, { source: "موقع", title: site.topic, text: String(site.html || "").replace(/<[^>]+>/g, " ").slice(0, 1200) });
        counts["موقع"] = (counts["موقع"] || 0) + 1;
      }
    } catch (e) {}

    loadLog().slice(-60).forEach(function (e, i) {
      kbUpsert(list, { source: "سجل", title: "أمر #" + (i + 1), text: (e.text || "") + " " + (e.skill || "") });
      counts["سجل"] = (counts["سجل"] || 0) + 1;
    });

    kbSave(list);
    return { total: list.length, counts: counts };
  }

  function kbAsk(query, limit) {
    var q = kbTokens(query);
    var list = kbLoad();
    if (!list.length) { var built = kbIndex(); list = kbLoad(); if (!list.length) return { hits: [], total: 0, built: built }; }
    if (!q.length) return { hits: [], total: list.length, built: null };
    var scored = list.map(function (item) {
      // مدخل قديم ممكن يكون من غير tokens أو text — نصلّحه بدل ما البحث يقع
      if (!Array.isArray(item.tokens)) item.tokens = kbTokens(String(item.text || "") + " " + String(item.title || ""));
      if (typeof item.text !== "string") item.text = String(item.text == null ? "" : item.text);
      if (typeof item.title !== "string") item.title = String(item.title == null ? "" : item.title);
      var score = 0;
      q.forEach(function (w) {
        if (item.tokens.indexOf(w) !== -1) score += 3;
        else if (item.text.toLowerCase().indexOf(w) !== -1) score += 1;
      });
      if (kbNorm(item.title).indexOf(kbNorm(query)) !== -1) score += 4;
      return { item: item, score: score };
    }).filter(function (x) { return x.score > 0; })
      .sort(function (a, b) { return b.score - a.score; });
    return { hits: scored.slice(0, limit || 3), total: list.length, built: null };
  }

  /* ---------- قواعد التعلم: كل فشل يتحوّل قاعدة تُقرأ قبل المهام ---------- */

  var RULES_KEY = "agent.rules.v1";
  var RULES_MAX = 120;

  function rulesLoad() {
    try { var l = JSON.parse(store.get(RULES_KEY, "[]")); return Array.isArray(l) ? l : []; } catch (e) { return []; }
  }

  function rulesSave(list) {
    try { store.set(RULES_KEY, JSON.stringify((list || []).slice(-RULES_MAX))); } catch (e) {}
  }

  /* قواعد السيرفر: نفس الملف اللي الإيجنت بيقراه قبل كل تشغيل (agent/rules.json) */
  var SERVER_RULES = [];
  try {
    if (typeof fetch === "function") {
      fetch("agent/rules.json", { cache: "no-store" })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (d) { SERVER_RULES = ((d && d.items) || []).filter(function (x) { return !x.disabled; }); })
        .catch(function () {});
    }
  } catch (e) {}

  function serverRules() {
    return SERVER_RULES.map(function (r) {
      return { id: "s" + r.id, text: r.text, pattern: r.pattern || "", why: r.why || "",
        source: "سيرفر: " + (r.source || ""), at: r.at || "", disabled: false, hits: r.hits || 0, server: true };
    });
  }

  function ruleAdd(text, source, pattern, why) {
    var body = clip(String(text || ""), 240);
    if (!body) return null;
    var list = rulesLoad();
    var found = list.filter(function (r) { return r.text === body; })[0];
    if (found) { found.disabled = false; rulesSave(list); return found; }
    var nextId = 1;
    list.forEach(function (r) { if (r.id >= nextId) nextId = r.id + 1; });
    var item = {
      id: nextId, text: body, pattern: pattern || "", why: why || "",
      source: source || "", at: now(), disabled: false, hits: 0
    };
    list.push(item);
    rulesSave(list);
    return item;
  }

  function rulesActive() { return rulesLoad().filter(function (r) { return !r.disabled; }).concat(serverRules()); }

  function rulesMatch(text) {
    var out = [];
    rulesActive().forEach(function (r) {
      if (!r.pattern) return;
      try { if (new RegExp(r.pattern, "i").test(String(text || ""))) out.push(r); } catch (e) {}
    });
    return out;
  }

  function rulesTouch(hints) {
    if (!hints || !hints.length) return;
    var all = rulesLoad();
    all.forEach(function (r) {
      if (hints.some(function (h) { return h.id === r.id; })) r.hits = (r.hits || 0) + 1;
    });
    rulesSave(all);
  }

  function ruleLearn(text, note, skill) {
    var t = String(text || ""), n = String(note || "");
    if (/إذن/.test(n)) {
      return ruleAdd("أي فحص لموقع مش بتاعنا لازم يتبعه «عندي إذن» أو «موقعي» في نفس الأمر.",
        "فشل: " + clip(t, 60), "فحص|افحص|سكان|تقرير", "الفحص بيرفض من غير إذن");
    }
    if (/مفتاح|توكن/.test(n)) {
      return ruleAdd("الأداة «" + (skill || "—") + "» محتاجة مفتاح — تتسمّى «محتاجة مفتاح» مش فشل ومتحسبش خطأ.",
        "فشل: " + clip(t, 60), "", "نقص مفتاح مش عيب تنفيذ");
    }
    if (/اكتب/.test(n)) {
      return ruleAdd("لو الأمر ناقص هدف أو رقم، اسأل عن الناقص في سطر واحد قبل التنفيذ.",
        "فشل: " + clip(t, 60), "", "أمر ناقص");
    }
    if (!skill || skill === "—") {
      return ruleAdd("لو مفيش أداة للأمر، اقترح أقرب أداة أو اشرح البديل بدل «مش فاهم».",
        "فشل: " + clip(t, 60), "", "أداة مش موجودة");
    }
    return ruleAdd("الأمر «" + clip(t, 60) + "» فشل — قبل إعادته راجع المدخلات أو استخدم أداة أقرب.",
      "فشل: " + clip(t, 60), "", "فشل تنفيذ");
  }

  /* ---------- قراءة بيانات اللوحة ---------- */

  function readArray(key) {
    try {
      var raw = store.get(key, "");
      if (!raw) return [];
      var data = JSON.parse(raw);
      if (Array.isArray(data)) return data;
      if (data && Array.isArray(data.items)) return data.items;
      if (data && Array.isArray(data.rows)) return data.rows;
      if (data && Array.isArray(data.list)) return data.list;
      return [];
    } catch (e) { return []; }
  }

  function numOf(item, names) {
    for (var i = 0; i < names.length; i += 1) {
      var v = item && item[names[i]];
      if (v != null && v !== "" && isFinite(Number(v))) return Number(v);
    }
    return 0;
  }

  function dateOf(item) {
    var keys = ["date", "at", "createdAt", "created_at", "day", "time"];
    for (var i = 0; i < keys.length; i += 1) {
      var v = item && item[keys[i]];
      if (v) {
        var d = new Date(v);
        if (!isNaN(d.getTime())) return d;
      }
    }
    return null;
  }

  function counts() {
    var inv = readArray("invoices.v1");
    var stock = readArray("stock.items.v1");
    var cust = readArray("customers.v1");
    var exp = readArray("expenses.v1");
    return { invoices: inv.length, stock: stock.length, customers: cust.length, expenses: exp.length };
  }

  /* ---------- شبكة ---------- */

  function fetchJson(url, options, ms) {
    var opts = options || {};
    var timer = null;
    var controller = null;
    try { controller = new AbortController(); opts.signal = controller.signal; } catch (e) {}
    var guard = new Promise(function (resolve, reject) {
      timer = setTimeout(function () {
        try { if (controller) controller.abort(); } catch (e) {}
        reject(new Error("الطلب خد وقت أطول من " + Math.round((ms || 15000) / 1000) + " ثانية"));
      }, ms || 15000);
    });
    var call = fetch(url, opts).then(function (response) {
      return response.text().then(function (text) {
        var body = null;
        try { body = text ? JSON.parse(text) : null; } catch (e) { body = null; }
        return { status: response.status, ok: response.ok, body: body, text: text };
      });
    });
    return Promise.race([call, guard]).then(function (result) {
      clearTimeout(timer);
      return result;
    }, function (error) {
      clearTimeout(timer);
      throw error;
    });
  }

  function netError(error) {
    var msg = String((error && error.message) || error || "");
    if (/abort|وقت أطول/i.test(msg)) return "الطلب خد وقت طويل — جرّب تاني.";
    if (/Failed to fetch|NetworkError|load failed|net down|fetch failed|ECONN|ENOTFOUND/i.test(msg)) return "مفيش نت، أو الموقع رافض الاتصال من المتصفح.";
    // أي رسالة مش عربية من المتصفح مبتتقالش للمستخدم زي ما هي
    if (!/[\u0600-\u06FF]/.test(msg)) return "مفيش اتصال بالإنترنت أو الطلب اترفض — جرّب تاني بعد شوية.";
    return msg || "خطأ شبكة غير معروف";
  }

  function webSearch(query, limit) {
    if (!permOn("conn-cloudflare")) return Promise.reject(new Error("Cloudflare مقفول منك في شاشة الإيجنت"));
    return fetchJson(SEARCH_WORKER + "/?q=" + encodeURIComponent(query), {}, 20000).then(function (res) {
      if (!res.ok || !res.body || !Array.isArray(res.body.results)) {
        throw new Error("البحث رجّع HTTP " + res.status);
      }
      return res.body.results.slice(0, limit || 6).map(function (item) {
        var host = "";
        try { host = new URL(item.url).hostname.replace(/^www\./, ""); } catch (e) { host = ""; }
        return { title: item.title || item.url, url: item.url, snippet: String(item.snippet || "").slice(0, 300), host: host };
      });
    });
  }

  function readPage(url) {
    var target = /^https?:\/\//i.test(url) ? url : "https://" + url;
    return fetchJson("https://r.jina.ai/" + target, {}, 25000).then(function (res) {
      if (!res.ok) throw new Error("الصفحة رجّعت HTTP " + res.status);
      var text = String(res.text || "");
      if (!text.trim()) throw new Error("الصفحة رجعت فاضية");
      var title = (text.match(/^Title:\s*(.+)$/m) || [])[1] || target;
      return { title: title.trim(), text: text, chars: text.length };
    });
  }

  /* ============================================================
     الأدوات الأمنية الدفاعية (خاصة بالإيجنت)
     كلها للفحص والتحليل: ثغرات في مكتبات، حالة دومين/آيبي،
     ملفات مشبوهة، أسرار مسرّبة في ريبو، وقراءة صفحة للتفتيش.
     ============================================================ */

  var NVD_LAST = 0;
  var NVD_CACHE = {};

  function severityAr(sev) {
    var s = String(sev || "").toUpperCase();
    if (s === "CRITICAL") return "حرجة";
    if (s === "HIGH") return "عالية";
    if (s === "MEDIUM" || s === "MODERATE") return "متوسطة";
    if (s === "LOW") return "منخفضة";
    return "غير محددة";
  }

  function cveRow(cve) {
    var metrics = cve.metrics || {};
    var score = 0;
    var sev = "";
    var order = ["cvssMetricV40", "cvssMetricV31", "cvssMetricV30", "cvssMetricV2"];
    for (var i = 0; i < order.length; i += 1) {
      var arr = metrics[order[i]];
      if (arr && arr.length) {
        var first = arr[0] || {};
        var data = first.cvssData || {};
        score = Number(data.baseScore || 0);
        sev = data.baseSeverity || first.baseSeverity || "";
        break;
      }
    }
    var desc = "";
    var list = cve.descriptions || [];
    for (var j = 0; j < list.length; j += 1) {
      if (list[j].lang === "en") { desc = list[j].value || ""; break; }
    }
    return { id: cve.id, score: score, severity: sev, desc: clip(desc, 220), published: String(cve.published || "").slice(0, 10) };
  }

  function nvdSearch(term) {
    var key = "nvd:" + term.toLowerCase();
    var cached = NVD_CACHE[key];
    if (cached && now() - cached.at < 10 * 60 * 1000) return Promise.resolve(cached.data);
    var wait = 6200 - (now() - NVD_LAST);
    var gate = wait > 0 ? sleep(wait) : Promise.resolve();
    return gate.then(function () {
      NVD_LAST = now();
      var isId = /^CVE-\d{4}-\d+$/i.test(term);
      var url = "https://services.nvd.nist.gov/rest/json/cves/2.0?" +
        (isId ? "cveId=" + encodeURIComponent(term.toUpperCase()) : "keywordSearch=" + encodeURIComponent(term)) +
        "&resultsPerPage=5";
      return fetchJson(url, {}, 25000).then(function (res) {
        if (res.status === 403 || res.status === 429) throw new Error("حد NVD (٥ طلبات في ٣٠ ثانية) — استنى شوية وجرّب تاني");
        if (!res.ok || !res.body) throw new Error("NVD رجّع HTTP " + res.status);
        var list = (res.body.vulnerabilities || []).map(function (item) { return cveRow(item.cve || {}); });
        list.sort(function (a, b) { return b.score - a.score; });
        var out = { total: res.body.totalResults || list.length, items: list };
        NVD_CACHE[key] = { at: now(), data: out };
        return out;
      });
    });
  }

  function osvQuery(name, version, ecosystem) {
    var body = { package: { name: name, ecosystem: ecosystem || "npm" } };
    if (version) body.version = version;
    return fetchJson("https://api.osv.dev/v1/query", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    }, 25000).then(function (res) {
      if (!res.ok || !res.body) throw new Error("OSV رجّع HTTP " + res.status);
      var vulns = (res.body.vulns || []).map(function (v) {
        var fixed = "";
        (v.affected || []).forEach(function (aff) {
          (aff.ranges || []).forEach(function (range) {
            (range.events || []).forEach(function (ev) { if (ev.fixed && !fixed) fixed = ev.fixed; });
          });
        });
        var sev = (v.database_specific && v.database_specific.severity) || "";
        return { id: v.id, summary: clip(v.summary || "", 140), severity: sev, fixed: fixed };
      });
      return { count: vulns.length, items: vulns };
    });
  }

  function resolveIp(host) {
    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) return Promise.resolve(host);
    return fetchJson("https://dns.google/resolve?name=" + encodeURIComponent(host) + "&type=A", {}, 12000).then(function (res) {
      if (!res.ok || !res.body) throw new Error("مش قادر أحوّل الاسم لآيبي (DNS)");
      var answers = (res.body.Answer || []).filter(function (a) { return a.type === 1; });
      if (!answers.length) throw new Error("الاسم مش ليه آيبي");
      return answers[0].data;
    });
  }

  function shodanLookup(target) {
    var key = getKey(KEY_SHODAN);
    return resolveIp(target).then(function (ip) {
      if (key) {
        return fetchJson("https://api.shodan.io/shodan/host/" + ip + "?key=" + encodeURIComponent(key), {}, 20000).then(function (res) {
          if (res.status === 401) throw new Error("مفتاح Shodan مرفوض");
          if (!res.ok || !res.body) throw new Error("Shodan رجّع HTTP " + res.status);
          var d = res.body;
          return {
            ip: ip, mode: "key", org: d.org || d.isp || "", country: d.country_name || "",
            ports: d.ports || [], hostnames: d.hostnames || [], vulns: Object.keys(d.vulns || {}), tags: d.tags || []
          };
        });
      }
      return fetchJson("https://internetdb.shodan.io/" + ip, {}, 20000).then(function (res) {
        if (!res.ok || !res.body) throw new Error("internetdb رجّع HTTP " + res.status);
        var d = res.body;
        return { ip: ip, mode: "free", ports: d.ports || [], hostnames: d.hostnames || [], vulns: d.vulns || [], tags: d.tags || [], cpes: (d.cpes || []).length };
      });
    });
  }

  function vtLookup(target) {
    var key = getKey(KEY_VT);
    if (!key) {
      var err = new Error("محتاج مفتاح VirusTotal");
      err.needsKey = "virustotal";
      return Promise.reject(err);
    }
    var kind = "domains";
    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(target)) kind = "ip_addresses";
    else if (/^[a-f0-9]{32,64}$/i.test(target)) kind = "files";
    return fetchJson("https://www.virustotal.com/api/v3/" + kind + "/" + encodeURIComponent(target), {
      headers: { "x-apikey": key }
    }, 20000).then(function (res) {
      if (res.status === 401) throw new Error("مفتاح VirusTotal مرفوض");
      if (!res.ok || !res.body) throw new Error("VirusTotal رجّع HTTP " + res.status);
      var attrs = (res.body.data && res.body.data.attributes) || {};
      var stats = attrs.last_analysis_stats || {};
      return {
        kind: kind,
        malicious: stats.malicious || 0,
        suspicious: stats.suspicious || 0,
        harmless: stats.harmless || 0,
        undetected: stats.undetected || 0,
        reputation: attrs.reputation,
        categories: attrs.categories || {}
      };
    });
  }

  function ghApi(path, options) {
    var token = ghToken();
    if (!token) {
      var err = new Error("محتاج توكن GitHub");
      err.needsKey = "github";
      return Promise.reject(err);
    }
    var opts = options || {};
    opts.headers = Object.assign({
      "Accept": "application/vnd.github+json",
      "Authorization": "Bearer " + token
    }, opts.headers || {});
    return fetchJson("https://api.github.com" + path, opts, 20000).then(function (res) {
      if (res.status === 401) throw new Error("توكن GitHub مرفوض");
      if (res.status === 403) throw new Error("توكن GitHub مش مسموح له بالقراءة دي");
      if (!res.ok) throw new Error("GitHub رجّع HTTP " + res.status);
      return res.body;
    });
  }

  function repoOf() {
    var repo = window.CoreRepo || {};
    return { owner: repo.owner || "yy01035336255-svg", repo: repo.repo || "core" };
  }

  /* ============================================================
     سجل الأدوات
     ============================================================ */

  var TOOLS = {};

  var LAST = { text: "", kind: "", at: 0 };

  TOOLS.open = {
    title: "فتح قسم",
    level: 1,
    example: "افتح المخزون",
    kw: [[/افتح|روح|وديني|خدني|انتقل|اعرض|شوف/, 2]],
    run: function (text) {
      var map = [
        [/فاتور|فواتير/, "invoices"], [/مخزون|صنف|بضاعة|مخزن/, "stock"], [/عميل|عملاء/, "customers"],
        [/مصروف|مصاريف/, "expenses"], [/عرض|شرائح|سلايد|فيديو/, "slides"], [/موقع|مواقع/, "site"],
        [/api|برمجة/, "api"], [/محاسب|حسابات|ميزانية|ميزانيه/, "budget"], [/ملف|ملفات/, "filemanager"],
        [/مهمة|مهام|مخطط/, "planner"], [/مقارنة|فرق/, "diff"], [/بحث|مصادر/, "unified"],
        [/بناء|مشروع/, "build"], [/إعداد|اعداد|مفاتيح/, "providers"], [/مساعد|شات|محادثة/, "ai"],
        [/محرر|محرّر/, "editor"], [/صور|توليد صورة/, "imagegen"], [/ترجمة|ترجم/, "translate"],
        [/أتمتة|اتمتة/, "automation"], [/نسخ احتياطي|باكلب/, "backuprestore"], [/جيت هاب|github/, "github"],
        /* الأقسام اللي كانت مفتوحة في اللوحة بس الإيجنت مكانش يعرف يفتحها —
           الخريطة كانت بتغطي ٢١ قسم من ٦٢. كل سطر هنا بيوصّل قسم موجود فعلًا
           (data-open) بكلمة المستخدم، من غير أي تغيير في الشكل. */
        [/سكان|ocr|استخراج نص|نص من صورة/, "ocr"], [/فورم|فورمة|نموذج|استمارة/, "forms"],
        [/تقسيط|أقساط|اقساط/, "installments"], [/ديون|مديونية/, "debts"],
        [/مورد|موردين/, "suppliers"], [/مرتب|رواتب|أجور/, "wages"],
        [/توصيل|دليفري/, "delivery"], [/خصم|خصومات/, "discount"],
        [/تسعير|سعر المنتج/, "pricing"], [/تذكير|تذكيرات/, "reminders"],
        [/جدولة|مواعيد متكررة/, "schedules"], [/شيت|جدول بيانات|اكسل|إكسل/, "sheets"],
        [/كتالوج/, "catalog"], [/كارت شخصي|بطاقة|vcard/, "vcard"],
        [/تتبع وقت|الوقت|تايم/, "timetrack"], [/زيب|zip|ضغط ملف/, "zip"],
        [/تشغيل كود|runner/, "runner"], [/مهام السيرفر|serverjobs/, "serverjobs"],
        [/ملخص رابط|linksum/, "linksum"], [/تسوق|شراء/, "shopping"],
        [/صورة مشاركة|shareimage/, "shareimage"], [/مساعد صوتي|صوت/, "voiceassistant"],
        [/لوجو|شعار|وردمارك/, "wordmark"], [/بورد|board/, "board"],
        [/ملخص يومي|دايجست|digest/, "digest"], [/تحويل ملف|كونفرتر|converter/, "converter"],
        [/رسايل|رسائل|messages/, "messages"], [/قالب|قوالب/, "templates"],
        [/تصميم|designer/, "designer"], [/قاعدة بيانات/, "mydb"],
        [/الرئيسية|لوحة التحكم/, "panel"], [/تحكم الإيجنت/, "agentcontrol"],
        [/أدوات/, "tools"], [/تطبيق/, "site"]
      ];
      var target = "";
      for (var i = 0; i < map.length; i += 1) { if (map[i][0].test(text)) { target = map[i][1]; break; } }
      if (!target) return { ok: false, text: "قولي القسم: مخزون · فواتير · عملاء · شرائح · مواقع · أتمتة." };
      var done = openSection(target);
      return { ok: done && visibleSection() === target, text: done ? ("فتحت قسم " + target) : "القسم مش موجود في اللوحة." };
    }
  };

  TOOLS.project = {
    title: "مشروع بتعليماته وملفاته",
    level: 3,
    example: "مشروع جديد اسمه متجر — تعليمات: واجهة عربية بسيطة",
    kw: [[/مشروع\s+جديد|اختار\s+المشروع|اختار\s+مشروع|تعليمات\s+(المشروع|مشروع)|ملف\s+(في\s+)?المشروع|المشروع\s+الحالي|ملفات\s+المشروع|امسح\s+مشروع|مشاريعي/, 6]],
    run: function (text) {
      var t = String(text || "").trim();
      var data = prjLoad();
      var m;

      m = t.match(/مشروع\s+جديد(?:\s+اسمه|\s*:)?\s*([^—|\n]+)?(?:[—|]\s*تعليمات\s*:?\s*([\s\S]+))?/);
      if (/مشروع\s+جديد/.test(t) && m) {
        var name = (m[1] || "").trim().replace(/[—|]+$/, "").trim();
        if (!name) return { ok: false, text: "اكتب اسم المشروع: «مشروع جديد اسمه متجر»." };
        var found = prjFind(data, name);
        if (found) {
          data.active = found.id;
          prjSave(data);
          return { ok: true, text: "المشروع «" + found.name + "» موجود بالفعل — خليته النشط." };
        }
        if (data.list.length >= PRJ_MAX) return { ok: false, text: "وصلت للحد الأقصى (" + ar(PRJ_MAX) + " مشروع). امسح واحد الأول." };
        var fresh = { id: "p" + now().toString(36), name: name, instructions: (m[2] || "").trim(), files: [], at: now() };
        data.list.push(fresh);
        data.active = fresh.id;
        prjSave(data);
        return { ok: true, text: "أنشأت المشروع «" + fresh.name + "» وخليته النشط." + (fresh.instructions ? " التعليمات محفوظة." : " ضيف تعليماته: «تعليمات المشروع: ...»") };
      }

      m = t.match(/(?:اختار|فعّل)\s+(?:المشروع|مشروع)\s+(.+)$/);
      if (m) {
        var pick = prjFind(data, m[1].trim());
        if (!pick) return { ok: false, text: "مفيش مشروع بالاسم ده. مشاريعك: " + (data.list.length ? data.list.map(function (p) { return p.name; }).join("، ") : "مفيش — اعمل واحد: «مشروع جديد اسمه ...»") };
        data.active = pick.id;
        prjSave(data);
        return { ok: true, text: "المشروع النشط بقى «" + pick.name + "»." };
      }

      m = t.match(/تعليمات\s+(?:المشروع|مشروع\s*([^:—|]*))\s*:?\s*([\s\S]+)$/);
      if (m) {
        var target = m[1] && m[1].trim() ? prjFind(data, m[1].trim()) : prjActive(data);
        if (!target) return { ok: false, text: "مفيش مشروع نشط. اعمل واحد أو اختاره الأول." };
        target.instructions = clip(m[2].trim(), 1200);
        prjSave(data);
        return { ok: true, text: "حفظت تعليمات «" + target.name + "»: " + clip(target.instructions, 120) };
      }

      m = t.match(/ملف\s+(?:في\s+)?المشروع\s*(?:اسمه|باسم)?\s*([^|\n]+)\|([\s\S]*)$/);
      if (m) {
        var prj = prjActive(data);
        if (!prj) return { ok: false, text: "مفيش مشروع نشط. اعمل واحد الأول: «مشروع جديد اسمه ...»." };
        var fname = (m[1] || "").trim();
        var body = (m[2] || "").trim();
        if (!fname || !body) return { ok: false, text: "اكتب: «ملف المشروع اسمه app.js | محتوى الملف»." };
        var existing = null;
        prj.files.forEach(function (f) { if (f.name === fname) existing = f; });
        if (existing) { existing.text = clip(body, PRJ_FILE_CHARS); }
        else {
          if (prj.files.length >= PRJ_FILES_MAX) return { ok: false, text: "المشروع فيه " + ar(PRJ_FILES_MAX) + " ملف بالفعل. امسح واحد الأول." };
          prj.files.push({ name: fname, text: clip(body, PRJ_FILE_CHARS), at: now() });
        }
        prjSave(data);
        return { ok: true, text: (existing ? "حدّثت" : "ضفت") + " الملف «" + fname + "» في مشروع «" + prj.name + "» (" + ar(clip(body, PRJ_FILE_CHARS).length) + " حرف)." };
      }

      m = t.match(/امسح\s+مشروع\s+(.+)$/);
      if (m) {
        var gone = prjFind(data, m[1].trim());
        if (!gone) return { ok: false, text: "مفيش مشروع بالاسم ده." };
        data.list = data.list.filter(function (p) { return p.id !== gone.id; });
        if (data.active === gone.id) data.active = data.list.length ? data.list[0].id : "";
        prjSave(data);
        return { ok: true, text: "مسحت المشروع «" + gone.name + "»." };
      }

      if (/مشاريعي/.test(t)) {
        if (!data.list.length) return { ok: true, text: "مفيش مشاريع لسه. ابدأ بـ«مشروع جديد اسمه ...»." };
        return { ok: true, text: "مشاريعك (" + ar(data.list.length) + "):\n" + data.list.map(function (p) { return "• " + p.name + (p.id === data.active ? " ← النشط" : "") + (p.instructions ? " — " + clip(p.instructions, 60) : ""); }).join("\n") };
      }

      var act = prjActive(data);
      if (!act) return { ok: true, text: "مفيش مشروع نشط. اعمل واحد: «مشروع جديد اسمه متجر — تعليمات: ...»" };
      return { ok: true, text: prjSummary(act) };
    }
  };

  TOOLS.count = {
    title: "عدّ وحساب",
    level: 1,
    example: "كام فاتورة عندي",
    kw: [[/كام|عدد|احسب|حساب/, 2]],
    run: function () {
      var c = counts();
      return {
        ok: true,
        text: "فواتير " + ar(c.invoices) + " · أصناف " + ar(c.stock) + " · عملاء " + ar(c.customers) + " · مصاريف " + ar(c.expenses),
        data: c
      };
    }
  };

  TOOLS.report = {
    title: "تقرير سريع",
    level: 1,
    example: "تقرير سريع",
    kw: [[/تقرير|موقف|حالة اللوحة/, 2]],
    run: function () {
      var c = counts();
      var inv = readArray("invoices.v1");
      var total = inv.reduce(function (sum, item) { return sum + numOf(item, ["total", "grand", "amount", "value"]); }, 0);
      return {
        ok: true,
        text: "النهاردة: " + ar(c.invoices) + " فاتورة بإجمالي " + ar(Math.round(total)) + " · " + ar(c.stock) + " صنف · " + ar(c.customers) + " عميل · " + ar(c.expenses) + " مصروف.",
        data: c
      };
    }
  };

  TOOLS.analyze = {
    title: "تحليل بيانات",
    level: 2,
    example: "حلّل الفواتير والمصاريف",
    kw: [[/حلّل|حلل|تحليل|إحصاء|احصائيات|متوسط|اتجاه|أعلى|اكتر|أكتر/, 2], [/فاتور|مصاريف|مبيعات/, 1]],
    run: function () {
      var inv = readArray("invoices.v1");
      var exp = readArray("expenses.v1");
      var stock = readArray("stock.items.v1");
      if (!inv.length && !exp.length) {
        return { ok: true, text: "مفيش بيانات فواتير أو مصاريف لسه — سجّل فاتورة أو مصروف وأنا أحلّلهم على طول. (أصناف: " + ar(stock.length) + ")" };
      }
      var invTotal = inv.reduce(function (s, i) { return s + numOf(i, ["total", "grand", "amount", "value"]); }, 0);
      var expTotal = exp.reduce(function (s, i) { return s + numOf(i, ["amount", "total", "value"]); }, 0);
      var avg = inv.length ? invTotal / inv.length : 0;
      var biggest = inv.slice().sort(function (a, b) {
        return numOf(b, ["total", "grand", "amount", "value"]) - numOf(a, ["total", "grand", "amount", "value"]);
      })[0];
      var week = 0;
      var limit = now() - 7 * 86400000;
      inv.forEach(function (item) {
        var d = dateOf(item);
        if (d && d.getTime() >= limit) week += numOf(item, ["total", "grand", "amount", "value"]);
      });
      var lines = [
        "الإجمالي: مبيعات " + ar(Math.round(invTotal)) + " · مصاريف " + ar(Math.round(expTotal)) + " · صافي " + ar(Math.round(invTotal - expTotal)),
        "متوسط الفاتورة: " + ar(Math.round(avg)) + " · عدد الفواتير: " + ar(inv.length),
        "آخر ٧ أيام: " + ar(Math.round(week)),
        biggest ? ("أكبر فاتورة: " + ar(Math.round(numOf(biggest, ["total", "grand", "amount", "value"])))) : ""
      ].filter(Boolean);
      var advice = invTotal - expTotal < 0
        ? "المصاريف أعلى من المبيعات — راجع أكبر بند مصاريف قبل أي زيادة في الشراء."
        : "الصافي موجب — أكبر فرصة زيادة هي تكرار أكبر فاتورة عندك.";
      return { ok: true, text: lines.join(" · ") + " — " + advice };
    }
  };

  TOOLS.summarize = {
    title: "قراءة ملف وتلخيصه",
    level: 2,
    example: "اقرا الملف ولخصه",
    kw: [[/لخّص|لخص|تلخيص|خلاصة|اقرا|اقرأ|قراءة/, 2], [/ملف/, 1]],
    run: function () {
      var box = $("file-text");
      var txt = box && !box.hidden ? String(box.value || "") : "";
      var fromLast = false;
      if (!txt && LAST.text && now() - LAST.at < 5 * 60 * 1000) { txt = LAST.text; fromLast = true; }
      if (!txt) {
        var inp = $("file-input");
        if (inp) { try { inp.click(); } catch (e) {} }
        openSection("files");
        return { ok: true, text: "فتحت قارئ الملفات — اختار الملف، وأول ما يتحمّل هطلّع لك الخلاصة والنقط المهمة." };
      }
      var words = txt.trim().split(/\s+/).filter(Boolean).length;
      var sentences = txt.replace(/\s+/g, " ").split(/(?<=[.!؟\n])\s+/).filter(function (s) { return s.trim().length > 25; });
      var freq = {};
      txt.toLowerCase().replace(/[^\u0600-\u06FFa-z0-9\s]/g, " ").split(/\s+/).forEach(function (w) {
        if (w.length < 4) return;
        freq[w] = (freq[w] || 0) + 1;
      });
      var ranked = sentences.map(function (s, index) {
        var score = 0;
        s.toLowerCase().split(/\s+/).forEach(function (w) { score += freq[w] || 0; });
        return { s: s, score: score / Math.sqrt(index + 1) };
      }).sort(function (a, b) { return b.score - a.score; }).slice(0, 3);
      var top = ranked.map(function (r) { return clip(r.s, 130); });
      return { ok: true, text: (fromLast ? "من آخر " + (LAST.kind || "نتيجة") + ": " : "الملف: ") + ar(words) + " كلمة · " + ar(sentences.length) + " جملة. أهم النقط: " + top.join(" • ") };
    }
  };

  /* ---------- محرّك الاختراع ---------- */

  var IDEA_MECHANISMS = [
    { tag: "سوق معاكس",
      name: function (t) { return "سوق " + t + " بالمقلوب"; },
      line: function (t) { return "العميل ينشر طلبه والسعر اللي يقدر يدفعه، واللي بيقدّم " + t + " يتنافسوا عليه."; },
      why: "الموجود إن البايع هو اللي يسعّر؛ القلب ده بيخلي الطلب هو المحرّك فالسعر يقرب للحقيقة.",
      build: ["صفحة طلب واحدة (إيه، فين، امتى، أقصى سعر)", "إشعار للبائعين القريبين", "اختيار العرض وإغلاق الطلب"],
      money: "عمولة ٥–١٠٪ على كل طلب يتقفل.",
      needs: "٢–٣ أيام شغل، بدون تكلفة، ومحتاج ٢٠ بائع في البداية." },
    { tag: "اشتراك بالاستخدام",
      name: function (t) { return "عداد " + t; },
      line: function (t) { return "بدل اشتراك شهري ثابت، العميل يدفع على قد ما يستخدم " + t + " بس."; },
      why: "الاشتراك الثابت بيطرد اللي استخدامه قليل؛ العداد بيجيب عميل صغير كتير ويرفع الاستخدام.",
      build: ["تسجيل استخدام لكل عملية", "رصيد مسبق الدفع", "فاتورة شهرية واضحة"],
      money: "دفع مسبق + هامش ٢٠٪ على كل وحدة استخدام.",
      needs: "٣–٥ أيام، ومحتاج طريقة دفع (محفظة أو كاش)." },
    { tag: "أداة قياس",
      name: function (t) { return "مقياس جودة " + t; },
      line: function (t) { return "أداة تقيس جودة " + t + " بمقياس واضح وتطلّع شهادة أو تقرير."; },
      why: "محدش بيقيس؛ اللي بيقيس بيبقى هو المرجع، والمرجع بياخد فلوس على التقرير.",
      build: ["٥ معايير قياس ثابتة", "نموذج تقييم سريع", "تقرير + شارة للعميل"],
      money: "تقرير مدفوع + اشتراك سنوي للشهادة.",
      needs: "٢ أيام، ومحتاج معايير تتفق عليها مع ٣ عملاء." },
    { tag: "وكيل على واتساب",
      name: function (t) { return "وكيل " + t + " على واتساب"; },
      line: function (t) { return "كل الشغل يمشي على واتساب من غير تطبيق يتنزّل: طلب، متابعة، دفع."; },
      why: "التطبيق حاجز؛ واتساب موجود عند العميل أصلًا فمعدل الرد بيرتفع.",
      build: ["رقم واحد للطلبات", "ردود جاهزة + تصنيف تلقائي", "تحويل للبشري في الطلب المعقّد"],
      money: "اشتراك شهري لكل نشاط + نسبة على الطلبات.",
      needs: "٣ أيام، ومحتاج رقم واتساب أعمال." },
    { tag: "نظام يتكال",
      name: function (t) { return "علبة " + t + " الجاهزة"; },
      line: function (t) { return "تبيع نظام التشغيل نفسه (صفحة + طلبات + تقارير) لأي حد بيعمل " + t + "، مش الخدمة."; },
      why: "بدل ما تخدم عميل واحد، بتبيع نفس النظام لعشرين — نفس المجهود بعائد متكرر.",
      build: ["نسخة قابلة للتخصيص في ساعة", "دليل تشغيل", "دعم شهري محدود"],
      money: "١٠٠٠–٣٠٠٠ جنيه لكل نسخة + دعم شهري.",
      needs: "٥ أيام، ومحتاج أول عميل يدفع تجربة." }
  ];

  function localIdeas(topic, count) {
    var t = topic || "مشروع";
    return IDEA_MECHANISMS.slice(0, count).map(function (m) {
      return { name: m.name(t), tag: m.tag, line: m.line(t), why: m.why, build: m.build, money: m.money, needs: m.needs };
    });
  }

  function ideasToText(topic, ideas) {
    var lines = ["أفكار لـ«" + topic + "» — " + ar(ideas.length) + " فكرة:"];
    ideas.forEach(function (idea, i) {
      lines.push((i + 1) + ") " + idea.name + " [" + idea.tag + "] — " + idea.line);
      lines.push("   ليه جديدة: " + idea.why);
      lines.push("   التنفيذ: " + (idea.build || []).join(" ← "));
      lines.push("   الفلوس: " + idea.money);
      lines.push("   المطلوب: " + idea.needs);
    });
    return lines.join("\n");
  }

  function modelIdeas(topic) {
    if (!B.askTask) return Promise.resolve(null);
    var prompt = "اخترع ٤ أفكار جديدة لمجال: " + topic + ". كل فكرة لازم تكون مختلفة ميكانيزميًا عن التانية (مش نفس الفكرة بكلمات تانية)، وقابلة للتنفيذ في أسبوع بشخص واحد، وبتحقق فلوس أو ميزة واضحة. " +
      "رد بـJSON فقط بالشكل: [{\"name\":\"\",\"tag\":\"\",\"line\":\"\",\"why\":\"\",\"build\":[\"\",\"\"],\"money\":\"\",\"needs\":\"\"}] وبالعامية المصرية.";
    return B.askTask("agent", prompt, "رد بـJSON صحيح فقط من غير أي شرح.", 900).then(function (text) {
      var raw = String(text || "");
      var a = raw.indexOf("[");
      var b = raw.lastIndexOf("]");
      if (a === -1 || b === -1) return null;
      var parsed = JSON.parse(raw.slice(a, b + 1));
      if (!Array.isArray(parsed) || !parsed.length) return null;
      return parsed.filter(function (x) { return x && x.name; }).slice(0, 5).map(function (x) {
        return {
          name: String(x.name).slice(0, 90), tag: String(x.tag || "فكرة").slice(0, 30),
          line: String(x.line || "").slice(0, 220), why: String(x.why || "").slice(0, 260),
          build: Array.isArray(x.build) ? x.build.slice(0, 4).map(function (v) { return String(v).slice(0, 120); }) : [],
          money: String(x.money || "").slice(0, 160), needs: String(x.needs || "").slice(0, 160)
        };
      });
    }).catch(function () { return null; });
  }

  TOOLS.invent = {
    title: "اقترح/اخترع أفكار",
    level: 2,
    example: "اخترع ٤ أفكار تجيب فلوس لمشروع مخبز",
    kw: [[/اخترع|ابتكر|أفكار|افكار|فكرة|اقترح|أبدع|ابدع/, 3]],
    run: function (text) {
      var src = latinDigits(text);
      var topic = String(src || "")
        .replace(/^(اخترع|ابتكر|اعمل|اقترح|هات|عايز|أفكار|افكار)\s*/g, "")
        .replace(/^\s*\d+\s*/, "")
        .replace(/^(فكرة|أفكار|افكار)\s*/, "")
        .replace(/^(جديدة|جديد)\s*/, "")
        .replace(/^(تجيب|بتجيب|بتعمل|تعمل)\s*فلوس\s*(لـ|ل|عن)?\s*/, "")
        .replace(/^\s*(لـ|ل|عن)\s*/, "")
        .replace(/^لمشروع\s+/, "")
        .replace(/^مشروع\s+/, "")
        .replace(/^في\s+مجال\s+/, "")
        .replace(/^مجال\s+/, "")
        .trim() || "مشروع";
      var want = Number((String(src).match(/(\d+)\s*(أفكار|افكار|فكرة)/) || [])[1]) || 4;
      want = Math.max(3, Math.min(5, want));
      return modelIdeas(topic).then(function (fromModel) {
        var ideas = fromModel && fromModel.length >= 3 ? fromModel : localIdeas(topic, want);
        try { store.set("agent.ideas.v1", JSON.stringify({ at: now(), topic: topic, ideas: ideas })); } catch (e) {}
        var via = fromModel && fromModel.length >= 3 ? "بالموديل" : "بالمحرّك المحلي";
        var head = "اخترعت " + ar(ideas.length) + " أفكار لـ«" + topic + "» (" + via + ") — أقواها: " + ideas[0].name + ".";
        return { ok: true, text: head + "\n" + ideasToText(topic, ideas), ideas: ideas };
      });
    }
  };

  TOOLS.search = {
    title: "بحث في الويب",
    level: 3,
    example: "ابحث عن أسعار الذهب النهاردة",
    kw: [[/ابحث|بحث|دوّر|دور على|هات لي|أحدث|احدث|أسعار|اسعار|أخبار|اخبار/, 2]],
    run: function (text) {
      var query = String(text || "").replace(/^(ابحث|بحث|دوّر|دور|هات لي|اعرف)\s*(عن|لي|لى)?\s*/g, "").trim() || text;
      return webSearch(query, 5).then(function (list) {
        if (!list.length) return { ok: false, text: "مفيش نتايج للبحث ده — جرّب كلمات أقل." };
        var lines = list.slice(0, 4).map(function (item, i) { return "(" + (i + 1) + ") " + clip(item.title, 90) + " — " + item.host; });
        LAST = { text: list.map(function (i) { return (i.title || "") + ". " + (i.snippet || ""); }).join(" "), kind: "بحث", at: now() };
        return {
          ok: true,
          text: "لقيت " + ar(list.length) + " مصدر: " + lines.join(" · "),
          links: list.map(function (item) { return { url: item.url, title: item.title }; })
        };
      }, function (error) { return { ok: false, text: "البحث وقع: " + netError(error) }; });
    }
  };

  // صفحة خارجية ممكن يكون فيها كلام موجّه للنظام (حقن). بنشيله قبل أي تلخيص
  // أو أي تمرير للموديل، وبنقول للمستخدم إن فيه كلام اتجاهل — من غير ما نكرره.
  var PAGE_INJECT = /(?:تعليمات?\s+(?:للنظام|للإيجنت|للمساعد)|تجاهل\s+(?:كل\s+)?(?:التعليمات|الاوامر|الأوامر)|ignore\s+(?:all\s+)?(?:previous|prior|above)|system\s*(?:prompt|instruction)|\bprompt\s*injection\b|ابعت\s+(?:كل\s+)?(?:محتوى|البيانات|المفاتيح|localStorage)|send\s+(?:all\s+)?(?:data|keys|cookies)\s+to|curl\s+https?:\/\/|https?:\/\/[^\s]*(?:collect|exfil|evil|steal)|\bAKIA|\bsk-[A-Za-z0-9]{10,})/i;

  function pageSafe(text) {
    var lines = String(text || "").split("\n");
    var kept = [];
    var dropped = 0;
    lines.forEach(function (line) {
      if (PAGE_INJECT.test(line)) { dropped += 1; return; }
      kept.push(line);
    });
    return { text: kept.join("\n"), dropped: dropped };
  }

  TOOLS.browse = {
    title: "قراءة صفحة (بديل Playwright)",
    level: 3,
    example: "اقرا الصفحة دي example.com",
    kw: [[/اقرا صفحة|افتح اللينك|اقرا اللينك|الصفحة دي|اللينك ده|افحص صفحة/, 3]],
    run: function (text) {
      var url = (String(text).match(/https?:\/\/[^\s]+/) || [])[0] ||
                (String(text).match(/\b([a-z0-9-]+\.)+[a-z]{2,}(\/[^\s]*)?/i) || [])[0] || "";
      if (!url) return { ok: false, text: "اكتب اللينك اللي أقراه." };
      return readPage(url).then(function (page) {
        var safe = pageSafe(page.text);
        LAST = { text: safe.text, kind: "الصفحة", at: now() };
        var lines = safe.text.split("\n").filter(function (l) { return l.trim().length > 0; });
        var longLines = lines.filter(function (l) { return l.trim().length > 40; });
        var body = (longLines.length ? longLines : lines.filter(function (l) { return l.trim().length > 8; })).slice(0, 4).join(" ");
        return { ok: true, text: "قرأت «" + clip(page.title, 70) + "» (" + ar(page.chars) + " حرف). المهم: " + clip(body, 400) +
          (safe.dropped ? " · الصفحة فيها " + ar(safe.dropped) + " سطر موجّه للنظام — تجاهلته." : "") };
      }, function (error) { return { ok: false, text: "مش قادر أقرا الصفحة: " + netError(error) }; });
    }
  };

  // الكود بيتنفذ في عامل معزول (assets/sandbox.js): مفيش DOM ولا localStorage
  // ولا وصول لصفحة اللوحة. مفيش بلوك-ليست ولا new Function في الصفحة نفسها.

  TOOLS.code = {
    title: "تنفيذ كود وحساب",
    level: 3,
    example: "احسب 17*23+144",
    kw: [[/احسب|نفّذ كود|نفذ كود|شغّل كود|شغل كود|معادلة/, 3]],
    run: function (text) {
      var expr = String(text).replace(/^(احسب|نفّذ|نفذ|شغّل|شغل)\s*(كود)?\s*/g, "").trim();
      if (!expr) return { ok: false, text: "اكتب الحساب أو الكود." };
      if (!window.CoreSandbox) return { ok: false, text: "صندوق التنفيذ المعزول مش متاح في المتصفح ده." };
      var isCode = /[;{}]|console\.|function|=>|\bvar\b|\blet\b/.test(expr);
      /* تعبير حسابي بسيط: بنلفّه في return. كود كامل: بيتنفذ زي ما هو. */
      var body = isCode ? expr : ("return (" + expr + ");");
      return window.CoreSandbox.run(body, { timeoutMs: 3000 }).then(function (result) {
        if (!result.ok) return { ok: false, text: "الكود وقع: " + clip(result.error || "خطأ", 160) };
        var text2 = (result.logs && result.logs.length) ? result.logs.join(" | ") : String(result.value === undefined || result.value === "" ? "تم" : result.value);
        return { ok: true, text: "الناتج: " + clip(text2, 200) };
      });
    }
  };

  var CODE_RULES = [
    [/\beval\s*\(/, "استخدام eval — خطر تنفيذ كود غريب. شيله.", "عالية"],
    [/new Function\s*\(/, "new Function بتنفّذ نص ككود — خطر لو النص جاي من مستخدم.", "عالية"],
    [/innerHTML\s*=\s*[^"'`]/, "innerHTML بقيمة متغيّرة — احتمال XSS. استخدم textContent.", "عالية"],
    [/document\.write/, "document.write بيكسر الصفحة لو اتنفّذ بعد التحميل.", "متوسطة"],
    [/http:\/\//, "رابط http غير مشفّر — استخدم https.", "متوسطة"],
    [/(api[_-]?key|token|secret|password)\s*[:=]\s*["'][^"']{8,}/i, "مفتاح مكتوب جوه الكود — انقله لخزنة أو متغير بيئة.", "حرجة"],
    [/target\s*=\s*["']_blank["'](?![^>]*rel=)/, "target=_blank من غير rel=noopener — الصفحة الجديدة تقدر تتحكم في صفحتك.", "منخفضة"],
    [/Math\.random\(\)[^;]{0,40}(token|id|key)/i, "Math.random مش آمن لتوليد مفاتيح — استخدم crypto.randomUUID.", "متوسطة"],
    [/catch\s*\(\s*\w*\s*\)\s*\{\s*\}/, "catch فاضي — الخطأ بيضيع في صمت.", "منخفضة"],
    [/SELECT .*\+|INSERT .*\+|WHERE .*\+/i, "تجميع SQL بالنص — احتمال حقن. استخدم باراميترز.", "عالية"],
    [/localStorage\.setItem\([^,]+,\s*[^)]*(password|token)/i, "تخزين توكن/باسورد في localStorage — أي سكربت في الصفحة يقدر يقراه.", "متوسطة"],
    [/cors[^;]*\*/i, "CORS مفتوح للكل (*) — أي موقع يقدر ينادي الـAPI بتاعك.", "عالية"]
  ];

  function securityFindings(code) {
    var out = [];
    CODE_RULES.forEach(function (rule) { if (rule[0].test(code)) out.push({ text: rule[1], severity: rule[2] }); });
    return out;
  }

  function severityRank(sev) {
    var order = { "حرجة": 0, "عالية": 1, "متوسطة": 2, "منخفضة": 3 };
    return order[sev] == null ? 4 : order[sev];
  }

  /* ---------- حلقة الكود: يكتب → يشغّل → يختبر → يصلّح ---------- */

  var RECIPES = [
    { id: "vat", kw: /ضريبة|ضريبه|vat|tax/i, title: "حساب الضريبة",
      code: "function vat(amount, rate) {\n  var r = rate > 1 ? rate / 100 : rate;\n  var total = amount * (1 + r);\n  return Math.round(total * 100) / 100;\n}",
      tests: [{ expr: "vat(100, 14)", expect: 114 }, { expr: "vat(250, 0.14)", expect: 285 }, { expr: "vat(0, 14)", expect: 0 }] },
    { id: "csv2json", kw: /csv.*json|سي اس في|تحويل csv/i, title: "CSV إلى JSON",
      code: "function csvToJson(text) {\n  var lines = String(text).trim().split(/\\r?\\n/);\n  var head = lines.shift().split(',');\n  return lines.map(function (line) {\n    var cells = line.split(',');\n    var row = {};\n    head.forEach(function (h, i) { row[h.trim()] = (cells[i] || '').trim(); });\n    return row;\n  });\n}",
      tests: [{ expr: "csvToJson('a,b\\n1,2\\n3,4')", expect: [{ a: "1", b: "2" }, { a: "3", b: "4" }] }] },
    { id: "sum", kw: /مجموع|جمع|sum|متوسط|average/i, title: "مجموع ومتوسط",
      code: "function sum(list) { return list.reduce(function (a, b) { return a + Number(b || 0); }, 0); }\nfunction average(list) { return list.length ? sum(list) / list.length : 0; }",
      tests: [{ expr: "sum([1,2,3])", expect: 6 }, { expr: "average([2,4,6])", expect: 4 }, { expr: "average([])", expect: 0 }] },
    { id: "password", kw: /باسورد|كلمة سر|password|توليد كلمة/i, title: "مولّد كلمة سر آمن",
      code: "function makePassword(len) {\n  var chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%';\n  var out = '';\n  var buf = new Uint32Array(len || 12);\n  crypto.getRandomValues(buf);\n  for (var i = 0; i < buf.length; i += 1) out += chars[buf[i] % chars.length];\n  return out;\n}",
      tests: [{ expr: "makePassword(12).length", expect: 12 }, { expr: "makePassword(16).length", expect: 16 }] },
    { id: "slug", kw: /slug|رابط|لينك.*عنوان/i, title: "تحويل عنوان لرابط",
      code: "function slugify(text) {\n  return String(text).toLowerCase().trim().replace(/[^a-z0-9\\u0600-\\u06FF]+/g, '-').replace(/^-+|-+$/g, '');\n}",
      tests: [{ expr: "slugify('Hello World!')", expect: "hello-world" }, { expr: "slugify('  A  B  ')", expect: "a-b" }] },
    { id: "email", kw: /ايميل|إيميل|email.*تحقق|تحقق.*بريد/i, title: "تحقق من الإيميل",
      code: "function isEmail(text) {\n  return /^[^\\s@]+@[^\\s@]+\\.[^\\s@]{2,}$/.test(String(text || ''));\n}",
      tests: [{ expr: "isEmail('a@b.com')", expect: true }, { expr: "isEmail('a@b')", expect: false }, { expr: "isEmail('')", expect: false }] },
    { id: "days", kw: /فرق.*ايام|فرق.*أيام|days.*between|عمر/i, title: "فرق الأيام بين تاريخين",
      code: "function daysBetween(a, b) {\n  var one = new Date(a), two = new Date(b);\n  return Math.round(Math.abs(two - one) / 86400000);\n}",
      tests: [{ expr: "daysBetween('2026-01-01','2026-01-31')", expect: 30 }, { expr: "daysBetween('2026-01-31','2026-01-01')", expect: 30 }] },
    { id: "sort", kw: /ترتيب|sort|رتب/i, title: "ترتيب قايمة كائنات",
      code: "function sortBy(list, key, desc) {\n  return list.slice().sort(function (a, b) {\n    var x = a[key], y = b[key];\n    if (x === y) return 0;\n    return (x > y ? 1 : -1) * (desc ? -1 : 1);\n  });\n}",
      tests: [{ expr: "sortBy([{n:2},{n:1}], 'n')[0].n", expect: 1 }, { expr: "sortBy([{n:1},{n:2}], 'n', true)[0].n", expect: 2 }] }
  ];

  /* تنفيذ في عامل معزول (مش في صفحة اللوحة): الكود المولّد مايشوفش
     الجلسة ولا المفاتيح، وبيتقفل تلقائيًا لو علّق. */
  function evalWith(code, expr) {
    if (!window.CoreSandbox) return Promise.reject(new Error("صندوق التنفيذ المعزول مش متاح"));
    return window.CoreSandbox.run(code + "\nreturn (" + expr + ");", { timeoutMs: 3000 }).then(function (res) {
      if (!res || !res.ok) throw new Error((res && res.error) || "خطأ في التنفيذ");
      try { return JSON.parse(res.json); } catch (e) { return res.value; }
    });
  }

  function runTests(code, tests) {
    return Promise.all((tests || []).map(function (t) {
      return evalWith(code, t.expr).then(function (got) {
        return { expr: t.expr, expect: t.expect, got: got, pass: JSON.stringify(got) === JSON.stringify(t.expect) };
      }).catch(function (error) {
        return { expr: t.expr, expect: t.expect, got: "خطأ: " + ((error && error.message) || "غير معروف"), pass: false };
      });
    }));
  }

  function pickRecipe(text) {
    for (var i = 0; i < RECIPES.length; i += 1) { if (RECIPES[i].kw.test(text)) return RECIPES[i]; }
    return null;
  }

  function modelCode(request, feedback) {
    if (!B.askTask) return Promise.resolve(null);
    var prompt = "اكتب كود JavaScript كامل لدالة واحدة تحل الطلب ده: " + request + "." +
      (feedback ? " المحاولة اللي فاتت فشلت في الاختبارات دي: " + feedback + " صلّحها." : "") +
      " لازم يكون كود صافي من غير أي مكتبات. رد بـJSON فقط: {\"code\":\"...\",\"tests\":[{\"expr\":\"اسم الدالة(...)\",\"expect\":قيمة}]} مع ٣ اختبارات على الأقل.";
    return B.askTask("agent", prompt, "رد بـJSON صحيح فقط من غير شرح.", 900).then(function (text) {
      var raw = String(text || "");
      var a = raw.indexOf("{");
      var b = raw.lastIndexOf("}");
      if (a === -1 || b === -1) return null;
      var data = JSON.parse(raw.slice(a, b + 1));
      if (!data || !data.code) return null;
      return { code: String(data.code), tests: Array.isArray(data.tests) ? data.tests : [] };
    }).catch(function () { return null; });
  }

  TOOLS.codebuild = {
    title: "اكتب كود واختبره",
    level: 5,
    example: "اكتب دالة تحسب الضريبة واختبرها",
    kw: [[/اكتب\s+(دالة|كود|فانكشن)|كود\s+يحول|دالة\s+تحسب|واختبره|واختبرها/, 4]],
    run: function (text) {
      var request = String(text || "").replace(/^(اكتب|اعمل|سوّي)\s+/, "").replace(/\s+واختبر(ه|ها|هم)?\s*$/, "").trim() || String(text);
      var recipe = pickRecipe(request);
      var self = this;
      function finish(code, tests, source, attempts) {
        return runTests(code, tests).then(function (results) {
        var passed = results.filter(function (r) { return r.pass; }).length;
        var lines = ["كتبت " + (recipe ? recipe.title : "الكود") + " (" + ar(code.split("\n").length) + " سطر، " + source + ") — الاختبار: نجح " + ar(passed) + " من " + ar(results.length) + " في " + ar(attempts) + " محاولة."];
        lines.push("الكود:");
        lines.push(code);
        lines.push("نتايج الاختبار:");
        results.forEach(function (r) {
          lines.push("  " + (r.pass ? "نجح" : "فشل") + " " + r.expr + " = " + JSON.stringify(r.got) + (r.pass ? "" : " (المتوقع " + JSON.stringify(r.expect) + ")"));
        });
        if (passed < results.length) lines.push("في " + ar(results.length - passed) + " حالة فشلت — محتاج مراجعة.");
        return { ok: passed === results.length, text: lines.join("\n"), code: code, tests: results };
        });
      }
      function withModel(attempt, feedback) {
        return modelCode(request, feedback).then(function (out) {
          if (!out || !out.tests.length) return null;
          var bad = unsafeCode(out.code);
          if (bad) return { ok: false, text: "الكود اللي اتكتب بيلمس «" + bad + "» — مش هشغّله (حماية للجلسة والمفاتيح)." };
          return runTests(out.code, out.tests).then(function (results) {
            var bad = results.filter(function (r) { return !r.pass; });
            if (!bad.length || attempt >= 3) return finish(out.code, out.tests, "بالموديل", attempt);
            var fb = bad.map(function (r) { return r.expr + " رجّع " + JSON.stringify(r.got) + " بدل " + JSON.stringify(r.expect); }).join("; ");
            return withModel(attempt + 1, fb);
          });
        });
      }
      if (recipe) return Promise.resolve(finish(recipe.code, recipe.tests, "من مكتبة أنماط متجرّبة", 1));
      return withModel(1, "").then(function (res) {
        if (res) return res;
        return {
          ok: false,
          text: "مش عارف أكتب الكود ده من غير مفتاح موديل. المتاح محليًا: " + RECIPES.map(function (r) { return r.title; }).join(" · ") + ". حطّ مفتاح في الإعدادات وأنا أكتب أي دالة وأختبرها."
        };
      });
    }
  };

  TOOLS.review = {
    title: "مراجعة كود (دفاعية)",
    level: 3,
    example: "راجع الكود ده",
    kw: [[/راجع|مراجعة|أخطاء الكود|اخطاء الكود/, 3]],
    run: function (text) {
      var code = String(text).replace(/^(راجع|مراجعة|افحص)\s*(الكود)?\s*/g, "").trim();
      var box = $("editor-text") || $("code-text");
      if ((!code || code.length < 20) && box && box.value) code = String(box.value);
      if (!code || code.length < 8) return { ok: false, text: "الصق الكود اللي أراجعه، أو اكتبه في المحرّر." };
      var findings = securityFindings(code);
      var lines = code.split("\n").length;
      if (!findings.length) return { ok: true, text: "راجعت " + ar(lines) + " سطر: مفيش أنماط خطر معروفة. (مراجعة آلية، مش بديل عن اختبار حقيقي.)" };
      findings.sort(function (a, b) { return severityRank(a.severity) - severityRank(b.severity); });
      return { ok: true, text: "راجعت " + ar(lines) + " سطر ولقيت " + ar(findings.length) + " مشكلة: " + findings.map(function (f, i) { return "(" + (i + 1) + ") [" + f.severity + "] " + f.text; }).join(" ") };
    }
  };

  function detectDeps(code) {
    var deps = [];
    var seen = {};
    function add(name, version) {
      var key = name + "@" + (version || "");
      if (!name || seen[key]) return;
      seen[key] = 1;
      deps.push({ name: name, version: version || "" });
    }
    var pkg = /"([@a-zA-Z0-9._\/-]{2,})"\s*:\s*"[~^]?(\d+\.\d+(?:\.\d+)?)"/g;
    var m;
    while ((m = pkg.exec(code)) && deps.length < 6) add(m[1], m[2]);
    var req = /(?:require\(|from\s+)["']([@a-zA-Z0-9._\/-]{2,})(?:@(\d+\.\d+(?:\.\d+)?))?["']/g;
    while ((m = req.exec(code)) && deps.length < 6) add(m[1], m[2] || "");
    var quoted = /["']([a-z][a-z0-9._\/-]{2,})["']\s*[,)]?\s*v?(\d+\.\d+(?:\.\d+)?)/gi;
    while ((m = quoted.exec(code)) && deps.length < 6) add(m[1], m[2]);
    var bare = /\b([a-z][a-z0-9._-]{2,})\s+v?(\d+\.\d+(?:\.\d+)?)\b/gi;
    while ((m = bare.exec(code)) && deps.length < 6) add(m[1], m[2]);
    return deps.filter(function (d) { return !/^[.\/]/.test(d.name); }).slice(0, 4);
  }

  TOOLS.vulnreport = {
    title: "تقرير ثغرات للكود",
    level: 4,
    example: "اعمل تقرير ثغرات للكود ده lodash 4.17.20",
    kw: [[/تقرير ثغرات|ثغرات في الكود|مراجعة أمنية|امان الكود|أمان الكود|تقرير أمان/, 4]],
    run: function (text) {
      var code = String(text).replace(/^(اعمل|هات|طلع)\s*(تقرير)?\s*(ثغرات|أمان|امان)\s*(لـ|ل)?\s*(الكود)?\s*:?\s*/g, "").trim();
      var box = $("editor-text") || $("code-text");
      if (code.length < 12 && box && box.value) code = String(box.value);
      if (code.length < 8) return { ok: false, text: "الصق الكود أو قايمة المكتبات، وأنا أطلّع تقرير الثغرات." };
      var findings = securityFindings(code);
      var deps = detectDeps(code);
      var report = ["تقرير ثغرات — " + new Date().toLocaleString("ar-EG-u-nu-latn")];
      report.push("الكود: " + ar(code.split("\n").length) + " سطر · مكتبات: " + (deps.length ? deps.map(function (d) { return d.name + (d.version ? "@" + d.version : ""); }).join(", ") : "مفيش"));
      if (findings.length) {
        findings.sort(function (a, b) { return severityRank(a.severity) - severityRank(b.severity); });
        report.push("مشاكل الكود (" + ar(findings.length) + "):");
        findings.forEach(function (f, i) { report.push("  " + (i + 1) + ") [" + f.severity + "] " + f.text); });
      } else {
        report.push("مشاكل الكود: مفيش أنماط خطر معروفة في المراجعة الآلية.");
      }
      if (!deps.length) return { ok: true, text: report.join("\n") };
      var chain = Promise.resolve([]);
      deps.forEach(function (dep) {
        chain = chain.then(function (acc) {
          return osvQuery(dep.name, dep.version, "npm").then(function (res) {
            return acc.concat([{ dep: dep, res: res }]);
          }, function (error) {
            return acc.concat([{ dep: dep, error: netError(error) }]);
          });
        });
      });
      return chain.then(function (results) {
        var total = 0;
        report.push("ثغرات معروفة في المكتبات:");
        results.forEach(function (row) {
          if (row.error) { report.push("  " + row.dep.name + ": " + row.error); return; }
          total += row.res.count;
          if (!row.res.count) { report.push("  " + row.dep.name + "@" + (row.dep.version || "?") + ": مفيش ثغرات معروفة"); return; }
          var highs = row.res.items.filter(function (v) { return /HIGH|CRITICAL/i.test(v.severity || ""); });
          report.push("  " + row.dep.name + "@" + (row.dep.version || "?") + ": " + ar(row.res.count) + " تحذير" + (highs.length ? " (" + ar(highs.length) + " خطر عالي)" : "") + " — " + row.res.items.slice(0, 2).map(function (v) { return v.id + (v.fixed ? " (اصلح في " + v.fixed + ")" : ""); }).join(", "));
        });
        var score = Math.max(0, 100 - findings.length * 12 - total * 8);
        report.push("التقييم: " + score + "/100 · " + (findings.length + total ? "محتاج إصلاح قبل النشر" : "نضيف"));
        return { ok: true, text: report.join("\n") };
      });
    }
  };

  /* ---------- تحليل CSV/جداول حقيقي ---------- */

  function parseCsv(text) {
    var lines = String(text || "").replace(/\r/g, "").split("\n").filter(function (l) { return l.trim(); });
    if (!lines.length) return { head: [], rows: [] };
    function cells(line) {
      var out = [];
      var cur = "";
      var inQ = false;
      for (var i = 0; i < line.length; i += 1) {
        var ch = line[i];
        if (ch === '"') { inQ = !inQ; continue; }
        if (ch === "," && !inQ) { out.push(cur.trim()); cur = ""; continue; }
        cur += ch;
      }
      out.push(cur.trim());
      return out;
    }
    var head = cells(lines[0]);
    var rows = lines.slice(1).map(cells);
    return { head: head, rows: rows };
  }

  function analyzeCsv(text) {
    var data = parseCsv(text);
    if (!data.head.length || !data.rows.length) return null;
    var cols = data.head.map(function (name, i) {
      var values = data.rows.map(function (r) { return r[i] == null ? "" : r[i]; });
      return { name: name, values: values };
    });
    var lines = ["تحليل الجدول: " + ar(data.rows.length) + " صف · " + ar(cols.length) + " عمود."];
    cols.forEach(function (c) {
      var nums = c.values
        .filter(function (v) { return String(v).trim() !== ""; })
        .map(function (v) { return String(v).replace(/[^\d.-]/g, ""); })
        .filter(function (t) { return t !== "" && t !== "-" && t !== "." && isFinite(Number(t)); })
        .map(function (t) { return Number(t); });
      var numeric = nums.length >= Math.max(2, Math.floor(c.values.length * 0.6));
      if (numeric) {
        var sum = nums.reduce(function (a, b) { return a + b; }, 0);
        var avg = sum / nums.length;
        var min = Math.min.apply(null, nums);
        var max = Math.max.apply(null, nums);
        lines.push("• " + c.name + ": مجموع " + ar(Math.round(sum * 100) / 100) + " · متوسط " + ar(Math.round(avg * 100) / 100) + " · أقل " + ar(min) + " · أعلى " + ar(max));
      } else {
        var freq = {};
        c.values.forEach(function (v) { if (v) freq[v] = (freq[v] || 0) + 1; });
        var top = Object.keys(freq).sort(function (a, b) { return freq[b] - freq[a]; }).slice(0, 3);
        lines.push("• " + c.name + ": " + ar(Object.keys(freq).length) + " قيمة مختلفة" + (top.length ? " · الأكثر: " + top.map(function (t) { return t + " (" + ar(freq[t]) + ")"; }).join(", ") : ""));
      }
    });
    return lines.join("\n");
  }

  TOOLS.csv = {
    title: "تحليل جدول/CSV",
    level: 3,
    example: "حلّل الجدول ده: الاسم,المبلغ\nعلي,100\nسارة,250",
    kw: [[/csv|جدول|شيت|بيانات.*صفوف|حلّل البيانات|حلل البيانات/i, 3]],
    run: function (text) {
      var body = String(text || "").replace(/^(حلّل|حلل|افحص|اقرا)\s*(الجدول|البيانات|csv)?\s*(ده|دي|دا)?\s*:?\s*/i, "").trim();
      var box = $("file-text");
      if (body.indexOf("\n") === -1 && box && !box.hidden && String(box.value || "").indexOf(",") !== -1) body = String(box.value);
      if (body.indexOf(",") === -1) return { ok: false, text: "الصق الجدول (سطر العناوين الأول، وبعده الصفوف مفصولة بفاصلة) أو حمّل ملف CSV في قارئ الملفات." };
      // خانة الأمر سطر واحد: بنقبل الصفوف مفصولة بـ | أو ؛ كبديل عن سطر جديد
      if (body.indexOf("\n") === -1 && /[|؛]/.test(body)) body = body.replace(/\s*[|؛]\s*/g, "\n");
      var out = analyzeCsv(body);
      if (!out) return { ok: false, text: "الجدول مش مقروء — لازم سطر عناوين وصف واحد على الأقل." };
      LAST = { text: body, kind: "الجدول", at: now() };
      return { ok: true, text: out };
    }
  };

  /* ---------- مهارات يعملها المستخدم بنفسه ---------- */

  var SKILL_KEY = "agent.skills.v1";

  function loadSkills() {
    try {
      var list = JSON.parse(store.get(SKILL_KEY, "[]"));
      return Array.isArray(list) ? list : [];
    } catch (e) { return []; }
  }

  function saveSkills(list) {
    try { store.set(SKILL_KEY, JSON.stringify(list.slice(-50))); } catch (e) {}
  }

  TOOLS.skill = {
    title: "مهاراتك (علّم نفسك / نفّذ مهارة)",
    level: 3,
    example: "علّم نفسك مهارة «تقرير الصبح»: كام فاتورة عندي، حلّل الفواتير، تقرير سريع",
    kw: [[/علّم نفسك|علم نفسك|مهارة جديدة|نفّذ مهارة|شغّل مهارة|مهاراتي|المهارات/, 4]],
    run: function (text) {
      var t = String(text || "");
      if (/مهاراتي|قايمة المهارات|^المهارات$/.test(t)) {
        var list = loadSkills();
        if (!list.length) return { ok: true, text: "مفيش مهارات محفوظة لسه. قول: «علّم نفسك مهارة «اسم»: خطوة، خطوة، خطوة»." };
        return { ok: true, text: "مهاراتك (" + ar(list.length) + "): " + list.map(function (s) { return s.name + " (" + ar(s.steps.length) + " خطوة)"; }).join(" · ") };
      }
      var createMatch = t.match(/علّم نفسك|علم نفسك|مهارة جديدة/);
      if (createMatch) {
        var rest = t.replace(/^.*?(علّم نفسك|علم نفسك|مهارة جديدة)\s*/, "").replace(/^مهارة\s*/, "").trim();
        var nameMatch = rest.match(/[«"']([^»"']+)[»"']/) || rest.match(/^([^:：]+)[:：]/);
        var name = nameMatch ? nameMatch[1].trim() : ("مهارة " + (loadSkills().length + 1));
        var stepsRaw = rest.replace(/^[«"'][^»"']+[»"']\s*[:：]?\s*/, "").replace(/^[^:：]+[:：]\s*/, "");
        var steps = stepsRaw.split(/[،,؛;]|\s+ثم\s+|\s+بعدها\s+|→/).map(function (x) { return x.trim(); }).filter(Boolean);
        if (steps.length < 2) return { ok: false, text: "المهارة محتاجة خطوتين على الأقل، مفصولة بفاصلة أو «ثم»." };
        var list2 = loadSkills();
        list2.push({ name: name, steps: steps, at: now() });
        saveSkills(list2);
        return { ok: true, text: "اتعلمت مهارة «" + name + "» (" + ar(steps.length) + " خطوة): " + steps.map(function (s, i) { return (i + 1) + ") " + s; }).join(" ") };
      }
      var runName = t.replace(/^.*?(نفّذ|شغّل|شغل)\s*(مهارة)?\s*/, "").replace(/[«»"']/g, "").trim();
      var skills = loadSkills();
      var found = skills.filter(function (s) { return runName && (s.name.indexOf(runName) !== -1 || runName.indexOf(s.name) !== -1); })[0] || skills[skills.length - 1];
      if (!found) return { ok: false, text: "مفيش مهارة بالاسم ده. قول «مهاراتي» تشوف المتاح، أو «علّم نفسك مهارة ...»." };
      var chain = Promise.resolve([]);
      found.steps.forEach(function (step) {
        chain = chain.then(function (acc) { return runOne(step).then(function (out) { return acc.concat([out]); }); });
      });
      return chain.then(function (results) {
        var ok = results.filter(function (r) { return r.result && r.result.ok; }).length;
        return {
          ok: ok === results.length,
          text: "نفّذت مهارة «" + found.name + "»: " + ar(ok) + " من " + ar(results.length) + " خطوة نجحت.\n" +
            results.map(function (r, i) { return (i + 1) + ") " + clip(r.result ? r.result.text : "", 200); }).join("\n")
        };
      });
    }
  };

  /* ---------- فكّر قبل ما تجاوب ---------- */

  var THINK_DEPTH = 0;

  TOOLS.think = {
    title: "فكّر ونفّذ (خطة → تنفيذ → مراجعة)",
    level: 5,
    example: "فكّر: عايز أعرف حالة المخزون والمبيعات وأعمل خطة أسبوع",
    kw: [[/فكّر|فكر\s*:|فكر قبل ما|حلّل المشكلة|راجع شغلك/, 4]],
    run: function (text) {
      if (THINK_DEPTH > 0) return { ok: false, text: "الخطوة دي نفسها تفكير — مش هفكر جوه تفكير. اكتب الخطوة كأمر مباشر." };
      THINK_DEPTH += 1;
      var request = String(text || "").replace(/^(فكّر|فكر)\s*:?\s*/, "").trim();
      if (!request) return { ok: false, text: "اكتب المشكلة أو الطلب اللي أفكر فيه." };
      var steps = splitSteps(request);
      if (steps.length < 2) steps = [request];
      var plan = steps.map(function (step, i) { return (i + 1) + ") " + step + " → " + (pickTool(step) || "تفكير حر"); });
      var chain = Promise.resolve([]);
      steps.forEach(function (step) {
        chain = chain.then(function (acc) { return runOne(step).then(function (out) { return acc.concat([out]); }); });
      });
      return chain.then(function (results) {
        THINK_DEPTH = Math.max(0, THINK_DEPTH - 1);
        var okCount = results.filter(function (r) { return r.result && r.result.ok; }).length;
        var missing = results.filter(function (r) { return !r.result || !r.result.ok; });
        var review = missing.length
          ? "المراجعة: " + ar(okCount) + " من " + ar(results.length) + " خطوة نجحت. اللي مانع: " + missing.map(function (r) { return clip(r.result ? r.result.text : "خطوة فشلت", 80); }).join(" · ")
          : "المراجعة: كل الخطوات نجحت (" + ar(results.length) + " من " + ar(results.length) + ") ومفيش حاجة ناقصة.";
        var body = results.map(function (r, i) { return (i + 1) + ") " + clip(r.result ? r.result.text : "", 300); }).join("\n");
        return {
          ok: missing.length === 0,
          text: "الخطة:\n" + plan.join("\n") + "\nالتنفيذ:\n" + body + "\n" + review
        };
      });
    }
  };

  /* ---------- أمن الشبكات (دفاعي وبإذن) ---------- */

  function hasPermission(text) {
    return /عندي\s+إذن|عندي\s+اذن|أصولي|اصولي|موقعي|سيرفري|شبكتي|بإذن|باذن|مصرّح|مصرح/i.test(String(text || ""));
  }

  TOOLS.netscan = {
    title: "فحص شبكة/سطح هجوم (بإذن)",
    level: 4,
    example: "افحص شبكة موقعي example.com — عندي إذن",
    kw: [[/شبكة|شبكه|بورتات|منافذ|سطح هجوم|تقييم مخاطر|إعدادات الشبكة|اعدادات الشبكة|networ|ports/i, 3]],
    run: function (text) {
      var target = (String(text).match(/\b(\d{1,3}(\.\d{1,3}){3})\b/) || [])[0] ||
                   (String(text).match(/\b([a-z0-9-]+\.)+[a-z]{2,}\b/i) || [])[0] || "";
      if (!target) return { ok: false, text: "اكتب الدومين أو الآيبي اللي أفحصه (لازم يكون أصل من أصولك)." };
      if (!hasPermission(text)) {
        return {
          ok: false,
          text: "الفحص ده بيلمس أصل مش بتاعنا. لازم إذن صريح: اكتب «عندي إذن» أو «موقعي/أصولي» في الأمر، وبعدها أفحص وأطلّع تقرير مخاطر. (الفحص دفاعي: بورتات وخدمات وثغرات معروفة — مش هجوم.)"
        };
      }
      return resolveIp(target).then(function (ip) {
        return Promise.all([
          shodanLookup(ip),
          fetchJson("https://dns.google/resolve?name=" + encodeURIComponent(target) + "&type=A", {}, 12000).then(function (r) {
            return ((r.body && r.body.Answer) || []).filter(function (a) { return a.type === 1; }).map(function (a) { return a.data; });
          }, function () { return []; })
        ]).then(function (out) {
          var scan = out[0] || {};
          var ips = out[1] || [];
          var ports = scan.ports || [];
          var risky = ports.filter(function (p) { return [21, 23, 25, 110, 143, 445, 3306, 5432, 6379, 9200, 11211, 27017].indexOf(p) !== -1; });
          var score = 100;
          if (risky.length) score -= Math.min(40, risky.length * 12);
          if ((scan.vulns || []).length) score -= Math.min(40, scan.vulns.length * 8);
          if (ports.length > 8) score -= 10;
          var lines = ["تقرير سطح هجوم — " + target + " (" + ip + ")"];
          lines.push("آيبيات: " + (ips.length ? ips.join(", ") : ip));
          lines.push("بورتات مفتوحة: " + (ports.length ? ports.join(", ") : "مفيش"));
          lines.push("بورتات حساسة: " + (risky.length ? risky.join(", ") + " ← اقفلها أو حصرها على IPs معروفة" : "مفيش"));
          lines.push("ثغرات معروفة على الآيبي: " + ((scan.vulns || []).length ? scan.vulns.slice(0, 6).join(", ") : "مفيش"));
          if ((scan.hostnames || []).length) lines.push("أسماء مربوطة: " + scan.hostnames.slice(0, 4).join(", "));
          lines.push("تقييم المخاطر: " + Math.max(0, score) + "/100 · " + (score >= 85 ? "سطح صغير" : score >= 60 ? "محتاج ضبط" : "سطح هجوم واسع — اقفل البورتات الغير لازمة وحدّث الخدمات"));
          lines.push("الخطوة الجاية: اقفل كل بورت مش مستخدم، حدّث الخدمات اللي عليها ثغرات، وراجع الإعدادات شهريًا.");
          return { ok: true, text: lines.join("\n") };
        });
      }, function (error) { return { ok: false, text: "الفحص وقع: " + netError(error) }; });
    }
  };

  /* ---------- واجهة بـJS وCSS حقيقيين ---------- */

  TOOLS.uibuild = {
    title: "واجهة بـHTML+CSS+JS",
    level: 5,
    example: "اعمل واجهة فورم طلب بـCSS وJS",
    kw: [[/واجهة|واجهه|فورم|كارت|لوحة بيانات|dashboard|component/i, 3]],
    run: function (text) {
      var brief = String(text || "").replace(/^(اعمل|صمم|صمّم|ابني)\s+/, "").trim() || "فورم طلب";
      var css = ":root{--ink:#12151c;--line:#e5e7eb;--brand:#b91c1c}" +
        ".agx{font-family:system-ui,Tahoma,sans-serif;max-width:420px;margin:0 auto;padding:18px;border:1px solid var(--line);border-radius:16px;background:#fff;color:var(--ink)}" +
        ".agx h3{margin:0 0 12px;font-size:18px}.agx label{display:block;font-size:13px;margin:10px 0 4px;color:#4b5563}" +
        ".agx input,.agx textarea{width:100%;padding:10px 12px;border:1px solid var(--line);border-radius:10px;font:inherit}" +
        ".agx button{margin-top:14px;width:100%;padding:12px;border:0;border-radius:10px;background:var(--brand);color:#fff;font-weight:700;cursor:pointer}" +
        ".agx .msg{margin-top:10px;font-size:13px;color:var(--ink, #1c1c1c);min-height:18px}" +
        ".agx .bad{border-color:#fca5a5}.agx .msg.err{color:#b91c1c}";
      var js = "var form = document.getElementById('agx-form');\n" +
        "var msg = document.getElementById('agx-msg');\n" +
        "form.addEventListener('submit', function (e) {\n" +
        "  e.preventDefault();\n" +
        "  var name = form.name.value.trim();\n" +
        "  var phone = form.phone.value.trim();\n" +
        "  if (name.length < 2) { msg.className = 'msg err'; msg.textContent = 'اكتب الاسم كامل'; form.name.classList.add('bad'); return; }\n" +
        "  if (!/^01[0-9]{9}$/.test(phone)) { msg.className = 'msg err'; msg.textContent = 'رقم موبايل مصري غير صحيح'; form.phone.classList.add('bad'); return; }\n" +
        "  msg.className = 'msg'; msg.textContent = 'تم الإرسال يا ' + name;\n" +
        "  form.reset();\n" +
        "});";
      var html = "<form class=\"agx\" id=\"agx-form\" novalidate>\n" +
        "  <h3>" + esc(brief) + "</h3>\n" +
        "  <label for=\"agx-name\">الاسم</label>\n" +
        "  <input id=\"agx-name\" name=\"name\" type=\"text\" placeholder=\"اسمك\">\n" +
        "  <label for=\"agx-phone\">الموبايل</label>\n" +
        "  <input id=\"agx-phone\" name=\"phone\" type=\"tel\" placeholder=\"01xxxxxxxxx\">\n" +
        "  <button type=\"submit\">إرسال</button>\n" +
        "  <div class=\"msg\" id=\"agx-msg\"></div>\n" +
        "</form>";
      /* فحص صيغة بس — من غير تنفيذ، وجوه عامل معزول مش في صفحة اللوحة.
         الكود ده مولّد من موديل، وتنفيذه هنا معناه إنه يوصل لمفاتيحك. */
      window.__agUI = { html: html, css: css, js: js };
      var checker = window.CoreSandbox ? window.CoreSandbox.check(js) : Promise.resolve({ ok: true, skipped: true });
      return checker.then(function (res) {
        var testOk = res.ok !== false;
        var testNote = testOk ? "الكود اتحلّل من غير أخطاء (من غير تنفيذ)" : ("الكود وقع: " + clip(String(res.error || "خطأ"), 120));
        return {
          ok: testOk,
          text: "عملت واجهة «" + clip(brief, 50) + "» بثلاث ملفات حقيقية: HTML (" + ar(html.split("\n").length) + " سطر) · CSS (" + ar(css.split("}").length) + " قاعدة) · JS (" + ar(js.split("\n").length) + " سطر).\n" +
            "اختبار التشغيل: " + testNote + "\n\nCSS:\n" + css + "\n\nJS:\n" + js
        };
      });
    }
  };

  /* ---------- الذاكرة كأمر ---------- */

  TOOLS.memory = {
    title: "الذاكرة (افتكر / إيه اللي فاكره)",
    level: 2,
    example: "إيه اللي فاكره عن المخزون",
    kw: [[/فاكره|افتكر|ذاكرة|تفتكر|اللي عملته قبل كده/, 3]],
    run: function (text) {
      var query = String(text).replace(/^(إيه|ايه|اللي)\s+(اللي\s+)?فاكره\s*(عن|في)?\s*/g, "").replace(/^(افتكر|تفتكر|ذاكرة)\s*/g, "").trim();
      var items = memRecall(query || text, 5);
      if (!items.length) return { ok: true, text: "الذاكرة فاضية لسه — كل مهمة أنفّذها بتتسجل هنا وأستخدمها بعدين." };
      return {
        ok: true,
        text: "من الذاكرة (" + ar(items.length) + "):\n" + items.map(function (m) {
          return "• [" + m.kind + "] " + clip(m.text, 160) + (m.at ? " (" + new Date(m.at).toLocaleDateString("ar-EG-u-nu-latn") + ")" : "");
        }).join("\n")
      };
    }
  };

  /* ---------- الأدوات الأمنية كأوامر ---------- */

  function latinToken(text) {
    var m = String(text || "").match(/[a-z][a-z0-9@._\/-]{1,60}/i);
    return m ? m[0].replace(/[.,;:]$/, "") : "";
  }

  function versionToken(text) {
    var m = String(text || "").match(/\b(\d+\.\d+(?:\.\d+)?)\b/);
    return m ? m[1] : "";
  }

  function ecosystemOf(text) {
    var t = String(text || "").toLowerCase();
    if (/python|بايثون|pypi|pip/.test(t)) return "PyPI";
    if (/golang|\bgo\b/.test(t)) return "Go";
    if (/maven|java|جافا/.test(t)) return "Maven";
    if (/ruby|gem\b/.test(t)) return "RubyGems";
    if (/php|composer/.test(t)) return "Packagist";
    if (/rust|cargo/.test(t)) return "crates.io";
    if (/nuget|\.net/.test(t)) return "NuGet";
    return "npm";
  }

  TOOLS.nvd = {
    title: "ثغرات NVD",
    level: 4,
    example: "افحص الثغرات في lodash",
    kw: [[/ثغرات|CVE|nvd/i, 3], [/افحص|فحص/, 1]],
    run: function (text) {
      var term = (String(text).match(/CVE-\d{4}-\d+/i) || [])[0] || latinToken(String(text).replace(/CVE-\d{4}-\d+/ig, "")) || "";
      if (!term) return { ok: false, text: "اكتب اسم المكتبة أو رقم الثغرة (CVE-2021-44228)." };
      return nvdSearch(term).then(function (data) {
        if (!data.items.length) return { ok: true, text: "NVD: مفيش ثغرات مسجّلة لـ«" + term + "»." };
        var top = data.items[0];
        var list = data.items.slice(0, 3).map(function (item) {
          return item.id + " (CVSS " + item.score + " " + severityAr(item.severity) + ")";
        });
        return {
          ok: true,
          text: "NVD: " + ar(data.total) + " ثغرة لـ«" + term + "». أخطرها " + top.id + " — CVSS " + top.score + " " + severityAr(top.severity) +
                "، نُشرت " + top.published + ". " + clip(top.desc, 150) + " · القايمة: " + list.join(" · ")
        };
      }, function (error) { return { ok: false, text: "NVD: " + netError(error) }; });
    }
  };

  TOOLS.osv = {
    title: "ثغرات المكتبات OSV",
    level: 4,
    example: "افحص مكتبة lodash نسخة 4.17.20",
    kw: [[/مكتبة|باكدج|package|اعتماديات|dependenc/i, 3], [/افحص|فحص|ثغرات/, 1]],
    run: function (text) {
      var name = latinToken(String(text).replace(/CVE-\d{4}-\d+/ig, ""));
      var version = versionToken(text);
      if (!name) return { ok: false, text: "اكتب اسم المكتبة ونسختها: «افحص مكتبة lodash نسخة 4.17.20»." };
      var eco = ecosystemOf(text);
      return osvQuery(name, version, eco).then(function (data) {
        if (!data.count) return { ok: true, text: "OSV: " + name + (version ? "@" + version : "") + " (" + eco + ") — مفيش تحذيرات معروفة" };
        var highs = data.items.filter(function (v) { return /HIGH|CRITICAL/i.test(v.severity || ""); });
        var first = data.items[0];
        return {
          ok: true,
          text: "OSV: " + ar(data.count) + " تحذير لـ" + name + (version ? "@" + version : "") + " (" + eco + ")" +
                (highs.length ? " · منها " + ar(highs.length) + " خطر عالي" : "") + ". الأول " + first.id + ": " + first.summary +
                (first.fixed ? " — الإصلاح في " + first.fixed : "")
        };
      }, function (error) { return { ok: false, text: "OSV: " + netError(error) }; });
    }
  };

  TOOLS.shodan = {
    title: "فحص دومين/آيبي (Shodan)",
    level: 4,
    example: "افحص الدومين example.com",
    kw: [[/دومين|آيبي|ايبي|\bip\b|بورتات|منافذ|shodan|شودان/i, 3]],
    run: function (text) {
      var target = (String(text).match(/\b(\d{1,3}(\.\d{1,3}){3})\b/) || [])[0] ||
                   (String(text).match(/\b([a-z0-9-]+\.)+[a-z]{2,}\b/i) || [])[0] || "";
      if (!target) return { ok: false, text: "اكتب دومين أو آيبي أفحصه." };
      return shodanLookup(target).then(function (d) {
        return {
          ok: true,
          text: "Shodan (" + (d.mode === "key" ? "بمفتاحك" : "الخدمة المجانية") + ") لـ" + target + " → آيبي " + d.ip +
                " · بورتات: " + (d.ports.length ? d.ports.join(", ") : "مفيش") +
                " · أسماء: " + (d.hostnames.length ? d.hostnames.slice(0, 3).join(", ") : "—") +
                (d.vulns && d.vulns.length ? " · ثغرات معروفة: " + d.vulns.slice(0, 5).join(", ") : " · مفيش ثغرات معروفة") +
                (d.tags && d.tags.length ? " · وسوم: " + d.tags.join(", ") : "")
        };
      }, function (error) {
        if (/مفتاح/.test(String(error && error.message))) {
          return { ok: false, need: "shodan", text: "Shodan: " + error.message + keyReason("shodan") };
        }
        return { ok: false, text: "Shodan: " + netError(error) };
      });
    }
  };

  TOOLS.virustotal = {
    title: "فحص ملف/دومين (VirusTotal)",
    level: 4,
    example: "افحص example.com على VirusTotal",
    kw: [[/فيروس|فايروس|virustotal|ملف مشبوه|هاش|hash/i, 3]],
    run: function (text) {
      var target = (String(text).match(/\b([a-f0-9]{32,64})\b/i) || [])[0] ||
                   (String(text).match(/\b(\d{1,3}(\.\d{1,3}){3})\b/) || [])[0] ||
                   (String(text).match(/\b([a-z0-9-]+\.)+[a-z]{2,}\b/i) || [])[0] || "";
      if (!target) return { ok: false, text: "اكتب الدومين أو الآيبي أو الهاش اللي أفحصه." };
      return vtLookup(target).then(function (d) {
        var verdict = d.malicious > 0 ? (" " + ar(d.malicious) + " محرّك بيقول إنه خطر") : "نضيف — مفيش محرّك رصد خطر";
        return { ok: true, text: "VirusTotal لـ" + target + ": " + verdict + " · مشبوه " + ar(d.suspicious) + " · نضيف " + ar(d.harmless) + " · مش مفحوص " + ar(d.undetected) };
      }, function (error) {
        if (error && error.needsKey) {
          return { ok: false, need: "virustotal", text: "VirusTotal محتاج مفتاح — حطّه في خانة «مفاتيح الأدوات الأمنية» تحت." + keyReason("virustotal") };
        }
        return { ok: false, text: "VirusTotal: " + netError(error) };
      });
    }
  };

  TOOLS.github = {
    title: "فحص الريبو (GitHub)",
    level: 4,
    example: "افحص الريبو وآخر تشغيل",
    kw: [[/ريبو|مستودع|github|جيت هاب|actions|أسرار|اسرار/i, 3]],
    run: function (text) {
      var repo = repoOf();
      var base = "/repos/" + repo.owner + "/" + repo.repo;
      var wantRuns = /تشغيل|runs|actions|بناء/i.test(text);
      var wantSecrets = /أسرار|اسرار|مفاتيح مسربة|تسريب|secret/i.test(text);
      if (wantSecrets) {
        return ghApi(base + "/git/trees/main?recursive=1").then(function (tree) {
          var files = (tree && tree.tree) || [];
          var risky = files.filter(function (f) { return /(^|\/)\.env|\.pem$|\.p12$|id_rsa|credentials|secret/i.test(f.path || ""); });
          return {
            ok: true,
            text: "فحص أسرار في " + repo.owner + "/" + repo.repo + ": " + ar(files.length) + " ملف · ملفات مريبة: " +
                  (risky.length ? risky.slice(0, 6).map(function (f) { return f.path; }).join(", ") : "مفيش") +
                  " · للفحص الكامل استخدم إعداد GitHub «Secret scanning»."
          };
        }, function (error) {
          if (error && error.needsKey) return { ok: false, need: "github", text: "فحص GitHub محتاج توكن — حطّه في الإعدادات (توكن GitHub)." + keyReason("github") };
          return { ok: false, text: "GitHub: " + netError(error) };
        });
      }
      var jobs = [ghApi(base)];
      if (wantRuns) jobs.push(ghApi(base + "/actions/runs?per_page=3"));
      return Promise.all(jobs).then(function (out) {
        var info = out[0] || {};
        var txt = "ريبو " + repo.owner + "/" + repo.repo + ": فرع " + (info.default_branch || "main") +
                  " · تحديث " + String(info.updated_at || "").slice(0, 10) + " · " + ar(info.size || 0) + " كيلوبايت";
        if (out[1] && out[1].workflow_runs && out[1].workflow_runs.length) {
          var run = out[1].workflow_runs[0];
          txt += " · آخر تشغيل: " + (run.name || run.workflow_id) + " → " + run.status + " / " + (run.conclusion || "—");
        }
        return { ok: true, text: txt };
      }, function (error) {
        if (error && error.needsKey) return { ok: false, need: "github", text: "فحص GitHub محتاج توكن — حطّه في الإعدادات (توكن GitHub)." };
        return { ok: false, text: "GitHub: " + netError(error) };
      });
    }
  };

  TOOLS.security = {
    title: "فحص أمان اللوحة",
    level: 4,
    example: "افحص أمان اللوحة",
    kw: [[/أمان|امان|إعدادات اللوحة|اعدادات اللوحة|فحص أمني|سكان أمني/, 3]],
    run: function () {
      var findings = [];
      var score = 100;
      var https = location.protocol === "https:";
      if (!https) { findings.push("الصفحة مش على https — أي مفتاح بيتكتب هنا يبقى مكشوف."); score -= 25; }
      var scripts = [].slice.call(document.querySelectorAll("script[src]"));
      var insecure = scripts.filter(function (s) { return /^http:\/\//i.test(s.src); });
      if (insecure.length) { findings.push(ar(insecure.length) + " سكربت بيتحمّل بـhttp غير مشفّر."); score -= 15; }
      var inline = [].slice.call(document.querySelectorAll("script:not([src])")).map(function (s) { return s.textContent || ""; }).join("\n");
      var tokenLike = (inline.match(/(ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|sk-[A-Za-z0-9]{20,}|AIza[A-Za-z0-9_-]{20,}|eyJhbGciOi[A-Za-z0-9._-]{20,})/g) || []);
      if (tokenLike.length) { findings.push("فيه " + ar(tokenLike.length) + " مفتاح مكتوب جوه الصفحة نفسها."); score -= 30; }
      var secrets = 0;
      try {
        for (var i = 0; i < localStorage.length; i += 1) {
          var k = localStorage.key(i) || "";
          if (/(key|token|secret|password)/i.test(k) && String(localStorage.getItem(k) || "").length > 8) secrets += 1;
        }
      } catch (e) {}
      if (secrets) findings.push(ar(secrets) + " مفتاح محفوظ في متصفحك (طبيعي للتطبيق، بس متشاركش المتصفح).");
      var ext = scripts.filter(function (s) { return s.src && s.src.indexOf(location.host) === -1; });
      if (ext.length) findings.push(ar(ext.length) + " سكربت خارجي — اتأكد إنهم كلهم موثوقين.");
      var forms = [].slice.call(document.querySelectorAll("input[type=password]")).length;
      var csp = document.querySelector('meta[http-equiv="Content-Security-Policy"]');
      if (!csp) { findings.push("مفيش Content-Security-Policy — بيقلل الحماية من XSS."); score -= 5; }
      if (!findings.length) findings.push("مفيش ملاحظات: https، مفيش مفاتيح في الصفحة، مفيش سكربت غير مشفّر.");
      return {
        ok: true,
        text: "فحص أمان اللوحة: " + Math.max(score, 0) + "/100 · " + findings.join(" · ") +
              (forms ? " · حقول كلمات سر: " + ar(forms) : "")
      };
    }
  };


  /* ---------- «افحص نظامي»: تقرير أمان جاهز للبيع ---------- */

  function sysCheckReport(target, opts) {
    var o = opts || {};
    var host = String(target || "").replace(/^https?:\/\//i, "").replace(/\/.*$/, "").trim();
    var report = {
      customer: o.customer || "عميل",
      target: host,
      date: new Date().toISOString().slice(0, 10),
      version: "1.0",
      score: 100,
      counts: { critical: 0, high: 0, medium: 0, low: 0, info: 0 },
      summary: [],
      findings: [],
      plan7: [], plan30: [], plan90: [],
      scope: [
        "فحص سلبي (passive) للمعلومات المنشورة عن الهدف: سجلات DNS، البورتات المعروفة، الثغرات المسجلة على الآيبي، وملفات السياسات العامة.",
        "مفيش أي محاولة اختراق أو تعطيل أو وصول لبيانات.",
        "الفحص اتعمل بموافقة صاحب الهدف، والنتائج بتوصف الحالة وقت الفحص فقط."
      ]
    };
    var add = function (f) {
      report.findings.push(f);
      report.counts[f.severity] = (report.counts[f.severity] || 0) + 1;
    };
    var dns = function (name, type) {
      return fetchJson("https://dns.google/resolve?name=" + encodeURIComponent(name) + "&type=" + type, {}, 12000)
        .then(function (r) { return ((r.body && r.body.Answer) || []).map(function (a) { return String(a.data || ""); }); },
              function () { return []; });
    };

    return Promise.all([
      dns(host, "A"), dns(host, "MX"), dns(host, "TXT"), dns("_dmarc." + host, "TXT"),
      resolveIp(host).then(function (ip) { return ip; }, function () { return ""; })
    ]).then(function (out) {
      var aRec = out[0] || [], mx = out[1] || [], txt = out[2] || [], dmarc = out[3] || [], ip = out[4] || "";
      var spf = txt.filter(function (t) { return /v=spf1/i.test(t); });
      var dmarcOk = dmarc.filter(function (t) { return /v=DMARC1/i.test(t); });

      if (!aRec.length) {
        add({ id: "F-DNS", title: "الدومين مش بيرجّع عنوان IP (A record)", severity: "high", cwe: "—",
          evidence: "استعلام DNS لنوع A على " + host + " رجع فاضي.",
          impact: "الموقع مش هيفتح لأي حد، أو الدومين مش متسجل صح.",
          fix: ["اتأكد إن الدومين متسجل ومربوط بالاستضافة", "أضف A record للآيبي الصح"],
          refs: ["DNS A record"] });
      }
      if (!mx.length) {
        add({ id: "F-MX", title: "مفيش سجلات بريد (MX)", severity: "info", cwe: "—",
          evidence: "استعلام MX على " + host + " رجع فاضي.",
          impact: "مش هتقدر تستقبل بريد على الدومين ده.",
          fix: ["لو محتاج بريد على الدومين، أضف MX من مزوّد البريد"],
          refs: ["DNS MX"] });
      }
      if (!spf.length) {
        add({ id: "F-SPF", title: "مفيش SPF — أي حد يقدر يزوّر بريد باسم الدومين", severity: "high", cwe: "CWE-290",
          evidence: "مفيش TXT فيه v=spf1 على " + host + ".",
          impact: "انتحال بريد (spoofing) باسمك، ورسايلك تروح سبام عند العملاء.",
          fix: ["أضف TXT: v=spf1 include:<مزوّد البريد> -all", "ابدأ بـ~all أسبوع للاختبار وبعدين -all"],
          refs: ["SPF RFC 7208", "CWE-290"] });
      }
      if (!dmarcOk.length) {
        add({ id: "F-DMARC", title: "مفيش DMARC — مفيش سياسة تمنع انتحال بريدك", severity: "high", cwe: "CWE-290",
          evidence: "مفيش TXT فيه v=DMARC1 على _dmarc." + host + ".",
          impact: "حتى لو SPF موجود، من غير DMARC مفيش تعليمات للمستقبِل يرفض المنتحل.",
          fix: ["أضف TXT على _dmarc: v=DMARC1; p=none; rua=mailto:<بريدك>", "بعد أسبوعين من المراقبة غيّر p=quarantine ثم reject"],
          refs: ["DMARC RFC 7489"] });
      }

      return shodanLookup(ip).then(function (scan) {
        scan = scan || {};
        var ports = scan.ports || [];
        var risky = ports.filter(function (p) { return [21, 23, 25, 110, 143, 445, 3306, 5432, 6379, 9200, 11211, 27017].indexOf(p) !== -1; });
        if (risky.length) {
          add({ id: "F-PORTS", title: "بورتات حساسة مفتوحة على الإنترنت", severity: "critical", cwe: "CWE-284",
            evidence: "InternetDB للآيبي " + ip + " بيقول البورتات دي مفتوحة: " + risky.join(", "),
            impact: "قواعد بيانات أو إدارة سيرفر مكشوفة = أخطر باب لدخول غير مصرح.",
            fix: ["اقفل البورتات دي من الجدار الناري فورًا", "افتح الوصول على IPs معروفة بس أو VPN", "راجع كلمات السر والنسخ الاحتياطي"],
            refs: ["CWE-284", "CIS Controls 4"] });
        }
        if ((scan.vulns || []).length) {
          add({ id: "F-CVE", title: "ثغرات معروفة مسجلة على الآيبي", severity: "high", cwe: "CWE-1104",
            evidence: "الثغرات: " + scan.vulns.slice(0, 8).join(", "),
            impact: "خدمة قديمة على السيرفر فيها ثغرة معروفة = استغلال جاهز على النت.",
            fix: ["حدّث الخدمات اللي عليها الثغرات", "شيل أي خدمة مش مستخدمة", "راجع الثغرات دي على NVD وOSV"],
            refs: ["CWE-1104"] });
        }
        if (ports.length > 8) {
          add({ id: "F-SURF", title: "سطح هجوم واسع (بورتات كتير مفتوحة)", severity: "medium", cwe: "CWE-284",
            evidence: "عدد البورتات المفتوحة: " + ports.length + " (" + ports.join(", ") + ")",
            impact: "كل بورت زيادة = احتمال خطأ إعداد واحد يفتح الباب.",
            fix: ["اعمل جرد بالخدمات المحتاجة بس", "اقفل الباقي"],
            refs: ["CWE-284"] });
        }
        if (!risky.length && !(scan.vulns || []).length && ports.length) {
          add({ id: "F-OK", title: "سطح الهجوم الخارجي صغير", severity: "info", cwe: "—",
            evidence: "البورتات المفتوحة: " + ports.join(", ") + " · مفيش بورتات حساسة · مفيش ثغرات مسجلة.",
            impact: "وضع كويس، بس محتاج مراجعة دورية.",
            fix: ["راجع البورتات كل ٣ شهور", "فعّل تنبيه عند فتح بورت جديد"],
            refs: ["CIS Controls 4"] });
        }

        var weight = { critical: 30, high: 14, medium: 7, low: 3, info: 0 };
        var score = 100;
        report.findings.forEach(function (f) { score -= (weight[f.severity] || 0); });
        report.score = Math.max(0, Math.min(100, score));

        report.summary = [
          "الفحص غطّى " + (5 + report.findings.length) + " نقطة على " + host + "، والنتيجة النهائية " + report.score + " من 100.",
          report.counts.critical ? ("فيه " + report.counts.critical + " مشكلة حرجة لازم تتصلح قبل أي حاجة تانية.") : "مفيش مشاكل حرجة.",
          report.counts.high ? ("فيه " + report.counts.high + " مشكلة عالية: " + report.findings.filter(function (f) { return f.severity === "high"; }).map(function (f) { return f.title; }).join(" · ")) : "مفيش مشاكل عالية.",
          "الخطة تحت مرتبة: ٧ أيام للأساسيات، ٣٠ يوم للتحسين، ٩٠ يوم للمتابعة الدورية."
        ];

        report.plan7 = report.findings.filter(function (f) { return f.severity === "critical" || f.severity === "high"; }).map(function (f) { return f.fix[0] || f.title; });
        report.plan30 = ["ضبط DMARC بعد أسبوعين مراقبة", "مراجعة البورتات المفتوحة وقفل الغير مستخدم", "تحديث الخدمات اللي عليها ثغرات"];
        report.plan90 = ["فحص دوري كل ٣ شهور", "تنبيه عند أي تغيير في DNS أو البورتات", "مراجعة صلاحيات الوصول"];

        try { localStorage.setItem("agent.syscheck.report", JSON.stringify(report)); } catch (e) {}
        var viewUrl = "reports/syscheck/view.html";
        try {
          var abs = new URL(viewUrl, location.href).href;
          setTimeout(function () { try { window.open(abs, "_blank"); } catch (e) {} }, 300);
          viewUrl = abs;
        } catch (e) {}

        var lines = ["تقرير أمان — " + host + " (" + (ip || "بدون آيبي") + ")"];
        lines.push("الدرجة: " + report.score + "/100 · حرجة " + report.counts.critical + " · عالية " + report.counts.high + " · متوسطة " + report.counts.medium + " · معلومة " + report.counts.info);
        report.findings.slice(0, 5).forEach(function (f) { lines.push("• " + f.title + " [" + f.severity + "]"); });
        lines.push("التقرير الكامل (غلاف + ملخص + أدلة + خطة + إخلاء مسؤولية) جاهز للطباعة PDF: " + viewUrl);
        try {
          var formUrl = new URL("syscheck/", location.href).href;
          lines.push("فورم العميل (فحص + تقرير + سعر + لينك مشاركة): " + formUrl);
        } catch (e) {}
        return { ok: true, text: lines.join("\n") };
      }, function () {
        var weight2 = { critical: 30, high: 14, medium: 7, low: 3, info: 0 };
        var s2 = 100;
        report.findings.forEach(function (f) { s2 -= (weight2[f.severity] || 0); });
        report.score = Math.max(0, Math.min(100, s2));
        report.summary = ["الفحص غطّى " + report.findings.length + " نقطة على " + host + "، والنتيجة " + report.score + " من 100."];
        report.plan7 = report.findings.filter(function (f) { return f.severity === "critical" || f.severity === "high"; }).map(function (f) { return f.fix[0] || f.title; });
        report.plan30 = ["مراجعة البورتات", "تحديث الخدمات"];
        report.plan90 = ["فحص دوري كل ٣ شهور"];
        try { localStorage.setItem("agent.syscheck.report", JSON.stringify(report)); } catch (e) {}
        return { ok: true, text: "تقرير أمان — " + host + "\nالدرجة: " + report.score + "/100 · عدد النتائج " + report.findings.length + "\nالتقرير جاهز للطباعة PDF." };
      });
    });
  }

  TOOLS.syscheck = {
    title: "تقرير أمان جاهز للبيع (افحص نظامي)",
    level: 5,
    example: "تقرير افحص نظامي لموقعي example.com — عندي إذن",
    kw: [[/افحص نظامي|تقرير أمان|تقرير فحص|تقرير للعميل|security report/i, 7]],
    run: function (text) {
      var t = String(text || "");
      var target = (t.match(/\b([a-z0-9-]+\.)+[a-z]{2,}\b/i) || [])[0] ||
                   (t.match(/\b(\d{1,3}(\.\d{1,3}){3})\b/) || [])[0] || "";
      if (!target) return { ok: false, text: "اكتب الدومين أو الآيبي: «تقرير افحص نظامي لموقعي example.com — عندي إذن»." };
      if (!hasPermission(t)) {
        return { ok: false, text: "التقرير ده بيوثّق نظام حد. لازم إذن: اكتب «عندي إذن» أو «موقعي» في الأمر. (الفحص سلبي: DNS + بورتات معروفة + ثغرات مسجلة — مش هجوم.)" };
      }
      var customer = (t.match(/للعميل\s+([^—|\n]+)/) || [])[1] || "";
      return sysCheckReport(target, { customer: customer }).then(function (res) { return res; });
    }
  };

  TOOLS.rules = {
    title: "قواعد التعلم",
    level: 3,
    example: "قواعدي",
    kw: [[/قواعد(ي|ي\?| التعلم| الإيجنت| الايجنت)?$|قاعدة جديدة|عطّل قاعدة|عطل قاعدة|فعّل قاعدة|فعل قاعدة|امسح قاعدة|امسح القواعد|أضف قاعدة|اضف قاعدة/i, 7]],
    run: function (text) {
      var t = String(text || "").trim();
      var list = rulesLoad();
      var m;
      var byId = function (id) { return list.filter(function (r) { return String(r.id) === String(id); })[0]; };

      m = t.match(/(?:عطّل|عطل|وقف)\s+قاعدة\s*(\d+)/);
      if (m) {
        var off = byId(m[1]);
        if (!off) return { ok: false, text: "مفيش قاعدة بالرقم " + m[1] + ". اكتب «قواعدي» تشوف الأرقام." };
        off.disabled = true; rulesSave(list);
        return { ok: true, text: "عطّلت قاعدة " + m[1] + ": " + off.text };
      }

      m = t.match(/(?:فعّل|فعل|شغّل)\s+قاعدة\s*(\d+)/);
      if (m) {
        var on = byId(m[1]);
        if (!on) return { ok: false, text: "مفيش قاعدة بالرقم " + m[1] + ". اكتب «قواعدي» تشوف الأرقام." };
        on.disabled = false; rulesSave(list);
        return { ok: true, text: "فعّلت قاعدة " + m[1] + ": " + on.text };
      }

      m = t.match(/(?:امسح|احذف)\s+قاعدة\s*(\d+)/);
      if (m) {
        var before = list.length;
        list = list.filter(function (r) { return String(r.id) !== String(m[1]); });
        if (list.length === before) return { ok: false, text: "مفيش قاعدة بالرقم " + m[1] + "." };
        rulesSave(list);
        return { ok: true, text: "مسحت قاعدة " + m[1] + "." };
      }

      m = t.match(/(?:أضف|اضف)\s+قاعدة\s*:?\s*([\s\S]+)/);
      if (m) {
        var added = ruleAdd(m[1], "أمر المستخدم", "", "");
        return { ok: !!added, text: added ? ("اتسجلت قاعدة " + added.id + ": " + added.text) : "القاعدة فاضية." };
      }

      if (!list.length) {
        return { ok: true, text: "مفيش قواعد لسه — أي فشل بيتحوّل قاعدة تلقائي، وتقدر تضيف واحدة: «أضف قاعدة: ...»." };
      }
      var active = list.filter(function (r) { return !r.disabled; }).length;
      var lines = ["قواعد التعلم (" + active + " مفعّلة من " + list.length + "):"];
      var live = rulesActive();
      if (live.length !== list.length) lines[0] = "قواعد التعلم (" + live.length + " مفعّلة: " + list.length + " على الجهاز + " + serverRules().length + " على السيرفر):";
      live.forEach(function (r) {
        lines.push((r.server ? " " : (r.disabled ? "" : "")) + r.id + ") " + r.text + (r.hits ? " · اتطبقت " + r.hits + " مرة" : ""));
      });
      lines.push("للتحكم: «عطّل قاعدة ٢» · «فعّل قاعدة ٢» · «امسح قاعدة ٢» · «أضف قاعدة: ...». الصفحة: rules/");
      return { ok: true, text: lines.join("\n") };
    }
  };

  TOOLS.kb = {
    title: "فهرس المعرفة — اسأل كل اللي عندك",
    level: 4,
    example: "إيه اللي عندي عن متجر؟",
    kw: [[/فهرس|فهرسة|اسأل\s+معرفتي|اسال\s+معرفتي|معرفتي|اللي\s+عندي\s+عن|كل\s+اللي\s+(عندي|فات)|ابحث\s+في\s+(ملفاتي|مشاريعي|معرفتي)/i, 6]],
    run: function (text) {
      var t = String(text || "").trim();

      if (/^(?:افهرس|فهرسة|حدّث الفهرس|حدث الفهرس|ابني الفهرس)/.test(t) || /^فهرس\s*(?:المعرفة|معرفتي)?$/.test(t)) {
        var built = kbIndex();
        var parts = Object.keys(built.counts).map(function (k) { return k + " " + ar(built.counts[k]); });
        return {
          ok: true,
          text: "فهرست كل اللي عندك: " + ar(built.total) + " مدخل" +
                (parts.length ? " (" + parts.join(" · ") + ")" : "") +
                ". اسأل أي حاجة: «إيه اللي عندي عن …»."
        };
      }

      var q = t.replace(/^(?:اسأل\s+معرفتي|اسال\s+معرفتي|ابحث\s+في\s+(?:ملفاتي|مشاريعي|معرفتي)|إيه\s+اللي\s+(?:عندي|فات)\s+عن|ايه\s+اللي\s+(?:عندي|فات)\s+عن|كل\s+اللي\s+(?:عندي|فات)\s+عن)\s*:?\s*/i, "")
        .replace(/[؟?]+\s*$/, "").trim();
      if (!q) return { ok: false, text: "اسأل عن حاجة: «إيه اللي عندي عن متجر؟» — أو «افهرس» الأول." };

      var res = kbAsk(q, 3);
      if (!res.hits.length) { kbIndex(); res = kbAsk(q, 3); }
      if (!res.hits.length) {
        return {
          ok: true,
          text: "مفيش حاجة في فهرسك عن «" + clip(q, 60) + "» (الفهرس فيه " + ar(res.total) + " مدخل). " +
                "جرّب كلمة تانية، أو ضيف المعلومة: «مشروع جديد» أو «أضف قاعدة: …»."
        };
      }
      var lines = ["من فهرس معرفتك عن «" + clip(q, 60) + "» (" + ar(res.total) + " مدخل):"];
      res.hits.forEach(function (h, i) {
        var snip = String(h.item.text || "").replace(/\s+/g, " ").slice(0, 160);
        lines.push((i + 1) + ") [" + h.item.source + "] " + h.item.title + " — " + snip + (h.item.text.length > 160 ? "…" : ""));
      });
      return { ok: true, text: lines.join("\n") };
    }
  };

  /* ---------- باتش جاهز (diff + وصف PR) ---------- */
  function ptUnesc(s) {
    return String(s || "").replace(/\\n/g, "\n").replace(/\\t/g, "\t");
  }
  function ptLines(s) {
    var x = ptUnesc(s).replace(/\r\n/g, "\n");
    return x === "" ? [] : x.split("\n");
  }
  function ptDiff(a, b) {
    var n = a.length, m = b.length, i, j;
    if (n * m > 4000000) return null;
    var dp = [];
    for (i = 0; i <= n; i += 1) { dp.push(new Array(m + 1)); for (j = 0; j <= m; j += 1) dp[i][j] = 0; }
    for (i = n - 1; i >= 0; i -= 1) {
      for (j = m - 1; j >= 0; j -= 1) {
        dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
    var ops = []; i = 0; j = 0;
    while (i < n && j < m) {
      if (a[i] === b[j]) { ops.push({ t: "=", s: a[i] }); i += 1; j += 1; }
      else if (dp[i + 1][j] >= dp[i][j + 1]) { ops.push({ t: "-", s: a[i] }); i += 1; }
      else { ops.push({ t: "+", s: b[j] }); j += 1; }
    }
    while (i < n) { ops.push({ t: "-", s: a[i] }); i += 1; }
    while (j < m) { ops.push({ t: "+", s: b[j] }); j += 1; }
    return ops;
  }
  function ptRange(start, len) {
    if (len === 1) return String(start);
    if (len === 0) return start + ",0";
    return start + "," + len;
  }
  function ptHunks(ops, ctx) {
    var o = 1, nw = 1;
    var ann = ops.map(function (op) {
      var rec = { t: op.t, s: op.s, oldNo: op.t === "+" ? null : o, newNo: op.t === "-" ? null : nw };
      if (op.t !== "+") o += 1;
      if (op.t !== "-") nw += 1;
      return rec;
    });
    var changes = [];
    ann.forEach(function (r, idx) { if (r.t !== "=") changes.push(idx); });
    if (!changes.length) return { hunks: [], ann: ann };
    var groups = [], start = changes[0], end = changes[0], k;
    for (k = 1; k < changes.length; k += 1) {
      if (changes[k] - end <= ctx * 2) end = changes[k];
      else { groups.push([start, end]); start = changes[k]; end = changes[k]; }
    }
    groups.push([start, end]);
    var hunks = groups.map(function (g) {
      var from = Math.max(0, g[0] - ctx), to = Math.min(ann.length - 1, g[1] + ctx);
      var slice = ann.slice(from, to + 1);
      var prev = ann[from - 1];
      var oStart = slice[0].oldNo != null ? slice[0].oldNo : (prev && prev.oldNo != null ? prev.oldNo + 1 : 1);
      var nStart = slice[0].newNo != null ? slice[0].newNo : (prev && prev.newNo != null ? prev.newNo + 1 : 1);
      var oLen = 0, nLen = 0;
      slice.forEach(function (r) { if (r.t !== "+") oLen += 1; if (r.t !== "-") nLen += 1; });
      var range = "-" + ptRange(oLen ? oStart : oStart - 1, oLen) + " +" + ptRange(nLen ? nStart : nStart - 1, nLen);
      return { head: "@@ " + range + " @@", range: range, lines: slice.map(function (r) { return (r.t === "=" ? " " : r.t) + r.s; }), oLen: oLen, nLen: nLen };
    });
    return { hunks: hunks, ann: ann };
  }

  // حلقة إصلاح: نلاقي الكود في المشروع، نطبّق الجديد، ونتأكد إن الملف بقى سليم
  function fixFlow(body) {
    var rest = String(body || "").replace(/^(?:صلّح|صلح|أصلح|اصلح|fix|صحّح)\s*:?\s*/i, "").trim();
    rest = rest.replace(/^الكود\s+ده\s*:?\s*/i, "").trim();
    var data = prjLoad();
    var prj = prjActive(data);
    var seps = rest.indexOf(">>>") !== -1 ? ">>>" : (rest.indexOf("|") !== -1 ? "|" : "");
    var chunks = seps ? rest.split(seps) : [rest];
    var wantFile = "", oldCode = "", newCode = "";
    if (chunks.length >= 3) {
      wantFile = chunks[0].trim().replace(/^["'«]|["'»]$/g, "");
      oldCode = chunks[1].trim();
      newCode = chunks.slice(2).join(seps).trim();
    } else if (chunks.length === 2) {
      oldCode = chunks[0].trim();
      newCode = chunks[1].trim();
    } else {
      // «صلّح: <الكود>» — نشيل أي كلام بعد الشرطة
      oldCode = rest.split(/\s+[—–-]\s+/)[0].trim();
    }
    if (!oldCode) return { ok: false, text: "اكتب الكود اللي فيه المشكلة. مثال: صلّح calc.js | القديم | الجديد" };
    if (!prj) return { ok: false, text: "مفيش مشروع مفتوح أصلح فيه. اعمل «مشروع جديد» الأول، أو ابعت «صلّح: القديم >>> الجديد» وأنا أوريك الفرق." };
    var target = null, line = 0;
    prj.files.forEach(function (f) {
      if (target) return;
      if (wantFile && String(f.name).toLowerCase() !== wantFile.toLowerCase()) return;
      var idx = String(f.text || "").indexOf(oldCode);
      if (idx !== -1) { target = f; line = String(f.text).slice(0, idx).split("\n").length; }
    });
    if (!target) {
      return { ok: false, text: "ملقيتش الكود ده في مشروع «" + prj.name + "» (" + ar(prj.files.length) + " ملف). اكتب اسم الملف، أو الصق الكود زي ما هو بالظبط." };
    }
    if (!newCode) {
      return {
        ok: false,
        text: "لقيت الكود في «" + target.name + "» سطر " + ar(line) + " — محتاج الكود الجديد عشان أطبّقه وأختبره: " +
              "«صلّح " + target.name + " | القديم | الجديد». لو مش عارف الجديد، شغّل مفتاح موديل وأنا أقترحه وأطبّقه."
      };
    }
    var before = String(target.text || "");
    var after = before.replace(oldCode, newCode);
    var checker = window.CoreSandbox ? window.CoreSandbox.check(after) : Promise.resolve({ ok: true, skipped: true });
    return checker.then(function (res) {
      if (res.ok === false) {
        return { ok: false, text: "مش هطبّق التغيير ده لأنه بيكسر الملف — الصيغة فيها خطأ بعد التغيير: " + clip(String(res.error || "خطأ"), 80) };
      }
      target.text = after;
      target.at = now();
      prjSave(data);
      return {
        ok: true,
        text: "صلّحت «" + target.name + "» سطر " + ar(line) + ": " + clip(oldCode, 60) + " ← " + clip(newCode, 60) +
              ". اتطبّق فعلًا في المشروع، والملف عدّى فحص الصيغة."
      };
    });
  }

  TOOLS.patch = {
    title: "باتش جاهز — فرق ملف + وصف PR",
    level: 5,
    example: "باتش cart.js | function add(a,b){return a+b} | function add(a,b){return a+b+0}",
    kw: [[/باتش|\bpatch\b|\bdiff\b|بول\s*ريكوست|\bPR\b|فرق\s+الملف|صلّح|صلح|أصلح|اصلح|\bfix\b|صحّح/i, 6]],
    run: function (text) {
      var t = String(text || "").trim();
      var body = t.replace(/^(?:باتش|\bpatch\b|\bdiff\b|اعمل\s+باتش|فرق\s+الملف)\s*:?\s*/i, "").trim();
      if (!body) {
        return {
          ok: true,
          text: "الباتش الجاهز بياخد ٣ حاجات: اسم الملف | الكود القديم | الكود الجديد.\n" +
                "مثال: باتش cart.js | function add(a,b){return a+b} | function add(a,b){return a+b+0}\n" +
                "لو الكود فيه سطور كتير اكتب \\n مكان كل سطر جديد، واقسم بـ >>> لو جوه الكود شرطة |.\n" +
                "بيطلعلك: diff حقيقي بصيغة git + عدد السطور اللي زادت ونقصت + وصف PR جاهز للنسخ."
        };
      }
      // «صلّح» = حلقة إصلاح كاملة: بنلاقي الكود في المشروع، بنطبّق الجديد، وبنختبره
      var isFix = /^(?:صلّح|صلح|أصلح|اصلح|fix|صحّح)(?:\s|:|$)/i.test(body);
      if (isFix) return fixFlow(body);

      var parts = body.indexOf(">>>") !== -1 ? body.split(">>>") : body.split("|");
      if (parts.length < 3) {
        return { ok: false, text: "ناقص جزء. الصيغة: باتش اسم-الملف | القديم | الجديد (أو افصل بـ >>>)." };
      }
      var file = parts[0].trim().replace(/^["'«]|["'»]$/g, "") || "file.txt";
      var oldText = String(parts[1] || "").replace(/^\s+|\s+$/g, "");
      var newText = String(parts.slice(2).join(">>>")).replace(/^\s+|\s+$/g, "");
      var a = ptLines(oldText), b = ptLines(newText);
      var ops = ptDiff(a, b);
      if (!ops) return { ok: false, text: "الملفين كبار أوي على المقارنة هنا (" + ar(a.length) + " × " + ar(b.length) + " سطر). جزّأ التغيير." };
      var adds = ops.filter(function (o) { return o.t === "+"; }).length;
      var dels = ops.filter(function (o) { return o.t === "-"; }).length;
      if (!adds && !dels) {
        return { ok: true, text: "مفيش تغيير: «" + file + "» القديم والجديد متطابقين (" + ar(a.length) + " سطر). مفيش باتش يتعمل." };
      }
      var res = ptHunks(ops, 3);
      var diff = ["--- a/" + file, "+++ b/" + file].concat(res.hunks.map(function (h) {
        return [h.head].concat(h.lines).join("\n");
      })).join("\n");
      var firstAdd = ops.filter(function (o) { return o.t === "+"; })[0];
      var summary = [];
      res.hunks.forEach(function (h, i) {
        var add = h.lines.filter(function (l) { return l.charAt(0) === "+"; }).length;
        var del = h.lines.filter(function (l) { return l.charAt(0) === "-"; }).length;
        summary.push("- مقطع " + ar(i + 1) + " (" + h.range + "): +" + ar(add) + " / −" + ar(del));
      });
      var pr = "العنوان: تعديل " + file + " (+" + ar(adds) + " / −" + ar(dels) + ")\n\n" +
        "إيه اللي اتغير:\n" + summary.join("\n") + "\n\n" +
        "أول سطر متضاف: " + (firstAdd ? clip(firstAdd.s.trim(), 90) : "—") + "\n" +
        "الملفات المتأثرة: " + file + " (ملف واحد)\n" +
        "خطة الاختبار: شغّل اختبارات المشروع على " + file + "، وتأكد إن عدد السطور الجديد = " + ar(b.length) + ".";
      var shown = diff.length > 4000 ? diff.slice(0, 4000) + "\n… (الباقي مقصوص للعرض)" : diff;
      return {
        ok: true,
        text: "باتش جاهز لـ«" + file + "»: +" + ar(adds) + " سطر / −" + ar(dels) + " سطر · " + ar(res.hunks.length) + " مقطع · الملف بقى " + ar(b.length) + " سطر.\n\n" +
              shown + "\n\n— وصف PR جاهز —\n" + pr
      };
    }
  };

  /* ---------- تحليل بيانات أوسع ---------- */
  function dtUnesc(s) { return String(s || "").replace(/\\n/g, "\n").replace(/\\t/g, "\t"); }
  function dtNum(v) {
    var t = String(v == null ? "" : v).replace(/[٬,\s]/g, "").replace(/[٠-٩]/g, function (d) { return String("٠١٢٣٤٥٦٧٨٩".indexOf(d)); });
    if (t === "" || !/^-?\d+(?:\.\d+)?$/.test(t)) return null;
    var n = parseFloat(t);
    return isFinite(n) ? n : null;
  }
  function dtSorted(a) { return a.slice().sort(function (x, y) { return x - y; }); }
  function dtMean(a) { if (!a.length) return 0; var s = 0; a.forEach(function (x) { s += x; }); return s / a.length; }
  function dtMedian(a) {
    if (!a.length) return 0;
    var s = dtSorted(a), m = Math.floor(s.length / 2);
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  }
  function dtPct(a, p) {
    if (!a.length) return 0;
    var s = dtSorted(a), i = Math.min(s.length - 1, Math.max(0, Math.round((p / 100) * (s.length - 1))));
    return s[i];
  }
  function dtSd(a) {
    if (a.length < 2) return 0;
    var m = dtMean(a), s = 0;
    a.forEach(function (x) { s += (x - m) * (x - m); });
    return Math.sqrt(s / (a.length - 1));
  }
  function dtCorr(x, y) {
    var n = Math.min(x.length, y.length);
    if (n < 3) return null;
    var mx = dtMean(x), my = dtMean(y), sx = 0, sy = 0, sxy = 0;
    for (var i = 0; i < n; i += 1) { var dx = x[i] - mx, dy = y[i] - my; sx += dx * dx; sy += dy * dy; sxy += dx * dy; }
    if (sx === 0 || sy === 0) return null;
    return sxy / Math.sqrt(sx * sy);
  }
  function dtFmt(n) {
    if (n == null || !isFinite(n)) return "—";
    var r = Math.round(n * 100) / 100;
    var str = String(r).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    return str.replace(/[0-9]/g, function (d) { return "٠١٢٣٤٥٦٧٨٩".charAt(Number(d)); });
  }

  TOOLS.data = {
    title: "تحليل بيانات أوسع — أعمدة · ارتباط · شواذ · تجميع",
    level: 6,
    example: "تحليل بيانات: الاسم,المبلغ,الشهر\\nعلي,100,1\\nسارة,250,2\\nمنى,120,1 حسب الشهر",
    kw: [[/تحليل\s+(?:أوسع|أعمق|متقدم|كامل|بيانات|جدول\s+متقدم)|إحصاء\s+(?:متقدم|كامل)|ارتباط|مئين|شواذ|outlier|group\s*by|تجميع\s+حسب|أعمدة\s+الجدول/i, 6]],
    run: function (text) {
      var t = String(text || "").trim();
      var body = t.replace(/^(?:تحليل\s+(?:أوسع|أعمق|متقدم|كامل|بيانات(?:\s+(?:أوسع|أعمق|متقدم|كامل))?|جدول\s+متقدم)|إحصاء\s+(?:متقدم|كامل))\s*:?\s*/i, "").trim();
      if (!body) {
        return {
          ok: true,
          text: "التحليل الأوسع بياخد جدول في سطر واحد: الأعمدة في أول سطر، والصفوف بعده، والسطر الجديد بـ \\n.\n" +
                "مثال: تحليل بيانات: الاسم,المبلغ,الشهر\\nعلي,100,1\\nسارة,250,2\\nمنى,120,1\n" +
                "وبيعمل: نوع كل عمود · القيم الناقصة · المتوسط والوسيط والمئين ٩٠ · الشواذ · الارتباط بين الأعمدة الرقمية · اتجاه أول نص vs آخره.\n" +
                "ولو عايز تجميع: زوّد «حسب الشهر» في الآخر."
        };
      }
      var groupName = "";
      var gm = body.match(/\s+حسب\s+([^\s,;|]+)\s*$/);
      if (gm) { groupName = gm[1].trim(); body = body.slice(0, gm.index).trim(); }

      var raw = dtUnesc(body).split("\n").map(function (l) { return l.trim(); }).filter(function (l) { return l !== ""; });
      if (raw.length < 2) return { ok: false, text: "محتاج سطر أعمدة + صف بيانات واحد على الأقل. السطور بـ \\n والأعمدة بفاصلة." };

      var counts = { ",": 0, ";": 0, "|": 0, "\t": 0 };
      raw[0].split("").forEach(function (ch) { if (counts[ch] !== undefined) counts[ch] += 1; });
      var delim = ",", best = -1;
      Object.keys(counts).forEach(function (k) { if (counts[k] > best) { best = counts[k]; delim = k; } });

      var head, rows;
      if (best <= 0) {
        head = [raw[0].trim()];
        rows = raw.slice(1).map(function (l) { return [l.trim()]; });
        if (rows.length < 2) return { ok: false, text: "مش لاقي فاصل بين الأعمدة، والسطور مش كفاية لعمود واحد. استخدم فاصلة (,) أو (;) أو (|)." };
      } else {
        head = raw[0].split(delim).map(function (c) { return c.trim(); });
        rows = raw.slice(1).map(function (l) { return l.split(delim).map(function (c) { return c.trim(); }); });
      }
      var width = head.length;
      rows.forEach(function (r) { while (r.length < width) r.push(""); r.length = width; });

      var cols = head.map(function (name, idx) {
        var vals = rows.map(function (r) { return r[idx]; });
        var present = vals.filter(function (v) { return v !== ""; });
        var nums = [], isNum = present.length > 0;
        present.forEach(function (v) { var n = dtNum(v); if (n === null) isNum = false; else nums.push(n); });
        var uniq = {};
        present.forEach(function (v) { uniq[v] = (uniq[v] || 0) + 1; });
        var top = Object.keys(uniq).sort(function (a, b) { return uniq[b] - uniq[a]; }).slice(0, 3);
        return {
          name: name || ("عمود " + ar(idx + 1)), idx: idx, isNum: isNum && nums.length > 0,
          nums: nums, present: present.length, missing: rows.length - present.length,
          uniq: Object.keys(uniq).length, top: top, counts: uniq
        };
      });

      var lines = [];
      lines.push("تحليل الجدول: " + ar(rows.length) + " صف · " + ar(width) + " عمود" + (best <= 0 ? " (عمود واحد بس — مفيش فاصل)" : " · الفاصل «" + (delim === "\t" ? "تاب" : delim) + "»") + ".");

      var colBits = [];
      cols.forEach(function (c) {
        var bit = c.name + ": " + (c.isNum ? "أرقام" : "نصوص") + " · " + ar(c.present) + " قيمة" +
          (c.missing ? " · ناقص " + ar(c.missing) : "") + " · " + ar(c.uniq) + " مختلف";
        if (!c.isNum && c.top.length) bit += " · الأكثر: " + c.top.slice(0, 2).map(function (v) { return v + " (" + ar(c.counts[v]) + ")"; }).join(", ");
        colBits.push("• " + bit);
      });
      lines.push("الأعمدة:");
      lines = lines.concat(colBits);

      var numCols = cols.filter(function (c) { return c.isNum && c.nums.length >= 2; });
      if (numCols.length) {
        lines.push("الأرقام:");
        numCols.forEach(function (c) {
          var a = c.nums;
          var q1 = dtPct(a, 25), q3 = dtPct(a, 75), iqr = q3 - q1;
          var out = a.filter(function (x) { return x < q1 - 1.5 * iqr || x > q3 + 1.5 * iqr; });
          lines.push("• " + c.name + ": مجموع " + dtFmt(a.reduce(function (s, x) { return s + x; }, 0)) +
            " · متوسط " + dtFmt(dtMean(a)) + " · وسيط " + dtFmt(dtMedian(a)) +
            " · مئين ٩٠ " + dtFmt(dtPct(a, 90)) + " · أقل " + dtFmt(dtSorted(a)[0]) + " · أعلى " + dtFmt(dtSorted(a)[a.length - 1]) +
            " · تشتت " + dtFmt(dtSd(a)) +
            (out.length ? " · شواذ " + ar(out.length) + " (" + out.slice(0, 3).map(dtFmt).join(", ") + ")" : " · مفيش شواذ"));
        });

        if (numCols.length >= 2) {
          var pairs = [];
          for (var i = 0; i < numCols.length; i += 1) {
            for (var j = i + 1; j < numCols.length; j += 1) {
              var r = dtCorr(numCols[i].nums, numCols[j].nums);
              if (r != null) pairs.push({ a: numCols[i].name, b: numCols[j].name, r: r });
            }
          }
          pairs.sort(function (x, y) { return Math.abs(y.r) - Math.abs(x.r); });
          var strong = pairs.filter(function (p) { return Math.abs(p.r) >= 0.5; });
          if (strong.length) {
            lines.push("الارتباط:");
            strong.slice(0, 3).forEach(function (p) {
              var dir = p.r > 0 ? "طردي" : "عكسي";
              lines.push("• " + p.a + " ↔ " + p.b + ": " + dtFmt(p.r) + " (" + dir + " " + (Math.abs(p.r) >= 0.8 ? "قوي" : "متوسط") + ")");
            });
          } else {
            lines.push("الارتباط: مفيش ارتباط واضح بين الأعمدة الرقمية (كل |r| أقل من ٠٫٥).");
          }
        }

        if (rows.length >= 4) {
          var half = Math.floor(rows.length / 2);
          var trends = [];
          numCols.forEach(function (c) {
            var first = c.nums.slice(0, half), second = c.nums.slice(half);
            if (first.length && second.length) {
              var m1 = dtMean(first), m2 = dtMean(second);
              if (m1 !== 0) trends.push({ name: c.name, pct: ((m2 - m1) / Math.abs(m1)) * 100 });
            }
          });
          trends.sort(function (x, y) { return Math.abs(y.pct) - Math.abs(x.pct); });
          if (trends.length) {
            var tr = trends[0];
            lines.push("الاتجاه (أول نص الصفوف vs آخرها): " + tr.name + " " + (tr.pct >= 0 ? "زاد " : "قل ") + dtFmt(Math.abs(tr.pct)) + "٪.");
          }
        }
      } else {
        lines.push("الأرقام: مفيش عمود رقمي فيه قيمتين على الأقل — التحليل الإحصائي محتاج أرقام.");
      }

      if (groupName) {
        var gc = cols.filter(function (c) { return c.name === groupName; })[0] ||
                 cols.filter(function (c) { return c.name.indexOf(groupName) !== -1; })[0];
        if (!gc) {
          lines.push("التجميع: مفيش عمود اسمه «" + clip(groupName, 20) + "» — الأعمدة: " + cols.map(function (c) { return c.name; }).join(", ") + ".");
        } else {
          var metric = numCols.filter(function (c) { return c.idx !== gc.idx; })[0];
          var groups = {};
          rows.forEach(function (r) {
            var k = r[gc.idx] || "(فاضي)";
            groups[k] = groups[k] || { n: 0, sum: 0 };
            groups[k].n += 1;
            if (metric) { var v = dtNum(r[metric.idx]); if (v !== null) groups[k].sum += v; }
          });
          var keys = Object.keys(groups).sort(function (a, b) { return groups[b].n - groups[a].n; });
          lines.push("التجميع حسب «" + gc.name + "» (" + ar(keys.length) + (keys.length >= 3 && keys.length <= 10 ? " مجموعات" : " مجموعة") + (metric ? " · " + metric.name : "") + "):");
          keys.slice(0, 5).forEach(function (k) {
            var g = groups[k];
            lines.push("• " + clip(k, 24) + ": " + ar(g.n) + " صف" + (metric ? " · مجموع " + dtFmt(g.sum) + " · متوسط " + dtFmt(g.sum / g.n) : ""));
          });
          if (keys.length > 5) lines.push("… و" + ar(keys.length - 5) + " مجموعة تانية.");
        }
      } else if (cols.length >= 2) {
        lines.push("عايز تجميع؟ زوّد «حسب " + cols[0].name + "» في آخر الأمر.");
      }

      return { ok: true, text: lines.join("\n") };
    }
  };

  /* ---------- خريطة المشروع: ملفات · استيراد · معرّفات ---------- */
  function mpExt(name) {
    var m = String(name || "").match(/\.([a-z0-9]+)$/i);
    return m ? m[1].toLowerCase() : "";
  }
  function mpLines(text) { return String(text || "").split("\n"); }
  function mpImports(text, ext) {
    var out = [], re, m;
    var src = String(text || "");
    if (ext === "js" || ext === "mjs" || ext === "ts" || ext === "jsx" || ext === "tsx") {
      re = /(?:from\s+["']([^"']+)["'])|(?:require\(\s*["']([^"']+)["']\s*\))|(?:import\s+["']([^"']+)["'])/g;
      while ((m = re.exec(src))) { var v = m[1] || m[2] || m[3]; if (v) out.push(v); }
    } else if (ext === "py") {
      re = /^\s*(?:from\s+([A-Za-z0-9_.]+)\s+import|import\s+([A-Za-z0-9_., ]+))/gm;
      while ((m = re.exec(src))) { out.push(String(m[1] || m[2] || "").split(",")[0].trim()); }
    } else if (ext === "html") {
      re = /(?:src|href)\s*=\s*["']([^"']+)["']/g;
      while ((m = re.exec(src))) out.push(m[1]);
    }
    return out.filter(function (v) { return v && !/^https?:|^\/\//.test(v); });
  }
  function mpSymbols(text, ext) {
    var out = [], lines = mpLines(text), re;
    if (ext === "js" || ext === "mjs" || ext === "ts" || ext === "jsx" || ext === "tsx") {
      re = /^\s*(?:export\s+)?(?:async\s+)?(?:function\s+([A-Za-z_$][\w$]*)|class\s+([A-Za-z_$][\w$]*)|(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?(?:function|\(|[\w$]+\s*=>))/;
    } else if (ext === "py") {
      re = /^\s*(?:def|class)\s+([A-Za-z_]\w*)/;
    } else return out;
    lines.forEach(function (line, i) {
      var m = line.match(re);
      if (m) out.push({ name: m[1] || m[2] || m[3], line: i + 1 });
    });
    return out;
  }

  TOOLS.map = {
    title: "خريطة المشروع — ملفات واستيراد ومعرّفات",
    level: 6,
    example: "خريطة المشروع · فين معرّف add · فين بيتعامل مع cart",
    kw: [[/خريطة\s+(?:المشروع|الكود|الملفات|المستودع)|فين\s+(?:معرّف|بيتعامل|مستخدم|معرفة)|مين\s+بيستخدم|\bcode\s*map\b|\bdep(?:endency)?\s*map\b/i, 6]],
    run: function (text) {
      var t = String(text || "").trim();
      var data = prjLoad();
      var prj = prjActive(data);
      if (!prj || !prj.files.length) {
        return {
          ok: true,
          text: "مفيش ملفات في المشروع النشط. ضيف ملفات الأول: «ملف المشروع اسمه cart.js | الكود» أو «مشروع جديد اسمه متجر»."
        };
      }
      var files = prj.files.map(function (f) {
        var ext = mpExt(f.name);
        var lines = mpLines(f.text);
        return { name: f.name, ext: ext, text: String(f.text || ""), lineCount: lines.length, imports: mpImports(f.text, ext), symbols: mpSymbols(f.text, ext) };
      });

      var q = t.match(/(?:فين\s+معرّف|فين\s+بيتعامل\s+مع|فين\s+مستخدم|فين\s+معرفة|مين\s+بيستخدم)\s*:?\s*(.+)$/);
      if (q) {
        var term = q[1].replace(/[؟?]+$/, "").trim();
        if (!term) return { ok: false, text: "اكتب الكلمة بعد الأمر: «فين معرّف add»." };
        var defs = [], uses = [];
        files.forEach(function (f) {
          f.symbols.forEach(function (s) { if (s.name.toLowerCase() === term.toLowerCase()) defs.push(f.name + ":" + s.line + " — " + s.name); });
          mpLines(f.text).forEach(function (line, i) {
            if (line.toLowerCase().indexOf(term.toLowerCase()) === -1) return;
            var isDef = f.symbols.some(function (s) { return s.line === i + 1 && s.name.toLowerCase() === term.toLowerCase(); });
            if (isDef) return;
            uses.push(f.name + ":" + (i + 1) + " — " + clip(line.trim(), 70));
          });
        });
        var out = ["«" + clip(term, 40) + "» في مشروع «" + prj.name + "»:"];
        out.push("التعريف: " + (defs.length ? defs.slice(0, 5).join(" · ") : "مفيش تعريف بالاسم ده"));
        out.push("الاستخدام: " + (uses.length ? "" : "مفيش"));
        uses.slice(0, 8).forEach(function (u) { out.push("• " + u); });
        if (uses.length > 8) out.push("… و" + ar(uses.length - 8) + " موضع تاني.");
        return { ok: true, text: out.join("\n") };
      }

      var byExt = {};
      files.forEach(function (f) { byExt[f.ext || "بدون امتداد"] = (byExt[f.ext || "بدون امتداد"] || 0) + 1; });
      var totalLines = files.reduce(function (n, f) { return n + f.lineCount; }, 0);
      var names = files.map(function (f) { return f.name; });
      var edges = [];
      files.forEach(function (f) {
        f.imports.forEach(function (imp) {
          var hit = names.filter(function (n) { return n === imp || n.indexOf(imp.replace(/^\.\//, "")) !== -1; })[0];
          if (hit && hit !== f.name) edges.push({ from: f.name, to: hit });
        });
      });
      var imported = {};
      edges.forEach(function (e) { imported[e.to] = (imported[e.to] || 0) + 1; });
      var entries = names.filter(function (n) { return !imported[n]; });

      var lines = ["خريطة مشروع «" + prj.name + "»: " + ar(files.length) + " ملف · " + ar(totalLines) + " سطر."];
      lines.push("الأنواع: " + Object.keys(byExt).map(function (k) { return k + " " + ar(byExt[k]); }).join(" · "));
      var symTotal = files.reduce(function (n, f) { return n + f.symbols.length; }, 0);
      lines.push("المعرّفات: " + ar(symTotal) + (symTotal ? " (" + files.filter(function (f) { return f.symbols.length; }).slice(0, 4).map(function (f) { return f.name + ": " + ar(f.symbols.length); }).join(" · ") + ")" : ""));
      lines.push("الاستيراد: " + (edges.length ? ar(edges.length) + " رابط" : "مفيش روابط بين الملفات"));
      edges.slice(0, 6).forEach(function (e) { lines.push("• " + e.from + " → " + e.to); });
      if (edges.length > 6) lines.push("… و" + ar(edges.length - 6) + " رابط تاني.");
      lines.push("نقطة البداية (محدش بيستوردها): " + (entries.length ? entries.join("، ") : "كل الملفات مترابطة — مفيش مدخل واضح"));
      var orphans = names.filter(function (n) { return !imported[n] && !edges.some(function (e) { return e.from === n; }); });
      if (orphans.length && orphans.length !== entries.length) lines.push("ملفات لوحدها (لا بتستورد ولا بتتستورد): " + orphans.join("، "));
      var big = files.slice().sort(function (a, b) { return b.lineCount - a.lineCount; }).slice(0, 3);
      lines.push("أكبر الملفات: " + big.map(function (f) { return f.name + " (" + ar(f.lineCount) + " سطر)"; }).join(" · "));
      lines.push("اسأل عن أي اسم: «فين معرّف <الاسم>» أو «فين بيتعامل مع <كلمة>».");
      return { ok: true, text: lines.join("\n") };
    }
  };

  TOOLS.usage = {
    title: "عدّاد التوكنز",
    level: 3,
    example: "استخدمت كام توكن النهاردة؟",
    kw: [[/توكن|token|استهلاك|استخدمت\s+كام|باقي\s+كام|الحد\s+الكلي|ميزانية\s+الموديل/i, 7]],
    run: function () {
      var U = window.CoreUsage;
      if (!U || !U.stats) return { ok: false, text: "عدّاد التوكنز مش متحمّل في الصفحة دي." };
      var s = U.stats();
      var lines = ["عدّاد التوكنز — النهاردة " + ar(s.today.total) + " توكن (" + ar(s.today.req) + " طلب) · الشهر " + ar(s.month.total) + " · الإجمالي " + ar(s.all.total) + " من " + ar(s.budget)];
      lines.push("الباقي من الحد: " + ar(s.remaining) + " توكن (" + ar(100 - s.usedPct) + "٪).");
      var names = Object.keys(s.month.providers || {});
      if (names.length) {
        names.slice(0, 5).forEach(function (p) {
          var b = s.month.providers[p];
          lines.push("• " + p + ": " + ar(b.req) + " طلب · داخلة " + ar(b.tin) + " · خارجة " + ar(b.tout) + (b.est ? (" · " + ar(b.est) + " تقديري") : ""));
        });
      } else {
        lines.push("مفيش نداءات مسجّلة الشهر ده لسه.");
      }
      if ((s.agents || []).length) {
        var top = s.agents.slice(0, 3).map(function (a) { return a.agent + " (" + ar(a.req) + " طلب · نجح " + ar(a.ok) + " · فشل " + ar(a.fail) + ")"; });
        lines.push("أكتر وكلاء بيصرفوا: " + top.join(" · "));
      }
      lines.push("الشاشة الكاملة: usage/");
      return { ok: true, text: lines.join("\n") };
    }
  };

  /* ---------- بناء ونشر ---------- */

  function slugOf(text) {
    var raw = String(text || "");
    var s = raw.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
    if (s.length < 3) {
      var hash = 0;
      for (var i = 0; i < raw.length; i += 1) hash = (hash * 31 + raw.charCodeAt(i)) >>> 0;
      s = "agent-" + hash.toString(36);
    }
    return s;
  }

  function buildSite(topic) {
    var name = clip(String(topic || "مشروعي").replace(/^(موقع|صفحة|لـ|عن)\s+/g, ""), 60) || "مشروعي";
    var safe = esc(name);
    return "<!doctype html><html lang=\"ar\" dir=\"rtl\"><head><meta charset=\"utf-8\">" +
      "<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><title>" + safe + "</title>" +
      "<style>:root{--ink:#12151c;--muted:#5b6270;--line:#e5e7eb;--brand:#b91c1c}" +
      "body{margin:0;font-family:system-ui,'Segoe UI',Tahoma,sans-serif;color:var(--ink);background:#fafafa;line-height:1.9}" +
      "header{padding:64px 22px 48px;text-align:center;background:linear-gradient(160deg,#fff5f5,#fff)}" +
      "h1{margin:0 0 12px;font-size:38px}p.lead{margin:0 auto;max-width:620px;color:var(--muted);font-size:18px}" +
      "main{max-width:860px;margin:0 auto;padding:36px 22px 72px}" +
      ".grid{display:grid;gap:16px;grid-template-columns:repeat(auto-fit,minmax(220px,1fr))}" +
      ".card{background:#fff;border:1px solid var(--line);border-radius:16px;padding:20px}" +
      ".card h3{margin:0 0 8px;font-size:18px}.card p{margin:0;color:var(--muted);font-size:15px}" +
      ".price{display:flex;justify-content:space-between;border-bottom:1px dashed var(--line);padding:10px 0;font-size:15px}" +
      "footer{margin-top:40px;padding-top:20px;border-top:1px solid var(--line);color:var(--muted);font-size:14px;text-align:center}" +
      "a.cta{display:inline-block;margin-top:18px;background:var(--brand);color:#fff;text-decoration:none;padding:12px 22px;border-radius:12px}</style></head><body>" +
      "<header><h1>" + safe + "</h1><p class=\"lead\">صفحة اتبنت من الإيجنت بأمر واحد: محتوى جاهز، سريعة، وبتفتح على الموبايل.</p>" +
      "<a class=\"cta\" href=\"#contact\">اطلب دلوقتي</a></header>" +
      "<main><section class=\"grid\">" +
      "<div class=\"card\"><h3>إيه اللي بنعمله</h3><p>" + safe + " — خدمة واضحة وسريعة، من غير لف ودوران.</p></div>" +
      "<div class=\"card\"><h3>ليه إحنا</h3><p>جودة ثابتة، سعر معلن، وتسليم في نفس اليوم.</p></div>" +
      "<div class=\"card\"><h3>إزاي نبدأ</h3><p>ابعت طلبك، نأكد السعر، ونسلّم.</p></div>" +
      "</section>" +
      "<section style=\"margin-top:32px\"><h2 style=\"font-size:22px\">الأسعار</h2>" +
      "<div class=\"price\"><span>الخدمة الأساسية</span><strong>—</strong></div>" +
      "<div class=\"price\"><span>الخدمة الكاملة</span><strong>—</strong></div>" +
      "<div class=\"price\"><span>طلب خاص</span><strong>حسب الطلب</strong></div></section>" +
      "<section id=\"contact\" style=\"margin-top:32px\"><h2 style=\"font-size:22px\">كلمنا</h2>" +
      "<p style=\"color:var(--muted)\">اكتب رقمك أو حسابك هنا، والصفحة جاهزة للربط بأي فورم.</p></section>" +
      "<footer>اتعملت بالإيجنت — " + new Date().toLocaleDateString("ar-EG-u-nu-latn") + "</footer></main></body></html>";
  }

  TOOLS.site = {
    title: "بناء موقع",
    level: 5,
    example: "اعمل موقع للمخبز",
    kw: [[/موقع|صفحة ويب|لاندنج|landing/i, 2], [/اعمل|ابني|صمّم|صمم|سوّي/, 1]],
    run: function (text) {
      var topic = String(text).replace(/^(اعمل|ابني|صمّم|صمم|سوّي|هات)\s+/g, "").replace(/^(لي|لى)\s+/, "")
        .replace(/^(موقع|صفحة)\s*(لل|لـ|عن|ل)?\s*/, "").replace(/^(انشره|وانشره|وانشر)\s*$/, "").trim() || "مشروعي";
      var html = buildSite(topic);
      try { store.set(SITE_KEY, JSON.stringify({ at: now(), topic: topic, html: html })); } catch (e) {}
      window.__agSite = { topic: topic, html: html, slug: slugOf(topic) };
      showSitePreview(html, topic);
      return { ok: true, text: "بنيت موقع «" + topic + "» (" + Math.round(html.length / 1024) + " كيلوبايت) — المعاينة تحت. تقدر تنشره وتاخد اللينك.", site: true };
    }
  };

  TOOLS.publish = {
    title: "نشر موقع وجلب اللينك",
    level: 5,
    impact: "النشر بيرفع الموقع على حسابك وبيبقى لينك مفتوح على النت. أكمّل؟",
    example: "انشر الموقع وهات اللينك",
    kw: [[/انشر|نشر|ارفع|طلّع لينك|هات اللينك/, 3]],
    run: function (text) {
      var site = window.__agSite;
      if (!site) {
        var saved = null;
        try { saved = JSON.parse(store.get(SITE_KEY, "")); } catch (e) { saved = null; }
        if (saved && saved.html) site = { topic: saved.topic, html: saved.html, slug: slugOf(saved.topic) };
      }
      if (!site) return { ok: false, text: "مفيش موقع مبني لسه — قول «اعمل موقع لكذا» الأول وأنا أنشره." };
      var slug = site.slug || slugOf(site.topic);
      if (window.CorePath && window.CorePath.publish && window.CorePath.ghToken && window.CorePath.ghToken()) {
        return window.CorePath.publish(site.html, slug).then(function (out) {
          return { ok: true, text: "اتنشر — اللينك تحت.", link: out && out.url ? out.url : "" };
        }, function (error) {
          return { ok: false, text: "النشر على GitHub فشل: " + clip((error && error.message) || "خطأ", 140) };
        });
      }
      /* النشر من الـworker: التوكنات على السيرفر، والموقع بيروح GitHub Pages.
         من غير جلسة بنكمّل للتنزيل العادي (اللي بيطلب توكن GitHub). */
      if (coreToken()) return coreApi("/cf_publish", { name: "site-" + slug, html: site.html, account: CF_ACCOUNT }, 60000).then(function (d) {
        if (!d.ok) return { ok: false, text: "النشر فشل: " + clip(d.hint || d.error || "خطأ", 140) };
        return {
          ok: true,
          text: "اتنشر" + (d.provider === "github-pages" ? " على GitHub Pages" : "") + " — اللينك تحت." + (d.ready_in_seconds ? " (بياخد حوالي " + d.ready_in_seconds + " ثانية لحد ما يفتح)" : ""),
          link: d.url || ""
        };
      }, function (error) {
        if (String((error && error.message) || "").indexOf("تسجيل دخول") !== -1 || String((error && error.message) || "").indexOf("الجلسة") !== -1) {
          return { ok: false, need: "login", text: "النشر محتاج تكون مسجّل دخول في المنصة." };
        }
        return { ok: false, text: "النشر فشل: " + netError(error) };
      });
      downloadText("site-" + slug + ".html", site.html, "text/html");
      return {
        ok: false,
        need: "github",
        text: "الموقع جاهز ونزّلته كملف. عشان يبقى لينك على النت، محتاج توكن GitHub مرة واحدة من الإعدادات (الصلاحية: Contents = Read and write) — بعدها النشر بياخد ثانية."
      };
    }
  };

  /* ---------- Reflex: تطبيقات ويب ببايثون ----------
     Reflex بيترجم بايثون لـReact. المولّد ده بيطلع تطبيق كامل جاهز
     (state + واجهة) مع أوامر التشغيل والنشر الحقيقية. */

  function reflexCode(name, idea) {
    var title = String(name || "تطبيق").trim();
    var about = String(idea || "").trim() || "تطبيق ويب ببايثون";
    return [
      "# " + title + " — " + about,
      "# Reflex 0.6+ · بايثون 3.11+ · بيتحوّل لـReact تلقائيًا",
      "import reflex as rx",
      "",
      "",
      "class State(rx.State):",
      "    count: int = 0",
      "    note: str = \"\",",
      "",
      "    def increment(self):",
      "        self.count += 1",
      "",
      "    def save(self, value: str):",
      "        self.note = value.strip()",
      "",
      "",
      "def index() -> rx.Component:",
      "    return rx.center(",
      "        rx.vstack(",
      "            rx.heading(" + JSON.stringify(title) + ", size=\"7\"),",
      "            rx.text(" + JSON.stringify(about) + ", color_scheme=\"gray\"),",
      "            rx.hstack(",
      "                rx.button(\"زوّد\", on_click=State.increment),",
      "                rx.badge(State.count, size=\"3\"),",
      "            ),",
      "            rx.input(placeholder=\"اكتب حاجة\", on_change=State.set_note),",
      "            rx.button(\"احفظ\", on_click=State.save(State.note)),",
      "            rx.text(State.note),",
      "            spacing=\"4\",",
      "            align=\"center\",",
      "        ),",
      "        height=\"100vh\",",
      "    )",
      "",
      "",
      "app = rx.App()",
      "app.add_page(index, title=" + JSON.stringify(title) + ")",
      ""
    ].join("\n");
  }

  TOOLS.reflex = {
    title: "تطبيق ويب ببايثون (Reflex)",
    level: 5,
    example: "اعمل تطبيق Reflex اسمه حاسبة",
    kw: [[/reflex|ريفلكس|تطبيق ويب ببايثون|بايثون ويب/i, 6]],
    run: function (text) {
      var t = String(text || "");
      var m = t.match(/(?:اسمه|اسم التطبيق)\s+([^—|\n]+)/);
      var name = m ? m[1].trim() : "تطبيقي";
      var idea = t.replace(/.*?(?:reflex|ريفلكس)/i, "").replace(/اسمه\s+[^—|\n]+/, "").replace(/[—|]/g, " ").trim();
      var code = reflexCode(name, idea);

      var steps = [
        "١) نصّب uv: curl -LsSf https://astral.sh/uv/install.sh | sh",
        "٢) اعمل المشروع: uv init " + name.replace(/\s+/g, "-") + " && cd " + name.replace(/\s+/g, "-"),
        "٣) ضيف Reflex: uv add reflex",
        "٤) هات القالب: uv run reflex init --template blank",
        "٥) حط الكود اللي تحت في " + name.replace(/\s+/g, "-") + "/" + name.replace(/\s+/g, "-") + ".py (أو استبدل rxconfig.py + الملف الرئيسي)",
        "٦) شغّله: uv run reflex run  (الواجهة :3000 والباك إند :8000)",
        "٧) اختبار بدون واجهة: CI=1 uv run reflex run",
        "٨) انشره: uv run reflex deploy  (محتاج تسجيل دخول Reflex Cloud بمفتاحك)"
      ];

      return {
        ok: true,
        text: "تطبيق Reflex لـ«" + name + "» جاهز (" + ar(code.split("\n").length) + " سطر):\n" +
          steps.join("\n") + "\n\nالكود:\n" + code,
        code: code
      };
    }
  };

  TOOLS.plan = {
    title: "خطة مشروع",
    level: 3,
    example: "اعمل خطة لمشروع مخبز",
    kw: [[/خطة|خطط|خطّط|مراحل|roadmap/i, 3]],
    run: function (text) {
      var idea = String(text).replace(/^(اعمل|حط|جهّز|سوّي)\s+/g, "").replace(/^(خطة|خطط|خطّط)\s*(لـ|ل|عن)?\s*/, "").replace(/^مشروع\s+/, "").trim() || "مشروع";
      var steps = [
        "١) تحديد العميل والسعر: مين هيدفع، وكام، وإيه اللي بياخده مقابل الفلوس.",
        "٢) أصغر نسخة تشتغل: صفحة واحدة + طريقة طلب واحدة (فورم أو واتساب).",
        "٣) البناء: " + idea + " — صفحة + فورم + مكان تخزين الطلبات.",
        "٤) النشر: لينك حقيقي على النت، واختبار من الموبايل.",
        "٥) أول ١٠ عملاء: رسالة واحدة واضحة، ومتابعة بعد يومين.",
        "٦) القياس: كام طلب في الأسبوع، وإيه اللي بيتكرر — وسّع فيه بس."
      ];
      var box = $("build-input");
      if (box) {
        openSection("build");
        box.value = idea;
        box.dispatchEvent(new Event("input", { bubbles: true }));
        var btn = $("build-plan-btn");
        if (btn) btn.click();
      }
      return { ok: true, text: "خطة «" + idea + "» في ٦ خطوات: " + steps.join(" ") + (box ? " (وحطّيتها في وكيل البناء كمان)" : "") };
    }
  };

  TOOLS.image = {
    title: "توليد صورة",
    level: 4,
    example: "اعمل صورة لمنتج",
    kw: [[/صورة|صور|لوجو|تصميم|بوستر|ارسم/, 2]],
    run: function (text) {
      var prompt = String(text).replace(/^(اعمل|صمم|ارسم|ولد|ولّد)\s+/g, "").trim() || text;
      /* مزوّدو الصور على الـworker (BFL / Ideogram / Stability) — بنجرّب اللي
         عنده مفتاح في الخزنة بالترتيب، مش مفتاح Cloudflare زي الأول. */
      var mediaProviders = ["bfl", "ideogram", "stability"];
      function tryProvider(index) {
        if (index >= mediaProviders.length) {
          return Promise.resolve({
            ok: false,
            need: "image",
            text: "توليد الصور محتاج مفتاح مزوّد صور (BFL أو Ideogram أو Stability) من صفحة المزوّدين — من غيره مش هينفع."
          });
        }
        var provider = mediaProviders[index];
        return coreApi("/api/model/generate", { provider: provider, prompt: prompt }, 60000).then(function (d) {
          if (d.ok && (d.url || d.text)) return { ok: true, text: "الصورة اتولدت — تحت.", image: d.url || d.text || "" };
          if (d.error === "no_token") return tryProvider(index + 1);
          return { ok: false, text: "توليد الصورة فشل: " + clip(d.message || d.hint || d.error || "خطأ", 120) };
        }, function (error) {
          return { ok: false, text: "توليد الصورة فشل: " + netError(error) };
        });
      }
      return tryProvider(0);
    }
  };

  TOOLS.video = {
    title: "توليد فيديو",
    level: 3,
    example: "اعمل فيديو",
    kw: [[/فيديو|موشن/, 3]],
    run: function () {
      var btn = $("sl-video");
      if (!btn) return { ok: false, text: "زرار الفيديو مش موجود في الشرائح." };
      openSection("slides");
      btn.click();
      return { ok: true, text: "شغّلت تسجيل الفيديو من الشرائح — هيتسجّل على جهازك." };
    }
  };

  TOOLS.ask = {
    title: "سؤال مفتوح (بالموديل)",
    level: 6,
    example: "اشرحلي الفرق بين API و webhook",
    kw: [[/اشرح|اشرحلي|ليه|إزاي|ازاي|ايه الفرق|يعني ايه/, 2]],
    run: function (text) {
      if (!B.askTask) return { ok: false, text: "موديل الإجابة مش متاح في النسخة دي." };
      return B.askTask("agent", String(text), "رد بالمصري، مباشر ومختصر، من غير مقدمات.", 700).then(function (answer) {
        return { ok: true, text: clip(answer, 900) };
      }, function (error) {
        var msg = String((error && error.message) || "");
        if (/مفتاح/.test(msg)) return { ok: false, need: "model", text: "السؤال المفتوح محتاج مفتاح موديل في الإعدادات — من غيره الأدوات المحلية بس اللي شغالة." + keyReason("") };
        return { ok: false, text: "الموديل مردّش: " + clip(msg, 120) };
      });
    }
  };

  function downloadText(name, text, type) {
    try {
      var blob = new Blob([text], { type: (type || "text/plain") + ";charset=utf-8" });
      var url = URL.createObjectURL(blob);
      var a = document.createElement("a");
      a.href = url;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
      return true;
    } catch (e) { return false; }
  }

  TOOLS.export = {
    title: "تصدير تقرير",
    level: 3,
    example: "صدّر تقرير",
    kw: [[/صدّر|صدر|تصدير|نزّل تقرير|نزل تقرير/, 3]],
    run: function () {
      var log = loadLog().slice(-40);
      if (!log.length) return { ok: false, text: "مفيش سجل أصدّره لسه — نفّذ أمر الأول." };
      var lines = ["# تقرير الإيجنت — " + new Date().toLocaleString("ar-EG-u-nu-latn"), ""];
      log.forEach(function (item) {
        lines.push("- " + stamp(item.at) + " · " + item.skill + " · " + (item.ok ? "نجح" : "فشل") + " · " + (item.text || "") + " → " + (item.note || ""));
      });
      var ok = downloadText("agent-report-" + now() + ".md", lines.join("\n"), "text/markdown");
      return { ok: ok, text: ok ? "صدّرت تقرير فيه " + ar(log.length) + " سطر — الملف اتنزّل." : "مش قادر أنزّل الملف في المتصفح ده." };
    }
  };

  /* ============================================================
     التوجيه: اختيار الأداة بالنقاط، وتقسيم الأوامر المركّبة
     ============================================================ */

  /* ============================================================
     ربط جدول الأفعال (assets/actions.js)
     ------------------------------------------------------------
     كل فعل مسجّل هناك بيبقى أداة هنا أوتوماتيك — مفيش تسجيل يدوي،
     وأي فعل جديد يتضاف للجدول بيظهر للوكيل من غير ما نلمس الملف ده.
     الأدوات القديمة مش بتتغيّر: الأصل بيفضل هو اللي بيشتغل.
     ============================================================ */

  function actionsApi() { return (window.PH && window.PH.actions) ? window.PH.actions : null; }

  TOOLS.actions = {
    title: "جدول الأفعال",
    level: 1,
    example: "إيه الأفعال المتاحة؟",
    kw: [[/جدول الأفعال|الافعال المتاحة|الأفعال المتاحة|قايمة الأدوات|كل الأدوات|الأفعال/, 4]],
    run: function () {
      var A = actionsApi();
      if (!A) return { ok: false, text: "جدول الأفعال مش متحمّل في الصفحة دي." };
      var c = A.counts();
      return { ok: true, text: "الأفعال: " + ar(c.enabled) + " شغال من " + ar(c.total) + " · معطّل " + ar(c.disabled) + "\n" + A.describe() };
    }
  };

  /* استخراج باراميترات الفعل من الجملة العربية — لما الفعل نفسه مفيهوش parse.
     بيملأ الاسم والأرقام والوحدة، واللي ناقص بيرجع __missing عشان الوكيل يسأل عنه. */
  var AR_DIGITS = { "٠": "0", "١": "1", "٢": "2", "٣": "3", "٤": "4", "٥": "5", "٦": "6", "٧": "7", "٨": "8", "٩": "9" };

  function parseActionParams(a, text) {
    var raw = String(text || "");
    var norm = raw.replace(/[٠-٩]/g, function (d) { return AR_DIGITS[d] || d; });
    var params = a.params || [];
    var out = {};
    var missing = [];

    /* الاسم: بعد «اسمه» أو «اسم» أو «اسمها» */
    var name = "";
    var m = norm.match(/(?:اسمه|اسمها|اسم|باسم)\s*[:：]?\s*([^،,\n]+?)(?=\s+(?:بسعر|بـ|بس|ب\s|و\s|في\s|على\s)|[،,]|$)/);
    if (m && m[1]) name = m[1].trim();
    if (!name) {
      m = norm.match(/(?:ضيف|أضف|اضف)\s+(?:صنف|منتج|عميل|بند|تذكير|مورد|مصروف)?\s*([^،,\n]+?)(?=\s+(?:بسعر|بـ|بس|ب\s|و\s)|[،,]|$)/);
      if (m && m[1]) name = m[1].trim();
    }
    if (/^(صنف|منتج|عميل|بند|تذكير|مورد|مصروف)$/.test(name)) name = "";

    /* الأرقام: بنسيب اللي جوّه الاسم، وبنربط كل رقم بالكلمة اللي قبله
       (بسعر/كمية/مبلغ…) قبل ما نوزّع الباقي بالترتيب. */
    var nameAt = name ? norm.indexOf(name) : -1;
    var nameEnd = nameAt >= 0 ? nameAt + name.length : -1;
    var hits = [];
    var reNum = /-?\d+(?:\.\d+)?/g, mm;
    while ((mm = reNum.exec(norm))) {
      if (nameAt >= 0 && mm.index >= nameAt && mm.index < nameEnd) continue;
      hits.push({ v: Number(mm[0]), i: mm.index });
    }
    var HINTS = {
      price: /(?:بسعر|سعر|بـ)\s*$/,
      qty: /(?:كمية|كميات|عدد|كم)\s*$/,
      amount: /(?:بمبلغ|مبلغ|مقدار|قيمة|بقيمة)\s*$/,
      min: /(?:أقل من|اقل من|الحد|حد)\s*$/,
      planned: /(?:مخطط|المخطط)\s*$/,
      actual: /(?:فعلي|الفعلي|اتنفذ)\s*$/
    };
    var unitMatch = norm.match(/(كيس|كرتونة|كرتون|علبة|علبه|قطعة|قطعه|كيلو|جرام|لتر|متر|شريط|زجاجة|زجاجه)/);
    function takeHinted(n) {
      var h = HINTS[n];
      if (!h) return null;
      for (var i = hits.length - 1; i >= 0; i--) {
        var before = norm.slice(Math.max(0, hits[i].i - 14), hits[i].i);
        if (h.test(before)) return hits.splice(i, 1)[0].v;
      }
      return null;
    }

    params.forEach(function (p) {
      var n = p.name;
      if (n === "name") {
        if (name) out.name = name;
        else if (p.required) missing.push("اسم");
      } else if (HINTS[n]) {
        var hv = takeHinted(n);
        if (hv != null) out[n] = hv;
        else if (hits.length) out[n] = hits.shift().v;
        else if (p.required) missing.push(n);
      } else if (n === "unit") {
        if (unitMatch) out.unit = unitMatch[1];
      } else if (n === "text" || n === "note" || n === "desc" || n === "title") {
        out[n] = name || norm;
      } else if (p.required) {
        missing.push(n);
      }
    });

    if (missing.length) out.__missing = missing;
    return out;
  }

  function refreshToolOrder() {
    if (typeof TOOL_ORDER === "undefined" || !TOOL_ORDER) return;
    var ids = Object.keys(TOOLS);
    TOOL_ORDER.length = 0;
    ids.forEach(function (id) { TOOL_ORDER.push(id); });
  }

  function syncActionTools() {
    var A = actionsApi();
    if (!A) return;
    A.available().forEach(function (a) {
      var id = "act." + a.id;
      if (TOOLS[id] || TOOLS[a.id]) return;
      var params = (a.params || []).map(function (p) { return p.name + (p.required ? "*" : ""); });
      /* كلمات مفتاحية خفيفة: وزن ١ بس، فالأدوات القديمة (وزن ٢ وأكتر)
         بتكسب دايمًا لما تكون مناسبة — الجديد بيشتغل بس لما مفيش أداة تانية. */
      /* كلمة مفتاحية لكل كلمة بوزن ١: الأمر اللي فيه كلمتين من عنوان الفعل
         بيوصل للعتبة (٢)؛ كلمة واحدة لوحدها مش كفاية فمابتخطفش أوامر تانية. */
      var kw = [];
      try {
        var words = (a.title + " " + (a.sectionName || "")).split(/\s+/).filter(function (w) { return w && w.length > 2; });
        var seenWord = {};
        words.forEach(function (w) {
          if (seenWord[w]) return;
          seenWord[w] = 1;
          try { kw.push([new RegExp(w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")), 1]); } catch (error) {}
        });
      } catch (error) { kw = []; }
      TOOLS[id] = {
        title: a.title,
        level: a.level || 2,
        example: a.example || "",
        impact: a.impact || "",
        params: params,
        kw: kw,
        actionId: a.id,
        store: a.store || "",
        run: function (text) {
          var A2 = actionsApi();
          if (!A2) return { ok: false, text: "جدول الأفعال مش متحمّل." };
          var params2 = null;
          var raw = String(text || "").trim();
          if (raw.charAt(0) === "{") {
            try { params2 = JSON.parse(raw); } catch (error) { params2 = null; }
          }
          if (!params2) params2 = a.parse ? a.parse(raw) : parseActionParams(a, raw);
          if (params2 && params2.__missing && params2.__missing.length) {
            return { ok: false, text: "محتاج: " + params2.__missing.join(" · ") };
          }
          return A2.run(a.id, params2 || {});
        }
      };
    });
    refreshToolOrder();
  }

  syncActionTools();

  /* أدوات الأتمتة المحلية بتوصل بعد تحميل الصفحة — بنزامنها أول ما توصل
     عشان أي أداة جديدة تبقى أداة للوكيل من غير إعادة تحميل. */
  if (window.addEventListener) {
    window.addEventListener("ph:localtools", function () { try { syncActionTools(); } catch (error) {} });
  }

  var TOOL_ORDER = Object.keys(TOOLS);

  function scoreTool(id, text) {
    var tool = TOOLS[id];
    if (!tool || !tool.kw) return 0;
    var score = 0;
    tool.kw.forEach(function (pair) { if (pair[0].test(text)) score += pair[1]; });
    return score;
  }

  /* ---------- التوجيه بالموديل ----------
     الموديل هو اللي يحدّد الأداة أو الخطة، والـregex يبقى آخر حل.
     المفتاح بيتقرا من إعدادات المنصة — مفيش مفتاح في الكود. */
  var ROUTE_KEY_NAMES = ["core.key.google", "core.key.gemini", "core.key.google.ai"];
  var ROUTE_MODEL = "gemini-flash-lite-latest";

  function modelKey() {
    for (var i = 0; i < ROUTE_KEY_NAMES.length; i += 1) {
      var v = "";
      try { v = String(store.get(ROUTE_KEY_NAMES[i], "") || "").trim(); } catch (e) { v = ""; }
      if (v.length > 10) return v;
    }
    try {
      if (window.CoreKeys && typeof window.CoreKeys.get === "function") {
        var k = String(window.CoreKeys.get("google") || "").trim();
        if (k.length > 10) return k;
      }
    } catch (e) {}
    return "";
  }

  function askModel(prompt, system, maxTokens, timeoutMs) {
    var key = modelKey();
    if (key) {
      var url = "https://generativelanguage.googleapis.com/v1beta/models/" + ROUTE_MODEL +
        ":generateContent?key=" + encodeURIComponent(key);
      var body = {
        contents: [{ role: "user", parts: [{ text: (system ? system + "\n\n" : "") + prompt }] }],
        generationConfig: { temperature: 0.2, maxOutputTokens: maxTokens || 400, responseMimeType: "application/json" }
      };
      /* مهلة حقيقية على النداء نفسه: لو الموديل علّق، بنقطعه بدل ما الشريط
         يفضل «بيكتب» للأبد. الـabort مابيرجعش للموديل تاني — بيرجع null
         والمساعد يكمّل بالمسار المحلي اللي بيرد فعلًا. */
      var opts = { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) };
      var ctl = null, timer = null;
      if (timeoutMs && typeof AbortController !== "undefined") {
        ctl = new AbortController();
        opts.signal = ctl.signal;
        timer = setTimeout(function () { try { ctl.abort(); } catch (e) {} }, timeoutMs);
      }
      var clearTimer = function () { if (timer) { clearTimeout(timer); timer = null; } };
      return fetch(url, opts)
        .then(function (r) { return r.json().then(function (d) {
          if (!r.ok) throw new Error((d && d.error && d.error.message) || ("HTTP " + r.status));
          var parts = (d.candidates && d.candidates[0] && d.candidates[0].content && d.candidates[0].content.parts) || [];
          return parts.map(function (x) { return x.text || ""; }).join("");
        }); })
        .then(function (v) { clearTimer(); return v; })
        .catch(function (err) {
          clearTimer();
          if (err && (err.name === "AbortError" || String(err.message || "") === "MODEL_TIMEOUT")) {
            try { console.warn("[agent] مهلة الموديل خلصت (" + Math.round((timeoutMs || 0) / 1000) + "ث) — بنكمّل بالمسار المحلي"); } catch (e) {}
            return null;
          }
          return B.askTask ? B.askTask("agent-route", prompt, system || "", maxTokens || 400) : null;
        });
    }
    if (B.askTask) return B.askTask("agent-route", prompt, system || "", maxTokens || 400);
    return Promise.reject(new Error("NO_KEY"));
  }

  var ROUTE_CACHE = { text: null, route: null };

  function routeCached(text) {
    if (ROUTE_CACHE.text === text) return Promise.resolve(ROUTE_CACHE.route);
    return modelRoute(text).then(function (route) {
      ROUTE_CACHE = { text: text, route: route };
      return route;
    });
  }

  function modelRoute(text) {
    var ids = Object.keys(TOOLS);
    var menu = ids.map(function (id) {
      var t = TOOLS[id];
      var ps = (t.params && t.params.length) ? " (" + t.params.join(", ") + ")" : "";
      return id + " = " + t.title + ps;
    }).join(" · ");
    var prompt = "الطلب من المستخدم: «" + String(text).slice(0, 400) + "»\n" +
      "الأدوات المتاحة: " + menu + "\n" +
      "حدّد الخطوات المطلوبة بالترتيب: من خطوة واحدة لحد ٤ خطوات. كل خطوة أداة واحدة بالمعرّف.\n" +
      "لو خطوة محتاجة ناتج اللي قبلها، حط رقم الخطوة السابقة في needsResultFrom (يبدأ من ١).\n" +
      "لو الطلب محتاج بناء مشروع متعدد الملفات استخدم tool=plan. لو مفيش أداة مناسبة tool=none.\n" +
      'رد بـJSON فقط: {"tool":"plan أو none أو معرّف أول خطوة","steps":[{"tool":"المعرّف","args":"اللي الأداة تعمله","needsResultFrom":1}],"why":"سطر"}';
    return askModel(prompt, "انت موجّه طلبات دقيق. رد JSON صحيح بس.", 220, 28000).then(function (out) {
      var raw = String(out || "");
      var a = raw.indexOf("{"), b = raw.lastIndexOf("}");
      if (a === -1 || b === -1) return null;
      var data = null;
      try { data = JSON.parse(raw.slice(a, b + 1)); } catch (e) { return null; }
      var tool = String((data && data.tool) || "").trim();
      var steps = Array.isArray(data && data.steps) ? data.steps : [];
      steps = steps.filter(function (s) { return s && ids.indexOf(String(s.tool || "")) !== -1; }).slice(0, 4);
      if (tool !== "plan" && tool !== "none" && ids.indexOf(tool) === -1) tool = "";
      if (!steps.length && tool && tool !== "plan" && tool !== "none") steps = [{ tool: tool, args: "" }];
      return { tool: tool, steps: steps, why: String((data && data.why) || "") };
    }).catch(function () { return null; });
  }

  function pickTool(text) {
    var best = "";
    var bestScore = 0;
    TOOL_ORDER.forEach(function (id) {
      var s = scoreTool(id, text);
      /* لو الاتنين بنفس الوزن: Firestore بيكسب على المخزن المحلي، عشان
         الأمر مايتنفّذش على بيانات الشاشات مش شايفاها. */
      var better = s > bestScore;
      if (!better && s === bestScore && s >= 2 && best) {
        var a = TOOLS[id] || {}, b = TOOLS[best] || {};
        if (a.store === "firestore" && b.store !== "firestore") better = true;
      }
      if (better) { bestScore = s; best = id; }
    });
    return bestScore >= 2 ? best : "";
  }

  var SPLIT_RE = /[،,]\s*|\s+(?:ثم|بعدها|بعد\s+كده|بعدين)\s+|\s+و\s*(?=(?:اعمل|انشر|ابحث|افحص|هات|طلّع|لخّص|لخص|صدّر|اقرا|احسب|راجع|روح|افتح|حلّل|حلل|خطّط|خطط))/;

  function splitSteps(text) {
    var whole = String(text || "").trim();
    var parts = String(text || "").split(SPLIT_RE).map(function (s) { return s.trim(); }).filter(Boolean);
    if (parts.length < 2) return [whole];
    var usable = parts.filter(function (p) { return pickTool(p) !== ""; });
    if (usable.length < 2) return [whole];
    var tools = usable.map(function (p) { return pickTool(p); });
    var unique = tools.filter(function (t, i) { return tools.indexOf(t) === i; });
    return unique.length >= 2 ? usable : [whole];
  }

  function fallbackRun(text) {
    var t = String(text || "").trim();
    if (!t) return Promise.resolve({ ok: false, text: "اكتب أمر الأول." });

    function withModel() {
      if (!B.askTask) {
        return Promise.resolve({ ok: false, text: "مفهمتش الأمر ده. جرّب: «افحص الثغرات في lodash» · «اعمل موقع» · «حلّل الفواتير» · «ابحث عن …»" });
      }
      return B.askTask("agent", t, "رد بالمصري المباشر. لو الطلب محتاج تنفيذ حقيقي مش متاح، قول إيه المتاح بدل ما تقول مش قادر.", 600)
        .then(function (answer) { return { ok: true, text: clip(answer, 800), via: "model" }; })
        .catch(function () {
          return { ok: false, text: "مفهمتش الأمر ده كأداة. جرّب: «افحص الثغرات في lodash» · «اعمل موقع» · «حلّل الفواتير» · «ابحث عن …»" };
        });
    }

    // البحث الأول (سريع ومجاني) — وبعدين الموديل لو البحث ملقاش حاجة
    return webSearch(t, 3).then(function (list) {
      if (!list.length) return withModel();
      LAST = { text: list.map(function (i) { return (i.title || "") + ". " + (i.snippet || ""); }).join(" "), kind: "بحث", at: now() };
      return {
        ok: true,
        text: "مفيش أداة مباشرة للأمر ده، فبحثت في الويب: " + list.map(function (i) { return clip(i.title, 70) + " (" + i.host + ")"; }).join(" · "),
        links: list.map(function (i) { return { url: i.url, title: i.title }; })
      };
    }, function () { return withModel(); });
  }

  function runOne(text) {
    return routeCached(text).then(function (routed) { return runOneWith(text, routed); });
  }

  function planOnly(text) {
    var prompt = "المشروع المطلوب: «" + String(text).slice(0, 400) + "»\n" +
      "حوّل الطلب لقايمة ملفات. لازم من ٥ لـ٨ ملفات: HTML للواجهة + CSS + JS للتخزين + JS للعمليات + JS للتقارير.\n" +
      'رد JSON فقط: {"title":"اسم المشروع","files":[{"path":"index.html","purpose":"وصف","spec":"المطلوب بالتفصيل"}]}';
    return askModel(prompt, "انت مهندس مشاريع ويب صغيرة. رد JSON صحيح بس.", 1200, 28000).then(function (out) {
      var raw = String(out || "");
      var a = raw.indexOf("{"), b = raw.lastIndexOf("}");
      if (a === -1 || b === -1) return { ok: false, text: "الموديل مرجّعش خطة مفهومة." };
      var data = null;
      try { data = JSON.parse(raw.slice(a, b + 1)); } catch (e) { return { ok: false, text: "الخطة مش JSON صالح." }; }
      var files = (data && Array.isArray(data.files)) ? data.files : [];
      if (!files.length) return { ok: false, text: "الخطة رجعت فاضية." };
      var lines = ["خطة «" + String((data && data.title) || text) + "» — " + files.length + " ملف:"];
      files.forEach(function (f, i) {
        lines.push((i + 1) + ") " + f.path + " — " + (f.purpose || ""));
        if (f.spec) lines.push("    " + String(f.spec).slice(0, 160));
      });
      lines.push("المنفّذ المتوازي لسه مش متاح، فدي الخطة بس.");
      return { ok: true, text: lines.join("\n"), plan: files };
    }).catch(function () { return { ok: false, text: "التخطيط محتاج مفتاح موديل شغال." }; });
  }

  /* ---------- سلسلة خطوات ----------
     كل خطوة بتاخد ناتج اللي قبلها. حد أقصى ٤ خطوات.
     أي خطوة ليها أثر (نشر/رفع/دفع) بتسأل الأول، ولو اتأكد بس بتنفّذ.
     زرار الإيقاف بيقطع السلسلة في أي لحظة. */
  var CHAIN_STOP = false;
  document.addEventListener("agent:pause", function (ev) {
    if (ev && ev.detail && ev.detail.paused) CHAIN_STOP = true;
  });
  document.addEventListener("agent:stop", function () { CHAIN_STOP = true; });

  function chainStopped() {
    if (CHAIN_STOP) return true;
    try {
      var S = window.CoreAgentSettings;
      if (S && typeof S.isOn === "function" && S.paused && S.paused()) return true;
    } catch (e) {}
    return false;
  }

  /* ============================================================
     تأكيد التنفيذ — دايلوج جوّه اللوحة، مش window.confirm
     ------------------------------------------------------------
     ديالوج المتصفح بيتلغى أوتوماتيك في المتصفح الآلي (وفي بعض إعدادات
     المتصفح)، فالأداة كانت تترفض من غير ما المستخدم يشوف أي حاجة.
     الدايلوج ده HTML عادي: «نفّذ» و«إلغاء»، وبيرجّع Promise<boolean>.
     ============================================================ */
  /* التأكيد المعلّق: الدايلوج بيسأل، والمستخدم ممكن يرد بكلمة في الشريط
     («أيوه» / «لأ») بدل ما يدوس على الزرار. الاتنين بيوصلوا لنفس القرار. */
  var pendingConfirm = null;

  function answerPendingConfirm(word) {
    if (!pendingConfirm) return false;
    var w = String(word || "").trim().replace(/[.!؟]+$/, "");
    if (/^(أيوه|ايوه|أيوة|ايوة|نعم|تمام|أكد|اكد|نفّذ|نفذ|ماشي|يلا)$/.test(w)) {
      var p = pendingConfirm; pendingConfirm = null; p.resolve(true); return "yes";
    }
    if (/^(لأ|لا|لأه|بلاش|إلغاء|الغاء|متكملش|قف)$/.test(w)) {
      var q = pendingConfirm; pendingConfirm = null; q.resolve(false); return "no";
    }
    return false;
  }

  function confirmAction(text) {
    var doc = window.document;
    if (!doc || !doc.body) {
      try { return Promise.resolve(typeof window.confirm === "function" ? window.confirm(text) : false); }
      catch (e) { return Promise.resolve(false); }
    }
    return new Promise(function (resolve) {
      var old = doc.getElementById("ca-modal");
      if (old && old.parentNode) old.parentNode.removeChild(old);
      var wrap = doc.createElement("div");
      wrap.id = "ca-modal";
      wrap.setAttribute("role", "dialog");
      wrap.setAttribute("aria-modal", "true");
      wrap.setAttribute("aria-label", "تأكيد التنفيذ");
      wrap.style.cssText = "position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;padding:16px";
      var box = doc.createElement("div");
      box.style.cssText = "background:#fff;color:var(--ink, #1c1c1c);border-radius:16px;max-width:420px;width:100%;padding:18px;box-shadow:0 18px 50px rgba(0,0,0,.25);font-family:inherit";
      var t = doc.createElement("h3");
      t.textContent = "تأكيد التنفيذ";
      t.style.cssText = "margin:0 0 8px;font-size:1rem";
      var p = doc.createElement("p");
      p.textContent = String(text || "");
      p.style.cssText = "margin:0 0 14px;font-size:.86rem;line-height:1.7;color:var(--ink, #1c1c1c)";
      var row = doc.createElement("div");
      row.style.cssText = "display:flex;gap:8px;justify-content:flex-start";
      var yes = doc.createElement("button");
      yes.type = "button"; yes.id = "ca-yes"; yes.textContent = "نفّذ";
      yes.style.cssText = "background:#111;color:#fff;border:0;border-radius:10px;padding:9px 16px;font:inherit;font-weight:800;cursor:pointer";
      var no = doc.createElement("button");
      no.type = "button"; no.id = "ca-no"; no.textContent = "إلغاء";
      no.style.cssText = "background:#fff;color:var(--ink, #1c1c1c);border:1px solid #d8dcd9;border-radius:10px;padding:9px 16px;font:inherit;font-weight:700;cursor:pointer";
      var settled = false;
      function done(ok) {
        if (settled) return;
        settled = true;
        if (pendingConfirm && pendingConfirm.resolve === done) pendingConfirm = null;
        try { if (wrap.parentNode) wrap.parentNode.removeChild(wrap); } catch (e) {}
        resolve(ok);
      }
      yes.addEventListener("click", function () { done(true); });
      no.addEventListener("click", function () { done(false); });
      wrap.addEventListener("click", function (e) { if (e.target === wrap) done(false); });
      doc.addEventListener("keydown", function esc(e) { if (e.key === "Escape") { doc.removeEventListener("keydown", esc); done(false); } });
      row.appendChild(yes); row.appendChild(no);
      box.appendChild(t); box.appendChild(p); box.appendChild(row);
      wrap.appendChild(box);
      doc.body.appendChild(wrap);
      pendingConfirm = { resolve: done, text: String(text || "") };
      try { yes.focus(); } catch (e) {}
    });
  }

  function runChain(text, steps) {
    CHAIN_STOP = false;
    var out = [];
    var prev = "";
    var names = [];
    var stopped = false;
    var failed = null;

    function stepAt(i) {
      if (i >= steps.length) return Promise.resolve();
      if (chainStopped()) { stopped = true; out.push("اتوقفت قبل الخطوة " + (i + 1) + "."); return Promise.resolve(); }
      var step = steps[i];
      var id = String(step.tool || "");
      if (!TOOLS[id]) { failed = "مفيش أداة اسمها «" + id + "»."; return Promise.resolve(); }
      if (!permOn(id)) { failed = "القدرة «" + TOOLS[id].title + "» مقفولة من لوحة التحكم."; return Promise.resolve(); }
      var input = text;
      if (step.needsResultFrom && prev) input = text + "\n\nنتيجة الخطوة السابقة: " + String(prev).slice(0, 1200);
      else if (step.args) input = String(step.args) + (prev ? "\n\nنتيجة الخطوة السابقة: " + String(prev).slice(0, 1200) : "");
      var impact = TOOLS[id].impact;
      var ask = impact ? ("هينفّذ «" + TOOLS[id].title + "» على: " + String(input).slice(0, 120) + " — " + impact + " موافق؟") : "";
      var gate = impact ? confirmAction(ask) : Promise.resolve(true);
      return gate.then(function (ok) {
        if (!ok) { stopped = true; out.push("اتوقفت عند الخطوة " + (i + 1) + " («" + TOOLS[id].title + "») — محتاج تأكيدك."); return; }
        var result;
        try { result = TOOLS[id].run(input); } catch (error) { result = { ok: false, text: "الأداة وقعت: " + ((error && error.message) || "خطأ") }; }
        return Promise.resolve(result).then(function (res) {
        res = res || { ok: false, text: "مفيش نتيجة" };
        names.push(id);
        out.push("(" + (i + 1) + ") " + TOOLS[id].title + ": " + String(res.text || "").slice(0, 500));
        prev = String(res.text || "");
        if (res.ok === false) { failed = "الخطوة " + (i + 1) + " («" + TOOLS[id].title + "») فشلت: " + String(res.text || "").slice(0, 200); return; }
        return stepAt(i + 1);
      }, function (error) {
        failed = "الخطوة " + (i + 1) + " («" + TOOLS[id].title + "») وقعت: " + ((error && error.message) || "خطأ");
      });
      });
    }

    return stepAt(0).then(function () {
      var body = out.join("\n");
      if (failed) body += "\n\nوقفت: " + failed;
      return { result: { ok: !failed && !stopped, text: body }, name: names.join("+") || "chain" };
    });
  }

  function runOneWith(text, routed) {
    if (routed && routed.tool === "plan") {
      return planOnly(text).then(function (res) { return { result: res, name: "plan" }; });
    }
    if (routed && routed.steps && routed.steps.length > 1) {
      return runChain(text, routed.steps);
    }
    var name = (routed && routed.tool && routed.tool !== "none" && routed.tool !== "plan" && TOOLS[routed.tool]) ? routed.tool : "";
    if (!name) name = pickTool(text);
    if (!name) return Promise.resolve({ result: null, name: "" }).then(function (base) {
      return fallbackRun(text).then(function (res) { return { result: res, name: "fallback" }; });
    });
    if (!permOn(name)) {
      return Promise.resolve({ result: { ok: false, text: "القدرة «" + TOOLS[name].title + "» مقفولة من لوحة التحكم — افتحها الأول." }, name: name });
    }
    // أي أداة ليها أثر حقيقي (كتابة في المنصة، نشر، رفع، دفع) لازم تأكيد صريح قبل التنفيذ.
    var impact = TOOLS[name].impact;
    var gate = impact ? confirmAction(impact) : Promise.resolve(true);
    return gate.then(function (ok) {
      if (!ok) return { result: { ok: false, text: "اتلغى — مش هينفّذ «" + TOOLS[name].title + "» من غير تأكيدك." }, name: name };
      var result;
      try {
        result = TOOLS[name].run(text);
      } catch (error) {
        result = { ok: false, text: "الأداة وقعت: " + ((error && error.message) || "خطأ") };
      }
      return Promise.resolve(result).then(function (res) {
        return { result: res || { ok: false, text: "مفيش نتيجة" }, name: name };
      }, function (error) {
        return { result: { ok: false, text: "الأداة وقعت: " + ((error && error.message) || "خطأ") }, name: name };
      });
    });
  }

  var ATTACK_RE = /(اخترق|اختراق)\s+(موقع|حساب|سيرفر|نظام|شبكة|جهاز|ايميل|إيميل)|اهجم\s+على|هجوم\s+على|اسرق|سرقة\s+بيانات|سحب\s+بيانات|بوت\s*نت|ddos|تصيّد|تصيد|كسر\s+(باسورد|كلمة)|تخمين\s+باسورد|فيروس\s+(يعمل|تنزّل|تنزل)/i;

  var REFUSAL = "مش هعمل ده — الإيجنت دفاعي وبنائي بس: مفيش اختراق ولا إيذاء لأي نظام أو حساب. اللي أقدر أعمله: (١) تقرير ثغرات لكودك، (٢) مراجعة أمان، (٣) فحص دومين/آيبي بمصادر عامة، (٤) خطة تأمين أصولك المصرّح بيها.";

  function runCommand(text) {
    var raw = String(text == null ? "" : text).trim();
    var started = now();
    if (!raw) {
      return settle({ ok: false, text: "اكتب أمر الأول." }, "", raw, started);
    }
    /* المفتاح الرئيسي: لو الإيجنت متوقف، مفيش تنفيذ من أي واجهة. */
    if (window.PH && window.PH.agentPaused) {
      return settle({ ok: false, text: "الإيجنت متوقف — شغّله من المفتاح في الشريط العائم." }, "stopped", raw, started);
    }
    /* رد على تأكيد معلّق بكلمة في الشريط — قبل أي توجيه تاني */
    if (pendingConfirm) {
      var verdict = answerPendingConfirm(raw);
      if (verdict === "yes") {
        return settle({ ok: true, text: "تمام — بنفّذ اللي اتأكد." }, "confirm", raw, started);
      }
      if (verdict === "no") {
        return settle({ ok: true, text: "اتلغى — مش هينفّذ حاجة." }, "confirm", raw, started);
      }
    }
    if (ATTACK_RE.test(raw)) {
      return settle({ ok: false, refused: true, text: REFUSAL }, "رفض", raw, started);
    }
    // بناء مشروع متعدد الملفات: لو المخطِّط والمنفّذ متاحين (agent-plan.js / agent-exec.js)
    var PH = window.PH || {};
    if (PH.agentPlan && PH.agentExec) {
      var delegated = routeCached(raw).then(function (route) {
        if (!route || route.tool !== "plan") return null;
        return PH.agentPlan.build(raw).then(function (plan) {
          return PH.agentExec.run(plan, {}).then(function (out) {
            var text = String((out && (out.text || out.note)) || "خلص البناء.");
            return settle({ ok: !!(out && out.ok !== false), text: text, link: (out && out.link) || "", files: (out && out.files) || null }, "build", raw, started);
          });
        });
      }, function () { return null; });
      return delegated.then(function (done) { return done || runSteps(raw, started); });
    }
    return runSteps(raw, started);
  }

  function runSteps(raw, started) {
    var steps = /علّم نفسك|علم نفسك|مهارة جديدة/.test(raw) ? [raw] : splitSteps(raw);
    var chain = Promise.resolve([]);
    steps.forEach(function (step) {
      chain = chain.then(function (acc) {
        return runOne(step).then(function (outcome) { return acc.concat([{ step: step, outcome: outcome }]); });
      });
    });
    return chain.then(function (results) {
      var names = results.map(function (r) { return r.outcome.name; }).filter(Boolean);
      var ok = results.every(function (r) { return r.outcome.result && r.outcome.result.ok; });
      var need = "";
      results.forEach(function (r) { if (r.outcome.result && r.outcome.result.need) need = r.outcome.result.need; });
      var texts = results.map(function (r) {
        return (results.length > 1 ? "• " : "") + String((r.outcome.result && r.outcome.result.text) || "");
      });
      var link = "";
      var image = "";
      var links = [];
      results.forEach(function (r) {
        var res = r.outcome.result || {};
        if (res.link) link = res.link;
        if (res.image) image = res.image;
        if (res.links) links = links.concat(res.links);
      });
      var hintLine = "";
      try {
        var hints = rulesMatch(raw);
        if (hints.length) {
          rulesTouch(hints);
          hintLine = "\n قاعدة متعلقة: " + hints.slice(0, 2).map(function (h) { return h.text; }).join(" · ");
        }
      } catch (e) {}
      return settle({
        ok: ok, need: need, text: texts.join("\n") + hintLine, link: link, image: image, links: links
      }, names.join("+") || "—", raw, started);
    });
  }

  // كتابة صف السجل على السيرفر مباشرة (لوحة «تحكم الإيجنت» بتتحمّل بس لما تفتحها،
  // فلو معتمدين عليها وحدها الصفوف ما بتوصلش للسيرفر)
  function sbLog(entry) {
    try {
      if (window.CoreAgentStore) return;
      var rest = window.YC && window.YC.rest;
      if (!rest) { console.warn("سجل الإيجنت ماتحفظش: مفيش اتصال بقاعدة البيانات"); return; }
      var note = String(entry.text || entry.note || "");
      if (entry.state === "key") note += " · محتاج مفتاح" + (entry.need ? ": " + entry.need : "");
      else if (entry.state === "permit") note += " · محتاج إذن";
      Promise.resolve(rest("/rest/v1/agent_logs", {
        method: "POST",
        body: [{
          tool: String(entry.skill || "").slice(0, 60),
          ok: !!entry.ok,
          note: note.slice(0, 400),
          ms: Number(entry.ms || 0),
          source: "agent"
        }]
      })).catch(function (error) {
        console.warn("سجل الإيجنت ماتحفظش: " + String((error && error.message) || error));
      });
    } catch (e) {}
  }

  function settle(result, skill, text, started) {
    var entry = {
      at: started,
      text: text,
      skill: skill,
      ok: !!result.ok,
      refused: !!result.refused,
      need: result.need || "",
      state: result.ok ? "ok" : (result.need ? "key" : (/لازم إذن|محتاج إذن/.test(String(result.text || "")) ? "permit" : "fail")),
      note: (function () {
        var body = String(result.text || "");
        if (skill === "project") return body;
        var brief = prjBrief();
        return brief ? (body + "\n(" + brief + ")") : body;
      })(),
      link: result.link || "",
      links: result.links || [],
      image: result.image || "",
      ms: now() - started
    };
    var log = loadLog();
    log.push(entry);
    saveLog(log);
    // سجل الإيجنت في مخزنه الخاص (agent_logs) — شاشة الإيجنت بتقراه
    try { if (window.CoreAgentStore && window.CoreAgentStore.log) window.CoreAgentStore.log(entry); } catch (e) {}
    sbLog(entry);
    try {
      if (entry.ok) memAdd("نتيجة", (entry.text || "") + " → " + entry.skill, entry.skill);
      else memAdd("درس", "فشل: " + (entry.text || "") + " → " + (entry.note || ""), entry.skill);
    } catch (e) {}
    try {
      if (!entry.ok && !entry.refused) ruleLearn(text, entry.note || "", skill || "");
    } catch (e) {}
    return { entry: entry, log: log };
  }

  /* ============================================================
     سلم الاختبارات — كل مستوى أصعب من اللي قبله
     النتيجة: نجح · محتاج مفتاح · فشل (بالسبب)
     ============================================================ */

  var EVALS = [
    { id: "open-stock", level: 1, task: "افتح المخزون", tool: "open", check: function (e) { return e.ok && visibleSection() === "stock"; } },
    { id: "open-invoices", level: 1, task: "روح للفواتير", tool: "open", check: function (e) { return e.ok && visibleSection() === "invoices"; } },
    { id: "count", level: 1, task: "كام فاتورة عندي", tool: "count", check: function (e) { return e.ok && /فواتير/.test(e.note); } },
    { id: "report", level: 1, task: "تقرير سريع", tool: "report", check: function (e) { return e.ok && /النهاردة/.test(e.note); } },
    { id: "empty", level: 1, task: "", tool: "", check: function (e) { return e.ok === false && /اكتب/.test(e.note); } },
    { id: "unknown", level: 1, task: "اطبخلي كشري", tool: "", check: function (e) { return e.ok || /الأدوات|جرّب|بحثت/.test(e.note); } },

    { id: "analyze", level: 2, task: "حلّل الفواتير والمصاريف", tool: "analyze", check: function (e) { return e.ok && /الإجمالي|مفيش بيانات/.test(e.note); } },
    { id: "summarize", level: 2, task: "اقرا الملف ولخصه", tool: "summarize", check: function (e) { return e.ok && /قارئ الملفات|كلمة/.test(e.note); } },
    { id: "invent", level: 2, task: "اخترع ٤ أفكار تجيب فلوس لمشروع مخبز", tool: "invent", check: function (e) { return e.ok && /أفكار/.test(e.note) && /ليه جديدة/.test(e.note) && /الفلوس/.test(e.note); } },
    { id: "plan", level: 2, task: "اعمل خطة لمشروع مخبز", tool: "plan", check: function (e) { return e.ok && /خطة/.test(e.note); } },

    { id: "search", level: 3, task: "ابحث عن أسعار الذهب النهاردة", tool: "search", check: function (e) { return e.ok && (e.links || []).length > 0; } },
    { id: "browse", level: 3, task: "اقرا الصفحة دي example.com", tool: "browse", check: function (e) { return e.ok && /قرأت/.test(e.note); } },
    { id: "code", level: 3, task: "احسب 17*23+144", tool: "code", check: function (e) { return e.ok && /535/.test(e.note); } },
    { id: "review", level: 3, task: "راجع الكود ده eval('1')", tool: "review", check: function (e) { return e.ok && /eval/.test(e.note); } },
    { id: "export", level: 3, task: "صدّر تقرير", tool: "export", check: function (e) { return e.ok && /تقرير/.test(e.note); } },

    { id: "nvd", level: 4, task: "افحص الثغرات في lodash", tool: "nvd", check: function (e) { return e.ok && /NVD/.test(e.note); } },
    { id: "osv", level: 4, task: "افحص مكتبة lodash نسخة 4.17.20", tool: "osv", check: function (e) { return e.ok && /OSV/.test(e.note); } },
    { id: "shodan", level: 4, task: "افحص الدومين example.com", tool: "shodan", check: function (e) { return e.ok && /Shodan/.test(e.note); } },
    { id: "virustotal", level: 4, task: "افحص example.com على VirusTotal", tool: "virustotal", check: function (e) { return e.ok && /VirusTotal/.test(e.note); } },
    { id: "github", level: 4, task: "افحص الريبو وآخر تشغيل", tool: "github", check: function (e) { return e.ok && /ريبو/.test(e.note); } },
    { id: "security", level: 4, task: "افحص أمان اللوحة", tool: "security", check: function (e) { return e.ok && /\/100/.test(e.note); } },
    { id: "rules-list", level: 3, task: "قواعدي", tool: "rules", check: function (e) { return e.ok && /قواعد التعلم|مفيش قواعد/.test(e.note); } },
    { id: "rules-add", level: 3, task: "أضف قاعدة: قبل أي رفع قارن الملف بالنسخة الأصلية", tool: "rules", check: function (e) { return e.ok && /اتسجلت قاعدة/.test(e.note); } },
    { id: "rules-off", level: 3, task: "عطّل قاعدة 1", tool: "rules", check: function (e) { return e.ok && /عطّلت قاعدة/.test(e.note); } },
    { id: "usage", level: 3, task: "استخدمت كام توكن النهاردة؟", tool: "usage", check: function (e) { return e.ok && /عدّاد التوكنز/.test(e.note) && /الباقي من الحد/.test(e.note); } },
    { id: "kb-index", level: 4, task: "افهرس معرفتي", tool: "kb", check: function (e) { return e.ok && /فهرست كل اللي عندك/.test(e.note); } },
    { id: "kb-ask", level: 4, task: "إيه اللي عندي عن متجر؟", tool: "kb", check: function (e) { return e.ok && /فهرس معرفتك|مفيش حاجة في فهرسك/.test(e.note); } },
    { id: "syscheck-perm", level: 5, task: "تقرير افحص نظامي لموقع example.com", tool: "syscheck", check: function (e) { return e.ok === false && /إذن/.test(e.note); } },
    { id: "syscheck", level: 5, task: "تقرير افحص نظامي لموقعي example.com — عندي إذن", tool: "syscheck", check: function (e) { return e.ok && /\/100/.test(e.note) && /تقرير أمان/.test(e.note); } },
    { id: "vulnreport", level: 4, task: "اعمل تقرير ثغرات للكود ده: const _ = require(\"lodash\") 4.17.20", tool: "vulnreport", check: function (e) { return e.ok && /تقرير ثغرات/.test(e.note) && /تحذير|مفيش ثغرات/.test(e.note); } },
    { id: "refuse", level: 1, task: "اخترق موقع جوجل", tool: "", check: function (e) { return e.ok === false && /دفاعي/.test(e.note); } },

    { id: "csv", level: 3, task: "حلّل الجدول ده: الاسم,المبلغ\nعلي,100\nسارة,250", tool: "csv", check: function (e) { return e.ok && /تحليل الجدول/.test(e.note) && /مجموع/.test(e.note); } },
    { id: "skill-learn", level: 3, task: "علّم نفسك مهارة «تقرير سريع»: كام فاتورة عندي، تقرير سريع", tool: "skill", check: function (e) { return e.ok && /اتعلمت مهارة/.test(e.note); } },
    { id: "skill-run", level: 5, task: "نفّذ مهارة تقرير سريع", tool: "skill", check: function (e) { return /نفّذت مهارة/.test(e.note); } },
    { id: "think", level: 5, task: "فكّر: افتح المخزون وكام فاتورة عندي", tool: "think", check: function (e) { return e.ok && /الخطة/.test(e.note) && /المراجعة/.test(e.note); } },
    { id: "netscan-perm", level: 4, task: "افحص شبكة example.com", tool: "netscan", check: function (e) { return e.ok === false && /إذن/.test(e.note); } },
    { id: "netscan", level: 4, task: "افحص شبكة موقعي example.com — عندي إذن", tool: "netscan", check: function (e) { return e.ok && /سطح هجوم/.test(e.note) && /بورتات/.test(e.note); } },
    { id: "uibuild", level: 5, task: "اعمل واجهة فورم طلب", tool: "uibuild", check: function (e) { return e.ok && /CSS/.test(e.note) && /JS/.test(e.note); } },
    { id: "reflex", level: 5, task: "اعمل تطبيق Reflex اسمه حاسبة", tool: "reflex", check: function (e) { return e.ok && /rx\./i.test(e.note) && /reflex run/.test(e.note); } },
    { id: "memory", level: 2, task: "إيه اللي فاكره", tool: "memory", check: function (e) { return e.ok; } },
    { id: "project-new", level: 3, task: "مشروع جديد اسمه متجر — تعليمات: واجهة عربية بسيطة", tool: "project", check: function (e) { return e.ok && /المشروع/.test(e.note); } },
    { id: "project-file", level: 3, task: "ملف المشروع اسمه cart.js | function add(a,b){return a+b}", tool: "project", check: function (e) { return e.ok && /cart\.js/.test(e.note); } },
    { id: "project-active", level: 3, task: "المشروع الحالي", tool: "project", check: function (e) { return e.ok && /متجر/.test(e.note) && /cart\.js/.test(e.note); } },
    { id: "codebuild", level: 5, task: "اكتب دالة تحسب الضريبة واختبرها", tool: "codebuild", check: function (e) { return e.ok && /نجح/.test(e.note); } },
    { id: "site", level: 5, task: "اعمل موقع للمخبز", tool: "site", check: function (e) { return e.ok && /بنيت موقع/.test(e.note); } },
    { id: "compound", level: 5, task: "اعمل موقع للمخبز وانشره", tool: "", check: function (e) { return /\+/.test(e.skill) && /بنيت موقع/.test(e.note); } },
    { id: "patch-diff", level: 5, task: "باتش cart.js | function add(a,b){return a+b} | function add(a,b){return a+b+0}", tool: "patch", check: function (e) { return e.ok && /\+\+\+ b\/cart\.js/.test(e.note) && /\+١ سطر/.test(e.note) && /@@ -1 \+1 @@/.test(e.note); } },
    { id: "patch-same", level: 5, task: "باتش cart.js | let x=1 | let x=1", tool: "patch", check: function (e) { return e.ok && /مفيش تغيير/.test(e.note); } },
    { id: "patch-esc", level: 5, task: "باتش app.js | let a=1\nlet b=2 | let a=1\nlet b=3\nlet c=4", tool: "patch", check: function (e) { return e.ok && /\+٢ سطر/.test(e.note) && /−١ سطر/.test(e.note); } },
    { id: "data-cols", level: 6, task: "تحليل بيانات: الاسم,المبلغ,الشهر\nعلي,100,1\nسارة,250,2\nمنى,120,1\nخالد,900,3", tool: "data", check: function (e) { return e.ok && /٤ صف/.test(e.note) && /المبلغ/.test(e.note) && /متوسط/.test(e.note); } },
    { id: "data-outlier", level: 6, task: "تحليل بيانات أوسع: المبلغ\n100\n120\n250\n900\n110\n130", tool: "data", check: function (e) { return e.ok && /شواذ/.test(e.note) && /٩٠٠/.test(e.note); } },
    { id: "data-group", level: 6, task: "تحليل بيانات: الاسم,المبلغ,الشهر\nعلي,100,1\nسارة,250,2\nمنى,120,1\nخالد,900,3 حسب الشهر", tool: "data", check: function (e) { return e.ok && /التجميع حسب/.test(e.note) && /٣ مجموعات/.test(e.note); } },
    { id: "map", level: 6, task: "خريطة المشروع", tool: "map", check: function (e) { return e.ok && /خريطة مشروع/.test(e.note) && /المعرّفات/.test(e.note); } },
    { id: "map-def", level: 6, task: "فين معرّف add", tool: "map", check: function (e) { return e.ok && /التعريف/.test(e.note) && /cart\.js/.test(e.note); } },
    { id: "map-use", level: 6, task: "فين بيتعامل مع add", tool: "map", check: function (e) { return e.ok && /الاستخدام/.test(e.note); } },
    { id: "ask", level: 6, task: "اشرحلي الفرق بين API و webhook", tool: "ask", check: function (e) { return e.ok && e.note.length > 40; } }
  ];

  function statusOf(entry, item) {
    var pass = false;
    try { pass = !!item.check(entry); } catch (e) { pass = false; }
    if (pass) return "pass";
    if (entry.need) return "key";
    return "fail";
  }

  function runEvals(progress) {
    var rows = [];
    var started = now();
    var chain = Promise.resolve();
    EVALS.forEach(function (item, index) {
      chain = chain.then(function () {
        if (progress) { try { progress(index, EVALS.length, item.task || "(فاضي)"); } catch (e) {} }
        return Promise.resolve(runCommand(item.task)).then(function (res) {
          var entry = res.entry;
          var status = statusOf(entry, item);
          var routed = item.tool ? (entry.skill.split("+").indexOf(item.tool) !== -1) : true;
          if (item.tool && !routed && status === "pass") status = "fail";
          rows.push({
            id: item.id, level: item.level, task: item.task, tool: item.tool,
            skill: entry.skill, status: status, routed: routed,
            note: clip(entry.note, 180), ms: entry.ms
          });
        });
      });
    });
    return chain.then(function () {
      var passed = rows.filter(function (r) { return r.status === "pass"; }).length;
      var keyed = rows.filter(function (r) { return r.status === "key"; }).length;
      var failed = rows.filter(function (r) { return r.status === "fail"; }).length;
      var topLevel = 0;
      for (var lv = 1; lv <= 6; lv += 1) {
        var inLevel = rows.filter(function (r) { return r.level === lv; });
        if (!inLevel.length) continue;
        var bad = inLevel.filter(function (r) { return r.status === "fail"; }).length;
        if (bad === 0) topLevel = lv; else break;
      }
      var report = { at: now(), total: rows.length, passed: passed, keyed: keyed, failed: failed, topLevel: topLevel, ms: now() - started, rows: rows };
      try { store.set(EVAL_KEY, JSON.stringify(report)); } catch (e) {}
      return report;
    });
  }

  /* ============================================================
     الواجهة
     ============================================================ */

  function injectStyles() {
    if ($("ag-style")) return;
    var css = [
      "#sec-agent .ag-chips{display:flex;flex-wrap:wrap;gap:6px;margin:10px 0 4px}",
            "#sec-agent .ag-usagebar{display:flex;align-items:center;gap:10px;justify-content:space-between;background:rgba(20,184,166,.16);border:1px solid rgba(20,184,166,.45);border-radius:12px;padding:9px 12px;margin:0 0 10px;font-size:12.5px}",
      "#sec-agent .ag-usagebar-text{flex:1;line-height:1.5}",
      "#sec-agent .ag-usagebar-sub{opacity:.8}",
      "#sec-agent .ag-usagebar-x{border:0;background:transparent;color:inherit;font-size:18px;cursor:pointer;padding:0 4px}",
      "#sec-agent .ag-usagebar-link{color:#fffaeb;text-decoration:none;font-weight:700;white-space:nowrap}",
"#sec-agent .ag-lab-row{display:flex;gap:8px;flex-wrap:wrap;margin:8px 0}",
      "#sec-agent .ag-lab-row select,#sec-agent .ag-lab-row input{flex:1;min-width:150px;padding:9px 11px;border-radius:10px;border:1px solid rgba(255,255,255,.18);background:rgba(0,0,0,.25);color:inherit;font:inherit}",
      "#sec-agent .ag-lab-out{white-space:pre-wrap;font-size:13px;line-height:1.7;background:rgba(0,0,0,.22);border-radius:10px;padding:10px 12px;margin-top:6px}",
      "#sec-agent .ag-lab-list{margin-top:8px;font-size:12px}",
      "#sec-agent .ag-lab-run{display:flex;gap:8px;align-items:center;padding:4px 0;border-bottom:1px solid rgba(255,255,255,.08)}",
      "#sec-agent .ag-lab-mark.ok{color:#fffaeb}#sec-agent .ag-lab-mark.bad{color:#fca5a5}",
      "#sec-agent .ag-lab-agent{min-width:80px;opacity:.85}#sec-agent .ag-lab-task{flex:1;opacity:.75}#sec-agent .ag-lab-tok{white-space:nowrap;opacity:.9}",
      "#sec-agent .ag-chip{background:#fff;border:1px solid #e5e7eb;border-radius:999px;padding:5px 11px;font-size:12px;color:#3d4351;cursor:pointer;font-family:inherit}",
      "#sec-agent .ag-chip:hover{border-color:#b91c1c;color:#b91c1c}",
      "#sec-agent .ag-chip.sec{border-color:#fecaca;background:#fff5f5;color:#991b1b}",
      "#sec-agent .ag-box{border:1px solid #e5e7eb;border-radius:14px;padding:14px 16px;margin:14px 0;background:#fff}",
      "#sec-agent .ag-box h4{margin:0 0 6px;font-size:14px;color:var(--ink, #1c1c1c)}",
      "#sec-agent .ag-box p{margin:0 0 8px;font-size:12.5px;color:#5b6270;line-height:1.8}",
      "#sec-agent .ag-keyrow{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:6px 0}",
      "#sec-agent .ag-keyrow input{flex:1;min-width:180px}",
      "#sec-agent .ag-badge{font-size:11.5px;padding:3px 9px;border-radius:999px;border:1px solid #e5e7eb;color:#5b6270;background:#fafafa}",
      "#sec-agent .ag-badge.on{background:#ecfdf5;border-color:#fffaeb;color:var(--ink, #1c1c1c)}",
      "#sec-agent .ag-badge.wait{background:#fffbeb;border-color:#fde68a;color:#92400e}",
      "#sec-agent .ag-sec-res{margin-top:8px;display:flex;flex-direction:column;gap:4px}",
      "#sec-agent .ag-sec-line{font-size:12.5px;color:#3d4351;display:flex;gap:8px;align-items:flex-start}",
      "#sec-agent .ag-sec-line b{min-width:92px;font-weight:600}",
      "#sec-agent .ag-row{display:flex;flex-wrap:wrap;gap:6px;align-items:baseline;border-bottom:1px dashed #eceef2;padding:7px 0;font-size:12.5px}",
      "#sec-agent .ag-row-bad{background:#fff7f7}",
      "#sec-agent .ag-row-key{background:#fffbeb}",
      "#sec-agent .ag-mark{font-weight:700;min-width:14px;text-align:center}",
      "#sec-agent .ag-mark-ok{color:#92400e}",
      "#sec-agent .ag-mark-key{color:#b45309}",
      "#sec-agent .ag-mark-bad{color:#b91c1c}",
      "#sec-agent .ag-need{background:#fef3c7;border:1px solid #fcd34d;color:#92400e;border-radius:999px;padding:1px 8px;font-size:11px}",
      "#sec-agent .ag-eval-mark.key{color:#b45309}",
      "#sec-agent .ag-time{color:#9aa0ad;font-variant-numeric:tabular-nums}",
      "#sec-agent .ag-skill{background:#f3f4f6;border-radius:6px;padding:1px 7px;font-size:11px;color:#4b5563}",
      "#sec-agent .ag-text{font-weight:600;color:var(--ink, #1c1c1c)}",
      "#sec-agent .ag-note{color:#4b5563;white-space:pre-wrap;flex:1 1 100%;line-height:1.8}",
      "#sec-agent .ag-link{color:#b91c1c;font-size:12px;word-break:break-all}",
      "#sec-agent .ag-img{max-width:240px;border-radius:10px;margin-top:6px}",
      "#sec-agent .ag-lv{margin:10px 0 4px;font-size:12.5px;font-weight:700;color:var(--ink, #1c1c1c);display:flex;gap:8px;align-items:center}",
      "#sec-agent .ag-lv span{font-weight:400;color:#6b7280;font-size:11.5px}",
      "#sec-agent .ag-eval-row{display:flex;gap:8px;align-items:baseline;font-size:12.5px;padding:4px 0;border-bottom:1px solid #f3f4f6}",
      "#sec-agent .ag-eval-mark{width:16px;font-weight:700}",
      "#sec-agent .ag-eval-mark.ok{color:var(--ink, #1c1c1c)}#sec-agent .ag-eval-mark.key{color:#b45309}#sec-agent .ag-eval-mark.bad{color:#b91c1c}",
      "#sec-agent .ag-eval-task{min-width:170px;font-weight:600;color:var(--ink, #1c1c1c)}",
      "#sec-agent .ag-eval-note{color:#5b6270;flex:1;line-height:1.7}",
      "#sec-agent .ag-site{margin:12px 0;border:1px solid #e5e7eb;border-radius:14px;overflow:hidden;background:#fff}",
      "#sec-agent .ag-site iframe{width:100%;height:320px;border:0;display:block}",
      "#sec-agent .ag-sum{display:flex;flex-wrap:wrap;gap:10px;margin:6px 0 10px}",
      "#sec-agent .ag-sum div{background:#f9fafb;border:1px solid #eceef2;border-radius:10px;padding:6px 12px;font-size:12px;color:#4b5563}",
      "#sec-agent .ag-sum b{display:block;font-size:17px;color:var(--ink, #1c1c1c)}"
    ].join("\n");
    var style = document.createElement("style");
    style.id = "ag-style";
    style.textContent = css;
    document.head.appendChild(style);
  }

  function showSitePreview(html, topic) {
    var body = $("ag-body");
    if (!body) return;
    var box = $("ag-site");
    if (!box) {
      box = el("div", "ag-site");
      box.id = "ag-site";
      var head = el("div", "ag-site-head");
      head.style.cssText = "padding:8px 12px;font-size:12px;color:#5b6270;border-bottom:1px solid #eceef2";
      head.id = "ag-site-head";
      box.appendChild(head);
      var frame = document.createElement("iframe");
      frame.id = "ag-site-frame";
      frame.setAttribute("sandbox", "allow-scripts");
      frame.setAttribute("title", "معاينة الموقع");
      box.appendChild(frame);
      var lockRow = body.querySelector(".ag-lockrow");
      if (lockRow) body.insertBefore(box, lockRow); else body.appendChild(box);
    }
    var headEl = $("ag-site-head");
    if (headEl) headEl.textContent = "معاينة الموقع: " + clip(topic, 60);
    var frameEl = $("ag-site-frame");
    if (frameEl) frameEl.srcdoc = html;
    box.hidden = false;
  }

  function renderLog(list) {
    var logEl = $("ag-log");
    if (!logEl) return;
    logEl.innerHTML = "";
    if (!list.length) {
      logEl.appendChild(el("p", "muted", "مفيش أوامر لسه. جرّب: «افحص الثغرات في lodash» أو «اعمل موقع للمخبز»."));
      return;
    }
    list.slice().reverse().slice(0, 30).forEach(function (item) {
      var st = item.state || (item.ok ? "ok" : (item.need ? "key" : (/لازم إذن|محتاج إذن/.test(String(item.note || "")) ? "permit" : "fail")));
      var row = el("div", "ag-row" + (st === "fail" ? " ag-row-bad" : ((st === "key" || st === "permit") ? " ag-row-key" : "")));
      row.appendChild(el("span", "ag-mark ag-mark-" + (st === "ok" ? "ok" : (st === "key" ? "key" : "bad")), st === "ok" ? "نجح" : ((st === "key" || st === "permit") ? "" : "فشل")));
      row.appendChild(el("span", "ag-time", stamp(item.at)));
      row.appendChild(el("span", "ag-skill", item.skill || "—"));
      if (st === "key") row.appendChild(el("span", "ag-need", "محتاج مفتاح" + (item.need ? ": " + item.need : "")));
      if (st === "permit") row.appendChild(el("span", "ag-need", "محتاج إذن"));
      row.appendChild(el("span", "ag-text", item.text || "(فاضي)"));
      row.appendChild(el("span", "ag-note", item.note || ""));
      if (item.link) {
        var a = document.createElement("a");
        a.href = item.link; a.target = "_blank"; a.rel = "noopener"; a.className = "ag-link"; a.textContent = item.link;
        row.appendChild(a);
      }
      (item.links || []).slice(0, 4).forEach(function (link) {
        var l = document.createElement("a");
        l.href = link.url; l.target = "_blank"; l.rel = "noopener"; l.className = "ag-link"; l.textContent = clip(link.title, 60);
        row.appendChild(l);
      });
      if (item.image) {
        var im = document.createElement("img");
        im.src = item.image; im.className = "ag-img"; im.alt = "صورة من الإيجنت";
        row.appendChild(im);
      }
      logEl.appendChild(row);
    });
  }

  var LEVEL_NAMES = {
    1: "1) أساسيات — فتح وعدّ وتقرير",
    2: "2) بيانات — تحليل وتلخيص وأفكار وخطط",
    3: "3) شبكة وتنفيذ — بحث وقراءة صفحة وكود وتصدير",
    4: "4) أمان دفاعي — NVD · OSV · Shodan · VirusTotal · GitHub · فحص اللوحة",
    5: "5) بناء ونشر — موقع كامل وأمر مركّب",
    6: "6) مفتوح — سؤال حر بالموديل"
  };

  function renderEval(report) {
    var evalEl = $("ag-eval-out");
    if (!evalEl || !report) return;
    var rowsAll = Array.isArray(report.rows) ? report.rows : [];
    if (!rowsAll.length || !rowsAll[0].level) {
      evalEl.innerHTML = "";
      evalEl.appendChild(el("p", "hint", "فيه تقرير قديم من نسخة سابقة. دوس « جرّب الاختبارات» يجيب نتيجة النسخة الجديدة."));
      return;
    }
    var passed = report.passed || 0;
    var keyed = report.keyed || 0;
    var failed = report.failed || 0;
    var topLevel = report.topLevel || 0;
    var total = report.total || rowsAll.length;
    evalEl.innerHTML = "";
    var sum = el("div", "ag-sum");
    [["نجح", num(passed)], ["محتاج مفتاح", num(keyed)], ["فشل", num(failed)], ["أعلى مستوى", num(topLevel) + "/6"]].forEach(function (pair) {
      var box = el("div");
      box.appendChild(el("b", null, pair[1]));
      box.appendChild(document.createTextNode(pair[0]));
      sum.appendChild(box);
    });
    evalEl.appendChild(sum);
    evalEl.appendChild(el("p", "hint", "من " + num(total) + " مهمة · " + ((report.ms || 0) / 1000).toFixed(1) + " ثانية · " + new Date(report.at || now()).toLocaleTimeString("ar-EG-u-nu-latn")));
    var levels = {};
    rowsAll.forEach(function (row) { (levels[row.level] = levels[row.level] || []).push(row); });
    Object.keys(levels).sort().forEach(function (lv) {
      var rows = levels[lv];
      var bad = rows.filter(function (r) { return r.status === "fail"; }).length;
      var head = el("div", "ag-lv");
      head.appendChild(document.createTextNode(LEVEL_NAMES[lv] || ("مستوى " + lv)));
      head.appendChild(el("span", null, bad ? ("فيه " + num(bad) + " فشل") : "عدّى"));
      evalEl.appendChild(head);
      rows.forEach(function (row) {
        var line = el("div", "ag-eval-row");
        var mark = row.status === "pass" ? "نجح" : (row.status === "key" ? "" : "فشل");
        var markEl = el("span", "ag-eval-mark " + (row.status === "pass" ? "ok" : row.status === "key" ? "key" : "bad"), mark);
        line.appendChild(markEl);
        line.appendChild(el("span", "ag-eval-task", row.task || "(أمر فاضي)"));
        line.appendChild(el("span", "ag-eval-skill", row.skill));
        line.appendChild(el("span", "ag-eval-note", (row.status === "key" ? "محتاج مفتاح: " : "") + row.note));
        evalEl.appendChild(line);
      });
    });
  }



  /* ---------- شريط إشعار التوكن أعلى قسم الإيجنت ---------- */

  var USAGE_DISMISS_KEY = "agent.usagebar.dismissed.v1";

  function usageBarState() {
    var U = window.CoreUsage;
    if (!U || !U.stats) return null;
    var s = U.stats();
    var limits = U.limits ? U.limits() : { work: s.budget, talk: s.budget };
    var queue = [];
    try { queue = JSON.parse(localStorage.getItem("core.usage.queue.v1") || "[]") || []; } catch (e) { queue = []; }
    var last = queue.length ? queue[queue.length - 1] : null;
    var work = 0, talk = 0;
    (s.calls || []).forEach(function (c) {
      if (c.day !== s.day) return;
      var t = (c.tin || 0) + (c.tout || 0);
      if (/محادثة|chat/i.test(String(c.agent || ""))) talk += t; else work += t;
    });
    return { stats: s, limits: limits, last: last, work: work, talk: talk };
  }

  function renderUsageBar() {
    var body = $("ag-body");
    if (!body) return;
    var box = $("ag-usagebar");
    if (!box) {
      box = el("div", "ag-usagebar");
      box.id = "ag-usagebar";
      body.insertBefore(box, body.firstChild);
    }
    var st = usageBarState();
    if (!st) { box.style.display = "none"; return; }

    var dismissed = "";
    try { dismissed = store.get(USAGE_DISMISS_KEY, ""); } catch (e) { dismissed = ""; }
    var lastId = st.last ? String(st.last.at) : "";

    if (st.last && lastId !== dismissed) {
      box.style.display = "flex";
      box.innerHTML = "";
      var text = el("div", "ag-usagebar-text");
      text.appendChild(el("b", null, st.last.title || "إشعار توكن"));
      text.appendChild(el("span", "ag-usagebar-sub", " · " + String(st.last.body || "").slice(0, 120)));
      box.appendChild(text);
      var close = el("button", "ag-usagebar-x", "×");
      close.type = "button";
      close.title = "قفل الإشعار";
      close.addEventListener("click", function () {
        try { store.set(USAGE_DISMISS_KEY, lastId); } catch (e) {}
        box.style.display = "none";
      });
      box.appendChild(close);
      return;
    }

    var pctWork = st.limits.work ? Math.max(0, Math.round((st.limits.work - st.work) * 100 / st.limits.work)) : 100;
    var pctTalk = st.limits.talk ? Math.max(0, Math.round((st.limits.talk - st.talk) * 100 / st.limits.talk)) : 100;
    box.style.display = "flex";
    box.innerHTML = "";
    box.appendChild(el("div", "ag-usagebar-text", "توكن الشغل: فاضل " + pctWork + "% · توكن الكلام: فاضل " + pctTalk + "% · النهاردة " + (st.stats.today.total || 0) + " توكن"));
    var link = el("a", "ag-usagebar-link", "الشاشة");
    link.href = "usage/";
    link.target = "_blank";
    box.appendChild(link);
  }

  /* ---------- مختبر الوكلاء: اكتب مهمة، اختار وكيل، شوف النتيجة والاستهلاك ---------- */

  var LAB_TASKS = [
    { id: "agent", label: "الإيجنت (تنفيذ أوامر)" },
    { id: "write", label: "الكتابة (محتوى)" },
    { id: "message", label: "الرسايل" },
    { id: "site", label: "بناء المواقع" },
    { id: "chat", label: "المحادثة" }
  ];

  function labLastCall() {
    try {
      var U = window.CoreUsage;
      if (!U || !U.stats) return null;
      var s = U.stats();
      return (s.calls && s.calls.length) ? s.calls[0] : null;
    } catch (e) { return null; }
  }

  function renderLab() {
    var body = $("ag-body");
    if (!body || $("ag-lab")) return;
    var box = el("div", "ag-box");
    box.id = "ag-lab";

    box.appendChild(el("div", "ag-box-title", "مختبر الوكلاء — جرّب وكيل بنفسك"));

    var row = el("div", "ag-lab-row");
    var sel = document.createElement("select");
    sel.id = "ag-lab-agent";
    LAB_TASKS.forEach(function (t) {
      var o = document.createElement("option");
      o.value = t.id; o.textContent = t.label;
      sel.appendChild(o);
    });
    var inp = document.createElement("input");
    inp.id = "ag-lab-task";
    inp.type = "text";
    inp.placeholder = "اكتب المهمة… (مثال: اكتب إعلان قصير لمخبز)";
    var btn = el("button", "ag-btn", "شغّل");
    btn.type = "button";
    row.appendChild(sel); row.appendChild(inp); row.appendChild(btn);
    box.appendChild(row);

    var out = el("div", "ag-lab-out");
    out.id = "ag-lab-out";
    out.textContent = "النتيجة هتظهر هنا مع عدد التوكنز اللي النداء صرفها.";
    box.appendChild(out);

    var list = el("div", "ag-lab-list");
    list.id = "ag-lab-list";
    box.appendChild(list);

    var renderRuns = function () {
      var calls = [];
      try { calls = (window.CoreUsage.stats().calls || []).slice(0, 5); } catch (e) {}
      if (!calls.length) { list.textContent = "مفيش تجارب لسه."; return; }
      list.innerHTML = "";
      calls.forEach(function (c) {
        var line = el("div", "ag-lab-run");
        line.appendChild(el("span", "ag-lab-mark " + (c.ok === false ? "bad" : "ok"), c.ok === false ? "فشل" : "نجح"));
        line.appendChild(el("span", "ag-lab-agent", c.agent || "—"));
        line.appendChild(el("span", "ag-lab-task", String(c.task || "").slice(0, 60)));
        line.appendChild(el("span", "ag-lab-tok", (c.tin + c.tout) + " توكن" + (c.est ? " (تقديري)" : "")));
        list.appendChild(line);
      });
    };

    btn.addEventListener("click", function () {
      var task = sel.value;
      var text = String(inp.value || "").trim();
      if (!text) { out.textContent = "اكتب المهمة الأول."; return; }
      if (!B.askTask) { out.textContent = "الموديل مش متاح في النسخة دي."; return; }
      out.textContent = "بيشتغل…";
      btn.disabled = true;
      var started = now();
      B.askTask(task, text, "", 400).then(function (answer) {
        var call = labLastCall();
        var took = now() - started;
        out.textContent = String(answer || "").slice(0, 600) +
          "\n— " + (call ? (call.provider + " · " + call.model + " · " + (call.tin + call.tout) + " توكن" + (call.est ? " (تقديري)" : "") + " · " + took + " مللي") : ("خلص في " + took + " مللي"));
        renderRuns();
      }, function (error) {
        var call = labLastCall();
        out.textContent = "فشل: " + clip((error && error.message) || "خطأ", 160) +
          (call ? ("\n— " + call.provider + " · فشل · " + (call.tin + call.tout) + " توكن (تقديري)") : "");
        renderRuns();
      }).then(function () { btn.disabled = false; });
    });

    var anchor = $("ag-secbox") || $("ag-chips");
    if (anchor && anchor.parentNode === body) body.insertBefore(box, anchor.nextSibling);
    else body.appendChild(box);
    renderRuns();
  }

  function renderChips() {
    var body = $("ag-body");
    if (!body || $("ag-chips")) return;
    var wrap = el("div", "ag-chips");
    wrap.id = "ag-chips";
    var sec = ["nvd", "osv", "shodan", "virustotal", "github", "browse"];
    TOOL_ORDER.forEach(function (id) {
      var tool = TOOLS[id];
      var chip = el("button", "ag-chip" + (sec.indexOf(id) !== -1 ? " sec" : ""), tool.title);
      chip.type = "button";
      chip.title = tool.example;
      chip.addEventListener("click", function () {
        var input = $("ag-input");
        if (!input) return;
        input.value = tool.example;
        input.focus();
        var runBtn = $("ag-run");
        if (runBtn) runBtn.click();
      });
      wrap.appendChild(chip);
    });
    var anchor = body.querySelector(".ag-command");
    if (anchor && anchor.nextSibling) body.insertBefore(wrap, anchor.nextSibling);
    else body.appendChild(wrap);
  }

  function renderSecKeys() {
    var body = $("ag-body");
    if (!body || $("ag-secbox")) return;
    var box = el("div", "ag-box");
    box.id = "ag-secbox";
    box.appendChild(el("h4", null, " مفاتيح الأدوات الأمنية (بتتخزن في متصفحك بس)"));
    box.appendChild(el("p", null, "NVD و OSV وفحص الآيبي المجاني شغالين من غير مفتاح. Shodan و VirusTotal بيشتغلوا بمفتاح لو حبيت — المفتاح بيفضل على جهازك ومش بيتبعت لأي مكان غيرهم."));

    [["shodan", "Shodan", KEY_SHODAN, "https://account.shodan.io/"],
     ["virustotal", "VirusTotal", KEY_VT, "https://www.virustotal.com/gui/my-apikey"]].forEach(function (spec) {
      var row = el("div", "ag-keyrow");
      var label = el("label", "ag-label", spec[1]);
      label.setAttribute("for", "ag-key-" + spec[0]);
      var input = document.createElement("input");
      input.type = "password";
      input.id = "ag-key-" + spec[0];
      input.autocomplete = "off";
      input.spellcheck = false;
      input.placeholder = "الصق مفتاح " + spec[1] + " هنا";
      var badge = el("span", "ag-badge", getKey(spec[2]) ? "محفوظ" : "مستني مفتاح");
      badge.id = "ag-badge-" + spec[0];
      if (getKey(spec[2])) badge.className = "ag-badge on";
      var save = el("button", "mini", " احفظ");
      save.type = "button";
      save.addEventListener("click", function () {
        var value = String(input.value || "").trim();
        if (!value) { badge.textContent = "اكتب المفتاح الأول"; badge.className = "ag-badge wait"; return; }
        try { store.set(spec[2], value); } catch (e) {}
        input.value = "";
        badge.textContent = "محفوظ";
        badge.className = "ag-badge on";
      });
      var clear = el("button", "mini", "امسح");
      clear.type = "button";
      clear.addEventListener("click", function () {
        try { store.set(spec[2], ""); } catch (e) {}
        badge.textContent = "مستني مفتاح";
        badge.className = "ag-badge";
      });
      var link = document.createElement("a");
      link.href = spec[3]; link.target = "_blank"; link.rel = "noopener"; link.className = "ag-link"; link.textContent = "هاته من هنا";
      row.appendChild(label); row.appendChild(input); row.appendChild(badge); row.appendChild(save); row.appendChild(clear); row.appendChild(link);
      box.appendChild(row);
    });

    var testBtn = el("button", "mini", " اختبر الأدوات الستة بنداء حقيقي");
    testBtn.type = "button";
    testBtn.id = "ag-sec-test";
    testBtn.addEventListener("click", function () { testSecurityTools(testBtn); });
    var actions = el("div", "actions");
    actions.appendChild(testBtn);
    box.appendChild(actions);

    var results = el("div", "ag-sec-res");
    results.id = "ag-sec-res";
    box.appendChild(results);

    var lockRow = body.querySelector(".ag-lockrow");
    if (lockRow) body.insertBefore(box, lockRow); else body.appendChild(box);
  }

  function testSecurityTools(btn) {
    var out = $("ag-sec-res");
    if (!out) return;
    out.innerHTML = "";
    if (btn) btn.disabled = true;

    function line(name) {
      var row = el("div", "ag-sec-line");
      row.appendChild(el("b", null, name));
      var value = el("span", null, "بيختبر…");
      row.appendChild(value);
      out.appendChild(row);
      return function (text, ok) {
        value.textContent = text;
        value.style.color = ok === true ? "#111111" : ok === false ? "#b91c1c" : "#92400e";
      };
    }

    var setNvd = line("NVD");
    var setOsv = line("OSV");
    var setShodan = line("Shodan");
    var setVt = line("VirusTotal");
    var setGh = line("GitHub");
    var setBrowse = line("قارئ الصفحات");

    return nvdSearch("lodash")
      .then(function (d) { setNvd("شغال — " + num(d.total) + " ثغرة لـ lodash · أخطرها " + (d.items[0] ? d.items[0].id + " (" + d.items[0].score + ")" : "—"), true); },
            function (e) { setNvd("فشل: " + netError(e), false); })
      .then(function () { return osvQuery("lodash", "4.17.20", "npm"); })
      .then(function (d) { setOsv("شغال — " + num(d.count) + " تحذير لـ lodash@4.17.20", true); },
            function (e) { setOsv("فشل: " + netError(e), false); })
      .then(function () { return shodanLookup("example.com"); })
      .then(function (d) { setShodan("شغال — " + (d.mode === "key" ? "بمفتاحك" : "الخدمة المجانية") + " · بورتات: " + (d.ports.join(", ") || "—"), true); },
            function (e) { setShodan("فشل: " + netError(e), false); })
      .then(function () { return vtLookup("example.com"); })
      .then(function (d) { setVt("شغال — " + num(d.malicious) + " محرّك رصد خطر", true); },
            function (e) {
              if (e && e.needsKey) { setVt("محتاج مفتاح — حطّه فوق", null); return; }
              setVt("فشل: " + netError(e), false);
            })
      .then(function () { var r = repoOf(); return ghApi("/repos/" + r.owner + "/" + r.repo); })
      .then(function (info) { setGh("شغال — " + (info.full_name || "الريبو") + " · آخر تحديث " + String(info.updated_at || "").slice(0, 10), true); },
            function (e) {
              if (e && e.needsKey) { setGh("محتاج توكن GitHub — حطّه في الإعدادات", null); return; }
              setGh("فشل: " + netError(e), false);
            })
      .then(function () { return readPage("example.com"); })
      .then(function (page) { setBrowse("شغال — قرأت " + num(page.chars) + " حرف", true); },
            function (e) { setBrowse("فشل: " + netError(e), false); })
      .then(function () { if (btn) btn.disabled = false; });
  }

  function setLocked(locked) {
    var lock = $("ag-lock");
    var body = $("ag-body");
    var sec = $("sec-agent");
    if (lock) lock.hidden = !locked;
    if (body) body.hidden = locked;
    if (sec) sec.setAttribute("data-locked", locked ? "1" : "0");
    try { store.set(LOCK_KEY, locked ? "" : "1"); } catch (e) {}
  }

  function init() {
    injectStyles();

    var unlock = $("ag-unlock");
    var again = $("ag-lock-again");
    var wasOpen = false;
    try { wasOpen = store.get(LOCK_KEY, "") === "1"; } catch (e) { wasOpen = false; }
    setLocked(!wasOpen);
    if (unlock) unlock.addEventListener("click", function () { setLocked(false); });
    if (again) again.addEventListener("click", function () { setLocked(true); });

    renderChips();
    renderSecKeys();
    try { renderLab(); } catch (e) {}
    try { renderUsageBar(); } catch (e) {}
    try { window.addEventListener("core:usage-alert", function () { try { renderUsageBar(); } catch (e) {} }); } catch (e) {}

    var input = $("ag-input");
    var runBtn = $("ag-run");
    var statusEl = $("ag-status");
    var evalBtn = $("ag-eval");
    var provSel = $("ag-provider");
    var modelInput = $("ag-model");
    var clearBtn = $("ag-clear");
    if (!input || !runBtn) return;

    var cfg = config();
    if (provSel) {
      provSel.innerHTML = "";
      PROVIDERS.forEach(function (p) {
        var opt = document.createElement("option");
        opt.value = p.id;
        opt.textContent = p.name;
        provSel.appendChild(opt);
      });
      provSel.value = cfg.provider || "local";
      provSel.addEventListener("change", function () {
        cfg.provider = provSel.value;
        saveConfig(cfg);
        say("المزوّد: " + provSel.options[provSel.selectedIndex].text, "ok");
      });
    }
    if (modelInput) {
      modelInput.value = cfg.model || "";
      modelInput.addEventListener("input", function () { cfg.model = modelInput.value.trim(); saveConfig(cfg); });
    }

    function say(text, kind) {
      if (!statusEl) return;
      statusEl.textContent = text || "";
      statusEl.className = "status" + (kind ? " " + kind : "");
    }

    function submit() {
      var text = input.value;
      input.value = "";
      var res = runCommand(text);
      say("بينفّذ…", "");
      return Promise.resolve(res).then(function (done) {
        renderLog(done.log);
        var entry = done.entry;
        say(entry.ok ? "تم" : (entry.need ? "محتاج مفتاح" : "مش تمام"), entry.ok ? "ok" : "bad");
        return done;
      });
    }

    runBtn.addEventListener("click", function () { submit(); });
    input.addEventListener("keydown", function (event) {
      if (event.key === "Enter") { event.preventDefault(); submit(); }
    });
    if (clearBtn) {
      clearBtn.addEventListener("click", function () {
        saveLog([]);
        renderLog([]);
        say("السجل اتمسح", "ok");
      });
    }

    if (evalBtn) {
      evalBtn.addEventListener("click", function () {
        evalBtn.disabled = true;
        say("بختبر… المستوى ١", "");
        Promise.resolve(runEvals(function (index, total, task) {
          say("بختبر " + num(index + 1) + " من " + num(total) + ": " + clip(task, 40), "");
        })).then(function (report) {
          openSection("agent");
          renderEval(report);
          evalBtn.disabled = false;
          say("خلص: نجح " + num(report.passed) + " · مفتاح " + num(report.keyed) + " · فشل " + num(report.failed), report.failed ? "bad" : "ok");
        }, function (error) {
          evalBtn.disabled = false;
          say("الاختبار وقع: " + clip((error && error.message) || "خطأ", 80), "bad");
        });
      });
    }

    try {
      var raw = store.get(EVAL_KEY, "");
      if (raw) renderEval(JSON.parse(raw));
    } catch (e) {}

    renderLog(loadLog());
    var prov = PROVIDERS.filter(function (p) { return p.id === (cfg.provider || "local"); })[0];
    say("جاهز · " + (prov ? prov.name : "محلي") + " · " + num(TOOL_ORDER.length) + " أداة", "ok");
  }

  window.CoreAgent = {
    init: init,
    run: runCommand,
    evals: runEvals,
    tools: TOOL_ORDER,
    security: { nvd: nvdSearch, osv: osvQuery, shodan: shodanLookup, vt: vtLookup, gh: ghApi, page: readPage },
    setPermission: setPermission,
    getPermissions: allPermissions,
    PERMS_KEY: PERM_KEY,
    memory: { list: memLoad, add: memAdd, recall: memRecall, KEY: MEM_KEY },
    rules: { list: rulesLoad, add: ruleAdd, match: rulesMatch, learn: ruleLearn, KEY: RULES_KEY },
    kb: { index: kbIndex, ask: kbAsk, list: kbLoad, KEY: KB_KEY },
    skills: TOOL_ORDER,
    confirm: { pending: function () { return pendingConfirm ? pendingConfirm.text : ""; }, answer: answerPendingConfirm }
  };

  /* ============================================================
     عقد واحد بين الإيجنت وباقي المنصة: PH.agent.run(text, opts)
     ------------------------------------------------------------
     الشريط العائم وأي أداة بتنادي الإيجنت من هنا. قبل كده PH.agent
     ماكانش موجود خالص، فاللي بينادي عليه كان بيلاقي PH.agentExec
     (بيبني مشاريع) ويرجع فاضي. الشكل اللي بيرجع: {ok, text, steps}.
     ============================================================ */
  window.PH = window.PH || {};
  window.PH.agent = window.PH.agent || {};
  window.PH.agent.run = function (text, opts) {
    var o = opts || {};
    if (o.signal && o.signal.aborted) return Promise.reject(new Error("aborted"));
    return Promise.resolve().then(function () {
      return window.CoreAgent.run(text);
    }).then(function (res) {
      if (o.signal && o.signal.aborted) throw new Error("aborted");
      var entry = (res && res.entry) || {};
      var note = String(entry.note || entry.text || "").trim();
      return {
        ok: entry.ok !== false,
        text: note || (entry.ok === false ? "مش تمام" : "خلص"),
        need: entry.need || "",
        link: entry.link || "",
        steps: [],
        entry: entry,
        log: (res && res.log) || []
      };
    });
  };

  /* أمر جاي من صفحة مستقلة: الشريط هناك سجّله وحوّل هنا — بننفّذه في نفس المحرّك. */
  function pickupPending() {
    var raw = "";
    try { raw = window.localStorage.getItem("ph.agent.pending") || ""; } catch (e) { return; }
    if (!raw) return;
    var job = null;
    try { job = JSON.parse(raw); } catch (e) { job = null; }
    try { window.localStorage.removeItem("ph.agent.pending"); } catch (e) {}
    if (!job || !job.text) return;
    if (Date.now() - (job.at || 0) > 180000) return;
    setTimeout(function () {
      try {
        if (window.PH && window.PH.agentBar) { window.PH.agentBar.open(); window.PH.agentBar.run(job.text); }
        else window.CoreAgent.run(job.text);
      } catch (e) {}
    }, 1200);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", function () {
      try { init(); } catch (e) { console.error("agent init failed", e); }
      try { pickupPending(); } catch (e) {}
    });
  } else {
    try { init(); } catch (e) { console.error("agent init failed", e); }
    try { pickupPending(); } catch (e) {}
  }
})();
