/* ============================================================
   الرئيسية: كل حاجة في شاشة واحدة
   ------------------------------------------------------------
   مهامك، آخر تقرير، الأرقام، وحالة كل جزء — من غير ما تفتح أي تاب.
   كل البيانات من حسابك على سوبابيز + GitHub API العام. مفيش مفاتيح.
   ============================================================ */

(function () {
  "use strict";

  var B = window.CoreBridge;
  if (!B) return;
  var store = B.store;
  var $ = B.$;
  var el = B.el;

  var SB_URL = "https://jbmhwoxrvcokvsaerlla.supabase.co";
  var SB_KEY = "sb_publishable_OSzoNao4Kz4uGyq3m-Lx3g_P4VwBqqa";
  var WORKER = "https://muddy-lab-5564.yy01035336255.workers.dev";
  var REPO = (window.CoreRepo && window.CoreRepo.owner) ? window.CoreRepo.owner + "/" + window.CoreRepo.repo : "yy01035336255-svg/core";

  function session() {
    try {
      var parsed = JSON.parse(store.get("core.sb.session", ""));
      return parsed && parsed.access_token ? parsed : null;
    } catch (e) { return null; }
  }

  async function rest(path) {
    var s = session();
    if (!s) throw new Error("no-session");
    var url = String(store.get("core.sb.url", "") || SB_URL).replace(/\/+$/, "");
    var response = await fetch(url + path, {
      headers: {
        "apikey": store.get("core.sb.key", "") || SB_KEY,
        "Authorization": "Bearer " + s.access_token,
        "Accept": "application/json"
      }
    });
    if (!response.ok) throw new Error("HTTP " + response.status);
    return await response.json();
  }

  function when(iso) {
    if (!iso) return "";
    var date = new Date(iso);
    if (isNaN(date.getTime())) return "";
    var diff = Date.now() - date.getTime();
    var mins = Math.round(diff / 60000);
    if (mins >= 0 && mins < 1) return "دلوقتي";
    if (mins >= 1 && mins < 60) return "من " + mins + " دقيقة";
    var hours = Math.round(mins / 60);
    if (hours >= 1 && hours < 24) return "من " + hours + " ساعة";
    try {
      return date.toLocaleString("ar-EG-u-nu-latn", { timeZone: "Africa/Cairo", day: "numeric", month: "long", hour: "numeric", minute: "2-digit" });
    } catch (e) { return ""; }
  }

  function stat(value, label, kind) {
    var box = el("div", "home-stat" + (kind ? " " + kind : ""));
    box.appendChild(el("strong", "", String(value)));
    box.appendChild(el("span", "", label));
    return box;
  }

  function healthRow(label, state, kind, detail) {
    var row = el("div", "home-health-row");
    row.appendChild(el("span", "home-health-label", label));
    var pill = el("span", "home-pill" + (kind ? " " + kind : ""), state);
    row.appendChild(pill);
    if (detail) row.appendChild(el("span", "home-health-detail", detail));
    return row;
  }

  async function loadTasks() {
    var rows = await rest("/rest/v1/watch_tasks?select=*&order=created_at.desc");
    var list = Array.isArray(rows) ? rows : [];
    var active = list.filter(function (row) { return row.enabled !== false; });
    return { all: list, active: active };
  }

  /* التقارير: قراءة مباشرة من Firestore — مجموعة watch_reports.
     بنرجّع حالة واضحة بدل ما المكان يفضل فاضي من غير سبب:
     out = مش مسجّل دخول · empty = مفيش تقارير · error = القراءة فشلت. */
  async function loadReports() {
    if (!session()) return { state: "out", rows: [] };
    if (!window.YC || typeof window.YC.rest !== "function") {
      return { state: "error", rows: [], message: "طبقة Firestore مش محمّلة." };
    }
    try {
      var rows = await window.YC.rest("/rest/v1/watch_reports?select=title,kind,body,created_at&order=created_at.desc&limit=3");
      var list = Array.isArray(rows) ? rows : [];
      return list.length ? { state: "ok", rows: list } : { state: "empty", rows: [] };
    } catch (error) {
      return { state: "error", rows: [], message: String((error && error.message) || error) };
    }
  }

  /* ملخص مقروء: بنشيل سطور الأوامر والملفات، ونسيب الكلام المفهوم. */
  function reportPreview(body) {
    var keep = String(body || "").split("\n").map(function (line) { return String(line || "").trim(); })
      .filter(function (line) {
        if (!line) return false;
        if (line.indexOf("آخر الأوامر") === 0) return false;
        if (/[A-Za-z0-9+/]{16,}={0,2}/.test(line)) return false;
        if (/\.(js|mjs|json|ts|html|css)\b/.test(line)) return false;
        return true;
      });
    return keep.slice(0, 3).join(" · ").slice(0, 220);
  }

  function reportsMessage(state) {
    if (!state || state.state === "out") return "التقارير بتظهر لما تسجّل دخولك من الإعدادات.";
    if (state.state === "error") return "مش قادر أجيب التقارير دلوقتي: " + (state.message || "خطأ غير معروف");
    return "مفيش تقارير لسه — أول تقرير يوصلك هيظهر هنا.";
  }

  /* التوكن: من اللوحة (YC.ghToken) الأول، وبعدها التخزين المحلي كاحتياط مؤقت.
     path.js بقى بيمسح النسخ المحلية، فالاعتماد على localStorage لوحده كان بيقتل الوظيفة. */
  function ghTokenNow() {
    try {
      if (window.YC && YC.ghToken && typeof YC.ghToken.get === "function") {
        var t = String(YC.ghToken.get() || "").trim();
        if (t) return t;
      }
    } catch (e) { /* تجاهل */ }
    try {
      return String(localStorage.getItem("path.gh.token") || localStorage.getItem("core.gh.videoToken") || "").trim();
    } catch (e) { return ""; }
  }

  async function loadDocs() {
    var rows = await rest("/rest/v1/kb_docs?select=id&limit=500");
    return Array.isArray(rows) ? rows.length : 0;
  }

  async function lastTest() {
    // من غير توكن مفيش طلب — الطلب المجاني بيرجع ٤٠٣ وبيوسّخ الكونسول
    var token = ghTokenNow();
    if (!token) return null;
    try {
      var response = await fetch("https://api.github.com/repos/" + REPO + "/actions/workflows/guard.yml/runs?per_page=1", {
        headers: { "Accept": "application/vnd.github+json", "Authorization": "Bearer " + token }
      });
      if (!response.ok) return null;
      var data = await response.json();
      return data && data.workflow_runs && data.workflow_runs[0];
    } catch (e) { return null; }
  }

  async function siteHealth() {
    try {
      var response = await fetch("assets/health.json?cb=" + Date.now());
      if (!response.ok) return null;
      var health = await response.json();
      /* health.json بيتولّد وقت البناء، فمقارنته بالنسخة المنشورة دلوقتي هي
         الفحص الحي الحقيقي: لو مختلفين يبقى فيه نشر أحدث من الملف. */
      try {
        var vr = await fetch("version.json?cb=" + Date.now());
        if (vr.ok) {
          var vj = await vr.json();
          if (vj && vj.version) health.live_now = String(vj.version);
        }
      } catch (e) {}
      return health;
    } catch (e) { return null; }
  }

  async function workerReady() {
    try {
      var response = await fetch(WORKER + "/kb/embed", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ texts: ["اختبار"] })
      });
      if (response.status === 501) return "missing";
      if (response.status === 401) return "protected";
      if (!response.ok) return "error";
      var data = await response.json();
      return data && data.vectors && data.vectors.length ? "ok" : "error";
    } catch (e) { return "error"; }
  }

  function render(report) {
    var latestEl = $("home-latest");
    var tasksEl = $("home-tasks");
    var healthEl = $("home-health");
    var atEl = $("home-at");
    if (latestEl) {
      latestEl.innerHTML = "";
      var reportsState = report.reports || { state: "empty", rows: [] };
      var reports = reportsState.rows || [];
      if (reports.length) {
        var latest = reports[0];
        var box = el("div", "home-report");
        box.appendChild(el("div", "home-report-head", (latest.title || "تقرير") + " · " + when(latest.created_at)));
        box.appendChild(el("p", "home-report-body", reportPreview(latest.body)));
        latestEl.appendChild(box);
        if (reports.length > 1) {
          var more = el("div", "home-more");
          reports.slice(1).forEach(function (item) {
            more.appendChild(el("div", "home-more-row", (item.title || "تقرير") + " · " + when(item.created_at)));
          });
          latestEl.appendChild(more);
        }
      } else {
        latestEl.appendChild(el("p", "muted", reportsMessage(reportsState)));
      }
    }

    if (tasksEl) {
      tasksEl.innerHTML = "";
      if (!report.tasks.active.length) {
        tasksEl.appendChild(el("p", "muted", "مفيش مهام شغالة. ضيف واحدة من «الأتمتة»."));
      } else {
        report.tasks.active.slice(0, 4).forEach(function (task) {
          var row = el("div", "home-task-row");
          row.appendChild(el("span", "home-task-title", task.title || task.intent || "مهمة"));
          var meta = [];
          if (task.next_run) meta.push("الجاية " + when(task.next_run));
          if (task.last_run) meta.push("آخر تشغيل " + when(task.last_run));
          if (!meta.length && task.every) {
            var every = { hour: "كل ساعة", day: "كل يوم", week: "كل أسبوع" }[task.every] || ("كل " + task.every);
            meta.push(every + (task.at_time ? " الساعة " + task.at_time : ""));
          }
          row.appendChild(el("span", "home-task-meta", meta.join(" · ") || (task.schedule || "")));
          tasksEl.appendChild(row);
        });
      }
    }

    if (healthEl) {
      healthEl.innerHTML = "";
      var signedIn = !!session();
      healthEl.appendChild(healthRow("الحساب", signedIn ? "داخل" : "مش داخل", signedIn ? "ok" : "warn", signedIn ? "" : "سجّل من الإعدادات"));
      healthEl.appendChild(healthRow("قاعدة البيانات (فايربيز)", signedIn ? report.db : "محتاج تسجيل دخول", !signedIn ? "warn" : (report.db === "متصل" ? "ok" : "bad")));
      if (report.health) {
        if (report.health.source === "build") {
          /* الملف بيتولّد مع كل بناء: النسخة اللي فيه هي المنشورة وقت البناء،
             وبنقارنها بالنسخة اللي الموقع عليها دلوقتي (فحص حي). */
          var buildVer = String(report.health.build_version || "");
          var liveNow = String(report.health.live_now || "");
          var builtWhen = when(report.health.checked_at) || "مش معروف";
          var same = !!(buildVer && liveNow && buildVer === liveNow);
          var bs = !liveNow ? "من البناء" : (same ? "مطابقة" : "في نشر أحدث");
          var bk = !liveNow ? "ok" : (same ? "ok" : "warn");
          var bd = "نسخة البناء " + (buildVer || "—") + " · " + builtWhen + (liveNow ? " · الموقع دلوقتي على " + liveNow : "");
          healthEl.appendChild(healthRow("الموقع المنشور", bs, bk, bd));
        } else {
          // المراقبة الذاتية متوقفة مؤقتًا (بطلب المستخدم): مفيش فحص جديد كل نص ساعة.
          // فلو آخر فحص قديم، بنقول إن اللوحة مش محدثة بدل ما نعرض حالة قديمة كأنها حقيقية.
          var healthAt = report.health.checked_at ? new Date(report.health.checked_at).getTime() : 0;
          var healthAgeMin = healthAt ? Math.round((Date.now() - healthAt) / 60000) : 0;
          // المراقبة الذاتية متوقفة مؤقتًا بطلب المستخدم (الجدولة اتشالت من health.yml).
          // لما ترجّع الـcron، رجّع القيمة دي false.
          var MONITOR_PAUSED = true;
          var frozen = MONITOR_PAUSED || !healthAt || healthAgeMin > 120;
          var hs = frozen ? "مش محدثة" : (report.health.status === "ok" ? "شغال" : (report.health.status === "stale" ? "نشر متأخر" : "واقع"));
          var hk = frozen ? "warn" : (report.health.status === "ok" ? "ok" : (report.health.status === "stale" ? "warn" : "bad"));
          var hd = frozen
            ? "المراقبة متوقفة مؤقتًا — آخر فحص " + (when(report.health.checked_at) || "مش معروف")
            : (report.health.note && report.health.status !== "ok" ? report.health.note : when(report.health.checked_at));
          healthEl.appendChild(healthRow("الموقع المنشور", hs, hk, hd));
        }
      }
      healthEl.appendChild(healthRow("المكتبة", report.docs + " مستند", "ok"));
      healthEl.appendChild(healthRow("مكتبة المعرفة (Workers AI)", "من غير مفتاح", "ok",
        "الفهرسة والإجابة على كلاودفلير — محتاجة تكون مسجّل دخول"));
      var test = report.test;
      var testText = !test ? "لسه" : (test.conclusion === "success" ? "نجح" : (test.conclusion === "failure" ? "فشل ورجع لوحده" : (test.status || "")));
      healthEl.appendChild(healthRow("آخر اختبار على جيت هاب", testText, test && test.conclusion === "success" ? "ok" : (test && test.conclusion === "failure" ? "bad" : "warn"),
        test ? when(test.updated_at || test.created_at) : ""));
    }

    if (atEl) atEl.textContent = "اتحدث " + when(new Date().toISOString());
  }

  async function load() {
    var report = { tasks: { all: [], active: [] }, reports: { state: "out", rows: [] }, docs: 0, db: "مش متاح", worker: "…", test: null };
    // حالة الموقع وآخر اختبار مش محتاجين تسجيل دخول — بنجيبهم على طول
    try { report.health = await siteHealth(); } catch (error) {}
    try { report.test = await lastTest(); } catch (error) {}

    if (!session()) {
      render(report);
      toggleEmpty(true);
      var stats = $("home-stats");
      if (stats) {
        stats.innerHTML = "";
        var note = el("div", "home-stat home-note");
        note.appendChild(el("strong", "", "—"));
        note.appendChild(el("span", "", "سجّل دخولك من الإعدادات عشان تشوف أرقامك"));
        stats.appendChild(note);
      }
      return;
    }
    try {
      report.tasks = await loadTasks();
      report.db = "متصل";
    } catch (error) { report.db = "مش متاح"; }
    try { report.reports = await loadReports(); }
    catch (error) { report.reports = { state: "error", rows: [], message: String((error && error.message) || error) }; }
    try { report.docs = await loadDocs(); } catch (error) {}
    try { report.test = await lastTest(); } catch (error) {}
    try { report.worker = await workerReady(); } catch (error) { report.worker = "error"; }
    try { report.health = await siteHealth(); } catch (error) {}
    render(report);
    toggleEmpty(!((report.tasks && report.tasks.all && report.tasks.all.length) || (((report.reports && report.reports.rows) || []).length)));
  }

  function toggleEmpty(show) {
    var box = $("home-empty");
    if (box) box.hidden = !show;
  }

  function init() {
    /* الحاجز القديم كان بيدوّر على home-stats — وده مش موجود في index.html
       خالص، فكانت الدالة بترجع من أول سطر والرئيسية تفضل «لحظة…» للأبد
       (آخر تقرير / إيه اللي جاي / حالة كل حاجة). الحاجز بقى على أي عنصر
       من عناصر الرئيسية الفعلية. */
    if (!$("home-health") && !$("home-latest") && !$("home-stats")) return;
    var clientBtn = $("home-empty-client");
    if (clientBtn) clientBtn.addEventListener("click", function () {
      var settings = $("open-settings");
      if (settings) settings.click();
      setTimeout(function () {
        var block = $("cl-block");
        if (block && block.scrollIntoView) block.scrollIntoView({ block: "center" });
      }, 400);
    });
    load();
    var refresh = $("home-refresh");
    if (refresh) refresh.addEventListener("click", load);
    document.addEventListener("core:auth-changed", load);
    var tab = document.querySelector('.tab[data-section="home"]');
    if (tab) tab.addEventListener("click", load);
    document.addEventListener("core:section", function (event) {
      if (event && event.detail && event.detail.name === "home") load();
    });
  }

  try { init(); } catch (error) { console.error("home failed", error); }

  window.CoreHome = { load: load };
})();

