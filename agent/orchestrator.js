/* ============================================================
   عقل الأوركستراتور — إيجنت مستر يوسف
   ------------------------------------------------------------
   المستخدم بيكتب أمر بالعربي، والأوركستراتور:
     ١) يفهم الأمر ويطلّع خطة (مهام مرقّمة + معيار قبول لكل مهمة).
     ٢) يقسّم الخطة مهام ويوزّعها على وكلاء فرعيين، كل وكيل بصلاحية محدودة.
     ٣) ياخد شغل الوكلاء، ويراجعه بنفسه (مش يسلّم على طول).
     ٤) لو وكيل وقع: يعيده بتعليقات المراجعة، ولو فشل تاني يجيب وكيل غيره.
     ٥) يجمّع الناتج النهائي ويسلّمه، ومعاه بصراحة اللي مقدرش يعمله.
   ------------------------------------------------------------
   قواعد ثابتة:
     • مفيش تسليم من غير مراجعة — كل مهمة لازم تعدّي مراجع الأوركستراتور.
     • مفيش مفتاح بيتكتب في الكود ولا بيتخزن: النداء بيروح لمفتاح السيرفر
       عبر /api/model/generate (نفس مسار الإيجنت)، أو لمفتاح في ذاكرة الصفحة.
     • كل خطوة بتتسجل وبتظهر على الشاشة لحظة بلحظة.
   الواجهة: window.Orchestrator
     Orchestrator.run(command)   شغّل أمر
     Orchestrator.state()        الحالة الحالية
     Orchestrator.onChange       نداء عند أي تغيير (الواجهة بتتحدث لوحدها)
     Orchestrator.cancel()       وقّف التشغيل
   ============================================================ */
