(function () {
    "use strict";
    var chips = document.getElementById("sr-chips");
    var log = document.getElementById("sr-log");
    if (!chips) return;
    /* التشغيل الذاتي بقى على Firestore: الطابور والمهام بيتنفّذوا من worker/core
       (الـcron كل دقيقة). مفيش سوبابيز هنا خلاص — بنقرا من نفس المسار الحقيقي
       اللي التنفيذ بيكتب فيه، مش من نسخة قديمة. */
    var WORKER = "https://core.yy01035336255.workers.dev";
    var rendered = false;
    var reportLine = "";
    function chip(text, tone) {
      var span = document.createElement("span");
      span.className = "pg-chip" + (tone ? " pg-chip--" + tone : "");
      span.textContent = text;
      chips.appendChild(span);
    }
    function line(text) {
      var li = document.createElement("li");
      li.textContent = text;
      log.appendChild(li);
    }
    function mins(iso) {
      if (!iso) return null;
      var t = new Date(iso).getTime();
      if (isNaN(t)) return null;
      return Math.max(0, Math.round((Date.now() - t) / 60000));
    }
    function show(q) {
      chips.innerHTML = "";
      var down = !!q.stalled;
      chip(down ? "واقف" : "شغال", down ? "active" : "done");
      if (q.worker_ok !== undefined) chip(q.worker_ok ? "الـworker شغال" : "الـworker مش رادّ", q.worker_ok ? "done" : "active");
      chip("آخر نشاط: " + (q.idle_minutes === null || q.idle_minutes === undefined ? "مش معروف" : q.idle_minutes + " دقيقة"));
      chip("مستني: " + (q.waiting || 0), q.waiting ? "active" : "");
      chip("فشل: " + (q.failed || 0), q.failed ? "active" : "");
      if (q.running) chip("شغال دلوقتي: " + q.running);
      log.innerHTML = "";
      if (q.note) line(q.note);
      if (q.last_run_at) line("آخر تشغيل: " + String(q.last_run_at).replace("T", " ").slice(0, 16));
      if (q.last_run_conclusion) line("نتيجة آخر run: " + q.last_run_conclusion);
      if (reportLine) line(reportLine);
      rendered = true;
    }
    /* من صفوف job_queue الحقيقية في Firestore */
    function fromJobs(jobs, workerOk) {
      var waiting = 0, running = 0, failed = 0, last = null, oldestWait = null;
      jobs.forEach(function (j) {
        var st = String(j.status || "");
        if (st === "queued") {
          waiting++;
          var age = mins(j.created_at);
          if (age !== null && (oldestWait === null || age > oldestWait)) oldestWait = age;
        }
        if (st === "running") running++;
        if (st === "failed" && String(j.error || "") !== "اتلغت") failed++;
        var at = j.finished_at || j.created_at;
        if (at && (!last || String(at) > String(last))) last = at;
      });
      return {
        stalled: !workerOk || (waiting > 0 && oldestWait !== null && oldestWait > 20),
        worker_ok: workerOk,
        waiting: waiting,
        running: running,
        failed: failed,
        idle_minutes: mins(last),
        last_run_at: last,
        note: workerOk
          ? "الطابور من Firestore · الـcron بياخد المهام كل دقيقة"
          : "الـworker مش رادّ — التنفيذ الذاتي واقف"
      };
    }
    function showNoData(workerOk) {
      chips.innerHTML = "";
      chip(workerOk === false ? "الـworker مش رادّ" : "محتاج تسجيل دخول", "active");
      chip("الأرقام الحقيقية بعد الدخول");
      log.innerHTML = "";
      line("سجّل الدخول عشان تشوف طابور المهام وآخر نشاط من Firestore.");
      if (reportLine) line(reportLine);
      rendered = true;
    }
    var sess = null;
    try { sess = JSON.parse(localStorage.getItem("core.auth.session") || "null"); } catch (e) { sess = null; }
    var workerOkP = fetch(WORKER + "/api/tokens/health", { cache: "no-store" })
      .then(function (r) { return r.ok; })
      .catch(function () { return false; });
    if (sess && sess.token) {
      Promise.all([
        workerOkP,
        fetch(WORKER + "/jobs", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: "Bearer " + sess.token },
          body: JSON.stringify({ action: "list" }),
          cache: "no-store"
        })
          .then(function (r) { return r.ok ? r.json() : null; })
          .catch(function () { return null; })
      ])
        .then(function (res) {
          var workerOk = res[0], data = res[1];
          if (!data || !data.ok || !data.jobs) { showNoData(workerOk); return; }
          show(fromJobs(data.jobs, workerOk));
        })
        .catch(function () { showNoData(null); });
    } else {
      workerOkP.then(function (ok) { showNoData(ok); });
    }

    fetch("../reports/daily/latest.json?cb=" + Date.now(), { cache: "no-store" })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (report) {
        if (!report || !report.text) return;
        reportLine = "آخر تقرير يومي: " + (report.date || "") + " — " + String(report.text).split("\n")[0];
        if (rendered) line(reportLine);
      })
      .catch(function () {});
  })();
  

