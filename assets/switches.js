/* ============================================================
   مفاتيح الأدوات — لوحة واحدة لكل أداة
   ------------------------------------------------------------
   كل أداة ظاهرة للمستخدم ليها مفتاح تشغيل/إيقاف، والمفتاح بيفصلها
   فعلًا مش شكليًا:
     • القسم مابيفتحش من أي مسار (ضغط في الدرج، زر في الشاشة، استدعاء كود).
     • العنصر بيبان مقفول 🔒 في الدرج والشبكات.
     • أدوات الوكيل (CoreTools.defs) بترفض التنفيذ لو قسمها مقفول.
     • مفتاح رئيسي واحد بيوقف كل حاجة، وزرار رجوع في اللوحة.

   الحالة في core.switches.v1 (لكل مستأجر عبر CoreTenant لو موجود)،
   وبتتزامن مع السحابة عبر CoreAccount.queueSync لو متاح.

   الواجهة:
     CoreSwitches.all()            [{id,label,icon,group,on}]
     CoreSwitches.isEnabled(id)    شغالة؟ (المفتاح الرئيسي + مفتاح الأداة)
     CoreSwitches.set(id, on)
     CoreSwitches.master() / setMaster(on)
     CoreSwitches.open()           لوحة المفاتيح
     CoreSwitches.apply()          تطبيق الحالة على الواجهة
   ============================================================ */
