/* ============================================================
   متصفح الإيجنت — الواجهة
   ------------------------------------------------------------
   المستر بيكتب أمر بالعربي → الصفحة تحوّله خطوات → تبعته للـworker
   (بجلسة المنصة، من غير أي توكن في المتصفح) → الـworker يشغّل
   Chromium حقيقي على GitHub Actions → الصفحة تقرا الحالة والصور.

   العقد مع أي كود تاني: window.CoreBrowser.plan(text) / .run(steps, opts)
   ============================================================ */
(function () {
  "use strict";

  var WORKER = "https://core.yy01035336255.workers.dev";
  var HIST_KEY = "core.browser.runs.v1";
  var MAX_STEPS = 25;
  var POLL_MS = 2500;
  var MAX_WAIT_MS = 11 * 60 * 1000;

  var $ = function (id) { return document.getElementById(id); };
  var state = { job: null, out: null, timer: null, startedAt: 0, lastCount: -1, shots: {} };

  /* ---------- الجلسة ---------- */

  function sessionToken() {
    try {
      if (window.CoreAuth && typeof CoreAuth.session === "function") {
        var s = CoreAuth.session();
        if (s && s.token) return String(s.token);
      }
    } catch (e) { /* تجاهل */ }
    try {
      var raw = JSON.parse(localStorage.getItem("core.auth.session") || "null");
      return raw && raw.token ? String(raw.token) : "";
    } catch (e) { return ""; }
  }

  async function freshToken() {
    var token = sessionToken();
    if (token) return token;
    if (window.CoreAuth && typeof CoreAuth.ensureFresh === "function") {
      await CoreAuth.ensureFresh().catch(function () { return false; });
      return sessionToken();
    }
    return "";
  }

  function rawApi(token, path, opts) {
    var headers = { "Content-Type": "application/json" };
    if (token) headers["Authorization"] = "Bearer " + token;
    return fetch(WORKER + path, {
      method: opts.method || "GET",
      headers: headers,
      body: opts.body ? JSON.stringify(opts.body) : undefined,
      cache: "no-store"
    });
  }

  async function refreshToken() {
    try {
      if (window.CoreAuth && typeof CoreAuth.refreshSession === "function") {
        await CoreAuth.refreshSession();
      } else if (window.CoreAuth && typeof CoreAuth.ensureFresh === "function") {
        await CoreAuth.ensureFresh();
      }
    } catch (e) { /* تجاهل */ }
    return sessionToken();
  }

  async function api(path, opts) {
    opts = opts || {};
    var token = await freshToken();
    if (!token) throw new Error("sign_in_required");
    var res = await rawApi(token, path, opts);
    /* الجلسة في التاب ممكن تكون قديمة (توكن فايربيس بيخلص بعد ساعة) —
       بنجدده مرة واحدة ونعيد الطلب بدل ما نقول للمستر «مش مسجل». */
    if (res.status === 401) {
      var again = await refreshToken();
      if (again) res = await rawApi(again, path, opts);
    }
    var data = null;
    try { data = await res.json(); } catch (e) { data = null; }
    return { status: res.status, ok: res.ok, data: data || {} };
  }

  async function apiBlob(path) {
    var token = await freshToken();
    if (!token) throw new Error("sign_in_required");
    var res = await fetch(WORKER + path, { headers: { Authorization: "Bearer " + token }, cache: "no-store" });
    if (!res.ok) throw new Error("shot_" + res.status);
    return await res.blob();
  }

  /* ---------- أدوات ---------- */

  function esc(text) {
    return String(text == null ? "" : text).replace(/[&<>"]/g, function (c) {
      return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c];
    });
  }

  function say(text, tone) {
    var chip = $("br-status");
    chip.textContent = text;
    chip.setAttribute("data-tone", tone || "");
  }

  function digits(text) {
    return String(text || "").replace(/[٠-٩]/g, function (d) { return "٠١٢٣٤٥٦٧٨٩".indexOf(d); });
  }

  /* ---------- التخطيط: عربي → خطوات ---------- */

  var P = window.CoreBrowserPlan || null;
  function planText(text) { return P ? P.plan(text) : { steps: [], unknown: [String(text || "")] }; }
  function planLabel(step) { return P ? P.label(step) : String(step && step.type || ""); }

  function showPlan() {
    var result = planText($("br-command").value);
    var box = $("br-plan-list");
    box.hidden = false;
    var html = result.steps.map(function (s, i) {
      return '<div class="br-plan__row"><span class="br-plan__n">' + (i + 1) + "</span><span>" + esc(planLabel(s)) + "</span></div>";
    }).join("");
    if (result.unknown.length) {
      html += '<div class="br-plan__row"><span class="br-plan__n">!</span><span>مش فاهم: ' + esc(result.unknown.join(" · ")) + "</span></div>";
    }
    box.innerHTML = html || '<div class="br-plan__row"><span class="br-plan__n">!</span><span>مفيش خطوات — اكتب «افتح …» الأول.</span></div>';
    $("br-count").textContent = result.steps.length ? result.steps.length + " خطوة" : "";
    return result;
  }

  /* ---------- التنفيذ ---------- */

  async function run(steps, opts) {
    opts = opts || {};
    var list = (steps || []).slice(0, MAX_STEPS);
    if (!list.length) return null;

    var command = opts.command || $("br-command").value.slice(0, 500);
    var title = opts.title || "أمر مستر يوسف";

    $("br-run-card").hidden = false;
    $("br-run-title").textContent = title;
    $("br-run-note").textContent = "ببعت الأمر للمنفّذ…";
    $("br-steps").innerHTML = "";
    $("br-final").hidden = true;
    $("br-confirm").hidden = true;
    $("br-stop").hidden = false;
    state.shots = {};
    renderPlanSteps(list);
    say("بيبدأ", "warn");

    var res;
    try {
      res = await api("/browser/run", { method: "POST", body: { steps: list, command: command, title: title, confirm: opts.confirm === true } });
    } catch (error) {
      say("وقف", "bad");
      $("br-run-note").textContent = String(error.message) === "sign_in_required"
        ? "محتاج تسجّل دخولك للمنصة الأول (من صفحة الإعدادات) وبعدها جرّب تاني."
        : String(error.message || error);
      $("br-stop").hidden = true;
      return null;
    }

    if (res.status === 409) {
      say("محتاج تأكيد", "warn");
      $("br-confirm").hidden = false;
      $("br-confirm-why").textContent = (res.data && res.data.message) || "موقع حساس محتاج تأكيدك.";
      $("br-confirm").dataset.steps = JSON.stringify(list);
      $("br-confirm").dataset.command = command;
      $("br-confirm").dataset.title = title;
      $("br-run-note").textContent = "وقفت قبل ما أدخل الموقع ده.";
      $("br-stop").hidden = true;
      return null;
    }

    if (!res.ok || !res.data || !res.data.id) {
      say("وقف", "bad");
      $("br-run-note").textContent = (res.data && (res.data.message || res.data.error)) || "الطلب مرفوض (" + res.status + ")";
      $("br-stop").hidden = true;
      return null;
    }

    state.job = { id: res.data.id, steps: list, command: command, title: title };
    state.out = null;
    state.startedAt = Date.now();
    state.lastCount = -1;
    $("br-run-note").textContent = "شغّال على متصفح حقيقي…";
    say("بيتنفّذ", "warn");
    saveHistory(state.job);
    poll();
    return state.job;
  }

  function renderPlanSteps(list) {
    $("br-steps").innerHTML = list.map(function (s, i) {
      return '<li class="br-step" data-i="' + i + '" data-state="wait">' +
        '<div class="br-step__head"><span class="br-step__i">' + (i + 1) + "</span>" +
        "<span>" + esc(planLabel(s)) + "</span>" +
        '<span class="br-step__state">مستني</span></div></li>';
    }).join("");
  }

  function stepNode(index) {
    return $("br-steps").querySelector('.br-step[data-i="' + index + '"]');
  }

  function ensureNode(row) {
    var node = stepNode(row.i);
    if (node) return node;
    node = document.createElement("li");
    node.className = "br-step";
    node.setAttribute("data-i", row.i);
    node.setAttribute("data-state", "wait");
    node.innerHTML = '<div class="br-step__head"><span class="br-step__i">' + (row.i + 1) +
      "</span><span>" + esc(row.label || row.type) + '</span><span class="br-step__state">—</span></div>';
    $("br-steps").appendChild(node);
    return node;
  }

  async function attachShot(node, runId, index) {
    var key = runId + ":" + index;
    if (state.shots[key]) return;
    state.shots[key] = true;
    try {
      var blob = await apiBlob("/browser/shot?run=" + encodeURIComponent(runId) + "&i=" + index);
      var img = document.createElement("img");
      img.className = "br-step__shot";
      img.alt = "صورة الخطوة " + (index + 1);
      img.src = URL.createObjectURL(blob);
      node.appendChild(img);
    } catch (error) {
      state.shots[key] = false;
    }
  }

  function paint(out) {
    (out.steps || []).forEach(function (row) {
      var node = ensureNode(row);
      var tone = row.blocked ? "blocked" : (row.ok ? "ok" : "bad");
      node.setAttribute("data-state", tone);
      var stateText = row.blocked ? "محتاج تأكيد" : (row.ok ? "تم" : "فشل");
      var head = node.querySelector(".br-step__state");
      if (head) head.textContent = stateText + (row.ms ? " · " + Math.round(row.ms / 1000) + "ث" : "");

      if (row.note && !node.querySelector(".br-step__note")) {
        var note = document.createElement("p");
        note.className = "br-step__note";
        note.textContent = row.note;
        node.appendChild(note);
      }
      if (row.text && !node.querySelector(".br-step__text")) {
        var pre = document.createElement("pre");
        pre.className = "br-step__text";
        pre.textContent = row.text;
        node.appendChild(pre);
      }
      if (row.shot) attachShot(node, out.id, Number(row.shot));
    });
  }

  function poll() {
    if (!state.job) return;
    var job = state.job;
    api("/browser/run?id=" + encodeURIComponent(job.id))
      .then(function (res) {
        if (!res.ok || !res.data || res.data.error) { schedule(); return; }
        var out = res.data;
        state.out = out;
        paint(out);
        if (out.done) return finish(out);
        var count = (out.steps || []).length;
        if (count !== state.lastCount) {
          state.lastCount = count;
          $("br-run-note").textContent = "شغّال… خلص " + count + " خطوة" + (job.steps && job.steps.length ? " من " + job.steps.length : "") + ".";
        }
        schedule();
      })
      .catch(function () { schedule(); });
  }

  function schedule() {
    clearTimeout(state.timer);
    if (Date.now() - state.startedAt > MAX_WAIT_MS) {
      say("اتأخر", "warn");
      $("br-run-note").textContent = "التشغيل خد وقت أطول من المتوقع — جرّب تاني، أو افتح صفحة Actions لو عايز تشوف السبب.";
      $("br-stop").hidden = true;
      return;
    }
    state.timer = setTimeout(poll, POLL_MS);
  }

  function finish(out) {
    clearTimeout(state.timer);
    $("br-stop").hidden = true;
    var blocked = (out.steps || []).filter(function (s) { return s.blocked; })[0];
    if (blocked) {
      say("محتاج تأكيد", "warn");
      $("br-confirm").hidden = false;
      $("br-confirm-why").textContent = blocked.note || blocked.label;
      $("br-confirm").dataset.steps = JSON.stringify(state.job ? state.job.steps : []);
      $("br-confirm").dataset.command = state.job ? state.job.command : "";
      $("br-confirm").dataset.title = state.job ? state.job.title : "";
      $("br-run-note").textContent = "وقفت عند: " + blocked.label;
    } else if (out.ok) {
      say("خلص", "ok");
      $("br-run-note").textContent = "خلص في " + Math.round((out.ms || 0) / 1000) + " ثانية — " + (out.steps || []).length + " خطوة.";
    } else {
      say("وقف", "bad");
      $("br-run-note").textContent = out.note || "التشغيل وقف قبل ما يخلص.";
    }
    if (out.finalText) {
      $("br-final").hidden = false;
      $("br-final-text").textContent = out.finalText.slice(0, 2500);
    }
  }

  function confirmRun() {
    var box = $("br-confirm");
    var steps = [];
    try { steps = JSON.parse(box.dataset.steps || "[]"); } catch (e) { steps = []; }
    box.hidden = true;
    run(steps, { confirm: true, command: box.dataset.command || "", title: (box.dataset.title || "أمر") + " (بالتأكيد)" });
  }

  /* ---------- السجل ---------- */

  function saveHistory(job) {
    try {
      var list = JSON.parse(localStorage.getItem(HIST_KEY) || "[]");
      list.unshift({ id: job.id, command: job.command, at: Date.now() });
      localStorage.setItem(HIST_KEY, JSON.stringify(list.slice(0, 6)));
      renderHistory();
    } catch (e) { /* تجاهل */ }
  }

  function renderHistory() {
    var list = [];
    try { list = JSON.parse(localStorage.getItem(HIST_KEY) || "[]"); } catch (e) { list = []; }
    if (!list.length) { $("br-history-card").hidden = true; return; }
    $("br-history-card").hidden = false;
    $("br-history").innerHTML = list.map(function (row) {
      return '<li class="br-step"><div class="br-step__head"><span class="br-step__i">↺</span>' +
        "<span>" + esc(String(row.command || "").slice(0, 70) || "أمر") + "</span>" +
        '<span class="br-step__state">' + esc(new Date(row.at).toLocaleString("ar-EG", { hour: "2-digit", minute: "2-digit" })) + "</span></div></li>";
    }).join("");
  }

  function watch(id) {
    if (!id) return null;
    state.job = { id: String(id), steps: [], title: "تشغيل " + id, command: "" };
    state.out = null;
    state.startedAt = Date.now();
    state.shots = {};
    $("br-run-card").hidden = false;
    $("br-run-title").textContent = "تشغيل " + id;
    $("br-run-note").textContent = "بقرا حالة التشغيل…";
    $("br-steps").innerHTML = "";
    $("br-final").hidden = true;
    $("br-confirm").hidden = true;
    say("بقرا", "warn");
    poll();
    return state.job.id;
  }

  /* ---------- الأحداث ---------- */

  $("br-run").addEventListener("click", function () {
    var plan = planText($("br-command").value);
    if (!plan.steps.length) {
      say("محتاج أمر", "warn");
      showPlan();
      return;
    }
    run(plan.steps, { command: $("br-command").value });
  });

  $("br-plan").addEventListener("click", showPlan);
  $("br-stop").addEventListener("click", function () {
    clearTimeout(state.timer);
    $("br-stop").hidden = true;
    say("وقفت العرض", "warn");
    $("br-run-note").textContent = "المتابعة اتوقفت. التشغيل بيكمل لوحده، والنتيجة بتتحفظ ساعة وبعدها بتتمسح.";
  });
  $("br-confirm-go").addEventListener("click", confirmRun);

  window.CoreBrowser = {
    plan: planText,
    run: run,
    watch: watch,
    confirm: confirmRun,
    history: renderHistory,
    status: function () { return state.out; }
  };

  if (!sessionToken()) {
    $("br-signin").hidden = false;
  }
  renderHistory();
})();
