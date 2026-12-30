/* ============================================================
   مستر يوسف — الجدولة (v3.46.0)
   ------------------------------------------------------------
   تشغيل أداة على ميعاد من غير ما التطبيق يفضل مفتوح: الجدولة
   بتدخّل مهمة في طابور مهام السيرفر، والمشغّل بينفّذها.
   ============================================================ */

(function () {
  "use strict";

  var B = window.CoreBridge;
  if (!B) return;

  var store = B.store;
  var $ = B.$;
  var el = B.el;

  /* الدوال اتشالت من سوبابيز بعد الترحيل — الجدولة على الـworker */
  var WORKER_HOST = "https://core.yy01035336255.workers.dev";

  var KINDS = {
    fetch_page: { label:"اقرا صفحة", icon:""},
    probe_url: { label:"اختبر رابط", icon:""},
    csv_stats: { label:"إحصائيات CSV", icon:""},
    api_ping: { label:"نداء API", icon:""}
  };

  var EVERY = { daily: "كل يوم", weekly: "كل أسبوع", hourly: "كل ساعة" };

  function session() {
    try {
      var value = (window.CoreAuth && window.CoreAuth.session && window.CoreAuth.session()) || null;
      if (!value) value = JSON.parse(store.get("core.auth.session", "") || "null");
      return value && value.token ? { access_token: value.token } : null;
    } catch (error) { return null; }
  }

  async function call(payload) {
    var current = session();
    if (!current) throw new Error("سجّل دخولك من الإعدادات الأول عشان الجدولة تشتغل.");
    var response = await fetch(WORKER_HOST + "/schedules", {
      method: "POST",
      headers: { "Authorization": "Bearer " + current.access_token, "Content-Type": "application/json" },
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

  function whenLabel(iso) {
    if (!iso) return "";
    var date = new Date(iso);
    if (!date.getTime()) return "";
    var minutes = Math.round((date.getTime() - Date.now()) / 60000);
    var time = date.toLocaleString("ar-EG-u-nu-latn", { hour: "2-digit", minute: "2-digit" });
    if (minutes < -1440) return "فات";
    if (minutes < 0) return "الميعاد فات (" + time + ")";
    if (minutes < 60) return "بعد " + minutes + " دقيقة (" + time + ")";
    if (minutes < 1440) return "بعد " + Math.round(minutes / 60) + " ساعة (" + time + ")";
    return "بعد " + Math.round(minutes / 1440) + " يوم (" + time + ")";
  }

  function initSchedulesPanel() {
    var kindEl = $("sch-kind"), urlEl = $("sch-url"), everyEl = $("sch-every"), timeEl = $("sch-time");
    var addBtn = $("sch-add"), refreshBtn = $("sch-refresh"), statusEl = $("sch-status"), listEl = $("sch-list");
    if (!addBtn || !listEl) return;

    function setStatus(text, tone) {
      if (!statusEl) return;
      statusEl.textContent = text || "";
      statusEl.className = "status" + (tone ? " " + tone : "");
    }

    function render(rows) {
      listEl.innerHTML = "";
      if (!rows || !rows.length) {
        listEl.appendChild(el("p", "hint", "مفيش جدولة لسه. اختار أداة وحط رابط وميعاد."));
        return;
      }
      rows.forEach(function (row) {
        var box = el("div", "job-row");
        var head = el("div", "job-head");
        var meta = KINDS[row.kind] || { label: row.kind, icon: "•" };
        head.appendChild(el("span", "job-chip", meta.icon + " " + meta.label));
        head.appendChild(el("span", "job-state " + (row.enabled ? "job-done" : "job-failed"), row.enabled ? "شغالة" : "واقفة"));
        head.appendChild(el("span", "job-when", (EVERY[row.every] || "كل يوم") + " · " + row.at_time));
        box.appendChild(head);
        box.appendChild(el("div", "job-url", String((row.params && row.params.url) || "")));
        box.appendChild(el("div", "job-when", row.enabled ? "الجاي: " + whenLabel(row.next_run) : "متوقفة"));

        var tools = el("div", "msg-tools");
        var toggle = el("button","mini", row.enabled ?"⏸ وقّفها":"▶ شغّلها");
        toggle.type = "button";
        toggle.addEventListener("click", async function () {
          try {
            await call({ action: "toggle", id: row.id, enabled: !row.enabled, every: row.every, at_time: row.at_time, weekday: row.weekday });
            await load();
            setStatus(row.enabled ?"وقفتها":"شغّلتها","ok");
          } catch (error) { setStatus(error.message, "bad"); }
        });
        tools.appendChild(toggle);

        var del = el("button","mini","امسح");
        del.type = "button";
        del.addEventListener("click", async function () {
          try {
            await call({ action: "delete", id: row.id });
            await load();
            setStatus("اتمسحت","ok");
          } catch (error) { setStatus(error.message, "bad"); }
        });
        tools.appendChild(del);
        box.appendChild(tools);
        listEl.appendChild(box);
      });
    }

    async function load() {
      if (!session()) {
        listEl.innerHTML = "";
        listEl.appendChild(el("p","hint","سجّل دخولك من الإعدادات عشان تشوف جدولتك."));
        return;
      }
      try {
        var data = await call({ action: "list" });
        render(data.schedules || []);
      } catch (error) {
        setStatus(error && error.message ? error.message : "مش قادر أجيب الجدولة.", "bad");
      }
    }

    addBtn.addEventListener("click", async function () {
      var url = (urlEl && urlEl.value || "").trim();
      if (!/^https?:\/\//i.test(url)) { setStatus("اكتب رابط كامل يبدأ بـ https://", "bad"); return; }
      addBtn.disabled = true;
      setStatus("بضيف…");
      try {
        await call({
          action: "create",
          kind: kindEl ? kindEl.value : "probe_url",
          url: url,
          every: everyEl ? everyEl.value : "daily",
          at_time: timeEl && timeEl.value ? timeEl.value : "09:00"
        });
        if (urlEl) urlEl.value = "";
        setStatus("اتضافت — هتشتغل لوحدها والنتيجة تظهر في مهام السيرفر.","ok");
        await load();
      } catch (error) {
        setStatus(error && error.message ? error.message : "مش قادر أضيف الجدولة.", "bad");
      } finally {
        addBtn.disabled = false;
      }
    });

    if (refreshBtn) refreshBtn.addEventListener("click", load);
    document.addEventListener("core:section", function (event) {
      if (event && event.detail && event.detail.name === "schedules") load();
    });
    document.addEventListener("core:auth-changed", load);
    load();
  }

  async function toolSchedule(args) {
    var url = String(args.url || "").trim();
    if (!/^https?:\/\//i.test(url)) throw new Error("ابعت رابط كامل يبدأ بـ https://");
    var kind = KINDS[String(args.kind)] ? String(args.kind) : "probe_url";
    var every = EVERY[String(args.every)] ? String(args.every) : "daily";
    var at = /^([01]\d|2[0-3]):[0-5]\d$/.test(String(args.at_time || "")) ? String(args.at_time) : "09:00";
    await call({ action: "create", kind: kind, url: url, every: every, at_time: at });
    return "الجدولة اتضافت — " + KINDS[kind].label + " " + EVERY[every] + " الساعة " + at + " (توقيت القاهرة).";
  }

  window.CoreSchedules = { init: initSchedulesPanel, tool: toolSchedule };

  try { initSchedulesPanel(); } catch (error) { console.error("schedules panel failed", error); }
})();