(function (root) {
  "use strict";

  var doc = root.document;
  var KEY = "core.switches.v1";
  var GROUPS = { "group-work": "شغل", "group-code": "برمجة", "group-content": "محتوى", "group-auto": "أتمتة" };
  /* أدوات أساسية مالهاش مفتاح: من غيرها مفيش واجهة أصلًا */
  var ALWAYS = { home: 1, ai: 1 };

  /* أدوات الوكيل ← قسم الواجهة اللي بيحكمها */
  var AI_SECTION = {
    prepare_build: "build",
    make_site: "site",
    mini_api: "api",
    run_code: "runner",
    review_code: "review",
    kb_add: "kb",
    kb_ask: "kb",
    add_automation_task: "automation",
    add_watch: "automation",
    write_content: "content",
    rewrite_text: "editor",
    draft_message: "messages",
    section_summary: "digest",
    read_status: "digest"
  };

  function rawState() {
    try { return JSON.parse(root.localStorage.getItem(KEY) || "null") || {}; } catch (e) { return {}; }
  }

  function state() {
    var st = rawState();
    try {
      if (root.CoreTenant && root.CoreTenant.get) {
        var t = root.CoreTenant.get(KEY, null);
        if (t && typeof t === "object" && t.updatedAt && (!st.updatedAt || t.updatedAt >= st.updatedAt)) return t;
      }
    } catch (e) {}
    return st;
  }

  function save(next) {
    next.updatedAt = Date.now();
    try { root.localStorage.setItem(KEY, JSON.stringify(next)); } catch (e) {}
    try { if (root.CoreTenant && root.CoreTenant.set) root.CoreTenant.set(KEY, next); } catch (e) {}
    try {
      if (root.CoreAccount && typeof root.CoreAccount.queueSync === "function") {
        root.CoreAccount.queueSync("settings", { key: KEY, value: next });
      }
    } catch (e) {}
    apply();
  }

  /* ---------- السجل من الواجهة نفسها ---------- */
  function registry() {
    var out = [], seen = {};
    var nodes = doc.querySelectorAll("[data-open]");
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      var id = el.getAttribute("data-open");
      if (!id || GROUPS[id] || seen[id]) continue;
      var item = el.closest ? el.closest(".section-item") : null;
      var labelEl = item ? item.querySelector(".section-label") : null;
      var iconEl = item ? item.querySelector(".section-icon") : null;
      var sec = el.closest ? el.closest(".section") : null;
      var group = sec ? (sec.getAttribute("data-section") || "") : "";
      if (!group && el.closest && el.closest("#tabs")) group = "pinned";
      /* اختصارات الشاشة الرئيسية مش أدوات — مالهاش مفتاح، والمفتاح الحقيقي على الأداة نفسها */
      if (group === "home") continue;
      seen[id] = 1;
      out.push({
        id: id,
        label: String((labelEl ? labelEl.textContent : el.textContent) || id).trim(),
        icon: String(iconEl ? iconEl.textContent : "").trim(),
        group: group || "pinned"
      });
    }
    return out;
  }

  function toolState() {
    var st = state();
    return { master: st.master !== false, tools: st.tools || {} };
  }

  function isEnabled(id) {
    if (ALWAYS[id]) return true;
    var s = toolState();
    if (!s.master) return false;
    if (s.tools[id] === false) return false;
    /* معرّف مش موجود في الواجهة = أداة داخلية، مالهاش مفتاح */
    if (!known[id]) return true;
    return true;
  }

  var known = {};
  function refreshKnown() {
    var list = registry();
    known = {};
    for (var i = 0; i < list.length; i++) known[list[i].id] = list[i];
  }

  function set(id, on) {
    var st = state();
    st.tools = st.tools || {};
    st.tools[id] = !!on;
    save(st);
    return true;
  }

  function master() { return toolState().master; }

  function setMaster(on) {
    var st = state();
    st.master = !!on;
    save(st);
    return true;
  }

  function all() {
    var s = toolState();
    refreshKnown();
    return registry().map(function (t) {
      t.on = ALWAYS[t.id] ? true : (s.master && s.tools[t.id] !== false);
      return t;
    });
  }

  /* ---------- تطبيق الحالة على الواجهة ---------- */
  function apply() {
    refreshKnown();
    var s = toolState();
    var nodes = doc.querySelectorAll("[data-open]");
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      var id = el.getAttribute("data-open");
      if (!id || GROUPS[id]) continue;
      var enabled = ALWAYS[id] ? true : (s.master && s.tools[id] !== false);
      var item = (el.closest && (el.closest(".section-item") || el.closest(".tab"))) || el;
      if (!item || !item.classList) continue;
      item.classList.toggle("tool-off", !enabled);
      item.setAttribute("aria-disabled", enabled ? "false" : "true");
      var lock = item.querySelector ? item.querySelector(".tool-lock") : null;
      if (!enabled && !lock && item.querySelector(".section-label")) {
        lock = doc.createElement("span");
        lock.className = "tool-lock";
        lock.textContent = "🔒";
        lock.setAttribute("aria-hidden", "true");
        item.appendChild(lock);
      } else if (enabled && lock && lock.parentNode) {
        lock.parentNode.removeChild(lock);
      }
    }
    var banner = doc.getElementById("switches-off-banner");
    if (!s.master && !banner && doc.body) {
      banner = doc.createElement("div");
      banner.id = "switches-off-banner";
      banner.className = "switches-off-banner";
      banner.innerHTML = '⏸ كل الأدوات متوقفة من المفتاح الرئيسي. <button type="button" class="ghost small" id="switches-off-open">افتح المفاتيح</button>';
      doc.body.appendChild(banner);
      var b = doc.getElementById("switches-off-open");
      if (b) b.addEventListener("click", open);
    } else if (s.master && banner && banner.parentNode) {
      banner.parentNode.removeChild(banner);
    }
    hideDisabledSections();
  }

  /* لو قسم مقفول اتفتح بأي طريقة تانية (كود أو اختصار) — بيتقفل فورًا */
  function hideDisabledSections() {
    var sections = doc.querySelectorAll(".section[data-section]");
    for (var i = 0; i < sections.length; i++) {
      var sec = sections[i];
      if (sec.hidden) continue;
      var id = sec.getAttribute("data-section");
      if (!known[id]) continue;
      if (isEnabled(id)) continue;
      sec.hidden = true;
      toast("🔒 «" + known[id].label + "» مقفولة من المفاتيح.");
      var home = doc.querySelector('[data-open="home"]') || doc.querySelector('[data-open="ai"]');
      if (home) home.click();
      return;
    }
  }

  /* ---------- منع الفتح من أي ضغطة ---------- */
  function guard(ev) {
    var t = ev.target;
    if (!t || !t.closest) return;
    var el = t.closest("[data-open]");
    if (!el) return;
    var id = el.getAttribute("data-open");
    if (!id || GROUPS[id] || ALWAYS[id]) return;
    refreshKnown();
    if (isEnabled(id)) return;
    ev.preventDefault();
    ev.stopPropagation();
    if (ev.stopImmediatePropagation) ev.stopImmediatePropagation();
    toast("🔒 «" + (known[id] ? known[id].label : id) + "» مقفولة. افتحها من المفاتيح.");
  }

  function toast(text) {
    try { if (root.CoreUI && root.CoreUI.toast) return root.CoreUI.toast(text, "bad"); } catch (e) {}
    var d = doc.createElement("div");
    d.className = "switches-toast";
    d.textContent = text;
    if (doc.body) doc.body.appendChild(d);
    setTimeout(function () { if (d.parentNode) d.parentNode.removeChild(d); }, 2400);
  }

  /* ---------- اللوحة ---------- */
  function open() {
    var old = doc.getElementById("switches-panel");
    if (old && old.parentNode) old.parentNode.removeChild(old);
    refreshKnown();

    var s = toolState();
    var list = registry();
    var wrap = doc.createElement("div");
    wrap.id = "switches-panel";
    wrap.className = "switches-panel";
    wrap.setAttribute("role", "dialog");
    wrap.setAttribute("aria-modal", "true");
    wrap.setAttribute("aria-label", "مفاتيح الأدوات");

    var html = '<div class="switches-card">' +
      '<div class="switches-head"><b>🔑 مفاتيح الأدوات</b>' +
      '<button type="button" class="ghost small" id="switches-close">→ رجوع</button></div>' +
      '<div class="switches-master"><label><input type="checkbox" id="switches-master"' +
      (s.master ? " checked" : "") + '> المفتاح الرئيسي — كل حاجة</label>' +
      '<span class="switches-count">' + list.filter(function (t) { return !ALWAYS[t.id] && s.master && s.tools[t.id] !== false; }).length +
      " من " + list.filter(function (t) { return !ALWAYS[t.id]; }).length + ' شغالة</span></div>' +
      '<div class="switches-list">';
    var byGroup = {};
    list.forEach(function (t) { (byGroup[t.group] = byGroup[t.group] || []).push(t); });
    Object.keys(byGroup).forEach(function (g) {
      html += '<div class="switches-group"><div class="switches-group-title">' + (GROUPS[g] || (g === "pinned" ? "مثبّتة" : g)) + "</div>";
      byGroup[g].forEach(function (t) {
        var on = ALWAYS[t.id] ? true : (s.master && s.tools[t.id] !== false);
        html += '<label class="switches-row"><input type="checkbox" data-switch="' + t.id + '"' + (on ? " checked" : "") +
          (ALWAYS[t.id] ? " disabled" : "") + '> <span>' + (t.icon ? t.icon + " " : "") + t.label + "</span></label>";
      });
      html += "</div>";
    });
    html += "</div></div>";
    wrap.innerHTML = html;
    if (doc.body) doc.body.appendChild(wrap);

    doc.getElementById("switches-close").addEventListener("click", close);
    doc.getElementById("switches-master").addEventListener("change", function (e) {
      setMaster(e.target.checked);
      open();
    });
    var boxes = wrap.querySelectorAll("input[data-switch]");
    for (var i = 0; i < boxes.length; i++) {
      boxes[i].addEventListener("change", function (e) {
        set(e.target.getAttribute("data-switch"), e.target.checked);
        var row = e.target.closest(".switches-row");
        if (row) row.classList.toggle("is-off", !e.target.checked);
        var counter = doc.querySelector(".switches-count");
        if (counter) {
          var onCount = 0, allCount = 0;
          var bs = wrap.querySelectorAll("input[data-switch]");
          for (var j = 0; j < bs.length; j++) {
            if (bs[j].disabled) continue;
            allCount++;
            if (bs[j].checked) onCount++;
          }
          counter.textContent = onCount + " من " + allCount + " شغالة";
        }
      });
    }
    wrap.addEventListener("click", function (e) { if (e.target === wrap) close(); });
    return wrap;
  }

  function close() {
    var p = doc.getElementById("switches-panel");
    if (p && p.parentNode) p.parentNode.removeChild(p);
  }

  /* ---------- أدوات الوكيل ---------- */
  function gateAgent() {
    var api = root.CoreTools;
    if (!api || !api.defs) return;
    Object.keys(api.defs).forEach(function (name) {
      var def = api.defs[name];
      if (!def || typeof def.run !== "function" || def.__switched) return;
      var orig = def.run;
      var section = AI_SECTION[name] || (known[name] ? name : "");
      def.run = function () {
        if (section && !isEnabled(section)) {
          return { ok: false, text: "🔒 «" + (def.label || name) + "» مقفولة من مفاتيح الأدوات." };
        }
        return orig.apply(null, arguments);
      };
      def.__switched = true;
    });
  }

  /* ---------- زرار في الدرج ---------- */
  function addDrawerButton() {
    var tabs = doc.getElementById("tabs");
    if (!tabs || doc.getElementById("switches-tab")) return;
    var btn = doc.createElement("button");
    btn.id = "switches-tab";
    btn.type = "button";
    btn.className = "tab nav-sec";
    btn.innerHTML = '<span class="tab-icon">🔑</span> مفاتيح الأدوات';
    btn.addEventListener("click", open);
    tabs.appendChild(btn);
  }

  function boot() {
    refreshKnown();
    doc.addEventListener("click", guard, true);
    addDrawerButton();
    apply();
    gateAgent();
    /* لو الأدوات اتحمّلت بعدنا (ترتيب تحميل مختلف) نعيد المحاولة مرة */
    setTimeout(function () { refreshKnown(); apply(); gateAgent(); }, 1200);
  }

  root.CoreSwitches = {
    KEY: KEY,
    all: all,
    registry: registry,
    isEnabled: isEnabled,
    set: set,
    master: master,
    setMaster: setMaster,
    apply: apply,
    open: open,
    close: close
  };

  if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", boot);
  else boot();
})(typeof window !== "undefined" ? window : this);
