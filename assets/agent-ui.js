/* واجهة متابعة كتابة ملفات الإيجنت، من غير تخطيط أو استدعاء للموديل. */
(function (root) {
  "use strict";

  var PH = root.PH = root.PH || {};
  var state = {
    host: null,
    plan: null,
    files: [],
    startedAt: 0,
    finishedAt: 0,
    extraErrors: 0,
    mounted: false
  };
  var styleId = "ph-agent-ui-styles";

  function make(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = String(text);
    return node;
  }

  function addStyles() {
    if (document.getElementById(styleId)) return;
    var style = document.createElement("style");
    style.id = styleId;
    style.textContent = [
      ".ph-agent-ui{--ph-yellow:#f5c842;--ph-yellow-soft:#fff6d8;--ph-ink:#171717;--ph-muted:#6f6a5e;--ph-line:#e9e3d5;--ph-paper:#fffefa;direction:rtl;color:var(--ph-ink);font-family:system-ui,-apple-system,'Segoe UI',Tahoma,sans-serif;background:var(--ph-paper);border:1px solid var(--ph-line);border-radius:20px;padding:22px;max-width:100%;box-sizing:border-box}",
      ".ph-agent-ui *{box-sizing:border-box}",
      ".ph-agent-ui__top{display:flex;align-items:flex-start;justify-content:space-between;gap:18px;margin-bottom:18px}",
      ".ph-agent-ui__eyebrow{margin:0 0 5px;color:var(--ph-muted);font-size:12px;font-weight:700;letter-spacing:.02em}",
      ".ph-agent-ui__title{margin:0;font-size:clamp(20px,3vw,27px);line-height:1.25;font-weight:850;letter-spacing:-.03em}",
      ".ph-agent-ui__counter{display:flex;flex-wrap:wrap;justify-content:flex-start;gap:6px 12px;padding:10px 13px;background:#fff8df;border:1px solid #f0d98b;border-radius:14px;font-size:13px;font-weight:750;white-space:normal}",
      ".ph-agent-ui__counter span:not(:last-child)::after{content:'·';color:#a59c86;margin-inline-start:6px}",
      ".ph-agent-ui__counter .is-running{color:#805a00}.ph-agent-ui__counter .is-done{color:#25653e}.ph-agent-ui__counter .is-error{color:#a52c28}",
      ".ph-agent-ui__actions{display:flex;gap:9px;margin:16px 0 20px}",
      ".ph-agent-ui__button{appearance:none;border:1px solid var(--ph-ink);border-radius:11px;padding:10px 16px;font:inherit;font-size:14px;font-weight:800;cursor:pointer;transition:transform .15s ease,box-shadow .15s ease,background .15s ease}",
      ".ph-agent-ui__button:hover{transform:translateY(-1px);box-shadow:0 5px 14px #17171718}",
      ".ph-agent-ui__button:focus-visible{outline:3px solid #e8b514;outline-offset:2px}",
      ".ph-agent-ui__button--run{background:var(--ph-yellow);color:var(--ink, #1c1c1c);border-color:#d7a900}",
      ".ph-agent-ui__button--edit{background:#fff;color:var(--ink, #1c1c1c)}",
      ".ph-agent-ui__progress{margin:0 0 20px;padding:14px 15px;background:#fff;border:1px solid var(--ph-line);border-radius:15px}",
      ".ph-agent-ui__progress-head{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:10px;font-size:13px;font-weight:750}",
      ".ph-agent-ui__progress-count{color:var(--ph-muted);font-variant-numeric:tabular-nums}",
      ".ph-agent-ui__track{height:9px;background:#eee9df;border-radius:99px;overflow:hidden}",
      ".ph-agent-ui__fill{height:100%;width:0;background:linear-gradient(90deg,#f0b900,#ffd958);border-radius:99px;transition:width .25s ease}",
      ".ph-agent-ui__list{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,310px),1fr));gap:11px}",
      ".ph-agent-ui__card{min-width:0;border:1px solid var(--ph-line);border-radius:15px;padding:14px 15px;background:#fff;box-shadow:0 2px 9px #201a0908}",
      ".ph-agent-ui__card-top{display:flex;align-items:flex-start;justify-content:space-between;gap:12px}",
      ".ph-agent-ui__file{min-width:0;margin:0;color:var(--ink, #1c1c1c);font-size:13px;font-weight:800;line-height:1.5;overflow-wrap:anywhere;direction:ltr;text-align:right}",
      ".ph-agent-ui__purpose{margin:7px 0 0;color:var(--ph-muted);font-size:13px;line-height:1.55}",
      ".ph-agent-ui__status{display:inline-flex;align-items:center;gap:6px;flex:none;border-radius:99px;padding:5px 9px;font-size:11px;font-weight:800;white-space:nowrap}",
      ".ph-agent-ui__status svg{width:14px;height:14px;display:block}",
      ".ph-agent-ui__status--waiting{background:#f1f0ec;color:var(--muted, #5a5850)}.ph-agent-ui__status--running{background:#fff4ce;color:#765400}.ph-agent-ui__status--done{background:#e7f4e9;color:#28623a}.ph-agent-ui__status--error{background:#fce9e7;color:#9e2925}",
      ".ph-agent-ui__card-foot{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-top:12px;padding-top:10px;border-top:1px solid #f1eee7;color:#777164;font-size:12px}",
      ".ph-agent-ui__duration{font-variant-numeric:tabular-nums;font-weight:700}",
      ".ph-agent-ui__error{margin:9px 0 0;padding:8px 10px;border-radius:9px;background:#fff3f2;color:#8e2925;font-size:12px;line-height:1.5;overflow-wrap:anywhere}",
      ".ph-agent-ui__summary{margin-top:18px;padding:16px;background:#171717;color:#fff;border-radius:15px}",
      ".ph-agent-ui__summary[hidden]{display:none}",
      ".ph-agent-ui__summary-title{margin:0 0 12px;font-size:15px;font-weight:850}",
      ".ph-agent-ui__summary-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(125px,1fr));gap:9px}",
      ".ph-agent-ui__summary-cell{padding:10px 12px;border:1px solid #ffffff24;border-radius:11px;background:#ffffff08}",
      ".ph-agent-ui__summary-label{display:block;color:#d2ccbc;font-size:11px;margin-bottom:4px}",
      ".ph-agent-ui__summary-value{font-size:17px;font-weight:850;font-variant-numeric:tabular-nums}",
      ".ph-agent-ui__empty{grid-column:1/-1;padding:18px;border:1px dashed var(--ph-line);border-radius:13px;color:var(--ph-muted);text-align:center;font-size:13px}",
      "@media(max-width:620px){.ph-agent-ui{padding:15px;border-radius:16px}.ph-agent-ui__top{display:block}.ph-agent-ui__counter{margin-top:13px}.ph-agent-ui__actions{display:grid;grid-template-columns:1fr 1fr}.ph-agent-ui__button{padding:10px 8px}.ph-agent-ui__list{grid-template-columns:1fr}}",
      "@media(prefers-reduced-motion:reduce){.ph-agent-ui__button,.ph-agent-ui__fill{transition:none}}"
    ].join("\n");
    document.head.appendChild(style);
  }

  function arabicNumber(value) {
    return String(value).replace(/[0-9]/g, function (digit) { return "٠١٢٣٤٥٦٧٨٩"[Number(digit)]; });
  }

  function formatDuration(ms) {
    var n = Number(ms);
    if (!isFinite(n) || n < 0) return "لم يبدأ";
    if (n < 1000) return Math.round(n) + " مللي ثانية";
    return (n / 1000).toFixed(1) + " ثانية";
  }

  function elapsedFor(file) {
    if (file.duration != null) return file.duration;
    if (file.startedAt) return Math.max(0, (state.finishedAt || Date.now()) - file.startedAt);
    return null;
  }

  function icon(kind) {
    var common = 'viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';
    if (kind === "running") return '<svg ' + common + '><path d="M10 3v3M10 14v3M3 10h3m8 0h3M5.1 5.1l2.1 2.1m5.6 5.6 2.1 2.1m0-9.8-2.1 2.1m-5.6 5.6-2.1 2.1"/></svg>';
    if (kind === "done") return '<svg ' + common + '><path d="m4 10 4 4 8-8"/></svg>';
    if (kind === "error") return '<svg ' + common + '><path d="M10 6v5m0 3h.01M3.4 16.2 9 4.1a1.1 1.1 0 0 1 2 0l5.6 12.1a1.1 1.1 0 0 1-1 1.6H4.4a1.1 1.1 0 0 1-1-1.6Z"/></svg>';
    return '<svg ' + common + '><circle cx="10" cy="10" r="6.5"/><path d="M10 6.5v3.8l2.4 1.4"/></svg>';
  }

  function statusText(status) {
    if (status === "running") return "بيكتب";
    if (status === "done") return "خلص";
    if (status === "error") return "فشل";
    return "مستني";
  }

  function ensureFile(path) {
    var key = String(path == null ? "" : path);
    for (var i = 0; i < state.files.length; i += 1) {
      if (state.files[i].path === key) return state.files[i];
    }
    var created = { path: key || "مسار غير محدد", purpose: "غير محدد في الخطة", status: "waiting", startedAt: 0, duration: null, error: "" };
    state.files.push(created);
    return created;
  }

  function dispatch(name) {
    var detail = { plan: state.plan };
    var event;
    try {
      event = new CustomEvent(name, { bubbles: true, cancelable: true, detail: detail });
    } catch (e) {
      event = document.createEvent("CustomEvent");
      event.initCustomEvent(name, true, true, detail);
    }
    state.host.dispatchEvent(event);
  }

  function getErrorsCount(errors) {
    if (Array.isArray(errors)) return errors.length;
    if (typeof errors === "number" && isFinite(errors)) return Math.max(0, Math.floor(errors));
    if (typeof errors === "string" && errors.trim()) return 1;
    if (errors && typeof errors === "object") return Object.keys(errors).length;
    return 0;
  }

  function acceptErrors(errors) {
    if (!Array.isArray(errors)) return;
    errors.forEach(function (item) {
      if (item && typeof item === "object" && item.path) {
        var file = ensureFile(item.path);
        file.status = "error";
        file.error = String(item.message || item.error || "تعذر كتابة الملف");
        if (file.startedAt && file.duration == null) file.duration = Math.max(0, Date.now() - file.startedAt);
      } else if (typeof item === "string" && item.trim()) {
        state.extraErrors += 1;
      }
    });
  }

  function renderSummary() {
    var summary = state.host.querySelector(".ph-agent-ui__summary");
    if (!state.finishedAt) {
      summary.hidden = true;
      return;
    }
    summary.hidden = false;
    var written = state.files.filter(function (file) { return file.status === "done"; }).length;
    var failed = state.files.filter(function (file) { return file.status === "error"; }).length + state.extraErrors;
    var total = state.startedAt ? Math.max(0, state.finishedAt - state.startedAt) : 0;
    var values = summary.querySelectorAll(".ph-agent-ui__summary-value");
    values[0].textContent = String(written);
    values[1].textContent = String(failed);
    values[2].textContent = formatDuration(total);
  }

  function render() {
    if (!state.host) return;
    var list = state.host.querySelector(".ph-agent-ui__list");
    var running = state.files.filter(function (file) { return file.status === "running"; }).length;
    var done = state.files.filter(function (file) { return file.status === "done"; }).length;
    var failed = state.files.filter(function (file) { return file.status === "error"; }).length + state.extraErrors;
    var counter = state.host.querySelector(".ph-agent-ui__counter");
    counter.querySelector(".is-running").textContent = arabicNumber(running) + " وكلاء شغالين";
    counter.querySelector(".is-done").textContent = arabicNumber(done) + " خلصوا";
    counter.querySelector(".is-error").textContent = arabicNumber(failed) + " فشل";

    list.textContent = "";
    if (!state.files.length) {
      list.appendChild(make("div", "ph-agent-ui__empty", "الخطة لسه مفيهاش ملفات."));
    }
    state.files.forEach(function (file) {
      var card = make("article", "ph-agent-ui__card ph-agent-ui__card--" + file.status);
      var top = make("div", "ph-agent-ui__card-top");
      var name = make("h3", "ph-agent-ui__file", file.path);
      var badge = make("span", "ph-agent-ui__status ph-agent-ui__status--" + file.status);
      badge.innerHTML = icon(file.status) + "<span>" + statusText(file.status) + "</span>";
      top.appendChild(name);
      top.appendChild(badge);
      card.appendChild(top);
      card.appendChild(make("p", "ph-agent-ui__purpose", file.purpose || "الغرض غير محدد"));
      var foot = make("div", "ph-agent-ui__card-foot");
      foot.appendChild(make("span", "", file.status === "running" ? "وقت جاري" : "وقت التنفيذ"));
      var duration = elapsedFor(file);
      foot.appendChild(make("span", "ph-agent-ui__duration", duration == null ? "لم يبدأ" : formatDuration(duration)));
      card.appendChild(foot);
      if (file.error) card.appendChild(make("p", "ph-agent-ui__error", file.error));
      list.appendChild(card);
    });

    var total = state.files.length;
    var processed = done + failed;
    var percent = total ? Math.min(100, Math.round(processed * 100 / total)) : 0;
    var track = state.host.querySelector(".ph-agent-ui__track");
    track.setAttribute("aria-valuenow", String(percent));
    state.host.querySelector(".ph-agent-ui__fill").style.width = percent + "%";
    state.host.querySelector(".ph-agent-ui__progress-count").textContent = processed + " من " + total + " ملف";
    renderSummary();
  }

  function mount(target) {
    var host = typeof target === "string" ? document.querySelector(target) : target;
    if (!host || !host.appendChild) throw new Error("لازم تحدد عنصرًا لعرض لوحة الوكلاء.");
    addStyles();
    state.host = host;
    state.mounted = true;
    host.classList.add("ph-agent-ui");
    host.setAttribute("dir", "rtl");
    host.setAttribute("aria-label", "متابعة تنفيذ ملفات المشروع");
    host.innerHTML = [
      '<header class="ph-agent-ui__top">',
      '  <div><p class="ph-agent-ui__eyebrow">متابعة التنفيذ</p><h2 class="ph-agent-ui__title">ملفات المشروع</h2></div>',
      '  <div class="ph-agent-ui__counter" aria-live="polite"><span class="is-running">0 وكلاء شغالين</span><span class="is-done">0 خلصوا</span><span class="is-error">0 فشل</span></div>',
      '</header>',
      '<div class="ph-agent-ui__actions">',
      '  <button class="ph-agent-ui__button ph-agent-ui__button--run" type="button" data-action="execute">نفّذ</button>',
      '  <button class="ph-agent-ui__button ph-agent-ui__button--edit" type="button" data-action="edit">عدّل</button>',
      '</div>',
      '<section class="ph-agent-ui__progress" aria-label="التقدم الكلي">',
      '  <div class="ph-agent-ui__progress-head"><span>التقدم الكلي</span><span class="ph-agent-ui__progress-count">0 من 0 ملف</span></div>',
      '  <div class="ph-agent-ui__track" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><div class="ph-agent-ui__fill"></div></div>',
      '</section>',
      '<section class="ph-agent-ui__list" aria-label="ملفات الخطة"></section>',
      '<section class="ph-agent-ui__summary" hidden aria-live="polite"><h3 class="ph-agent-ui__summary-title">ملخص التنفيذ</h3><div class="ph-agent-ui__summary-grid">',
      '  <div class="ph-agent-ui__summary-cell"><span class="ph-agent-ui__summary-label">ملفات اتكتبت</span><span class="ph-agent-ui__summary-value">0</span></div>',
      '  <div class="ph-agent-ui__summary-cell"><span class="ph-agent-ui__summary-label">ملفات فشلت</span><span class="ph-agent-ui__summary-value">0</span></div>',
      '  <div class="ph-agent-ui__summary-cell"><span class="ph-agent-ui__summary-label">الوقت الكلي</span><span class="ph-agent-ui__summary-value">0 مللي ثانية</span></div>',
      '</div></section>'
    ].join("");
    if (state.listenerHost !== host) {
      host.addEventListener("click", function (event) {
        var button = event.target;
        while (button && button !== host && !(button.getAttribute && button.getAttribute("data-action"))) button = button.parentNode;
        if (!button || button === host || !host.contains(button)) return;
        if (button.getAttribute("data-action") === "execute") dispatch("ph:agent-ui:execute");
        if (button.getAttribute("data-action") === "edit") dispatch("ph:agent-ui:edit");
      });
      state.listenerHost = host;
    }
    render();
    return PH.agentUI;
  }

  function showPlan(plan) {
    state.plan = plan || { files: [] };
    var entries = Array.isArray(state.plan) ? state.plan : (Array.isArray(state.plan.files) ? state.plan.files : []);
    state.files = entries.map(function (entry) {
      entry = entry || {};
      return {
        path: String(entry.path || "مسار غير محدد"),
        purpose: String(entry.purpose || entry.description || "الغرض غير محدد"),
        status: "waiting",
        startedAt: 0,
        duration: null,
        error: ""
      };
    });
    state.startedAt = 0;
    state.finishedAt = 0;
    state.extraErrors = 0;
    render();
  }

  function fileStart(path) {
    var file = ensureFile(path);
    if (!state.startedAt) state.startedAt = Date.now();
    file.status = "running";
    file.startedAt = Date.now();
    file.duration = null;
    file.error = "";
    state.finishedAt = 0;
    render();
  }

  function fileDone(path, ms) {
    var file = ensureFile(path);
    file.status = "done";
    file.duration = Number(ms);
    if (!isFinite(file.duration) || file.duration < 0) file.duration = file.startedAt ? Date.now() - file.startedAt : 0;
    file.error = "";
    render();
  }

  function fileError(path, msg) {
    var file = ensureFile(path);
    file.status = "error";
    file.duration = file.startedAt ? Math.max(0, Date.now() - file.startedAt) : 0;
    file.error = String(msg || "تعذر كتابة الملف");
    render();
  }

  function finish(result) {
    result = result || {};
    acceptErrors(result.errors);
    var declaredErrors = getErrorsCount(result.errors);
    var visibleErrors = state.files.filter(function (file) { return file.status === "error"; }).length + state.extraErrors;
    state.extraErrors = Math.max(state.extraErrors, declaredErrors - visibleErrors, 0);
    if (result.ok === false && !visibleErrors && !state.extraErrors) state.extraErrors = 1;
    state.finishedAt = Date.now();
    render();
  }

  PH.agentUI = {
    mount: mount,
    showPlan: showPlan,
    fileStart: fileStart,
    fileDone: fileDone,
    fileError: fileError,
    finish: finish
  };
})(window);
