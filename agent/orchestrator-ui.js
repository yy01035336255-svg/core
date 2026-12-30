/* ============================================================
   شاشة الأوركستراتور — الواجهة بس
   ------------------------------------------------------------
   بتحقن تاب «🧠 الأوركستراتور» في شاشة الإيجنت، وشاشة كاملة فيها:
   الأمر، الخطة، مهام كل وكيل وحالته، مراجعة كل مهمة، التسليم النهائي.
   كل المنطق في orchestrator.js — الملف ده عرض فقط.
   ============================================================ */
(function (root) {
  "use strict";

  var doc = root.document;
  if (!doc) return;
  var O = null;
  var lastRendered = "";

  var LABELS = {
    idle: "جاهز",
    planning: "بيفكر ويطلّع خطة",
    running: "الوكلاء شغالين",
    delivering: "بيراجع ويجمّع التسليم",
    done: "خلص",
    partial: "خلص جزئيًا",
    stopped: "متوقف",
    error: "خطأ",
    pending: "منتظر",
    warned: "تسلّم بتحذير",
    reviewing: "بيراجع",
    retrying: "بيعيد المحاولة",
    replacing: "وكيل بديل",
    failed: "فشل"
  };
  function label(key) { return LABELS[key] || key || ""; }

  function esc(v) {
    return String(v == null ? "" : v)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  /* المهمة لو رجّعت JSON خام، بنعرض الناتج المقروء بدل الأكواد */
  function prettyOut(value) {
    var text = String(value == null ? "" : value).trim();
    if (!text) return "";
    if (text.indexOf("```") !== -1 || text.charAt(0) === "{") {
      var raw = text.replace(/```(?:json)?/gi, "```");
      var fence = raw.indexOf("```");
      if (fence !== -1) {
        var end = raw.indexOf("```", fence + 3);
        if (end !== -1) raw = raw.slice(fence + 3, end);
      }
      var start = raw.indexOf("{");
      var stop = raw.lastIndexOf("}");
      if (start !== -1 && stop > start) {
        var slice = raw.slice(start, stop + 1);
        var obj = null;
        try { obj = JSON.parse(slice); } catch (e) { obj = null; }
        if (obj && typeof obj === "object") {
          var out = obj.output || obj.text || obj.message || obj.result;
          if (typeof out === "string" && out.trim()) return prettyOut(out);
          if (obj.action === "tool") return "أداة: " + String(obj.tool || "") + " — " + String(obj.arg || "");
        }
        /* JSON فيه سطور حقيقية جوه النص = مش صالح للتحليل، بنستخرج الناتج بالregex */
        var m = slice.match(/"output"\s*:\s*"([\s\S]*)"\s*\}\s*$/);
        if (m) {
          var plain = m[1].replace(/\\n/g, "\n").replace(/\\"/g, '"').replace(/\\\\/g, "\\");
          if (plain.trim()) return plain.trim();
        }
      }
    }
    return text;
  }

  var CSS = [
    ".ag-orch{display:none}",
    ".ag-wrap.ag-v-orch .ag-orch{display:block}",
    ".ag-wrap.ag-v-orch{grid-template-columns:1fr}",
    ".ag-wrap.ag-v-orch .ag-chat,.ag-wrap.ag-v-orch .ag-side{display:none!important}",
    ".orch-body{padding:12px;display:grid;gap:10px}",
    ".orch-box{background:var(--my-bg,#f7f7f5);border:1px solid var(--my-line,#e2e6e3);border-radius:12px;padding:10px}",
    ".orch-status{display:flex;flex-wrap:wrap;gap:8px;align-items:center;font-size:.8rem}",
    ".orch-dot{width:9px;height:9px;border-radius:50%;background:var(--my-muted,#6b7772);display:inline-block}",
    ".orch-dot--run{background:#1f7a3d;animation:orchp 1.1s infinite}",
    "@keyframes orchp{0%,100%{opacity:1}50%{opacity:.25}}",
    ".orch-tasks{list-style:none;margin:0;padding:0;display:grid;gap:8px}",
    ".orch-task{border:1px solid var(--my-line,#e2e6e3);border-radius:10px;padding:9px 10px;background:var(--my-surface,#fff);font-size:.85rem}",
    ".orch-task__top{display:flex;justify-content:space-between;gap:8px;align-items:baseline}",
    ".orch-task__title{font-weight:800}",
    ".orch-task__state{font-size:.72rem;font-weight:800;color:var(--my-muted,#6b7772);white-space:nowrap}",
    ".orch-task__meta{font-size:.72rem;color:var(--my-muted,#6b7772);margin-top:3px}",
    ".orch-task__out{margin-top:6px;font-size:.8rem;line-height:1.65;white-space:pre-wrap;word-break:break-word}",
    ".orch-task--done{border-color:color-mix(in srgb,var(--my-ok,#1f7a3d) 45%,transparent)}",
    ".orch-task--done .orch-task__state{color:var(--my-ok,#1f7a3d)}",
    ".orch-task--failed{border-color:color-mix(in srgb,var(--my-danger,#b3261e) 55%,transparent)}",
    ".orch-task--warned{border-color:color-mix(in srgb,var(--my-danger,#b3261e) 40%,transparent)}",
    ".orch-task--warned .orch-task__state{color:var(--my-danger,#b3261e)}",
    ".orch-warn{border-color:color-mix(in srgb,var(--my-danger,#b3261e) 55%,transparent)}",
    ".orch-warn__title{font-weight:800;color:var(--my-danger,#b3261e);font-size:.82rem}",
    ".orch-task--failed .orch-task__state{color:var(--my-danger,#b3261e)}",
    ".orch-task--running,.orch-task--reviewing{border-color:color-mix(in srgb,var(--my-accent,#111) 55%,transparent)}",
    ".orch-issues{margin:6px 0 0;padding-inline-start:16px;font-size:.76rem;color:var(--my-danger,#b3261e)}",
    ".orch-final{white-space:pre-wrap;line-height:1.8;font-size:.9rem}",
    ".orch-row{display:flex;gap:8px;flex-wrap:wrap}",
    ".orch-ta{width:100%;min-height:74px;font:inherit;color:inherit;background:var(--my-surface,#fff);border:1px solid var(--my-line,#e2e6e3);border-radius:10px;padding:10px;resize:vertical}",
    ".orch-log{font-size:.72rem;color:var(--my-muted,#6b7772);white-space:pre-wrap;max-height:130px;overflow:auto}",
    ".orch-empty{font-size:.85rem;color:var(--my-muted,#6b7772)}"
  ].join("\n");

  function renderDyn(state) {
    var plan = state && state.plan;
    var tasks = (plan && plan.tasks) || [];
    var parts = [];

    if (state && state.command) {
      parts.push('<div class="orch-box"><div class="orch-status">' +
        '<span class="orch-dot' + (/planning|running|delivering/.test(state.status) ? " orch-dot--run" : "") + '"></span>' +
        '<b>' + esc(label(state.status)) + '</b>' +
        '<span class="ag-chip">نداءات: ' + esc(state.calls || 0) + '</span>' +
        '<span class="ag-chip">مهام: ' + esc(tasks.filter(function (t) { return t.status === "done"; }).length) + "/" + esc(tasks.length) + '</span>' +
        (plan && plan.source === "fallback" ? '<span class="ag-chip">خطة احتياطية</span>' : '') +
        '</div>' +
        '<div class="orch-task__meta" style="margin-top:6px">الأمر: ' + esc(state.command) + '</div>' +
        (plan ? '<div class="orch-task__meta">الهدف: ' + esc(plan.goal || "") + '</div>' : '') +
        '</div>');
    }

    if (tasks.length) {
      parts.push('<div class="orch-box"><div class="ag-label">الخطة والوكلاء</div><ul class="orch-tasks">');
      tasks.forEach(function (task, index) {
        var cls = "orch-task" + (task.status ? " orch-task--" + task.status : "");
        var review = task.review || null;
        var out = prettyOut(task.output);
        parts.push('<li class="' + cls + '">' +
          '<div class="orch-task__top"><span class="orch-task__title">' + esc((index + 1) + ". " + task.title) + '</span>' +
          '<span class="orch-task__state">' + esc(label(task.status || "pending")) + '</span></div>' +
          '<div class="orch-task__meta">' +
          (task.needs && task.needs.length ? "بيعتمد على: " + esc(task.needs.join(", ")) + " · " : "") +
          esc(task.agent || "وكيل ١") +
          (task.attempts ? " · محاولات: " + esc(task.attempts) : "") +
          (review && review.score != null ? " · تقييم المراجعة: " + esc(review.score) : "") +
          (review && review.source === "unverified" ? " · مراجعة غير مؤكدة" : "") +
          (review && review.warned ? " · بدون درجة (تحذير مصادر)" : "") +
          '</div>' +
          ((review && review.issues && review.issues.length) ? '<ul class="orch-issues">' + review.issues.map(function (i) { return "<li>" + esc(i) + "</li>"; }).join("") + '</ul>' : '') +
          (out ? '<div class="orch-task__out">' + esc(out.length > 900 ? out.slice(0, 900) + "\n…" : out) + '</div>' : '') +
          ((task.files && task.files.length) ? '<div class="orch-task__meta">ملفات: ' + esc(task.files.map(function (f) { return f.path; }).join(", ")) + '</div>' : '') +
          (task.link ? '<div class="orch-task__meta">لينك: <a href="' + esc(task.link) + '" target="_blank" rel="noopener">افتح المعاينة ↗</a></div>' : '') +
          '</li>');
      });
      parts.push('</ul></div>');
    } else if (state && state.command && state.status === "planning") {
      parts.push('<div class="orch-box orch-empty">بيفكر… بيطلّع الخطة دلوقتي.</div>');
    }

    if (state && state.unverified && state.unverified.length) {
      parts.push('<div class="orch-box orch-warn"><div class="orch-warn__title">أرقام مش موثقة — مش هتتحسب</div>' +
        '<ul class="orch-issues">' + state.unverified.map(function (n) { return "<li>" + esc(n) + "</li>"; }).join("") + '</ul></div>');
    }

    if (state && state.final) {
      parts.push('<div class="orch-box"><div class="ag-label">التسليم' + (state.finalSource === "rules" ? " (تجميع محلي)" : "") + (state.finalWarned ? " — بتحذير" : "") + '</div>' +
        '<div class="orch-final" id="orch-final">' + esc(state.final) + '</div>' +
        '<div class="orch-row" style="margin-top:8px">' +
        '<button class="ag-btn ag-btn--secondary ag-btn--sm" type="button" id="orch-copy">انسخ التسليم</button>' +
        '<button class="ag-btn ag-btn--ghost ag-btn--sm" type="button" id="orch-dl">نزّله ملف</button>' +
        '</div></div>');
    }

    if (state && state.error) parts.push('<div class="orch-box orch-task--failed"><b>خطأ:</b> ' + esc(state.error) + '</div>');

    var log = ((state && state.log) || []).slice(-8).reverse().map(function (row) { return "• " + row.text; }).join("\n");
    if (log) parts.push('<details class="orch-box"><summary class="ag-label" style="margin:0">سجل التشغيل</summary><div class="orch-log">' + esc(log) + '</div></details>');

    if (!parts.length) {
      parts.push('<div class="orch-box orch-empty">لسه مفيش تشغيل. اكتب الأمر فوق ودوس «شغّل» — وهو يطلّع الخطة، يوزّعها على وكلاء، ويراجع وراهم قبل ما يسلّمك.</div>');
    }
    return parts.join("");
  }

  function render() {
    var host = doc.getElementById("orch-dyn");
    if (!host || !O) return;
    var state = O.state();
    var next = renderDyn(state);
    if (next === lastRendered) return;
    lastRendered = next;
    host.innerHTML = next;
    var chip = doc.getElementById("orch-stat");
    if (chip && state) chip.textContent = label(state.status);
  }

  function view(name) {
    var wrap = doc.querySelector(".ag-wrap");
    if (!wrap) return;
    ["chat", "plan", "models"].forEach(function (v) { wrap.classList.remove("ag-v-" + v); });
    wrap.classList.add("ag-v-" + name);
    var nav = doc.getElementById("ag-nav");
    if (nav) {
      [].forEach.call(nav.querySelectorAll("[data-ag-view]"), function (b) {
        b.classList.toggle("ag-nav--on", b.getAttribute("data-ag-view") === name);
      });
    }
    var back = doc.getElementById("ag-nav-back");
    if (back) back.hidden = name === "chat";
    try { if (root.CoreTenant) root.CoreTenant.set("agent.view", name); } catch (e) { /* ignore */ }
  }

  function runFromBox() {
    var box = doc.getElementById("orch-cmd");
    var text = box ? String(box.value || "").trim() : "";
    if (!text) { if (box) box.focus(); return; }
    if (O.state() && /planning|running|delivering/.test(O.state().status)) return;
    view("orch");
    O.run(text).then(function () { render(); }).catch(function () { render(); });
    setTimeout(render, 120);
  }

  function mount() {
    if (doc.getElementById("orch-panel")) return true;
    O = root.Orchestrator;
    if (!O) return false;

    var style = doc.createElement("style");
    style.id = "orch-css";
    style.textContent = CSS;
    doc.head.appendChild(style);

    var nav = doc.getElementById("ag-nav");
    if (nav && !nav.querySelector('[data-ag-view="orch"]')) {
      var btn = doc.createElement("button");
      btn.type = "button";
      btn.setAttribute("data-ag-view", "orch");
      btn.textContent = "🧠 الأوركستراتور";
      var anchor = nav.querySelector("a");
      nav.insertBefore(btn, anchor || null);
      btn.addEventListener("click", function () { view("orch"); render(); });
    }

    var wrap = doc.querySelector(".ag-wrap");
    if (!wrap) return false;

    var section = doc.createElement("section");
    section.className = "ag-card ag-orch";
    section.id = "orch-panel";
    section.innerHTML = '<div class="ag-card__head"><h2 class="ag-card__title">عقل الأوركستراتور</h2>' +
      '<span class="ag-chip" id="orch-stat">جاهز</span></div>' +
      '<div class="orch-body">' +
      '<label class="ag-label" for="orch-cmd">اكتب الأمر بالعربي — يفهم، يخطّط، يقسّم على وكلاء، يراجع، وبعدين يسلّم</label>' +
      '<textarea class="orch-ta" id="orch-cmd" placeholder="مثال: عايز برنامج مخزن فيه أصناف وأسعار وطباعة فاتورة، وتحليل للمخزون الناقص، وخطة تسويقه"></textarea>' +
      '<div class="orch-row">' +
      '<button class="ag-btn ag-btn--primary" type="button" id="orch-run">شغّل</button>' +
      '<button class="ag-btn ag-btn--ghost" type="button" id="orch-stop">وقّف</button>' +
      '<button class="ag-btn ag-btn--ghost" type="button" id="orch-new">جديد</button>' +
      '</div>' +
      '<p class="ag-hint" style="padding:0">كل مهمة بيشيلها وكيل لوحده، والأوركستراتور بيراجع ناتجها بنفسه قبل أي تسليم. لو وكيل وقع بيعيده، ولو فشل بيجيب وكيل غيره.</p>' +
      '</div>' +
      '<div id="orch-dyn"></div>';
    wrap.appendChild(section);

    section.addEventListener("click", function (event) {
      var target = event.target;
      if (!target) return;
      if (target.id === "orch-run") { runFromBox(); return; }
      if (target.id === "orch-stop") { O.cancel(); render(); return; }
      if (target.id === "orch-new") {
        var box = doc.getElementById("orch-cmd");
        if (box) box.value = "";
        O.reset();
        lastRendered = "";
        render();
        return;
      }
      if (target.id === "orch-copy") {
        var text = (O.state() || {}).final || "";
        try {
          if (root.navigator && root.navigator.clipboard) root.navigator.clipboard.writeText(text);
          target.textContent = "اتنسخ ✓";
        } catch (e) { target.textContent = "مقدرتش أنسخ"; }
        return;
      }
      if (target.id === "orch-dl") {
        var body = (O.state() || {}).final || "";
        var blob = new root.Blob([body], { type: "text/plain;charset=utf-8" });
        var url = root.URL.createObjectURL(blob);
        var a = doc.createElement("a");
        a.href = url; a.download = "تسليم-الأوركستراتور.txt";
        doc.body.appendChild(a); a.click(); a.remove();
        setTimeout(function () { root.URL.revokeObjectURL(url); }, 3000);
      }
    });

    doc.addEventListener("keydown", function (event) {
      if (!event) return;
      var box = doc.getElementById("orch-cmd");
      if (!box || doc.activeElement !== box) return;
      if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) { event.preventDefault(); runFromBox(); }
    });

    O.onChange = render;
    O.on(render);
    render();
    return true;
  }

  root.OrchestratorUI = { mount: mount, render: render, view: view };

  function boot() {
    if (mount()) return;
    var tries = 0;
    var timer = setInterval(function () {
      tries += 1;
      if (mount() || tries > 40) clearInterval(timer);
    }, 250);
  }

  if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", boot);
  else boot();
})(typeof window !== "undefined" ? window : globalThis);
