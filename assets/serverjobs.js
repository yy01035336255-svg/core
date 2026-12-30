/* ============================================================
   مستر يوسف — مهام السيرفر (v3.43.0)
   ------------------------------------------------------------
   المهمة بتتحط في طابور على الـworker والـ cron بيشغّلها كل دقيقة،
   حتى لو التطبيق مقفول. الملف ده لوحده عشان app.js يفضل صغير.
   ============================================================ */

(function () {
  "use strict";

  var B = window.CoreBridge;
  if (!B) return;

  var store = B.store;
  var $ = B.$;
  var el = B.el;

  /* الدوال اتشالت من سوبابيز بعد الترحيل — المهام على الـworker */
  var WORKER_HOST = "https://core.yy01035336255.workers.dev";

  /* ---------- ٦س) مهام السيرفر (v3.43.0) ----------
     المهمة بتتحط في طابور على سوبابيز، والـ cron بيشغّلها كل دقيقة
     حتى لو التطبيق مقفول. الحالة والنتيجة بتيجي هنا لما يفتح تاني.
     القراءة/الكتابة بجلسة المستخدم بس (RLS) — مفيش أي وصول عام.
  ---------------------------------------------- */

  var JOBS_KINDS = {
    fetch_page: { label:"اقرا صفحة", icon:""},
    probe_url: { label:"اختبر رابط", icon:""},
    csv_stats: { label:"إحصائيات CSV", icon:""},
    api_ping: { label:"نداء API", icon:""}
  };

  function jobsSession() {
    try {
      var session = (window.CoreAuth && window.CoreAuth.session && window.CoreAuth.session()) || null;
      if (!session) session = JSON.parse(store.get("core.auth.session", "") || "null");
      return session && session.token ? { access_token: session.token } : null;
    } catch (error) { return null; }
  }

  async function jobsCall(payload) {
    var session = jobsSession();
    if (!session) throw new Error("سجّل دخولك من الإعدادات الأول عشان المهام تشتغل على السيرفر.");
    var response = await fetch(WORKER_HOST + "/jobs", {
      method: "POST",
      headers: { "Authorization": "Bearer " + session.access_token, "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
    var data = await response.json().catch(function () { return null; });
    if (!response.ok) {
      var reason = data && data.error ? data.error : "HTTP " + response.status;
      if (reason ==="sign_in_required") throw new Error("الجلسة انتهت — سجّل دخولك من الإعدادات تاني.");
      throw new Error("السيرفر رفض الطلب (" + reason + ")");
    }
    return data || {};
  }

  function jobsAgo(iso) {
    if (!iso) return "";
    var when = new Date(iso).getTime();
    if (!when) return "";
    var minutes = Math.round((Date.now() - when) / 60000);
    if (minutes < 1) return "دلوقتي";
    if (minutes < 60) return "من " + minutes + " دقيقة";
    var hours = Math.round(minutes / 60);
    if (hours < 24) return "من " + hours + " ساعة";
    return "من " + Math.round(hours / 24) + " يوم";
  }

  function initServerJobsPanel() {
    var kindEl = $("jobs-kind"), urlEl = $("jobs-url"), addBtn = $("jobs-add");
    var refreshBtn = $("jobs-refresh"), statusEl = $("jobs-status"), listEl = $("jobs-list");
    if (!addBtn || !listEl) return;

    function setStatus(text, tone) {
      if (!statusEl) return;
      statusEl.textContent = text || "";
      statusEl.className = "status" + (tone ? " " + tone : "");
    }

    function render(jobs) {
      listEl.innerHTML = "";
      if (!jobs || !jobs.length) {
        listEl.appendChild(el("p", "hint", "مفيش مهام لسه. حط رابط واضغط «شغّلها على السيرفر»."));
        return;
      }
      jobs.forEach(function (job) {
        var row = el("div", "job-row");
        var head = el("div", "job-head");
        var meta = JOBS_KINDS[job.kind] || { label: job.kind, icon: "•" };
        head.appendChild(el("span", "job-chip", meta.icon + " " + meta.label));
        head.appendChild(el("span","job-state job-"+ String(job.status ||"queued"), job.status ==="done"?"خلصت": job.status ==="failed"?"فشلت": job.status ==="running"?"بتشتغل دلوقتي":"في الطابور"));
        head.appendChild(el("span", "job-when", jobsAgo(job.created_at)));
        row.appendChild(head);
        row.appendChild(el("div", "job-url", String((job.params && job.params.url) || "")));
        if (job.result) {
          var out = el("pre", "job-result");
          out.textContent = String(job.result).slice(0, 1200);
          row.appendChild(out);
        }
        if (job.error) row.appendChild(el("div", "job-error", String(job.error)));
        listEl.appendChild(row);
      });
    }

    async function refresh(quiet) {
      if (!jobsSession()) {
        listEl.innerHTML = "";
        listEl.appendChild(el("p","hint","سجّل دخولك من الإعدادات عشان تشوف مهامك على السيرفر."));
        return;
      }
      if (!quiet) setStatus("بجيب الحالة…");
      try {
        var data = await jobsCall({ action: "list" });
        render(data.jobs || []);
        if (!quiet) setStatus("");
      } catch (error) {
        setStatus(error && error.message ? error.message : "مش قادر أجيب المهام.", "bad");
      }
    }

    addBtn.addEventListener("click", async function () {
      var url = (urlEl && urlEl.value || "").trim();
      if (!/^https?:\/\//i.test(url)) { setStatus("اكتب رابط كامل يبدأ بـ https://", "bad"); if (urlEl) urlEl.focus(); return; }
      addBtn.disabled = true;
      setStatus("بحطها في الطابور…");
      try {
        await jobsCall({ action: "enqueue", kind: kindEl ? kindEl.value : "fetch_page", params: { url: url } });
        if (urlEl) urlEl.value = "";
        setStatus("دخلت الطابور — هتشتغل في خلال دقيقة، وتلاقي النتيجة هنا حتى لو قفلت التطبيق.","ok");
        await refresh(true);
      } catch (error) {
        setStatus(error && error.message ? error.message : "مش قادر أحط المهمة.", "bad");
      } finally {
        addBtn.disabled = false;
      }
    });

    if (refreshBtn) refreshBtn.addEventListener("click", function () { refresh(false); });
    document.addEventListener("core:section", function (event) {
      if (event && event.detail && event.detail.name === "serverjobs") refresh(true);
    });
    document.addEventListener("core:auth-changed", function () { refresh(true); });
    refresh(true);
  }

  async function toolServerJob(args) {
    var url = String(args.url || "").trim();
    if (!/^https?:\/\//i.test(url)) throw new Error("ابعت رابط كامل يبدأ بـ https://");
    var kind = String(args.kind || "fetch_page");
    if (!JOBS_KINDS[kind]) kind = "fetch_page";
    await jobsCall({ action: "enqueue", kind: kind, params: { url: url } });
    return "المهمة دخلت طابور السيرفر — هتشتغل في خلال دقيقة وتلاقي النتيجة في «⏱ مهام السيرفر» حتى لو قفلت التطبيق.";
  }


  window.CoreServerJobs = { init: initServerJobsPanel, tool: toolServerJob };

  try { initServerJobsPanel(); } catch (error) { console.error("server jobs panel failed", error); }
})();