(function () {
  "use strict";
  var listEl = document.getElementById("pg-list");
  var qEl = document.getElementById("pg-q");
  var footEl = document.getElementById("pg-foot");
  var DATA = null;
  var filter = "all";

  var LABEL = { done: "خلص", active: "شغال عليه", todo: "لسه" };

  function esc(v) {
    return String(v == null ? "" : v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }
  function num(n) { return String(n).replace(/[0-9]/g, function (d) { return "٠١٢٣٤٥٦٧٨٩"[Number(d)]; }); }

  function render() {
    if (!DATA || !DATA.items) return;
    var term = (qEl.value || "").trim();
    var items = DATA.items.filter(function (it) {
      if (filter !== "all" && it.status !== filter) return false;
      if (!term) return true;
      var hay = it.title + " " + (it.log || []).map(function (l) { return l.note; }).join(" ");
      return hay.indexOf(term) > -1;
    });

    listEl.innerHTML = items.length ? items.map(function (it) {
      var cls = it.status === "done" ? "pg-item--done" : (it.status === "todo" ? "pg-item--todo" : "");
      var chips = '<span class="pg-chip pg-chip--' + (it.status === "done" ? "done" : (it.status === "active" ? "active" : "")) + '">' + esc(LABEL[it.status] || it.status) + '</span>';
      if (it.version) chips += '<span class="pg-chip pg-chip--ver">' + esc(it.version) + '</span>';
      if ((it.log || []).length) chips += '<span class="pg-chip">' + num(it.log.length) + ' تحديث</span>';
      var link = it.link ? '<a class="pg-open" href="../' + esc(it.link) + '">افتح</a>' : "";
      var log = (it.log || []).length
        ? '<ul class="pg-log">' + it.log.slice().reverse().map(function (l) {
            return '<li><b>' + esc(l.v) + '</b><span>' + esc(l.note) + (l.date ? ' <span style="opacity:.7">(' + esc(l.date) + ')</span>' : '') + '</span></li>';
          }).join("") + '</ul>'
        : '<p class="pg-empty">لسه ما اشتغلتش عليه.</p>';
      return '<div class="pg-item ' + cls + '">' +
        '<div class="pg-top"><div class="pg-num">' + num(it.n) + '</div>' +
        '<div class="pg-ttl"><b>' + esc(it.title) + '</b><div class="pg-chips">' + chips + '</div></div>' +
        '<div>' + link + '</div></div>' + log + '</div>';
    }).join("") : '<p class="pg-empty">مفيش بند بالفلتر ده.</p>';

    var done = DATA.items.filter(function (i) { return i.status === "done"; }).length;
    var active = DATA.items.filter(function (i) { return i.status === "active"; }).length;
    var todo = DATA.items.filter(function (i) { return i.status === "todo"; }).length;
    document.getElementById("pg-done").textContent = num(done);
    document.getElementById("pg-active").textContent = num(active);
    document.getElementById("pg-todo").textContent = num(todo);
    document.getElementById("pg-bar").style.width = Math.round((done / DATA.items.length) * 100) + "%";
    footEl.textContent = "آخر تحديث للبيانات: " + (DATA.updated ? new Date(DATA.updated).toLocaleString("ar-EG") : "—") + " · الشاشة بتحدّث نفسها كل دقيقة.";
  }

  function load() {
    fetch("../progress.json?t=" + Date.now(), { cache: "no-store" })
      .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
      .then(function (j) { DATA = j; render(); })
      .catch(function (e) {
        listEl.innerHTML = '<p class="pg-empty">مش لاقي <span dir="ltr">progress.json</span> (' + esc(e.message) + '). جرّب تحديث الصفحة.</p>';
      });
  }

  qEl.addEventListener("input", render);
  Array.prototype.forEach.call(document.querySelectorAll("[data-f]"), function (b) {
    b.addEventListener("click", function () {
      filter = b.getAttribute("data-f");
      Array.prototype.forEach.call(document.querySelectorAll("[data-f]"), function (x) { x.classList.toggle("pg-filt--on", x === b); });
      render();
    });
  });

  load();
  setInterval(load, 60000);

  if (window.CoreShell) CoreShell.mount({ name: "المتابعة", logo: "../shared/logo.svg", hub: "../hub/" });
})();
