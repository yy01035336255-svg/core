/* ============================================================
   مستر يوسف — لوحة التحكم
   ملف المنطق الوحيد. مفيش مكتبات ولا بناء.

   عايز تضيف لوحة جديدة؟ تلات خطوات وبس:
     ١) في index.html: انسخ <section class="card" id="panel-x" data-panel="x">
     ٢) في assets/styles.css: ضيف بلوك تحت قسم (٦) اسمه #panel-x
     ٣) هنا: اكتب initX() تحت، وضيفها في آخر الملف جوه PANELS
   ============================================================ */

(function () {
  "use strict";

  /* ---------- ١) الإعدادات ---------- */

  // رقم الإصدار: المكان الوحيد في المشروع. غيّره هنا وبس، والبيدج بياخده أوتوماتيك.
  var APP_VERSION = "1.0";
  var APP_VERSION_LABEL = "الإصدار الأول";

  var MODELS = {
    auto: { id: "anthropic/claude-sonnet-4.5", label: "تلقائي" },
    deepseek: { id: "deepseek/deepseek-chat", label: "DeepSeek — رخيص وسريع" },
    claude: { id: "anthropic/claude-sonnet-4.5", label: "Claude — الأفضل للواجهات" },
    kimi: { id: "moonshotai/kimi-k2", label: "Kimi — للتحليل" }
  };

  // نوع المهمة اللي بيتبعت للبوابة (لو استخدمت بوابة)
  var TASK = { auto: "default", deepseek: "small", claude: "ui", kimi: "analysis" };

  var SYSTEM = "أنت مساعد دقيق. رد بالعربي الواضح، وبكود كامل جاهز للتشغيل لما الكود مطلوب.";
  var OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions";
  var MAX_HISTORY = 20;
  var STORE = { key: "core.key", history: "core.history" };

  /* ---------- ٢) التخزين (في المتصفح بس) ---------- */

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

  function loadHistory() {
    try {
      var parsed = JSON.parse(store.get(STORE.history, "[]"));
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) { return []; }
  }

  function saveHistory(list) {
    store.set(STORE.history, JSON.stringify(list.slice(0, MAX_HISTORY)));
  }

  /* ---------- ٣) نداء الموديل ---------- */

  function friendlyError(status) {
    if (status === 401 || status === 403) {
      return "المفتاح مش مقبول. راجع إنك نسخته كامل من openrouter.ai/keys وحطيته هنا تاني.";
    }
    if (status === 402) {
      return "الرصيد خلص أو السقف اللي حددته للمفتاح اتعداه. افتح openrouter.ai/credits واشحن أو ارفع السقف.";
    }
    if (status === 429) {
      return "طلبات كتير في وقت قصير. استنى شوية صغيرة وجرب تاني.";
    }
    if (status === 404) {
      return "الموديل ده مش متاح دلوقتي على حسابك. جرب «تلقائي».";
    }
    if (status >= 500) {
      return "خدمة الموديل مش متاحة دلوقتي. جرب تاني بعد شوية.";
    }
    return "حصلت مشكلة مش متوقعة (كود " + status + "). جرب تاني، ولو فضلت، غيّر الموديل.";
  }

  async function callOpenRouter(key, model, prompt) {
    var response;
    try {
      response = await fetch(OPENROUTER_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": "Bearer " + key },
        body: JSON.stringify({
          model: model,
          messages: [
            { role: "system", content: SYSTEM },
            { role: "user", content: prompt }
          ],
          max_tokens: 2000,
          temperature: 0.2
        })
      });
    } catch (networkError) {
      throw new Error("مفيش اتصال بالإنترنت، أو المتصفح منع الطلب. راجع الاتصال وجرب تاني.");
    }
    if (!response.ok) {
      throw new Error(friendlyError(response.status));
    }
    var data = await response.json();
    var answer = data && data.choices && data.choices[0] && data.choices[0].message
      ? String(data.choices[0].message.content || "").trim()
      : "";
    if (!answer) throw new Error("الرد وصل فاضي. جرب تاني أو غيّر الموديل.");
    return answer;
  }

  async function callGateway(url, task, prompt) {
    var response;
    try {
      response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ task: task, prompt: prompt })
      });
    } catch (networkError) {
      throw new Error("مش قادر أوصل للبوابة. راجع الرابط في الخانة المتقدمة، أو سيبها فاضية عشان تكلم OpenRouter مباشرة.");
    }
    var data = null;
    try { data = await response.json(); } catch (e) {}
    if (!response.ok || !data || data.ok === false) {
      var message = data && data.error ? String(data.error) : friendlyError(response.status);
      throw new Error("البوابة ردت: " + message);
    }
    if (!data.answer) throw new Error("البوابة ردت من غير جواب. جرب تاني.");
    return String(data.answer);
  }

  /* ---------- ٤) أدوات صغيرة للواجهة ---------- */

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

  /* ---------- ٥) اللوحات ---------- */

  // لوحة الهيدر: بيدج الإصدار
  function initVersionBadge() {
    var badge = $("version-badge");
    if (badge) badge.textContent = APP_VERSION_LABEL + " · v" + APP_VERSION;
  }

  // لوحة ١: المفتاح
  function initKeyPanel() {
    var input = $("key"), save = $("save-key"), status = $("key-status");
    if (!input || !save || !status) return;

    function refresh() {
      var key = store.get(STORE.key, "");
      if (key) {
        status.textContent = "فيه مفتاح محفوظ في المتصفح ده (" + key.slice(0, 8) + "…).";
        status.className = "status ok";
      } else {
        status.textContent = "لسه مفيش مفتاح محفوظ.";
        status.className = "status";
      }
    }

    save.addEventListener("click", function () {
      var value = input.value.trim();
      if (!value) {
        store.remove(STORE.key);
        refresh();
        return;
      }
      if (!store.set(STORE.key, value)) {
        status.textContent = "المتصفح مش سامح بالحفظ. جرّب من غير وضع التصفح المتخفي.";
        status.className = "status bad";
        return;
      }
      input.value = "";
      refresh();
    });

    refresh();
  }

  // لوحة ٣: الموديل
  function initModelPanel() {
    var select = $("model"), hint = $("model-hint");
    if (!select || !hint) return;

    function refresh() {
      var chosen = MODELS[select.value] || MODELS.auto;
      hint.textContent = "هيرد عليك: " + chosen.label + " — " + chosen.id;
    }

    select.addEventListener("change", refresh);
    refresh();
  }

  // لوحة ٤ + ٢: الأمر والجواب (بيشتغلوا مع بعض)
  function initAskPanel() {
    var promptEl = $("prompt"), runBtn = $("run"), runStatus = $("run-status");
    var answerEl = $("answer"), errorEl = $("error"), copyBtn = $("copy"), metaEl = $("answer-meta");
    var modelEl = $("model"), gatewayEl = $("gateway");
    if (!promptEl || !runBtn || !answerEl) return;

    function showError(message) {
      errorEl.textContent = message;
      errorEl.hidden = false;
    }

    function clearError() {
      errorEl.hidden = true;
      errorEl.textContent = "";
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

    async function send() {
      clearError();
      var prompt = promptEl.value.trim();
      if (!prompt) {
        showError("اكتب أمرك الأول في الخانة اللي فوق.");
        promptEl.focus();
        return;
      }

      var gateway = gatewayEl ? gatewayEl.value.trim() : "";
      var key = store.get(STORE.key, "");
      if (!gateway && !key) {
        showError("مفيش مفتاح لسه. الصق مفتاح OpenRouter في القسم الأول واضغط حفظ.");
        return;
      }

      var chosen = MODELS[modelEl.value] || MODELS.auto;
      setLoading(true);

      try {
        var answer = gateway
          ? await callGateway(gateway, TASK[modelEl.value] || "default", prompt)
          : await callOpenRouter(key, chosen.id, prompt);

        var at = stamp();
        setAnswer(answer, at + " · " + chosen.label);
        var list = loadHistory();
        list.unshift({ at: at, model: chosen.label, prompt: prompt, answer: answer });
        saveHistory(list);
        document.dispatchEvent(new CustomEvent("core:history-changed"));
      } catch (error) {
        showError(error && error.message ? error.message : "حصلت مشكلة. جرب تاني.");
      } finally {
        setLoading(false);
      }
    }

    runBtn.addEventListener("click", send);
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
      } catch (e) {
        copyBtn.textContent = "مش قادر أنسخ، حدد النص وانسخه بإيدك";
      }
      setTimeout(function () { copyBtn.textContent = "انسخ الجواب"; }, 2000);
    });

    // استرجاع آخر جواب بعد إعادة تحميل الصفحة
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

  /* ---------- ٦) التشغيل ---------- */
  // ضيف أي لوحة جديدة هنا، بالترتيب اللي عايزه.
  var PANELS = [
    initVersionBadge,
    initKeyPanel,
    initModelPanel,
    initAskPanel,
    initHistoryPanel
  ];

  PANELS.forEach(function (init) {
    try { init(); } catch (error) { console.error("panel failed", error); }
  });
})();
