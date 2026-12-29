/* ============================================================
   وكيل البناء: تكتب طلبك بالعربي، هو يخطط ويكتب الملفات،
   وGitHub Actions بيطبّقها ويختبرها وينشرها — لوحده.
   ------------------------------------------------------------
   المفتاح الوحيد المستخدم هو مفتاح الموديل المجاني اللي هو حاطه
   في ⚙️ (بيفضل في المتصفح). الـ workflow بياخد التعديلات من
   طابور `build_queue` في سوبابيز (مسارات ومحتوى ملفات بس)،
   بيطبّقها بـ git، والـ guard بيختبرها؛ لو فشلت بيرجع لوحده.
   ============================================================ */

(function () {
  "use strict";

  var B = window.CoreBridge;
  if (!B) return;
  var store = B.store, $ = B.$ , el = B.el;

  var SB_URL = "https://jbmhwoxrvcokvsaerlla.supabase.co";
  var SB_KEY = "sb_publishable_OSzoNao4Kz4uGyq3m-Lx3g_P4VwBqqa";
  var REPO = (window.CoreRepo && window.CoreRepo.owner) ? window.CoreRepo.owner + "/" + window.CoreRepo.repo : "yy01035336255-svg/core";
  var MODEL_GROQ = "openai/gpt-oss-120b";
  var MODEL_GOOGLE = "gemini-flash-lite-latest";

  // الملفات اللي الوكيل مسموح له يلمسها. أي حاجة تانية = مرفوض.
  var ALLOWED = [/^index\.html$/, /^assets\/[a-z0-9-]+\.(js|css)$/, /^assets\/changelog\.json$/, /^README\.md$/];
  var BLOCKED = [/^\.github\//, /^gateway\//, /^automation\//, /\.env/, /secret/i, /worker/i];

  var statusEl, planEl, listEl;

  function session() {
    try {
      var parsed = JSON.parse(store.get("core.sb.session", ""));
      return parsed && parsed.access_token ? parsed : null;
    } catch (e) { return null; }
  }

  async function rest(path, options) {
    var s = session();
    if (!s) throw new Error("سجّل دخولك من ⚙️ الأول.");
    var url = String(store.get("core.sb.url", "") || SB_URL).replace(/\/+$/, "");
    var response = await fetch(url + path, {
      method: (options && options.method) || "GET",
      headers: {
        "apikey": store.get("core.sb.key", "") || SB_KEY,
        "Authorization": "Bearer " + s.access_token,
        "Content-Type": "application/json",
        "Prefer": (options && options.prefer) || "return=representation"
      },
      body: options && options.body ? JSON.stringify(options.body) : undefined
    });
    var text = await response.text();
    var data = null;
    try { data = text ? JSON.parse(text) : null; } catch (e) {}
    if (!response.ok) throw new Error((data && (data.message || data.hint)) || ("HTTP " + response.status));
    return data;
  }

  function setStatus(text, kind) {
    if (!statusEl) return;
    statusEl.textContent = text || "";
    statusEl.className = "status" + (kind ? " " + kind : "");
  }

  // ---------------------------------------------------------------- الموديل
  async function askModel(system, user) {
    var groqKey = store.get("core.key.groq", "");
    if (groqKey) {
      var gctl = new AbortController();
      var gtimer = setTimeout(function () { gctl.abort(); }, 120000);
      var response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        signal: gctl.signal,
        headers: { "Content-Type": "application/json", "Authorization": "Bearer " + groqKey },
        body: JSON.stringify({
          model: MODEL_GROQ,
          messages: [{ role: "system", content: system }, { role: "user", content: user }],
          temperature: 0.2,
          max_tokens: 4000,
          response_format: { type: "json_object" }
        })
      });
      clearTimeout(gtimer);
      if (!response.ok) throw new Error("Groq: HTTP " + response.status);
      var data = await response.json();
      return String((((data.choices || [])[0] || {}).message || {}).content || "");
    }
    var googleKey = store.get("core.key.google", "");
    if (googleKey) {
      // مهلة واضحة: لو الموديل اتأخر أكتر من دقيقتين بنقفل الطلب ونقول للمستخدم،
      // بدل ما الشاشة تفضل «بفكر…» للأبد.
      var ctrl = new AbortController();
      var timer = setTimeout(function () { ctrl.abort(); }, 120000);
      var g;
      try {
        g = await fetch("https://generativelanguage.googleapis.com/v1beta/models/" + MODEL_GOOGLE + ":generateContent?key=" + encodeURIComponent(googleKey), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: ctrl.signal,
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: system }] },
            contents: [{ role: "user", parts: [{ text: user }] }],
            generationConfig: { temperature: 0.2, responseMimeType: "application/json" }
          })
        });
      } catch (error) {
        clearTimeout(timer);
        throw new Error(error && error.name === "AbortError" ? "الموديل خد أكتر من دقيقتين ووقفناه — جرّب تاني أو قسّم الطلب." : "مش قادر أوصل للموديل (" + (error && error.message ? error.message : "شبكة") + ").");
      }
      clearTimeout(timer);
      if (!g.ok) throw new Error("Google: HTTP " + g.status);
      var gd = await g.json();
      var parts = (((gd.candidates || [])[0] || {}).content || {}).parts || [];
      return parts.map(function (p) { return p.text || ""; }).join("");
    }
    throw new Error("محتاج مفتاح موديل مجاني في ⚙️ (Groq أو Google AI Studio) عشان الوكيل يفكر.");
  }

  function parsePlan(raw) {
    var text = String(raw || "").trim();
    var start = text.indexOf("{");
    var end = text.lastIndexOf("}");
    if (start === -1 || end === -1) throw new Error("الموديل رجّع رد مش مفهوم. جرّب تصيغ الطلب أوضح.");
    var data = JSON.parse(text.slice(start, end + 1));
    var files = Array.isArray(data.files) ? data.files : [];
    if (!files.length) throw new Error("الوكيل مقترحش أي تعديل. وضّح الطلب أكتر.");
    files.forEach(function (file) {
      var path = String(file.path || "").trim().replace(/^(\.\/|\/)+/, "");
      if (path.indexOf("..") > -1) throw new Error("مسار فيه .. مرفوض: " + path);
      if (BLOCKED.some(function (re) { return re.test(path); })) throw new Error("مسار ممنوع: " + path);
      if (!ALLOWED.some(function (re) { return re.test(path); })) throw new Error("مسار مش مسموح: " + path);
      if (typeof file.content !== "string" || file.content.length < 20) throw new Error("محتوى فاضي: " + path);
      file.path = path;
    });
    return { summary: String(data.summary || ""), files: files };
  }

  async function currentFile(path) {
    try {
      var response = await fetch("https://raw.githubusercontent.com/" + REPO + "/main/" + path + "?cb=" + Date.now());
      if (!response.ok) return "";
      return await response.text();
    } catch (e) { return ""; }
  }

  // ---------------------------------------------------------------- التنفيذ
  async function build(prompt) {
    setStatus("بفكر…");
    if (planEl) planEl.innerHTML = "";
    var system = [
      "انت وكيل بناء بيعدّل تطبيق ويب بسيط (HTML/CSS/JS خالص، من غير build step).",
      "المستخدم بيكتب طلب بالعربي، وانت بترجع JSON بس بالشكل ده:",
      '{"summary":"جملة واحدة بالعربي","files":[{"path":"assets/x.js","content":"<المحتوى الكامل للملف>"}]}',
      "قواعد صارمة:",
      "- ترجّع الملف كامل، مش patch. متسيبش placeholders.",
      "- المسارات المسموحة: index.html و assets/*.js و assets/*.css و assets/changelog.json.",
      "- ممنوع تلمس .github أو gateway أو automation أو أي ملف مفاتيح.",
      "- ممنوع أي مفتاح أو توكن في الكود.",
      "- العربي في الواجهة، RTL، وكود ES5 بسيط في ملفات assets.",
      "- لو التعديل في ملف موجود، رجّع نسخته الكاملة بعد التعديل."
    ].join("\n");

    var context = [];
    var targets = ["index.html", "assets/app.js", "assets/styles.css"];
    for (var i = 0; i < targets.length; i++) {
      var content = await currentFile(targets[i]);
      if (content) context.push("### " + targets[i] + "\n" + content.slice(0, 6000));
    }
    var user = "الطلب: " + prompt + "\n\nالملفات الحالية (مرجع):\n" + context.join("\n\n");

    var raw = await askModel(system, user);
    var plan = parsePlan(raw);

    if (planEl) {
      planEl.innerHTML = "";
      var box = el("div", "build-plan");
      box.appendChild(el("p", "build-summary", plan.summary || "تعديل مقترح"));
      plan.files.forEach(function (file) {
        var row = el("div", "build-file");
        row.appendChild(el("span", "build-path", file.path));
        row.appendChild(el("span", "build-size", file.content.length + " حرف"));
        box.appendChild(row);
      });
      planEl.appendChild(box);
    }
    setStatus("جاهز — اضغط «نفّذ» عشان يتنشر.", "ok");
    return plan;
  }

  async function enqueue(plan, prompt) {
    var s = session();
    if (!s) throw new Error("سجّل دخولك من ⚙️ الأول.");
    var user = s.user || {};
    var request = await rest("/rest/v1/build_requests", {
      method: "POST",
      body: [{ user_id: user.id, prompt: prompt, status: "queued", plan: plan }]
    });
    var row = Array.isArray(request) ? request[0] : request;
    var rows = plan.files.map(function (file) {
      return { user_id: user.id, request_id: row.id, path: file.path, content: file.content };
    });
    await rest("/rest/v1/build_patches", { method: "POST", prefer: "return=minimal", body: rows });
    if (window.YC && window.YC.fb) {
      window.YC.fb.mirror("build_requests", row && row.id, { user_id: user.id, prompt: prompt, status: "queued", plan: plan });
      rows.forEach(function (patchRow, index) { window.YC.fb.mirror("build_patches", (row && row.id) + "_" + index, patchRow); });
    }
    return row.id;
  }

  async function listRequests() {
    var rows = await rest("/rest/v1/build_requests?select=id,prompt,status,note,created_at&order=created_at.desc&limit=10");
    return Array.isArray(rows) ? rows : [];
  }

  async function renderList() {
    if (!listEl) return;
    if (!session()) {
      listEl.innerHTML = "";
      listEl.appendChild(el("p", "muted", "سجّل دخولك من ⚙️ عشان تستخدم وكيل البناء."));
      return;
    }
    try {
      var rows = await listRequests();
      listEl.innerHTML = "";
      if (!rows.length) {
        listEl.appendChild(el("p", "muted", "مفيش طلبات لسه."));
        return;
      }
      rows.forEach(function (row) {
        var item = el("div", "build-row");
        item.appendChild(el("span", "build-prompt", row.prompt));
        var label = row.status === "applied" ? "اتنفذ ✓" : (row.status === "failed" ? "فشل" : (row.status === "queued" ? "في الطابور" : "مسودة"));
        item.appendChild(el("span", "build-status build-" + (row.status || "draft"), label));
        listEl.appendChild(item);
      });
    } catch (error) {
      listEl.innerHTML = "";
      listEl.appendChild(el("p", "muted", "مش قادر أجيب الطلبات: " + error.message));
    }
  }

  function init() {
    statusEl = $("build-status");
    planEl = $("build-plan");
    listEl = $("build-list");
    var input = $("build-input");
    var planBtn = $("build-plan-btn");
    var applyBtn = $("build-apply");
    if (!input || !planBtn) return;
    var pending = null;
    var pendingPrompt = "";

    planBtn.addEventListener("click", async function () {
      var prompt = input.value.trim();
      if (prompt.length < 10) { setStatus("اكتب طلب أطول شوية (١٠ حروف على الأقل).", "bad"); return; }
      pendingPrompt = prompt;
      applyBtn.disabled = true;
      try {
        pending = await build(prompt);
        applyBtn.disabled = false;
      } catch (error) {
        pending = null;
        setStatus(error.message, "bad");
      }
    });

    applyBtn.addEventListener("click", async function () {
      if (!pending) { setStatus("اعمل خطة الأول.", "bad"); return; }
      applyBtn.disabled = true;
      setStatus("بيتبعت للطابور…");
      try {
        await enqueue(pending, pendingPrompt);
        input.value = "";
        planEl.innerHTML = "";
        pending = null;
        setStatus("اتحط في الطابور — الـ workflow بياخده في خلال ١٠ دقايق ويختبره قبل النشر.", "ok");
        renderList();
      } catch (error) {
        setStatus(error.message, "bad");
      }
    });

    document.addEventListener("core:auth-changed", renderList);
    var tab = document.querySelector('.tab[data-section="build"]');
    if (tab) tab.addEventListener("click", renderList);
    renderList();
  }

  try { init(); } catch (error) { console.error("builder failed", error); }

  window.CoreBuild = { build: build, enqueue: enqueue, parsePlan: parsePlan, ALLOWED: ALLOWED, BLOCKED: BLOCKED };
})();
