/* ============================================================
   مستر يوسف — العقل (v3.65.0)
   ------------------------------------------------------------
   حاجتين بس، ومفيش أي شبكة هنا:
   ١) كشف المزوّد من شكل المفتاح أول ما يلزقه، بدل ما يختار من قائمة.
   ٢) بطاقة «العقل»: مين بيرد، مجاني ولا مدفوع، الحدود المجانية بالأرقام،
      وإيه اللي بيشتغل من غير مفتاح خالص.
   المفتاح بيتحفظ في المتصفح على جهازه بس — الملف ده مش بيبعت حاجة لأي مكان.
   ============================================================ */
(function () {
  "use strict";

  var PROVIDER_STORE = "core.provider";

  // شكل المفتاح بيقول هو بتاع مين — الأنماط دي من توثيق كل مزوّد.
  var SHAPES = [
    {
      id: "openrouter_free",
      label: "OpenRouter",
      test: /^sk-or-/i,
      note: "الموديلات اللي آخر اسمها :free مجانية، والمدفوع منها محتاج رصيد في حسابك."
    },
    { id: "groq", label: "Groq", test: /^gsk_/i, note: "مزوّد مجاني: مفتاح من عندهم، من غير أي دفع." },
    { id: "google", label: "Google Gemini", test: /^AIza/i, note: "مزوّد مجاني بحد استخدام يومي." },
    { id: "anthropic", label: "Anthropic (Claude)", test: /^sk-ant-/i, note: "بمفتاحك، والاستخدام بيتحسب على حسابك عندهم." },
    { id: "deepseek", label: "DeepSeek", test: /^sk-[A-Za-z0-9_-]{16,}$/, note: "بمفتاحك، والاستخدام بيتحسب على حسابك عندهم." }
  ];

  var CAPS = {
    openrouter_free: [
      "المجاني على OpenRouter: ٢٠ طلب في الدقيقة، و٥٠ طلب في اليوم.",
      "لو شحنت ١٠ دولار مرة واحدة، الحد اليومي بيرتفع لـ١٠٠٠ طلب — والشحن اختياري ومش مطلوب.",
      "أي موديل مش آخر اسمه :free بيتحسب بالفلوس، فخليه دايمًا على المجاني."
    ],
    groq: [
      "Groq مجاني بحدود طلبات في الدقيقة واليوم بتتغير من وقت لوقت.",
      "لو خلص الحد، الرد بيوقف لحد ما يتجدد — مفيش أي دفع أوتوماتيك."
    ],
    google: [
      "Gemini مجاني بحد استخدام يومي معلن على صفحتهم.",
      "لو خلص الحد، بيتقالك plainly إنه خلص — من غير أي دفع."
    ],
    anthropic: ["بمفتاحك: كل طلب بيتحسب على رصيد حسابك عند Anthropic."],
    deepseek: ["بمفتاحك: كل طلب بيتحسب على رصيد حسابك عند DeepSeek."]
  };

  function $(id) { return document.getElementById(id); }

  // بنقرا من نفس مخزن التطبيق لو موجود، وإلا من المتصفح مباشرة
  function storeGet(name, fallback) {
    try {
      if (window.CoreBridge && window.CoreBridge.store) return window.CoreBridge.store.get(name, fallback);
      var raw = localStorage.getItem(name);
      return raw == null ? fallback : raw;
    } catch (error) { return fallback; }
  }

  function readProvider() { return storeGet(PROVIDER_STORE, "") || ""; }

  function providerLabel(id) {
    if (id === "openrouter_free") return "OpenRouter — مجاني";
    if (id === "openrouter") return "OpenRouter — مدفوع";
    if (id === "groq") return "Groq";
    if (id === "google") return "Google Gemini";
    if (id === "anthropic") return "Anthropic (Claude)";
    if (id === "deepseek") return "DeepSeek";
    return id || "لسه مفيش";
  }

  function isFree(id) { return id === "groq" || id === "google" || id === "openrouter_free"; }

  // بيرجّع المزوّد اللي شكل المفتاح بيقول عليه، أو null لو الشكل مش معروف
  function detect(key) {
    var value = String(key || "").trim();
    if (value.length < 8) return null;
    for (var i = 0; i < SHAPES.length; i++) {
      if (SHAPES[i].test.test(value)) {
        return { id: SHAPES[i].id, label: SHAPES[i].label, note: SHAPES[i].note };
      }
    }
    return null;
  }

  function setStatus(text, tone) {
    var el = $("brain-detect");
    if (!el) return;
    el.textContent = text || "";
    el.hidden = !text;
    el.className = "hint" + (tone ? " " + tone : "");
  }

  function refreshCard() {
    // لو مفيش مزوّد محفوظ، بنعرض اللي القائمة مختاراه فعلاً (التطبيق بيبدأ بمزوّد افتراضي)
    var selectEl = $("provider");
    var provider = readProvider() || (selectEl && selectEl.value) || "";
    var who = $("brain-who"), capsEl = $("brain-caps"), stateEl = $("brain-state");
    var hasKey = false;
    try {
      var stores = {
        groq: "core.key.groq",
        google: "core.key.google",
        deepseek: "core.key.deepseek",
        anthropic: "core.key.anthropic",
        openrouter_free: "core.key.openrouter_free",
        openrouter: "core.key.openrouter_paid"
      };
      hasKey = !!(provider && stores[provider] && storeGet(stores[provider], ""));
    } catch (error) { hasKey = false; }

    if (who) {
      who.textContent = provider
        ? "بيرد عليك: " + providerLabel(provider) + (hasKey ? " ✓" : " — من غير مفتاح محفوظ")
        : "لسه مختارش مزوّد.";
    }
    if (stateEl) {
      if (!hasKey) {
        stateEl.textContent = "من غير مفتاح: المساعد الصوتي بيفهم الأوامر الجاهزة على الجهاز، والفهم الحر (أي كلام) محتاج مفتاح مجاني — مش مدفوع.";
        stateEl.hidden = false;
      } else if (isFree(provider)) {
        stateEl.textContent = "شغال على مزوّد مجاني — مفيش أي فلوس بتتحسب.";
        stateEl.hidden = false;
      } else {
        stateEl.textContent = "شغال بمفتاحك على مزوّد مدفوع — الاستخدام بيتحسب على حسابك عندهم، مش من هنا.";
        stateEl.hidden = false;
      }
    }
    if (capsEl) {
      var lines = CAPS[provider] || [
        "اختار مزوّد ومفتاح عشان تعرف الحدود بالظبط.",
        "مفيش أي حاجة في اللوحة بتدفع فلوس لوحدها."
      ];
      capsEl.innerHTML = "";
      lines.forEach(function (line) {
        var li = document.createElement("li");
        li.textContent = line;
        capsEl.appendChild(li);
      });
    }
  }

  function bindKeyDetection() {
    var input = $("key");
    if (!input || input.dataset.brainBound === "1") return;
    input.dataset.brainBound = "1";
    input.addEventListener("input", function () {
      var found = detect(input.value);
      if (!found) {
        if (String(input.value).trim().length >= 8) {
          setStatus("شكل المفتاح ده مش معروف — اختار المزوّد بنفسك من فوق.", "warn-line");
        } else {
          setStatus("", "");
        }
        return;
      }
      var select = $("provider");
      if (select && select.value !== found.id) {
        select.value = found.id;
        select.dispatchEvent(new Event("change", { bubbles: true }));
      }
      setStatus("ده مفتاح " + found.label + " — اخترته لك تلقائيًا. " + found.note, "pt-ok");
      refreshCard();
    });
  }

  function init() {
    bindKeyDetection();
    refreshCard();
    var select = $("provider");
    if (select && !select.dataset.brainWatch) {
      select.dataset.brainWatch = "1";
      select.addEventListener("change", function () { setTimeout(refreshCard, 0); });
    }
    var save = $("save-key"), clear = $("clear-key");
    if (save && !save.dataset.brainWatch) {
      save.dataset.brainWatch = "1";
      save.addEventListener("click", function () { setTimeout(refreshCard, 60); });
    }
    if (clear && !clear.dataset.brainWatch) {
      clear.dataset.brainWatch = "1";
      clear.addEventListener("click", function () { setTimeout(refreshCard, 60); });
    }
  }

  window.CoreBrain = { init: init, detect: detect, refresh: refreshCard, isFree: isFree };

  // الملف بيتحمّل بعد app.js، فبنجهّز نفسنا بنفسنا برضه (الربط محمي من التكرار)
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    setTimeout(init, 0);
  }
})();
