/* ============================================================
   التعرّف التلقائي على المفاتيح — CoreKeys
   ------------------------------------------------------------
   المستخدم بيلزق أي مفتاح، وإحنا نعرف هو بتاع مين:
   ١) من شكل المفتاح (بادئة وطول)
   ٢) بالتجربة على نقطة خفيفة عند المزوّد (لو المتصفح سامح)
   ٣) من محتوى المفتاح نفسه (Supabase JWT)
   المفاتيح بتتحفظ في المتصفح بس. مفيش أي مفتاح بيتبعت لمكان غير
   المزوّد صاحبه.
   ============================================================ */
(function (root) {
  "use strict";
  var STORE = "agent.keys.v1";

  function b64url(text) {
    try {
      var pad = text.replace(/-/g, "+").replace(/_/g, "/");
      while (pad.length % 4) pad += "=";
      return root.atob(pad);
    } catch (e) { return ""; }
  }

  var LIST = [
    {
      id: "groq", label: "Groq", routable: true, keyField: "groqKey",
      free: "مجاني ~١٠٠٠ طلب/يوم",
      shape: /^gsk_[A-Za-z0-9]{20,}$/,
      probe: { url: "https://api.groq.com/openai/v1/models", headers: function (k) { return { Authorization: "Bearer " + k }; } }
    },
    {
      id: "openrouter", label: "OpenRouter", routable: true, keyField: "openrouterKey",
      free: "موديلات مجانية + رصيد",
      shape: /^sk-or-v1-[A-Za-z0-9]{16,}$/,
      probe: { url: "https://openrouter.ai/api/v1/key", headers: function (k) { return { Authorization: "Bearer " + k }; } }
    },
    {
      id: "claude", label: "Claude (Anthropic)", routable: true, keyField: "claudeKey",
      free: "مدفوع",
      shape: /^sk-ant-[A-Za-z0-9_-]{20,}$/,
      probe: {
        url: "https://api.anthropic.com/v1/models",
        headers: function (k) { return { "x-api-key": k, "anthropic-version": "2023-06-01", "anthropic-dangerous-direct-browser-access": "true" }; }
      }
    },
    {
      id: "gemini", label: "Gemini (Google AI Studio)", routable: true, keyField: "geminiKey",
      free: "مجاني ~١٥٠٠ طلب/يوم",
      shape: /^AIza[0-9A-Za-z_-]{30,}$/,
      probe: { url: "https://generativelanguage.googleapis.com/v1beta/models", query: "key" }
    },
    {
      id: "deepseek", label: "DeepSeek", routable: true, keyField: "deepseekKey",
      free: "مدفوع (رخيص)",
      shape: /^sk-[a-f0-9]{32}$/,
      probe: { url: "https://api.deepseek.com/models", headers: function (k) { return { Authorization: "Bearer " + k }; } }
    },
    {
      id: "elevenlabs", label: "ElevenLabs (صوت)", routable: false, keyField: "elevenlabsKey",
      free: "مجاني ١٠ آلاف حرف/شهر",
      shape: /^sk_[a-f0-9]{32,}$/,
      probe: { url: "https://api.elevenlabs.io/v1/user", headers: function (k) { return { "xi-api-key": k }; } }
    },
    {
      id: "openai", label: "OpenAI", routable: true, keyField: "openaiKey",
      free: "مدفوع",
      shape: /^sk-(proj-)?[A-Za-z0-9_-]{20,}$/,
      probe: { url: "https://api.openai.com/v1/models", headers: function (k) { return { Authorization: "Bearer " + k }; } }
    },
    {
      id: "xai", label: "xAI (Grok)", routable: true, keyField: "xaiKey",
      free: "مدفوع",
      shape: /^xai-[A-Za-z0-9]{30,}$/,
      probe: { url: "https://api.x.ai/v1/models", headers: function (k) { return { Authorization: "Bearer " + k }; } }
    },
    {
      id: "replicate", label: "Replicate", routable: false, keyField: "replicateKey",
      free: "بالاستخدام",
      shape: /^r8_[A-Za-z0-9]{20,}$/,
      probe: { url: "https://api.replicate.com/v1/account", headers: function (k) { return { Authorization: "Bearer " + k }; } }
    },
    {
      id: "huggingface", label: "Hugging Face", routable: false, keyField: "huggingfaceKey",
      free: "مجاني بحدود",
      shape: /^hf_[A-Za-z0-9]{20,}$/,
      probe: { url: "https://huggingface.co/api/whoami-v2", headers: function (k) { return { Authorization: "Bearer " + k }; } }
    },
    {
      id: "supabase", label: "Supabase", routable: false, keyField: "supabaseKey",
      free: "مجاني ٥٠٠ ميجا",
      shape: /^eyJ[A-Za-z0-9_-]+\.eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/,
      decode: function (k) {
        var parts = k.split(".");
        if (parts.length !== 3) return null;
        var payload = b64url(parts[1]);
        if (!payload) return null;
        try {
          var data = JSON.parse(payload);
          if (!data || !data.role) return null;
          if (data.role !== "anon" && data.role !== "service_role") return null;
          return {
            detail: "مشروع " + (data.ref || "؟") + " — دور " + (data.role === "service_role" ? "service_role (سري!)" : "anon"),
            warning: data.role === "service_role" ? "ده مفتاح service_role: سري وبيلغي الحماية. مكانه مش المتصفح — استخدم anon." : ""
          };
        } catch (e) { return null; }
      }
    },
    {
      id: "github", label: "GitHub", routable: false, keyField: "githubKey",
      free: "مجاني ٥٠٠٠ طلب/ساعة",
      shape: /^(ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{30,}$|^github_pat_[A-Za-z0-9_]{20,}$/,
      probe: { url: "https://api.github.com/user", headers: function (k) { return { Authorization: "Bearer " + k }; } }
    },
    {
      id: "cloudflare", label: "Cloudflare", routable: false, keyField: "cloudflareKey",
      free: "مجاني ١٠٠ ألف طلب/يوم",
      shape: /^[A-Za-z0-9_-]{40}$/,
      probe: { url: "https://api.cloudflare.com/client/v4/user/tokens/verify", headers: function (k) { return { Authorization: "Bearer " + k }; } }
    },
    {
      id: "resend", label: "Resend (إيميل)", routable: false, keyField: "resendKey",
      free: "مجاني ١٠٠ إيميل/يوم",
      shape: /^re_[A-Za-z0-9_]{16,}$/,
      probe: { url: "https://api.resend.com/api-keys", headers: function (k) { return { Authorization: "Bearer " + k }; } }
    },
    {
      id: "telegram", label: "Telegram Bot", routable: false, keyField: "telegramKey",
      free: "مجاني بلا حد",
      shape: /^\d{8,12}:[A-Za-z0-9_-]{30,}$/,
      probe: { url: "https://api.telegram.org/bot{key}/getMe", headers: function () { return {}; } }
    },
    {
      id: "mistral", label: "Mistral", routable: true, keyField: "mistralKey",
      free: "مجاني محدود",
      shape: /^[A-Za-z0-9]{32}$/,
      probe: { url: "https://api.mistral.ai/v1/models", headers: function (k) { return { Authorization: "Bearer " + k }; } }
    },
    {
      id: "together", label: "Together AI", routable: true, keyField: "togetherKey",
      free: "رصيد تجريبي",
      shape: /^[a-f0-9]{64}$/,
      probe: { url: "https://api.together.xyz/v1/models", headers: function (k) { return { Authorization: "Bearer " + k }; } }
    },
    {
      id: "deepgram", label: "Deepgram (تفريغ صوت)", routable: false, keyField: "deepgramKey",
      free: "رصيد ٢٠٠ دولار",
      shape: /^[a-f0-9]{40}$/,
      probe: { url: "https://api.deepgram.com/v1/projects", headers: function (k) { return { Authorization: "Token " + k }; } }
    },
    {
      id: "assemblyai", label: "AssemblyAI (تفريغ صوت)", routable: false, keyField: "assemblyaiKey",
      free: "رصيد ٥٠ دولار",
      shape: /^[a-f0-9]{32}$/,
      probe: { url: "https://api.assemblyai.com/v2/account", headers: function (k) { return { authorization: k }; } }
    }
  ];

  function byId(id) {
    for (var i = 0; i < LIST.length; i += 1) if (LIST[i].id === id) return LIST[i];
    return null;
  }
  function mask(key) {
    var k = String(key || "");
    if (k.length <= 10) return k.slice(0, 2) + "…";
    return k.slice(0, 5) + "…" + k.slice(-4);
  }
  function readAll() {
    try { return JSON.parse(root.localStorage.getItem(STORE) || "[]") || []; } catch (e) { return []; }
  }
  function writeAll(list) {
    try { root.localStorage.setItem(STORE, JSON.stringify(list)); } catch (e) {}
    return list;
  }
  function list() { return readAll(); }
  function remove(id) {
    var next = readAll().filter(function (row) { return row.id !== id; });
    writeAll(next);
    if (root.CoreAgent && root.CoreAgent.models) {
      var m = root.CoreAgent.models();
      var p = byId(id);
      if (p && p.keyField && m[p.keyField] != null) { m[p.keyField] = ""; root.CoreAgent.setModels(m); }
    }
    return next;
  }
  function save(key, info) {
    var rows = readAll().filter(function (row) { return row.id !== info.provider; });
    rows.push({
      id: info.provider,
      label: info.label,
      masked: mask(key),
      method: info.method,
      free: info.free || "",
      routable: !!info.routable,
      at: new Date().toISOString()
    });
    writeAll(rows);
    if (root.CoreAgent && root.CoreAgent.models) {
      var p = byId(info.provider);
      if (p && p.keyField) {
        var m = root.CoreAgent.models();
        m[p.keyField] = key;
        if (info.routable && (!m.build || m.build === "local")) m.build = p.id;
        root.CoreAgent.setModels(m);
      }
    }
    return rows;
  }

  function probe(provider, key) {
    return new Promise(function (resolve) {
      var p = provider.probe;
      if (!p || !root.fetch) { resolve({ ok: false, reason: "مفيش تجربة" }); return; }
      var url = p.url.replace("{key}", encodeURIComponent(key));
      if (p.query) url += (url.indexOf("?") >= 0 ? "&" : "?") + p.query + "=" + encodeURIComponent(key);
      var headers = p.headers ? p.headers(key) : {};
      var done = false;
      var timer = setTimeout(function () { if (!done) { done = true; resolve({ ok: false, reason: "المزوّد اتأخر" }); } }, 6000);
      root.fetch(url, { method: "GET", headers: headers })
        .then(function (response) {
          if (done) return;
          done = true;
          clearTimeout(timer);
          resolve({ ok: !!response.ok, status: response.status, reason: response.ok ? "" : "رد " + response.status });
        })
        .catch(function () {
          if (done) return;
          done = true;
          clearTimeout(timer);
          resolve({ ok: false, reason: "المتصفح منع التجربة (CORS)" });
        });
    });
  }

  async function detect(rawKey) {
    var key = String(rawKey || "").trim().replace(/^Bearer\s+/i, "");
    if (!key) return { ok: false, reason: "المفتاح فاضي." };
    if (/\s/.test(key)) return { ok: false, reason: "المفتاح فيه مسافات — انسخه كامل من غير مسافات." };

    var candidates = LIST.filter(function (p) { return p.shape.test(key); });
    if (!candidates.length) {
      return { ok: false, reason: "المفتاح ده شكله مش معروف. تأكد إنك نسخته كامل، أو إنه من مزوّد لسه مش في اللستة." };
    }
    for (var i = 0; i < candidates.length; i += 1) {
      var p = candidates[i];
      if (p.decode) {
        var d = p.decode(key);
        if (d) {
          return {
            ok: true, provider: p.id, label: p.label, method: "decode",
            detail: d.detail, warning: d.warning, free: p.free, routable: !!p.routable
          };
        }
      }
    }
    for (var j = 0; j < candidates.length; j += 1) {
      var cand = candidates[j];
      var result = await probe(cand, key);
      if (result.ok) {
        return {
          ok: true, provider: cand.id, label: cand.label, method: "probe",
          detail: "اتأكدت بالتجربة على " + cand.label, free: cand.free, routable: !!cand.routable
        };
      }
    }
    var first = candidates[0];
    return {
      ok: true, provider: first.id, label: first.label, method: "shape",
      detail: candidates.length > 1 ? "شكل المفتاح بيشبه أكتر من مزوّد، وأول واحد " + first.label : "من شكل المفتاح",
      note: "التجربة مامشيتش من المتصفح — المفتاح هيتجرّب فعليًا أول استخدام.",
      free: first.free, routable: !!first.routable
    };
  }

  root.CoreKeys = {
    list: list,
    detect: detect,
    save: save,
    remove: remove,
    mask: mask,
    providers: LIST,
    byId: byId
  };
})(window);
