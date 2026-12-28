/* ============================================================
   مستر يوسف — «أضف أداة» (v3.99.3)
   ------------------------------------------------------------
   بيلزق رابط المزوّد بس، والتطبيق بيجيب الاسم والشعار لوحده.
   هو بيحط المفتاح ويكتب «تستخدمها امتى» — والأداة تبقى جاهزة
   لعقل الموديل يناديها لما كلامه يطلبها.

   القواعد الثابتة هنا (ومكتوبة على كل كارت):
   - المفتاح بيتبعت لدومين الأداة اللي هو كتبه بس.
   - مفيش تخمين مزوّد من شكل المفتاح، ومفيش مفتاح بيتجرب على مزوّد تاني.
   - أداة مشهورة = الـendpoint بتاعها معروف ومثبّت في الكود، مش من كلام المستخدم.
   - أداة عادية = الـendpoint لازم يفضل على نفس دومين الرابط.
   - مفيش أي نداء من غير كلامه: الأداة بتتنادى بس لما هو يطلب حاجة هي بتعملها.
   ============================================================ */

(function () {
  "use strict";

  var B = window.CoreBridge;
  if (!B) return;

  var $ = B.$;
  var store = B.store;

  var LIST_KEY = "core.tools.v1";
  var KEY_PREFIX = "core.key.tool.";
  var PAID_KEY = "core.tools.paid";
  var MAX_TOOLS = 20;

  /* ---------- المشهورون: بيتعرفوا من الدومين، والـendpoint مثبّت هنا ---------- */
  var KNOWN = [
    {
      id: "groq", label: "Groq", shape: "openai", model: "llama-3.3-70b-versatile",
      hosts: ["groq.com"], endpoint: "https://api.groq.com/openai/v1/chat/completions",
      free: true, keysUrl: "https://console.groq.com/keys"
    },
    {
      id: "google", label: "Gemini", shape: "gemini", model: "gemini-flash-lite-latest",
      hosts: ["aistudio.google.com", "ai.google.dev", "makersuite.google.com", "generativelanguage.googleapis.com"],
      endpoint: "https://generativelanguage.googleapis.com/v1beta/models/",
      free: true, keysUrl: "https://aistudio.google.com/apikey"
    },
    {
      id: "openrouter", label: "OpenRouter", shape: "openai", model: "meta-llama/llama-3.3-70b-instruct:free",
      hosts: ["openrouter.ai"], endpoint: "https://openrouter.ai/api/v1/chat/completions",
      free: true, keysUrl: "https://openrouter.ai/keys"
    },
    {
      id: "openai", label: "OpenAI", shape: "openai", model: "gpt-4o-mini",
      hosts: ["openai.com"], endpoint: "https://api.openai.com/v1/chat/completions",
      free: false, keysUrl: "https://platform.openai.com/api-keys"
    },
    {
      id: "deepseek", label: "DeepSeek", shape: "openai", model: "deepseek-chat",
      hosts: ["deepseek.com"], endpoint: "https://api.deepseek.com/chat/completions",
      free: false, keysUrl: "https://platform.deepseek.com/api_keys"
    },
    {
      id: "anthropic", label: "Claude", shape: "anthropic", model: "claude-3-5-haiku-latest",
      hosts: ["anthropic.com"], endpoint: "https://api.anthropic.com/v1/messages",
      free: false, keysUrl: "https://console.anthropic.com/settings/keys"
    }
  ];

  var SUFFIXES = ["co.uk", "com.eg", "net.eg", "org.eg", "co.il", "com.au", "com.br", "co.jp", "co.nz", "com.tr", "com.sa", "co.za", "com.ua", "com.mx"];

  /* ---------- أدوات نصية ---------- */
  function text(value, max) {
    return String(value == null ? "" : value).replace(/\s+/g, " ").trim().slice(0, max || 120);
  }

  function hostOf(url) {
    try {
      var parsed = new URL(String(url));
      return String(parsed.hostname || "").toLowerCase().replace(/^www\./, "");
    } catch (error) { return ""; }
  }

  function normalizeLink(raw) {
    var value = text(raw, 400);
    if (!value) return "";
    if (!/^https?:\/\//i.test(value)) value = "https://" + value;
    try {
      var parsed = new URL(value);
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return "";
      if (!parsed.hostname || parsed.hostname.indexOf(".") === -1) return "";
      return parsed.href;
    } catch (error) { return ""; }
  }

  function rootDomain(host) {
    var value = String(host || "").toLowerCase().replace(/^www\./, "");
    if (!value) return "";
    var parts = value.split(".");
    if (parts.length <= 2) return value;
    if (SUFFIXES.indexOf(parts.slice(-2).join(".")) > -1) return parts.slice(-3).join(".");
    return parts.slice(-2).join(".");
  }

  function sameSite(a, b) {
    var ra = rootDomain(hostOf(a));
    var rb = rootDomain(hostOf(b));
    return !!ra && ra === rb;
  }

  function prettyName(host) {
    var value = String(host || "").toLowerCase().replace(/^www\./, "");
    if (!value) return "";
    var parts = value.split(".");
    var core = parts.length > 1 ? parts[parts.length - 2] : parts[0];
    // عنوان IP أو دومين بأرقام: بناخد العنوان كله بدل رقم لوحده
    if (!core || /^\d+$/.test(core)) return value;
    return core.charAt(0).toUpperCase() + core.slice(1);
  }

  function knownFor(link) {
    var host = hostOf(link);
    if (!host) return null;
    for (var i = 0; i < KNOWN.length; i++) {
      var entry = KNOWN[i];
      var hosts = entry.hosts.concat([hostOf(entry.endpoint)]);
      for (var j = 0; j < hosts.length; j++) {
        var h = hosts[j];
        if (!h) continue;
        if (host === h || host.slice(-(h.length + 1)) === "." + h) return entry;
      }
    }
    return null;
  }

  /* ---------- التخزين: البيانات في لستة، والمفتاح لوحده ---------- */
  function readList() {
    try {
      var raw = store.get(LIST_KEY, "");
      var parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (error) { return []; }
  }

  function writeList(list) { store.set(LIST_KEY, JSON.stringify(list.slice(0, MAX_TOOLS))); }

  function keyOf(id) { return String(store.get(KEY_PREFIX + id, "") || ""); }
  function setKey(id, key) {
    if (key) store.set(KEY_PREFIX + id, String(key).trim());
    else store.remove(KEY_PREFIX + id);
  }

  function find(id) {
    var wanted = text(id, 60);
    if (!wanted) return null;
    return readList().filter(function (row) { return row.id === wanted; })[0] || null;
  }

  function findByName(name) {
    var wanted = text(name, 60).toLowerCase();
    if (!wanted) return null;
    return readList().filter(function (row) {
      return String(row.id).toLowerCase() === wanted || text(row.name).toLowerCase() === wanted;
    })[0] || null;
  }

  /* ---------- قاعدة المفتاح ---------- */
  function endpointOf(tool) {
    return text(tool && tool.endpoint, 400) || text(tool && tool.link, 400);
  }

  function keyHost(tool) { return hostOf(endpointOf(tool)); }

  function ruleLine(tool) {
    var host = keyHost(tool);
    if (!host) return "المفتاح مش هيتبعت لأي مكان لحد ما الرابط يبقى صحيح.";
    return "🔒 المفتاح عمره ما يخرج من " + host + " — مش بيتبعت لدومين تاني ولا بيتجرب على مزوّد غيره.";
  }

  function mask(key) {
    var value = String(key || "");
    if (!value) return "من غير مفتاح";
    if (value.length <= 8) return "****";
    return "****" + value.slice(-4);
  }

  /* ---------- المدفوع: مقفول افتراضيًا ---------- */
  function allowPaid() { return store.get(PAID_KEY, "0") === "1"; }

  function setAllowPaid(on) {
    store.set(PAID_KEY, on ? "1" : "0");
    renderPaidSwitch();
    render();
    document.dispatchEvent(new CustomEvent("core:tools-changed", { detail: { paid: on } }));
  }

  // المدفوع = مزوّد مشهور معروف إنه بفلوس، أو أداة عادية مش مأشّر عليها إنها مجانية
  function isPaid(tool) {
    if (!tool) return true;
    if (tool.provider) {
      var known = KNOWN.filter(function (k) { return k.id === tool.provider; })[0];
      return !(known && known.free);
    }
    return tool.free !== true;
  }

  function paidBlocked(tool) { return isPaid(tool) && !allowPaid(); }

  function fail(reason, code) {
    var error = new Error(reason);
    error.code = code || "tool-fail";
    return error;
  }

  /* ---------- الطلب: شكل النداء حسب نوع الأداة ---------- */
  function buildRequest(tool, url, key, query) {
    var shape = tool.shape || "generic";
    var model = text(tool.model, 80);

    if (shape === "gemini") {
      var base = url;
      if (base.indexOf(":generateContent") === -1) {
        base = base.replace(/\/+$/, "") + "/" + (model || "gemini-flash-lite-latest") + ":generateContent";
      }
      var withKey = base + (base.indexOf("?") > -1 ? "&" : "?") + "key=" + encodeURIComponent(key);
      return {
        url: withKey,
        init: {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: query }] }] })
        }
      };
    }

    if (shape === "anthropic") {
      return {
        url: url,
        init: {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-api-key": key,
            "anthropic-version": "2023-06-01",
            "anthropic-dangerous-direct-browser-access": "true"
          },
          body: JSON.stringify({
            model: model || "claude-3-5-haiku-latest",
            max_tokens: 700,
            messages: [{ role: "user", content: query }]
          })
        }
      };
    }

    if (shape === "openai") {
      return {
        url: url,
        init: {
          method: "POST",
          headers: { "Content-Type": "application/json", "Authorization": "Bearer " + key },
          body: JSON.stringify({
            model: model,
            temperature: 0.2,
            max_tokens: 700,
            messages: [{ role: "user", content: query }]
          })
        }
      };
    }

    // أداة عادية: الطلب بالشكل الأبسط المفهوم، والمفتاح في الهيدر لدومينها بس
    return {
      url: url,
      init: {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": "Bearer " + key },
        body: JSON.stringify({ query: query })
      }
    };
  }

  function readAnswer(shape, body) {
    var raw = String(body || "").trim();
    if (!raw) return "";
    var data = null;
    try { data = JSON.parse(raw); } catch (error) { data = null; }
    if (!data) return raw.slice(0, 900);

    if (shape === "gemini") {
      var cand = data.candidates && data.candidates[0];
      var parts = cand && cand.content && cand.content.parts;
      var joined = (parts || []).map(function (part) { return String(part.text || ""); }).join("").trim();
      if (joined) return joined.slice(0, 900);
    }
    if (shape === "anthropic") {
      var blocks = data.content;
      if (Array.isArray(blocks)) {
        var said = blocks.map(function (block) { return String(block && block.text || ""); }).join("").trim();
        if (said) return said.slice(0, 900);
      }
    }
    if (shape === "openai") {
      var choice = data.choices && data.choices[0];
      var message = choice && (choice.message || choice);
      var content = message && message.content;
      if (typeof content === "string" && content.trim()) return content.trim().slice(0, 900);
    }
    // أداة عادية: لو ردها JSON فيه نص مفيد، بناخده بدل ما نقرا الأقواس
    var keys = ["answer", "text", "result", "message", "output", "response"];
    for (var i = 0; i < keys.length; i++) {
      var value = data[keys[i]];
      if (typeof value === "string" && value.trim()) return value.trim().slice(0, 900);
    }
    return raw.slice(0, 900);
  }

  /* ---------- النداء نفسه — الحارس قبل أي fetch ---------- */
  function call(id, query) {
    var tool = find(id);
    if (!tool) return Promise.reject(fail("مفيش أداة بالاسم ده", "no-tool"));
    if (tool.auto === false) return Promise.reject(fail("الأداة متقفلة", "off"));
    if (paidBlocked(tool)) return Promise.reject(fail("الأداة مدفوعة و«اسمح بالمدفوع» مقفول", "paid-off"));
    var key = keyOf(tool.id);
    if (!key) return Promise.reject(fail("مفيش مفتاح محفوظ للأداة دي", "no-key"));
    var url = endpointOf(tool);
    var host = hostOf(url);
    if (!host) return Promise.reject(fail("رابط الأداة مش صحيح", "bad-url"));
    if (host !== keyHost(tool)) return Promise.reject(fail("الطلب اترفض: مش دومين الأداة", "wrong-domain"));
    if (!tool.provider && !sameSite(url, tool.link)) {
      return Promise.reject(fail("الطلب اترفض: الدومين مش دومين الرابط اللي كتبته", "wrong-domain"));
    }
    var question = text(query, 500);
    if (!question) return Promise.reject(fail("مفيش سؤال يتبعت للأداة", "no-query"));

    var request = buildRequest(tool, url, key, question);
    // الحارس التاني: حتى لو الشكل اتغيّر، مفيش طلب لدومين غير دومين الأداة
    if (hostOf(request.url) !== keyHost(tool)) {
      return Promise.reject(fail("الطلب اترفض: مش دومين الأداة", "wrong-domain"));
    }

    var started = Date.now();
    return fetch(request.url, request.init).then(function (response) {
      return response.text().then(function (body) {
        if (!response.ok) {
          var error = fail("المزوّد رفض الطلب (" + response.status + ")", "http");
          error.status = response.status;
          error.body = String(body || "").slice(0, 200);
          throw error;
        }
        var answer = readAnswer(tool.shape || "generic", body);
        touch(tool.id, { used: Date.now(), ms: Date.now() - started, ok: true });
        return { ok: true, tool: tool, host: host, text: answer };
      });
    }, function (error) {
      touch(tool.id, { used: Date.now(), ok: false, reason: "مفيش اتصال" });
      throw fail("مفيش اتصال بـ " + host, "network");
    });
  }

  function touch(id, patch) {
    var list = readList();
    var row = list.filter(function (item) { return item.id === id; })[0];
    if (!row) return;
    row.last = patch;
    writeList(list);
    render();
  }

  /* ---------- جلب الاسم والشعار من الرابط ---------- */
  function pickMeta(doc, selectors) {
    for (var i = 0; i < selectors.length; i++) {
      var node = doc.querySelector(selectors[i]);
      if (!node) continue;
      var value = text(node.getAttribute("content") || node.getAttribute("value"), 80);
      if (value) return value;
    }
    return "";
  }

  function absolutize(href, base) {
    var value = text(href, 400);
    if (!value) return "";
    try { return new URL(value, base).href; } catch (error) { return ""; }
  }

  function pickLogo(doc, base) {
    var best = "";
    var bestSize = -1;
    var icons = doc.querySelectorAll('link[rel~="apple-touch-icon"], link[rel~="apple-touch-icon-precomposed"]');
    for (var i = 0; i < icons.length; i++) {
      var sizes = String(icons[i].getAttribute("sizes") || "");
      var match = sizes.match(/(\d+)\s*x\s*(\d+)/);
      var size = match ? Number(match[1]) : 0;
      if (size > bestSize) { bestSize = size; best = absolutize(icons[i].getAttribute("href"), base); }
    }
    if (best) return best;
    var og = doc.querySelector('meta[property="og:image"]');
    if (og) {
      var ogUrl = absolutize(og.getAttribute("content"), base);
      if (ogUrl) return ogUrl;
    }
    var icon = doc.querySelector('link[rel~="icon"]');
    if (icon) {
      var iconUrl = absolutize(icon.getAttribute("href"), base);
      if (iconUrl) return iconUrl;
    }
    return "";
  }

  function cleanTitle(title, host) {
    var value = text(title, 80);
    if (!value) return "";
    // «Groq Console — Build fast» ← بناخد الجزء الأول لو العنوان طويل
    var cut = value.split(/\s+[|·—–-]\s+/)[0];
    if (cut && cut.length >= 3 && cut.length <= 40) value = cut;
    return text(value, 60) || prettyName(host);
  }

  function metaFrom(link) {
    var url = normalizeLink(link);
    if (!url) return Promise.resolve({ ok: false, reason: "الرابط مش صحيح" });
    var host = hostOf(url);
    var known = knownFor(url);
    var out = {
      ok: true,
      link: url,
      host: host,
      name: known ? known.label : prettyName(host),
      logo: "",
      endpoint: known ? known.endpoint : url,
      shape: known ? known.shape : "generic",
      model: known ? known.model : "",
      provider: known ? known.id : "",
      free: known ? !!known.free : false,
      fetched: false,
      blocked: false
    };

    var controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    var timer = controller ? setTimeout(function () { try { controller.abort(); } catch (error) { /* خلص */ } }, 6000) : null;

    return fetch(url, {
      mode: "cors",
      credentials: "omit",
      referrerPolicy: "no-referrer",
      signal: controller ? controller.signal : undefined
    }).then(function (response) {
      if (!response.ok) throw new Error("HTTP " + response.status);
      return response.text();
    }).then(function (html) {
      if (timer) clearTimeout(timer);
      var doc = new DOMParser().parseFromString(String(html || ""), "text/html");
      out.fetched = true;
      var site = pickMeta(doc, ['meta[property="og:site_name"]', 'meta[name="apple-mobile-web-app-title"]', 'meta[name="application-name"]']);
      var title = cleanTitle(doc.title, host);
      if (site) out.name = site; else if (title) out.name = title;
      var logo = pickLogo(doc, url);
      if (logo) out.logo = logo;
      if (!out.logo && host) out.logo = "https://" + host + "/favicon.ico";
      return out;
    }).catch(function () {
      if (timer) clearTimeout(timer);
      // المتصفح منع القراءة (CORS) أو الموقع بطيء: بنكمل بالاسم من الدومين وبشعار بديل
      out.blocked = true;
      if (!out.logo && host) out.logo = "https://" + host + "/favicon.ico";
      return out;
    });
  }

  /* ---------- الحفظ والتعديل ---------- */
  function save(draft) {
    var link = normalizeLink(draft && draft.link);
    if (!link) return { ok: false, reason: "الرابط مش صحيح — لازم يكون دومين كامل." };
    var host = hostOf(link);
    var known = knownFor(link);
    var name = text(draft && draft.name, 60) || (known ? known.label : prettyName(host));
    var note = text(draft && draft.note, 160);
    var endpoint = "";
    var shape = "generic";
    var model = "";
    var provider = "";

    if (known) {
      endpoint = known.endpoint;
      shape = known.shape;
      model = known.model;
      provider = known.id;
    } else {
      endpoint = normalizeLink(draft && draft.endpoint) || link;
      if (!endpoint) return { ok: false, reason: "عنوان الطلب (endpoint) مش صحيح." };
      if (!sameSite(endpoint, link)) {
        return { ok: false, reason: "عنوان الطلب لازم يكون على نفس دومين الرابط (" + host + ") — المفتاح مش بيتبعت لدومين تاني." };
      }
      shape = "generic";
    }

    var list = readList();
    var editing = text(draft && draft.id, 60);
    var row = editing ? list.filter(function (item) { return item.id === editing; })[0] : null;

    if (!row) {
      if (list.length >= MAX_TOOLS) return { ok: false, reason: "الحد " + MAX_TOOLS + " أداة — امسح واحدة الأول." };
      row = { id: "tool-" + Date.now().toString(36) + Math.floor(Math.random() * 1000).toString(36), added: Date.now(), auto: true };
      list.unshift(row);
    }

    row.name = name;
    row.link = link;
    row.host = host;
    row.endpoint = endpoint;
    row.shape = shape;
    row.model = model;
    row.provider = provider;
    row.note = note;
    if (draft && draft.logo) row.logo = text(draft.logo, 600);
    if (!row.logo && known) row.logo = "";
    if (!row.logo && host) row.logo = "https://" + host + "/favicon.ico";
    if (draft && typeof draft.auto === "boolean") row.auto = draft.auto;
    if (!provider && draft && typeof draft.free === "boolean") row.free = draft.free;
    row.updated = Date.now();

    var key = String((draft && draft.key) || "").trim();
    if (key) setKey(row.id, key);

    writeList(list);
    render();
    document.dispatchEvent(new CustomEvent("core:tools-changed", { detail: { id: row.id } }));
    return { ok: true, id: row.id, tool: row };
  }

  function remove(id) {
    var list = readList();
    var row = list.filter(function (item) { return item.id === id; })[0];
    if (!row) return { ok: false };
    writeList(list.filter(function (item) { return item.id !== id; }));
    setKey(id, "");
    render();
    document.dispatchEvent(new CustomEvent("core:tools-changed", { detail: { id: id, removed: true } }));
    return { ok: true };
  }

  function toggleFree(id) {
    var list = readList();
    var row = list.filter(function (item) { return item.id === id; })[0];
    if (!row || row.provider) return { ok: false };
    row.free = row.free !== true;
    writeList(list);
    render();
    return { ok: true, free: row.free };
  }

  function toggleAuto(id) {
    var list = readList();
    var row = list.filter(function (item) { return item.id === id; })[0];
    if (!row) return { ok: false };
    row.auto = row.auto === false;
    writeList(list);
    render();
    return { ok: true, auto: row.auto };
  }

  // اللي بيتقال لعقل الموديل: اسم الأداة + «تستخدمها امتى» بس — مش المفتاح ولا الرابط
  function forPrompt() {
    return readList().filter(function (row) {
      return row && row.auto !== false && keyOf(row.id) && !paidBlocked(row);
    }).map(function (row) {
      return { id: row.id, name: text(row.name, 40), note: text(row.note, 160) };
    });
  }

  function enabled() { return forPrompt().length > 0; }

  /* ---------- الواجهة ---------- */
  var SECTION_HTML = [
    '<h3><span class="num">٢</span> أضف أداة</h3>',
    '<p class="hint hint-top">الصق رابط المزوّد بس. التطبيق بيجيب الاسم والشعار لوحده، وانت بتحط المفتاح (والملاحظة اختيارية). لو الموقع منع القراءة، الاسم بيتاخد من الدومين والشعار يبقى حرف — والحفظ بيكمل عادي.</p>',
    '<div class="tool-paid-row">',
    '  <label class="tool-switch" for="tool-allow-paid"><input type="checkbox" id="tool-allow-paid"> <b>اسمح بالمدفوع</b></label>',
    '  <span class="hint" id="tool-paid-hint">مقفول = أي أداة مدفوعة مش بتتنادى خالص. المجانية شغالة زي ما هي.</span>',
    '</div>',
    '<div class="row">',
    '  <input id="tool-link" type="text" inputmode="url" autocomplete="off" spellcheck="false" placeholder="https://console.groq.com">',
    '  <button class="ghost" id="tool-fetch" type="button">هات الاسم والشعار</button>',
    '</div>',
    '<div class="tool-card tool-preview" id="tool-preview" hidden>',
    '  <span class="tool-logo" id="tool-logo-preview"></span>',
    '  <span class="tool-head">',
    '    <b class="tool-name" id="tool-name-preview"></b>',
    '    <span class="key-meta" id="tool-host-preview"></span>',
    '  </span>',
    '</div>',
    '<label for="tool-name">الاسم (تقدر تغيّره)</label>',
    '<input id="tool-name" type="text" autocomplete="off" spellcheck="false" placeholder="Groq">',
    '<label for="tool-key">المفتاح</label>',
    '<input id="tool-key" type="password" autocomplete="off" spellcheck="false" placeholder="المفتاح هنا">',
    '<label for="tool-note">ملاحظة — اختياري (تستخدمها في إيه)</label>',
    '<input id="tool-note" type="text" autocomplete="off" placeholder="مثال: أسعار العملات — سيبها فاضية لو مش محتاجها">',
    '<details id="tool-adv">',
    '  <summary>متقدّم: عنوان الطلب (endpoint)</summary>',
    '  <div class="body">',
    '    <input id="tool-endpoint" type="text" inputmode="url" autocomplete="off" spellcheck="false" placeholder="https://api.example.com/v1/ask">',
    '    <p class="hint" id="tool-endpoint-hint">للمشهورين بيتحط لوحده. لأي حد تاني لازم يبقى على نفس دومين الرابط — المفتاح مش بيتبعت لدومين تاني.</p>',
    '  </div>',
    '</details>',
    '<div class="actions">',
    '  <button id="tool-save" type="button">احفظ الأداة</button>',
    '  <button class="ghost" id="tool-reset" type="button" hidden>إلغاء التعديل</button>',
    '</div>',
    '<p class="status" id="tool-status"></p>',
    '<p class="hint" id="tool-rule-line">🔒 المفتاح بيتبعت لدومين الأداة اللي كتبته بس. مفيش تخمين مزوّد من شكل المفتاح، ومفيش مفتاح بيتجرب على مزوّد تاني، ومفيش نداء من غير ما تطلب حاجة من الأداة في كلامك.</p>',
    '<div class="tools-list" id="tools-list"></div>'
  ].join("\n");

  var editing = "";

  function setStatus(message, tone) {
    var el = $("tool-status");
    if (!el) return;
    el.textContent = message || "";
    el.className = "status" + (tone ? " " + tone : "");
  }

  function logoNode(tool) {
    var wrap = document.createElement("span");
    wrap.className = "tool-logo";
    var letter = document.createElement("span");
    letter.className = "tool-letter";
    var first = text(tool && tool.name, 1);
    letter.textContent = first ? first.toUpperCase() : "?";
    wrap.appendChild(letter);
    var logo = text(tool && tool.logo, 600);
    if (logo) {
      var img = document.createElement("img");
      img.alt = "";
      img.loading = "lazy";
      img.referrerPolicy = "no-referrer";
      img.src = logo;
      img.addEventListener("load", function () { wrap.classList.add("tool-logo-on"); });
      img.addEventListener("error", function () { if (img.parentNode) img.parentNode.removeChild(img); });
      wrap.appendChild(img);
    }
    return wrap;
  }

  function card(tool) {
    var row = document.createElement("div");
    row.className = "tool-card";

    row.appendChild(logoNode(tool));

    var head = document.createElement("span");
    head.className = "tool-head";
    var name = document.createElement("b");
    name.className = "tool-name";
    name.textContent = text(tool.name, 60) || text(tool.host, 60);
    head.appendChild(name);
    var meta = document.createElement("span");
    meta.className = "key-meta tool-meta";
    var bits = [];
    if (tool.provider) bits.push("مزوّد مشهور · " + ((KNOWN.filter(function (k) { return k.id === tool.provider; })[0] || {}).label || ""));
    else bits.push("أداة عادية");
    bits.push(keyOf(tool.id) ? "مفتاح " + mask(keyOf(tool.id)) : "لسه من غير مفتاح");
    if (tool.last && tool.last.used) bits.push(tool.last.ok ? "آخر نداء نجح" : "آخر نداء فشل");
    meta.textContent = bits.join(" · ");
    head.appendChild(meta);
    row.appendChild(head);

    var note = document.createElement("span");
    note.className = "key-meta tool-note";
    note.textContent = text(tool.note, 160) || "من غير ملاحظة — المساعد بيقرر لوحده امتى يستخدمها.";
    row.appendChild(note);

    var rule = document.createElement("span");
    rule.className = "tool-rule";
    rule.textContent = ruleLine(tool);
    row.appendChild(rule);

    if (isPaid(tool)) {
      var paidLine = document.createElement("span");
      paidLine.className = "tool-paid " + (paidBlocked(tool) ? "tool-paid-off" : "tool-paid-on");
      paidLine.textContent = paidBlocked(tool)
        ? "💳 أداة مدفوعة — مش هتشتغل غير لما تفتح «اسمح بالمدفوع» فوق."
        : "💳 أداة مدفوعة — مسموح بيها دلوقتي لأن «اسمح بالمدفوع» مفتوح.";
      row.appendChild(paidLine);
    }

    var actions = document.createElement("span");
    actions.className = "tool-actions";

    var autoBtn = document.createElement("button");
    autoBtn.type = "button";
    autoBtn.className = "mini";
    autoBtn.textContent = tool.auto === false ? "متقفلة" : "شغالة ✓";
    autoBtn.title = "تشتغل لما كلامك يطلبها، ولا تفضل مقفولة";
    autoBtn.addEventListener("click", function () { toggleAuto(tool.id); });
    actions.appendChild(autoBtn);

    if (!tool.provider) {
      var freeBtn = document.createElement("button");
      freeBtn.type = "button";
      freeBtn.className = "mini";
      freeBtn.textContent = tool.free === true ? "مجانية" : "مدفوعة";
      freeBtn.title = "بتتحسب فلوس؟ المجانية بتشتغل من غير السماح بالمدفوع";
      freeBtn.addEventListener("click", function () { toggleFree(tool.id); });
      actions.appendChild(freeBtn);
    }

    var editBtn = document.createElement("button");
    editBtn.type = "button";
    editBtn.className = "mini";
    editBtn.textContent = "تعديل";
    editBtn.addEventListener("click", function () { startEdit(tool.id); });
    actions.appendChild(editBtn);

    var delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "mini danger";
    if (pendingDelete === tool.id) {
      delBtn.textContent = "أيوة امسح";
      delBtn.addEventListener("click", function () { pendingDelete = ""; remove(tool.id); setStatus("اتمسحت الأداة.", ""); });
    } else {
      delBtn.textContent = "احذف";
      delBtn.addEventListener("click", function () {
        pendingDelete = tool.id;
        render();
        setTimeout(function () { if (pendingDelete === tool.id) { pendingDelete = ""; render(); } }, 6000);
      });
    }
    actions.appendChild(delBtn);
    row.appendChild(actions);

    if (pendingDelete === tool.id) {
      var warn = document.createElement("span");
      warn.className = "key-meta key-warn tool-warn";
      warn.textContent = "هيتمسح المفتاح كمان من المتصفح";
      row.appendChild(warn);
    }
    return row;
  }

  var pendingDelete = "";

  function renderPaidSwitch() {
    var box = $("tool-allow-paid");
    if (box) box.checked = allowPaid();
    var hint = $("tool-paid-hint");
    if (hint) {
      hint.textContent = allowPaid()
        ? "مفتوح: الأدوات المدفوعة بتتنادى لما كلامك يطلبها — الحساب على المزوّد نفسه."
        : "مقفول: أي أداة مدفوعة مش بتتنادى خالص. المجانية شغالة زي ما هي.";
    }
  }

  function render() {
    renderPaidSwitch();
    var body = $("tools-list");
    if (!body) return;
    body.innerHTML = "";
    var list = readList();
    if (!list.length) {
      var empty = document.createElement("p");
      empty.className = "hint";
      empty.textContent = "لسه مفيش أدوات. الصق رابط فوق ودوس «هات الاسم والشعار» — ولو الموقع منع، اكتب الاسم بنفسك وكمّل.";
      body.appendChild(empty);
      return;
    }
    list.forEach(function (tool) { body.appendChild(card(tool)); });
  }

  function startEdit(id) {
    var tool = find(id);
    if (!tool) return;
    editing = id;
    setValue("tool-link", tool.link || "");
    setValue("tool-name", tool.name || "");
    setValue("tool-note", tool.note || "");
    setValue("tool-endpoint", tool.endpoint || "");
    setValue("tool-key", "");
    var keyInput = $("tool-key");
    if (keyInput) keyInput.placeholder = keyOf(id) ? "سيبها فاضية تفضل زي ما هي" : "المفتاح هنا";
    var reset = $("tool-reset");
    if (reset) reset.hidden = false;
    var saveBtn = $("tool-save");
    if (saveBtn) saveBtn.textContent = "احفظ التعديل";
    var adv = $("tool-adv");
    if (adv && !tool.provider) adv.open = true;
    setStatus("بتعدّل «" + (tool.name || tool.host) + "».", "");
    showPreview({ name: tool.name, host: tool.host, logo: tool.logo });
    var link = $("tool-link");
    if (link && link.scrollIntoView) link.scrollIntoView({ block: "center" });
  }

  function stopEdit() {
    editing = "";
    ["tool-link", "tool-name", "tool-key", "tool-note", "tool-endpoint"].forEach(function (id) { setValue(id, ""); });
    var keyInput = $("tool-key");
    if (keyInput) keyInput.placeholder = "المفتاح هنا";
    var reset = $("tool-reset");
    if (reset) reset.hidden = true;
    var saveBtn = $("tool-save");
    if (saveBtn) saveBtn.textContent = "احفظ الأداة";
    var preview = $("tool-preview");
    if (preview) preview.hidden = true;
    setStatus("", "");
  }

  function setValue(id, value) {
    var el = $(id);
    if (el) el.value = value == null ? "" : String(value);
  }

  function valueOf(id) {
    var el = $(id);
    return el ? String(el.value || "") : "";
  }

  function showPreview(meta) {
    var preview = $("tool-preview");
    var logo = $("tool-logo-preview");
    var name = $("tool-name-preview");
    var host = $("tool-host-preview");
    if (!preview || !logo || !name || !host) return;
    logo.innerHTML = "";
    logo.appendChild(logoNode(meta));
    name.textContent = text(meta.name, 60) || text(meta.host, 60) || "أداة";
    var bits = [text(meta.host, 60)];
    if (meta.provider) bits.push("مزوّد مشهور — الـendpoint اتحط لوحده");
    else if (meta.blocked) bits.push("الموقع منع القراءة — الاسم من الدومين");
    host.textContent = bits.filter(Boolean).join(" · ");
    preview.hidden = false;
  }

  var lastMeta = null;
  var fetching = false;

  function fetchMeta() {
    if (fetching) return;
    var link = normalizeLink(valueOf("tool-link"));
    if (!link) { setStatus("الرابط مش صحيح — لازم يكون زي https://console.groq.com", "bad"); return; }
    fetching = true;
    setStatus("بجيب الاسم والشعار…", "");
    var fetchBtn = $("tool-fetch");
    if (fetchBtn) fetchBtn.disabled = true;
    metaFrom(link).then(function (meta) {
      fetching = false;
      if (fetchBtn) fetchBtn.disabled = false;
      if (!meta || !meta.ok) { setStatus("الرابط مش صحيح.", "bad"); return; }
      lastMeta = meta;
      if (!$("tool-name").value) setValue("tool-name", meta.name);
      if (meta.endpoint && !$("tool-endpoint").value) setValue("tool-endpoint", meta.endpoint);
      var adv = $("tool-adv");
      if (adv && !meta.provider) adv.open = true;
      showPreview(meta);
      setStatus(meta.blocked
        ? "الموقع منع القراءة (CORS) — الاسم من الدومين والشعار حرف. الحفظ بيكمل عادي."
        : "جبت الاسم والشعار ✓", meta.blocked ? "" : "ok");
    });
  }

  function saveFromForm() {
    var link = normalizeLink(valueOf("tool-link"));
    if (!link) { setStatus("الصق رابط الأول.", "bad"); return; }
    var known = knownFor(link);
    var draft = {
      id: editing,
      link: link,
      name: valueOf("tool-name") || (lastMeta && lastMeta.link === link ? lastMeta.name : ""),
      key: valueOf("tool-key"),
      note: valueOf("tool-note"),
      endpoint: valueOf("tool-endpoint"),
      logo: lastMeta && lastMeta.link === link ? lastMeta.logo : ""
    };
    var result = save(draft);
    if (!result.ok) { setStatus(result.reason, "bad"); return; }
    var wasEditing = !!editing;
    stopEdit();
    setStatus((wasEditing ? "اتحفظ التعديل ✓" : "اتحفظت الأداة ✓") + " — المفتاح بيتبعت لـ " + keyHost(result.tool) + " بس.", "ok");
    var list = $("tools-list");
    if (list && list.scrollIntoView) list.scrollIntoView({ block: "center" });
  }

  function ensureSection() {
    if ($("tools-block")) return true;
    var sheet = $("settings-sheet");
    var body = sheet && sheet.querySelector(".sheet-body");
    if (!body) return false;
    var section = document.createElement("section");
    section.className = "block";
    section.id = "tools-block";
    section.innerHTML = SECTION_HTML;
    var first = body.querySelector("section.block");
    if (first && first.nextSibling) body.insertBefore(section, first.nextSibling);
    else body.appendChild(section);
    return true;
  }

  function bind() {
    var fetchBtn = $("tool-fetch");
    if (fetchBtn && !fetchBtn.dataset.bound) {
      fetchBtn.dataset.bound = "1";
      fetchBtn.addEventListener("click", fetchMeta);
    }
    var link = $("tool-link");
    if (link && !link.dataset.bound) {
      link.dataset.bound = "1";
      // لزق الرابط لوحده يكفي: بنجيب الاسم والشعار من غير ما يدوس حاجة
      link.addEventListener("change", fetchMeta);
      link.addEventListener("paste", function () { setTimeout(fetchMeta, 120); });
      link.addEventListener("blur", function () { if (normalizeLink(link.value) && !lastMeta) fetchMeta(); });
    }
    var paidBox = $("tool-allow-paid");
    if (paidBox && !paidBox.dataset.bound) {
      paidBox.dataset.bound = "1";
      paidBox.addEventListener("change", function () { setAllowPaid(!!paidBox.checked); });
    }
    var saveBtn = $("tool-save");
    if (saveBtn && !saveBtn.dataset.bound) {
      saveBtn.dataset.bound = "1";
      saveBtn.addEventListener("click", saveFromForm);
    }
    var reset = $("tool-reset");
    if (reset && !reset.dataset.bound) {
      reset.dataset.bound = "1";
      reset.addEventListener("click", function () { stopEdit(); setStatus("اتلغى التعديل.", ""); });
    }
  }

  function init() {
    if (!ensureSection()) return;
    bind();
    render();
  }

  window.CoreTools = {
    init: init,
    list: readList,
    find: find,
    findByName: findByName,
    save: save,
    remove: remove,
    toggleAuto: toggleAuto,
    toggleFree: toggleFree,
    isPaid: isPaid,
    paidBlocked: paidBlocked,
    allowPaid: allowPaid,
    setAllowPaid: setAllowPaid,
    call: call,
    metaFrom: metaFrom,
    keyHost: keyHost,
    ruleLine: ruleLine,
    endpointOf: endpointOf,
    keyOf: keyOf,
    knownFor: knownFor,
    forPrompt: forPrompt,
    enabled: enabled,
    render: render,
    providers: KNOWN.map(function (k) { return k.id; })
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else setTimeout(init, 0);
})();
