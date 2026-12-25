/* مزوّدين الذكاء — Groq ثم Gemini مع تبديل تلقائي عند 429 أو خلوص الحد */
(function (root) {
  "use strict";
  var B = root.CoreBridge;
  if (!B) return;
  var $ = B.$, store = B.store;

  var KEY_GROQ = "core.groq.key";
  var KEY_GEMINI = "core.gemini.key";
  var KEY_OPENROUTER = "core.openrouter.key";
  var USAGE_KEY = "core.usage.v2";

  /* السلسلة: أول واحد عنده مفتاح بيبدأ، ولو رد 429 أو 402 أو 5xx بننزل للي بعده.
     الحدود المجانية مش مكتوبة هنا بالأرقام — بتتقري من هيدرز رد المزوّد نفسه
     عشان تفضل صح لو اتغيرت. */
  var CHAIN = [
    {
      id: "groq",
      name: "Groq",
      keyName: KEY_GROQ,
      keyLabel: "Groq API Key",
      keyUrl: "https://console.groq.com/keys",
      model: "llama-3.3-70b-versatile",
      endpoint: "https://api.groq.com/openai/v1/chat/completions",
      kind: "openai"
    },
    {
      id: "gemini",
      name: "Gemini",
      keyName: KEY_GEMINI,
      keyLabel: "Gemini API Key",
      keyUrl: "https://aistudio.google.com/apikey",
      model: "gemini-2.0-flash",
      endpoint: "https://generativelanguage.googleapis.com/v1beta/models/",
      kind: "gemini"
    },
    {
      id: "openrouter",
      name: "OpenRouter",
      keyName: KEY_OPENROUTER,
      keyLabel: "OpenRouter API Key",
      keyUrl: "https://openrouter.ai/keys",
      model: "meta-llama/llama-3.3-70b-instruct:free",
      endpoint: "https://openrouter.ai/api/v1/chat/completions",
      kind: "openai"
    }
  ];

  function key(provider) { return String(store.get(provider.keyName, "") || "").trim(); }
  function ready(provider) { return !!key(provider); }
  function today() { return new Date().toISOString().slice(0, 10); }

  function usage() {
    var all = {};
    try { all = JSON.parse(store.get(USAGE_KEY, "{}")) || {}; } catch (e) { all = {}; }
    var day = all[today()];
    if (!day) day = { calls: 0, tokens: 0, ok: 0, failed: 0, byProvider: {}, limits: {}, last: [] };
    return { all: all, day: day };
  }

  function saveUsage(all, day) {
    all[today()] = day;
    var days = Object.keys(all).sort();
    while (days.length > 14) { delete all[days.shift()]; }
    store.set(USAGE_KEY, JSON.stringify(all));
  }

  function record(entry) {
    var u = usage(), day = u.day;
    day.calls++;
    day.tokens += Number(entry.tokens || 0);
    if (entry.ok) day.ok++; else day.failed++;
    var p = day.byProvider[entry.provider] || { calls: 0, tokens: 0, failed: 0 };
    p.calls++;
    p.tokens += Number(entry.tokens || 0);
    if (!entry.ok) p.failed++;
    day.byProvider[entry.provider] = p;
    day.last.unshift({
      at: new Date().toISOString(),
      provider: entry.provider,
      model: entry.model || "",
      status: entry.status || 0,
      tokens: Number(entry.tokens || 0),
      ok: !!entry.ok,
      note: entry.note || ""
    });
    day.last = day.last.slice(0, 30);
    saveUsage(u.all, day);
    render();
  }

  function readLimits(provider, headers) {
    var map = {
      "x-ratelimit-limit-requests": "limit_requests",
      "x-ratelimit-remaining-requests": "remaining_requests",
      "x-ratelimit-limit-tokens": "limit_tokens",
      "x-ratelimit-remaining-tokens": "remaining_tokens"
    };
    var got = {};
    Object.keys(map).forEach(function (header) {
      var v = headers.get(header);
      if (v != null) got[map[header]] = v;
    });
    if (!Object.keys(got).length) return;
    var u = usage();
    got.at = new Date().toISOString();
    u.day.limits[provider.id] = got;
    saveUsage(u.all, u.day);
  }

  function tokensOf(json) {
    if (!json) return 0;
    var u = json.usage || json.usageMetadata || {};
    var total = u.total_tokens || u.totalTokenCount;
    if (typeof total === "number") return total;
    var inTok = u.prompt_tokens || u.promptTokenCount || 0;
    var outTok = u.completion_tokens || u.candidatesTokenCount || 0;
    return Number(inTok) + Number(outTok);
  }

  function textOf(provider, json) {
    if (!json) return "";
    if (provider.kind === "gemini") {
      var cand = (json.candidates || [])[0] || {};
      var parts = (cand.content && cand.content.parts) || [];
      return parts.map(function (p) { return p.text || ""; }).join("").trim();
    }
    var choice = (json.choices || [])[0] || {};
    return String((choice.message && choice.message.content) || "").trim();
  }

  async function callOne(provider, messages, options) {
    var headers = { "Content-Type": "application/json" };
    var body;
    if (provider.kind === "gemini") {
      headers["x-goog-api-key"] = key(provider);
      var contents = messages.map(function (m) {
        return { role: m.role === "assistant" ? "model" : "user", parts: [{ text: String(m.content || "") }] };
      });
      body = { contents: contents, generationConfig: { temperature: options.temperature == null ? 0.4 : options.temperature, maxOutputTokens: options.maxTokens || 800 } };
    } else {
      headers.Authorization = "Bearer " + key(provider);
      body = { model: provider.model, messages: messages, temperature: options.temperature == null ? 0.4 : options.temperature, max_tokens: options.maxTokens || 800 };
    }
    var url = provider.kind === "gemini" ? provider.endpoint + provider.model + ":generateContent" : provider.endpoint;
    var response = await fetch(url, { method: "POST", headers: headers, body: JSON.stringify(body) });
    readLimits(provider, response.headers);
    var json = null;
    try { json = await response.json(); } catch (e) { json = null; }
    if (!response.ok) {
      var detail = "";
      try { detail = (json && (json.error && (json.error.message || json.error.status))) || ""; } catch (e2) { detail = ""; }
      return { ok: false, status: response.status, provider: provider.id, model: provider.model, note: String(detail).slice(0, 160) };
    }
    var text = textOf(provider, json);
    return { ok: !!text, status: response.status, provider: provider.id, model: provider.model, text: text, tokens: tokensOf(json) };
  }

  /* الواجهة الأساسية: بترجع {ok, text, provider} أو {ok:false, code}
     code = "no_keys" لما مفيش أي مفتاح — مش خطأ، ده الوضع الافتراضي دلوقتي. */
  async function ask(messages, options) {
    options = options || {};
    var list = (options.only ? CHAIN.filter(function (p) { return p.id === options.only; }) : CHAIN).filter(ready);
    if (!list.length) {
      return { ok: false, code: "no_keys", message: "مفيش مفتاح مزوّد متسطب — ضيف مفتاح Groq أو Gemini من الإعدادات." };
    }
    var tried = [];
    for (var i = 0; i < list.length; i++) {
      var provider = list[i];
      var attempt = null;
      try {
        attempt = await callOne(provider, messages, options);
      } catch (error) {
        attempt = { ok: false, status: 0, provider: provider.id, model: provider.model, note: String((error && error.message) || error).slice(0, 160) };
      }
      record(attempt);
      tried.push({ provider: provider.id, status: attempt.status, ok: attempt.ok, note: attempt.note || "" });
      if (attempt.ok) {
        return { ok: true, text: attempt.text, provider: provider.id, model: attempt.model, tokens: attempt.tokens || 0, tried: tried };
      }
      var retryable = attempt.status === 0 || attempt.status === 402 || attempt.status === 429 || attempt.status >= 500;
      if (!retryable) {
        return { ok: false, code: "provider_error", status: attempt.status, provider: provider.id, tried: tried };
      }
    }
    return { ok: false, code: "all_failed", tried: tried };
  }

  function summary() {
    var u = usage();
    var day = u.day;
    var lines = [];
    lines.push("النهاردة: " + day.calls + " طلب · " + day.tokens + " توكن · نجح " + day.ok + " · فشل " + day.failed);
    CHAIN.forEach(function (p) {
      var s = day.byProvider[p.id];
      var lim = day.limits[p.id];
      var tail = "";
      if (lim && lim.remaining_requests != null) tail = " · باقي " + lim.remaining_requests + " طلب";
      if (lim && lim.remaining_tokens != null) tail += " · باقي " + lim.remaining_tokens + " توكن";
      lines.push(p.name + ": " + (ready(p) ? (s ? s.calls + " طلب / " + s.tokens + " توكن" : "جاهز — مفيش استهلاك") + tail : "من غير مفتاح"));
    });
    return lines;
  }

  function render() {
    var box = $("pv-usage");
    if (!box) return;
    var u = usage();
    var html = summary().map(function (line) { return "<div class='hint'>" + line.replace(/</g, "&lt;") + "</div>"; }).join("");
    if (u.day.last.length) {
      html += "<div class='hint' style='margin-top:8px;font-weight:800'>آخر الطلبات</div>";
      html += u.day.last.slice(0, 8).map(function (row) {
        var tone = row.ok ? "#15803d" : "#b91c1c";
        return "<div class='hint' style='color:" + tone + "'>" + row.at.slice(11, 16) + " · " + row.provider + " · " + row.status + " · " + row.tokens + " توكن" + (row.note ? " · " + String(row.note).replace(/</g, "&lt;") : "") + "</div>";
      }).join("");
    }
    box.innerHTML = html;
  }

  function mount() {
    if ($("pv-block")) { render(); return true; }
    var sheet = $("settings-sheet");
    var body = sheet && sheet.querySelector(".sheet-body");
    if (!body) return false;
    var section = document.createElement("section");
    section.className = "block";
    section.id = "pv-block";
    section.innerHTML =
      "<h2>مزوّدين الذكاء</h2>" +
      "<p class='hint'>Groq الأول، ولو خلص الحد أو رد 429 بننزل على Gemini تلقائي. الحدود بتتقري من رد المزوّد نفسه مش من أرقام ثابتة.</p>" +
      CHAIN.map(function (p) {
        return "<label class='hint'>" + p.keyLabel + " (<a href='" + p.keyUrl + "' target='_blank' rel='noopener'>هات مفتاح مجاني</a>)" +
          "<input id='pv-key-" + p.id + "' type='password' placeholder='" + (ready(p) ? "متسطب — اكتب غيره لو عايز تبدله" : "لسه مفيش مفتاح") + "'></label>";
      }).join("") +
      "<div style='margin-top:10px'><button type='button' class='mini' id='pv-test'>اختبر السلسلة</button></div>" +
      "<p id='pv-status' class='status' role='status'></p>" +
      "<div id='pv-usage' style='margin-top:10px'></div>";
    body.appendChild(section);

    CHAIN.forEach(function (p) {
      var input = $("pv-key-" + p.id);
      if (!input) return;
      input.addEventListener("change", function () {
        store.set(p.keyName, input.value.trim());
        status(p.name + ": " + (input.value.trim() ? "المفتاح اتحفظ في متصفحك بس." : "اتشال."), "ok");
        render();
      });
    });
    var test = $("pv-test");
    if (test) test.addEventListener("click", async function () {
      status("بجرب السلسلة…", "");
      var result = await ask([{ role: "user", content: "اكتب كلمة: تمام" }], { maxTokens: 20 });
      if (result.ok) status("رد من " + result.provider + " · " + result.tokens + " توكن", "ok");
      else if (result.code === "no_keys") status("مفيش مفتاح متسطب — ضيف مفتاح فوق.", "bad");
      else status("فشل: " + (result.code || "") + " " + JSON.stringify(result.tried || []).slice(0, 120), "bad");
      render();
    });
    render();
    return true;
  }

  function status(text, tone) {
    var el = $("pv-status");
    if (!el) return;
    el.textContent = text || "";
    el.className = "status" + (tone ? " " + tone : "");
  }

  root.CoreProviders = { ask: ask, usage: function () { return usage().day; }, summary: summary, chain: CHAIN, mount: mount };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", function () { mount(); });
  else setTimeout(mount, 0);
})(typeof window !== "undefined" ? window : this);