(function (root) {
  "use strict";

  var VERSION = "1.0.0";
  var KEY = "agent.orch.v1";          // آخر تشغيل (عشان الريفريش ما يضيّعش الشغل)
  var HISTORY_KEY = "agent.orch.history.v1";

  var LIMITS = {
    maxTasks: 6,          // سقف المهام في الخطة الواحدة
    maxAttempts: 2,       // محاولات لنفس الوكيل قبل ما نستبدله
    maxAgents: 2,         // وكيل أصلي + وكيل بديل
    concurrency: 3,       // وكلاء شغالين في نفس الوقت
    agentTimeoutMs: 120000,
    reviewTimeoutMs: 60000,
    maxModelCalls: 40,    // سقف النداءات لكل تشغيل (حماية من الحلقة)
    maxOutputChars: 20000
  };

  var state = null;
  var running = false;
  var cancelled = false;
  var listeners = [];

  /* ---------- أدوات صغيرة ---------- */

  function now() { return Date.now(); }
  function uid(prefix) { return (prefix || "id") + "-" + Math.random().toString(36).slice(2, 8) + now().toString(36).slice(-4); }
  function clamp(text, max) {
    var s = String(text == null ? "" : text);
    return s.length > max ? s.slice(0, max) + "\n…(اتقصّر)" : s;
  }
  function esc(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }
  function sleep(ms) { return new Promise(function (resolve) { setTimeout(resolve, ms); }); }
  function emit() {
    try { if (typeof Orchestrator.onChange === "function") Orchestrator.onChange(state); } catch (e) { /* الواجهة مش موجودة */ }
    listeners.slice().forEach(function (fn) { try { fn(state); } catch (e) { /* ignore */ } });
  }
  function save() {
    try { root.localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* مساحة ممتلئة */ }
  }
  function log(kind, text, extra) {
    if (!state) return;
    state.log.push({ at: new Date().toISOString(), kind: kind, text: String(text || ""), extra: extra || null });
    if (state.log.length > 400) state.log = state.log.slice(-400);
    emit();
  }

  /* ---------- استخراج JSON من رد الموديل ---------- */
  /* الموديلات بتحط شرح حوالين الـJSON، أو أسوار ``` — بنطلّع أول كائن متوازن */
  function jsonFrom(text) {
    var s = String(text || "").replace(/```(?:json)?/gi, "```");
    var fence = s.indexOf("```");
    if (fence !== -1) {
      var end = s.indexOf("```", fence + 3);
      var inside = end === -1 ? s.slice(fence + 3) : s.slice(fence + 3, end);
      if (inside.indexOf("{") !== -1) s = inside;
    }
    var start = s.indexOf("{");
    if (start === -1) return null;
    var depth = 0, inString = false, quote = "", escape = false;
    for (var i = start; i < s.length; i += 1) {
      var ch = s[i];
      if (escape) { escape = false; continue; }
      if (ch === "\\") { escape = true; continue; }
      if (inString) {
        if (ch === quote) { inString = false; quote = ""; }
        continue;
      }
      if (ch === '"' || ch === "'") { inString = true; quote = ch; continue; }
      if (ch === "{") depth += 1;
      else if (ch === "}") {
        depth -= 1;
        if (depth === 0) {
          var slice = s.slice(start, i + 1);
          try { return JSON.parse(slice); } catch (e) {
            try { return JSON.parse(slice.replace(/,\s*([}\]])/g, "$1")); } catch (e2) { return null; }
          }
        }
      }
    }
    return null;
  }

  /* ============================================================
     النداء على الموديل — مسار واحد للكل
     ============================================================ */

  function agent() { return root.CoreAgent || null; }

  /* بنختار مزوّد: اللي المستخدم ظابطه، وإلا أول مزوّد عنده مفتاح،
     وإلا "groq" — اللي من غير مفتاح بيروح لمفتاح السيرفر في الـWorker. */
  function providerId() {
    var A = agent();
    if (!A) return "groq";
    var chosen = "";
    try { chosen = (A.models() || {}).build || "local"; } catch (e) { chosen = "local"; }
    if (chosen && chosen !== "local") return chosen;
    var list = [];
    try { list = A.providers() || []; } catch (e) { list = []; }
    for (var i = 0; i < list.length; i += 1) {
      if (list[i] && list[i].hasKey) return list[i].id;
    }
    return "groq";
  }

  function canModel() {
    var A = agent();
    if (!A || typeof A.askModel !== "function") return false;
    if (typeof A.providers !== "function" || typeof A.hasKey !== "function") return true;
    var list = [];
    try { list = A.providers() || []; } catch (error) { return true; }
    return list.some(function (p) { return p && A.hasKey(p.id); });
  }

  var AUTH_RE = /sign_in_required|محتاج تسجيل دخول|\b401\b|Unauthorized/i;
  function friendlyReason(reason) {
    var text = String(reason || "");
    if (AUTH_RE.test(text)) return "محتاج تسجيل دخول عشان أستخدم مفتاح السيرفر (الجلسة مش موجودة في المتصفح ده)";
    return text;
  }

  async function callModel(prompt, system, opts) {
    opts = opts || {};
    var A = agent();
    if (!A || typeof A.askModel !== "function") {
      return { ok: false, text: "", reason: "محرّك الموديل مش متحمّل في الصفحة (agent.js)" };
    }
    if (state && state.calls >= LIMITS.maxModelCalls) {
      return { ok: false, text: "", reason: "وصلنا سقف النداءات (" + LIMITS.maxModelCalls + ") في التشغيل الواحد" };
    }
    if (state) { state.calls += 1; emit(); }

    var provider = opts.provider || providerId();
    var attempts = 0;
    var last = { ok: false, text: "", reason: "مفيش رد" };
    while (attempts < 2) {
      attempts += 1;
      var res = null;
      try { res = await A.askModel(provider, prompt, system || ""); }
      catch (error) { res = { ok: false, reason: (error && error.message) || "خطأ غير معروف" }; }
      if (res && res.ok && String(res.text || "").trim()) {
        return { ok: true, text: String(res.text).trim(), provider: res.provider || provider, attempts: attempts };
      }
      last = { ok: false, text: "", reason: friendlyReason((res && (res.reason || res.text)) || "رد فاضي"), provider: provider, auth: AUTH_RE.test(String((res && res.reason) || "")) };
      if (last.auth) break;
      if (/مدفوع|مفيش مزوّد|مالوش مفتاح/i.test(String(last.reason))) break; // مش هينفع نعيد
      if (attempts < 2) await sleep(900);
    }
    return last;
  }

  /* ============================================================
     ١) التخطيط — الأمر يتحوّل خطة مهام
     ============================================================ */

  var PLANNER_SYSTEM = [
    "أنت عقل الأوركستراتور في منصة مستر يوسف. مهمتك تحوّل أمر المستخدم بالعربي لخطة تنفيذ.",
    "قواعد صارمة:",
    "١) ردّك JSON صالح بس — مفيش أي كلام قبله أو بعده، ومفيش أسوار كود.",
    "٢) من ٢ لـ٦ مهام. كل مهمة يشيلها وكيل واحد لوحده من غير ما يسأل المستخدم.",
    "٣) كل مهمة ليها معيار قبول مكتوب (accept) يتقاس، مش كلام عام.",
    "٤) المهام اللي بتعتمد على غيرها تحطّها في needs بأرقام المهام السابقة بس.",
    "٥) متخترعش متطلبات من عندك، ومتضيّعش حاجة طلبها المستخدم.",
    "٦) لو الأمر صغير (سؤال أو مهمة واحدة)، رجّع مهمة واحدة بس.",
    "٧) tools: اختار من [model, files, read, calc] — files للبناء، read لقراءة صفحة/بحث، calc للحساب.",
    "الشكل المطلوب:",
    '{"title":"عنوان قصير","goal":"الهدف في سطر","kind":"build|research|content|ops|mixed",' +
    '"tasks":[{"id":"t1","title":"اسم المهمة","brief":"اللي الوكيل يعمله بالتفصيل",' +
    '"accept":["معيار ١","معيار ٢"],"needs":[],"tools":["model"]}],' +
    '"final":"شكل التسليم النهائي للمستخدم"}'
  ].join("\n");

  function normalizePlan(raw, command) {
    if (!raw || typeof raw !== "object") return null;
    var tasks = Array.isArray(raw.tasks) ? raw.tasks : [];
    if (!tasks.length) return null;
    var seen = {};
    var clean = [];
    tasks.slice(0, LIMITS.maxTasks).forEach(function (task, index) {
      if (!task || typeof task !== "object") return;
      var id = String(task.id || ("t" + (index + 1))).replace(/[^A-Za-z0-9_-]/g, "") || ("t" + (index + 1));
      if (seen[id]) id = id + "-" + (index + 1);
      seen[id] = true;
      var accept = Array.isArray(task.accept) ? task.accept : (task.accept ? [task.accept] : []);
      var tools = Array.isArray(task.tools) ? task.tools : [];
      tools = tools.map(function (t) { return String(t || "").toLowerCase(); })
        .filter(function (t, i, arr) { return ["model", "files", "read", "calc"].indexOf(t) !== -1 && arr.indexOf(t) === i; });
      if (tools.indexOf("model") === -1) tools.push("model");
      clean.push({
        id: id,
        title: String(task.title || ("مهمة " + (index + 1))).slice(0, 120),
        brief: String(task.brief || task.title || "").slice(0, 1200),
        accept: accept.map(function (a) { return String(a || "").slice(0, 200); }).filter(Boolean).slice(0, 6),
        needs: (Array.isArray(task.needs) ? task.needs : []).map(function (n) { return String(n || ""); }).filter(function (n) { return n && n !== id; }),
        tools: tools
      });
    });
    if (!clean.length) return null;
    /* المهام لازم تعتمد على مهام موجودة قبلها بس */
    var order = {};
    clean.forEach(function (task, i) { order[task.id] = i; });
    clean.forEach(function (task) {
      task.needs = task.needs.filter(function (n) { return order[n] !== undefined && order[n] < order[task.id]; });
    });
    return {
      title: String(raw.title || "مهمة").slice(0, 120),
      goal: String(raw.goal || command || "").slice(0, 600),
      kind: String(raw.kind || "mixed").slice(0, 20),
      final: String(raw.final || "").slice(0, 400),
      tasks: clean,
      source: "model"
    };
  }

  /* خطة احتياطية لو الموديل مردّش JSON سليم — مهمة واحدة، وبصراحة */
  function fallbackPlan(command, reason) {
    return {
      title: clamp(command, 80),
      goal: command,
      kind: "mixed",
      final: "رد مباشر على الأمر",
      source: "fallback",
      note: reason || "",
      tasks: [{
        id: "t1",
        title: "تنفيذ الأمر",
        brief: command,
        accept: ["رد بيحل الأمر اللي اتطلب"],
        needs: [],
        tools: ["model"]
      }]
    };
  }

  /* قواعد التعلم: نفس ملف agent/rules.json اللي الصفحة بتقراه — بتتحقن في برومبت كل تشغيل */
  var rulesCache = null;
  async function learningRules() {
    if (rulesCache !== null) return rulesCache;
    rulesCache = "";
    if (!root.fetch) return rulesCache;
    try {
      var res = await root.fetch("../agent/rules.json", { cache: "no-store" });
      var data = await res.json();
      var items = ((data && data.items) || []).filter(function (r) { return r && !r.disabled && r.text; });
      rulesCache = items.slice(-6).map(function (r) { return "- " + String(r.text).slice(0, 200); }).join("\n");
    } catch (error) { rulesCache = ""; }
    return rulesCache;
  }

  async function makePlan(command, askFn) {
    var ask = askFn || callModel; // صفحة الأوامر بتمرّر موديل الدور بتاعها
    var rules = await learningRules();
    var system = PLANNER_SYSTEM + (rules ? "\n\nقواعد اتعلمناها من فشل سابق (التزم بيها):\n" + rules : "");
    var prompt = "أمر المستخدم:\n" + command + "\n\nرجّع الخطة JSON بس.";
    var first = await ask(prompt, system, {});
    var parsed = first.ok ? jsonFrom(first.text) : null;
    var plan = normalizePlan(parsed, command);
    if (plan) { plan.raw = first.text; return plan; }

    /* محاولة تصليح واحدة: نطلب نفس الشكل بس */
    if (first.ok) {
      var repairPrompt = "الرد اللي فات مش JSON صالح أو ناقص مهام. رجّع نفس الخطة JSON بس بالشكل المطلوب، من غير أي كلام تاني.\n" +
        "الأمر: " + command + "\nردك السابق:\n" + clamp(first.text, 2000);
      var second = await ask(repairPrompt, system, {});
      var plan2 = second.ok ? normalizePlan(jsonFrom(second.text), command) : null;
      if (plan2) { plan2.raw = second.text; return plan2; }
    }
    return fallbackPlan(command, first.ok ? "رد الموديل مش خطة صالحة" : ("الموديل مش رادّ: " + first.reason));
  }

  /* ============================================================
     ٢) أدوات الوكيل الفرعي — صلاحية محدودة على قد مهمته
     ============================================================ */

  var SEARCH_WORKER = "https://muddy-lab-5564.yy01035336255.workers.dev";

  async function toolSearch(query) {
    if (!root.fetch) return { ok: false, text: "مفيش اتصال في المتصفح" };
    try {
      var res = await root.fetch(SEARCH_WORKER + "/?q=" + encodeURIComponent(query), {});
      var data = await res.json();
      var rows = (data && data.results) || [];
      if (!res.ok || !rows.length) return { ok: false, text: "البحث رجّع " + res.status + " من غير نتايج" };
      return {
        ok: true,
        text: rows.slice(0, 5).map(function (r, i) {
          return (i + 1) + ") " + String(r.title || "") + " — " + String(r.url || "") + "\n" + clamp(r.snippet || "", 240);
        }).join("\n")
      };
    } catch (error) { return { ok: false, text: "البحث وقع: " + ((error && error.message) || error) }; }
  }

  async function toolRead(url) {
    if (!root.fetch) return { ok: false, text: "مفيش اتصال في المتصفح" };
    var target = /^https?:\/\//i.test(url) ? url : "https://" + url;
    try {
      var res = await root.fetch("https://r.jina.ai/" + target, {});
      var text = await res.text();
      if (!res.ok || !String(text).trim()) return { ok: false, text: "الصفحة رجّعت " + res.status };
      return { ok: true, text: clamp(text, 6000) };
    } catch (error) { return { ok: false, text: "قراءة الصفحة وقعت: " + ((error && error.message) || error) }; }
  }

  /* حساب من غير eval: أرقام وعمليات بس */
  function toolCalc(expr) {
    var clean = String(expr || "").replace(/[٠-٩]/g, function (d) { return String("٠١٢٣٤٥٦٧٨٩".indexOf(d)); })
      .replace(/[×xX]/g, "*").replace(/÷/g, "/").replace(/[,\s]/g, "");
    if (!/^[0-9+\-*/%().]+$/.test(clean)) return { ok: false, text: "التعبير فيه حاجة مش حساب" };
    try {
      var value = Function('"use strict";return (' + clean + ")")();
      if (typeof value !== "number" || !isFinite(value)) return { ok: false, text: "الناتج مش رقم" };
      return { ok: true, text: String(Math.round(value * 1e6) / 1e6) };
    } catch (error) { return { ok: false, text: "مقدرتش أحسب: " + clean }; }
  }

  /* بناء ملفات حقيقية بمحرّك المشاريع الموجود (PH.agentPlan + PH.agentExec) */
  function loadEngines() {
    var PH = root.PH;
    if (PH && PH.agentPlan && PH.agentExec) return Promise.resolve(true);
    return new Promise(function (resolve) {
      var left = 2;
      function done() { left -= 1; if (left <= 0) resolve(!!(root.PH && root.PH.agentPlan && root.PH.agentExec)); }
      ["../assets/agent-plan.js", "../assets/agent-exec.js"].forEach(function (src) {
        var tag = document.createElement("script");
        tag.src = src + "?v=" + VERSION;
        tag.onload = done;
        tag.onerror = done;
        document.head.appendChild(tag);
      });
    });
  }

  async function toolFiles(request) {
    var ok = await loadEngines();
    if (!ok) return { ok: false, text: "محرّك المشاريع مش متحمّل" };
    var plan = null;
    try { plan = await root.PH.agentPlan.build(request); } catch (error) { plan = null; }
    if (!plan || !Array.isArray(plan.files) || !plan.files.length) {
      return { ok: false, text: "التخطيط مطلّعش ملفات: " + ((plan && (plan.message || plan.reason)) || "خطة فاضية") };
    }
    var out = null;
    try { out = await root.PH.agentExec.run(plan, { concurrency: 3 }); } catch (error) { out = null; }
    if (!out) return { ok: false, text: "المنفّذ وقع" };
    if (!out.ok) {
      return {
        ok: false,
        text: "البناء رجّع أخطاء: " + ((out.errors || []).map(function (e) { return (e.path ? e.path + ": " : "") + e.message; }).join(" · ") || "من غير تفاصيل")
      };
    }
    var inlined = "";
    try { inlined = root.PH.agentExec._inlineHtml ? root.PH.agentExec._inlineHtml(out.files) : ""; } catch (error) { inlined = ""; }
    return {
      ok: true,
      text: "اتبنى " + out.files.length + " ملف: " + out.files.map(function (f) { return f.path; }).join(", "),
      files: out.files.map(function (f) { return { path: f.path, content: f.content }; }),
      link: out.link || "",
      artifact: inlined || ((out.files.filter(function (f) { return /index\.html$/i.test(f.path); })[0] || {}).content || "")
    };
  }

  function toolbelt(task) {
    var tools = task.tools || ["model"];
    var belt = {};
    if (tools.indexOf("read") !== -1) { belt.search = toolSearch; belt.read = toolRead; }
    if (tools.indexOf("calc") !== -1) { belt.calc = toolCalc; }
    if (tools.indexOf("files") !== -1) { belt.files = toolFiles; }
    return belt;
  }

  /* ============================================================
     ٣) الوكيل الفرعي — بيشتغل بخطوات، وبيرجّع ناتج
     ============================================================ */

  var AGENT_SYSTEM = [
    "أنت وكيل فرعي في منصة مستر يوسف. بتنفّذ مهمة واحدة بس، وبترجّع ناتج جاهز.",
    "ردّك في كل خطوة JSON صالح بس، بالشكل:",
    '{"action":"tool","tool":"search|read|calc|files","arg":"المدخل"}',
    "أو لما تخلص:",
    '{"action":"done","output":"الناتج الكامل بالعربي، جاهز للتسليم"}',
    "قواعد: استخدم أداة بس لو فعلاً محتاجها. متخترعش معلومة. متسألش المستخدم أي سؤال — قرّر بنفسك.",
    "الناتج لازم يحقق معايير القبول المكتوبة، ويكتب صريح لو حاجة مش متأكد منها."
  ].join("\n");

  function agentSystem(task, belt, rules) {
    var names = Object.keys(belt);
    return AGENT_SYSTEM + "\nالأدوات المتاحة لك: " + (names.length ? names.join(", ") : "مفيش (اشتغل بالمعرفة والتخطيط)") + "." +
      (rules ? "\n\nقواعد اتعلمناها من فشل سابق (التزم بيها):\n" + rules : "");
  }

  async function runAgent(task, ctx, feedback) {
    var belt = toolbelt(task);
    var rules = await learningRules();
    var steps = [];
    var deps = (task.needs || []).map(function (id) {
      var dep = ctx.results[id];
      return dep && dep.ok ? ("[" + id + "] " + clamp(dep.output, 900)) : "";
    }).filter(Boolean).join("\n\n");

    var prompt = "المهمة: " + task.title + "\n" + task.brief +
      "\n\nمعايير القبول:\n" + (task.accept.length ? task.accept.map(function (a, i) { return (i + 1) + ") " + a; }).join("\n") : "١) ناتج واضح ومكتمل") +
      (deps ? "\n\nشغل المهام اللي قبلها:\n" + deps : "") +
      (feedback ? "\n\nالمراجعة رفضت المحاولة اللي فاتت. لازم تصلّح:\n" + feedback : "") +
      "\n\nابدأ بأول خطوة (JSON بس).";

    var transcript = [];
    var finalOutput = "";
    var files = [];
    var artifact = "";
    var link = "";
    var started = now();

    for (var step = 0; step < 4; step += 1) {
      if (cancelled) return { ok: false, output: "", steps: steps, reason: "اتلغى" };
      if (now() - started > LIMITS.agentTimeoutMs) break;
      var ask = await (ctx.ask || callModel)(prompt + (transcript.length ? "\n\nسجل خطواتك:\n" + transcript.join("\n") : ""), agentSystem(task, belt, rules), {});
      if (!ask.ok) return { ok: false, output: "", steps: steps, reason: "الموديل مش رادّ: " + ask.reason };
      var parsed = jsonFrom(ask.text);
      if (!parsed || !parsed.action) {
        if (String(ask.text || "").trim().length > 60) { finalOutput = String(ask.text).trim(); break; }
        transcript.push("الرد اللي فات مش JSON. رجّع JSON بالشكل المطلوب.");
        continue;
      }
      if (parsed.action === "done") { finalOutput = String(parsed.output || "").trim(); break; }
      if (parsed.action === "tool") {
        var name = String(parsed.tool || "").toLowerCase();
        var arg = String(parsed.arg || "").trim();
        var fn = belt[name];
        if (!fn) { transcript.push("أداة مش متاحة لك: " + name + " — اشتغل بالمتاح."); continue; }
        if (!arg) { transcript.push("نداء " + name + " من غير مدخل."); continue; }
        var res = await fn(arg);
        steps.push({ tool: name, arg: clamp(arg, 120), ok: !!res.ok, note: clamp(res.text, 200) });
        if (res.files && res.files.length) { files = res.files; artifact = res.artifact || ""; link = res.link || ""; }
        transcript.push("أداة " + name + "(" + clamp(arg, 80) + ") → " + (res.ok ? "نجحت:\n" + clamp(res.text, 1800) : "فشلت: " + clamp(res.text, 300)));
        emit();
        continue;
      }
      transcript.push("مفهومش الرد. استخدم action=tool أو action=done.");
    }

    if (!finalOutput && files.length) {
      finalOutput = "اتبنى مشروع من " + files.length + " ملف (" + files.map(function (f) { return f.path; }).join(", ") + ") وهو جاهز للمعاينة.";
    }
    if (!finalOutput) {
      var last = await (ctx.ask || callModel)(prompt + "\n\nمفيش وقت لأدوات. اكتب الناتج النهائي دلوقتي كنص عربي كامل.", agentSystem(task, {}, rules), {});
      finalOutput = last.ok ? String(last.text).trim() : "";
    }
    return {
      ok: !!finalOutput,
      output: clamp(finalOutput, LIMITS.maxOutputChars),
      files: files,
      artifact: artifact,
      link: link,
      steps: steps,
      reason: finalOutput ? "" : "الوكيل مرجّعش ناتج"
    };
  }

  /* ============================================================
     ٤) المراجعة — الأوركستراتور هو اللي يراجع، مش المستخدم
     ============================================================ */

  var REVIEW_SYSTEM = [
    "أنت مراجع صارم في منصة مستر يوسف. بتقيس ناتج وكيل على معايير القبول المكتوبة.",
    "ممنوع المجاملة: لو الناتج عام أو ناقص أو مش بيحقق معيار، ارفضه.",
    "ردّك JSON صالح بس:",
    '{"ok":true,"score":85,"issues":["مشكلة محددة"],"fix":"اللي الوكيل يعمله بالظبط في المحاولة الجاية"}'
  ].join("\n");

  function localReview(task, result) {
    var problems = [];
    var output = String((result && result.output) || "").trim();
    if (!output) problems.push("الناتج فاضي");
    else if (output.length < 30) problems.push("الناتج قصير جدًا ومش بيغطي المهمة");
    if ((task.tools || []).indexOf("files") !== -1 && (!result || !result.files || !result.files.length)) {
      problems.push("مطلوب ملفات ومفيش أي ملف اتبنى");
    }
    return problems;
  }

  async function reviewTask(task, result, askFn) {
    var problems = localReview(task, result);
    if (problems.length) {
      return { ok: false, score: 20, issues: problems, fix: "اكتب ناتج كامل بيحقق: " + (task.accept.join(" / ") || "المهمة"), source: "rules" };
    }
    var prompt = "المهمة: " + task.title + "\n" + task.brief +
      "\n\nمعايير القبول:\n" + (task.accept.length ? task.accept.map(function (a, i) { return (i + 1) + ") " + a; }).join("\n") : "١) ناتج مكتمل وواضح") +
      "\n\nناتج الوكيل:\n" + clamp(result.output, 6000) +
      ((result.files && result.files.length) ? "\n\nملفات اتبنت: " + result.files.map(function (f) { return f.path; }).join(", ") : "") +
      "\n\nقيّم الناتج JSON بس.";
    /* لو المستخدم ظابط موديل مراجعة مختلف، المراجعة بتحصل بيه — مش بنفس موديل الشغل */
    var reviewProvider = "";
    try {
      var chosen = (agent().models() || {}).review || "local";
      if (chosen && chosen !== "local") reviewProvider = chosen;
    } catch (error) { reviewProvider = ""; }
    var ask = await (askFn || callModel)(prompt, REVIEW_SYSTEM, reviewProvider ? { provider: reviewProvider } : {});
    if (!ask.ok) {
      return { ok: true, score: null, issues: [], fix: "", source: "unverified", note: "المراجعة بالموديل ماحصلتش (" + ask.reason + ")" };
    }
    var verdict = jsonFrom(ask.text);
    if (!verdict || typeof verdict.ok !== "boolean") {
      return { ok: true, score: null, issues: [], fix: "", source: "unverified", note: "رد المراجع مش مفهوم" };
    }
    return {
      ok: verdict.ok === true,
      score: typeof verdict.score === "number" ? verdict.score : null,
      issues: (Array.isArray(verdict.issues) ? verdict.issues : []).map(function (i) { return String(i).slice(0, 240); }).slice(0, 6),
      fix: String(verdict.fix || "").slice(0, 500),
      source: "model"
    };
  }

  /* ============================================================
     ٥) التشغيل — توزيع، متابعة، إعادة، ثم تسليم
     ============================================================ */

  function taskById(id) {
    if (!state || !state.plan) return null;
    for (var i = 0; i < state.plan.tasks.length; i += 1) {
      if (state.plan.tasks[i].id === id) return state.plan.tasks[i];
    }
    return null;
  }

  function setStatus(taskId, status, extra) {
    var row = taskById(taskId);
    if (!row) return;
    row.status = status;
    if (extra) { Object.keys(extra).forEach(function (k) { row[k] = extra[k]; }); }
    if (status === "running" && !row.startedAt) row.startedAt = new Date().toISOString();
    if (status === "done" || status === "failed") row.endedAt = new Date().toISOString();
    save();
    emit();
  }

  /* مهمة واحدة: وكيل → مراجعة → إعادة أو وكيل بديل */
  async function runTask(task, ctx) {
    var attempts = 0;
    var feedback = "";
    var lastResult = null;
    var lastReview = null;
    var agentNo = 1;

    while (attempts < LIMITS.maxAttempts && agentNo <= LIMITS.maxAgents) {
      if (cancelled) break;
      attempts += 1;
      setStatus(task.id, "running", { attempts: attempts, agent: "وكيل " + agentNo });
      var result = await runAgent(task, ctx, feedback);
      lastResult = result;
      if (cancelled) break;
      /* مشكلة صلاحية/جلسة: مفيش فايدة من إعادة المحاولة ولا وكيل تاني */
      if (!result.ok && /تسجيل دخول/.test(String(result.reason || ""))) {
        lastReview = { ok: false, score: 0, issues: [result.reason], fix: "", source: "auth" };
        break;
      }

      if (!result.ok) {
        lastReview = { ok: false, score: 0, issues: [result.reason || "الوكيل مرجّعش ناتج"], fix: "ابدأ من جديد بناتج كامل", source: "rules" };
        feedback = lastReview.issues.join(" · ");
      } else {
        setStatus(task.id, "reviewing", {});
        lastReview = await reviewTask(task, result, ctx.reviewAsk);
        if (lastReview.ok) {
          setStatus(task.id, "done", {
            output: result.output,
            files: (result.files || []).map(function (f) { return { path: f.path, size: String(f.content || "").length }; }),
            artifact: result.artifact || "",
            link: result.link || "",
            review: lastReview,
            steps: result.steps
          });
          ctx.results[task.id] = { ok: true, output: result.output, files: result.files || [], artifact: result.artifact || "", link: result.link || "" };
          return { ok: true, result: result, review: lastReview, attempts: attempts };
        }
        feedback = (lastReview.issues || []).join("\n") + (lastReview.fix ? "\nالمطلوب: " + lastReview.fix : "");
      }

      /* فشل: نعيد نفس الوكيل بتعليقات المراجعة، وبعد آخر محاولة نجيب وكيل بديل */
      if (attempts < LIMITS.maxAttempts) {
        setStatus(task.id, "retrying", { review: lastReview });
        await sleep(600);
        continue;
      }
      if (agentNo < LIMITS.maxAgents) {
        agentNo += 1;
        attempts = 0;
        setStatus(task.id, "replacing", { review: lastReview, agent: "وكيل " + agentNo });
        feedback = "الوكيل الأول فشل في تحقيق المعايير. جرّب مدخل مختلف تمامًا.\n" +
          ((lastReview.issues || []).join("\n") || "") + (lastReview.fix ? "\n" + lastReview.fix : "");
        await sleep(600);
        continue;
      }
    }

    var why = cancelled ? "اتلغى التشغيل" : ((lastReview && lastReview.issues && lastReview.issues.join(" · ")) || "الوكيل مقفلش المهمة");
    setStatus(task.id, "failed", { review: lastReview, reason: why, attempts: attempts });
    ctx.results[task.id] = { ok: false, output: "", reason: why };
    return { ok: false, result: lastResult, review: lastReview, attempts: attempts };
  }

  /* جدولة: المهام اللي متطلباتها خلصت بتشتغل، بسقف تزامن */
  async function runAllTasks(plan, ctx) {
    var pending = plan.tasks.slice();
    var active = 0;
    var done = 0;

    return new Promise(function (resolve) {
      function pump() {
        if (cancelled) { resolve(); return; }
        if (!pending.length && active === 0) { resolve(); return; }
        for (var i = 0; i < pending.length && active < LIMITS.concurrency; i += 1) {
          var task = pending[i];
          var ready = (task.needs || []).every(function (id) {
            var dep = taskById(id);
            return dep && (dep.status === "done" || dep.status === "failed");
          });
          if (!ready) continue;
          pending.splice(i, 1);
          i -= 1;
          active += 1;
          (function (row) {
            runTask(row, ctx).then(function () {
              active -= 1; done += 1;
              if (state) state.done = done;
              emit();
              pump();
            }).catch(function (error) {
              active -= 1;
              setStatus(row.id, "failed", { reason: (error && error.message) || "خطأ غير معروف" });
              pump();
            });
          })(task);
        }
        if (!pending.length && active === 0) resolve();
      }
      pump();
    });
  }

  /* ============================================================
     ٦) التسليم — ناتج واحد للمستخدم، ومعاه اللي مقدرش يتم
     ============================================================ */

  var DELIVER_SYSTEM = [
    "أنت الأوركستراتور في منصة مستر يوسف. بتسلّم للمستخدم نتيجة شغل وكلائك.",
    "اكتب بالعربي المصري، بنقط مختصرة، ومن غير مقدمات ولا مبالغة.",
    "قواعد: (١) ابدأ بالنتيجة نفسها مش بسرد الخطوات. (٢) ادمج نواتج المهام في رد واحد متماسك. " +
    "(٣) لو مهمة فشلت، اكتب في الآخر سطر «اللي مقدرتش أعمله» واذكر السبب بصراحة. " +
    "(٤) متقولش إن حاجة نجحت وهي فاشلة. (٥) مفيش روابط مخترعة."
  ].join("\n");

  function localDeliver(plan, tasks) {
    var done = tasks.filter(function (t) { return t.status === "done"; });
    var failed = tasks.filter(function (t) { return t.status !== "done"; });
    var lines = [];
    lines.push("خلصت " + done.length + " من " + tasks.length + " مهمة" + (failed.length ? " — و" + failed.length + " وقفت" : "") + ".");
    done.forEach(function (t, i) {
      lines.push("");
      lines.push((i + 1) + ") " + t.title);
      lines.push(clamp(t.output || "", 700));
      if (t.link) lines.push("اللينك: " + t.link);
    });
    if (failed.length) {
      lines.push("");
      lines.push("اللي مقدرتش أعمله:");
      failed.forEach(function (t) {
        lines.push("- " + t.title + ": " + ((t.review && t.review.issues && t.review.issues[0]) || t.reason || "مش واضح"));
      });
    }
    return lines.join("\n");
  }

  async function deliver(command, plan, tasks, askFn) {
    var done = tasks.filter(function (t) { return t.status === "done"; });
    if (!done.length) {
      return {
        ok: false,
        text: "مقدرتش أنفّذ الأمر. " + (tasks.map(function (t) {
          return t.title + ": " + ((t.review && t.review.issues && t.review.issues[0]) || t.reason || "فشل");
        }).join(" · ") || "كل الوكلاء وقعوا"),
        source: "rules"
      };
    }
    var body = tasks.map(function (t) {
      return "## " + t.title + " (" + (t.status === "done" ? "خلصت" : "فشلت") + ")\n" + clamp(t.output || t.reason || "", 2500);
    }).join("\n\n");
    var prompt = "أمر المستخدم: " + command + "\n\nهدف الخطة: " + plan.goal +
      "\n\nشكل التسليم المطلوب: " + (plan.final || "رد مباشر") +
      "\n\nنواتج الوكلاء:\n" + body +
      "\n\nاكتب التسليم النهائي للمستخدم.";
    var ask = await (askFn || callModel)(prompt, DELIVER_SYSTEM, {});
    if (ask.ok) return { ok: true, text: ask.text, source: "model" };
    return { ok: true, text: localDeliver(plan, tasks), source: "rules", note: ask.reason };
  }

  /* ============================================================
     ٧) الواجهة البرمجية
     ============================================================ */

  function freshState(command) {
    return {
      id: uid("run"),
      version: VERSION,
      command: command,
      startedAt: new Date().toISOString(),
      endedAt: "",
      status: "planning",
      calls: 0,
      done: 0,
      plan: null,
      final: "",
      finalSource: "",
      error: "",
      log: []
    };
  }

  function loadLast() {
    try {
      var raw = root.localStorage.getItem(KEY);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      if (!parsed || !parsed.command) return null;
      if (parsed.status === "planning" || parsed.status === "running") parsed.status = "stopped";
      return parsed;
    } catch (e) { return null; }
  }

  function pushHistory(entry) {
    try {
      var list = JSON.parse(root.localStorage.getItem(HISTORY_KEY) || "[]");
      if (!Array.isArray(list)) list = [];
      list.unshift(entry);
      root.localStorage.setItem(HISTORY_KEY, JSON.stringify(list.slice(0, 10)));
    } catch (e) { /* ignore */ }
  }

  function history() {
    try {
      var list = JSON.parse(root.localStorage.getItem(HISTORY_KEY) || "[]");
      return Array.isArray(list) ? list : [];
    } catch (e) { return []; }
  }

  async function run(command) {
    var text = String(command || "").trim();
    if (!text) return { ok: false, reason: "اكتب الأمر الأول" };
    if (running) return { ok: false, reason: "فيه تشغيل شغال — استنى أو دوس وقّف" };
    running = true;
    cancelled = false;
    state = freshState(text);
    save();
    log("start", "الأمر: " + clamp(text, 200));
    emit();

    try {
      if (!canModel()) {
        state.status = "error";
        state.error = "محتاج تسجيل دخول عشان الأوركستراتور يشتغل (أو الصق مفتاح موديل في «الموديلات»). من غير مفتاح مفيش خطة ولا وكلاء.";
        log("error", state.error);
        running = false;
        save();
        emit();
        return state;
      }

      state.status = "planning";
      emit();
      var plan = await makePlan(text);
      state.plan = plan;
      plan.tasks.forEach(function (t) {
        t.status = "pending"; t.attempts = 0; t.output = ""; t.review = null; t.agent = "";
      });
      log("plan", "الخطة: " + plan.tasks.length + " مهمة" + (plan.source === "fallback" ? " (خطة احتياطية: " + (plan.note || "") + ")" : ""));
      if (cancelled) { state.status = "stopped"; running = false; save(); emit(); return state; }

      state.status = "running";
      emit();
      var ctx = { results: {} };
      await runAllTasks(plan, ctx);

      state.status = "delivering";
      emit();
      var out = await deliver(text, plan, plan.tasks);
      state.final = out.text;
      state.finalSource = out.source;
      state.endedAt = new Date().toISOString();
      var failed = plan.tasks.filter(function (t) { return t.status !== "done"; }).length;
      state.status = cancelled ? "stopped" : (failed ? "partial" : "done");
      log("final", "التسليم (" + out.source + ") — " + (failed ? failed + " مهمة فشلت" : "كل المهام خلصت"));
      pushHistory({
        at: state.endedAt,
        command: clamp(text, 120),
        title: plan.title,
        tasks: plan.tasks.length,
        done: plan.tasks.length - failed,
        status: state.status,
        calls: state.calls
      });
    } catch (error) {
      state.status = "error";
      state.error = (error && error.message) || String(error);
      log("error", state.error);
    }

    running = false;
    save();
    emit();
    return state;
  }

  function cancel() {
    if (!running) return false;
    cancelled = true;
    log("cancel", "المستخدم وقّف التشغيل");
    return true;
  }

  function reset() {
    state = freshState("");
    state.status = "idle";
    try { root.localStorage.removeItem(KEY); } catch (e) { /* ignore */ }
    emit();
    return state;
  }

  function shouldOrchestrate(text) {
    var s = String(text || "").trim();
    if (s.length > 160) return true;
    if (/(خطة|خطّط|خطط|قسّم|قسم|مهام|وكلاء|مراحل|كام حاجة|أكتر من حاجة)/.test(s)) return true;
    var verbs = (s.match(/(اعمل|ابني|اكتب|حلّل|ابحث|جهّز|راجع|لخّص|صمّم|اختبر)/g) || []).length;
    return verbs >= 2;
  }

  state = loadLast();
  if (state && (state.status === "planning" || state.status === "running")) state.status = "stopped";

  var Orchestrator = {
    version: VERSION,
    limits: LIMITS,
    run: run,
    cancel: cancel,
    reset: reset,
    state: function () { return state; },
    history: history,
    shouldOrchestrate: shouldOrchestrate,
    onChange: null,
    on: function (fn) { if (typeof fn === "function") listeners.push(fn); },
    _internals: {
      callModel: callModel,
      makePlan: makePlan,
      normalizePlan: normalizePlan,
      jsonFrom: jsonFrom,
      runTask: runTask,
      runAllTasks: runAllTasks,
      reviewTask: reviewTask,
      toolCalc: toolCalc,
      toolSearch: toolSearch,
      toolRead: toolRead,
      deliver: deliver,
      localDeliver: localDeliver,
      setState: function (next) { state = next; emit(); return state; }
    }
  };

  root.Orchestrator = Orchestrator;
})(typeof window !== "undefined" ? window : globalThis);
