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
  function ar(n) { return (Number(n) || 0).toLocaleString("ar-EG", { maximumFractionDigits: 0 }); }

  /* ---------- حالة الأدوات: تشغيل/إيقاف/نسخ/حذف ---------- */
  function stateKey(site) { return "tools." + site + ".state"; }
  function stateOf(site) { return tenantGet(stateKey(site), { off: [], custom: [] }); }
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
    if (st.off.indexOf(id) < 0) st.off.push(id);
    st.custom = (st.custom || []).filter(function (t) { return t.id !== id; });
    saveState(site, st);
  }
  function addCustom(site, tool) {
    var st = stateOf(site);
    st.custom = st.custom || [];
    st.custom.push(tool);
    saveState(site, st);
  }
  function allTools(site, builtin) {
    var st = stateOf(site);
    var custom = (st.custom || []).filter(function (t) { return builtin.every(function (b) { return b.id !== t.id; }); });
    return builtin.concat(custom);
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
  function mountPage(opts) {
    var site = opts.site;
    var builtin = opts.tools || [];
    var rootEl = document.getElementById(opts.mountId || "tk-root");
    var current = { tool: null };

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
          '<button class="tk-btn tk-btn--g" type="button" data-copy="' + t.id + '">نسخ</button>' +
          '<button class="tk-btn tk-btn--danger" type="button" data-del="' + t.id + '">حذف</button>' +
          "</div></article>";
      }).join("");
      rootEl.innerHTML = '<div class="tk-head"><h1>' + esc(opts.title) + '</h1><span class="tk-chip">' + ar(tools.length) + " أداة</span></div>" +
        '<p class="tk-hint">' + esc(opts.note || "") + "</p>" +
        '<div class="tk-grid">' + cards + "</div>";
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
        '<button class="tk-btn tk-btn--g" type="button" data-copy="' + tool.id + '">نسخ</button>' +
        '<button class="tk-btn tk-btn--danger" type="button" data-del="' + tool.id + '">حذف</button>' +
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
        var out = "";
        try { out = tool.run ? tool.run(vals) : "الأداة دي لسه من غير تنفيذ."; }
        catch (e) { out = "حصل خطأ وأنا بنفّذ: " + e.message; }
        var used = bump(site, tool.id);
        document.getElementById("tk-out").textContent = out;
        var cap = tool.daily || 0;
        if (cap) document.getElementById("tk-out").textContent += "\n\n— استخدمتها " + ar(used) + " من " + ar(cap) + " النهارده.";
      });
      document.getElementById("tk-auto").addEventListener("click", function () {
        var ok = linkAutomation(tool.name, "كل يوم");
        document.getElementById("tk-auto-msg").textContent = ok
          ? "اتربطت — هتلاقيها في «الأتمتة» كمهمة يومية."
          : "متربطة خلاص في الأتمتة.";
      });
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
          addCustom(site, {
            id: id + "-copy-" + Date.now(),
            name: tool.name + " (نسخة)",
            icon: tool.icon,
            desc: tool.desc,
            limit: tool.limit,
            daily: tool.daily,
            fields: tool.fields,
            run: tool.run,
            html: tool.html,
            wire: tool.wire
          });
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
    return { list: listScreen, open: function (id) {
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
