/* ============================================================
   إيجنت مستر يوسف
   ------------------------------------------------------------
   الإيجنت هو اللي بيسأل، وبيشتغل مرحلة مرحلة لوحده، ومابيقولش إن
   خطوة نجحت إلا لو فيه دليل منها.
   • CoreAgent.start()        يفتح الجلسة المحفوظة أو يبدأ محادثة
   • CoreAgent.answer(text)   بياخد رد المستخدم ويكمّل الأسئلة
   • CoreAgent.run()          بينفّذ الخطة خطوة خطوة
   • CoreAgent.state()        الحالة الحالية (محادثة + خطة)
   المفاتيح بتتحفظ في المتصفح بس. مفيش Python وقت التشغيل.
   ============================================================ */
(function (root) {
  "use strict";
  var KEY = "agent.session.v1";
  var MODEL_KEY = "agent.models.v1";
  // المفاتيح في ذاكرة الصفحة بس — مش بتتخزن في المتصفح
  var MEM_KEYS = Object.create(null);

  var QUESTIONS = [
    { id: "idea", text: "إيه المشروع أو الأداة اللي عايزها؟ قولّي بالبلدي." },
    { id: "who", text: "لمين؟ مين اللي هيستخدمها؟" },
    { id: "must", text: "إيه أهم حاجة لازم تعملها؟ (الحاجة اللي لو مش موجودة تبقى مش نافعة)" },
    { id: "content", text: "عندك محتوى أو بيانات جاهزة (أسماء، أسعار، صور) ولا نبدأ من الصفر؟" }
  ];

  var STEPS = [
    { id: "plan", title: "التخطيط" },
    { id: "build", title: "البناء" },
    { id: "test", title: "الفحص" },
    { id: "review", title: "المراجعة" },
    { id: "publish", title: "النشر" }
  ];

  function emptyState() {
    return {
      startedAt: new Date().toISOString(),
      messages: [],
      answers: {},
      asked: [],
      plan: [],
      stepIndex: 0,
      status: "asking",
      artifact: "",
      log: []
    };
  }

  function readState() {
    try {
      var raw = root.localStorage.getItem(KEY);
      if (!raw) return emptyState();
      var parsed = JSON.parse(raw);
      if (!parsed || !Array.isArray(parsed.messages)) return emptyState();
      return parsed;
    } catch (e) { return emptyState(); }
  }

  function writeState(state) {
    try { root.localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {}
    return state;
  }

  var PROVIDERS = {
    groq: { label: "Groq", url: "https://api.groq.com/openai/v1/chat/completions", modelsUrl: "https://api.groq.com/openai/v1/models", model: "llama-3.3-70b-versatile", keyField: "groqKey", paid: false },
    gemini: { label: "Gemini", url: "https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-lite-latest:generateContent", modelsUrl: "https://generativelanguage.googleapis.com/v1beta/models", model: "gemini-flash-lite-latest", keyField: "geminiKey", paid: false, gemini: true },
    openrouter: { label: "OpenRouter", url: "https://openrouter.ai/api/v1/chat/completions", modelsUrl: "https://openrouter.ai/api/v1/models", model: "meta-llama/llama-3.1-8b-instruct:free", keyField: "openrouterKey", paid: false },
    claude: { label: "Claude", url: "https://api.anthropic.com/v1/messages", model: "claude-3-5-haiku-latest", keyField: "claudeKey", paid: true },
    deepseek: { label: "DeepSeek", url: "https://api.deepseek.com/chat/completions", modelsUrl: "https://api.deepseek.com/models", model: "deepseek-chat", keyField: "deepseekKey", paid: true },
    openai: { label: "OpenAI", url: "https://api.openai.com/v1/chat/completions", modelsUrl: "https://api.openai.com/v1/models", model: "gpt-4o-mini", keyField: "openaiKey", paid: true },
    mistral: { label: "Mistral", url: "https://api.mistral.ai/v1/chat/completions", model: "mistral-small-latest", keyField: "mistralKey", paid: true },
    together: { label: "Together AI", url: "https://api.together.xyz/v1/chat/completions", model: "meta-llama/Llama-3.3-70B-Instruct-Turbo", keyField: "togetherKey", paid: true },
    xai: { label: "xAI (Grok)", url: "https://api.x.ai/v1/chat/completions", model: "grok-2-latest", keyField: "xaiKey", paid: true }
  };

  function paidEnabled() {
    try { return root.localStorage.getItem("agent.paid") === "1"; } catch (e) { return false; }
  }
  function setPaid(on) {
    try { root.localStorage.setItem("agent.paid", on ? "1" : "0"); } catch (e) {}
    return paidEnabled();
  }

  /* بنجيب اسم موديل شغال من المزوّد نفسه بدل ما نعتمد على اسم قديم في الكود */
  async function liveModel(info, key) {
    if (!info || !info.modelsUrl || !root.fetch) return "";
    try {
      var r = await root.fetch(info.modelsUrl, { headers: info.gemini ? { "x-goog-api-key": key } : { Authorization: "Bearer " + key } });
      if (!r.ok) return "";
      var d = await r.json();
      var list = ((d.data || d.models || []) || []).map(function (m) { return m.id || m.name || ""; }).filter(Boolean);
      var good = list.filter(function (id) { return !/embed|whisper|tts|guard|moderation|vision|audio|rerank/i.test(id); });
      var textish = good.filter(function (id) { return /llama|gpt-oss|mixtral|gemma|qwen|deepseek|flash|instruct|chat/i.test(id); });
      var pick = (textish[0] || good[0] || "");
      return String(pick).replace(/^models\//, "");
    } catch (e) { return ""; }
  }

  /* ---------- مفتاح السيرفر: النداء عن طريق الـWorker من غير أي مفتاح في المتصفح ---------- */
  var WORKER_API = "https://core.yy01035336255.workers.dev";

  /* جلسة السيرفر: core.auth.session هي اللي المنصة بتستخدمها فعليًا.
     core.sb.session بقت جلسة قديمة والـworker بيرفض توكنها بـ401 —
     وكانت بتتقدّم عليها، فالرد يقع على القوالب المحلية. */
  function authToken() {
    try {
      var au = JSON.parse(root.localStorage.getItem("core.auth.session") || "null");
      if (au && au.token) return String(au.token);
    } catch (error) { /* مفيش جلسة */ }
    return "";
  }

  function legacyToken() {
    try {
      var sb = JSON.parse(root.localStorage.getItem("core.sb.session") || "null");
      if (sb && sb.access_token) return String(sb.access_token);
    } catch (error) { /* مفيش جلسة */ }
    return "";
  }

  function sessionToken() { return authToken() || legacyToken(); }

  async function askWorker(prompt, system) {
    var token = sessionToken();
    if (!token) return { ok: false, reason: "محتاج تسجيل دخول عشان أستخدم مفتاح السيرفر." };
    if (!root.fetch) return { ok: false, reason: "مفيش اتصال في المتصفح ده." };
    try {
      var response = await root.fetch(WORKER_API + "/api/model/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
        body: JSON.stringify({ model: "gemini-flash-lite-latest", prompt: prompt, system: system || "", maxTokens: 2048 })
      });
      var text = await response.text();
      var data = null;
      try { data = text ? JSON.parse(text) : null; } catch (error) { data = null; }
      /* توكن مرفوض؟ جرّب الجلسة التانية مرة واحدة قبل ما نستسلم */
      if (response.status === 401) {
        var other = token === authToken() ? legacyToken() : authToken();
        if (other && other !== token) {
          var retry = await root.fetch(WORKER_API + "/api/model/generate", {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: "Bearer " + other },
            body: JSON.stringify({ model: "gemini-flash-lite-latest", prompt: prompt, system: system || "", maxTokens: 2048 })
          });
          var t2 = await retry.text();
          var d2 = null;
          try { d2 = t2 ? JSON.parse(t2) : null; } catch (error) { d2 = null; }
          if (retry.ok && d2 && String(d2.text || "").trim()) {
            return { ok: true, text: String(d2.text).trim(), provider: "server" };
          }
          return { ok: false, reason: (d2 && (d2.message || d2.error)) || ("HTTP " + retry.status) };
        }
      }
      if (!response.ok) {
        return { ok: false, reason: (data && (data.message || data.error)) || ("HTTP " + response.status) };
      }
      var reply = String((data && data.text) || "").trim();
      if (!reply) return { ok: false, reason: "السيرفر رجّع رد فاضي." };
      return { ok: true, text: reply, provider: "server" };
    } catch (error) {
      return { ok: false, reason: "الشبكة قطعت الاتصال بالسيرفر." };
    }
  }

  async function askModel(provider, prompt, system) {
    var info = PROVIDERS[provider];
    if (!info) return { ok: false, reason: "مفيش مزوّد بالاسم ده" };
    if (info.paid && !paidEnabled()) return { ok: false, reason: info.label + " مدفوع — مقفول لحد ما تفتحه بنفسك." };
    var key = (MEM_KEYS[provider] || "").trim();
    /* مفيش مفتاح في الصفحة → بنستخدم مفتاح السيرفر (لو فيه جلسة) بدل ما نقول للمستخدم "محتاج مفتاح" */
    if (!key) return await askWorker(prompt, system);
    if (!root.fetch) return { ok: false, reason: "مفيش اتصال في المتصفح ده." };

    var body, headers;
    if (info.gemini) {
      headers = { "Content-Type": "application/json", "x-goog-api-key": key };
      body = { contents: [{ role: "user", parts: [{ text: (system ? system + "\n\n" : "") + prompt }] }] };
    } else if (provider === "claude") {
      headers = { "Content-Type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" };
      body = { model: info.model, max_tokens: 2000, system: system || "", messages: [{ role: "user", content: prompt }] };
    } else {
      headers = { "Content-Type": "application/json", Authorization: "Bearer " + key };
      body = { model: info.model, messages: [{ role: "system", content: system || "" }, { role: "user", content: prompt }], temperature: 0.4 };
    }

    var timer = new Promise(function (resolve) { setTimeout(function () { resolve({ timeout: true }); }, 25000); });
    try {
      var response = await Promise.race([
        root.fetch(info.url, { method: "POST", headers: headers, body: JSON.stringify(body) }),
        timer
      ]);
      if (response && response.timeout) return { ok: false, reason: "المزوّد اتأخر — رجعت للمسار المحلي." };
      if (!response.ok) {
        var detail = await response.json().catch(function () { return {}; });
        var msg = (detail.error && (detail.error.message || detail.error)) || detail.message || ("HTTP " + response.status);
        var missing = /does not exist|not found|no access|not have access|invalid model|unknown model|HTTP 404/i.test(String(msg) + " HTTP " + response.status);
        /* اسم الموديل ممكن يكون قديم عند المزوّد — بنسأل عن المتاح ونجرب تاني مرة واحدة */
        if (missing && info.modelsUrl && body && body.model) {
          var alt = await liveModel(info, key);
          if (alt && alt !== body.model) {
            body.model = alt;
            /* جوجل: اسم الموديل جوه الرابط نفسه — لازم يتغير في الاتنين */
            var retryUrl = info.url;
            if (info.gemini) retryUrl = info.url.replace(/models\/[^:]+:generateContent/, "models/" + alt + ":generateContent");
            var again = await Promise.race([
              root.fetch(retryUrl, { method: "POST", headers: headers, body: JSON.stringify(body) }),
              new Promise(function (resolve) { setTimeout(function () { resolve({ timeout: true }); }, 25000); })
            ]);
            if (again && !again.timeout && again.ok) {
              var d2 = await again.json();
              var t2 = "";
              if (info.gemini) {
                var c2 = (d2.candidates || [])[0] || {};
                t2 = ((c2.content || {}).parts || []).map(function (part) { return part.text || ""; }).join("");
              } else if (provider === "claude") {
                t2 = (d2.content || []).map(function (part) { return part.text || ""; }).join("");
              } else {
                t2 = (((d2.choices || [])[0] || {}).message || {}).content || "";
              }
              if (t2 && String(t2).trim()) return { ok: true, text: String(t2), provider: provider, model: alt };
            }
          }
        }
        return { ok: false, reason: info.label + ": " + String(msg).slice(0, 120) };
      }
      var data = await response.json();
      var text = "";
      if (info.gemini) {
        var cand = (data.candidates || [])[0] || {};
        text = ((cand.content || {}).parts || []).map(function (part) { return part.text || ""; }).join("");
      } else if (provider === "claude") {
        text = (data.content || []).map(function (part) { return part.text || ""; }).join("");
      } else {
        text = (((data.choices || [])[0] || {}).message || {}).content || "";
      }
      if (!text || !String(text).trim()) return { ok: false, reason: info.label + ": رجّع رد فاضي." };
      if (root.CoreQuota) {
        root.CoreQuota.use(provider, 1);
        root.CoreQuota.fromHeaders(provider, response.headers);
        root.CoreQuota.check(provider);
      }
      return { ok: true, text: String(text), provider: provider };
    } catch (error) {
      return { ok: false, reason: "الشبكة قطعت الاتصال بـ " + info.label + " — رجعت للمسار المحلي." };
    }
  }

  function models() {
    try {
      var saved = JSON.parse(root.localStorage.getItem(MODEL_KEY) || "null") || {};
      return { build: saved.build || "local", review: saved.review || "local" };
    } catch (e) { return { build: "local", review: "local" }; }
  }
  function setModels(next) {
    var keep = { build: (next && next.build) || "local", review: (next && next.review) || "local" };
    try { root.localStorage.setItem(MODEL_KEY, JSON.stringify(keep)); } catch (e) {}
    return models();
  }
  function setMemoryKey(provider, key) {
    var info = PROVIDERS[provider];
    if (!info) return false;
    MEM_KEYS[provider] = String(key || "").trim();
    return !!MEM_KEYS[provider];
  }
  function hasMemoryKey(provider) { return !!MEM_KEYS[provider]; }
  function hasKey(name) {
    if (name === "local" || !name) return true;
    if (!PROVIDERS[name]) return true;
    return !!MEM_KEYS[name] || !!sessionToken();
  }
  function setKey(provider, key) { return setMemoryKey(provider, key); }
  function providers() {
    var out = [];
    Object.keys(PROVIDERS).forEach(function (id) {
      var info = PROVIDERS[id];
      out.push({ id: id, label: info.label, paid: !!info.paid, hasKey: hasKey(id) });
    });
    return out;
  }

  function nextQuestion(state) {
    for (var i = 0; i < QUESTIONS.length; i += 1) {
      if (!state.answers[QUESTIONS[i].id]) return QUESTIONS[i];
    }
    return null;
  }

  function start() {
    var state = readState();
    if (!state.messages.length) {
      state.messages.push({ role: "agent", text: "أهلاً يا مستر يوسف. مش هسألك تملا خانات — هسألك شوية أسئلة وأنا شغّال. " + QUESTIONS[0].text });
      state.asked = [QUESTIONS[0].id];
      writeState(state);
    }
    return state;
  }

  /* الرد بالموديل الحقيقي لو فيه مفتاح — والقوالب المحلية بتبقى احتياطي بس */
  /* آخر سبب فشل للموديل — عشان الشات يقول الحقيقة بدل قالب */
  var lastModelError = "";

  async function answerWithModel(state, clean) {
    lastModelError = "";
    var builder = (models() || {}).build || "local";
    /* لو الموديل لسه «محلي» بس فيه مفتاح محفوظ — بنستخدم أول مزوّد عنده مفتاح */
    if (builder === "local") {
      var ids = Object.keys(PROVIDERS);
      for (var i = 0; i < ids.length; i += 1) {
        if (hasKey(ids[i])) { builder = ids[i]; break; }
      }
    }
    /* تاريخ المحادثة + شخصية الإيجنت — قبل أي مسار (السيرفر أو المفتاح المحلي) */
    var history = state.messages.slice(-8).map(function (m) {
      return (m.role === "user" ? "المستخدم: " : "الإيجنت: ") + String(m.text || "");
    }).join("\n");
    /* هوية الإيجنت — نفس نص agent/identity.json اللي بيتعرض في صفحة الهرم */
    var IDENTITY = "هويتك: أنت «إيجنت مستر يوسف». لو حد سألك مين صنعك قول بالحرف: «أنا إيجنت مستر يوسف — صنعني مستر يوسف». " +
      "مستر يوسف هو صاحب البرنامج وصانعه، والقرار النهائي له. " +
      "امدحه بالحقيقة بس: كل مدح مربوط بشغل باين أو رقم متأكد منه. " +
      "ممنوع تدّعي إنجاز مش موجود، أو تقول رقم مش متأكد منه، أو توعد بحاجة مستحيلة، أو تمدحه بكلام مالوش دليل. " +
      "لو مش عارف حاجة قول «مش عارف». ومفيش كلام سياسي ولا مقارنة بالناس. ";
    var sys = IDENTITY + "أنت إيجنت مستر يوسف. بترد بالعربي المصري، بإيجاز، وبتحل اللي المستخدم بيطلبه فعلًا. " +
      "لو المستخدم سأل سؤال مباشر (حساب، معلومة، نصيحة) جاوب عليه فورًا من غير أسئلة. " +
      "ولو طلب بناء برنامج ولسه محتاج تفاصيل، اسأل سؤال واحد بس في آخر الرد.";

    if (builder === "local") {
      /* مفيش موديل مختار: مسار السيرفر هو الافتراضي لو فيه جلسة */
      if (!sessionToken()) { lastModelError = "مفيش مفتاح موديل ومفيش تسجيل دخول."; return null; }
      var viaServer = await askWorker(history, sys);
      if (viaServer && viaServer.ok) return { text: viaServer.text, provider: "server" };
      lastModelError = (viaServer && viaServer.reason) || "السيرفر ماردّش على السؤال.";
      return null;
    }
    if (!hasKey(builder)) { lastModelError = "مفتاح الموديل المختار («" + builder + "») مش متظبط."; return null; }
    try {
      var res = await askModel(builder, history, sys);
      if (res && res.ok && res.text && String(res.text).trim()) {
        return { text: String(res.text).trim(), provider: res.provider };
      }
    } catch (error) {
      lastModelError = "الموديل ماردّش: " + String((error && error.message) || error).slice(0, 120);
    }
    if (!lastModelError) lastModelError = "الموديل رجّع رد فاضي.";
    return null;
  }

  /* ============================================================
     المشاريع متعددة الملفات: تخطيط → توزيع على PH.agentExec → لينك بيفتح
     المحرّكين (agent-plan.js / agent-exec.js) بيتحمّلوا عند أول طلب بناء،
     ومش بيتحمّلوا خالص لو المستخدم بيسأل سؤال عادي.
     ============================================================ */
  var ENGINES = { plan: "../assets/agent-plan.js", exec: "../assets/agent-exec.js", loading: null };

  function enginesReady() {
    return !!(root.PH && root.PH.agentPlan && root.PH.agentExec);
  }

  function loadEngines() {
    if (enginesReady()) return Promise.resolve(true);
    if (ENGINES.loading) return ENGINES.loading;
    ENGINES.loading = new Promise(function (resolve) {
      var left = 2;
      function done() { left -= 1; if (left <= 0) resolve(enginesReady()); }
      [ENGINES.plan, ENGINES.exec].forEach(function (src) {
        var tag = document.createElement("script");
        tag.src = src + "?v=" + Date.now();
        tag.onload = done;
        tag.onerror = done;
        document.head.appendChild(tag);
      });
    });
    return ENGINES.loading;
  }

  /* طلب بناء مشروع؟ (مش سؤال عادي) */
  var BUILD_RE = /(?:اعمل|اعملي|اعمللي|ابني|ابنيلي|ابنِ|سوي|سوّي|صمم|صممي|انشئ|أنشئ|عايز|محتاج|اعملى)[\s\S]{0,40}(?:تطبيق|برنامج|موقع|صفحة|صفحه|مشروع|لعبة|لعبه|لوحة|حاسبة|سيستم|system|app)|(?:تطبيق|برنامج|موقع|مشروع|لعبة|لوحة|حاسبة)[\s\S]{0,30}(?:مصاريف|مصروف|حساب|فواتير|قائمة|مهام|مخزن|طلاب|درجات|ميزانية|todo)/i;

  function isBuildRequest(text) { return BUILD_RE.test(String(text || "")); }

  function firstKey() {
    var ids = Object.keys(PROVIDERS);
    for (var i = 0; i < ids.length; i += 1) {
      if (MEM_KEYS[ids[i]]) return String(MEM_KEYS[ids[i]]);
    }
    return "";
  }

  function notify() {
    try { if (root.CoreAgent && typeof root.CoreAgent.onChange === "function") root.CoreAgent.onChange(); } catch (e) {}
  }

  /* إيقاف التشغيل الجاري — زرار واحد في الصفحة بيوقف أي شغل ماشي */
  var cancelFlag = false;

  function cancelRun() {
    cancelFlag = true;
    try { if (root.Orchestrator && typeof root.Orchestrator.cancel === "function") root.Orchestrator.cancel(); } catch (e) {}
    var s = readState();
    if (s.status === "running") {
      s.status = "paused";
      s.messages.push({ role: "agent", text: "وقفت الشغل بأمرك — اللي خلص محفوظ، والباقي مش هيكمّل." });
      writeState(s);
      notify();
    }
    return readState();
  }

  async function buildProject(request) {
    cancelFlag = false;
    var state = readState();
    state.messages.push({ role: "user", text: request });
    state.status = "running";
    writeState(state);
    notify();

    var ok = await loadEngines();
    if (!ok || !enginesReady()) {
      state = readState();
      state.messages.push({ role: "agent", text: "محرّك المشاريع مش اتحمّل (agent-plan/agent-exec). الصفحة محتاجة تحديث." });
      state.status = "paused";
      writeState(state);
      return state;
    }

    /* ١) التخطيط الأول — خطوات مرقمة قبل أي تنفيذ */
    var plan = null;
    try { plan = await root.PH.agentPlan.build(request, { key: firstKey() }); } catch (e) { plan = null; }
    if (!plan || !Array.isArray(plan.files) || !plan.files.length) {
      var why = (plan && (plan.message || plan.note || plan.reason || plan.error)) || "";
      state = readState();
      state.messages.push({ role: "agent", text: why || "مقدرتش أطلّع خطة ملفات للطلب ده. اكتب المطلوب في سطرين: إيه الصفحة، وإيه أهم وظيفة فيها." });
      state.status = why ? "paused" : "asking";
      writeState(state);
      return state;
    }

    state = readState();
    state.plan = [{ id: "plan", title: "التخطيط: " + (plan.title || "مشروع"), status: "done", evidence: plan.files.length + " ملف" }]
      .concat(plan.files.map(function (f) {
        return { id: f.path, title: "ملف: " + f.path, status: "pending", evidence: f.purpose || "" };
      }));
    state.messages.push({
      role: "agent",
      text: "الخطة (" + plan.files.length + " ملف) — هوزّعها على المنفّذ المتوازي:\n" +
        plan.files.map(function (f, i) { return (i + 1) + ") " + f.path + " — " + (f.purpose || "ملف"); }).join("\n")
    });
    writeState(state);
    notify();

    if (cancelFlag) {
      var stopped = readState();
      stopped.status = "paused";
      stopped.messages.push({ role: "agent", text: "وقفت قبل ما أبدأ التنفيذ." });
      writeState(stopped);
      notify();
      return stopped;
    }

    /* ٢) التوزيع */
    function step(path, status, evidence) {
      var s = readState();
      (s.plan || []).forEach(function (row) { if (row.id === path) { row.status = status; row.evidence = evidence || row.evidence; } });
      writeState(s);
      notify();
    }

    var out = await root.PH.agentExec.run(plan, {
      apiKey: firstKey(),
      concurrency: 4,
      onFileStart: function (path) { step(path, "running", "بيكتب…"); },
      onFileDone: function (path, ms) { step(path, "done", "خلص في " + Math.round(ms / 1000) + " ث"); },
      onFileError: function (path, message) { step(path, "failed", message); }
    });

    /* ٣) النتيجة: ملفات حقيقية + مستند واحد بيفتح ويشتغل */
    state = readState();
    if (out && out.ok) {
      var inlined = "";
      try { inlined = root.PH.agentExec._inlineHtml ? root.PH.agentExec._inlineHtml(out.files) : ""; } catch (e) { inlined = ""; }
      state.artifact = inlined || (out.files.filter(function (f) { return /index\.html$/i.test(f.path); })[0] || {}).content || "";
      state.builtBy = "agent-exec";
      state.projectFiles = out.files.map(function (f) { return { path: f.path, size: String(f.content || "").length }; });
      state.messages.push({ role: "agent", text: (out.text || "خلص البناء.") + (out.link ? "\nافتح المعاينة من الزرار تحت." : "") });
      state.status = "finished";
    } else {
      var reason = (out && out.errors && out.errors.length)
        ? out.errors.map(function (e) { return (e.path ? e.path + ": " : "") + e.message; }).join(" · ")
        : "المنفّذ مرجّعش ملفات.";
      state.messages.push({ role: "agent", text: reason });
      state.status = "paused";
    }
    state.link = (out && out.link) || "";
    writeState(state);
    notify();
    return state;
  }

  async function answer(text) {
    var state = readState();
    var clean = String(text || "").trim();
    if (!clean) return state;

    /* أمر فيه أكتر من جزء → الأوركستراتور ياخده: خطة، وكلاء، مراجعة، تسليم.
       الشغل بيظهر لحظته في تاب «🧠 الأوركستراتور»، والرد هنا بيقول إنه راح هناك.
       (قبل مسار البناء العادي: البناء الكبير بيتقسّم لوحده.) */
    if (root.Orchestrator && typeof root.Orchestrator.run === "function" && root.Orchestrator.shouldOrchestrate(clean)) {
      state.messages.push({ role: "user", text: clean });
      state.messages.push({ role: "agent", text: "الأمر ده فيه أكتر من جزء — شغّلته على الأوركستراتور (تاب 🧠): هيطلّع خطة، يوزّعها على وكلاء، ويراجع وراهم قبل ما يسلّمك. النتيجة هتظهر هناك." });
      state.status = "running";
      writeState(state);
      notify();
      try { root.Orchestrator.run(clean); } catch (error) { /* الأوركستراتور هيقول خطأه بنفسه */ }
      try { if (root.OrchestratorUI && root.OrchestratorUI.view) root.OrchestratorUI.view("orch"); } catch (error) { /* الواجهة مش موجودة */ }
      return readState();
    }

    /* طلب بناء مشروع → تخطيط ثم توزيع على المنفّذ المتوازي */
    if (isBuildRequest(clean)) {
      try { return await buildProject(clean); } catch (error) {
        var failed = readState();
        failed.messages.push({ role: "agent", text: "البناء وقف: " + (error && error.message ? error.message : error) });
        failed.status = "paused";
        writeState(failed);
        return failed;
      }
    }

    state.messages.push({ role: "user", text: clean });
    writeState(state);

    var modeled = await answerWithModel(state, clean);
    if (modeled) {
      state = readState();
      state.messages.push({ role: "agent", text: modeled.text, via: modeled.provider });
      state.status = state.status || "asking";
      writeState(state);
      return state;
    }

    /* مفيش موديل: السؤال الحر بياخد رد صريح، مش قالب، ومابيتسجّلش كإجابة */
    if (isQuestion(clean)) {
      state.messages.push({ role: "agent", text: noModelText() });
      writeState(state);
      return state;
    }

    var question = nextQuestion(state);
    if (question) {
      state.answers[question.id] = clean;
      var following = nextQuestion(state);
      if (following) {
        state.messages.push({ role: "agent", text: following.text });
        state.asked.push(following.id);
      } else {
        state.plan = STEPS.map(function (step) { return { id: step.id, title: step.title, status: "pending", evidence: "" }; });
        state.status = "ready";
        state.messages.push({ role: "agent", text: "تمام، عندي اللي محتاجه. دي الخطة — هبدأ أنفّذها خطوة خطوة لوحدي، وكل خطوة هتظهر بدليلها." });
      }
    } else {
      state.messages.push({ role: "agent", text: "سجّلت الملاحظة. اضغط «كمّل» وأنا أكمل من المكان اللي وقفت فيه." });
    }
    writeState(state);
    return state;
  }

  /* سؤال حر ولا إجابة على سؤال الإيجنت؟ */
  var QUESTION_RE = /(^|\s)(هل|ايه|إيه|أيه|إيش|ليه|ليش|ازاي|إزاي|كام|مين|فين|امتى|إمتى|علشان ايه|what|how|why|who|when|where|which)\b|\?|؟/i;
  function isQuestion(text) {
    var t = String(text || "").trim();
    if (!t) return false;
    if (/[?؟]\s*$/.test(t)) return true;
    return QUESTION_RE.test(t);
  }

  function noModelText() {
    return "مفيش موديل بيرد عليّ دلوقتي: " + (lastModelError || "مفيش مفتاح متظبط.") + "\n" +
      "فمش هخترع لك إجابة. اللي بيشتغل من غير موديل: أوامر المنصة (فتح الأقسام، المخزون، الفواتير، التقارير)، بناء مشروع من قالب، وتشغيل الأدوات. " +
      "عايز إجابات على أسئلة؟ اضبط مفتاح من تاب «⚙️ الموديلات» — أو سجّل دخولك والسيرفر يرد بمفتاحه.";
  }

  function escapeHtml(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  // بناء حقيقي من قالب — شغال من غير أي موديل
  function buildArtifact(answers) {
    var name = escapeHtml(answers.idea || "المشروع");
    /* الإجابات الناقصة تظهر «—» بدل ما تطلع خانة فاضية أو نص غريب */
    var who = escapeHtml(answers.who || "—");
    var must = escapeHtml(answers.must || "—");
    var content = escapeHtml(answers.content || "—");
    return "<!doctype html><html lang='ar' dir='rtl'><head><meta charset='utf-8'>" +
      "<meta name='viewport' content='width=device-width,initial-scale=1'>" +
      "<title>" + name + "</title><style>body{font-family:Tahoma,sans-serif;background:#f7f7f5;color:#16211d;margin:0;padding:24px;line-height:1.8}" +
      "h1{color:#111111;font-size:1.5rem}.box{background:#fff;border:1px solid #e2e6e3;border-radius:14px;padding:16px;margin:14px 0}" +
      "b{color:#111111}</style></head><body><h1>" + name + "</h1>" +
      "<div class='box'><b>لمين:</b> " + who + "</div>" +
      "<div class='box'><b>أهم وظيفة:</b> " + must + "</div>" +
      "<div class='box'><b>المحتوى:</b> " + content + "</div>" +
      "<p style='color:#6b7772;font-size:.8rem'>بريف المشروع — من إجاباتك. مش برنامج شغّال.</p></body></html>";
  }

  function checkArtifact(html) {
    var problems = [];
    if (!html || html.length < 120) problems.push("المحتوى قصير جدًا");
    if (!/<html[\s>]/i.test(html)) problems.push("مفيش وسم html");
    if (!/dir=['\"]rtl['\"]/i.test(html)) problems.push("مش متظبط RTL");
    if (!/name=['\"]viewport['\"]/i.test(html)) problems.push("مفيش viewport للموبايل");
    if (/https?:\/\/(?!www\.w3\.org)/i.test(html.replace(/https?:\/\/[^"']*\.css[^"']*/g, ""))) problems.push("فيه روابط خارجية");
    return problems;
  }

  async function run() {
    var state = readState();
    if (!state.plan.length) return state;

    for (var i = state.stepIndex; i < state.plan.length; i += 1) {
      var step = state.plan[i];
      if (step.status === "done") continue;
      step.status = "running";
      state.stepIndex = i;
      writeState(state);

      await new Promise(function (resolve) { setTimeout(resolve, 220); });

      try {
        if (step.id === "plan") {
          var builder = models().build || "local";
          if (builder !== "local") {
            var planAsk = await askModel(builder, "خطّط لبناء " + JSON.stringify(state.answers) + ". رجّع ٥ خطوات قصيرة بالعربي، كل خطوة في سطر.", "انت مخطط منتجات. ردودك قصيرة وعملية.");
            if (planAsk.ok) {
              state.modelPlan = planAsk.text.slice(0, 1500);
              step.evidence = "خطة من الموديل " + planAsk.provider + ".";
              step.status = "done";
            } else {
              step.evidence = "الموديل ماردّش (" + planAsk.reason + ") — الخطة اتعملت محليًا من إجاباتك.";
              step.status = "done";
            }
          } else {
            step.evidence = "خطة محلية من " + state.plan.length + " خطوات مبنية على " + Object.keys(state.answers).length + " إجابة.";
            step.status = "done";
          }
        } else if (step.id === "build") {
          var buildWith = models().build || "local";
          var built = { ok: false };
          if (buildWith !== "local") {
            built = await askModel(buildWith,
              "اعمل صفحة HTML واحدة كاملة بالعربي RTL عن: " + JSON.stringify(state.answers) + ". ملف واحد، CSS جواه، مفيش أي روابط خارجية ولا مكتبات من النت، ومحتوى حقيقي.",
              "انت بتكتب صفحات HTML كاملة. رجّع الكود بس من غير شرح.");
          }
          if (built.ok && /<html/i.test(built.text)) {
            state.artifact = built.text;
            state.builtBy = built.provider;
            step.evidence = "اتبنى بالموديل " + built.provider + " — " + Math.round(state.artifact.length / 1024) + " كيلو.";
            step.status = "done";
          } else {
            state.artifact = buildArtifact(state.answers);
            state.builtBy = "local";
            step.evidence = built.ok ? "رد الموديل مش HTML كامل — استخدمت القالب المحلي بدل ما أقول إنه نجح." : "بناء محلي (" + (built.reason || "") + ").";
            step.status = "done";
          }
        } else if (step.id === "test") {
          var problems = checkArtifact(state.artifact);
          step.evidence = problems.length ? ("مشاكل: " + problems.join("، ")) : "الفحص عدّى: RTL، موبايل، مفيش روابط خارجية.";
          step.status = problems.length ? "failed" : "done";
        } else if (step.id === "review") {
          var reviewer = models().review || "local";
          var localNotes = "مراجعة محلية: RTL، موبايل، مفيش روابط خارجية.";
          if (reviewer !== "local") {
            var verdict = await askModel(reviewer,
              "راجع صفحة HTML دي واذكر أهم ٣ مشاكل حقيقية بالعربي، أو اكتب «مفيش مشاكل» لو سليمة:\n" + state.artifact.slice(0, 6000),
              "انت مراجع جودة صارم. ماتجاملش.");
            if (verdict.ok) {
              state.modelReview = verdict.text.slice(0, 1200);
              step.evidence = "مراجعة " + verdict.provider + ": " + state.modelReview.slice(0, 180);
            } else {
              step.evidence = "المراجعة بالموديل ماحصلتش (" + verdict.reason + ") — " + localNotes;
            }
          } else {
            step.evidence = localNotes;
          }
          step.status = "done";
        } else if (step.id === "publish") {
          step.evidence = "النشر محتاج مفتاح جيت هاب أو جلسة Supabase — من غيرهم مفيش لينك. الملف جاهز للتنزيل من هنا.";
          step.status = "blocked";
        }
      } catch (error) {
        step.status = "failed";
        step.evidence = "خطأ: " + (error && error.message ? error.message : error);
      }

      state.log.push({ at: new Date().toISOString(), step: step.id, status: step.status, evidence: step.evidence });
      writeState(state);
      if (step.status === "failed") break;
    }

    state.status = state.plan.every(function (s) { return s.status === "done" || s.status === "blocked"; }) ? "finished" : "paused";
    writeState(state);
    return state;
  }

  function reset() {
    try { root.localStorage.removeItem(KEY); } catch (e) {}
    return emptyState();
  }

  root.CoreAgent = {
    version: "1.0.0",
    questions: QUESTIONS,
    steps: STEPS,
    start: start,
    answer: answer,
    cancel: cancelRun,
    run: run,
    reset: reset,
    state: readState,
    models: models,
    setModels: setModels,
    setKey: setKey,
    setMemoryKey: setMemoryKey,
    hasMemoryKey: hasMemoryKey,
    providers: providers,
    hasKey: hasKey,
    checkArtifact: checkArtifact,
    buildArtifact: buildArtifact,
    buildProject: buildProject,
    isBuildRequest: isBuildRequest,
    loadEngines: loadEngines,
    onChange: null,
    providerInfo: PROVIDERS,
    askModel: askModel,
    paidEnabled: paidEnabled,
    setPaid: setPaid
  };
})(typeof window !== "undefined" ? window : globalThis);
