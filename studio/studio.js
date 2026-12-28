/* ============================================================
   استوديو البناء — مستر يوسف
   ------------------------------------------------------------
   بتوصف برنامج بالعربي، الاستوديو يكلّم الموديل بمفتاحك المجاني
   اللي محفوظ في المتصفح، ويرجّع ملف HTML واحد كامل، يتعرض في
   معاينة معزولة، وتقدر تعدّل عليه بالكلام، وتحفظه وتنزّله.

   قواعد ثابتة في الملف ده:
   - المفتاح بيتقرا من متصفحك، وبيتبعت للمزوّد بتاعه بس. مفيش أي
     طلب لسيرفر تاني، ومفيش أي مفتاح بيتكتب في الشاشة أو في اللوج.
   - المفاتيح المجانية بس. المدفوع ما بيتلمسش إلا لو «اسمح بالمدفوع»
     في التطبيق مفتوح، والمفتاح المدفوع أصلًا مش بيتحفظ على الجهاز.
   - لو حصلت مشكلة، بنقول السبب بكلام واضح — مش بنقول «تم» ونخلّص.
   ============================================================ */

(function () {
  "use strict";

  var $ = function (id) { return document.getElementById(id); };

  /* ---------- المزوّدون (نفس مزوّدي التطبيق) ---------- */

  var PROVIDERS = {
    groq: {
      id: "groq", label: "Groq", free: true, shape: "openai",
      url: "https://api.groq.com/openai/v1/chat/completions",
      models: ["openai/gpt-oss-120b", "openai/gpt-oss-20b", "llama-3.3-70b-versatile"],
      keys: ["core.key.groq"]
    },
    google: {
      id: "google", label: "Gemini", free: true, shape: "gemini",
      url: "https://generativelanguage.googleapis.com/v1beta/models/",
      models: ["gemini-flash-lite-latest", "gemini-flash-latest"],
      keys: ["core.key.google"]
    },
    openrouter_free: {
      id: "openrouter_free", label: "OpenRouter", free: true, shape: "openai",
      url: "https://openrouter.ai/api/v1/chat/completions",
      models: ["google/gemma-4-31b-it:free", "z-ai/glm-5.3:free", "nvidia/nemotron-3-ultra-550b-a55b:free"],
      keys: ["core.key.openrouter_free"]
    },
    openrouter: {
      id: "openrouter", label: "OpenRouter المدفوع", free: false, shape: "openai",
      url: "https://openrouter.ai/api/v1/chat/completions",
      models: ["anthropic/claude-sonnet-4.5", "deepseek/deepseek-chat"],
      keys: ["core.key.openrouter_paid"]
    }
  };

  var ORDER = ["groq", "google", "openrouter_free", "openrouter"];
  var MAX_TOKENS = 7000;
  var TIMEOUT_MS = 240000;

  var PKEY = "studio.projects.v1";
  var LKEY = "studio.last";
  var MAX_PROJECTS = 30;

  /* ---------- نصوص الموديل ---------- */

  var SYSTEM = [
    "انت مهندس برمجيات بتكتب برامج ويب كاملة بالعربي المصري لصاحب مشروع مش مبرمج.",
    "بتاخد وصف بالعربي، وبترجّع برنامج شغال فعلًا — مش نموذج ولا شكل ولا كلام عن الكود.",
    "",
    "قواعد لازم تلتزم بيها كلها:",
    "1) ترجّع ملف HTML واحد كامل، من <!doctype html> لحد </html>. ممنوع أي كلام قبله أو بعده، وممنوع ``` أو أي شرح.",
    "2) كل حاجة جوه الملف: CSS في <style> وJavaScript في <script>. ممنوع أي مكتبة خارجية، ممنوع CDN، ممنوع خط من الإنترنت، ممنوع صورة من لينك. استخدم إيموجي أو SVG مرسوم جوه الملف.",
    "3) <html lang=\"ar\" dir=\"rtl\">، والواجهة كلها بالعربي. موبايل أولاً: تشتغل من 360px وتتحمل على الكمبيوتر.",
    "4) كل زرار وكل خانة لازم تشتغل فعلًا. مفيش «قريبًا»، مفيش زرار فاضي، مفيش بيانات مكانها.",
    "5) البيانات بتتحفظ على جهاز صاحب البرنامج. استخدم اللفة دي بالظبط:",
    "   function load(k){ try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }",
    "   function save(k, v){ try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }",
    "   وخزّن نسخة في متغير في الذاكرة كمان، واقرا منها لو التخزين مش متاح، عشان البرنامج يشتغل في أي حال.",
    "6) ابدأ ببيانات تجريبية معقولة (٢ أو ٣ صفوف) عشان الشاشة تبان شغالة، وخلي المستخدم يقدر يمسحها ويضيف غيرها.",
    "7) تصميم نضيف ومريح: مسافات واسعة، خط واضح، أزرار كبيرة تنفع بالإصبع، تباين كويس، وحركة خفيفة. بلاش ألوان صارخة أو مؤثرات زيادة.",
    "7-أ) ابدأ الـCSS بـ *{box-sizing:border-box}، وخلي أي input أو select أو button بـ max-width:100% وmin-width:0 عشان ما يكسرش الشاشة على الموبايل. وأي جدول عريض خليه جوه حاوية فيها overflow-x:auto.",
    "8) ممنوع أي مفتاح API أو توكن أو كلمة سر جوه الكود. ممنوع أي طلب شبكة لسيرفر خارجي.",
    "9) الفلوس بالجنيه المصري لو الكلام عن فلوس، والتواريخ بالعربي.",
    "10) خلي الملف أقل من ٤٠٠ سطر وكثيف من غير تكرار، عشان ما يتقطعش.",
    "",
    "شكل البرنامج: هيدر باسم البرنامج، الشاشة الرئيسية فيها اللي محتاجه فعلًا، وأزرار واضحة. الفواتير والتقارير والحسابات لو اتطلبت لازم تتحسب صح وتطبع صح.",
    "راجع الكود في دماغك قبل ما تكتب: كل id مستخدم موجود في الصفحة، كل listener متوصّل بعنصر موجود، ومفيش خطأ واحد يمنع الصفحة من الشغل."
  ].join("\n");

  function firstPrompt(desc) {
    return "اعمل البرنامج ده بالكامل:\n" + desc;
  }

  function changePrompt(code, change) {
    return "ده كود البرنامج الحالي:\n<<<\n" + code + "\n>>>\n\n" +
      "المطلوب: " + change + "\n\n" +
      "رجّع الملف كامل بعد التعديل. غيّر اللي اتطلب بس، وسيب الباقي زي ما هو بالظبط، واتأكد إن كل حاجة لسه شغالة.";
  }

  /* ---------- الحالة ---------- */
  var lastSig = "";

  var state = {
    projects: [],
    current: null,
    busy: false,
    controller: null,
    view: "preview",
    phone: false
  };

  /* ---------- أدوات صغيرة ---------- */

  var toastTimer = null;
  function toast(text) {
    var t = $("toast");
    t.textContent = text;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.hidden = true; }, 2600);
  }

  function uid() {
    return "p" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  }

  function nowISO() { return new Date().toISOString(); }

  function fmtDate(iso) {
    try {
      var d = new Date(iso);
      return d.toLocaleDateString("ar-EG", { day: "numeric", month: "long" }) + " · " +
        d.toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" });
    } catch (e) { return ""; }
  }

  function nameFrom(text) {
    var t = String(text || "").replace(/\s+/g, " ").trim();
    if (!t) return "برنامج جديد";
    var cut = t.slice(0, 46);
    if (t.length > 46) cut += "…";
    return cut;
  }

  function slug(name) {
    return String(name || "app").replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, "-").slice(0, 40) || "app";
  }

  /* ---------- المفاتيح ---------- */

  function lsGet(k) {
    try { return localStorage.getItem(k); } catch (e) { return null; }
  }

  /* المفتاح بيتحفظ في نفس مخزن مفاتيح المنصة (core.keys.v1) — مش خزنة تانية */
  function saveInlineKey() {
    var el = $("nokey-in");
    var v = el ? String(el.value || "").trim() : "";
    if (v.length < 12) { toast("المفتاح قصير — الصق المفتاح كامل"); if (el) el.focus(); return; }
    var list = [];
    try { var raw = lsGet("core.keys.v1"); var p = raw ? JSON.parse(raw) : []; if (Array.isArray(p)) list = p; } catch (e) { list = []; }
    var row = { id: "k" + Date.now().toString(36), provider: "groq", key: v, role: "chat", tested: false, added: nowISO() };
    list.unshift(row);
    try {
      localStorage.setItem("core.keys.v1", JSON.stringify(list.slice(0, 20)));
      localStorage.setItem("core.keys.active", row.id);
    } catch (e) { toast("المتصفح رافض يحفظ المفتاح"); return; }
    if (el) el.value = "";
    renderAll();
    toast("المفتاح اتحفظ — جاهز للبناء");
  }

  function paidAllowed() {
    var v = lsGet("core.tools.paid");
    return v === "1" || v === "true" || v === "on";
  }

  function readKeys() {
    var out = [];
    var active = "";
    try { active = String(lsGet("core.keys.active") || ""); } catch (e) { active = ""; }

    var list = [];
    var raw = lsGet("core.keys.v1");
    if (raw) {
      try {
        var parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) list = parsed;
      } catch (e) { list = []; }
    }

    list.forEach(function (row) {
      if (!row || row.bad || !row.key) return;
      if (!PROVIDERS[row.provider]) return;
      out.push({
        provider: row.provider,
        key: String(row.key).trim(),
        role: row.role === "projects" ? "projects" : "chat",
        id: row.id || "",
        tested: row.tested === true,
        active: !!row.id && row.id === active
      });
    });

    // المفاتيح القديمة (قبل لستة المفاتيح)
    ORDER.forEach(function (pid) {
      PROVIDERS[pid].keys.forEach(function (store) {
        var v = String(lsGet(store) || "").trim();
        if (v.length < 8) return;
        var dup = out.some(function (o) { return o.provider === pid && o.key === v; });
        if (!dup) out.push({ provider: pid, key: v, role: "chat", id: "", tested: false, active: false });
      });
    });

    return out;
  }

  // ترتيب المرشّحين: النشط، وبعده «للمشاريع»، وبعده المُختبَر، وبعده المجاني
  function candidates() {
    var keys = readKeys();
    var paid = paidAllowed();
    var usable = keys.filter(function (k) {
      var p = PROVIDERS[k.provider];
      return p && (p.free || paid);
    });
    usable.sort(function (a, b) {
      var pa = PROVIDERS[a.provider], pb = PROVIDERS[b.provider];
      if (pa.free !== pb.free) return pa.free ? -1 : 1;
      if (a.active !== b.active) return a.active ? -1 : 1;
      if (a.role !== b.role) return a.role === "projects" ? -1 : 1;
      if (a.tested !== b.tested) return a.tested ? -1 : 1;
      return ORDER.indexOf(a.provider) - ORDER.indexOf(b.provider);
    });

    var out = [];
    var seen = {};
    usable.forEach(function (k) {
      if (seen[k.provider]) return;
      seen[k.provider] = true;
      var p = PROVIDERS[k.provider];
      p.models.slice(0, 2).forEach(function (m) {
        out.push({ provider: p, key: k.key, model: m });
      });
    });
    return out;
  }

  function renderKeyChip() {
    var chip = $("keychip");
    var cands = candidates();
    if (!cands.length) {
      chip.textContent = "مفيش مفتاح";
      chip.classList.add("bad");
      return;
    }
    chip.classList.remove("bad");
    chip.innerHTML = "الموديل: <b>" + escapeHtml(cands[0].provider.label) + "</b>";
  }

  function escapeHtml(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  /* ---------- نداء المزوّد ---------- */

  function httpError(res, p) {
    return res.text().then(function (detail) {
      var msg = "";
      try {
        var j = JSON.parse(detail);
        var inner = (j && j.error && (j.error.message || j.error)) || (j && j.message) || "";
        msg = typeof inner === "string" ? inner : JSON.stringify(inner);
      } catch (e) { msg = detail || ""; }
      msg = String(msg).replace(/\s+/g, " ").slice(0, 150);

      var status = res.status;
      var base;
      if (status === 401 || status === 403) base = "المفتاح مرفوض عند " + p.label + " — يا إما مش منسوخ كامل، يا إما اتقفل أو مش مفعّل.";
      else if (status === 429) base = "خلص الحد المجاني بتاع " + p.label + " دلوقتي. استنى دقيقة وجرب تاني (أو بكرة لو الحد يومي).";
      else if (status === 402) base = "الحساب عند " + p.label + " مش عليه رصيد كفاية.";
      else if (status === 400 || status === 404 || status === 422) base = p.label + " رفض الطلب — يمكن الموديل مش متاح على مفتاحك.";
      else if (status >= 500) base = p.label + " نفسه واقع دلوقتي، مش مشكلة في مفتاحك.";
      else base = p.label + " رفض الطلب (كود " + status + ").";

      var err = new Error(base + (msg ? " الرسالة: «" + msg + "»" : ""));
      err.status = status;
      err.kind = (status === 429) ? "rate" : ((status === 401 || status === 403) ? "auth" : (status >= 500 ? "server" : "model"));
      return err;
    });
  }

  function callOpenAI(cand, messages, onDelta, signal) {
    var p = cand.provider;
    return fetch(p.url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": "Bearer " + cand.key },
      body: JSON.stringify({
        model: cand.model,
        messages: messages,
        temperature: 0.35,
        max_tokens: MAX_TOKENS,
        stream: true
      }),
      signal: signal
    }).then(function (res) {
      if (!res.ok) return httpError(res, p).then(function (e) { throw e; });
      var type = (res.headers.get("content-type") || "").toLowerCase();
      if (type.indexOf("text/event-stream") === -1 || !res.body) {
        return res.json().then(function (data) {
          var ch = data && data.choices && data.choices[0];
          var text = (ch && ch.message && ch.message.content) || "";
          if (text) onDelta(text);
          return { text: text, finish: (ch && ch.finish_reason) || "" };
        });
      }
      var reader = res.body.getReader();
      var dec = new TextDecoder();
      var buf = "";
      var text = "";
      var finish = "";
      function pump() {
        return reader.read().then(function (r) {
          if (r.done) return { text: text, finish: finish };
          buf += dec.decode(r.value, { stream: true });
          var chunks = buf.split("\n\n");
          buf = chunks.pop();
          chunks.forEach(function (block) {
            block.split("\n").forEach(function (line) {
              var ln = line.trim();
              if (ln.indexOf("data:") !== 0) return;
              var payload = ln.slice(5).trim();
              if (!payload || payload === "[DONE]") return;
              var json;
              try { json = JSON.parse(payload); } catch (e) { return; }
              var ch = json.choices && json.choices[0];
              if (ch && ch.finish_reason) finish = ch.finish_reason;
              var d = ch && ch.delta && ch.delta.content;
              if (d) { text += d; onDelta(d); }
            });
          });
          return pump();
        });
      }
      return pump();
    });
  }

  function callGemini(cand, messages, onDelta, signal) {
    var p = cand.provider;
    var sys = messages[0].content;
    var user = messages[1].content;
    var url = p.url + cand.model + ":generateContent?key=" + encodeURIComponent(cand.key);
    return fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: sys }] },
        contents: [{ role: "user", parts: [{ text: user }] }],
        generationConfig: { temperature: 0.35, maxOutputTokens: MAX_TOKENS }
      }),
      signal: signal
    }).then(function (res) {
      if (!res.ok) return httpError(res, p).then(function (e) { throw e; });
      return res.json().then(function (data) {
        var c = data && data.candidates && data.candidates[0];
        var text = ((c && c.content && c.content.parts) || []).map(function (x) { return x.text || ""; }).join("");
        if (text) onDelta(text);
        return { text: text, finish: (c && c.finishReason === "MAX_TOKENS") ? "length" : "" };
      });
    });
  }

  function generate(messages, onDelta, signal) {
    var cands = candidates();
    if (!cands.length) {
      var e = new Error("مفيش مفتاح موديل محفوظ في المتصفح. افتح التطبيق → ⚙️ → حط مفتاح Groq المجاني، وارجع هنا.");
      e.kind = "nokey";
      return Promise.reject(e);
    }
    var lastError = null;

    function step(i) {
      if (i >= cands.length) {
        return Promise.reject(lastError || new Error("مفيش مزوّد ردّ على الطلب."));
      }
      var cand = cands[i];
      var run = cand.provider.shape === "gemini" ? callGemini : callOpenAI;
      return run(cand, messages, onDelta, signal).then(function (out) {
        if (!out.text || !out.text.trim()) {
          lastError = new Error(cand.provider.label + " رجّع رد فاضي. جرّب تاني.");
          return step(i + 1);
        }
        return { text: out.text, finish: out.finish, provider: cand.provider.label, model: cand.model };
      }).catch(function (err) {
        if (err && err.name === "AbortError") throw err;
        lastError = err;
        // 401/403/429/5xx: مش مشكلة موديل — بنجرّب المزوّد اللي بعده
        return step(i + 1);
      });
    }
    return step(0);
  }

  /* ---------- تنظيف الرد ---------- */

  function extractHtml(raw) {
    var t = String(raw || "").trim();
    t = t.replace(/^```[a-zA-Z]*\s*/, "").replace(/```\s*$/, "");
    var start = t.search(/<!doctype html|<html[\s>]/i);
    if (start > 0) t = t.slice(start);
    var end = t.toLowerCase().lastIndexOf("</html>");
    if (end !== -1) t = t.slice(0, end + 7);
    return t.trim();
  }

  function checkHtml(code, finish) {
    if (!code || code.length < 300) {
      throw new Error("الرد جه ناقص أو فاضي. جرّب تاني، ولو اتكرر بسّط الطلب.");
    }
    if (!/<html[\s>]/i.test(code)) {
      throw new Error("الرد مش ملف HTML كامل. جرّب تاني.");
    }
    if (!/<\/html>\s*$/i.test(code)) {
      if (finish === "length") {
        throw new Error("الرد طويل واتقطع قبل ما يخلص. بسّط الطلب (مثلًا: «برنامج فواتير بسيط») أو اطلبه على مراحل.");
      }
      throw new Error("الرد مش مكتمل — آخر الملف ناقص. جرّب تاني.");
    }
    if (/<script[^>]+src=/i.test(code)) {
      throw new Error("البرنامج رجّع بمكتبة خارجية، وده ممنوع عشان يشتغل أوفلاين. جرّب تاني.");
    }
    return true;
  }

  /* ---------- التخزين ---------- */

  function loadProjects() {
    var raw = lsGet(PKEY);
    if (!raw) return [];
    try {
      var arr = JSON.parse(raw);
      if (!Array.isArray(arr)) return [];
      return arr.filter(function (p) { return p && p.id && (typeof p.code === "string" || typeof p.desc === "string"); });
    } catch (e) { return []; }
  }

  function saveProjects() {
    state.projects.sort(function (a, b) { return String(b.updated).localeCompare(String(a.updated)); });
    if (state.projects.length > MAX_PROJECTS) state.projects = state.projects.slice(0, MAX_PROJECTS);
    var text = JSON.stringify(state.projects);
    try {
      localStorage.setItem(PKEY, text);
      lastSig = projectsSig(state.projects);
      return true;
    } catch (e) {
      // المساحة اتملت: بنشيل الأقدم ونحاول تاني
      state.projects = state.projects.slice(0, 10);
      try {
        localStorage.setItem(PKEY, JSON.stringify(state.projects));
        toast("المساحة اتملت — شلت أقدم مشاريع.");
        return true;
      } catch (e2) {
        toast("مش قادر أحفظ على الجهاز — المساحة اتملت.");
        return false;
      }
    }
  }

  function upsert(project) {
    project.updated = nowISO();
    var i = -1;
    state.projects.forEach(function (p, idx) { if (p.id === project.id) i = idx; });
    if (i === -1) state.projects.unshift(project);
    else state.projects[i] = project;
    saveProjects();
    try { localStorage.setItem(LKEY, project.id); } catch (e) {}
  }

  /* ---------- المسودة: المشروع بيتحفظ قبل البناء ---------- */
  var draftTimer = null;

  function saveDraft() {
    var text = String($("desc").value || "").trim();
    var p = state.current;
    if (!p) {
      if (!text) return;
      p = { id: uid(), name: nameFrom(text), code: "", desc: text, thread: [], created: nowISO(), updated: nowISO() };
      state.current = p;
      state.projects.unshift(p);
      try { localStorage.setItem(LKEY, p.id); } catch (e) {}
    } else {
      p.desc = text;
      if (!p.code) {
        var nm = nameFrom(text);
        if (nm) p.name = nm;
      }
    }
    p.updated = nowISO();
    saveProjects();
    renderProjectRow();
    renderProjects();
  }

  function scheduleDraft() {
    clearTimeout(draftTimer);
    draftTimer = setTimeout(saveDraft, 800);
  }

  /* ---------- الواجهة ---------- */

  function renderThread() {
    var box = $("thread");
    var p = state.current;
    if (!p || !p.thread || !p.thread.length) {
      box.hidden = true;
      box.innerHTML = "";
      return;
    }
    box.hidden = false;
    box.innerHTML = p.thread.map(function (m) {
      var cls = m.role === "me" ? "me" : "ai";
      if (m.err) cls += " err";
      var who = m.role === "me" ? "إنت" : (m.err ? "مشكلة" : "الاستوديو");
      return '<div class="msg ' + cls + '"><span class="who">' + who + "</span>" + escapeHtml(m.text) + "</div>";
    }).join("");
  }

  function renderProjectRow() {
    var p = state.current;
    var row = $("prow");
    if (!p) { row.hidden = true; return; }
    row.hidden = false;
    $("pname").textContent = p.name;
    if (p.code) {
      $("desc").placeholder = "مثال: خلي الألوان زرقا، ضيف بحث بالاسم، وضيف زرار طباعة الفاتورة";
      $("lbl").textContent = "عدّل على البرنامج بالكلام";
      $("buildBtn").textContent = "عدّل";
    } else {
      $("desc").placeholder = "مثال: عايز برنامج لمحل حلويات — أصناف وأسعار، فاتورة، وتقرير يومي";
      $("lbl").textContent = "اوصف البرنامج اللي في دماغك";
      $("buildBtn").textContent = "ابني البرنامج";
    }
  }

  function renderProjects() {
    var list = $("plist");
    var empty = $("pempty");
    var items = state.projects.slice(0, MAX_PROJECTS);
    $("pcount").textContent = items.length ? String(items.length) : "";
    if (!items.length) {
      list.innerHTML = "";
      empty.hidden = false;
      return;
    }
    empty.hidden = true;
    list.innerHTML = items.map(function (p) {
      var active = state.current && state.current.id === p.id;
      return '<div class="pitem" data-id="' + p.id + '">' +
        '<button class="popen" type="button" data-act="open">' +
        '<span class="pname">' + escapeHtml(p.name) + (active ? " •" : "") + "</span>" +
        '<span class="pmeta">' + escapeHtml(fmtDate(p.updated)) + (p.code ? "" : " · مسودة") + "</span>" +
        "</button>" +
        '<div class="pacts">' +
        '<button class="btn sm icon" type="button" data-act="dl" title="نزّل الملف">⬇</button>' +
        '<button class="btn sm icon" type="button" data-act="del" title="امسح">🗑</button>' +
        "</div></div>";
    }).join("");
  }

  function renderPreview() {
    var p = state.current;
    var frame = $("frame");
    var blank = $("blank");
    var code = $("code");
    if (!p || !p.code) {
      frame.hidden = true;
      code.hidden = true;
      blank.hidden = false;
      return;
    }
    blank.hidden = true;
    if (state.view === "code") {
      frame.hidden = true;
      code.hidden = false;
      if (code.value !== p.code) code.value = p.code;
    } else {
      code.hidden = true;
      frame.hidden = false;
      if (frame.getAttribute("data-src") !== p.code) {
        frame.setAttribute("data-src", p.code);
        frame.srcdoc = p.code;
      }
    }
  }

  function renderAll() {
    renderThread();
    renderProjectRow();
    renderProjects();
    renderPreview();
    renderKeyChip();
    var hasKey = candidates().length > 0;
    $("nokey").hidden = hasKey;
  }

  function setBusy(on) {
    state.busy = on;
    $("buildBtn").disabled = on;
    $("stopBtn").hidden = !on;
    $("progress").hidden = !on;
    $("desc").disabled = on;
  }

  function setProgress(text) {
    $("ptext").innerHTML = text;
  }

  /* ---------- التشغيل ---------- */

  function pushMsg(project, role, text, err) {
    project.thread = project.thread || [];
    project.thread.push({ role: role, text: text, err: !!err });
  }

  function run(kind) {
    if (state.busy) return;
    var desc = $("desc");
    var text = desc.value.trim();
    if (!text) { desc.focus(); return; }

    if (!candidates().length) {
      $("nokey").hidden = false;
      toast("محتاج مفتاح موديل الأول");
      return;
    }

    var project = state.current;
    if (kind === "change" && (!project || !project.code)) kind = "new";
    if (kind === "new") {
      if (project && !project.code) {
        /* مسودة محفوظة: بنكمّل عليها بدل ما نعمل مشروع تاني */
        project.name = nameFrom(text) || project.name;
        state.current = project;
      } else {
        project = { id: uid(), name: nameFrom(text), code: "", thread: [], created: nowISO(), updated: nowISO() };
        state.current = project;
      }
    }
    project.desc = text;

    var messages = kind === "new"
      ? [{ role: "system", content: SYSTEM }, { role: "user", content: firstPrompt(text) }]
      : [{ role: "system", content: SYSTEM }, { role: "user", content: changePrompt(project.code, text) }];

    pushMsg(project, "me", text);
    desc.value = "";
    setBusy(true);
    setProgress("بيفكر…");
    renderThread();
    renderProjectRow();

    var chars = 0;
    var lastPaint = 0;
    var controller = new AbortController();
    state.controller = controller;
    var timer = setTimeout(function () { try { controller.abort(); } catch (e) {} }, TIMEOUT_MS);

    generate(messages, function (delta) {
      chars += delta.length;
      var now = Date.now();
      if (now - lastPaint > 140) {
        lastPaint = now;
        setProgress("بيكتب البرنامج… <b>" + chars.toLocaleString("ar-EG") + "</b> حرف");
      }
    }, controller.signal).then(function (out) {
      clearTimeout(timer);
      setProgress("بيراجع ويجهّز المعاينة…");
      var code = extractHtml(out.text);
      checkHtml(code, out.finish);

      project.code = code;
      project.name = kind === "new" ? nameFrom(text) : project.name;
      pushMsg(project, "ai", (kind === "new" ? "اتبنى ✓ " : "اتعدّل ✓ ") + "— شغال في المعاينة. لو عايز تغيير، اكتبه هنا.");
      upsert(project);
      setBusy(false);
      state.view = "preview";
      syncSeg();
      renderAll();
      toast("جاهز ✓");
      if (window.innerWidth < 900) {
        var stage = document.querySelector(".stage");
        if (stage) stage.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    }).catch(function (err) {
      clearTimeout(timer);
      setBusy(false);
      var reason = (err && err.message) ? err.message : "حصلت مشكلة مش معروفة.";
      if (err && err.name === "AbortError") reason = "وقفت الطلب. مفيش حاجة اتغيرت.";
      pushMsg(project, "ai", reason, true);
      if (!project.code && !project.desc) {
        // مشروع لسه ما اتبناش ومفيش فيه كلام: بنشيله من اللستة
        state.projects = state.projects.filter(function (p) { return p.id !== project.id; });
      } else if (!project.code) {
        // المسودة بتفضل محفوظة عشان الكلام اللي كتبه مايضيعش
        saveProjects();
      }
      renderAll();
      toast("ماحصلش — شوف السبب تحت");
    }).then(function () {
      state.controller = null;
      setProgress("");
    });
  }

  /* ---------- المعاينة والكود ---------- */

  function syncSeg() {
    Array.prototype.forEach.call(document.querySelectorAll(".seg-btn"), function (b) {
      b.classList.toggle("on", b.getAttribute("data-view") === state.view);
    });
    document.querySelector(".stage").classList.toggle("phone", !!state.phone);
  }

  var codeTimer = null;
  function onCodeInput() {
    if (!state.current) return;
    clearTimeout(codeTimer);
    codeTimer = setTimeout(function () {
      if (!state.current) return;
      var val = $("code").value;
      state.current.code = val;
      state.current.updated = nowISO();
      saveProjects();
      $("frame").setAttribute("data-src", "");
      renderPreview();
      toast("اتحدّثت المعاينة");
    }, 1000);
  }

  function download() {
    var p = state.current;
    if (!p || !p.code) return;
    var blob = new Blob([p.code], { type: "text/html;charset=utf-8" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = slug(p.name) + ".html";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 5000);
  }

  /* ---------- الربط ---------- */

  function bind() {
    $("composer").addEventListener("submit", function (e) {
      e.preventDefault();
      run(state.current && state.current.code ? "change" : "new");
    });

    var ksave = $("nokey-save");
    if (ksave) ksave.addEventListener("click", saveInlineKey);
    var kin = $("nokey-in");
    if (kin) kin.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); saveInlineKey(); } });

    $("desc").addEventListener("keydown", function (e) {
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
        e.preventDefault();
        run(state.current && state.current.code ? "change" : "new");
      }
    });

    $("desc").addEventListener("input", scheduleDraft);

    $("stopBtn").addEventListener("click", function () {
      if (state.controller) { try { state.controller.abort(); } catch (e) {} }
    });

    $("newBtn").addEventListener("click", function () {
      state.current = null;
      state.view = "preview";
      $("desc").value = "";
      $("desc").placeholder = "مثال: عايز برنامج لمحل حلويات — أصناف وأسعار، فاتورة، وتقرير يومي";
      $("lbl").textContent = "اوصف البرنامج اللي في دماغك";
      $("buildBtn").textContent = "ابني البرنامج";
      try { localStorage.removeItem(LKEY); } catch (e) {}
      syncSeg();
      renderAll();
      $("desc").focus();
    });

    Array.prototype.forEach.call(document.querySelectorAll(".tab"), function (tab) {
      tab.addEventListener("click", function () {
        var name = tab.getAttribute("data-tab");
        Array.prototype.forEach.call(document.querySelectorAll(".tab"), function (t) { t.classList.toggle("on", t === tab); });
        $("pane-build").hidden = name !== "build";
        $("pane-projects").hidden = name !== "projects";
        if (name === "projects") renderProjects();
      });
    });

    Array.prototype.forEach.call(document.querySelectorAll(".seg-btn"), function (b) {
      b.addEventListener("click", function () {
        state.view = b.getAttribute("data-view");
        syncSeg();
        renderPreview();
      });
    });

    $("reloadBtn").addEventListener("click", function () {
      if (state.view === "code") {
        onCodeInputNow();
        state.view = "preview";
        syncSeg();
      }
      var f = $("frame");
      f.setAttribute("data-src", "");
      renderPreview();
      toast("اتحدّثت");
    });

    $("dlBtn").addEventListener("click", download);

    $("devBtn").addEventListener("click", function () {
      state.phone = !state.phone;
      $("devBtn").textContent = state.phone ? "▮" : "▭";
      $("devBtn").title = state.phone ? "عرض عريض" : "عرض الموبايل";
      syncSeg();
    });

    /* فتح المعاينة في تاب لوحده — الزرار كان موجود من غير أي كود */
    $("openBtn").addEventListener("click", function () {
      var p = state.current;
      if (!p || !p.code) { toast("مفيش برنامج مفتوح — ابنِ برنامج الأول"); return; }
      var url = "";
      try {
        url = URL.createObjectURL(new Blob([p.code], { type: "text/html;charset=utf-8" }));
        var w = window.open(url, "_blank");
        if (!w) { toast("المتصفح منع فتح تاب جديد — اسمح بالنوافذ المنبثقة"); }
      } catch (e) {
        toast("مش قادر أفتح تاب جديد");
      }
      if (url) setTimeout(function () { try { URL.revokeObjectURL(url); } catch (e) {} }, 60000);
    });

    $("code").addEventListener("input", onCodeInput);

    $("plist").addEventListener("click", function (e) {
      var btn = e.target.closest("[data-act]");
      var item = e.target.closest(".pitem");
      if (!item) return;
      var id = item.getAttribute("data-id");
      var project = state.projects.filter(function (p) { return p.id === id; })[0];
      if (!project) return;
      var act = btn ? btn.getAttribute("data-act") : "open";
      if (act === "open") {
        state.current = project;
        $("desc").value = project.code ? "" : (project.desc || "");
        state.view = "preview";
        syncSeg();
        try { localStorage.setItem(LKEY, project.id); } catch (err) {}
        renderAll();
        Array.prototype.forEach.call(document.querySelectorAll(".tab"), function (t) {
          t.classList.toggle("on", t.getAttribute("data-tab") === "build");
        });
        $("pane-build").hidden = false;
        $("pane-projects").hidden = true;
        if (window.innerWidth < 900) {
          var stage = document.querySelector(".stage");
          if (stage) stage.scrollIntoView({ behavior: "smooth", block: "start" });
        }
      } else if (act === "dl") {
        var prev = state.current;
        state.current = project;
        download();
        state.current = prev;
      } else if (act === "del") {
        if (!confirm("تمسح «" + project.name + "»؟")) return;
        state.projects = state.projects.filter(function (p) { return p.id !== id; });
        if (state.current && state.current.id === id) state.current = null;
        saveProjects();
        renderAll();
        toast("اتمسح");
      }
    });

    // الضغط على اسم المشروع في اللستة = إعادة تسمية بالضغط الطويل على الاسم
    $("pname").addEventListener("click", function () {
      if (!state.current) return;
      var name = prompt("اسم المشروع", state.current.name);
      if (name && name.trim()) {
        state.current.name = name.trim().slice(0, 60);
        upsert(state.current);
        renderAll();
      }
    });
  }

  function onCodeInputNow() {
    if (!state.current) return;
    clearTimeout(codeTimer);
    state.current.code = $("code").value;
    state.current.updated = nowISO();
    saveProjects();
    $("frame").setAttribute("data-src", "");
    renderPreview();
  }

  /* ---------- البداية ---------- */

  function boot() {
    state.projects = loadProjects();
    bind();

    var last = "";
    try { last = String(lsGet(LKEY) || ""); } catch (e) { last = ""; }
    if (last) {
      var found = state.projects.filter(function (p) { return p.id === last; })[0];
      if (found) state.current = found;
    }

    // أمثلة جاهزة
    var IDEAS = [
      "برنامج لمحل حلويات: أصناف وأسعار، فاتورة، وتقرير يومي",
      "برنامج لمخزن: أصناف وكميات وحد أدنى، وتنبيه لما الصنف يخلص",
      "برنامج لعيادة: مرضى ومواعيد، وملاحظة لكل زيارة",
      "برنامج لمقاول: مقايسة بند بند، مصاريف، وربح كل مشروع"
    ];
    $("ideas").innerHTML = IDEAS.map(function (t) {
      return '<button class="idea" type="button">' + escapeHtml(t) + "</button>";
    }).join("");
    $("ideas").addEventListener("click", function (e) {
      var b = e.target.closest(".idea");
      if (!b) return;
      $("desc").value = b.textContent;
      $("desc").focus();
    });

    syncSeg();
    renderAll();
    if (state.current) {
      $("desc").value = state.current.desc || "";
      renderProjectRow();
    }
    if (state.current && state.current.code && window.innerWidth < 900) {
      var stage = document.querySelector(".stage");
      if (stage) stage.scrollIntoView({ block: "start" });
    }

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("sw.js", { scope: "./" }).catch(function () {});
    }
  }

  /* المزامنة بتحصل تحت الصفحة: data-api بيقرا ويكتب المخزن المحلي مباشرة.
     فبدل ما نستنى حدث، بنقارن المخزن باللي في الذاكرة كل شوية: لو السيرفر جاب
     نسخة أحدث، بنعرضها بدل ما نحفظ نسخة قديمة فوق اللي على السيرفر.
     مابنعملش أي حاجة طول ما فيه مسودة مستنية الحفظ. */
  function projectsSig(list) {
    return JSON.stringify((list || []).map(function (p) { return [p.id, p.updated || ""]; }).sort());
  }

  setInterval(function () {
    if (!lastSig) { lastSig = projectsSig(state.projects); return; }
    if (draftTimer || state.busy) return;
    var fresh = loadProjects();
    var sig = projectsSig(fresh);
    if (sig === lastSig) return;
    lastSig = sig;
    var keepId = state.current ? state.current.id : "";
    state.projects = fresh;
    state.current = null;
    state.projects.forEach(function (p) { if (p.id === keepId) state.current = p; });
    if (!state.current) state.current = state.projects[0] || null;
    renderAll();
    if (state.current) { $("desc").value = state.current.desc || ""; renderProjectRow(); }
    toast("اتحدّث من السيرفر");
  }, 6000);

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
