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
    pending: { text: "في الانتظار", color: "#F59E0B" },
    taken: { text: "وصل للجهاز", color: "#38BDF8" },
    done: { text: "خلص", color: "#22C55E" },
    error: { text: "فشل", color: "#EF4444" },
    canceled: { text: "ملغي", color: "#94A3B8" }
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
    sel.style.cssText = "flex:1 1 140px;padding:9px 10px;border-radius:10px;background:#0B3B36;color:#F8FAFC;border:1px solid #17564F;font-size:13px";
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
    input.style.cssText = "width:100%;padding:10px;border-radius:10px;background:#0B3B36;color:#F8FAFC;border:1px solid #17564F;font-size:13px;resize:vertical";
    form.appendChild(input);

    var row2 = el("div");
    row2.style.cssText = "display:flex;gap:8px;align-items:center;flex-wrap:wrap";
    var send = el("button", null, "أرسل الأمر للجهاز");
    send.type = "button";
    send.style.cssText = "padding:10px 16px;border-radius:10px;background:#16A34A;color:#fff;border:0;font-weight:700;font-size:13.5px;cursor:pointer";
    row2.appendChild(send);

    var refresh = el("button", null, "تحديث");
    refresh.type = "button";
    refresh.style.cssText = "padding:10px 14px;border-radius:10px;background:transparent;color:#A7F3D0;border:1px solid #17564F;font-size:13px;cursor:pointer";
    row2.appendChild(refresh);

    var msg = el("span", null, "");
    msg.style.cssText = "font-size:12px;color:#A7F3D0";
    row2.appendChild(msg);
    form.appendChild(row2);

    host.appendChild(form);

    var hint = el("p", null, "السر بيتحفظ على التابلت بس. المتصفح مبيشوفوش ولا بيبعته — الـWorker هو اللي بيتحقق منه.");
    hint.style.cssText = "font-size:11.5px;color:#94A3B8;margin:8px 0 0";
    host.appendChild(hint);

    var list = el("div");
    list.style.cssText = "margin-top:10px;display:grid;gap:6px";
    host.appendChild(list);

    function draw() {
      list.innerHTML = "";
      if (!state.rows.length) {
        var empty = el("p", null, ready() ? "مفيش أوامر لسه." : "سجّل الدخول عشان الأوامر تتزامن مع الجهاز.");
        empty.style.cssText = "font-size:12px;color:#94A3B8;margin:4px 0";
        list.appendChild(empty);
        return;
      }
      state.rows.slice(0, 12).forEach(function (r) {
        var line = el("div");
        line.style.cssText = "display:flex;gap:8px;align-items:center;justify-content:space-between;background:#0A2F2B;border:1px solid #17564F;border-radius:10px;padding:8px 10px";
        var left = el("div");
        left.style.cssText = "display:flex;flex-direction:column;gap:2px;min-width:0";
        var t = el("span", null, actionLabel(r.action) + (r.payload && (r.payload.text || r.payload.app || r.payload.target) ? " · " + (r.payload.text || r.payload.app || r.payload.target) : ""));
        t.style.cssText = "font-size:12.5px;color:#F8FAFC;overflow:hidden;text-overflow:ellipsis;white-space:nowrap";
        var sub = el("span", null, clock(r.created_at) + (r.status === "done" && r.result && r.result.text ? " · " + String(r.result.text).slice(0, 60) : ""));
        sub.style.cssText = "font-size:11px;color:#94A3B8;overflow:hidden;text-overflow:ellipsis;white-space:nowrap";
        left.appendChild(t);
        left.appendChild(sub);
        line.appendChild(left);
        var right = el("div");
        right.style.cssText = "display:flex;gap:6px;align-items:center";
        right.appendChild(chip(r.status));
        if (r.status === "pending") {
          var x = el("button", null, "إلغاء");
          x.type = "button";
          x.style.cssText = "padding:4px 8px;font-size:11px;background:transparent;color:#A7F3D0;border:1px solid #17564F;border-radius:8px;cursor:pointer";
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
    wrap.style.cssText = "background:#fff;border:1px solid #E2E8F0;border-radius:16px;padding:16px;margin:16px auto;max-width:760px;box-shadow:0 2px 10px rgba(15,23,42,.06);text-align:right;direction:rtl";
    var head = el("div");
    head.style.cssText = "display:flex;align-items:center;gap:10px;margin-bottom:6px";
    var h = el("h3", null, "قناة أوامر الوصولية");
    h.style.cssText = "margin:0;font-size:17px;color:#0F172A";
    head.appendChild(h);
    wrap.appendChild(head);
    var note = el("p", null, "أوامر بتروح للتابلت على Firestore — بسر الجهاز، والمتصفح عمره ما بيشوف السر.");
    note.style.cssText = "margin:0 0 12px;font-size:12.5px;color:#64748B";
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
