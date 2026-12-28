/* ============================================================
   الإيجنت العائم — assets/agentbar.js
   ------------------------------------------------------------
   دايرة صغيرة عائمة (52px) فوق كل شاشات اللوحة، بتتحرك بالسحب
   وبتفتكر مكانها. جانبها علامة «×» بتقفل الجلسة فورًا.

   • دوس على الدايرة → تبدأ جلسة وتفتح لوحة صغيرة:
       خانة كتابة + مايك (ar-EG) + آخر رد + زرار وقف.
   • الجلسة مش دائمة: بتقفل لوحدها بعد ساعة كحد أقصى، وبعد تحذير
     بسيط قبل النهاية. «×» بيقفلها في أي لحظة ويرجّع الدايرة هادية.
   • مقفول (المفتاح الرئيسي) → الدايرة رمادية، والدوس يقول «الإيجنت متوقف».
   • «افتح المخزون» / «اقفل اللوحة» بتنفّذ تنقّل حقيقي على طول من غير
     ما تستنى الإيجنت. الإيجنت نفسه يقدر يستخدم PH.agentBar.screens()
     و PH.agentBar.openScreen(id) / closeScreen().
   • الشريط الثابت تحت الهيدر باقي كخيار: PH.agentBar.setView("bar").

   العقد مع محرّك الإيجنت (مش بنلمس assets/agent.js):
     window.PH.agent.run(text, opts) → Promise | { promise, cancel }
       opts = { text, signal, onStep(step) }
       step = { id?, title, status: "run" | "done" | "fail", detail }
       نتيجة = نص، أو { text, steps: [step…] }
     لو PH.agent.run مش موجود: بنجرّب PH.agentExec، وإلا «الإيجنت مش متاح».

   الهرمية:
     • الإيقاف من الإيجنت = كل حاجة تقف: بنلغي التشغيل، وبنبعت
       "ph:stop-all"، وبنحط PH.agentPaused = true.
     • الإيقاف من البرنامج (مفتاح أداة أو قسم) = الإيجنت شغال عادي.
     أي أداة عايزة تحترم المفتاح تسمع "ph:agentbar" (detail.on).

   كل النصوص بتتحط بـ textContent — مفيش innerHTML غير للأيقونات الثابتة.
   ============================================================ */

