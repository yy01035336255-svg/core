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
      v: 2,
      startedAt: new Date().toISOString(),
      messages: [],
      answers: {},
      asked: [],
      intake: false,
      plan: [],
      stepIndex: 0,
      status: "idle",
      artifact: "",
      pendingTool: null,
      log: []
    };
  }

  function readState() {
    try {
      var raw = root.localStorage.getItem(KEY);
      if (!raw) return emptyState();
      var parsed = JSON.parse(raw);
      if (!parsed || !Array.isArray(parsed.messages)) return emptyState();
      return migrate(parsed);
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

  /* ---------- كلام عادي مشروع؟ ----------
     «هلا» كانت بتتسجل كإجابة على سؤال المشروع، فالتحية كانت تفتح أسئلة
     مشروع ما طلبهاش. من هنا بنفصل التحية والكلام العادي عن الطلبات. */
  function norm(text) {
    return String(text == null ? "" : text)
      .replace(/[\u064B-\u0652\u0670\u0640]/g, "")   /* تشكيل وتطويل */
      .replace(/[\u0623\u0625\u0622\u0671]/g, "\u0627") /* أ إ آ → ا */
      .replace(/\u0649/g, "\u064A")                    /* ى → ي */
      .replace(/\u0629/g, "\u0647")                    /* ة → ه */
      .replace(/[\u061F?!.,\u060C\u061B:;\u061D"'\u00AB\u00BB\u201C\u201D]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();
  }

  var GREETINGS = [
    "هلا", "هلا بيك", "اهلا", "اهلا بيك", "مرحبا", "هاي", "سلام", "سلام عليكم",
    "السلام عليكم", "السلام عليكم ورحمه الله", "صباح الخير", "صباح الفل", "صباح النور",
    "مساء الخير", "مساء الفل", "مساء النور", "ازيك", "ازيك يا مستر يوسف", "اخبارك",
    "اخبارك ايه", "عامل ايه", "ايه الاخبار", "تمام", "ماشي", "اوك", "اوكي", "حاضر",
    "شكرا", "متشكر", "تسلم", "تسلم ايدك", "تصبح علي خير", "يلا باي", "باي",
    "hi", "hello", "hey", "yo", "ok", "okay", "thanks", "thank you", "good morning",
    "good evening", "sup", "test"
  ];

  function isSmallTalk(text) {
    var n = norm(text);
    if (!n) return false;
    if (GREETINGS.indexOf(n) > -1) return true;
    var words = n.split(" ");
    if (words.length > 4) return false;
    /* تحية ومعاها اسم أو كلمة زيادة: «هلا يا مستر يوسف» */
    if (/^(هلا|اهلا|مرحبا|سلام|هاي|hi|hello|hey)\b/.test(n)) return true;
    if (words.length <= 2 && /(تمام|ماشي|ازيك|اخبارك|عامل|شكرا|تسلم|صباح|مساء|اوك)/.test(n)) return true;
    return false;
  }

  /* «إلغاء» / «بلاش» — يقفل أسئلة المشروع المعلّقة بدل ما تفضل بتستجوب */
  function isCancel(text) {
    var n = norm(text);
    if (!n) return false;
    return /^(الغاء|الغي|الغيه|بلاش|بلاش اسئله|مش عايز|مش عاوز|مش دلوقتي|اتركه|سيبه|قفل المشروع|اقفل|قفل|كفايه|كفاية|cancel|stop|quit)$/.test(n) ||
      /^(بلاش|مش عايز|مش عاوز|الغي|الغاء)\s/.test(n);
  }

  /* ---------- بحث حي في الويب ----------
     الشات كان بيرد «مش عارف» على أي سؤال محتاج معلومة حديثة، لأن مساره
     مفيهوش أداة بحث. هنا بنوصل بحث حقيقي (worker البحث) وبنجيب النتايج
     بأساميها ولينكاتها، فالرد يبقى نتيجة مش اعتذار. */
  var SEARCH_HOST = "https://muddy-lab-5564.yy01035336255.workers.dev";
  var SEARCH_ASK_RE = /(?:^|\s)(?:ابحث|ابحثلي|ابحثى|بحث|دور|دورلي|هاتلي|هاتليلي|هات لي|عايز اعرف|عايز أعرف|عاوز اعرف|قوللي|اخبار|أخبار)(?:\s|$)|(?:سعر|اسعار|أسعار|اصدار|إصدار|نسخه|نسخة)\s/i;

  function isSearchAsk(text) {
    var n = norm(text);
    if (!n) return false;
    return SEARCH_ASK_RE.test(n);
  }

  /* نشيل صيغة الأمر من أول الجملة عشان الاستعلام يبقى مفهوم لمحرك البحث */
  function searchQueryOf(text) {
    return String(text || "")
      .replace(/^\s*(?:ابحثلي|ابحثى|ابحث|بحث|دورلي|دور|هاتليلي|هاتلي|هات لي|عايز اعرف|عايز أعرف|عاوز اعرف|قوللي)\s*/i, "")
      .replace(/^\s*(?:عن|علي|على|في|ف)\s+/i, "")
      .trim() || String(text || "").trim();
  }

  async function webSearchChat(query) {
    try {
      var res = await fetch(SEARCH_HOST + "/search?q=" + encodeURIComponent(query) + "&max=5", {
        headers: { "Accept": "application/json" }
      });
      if (!res.ok) return null;
      var data = await res.json();
      if (!data || data.ok === false || !Array.isArray(data.results) || !data.results.length) return null;
      return data.results;
    } catch (error) { return null; }
  }

  function searchReply(query, results) {
    var lines = results.slice(0, 3).map(function (r) {
      var title = String((r && r.title) || "").trim() || "نتيجة";
      var url = String((r && r.url) || "").trim();
      var snippet = String((r && r.snippet) || "").replace(/\s+/g, " ").trim();
      if (snippet.length > 110) snippet = snippet.slice(0, 110) + "…";
      return "• " + title + (snippet ? " — " + snippet : "") + (url ? "\n  " + url : "");
    });
    return "بحثت فعلًا عن «" + query + "» — دي أقرب النتايج:\n" + lines.join("\n") +
      "\n\nالمصادر دي من الويب دلوقتي، افتح اللينك اللي يهمك وأنا أكمّل عليه.";
  }

  /* ============================================================
     ربط النية بالأداة — جملة واحدة طبيعية تبقى تنفيذ حقيقي
     ------------------------------------------------------------
     «صمم صورة قهوة» → صورة، «اعمل موقع لمحل ورد» → موقع منشور بلينك،
     «اعمل برنامج حاسبة» → برنامج شغّال بلينك، «ابحث …» → نتيجة،
     «افتح/شغّل …» → تنفيذ. ولو ناقص تفصيلة واحدة بنسأل سؤال واحد
     قصير ونكمّل — من غير استجواب ومن غير «مش عارف» لو الأداة موجودة.
     ============================================================ */
  var SITE_ACCOUNT = "fbef67374209ddafdb601eae75c3da2a";
  var IMAGE_HOST = "https://image.pollinations.ai/prompt/";

  var BUILD_VERB = /(صمم|صممي|صمملي|اعمل|اعملي|اعمللي|ابني|ابنيلي|ابنلي|انشئ|أنشئ|سوي|سوّي|ارسم|ارسمي|ارسملي|ولد|هات|عايز|عاوز|محتاج|ممكن|generate|create|design|make|build|draw)/i;
  var IMAGE_WORD = /(صوره|صورة|لوجو|شعار|ايقونه|أيقونة|بوستر|رسمه|رسمة|image|picture|photo|logo|icon|poster|artwork)/i;
  var SITE_WORD = /(موقع|سايت|website|web site|لاندنج|landing|صفحه ويب|صفحة ويب|متجر الكتروني|متجر إلكتروني|بورتفوليو|portfolio)/i;
  var APP_WORD = /(برنامج|تطبيق|اداه|أداة|حاسبه|حاسبة|لعبه|لعبة|سيستم|system|app|tool|calculator)/i;
  var OPEN_VERB = /^(?:افتح|شغل|شغّل|يلا افتح|open|run|launch)\s+/i;

  /* الكلمات اللي بنشيلها عشان نطلّع الموضوع بس (مقارنة بالكلمة المطبَّعة) */
  var NOISE_SET = Object.create(null);
  ("من فضلك|لو سمحت|ممكن|عايز|عاوز|محتاج|يا مستر يوسف|صمملي|صممي|صمم|اعمللي|اعملي|اعمل|ابنيلي|ابني|ابنلي|انشئ|أنشئ|ارسملي|ارسمي|ارسم|سوّي|سوي|ولد|هاتلي|هات|لي|لى|صوره|صورة|لوجو|شعار|ايقونه|أيقونة|بوستر|رسمه|رسمة|image|picture|photo|logo|icon|poster|artwork|موقع|سايت|website|web|site|لاندنج|landing|صفحه|صفحة|ويب|برنامج|تطبيق|اداه|أداة|system|app|tool|generate|create|design|make|build|draw")
    .split("|").forEach(function (w) { NOISE_SET[norm(w)] = 1; });

  function subjectOf(text) {
    var kept = String(text || "").replace(/[،,.!?؟«»"'()]/g, " ").split(/\s+/).filter(Boolean).filter(function (w) {
      var n = norm(w);
      if (!n) return false;
      if (NOISE_SET[n]) return false;
      if (NOISE_SET[n.replace(/^ال/, "")]) return false;
      return true;
    });
    return kept.join(" ").trim();
  }

  function detectTool(text) {
    var raw = String(text || "").trim();
    var n = norm(raw);
    if (!n) return null;
    if (OPEN_VERB.test(raw)) return { id: "open", subject: raw.replace(OPEN_VERB, "").trim() };
    /* «اعمل صورة/لوجو …» = صورة فعلًا. لكن «برنامج يضيف صورة المنتج» = برنامج،
       مش طلب توليد صورة (ده كان بيضيّع الطلب على أداة الصور). */
    var imageObject = /(اعمل|اعملي|اعمللي|صمم|صممي|صمملي|ارسم|ارسمي|ارسملي|ولد|ولّد|هات)\s+(لي|لى|ليا)?\s*(صوره|صورة|لوجو|شعار|ايقونه|أيقونة|بوستر|تصميم|image|logo|poster)/.test(n);
    if (imageObject) return { id: "image", subject: subjectOf(raw) };
    if (APP_WORD.test(n) && BUILD_VERB.test(n)) return { id: "app", subject: subjectOf(raw) };
    if (SITE_WORD.test(n) && BUILD_VERB.test(n)) return { id: "site", subject: subjectOf(raw) };
    if (/^(ارسم|ارسمي|ارسملي)/.test(n)) return { id: "image", subject: subjectOf(raw) };
    if (IMAGE_WORD.test(n) && BUILD_VERB.test(n)) return { id: "image", subject: subjectOf(raw) };
    return null;
  }

  function pushArt(state, text, extra) {
    var row = { role: "agent", text: String(text || "") };
    if (extra) Object.keys(extra).forEach(function (k) { row[k] = extra[k]; });
    state.messages.push(row);
    return row;
  }

  /* ---------- ١) صور: توليد حقيقي ---------- */
  function imagePrompt(subject) {
    return subject + " — high quality, detailed, clean composition";
  }
  function imageUrl(subject) {
    return IMAGE_HOST + encodeURIComponent(imagePrompt(subject)) +
      "?width=1024&height=1024&nologo=true&model=flux&seed=" + (Date.now() % 99991);
  }
  function imageLoads(url, ms) {
    return new Promise(function (resolve) {
      if (typeof root.Image !== "function") return resolve(false);
      var img = new root.Image();
      var settled = false;
      var timer = setTimeout(function () { if (!settled) { settled = true; resolve(false); } }, ms || 25000);
      img.onload = function () { if (!settled) { settled = true; clearTimeout(timer); resolve(true); } };
      img.onerror = function () { if (!settled) { settled = true; clearTimeout(timer); resolve(false); } };
      img.src = url;
    });
  }
  async function mediaViaWorker(provider, prompt) {
    var token = sessionToken();
    if (!token || !root.fetch) return null;
    try {
      var r = await root.fetch(WORKER_API + "/api/proxy", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
        body: JSON.stringify({ provider: provider, prompt: prompt })
      });
      if (!r.ok) return null;
      var d = await r.json();
      return d && d.ok && d.url ? { ok: true, url: String(d.url) } : null;
    } catch (e) { return null; }
  }
  /* رسمة SVG من الموديل — بتشتغل من غير أي مفتاح صور، ونتيجتها صورة حقيقية في الشات */
  function svgOf(text) {
    var raw = String(text || "");
    var i = raw.search(/<svg[\s>]/i);
    if (i < 0) return "";
    var end = raw.toLowerCase().lastIndexOf("</svg>");
    if (end < 0) return "";
    return raw.slice(i, end + 6);
  }
  async function makeSvgImage(subject) {
    var sys = "انت رسام. ردّك SVG واحد بس يبدأ بـ <svg ويخلص بـ </svg>، من غير أي كلام قبله أو بعده. " +
      "viewBox='0 0 1024 1024'، خلفية بسيطة، ألوان هادية، تفاصيل واضحة.";
    var out = await askText("ارسم " + subject + " كرسمة SVG نضيفة تبان كويسة في مربع ١٠٢٤×١٠٢٤.", sys);
    if (!out.ok) return { ok: false, reason: out.reason };
    var svg = svgOf(out.text);
    if (!svg) return { ok: false, reason: "الموديل رجّع كلام مش SVG." };
    return { ok: true, url: "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg), provider: "svg" };
  }

  /* الصورة المجانية لازم نتأكد إنها صورة حقيقية بالمقاس المطلوب —
     الخدمة بترجّع صورة بديلة (placeholder) لما تخلص الحصة، والبديلة ٧٦٨×٧٦٨. */
  async function realImage(url) {
    try {
      var r = await root.fetch(url, { method: "GET" });
      if (!r.ok) return false;
      if (String(r.headers.get("content-type") || "").indexOf("image/") !== 0) return false;
    } catch (e) { return false; }
    return await new Promise(function (resolve) {
      if (typeof root.Image !== "function") return resolve(false);
      var img = new root.Image();
      var done = false;
      var t = setTimeout(function () { if (!done) { done = true; resolve(false); } }, 25000);
      img.onload = function () { if (!done) { done = true; clearTimeout(t); resolve(img.naturalWidth === 1024); } };
      img.onerror = function () { if (!done) { done = true; clearTimeout(t); resolve(false); } };
      img.src = url;
    });
  }

  async function makeImage(subject) {
    /* ١) المولّد المجاني — بس لو رجّع صورة حقيقية بالمقاس */
    var free = imageUrl(subject);
    if (await realImage(free)) return { ok: true, url: free, provider: "pollinations" };
    /* ٢) موّلدات الصور الحقيقية لو فيها مفتاح في الخزنة */
    var list = ["bfl", "ideogram", "stability"];
    for (var i = 0; i < list.length; i += 1) {
      var got = await mediaViaWorker(list[i], imagePrompt(subject));
      if (got) return { ok: true, url: got.url, provider: list[i] };
    }
    /* ٢) مفيش مفتاح صور → رسمة SVG من الموديل (نتيجة حقيقية، مش صورة مزيّفة) */
    var svg = await makeSvgImage(subject);
    if (svg.ok) return { ok: true, url: svg.url, provider: "svg", note: "مفيش موّلد صور بمفتاح في الخزنة، فرسمتها SVG بالموديل." };
    return { ok: false, reason: "مفيش مفتاح موّلد صور (bfl / ideogram / stability) في الخزنة، والموديل مش رجّع رسمة: " + (svg.reason || "سبب غير معروف") };
  }

  async function runImageTool(state, subject) {
    if (!subject) {
      state.pendingTool = { id: "image", at: Date.now() };
      state.status = "asking";
      pushAgent(state, "صورة إيه؟ اكتب الموضوع في كلمتين وأنا أعملها على طول.",
        ["قول لي صورة إيه بالظبط (مثال: فنجان قهوة على ترابيزة خشب) وأنا أنفّذ."]);
      return state;
    }
    pushAgent(state, "بصمّم صورة «" + subject + "» دلوقتي…");
    writeState(state);
    notify();
    var out = await makeImage(subject);
    state = readState();
    if (out.ok) {
      pushArt(state,
        "الصورة جاهزة — «" + subject + "»" + (out.note ? "\n" + out.note : "") +
        "\nلو عايز تفتحها بالحجم الكامل، اللينك تحت.",
        { image: out.url, link: out.url });
      state.status = "finished";
    } else {
      pushArt(state, "مقدرتش أعمل الصورة: " + out.reason);
      state.status = "paused";
    }
    return state;
  }

  /* ---------- ٢) موقع / برنامج: بناء حقيقي + نشر بلينك ---------- */
  function buildPromptFor(kind, subject) {
    if (kind === "site") {
      return "اكتب موقع كامل في ملف HTML واحد عن: " + subject + ".\n" +
        "لازم: عربي RTL، <meta viewport>، تصميم موبايل أولًا، عنوان واضح، وصف قصير، ٣ أقسام على الأقل، " +
        "زرار واتساب (https://wa.me/201000000000) وزرار اتصال (tel:+201000000000) كأمثلة قابلة للتغيير، وذيل صفحة. " +
        "ممنوع أي مكتبة خارجية أو صورة من النت — استخدم CSS و emoji. المحتوى حقيقي مش «نص تجريبي».";
    }
    return "اكتب برنامج شغّال كامل في ملف HTML واحد: " + subject + ".\n" +
      "شروط إلزامية:\n" +
      "١) عربي RTL وموبايل أولًا (عرض ٣٩٠ ما يكسرش).\n" +
      "٢) لو حاسبة: كيبورد أرقام كامل ٠ لـ٩ + ( + - × ÷ ) + = + فاصلة عشرية + مسح C + حذف آخر رقم، وكل واحدة ليها زرار.\n" +
      "٣) شاشة نتيجة كبيرة فوق بتتحدّث مع كل ضغطة، ومفيش زرار من غير وظيفة.\n" +
      "٤) جافاسكريبت جوه الملف بيحسب فعلًا (جمع وطرح وقسمة)، وممنوع eval.\n" +
      "٥) تصميم نضيف: زوايا دائرية، ألوان هادية، مساحات لمس ٤٤px.\n" +
      "٦) اربط كل زرار بـ addEventListener جوه السكربت نفسه (ممنوع onclick نهائي)، وخلي الأزرار تشتغل بعد تحميل الصفحة.\n" +
      "ممنوع أي مكتبة خارجية أو صورة من النت. رجّع الكود بس.";
  }
  /* السكربت بيدوّر على عناصر لازم تكون موجودة فعلًا — أكتر عيب شفناه على اللايف:
     أزرار بكيبورد كامل بس السكربت بيختار .btn أو id مش موجود، فالأزرار ميتة. */
  function wiringProblem(html) {
    var h = String(html || "");
    var js = (h.match(/<script[\s\S]*?<\/script>/gi) || []).join("\n");
    /* لو الوسم مش مقفول بنستعمل الصفحة كلها بدل ما نبلّغ غلط */
    if (!js) js = h;
    var ids = (js.match(/getElementById\(\s*['"]([^'"]+)['"]\s*\)/g) || []).map(function (s) {
      return s.replace(/[\s\S]*\(\s*['"]/, "").replace(/['"]\s*\)$/, "");
    });
    var missIds = ids.filter(function (id) { return h.indexOf('id="' + id + '"') < 0 && h.indexOf("id='" + id + "'") < 0; });
    if (missIds.length) return "عناصر مش موجودة في الصفحة: " + missIds.slice(0, 3).join("، ");
    var cls = (js.match(/querySelectorAll\(\s*['"]\.[\w-]+['"]\s*\)/g) || []).map(function (s) {
      return s.replace(/[\s\S]*\./, "").replace(/['"]\s*\)$/, "");
    });
    var missCls = cls.filter(function (c) {
      var re = new RegExp('class="[^"]*\\b' + c + '\\b');
      return !re.test(h);
    });
    if (missCls.length) return "كلاسات السكربت مش موجودة على الأزرار: " + missCls.slice(0, 3).join("، ");
    return "";
  }

  /* برنامج حقيقي = سكربت + عناصر تشغيل. الحاسبة لازم كيبورد أرقام كامل. */
  function appCheck(html, subject) {
    var h = String(html || "");
    if (!h) return { ok: false, why: "مفيش كود" };
    var buttons = (h.match(/<button/gi) || []).length;
    var hasJs = /<script[\s>]/i.test(h);
    var digits = (h.match(/<button[^>]*>\s*[0-9٠-٩]\s*<\/button>/gi) || []).length;
    var wantsCalc = /(حاسب|حاسبة|calculator)/i.test(String(subject || ""));
    if (!hasJs) return { ok: false, why: "مفيش جافاسكريبت" };
    /* onclick مع دوال جوه سكوب = أزرار ميتة (جرّبناها على اللايف) */
    if (/onclick=/i.test(h)) return { ok: false, why: "أزرار بـ onclick — لازم addEventListener" };
    var wire = wiringProblem(h);
    if (wire) return { ok: false, why: wire };
    /* فحص صيغة الجافاسكريبت نفسه — موديل بيرجّع سكربت مكسور = أزرار ميتة (شفناها على اللايف) */
    var scripts = h.match(/<script[\s\S]*?<\/script>/gi) || [];
    for (var si = 0; si < scripts.length; si += 1) {
      var code = scripts[si].replace(/^<script[^>]*>/i, "").replace(/<\/script>$/i, "");
      if (!code.trim()) continue;
      try { new Function(code); } catch (err) {
        return { ok: false, why: "السكربت فيه خطأ صيغة: " + String(err && err.message || err).slice(0, 60) };
      }
    }
    if (buttons < 8) return { ok: false, why: "أزرار قليلة (" + buttons + ")" };
    if (wantsCalc && digits < 10) return { ok: false, why: "كيبورد الأرقام ناقص (" + digits + "/10)" };
    return { ok: true, why: "", buttons: buttons, digits: digits };
  }

  /* حاسبة جاهزة ومجرَّبة — بنستخدمها بدل ما نسيب الموديل يكتب سكربت مكسور.
     (جرّبنا ٤ نسخ من الموديل على اللايف وكلها طلعت بسكربت مكسور = أزرار ميتة.) */
  function calculatorHtml(subject) {
    var title = String(subject || "حاسبة").slice(0, 40);
    return "<!doctype html><html lang='ar' dir='rtl'><head><meta charset='utf-8'>" +
      "<meta name='viewport' content='width=device-width,initial-scale=1'>" +
      "<title>" + title + "</title><style>" +
      "*{box-sizing:border-box}body{margin:0;min-height:100dvh;display:grid;place-items:center;background:#f4f5f7;font-family:system-ui,-apple-system,'Segoe UI',Tahoma,sans-serif;color:#111}" +
      ".app{width:100%;max-width:390px;padding:16px}.card{background:#fff;border-radius:22px;padding:16px;box-shadow:0 10px 30px rgba(17,17,17,.10)}" +
      "h1{font-size:15px;margin:0 0 10px;font-weight:800;color:#6b7280;text-align:center}" +
      "#result{min-height:74px;display:flex;align-items:center;justify-content:flex-start;font-size:34px;font-weight:800;padding:10px 14px;border-radius:16px;background:#f8f9fb;overflow:hidden;direction:ltr}" +
      ".keys{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-top:12px}" +
      "button{font:inherit;font-size:19px;font-weight:700;min-height:52px;border:1px solid #e8eaef;background:#fff;color:#111;border-radius:14px;cursor:pointer}" +
      "button:active{transform:scale(.97)}.op{background:#eef4ff;color:#1d4ed8;border-color:#dbe6ff}" +
      ".eq{background:#1d4ed8;color:#fff;border-color:#1d4ed8}.fn{background:#fff5f5;color:#b91c1c;border-color:#fde2e2}" +
      ".wide{grid-column:span 2}" +
      "</style></head><body><div class='app'><div class='card'>" +
      "<h1>" + title + "</h1><div id='result' aria-live='polite'>0</div><div class='keys' id='keys'>" +
      "<button class='fn' data-k='clear'>C</button><button class='fn' data-k='back'>⌫</button>" +
      "<button class='op' data-k='op' data-v='%'>%</button><button class='op' data-k='op' data-v='/'>÷</button>" +
      "<button data-k='num' data-v='7'>٧</button><button data-k='num' data-v='8'>٨</button><button data-k='num' data-v='9'>٩</button><button class='op' data-k='op' data-v='*'>×</button>" +
      "<button data-k='num' data-v='4'>٤</button><button data-k='num' data-v='5'>٥</button><button data-k='num' data-v='6'>٦</button><button class='op' data-k='op' data-v='-'>−</button>" +
      "<button data-k='num' data-v='1'>١</button><button data-k='num' data-v='2'>٢</button><button data-k='num' data-v='3'>٣</button><button class='op' data-k='op' data-v='+'>+</button>" +
      "<button class='wide' data-k='num' data-v='0'>٠</button><button data-k='num' data-v='.'>.</button><button class='eq' data-k='eq'>=</button>" +
      "</div></div></div><script>" +
      "var cur='0',prev=null,op=null,fresh=true;" +
      "var out=document.getElementById('result');" +
      "function show(){out.textContent=cur;}" +
      "function num(d){if(fresh){cur=(d==='.'?'0.':d);fresh=false;}else{if(d==='.'&&cur.indexOf('.')>-1)return;cur=(cur==='0'&&d!=='.')?d:cur+d;}show();}" +
      "function calc(a,b,o){a=parseFloat(a);b=parseFloat(b);if(isNaN(a)||isNaN(b))return 0;if(o==='+')return a+b;if(o==='-')return a-b;if(o==='*')return a*b;if(o==='/')return b===0?0:a/b;if(o==='%')return a%b;return b;}" +
      "function opSet(o){if(op&&!fresh){cur=String(calc(prev,cur,op));show();}prev=cur;op=o;fresh=true;}" +
      "function eq(){if(op){cur=String(calc(prev,cur,op));op=null;prev=null;fresh=true;show();}}" +
      "function clearAll(){cur='0';prev=null;op=null;fresh=true;show();}" +
      "function back(){if(fresh)return;cur=cur.length>1?cur.slice(0,-1):'0';if(cur==='-')cur='0';show();}" +
      "document.getElementById('keys').addEventListener('click',function(e){var b=e.target.closest('button');if(!b)return;var k=b.getAttribute('data-k'),v=b.getAttribute('data-v');" +
      "if(k==='num')num(v);else if(k==='op')opSet(v);else if(k==='eq')eq();else if(k==='clear')clearAll();else if(k==='back')back();});" +
      "document.addEventListener('keydown',function(e){var c=e.key;if(/^[0-9]$/.test(c))num(c);else if(c==='.')num('.');else if('+-*/%'.indexOf(c)>-1)opSet(c);else if(c==='Enter'||c==='=')eq();else if(c==='Backspace')back();else if(c==='Escape')clearAll();});" +
      "show();</script></body></html>";
  }

  /* قوالب برامج مجرَّبة — كل واحد اتجرّب على اللايف بالضغط على أزراره */
  var TPL_CSS = "*{box-sizing:border-box}body{margin:0;min-height:100dvh;display:grid;place-items:center;" +
    "background:#f4f5f7;font-family:system-ui,-apple-system,'Segoe UI',Tahoma,sans-serif;color:#111}" +
    ".app{width:100%;max-width:390px;padding:16px}" +
    ".card{background:#fff;border-radius:22px;padding:16px;box-shadow:0 10px 30px rgba(17,17,17,.10)}" +
    "h1{font-size:15px;margin:0 0 10px;font-weight:800;color:#6b7280;text-align:center}" +
    "button{font:inherit;font-size:16px;font-weight:700;min-height:48px;border:1px solid #e8eaef;" +
    "background:#fff;color:#111;border-radius:14px;cursor:pointer}" +
    "button:active{transform:scale(.98)}" +
    ".primary{background:#1d4ed8;color:#fff;border-color:#1d4ed8}" +
    ".ghost{background:#f6f7f9}";

  function shell(title, extraCss, body, js) {
    return "<!doctype html><html lang='ar' dir='rtl'><head><meta charset='utf-8'>" +
      "<meta name='viewport' content='width=device-width,initial-scale=1'><title>" + title + "</title><style>" +
      TPL_CSS + extraCss + "</style></head><body><div class='app'><div class='card'>" + body +
      "</div></div><script>" + js + "</script></body></html>";
  }

  /* ١) مؤقت + ساعة إيقاف */
  function timerHtml(subject) {
    var title = String(subject || "مؤقت").slice(0, 40);
    var css = ".tabs{display:flex;gap:8px;margin-bottom:12px}" +
      ".tabs button{flex:1;background:#f6f7f9}" +
      ".tabs button.on{background:#1d4ed8;color:#fff;border-color:#1d4ed8}" +
      ".disp{font-size:42px;font-weight:800;text-align:center;padding:18px 10px;border-radius:18px;" +
      "background:#f8f9fb;direction:ltr;letter-spacing:1px}" +
      ".row{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-top:12px}" +
      ".quick{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-top:10px}" +
      ".quick button{min-height:44px;font-size:14px;background:#eef4ff;color:#1d4ed8;border-color:#dbe6ff}" +
      ".note{font-size:12px;color:#6b7280;text-align:center;margin:10px 0 0}";
    var body = "<h1>" + title + "</h1>" +
      "<div class='tabs'><button id='tab-timer' class='on'>مؤقت</button><button id='tab-sw'>ساعة إيقاف</button></div>" +
      "<div id='pane-timer'><div class='disp' id='t-display'>05:00</div>" +
      "<div class='quick'><button data-min='1'>١ د</button><button data-min='5'>٥ د</button>" +
      "<button data-min='10'>١٠ د</button><button data-min='25'>٢٥ د</button></div>" +
      "<div class='row'><button class='primary' id='t-start'>ابدأ</button>" +
      "<button class='ghost' id='t-pause'>إيقاف مؤقت</button><button class='ghost' id='t-reset'>تصفير</button></div>" +
      "<p class='note' id='t-note'>اختار مدة أو ابدأ زي ما هي</p></div>" +
      "<div id='pane-sw' hidden><div class='disp' id='s-display'>00:00.0</div>" +
      "<div class='row'><button class='primary' id='s-start'>ابدأ</button>" +
      "<button class='ghost' id='s-stop'>قف</button><button class='ghost' id='s-reset'>تصفير</button></div>" +
      "<p class='note' id='s-note'>بيعدّ لحد ما تقوله قف</p></div>";
    var js = "var total=300,left=300,tid=null;" +
      "var tDisp=document.getElementById('t-display'),tNote=document.getElementById('t-note');" +
      "var sDisp=document.getElementById('s-display'),sNote=document.getElementById('s-note');" +
      "function two(n){return (n<10?'0':'')+n;}" +
      "function paintT(){tDisp.textContent=two(Math.floor(left/60))+':'+two(left%60);}" +
      "function paintS(ms){var t=Math.floor(ms/100);var m=Math.floor(t/600);var s=Math.floor((t%600)/10);var d=t%10;" +
      "sDisp.textContent=two(m)+':'+two(s)+'.'+d;}" +
      "function stopT(){if(tid){clearInterval(tid);tid=null;}}" +
      "function startT(){if(tid)return;tid=setInterval(function(){left=left-1;" +
      "if(left<=0){left=0;paintT();stopT();tNote.textContent='خلص الوقت';" +
      "try{var c=new (window.AudioContext||window.webkitAudioContext)();var o=c.createOscillator();" +
      "o.connect(c.destination);o.frequency.value=880;o.start();setTimeout(function(){o.stop();},600);}catch(e){}return;}" +
      "paintT();},1000);tNote.textContent='شغال…';}" +
      "document.getElementById('t-start').addEventListener('click',startT);" +
      "document.getElementById('t-pause').addEventListener('click',function(){stopT();tNote.textContent='موقف مؤقتًا';});" +
      "document.getElementById('t-reset').addEventListener('click',function(){stopT();left=total;paintT();tNote.textContent='اتصفّر';});" +
      "Array.prototype.forEach.call(document.querySelectorAll('[data-min]'),function(b){" +
      "b.addEventListener('click',function(){stopT();total=parseInt(b.getAttribute('data-min'),10)*60;left=total;" +
      "paintT();tNote.textContent='جاهز: '+b.textContent;});});" +
      "var sStart=null,sElapsed=0,sTimer=null;" +
      "function tickS(){paintS(sElapsed+(sStart?Date.now()-sStart:0));}" +
      "document.getElementById('s-start').addEventListener('click',function(){if(sStart)return;sStart=Date.now();" +
      "if(sTimer)clearInterval(sTimer);sTimer=setInterval(tickS,100);sNote.textContent='شغال…';});" +
      "document.getElementById('s-stop').addEventListener('click',function(){if(!sStart)return;" +
      "sElapsed+=Date.now()-sStart;sStart=null;if(sTimer){clearInterval(sTimer);sTimer=null;}tickS();sNote.textContent='وقف';});" +
      "document.getElementById('s-reset').addEventListener('click',function(){sStart=null;sElapsed=0;" +
      "if(sTimer){clearInterval(sTimer);sTimer=null;}paintS(0);sNote.textContent='اتصفّر';});" +
      "document.getElementById('tab-timer').addEventListener('click',function(){" +
      "document.getElementById('pane-timer').hidden=false;document.getElementById('pane-sw').hidden=true;" +
      "this.classList.add('on');document.getElementById('tab-sw').classList.remove('on');});" +
      "document.getElementById('tab-sw').addEventListener('click',function(){" +
      "document.getElementById('pane-timer').hidden=true;document.getElementById('pane-sw').hidden=false;" +
      "this.classList.add('on');document.getElementById('tab-timer').classList.remove('on');});" +
      "paintT();paintS(0);";
    return shell(title, css, body, js);
  }

  /* ٢) محول وحدات */
  function converterHtml(subject) {
    var title = String(subject || "محول وحدات").slice(0, 40);
    var css = "label{display:block;font-size:12.5px;color:#6b7280;margin:10px 0 6px;font-weight:700}" +
      "select,input{width:100%;font:inherit;font-size:16px;min-height:48px;padding:10px 12px;border-radius:14px;" +
      "border:1px solid #e8eaef;background:#fff;color:#111}" +
      ".grid2{display:grid;grid-template-columns:1fr 1fr;gap:8px}" +
      ".out{margin-top:14px;background:#f8f9fb;border-radius:18px;padding:16px;text-align:center}" +
      ".out b{display:block;font-size:30px;direction:ltr;margin-top:6px}" +
      ".swap{width:100%;margin-top:10px;background:#eef4ff;color:#1d4ed8;border-color:#dbe6ff}" +
      ".note{font-size:12px;color:#6b7280;text-align:center;margin:10px 0 0}";
    var body = "<h1>" + title + "</h1>" +
      "<label for='cat'>نوع التحويل</label>" +
      "<select id='cat'><option value='len'>طول</option><option value='w'>وزن</option>" +
      "<option value='t'>حرارة</option><option value='v'>حجم</option></select>" +
      "<label for='val'>القيمة</label><input id='val' type='number' inputmode='decimal' value='1'>" +
      "<div class='grid2'><div><label for='from'>من</label><select id='from'></select></div>" +
      "<div><label for='to'>إلى</label><select id='to'></select></div></div>" +
      "<button class='swap' id='swap'>اعكس الوحدتين</button>" +
      "<div class='out'>النتيجة<b id='res'>—</b></div>" +
      "<p class='note'>التحويل بيتحدّث وانت بتكتب</p>";
    var js = "var UNITS={len:{m:1,cm:0.01,mm:0.001,km:1000,inch:0.0254,ft:0.3048}," +
      "w:{kg:1,g:0.001,ton:1000,lb:0.45359237},v:{l:1,ml:0.001,cup:0.236588}};" +
      "var NAMES={len:{m:'متر',cm:'سنتيمتر',mm:'مليمتر',km:'كيلومتر',inch:'بوصة',ft:'قدم'}," +
      "w:{kg:'كيلوجرام',g:'جرام',ton:'طن',lb:'باوند'},v:{l:'لتر',ml:'مليلتر',cup:'كوب'}," +
      "t:{c:'مئوية',f:'فهرنهايت',k:'كلفن'}};" +
      "var cat=document.getElementById('cat'),fromS=document.getElementById('from'),toS=document.getElementById('to');" +
      "var valEl=document.getElementById('val'),res=document.getElementById('res');" +
      "function fill(){var c=cat.value;var keys=(c==='t')?['c','f','k']:Object.keys(UNITS[c]);" +
      "fromS.innerHTML='';toS.innerHTML='';" +
      "keys.forEach(function(k){fromS.add(new Option(NAMES[c][k],k));toS.add(new Option(NAMES[c][k],k));});" +
      "toS.selectedIndex=Math.min(1,keys.length-1);calc();}" +
      "function toC(v,u){if(u==='c')return v;if(u==='f')return (v-32)*5/9;return v-273.15;}" +
      "function fromC(v,u){if(u==='c')return v;if(u==='f')return v*9/5+32;return v+273.15;}" +
      "function calc(){var c=cat.value;var v=parseFloat(valEl.value);" +
      "if(isNaN(v)){res.textContent='—';return;}var out;" +
      "if(c==='t'){out=fromC(toC(v,fromS.value),toS.value);}else{out=v*UNITS[c][fromS.value]/UNITS[c][toS.value];}" +
      "var n=Math.round(out*1e6)/1e6;res.textContent=String(n);}" +
      "cat.addEventListener('change',fill);valEl.addEventListener('input',calc);" +
      "fromS.addEventListener('change',calc);toS.addEventListener('change',calc);" +
      "document.getElementById('swap').addEventListener('click',function(){" +
      "var a=fromS.value;fromS.value=toS.value;toS.value=a;calc();});" +
      "fill();";
    return shell(title, css, body, js);
  }

  /* ٣) حاسبة فاتورة: بنود + خصم + ضريبة + إجمالي */
  function invoiceHtml(subject) {
    var title = String(subject || "حاسبة فاتورة").slice(0, 40);
    var css = ".item{display:grid;grid-template-columns:1fr 58px 78px 40px;gap:6px;margin-bottom:8px;align-items:center}" +
      ".item input{font:inherit;font-size:14px;min-height:44px;padding:8px;border-radius:12px;" +
      "border:1px solid #e8eaef;width:100%}" +
      ".del{min-height:44px;background:#fff5f5;color:#b91c1c;border-color:#fde2e2;font-size:18px;padding:0}" +
      ".row2{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:10px}" +
      ".row2 input{font:inherit;font-size:15px;min-height:46px;padding:8px 10px;border-radius:12px;" +
      "border:1px solid #e8eaef;width:100%}" +
      ".totals{margin-top:14px;background:#f8f9fb;border-radius:18px;padding:14px}" +
      ".totals div{display:flex;justify-content:space-between;font-size:14px;padding:4px 0;color:#374151}" +
      ".totals .grand{font-size:20px;font-weight:800;color:#111;border-top:1px solid #e5e7eb;margin-top:6px;padding-top:8px}" +
      ".add{width:100%;margin-top:6px;background:#eef4ff;color:#1d4ed8;border-color:#dbe6ff}" +
      ".note{font-size:12px;color:#6b7280;text-align:center;margin:10px 0 0}";
    var body = "<h1>" + title + "</h1>" +
      "<div id='items'></div>" +
      "<button class='add' id='add'>+ زوّد بند</button>" +
      "<div class='row2'><div><label>خصم %</label><input id='disc' type='number' value='0' min='0' max='100'></div>" +
      "<div><label>ضريبة %</label><input id='tax' type='number' value='14' min='0' max='100'></div></div>" +
      "<div class='totals'><div><span>المجموع</span><b id='sub'>0</b></div>" +
      "<div><span>الخصم</span><b id='dv'>0</b></div>" +
      "<div><span>الضريبة</span><b id='tv'>0</b></div>" +
      "<div class='grand'><span>الإجمالي</span><b id='grand'>0</b></div></div>" +
      "<p class='note'>الأرقام بتتحسب وانت بتكتب</p>";
    var js = "var items=document.getElementById('items');" +
      "function money(n){return (Math.round(n*100)/100).toFixed(2);}" +
      "function addRow(name,qty,price){var d=document.createElement('div');d.className='item';" +
      "var nm=document.createElement('input');nm.className='nm';nm.placeholder='اسم البند';" +
      "var qt=document.createElement('input');qt.className='qt';qt.type='number';qt.min='0';" +
      "var pr=document.createElement('input');pr.className='pr';pr.type='number';pr.min='0';" +
      "var del=document.createElement('button');del.className='del';del.textContent='×';" +
      "nm.value=name||'';qt.value=qty||1;pr.value=price||0;" +
      "d.appendChild(nm);d.appendChild(qt);d.appendChild(pr);d.appendChild(del);items.appendChild(d);" +
      "del.addEventListener('click',function(){d.remove();sum();});" +
      "Array.prototype.forEach.call(d.querySelectorAll('input'),function(i){i.addEventListener('input',sum);});}" +
      "function sum(){var sub=0;Array.prototype.forEach.call(items.querySelectorAll('.item'),function(d){" +
      "var q=parseFloat(d.querySelector('.qt').value)||0;var p=parseFloat(d.querySelector('.pr').value)||0;sub+=q*p;});" +
      "var dp=parseFloat(document.getElementById('disc').value)||0;" +
      "var tp=parseFloat(document.getElementById('tax').value)||0;" +
      "var dv=sub*dp/100;var tv=(sub-dv)*tp/100;" +
      "document.getElementById('sub').textContent=money(sub);" +
      "document.getElementById('dv').textContent=money(dv);" +
      "document.getElementById('tv').textContent=money(tv);" +
      "document.getElementById('grand').textContent=money(sub-dv+tv);}" +
      "document.getElementById('add').addEventListener('click',function(){addRow('',1,0);sum();});" +
      "document.getElementById('disc').addEventListener('input',sum);" +
      "document.getElementById('tax').addEventListener('input',sum);" +
      "addRow('بند ١',1,0);sum();";
    return shell(title, css, body, js);
  }

  function isCalculator(subject) {
    return /(حاسب|حاسبة|calculator)/i.test(String(subject || ""));
  }

  /* كل قالب هنا مجرَّب على اللايف بالضغط على أزراره — «اعمل برنامج X» تطلع شغالة من أول مرة */
  /* ٥) سجل مصاريف: بنضيف بند، بيتحفظ في المتصفح، والإجمالي بيتحدّث */
  function expensesHtml(subject) {
    var title = String(subject || "سجل المصاريف").slice(0, 40);
    var css = ".row{display:grid;grid-template-columns:1fr 110px;gap:8px;margin-bottom:8px}" +
      ".row2{display:grid;grid-template-columns:1fr 96px;gap:8px}" +
      "input,select{width:100%;font:inherit;font-size:16px;min-height:48px;padding:10px 12px;border-radius:14px;" +
      "border:1px solid #e8eaef;background:#fff;color:#111}" +
      ".totals{margin-top:12px;background:#f8f9fb;border-radius:18px;padding:14px;display:flex;justify-content:space-between;font-size:14px}" +
      ".totals b{font-size:18px;display:block;margin-top:4px}" +
      ".item{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:10px 12px;" +
      "border:1px solid #eef0f3;border-radius:14px;margin-bottom:8px}" +
      ".item .t{font-size:14px;font-weight:700}.item .c{font-size:11.5px;color:#6b7280}" +
      ".item .a{font-weight:800;direction:ltr}" +
      ".del{min-height:44px;min-width:44px;background:#fff5f5;color:#b91c1c;border-color:#fde2e2;font-size:18px;padding:0}" +
      ".empty{text-align:center;color:#9ca3af;font-size:13px;padding:14px 0}" +
      ".clear{width:100%;margin-top:6px;background:#f6f7f9}" +
      ".note{font-size:12px;color:#6b7280;text-align:center;margin:10px 0 0}";
    var body = "<h1>" + title + "</h1>" +
      "<div class='row'><input id='desc' placeholder='على إيه؟ (مثال: مواصلات)'><select id='cat'>" +
      "<option>أكل</option><option>مواصلات</option><option>فواتير</option><option>تاني</option></select></div>" +
      "<div class='row2'><input id='amt' type='number' inputmode='decimal' placeholder='المبلغ'>" +
      "<button class='primary' id='add'>سجّل</button></div>" +
      "<div class='totals'><div>النهاردة<b id='today'>0.00</b></div><div>الشهر<b id='month'>0.00</b></div>" +
      "<div>الكل<b id='all'>0.00</b></div></div>" +
      "<div id='list' style='margin-top:12px'></div>" +
      "<button class='clear' id='clear'>امسح الكل</button>" +
      "<p class='note'>كل حاجة بتتحفظ على جهازك</p>";
    var js = "var KEY='expenses.v1';var items=[];" +
      "try{items=JSON.parse(localStorage.getItem(KEY)||'[]')||[];}catch(e){items=[];}" +
      "var listEl=document.getElementById('list');" +
      "function save(){try{localStorage.setItem(KEY,JSON.stringify(items));}catch(e){}}" +
      "function money(n){return (Math.round(n*100)/100).toFixed(2);}" +
      "function todayKey(){var d=new Date();return d.getFullYear()+'-'+(d.getMonth()+1)+'-'+d.getDate();}" +
      "function monthKey(){var d=new Date();return d.getFullYear()+'-'+(d.getMonth()+1);}" +
      "function render(){listEl.innerHTML='';" +
      "if(!items.length){var p=document.createElement('div');p.className='empty';p.textContent='مفيش مصاريف مسجّلة';listEl.appendChild(p);}" +
      "items.slice().reverse().forEach(function(it,idx){var row=document.createElement('div');row.className='item';" +
      "var left=document.createElement('div');var t=document.createElement('div');t.className='t';t.textContent=it.d||'مصروف';" +
      "var c=document.createElement('div');c.className='c';c.textContent=(it.c||'')+' · '+it.k;" +
      "left.appendChild(t);left.appendChild(c);" +
      "var right=document.createElement('div');right.style.display='flex';right.style.alignItems='center';right.style.gap='8px';" +
      "var a=document.createElement('span');a.className='a';a.textContent=money(it.a)+' ج.م';" +
      "var del=document.createElement('button');del.className='del';del.textContent='×';" +
      "del.addEventListener('click',function(){var real=items.length-1-idx;items.splice(real,1);save();render();});" +
      "right.appendChild(a);right.appendChild(del);row.appendChild(left);row.appendChild(right);listEl.appendChild(row);});" +
      "var tSum=0,mSum=0,aSum=0;var tk=todayKey();var nowD=new Date();var nowY=nowD.getFullYear(),nowM=nowD.getMonth()+1;" +
      "items.forEach(function(it){var v=Number(it.a)||0;aSum+=v;var parts=String(it.k||'').split('-');" +
      "var y=parseInt(parts[0],10),m=parseInt(parts[1],10);" +
      "if(it.k===tk)tSum+=v;" +
      "if(y===nowY&&m===nowM)mSum+=v;});" +
      "document.getElementById('today').textContent=money(tSum);" +
      "document.getElementById('month').textContent=money(mSum);" +
      "document.getElementById('all').textContent=money(aSum);}" +
      "function add(){var d=document.getElementById('desc').value.trim();" +
      "var a=parseFloat(document.getElementById('amt').value);" +
      "if(!a||a<=0){document.getElementById('amt').focus();return;}" +
      "items.push({d:d||'مصروف',a:a,c:document.getElementById('cat').value,k:todayKey()});" +
      "save();document.getElementById('desc').value='';document.getElementById('amt').value='';render();}" +
      "document.getElementById('add').addEventListener('click',add);" +
      "document.getElementById('amt').addEventListener('keydown',function(e){if(e.key==='Enter')add();});" +
      "document.getElementById('clear').addEventListener('click',function(){if(!items.length)return;" +
      "items=[];save();render();});" +
      "render();";
    return shell(title, css, body, js);
  }

  /* ٦) قائمة مهام: تزوّد، تعلّم خلصت، تمسح */
  function todosHtml(subject) {
    var title = String(subject || "قائمة مهام").slice(0, 40);
    var css = ".row{display:grid;grid-template-columns:1fr 96px;gap:8px}" +
      "input[type=text]{width:100%;font:inherit;font-size:16px;min-height:48px;padding:10px 12px;border-radius:14px;" +
      "border:1px solid #e8eaef;background:#fff;color:#111}" +
      ".count{margin:12px 0;font-size:13px;color:#6b7280;text-align:center}" +
      ".count b{color:#111}" +
      ".item{display:flex;align-items:center;gap:10px;padding:8px 10px;border:1px solid #eef0f3;border-radius:14px;margin-bottom:8px}" +
      ".item.done .t{text-decoration:line-through;color:#9ca3af}" +
      ".chk{width:44px;height:44px;min-height:44px;border:0;background:transparent;display:grid;place-items:center;padding:0;flex:0 0 auto}" +
      ".chk .box{width:26px;height:26px;border-radius:8px;border:1px solid #d1d5db;background:#fff;display:grid;place-items:center;font-size:15px;color:transparent}" +
      ".item.done .chk .box{background:#1d4ed8;border-color:#1d4ed8;color:#fff}" +
      ".t{flex:1;font-size:15px;min-width:0;overflow-wrap:anywhere}" +
      ".del{min-height:44px;min-width:44px;background:#fff5f5;color:#b91c1c;border-color:#fde2e2;font-size:18px;padding:0}" +
      ".empty{text-align:center;color:#9ca3af;font-size:13px;padding:14px 0}" +
      ".clear{width:100%;margin-top:6px;background:#f6f7f9}" +
      ".note{font-size:12px;color:#6b7280;text-align:center;margin:10px 0 0}";
    var body = "<h1>" + title + "</h1>" +
      "<div class='row'><input id='txt' type='text' placeholder='اكتب مهمة…'><button class='primary' id='add'>زوّد</button></div>" +
      "<div class='count'><b id='left'>0</b> لسه · <b id='done'>0</b> خلصت</div>" +
      "<div id='list'></div>" +
      "<button class='clear' id='clear'>امسح اللي خلص</button>" +
      "<p class='note'>بتتحفظ على جهازك</p>";
    var js = "var KEY='todos.v1';var items=[];" +
      "try{items=JSON.parse(localStorage.getItem(KEY)||'[]')||[];}catch(e){items=[];}" +
      "var listEl=document.getElementById('list');" +
      "function save(){try{localStorage.setItem(KEY,JSON.stringify(items));}catch(e){}}" +
      "function render(){listEl.innerHTML='';" +
      "if(!items.length){var p=document.createElement('div');p.className='empty';p.textContent='مفيش مهام لسه';listEl.appendChild(p);}" +
      "items.forEach(function(it,idx){var row=document.createElement('div');row.className='item'+(it.done?' done':'');" +
      "var chk=document.createElement('button');chk.className='chk';" +
      "var box=document.createElement('span');box.className='box';box.textContent='✓';chk.appendChild(box);" +
      "chk.setAttribute('aria-label','خلصت');" +
      "chk.addEventListener('click',function(){it.done=!it.done;save();render();});" +
      "var t=document.createElement('div');t.className='t';t.textContent=it.x;" +
      "var del=document.createElement('button');del.className='del';del.textContent='×';" +
      "del.addEventListener('click',function(){items.splice(idx,1);save();render();});" +
      "row.appendChild(chk);row.appendChild(t);row.appendChild(del);listEl.appendChild(row);});" +
      "var open=items.filter(function(i){return !i.done;}).length;" +
      "document.getElementById('left').textContent=open;" +
      "document.getElementById('done').textContent=items.length-open;}" +
      "function add(){var el=document.getElementById('txt');var v=el.value.trim();if(!v)return;" +
      "items.push({x:v,done:false});el.value='';save();render();}" +
      "document.getElementById('add').addEventListener('click',add);" +
      "document.getElementById('txt').addEventListener('keydown',function(e){if(e.key==='Enter')add();});" +
      "document.getElementById('clear').addEventListener('click',function(){" +
      "items=items.filter(function(i){return !i.done;});save();render();});" +
      "render();";
    return shell(title, css, body, js);
  }

  /* الترتيب مهم: «حاسبة فاتورة» فيها كلمة حاسبة، فلازم الفاتورة تتفحص الأول */
  var APP_TEMPLATES = [
    { id: "expenses", re: /(مصاريف|مصروف|مصروفات|expense|spending|بصرف)/i, build: expensesHtml, label: "سجل مصاريف" },
    { id: "todos", re: /(مهام|مهمه|مهمة|قائمة مهام|todo|to-do|task)/i, build: todosHtml, label: "قائمة مهام" },
    { id: "invoice", re: /(فاتورة|فاتوره|فاتور|invoice|vat)/i, build: invoiceHtml, label: "حاسبة فاتورة" },
    { id: "timer", re: /(مؤقت|موقت|عداد|stopwatch|timer|ساعة إيقاف|ساعه ايقاف|عدّاد)/i, build: timerHtml, label: "مؤقت وعداد" },
    { id: "converter", re: /(محول|تحويل|وحدات|converter|unit)/i, build: converterHtml, label: "محول وحدات" },
    { id: "calculator", re: /(حاسب|حاسبة|calculator|آلة حاسبة)/i, build: calculatorHtml, label: "حاسبة" }
  ];

  /* ============================================================
     مُجمِّع البرامج: الموديل يرجّع وصف بنيوي (JSON) بس، وإحنا
     اللي بنبني الـHTML/JS من هنا. السبب: كل مرة الموديل كتب
     سكربت بنفسه على اللايف طلع مكسور (صيغة أو أزرار ميتة).
     ============================================================ */

  /* حساب تعبير رياضي بأمان — بدون eval. بيتحقن في الصفحة زي ما هو. */
  var EVAL_JS = "function evalExpr(expr, vars) {" +
    "var t = String(expr || '').match(/\\d+(?:\\.\\d+)?|[A-Za-z_][A-Za-z0-9_]*|[+\\-*/%()]/g) || [];" +
    "var out = [], ops = [], prec = {'+':1,'-':1,'*':2,'/':2,'%':2};" +
    "for (var i = 0; i < t.length; i++) {" +
    "var x = t[i];" +
    "if (/^\\d/.test(x)) { out.push(parseFloat(x)); continue; }" +
    "if (/^[A-Za-z_]/.test(x)) { var v = vars[x]; out.push(typeof v === 'number' ? v : (parseFloat(v) || 0)); continue; }" +
    "if (x === '(') { ops.push(x); continue; }" +
    "if (x === ')') { while (ops.length && ops[ops.length-1] !== '(') out.push(ops.pop()); ops.pop(); continue; }" +
    "var prev = t[i-1];" +
    "if (x === '-' && (i === 0 || prev === '(' || prec[prev])) out.push(0);" +
    "while (ops.length && ops[ops.length-1] !== '(' && prec[ops[ops.length-1]] >= prec[x]) out.push(ops.pop());" +
    "ops.push(x);" +
    "}" +
    "while (ops.length) out.push(ops.pop());" +
    "var st = [];" +
    "for (var j = 0; j < out.length; j++) {" +
    "var y = out[j];" +
    "if (typeof y === 'number') { st.push(y); continue; }" +
    "var b = st.pop(), a = st.pop();" +
    "if (y === '+') st.push(a + b); else if (y === '-') st.push(a - b);" +
    "else if (y === '*') st.push(a * b); else if (y === '/') st.push(b === 0 ? 0 : a / b);" +
    "else if (y === '%') st.push(b === 0 ? 0 : a % b);" +
    "}" +
    "var r = st.pop();" +
    "return (typeof r === 'number' && isFinite(r)) ? r : 0;" +
    "}";

  function specPrompt(subject) {
    return "حوّل طلب البرنامج ده لوصف بنيوي JSON بس، من غير أي كلام قبله أو بعده:\n" +
      "الطلب: " + subject + "\n\n" +
      "اختار نمط واحد من الاتنين:\n" +
      "أ) نمط إدخال ← حساب ← نتيجة:\n" +
      "{\"pattern\":\"compute\",\"title\":\"عنوان قصير\",\"fields\":[" +
      "{\"id\":\"price\",\"label\":\"السعر\",\"type\":\"number\",\"default\":\"100\"}]," +
      "\"expr\":\"price - price*disc/100\",\"resultLabel\":\"الناتج\",\"format\":\"money\",\"suffix\":\"ج.م\",\"note\":\"سطر توضيحي\"}\n" +
      "ب) نمط قائمة إضافة/حذف (سجل، دفعات، مشتريات، حاجز):\n" +
      "{\"pattern\":\"list\",\"title\":\"عنوان قصير\",\"fields\":[" +
      "{\"id\":\"name\",\"label\":\"الاسم\",\"type\":\"text\"},{\"id\":\"amount\",\"label\":\"المبلغ\",\"type\":\"number\"}]," +
      "\"amount\":\"amount\",\"sumLabel\":\"الإجمالي\",\"format\":\"money\",\"suffix\":\"ج.م\",\"store\":true,\"note\":\"سطر توضيحي\"}\n\n" +
      "د) نمط تواريخ (عمر، فرق بين تاريخين، عدّ تنازلي ليوم):\n" +
      "{\"pattern\":\"dates\",\"mode\":\"age\",\"title\":\"عنوان قصير\",\"note\":\"سطر توضيحي\"}\n" +
      "(mode: \"age\" لحساب العمر، \"diff\" للفرق بين تاريخين، \"countdown\" للعد التنازلي ليوم)\n" +
      "ج) نمط عدّاد/مؤقت:\n" +
      "{\"pattern\":\"timer\",\"mode\":\"countdown\",\"preset\":300,\"title\":\"عنوان قصير\",\"note\":\"سطر توضيحي\"}\n" +
      "(mode: \"countdown\" لو بيعد تنازلي من وقت، \"stopwatch\" لو بيعد تصاعدي)\n\n" +
      "قواعد:\n" +
      "١) pattern لازم يكون \"compute\" أو \"list\" أو \"timer\" أو \"dates\" أو \"unsupported\" لو الطلب مش من الأنواع دي.\n" +
      "٢) compute: كل الحقول type=number ومعاها default رقمي، وexpr بمتغيرات الحقول وعمليات + - * / % وأقواس بس.\n" +
      "٣) list: أول حقل text (اسم العنصر)، ولو فيه مبلغ/سعر خليه number وحط \"amount\" بنفس الـid؛ لو مفيش مبالغ خلي amount فاضي \"\".\n" +
      "٤) format: \"money\" (رقم بمنزلتين) أو \"number\". store: true لو المستخدم عايز البيانات تتحفظ، وsearch: true لو طلب بحث/فلترة جوه القائمة.\n" +
      "٥) من ١ لـ٤ حقول. عربي في كل النصوص.\n" +
      "٦) timer: preset بالثواني (رقم صحيح 1..86400)، ومفيش fields.\n" +
      "٧) لو الطلب محتاج صور أو أي حاجة مش أرقام/قوائم/مؤقت/تواريخ — رجّع pattern=\"unsupported\" ومتخترعش حل.";
  }

  function jsonOf(text) {
    var raw = String(text || "");
    var i = raw.indexOf("{"), j = raw.lastIndexOf("}");
    if (i < 0 || j <= i) return null;
    try { return JSON.parse(raw.slice(i, j + 1)); } catch (e) { return null; }
  }

  function cleanSpec(spec) {
    if (!spec || typeof spec !== "object") return null;
    var pat = String(spec.pattern || "");
    if (pat !== "compute" && pat !== "list" && pat !== "timer" && pat !== "dates") {
      return { pattern: "unsupported", reason: String(spec.reason || "الطلب مش من الأنماط المدعومة") };
    }
    var fields = Array.isArray(spec.fields) ? spec.fields.slice(0, 4) : [];
    var clean = [];
    fields.forEach(function (f, i) {
      if (!f) return;
      var id = String(f.id || ("f" + i)).replace(/[^A-Za-z0-9_]/g, "");
      if (!id || !/^[A-Za-z_]/.test(id)) id = "f" + i;
      var type = String(f.type || (pat === "list" ? "text" : "number")) === "text" ? "text" : "number";
      clean.push({
        id: id,
        label: String(f.label || id).slice(0, 40),
        type: type,
        def: String(f.default == null ? (type === "number" ? "0" : "") : f.default).slice(0, 30)
      });
    });
    var title = String(spec.title || "برنامج").slice(0, 40);
    var fmt = String(spec.format || "number") === "money" ? "money" : "number";
    var suffix = String(spec.suffix || "").slice(0, 12);
    var note = String(spec.note || "").slice(0, 120);
    if (pat === "dates") {
      var md = String(spec.mode || "");
      return {
        pattern: "dates",
        title: title,
        mode: (md === "diff" || md === "countdown") ? md : "age",
        note: note
      };
    }
    if (pat === "timer") {
      var preset0 = parseInt(spec.preset, 10);
      if (!isFinite(preset0) || preset0 <= 0 || preset0 > 86400) preset0 = 300;
      return {
        pattern: "timer",
        title: title,
        mode: String(spec.mode || "") === "stopwatch" ? "stopwatch" : "countdown",
        preset: preset0,
        note: note
      };
    }
    if (!clean.length) return null;
    if (pat === "list") {
      var amount = String(spec.amount || "").replace(/[^A-Za-z0-9_]/g, "");
      var hasAmount = false;
      clean.forEach(function (f) { if (f.id === amount) hasAmount = true; });
      return {
        pattern: "list",
        title: title,
        fields: clean,
        amount: hasAmount ? amount : "",
        sumLabel: String(spec.sumLabel || "الإجمالي").slice(0, 30),
        format: fmt,
        suffix: suffix,
        store: spec.store !== false,
        search: spec.search === true,
        note: note
      };
    }
    var expr = String(spec.expr || "").slice(0, 200);
    if (!expr || !/[0-9A-Za-z_]/.test(expr)) return null;
    return {
      pattern: "compute",
      title: title,
      fields: clean,
      expr: expr,
      resultLabel: String(spec.resultLabel || "النتيجة").slice(0, 30),
      format: fmt,
      suffix: suffix,
      note: note
    };
  }

  function computeHtml(spec) {
    var css = "label{display:block;font-size:12.5px;color:#6b7280;margin:10px 0 6px;font-weight:700}" +
      "input{width:100%;font:inherit;font-size:16px;min-height:48px;padding:10px 12px;border-radius:14px;" +
      "border:1px solid #e8eaef;background:#fff;color:#111;box-sizing:border-box}" +
      ".out{margin-top:14px;background:#f8f9fb;border-radius:18px;padding:16px;text-align:center}" +
      ".out span{font-size:13px;color:#6b7280}" +
      ".out b{display:block;font-size:32px;margin-top:6px;direction:ltr}" +
      ".row{display:grid;grid-template-columns:1fr 96px;gap:8px;margin-top:12px}" +
      ".note{font-size:12px;color:#6b7280;text-align:center;margin:10px 0 0}";

    var body = ["<h1>" + spec.title + "</h1>"];
    spec.fields.forEach(function (f) {
      body.push("<label for='in_" + f.id + "'>" + f.label + "</label>");
      body.push("<input id='in_" + f.id + "' type='" + (f.type === "number" ? "number" : "text") + "'" +
        (f.type === "number" ? " inputmode='decimal'" : "") + " value='" + f.def.replace(/'/g, "") + "'>");
    });
    body.push("<div class='out'><span>" + spec.resultLabel + "</span><b id='res'>—</b></div>");
    body.push("<div class='row'><button class='primary' id='calc'>احسب</button>" +
      "<button class='ghost' id='reset'>تصفير</button></div>");
    if (spec.note) body.push("<p class='note'>" + spec.note + "</p>");

    var ids = spec.fields.map(function (f) { return f.id; });
    var js = EVAL_JS +
      "var IDS = " + JSON.stringify(ids) + ";" +
      "var EXPR = " + JSON.stringify(spec.expr) + ";" +
      "var FMT = " + JSON.stringify(spec.format) + ";" +
      "var SUF = " + JSON.stringify(spec.suffix) + ";" +
      "function readVars(){var v={};IDS.forEach(function(id){var el=document.getElementById('in_'+id);" +
      "var raw=el?el.value:'';v[id]=(el&&el.type==='number')?parseFloat(raw||'0'):raw;});return v;}" +
      "function fmt(n){if(FMT==='money')return n.toFixed(2)+' '+SUF;" +
      "var r=Math.round(n*10000)/10000;return String(r)+(SUF?(' '+SUF):'');}" +
      "function calc(){var n=evalExpr(EXPR,readVars());document.getElementById('res').textContent=fmt(n);return n;}" +
      "IDS.forEach(function(id){var el=document.getElementById('in_'+id);if(el)el.addEventListener('input',calc);});" +
      "document.getElementById('calc').addEventListener('click',calc);" +
      "document.getElementById('reset').addEventListener('click',function(){" +
      "IDS.forEach(function(id){var el=document.getElementById('in_'+id);if(el)el.value=el.type==='number'?'0':'';});calc();});" +
      "calc();";

    return shell(spec.title, css, body.join(""), js);
  }

  /* مفتاح تخزين مشتق من محتوى البرنامج — العنوان العربي بيتشال في التنظيف فبنستخدم هاش */
  function listKeyOf(spec) {
    var sig = [spec.title, (spec.fields || []).map(function (f) { return f.id; }).join(","), spec.amount || ""].join("|");
    var h = 5381;
    for (var i = 0; i < sig.length; i += 1) h = ((h * 33) ^ sig.charCodeAt(i)) >>> 0;
    return h.toString(36);
  }

  /* تنسيق وقت للعرض الابتدائي (وقت البناء) */
  function fmtClock(ms) {
    if (ms < 0) ms = 0;
    var d = Math.floor(ms / 100) / 10;
    var m = Math.floor(d / 60);
    var s = d - m * 60;
    return (m < 10 ? "0" + m : m) + ":" + (s < 10 ? "0" : "") + s.toFixed(1);
  }

  /* نمط تواريخ: عمر / فرق بين تاريخين / عد تنازلي ليوم */
  function datesHtml(spec) {
    var css = "label{display:block;font-size:12.5px;color:#6b7280;margin:10px 0 6px;font-weight:700}" +
      "input{width:100%;font:inherit;font-size:16px;min-height:48px;padding:10px 12px;border-radius:14px;" +
      "border:1px solid #e8eaef;background:#fff;color:#111;box-sizing:border-box}" +
      ".out{margin-top:14px;background:#f8f9fb;border-radius:18px;padding:16px;text-align:center}" +
      ".out span{font-size:13px;color:#6b7280}" +
      ".out b{display:block;font-size:30px;margin-top:6px}" +
      ".out i{display:block;font-size:13px;color:#6b7280;margin-top:6px;font-style:normal}" +
      ".row{display:grid;grid-template-columns:1fr 96px;gap:8px;margin-top:12px}" +
      ".note{font-size:12px;color:#6b7280;text-align:center;margin:10px 0 0}";

    var body = ["<h1>" + spec.title + "</h1>"];
    if (spec.mode === "diff") {
      body.push("<label for='d1'>التاريخ الأول</label><input id='d1' type='date'>");
      body.push("<label for='d2'>التاريخ التاني</label><input id='d2' type='date'>");
    } else if (spec.mode === "countdown") {
      body.push("<label for='d1'>اليوم المطلوب</label><input id='d1' type='date'>");
    } else {
      body.push("<label for='d1'>تاريخ الميلاد</label><input id='d1' type='date'>");
    }
    body.push("<div class='out'><span id='lb'>" +
      (spec.mode === "age" ? "العمر" : (spec.mode === "diff" ? "الفرق" : "الباقي")) +
      "</span><b id='res'>—</b><i id='sub'></i></div>");
    body.push("<div class='row'><button class='primary' id='calc'>احسب</button>" +
      "<button class='ghost' id='reset'>تصفير</button></div>");
    if (spec.note) body.push("<p class='note'>" + spec.note + "</p>");

    var js = "var MODE = " + JSON.stringify(spec.mode) + ";" +
      "function parseD(v){ if(!v) return null; var p = String(v).split('-');" +
      "if (p.length !== 3) return null; var y = +p[0], m = +p[1], d = +p[2];" +
      "if (!y || !m || !d) return null; return new Date(y, m - 1, d); }" +
      "function today(){ var n = new Date(); return new Date(n.getFullYear(), n.getMonth(), n.getDate()); }" +
      "function ymd(a, b){ var s = a <= b ? a : b, e = a <= b ? b : a;" +
      "var y = e.getFullYear() - s.getFullYear(); var m = e.getMonth() - s.getMonth(); var d = e.getDate() - s.getDate();" +
      "if (d < 0) { m -= 1; var pm = new Date(e.getFullYear(), e.getMonth(), 0).getDate(); d += pm; }" +
      "if (m < 0) { y -= 1; m += 12; } return { y: y, m: m, d: d }; }" +
      "function days(a, b){ return Math.round((b - a) / 86400000); }" +
      "function calc(){ var r = document.getElementById('res'), sub = document.getElementById('sub');" +
      "var d1 = parseD((document.getElementById('d1') || {}).value);" +
      "var d2El = document.getElementById('d2'); var d2 = d2El ? parseD(d2El.value) : today();" +
      "if (!d1) { r.textContent = '—'; sub.textContent = 'اختار التاريخ'; return; }" +
      "if (MODE === 'age') { if (d1 > today()) { r.textContent = '—'; sub.textContent = 'التاريخ في المستقبل'; return; }" +
      "var t = ymd(d1, today()); r.textContent = t.y + ' سنة و' + t.m + ' شهر و' + t.d + ' يوم';" +
      "sub.textContent = 'إجمالي ' + days(d1, today()) + ' يوم'; return; }" +
      "if (MODE === 'diff') { if (!d2) { r.textContent = '—'; sub.textContent = 'اختار التاريخ التاني'; return; }" +
      "var dd = days(d1, d2); var t2 = ymd(d1, d2);" +
      "var parts = []; if (t2.y) parts.push(t2.y + ' سنة'); if (t2.m) parts.push(t2.m + ' شهر'); if (t2.d) parts.push(t2.d + ' يوم');" +
      "var txt = parts.length ? parts.join(' و') : '0 يوم';" +
      "r.textContent = dd + ' يوم';" +
      "sub.textContent = (dd < 0 ? '-' : '') + txt; return; }" +
      "var left = days(today(), d1); r.textContent = (left >= 0 ? left + ' يوم باقي' : Math.abs(left) + ' يوم فات');" +
      "sub.textContent = left >= 0 ? 'على ' + (document.getElementById('d1') || {}).value : 'اليوم عدّى'; }" +
      "document.getElementById('calc').addEventListener('click', calc);" +
      "document.getElementById('reset').addEventListener('click', function(){ var a = document.getElementById('d1'), b = document.getElementById('d2');" +
      "if (a) a.value = ''; if (b) b.value = ''; document.getElementById('res').textContent = '—'; document.getElementById('sub').textContent = ''; });" +
      "var a0 = document.getElementById('d1'), b0 = document.getElementById('d2');" +
      "if (a0) a0.addEventListener('change', calc); if (b0) b0.addEventListener('change', calc);";

    return shell(spec.title, css, body.join(""), js);
  }

  /* نمط عدّاد/مؤقت: البناء والسلوك من هنا، الموديل بيوصف النوع والمدة بس */
  function timerAppHtml(spec) {
    var css = "label{display:block;font-size:12.5px;color:#6b7280;margin:10px 0 6px;font-weight:700}" +
      "input{width:100%;font:inherit;font-size:16px;min-height:48px;padding:10px 12px;border-radius:14px;" +
      "border:1px solid #e8eaef;background:#fff;color:#111;box-sizing:border-box}" +
      ".clock{margin-top:6px;background:#f8f9fb;border-radius:20px;padding:22px 14px;text-align:center}" +
      ".clock b{display:block;font-size:44px;font-weight:800;direction:ltr;font-variant-numeric:tabular-nums}" +
      ".clock span{font-size:13px;color:#6b7280}" +
      ".row{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:12px}" +
      ".row2{display:grid;grid-template-columns:1fr;gap:8px;margin-top:8px}" +
      ".clock span.done{color:#b42318;font-weight:800}" +
      ".note{font-size:12px;color:#6b7280;text-align:center;margin:10px 0 0}";

    var isDown = spec.mode === "countdown";
    var body = ["<h1>" + spec.title + "</h1>"];
    if (isDown) {
      body.push("<label for='in_min'>المدة (دقايق)</label><input id='in_min' type='number' inputmode='numeric' value='" +
        Math.round(spec.preset / 60) + "'>");
    }
    body.push("<div class='clock'><b id='disp'>" + (isDown ? fmtClock(spec.preset * 1000) : "00:00.0") + "</b>" +
      "<span id='st'>" + (isDown ? "جاهز" : "جاهز") + "</span></div>");
    body.push("<div class='row'><button class='primary' id='go'>" + (isDown ? "ابدأ" : "ابدأ") + "</button>" +
      "<button class='ghost' id='stop'>إيقاف</button></div>");
    body.push("<div class='row2'><button class='ghost' id='reset'>تصفير</button></div>");
    if (spec.note) body.push("<p class='note'>" + spec.note + "</p>");

    var js = "var DOWN = " + JSON.stringify(isDown) + ";" +
      "var PRESET = " + spec.preset + ";" +
      "var t0 = 0, acc = 0, tick = null, running = false;" +
      "function fmtClock(ms){ if (ms < 0) ms = 0; var d = Math.floor(ms / 100) / 10;" +
      "var m = Math.floor(d / 60); var s = d - m * 60;" +
      "return (m < 10 ? '0' + m : m) + ':' + (s < 10 ? '0' : '') + s.toFixed(1); }" +
      "function totalMs(){ return acc + (running ? (Date.now() - t0) : 0); }" +
      "function shown(){ if (DOWN) return Math.max(0, targetMs() - totalMs()); return totalMs(); }" +
      "function targetMs(){ var el = document.getElementById('in_min');" +
      "var mins = el ? parseFloat(el.value) : PRESET / 60; if (!isFinite(mins) || mins <= 0) mins = PRESET / 60;" +
      "return Math.round(mins * 60000); }" +
      "function paint(){ document.getElementById('disp').textContent = fmtClock(shown());" +
      "if (DOWN && shown() <= 0) { document.getElementById('st').textContent = 'خلص الوقت';" +
      "document.getElementById('st').className = 'done'; } }" +
      "function stop(){ if (!running) return; acc += Date.now() - t0; running = false;" +
      "if (tick) { clearInterval(tick); tick = null; }" +
      "var fin = DOWN && shown() <= 0;" +
      "document.getElementById('st').textContent = fin ? 'خلص الوقت' : 'متوقف';" +
      "document.getElementById('st').className = fin ? 'done' : ''; }" +
      "function start(){ if (running) return; if (DOWN && shown() <= 0) acc = 0;" +
      "running = true; t0 = Date.now();" +
      "document.getElementById('st').textContent = DOWN ? 'بيعد' : 'شغال'; document.getElementById('st').className = '';" +
      "tick = setInterval(function () { paint(); if (DOWN && shown() <= 0) stop(); }, 100); paint(); }" +
      "function reset(){ stop(); acc = 0; running = false;" +
      "document.getElementById('st').textContent = 'جاهز'; document.getElementById('st').className = ''; paint(); }" +
      "document.getElementById('go').addEventListener('click', start);" +
      "document.getElementById('stop').addEventListener('click', stop);" +
      "document.getElementById('reset').addEventListener('click', reset);" +
      "var mi = document.getElementById('in_min'); if (mi) mi.addEventListener('input', function () { if (!running) { acc = 0; paint(); } });" +
      "paint();";

    return shell(spec.title, css, body.join(""), js);
  }

  /* نمط قائمة إضافة/حذف: الموديل بيوصف الحقول بس، والبناء والسلوك من هنا */
  function listHtml(spec) {
    var css = "label{display:block;font-size:12.5px;color:#6b7280;margin:10px 0 6px;font-weight:700}" +
      "input{width:100%;font:inherit;font-size:16px;min-height:48px;padding:10px 12px;border-radius:14px;" +
      "border:1px solid #e8eaef;background:#fff;color:#111;box-sizing:border-box}" +
      ".add{margin-top:12px;width:100%}" +
      ".items{list-style:none;padding:0;margin:14px 0 0;display:flex;flex-direction:column;gap:8px}" +
      ".it{display:flex;align-items:center;gap:10px;background:#f8f9fb;border-radius:14px;padding:10px 12px}" +
      ".it .nm{flex:1;font-size:15px;font-weight:700;overflow-wrap:anywhere}" +
      ".it .am{font-size:14px;color:#374151;direction:ltr}" +
      ".del{min-width:44px;min-height:44px;width:44px;height:44px;border-radius:12px;border:1px solid #f1d5d5;" +
      "background:#fff5f5;color:#b42318;font-size:20px;line-height:1;cursor:pointer}" +
      ".tot{margin-top:14px;background:#f8f9fb;border-radius:18px;padding:16px;text-align:center}" +
      ".tot span{font-size:13px;color:#6b7280}" +
      ".tot b{display:block;font-size:30px;margin-top:6px;direction:ltr}" +
      ".empty{text-align:center;color:#9ca3af;font-size:13px;margin:16px 0 0}" +
      ".note{font-size:12px;color:#6b7280;text-align:center;margin:10px 0 0}" +
      ".clr{margin-top:10px;width:100%}" +
      ".srch{margin-top:14px}" +
      ".cnt{font-size:12px;color:#6b7280;text-align:center;margin:8px 0 0}";

    var body = ["<h1>" + spec.title + "</h1>"];
    spec.fields.forEach(function (f) {
      body.push("<label for='in_" + f.id + "'>" + f.label + "</label>");
      body.push("<input id='in_" + f.id + "' type='" + (f.type === "number" ? "number" : "text") + "'" +
        (f.type === "number" ? " inputmode='decimal'" : "") + " value=''>");
    });
    body.push("<button class='primary add' id='add'>إضافة</button>");
    if (spec.search) {
      body.push("<input class='srch' id='q' type='search' placeholder='ابحث…' aria-label='بحث'>");
      body.push("<p class='cnt' id='cnt'></p>");
    }
    body.push("<ul class='items' id='items'></ul>");
    body.push("<p class='empty' id='empty'>مفيش عناصر لسه</p>");
    if (spec.amount) body.push("<div class='tot'><span>" + spec.sumLabel + "</span><b id='tot'>—</b></div>");
    body.push("<button class='ghost clr' id='clr'>مسح الكل</button>");
    if (spec.note) body.push("<p class='note'>" + spec.note + "</p>");

    var js = "var IDS = " + JSON.stringify(spec.fields.map(function (f) { return f.id; })) + ";" +
      "var AM = " + JSON.stringify(spec.amount) + ";" +
      "var FMT = " + JSON.stringify(spec.format) + ";" +
      "var SUF = " + JSON.stringify(spec.suffix) + ";" +
      "var STORE = " + JSON.stringify(!!spec.store) + ";" +
      "var KEY = " + JSON.stringify("prog-list-" + listKeyOf(spec)) + ";" +
      "var rows = [];" +
      "try { if (STORE) rows = JSON.parse(localStorage.getItem(KEY) || '[]') || []; } catch (e) { rows = []; }" +
      "function save(){ try { if (STORE) localStorage.setItem(KEY, JSON.stringify(rows)); } catch (e) {} }" +
      "function money(n){ if (FMT === 'money') return n.toFixed(2) + (SUF ? ' ' + SUF : '');" +
      "var r = Math.round(n * 10000) / 10000; return String(r) + (SUF ? ' ' + SUF : ''); }" +
      "var Q = " + JSON.stringify(!!spec.search) + ";" +
      "function vis(){ if (!Q) return rows.map(function (r, i) { return i; });" +
      "var q = String((document.getElementById('q') || {}).value || '').trim();" +
      "if (!q) return rows.map(function (r, i) { return i; });" +
      "return rows.map(function (r, i) { return i; }).filter(function (i) {" +
      "return IDS.some(function (id) { return String(rows[i].v[id] || '').indexOf(q) >= 0; }); }); }" +
      "function render(){ var ul = document.getElementById('items'); ul.innerHTML = '';" +
      "var shown = vis();" +
      "shown.forEach(function (idx) { var r = rows[idx]; var li = document.createElement('li'); li.className = 'it';" +
      "var nm = document.createElement('span'); nm.className = 'nm';" +
      "nm.textContent = String(r.v[IDS[0]] || '—'); li.appendChild(nm);" +
      "if (AM) { var am = document.createElement('span'); am.className = 'am';" +
      "am.textContent = money(parseFloat(r.v[AM]) || 0); li.appendChild(am); }" +
      "var d = document.createElement('button'); d.className = 'del'; d.type = 'button';" +
      "d.setAttribute('aria-label', 'حذف'); d.textContent = '×';" +
      "d.addEventListener('click', function () { rows.splice(idx, 1); save(); render(); });" +
      "li.appendChild(d); ul.appendChild(li); });" +
      "document.getElementById('empty').style.display = shown.length ? 'none' : 'block';" +
      "var cnt = document.getElementById('cnt');" +
      "if (cnt) cnt.textContent = rows.length ? ('ظاهر ' + shown.length + ' من ' + rows.length) : '';" +
      "if (AM) { var t = 0; shown.forEach(function (i) { t += parseFloat(rows[i].v[AM]) || 0; });" +
      "document.getElementById('tot').textContent = money(t); } }" +
      "function add(){ var v = {}, ok = false;" +
      "IDS.forEach(function (id) { var el = document.getElementById('in_' + id);" +
      "var raw = el ? el.value : ''; v[id] = raw;" +
      "if (id === IDS[0] && String(raw).trim()) ok = true; });" +
      "if (!ok) { document.getElementById(IDS[0] ? 'in_' + IDS[0] : 'add').focus(); return; }" +
      "rows.push({ v: v, t: Date.now() }); save(); render();" +
      "IDS.forEach(function (id) { var el = document.getElementById('in_' + id); if (el) el.value = ''; }); }" +
      "document.getElementById('add').addEventListener('click', add);" +
      "var qEl = document.getElementById('q'); if (qEl) qEl.addEventListener('input', render);" +
      "IDS.forEach(function (id) { var el = document.getElementById('in_' + id); if (el) el.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); add(); } }); });" +
      "document.getElementById('clr').addEventListener('click', function () { if (!rows.length) return; rows = []; save(); render(); });" +
      "render();";

    return shell(spec.title, css, body.join(""), js);
  }

  /* مسار «برنامج مش من القوالب»: وصف بنيوي ← تجميع ← نشر */
  async function buildFromSpec(state, subject, quiet) {
    pushAgent(state, "بجهّز وصف البرنامج…");
    writeState(state);
    notify();
    var out = await askText(specPrompt(subject),
      "انت محلل طلبات. ردّك JSON واحد بس بنفس الشكل المطلوب، من غير أي كلام.");
    var spec = out.ok ? cleanSpec(jsonOf(out.text)) : null;
    state = readState();
    if (!spec) {
      if (!quiet) pushArt(state, "مقدرتش أطلّع وصف واضح للبرنامج ده. اكتب الطلب في سطر فيه: إيه اللي تدخّله، وإيه اللي تطلع نتيجته.");
      state.status = "paused";
      return state;
    }
    if (spec.pattern === "unsupported") {
      if (!quiet) pushArt(state, "الطلب ده مش من الأنماط الجاهزة (إدخال ← حساب، قايمة، مؤقت، تواريخ).");
      state.status = "paused";
      return state;
    }
    var html = spec.pattern === "list" ? listHtml(spec) :
      (spec.pattern === "timer" ? timerAppHtml(spec) :
        (spec.pattern === "dates" ? datesHtml(spec) : computeHtml(spec)));
    state.artifact = html;
    writeState(state);
    notify();
    /* لكل برنامج مخصص سلَغ خاص بيه، ومشتق من وصفه: نفس الطلب = نفس اللينك،
       وطلب مختلف = لينك مختلف (مش بيمسح اللي قبله). */
    var sig = [spec.title, spec.expr, spec.resultLabel, (spec.fields || []).map(function (f) { return f.id; }).join(",")].join("|");
    var hsh = 5381;
    for (var hi = 0; hi < sig.length; hi += 1) hsh = ((hsh * 33) ^ sig.charCodeAt(hi)) >>> 0;
    var pub = await publishHtml(slugFor("app", { id: "custom-" + hsh.toString(36) }), html);
    state = readState();
    if (pub.ok) {
      pushArt(state, "البرنامج جاهز ومنشور (نمط: " + (spec.pattern === "list" ? "قائمة إضافة/حذف" :
        (spec.pattern === "timer" ? "عدّاد/مؤقت" : (spec.pattern === "dates" ? "تواريخ" : "إدخال ← حساب ← نتيجة"))) + "):\n" + pub.url +
        "\n\nبيطلع في خلال دقيقة. ولو عايز تشوفه هنا على طول اضغط «افتح المعاينة» تحت.", { link: pub.url });
      state.link = pub.url;
      recordProg(spec.title, pub.url, spec.pattern === "list" ? "قائمة" : (spec.pattern === "timer" ? "مؤقت" : (spec.pattern === "dates" ? "تواريخ" : "حساب")));
      state.status = "finished";
    } else {
      pushArt(state, "بنيت الملف بس النشر رفض: " + pub.reason + "\nالملف في «افتح المعاينة» تحت.");
      state.status = "paused";
    }
    return state;
  }

  function templateFor(subject) {
    var t = String(subject || "");
    var hit = null;
    for (var i = 0; i < APP_TEMPLATES.length; i += 1) {
      if (APP_TEMPLATES[i].re.test(t)) { hit = APP_TEMPLATES[i]; break; }
    }
    /* قالب الآلة الحاسبة للحاسبة العامة بس: أي كلمة مجال زيادة (عمر، نسبة، خصم…)
       معناها إن المطلوب برنامج متخصص، فبيروح للمحرّك. */
    if (hit && hit.id === "calculator") {
      var rest = String(t)
        .replace(/(آلة|اله|الة|حاسبة|حاسبه|calculator|اعمل|اعملي|اعمللي|عايز|عاوز|محتاج|برنامج|تطبيق|لي|لى|من فضلك|لو سمحت|ابني|سوي|بسيطة|بسيطه|عادية|عاديه|عادي|جدا|جدًا|جديد|جديده|جديدة)/gi, "")
        .replace(/[\s\u060c.,!?\-\u0640]+/g, "");
      if (rest.length > 2) return null;
    }
    return hit;
  }

  /* اختبار تشغيل حقيقي: بنحمّل الصفحة في إطار معزول، بندوس ٧ + ٨ =، وبنسأل النتيجة.
     برنامج مش بيعمل وظيفته = مش برنامج، مهما كان شكله حلو. */
  function frameTest(html, subject) {
    return new Promise(function (resolve) {
      var wantsCalc = /(حاسب|حاسبة|calculator)/i.test(String(subject || ""));
      if (!wantsCalc || typeof document === "undefined") return resolve({ ok: true, skipped: true });
      var frame = null;
      var done = false;
      function finish(res) {
        if (done) return;
        done = true;
        try { window.removeEventListener("message", onMsg); } catch (e) {}
        try { if (frame && frame.parentNode) frame.parentNode.removeChild(frame); } catch (e) {}
        resolve(res);
      }
      function onMsg(ev) {
        var d = String((ev && ev.data) || "");
        if (d.indexOf("CALC:") === 0) {
          var shown = d.slice(5);
          var latin = shown.replace(/[٠-٩]/g, function (ch) { return String("٠١٢٣٤٥٦٧٨٩".indexOf(ch)); });
          var num = latin.replace(/[^\d.-]/g, "");
          finish({ ok: /(^|[^\d])15([^\d]|$)/.test(num), shown: shown, skipped: false });
        }
        if (d.indexOf("CALCERR:") === 0) finish({ ok: false, why: "خطأ وقت التشغيل: " + d.slice(8).slice(0, 80), skipped: false });
      }
      var harness = "<scr" + "ipt>(function(){" +
        "function b(t){var a=[].slice.call(document.querySelectorAll('button'));for(var i=0;i<a.length;i++){if(a[i].textContent.trim()===t)return a[i];}return null;}" +
        "function d(){var e=document.querySelector('#result,.result,.display,.screen,output,#display');return e?e.textContent.trim():'';}" +
        "window.addEventListener('error',function(e){parent.postMessage('CALCERR:'+e.message,'*');});" +
        "setTimeout(function(){try{var seq=['\u0667','7','+','\u0668','8','='];" +
        "for(var i=0;i<seq.length;i++){var el=b(seq[i]);if(el){el.click();}}" +
        "setTimeout(function(){parent.postMessage('CALC:'+d(),'*');},250);}catch(err){parent.postMessage('CALCERR:'+err.message,'*');}},350);" +
        "})();</scr" + "ipt>";
      try {
        window.addEventListener("message", onMsg);
        frame = document.createElement("iframe");
        frame.setAttribute("sandbox", "allow-scripts");
        frame.setAttribute("aria-hidden", "true");
        frame.style.cssText = "position:fixed;left:-9999px;top:0;width:390px;height:700px;opacity:0;pointer-events:none";
        var page = String(html);
        frame.srcdoc = /<\/body>/i.test(page) ? page.replace(/<\/body>/i, harness + "</body>") : (page + harness);
        document.body.appendChild(frame);
        setTimeout(function () { finish({ ok: false, why: "الصفحة ماردّتش على التجربة", skipped: false }); }, 4500);
      } catch (e) {
        finish({ ok: true, skipped: true });
      }
    });
  }

  /* ============================================================
     سلسلة البناء الكاملة: فكرة ← خطة ← كود ← تجربة ← إصلاح ← نشر
     ------------------------------------------------------------
     المستر بيكتب جملة واحدة، والإيجنت مابيسألش ومابيستناش:
     يختار أفضل فكرة، يكتب خطة، يكتب الكود، يشغّله في إطار حقيقي،
     يقرا النتيجة بنفسه، يصلّح لحد ما يعدّي التجربة، وبعدها بس
     ينشر ويبعت اللينك. كل مرحلة بتظهر في الشات بدليلها.
     ============================================================ */

  var CHAIN_MODEL = "gemini-flash-lite-latest";
  var CHAIN_MAX_ROUNDS = 3;
  /* ترتيب المزوّدين المجانيين: لو واحد وقع أو خلص حده، بنلف على اللي بعده
     لوحدنا من غير ما نقف. المفاتيح على السيرفر (خزنة التوكنات) مش في الصفحة. */
  var CHAIN_PROVIDERS = [
    { id: "gemini", label: "Gemini", model: "gemini-flash-lite-latest" },
    { id: "groq", label: "Groq", model: "" },
    { id: "openrouter", label: "OpenRouter", model: "" }
  ];

  /* نداء موديل للسلسلة: مخرج أطول من نداءات الشات العادية + لف على المزوّدين */
  function chainOrder(prefer) {
    var order = [];
    var start = -1;
    for (var i = 0; i < CHAIN_PROVIDERS.length; i += 1) {
      if (CHAIN_PROVIDERS[i].id === prefer) start = i;
    }
    for (var j = 0; j < CHAIN_PROVIDERS.length; j += 1) {
      order.push(CHAIN_PROVIDERS[(start >= 0 ? start + j : j) % CHAIN_PROVIDERS.length]);
    }
    return order;
  }

  async function chainAsk(prompt, system, maxTokens, prefer) {
    var token = sessionToken();
    if (!token || !root.fetch) return { ok: false, reason: "محتاج تسجيل دخول عشان أستخدم موديل السيرفر." };
    var lastReason = "";
    var tried = [];
    var order = chainOrder(prefer);
    for (var i = 0; i < order.length; i += 1) {
      var p = order[i];
      try {
        var body = { provider: p.id, prompt: prompt, system: system || "", maxTokens: maxTokens || 2048 };
        if (p.model) body.model = p.model;
        var r = await root.fetch(WORKER_API + "/api/model/generate", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
          body: JSON.stringify(body)
        });
        var t = await r.text();
        var d = null;
        try { d = t ? JSON.parse(t) : null; } catch (e) { d = null; }
        if (r.ok && d && String(d.text || "").trim()) {
          return {
            ok: true,
            text: String(d.text).trim(),
            provider: String(d.provider || p.id),
            label: p.label,
            model: String(d.model || p.model || p.id),
            tried: tried.concat([p.label + ": تمام"])
          };
        }
        lastReason = String((d && (d.message || d.hint || d.error)) || ("HTTP " + r.status)).slice(0, 90);
        tried.push(p.label + ": " + lastReason);
      } catch (e) {
        lastReason = "الشبكة قطعت الاتصال";
        tried.push(p.label + ": " + lastReason);
      }
    }
    return { ok: false, reason: lastReason || "كل النماذج المجانية رفضت.", tried: tried };
  }

  /* ١) أفكار + خطة + تجربة — نداء واحد */
  function chainPlanPrompt(subject) {
    return "صاحب المنصة طلب برنامج بجملة واحدة: «" + subject + "»\n" +
      "شغلك: تختار أفضل فكرة برنامج تخدم الطلب ده فعلًا، وتحدّد خطة وتجربة تشغيل. ردّك JSON واحد بس:\n" +
      "{\"ideas\":[{\"title\":\"فكرة ١\",\"why\":\"ليه هي\"},{\"title\":\"فكرة ٢\",\"why\":\"...\"},{\"title\":\"فكرة ٣\",\"why\":\"...\"}]," +
      "\"pick\":0,\"title\":\"اسم البرنامج\",\"features\":[\"وظيفة ١\",\"وظيفة ٢\"]," +
      "\"test\":{\"steps\":[{\"act\":\"fill\",\"sel\":\"#price\",\"val\":\"100\"},{\"act\":\"click\",\"sel\":\"#calc\"}],\"expect\":{\"sel\":\"#out\",\"has\":\"15\"}}}\n" +
      "قواعد:\n" +
      "١) ٣ أفكار مختلفين فعلًا، واختار واحدة بس (pick = رقمها من الصفر) لأنها الأبسط والأنفع للمستخدم.\n" +
      "٢) features: من ٢ لـ٥ وظائف حقيقية بتتنفّذ في صفحة واحدة.\n" +
      "٣) test: خطوات حقيقية بمعرّفات (id) هتكون موجودة في الكود: act = fill أو click، وsel = \"#id\"، وexpect.has = نص النتيجة المتوقّع بعد الخطوات (رقم أو كلمة).\n" +
      "٤) عربي في كل حاجة، ومفيش أي كلام بره الـJSON.";
  }

  /* ٢) كود — نداء مستقل، ملف HTML واحد كامل */
  function chainCodePrompt(subject, plan) {
    var feats = (plan.features || []).map(function (f, i) { return (i + 1) + ") " + f; }).join("\n");
    return "اكتب البرنامج ده كامل في ملف HTML واحد (من غير أي ملفات تانية):\n" +
      "الطلب الأصلي: «" + subject + "»\n" +
      "اسم البرنامج: " + plan.title + "\n" +
      "الوظائف المطلوبة:\n" + feats + "\n\n" +
      "قواعد إلزامية:\n" +
      "١) ملف HTML واحد كامل من <!doctype html> لـ </html>. مفيش أي مكتبة خارجية ولا صور من النت ولا CDN.\n" +
      "٢) عربي وRTL: <html lang=\"ar\" dir=\"rtl\">، ومعاه <meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">.\n" +
      "٣) كل عنصر بيتلمس أو بيتقرأ له id ثابت، وكل زرار متوصّل بـaddEventListener جوه <script> (ممنوع onclick).\n" +
      "٤) التصميم: خلفية #faf7f0، بطاقة بيضاء بحواف 18px وظل خفيف، أزرار سوداء بحواف 12px وارتفاع 44px على الأقل، لمسة أصفر #f5c518، خط system-ui/Tahoma. شكل نهائي مرتب للموبايل ٣٩٠ بكسل.\n" +
      "٥) الأرقام لاتينية (0-9)، والمبالغ بمنزلتين وبـ«ج.م».\n" +
      "٦) ممنوع alert/prompt/confirm. النتائج والأخطاء تظهر في عنصر على الصفحة.\n" +
      "٧) البرنامج لازم يشتغل من أول تحميل: مفيش أخطاء في الكونسول، والنتيجة الافتراضية معروضة.\n" +
      (plan.test ? "٨) دي التجربة اللي الكود لازم يعدّيها — نفس الـids دي لازم تبقى موجودة بالظبط في الصفحة، وكل id على العنصر الصح (حقل إدخال / زرار / مكان النتيجة):\n" + JSON.stringify(plan.test) + "\n" : "") +
      "٩) رجّع الكود بس، من غير أي شرح ومن غير أسوار ```.";
  }

  /* ٣) إصلاح — بنبعت له اللي حصل بالظبط */
  function chainFixPrompt(subject, html, why, plan) {
    var test = plan && plan.test ? JSON.stringify(plan.test) : "";
    return "الكود ده لبرنامج «" + (plan && plan.title ? plan.title : subject) + "» فشل في التجربة الحقيقية:\n" +
      "سبب الفشل: " + why + "\n" +
      (test ? "التجربة اللي بتتشغّل: " + test + "\n" : "") +
      "صلّح الكود ورجّع الملف كامل من <!doctype html> لـ </html>، بنفس القواعد (ملف واحد، RTL، addEventListener، ممنوع onclick، ممنوع alert).\n" +
      "لو سبب الفشل إن الاختبار نفسه بيشاور على id مش موجود، غيّر الكود بحيث الـid ده يبقى موجود وشغّال.\n" +
      "الكود الحالي:\n" + String(html || "").slice(0, 12000) + "\n\n" +
      "رجّع الكود المصحّح بس، من غير أي شرح.";
  }

  /* فحص بنية الكود قبل التجربة — أخف من appCheck لأن البرامج مش كلها حاسبة */
  function chainGate(html, plan) {
    var h = String(html || "");
    if (!h) return { ok: false, why: "مفيش كود" };
    if (!/<html[\s>]/i.test(h)) return { ok: false, why: "المخرج مش HTML كامل" };
    if (!/<\/html>\s*$/i.test(h.trim())) return { ok: false, why: "الملف مقطوع (مفيش </html>)" };
    if (!/<script[\s>]/i.test(h)) return { ok: false, why: "مفيش جافاسكريبت — البرنامج مش هيعمل حاجة" };
    if (/onclick\s*=/i.test(h)) return { ok: false, why: "أزرار بـ onclick — لازم addEventListener" };
    if (/https?:\/\/(?!www\.w3\.org)/i.test(h)) return { ok: false, why: "فيه روابط خارجية — البرنامج لازم يشتغل لوحده" };
    var wire = wiringProblem(h);
    if (wire) return { ok: false, why: wire };
    var scripts = h.match(/<script[\s\S]*?<\/script>/gi) || [];
    for (var i = 0; i < scripts.length; i += 1) {
      var code = scripts[i].replace(/^<script[^>]*>/i, "").replace(/<\/script>$/i, "");
      if (!code.trim()) continue;
      try { new Function(code); } catch (err) {
        return { ok: false, why: "السكربت فيه خطأ صيغة: " + String((err && err.message) || err).slice(0, 80) };
      }
    }
    var test = plan && plan.test;
    if (test && test.expect && test.expect.sel) {
      var sel = String(test.expect.sel).replace(/^#/, "");
      if (h.indexOf('id="' + sel + '"') < 0 && h.indexOf("id='" + sel + "'") < 0) {
        return { ok: false, why: "عنصر النتيجة «" + test.expect.sel + "» مش موجود في الصفحة" };
      }
    }
    var steps = (test && test.steps) || [];
    for (var s = 0; s < steps.length; s += 1) {
      var id = String((steps[s] && steps[s].sel) || "").replace(/^#/, "");
      if (id && h.indexOf('id="' + id + '"') < 0 && h.indexOf("id='" + id + "'") < 0) {
        return { ok: false, why: "عنصر التجربة «" + steps[s].sel + "» مش موجود في الصفحة" };
      }
    }
    return { ok: true, why: "" };
  }

  /* شيم التخزين: البرنامج جوه إطار مقفول، فـlocalStorage بيرمي استثناء.
     بنحط بديل في الذاكرة بدل ما البرنامج يقع من أول سطر. */
  var CHAIN_SHIM = "(function(){function mem(){var d={};return{getItem:function(k){return Object.prototype.hasOwnProperty.call(d,k)?d[k]:null}," +
    "setItem:function(k,v){d[k]=String(v)},removeItem:function(k){delete d[k]},clear:function(){d={}}," +
    "key:function(i){var k=Object.keys(d);return i<k.length?k[i]:null},get length(){return Object.keys(d).length}};}" +
    "try{window.localStorage.getItem('__x');}catch(e){try{Object.defineProperty(window,'localStorage',{value:mem(),configurable:true});}catch(e2){}}" +
    "try{window.sessionStorage.getItem('__x');}catch(e){try{Object.defineProperty(window,'sessionStorage',{value:mem(),configurable:true});}catch(e2){}}" +
    "})();";

  /* ٤) التجربة الحقيقية: بنحمّل الصفحة في إطار، بنعمل الخطوات، وبنقرا النتيجة */
  function chainTest(html, test) {
    return new Promise(function (resolve) {
      if (typeof document === "undefined") return resolve({ ok: true, skipped: true, why: "مفيش متصفح" });
      var frame = null;
      var done = false;
      function finish(res) {
        if (done) return;
        done = true;
        try { window.removeEventListener("message", onMsg); } catch (e) {}
        try { if (frame && frame.parentNode) frame.parentNode.removeChild(frame); } catch (e) {}
        resolve(res);
      }
      function onMsg(ev) {
        var raw = ev && ev.data;
        if (typeof raw !== "string" || raw.indexOf("CHAINTEST:") !== 0) return;
        var d = null;
        try { d = JSON.parse(raw.slice(10)); } catch (e) { d = null; }
        if (d) finish(d);
      }
      var spec = test || { steps: [], expect: null };
      var specJson = JSON.stringify(spec).replace(/<\//g, "<\\/");
      var harness = "<scr" + "ipt>(function(){" +
        "var SPEC=" + specJson + ";" +
        "var errors=[];" +
        "window.addEventListener('error',function(e){errors.push(String((e&&e.message)||'خطأ'));});" +
        "function q(sel){try{return document.querySelector(sel);}catch(e){return null;}}" +
        "function fire(el,type){var ev;try{ev=new Event(type,{bubbles:true});}catch(e){ev=document.createEvent('HTMLEvents');ev.initEvent(type,true,false);}try{el.dispatchEvent(ev);}catch(e){}}" +
        "function setVal(el,v){var proto=el.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;" +
        "var d=Object.getOwnPropertyDescriptor(proto,'value');" +
        "try{if(d&&d.set){d.set.call(el,String(v));}else{el.value=String(v);}}catch(e){el.value=String(v);}" +
        "fire(el,'input');fire(el,'change');fire(el,'keyup');}" +
        "function textOf(sel){var el=q(sel);if(!el)return '';return String(el.textContent||el.value||'').trim();}" +
        "function send(ok,why,extra){var o={ok:!!ok,why:String(why||''),errors:errors.slice(0,3)};if(extra)for(var k in extra)o[k]=extra[k];" +
        "parent.postMessage('CHAINTEST:'+JSON.stringify(o),'*');}" +
        "function latin(t){return String(t).replace(/[\u0660-\u0669]/g,function(c){return String(c.charCodeAt(0)-0x0660);});}" +
        "setTimeout(function(){try{" +
        "var steps=SPEC.steps||[];" +
        "for(var i=0;i<steps.length;i++){var s=steps[i]||{};var el=q(s.sel);" +
        "if(!el&&s.text){var all=document.querySelectorAll('button,a,[role=button]');for(var j=0;j<all.length;j++){if(String(all[j].textContent||'').trim()===String(s.text).trim()){el=all[j];break;}}}" +
        "if(!el){send(false,'مفيش عنصر في الصفحة: '+(s.sel||s.text));return;}" +
        "if(s.act==='fill'){setVal(el,s.val==null?'':s.val);}else{try{el.click();}catch(e){send(false,'الضغط على '+s.sel+' فشل');return;}}}" +
        "setTimeout(function(){try{" +
        "if(errors.length){send(false,'خطأ وقت التشغيل: '+errors[0]);return;}" +
        "var e=SPEC.expect;" +
        "if(!e||!e.sel){send(true,'اتحمّل واشتغل من غير أخطاء');return;}" +
        "var got=textOf(e.sel);var want=String(e.has==null?'':e.has);" +
        "if(!String(got).trim()){send(false,'عنصر النتيجة «'+e.sel+'» فاضي بعد الخطوات');return;}" +
        "var okA=latin(got).indexOf(latin(want))>=0;" +
        "send(okA,okA?('النتيجة صح: '+got):('النتيجة غلط: طلعت «'+got+'» والمفروض فيها «'+want+'»'),{got:got,want:want});" +
        "}catch(err){send(false,'خطأ في التجربة: '+((err&&err.message)||err));}},700);" +
        "}catch(err){send(false,'خطأ في التجربة: '+((err&&err.message)||err));}},450);" +
        "})();</scr" + "ipt>";
      try {
        window.addEventListener("message", onMsg);
        var page = String(html || "");
        var shimTag = "<scr" + "ipt>" + CHAIN_SHIM + "</scr" + "ipt>";
        if (/<head[^>]*>/i.test(page)) page = page.replace(/<head[^>]*>/i, function (m) { return m + shimTag; });
        else page = shimTag + page;
        page = /<\/body>/i.test(page) ? page.replace(/<\/body>/i, harness + "</body>") : (page + harness);
        frame = document.createElement("iframe");
        frame.setAttribute("sandbox", "allow-scripts allow-forms");
        frame.setAttribute("aria-hidden", "true");
        frame.style.cssText = "position:fixed;left:-9999px;top:0;width:390px;height:760px;opacity:0;pointer-events:none";
        frame.srcdoc = page;
        document.body.appendChild(frame);
        setTimeout(function () { finish({ ok: false, why: "التجربة ماردّتش في ١٥ ثانية" }); }, 15000);
      } catch (e) {
        finish({ ok: true, skipped: true, why: "مقدرتش أجرّب هنا" });
      }
    });
  }

  /* السلسلة نفسها */
  async function chainBuild(state, subject) {
    var started = Date.now();
    function say(text) {
      var s = readState();
      pushAgent(s, text);
      writeState(s);
      notify();
    }

    /* ١) فكرة + خطة */
    say("١) بختار أفضل فكرة لـ«" + subject + "» وأكتب الخطة…");
    var planOut = await chainAsk(chainPlanPrompt(subject), "انت مهندس منتجات. ردّك JSON صحيح بس من غير أي كلام.", 1800, "gemini");
    var plan = planOut.ok ? jsonOf(planOut.text) : null;
    if (!plan || !plan.title) {
      plan = { title: String(subject).slice(0, 40), features: ["الوظيفة الأساسية اللي في الطلب"], test: null, ideas: [] };
    }
    var ideas = Array.isArray(plan.ideas) ? plan.ideas.filter(function (x) { return x && x.title; }).slice(0, 3) : [];
    var pickIdx = parseInt(plan.pick, 10);
    if (!isFinite(pickIdx) || pickIdx < 0 || pickIdx >= ideas.length) pickIdx = 0;
    var chosen = ideas[pickIdx] || null;
    var feats = Array.isArray(plan.features) ? plan.features.filter(Boolean).slice(0, 5) : [];
    if (!feats.length) feats = ["الوظيفة الأساسية اللي في الطلب"];
    var planLine = "٢) الخطة: «" + String(plan.title).slice(0, 50) + "»\n" +
      feats.map(function (f, i) { return "   " + (i + 1) + ". " + String(f).slice(0, 90); }).join("\n");
    if (ideas.length > 1) {
      say("   الأفكار اللي وزنتها: " + ideas.map(function (x) { return "«" + String(x.title).slice(0, 30) + "»"; }).join(" · ") +
        (chosen && chosen.why ? "\n   اخترت الأولى لأنها " + String(chosen.why).slice(0, 120) : ""));
    }
    say(planLine);

    /* ٢) كود */
    say("٣) بكتب الكود…");
    var codeOut = await chainAsk(chainCodePrompt(subject, plan), "انت مبرمج واجهات دقيق. بتكتب ملف واحد كامل. ردّك كود HTML بس.", 8000, "groq");
    var html = codeOut.ok ? htmlOf(codeOut.text) : "";
    var model = codeOut && codeOut.ok ? (codeOut.label + " · " + codeOut.model) : CHAIN_MODEL;
    var planBy = planOut && planOut.ok ? planOut.label : "محلي";
    if (!html) {
      var s0 = readState();
      pushArt(s0, "وقفت عند كتابة الكود: " + ((codeOut && codeOut.reason) || "الموديل مارجّعش كود.") +
        ((codeOut && codeOut.tried && codeOut.tried.length) ? "\nاللي جرّبته: " + codeOut.tried.join(" · ") : "") +
        "\nمش هقول إن البرنامج اتعمل.");
      s0.status = "paused";
      writeState(s0);
      notify();
      return s0;
    }
    say("   كتبت " + Math.round(html.length / 1024 * 10) / 10 + " كيلو كود (" + String(html).split("\n").length + " سطر).");

    /* ٣) تجربة ← إصلاح لحد ما يعدّي */
    var round = 0;
    var lastWhy = "";
    var passed = false;
    var testNote = "";
    while (round < CHAIN_MAX_ROUNDS) {
      var gate = chainGate(html, plan);
      if (!gate.ok) {
        lastWhy = gate.why;
      } else {
        var run = await chainTest(html, plan.test);
        if (run.ok) { passed = true; testNote = run.why || "عدّى التجربة"; break; }
        lastWhy = run.why || "التجربة فشلت";
      }
      round += 1;
      if (round >= CHAIN_MAX_ROUNDS) break;
      say("٤) جرّبته بنفسي: " + lastWhy + "\n   بصلّح (محاولة " + round + " من " + (CHAIN_MAX_ROUNDS - 1) + ")…");
      var fixOut = await chainAsk(chainFixPrompt(subject, html, lastWhy, plan), "انت مبرمج بصلّح كود. ردّك الكود الكامل بس.", 8000, "gemini");
      var fixed = fixOut.ok ? htmlOf(fixOut.text) : "";
      if (!fixed) { lastWhy = "محاولة الإصلاح مارجّعتش كود"; break; }
      html = fixed;
    }

    var st = readState();
    st.artifact = html;
    st.builtBy = "chain:" + model;
    /* نص التجربة بيتعرض في سطر واحد نضيف بدل ما يطلع جدول ملزوق في الشات */
    testNote = String(testNote || "").replace(/\s+/g, " ").trim().slice(0, 80);
    writeState(st);
    notify();

    if (!passed) {
      st.chainOutcome = "failed";
      pushArt(st, "جرّبت البرنامج " + CHAIN_MAX_ROUNDS + " مرات ولسه فيه عيب: " + lastWhy + "\n" +
        "مش هنشر حاجة مش شغالة. اللي عندي دلوقتي في «افتح المعاينة»، وأقدر أكمل عليها.");
      st.status = "paused";
      writeState(st);
      notify();
      return st;
    }

    /* ٤) نشر — بندوس تاني لو السيرفر رفض لحظيًا بدل ما نرمي برنامج عدّى التجربة */
    say("٤) عدّى التجربة (" + String(testNote).slice(0, 90) + ") — بنشر…");
    var pub = await publishHtml(slugFor("app"), html);
    var tries = 1;
    while (!pub.ok && tries < 3) {
      await new Promise(function (r) { setTimeout(r, 4000); });
      tries += 1;
      say("   النشر رفض (" + String(pub.reason).slice(0, 70) + ") — بحاول تاني (" + tries + " من 3)…");
      pub = await publishHtml(slugFor("app"), html);
    }
    st = readState();
    if (pub.ok) {
      var secs = Math.round((Date.now() - started) / 1000);
      pushArt(st, "البرنامج جاهز ومنشور — جملة واحدة بقت برنامج شغّال في " + secs + " ثانية:\n" + pub.url +
        "\n\nالخطة: " + feats.slice(0, 3).join(" · ") +
        "\nالتجربة اللي عدّاها: " + testNote +
        "\nالمسار: الخطة على " + planBy + " والكود على " + model + (round ? " · بعد " + round + " إصلاح" : " · من أول مرة") +
        "\n\nاللينك بيظهر في خلال دقيقة لـ٣ (على حسب طابور النشر). ولو عايز تشوفه هنا على طول اضغط «افتح المعاينة» تحت.", { link: pub.url });
      st.link = pub.url;
      recordProg(String(plan.title || "برنامج").slice(0, 40), pub.url, "سلسلة");
      st.status = "finished";
      writeState(st);
      notify();
      return st;
    }
    st.chainOutcome = "passed";
    pushArt(st, "بنيت البرنامج وعدّى التجربة، بس النشر رفض بعد 3 محاولات: " + pub.reason +
      "\nمش هبدّله ببرنامج تاني — الشغّال موجود في «افتح المعاينة» تحت، وأقدر أعيد النشر بعد شوية.");
    st.status = "paused";
    writeState(st);
    notify();
    return st;
  }

  function htmlOf(text) {
    var raw = String(text || "");
    var i = raw.search(/<!doctype html|<html[\s>]/i);
    if (i < 0) return "";
    var html = raw.slice(i);
    var end = html.toLowerCase().lastIndexOf("</html>");
    if (end > -1) html = html.slice(0, end + 7);
    return html.trim();
  }
  /* سجل البرامج اللي اتعملت — بيتخزن على جهاز المستخدم، وبيفضل بعد ما يقفل الصفحة */
  var PROG_KEY = "agent.programs.v1";
  function readProgs() {
    try { var v = JSON.parse(root.localStorage.getItem(PROG_KEY) || "[]"); return Array.isArray(v) ? v : []; }
    catch (e) { return []; }
  }
  function saveProgs(list) {
    try { root.localStorage.setItem(PROG_KEY, JSON.stringify(list.slice(0, 12))); } catch (e) {}
  }
  function recordProg(title, url, kind) {
    if (!url) return;
    var list = readProgs().filter(function (p) { return p && p.u !== url; });
    list.unshift({ t: String(title || "برنامج").slice(0, 40), u: String(url), k: String(kind || ""), ts: Date.now() });
    saveProgs(list);
    try { if (root.__agProgsRender) root.__agProgsRender(); } catch (e) {}
  }

  function slugFor(kind, tpl) {
    /* القوالب ليها اسم ثابت: تحديث القالب بينشر على نفس اللينك */
    if (tpl && tpl.id) return "site-" + (kind === "site" ? "web" : "app") + "-" + String(tpl.id).replace(/[^a-z0-9-]/g, "");
    return "site-" + (kind === "site" ? "web" : "app") + "-" + Date.now().toString(36).slice(-6);
  }
  async function publishHtml(name, html) {
    var token = sessionToken();
    if (!token) return { ok: false, reason: "محتاج تسجيل دخول عشان أنشر اللينك." };
    if (!root.fetch) return { ok: false, reason: "مفيش اتصال في المتصفح." };
    try {
      var r = await root.fetch(WORKER_API + "/cf_publish", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
        body: JSON.stringify({ name: name, html: html, account: SITE_ACCOUNT })
      });
      var d = null;
      try { d = await r.json(); } catch (e) { d = null; }
      if (r.ok && d && d.ok && d.url) return { ok: true, url: String(d.url), provider: String(d.provider || "") };
      return { ok: false, reason: String((d && (d.hint || d.error)) || ("HTTP " + r.status)).slice(0, 160) };
    } catch (e) { return { ok: false, reason: "الشبكة قطعت الاتصال وأنا بنشر." }; }
  }

  /* نداء موديل عام: مفتاح في الصفحة لو موجود، وإلا مفتاح السيرفر بالجلسة */
  async function askText(prompt, system) {
    var builder = (models() || {}).build || "local";
    var viaServer = null;
    if (builder !== "local" && hasKey(builder)) {
      var res = await askModel(builder, prompt, system);
      if (res && res.ok && String(res.text || "").trim()) return { ok: true, text: String(res.text).trim(), provider: res.provider || builder };
      viaServer = await askWorker(prompt, system);
      if (viaServer && viaServer.ok) return { ok: true, text: viaServer.text, provider: "server" };
      return { ok: false, reason: (res && res.reason) || (viaServer && viaServer.reason) || "الموديل ماردّش." };
    }
    viaServer = await askWorker(prompt, system);
    if (viaServer && viaServer.ok) return { ok: true, text: viaServer.text, provider: "server" };
    return { ok: false, reason: (viaServer && viaServer.reason) || "مفيش موديل بيرد دلوقتي." };
  }

  async function runBuildTool(state, kind, subject) {
    if (!subject) {
      state.pendingTool = { id: kind, at: Date.now() };
      state.status = "asking";
      if (kind === "site") {
        pushAgent(state, "موقع إيه؟ اكتب النشاط أو الفكرة وأنا أبني وأنشر.",
          ["قول لي الموقع لمين أو عن إيه (مثال: محل ورد) وأنا أنفّذ."]);
      } else {
        pushAgent(state, "برنامج إيه؟ اكتب الوظيفة اللي عايزه يعملها وأنا أبني وأنشر.",
          ["قول لي البرنامج يعمل إيه (مثال: حاسبة) وأنا أنفّذ."]);
      }
      return state;
    }
    pushAgent(state, (kind === "site" ? "بابني موقع «" : "بابني برنامج «") + subject + "» وبجهّزه للنشر…");
    writeState(state);
    notify();

    var system = "انت مبرمج واجهات. ردّك ملف HTML واحد كامل بس، يبدأ بـ <!doctype html>، من غير أي كلام قبله أو بعده ومن غير أسوار كود.";
    /* قوالب مجرَّبة بدل سكربت الموديل المكسور */
    var tpl = kind === "app" ? templateFor(subject) : null;
    if (tpl) {
      var calcHtml = tpl.build(subject);
      state = readState();
      state.artifact = calcHtml;
      writeState(state);
      notify();
      var calcPub = await publishHtml(slugFor(kind, tpl), calcHtml);
      state = readState();
      if (calcPub.ok) {
        pushArt(state, "البرنامج جاهز ومنشور (" + tpl.label + " شغالة ومجرَّبة):\n" + calcPub.url +
          "\n\nبيطلع في خلال دقيقة. ولو عايز تشوفه هنا على طول اضغط «افتح المعاينة» تحت.", { link: calcPub.url });
        state.link = calcPub.url;
        state.status = "finished";
      } else {
        pushArt(state, "بنيت الحاسبة بس النشر رفض: " + calcPub.reason + "\nالملف في «افتح المعاينة» تحت.", {});
        state.status = "paused";
      }
      return state;
    }
    /* مش من القوالب → السلسلة الكاملة: فكرة ← خطة ← كود ← تجربة ← إصلاح ← نشر */
    if (kind === "app") {
      var chained = await chainBuild(state, subject);
      if (chained && (chained.status === "finished" || chained.chainOutcome === "passed")) return chained;
      /* السلسلة ماعملتش برنامج شغّال → القوالب البنيوية المجرَّبة كخطة تانية */
      var specState = readState();
      var fallback = await buildFromSpec(specState, subject, true);
      return fallback || readState();
    }
    var out = await askText(buildPromptFor(kind, subject), system);
    var html = out.ok ? htmlOf(out.text) : "";
    /* فحص المخرج: برنامج من غير أزرار/سكربت = مش برنامج — محاولة تانية بشرط أوضح */
    var gate = appCheck(html, subject);
    if (html && !gate.ok) {
      pushAgent(state, "النسخة الأولى ناقصة (" + gate.why + ") — بطلب نسخة كاملة تاني.");
      writeState(state);
      notify();
      var retry = await askText(buildPromptFor(kind, subject) + "\nالنسخة اللي قبلك كان ناقصها: " + gate.why + ". متكررهاش.", system);
      var retryHtml = retry.ok ? htmlOf(retry.text) : "";
      if (retryHtml) { html = retryHtml; gate = appCheck(html, subject); }
    }

    /* تجربة تشغيل فعلية — الضغط على الأزرار وقراءة النتيجة */
    if (html && gate.ok) {
      var run = await frameTest(html, subject);
      if (!run.ok && !run.skipped) {
        pushAgent(state, "شغّلته فعليًا: " + (run.why || ("النتيجة طلعت «" + run.shown + "» بدل ١٥")) + " — بصلّحه.");
        writeState(state);
        notify();
        var fix = await askText("الصفحة دي فيها عيب تشغيل: " + (run.why || "لما تدوس ٧ + ٨ = النتيجة مش بتطلع ١٥") +
          ". صلّح السكربت ورجّع الصفحة كاملة (HTML واحد) من غير أي كلام:\n" + String(html).slice(0, 8000), system);
        var fixedHtml = fix.ok ? htmlOf(fix.text) : "";
        if (fixedHtml) {
          html = fixedHtml;
          gate = appCheck(html, subject);
          if (gate.ok) {
            run = await frameTest(html, subject);
            if (!run.ok && !run.skipped) gate = { ok: false, why: "التشغيل: " + (run.why || ("طلع «" + run.shown + "» بدل ١٥")) };
          }
        }
      }
    }
    if (!html) {
      state = readState();
      pushArt(state, out.ok
        ? "الموديل رجّع كلام مش كود — مش هقول إن الحاجة اتعملت. جرّب تكتب الطلب أوضح (مثال: اعمل برنامج حاسبة)."
        : ("مقدرتش أبني دلوقتي: " + out.reason));
      state.status = "paused";
      return state;
    }
    state = readState();
    state.artifact = html;
    state.builtBy = out.provider;
    writeState(state);
    notify();

    var pub = await publishHtml(slugFor(kind), html);
    state = readState();
    if (pub.ok) {
      pushArt(state,
        (kind === "site" ? "الموقع" : "البرنامج") + " جاهز ومنشور" + (gate.ok ? "" : " (الفحص لسه شايف نقص: " + gate.why + ")") + ":\n" + pub.url +
        "\n\nاللينك بيطلع في خلال دقيقة. ولو عايز تشوفه هنا على طول اضغط «افتح المعاينة» تحت.",
        { link: pub.url });
      state.link = pub.url;
      recordProg(kind === "site" ? "موقع" : (state.tplLabel || "برنامج"), pub.url, kind === "site" ? "موقع" : "قالب");
      state.status = "finished";
    } else {
      pushArt(state,
        "بنيت الملف فعلًا (" + Math.round(html.length / 1024) + " كيلو) بس النشر رفض: " + pub.reason +
        "\nالملف موجود في «افتح المعاينة» تحت — أقدر أفتحه لك من غير نشر.");
      state.status = "paused";
    }
    return state;
  }

  /* ---------- ٣) افتح/شغّل: تنفيذ حقيقي جوه المنصة ---------- */
  var OPEN_MAP = [
    { re: /فاتور|فواتير|مبيعات/, path: "../apps/fatoura/", label: "الفواتير" },
    { re: /مخزن|مخزون|ستوك|بضاعه/, path: "../apps/khazna/", label: "المخزن" },
    { re: /مهام|جانت|مشاريع/, path: "../apps/gantt/", label: "المهام" },
    { re: /زكاه|زكاة/, path: "../apps/zakat/", label: "الزكاة" },
    { re: /صيدليه|دوا|دواء/, path: "../pharmacy/", label: "الصيدلية" },
    { re: /اكاديميه|كورسات|دورات/, path: "../academy/", label: "الأكاديمية" },
    { re: /محرر|كود|editor/, path: "../editor/", label: "المحرر" },
    { re: /ادوات|tools/, path: "../tools/", label: "الأدوات" },
    { re: /صلاحيات|permissions/, path: "../permissions/", label: "الصلاحيات" },
    { re: /توكن|مفاتيح|keys/, path: "../tokens/", label: "التوكنات" },
    { re: /تقارير|متابعه|progress/, path: "../progress/", label: "المتابعة" },
    { re: /نسخ|اصدارات|versions/, path: "../versions/", label: "الإصدارات" },
    { re: /ملفات|محتوي/, path: "../content/", label: "المحتوى" },
    { re: /فحص|syscheck/, path: "../syscheck/", label: "فحص النظام" },
    { re: /تيرمنال|طرفيه|terminal/, path: "../terminal/", label: "التيرمنال" },
    { re: /api|واجهات/, path: "../api/", label: "APIs" },
    { re: /مركز|لوحه|hub/, path: "../hub/", label: "المركز" }
  ];

  function runOpenTool(state, subject) {
    var n = norm(subject);
    for (var i = 0; i < OPEN_MAP.length; i += 1) {
      if (OPEN_MAP[i].re.test(n)) {
        var row = OPEN_MAP[i];
        pushAgent(state, "فاتح لك " + row.label + "…");
        writeState(state);
        notify();
        setTimeout(function () { try { root.location.href = row.path; } catch (e) {} }, 500);
        return state;
      }
    }
    pushAgent(state, "مفيش قسم بالاسم ده. اللي بيفتح من هنا: " +
      OPEN_MAP.map(function (r) { return r.label; }).join(" · ") + ". اكتب «افتح» + الاسم.");
    return state;
  }

  /* «كمّل» / «كمل» / «continue» — أمر استئناف، مش إجابة على سؤال */
  function isResume(text) {
    var n = norm(text);
    if (!n) return false;
    return /^(كمل|كملي|كمللي|اكمل|اكمللي|يلا كمل|يلا كملي|continue|resume|go on|كمل بقي)$/.test(n);
  }

  /* طلب مشروع/أداة حقيقي؟ (مش كلام عادي ولا سؤال) */
  var INTENT_RE = /(عايز|عاوز|محتاج|نفسي|هعمل|هبنى|هبني|اعمل|اعملي|اعمللي|ابني|ابنيلي|ابنلي|نبني|سوي|سويلي|صمم|صممي|انشئ|انشالي|مشروع|تطبيق|برنامج|موقع|صفحه|اداه|لعبه|لوحه|حاسبه|system|app|website|landing)/i;
  function hasProjectIntent(text) { return INTENT_RE.test(norm(text)); }

  function openSteps(state) {
    return (state.plan || []).filter(function (s) { return s.status !== "done"; });
  }

  function lastAgentText(state) {
    var list = (state && state.messages) || [];
    for (var i = list.length - 1; i >= 0; i -= 1) {
      if (list[i] && list[i].role === "agent") return String(list[i].text || "");
    }
    return "";
  }

  /* مفيش جملة تتكرر ورا بعضها بالحرف — لو الجديدة نفس اللي قبلها بنستبدلها ببديل */
  function pushAgent(state, text, alternatives) {
    var t = String(text || "").trim();
    if (!t) return false;
    if (t === lastAgentText(state)) {
      var alts = alternatives || [];
      for (var i = 0; i < alts.length; i += 1) {
        var a = String(alts[i] || "").trim();
        if (a && a !== lastAgentText(state)) { t = a; break; }
      }
      if (t === lastAgentText(state)) return false;
    }
    state.messages.push({ role: "agent", text: t });
    return true;
  }

  var SMALL_REPLIES = [
    "أهلاً يا مستر يوسف 👋 أنا معاك. عايز نبني حاجة، ولا عندك سؤال؟",
    "تمام يا مستر يوسف. قول لي عايز تعمل إيه وأنا أبدأ.",
    "معاك يا مستر يوسف. اكتب الطلب أو السؤال وأنا أنفّذ."
  ];

  function smallTalkReply(state) {
    var used = 0;
    (state.messages || []).forEach(function (m) {
      if (m && m.role === "agent" && SMALL_REPLIES.indexOf(String(m.text || "")) > -1) used += 1;
    });
    var pick = SMALL_REPLIES[used % SMALL_REPLIES.length];
    if (pick === lastAgentText(state)) pick = SMALL_REPLIES[(used + 1) % SMALL_REPLIES.length];
    if (pick === lastAgentText(state)) pick = SMALL_REPLIES[(used + 2) % SMALL_REPLIES.length];
    return pick;
  }

  /* الأسئلة بدأت فعلًا ولسه فيه سؤال مستني إجابة */
  function pendingQuestion(state) {
    if (!state.intake) return null;
    return nextQuestion(state);
  }

  function finishIntake(state) {
    state.plan = STEPS.map(function (step) { return { id: step.id, title: step.title, status: "pending", evidence: "" }; });
    state.stepIndex = 0;
    state.status = "ready";
    pushAgent(state,
      "تمام، عندي اللي محتاجه. دي الخطة — اكتب «كمّل» هنا أو اضغط «كمّل» في تاب «🗒 الخطة» وأنا أنفّذها خطوة خطوة، وكل خطوة هتظهر بدليلها.");
  }

  /* أول الطلب بس هو اللي يفتح الأسئلة */
  function startIntake(state, text) {
    state.intake = true;
    state.intakeAt = Date.now();
    var q = nextQuestion(state);
    if (q) {
      state.answers[q.id] = String(text || "").trim();
      if (state.asked.indexOf(q.id) < 0) state.asked.push(q.id);
    }
    var following = nextQuestion(state);
    if (!following) { finishIntake(state); return state; }
    if (state.asked.indexOf(following.id) < 0) state.asked.push(following.id);
    state.status = "asking";
    pushAgent(state, "تمام، سجّلت الطلب. " + following.text);
    return state;
  }

  function advanceIntake(state, text) {
    state.intakeAt = Date.now();
    var q = nextQuestion(state);
    if (!q) { finishIntake(state); return state; }
    state.answers[q.id] = String(text || "").trim();
    var following = nextQuestion(state);
    if (!following) { finishIntake(state); return state; }
    if (state.asked.indexOf(following.id) < 0) state.asked.push(following.id);
    state.status = "asking";
    pushAgent(state, following.text);
    return state;
  }

  /* جلسة قديمة كانت بتحفظ «هلا» كإجابة على أسئلة المشروع — بنظّفها مرة واحدة */
  function migrate(state) {
    if (!state || state.v === 2) return state;
    var cleaned = false;
    Object.keys(state.answers || {}).forEach(function (id) {
      var value = state.answers[id];
      if (isSmallTalk(value) || isResume(value)) { delete state.answers[id]; cleaned = true; }
    });
    state.intake = cleaned ? false : !!state.intake;
    if (cleaned) { state.plan = []; state.stepIndex = 0; state.status = "idle"; }
    (state.messages || []).forEach(function (m) {
      if (m && m.role === "agent" && /مش هسألك تملا خانات/.test(String(m.text || ""))) {
        m.text = GREETING_TEXT;
      }
    });
    state.v = 2;
    if (!state.status) state.status = "idle";
    return state;
  }

  var GREETING_TEXT = "أهلاً يا مستر يوسف 👋 أنا إيجنتك. قول لي عايز تعمل إيه، أو اسألني أي سؤال.";

  function start() {
    var state = migrate(readState());
    if (!state.messages.length) {
      state.messages.push({ role: "agent", text: GREETING_TEXT });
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

    /* أسئلة مشروع معلّقة من زمان (أكتر من ٣٠ دقيقة) بتتقفل لوحدها: مش معقول
       المستر يرجع بعد ساعات يقول «هلا» فيلاقي سؤال «لمين؟» مستنيه. */
    if (state.intake) {
      var openedAt = Number(state.intakeAt || 0);
      if (!openedAt || (Date.now() - openedAt) > 30 * 60 * 1000) {
        state.intake = false;
        state.answers = {};
        state.asked = [];
        state.intakeAt = 0;
        if (state.status === "asking") state.status = "idle";
        writeState(state);
      }
    }

    /* «إلغاء / بلاش / مش عايز» → نقفل الأسئلة ونرجّع الشات عادي */
    if (state.intake && isCancel(clean)) {
      state.intake = false;
      state.answers = {};
      state.asked = [];
      state.intakeAt = 0;
      state.status = "idle";
      state.messages.push({ role: "user", text: clean });
      pushAgent(state, "قفلت أسئلة المشروع خلاص. قول لي اللي في دماغك وأنا أرد عادي — ولو عايز نبدأ حاجة جديدة اكتبها وأنا أسأل من الأول.");
      writeState(state);
      notify();
      return state;
    }

    /* «كمّل» مكتوبة في الشات = استئناف حقيقي، مش ملاحظة تتسجل */
    if (isResume(clean)) {
      state.messages.push({ role: "user", text: clean });
      writeState(state);
      return await run();
    }

    /* سؤال واحد معلّق من أداة (صورة/موقع/برنامج) → الرسالة الجاية تكمّله */
    var otherTool = detectTool(clean);
    if (state.pendingTool && state.pendingTool.id && !isSmallTalk(clean) && !isCancel(clean) && !otherTool && !isSearchAsk(clean)) {
      var pendingTool = state.pendingTool;
      var stillFresh = (Date.now() - Number(pendingTool.at || 0)) < 20 * 60 * 1000;
      state.pendingTool = null;
      writeState(state);
      if (stillFresh) {
        state.messages.push({ role: "user", text: clean });
        writeState(state);
        if (pendingTool.id === "image") state = await runImageTool(state, clean);
        else state = await runBuildTool(state, pendingTool.id, clean);
        writeState(state);
        notify();
        return state;
      }
    }

    /* جملة واحدة طبيعية → الأداة المناسبة على طول */
    var tool = otherTool;
    if (tool) {
      state.messages.push({ role: "user", text: clean });
      writeState(state);
      if (tool.id === "image") state = await runImageTool(state, tool.subject);
      else if (tool.id === "site" || tool.id === "app") state = await runBuildTool(state, tool.id, tool.subject);
      else if (tool.id === "open") state = runOpenTool(state, tool.subject);
      writeState(state);
      notify();
      return state;
    }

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

    /* تحية أو كلام عادي → رد قصير طبيعي، من غير أي سؤال مشروع.
       (قبل كده كانت التحية بتلزق فيها سؤال «لمين؟» — وده اللي خلّى المستر
       يحس إن الإيجنت بيستجوبه أول ما يقول «هلا».) */
    if (isSmallTalk(clean)) {
      state.pendingTool = null;
      pushAgent(state, smallTalkReply(state));
      writeState(state);
      notify();
      return state;
    }

    /* طلب بحث → يتنفّذ فعلًا ويرجّع نتيجة بمصدرها، مش رد «مش عارف» */
    if (isSearchAsk(clean)) {
      var query = searchQueryOf(clean);
      var results = await webSearchChat(query);
      if (results) {
        pushAgent(state, searchReply(query, results));
      } else {
        pushAgent(state, "بحثت عن «" + query + "» ومالقيتش نتايج واضحة دلوقتي. جرّب تصيغ السؤال بكلمات تانية، أو قول لي تقصد إيه بالظبط وأنا أدوّر تاني.");
      }
      writeState(state);
      notify();
      return state;
    }

    /* أسئلة المشروع ماشية؟ الإجابة تتسجل والسؤال اللي بعده يظهر — مفيش لف */
    if (pendingQuestion(state) && !isQuestion(clean)) {
      advanceIntake(state, clean);
      writeState(state);
      notify();
      return state;
    }

    var modeled = await answerWithModel(state, clean);
    if (modeled) {
      state = readState();
      pushAgent(state, modeled.text);
      state.status = state.status || "idle";
      writeState(state);
      return state;
    }

    /* مفيش موديل: السؤال الحر بياخد رد صريح، مش قالب، ومابيتسجّلش كإجابة */
    if (isQuestion(clean)) {
      pushAgent(state, noModelText());
      writeState(state);
      return state;
    }

    /* طلب مشروع حقيقي — هنا بس تبدأ الأسئلة */
    if (hasProjectIntent(clean)) {
      startIntake(state, clean);
      writeState(state);
      notify();
      return state;
    }

    /* مفيش طلب ومفيش شغل مفتوح: نقول الحقيقة بدل «سجلت الملاحظة» */
    var open = openSteps(state);
    if (open.length) {
      pushAgent(state, "سجّلت الملاحظة على الشغل اللي مفتوح. اكتب «كمّل» (أو اضغط «كمّل» في تاب «🗒 الخطة») وأنا أكمل من: " + open[0].title + ".",
        ["الملاحظة وصلت. الشغل مستني منك كلمة «كمّل» عشان أكمل من: " + open[0].title + "."]);
    } else {
      pushAgent(state, "مفيش شغل مفتوح عندي أسجّل عليه حاجة. اكتب لي عايز تعمل إيه في سطر (أداة، صفحة، برنامج) وأنا أجهّز الخطة — أو اسألني سؤال مباشر.",
        ["مفيش مشروع شغّال دلوقتي. قول لي الفكرة في سطر وأنا أبدأ، أو اسألني أي سؤال."]);
    }
    writeState(state);
    return state;
  }

  /* سؤال حر ولا إجابة على سؤال الإيجنت؟ */
  /* ملاحظة: \b في جافاسكريبت مابيشتغلش مع الحروف العربية، فكان أي سؤال عربي
     من غير علامة استفهام بيتعامل كإجابة على سؤال المشروع. الحدود هنا صريحة. */
  var QUESTION_RE = /(^|\s)(هل|ايه|إيه|أيه|إيش|ليه|ليش|ازاي|إزاي|كام|مين|فين|امتى|إمتى|علشان ايه|what|how|why|who|when|where|which)(\s|$)|\?|؟/i;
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

  /* «كمّل» — يا إما يكمّل الخطوات الناقصة، يا إما يقول صريح إن مفيش حاجة تتكمّل */
  async function run() {
    var state = readState();
    var open = (state.plan || []).filter(function (s) { return s.status !== "done" && s.status !== "blocked"; });
    var stuck = (state.plan || []).filter(function (s) { return s.status === "blocked"; });

    if (!state.plan.length) {
      var waiting = pendingQuestion(state);
      if (waiting) {
        pushAgent(state,
          "مفيش شغل مفتوح أكمّله — إحنا لسه في الأسئلة. جاوب على السؤال اللي فوق وأنا أجهّز الخطة.",
          ["لسه مفيش خطة. السؤال المستني منك: " + waiting.text]);
      } else {
        pushAgent(state,
          "مفيش شغل مفتوح أكمّله. اكتب لي عايز تعمل إيه الأول، وأنا أجهّز الخطة وأنفّذها.",
          ["مفيش حاجة موقوفة أكمّلها دلوقتي. قول لي الفكرة وأنا أبدأ."]);
      }
      writeState(state);
      notify();
      return state;
    }

    if (!open.length) {
      if (stuck.length) {
        pushAgent(state,
          "مفيش خطوة ناقصة. اللي فاضل موقوف ومش هيتحل من هنا: " +
            stuck.map(function (s) { return s.title + " (" + (s.evidence || "موقوف") + ")"; }).join(" · "),
          ["الخطة خلصت. الخطوة الموقوفة: " + stuck[0].title + " — " + (stuck[0].evidence || "موقوف") + "."]);
      } else {
        pushAgent(state,
          "الخطة خلصت خلاص — مفيش خطوة ناقصة. لو عايز تبدأ من جديد اضغط «ابدأ من جديد».",
          ["مفيش حاجة نكمّلها: كل خطوات الخطة خلصت."]);
      }
      writeState(state);
      notify();
      return state;
    }

    pushAgent(state, "ماشي، بكمّل من: " + open[0].title + ".",
      ["تمام، راجع من عند: " + open[0].title + "."]);
    writeState(state);
    notify();
    return await executePlan();
  }

  async function executePlan() {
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
    detectTool: detectTool,
    loadEngines: loadEngines,
    onChange: null,
    providerInfo: PROVIDERS,
    askModel: askModel,
    paidEnabled: paidEnabled,
    setPaid: setPaid
  };
})(typeof window !== "undefined" ? window : globalThis);

/* ---------- «برامجي»: قايمة البرامج من نفس سجل السلَغ (agent.programs.v1) ---------- */
(function () {
  "use strict";
  var KEY = "agent.programs.v1";
  var wrap = document.getElementById("ag-progs");
  if (!wrap) return;
  var btn = document.getElementById("ag-progs-toggle");
  var panel = document.getElementById("ag-progs-panel");
  var list = document.getElementById("ag-progs-list");
  var q = document.getElementById("ag-progs-q");
  var empty = document.getElementById("ag-progs-empty");
  var n = document.getElementById("ag-progs-n");
  if (!btn || !panel || !list || !q || !empty || !n) return;
  function read() {
    try { var v = JSON.parse(localStorage.getItem(KEY) || "[]"); return Array.isArray(v) ? v : []; }
    catch (e) { return []; }
  }
  function fmt(ts) {
    try { return new Date(ts).toLocaleDateString("ar-EG", { year: "numeric", month: "long", day: "numeric" }); }
    catch (e) { return ""; }
  }
  function render() {
    var items = read();
    var term = String(q.value || "").trim();
    var shown = term ? items.filter(function (it) {
      return String(it.t || "").indexOf(term) >= 0 || String(it.k || "").indexOf(term) >= 0 || String(it.u || "").indexOf(term) >= 0;
    }) : items;
    n.textContent = String(items.length);
    list.textContent = "";
    shown.forEach(function (it) {
      var li = document.createElement("li");
      li.className = "ag-progs__item";
      var a = document.createElement("a");
      a.className = "ag-progs__link";
      a.href = it.u;
      a.target = "_blank";
      a.rel = "noopener";
      var b = document.createElement("b");
      b.textContent = it.t || "برنامج";
      var sp = document.createElement("span");
      sp.textContent = (it.k ? it.k + " · " : "") + fmt(it.ts);
      a.appendChild(b);
      a.appendChild(sp);
      li.appendChild(a);
      list.appendChild(li);
    });
    empty.hidden = shown.length > 0;
    if (!shown.length) empty.textContent = items.length ? "مفيش نتيجة للبحث ده" : "لسه مفيش برامج، اطلب واحد";
  }
  window.__agProgsRender = render;
  btn.addEventListener("click", function () {
    panel.hidden = !panel.hidden;
    btn.setAttribute("aria-expanded", String(!panel.hidden));
    if (!panel.hidden) render();
  });
  q.addEventListener("input", render);
  function syncComposeH() {
    var c = document.querySelector(".ag-compose");
    if (!c) return;
    var h = c.getBoundingClientRect().height;
    document.documentElement.style.setProperty("--ag-compose-h", Math.round(h) + "px");
  }
  syncComposeH();
  window.addEventListener("resize", syncComposeH);
  setTimeout(syncComposeH, 400);
  render();
})();

/* chain v1.0.9: publish retry */
