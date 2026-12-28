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
    box: '<path d="M3.5 8.5h17V20h-17z"/><path d="M2.5 4h19v4.5h-19z"/><path d="M9.5 12.5h5"/>'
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

  render();
})();
