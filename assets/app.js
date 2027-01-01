/* ============================================================
   مستر يوسف — الصوت (v3.25.0)
   ------------------------------------------------------------
   كله من المتصفح، من غير أي مفتاح ولا تكلفة:
   - 🎙️ تحويل الكلام لنص عربي (Web Speech API) — النص بيتحط في
     الخانة قبل الإرسال عشان تراجعه.
   - 🔊 اسمع: speechSynthesis بصوت عربي لو الجهاز فيه واحد.
   - 📋 انسخ، 📤 شارك (Web Share API).
   اللي مش مدعوم على الجهاز بيختفي بدل ما يفشل.
   ============================================================ */

(function () {
  "use strict";

  var Recognition = window.SpeechRecognition || window.webkitSpeechRecognition || null;
  var synth = window.speechSynthesis || null;
  var canShare = !!(navigator && typeof navigator.share === "function");

  function arabicVoice() {
    if (!synth || typeof synth.getVoices !== "function") return null;
    var voices = synth.getVoices() || [];
    for (var i = 0; i < voices.length; i++) {
      var lang = String(voices[i].lang || "").toLowerCase();
      if (lang.indexOf("ar") === 0) return voices[i];
    }
    return null;
  }

  function speak(text) {
    if (!synth || !text) return false;
    try {
      synth.cancel();
      var utterance = new SpeechSynthesisUtterance(String(text).slice(0, 4000));
      var voice = arabicVoice();
      utterance.lang = voice ? voice.lang : "ar-EG-u-nu-latn";
      if (voice) utterance.voice = voice;
      utterance.rate = 1;
      synth.speak(utterance);
      return true;
    } catch (error) {
      return false;
    }
  }

  function stopSpeaking() {
    if (synth) { try { synth.cancel(); } catch (error) {} }
  }

  // بترجّع false لو المتصفح مش داعم، عشان الزرار يتشال
  function dictate(handlers) {
    if (!Recognition) return false;
    var options = handlers || {};
    var rec = new Recognition();
    rec.lang = "ar-EG-u-nu-latn";
    rec.interimResults = false;
    rec.continuous = false;
    rec.maxAlternatives = 1;
    rec.onresult = function (event) {
      var text = "";
      for (var i = event.resultIndex; i < event.results.length; i++) {
        text += event.results[i][0].transcript;
      }
      if (options.onText) options.onText(String(text || "").trim());
    };
    rec.onerror = function (event) { if (options.onError) options.onError(event && event.error); };
    rec.onend = function () { if (options.onEnd) options.onEnd(); };
    try {
      rec.start();
      return true;
    } catch (error) {
      return false;
    }
  }

  function share(text) {
    if (!canShare) return Promise.resolve(false);
    return navigator.share({ text: String(text || "") }).then(function () { return true; })
      .catch(function () { return false; });
  }

  // أزرار تحت أي رسالة: اسمع / انسخ / شارك — اللي مش مدعوم مبيظهرش
  function actionsFor(text, doc) {
    var d = doc || document;
    var box = d.createElement("div");
    box.className = "msg-tools";
    var value = String(text || "");

    if (synth) {
      var hear = d.createElement("button");
      hear.type = "button";
      hear.className = "mini voice-hear";
      hear.textContent = "🔊 اسمع";
      hear.addEventListener("click", function () {
        if (hear.getAttribute("data-playing") === "1") {
          stopSpeaking();
          hear.setAttribute("data-playing", "0");
          hear.textContent = "🔊 اسمع";
          return;
        }
        if (!speak(value)) { hear.remove(); return; }
        hear.setAttribute("data-playing", "1");
        hear.textContent = "⏹ وقّف";
        setTimeout(function () {
          hear.setAttribute("data-playing", "0");
          hear.textContent = "🔊 اسمع";
        }, Math.min(60000, Math.max(1500, value.length * 90)));
      });
      box.appendChild(hear);
    }

    var copy = d.createElement("button");
    copy.type = "button";
    copy.className = "mini voice-copy";
    copy.textContent = "📋 انسخ";
    copy.addEventListener("click", function () {
      var done = function (ok) {
        copy.textContent = ok ? "اتنسخ" : "مش قادر أنسخ";
        setTimeout(function () { copy.textContent = "📋 انسخ"; }, 1800);
      };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(value).then(function () { done(true); }, function () { done(false); });
      } else {
        done(false);
      }
    });
    box.appendChild(copy);

    if (canShare) {
      var send = d.createElement("button");
      send.type = "button";
      send.className = "mini voice-share";
      send.textContent = "📤 شارك";
      send.addEventListener("click", function () { share(value); });
      box.appendChild(send);
    }

    return box;
  }

  window.CoreVoice = {
    canDictate: !!Recognition,
    canSpeak: !!synth,
    canShare: canShare,
    dictate: dictate,
    speak: speak,
    stopSpeaking: stopSpeaking,
    share: share,
    actionsFor: actionsFor
  };
})();

/* ============================================================
   مستر يوسف — لوحة التحكم
   ملف المنطق الوحيد. مفيش مكتبات ولا بناء.

   المزوّدون في كائن PROVIDERS تحت: كل مزوّد فيه موديلاته، مكان مفتاحه،
   ودالة نداء واحدة (call). عايز تضيف مزوّد جديد؟ ضيف بلوك واحد هناك
   وخلاص — مفيش أي حاجة تانية هتتغير.

   عايز تضيف لوحة جديدة؟ ٣ خطوات:
     ١) index.html: انسخ <section class="card" id="panel-x" data-panel="x">
     ٢) assets/styles.css: ضيف بلوك #panel-x تحت قسم (٦)
     ٣) هنا: اكتب initX() وضيفها في PANELS آخر الملف
   ============================================================ */

