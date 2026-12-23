/* ============================================================
   حلقة السرعة: سجل التغييرات + حالة الاختبار التلقائي
   ------------------------------------------------------------
   كل push على main بيشغّل اختبار (tests/smoke.mjs) على جيت هاب.
   لو نجح، الصفحة بتتحدث عادي. لو فشل، الـ workflow بيرجّع آخر
   commit لوحده. الكارت ده بيقرا آخر نتيجة من GitHub Actions API
   العامة (مفيش أي مفتاح ولا حساب).
   ============================================================ */

(function () {
  "use strict";

  var B = window.CoreBridge;
  if (!B) return;
  var $ = B.$;
  var el = B.el;

  var REPO = (window.CoreRepo && window.CoreRepo.owner) ? window.CoreRepo.owner + "/" + window.CoreRepo.repo : "yy01035336255-svg/core";
  var WORKFLOW = "guard.yml";
  var statusEl, listEl;

  function when(iso) {
    if (!iso) return "";
    var date = new Date(iso);
    if (isNaN(date.getTime())) return "";
    try {
      return date.toLocaleString("ar-EG", { timeZone: "Africa/Cairo", day: "numeric", month: "long", hour: "numeric", minute: "2-digit" });
    } catch (e) { return ""; }
  }

  function verdict(run) {
    if (!run) return { text: "مفيش تشغيل للاختبار لسه.", kind: "" };
    if (run.status && run.status !== "completed") return { text: "الاختبار شغال دلوقتي…", kind: "" };
    if (run.conclusion === "success") return { text: "آخر إصدار عدّى الاختبارات ✓ — " + when(run.updated_at || run.created_at), kind: "ok" };
    if (run.conclusion === "failure") return { text: "الاختبار فشل — الإصدار اللي قبله رجع لوحده · " + when(run.updated_at || run.created_at), kind: "bad" };
    return { text: "آخر تشغيل: " + (run.conclusion || run.status || "—"), kind: "" };
  }

  async function renderStatus() {
    if (!statusEl) return;
    statusEl.textContent = "بقرأ آخر اختبار…";
    statusEl.className = "status";
    try {
      var response = await fetch("https://api.github.com/repos/" + REPO + "/actions/workflows/" + WORKFLOW + "/runs?per_page=1", {
        headers: { "Accept": "application/vnd.github+json" }
      });
      if (!response.ok) throw new Error("HTTP " + response.status);
      var data = await response.json();
      var run = data && data.workflow_runs && data.workflow_runs[0];
      var out = verdict(run);
      statusEl.textContent = out.text;
      statusEl.className = "status" + (out.kind ? " " + out.kind : "");
      if (run && run.html_url) statusEl.setAttribute("title", run.html_url);
    } catch (error) {
      statusEl.textContent = "مش قادر أقرا حالة الاختبار دلوقتي.";
      statusEl.className = "status";
    }
  }

  async function renderLog() {
    if (!listEl) return;
    try {
      var response = await fetch("assets/changelog.json?v=" + Date.now());
      var log = await response.json();
      var entries = (log && log.entries) || [];
      listEl.innerHTML = "";
      entries.forEach(function (entry, index) {
        var block = el("div", "log-item" + (index === 0 ? " log-new" : ""));
        var head = el("div", "log-head");
        head.appendChild(el("strong", "", "v" + entry.version));
        head.appendChild(el("span", "log-date", entry.date || ""));
        if (index === 0) head.appendChild(el("span", "log-badge", "الجديد"));
        block.appendChild(head);
        block.appendChild(el("p", "log-title", entry.title || ""));
        var ul = el("ul", "log-changes");
        (entry.changes || []).forEach(function (line) {
          ul.appendChild(el("li", "", line));
        });
        block.appendChild(ul);
        listEl.appendChild(block);
      });
    } catch (error) {
      listEl.innerHTML = "";
      listEl.appendChild(el("p", "muted", "مش قادر أقرا سجل التغييرات."));
    }
  }

  function init() {
    statusEl = $("guard-status");
    listEl = $("changelog-body");
    if (!statusEl && !listEl) return;
    renderLog();
    renderStatus();
    var tab = document.querySelector('.tab[data-section="soon"]');
    if (tab) tab.addEventListener("click", function () { renderStatus(); });
    document.addEventListener("core:section", function (event) {
      if (event && event.detail && event.detail.name === "soon") renderStatus();
    });
  }

  try { init(); } catch (error) { console.error("guard failed", error); }
})();
