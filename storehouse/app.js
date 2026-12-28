/* ============================================================
   المخزن — المنطق
   بيقرا القايمة من projects.js، ويعرض المركون واللي رجع للشغل.
   الرجوع بيتحفظ على الجهاز في localStorage (مش على السيرفر).
   ============================================================ */

(function () {
  "use strict";

  var KEY = "core.storehouse.v1";

  var STATUS = {
    working: { label: "شغال", cls: "chip--working" },
    partial: { label: "نص شغال", cls: "chip--partial" },
    stopped: { label: "متوقف", cls: "chip--stopped" }
  };

  /* أيقونات SVG محلية — مفيش إيموجي ومفيش تحميل من برّه */
  var ICONS = {
    shield: '<path d="M12 3l7 3v5.5c0 4.3-2.9 7.9-7 9.5-4.1-1.6-7-5.2-7-9.5V6l7-3z"/><path d="M9 12l2.2 2.2L15.5 10"/>',
    assistant: '<rect x="6" y="2.5" width="12" height="19" rx="2.5"/><path d="M10.5 18.5h3"/><path d="M12 7v5"/><path d="M9.6 9.4L12 7l2.4 2.4"/>',
    book: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5V5.5z"/><path d="M20 18v3H6.5A2.5 2.5 0 0 1 4 18.5"/><path d="M8 7.5h8"/>',
    doc: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/><path d="M9 12h6"/><path d="M9 16h6"/>',
    box: '<path d="M3.5 8.5h17V20h-17z"/><path d="M2.5 4h19v4.5h-19z"/><path d="M9.5 12.5h5"/>',
    zip: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/><path d="M10.5 7.5h2"/><path d="M10.5 10.5h2"/><path d="M10.5 13.5h2"/>',
    link: '<path d="M9.5 14.5l5-5"/><path d="M11 7.5l1.5-1.5a3.5 3.5 0 0 1 5 5L16 12.5"/><path d="M13 16.5L11.5 18a3.5 3.5 0 0 1-5-5L8 11.5"/>'
  };

  var data = window.STOREHOUSE || { projects: [] };
  var projects = Array.isArray(data.projects) ? data.projects : [];

  var shelfEl = document.getElementById("shelf");
  var activeEl = document.getElementById("active");
  var activeTitle = document.getElementById("activeTitle");
  var emptyEl = document.getElementById("empty");
  var countEl = document.getElementById("count");

  function readState() {
    try {
      var raw = JSON.parse(localStorage.getItem(KEY) || "null");
      if (raw && typeof raw === "object" && raw.active && typeof raw.active === "object") return raw;
    } catch (e) {}
    return { active: {} };
  }

  function writeState(state) {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch (e) {}
  }

  var state = readState();

  function iconSvg(name) {
    var body = ICONS[name] || ICONS.box;
    return '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
      'stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + body + "</svg>";
  }

  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }

  function chip(status) {
    var s = STATUS[status] || STATUS.stopped;
    return el("span", "chip " + s.cls, s.label);
  }

  function findProject(id) {
    for (var i = 0; i < projects.length; i++) {
      if (projects[i].id === id) return projects[i];
    }
    return null;
  }

  function isActive(id) {
    return Object.prototype.hasOwnProperty.call(state.active, id);
  }

  function render() {
    shelfEl.textContent = "";
    activeEl.textContent = "";

    var shelved = [];
    var back = [];
    projects.forEach(function (p) {
      (isActive(p.id) ? back : shelved).push(p);
    });

    shelved.forEach(function (p) { shelfEl.appendChild(card(p, false)); });
    back.forEach(function (p) { activeEl.appendChild(card(p, true)); });

    emptyEl.hidden = shelved.length > 0;

    var hasBack = back.length > 0;
    activeTitle.hidden = !hasBack;
    activeEl.hidden = !hasBack;

    countEl.textContent = "";
    countEl.appendChild(el("b", null, String(shelved.length)));
    countEl.appendChild(document.createTextNode(" في المخزن"));
    if (hasBack) {
      countEl.appendChild(document.createTextNode(" · "));
      countEl.appendChild(el("b", null, String(back.length)));
      countEl.appendChild(document.createTextNode(" رجع للشغل"));
    }
  }

  function card(p, active) {
    var li = el("li", "card" + (active ? " is-active" : ""));
    li.dataset.id = p.id;

    var top = el("div", "card-top");
    var ico = el("span", "ico");
    ico.innerHTML = iconSvg(p.icon);
    var ttl = el("div", "ttl");
    ttl.appendChild(el("h3", null, p.name));
    ttl.appendChild(el("p", "kind", p.kind || "مشروع"));
    top.appendChild(ico);
    top.appendChild(ttl);
    top.appendChild(chip(p.status));
    li.appendChild(top);

    li.appendChild(el("p", "desc", p.desc || ""));
    if (p.note) li.appendChild(el("p", "note", p.note));
    if (p.shelved) li.appendChild(el("p", "since", "مركون من " + p.shelved));

    li.appendChild(active ? activeActions(p, li) : shelvedActions(p, li));
    return li;
  }

  function shelvedActions(p, li) {
    var acts = el("div", "acts");
    var btn = el("button", "btn btn--primary", "رجّعه للشغل");
    btn.type = "button";
    btn.addEventListener("click", function () { askConfirm(p, li); });
    acts.appendChild(btn);

    if (p.href) {
      var link = el("a", "link", "افتح الصفحة");
      link.href = p.href;
      acts.appendChild(link);
    }
    return acts;
  }

  function askConfirm(p, li) {
    var box = el("div", "confirm");
    box.setAttribute("role", "group");
    box.setAttribute("aria-label", "تأكيد الرجوع للشغل");
    box.appendChild(el("p", null, "يرجع «" + p.name + "» للشغل؟"));

    var row = el("div", "row");

    var yes = el("button", "btn btn--confirm", "أيوه، رجّعه");
    yes.type = "button";
    yes.addEventListener("click", function () { bringBack(p.id); });

    var no = el("button", "btn btn--ghost", "لأ");
    no.type = "button";
    no.addEventListener("click", function () { render(); });

    row.appendChild(yes);
    row.appendChild(no);
    box.appendChild(row);

    var acts = li.querySelector(".acts");
    if (acts) li.replaceChild(box, acts); else li.appendChild(box);
    yes.focus();
  }

  function bringBack(id) {
    var p = findProject(id);
    state.active[id] = new Date().toISOString();
    writeState(state);
    render();
    if (p) announce("تم — «" + p.name + "» رجع للشغل.");
  }

  function shelveAgain(id) {
    var p = findProject(id);
    delete state.active[id];
    writeState(state);
    render();
    if (p) announce("«" + p.name + "» رجع المخزن.");
  }

  function activeActions(p, li) {
    var wrap = el("div", "card-body");
    wrap.appendChild(el("p", "done", "تم — رجع للشغل"));

    var acts = el("div", "acts");
    if (p.href) {
      var open = el("a", "btn btn--go", "افتح المشروع");
      open.href = p.href;
      acts.appendChild(open);
    }

    var undo = el("button", "btn btn--ghost", "رجّعه للمخزن");
    undo.type = "button";
    undo.addEventListener("click", function () { shelveAgain(p.id); });
    acts.appendChild(undo);
    wrap.appendChild(acts);
    return wrap;
  }

  function announce(text) {
    var live = document.getElementById("live");
    if (!live) {
      live = el("p", "sr-only");
      live.id = "live";
      live.setAttribute("aria-live", "polite");
      document.body.appendChild(live);
    }
    live.textContent = text;
  }

  /* ---------------- الملفات ---------------- */
  var FILES = (window.STOREHOUSE_FILES && window.STOREHOUSE_FILES.files) || [];

  var FILE_KINDS = {
    apk: { label: "تطبيق أندرويد", short: "تطبيقات", icon: "assistant" },
    zip: { label: "ملف مضغوط", short: "مضغوطة", icon: "zip" },
    link: { label: "رابط", short: "روابط", icon: "link" }
  };

  var filesEl = document.getElementById("files");
  var filesEmpty = document.getElementById("filesEmpty");
  var filesCount = document.getElementById("filesCount");
  var filtersEl = document.getElementById("filters");
  var searchEl = document.getElementById("search");
  var fileFilter = "all";

  function fileKind(k) {
    return FILE_KINDS[k] || { label: "ملف", short: "ملف", icon: "box" };
  }

  function renderFilters() {
    if (!filtersEl) return;
    filtersEl.textContent = "";
    var opts = [{ id: "all", short: "الكل" }];
    Object.keys(FILE_KINDS).forEach(function (k) {
      var has = FILES.some(function (f) { return f.kind === k; });
      if (has) opts.push({ id: k, short: FILE_KINDS[k].short });
    });
    opts.forEach(function (o) {
      var b = el("button", "fchip", o.short);
      b.type = "button";
      b.setAttribute("aria-pressed", fileFilter === o.id ? "true" : "false");
      b.addEventListener("click", function () {
        fileFilter = o.id;
        renderFiles();
      });
      filtersEl.appendChild(b);
    });
  }

  function fileCard(f) {
    var k = fileKind(f.kind);
    var li = el("li", "card");

    var top = el("div", "card-top");
    var ico = el("span", "ico");
    ico.innerHTML = iconSvg(k.icon);
    var ttl = el("div", "ttl");
    ttl.appendChild(el("h3", null, f.name));
    var bits = [k.label];
    if (f.size) bits.push(f.size);
    if (f.date) bits.push(f.date);
    ttl.appendChild(el("p", "meta", bits.join(" · ")));
    top.appendChild(ico);
    top.appendChild(ttl);
    li.appendChild(top);

    if (f.desc) li.appendChild(el("p", "desc", f.desc));

    var acts = el("div", "acts");
    if (f.download) {
      var a = el("a", "btn btn--primary", "نزّل");
      a.href = f.href;
      a.setAttribute("download", f.saveAs || "");
      acts.appendChild(a);
    } else {
      var o = el("a", "btn btn--go", "افتح");
      o.href = f.href;
      o.target = "_blank";
      o.rel = "noopener";
      acts.appendChild(o);
    }
    li.appendChild(acts);
    return li;
  }

  function renderFiles() {
    if (!filesEl) return;
    var q = (searchEl && searchEl.value ? searchEl.value : "").trim().toLowerCase();
    var list = FILES.filter(function (f) {
      if (fileFilter !== "all" && f.kind !== fileFilter) return false;
      if (!q) return true;
      var hay = (f.name + " " + (f.desc || "") + " " + (f.id || "")).toLowerCase();
      return hay.indexOf(q) !== -1;
    });

    filesEl.textContent = "";
    list.forEach(function (f) { filesEl.appendChild(fileCard(f)); });
    if (filesEmpty) filesEmpty.hidden = list.length > 0;
    if (filesCount) filesCount.textContent = list.length + " من " + FILES.length + " ملف";
    renderFilters();
  }

  if (searchEl) searchEl.addEventListener("input", renderFiles);


  /* المفتاح ده بيتكتب من كذا صفحة باسم مستأجر مختلف (owner / uid /
     device-xxx)، فبنقراه بالـid بتاعه مهما كان اللي كتبه — وإلا
     حالة الرجوع تفضل على السيرفر ومش بترجع بعد الريفريش. */
  var KV_ROW_ID = "g__" + KEY;
  var KV_STAMP = "core.api.kvstamp.g:" + KEY;

  function pullKey() {
    var rest = window.YC && window.YC.rest;
    if (typeof rest !== "function") return Promise.resolve(null);
    return rest("/rest/v1/tool_state?id=eq." + encodeURIComponent(KV_ROW_ID) + "&select=*").then(function (rows) {
      var row = (rows || []).filter(function (r) {
        return r && !r.deleted && String(r.key || "") === "g:" + KEY;
      })[0];
      if (!row || !row.value) return null;
      var stamp = null;
      try { stamp = JSON.parse(localStorage.getItem(KV_STAMP) || "null"); } catch (e) { stamp = null; }
      if (stamp && String(stamp) >= String(row.updated_at || "")) return row.value;
      try {
        localStorage.setItem(KEY, JSON.stringify(row.value));
        localStorage.setItem(KV_STAMP, JSON.stringify(row.updated_at || new Date().toISOString()));
      } catch (e) {}
      return row.value;
    }).catch(function () { return null; });
  }

  /* ---------------- البدء ----------------
     بنجيب حالة الرجوع من السيرفر الأول (لو فيه) وبعدها بنرسم، عشان
     الريفريش يرجّع آخر حاجة محفوظة على السيرفر مش على الجهاز بس.
     لو النت بطيء بنرسم على 2.5 ثانية ونكمّل في الخلفية. */
  function boot() {
    var api = window.YC && window.YC.data;
    var drawn = false;

    function draw() {
      if (drawn) return;
      drawn = true;
      state = readState();
      render();
      renderFiles();
    }

    function afterPull() {
      if (!drawn) { draw(); return; }
      var before = "";
      try { before = JSON.stringify(state); } catch (e) { before = ""; }
      var fresh = readState();
      var after = "";
      try { after = JSON.stringify(fresh); } catch (e) { after = ""; }
      if (before !== after) { state = fresh; render(); }
    }

    if (!api || typeof api.kvPull !== "function") { draw(); return; }

    var timer = setTimeout(draw, 2500);
    try {
      pullKey().then(function () {
        clearTimeout(timer);
        afterPull();
      }, function () {
        clearTimeout(timer);
        afterPull();
      });
    } catch (e) {
      clearTimeout(timer);
      draw();
    }
  }

  boot();
})();
