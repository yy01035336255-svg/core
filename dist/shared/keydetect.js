/* ============================================================
   التعرّف على المفاتيح — CoreKeys
   ------------------------------------------------------------
   قواعد صارمة:
   • التعرّف محلي بالكامل. مفيش أي مفتاح بيتبعت لأي مزوّد وقت التعرّف.
   • لو الشكل مش واضح أو بينطبق على أكتر من مزوّد → بنسأل المستخدم
     يختار، ومش بنحفظ ولا بنبعت حاجة قبل ما يختار.
   • المفاتيح الخطيرة (service_role / AWS / مفتاح خاص) بترفض ومبتتحفظش.
   • المفتاح بيفضل في ذاكرة الصفحة بس — مش بيتخزن في المتصفح،
     وبيمسح نفسه أول ما الصفحة تتقفل.
   ============================================================ */
(function (root) {
  "use strict";

  // ذاكرة الصفحة بس (مش localStorage ولا sessionStorage)
  var MEM = Object.create(null);

  function b64url(text) {
    try {
      var pad = text.replace(/-/g, "+").replace(/_/g, "/");
      while (pad.length % 4) pad += "=";
      return root.atob(pad);
    } catch (e) { return ""; }
  }

  /* أنماط صارمة: كل نمط مقفول على بادئة صاحبه، عشان مفيش تداخل */
  var LIST = [
    { id: "groq", label: "Groq", routable: true, free: "مجاني ~١٠٠٠ طلب/يوم",
      strict: /^gsk_[A-Za-z0-9]{40,}$/, loose: /^gsk_[A-Za-z0-9]{10,}$/ },
    { id: "openrouter", label: "OpenRouter", routable: true, free: "موديلات مجانية + رصيد",
      strict: /^sk-or-v1-[A-Za-z0-9]{32,}$/, loose: /^sk-or-v1-[A-Za-z0-9]{10,}$/ },
    { id: "claude", label: "Claude (Anthropic)", routable: true, free: "مدفوع",
      strict: /^sk-ant-(api|admin)[0-9]{2}-[A-Za-z0-9_-]{40,}$/, loose: /^sk-ant-[A-Za-z0-9_-]{10,}$/ },
    { id: "gemini", label: "Gemini (Google AI Studio)", routable: true, free: "مجاني ~١٥٠٠ طلب/يوم",
      strict: /^AIza[0-9A-Za-z_-]{35}$/, loose: /^AIza[0-9A-Za-z_-]{20,}$/ },
    { id: "xai", label: "xAI (Grok)", routable: true, free: "مدفوع",
      strict: /^xai-[A-Za-z0-9]{60,}$/, loose: /^xai-[A-Za-z0-9]{20,}$/ },
    { id: "huggingface", label: "Hugging Face", routable: false, free: "مجاني بحدود",
      strict: /^hf_[A-Za-z0-9]{34}$/, loose: /^hf_[A-Za-z0-9]{15,}$/ },
    { id: "replicate", label: "Replicate", routable: false, free: "بالاستخدام",
      strict: /^r8_[A-Za-z0-9]{37}$/, loose: /^r8_[A-Za-z0-9]{15,}$/ },
    { id: "github", label: "GitHub", routable: false, free: "مجاني ٥٠٠٠ طلب/ساعة",
      strict: /^(ghp_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{50,})$/, loose: /^(ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{10,}$|^github_pat_[A-Za-z0-9_]{10,}$/ },
    { id: "resend", label: "Resend (إيميل)", routable: false, free: "مجاني ١٠٠ إيميل/يوم",
      strict: /^re_[A-Za-z0-9_]{20,}$/, loose: /^re_[A-Za-z0-9_]{8,}$/ },
    { id: "telegram", label: "Telegram Bot", routable: false, free: "مجاني بلا حد",
      strict: /^\d{8,12}:[A-Za-z0-9_-]{35}$/, loose: /^\d{6,12}:[A-Za-z0-9_-]{20,}$/ },
    { id: "supabase", label: "Supabase", routable: false, free: "مجاني ٥٠٠ ميجا",
      strict: /^eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}$/, loose: null },
    { id: "cloudflare", label: "Cloudflare", routable: false, free: "مجاني ١٠٠ ألف طلب/يوم",
      strict: /^[A-Za-z0-9_-]{40}$/, loose: null },
    { id: "mistral", label: "Mistral", routable: true, free: "مجاني محدود",
      strict: /^[A-Za-z0-9]{32}$/, loose: null },
    { id: "together", label: "Together AI", routable: true, free: "رصيد تجريبي",
      strict: /^[a-f0-9]{64}$/, loose: null },
    { id: "elevenlabs", label: "ElevenLabs (صوت)", routable: false, free: "مجاني ١٠ آلاف حرف/شهر",
      strict: /^sk_[a-f0-9]{48}$/, loose: null },
    { id: "deepgram", label: "Deepgram (تفريغ صوت)", routable: false, free: "رصيد ٢٠٠ دولار",
      strict: /^[a-f0-9]{40}$/, loose: null },
    { id: "assemblyai", label: "AssemblyAI (تفريغ صوت)", routable: false, free: "رصيد ٥٠ دولار",
      strict: /^[a-f0-9]{32}$/, loose: null },
    { id: "openai", label: "OpenAI", routable: true, free: "مدفوع",
      strict: /^sk-(proj-[A-Za-z0-9_-]{40,}|[A-Za-z0-9]{40,})$/, loose: /^sk-(proj-)?[A-Za-z0-9_-]{20,}$/ },
    { id: "deepseek", label: "DeepSeek", routable: true, free: "مدفوع (رخيص)",
      strict: /^sk-[a-f0-9]{32}$/, loose: null }
  ];

  /* مفاتيح ممنوعة في المتصفح خالص */
  var FORBIDDEN = [
    { id: "aws", label: "AWS", test: /^(AKIA|ASIA|AGPA|AIDA|AROA)[A-Z0-9]{16}$/,
      why: "ده مفتاح وصول AWS — بيدّي صلاحية على حسابك كله، ومكانه سيرفر مش متصفح." },
    { id: "pem", label: "مفتاح خاص", test: /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
      why: "ده مفتاح خاص (private key) — سري، ومكانه مش المتصفح." },
    { id: "gcp", label: "Google service account", test: /"type"\s*:\s*"service_account"/,
      why: "ده مفتاح حساب خدمة جوجل — صلاحيات واسعة، ومكانه سيرفر." }
  ];

  function byId(id) {
    for (var i = 0; i < LIST.length; i += 1) if (LIST[i].id === id) return LIST[i];
    return null;
  }
  function mask(key) {
    var k = String(key || "");
    if (k.length <= 10) return "…";
    return k.slice(0, 4) + "…" + k.slice(-3);
  }

  function supabaseInfo(key) {
    var parts = String(key).split(".");
    if (parts.length !== 3) return null;
    var payload = b64url(parts[1]);
    if (!payload) return null;
    try {
      var data = JSON.parse(payload);
      if (!data || !data.role) return null;
      return { role: data.role, ref: data.ref || "" };
    } catch (e) { return null; }
  }

  /* التعرّف: محلي بالكامل، من غير أي نداء شبكة */
  function detect(rawKey) {
    var key = String(rawKey || "").trim().replace(/^Bearer\s+/i, "");
    if (!key) return { ok: false, kind: "empty", reason: "المفتاح فاضي." };

    for (var f = 0; f < FORBIDDEN.length; f += 1) {
      if (FORBIDDEN[f].test.test(key)) {
        return { ok: false, kind: "forbidden", label: FORBIDDEN[f].label, reason: FORBIDDEN[f].why };
      }
    }
    if (/\s/.test(key)) return { ok: false, kind: "format", reason: "المفتاح فيه مسافات — انسخه كامل من غير مسافات." };

    var sb = supabaseInfo(key);
    if (sb) {
      if (sb.role === "service_role") {
        return {
          ok: false, kind: "forbidden", label: "Supabase service_role",
          reason: "ده مفتاح service_role: بيلغي حماية قاعدة البيانات كلها. مينفعش يتحفظ في متصفح — استخدم مفتاح anon بداله."
        };
      }
      if (sb.role !== "anon") {
        return { ok: false, kind: "forbidden", label: "Supabase (" + sb.role + ")", reason: "الدور " + sb.role + " مش مسموح في المتصفح." };
      }
      return { ok: true, kind: "strict", provider: "supabase", label: "Supabase", free: "مجاني ٥٠٠ ميجا", routable: false,
        detail: "مشروع " + (sb.ref || "؟") + " — دور anon" };
    }

    var strict = LIST.filter(function (p) { return p.strict && p.strict.test(key); });
    var loose = LIST.filter(function (p) { return p.loose && p.loose.test(key); });

    if (strict.length === 1) {
      var one = strict[0];
      return { ok: true, kind: "strict", provider: one.id, label: one.label, free: one.free, routable: !!one.routable,
        detail: "من شكل المفتاح، ومفيش أي مزوّد تاني بيطابق الشكل ده" };
    }
    if (strict.length > 1 || loose.length > 1) {
      var names = (strict.length ? strict : loose).map(function (p) { return { id: p.id, label: p.label }; });
      return {
        ok: false, kind: "ambiguous", candidates: names,
        reason: "شكل المفتاح ده بينطبق على أكتر من مزوّد (" + names.map(function (n) { return n.label; }).join(" · ") + "). اختار صاحبه — ومش هحفظ ولا هبعت حاجة قبل ما تختار."
      };
    }
    if (loose.length === 1) {
      var cand = loose[0];
      return {
        ok: false, kind: "ambiguous", candidates: [{ id: cand.id, label: cand.label }],
        reason: "المفتاح قريب من شكل " + cand.label + " بس مش مطابق تمامًا. لو هو ده، اختاره — ومش هبعت ولا أحفظ حاجة قبل ما تأكد."
      };
    }
    return { ok: false, kind: "unknown", reason: "المفتاح ده شكله مش معروف. اتأكد إنك نسخته كامل، أو إنه من مزوّد مش في اللستة." };
  }

  /* الحفظ: ذاكرة الصفحة فقط */
  function save(key, info) {
    var provider = info && info.provider;
    var p = byId(provider);
    if (!p) return { ok: false, reason: "مزوّد غير معروف." };
    MEM[provider] = {
      id: provider,
      label: p.label,
      key: String(key || "").trim(),
      masked: mask(key),
      free: p.free || "",
      routable: !!p.routable,
      at: new Date().toISOString()
    };
    if (root.CoreAgent && root.CoreAgent.setMemoryKey) {
      root.CoreAgent.setMemoryKey(provider, MEM[provider].key);
    }
    return { ok: true, entry: MEM[provider] };
  }
  function list() {
    return Object.keys(MEM).map(function (id) { return MEM[id]; });
  }
  function get(provider) {
    return MEM[provider] ? MEM[provider].key : "";
  }
  function remove(id) {
    delete MEM[id];
    if (root.CoreAgent && root.CoreAgent.setMemoryKey) root.CoreAgent.setMemoryKey(id, "");
    return list();
  }
  function clearAll() {
    Object.keys(MEM).forEach(function (id) { delete MEM[id]; });
  }

  /* تنضيف أي مفاتيح قديمة اتخزنت بالغلط في المتصفح */
  function purgeLegacy() {
    var removed = 0;
    try {
      var raw = root.localStorage.getItem("agent.keys.v1");
      if (raw) { root.localStorage.removeItem("agent.keys.v1"); removed += 1; }
      var models = root.localStorage.getItem("agent.models.v1");
      if (models) {
        var parsed = JSON.parse(models);
        var changed = false;
        Object.keys(parsed || {}).forEach(function (field) {
          if (/Key$/.test(field) && parsed[field]) { parsed[field] = ""; changed = true; }
        });
        if (changed) {
          root.localStorage.setItem("agent.models.v1", JSON.stringify(parsed));
          removed += 1;
        }
      }
    } catch (e) {}
    return removed;
  }

  root.CoreKeys = {
    detect: detect,
    save: save,
    list: list,
    get: get,
    remove: remove,
    clearAll: clearAll,
    purgeLegacy: purgeLegacy,
    mask: mask,
    providers: LIST
  };
})(window);
