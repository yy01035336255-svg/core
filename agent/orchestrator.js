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

  var VERSION = "1.1.0";
  var KEY = "agent.orch.v1";          // آخر تشغيل (عشان الريفريش ما يضيّعش الشغل)
  var HISTORY_KEY = "agent.orch.history.v1";

  var LIMITS = {
    maxTasks: 6,          // سقف المهام في الخطة الواحدة
    maxAttempts: 2,       // محاولة + إعادة واحدة بس بتعليقات المراجعة (مفيش وكيل بديل)
    maxAgents: 1,         // مفيش وكيل بديل: المحاولة الواحدة كفاية
    concurrency: 3,       // وكلاء شغالين في نفس الوقت
    agentTimeoutMs: 120000,
    reviewTimeoutMs: 60000,
    maxModelCalls: 8,      // سقف نداءات الموديل للمهمة الواحدة
    maxRunModelCalls: 24,  // سقف نداءات الموديل للدورة كلها — المفتاح المجاني مش بتاع الأوركستراتور لوحده
    maxSteps: 3,          // خطوات الوكيل الواحد (أداة + ناتج + احتياطي)
    maxOutputChars: 20000,
    maxSourceRetries: 1   // إعادة واحدة للتسليم لو فيه رقم بلا مصدر
  };

  var state = null;
  var running = false;
  var cancelled = false;
  var listeners = [];
  var runCommandTokens = [];   // أرقام المستخدم نفسه — مش ادعاءات من الوكيل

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

  /* مزوّدو الاحتياط بالترتيب — لو الأساسي وقع بمشكلة حصة/مفتاح */
  var FALLBACK_PROVIDERS = ["groq"];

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

  var CAP_MESSAGE = "وصلنا سقف المحاولات في الدورة دي — اقسم الأمر لجزئين أو جرّبه من صفحة المتصفح";

  var AUTH_RE = /sign_in_required|محتاج تسجيل دخول|\b401\b|Unauthorized/i;
  var QUOTA_RE = /الحد المسموح|خلص|quota|rate.?limit|\b429\b|exceeded|رصيد/i;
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
    if (state && (state.taskCalls || 0) >= LIMITS.maxModelCalls) {
      return { ok: false, text: "", reason: CAP_MESSAGE, capped: "task" };
    }
    if (state && state.calls >= LIMITS.maxRunModelCalls) {
      return { ok: false, text: "", reason: CAP_MESSAGE, capped: "run" };
    }
    if (state) {
      state.calls += 1;
      state.taskCalls = (state.taskCalls || 0) + 1;
      emit();
    }

    var provider = opts.provider || providerId();
    /* لو المزوّد وقع (حصة خلصت أو مفتاح مرفوض) بنكمّل بمزوّد احتياطي بدل ما
       الدورة تقف. Groq مضبوط على السيرفر في الـworker، فبيشتغل من غير مفتاح
       في الجهاز. المزوّد الأساسي بيفضل الأول دايمًا. */
    var chain = [provider];
    FALLBACK_PROVIDERS.forEach(function (id) {
      if (id && id !== provider && chain.indexOf(id) === -1) chain.push(id);
    });
    var attempts = 0;
    var last = { ok: false, text: "", reason: "مفيش رد" };
    for (var idx = 0; idx < chain.length; idx += 1) {
      var useProvider = chain[idx];
      var inner = 0;
      var switchProvider = false;
      while (inner < 2 && attempts < 4) {
        inner += 1;
        attempts += 1;
        var res = null;
        try { res = await A.askModel(useProvider, prompt, system || ""); }
        catch (error) { res = { ok: false, reason: (error && error.message) || "خطأ غير معروف" }; }
        if (res && res.ok && String(res.text || "").trim()) {
          return {
            ok: true,
            text: String(res.text).trim(),
            provider: res.provider || useProvider,
            attempts: attempts,
            fallback: idx > 0
          };
        }
        var why = String((res && (res.reason || res.text)) || "");
        last = {
          ok: false,
          text: "",
          reason: friendlyReason(why || "رد فاضي"),
          provider: useProvider,
          auth: AUTH_RE.test(why),
          quota: QUOTA_RE.test(why)
        };
        /* حصة خلصت أو مفتاح مرفوض: مفيش فايدة نعيد على نفس المزوّد — نجرب اللي بعده */
        if (last.quota || last.auth) { switchProvider = true; break; }
        if (/مدفوع|مفيش مزوّد|مالوش مفتاح/i.test(String(last.reason))) { switchProvider = true; break; }
        if (inner < 2) await sleep(900);
      }
      if (!switchProvider) break;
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
    "٧) tools: اختار من [model, platform, files, read, calc, browser] — platform لجرد المنصة الحقيقي (أدوات، نسخ، صحة، مراحل، تقدم)، files للبناء، read لقراءة صفحة على الويب، calc للحساب، browser لتشغيل متصفح حقيقي يفتح موقع ويدوس ويكتب ويقرا (مدخله أمر عربي بصيغة «افتح …، دوس على …، اقرا»).",
    "٨) أي أمر عن المنصة نفسها (حالتها، أدواتها، صفحاتها، أرقامها، تقرير عنها) يتقسّم ٣-٤ مهام فحص: مهمة للأدوات، مهمة للنسخ والصحة، مهمة للمراحل والتقدم، ومهمة أخيرة للتجميع بتحتاج اللي قبلها. ممنوع مهمة واحدة تشيل الجرد كله.",
    "٩) أي مهمة فيها رقم أو إحصاء عن المنصة: أداة platform هي الطريقة الوحيدة. ممنوع تعتمد على بحث ويب في حاجة عن المنصة نفسها.",
    "١٠) في brief كل مهمة فحص اكتب إن الوكيل ينفّذ أداة platform وياخد الأرقام من نتيجتها بس.",
    "١١) ممنوع تكتب في معايير القبول شرط زي «بدون روابط خام» أو «بدون مصادر» أو «بدون مسارات» — ذكر المصدر جنب كل رقم مطلوب ومش عيب.",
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
        .filter(function (t, i, arr) { return ["model", "platform", "files", "read", "calc", "browser"].indexOf(t) !== -1 && arr.indexOf(t) === i; });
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

  /* ============================================================
     ١-ب) تقسيم أوامر الفحص — أمر عن المنصة يتقسّم مهام
     ============================================================ */

  var PLATFORM_WORDS = /(المنصة|اللوحة|التطبيق|الموقع ده|موقعي)/;
  var INSPECT_WORDS = /(جرد|حالة|إحصائ|احصائ|كام أداة|عدد الأدوات|تقرير|صفحات|مراحل|نسخة|صحة|فحص)/;

  function needsInspectionSplit(command) {
    var s = String(command || "");
    return PLATFORM_WORDS.test(s) && INSPECT_WORDS.test(s);
  }

  function platformTaskCount(plan) {
    if (!plan || !plan.tasks) return 0;
    return plan.tasks.filter(function (t) { return (t.tools || []).indexOf("platform") !== -1; }).length;
  }

  function inspectionPlan(command, previous) {
    return {
      title: "جرد المنصة",
      goal: clamp(command, 300),
      kind: "research",
      final: "تقرير مختصر: كل رقم ومصدره",
      source: "inspection",
      note: previous ? "الخطة اتقسّمت مهام فحص" : "",
      tasks: [
        {
          id: "t1",
          title: "جرد الأدوات",
          brief: "نفّذ أداة platform بالمدخل tools. اكتب الأرقام اللي رجّعت بالظبط: عدد أدوات الهَب، وتوزيعها على الأقسام، وعدد أدوات سجل المنظومة. ممنوع أي رقم من بره نتيجة الأداة.",
          accept: ["كل رقم جايب من نتيجة أداة platform", "مفيش رقم واحد من غير مصدر"],
          needs: [],
          tools: ["platform"]
        },
        {
          id: "t2",
          title: "جرد النسخ والصحة",
          brief: "نفّذ أداة platform بالمدخل health. اكتب نسخة المنصة، وحالة فحص الصحة وآخر فحص، والنسخة اللي كانت على الموقع، وهل السيرفر شغال. ممنوع أي رقم من بره نتيجة الأداة.",
          accept: ["كل رقم جايب من نتيجة أداة platform", "ذكرت حالة فحص الصحة بالحرف زي ما الأداة رجّعتها"],
          needs: [],
          tools: ["platform"]
        },
        {
          id: "t3",
          title: "جرد المراحل والتقدم",
          brief: "نفّذ أداة platform بالمدخل stages ثم بالمدخل progress. اكتب عدد المراحل وحالتها بالأرقام، وعدد بنود خطة العشرين حاجة وحالتها. ممنوع أي رقم من بره نتيجة الأداة.",
          accept: ["كل رقم جايب من نتيجة أداة platform", "حالة كل مرحلة مكتوبة زي الأداة"],
          needs: [],
          tools: ["platform"]
        },
        {
          id: "t4",
          title: "تجميع التقرير",
          brief: "اكتب تقرير قصير بالعربي من نواتج المهام t1 وt2 وt3. كل رقم لازم يبقى متبوع بمصدره بين قروض باسم مقروء (سجل أدوات الهَب / ملف النسخة / ملف المراحل / ملف الصحة / أداة الجرد). ممنوع أي رقم مش موجود في نواتجهم، وممنوع تدوّر أي رقم أو تقدّره، وممنوع تكتب مسار ملف خام.",
          accept: ["كل رقم في التقرير متبوع بمصدره", "مفيش أرقام من بره نواتج المهام", "ذكرت صريح أي محور مامقاسش"],
          needs: ["t1", "t2", "t3"],
          tools: ["model"]
        }
      ]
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
    /* نداء واحد بس للتخطيط — إعادة التخطيط كانت بتاكل نداء زيادة من غير فايدة */
    var first = await ask(prompt, system, {});
    var parsed = first.ok ? jsonFrom(first.text) : null;
    var plan = normalizePlan(parsed, command);
    if (plan) { plan.raw = first.text; return plan; }
    return fallbackPlan(command, first.ok ? "رد الموديل مش خطة صالحة" : (first.capped ? CAP_MESSAGE : ("الموديل مش رادّ: " + first.reason)));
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

  /* ============================================================
     ٢-ب) توثيق الأرقام — كل رقم لازم مصدره
     ------------------------------------------------------------
     الأدلة بتتجمّع من نداءات الأدوات الفعلية (نص النتيجة + الأرقام
     اللي رجّعتها). أي رقم في ناتج وكيل أو في التسليم لازم يكون
     موجود في الدليل ده؛ غير كده = رقم مخترع.
     ============================================================ */

  /* أسماء مقروءة للمصادر: المستخدم بيقرا «سجل الأدوات» مش مسار ملف خام */
  var SOURCE_NAMES = {
    "hub/tools.json": "سجل أدوات الهَب",
    "workers/core/tool-registry.json": "سجل المنظومة",
    "version.json": "ملف النسخة",
    "assets/health.json": "ملف الصحة",
    "agent/stages.json": "ملف المراحل",
    "progress.json": "ملف خطة العشرين",
    "assets/changelog.json": "سجل التحديثات",
    "فحص /api/tokens/health": "فحص السيرفر",
    "أداة platform": "أداة الجرد",
    "شجرة المستودع (GitHub)": "شجرة المستودع",
    "فحص الصفحات على الموقع": "فحص الصفحات",
    "سجل التشغيل": "سجل التشغيل"
  };
  var READABLE_RE = new RegExp(Object.keys(SOURCE_NAMES).map(function (k) { return SOURCE_NAMES[k]; }).join("|"));
  function sourceName(src) {
    var key = String(src || "").trim();
    if (SOURCE_NAMES[key]) return SOURCE_NAMES[key];
    if (key === "platform") return "أداة الجرد";
    return key.replace(/^\.\.\//, "").replace(/\.json$/i, "").replace(/^\//, "");
  }

  /* نص التسليم مابيعرضش مسارات ملفات — بتتبدل بأسمائها المقروءة */
  function readableText(value) {
    var out = String(value == null ? "" : value);
    Object.keys(SOURCE_NAMES).forEach(function (key) {
      if (key.indexOf("/") === -1 && key.indexOf(".json") === -1) return;
      var name = SOURCE_NAMES[key];
      out = out.split(key).join(name);
    });
    return out;
  }

  function normalizeDigits(value) {
    return String(value == null ? "" : value)
      .replace(/[٠-٩]/g, function (d) { return String("٠١٢٣٤٥٦٧٨٩".indexOf(d)); })
      .replace(/[۰-۹]/g, function (d) { return String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)); })
      .replace(/[٬\u066c]/g, "");
  }

  /* أرقام نص: بنشيل ترقيم القوايم (١) ٢.) وأرقام جوّه الكلمات (t1) لأنها مش ادعاء */
  function scanNumbers(value) {
    var s = normalizeDigits(value);
    var out = [];
    /* تواريخ ISO بتتشال من الفحص: 2026-12-30T17:25:28Z مش رقم ادعاء */
    var dateRanges = [];
    var dre = /\d{4}-\d{2}-\d{2}(?:T[\d:.]+Z?)?/g;
    var dm;
    while ((dm = dre.exec(s))) dateRanges.push([dm.index, dm.index + dm[0].length]);
    function insideDate(idx) {
      for (var i = 0; i < dateRanges.length; i += 1) {
        if (idx >= dateRanges[i][0] && idx < dateRanges[i][1]) return true;
      }
      return false;
    }
    var re = /\d[\d,]*(?:\.[\d]+)*/g;
    var m;
    while ((m = re.exec(s))) {
      var raw = String(m[0]).replace(/,/g, "");
      if (!raw) continue;
      var before = m.index === 0 ? "" : s.charAt(m.index - 1);
      var next1 = s.charAt(m.index + m[0].length);
      var next2 = s.slice(m.index + m[0].length + 1, m.index + m[0].length + 2);
      /* ترقيم القوايم: "٢)" في أي مكان، أو "٢." في أول السطر بس.
         "2." في آخر جملة مش ترقيم — ده رقم حقيقي. */
      var listMarker = /^\d{1,2}$/.test(raw) && (next1 === ")" || (next1 === "." && (before === "" || before === "\n")));
      /* تاريخ أو وقت أو رمز حالة جوه قوس: مش رقم ادعاء — منسيبوش يتزق جنبه مصدر */
      var prevCh = s.charAt(m.index - 1);
      var inParen = prevCh === "(" || prevCh === "（";
      var tail2 = s.slice(m.index, m.index + m[0].length + 1);
      var inWord = /[A-Za-z_#]/.test(before);
      var dateLike = insideDate(m.index) || /^\d{1,2}:\d{2}/.test(s.slice(m.index));
      out.push({ raw: raw, index: m.index, length: m[0].length, listMarker: listMarker, inWord: inWord, inParen: inParen, dateLike: dateLike });
    }
    return { text: s, hits: out };
  }

  function numberTokens(value) {
    return scanNumbers(value).hits.filter(function (h) { return !h.listMarker && !h.inWord && !h.inParen && !h.dateLike; })
      .map(function (h) { return h.raw; });
  }

  /* خريطة: رقم → مصادر (من الأدلة) */
  function evidenceTokens(evidence) {
    var map = Object.create(null);
    function add(token, label, first) {
      if (!token) return;
      if (!map[token]) map[token] = [];
      if (map[token].indexOf(label) !== -1) return;
      /* مصدر الملف بيتقدّم على اسم الأداة: «hub/tools.json» أدق من «أداة platform» */
      if (first) map[token].unshift(label);
      else map[token].push(label);
    }
    (evidence || []).forEach(function (row) {
      if (!row) return;
      var label = row.label || (row.tool ? ("أداة " + row.tool) : "دليل");
      numberTokens(row.text || "").forEach(function (t) { add(t, label); });
      (row.facts || []).forEach(function (f) {
        if (!f) return;
        var src = f.source || label;
        numberTokens(String(f.value == null ? "" : f.value)).forEach(function (t) { add(t, src, true); });
        numberTokens(f.name || "").forEach(function (t) { add(t, src, true); });
      });
    });
    return map;
  }

  function auditNumbers(text, evidence, ignoreTokens) {
    var map = evidenceTokens(evidence);
    var ignore = Object.create(null);
    (ignoreTokens || []).forEach(function (t) { ignore[t] = true; });
    var tokens = numberTokens(text).filter(function (t) { return !ignore[t]; });
    /* الأرقام اللي جوه قوس أو جزء من تاريخ مش ادعاءات */
    var scan = scanNumbers(text);
    var sourced = [];
    var unsourced = [];
    var seen = Object.create(null);
    tokens.forEach(function (t) {
      if (seen[t]) return;
      seen[t] = true;
      if (map[t]) sourced.push({ n: t, source: map[t][0], sources: map[t] });
      else unsourced.push(t);
    });
    return { total: tokens.length, sourced: sourced, unsourced: unsourced };
  }

  /* بيلزق مصدر جنب كل رقم مالوش مصدر مكتوب، ويرجّع النص بالأرقام الغربية */
  function citeNumbers(text, evidence, ignoreTokens) {
    var map = evidenceTokens(evidence);
    var ignore = Object.create(null);
    (ignoreTokens || []).forEach(function (t) { ignore[t] = true; });
    var scan = scanNumbers(text);
    var s = scan.text;
    var out = "";
    var last = 0;
    scan.hits.forEach(function (hit) {
      out += s.slice(last, hit.index) + s.slice(hit.index, hit.index + hit.length);
      last = hit.index + hit.length;
      if (hit.listMarker || hit.inWord || hit.inParen || hit.dateLike || ignore[hit.raw] || !map[hit.raw]) return;
      /* المصدر لازم يبقى قريب من الرقم: قوس فاتح في أول ١٢ حرف وبعديه اسم مصدر */
      var near = s.slice(last, last + 12);
      var open = near.indexOf("(");
      if (open === -1) open = near.indexOf("（");
      var cited = false;
      if (open !== -1) {
        var rest = s.slice(last + open + 1);
        var close = rest.search(/[)）]/);
        var inside = close === -1 ? rest.slice(0, 40) : rest.slice(0, close);
        cited = READABLE_RE.test(inside) || /المصدر|مصدر|\.json|\.mjs|https?:\/\/|platform|سجل التشغيل/.test(inside);
      }
      if (!cited) out += " (المصدر: " + sourceName(map[hit.raw][0]) + ")";
    });
    return out + s.slice(last);
  }

  /* ============================================================
     ٢-ج) أداة جرد المنصة — أرقام حقيقية من ملفات المنصة نفسها
     ------------------------------------------------------------
     الوكيل ممنوع يبحث في الويب عن حاجة عن المنصة نفسها. الأداة دي
     بتقرا ملفات المنصة (النسخة، الصحة، الأدوات، المراحل، التقدم،
     السجل) + صحة السيرفر، وترجّع الأرقام ومعاها مصدر كل رقم.
     ============================================================ */

  var INVENTORY = [
    { path: "../version.json", label: "version.json", scope: "version" },
    { path: "../assets/health.json", label: "assets/health.json", scope: "health" },
    { path: "../hub/tools.json", label: "hub/tools.json", scope: "tools" },
    { path: "../workers/core/tool-registry.json", label: "workers/core/tool-registry.json", scope: "tools" },
    { path: "../agent/stages.json", label: "agent/stages.json", scope: "stages" },
    { path: "../progress.json", label: "progress.json", scope: "progress" },
    { path: "../assets/changelog.json", label: "assets/changelog.json", scope: "changelog" }
  ];
  var WORKER_HEALTH = "https://core.yy01035336255.workers.dev/api/tokens/health";
  /* عدد الصفحات مش مكتوب في أي ملف — بنعدّه من شجرة المستودع نفسها */
  var TREE_API = "https://api.github.com/repos/yy01035336255-svg/core/git/trees/main?recursive=1";
  /* الموقع ممكن مابيخدمش ملف معيّن (404) — بنقراه من المستودع نفسه بدل ما نقول «مفيش بيانات» */
  var RAW_BASE = "https://raw.githubusercontent.com/yy01035336255-svg/core/main/";
  var inventoryCache = null;

  function inventoryScope(arg) {
    var s = String(arg || "").toLowerCase();
    if (/صفح|pages/.test(s)) return "pages";
    if (/tools|أدوات|ادوات/.test(s)) return "tools";
    if (/stage|مراحل|خطة العشر/.test(s)) return "stages";
    if (/progress|تقدم|عشرين/.test(s)) return "progress";
    if (/health|صحة|version|نسخة|نسخ|صحة/.test(s)) return "health";
    if (/change|تحديث|جديد/.test(s)) return "changelog";
    return "all";
  }

  /* صفحة في المستودع مش معناها صفحة منشورة: بنفتحها على الموقع ونسجّل اللي بيرجع 200 */
  async function probePages(paths) {
    var out = { total: paths.length, live: 0, dead: [], done: false };
    if (!root.fetch || !paths.length) return out;
    var queue = paths.slice();
    async function worker() {
      while (queue.length) {
        var row = queue.shift();
        var rel = String(row.path || "").replace(/index\.html$/i, "");
        var target = "../" + rel;
        var ok = false;
        try {
          var res = await root.fetch(target, { method: "GET", cache: "no-store", redirect: "follow" });
          ok = !!(res && res.ok);
          if (!ok && res && res.status) out.dead.push({ path: rel, status: res.status });
          else if (!ok) out.dead.push({ path: rel, status: 0 });
        } catch (error) {
          out.dead.push({ path: rel, status: 0 });
          ok = false;
        }
        if (ok) out.live += 1;
      }
    }
    var workers = [];
    for (var i = 0; i < 6; i += 1) workers.push(worker());
    await Promise.all(workers);
    out.done = true;
    return out;
  }

  async function fetchInventory() {
    if (inventoryCache) return inventoryCache;
    var files = [];
    for (var i = 0; i < INVENTORY.length; i += 1) {
      var item = INVENTORY[i];
      var row = { label: item.label, scope: item.scope, ok: false, data: null, error: "" };
      if (!root.fetch) { row.error = "مفيش اتصال"; files.push(row); continue; }
      var urls = [item.path + "?v=" + now(), RAW_BASE + item.path.replace(/^\.\.\//, "") + "?v=" + now()];
      for (var u = 0; u < urls.length && !row.ok; u += 1) {
        try {
          var res = await root.fetch(urls[u], { cache: "no-store" });
          if (!res || !res.ok) { row.error = "HTTP " + ((res && res.status) || "?"); continue; }
          row.data = await res.json();
          row.ok = true;
          if (u > 0) row.via = "raw.githubusercontent.com";
        } catch (error) { row.error = (error && error.message) || "فشل القراءة"; }
      }
      files.push(row);
    }
    var worker = { ok: false, data: null, error: "" };
    if (!root.fetch) worker.error = "مفيش اتصال";
    else {
      try {
        var hres = await root.fetch(WORKER_HEALTH, { cache: "no-store" });
        worker.ok = !!(hres && hres.ok);
        if (worker.ok) worker.data = await hres.json();
        else worker.error = "HTTP " + ((hres && hres.status) || "?");
      } catch (error) { worker.error = (error && error.message) || "فشل"; }
    }
    var tree = { ok: false, pages: 0, error: "" };
    if (root.fetch) {
      try {
        var tres = await root.fetch(TREE_API, { cache: "no-store" });
        if (tres && tres.ok) {
          var tdata = await tres.json();
          var paths = ((tdata && tdata.tree) || []).filter(function (row) { return row && row.type === "blob"; });
          var pageRows = paths.filter(function (row) { return /(^|\/)index\.html$/i.test(String(row.path || "")); });
          tree.pages = pageRows.length;
          tree.pageRows = pageRows;
          tree.probe = await probePages(pageRows);
          tree.ok = tree.pages > 0;
          if (!tree.ok) tree.error = "الشجرة رجعت من غير صفحات";
        } else tree.error = "HTTP " + ((tres && tres.status) || "?");
      } catch (error) { tree.error = (error && error.message) || "فشل"; }
    } else tree.error = "مفيش اتصال";
    inventoryCache = { files: files, worker: worker, tree: tree, at: new Date().toISOString() };
    return inventoryCache;
  }

  function groupCounts(list, key) {
    var out = [];
    var seen = Object.create(null);
    (list || []).forEach(function (row) {
      var g = String((row && row[key]) || "غير مصنّف");
      if (!seen[g]) { seen[g] = 0; out.push(g); }
      seen[g] += 1;
    });
    return out.map(function (g) { return g + " " + seen[g]; }).join(" · ");
  }

  function statusCounts(list) {
    var counts = Object.create(null);
    (list || []).forEach(function (row) {
      var s = String((row && row.status) || "غير معروف");
      counts[s] = (counts[s] || 0) + 1;
    });
    var names = { done: "خلص", doing: "شغال", todo: "متظر", blocked: "واقف" };
    return Object.keys(counts).map(function (s) { return (names[s] || s) + " " + counts[s]; }).join(" · ");
  }

  /* عمر الفحص: «من ٥ أيام» أوضح من تاريخ خام القارئ المستعجل بياخده على إنه حالي */
  function ageLabel(iso) {
    var then = Date.parse(String(iso || ""));
    if (!then || isNaN(then)) return "";
    var days = Math.floor((Date.now() - then) / 86400000);
    if (days <= 0) {
      var hours = Math.floor((Date.now() - then) / 3600000);
      return hours <= 0 ? " · من دقايق" : (" · من " + hours + " ساعة");
    }
    if (days === 1) return " · من يوم";
    if (days === 2) return " · من يومين";
    if (days <= 10) return " · من " + days + " أيام";
    return " · من " + days + " يوم";
  }

  function inventoryReport(inv, scope) {
    var facts = [];
    var lines = [];
    var errors = [];
    function fact(name, value, source, note) {
      facts.push({ name: name, value: String(value), source: source, note: note || "" });
      lines.push("- " + name + ": " + value + " («" + source + "»" + (note ? " · " + note : "") + ")");
    }
    function want(s) { return scope === "all" || scope === s; }
    var byLabel = Object.create(null);
    (inv.files || []).forEach(function (row) { byLabel[row.label] = row; });
    (inv.files || []).forEach(function (row) {
      if (!row.ok && row.error) errors.push(row.label + " (" + row.error + ")");
    });

    var version = byLabel["version.json"];
    /* رقم النسخة بيتعرض في كل جرد — طلب تقرير من غير نسخة ناقص */
    if (version && version.ok && version.data) {
      fact("نسخة المنصة", String(version.data.version || "غير معروف"), "version.json", version.data.at ? "تاريخها " + version.data.at : "");
    }

    var health = byLabel["assets/health.json"];
    if (health && health.ok && health.data && (want("health") || want("version"))) {
      var h = health.data;
      fact("حالة فحص صحة الموقع", String(h.status || "غير معروف"), "assets/health.json", h.checked_at ? ("آخر فحص " + h.checked_at + ageLabel(h.checked_at)) : "");
      if (h.live_version) fact("النسخة اللي كانت على الموقع وقت الفحص", String(h.live_version), "assets/health.json", "");
      if (h.main_version) fact("نسخة main وقت الفحص", String(h.main_version), "assets/health.json", "");
      if (h.site_code) fact("كود رد الموقع وقت الفحص", String(h.site_code), "assets/health.json", "");
    }

    var hub = byLabel["hub/tools.json"];
    if (hub && hub.ok && hub.data && want("tools")) {
      var hubTools = Array.isArray(hub.data.tools) ? hub.data.tools : [];
      fact("عدد أدوات الهَب", hubTools.length + " أداة", "hub/tools.json", hub.data.updated ? "تحديث " + hub.data.updated : "");
      if (hubTools.length) fact("توزيع أدوات الهَب على الأقسام", groupCounts(hubTools, "g"), "hub/tools.json", "");
    }

    var registry = byLabel["workers/core/tool-registry.json"];
    if (registry && registry.ok && registry.data && want("tools")) {
      var regTools = Array.isArray(registry.data.tools) ? registry.data.tools : [];
      fact("عدد أدوات سجل المنظومة", regTools.length + " أداة", "workers/core/tool-registry.json", registry.data.generated ? "اتولّد " + registry.data.generated : "");
    }

    var stages = byLabel["agent/stages.json"];
    if (stages && stages.ok && stages.data && want("stages")) {
      var stageList = Array.isArray(stages.data.stages) ? stages.data.stages : [];
      fact("عدد المراحل", stageList.length + " مرحلة", "agent/stages.json", stages.data.updated ? "تحديث " + stages.data.updated : "");
      if (stageList.length) fact("حالة المراحل", statusCounts(stageList), "agent/stages.json", "");
    }

    var progress = byLabel["progress.json"];
    if (progress && progress.ok && progress.data && want("progress")) {
      var items = Array.isArray(progress.data.items) ? progress.data.items : [];
      fact("عدد بنود خطة العشرين حاجة", items.length + " بند", "progress.json", progress.data.updated ? "تحديث " + progress.data.updated : "");
      if (items.length) fact("حالة بنود العشرين حاجة", statusCounts(items), "progress.json", "");
    }

    var changelog = byLabel["assets/changelog.json"];
    if (changelog && changelog.ok && changelog.data && want("changelog")) {
      var entries = Array.isArray(changelog.data.entries) ? changelog.data.entries : [];
      if (entries.length) {
        var last = entries[0] || {};
        fact("آخر تحديث مسجّل", String(last.version || "") + " — " + String(last.title || ""), "assets/changelog.json", last.date ? "تاريخه " + last.date : "");
        fact("عدد التحديثات المسجّلة", entries.length + " تحديث", "assets/changelog.json", "");
      }
    }

    if (want("tools") || want("all") || want("pages")) {
      var tree = inv.tree || {};
      if (tree.ok && tree.probe && tree.probe.done) {
        fact("صفحات في المستودع", tree.pages + " صفحة", "شجرة المستودع (GitHub)", "كل index.html في المستودع");
        fact("صفحات منشورة فعلًا", tree.probe.live + " صفحة", "فحص الصفحات على الموقع", "اللي بترجع 200 دلوقتي");
        if (tree.probe.dead.length) {
          fact("صفحات في المستودع ومش منشورة", tree.probe.dead.length + " صفحة", "فحص الصفحات على الموقع",
            tree.probe.dead.slice(0, 12).map(function (d) { return d.path + " (" + d.status + ")"; }).join(" · "));
        }
      } else if (tree.ok) {
        fact("صفحات في المستودع", tree.pages + " صفحة", "شجرة المستودع (GitHub)", "كل index.html — الفحص على الموقع ماحصلش");
      } else errors.push("عدّ الصفحات (" + (tree.error || "فشل") + ")");
    }

    if (want("health") || want("all")) {
      var w = inv.worker || {};
      if (w.ok && w.data) {
        fact("السيرفر (worker/core)", "شغال", "فحص /api/tokens/health", "vault_ready " + String(w.data.vault_ready) + " · platform_gemini " + String(w.data.platform_gemini));
      } else {
        errors.push("فحص السيرفر (" + (w.error || "مش رادّ") + ")");
      }
    }
    return { facts: facts, lines: lines, errors: errors };
  }

  async function toolInventory(arg) {
    var scope = inventoryScope(arg);
    var inv = await fetchInventory();
    var rep = inventoryReport(inv, scope);
    if (!rep.facts.length) {
      return {
        ok: false,
        text: "الجرد ماقدرش يقرا ملفات المنصة: " + (rep.errors.join(" · ") || "مفيش بيانات"),
        facts: []
      };
    }
    var text = "جرد المنصة (مقروء دلوقتي من ملفات المنصة نفسها، وقت القراءة " + inv.at + "):\n" + rep.lines.join("\n");
    if (rep.errors.length) text += "\n\nملفات/فحوص مامقدرتش أقراها: " + rep.errors.join(" · ");
    return { ok: true, text: text, facts: rep.facts, source: "platform" };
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

  /* ---------- أداة المتصفح: تنفيذ حقيقي على Chromium ----------
     بتحوّل الطلب العربي لخطوات بمحلّل /agent/browser/plan.js، وتبعتهم
     للـworker (بجلسة المنصة) اللي بيشغّل المتصفح على GitHub Actions.
     بترجّع سجل الخطوات زي ما هي — مفيش أي توكن هنا. */
  var BROWSER_WORKER = "https://core.yy01035336255.workers.dev";
  var BROWSER_MAX_WAIT_MS = 150000;

  function browserToken() {
    try {
      if (root.CoreAuth && typeof root.CoreAuth.session === "function") {
        var s = root.CoreAuth.session();
        if (s && s.token) return String(s.token);
      }
    } catch (error) { /* تجاهل */ }
    try {
      var raw = JSON.parse(root.localStorage.getItem("core.auth.session") || "null");
      return raw && raw.token ? String(raw.token) : "";
    } catch (error) { return ""; }
  }

  function browserSleep(ms) {
    return new Promise(function (resolve) { setTimeout(resolve, ms); });
  }

  async function toolBrowser(request) {
    var text = String(request || "").trim();
    if (!text) return { ok: false, text: "أداة المتصفح محتاجة أمر" };
    var P = root.CoreBrowserPlan;
    if (!P) return { ok: false, text: "محلّل أوامر المتصفح مش متحمّل في الصفحة (browser/plan.js)" };
    var plan = P.plan(text);
    if (!plan.steps.length) {
      /* الوكيل بيسأل بسؤال حر («سعر الدولار النهاردة») مش أمر بأفعال:
         بنعمله بحث حقيقي على Bing ونقرا النتيجة، بدل ما نرفض. */
      var query = text.replace(/^\s*(ابحث|دور|هات|اعرف|عايز\s+أعرف|قولي)\s*(عن|على|لي)?\s*/i, "").trim() || text;
      plan = {
        steps: [
          { type: "goto", url: "https://www.bing.com/search?q=" + encodeURIComponent(query) },
          { type: "read" }
        ],
        unknown: []
      };
    }

    var token = browserToken();
    if (!token) return { ok: false, text: "محتاج تسجيل دخول المنصة عشان أشغّل المتصفح" };

    var start;
    try {
      start = await root.fetch(BROWSER_WORKER + "/browser/run", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": "Bearer " + token },
        body: JSON.stringify({ steps: plan.steps, command: text.slice(0, 500), title: "أمر من الأوركستراتور", confirm: false })
      });
    } catch (error) {
      return { ok: false, text: "نداء المنفّذ فشل: " + ((error && error.message) || error) };
    }

    var started = await start.json().catch(function () { return {}; });
    if (start.status === 409) {
      return { ok: false, text: "الموقع حساس (" + (started.host || "موقع محمي") + ") ومحتاج تأكيد المستر — افتح صفحة المتصفح وأكّد هناك." };
    }
    if (!start.ok || !started.id) {
      return { ok: false, text: "المنفّذ رفض المهمة: " + (started.message || started.error || ("HTTP " + start.status)) };
    }

    var began = Date.now();
    var out = null;
    while (Date.now() - began < BROWSER_MAX_WAIT_MS) {
      await browserSleep(3000);
      var res = await root.fetch(BROWSER_WORKER + "/browser/run?id=" + encodeURIComponent(started.id), {
        headers: { "Authorization": "Bearer " + token },
        cache: "no-store"
      }).catch(function () { return null; });
      if (!res || !res.ok) continue;
      out = await res.json().catch(function () { return null; });
      if (!out) continue;
      if (out.done) break;
    }

    if (!out) return { ok: false, text: "التشغيل بدأ (" + started.id + ") بس مقدرتش أقرا حالته" };
    var lines = (out.steps || []).map(function (row) {
      return (row.i + 1) + ") " + (row.label || row.type) + " → " + (row.blocked ? "محتاج تأكيد" : (row.ok ? "تم" : "فشل")) + (row.note ? " — " + String(row.note).slice(0, 120) : "");
    });
    var body = lines.join("\n");
    var reads = (out.steps || []).filter(function (row) { return row.text; }).map(function (row) { return String(row.text).slice(0, 1200); });
    var summary = (out.done ? "" : "لسه شغال (المتابعة في صفحة المتصفح) — ") + (body || "مفيش خطوات");
    return {
      ok: (out.steps || []).length > 0,
      text: summary + (reads.length ? "\n\nنص الصفحة:\n" + reads.join("\n---\n") : "") + (out.url ? "\n\nآخر صفحة: " + out.url : ""),
      runId: started.id
    };
  }

  function toolbelt(task) {
    var tools = task.tools || ["model"];
    var belt = {};
    if (tools.indexOf("read") !== -1) { belt.search = toolSearch; belt.read = toolRead; }
    if (tools.indexOf("calc") !== -1) { belt.calc = toolCalc; }
    if (tools.indexOf("files") !== -1) { belt.files = toolFiles; }
    if (tools.indexOf("platform") !== -1) { belt.platform = toolInventory; }
    if (tools.indexOf("browser") !== -1) { belt.browser = toolBrowser; }
    return belt;
  }

  /* ============================================================
     ٣) الوكيل الفرعي — بيشتغل بخطوات، وبيرجّع ناتج
     ============================================================ */

  var AGENT_SYSTEM = [
    "أنت وكيل فرعي في منصة مستر يوسف. بتنفّذ مهمة واحدة بس، وبترجّع ناتج جاهز.",
    "ردّك في كل خطوة JSON صالح بس، بالشكل:",
    '{"action":"tool","tool":"platform|search|read|calc|files","arg":"المدخل"}',
    "أو لما تخلص:",
    '{"action":"done","output":"الناتج الكامل بالعربي، جاهز للتسليم"}',
    "قواعد: استخدم أداة بس لو فعلاً محتاجها. متخترعش معلومة. متسألش المستخدم أي سؤال — قرّر بنفسك.",
    "الناتج لازم يحقق معايير القبول المكتوبة، ويكتب صريح لو حاجة مش متأكد منها.",
    "أي حاجة عن المنصة نفسها (عدد الأدوات، الصفحات، النسخة، حالة المراحل، الأرقام) بتتجاب بأداة platform بس. ممنوع بحث ويب عن المنصة، وممنوع رقم من معرفتك.",
    "كل رقم تكتبه في الناتج لازم يبقى موجود في نتيجة أداة، واكتب جنبه مصدره بين قروض باسم مقروء: (سجل أدوات الهَب) أو (أداة الجرد) أو (ملف المراحل). ممنوع تكتب مسار ملف خام — المسار مكانه في نتيجة الأداة مش في النص."
  ].join("\n");

  function agentSystem(task, belt, rules) {
    var names = Object.keys(belt);
    return AGENT_SYSTEM + "\nالأدوات المتاحة لك: " + (names.length ? names.join(", ") : "مفيش (اشتغل بالمعرفة والتخطيط)") + "." +
      (rules ? "\n\nقواعد اتعلمناها من فشل سابق (التزم بيها):\n" + rules : "");
  }

  function unwrapOutput(value) {
    var text = String(value == null ? "" : value).trim();
    if (!text || text.charAt(0) !== "{") return text;
    var parsed = null;
    try { parsed = JSON.parse(text); } catch (error) { parsed = jsonFrom(text); }
    if (!parsed || typeof parsed !== "object") return text;
    var out = parsed.output || parsed.text || parsed.message || parsed.result;
    if (typeof out === "string" && out.trim()) return out.trim();
    return text;
  }

  async function runAgent(task, ctx, feedback) {
    var belt = toolbelt(task);
    var rules = await learningRules();
    var steps = [];
    var evidence = [];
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

    for (var step = 0; step < LIMITS.maxSteps; step += 1) {
      if (cancelled) return { ok: false, output: "", steps: steps, evidence: evidence, reason: "اتلغى" };
      if (now() - started > LIMITS.agentTimeoutMs) break;
      var ask = await (ctx.ask || callModel)(prompt + (transcript.length ? "\n\nسجل خطواتك:\n" + transcript.join("\n") : ""), agentSystem(task, belt, rules), {});
      if (!ask.ok) {
        if (ask.capped) {
          /* السقف هو السبب: رسالة للمستخدم + سطر واضح في السجل */
          try {
            state.log.push({ kind: "cap", at: now(), text: "سقف النداءات: المهمة «" + task.title + "» استهلكت " + (state.taskCalls || 0) + " نداء من " + LIMITS.maxModelCalls + " (الدورة " + state.calls + "/" + LIMITS.maxRunModelCalls + ") — وقفت عند السقف (" + ask.capped + ")" });
            console.warn("[orchestrator] cap: task=" + task.id + " calls=" + (state.taskCalls || 0) + " run=" + state.calls);
          } catch (error) { /* تجاهل */ }
          return { ok: false, output: CAP_MESSAGE, steps: steps, evidence: evidence, reason: CAP_MESSAGE, capped: true };
        }
        return { ok: false, output: "", steps: steps, evidence: evidence, reason: "الموديل مش رادّ: " + ask.reason };
      }
      var parsed = jsonFrom(ask.text);
      if (!parsed || !parsed.action) {
        if (String(ask.text || "").trim().length > 60) { finalOutput = unwrapOutput(ask.text); break; }
        transcript.push("الرد اللي فات مش JSON. رجّع JSON بالشكل المطلوب.");
        continue;
      }
      if (parsed.action === "done") { finalOutput = unwrapOutput(parsed.output); break; }
      if (parsed.action === "tool") {
        var name = String(parsed.tool || "").toLowerCase();
        var arg = String(parsed.arg || "").trim();
        var fn = belt[name];
        if (!fn) { transcript.push("أداة مش متاحة لك: " + name + " — اشتغل بالمتاح."); continue; }
        if (!arg) { transcript.push("نداء " + name + " من غير مدخل."); continue; }
        var res = await fn(arg);
        steps.push({ tool: name, arg: clamp(arg, 120), ok: !!res.ok, note: clamp(res.text, 200) });
        var label = name === "platform" ? "أداة platform" : (name === "read" ? "قراءة " + clamp(arg, 80) : "أداة " + name);
        evidence.push({ tool: name, arg: clamp(arg, 160), label: label, ok: !!res.ok, text: String(res.text || ""), facts: res.facts || [] });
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
      finalOutput = last.ok ? unwrapOutput(last.text) : "";
    }
    return {
      ok: !!finalOutput,
      output: clamp(finalOutput, LIMITS.maxOutputChars),
      files: files,
      artifact: artifact,
      link: link,
      steps: steps,
      evidence: evidence,
      reason: finalOutput ? "" : "الوكيل مرجّعش ناتج"
    };
  }

  /* ============================================================
     ٤) المراجعة — الأوركستراتور هو اللي يراجع، مش المستخدم
     ============================================================ */

  var REVIEW_SYSTEM = [
    "أنت مراجع صارم في منصة مستر يوسف. مهمتك إنك تقارن كل ادعاء في ناتج الوكيل بأدلة الأدوات الحقيقية، مش تقرا كلامه وتديله درجة.",
    "قواعد صارمة:",
    "١) كل رقم أو حقيقة عن المنصة لازم يكون موجود حرفيًا في «أدلة الأدوات» اللي تحت. مش موجود = ادعاء غير مدعوم = ارفض (ok:false).",
    "٢) ممنوع تدّي 100 لأي ناتج فيه رقم من غير مصدر. الدرجة العالية للرقم المدعوم بدليل بس.",
    "٣) الوكيل اللي كتب أرقام من غير ما ينفّذ أداة = مرفوض.",
    "٤) الناتج العام أو الناقص بالنسبة لمعايير القبول = مرفوض.",
    "٥) اكتب في unsupported كل ادعاء مش مدعوم (اقتبس الرقم/الجملة)، وفي issues المشاكل، وفي fix اللي الوكيل يعمله بالظبط.",
    "٦) ذكر المصدر جنب الرقم مطلوب — وممنوع ترفض ناتج بسبب إنه ذكر مصدره، أو تعتبره «رابط خام».",
    "ردّك JSON صالح بس:",
    '{"ok":true,"score":85,"unsupported":["ادعاء غير مدعوم"],"issues":["مشكلة محددة"],"fix":"اللي الوكيل يعمله بالظبط في المحاولة الجاية"}'
  ].join("\n");

  function evidenceDigest(evidence) {
    var rows = [];
    (evidence || []).slice(0, 8).forEach(function (e) {
      if (!e) return;
      var name = sourceName(e.label || e.tool || "دليل");
      rows.push("• " + name + (e.ok === false ? " (فشلت)" : "") + ":\n" + clamp(e.text || "", 1400));
    });
    return rows.join("\n\n");
  }

  function localReview(task, result) {
    var problems = [];
    var output = String((result && result.output) || "").trim();
    var evidence = (result && result.evidence) || [];
    if (!output) problems.push("الناتج فاضي");
    else if (output.length < 30) problems.push("الناتج قصير جدًا ومش بيغطي المهمة");
    if ((task.tools || []).indexOf("files") !== -1 && (!result || !result.files || !result.files.length)) {
      problems.push("مطلوب ملفات ومفيش أي ملف اتبنى");
    }
    /* مهمة فحص/قراءة: لازم يكون فيه نداء أداة فعلي — الكلام من غير دليل مرفوض */
    var needsTool = (task.tools || []).some(function (t) { return t === "platform" || t === "read"; });
    var toolCalls = (result && result.steps) ? result.steps.length : 0;
    if (needsTool && !toolCalls) {
      problems.push("المهمة محتاجة أداة (جرد/قراءة) ومفيش ولا نداء أداة — الأرقام جاية من غير دليل");
    }
    var audit = auditNumbers(output, evidence, runCommandTokens);
    if (audit.unsourced.length) problems.push("أرقام بلا مصدر: " + audit.unsourced.join(" · "));
    else if (!evidence.length && numberTokens(output).length) problems.push("فيه أرقام ومفيش أي دليل أدوات");
    return { problems: problems, unsourced: audit.unsourced };
  }

  /* مشاكل الناتج نوعين: مشاكل جودة/شكل، ومشاكل مصادر أرقام.
     الفرق مهم: مشكلة جودة = فشل حقيقي. مشكلة مصادر بس = الشغل نفسه عدّى. */
  function splitProblems(problems) {
    var sources = [];
    var quality = [];
    (problems || []).forEach(function (p) {
      if (/^أرقام بلا مصدر/.test(p) || /^فيه أرقام ومفيش/.test(p)) sources.push(p);
      else quality.push(p);
    });
    return { sources: sources, quality: quality };
  }

  async function reviewTask(task, result, askFn, depEvidence) {
    /* مهمة بتجمّع شغل مهام قبلها: أدلتهم جزء من أدلتها، وإلا هترفض أرقام صحيحة */
    var evidence = (result.evidence || []).concat(depEvidence || []);
    var withEvidence = { output: result.output, files: result.files, steps: result.steps, evidence: evidence };
    var local = localReview(task, withEvidence);
    var audit = auditNumbers(result.output, evidence, runCommandTokens);
    var split = splitProblems(local.problems);
    if (split.quality.length) {
      return {
        ok: false,
        score: 20,
        issues: local.problems,
        fix: "اكتب ناتج مبني على نتائج الأدوات، وكل رقم بمصدره: " + (task.accept.join(" / ") || "المهمة"),
        source: "rules",
        unsourced: audit.unsourced,
        warnable: false
      };
    }
    var prompt = "المهمة: " + task.title + "\n" + task.brief +
      "\n\nمعايير القبول:\n" + (task.accept.length ? task.accept.map(function (a, i) { return (i + 1) + ") " + a; }).join("\n") : "١) ناتج مكتمل وواضح") +
      "\n\nأدلة الأدوات (نتايج حقيقية اتقرات في التشغيل ده):\n" + (evidenceDigest(evidence) || "مفيش أي دليل أدوات — الوكيل مانفّذش ولا أداة") +
      "\n\nناتج الوكيل:\n" + clamp(result.output, 6000) +
      ((result.files && result.files.length) ? "\n\nملفات اتبنت: " + result.files.map(function (f) { return f.path; }).join(", ") : "") +
      "\n\nقارن كل ادعاء في الناتج بالأدلة. أي ادعاء/رقم مش موجود في الأدلة = ok:false. رد JSON بس.";
    /* لو المستخدم ظابط موديل مراجعة مختلف، المراجعة بتحصل بيه — مش بنفس موديل الشغل */
    var reviewProvider = "";
    try {
      var chosen = (agent().models() || {}).review || "local";
      if (chosen && chosen !== "local") reviewProvider = chosen;
    } catch (error) { reviewProvider = ""; }
    var ask = await (askFn || callModel)(prompt, REVIEW_SYSTEM, reviewProvider ? { provider: reviewProvider } : {});
    if (!ask.ok) {
      /* المراجعة بالموديل ماحصلتش: فحص الأرقام المحلي هو الحكم */
      if (audit.unsourced.length) {
        return { ok: false, score: 40, issues: ["أرقام بلا مصدر: " + audit.unsourced.join(" · ")], fix: "استخدم نتايج الأدوات واذكر مصدر كل رقم", source: "audit", unsourced: audit.unsourced, warnable: true };
      }
      return { ok: true, score: null, issues: [], fix: "", source: "unverified", note: "المراجعة بالموديل ماحصلتش (" + ask.reason + ")" };
    }
    var verdict = jsonFrom(ask.text);
    if (!verdict || typeof verdict.ok !== "boolean") {
      if (audit.unsourced.length) {
        return { ok: false, score: 40, issues: ["أرقام بلا مصدر: " + audit.unsourced.join(" · ")], fix: "استخدم نتايج الأدوات واذكر مصدر كل رقم", source: "audit", unsourced: audit.unsourced, warnable: true };
      }
      return { ok: true, score: null, issues: [], fix: "", source: "unverified", note: "رد المراجع مش مفهوم" };
    }
    var issues = (Array.isArray(verdict.issues) ? verdict.issues : []).map(function (i) { return String(i).slice(0, 240); });
    var unsupported = (Array.isArray(verdict.unsupported) ? verdict.unsupported : []).map(function (i) { return "ادعاء غير مدعوم: " + String(i).slice(0, 200); });
    issues = unsupported.concat(issues).slice(0, 8);
    var ok = verdict.ok === true;
    var score = typeof verdict.score === "number" ? verdict.score : null;
    /* حكم الكود بيلغي كلام الموديل: رقم بلا مصدر = مرفوض مهما كان التقييم */
    if (audit.unsourced.length) {
      ok = false;
      score = Math.min(score == null ? 40 : score, 40);
      issues.push("أرقام بلا مصدر: " + audit.unsourced.join(" · "));
    }
    return {
      ok: ok,
      score: score,
      issues: issues.slice(0, 8),
      fix: String(verdict.fix || "").slice(0, 500),
      source: "model",
      unsourced: audit.unsourced,
      /* الجودة عدّت والكود بس رافض المصادر؟ يبقى يتسلّم بتحذير بدل ضياع الشغل */
      warnable: audit.unsourced.length > 0 && verdict.ok === true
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
  /* مهمة جرد صافية (أداة platform بس): بننفّذها من غير موديل خالص.
     ناتجها هو نص الأداة نفسه، فكل رقم فيها موثق بحكم التعريف، وتوفير نداءات. */
  async function runToolOnlyTask(task) {
    var res = await toolInventory((task.brief || "") + " " + (task.title || ""));
    var evidence = [{ tool: "platform", label: "أداة platform", ok: !!res.ok, text: String(res.text || ""), facts: res.facts || [] }];
    var steps = [{ tool: "platform", arg: clamp(task.brief || "", 120), ok: !!res.ok, note: clamp(res.text, 200) }];
    if (!res.ok) {
      setStatus(task.id, "failed", { reason: res.text, steps: steps, evidence: evidence, review: { ok: false, score: null, issues: [res.text], source: "tool" } });
      return { ok: false, reason: res.text };
    }
    var review = { ok: true, score: null, issues: [], fix: "", source: "tool", note: "ناتج أداة الجرد نفسه — كل رقم بمصدره" };
    setStatus(task.id, "done", { output: res.text, review: review, steps: steps, evidence: evidence, attempts: 0 });
    return { ok: true, output: res.text, steps: steps, evidence: evidence, files: [], review: review };
  }

  async function runTask(task, ctx) {
    if (state) state.taskCalls = 0;
    var only = (task.tools || []).filter(function (t) { return t !== "model"; });
    if (only.length === 1 && only[0] === "platform") {
      if (cancelled) return { ok: false };
      setStatus(task.id, "running", { attempts: 0, agent: "أداة الجرد" });
      var toolRun = await runToolOnlyTask(task);
      if (toolRun.ok) ctx.results[task.id] = { ok: true, output: toolRun.output, files: [], evidence: toolRun.evidence || [] };
      return toolRun;
    }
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
        var depEvidence = [];
        (task.needs || []).forEach(function (id) {
          var dep = ctx.results[id];
          if (dep && dep.evidence && dep.evidence.length) depEvidence = depEvidence.concat(dep.evidence);
        });
        lastReview = await reviewTask(task, result, ctx.reviewAsk, depEvidence);
        if (lastReview.ok) {
          setStatus(task.id, "done", {
            output: result.output,
            files: (result.files || []).map(function (f) { return { path: f.path, size: String(f.content || "").length }; }),
            artifact: result.artifact || "",
            link: result.link || "",
            review: lastReview,
            steps: result.steps,
            evidence: result.evidence || []
          });
          ctx.results[task.id] = { ok: true, output: result.output, files: result.files || [], artifact: result.artifact || "", link: result.link || "", evidence: result.evidence || [] };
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

    /* استنفدنا المحاولات: لو المشكلة الوحيدة أرقام مش موثقة، بنسلّم الشغل
       بتحذير واضح وبدون درجة — أحسن من درجة كاذبة أو ضياع الشغل كله. */
    var unsourced = (lastReview && lastReview.unsourced) || [];
    if (lastResult && lastResult.ok && unsourced.length && lastReview && lastReview.warnable && !cancelled) {
      var warn = {
        ok: false,
        warned: true,
        score: null,
        issues: (lastReview.issues || []).slice(0, 6),
        fix: "",
        source: "audit",
        unsourced: unsourced
      };
      setStatus(task.id, "warned", {
        output: lastResult.output,
        files: (lastResult.files || []).map(function (f) { return { path: f.path, size: String(f.content || "").length }; }),
        artifact: lastResult.artifact || "",
        link: lastResult.link || "",
        review: warn,
        steps: lastResult.steps,
        evidence: lastResult.evidence || [],
        unsourced: unsourced
      });
      ctx.results[task.id] = { ok: true, warned: true, output: lastResult.output, files: lastResult.files || [], evidence: lastResult.evidence || [] };
      return { ok: true, warned: true, result: lastResult, review: warn, attempts: attempts };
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
            return dep && (dep.status === "done" || dep.status === "failed" || dep.status === "warned");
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
    "(٤) متقولش إن حاجة نجحت وهي فاشلة. (٥) مفيش روابط مخترعة.",
    "(٦) كل رقم تكتبه لازم يكون موجود في «أدلة الأدوات» اللي تحت، ومتبوع بمصدره بين قوسين باسم عربي مقروء: (سجل أدوات الهَب) أو (أداة الجرد) أو (ملف الصحة). ممنوع تكتب مسار ملف خام في نص التسليم.",
    "(٧) رقم مالوش مصدر في الأدلة = ممنوع تكتبه خالص، ولا تقدّره. لو مش موجود، اكتب «مش مقاس» بدل ما تخترع.",
    "(٨) اكتب الأرقام بالأرقام الغربية (0-9)."
  ].join("\n");

  function runMetaEvidence(tasks) {
    var done = tasks.filter(function (t) { return t.status === "done" || t.status === "warned"; }).length;
    var failed = tasks.length - done;
    var text = "تاريخ التشغيل: " + new Date().toISOString().slice(0, 10) +
      " · عدد المهام: " + tasks.length + " · خلصت: " + done + " · فشلت: " + failed +
      " · نداءات الموديل: " + ((state && state.calls) || 0);
    return { tool: "run", label: "سجل التشغيل", text: text, facts: [] };
  }

  function localDeliver(plan, tasks) {
    var done = tasks.filter(function (t) { return t.status === "done" || t.status === "warned"; });
    var failed = tasks.filter(function (t) { return t.status !== "done" && t.status !== "warned"; });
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
    var done = tasks.filter(function (t) { return t.status === "done" || t.status === "warned"; });
    if (!done.length) {
      return {
        ok: false,
        text: "مقدرتش أنفّذ الأمر. " + (tasks.map(function (t) {
          return t.title + ": " + ((t.review && t.review.issues && t.review.issues[0]) || t.reason || "فشل");
        }).join(" · ") || "كل الوكلاء وقعوا"),
        source: "rules",
        unsourced: []
      };
    }
    /* كل الأدلة اللي جمعها الوكلاء + سجل التشغيل (عشان أعداد المهام والتاريخ يبقوا موثقين) */
    var evidence = [];
    tasks.forEach(function (t) {
      (t.evidence || []).forEach(function (e) { evidence.push(e); });
    });
    evidence.push(runMetaEvidence(tasks));

    var body = tasks.map(function (t) {
      var state = t.status === "done" ? "خلصت" : (t.status === "warned" ? "خلصت بتحذير" : "فشلت");
      return "## " + t.title + " (" + state + ")\n" + clamp(t.output || t.reason || "", 2500);
    }).join("\n\n");
    var prompt = "أمر المستخدم: " + command + "\n\nهدف الخطة: " + plan.goal +
      "\n\nشكل التسليم المطلوب: " + (plan.final || "رد مباشر") +
      "\n\nنواتج الوكلاء:\n" + body +
      "\n\nأدلة الأدوات (الأرقام المسموح بها كلها موجودة هنا):\n" + evidenceDigest(evidence) +
      "\n\nاكتب التسليم النهائي للمستخدم. كل رقم بمصدره، وممنوع أي رقم مش في الأدلة.";
    var ask = await (askFn || callModel)(prompt, DELIVER_SYSTEM, {});
    var text = ask.ok ? readableText(ask.text) : readableText(localDeliver(plan, tasks));
    var source = ask.ok ? "model" : "rules";
    var audit = auditNumbers(text, evidence, runCommandTokens);

    /* إعادة كتابة: الأرقام المش موثقة تتحذف أو تتبدّل بأرقام من الأدلة */
    var tries = 0;
    while (audit.unsourced.length && ask.ok && tries < LIMITS.maxSourceRetries) {
      tries += 1;
      var fixPrompt = "التسليم اللي كتبته فيه أرقام مش موثقة بأي أداة أو ملف: " + audit.unsourced.join(" · ") +
        "\n\nأعد كتابة التسليم كله: احذف الأرقام دي أو استبدلها بأرقام موجودة فعلًا في أدلة الأدوات، وكل رقم يبقى متبوع بمصدره بين قوسين." +
        "\n\nأدلة الأدوات:\n" + evidenceDigest(evidence) +
        "\n\nالتسليم السابق:\n" + clamp(text, 3000);
      var again = await (askFn || callModel)(fixPrompt, DELIVER_SYSTEM, {});
      if (!again.ok) break;
      text = again.text;
      audit = auditNumbers(text, evidence, runCommandTokens);
    }

    var cited = source === "rules" ? readableText(text) : readableText(citeNumbers(text, evidence, runCommandTokens));
    var unsourced = audit.unsourced.slice();
    if (unsourced.length) {
      cited = "⚠️ تسليم بتحذير — الأرقام دي مش موثقة بأي أداة أو ملف في التشغيل ده: " + unsourced.join(" · ") +
        "\nمش بدّي عليها درجة ولا بعتبرها متأكدة.\n\n" + cited;
    }
    return {
      ok: true,
      text: cited,
      source: source,
      warned: unsourced.length > 0,
      unsourced: unsourced,
      attempts: tries,
      evidence: evidence
    };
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
      finalWarned: false,
      unverified: [],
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
    inventoryCache = null;                     // جرد جديد لكل تشغيل — مفيش أرقام قديمة
    runCommandTokens = numberTokens(text);     // أرقام المستخدم نفسه مش ادعاءات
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
      if (plan && plan.source === "fallback" && /الحد المسموح|quota|429|خلص/i.test(String(plan.note || ""))) {
        state.status = "error";
        state.error = "الحصة المجانية للموديل خلصت — مفيش دورة هتبدأ وتفشل في نصها. جرّب تاني بعد ما الحد يرجع، أو بدّل الموديل من «الموديلات».";
        log("error", state.error);
        running = false;
        save();
        emit();
        return state;
      }
      /* أمر عن المنصة نفسها: الخطة تتقسّم مهام فحص، مش مهمة واحدة تجمع الأرقام من دماغها */
      if (needsInspectionSplit(text) && platformTaskCount(plan) < 2) {
        var split = inspectionPlan(text, plan);
        log("plan", "الأمر عن المنصة — الخطة اتقسّمت " + split.tasks.length + " مهام فحص بدل " + plan.tasks.length);
        plan = split;
      }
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
      state.finalWarned = !!out.warned;
      state.unverified = (out.unsourced || []).slice();
      state.endedAt = new Date().toISOString();
      var failed = plan.tasks.filter(function (t) { return t.status !== "done" && t.status !== "warned"; }).length;
      var warned = plan.tasks.filter(function (t) { return t.status === "warned"; }).length;
      state.status = cancelled ? "stopped" : ((failed || warned || (state.unverified || []).length) ? "partial" : "done");
      log("final", "التسليم (" + out.source + ")" + (out.warned ? " — بتحذير: " + (out.unsourced || []).join(" · ") : (failed ? " — " + failed + " مهمة فشلت" : " — كل المهام خلصت")));
      pushHistory({
        at: state.endedAt,
        command: clamp(text, 120),
        title: plan.title,
        tasks: plan.tasks.length,
        done: plan.tasks.length - failed - warned,
        warned: warned,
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
    if (needsInspectionSplit(s)) return true;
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
      localReview: localReview,
      toolCalc: toolCalc,
      toolSearch: toolSearch,
      toolRead: toolRead,
      toolInventory: toolInventory,
      inventoryReport: inventoryReport,
      auditNumbers: auditNumbers,
      citeNumbers: citeNumbers,
      numberTokens: numberTokens,
      unwrapOutput: unwrapOutput,
      needsInspectionSplit: needsInspectionSplit,
      inspectionPlan: inspectionPlan,
      deliver: deliver,
      localDeliver: localDeliver,
      setState: function (next) { state = next; emit(); return state; }
    }
  };

  root.Orchestrator = Orchestrator;
})(typeof window !== "undefined" ? window : globalThis);
