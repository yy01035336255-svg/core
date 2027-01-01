/* ============================================================
   تحكم الإيجنت — شاشة الإيجنت لوحدها (هوية حمراء)
   ------------------------------------------------------------
   • كل حاجة تخص الإيجنت في مكان واحد: أدواته، قدراته، مخزنه،
     سجله، احتياجاته، ومفاتيحه. مفيش تكرار لأدوات المنصة.
   • كل صف بمفتاح تشغيل/إيقاف، والمفتاح بيتحفظ في agent_settings
     على سوبابيز (RLS: صاحب الحساب بس) + نسخة على الجهاز.
   • العقد مع محرّك الإيجنت ثابت:
       localStorage["agent.perms.v1"] = {id: true|false}
       window.CoreAgent.setPermission(id, on) / getPermissions()
       حدث "agent:perm"
   • المخزن: agent_memory (مفتاح/قيمة). السجل: agent_logs (آخر ٢٠).
   ============================================================ */

(function () {
  "use strict";

  var B = window.CoreBridge;
  if (!B) return;
  if (window.CORE_LEGACY_AGENTCONTROL_ENABLED !== true) return;

  var store = B.store;

  var CACHE_KEY = "agent.settings.v1";
  var PERMS_KEY = "agent.perms.v1";
  var LOG_KEY = "agent.log.v1";
  var SB_URL = "https://jbmhwoxrvcokvsaerlla.supabase.co";
  var SB_KEY = "sb_publishable_OSzoNao4Kz4uGyq3m-Lx3g_P4VwBqqa";
  var TABLE = "agent_settings";
  var MEM_TABLE = "agent_memory";
  var LOG_TABLE = "agent_logs";

  /* ---------- الصفوف ---------- */

  var GROUPS = [
    {
      id: "tools",
      title: "الأدوات",
      note: "أدوات الفحص والتنفيذ اللي الإيجنت بينادي عليها.",
      items: [
        { id: "nvd", label: "NVD", desc: "ثغرات معروفة (CVE) لأي مكتبة أو برنامج.", need: "" },
        { id: "osv", label: "OSV", desc: "ثغرات المكتبات بإصداراتها — npm وغيرها.", need: "" },
        { id: "shodan", label: "Shodan", desc: "بورتات وخدمات دومين أو آي بي.", need: "shodan" },
        { id: "virustotal", label: "VirusTotal", desc: "سمعة ملف أو دومين عند 90+ محرّك.", need: "virustotal" },
        { id: "github", label: "GitHub", desc: "فحص المستودع: أسرار مسرّبة وكوميتات.", need: "github" },
        { id: "browse", label: "Playwright / قارئ الصفحات", desc: "يقرا صفحة ويب كاملة ويرجّع نصها.", need: "" }
      ]
    },
    {
      id: "caps",
      title: "القدرات",
      note: "شغل الإيجنت نفسه: يبني، يراجع، يخترع، ينشر.",
      items: [
        { id: "invent", label: "اختراع واقتراح أفكار", desc: "3–5 أفكار جديدة قابلة للتنفيذ لمشكلة أو مجال.", need: "" },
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
      id: "conns",
      title: "الاتصالات",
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

  var NEEDS = [
    { id: "shodan", label: "Shodan", storeKey: "core.key.shodan", optional: true, url: "https://account.shodan.io/", placeholder: "الصق مفتاح Shodan", note: "اختياري — من غير مفتاح بيستخدم الخدمة المجانية." },
    { id: "virustotal", label: "VirusTotal", storeKey: "core.key.virustotal", url: "https://www.virustotal.com/gui/my-apikey", placeholder: "الصق مفتاح VirusTotal", note: "لازم لفحص الملفات والدومينات." },
    { id: "github", label: "توكن GitHub", storeKey: "path.gh.token", url: "https://github.com/settings/tokens", placeholder: "الصق توكن GitHub", note: "صلاحية Contents = Read and write — للنشر وفحص المستودع." },
    { id: "cf", label: "توكن Cloudflare", storeKey: "core.cf.token", url: "https://dash.cloudflare.com/profile/api-tokens", placeholder: "الصق توكن Cloudflare", note: "لتوليد الصور ونشر المواقع." },
    { id: "model", label: "مفتاح موديل", storeKey: "", many: ["core.key.groq", "core.key.google", "core.key.openrouter_free", "core.key.deepseek", "core.key.anthropic"], url: "https://console.groq.com/keys", placeholder: "الصق مفتاح Groq", note: "أي مزوّد — Groq مجاني وبيشتغل على طول." }
  ];

  /* ---------- الحالة ---------- */

  var cache = null;
  var source = "local";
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

  function mirrorPerms() {
    try { store.set(PERMS_KEY, JSON.stringify(state())); } catch (e) {}
  }

  function setOn(id, on) {
    state()[id] = !!on;
    saveCache();
    mirrorPerms();
    push(id, !!on);
    document.dispatchEvent(new CustomEvent("core:agent-settings", { detail: { key: id, on: !!on } }));
    document.dispatchEvent(new CustomEvent("agent:perm", { detail: { id: id, key: id, on: !!on, enabled: !!on } }));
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
    if (!A.__acWrapped && typeof A.run === "function") {
      var origRun = A.run;
      A.run = function (text) {
        var raw = String(text == null ? "" : text);
        var parts = raw.split(/[،,]|\s+(?:ثم|بعدها|بعدين)\s+/).map(function (p) { return p.trim(); }).filter(Boolean);
        running = { text: clip(raw, 80), at: Date.now(), queue: parts.slice(1) };
        renderTasks([]);
        var out = origRun.apply(this, arguments);
        Promise.resolve(out).then(function () { running = null; refreshLog(); }, function () { running = null; refreshLog(); });
        return out;
      };
      A.__acWrapped = true;
    }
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
      return response.text().then(function (text) {
        try { return text ? JSON.parse(text) : null; } catch (e) { return null; }
      });
    });
  }

  function push(id, on) {
    if (!session()) { source = "local"; paintStatus(); return; }
    rest("/" + TABLE + "?on_conflict=user_id,key", {
      method: "POST",
      prefer: "resolution=merge-duplicates,return=minimal",
      body: [{ key: id, enabled: !!on, updated_at: new Date().toISOString() }]
    }).then(function () {
      source = "cloud";
      syncNote = "";
      paintStatus();
    }, function (error) {
      syncNote = (error && error.status === 401) ? "الجلسة انتهت — سجّل دخولك تاني." : "الحفظ في السحابة مش شغال — محفوظ على الجهاز.";
      source = "local";
      paintStatus();
    });
  }

  function loadRemote() {
    if (!session()) { source = "local"; paintStatus(); return Promise.resolve(false); }
    return rest("/" + TABLE + "?select=key,enabled", { prefer: "return=representation" }).then(function (rows) {
      var merged = state();
      (rows || []).forEach(function (row) {
        if (!row || !row.key) return;
        merged[row.key] = row.enabled !== false;
      });
      cache = merged;
      saveCache();
      mirrorPerms();
      source = "cloud";
      syncNote = "";
      var remote = {};
      (rows || []).forEach(function (row) { if (row && row.key) remote[row.key] = true; });
      Object.keys(merged).forEach(function (key) { if (!remote[key]) push(key, merged[key]); });
      paintStatus();
      return true;
    }, function (error) {
      source = "local";
      syncNote = (error && error.status === 401) ? "الجلسة انتهت — الحفظ على الجهاز بس." : "مش قادر أوصل للسحابة — الحفظ على الجهاز.";
      paintStatus();
      return false;
    });
  }

  /* ---------- المخزن والسجل ---------- */

  function memoryLoad() {
    if (!session()) return Promise.resolve([]);
    return rest("/" + MEM_TABLE + "?select=key,value,updated_at&order=updated_at.desc&limit=50", { prefer: "return=representation" })
      .then(function (rows) { return Array.isArray(rows) ? rows : []; }, function () { return []; });
  }

  function memorySave(key, value) {
    if (!session()) return Promise.reject(new Error("no-session"));
    return rest("/" + MEM_TABLE + "?on_conflict=user_id,key", {
      method: "POST",
      prefer: "resolution=merge-duplicates,return=minimal",
      body: [{ key: key, value: value, updated_at: new Date().toISOString() }]
    });
  }

  function memoryDelete(key) {
    if (!session()) return Promise.reject(new Error("no-session"));
    return rest("/" + MEM_TABLE + "?key=eq." + encodeURIComponent(key), { method: "DELETE" });
  }

  function logWrite(entry, source) {
    if (!entry || !session()) return Promise.resolve(false);
    var who = source === "main" ? "main" : "agent";
    return rest("/" + LOG_TABLE, {
      method: "POST",
      prefer: "return=minimal",
      body: [{
        tool: String(entry.skill || entry.tool || "").slice(0, 60),
        ok: !!entry.ok,
        note: String(entry.text || entry.note || "").slice(0, 400),
        ms: Number(entry.ms || 0),
        source: who
      }]
    }).then(function () { return true; }, function () { return false; });
  }

  function logLoad() {
    if (!session()) return Promise.resolve([]);
    return rest("/" + LOG_TABLE + "?select=tool,ok,note,ms,source,created_at&order=created_at.desc&limit=40", { prefer: "return=representation" })
      .then(function (rows) { return Array.isArray(rows) ? rows : []; }, function () { return []; });
  }

  /* ---------- طابور الليلي + ذاكرة المشروع ---------- */

  var CMD_TABLE = "agent_commands";
  var PROJ_TABLE = "project_memory";
  var QUEUE_KEY = "agent.queue.v1";
  var PROJ_KEY = "agent.projects.v1";

  function localList(key) {
    try {
      var list = JSON.parse(store.get(key, "[]"));
      return Array.isArray(list) ? list : [];
    } catch (e) { return []; }
  }

  function localSave(key, list) {
    try { store.set(key, JSON.stringify(list.slice(-120))); } catch (e) {}
  }

  function cmdLoad() {
    if (!session()) return Promise.resolve(localList(QUEUE_KEY));
    return rest("/" + CMD_TABLE + "?select=id,text,status,note,position,created_at&order=position.asc,created_at.asc&limit=60", { prefer: "return=representation" })
      .then(function (rows) { return Array.isArray(rows) ? rows : []; }, function () { return localList(QUEUE_KEY); });
  }

  function cmdAdd(text) {
    var clean = String(text == null ? "" : text).trim();
    if (clean.length < 2) return Promise.reject(new Error("اكتب الأمر الأول"));
    if (pauseState().paused) return Promise.reject(new Error("الإيجنت موقوف — شغّله الأول من زرار الإيقاف"));
    if (!session()) {
      var list = localList(QUEUE_KEY);
      list.push({ id: "local-" + Date.now(), text: clean, status: "queued", note: "", position: list.length, created_at: new Date().toISOString() });
      localSave(QUEUE_KEY, list);
      return Promise.resolve(true);
    }
    return rest("/" + CMD_TABLE, {
      method: "POST",
      prefer: "return=minimal",
      body: [{ text: clean.slice(0, 500), status: "queued", position: Math.floor(Date.now() / 1000) }]
    });
  }

  function cmdPatch(id, patch) {
    if (!session() || String(id).indexOf("local-") === 0) {
      var list = localList(QUEUE_KEY).map(function (row) {
        if (row.id !== id) return row;
        var next = {};
        Object.keys(row).forEach(function (k) { next[k] = row[k]; });
        Object.keys(patch || {}).forEach(function (k) { next[k] = patch[k]; });
        return next;
      });
      localSave(QUEUE_KEY, list);
      return Promise.resolve(true);
    }
    var body = {};
    Object.keys(patch || {}).forEach(function (k) { body[k] = patch[k]; });
    body.updated_at = new Date().toISOString();
    return rest("/" + CMD_TABLE + "?id=eq." + encodeURIComponent(id), { method: "PATCH", prefer: "return=minimal", body: body });
  }

  function cmdDelete(id) {
    if (!session() || String(id).indexOf("local-") === 0) {
      localSave(QUEUE_KEY, localList(QUEUE_KEY).filter(function (row) { return row.id !== id; }));
      return Promise.resolve(true);
    }
    return rest("/" + CMD_TABLE + "?id=eq." + encodeURIComponent(id), { method: "DELETE" });
  }

  function cmdClearDone() {
    if (!session()) {
      localSave(QUEUE_KEY, localList(QUEUE_KEY).filter(function (row) { return row.status !== "done" && row.status !== "failed"; }));
      return Promise.resolve(true);
    }
    return rest("/" + CMD_TABLE + "?status=in.(done,failed)", { method: "DELETE" });
  }

  function projLoad() {
    if (!session()) return Promise.resolve(localList(PROJ_KEY));
    return rest("/" + PROJ_TABLE + "?select=project,key,value,updated_at&order=updated_at.desc&limit=80", { prefer: "return=representation" })
      .then(function (rows) { return Array.isArray(rows) ? rows : []; }, function () { return localList(PROJ_KEY); });
  }

  function projSave(project, key, value) {
    var p = String(project == null ? "" : project).trim() || "core";
    var k = String(key == null ? "" : key).trim();
    var v = value == null ? "" : value;
    if (k.length < 2) return Promise.reject(new Error("اكتب اسم الحاجة الأول"));
    if (!session()) {
      var list = localList(PROJ_KEY).filter(function (row) { return !(row.project === p && row.key === k); });
      list.unshift({ project: p, key: k, value: v, updated_at: new Date().toISOString() });
      localSave(PROJ_KEY, list);
      return Promise.resolve(true);
    }
    return rest("/" + PROJ_TABLE + "?on_conflict=user_id,project,key", {
      method: "POST",
      prefer: "resolution=merge-duplicates,return=minimal",
      body: [{ project: p, key: k, value: v, updated_at: new Date().toISOString() }]
    });
  }

  function projDelete(project, key) {
    var p = String(project || "");
    var k = String(key || "");
    if (!session()) {
      localSave(PROJ_KEY, localList(PROJ_KEY).filter(function (row) { return !(row.project === p && row.key === k); }));
      return Promise.resolve(true);
    }
    return rest("/" + PROJ_TABLE + "?project=eq." + encodeURIComponent(p) + "&key=eq." + encodeURIComponent(k), { method: "DELETE" });
  }

  function usageTotals() {
    try {
      var U = window.CoreUsage;
      if (!U || typeof U.stats !== "function") return null;
      var st = U.stats() || {};
      var tin = 0, tout = 0;
      (st.calls || []).forEach(function (call) {
        tin += Number(call.tin || 0);
        tout += Number(call.tout || 0);
      });
      return { tin: tin, tout: tout, total: tin + tout };
    } catch (e) { return null; }
  }

  var pollTimer = null;
  var lastPoll = 0;
  var pollEl = null;

  function pollLabel() {
    return "بيدوّر على أوامر كل 15 ثانية — 24 ساعة" + (lastPoll ? " · آخر فحص " + stamp(lastPoll) : "");
  }

  function paintPoll() {
    if (pollEl) pollEl.textContent = pollLabel();
  }

  function agentSwitch() {
    if (!session()) return Promise.resolve({ enabled: true, paused: false });
    return rest("/agent_switch?select=enabled,paused_until&id=eq.main", { prefer: "return=representation" })
      .then(function (rows) {
        var row = (rows || [])[0];
        if (!row) return { enabled: true, paused: false };
        var until = row.paused_until ? new Date(row.paused_until).getTime() : 0;
        return { enabled: row.enabled !== false, paused: until > Date.now() };
      }, function () { return { enabled: true, paused: false }; });
  }

  function stopPolling() {
    if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
  }

  /* الاستطلاع كل ١٥ ثانية كان بيعمل ٢٤٠ استعلام في الساعة لكل تاب مفتوح،
     وFirestore بيحسب قراءة لكل استعلام حتى لو رجع صفر. بقى ٦٠ ثانية،
     وبيقف لما التاب يخفى، وبيتقفل خالص لما الصفحة تتقفل. */
  function startPolling() {
    if (pollTimer) return;
    pollTimer = setInterval(function () {
      /* تاب مخفي = مفيش داعي لأي قراءة */
      try { if (root && root.document && root.document.hidden) return; } catch (e) {}
      /* القسم اتشال من الصفحة؟ الاستطلاع يتقفل */
      try { if (pollEl && pollEl.isConnected === false) { stopPolling(); return; } } catch (e) {}
      lastPoll = Date.now();
      paintPoll();
      if (queueBusy) return;
      if (pauseState().paused) return;
      agentSwitch().then(function (sw) {
        if (!sw.enabled || sw.paused) return;
        return cmdLoad().then(function (rows) {
          var list = rows || [];
          var pending = list.filter(function (row) { return row.status === "queued"; });
          var moving = list.some(function (row) { return row.status === "running"; });
          if (pending.length) { renderQueue(list); runQueue(); }
          else if (moving) refreshQueue();
        });
      }, function () {});
    }, 60000);
    try {
      if (root && root.addEventListener) root.addEventListener("pagehide", stopPolling);
    } catch (e) {}
  }

  function memoryPrompt(text, rows) {
    var list = (rows || []).filter(function (row) { return row && row.key; });
    if (!list.length) return text;
    var lines = list.slice(0, 12).map(function (row) {
      var val = row.value;
      if (val && typeof val === "object") { try { val = JSON.stringify(val); } catch (e) { val = ""; } }
      return "• " + String(row.project || "core") + "/" + String(row.key) + ": " + clip(val, 140);
    });
    return "ذاكرة المشروع (سياق قبل التنفيذ):\n" + lines.join("\n") + "\n\nالأمر: " + text;
  }

  var queueBusy = false;

  function runQueue() {
    if (queueBusy) return Promise.resolve(false);
    queueBusy = true;
    return cmdLoad().then(function (rows) {
      var todo = (rows || []).filter(function (row) { return row.status === "queued" || row.status === "running"; });
      if (!todo.length) { queueBusy = false; return false; }
      var chain = Promise.resolve();
      todo.forEach(function (row) {
        chain = chain.then(function () {
          if (pauseState().paused) {
            return cmdPatch(row.id, { status: "queued", note: "اتوقف بزرار الإيقاف" });
          }
          var before = usageTotals();
          var startedAt = Date.now();
          return cmdPatch(row.id, { status: "running", note: "اتلقّط " + stamp(new Date()) })
            .then(function () { return refreshQueue(); })
            .then(function () {
              var engine = window.CoreAgent;
              if (!engine || typeof engine.run !== "function") throw new Error("محرّك الإيجنت مش محمّل");
              return projLoad().then(function (memoryRows) {
                return Promise.resolve(engine.run(memoryPrompt(row.text, memoryRows)));
              });
            })
            .then(function (out) {
              var text = "";
              if (typeof out === "string") text = out;
              else if (out) {
                var entry = out.entry || out.result || out;
                text = entry.note || entry.text || entry.answer || out.text || out.answer || "";
                if (!text && entry.skill) text = "الأداة: " + entry.skill;
                if (!text) { try { text = JSON.stringify(entry).slice(0, 200); } catch (e) { text = ""; } }
              }
              var after = usageTotals();
              var used = (before && after) ? Math.max(0, after.total - before.total) : null;
              var secs = Math.max(1, Math.round((Date.now() - startedAt) / 1000));
              var skill = "";
              try { skill = String((out && out.entry && out.entry.skill) || ""); } catch (e) {}
              var tokenLine = used == null ? "" : (used > 0 ? " · توكنز " + ar(used) : " · توكنز 0 (مسار " + (skill && skill !== "fallback" ? skill : "بحث") + " — مفيش موديل)");
              var note = clip(text, 200) + " · خد " + ar(secs) + " ثانية" + tokenLine;
              var learnKey = "أمر " + stamp(new Date()) + " — " + clip(row.text, 34);
              return cmdPatch(row.id, { status: "done", note: note })
                .then(function () { return projSave("الطابور", learnKey, clip(text, 240)); })
                .then(function () { return logWrite({ text: "طابور: " + clip(row.text, 70), ok: true, tool: "queue" }, "main"); })
                .then(function () { if (projHost) refreshProject(); });
            }, function (error) {
              var secs2 = Math.max(1, Math.round((Date.now() - startedAt) / 1000));
              return cmdPatch(row.id, { status: "failed", note: clip((error && error.message) || "فشل", 160) + " · خد " + ar(secs2) + " ثانية" })
                .then(function () { return logWrite({ text: "طابور فشل: " + clip(row.text, 60), ok: false, tool: "queue" }, "main"); });
            });
        });
      });
      return chain.then(function () { queueBusy = false; refreshQueue(); refreshLog(); return true; },
        function () { queueBusy = false; refreshQueue(); return false; });
    }, function () { queueBusy = false; return false; });
  }

  function isNight() {
    var hour = new Date().getHours();
    return hour >= 0 && hour < 6;
  }

  /* ---------- زرار الإيقاف + حالة الإيجنت ---------- */

  var PAUSE_KEY = "agent.pause.v1";
  var pauseTick = null;
  var pauseHost = null;
  var accountHost = null;

  function pauseState() {
    var raw = null;
    try { raw = JSON.parse(store.get(PAUSE_KEY, "null") || "null"); } catch (e) { raw = null; }
    var until = raw && raw.until ? Number(raw.until) : 0;
    /* مفتاح واحد للمنصة: الشريط العائم بيقفل من مكانه، وزرار الإيقاف هنا.
       الاتنين لازم يقولوا نفس الكلام، وإلا واحد يقول موقوف والتاني شغال. */
    var barOff = false;
    try { barOff = !!(window.PH && window.PH.agentPaused); } catch (e) { barOff = false; }
    return {
      paused: until > Date.now() || barOff,
      until: until,
      enabled: raw && raw.enabled === false ? false : true,
      at: raw && raw.at ? raw.at : ""
    };
  }

  function writePause(until, enabled) {
    var payload = { until: until || 0, enabled: enabled !== false, at: new Date().toISOString() };
    try { store.set(PAUSE_KEY, JSON.stringify(payload)); } catch (e) {}
    return payload;
  }

  function pauseSync(until, enabled) {
    if (!session()) return Promise.resolve("local");
    return rest("/agent_switch?on_conflict=id", {
      method: "POST",
      prefer: "resolution=merge-duplicates,return=minimal",
      body: [{ id: "main", enabled: enabled !== false, paused_until: until ? new Date(until).toISOString() : null, updated_at: new Date().toISOString() }]
    }).then(function () { return "cloud"; }, function () { return "local"; });
  }

  function agentPause(hours) {
    var ms = Math.max(1, Number(hours || 24)) * 3600 * 1000;
    var until = Date.now() + ms;
    writePause(until, true);
    running = null;
    queueBusy = false;
    try { if (window.CoreAgent && typeof window.CoreAgent.abort === "function") window.CoreAgent.abort(); } catch (e) {}
    document.dispatchEvent(new CustomEvent("agent:pause", { detail: { paused: true, until: until } }));
    /* نفس المفتاح اللي في الشريط العائم */
    try {
      if (window.PH && window.PH.agentBar && typeof window.PH.agentBar.setOn === "function") window.PH.agentBar.setOn(false);
      else if (window.PH) window.PH.agentPaused = true;
    } catch (e) {}
    return pauseSync(until, true).then(function (where) { renderPause(); refreshQueue(); paintStatus(); return where; });
  }

  function agentResume() {
    writePause(0, true);
    try {
      if (window.PH && window.PH.agentBar && typeof window.PH.agentBar.setOn === "function") window.PH.agentBar.setOn(true);
      else if (window.PH) window.PH.agentPaused = false;
    } catch (e) {}
    document.dispatchEvent(new CustomEvent("agent:pause", { detail: { paused: false, until: 0 } }));
    return pauseSync(0, true).then(function (where) { renderPause(); refreshQueue(); paintStatus(); return where; });
  }

  function remainText(until) {
    var left = Math.max(0, Math.floor((until - Date.now()) / 1000));
    var h = Math.floor(left / 3600);
    var m = Math.floor((left % 3600) / 60);
    var sec = left % 60;
    return (h > 0 ? h + ":" : "") + ("0" + m).slice(-2) + ":" + ("0" + sec).slice(-2);
  }

  function renderPause() {
    if (!pauseHost) return;
    pauseHost.innerHTML = "";
    var st = pauseState();
    var box = groupShell("زرار الإيقاف", "الإيقاف بيقطع أي أمر جاري في الطابور فورًا، وبيمنع أي أمر جديد لغاية ما تشغّله تاني. الحالة محفوظة على جهازك وبتتزامن مع حسابك لما يكون متاح.");

    var host = el("div", "ac-pause");

    var state = el("div", "ac-pause-state" + (st.paused ? " off" : ""));
    var dot = el("span", "ac-dot" + (st.paused ? " off" : ""));
    state.appendChild(dot);
    var label = el("b", null, st.paused ? "الإيجنت موقوف" : "الإيجنت شغال");
    state.appendChild(label);
    if (st.paused) {
      state.appendChild(el("span", "ac-count", "فاضل " + remainText(st.until)));
    }
    host.appendChild(state);

    var btns = el("div", "ac-tools");
    if (st.paused) {
      var resume = el("button", "solid", "شغّله تاني");
      resume.type = "button";
      resume.addEventListener("click", function () {
        resume.disabled = true;
        agentResume().then(function () { resume.disabled = false; });
      });
      btns.appendChild(resume);
      var extend = el("button", null, "مدّ الإيقاف ٢٤ ساعة كمان");
      extend.type = "button";
      extend.addEventListener("click", function () { agentPause(24); });
      btns.appendChild(extend);
    } else {
      var stop = el("button", "stop", "إيقاف الإيجنت ٢٤ ساعة");
      stop.type = "button";
      stop.addEventListener("click", function () {
        stop.disabled = true;
        agentPause(24).then(function () { stop.disabled = false; });
      });
      btns.appendChild(stop);
      var shortStop = el("button", null, "إيقاف ساعة");
      shortStop.type = "button";
      shortStop.addEventListener("click", function () { agentPause(1); });
      btns.appendChild(shortStop);
    }
    host.appendChild(btns);

    var note = el("div", "ac-note");
    note.textContent = st.paused
      ? "أي أمر جديد هيترفض برسالة «الإيجنت موقوف — شغّله الأول». والطابور مش هيلقط حاجة."
      : "لو دوست إيقاف، أي أمر شغال دلوقتي هيتوقف في ثانيته.";
    host.appendChild(note);

    box.appendChild(host);
    pauseHost.appendChild(box);

    if (st.paused && !pauseTick) {
      pauseTick = setInterval(function () {
        var now = pauseState();
        if (!now.paused) {
          clearInterval(pauseTick);
          pauseTick = null;
          renderPause();
          refreshQueue();
          return;
        }
        var c = pauseHost.querySelector(".ac-count");
        if (c) c.textContent = "فاضل " + remainText(now.until);
      }, 1000);
    }
    if (!st.paused && pauseTick) {
      clearInterval(pauseTick);
      pauseTick = null;
    }
  }

  function renderAccount() {
    if (!accountHost) return;
    accountHost.innerHTML = "";
    var box = groupShell("حساب الإيجنت", "الحساب اللي الإيجنت بيشتغل عليه، وحالته دلوقتي في مكان واحد.");
    var host = el("div", "ac-acct");

    var s = session();
    var acct = "مفيش حساب متصل";
    var mode = "على الجهاز بس";
    try {
      var raw = JSON.parse(store.get("core.auth.session", "") || "null");
      if (raw && raw.email) acct = "حساب المنصة";
      if (raw && raw.mode) mode = raw.mode === "supabase" ? "سحابة" : String(raw.mode);
    } catch (e) {}
    if (!s) mode = "على الجهاز بس";

    var rows = [
      ["الحساب", acct],
      ["نوع الاتصال", mode],
      ["حالة الإيجنت", pauseState().paused ? "موقوف" : "شغال"],
      ["في الطابور", String(queueRows.filter(function (r) { return r.status === "queued"; }).length)]
    ];
    rows.forEach(function (pair) {
      var line = el("div", "ac-acct-row");
      line.appendChild(el("span", "ac-acct-k", pair[0]));
      line.appendChild(el("span", "ac-acct-v", pair[1]));
      host.appendChild(line);
    });

    box.appendChild(host);
    accountHost.appendChild(box);
  }

  /* ---------- مساعدات ---------- */

  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }

  function stamp(value) {
    var d = new Date(value || 0);
    if (isNaN(d.getTime())) return "—";
    return ("0" + d.getHours()).slice(-2) + ":" + ("0" + d.getMinutes()).slice(-2);
  }

  function ar(n) {
    try { return Number(n).toLocaleString("en-US"); } catch (e) { return String(n); }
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
    if (need.many) return need.many.some(function (key) { return String(store.get(key, "") || "").trim().length > 4; });
    if (need.id === "supabase") return !!session();
    return String(store.get(need.storeKey, "") || "").trim().length > 4;
  }

  function readLocalLog() {
    try {
      var list = JSON.parse(store.get(LOG_KEY, "[]"));
      return Array.isArray(list) ? list : [];
    } catch (e) { return []; }
  }

  /* ---------- الرسم ---------- */

  var root = null;
  var tasksHost = null;
  var running = null;
  var statusEl = null;
  var groupsHost = null;
  var storeHost = null;
  var logHost = null;
  var needsHost = null;
  var queueHost = null;
  var projHost = null;
  var voiceHost = null;

  function injectStyles() {
    if (document.getElementById("ac-style")) return;
    var css = [
      "#sec-agentcontrol{--ag:#b91c1c;--ag-dark:#7f1d1d;--ag-soft:#fef2f2;--ag-line:#f3d6d6;--ag-ink:#2b1414}",
      "#sec-agentcontrol .ac-hero{background:linear-gradient(160deg,#b91c1c,#7f1d1d);color:#fff;border-radius:18px;padding:18px 16px;margin:0 0 14px;display:flex;gap:14px;align-items:center;box-shadow:0 10px 24px rgba(127,29,29,.25)}",
      "#sec-agentcontrol .ac-logo{flex:0 0 auto;width:58px;height:58px;border-radius:16px;background:rgba(255,255,255,.14);display:flex;align-items:center;justify-content:center;border:1px solid rgba(255,255,255,.28)}",
      "#sec-agentcontrol .ac-hero h2{margin:0;font-size:1.15rem;color:#fff}",
      "#sec-agentcontrol .ac-hero p{margin:2px 0 0;font-size:.8rem;color:#ffe4e4;line-height:1.7}",
      "#sec-agentcontrol .ac-sum{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 14px}",
      "#sec-agentcontrol .ac-pill{background:var(--ag-soft);border:1px solid var(--ag-line);border-radius:999px;padding:4px 12px;font-size:12.5px;color:var(--ag)}",
      "#sec-agentcontrol .ac-pill.off{background:#fdeceb;border-color:#f6cfcc;color:#991b1b}",
      "#sec-agentcontrol .ac-pill.wait{background:#fff7ed;border-color:#fed7aa;color:#9a3412}",
      "#sec-agentcontrol .ac-note{font-size:12.5px;color:#7c5a5a;margin:0 0 10px}",
      "#sec-agentcontrol .ac-group{border:1px solid var(--ag-line);border-radius:16px;background:#fff;margin:0 0 14px;overflow:hidden}",
      "#sec-agentcontrol .ac-group-head{padding:10px 14px;background:var(--ag-soft);border-bottom:1px solid var(--ag-line)}",
      "#sec-agentcontrol .ac-group-head h3{margin:0;font-size:15px;color:var(--ag-dark)}",
      "#sec-agentcontrol .ac-group-head p{margin:2px 0 0;font-size:12px;color:#8a6161}",
      "#sec-agentcontrol .ac-row{display:flex;align-items:center;gap:10px;padding:11px 14px;border-bottom:1px solid #f7eeee;min-height:56px}",
      "#sec-agentcontrol .ac-row:last-child{border-bottom:0}",
      "#sec-agentcontrol .ac-info{flex:1;min-width:0}",
      "#sec-agentcontrol .ac-label{font-size:14.5px;font-weight:600;display:flex;align-items:center;gap:6px;flex-wrap:wrap;color:var(--ag-ink)}",
      "#sec-agentcontrol .ac-desc{font-size:12.5px;color:#8a6161;line-height:1.6}",
      "#sec-agentcontrol .ac-tag{font-size:11px;border-radius:999px;padding:1px 8px;border:1px solid #fed7aa;background:#fff7ed;color:#9a3412;font-weight:400}",
      "#sec-agentcontrol .ac-sw{flex:0 0 auto;width:52px;height:30px;border-radius:999px;border:1px solid #e2d3d3;background:#efe6e6;position:relative;padding:0;transition:background .15s ease,border-color .15s ease}",
      "#sec-agentcontrol .ac-sw .ac-knob{position:absolute;top:3px;right:3px;width:22px;height:22px;border-radius:50%;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.18);transition:right .15s ease}",
      "#sec-agentcontrol .ac-sw[aria-checked=true]{background:var(--ag);border-color:var(--ag)}",
      "#sec-agentcontrol .ac-sw[aria-checked=true] .ac-knob{right:calc(100% - 25px)}",
      "#sec-agentcontrol .ac-need{display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:11px 14px;border-bottom:1px solid #f7eeee}",
      "#sec-agentcontrol .ac-need:last-child{border-bottom:0}",
      "#sec-agentcontrol .ac-need-info{flex:1 1 160px;min-width:140px}",
      "#sec-agentcontrol .ac-need-info b{font-size:14px;color:var(--ag-ink)}",
      "#sec-agentcontrol .ac-need-info span{display:block;font-size:12px;color:#8a6161;line-height:1.6}",
      "#sec-agentcontrol .ac-state{font-size:12px;border-radius:999px;padding:3px 10px;border:1px solid #fffaeb;background:#ecfdf5;color:var(--ink, #1c1c1c);white-space:nowrap}",
      "#sec-agentcontrol .ac-state.bad{background:#fff7ed;border-color:#fed7aa;color:#9a3412}",
      "#sec-agentcontrol .ac-key{flex:1 1 100%;display:flex;gap:6px;align-items:center}",
      "#sec-agentcontrol .ac-key input{flex:1;min-width:0;padding:9px 10px;border:1px solid var(--ag-line);border-radius:10px;font:inherit;font-size:13px;background:#fff}",
      "#sec-agentcontrol .ac-key button{padding:8px 12px;font-size:13px;background:var(--ag);border-color:var(--ag)}",
      "#sec-agentcontrol .ac-key button.ghost{background:transparent;color:var(--ag);border-color:var(--ag-line)}",
      "#sec-agentcontrol .ac-mini{font-size:12px;color:var(--ag);text-decoration:none}",
      "#sec-agentcontrol .ac-mem{display:flex;flex-direction:column;gap:6px;padding:11px 14px}",
      "#sec-agentcontrol .ac-memrow{display:flex;gap:8px;align-items:baseline;font-size:12.5px;border-bottom:1px dashed #f3e4e4;padding:6px 0}",
      "#sec-agentcontrol .ac-memrow:last-child{border-bottom:0}",
      "#sec-agentcontrol .ac-memkey{font-weight:600;color:var(--ag-dark);min-width:90px}",
      "#sec-agentcontrol .ac-memval{color:#5c4747;flex:1;min-width:0;word-break:break-word}",
      "#sec-agentcontrol .ac-log{display:flex;flex-direction:column;padding:4px 14px 11px}",
      "#sec-agentcontrol .ac-logrow{display:flex;gap:8px;align-items:baseline;font-size:12.5px;padding:7px 0;border-bottom:1px dashed #f3e4e4}",
      "#sec-agentcontrol .ac-logrow:last-child{border-bottom:0}",
      "#sec-agentcontrol .ac-t{color:#a98a8a;font-variant-numeric:tabular-nums;min-width:44px}",
      "#sec-agentcontrol .ac-tool{background:#f7eeee;border-radius:6px;padding:1px 7px;font-size:11px;color:#7c5a5a}",
      "#sec-agentcontrol .ac-ok{color:var(--ink, #1c1c1c);font-weight:700}",
      "#sec-agentcontrol .ac-bad{color:#b91c1c;font-weight:700}",
      "#sec-agentcontrol .ac-note2{color:#5c4747;flex:1;min-width:0}",
      "#sec-agentcontrol .ac-tasks{display:flex;flex-direction:column;padding:4px 12px 10px}",
      "#sec-agentcontrol .ac-sub{border-top:1px solid var(--ag-line)}",
      "#sec-agentcontrol .ac-sub:first-of-type{border-top:0}",
      "#sec-agentcontrol .ac-subhead{padding:9px 14px 2px;font-size:12.5px;font-weight:700;color:var(--ag-dark);background:#fffafa}",
      "#sec-agentcontrol .ac-task{display:flex;align-items:center;gap:10px;padding:9px 4px;border-bottom:1px dashed #f3e4e4;font-size:13px}",
      "#sec-agentcontrol .ac-task:last-child{border-bottom:0}",
      "#sec-agentcontrol .ac-num{flex:0 0 auto;width:26px;height:26px;border-radius:50%;background:var(--ag-soft);color:var(--ag-dark);border:1px solid var(--ag-line);display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:700}",
      "#sec-agentcontrol .ac-task-body{flex:1;min-width:0}",
      "#sec-agentcontrol .ac-task-name{font-weight:600;color:var(--ag-ink);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
      "#sec-agentcontrol .ac-task-meta{font-size:11.5px;color:#a98a8a}",
      "#sec-agentcontrol .ac-mark{flex:0 0 auto;font-size:22px;line-height:1;width:34px;text-align:center}",
      "#sec-agentcontrol .ac-mark.done{color:var(--accent, #111);font-size:30px;text-shadow:0 2px 6px rgba(5,150,105,.25)}",
      "#sec-agentcontrol .ac-mark.fail{color:#b91c1c}",
      "#sec-agentcontrol .ac-mark.run{color:#b45309}",
      "#sec-agentcontrol .ac-mark.todo{color:#a98a8a}",
      "#sec-agentcontrol .ac-chip{font-size:11px;border-radius:999px;padding:2px 9px;border:1px solid #e7d6d6;color:#7c5a5a;background:#fbf5f5}",
      "#sec-agentcontrol .ac-q{padding:10px 14px;display:flex;flex-direction:column;gap:8px}",
      "#sec-agentcontrol .ac-qadd{display:flex;gap:6px;align-items:flex-start}",
      "#sec-agentcontrol .ac-qadd textarea{flex:1;min-width:0;min-height:46px;padding:9px 10px;border:1px solid var(--ag-line);border-radius:10px;font:inherit;font-size:13px;resize:vertical;background:#fff}",
      "#sec-agentcontrol .ac-qadd button{padding:9px 12px;font-size:12.5px;background:var(--ag);border:1px solid var(--ag);color:#fff;border-radius:10px;white-space:nowrap}",
      "#sec-agentcontrol .ac-qrow{display:flex;align-items:center;gap:8px;padding:7px 0;border-bottom:1px dashed #f3e4e4;font-size:13px}",
      "#sec-agentcontrol .ac-qrow:last-child{border-bottom:0}",
      "#sec-agentcontrol .ac-qtext{flex:1;min-width:0;color:var(--ag-ink)}",
      "#sec-agentcontrol .ac-qnote{display:block;font-size:11.5px;color:#a98a8a;margin-top:2px}",
      "#sec-agentcontrol .ac-st{font-size:11px;border-radius:999px;padding:2px 9px;border:1px solid #e7d6d6;background:#fbf5f5;color:#7c5a5a;white-space:nowrap}",
      "#sec-agentcontrol .ac-st.run{background:#fff7ed;border-color:#fed7aa;color:#9a3412}",
      "#sec-agentcontrol .ac-st.done{background:#ecfdf5;border-color:#fffaeb;color:var(--ink, #1c1c1c)}",
      "#sec-agentcontrol .ac-st.bad{background:#fef2f2;border-color:#fecaca;color:#b91c1c}",
      "#sec-agentcontrol .ac-tools{display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:2px 0 2px}",
      "#sec-agentcontrol .ac-tools button{font-size:12px;padding:6px 10px;border-radius:9px;border:1px solid var(--ag-line);background:#fff;color:var(--ag)}",
      "#sec-agentcontrol .ac-tools button.solid{background:var(--ag);color:#fff;border-color:var(--ag)}",
      "#sec-agentcontrol .ac-pf{display:flex;flex-wrap:wrap;gap:6px;padding:11px 14px 4px}",
      "#sec-agentcontrol .ac-pf input{flex:1 1 120px;min-width:0;padding:8px 10px;border:1px solid var(--ag-line);border-radius:9px;font:inherit;font-size:12.5px;background:#fff}",
      "#sec-agentcontrol .ac-pf button{padding:8px 12px;font-size:12.5px;background:var(--ag);color:#fff;border:1px solid var(--ag);border-radius:9px}",
      "#sec-agentcontrol .ac-prow{display:flex;gap:8px;align-items:baseline;padding:7px 14px;border-top:1px dashed #f3e4e4;font-size:12.5px}",
      "#sec-agentcontrol .ac-pchip{font-size:10.5px;border-radius:6px;padding:1px 7px;background:#f7eeee;color:#7c5a5a;white-space:nowrap}",
      "#sec-agentcontrol .ac-pkey{font-weight:700;color:var(--ag-dark);min-width:64px}",
      "#sec-agentcontrol .ac-pval{flex:1;min-width:0;color:#5c4747;word-break:break-word}",
      "#sec-agentcontrol .ac-vbox{padding:11px 14px;display:flex;flex-direction:column;gap:8px}",
      "#sec-agentcontrol .ac-say{flex:0 0 auto}",
      "#sec-agentcontrol .ac-pause{padding:12px 14px;display:flex;flex-direction:column;gap:9px}",
      "#sec-agentcontrol .ac-pause-state{display:flex;align-items:center;gap:9px;font-size:14.5px;color:var(--ag-ink)}",
      "#sec-agentcontrol .ac-pause-state.off{color:#b91c1c}",
      "#sec-agentcontrol .ac-dot{width:11px;height:11px;border-radius:50%;background:#111;box-shadow:0 0 0 4px rgba(16,185,129,.16)}",
      "#sec-agentcontrol .ac-dot.off{background:#dc2626;box-shadow:0 0 0 4px rgba(220,38,38,.16)}",
      "#sec-agentcontrol .ac-count{font-size:12.5px;color:#b91c1c;background:#fef2f2;border:1px solid #fecaca;border-radius:999px;padding:2px 10px;font-variant-numeric:tabular-nums}",
      "#sec-agentcontrol .ac-tools button.stop{background:#b91c1c;color:#fff;border-color:#b91c1c}",
      "#sec-agentcontrol .ac-acct{padding:6px 14px 10px;display:flex;flex-direction:column}",
      "#sec-agentcontrol .ac-acct-row{display:flex;justify-content:space-between;gap:10px;padding:7px 0;border-bottom:1px dashed #f3e4e4;font-size:13px}",
      "#sec-agentcontrol .ac-acct-row:last-child{border-bottom:0}",
      "#sec-agentcontrol .ac-acct-k{color:#8a6161}",
      "#sec-agentcontrol .ac-acct-v{font-weight:700;color:var(--ag-ink);word-break:break-word;text-align:left}",
      "@media (max-width:520px){#sec-agentcontrol .ac-row{padding:10px 11px}#sec-agentcontrol .ac-desc{font-size:12px}}"
    ].join("\n");
    var style = document.createElement("style");
    style.id = "ac-style";
    style.textContent = css;
    (document.head || document.documentElement).appendChild(style);
  }

  function logoNode() {
    var wrap = el("div", "ac-logo");
    wrap.innerHTML = '<svg width="34" height="34" viewBox="0 0 32 32" fill="none" aria-hidden="true">' +
      '<path d="M16 3l10 4v9c0 6-4.2 10.6-10 13-5.8-2.4-10-7-10-13V7l10-4z" fill="#fff" fill-opacity=".16" stroke="#fff" stroke-width="1.6"/>' +
      '<circle cx="12.4" cy="14" r="1.9" fill="#fff"/><circle cx="19.6" cy="14" r="1.9" fill="#fff"/>' +
      '<path d="M11.4 19.4c1.2 1.4 2.8 2.1 4.6 2.1s3.4-.7 4.6-2.1" stroke="#fff" stroke-width="1.8" stroke-linecap="round"/>' +
      '</svg>';
    return wrap;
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
    statusEl.appendChild(el("span", "ac-pill", "شغال " + ar(on) + " من " + ar(total)));
    if (on < total) statusEl.appendChild(el("span", "ac-pill off", "مقفول " + ar(total - on)));
    statusEl.appendChild(el("span", "ac-pill" + (source === "cloud" ? "" : " wait"), source === "cloud" ? "محفوظ في حسابك" : "محفوظ على الجهاز"));
    if (syncNote) statusEl.appendChild(el("span", "ac-pill wait", syncNote));
  }

  function rowFor(item) {
    var row = el("div", "ac-row");
    var info = el("div", "ac-info");
    var label = el("div", "ac-label");
    label.appendChild(document.createTextNode(item.label));
    if (item.need && !needReady(item.need)) label.appendChild(el("span", "ac-tag", "محتاج مفتاح"));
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
    row.appendChild(sw);
    return row;
  }

  function groupShell(title, note) {
    var box = el("div", "ac-group");
    var head = el("div", "ac-group-head");
    head.appendChild(el("h3", null, title));
    if (note) head.appendChild(el("p", null, note));
    box.appendChild(head);
    return box;
  }

  function taskList(serverRows) {
    var rows = [];
    if (serverRows && serverRows.length) {
      rows = serverRows.slice().reverse().map(function (row) {
        return { tool: row.tool || "", note: row.note || "", ok: row.ok, at: row.created_at, source: row.source || "agent" };
      });
    } else {
      rows = readLocalLog().map(function (item) {
        return { tool: item.skill || "", note: item.text || item.note || "", ok: item.ok, at: item.at, source: "agent" };
      });
    }
    var agentRows = rows.filter(function (r) { return r.source !== "main"; }).slice(-12);
    var mainRows = rows.filter(function (r) { return r.source === "main"; }).slice(-12);
    if (running) {
      agentRows.push({ tool: "شغالة", note: running.text, ok: null, at: running.at, live: true });
      (running.queue || []).forEach(function (step) {
        agentRows.push({ tool: "", note: step, ok: null, at: running.at, queued: true });
      });
    }
    return { mine: mainRows, agent: agentRows };
  }

  function taskRow(row, index) {
    var line = el("div", "ac-task");
    line.appendChild(el("span", "ac-num", ar(index + 1)));
    var body = el("div", "ac-task-body");
    body.appendChild(el("div", "ac-task-name", clip(row.note || "(بدون وصف)", 70)));
    body.appendChild(el("div", "ac-task-meta", (row.tool ? row.tool + " · " : "") + (row.at ? stamp(row.at) : "")));
    line.appendChild(body);
    var mark = "…";
    var cls = "todo";
    if (row.live) { mark = "⏳"; cls = "run"; }
    else if (row.queued) { mark = "…"; cls = "todo"; }
    else if (row.ok === true) { mark = "•"; cls = "done"; }
    else if (row.ok === false) { mark = "•"; cls = "fail"; }
    line.appendChild(el("span", "ac-mark " + cls, mark));
    if (row.note) line.appendChild(speakButton(row.note, "اسمع"));
    return line;
  }

  function renderTasks(serverRows) {
    if (!tasksHost) return;
    tasksHost.innerHTML = "";
    var lists = taskList(serverRows);
    var box = groupShell("المهام", "المهام الحقيقية مرقّمة — العلامة الخضرا معناها خلصت. مهامي أنا ومهام الإيجنت في مكان واحد.");

    var mineBox = el("div", "ac-sub");
    mineBox.appendChild(el("div", "ac-subhead", "مهامي"));
    var mineHost = el("div", "ac-tasks");
    if (!lists.mine.length) mineHost.appendChild(el("p", "ac-note", "مفيش مهام من عندي لسه."));
    lists.mine.forEach(function (row, i) { mineHost.appendChild(taskRow(row, i)); });
    mineBox.appendChild(mineHost);
    box.appendChild(mineBox);

    var agBox = el("div", "ac-sub");
    agBox.appendChild(el("div", "ac-subhead", "مهام الإيجنت"));
    var agHost = el("div", "ac-tasks");
    if (!lists.agent.length) agHost.appendChild(el("p", "ac-note", "مفيش مهام من الإيجنت لسه."));
    lists.agent.forEach(function (row, i) { agHost.appendChild(taskRow(row, i)); });
    agBox.appendChild(agHost);
    box.appendChild(agBox);

    tasksHost.appendChild(box);
  }

  var queueRows = [];
  var projRows = [];

  function statusChip(status) {
    var map = {
      queued: { text: "في الانتظار", cls: "ac-st" },
      running: { text: "بيشتغل ⏳", cls: "ac-st run" },
      done: { text: "خلص", cls: "ac-st done" },
      failed: { text: "فشل", cls: "ac-st bad" }
    };
    var hit = map[status] || map.queued;
    return el("span", hit.cls, hit.text);
  }

  function renderQueue(rows) {
    if (!queueHost) return;
    queueRows = Array.isArray(rows) ? rows : [];
    queueHost.innerHTML = "";
    var box = groupShell("طابور الليلي", "اكتب اللي عايزه يتنفّذ لوحده. الطابور بيمشي بالترتيب 24 ساعة — طالما الصفحة مفتوحة والإيجنت مش موقوف. كل أمر نتيجته بتتحفظ في السجل.");

    var host = el("div", "ac-q");

    var add = el("div", "ac-qadd");
    var area = document.createElement("textarea");
    area.rows = 2;
    area.placeholder = "مثال: لخّص مبيعات النهاردة وابعتلي الأرقام";
    area.setAttribute("aria-label", "أمر جديد للطابور");
    add.appendChild(area);
    var addBtn = el("button", "mini", "أضف للطابور");
    addBtn.type = "button";
    addBtn.addEventListener("click", function () {
      var text = String(area.value || "").trim();
      if (text.length < 2) { area.focus(); return; }
      addBtn.disabled = true;
      cmdAdd(text).then(function () {
        area.value = "";
        addBtn.disabled = false;
        refreshQueue();
        paintStatus();
      }, function () {
        addBtn.disabled = false;
        area.focus();
      });
    });
    add.appendChild(addBtn);
    host.appendChild(add);

    var queued = queueRows.filter(function (row) { return row.status === "queued"; }).length;
    var tools = el("div", "ac-tools");
    tools.appendChild(el("span", "ac-chip", "في الانتظار: " + ar(queued) + " من " + ar(queueRows.length)));
    pollEl = el("span", "ac-chip", pollLabel());
    tools.appendChild(pollEl);
    var runNow = el("button", "solid", "شغّل الطابور دلوقتي");
    runNow.type = "button";
    runNow.addEventListener("click", function () {
      runNow.disabled = true;
      runQueue().then(function () { runNow.disabled = false; refreshQueue(); refreshLog(); });
    });
    tools.appendChild(runNow);
    var mic = el("button", null, " قول الأمر");
    mic.type = "button";
    mic.addEventListener("click", function () {
      mic.textContent = " بيتكلّم…";
      var started = listen(function (text) {
        var clean = queueCommand(text);
        if (!clean) { mic.textContent = " مسمعتش — جرّب تاني"; setTimeout(function () { mic.textContent = " قول الأمر"; }, 2200); return; }
        area.value = clean;
        mic.textContent = " بضيف…";
        cmdAdd(clean).then(function () {
          area.value = "";
          mic.textContent = " اتضاف للطابور";
          refreshQueue();
          setTimeout(function () { mic.textContent = " قول الأمر"; }, 2200);
        }, function () {
          mic.textContent = " قول الأمر";
          area.focus();
        });
      }, function () { mic.textContent = " قول الأمر"; });
      if (!started) mic.textContent = " مش متاح";
    });
    tools.appendChild(mic);
    var clear = el("button", null, "امسح اللي خلص");
    clear.type = "button";
    clear.addEventListener("click", function () {
      cmdClearDone().then(function () { refreshQueue(); refreshLog(); }, function () {});
    });
    tools.appendChild(clear);
    host.appendChild(tools);

    var list = el("div");
    if (!queueRows.length) {
      list.appendChild(el("p", "ac-note", "الطابور فاضي. أول أمر تكتبه هيتنفّذ لوحده بالليل."));
    } else {
      queueRows.forEach(function (row, index) {
        var line = el("div", "ac-qrow");
        line.appendChild(el("span", "ac-num", ar(index + 1)));
        var body = el("div", "ac-qtext");
        body.appendChild(document.createTextNode(clip(row.text || "", 110)));
        var meta = el("span", "ac-qnote");
        meta.textContent = (row.created_at ? stamp(row.created_at) + " · " : "") + (row.note ? clip(row.note, 70) : "");
        if (meta.textContent) body.appendChild(meta);
        line.appendChild(body);
        line.appendChild(statusChip(row.status));
        if (row.status === "queued") {
          var del = el("button", "mini ghost", "شيل");
          del.type = "button";
          del.style.cssText = "padding:4px 8px;font-size:11.5px;background:transparent;color:var(--ag);border:1px solid var(--ag-line);border-radius:8px";
          del.addEventListener("click", function () {
            cmdDelete(row.id).then(function () { refreshQueue(); }, function () {});
          });
          line.appendChild(del);
        }
        list.appendChild(line);
      });
    }
    host.appendChild(list);
    box.appendChild(host);
    queueHost.appendChild(box);
    if (accountHost) renderAccount();
  }

  function renderProject(rows) {
    if (!projHost) return;
    projRows = Array.isArray(rows) ? rows : [];
    projHost.innerHTML = "";
    var box = groupShell("ذاكرة المشروع", "اللي الإيجنت لازم يفتكره عن مشاريعك: قرار، رابط، خطوة جاية. محفوظ في project_memory على حسابك — مش على الجهاز بس.");

    var form = el("div", "ac-pf");
    var projIn = document.createElement("input");
    projIn.type = "text";
    projIn.value = "core";
    projIn.placeholder = "المشروع";
    projIn.setAttribute("aria-label", "اسم المشروع");
    var keyIn = document.createElement("input");
    keyIn.type = "text";
    keyIn.placeholder = "اسم الحاجة (قرار، لينك، خطوة)";
    keyIn.setAttribute("aria-label", "اسم الحاجة");
    var valIn = document.createElement("input");
    valIn.type = "text";
    valIn.placeholder = "القيمة";
    valIn.setAttribute("aria-label", "القيمة");
    form.appendChild(projIn);
    form.appendChild(keyIn);
    form.appendChild(valIn);
    var saveBtn = el("button", null, "احفظ");
    saveBtn.type = "button";
    saveBtn.addEventListener("click", function () {
      var k = String(keyIn.value || "").trim();
      var v = String(valIn.value || "").trim();
      if (k.length < 2) { keyIn.focus(); return; }
      saveBtn.disabled = true;
      projSave(projIn.value, k, v).then(function () {
        keyIn.value = "";
        valIn.value = "";
        saveBtn.disabled = false;
        refreshProject();
        paintStatus();
      }, function () { saveBtn.disabled = false; });
    });
    form.appendChild(saveBtn);
    box.appendChild(form);

    if (!projRows.length) {
      box.appendChild(el("p", "ac-note", "الذاكرة فاضية. أي حاجة تحفظها هنا الإيجنت بيلاقيها في الشغل كله."));
    } else {
      projRows.forEach(function (row) {
        var line = el("div", "ac-prow");
        line.appendChild(el("span", "ac-pchip", clip(row.project || "core", 14)));
        line.appendChild(el("span", "ac-pkey", clip(row.key || "", 22)));
        var value = row.value;
        if (value && typeof value === "object") { try { value = JSON.stringify(value); } catch (e) { value = ""; } }
        line.appendChild(el("span", "ac-pval", clip(value, 110)));
        var del = el("button", "mini ghost", "امسح");
        del.type = "button";
        del.style.cssText = "padding:3px 8px;font-size:11px;background:transparent;color:var(--ag);border:1px solid var(--ag-line);border-radius:8px";
        del.addEventListener("click", function () {
          projDelete(row.project, row.key).then(function () { refreshProject(); }, function () {});
        });
        line.appendChild(del);
        box.appendChild(line);
      });
    }
    projHost.appendChild(box);
  }

  function refreshQueue() {
    return cmdLoad().then(function (rows) { renderQueue(rows); }, function () { renderQueue([]); });
  }

  function refreshProject() {
    return projLoad().then(function (rows) { renderProject(rows); }, function () { renderProject([]); });
  }

  /* ---------- الصوت (Web Speech بالعربي) ---------- */

  function voiceApi() {
    return window.CoreVoice || {};
  }

  function arabicVoice() {
    try {
      var synth = window.speechSynthesis;
      if (!synth || !synth.getVoices) return null;
      var voices = synth.getVoices() || [];
      for (var i = 0; i < voices.length; i += 1) {
        if (String(voices[i].lang || "").toLowerCase().indexOf("ar") === 0) return voices[i];
      }
    } catch (e) {}
    return null;
  }

  function voiceSupport() {
    var V = voiceApi();
    var rec = !!(window.SpeechRecognition || window.webkitSpeechRecognition);
    var synth = !!(window.speechSynthesis && window.SpeechSynthesisUtterance);
    return {
      dictate: typeof V.canDictate === "boolean" ? V.canDictate : rec,
      speak: typeof V.canSpeak === "boolean" ? V.canSpeak : synth,
      arabic: !!arabicVoice()
    };
  }

  var audioEl = null;

  function speakViaAudio(text) {
    try {
      var clean = String(text == null ? "" : text).trim();
      if (!clean) return false;
      var url = "https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=ar&ttsspeed=1&q=" +
        encodeURIComponent(clean.slice(0, 190));
      if (!audioEl) {
        audioEl = document.createElement("audio");
        audioEl.setAttribute("playsinline", "");
        audioEl.preload = "auto";
        (document.body || document.documentElement).appendChild(audioEl);
      }
      audioEl.onerror = function () { audioEl.__failed = true; };
      audioEl.__failed = false;
      audioEl.src = url;
      var started = audioEl.play();
      if (started && started.catch) started.catch(function () {});
      return true;
    } catch (e) { return false; }
  }

  function say(text) {
    var clean = String(text == null ? "" : text).trim();
    if (!clean) return "";
    var voice = arabicVoice();
    if (voice) {
      try {
        if (window.speechSynthesis && window.SpeechSynthesisUtterance) {
          var utter = new window.SpeechSynthesisUtterance(clean.slice(0, 600));
          utter.lang = voice.lang;
          utter.voice = voice;
          window.speechSynthesis.cancel();
          window.speechSynthesis.speak(utter);
          return "device";
        }
      } catch (e) {}
    }
    if (speakViaAudio(clean)) return "google";
    try {
      var V = voiceApi();
      if (typeof V.speak === "function" && V.speak(clean)) return "device";
    } catch (e) {}
    return "";
  }

  function voicePath() {
    if (arabicVoice()) return { mode: "device", label: "الصوت: صوت الجهاز (مجاني)" };
    if (typeof window.Audio !== "undefined") return { mode: "google", label: "الصوت: خطة ب — جوجل (مجاني)" };
    return { mode: "none", label: "الصوت مش متاح دلوقتي" };
  }

  function listen(onText, onError) {
    var V = voiceApi();
    if (typeof V.dictate === "function") {
      try {
        return V.dictate({
          onText: function (text) { onText(String(text || "").trim()); },
          onError: function (code) { if (onError) onError(String(code || "")); }
        });
      } catch (e) { if (onError) onError("start-failed"); return false; }
    }
    var Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Rec) { if (onError) onError("unsupported"); return false; }
    try {
      var rec = new Rec();
      rec.lang = "ar-EG-u-nu-latn";
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = function (event) {
        var out = "";
        for (var i = event.resultIndex; i < event.results.length; i += 1) out += event.results[i][0].transcript;
        onText(String(out || "").trim());
      };
      rec.onerror = function (event) { if (onError) onError(String((event && event.error) || "error")); };
      rec.start();
      return true;
    } catch (e) { if (onError) onError("start-failed"); return false; }
  }

  function queueCommand(text) {
    var clean = String(text == null ? "" : text).trim();
    var patterns = [/^ضيف\s+للطابور\s*/i, /^ضيف\s+الطابور\s*/i, /^ضيف\s+/i, /^أضف\s+للطابور\s*/i, /^اضف\s+للطابور\s*/i];
    for (var i = 0; i < patterns.length; i += 1) {
      if (patterns[i].test(clean)) return clean.replace(patterns[i], "").trim();
    }
    return clean;
  }

  function speakButton(text, label) {
    var btn = el("button", "mini ghost ac-say", label || "اسمع");
    btn.type = "button";
    btn.style.cssText = "padding:3px 8px;font-size:11px;background:transparent;color:var(--ag);border:1px solid var(--ag-line);border-radius:8px;white-space:nowrap";
    btn.addEventListener("click", function () {
      var mode = say(text);
      btn.textContent = mode === "google" ? "(جوجل)" : (mode === "device" ? "بيتكلم" : "الصوت مش متاح");
      setTimeout(function () { btn.textContent = label || "اسمع"; }, 2200);
    });
    return btn;
  }

  function renderVoice() {
    if (!voiceHost) return;
    voiceHost.innerHTML = "";
    var box = groupShell("الصوت", "الإيجنت بيسمعك ويتكلم بالعربي من غير أي مفتاح — على المتصفح نفسه (Web Speech).");
    var support = voiceSupport();
    var host = el("div", "ac-vbox");

    var chips = el("div", "ac-tools");
    chips.appendChild(el("span", "ac-st" + (support.dictate ? " done" : " bad"), support.dictate ? "بيسجّل صوتك " : "التسجيل مش مدعوم "));
    chips.appendChild(el("span", "ac-st" + (support.speak ? " done" : " bad"), support.speak ? "بيتكلم " : "الكلام مش مدعوم "));
    chips.appendChild(el("span", "ac-st" + (support.arabic ? " done" : " run"), support.arabic ? "فيه صوت عربي " : "مفيش صوت عربي — هيشتغل بخطة ب"));
    chips.appendChild(el("span", "ac-st done", voicePath().label));
    host.appendChild(chips);

    var btns = el("div", "ac-tools");
    var trySpeak = el("button", "solid", "اسمع جملة تجربة");
    trySpeak.type = "button";
    var speakOut = el("span", "ac-note", "");
    trySpeak.addEventListener("click", function () {
      var mode = say("أهلاً يا مستر يوسف، الصوت شغال بالعربي.");
      speakOut.textContent = mode === "device" ? "بيتكلم بصوت الجهاز — المفروض سمعت الجملة."
        : mode === "google" ? "مفيش صوت عربي على الجهاز، فبيتكلم بخطة ب (جوجل)."
        : "الصوت مش متاح دلوقتي — مفيش صوت على الجهاز والمسار البديل مش شغال.";
    });
    btns.appendChild(trySpeak);

    var tryMic = el("button", null, " جرّب الميكروفون");
    tryMic.type = "button";
    tryMic.addEventListener("click", function () {
      speakOut.textContent = "بتكلم… قول أي حاجة";
      var started = listen(function (text) {
        speakOut.textContent = text ? "سمعت: " + text : "مسمعتش حاجة — جرّب تاني.";
      }, function (code) {
        speakOut.textContent = code === "unsupported" ? "المتصفح مش بيدعم التسجيل." : "التسجيل ما اشتغلش (" + code + ") — لازم إذن الميكروفون.";
      });
      if (!started) speakOut.textContent = "مش قادر أبدأ التسجيل — اتأكد من إذن الميكروفون.";
    });
    btns.appendChild(tryMic);
    host.appendChild(btns);
    if (speakOut.textContent === "") speakOut.textContent = "";
    host.appendChild(speakOut);

    if (!support.arabic) {
      var note = el("div", "ac-note");
      note.style.cssText = "background:#fff7ed;border:1px solid #fed7aa;color:#9a3412;border-radius:12px;padding:9px 12px;line-height:1.8";
      note.textContent = "مفيش صوت عربي متثبّت على الجهاز. آيفون: الإعدادات ← إمكانية الوصول ← المحتوى المنطوق ← الأصوات ← العربية. أندرويد: الإعدادات ← النظام ← اللغات والإدخال ← تحويل النص إلى كلام ← تثبيت بيانات الصوت ← العربية. بعد التثبيت ارجع للصفحة وجرّب تاني.";
      host.appendChild(note);
    }

    box.appendChild(host);
    voiceHost.appendChild(box);
  }

  function renderGroups() {
    if (!groupsHost) return;
    groupsHost.innerHTML = "";
    GROUPS.forEach(function (group) {
      var box = groupShell(group.title, group.note);
      group.items.forEach(function (item) { box.appendChild(rowFor(item)); });
      groupsHost.appendChild(box);
    });
  }

  function renderMemory(rows) {
    if (!storeHost) return;
    storeHost.innerHTML = "";
    var box = groupShell("المخزن", "ذاكرة الإيجنت: مفاتيح وقيم بيستخدمها في شغله — محفوظة في agent_memory ومش بتتخلط بجداول المنصة.");
    var host = el("div", "ac-mem");
    if (!rows || !rows.length) {
      host.appendChild(el("p", "ac-note", "المخزن فاضي. الإيجنت بيحفظ فيه اللي محتاج يفتكره بين الجلسات."));
    } else {
      rows.forEach(function (row) {
        var line = el("div", "ac-memrow");
        line.appendChild(el("span", "ac-memkey", clip(row.key, 24)));
        var value = row.value;
        if (value && typeof value === "object") { try { value = JSON.stringify(value); } catch (e) { value = ""; } }
        line.appendChild(el("span", "ac-memval", clip(value, 120)));
        var del = el("button", "mini ghost", "امسح");
        del.type = "button";
        del.style.cssText = "padding:4px 8px;font-size:11.5px;background:transparent;color:var(--ag);border:1px solid var(--ag-line);border-radius:8px";
        del.addEventListener("click", function () {
          memoryDelete(row.key).then(function () { refreshMemory(); }, function () {});
        });
        line.appendChild(del);
        host.appendChild(line);
      });
    }
    box.appendChild(host);
    storeHost.appendChild(box);
  }

  function renderLog(rows) {
    if (!logHost) return;
    logHost.innerHTML = "";
    var box = groupShell("السجل", "آخر 20 عملية: وقت · أداة · نجح/فشل. محفوظ في agent_logs.");
    // معلومة هادية، مش تحذير: السجل مش مربوط بالمفتاح
    box.appendChild(el("p", "hint", "السجل وتقارير المتابعة محتاجين تسجيل دخول — مش علاقة بالمفتاح. لو المفتاح شغال والنتايج بتظهر، ده ملوش دعوة بالسجل."));
    var host = el("div", "ac-log");
    var list = rows && rows.length ? rows : readLocalLog().slice(-20).reverse().map(function (item) {
      return { tool: item.skill, ok: item.ok, note: item.text || item.note, created_at: item.at };
    });
    if (!list.length) {
      host.appendChild(el("p", "ac-note", "مفيش عمليات لسه."));
    } else {
      list.slice(0, 20).forEach(function (item) {
        var row = el("div", "ac-logrow");
        row.appendChild(el("span", "ac-t", stamp(item.created_at)));
        row.appendChild(el("span", "ac-tool", item.tool || "—"));
        row.appendChild(el("span", item.ok ? "ac-ok" : "ac-bad", item.ok ? "نجح" : "فشل"));
        row.appendChild(el("span", "ac-note2", clip(item.note || "", 70)));
        if (item.note) row.appendChild(speakButton(item.note, "اسمع"));
        host.appendChild(row);
      });
    }
    box.appendChild(host);
    logHost.appendChild(box);
  }

  function renderNeeds() {
    if (!needsHost) return;
    needsHost.innerHTML = "";
    var box = groupShell("الاحتياجات والمفاتيح", "المفتاح بيتحفظ في متصفحك انت بس، ومابيتبعتش لأي مكان غير صاحبه.");
    NEEDS.forEach(function (need) {
      var row = el("div", "ac-need");
      var info = el("div", "ac-need-info");
      info.appendChild(el("b", null, need.label));
      info.appendChild(el("span", null, need.note));
      row.appendChild(info);

      var ready = needReady(need.id);
      var badge = el("span", "ac-state" + (ready ? "" : " bad"), ready ? "شغال" : (need.optional ? "اختياري" : "محتاج مفتاح"));
      row.appendChild(badge);

      var keyRow = el("div", "ac-key");
      var input = document.createElement("input");
      input.type = "password";
      input.autocomplete = "off";
      input.spellcheck = false;
      input.placeholder = ready ? "مفتاح محفوظ — الصق واحد جديد لو عايز تغيّره" : need.placeholder;
      keyRow.appendChild(input);

      // المفاتيح في التاب ده بس — لازم يبان ده قبل ما يدوس حفظ
      var volatileNote = el("p", "hint", "المفتاح ده في الصفحة دي بس — لو قفلتها هتحتاج تلصقه تاني.");
      keyRow.appendChild(volatileNote);

      var save = el("button", "mini", "احفظ");
      save.type = "button";
      save.addEventListener("click", function () {
        var value = String(input.value || "").trim();
        if (value.length < 5) { badge.textContent = "اكتب المفتاح الأول"; badge.className = "ac-state bad"; return; }
        try { store.set(need.storeKey, value); } catch (e) {}
        input.value = "";
        badge.textContent = "شغال";
        badge.className = "ac-state";
        renderGroups();
        paintStatus();
      });
      keyRow.appendChild(save);

      var clear = el("button", "mini ghost", "امسح");
      clear.type = "button";
      clear.addEventListener("click", function () {
        try { store.set(need.storeKey, ""); } catch (e) {}
        badge.textContent = "محتاج مفتاح";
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

  function refreshMemory() {
    memoryLoad().then(function (rows) { renderMemory(rows); }, function () { renderMemory([]); });
  }

  function refreshLog() {
    logLoad().then(function (rows) { renderLog(rows); renderTasks(rows); }, function () { renderLog([]); renderTasks([]); });
  }

  function build() {
    root = document.getElementById("ac-root");
    if (!root || root.getAttribute("data-ready") === "1") return !!root;
    injectStyles();
    root.setAttribute("data-ready", "1");
    root.innerHTML = "";

    var hero = el("div", "ac-hero");
    hero.appendChild(logoNode());
    var text = el("div");
    text.appendChild(el("h2", null, "الإيجنت"));
    text.appendChild(el("p", null, "شغل الإيجنت بس — مفيش حاجة من أدوات المنصة هنا. المفتاح اللي جنب أي صف هو اللي بيشغّلها ويقفلها، ولما تقفلها الإيجنت بيقولك إنها مقفولة منك."));
    hero.appendChild(text);
    root.appendChild(hero);

    statusEl = el("div", "ac-sum");
    root.appendChild(statusEl);

    pauseHost = el("div");
    root.appendChild(pauseHost);

    accountHost = el("div");
    root.appendChild(accountHost);

    tasksHost = el("div");
    root.appendChild(tasksHost);

    queueHost = el("div");
    root.appendChild(queueHost);

    projHost = el("div");
    root.appendChild(projHost);

    voiceHost = el("div");
    root.appendChild(voiceHost);

    groupsHost = el("div");
    root.appendChild(groupsHost);

    storeHost = el("div");
    root.appendChild(storeHost);

    logHost = el("div");
    root.appendChild(logHost);

    needsHost = el("div");
    root.appendChild(needsHost);

    /* إيقاف محفوظ من مرة فاتت: لازم الشريط العائم والمحرّك يعرفوا من أول تحميل،
       وإلا الإيجنت يبان شغال وينفّذ وهو المفروض موقوف. */
    try {
      if (pauseState().paused && window.PH) {
        window.PH.agentPaused = true;
        if (window.PH.agentBar && typeof window.PH.agentBar.setOn === "function") window.PH.agentBar.setOn(false);
      }
    } catch (e) {}

    renderTasks([]);
    renderPause();
    renderAccount();
    renderQueue([]);
    renderProject([]);
    renderVoice();
    renderGroups();
    renderMemory([]);
    renderLog([]);
    renderNeeds();
    paintStatus();

    loadRemote().then(function () { renderGroups(); paintStatus(); }, function () {});
    refreshMemory();
    refreshLog();
    refreshQueue().then(function () {
      var pending = queueRows.filter(function (row) { return row.status === "queued"; });
      if (!pending.length) return;
      if (pauseState().paused) return;
      agentSwitch().then(function (sw) { if (sw.enabled && !sw.paused) runQueue(); }, function () {});
    });
    refreshProject();
    startPolling();
    try {
      if (window.speechSynthesis && window.speechSynthesis.addEventListener) {
        window.speechSynthesis.addEventListener("voiceschanged", function () { if (voiceHost) renderVoice(); });
      }
    } catch (e) {}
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

  window.CoreAgentStore = {
    log: logWrite,
    task: function (text, ok, source) {
      return logWrite({ text: text, ok: ok, tool: "", ms: 0 }, source || "main");
    },
    memory: { load: memoryLoad, save: memorySave, remove: memoryDelete }
  };

  window.CoreAgentPause = {
    state: pauseState,
    pause: agentPause,
    resume: agentResume,
    isPaused: function () { return pauseState().paused; }
  };

  window.CoreAgentQueue = {
    add: cmdAdd,
    list: cmdLoad,
    run: runQueue,
    remove: cmdDelete,
    clearDone: cmdClearDone,
    isNight: isNight
  };

  window.CoreAgentQueue.poll = startPolling;
  window.CoreAgentQueue.memoryPrompt = memoryPrompt;
  window.CoreAgentQueue.usage = usageTotals;

  window.CoreAgentVoice = {
    support: voiceSupport,
    say: say,
    listen: listen,
    queueCommand: queueCommand
  };

  window.CoreAgentProject = {
    list: projLoad,
    save: projSave,
    remove: projDelete
  };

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

  document.addEventListener("core:agent-log", function () {
    if (root && root.getAttribute("data-ready") === "1") refreshLog();
  });

  // حدث المهام: أي جزء يبلّغ إن مهمة بدأت أو خلصت
  document.addEventListener("agent:task", function (event) {
    var detail = (event && event.detail) || {};
    if (root && root.getAttribute("data-ready") === "1") {
      if (detail.state === "running" && detail.text) {
        running = { text: clip(detail.text, 80), at: Date.now(), queue: [] };
        renderTasks([]);
      } else {
        running = null;
        refreshLog();
      }
    }
  });

  document.addEventListener("core:section", function (event) {
    var name = event && event.detail && event.detail.name;
    if (name !== "agentcontrol") return;
    if (!build()) return;
    refreshLog();
    refreshMemory();
    refreshQueue();
    refreshProject();
    renderVoice();
    startPolling();
    paintStatus();
    loadRemote().then(function () { renderGroups(); paintStatus(); }, function () {});
  });
})();