/* ============================================================
   الرئيسية = الذكاء الاصطناعي + قائمة البرامج على الجنب
   بيتحمّل من shared/gate-boot.js (سطر واحد) — مفيش تعديل في index.html.
   المفتاح بيفصل فعلًا: البرنامج المقفول الطلب اللي بيحتاجه بيقولك السبب
   وبيطلعلك زرار «شغّله» بدل ما ينفّذ في السكوت.
   ============================================================ */
(function () {
  "use strict";
  var KEY = "core.programs.off";

  var CSS =
    '#sec-home{display:none!important}' +
    '.pside{position:fixed;top:0;right:0;left:auto;height:100vh;width:248px;z-index:70;background:var(--my-surface,#fff);' +
    'border-inline-start:1px solid var(--my-line,#e5e7eb);padding:60px 10px 18px;overflow-y:auto;box-shadow:-8px 0 24px rgba(16,33,29,.06);' +
    'transition:transform .22s ease;font-family:inherit}' +
    '.pside__h{display:flex;align-items:center;justify-content:space-between;margin:0 6px 10px}' +
    '.pside__h b{font-size:.95rem;font-weight:800}' +
    '.pside__close{display:none;border:0;background:transparent;font-size:1.1rem;cursor:pointer}' +
    '.pside__g{margin:0 0 12px}' +
    '.pside__g>b{display:block;font-size:.72rem;font-weight:800;color:var(--my-muted,#6b7280);margin:0 6px 6px}' +
    '.pside__row{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:2px 8px;border-radius:10px}' +
    '.pside__row:hover{background:color-mix(in srgb,var(--my-line,#e5e7eb) 35%,transparent)}' +
    '.pside__ic{width:26px;height:26px;border-radius:8px;display:grid;place-items:center;flex:0 0 auto;color:var(--c,var(--accent, #111));background:color-mix(in srgb,var(--c,#111) 14%,transparent)}' +
    '.pside__ic svg{width:15px;height:15px;display:block;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}' +
    '.pside__row a{color:inherit;text-decoration:none;font-size:.84rem;font-weight:700;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;display:flex;align-items:center;min-height:32px}' +
    '.pside__sw{flex:0 0 auto;width:40px;height:32px;border:0;background:transparent;position:relative;cursor:pointer;padding:0}' +
    '.pside__sw::before{content:"";position:absolute;inset-inline:0;top:5px;height:22px;border-radius:999px;border:1px solid var(--my-line,#d1d5db);background:#fff}' +
    '.pside__sw::after{content:"";position:absolute;top:7px;inset-inline-start:2px;width:16px;height:16px;border-radius:50%;background:#9ca3af;transition:transform .16s ease,background .16s ease}' +
    '.pside__sw[aria-pressed="true"]::before{background:#111;border-color:var(--accent, #111)}' +
    '.pside__sw[aria-pressed="true"]::after{background:#fff;transform:translateX(-18px)}' +
    '.pside__note{font-size:.68rem;color:var(--my-muted,#6b7280);margin:6px 6px 0;line-height:1.7}' +
    'body.pside-on{padding-right:248px}' +
    '.pside__fab{display:none;position:fixed;top:10px;left:10px;right:auto;z-index:75;border:1px solid var(--my-line,#e5e7eb);' +
    'background:var(--my-surface,#fff);border-radius:999px;padding:7px 12px;font:inherit;font-size:.78rem;font-weight:800;cursor:pointer}' +
    '.pside__back{position:fixed;inset:0;background:rgba(16,33,29,.42);z-index:69;display:none}' +
    'body.pside-on .topbar .bar-inner{padding-right:248px}' +
    '@media (max-width:900px){body.pside-on .topbar .bar-inner{padding-right:0}}' +
    '.pside__back.show{display:block}' +
    '@media (min-width:901px){.pside__back{display:none !important}}' +
    '.topbar .bar-inner{display:flex;align-items:center;gap:10px;justify-content:flex-start}' +
    '.topbar .brand{order:-1;margin:0;display:flex;align-items:center;gap:8px}' +
    '.topbar .bar-inner .menu-btn{flex:0 0 auto}' +
    '.pside__warn{margin:8px 0;padding:10px 12px;border-radius:12px;background:color-mix(in srgb,#111111 12%,transparent);border:1px solid #111111;font-weight:700}' +
    '.pside__warn button{margin-top:8px;border:0;border-radius:9px;padding:6px 12px;font:inherit;font-weight:800;background:#111;color:#fff;cursor:pointer}' +
    '@media (max-width:900px){.pside{transform:translateX(100%);width:min(82vw,270px);padding-top:56px}.pside.open{transform:none}' +
    '.pside__close{display:block}.pside__fab{display:block}body.has-menu .pside__fab{display:none}body.pside-on{padding-right:0}}' +
    /* موبايل: عمود واحد — المحادثة بالعرض الكامل والأدوات من ☰ (٢٩/١٢/٢٠٢٦) */
    '@media (max-width:760px){' +
    'main.content{flex-direction:column}' +
    '.section{max-width:100%;width:100%;min-width:0}' +
    '.section-ai{min-width:0}' +
    '.thread{min-width:0;overflow-wrap:anywhere}' +
    '.composer,.composer textarea{min-width:0}' +
    '#sec-panel{min-width:0}' +
    '}' +
    /* قايمة الأقسام عمود واحد بيسكرول — بدل ما تلف لعمود تاني وتقلب الترتيب (٢٩/١٢/٢٠٢٦) */
    '#nav-drawer .drawer #tabs{flex-direction:column;flex-wrap:nowrap;overflow-x:hidden;overflow-y:auto;min-height:0;scrollbar-width:thin}' +
    '#nav-drawer .drawer .tab{flex:0 0 auto}' +
    /* زرار «اقفل الخزنة» كان قاعد فوق خانة الكتابة وبيغطيها — بيطلع فوقها وبره زرار الإيجنت (٢٩/١٢/٢٠٢٦) */
    '@media (max-width:900px){' +
    'body.chat-open #core-vault-chip{top:var(--vault-chip-top,auto) !important;bottom:auto !important;left:76px !important}' +
    'body.chat-open #core-vault-chip:active{transform:scale(.97)}' +
    '}';

  /* ١٠ برامج بالظبط — كل سطر برنامج واحد بمفتاح واحد */
  var GROUPS = [
    { g: "شغل", items: [
      { id: "stock", n: "المخزون", ic: "<svg viewBox='0 0 24 24' aria-hidden='true' focusable='false'><path d='M21 8l-9-5-9 5v8l9 5 9-5z'/><path d='M3 8l9 5 9-5'/><path d='M12 13v8'/></svg>", c: "#0f766e", h: "stock/", words: ["مخزون", "صنف", "بضاعة"] },
      { id: "money", n: "المال والتشغيل", ic: "<svg viewBox='0 0 24 24' aria-hidden='true' focusable='false'><rect x='2' y='5' width='20' height='14' rx='2'/><path d='M2 10h20'/></svg>", c: "#1d4ed8", h: "books/", words: ["مصروف", "فاتورة", "حساب", "إيراد", "تشغيل"] }
    ]},
    { g: "محتوى", items: [
      { id: "content", n: "المحتوى والاستوديو", ic: "<svg viewBox='0 0 24 24' aria-hidden='true' focusable='false'><path d='M12 20h9'/><path d='M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z'/></svg>", c: "#7c3aed", h: "content/", words: ["محتوى", "بوست", "سكريبت", "استوديو", "صورة"] },
      { id: "files", n: "الملفات والبيانات", ic: "<svg viewBox='0 0 24 24' aria-hidden='true' focusable='false'><path d='M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z'/></svg>", c: "#0e7490", h: "files/", words: ["ملف", "بيانات", "نسخة"] }
    ]},
    { g: "برمجة", items: [
      { id: "code", n: "البرمجة", ic: "<svg viewBox='0 0 24 24' aria-hidden='true' focusable='false'><path d='M16 18l6-6-6-6'/><path d='M8 6l-6 6 6 6'/></svg>", c: "#4338ca", h: "code/", words: ["كود", "برمجة", "أداة"] },
      { id: "build", n: "المشاريع والواجهات", ic: "<svg viewBox='0 0 24 24' aria-hidden='true' focusable='false'><path d='M12 3l9 5-9 5-9-5z'/><path d='M3 13l9 5 9-5'/></svg>", c: "#b45309", h: "project/", words: ["مشروع", "واجهة", "تصميم"] },
      { id: "api", n: "واجهات API", ic: "<svg viewBox='0 0 24 24' aria-hidden='true' focusable='false'><path d='M9 15l6-6'/><path d='M10.5 6.5L12 5a4 4 0 0 1 6 6l-1.5 1.5'/><path d='M13.5 17.5L12 19a4 4 0 0 1-6-6l1.5-1.5'/></svg>", c: "#1d4ed8", h: "api/", words: ["API", "مفتاح", "مزوّد"] },
      { id: "rules", n: "قواعد التعلم", ic: "<svg viewBox='0 0 24 24' aria-hidden='true' focusable='false'><path d='M4 4h6a3 3 0 0 1 3 3v13a2.5 2.5 0 0 0-2.5-2.5H4z'/><path d='M20 4h-6a3 3 0 0 0-3 3v13a2.5 2.5 0 0 1 2.5-2.5H20z'/></svg>", c: "#0f766e", h: "rules/", words: ["قاعدة", "قواعد", "غلط", "درس", "تعلم"] },
      { id: "syscheck", n: "افحص نظامي", ic: "<svg viewBox='0 0 24 24' aria-hidden='true' focusable='false'><path d='M12 3l7 3v6c0 4.4-3 7.4-7 9-4-1.6-7-4.6-7-9V6z'/></svg>", c: "#b91c1c", h: "syscheck/", words: ["فحص", "أمان", "تقرير", "سكيوريتي", "عميل"] },
      { id: "export", n: "التصدير", ic: "<svg viewBox='0 0 24 24' aria-hidden='true' focusable='false'><path d='M12 16V4'/><path d='M7 9l5-5 5 5'/><path d='M4 20h16'/></svg>", c: "#111111", h: "export/", words: ["تصدير", "PDF", "تحميل"] }
    ]},
    { g: "أتمتة", items: [
      { id: "automation", n: "الأتمتة والوكيل", ic: "<svg viewBox='0 0 24 24' aria-hidden='true' focusable='false'><circle cx='12' cy='12' r='3'/><path d='M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1'/></svg>", c: "#0369a1", h: "automation/", words: ["أتمتة", "وكيل", "مهمة", "مجدولة"] },
      { id: "progress", n: "المتابعة", ic: "<svg viewBox='0 0 24 24' aria-hidden='true' focusable='false'><path d='M3 17l6-6 4 4 7-7'/><path d='M14 8h7v7'/></svg>", c: "#be123c", h: "progress/", words: ["متابعة", "تقدم", "خطة"] }
    ]}
  ];
  var ALL = [];
  GROUPS.forEach(function (g) { g.items.forEach(function (it) { ALL.push(it); }); });

  function offList() { try { return JSON.parse(localStorage.getItem(KEY) || "[]"); } catch (e) { return []; } }
  var SW_MAP = {"stock":"page-stock","money":"page-books","content":"page-content","files":"page-files","code":"page-code","rules":"page-rules","syscheck":"page-syscheck","build":"page-project","export":"page-export","api":"page-api","automation":"page-automation","progress":"page-progress"};
  function swMapId(id) { return SW_MAP[id] || id; }
  function isOff(id) { var C = window.CoreSwitches; if (C && C.isEnabled) return !C.isEnabled(swMapId(id)); return offList().indexOf(id) > -1; }
  function setOff(id, off) { var C = window.CoreSwitches; if (C && C.set) { C.set(swMapId(id), !off); return; }
    var l = offList().filter(function (x) { return x !== id; });
    if (off) l.push(id);
    try { localStorage.setItem(KEY, JSON.stringify(l)); } catch (e) {}
  }
  window.CorePrograms = { isOff: isOff, setOff: setOff, all: ALL, groups: GROUPS, off: offList, parseStockCommand: parseStockCommand, safeCalc: safeCalc, localRun: localRun, searchAll: searchAll, clearPending: function () { PENDING = null; } };

  function injectCss() {
    if (document.querySelector("style[data-home]")) return;
    var st = document.createElement("style");
    st.setAttribute("data-home", "1");
    st.textContent = CSS;
    document.head.appendChild(st);
  }

  function row(it) {
    var r = document.createElement("div");
    r.className = "pside__row";
    var ic = document.createElement("span");
    ic.className = "pside__ic";
    ic.style.setProperty("--c", it.c);
    ic.innerHTML = it.ic;
    var a = document.createElement("a");
    a.href = it.h;
    a.textContent = it.n;
    var sw = document.createElement("button");
    sw.className = "pside__sw";
    sw.type = "button";
    sw.setAttribute("data-sw", it.id);
    sw.setAttribute("aria-pressed", isOff(it.id) ? "false" : "true");
    sw.setAttribute("aria-label", "تشغيل/إيقاف " + it.n);
    r.appendChild(ic); r.appendChild(a); r.appendChild(sw);
    return r;
  }

  function build() {
    if (document.querySelector(".pside")) return;
    var side = document.createElement("aside");
    side.className = "pside";
    var head = document.createElement("div");
    head.className = "pside__h";
    var b = document.createElement("b");
    b.textContent = "البرامج";
    var x = document.createElement("button");
    x.className = "pside__close";
    x.type = "button";
    x.textContent = "×";
    head.appendChild(b); head.appendChild(x);
    side.appendChild(head);
    GROUPS.forEach(function (grp) {
      var g = document.createElement("div");
      g.className = "pside__g";
      var t = document.createElement("b");
      t.textContent = grp.g;
      g.appendChild(t);
      grp.items.forEach(function (it) { g.appendChild(row(it)); });
      side.appendChild(g);
    });
    var note = document.createElement("p");
    note.className = "pside__note";
    note.textContent = "الأخضر = البرنامج شغال. الأبيض = مقفول، والطلب اللي بيحتاجه هيقولك السبب ويديك زرار تشغّله.";
    side.appendChild(note);
    var back = document.createElement("div");
    back.className = "pside__back";
    document.body.appendChild(side);
    document.body.appendChild(back);
    // على الموبايل القايمة مقفولة افتراضيًا — بتتفتح بس من  أو زرار «البرامج»
    // البانل الجانبي بيفضل مركون على اليمين بس فوق ٩٠٠ (نفس نقطة الـCSS) — تحتها بيتحوّل درج بيتفتح بالزرار
    if (window.innerWidth > 900) document.body.classList.add("pside-on");

    // البرامج على الشاشة الكبيرة مركونة على اليمين ومش بتغطي حاجة — فمفيش طبقة تعتيم خالص.
    function modalSide() { return window.innerWidth <= 900; }
    function openSide() { side.classList.add("open"); if (modalSide()) back.classList.add("show"); else back.classList.remove("show"); }
    function closeSide() { side.classList.remove("open"); back.classList.remove("show"); }
    window.CorePrograms.open = openSide;
    window.CorePrograms.close = closeSide;

    var fab = document.createElement("button");
    fab.className = "pside__fab";
    fab.type = "button";
    fab.textContent = "البرامج";
    document.body.appendChild(fab);
    fab.addEventListener("click", openSide);
    x.addEventListener("click", closeSide);
    back.addEventListener("click", closeSide);
    // على الموبايل القايمة بتقفل لوحدها أول ما تختار حاجة
    side.addEventListener("click", function (e) { if (modalSide() && e.target.closest("a")) closeSide(); });
    window.addEventListener("resize", function () { if (!modalSide()) back.classList.remove("show"); });

    /*  بتاعة الصفحة نفسها بتفتح البرامج وتقفلها بدل قايمة قديمة */
    /* ☰ بتاعت الصفحة بتفتح قايمة الأقسام (المحادثة، اللوحة، شغل، برمجة…) — دي التنقّل الأساسي
       على الموبايل. قبل كده كانت بتتخطّف وتفتح «البرامج» بس، والأقسام مكانتش توصل خالص.
       «البرامج» بقت بند جوّه القايمة نفسها. (٢٩/١٢/٢٠٢٦) */
    var ham = document.getElementById("menu-toggle");
    if (ham) {
      document.body.classList.add("has-menu");
      ham.setAttribute("aria-expanded", "false");
    }
    var tabsBox = document.getElementById("tabs");
    if (tabsBox && !document.getElementById("pside-open")) {
      var pbtn = document.createElement("button");
      pbtn.type = "button";
      pbtn.className = "tab nav-sec";
      pbtn.id = "pside-open";
      pbtn.textContent = "البرامج";
      pbtn.addEventListener("click", function () {
        var d = document.getElementById("nav-drawer");
        if (d) d.hidden = true;
        if (ham) ham.setAttribute("aria-expanded", "false");
        openSide();
      });
      tabsBox.appendChild(pbtn);
    }
    side.addEventListener("click", function (e) {
      var sw = e.target.closest("[data-sw]");
      if (!sw) return;
      var id = sw.getAttribute("data-sw");
      var turningOff = sw.getAttribute("aria-pressed") === "true";
      sw.setAttribute("aria-pressed", turningOff ? "false" : "true");
      setOff(id, turningOff);
    });
  }

  function refresh() {
    ALL.forEach(function (it) {
      var sw = document.querySelector('[data-sw="' + it.id + '"]');
      if (sw) sw.setAttribute("aria-pressed", isOff(it.id) ? "false" : "true");
    });
  }

  function hit(text) {
    var t = String(text || ""), found = null;
    ALL.forEach(function (it) {
      if (found || !isOff(it.id)) return;
      for (var i = 0; i < it.words.length; i++) {
        if (t.indexOf(it.words[i]) > -1) { found = it; return; }
      }
    });
    return found;
  }

  function say(it) {
    var box = document.querySelector(".thread") || document.querySelector("#sec-ai");
    if (!box) return;
    var d = document.createElement("div");
    d.className = "pside__warn";
    d.appendChild(document.createTextNode("«" + it.n + "» مقفول دلوقتي — الأمر محتاج البرنامج ده، فمش هينفّذ. "));
    var btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = "شغّل «" + it.n + "»";
    btn.addEventListener("click", function () {
      setOff(it.id, false);
      refresh();
      d.remove();
    });
    d.appendChild(btn);
    box.appendChild(d);
    if (box.scrollTop !== undefined) box.scrollTop = box.scrollHeight;
  }


  /* ---------- تنفيذ محلي: أوامر معروفة تتنفّذ من غير موديل ---------- */
  function ensureData(cb) {
    /* دايمًا بنحمّل النسخة الحالية من shared/data.js — الـbundle ممكن يكون فيه نسخة أقدم */
    if (window.CoreData && window.CoreData.migrate && window.CoreData.restoreAll) return cb();
    var s = document.createElement("script");
    // كاسر كاش متغيّر: الرقم الثابت كان بيخلّي المتصفح يخدم نسخة قديمة من data.js
    s.src = "shared/data.js?v=" + (window.APP_VERSION || Date.now());
    s.onload = cb; s.onerror = cb;
    document.head.appendChild(s);
  }
  function dg(t) { return String(t == null ? "" : t).replace(/[\u0660-\u0669]/g, function (d) { return "٠١٢٣٤٥٦٧٨٩".indexOf(d); }); }
  function fnum(t) { var m = dg(t).match(/\d+(?:\.\d+)?/); return m ? Number(m[0]) : 0; }
  function cname(s) { return String(s || "").replace(/[«»"'.,،؛:]/g, " ").replace(/\s+/g, " ").trim(); }

  /* أمر المخزون: الاسم نضيف من غير أرقام، الكمية أول رقم، والسعر اللي بعد «بـ/بسعر» أو آخر رقم */
  function parseStockCommand(text) {
    var body = String(text || "").replace(/^.*?(ضيف|اضف|أضف)\s+(صنف\s+)?/, "");
    var pm = body.match(/(?:بسعر|بـ|\sب)\s*(\d+(?:\.\d+)?)/);
    var price = pm ? Number(pm[1]) : null;
    var nums = (body.match(/\d+(?:\.\d+)?/g) || []).map(Number);
    var qty;
    if (pm) {
      var others = nums.filter(function (v) { return v !== price; });
      qty = others.length ? others[0] : 1;
    } else if (nums.length >= 2) {
      qty = nums[0];
      price = nums[nums.length - 1];
    } else {
      qty = nums.length ? nums[0] : 1;
    }
    var unit = "قطعة";
    ["كيلو", "لتر", "متر", "كرتونة", "علبة", "كيس"].forEach(function (u) { if (body.indexOf(u) > -1) unit = u; });
    if (body.indexOf("علب") > -1) unit = "علبة";
    if (body.indexOf("قطع") > -1) unit = "قطعة";
    var name = cname(body
      .replace(/(?:بسعر|بـ|\sب)\s*\d+(?:\.\d+)?/g, " ")
      .replace(/\d+(?:\.\d+)?/g, " ")
      .replace(/كيلو|لتر|متر|كرتونة|علبة|علب|كيس|قطعة|قطع/g, " "));
    return { name: name, qty: qty, unit: unit, price: price };
  }

  /* حاسبة آمنة: جمع/طرح/ضرب/قسمة وأقواس بس — مفيش Function ولا eval على كلام المستخدم */
  function safeCalc(expr) {
    var text = String(expr || "").replace(/\s+/g, "");
    if (!text || !/^[0-9+\-*/().]+$/.test(text)) return null;
    var i = 0;
    function peek() { return text.charAt(i); }
    function num() {
      var start = i;
      while (i < text.length && /[0-9.]/.test(text.charAt(i))) i += 1;
      if (start === i) return null;
      var v = Number(text.slice(start, i));
      return isFinite(v) ? v : null;
    }
    function factor() {
      var c = peek();
      if (c === "-") { i += 1; var neg = factor(); return neg === null ? null : -neg; }
      if (c === "+") { i += 1; return factor(); }
      if (c === "(") {
        i += 1;
        var inner = expression();
        if (inner === null || peek() !== ")") return null;
        i += 1;
        return inner;
      }
      return num();
    }
    function term() {
      var value = factor();
      if (value === null) return null;
      while (peek() === "*" || peek() === "/") {
        var op = text.charAt(i);
        i += 1;
        var rhs = factor();
        if (rhs === null) return null;
        if (op === "/") { if (rhs === 0) return null; value = value / rhs; }
        else value = value * rhs;
      }
      return value;
    }
    function expression() {
      var value = term();
      if (value === null) return null;
      while (peek() === "+" || peek() === "-") {
        var op = text.charAt(i);
        i += 1;
        var rhs = term();
        if (rhs === null) return null;
        value = op === "+" ? value + rhs : value - rhs;
      }
      return value;
    }
    var result = expression();
    if (result === null || i !== text.length) return null;
    return Math.round(result * 1e10) / 1e10;
  }

  function runPending(D) {
    if (!PENDING) return null;
    if (PENDING.type === "delete-stock") {
      var list = D.items();
      var idx = -1;
      list.forEach(function (x, i) { if (String(x.name || "").trim() === PENDING.name) idx = i; });
      if (idx < 0) return "الصنف «" + PENDING.name + "» مش موجود خلاص.";
      var removed = list.splice(idx, 1)[0];
      if (D.write(D.keys.items, list) === false) return "مقدرتش أحفظ — التخزين ممتلئ.";
      if (D.trashPush) D.trashPush("stock", removed);
      return "اتمسح «" + removed.name + "» من المخزون، وراح لسلة المهملات.";
    }
    return null;
  }

  var PENDING = null; // أمر مستني تأكيد

  /* بحث شامل في كل الأقسام (مخزون · عملاء · فواتير · مصاريف · ديون · مهام) */
  function searchAll(D, q) {
    var out = [];
    var has = function (text) { return String(text || "").indexOf(q) > -1; };
    if (D.items) {
      D.items().forEach(function (row) {
        if (has(row.name)) out.push("مخزون: " + row.name + " — " + (row.qty || 0) + " " + (row.unit || ""));
      });
    }
    if (D.customers) {
      D.customers().forEach(function (row) {
        if (has(row.name)) out.push("عميل: " + row.name + (row.phone ? " — " + row.phone : "") + (row.total ? " · إجمالي " + row.total : ""));
      });
    }
    if (D.invoices) {
      D.invoices().forEach(function (row) {
        var inRows = (row.rows || []).some(function (line) { return has(line.name); }) || has(row.item);
        var who = row.client || row.customer;
        if (has(who) || inRows) out.push("فاتورة " + (row.number || "") + " — " + (who || "من غير اسم") + " · " + (row.total || 0) + " ج.م");
      });
    }
    if (D.expenses) {
      D.expenses().forEach(function (row) {
        if (has(row.name)) out.push("مصروف: " + row.name + " — " + (row.amount || 0) + " ج.م");
      });
    }
    if (D.debts) {
      D.debts().forEach(function (row) {
        if (has(row.name)) out.push("دين: " + row.name + " — " + (row.amount || 0) + " ج.م");
      });
    }
    var tasks = D.appts ? D.appts() : (D.tasks ? D.tasks() : []);
    if (tasks) {
      tasks.forEach(function (row) {
        if (has(row.title)) out.push("مهمة: " + row.title + (row.date ? " — " + row.date : ""));
      });
    }
    return out.slice(0, 20);
  }

  function localRun(text) {
    var D = window.CoreData;
    if (!D) return null;
    var t = dg(text).trim();
    if (!t) return null;

    // تأكيد أو إلغاء الأمر اللي مستني
    if (PENDING) {
      if (/^(أيوه|ايوه|أكيد|اكيد|تمام|ماشي|ينفع|نفّذ|نفذ|آه|اه)$/.test(t)) {
        var done = runPending(D);
        PENDING = null;
        return done;
      }
      if (/^(لأ|لا|بلاش|الغاء|إلغاء|بطل|cancel)$/i.test(t)) {
        PENDING = null;
        return "تمام — لغيت الأمر. مفيش حاجة اتغيرت.";
      }
      PENDING = null; // أي كلام تاني = أمر جديد
    }

    // حذف صنف: بنسأل الأول قبل ما نمسح
    var del = t.match(/^(?:امسح|احذف|شيل)\s+(?:صنف\s+)?(.+)$/);
    if (del && !/مهمة|موعد|مصروف|فاتورة/.test(t)) {
      var want = cname(del[1]);
      var hit = D.items().filter(function (x) { return String(x.name || "").trim() === want; })[0];
      if (!hit) return "مفيش صنف اسمه «" + want + "» في المخزون.";
      PENDING = { type: "delete-stock", name: want };
      return "متأكد إنك عايز تمسح «" + want + "» من المخزون؟ اكتب «أيوه» وأنا أنفّذ، أو «لأ» وأنا ألغي. (لو اتمسح هيروح لسلة المهملات وينفع يترجع)";
    }

    /* بيع من المحادثة — بينادي نفس دالة البيع بتاعة الواجهة (CoreSale) */
    var sale = t.match(/^(?:بيع|سجّل بيع|سجل بيع)\s+(.+)$/);
    if (sale) {
      var saleBody = sale[1];
      var clientMatch = saleBody.match(/(?:للعميل|لـ|على حساب)\s+(.+)$/);
      var saleClient = clientMatch ? cname(clientMatch[1]) : "";
      if (clientMatch) saleBody = saleBody.slice(0, clientMatch.index);
      var salePaid = !/(آجل|اجل|على الحساب)/.test(t);
      var parsed = parseStockCommand("ضيف " + saleBody);
      if (parsed && parsed.name) {
        if (!window.CoreSale) return "دالة البيع لسه ما اتحمّلتش — اعمل تحديث للصفحة وحاول تاني.";
        var stockRow = D.items().filter(function (x) { return String(x.name || "").trim() === parsed.name; })[0];
        var salePrice = parsed.price;
        if (salePrice == null) salePrice = stockRow ? Number(stockRow.price) || 0 : 0;
        var sold = window.CoreSale.commit({
          rows: [{ name: parsed.name, qty: parsed.qty, price: salePrice }],
          client: saleClient,
          paid: salePaid
        });
        if (!sold.ok) return "مابعتش: " + (sold.error || "خطأ");
        var done = "اتنفّذ — فاتورة " + sold.invoice.number + " بإجمالي " + sold.total + " ج.م.";
        if (sold.report && sold.report.stock && sold.report.stock.length) {
          done += " المخزون بقى " + sold.report.stock[0].qty + (stockRow && stockRow.unit ? " " + stockRow.unit : "") + ".";
        }
        if (sold.report && sold.report.customer) done += " على العميل " + sold.report.customer.name + " (إجماليه " + sold.report.customer.total + " ج.م).";
        if (sold.report && sold.report.debt) done += " آجل " + sold.report.debt.amount + " ج.م في دفتر الديون.";
        return done;
      }
    }

    if (/(ضيف|اضف|أضف)\s+(صنف|\d)/.test(t) && !/(مهمة|موعد|مصروف|فاتورة)/.test(t)) {
      var p = parseStockCommand(t);
      if (!p.name) return null;
      var list = D.items();
      var hit = list.filter(function (x) { return String(x.name || "").trim() === p.name; })[0];
      if (hit) { hit.qty = Number(hit.qty || 0) + p.qty; if (p.price != null) hit.price = p.price; }
      else list.push({ name: p.name, qty: p.qty, unit: p.unit, price: p.price == null ? "" : p.price, min: 0 });
      if (D.write(D.keys.items, list) === false) return "مقدرتش أحفظ في المخزون — التخزين ممتلئ. خد نسخة احتياطية من الزرار تحت.";
      return "اتنفّذ — المخزون: " + (hit ? "زوّدت " : "ضفت ") + p.name + " " + p.qty + " " + p.unit + (p.price != null ? " بـ" + p.price : "") + ". الرقم اتحدّث في أداة المخزون.";
    }

    if (/(سجّل|سجل|سجّلت)\s+مصروف/.test(t)) {
      var b2 = t.replace(/^.*?(سجّل|سجل|سجّلت)\s+مصروف\s*/, "");
      var amount = fnum(b2);
      var nm = cname(b2.replace(/(\d+(?:\.\d+)?)/, "").replace(/جنيه|ج\.م/g, ""));
      if (!amount) return null;
      var row = D.addExpense({ name: nm || "مصروف", amount: amount });
      if (D.lastSave && D.lastSave().ok === false) return "مقدرتش أحفظ المصروف — التخزين ممتلئ. خد نسخة احتياطية من الزرار تحت.";
      return "اتنفّذ — الحسابات: سجّلت مصروف " + row.amount + " — " + row.name + ".";
    }

    if (/(ضيف|اضف|أضف)\s+(مهمة|موعد)/.test(t)) {
      var b3 = t.replace(/^.*?(ضيف|اضف|أضف)\s+(مهمة|موعد)\s*/, "");
      var title = cname(b3);
      if (!title) return null;
      var d = new Date(); var iso = d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2);
      D.addTask({ title: title, date: iso, from: "الرئيسية" });
      return "اتنفّذ — المهام: ضفت «" + title + "» على " + iso + ".";
    }

    // بحث شامل: بيدوّر في كل الأقسام مرة واحدة
    var find = t.match(/^(?:دوّر|دور|ابحث|بحث)\s+(?:على|عن|في)?\s*(.+)$/);
    if (find) {
      var q = cname(find[1]);
      if (!q) return null;
      var found = searchAll(D, q);
      if (!found.length) return "مفيش نتائج لـ«" + q + "» في أي قسم.";
      return "«" + q + "»:\n" + found.join("\n");
    }

    if (/(احسب|كم|حسبة)/.test(t) && /\d\s*[\+\-\*\/x×]\s*\d/.test(t)) {
      var ex = t.replace(/[^0-9\+\-\*\/\.\(\)\s]/g, " ").replace(/\s+/g, "");
      var mm2 = ex.match(/[\d\.\+\-\*\/\(\)]+/);
      if (!mm2) return null;
      var val = safeCalc(mm2[0]);
      if (typeof val === "number" && isFinite(val)) return "اتنفّذ — الحسبة: " + mm2[0] + " = " + val;
    }
    return null;
  }

  function sayResult(text) {
    var box = document.getElementById("answer");
    if (!box) return;
    var d = document.createElement("div");
    d.style.cssText = "margin:8px 0;padding:10px 12px;border-radius:12px;background:color-mix(in srgb,#111 10%,transparent);border:1px solid var(--accent, #111);font-weight:700";
    d.textContent = text;
    box.innerHTML = "";
    box.appendChild(d);
  }

  function wireLocal() {
    var run = document.getElementById("run");
    var prompt = document.getElementById("prompt");
    if (!run || !prompt || run.getAttribute("data-local-wired")) return;
    run.setAttribute("data-local-wired", "1");
    ensureData(function () {
      run.addEventListener("click", function (e) {
        var out = localRun(prompt.value);
        if (!out) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        sayResult(out);
        prompt.value = "";
      }, true);
    });
  }

  function wire() {
    var send = document.querySelector(".send-btn");
    var prompt = document.querySelector("#prompt");
    if (!send || !prompt || send.getAttribute("data-lock-wired")) return;
    send.setAttribute("data-lock-wired", "1");
    send.addEventListener("click", function (e) {
      var it = hit(prompt.value);
      if (!it) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      say(it);
    }, true);
  }

  /* ارتفاع صندوق الكتابة الفعلي — الأزرار العايمة بتتحرك فوقه مش فوقه */
  var composerSync = null;
  function trackComposer() {
    var cw = document.querySelector(".composer-wrap");
    if (!cw) return;
    function set() {
      try {
        var r = cw.getBoundingClientRect();
        var hh = Math.round(r.height) || 89;
        document.documentElement.style.setProperty("--composer-h", hh + "px");
        /* الزرار العايم: تحت صندوق الكتابة لو فيه مكان، وفوقه لو الكومبوزر لازق في آخر الشاشة */
        var room = window.innerHeight - r.bottom;
        var top = room >= 62 ? r.bottom + 12 : r.top - 56;
        document.documentElement.style.setProperty("--vault-chip-top", Math.max(8, Math.round(top)) + "px");
      } catch (e) {}
    }
    set();
    composerSync = set;
    try { if (window.ResizeObserver) new ResizeObserver(set).observe(cw); } catch (e) {}
    /* الخيط بيكبر/يصغر من غير ما صندوق الكتابة يتغير حجمه — بنتابع محتواه كمان */
    try {
      var th = document.querySelector(".thread");
      if (th && window.MutationObserver) new MutationObserver(set).observe(th, { childList: true, subtree: true });
    } catch (e) {}
    window.addEventListener("resize", set);
    window.addEventListener("orientationchange", function () { setTimeout(set, 250); });
  }

  /* «محادثة جديدة» مكتوبة مرتين: في الزرار وفي العنوان — العنوان بيختفي وهو لسه فاضي */
  function dedupeChatTitle() {
    var t = document.getElementById("chat-title");
    if (!t) return;
    var txt = (t.textContent || "").trim();
    var hide = txt === "محادثة جديدة" || txt === "";
    if (hide !== (t.getAttribute("data-dupe-hidden") === "1")) {
      t.setAttribute("data-dupe-hidden", hide ? "1" : "0");
      t.style.display = hide ? "none" : "";
    }
  }

  /* شاشة المحادثة مفتوحة؟ الأزرار العايمة بتتحرك فوق الكومبوزر بس فيها */
  function markChatOpen() {
    var ai = document.getElementById("sec-ai");
    var open = !!(ai && !ai.hidden);
    document.body.classList.toggle("chat-open", open);
  }

  function boot() {
    injectCss();
    build();
    var ai = document.getElementById("sec-ai");
    // موبايل: عمود واحد. المحادثة هي الشاشة الأولى، ومفيش قسم تاني ظاهر جنبها — الباقي من ☰
    if (ai && window.innerWidth <= 760) {
      var allSecs = document.querySelectorAll(".section[data-section]");
      for (var si = 0; si < allSecs.length; si++) { if (allSecs[si] !== ai) allSecs[si].hidden = true; }
      ai.hidden = false;
      var navTabs = document.querySelectorAll(".drawer .tab[data-open]");
      for (var ti = 0; ti < navTabs.length; ti++) navTabs[ti].classList.toggle("active", navTabs[ti].getAttribute("data-open") === "ai");
    } else if (ai && ai.hidden) {
      ai.hidden = false;
    }
    var h = document.getElementById("sec-home");
    if (h) h.hidden = true;
    trackComposer();
    markChatOpen();
    dedupeChatTitle();
    document.addEventListener("core:section", markChatOpen);
    wire();
    wireLocal();
    setInterval(function () {
      var hh = document.getElementById("sec-home");
      if (hh && !hh.hidden) hh.hidden = true;
      wire();
      wireLocal();
      dedupeChatTitle();
      if (composerSync) composerSync();
      refresh();
    }, 700);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
