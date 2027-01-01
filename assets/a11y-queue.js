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
    done: { text: "خلص", color: "var(--ink, #1c1c1c)" },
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

  /* «أي جهاز» مش جهاز: الـworker بيدوّر على device_id مطابق بالظبط،
     فصف بـ"any" بيدخل الطابور ومش بيتنفّذ أبدًا. بنختار جهاز حقيقي هنا
     قبل الكتابة، ولو مش ممكن بنرفض بدل ما نسجّل أمر مش هيتنفّذ. */
  async function realDevice(deviceId) {
    var wanted = String(deviceId || "").trim();
    if (wanted && wanted !== "any") return wanted;
    var list = [];
    try { list = await devices(); } catch (e) { list = []; }
    var ids = (list || []).map(function (d) {
      return String((d && (d.device_id || d._id)) || "").trim();
    }).filter(Boolean);
    if (!ids.length) throw new Error("مفيش جهاز مسجّل — افتح تطبيق مساعد يوسف على التليفون الأول.");
    if (ids.length > 1) throw new Error("فيه " + ids.length + " أجهزة مسجّلة — اختار الجهاز من القائمة.");
    return ids[0];
  }

  async function create(action, payload, deviceId) {
    if (!ready()) throw new Error("محتاج تسجيل دخول الأول");
    var target = await realDevice(deviceId);
    var id = newId();
    var u = null;
    try { u = await fb().user(); } catch (e) {}
    var row = {
      id: id,
      action: action,
      payload: payload || {},
      device_id: target,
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


  /* ---------- المخطط: جملة واحدة → خطوات بالعربي ---------- */
  var APPS = [
    { ar: "واتساب", pkg: "com.whatsapp", re: /(واتس|واتساب|whatsapp)/i },
    { ar: "تليجرام", pkg: "org.telegram.messenger", re: /(تليجرام|telegram)/i },
    { ar: "فيسبوك", pkg: "com.facebook.katana", re: /(فيسبوك|facebook)/i },
    { ar: "إنستجرام", pkg: "com.instagram.android", re: /(انستجرام|انستقرام|instagram)/i },
    { ar: "تيك توك", pkg: "com.zhiliaoapp.musically", re: /(تيك|tiktok)/i }
  ];

  function norm(t) {
    return String(t || "").toLowerCase()
      .replace(/[\u064B-\u0652]/g, "")
      .replace(/[أإآ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه").trim();
  }
  function appFrom(s) {
    for (var i = 0; i < APPS.length; i++) if (APPS[i].re.test(s)) return APPS[i];
    return null;
  }
  function quoted(raw) {
    var m = raw.match(/[«"“']([^»"”']{1,300})[»"”']/);
    if (m) return m[1].trim();
    var m2 = raw.match(/(?:اكتب|مكتوب فيه|نص)\s+(.{2,300})$/);
    return m2 ? m2[1].trim() : "";
  }
  function whoFrom(raw) {
    var m = raw.match(/ل\s*([\u0600-\u06FF]{2,20})/);
    if (!m) return "";
    var w = m[1];
    var stop = ["واتس", "واتساب", "تليجرام", "فيسبوك", "انستجرام", "تيك", "علي", "على", "في"];
    for (var i = 0; i < stop.length; i++) if (w.indexOf(stop[i]) === 0) return "";
    return w;
  }

  function planFor(sentence) {
    var raw = String(sentence || "").trim();
    var s = norm(raw);
    if (!s) return { need: "اكتب الأمر الأول." };
    var app = appFrom(s);

    if (/(اقرا|شوف|اعرض)/.test(s) && /(شاشه)/.test(s)) {
      return { steps: [{ label: "اقرا اللي على الشاشة", action: "read_screen", payload: {} }] };
    }
    if (/(انشر|بوست|نشر)/.test(s)) {
      if (!app) return { need: "أنشر على أنهي تطبيق؟" };
      var body = quoted(raw);
      if (!body) return { need: "أكتب إيه في الكابشن؟" };
      return { steps: [
        { label: "افتح " + app.ar, action: "open_app", payload: { app: app.pkg } },
        { label: "افتح شاشة النشر", action: "tap", payload: { target: "نشر", app: app.pkg } },
        { label: "اكتب «" + body + "»", action: "type", payload: { text: body, app: app.pkg } },
        { label: "اضغط نشر", action: "tap", payload: { target: "نشر", app: app.pkg } }
      ] };
    }
    if (/(ابعت|ارسل|بعت)/.test(s) && /(رساله|مسج)/.test(s)) {
      if (!app) return { need: "أبعت على أنهي تطبيق؟" };
      var who = whoFrom(raw);
      if (!who) return { need: "أبعت لمين؟" };
      var text = quoted(raw);
      if (!text) return { need: "أكتب إيه في الرسالة؟" };
      return { steps: [
        { label: "افتح " + app.ar, action: "open_app", payload: { app: app.pkg } },
        { label: "افتح البحث", action: "tap", payload: { target: "بحث", app: app.pkg } },
        { label: "اكتب «" + who + "»", action: "type", payload: { text: who, app: app.pkg } },
        { label: "افتح محادثة " + who, action: "tap", payload: { target: who, app: app.pkg } },
        { label: "اكتب «" + text + "»", action: "type", payload: { text: text, app: app.pkg } },
        { label: "اضغط إرسال", action: "tap", payload: { target: "إرسال", app: app.pkg } }
      ] };
    }
    if (/^(افتح|شغل)/.test(s)) {
      if (!app) return { need: "أفتح أنهي تطبيق؟" };
      return { steps: [
        { label: "افتح " + app.ar, action: "open_app", payload: { app: app.pkg } },
        { label: "اتأكد إن الشاشة فتحت", action: "read_screen", payload: { app: app.pkg } }
      ] };
    }
    return { need: "مش فاهم الأمر. جرّب: «ابعت رسالة لمحمد على الواتس \"تمام\"» أو «افتح تيك توك»." };
  }

  function mount(host) {
    if (!host) return;
    window.__a11yMounted = true;   /* الصفحة ركّبت الكارت بنفسها — مفيش داعي لكارت تاني (٣١/١٢/٢٠٢٦) */
    host.innerHTML = "";

    var state = { action: "read_screen", device: "any", rows: [], devs: [], note: "" };

    /* ---------- لوحة الخطة والتنفيذ ---------- */
    var planBox = el("div");
    planBox.style.cssText = "background:#FFFDF7;border:1px solid #EEE0B8;border-radius:12px;padding:12px;margin-bottom:12px;min-width:0;max-width:100%;box-sizing:border-box";
    var planTitle = el("div", null, "خطّط أمرك بجملة واحدة");
    planTitle.style.cssText = "font-size:13.5px;font-weight:700;color:#2B2617;margin-bottom:6px";
    planBox.appendChild(planTitle);

    var sent = el("textarea");
    sent.rows = 2;
    sent.placeholder = "مثال: ابعت رسالة لمحمد على الواتس «الاجتماع الساعة 5»";
    sent.style.cssText = "width:100%;padding:9px 10px;border-radius:10px;border:1px solid #EEE0B8;background:#FFFAEB;color:#2B2617;font-size:13px;resize:vertical";
    planBox.appendChild(sent);

    var prow = el("div");
    prow.style.cssText = "display:flex;gap:8px;flex-wrap:wrap;margin-top:8px";
    var bPlan = el("button", null, "جهّز الخطة");
    var bRun = el("button", null, "نفّذ");
    var bEdit = el("button", null, "عدّل");
    var bStop = el("button", null, "وقف");
    bPlan.type = bRun.type = bEdit.type = bStop.type = "button";
    bPlan.style.cssText = bRun.style.cssText = "padding:8px 14px;border-radius:10px;background:#2B2617;color:#fff;border:0;font-size:12.5px;font-weight:700;cursor:pointer";
    bEdit.style.cssText = bStop.style.cssText = "padding:8px 14px;border-radius:10px;background:#FFF6D6;color:#2B2617;border:1px solid #EEE0B8;font-size:12.5px;font-weight:700;cursor:pointer";
    bRun.style.display = "none";
    bEdit.style.display = "none";
    bStop.style.display = "none";
    prow.appendChild(bPlan); prow.appendChild(bRun); prow.appendChild(bEdit); prow.appendChild(bStop);
    planBox.appendChild(prow);

    var pmsg = el("p", null, "");
    pmsg.style.cssText = "margin:8px 0 0;font-size:12px;color:#5C6470";
    planBox.appendChild(pmsg);

    var stepsBox = el("ol");
    stepsBox.style.cssText = "list-style:none;padding:0;margin:8px 0 0;display:grid;gap:6px";
    planBox.appendChild(stepsBox);
    host.appendChild(planBox);

    var run = { steps: [], active: false, device: "" };
    var STEP_STATE = {
      wait: { t: "مستنية", c: "#5C6470" },
      running: { t: "بتنفّذ", c: "#A16207" },
      done: { t: "خلصت", c: "#2B2617" },
      failed: { t: "فشلت", c: "#B91C1C" },
      timeout: { t: "الجهاز مردش", c: "#B91C1C" },
      stopped: { t: "اتوقفت", c: "#5C6470" }
    };

    function drawSteps() {
      stepsBox.innerHTML = "";
      run.steps.forEach(function (st, i) {
        var li = el("li");
        li.style.cssText = "display:flex;align-items:center;gap:8px;justify-content:space-between;background:#FFFAEB;border:1px solid #EEE0B8;border-radius:10px;padding:7px 10px";
        var left = el("div");
        left.style.cssText = "display:flex;align-items:center;gap:8px;min-width:0";
        var num = el("span", null, String(i + 1));
        num.style.cssText = "flex:0 0 auto;width:20px;height:20px;border-radius:6px;background:#2B2617;color:#fff;font-size:11px;display:flex;align-items:center;justify-content:center";
        var lab = el("span", null, st.label);
        lab.style.cssText = "font-size:12.5px;color:#2B2617";
        left.appendChild(num); left.appendChild(lab);
        var chip = el("span", null, (STEP_STATE[st.state || "wait"] || STEP_STATE.wait).t);
        var sc = (STEP_STATE[st.state || "wait"] || STEP_STATE.wait).c;
        chip.style.cssText = "font-size:11px;padding:2px 8px;border-radius:999px;border:1px solid " + sc + ";color:" + sc + ";white-space:nowrap";
        li.appendChild(left); li.appendChild(chip);
        stepsBox.appendChild(li);
      });
    }

    function setStep(i, st) { if (run.steps[i]) { run.steps[i].state = st; drawSteps(); } }

    function pickDevice() {
      if (state.device && state.device !== "any") return state.device;
      var d = state.devs[0];
      return d ? (d.device_id || d.id || d._id || "") : "";
    }

    /* كل ٢٬٥٠٠ مللي كان بيعمل قراءة من فايربيس كل دورة، وفايربيس بقى
       يحدّ مننا (429). ٦ ثواني كفاية لانتظار نتيجة، وبتقلل القراءات ٦٠٪. */
    function waitFor(id, ms) {
      return new Promise(function (resolve) {
        var t0 = Date.now();
        var iv = setInterval(function () {
          listRecent(20).then(function (rows) {
            var r = rows.filter(function (x) { return x.id === id; })[0];
            if (r && (r.status === "done" || r.status === "error" || r.status === "canceled")) {
              clearInterval(iv); resolve(r);
            } else if (Date.now() - t0 > ms) { clearInterval(iv); resolve(null); }
          }, function () {});
        }, 6000);
      });
    }

    async function runPlan() {
      if (!run.steps.length) { pmsg.textContent = "جهّز الخطة الأول."; return; }
      if (!ready()) { pmsg.textContent = "محتاج تسجيل دخول الأول."; return; }
      var dev = pickDevice();
      if (!dev) { pmsg.textContent = "مفيش جهاز مسجّل — افتح التطبيق على التليفون الأول."; return; }
      run.active = true;
      bRun.disabled = true;
      for (var i = 0; i < run.steps.length; i++) {
        if (!run.active) { setStep(i, "stopped"); break; }
        setStep(i, "running");
        var st = run.steps[i];
        var row = await create(st.action, st.payload || {}, dev);
        var res = await waitFor(row.id, 60000);
        if (!run.active) { setStep(i, "stopped"); break; }
        if (!res) { setStep(i, "timeout"); pmsg.textContent = "الجهاز مردش على خطوة «" + st.label + "». اتأكد إن التطبيق شغال ومتصل."; run.active = false; break; }
        if (res.status === "canceled") { setStep(i, "stopped"); break; }
        if (res.status === "done" && res.result_ok !== false) { setStep(i, "done"); }
        else {
          setStep(i, "failed");
          var why = res.result_note || res.result_text || "";
          pmsg.textContent = "الخطوة «" + st.label + "» فشلت" + (why ? ": " + why : "") + " — وقفت، مفيش خطوة بعدها اتنفّذت.";
          run.active = false;
          break;
        }
      }
      if (run.active) pmsg.textContent = "خلصت كل الخطوات.";
      run.active = false;
      bRun.disabled = false;
      reload();
    }

    async function stopAll() {
      run.active = false;
      var rows = [];
      try { rows = await listRecent(40); } catch (e) { }
      var dev = pickDevice();
      for (var i = 0; i < rows.length; i++) {
        var r = rows[i];
        if ((r.status === "pending" || r.status === "queued") && (!dev || r.device_id === dev)) {
          try { await cancel(r.id); } catch (e) { }
        }
      }
      pmsg.textContent = "وقفت. الطابور اتفضّى.";
      run.steps.forEach(function (st) { if (st.state === "running") st.state = "stopped"; });
      drawSteps();
      reload();
    }

    bPlan.addEventListener("click", function () {
      var out = planFor(sent.value);
      if (out.need) {
        run.steps = []; drawSteps();
        pmsg.textContent = out.need;
        bRun.style.display = bEdit.style.display = bStop.style.display = "none";
        return;
      }
      run.steps = out.steps.map(function (st) { return { label: st.label, action: st.action, payload: st.payload, state: "wait" }; });
      drawSteps();
      pmsg.textContent = run.steps.length + " خطوات. راجعهم وبعدين اضغط «نفّذ» أو «عدّل».";
      bRun.style.display = bEdit.style.display = bStop.style.display = "";
    });
    bRun.addEventListener("click", runPlan);
    bEdit.addEventListener("click", function () { sent.focus(); pmsg.textContent = "عدّل الجملة وبعدين اضغط «جهّز الخطة» تاني."; });
    bStop.addEventListener("click", stopAll);

    var form = el("div");
    form.style.cssText = "display:grid;gap:8px";

    var row1 = el("div");
    row1.style.cssText = "display:flex;gap:8px;flex-wrap:wrap;align-items:center";

    var sel = el("select");
    sel.setAttribute("aria-label", "نوع الأمر");
    sel.style.cssText = "flex:1 1 140px;padding:9px 10px;border-radius:10px;background:#FFFAEB;color:var(--ink, #1c1c1c);border:1px solid #F0E6CC;font-size:13px";
    ACTIONS.forEach(function (a) {
      var o = el("option", null, a.label);
      o.value = a.id;
      sel.appendChild(o);
    });
    row1.appendChild(sel);

    var devSel = el("select");
    devSel.setAttribute("aria-label", "الجهاز اللي هيستقبل الأمر");
    devSel.style.cssText = sel.style.cssText;
    var oAny = el("option", null, "أي جهاز");
    oAny.value = "any";
    devSel.appendChild(oAny);
    row1.appendChild(devSel);

    form.appendChild(row1);

    var input = el("textarea");
    input.rows = 2;
    input.placeholder = "تفاصيل الأمر: نص للكتابة، أو اسم الحزمة، أو وصف العنصر المطلوب ضغطه";
    input.style.cssText = "width:100%;padding:10px;border-radius:10px;background:#FFFAEB;color:var(--ink, #1c1c1c);border:1px solid #F0E6CC;font-size:13px;resize:vertical";
    form.appendChild(input);

    var appIn = el("input");
    appIn.type = "text";
    appIn.placeholder = "اسم الحزمة (اختياري) — مثال: com.whatsapp";
    appIn.style.cssText = "width:100%;padding:9px 10px;border-radius:10px;background:#FFFAEB;color:var(--ink, #1c1c1c);border:1px solid #F0E6CC;font-size:13px;direction:ltr;text-align:left";
    form.appendChild(appIn);

    var row2 = el("div");
    row2.style.cssText = "display:flex;gap:8px;align-items:center;flex-wrap:wrap";
    var send = el("button", null, "أرسل الأمر للجهاز");
    send.type = "button";
    send.style.cssText = "padding:10px 16px;border-radius:10px;background:#15171A;color:#fff;border:0;font-weight:700;font-size:13.5px;cursor:pointer";
    row2.appendChild(send);

    var refresh = el("button", null, "تحديث");
    refresh.type = "button";
    refresh.style.cssText = "padding:10px 14px;border-radius:10px;background:#FFF6D6;color:var(--ink, #1c1c1c);border:1px solid #F0E6CC;font-size:13px;cursor:pointer";
    row2.appendChild(refresh);

    var msg = el("span", null, "");
    msg.style.cssText = "font-size:12px;color:#5C6470";
    row2.appendChild(msg);
    form.appendChild(row2);

    var adv = el("details");
    adv.style.cssText = "border:1px solid #EEE0B8;border-radius:12px;background:#FFFAEB;padding:0;margin-bottom:12px";
    var advSum = el("summary", null, "متقدم: أمر يدوي");
    advSum.style.cssText = "cursor:pointer;padding:10px 12px;font-size:12.5px;font-weight:700;color:#2B2617;list-style:none";
    adv.appendChild(advSum);
    var advBody = el("div");
    advBody.style.cssText = "padding:0 12px 12px";
    advBody.appendChild(form);
    adv.appendChild(advBody);
    host.appendChild(adv);


    var hint = el("p", null, "السر بيتحفظ على التابلت بس. المتصفح مبيشوفوش ولا بيبعته — الـWorker هو اللي بيتحقق منه.");
    hint.style.cssText = "font-size:11.5px;color:#5C6470;margin:8px 0 0";
    host.appendChild(hint);

    var devHead = el("div");
    devHead.style.cssText = "display:flex;align-items:center;gap:8px;margin:16px 0 6px";
    var devTitle = el("div", null, "الأجهزة والصلاحيات");
    devTitle.style.cssText = "font-size:13.5px;font-weight:700;color:var(--ink, #1c1c1c)";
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
        /* min-width:0 عشان الكارت مايمدّش الصفحة لما اسم الجهاز يبقى طويل (٣١/١٢/٢٠٢٦) */
        card.style.cssText = "background:#FFFDF7;border:1px solid #F0E6CC;border-radius:12px;padding:10px 12px;min-width:0;max-width:100%;box-sizing:border-box";
        var top = el("div");
        top.style.cssText = "display:flex;align-items:center;justify-content:space-between;gap:10px;min-width:0;flex-wrap:wrap";
        var nm = el("div");
        nm.style.cssText = "min-width:0;flex:1 1 auto";
        var t1 = el("div", null, d.name || d.label || id || "جهاز");
        t1.style.cssText = "font-size:13px;font-weight:700;color:var(--ink, #1c1c1c)";
        var t2 = el("div", null, (id || "") + (d.last_seen ? " · " + clock(d.last_seen) : ""));
        t2.style.cssText = "font-size:11px;color:#5C6470;direction:ltr;text-align:right;overflow-wrap:anywhere;word-break:break-all";
        nm.appendChild(t1); nm.appendChild(t2);
        top.appendChild(nm);
        var swWrap = el("label");
        swWrap.style.cssText = "display:flex;align-items:center;gap:8px;font-size:12px;color:var(--ink, #1c1c1c);white-space:nowrap";
        var sw = el("input");
        sw.type = "checkbox";
        sw.checked = d.confirm === true;
        sw.style.cssText = "appearance:none;-webkit-appearance:none;width:38px;height:22px;border-radius:999px;border:1px solid #EEE0B8;background:" + (sw.checked ? "#111" : "#E7E0CE") + ";cursor:pointer;transition:background .15s";
        sw.addEventListener("change", function () { sw.style.background = sw.checked ? "#111" : "#E7E0CE"; });
        var swTxt = el("span", null, "اسمح بالتنفيذ");
        swWrap.appendChild(sw); swWrap.appendChild(swTxt);
        top.appendChild(swWrap);
        card.appendChild(top);

        var allow = el("input");
        allow.type = "text";
        allow.value = Array.isArray(d.allowlist) ? d.allowlist.join(", ") : String(d.allowlist || "");
        allow.placeholder = "com.whatsapp, com.instagram.android";
        allow.style.cssText = "width:100%;margin-top:8px;padding:7px 9px;border-radius:9px;border:1px solid #F0E6CC;background:#FFFAEF;color:var(--ink, #1c1c1c);font-size:12px;direction:ltr;text-align:left";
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
        t.style.cssText = "font-size:12.5px;color:var(--ink, #1c1c1c);overflow:hidden;text-overflow:ellipsis;white-space:nowrap";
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
          x.style.cssText = "padding:4px 8px;font-size:11px;background:#FFF6D6;color:var(--ink, #1c1c1c);border:1px solid #F0E6CC;border-radius:8px;cursor:pointer";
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
      create(a, payload, devSel.value).then(function (row) {
        input.value = "";
        msg.textContent = "اتسجّل ✓ — رايح لجهاز " + String((row && row.device_id) || "") + " ومستني ينفّذه";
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
    wrap.style.cssText = "background:#FFFAEB;border:1px solid #F0E6CC;border-right:5px solid #111;border-radius:14px;padding:16px;margin:16px auto;max-width:760px;text-align:right;direction:rtl";
    var head = el("div");
    head.style.cssText = "display:flex;align-items:center;gap:10px;margin-bottom:6px";
    var h = el("h3", null, "قناة أوامر الوصولية");
    h.style.cssText = "margin:0;font-size:17px;color:var(--ink, #1c1c1c)";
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
    /* لو الصفحة عندها مضيف وركّبت فيه، أو مأخدتش الكارت — منعملش كارت منفصل */
    if (window.__a11yMounted) return true;
    /* أي صفحة بتوفر #card معناها إنها بتركّب الكارت بنفسها (apps/agent) */
    if (document.getElementById("card")) return true;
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
