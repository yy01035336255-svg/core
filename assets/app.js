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
  var APP_VERSION = "1.0";
  var APP_VERSION_LABEL = "الإصدار الأول";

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
  var STORE = { provider: "core.provider", history: "core.history" };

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
          return { id: m.id, label: (m.name || m.id), free: free };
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
          return { id: m.id, label: (m.name || m.id), free: free };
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
      messages: [{ role: "system", content: SYSTEM }].concat(messages),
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
      return {
        role: item.role === "assistant" ? "model" : "user",
        parts: [{ text: item.content }]
      };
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

  // لوحة ٣ + ٥: الأمر والجواب
  function initAskPanel() {
    var promptEl = $("prompt"), runBtn = $("run"), runStatus = $("run-status");
    var answerEl = $("answer"), errorEl = $("error"), copyBtn = $("copy"), metaEl = $("answer-meta");
    var modelEl = $("model"), gatewayEl = $("gateway");
    if (!promptEl || !runBtn || !answerEl) return;

    function showError(message) {
      errorEl.textContent = message;
      errorEl.hidden = false;
      revealAnswer();
    }

    function clearError() {
      errorEl.hidden = true;
      errorEl.textContent = "";
    }

    function revealAnswer() {
      var panel = $("panel-answer");
      if (!panel) return;
      try {
        panel.scrollIntoView({ behavior: "smooth", block: "start" });
      } catch (e) {
        panel.scrollIntoView();
      }
    }

    function setAnswer(text, meta) {
      answerEl.textContent = text;
      answerEl.classList.remove("empty");
      copyBtn.disabled = !text;
      metaEl.textContent = meta || "";
    }

    function setLoading(loading) {
      runBtn.disabled = loading;
      runBtn.innerHTML = loading ? 'بيشتغل<span class="spinner"></span>' : "نفّذ";
      runStatus.textContent = loading ? "بستنى الرد..." : "";
    }

    var cutEl = $("cut"), continueBtn = $("continue");
    var lastTurn = null;

    function setCut(on) {
      if (!cutEl) return;
      cutEl.hidden = !on;
      if (continueBtn) continueBtn.disabled = false;
    }

    async function send() {
      clearError();
      setCut(false);
      var prompt = promptEl.value.trim();
      if (!prompt) {
        showError("اكتب أمرك الأول في الخانة اللي فوق.");
        promptEl.focus();
        return;
      }

      var providerKey = currentProvider();
      var provider = PROVIDERS[providerKey];
      var gateway = gatewayEl ? gatewayEl.value.trim() : "";
      var key = savedKey(providerKey, provider);

      if (!gateway && !key) {
        showError("مفيش " + provider.keyName + " لسه. حطه في قسم المفتاح فوق واضغط حفظ.");
        return;
      }

      var modelId = modelEl && modelEl.value ? modelEl.value : (provider.models[0] && provider.models[0].id);
      setLoading(true);

      try {
        var result = gateway
          ? await callGateway(gateway, providerKey, prompt, [])
          : await provider.call(key, modelId, [{ role: "user", content: prompt }], maxTokensFor(providerKey, modelId));

        var at = stamp();
        lastTurn = {
          prompt: prompt,
          answer: result.text,
          truncated: result.truncated,
          providerKey: providerKey,
          providerLabel: provider.label,
          modelId: modelId,
          gateway: gateway,
          key: key,
          at: at
        };
        setAnswer(result.text, at + " · " + provider.label);
        setCut(result.truncated);
        revealAnswer();
        var list = loadHistory();
        list.unshift({ at: at, model: provider.label + " · " + modelId, prompt: prompt, answer: result.text });
        saveHistory(list);
        document.dispatchEvent(new CustomEvent("core:history-changed"));
      } catch (error) {
        if (error && error.modelMissing) {
          showError("الموديل ده مش متاح (" + provider.label + ") دلوقتي. بجدّد قائمة الموديلات — اختار واحد تاني من القائمة.");
          refreshModels(providerKey);
        } else {
          showError(error && error.message ? error.message : "حصلت مشكلة. جرب تاني.");
        }
      } finally {
        setLoading(false);
      }
    }

    // كمّل: بنبعت اللي اتكتب لحد دلوقتي كأنه رد سابق، ونطلب منه يكمّل من نفس النقطة.
    async function continueAnswer() {
      if (!lastTurn) return;
      var provider = PROVIDERS[lastTurn.providerKey];
      var instruction = "كمّل من آخر نقطة وقفت عندها بالظبط، من غير مقدمات ولا إعادة للي كتبته.";
      var messages = [
        { role: "user", content: lastTurn.prompt },
        { role: "assistant", content: lastTurn.answer },
        { role: "user", content: instruction }
      ];
      clearError();
      setCut(false);
      setLoading(true);
      if (continueBtn) continueBtn.disabled = true;
      try {
        var result = lastTurn.gateway
          ? await callGateway(lastTurn.gateway, lastTurn.providerKey, instruction, messages.slice(0, 2))
          : await provider.call(lastTurn.key, lastTurn.modelId, messages, maxTokensFor(lastTurn.providerKey, lastTurn.modelId));
        // لو الرد جدول، السطر الجديد لازم يبدأ من أول سطر مش ملزوق في آخر سطر
        var lastLine = lastTurn.answer.split("\n").pop() || "";
        var joiner = lastLine.trim().charAt(0) === "|"
          ? "\n"
          : (/[\s|]$/.test(lastTurn.answer) ? "" : "\n");
        lastTurn.answer = lastTurn.answer + joiner + result.text;
        lastTurn.truncated = result.truncated;
        setAnswer(lastTurn.answer, lastTurn.at + " · " + provider.label);
        setCut(result.truncated);
        var list = loadHistory();
        if (list.length && list[0].prompt === lastTurn.prompt) {
          list[0].answer = lastTurn.answer;
          saveHistory(list);
        }
        document.dispatchEvent(new CustomEvent("core:history-changed"));
      } catch (error) {
        if (error && error.modelMissing) {
          showError("الموديل ده مش متاح (" + provider.label + ") دلوقتي. بجدّد قائمة الموديلات — اختار واحد تاني من القائمة.");
          refreshModels(lastTurn.providerKey);
        } else {
          showError(error && error.message ? error.message : "مش قادر أكمل. جرب تاني.");
        }
      } finally {
        setLoading(false);
        if (continueBtn) continueBtn.disabled = false;
      }
    }

    // البوابة (اختياري): نفس الشكل اللي الـ Worker بيفهمه
    async function callGateway(url, task, prompt, history) {
      var response;
      try {
        response = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ task: task, prompt: prompt, messages: history || [] })
        });
      } catch (networkError) {
        throw new Error("مش قادر أوصل للبوابة. راجع الرابط في الخانة المتقدمة، أو سيبها فاضية.");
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
    if (continueBtn) continueBtn.addEventListener("click", continueAnswer);
    promptEl.addEventListener("keydown", function (event) {
      if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
        event.preventDefault();
        send();
      }
    });

    copyBtn.addEventListener("click", async function () {
      var text = answerEl.textContent || "";
      if (!text) return;
      try {
        await navigator.clipboard.writeText(text);
        copyBtn.textContent = "اتنسخ ✓";
        copyBtn.classList.add("done");
      } catch (e) {
        copyBtn.textContent = "مش قادر أنسخ، حدد النص وانسخه بإيدك";
      }
      setTimeout(function () {
        copyBtn.textContent = "انسخ الجواب";
        copyBtn.classList.remove("done");
      }, 2000);
    });

    var list = loadHistory();
    if (list.length && list[0].answer) {
      setAnswer(list[0].answer, list[0].at + " · " + list[0].model);
    }
  }

  // لوحة السجل
  function initHistoryPanel() {
    var list = $("history"), clearBtn = $("clear"), clearStatus = $("clear-status");
    if (!list || !clearBtn) return;

    function render() {
      var items = loadHistory();
      list.innerHTML = "";
      if (!items.length) {
        list.appendChild(el("li", "muted", "مفيش أوامر محفوظة."));
        return;
      }
      items.forEach(function (item) {
        var li = el("li");
        li.appendChild(el("p", "q", item.at + " · " + item.model));
        var preview = item.prompt.length > 90 ? item.prompt.slice(0, 90) + "…" : item.prompt;
        li.appendChild(el("p", "a", preview));
        var one = el("button", "copy-one", "انسخ");
        one.type = "button";
        one.addEventListener("click", async function () {
          try {
            await navigator.clipboard.writeText(item.answer || "");
            one.textContent = "اتنسخ ✓";
          } catch (e) {
            one.textContent = "مش قادر أنسخ";
          }
          setTimeout(function () { one.textContent = "انسخ"; }, 2000);
        });
        li.appendChild(one);
        list.appendChild(li);
      });
    }

    clearBtn.addEventListener("click", function () {
      store.remove(STORE.history);
      var answerEl = $("answer"), copyBtn = $("copy"), metaEl = $("answer-meta");
      if (answerEl) {
        answerEl.textContent = "لسه مفيش جواب. اكتب أمرك فوق واضغط نفّذ.";
        answerEl.classList.add("empty");
      }
      if (copyBtn) copyBtn.disabled = true;
      if (metaEl) metaEl.textContent = "";
      render();
      if (clearStatus) {
        clearStatus.textContent = "اتمسح.";
        setTimeout(function () { clearStatus.textContent = ""; }, 2000);
      }
    });

    document.addEventListener("core:history-changed", render);
    render();
  }

  /* ---------- ٨) التشغيل ---------- */
  var PANELS = [
    initVersionBadge,
    initProviderPanel,
    initKeyPanel,
    initModelPanel,
    initAskPanel,
    initHistoryPanel
  ];

  dropLegacyPaidKeys();

  PANELS.forEach(function (init) {
    try { init(); } catch (error) { console.error("panel failed", error); }
  });
})();