(function () {
  "use strict";

  /* ---------- ١) الإعدادات ---------- */

  // رقم الإصدار: المكان الوحيد في المشروع.
  var APP_VERSION = "4.20261231.3241";
  window.APP_VERSION_RUNNING = APP_VERSION;
  var APP_VERSION_LABEL = "الإصدار الرابع";

  /* ---------- مكان المستودع: المكان الوحيد في المشروع ----------
     لو اسم الحساب على جيت هاب اتغيّر، السطر اللي تحت ده هو الوحيد
     اللي بيتغيّر — كل اللينكات وطلبات جيت هاب بتتبني منه.
     وممكن كمان يتحط قبل تحميل app.js من غير ما نلمس الكود:
       window.CoreRepo = { owner: "اسم-جديد", repo: "core" };
  ------------------------------------------------------------ */
  var CORE_REPO = window.CoreRepo && window.CoreRepo.owner ? window.CoreRepo : { owner: "yy01035336255-svg", repo: "core" };
  CORE_REPO.repo = CORE_REPO.repo || "core";
  CORE_REPO.pagesBase = CORE_REPO.pagesBase || ("https://" + CORE_REPO.owner + ".github.io/" + CORE_REPO.repo + "/");
  CORE_REPO.repoUrl = "https://github.com/" + CORE_REPO.owner + "/" + CORE_REPO.repo;
  CORE_REPO.pagesHost = CORE_REPO.owner + ".github.io";
  window.CoreRepo = CORE_REPO;

  // تعليمات ثابتة: مصري واضح ومباشر، والفصحى بس لو الطلب نفسه محتاجها.
  var BASE_SYSTEM = "رد بالمصري الواضح وبشكل مباشر: من غير مقدمات طويلة ولا حشو، ولو الكود مطلوب ابعته كامل وجاهز للتشغيل. استخدم الفصحى بس لما الطلب نفسه يحتاجها (عقد، إيميل رسمي).";

  var TOOL_PROMPT = [
    "عندك أدوات حقيقية بتنفذها بنفسك. لو الطلب محتاج أداة: ردك كله سطر JSON واحد بالشكل ده من غير أي كلام حواليه:",
    "{\"tool\":\"search\",\"args\":{\"query\":\"...\"}}",
    "الأدوات — الاسم(args) والوظيفة:",
    "search(query) — بحث ويب.",
    "weather(city) — الطقس دلوقتي.",
    "read_file(name) — ملف نصي محفوظ عند المستخدم.",
    "save_note(title,text) / list_notes()",
    "create_task(title,when) / list_tasks() — when اختياري (بكرة، الجمعة).",
    "remember(text,kind) / list_memory() / forget(text) — kind: project|decision|preference|person|fact.",
    "add_automation_task(text) — أتمتة حقيقية في تاب الأتمتة.",
    "add_watch(url,needle,every) — مراقبة لينك؛ every: hour|day.",
    "kb_add(title,text) / kb_ask(question) — مكتبة المعرفة.",
    "web_search(query) — بحث بمصادر.",
    "read_status() — آخر التقارير والمهام والمكتبة.",
    "prepare_build(prompt) — تجهيز طلب بناء (التنفيذ بموافقة المستخدم).",
    "write_content(kind,topic,lang) — post|caption|email|message؛ lang: ar|en.",
    "rewrite_text(text,mode) — improve|shorten.",
    "draft_message(kind,topic,lang) — email|message؛ مبيبعتش حاجة.",
    "section_summary(section) — code|auto|content.",
    "make_site(brief) — موقع كامل في ملف HTML واحد.",
    "mini_api(action,title,slug,payload) — create|add|list.",
    "run_code(code) — JS في صندوق معزول.",
    "review_code(code,lang) — مشاكل الكود ونسخة مصلّحة.",
    "make_plan(idea) — خطة مرقّمة في تاب المخطّط.",
    "make_image(prompt) — صورة من وصف. أي طلب صورة/لوجو/تصميم/بوستر: نفّذه بيها ومتقولش «مش قادر» ولا تقترح DALL·E أو Midjourney.",
    "make_ui(brief,kind,color) — form|dashboard|card|list.",
    "project_memory(query) — ذاكرة المشاريع.",
    "read_file_data(name) — ملفات قارئ الملفات.",
    "server_job(url,kind) — fetch_page|probe_url|csv_stats|api_ping.",
    "small_db(action,name,columns,data) — list_tables|create_table|add_row.",
    "forms(action,name,fields) — list_forms|create_form؛ الحقول «اسم:نوع*».",
    "schedule_tool(url,kind,every,at_time) — hourly|daily|weekly.",
    "قواعد:",
    "- أداة واحدة في المرة، والـJSON لوحده في آخر الرد من غير شرح بعده.",
    "- قبل أي أداة بتضيف أو تغيّر: سطر قصير بالعامية «هعمل كذا» وبعده سطر الأداة.",
    "- بعد نتيجة الأداة: الجواب النهائي بالمصري وقول إيه اللي اتعمل فعلًا.",
    "- أي حاجة بتمسح أو بتلغي: اسأل المستخدم الأول واستنى موافقته الصريحة.",
    "- «افتكر إن…» أو كلام عن مشروعه/قراره/تفضيله/حد يخصه: احفظه بـremember من غير ما تسأله.",
    "- لو الطلب مش من ضمن الأدوات (شراء، حجز، إرسال إيميل): قول «مش قادر أعمل ده من هنا» واقترح أقرب حاجة — متخترعش ومتقولش إنك عملت حاجة معملتهاش.",
    "- لو الطلب عادي (كلام، كود، شرح، سؤال عام): جاوب عادي ومتبعتش JSON خالص."
  ].join("\n");

  var SYSTEM = BASE_SYSTEM + "\n\n" + TOOL_PROMPT;

  // سقف التوكنز لكل مزوّد. رقم كبير عن قصد عشان الردود الطويلة (جداول، كود) متتقطعش في النص.
  var MAX_TOKENS = { groq: 8192, openrouter_free: 8192, openrouter: 8192, google: 8192 };
  // موديلات معروف إنها بتقبل أكتر من كده.
  var MODEL_MAX_TOKENS = {
    "openai/gpt-oss-120b": 16384,
    "openai/gpt-oss-20b": 16384,
    "openai/gpt-oss-safeguard-20b": 16384
  };
  var MAX_TOKENS_RETRY = 2048; // لو المزوّد رفض الرقم الكبير، بنجرب بالرقم ده

  function maxTokensFor(providerKey, modelId) {
    if (modelId && MODEL_MAX_TOKENS[modelId]) return MODEL_MAX_TOKENS[modelId];
    return MAX_TOKENS[providerKey] || 8192;
  }
  var MAX_HISTORY = 20;
  var STORE = { provider: "core.provider", history: "core.history", threads: "core.threads", current: "core.current" };

  /* ---------- عدّاد التوكنز + سجل أداء الوكلاء ----------
     localStorage[core.usage.v1] = {
       v:1,
       days:{"YYYY-MM-DD":{provider:{req,tin,tout,est}}},
       calls:[{id,at,day,provider,model,agent,task,tin,tout,est,ok,ms,err}]
     }
     التوكنز الحقيقية بتيجي من رد المزوّد (usage / usageMetadata)، ولو مش موجودة بنقدّرها من طول النص
     وبنعلّمها «تقديري».
  ------------------------------------------------------------ */
  var USAGE_KEY = "core.usage.v1";
  var USAGE_BUDGET_KEY = "core.usage.budget";
  var USAGE_BUDGET_DEFAULT = 800000;
  var USAGE_CALLS_MAX = 400;
  var USAGE_SEQ = 0;

  function usageDay(ts) {
    var d = ts ? new Date(ts) : new Date();
    var m = String(d.getMonth() + 1); if (m.length < 2) m = "0" + m;
    var day = String(d.getDate()); if (day.length < 2) day = "0" + day;
    return d.getFullYear() + "-" + m + "-" + day;
  }

  function usageLoad() {
    try {
      var raw = localStorage.getItem(USAGE_KEY);
      var data = raw ? JSON.parse(raw) : null;
      if (typeof data === "string") data = JSON.parse(data);
      if (data && data.days) { if (!Array.isArray(data.calls)) data.calls = []; return data; }
    } catch (e) {}
    return { v: 1, days: {}, calls: [] };
  }

  function usageSave(data) { try { localStorage.setItem(USAGE_KEY, JSON.stringify(data)); } catch (e) {} }

  function usageEstimate(text) { return Math.max(1, Math.round(String(text || "").length / 4)); }

  // بيسجل نداء واحد. بيرجع كائن النداء عشان askTask تكمّله (الوكيل · المهمة · النجاح · المدة).
  function usageRecord(provider, model, tin, tout, estimated, fallbackText) {
    var p = String(provider || "غير معروف");
    var realIn = Number(tin) || 0;
    var realOut = Number(tout) || 0;
    var est = !!estimated;
    if (!realIn && !realOut) {
      var total = usageEstimate(fallbackText);
      realIn = Math.round(total * 0.7);
      realOut = total - realIn;
      est = true;
    }
    var data = usageLoad();
    var day = usageDay();
    if (!data.days[day]) data.days[day] = {};
    var bucket = data.days[day][p];
    if (!bucket) bucket = data.days[day][p] = { req: 0, tin: 0, tout: 0, est: 0 };
    bucket.req += 1; bucket.tin += realIn; bucket.tout += realOut;
    if (est) bucket.est += 1;
    else { bucket.rtin = (bucket.rtin || 0) + realIn; bucket.rout = (bucket.rout || 0) + realOut; }
    USAGE_SEQ += 1;
    var call = {
      id: day + "-" + Date.now() + "-" + USAGE_SEQ, at: Date.now(), day: day,
      provider: p, model: String(model || ""), agent: "", task: "",
      tin: realIn, tout: realOut, est: est, ok: true, ms: 0, err: ""
    };
    data.calls.push(call);
    if (data.calls.length > USAGE_CALLS_MAX) data.calls = data.calls.slice(-USAGE_CALLS_MAX);
    usageSave(data);
    try { window.dispatchEvent(new CustomEvent("core:usage", { detail: call })); } catch (e) {}
    return call;
  }

  function usagePatch(call, patch) {
    if (!call || !call.id) return null;
    var data = usageLoad();
    for (var i = data.calls.length - 1; i >= 0; i -= 1) {
      if (data.calls[i].id === call.id) {
        Object.keys(patch || {}).forEach(function (k) { data.calls[i][k] = patch[k]; });
        usageSave(data);
        return data.calls[i];
      }
    }
    return null;
  }

  function usageBudget() {
    var v = 0;
    try { v = Number(localStorage.getItem(USAGE_BUDGET_KEY)) || 0; } catch (e) {}
    return v > 0 ? v : USAGE_BUDGET_DEFAULT;
  }

  function usageSetBudget(n) {
    var v = Number(n) || 0;
    try { localStorage.setItem(USAGE_BUDGET_KEY, String(v)); } catch (e) {}
    return usageBudget();
  }

  function usageSum(days, filter) {
    var out = { providers: {}, req: 0, tin: 0, tout: 0, est: 0 };
    Object.keys(days).forEach(function (day) {
      if (filter && !filter(day)) return;
      var bucketDay = days[day] || {};
      Object.keys(bucketDay).forEach(function (p) {
        var b = bucketDay[p] || {};
        if (!out.providers[p]) out.providers[p] = { req: 0, tin: 0, tout: 0, est: 0 };
        var t = out.providers[p];
        t.req += b.req || 0; t.tin += b.tin || 0; t.tout += b.tout || 0; t.est += b.est || 0;
        out.req += b.req || 0; out.tin += b.tin || 0; out.tout += b.tout || 0; out.est += b.est || 0;
      });
    });
    out.total = out.tin + out.tout;
    return out;
  }

  function usageAgents(calls) {
    var map = {};
    (calls || []).forEach(function (c) {
      var a = c.agent || "غير معروف";
      if (!map[a]) map[a] = { agent: a, req: 0, ok: 0, fail: 0, tin: 0, tout: 0, est: 0, ms: 0, last: [] };
      var t = map[a];
      t.req += 1; t.tin += c.tin || 0; t.tout += c.tout || 0; t.ms += c.ms || 0;
      if (c.est) t.est += 1;
      if (c.ok === false) t.fail += 1; else t.ok += 1;
      t.last.push({ at: c.at, task: c.task || "", ok: c.ok !== false, tin: c.tin || 0, tout: c.tout || 0, est: !!c.est, err: c.err || "", provider: c.provider, model: c.model, ms: c.ms || 0 });
    });
    return Object.keys(map).map(function (k) { return map[k]; }).sort(function (a, b) { return b.req - a.req; });
  }

  function usageStats() {
    var data = usageLoad();
    var today = usageDay();
    var monthPrefix = today.slice(0, 7);
    var stats = {
      today: usageSum(data.days, function (d) { return d === today; }),
      month: usageSum(data.days, function (d) { return d.slice(0, 7) === monthPrefix; }),
      all: usageSum(data.days),
      budget: usageBudget(),
      day: today,
      calls: (data.calls || []).slice(-60).reverse(),
      agents: usageAgents(data.calls || [])
    };
    stats.remaining = Math.max(0, stats.budget - stats.all.total);
    stats.usedPct = stats.budget ? Math.min(100, Math.round(stats.all.total * 100 / stats.budget)) : 0;
    return stats;
  }


  /* ---------- إشعارات التوكن: عتبات مرة واحدة في اليوم ----------
     توكن الشغل: ٧٠ · ٥٠ · ١٠ · ٢ · ٠٪ (نسبة متبقية)
     توكن الكلام: ١٠ · ٠٪
     كل عتبة تتبعت مرة واحدة بس في اليوم، وبتتسجل في watch_reports عشان تظهر في التطبيق.
  ------------------------------------------------------------ */
  var USAGE_NOTIFY_KEY = "core.usage.notified.v1";
  var USAGE_QUEUE_KEY = "core.usage.queue.v1";
  var USAGE_LIMITS_KEY = "core.usage.limits.v1";
  var USAGE_THRESHOLDS = { work: [70, 50, 10, 2, 0], talk: [10, 0] };
  var SB_NOTIFY_URL = "https://jbmhwoxrvcokvsaerlla.supabase.co";
  var SB_NOTIFY_KEY = "sb_publishable_OSzoNao4Kz4uGyq3m-Lx3g_P4VwBqqa";

  function usageKindOf(task) {
    var t = String(task || "").toLowerCase();
    return (t === "chat" || t === "المحادثة") ? "talk" : "work";
  }

  function usageLimits() {
    var d = {};
    try { d = JSON.parse(localStorage.getItem(USAGE_LIMITS_KEY) || "{}") || {}; } catch (e) { d = {}; }
    var base = usageBudget();
    return { work: Number(d.work) > 0 ? Number(d.work) : base, talk: Number(d.talk) > 0 ? Number(d.talk) : base };
  }

  function usageSetLimits(work, talk) {
    var d = { work: Number(work) || 0, talk: Number(talk) || 0 };
    try { localStorage.setItem(USAGE_LIMITS_KEY, JSON.stringify(d)); } catch (e) {}
    return usageLimits();
  }

  function usageNotifiedLoad() {
    try { return JSON.parse(localStorage.getItem(USAGE_NOTIFY_KEY) || "{}") || {}; } catch (e) { return {}; }
  }

  function usageNotifiedSave(obj) {
    try { localStorage.setItem(USAGE_NOTIFY_KEY, JSON.stringify(obj)); } catch (e) {}
  }

  function usageConsumed(kind) {
    var data = usageLoad();
    var day = usageDay();
    var total = 0;
    (data.calls || []).forEach(function (c) {
      if (c.day !== day) return;
      if (usageKindOf(c.agentKind || c.agent) !== kind) return;
      total += (c.tin || 0) + (c.tout || 0);
    });
    return total;
  }

  function usageQueueLoad() {
    try { return JSON.parse(localStorage.getItem(USAGE_QUEUE_KEY) || "[]") || []; } catch (e) { return []; }
  }

  function usageQueueSave(list) {
    try { localStorage.setItem(USAGE_QUEUE_KEY, JSON.stringify((list || []).slice(-40))); } catch (e) {}
  }

  function usageSession() {
    try {
      if (window.CoreAuth && window.CoreAuth.session) {
        var s = window.CoreAuth.session();
        if (s && s.access_token && s.user && s.user.id) return s;
      }
    } catch (e) {}
    return null;
  }

  function usageSendRow(row) {
    var s = usageSession();
    if (!s) return Promise.resolve(false);
    return fetch(SB_NOTIFY_URL + "/rest/v1/watch_reports", {
      method: "POST",
      headers: {
        "apikey": SB_NOTIFY_KEY,
        "Authorization": "Bearer " + s.access_token,
        "Content-Type": "application/json",
        "Prefer": "return=minimal"
      },
      body: JSON.stringify([{ user_id: s.user.id, title: row.title, kind: row.kind, body: row.body }])
    }).then(function (r) { return r.ok; }, function () { return false; });
  }

  function usageFlushQueue() {
    var q = usageQueueLoad();
    if (!q.length) return Promise.resolve(0);
    var s = usageSession();
    if (!s) return Promise.resolve(0);
    var rest = [];
    var sent = 0;
    var chain = Promise.resolve();
    q.forEach(function (row) {
      chain = chain.then(function () {
        return usageSendRow(row).then(function (ok) { if (ok) sent += 1; else rest.push(row); });
      });
    });
    return chain.then(function () { usageQueueSave(rest); return sent; });
  }

  function usageNotify(kind, pctLeft, consumed, limit, thresholds) {
    var day = usageDay();
    var state = usageNotifiedLoad();
    if (!state[day]) state[day] = {};
    if (!state[day][kind]) state[day][kind] = [];
    var list = thresholds || USAGE_THRESHOLDS[kind] || [];
    var fired = [];
    list.forEach(function (th) {
      if (pctLeft > th) return;
      if (state[day][kind].indexOf(th) !== -1) return;
      state[day][kind].push(th);
      var label = kind === "talk" ? "توكن الكلام" : "توكن الشغل";
      var title = label + ": فاضل " + th + "%";
      var body = "استهلكت " + consumed.toLocaleString("en-US") + " من " + limit.toLocaleString("en-US") +
                 " توكن النهاردة (" + (100 - pctLeft) + "%). فاضل " + pctLeft + "%.";
      var row = { title: title, kind: "usage", body: body, at: Date.now() };
      fired.push(row);
      usageQueueSave(usageQueueLoad().concat([row]));
      try { window.dispatchEvent(new CustomEvent("core:usage-alert", { detail: row })); } catch (e) {}
    });
    if (fired.length) {
      usageNotifiedSave(state);
      usageFlushQueue();
    }
    return fired;
  }

  function usageCheck(thresholdsOverride) {
    var limits = usageLimits();
    var out = [];
    ["work", "talk"].forEach(function (kind) {
      var consumed = usageConsumed(kind);
      var limit = limits[kind] || usageBudget();
      if (!limit) return;
      var pctLeft = Math.max(0, Math.round((limit - consumed) * 100 / limit));
      var th = thresholdsOverride && thresholdsOverride[kind] ? thresholdsOverride[kind] : null;
      out = out.concat(usageNotify(kind, pctLeft, consumed, limit, th));
    });
    return out;
  }

  var USAGE_PROVCAPS_KEY = "core.usage.provcaps.v1";

  function usageProviderCaps() {
    try { return JSON.parse(localStorage.getItem(USAGE_PROVCAPS_KEY) || "{}") || {}; } catch (e) { return {}; }
  }

  function usageSetProviderCap(id, n) {
    var caps = usageProviderCaps();
    caps[id] = Number(n) || 0;
    try { localStorage.setItem(USAGE_PROVCAPS_KEY, JSON.stringify(caps)); } catch (e) {}
    return usageProviders();
  }

  // تقرير لكل مزوّد على حدة: أرقام حقيقية بس من رد المزوّد.
  // النداءات اللي المزوّد مرجّعش فيها عدّاد بتتعد لوحدها (noNumbers) — مش بتتحوّل لرقم مخترع.
  function usageProviders() {
    var data = usageLoad();
    var today = usageDay();
    var monthPrefix = today.slice(0, 7);
    var caps = usageProviderCaps();
    var out = [];
    Object.keys(PROVIDERS).forEach(function (id) {
      var spec = PROVIDERS[id] || {};
      var t = { req: 0, real: 0, noNumbers: 0 };
      var m = { req: 0, real: 0, noNumbers: 0 };
      Object.keys(data.days || {}).forEach(function (day) {
        var b = (data.days[day] || {})[id];
        if (!b) return;
        var real = (b.rtin || 0) + (b.rout || 0);
        var noNum = b.est || 0;
        if (day === today) { t.req += b.req || 0; t.real += real; t.noNumbers += noNum; }
        if (day.slice(0, 7) === monthPrefix) { m.req += b.req || 0; m.real += real; m.noNumbers += noNum; }
      });
      var connected = false;
      try { connected = !!localStorage.getItem(spec.keyStore || ""); } catch (e) {}
      var cap = Number(caps[id]) || 0;
      out.push({
        id: id, label: spec.label || id, free: !!spec.free, connected: connected,
        today: t, month: m, cap: cap,
        remaining: cap ? Math.max(0, cap - m.real) : null,
        pct: cap ? Math.min(100, Math.round(m.real * 100 / cap)) : null
      });
    });
    return out;
  }

  window.CoreUsage = {
    check: usageCheck, notify: usageNotify, limits: usageLimits, setLimits: usageSetLimits,
    flush: usageFlushQueue, THRESHOLDS: USAGE_THRESHOLDS,
    record: usageRecord, patch: usagePatch, stats: usageStats,
    budget: usageBudget, setBudget: usageSetBudget, load: usageLoad,
    providers: usageProviders, setProviderCap: usageSetProviderCap,
    estimate: usageEstimate, KEY: USAGE_KEY, BUDGET_KEY: USAGE_BUDGET_KEY
  };

  /* ---------- ٢) المزوّدون ----------
     كل مزوّد: label، free، keyStore (مكان تخزين المفتاح)، keysUrl،
     models (id + اسم عربي)، و call(key, modelId, prompt) -> Promise<string>.
     الموديلات مأخوذة من توثيق كل مزوّد ومن قائمة OpenRouter نفسها.
  ------------------------------------- */

  var PROVIDERS = {
    groq: {
      label: "مجاني · Groq",
      free: true,
      keyStore: "core.key.groq",
      keysUrl: "https://console.groq.com/keys",
      keyName: "مفتاح Groq",
      placeholder: "gsk_...",
      // قائمة احتياطية بس: القائمة الحقيقية بتيجي من المزوّد بعد حفظ المفتاح.
      // الأسماء دي من كتالوج Groq النهاردة، والموديلات اللي عليها سعر معلن (متاحة للمفاتيح العادية) الأول.
      models: [
        { id: "openai/gpt-oss-120b", label: "GPT-OSS 120B — قوي وسريع" },
        { id: "openai/gpt-oss-20b", label: "GPT-OSS 20B — أسرع وأرخص" },
        { id: "qwen/qwen3.8-27b", label: "Qwen 3.8 — 27B" },
        { id: "llama-3.3-70b-versatile", label: "Llama 3.3 — 70B (لو متاح على حسابك)" }
      ],
      call: function (key, model, messages, maxTokens, system) {
        return openAiShape("https://api.groq.com/openai/v1/chat/completions", key, model, messages, "Groq", maxTokens, system);
      },
      modelsUrl: function () { return "https://api.groq.com/openai/v1/models"; },
      modelsHeaders: function (key) { return { "Authorization": "Bearer " + key }; },
      parseModels: function (data) {
        var list = (data && data.data) || [];
        return list.filter(function (m) {
          return m && m.id && m.active !== false && !/whisper|tts|guard|embed/i.test(m.id);
        }).map(function (m) {
          return { id: m.id, label: m.id, free: true };
        });
      }
    },
    google: {
      label: "مجاني · Google AI Studio",
      free: true,
      keyStore: "core.key.google",
      keysUrl: "https://aistudio.google.com/apikey",
      keyName: "مفتاح Google AI Studio",
      placeholder: "AIza...",
      models: [
        { id: "gemini-flash-lite-latest", label: "Gemini Flash Lite (الأسرع والأخف)" },
        { id: "gemini-flash-latest", label: "Gemini Flash (أقوى)" },
      ],
      call: callGemini,
      modelsUrl: function (key) {
        return "https://generativelanguage.googleapis.com/v1beta/models?key=" + encodeURIComponent(key);
      },
      modelsHeaders: function () { return {}; },
      parseModels: function (data) {
        var list = (data && data.models) || [];
        return list.filter(function (m) {
          return m && m.name && (m.supportedGenerationMethods || []).indexOf("generateContent") !== -1;
        }).map(function (m) {
          return { id: String(m.name).replace(/^models\//, ""), label: m.displayName || m.name, free: true };
        });
      }
    },
    deepseek: {
      label: "DeepSeek (بمفتاحك)",
      free: false,
      keyStore: "core.key.deepseek",
      keysUrl: "https://platform.deepseek.com/api_keys",
      keyName: "مفتاح DeepSeek",
      placeholder: "sk-...",
      models: [
        { id: "deepseek-chat", label: "DeepSeek Chat (سريع)" },
        { id: "deepseek-reasoner", label: "DeepSeek Reasoner (تفكير أعمق)" }
      ],
      call: function (key, model, messages, maxTokens, system) {
        return openAiShape("https://api.deepseek.com/chat/completions", key, model, messages, "DeepSeek", maxTokens, system);
      },
      modelsUrl: function () { return "https://api.deepseek.com/models"; },
      modelsHeaders: function (key) { return { "Authorization": "Bearer " + key }; },
      parseModels: function (data) {
        return ((data && data.data) || []).map(function (m) { return { id: m.id, label: m.id }; });
      }
    },
    anthropic: {
      label: "Claude (بمفتاحك)",
      free: false,
      keyStore: "core.key.anthropic",
      keysUrl: "https://console.anthropic.com/settings/keys",
      keyName: "مفتاح Anthropic",
      placeholder: "sk-ant-...",
      models: [
        { id: "claude-sonnet-4-5", label: "Claude Sonnet 4.5" },
        { id: "claude-haiku-4-5", label: "Claude Haiku 4.5 (سريع)" }
      ],
      call: callClaude,
      modelsUrl: function () { return ""; },
      modelsHeaders: function () { return {}; },
      parseModels: function () { return []; }
    },
    openrouter_free: {
      label: "مجاني · OpenRouter Free",
      free: true,
      keyStore: "core.key.openrouter_free",
      keysUrl: "https://openrouter.ai/keys",
      keyName: "مفتاح OpenRouter",
      placeholder: "sk-or-v1-...",
      models: [
        { id: "google/gemma-4-31b-it:free", label: "Gemma 4 — 31B (مجاني)" },
        { id: "z-ai/glm-5.3:free", label: "GLM 5.3 (مجاني)" },
        { id: "nvidia/nemotron-3-ultra-550b-a55b:free", label: "Nemotron 3 Ultra (مجاني)" }
      ],
      call: function (key, model, messages, maxTokens, system) {
        return openAiShape("https://openrouter.ai/api/v1/chat/completions", key, model, messages, "OpenRouter", maxTokens, system);
      },
      modelsUrl: function () { return "https://openrouter.ai/api/v1/models"; },
      modelsHeaders: function () { return {}; },
      parseModels: function (data) {
        var list = (data && data.data) || [];
        return list.map(function (m) {
          var price = (m && m.pricing) || {};
          var free = String(price.prompt) === "0" && String(price.completion) === "0";
          var mods = (m.architecture && m.architecture.input_modalities) || [];
          return { id: m.id, label: (m.name || m.id), free: free, vision: mods.indexOf("image") !== -1 };
        }).sort(function (a, b) { return (b.free ? 1 : 0) - (a.free ? 1 : 0); });
      }
    },
    openrouter: {
      label: "مدفوع · OpenRouter",
      free: false,
      persist: false,
      keyStore: "core.key.openrouter_paid",
      keysUrl: "https://openrouter.ai/keys",
      keyName: "مفتاح OpenRouter",
      placeholder: "sk-or-v1-...",
      models: [
        { id: "deepseek/deepseek-chat", label: "DeepSeek — رخيص وسريع" },
        { id: "anthropic/claude-sonnet-4.5", label: "Claude Sonnet — الأفضل للواجهات" },
        { id: "moonshotai/kimi-k3.1-pro", label: "Kimi K3.1 Pro — للتحليل" }
      ],
      call: function (key, model, messages, maxTokens, system) {
        return openAiShape("https://openrouter.ai/api/v1/chat/completions", key, model, messages, "OpenRouter", maxTokens, system);
      },
      modelsUrl: function () { return "https://openrouter.ai/api/v1/models"; },
      modelsHeaders: function () { return {}; },
      parseModels: function (data) {
        var list = (data && data.data) || [];
        return list.map(function (m) {
          var price = (m && m.pricing) || {};
          var free = String(price.prompt) === "0" && String(price.completion) === "0";
          var mods = (m.architecture && m.architecture.input_modalities) || [];
          return { id: m.id, label: (m.name || m.id), free: free, vision: mods.indexOf("image") !== -1 };
        }).sort(function (a, b) { return (b.free ? 1 : 0) - (a.free ? 1 : 0); });
      }
    }
  };

  var DEFAULT_PROVIDER = "groq";

  // مفاتيح المزوّدين اللي مابيتحفظوش: في الذاكرة بس، وبتروح مع إعادة تحميل الصفحة.
  var sessionKeys = {};

  // قوائم الموديلات اللي جاية من المزوّد نفسه. لو فشلت، بنرجع للقائمة المحفوظة.
  var liveModels = {};
  var modelNotes = {};

  function modelsFor(providerKey) {
    return liveModels[providerKey] || PROVIDERS[providerKey].models;
  }

  function setModelNote(providerKey, text) {
    modelNotes[providerKey] = text || "";
    document.dispatchEvent(new CustomEvent("core:models-changed", { detail: { provider: providerKey } }));
  }

  async function refreshModels(providerKey) {
    var provider = PROVIDERS[providerKey];
    if (!provider || !provider.modelsUrl) return { ok: false };
    var key = savedKey(providerKey, provider) || "";
    try {
      var response = await fetch(provider.modelsUrl(key), { headers: provider.modelsHeaders(key) });
      if (!response.ok) {
        // مفتاح غلط = رسالة مفتاح، مش رسالة موديل
        setModelNote(providerKey, (response.status === 401 || response.status === 403)
          ? "المفتاح مش مقبول (" + provider.label + ") — القائمة اللي تحت محفوظة من قبل."
          : "مش قادر أجيب قائمة الموديلات دلوقتي — دي قائمة محفوظة، واختيارك شغال عادي.");
        return { ok: false, status: response.status };
      }
      var data = await response.json();
      var models = provider.parseModels(data);
      if (!models.length) {
        setModelNote(providerKey, "المزوّد رجع قائمة موديلات فاضية — دي قائمة محفوظة.");
        return { ok: false, status: 0 };
      }
      liveModels[providerKey] = models;
      setModelNote(providerKey, "");
      return { ok: true, models: models };
    } catch (error) {
      setModelNote(providerKey, "مش قادر أوصل للمزوّد عشان أجيب الموديلات — دي قائمة محفوظة.");
      return { ok: false, status: -1 };
    }
  }

  /* ---------- ٣) التخزين (في المتصفح بس) ---------- */

  /* المفاتيح السرّية (مفاتيح المزوّدين والتوكنات) مبتتحفظش في المتصفح خلاص:
     بتفضل في الذاكرة للتاب الحالي، والمصدر هو حسابك على السيرفر.
     أي نسخة قديمة في التخزين المحلي بتتنقل للذاكرة وتتمسح أول قراءة. */
  var store = {
    _mem: {},
    _secret: /^(core\.key\.|core\.prov\.key\.|path\.gh\.|core\.gh\.)/,
    get: function (name, fallback) {
      if (this._secret.test(name)) {
        if (Object.prototype.hasOwnProperty.call(this._mem, name)) return this._mem[name];
        try {
          var old = localStorage.getItem(name);
          if (old !== null) { this._mem[name] = old; localStorage.removeItem(name); return old; }
        } catch (e) {}
        return fallback;
      }
      try {
        var raw = localStorage.getItem(name);
        return raw === null ? fallback : raw;
      } catch (e) { return fallback; }
    },
    set: function (name, value) {
      if (this._secret.test(name)) {
        this._mem[name] = String(value);
        try { localStorage.removeItem(name); } catch (e) {}
        return true;
      }
      try { localStorage.setItem(name, value); return true; } catch (e) { return false; }
    },
    remove: function (name) {
      if (this._secret.test(name)) {
        delete this._mem[name];
        try { localStorage.removeItem(name); } catch (e) {}
        return;
      }
      try { localStorage.removeItem(name); } catch (e) {}
    }
  };

  function persists(provider) { return provider.persist !== false; }

  function savedKey(providerKey, provider) {
    return persists(provider) ? store.get(provider.keyStore, "") : (sessionKeys[providerKey] || "");
  }

  // تنضيف: أي مفتاح مدفوع اتخزن في نسخة قديمة من الصفحة يتمسح أول ما الصفحة تفتح.
  function dropLegacyPaidKeys() {
    store.remove("core.key.openrouter_paid");
    store.remove("core.key.openrouter");
  }

  function loadHistory() {
    try {
      var parsed = JSON.parse(store.get(STORE.history, "[]"));
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) { return []; }
  }

  function saveHistory(list) {
    store.set(STORE.history, JSON.stringify(list.slice(0, MAX_HISTORY)));
  }

  /* ---------- ٣ب) المحادثات ----------
     كل محادثة: { id, title, at, model, messages: [{ role, content, at }] }
     محفوظة في المتصفح بس، والأحدث فوق.
  ------------------------------------- */

  var MAX_THREADS = 30;
  var MAX_CONTEXT_CHARS = 24000; // سقف سياق الطلب: أقدم الرسايل بتتشال الأول

  function loadThreads() {
    try {
      var parsed = JSON.parse(store.get(STORE.threads, "[]"));
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) { return []; }
  }

  function saveThreads(list) {
    store.set(STORE.threads, JSON.stringify(list.slice(0, MAX_THREADS)));
  }

  function currentThreadId() { return store.get(STORE.current, ""); }

  function setCurrentThreadId(id) {
    if (id) store.set(STORE.current, id);
    else store.remove(STORE.current);
  }

  // بناخد أحدث رسايل في حدود السقف، والباقي (الأقدم) بيتشال.
  function trimMessages(messages) {
    var out = [];
    var used = 0;
    for (var i = messages.length - 1; i >= 0; i--) {
      var item = messages[i];
      var size = String(item.content || "").length;
      if (out.length && used + size > MAX_CONTEXT_CHARS) break;
      used += size;
      out.unshift({
        role: item.role,
        content: item.content,
        wire: item.wire,
        parts: item.parts
      });
    }
    return out;
  }

  function titleFor(text) {
    var clean = String(text || "").replace(/\s+/g, " ").trim();
    return clean.length > 60 ? clean.slice(0, 60) + "…" : clean;
  }

  // تحويل "آخر الأوامر" القديمة لمحادثات، مرة واحدة بس.
  function migrateHistory() {
    var old = loadHistory();
    if (!old.length || loadThreads().length) return;
    var threads = old.slice(0, MAX_THREADS).map(function (item, index) {
      return {
        id: "h" + (Date.now() - index),
        title: titleFor(item.prompt),
        at: item.at,
        model: item.model,
        messages: [
          { role: "user", content: item.prompt, at: item.at },
          { role: "assistant", content: item.answer || "", at: item.at }
        ]
      };
    });
    saveThreads(threads);
    store.remove(STORE.history);
  }

  /* ---------- ٤) الأخطاء بالعربي ---------- */

  function friendlyError(status, providerLabel, providerKey) {
    var where = providerLabel ? " (" + providerLabel + ")" : "";
    // Google بترجع 400 لما المفتاح غلط، وباقي المزوّدين 401/403
    if (status === 400 && providerKey === "google") {
      return "المفتاح مش مقبول عند Google AI Studio. راجع إنك نسخته كامل من aistudio.google.com/apikey.";
    }
    if (status === 401 || status === 403) {
      return "المفتاح مش مقبول" + where + ". راجع إنك نسخته كامل، أو اعمل مفتاح جديد.";
    }
    if (status === 402) {
      return "الرصيد خلص أو السقف اللي حددته للمفتاح اتعداه" + where + ". اشحن أو ارفع السقف، أو جرّب مزوّد مجاني.";
    }
    if (status === 429) {
      return "الحصة المجانية خلصت أو الطلبات كتير دلوقتي" + where + ". استنى شوية (أو لبكرة لو الحصة اليومية) وجرب تاني.";
    }
    if (status === 404) {
      return "الموديل ده مش متاح" + where + " دلوقتي. اختار موديل تاني من القائمة.";
    }
    if (status >= 500) {
      return "خدمة المزوّد مش متاحة دلوقتي" + where + ". جرب تاني بعد شوية.";
    }
    return "حصلت مشكلة مش متوقعة (كود " + status + ")" + where + ". جرب تاني.";
  }

  /* ---------- ٥) نداء كل مزوّد ---------- */

  // الشكل المتوافق مع OpenAI: Groq و OpenRouter
  // بيرجع { text, truncated } — truncated معناها إن الرد وقف عند أقصى طول.
  async function openAiShape(url, key, model, messages, providerLabel, maxTokens, system) {
    var body = {
      model: model,
      messages: [{ role: "system", content: system || SYSTEM }].concat(messages.map(function (item) {
        return { role: item.role, content: item.wire || item.content };
      })),
      max_tokens: maxTokens,
      temperature: 0.2
    };
    var response = await postChat(url, { "Content-Type": "application/json", "Authorization": "Bearer " + key }, body);
    if (!response.ok) {
      var failure = new Error(friendlyError(response.status, providerLabel, ""));
      if (response.status === 404) failure.modelMissing = true;
      throw failure;
    }
    var data = await response.json();
    var choice = data && data.choices && data.choices[0];
    var answer = choice && choice.message ? String(choice.message.content || "").trim() : "";
    if (!answer) throw new Error("الرد وصل فاضي. جرب تاني أو غيّر الموديل.");
    var reason = String(choice.finish_reason || "");
    var oaUsage = (data && data.usage) || null;
    var oaCall = null;
    try {
      oaCall = usageRecord(providerLabel, model,
        oaUsage && (oaUsage.prompt_tokens || oaUsage.input_tokens),
        oaUsage && (oaUsage.completion_tokens || oaUsage.output_tokens),
        !(oaUsage && (oaUsage.total_tokens || oaUsage.prompt_tokens)),
        JSON.stringify(body.messages) + " " + answer);
    } catch (e) {}
    return { text: answer, truncated: reason === "length" || reason === "max_tokens", call: oaCall };
  }

  // نداء واحد، ولو المزوّد رفض سقف التوكنز بنجرب تاني بسقف أصغر بدل ما الطلب يفشل.
  async function postChat(url, headers, body) {
    var response;
    /* مهلة على نداء الموديل: من غيرها الطلب يعلّق للأبد لو المزوّد ما ردّش */
    var ctl = (typeof AbortController === "function") ? new AbortController() : null;
    var timer = ctl ? setTimeout(function () { try { ctl.abort(); } catch (e) {} }, 28000) : 0;
    try {
      response = await fetch(url, { method: "POST", headers: headers, body: JSON.stringify(body), signal: ctl ? ctl.signal : undefined });
    } catch (networkError) {
      if (networkError && networkError.name === "AbortError") throw new Error("المزوّد اتأخر أكتر من ٢٨ ثانية — وقفنا الطلب بدل ما يعلّق. جرّب تاني.");
      throw new Error("مفيش اتصال بالإنترنت، أو المتصفح منع الطلب. راجع الاتصال وجرب تاني.");
    } finally { if (timer) clearTimeout(timer); }
    if (response.ok) return response;
    var detail = "";
    try { detail = await response.text(); } catch (e) {}
    var canRetry = (response.status === 400 || response.status === 413)
      && body.max_tokens > MAX_TOKENS_RETRY
      && /token/i.test(detail);
    if (!canRetry) return response;
    var ctl2 = (typeof AbortController === "function") ? new AbortController() : null;
    var timer2 = ctl2 ? setTimeout(function () { try { ctl2.abort(); } catch (e) {} }, 28000) : 0;
    try {
      return await fetch(url, {
        method: "POST",
        headers: headers,
        body: JSON.stringify(Object.assign({}, body, { max_tokens: MAX_TOKENS_RETRY })),
        signal: ctl2 ? ctl2.signal : undefined
      });
    } catch (networkError) {
      if (networkError && networkError.name === "AbortError") throw new Error("المزوّد اتأخر أكتر من ٢٨ ثانية — وقفنا الطلب بدل ما يعلّق. جرّب تاني.");
      throw new Error("مفيش اتصال بالإنترنت، أو المتصفح منع الطلب. راجع الاتصال وجرب تاني.");
    } finally { if (timer2) clearTimeout(timer2); }
  }

  // Google AI Studio (Gemini): شكل مختلف
  async function callGemini(key, model, messages, maxTokens, system) {
    var url = "https://generativelanguage.googleapis.com/v1beta/models/"
      + encodeURIComponent(model) + ":generateContent?key=" + encodeURIComponent(key);
    var contents = messages.map(function (item) {
      var parts;
      if (item.parts) {
        parts = item.parts.map(function (part) {
          return part.type === "text"
            ? { text: part.text }
            : { inline_data: { mime_type: part.mime, data: part.data } };
        });
      } else {
        parts = [{ text: item.content }];
      }
      return { role: item.role === "assistant" ? "model" : "user", parts: parts };
    });
    var response;
    var gctl = (typeof AbortController === "function") ? new AbortController() : null;
    var gtimer = gctl ? setTimeout(function () { try { gctl.abort(); } catch (e) {} }, 28000) : 0;
    try {
      response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: gctl ? gctl.signal : undefined,
        body: JSON.stringify({
          system_instruction: { parts: [{ text: system || SYSTEM }] },
          contents: contents,
          generationConfig: { temperature: 0.2, maxOutputTokens: maxTokens }
        })
      });
    } catch (networkError) {
      if (networkError && networkError.name === "AbortError") throw new Error("المزوّد اتأخر أكتر من ٢٨ ثانية — وقفنا الطلب بدل ما يعلّق. جرّب تاني.");
      throw new Error("مفيش اتصال بالإنترنت، أو المتصفح منع الطلب. راجع الاتصال وجرب تاني.");
    } finally { if (gtimer) clearTimeout(gtimer); }
    if (!response.ok) {
      var geminiFailure = new Error(friendlyError(response.status, "Google AI Studio", "google"));
      if (response.status === 404) geminiFailure.modelMissing = true;
      throw geminiFailure;
    }
    var data = await response.json();
    var candidate = data && data.candidates && data.candidates[0];
    var parts = candidate && candidate.content && candidate.content.parts;
    var text = Array.isArray(parts)
      ? parts.map(function (part) { return part.text || ""; }).join("").trim()
      : "";
    if (!text) throw new Error("الرد وصل فاضي. جرب تاني أو غيّر الموديل.");
    var reason = String((candidate && candidate.finishReason) || "");
    var gUsage = (data && data.usageMetadata) || null;
    var gCall = null;
    try {
      gCall = usageRecord("Google AI Studio", model,
        gUsage && gUsage.promptTokenCount, gUsage && gUsage.candidatesTokenCount,
        !(gUsage && gUsage.totalTokenCount),
        JSON.stringify(contents) + " " + text);
    } catch (e) {}
    return { text: text, truncated: reason === "MAX_TOKENS", call: gCall };
  }


  // Anthropic (Claude): شكل مختلف عن OpenAI
  async function callClaude(key, model, messages, maxTokens, system) {
    var response;
    var cctl = (typeof AbortController === "function") ? new AbortController() : null;
    var ctimer = cctl ? setTimeout(function () { try { cctl.abort(); } catch (e) {} }, 28000) : 0;
    try {
      response = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        signal: cctl ? cctl.signal : undefined,
        headers: {
          "Content-Type": "application/json",
          "x-api-key": key,
          "anthropic-version": "2023-06-01",
          "anthropic-dangerous-direct-browser-access": "true"
        },
        body: JSON.stringify({
          model: model,
          max_tokens: Math.min(maxTokens || 4096, 8192),
          system: system || SYSTEM,
          messages: (messages || []).filter(function (item) { return !item.parts; }).map(function (item) {
            return { role: item.role === "assistant" ? "assistant" : "user", content: String(item.content || "") };
          })
        })
      });
    } catch (networkError) {
      if (networkError && networkError.name === "AbortError") throw new Error("المزوّد اتأخر أكتر من ٢٨ ثانية — وقفنا الطلب بدل ما يعلّق. جرّب تاني.");
      throw new Error("مفيش اتصال بالإنترنت، أو المتصفح منع الطلب. راجع الاتصال وجرب تاني.");
    } finally { if (ctimer) clearTimeout(ctimer); }
    if (!response.ok) throw new Error(friendlyError(response.status, "Anthropic", "anthropic"));
    var data = await response.json();
    var text = ((data && data.content) || []).map(function (part) { return part.text || ""; }).join("").trim();
    if (!text) throw new Error("الرد وصل فاضي. جرب تاني أو غيّر الموديل.");
    var cUsage = (data && data.usage) || null;
    var cCall = null;
    try {
      cCall = usageRecord("Anthropic", model,
        cUsage && cUsage.input_tokens, cUsage && cUsage.output_tokens,
        !(cUsage && (cUsage.input_tokens || cUsage.output_tokens)),
        JSON.stringify(messages) + " " + text);
    } catch (e) {}
    return { text: text, truncated: data && data.stop_reason === "max_tokens", call: cCall };
  }

  /* ---------- ٦) أدوات صغيرة ---------- */

  function $(id) { return document.getElementById(id); }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function stamp() {
    return new Date().toLocaleString("ar-EG-u-nu-latn", { dateStyle: "short", timeStyle: "short" });
  }

  function currentProvider() {
    var chosen = store.get(STORE.provider, DEFAULT_PROVIDER);
    return PROVIDERS[chosen] ? chosen : DEFAULT_PROVIDER;
  }

  /* ---------- ٦ب) الأدوات الحقيقية ----------
     الأدوات هنا بتشتغل فعلاً: بحث في الويب، قراءة ملف، حفظ ملاحظة،
     إنشاء مهمة، والطقس. الموديل بيطلب الأداة بسطر JSON لوحده،
     والصفحة بتنفذها وترجّع النتيجة، وبعدها الموديل بيكتب الجواب.
     كل أداة اشتغلت بتظهر في المحادثة باسمها ونتيجتها.

     عايز تضيف أداة جديدة؟ ضيف عنصر في TOOL_DEFS بس، ومفيش أي حاجة تانية.
  ------------------------------------- */

  var TOOL_STORE = { notes: "core.notes", tasks: "core.tasks", files: "core.files", log: "core.toollog" };
  var MAX_TOOL_STEPS = 4;


  function loadList(name) {
    try {
      var parsed = JSON.parse(store.get(name, "[]"));
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) { return []; }
  }

  function saveList(name, list) { store.set(name, JSON.stringify(list)); }

  function newId(prefix) { return prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

  function toolStamp() {
    try { return new Date().toLocaleString("ar-EG-u-nu-latn", { dateStyle: "short", timeStyle: "short" }); }
    catch (e) { return new Date().toISOString(); }
  }

  // نداء JSON مع مهلة: أي أداة بتفشل بهدوء بدل ما تعلّق المحادثة
  async function fetchJson(url, ms) {
    var controller = typeof AbortController === "function" ? new AbortController() : null;
    var timer = setTimeout(function () { if (controller) controller.abort(); }, ms || 12000);
    try {
      var response = await fetch(url, {
        signal: controller ? controller.signal : undefined,
        headers: { "Accept": "application/json" }
      });
      if (!response.ok) return null;
      return await response.json();
    } catch (error) {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  // تنظيف نص النتايج من وسوم HTML والرموز اللي بترجع من المصادر
  function cleanText(text) {
    return String(text || "")
      .replace(/<[^>]+>/g, "")
      .replace(/&nbsp;/g, " ")
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&amp;/g, "&")
      .replace(/\s+/g, " ")
      .trim();
  }

  // وكيل بحث اختياري بيرجّع نتايج ويب حقيقية بصيغة JSON (مش مربوط بأي مزوّد بعينه)
  async function proxySearch(proxy, query) {
    var url = proxy + (proxy.indexOf("?") === -1 ? "?" : "&") + "q=" + encodeURIComponent(query);
    var data = await fetchJson(url, 12000);
    if (!data || !Array.isArray(data.results)) return [];
    return data.results.slice(0, 6).map(function (item) {
      return {
        title: cleanText(item.title),
        snippet: cleanText(item.snippet),
        url: String(item.url || "")
      };
    }).filter(function (item) { return item.title && /^https?:/i.test(item.url); });
  }

  async function wikiSearch(query, lang) {
    var url = "https://" + lang + ".wikipedia.org/w/api.php?action=query&list=search&srsearch="
      + encodeURIComponent(query) + "&srlimit=4&srprop=snippet&format=json&origin=*";
    var data = await fetchJson(url, 11000);
    var hits = (data && data.query && data.query.search) || [];
    return hits.map(function (hit) {
      return {
        title: hit.title,
        snippet: cleanText(hit.snippet).slice(0, 220),
        url: "https://" + lang + ".wikipedia.org/wiki/" + encodeURIComponent(String(hit.title).replace(/ /g, "_"))
      };
    });
  }

  async function ddgAnswer(query) {
    var data = await fetchJson("https://api.duckduckgo.com/?q=" + encodeURIComponent(query)
      + "&format=json&no_html=1&skip_disambig=1", 9000);
    if (!data) return null;
    if (data.AbstractText) return { title: data.Heading || query, text: data.AbstractText, url: data.AbstractURL || "" };
    var topics = data.RelatedTopics || [];
    for (var i = 0; i < topics.length; i++) {
      if (topics[i] && topics[i].Text) return { title: data.Heading || query, text: topics[i].Text, url: topics[i].FirstURL || "" };
    }
    return null;
  }

  async function stackSearch(query) {
    var url = "https://api.stackexchange.com/2.3/search/advanced?order=desc&sort=relevance&q="
      + encodeURIComponent(query) + "&site=stackoverflow&pagesize=3&filter=default";
    var data = await fetchJson(url, 9000);
    var items = (data && data.items) || [];
    return items.map(function (item) {
      return {
        title: cleanText(item.title),
        snippet: cleanText(item.title).slice(0, 200) + (item.is_answered ? " — فيه جواب مقبول" : ""),
        url: item.link
      };
    });
  }

  async function toolSearch(args) {
    var query = String(args.query || args.q || "").trim();
    if (!query) return { ok: false, text: "مفيش كلمة بحث في الطلب." };
    var lines = [];
    var sources = [];
    var count = 0;

    var proxy = String(store.get("core.search.proxy", "") || "").trim();
    if (proxy) {
      var proxied = await proxySearch(proxy, query);
      if (proxied.length) {
        sources.push("بحث الويب");
        proxied.forEach(function (item) {
          count += 1;
          lines.push("[" + count + "] " + item.title + "\n" + (item.snippet || "") + "\n" + item.url);
        });
      }
    }

    var hits = await wikiSearch(query, "ar");
    var usedLang = "ar";
    if (!hits.length) { hits = await wikiSearch(query, "en"); usedLang = "en"; }
    if (hits.length) {
      sources.push(usedLang === "ar" ? "ويكيبيديا عربي" : "ويكيبيديا إنجليزي");
      hits.forEach(function (hit) {
        count += 1;
        lines.push("[" + count + "] " + hit.title + "\n" + hit.snippet + "\n" + hit.url);
      });
    }

    var answer = await ddgAnswer(query);
    if (answer) {
      sources.push("DuckDuckGo");
      count += 1;
      lines.push("[" + count + "] " + answer.title + "\n" + answer.text + (answer.url ? "\n" + answer.url : ""));
    }

    if (/[a-z]/i.test(query) && count < 4) {
      var stack = await stackSearch(query);
      if (stack.length) {
        sources.push("Stack Overflow");
        stack.forEach(function (item) {
          count += 1;
          lines.push("[" + count + "] " + item.title + "\n" + item.url);
        });
      }
    }

    if (!count) {
      return { ok: false, text: "مفيش نتايج عن «" + query + "» من المصادر المتاحة (ويكيبيديا وDuckDuckGo). جرّب كلمات تانية أو أوضح." };
    }
    return {
      ok: true,
      items: count,
      note: count + " نتيجة · " + sources.join(" + "),
      text: "نتايج البحث عن «" + query + "» من " + sources.join(" + ") + ":\n\n" + lines.join("\n\n")
    };
  }

  var WEATHER_WORDS = {
    0: "صحو", 1: "صحو غالباً", 2: "غيوم متفرقة", 3: "غائم", 45: "شبورة", 48: "شبورة متجمدة",
    51: "رذاذ خفيف", 53: "رذاذ", 55: "رذاذ كثيف", 61: "مطر خفيف", 63: "مطر", 65: "مطر غزير",
    66: "مطر متجمد", 67: "مطر متجمد غزير", 71: "تلج خفيف", 73: "تلج", 75: "تلج كثيف",
    80: "زخات مطر خفيفة", 81: "زخات مطر", 82: "زخات مطر غزيرة", 95: "عاصفة رعدية", 96: "عاصفة رعدية مع تلج"
  };

  async function toolWeather(args) {
    var place = String(args.city || args.place || "القاهرة").trim();
    var geo = await fetchJson("https://geocoding-api.open-meteo.com/v1/search?count=1&language=ar&format=json&name="
      + encodeURIComponent(place), 10000);
    var hit = geo && geo.results && geo.results[0];
    if (!hit) return { ok: false, text: "مش لاقي مكان اسمه «" + place + "»." };
    var url = "https://api.open-meteo.com/v1/forecast?latitude=" + hit.latitude + "&longitude=" + hit.longitude
      + "&current=temperature_2m,relative_humidity_2m,wind_speed_10m,weather_code"
      + "&daily=temperature_2m_max,temperature_2m_min&forecast_days=1&timezone=auto";
    var data = await fetchJson(url, 10000);
    if (!data || !data.current) return { ok: false, text: "خدمة الطقس مش راجعة دلوقتي. جرب تاني." };
    var current = data.current;
    var daily = (data.daily && data.daily.temperature_2m_max) ? data.daily : null;
    var words = WEATHER_WORDS[current.weather_code] || "حالة مش معروفة";
    var where = (hit.name || place) + (hit.country ? " · " + hit.country : "");
    var text = "الطقس في " + where + ": " + Math.round(current.temperature_2m) + "° مئوية، " + words
      + "، رطوبة " + Math.round(current.relative_humidity_2m) + "٪، رياح " + Math.round(current.wind_speed_10m) + " كم/س";
    if (daily) text += ". النهاردة من " + Math.round(daily.temperature_2m_min[0]) + "° لـ " + Math.round(daily.temperature_2m_max[0]) + "°";
    return { ok: true, note: where, text: text + "." };
  }

  function toolSaveNote(args) {
    var title = String(args.title || args.name || "").trim();
    var body = String(args.text || args.body || args.note || args.content || "").trim();
    if (!title && !body) return { ok: false, text: "مفيش حاجة تتحفظ." };
    if (!title) title = titleFor(body);
    var notes = loadList(TOOL_STORE.notes);
    var existing = null;
    notes.forEach(function (note) { if (!existing && note.title === title) existing = note; });
    if (existing) {
      existing.text = body || existing.text;
      existing.at = toolStamp();
    } else {
      notes.unshift({ id: newId("n"), title: title, text: body, at: toolStamp() });
    }
    saveList(TOOL_STORE.notes, notes.slice(0, 200));
    document.dispatchEvent(new CustomEvent("core:tools-changed"));
    return {
      ok: true,
      note: existing ? "اتحدّثت" : "اتحفظت",
      text: (existing ? "اتحدّثت الملاحظة «" : "اتحفظت ملاحظة «") + title + "» في قسم الأدوات."
    };
  }

  function toolListNotes() {
    var notes = loadList(TOOL_STORE.notes);
    if (!notes.length) return { ok: true, text: "مفيش ملاحظات محفوظة لسه." };
    return {
      ok: true,
      items: notes.length,
      note: notes.length + " ملاحظة",
      text: "الملاحظات المحفوظة:\n" + notes.slice(0, 20).map(function (note, index) {
        return (index + 1) + ") " + note.title + (note.text ? " — " + String(note.text).slice(0, 120) : "") + " (" + note.at + ")";
      }).join("\n")
    };
  }

  function toolCreateTask(args) {
    var title = String(args.title || args.task || args.text || args.name || "").trim();
    if (!title) return { ok: false, text: "مفيش عنوان للمهمة." };
    var when = String(args.when || args.due || args.date || "").trim();
    var tasks = loadList(TOOL_STORE.tasks);
    tasks.unshift({ id: newId("t"), title: title, when: when, done: false, at: toolStamp() });
    saveList(TOOL_STORE.tasks, tasks.slice(0, 300));
    document.dispatchEvent(new CustomEvent("core:tools-changed"));
    return {
      ok: true,
      note: "اتضافت",
      text: "اتضافت مهمة «" + title + "»" + (when ? " — " + when : "") + " في قسم الأدوات."
    };
  }

  function toolListTasks() {
    var tasks = loadList(TOOL_STORE.tasks);
    var open = tasks.filter(function (task) { return !task.done; });
    if (!open.length) return { ok: true, text: "مفيش مهام مفتوحة." };
    return {
      ok: true,
      items: open.length,
      note: open.length + " مهمة مفتوحة",
      text: "المهام المفتوحة:\n" + open.slice(0, 20).map(function (task, index) {
        return (index + 1) + ") " + task.title + (task.when ? " — " + task.when : "");
      }).join("\n")
    };
  }

  // أي ملف نصي بيرفعه بيتحفظ في المكتبة، عشان أداة read_file تلاقيه بعدين
  function saveFileToLibrary(att) {
    if (!att || att.kind !== "text" || !att.text) return;
    var files = loadList(TOOL_STORE.files).filter(function (file) { return file.name !== att.name; });
    files.unshift({ id: newId("f"), name: att.name, text: String(att.text).slice(0, 120000), at: toolStamp() });
    saveList(TOOL_STORE.files, files.slice(0, 30));
    document.dispatchEvent(new CustomEvent("core:tools-changed"));
  }

  function toolReadFile(args) {
    var name = String(args.name || args.file || args.title || "").trim();
    var files = loadList(TOOL_STORE.files);
    if (!files.length) {
      return { ok: false, text: "مفيش ملفات محفوظة. أول ما ترفق ملف نصي في المحادثة بيتحفظ هنا لوحده." };
    }
    var names = files.map(function (file) { return file.name; }).join("، ");
    if (!name) return { ok: true, note: files.length + " ملف", text: "الملفات المحفوظة: " + names };
    var lower = name.toLowerCase();
    var hit = null;
    files.forEach(function (file) {
      var fileName = String(file.name || "").toLowerCase();
      if (!hit && (fileName.indexOf(lower) !== -1 || lower.indexOf(fileName) !== -1)) hit = file;
    });
    if (!hit) return { ok: false, text: "مفيش ملف اسمه «" + name + "». الموجود: " + names };
    return {
      ok: true,
      note: hit.name,
      text: "محتوى «" + hit.name + "»:\n\n" + String(hit.text || "").slice(0, 12000)
    };
  }

  /* ---------- ٦ج) أدوات التطبيق (v3.28.0) ----------
     الشات بينفّذ مش بس يتكلم: بيضيف مهمة أتمتة، بيضيف مراقبة،
     بيحفظ في مكتبة المعرفة ويسألها، بيدور في الويب، بيقرا التقارير
     والمهام، وبيجهّز طلب بناء (والتنفيذ بموافقة المستخدم).
  ---------------------------------------------- */

  function needModule(module, label) {
    if (!module) throw new Error(label + " مش محمّلة في الصفحة — اعمل refresh وجرب تاني.");
    return module;
  }

  async function toolAutomationTask(args) {
    var raw = String(args.text || args.request || args.title || "").trim();
    if (!raw) throw new Error("محتاج وصف المهمة: مثلاً «راقب سعر الذهب كل يوم ٩ الصبح وقولّي».");
    var tasks = needModule(window.CoreTasks, "الأتمتة");
    var job = tasks.parse(raw);
    if (!job || job.error) throw new Error((job && job.error) || "مش فاهم المهمة، اكتبها بصيغة أوضح.");
    await tasks.add(job);
    return "اتضافت مهمة أتمتة: " + tasks.describe(job);
  }

  async function toolAddWatch(args) {
    var url = String(args.url || args.link || "").trim();
    if (!/^https?:\/\//i.test(url)) throw new Error("محتاج لينك كامل بيبدأ بـ http أو https.");
    var monitor = needModule(window.CoreMonitor, "المراقبة");
    var needle = String(args.needle || args.word || "").trim();
    var every = String(args.every || "day") === "hour" ? "hour" : "day";
    var clean = monitor.cleanUrl ? monitor.cleanUrl(url) : url;
    await monitor.add(clean, needle, every);
    return "بقيت بتابع " + clean + (needle ? " وأي ظهور لكلمة «" + needle + "»" : " وأي تغيير في الصفحة")
      + " — بفحص كل " + (every === "hour" ? "ساعة" : "يوم") + "، والتنبيه بيوصلك هنا.";
  }

  async function toolKbAdd(args) {
    var text = String(args.text || args.body || args.content || "").trim();
    if (text.length < 10) throw new Error("النص قصير جداً — اكتب النص اللي عايز تحفظه.");
    var title = String(args.title || "").trim() || text.slice(0, 40);
    var kb = needModule(window.CoreKB, "المكتبة");
    await kb.save(title, text, "chat");
    var indexed = 0;
    try { indexed = await kb.index(); } catch (error) { indexed = 0; }
    return "اتحفظ في مكتبتك: «" + title + "»"
      + (indexed ? " واتفهرس (" + indexed + " قطعة) فبقى قابل للسؤال بالمعنى." : " — الفهرسة محتاجة الوكيل على كلاودفلير شغال، والبحث بالكلمات شغال.");
  }

  async function toolKbAsk(args) {
    var question = String(args.question || args.q || args.text || "").trim();
    if (!question) throw new Error("اكتب السؤال اللي عايز تسأله لمكتبتك.");
    var kb = needModule(window.CoreKB, "المكتبة");
    var result = await kb.ask(question);
    var answer = (result && result.answer) || "";
    if (answer) return answer;
    var chunks = (result && result.chunks) || [];
    if (chunks.length) {
      return "أقرب حاجة في مكتبتك:\n" + chunks.slice(0, 3).map(function (chunk, index) {
        return "[" + (index + 1) + "] " + String(chunk.body || "").slice(0, 200);
      }).join("\n");
    }
    return "مفيش حاجة في مكتبتك عن السؤال ده.";
  }

  async function toolWebSearchTool(args) {
    var query = String(args.query || args.q || "").trim();
    if (!query) throw new Error("اكتب اللي عايز أدور عليه.");
    var research = needModule(window.CoreResearch, "البحث");
    var list = await research.search(query);
    if (!list || !list.length) throw new Error("مفيش نتايج للبحث ده.");
    return list.slice(0, 5).map(function (item, index) {
      return (index + 1) + ") " + (item.title || item.url || "") + "\n" + String(item.snippet || "").slice(0, 220) + "\n" + (item.url || "");
    }).join("\n\n");
  }

  async function toolStatusRead() {
    var home = needModule(window.CoreHome, "الرئيسية");
    var report = (await home.load()) || {};
    var lines = [];
    var tasks = (report.tasks && report.tasks.all) || [];
    lines.push(tasks.length ? "المهام (" + tasks.length + "):" : "مفيش مهام شغالة.");
    tasks.slice(0, 5).forEach(function (task) { lines.push("• " + (task.title || "مهمة") + (task.enabled === false ? " (موقوفة)" : "")); });
    var reports = report.reports || [];
    if (reports.length) {
      lines.push("آخر التقارير:");
      reports.slice(0, 3).forEach(function (item) {
        lines.push("• " + (item.title || "تقرير") + " — " + String(item.body || "").slice(0, 220));
      });
    } else lines.push("مفيش تقارير لسه.");
    if (report.docs !== undefined && report.docs !== null) lines.push("المكتبة: " + report.docs + " مستند");
    return lines.join("\n");
  }

  async function toolPrepareBuild(args) {
    var prompt = String(args.prompt || args.request || args.text || "").trim();
    if (prompt.length < 8) throw new Error("اكتب طلب البناء بالتفصيل: عايز إيه بالظبط.");
    var input = document.getElementById("build-input");
    if (!input) throw new Error("تاب البناء مش موجود في الصفحة.");
    input.value = prompt;
    var opener = document.querySelector('[data-open="build"]');
    if (opener) opener.click();
    return "جهزت طلب البناء في تاب البناء: «" + prompt.slice(0, 90) + "». التنفيذ محتاج موافقتك — اضغط «خطط» وبعدها «نفّذ».";
  }


  /* ---------- ٦ز) موجّه الموديلات (v3.33.0) ----------
     مكان واحد للمفاتيح: كل نوع شغل (كود، كتابة، مواقع، تحليل، رسايل)
     بيلاقي الموديل الأنسب من المفاتيح اللي المستخدم حاططها. مفيش مفتاح؟
     بيرجع للمزوّد المختار في الإعدادات. أي مفتاح جديد (DeepSeek/Claude)
     بيتقرا لوحده أول ما يتحفظ.
  ---------------------------------------------- */

  // الترتيب ده مبني على اختبار حقيقي لكل موديل (28/12/2026):
  // google:gemini-flash-lite-latest = 200 في أقل من ثانية · groq:openai/gpt-oss-120b = 200
  // gemini-2.5-flash وgemini-2.5-pro بيرجعوا 404 "no longer available to new users"،
  // وopenrouter بيرجع 402 رصيد صفر — فمش موجودين في أي سلسلة.
  var TASK_ROUTES = {
    code: ["google:gemini-flash-lite-latest", "groq:openai/gpt-oss-120b", "anthropic:claude-sonnet-4-5", "deepseek:deepseek-chat"],
    write: ["google:gemini-flash-lite-latest", "groq:openai/gpt-oss-120b", "anthropic:claude-sonnet-4-5"],
    site: ["google:gemini-flash-lite-latest", "groq:openai/gpt-oss-120b", "anthropic:claude-sonnet-4-5"],
    analyze: ["google:gemini-flash-lite-latest", "groq:openai/gpt-oss-120b", "deepseek:deepseek-reasoner"],
    message: ["google:gemini-flash-lite-latest", "groq:openai/gpt-oss-120b", "anthropic:claude-haiku-4-5"],
    plan: ["google:gemini-flash-lite-latest", "groq:openai/gpt-oss-120b", "anthropic:claude-sonnet-4-5", "deepseek:deepseek-chat"]
  };

  var TASK_LABELS = { code: "كود", write: "كتابة محتوى", site: "مواقع", analyze: "تحليل", message: "إيميلات ورسايل", plan: "تخطيط" };

  function routeFor(task) {
    var pinned = store.get("core.route." + task, "");
    if (pinned && pinned.indexOf(":") > -1) {
      var cut = pinned.indexOf(":");
      var pinnedKey = pinned.slice(0, cut);
      var pinnedModel = pinned.slice(cut + 1);
      if (PROVIDERS[pinnedKey] && savedKey(pinnedKey, PROVIDERS[pinnedKey])) {
        return { providerKey: pinnedKey, provider: PROVIDERS[pinnedKey], model: pinnedModel, pinned: true };
      }
    }
    var chain = TASK_ROUTES[task] || TASK_ROUTES.write;
    for (var i = 0; i < chain.length; i++) {
      var cut2 = chain[i].indexOf(":");
      var providerKey = chain[i].slice(0, cut2);
      var modelId = chain[i].slice(cut2 + 1);
      var provider = PROVIDERS[providerKey];
      if (provider && savedKey(providerKey, provider)) {
        return { providerKey: providerKey, provider: provider, model: modelId, pinned: false };
      }
    }
    var fallbackKey = currentProvider();
    var fallback = PROVIDERS[fallbackKey];
    return {
      providerKey: fallbackKey,
      provider: fallback,
      model: (fallback.models[0] && fallback.models[0].id) || "",
      pinned: false,
      fallback: true
    };
  }

  // هل الخطأ معناه إن المفتاح خلص حده أو المزوّد رفض؟ (وقتها نبدّل مفتاح)
  function isCapOrRefusal(error) {
    var status = error && (error.status || error.statusCode);
    if (status === 429 || status === 401 || status === 403 || status === 402) return true;
    var text = String((error && (error.message || error.error)) || error || "").toLowerCase();
    return /rate.?limit|quota|too many|insufficient|credit|exceeded|unauthor|401|402|403|429/.test(text)
      || /الحصة|خلصت|حد الاستخدام|الطلبات كتير|مش مسموح|مرفوض|مش مقبول|مش صحيح|غير صالح|مش متاح|مش شغال/.test(String((error && (error.message || error.error)) || error || ""));
  }

  function projectCandidates() {
    var list = (window.CoreKeys && window.CoreKeys.projectKeys) ? window.CoreKeys.projectKeys() : [];
    return list.filter(function (item) { return !!PROVIDERS[item.provider]; })
      .map(function (item) {
        var provider = PROVIDERS[item.provider];
        return { providerKey: item.provider, provider: provider, model: (provider.models[0] && provider.models[0].id) || "", key: item.key, free: !!provider.free };
      })
      .sort(function (a, b) { return (b.free ? 1 : 0) - (a.free ? 1 : 0); });
  }

  // مفتاح الشغل: بناخد من مفاتيح دورها «للمشاريع» الأول (المجاني قبل المدفوع)
  function projectPick() {
    try {
      var list = (window.CoreKeys && window.CoreKeys.projectKeys) ? window.CoreKeys.projectKeys() : [];
      if (!list.length) return null;
      var known = list.filter(function (item) { return !!PROVIDERS[item.provider]; });
      var freeFirst = known.filter(function (item) { return PROVIDERS[item.provider].free; })
        .concat(known.filter(function (item) { return !PROVIDERS[item.provider].free; }));
      var chosen = freeFirst[0];
      if (!chosen) return null;
      var provider = PROVIDERS[chosen.provider];
      return {
        providerKey: chosen.provider,
        provider: provider,
        model: (provider.models[0] && provider.models[0].id) || "",
        key: chosen.key,
        free: !!provider.free,
        viaProjectKey: true
      };
    } catch (error) { return null; }
  }

  // اختبار مفتاح: طلب صغير جدًا للمزوّد، وترجمة الرد لعربي واضح
  function probeMessage(status, detail, label) {
    var text = String(detail || "").trim();
    // لو المزوّد رجّع JSON، بنطلع الرسالة اللي جواه بس بدل ما نعرض الكود كله
    try {
      var parsed = JSON.parse(text);
      var inner = parsed && (parsed.error && (parsed.error.message || parsed.error) || parsed.message || parsed.detail);
      if (inner && typeof inner === "string") text = inner;
    } catch (error) {}
    var raw = text.replace(/\s+/g, " ").trim().slice(0, 100);
    var base;
    if (status === 401 || status === 403) base = "المفتاح مرفوض: يا إما مش منسوخ كامل، يا إما اتقفل أو مش مفعّل من عند " + label + ".";
    else if (status === 429) base = "خلص الحد المجاني بتاع " + label + " دلوقتي — استنى شوية (أو بكرة لو الحد يومي).";
    else if (status === 402) base = "الحساب عند " + label + " مش عليه رصيد كفاية.";
    else if (status === 404) base = "المفتاح مقبول بس العنوان مش موجود عند " + label + " — جرّب تاني بعد شوية.";
    else if (status >= 500) base = label + " نفسه واقع دلوقتي — المشكلة مش في مفتاحك.";
    else base = label + " رفض الطلب (كود " + status + ").";
    return raw ? base + " رسالة المزوّد: «" + raw + "»" : base;
  }

  async function probeKey(providerKey, key) {
    var provider = PROVIDERS[providerKey];
    if (!provider) return { ok: false, message: "مزوّد مش معروف." };
    if (!key) return { ok: false, message: "مفيش مفتاح في الصف ده." };
    var label = String(provider.label || providerKey).replace(/^(مجاني|مدفوع) · /, "");
    // Google بتحط المفتاح في الرابط — لازم يتبعت، وإلا الطلب بيروح بـ key=undefined
    // ويرجع 400 ويتعلّم المفتاح «مرفوض» وهو سليم.
    var url = provider.modelsUrl ? provider.modelsUrl(key) : "";
    if (url) {
      var response = null;
      try {
        response = await fetch(url, { headers: provider.modelsHeaders ? provider.modelsHeaders(key) : {} });
      } catch (error) {
        return { ok: false, message: "مفيش نت أو " + label + " مش راد — جرّب تاني." };
      }
      if (response.ok) {
        var data = null;
        try { data = await response.json(); } catch (error) { data = null; }
        var models = (provider.parseModels && data) ? provider.parseModels(data) : [];
        var first = (models && models[0] && models[0].id) || (provider.models[0] && provider.models[0].id) || "";
        return { ok: true, model: first, message: "المفتاح شغال" + (first ? " — أول موديل متاح: " + first : "") };
      }
      var detail = "";
      try { detail = await response.text(); } catch (error) {}
      return { ok: false, status: response.status, message: probeMessage(response.status, detail, label) };
    }
    // مزوّد مش عنده قايمة موديلات: بنجرب نداء صغير جدًا
    try {
      var model = (provider.models[0] && provider.models[0].id) || "";
      var result = await provider.call(key, model, [{ role: "user", content: "قول: تمام" }], 16, "");
      return { ok: true, model: model, message: "المفتاح شغال — رد: «" + String((result && result.text) || "").slice(0, 40) + "»" };
    } catch (error) {
      return { ok: false, message: String((error && error.message) || label + " رفض الطلب.") };
    }
  }

  window.CoreProbe = { test: function (providerKey, key) { return probeKey(providerKey, key); } };

  // سطح صغير للتشخيص والاختبار: مين هيرد على شغل المشاريع
  window.CoreRouting = {
    projectPick: function () { return projectPick(); },
    routeFor: function (task) { return routeFor(task); },
    askTask: function (task, prompt) { return askTask(task, prompt, "", 200); }
  };

  async function askTask(task, prompt, system, maxTokens, opts) {
    var skip = (opts && Array.isArray(opts.skip)) ? opts.skip : [];
    var candidates = projectCandidates();
    if (!candidates.length) {
      var pick = routeFor(task);
      candidates = [{ providerKey: pick.providerKey, provider: pick.provider, model: pick.model, key: savedKey(pick.providerKey, pick.provider), free: !!pick.provider.free }];
    }
    /* لو مفيش مفتاح شخصي دوره «للمشاريع»، نكمّل بمفتاح «الكلام» اللي الشات نفسه
       بيرد بيه — بدل ما المولّد يقول «محتاج مفتاح» وهو فيه مفتاح شغال على الصفحة. */
    if (!candidates.some(function (item) { return !!item.key; })) {
      var talk = null;
      try { if (window.CoreKeys && window.CoreKeys.chatKey) talk = window.CoreKeys.chatKey(); } catch (e) { talk = null; }
      if (talk && talk.key && PROVIDERS[talk.provider]) {
        candidates = [{
          providerKey: talk.provider,
          provider: PROVIDERS[talk.provider],
          model: (PROVIDERS[talk.provider].models[0] && PROVIDERS[talk.provider].models[0].id) || "",
          key: talk.key,
          free: !!PROVIDERS[talk.provider].free
        }].concat(candidates);
      }
    }
    var tried = [];
    var lastError = null;
    for (var i = 0; i < candidates.length; i++) {
      var option = candidates[i];
      if (!option.key) continue;
      if (skip.indexOf(option.providerKey) !== -1) continue;
      tried.push(option.providerKey);
      var startedAt = Date.now();
      try {
        var result = await option.provider.call(option.key, option.model, [{ role: "user", content: prompt }],
          maxTokens || maxTokensFor(option.providerKey, option.model), system);
        if (i > 0 && window.CoreKeys && window.CoreKeys.note) {
          window.CoreKeys.note("مفتاح " + (candidates[0].provider.label || candidates[0].providerKey) + " مش شغال دلوقتي — بدّلت على " + (option.provider.label || option.providerKey) + " وكمّلت الشغل.");
        }
        try {
          usagePatch(result && result.call, {
            agent: taskLabel(task), task: String(prompt || "").replace(/\s+/g, " ").slice(0, 140),
            ok: true, ms: Date.now() - startedAt
          });
          usageCheck();
        } catch (e) {}
        return String((result && result.text) || "").trim();
      } catch (error) {
        lastError = error;
        try {
          var failed = usageRecord(option.provider.label || option.providerKey, option.model, 0, 0, true, String(prompt || ""));
          usagePatch(failed, {
            agent: taskLabel(task), task: String(prompt || "").replace(/\s+/g, " ").slice(0, 140),
            ok: false, ms: Date.now() - startedAt, err: String((error && error.message) || "").slice(0, 120)
          });
        } catch (e) {}
        if (!isCapOrRefusal(error)) throw error;
      }
    }
    if (!tried.length) {
      if (skip.length) throw new Error("المزوّد اللي الإيجنت محتاجه مقفول من «تحكم الإيجنت» — افتحه من هناك.");
      throw new Error("محتاج مفتاح موديل في ⚙️ الأول — أي مزوّد، وأنا أختار الأنسب.");
    }
    throw new Error("كل مفاتيح المشاريع رفضت أو خلص حدها (" + tried.join("، ") + ") — جرّب تاني بعد شوية أو ضيف مفتاح تاني.");
  }

  function taskLabel(task) {
    try { if (typeof TASK_LABELS !== "undefined" && TASK_LABELS && TASK_LABELS[task]) return TASK_LABELS[task]; } catch (e) {}
    var map = { agent: "الإيجنت", write: "الكتابة", message: "الرسايل", site: "بناء المواقع", chat: "المحادثة", image: "الصور", translate: "الترجمة", code: "الكود" };
    return map[task] || String(task || "غير معروف");
  }

  function initRouterPanel() {
    var box = $("router-body");
    if (!box) return;
    function render() {
      box.innerHTML = "";
      Object.keys(TASK_ROUTES).forEach(function (task) {
        var pick = routeFor(task);
        var row = el("div", "router-row");
        row.appendChild(el("span", "router-task", TASK_LABELS[task] || task));
        var value = pick.fallback
          ? "محتاج مفتاح — دلوقتي بيستخدم " + (pick.provider.label || pick.providerKey)
          : (pick.provider.label || pick.providerKey) + " · " + pick.model;
        row.appendChild(el("span", "router-model", value));
        box.appendChild(row);
      });
      box.appendChild(el("p", "hint", "لو حطيت مفتاح DeepSeek أو Claude في ⚙️، الشغل التقيل هيروح عليه لوحده من غير ما تختار."));
    }
    render();
    document.addEventListener("core:auth-changed", render);
    document.addEventListener("core:models-changed", render);
    var settings = $("settings-sheet");
    if (settings) settings.addEventListener("click", render);
  }

  /* ---------- ٦د) أدوات الكتابة (محتوى) ----------
     بوستات وكابشنات وإيميلات ورسايل، وتحسين نص. بتتكتب بمفتاح
     المستخدم، وبتتحفظ في مكتبة المعرفة عشان تبقى قابلة للسؤال بعدين.
  ---------------------------------------------- */

  var CONTENT_KINDS = {
    post: { label: "بوست سوشيال" },
    caption: { label: "كابشن تحت صورة" },
    rewrite: { label: "بوست/كابشن محسّن" }
  };

  // الرسايل والإيميلات مكانها لوحدها — مش جزء من محتوى
  var MESSAGE_KINDS = {
    email: { label: "إيميل" },
    message: { label: "رسالة قصيرة" }
  };

  var MESSAGE_SYSTEM = "انت بتكتب إيميلات ورسايل بالنيابة عن مستر يوسف. اكتب قصير ومباشر ومحترم، من غير مبالغة ولا مجاملات زيادة. ابعت النص النهائي بس من غير شرح. لو عربي اكتب فصحى بسيطة واضحة، ولو إنجليزي اكتب إنجليزي مهني قصير.";

  var CONTENT_SYSTEM = "انت كاتب محتوى مصري شغال مع مستر يوسف. اكتب بالمصري البسيط اللي الناس بتتكلم بيه، جمل قصيرة، من غير مبالغة ولا كلام تسويقي فاضي. ابعت النص النهائي بس من غير أي مقدمة ولا شرح ولا عناوين زيادة. لو الطلب إنجليزي اكتب إنجليزي طبيعي. الإيموجي بس لما تضيف معنى، ٢-٣ كحد أقصى.";

  /* ---------- كاتب محتوى محلي (من غير مفتاح) ----------
     لما مفيش مفتاح موديل، الأداة لازم تطلّع نتيجة حقيقية برضه.
     ده كاتب قوالب عربي مصري: بياخد الموضوع ويبني منه بوست/كابشن،
     أو يحسّن النص. مفيش أي نداء شبكة، ومكتوب في الاستاتوس إنه محلي
     عشان محدش يفتكره شغل موديل. */
  window.__contentLocal = false;

  var LOCAL_STOP = "عن في من على الى إلى مع هذا هذه ذلك التي الذي اللي كان كانت يكون تكون هو هي هم احنا انا أنا بوست كابشن اكتب اكتبلي عايز عاوز".split(" ");

  function localTopicPhrase(topic) {
    var t = String(topic || "").replace(/\s+/g, " ").trim();
    t = t.replace(/^(اكتب|اكتبلي|اعمل|اعملي|بوست|كابشن|بوست عن|كابشن عن|عن)\s+/i, "");
    t = t.replace(/^(بوست|كابشن)\s+/i, "");
    t = t.replace(/^(إني|اني|أني|انى|ان|إن)\s+/i, "");
    return t.replace(/[.。]+$/, "").trim();
  }

  function localHas(text, words) {
    for (var i = 0; i < words.length; i++) if (String(text).indexOf(words[i]) > -1) return true;
    return false;
  }

  var LOCAL_VERBS = ["خلصت", "خلّصت", "بدأت", "جربت", "عملت", "وصلت", "فتحت", "طلعت", "بقى", "بقت", "كنت", "بقيت", "لسه"];

  function localTags(topic, lang) {
    var all = String(topic || "").split(/[\s،,.؛;:!؟?()"'\/\\-]+/).filter(function (w) {
      return w.length > 3 && LOCAL_STOP.indexOf(w) === -1 && /^[\u0600-\u06FFA-Za-z0-9]+$/.test(w);
    });
    var nouns = all.filter(function (w) { return LOCAL_VERBS.indexOf(w) === -1 && !/^(إني|اني|أني)$/.test(w); });
    var words = nouns.length ? nouns : all;
    var uniq = [];
    words.forEach(function (w) { if (uniq.indexOf(w) === -1) uniq.push(w); });
    var tags = uniq.slice(0, 3).map(function (w) { return "#" + w.replace(/\s+/g, "_"); });
    if (!tags.length) tags = lang === "en" ? ["#update", "#work"] : ["#كلام_مفيد", "#تجربة"];
    return tags;
  }

  function localContent(kind, topic, lang, extra) {
    var T = localTopicPhrase(topic);
    var tags = localTags(topic, lang);
    var personal = localHas(T, ["خلصت", "خلّصت", "بدأت", "جربت", "عملت", "وصلت", "فتحت", "طلعت", "أول", "اول", "بقى", "بقت"]);
    var offer = localHas(T, ["سعر", "عرض", "خصم", "خدمة", "منتج", "متاح", "للبيع", "باقة", "اشتراك"]);
    var family = offer ? "offer" : (personal ? "news" : "topic");
    var lines = [];

    if (lang === "en") {
      if (kind === "caption") {
        lines.push("Small step today: " + T + ".");
        lines.push("Still learning, still building.");
      } else {
        lines.push("A small update: " + T + ".");
        lines.push("");
        lines.push("What I learned: starting is the hard part, the rest is just showing up.");
        lines.push("If you have something similar on hold, start with the smallest version.");
        lines.push("");
        lines.push("Happy to share more if you ask.");
      }
      lines.push("");
      lines.push(tags.join(" "));
      window.__contentLocal = true;
      return lines.join("\n");
    }

    if (kind === "rewrite") {
      var clean = String(topic || "").replace(/\s+/g, " ").trim();
      clean = clean.replace(/([!؟?])\1+/g, "$1").replace(/\s+([،.!؟?])/g, "$1");
      clean = clean.replace(/^(بوست|كابشن)\s+(عن\s+)?/i, "");
      var sentences = clean.split(/(?<=[.!؟?،])\s+/).map(function (s) { return s.trim(); }).filter(Boolean);
      var out = [];
      sentences.forEach(function (sentence) {
        if (sentence.length > 95) {
          sentence.split(/\s+(?=و\s|لكن\s|بس\s|عشان\s|لأن\s)/).forEach(function (part) {
            var p2 = part.trim();
            if (p2) out.push(p2);
          });
        } else out.push(sentence);
      });
      out = out.map(function (line) { return /[.!؟?]$/.test(line) ? line : line + "."; });
      window.__contentLocal = true;
      return out.join("\n");
    }

    if (kind === "caption") {
      var capHooks = family === "offer"
        ? ["{T} — متاح النهاردة.", "لو بتدور على {T}، خليها في بالك.", "{T} جاهز ومستني."]
        : family === "news"
          ? ["{T}.", "خطوة صغيرة النهاردة: {T}.", "{T} — وأخيرًا."]
          : ["{T}.", "كلام مختصر عن {T}.", "{T} — رأيي بصراحة."];
      var capPick = capHooks[Math.abs(T.length) % capHooks.length].replace("{T}", T);
      lines.push(capPick);
      lines.push(family === "offer" ? "التفاصيل في رسالة." : "الباقي بعدين، خطوة خطوة.");
      lines.push("");
      lines.push(tags.join(" "));
      window.__contentLocal = true;
      return lines.join("\n");
    }

    var hooks = {
      news: ["حاجة صغيرة النهاردة: {T}.", "كنت شايلها في دماغي فترة، وأهو {T}.", "{T} — ودي أول مرة أكتب عنها."],
      offer: ["{T} — متاح من النهاردة.", "لو بتدور على {T}، خليني أقولك حاجة.", "اللي طلبه {T} بقى جاهز."],
      topic: ["{T} — موضوع يستاهل وقفة.", "خليني أتكلم بصراحة عن {T}.", "الناس بتتكلم كتير عن {T}، ودي وجهة نظري."]
    }[family];
    var body = {
      news: ["اللي اتعلمته: البداية دايمًا أصعب من الشغل نفسه.", "لو عندك حاجة مؤجلة زي دي، ابدأ بأصغر نسخة منها وخلاص."],
      offer: ["من غير مبالغة: اللي بتاخده مكتوب، والسعر واضح.", "أي سؤال قبل ما تبدأ، اسألني وأنا أجاوب."],
      topic: ["أهم حاجة عندي: الوضوح والبساطة، من غير مبالغة.", "التجربة علمتني إن القليل اللي بيشتغل أحسن من الكثير اللي واقف."]
    }[family];
    var cta = {
      news: "تحب أقولك التفاصيل؟ اكتبلي في الكومنتات.",
      offer: "للدخول في التفاصيل، ابعتلي رسالة.",
      topic: "إيه رأيك انت؟ اكتبلي في الكومنتات."
    }[family];

    var hook = hooks[Math.abs(T.length) % hooks.length].replace("{T}", T);
    lines.push(hook);
    lines.push("");
    lines.push(body[0]);
    lines.push(body[1]);
    if (extra) lines.push(String(extra).replace(/\s+/g, " ").trim());
    lines.push("");
    lines.push(cta);
    lines.push("");
    lines.push(tags.join(" "));
    window.__contentLocal = true;
    return lines.join("\n");
  }

  function contentPrompt(kind, topic, lang, extra) {
    var label = (CONTENT_KINDS[kind] || CONTENT_KINDS.post).label;
    var lines = [];
    if (kind === "rewrite") {
      lines.push("حسّن النص ده وخليه أوضح وأقرب للمصري، من غير ما تضيّع المعنى:");
      lines.push(topic);
    } else {
      lines.push("اكتب " + label + " عن: " + topic);
    }
    if (extra) lines.push("ملاحظات: " + extra);
    lines.push(lang === "en" ? "اكتب بالإنجليزي." : "اكتب بالمصري.");
    return lines.join("\n");
  }

  async function generateContent(kind, topic, lang, extra) {
    window.__contentLocal = false;
    try {
      var written = await askTask("write", contentPrompt(kind, topic, lang, extra), CONTENT_SYSTEM);
      if (written && String(written).trim().length > 10) return String(written).trim();
    } catch (error) {
      window.__contentLocalReason = (error && error.message) || "";
    }
    // مفيش مفتاح أو الموديل رفض: بنكتب محليًا بدل ما نقول للمستخدم «محتاج مفتاح»
    return localContent(kind, topic, lang, extra);
  }

  async function saveToLibrary(title, text, kind) {
    var cleanTitle = String(title || "محتوى").slice(0, 60);
    var type = MEMORY_TYPES[kind] ? kind : "content";
    if (type === "content") CoreMemory.add(type, cleanTitle, text);
    try {
      if (!window.CoreKB) return false;
      await window.CoreKB.save(cleanTitle, text, type);
      try { await window.CoreKB.index(); } catch (error) {}
      return true;
    } catch (error) {
      return false;
    }
  }

  async function toolWriteContent(args) {
    var kind = String(args.kind || "post");
    if (!CONTENT_KINDS[kind]) kind = "post";
    var topic = String(args.topic || args.subject || args.text || "").trim();
    if (!topic) throw new Error("محتاج الموضوع: عايز أكتب عن إيه؟");
    var lang = String(args.lang || "ar") === "en" ? "en" : "ar";
    var text = await generateContent(kind, topic, lang, String(args.notes || ""));
    if (!text) throw new Error("الموديل رجّع فاضي — جرب تاني.");
    var saved = await saveToLibrary(topic.slice(0, 50), text);
    return text + (saved ? "\n\n(اتحفظ في مكتبتك — تقدر تسألني عنه بعدين)" : "");
  }

  async function toolRewriteText(args) {
    var text = String(args.text || args.draft || args.content || "").trim();
    if (text.length < 10) throw new Error("ابعت النص اللي عايز أحسّنه.");
    var lang = String(args.lang || "ar") === "en" ? "en" : "ar";
    var mode = String(args.mode || "improve");
    var extra = mode === "shorten" ? "اختصرها وخلي أهم المعنى بس." : "خلي الصياغة أوضح وأقرب للمصري.";
    var out = await generateContent("rewrite", text, lang, extra);
    if (!out) throw new Error("الموديل رجّع فاضي — جرب تاني.");
    var saved = await saveToLibrary("تحسين: " + text.slice(0, 40), out);
    return out + (saved ? "\n\n(اتحفظ في مكتبتك)" : "");
  }


  async function generateMessage(kind, topic, lang) {
    var label = (MESSAGE_KINDS[kind] || MESSAGE_KINDS.email).label;
    var prompt = "اكتب " + label + ":\n" + topic + "\n" + (lang === "en" ? "بالإنجليزي." : "بالعربي.");
    return await askTask("message", prompt, MESSAGE_SYSTEM);
  }

  async function toolDraftMessage(args) {
    var kind = String(args.kind || "email");
    if (!MESSAGE_KINDS[kind]) kind = "email";
    var topic = String(args.topic || args.text || args.about || "").trim();
    if (!topic) throw new Error("محتاج تقول الرسالة عن إيه ولمين.");
    var lang = String(args.lang || "ar") === "en" ? "en" : "ar";
    var text = await generateMessage(kind, topic, lang);
    if (!text) throw new Error("الموديل رجّع فاضي — جرب تاني.");
    var saved = await saveToLibrary((kind === "email" ? "إيميل: " : "رسالة: ") + topic.slice(0, 40), text);
    return text + (saved ? "\n\n(اتحفظ في مكتبتك — مفيش إرسال تلقائي، انت اللي بتبعت)" : "");
  }

  function initMessagesPanel() {
    var kindEl = $("msg-kind"), topicEl = $("msg-topic"), langEl = $("msg-lang");
    var runBtn = $("msg-run"), statusEl = $("msg-status"), outEl = $("msg-out");
    if (!kindEl || !topicEl || !runBtn || !outEl) return;
    function setStatus(text, tone) {
      if (!statusEl) return;
      statusEl.textContent = text || "";
      statusEl.className = "status" + (tone ? " " + tone : "");
    }
    runBtn.addEventListener("click", async function () {
      var topic = topicEl.value.trim();
      if (topic.length < 5) { setStatus("اكتب الرسالة عن إيه ولمين.", "bad"); topicEl.focus(); return; }
      runBtn.disabled = true;
      setStatus("بكتب…");
      outEl.hidden = true;
      try {
        var text = await generateMessage(kindEl.value || "email", topic, langEl ? langEl.value : "ar");
        if (!text) throw new Error("مفيش نص رجع — جرب تاني.");
        outEl.innerHTML = "";
        outEl.hidden = false;
        outEl.appendChild(el("div", "content-text", text));
        if (window.CoreVoice && window.CoreVoice.actionsFor) outEl.appendChild(window.CoreVoice.actionsFor(text));
        var saved = await saveToLibrary("رسالة: " + topic.slice(0, 40), text);
        setStatus(saved ? "تم واتحفظ في مكتبتك" : "تم (مش قادر أحفظ — سجّل دخولك من ⚙️)", saved ? "ok" : "bad");
      } catch (error) {
        setStatus(error && error.message ? error.message : "حصلت مشكلة، جرب تاني.", "bad");
      } finally {
        runBtn.disabled = false;
      }
    });
  }


  /* ---------- ٦هـ) مولّد مواقع (v3.32.0) ----------
     بيكتب موقع كامل في ملف HTML واحد (CSS و JS جواه)، بيتعرض هنا
     في معاينة، وينزل بزرار أو يفتح في تاب. من غير استضافة ولا فلوس.
  ---------------------------------------------- */

  var SITE_SYSTEM = "انت بتكتب مواقع كاملة لمستر يوسف. رجّع ملف HTML واحد بس: <!doctype html> في الأول و</html> في الآخر، وCSS و JavaScript جواه في <style> و <script>، من غير أي ملفات خارجية ومن غير أي مكتبة من CDN ومن غير صور من النت (استخدم إيموجي أو SVG جواه). الموقع عربي RTL، موبايل أولاً، ألوان هادية، وواضح وسريع. من غير أي شرح حوالين الكود ومن غير ```.";

  function sitePrompt(brief) {
    return "اعمل موقع كامل عن ده:\n" + brief + "\n\nلازم يكون ملف واحد جاهز يفتح في المتصفح على طول، ومحتواه حقيقي (مش Placeholder) وبيشتغل من غير نت.";
  }

  async function generateSite(brief) {
    var html = String(await askTask("site", sitePrompt(brief), SITE_SYSTEM) || "").trim();
    html = html.replace(/^```(?:html)?\s*/i, "").replace(/```\s*$/i, "").trim();
    if (html.indexOf("<") !== 0) {
      var start = html.indexOf("<");
      if (start > -1) html = html.slice(start);
    }
    if (html.length < 80 || html.toLowerCase().indexOf("<html") === -1) throw new Error("الموقع اللي رجع مش كامل — جرب تاني بوصف أوضح.");
    return html;
  }


  /* الواجهة العامة (فورم/API/موقع) على الـworker — دوال سوبابيز اتشالت */
  var WORKER_HOST = "https://core.yy01035336255.workers.dev";

  /* توكن الجلسة (فايربيز) — الـworker بيعرف صاحب الطلب بيه */
  function workerAuth() {
    try {
      var s = (window.CoreAuth && window.CoreAuth.session && window.CoreAuth.session()) || null;
      if (!s) s = JSON.parse(localStorage.getItem("core.auth.session") || "null");
      return (s && s.token) ? { "Authorization": "Bearer " + s.token } : {};
    } catch (e) { return {}; }
  }

  /* النشر الحقيقي: Cloudflare Pages عن طريق الـworker.
     قبل كده كان بيرفع على تخزين سوبابيز ويرجّع لينك بيفتح بجلسته — يعني
     «انشر» ماكانتش بتنشر حاجة للعالم. دلوقتي الرفع والنشر على كلاودفلير،
     والتوكن في أسرار الـworker بس (مش بيتبعت من المتصفح ولا بيرجع). */
  var SITE_ACCOUNT = "fbef67374209ddafdb601eae75c3da2a";

  async function publishSite(html, name, makePublic) {
    var slug = String(name || "");
    if (!slug) { try { slug = String(store.get("core.site.slug", "") || ""); } catch (error) { slug = ""; } }
    if (!slug) {
      slug = "site-" + Date.now().toString(36);
      try { store.set("core.site.slug", slug); } catch (error) {}
    }
    var response = await fetch(WORKER_HOST + "/cf_publish", {
      method: "POST",
      headers: Object.assign({ "Content-Type": "application/json" }, workerAuth()),
      body: JSON.stringify({ name: slug, html: html, account: SITE_ACCOUNT })
    });
    var data = await response.json().catch(function () { return null; });
    if (response.status === 401) throw new Error("سجّل دخولك من ⚙️ الأول عشان تنشر.");
    if (response.status === 403) throw new Error("النشر متاح لحساب صاحب المنصة بس. انشر من حسابك انت — سجّل خروج وادخل بحساب صاحب المنصة.");
    if (response.status === 429) throw new Error("نشرت كتير في الساعة — استنى شوية وجرب.");
    if (!response.ok || !data || !data.ok) {
      var why = (data && (data.hint || data.detail || data.error)) || ("HTTP " + response.status);
      throw new Error("النشر فشل: " + String(why).slice(0, 160));
    }
    return { url: String(data.url || ""), isPublic: true, name: String(data.name || slug), provider: String(data.provider || "cloudflare"), readyInSeconds: Number(data.ready_in_seconds || 0) };
  }

  function downloadHtml(html, name) {
    try {
      var blob = new Blob([html], { type: "text/html;charset=utf-8" });
      var url = URL.createObjectURL(blob);
      var link = document.createElement("a");
      link.href = url;
      link.download = (name || "site") + ".html";
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
      return true;
    } catch (error) { return false; }
  }

  async function toolMakeSite(args) {
    var brief = String(args.brief || args.description || args.topic || args.text || "").trim();
    if (brief.length < 8) throw new Error("اوصف الموقع عايز إيه بالتفصيل.");
    var html = await generateSite(brief);
    CoreMemory.add("site", "موقع: " + brief.slice(0, 50), html);
    var saved = await saveToLibrary("موقع: " + brief.slice(0, 45), html, "site");
    try { store.set("core.site.last", html); } catch (error) {}
    var lines = ["الموقع جاهز (" + Math.round(html.length / 1024) + " كيلو) — افتح «🌐 مولّد مواقع» من قسم برمجة تلاقيه في المعاينة، وتقدر تنزّله."];
    if (saved) lines.push("(الكود اتحفظ في مكتبتك كمان)");
    if (args && (args.publish === true || String(args.publish) === "true")) {
      try {
        var live = await publishSite(html, null, false);
        store.set("core.site.published", live.url);
        lines.push("اتحفظ على حسابه ومقفول — معاينته من «🌐 مولّد مواقع».");
      } catch (error) { lines.push("الحفظ محتاج تسجيل دخول من ⚙️."); }
    }
    return lines.join("\n");
  }

  function initSitePanel() {
    var briefEl = $("site-brief"), runBtn = $("site-run"), statusEl = $("site-status");
    var wrapEl = $("site-preview-wrap"), frameEl = $("site-preview");
    var downBtn = $("site-download");
    var publishBtn = $("site-publish"), liveEl = $("site-live");
    var publicWrap = $("site-public-wrap"), publicEl = $("site-public"), publicWarn = $("site-public-warn");
    if (!briefEl || !runBtn || !frameEl) return;
    var lastHtml = "";

    function setStatus(text, tone) {
      if (!statusEl) return;
      statusEl.textContent = text || "";
      statusEl.className = "status" + (tone ? " " + tone : "");
    }

    function show(html) {
      lastHtml = html;
      frameEl.srcdoc = html;
      wrapEl.hidden = false;
      if (downBtn) downBtn.hidden = false;
      if (publishBtn) publishBtn.hidden = false;
      if (publicWrap) publicWrap.hidden = false;
      if (liveEl) liveEl.hidden = true;
    }

    try {
      var cached = store.get("core.site.last", "");
      if (cached && cached.indexOf("<html") > -1) show(cached);
    } catch (error) {}

    runBtn.addEventListener("click", async function () {
      var brief = briefEl.value.trim();
      if (brief.length < 8) { setStatus("اوصف الموقع الأول: عايز إيه وفيه إيه.", "bad"); briefEl.focus(); return; }
      runBtn.disabled = true;
      setStatus("بكتب الموقع…");
      try {
        var html = await generateSite(brief);
        CoreMemory.add("site", "موقع: " + brief.slice(0, 50), html);
        show(html);
        store.set("core.site.last", html);
        var saved = await saveToLibrary("موقع: " + brief.slice(0, 45), html, "site");
        setStatus(saved ? "جاهز واتحفظ في مكتبتك" : "جاهز (مش قادر أحفظ في المكتبة)", saved ? "ok" : "bad");
      } catch (error) {
        setStatus(error && error.message ? error.message : "حصلت مشكلة، جرب تاني.", "bad");
      } finally {
        runBtn.disabled = false;
      }
    });

    if (downBtn) downBtn.addEventListener("click", function () {
      if (!lastHtml) return;
      if (!downloadHtml(lastHtml, "site-" + Date.now())) setStatus("المتصفح مش راضي ينزّل الملف — جرّب «افتح في تاب».", "bad");
    });

    if (publicEl) publicEl.addEventListener("change", function () {
      if (publicWarn) publicWarn.hidden = !publicEl.checked;
    });

    function copyText(text) {
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text);
          return true;
        }
      } catch (error) {}
      try {
        var tmp = document.createElement("textarea");
        tmp.value = text;
        tmp.setAttribute("readonly", "");
        tmp.style.position = "fixed";
        tmp.style.opacity = "0";
        document.body.appendChild(tmp);
        tmp.select();
        var ok = document.execCommand("copy");
        document.body.removeChild(tmp);
        return ok;
      } catch (error) { return false; }
    }

    function showPublishedLink(link, isPublic) {
      if (!liveEl) return;
      liveEl.hidden = false;
      liveEl.innerHTML = "";
      liveEl.appendChild(el("span", "site-live-label", isPublic
        ? "اللينك جاهز — أي حد معاه اللينك يقدر يفتح الموقع:"
        : "اللينك اتحفظ — بيفتح معاك انت بس (الموقع مقفول):"));
      var box = el("input", "site-live-link");
      box.type = "text";
      box.value = link;
      box.readOnly = true;
      box.setAttribute("aria-label", "لينك الموقع");
      box.addEventListener("focus", function () { try { box.select(); } catch (error) {} });
      liveEl.appendChild(box);
      var copyBtn = el("button", "mini primary", "انسخ اللينك");
      copyBtn.type = "button";
      copyBtn.addEventListener("click", function () {
        var ok = copyText(link);
        copyBtn.textContent = ok ? "اتنسخ ✓" : "اتنسخ من الخانة";
        setStatus(ok ? "اللينك اتنسخ — ابعته لأي حد" : "اضغط على الخانة وانسخ اللينك", ok ? "ok" : "bad");
      });
      liveEl.appendChild(copyBtn);
      var openLive = el("button", "mini", "افتح الموقع");
      openLive.type = "button";
      openLive.addEventListener("click", function () {
        try { window.open(link, "_blank", "noopener"); } catch (error) {}
      });
      liveEl.appendChild(openLive);
    }

    if (publishBtn) publishBtn.addEventListener("click", async function () {
      if (!lastHtml) return;
      publishBtn.disabled = true;
      var makePublic = !!(publicEl && publicEl.checked);
      if (!makePublic) {
        /* من غير «عام» مفيش لينك عام: بننزّله ملف على جهازه — فعل حقيقي مش زرار فاضي */
        var saved = downloadHtml(lastHtml, "site");
        setStatus(saved ? "اتنزّل عندك كملف. علّم «عام» لو عايز لينك ينشر للكل." : "مش قادر أنزّل الملف — جرّب من متصفح تاني.", saved ? "ok" : "bad");
        return;
      }
      setStatus("بنشر على Cloudflare…");
      try {
        var published = await publishSite(lastHtml, null, true);
        var link = published.url;
        try { store.set("core.site.published", link); } catch (error) {}
        showPublishedLink(link, true);
        if (published.provider === "github-pages") {
          setStatus("Cloudflare مش متاح دلوقتي — اتنشر على GitHub Pages، واللينك هيفتح خلال دقيقة", "ok");
        } else {
          setStatus("اتنشر فعلًا — اللينك تحت جاهز تبعته", "ok");
        }
      } catch (error) {
        setStatus(error && error.message ? error.message : "النشر فشل.", "bad");
      } finally {
        publishBtn.disabled = false;
      }
    });

  }


  /* ---------- ٦و) مولّد API (v3.32.0) ----------
     كل API بتاخد لينك ثابت بيرجّع JSON، والقراءة مفتوحة والكتابة
     بجلسة المستخدم بس. الشغل كله على سوبابيز — مجاني.
  ---------------------------------------------- */

  var MINI_API_URL = WORKER_HOST + "/mini-api";

  function miniApiSession() {
    try {
      var parsed = JSON.parse(store.get("core.sb.session", ""));
      return parsed && parsed.access_token ? parsed : null;
    } catch (error) { return null; }
  }

  async function miniApiCall(method, query, body) {
    var session = miniApiSession();
    var headers = { "Content-Type": "application/json" };
    if (session) headers.Authorization = "Bearer " + session.access_token;
    var response = await fetch(MINI_API_URL + (query || ""), {
      method: method,
      headers: headers,
      body: body ? JSON.stringify(body) : undefined
    });
    var data = null;
    try { data = await response.json(); } catch (error) { data = null; }
    if (!response.ok) {
      var reason = (data && data.error) || ("HTTP " + response.status);
      if (reason === "slug_taken") throw new Error("الاسم في اللينك مستخدم — اختار اسم تاني.");
      if (reason === "unauthorized") throw new Error("سجّل دخولك من ⚙️ الأول.");
      if (reason === "slug_short") throw new Error("الاسم في اللينك لازم ٣ حروف على الأقل.");
      throw new Error("مش راضي يتم: " + reason);
    }
    return data;
  }

  function apiEndpoint(slug) { return MINI_API_URL + "?slug=" + encodeURIComponent(slug); }

  async function toolMiniApi(args) {
    var action = String(args.action || "list");
    if (action === "create") {
      var title = String(args.title || "").trim();
      var slug = String(args.slug || title).toLowerCase().replace(/[^a-z0-9-]/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "");
      if (!title || slug.length < 3) throw new Error("محتاج اسم للـ API (ويفضل اسم إنجليزي قصير للينك).");
      await miniApiCall("POST", "", { action: "create", title: title, slug: slug });
      return "الـ API اتعملت. اللينك: " + apiEndpoint(slug) + "\nتقدر تضيف صفوف من «🔌 مولّد API» في قسم برمجة.";
    }
    if (action === "add") {
      var slug2 = String(args.slug || "").trim();
      if (!slug2) throw new Error("محتاج اسم الـ API في اللينك.");
      var payload = args.payload && typeof args.payload === "object" ? args.payload : {};
      if (!Object.keys(payload).length) throw new Error("محتاج البيانات اللي تتضاف (JSON).");
      await miniApiCall("POST", "", { slug: slug2, payload: payload });
      return "اتضاف صف للـ API: " + apiEndpoint(slug2);
    }
    var list = await miniApiCall("GET", "?mine=1");
    var apis = (list && list.apis) || [];
    if (!apis.length) return "مفيش APIs لسه — اقدر أعمللك واحدة، قوللي اسمها.";
    return apis.map(function (item) { return "• " + item.title + " — " + apiEndpoint(item.slug) + " (" + item.rows + " صف)"; }).join("\n");
  }

  function initApiPanel() {
    var titleEl = $("api-title"), slugEl = $("api-slug"), createBtn = $("api-create"), refreshBtn = $("api-refresh");
    var statusEl = $("api-status"), listEl = $("api-list");
    var addWrap = $("api-add-wrap"), rowEl = $("api-row"), addBtn = $("api-add-row"), rowStatus = $("api-row-status");
    if (!titleEl || !createBtn || !listEl) return;
    var selected = "";

    function setStatus(node, text, tone) {
      if (!node) return;
      node.textContent = text || "";
      node.className = "status" + (tone ? " " + tone : "");
    }

    async function loadList() {
      if (!miniApiSession()) {
        listEl.innerHTML = "";
        listEl.appendChild(el("p", "hint", "سجّل دخولك من ⚙️ عشان تشوف APIs بتاعتك."));
        return;
      }
      setStatus(statusEl, "بجيب القائمة…");
      try {
        var data = await miniApiCall("GET", "?mine=1");
        var apis = (data && data.apis) || [];
        listEl.innerHTML = "";
        if (!apis.length) {
          listEl.appendChild(el("p", "hint", "مفيش APIs لسه — اعمل واحدة من فوق."));
          setStatus(statusEl, "");
          return;
        }
        apis.forEach(function (item) {
          var row = el("div", "api-row");
          row.appendChild(el("div", "api-name", item.title + " · " + item.rows + " صف"));
          var link = el("a", "api-link", apiEndpoint(item.slug));
          link.href = apiEndpoint(item.slug);
          link.target = "_blank";
          link.rel = "noopener";
          row.appendChild(link);
          var actions = el("div", "msg-tools");
          var pick = el("button", "mini", "أضف صف هنا");
          pick.type = "button";
          pick.addEventListener("click", function () {
            selected = item.slug;
            if (addWrap) addWrap.hidden = false;
            if (rowEl) rowEl.focus();
            setStatus(rowStatus, "الصف هيتضاف على: " + item.slug);
          });
          actions.appendChild(pick);
          var toggle = el("button", "mini", item.is_public ? "🔓 عام — اقفله" : "🔒 مقفول — افتحه للعام");
          toggle.type = "button";
          toggle.addEventListener("click", async function () {
            var makePublic = !item.is_public;
            if (makePublic && !window.confirm("لو فتحتها للعام، أي حد معاه اللينك يقدر يقرا بيانات الـ API دي. متأكد؟")) return;
            try {
              await miniApiCall("POST", "", { action: "visibility", slug: item.slug, is_public: makePublic });
              loadList();
            } catch (error) {
              setStatus(statusEl, error && error.message ? error.message : "مش رادر أغيّر الحالة.", "bad");
            }
          });
          actions.appendChild(toggle);
          var copy = el("button", "mini", "📋 انسخ اللينك");
          copy.type = "button";
          copy.addEventListener("click", function () {
            var text = apiEndpoint(item.slug);
            if (navigator.clipboard && navigator.clipboard.writeText) {
              navigator.clipboard.writeText(text).then(function () {
                copy.textContent = "اتنسخ";
                setTimeout(function () { copy.textContent = "📋 انسخ اللينك"; }, 1800);
              }, function () {});
            }
          });
          actions.appendChild(copy);
          row.appendChild(actions);
          listEl.appendChild(row);
        });
        setStatus(statusEl, "");
      } catch (error) {
        setStatus(statusEl, error && error.message ? error.message : "مش قادر أجيب القائمة.", "bad");
      }
    }

    createBtn.addEventListener("click", async function () {
      var title = titleEl.value.trim();
      var slug = slugEl.value.trim().toLowerCase().replace(/[^a-z0-9-]/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "");
      if (!title) { setStatus(statusEl, "اكتب اسم الـ API الأول.", "bad"); titleEl.focus(); return; }
      if (slug.length < 3) { setStatus(statusEl, "الاسم في اللينك لازم ٣ حروف على الأقل (إنجليزي).", "bad"); slugEl.focus(); return; }
      createBtn.disabled = true;
      setStatus(statusEl, "بعمل الـ API…");
      try {
        // من غير جلسة دخول: بنعمل API عامة على السيرفر بصلاحية السيرفر (RPC آمنة)
        if (!miniApiSession()) {
          throw new Error("سجّل دخولك الأول عشان تعمل API — الإنشاء بيمشي بجلستك.");
        }
        await miniApiCall("POST", "", { action: "create", title: title, slug: slug });
        setStatus(statusEl, "اتعملت — اللينك: " + apiEndpoint(slug), "ok");
        titleEl.value = "";
        slugEl.value = "";
        loadList();
      } catch (error) {
        setStatus(statusEl, error && error.message ? error.message : "مش راضي يعملها.", "bad");
      } finally {
        createBtn.disabled = false;
      }
    });

    if (addBtn) addBtn.addEventListener("click", async function () {
      if (!selected) { setStatus(rowStatus, "اختار API من القائمة الأول.", "bad"); return; }
      var raw = rowEl.value.trim();
      if (!raw) { setStatus(rowStatus, "اكتب الصف بصيغة JSON.", "bad"); return; }
      var payload;
      try { payload = JSON.parse(raw); } catch (error) { setStatus(rowStatus, "الـ JSON مش مظبوط — راجع الأقواس والعلامات.", "bad"); return; }
      addBtn.disabled = true;
      setStatus(rowStatus, "بضيف…");
      try {
        await miniApiCall("POST", "", { slug: selected, payload: payload });
        setStatus(rowStatus, "اتضاف", "ok");
        rowEl.value = "";
        loadList();
      } catch (error) {
        setStatus(rowStatus, error && error.message ? error.message : "مش راضي يضيف.", "bad");
      } finally {
        addBtn.disabled = false;
      }
    });

    if (refreshBtn) refreshBtn.addEventListener("click", loadList);
    document.addEventListener("core:section", function (event) {
      if (event && event.detail && event.detail.name === "api") loadList();
    });
    loadList();
  }


  /* ---------- ٦ح) المشغّل: تنفيذ كود من جوه التطبيق (v3.35.0) ----------
     الكود بيشتغل في iframe معزول (sandbox بدون same-origin): مش شايف
     الصفحة ولا حساب المستخدم ولا مفاتيحه، وبمهلة ٥ ثواني وبحد مخرجات.
  ---------------------------------------------- */

  var RUN_TIMEOUT_MS = 5000;
  var RUN_MAX_CHARS = 6000;

  function runnerHtml(code, token) {
    var safe = String(code || "");
    return "<!doctype html><html><head><meta charset='utf-8'></head><body><script>" +
      "var out = [];" +
      "function send(kind, text) { try { parent.postMessage({ runner: true, token: " + JSON.stringify(String(token || "")) + ", kind: kind, text: String(text) }, '*'); } catch (e) {} }" +
      "function fmt(v) { try { if (typeof v === 'string') return v; return JSON.stringify(v); } catch (e) { return String(v); } }" +
      "['log','info','warn','error'].forEach(function (level) { console[level] = function () { send(level, Array.prototype.slice.call(arguments).map(fmt).join(' ')); }; });" +
      "try {" +
      "  var result = (function () {\n" + safe.replace(/<\/script/gi, "<\\/script") + "\n})();" +
      "  if (typeof result !== 'undefined') send('result', fmt(result));" +
      "  send('done', '');" +
      "} catch (error) { send('error', (error && error.message) || String(error)); send('done', ''); }" +
      "<\/script></body></html>";
  }

  function runInSandbox(code) {
    return new Promise(function (resolve) {
      /* توكن عشوائي لكل تشغيل: الرسائل بتتقبل بس من الـiframe بتاعنا
         ومعاها التوكن ده — مش أي رسالة من أي مصدر تاني. */
      var token = "r" + Math.random().toString(36).slice(2) + Date.now().toString(36);
      var frame = document.createElement("iframe");
      frame.setAttribute("sandbox", "allow-scripts");
      frame.style.display = "none";
      var lines = [];
      var finished = false;

      function finish(note) {
        if (finished) return;
        finished = true;
        try { frame.remove(); } catch (error) {}
        window.removeEventListener("message", onMessage);
        clearTimeout(timer);
        resolve({ output: lines.join("\n").slice(0, RUN_MAX_CHARS), note: note || "" });
      }

      function onMessage(event) {
        var data = event && event.data;
        if (!data || data.runner !== true) return;
        if (event.source !== frame.contentWindow) return;
        if (data.token !== token) return;
        if (data.kind === "done") { finish(""); return; }
        var prefix = data.kind === "error" ? "✗ " : (data.kind === "result" ? "→ " : "");
        lines.push(prefix + data.text);
      }

      var timer = setTimeout(function () { finish("وقفت بعد ٥ ثواني — يمكن الكود فيه لفة طويلة."); }, RUN_TIMEOUT_MS);
      window.addEventListener("message", onMessage);
      frame.srcdoc = runnerHtml(code, token);
      document.body.appendChild(frame);
    });
  }

  async function toolRunCode(args) {
    var code = String(args.code || args.js || args.script || "").trim();
    if (!code) throw new Error("محتاج الكود اللي أشغّله.");
    if (code.length > 8000) throw new Error("الكود طويل — خليه أقل من ٨٠٠٠ حرف.");
    var result = await runInSandbox(code);
    var text = result.output || "(مفيش مخرجات)";
    return text + (result.note ? "\n(" + result.note + ")" : "");
  }

  function initRunnerPanel() {
    var codeEl = $("runner-code"), runBtn = $("runner-run"), clearBtn = $("runner-clear");
    var statusEl = $("runner-status"), outEl = $("runner-out");
    if (!codeEl || !runBtn || !outEl) return;

    function setStatus(text, tone) {
      if (!statusEl) return;
      statusEl.textContent = text || "";
      statusEl.className = "status" + (tone ? " " + tone : "");
    }

    runBtn.addEventListener("click", async function () {
      var code = codeEl.value.trim();
      if (!code) { setStatus("اكتب كود الأول.", "bad"); codeEl.focus(); return; }
      runBtn.disabled = true;
      setStatus("بشغّل…");
      outEl.hidden = false;
      outEl.textContent = "";
      try {
        var result = await runInSandbox(code);
        outEl.textContent = result.output || "(مفيش مخرجات)";
        setStatus(result.note ? result.note : "خلص", result.note ? "bad" : "ok");
      } catch (error) {
        setStatus(error && error.message ? error.message : "مش راضي يشغّل.", "bad");
      } finally {
        runBtn.disabled = false;
      }
    });

    if (clearBtn) clearBtn.addEventListener("click", function () {
      outEl.textContent = "";
      outEl.hidden = true;
      setStatus("");
    });
  }


  /* ---------- ٦ط) مراجع الكود (v3.37.0) ----------
     بيلاقي الغلط في الكود ويطلع نسخة مصلّحة، وبعدها تتشغّل في المشغّل
     أو تتحفظ في المكتبة. كله بمفتاح المستخدم ومفيش أي حاجة بره التطبيق.
  ---------------------------------------------- */

  var REVIEW_SYSTEM = "انت مراجع كود صارم ومفيد. قواعدك: (١) اذكر الغلط الحقيقي بس — منطق، حدود مصفوفة، تعامل مع الأخطاء، أمان، أداء — من غير فلسفة ولا اقتراحات شكلية. (٢) لكل مشكلة: سطر واحد بيقول المشكلة فين وإيه أثرها. (٣) بعد المشاكل، اكتب الكود المصلّح كامل بين ``` ولغة الكود. (٤) لو الكود سليم، قول «مفيش مشاكل حقيقية» ولسه اكتب النسخة النهائية. (٥) بالعربي المصري البسيط في الشرح، والكود زي ما هو بلغته.";

  function reviewPrompt(codeText, lang) {
    var label = lang && lang !== "auto" ? lang : "اكتشف اللغة بنفسك";
    return "راجع الكود ده (اللغة: " + label + "):\n\n```\n" + codeText + "\n```";
  }

  function splitReview(text) {
    var raw = String(text || "");
    var match = raw.match(/```[a-zA-Z0-9+#-]*\s*([\s\S]*?)```/);
    var fixed = match ? match[1].trim() : "";
    var notes = match ? raw.replace(match[0], "").trim() : raw.trim();
    return { notes: notes, fixed: fixed };
  }

  async function reviewCode(codeText, lang) {
    return await askTask("code", reviewPrompt(codeText, lang), REVIEW_SYSTEM, 4096);
  }

  async function toolReviewCode(args) {
    var codeText = String(args.code || args.text || "").trim();
    if (codeText.length < 10) throw new Error("ابعت الكود اللي عايز أراجعه.");
    var answer = await reviewCode(codeText, String(args.lang || "auto"));
    CoreMemory.add("review", "مراجعة كود: " + codeText.slice(0, 40), answer);
    var parts = splitReview(answer);
    var saved = await saveToLibrary("مراجعة كود: " + codeText.slice(0, 40), answer, "review");
    var out = parts.notes || answer;
    if (parts.fixed) out += "\n\nالكود المصلّح:\n" + parts.fixed;
    if (saved) out += "\n\n(المراجعة اتحفظت في مكتبتك)";
    return out;
  }

  function initReviewPanel() {
    var codeEl = $("review-code"), langEl = $("review-lang"), runBtn = $("review-run");
    var statusEl = $("review-status"), outEl = $("review-out");
    if (!codeEl || !runBtn || !outEl) return;

    function setStatus(text, tone) {
      if (!statusEl) return;
      statusEl.textContent = text || "";
      statusEl.className = "status" + (tone ? " " + tone : "");
    }

    runBtn.addEventListener("click", async function () {
      var codeText = codeEl.value.trim();
      if (codeText.length < 10) { setStatus("الصق الكود الأول.", "bad"); codeEl.focus(); return; }
      runBtn.disabled = true;
      setStatus("براجع…");
      outEl.hidden = true;
      try {
        var answer = await reviewCode(codeText, langEl ? langEl.value : "auto");
        var parts = splitReview(answer);
        outEl.innerHTML = "";
        outEl.hidden = false;
        outEl.appendChild(el("div", "review-notes", parts.notes || answer));
        if (parts.fixed) {
          var box = el("div", "review-fixed");
          box.appendChild(el("div", "review-fixed-title", "الكود المصلّح"));
          box.appendChild(el("pre", "runner-out", parts.fixed));
          var actions = el("div", "msg-tools");
          var runIt = el("button", "mini primary", "▶️ شغّله في المشغّل");
          runIt.type = "button";
          runIt.addEventListener("click", function () {
            var runnerCode = $("runner-code");
            if (runnerCode) runnerCode.value = parts.fixed;
            var opener = document.querySelector('[data-open="runner"]');
            if (opener) opener.click();
          });
          actions.appendChild(runIt);
          if (window.CoreVoice && window.CoreVoice.actionsFor) {
            actions.appendChild(window.CoreVoice.actionsFor(parts.fixed));
          }
          box.appendChild(actions);
          outEl.appendChild(box);
        }
        CoreMemory.add("review", "مراجعة كود: " + codeText.slice(0, 40), answer);
        var saved = await saveToLibrary("مراجعة كود: " + codeText.slice(0, 40), answer, "review");
        setStatus(saved ? "تم واتحفظت في مكتبتك" : "تم", "ok");
      } catch (error) {
        setStatus(error && error.message ? error.message : "حصلت مشكلة، جرب تاني.", "bad");
      } finally {
        runBtn.disabled = false;
      }
    });
  }



  /* ---------- ٦ك) المخطّط (v3.39.0) ----------
     فكرة بالعربي → خطة مرقّمة → كل خطوة مهمة بتتنفّذ فعلاً من جوه
     التطبيق: كود في المشغّل، موقع في مولّد المواقع، API في مولّد
     الـAPI، مراجعة في مراجع الكود، متابعة في تاب الأتمتة.
     لو مفيش مفتاح موديل، بيطلع خطة مبدئية من غير AI بدل ما يقف.
  ---------------------------------------------- */

  var PLAN_SYSTEM = [
    "إنت بتخطط مشاريع صغيرة لشخص بيشتغل من موبايله، ومش بيحب الكلام الكتير.",
    "رجّع JSON بس، من غير أي شرح قبله أو بعده، بالشكل ده:",
    '{"title":"عنوان قصير للخطة","steps":[{"text":"خطوة واحدة واضحة بالعامية المصرية","type":"site","detail":"وصف تفصيلي أو كود أو بريف لو محتاج"}]}',
    "من ٤ لـ ٦ خطوات، مرتّبة من الأول للآخر، وكل خطوة تبدأ بفعل.",
    "type لازم يكون واحد من: site (صفحة/موقع)، api (واجهة بيانات)، code (كود أو حساب)، review (مراجعة كود)، watch (متابعة دورية لسعر أو خبر)، note (شغل يدوي).",
    "detail: لو الخطوة موقع اكتب بريف عربي كامل يتبني منه؛ لو كود اكتب كود JavaScript شغّال؛ لو API اكتب شكل البيانات؛ غير كده سطر توضيحي.",
    "مفيش مقدمات ولا تحذيرات ولا أسئلة. JSON بس."
  ].join("\n");

  var PLAN_TYPES = {
    site: { label: "موقع", icon: "🌐" },
    api: { label: "API", icon: "🔌" },
    code: { label: "كود", icon: "▶️" },
    review: { label: "مراجعة", icon: "🔍" },
    watch: { label: "متابعة", icon: "👁" },
    note: { label: "شغل يدوي", icon: "📝" }
  };

  function guessStepType(text) {
    var t = String(text || "");
    if (/api|واجهة برمج|اندبوينت|endpoint/i.test(t)) return "api";
    if (/موقع|صفحه|صفحة|لاندنج|هبوط/.test(t)) return "site";
    if (/مراجع|راجع الكود|تست|اختبار/.test(t)) return "review";
    if (/راقب|متابعه|متابعة|كل يوم|كل ساعه|سعر|اخبار|أخبار/.test(t)) return "watch";
    if (/كود|داله|دالة|سكربت|احسب|حساب|function/.test(t)) return "code";
    return "note";
  }

  function splitPlan(answer) {
    var raw = String(answer || "").trim();
    var fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fenced) raw = fenced[1].trim();
    var start = raw.indexOf("{");
    var end = raw.lastIndexOf("}");
    if (start === -1 || end <= start) return { title: "", steps: [] };
    var parsed;
    try { parsed = JSON.parse(raw.slice(start, end + 1)); } catch (error) { return { title: "", steps: [] }; }
    var steps = Array.isArray(parsed.steps) ? parsed.steps : [];
    var clean = [];
    steps.forEach(function (step) {
      var text = String((step && (step.text || step.title || step.step)) || "").trim();
      if (!text) return;
      var type = String((step && step.type) || "").toLowerCase();
      if (!PLAN_TYPES[type]) type = guessStepType(text);
      clean.push({ text: text, type: type, detail: String((step && (step.detail || step.description)) || "").trim() });
    });
    return { title: String(parsed.title || "").trim(), steps: clean.slice(0, 8) };
  }

  function localPlan(idea) {
    var text = String(idea || "");
    var steps = [{ text: "حدّد الهدف في سطر والجمهور اللي بتكلمه", type: "note", detail: "اكتب في سطر واحد: المشروع ده بيعمل إيه ولمين." }];
    var wantsSite = /موقع|صفحه|صفحة|لاندنج|هبوط/.test(text);
    var wantsApi = /api|واجهة برمج|بيانات/i.test(text);
    var wantsCode = /كود|سكربت|احسب|حساب|دالة/.test(text);
    var wantsWatch = /راقب|متابعة|كل يوم|كل ساعة|سعر|أخبار/.test(text);
    if (wantsSite || (!wantsApi && !wantsCode && !wantsWatch)) {
      steps.push({ text: "ابنِ الصفحة الأولى", type: "site", detail: String(idea || "").slice(0, 300) || "صفحة بسيطة بالعربي فيها الهدف وزر تواصل." });
    }
    if (wantsApi) {
      steps.push({ text: "اعمل API للبيانات", type: "api", detail: "قائمة بيانات بسيطة تتقرا من التطبيق." });
    }
    if (wantsCode) {
      steps.push({ text: "اكتب الجزء الحسابي وشغّله", type: "code", detail: "// جرّب الحساب هنا\nconst total = [45, 65, 30].reduce((a, b) => a + b, 0);\nconsole.log('المجموع', total);" });
    }
    if (wantsWatch) {
      steps.push({ text: "حدّد حاجة تتابعها كل يوم", type: "watch", detail: "راقب سعر الذهب كل يوم وقولّي" });
    }
    steps.push({ text: "راجع الكود وشيل أي غلط", type: "review", detail: "" });
    steps.push({ text: "جرّب النسخة الأولى وعدّل اللي مش عاجبك", type: "note", detail: "افتح كل حاجة، دوّر على اللي مكسور، وارجع عدّل." });
    return { title: "خطة مشروعك", steps: steps.slice(0, 6) };
  }

  async function makePlan(idea) {
    try {
      var answer = await askTask("plan", "الفكرة: " + idea + "\n\nاعمل الخطة.", PLAN_SYSTEM, 1600);
      var plan = splitPlan(answer);
      if (plan.steps.length >= 2) return plan;
    } catch (error) { /* مفيش مفتاح — الخطة المبدئية */ }
    return localPlan(idea);
  }

  function planToText(plan) {
    var lines = [plan.title || "خطة"];
    plan.steps.forEach(function (step, index) {
      lines.push((index + 1) + ". " + step.text + " [" + (PLAN_TYPES[step.type] || PLAN_TYPES.note).label + "]");
    });
    return lines.join("\n");
  }

  function planState() {
    try { return JSON.parse(store.get("core.plan.state", "") || "null"); } catch (error) { return null; }
  }

  function savePlanState(state) {
    try { store.set("core.plan.state", JSON.stringify(state)); } catch (error) {}
  }

  function runPlanStep(step) {
    if (step.type === "site") {
      var brief = $("site-brief");
      if (brief) brief.value = step.detail || step.text;
      var siteOpen = document.querySelector('[data-open="site"]');
      if (siteOpen) siteOpen.click();
      var siteRun = $("site-run");
      if (siteRun) siteRun.click();
      return "بتبني الموقع…";
    }
    if (step.type === "api") {
      var apiTitle = $("api-title");
      if (apiTitle && !apiTitle.value) apiTitle.value = step.text.slice(0, 40);
      var apiOpen = document.querySelector('[data-open="api"]');
      if (apiOpen) apiOpen.click();
      return "مولّد الـAPI اتفتح — اكتب الاسم والسلَج واضغط «اعمل API».";
    }
    if (step.type === "code") {
      var runnerCode = $("runner-code");
      if (runnerCode) runnerCode.value = step.detail || step.text;
      var runnerOpen = document.querySelector('[data-open="runner"]');
      if (runnerOpen) runnerOpen.click();
      var runnerRun = $("runner-run");
      if (runnerRun) runnerRun.click();
      return "بيتشغّل في المشغّل…";
    }
    if (step.type === "review") {
      var reviewCode = $("review-code");
      if (reviewCode && !reviewCode.value && step.detail) reviewCode.value = step.detail;
      var reviewOpen = document.querySelector('[data-open="review"]');
      if (reviewOpen) reviewOpen.click();
      return "مراجع الكود اتفتح — الزق الكود واضغط «راجع».";
    }
    if (step.type === "watch") {
      var taskInput = $("task-input");
      if (taskInput) taskInput.value = step.detail || step.text;
      var autoOpen = document.querySelector('[data-open="automation"]');
      if (autoOpen) autoOpen.click();
      var taskAdd = $("task-add");
      if (taskAdd) taskAdd.click();
      return "المتابعة اتحطت في تاب الأتمتة — راجعها واضغط حفظ.";
    }
    return "الخطوة دي شغل يدوي — علّم عليها لما تخلص.";
  }

  var planRenderHook = null;

  function initPlannerPanel() {
    var ideaEl = $("plan-idea"), runBtn = $("plan-run"), saveBtn = $("plan-save");
    var statusEl = $("plan-status"), outEl = $("plan-out");
    if (!ideaEl || !runBtn || !outEl) return;

    var state = planState();

    function setStatus(text, tone) {
      if (!statusEl) return;
      statusEl.textContent = text || "";
      statusEl.className = "status" + (tone ? " " + tone : "");
    }

    function counter() {
      var done = state.steps.filter(function (step) { return step.done; }).length;
      var line = outEl.querySelector(".plan-counter");
      if (line) line.textContent = done + " من " + state.steps.length + " خلصوا";
    }

    function render() {
      outEl.innerHTML = "";
      if (!state || !state.steps || !state.steps.length) { outEl.hidden = true; if (saveBtn) saveBtn.hidden = true; return; }
      outEl.hidden = false;
      if (saveBtn) saveBtn.hidden = false;
      outEl.appendChild(el("div", "plan-title", state.title || "خطة"));
      outEl.appendChild(el("p", "plan-counter", ""));

      state.steps.forEach(function (step, index) {
        var row = el("div", "plan-step" + (step.done ? " done" : ""));
        var box = document.createElement("input");
        box.type = "checkbox";
        box.className = "plan-check";
        box.checked = !!step.done;
        box.addEventListener("change", function () {
          step.done = box.checked;
          row.className = "plan-step" + (step.done ? " done" : "");
          savePlanState(state);
          counter();
        });
        row.appendChild(box);

        var body = el("div", "plan-step-body");
        var head = el("div", "plan-step-head");
        var meta = PLAN_TYPES[step.type] || PLAN_TYPES.note;
        head.appendChild(el("span", "plan-num", String(index + 1)));
        head.appendChild(el("span", "plan-chip", meta.icon + " " + meta.label));
        body.appendChild(head);
        body.appendChild(el("div", "plan-step-text", step.text));
        row.appendChild(body);

        if (step.type !== "note") {
          var go = el("button", "mini", "▶️ نفّذها");
          go.type = "button";
          go.addEventListener("click", function () {
            var message = runPlanStep(step);
            setStatus(message, "ok");
          });
          row.appendChild(go);
        }
        outEl.appendChild(row);
      });

      counter();
    }

    runBtn.addEventListener("click", async function () {
      var idea = ideaEl.value.trim();
      if (idea.length < 8) { setStatus("اكتب فكرتك في سطرين الأول.", "bad"); ideaEl.focus(); return; }
      runBtn.disabled = true;
      setStatus("بفكر…");
      try {
        var plan = await makePlan(idea);
        state = { idea: idea, title: plan.title || idea.slice(0, 60), steps: plan.steps.map(function (step) { return { text: step.text, type: step.type, detail: step.detail, done: false }; }) };
        savePlanState(state);
        CoreMemory.add("plan", "خطة: " + String(state.title || "").slice(0, 50), planToText(state));
        render();
        setStatus("الخطة جاهزة — كل خطوة ليها زرار تنفيذ.", "ok");
      } catch (error) {
        setStatus(error && error.message ? error.message : "حصلت مشكلة، جرب تاني.", "bad");
      } finally {
        runBtn.disabled = false;
      }
    });

    if (saveBtn) {
      saveBtn.addEventListener("click", async function () {
        if (!state) return;
        var saved = await saveToLibrary("خطة: " + String(state.title || "").slice(0, 40), planToText(state), "plan");
        setStatus(saved ? "اتحفظت في مكتبتك" : "مش قادر أحفظ — سجّل دخولك من ⚙️", saved ? "ok" : "bad");
      });
    }

    planRenderHook = function () {
      var fresh = planState();
      if (fresh) { state = fresh; ideaEl.value = state.idea || ideaEl.value; render(); }
    };

    if (state) { ideaEl.value = state.idea || ""; render(); }
  }

  async function enrichPrompt(prompt) {
    var text = String(prompt || "");
    // بناخد المفتاح اللي بيرد فعلًا (أي مزوّد)، مش Google بالعين.
    // قبل كده لو المفتاح على Groq مثلًا، كان بيتم تجاهله ويطلع الوصف من غير تحسين.
    var anyKey = null;
    try {
      if (window.CoreKeys && window.CoreKeys.chatKey) anyKey = window.CoreKeys.chatKey();
    } catch (e) { anyKey = null; }
    if (anyKey && anyKey.provider && anyKey.provider !== "google") {
      try {
        var prov = PROVIDERS[anyKey.provider];
        if (prov && prov.call) {
          var asked = "Convert this Arabic image request into ONE precise English prompt for an image model, max 55 words. Say the subject, the type (logo / product photo / banner / card), the style, background, colors and lighting. If it is a logo say 'flat vector logo, simple bold icon, centered, plain background'. Always end with 'no text, no lettering'. Request: " + text;
          var useModel = anyKey.model || (prov.models && prov.models[0] && prov.models[0].id) || "";
          var reply = await prov.call(anyKey.key, useModel, [{ role: "user", content: asked }], 220, "You rewrite image requests into short precise English prompts.");
          var line2 = String((reply && reply.text) || "").replace(/\s+/g, " ").trim();
          if (line2.length > 12) return line2;
        }
      } catch (e) {}
    }
    var key = "";
    try { key = String(store.get("core.key.google", "") || ""); } catch (e) { key = ""; }
    if (!key && anyKey && anyKey.provider === "google") { try { key = String(anyKey.key || ""); } catch (e) { key = ""; } }
    if (key) {
      try {
        var ctrl = typeof AbortController === "function" ? new AbortController() : null;
        var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, 9000);
        var res = await fetch("https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-lite-latest:generateContent?key=" + encodeURIComponent(key), {
          signal: ctrl ? ctrl.signal : undefined,
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: "Convert this Arabic image request into ONE precise English prompt for an image model, max 55 words. Say the subject, the type (logo / product photo / banner / card), the style, background, colors and lighting. If it is a logo say 'flat vector logo, simple bold icon, centered, plain background'. Always end with 'no text, no lettering'. Request: " + text }] }], generationConfig: { temperature: 0.3, maxOutputTokens: 160 } })
        });
        var data = await res.json();
        var parts = (((data.candidates || [])[0] || {}).content || {}).parts || [];
        var line = parts.map(function (p) { return p.text || ""; }).join(" ").replace(/\s+/g, " ").trim();
        if (line.length > 12) return line;
      } catch (e) {}
    }
    return text + ". Clean centered composition, soft studio light, high detail, no lettering.";
  }

  async function toolMakeImage(args) {
    var prompt = String(args.prompt || args.text || args.idea || args.description || "").trim();
    if (prompt.length < 3) throw new Error("اكتب وصف الصورة الأول.");
    var token = "";
    try { token = String(localStorage.getItem("core.cf.token") || ""); } catch (e) { token = ""; }
    if (!token) throw new Error("محتاج توكن Cloudflare في ⚙️ الأول عشان أولّد الصور.");
    var response = await fetch(WORKER_HOST + "/cf_publish", {
      method: "POST",
      headers: Object.assign({ "Content-Type": "application/json" }, workerAuth()),
      body: JSON.stringify({ token: token, account: "fbef67374209ddafdb601eae75c3da2a", image: true, model: "@cf/black-forest-labs/flux-1-schnell", prompt: await enrichPrompt(prompt) })
    });
    var data = await response.json().catch(function () { return null; });
    if (!response.ok || !data || !data.ok) {
      var why = data && (data.errors || data.error) || ("HTTP " + response.status);
      throw new Error("توليد الصورة فشل: " + String(why).slice(0, 160));
    }
    window.__coreLastImage = "data:" + (data.type || "image/jpeg") + ";base64," + data.b64;
    return "الصورة اتولدت — ظاهرة تحت في المحادثة. الوصف: " + prompt;
  }

  async function toolMakePlan(args) {
    var idea = String(args.idea || args.prompt || args.request || args.text || "").trim();
    if (idea.length < 8) throw new Error("اكتب الفكرة الأول عشان أخططها.");
    var plan = await makePlan(idea);
    var state = { idea: idea, title: plan.title || idea.slice(0, 60), steps: plan.steps.map(function (step) { return { text: step.text, type: step.type, detail: step.detail, done: false }; }) };
    savePlanState(state);
    CoreMemory.add("plan", "خطة: " + String(state.title || "").slice(0, 50), planToText(state));
    if (planRenderHook) planRenderHook();
    return planToText(state) + "\n\n(الخطة اتحطت في قسم 🗂️ المخطّط — تقدر تنفّذ أي خطوة من هناك.)";
  }







  /* ---------- ٦ف) فورمات (v3.45.0) ----------
     المستخدم بيعمل فورم وياخد لينك، والردود بتتجمع في قاعدة البيانات
     وتنزل CSV. الفورم بيبدأ مقفول — الفتح اختيار صريح، ومحدش يقدر
     يقرا الردود من غير حساب صاحب الفورم.
  ---------------------------------------------- */

  var FORM_TYPES = { "نص": "text", "رقم": "number", "ايميل": "email", "إيميل": "email", "تليفون": "tel", "تاريخ": "date", "طويل": "long", text: "text", number: "number", email: "email", tel: "tel", date: "date", long: "long" };

  async function formCall(payload) {
    var session = jobsSession();
    if (!session) throw new Error("سجّل دخولك من ⚙️ الأول عشان الفورمات تشتغل.");
    var response = await fetch(WORKER_HOST + "/forms", {
      method: "POST",
      headers: { "Authorization": "Bearer " + session.access_token, "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
    var data = await response.json().catch(function () { return null; });
    if (!response.ok) {
      var reason = data && data.error ? data.error : "HTTP " + response.status;
      if (reason === "sign_in_required") throw new Error("الجلسة انتهت — سجّل دخولك من ⚙️ تاني.");
      throw new Error("السيرفر رفض الطلب (" + reason + ")");
    }
    return data || {};
  }

  function parseFormFields(spec) {
    return String(spec || "").split(/[,،]/).map(function (part) {
      var required = part.indexOf("*") > -1;
      var clean = part.replace(/\*/g, "");
      var bits = clean.split(":");
      var label = String(bits[0] || "").trim();
      if (!label) return null;
      var typeRaw = String(bits[1] || "نص").trim();
      var type = FORM_TYPES[typeRaw] || FORM_TYPES[typeRaw.toLowerCase()] || "text";
      return { key: label.replace(/\s+/g, "_").toLowerCase(), label: label, type: type, required: required };
    }).filter(Boolean).slice(0, 12);
  }

  function formLink(slug) {
    return WORKER_HOST + "/forms?slug=" + encodeURIComponent(slug);
  }

  function initFormsPanel() {
    var nameEl = $("fm-name"), fieldsEl = $("fm-fields"), createBtn = $("fm-create");
    var refreshBtn = $("fm-refresh"), statusEl = $("fm-status"), listEl = $("fm-list");
    var openEl = $("fm-open"), titleEl = $("fm-title"), toggleBtn = $("fm-toggle");
    var copyBtn = $("fm-copy"), csvBtn = $("fm-csv"), rowStatusEl = $("fm-row-status");
    var warnEl = $("fm-warn"), rowsWrap = $("fm-rows-wrap"), rowsEl = $("fm-rows");
    if (!createBtn || !listEl) return;
    var active = null;
    var currentSubs = [];

    function setStatus(text, tone) {
      if (!statusEl) return;
      statusEl.textContent = text || "";
      statusEl.className = "status" + (tone ? " " + tone : "");
    }

    function setRowStatus(text, tone) {
      if (!rowStatusEl) return;
      rowStatusEl.textContent = text || "";
      rowStatusEl.className = "status" + (tone ? " " + tone : "");
    }

    function renderList(forms) {
      listEl.innerHTML = "";
      if (!forms || !forms.length) {
        listEl.appendChild(el("p", "hint", "مفيش فورمات لسه. اعمل أول واحد من فوق."));
        return;
      }
      forms.forEach(function (form) {
        var card = el("button", "db-table-card" + (active && active.id === form.id ? " active" : ""));
        card.type = "button";
        card.appendChild(el("span", "db-table-name", form.name));
        card.appendChild(el("span", "db-table-meta", (form.submissions || 0) + " رد · " + (form.is_open ? "مفتوح" : "مقفول")));
        card.addEventListener("click", function () { openForm(form); });
        listEl.appendChild(card);
      });
    }

    function renderSubs() {
      if (!rowsEl || !active) return;
      rowsEl.innerHTML = "";
      var fields = active.fields || [];
      if (!currentSubs.length) {
        if (rowsWrap) rowsWrap.hidden = true;
        return;
      }
      if (rowsWrap) rowsWrap.hidden = false;
      var head = document.createElement("tr");
      fields.forEach(function (field) {
        var th = document.createElement("th");
        th.textContent = field.label;
        head.appendChild(th);
      });
      var when = document.createElement("th");
      when.textContent = "الوقت";
      head.appendChild(when);
      rowsEl.appendChild(head);
      currentSubs.forEach(function (sub) {
        var tr = document.createElement("tr");
        fields.forEach(function (field) {
          var td = document.createElement("td");
          td.textContent = String((sub.data && sub.data[field.key]) || "");
          tr.appendChild(td);
        });
        var td = document.createElement("td");
        td.textContent = jobsAgo(sub.created_at);
        tr.appendChild(td);
        rowsEl.appendChild(tr);
      });
    }

    async function loadSubs() {
      if (!active) return;
      var data = await formCall({ action: "list_submissions", id: active.id });
      currentSubs = data.submissions || [];
      renderSubs();
    }

    async function openForm(form) {
      active = form;
      if (titleEl) titleEl.textContent = "📝 " + form.name;
      if (openEl) openEl.hidden = false;
      if (toggleBtn) toggleBtn.textContent = form.is_open ? "اقفل الفورم" : "افتح الفورم";
      if (copyBtn) copyBtn.hidden = !form.is_open;
      if (warnEl) warnEl.hidden = !form.is_open;
      setRowStatus("");
      try {
        await loadSubs();
        await loadForms();
      } catch (error) { setRowStatus(error.message, "bad"); }
    }

    async function loadForms() {
      if (!jobsSession()) {
        listEl.innerHTML = "";
        listEl.appendChild(el("p", "hint", "سجّل دخولك من ⚙️ عشان تشوف فورماتك."));
        return;
      }
      try {
        var data = await formCall({ action: "list_forms" });
        renderList(data.forms || []);
      } catch (error) {
        setStatus(error && error.message ? error.message : "مش قادر أجيب الفورمات.", "bad");
      }
    }

    createBtn.addEventListener("click", async function () {
      var name = (nameEl && nameEl.value || "").trim();
      var fields = parseFormFields(fieldsEl && fieldsEl.value);
      if (!name) { setStatus("اكتب اسم الفورم.", "bad"); return; }
      if (!fields.length) { setStatus("اكتب حقل واحد على الأقل — مثلاً «الاسم:نص*».", "bad"); return; }
      createBtn.disabled = true;
      setStatus("بعمل الفورم…");
      try {
        var data = await formCall({ action: "create_form", name: name, fields: fields });
        if (nameEl) nameEl.value = "";
        if (fieldsEl) fieldsEl.value = "";
        setStatus("الفورم اتعمل — مقفول لحد ما تفتحه.", "ok");
        await loadForms();
        if (data.form) await openForm(data.form);
      } catch (error) {
        setStatus(error && error.message ? error.message : "مش قادر أعمل الفورم.", "bad");
      } finally {
        createBtn.disabled = false;
      }
    });

    if (toggleBtn) {
      toggleBtn.addEventListener("click", async function () {
        if (!active) return;
        var open = !active.is_open;
        toggleBtn.disabled = true;
        setRowStatus(open ? "بفتح…" : "بقفل…");
        try {
          var data = await formCall({ action: "toggle", id: active.id, open: open });
          active = data.form || active;
          toggleBtn.textContent = active.is_open ? "اقفل الفورم" : "افتح الفورم";
          if (copyBtn) copyBtn.hidden = !active.is_open;
          if (warnEl) warnEl.hidden = !active.is_open;
          await loadForms();
          setRowStatus(active.is_open ? "اتفتح — انسخ اللينك وابعته" : "اتقفل — مش بياخد ردود", "ok");
        } catch (error) {
          setRowStatus(error && error.message ? error.message : "مش قادر أغيّر الحالة.", "bad");
        } finally {
          toggleBtn.disabled = false;
        }
      });
    }

    if (copyBtn) {
      copyBtn.addEventListener("click", function () {
        if (!active) return;
        try {
          navigator.clipboard.writeText(formLink(active.slug));
          setRowStatus("اللينك اتنسخ", "ok");
        } catch (error) {
          setRowStatus(formLink(active.slug));
        }
      });
    }

    if (csvBtn) {
      csvBtn.addEventListener("click", function () {
        if (!active) return;
        if (!currentSubs.length) { setRowStatus("مفيش ردود تنزّلها.", "bad"); return; }
        var fields = active.fields || [];
        var lines = [fields.map(function (field) { return field.label; }).concat(["الوقت"]).join(",")];
        currentSubs.forEach(function (sub) {
          var cells = fields.map(function (field) {
            var text = String((sub.data && sub.data[field.key]) || "");
            return /[",\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
          });
          cells.push(new Date(sub.created_at).toISOString());
          lines.push(cells.join(","));
        });
        var blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8" });
        var url = URL.createObjectURL(blob);
        var link = document.createElement("a");
        link.href = url;
        link.download = active.name + "-ردود.csv";
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
        setRowStatus("اتنزّل", "ok");
      });
    }

    if (refreshBtn) refreshBtn.addEventListener("click", function () { loadForms(); if (active) loadSubs().catch(function () {}); });
    document.addEventListener("core:section", function (event) {
      if (event && event.detail && event.detail.name === "forms") loadForms();
    });
    document.addEventListener("core:auth-changed", function () { loadForms(); });
    loadForms();
  }

  function initSchedulesPanel() {
    if (window.CoreSchedules) window.CoreSchedules.init();
  }

  function initTranslatePanel() {
    if (window.CoreTranslate) window.CoreTranslate.init();
  }

  function initEditorPanel() {
    if (window.CoreEditor) window.CoreEditor.init();
  }

  function initSheetsPanel() {
    if (window.CoreSheets) window.CoreSheets.init();
  }

  function initSlidesPanel() {
    if (window.CoreSlides) window.CoreSlides.init();
  }

  function initFileManagerPanel() {
    if (window.CoreFiles) window.CoreFiles.init();
  }

  function initWorkspacePanel() {
    if (window.CoreWorkspace) window.CoreWorkspace.init();
  }

  function initTimeTrackPanel() {
    if (window.CoreTimeTrack) window.CoreTimeTrack.init();
  }

  function initVoiceAssistantPanel() {
    // CoreVoice بيوفّر الأدوات (نطق/إملاء/مشاركة) مش لوحة، فمفيش init.
    if (window.CoreVoice && typeof window.CoreVoice.init === "function") window.CoreVoice.init();
  }

  function initBackupRestorePanel() {
    if (window.CoreBackupRestore) window.CoreBackupRestore.init();
  }

  function initPathPanel() {
    if (window.CorePath) window.CorePath.init();
  }

  function initPricingPanel() {
    if (window.CorePricing) window.CorePricing.init();
  }

  function initInvoicesPanel() {
    if (window.CoreInvoices) window.CoreInvoices.init();
  }

  function initCatalogPanel() {
    if (window.CoreCatalog) window.CoreCatalog.init();
  }

  function initStockPanel() {
    if (window.CoreStock) window.CoreStock.init();
  }

  function initCustomersPanel() {
    if (window.CoreCustomers) window.CoreCustomers.init();
  }

  function initDebtsPanel() {
    if (window.CoreDebts) window.CoreDebts.init();
  }

  function initInstallmentsPanel() {
    if (window.CoreInstallments) window.CoreInstallments.init();
  }

  function initBudgetPanel() {
    if (window.CoreBudget) window.CoreBudget.init();
  }

  function initVCardPanel() {
    if (window.CoreVCard) window.CoreVCard.init();
  }

  function initWordmarkPanel() {
    if (window.CoreWordmark) window.CoreWordmark.init();
  }

  function initShareImagePanel() {
    if (window.CoreShareImage) window.CoreShareImage.init();
  }

  function initDiscountPanel() {
    if (window.CoreDiscount) window.CoreDiscount.init();
  }

  function initSuppliersPanel() {
    if (window.CoreSuppliers) window.CoreSuppliers.init();
  }

  function initDigestPanel() {
    if (window.CoreDigest) window.CoreDigest.init();
  }

  function initWagesPanel() {
    if (window.CoreWages) window.CoreWages.init();
  }

  function initDeliveryPanel() {
    if (window.CoreDelivery) window.CoreDelivery.init();
  }

  function initRemindersPanel() {
    if (window.CoreReminders) window.CoreReminders.init();
  }

  function initExpensesPanel() {
    if (window.CoreExpenses) window.CoreExpenses.init();
  }

  function initShoppingPanel() {
    if (window.CoreShopping) window.CoreShopping.init();
  }

  function initBrainPanel() {
    if (window.CoreBrain) window.CoreBrain.init();
  }

  function initKeysPanel() {
    if (window.CoreKeys) window.CoreKeys.init();
  }

  function initOcrPanel() {
    if (window.CoreOcr) window.CoreOcr.init();
  }

  function initBoardPanel() {
    if (window.CoreBoard) window.CoreBoard.init();
  }

  function initImageGenPanel() {
    if (window.CoreImageGen) window.CoreImageGen.init();
  }

  function initLinkSumPanel() {
    if (window.CoreLinkSum) window.CoreLinkSum.init();
  }

  function initDiffPanel() {
    if (window.CoreDiff) window.CoreDiff.init();
  }

  function initConverterPanel() {
    if (window.CoreConverter) window.CoreConverter.init();
  }

  async function toolSchedule(args) {
    if (!window.CoreSchedules) throw new Error("الجدولة مش محمّلة — حدّث الصفحة.");
    return await window.CoreSchedules.tool(args);
  }

  async function toolForms(args) {
    var action = String(args.action || "list_forms");
    if (action === "create_form") {
      var fields = parseFormFields(args.fields || "");
      if (!fields.length) throw new Error("اكتب الحقول بالشكل «الاسم:نص*, الإيميل:إيميل».");
      var created = await formCall({ action: "create_form", name: String(args.name || "فورم"), fields: fields });
      return "الفورم «" + (created.form && created.form.name ? created.form.name : args.name) + "» اتعمل ومقفول. تفتحه وتاخد اللينك من قسم 📝 فورمات.";
    }
    var data = await formCall({ action: "list_forms" });
    var list = data.forms || [];
    if (!list.length) return "مفيش فورمات لسه.";
    return list.map(function (form) { return "• " + form.name + " — " + (form.submissions || 0) + " رد · " + (form.is_open ? "مفتوح" : "مقفول"); }).join("\n");
  }

  /* ---------- ٦ع/٦ف) قاعدة بياناتي وفورمات — في assets/dbforms.js ---------- */

  function initMyDbPanel() {
    if (window.CoreDbForms) window.CoreDbForms.initMyDb();
  }

  function initFormsPanel() {
    if (window.CoreDbForms) window.CoreDbForms.initForms();
  }

  async function toolSmallDb(args) {
    if (!window.CoreDbForms) throw new Error("قاعدة البيانات مش محمّلة — حدّث الصفحة.");
    return await window.CoreDbForms.toolSmallDb(args);
  }

  async function toolForms(args) {
    if (!window.CoreDbForms) throw new Error("الفورمات مش محمّلة — حدّث الصفحة.");
    return await window.CoreDbForms.toolForms(args);
  }

  /* ---------- ٦س) مهام السيرفر — في assets/serverjobs.js ---------- */

  function initServerJobsPanel() {
    if (window.CoreServerJobs) window.CoreServerJobs.init();
  }

  async function toolServerJob(args) {
    if (!window.CoreServerJobs) throw new Error("مهام السيرفر مش محمّلة — حدّث الصفحة.");
    return await window.CoreServerJobs.tool(args);
  }

  /* ---------- ٦ن) قارئ الملفات (v3.42.0) ----------
     PDF / شيت / CSV / نص / صورة → نص وبيانات نضيفة. كل الحساب في
     المتصفح: الملف مبيطلعش من الجهاز. مكتبات PDF والشيتات بتتحمّل
     من CDN وقت الحاجة بس (lazy)، ولو النت مقطوع بنقول للمستخدم.
  ---------------------------------------------- */

  var PDF_CDN = "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.6.82/build/pdf.min.mjs";
  var PDF_WORKER = "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.6.82/build/pdf.worker.min.mjs";
  var XLSX_CDN = "https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js";

  function detectDelimiter(text) {
    var firstLine = String(text || "").split(/\r?\n/)[0] || "";
    var counts = { ",": (firstLine.match(/,/g) || []).length, ";": (firstLine.match(/;/g) || []).length, "\t": (firstLine.match(/\t/g) || []).length };
    var best = ",";
    Object.keys(counts).forEach(function (key) { if (counts[key] > counts[best]) best = key; });
    return best;
  }

  function parseCsv(text, delimiter) {
    var delim = delimiter || detectDelimiter(text);
    var rows = [];
    var row = [];
    var field = "";
    var quoted = false;
    var source = String(text || "").replace(/^\uFEFF/, "");
    for (var i = 0; i < source.length; i++) {
      var ch = source.charAt(i);
      if (quoted) {
        if (ch === '"') {
          if (source.charAt(i + 1) === '"') { field += '"'; i++; }
          else quoted = false;
        } else field += ch;
        continue;
      }
      if (ch === '"') { quoted = true; continue; }
      if (ch === delim) { row.push(field); field = ""; continue; }
      if (ch === "\n") { row.push(field); rows.push(row); row = []; field = ""; continue; }
      if (ch === "\r") continue;
      field += ch;
    }
    if (field.length || row.length) { row.push(field); rows.push(row); }
    return rows.filter(function (cells) { return cells.some(function (cell) { return String(cell).trim() !== ""; }); });
  }

  function rowsToCsv(rows) {
    return rows.map(function (cells) {
      return cells.map(function (cell) {
        var value = String(cell == null ? "" : cell);
        return /[",\n]/.test(value) ? '"' + value.replace(/"/g, '""') + '"' : value;
      }).join(",");
    }).join("\n");
  }

  function readAsText(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () { resolve(String(reader.result || "")); };
      reader.onerror = function () { reject(new Error("مش قادر أقرا الملف.")); };
      reader.readAsText(file);
    });
  }

  function readAsArrayBuffer(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () { resolve(reader.result); };
      reader.onerror = function () { reject(new Error("مش قادر أقرا الملف.")); };
      reader.readAsArrayBuffer(file);
    });
  }

  async function loadPdfLib() {
    if (window.pdfjsLib) return window.pdfjsLib;
    var lib = await import(PDF_CDN);
    lib.GlobalWorkerOptions.workerSrc = PDF_WORKER;
    window.pdfjsLib = lib;
    return lib;
  }

  async function loadXlsxLib() {
    if (window.XLSX) return window.XLSX;
    await new Promise(function (resolve, reject) {
      var tag = document.createElement("script");
      tag.src = XLSX_CDN;
      tag.onload = resolve;
      tag.onerror = function () { reject(new Error("مش قادر أجيب قارئ الشيتات — محتاج نت أول مرة.")); };
      document.head.appendChild(tag);
    });
    if (!window.XLSX) throw new Error("قارئ الشيتات مش اتحمّل.");
    return window.XLSX;
  }

  async function readPdfText(file) {
    var lib;
    try { lib = await loadPdfLib(); }
    catch (error) { throw new Error("قارئ PDF محتاج نت أول مرة عشان يتحمّل. جرّب تاني والنت شغّال."); }
    var buffer = await readAsArrayBuffer(file);
    var doc = await lib.getDocument({ data: new Uint8Array(buffer) }).promise;
    var pages = [];
    for (var pageNo = 1; pageNo <= doc.numPages; pageNo++) {
      var page = await doc.getPage(pageNo);
      var content = await page.getTextContent();
      var line = content.items.map(function (item) { return item.str; }).join(" ").replace(/\s+/g, " ").trim();
      pages.push(line);
    }
    return { pages: doc.numPages, text: pages.join("\n\n") };
  }

  async function readSheetRows(file) {
    var lib;
    try { lib = await loadXlsxLib(); }
    catch (error) { throw new Error("قارئ الشيتات محتاج نت أول مرة عشان يتحمّل. جرّب تاني والنت شغّال."); }
    var buffer = await readAsArrayBuffer(file);
    var book = lib.read(new Uint8Array(buffer), { type: "array" });
    var sheet = book.Sheets[book.SheetNames[0]];
    return lib.utils.sheet_to_json(sheet, { header: 1, raw: false, defval: "" });
  }

  function renderTable(rows) {
    var table = $("file-table");
    if (!table) return;
    table.innerHTML = "";
    var limit = Math.min(rows.length, 50);
    for (var r = 0; r < limit; r++) {
      var tr = document.createElement("tr");
      (rows[r] || []).forEach(function (cell, index) {
        var node = document.createElement(r === 0 ? "th" : "td");
        node.textContent = String(cell == null ? "" : cell);
        if (index === 0) node.className = "file-first";
        tr.appendChild(node);
      });
      table.appendChild(tr);
    }
  }

  function initFilesPanel() {
    var drop = $("file-drop"), input = $("file-input"), modeEl = $("file-mode");
    var statusEl = $("file-status"), summaryEl = $("file-summary");
    var tableWrap = $("file-table-wrap"), textEl = $("file-text");
    var previewWrap = $("file-preview-wrap"), previewEl = $("file-preview"), actions = $("file-actions");
    if (!drop || !input) return;
    var last = { name: "", text: "", rows: null, csv: "" };

    function setStatus(text, tone) {
      if (!statusEl) return;
      statusEl.textContent = text || "";
      statusEl.className = "status" + (tone ? " " + tone : "");
    }

    function sizeLabel(bytes) {
      if (bytes > 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1) + " ميجا";
      if (bytes > 1024) return Math.round(bytes / 1024) + " كيلو";
      return bytes + " بايت";
    }

    function showActions() {
      if (!actions) return;
      actions.hidden = false;
      actions.innerHTML = "";

      if (last.text) {
        var copy = el("button", "mini", "📋 انسخ النص");
        copy.type = "button";
        copy.addEventListener("click", function () {
          try { navigator.clipboard.writeText(last.text); setStatus("اتنسخ", "ok"); }
          catch (error) { setStatus("مش قادر أنسخ.", "bad"); }
        });
        actions.appendChild(copy);

        var save = el("button", "mini primary", "💾 احفظه في مكتبتك");
        save.type = "button";
        save.addEventListener("click", async function () {
          var saved = await saveToLibrary("ملف: " + last.name.slice(0, 45), last.text, "content");
          setStatus(saved ? "اتحفظ في مكتبتك" : "مش قادر أحفظ — سجّل دخولك من ⚙️", saved ? "ok" : "bad");
        });
        actions.appendChild(save);
      }

      if (last.csv) {
        var csvCopy = el("button", "mini", "📋 انسخ CSV");
        csvCopy.type = "button";
        csvCopy.addEventListener("click", function () {
          try { navigator.clipboard.writeText(last.csv); setStatus("اتنسخ", "ok"); }
          catch (error) { setStatus("مش قادر أنسخ.", "bad"); }
        });
        actions.appendChild(csvCopy);

        var dl = el("button", "mini", "⬇️ نزّل CSV");
        dl.type = "button";
        dl.addEventListener("click", function () {
          var blob = new Blob([last.csv], { type: "text/csv;charset=utf-8" });
          var url = URL.createObjectURL(blob);
          var link = document.createElement("a");
          link.href = url;
          link.download = (last.name.replace(/\.[^.]+$/, "") || "table") + ".csv";
          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);
          setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
        });
        actions.appendChild(dl);
      }
    }

    async function handleFile(file) {
      if (!file) return;
      last = { name: file.name || "ملف", text: "", rows: null, csv: "" };
      setStatus("بقرا الملف…");
      if (tableWrap) tableWrap.hidden = true;
      if (textEl) { textEl.hidden = true; textEl.value = ""; }
      if (previewWrap) previewWrap.hidden = true;
      if (actions) actions.hidden = true;
      if (summaryEl) summaryEl.hidden = false;

      var name = String(file.name || "").toLowerCase();
      var type = String(file.type || "");
      var mode = modeEl ? modeEl.value : "auto";
      var summary = ["📄 " + (file.name || "ملف"), sizeLabel(file.size || 0)];

      try {
        if (type.indexOf("image/") === 0) {
          if (previewWrap && previewEl) {
            try { previewEl.src = URL.createObjectURL(file); } catch (error) { previewEl.removeAttribute("src"); }
            previewWrap.hidden = false;
          }
          summary.push(type.replace("image/", "").toUpperCase());
          if (summaryEl) summaryEl.textContent = summary.join(" · ");
          setStatus("دي صورة — معاينة بس. استخراج نص من الصور محتاج مفتاح موديل بصري (لسه).", "ok");
          return;
        }

        var isSheet = /\.(xlsx|xls|csv|tsv)$/.test(name);
        var isPdf = /\.pdf$/.test(name) || type === "application/pdf";

        if (isPdf) {
          var pdf = await readPdfText(file);
          last.text = pdf.text;
          summary.push(pdf.pages + " صفحة");
          if (textEl) { textEl.value = pdf.text; textEl.hidden = false; }
        } else if (isSheet && /\.(xlsx|xls)$/.test(name)) {
          var sheetRows = await readSheetRows(file);
          last.rows = sheetRows;
          last.csv = rowsToCsv(sheetRows);
          last.text = last.csv;
          summary.push(sheetRows.length + " صف · " + ((sheetRows[0] || []).length) + " عمود");
          renderTable(sheetRows);
          if (tableWrap) tableWrap.hidden = false;
        } else if (isSheet) {
          var raw = await readAsText(file);
          var rows = parseCsv(raw, /\.tsv$/.test(name) ? "\t" : undefined);
          last.rows = rows;
          last.csv = rowsToCsv(rows);
          last.text = last.csv;
          summary.push(rows.length + " صف · " + ((rows[0] || []).length) + " عمود");
          if (mode === "text") {
            if (textEl) { textEl.value = raw; textEl.hidden = false; }
            last.text = raw;
          } else {
            renderTable(rows);
            if (tableWrap) tableWrap.hidden = false;
          }
        } else {
          var plain = await readAsText(file);
          last.text = plain;
          var lines = plain.split(/\r?\n/).length;
          summary.push(lines + " سطر");
          if (textEl) { textEl.value = plain; textEl.hidden = false; }
        }

        if (summaryEl) summaryEl.textContent = summary.join(" · ");
        showActions();
        setStatus("تم — الملف اتقرا جوه جهازك.", "ok");
      } catch (error) {
        if (summaryEl) summaryEl.hidden = true;
        setStatus(error && error.message ? error.message : "مش قادر أقرا الملف ده.", "bad");
      }
    }

    drop.addEventListener("click", function () { input.click(); });
    drop.addEventListener("keydown", function (event) {
      if (event.key === "Enter" || event.key === " ") { event.preventDefault(); input.click(); }
    });
    drop.setAttribute("tabindex", "0");
    drop.setAttribute("role", "button");

    input.addEventListener("change", function () {
      var file = input.files && input.files[0];
      if (file) handleFile(file);
    });

    ["dragenter", "dragover"].forEach(function (kind) {
      drop.addEventListener(kind, function (event) {
        event.preventDefault();
        drop.classList.add("over");
      });
    });
    ["dragleave", "drop"].forEach(function (kind) {
      drop.addEventListener(kind, function (event) {
        event.preventDefault();
        drop.classList.remove("over");
      });
    });
    drop.addEventListener("drop", function (event) {
      var file = event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files[0];
      if (file) handleFile(file);
    });
  }

  async function toolReadFileData(args) {
    var name = String(args.name || args.file || "").trim();
    var rows = CoreMemory.all().filter(function (row) { return row.title.indexOf("ملف:") === 0; });
    if (!name) {
      if (!rows.length) return "مفيش ملفات اتقرت لسه. افتح قسم 📄 قارئ الملفات وحمّل ملف.";
      return rows.slice(0, 5).map(function (row) { return "• " + row.title; }).join("\n");
    }
    var hit = rows.find(function (row) { return row.title.indexOf(name) > -1; });
    return hit ? hit.body.slice(0, 600) : "مفيش ملف بالاسم ده في ذاكرة المشاريع.";
  }

  /* ---------- ٦م) ذاكرة المشاريع الموحّدة (v3.41.0) ----------
     كل المشاريع الصغيرة بتحفظ في نفس المكان: مواقع، APIs، واجهات،
     خطط، مراجعات. المحلي بيشتغل من غير تسجيل دخول، ولو المكتبة
     متوصّلة بيتحفظ فيها كمان بنوعه، فتقدر تسأل عنه بالكلام.
  ---------------------------------------------- */

  var MEMORY_TYPES = { site: "موقع", api: "API", ui: "واجهة", plan: "خطة", review: "مراجعة", content: "محتوى", template: "قالب" };

  var CoreMemory = {
    key: "core.memory.items",
    all: function () {
      try {
        var rows = JSON.parse(store.get(this.key, "[]") || "[]");
        return Array.isArray(rows) ? rows : [];
      } catch (error) { return []; }
    },
    add: function (kind, title, body) {
      var type = MEMORY_TYPES[kind] ? kind : "content";
      var item = {
        id: "m" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
        kind: type,
        title: String(title || "").slice(0, 80),
        body: String(body || "").slice(0, 12000),
        at: Date.now()
      };
      var rows = this.all().filter(function (row) { return !(row.title === item.title && row.kind === item.kind); });
      rows.unshift(item);
      try { store.set(this.key, JSON.stringify(rows.slice(0, 80))); } catch (error) {}
      try { document.dispatchEvent(new CustomEvent("core:memory-added")); } catch (error) {}
      return item;
    },
    search: function (query) {
      var needle = String(query || "").trim().toLowerCase();
      if (!needle) return this.all();
      var words = needle.split(/\s+/).filter(function (w) { return w.length > 1; });
      return this.all().filter(function (row) {
        var hay = (row.title + " " + row.body + " " + (MEMORY_TYPES[row.kind] || "")).toLowerCase();
        return words.every(function (word) { return hay.indexOf(word) > -1; });
      });
    }
  };

  function memoryDate(ts) {
    try {
      var when = new Date(ts);
      return when.toLocaleDateString("ar-EG-u-nu-latn", { day: "numeric", month: "short" }) + " · " + when.toLocaleTimeString("ar-EG-u-nu-latn", { hour: "2-digit", minute: "2-digit" });
    } catch (error) { return ""; }
  }

  function memoryOpen(item) {
    if (item.kind === "plan") {
      var opener = document.querySelector('[data-open="planner"]');
      if (opener) opener.click();
      return;
    }
    if (item.kind === "site" || item.kind === "ui" || item.kind === "template") {
      var wrap = $("unified-preview-wrap"), frame = $("unified-preview");
      if (wrap && frame) { frame.srcdoc = item.body; wrap.hidden = false; }
      return;
    }
    var reviewOpen = document.querySelector('[data-open="review"]');
    if (item.kind === "review" && reviewOpen) reviewOpen.click();
  }

  function initUnifiedPanel() {
    var listEl = $("unified-list"), qEl = $("unified-q"), searchBtn = $("unified-search");
    var askBtn = $("unified-ask"), statusEl = $("unified-status"), answerEl = $("unified-answer");
    var wrap = $("unified-preview-wrap"), frame = $("unified-preview");
    if (!listEl) return;
    var remote = [];

    function setStatus(text, tone) {
      if (!statusEl) return;
      statusEl.textContent = text || "";
      statusEl.className = "status" + (tone ? " " + tone : "");
    }

    function rowsToShow() {
      var local = qEl && qEl.value.trim() ? CoreMemory.search(qEl.value) : CoreMemory.all();
      var seen = {};
      local.forEach(function (row) { seen[row.title] = true; });
      var extra = remote.filter(function (doc) { return !seen[doc.title]; }).map(function (doc) {
        return { kind: MEMORY_TYPES[doc.source] ? doc.source : "content", title: doc.title, body: "", at: doc.created_at, remote: true };
      });
      return local.concat(extra);
    }

    function render() {
      var rows = rowsToShow();
      listEl.innerHTML = "";
      if (!rows.length) {
        listEl.appendChild(el("p", "hint", "لسه مفيش حاجة متخزّنة. اعمل موقع أو واجهة أو خطة وهو هيظهر هنا لوحده."));
        return;
      }
      rows.slice(0, 40).forEach(function (item) {
        var row = el("div", "mem-row");
        var head = el("div", "mem-head");
        head.appendChild(el("span", "mem-chip", MEMORY_TYPES[item.kind] || "حاجة"));
        head.appendChild(el("span", "mem-title", item.title));
        row.appendChild(head);
        row.appendChild(el("div", "mem-date", memoryDate(item.at) + (item.remote ? " · من مكتبتك" : "")));

        var tools = el("div", "msg-tools");
        if (item.body) {
          var open = el("button", "mini", "👁 شوف");
          open.type = "button";
          open.addEventListener("click", function () { memoryOpen(item); if (item.kind !== "site" && item.kind !== "ui") setStatus("اتفتح في قسمه."); });
          tools.appendChild(open);

          var copy = el("button", "mini", "📋 انسخ");
          copy.type = "button";
          copy.addEventListener("click", function () {
            try { navigator.clipboard.writeText(item.body); setStatus("اتنسخ", "ok"); }
            catch (error) { setStatus("مش قادر أنسخ.", "bad"); }
          });
          tools.appendChild(copy);

          if (item.kind === "site" || item.kind === "ui" || item.kind === "template") {
            var dl = el("button", "mini", "⬇️ نزّل");
            dl.type = "button";
            dl.addEventListener("click", function () { downloadHtml(item.body, item.kind); });
            tools.appendChild(dl);
          }
        }
        row.appendChild(tools);
        listEl.appendChild(row);
      });
      if (!qEl || !qEl.value.trim()) setStatus(rows.length + " حاجة محفوظة");
    }

    function loadRemote() {
      if (!window.CoreKB || !window.CoreKB.list) return;
      window.CoreKB.list().then(function (docs) {
        remote = Array.isArray(docs) ? docs : [];
        render();
      }).catch(function () {});
    }

    if (searchBtn) {
      searchBtn.addEventListener("click", function () {
        render();
        var count = rowsToShow().length;
        setStatus(count ? count + " نتيجة" : "مفيش حاجة بالكلام ده", count ? "ok" : "bad");
      });
    }
    if (qEl) {
      qEl.addEventListener("keydown", function (event) {
        if (event.key === "Enter") { event.preventDefault(); if (searchBtn) searchBtn.click(); }
      });
    }
    if (askBtn) {
      askBtn.addEventListener("click", async function () {
        var question = (qEl && qEl.value.trim()) || "";
        if (question.length < 3) { setStatus("اكتب سؤالك الأول.", "bad"); return; }
        askBtn.disabled = true;
        setStatus("بدور…");
        if (answerEl) answerEl.hidden = true;
        try {
          var answer = "";
          if (window.CoreKB && window.CoreKB.ask) {
            try { answer = await window.CoreKB.ask(question); } catch (error) { answer = ""; }
          }
          if (!answer) {
            var hits = CoreMemory.search(question).slice(0, 5);
            answer = hits.length
              ? "مفيش مفتاح موديل دلوقتي، فدي اللي لقيته بالكلمات:\n" + hits.map(function (hit) { return "• " + hit.title + " (" + (MEMORY_TYPES[hit.kind] || "حاجة") + ")"; }).join("\n")
              : "مفيش حاجة في ذاكرة المشاريع عن ده لسه.";
          }
          if (answerEl) {
            answerEl.innerHTML = "";
            String(answer).split("\n").forEach(function (line) { if (line.trim()) answerEl.appendChild(el("p", "", line)); });
            answerEl.hidden = false;
          }
          setStatus("");
        } catch (error) {
          setStatus("حصلت مشكلة في السؤال.", "bad");
        } finally {
          askBtn.disabled = false;
        }
      });
    }

    document.addEventListener("core:section", function (event) {
      if (event && event.detail && event.detail.name === "unified") { loadRemote(); render(); }
    });
    document.addEventListener("core:memory-added", function () { render(); });

    render();
    loadRemote();
  }

  function toolProjectMemory(args) {
    var query = String(args.query || args.q || args.text || "").trim();
    var rows = query ? CoreMemory.search(query) : CoreMemory.all();
    if (!rows.length) return query ? "مفيش حاجة في ذاكرة المشاريع عن «" + query + "»." : "ذاكرة المشاريع فاضية لسه.";
    return rows.slice(0, 8).map(function (row) {
      return "• " + row.title + " — " + (MEMORY_TYPES[row.kind] || "حاجة") + " (" + memoryDate(row.at) + ")";
    }).join("\n");
  }

  /* ---------- ٦ل) المصمّم (v3.40.0) ----------
     وصف بالعربي → واجهة HTML/CSS كاملة في ملف واحد، عربي RTL وموبايل
     أولاً. معاينة معزولة جوه التطبيق، تنزيل، حفظ في المكتبة، وتكملة
     على نفس الواجهة في مولّد المواقع. لو مفيش مفتاح، بتبني واجهة
     مبدئية من قوالب جاهزة بدل ما تقف.
  ---------------------------------------------- */

  var DESIGN_KINDS = {
    form: { label: "فورم / تسجيل" },
    dashboard: { label: "لوحة أرقام" },
    card: { label: "كارت منتج" },
    list: { label: "قائمة / جدول" }
  };

  var DESIGN_SYSTEM = [
    "إنت مصمم واجهات. بتاخد وصف بالعربي وترجّعه HTML كامل في ملف واحد.",
    "قواعد صارمة:",
    "1) رجّع كود HTML بس — من غير أي شرح قبله أو بعده ومن غير ```.",
    "2) الصفحة كلها RTL وبالعربي (dir='rtl' lang='ar')، والـ CSS جوه <style> في نفس الملف.",
    "3) موبايل أولاً: max-width 480px في النص، أزرار مريحة للإصبع، من غير أي ملف خارجي ولا خطوط من النت ولا صور من برّه.",
    "4) استخدم اللون الأساسي اللي هيوصلك في المتغيّر --accent، وخلفية فاتحة هادية، وحواف مدوّرة.",
    "5) الفورم يشتغل من غير سيرفر: الزرار يظهر رسالة تأكيد بسيطة.",
    "6) من غير كلام فلسفي ولا تعليقات كتير. كود نضيف وقابل للقراءة."
  ].join("\n");

  function designPrompt(brief, kind, color) {
    return [
      "نوع الشاشة: " + ((DESIGN_KINDS[kind] || DESIGN_KINDS.form).label),
      "اللون الأساسي: " + color,
      "الوصف: " + brief,
      "",
      "اعمل الواجهة كاملة في ملف HTML واحد."
    ].join("\n");
  }

  function stripHtmlAnswer(answer) {
    var raw = String(answer || "").trim();
    var fenced = raw.match(/```(?:html)?\s*([\s\S]*?)```/i);
    if (fenced) raw = fenced[1].trim();
    var at = raw.toLowerCase().indexOf("<!doctype");
    if (at === -1) at = raw.toLowerCase().indexOf("<html");
    if (at > 0) raw = raw.slice(at);
    var end = raw.toLowerCase().lastIndexOf("</html>");
    if (end > -1) raw = raw.slice(0, end + 7);
    return raw.trim();
  }

  function uiShell(title, color, inner) {
    return "<!doctype html><html lang='ar' dir='rtl'><head><meta charset='utf-8'>" +
      "<meta name='viewport' content='width=device-width, initial-scale=1'>" +
      "<title>" + title + "</title><style>" +
      ":root{--accent:" + color + ";--bg:#f7f6f2;--card:#fff;--ink:#26251f;--muted:#7b7669;--line:#e5e0d4}" +
      "*{box-sizing:border-box}body{margin:0;font-family:system-ui,-apple-system,'Segoe UI',Tahoma,sans-serif;background:var(--bg);color:var(--ink);line-height:1.8}" +
      ".screen{max-width:480px;margin:0 auto;padding:22px 18px 44px}" +
      "h1{font-size:22px;margin:0 0 6px}h2{font-size:16px;margin:0 0 8px}" +
      ".sub{color:var(--muted);font-size:13px;margin:0 0 18px}" +
      ".card{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:16px;margin:0 0 12px}" +
      "label{display:block;font-size:13px;color:var(--muted);margin:12px 0 6px}" +
      "input,select,textarea{width:100%;padding:12px;border:1px solid var(--line);border-radius:12px;font:inherit;background:#fff;color:var(--ink)}" +
      ".btn{display:block;width:100%;margin-top:16px;padding:14px;border:0;border-radius:14px;background:var(--accent);color:#fff;font:inherit;font-weight:700}" +
      ".link{display:block;text-align:center;margin-top:12px;font-size:13px;color:var(--accent);text-decoration:none}" +
      ".row{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:12px 0;border-bottom:1px solid var(--line)}" +
      ".row:last-child{border-bottom:0}" +
      ".big{font-size:30px;font-weight:800;margin:0}" +
      ".pill{display:inline-block;font-size:12px;padding:4px 10px;border-radius:999px;background:rgba(0,0,0,.05);color:var(--muted)}" +
      ".thumb{width:100%;height:130px;border-radius:14px;background:linear-gradient(135deg,var(--accent),rgba(0,0,0,.15))}" +
      ".ok{margin-top:12px;padding:12px;border-radius:12px;background:rgba(0,0,0,.05);font-size:13px}" +
      ".reveal>summary{list-style:none;cursor:pointer}.reveal>summary::-webkit-details-marker{display:none}" +
      "</style></head><body><div class='screen'>" + inner + "</div></body></html>";
  }

  function localDesign(kind, brief, color) {
    var text = String(brief || "").trim();
    var title = text ? text.slice(0, 46) : "شاشة جديدة";
    if (kind === "dashboard") {
      return uiShell("لوحة أرقام", color,
        "<h1>لوحة الأرقام</h1><p class='sub'>" + title + "</p>" +
        "<div class='card'><span class='pill'>إجمالي الشهر</span><p class='big'>١٢٤٬٥٠٠</p><span class='pill'>+١٢٪ عن الشهر اللي فات</span></div>" +
        "<div class='card'><h2>أعلى البنود</h2>" +
        "<div class='row'><span>مبيعات</span><b>٨٤٬٠٠٠</b></div>" +
        "<div class='row'><span>خدمات</span><b>٣٠٬٥٠٠</b></div>" +
        "<div class='row'><span>أخرى</span><b>١٠٬٠٠٠</b></div></div>" +
        "<div class='card'><h2>ملاحظة</h2><p class='sub' style='margin:0'>الأرقام دي نموذج — اربطها ببياناتك الحقيقية بعدين.</p></div>");
    }
    if (kind === "card") {
      return uiShell("كارت منتج", color,
        "<h1>كارت منتج</h1><p class='sub'>" + title + "</p>" +
        "<div class='card'><div class='thumb'></div><h2 style='margin-top:12px'>اسم المنتج</h2>" +
        "<p class='sub'>سطر بيشرح المنتج وفايدته في جملة.</p>" +
        "<p class='big' style='font-size:22px'>١٤٩ جنيه</p>" +
        "<details class='reveal'><summary class='btn'>اطلبه دلوقتي</summary>" +
        "<p class='ok'>وصل الطلب — هنتواصل معاك على واتساب.</p></details></div>" +
        "<div class='card'><h2>التفاصيل</h2><div class='row'><span>التوصيل</span><b>٢–٤ أيام</b></div>" +
        "<div class='row'><span>الدفع</span><b>عند الاستلام</b></div></div>");
    }
    if (kind === "list") {
      return uiShell("قائمة", color,
        "<h1>القائمة</h1><p class='sub'>" + title + "</p>" +
        "<div class='card'>" +
        "<div class='row'><span>العنصر الأول</span><span class='pill'>شغّال</span></div>" +
        "<div class='row'><span>العنصر التاني</span><span class='pill'>شغّال</span></div>" +
        "<div class='row'><span>العنصر التالت</span><span class='pill'>متوقف</span></div>" +
        "<div class='row'><span>العنصر الرابع</span><span class='pill'>شغّال</span></div></div>" +
        "<details class='reveal'><summary class='btn'>أضف عنصر</summary>" +
        "<p class='ok'>النموذج ده للعرض — ضيف اللي بعده من بياناتك.</p></details>");
    }
    return uiShell("فورم", color,
      "<h1>تسجيل الدخول</h1><p class='sub'>" + title + "</p>" +
      "<div class='card'><form>" +
      "<label for='a'>الإيميل</label><input id='a' type='email' placeholder='name@example.com' required>" +
      "<label for='b'>الباسورد</label><input id='b' type='password' placeholder='••••••••' required>" +
      "<details class='reveal'><summary class='btn'>دخول</summary>" +
      "<p class='ok'>تم — النسخة دي للعرض بس، مفيش سيرفر.</p></details>" +
      "</form><a class='link' href='./'>نسيت الباسورد؟</a></div>");
  }

  async function makeDesign(brief, kind, color) {
    var answer = "";
    try {
      answer = await askTask("site", designPrompt(brief, kind, color), DESIGN_SYSTEM, 4096);
    } catch (error) { answer = ""; }
    var html = stripHtmlAnswer(answer);
    if (html && html.indexOf("<") > -1 && html.length > 200) return html;
    return localDesign(kind, brief, color);
  }

  function initDesignerPanel() {
    var briefEl = $("design-brief"), kindEl = $("design-kind"), colorEl = $("design-color");
    var runBtn = $("design-run"), statusEl = $("design-status");
    var wrap = $("design-preview-wrap"), frame = $("design-preview"), actions = $("design-actions");
    if (!briefEl || !runBtn || !frame) return;
    var current = "";

    function setStatus(text, tone) {
      if (!statusEl) return;
      statusEl.textContent = text || "";
      statusEl.className = "status" + (tone ? " " + tone : "");
    }

    function show(html) {
      current = html;
      frame.srcdoc = html;
      wrap.hidden = false;
      actions.hidden = false;
      actions.innerHTML = "";

      var download = el("button", "mini", "⬇️ نزّل الواجهة");
      download.type = "button";
      download.addEventListener("click", function () {
        if (!downloadHtml(html, "ui")) setStatus("مش قادر ينزّل الملف.", "bad");
      });
      actions.appendChild(download);

      var save = el("button", "mini", "💾 احفظها في مكتبتك");
      save.type = "button";
      save.addEventListener("click", async function () {
        var saved = await saveToLibrary("واجهة: " + (briefEl.value.trim().slice(0, 40) || "شاشة"), html, "ui");
        setStatus(saved ? "اتحفظت في مكتبتك" : "مش قادر أحفظ — سجّل دخولك من ⚙️", saved ? "ok" : "bad");
      });
      actions.appendChild(save);

      var cont = el("button", "mini primary", "✨ كمّلها في مولّد المواقع");
      cont.type = "button";
      cont.addEventListener("click", function () {
        var siteBrief = $("site-brief");
        if (siteBrief) siteBrief.value = "كمّل على الواجهة دي: " + (briefEl.value.trim() || "شاشة") + " — نفس اللون " + ((colorEl && colorEl.value) || "#1f6f5f") + " ونفس الروح البسيطة.";
        var opener = document.querySelector('[data-open="site"]');
        if (opener) opener.click();
        setStatus("الواجهة اتحطت في مولّد المواقع — اكتب اللي عايز تزوّده.");
      });
      actions.appendChild(cont);

      if (window.CoreVoice && window.CoreVoice.actionsFor) actions.appendChild(window.CoreVoice.actionsFor(html));
    }

    runBtn.addEventListener("click", async function () {
      var brief = briefEl.value.trim();
      if (brief.length < 6) { setStatus("اوصف الشاشة الأول في سطر.", "bad"); briefEl.focus(); return; }
      runBtn.disabled = true;
      setStatus("برسم…");
      try {
        var html = await makeDesign(brief, kindEl ? kindEl.value : "form", (colorEl && colorEl.value) || "#1f6f5f");
        CoreMemory.add("ui", "واجهة: " + brief.slice(0, 50), html);
        show(html);
        setStatus("الواجهة جاهزة — شوفها تحت.", "ok");
      } catch (error) {
        setStatus(error && error.message ? error.message : "حصلت مشكلة، جرب تاني.", "bad");
      } finally {
        runBtn.disabled = false;
      }
    });
  }

  async function toolMakeUi(args) {
    var brief = String(args.brief || args.description || args.prompt || "").trim();
    if (brief.length < 6) throw new Error("اوصف الشاشة الأول: عايز إيه بالظبط؟");
    var kind = String(args.kind || "form");
    if (!DESIGN_KINDS[kind]) kind = "form";
    var color = String(args.color || "#1f6f5f");
    if (!/^#[0-9a-f]{6}$/i.test(color)) color = "#1f6f5f";
    var html = await makeDesign(brief, kind, color);
    var saved = await saveToLibrary("واجهة: " + brief.slice(0, 40), html, "ui");
    var briefEl = $("design-brief");
    if (briefEl) briefEl.value = brief;
    var opener = document.querySelector('[data-open="designer"]');
    if (opener) opener.click();
    return "عملت الواجهة وحطّيتها في قسم 🎨 المصمّم (" + (DESIGN_KINDS[kind]).label + "). افتح القسم تشوفها وتنزّلها." + (saved ? " واتحفظت في مكتبتك." : "");
  }

  /* ---------- ٦ي) مكتبة القوالب (v3.38.0) ----------
     هياكل جاهزة (صفحة كاملة في ملف واحد) يبدأ منها المستخدم بدل
     الصفحة البيضاء. كلها جواه التطبيق: معاينة معزولة، تنزيل، وتعديل
     بالذكاء الاصطناعي في مولّد المواقع.
  ---------------------------------------------- */

  function shell(title, inner) {
    return "<!doctype html><html lang='ar' dir='rtl'><head><meta charset='utf-8'>" +
      "<meta name='viewport' content='width=device-width, initial-scale=1'>" +
      "<title>" + title + "</title><style>" +
      ":root{--bg:#faf8f2;--card:#fff;--ink:#2b2a26;--muted:#7a7568;--line:#e6e0d4;--accent:#1f6f5f}" +
      "*{box-sizing:border-box}body{margin:0;font-family:system-ui,-apple-system,'Segoe UI',Tahoma,sans-serif;background:var(--bg);color:var(--ink);line-height:1.8}" +
      ".wrap{max-width:760px;margin:0 auto;padding:24px 18px 56px}" +
      "h1{font-size:26px;margin:0 0 8px}h2{font-size:19px;margin:28px 0 10px}" +
      "p{margin:0 0 12px;color:var(--ink, #1c1c1c)}.muted{color:var(--muted);font-size:13px}" +
      ".card{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:18px;margin:14px 0}" +
      ".btn{display:inline-block;background:var(--accent);color:#fff;text-decoration:none;padding:11px 18px;border-radius:12px;font-weight:600;border:0;font:inherit}" +
      ".btn.ghost{background:transparent;color:var(--accent);border:1px solid var(--accent)}" +
      "ul{padding-inline-start:20px;margin:0 0 12px}li{margin-bottom:6px}" +
      "input,textarea{width:100%;padding:10px 12px;border:1px solid var(--line);border-radius:10px;font:inherit;background:#fff}" +
      "label{display:block;font-size:13px;color:var(--muted);margin:10px 0 4px}" +
      "footer{margin-top:32px;font-size:12px;color:var(--muted);text-align:center}" +
      "</style></head><body><div class='wrap'>" + inner + "</div></body></html>";
  }

  var TEMPLATES = [
    {
      id: "personal",
      title: "صفحة شخصية",
      desc: "نبذة، أعمالك، وزر تواصل",
      html: shell("صفحة شخصية", "<h1>مستر يوسف</h1><p class='muted'>بابني حاجات صغيرة على النت</p><div class='card'><h2>عنّي</h2><p>سطرين عن شغلك وخبرتك، واللي بتعمله دلوقتي.</p></div><div class='card'><h2>أعمالي</h2><ul><li>مشروع أول — سطر بيشرحه</li><li>مشروع تاني — سطر بيشرحه</li></ul></div><a class='btn' href='https://wa.me/201000000000'>تواصل معايا</a><footer>© كل الحقوق محفوظة</footer>")
    },
    {
      id: "landing",
      title: "صفحة هبوط",
      desc: "منتج واحد وزر شراء",
      html: shell("صفحة هبوط", "<h1>اسم المنتج</h1><p>وعد واحد واضح بيحل مشكلة العميل في سطر.</p><div class='card'><h2>إيه اللي هتكسبه</h2><ul><li>ميزة أولى بفايدة مباشرة</li><li>ميزة تانية بفايدة مباشرة</li><li>ميزة تالتة بفايدة مباشرة</li></ul><a class='btn' href='#buy'>اطلبه دلوقتي</a></div><div class='card' id='buy'><h2>السعر</h2><p>١٤٩ جنيه — دفعة واحدة.</p><a class='btn' href='https://wa.me/201000000000'>اطلب على واتساب</a></div>")
    },
    {
      id: "menu",
      title: "منيو مطعم",
      desc: "أقسام وأسعار",
      html: shell("المنيو", "<h1>المنيو</h1><p class='muted'>كل يوم من ٩ الصبح لـ ١٢ بالليل</p><div class='card'><h2>مشروبات</h2><ul><li>قهوة تركي — ٣٥</li><li>لاتيه — ٤٥</li><li>شاي — ٢٠</li></ul></div><div class='card'><h2>أكل</h2><ul><li>فول وطعمية — ٤٠</li><li>ساندوتش فراخ — ٦٥</li></ul></div>")
    },
    {
      id: "dashboard",
      title: "لوحة أرقام",
      desc: "أرقام بسيطة بخطوات",
      html: shell("لوحة أرقام", "<h1>لوحة الأرقام</h1><div class='card'><h2>إجمالي الشهر</h2><p style='font-size:32px;margin:0'>١٢٤٬٥٠٠</p><p class='muted'>+١٢٪ عن الشهر اللي فات</p></div><div class='card'><h2>أعلى بنود</h2><ul><li>مبيعات — ٨٤٬٠٠٠</li><li>خدمات — ٣٠٬٥٠٠</li><li>أخرى — ١٠٬٠٠٠</li></ul></div>")
    },
    {
      id: "contact",
      title: "فورم تواصل",
      desc: "اسم وإيميل ورسالة",
      html: shell("تواصل", "<h1>كلّمني</h1><p>ابعت رسالتك وهرد عليك في أقرب وقت.</p><div class='card'><form><label>الاسم</label><input required><label>الإيميل</label><input type='email' required><label>رسالتك</label><textarea rows='4' required></textarea><details class='reveal'><summary class='btn'>ابعت</summary><p class='ok'>وصلت — هرد عليك قريب.</p></details></form></div>")
    },
    {
      id: "thanks",
      title: "صفحة شكر",
      desc: "تأكيد بعد أي طلب",
      html: shell("شكراً", "<h1>شكراً يا صديقي 👋</h1><p>استلمت طلبك وهبدأ فيه على طول. هتلاقي رد مني على نفس الوسيلة اللي كلّمتني منها.</p><div class='card'><h2>الخطوة اللي بعدها</h2><ul><li>هجهز أول نسخة</li><li>هبعتلك تراجعها</li><li>نعدّل اللي تحبه</li></ul></div><a class='btn ghost' href='./'>رجوع</a>")
    }
  ];

  function initTemplatesPanel() {
    var grid = $("template-grid"), wrap = $("template-preview-wrap"), frame = $("template-preview");
    var actions = $("template-actions"), statusEl = $("template-status");
    if (!grid || !frame) return;
    var current = null;

    function setStatus(text, tone) {
      if (!statusEl) return;
      statusEl.textContent = text || "";
      statusEl.className = "status" + (tone ? " " + tone : "");
    }

    function pick(template) {
      current = template;
      frame.srcdoc = template.html;
      wrap.hidden = false;
      actions.hidden = false;
      actions.innerHTML = "";

      var download = el("button", "mini", "⬇️ نزّل القالب");
      download.type = "button";
      download.addEventListener("click", function () {
        if (!downloadHtml(template.html, template.id)) setStatus("مش قادر ينزّل الملف.", "bad");
      });
      actions.appendChild(download);

      var edit = el("button", "mini primary", "✨ عدّله بالذكاء الاصطناعي");
      edit.type = "button";
      edit.addEventListener("click", function () {
        var brief = $("site-brief");
        if (brief) brief.value = "ابدأ من قالب «" + template.title + "» وعدّله: " + template.desc + " — حافظ على نفس الروح البسيطة.";
        var opener = document.querySelector('[data-open="site"]');
        if (opener) opener.click();
        setStatus("القالب اتحط في مولّد المواقع — اكتب التعديل اللي عايزه واضغط «اعمل الموقع».");
      });
      actions.appendChild(edit);

      if (window.CoreVoice && window.CoreVoice.actionsFor) actions.appendChild(window.CoreVoice.actionsFor(template.html));
      setStatus("معاينة «" + template.title + "» — قالب كامل في ملف واحد.");
    }

    TEMPLATES.forEach(function (template) {
      var card = el("button", "template-card");
      card.type = "button";
      card.appendChild(el("span", "template-title", template.title));
      card.appendChild(el("span", "template-desc", template.desc));
      card.addEventListener("click", function () { pick(template); });
      grid.appendChild(card);
    });

    document.addEventListener("core:section", function (event) {
      if (event && event.detail && event.detail.name === "templates" && !current) pick(TEMPLATES[0]);
    });
  }

  /* ---------- ملخص اليوم لكل قسم (v3.31.0) ----------
     كل قسم بياخد ملخص قصير بالعربي عن اللي اتعمل فيه النهاردة،
     بيتحسب من بيانات القسم نفسه، وبيتبعت لتقرير منتصف الليل مرة واحدة.
  ---------------------------------------------- */
  function todayKey() {
    var now = new Date();
    return now.getFullYear() + "-" + String(now.getMonth() + 1).padStart(2, "0") + "-" + String(now.getDate()).padStart(2, "0");
  }

  function sectionSummary(section) {
    var lines = [];
    if (section === "work") {
      var d = null;
      try { d = window.CoreDigest && window.CoreDigest.collect ? window.CoreDigest.collect() : null; } catch (error) { d = null; }
      if (d) {
        lines.push((d.lowStock || []).length ? "مخزون قرب يخلص: " + d.lowStock.length : "المخزون تمام");
        lines.push("ديون ليّا " + Math.round(Number(d.forMe) || 0) + " · عليّا " + Math.round(Number(d.onMe) || 0));
        lines.push("عملاء: " + (d.customers || 0) + " · باقي الميزانية: " + Math.round(Number(d.left) || 0) + " ج.م");
      } else {
        lines.push("افتح «تقرير سريع» تشوف ملخص الشغل");
      }
    } else if (section === "code") {
      var builds = 0;
      try { builds = (JSON.parse(store.get("core.buildlog", "[]")) || []).filter(function (item) { return String(item.at || "").indexOf(todayKey()) > -1 || true; }).length; } catch (error) { builds = 0; }
      var test = null;
      try { test = JSON.parse(store.get("core.guard.last", "null")); } catch (error) { test = null; }
      lines.push(builds ? "طلبات بناء في التاب: " + builds : "مفيش طلبات بناء النهاردة");
      lines.push(test && test.conclusion ? "آخر فحص على جيت هاب: " + (test.conclusion === "success" ? "نجح" : "فشل") : "لسه مفيش فحص مسجل النهاردة");
    } else if (section === "auto") {
      var tasks = [];
      try { tasks = JSON.parse(store.get("core.tasks", "[]")) || []; } catch (error) { tasks = []; }
      var monitors = [];
      try { monitors = JSON.parse(store.get("core.monitors", "[]")) || []; } catch (error) { monitors = []; }
      lines.push("مهام محفوظة عندك: " + (tasks.length || 0));
      lines.push("مراقبات شغالة: " + (monitors.length || 0));
    } else {
      var docs = [];
      try { docs = JSON.parse(store.get("core.kb.docs", "[]")) || []; } catch (error) { docs = []; }
      lines.push("قطع محتوى اتكتبت النهاردة: " + (docs.filter(function (doc) { return String(doc.created_at || doc.at || "").indexOf(todayKey()) > -1; }).length || 0));
      lines.push("آخر حاجة اتكتبت: " + (docs.length ? (docs[0].title || "بدون عنوان") : "لسه مفيش"));
    }
    return "ملخص " + ({ work: "شغل", code: "برمجة", auto: "أتمتة", content: "محتوى" })[section] + " — " + todayKey() + "\n" + lines.join("\n");
  }

  function renderSummaries() {
    [["work", "summary-work"], ["code", "summary-code"], ["auto", "summary-auto"], ["content", "summary-content"]].forEach(function (pair) {
      var box = document.getElementById(pair[1]);
      if (!box) return;
      box.hidden = false;
      box.innerHTML = "";
      box.appendChild(el("div", "day-summary-title", "ملخص النهاردة"));
      box.appendChild(el("div", "day-summary-body", sectionSummary(pair[0]).split("\n").slice(1).join(" • ")));
    });
  }

  async function toolSectionSummary(args) {
    var section = String(args.section || "auto");
    if (["work", "code", "auto", "content"].indexOf(section) === -1) section = "auto";
    return sectionSummary(section);
  }

  // لوحة محتوى في الواجهة
  function initContentPanel() {
    var kindEl = $("content-kind"), topicEl = $("content-topic"), langEl = $("content-lang");
    var runBtn = $("content-run"), statusEl = $("content-status"), outEl = $("content-out");
    if (!kindEl || !topicEl || !runBtn || !outEl) return;

    function setStatus(text, tone) {
      if (!statusEl) return;
      statusEl.textContent = text || "";
      statusEl.className = "status" + (tone ? " " + tone : "");
    }

    function render(text, kind, topic) {
      outEl.innerHTML = "";
      outEl.hidden = false;
      var body = el("div", "content-text", text);
      outEl.appendChild(body);
      if (window.CoreVoice && window.CoreVoice.actionsFor) {
        outEl.appendChild(window.CoreVoice.actionsFor(text));
      }
      outEl.appendChild(el("p", "hint", "اتحفظ في مكتبتك — تقدر تسأل عنه من 📚 المكتبة أو من الشات."));
    }

    runBtn.addEventListener("click", async function () {
      var kind = kindEl.value || "post";
      var topic = topicEl.value.trim();
      if (topic.length < 4) {
        setStatus("اكتب الموضوع أو النص الأول.", "bad");
        topicEl.focus();
        return;
      }
      runBtn.disabled = true;
      setStatus("بكتب…");
      outEl.hidden = true;
      try {
        var text = await generateContent(kind, topic, langEl ? langEl.value : "ar", "");
        if (!text) throw new Error("مفيش نص رجع — جرب تاني.");
        render(text, kind, topic);
        var saved = await saveToLibrary(topic.slice(0, 50), text);
        var note = window.__contentLocal ? " — اتحسب محليًا من غير موديل (حط مفتاح في ⚙️ وهو يكتب بالـAI)" : "";
        setStatus((saved ? "تم واتحفظ في مكتبتك" : "تم (اتحفظ محليًا)") + note, "ok");
      } catch (error) {
        setStatus(error && error.message ? error.message : "حصلت مشكلة، جرب تاني.", "bad");
      } finally {
        runBtn.disabled = false;
      }
    });
  }

  var TOOL_DEFS = {
    search: { label: "بحث في الويب", icon: "🔎", run: toolSearch, arg: function (args) { return String(args.query || args.q || ""); } },
    weather: { label: "الطقس", icon: "🌤", run: toolWeather, arg: function (args) { return String(args.city || args.place || "القاهرة"); } },
    read_file: { label: "قراءة ملف", icon: "📄", run: toolReadFile, arg: function (args) { return String(args.name || args.file || ""); } },
    save_note: { label: "حفظ ملاحظة", icon: "📝", run: toolSaveNote, arg: function (args) { return String(args.title || args.name || args.text || "").slice(0, 60); } },
    list_notes: { label: "عرض الملاحظات", icon: "🗒", run: toolListNotes, arg: function () { return ""; } },
    create_task: { label: "إنشاء مهمة", icon: "", run: toolCreateTask, arg: function (args) { return String(args.title || args.task || args.text || "").slice(0, 60); } },
    list_tasks: { label: "عرض المهام", icon: "📋", run: toolListTasks, arg: function () { return ""; } },
    remember: { label: "حفظ في الذاكرة", icon: "🧠", run: toolRemember, arg: function (args) { return String(args.text || args.fact || "").slice(0, 60); } },
    list_memory: { label: "قراءة الذاكرة", icon: "🧠", run: toolListMemory, arg: function () { return ""; } },
    forget: { label: "شيل من الذاكرة", icon: "🧹", run: toolForget, arg: function (args) { return String(args.text || args.query || "").slice(0, 40); } },
    add_automation_task: { label: "إضافة مهمة أتمتة", icon: "🔁", run: toolAutomationTask, arg: function (args) { return String(args.text || args.request || args.title || "").slice(0, 50); } },
    add_watch: { label: "إضافة مراقبة", icon: "👁", run: toolAddWatch, arg: function (args) { return String(args.url || args.link || "").slice(0, 50); } },
    kb_add: { label: "حفظ في المكتبة", icon: "📚", run: toolKbAdd, arg: function (args) { return String(args.title || "").slice(0, 50); } },
    kb_ask: { label: "سؤال المكتبة", icon: "❓", run: toolKbAsk, arg: function (args) { return String(args.question || args.q || "").slice(0, 50); } },
    web_search: { label: "بحث في الويب", icon: "🔎", run: toolWebSearchTool, arg: function (args) { return String(args.query || args.q || "").slice(0, 50); } },
    read_status: { label: "قراءة التقارير والمهام", icon: "📊", run: toolStatusRead, arg: function () { return ""; } },
    prepare_build: { label: "تجهيز طلب بناء", icon: "🔨", run: toolPrepareBuild, arg: function (args) { return String(args.prompt || args.request || "").slice(0, 50); } },
    write_content: { label: "كتابة محتوى", icon: "✍️", run: toolWriteContent, arg: function (args) { return String(args.topic || args.subject || "").slice(0, 50); } },
    rewrite_text: { label: "تحسين نص", icon: "🪄", run: toolRewriteText, arg: function (args) { return String(args.text || "").slice(0, 40); } },
    draft_message: { label: "كتابة إيميل/رسالة", icon: "✉️", run: toolDraftMessage, arg: function (args) { return String(args.topic || "").slice(0, 50); } },
    section_summary: { label: "ملخص قسم", icon: "📅", run: toolSectionSummary, arg: function (args) { return String(args.section || "").slice(0, 20); } },
    make_site: { label: "مولّد مواقع", icon: "🌐", run: toolMakeSite, arg: function (args) { return String(args.brief || args.description || "").slice(0, 50); } },
    mini_api: { label: "مولّد API", icon: "🔌", run: toolMiniApi, arg: function (args) { return String(args.action || "list") + " " + String(args.slug || args.title || "").slice(0, 30); } },
    run_code: { label: "تشغيل كود", icon: "▶️", run: toolRunCode, arg: function (args) { return String(args.code || "").slice(0, 40); } },
    review_code: { label: "مراجعة كود", icon: "🔍", run: toolReviewCode, arg: function (args) { return String(args.code || "").slice(0, 40); } },
    make_image: { label: "توليد صورة", icon: "🖼", run: toolMakeImage, arg: function (args) { return String(args.prompt || args.text || "").slice(0, 40); } },
    make_plan: { label: "تخطيط مشروع", icon: "🗂️", run: toolMakePlan, arg: function (args) { return String(args.idea || args.prompt || "").slice(0, 50); } },
    make_ui: { label: "تصميم واجهة", icon: "🎨", run: toolMakeUi, arg: function (args) { return String(args.brief || args.description || "").slice(0, 50); } },
    project_memory: { label: "ذاكرة المشاريع", icon: "🗃️", run: toolProjectMemory, arg: function (args) { return String(args.query || args.q || "").slice(0, 40); } },
    read_file_data: { label: "قراءة ملف مرفوع", icon: "📄", run: toolReadFileData, arg: function (args) { return String(args.name || args.file || "").slice(0, 40); } },
    server_job: { label: "مهمة على السيرفر", icon: "⏱", run: toolServerJob, arg: function (args) { return String(args.url || "").slice(0, 50); } },
    small_db: { label: "قاعدة بياناتي", icon: "🗄️", run: toolSmallDb, arg: function (args) { return String(args.action || "list_tables"); } },
    forms: { label: "فورمات", icon: "📝", run: toolForms, arg: function (args) { return String(args.action || "list_forms"); } },
    schedule_tool: { label: "جدولة أداة", icon: "🗓", run: toolSchedule, arg: function (args) { return String(args.url || "").slice(0, 50); } }
  };

  // الموديل بيكتب الأداة كسطر JSON، وهنا بنقراه بحنية: كود بلوك، أو سطر لوحده، أو نص حواليه
  function parseToolCall(text) {
    var raw = String(text || "").trim();
    if (!raw) return null;
    var fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fenced) raw = fenced[1].trim();
    var candidate = raw;
    var pre = "";
    if (candidate.charAt(0) !== "{") {
      var lines = candidate.split("\n").map(function (line) { return line.trim(); });
      var only = null;
      var at = -1;
      lines.forEach(function (line, index) {
        if (!only && line.charAt(0) === "{" && line.charAt(line.length - 1) === "}") { only = line; at = index; }
      });
      if (!only) return null;
      pre = lines.slice(0, at).filter(function (line) { return line && line.charAt(0) !== "{"; }).join(" ").trim();
      candidate = only;
    }
    var parsed;
    try { parsed = JSON.parse(candidate); } catch (e) { return null; }
    if (!parsed || typeof parsed !== "object") return null;
    var name = parsed.tool || parsed.action || parsed.name || (parsed.call && parsed.call.name);
    if (!name || !TOOL_DEFS[String(name)]) return null;
    var args = parsed.args || parsed.arguments || parsed.params || (parsed.call && parsed.call.args) || {};
    return { tool: String(name), args: args && typeof args === "object" ? args : {}, pre: pre };
  }

  // شبكة أمان: لو الموديل مدّاش أداة والطلب واضح إنه أمر، بننفذ الأمر بنفسنا مرة واحدة
  function guessTool(text) {
    var clean = String(text || "").trim();
    var match;
    if ((match = clean.match(/^(?:ابحث(?:لي|لى)?|دور(?:لي|لى)?|فتّش|فتش)\s*(?:عن|على|في)?\s+(.{2,120})$/))) {
      return { tool: "search", args: { query: match[1].replace(/[.؟!،]+$/, "").trim() } };
    }
    if ((match = clean.match(/^(?:احفظ|سجّل|سجل)\s+(?:ملاحظة|نوتة|مذكرة)\s*(?:إن|ان|عن|:)?\s*(.{2,200})$/))) {
      return { tool: "save_note", args: { title: titleFor(match[1]), text: match[1] } };
    }
    if ((match = clean.match(/^(?:اعمل|ضيف|أضف|انشئ|أنشئ)\s+(?:مهمة|تاسك)\s*(?:إن|ان|عن|:)?\s*(.{2,200})$/))) {
      return { tool: "create_task", args: { title: match[1] } };
    }
    if ((match = clean.match(/^(?:الطقس|الجو)\s*(?:في|ف|ب)?\s*(.{0,40})$/))) {
      return { tool: "weather", args: { city: (match[1] || "القاهرة").trim() || "القاهرة" } };
    }
    return null;
  }

  function logTool(entry) {
    var log = loadList(TOOL_STORE.log);
    log.unshift(entry);
    saveList(TOOL_STORE.log, log.slice(0, 40));
    document.dispatchEvent(new CustomEvent("core:tools-changed"));
  }

  async function runToolCall(call) {
    var def = TOOL_DEFS[call.tool];
    var started = Date.now();
    var outcome;
    try {
      outcome = await def.run(call.args || {});
    } catch (error) {
      outcome = { ok: false, text: "الأداة وقعت: " + (error && error.message ? error.message : "خطأ غير معروف") };
    }
    // الأدوات القديمة بترجّع كائن، والجديدة بترجّع نص — بنوحّد الشكل هنا
    if (typeof outcome === "string") outcome = { ok: true, text: outcome };
    if (!outcome || typeof outcome !== "object") outcome = { ok: true, text: String(outcome || "") };
    var entry = {
      tool: call.tool,
      label: def.label,
      icon: def.icon,
      arg: def.arg ? def.arg(call.args || {}) : "",
      ok: outcome.ok !== false,
      note: outcome.note || (outcome.items ? outcome.items + " نتيجة" : ""),
      ms: Date.now() - started,
      at: toolStamp()
    };
    logTool(entry);
    return { entry: entry, text: (outcome.ok === false ? "الأداة فشلت: " : "") + String(outcome.text || "") };
  }

  /* ---------- ٦ج) الذاكرة ----------
     الذاكرة دي حاجات المستخدم نفسه: مشاريعه، قراراته، تفضيلاته.
     بتتحفظ في المتصفح، وبتتحقن في أول كل رسالة للموديل، وليها أدوات
     (remember / list_memory / forget) عشان الموديل يكتب فيها بنفسه.
  ------------------------------------- */

  var MEMORY_STORE = "core.memory";
  var MEMORY_MAX = 120;
  var MEMORY_PROMPT_CHARS = 4000;

  var MEMORY_KINDS = {
    project: "مشروع",
    decision: "قرار",
    preference: "تفضيل",
    person: "شخص",
    fact: "معلومة"
  };

  function memoryKindLabel(kind) {
    return MEMORY_KINDS[kind] || MEMORY_KINDS.fact;
  }

  function loadMemory() {
    try {
      var parsed = JSON.parse(store.get(MEMORY_STORE, '{"facts":[]}'));
      if (!parsed || !Array.isArray(parsed.facts)) return { facts: [], updated_at: "" };
      return parsed;
    } catch (e) {
      return { facts: [], updated_at: "" };
    }
  }

  function saveMemory(memory) {
    memory.updated_at = new Date().toISOString();
    memory.facts = (memory.facts || []).slice(0, MEMORY_MAX);
    store.set(MEMORY_STORE, JSON.stringify(memory));
    document.dispatchEvent(new CustomEvent("core:memory-changed"));
    if (window.CoreSync) window.CoreSync.queue("memory");
    return memory;
  }

  function memoryStamp() {
    try { return new Date().toLocaleString("ar-EG-u-nu-latn", { dateStyle: "short", timeStyle: "short" }); }
    catch (e) { return new Date().toISOString(); }
  }

  function addMemory(text, kind, source) {
    var clean = String(text || "").replace(/\s+/g, " ").trim();
    if (clean.length < 3) return null;
    var memory = loadMemory();
    var duplicate = null;
    memory.facts.forEach(function (item) {
      if (!duplicate && item.text.replace(/\s+/g, " ").trim() === clean) duplicate = item;
    });
    if (duplicate) {
      duplicate.at = memoryStamp();
      duplicate.kind = MEMORY_KINDS[kind] ? kind : duplicate.kind;
      saveMemory(memory);
      return duplicate;
    }
    var fact = {
      id: newId("m"),
      text: clean.slice(0, 600),
      kind: MEMORY_KINDS[kind] ? kind : "fact",
      source: source || "يدوي",
      at: memoryStamp()
    };
    memory.facts.unshift(fact);
    saveMemory(memory);
    return fact;
  }

  function removeMemory(id) {
    var memory = loadMemory();
    memory.facts = memory.facts.filter(function (item) { return item.id !== id; });
    saveMemory(memory);
  }

  // النص اللي بيتحط في أول كل رسالة للموديل
  function memoryPrompt() {
    var facts = loadMemory().facts;
    if (!facts.length) return "";
    var lines = facts.slice(0, 40).map(function (item) {
      return "- [" + memoryKindLabel(item.kind) + "] " + item.text;
    });
    var text = "ذاكرة المستخدم (حاجات هو قالها قبل كده — استخدمها في جوابك من غير ما تسأله تاني، "
      + "ولو حاجة منها بقت غلط صحّحها بقوله):\n" + lines.join("\n");
    return text.length > MEMORY_PROMPT_CHARS ? text.slice(0, MEMORY_PROMPT_CHARS) + "\n…" : text;
  }

  function systemFor() {
    var memory = memoryPrompt();
    return memory ? SYSTEM + "\n\n" + memory : SYSTEM;
  }

  // ---------- أدوات الذاكرة
  function toolRemember(args) {
    var text = String(args.text || args.fact || args.value || "").trim();
    var kind = String(args.kind || args.type || "fact").trim();
    if (!text) return { ok: false, text: "مفيش حاجة تتحفظ في الذاكرة." };
    var fact = addMemory(text, kind, "المساعد");
    if (!fact) return { ok: false, text: "النص قصير أوي عشان يتحفظ." };
    return {
      ok: true,
      note: memoryKindLabel(fact.kind),
      text: "اتحفظت في الذاكرة (" + memoryKindLabel(fact.kind) + "): " + fact.text
    };
  }

  function toolListMemory() {
    var facts = loadMemory().facts;
    if (!facts.length) return { ok: true, text: "الذاكرة فاضية لسه." };
    return {
      ok: true,
      items: facts.length,
      note: facts.length + " حاجة",
      text: "الذاكرة فيها " + facts.length + " حاجة:\n" + facts.slice(0, 40).map(function (item, index) {
        return (index + 1) + ") [" + memoryKindLabel(item.kind) + "] " + item.text + " (" + item.at + ")";
      }).join("\n")
    };
  }

  function toolForget(args) {
    var wanted = String(args.text || args.query || args.id || "").trim().toLowerCase();
    if (!wanted) return { ok: false, text: "قولي إيه اللي أشيله من الذاكرة." };
    var memory = loadMemory();
    var before = memory.facts.length;
    var removed = memory.facts.filter(function (item) {
      return item.id.toLowerCase() === wanted || item.text.toLowerCase().indexOf(wanted) !== -1;
    });
    memory.facts = memory.facts.filter(function (item) {
      return item.id.toLowerCase() !== wanted && item.text.toLowerCase().indexOf(wanted) === -1;
    });
    if (memory.facts.length === before) return { ok: false, text: "مالقيتش حاجة في الذاكرة بالشكل ده." };
    saveMemory(memory);
    return { ok: true, note: "اتشالت", text: "شلت " + removed.length + " حاجة من الذاكرة." };
  }

  /* ---------- ٧) اللوحات ---------- */

  function initVersionBadge() {
    var badge = $("version-badge");
    if (badge) badge.textContent = APP_VERSION_LABEL + " · v" + APP_VERSION;
    // لينك المستودع من نفس مكان الإعدادات
    var link = $("repo-link");
    if (link) link.href = CORE_REPO.repoUrl;
  }

  // لوحة ١: المزوّد
  function initProviderPanel() {
    var select = $("provider"), hint = $("provider-hint"), note = $("free-note");
    var keysLink = $("keys-link");
    if (!select) return;

    Object.keys(PROVIDERS).forEach(function (key) {
      var option = document.createElement("option");
      option.value = key;
      option.textContent = PROVIDERS[key].label;
      select.appendChild(option);
    });
    select.value = currentProvider();

    function refresh() {
      var key = select.value;
      var provider = PROVIDERS[key];
      if (hint) hint.textContent = provider.free
        ? "ده مزوّد مجاني: بيشتغل بمفتاح مجاني من عندهم، من غير أي دفع."
        : "ده المزوّد المدفوع: بتشحن رصيد في OpenRouter وبتستخدم موديلات أقوى.";
      if (note) note.hidden = !provider.free;
      if (keysLink) {
        keysLink.href = provider.keysUrl;
        keysLink.textContent = "صفحة مفاتيح " + provider.label.replace(/^(مجاني|مدفوع) · /, "");
      }
      document.dispatchEvent(new CustomEvent("core:provider-changed", { detail: { key: key } }));
    }

    select.addEventListener("change", function () {
      store.set(STORE.provider, select.value);
      refresh();
    });
    refresh();
  }

  // لوحة ٢: المفتاح (بيتغير حسب المزوّد)
  function initKeyPanel() {
    var input = $("key"), save = $("save-key"), status = $("key-status");
    if (!input || !save || !status) return;

    function provider() { return PROVIDERS[currentProvider()]; }

    function refresh() {
      // مفيش اختيار مزوّد في الواجهة: المفتاح اللي بيرد هو اللي بيحدد المزوّد
      var talk = (window.CoreKeys && window.CoreKeys.chatKey) ? window.CoreKeys.chatKey() : null;
      var p = talk ? PROVIDERS[talk.provider] : null;
      var keeps = p ? persists(p) : true;

      input.placeholder = "المفتاح هنا";
      input.value = "";

      var storageHint = $("key-storage-hint");
      var paidNote = $("paid-key-note");
      if (storageHint) {
        storageHint.textContent = "المفتاح بيتحفظ في المتصفح ده، على الجهاز ده بس، ومابيتبعتش لأي مكان غير المزوّد اللي المفتاح بتاعه. بس خد بالك: أي صفحة بتتقدم من نفس العنوان ده (" + CORE_REPO.pagesHost + ") تقدر تقرا المفتاح المحفوظ، فمتسيبش حد يستخدم المتصفح بتاعك.";
      }
      if (paidNote) paidNote.hidden = keeps;

      if (talk && p) {
        var tail = String(talk.key || "").slice(-4);
        status.textContent = "بيرد عليك دلوقتي: " + String(p.label).replace(/^(مجاني|مدفوع) · /, "") + " (" + tail + "…) — من اللستة تحت.";
        status.className = "status ok";
      } else {
        status.textContent = "مفيش مفتاح على الجهاز — الصق مفتاح فوق ودوس «حفظ». ولو مسجّل دخول، المحادثة بتشتغل بمفتاح السيرفر من غير مفتاح هنا.";
        status.className = "status";
      }
    }

    var clear = $("clear-key");
    if (clear) {
      clear.addEventListener("click", function () {
        var talk = (window.CoreKeys && window.CoreKeys.chatKey) ? window.CoreKeys.chatKey() : null;
        var key = talk ? talk.provider : currentProvider();
        var p = PROVIDERS[key] || provider();
        store.remove(p.keyStore);
        delete sessionKeys[key];
        input.value = "";
        status.textContent = "اتمسح. " + p.keyName + " مبقاش محفوظ.";
        status.className = "status ok";
      });
    }

    input.addEventListener("keydown", function (event) {
      if (event.key === "Enter" && !event.isComposing) {
        event.preventDefault();
        save.click();
      }
    });

    // حفظ المفتاح بقى مسؤولية لستة المفاتيح (assets/keys.js): هي اللي
    // بتتعرف على المزوّد من شكل المفتاح، وهي اللي بتختبره قبل ما يبقى هو اللي بيرد.

    document.addEventListener("core:provider-changed", function () {
      refresh();
      var key = currentProvider();
      if (savedKey(key, PROVIDERS[key])) refreshModels(key);
    });
    refresh();

    // أول ما المفتاح يتحفظ، نسأل المزوّد عن الموديلات اللي المفتاح ده يقدر يستخدمها
    document.addEventListener("core:key-saved", function () { refreshModels(currentProvider()); });
    if (savedKey(currentProvider(), provider())) refreshModels(currentProvider());
  }

  // لوحة ٤: الموديل (قائمته بتتغير حسب المزوّد)
  function initModelPanel() {
    var select = $("model"), hint = $("model-hint");
    if (!select) return;

    function refresh() {
      var key = currentProvider();
      var p = PROVIDERS[key];
      var models = modelsFor(key);
      var previous = select.value;

      select.innerHTML = "";
      models.forEach(function (model) {
        var option = document.createElement("option");
        option.value = model.id;
        option.textContent = (model.free && key.indexOf("openrouter") === 0 ? "مجاني · " : "") + model.label;
        select.appendChild(option);
      });
      if (models.some(function (m) { return m.id === previous; })) select.value = previous;
      // الافتراضي دايماً أول موديل شغال، عشان نفّذ مايعتمدش على اختياره
      if (!select.value && models.length) select.value = models[0].id;

      if (hint) hint.textContent = "هيرد عليك: " + p.label + " — " + select.value;

      var note = $("model-note");
      if (note) {
        var text = modelNotes[key] || "";
        note.textContent = text;
        note.hidden = !text;
      }
    }

    select.addEventListener("change", function () {
      var p = PROVIDERS[currentProvider()];
      if (hint) hint.textContent = "هيرد عليك: " + p.label + " — " + select.value;
    });
    document.addEventListener("core:provider-changed", refresh);
    document.addEventListener("core:models-changed", refresh);
    refresh();
  }

  // قواعد المرفقات: مين بيقرا إيه، من غير تخمين
  var ATTACH_RULES = {
    groq: { image: false, pdf: false },
    openrouter_free: { image: true, pdf: false },
    openrouter: { image: true, pdf: false },
    google: { image: true, pdf: true }
  };

  function readAttachedFile(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onerror = function () { reject(new Error("مش قادر أقرا الملف ده.")); };
      if (/^image\//.test(file.type)) {
        reader.onload = function () {
          var dataUrl = String(reader.result);
          resolve({
            kind: "image",
            name: file.name || "صورة",
            mime: file.type || "image/jpeg",
            dataUrl: dataUrl,
            base64: dataUrl.split(",")[1] || ""
          });
        };
        reader.readAsDataURL(file);
        return;
      }
      if (file.type === "application/pdf" || /\.pdf$/i.test(file.name || "")) {
        reader.onload = function () {
          var dataUrl = String(reader.result);
          resolve({
            kind: "pdf",
            name: file.name || "ملف.pdf",
            mime: "application/pdf",
            base64: dataUrl.split(",")[1] || ""
          });
        };
        reader.readAsDataURL(file);
        return;
      }
      reader.onload = function () {
        resolve({
          kind: "text",
          name: file.name || "ملف",
          mime: file.type || "text/plain",
          text: String(reader.result).slice(0, 60000)
        });
      };
      reader.readAsText(file);
    });
  }

  function initShell() {
    var tabs = document.querySelectorAll(".tab");
    var sections = document.querySelectorAll(".section");
    var topbar = document.querySelector(".topbar");
    var names = ["panel", "agent", "agentcontrol", "providers", "home", "ai", "tools", "memory", "automation", "build", "zip", "kb", "github", "soon", "content", "messages", "site", "api", "runner", "review", "templates", "planner", "designer", "unified", "files", "serverjobs", "mydb", "forms", "schedules", "converter", "diff", "linksum", "imagegen", "board", "ocr", "translate", "editor", "sheets", "slides", "filemanager", "workspace", "timetrack", "voiceassistant", "backuprestore", "path", "pricing", "invoices", "catalog", "stock", "customers", "debts", "installments", "budget", "vcard", "wordmark", "shareimage", "discount", "suppliers", "digest", "wages", "delivery", "reminders", "expenses", "shopping",
      "group-work", "group-code", "group-auto", "group-content"];
    // كل قسم تابع لأنهي صفحة — الترتيب ده هو اللي بيحدد التاب النشط
    var GROUP_OF_SECTION = {
      // 💼 شغل
      stock: "group-work", invoices: "group-work", customers: "group-work", debts: "group-work",
      expenses: "group-work", suppliers: "group-work", wages: "group-work", delivery: "group-work",
      shopping: "group-work", reminders: "group-work", discount: "group-work", pricing: "group-work",
      budget: "group-work", installments: "group-work", catalog: "group-work", digest: "group-work",
      // 🧱 برمجة
      build: "group-code", zip: "group-code", github: "group-code", path: "group-code", site: "group-code",
      api: "group-code", runner: "group-code", review: "group-code", planner: "group-code", designer: "group-code",
      unified: "group-code", workspace: "group-code", board: "group-code", tools: "group-code", mydb: "group-code",
      forms: "group-code", schedules: "group-code", converter: "group-code", diff: "group-code",
      templates: "group-code", files: "group-code",
      // ✍️ محتوى
      kb: "group-content", content: "group-content", editor: "group-content", sheets: "group-content",
      slides: "group-content", filemanager: "group-content", imagegen: "group-content", linksum: "group-content",
      translate: "group-content", ocr: "group-content", wordmark: "group-content", vcard: "group-content",
      shareimage: "group-content", timetrack: "group-content",
      // ⚙️ أتمتة
      automation: "group-auto", memory: "group-auto", messages: "group-auto", serverjobs: "group-auto",
      backuprestore: "group-auto", voiceassistant: "group-auto"
    };
    var drawer = document.getElementById("nav-drawer");
    var menuBtn = document.getElementById("menu-toggle");
    var closeBtn = document.getElementById("drawer-close");

    function setBarHeight() {
      if (topbar) document.documentElement.style.setProperty("--bar-h", topbar.offsetHeight + "px");
    }

    function openDrawer() {
      if (!drawer) return;
      drawer.hidden = false;
      if (menuBtn) menuBtn.setAttribute("aria-expanded", "true");
    }

    function closeDrawer() {
      if (!drawer) return;
      drawer.hidden = true;
      if (menuBtn) menuBtn.setAttribute("aria-expanded", "false");
    }

    var currentSection = "";
    var skipHistory = false;

    function show(name, options) {
      if (names.indexOf(name) === -1) name = "ai";
      Array.prototype.forEach.call(sections, function (section) {
        section.hidden = section.getAttribute("data-section") !== name;
      });
      var current = GROUP_OF_SECTION[name] || name;
      Array.prototype.forEach.call(tabs, function (tab) {
        tab.classList.toggle("active", tab.getAttribute("data-open") === current);
      });
      var changed = currentSection !== name;
      currentSection = name;
      store.set("core.tab", name);
      closeDrawer();
      setBarHeight();
      document.dispatchEvent(new CustomEvent("core:section", { detail: { name: name } }));
      if (name.indexOf("group-") === 0) { try { renderSummaries(); } catch (error) {} }
      // كل شاشة ليها خطوة في الهيستوري، فزرار الرجوع بيرجع شاشة شاشة
      if (changed && !skipHistory && !(options && options.silent)) {
        try { history.pushState({ coreSection: name }, "", "#" + name); } catch (error) {}
      }
    }

    // رجوع المتصفح/الموبايل: شاشة شاشة، ومن الشات بيخرج من التطبيق
    window.addEventListener("popstate", function (event) {
      var state = event.state && event.state.coreSection;
      skipHistory = true;
      show(state || "ai", { silent: true });
      skipHistory = false;
    });

    document.addEventListener("click", function (event) {
      var back = event.target && event.target.closest ? event.target.closest("[data-back]") : null;
      if (!back) return;
      event.preventDefault();
      if (history.length > 1) history.back();
      else { skipHistory = true; show("ai", { silent: true }); skipHistory = false; }
    });

    Array.prototype.forEach.call(tabs, function (tab) {
      tab.addEventListener("click", function () {
        var target = tab.getAttribute("data-open");
        if (!target) return; // زرار المساعد بيفتح اللوحة بنفسه
        show(target);
      });
    });

    // أي زرار في الصفحة بيقول data-open="اسم القسم" بيفتحه — بنود الأقسام كلها بتشتغل كده
    document.addEventListener("click", function (event) {
      var trigger = event.target && event.target.closest ? event.target.closest("[data-open]") : null;
      if (!trigger || !trigger.getAttribute) return;
      var target = trigger.getAttribute("data-open");
      if (!target || names.indexOf(target) === -1) return;
      event.preventDefault();
      show(target);
    });

    var homeBtn = document.getElementById("home-btn");
    if (homeBtn) homeBtn.addEventListener("click", function () { show("home"); });
    var aboutBtn = document.getElementById("about-btn");
    if (aboutBtn) {
      aboutBtn.addEventListener("click", function () {
        var sheet = document.getElementById("settings-sheet");
        if (sheet) sheet.hidden = true;
        show("soon");
      });
    }

    if (menuBtn) {
      menuBtn.addEventListener("click", function () {
        if (drawer && drawer.hidden) openDrawer();
        else closeDrawer();
      });
    }
    if (closeBtn) closeBtn.addEventListener("click", closeDrawer);
    if (drawer) drawer.addEventListener("click", function (event) { if (event.target === drawer) closeDrawer(); });
    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape" && drawer && !drawer.hidden) closeDrawer();
    });

    window.addEventListener("resize", setBarHeight);
    setBarHeight();
    skipHistory = true;
    show("panel"); // اللوحة هي الشاشة الأولى: كل الأدوات ومفاتيحها
    skipHistory = false;
    try { history.replaceState({ coreSection: "panel" }, "", location.pathname + location.search); } catch (error) {}
  }

  function initSheets() {
    function wire(openBtn, sheet, closeBtn) {
      if (!sheet) return;
      function close() { sheet.hidden = true; }
      if (openBtn) openBtn.addEventListener("click", function () { sheet.hidden = false; });
      if (closeBtn) closeBtn.addEventListener("click", close);
      sheet.addEventListener("click", function (event) { if (event.target === sheet) close(); });
      document.addEventListener("keydown", function (event) {
        if (event.key === "Escape" && !sheet.hidden) close();
      });
      document.addEventListener("core:close-sheets", close);
    }
    wire($("open-settings"), $("settings-sheet"), $("settings-close"));
    wire($("open-threads"), $("threads-sheet"), $("threads-close"));
    wire($("attach-btn"), $("attach-menu"), $("attach-cancel"));
  }

  // لوحة المحادثة: الرسايل، المرفقات، النسخ، والكمّل
  function initAskPanel() {
    var promptEl = $("prompt"), runBtn = $("run"), runStatus = $("run-status");
    var threadEl = $("answer"), errorEl = $("error"), metaEl = $("answer-meta");
    var modelEl = $("model"), gatewayEl = $("gateway");
    var newBtn = $("new-thread"), titleEl = $("chat-title");
    var chipRow = $("attach-chip"), chipName = $("attach-name"), chipClear = $("attach-clear");
    var micBtn = $("mic-btn");
    var listening = false;
    if (micBtn && window.CoreVoice && window.CoreVoice.canDictate) {
      micBtn.style.display = "";
      micBtn.addEventListener("click", function () {
        if (listening) return;
        listening = true;
        micBtn.classList.add("recording");
        if (runStatus) { runStatus.textContent = "بسمعك… اتكلم"; runStatus.className = "status"; }
        var started = window.CoreVoice.dictate({
          onText: function (text) {
            if (!text) return;
            promptEl.value = (promptEl.value ? promptEl.value.replace(/\s+$/, "") + " " : "") + text;
            promptEl.focus();
          },
          onError: function (code) {
            if (runStatus) {
              runStatus.textContent = code === "not-allowed" ? "الميكروفون مقفول — اسمح له من إعدادات المتصفح." : "الصوت مش راضي يشتغل دلوقتي.";
              runStatus.className = "status bad";
            }
          },
          onEnd: function () {
            listening = false;
            micBtn.classList.remove("recording");
            if (runStatus && runStatus.textContent === "بسمعك… اتكلم") { runStatus.textContent = ""; }
          }
        });
        if (!started) {
          listening = false;
          micBtn.classList.remove("recording");
          micBtn.style.display = "none";
        }
      });
    }
    var cameraInput = $("file-camera"), galleryInput = $("file-gallery"), docInput = $("file-doc");
    if (!promptEl || !runBtn || !threadEl) return;

    var thread = null;
    var attachment = null;
    var liveSteps = [];

    function showError(message) {
      errorEl.textContent = message;
      errorEl.hidden = false;
    }

    function clearError() {
      errorEl.hidden = true;
      errorEl.textContent = "";
    }

    function setLoading(loading) {
      runBtn.disabled = loading;
      runBtn.innerHTML = loading ? '<span class="spinner"></span>' : "➤";
      runStatus.textContent = loading ? "بستنى الرد…" : "";
    }

    function setChip() {
      if (!chipRow) return;
      if (!attachment) {
        chipRow.hidden = true;
        chipName.textContent = "";
        return;
      }
      chipRow.hidden = false;
      chipName.textContent = attachment.name;
    }

    function setTitle() {
      if (!titleEl) return;
      titleEl.textContent = thread && thread.messages.length ? (thread.title || "محادثة") : "محادثة جديدة";
    }

    function lastAssistantIndex() {
      if (!thread) return -1;
      for (var i = thread.messages.length - 1; i >= 0; i--) {
        if (thread.messages[i].role === "assistant") return i;
      }
      return -1;
    }

    function copyButton(text) {
      var button = el("button", "mini", "انسخ");
      button.type = "button";
      button.addEventListener("click", async function () {
        try {
          await navigator.clipboard.writeText(text || "");
          button.textContent = "اتنسخ";
        } catch (e) {
          button.textContent = "مش قادر أنسخ";
        }
        setTimeout(function () { button.textContent = "انسخ"; }, 2000);
      });
      return button;
    }

    // شرائح الأدوات اللي اشتغلت: بتفضل ظاهرة تحت الرد
    function chipsFor(steps) {
      var box = el("div", "steps");
      steps.forEach(function (step) {
        var chip = el("div", "step" + (step.ok ? "" : " bad"));
        chip.appendChild(el("span", "step-icon", step.icon || "🛠"));
        chip.appendChild(el("span", "step-label", step.label));
        if (step.arg) chip.appendChild(el("span", "step-arg", "«" + step.arg + "»"));
        chip.appendChild(el("span", "step-note", step.ok ? (step.note || "تم") : "فشلت"));
        box.appendChild(chip);
      });
      return box;
    }

    function liveBox() {
      var box = chipsFor(liveSteps.slice());
      var working = el("div", "step running");
      working.appendChild(el("span", "step-icon", "⏳"));
      working.appendChild(el("span", "step-label", "بشتغل…"));
      box.appendChild(working);
      var row = el("div", "msg bot");
      row.appendChild(box);
      return row;
    }

    function renderThread() {
      threadEl.innerHTML = "";
      setTitle();
      if (!thread || !thread.messages.length) {
        threadEl.appendChild(el("div", "thread-empty", "ابدأ بأي حاجة: سؤال، كود، صورة، أو ملف. كل اللي هتكتبه هنا بيفضل في نفس المحادثة."));
        metaEl.textContent = "";
        return;
      }
      thread.messages.forEach(function (message, index) {
        var row = el("div", "msg " + (message.role === "user" ? "me" : "bot"));
        if (message.steps && message.steps.length) row.appendChild(chipsFor(message.steps));
        if (message.attachment) row.appendChild(el("div", "att", "📎 " + message.attachment));
        if (message.image) {
          var img = document.createElement("img");
          img.src = message.image;
          img.className = "bubble-img";
          img.alt = "صورة مولّدة";
          row.appendChild(img);
        }
        if (message.content) row.appendChild(el("div", "bubble", message.content));
        if (message.note) row.appendChild(el("div", "msg-note", message.note));
        if (window.CoreVoice && window.CoreVoice.actionsFor) {
          row.appendChild(window.CoreVoice.actionsFor(message.content));
        } else {
          var plain = el("div", "msg-tools");
          plain.appendChild(copyButton(message.content));
          row.appendChild(plain);
        }
        if (message.role === "assistant" && message.truncated) {
          var tools = el("div", "msg-tools msg-tools-more");
          var more = el("button", "mini primary", "كمّل");
          more.type = "button";
          more.addEventListener("click", function () { continueAnswer(index); });
          tools.appendChild(more);
          tools.appendChild(el("span", "cut-note", "الرد اتقطع في النص"));
          row.appendChild(tools);
        }
        threadEl.appendChild(row);
      });
      if (liveSteps.length) threadEl.appendChild(liveBox());
      var last = thread.messages[thread.messages.length - 1];
      metaEl.textContent = (last.at || "") + (thread.model ? " · " + thread.model : "");
      threadEl.scrollTop = threadEl.scrollHeight;
    }

    function persistThread() {
      if (!thread) return;
      var last = thread.messages[thread.messages.length - 1];
      if (last && last.at) thread.at = last.at;
      var list = loadThreads().filter(function (item) { return item.id !== thread.id; });
      list.unshift(thread);
      saveThreads(list);
      setCurrentThreadId(thread.id);
      document.dispatchEvent(new CustomEvent("core:threads-changed"));
      if (window.CoreSync) window.CoreSync.queue("thread", thread);
    }

    function openThread(id) {
      var list = loadThreads();
      thread = null;
      for (var i = 0; i < list.length; i++) {
        if (list[i].id === id) thread = list[i];
      }
      setCurrentThreadId(thread ? thread.id : "");
      clearError();
      setChip();
      renderThread();
      document.dispatchEvent(new CustomEvent("core:close-sheets"));
    }

    // مين يقدر يقرا المرفق ده، وبأي موديل
    function planAttachment(providerKey, att) {
      var provider = PROVIDERS[providerKey];
      var shortName = provider.label.replace(/^(مجاني|مدفوع) · /, "");
      var rules = ATTACH_RULES[providerKey] || { image: false, pdf: false };
      var current = modelEl && modelEl.value ? modelEl.value : (provider.models[0] && provider.models[0].id);

      if (att.kind === "text") return { modelId: current, note: "" };

      if (att.kind === "image") {
        if (rules.image) {
          if (providerKey === "google") {
            return { modelId: current, note: "الصورة راحت لـ " + shortName + " · " + current };
          }
          var vision = modelsFor(providerKey).filter(function (model) { return model.vision; });
          if (vision.length) {
            return { modelId: vision[0].id, note: "الصورة راحت لـ " + shortName + " · " + vision[0].id };
          }
          return {
            error: "المزوّد ده مش لاقي عنده موديل بيقرا صور دلوقتي. حوّل لـ Google من الإعدادات، أو جرّب OpenRouter."
          };
        }
        return {
          error: "Groq مابقاش بيقرا صور — موديلات الرؤية عنده اتوقفت. حوّل لـ Google أو OpenRouter من الإعدادات (⚙️) وابعت الصورة تاني."
        };
      }

      if (att.kind === "pdf") {
        if (rules.pdf) {
          return { modelId: current, note: "الملف راح لـ " + shortName + " · " + current };
        }
        return {
          error: "الـ PDF محتاج Google — هو اللي بيقراه من غير تحويل. حوّل من الإعدادات (⚙️) لـ Google، وبعدها ابعت الملف تاني."
        };
      }
      return { modelId: current, note: "" };
    }

    function messageFor(providerKey, text, att) {
      var message = { role: "user", content: text };
      if (!att) return message;
      if (att.kind === "text") {
        message.content = text + "\n\n— ملف: " + att.name + " —\n" + att.text;
        return message;
      }
      if (providerKey === "google") {
        message.parts = [{ type: "text", text: text }];
        message.parts.push({ type: "file", mime: att.mime, data: att.base64 });
        return message;
      }
      message.wire = [
        { type: "text", text: text },
        { type: "image_url", image_url: { url: att.dataUrl } }
      ];
      return message;
    }

    /* جلسة اللوحة — نفس التوكن اللي الـworker بيقبله (core.auth.session) */
    function serverToken() {
      try {
        var s = JSON.parse(window.localStorage.getItem("core.auth.session") || "null");
        if (s && s.token) return String(s.token);
      } catch (error) { /* مفيش جلسة */ }
      return "";
    }

    /* نداء مفتاح السيرفر — نفس مسار صفحة الإيجنت (/api/model/generate) */
    async function askServerChat(payload) {
      var tok = serverToken();
      if (!tok) throw new Error("محتاج تسجيل دخول عشان المحادثة تستخدم مفتاح السيرفر.");
      var turns = (payload || []).map(function (m) {
        return (m.role === "assistant" ? "الإيجنت: " : "المستخدم: ") + String(m.content || "");
      }).join("\n");
      var response = await fetch(WORKER_HOST + "/api/model/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + tok },
        body: JSON.stringify({ model: "gemini-flash-lite-latest", prompt: turns, system: "", maxTokens: 2048 })
      });
      var txt = await response.text();
      var data = null;
      try { data = txt ? JSON.parse(txt) : null; } catch (error) { data = null; }
      if (!response.ok) throw new Error((data && (data.message || data.error)) || ("السيرفر رد " + response.status));
      var out = String((data && data.text) || "").trim();
      if (!out) throw new Error("السيرفر رجّع رد فاضي.");
      return { text: out, steps: null, truncated: false };
    }

    async function send() {
      clearError();
      var prompt = promptEl.value.trim();
      if (!prompt && !attachment) {
        showError("اكتب أمرك الأول في الخانة اللي تحت.");
        promptEl.focus();
        return;
      }

      // المحادثة بتاخد مفتاحها من اللستة: المفتاح اللي دوره «للكلام» — مش من إعداد مزوّد قديم
      var talkKey = (window.CoreKeys && window.CoreKeys.chatKey) ? window.CoreKeys.chatKey() : null;
      var providerKey = talkKey ? talkKey.provider : currentProvider();
      var provider = PROVIDERS[providerKey];
      var gateway = gatewayEl ? gatewayEl.value.trim() : "";
      var key = talkKey ? talkKey.key : savedKey(providerKey, provider);

      /* مفيش مفتاح على الجهاز؟ بنمشي بمسار السيرفر زي /agent/ بالظبط:
         جلسة اللوحة بتبعت للـworker، والمفتاح جوه السيرفر مش في المتصفح.
         كده المحادثة بتشتغل على أي جهاز جديد من غير ما حد يلزق مفتاح. */
      var serverPath = false;
      if (!gateway && !key) {
        if (serverToken()) {
          serverPath = true;
          if (attachment) {
            showError("المرفقات (صورة أو PDF) محتاجة مفتاح موديل على الجهاز. شيل المرفق وابعت نص، أو ضيف مفتاح من الإعدادات (⚙️) ← المفاتيح.");
            return;
          }
        } else {
          showError("مفيش مفتاح دوره «للكلام» ومفيش تسجيل دخول. سجّل دخول من الإعدادات (⚙️)، أو ضيف مفتاح واختار له «للكلام»، وبعدها ابعت.");
          return;
        }
      }

      var att = attachment;
      var providerModels = (provider.models || []).map(function (m) { return m.id; });
      var chosenModel = modelEl && modelEl.value && providerModels.indexOf(modelEl.value) > -1
        ? modelEl.value
        : (providerModels[0] || (modelEl ? modelEl.value : ""));
      var plan = att ? planAttachment(providerKey, att) : { modelId: chosenModel, note: "" };
      if (plan.error) {
        showError(plan.error);
        return;
      }
      if (plan.modelId && modelEl && modelEl.value !== plan.modelId) {
        modelEl.value = plan.modelId;
        document.dispatchEvent(new CustomEvent("core:models-changed"));
      }

      if (gateway && att) {
        showError("البوابة (gateway) بتبعت نص بس، مش مرفقات. شيل رابط البوابة من الإعدادات لو عايز تبعت صورة أو ملف.");
        return;
      }

      var outgoing = messageFor(providerKey, prompt, att);
      var at = stamp();
      if (!thread) {
        thread = { id: "t" + Date.now(), title: titleFor(prompt || (att && att.name) || "محادثة"), at: at, model: "", messages: [] };
      }
      thread.messages.push({
        role: "user",
        content: outgoing.content,
        at: at,
        attachment: att ? att.name : "",
        note: plan.note || ""
      });
      persistThread();
      renderThread();
      promptEl.value = "";
      attachment = null;
      setChip();
      promptEl.style.height = "auto";

      liveSteps = [];
      setLoading(true);

      try {
        var result;
        try {
          if (serverPath) {
            result = await askServerChat(trimMessages(thread.messages));
          } else {
          result = await runToolLoop({
            providerKey: providerKey,
            modelId: plan.modelId,
            gateway: gateway,
            payload: trimMessages(thread.messages)
          });
          }
        } catch (chatError) {
          // الموديل مش مدعوم على المفتاح ده: بدّل لموديل تاني من نفس المزوّد لوحده،
          // بدل ما نرمي الخطأ في وش المستخدم ونسيبه يختار بإيده.
          if (!gateway && chatError && chatError.modelMissing && provider && provider.models) {
            var tried = plan.modelId;
            var order = provider.models.map(function (m) { return m && m.id; }).filter(function (id) {
              return id && id !== tried;
            }).slice(0, 2);
            for (var mi = 0; mi < order.length; mi += 1) {
              try {
                result = await runToolLoop({
                  providerKey: providerKey,
                  modelId: order[mi],
                  gateway: "",
                  payload: trimMessages(thread.messages)
                });
                plan.modelId = order[mi];
                if (modelEl) modelEl.value = order[mi];
                var swapNote = "الموديل " + tried + " مش مدعوم على المفتاح ده — اتنقلت لوحدي لـ " + order[mi] + " واشتغل.";
                if (window.CoreKeys && window.CoreKeys.note) window.CoreKeys.note(swapNote);
                if (runStatus) runStatus.textContent = swapNote;
                chatError = null;
                break;
              } catch (nextError) {
                if (!(nextError && nextError.modelMissing)) { chatError = nextError; break; }
              }
            }
          }
          if (chatError) {
          var alt = (!gateway && isCapOrRefusal(chatError) && window.CoreKeys && window.CoreKeys.fallbackChat)
            ? window.CoreKeys.fallbackChat(providerKey)
            : null;
          if (!alt) throw chatError;
          providerKey = alt.providerKey;
          provider = PROVIDERS[providerKey];
          var altModel = (provider.models[0] && provider.models[0].id) || plan.modelId;
          var switchNote = "مفتاح " + (PROVIDERS[alt.providerKey] ? alt.label : alt.providerKey) + " بقى هو اللي بيرد — المفتاح اللي قبله خلص حده أو رفض الطلب.";
          if (window.CoreKeys && window.CoreKeys.note) window.CoreKeys.note(switchNote);
          if (runStatus) runStatus.textContent = switchNote;
          result = await runToolLoop({
            providerKey: providerKey,
            modelId: altModel,
            gateway: "",
            payload: trimMessages(thread.messages)
          });
          }
        }

        thread.messages.push({
          role: "assistant",
          content: result.text,
          at: stamp(),
          truncated: result.truncated,
          steps: result.steps && result.steps.length ? result.steps : null
        });
        liveSteps = [];
        thread.model = serverPath ? "مفتاح السيرفر" : (provider.label + " · " + plan.modelId);
        thread.providerKey = providerKey;
        thread.modelId = plan.modelId;
        thread.gateway = gateway;
        persistThread();
        renderThread();
      } catch (error) {
        if (error && error.modelMissing) {
          showError("الموديل ده مش متاح (" + provider.label + ") دلوقتي. بجدّد قائمة الموديلات — اختار واحد تاني من الإعدادات.");
          refreshModels(providerKey);
        } else {
          showError(error && error.message ? error.message : "حصلت مشكلة. جرب تاني.");
        }
      } finally {
        liveSteps = [];
        setLoading(false);
      }
    }

    async function continueAnswer(index) {
      if (!thread || index < 0) return;
      var partial = thread.messages[index].content;
      var instruction = "كمّل من آخر نقطة وقفت عندها بالظبط، من غير مقدمات ولا إعادة للي كتبته.";
      var payload = trimMessages(thread.messages.slice(0, index)).concat([
        { role: "assistant", content: partial },
        { role: "user", content: instruction }
      ]);
      var providerKey = thread.providerKey || currentProvider();
      var provider = PROVIDERS[providerKey];
      var modelId = thread.modelId || (modelEl && modelEl.value) || (provider.models[0] && provider.models[0].id);
      var key = savedKey(providerKey, provider);
      var gateway = thread.gateway !== undefined ? thread.gateway : (gatewayEl ? gatewayEl.value.trim() : "");

      clearError();
      setLoading(true);
      try {
        var result = gateway
          ? await callGateway(gateway, providerKey, instruction, payload.slice(0, -1))
          : await provider.call(key, modelId, payload, maxTokensFor(providerKey, modelId), systemFor());
        var lastLine = String(partial).split("\n").pop() || "";
        var joiner = lastLine.trim().charAt(0) === "|" ? "\n" : (/[\s|]$/.test(partial) ? "" : "\n");
        thread.messages[index].content = partial + joiner + result.text;
        thread.messages[index].truncated = result.truncated;
        thread.messages[index].at = stamp();
        persistThread();
        renderThread();
      } catch (error) {
        showError(error && error.message ? error.message : "مش قادر أكمل. جرب تاني.");
      } finally {
        setLoading(false);
      }
    }

    async function callGateway(url, task, prompt, history) {
      var response;
      try {
        response = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ task: task, prompt: prompt, messages: history || [] })
        });
      } catch (networkError) {
        throw new Error("مش قادر أوصل للبوابة. راجع الرابط في الإعدادات، أو سيبها فاضية.");
      }
      var data = null;
      try { data = await response.json(); } catch (e) {}
      if (!response.ok || !data || data.ok === false) {
        var message = data && data.error ? String(data.error) : friendlyError(response.status, "البوابة", "");
        throw new Error("البوابة ردت: " + message);
      }
      if (!data.answer) throw new Error("البوابة ردت من غير جواب. جرب تاني.");
      return { text: String(data.answer), truncated: data.truncated === true };
    }

    // الحلقة الحقيقية: الموديل يطلب أداة -> الصفحة تنفذها -> النتيجة ترجعله -> جواب نهائي
    async function runToolLoop(job) {
      var provider = PROVIDERS[job.providerKey];
      var key = savedKey(job.providerKey, provider);
      var messages = job.payload.slice();
      var steps = [];
      var result = null;
      var userText = "";
      var system = systemFor();
      for (var i = messages.length - 1; i >= 0; i--) {
        if (messages[i].role === "user") { userText = messages[i].content; break; }
      }

      for (var round = 0; round <= MAX_TOOL_STEPS; round++) {
        result = job.gateway
          ? await callGateway(job.gateway, job.providerKey, userText, messages.slice(0, -1))
          : await provider.call(key, job.modelId, messages, maxTokensFor(job.providerKey, job.modelId), system);

        var call = parseToolCall(result.text);
        if (!call && round === 0 && !steps.length) call = guessTool(userText);
        if (!call || steps.length >= MAX_TOOL_STEPS) {
          var finalText = parseToolCall(result.text)
            ? "نفّذت " + steps.length + " أداة. نتيجة آخرها: " + (steps.length ? steps[steps.length - 1].note : "")
            : result.text;
          return { text: finalText, truncated: result.truncated, steps: steps };
        }

        // «هعمل كذا» الأول، وبعدها الأداة، وبعدها إيه اللي اتعمل
        if (call.pre && thread) {
          thread.messages.push({ role: "assistant", content: call.pre, at: stamp(), note: "" });
          persistThread();
          renderThread();
        }

        var outcome = await runToolCall(call);
        steps.push(outcome.entry);
        if (window.__coreLastImage) {
          thread.messages.push({ role: "assistant", content: "", image: window.__coreLastImage, at: stamp(), note: "" });
          window.__coreLastImage = "";
          persistThread();
          renderThread();
        }
        liveSteps = steps.slice();
        renderThread();

        messages.push({ role: "assistant", content: result.text });
        messages.push({
          role: "user",
          content: "نتيجة الأداة «" + outcome.entry.label + "»:\n" + outcome.text
            + "\n\nكمّل جوابك للطلب الأصلي بالمصري. لو محتاج أداة تانية ابعت سطر JSON لوحده، ولو خلصت اكتب الجواب النهائي من غير JSON."
        });
      }
      return { text: result.text, truncated: result.truncated, steps: steps };
    }

    runBtn.addEventListener("click", send);
    if (newBtn) {
      newBtn.addEventListener("click", function () {
        thread = null;
        attachment = null;
        setChip();
        setCurrentThreadId("");
        clearError();
        renderThread();
        promptEl.focus();
      });
    }

    promptEl.addEventListener("keydown", function (event) {
      if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
        event.preventDefault();
        send();
      }
    });
    promptEl.addEventListener("input", function () {
      promptEl.style.height = "auto";
      promptEl.style.height = Math.min(promptEl.scrollHeight, 132) + "px";
    });

    // المرفقات: كاميرا / معرض / ملف
    function pick(input) {
      return function () {
        var menu = $("attach-menu");
        if (menu) menu.hidden = true;
        if (input) input.click();
      };
    }
    var pickCamera = $("pick-camera"), pickGallery = $("pick-gallery"), pickDoc = $("pick-doc");
    if (pickCamera) pickCamera.addEventListener("click", pick(cameraInput));
    if (pickGallery) pickGallery.addEventListener("click", pick(galleryInput));
    if (pickDoc) pickDoc.addEventListener("click", pick(docInput));

    function handleFile(input) {
      if (!input) return;
      input.addEventListener("change", async function () {
        var file = input.files && input.files[0];
        input.value = "";
        if (!file) return;
        if (file.size > 12 * 1024 * 1024) {
          showError("الملف كبير أوي (أكتر من ١٢ ميجا). صغّره وجرب تاني.");
          return;
        }
        clearError();
        try {
          attachment = await readAttachedFile(file);
          saveFileToLibrary(attachment);
          setChip();
        } catch (error) {
          showError(error && error.message ? error.message : "مش قادر أقرا الملف ده.");
        }
      });
    }
    handleFile(cameraInput);
    handleFile(galleryInput);
    handleFile(docInput);

    if (chipClear) {
      chipClear.addEventListener("click", function () {
        attachment = null;
        setChip();
      });
    }

    var openId = currentThreadId();
    if (openId) openThread(openId);
    else renderThread();
  }

  // لوحة الأتمتة: البريف + التنبيهات + المهام المجدولة + حالة المواقع
  function initAutomationPanel() {
    var briefBody = $("brief-body"), briefAt = $("brief-at");
    var inboxBody = $("inbox-body"), inboxCount = $("inbox-count");
    var jobsBody = $("jobs-body"), jobsCount = $("jobs-count");
    var statusBody = $("auto-body"), ranEl = $("auto-ran");
    var notifyBtn = $("auto-notify"), notifyStatus = $("auto-notify-status");
    var readBtn = $("inbox-read"), refreshBtn = $("auto-refresh");
    if (!briefBody) return;

    var READ_KEY = "core.inbox.read";
    var SEEN_KEY = "core.inbox.seen";
    var JOBS_URL = CORE_REPO.repoUrl + "/blob/main/automation/jobs.json";
    var JOBS_EDIT = CORE_REPO.repoUrl + "/edit/main/automation/jobs.json";

    var KIND_LABEL = {
      brief: "بريف يومي",
      weather: "طقس",
      news: "أخبار",
      rates: "عملات",
      page_watch: "متابعة صفحة",
      status: "حالة موقع",
      wiki: "ويكيبيديا",
      github: "جيت هاب"
    };

    function cairoDate(iso, withTime) {
      var date = new Date(iso);
      if (isNaN(date.getTime())) return "";
      var options = { timeZone: "Africa/Cairo", day: "numeric", month: "long" };
      if (withTime) { options.hour = "2-digit"; options.minute = "2-digit"; }
      try { return date.toLocaleString("ar-EG-u-nu-latn", options); } catch (e) { return iso; }
    }

    function readSet() {
      try {
        var parsed = JSON.parse(store.get(READ_KEY, "[]"));
        return Array.isArray(parsed) ? parsed : [];
      } catch (e) { return []; }
    }

    function saveReadSet(list) { store.set(READ_KEY, JSON.stringify(list.slice(-200))); }

    function loadJson(path) {
      return fetch(path + "?t=" + Date.now(), { cache: "no-store" })
        .then(function (response) { return response.ok ? response.json() : null; })
        .catch(function () { return null; });
    }

    function paragraphs(text, className) {
      var box = el("div", className || "brief-lines");
      String(text || "").split("\n").forEach(function (line) {
        var clean = line.trim();
        if (!clean) return;
        if (/^[•\d]/.test(clean) || clean.indexOf("«") === 0) box.appendChild(el("p", "brief-line", clean));
        else box.appendChild(el("p", "brief-para", clean));
      });
      return box;
    }

    // ---------- البريف
    function renderBrief(data) {
      briefBody.innerHTML = "";
      if (!data || !data.text) {
        if (briefAt) briefAt.textContent = "لسه مفيش بريف";
        briefBody.appendChild(el("p", "muted", "أول بريف بيوصل الساعة ٨ الصبح بتوقيت القاهرة. تقدر تستنى، أو تعدّل ميعاده من automation/jobs.json."));
        return;
      }
      if (briefAt) briefAt.textContent = cairoDate(data.at, true);
      briefBody.appendChild(paragraphs(data.text));
    }

    // ---------- التنبيهات
    function renderInbox(data) {
      var items = (data && data.items) || [];
      var read = readSet();
      var unread = items.filter(function (item) { return read.indexOf(item.id) === -1; });
      inboxBody.innerHTML = "";
      if (inboxCount) {
        inboxCount.textContent = items.length
          ? (unread.length ? unread.length + " جديد من " + items.length : items.length + " تنبيه، كله مقروء")
          : "مفيش تنبيهات لسه";
        inboxCount.className = unread.length ? "status ok" : "status";
      }
      var tabButton = document.querySelector('.tab[data-section="automation"]');
      if (tabButton) tabButton.classList.toggle("has-news", unread.length > 0);

      if (!items.length) {
        inboxBody.appendChild(el("p", "muted", "مفيش تنبيهات لسه. أول ما مهمة تلاقي حاجة، هتلاقيها هنا."));
        return;
      }
      items.slice(0, 20).forEach(function (item) {
        var isNew = read.indexOf(item.id) === -1;
        var row = el("div", "inbox-row" + (isNew ? " new" : ""));
        var head = el("div", "inbox-head");
        head.appendChild(el("span", "inbox-title", item.title || item.job || "تنبيه"));
        head.appendChild(el("span", "inbox-kind", KIND_LABEL[item.kind] || item.kind || ""));
        head.appendChild(el("span", "inbox-at", cairoDate(item.at, true)));
        row.appendChild(head);
        row.appendChild(paragraphs(item.text, "inbox-text"));
        if (item.url) {
          var link = el("a", "inbox-link", "افتح الرابط");
          link.href = item.url;
          link.target = "_blank";
          link.rel = "noopener";
          row.appendChild(link);
        }
        inboxBody.appendChild(row);
      });
      maybeNotify(unread);
    }

    function maybeNotify(unread) {
      if (!unread.length || typeof Notification === "undefined" || Notification.permission !== "granted") return;
      var lastSeen = store.get(SEEN_KEY, "");
      var newest = unread[0];
      if (!newest || newest.id === lastSeen) return;
      store.set(SEEN_KEY, newest.id);
      var text = (newest.title || "") + ": " + String(newest.text || "").slice(0, 120);
      if (window.CorePWA && window.CorePWA.notify) {
        window.CorePWA.notify("مستر يوسف — تنبيه جديد", text, newest.id);
        return;
      }
      try {
        new Notification("مستر يوسف — تنبيه جديد", { body: text, tag: newest.id });
      } catch (e) {}
    }

    // ---------- المهام المجدولة
    function renderJobs(data) {
      var jobs = (data && data.jobs) || [];
      jobsBody.innerHTML = "";
      if (jobsCount) jobsCount.textContent = jobs.length ? jobs.length + " مهمة" : "مفيش مهام";
      if (!jobs.length) {
        jobsBody.appendChild(el("p", "muted", "مفيش مهام متسجلة."));
        return;
      }
      jobs.forEach(function (job) {
        var row = el("div", "job-row" + (job.enabled === false ? " off" : ""));
        var head = el("div", "job-head");
        head.appendChild(el("span", "job-title", job.title || job.id));
        head.appendChild(el("span", "job-kind", KIND_LABEL[job.kind] || job.kind || ""));
        if (job.notify) head.appendChild(el("span", "badge-pill", "إشعار"));
        head.appendChild(el("span", "job-time", (job.time || "08:00") + " القاهرة"));
        row.appendChild(head);
        if (job.enabled === false) row.appendChild(el("p", "job-note", "متوقفة دلوقتي."));
        if (job.kind === "page_watch" && job.params && job.params.url) {
          var link = el("a", "job-link", job.params.url);
          link.href = job.params.url;
          link.target = "_blank";
          link.rel = "noopener";
          row.appendChild(link);
        }
        jobsBody.appendChild(row);
      });

      var tools = el("div", "job-tools");
      var editLink = el("a", "mini", "عدّل المهام على جيت هاب");
      editLink.href = JOBS_EDIT;
      editLink.target = "_blank";
      editLink.rel = "noopener";
      tools.appendChild(editLink);
      var viewLink = el("a", "mini", "شوف الملف");
      viewLink.href = JOBS_URL;
      viewLink.target = "_blank";
      viewLink.rel = "noopener";
      tools.appendChild(viewLink);
      jobsBody.appendChild(tools);
    }

    // ---------- حالة المواقع (نفس الشكل القديم)
    function statusWord(status) {
      if (status === "ok") return "شغال";
      if (status === "slow") return "بطيء";
      return "واقع";
    }
    function statusClass(status) {
      if (status === "ok") return "ok";
      if (status === "slow") return "slow";
      return "down";
    }

    function renderChecks(data) {
      statusBody.innerHTML = "";
      if (!data || !data.ran_at) {
        if (ranEl) ranEl.textContent = "لسه ماشتغلتش";
        statusBody.appendChild(el("p", "muted", "أول فحص بيشتغل من جيت هاب خلال ساعة."));
        return;
      }
      if (ranEl) ranEl.textContent = "آخر فحص: " + cairoDate(data.ran_at, true);
      var sites = el("div", "auto-sites");
      (data.sites || []).forEach(function (site) {
        var row = el("div", "auto-site");
        row.appendChild(el("span", "dot " + statusClass(site.status)));
        var text = el("div", "auto-site-text");
        text.appendChild(el("span", "auto-site-name", site.name));
        text.appendChild(el("span", "auto-site-meta", statusWord(site.status) + " · " + site.ms + " م.ث" + (site.http ? " · HTTP " + site.http : "")));
        row.appendChild(text);
        if (site.error) row.appendChild(el("span", "auto-site-err", site.error));
        sites.appendChild(row);
      });
      if (!(data.sites || []).length) sites.appendChild(el("p", "muted", "مفيش مواقع متسجلة."));
      statusBody.appendChild(sites);

      var counts = data.counts || {};
      if (counts.issues !== null && counts.issues !== undefined) {
        statusBody.appendChild(el("p", "auto-counts", "Issues مفتوحة: " + counts.issues + " · Pull requests: " + counts.pulls));
      }
      var commits = data.commits || [];
      if (commits.length) {
        var block = el("div", "auto-block");
        block.appendChild(el("h3", "", "آخر التغييرات"));
        var list = el("ul", "auto-commits");
        commits.slice(0, 5).forEach(function (commit) {
          var item = el("li");
          item.appendChild(el("span", "commit-time", cairoDate(commit.at, true)));
          item.appendChild(el("span", "commit-sha", commit.sha));
          item.appendChild(el("span", "commit-msg", commit.message || "بدون وصف"));
          list.appendChild(item);
        });
        block.appendChild(list);
        statusBody.appendChild(block);
      }
    }

    // ---------- الإشعارات
    function refreshNotifyButton() {
      if (!notifyBtn) return;
      if (typeof Notification === "undefined") {
        notifyBtn.disabled = true;
        if (notifyStatus) notifyStatus.textContent = "المتصفح ده مابيدعمش الإشعارات.";
        return;
      }
      if (Notification.permission === "granted") {
        notifyBtn.textContent = "إشعارات المتصفح شغالة";
        notifyBtn.disabled = true;
        if (notifyStatus) notifyStatus.textContent = "هيوصلك إشعار هنا لما ييجي تنبيه جديد، والصفحة مفتوحة.";
      } else if (Notification.permission === "denied") {
        notifyBtn.disabled = true;
        if (notifyStatus) notifyStatus.textContent = "المتصفح رافض الإشعارات. تقدر تفتحها من إعدادات الموقع في المتصفح.";
      }
    }

    if (notifyBtn) {
      notifyBtn.addEventListener("click", async function () {
        try {
          var permission = await Notification.requestPermission();
          refreshNotifyButton();
          if (permission === "granted" && notifyStatus) notifyStatus.textContent = "اتفتحت";
        } catch (e) {
          if (notifyStatus) notifyStatus.textContent = "مش قادر أطلب إذن الإشعارات من المتصفح ده.";
        }
      });
    }

    if (readBtn) {
      readBtn.addEventListener("click", function () {
        var data = window.__coreInbox || { items: [] };
        saveReadSet((data.items || []).map(function (item) { return item.id; }));
        renderInbox(data);
      });
    }

    async function load() {
      var results = await Promise.all([
        loadJson("automation/brief.json"),
        loadJson("automation/inbox.json"),
        loadJson("automation/jobs.json"),
        loadJson("automation/latest.json")
      ]);
      window.__coreInbox = results[1] || { items: [] };
      renderBrief(results[0]);
      renderInbox(results[1]);
      renderJobs(results[2]);
      renderChecks(results[3]);
      refreshNotifyButton();
    }

    if (refreshBtn) refreshBtn.addEventListener("click", load);
    var tab = document.querySelector('.tab[data-section="automation"]');
    if (tab) tab.addEventListener("click", load);
    load();
  }

  // لوحة جيت هاب: قراءة بس من الـ API العام، ومن غير أي مفتاح
  function initGithubPanel() {
    var body = $("gh-body"), updatedEl = $("gh-updated"), statusEl = $("gh-status");
    var refreshBtn = $("gh-refresh");
    if (!body) return;

    var USER = CORE_REPO.owner;
    var TRACKED = [
      { repo: CORE_REPO.repo, site: CORE_REPO.pagesBase },
      { repo: "build-log", site: "https://" + CORE_REPO.owner + ".github.io/build-log/" }
    ];
    var CACHE_KEY = "core.github";
    var CACHE_MINUTES = 10;

    function cairoWhen(iso, withTime) {
      var date = new Date(iso);
      if (isNaN(date.getTime())) return "";
      var options = { timeZone: "Africa/Cairo", day: "numeric", month: "long" };
      if (withTime) {
        options.hour = "2-digit";
        options.minute = "2-digit";
      }
      try {
        return date.toLocaleString("ar-EG-u-nu-latn", options);
      } catch (e) {
        return date.toISOString();
      }
    }

    function cached() {
      try {
        var raw = localStorage.getItem(CACHE_KEY);
        return raw ? JSON.parse(raw) : null;
      } catch (e) { return null; }
    }

    function cache(data) {
      try { localStorage.setItem(CACHE_KEY, JSON.stringify(data)); } catch (e) {}
    }

    // توكن جيت هاب (لو المستخدم حاطه) — من غيره مفيش طلبات لـapi.github.com
    // عشان الودجات ما تضربش حد المعدل المجاني وتطلع ٤٠٣ في الكونسول
    function ghToken() {
      /* التوكن في الذاكرة + حسابك على السيرفر بس — مفيش نسخة في التخزين المحلي */
      return (window.YC && window.YC.ghToken) ? window.YC.ghToken.get() : "";
    }

    async function api(path) {
      var token = ghToken();
      var headers = { Accept: "application/vnd.github+json" };
      if (token) headers.Authorization = "Bearer " + token;
      var response = await fetch("https://api.github.com" + path, { headers: headers });
      if (response.status === 403 || response.status === 429) {
        var limitError = new Error("rate");
        limitError.rate = true;
        throw limitError;
      }
      if (!response.ok) throw new Error("http " + response.status);
      return response.json();
    }

    async function collect() {
      var data = { at: new Date().toISOString(), user: USER, repos: [], tracked: [] };

      /* من غير توكن كمان بنقرا: API العام بيدي ٦٠ طلب/ساعة، والتوكن بيرفعها لـ٥٠٠٠ */

      var repos = await api("/users/" + USER + "/repos?sort=pushed&per_page=100");
      data.repos = (repos || []).map(function (repo) {
        return {
          name: repo.name,
          url: repo.html_url,
          pushed_at: repo.pushed_at,
          language: repo.language || "",
          isPrivate: !!repo.private,
          description: repo.description || ""
        };
      });

      for (var i = 0; i < TRACKED.length; i++) {
        var item = TRACKED[i];
        var entry = { repo: item.repo, site: item.site, commits: [], issues: 0, pulls: 0, error: "" };
        try {
          var commits = await api("/repos/" + USER + "/" + item.repo + "/commits?per_page=10");
          entry.commits = (commits || []).map(function (commit) {
            var info = commit.commit || {};
            var author = info.author || {};
            return {
              sha: (commit.sha || "").slice(0, 7),
              message: (info.message || "").split("\n")[0],
              at: author.date || ""
            };
          });
        } catch (error) {
          entry.error = error.rate ? "rate" : "http";
        }
        try {
          var issues = await api("/repos/" + USER + "/" + item.repo + "/issues?state=open&per_page=100");
          var pulls = 0;
          (issues || []).forEach(function (issue) { if (issue.pull_request) pulls += 1; });
          entry.issues = (issues || []).length - pulls;
          entry.pulls = pulls;
        } catch (error) {
          entry.error = entry.error || (error.rate ? "rate" : "http");
        }
        data.tracked.push(entry);
      }
      return data;
    }

    function repoRow(repo) {
      var row = el("div", "gh-repo");
      var top = el("div", "gh-repo-top");
      var link = el("a", "gh-repo-name", repo.name);
      link.href = repo.url;
      link.target = "_blank";
      link.rel = "noopener";
      top.appendChild(link);
      top.appendChild(el("span", "badge-pill", repo.isPrivate ? "خاص" : "عام"));
      row.appendChild(top);
      var meta = [];
      if (repo.language) meta.push(repo.language);
      if (repo.pushed_at) meta.push("آخر دفعة: " + cairoWhen(repo.pushed_at, true));
      if (meta.length) row.appendChild(el("div", "gh-repo-meta", meta.join(" · ")));
      if (repo.description) row.appendChild(el("div", "gh-repo-desc", repo.description));
      return row;
    }

    function render(data, failed) {
      body.innerHTML = "";
      if (updatedEl) updatedEl.textContent = data.at ? "آخر تحديث: " + cairoWhen(data.at, true) : "";
      if (statusEl) {
        statusEl.textContent = failed
          ? "مش قادر أجيب بيانات جديدة من جيت هاب دلوقتي — دي آخر بيانات معروفة."
          : "";
        statusEl.className = failed ? "status bad" : "status";
      }

      var reposBlock = el("div", "auto-block");
      reposBlock.appendChild(el("h3", "", "مستودعاتك"));
      var repos = data.repos || [];
      if (!repos.length) {
        reposBlock.appendChild(el("p", "muted", "مفيش مستودعات ظاهرة."));
      } else {
        repos.forEach(function (repo) { reposBlock.appendChild(repoRow(repo)); });
        reposBlock.appendChild(el("p", "auto-counts", "المستودعات الخاصة مش بتظهر من غير مفتاح، فالقائمة دي العامة بس."));
      }
      body.appendChild(reposBlock);

      (data.tracked || []).forEach(function (entry) {
        var block = el("div", "auto-block");
        block.appendChild(el("h3", "", entry.repo));
        var siteLine = el("div", "gh-site");
        var siteLink = el("a", "", entry.site.replace(/^https?:\/\//, "").replace(/\/$/, ""));
        siteLink.href = entry.site;
        siteLink.target = "_blank";
        siteLink.rel = "noopener";
        siteLine.appendChild(el("span", "muted", "الموقع: "));
        siteLine.appendChild(siteLink);
        block.appendChild(siteLine);

        if (!entry.commits.length) {
          block.appendChild(el("p", "muted", entry.error === "rate" ? "جيت هاب مش متاح دلوقتي — التغييرات هتظهر في التحديث اللي بعده." : "مفيش تغييرات متسجلة."));
        } else {
          var list = el("ul", "auto-commits");
          entry.commits.forEach(function (commit) {
            var item = el("li");
            item.appendChild(el("span", "commit-time", cairoWhen(commit.at, true)));
            item.appendChild(el("span", "commit-sha", commit.sha));
            item.appendChild(el("span", "commit-msg", commit.message || "بدون وصف"));
            list.appendChild(item);
          });
          block.appendChild(list);
        }

        var counts = el("p", "auto-counts");
        var issuesUrl = "https://github.com/" + USER + "/" + entry.repo + "/issues";
        var pullsUrl = "https://github.com/" + USER + "/" + entry.repo + "/pulls";
        counts.appendChild(document.createTextNode("Issues مفتوحة: " + entry.issues + " · "));
        var pullsLink = el("a", "", "Pull requests: " + entry.pulls);
        pullsLink.href = pullsUrl;
        pullsLink.target = "_blank";
        pullsLink.rel = "noopener";
        counts.appendChild(pullsLink);
        counts.appendChild(document.createTextNode(" · "));
        var issuesLink = el("a", "", "شوف المهام");
        issuesLink.href = issuesUrl;
        issuesLink.target = "_blank";
        issuesLink.rel = "noopener";
        counts.appendChild(issuesLink);
        block.appendChild(counts);
        body.appendChild(block);
      });
    }

    function renderNoToken() {
      var body = $("gh-body");
      if (!body) return;
      body.innerHTML = "";
      var box = el("div", "auto-block");
      box.appendChild(el("h3", "", "محتاج توكن جيت هاب"));
      box.appendChild(el("p", "muted", "القسم ده بيقرا مستودعاتك من الـAPI العام من غير أي مفتاح. لو حبيت يبقى أسرع (٥٠٠٠ طلب في الساعة بدل ٦٠) حط توكن GitHub من «عروض تقديمية ← توكن GitHub» — والتوكن بيتخزن في حسابك على السيرفر، مش في المتصفح."));
      body.appendChild(box);
      if (statusEl) { statusEl.textContent = ""; statusEl.className = "status"; }
      if (updatedEl) updatedEl.textContent = "";
    }

    function renderEmpty() {
      body.innerHTML = "";
      if (updatedEl) updatedEl.textContent = "لسه مقدرتش أقرا";
      var box = el("div", "auto-empty");
      box.appendChild(el("p", "", "مش قادر أوصل لجيت هاب دلوقتي."));
      box.appendChild(el("p", "muted", "دوس تحديث، ولو حد الاستخدام شغال هيرجع بعد شوية."));
      body.appendChild(box);
    }

    async function load(force) {
      var data = cached();
      if (data) {
        render(data, false);
        if (!force && data.at && (Date.now() - new Date(data.at).getTime()) < CACHE_MINUTES * 60000) return;
      }
      if (refreshBtn) refreshBtn.disabled = true;
      if (statusEl && !data) statusEl.textContent = "بجيب البيانات…";
      try {
        var fresh = await collect();
        cache(fresh);
        render(fresh, false);
      } catch (error) {
        if (error && error.noToken) { renderNoToken(); return; }
        if (data) render(data, true);
        else renderEmpty();
      } finally {
        if (refreshBtn) refreshBtn.disabled = false;
      }
    }

    if (refreshBtn) refreshBtn.addEventListener("click", function () { load(true); });
    var tab = document.querySelector('.tab[data-section="github"]');
    if (tab) tab.addEventListener("click", function () { load(false); });
    load(false);
  }

  // لوحة المحادثات المحفوظة (في شيت)
  function initThreadsPanel() {
    var list = $("history"), clearBtn = $("clear"), clearStatus = $("clear-status");
    if (!list || !clearBtn) return;

    function render() {
      var items = loadThreads();
      list.innerHTML = "";
      if (!items.length) {
        list.appendChild(el("li", "muted", "مفيش محادثات محفوظة."));
        return;
      }
      items.forEach(function (item) {
        var li = el("li", "thread-row");
        li.appendChild(el("p", "q", item.title || "محادثة"));
        li.appendChild(el("p", "meta", (item.at || "") + (item.model ? " · " + item.model : "")));
        var actions = el("div", "row-actions");
        var open = el("button", "copy-one", "افتح");
        open.type = "button";
        open.addEventListener("click", function (event) {
          event.stopPropagation();
          document.dispatchEvent(new CustomEvent("core:open-thread", { detail: item.id }));
        });
        var remove = el("button", "ghost danger", "امسح");
        remove.type = "button";
        remove.addEventListener("click", function (event) {
          event.stopPropagation();
          var rest = loadThreads().filter(function (other) { return other.id !== item.id; });
          saveThreads(rest);
          if (currentThreadId() === item.id) setCurrentThreadId("");
          render();
          document.dispatchEvent(new CustomEvent("core:threads-changed"));
        });
        actions.appendChild(open);
        actions.appendChild(remove);
        li.appendChild(actions);
        li.addEventListener("click", function () {
          document.dispatchEvent(new CustomEvent("core:open-thread", { detail: item.id }));
        });
        list.appendChild(li);
      });
    }

    clearBtn.addEventListener("click", function () {
      store.remove(STORE.threads);
      store.remove(STORE.current);
      render();
      document.dispatchEvent(new CustomEvent("core:threads-changed"));
      if (clearStatus) {
        clearStatus.textContent = "اتمسحوا.";
        setTimeout(function () { clearStatus.textContent = ""; }, 2000);
      }
    });

    document.addEventListener("core:threads-changed", render);
    document.addEventListener("core:open-thread", function () { render(); });
    render();
  }

  // لوحة الأدوات: كل اللي الأدوات عملته، ظاهر ومتاح للتعديل
  function initToolsPanel() {
    var body = $("tools-body"), summaryEl = $("tools-summary");
    var testBtn = $("tools-test"), testStatus = $("tools-test-status");
    if (!body) return;

    function emptyLine(text) { return el("p", "muted", text); }

    function taskRow(task) {
      var row = el("div", "task-row" + (task.done ? " done" : ""));
      var box = document.createElement("input");
      box.type = "checkbox";
      box.className = "task-check";
      box.checked = !!task.done;
      box.addEventListener("change", function () {
        var tasks = loadList(TOOL_STORE.tasks);
        tasks.forEach(function (item) { if (item.id === task.id) item.done = box.checked; });
        saveList(TOOL_STORE.tasks, tasks);
        render();
      });
      row.appendChild(box);
      var text = el("div", "task-text");
      text.appendChild(el("span", "task-title", task.title));
      var meta = [task.when, task.at].filter(Boolean).join(" · ");
      if (meta) text.appendChild(el("span", "task-meta", meta));
      row.appendChild(text);
      var remove = el("button", "mini", "امسح");
      remove.type = "button";
      remove.addEventListener("click", function () {
        saveList(TOOL_STORE.tasks, loadList(TOOL_STORE.tasks).filter(function (item) { return item.id !== task.id; }));
        render();
      });
      row.appendChild(remove);
      return row;
    }

    function noteRow(note) {
      var row = el("div", "note-row");
      var head = el("div", "note-head");
      head.appendChild(el("span", "note-title", note.title));
      head.appendChild(el("span", "note-meta", note.at || ""));
      row.appendChild(head);
      if (note.text) row.appendChild(el("p", "note-text", note.text));
      var remove = el("button", "mini", "امسح");
      remove.type = "button";
      remove.addEventListener("click", function () {
        saveList(TOOL_STORE.notes, loadList(TOOL_STORE.notes).filter(function (item) { return item.id !== note.id; }));
        render();
      });
      row.appendChild(remove);
      return row;
    }

    function fileRow(file) {
      var row = el("div", "note-row");
      var head = el("div", "note-head");
      head.appendChild(el("span", "note-title", file.name));
      head.appendChild(el("span", "note-meta", (String(file.text || "").length) + " حرف · " + (file.at || "")));
      row.appendChild(head);
      var remove = el("button", "mini", "امسح");
      remove.type = "button";
      remove.addEventListener("click", function () {
        saveList(TOOL_STORE.files, loadList(TOOL_STORE.files).filter(function (item) { return item.id !== file.id; }));
        render();
      });
      row.appendChild(remove);
      return row;
    }

    function logRow(entry) {
      var row = el("div", "log-row" + (entry.ok ? "" : " bad"));
      row.appendChild(el("span", "log-icon", entry.icon || "🛠"));
      row.appendChild(el("span", "log-label", entry.label + (entry.arg ? " «" + entry.arg + "»" : "")));
      row.appendChild(el("span", "log-note", (entry.ok ? (entry.note || "تم") : "فشلت") + " · " + entry.at));
      return row;
    }

    function render() {
      var tasks = loadList(TOOL_STORE.tasks);
      var notes = loadList(TOOL_STORE.notes);
      var files = loadList(TOOL_STORE.files);
      var log = loadList(TOOL_STORE.log);
      var open = tasks.filter(function (task) { return !task.done; }).length;
      if (summaryEl) summaryEl.textContent = open + " مهمة مفتوحة · " + notes.length + " ملاحظة · " + files.length + " ملف";

      body.innerHTML = "";

      var taskBlock = el("div", "auto-block");
      taskBlock.appendChild(el("h3", "", "المهام"));
      var openTasks = tasks.filter(function (task) { return !task.done; });
      var doneTasks = tasks.filter(function (task) { return task.done; });
      if (!tasks.length) taskBlock.appendChild(emptyLine("مفيش مهام لسه. قول للمساعد: «اعمل مهمة …» وهو هيسجلها هنا."));
      openTasks.forEach(function (task) { taskBlock.appendChild(taskRow(task)); });
      if (doneTasks.length) {
        var details = document.createElement("details");
        var summary = document.createElement("summary");
        summary.textContent = "خلصت (" + doneTasks.length + ")";
        details.appendChild(summary);
        var inner = el("div", "body");
        doneTasks.forEach(function (task) { inner.appendChild(taskRow(task)); });
        details.appendChild(inner);
        taskBlock.appendChild(details);
      }
      body.appendChild(taskBlock);

      var noteBlock = el("div", "auto-block");
      noteBlock.appendChild(el("h3", "", "الملاحظات"));
      if (!notes.length) noteBlock.appendChild(emptyLine("مفيش ملاحظات لسه. قول: «احفظ ملاحظة …»."));
      notes.slice(0, 20).forEach(function (note) { noteBlock.appendChild(noteRow(note)); });
      body.appendChild(noteBlock);

      var fileBlock = el("div", "auto-block");
      fileBlock.appendChild(el("h3", "", "الملفات المحفوظة"));
      if (!files.length) fileBlock.appendChild(emptyLine("أي ملف نصي ترفقه في المحادثة (txt / md / csv / json) بيتحفظ هنا، والمساعد يقدر يقراه بعدين بأداة read_file."));
      files.slice(0, 15).forEach(function (file) { fileBlock.appendChild(fileRow(file)); });
      body.appendChild(fileBlock);

      var logBlock = el("div", "auto-block");
      logBlock.appendChild(el("h3", "", "آخر تشغيل للأدوات"));
      if (!log.length) logBlock.appendChild(emptyLine("لسه مفيش أداة اشتغلت. جرّب في المحادثة: «ابحث عن …»."));
      log.slice(0, 15).forEach(function (entry) { logBlock.appendChild(logRow(entry)); });
      body.appendChild(logBlock);
    }

    if (testBtn) {
      testBtn.addEventListener("click", async function () {
        testBtn.disabled = true;
        if (testStatus) { testStatus.textContent = "بجرّب البحث الحقيقي…"; testStatus.className = "status"; }
        var outcome = await runToolCall({ tool: "search", args: { query: "مصر" } });
        if (testStatus) {
          testStatus.textContent = outcome.entry.ok
            ? "البحث شغال — " + (outcome.entry.note || "رجع نتايج")
            : "البحث رجع فاضي — جرّب تاني، ممكن الشبكة تكون قطعت.";
          testStatus.className = outcome.entry.ok ? "status ok" : "status bad";
        }
        testBtn.disabled = false;
        render();
      });
    }

    document.addEventListener("core:tools-changed", render);
    var tab = document.querySelector('.tab[data-section="tools"]');
    if (tab) tab.addEventListener("click", render);
    render();
  }

  // لوحة الذاكرة: كل اللي المساعد فاكره عن المستخدم، ظاهر ومتاح للتعديل
  function initMemoryPanel() {
    var body = $("memory-body"), summaryEl = $("memory-summary");
    var input = $("memory-text"), kindSelect = $("memory-kind"), addBtn = $("memory-add");
    var statusEl = $("memory-status"), exportBtn = $("memory-export"), importBtn = $("memory-import");
    var importBox = $("memory-import-box"), clearBtn = $("memory-clear");
    if (!body) return;

    function render() {
      var memory = loadMemory();
      var facts = memory.facts || [];
      var counts = {};
      facts.forEach(function (item) { counts[item.kind] = (counts[item.kind] || 0) + 1; });
      if (summaryEl) {
        summaryEl.textContent = facts.length
          ? facts.length + " حاجة في الذاكرة · " + Object.keys(counts).map(function (kind) {
              return memoryKindLabel(kind) + ": " + counts[kind];
            }).join(" · ")
          : "الذاكرة فاضية";
      }
      body.innerHTML = "";
      if (!facts.length) {
        body.appendChild(el("p", "muted", "لسه مفيش حاجة. قول للمساعد «افتكر إن…» في المحادثة، أو اكتب فوق وأضف بنفسك."));
        return;
      }
      var groups = ["project", "decision", "preference", "person", "fact"];
      groups.forEach(function (kind) {
        var items = facts.filter(function (item) { return item.kind === kind; });
        if (!items.length) return;
        var block = el("div", "auto-block");
        block.appendChild(el("h3", "", memoryKindLabel(kind)));
        items.forEach(function (item) {
          var row = el("div", "memory-row");
          var text = el("div", "memory-text");
          text.appendChild(el("span", "memory-line", item.text));
          text.appendChild(el("span", "memory-meta", (item.source || "") + " · " + (item.at || "")));
          row.appendChild(text);
          var remove = el("button", "mini", "امسح");
          remove.type = "button";
          remove.addEventListener("click", function () {
            removeMemory(item.id);
            render();
          });
          row.appendChild(remove);
          block.appendChild(row);
        });
        body.appendChild(block);
      });
    }

    if (addBtn) {
      addBtn.addEventListener("click", function () {
        var text = input ? input.value.trim() : "";
        if (!text) {
          if (statusEl) statusEl.textContent = "اكتب الحاجة الأول.";
          return;
        }
        var fact = addMemory(text, kindSelect ? kindSelect.value : "fact", "يدوي");
        if (input) input.value = "";
        if (statusEl) statusEl.textContent = fact ? "اتحفظت" : "مش قادر أحفظها.";
        render();
      });
    }

    if (input) {
      input.addEventListener("keydown", function (event) {
        if (event.key === "Enter" && !event.isComposing) {
          event.preventDefault();
          if (addBtn) addBtn.click();
        }
      });
    }

    if (exportBtn) {
      exportBtn.addEventListener("click", async function () {
        var payload = JSON.stringify(loadMemory(), null, 2);
        try {
          await navigator.clipboard.writeText(payload);
          if (statusEl) statusEl.textContent = "اتنسخت نسخة من الذاكرة — احتفظ بيها أو الصقها في جهاز تاني.";
        } catch (e) {
          if (importBox) {
            importBox.hidden = false;
            importBox.value = payload;
          }
          if (statusEl) statusEl.textContent = "مش قادر أنسخ لوحده — النسخة في الصندوق تحت، انسخها بإيدك.";
        }
      });
    }

    if (importBtn) {
      importBtn.addEventListener("click", function () {
        if (!importBox) return;
        if (importBox.hidden) {
          importBox.hidden = false;
          importBox.value = "";
          if (statusEl) statusEl.textContent = "الصق نسخة الذاكرة في الصندوق، وبعدين دوس استيراد تاني.";
          return;
        }
        var raw = importBox.value.trim();
        if (!raw) {
          if (statusEl) statusEl.textContent = "الصندوق فاضي.";
          return;
        }
        var parsed = null;
        try { parsed = JSON.parse(raw); } catch (e) { parsed = null; }
        if (!parsed || !Array.isArray(parsed.facts)) {
          if (statusEl) statusEl.textContent = "النص ده مش نسخة ذاكرة صالحة.";
          return;
        }
        var memory = loadMemory();
        var added = 0;
        parsed.facts.forEach(function (item) {
          if (!item || !item.text) return;
          var exists = memory.facts.some(function (old) { return old.text === item.text; });
          if (exists) return;
          memory.facts.unshift({
            id: newId("m"),
            text: String(item.text).slice(0, 600),
            kind: MEMORY_KINDS[item.kind] ? item.kind : "fact",
            source: item.source || "مستورد",
            at: item.at || memoryStamp()
          });
          added += 1;
        });
        saveMemory(memory);
        importBox.hidden = true;
        if (statusEl) statusEl.textContent = added ? "اتضاف " + added + " حاجة" : "مفيش حاجة جديدة.";
        render();
      });
    }

    if (clearBtn) {
      clearBtn.addEventListener("click", function () {
        if (!window.confirm("تمسح كل الذاكرة؟ الخطوة دي مالهاش رجوع.")) return;
        saveMemory({ facts: [] });
        if (statusEl) statusEl.textContent = "الذاكرة اتمسحت.";
        render();
      });
    }

    document.addEventListener("core:memory-changed", render);
    render();
  }

  // جسر لملف الحساب (assets/account.js): بيعرّض الأدوات المشتركة وبيستقبل إشارات المزامنة
  // واجهة الأدوات — بتستخدمها الفحوصات الآلية وبتخلي إضافة أداة سهلة
  window.CoreTools = {
    defs: TOOL_DEFS,
    parse: parseToolCall,
    run: runToolCall,
    names: function () { return Object.keys(TOOL_DEFS); }
  };

  /* تنقية واحدة لكل نص جاي من برّه (المستخدم، الموديل، أي API) قبل ما يتحط في HTML.
     أي ملف بعد app.js في الباندل ياخدها من CoreBridge.esc. */
  function esc(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  window.CoreBridge = {
    esc: esc,
    store: store,
    $: $,
    el: el,
    newId: newId,
    loadThreads: loadThreads,
    saveThreads: saveThreads,
    loadMemory: loadMemory,
    saveMemory: saveMemory,
    MEMORY_KINDS: MEMORY_KINDS,
    askTask: askTask,
    saveToLibrary: saveToLibrary,
    downloadHtml: downloadHtml,
    STORE: STORE,
    DEFAULT_PROVIDER: DEFAULT_PROVIDER
  };

  /* ---------- ٨) التشغيل ---------- */
  var PANELS = [
    initShell,
    initSheets,
    initVersionBadge,
    initProviderPanel,
    initKeyPanel,
    initModelPanel,
    initAskPanel,
    initContentPanel,
    initMessagesPanel,
    initSitePanel,
    initApiPanel,
    initRouterPanel,
    initRunnerPanel,
    initReviewPanel,
    initTemplatesPanel,
    initPlannerPanel,
    initDesignerPanel,
    initUnifiedPanel,
    initFilesPanel,
    initServerJobsPanel,
    initMyDbPanel,
    initFormsPanel,
    initSchedulesPanel,
    initConverterPanel,
    initDiffPanel,
    initLinkSumPanel,
    initImageGenPanel,
    initBoardPanel,
    initOcrPanel,
    initTranslatePanel,
    initEditorPanel,
    initSheetsPanel,
    initSlidesPanel,
    initFileManagerPanel,
    initWorkspacePanel,
    initTimeTrackPanel,
    initVoiceAssistantPanel,
    initBackupRestorePanel,
    initPathPanel,
    initPricingPanel,
    initInvoicesPanel,
    initCatalogPanel,
    initStockPanel,
    initCustomersPanel,
    initDebtsPanel,
    initInstallmentsPanel,
    initBudgetPanel,
    initVCardPanel,
    initWordmarkPanel,
    initShareImagePanel,
    initDiscountPanel,
    initSuppliersPanel,
    initDigestPanel,
    initWagesPanel,
    initDeliveryPanel,
    initRemindersPanel,
    initExpensesPanel,
    initShoppingPanel,
    initBrainPanel,
    initKeysPanel,
    initToolsPanel,
    initMemoryPanel,
    initAutomationPanel,
    initGithubPanel,
    initThreadsPanel
  ];

  dropLegacyPaidKeys();
  migrateHistory();

  PANELS.forEach(function (init) {
    try { init(); } catch (error) { console.error("panel failed", error); }
  });
})();

