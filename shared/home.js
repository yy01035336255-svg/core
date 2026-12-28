/* ============================================================
   الرئيسية = الذكاء الاصطناعي + قائمة البرامج على الجنب
   بيتحمّل من shared/gate-boot.js (سطر واحد) — مفيش تعديل في index.html.
   المفتاح بيفصل فعلًا: البرنامج المقفول الطلب اللي بيحتاجه بيقولك السبب
   وبيطلعلك زرار «شغّله» بدل ما ينفّذ في السكوت.
   ============================================================ */
(function () {
  "use strict";
  var KEY = "core.programs.off";
  /* المفاتيح بقت من اللوحة الواحدة (CoreSwitches). core.programs.off للترحيل بس. */
  var SW_MAP = {"stock": "page-stock", "money": "page-books", "content": "page-content", "files": "page-files", "code": "page-code", "rules": "page-rules", "syscheck": "page-syscheck", "build": "page-project", "export": "page-export", "api": "page-api", "automation": "page-automation", "progress": "page-progress"};
  function swId(id) { return SW_MAP[id] || id; }
  function swOn(id) {
    var C = window.CoreSwitches;
    if (C && C.isEnabled) return C.isEnabled(swId(id));
    return offList().indexOf(id) === -1;
  }
  function migrateOnce() {
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) return;
      var old = JSON.parse(raw) || [];
      if (window.CoreSwitches && window.CoreSwitches.set) {
        old.forEach(function (x) { window.CoreSwitches.set(swId(x), false); });
      }
      localStorage.removeItem(KEY);
    } catch (e) {}
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", migrateOnce);
  else migrateOnce();

  var CSS =
    '#sec-home{display:none!important}' +
    '.pside{position:fixed;top:0;inset-inline-end:0;height:100vh;width:248px;z-index:70;background:var(--my-surface,#fff);' +
    'border-inline-start:1px solid var(--my-line,#e5e7eb);padding:60px 10px 18px;overflow-y:auto;box-shadow:-8px 0 24px rgba(16,33,29,.06);' +
    'transition:transform .22s ease;font-family:inherit}' +
    '.pside__h{display:flex;align-items:center;justify-content:space-between;margin:0 6px 10px}' +
    '.pside__h b{font-size:.95rem;font-weight:800}' +
    '.pside__close{display:none;border:0;background:transparent;font-size:1.1rem;cursor:pointer}' +
    '.pside__g{margin:0 0 12px}' +
    '.pside__g>b{display:block;font-size:.72rem;font-weight:800;color:var(--my-muted,#6b7280);margin:0 6px 6px}' +
    '.pside__row{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:7px 8px;border-radius:10px}' +
    '.pside__row:hover{background:color-mix(in srgb,var(--my-line,#e5e7eb) 35%,transparent)}' +
    '.pside__ic{width:26px;height:26px;border-radius:8px;display:grid;place-items:center;flex:0 0 auto;background:color-mix(in srgb,var(--c,#111111) 14%,transparent);font-size:.9rem}' +
    '.pside__row a{color:inherit;text-decoration:none;font-size:.84rem;font-weight:700;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
    '.pside__sw{flex:0 0 auto;width:40px;height:22px;border-radius:999px;border:1px solid var(--my-line,#d1d5db);background:#fff;position:relative;cursor:pointer;padding:0}' +
    '.pside__sw::after{content:"";position:absolute;top:2px;inset-inline-start:2px;width:16px;height:16px;border-radius:50%;background:#9ca3af;transition:transform .16s ease,background .16s ease}' +
    '.pside__sw[aria-pressed="true"]{background:#111111;border-color:#111111}' +
    '.pside__sw[aria-pressed="true"]::after{background:#fff;transform:translateX(-18px)}' +
    '.pside__note{font-size:.68rem;color:var(--my-muted,#6b7280);margin:6px 6px 0;line-height:1.7}' +
    'body.pside-on{padding-inline-end:248px}' +
    '.pside__fab{display:none;position:fixed;top:10px;inset-inline-end:10px;z-index:75;border:1px solid var(--my-line,#e5e7eb);' +
    'background:var(--my-surface,#fff);border-radius:999px;padding:7px 12px;font:inherit;font-size:.78rem;font-weight:800;cursor:pointer}' +
    '.pside__warn{margin:8px 0;padding:10px 12px;border-radius:12px;background:color-mix(in srgb,#f59e0b 12%,transparent);border:1px solid #f59e0b;font-weight:700}' +
    '.pside__warn button{margin-top:8px;border:0;border-radius:9px;padding:6px 12px;font:inherit;font-weight:800;background:#111111;color:#fff;cursor:pointer}' +
    '@media (max-width:900px){.pside{transform:translateX(100%);width:min(82vw,270px);padding-top:56px}.pside.open{transform:translateX(0)}' +
    '.pside__close{display:block}.pside__fab{display:block}body.pside-on{padding-inline-end:0}}';

  /* ١٠ برامج بالظبط — كل سطر برنامج واحد بمفتاح واحد */
  var GROUPS = [
    { g: "التشغيل والمال", items: [
      { id: "stock", n: "المخزون", ic: "📦", c: "#0f766e", h: "stock/", words: ["مخزون", "صنف", "بضاعة"] },
      { id: "money", n: "المال والتشغيل", ic: "💰", c: "#1d4ed8", h: "books/", words: ["مصروف", "فاتورة", "حساب", "إيراد", "تشغيل"] }
    ]},
    { g: "المحتوى والملفات", items: [
      { id: "content", n: "المحتوى والاستوديو", ic: "✍️", c: "#7c3aed", h: "content/", words: ["محتوى", "بوست", "سكريبت", "استوديو", "صورة"] },
      { id: "files", n: "الملفات والبيانات", ic: "🗂", c: "#0e7490", h: "files/", words: ["ملف", "بيانات", "نسخة"] }
    ]},
    { g: "البرمجة والتشغيل", items: [
      { id: "code", n: "البرمجة", ic: "🧱", c: "#4338ca", h: "code/", words: ["كود", "برمجة", "أداة"] },
      { id: "build", n: "المشاريع والواجهات", ic: "🧩", c: "#b45309", h: "project/", words: ["مشروع", "واجهة", "تصميم"] },
      { id: "export", n: "التصدير", ic: "📤", c: "#111111", h: "export/", words: ["تصدير", "PDF", "تحميل"] },
      { id: "api", n: "واجهات API", ic: "🔌", c: "#1d4ed8", h: "api/", words: ["API", "مفتاح", "مزوّد"] },
      { id: "automation", n: "الأتمتة والوكيل", ic: "⚙️", c: "#0369a1", h: "automation/", words: ["أتمتة", "وكيل", "مهمة", "مجدولة"] },
      { id: "progress", n: "المتابعة", ic: "📈", c: "#be123c", h: "progress/", words: ["متابعة", "تقدم", "خطة"] }
    ]}
  ];
  var ALL = [];
  GROUPS.forEach(function (g) { g.items.forEach(function (it) { ALL.push(it); }); });

  function offList() { try { return JSON.parse(localStorage.getItem(KEY) || "[]"); } catch (e) { return []; } }
  function isOff(id) { return !swOn(id); }
  function setOff(id, off) {
    if (window.CoreSwitches && window.CoreSwitches.set) window.CoreSwitches.set(swId(id), !off);
  }
  window.CorePrograms = { isOff: isOff, setOff: setOff, all: ALL, groups: GROUPS, off: offList };

  function injectCss() {
    if (document.querySelector("style[data-home]")) return;
    var st = document.createElement("style");
    st.setAttribute("data-home", "1");
    st.textContent = CSS;
    document.head.appendChild(st);
  }

  function row(it) {
    var r = document.createElement("div");
    r.className = "pside__row";
    var ic = document.createElement("span");
    ic.className = "pside__ic";
    ic.style.setProperty("--c", it.c);
    ic.textContent = it.ic;
    var a = document.createElement("a");
    a.href = it.h;
    a.textContent = it.n;
    var sw = document.createElement("button");
    sw.className = "pside__sw";
    sw.type = "button";
    sw.setAttribute("data-sw", it.id);
    sw.setAttribute("aria-pressed", isOff(it.id) ? "false" : "true");
    sw.setAttribute("aria-label", "تشغيل/إيقاف " + it.n);
    r.appendChild(ic); r.appendChild(a); r.appendChild(sw);
    return r;
  }

  function build() {
    if (document.querySelector(".pside")) return;
    var side = document.createElement("aside");
    side.className = "pside";
    var head = document.createElement("div");
    head.className = "pside__h";
    var b = document.createElement("b");
    b.textContent = "البرامج";
    var x = document.createElement("button");
    x.className = "pside__close";
    x.type = "button";
    x.textContent = "✕";
    head.appendChild(b); head.appendChild(x);
    side.appendChild(head);
    GROUPS.forEach(function (grp) {
      var g = document.createElement("div");
      g.className = "pside__g";
      var t = document.createElement("b");
      t.textContent = grp.g;
      g.appendChild(t);
      grp.items.forEach(function (it) { g.appendChild(row(it)); });
      side.appendChild(g);
    });
    var note = document.createElement("p");
    note.className = "pside__note";
    note.textContent = "الأخضر = البرنامج شغال. الأبيض = مقفول، والطلب اللي بيحتاجه هيقولك السبب ويديك زرار تشغّله.";
    side.appendChild(note);
    document.body.appendChild(side);
    document.body.classList.add("pside-on");

    var fab = document.createElement("button");
    fab.className = "pside__fab";
    fab.type = "button";
    fab.textContent = "البرامج";
    document.body.appendChild(fab);
    fab.addEventListener("click", function () { side.classList.toggle("open"); });
    x.addEventListener("click", function () { side.classList.remove("open"); });
    side.addEventListener("click", function (e) {
      var sw = e.target.closest("[data-sw]");
      if (!sw) return;
      var id = sw.getAttribute("data-sw");
      var turningOff = sw.getAttribute("aria-pressed") === "true";
      sw.setAttribute("aria-pressed", turningOff ? "false" : "true");
      setOff(id, turningOff);
    });
  }

  function refresh() {
    ALL.forEach(function (it) {
      var sw = document.querySelector('[data-sw="' + it.id + '"]');
      if (sw) sw.setAttribute("aria-pressed", isOff(it.id) ? "false" : "true");
    });
  }

  function hit(text) {
    var t = String(text || ""), found = null;
    ALL.forEach(function (it) {
      if (found || !isOff(it.id)) return;
      for (var i = 0; i < it.words.length; i++) {
        if (t.indexOf(it.words[i]) > -1) { found = it; return; }
      }
    });
    return found;
  }

  function say(it) {
    var box = document.querySelector(".thread") || document.querySelector("#sec-ai");
    if (!box) return;
    var d = document.createElement("div");
    d.className = "pside__warn";
    d.appendChild(document.createTextNode("«" + it.n + "» مقفول دلوقتي — الأمر محتاج البرنامج ده، فمش هينفّذ. "));
    var btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = "شغّل «" + it.n + "»";
    btn.addEventListener("click", function () {
      setOff(it.id, false);
      refresh();
      d.remove();
    });
    d.appendChild(btn);
    box.appendChild(d);
    if (box.scrollTop !== undefined) box.scrollTop = box.scrollHeight;
  }

  function wire() {
    var send = document.querySelector(".send-btn");
    var prompt = document.querySelector("#prompt");
    if (!send || !prompt || send.getAttribute("data-lock-wired")) return;
    send.setAttribute("data-lock-wired", "1");
    send.addEventListener("click", function (e) {
      var it = hit(prompt.value);
      if (!it) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      say(it);
    }, true);
  }

  function boot() {
    injectCss();
    build();
    var ai = document.getElementById("sec-ai");
    if (ai && ai.hidden) ai.hidden = false;
    var h = document.getElementById("sec-home");
    if (h) h.hidden = true;
    wire();
    setInterval(function () {
      var hh = document.getElementById("sec-home");
      if (hh && !hh.hidden) hh.hidden = true;
      wire();
      refresh();
    }, 700);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
