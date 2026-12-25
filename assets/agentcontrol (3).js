/* ============================================================
   تحكم الإيجنت — كل حاجة الإيجنت بيستخدمها في مكان واحد
   ------------------------------------------------------------
   • كل أداة وكل قدرة وكل اتصال خارجي = صف، وجنبه مفتاح تشغيل/إيقاف.
   • المفتاح بيتحفظ في جدول agent_settings على سوبابيز (RLS: صاحب
     الحساب بس يقرا ويكتب)، ونسخة محلية على الجهاز عشان يشتغل من
     غير نت ومن غير حساب.
   • agent.js بيقرا نفس الحالة قبل أي تنفيذ: لو الأداة مقفولة،
     الإيجنت ميشغّلهاش ويرجّع رسالة واضحة إنها مقفولة من المستخدم.
   • قسم «احتياجات»: كل حاجة محتاجة مفتاح وحالتها، وخانة المفتاح
     جنبها. المفاتيح بتفضل على الجهاز (localStorage) — مش في الكود
     ومش في الصفحة.
   • سجل: آخر ٢٠ عملية للإيجنت من سجل التنفيذ الحقيقي.
   ============================================================ */

(function () {
  "use strict";

  var B = window.CoreBridge;
  if (!B) return;

  var store = B.store;

  var CACHE_KEY = "agent.settings.v1";     // نسخة محلية: { "nvd": true, ... }
  var LOG_KEY = "agent.log.v1";            // نفس سجل agent.js
  var SB_URL = "https://jbmhwoxrvcokvsaerlla.supabase.co";
  var SB_KEY = "sb_publishable_OSzoNao4Kz4uGyq3m-Lx3g_P4VwBqqa";
  var TABLE = "agent_settings";

  /* ---------- قايمة الصفوف ---------- */

  var GROUPS = [
    {
      id: "tools",
      title: "الأدوات الستة",
      note: "أدوات الفحص والتنفيذ اللي الإيجنت بينادي عليها.",
      items: [
        { id: "nvd", label: "NVD", desc: "ثغرات معروفة (CVE) لأي مكتبة أو برنامج.", need: "" },
        { id: "osv", label: "OSV", desc: "ثغرات المكتبات بإصداراتها — npm وغيرها.", need: "" },
        { id: "shodan", label: "Shodan", desc: "بورتات وخدمات دومين أو آي بي.", need: "shodan" },
        { id: "virustotal", label: "VirusTotal", desc: "سمعة ملف أو دومين عند ٩٠+ محرّك.", need: "virustotal" },
        { id: "github", label: "GitHub", desc: "فحص المستودع: أسرار مسرّبة وكوميتات.", need: "github" },
        { id: "browse", label: "Playwright / قارئ الصفحات", desc: "يقرا صفحة ويب كاملة ويرجّع نصها.", need: "" }
      ]
    },
    {
      id: "caps",
      title: "القدرات",
      note: "شغل الإيجنت نفسه: يبني، يراجع، يخترع، ينشر.",
      items: [
        { id: "invent", label: "اختراع واقتراح أفكار", desc: "٣–٥ أفكار جديدة قابلة للتنفيذ لمشكلة أو مجال.", need: "" },
        { id: "code", label: "كتابة كود وتنفيذه", desc: "يحسب وينفّذ كود ويكتب حل.", need: "" },
        { id: "test", label: "اختبار كود", desc: "سلّم الاختبارات الآلي: كل مهمة نجاح أو فشل.", need: "" },
        { id: "review", label: "مراجعة كود", desc: "يقرا كود ويطلّع الملاحظات والمخاطر.", need: "" },
        { id: "vulnreport", label: "تقرير ثغرات للكود", desc: "تقرير ثغرات مفهوم مع طريقة الإصلاح.", need: "" },
        { id: "security", label: "تحليل أمني", desc: "فحص أمان اللوحة والأدوات اللي شغالة.", need: "" },
        { id: "site", label: "بناء موقع", desc: "يبني صفحة كاملة من طلب واحد.", need: "" },
        { id: "publish", label: "نشر", desc: "يرفع الموقع ويطلّع لينك حقيقي.", need: "github" },
        { id: "image", label: "صور", desc: "توليد صورة من وصف.", need: "cf" },
        { id: "video", label: "فيديو", desc: "تسجيل فيديو من الشرائح.", need: "" },
        { id: "search", label: "بحث ويب", desc: "بحث سريع وروابط حقيقية.", need: "cf" },
        { id: "analyze", label: "تحليل بيانات", desc: "أرقام اللوحة: إجماليات واتجاهات.", need: "" },
        { id: "summarize", label: "تلخيص ملفات", desc: "يقرا ملف ويلخّصه.", need: "" },
        { id: "plan", label: "خطة مشروع", desc: "خطة في خطوات لمشروع.", need: "" },
        { id: "ask", label: "سؤال حر بالموديل", desc: "أي سؤال يتجاوب من موديل.", need: "model" },
        { id: "export", label: "تصدير تقرير", desc: "ينزّل تقرير بكل العمليات.", need: "" }
      ]
    },
    {
      id: "panel",
      title: "أدوات اللوحة",
      note: "حركة جوه اللوحة نفسها: فتح قسم، عدّ، تقرير.",
      items: [
        { id: "open", label: "فتح الأقسام", desc: "ينقلك لأي شاشة في اللوحة.", need: "" },
        { id: "count", label: "عدّ الأرقام", desc: "كام فاتورة وصنف وعميل ومصروف.", need: "" },
        { id: "report", label: "تقرير سريع", desc: "ملخّص حالة اللوحة النهاردة.", need: "" }
      ]
    },
    {
      id: "conns",
      title: "الاتصالات الخارجية",
      note: "لو قفلت اتصال، الإيجنت مش هيستخدمه ومش هيحاول.",
      items: [
        { id: "conn-cloudflare", label: "Cloudflare", desc: "وركر البحث + توليد الصور.", need: "cf" },
        { id: "conn-supabase", label: "Supabase", desc: "دوال النشر والصور.", need: "supabase" },
        { id: "conn-github", label: "GitHub", desc: "فحص المستودع والنشر.", need: "github" },
        { id: "conn-google", label: "Google", desc: "موديل Gemini في الإجابات.", need: "model" }
      ]
    }
  ];

  var LABELS = {};
  GROUPS.forEach(function (group) {
    group.items.forEach(function (item) { LABELS[item.id] = item.label; });
  });

  /* ---------- الاحتياجات (المفاتيح) ---------- */

  var NEEDS = [
    {
      id: "shodan", label: "Shodan", storeKey: "core.key.shodan", optional: true,
      url: "https://account.shodan.io/", placeholder: "الصق مفتاح Shodan",
      note: "اختياري — من غير مفتاح بيستخدم الخدمة المجانية."
    },
    {
      id: "virustotal", label: "VirusTotal", storeKey: "core.key.virustotal",
      url: "https://www.virustotal.com/gui/my-apikey", placeholder: "الصق مفتاح VirusTotal",
      note: "لازم لفحص الملفات والدومينات."
    },
    {
      id: "github", label: "توكن GitHub", storeKey: "path.gh.token",
      url: "https://github.com/settings/tokens", placeholder: "الصق توكن GitHub",
      note: "صلاحية Contents = Read and write — للنشر وفحص المستودع."
    },
    {
      id: "cf", label: "توكن Cloudflare", storeKey: "core.cf.token",
      url: "https://dash.cloudflare.com/profile/api-tokens", placeholder: "الصق توكن Cloudflare",
      note: "لتوليد الصور ونشر المواقع."
    },
    {
      id: "model", label: "مفتاح موديل", storeKey: "", many: ["core.key.groq", "core.key.google", "core.key.openrouter_free", "core.key.deepseek", "core.key.anthropic"],
      url: "https://console.groq.com/keys", placeholder: "الصق مفتاح Groq",
      note: "أي مزوّد — Groq مجاني وبيشتغل على طول."
    }
  ];

  /* ---------- الحالة ---------- */

  var cache = null;
  var source = "local";     // local | cloud
  var syncNote = "";

  function readCache() {
    try {
      var raw = store.get(CACHE_KEY, "");
      var data = raw ? JSON.parse(raw) : null;
      return data && typeof data === "object" ? data : {};
    } catch (e) { return {}; }
  }

  function state() {
    if (!cache) cache = readCache();
    return cache;
  }

  function isOn(id) {
    return state()[id] !== false;
  }

  function saveCache() {
    try { store.set(CACHE_KEY, JSON.stringify(state())); } catch (e) {}
  }

  function setOn(id, on) {
    state()[id] = !!on;
    saveCache();
    push(id, !!on);
    document.dispatchEvent(new CustomEvent("core:agent-settings", { detail: { key: id, on: !!on } }));
    // عقد مشترك مع باقي أجزاء الإيجنت
    document.dispatchEvent(new CustomEvent("agent:perm", { detail: { id: id, key: id, on: !!on, enabled: !!on } }));
    mirrorPerms();
  }

  /* ---------- عقد الأذونات المشترك ----------
     أي جزء تاني في الإيجنت بيقرا من هنا: نفس الحالة بنفس الأسماء. */
  var PERMS_KEY = "agent.perms.v1";

  function mirrorPerms() {
    try { store.set(PERMS_KEY, JSON.stringify(state())); } catch (e) {}
  }

  function attachContract() {
    var A = window.CoreAgent;
    if (!A) return false;
    A.getPermissions = function () {
      var copy = {};
      var s = state();
      Object.keys(s).forEach(function (k) { copy[k] = s[k] !== false; });
      return copy;
    };
    A.setPermission = function (id, on) { setOn(id, on !== false); };
    A.isAllowed = function (id) { return isOn(id); };
    return true;
  }

  /* ---------- سوبابيز ---------- */

  function session() {
    var raw = null;
    try { raw = JSON.parse(store.get("core.auth.session", "") || "null"); } catch (e) { raw = null; }
    if (raw && raw.token) return { token: raw.token };
    try { raw = JSON.parse(store.get("core.sb.session", "") || "null"); } catch (e) { raw = null; }
    if (raw && raw.access_token) return { token: raw.access_token };
    return null;
  }

  function rest(path, options) {
    var s = session();
    if (!s) return Promise.reject(new Error("no-session"));
    var opts = options || {};
    return fetch(SB_URL + "/rest/v1" + path, {
      method: opts.method || "GET",
      headers: {
        "apikey": SB_KEY,
        "Authorization": "Bearer " + s.token,
        "Content-Type": "application/json",
        "Prefer": opts.prefer || "return=minimal"
      },
      body: opts.body ? JSON.stringify(opts.body) : undefined
    }).then(function (response) {
      if (!response.ok) {
        return response.text().then(function (text) {
          var err = new Error("HTTP " + response.status + " " + String(text || "").slice(0, 120));
          err.status = response.status;
          throw err;
        });
      }
      if (opts.raw) return response;
      return response.text().then(function (text) {
        try { return text ? JSON.parse(text) : null; } catch (e) { return null; }
      });
    });
  }

  function push(id, on) {
    if (!session()) { source = "local"; return; }
    rest("/" + TABLE + "?on_conflict=user_id,key", {
      method: "POST",
      prefer: "resolution=merge-duplicates,return=minimal",
      body: [{ key: id, enabled: !!on, updated_at: new Date().toISOString() }]
    }).then(function () {
      source = "cloud";
      syncNote = "";
      paintStatus();
    }, function (error) {
      syncNote = (error && error.status === 401) ? "الجلسة انتهت — سجّل دخولك تاني عشان يتحفظ في حسابك." : "الحفظ في السحابة مش شغال دلوقتي — محفوظ على الجهاز.";
      source = "local";
      paintStatus();
    });
  }

  function loadRemote() {
    if (!session()) { source = "local"; paintStatus(); return Promise.resolve(false); }
    return rest("/" + TABLE + "?select=key,enabled", { prefer: "return=representation" }).then(function (rows) {
      var merged = state();
      var count = 0;
      (rows || []).forEach(function (row) {
        if (!row || !row.key) return;
        merged[row.key] = row.enabled !== false;
        count += 1;
      });
      cache = merged;
      saveCache();
      source = "cloud";
      syncNote = "";
      // أي مفتاح محلي مش موجود في السحابة بيتبعت
      var remote = {};
      (rows || []).forEach(function (row) { if (row && row.key) remote[row.key] = true; });
      Object.keys(merged).forEach(function (key) { if (!remote[key]) push(key, merged[key]); });
      paintStatus();
      return count > 0;
    }, function (error) {
      source = "local";
      syncNote = (error && error.status === 401) ? "الجلسة انتهت — الحفظ على الجهاز بس لحد ما تدخل تاني." : "مش قادر أوصل للسحابة — الحفظ على الجهاز.";
      paintStatus();
      return false;
    });
  }

  /* ---------- مساعدات ---------- */

  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }

  function stamp(ms) {
    var d = new Date(ms || 0);
    if (isNaN(d.getTime())) return "—";
    return ("0" + d.getHours()).slice(-2) + ":" + ("0" + d.getMinutes()).slice(-2);
  }

  function ar(n) {
    try { return Number(n).toLocaleString("ar-EG"); } catch (e) { return String(n); }
  }

  function clip(text, max) {
    var t = String(text == null ? "" : text).replace(/\s+/g, " ").trim();
    return t.length > max ? t.slice(0, max) + "…" : t;
  }

  function needOf(id) {
    var found = null;
    NEEDS.forEach(function (need) { if (need.id === id) found = need; });
    return found;
  }

  function needReady(needId) {
    if (!needId) return true;
    var need = needOf(needId);
    if (!need) return true;
    if (need.many) {
      return need.many.some(function (key) { return String(store.get(key, "") || "").trim().length > 4; });
    }
    if (need.id === "supabase") return !!session();
    return String(store.get(need.storeKey, "") || "").trim().length > 4;
  }

  function readLog() {
    try {
      var list = JSON.parse(store.get(LOG_KEY, "[]"));
      return Array.isArray(list) ? list : [];
    } catch (e) { return []; }
  }

  /* ---------- الرسم ---------- */

  var root = null;
  var statusEl = null;
  var groupsHost = null;
  var needsHost = null;
  var logHost = null;
  var switches = {};

  function injectStyles() {
    if (document.getElementById("ac-style")) return;
    var css = [
      "#sec-agentcontrol .ac-sum{display:flex;flex-wrap:wrap;gap:8px;margin:10px 0 14px}",
      "#sec-agentcontrol .ac-pill{background:var(--accent-soft);border:1px solid #cfe4e0;border-radius:999px;padding:4px 12px;font-size:12.5px;color:var(--accent)}",
      "#sec-agentcontrol .ac-pill.off{background:#fdeceb;border-color:#f6cfcc;color:#a3271f}",
      "#sec-agentcontrol .ac-pill.wait{background:var(--warn-soft);border-color:#f3dfc2;color:var(--warn)}",
      "#sec-agentcontrol .ac-note{font-size:12.5px;color:var(--muted);margin:0 0 10px}",
      "#sec-agentcontrol .ac-group{border:1px solid var(--line);border-radius:var(--radius);background:var(--card);margin:0 0 14px;overflow:hidden}",
      "#sec-agentcontrol .ac-group-head{padding:10px 14px;background:#fbfaf8;border-bottom:1px solid var(--line)}",
      "#sec-agentcontrol .ac-group-head h3{margin:0;font-size:15px}",
      "#sec-agentcontrol .ac-group-head p{margin:2px 0 0;font-size:12px;color:var(--muted)}",
      "#sec-agentcontrol .ac-row{display:flex;align-items:center;gap:10px;padding:11px 14px;border-bottom:1px solid #f1efea;min-height:56px}",
      "#sec-agentcontrol .ac-row:last-child{border-bottom:0}",
      "#sec-agentcontrol .ac-info{flex:1;min-width:0}",
      "#sec-agentcontrol .ac-label{font-size:14.5px;font-weight:600;display:flex;align-items:center;gap:6px;flex-wrap:wrap}",
      "#sec-agentcontrol .ac-desc{font-size:12.5px;color:var(--muted);line-height:1.6}",
      "#sec-agentcontrol .ac-tag{font-size:11px;border-radius:999px;padding:1px 8px;border:1px solid #f3dfc2;background:var(--warn-soft);color:var(--warn);font-weight:400}",
      "#sec-agentcontrol .ac-sw{flex:0 0 auto;width:52px;height:30px;border-radius:999px;border:1px solid #d8d4cc;background:#e9e6e0;position:relative;padding:0;transition:background .15s ease,border-color .15s ease}",
      "#sec-agentcontrol .ac-sw .ac-knob{position:absolute;top:3px;right:3px;width:22px;height:22px;border-radius:50%;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.18);transition:right .15s ease}",
      "#sec-agentcontrol .ac-sw[aria-checked=true]{background:var(--accent);border-color:var(--accent)}",
      "#sec-agentcontrol .ac-sw[aria-checked=true] .ac-knob{right:calc(100% - 25px)}",
      "#sec-agentcontrol .ac-sw:disabled{opacity:.5}",
      "#sec-agentcontrol .ac-need{display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:11px 14px;border-bottom:1px solid #f1efea}",
      "#sec-agentcontrol .ac-need:last-child{border-bottom:0}",
      "#sec-agentcontrol .ac-need-info{flex:1 1 160px;min-width:140px}",
      "#sec-agentcontrol .ac-need-info b{font-size:14px;font-weight:600}",
      "#sec-agentcontrol .ac-need-info span{display:block;font-size:12px;color:var(--muted);line-height:1.6}",
      "#sec-agentcontrol .ac-state{font-size:12px;border-radius:999px;padding:3px 10px;border:1px solid #a7f3d0;background:#ecfdf5;color:#065f46;white-space:nowrap}",
      "#sec-agentcontrol .ac-state.bad{background:var(--warn-soft);border-color:#f3dfc2;color:var(--warn)}",
      "#sec-agentcontrol .ac-key{flex:1 1 100%;display:flex;gap:6px;align-items:center}",
      "#sec-agentcontrol .ac-key input{flex:1;min-width:0;padding:9px 10px;border:1px solid var(--line);border-radius:10px;font:inherit;font-size:13px;background:#fff}",
      "#sec-agentcontrol .ac-key button{padding:8px 12px;font-size:13px}",
      "#sec-agentcontrol .ac-mini{font-size:12px;color:var(--accent);text-decoration:none}",
      "#sec-agentcontrol .ac-log{display:flex;flex-direction:column}",
      "#sec-agentcontrol .ac-logrow{display:flex;gap:8px;align-items:baseline;font-size:12.5px;padding:7px 0;border-bottom:1px dashed #eceef2}",
      "#sec-agentcontrol .ac-logrow:last-child{border-bottom:0}",
      "#sec-agentcontrol .ac-t{color:#9aa0ad;font-variant-numeric:tabular-nums;min-width:44px}",
      "#sec-agentcontrol .ac-tool{background:#f3f4f6;border-radius:6px;padding:1px 7px;font-size:11px;color:#4b5563}",
      "#sec-agentcontrol .ac-ok{color:#047857;font-weight:700}",
      "#sec-agentcontrol .ac-bad{color:#b91c1c;font-weight:700}",
      "#sec-agentcontrol .ac-note2{color:#4b5563;flex:1;min-width:0}",
      "@media (max-width:520px){#sec-agentcontrol .ac-row{padding:10px 11px}#sec-agentcontrol .ac-desc{font-size:12px}}"
    ].join("\n");
    var style = document.createElement("style");
    style.id = "ac-style";
    style.textContent = css;
    (document.head || document.documentElement).appendChild(style);
  }

  function paintStatus() {
    if (!statusEl) return;
    statusEl.innerHTML = "";
    var total = 0;
    var on = 0;
    GROUPS.forEach(function (group) {
      group.items.forEach(function (item) {
        total += 1;
        if (isOn(item.id)) on += 1;
      });
    });
    var pillOn = el("span", "ac-pill", "شغال " + ar(on) + " من " + ar(total));
    statusEl.appendChild(pillOn);
    if (on < total) statusEl.appendChild(el("span", "ac-pill off", "مقفول " + ar(total - on)));
    statusEl.appendChild(el("span", "ac-pill" + (source === "cloud" ? "" : " wait"),
      source === "cloud" ? "محفوظ في حسابك ✓" : "محفوظ على الجهاز"));
    if (syncNote) statusEl.appendChild(el("span", "ac-pill wait", syncNote));
  }

  function rowFor(item) {
    var row = el("div", "ac-row");
    var info = el("div", "ac-info");
    var label = el("div", "ac-label");
    label.appendChild(document.createTextNode(item.label));
    var needId = item.need || "";
    if (needId && !needReady(needId)) label.appendChild(el("span", "ac-tag", "محتاج مفتاح"));
    info.appendChild(label);
    info.appendChild(el("div", "ac-desc", item.desc));
    row.appendChild(info);

    var sw = el("button", "ac-sw");
    sw.type = "button";
    sw.setAttribute("role", "switch");
    sw.setAttribute("aria-checked", isOn(item.id) ? "true" : "false");
    sw.setAttribute("aria-label", item.label + " — تشغيل أو إيقاف");
    sw.appendChild(el("span", "ac-knob"));
    sw.addEventListener("click", function () {
      var next = !isOn(item.id);
      setOn(item.id, next);
      sw.setAttribute("aria-checked", next ? "true" : "false");
      paintStatus();
    });
    switches[item.id] = sw;
    row.appendChild(sw);
    return row;
  }

  function renderGroups() {
    if (!groupsHost) return;
    groupsHost.innerHTML = "";
    switches = {};
    GROUPS.forEach(function (group) {
      var box = el("div", "ac-group");
      var head = el("div", "ac-group-head");
      head.appendChild(el("h3", null, group.title));
      head.appendChild(el("p", null, group.note));
      box.appendChild(head);
      group.items.forEach(function (item) { box.appendChild(rowFor(item)); });
      groupsHost.appendChild(box);
    });
  }

  function renderNeeds() {
    if (!needsHost) return;
    needsHost.innerHTML = "";
    var box = el("div", "ac-group");
    var head = el("div", "ac-group-head");
    head.appendChild(el("h3", null, "احتياجات — المفاتيح"));
    head.appendChild(el("p", null, "المفتاح بيتحفظ في متصفحك انت بس، ومابيتبعتش لأي مكان غير صاحبه."));
    box.appendChild(head);

    NEEDS.forEach(function (need) {
      var row = el("div", "ac-need");
      var info = el("div", "ac-need-info");
      info.appendChild(el("b", null, need.label));
      info.appendChild(el("span", null, need.note));
      row.appendChild(info);

      var ready = needReady(need.id);
      var badge = el("span", "ac-state" + (ready ? "" : " bad"), ready ? "✅ شغال" : (need.optional ? "⚠️ اختياري" : "⚠️ محتاج مفتاح"));
      row.appendChild(badge);

      var keyRow = el("div", "ac-key");
      var input = document.createElement("input");
      input.type = "password";
      input.autocomplete = "off";
      input.spellcheck = false;
      input.placeholder = ready ? "مفتاح محفوظ — الصق واحد جديد لو عايز تغيّره" : need.placeholder;
      keyRow.appendChild(input);

      var save = el("button", "mini", "احفظ");
      save.type = "button";
      save.addEventListener("click", function () {
        var value = String(input.value || "").trim();
        if (value.length < 5) { badge.textContent = "اكتب المفتاح الأول"; badge.className = "ac-state bad"; return; }
        try { store.set(need.storeKey, value); } catch (e) {}
        input.value = "";
        badge.textContent = "✅ شغال";
        badge.className = "ac-state";
        renderGroups();
        paintStatus();
      });
      keyRow.appendChild(save);

      var clear = el("button", "mini ghost", "امسح");
      clear.type = "button";
      clear.setAttribute("aria-label", "امسح المفتاح");
      clear.addEventListener("click", function () {
        try { store.set(need.storeKey, ""); } catch (e) {}
        badge.textContent = "⚠️ محتاج مفتاح";
        badge.className = "ac-state bad";
        renderGroups();
        paintStatus();
      });
      keyRow.appendChild(clear);

      var link = document.createElement("a");
      link.href = need.url;
      link.target = "_blank";
      link.rel = "noopener";
      link.className = "ac-mini";
      link.textContent = "هاته من هنا";
      keyRow.appendChild(link);
      row.appendChild(keyRow);
      box.appendChild(row);
    });

    needsHost.appendChild(box);
  }

  function renderLog() {
    if (!logHost) return;
    logHost.innerHTML = "";
    var box = el("div", "ac-group");
    var head = el("div", "ac-group-head");
    head.appendChild(el("h3", null, "آخر ٢٠ عملية"));
    head.appendChild(el("p", null, "وقت · أداة · نجح ولا فشل — من سجل التنفيذ الحقيقي على الجهاز."));
    box.appendChild(head);
    var list = readLog().slice(-20).reverse();
    if (!list.length) {
      box.appendChild(el("p", "ac-note", "مفيش عمليات لسه. جرّب من قسم «ايجنت»: «افحص الثغرات في lodash»."));
    } else {
      var host = el("div", "ac-log");
      list.forEach(function (item) {
        var row = el("div", "ac-logrow");
        row.appendChild(el("span", "ac-t", stamp(item.at)));
        row.appendChild(el("span", "ac-tool", item.skill || "—"));
        row.appendChild(el("span", item.ok ? "ac-ok" : "ac-bad", item.ok ? "✓" : "✗"));
        row.appendChild(el("span", "ac-note2", clip(item.text || item.note || "", 70)));
        host.appendChild(row);
      });
      box.appendChild(host);
    }
    logHost.appendChild(box);
  }

  function renderAll() {
    renderGroups();
    renderNeeds();
    renderLog();
    paintStatus();
  }

  function build() {
    root = document.getElementById("ac-root");
    if (!root || root.getAttribute("data-ready") === "1") return !!root;
    injectStyles();
    root.setAttribute("data-ready", "1");
    root.innerHTML = "";

    var intro = el("p", "ac-note", "المفتاح اللي جنب أي حاجة هو اللي بيشغّلها ويقفلها. القفل بيتحفظ في حسابك، ولما تقفل حاجة الإيجنت مش هيشغّلها وهيقولك إنها مقفولة منك.");
    root.appendChild(intro);

    statusEl = el("div", "ac-sum");
    root.appendChild(statusEl);

    groupsHost = el("div");
    root.appendChild(groupsHost);

    needsHost = el("div");
    root.appendChild(needsHost);

    logHost = el("div");
    root.appendChild(logHost);

    renderAll();
    loadRemote().then(function () {
      renderGroups();
      paintStatus();
    }, function () {
      renderGroups();
      paintStatus();
    });
    return true;
  }

  window.CoreAgentSettings = {
    isOn: isOn,
    set: setOn,
    label: function (id) { return LABELS[id] || id; },
    groups: GROUPS,
    needs: NEEDS,
    ready: needReady,
    load: loadRemote,
    state: function () { return state(); }
  };

  // لو أي جزء تاني كتب الأذونات قبلنا، بنقراها ونضيفها
  (function adoptPerms() {
    try {
      var raw = store.get(PERMS_KEY, "");
      if (!raw) return;
      var saved = JSON.parse(raw);
      if (!saved || typeof saved !== "object") return;
      var s = state();
      Object.keys(saved).forEach(function (k) { if (!(k in s)) s[k] = saved[k] !== false; });
    } catch (e) {}
  })();

  function boot() {
    try { build(); } catch (error) { console.error("agent control failed", error); }
    try { attachContract(); } catch (error) {}
    mirrorPerms();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }

  // كل عملية جديدة في الإيجنت بتحدّث السجل على طول
  document.addEventListener("core:agent-log", function () {
    if (root && root.getAttribute("data-ready") === "1") renderLog();
  });

  // لما القسم يتفتح: سجّل آخر العمليات وحدّث الحالة
  document.addEventListener("core:section", function (event) {
    var name = event && event.detail && event.detail.name;
    if (name !== "agentcontrol") return;
    if (!build()) return;
    renderLog();
    paintStatus();
    loadRemote().then(function () { renderGroups(); paintStatus(); }, function () {});
  });
})();
