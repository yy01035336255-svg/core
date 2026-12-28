/* قناة أوامر الوصولية — جانب المتصفح (المالك) فقط.
   الأوامر بتتكتب في Firestore على حساب المالك، والتابلت بيسحبها من الـWorker بسر الجهاز.
   السر عمره ما بيوصل للمتصفح: الخزنة بتحفظ بصمته بس على الجهاز، والـWorker هو اللي بيتحقق منه. */
(function () {
  "use strict";

  var COL_CMDS = "a11y_commands";
  var COL_DEV = "a11y_devices";

  var ACTIONS = [
    { id: "read_screen", label: "اقرأ الشاشة", needs: "confirm" },
    { id: "tap", label: "اضغط عنصر", needs: "confirm" },
    { id: "type", label: "اكتب نص", needs: "confirm" },
    { id: "open_app", label: "افتح تطبيق", needs: "allow" },
    { id: "back", label: "رجوع", needs: "none" }
  ];

  var STATUS = {
    pending: { text: "في الانتظار", color: "#A16207" },
    taken: { text: "وصل للجهاز", color: "#1D4ED8" },
    done: { text: "خلص", color: "#15171A" },
    error: { text: "فشل", color: "#B91C1C" },
    canceled: { text: "ملغي", color: "#64748B" }
  };

  function fb() { return (window.YC && window.YC.fb) || null; }
  function ready() { return !!(fb() && fb().ready && fb().ready()); }

  function newId() {
    return "cmd-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
  }

  function actionLabel(id) {
    for (var i = 0; i < ACTIONS.length; i++) if (ACTIONS[i].id === id) return ACTIONS[i].label;
    return id || "";
  }

  function clock(iso) {
    if (!iso) return "";
    try {
      var d = new Date(iso);
      return d.toLocaleString("en-GB", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" });
    } catch (e) { return ""; }
  }

  /* ---------- العمليات على Firestore ---------- */

  async function create(action, payload, deviceId) {
    if (!ready()) throw new Error("محتاج تسجيل دخول الأول");
    var id = newId();
    var u = null;
    try { u = await fb().user(); } catch (e) {}
    var row = {
      id: id,
      action: action,
      payload: payload || {},
      device_id: deviceId || "any",
      status: "pending",
      created_at: new Date().toISOString(),
      created_by: (u && u.uid) || "owner"
    };
    await fb().setDoc(COL_CMDS, id, row);
    return row;
  }

  async function listRecent(max) {
    if (!ready()) return [];
    var rows = [];
    try { rows = await fb().list(COL_CMDS, max || 40); } catch (e) { return []; }
    rows.sort(function (a, b) { return String(b.created_at || "").localeCompare(String(a.created_at || "")); });
    return rows;
  }

  async function cancel(id) {
    if (!ready()) return false;
    return fb().setDoc(COL_CMDS, id, { status: "canceled", canceled_at: new Date().toISOString() });
  }

  async function devices() {
    if (!ready()) return [];
    try { return await fb().list(COL_DEV, 20); } catch (e) { return []; }
  }

  /* ---------- الواجهة ---------- */

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function chip(status) {
    var s = STATUS[status] || { text: status || "—", color: "#94A3B8" };
    var c = el("span", "aq-chip", s.text);
    c.style.cssText = "font-size:11px;padding:2px 8px;border-radius:999px;border:1px solid " + s.color +
      ";color:" + s.color + ";white-space:nowrap";
    return c;
  }

  function mount(host) {
    if (!host) return;
    host.innerHTML = "";

    var state = { action: "read_screen", device: "any", rows: [], devs: [], note: "" };

    var form = el("div");
    form.style.cssText = "display:grid;gap:8px";

    var row1 = el("div");
    row1.style.cssText = "display:flex;gap:8px;flex-wrap:wrap;align-items:center";

    var sel = el("select");
    sel.style.cssText = "flex:1 1 140px;padding:9px 10px;border-radius:10px;background:#FFFAEB;color:#15171A;border:1px solid #F0E6CC;font-size:13px";
    ACTIONS.forEach(function (a) {
      var o = el("option", null, a.label);
      o.value = a.id;
      sel.appendChild(o);
    });
    row1.appendChild(sel);

    var devSel = el("select");
    devSel.style.cssText = sel.style.cssText;
    var oAny = el("option", null, "أي جهاز");
    oAny.value = "any";
    devSel.appendChild(oAny);
    row1.appendChild(devSel);

    form.appendChild(row1);

    var input = el("textarea");
    input.rows = 2;
    input.placeholder = "تفاصيل الأمر: نص للكتابة، أو اسم الحزمة، أو وصف العنصر المطلوب ضغطه";
    input.style.cssText = "width:100%;padding:10px;border-radius:10px;background:#FFFAEB;color:#15171A;border:1px solid #F0E6CC;font-size:13px;resize:vertical";
    form.appendChild(input);

    var appIn = el("input");
    appIn.type = "text";
    appIn.placeholder = "اسم الحزمة (اختياري) — مثال: com.whatsapp";
    appIn.style.cssText = "width:100%;padding:9px 10px;border-radius:10px;background:#FFFAEB;color:#15171A;border:1px solid #F0E6CC;font-size:13px;direction:ltr;text-align:left";
    form.appendChild(appIn);

    var row2 = el("div");
    row2.style.cssText = "display:flex;gap:8px;align-items:center;flex-wrap:wrap";
    var send = el("button", null, "أرسل الأمر للجهاز");
    send.type = "button";
    send.style.cssText = "padding:10px 16px;border-radius:10px;background:#15171A;color:#fff;border:0;font-weight:700;font-size:13.5px;cursor:pointer";
    row2.appendChild(send);

    var refresh = el("button", null, "تحديث");
    refresh.type = "button";
    refresh.style.cssText = "padding:10px 14px;border-radius:10px;background:#FFF6D6;color:#15171A;border:1px solid #F0E6CC;font-size:13px;cursor:pointer";
    row2.appendChild(refresh);

    var msg = el("span", null, "");
    msg.style.cssText = "font-size:12px;color:#5C6470";
    row2.appendChild(msg);
    form.appendChild(row2);

    host.appendChild(form);

    var hint = el("p", null, "السر بيتحفظ على التابلت بس. المتصفح مبيشوفوش ولا بيبعته — الـWorker هو اللي بيتحقق منه.");
    hint.style.cssText = "font-size:11.5px;color:#5C6470;margin:8px 0 0";
    host.appendChild(hint);

    var devHead = el("div");
    devHead.style.cssText = "display:flex;align-items:center;gap:8px;margin:16px 0 6px";
    var devTitle = el("div", null, "الأجهزة والصلاحيات");
    devTitle.style.cssText = "font-size:13.5px;font-weight:700;color:#15171A";
    devHead.appendChild(devTitle);
    host.appendChild(devHead);

    var devNote = el("p", null, "«اسمح بالتنفيذ» لازم يتفتح، أو التطبيق المسؤول لازم يكون في قائمة التطبيقات المسموحة — من غيرهم السيرفر مش هيسلّم أوامر قراءة الشاشة والضغط والكتابة.");
    devNote.style.cssText = "margin:0 0 8px;font-size:11.5px;color:#5C6470;line-height:1.7";
    host.appendChild(devNote);

    var devBox = el("div");
    devBox.style.cssText = "display:grid;gap:8px";
    host.appendChild(devBox);

    var list = el("div");
    list.style.cssText = "margin-top:10px;display:grid;gap:6px";
    host.appendChild(list);

    function drawDevices() {
      devBox.innerHTML = "";
      if (!state.devs.length) {
        var e = el("p", null, ready() ? "مفيش جهاز مسجّل لسه — افتح التطبيق على التليفون واقبله." : "سجّل الدخول عشان تشوف الأجهزة.");
        e.style.cssText = "font-size:12px;color:#5C6470;margin:4px 0";
        devBox.appendChild(e);
        return;
      }
      state.devs.forEach(function (d) {
        var id = d.device_id || d.id || d._id || "";
        var card = el("div");
        card.style.cssText = "background:#FFFDF7;border:1px solid #F0E6CC;border-radius:12px;padding:10px 12px";
        var top = el("div");
        top.style.cssText = "display:flex;align-items:center;justify-content:space-between;gap:10px";
        var nm = el("div");
        var t1 = el("div", null, d.name || d.label || id || "جهاز");
        t1.style.cssText = "font-size:13px;font-weight:700;color:#15171A";
        var t2 = el("div", null, (id || "") + (d.last_seen ? " · " + clock(d.last_seen) : ""));
        t2.style.cssText = "font-size:11px;color:#5C6470;direction:ltr;text-align:right";
        nm.appendChild(t1); nm.appendChild(t2);
        top.appendChild(nm);
        var swWrap = el("label");
        swWrap.style.cssText = "display:flex;align-items:center;gap:8px;font-size:12px;color:#15171A;white-space:nowrap";
        var sw = el("input");
        sw.type = "checkbox";
        sw.checked = d.confirm === true;
        sw.style.cssText = "width:18px;height:18px;accent-color:#FACC15";
        var swTxt = el("span", null, "اسمح بالتنفيذ");
        swWrap.appendChild(sw); swWrap.appendChild(swTxt);
        top.appendChild(swWrap);
        card.appendChild(top);

        var allow = el("input");
        allow.type = "text";
        allow.value = Array.isArray(d.allowlist) ? d.allowlist.join(", ") : String(d.allowlist || "");
        allow.placeholder = "com.whatsapp, com.instagram.android";
        allow.style.cssText = "width:100%;margin-top:8px;padding:7px 9px;border-radius:9px;border:1px solid #F0E6CC;background:#FFFAEF;color:#15171A;font-size:12px;direction:ltr;text-align:left";
        card.appendChild(allow);

        var row = el("div");
        row.style.cssText = "display:flex;gap:8px;align-items:center;margin-top:8px";
        var save = el("button", null, "احفظ الصلاحيات");
        save.type = "button";
        save.style.cssText = "padding:7px 12px;border-radius:9px;background:#15171A;color:#fff;border:0;font-size:12px;font-weight:700;cursor:pointer";
        var st = el("span", null, "");
        st.style.cssText = "font-size:11.5px;color:#5C6470";
        row.appendChild(save); row.appendChild(st);
        card.appendChild(row);

        save.addEventListener("click", function () {
          if (!ready()) { st.textContent = "محتاج تسجيل دخول"; return; }
          var allowList = allow.value.split(",").map(function (x) { return x.trim(); }).filter(Boolean);
          save.disabled = true;
          fb().setDoc(COL_DEV, id, { confirm: sw.checked === true, allowlist: allowList.join(",") })
            .then(function () { st.textContent = "اتحفظ"; return reload(); })
            .catch(function (e) { st.textContent = "فشل: " + (e && e.message ? e.message : "خطأ"); })
            .then(function () { save.disabled = false; });
        });
        devBox.appendChild(card);
      });
    }

    function draw() {
      drawDevices();
      list.innerHTML = "";
      if (!state.rows.length) {
        var empty = el("p", null, ready() ? "مفيش أوامر لسه." : "سجّل الدخول عشان الأوامر تتزامن مع الجهاز.");
        empty.style.cssText = "font-size:12px;color:#5C6470;margin:4px 0";
        list.appendChild(empty);
        return;
      }
      state.rows.slice(0, 12).forEach(function (r) {
        var line = el("div");
        line.style.cssText = "display:flex;gap:8px;align-items:center;justify-content:space-between;background:#FFFAEB;border:1px solid #F0E6CC;border-radius:10px;padding:8px 10px";
        var left = el("div");
        left.style.cssText = "display:flex;flex-direction:column;gap:2px;min-width:0";
        var t = el("span", null, actionLabel(r.action) + (r.payload && (r.payload.text || r.payload.app || r.payload.target) ? " · " + (r.payload.text || r.payload.app || r.payload.target) : ""));
        t.style.cssText = "font-size:12.5px;color:#15171A;overflow:hidden;text-overflow:ellipsis;white-space:nowrap";
        var sub = el("span", null, clock(r.created_at) + (r.status === "done" && r.result && r.result.text ? " · " + String(r.result.text).slice(0, 60) : ""));
        sub.style.cssText = "font-size:11px;color:#5C6470;overflow:hidden;text-overflow:ellipsis;white-space:nowrap";
        left.appendChild(t);
        left.appendChild(sub);
        line.appendChild(left);
        var right = el("div");
        right.style.cssText = "display:flex;gap:6px;align-items:center";
        right.appendChild(chip(r.status));
        if (r.status === "pending") {
          var x = el("button", null, "إلغاء");
          x.type = "button";
          x.style.cssText = "padding:4px 8px;font-size:11px;background:#FFF6D6;color:#15171A;border:1px solid #F0E6CC;border-radius:8px;cursor:pointer";
          x.addEventListener("click", function () {
            cancel(r.id).then(function () { return reload(); }, function () {});
          });
          right.appendChild(x);
        }
        line.appendChild(right);
        list.appendChild(line);
      });
    }

    async function reload() {
      state.rows = await listRecent(40);
      var ds = await devices();
      state.devs = ds || [];
      var keep = devSel.value;
      devSel.innerHTML = "";
      var a0 = el("option", null, "أي جهاز");
      a0.value = "any";
      devSel.appendChild(a0);
      state.devs.forEach(function (d) {
        var o = el("option", null, (d.name || d.device_id || "جهاز") + (d.last_seen ? " · " + clock(d.last_seen) : ""));
        o.value = d.device_id || d._id;
        devSel.appendChild(o);
      });
      if (keep) devSel.value = keep;
      draw();
    }

    sel.addEventListener("change", function () { state.action = sel.value; });
    devSel.addEventListener("change", function () { state.device = devSel.value; });
    refresh.addEventListener("click", function () { reload(); });

    send.addEventListener("click", function () {
      var a = sel.value;
      var raw = input.value.trim();
      var payload = {};
      var app = appIn.value.trim();
      if (app) payload.app = app;
      if (a === "type") payload.text = raw;
      else if (a === "open_app") payload.app = raw;
      else if (a === "tap") payload.target = raw;
      else if (a === "read_screen") payload.note = raw;
      if ((a === "type" || a === "open_app" || a === "tap") && !raw) {
        msg.textContent = "اكتب التفاصيل الأول";
        return;
      }
      send.disabled = true;
      msg.textContent = "بيتبعت…";
      create(a, payload, devSel.value).then(function () {
        input.value = "";
        msg.textContent = "اتسجّل ✓";
        return reload();
      }).catch(function (e) {
        msg.textContent = "مش عارف يبعت: " + (e && e.message ? e.message : "خطأ");
      }).then(function () { send.disabled = false; });
    });

    reload();
    return { reload: reload };
  }


  /* التركيب الذاتي: الكارت بيدخل شاشة الإيجنت لوحده من غير ما نلمس agentcontrol.js */
  function assetBase() {
    var p = location.pathname || "/";
    return /\/agent\//.test(p) ? "../assets/" : "assets/";
  }

  function ensureFb(done) {
    if (window.YC && window.YC.fb) return done();
    if (ensureFb.busy) { setTimeout(function () { ensureFb(done); }, 400); return; }
    ensureFb.busy = true;
    var base = assetBase();
    var cfg = document.createElement("script");
    cfg.src = base + "backend-config.js";
    cfg.onload = function () {
      var fbjs = document.createElement("script");
      fbjs.src = base + "fb.js";
      fbjs.onload = function () { setTimeout(done, 500); };
      fbjs.onerror = function () { done(); };
      document.head.appendChild(fbjs);
    };
    cfg.onerror = function () { done(); };
    document.head.appendChild(cfg);
  }

  function cardShell() {
    var wrap = el("div", "ac-a11y-card");
    wrap.style.cssText = "background:#FFFAEB;border:1px solid #F0E6CC;border-right:5px solid #FACC15;border-radius:14px;padding:16px;margin:16px auto;max-width:760px;text-align:right;direction:rtl";
    var head = el("div");
    head.style.cssText = "display:flex;align-items:center;gap:10px;margin-bottom:6px";
    var h = el("h3", null, "قناة أوامر الوصولية");
    h.style.cssText = "margin:0;font-size:17px;color:#15171A";
    head.appendChild(h);
    wrap.appendChild(head);
    var note = el("p", null, "أوامر بتروح للتابلت على Firestore — بسر الجهاز، والمتصفح عمره ما بيشوف السر.");
    note.style.cssText = "margin:0 0 12px;font-size:12.5px;color:#5C6470";
    wrap.appendChild(note);
    var host = el("div");
    wrap.appendChild(host);
    return { wrap: wrap, host: host };
  }

  function autoMount() {
    if (document.querySelector(".ac-a11y-card")) return true;
    var target = null;
    var root = document.getElementById("ac-root");
    if (root && root.getAttribute("data-ready") === "1") target = root;
    else if (/\/agent\//.test(location.pathname)) {
      target = document.querySelector("main") || document.querySelector("#app") || document.body;
    }
    if (!target) return false;
    var built = cardShell();
    target.appendChild(built.wrap);
    ensureFb(function () {
      try { mount(built.host); } catch (e) {}
    });
    return true;
  }

  document.addEventListener("core:section", function (event) {
    var name = event && event.detail && event.detail.name;
    if (name === "agentcontrol") setTimeout(autoMount, 500);
  });

  var tries = 0;
  var iv = setInterval(function () {
    if (autoMount() || ++tries > 30) clearInterval(iv);
  }, 600);

  window.A11yQueue = {
    mount: mount,
    create: create,
    list: listRecent,
    cancel: cancel,
    devices: devices,
    actions: ACTIONS
  };
})();
