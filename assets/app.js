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
  var APP_VERSION = "2.0";
  var APP_VERSION_LABEL = "الإصدار الثاني";

  // تعليمات ثابتة: مصري واضح ومباشر، والفصحى بس لو الطلب نفسه محتاجها.
  var SYSTEM = "رد بالمصري الواضح وبشكل مباشر: من غير مقدمات طويلة ولا حشو، ولو الكود مطلوب ابعته كامل وجاهز للتشغيل. استخدم الفصحى بس لما الطلب نفسه يحتاجها (عقد، إيميل رسمي).";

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
      call: function (key, model, messages, maxTokens) {
        return openAiShape("https://api.groq.com/openai/v1/chat/completions", key, model, messages, "Groq", maxTokens);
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
        { id: "gemini-3.8-flash", label: "Gemini 3.8 Flash (سريع)" },
        { id: "gemini-3.5-flash-lite", label: "Gemini 3.5 Flash Lite (أخف)" }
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
      call: function (key, model, messages, maxTokens) {
        return openAiShape("https://openrouter.ai/api/v1/chat/completions", key, model, messages, "OpenRouter", maxTokens);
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
      call: function (key, model, messages, maxTokens) {
        return openAiShape("https://openrouter.ai/api/v1/chat/completions", key, model, messages, "OpenRouter", maxTokens);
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

  var store = {
    get: function (name, fallback) {
      try {
        var raw = localStorage.getItem(name);
        return raw === null ? fallback : raw;
      } catch (e) { return fallback; }
    },
    set: function (name, value) {
      try { localStorage.setItem(name, value); return true; } catch (e) { return false; }
    },
    remove: function (name) {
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
  async function openAiShape(url, key, model, messages, providerLabel, maxTokens) {
    var body = {
      model: model,
      messages: [{ role: "system", content: SYSTEM }].concat(messages.map(function (item) {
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
    return { text: answer, truncated: reason === "length" || reason === "max_tokens" };
  }

  // نداء واحد، ولو المزوّد رفض سقف التوكنز بنجرب تاني بسقف أصغر بدل ما الطلب يفشل.
  async function postChat(url, headers, body) {
    var response;
    try {
      response = await fetch(url, { method: "POST", headers: headers, body: JSON.stringify(body) });
    } catch (networkError) {
      throw new Error("مفيش اتصال بالإنترنت، أو المتصفح منع الطلب. راجع الاتصال وجرب تاني.");
    }
    if (response.ok) return response;
    var detail = "";
    try { detail = await response.text(); } catch (e) {}
    var canRetry = (response.status === 400 || response.status === 413)
      && body.max_tokens > MAX_TOKENS_RETRY
      && /token/i.test(detail);
    if (!canRetry) return response;
    try {
      return await fetch(url, {
        method: "POST",
        headers: headers,
        body: JSON.stringify(Object.assign({}, body, { max_tokens: MAX_TOKENS_RETRY }))
      });
    } catch (networkError) {
      throw new Error("مفيش اتصال بالإنترنت، أو المتصفح منع الطلب. راجع الاتصال وجرب تاني.");
    }
  }

  // Google AI Studio (Gemini): شكل مختلف
  async function callGemini(key, model, messages, maxTokens) {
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
    try {
      response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          system_instruction: { parts: [{ text: SYSTEM }] },
          contents: contents,
          generationConfig: { temperature: 0.2, maxOutputTokens: maxTokens }
        })
      });
    } catch (networkError) {
      throw new Error("مفيش اتصال بالإنترنت، أو المتصفح منع الطلب. راجع الاتصال وجرب تاني.");
    }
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
    return { text: text, truncated: reason === "MAX_TOKENS" };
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
    return new Date().toLocaleString("ar-EG", { dateStyle: "short", timeStyle: "short" });
  }

  function currentProvider() {
    var chosen = store.get(STORE.provider, DEFAULT_PROVIDER);
    return PROVIDERS[chosen] ? chosen : DEFAULT_PROVIDER;
  }

  /* ---------- ٧) اللوحات ---------- */

  function initVersionBadge() {
    var badge = $("version-badge");
    if (badge) badge.textContent = APP_VERSION_LABEL + " · v" + APP_VERSION;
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
      var key = currentProvider();
      var p = provider();
      var keeps = persists(p);
      var saved = savedKey(key, p);

      input.placeholder = p.placeholder;
      // لو فيه مفتاح محفوظ، بيفضل ظاهر في الخانة (نقط) عشان مايبقاش شكلها فاضي
      input.value = saved || "";

      var storageHint = $("key-storage-hint");
      var paidNote = $("paid-key-note");
      if (storageHint) {
        storageHint.textContent = keeps
          ? "المفتاح بيتحفظ في المتصفح ده، على الجهاز ده بس، ومابيتبعتش لأي مكان غير المزوّد اللي اخترته. بس خد بالك: أي صفحة بتتقدم من نفس العنوان ده (yy01035336255-svg.github.io) تقدر تقرا المفتاح المحفوظ، فمتسيبش حد يستخدم المتصفح بتاعك."
          : "المفتاح المدفوع مش بيتحفظ في المتصفح خالص. بيفضل في الذاكرة طول ما الصفحة مفتوحة، وبيتمسح أول ما تقفلها أو تعمل refresh.";
      }
      if (paidNote) paidNote.hidden = keeps;

      if (saved) {
        status.textContent = keeps
          ? "محفوظ ✓ — " + p.keyName + " (" + saved.slice(0, 6) + "…) في المتصفح ده."
          : "المفتاح شغال في الصفحة دي بس (" + saved.slice(0, 6) + "…)، ومش متحفظ.";
        status.className = "status ok";
      } else {
        status.textContent = "لسه مفيش " + p.keyName + (keeps ? " محفوظ." : " محطوط.");
        status.className = "status";
      }
    }

    var clear = $("clear-key");
    if (clear) {
      clear.addEventListener("click", function () {
        var key = currentProvider();
        var p = provider();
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

    save.addEventListener("click", function () {
      var key = currentProvider();
      var p = provider();
      var value = input.value.trim();

      if (!persists(p)) {
        // المدفوع: في الذاكرة بس، مفيش أي كتابة في المتصفح
        if (value) sessionKeys[key] = value; else delete sessionKeys[key];
        refresh();
        if (value) document.dispatchEvent(new CustomEvent("core:key-saved"));
        return;
      }

      if (!value) {
        store.remove(p.keyStore);
        refresh();
        return;
      }
      if (!store.set(p.keyStore, value)) {
        status.textContent = "المتصفح مش سامح بالحفظ. جرّب من غير وضع التصفح المتخفي.";
        status.className = "status bad";
        return;
      }
      refresh();
      document.dispatchEvent(new CustomEvent("core:key-saved"));
    });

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
    var names = ["ai", "automation", "github", "soon"];

    function setBarHeight() {
      if (topbar) document.documentElement.style.setProperty("--bar-h", topbar.offsetHeight + "px");
    }

    function show(name) {
      if (names.indexOf(name) === -1) name = "ai";
      Array.prototype.forEach.call(sections, function (section) {
        section.hidden = section.getAttribute("data-section") !== name;
      });
      Array.prototype.forEach.call(tabs, function (tab) {
        tab.classList.toggle("active", tab.getAttribute("data-section") === name);
      });
      store.set("core.tab", name);
      setBarHeight();
    }

    Array.prototype.forEach.call(tabs, function (tab) {
      tab.addEventListener("click", function () { show(tab.getAttribute("data-section")); });
    });
    window.addEventListener("resize", setBarHeight);
    setBarHeight();
    show(store.get("core.tab", "ai"));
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
    var cameraInput = $("file-camera"), galleryInput = $("file-gallery"), docInput = $("file-doc");
    if (!promptEl || !runBtn || !threadEl) return;

    var thread = null;
    var attachment = null;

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
          button.textContent = "اتنسخ ✓";
        } catch (e) {
          button.textContent = "مش قادر أنسخ";
        }
        setTimeout(function () { button.textContent = "انسخ"; }, 2000);
      });
      return button;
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
        if (message.attachment) row.appendChild(el("div", "att", "📎 " + message.attachment));
        row.appendChild(el("div", "bubble", message.content));
        if (message.note) row.appendChild(el("div", "msg-note", message.note));
        if (message.role === "assistant") {
          var tools = el("div", "msg-tools");
          tools.appendChild(copyButton(message.content));
          if (message.truncated) {
            var more = el("button", "mini primary", "كمّل");
            more.type = "button";
            more.addEventListener("click", function () { continueAnswer(index); });
            tools.appendChild(more);
            tools.appendChild(el("span", "cut-note", "الرد اتقطع في النص"));
          }
          row.appendChild(tools);
        }
        threadEl.appendChild(row);
      });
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

    async function send() {
      clearError();
      var prompt = promptEl.value.trim();
      if (!prompt && !attachment) {
        showError("اكتب أمرك الأول في الخانة اللي تحت.");
        promptEl.focus();
        return;
      }

      var providerKey = currentProvider();
      var provider = PROVIDERS[providerKey];
      var gateway = gatewayEl ? gatewayEl.value.trim() : "";
      var key = savedKey(providerKey, provider);

      if (!gateway && !key) {
        showError("مفيش " + provider.keyName + " لسه. افتح الإعدادات (⚙️) وحطه، وبعدها ابعت.");
        return;
      }

      var att = attachment;
      var plan = att ? planAttachment(providerKey, att) : { modelId: modelEl.value, note: "" };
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
      var history = trimMessages(thread ? thread.messages : []);
      var payload = history.concat([outgoing]);
      setLoading(true);

      try {
        var result = gateway
          ? await callGateway(gateway, providerKey, outgoing.content, history)
          : await provider.call(key, plan.modelId, payload, maxTokensFor(providerKey, plan.modelId));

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
        thread.messages.push({ role: "assistant", content: result.text, at: at, truncated: result.truncated });
        thread.model = provider.label + " · " + plan.modelId;
        thread.providerKey = providerKey;
        thread.modelId = plan.modelId;
        thread.gateway = gateway;
        persistThread();
        renderThread();
        promptEl.value = "";
        attachment = null;
        setChip();
        promptEl.style.height = "auto";
      } catch (error) {
        if (error && error.modelMissing) {
          showError("الموديل ده مش متاح (" + provider.label + ") دلوقتي. بجدّد قائمة الموديلات — اختار واحد تاني من الإعدادات.");
          refreshModels(providerKey);
        } else {
          showError(error && error.message ? error.message : "حصلت مشكلة. جرب تاني.");
        }
      } finally {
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
          : await provider.call(key, modelId, payload, maxTokensFor(providerKey, modelId));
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

  // لوحة الأتمتة: بتقرا automation/latest.json اللي الـ workflow بيكتبه
  function initAutomationPanel() {
    var body = $("auto-body"), ranEl = $("auto-ran");
    if (!body) return;

    function cairoDate(iso, withTime) {
      var date = new Date(iso);
      if (isNaN(date.getTime())) return "";
      var options = { timeZone: "Africa/Cairo", day: "numeric", month: "long" };
      if (withTime) {
        options.hour = "2-digit";
        options.minute = "2-digit";
      }
      try {
        return date.toLocaleString("ar-EG", options);
      } catch (e) {
        return date.toISOString();
      }
    }

    function cairoDayKey(date) {
      if (isNaN(date.getTime())) return "";
      try {
        return date.toLocaleDateString("en-CA", { timeZone: "Africa/Cairo" });
      } catch (e) {
        return date.toISOString().slice(0, 10);
      }
    }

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

    function renderEmpty() {
      if (ranEl) ranEl.textContent = "لسه ماشتغلتش";
      body.innerHTML = "";
      var box = el("div", "auto-empty");
      box.appendChild(el("p", "", "الأتمتة لسه ماشتغلتش. أول ما تشتغل هتلاقي هنا:"));
      var list = el("ul", "auto-what");
      [
        "حالة وسرعة موقع المستودع وصفحة السجل.",
        "آخر التغييرات في آخر ٢٤ ساعة.",
        "عدد الـ Issues والـ Pull requests المفتوحة.",
        "وقت آخر تشغيل بتوقيت القاهرة."
      ].forEach(function (line) { list.appendChild(el("li", "", line)); });
      box.appendChild(list);
      body.appendChild(box);
    }

    function render(data) {
      if (ranEl) ranEl.textContent = "آخر تشغيل: " + cairoDate(data.ran_at, true);
      body.innerHTML = "";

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
      body.appendChild(sites);

      var block = el("div", "auto-block");
      block.appendChild(el("h3", "", "آخر ٢٤ ساعة"));
      if (data.commits_error) {
        block.appendChild(el("p", "muted", "مش قادر أقرا التغييرات دلوقتي."));
      } else if (!(data.commits || []).length) {
        block.appendChild(el("p", "muted", "مفيش تغييرات في آخر ٢٤ ساعة."));
      } else {
        var list = el("ul", "auto-commits");
        var all = data.commits || [];
        var todayKey = cairoDayKey(new Date());
        var yesterdayKey = cairoDayKey(new Date(Date.now() - 24 * 60 * 60 * 1000));
        var shownKey = "";
        all.slice(0, 10).forEach(function (commit) {
          var key = cairoDayKey(new Date(commit.at));
          if (key && key !== shownKey) {
            shownKey = key;
            var head = el("li", "day-head");
            head.textContent = key === todayKey ? "النهاردة" : (key === yesterdayKey ? "أمس" : cairoDate(commit.at, false));
            list.appendChild(head);
          }
          var item = el("li");
          item.appendChild(el("span", "commit-time", cairoDate(commit.at, true)));
          item.appendChild(el("span", "commit-sha", commit.sha));
          item.appendChild(el("span", "commit-msg", commit.message || "بدون وصف"));
          list.appendChild(item);
        });
        block.appendChild(list);
        if (all.length > 10) {
          block.appendChild(el("p", "auto-counts", "و " + (all.length - 10) + " تغيير كمان في آخر ٢٤ ساعة."));
        }
        if (data.commits_source === "previous" && data.commits_from) {
          block.appendChild(el("p", "auto-counts", "آخر قراءة للتغييرات كانت في " + cairoDate(data.commits_from, true) + " — GitHub كان مش متاح دلوقتي."));
        }
      }
      body.appendChild(block);

      var counts = data.counts || {};
      var line = el("p", "auto-counts");
      if (counts.issues === null || counts.issues === undefined) {
        line.textContent = data.counts_error ? "مش قادر أقرا عدد المهام المفتوحة دلوقتي." : "";
      } else {
        line.textContent = "Issues مفتوحة: " + counts.issues + " · Pull requests مفتوحة: " + counts.pulls;
      }
      if (line.textContent) body.appendChild(line);
    }

    async function load() {
      try {
        var response = await fetch("automation/latest.json?t=" + Date.now(), { cache: "no-store" });
        if (!response.ok) throw new Error("no file");
        var data = await response.json();
        if (!data || !data.ran_at) throw new Error("bad file");
        render(data);
      } catch (error) {
        renderEmpty();
      }
    }

    var tab = document.querySelector('.tab[data-section="automation"]');
    if (tab) tab.addEventListener("click", load);
    load();
  }

  // لوحة جيت هاب: قراءة بس من الـ API العام، ومن غير أي مفتاح
  function initGithubPanel() {
    var body = $("gh-body"), updatedEl = $("gh-updated"), statusEl = $("gh-status");
    var refreshBtn = $("gh-refresh");
    if (!body) return;

    var USER = "yy01035336255-svg";
    var TRACKED = [
      { repo: "core", site: "https://yy01035336255-svg.github.io/core/" },
      { repo: "build-log", site: "https://yy01035336255-svg.github.io/build-log/" }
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
        return date.toLocaleString("ar-EG", options);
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

    async function api(path) {
      var response = await fetch("https://api.github.com" + path, {
        headers: { Accept: "application/vnd.github+json" }
      });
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

  /* ---------- ٨) التشغيل ---------- */
  var PANELS = [
    initShell,
    initSheets,
    initVersionBadge,
    initProviderPanel,
    initKeyPanel,
    initModelPanel,
    initAskPanel,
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
