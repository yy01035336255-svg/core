/* ============================================================
   مفاتيح الأدوات — لوحة واحدة لكل أداة
   ------------------------------------------------------------
   كل أداة في السجل (assets/tools-registry.js) ليها مفتاح.
   المفتاح بيفصل فعلًا:
     • الأداة بتختفي من الدرج والشبكات.
     • ضغطتها بتترفض، ولو اتفتحت بلينك (#اسم) بتظهر شاشة «الأداة موقوفة».
     • الصفحات المستقلة بتقرا نفس الحالة من shared/tool-gate.js.
     • أدوات الوكيل (CoreTools.defs) بترفض التنفيذ لو أداتها مقفولة.
   الحالة: localStorage فورًا، وبتتزامن مع Firestore في settings/tools
   لما يكون فيه جلسة دخول — وبتتنشر على الأجهزة التانية كل 20 ثانية.
   ============================================================ */
(function (root) {
  "use strict";
  var doc = root.document;
  var KEY = "core.switches.v1";
  var COLLECTION = "/rest/v1/settings?id=eq.tools";
  var ALWAYS = { ai: 1 };
  /* مفاتيح الشريط الجانبي القديم بقت على نفس المصدر */
  var SIDE_MAP = {
    stock: "page-stock", money: "page-books", content: "page-content", files: "page-files",
    code: "page-code", rules: "page-rules", syscheck: "page-syscheck", build: "page-project",
    export: "page-export", api: "page-api", automation: "page-automation", progress: "page-progress"
  };
  function sideId(id) { return SIDE_MAP[id] || id; }
  function syncSide() {
    var rows = doc.querySelectorAll("[data-sw]");
    for (var i = 0; i < rows.length; i++) {
      var id = rows[i].getAttribute("data-sw");
      rows[i].setAttribute("aria-pressed", isEnabled(sideId(id)) ? "true" : "false");
    }
  }
  var AI_SECTION = {
    prepare_build: "build", make_site: "site", mini_api: "api", run_code: "runner",
    review_code: "review", kb_add: "kb", kb_ask: "kb", add_automation_task: "automation",
    add_watch: "automation", write_content: "content", rewrite_text: "editor",
    draft_message: "messages", section_summary: "digest", read_status: "digest"
  };

  function tools() { return root.CORE_TOOLS || []; }
  function byId(id) {
    var list = tools();
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }

  /* ---------- الحالة ---------- */
  function raw() {
    try { return JSON.parse(root.localStorage.getItem(KEY) || "null") || {}; } catch (e) { return {}; }
  }
  function state() {
    var st = raw();
    return { master: st.master !== false, tools: st.tools || {}, updatedAt: st.updatedAt || 0 };
  }
  function save(st) {
    st.updatedAt = Date.now();
    try { root.localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {}
    cloudWrite(st);
    apply();
    renderPanel();
    return st;
  }

  function isEnabled(id) {
    if (ALWAYS[id]) return true;
    var s = state();
    if (!s.master) return false;
    return s.tools[id] !== false;
  }
  function set(id, on) { var s = state(); s.tools[id] = !!on; return save(s); }
  function master() { return state().master; }
  function setMaster(on) { var s = state(); s.master = !!on; return save(s); }

  /* ---------- Firestore: settings/tools ---------- */
  var syncState = "local"; /* local | cloud */
  var lastWrite = 0;
  function cloudWrite(st) {
    var YC = root.YC;
    if (!YC || !YC.rest) return;
    lastWrite = Date.now();
    setSync("pending");
    try {
      YC.rest("/rest/v1/settings", {
        method: "POST",
        body: [{ id: "tools", master: st.master, tools: st.tools, updatedAt: st.updatedAt }]
      }).then(function () { setSync("cloud"); }).catch(function () { setSync("failed"); });
    } catch (e) { setSync("failed"); }
  }
  function cloudRead() {
    var YC = root.YC;
    if (!YC || !YC.rest) return Promise.resolve(false);
    return YC.rest(COLLECTION).then(function (rows) {
      var row = rows && rows[0];
      if (!row) { setSync("cloud"); return false; }
      setSync("cloud");
      var cloudAt = Number(row.updatedAt || 0);
      var local = state();
      if (cloudAt > (local.updatedAt || 0) && cloudAt > lastWrite) {
        var merged = { master: row.master !== false, tools: row.tools || {}, updatedAt: cloudAt };
        try { root.localStorage.setItem(KEY, JSON.stringify(merged)); } catch (e) {}
        apply(); renderPanel();
        return true;
      }
      return false;
    }).catch(function () { setSync("failed"); return false; });
  }
  doc.addEventListener("core:sync", function () { setSync(syncState); });
  function setSync(kind) {
    syncState = kind;
    var el = doc.getElementById("panel-sync");
    if (!el) return;
    /* لو أي جزء تاني من المزامنة فاشل، مانقولش «متزامن» */
    var data = root.YC && root.YC.data && root.YC.data.status ? root.YC.data.status() : null;
    if (data && (data.sync === "auth" || data.sync === "failed")) kind = "failed";
    else if (data && data.sync === "pending" && kind === "cloud") kind = "pending";
    if (kind === "failed") { el.textContent = "المزامنة فشلت. الحالة محفوظة على الجهاز ده بس، سجّل الدخول تاني أو جرّب بعد شوية."; el.className = "panel-sync panel-sync--local"; return; }
    if (kind === "pending") { el.textContent = "بتتزامن… لسه السيرفر ما أكدش."; el.className = "panel-sync panel-sync--local"; return; }
    if (kind === "cloud") { el.textContent = "الحالة محفوظة ومتزامنة على كل أجهزتك."; el.className = "panel-sync"; }
    else { el.textContent = "الحالة محفوظة على الجهاز ده. سجّل الدخول من الإعدادات عشان تتزامن على كل أجهزتك."; el.className = "panel-sync panel-sync--local"; }
  }

  /* ---------- تطبيق الحالة على الواجهة ---------- */
  function apply() {
    var s = state();
    var nodes = doc.querySelectorAll("[data-open]");
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      var id = el.getAttribute("data-open");
      var tool = byId(id);
      if (!tool || tool.group.indexOf("group-") === 0) continue;
      var on = ALWAYS[id] ? true : (s.master && s.tools[id] !== false);
      var item = (el.closest && (el.closest(".section-item") || el.closest(".tab"))) || el;
      if (!item || !item.classList) continue;
      item.classList.toggle("tool-off", !on);
      item.setAttribute("aria-disabled", on ? "false" : "true");
      if (!on) item.setAttribute("data-tool-hidden", "1"); else item.removeAttribute("data-tool-hidden");
    }
    syncSide();
    var banner = doc.getElementById("switches-off-banner");
    if (!s.master && !banner && doc.body) {
      banner = doc.createElement("div");
      banner.id = "switches-off-banner";
      banner.className = "switches-off-banner";
      banner.textContent = "كل الأدوات متوقفة من المفتاح الرئيسي. ";
      var b = doc.createElement("button");
      b.type = "button"; b.className = "ghost small"; b.textContent = "افتح المفاتيح";
      b.addEventListener("click", openPanel);
      banner.appendChild(b);
      doc.body.appendChild(banner);
    } else if (s.master && banner && banner.parentNode) {
      banner.parentNode.removeChild(banner);
    }
  }

  /* ---------- منع الوصول ---------- */
  function guard(ev) {
    var t = ev.target;
    if (!t || !t.closest) return;
    var sw = t.closest("[data-sw]");
    if (sw) {
      ev.preventDefault();
      ev.stopPropagation();
      if (ev.stopImmediatePropagation) ev.stopImmediatePropagation();
      var sid = sw.getAttribute("data-sw");
      set(sideId(sid), !isEnabled(sideId(sid)));
      syncSide();
      return;
    }
    var el = t.closest("[data-open],[data-tool-go]");
    if (!el) return;
    var id = el.getAttribute("data-tool-go") || el.getAttribute("data-open");
    var tool = byId(id);
    if (!tool || ALWAYS[id]) return;
    if (isEnabled(id)) return;
    ev.preventDefault();
    ev.stopPropagation();
    if (ev.stopImmediatePropagation) ev.stopImmediatePropagation();
    showStopped(tool);
  }

  function showStopped(tool) {
    closeStopped();
    var wrap = doc.createElement("div");
    wrap.id = "stopped-screen";
    wrap.className = "stopped-screen";
    wrap.setAttribute("role", "dialog");
    wrap.setAttribute("aria-modal", "true");
    var card = doc.createElement("div");
    card.className = "stopped-card";
    var h = doc.createElement("h2"); h.className = "stopped-title"; h.textContent = "الأداة موقوفة";
    var p = doc.createElement("p"); p.className = "stopped-text";
    p.textContent = "«" + tool.name + "» متوقفة من مفاتيح الأدوات. شغّلها من اللوحة عشان تفتح.";
    var row = doc.createElement("div"); row.className = "stopped-actions";
    var openBtn = doc.createElement("button"); openBtn.type = "button"; openBtn.className = "primary"; openBtn.textContent = "افتح المفاتيح";
    openBtn.addEventListener("click", function () { closeStopped(); openPanel(); });
    var back = doc.createElement("button"); back.type = "button"; back.className = "ghost"; back.textContent = "رجوع";
    back.addEventListener("click", closeStopped);
    row.appendChild(openBtn); row.appendChild(back);
    card.appendChild(h); card.appendChild(p); card.appendChild(row);
    wrap.appendChild(card);
    wrap.addEventListener("click", function (e) { if (e.target === wrap) closeStopped(); });
    if (doc.body) doc.body.appendChild(wrap);
  }
  function closeStopped() {
    var el = doc.getElementById("stopped-screen");
    if (el && el.parentNode) el.parentNode.removeChild(el);
  }

  /* ---------- اللوحة ---------- */
  function openPanel() {
    var target = doc.querySelector('[data-open="panel"]');
    if (target) { target.click(); return; }
    var sec = doc.getElementById("sec-panel");
    if (sec) {
      var all = doc.querySelectorAll(".section[data-section]");
      for (var i = 0; i < all.length; i++) all[i].hidden = all[i] !== sec;
    }
  }

  function renderPanel() {
    var host = doc.getElementById("panel-groups");
    if (!host) return;
    var s = state();
    var groups = [];
    var index = {};
    tools().forEach(function (t) {
      if (!index[t.group]) { index[t.group] = { name: t.group, items: [] }; groups.push(index[t.group]); }
      index[t.group].items.push(t);
    });
    var html = "";
    groups.forEach(function (g) {
      var on = g.items.filter(function (t) { return ALWAYS[t.id] || (s.master && s.tools[t.id] !== false); }).length;
      html += '<div class="panel-group"><div class="panel-group-head"><h2 class="panel-group-title">' + esc(g.name) +
        '</h2><span class="panel-group-count">' + on + " من " + g.items.length + "</span></div><div class=\"tool-grid\">";
      g.items.forEach(function (t) {
        var enabled = ALWAYS[t.id] || (s.master && s.tools[t.id] !== false);
        var checked = ALWAYS[t.id] ? true : enabled;
        var href = t.path ? t.path : "#" + t.view;
        var attr = t.path ? 'data-tool-go="' + t.id + '"' : 'data-tool-go="' + t.id + '" data-open="' + t.view + '"';
        html += '<article class="tool-card' + (enabled ? "" : " is-off") + '" data-tool="' + t.id + '">' +
          '<div class="tool-card-body">' +
          '<a class="tool-name" href="' + href + '" ' + attr + '>' + esc(t.name) + "</a>" +
          '<p class="tool-desc">' + esc(t.desc) + "</p>" +
          (enabled ? "" : '<span class="tool-off-tag">موقوفة</span>') +
          "</div>" +
          '<label class="sw" title="' + esc(t.name) + '"><input type="checkbox" data-switch="' + t.id + '"' +
          (checked ? " checked" : "") + (ALWAYS[t.id] ? " disabled" : "") + '><span class="sw-track"><span class="sw-dot"></span></span></label>' +
          "</article>";
      });
      html += "</div></div>";
    });
    host.innerHTML = html;
    var boxes = host.querySelectorAll("input[data-switch]");
    for (var i = 0; i < boxes.length; i++) {
      boxes[i].addEventListener("change", function (e) {
        var id = e.target.getAttribute("data-switch");
        set(id, e.target.checked);
      });
    }
    var m = doc.getElementById("panel-master");
    if (m) m.checked = s.master;
    var cnt = doc.getElementById("panel-count");
    if (cnt) {
      var list = tools().filter(function (t) { return !ALWAYS[t.id]; });
      var live = list.filter(function (t) { return s.master && s.tools[t.id] !== false; }).length;
      cnt.textContent = live + " من " + list.length + " أداة مفعّلة";
      /* الرقم الحقيقي: مش من عدد المفاتيح، من فحص فعلي لكل شاشة (assets/tools-truth.json). */
      try {
        root.fetch("assets/tools-truth.json", { cache: "no-store" }).then(function (r) { return r.ok ? r.json() : null; }).then(function (t) {
          if (!t || !cnt) return;
          cnt.textContent = live + " من " + list.length + " أداة مفعّلة · " +
            t.screens_verified + " من " + t.screens_total + " شاشة مجرّبة بنتيجة · " +
            t.api_with_endpoint + " من " + t.api_total + " أداة API موصولة";
          cnt.title = (t.method || "") + " — آخر فحص " + (t.checked_at || "");
        }).catch(function () {});
      } catch (error) {}
    }
    setSync(syncState);
  }

  function esc(v) {
    return String(v == null ? "" : v).replace(/&/g, "&amp;").replace(/</g, "&lt;")
      .replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  /* ---------- أدوات الوكيل ---------- */
  function gateAgent() {
    var api = root.CoreTools;
    if (!api || !api.defs) return;
    Object.keys(api.defs).forEach(function (name) {
      var def = api.defs[name];
      if (!def || typeof def.run !== "function" || def.__switched) return;
      var orig = def.run;
      var section = AI_SECTION[name] || (byId(name) ? name : "");
      def.run = function () {
        if (section && !isEnabled(section)) {
          return { ok: false, text: "«" + (def.label || name) + "» موقوفة من مفاتيح الأدوات." };
        }
        return orig.apply(null, arguments);
      };
      def.__switched = true;
    });
  }

  /* ---------- لينك مباشر لأداة (#اسم) ---------- */
  function routeHash() {
    var hash = String(root.location.hash || "").replace(/^#/, "");
    if (!hash) return;
    var tool = byId(hash);
    if (!tool || !tool.view) return;
    if (!isEnabled(tool.id)) { showStopped(tool); return; }
    var trigger = doc.querySelector('[data-open="' + tool.view + '"]');
    if (trigger) trigger.click();
  }

  /* ---------- التشغيل ---------- */
  function boot() {
    apply();
    renderPanel();
    gateAgent();
    doc.addEventListener("click", guard, true);
    var m = doc.getElementById("panel-master");
    if (m) m.addEventListener("change", function (e) { setMaster(e.target.checked); });
    root.addEventListener("hashchange", routeHash);
    setTimeout(function () { gateAgent(); routeHash(); syncSide(); }, 800);
    setTimeout(syncSide, 2000);
    /* مفاتيح الشريط الجانبي بتترسم بعد بوابة الدخول — نزامنها أول ما تظهر */
    try {
      var pending = 0;
      var mo = new MutationObserver(function () {
        if (pending) return;
        pending = setTimeout(function () { pending = 0; syncSide(); }, 120);
      });
      mo.observe(doc.body || doc.documentElement, { childList: true, subtree: true });
    } catch (e) {}
    cloudRead();
    /* ٢٠ ثانية كانت قراءة سحابية كل دورة لكل تاب مفتوح. ٦٠ ثانية كفاية:
       فيه قراءة فورية عند التحميل، وقراءة عند رجوع التاب (visibilitychange)،
       وتزامن مع أي تغيير في الصفحة (MutationObserver) — فالاستطلاع ده احتياط بس. */
    setInterval(function () {
      if (doc.visibilityState === "hidden") return;
      cloudRead();
    }, 60000);
    doc.addEventListener("visibilitychange", function () {
      if (doc.visibilityState === "visible") cloudRead();
    });
  }

  root.CoreSwitches = {
    KEY: KEY, all: tools, isEnabled: isEnabled, set: set, master: master,
    setMaster: setMaster, apply: apply, render: renderPanel, open: openPanel,
    showStopped: showStopped, sync: cloudRead
  };

  if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", boot);
  else boot();
})(typeof window !== "undefined" ? window : this);
