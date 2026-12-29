/* ============================================================
   المزوّدين — ٢٠ مزوّد ذكاء اصطناعي في كروت
   ------------------------------------------------------------
   كل كارت: الاسم · البلد · الحد المجاني بالأرقام · لينك المفتاح ·
   خانة مفتاح + حفظ · حالة · واختبار بمفتاح حقيقي (نداء واحد).
   الأرقام من صفحة كل مزوّد نفسه (اتقرت ٢٥/١٢/٢٠٢٦).
   المفاتيح بتتخزن على جهاز المستخدم بس.
   ============================================================ */

(function () {
  "use strict";

  var B = window.CoreBridge;
  if (!B) return;

  var $ = B.$;
  var store = B.store;

  var KEY_PREFIX = "core.prov.key.";

  var LIST = [
    { id: "gemini", name: "Google Gemini", country: "أمريكا", flag: "", free: "٣٠ طلب/دقيقة · ١٠٠٬٠٠٠ توكن/دقيقة · ٣٠٠ طلب/يوم", src: "ai.google.dev/gemini-api/docs/rate-limits", keys: "https://aistudio.google.com/apikey" },
    { id: "cloudflare", name: "Cloudflare Workers AI", country: "أمريكا", flag: "", free: "١٠٬٠٠٠ Neuron في اليوم", src: "developers.cloudflare.com/workers-ai/platform/pricing", keys: "https://dash.cloudflare.com/profile/api-tokens" },
    { id: "cohere", name: "Cohere", country: "أمريكا", flag: "", free: "١٠٠٠ استدعاء/شهر (تجريبي)", src: "docs.cohere.com/docs/rate-limits", keys: "https://dashboard.cohere.com/api-keys" },
    { id: "openai", name: "OpenAI", country: "أمريكا", flag: "", free: "١٠٠ دولار/شهر — لدول محددة (مش مصر)", src: "platform.openai.com/docs/guides/rate-limits", keys: "https://platform.openai.com/api-keys" },
    { id: "anthropic", name: "Anthropic (Claude)", country: "أمريكا", flag: "", free: "مفيش حصة مجانية معلنة", src: "docs.anthropic.com/en/api/rate-limits", keys: "https://console.anthropic.com/settings/keys" },
    { id: "groq", name: "Groq", country: "أمريكا", flag: "", free: "حدود لكل موديل — مفيش رقم عام منشور", src: "console.groq.com/docs/rate-limits", keys: "https://console.groq.com/keys" },
    { id: "together", name: "Together AI", country: "أمريكا", flag: "", free: "موديلات مجانية (مفيش حصة يومية معلنة)", src: "together.ai/pricing", keys: "https://api.together.ai/settings/api-keys" },
    { id: "fireworks", name: "Fireworks", country: "أمريكا", flag: "", free: "رصيد مقدمًا + عرض مجاني لحد ٧ يناير", src: "fireworks.ai/pricing", keys: "https://fireworks.ai/settings/api-keys" },
    { id: "perplexity", name: "Perplexity", country: "أمريكا", flag: "", free: "مفيش حصة مجانية معلنة", src: "docs.perplexity.ai/getting-started/rate-limits", keys: "https://www.perplexity.ai/settings/api" },
    { id: "xai", name: "xAI (Grok)", country: "أمريكا", flag: "", free: "مفيش حصة مجانية معلنة", src: "docs.x.ai/docs/models", keys: "https://console.x.ai" },

    { id: "zai", name: "Zhipu / Z.ai (GLM)", country: "الصين", flag: "", free: "GLM-5.4 · 5.3 · Flash مجانية لفترة محدودة", src: "docs.z.ai/guides/overview/pricing", keys: "https://z.ai/manage-apikey/apikey-list" },
    { id: "deepseek", name: "DeepSeek", country: "الصين", flag: "", free: "مفيش مجاني — تزامن ٢٥٠٠ (flash) / ٥٠٠ (pro)", src: "api-docs.deepseek.com/quick_start/rate_limit", keys: "https://platform.deepseek.com/api_keys" },
    { id: "moonshot", name: "Moonshot Kimi", country: "الصين", flag: "", free: "ملفات مجانية مؤقتًا · الشات مدفوع", src: "platform.moonshot.ai/docs/pricing/chat", keys: "https://platform.moonshot.ai/console/api-keys" },
    { id: "alibaba", name: "Alibaba Model Studio", country: "الصين", flag: "", free: "حدود RPM/TPM لكل موديل — مفيش حصة معلنة", src: "help.aliyun.com/en/model-studio/rate-limit", keys: "https://bailian.console.aliyun.com" },
    { id: "doubao", name: "ByteDance Doubao", country: "الصين", flag: "", free: "توليد صور مجاني: Seedream 5.0-flash و4.0", src: "volcengine.com/docs/82379/1099320", keys: "https://console.volcengine.com/ark" },
    { id: "siliconflow", name: "SiliconFlow", country: "الصين", flag: "", free: "موديلات مجانية مدرجة في الأسعار", src: "siliconflow.cn/pricing", keys: "https://cloud.siliconflow.cn/account/ak" },
    { id: "hunyuan", name: "Tencent Hunyuan", country: "الصين", flag: "", free: "١٬٠٠٠٬٠٠٠ توكن مرة واحدة (سنة صلاحية)", src: "cloud.tencent.com/document/product/1729/97731", keys: "https://console.cloud.tencent.com/hunyuan" },
    { id: "minimax", name: "MiniMax", country: "الصين", flag: "", free: "مفيش حصة مجانية معلنة", src: "platform.minimaxi.com/document/Price", keys: "https://platform.minimaxi.com/user-center/basic-information/interface-key" },
    { id: "baidu", name: "Baidu Qianfan (Wenxin)", country: "الصين", flag: "", free: "مفيش حصة مجانية معلنة", src: "cloud.baidu.com/doc/WENXINWORKSHOP", keys: "https://console.bce.baidu.com/qianfan" },
    { id: "yi", name: "01.AI (Yi)", country: "الصين", flag: "", free: "مفيش حصة مجانية معلنة", src: "platform.01.ai/docs", keys: "https://platform.01.ai/apikeys" }
  ];

  function arNum(value) {
    return String(value).replace(/[0-9]/g, function (d) { return "٠١٢٣٤٥٦٧٨٩"[Number(d)]; });
  }

  // المفتاح اللي بيتحفظ هنا هو نفسه اللي المحادثة والوكيل بيستخدموه
  var SHARED = {
    gemini: "core.key.google",
    groq: "core.key.groq",
    openrouter: "core.key.openrouter",
    deepseek: "core.key.deepseek",
    anthropic: "core.key.anthropic",
    zai: "core.key.zai",
    cerebras: "core.key.cerebras",
    cloudflare: "core.cf.token"
  };

  function keyOf(id) {
    try {
      var shared = SHARED[id];
      if (shared) {
        var v = store.get(shared, "");
        if (v) return String(v);
      }
      return String(store.get(KEY_PREFIX + id, "") || "");
    } catch (e) { return ""; }
  }

  function setKey(id, value) {
    try {
      var shared = SHARED[id];
      if (shared) store.set(shared, value);
      if (!value) { store.remove(KEY_PREFIX + id); return; }
      store.set(KEY_PREFIX + id, value);
    } catch (e) {}
  }

  // اختبار حقيقي لكل مزوّد عنده endpoint معروف (نداء واحد)
  async function testProvider(id, key) {
    if (!key) return { ok: false, note: "مفيش مفتاح محفوظ." };
    /* كل اختبار مفتاح بمهلة: اختبار معلّق = زر «اختبر» بيلف للأبد */
    var tctl = (typeof AbortController === "function") ? new AbortController() : null;
    var ttimer = tctl ? setTimeout(function () { try { tctl.abort(); } catch (e) {} }, 12000) : 0;
    var tsig = tctl ? tctl.signal : undefined;
    try {
      if (id === "gemini") {
        var g = await fetch("https://generativelanguage.googleapis.com/v1beta/models?key=" + encodeURIComponent(key), { signal: tsig });
        return { ok: g.ok, status: g.status, note: g.ok ? "المفتاح شغال " : ("جوجل رفضت المفتاح (" + g.status + ")") };
      }
      if (id === "groq" || id === "together" || id === "openai" || id === "perplexity" || id === "xai" || id === "deepseek") {
        var urls = {
          groq: "https://api.groq.com/openai/v1/models",
          together: "https://api.together.xyz/v1/models",
          openai: "https://api.openai.com/v1/models",
          perplexity: "https://api.perplexity.ai/models",
          xai: "https://api.x.ai/v1/models",
          deepseek: "https://api.deepseek.com/models"
        };
        var r = await fetch(urls[id], { headers: { Authorization: "Bearer " + key }, signal: tsig });
        return { ok: r.ok, status: r.status, note: r.ok ? "المفتاح شغال " : ("المزوّد رفض المفتاح (" + r.status + ")") };
      }
      if (id === "anthropic") {
        var a = await fetch("https://api.anthropic.com/v1/models", { headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "anthropic-dangerous-direct-browser-access": "true" }, signal: tsig });
        return { ok: a.ok, status: a.status, note: a.ok ? "المفتاح شغال " : ("المزوّد رفض المفتاح (" + a.status + ")") };
      }
      if (id === "cohere") {
        var c = await fetch("https://api.cohere.com/v1/models", { headers: { Authorization: "Bearer " + key }, signal: tsig });
        return { ok: c.ok, status: c.status, note: c.ok ? "المفتاح شغال " : ("المزوّد رفض المفتاح (" + c.status + ")") };
      }
      return { ok: false, note: "الاختبار التلقائي لسه مش متاح للمزوّد ده — المفتاح بيتحفظ ويتستخدم عادي." };
    } catch (error) {
      if (error && error.name === "AbortError") return { ok: false, note: "الاختبار خد أكتر من ١٢ ثانية ووقفناه — المزوّد مش بيرد." };
      return { ok: false, note: "الاختبار مش قادر يوصل (" + ((error && error.message) || "شبكة") + ") — ممكن المتصفح يمنع الطلب (CORS)." };
    } finally { if (ttimer) clearTimeout(ttimer); }
  }

  function statusOf(id, key) {
    if (!key) return { text: "مستني مفتاح", cls: "prov-wait" };
    var tested = "";
    try { tested = String(store.get(KEY_PREFIX + id + ".ok", "") || ""); } catch (e) { tested = ""; }
    if (tested === "1") return { text: "شغال ", cls: "prov-ok" };
    if (tested === "0") return { text: "محتاج شحن أو المفتاح مرفوض", cls: "prov-bad" };
    return { text: "مفتاح محفوظ", cls: "prov-saved" };
  }

  function init() {
    var wrap = $("prov-grid");
    if (!wrap) return;
    var countEl = $("prov-count");

    function render() {
      wrap.innerHTML = "";
      var saved = 0;
      LIST.forEach(function (p) {
        var key = keyOf(p.id);
        if (key) saved += 1;
        var st = statusOf(p.id, key);

        var card = document.createElement("div");
        card.className = "prov-card";

        var head = document.createElement("div");
        head.className = "prov-head";
        var title = document.createElement("strong");
        title.textContent = p.name;
        var status = document.createElement("span");
        status.className = "prov-status " + st.cls;
        status.textContent = st.text;
        head.appendChild(title);
        head.appendChild(status);

        var country = document.createElement("span");
        country.className = "prov-country";
        country.textContent = p.country;

        var free = document.createElement("p");
        free.className = "prov-free";
        free.textContent = "المجاني: " + p.free;

        var src = document.createElement("p");
        src.className = "prov-src";
        var srcLink = document.createElement("a");
        srcLink.href = "https://" + p.src;
        srcLink.target = "_blank";
        srcLink.rel = "noopener";
        srcLink.textContent = p.src;
        src.appendChild(document.createTextNode("المصدر: "));
        src.appendChild(srcLink);

        var row = document.createElement("div");
        row.className = "prov-row";
        var input = document.createElement("input");
        input.type = "password";
        input.placeholder = "حط المفتاح هنا";
        input.autocomplete = "off";
        input.value = key;
        var saveBtn = document.createElement("button");
        saveBtn.type = "button";
        saveBtn.className = "mini";
        saveBtn.textContent = "احفظ";
        var testBtn = document.createElement("button");
        testBtn.type = "button";
        testBtn.className = "mini";
        testBtn.textContent = "اختبر";
        var keysLink = document.createElement("a");
        keysLink.className = "mini prov-keylink";
        keysLink.href = p.keys;
        keysLink.target = "_blank";
        keysLink.rel = "noopener";
        keysLink.textContent = "مكان المفتاح ↗";

        row.appendChild(input);
        row.appendChild(saveBtn);
        row.appendChild(testBtn);

        var note = document.createElement("p");
        note.className = "prov-note";

        saveBtn.addEventListener("click", function () {
          setKey(p.id, input.value.trim());
          note.textContent = input.value.trim() ? "اتحفظ على جهازك " : "اتمسح ";
          note.className = "prov-note ok";
          render();
        });

        testBtn.addEventListener("click", async function () {
          var k = input.value.trim() || keyOf(p.id);
          testBtn.disabled = true;
          note.textContent = "بختبر…";
          note.className = "prov-note";
          var res = await testProvider(p.id, k);
          try { store.set(KEY_PREFIX + p.id + ".ok", res.ok ? "1" : (res.status ? "0" : "")); } catch (e) {}
          note.textContent = res.note || "";
          note.className = "prov-note " + (res.ok ? "ok" : "bad");
          testBtn.disabled = false;
          render();
        });

        head.appendChild(country);
        card.appendChild(head);
        card.appendChild(free);
        card.appendChild(src);
        card.appendChild(row);
        card.appendChild(keysLink);
        card.appendChild(note);
        wrap.appendChild(card);
      });
      if (countEl) countEl.textContent = arNum(saved) + " من " + arNum(LIST.length) + " مزوّد عندهم مفتاح محفوظ";
    }

    render();
  }

  window.CoreProviders = { init: init, list: LIST };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", function () { try { init(); } catch (e) { console.error("providers init failed", e); } });
  } else {
    try { init(); } catch (e) { console.error("providers init failed", e); }
  }
})();
