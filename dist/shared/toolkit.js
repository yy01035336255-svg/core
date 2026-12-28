/* ============================================================
   عدّة الأدوات — CoreToolkit
   ------------------------------------------------------------
   قواعد ثابتة في كل موقع:
   • كل قسم شاشته لوحده وزرار رجوع — مفيش صفحة طويلة.
   • كل أداة ليها ٤ أزرار: تشغيل · إيقاف · حذف · نسخ.
   • كل أداة مكتوب جنبها الليميت المجاني اليومي.
   • كل أداة ليها «اربط بالأتمتة» → بتتسجل في مهام الأتمتة.
   ============================================================ */
(function (root) {
  "use strict";

  function allowed(action) {
    try {
      if (!root.CoreTenant || typeof root.CoreTenant.can !== "function") return true;
      return root.CoreTenant.can(action);
    } catch (e) { return true; }
  }

  function tenantGet(name, fallback) {
    try {
      if (root.CoreTenant) { var v = root.CoreTenant.get(name, null); return v == null ? fallback : v; }
      return fallback;
    } catch (e) { return fallback; }
  }
  function tenantSet(name, value) {
    try { if (root.CoreTenant) root.CoreTenant.set(name, value); } catch (e) {}
  }
  function today() {
    var d = new Date();
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }
  function esc(v) {
    return String(v == null ? "" : v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }
  function ar(n) { return (Number(n) || 0).toLocaleString("ar-EG-u-nu-latn", { maximumFractionDigits: 0 }); }

  /* ---------- حالة الأدوات: تشغيل/إيقاف/نسخ/حذف ---------- */
  function stateKey(site) { return "tools." + site + ".state"; }
  function stateOf(site) {
    var st = tenantGet(stateKey(site), { off: [], custom: [] });
    if (!st.off) st.off = [];
    if (!st.custom) st.custom = [];
    if (!st.hidden) st.hidden = [];
    return st;
  }
  function saveState(site, st) { tenantSet(stateKey(site), st); }

  function isOff(site, id) { return stateOf(site).off.indexOf(id) >= 0; }
  function toggle(site, id) {
    var st = stateOf(site);
    var at = st.off.indexOf(id);
    if (at >= 0) st.off.splice(at, 1); else st.off.push(id);
    saveState(site, st);
    return at < 0;
  }
  function removeTool(site, id) {
    var st = stateOf(site);
    st.custom = (st.custom || []).filter(function (t) { return t.id !== id; });
    st.off = st.off.filter(function (x) { return x !== id; });
    if (st.hidden.indexOf(id) < 0) st.hidden.push(id);
    saveState(site, st);
  }
  function restoreTools(site) {
    var st = stateOf(site);
    st.hidden = [];
    saveState(site, st);
    return true;
  }
  function addCustom(site, tool) {
    var st = stateOf(site);
    st.custom = st.custom || [];
    st.custom.push(tool);
    saveState(site, st);
  }
  function allTools(site, builtin) {
    var st = stateOf(site);
    var custom = (st.custom || []).filter(function (t) { return builtin.every(function (b) { return b.id !== t.id; }); })
      .map(function (t) {
        if (!t.copyOf) return t;
        var src = builtin.filter(function (b) { return b.id === t.copyOf; })[0];
        if (!src) return null;
        return {
          id: t.id, name: t.name || (src.name + " (نسخة)"), icon: src.icon, desc: src.desc,
          limit: src.limit, daily: src.daily, fields: src.fields, run: src.run, html: src.html, wire: src.wire
        };
      }).filter(Boolean);
    return builtin.concat(custom).filter(function (t) { return st.hidden.indexOf(t.id) < 0; });
  }

  /* ---------- عدّاد الاستخدام اليومي ---------- */
  function usageKey(site) { return "tools." + site + ".usage"; }
  function usage(site, id) {
    var all = tenantGet(usageKey(site), {});
    var row = all[id] || {};
    return row.date === today() ? (row.count || 0) : 0;
  }
  function bump(site, id) {
    var all = tenantGet(usageKey(site), {});
    var row = all[id] || {};
    var count = row.date === today() ? (row.count || 0) : 0;
    all[id] = { date: today(), count: count + 1 };
    tenantSet(usageKey(site), all);
    return all[id].count;
  }

  /* ---------- الربط بالأتمتة ---------- */
  function linkAutomation(toolName, every) {
    var list = tenantGet("auto.repeat", []);
    var exists = list.some(function (r) { return r.title === toolName; });
    if (exists) return false;
    list.push({ title: toolName, every: every || "كل يوم", due: today(), lastDone: "" });
    tenantSet("auto.repeat", list);
    var log = tenantGet("auto.log", []);
    log.unshift({ at: new Date().toISOString(), title: "ربط أداة بالأتمتة", detail: toolName });
    tenantSet("auto.log", log.slice(0, 100));
    return true;
  }

  /* ---------- رسم الشاشات ---------- */
  var CSS = ".tk-wrap{max-width:960px;margin:0 auto;padding:12px}\n.tk-head{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin:6px 0 10px}\n.tk-head h1{margin:0;font-size:1.02rem;font-weight:800}\n.tk-chip{font-size:.72rem;font-weight:800;border-radius:999px;padding:3px 9px;background:color-mix(in srgb,var(--my-accent) 12%,transparent);color:var(--my-accent)}\n.tk-hint{font-size:.78rem;color:var(--my-muted);margin:0 0 12px;line-height:1.8}\n.tk-hint--bad{color:var(--my-danger);font-weight:700}\n.tk-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px}\n@media(max-width:620px){.tk-grid{grid-template-columns:1fr}}\n.tk-card{background:var(--my-surface);border:1px solid var(--my-line);border-radius:14px;box-shadow:var(--my-shadow);padding:12px}\n.tk-card--off{opacity:.6}\n.tk-card--wide{max-width:640px;margin:0 auto}\n.tk-card__top{display:flex;align-items:center;gap:9px;margin-bottom:6px}\n.tk-ico{width:34px;height:34px;border-radius:10px;background:color-mix(in srgb,var(--my-accent) 12%,transparent);display:grid;place-items:center;font-size:1rem;flex:0 0 auto}\n.tk-card__names{min-width:0;flex:1}\n.tk-card__names b{display:block;font-size:.9rem;font-weight:800}\n.tk-card__names span{display:block;font-size:.72rem;color:var(--my-muted)}\n.tk-badge{font-size:.66rem;font-weight:800;border-radius:999px;padding:2px 7px;background:color-mix(in srgb,var(--my-accent) 12%,transparent);color:var(--my-accent)}\n.tk-badge--off{background:color-mix(in srgb,var(--my-danger) 14%,transparent);color:var(--my-danger)}\n.tk-card__desc{margin:0 0 10px;font-size:.8rem;color:var(--my-muted);line-height:1.7}\n.tk-actions{display:flex;gap:6px;flex-wrap:wrap;margin-top:10px}\n.tk-btn{font:inherit;font-size:.8rem;font-weight:800;border:1px solid transparent;border-radius:9px;padding:7px 12px;cursor:pointer;background:var(--my-accent);color:#fff}\n.tk-btn--g{background:transparent;color:var(--my-accent);border-color:var(--my-line)}\n.tk-btn--danger{background:transparent;color:var(--my-danger);border-color:var(--my-line)}\n.tk-btn--sm{padding:5px 10px;font-size:.75rem}\n.tk-form{display:grid;gap:8px;margin-bottom:10px}\n.tk-label{display:grid;gap:5px;font-size:.8rem;font-weight:700}\n.tk-input{font:inherit;font-weight:400;color:inherit;background:var(--my-bg);border:1px solid var(--my-line);border-radius:9px;padding:9px 11px;width:100%;box-sizing:border-box}\n.tk-area{min-height:90px;resize:vertical;line-height:1.8}\n.tk-out{white-space:pre-wrap;font-size:.88rem;line-height:1.95;background:var(--my-bg);border:1px solid var(--my-line);border-radius:10px;padding:12px;max-height:320px;overflow:auto;margin-top:10px}\n.tk-body{margin-bottom:4px}";

  function injectStyle() {
    if (document.getElementById("tk-style")) return;
    var st = document.createElement("style");
    st.id = "tk-style";
    st.textContent = CSS;
    document.head.appendChild(st);
  }

  function mountPage(opts) {
    injectStyle();
    var site = opts.site;
    var builtin = opts.tools || [];
    var rootEl = document.getElementById(opts.mountId || "tk-root");
    var current = { tool: null };

    /* الدور ممكن يوصل من السيرفر بعد الرسم — بنعيد الرسم عشان الصلاحيات تتطبق فورًا */
    if (typeof document !== "undefined" && document.addEventListener) {
      document.addEventListener("core:role", function () {
        try { if (current.tool) toolScreen(current.tool); else listScreen(); } catch (e) {}
      });
    }

    function listScreen() {
      var tools = allTools(site, builtin);
      var cards = tools.map(function (t) {
        var off = isOff(site, t.id);
        var used = usage(site, t.id);
        return '<article class="tk-card' + (off ? " tk-card--off" : "") + '">' +
          '<div class="tk-card__top"><span class="tk-ico">' + (t.icon || "🧩") + "</span>" +
          '<div class="tk-card__names"><b>' + esc(t.name) + "</b><span>" + esc(t.limit || "") + "</span></div>" +
          (off ? '<span class="tk-badge tk-badge--off">موقوف</span>' : (used ? '<span class="tk-badge">اتستخدم ' + ar(used) + "</span>" : "")) + "</div>" +
          '<p class="tk-card__desc">' + esc(t.desc || "") + "</p>" +
          '<div class="tk-actions">' +
          '<button class="tk-btn" type="button" data-run="' + t.id + '">تشغيل</button>' +
          '<button class="tk-btn tk-btn--g" type="button" data-off="' + t.id + '">' + (off ? "رجّع" : "إيقاف") + "</button>" +
          (allowed("manage-tools") ? '<button class="tk-btn tk-btn--g" type="button" data-copy="' + t.id + '">نسخ</button>' +
          '<button class="tk-btn tk-btn--danger" type="button" data-del="' + t.id + '">حذف</button>' : "") +
          "</div></article>";
      }).join("");
      rootEl.innerHTML = '<div class="tk-head"><h1>' + esc(opts.title) + '</h1><span class="tk-chip">' + ar(tools.length) + " أداة</span></div>" +
        '<p class="tk-hint">' + esc(opts.note || "") + "</p>" +
        '<div class="tk-grid">' + cards + "</div>" +
        ((stateOf(site).hidden || []).length ? '<p class="tk-hint"><button class="tk-btn tk-btn--g tk-btn--sm" type="button" id="tk-restore">رجّع الأدوات المحذوفة (' + ar(stateOf(site).hidden.length) + ")</button></p>" : "");
      wireList();
    }

    function toolScreen(tool) {
      var off = isOff(site, tool.id);
      var custom = typeof tool.html === "function";
      var fields = (tool.fields || []).map(function (f) {
        if (f.type === "textarea") {
          return '<label class="tk-label">' + esc(f.label) + '<textarea class="tk-input tk-area" id="tk-f-' + f.id + '" placeholder="' + esc(f.placeholder || "") + '"></textarea></label>';
        }
        if (f.type === "select") {
          return '<label class="tk-label">' + esc(f.label) + '<select class="tk-input" id="tk-f-' + f.id + '">' +
            (f.options || []).map(function (o) { return '<option value="' + esc(o) + '">' + esc(o) + "</option>"; }).join("") + "</select></label>";
        }
        return '<label class="tk-label">' + esc(f.label) + '<input class="tk-input" id="tk-f-' + f.id + '" type="' + (f.type || "text") + '" placeholder="' + esc(f.placeholder || "") + '"></label>';
      }).join("");
      rootEl.innerHTML = '<div class="tk-head">' +
        '<button class="tk-btn tk-btn--g" type="button" id="tk-back">→ رجوع</button>' +
        '<h1>' + (tool.icon || "🧩") + " " + esc(tool.name) + '</h1><span class="tk-chip">' + esc(tool.limit || "") + "</span></div>" +
        (off ? '<p class="tk-hint tk-hint--bad">الأداة دي موقوفة — رجّعها من الزرار تحت.</p>' : "") +
        '<div class="tk-card tk-card--wide">' +
        (custom ? '<div id="tk-body">' + tool.html() + "</div>" : '<div class="tk-form">' + fields + "</div>") +
        '<div class="tk-actions">' +
        (custom ? "" : '<button class="tk-btn" type="button" id="tk-run">شغّل الأداة</button>') +
        '<button class="tk-btn tk-btn--g" type="button" data-off="' + tool.id + '">' + (off ? "رجّع" : "إيقاف") + "</button>" +
        (allowed("manage-tools") ? '<button class="tk-btn tk-btn--g" type="button" data-copy="' + tool.id + '">نسخ</button>' +
        '<button class="tk-btn tk-btn--danger" type="button" data-del="' + tool.id + '">حذف</button>' : "") +
        "</div>" +
        (custom ? "" : '<div class="tk-out" id="tk-out">النتيجة هتظهر هنا.</div>') +
        '<p class="tk-hint"><button class="tk-btn tk-btn--g tk-btn--sm" type="button" id="tk-auto">اربط بالأتمتة</button> <span id="tk-auto-msg"></span></p>' +
        "</div>";
      document.getElementById("tk-back").addEventListener("click", function () { current.tool = null; listScreen(); });
      if (custom) {
        try { if (typeof tool.wire === "function") tool.wire(rootEl, { rerender: function () { toolScreen(tool); } }); }
        catch (e) { var hb = document.getElementById("tk-body"); if (hb) hb.innerHTML += '<p class="tk-hint tk-hint--bad">خطأ في العرض: ' + esc(e.message) + "</p>"; }
        var ub = document.getElementById("tk-used");
        if (ub) { var u = usage(site, tool.id); if (u) ub.textContent = "استخدمتها " + ar(u) + " النهارده"; }
      }
      var runBtn = document.getElementById("tk-run");
      if (runBtn) runBtn.addEventListener("click", function () {
        if (isOff(site, tool.id)) { document.getElementById("tk-out").textContent = "الأداة موقوفة — رجّعها الأول."; return; }
        var vals = {};
        (tool.fields || []).forEach(function (f) {
          var el = document.getElementById("tk-f-" + f.id);
          vals[f.id] = el ? el.value : "";
        });
        var outEl = document.getElementById("tk-out");
        function show(text) {
          var used = bump(site, tool.id);
          outEl.textContent = String(text == null ? "" : text);
          var cap = tool.daily || 0;
          if (cap) outEl.textContent += "\n\n— استخدمتها " + ar(used) + " من " + ar(cap) + " النهارده.";
        }
        var res = "";
        try { res = tool.run ? tool.run(vals) : "الأداة دي لسه من غير تنفيذ."; }
        catch (e) { show("حصل خطأ وأنا بنفّذ: " + e.message); return; }
        if (res && typeof res.then === "function") {
          outEl.textContent = "بيشتغل…";
          res.then(show).catch(function (e) { show("حصل خطأ: " + (e && e.message ? e.message : e)); });
          return;
        }
        show(res);
      });
      document.getElementById("tk-auto").addEventListener("click", function () {
        var ok = linkAutomation(tool.name, "كل يوم");
        document.getElementById("tk-auto-msg").textContent = ok
          ? "اتربطت — هتلاقيها في «الأتمتة» كمهمة يومية."
          : "متربطة خلاص في الأتمتة.";
      });
      var rb = document.getElementById("tk-restore");
      if (rb) rb.addEventListener("click", function () { restoreTools(site); listScreen(); });
      wireCommon();
    }

    function wireCommon() {
      rootEl.querySelectorAll("[data-off]").forEach(function (b) {
        b.addEventListener("click", function () {
          toggle(site, b.getAttribute("data-off"));
          if (current.tool) toolScreen(current.tool); else listScreen();
        });
      });
      rootEl.querySelectorAll("[data-copy]").forEach(function (b) {
        b.addEventListener("click", function () {
          var id = b.getAttribute("data-copy");
          var tool = allTools(site, builtin).filter(function (t) { return t.id === id; })[0];
          if (!tool) return;
          addCustom(site, { id: id + "-copy-" + Date.now(), copyOf: id, name: tool.name + " (نسخة)" });
          listScreen();
        });
      });
      rootEl.querySelectorAll("[data-del]").forEach(function (b) {
        b.addEventListener("click", function () {
          removeTool(site, b.getAttribute("data-del"));
          current.tool = null;
          listScreen();
        });
      });
    }

    function wireList() {
      rootEl.querySelectorAll("[data-run]").forEach(function (b) {
        b.addEventListener("click", function () {
          var id = b.getAttribute("data-run");
          var tool = allTools(site, builtin).filter(function (t) { return t.id === id; })[0];
          if (!tool) return;
          current.tool = tool;
          toolScreen(tool);
        });
      });
      wireCommon();
    }

    listScreen();
    return { list: listScreen, reopen: function () { if (current.tool) toolScreen(current.tool); }, open: function (id) {
      var tool = allTools(site, builtin).filter(function (t) { return t.id === id; })[0];
      if (tool) { current.tool = tool; toolScreen(tool); }
    } };
  }

  root.CoreToolkit = {
    mountPage: mountPage,
    linkAutomation: linkAutomation,
    usage: usage,
    ar: ar,
    esc: esc,
    today: today
  };
})(window);