(function (root, doc) {
  "use strict";

  if (!root || !doc) return;
  if (root.top !== root.self) return;
  if (root.__phAgentBarInit) return;
  root.__phAgentBarInit = true;

  var K_ON = "ph.agentbar.on";
  var K_LOG = "ph.agentbar.log.v1";
  var K_VIEW = "ph.agentbar.view";
  var K_POS = "ph.agentbar.pos.v1";

  var MAX_LOG = 20;
  var ORB = 52;
  var EDGE = 10;
  var CSS_HREF = "agentbar.css";

  var SESSION_MS = 60 * 60 * 1000;      // ساعة كحد أقصى
  var SESSION_WARN_MS = 5 * 60 * 1000;  // تحذير قبل النهاية

  var LABEL = { idle: "جاهز", run: "بيكتب", done: "خلص", fail: "فشل", stopped: "اتوقف" };

  var ICONS = {
    agent: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="4" y="7" width="16" height="12" rx="3"/><path d="M12 3v4"/><path d="M8.5 12h.01M15.5 12h.01"/><path d="M9.5 16h5"/></svg>',
    power: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 3.5v8"/><path d="M7.2 6.6a7.5 7.5 0 1 0 9.6 0"/></svg>',
    send: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4.5 12.5l15-8-5.6 15-2.9-6.2z"/><path d="M11 13.3l4.2-4.2"/></svg>',
    list: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1"/><path d="M3.5 4.5v4h4"/><path d="M12 8v4.6l3 1.8"/></svg>',
    close: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    check: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M5 12.5l4.2 4.2L19 7"/></svg>',
    alert: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 4.5l8.5 15h-17z"/><path d="M12 10v4M12 17h.01"/></svg>',
    stop: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="7" y="7" width="10" height="10" rx="2"/></svg>',
    mic: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0"/><path d="M12 17.5V21"/></svg>',
    play: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M7 5l12 7-12 7z"/></svg>'
  };

  /* ---------- أدوات صغيرة ---------- */

  function el(tag, cls, text) {
    var node = doc.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = String(text);
    return node;
  }

  function svg(name) {
    var span = doc.createElement("span");
    span.className = "ph-ab-ico";
    span.setAttribute("aria-hidden", "true");
    span.innerHTML = ICONS[name] || "";
    return span;
  }

  function get(k, fallback) {
    try {
      var v = root.localStorage.getItem(k);
      return v == null ? fallback : v;
    } catch (e) { return fallback; }
  }

  function set(k, v) {
    try { root.localStorage.setItem(k, v); } catch (e) {}
  }

  function fire(name, detail) {
    try { doc.dispatchEvent(new root.CustomEvent(name, { detail: detail || {} })); } catch (e) {}
  }

  function clock(ms) {
    var d = new Date(ms || Date.now());
    return ("0" + d.getHours()).slice(-2) + ":" + ("0" + d.getMinutes()).slice(-2);
  }

  function clip(text, max) {
    var t = String(text == null ? "" : text).replace(/\s+/g, " ").trim();
    return t.length > max ? t.slice(0, max) + "…" : t;
  }

  function vp() {
    var vv = root.visualViewport;
    var w = doc.documentElement.clientWidth || root.innerWidth || 360;
    var h = root.innerHeight || 640;
    // الكيبورد بيقصّر المساحة المتاحة — بنستخدم الطول الظاهر لو أصغر
    if (vv && vv.height && vv.height < h) h = vv.height;
    return { w: w, h: h };
  }

  // تطبيع عربي بسيط للمقارنة: تشكيل، همزات، تاء مربوطة، ياء
  function norm(text) {
    return String(text == null ? "" : text)
      .replace(/[\u064B-\u0652\u0670\u0640]/g, "")
      .replace(/[أإآٱ]/g, "ا")
      .replace(/ى/g, "ي")
      .replace(/ة/g, "ه")
      .replace(/[^\u0600-\u06FF0-9a-zA-Z\s]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();
  }

  /* ---------- الحالة ---------- */

  var state = {
    on: get(K_ON, "1") !== "0",
    view: get(K_VIEW, "orb") === "bar" ? "bar" : "orb",
    running: false,
    status: "idle",
    request: "",
    steps: [],
    result: "",
    note: "",
    ctrl: null,
    cancel: null,
    token: 0,
    mode: "task",
    micLive: false,
    session: { active: false, endsAt: 0, warned: false }
  };

  var orbWrap = null, orb = null, orbX = null, panel = null, toastEl = null, bar = null;
  var input = null, sendBtn = null, micBtn = null, hintLine = null;
  var chip = null, reqEl = null, bodyEl = null, footEl = null, stopBtn = null;
  var titleEl = null, composeEl = null, lastEl = null, modeBtn = null, powerBtn = null, leftEl = null;
  var idEl = null, idStateEl = null, idNameEl = null, meterEl = null, meterBars = [];
  var toastTimer = 0, drag = null, tick = 0;

  /* ---------- السجل ---------- */

  function readLog() {
    try {
      var list = JSON.parse(get(K_LOG, "[]"));
      return Array.isArray(list) ? list.slice(0, MAX_LOG) : [];
    } catch (e) { return []; }
  }

  function pushLog(entry) {
    var list = readLog();
    list.unshift({
      at: Date.now(),
      text: clip(entry.text, 90),
      status: entry.status || "done",
      note: clip(entry.note || "", 80)
    });
    set(K_LOG, JSON.stringify(list.slice(0, MAX_LOG)));
  }

  /* ---------- الدايرة ---------- */

  function savedPos() {
    try {
      var p = JSON.parse(get(K_POS, "null"));
      if (p && typeof p.x === "number" && typeof p.y === "number") return p;
    } catch (e) {}
    return null;
  }

  function clampPos(x, y) {
    var v = vp();
    var maxX = Math.max(EDGE, v.w - ORB - EDGE);
    var maxY = Math.max(EDGE, v.h - ORB - EDGE);
    return {
      x: Math.min(Math.max(EDGE, x), maxX),
      y: Math.min(Math.max(EDGE, y), maxY)
    };
  }

  function moveOrb(x, y, save) {
    if (!orbWrap) return;
    var p = clampPos(x, y);
    orbWrap.style.left = Math.round(p.x) + "px";
    orbWrap.style.top = Math.round(p.y) + "px";
    if (save) set(K_POS, JSON.stringify({ x: Math.round(p.x), y: Math.round(p.y) }));
  }

  function placeOrb() {
    if (!orbWrap) return;
    var v = vp();
    var p = savedPos();
    if (!p) {
      // الافتراضي تحت على الشمال — بعيد عن سايدبار البرامج اللي على اليمين
      p = { x: 16, y: v.h - ORB - 96 };
    }
    moveOrb(p.x, p.y, false);
  }

  function buildOrb() {
    orbWrap = el("div");
    orbWrap.id = "ph-orb-wrap";
    orbWrap.setAttribute("data-session", "0");

    orb = el("button", "ph-orb");
    orb.id = "ph-orb";
    orb.type = "button";
    orb.setAttribute("aria-label", "الإيجنت");
    orb.title = "الإيجنت — اسحبني لأي مكان";
    orb.appendChild(svg("agent"));
    orb.appendChild(el("span", "ph-orb__badge"));
    orb.setAttribute("data-on", state.on ? "1" : "0");
    orb.setAttribute("data-run", "0");

    orbX = el("button");
    orbX.id = "ph-orb-x";
    orbX.type = "button";
    orbX.setAttribute("aria-label", "إيقاف الإيجنت");
    orbX.title = "إيقاف الجلسة";
    orbX.appendChild(svg("close"));
    orbX.hidden = true;
    orbX.addEventListener("pointerdown", function (event) {
      if (event && event.stopPropagation) event.stopPropagation();
    });
    orbX.addEventListener("click", function (event) {
      if (event && event.stopPropagation) event.stopPropagation();
      endSession("x");
    });

    orb.addEventListener("pointerdown", function (event) {
      if (event.button != null && event.button !== 0) return;
      drag = {
        id: event.pointerId,
        sx: event.clientX,
        sy: event.clientY,
        ox: parseFloat(orbWrap.style.left) || 0,
        oy: parseFloat(orbWrap.style.top) || 0,
        moved: false
      };
      try { orb.setPointerCapture(event.pointerId); } catch (e) {}
      if (event.preventDefault) event.preventDefault();
    });

    orb.addEventListener("pointermove", function (event) {
      if (!drag || event.pointerId !== drag.id) return;
      var dx = event.clientX - drag.sx;
      var dy = event.clientY - drag.sy;
      if (!drag.moved && Math.abs(dx) + Math.abs(dy) > 6) drag.moved = true;
      if (!drag.moved) return;
      moveOrb(drag.ox + dx, drag.oy + dy, false);
      if (panel && !panel.hidden) placePanel();
    });

    orb.addEventListener("pointerup", function (event) {
      if (!drag || event.pointerId !== drag.id) return;
      var moved = drag.moved;
      drag = null;
      try { orb.releasePointerCapture(event.pointerId); } catch (e) {}
      if (moved) {
        var x = parseFloat(orbWrap.style.left) || 0;
        var y = parseFloat(orbWrap.style.top) || 0;
        moveOrb(x, y, true);
      } else {
        orbTap();
      }
    });

    orb.addEventListener("pointercancel", function () { drag = null; });

    // كيبورد / قارئ شاشة
    orb.addEventListener("click", function (event) {
      if (event && event.detail === 0) orbTap();
    });

    orbWrap.appendChild(orb);
    orbWrap.appendChild(orbX);
    doc.body.appendChild(orbWrap);
    placeOrb();
  }

  function orbTap() {
    if (!state.on) {
      toast("الإيجنت متوقف", { label: "تشغيل", run: function () { setOn(true); } });
      return;
    }
    if (!state.session.active) startSession();
    if (panel && !panel.hidden && state.mode === "task") { hidePanel(); return; }
    showPanel("task");
  }

  /* ---------- الجلسة (ساعة كحد أقصى) ---------- */

  function startSession() {
    if (state.session.active) return;
    state.session.active = true;
    state.session.endsAt = Date.now() + SESSION_MS;
    state.session.warned = false;
    if (orbWrap) orbWrap.setAttribute("data-session", "1");
    if (orbX) orbX.hidden = false;
    if (!tick) tick = setInterval(sessionTick, 20000);
    renderPanel();
    fire("ph:agentbar:session", { active: true, endsAt: state.session.endsAt });
  }

  function endSession(reason) {
    if (!state.session.active) { hidePanel(); return; }
    state.session.active = false;
    state.session.endsAt = 0;
    state.session.warned = false;
    if (tick) { clearInterval(tick); tick = 0; }
    if (orbWrap) orbWrap.setAttribute("data-session", "0");
    if (orbX) orbX.hidden = true;
    stop("session", true);
    hidePanel();
    if (state.micLive) stopMic();
    state.steps = [];
    state.result = "";
    state.note = "";
    state.request = "";
    setStatus("idle");
    renderPanel();
    if (reason === "time") toast("قفلت الجلسة لوحدها — دوس عليّ لو محتاجني", null);
    else if (reason === "x") toast("وقفت — دوس عليّ تاني لو محتاجني", null);
    fire("ph:agentbar:session", { active: false, reason: reason || "" });
  }

  function sessionLeft() {
    if (!state.session.active) return 0;
    return Math.max(0, state.session.endsAt - Date.now());
  }

  function sessionTick() {
    if (!state.session.active) return;
    var left = sessionLeft();
    if (left <= 0) { endSession("time"); return; }
    if (!state.session.warned && left <= SESSION_WARN_MS) {
      state.session.warned = true;
      toast("فاضل ٥ دقايق وأقفل الجلسة لوحدي", null);
    }
    renderLeft();
  }

  function renderLeft() {
    if (!leftEl) return;
    var left = sessionLeft();
    if (!state.session.active || left > 10 * 60 * 1000) {
      leftEl.hidden = true;
      leftEl.textContent = "";
      return;
    }
    var mins = Math.max(1, Math.round(left / 60000));
    leftEl.hidden = false;
    leftEl.textContent = mins + " د";
  }

  /* ---------- فقاعة صغيرة ---------- */

  function toast(text, action) {
    if (!toastEl) {
      toastEl = el("div");
      toastEl.id = "ph-ab-toast";
      toastEl.hidden = true;
      doc.body.appendChild(toastEl);
    }
    toastEl.textContent = "";
    toastEl.appendChild(el("span", null, text));
    if (action) {
      var btn = el("button", null, action.label);
      btn.type = "button";
      btn.addEventListener("click", function () {
        hideToast();
        if (typeof action.run === "function") action.run();
      });
      toastEl.appendChild(btn);
    }
    toastEl.hidden = false;
    placeToast();
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(hideToast, 4200);
  }

  function hideToast() {
    if (toastTimer) { clearTimeout(toastTimer); toastTimer = 0; }
    if (toastEl) toastEl.hidden = true;
  }

  function placeToast() {
    if (!toastEl || toastEl.hidden || !orbWrap) return;
    var v = vp();
    var r = orbWrap.getBoundingClientRect();
    var w = toastEl.offsetWidth || 200;
    var h = toastEl.offsetHeight || 40;
    var x = r.left + r.width / 2 - w / 2;
    var y = r.top - h - 10;
    if (y < 8) y = r.bottom + 10;
    x = Math.max(8, Math.min(v.w - w - 8, x));
    y = Math.max(8, Math.min(v.h - h - 8, y));
    toastEl.style.left = Math.round(x) + "px";
    toastEl.style.top = Math.round(y) + "px";
  }

  /* ---------- الشاشات: فتح وقفل حقيقي ---------- */

  var ALIASES = {
    stock: ["المخزون", "مخزون", "الاصناف", "صنف", "بضاعه"],
    invoices: ["الفواتير", "فاتوره", "فواتير", "بيع"],
    customers: ["العملاء", "عميل", "عملاء"],
    debts: ["الديون", "دين", "ديون"],
    expenses: ["المصاريف", "مصاريف", "مصروف"],
    installments: ["الاقساط", "اقساط", "تقسيط"],
    budget: ["الميزانيه", "ميزانيه"],
    digest: ["التقرير", "تقرير", "ملخص"],
    agent: ["الايجنت", "ايجنت"],
    agentcontrol: ["تحكم الايجنت", "التحكم"],
    providers: ["المزودين", "مزود", "المزود"],
    home: ["الرئيسيه", "الرئيسية", "البدايه"],
    ai: ["المحادثه", "الشات", "الدردشه"]
  };

  function screens() {
    var list = [];
    var seen = {};
    var nodes = doc.querySelectorAll("[data-open]");
    for (var i = 0; i < nodes.length; i++) {
      var id = nodes[i].getAttribute("data-open");
      if (!id || seen[id]) continue;
      var label = sectionTitle(id) || String(nodes[i].textContent || "").replace(/\s+/g, " ").trim();
      if (!label) continue;
      seen[id] = 1;
      list.push({ id: id, label: label, el: nodes[i] });
    }
    return list;
  }

  // اسم الشاشة الحقيقي من عنوان القسم، مش من نص الزرار
  function sectionTitle(id) {
    var sec = doc.querySelector('[data-section="' + id + '"]');
    if (!sec) return "";
    var head = sec.querySelector("h1, h2, .card-title, .home-hi");
    if (!head) return "";
    return String(head.textContent || "").replace(/\s+/g, " ").trim();
  }

  function clickScreen(id) {
    var node = doc.querySelector('[data-open="' + id + '"]');
    if (!node) return false;
    if (node.click) { node.click(); return true; }
    return false;
  }

  function findScreen(query) {
    var q = norm(query);
    if (!q) return null;
    var list = screens();
    var i;
    for (i = 0; i < list.length; i++) {
      if (norm(list[i].id) === q || norm(list[i].label) === q) return list[i];
    }
    for (i = 0; i < list.length; i++) {
      var label = norm(list[i].label);
      if (label && (label.indexOf(q) !== -1 || q.indexOf(label) !== -1)) return list[i];
    }
    var ids = Object.keys(ALIASES);
    for (i = 0; i < ids.length; i++) {
      var words = ALIASES[ids[i]];
      for (var j = 0; j < words.length; j++) {
        if (norm(words[j]) === q) {
          for (var k = 0; k < list.length; k++) if (list[k].id === ids[i]) return list[k];
          return { id: ids[i], label: query, el: null };
        }
      }
    }
    return null;
  }

  function openScreen(query) {
    var found = findScreen(query);
    if (!found) return null;
    if (found.el && found.el.click) found.el.click();
    else if (!clickScreen(found.id)) return null;
    return found;
  }

  function closeScreen() {
    if (clickScreen("home")) return true;
    if (clickScreen("ai")) return true;
    var home = doc.getElementById("home-btn");
    if (home && home.click) { home.click(); return true; }
    return false;
  }

  // أوامر التنقّل القصيرة بتتنفّذ على طول، من غير ما تستنى الإيجنت
  function tryLocal(text) {
    var raw = String(text || "").trim();
    if (raw.split(/\s+/).length > 4) return null;
    var t = norm(raw);
    var openRe = /^(افتح|افتحلي|روح|خدني|وديني|انتقل|اذهب|يلا)\s+/;
    var closeRe = /^(اقفل|اغلق|سكر|قفل|ارجع)\s*/;
    var m;

    if ((m = t.match(openRe))) {
      var rest = m[1] ? t.slice(m[0].length) : "";
      if (!rest || /(ال)?(ايجنت|لوحه|نافذه)/.test(rest)) return { text: "اللوحة مفتوحة", screen: null };
      var s = openScreen(rest);
      if (s) return { text: "فتحت شاشة " + s.label, screen: s };
      return null;
    }

    if ((m = t.match(closeRe))) {
      var rest2 = t.slice(m[0].length).trim();
      if (!rest2 || /(ال)?(ايجنت|لوحه|نافذه|الشات)/.test(rest2)) return { text: "قفلت اللوحة", screen: null, close: true };
      var s2 = findScreen(rest2);
      if (s2 && closeScreen()) return { text: "قفلت شاشة " + s2.label, screen: s2, close: true };
      return null;
    }
    return null;
  }

  /* ---------- اللوحة ---------- */

  function buildPanel() {
    panel = el("div");
    panel.id = "ph-ab-panel";
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-label", "الإيجنت");
    panel.setAttribute("data-view", state.view);
    panel.hidden = true;

    var head = el("div", "ph-ab-panel__head");

    powerBtn = el("button", "ph-ab-mini ph-ab-square");
    powerBtn.type = "button";
    powerBtn.setAttribute("aria-label", "مفتاح الإيجنت");
    powerBtn.title = "تشغيل / إيقاف الإيجنت";
    powerBtn.appendChild(svg("power"));
    powerBtn.addEventListener("click", function () { setOn(!state.on); });

    titleEl = el("span", "ph-ab-panel__title", "الإيجنت");
    chip = el("span", "ph-ab-chip");
    chip.setAttribute("data-s", "idle");
    chip.textContent = LABEL.idle;
    leftEl = el("span", "ph-ab-left");
    leftEl.hidden = true;

    stopBtn = el("button", "ph-ab-mini ph-ab-stop");
    stopBtn.type = "button";
    stopBtn.appendChild(svg("stop"));
    stopBtn.appendChild(el("span", null, "وقف"));
    stopBtn.addEventListener("click", function () { stop("stop"); });

    var close = el("button", "ph-ab-mini ph-ab-square");
    close.type = "button";
    close.setAttribute("aria-label", "قفل اللوحة");
    close.appendChild(svg("close"));
    close.addEventListener("click", hidePanel);

    head.appendChild(powerBtn);
    head.appendChild(titleEl);
    head.appendChild(chip);
    head.appendChild(leftEl);
    head.appendChild(el("span", "ph-ab-panel__spacer"));
    head.appendChild(stopBtn);
    head.appendChild(close);

    /* رأس الهوية: صورة الوكيل + اسمه + سطر حالة حي (واضح إنه AI) */
    idEl = el("div", "ph-ab-id");
    idEl.setAttribute("data-s", "idle");
    idEl.setAttribute("data-speak", "idle");
    var avatar = el("span", "ph-ab-avatar");
    avatar.appendChild(svg("agent"));
    idEl.appendChild(avatar);
    var idTxt = el("div", "ph-ab-id__txt");
    idNameEl = el("span", "ph-ab-id__name");
    idNameEl.appendChild(doc.createTextNode("الإيجنت"));
    var aiTag = el("span", "ph-ab-ai", "AI");
    aiTag.title = "مساعد ذكاء اصطناعي";
    idNameEl.appendChild(aiTag);
    idStateEl = el("span", "ph-ab-id__state", "واقف");
    idTxt.appendChild(idNameEl);
    idTxt.appendChild(idStateEl);
    idEl.appendChild(idTxt);

    meterEl = el("div", "ph-ab-meter");
    meterEl.setAttribute("aria-hidden", "true");
    meterBars = [];
    for (var mi = 0; mi < 5; mi++) {
      var barI = el("i");
      meterBars.push(barI);
      meterEl.appendChild(barI);
    }
    idEl.appendChild(meterEl);

    reqEl = el("div", "ph-ab-panel__req");
    reqEl.hidden = true;
    bodyEl = el("div", "ph-ab-panel__body");

    composeEl = el("form", "ph-ab-compose");
    composeEl.setAttribute("autocomplete", "off");
    input = el("input");
    input.type = "text";
    input.placeholder = "اطلب أي حاجة…";
    input.setAttribute("aria-label", "طلب للإيجنت");
    input.setAttribute("enterkeyhint", "send");

    micBtn = el("button", "ph-ab-mic");
    micBtn.type = "button";
    micBtn.setAttribute("aria-label", "اسمع");
    micBtn.title = "اسمع";
    micBtn.appendChild(svg("mic"));
    micBtn.addEventListener("click", toggleMic);

    sendBtn = el("button", "ph-ab-send");
    sendBtn.type = "submit";
    sendBtn.setAttribute("aria-label", "إرسال");
    sendBtn.appendChild(svg("send"));

    composeEl.appendChild(input);
    composeEl.appendChild(micBtn);
    composeEl.appendChild(sendBtn);
    composeEl.addEventListener("submit", function (event) {
      if (event && event.preventDefault) event.preventDefault();
      var text = input ? input.value : "";
      if (input) input.value = "";
      start(text);
    });

    hintLine = el("div", "ph-ab-hintline");
    hintLine.hidden = true;

    footEl = el("div", "ph-ab-panel__foot");
    var logLink = el("button", "ph-ab-link", "السجل");
    logLink.type = "button";
    logLink.addEventListener("click", function () { showLog(); });
    var agentLink = el("button", "ph-ab-link", "شاشة الإيجنت");
    agentLink.type = "button";
    agentLink.addEventListener("click", function () {
      openScreen("agent");
      hidePanel();
    });
    modeBtn = el("button", "ph-ab-mode");
    modeBtn.type = "button";
    modeBtn.addEventListener("click", function () {
      setView(state.view === "bar" ? "orb" : "bar");
    });
    footEl.appendChild(logLink);
    footEl.appendChild(agentLink);
    footEl.appendChild(modeBtn);

    panel.appendChild(head);
    panel.appendChild(idEl);
    panel.appendChild(reqEl);
    panel.appendChild(bodyEl);
    panel.appendChild(composeEl);
    panel.appendChild(hintLine);
    panel.appendChild(footEl);
    doc.body.appendChild(panel);

    doc.addEventListener("keydown", function (event) {
      if (event && event.key === "Escape" && panel && !panel.hidden) hidePanel();
    });

    doc.addEventListener("pointerdown", function (event) {
      if (!panel || panel.hidden) return;
      if (state.running) return;
      var t = event.target;
      if (panel.contains(t) || (orbWrap && orbWrap.contains(t))) return;
      hidePanel();
    }, true);
  }

  function placePanel() {
    if (!panel || panel.hidden) return;
    var v = vp();
    var pw = panel.offsetWidth || 320;
    var ph = panel.offsetHeight || 260;
    var x, y;

    if (state.view === "bar") {
      var b = doc.getElementById("ph-ab");
      var bt = b ? b.getBoundingClientRect().bottom : 0;
      x = (v.w - pw) / 2;
      y = bt + 8;
    } else {
      var r = orbWrap ? orbWrap.getBoundingClientRect() : null;
      if (!r) { x = 12; y = 12; }
      else {
        x = r.left + r.width / 2 - pw / 2;
        y = (r.top > v.h / 2) ? (r.top - ph - 12) : (r.bottom + 12);
      }
    }

    x = Math.max(8, Math.min(v.w - pw - 8, x));
    y = Math.max(8, Math.min(v.h - ph - 8, y));
    panel.style.left = Math.round(x) + "px";
    panel.style.top = Math.round(y) + "px";
  }

  /* ---------- الرسم ---------- */

  function setStatus(status) {
    state.status = status;
    if (chip) {
      chip.setAttribute("data-s", status);
      chip.textContent = LABEL[status] || LABEL.idle;
    }
    if (stopBtn) stopBtn.hidden = status !== "run";
    if (orb) orb.setAttribute("data-run", state.running ? "1" : "0");
    paintId();
  }

  function renderPanel() {
    if (!bodyEl) return;

    if (panel) panel.setAttribute("data-view", state.view);
    if (modeBtn) modeBtn.textContent = state.view === "bar" ? "اعرضه دايرة" : "اعرضه شريط";
    if (powerBtn) powerBtn.setAttribute("aria-pressed", state.on ? "true" : "false");
    renderLeft();

    if (state.mode === "log") { renderLog(); placePanel(); return; }

    if (titleEl) titleEl.textContent = "الإيجنت";
    if (chip) chip.hidden = false;
    if (footEl) footEl.hidden = false;
    if (composeEl) composeEl.hidden = state.view === "bar";

    if (state.request) {
      reqEl.hidden = false;
      reqEl.textContent = "";
      reqEl.appendChild(el("b", null, "الطلب: "));
      reqEl.appendChild(doc.createTextNode(clip(state.request, 200)));
    } else {
      reqEl.hidden = true;
    }

    bodyEl.textContent = "";

    if (state.steps && state.steps.length) {
      var list = el("ol", "ph-ab-steps");
      for (var i = 0; i < state.steps.length; i++) list.appendChild(stepNode(state.steps[i]));
      bodyEl.appendChild(list);
    }

    if (state.result) {
      var out = el("div", "ph-ab-out");
      out.textContent = state.result;
      bodyEl.appendChild(out);
    }

    if (state.note) {
      var note = el("div", "ph-ab-note");
      note.textContent = state.note;
      bodyEl.appendChild(note);
    }

    if (!state.steps.length && !state.result && !state.note) {
      var last = readLog()[0];
      if (last) {
        lastEl = el("div", "ph-ab-last");
        lastEl.textContent = "آخر رد: " + (last.note || last.text) + " · " + clock(last.at);
        bodyEl.appendChild(lastEl);
      } else {
        bodyEl.appendChild(el("div", "ph-ab-empty", "اكتب طلبك أو اتكلم — والنتيجة تظهر هنا."));
      }
    }

    placePanel();
    if (state.running && bodyEl) bodyEl.scrollTop = bodyEl.scrollHeight;
  }

  function stepNode(step) {
    var item = el("li", "ph-ab-step");
    item.setAttribute("data-s", step.status || "done");
    var dot = el("span", "ph-ab-step__dot");
    if (step.status === "done") dot.appendChild(svg("check"));
    else if (step.status === "fail") dot.appendChild(svg("alert"));
    item.appendChild(dot);
    var text = el("span", "ph-ab-step__text", step.title);
    if (step.detail) text.appendChild(el("span", "ph-ab-step__note", step.detail));
    item.appendChild(text);
    return item;
  }

  function renderLog() {
    if (!bodyEl) return;
    if (titleEl) titleEl.textContent = "آخر 20 حاجة";
    if (chip) chip.hidden = true;
    if (stopBtn) stopBtn.hidden = true;
    if (footEl) footEl.hidden = false;
    if (composeEl) composeEl.hidden = true;
    if (hintLine) hintLine.hidden = true;
    if (reqEl) reqEl.hidden = true;

    bodyEl.textContent = "";
    var entries = readLog();
    if (!entries.length) {
      bodyEl.appendChild(el("div", "ph-ab-empty", "لسه مفيش حاجة اتعملت من الإيجنت."));
      placePanel();
      return;
    }
    var list = el("ul", "ph-ab-log");
    for (var i = 0; i < entries.length; i++) {
      var item = el("li");
      item.appendChild(el("span", "ph-ab-log__time", clock(entries[i].at)));
      item.appendChild(el("span", "ph-ab-log__text", entries[i].text));
      var s = el("span", "ph-ab-log__s", LABEL[entries[i].status] || "");
      s.setAttribute("data-s", entries[i].status || "done");
      item.appendChild(s);
      list.appendChild(item);
    }
    bodyEl.appendChild(list);
    placePanel();
  }

  function showPanel(mode) {
    state.mode = mode || "task";
    if (!panel) return;
    // فتح اللوحة = بداية جلسة (الجلسة بتقفل لوحدها بعد ساعة)
    if (state.on && !state.session.active) startSession();
    panel.hidden = false;
    setStatus(state.status);
    renderPanel();
    placePanel();
    if (mode !== "log" && state.view === "orb" && input) {
      try { input.focus(); } catch (e) {}
    }
  }

  function showLog() { showPanel("log"); }

  function hidePanel() {
    if (panel) panel.hidden = true;
    if (state.micLive) stopMic();
  }

  /* ---------- الصوت ---------- */

  var SpeechRec = root.SpeechRecognition || root.webkitSpeechRecognition || null;
  var recog = null;

  function setupMic() {
    if (!micBtn) return;
    if (!SpeechRec) {
      micBtn.hidden = true;
      if (hintLine) {
        hintLine.hidden = false;
        hintLine.textContent = "الكتابة بس — المتصفح ده مش بيدعم الصوت.";
      }
    }
  }

  function stopMic() {
    state.micLive = false;
    if (micBtn) { micBtn.setAttribute("data-live", "0"); micBtn.setAttribute("data-level", "0"); }
    if (recog) { try { recog.stop(); } catch (e) {} }
    recog = null;
    stopAudio();
  }

  function toggleMic() {
    if (!SpeechRec) return;
    if (state.micLive) { stopMic(); return; }
    try {
      recog = new SpeechRec();
      recog.lang = "ar-EG";
      recog.continuous = false;
      recog.interimResults = false;
      recog.maxAlternatives = 1;
      recog.onstart = function () {
        state.micLive = true;
        if (micBtn) micBtn.setAttribute("data-live", "1");
        startAudio();
        paintId();
      };
      recog.onresult = function (event) {
        var text = "";
        for (var i = event.resultIndex || 0; i < event.results.length; i++) {
          text += event.results[i][0].transcript;
        }
        text = text.trim();
        if (text && input) {
          input.value = input.value ? (input.value.replace(/\s+$/, "") + " " + text) : text;
          try { input.focus(); } catch (e) {}
        }
      };
      recog.onerror = function () {
        state.micLive = false;
        if (micBtn) micBtn.setAttribute("data-live", "0");
        stopAudio();
        paintId();
      };
      recog.onend = function () {
        state.micLive = false;
        if (micBtn) micBtn.setAttribute("data-live", "0");
        stopAudio();
        paintId();
      };
      recog.start();
    } catch (e) {
      stopMic();
    }
  }

  /* ---------- مؤشر الصوت الحي ---------- */

  var au = {
    stream: null, ctx: null, analyser: null, buf: null, raf: 0,
    level: 0, lastLoud: 0, agent: false, dead: false, started: false
  };
  var DEAD_MS = 2000;
  var LOUD = 0.07;

  function audioCtor() {
    return root.AudioContext || root.webkitAudioContext || null;
  }

  function audioSupported() {
    return !!(root.navigator && root.navigator.mediaDevices &&
      typeof root.navigator.mediaDevices.getUserMedia === "function" && audioCtor());
  }

  function paintId() {
    if (!idEl) return;
    var txt, key;
    if (!state.on) { key = "off"; txt = "متوقف"; }
    else if (au.dead && state.micLive) { key = "warn"; txt = "الصوت مش واصل — اتأكد من المايك"; }
    else if (au.agent) { key = "speak"; txt = "بيتكلم"; }
    else if (au.level > LOUD) { key = "listen"; txt = "بيسمعك"; }
    else if (state.running || state.status === "run") { key = "think"; txt = "بيفكر"; }
    else { key = "idle"; txt = "واقف"; }

    if (idStateEl && idStateEl.textContent !== txt) idStateEl.textContent = txt;
    idEl.setAttribute("data-s", key);
    if (state.micLive && !au.agent) idEl.setAttribute("data-speak", "user");
    else if (au.agent) idEl.setAttribute("data-speak", "agent");
    else idEl.setAttribute("data-speak", "idle");
    if (meterEl) {
      meterEl.setAttribute("data-speak", au.agent ? "agent" : (au.level > LOUD ? "user" : "idle"));
      meterEl.style.setProperty("--lvl", (au.agent ? 0.55 : Math.min(1, au.level * 1.9)).toFixed(3));
    }
    if (micBtn && state.micLive) micBtn.setAttribute("data-level", au.level > LOUD ? "1" : "0");
  }

  function loopAudio() {
    if (!au.analyser) return;
    au.analyser.getByteTimeDomainData(au.buf);
    var sum = 0, n = au.buf.length;
    for (var i = 0; i < n; i++) {
      var d = (au.buf[i] - 128) / 128;
      sum += d * d;
    }
    var rms = Math.sqrt(sum / n);
    var now = Date.now();
    var lvl = Math.min(1, rms * 4.5);
    au.level = au.level * 0.55 + lvl * 0.45;
    if (au.level > LOUD) au.lastLoud = now;
    au.dead = state.micLive && (now - au.lastLoud) > DEAD_MS;
    paintId();
    au.raf = root.requestAnimationFrame ? root.requestAnimationFrame(loopAudio) : root.setTimeout(loopAudio, 60);
  }

  function startAudio() {
    if (au.stream) return;
    if (!audioSupported()) {
      au.dead = false;
      if (hintLine) { hintLine.hidden = false; hintLine.textContent = "المتصفح مش بيسمح بقراءة المايك — الكتابة شغالة."; }
      return;
    }
    root.navigator.mediaDevices.getUserMedia({ audio: true }).then(function (stream) {
      au.stream = stream;
      var Ctx = audioCtor();
      au.ctx = new Ctx();
      var src = au.ctx.createMediaStreamSource(stream);
      au.analyser = au.ctx.createAnalyser();
      au.analyser.fftSize = 512;
      au.analyser.smoothingTimeConstant = 0.7;
      src.connect(au.analyser);
      au.buf = new Uint8Array(au.analyser.fftSize);
      au.lastLoud = Date.now();
      au.started = true;
      if (au.ctx.state === "suspended") { try { au.ctx.resume(); } catch (e) {} }
      loopAudio();
    }).catch(function () {
      au.dead = true;
      paintId();
      if (hintLine) { hintLine.hidden = false; hintLine.textContent = "الصوت مش واصل — اتأكد من المايك."; }
    });
  }

  function stopAudio() {
    if (au.raf && root.cancelAnimationFrame) { try { root.cancelAnimationFrame(au.raf); } catch (e) {} }
    au.raf = 0;
    au.level = 0;
    au.dead = false;
    if (au.stream) {
      try { au.stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
      au.stream = null;
    }
    if (au.ctx) { try { au.ctx.close(); } catch (e) {} au.ctx = null; }
    au.analyser = null;
    au.started = false;
    paintId();
  }

  function watchSpeech() {
    var ss = root.speechSynthesis;
    if (!ss) return;
    var sync = function () {
      var speaking = !!(ss.speaking || ss.pending);
      if (speaking !== au.agent) { au.agent = speaking; paintId(); }
    };
    if (typeof ss.addEventListener === "function") {
      try { ss.addEventListener("start", sync); ss.addEventListener("end", sync); } catch (e) {}
    }
    root.setInterval(sync, 200);
    doc.addEventListener("ph:agent-speak", function (event) {
      au.agent = !!(event && event.detail && event.detail.on);
      paintId();
    });
  }

  /* ---------- الشريط الثابت (خيار) ---------- */

  function buildBar() {
    bar = el("div");
    bar.id = "ph-ab";
    bar.setAttribute("data-on", state.on ? "1" : "0");
    bar.hidden = state.view !== "bar";

    var row = el("div", "ph-ab__row");

    var power = el("button", "ph-ab__power");
    power.type = "button";
    power.setAttribute("role", "switch");
    power.setAttribute("aria-label", "مفتاح الإيجنت");
    power.title = "تشغيل / إيقاف الإيجنت";
    power.appendChild(svg("power"));
    power.addEventListener("click", function () { setOn(!state.on); });

    var form = el("form", "ph-ab__form");
    form.setAttribute("autocomplete", "off");
    var barInput = el("input", "ph-ab__input");
    barInput.type = "text";
    barInput.placeholder = "اطلب أي حاجة…";
    barInput.setAttribute("aria-label", "طلب للإيجنت");
    var barSend = el("button", "ph-ab__send");
    barSend.type = "submit";
    barSend.setAttribute("aria-label", "إرسال");
    barSend.appendChild(svg("send"));
    form.appendChild(barInput);
    form.appendChild(barSend);
    form.addEventListener("submit", function (event) {
      if (event && event.preventDefault) event.preventDefault();
      var text = barInput.value;
      barInput.value = "";
      start(text);
    });

    var logBtn = el("button", "ph-ab__icon");
    logBtn.type = "button";
    logBtn.setAttribute("aria-label", "آخر 20 حاجة");
    logBtn.title = "السجل";
    logBtn.appendChild(svg("list"));
    logBtn.addEventListener("click", showLog);

    row.appendChild(power);
    row.appendChild(form);
    row.appendChild(logBtn);

    var paused = el("div", "ph-ab__paused");
    paused.appendChild(el("span", "ph-ab__dot"));
    paused.appendChild(el("span", "ph-ab__pausedtext", "الإيجنت متوقف"));
    var resume = el("button", "ph-ab__resume");
    resume.type = "button";
    resume.appendChild(svg("play"));
    resume.appendChild(el("span", null, "تشغيل"));
    resume.addEventListener("click", function () { setOn(true); });
    paused.appendChild(resume);
    var log2 = el("button", "ph-ab__icon");
    log2.type = "button";
    log2.setAttribute("aria-label", "السجل");
    log2.appendChild(svg("list"));
    log2.addEventListener("click", showLog);
    paused.appendChild(log2);

    bar.appendChild(row);
    bar.appendChild(paused);
    doc.body.appendChild(bar);
  }

  function headerEl() {
    return doc.querySelector("header.topbar") ||
      doc.querySelector(".topbar") ||
      doc.querySelector("header.my-shell") ||
      doc.querySelector("header");
  }

  function layout() {
    if (!doc.body) return;
    var head = headerEl();
    var top = 0;
    if (head) {
      var rect = head.getBoundingClientRect ? head.getBoundingClientRect() : null;
      top = (rect && rect.height) || head.offsetHeight || 0;
    }
    var h = bar && !bar.hidden ? (bar.offsetHeight || 0) : 0;
    try {
      doc.documentElement.style.setProperty("--ph-ab-top", Math.round(top) + "px");
      if (h) doc.documentElement.style.setProperty("--ph-ab-h", Math.round(h) + "px");
    } catch (e) {}
    doc.body.classList.toggle("ph-ab-page", !!head);
    doc.body.classList.toggle("ph-ab-bar", state.view === "bar");
    placeOrb();
    placePanel();
    placeToast();
  }

  /* ---------- المفتاح الرئيسي والشكل ---------- */

  function setOn(on) {
    on = !!on;
    state.on = on;
    set(K_ON, on ? "1" : "0");
    root.PH = root.PH || {};
    root.PH.agentPaused = !on;
    if (orb) orb.setAttribute("data-on", on ? "1" : "0");
    if (bar) bar.setAttribute("data-on", on ? "1" : "0");
    if (!on) {
      endSession("off");
      fire("ph:stop-all", { by: "agentbar" });
      toast("الإيجنت متوقف", { label: "تشغيل", run: function () { setOn(true); } });
    }
    fire("ph:agentbar", { on: on });
    if (on && panel && !panel.hidden && input && state.view === "orb") {
      try { input.focus(); } catch (e) {}
    }
    layout();
  }

  function setView(view) {
    state.view = view === "bar" ? "bar" : "orb";
    set(K_VIEW, state.view);
    if (orbWrap) orbWrap.hidden = state.view !== "orb";
    if (bar) bar.hidden = state.view !== "bar";
    if (state.view === "orb") hidePanel();
    layout();
    renderPanel();
  }

  /* ---------- الإيجنت ---------- */

  function findRunner() {
    var PH = root.PH || {};
    if (PH.agent && typeof PH.agent.run === "function") {
      return function (text, opts) { return PH.agent.run(text, opts); };
    }
    if (typeof PH.agentExec === "function") {
      return function (text) { return PH.agentExec(text); };
    }
    return null;
  }

  function normStep(raw) {
    if (!raw || typeof raw !== "object") {
      return { id: "", title: String(raw == null ? "" : raw), status: "done", detail: "" };
    }
    var st = raw.status || raw.state || "";
    if (!st) st = raw.ok === false ? "fail" : raw.ok === true ? "done" : "done";
    if (/run|doing|start|pending|progress/i.test(st)) st = "run";
    else if (/fail|error|bad/i.test(st)) st = "fail";
    else if (/stop|cancel/i.test(st)) st = "stopped";
    else st = "done";
    return {
      id: String(raw.id || raw.stepId || raw.key || ""),
      title: String(raw.title || raw.label || raw.name || raw.step || "خطوة"),
      status: st,
      detail: String(raw.detail || raw.note || raw.desc || raw.message || "")
    };
  }

  // الخطوة الواحدة بتتبعت أكتر من مرة (بتبدأ وبعدين بتخلص) — بنحدّثها مش بنكرّرها
  function mergeStep(step) {
    for (var i = state.steps.length - 1; i >= 0; i--) {
      var old = state.steps[i];
      var sameId = step.id && old.id && step.id === old.id;
      var sameTitle = !step.id && !old.id && old.title === step.title;
      if (sameId || sameTitle) {
        old.status = step.status;
        if (step.detail) old.detail = step.detail;
        return;
      }
    }
    state.steps.push(step);
  }

  function normResult(res) {
    if (res == null) return { text: "", steps: [] };
    if (typeof res === "string") return { text: res, steps: [] };
    if (typeof res !== "object") return { text: String(res), steps: [] };
    var text = res.text || res.answer || res.output || res.message || res.result || "";
    var steps = res.steps || res.plan || [];
    return { text: String(text || ""), steps: Array.isArray(steps) ? steps : [] };
  }

  function start(text) {
    text = String(text == null ? "" : text).trim();
    if (!text) return;
    if (!state.on) setOn(true);
    if (!state.session.active) startSession();
    if (state.running) stop("replace", true);

    state.token += 1;
    var token = state.token;

    state.request = text;
    state.steps = [];
    state.result = "";
    state.note = "";
    state.running = true;
    state.mode = "task";
    setStatus("run");
    showPanel("task");

    // ١) تنقّل محلي فوري: «افتح المخزون» / «اقفل اللوحة»
    var local = tryLocal(text);
    if (local) {
      if (local.screen) {
        state.steps.push({ id: "", title: "فتحت شاشة " + local.screen.label, status: "done", detail: "" });
      } else if (local.close) {
        state.steps.push({ id: "", title: "قفلت اللوحة", status: "done", detail: "" });
      }
      finish(token, "done", local.text, "", []);
      return;
    }

    // ٢) الباقي للإيجنت
    var runner = findRunner();
    if (!runner) {
      state.running = false;
      setStatus("fail");
      state.note = "الإيجنت مش متاح";
      renderPanel();
      pushLog({ text: text, status: "fail", note: "الإيجنت مش متاح" });
      return;
    }

    state.ctrl = typeof root.AbortController === "function" ? new root.AbortController() : null;
    state.cancel = null;

    var opts = {
      text: text,
      request: text,
      signal: state.ctrl ? state.ctrl.signal : undefined,
      screens: screens().map(function (s) { return { id: s.id, label: s.label }; }),
      openScreen: function (id) { return !!openScreen(id); },
      closeScreen: closeScreen,
      onStep: function (step) {
        if (token !== state.token) return;
        mergeStep(normStep(step));
        renderPanel();
      }
    };

    var out;
    try {
      out = runner(text, opts);
    } catch (error) {
      finish(token, "fail", "", String((error && error.message) || error || "حصل خطأ"));
      return;
    }

    var promise = out;
    if (out && typeof out === "object" && typeof out.then !== "function") {
      if (typeof out.cancel === "function") state.cancel = out.cancel;
      promise = out.promise || out.done || out.result;
    } else if (out && typeof out.cancel === "function") {
      state.cancel = out.cancel;
    }

    if (!promise || typeof promise.then !== "function") {
      var sync = normResult(promise == null ? out : promise);
      finish(token, "done", sync.text, "", sync.steps);
      return;
    }

    promise.then(function (res) {
      if (token !== state.token) return;
      var norm = normResult(res);
      finish(token, "done", norm.text, "", norm.steps);
    }, function (error) {
      if (token !== state.token) return;
      var message = String((error && (error.message || error.error || error)) || "فشل");
      if (/abort|cancel|stop/i.test(message)) finish(token, "stopped", "", "اتوقف");
      else finish(token, "fail", "", message);
    });
  }

  function finish(token, status, text, note, steps) {
    if (token !== state.token) return;
    state.running = false;
    state.ctrl = null;
    state.cancel = null;
    if (text) state.result = text;
    if (note) state.note = note;
    if (steps && steps.length && !state.steps.length) {
      for (var i = 0; i < steps.length; i++) mergeStep(normStep(steps[i]));
    }
    for (var j = 0; j < state.steps.length; j++) {
      if (state.steps[j].status === "run") state.steps[j].status = status === "fail" ? "fail" : "done";
    }
    setStatus(status);
    renderPanel();
    if (bodyEl) bodyEl.scrollTop = bodyEl.scrollHeight;
    pushLog({ text: state.request, status: status, note: note || clip(state.result, 70) });
    fire("ph:agentbar:result", { status: status, text: state.result });
  }

  function stop(reason, quiet) {
    if (!state.running) return;
    state.token += 1;
    if (state.ctrl && typeof state.ctrl.abort === "function") {
      try { state.ctrl.abort(); } catch (e) {}
    }
    if (typeof state.cancel === "function") {
      try { state.cancel(); } catch (e) {}
    }
    state.running = false;
    state.ctrl = null;
    state.cancel = null;
    for (var i = 0; i < state.steps.length; i++) {
      if (state.steps[i].status === "run") state.steps[i].status = "done";
    }
    setStatus("stopped");
    state.note = reason === "off" ? "اتوقف لأن الإيجنت اتقفل" : "اتوقف بأمرك";
    if (quiet) return;
    renderPanel();
    pushLog({ text: state.request, status: "stopped", note: state.note });
  }

  /* ---------- تحميل الستايل ---------- */

  function injectCss() {
    var critical = doc.createElement("style");
    critical.setAttribute("data-ph-ab", "critical");
    critical.textContent =
      "#ph-orb-wrap{position:fixed;z-index:1400;width:52px;height:52px}" +
      "#ph-ab{position:fixed;top:var(--ph-ab-top,0px);left:0;right:0;z-index:1390}" +
      "#ph-ab-panel{position:fixed;z-index:1401;left:12px;top:12px}";
    doc.head.appendChild(critical);

    var href = CSS_HREF;
    try {
      var me = doc.currentScript || doc.querySelector('script[src*="assets/"][src$=".js"], script[src*="assets/"]');
      if (me && me.src) href = me.src.replace(/[^/]*$/, "") + CSS_HREF;
    } catch (e) {}
    var link = doc.createElement("link");
    link.rel = "stylesheet";
    link.href = href;
    link.addEventListener("load", layout);
    doc.head.appendChild(link);
  }

  /* ---------- التشغيل ---------- */

  function boot() {
    if (!doc.body) {
      doc.addEventListener("DOMContentLoaded", boot);
      return;
    }
    if (doc.getElementById("ph-orb-wrap") || doc.getElementById("ph-ab")) return;

    injectCss();
    buildOrb();
    buildPanel();
    buildBar();
    setupMic();
    watchSpeech();
    setStatus("idle");
    setView(state.view);
    renderPanel();
    layout();

    root.addEventListener("resize", layout);
    root.addEventListener("load", layout);
    if (root.visualViewport) {
      root.visualViewport.addEventListener("resize", layout);
      root.visualViewport.addEventListener("scroll", layout);
    }
    doc.addEventListener("core:section", layout);
    if (typeof root.ResizeObserver === "function") {
      try {
        var ro = new root.ResizeObserver(layout);
        var head = headerEl();
        if (head) ro.observe(head);
      } catch (e) {}
    }
    setTimeout(layout, 80);
    setTimeout(layout, 400);
  }

  root.PH = root.PH || {};
  root.PH.agentBar = {
    isOn: function () { return state.on; },
    setOn: setOn,
    run: start,
    stop: stop,
    open: showPanel,
    close: hidePanel,
    log: readLog,
    setView: setView,
    view: function () { return state.view; },
    session: function () { return { active: state.session.active, endsAt: state.session.endsAt, left: sessionLeft() }; },
    startSession: startSession,
    endSession: endSession,
    screens: function () { return screens().map(function (s) { return { id: s.id, label: s.label }; }); },
    openScreen: openScreen,
    closeScreen: closeScreen,
    meter: function () {
      return { level: Math.round(au.level * 100) / 100, agent: au.agent, dead: au.dead, live: state.micLive, state: idStateEl ? idStateEl.textContent : "" };
    }
  };

  try {
    boot();
  } catch (e) {
    // أي مشكلة هنا مينفعش توقف اللوحة
  }
})(typeof window !== "undefined" ? window : this, typeof document !== "undefined" ? document : null);
/* ============================================================
   الإيجنت العائم — assets/agentbar.js
   ------------------------------------------------------------
   دايرة صغيرة عائمة (52px) فوق كل شاشات اللوحة، بتتحرك بالسحب
   وبتفتكر مكانها. جانبها علامة «×» بتقفل الجلسة فورًا.

   • دوس على الدايرة → تبدأ جلسة وتفتح لوحة صغيرة:
       خانة كتابة + مايك (ar-EG) + آخر رد + زرار وقف.
   • الجلسة مش دائمة: بتقفل لوحدها بعد ساعة كحد أقصى، وبعد تحذير
     بسيط قبل النهاية. «×» بيقفلها في أي لحظة ويرجّع الدايرة هادية.
   • مقفول (المفتاح الرئيسي) → الدايرة رمادية، والدوس يقول «الإيجنت متوقف».
   • «افتح المخزون» / «اقفل اللوحة» بتنفّذ تنقّل حقيقي على طول من غير
     ما تستنى الإيجنت. الإيجنت نفسه يقدر يستخدم PH.agentBar.screens()
     و PH.agentBar.openScreen(id) / closeScreen().
   • الشريط الثابت تحت الهيدر باقي كخيار: PH.agentBar.setView("bar").

   العقد مع محرّك الإيجنت (مش بنلمس assets/agent.js):
     window.PH.agent.run(text, opts) → Promise | { promise, cancel }
       opts = { text, signal, onStep(step) }
       step = { id?, title, status: "run" | "done" | "fail", detail }
       نتيجة = نص، أو { text, steps: [step…] }
     لو PH.agent.run مش موجود: بنجرّب PH.agentExec، وإلا «الإيجنت مش متاح».

   الهرمية:
     • الإيقاف من الإيجنت = كل حاجة تقف: بنلغي التشغيل، وبنبعت
       "ph:stop-all"، وبنحط PH.agentPaused = true.
     • الإيقاف من البرنامج (مفتاح أداة أو قسم) = الإيجنت شغال عادي.
     أي أداة عايزة تحترم المفتاح تسمع "ph:agentbar" (detail.on).

   كل النصوص بتتحط بـ textContent — مفيش innerHTML غير للأيقونات الثابتة.
   ============================================================ */

(function (root, doc) {
  "use strict";

  if (!root || !doc) return;
  if (root.top !== root.self) return;
  if (root.__phAgentBarInit) return;
  root.__phAgentBarInit = true;

  var K_ON = "ph.agentbar.on";
  var K_LOG = "ph.agentbar.log.v1";
  var K_VIEW = "ph.agentbar.view";
  var K_POS = "ph.agentbar.pos.v1";

  var MAX_LOG = 20;
  var ORB = 52;
  var EDGE = 10;
  var CSS_HREF = "agentbar.css";

  var SESSION_MS = 60 * 60 * 1000;      // ساعة كحد أقصى
  var SESSION_WARN_MS = 5 * 60 * 1000;  // تحذير قبل النهاية

  var LABEL = { idle: "جاهز", run: "بيكتب", done: "خلص", fail: "فشل", stopped: "اتوقف" };

  var ICONS = {
    agent: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="4" y="7" width="16" height="12" rx="3"/><path d="M12 3v4"/><path d="M8.5 12h.01M15.5 12h.01"/><path d="M9.5 16h5"/></svg>',
    power: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 3.5v8"/><path d="M7.2 6.6a7.5 7.5 0 1 0 9.6 0"/></svg>',
    send: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4.5 12.5l15-8-5.6 15-2.9-6.2z"/><path d="M11 13.3l4.2-4.2"/></svg>',
    list: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1"/><path d="M3.5 4.5v4h4"/><path d="M12 8v4.6l3 1.8"/></svg>',
    close: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    check: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M5 12.5l4.2 4.2L19 7"/></svg>',
    alert: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 4.5l8.5 15h-17z"/><path d="M12 10v4M12 17h.01"/></svg>',
    stop: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="7" y="7" width="10" height="10" rx="2"/></svg>',
    mic: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0"/><path d="M12 17.5V21"/></svg>',
    play: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M7 5l12 7-12 7z"/></svg>'
  };

  /* ---------- أدوات صغيرة ---------- */

  function el(tag, cls, text) {
    var node = doc.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = String(text);
    return node;
  }

  function svg(name) {
    var span = doc.createElement("span");
    span.className = "ph-ab-ico";
    span.setAttribute("aria-hidden", "true");
    span.innerHTML = ICONS[name] || "";
    return span;
  }

  function get(k, fallback) {
    try {
      var v = root.localStorage.getItem(k);
      return v == null ? fallback : v;
    } catch (e) { return fallback; }
  }

  function set(k, v) {
    try { root.localStorage.setItem(k, v); } catch (e) {}
  }

  function fire(name, detail) {
    try { doc.dispatchEvent(new root.CustomEvent(name, { detail: detail || {} })); } catch (e) {}
  }

  function clock(ms) {
    var d = new Date(ms || Date.now());
    return ("0" + d.getHours()).slice(-2) + ":" + ("0" + d.getMinutes()).slice(-2);
  }

  function clip(text, max) {
    var t = String(text == null ? "" : text).replace(/\s+/g, " ").trim();
    return t.length > max ? t.slice(0, max) + "…" : t;
  }

  function vp() {
    var vv = root.visualViewport;
    var w = doc.documentElement.clientWidth || root.innerWidth || 360;
    var h = root.innerHeight || 640;
    // الكيبورد بيقصّر المساحة المتاحة — بنستخدم الطول الظاهر لو أصغر
    if (vv && vv.height && vv.height < h) h = vv.height;
    return { w: w, h: h };
  }

  // تطبيع عربي بسيط للمقارنة: تشكيل، همزات، تاء مربوطة، ياء
  function norm(text) {
    return String(text == null ? "" : text)
      .replace(/[\u064B-\u0652\u0670\u0640]/g, "")
      .replace(/[أإآٱ]/g, "ا")
      .replace(/ى/g, "ي")
      .replace(/ة/g, "ه")
      .replace(/[^\u0600-\u06FF0-9a-zA-Z\s]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();
  }

  /* ---------- الحالة ---------- */

  var state = {
    on: get(K_ON, "1") !== "0",
    view: get(K_VIEW, "orb") === "bar" ? "bar" : "orb",
    running: false,
    status: "idle",
    request: "",
    steps: [],
    result: "",
    note: "",
    ctrl: null,
    cancel: null,
    token: 0,
    mode: "task",
    micLive: false,
    session: { active: false, endsAt: 0, warned: false }
  };

  var orbWrap = null, orb = null, orbX = null, panel = null, toastEl = null, bar = null;
  var input = null, sendBtn = null, micBtn = null, hintLine = null;
  var chip = null, reqEl = null, bodyEl = null, footEl = null, stopBtn = null;
  var titleEl = null, composeEl = null, lastEl = null, modeBtn = null, powerBtn = null, leftEl = null;
  var toastTimer = 0, drag = null, tick = 0;

  /* ---------- السجل ---------- */

  function readLog() {
    try {
      var list = JSON.parse(get(K_LOG, "[]"));
      return Array.isArray(list) ? list.slice(0, MAX_LOG) : [];
    } catch (e) { return []; }
  }

  function pushLog(entry) {
    var list = readLog();
    list.unshift({
      at: Date.now(),
      text: clip(entry.text, 90),
      status: entry.status || "done",
      note: clip(entry.note || "", 80)
    });
    set(K_LOG, JSON.stringify(list.slice(0, MAX_LOG)));
  }

  /* ---------- الدايرة ---------- */

  function savedPos() {
    try {
      var p = JSON.parse(get(K_POS, "null"));
      if (p && typeof p.x === "number" && typeof p.y === "number") return p;
    } catch (e) {}
    return null;
  }

  function clampPos(x, y) {
    var v = vp();
    var maxX = Math.max(EDGE, v.w - ORB - EDGE);
    var maxY = Math.max(EDGE, v.h - ORB - EDGE);
    return {
      x: Math.min(Math.max(EDGE, x), maxX),
      y: Math.min(Math.max(EDGE, y), maxY)
    };
  }

  function moveOrb(x, y, save) {
    if (!orbWrap) return;
    var p = clampPos(x, y);
    orbWrap.style.left = Math.round(p.x) + "px";
    orbWrap.style.top = Math.round(p.y) + "px";
    if (save) set(K_POS, JSON.stringify({ x: Math.round(p.x), y: Math.round(p.y) }));
  }

  function placeOrb() {
    if (!orbWrap) return;
    var v = vp();
    var p = savedPos();
    if (!p) {
      // لو فيه سايدبار على اليمين (زي البرامج في اللوحة) الدايرة تقف قبله
      var side = doc.querySelector(".pside") || doc.querySelector("aside.side");
      var sw = 0;
      if (side) {
        var r = side.getBoundingClientRect ? side.getBoundingClientRect() : null;
        if (r && r.width > 40 && r.width < v.w * 0.5 && r.left > v.w * 0.4) sw = r.width;
      }
      p = { x: v.w - sw - ORB - 16, y: v.h - ORB - 96 };
    }
    moveOrb(p.x, p.y, false);
  }

  function buildOrb() {
    orbWrap = el("div");
    orbWrap.id = "ph-orb-wrap";
    orbWrap.setAttribute("data-session", "0");

    orb = el("button", "ph-orb");
    orb.id = "ph-orb";
    orb.type = "button";
    orb.setAttribute("aria-label", "الإيجنت");
    orb.title = "الإيجنت — اسحبني لأي مكان";
    orb.appendChild(svg("agent"));
    orb.appendChild(el("span", "ph-orb__badge"));
    orb.setAttribute("data-on", state.on ? "1" : "0");
    orb.setAttribute("data-run", "0");

    orbX = el("button");
    orbX.id = "ph-orb-x";
    orbX.type = "button";
    orbX.setAttribute("aria-label", "إيقاف الإيجنت");
    orbX.title = "إيقاف الجلسة";
    orbX.appendChild(svg("close"));
    orbX.hidden = true;
    orbX.addEventListener("pointerdown", function (event) {
      if (event && event.stopPropagation) event.stopPropagation();
    });
    orbX.addEventListener("click", function (event) {
      if (event && event.stopPropagation) event.stopPropagation();
      endSession("x");
    });

    orb.addEventListener("pointerdown", function (event) {
      if (event.button != null && event.button !== 0) return;
      drag = {
        id: event.pointerId,
        sx: event.clientX,
        sy: event.clientY,
        ox: parseFloat(orbWrap.style.left) || 0,
        oy: parseFloat(orbWrap.style.top) || 0,
        moved: false
      };
      try { orb.setPointerCapture(event.pointerId); } catch (e) {}
      if (event.preventDefault) event.preventDefault();
    });

    orb.addEventListener("pointermove", function (event) {
      if (!drag || event.pointerId !== drag.id) return;
      var dx = event.clientX - drag.sx;
      var dy = event.clientY - drag.sy;
      if (!drag.moved && Math.abs(dx) + Math.abs(dy) > 6) drag.moved = true;
      if (!drag.moved) return;
      moveOrb(drag.ox + dx, drag.oy + dy, false);
      if (panel && !panel.hidden) placePanel();
    });

    orb.addEventListener("pointerup", function (event) {
      if (!drag || event.pointerId !== drag.id) return;
      var moved = drag.moved;
      drag = null;
      try { orb.releasePointerCapture(event.pointerId); } catch (e) {}
      if (moved) {
        var x = parseFloat(orbWrap.style.left) || 0;
        var y = parseFloat(orbWrap.style.top) || 0;
        moveOrb(x, y, true);
      } else {
        orbTap();
      }
    });

    orb.addEventListener("pointercancel", function () { drag = null; });

    // كيبورد / قارئ شاشة
    orb.addEventListener("click", function (event) {
      if (event && event.detail === 0) orbTap();
    });

    orbWrap.appendChild(orb);
    orbWrap.appendChild(orbX);
    doc.body.appendChild(orbWrap);
    placeOrb();
  }

  function orbTap() {
    if (!state.on) {
      toast("الإيجنت متوقف", { label: "تشغيل", run: function () { setOn(true); } });
      return;
    }
    if (!state.session.active) startSession();
    if (panel && !panel.hidden && state.mode === "task") { hidePanel(); return; }
    showPanel("task");
  }

  /* ---------- الجلسة (ساعة كحد أقصى) ---------- */

  function startSession() {
    if (state.session.active) return;
    state.session.active = true;
    state.session.endsAt = Date.now() + SESSION_MS;
    state.session.warned = false;
    if (orbWrap) orbWrap.setAttribute("data-session", "1");
    if (orbX) orbX.hidden = false;
    if (!tick) tick = setInterval(sessionTick, 20000);
    renderPanel();
    fire("ph:agentbar:session", { active: true, endsAt: state.session.endsAt });
  }

  function endSession(reason) {
    if (!state.session.active) { hidePanel(); return; }
    state.session.active = false;
    state.session.endsAt = 0;
    state.session.warned = false;
    if (tick) { clearInterval(tick); tick = 0; }
    if (orbWrap) orbWrap.setAttribute("data-session", "0");
    if (orbX) orbX.hidden = true;
    stop("session", true);
    hidePanel();
    if (state.micLive) stopMic();
    state.steps = [];
    state.result = "";
    state.note = "";
    state.request = "";
    setStatus("idle");
    renderPanel();
    if (reason === "time") toast("قفلت الجلسة لوحدها — دوس عليّ لو محتاجني", null);
    else if (reason === "x") toast("وقفت — دوس عليّ تاني لو محتاجني", null);
    fire("ph:agentbar:session", { active: false, reason: reason || "" });
  }

  function sessionLeft() {
    if (!state.session.active) return 0;
    return Math.max(0, state.session.endsAt - Date.now());
  }

  function sessionTick() {
    if (!state.session.active) return;
    var left = sessionLeft();
    if (left <= 0) { endSession("time"); return; }
    if (!state.session.warned && left <= SESSION_WARN_MS) {
      state.session.warned = true;
      toast("فاضل ٥ دقايق وأقفل الجلسة لوحدي", null);
    }
    renderLeft();
  }

  function renderLeft() {
    if (!leftEl) return;
    var left = sessionLeft();
    if (!state.session.active || left > 10 * 60 * 1000) {
      leftEl.hidden = true;
      leftEl.textContent = "";
      return;
    }
    var mins = Math.max(1, Math.round(left / 60000));
    leftEl.hidden = false;
    leftEl.textContent = mins + " د";
  }

  /* ---------- فقاعة صغيرة ---------- */

  function toast(text, action) {
    if (!toastEl) {
      toastEl = el("div");
      toastEl.id = "ph-ab-toast";
      toastEl.hidden = true;
      doc.body.appendChild(toastEl);
    }
    toastEl.textContent = "";
    toastEl.appendChild(el("span", null, text));
    if (action) {
      var btn = el("button", null, action.label);
      btn.type = "button";
      btn.addEventListener("click", function () {
        hideToast();
        if (typeof action.run === "function") action.run();
      });
      toastEl.appendChild(btn);
    }
    toastEl.hidden = false;
    placeToast();
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(hideToast, 4200);
  }

  function hideToast() {
    if (toastTimer) { clearTimeout(toastTimer); toastTimer = 0; }
    if (toastEl) toastEl.hidden = true;
  }

  function placeToast() {
    if (!toastEl || toastEl.hidden || !orbWrap) return;
    var v = vp();
    var r = orbWrap.getBoundingClientRect();
    var w = toastEl.offsetWidth || 200;
    var h = toastEl.offsetHeight || 40;
    var x = r.left + r.width / 2 - w / 2;
    var y = r.top - h - 10;
    if (y < 8) y = r.bottom + 10;
    x = Math.max(8, Math.min(v.w - w - 8, x));
    y = Math.max(8, Math.min(v.h - h - 8, y));
    toastEl.style.left = Math.round(x) + "px";
    toastEl.style.top = Math.round(y) + "px";
  }

  /* ---------- الشاشات: فتح وقفل حقيقي ---------- */

  var ALIASES = {
    stock: ["المخزون", "مخزون", "الاصناف", "صنف", "بضاعه"],
    invoices: ["الفواتير", "فاتوره", "فواتير", "بيع"],
    customers: ["العملاء", "عميل", "عملاء"],
    debts: ["الديون", "دين", "ديون"],
    expenses: ["المصاريف", "مصاريف", "مصروف"],
    installments: ["الاقساط", "اقساط", "تقسيط"],
    budget: ["الميزانيه", "ميزانيه"],
    digest: ["التقرير", "تقرير", "ملخص"],
    agent: ["الايجنت", "ايجنت"],
    agentcontrol: ["تحكم الايجنت", "التحكم"],
    providers: ["المزودين", "مزود", "المزود"],
    home: ["الرئيسيه", "الرئيسية", "البدايه"],
    ai: ["المحادثه", "الشات", "الدردشه"]
  };

  function screens() {
    var list = [];
    var seen = {};
    var nodes = doc.querySelectorAll("[data-open]");
    for (var i = 0; i < nodes.length; i++) {
      var id = nodes[i].getAttribute("data-open");
      if (!id || seen[id]) continue;
      var label = sectionTitle(id) || String(nodes[i].textContent || "").replace(/\s+/g, " ").trim();
      if (!label) continue;
      seen[id] = 1;
      list.push({ id: id, label: label, el: nodes[i] });
    }
    return list;
  }

  // اسم الشاشة الحقيقي من عنوان القسم، مش من نص الزرار
  function sectionTitle(id) {
    var sec = doc.querySelector('[data-section="' + id + '"]');
    if (!sec) return "";
    var head = sec.querySelector("h1, h2, .card-title, .home-hi");
    if (!head) return "";
    return String(head.textContent || "").replace(/\s+/g, " ").trim();
  }

  function clickScreen(id) {
    var node = doc.querySelector('[data-open="' + id + '"]');
    if (!node) return false;
    if (node.click) { node.click(); return true; }
    return false;
  }

  function findScreen(query) {
    var q = norm(query);
    if (!q) return null;
    var list = screens();
    var i;
    for (i = 0; i < list.length; i++) {
      if (norm(list[i].id) === q || norm(list[i].label) === q) return list[i];
    }
    for (i = 0; i < list.length; i++) {
      var label = norm(list[i].label);
      if (label && (label.indexOf(q) !== -1 || q.indexOf(label) !== -1)) return list[i];
    }
    var ids = Object.keys(ALIASES);
    for (i = 0; i < ids.length; i++) {
      var words = ALIASES[ids[i]];
      for (var j = 0; j < words.length; j++) {
        if (norm(words[j]) === q) {
          for (var k = 0; k < list.length; k++) if (list[k].id === ids[i]) return list[k];
          return { id: ids[i], label: query, el: null };
        }
      }
    }
    return null;
  }

  function openScreen(query) {
    var found = findScreen(query);
    if (!found) return null;
    if (found.el && found.el.click) found.el.click();
    else if (!clickScreen(found.id)) return null;
    return found;
  }

  function closeScreen() {
    if (clickScreen("home")) return true;
    if (clickScreen("ai")) return true;
    var home = doc.getElementById("home-btn");
    if (home && home.click) { home.click(); return true; }
    return false;
  }

  // أوامر التنقّل القصيرة بتتنفّذ على طول، من غير ما تستنى الإيجنت
  function tryLocal(text) {
    var raw = String(text || "").trim();
    if (raw.split(/\s+/).length > 4) return null;
    var t = norm(raw);
    var openRe = /^(افتح|افتحلي|روح|خدني|وديني|انتقل|اذهب|يلا)\s+/;
    var closeRe = /^(اقفل|اغلق|سكر|قفل|ارجع)\s*/;
    var m;

    if ((m = t.match(openRe))) {
      var rest = m[1] ? t.slice(m[0].length) : "";
      if (!rest || /(ال)?(ايجنت|لوحه|نافذه)/.test(rest)) return { text: "اللوحة مفتوحة", screen: null };
      var s = openScreen(rest);
      if (s) return { text: "فتحت شاشة " + s.label, screen: s };
      return null;
    }

    if ((m = t.match(closeRe))) {
      var rest2 = t.slice(m[0].length).trim();
      if (!rest2 || /(ال)?(ايجنت|لوحه|نافذه|الشات)/.test(rest2)) return { text: "قفلت اللوحة", screen: null, close: true };
      var s2 = findScreen(rest2);
      if (s2 && closeScreen()) return { text: "قفلت شاشة " + s2.label, screen: s2, close: true };
      return null;
    }
    return null;
  }

  /* ---------- اللوحة ---------- */

  function buildPanel() {
    panel = el("div");
    panel.id = "ph-ab-panel";
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-label", "الإيجنت");
    panel.setAttribute("data-view", state.view);
    panel.hidden = true;

    var head = el("div", "ph-ab-panel__head");

    powerBtn = el("button", "ph-ab-mini ph-ab-square");
    powerBtn.type = "button";
    powerBtn.setAttribute("aria-label", "مفتاح الإيجنت");
    powerBtn.title = "تشغيل / إيقاف الإيجنت";
    powerBtn.appendChild(svg("power"));
    powerBtn.addEventListener("click", function () { setOn(!state.on); });

    titleEl = el("span", "ph-ab-panel__title", "الإيجنت");
    chip = el("span", "ph-ab-chip");
    chip.setAttribute("data-s", "idle");
    chip.textContent = LABEL.idle;
    leftEl = el("span", "ph-ab-left");
    leftEl.hidden = true;

    stopBtn = el("button", "ph-ab-mini ph-ab-stop");
    stopBtn.type = "button";
    stopBtn.appendChild(svg("stop"));
    stopBtn.appendChild(el("span", null, "وقف"));
    stopBtn.addEventListener("click", function () { stop("stop"); });

    var close = el("button", "ph-ab-mini ph-ab-square");
    close.type = "button";
    close.setAttribute("aria-label", "قفل اللوحة");
    close.appendChild(svg("close"));
    close.addEventListener("click", hidePanel);

    head.appendChild(powerBtn);
    head.appendChild(titleEl);
    head.appendChild(chip);
    head.appendChild(leftEl);
    head.appendChild(el("span", "ph-ab-panel__spacer"));
    head.appendChild(stopBtn);
    head.appendChild(close);

    reqEl = el("div", "ph-ab-panel__req");
    reqEl.hidden = true;
    bodyEl = el("div", "ph-ab-panel__body");

    composeEl = el("form", "ph-ab-compose");
    composeEl.setAttribute("autocomplete", "off");
    input = el("input");
    input.type = "text";
    input.placeholder = "اطلب أي حاجة…";
    input.setAttribute("aria-label", "طلب للإيجنت");
    input.setAttribute("enterkeyhint", "send");

    micBtn = el("button", "ph-ab-mic");
    micBtn.type = "button";
    micBtn.setAttribute("aria-label", "اسمع");
    micBtn.title = "اسمع";
    micBtn.appendChild(svg("mic"));
    micBtn.addEventListener("click", toggleMic);

    sendBtn = el("button", "ph-ab-send");
    sendBtn.type = "submit";
    sendBtn.setAttribute("aria-label", "إرسال");
    sendBtn.appendChild(svg("send"));

    composeEl.appendChild(input);
    composeEl.appendChild(micBtn);
    composeEl.appendChild(sendBtn);
    composeEl.addEventListener("submit", function (event) {
      if (event && event.preventDefault) event.preventDefault();
      var text = input ? input.value : "";
      if (input) input.value = "";
      start(text);
    });

    hintLine = el("div", "ph-ab-hintline");
    hintLine.hidden = true;

    footEl = el("div", "ph-ab-panel__foot");
    var logLink = el("button", "ph-ab-link", "السجل");
    logLink.type = "button";
    logLink.addEventListener("click", function () { showLog(); });
    var agentLink = el("button", "ph-ab-link", "شاشة الإيجنت");
    agentLink.type = "button";
    agentLink.addEventListener("click", function () {
      openScreen("agent");
      hidePanel();
    });
    modeBtn = el("button", "ph-ab-mode");
    modeBtn.type = "button";
    modeBtn.addEventListener("click", function () {
      setView(state.view === "bar" ? "orb" : "bar");
    });
    footEl.appendChild(logLink);
    footEl.appendChild(agentLink);
    footEl.appendChild(modeBtn);

    panel.appendChild(head);
    panel.appendChild(reqEl);
    panel.appendChild(bodyEl);
    panel.appendChild(composeEl);
    panel.appendChild(hintLine);
    panel.appendChild(footEl);
    doc.body.appendChild(panel);

    doc.addEventListener("keydown", function (event) {
      if (event && event.key === "Escape" && panel && !panel.hidden) hidePanel();
    });

    doc.addEventListener("pointerdown", function (event) {
      if (!panel || panel.hidden) return;
      if (state.running) return;
      var t = event.target;
      if (panel.contains(t) || (orbWrap && orbWrap.contains(t))) return;
      hidePanel();
    }, true);
  }

  function placePanel() {
    if (!panel || panel.hidden) return;
    var v = vp();
    var pw = panel.offsetWidth || 320;
    var ph = panel.offsetHeight || 260;
    var x, y;

    if (state.view === "bar") {
      var b = doc.getElementById("ph-ab");
      var bt = b ? b.getBoundingClientRect().bottom : 0;
      x = (v.w - pw) / 2;
      y = bt + 8;
    } else {
      var r = orbWrap ? orbWrap.getBoundingClientRect() : null;
      if (!r) { x = 12; y = 12; }
      else {
        x = r.left + r.width / 2 - pw / 2;
        y = (r.top > v.h / 2) ? (r.top - ph - 12) : (r.bottom + 12);
      }
    }

    x = Math.max(8, Math.min(v.w - pw - 8, x));
    y = Math.max(8, Math.min(v.h - ph - 8, y));
    panel.style.left = Math.round(x) + "px";
    panel.style.top = Math.round(y) + "px";
  }

  /* ---------- الرسم ---------- */

  function setStatus(status) {
    state.status = status;
    if (chip) {
      chip.setAttribute("data-s", status);
      chip.textContent = LABEL[status] || LABEL.idle;
    }
    if (stopBtn) stopBtn.hidden = status !== "run";
    if (orb) orb.setAttribute("data-run", state.running ? "1" : "0");
  }

  function renderPanel() {
    if (!bodyEl) return;

    if (panel) panel.setAttribute("data-view", state.view);
    if (modeBtn) modeBtn.textContent = state.view === "bar" ? "اعرضه دايرة" : "اعرضه شريط";
    if (powerBtn) powerBtn.setAttribute("aria-pressed", state.on ? "true" : "false");
    renderLeft();

    if (state.mode === "log") { renderLog(); placePanel(); return; }

    if (titleEl) titleEl.textContent = "الإيجنت";
    if (chip) chip.hidden = false;
    if (footEl) footEl.hidden = false;
    if (composeEl) composeEl.hidden = state.view === "bar";

    if (state.request) {
      reqEl.hidden = false;
      reqEl.textContent = "";
      reqEl.appendChild(el("b", null, "الطلب: "));
      reqEl.appendChild(doc.createTextNode(clip(state.request, 200)));
    } else {
      reqEl.hidden = true;
    }

    bodyEl.textContent = "";

    if (state.steps && state.steps.length) {
      var list = el("ol", "ph-ab-steps");
      for (var i = 0; i < state.steps.length; i++) list.appendChild(stepNode(state.steps[i]));
      bodyEl.appendChild(list);
    }

    if (state.result) {
      var out = el("div", "ph-ab-out");
      out.textContent = state.result;
      bodyEl.appendChild(out);
    }

    if (state.note) {
      var note = el("div", "ph-ab-note");
      note.textContent = state.note;
      bodyEl.appendChild(note);
    }

    if (!state.steps.length && !state.result && !state.note) {
      var last = readLog()[0];
      if (last) {
        lastEl = el("div", "ph-ab-last");
        lastEl.textContent = "آخر رد: " + (last.note || last.text) + " · " + clock(last.at);
        bodyEl.appendChild(lastEl);
      } else {
        bodyEl.appendChild(el("div", "ph-ab-empty", "اكتب طلبك أو اتكلم — والنتيجة تظهر هنا."));
      }
    }

    placePanel();
    if (state.running && bodyEl) bodyEl.scrollTop = bodyEl.scrollHeight;
  }

  function stepNode(step) {
    var item = el("li", "ph-ab-step");
    item.setAttribute("data-s", step.status || "done");
    var dot = el("span", "ph-ab-step__dot");
    if (step.status === "done") dot.appendChild(svg("check"));
    else if (step.status === "fail") dot.appendChild(svg("alert"));
    item.appendChild(dot);
    var text = el("span", "ph-ab-step__text", step.title);
    if (step.detail) text.appendChild(el("span", "ph-ab-step__note", step.detail));
    item.appendChild(text);
    return item;
  }

  function renderLog() {
    if (!bodyEl) return;
    if (titleEl) titleEl.textContent = "آخر 20 حاجة";
    if (chip) chip.hidden = true;
    if (stopBtn) stopBtn.hidden = true;
    if (footEl) footEl.hidden = false;
    if (composeEl) composeEl.hidden = true;
    if (hintLine) hintLine.hidden = true;
    if (reqEl) reqEl.hidden = true;

    bodyEl.textContent = "";
    var entries = readLog();
    if (!entries.length) {
      bodyEl.appendChild(el("div", "ph-ab-empty", "لسه مفيش حاجة اتعملت من الإيجنت."));
      placePanel();
      return;
    }
    var list = el("ul", "ph-ab-log");
    for (var i = 0; i < entries.length; i++) {
      var item = el("li");
      item.appendChild(el("span", "ph-ab-log__time", clock(entries[i].at)));
      item.appendChild(el("span", "ph-ab-log__text", entries[i].text));
      var s = el("span", "ph-ab-log__s", LABEL[entries[i].status] || "");
      s.setAttribute("data-s", entries[i].status || "done");
      item.appendChild(s);
      list.appendChild(item);
    }
    bodyEl.appendChild(list);
    placePanel();
  }

  function showPanel(mode) {
    state.mode = mode || "task";
    if (!panel) return;
    // فتح اللوحة = بداية جلسة (الجلسة بتقفل لوحدها بعد ساعة)
    if (state.on && !state.session.active) startSession();
    panel.hidden = false;
    setStatus(state.status);
    renderPanel();
    placePanel();
    if (mode !== "log" && state.view === "orb" && input) {
      try { input.focus(); } catch (e) {}
    }
  }

  function showLog() { showPanel("log"); }

  function hidePanel() {
    if (panel) panel.hidden = true;
    if (state.micLive) stopMic();
  }

  /* ---------- الصوت ---------- */

  var SpeechRec = root.SpeechRecognition || root.webkitSpeechRecognition || null;
  var recog = null;

  function setupMic() {
    if (!micBtn) return;
    if (!SpeechRec) {
      micBtn.hidden = true;
      if (hintLine) {
        hintLine.hidden = false;
        hintLine.textContent = "الكتابة بس — المتصفح ده مش بيدعم الصوت.";
      }
    }
  }

  function stopMic() {
    state.micLive = false;
    if (micBtn) micBtn.setAttribute("data-live", "0");
    if (recog) { try { recog.stop(); } catch (e) {} }
    recog = null;
  }

  function toggleMic() {
    if (!SpeechRec) return;
    if (state.micLive) { stopMic(); return; }
    try {
      recog = new SpeechRec();
      recog.lang = "ar-EG";
      recog.continuous = false;
      recog.interimResults = false;
      recog.maxAlternatives = 1;
      recog.onstart = function () {
        state.micLive = true;
        if (micBtn) micBtn.setAttribute("data-live", "1");
      };
      recog.onresult = function (event) {
        var text = "";
        for (var i = event.resultIndex || 0; i < event.results.length; i++) {
          text += event.results[i][0].transcript;
        }
        text = text.trim();
        if (text && input) {
          input.value = input.value ? (input.value.replace(/\s+$/, "") + " " + text) : text;
          try { input.focus(); } catch (e) {}
        }
      };
      recog.onerror = function () {
        state.micLive = false;
        if (micBtn) micBtn.setAttribute("data-live", "0");
      };
      recog.onend = function () {
        state.micLive = false;
        if (micBtn) micBtn.setAttribute("data-live", "0");
      };
      recog.start();
    } catch (e) {
      stopMic();
    }
  }

  /* ---------- الشريط الثابت (خيار) ---------- */

  function buildBar() {
    bar = el("div");
    bar.id = "ph-ab";
    bar.setAttribute("data-on", state.on ? "1" : "0");
    bar.hidden = state.view !== "bar";

    var row = el("div", "ph-ab__row");

    var power = el("button", "ph-ab__power");
    power.type = "button";
    power.setAttribute("role", "switch");
    power.setAttribute("aria-label", "مفتاح الإيجنت");
    power.title = "تشغيل / إيقاف الإيجنت";
    power.appendChild(svg("power"));
    power.addEventListener("click", function () { setOn(!state.on); });

    var form = el("form", "ph-ab__form");
    form.setAttribute("autocomplete", "off");
    var barInput = el("input", "ph-ab__input");
    barInput.type = "text";
    barInput.placeholder = "اطلب أي حاجة…";
    barInput.setAttribute("aria-label", "طلب للإيجنت");
    var barSend = el("button", "ph-ab__send");
    barSend.type = "submit";
    barSend.setAttribute("aria-label", "إرسال");
    barSend.appendChild(svg("send"));
    form.appendChild(barInput);
    form.appendChild(barSend);
    form.addEventListener("submit", function (event) {
      if (event && event.preventDefault) event.preventDefault();
      var text = barInput.value;
      barInput.value = "";
      start(text);
    });

    var logBtn = el("button", "ph-ab__icon");
    logBtn.type = "button";
    logBtn.setAttribute("aria-label", "آخر 20 حاجة");
    logBtn.title = "السجل";
    logBtn.appendChild(svg("list"));
    logBtn.addEventListener("click", showLog);

    row.appendChild(power);
    row.appendChild(form);
    row.appendChild(logBtn);

    var paused = el("div", "ph-ab__paused");
    paused.appendChild(el("span", "ph-ab__dot"));
    paused.appendChild(el("span", "ph-ab__pausedtext", "الإيجنت متوقف"));
    var resume = el("button", "ph-ab__resume");
    resume.type = "button";
    resume.appendChild(svg("play"));
    resume.appendChild(el("span", null, "تشغيل"));
    resume.addEventListener("click", function () { setOn(true); });
    paused.appendChild(resume);
    var log2 = el("button", "ph-ab__icon");
    log2.type = "button";
    log2.setAttribute("aria-label", "السجل");
    log2.appendChild(svg("list"));
    log2.addEventListener("click", showLog);
    paused.appendChild(log2);

    bar.appendChild(row);
    bar.appendChild(paused);
    doc.body.appendChild(bar);
  }

  function headerEl() {
    return doc.querySelector("header.topbar") ||
      doc.querySelector(".topbar") ||
      doc.querySelector("header.my-shell") ||
      doc.querySelector("header");
  }

  function layout() {
    if (!doc.body) return;
    var head = headerEl();
    var top = 0;
    if (head) {
      var rect = head.getBoundingClientRect ? head.getBoundingClientRect() : null;
      top = (rect && rect.height) || head.offsetHeight || 0;
    }
    var h = bar && !bar.hidden ? (bar.offsetHeight || 0) : 0;
    try {
      doc.documentElement.style.setProperty("--ph-ab-top", Math.round(top) + "px");
      if (h) doc.documentElement.style.setProperty("--ph-ab-h", Math.round(h) + "px");
    } catch (e) {}
    doc.body.classList.toggle("ph-ab-page", !!head);
    doc.body.classList.toggle("ph-ab-bar", state.view === "bar");
    placeOrb();
    placePanel();
    placeToast();
  }

  /* ---------- المفتاح الرئيسي والشكل ---------- */

  function setOn(on) {
    on = !!on;
    state.on = on;
    set(K_ON, on ? "1" : "0");
    root.PH = root.PH || {};
    root.PH.agentPaused = !on;
    if (orb) orb.setAttribute("data-on", on ? "1" : "0");
    if (bar) bar.setAttribute("data-on", on ? "1" : "0");
    if (!on) {
      endSession("off");
      fire("ph:stop-all", { by: "agentbar" });
      toast("الإيجنت متوقف", { label: "تشغيل", run: function () { setOn(true); } });
    }
    fire("ph:agentbar", { on: on });
    if (on && panel && !panel.hidden && input && state.view === "orb") {
      try { input.focus(); } catch (e) {}
    }
    layout();
  }

  function setView(view) {
    state.view = view === "bar" ? "bar" : "orb";
    set(K_VIEW, state.view);
    if (orbWrap) orbWrap.hidden = state.view !== "orb";
    if (bar) bar.hidden = state.view !== "bar";
    if (state.view === "orb") hidePanel();
    layout();
    renderPanel();
  }

  /* ---------- الإيجنت ---------- */

  function findRunner() {
    var PH = root.PH || {};
    if (PH.agent && typeof PH.agent.run === "function") {
      return function (text, opts) { return PH.agent.run(text, opts); };
    }
    if (typeof PH.agentExec === "function") {
      return function (text) { return PH.agentExec(text); };
    }
    return null;
  }

  function normStep(raw) {
    if (!raw || typeof raw !== "object") {
      return { id: "", title: String(raw == null ? "" : raw), status: "done", detail: "" };
    }
    var st = raw.status || raw.state || "";
    if (!st) st = raw.ok === false ? "fail" : raw.ok === true ? "done" : "done";
    if (/run|doing|start|pending|progress/i.test(st)) st = "run";
    else if (/fail|error|bad/i.test(st)) st = "fail";
    else if (/stop|cancel/i.test(st)) st = "stopped";
    else st = "done";
    return {
      id: String(raw.id || raw.stepId || raw.key || ""),
      title: String(raw.title || raw.label || raw.name || raw.step || "خطوة"),
      status: st,
      detail: String(raw.detail || raw.note || raw.desc || raw.message || "")
    };
  }

  // الخطوة الواحدة بتتبعت أكتر من مرة (بتبدأ وبعدين بتخلص) — بنحدّثها مش بنكرّرها
  function mergeStep(step) {
    for (var i = state.steps.length - 1; i >= 0; i--) {
      var old = state.steps[i];
      var sameId = step.id && old.id && step.id === old.id;
      var sameTitle = !step.id && !old.id && old.title === step.title;
      if (sameId || sameTitle) {
        old.status = step.status;
        if (step.detail) old.detail = step.detail;
        return;
      }
    }
    state.steps.push(step);
  }

  function normResult(res) {
    if (res == null) return { text: "", steps: [] };
    if (typeof res === "string") return { text: res, steps: [] };
    if (typeof res !== "object") return { text: String(res), steps: [] };
    var text = res.text || res.answer || res.output || res.message || res.result || "";
    var steps = res.steps || res.plan || [];
    return { text: String(text || ""), steps: Array.isArray(steps) ? steps : [] };
  }

  function start(text) {
    text = String(text == null ? "" : text).trim();
    if (!text) return;
    if (!state.on) setOn(true);
    if (!state.session.active) startSession();
    if (state.running) stop("replace", true);

    state.token += 1;
    var token = state.token;

    state.request = text;
    state.steps = [];
    state.result = "";
    state.note = "";
    state.running = true;
    state.mode = "task";
    setStatus("run");
    showPanel("task");

    // ١) تنقّل محلي فوري: «افتح المخزون» / «اقفل اللوحة»
    var local = tryLocal(text);
    if (local) {
      if (local.screen) {
        state.steps.push({ id: "", title: "فتحت شاشة " + local.screen.label, status: "done", detail: "" });
      } else if (local.close) {
        state.steps.push({ id: "", title: "قفلت اللوحة", status: "done", detail: "" });
      }
      finish(token, "done", local.text, "", []);
      return;
    }

    // ٢) الباقي للإيجنت
    var runner = findRunner();
    if (!runner) {
      state.running = false;
      setStatus("fail");
      state.note = "الإيجنت مش متاح";
      renderPanel();
      pushLog({ text: text, status: "fail", note: "الإيجنت مش متاح" });
      return;
    }

    state.ctrl = typeof root.AbortController === "function" ? new root.AbortController() : null;
    state.cancel = null;

    var opts = {
      text: text,
      request: text,
      signal: state.ctrl ? state.ctrl.signal : undefined,
      screens: screens().map(function (s) { return { id: s.id, label: s.label }; }),
      openScreen: function (id) { return !!openScreen(id); },
      closeScreen: closeScreen,
      onStep: function (step) {
        if (token !== state.token) return;
        mergeStep(normStep(step));
        renderPanel();
      }
    };

    var out;
    try {
      out = runner(text, opts);
    } catch (error) {
      finish(token, "fail", "", String((error && error.message) || error || "حصل خطأ"));
      return;
    }

    var promise = out;
    if (out && typeof out === "object" && typeof out.then !== "function") {
      if (typeof out.cancel === "function") state.cancel = out.cancel;
      promise = out.promise || out.done || out.result;
    } else if (out && typeof out.cancel === "function") {
      state.cancel = out.cancel;
    }

    if (!promise || typeof promise.then !== "function") {
      var sync = normResult(promise == null ? out : promise);
      finish(token, "done", sync.text, "", sync.steps);
      return;
    }

    promise.then(function (res) {
      if (token !== state.token) return;
      var norm = normResult(res);
      finish(token, "done", norm.text, "", norm.steps);
    }, function (error) {
      if (token !== state.token) return;
      var message = String((error && (error.message || error.error || error)) || "فشل");
      if (/abort|cancel|stop/i.test(message)) finish(token, "stopped", "", "اتوقف");
      else finish(token, "fail", "", message);
    });
  }

  function finish(token, status, text, note, steps) {
    if (token !== state.token) return;
    state.running = false;
    state.ctrl = null;
    state.cancel = null;
    if (text) state.result = text;
    if (note) state.note = note;
    if (steps && steps.length && !state.steps.length) {
      for (var i = 0; i < steps.length; i++) mergeStep(normStep(steps[i]));
    }
    for (var j = 0; j < state.steps.length; j++) {
      if (state.steps[j].status === "run") state.steps[j].status = status === "fail" ? "fail" : "done";
    }
    setStatus(status);
    renderPanel();
    if (bodyEl) bodyEl.scrollTop = bodyEl.scrollHeight;
    pushLog({ text: state.request, status: status, note: note || clip(state.result, 70) });
    fire("ph:agentbar:result", { status: status, text: state.result });
  }

  function stop(reason, quiet) {
    if (!state.running) return;
    state.token += 1;
    if (state.ctrl && typeof state.ctrl.abort === "function") {
      try { state.ctrl.abort(); } catch (e) {}
    }
    if (typeof state.cancel === "function") {
      try { state.cancel(); } catch (e) {}
    }
    state.running = false;
    state.ctrl = null;
    state.cancel = null;
    for (var i = 0; i < state.steps.length; i++) {
      if (state.steps[i].status === "run") state.steps[i].status = "done";
    }
    setStatus("stopped");
    state.note = reason === "off" ? "اتوقف لأن الإيجنت اتقفل" : "اتوقف بأمرك";
    if (quiet) return;
    renderPanel();
    pushLog({ text: state.request, status: "stopped", note: state.note });
  }

  /* ---------- تحميل الستايل ---------- */

  function injectCss() {
    var critical = doc.createElement("style");
    critical.setAttribute("data-ph-ab", "critical");
    critical.textContent =
      "#ph-orb-wrap{position:fixed;z-index:1400;width:52px;height:52px}" +
      "#ph-ab{position:fixed;top:var(--ph-ab-top,0px);left:0;right:0;z-index:1390}" +
      "#ph-ab-panel{position:fixed;z-index:1401;left:12px;top:12px}";
    doc.head.appendChild(critical);

    var href = CSS_HREF;
    try {
      var me = doc.currentScript || doc.querySelector('script[src*="assets/"][src$=".js"], script[src*="assets/"]');
      if (me && me.src) href = me.src.replace(/[^/]*$/, "") + CSS_HREF;
    } catch (e) {}
    var link = doc.createElement("link");
    link.rel = "stylesheet";
    link.href = href;
    link.addEventListener("load", layout);
    doc.head.appendChild(link);
  }

  /* ---------- التشغيل ---------- */

  function boot() {
    if (!doc.body) {
      doc.addEventListener("DOMContentLoaded", boot);
      return;
    }
    if (doc.getElementById("ph-orb-wrap") || doc.getElementById("ph-ab")) return;

    injectCss();
    buildOrb();
    buildPanel();
    buildBar();
    setupMic();
    setStatus("idle");
    setView(state.view);
    renderPanel();
    layout();

    root.addEventListener("resize", layout);
    root.addEventListener("load", layout);
    if (root.visualViewport) {
      root.visualViewport.addEventListener("resize", layout);
      root.visualViewport.addEventListener("scroll", layout);
    }
    doc.addEventListener("core:section", layout);
    if (typeof root.ResizeObserver === "function") {
      try {
        var ro = new root.ResizeObserver(layout);
        var head = headerEl();
        if (head) ro.observe(head);
      } catch (e) {}
    }
    setTimeout(layout, 80);
    setTimeout(layout, 400);
  }

  root.PH = root.PH || {};
  root.PH.agentBar = {
    isOn: function () { return state.on; },
    setOn: setOn,
    run: start,
    stop: stop,
    open: showPanel,
    close: hidePanel,
    log: readLog,
    setView: setView,
    view: function () { return state.view; },
    session: function () { return { active: state.session.active, endsAt: state.session.endsAt, left: sessionLeft() }; },
    startSession: startSession,
    endSession: endSession,
    screens: function () { return screens().map(function (s) { return { id: s.id, label: s.label }; }); },
    openScreen: openScreen,
    closeScreen: closeScreen
  };

  try {
    boot();
  } catch (e) {
    // أي مشكلة هنا مينفعش توقف اللوحة
  }
})(typeof window !== "undefined" ? window : this, typeof document !== "undefined" ? document : null);
