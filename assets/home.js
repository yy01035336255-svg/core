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
      return date.toLocaleString("ar-EG", { timeZone: "Africa/Cairo", day: "numeric", month: "long", hour: "numeric", minute: "2-digit" });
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

  async function loadReports() {
    var rows = await rest("/rest/v1/watch_reports?select=title,kind,body,created_at&order=created_at.desc&limit=3");
    return Array.isArray(rows) ? rows : [];
  }

  async function loadDocs() {
    var rows = await rest("/rest/v1/kb_docs?select=id&limit=500");
    return Array.isArray(rows) ? rows.length : 0;
  }

  async function lastTest() {
    var response = await fetch("https://api.github.com/repos/" + REPO + "/actions/workflows/guard.yml/runs?per_page=1", {
      headers: { "Accept": "application/vnd.github+json" }
    });
    var data = await response.json();
    return data && data.workflow_runs && data.workflow_runs[0];
  }

  async function siteHealth() {
    try {
      var response = await fetch("assets/health.json?cb=" + Date.now());
      if (!response.ok) return null;
      return await response.json();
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
    var statsEl = $("home-stats");
    var latestEl = $("home-latest");
    var tasksEl = $("home-tasks");
    var healthEl = $("home-health");
    var atEl = $("home-at");
    if (!statsEl) return;

    var version = (store.get("core.version", "") || document.getElementById("version-badge") || {}).textContent || "";
    version = String(version).replace(/^.*v/, "v").trim();

    statsEl.innerHTML = "";
    statsEl.appendChild(stat(report.tasks.active.length, "مهمة شغالة", "ok"));
    statsEl.appendChild(stat(report.reports.length ? when(report.reports[0].created_at) : "—", "آخر تقرير"));
    statsEl.appendChild(stat(report.docs, "مستند في المكتبة"));
    statsEl.appendChild(stat(version || "—", "الإصدار الحالي"));

    if (latestEl) {
      latestEl.innerHTML = "";
      if (report.reports.length) {
        var latest = report.reports[0];
        var box = el("div", "home-report");
        box.appendChild(el("div", "home-report-head", (latest.title || "تقرير") + " · " + when(latest.created_at)));
        box.appendChild(el("p", "home-report-body", String(latest.body || "").slice(0, 320)));
        latestEl.appendChild(box);
        if (report.reports.length > 1) {
          var more = el("div", "home-more");
          report.reports.slice(1).forEach(function (item) {
            more.appendChild(el("div", "home-more-row", (item.title || "تقرير") + " · " + when(item.created_at)));
          });
          latestEl.appendChild(more);
        }
      } else {
        latestEl.appendChild(el("p", "muted", "مفيش تقارير لسه. أول مهمة هتشتغل هتكتب هنا."));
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
      healthEl.appendChild(healthRow("الحساب", signedIn ? "داخل" : "مش داخل", signedIn ? "ok" : "warn", signedIn ? "" : "سجّل من ⚙️"));
      healthEl.appendChild(healthRow("سوبابيز", report.db, report.db === "متصل" ? "ok" : "bad"));
      if (report.health) {
        var hs = report.health.status === "ok" ? "شغال" : (report.health.status === "stale" ? "نشر متأخر" : "واقع");
        healthEl.appendChild(healthRow("الموقع المنشور", hs, report.health.status === "ok" ? "ok" : (report.health.status === "stale" ? "warn" : "bad"),
          report.health.note && report.health.status !== "ok" ? report.health.note : when(report.health.checked_at)));
      }
      healthEl.appendChild(healthRow("المكتبة", report.docs + " مستند", "ok"));
      var gkey = store.get("core.key.google", "");
      healthEl.appendChild(healthRow("موديل Google (المكتبة)", gkey ? "مفتاح محفوظ" : "محتاج مفتاح", gkey ? "ok" : "warn",
        gkey ? "الفهرسة والإجابة شغالين بيه" : "حطّه في ⚙️ — مجاني من Google AI Studio"));
      var test = report.test;
      var testText = !test ? "لسه" : (test.conclusion === "success" ? "نجح" : (test.conclusion === "failure" ? "فشل ورجع لوحده" : (test.status || "")));
      healthEl.appendChild(healthRow("آخر اختبار على جيت هاب", testText, test && test.conclusion === "success" ? "ok" : (test && test.conclusion === "failure" ? "bad" : "warn"),
        test ? when(test.updated_at || test.created_at) : ""));
    }

    if (atEl) atEl.textContent = "اتحدث " + when(new Date().toISOString());
  }

  async function load() {
    var report = { tasks: { all: [], active: [] }, reports: [], docs: 0, db: "مش متاح", worker: "…", test: null };
    // حالة الموقع وآخر اختبار مش محتاجين تسجيل دخول — بنجيبهم على طول
    try { report.health = await siteHealth(); } catch (error) {}
    try { report.test = await lastTest(); } catch (error) {}

    if (!session()) {
      render(report);
      var stats = $("home-stats");
      if (stats) {
        stats.innerHTML = "";
        var note = el("div", "home-stat home-note");
        note.appendChild(el("strong", "", "—"));
        note.appendChild(el("span", "", "سجّل دخولك من ⚙️ عشان تشوف أرقامك"));
        stats.appendChild(note);
      }
      return;
    }
    try {
      report.tasks = await loadTasks();
      report.db = "متصل";
    } catch (error) { report.db = "مش متاح"; }
    try { report.reports = await loadReports(); } catch (error) {}
    try { report.docs = await loadDocs(); } catch (error) {}
    try { report.test = await lastTest(); } catch (error) {}
    try { report.worker = await workerReady(); } catch (error) { report.worker = "error"; }
    try { report.health = await siteHealth(); } catch (error) {}
    render(report);
  }

  function init() {
    if (!$("home-stats")) return;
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
