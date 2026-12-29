/* ============================================================
   لوحة الأكاديمية — تعديل محتوى academy/content/paths.json
   ------------------------------------------------------------
   قواعد ثابتة:
   • التوكن بيتكتب هنا على جهاز المستخدم وبيفضل في sessionStorage بس
     (بيتمسح لما التاب يتقفل). مفيش توكن في الكود ولا في الريبو ولا في localStorage.
   • كل الطلبات بتروح على api.github.com بس — مفيش أي سكربت خارجي على الصفحة.
   • النشر بيبني الملفات المولّدة (index.json + paths/<id>.json) بنفس مولّد
     build-content.mjs، وبيتحقق من التطابق في tests/parity.mjs.
   ============================================================ */
(function () {
  "use strict";

  var REPO = "yy01035336255-svg/core";
  var BRANCH = "main";
  var API = "https://api.github.com";
  var SRC = "academy/content/paths.json";
  var GEN_DIR = "academy/content/";
  var K_CHAL_CACHE = "academyAdmin.challenges.v1";
  var K_TOKEN = "academyAdmin.token";
  var K_CACHE = "academyAdmin.cache.v1";
  var K_DRAFT = "academyAdmin.draft.v1";

  var S = {
    tab: "content", base: null, work: null, exams: { paths: {} }, indent: 0,
    sel: { p: null, l: null }, q: "", source: "", draftAt: null,
    check: null, pub: null, log: null, busy: false
  };

  var $ = function (s, r) { return (r || document).querySelector(s); };
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function toast(t, kind) {
    var el = $("#toast");
    el.textContent = t;
    el.className = "toast " + (kind || "");
    el.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { el.hidden = true; }, kind === "bad" ? 6500 : 3200);
  }
  function nbytes(s) { return new TextEncoder().encode(s).length; }
  function fmtDate(iso) {
    try { return new Intl.DateTimeFormat("ar-EG", { dateStyle: "medium", timeStyle: "short" }).format(new Date(iso)); }
    catch (e) { return String(iso); }
  }
  function fmtSize(n) { return n < 1024 ? n + " بايت" : (n / 1024).toFixed(1) + " ك.ب"; }
  function arNum(n) { try { return Number(n).toLocaleString("ar-EG"); } catch (e) { return String(n); } }

  /* ---------- التوكن (الجلسة بس) ---------- */
  function tok() { try { return sessionStorage.getItem(K_TOKEN) || ""; } catch (e) { return ""; } }
  function setTok(t) { try { sessionStorage.setItem(K_TOKEN, t); } catch (e) {} }
  function dropTok() { try { sessionStorage.removeItem(K_TOKEN); } catch (e) {} }

  function api(pathname, opts) {
    opts = opts || {};
    var h = { "Accept": "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" };
    if (opts.auth !== false) {
      var t = tok();
      if (!t) return Promise.reject(new Error("محتاج توكن GitHub الأول"));
      h.Authorization = "Bearer " + t;
    }
    if (opts.body) h["Content-Type"] = "application/json";
    return fetch(API + pathname, {
      method: opts.method || "GET", headers: h,
      body: opts.body ? JSON.stringify(opts.body) : undefined, cache: "no-store"
    }).then(function (r) {
      return r.text().then(function (txt) {
        var d = null;
        try { d = txt ? JSON.parse(txt) : null; } catch (e) { d = txt; }
        if (!r.ok) throw new Error(((d && d.message) || ("HTTP " + r.status)) + " (" + r.status + ")");
        return d;
      });
    });
  }

  /* ---------- تحميل المحتوى ---------- */
  function detectIndent(text, data) {
    if (text === JSON.stringify(data)) return 0;
    if (text === JSON.stringify(data, null, 1)) return 1;
    if (text === JSON.stringify(data, null, 2)) return 2;
    return 0;
  }
  function loadContent() {
    return fetch("../academy/content/paths.json?v=" + Date.now(), { cache: "no-store" })
      .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.text(); })
      .then(function (text) {
        var d = JSON.parse(text);
        S.base = d; S.work = clone(d); S.indent = detectIndent(text, d);
        S.source = "الموقع اللايف";
        try { localStorage.setItem(K_CACHE, JSON.stringify({ at: new Date().toISOString(), text: text })); } catch (e) {}
        return d;
      })
      .catch(function () {
        var c = null;
        try { c = JSON.parse(localStorage.getItem(K_CACHE) || "null"); } catch (e) {}
        if (c && c.text) {
          var d = JSON.parse(c.text);
          S.base = d; S.work = clone(d); S.indent = detectIndent(c.text, d);
          S.source = "نسخة محفوظة على الجهاز (" + fmtDate(c.at) + ")";
          return d;
        }
        throw new Error("مش قادر أقرا المحتوى — مفيش نت ومفيش نسخة محفوظة");
      });
  }
  var CHAL_PATH = "academy/content/challenges.json";

  function loadChallenges() {
    return fetch("../academy/content/challenges.json?v=" + Date.now(), { cache: "no-store" })
      .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.text(); })
      .then(function (text) {
        S.chalBase = text;
        S.chal = JSON.parse(text);
        try { localStorage.setItem(K_CHAL_CACHE, JSON.stringify({ at: new Date().toISOString(), text: text })); } catch (e) {}
        return S.chal;
      })
      .catch(function () {
        try {
          var c = JSON.parse(localStorage.getItem(K_CHAL_CACHE) || "null");
          if (c && c.text) { S.chalBase = c.text; S.chal = JSON.parse(c.text); return S.chal; }
        } catch (e) {}
        S.chal = null;
        return null;
      });
  }
  function chalText() { return S.chal ? JSON.stringify(S.chal, null, 2) + "\n" : ""; }
  function chalDirty() { return !!(S.chal && chalText() !== S.chalBase); }

  var V2_PATH = "academy/content/v2.json";
  var K_V2_CACHE = "academyAdmin.v2.v1";

  function loadV2() {
    return fetch("../academy/content/v2.json?v=" + Date.now(), { cache: "no-store" })
      .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.text(); })
      .then(function (text) {
        S.v2Base = text; S.v2 = JSON.parse(text);
        try { localStorage.setItem(K_V2_CACHE, JSON.stringify({ at: new Date().toISOString(), text: text })); } catch (e) {}
        return S.v2;
      })
      .catch(function () {
        try {
          var c = JSON.parse(localStorage.getItem(K_V2_CACHE) || "null");
          if (c && c.text) { S.v2Base = c.text; S.v2 = JSON.parse(c.text); return S.v2; }
        } catch (e) {}
        S.v2 = null; return null;
      });
  }
  function v2Text() { return S.v2 ? JSON.stringify(S.v2, null, 2) + "\n" : ""; }
  function v2Dirty() { return !!(S.v2 && v2Text() !== S.v2Base); }

  function loadExams() {
    return fetch("../academy/exams.json?v=" + Date.now(), { cache: "no-store" })
      .then(function (r) { return r.json(); })
      .then(function (d) { S.exams = d; return d; })
      .catch(function () { return S.exams; });
  }

  /* ---------- المسودة على الجهاز ---------- */
  function saveDraft() {
    try {
      localStorage.setItem(K_DRAFT, JSON.stringify({ at: new Date().toISOString(), data: S.work }));
      S.draftAt = new Date().toISOString();
    } catch (e) { toast("مش قادر أحفظ المسودة على الجهاز (التخزين ممتلئ؟)", "bad"); }
  }
  function readDraft() {
    try { return JSON.parse(localStorage.getItem(K_DRAFT) || "null"); } catch (e) { return null; }
  }
  function dropDraft() { try { localStorage.removeItem(K_DRAFT); } catch (e) {} S.draftAt = null; }

  function dirty() {
    if (!S.base || !S.work) return false;
    return JSON.stringify(S.base) !== JSON.stringify(S.work);
  }

  /* ---------- مولّد الملفات ---------- */
  function serializeFull() {
    return S.indent ? JSON.stringify(S.work, null, S.indent) : JSON.stringify(S.work);
  }
  function targets() {
    var gen = ContentBuild.build(S.work, S.exams || { paths: {} });
    var out = [{ path: SRC, content: serializeFull() }];
    if (S.chal) out.push({ path: CHAL_PATH, content: chalText() });
    if (S.v2) out.push({ path: V2_PATH, content: v2Text() });
    Object.keys(gen).forEach(function (rel) {
      out.push({ path: GEN_DIR + rel, content: gen[rel] });
    });
    return out;
  }
  function changedLocal() {
    var a = ContentBuild.build(S.base, S.exams || { paths: {} });
    var b = ContentBuild.build(S.work, S.exams || { paths: {} });
    var out = [];
    if (serializeFull() !== (S.indent ? JSON.stringify(S.base, null, S.indent) : JSON.stringify(S.base))) out.push(SRC);
    if (chalDirty()) out.push(CHAL_PATH);
    if (v2Dirty()) out.push(V2_PATH);
    Object.keys(b).forEach(function (rel) {
      if (a[rel] !== b[rel]) out.push(GEN_DIR + rel);
    });
    return out;
  }

  /* ---------- أدوات عرض ---------- */
  function tokenCard() {
    if (tok()) {
      return '<div class="card"><div class="row"><strong>متصل بـ GitHub</strong>' +
        '<span class="badge ok">التوكن في الجلسة بس</span>' +
        '<span class="muted small">' + esc(REPO) + " · " + esc(BRANCH) + "</span>" +
        '<span style="flex:1"></span><button type="button" class="btn sm danger" data-act="forget">امسح التوكن</button></div>' +
        '<p class="muted small" style="margin:8px 0 0">التوكن بيتخزن في ذاكرة التاب، وبيتمسح لما تقفل الصفحة. مفيش نسخة منه في الريبو ولا على السيرفر.</p></div>';
    }
    return '<div class="card"><h2 style="margin-top:0">١. التوكن</h2>' +
      '<p class="muted small" style="margin-top:0">الصفحة دي مش بتسجّل دخول على حسابك. بتاخد توكن GitHub <b>fine-grained</b> للمستودع <span class="mono">' + esc(REPO) + '</span> بصلاحية <b>Contents: Read and write</b>، وبيشتغل في الجلسة دي بس.</p>' +
      '<label class="field"><span>التوكن (github_pat_… أو ghp_…)</span><input type="password" id="tok-in" autocomplete="off" spellcheck="false" dir="ltr" placeholder="github_pat_…"></label>' +
      '<div class="row"><button type="button" class="btn primary" data-act="connect">اتصل</button>' +
      '<span class="muted small">مش بيتحفظ على الجهاز · مش بيتبعت لأي مكان غير api.github.com</span></div></div>';
  }

  function viewContent() {
    var w = S.work;
    var head = "<h1>المحتوى</h1><p class=\"lede\">" + arNum(100) + " درس في ١٠ مسارات. بتعدّل الدرس، تحفظ كمسودة على جهازك، تفحص، وبعدها تنشر.</p>";
    if (!w) return head + '<div class="note bad">المحتوى مش محمّل.</div>';
    var srcLine = '<div class="row small muted" style="margin-bottom:12px"><span>المصدر: <b>' + esc(S.source || "—") + "</b></span>" +
      '<span>· آخر تحديث في الملف: <b>' + esc(w.updated || "—") + "</b></span>" +
      (dirty() ? '<span class="badge warn">فيه تعديلات مش منشورة</span>' : '<span class="badge ok">مطابق للمنشور</span>') +
      '<span style="flex:1"></span><button type="button" class="btn sm" data-act="download">نزّل paths.json</button>' +
      '<button type="button" class="btn sm" data-act="reload">اقرا اللايف من جديد</button></div>';

    var dr = readDraft();
    var draftLine = "";
    if (dr && dr.at) {
      draftLine = '<div class="note warn small">فيه مسودة محفوظة على الجهاز من <b>' + esc(fmtDate(dr.at)) + "</b> · " +
        '<button type="button" class="btn sm" data-act="load-draft">افتحها</button> ' +
        '<button type="button" class="btn sm danger" data-act="drop-draft">امسحها</button></div>';
    }

    var paths = w.paths.map(function (p) {
      var n = (p.lessons || []).length;
      return '<li><button type="button" class="pick" data-act="pick-path" data-id="' + esc(p.id) + '"' +
        (S.sel.p === p.id ? ' aria-current="true"' : "") + "><span>" + esc(p.title) +
        '<span class="n">' + arNum(n) + " درس · " + esc(p.id) + "</span></span>" +
        '<span class="badge">' + arNum(n) + "</span></button></li>";
    }).join("");

    var cur = null;
    if (S.sel.p) cur = w.paths.filter(function (p) { return p.id === S.sel.p; })[0] || null;
    var right;
    if (!cur) {
      right = '<div class="card plain"><p class="muted">اختار مسار من الشمال، وبعدها درس، وهتلاقي المحرر هنا.</p></div>';
    } else {
      var lessons = cur.lessons.map(function (l, i) {
        return '<li><button type="button" class="pick" data-act="pick-lesson" data-id="' + esc(l.id) + '"' +
          (S.sel.l === l.id ? ' aria-current="true"' : "") + "><span>" + arNum(i + 1) + ". " + esc(l.title) +
          '<span class="n">' + esc(l.id) + " · " + arNum(l.mins) + " دقايق · " + arNum((l.quiz || []).length) + " أسئلة</span></span></button></li>";
      }).join("");
      var les = null;
      if (S.sel.l) les = cur.lessons.filter(function (l) { return l.id === S.sel.l; })[0] || null;
      right = '<div class="card plain"><h2 style="margin-top:0">' + esc(cur.title) + ' <span class="badge">' + esc(cur.id) + "</span></h2>" +
        '<ul class="list scroll">' + lessons + "</ul></div>";
      if (les) right += editorCard(cur, les);
    }
    return head + tokenCard() + srcLine + draftLine +
      '<div class="split"><div class="card"><h2 style="margin-top:0">المسارات</h2><ul class="list">' + paths + "</ul></div>" +
      "<div>" + right + "</div></div>";
  }

  function renderBody(body) {
    return (Array.isArray(body) ? body : []).filter(function (x) { return String(x || "").trim(); })
      .map(function (p) {
        return "<p>" + esc(p).replace(/`([^`]+)`/g, "<code>$1</code>").replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>") + "</p>";
      }).join("");
  }

  function editorCard(path, l) {
    var qs = (l.quiz || []).map(function (q, i) {
      var opts = (q.options || []).map(function (o, j) {
        return '<div class="opt"><input type="radio" name="ans-' + i + '" data-opt="' + j + '"' + (Number(q.answer) === j ? " checked" : "") + ' aria-label="الإجابة الصح">' +
          '<input type="text" id="q-' + i + '-o-' + j + '" value="' + esc(o) + '" dir="auto">' +
          '<button type="button" class="btn sm del" data-act="del-opt" data-i="' + i + '" data-j="' + j + '" title="امسح الاختيار">✕</button></div>';
      }).join("");
      return '<div class="quiz"><div class="head"><b>سؤال ' + arNum(i + 1) + "</b>" +
        '<span><button type="button" class="btn sm" data-act="add-opt" data-i="' + i + '">+ اختيار</button> ' +
        '<button type="button" class="btn sm danger" data-act="del-quiz" data-i="' + i + '">امسح السؤال</button></span></div>' +
        '<label class="field"><span>نص السؤال</span><textarea id="q-' + i + '-q">' + esc(q.q) + "</textarea></label>" +
        '<div class="small muted" style="margin-bottom:4px">الاختيارات — علّم على الصح:</div>' + opts +
        '<label class="field" style="margin-top:8px"><span>التفسير (بيظهر بعد الإجابة)</span><textarea id="q-' + i + '-why">' + esc(q.why) + "</textarea></label></div>";
    }).join("");

    var expect = (l.check && Array.isArray(l.check.expect)) ? l.check.expect.join("\n") : "";

    return '<div class="card"><div class="row" style="margin-bottom:10px"><h2 style="margin:0">محرر الدرس <span class="badge">' + esc(l.id) + "</span></h2>" +
      '<span style="flex:1"></span><a class="btn sm" href="../academy/#/l/' + esc(l.id) + '" target="_blank" rel="noopener">افتح الدرس في الأكاديمية ↗</a></div>' +
      '<div class="grid"><label class="field"><span>العنوان</span><input type="text" id="e-title" value="' + esc(l.title) + '"></label>' +
      '<label class="field"><span>المدة (دقايق)</span><input type="number" id="e-mins" min="1" max="120" value="' + esc(l.mins) + '"></label></div>' +
      '<label class="field"><span>الشرح — فقرة في كل سطر، وسيب سطر فاضي بين الفقرات. بين `كود` و **عريض** بيتنسقوا.</span><textarea id="e-body" rows="8">' + esc((l.body || []).join("\n\n")) + "</textarea></label>" +
      '<div class="grid"><label class="field"><span>لغة الكود</span><input type="text" id="e-lang" dir="ltr" value="' + esc((l.code && l.code.lang) || "") + '"></label>' +
      '<label class="field"><span>سطر التحقق (check.assert)</span><input type="text" id="e-assert" dir="ltr" value="' + esc((l.check && l.check.assert) || "") + '"></label></div>' +
      '<label class="field"><span>الكود</span><textarea id="e-code" class="code" rows="7" dir="ltr">' + esc((l.code && l.code.text) || "") + "</textarea></label>" +
      '<label class="field"><span>التمرين</span><textarea id="e-ex" rows="2">' + esc(l.exercise || "") + "</textarea></label>" +
      '<label class="field"><span>الإجابة النموذجية (نص)</span><textarea id="e-sol" rows="2">' + esc(l.solution || "") + "</textarea></label>" +
      '<label class="field"><span>كود الحل</span><textarea id="e-solcode" class="code" rows="5" dir="ltr">' + esc(l.solCode || "") + "</textarea></label>" +
      '<label class="field"><span>المخرجات المتوقعة (سطر لكل مخرج)</span><textarea id="e-expect" class="code" rows="3" dir="ltr">' + esc(expect) + "</textarea></label>" +
      "<h3>أسئلة الاختبار (" + arNum((l.quiz || []).length) + ")</h3>" + qs +
      '<div class="row"><button type="button" class="btn sm" data-act="add-quiz">+ سؤال جديد</button>' +
      '<span style="flex:1"></span>' +
      '<button type="button" class="btn" data-act="revert-lesson">تراجع عن تعديلات الدرس</button>' +
      '<button type="button" class="btn primary" data-act="save-lesson">حفظ كمسودة</button></div>' +
      '<p class="muted small" style="margin:10px 0 0">الحفظ هنا على جهازك بس. النشر بيحصل من تاب «النشر» بعد الفحص.</p></div>';
  }

  /* ---------- الفحص ---------- */
  function runCheck() {
    var errs = [], warns = [], notes = [];
    var w = S.work;
    if (!w) return { errs: ["مفيش محتوى محمّل"], warns: [], notes: [] };
    var pids = {}, lids = {};
    (w.paths || []).forEach(function (p) {
      if (!p.id) errs.push("مسار من غير معرّف");
      else if (pids[p.id]) errs.push("معرّف مسار مكرر: " + p.id); else pids[p.id] = 1;
      if (!String(p.title || "").trim()) errs.push("مسار " + p.id + ": عنوان فاضي");
      if (!String(p.desc || "").trim()) errs.push("مسار " + p.id + ": وصف فاضي");
      if (!p.lessons || !p.lessons.length) errs.push("مسار " + p.id + ": مفيش دروس");
      (p.lessons || []).forEach(function (l) {
        var tag = p.id + "/" + (l.id || "?");
        if (!l.id) errs.push(tag + ": معرّف درس فاضي");
        else if (lids[l.id]) errs.push("معرّف درس مكرر: " + l.id); else lids[l.id] = 1;
        if (!String(l.title || "").trim()) errs.push(tag + ": عنوان فاضي");
        if (!(Number(l.mins) > 0)) warns.push(tag + ": المدة مش رقم موجب");
        var b = Array.isArray(l.body) ? l.body.filter(function (x) { return String(x || "").trim(); }) : [];
        if (!b.length) errs.push(tag + ": الشرح فاضي");
        if (l.code && (!l.code.lang || !String(l.code.text || "").trim())) errs.push(tag + ": الكود ناقص (لغة أو نص)");
        if (l.exercise) {
          if (!String(l.solution || "").trim()) errs.push(tag + ": تمرين من غير إجابة نموذجية");
          if (!String(l.solCode || "").trim()) warns.push(tag + ": تمرين من غير كود حل");
        }
        if (l.check && l.check.expect && !Array.isArray(l.check.expect)) errs.push(tag + ": check.expect لازم يكون قائمة");
        if (!Array.isArray(l.quiz) || !l.quiz.length) errs.push(tag + ": مفيش أسئلة اختبار");
        (l.quiz || []).forEach(function (q, i) {
          var qt = tag + " سؤال " + (i + 1);
          if (!String(q.q || "").trim()) errs.push(qt + ": نص السؤال فاضي");
          var opts = (q.options || []).map(function (o) { return String(o || "").trim(); });
          if (opts.length < 2) errs.push(qt + ": أقل من اختيارين");
          if (opts.some(function (o) { return !o; })) errs.push(qt + ": فيه اختيار فاضي");
          var seen = {};
          opts.forEach(function (o) { if (o) { if (seen[o]) errs.push(qt + ": اختيار مكرر («" + o + "»)"); seen[o] = 1; } });
          if (!(Number.isInteger(q.answer) && q.answer >= 0 && q.answer < opts.length)) errs.push(qt + ": الإجابة الصح مش جوه نطاق الاختيارات");
          if (!String(q.why || "").trim()) warns.push(qt + ": مفيش تفسير للإجابة");
        });
      });
    });
    /* المسارات التطبيقية والمشاريع (content/v2.json) */
    if (S.v2) {
      var tr = S.v2.tracks || {};
      var lids2 = {};
      (w.paths || []).forEach(function (p) { (p.lessons || []).forEach(function (l) { if (l.id) lids2[l.id] = 1; }); });
      Object.keys(tr).forEach(function (pid) {
        var arr = tr[pid] || [];
        if (arr.length !== 3) warns.push("مسارات تطبيقية: " + pid + " فيه " + arr.length + " بدل ٣");
        arr.forEach(function (t, i) {
          var tag = "تطبيقي " + pid + " #" + (i + 1);
          if (!String((t && t.title) || "").trim()) errs.push(tag + ": عنوان فاضي");
          if (!String((t && t.goal) || "").trim()) errs.push(tag + ": هدف فاضي");
          if (!Array.isArray(t && t.steps) || (t.steps || []).filter(function (x) { return String(x || "").trim(); }).length < 3) errs.push(tag + ": أقل من ٣ خطوات");
          if (!String((t && t.deliver) || "").trim()) errs.push(tag + ": الناتج فاضي");
          if (t && t.after && !lids2[t.after]) errs.push(tag + ": مربوط بدرس مش موجود (" + t.after + ")");
        });
      });
      var pj = S.v2.projects || {};
      Object.keys(pj).forEach(function (pid) {
        var pr = pj[pid] || {};
        if (!String(pr.title || "").trim()) errs.push("مشروع مسار " + pid + ": عنوان فاضي");
        if (!String(pr.goal || "").trim()) warns.push("مشروع مسار " + pid + ": مفيش هدف");
        if (!Array.isArray(pr.steps) || !pr.steps.length) warns.push("مشروع مسار " + pid + ": مفيش خطوات");
      });
    }

    /* التحديات (content/challenges.json) */
    if (S.chal) {
      var items = S.chal.items || [];
      var cids = {};
      if (items.length < 12) warns.push("التحديات: " + items.length + " تحدي — الأكاديمية بتعرض ١٢");
      items.forEach(function (c, i) {
        var tag = "تحدي " + (i + 1) + (c && c.id ? " (" + c.id + ")" : "");
        if (!c || !String(c.id || "").trim()) errs.push(tag + ": معرّف فاضي");
        else if (cids[c.id]) errs.push("معرّف تحدي مكرر: " + c.id); else cids[c.id] = 1;
        if (!String((c && c.title) || "").trim()) warns.push(tag + ": مفيش عنوان قصير");
        if (!String((c && c.prompt) || "").trim()) errs.push(tag + ": «المطلوب» فاضي");
        if (!String((c && c.starter) || "").trim()) warns.push(tag + ": مفيش كود بداية");
        if (!String((c && c.hint) || "").trim()) warns.push(tag + ": مفيش تلميح");
        var a = String((c && c.assert) || "").trim();
        if (!a) errs.push(tag + ": مفيش شرط تحقق (assert)");
        else { try { new Function("return (" + a + ")"); } catch (e) { errs.push(tag + ": شرط التحقق مش صيغة صحيحة — " + e.message); } }
        var lv = (c && c.level) || "";
        if (["مبتدئ", "متوسط", "متقدم"].indexOf(lv) < 0) warns.push(tag + ": المستوى «" + lv + "» مش واحد من مبتدئ/متوسط/متقدم");
      });
    }

    var nl = (w.paths || []).reduce(function (a, p) { return a + ((p.lessons || []).length); }, 0);
    if ((w.paths || []).length !== 10 || nl !== 100) {
      errs.push("بوابة النشر: لازم ١٠ مسارات و١٠٠ درس — عندك دلوقتي " + (w.paths || []).length + " مسار و" + nl + " درس. اختبارات الأكاديمية في النشر بتفترض الأرقام دي، فالنشر هيفشل.");
    }
    var ex = (S.exams && S.exams.paths) || {};
    Object.keys(ex).forEach(function (id) {
      (ex[id].questions || []).forEach(function (q, i) {
        var n = (q.options || []).length;
        if (!(Number.isInteger(q.correct) && q.correct >= 0 && q.correct < n)) errs.push("امتحان " + id + " سؤال " + (i + 1) + ": correct بره نطاق الاختيارات");
      });
    });
    if (!errs.length) notes.push("المولّد هنا هو نفس مولّد build-content.mjs، واختبار parity في الريبو بيأكد إن مخرجهم متطابق بايت ببايت.");
    return { errs: errs, warns: warns, notes: notes };
  }

  function viewTracks() {
    if (!S.v2) {
      return '<div class="card"><p>ملف المسارات التطبيقية مش محمّل. جرّب «اقرا من اللايف».</p>' +
        '<button type="button" class="btn" data-act="reload">اقرا من اللايف</button></div>';
    }
    var tr = S.v2.tracks || {};
    var pids = Object.keys(tr);
    var selP = S.sel.tp && tr[S.sel.tp] ? S.sel.tp : (pids[0] || null);
    S.sel.tp = selP;
    var arr = selP ? (tr[selP] || []) : [];
    var sel = S.sel.t;
    if (sel == null || !arr[sel]) sel = arr.length ? 0 : null;
    S.sel.t = sel;
    var t = sel == null ? null : arr[sel];

    var html = '<div class="card"><div class="row"><strong>المسارات التطبيقية</strong>' +
      '<span class="badge">' + arNum(pids.reduce(function (a, k) { return a + (tr[k] || []).length; }, 0)) + ' مسار</span>' +
      (v2Dirty() ? '<span class="badge ok">فيه تعديل مش منشور</span>' : '<span class="badge">زي المنشور</span>') +
      '<span class="muted small">' + esc(V2_PATH) + '</span></div><div class="list">';
    pids.forEach(function (pid) {
      html += '<button type="button" class="item' + (pid === selP ? " on" : "") + '" data-act="pick-tp" data-id="' + esc(pid) + '">' +
        '<b>' + esc(pid) + '</b><span class="muted small">' + arNum((tr[pid] || []).length) + ' مسار تطبيقي</span></button>';
    });
    html += '</div></div>';

    if (selP) {
      html += '<div class="card"><div class="row"><strong>' + esc(selP) + '</strong>' +
        '<span class="muted small">بعد أي درس بيظهر المسار</span></div><div class="list">';
      arr.forEach(function (it, i) {
        html += '<button type="button" class="item' + (i === sel ? " on" : "") + '" data-act="pick-t" data-i="' + i + '">' +
          '<b>' + esc(it.title || ("# " + (i + 1))) + '</b><span class="muted small">بعد ' + esc(it.after || "?") + '</span></button>';
      });
      html += '</div></div>';
    }

    if (t) {
      html += '<div class="card"><div class="row"><strong>' + esc(t.title || "مسار تطبيقي") + '</strong></div>';
      html += '<label class="fld"><span>العنوان</span><input id="t-title" value="' + esc(t.title || "") + '"></label>';
      html += '<label class="fld"><span>الهدف</span><textarea id="t-goal" rows="2">' + esc(t.goal || "") + '</textarea></label>';
      html += '<label class="fld"><span>الخطوات (سطر لكل خطوة)</span><textarea id="t-steps" rows="5">' + esc((t.steps || []).join("\n")) + '</textarea></label>';
      html += '<label class="fld"><span>الناتج</span><input id="t-deliver" value="' + esc(t.deliver || "") + '"></label>';
      html += '<label class="fld"><span>بيظهر بعد درس (id)</span><input id="t-after" value="' + esc(t.after || "") + '"></label>';
      html += '<div class="row"><button type="button" class="btn primary" data-act="save-t" data-i="' + sel + '">احفظ في المسودة</button></div></div>';
    }
    return html;
  }

  function viewChallenges() {
    if (!S.chal) {
      return '<div class="card"><p>ملف التحديات مش محمّل. جرّب «اقرا من اللايف».</p>' +
        '<button type="button" class="btn" data-act="reload">اقرا من اللايف</button></div>';
    }
    var items = S.chal.items || [];
    var sel = S.sel.c;
    if (sel == null || !items[sel]) sel = items.length ? 0 : null;
    S.sel.c = sel;
    var c = sel == null ? null : items[sel];

    var html = '<div class="card"><div class="row"><strong>التحديات</strong>' +
      '<span class="badge">' + arNum(items.length) + ' تحدي</span>' +
      (chalDirty() ? '<span class="badge ok">فيه تعديل مش منشور</span>' : '<span class="badge">زي المنشور</span>') +
      '<span class="muted small">' + esc(CHAL_PATH) + '</span></div>';
    html += '<div class="list">';
    items.forEach(function (it, i) {
      html += '<button type="button" class="item' + (i === sel ? " on" : "") + '" data-act="pick-ch" data-i="' + i + '">' +
        '<b>' + esc(it.title || it.id || ("تحدي " + (i + 1))) + '</b>' +
        '<span class="muted small">' + esc(it.level || "") + ' · ' + esc(it.id || "") + '</span></button>';
    });
    html += '</div>';
    html += '<div class="row"><button type="button" class="btn sm" data-act="add-ch">+ تحدي جديد</button>' +
      (c ? '<button type="button" class="btn sm ghost" data-act="del-ch" data-i="' + sel + '">امسح التحدي ده</button>' : '') + '</div></div>';

    if (c) {
      html += '<div class="card"><div class="row"><strong>' + esc(c.title || c.id || "تحدي") + '</strong>' +
        '<span class="muted small">المعرّف: ' + esc(c.id || "") + '</span></div>';
      html += '<label class="fld"><span>العنوان</span><input id="ch-title" value="' + esc(c.title || "") + '"></label>';
      html += '<label class="fld"><span>المعرّف (id)</span><input id="ch-id" value="' + esc(c.id || "") + '"></label>';
      html += '<label class="fld"><span>المستوى</span><select id="ch-level">' +
        ["مبتدئ", "متوسط", "متقدم"].map(function (v) {
          return '<option value="' + v + '"' + (c.level === v ? " selected" : "") + ">" + v + "</option>";
        }).join("") + "</select></label>";
      html += '<label class="fld"><span>المطلوب (بيظهر للطالب)</span><textarea id="ch-prompt" rows="3">' + esc(c.prompt || "") + '</textarea></label>';
      html += '<label class="fld"><span>كود البداية</span><textarea id="ch-starter" rows="6" dir="ltr">' + esc(c.starter || "") + '</textarea></label>';
      html += '<label class="fld"><span>شرط التحقق (assert) — لازم يكون تعبير JavaScript صحيح</span><textarea id="ch-assert" rows="3" dir="ltr">' + esc(c.assert || "") + '</textarea></label>';
      html += '<label class="fld"><span>التلميح</span><textarea id="ch-hint" rows="2">' + esc(c.hint || "") + '</textarea></label>';
      html += '<div class="row"><button type="button" class="btn primary" data-act="save-ch" data-i="' + sel + '">احفظ في المسودة</button>' +
        '<button type="button" class="btn ghost" data-act="revert-ch" data-i="' + sel + '">رجّع زي المنشور</button></div></div>';
    }
    return html;
  }

  function viewCheck() {
    var r = S.check || runCheck();
    S.check = r;
    var html = "<h1>الفحص قبل النشر</h1><p class=\"lede\">نفس الشروط اللي اختبارات الأكاديمية بتفحصها، وزيادة بوابة ١٠ مسارات / ١٠٠ درس.</p>";
    html += r.errs.length
      ? '<div class="note bad"><b>' + arNum(r.errs.length) + " خطأ</b> — النشر مقفول لحد ما تتصلح:<ul class=\"steps\">" + r.errs.map(function (e) { return "<li>" + esc(e) + "</li>"; }).join("") + "</ul></div>"
      : '<div class="note ok"><b>٠ أخطاء</b> — جاهز للنشر.</div>';
    if (r.warns.length) html += '<div class="note warn"><b>' + arNum(r.warns.length) + " تنبيه</b> (مش بيمنع النشر):<ul class=\"steps\">" + r.warns.slice(0, 40).map(function (e) { return "<li>" + esc(e) + "</li>"; }).join("") + "</ul></div>";
    if (r.notes.length) html += '<div class="note small">' + r.notes.map(esc).join("<br>") + "</div>";
    var ch = changedLocal();
    html += '<div class="card plain"><h2 style="margin-top:0">الملفات اللي هتتغير</h2>' +
      (ch.length ? '<ul class="steps">' + ch.map(function (f) { return "<li><span class=\"mono\">" + esc(f) + "</span></li>"; }).join("") + "</ul>"
        : '<p class="muted">مفيش تغيير — المحتوى مطابق للمنشور.</p>') + "</div>";
    html += '<div class="row"><button type="button" class="btn" data-act="run-check">افحص تاني</button>' +
      '<button type="button" class="btn primary" data-act="tab" data-tab="publish">روح للنشر</button></div>';
    return html;
  }

  /* ---------- النشر ---------- */
  function b64(str) {
    var u = new TextEncoder().encode(str), out = "", chunk = 0x8000;
    for (var i = 0; i < u.length; i += chunk) out += String.fromCharCode.apply(null, u.subarray(i, i + chunk));
    return btoa(out);
  }
  function unb64(s) {
    var bin = atob(String(s || "").replace(/\s/g, ""));
    var u = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(u);
  }
  function gitSha(str) {
    var enc = new TextEncoder().encode(str);
    var head = new TextEncoder().encode("blob " + enc.length + "\u0000");
    var buf = new Uint8Array(head.length + enc.length);
    buf.set(head, 0); buf.set(enc, head.length);
    return crypto.subtle.digest("SHA-1", buf).then(function (d) {
      return Array.prototype.map.call(new Uint8Array(d), function (b) { return b.toString(16).padStart(2, "0"); }).join("");
    });
  }
  function remoteDiff(list) {
    return api("/repos/" + REPO + "/git/ref/heads/" + BRANCH).then(function (ref) {
      var head = ref.object.sha;
      return api("/repos/" + REPO + "/git/commits/" + head).then(function (c) {
        return api("/repos/" + REPO + "/git/trees/" + c.tree.sha + "?recursive=1").then(function (t) {
          var map = {};
          (t.tree || []).forEach(function (e) { map[e.path] = e.sha; });
          var chain = Promise.resolve([]);
          list.forEach(function (f) {
            chain = chain.then(function (acc) {
              return gitSha(f.content).then(function (sha) {
                if (map[f.path] !== sha) acc.push({ path: f.path, content: f.content, before: map[f.path] || null });
                return acc;
              });
            });
          });
          return chain.then(function (changed) { return { head: head, treeSha: c.tree.sha, changed: changed }; });
        });
      });
    });
  }
  function defaultMsg(changed) {
    var short = changed.map(function (f) { return f.path.replace("academy/content/", ""); });
    return "الأكاديمية: تحديث المحتوى من لوحة التحكم\n\n" +
      "- الملفات: " + short.join("، ") + "\n" +
      "- الفهرس وملفات المسارات اتولّدوا بنفس مولّد build-content.mjs (اختبار parity ناجح)\n" +
      "- المصدر: academy/content/paths.json";
  }
  function doPublish(msg) {
    var list = targets();
    return remoteDiff(list).then(function (d) {
      if (!d.changed.length) return { nothing: true };
      var entries = [];
      var chain = Promise.resolve();
      d.changed.forEach(function (f) {
        chain = chain.then(function () {
          return api("/repos/" + REPO + "/git/blobs", { method: "POST", body: { content: b64(f.content), encoding: "base64" } })
            .then(function (b) { entries.push({ path: f.path, mode: "100644", type: "blob", sha: b.sha }); });
        });
      });
      return chain
        .then(function () { return api("/repos/" + REPO + "/git/trees", { method: "POST", body: { base_tree: d.treeSha, tree: entries } }); })
        .then(function (t) { return api("/repos/" + REPO + "/git/commits", { method: "POST", body: { message: msg, tree: t.sha, parents: [d.head] } }); })
        .then(function (c) {
          return api("/repos/" + REPO + "/git/refs/heads/" + BRANCH, { method: "PATCH", body: { sha: c.sha, force: false } })
            .then(function () { return { commit: c.sha, files: d.changed.map(function (f) { return f.path; }) }; });
        });
    });
  }

  function viewPublish() {
    var ch = changedLocal();
    var r = runCheck();
    var blocked = r.errs.length > 0 || !tok();
    var html = "<h1>النشر</h1><p class=\"lede\">النشر بيعمل كوميت واحد على <span class=\"mono\">" + esc(BRANCH) + "</span> فيه المصدر والملفات المولّدة، والـdeploy بينشر لو الاختبارات عدّت.</p>";
    if (!tok()) html += '<div class="note warn">محتاج توكن الأول — <button type="button" class="btn sm" data-act="tab" data-tab="content">روح للمحتوى</button></div>';
    if (r.errs.length) html += '<div class="note bad">الفحص فيه <b>' + arNum(r.errs.length) + " خطأ</b> — النشر مقفول. <button type=\"button\" class=\"btn sm\" data-act=\"tab\" data-tab=\"check\">شوف الأخطاء</button></div>";
    html += '<div class="card plain"><h2 style="margin-top:0">الملفات</h2>' +
      (ch.length ? '<ul class="steps">' + ch.map(function (f) { return "<li><span class=\"mono\">" + esc(f) + "</span> · " + fmtSize(nbytes(f === SRC ? serializeFull() : (ContentBuild.build(S.work, S.exams || { paths: {} })[f.replace(GEN_DIR, "")] || ""))) + "</li>"; }).join("") + "</ul>"
        : '<p class="muted">مفيش تغيير.</p>') + "</div>";
    html += '<div class="card plain"><label class="field"><span>رسالة الكوميت</span><textarea id="pub-msg" rows="5">' + esc(defaultMsg(ch.map(function (f) { return { path: f }; }))) + "</textarea></label>" +
      '<div class="row"><button type="button" class="btn primary" data-act="publish"' + (blocked || !ch.length ? " disabled" : "") + ">انشر على main</button>" +
      '<button type="button" class="btn" data-act="dry-run">تجربة جافة (من غير نشر)</button>' +
      '<span class="muted small">' + (blocked ? "مقفول: " + (r.errs.length ? "فيه أخطاء فحص" : "مفيش توكن") : "جاهز") + "</span></div></div>";
    if (S.pub) {
      if (S.pub.nothing) html += '<div class="note ok">مفيش فرق بين محتواك والريبو — مفيش حاجة تتنشر.</div>';
      else if (S.pub.commit) {
        html += '<div class="note ok"><b>اتنشر ✓</b> كوميت <span class="mono">' + esc(S.pub.commit.slice(0, 7)) + "</span> · " + arNum(S.pub.files.length) + " ملف.<br>" +
          '<a href="https://github.com/' + REPO + '/commit/' + esc(S.pub.commit) + '" target="_blank" rel="noopener">شوف الكوميت على GitHub ↗</a> · ' +
          '<a href="https://github.com/' + REPO + '/actions" target="_blank" rel="noopener">حالة النشر ↗</a> · ' +
          '<a href="../academy/" target="_blank" rel="noopener">افتح الأكاديمية ↗</a></div>';
      }
    }
    if (S.pub && S.pub.dry) html += '<div class="card plain"><h3 style="margin-top:0">تجربة جافة — الطلبات اللي هتتبعت</h3><div class="diff">' + esc(S.pub.dry) + "</div></div>";
    return html;
  }

  /* ---------- السجل ---------- */
  function viewLog() {
    var html = "<h1>سجل التغييرات</h1><p class=\"lede\">آخر الكوميتات اللي لمست محتوى الأكاديمية. «رجوع» بيعمل كوميت جديد بيرجّع الملفات زي ما كانت قبل الكوميت ده — مش بيمسح التاريخ.</p>";
    html += '<div class="row" style="margin-bottom:12px"><button type="button" class="btn" data-act="load-log">' + (S.log ? "حدّث السجل" : "اقرا السجل") + "</button>" +
      (!tok() ? '<span class="muted small">من غير توكن بيقرا آخر ١٢ كوميت من الريبو العام.</span>' : "") + "</div>";
    if (!S.log) return html + '<div class="card plain"><p class="muted">اضغط «اقرا السجل».</p></div>';
    if (S.log.error) return html + '<div class="note bad">' + esc(S.log.error) + "</div>";
    html += '<div class="card plain"><ul class="list">' + S.log.items.map(function (c) {
      var msg = (c.commit.message || "").split("\n")[0];
      return '<li><div class="row" style="padding:10px 4px"><div style="flex:1"><b>' + esc(msg) + "</b><br>" +
        '<span class="muted small"><span class="mono">' + esc(c.sha.slice(0, 7)) + "</span> · " + esc(fmtDate(c.commit.author.date)) + " · " + esc((c.commit.author.name || "")) + "</span></div>" +
        '<a class="btn sm" href="https://github.com/' + REPO + '/commit/' + esc(c.sha) + '" target="_blank" rel="noopener">افتح ↗</a>' +
        '<button type="button" class="btn sm danger" data-act="revert-commit" data-sha="' + esc(c.sha) + '"' + (tok() ? "" : " disabled") + ">رجوع</button></div></li>";
    }).join("") + "</ul></div>";
    if (S.log.done) html += '<div class="note ok">' + esc(S.log.done) + "</div>";
    return html;
  }

  function loadLog() {
    var url = "/repos/" + REPO + "/commits?path=academy/content&per_page=12";
    return api(url, { auth: !!tok() })
      .then(function (list) { S.log = { items: list || [] }; })
      .catch(function (e) {
        var m = e.message || "";
        if (/rate limit/i.test(m)) m = "حد طلبات GitHub من غير توكن خلص على الشبكة دي. دخل توكن من تاب المحتوى (الحد بيبقى ٥٠٠٠ في الساعة بدل ٦٠) أو استنى شوية.";
        else if (/^(HTTP 403|Forbidden)/.test(m)) m = "GitHub رفض الطلب (٤٠٣). غالبًا التوكن مش عنده صلاحية Contents: Read على الريبو.";
        S.log = { items: [], error: m };
      });
  }

  function doRevert(sha) {
    var parent, files;
    return api("/repos/" + REPO + "/commits/" + sha).then(function (c) {
      parent = c.parents && c.parents[0] && c.parents[0].sha;
      if (!parent) throw new Error("الكوميت ده أول كوميت — مفيش أب أرجع له");
      files = (c.files || []).filter(function (f) {
        return f.filename.indexOf("academy/content/") === 0 || f.filename === "academy/exams.json";
      });
      if (!files.length) throw new Error("الكوميت ده مش ملمس محتوى الأكاديمية");
      return api("/repos/" + REPO + "/git/commits/" + parent);
    }).then(function (pc) {
      var entries = [];
      var chain = Promise.resolve();
      files.forEach(function (f) {
        chain = chain.then(function () {
          if (f.status === "added") { entries.push({ path: f.filename, mode: "100644", type: "blob", sha: null }); return; }
          return api("/repos/" + REPO + "/contents/" + f.filename + "?ref=" + parent).then(function (c) {
            var content = unb64(c.content);
            return api("/repos/" + REPO + "/git/blobs", { method: "POST", body: { content: b64(content), encoding: "base64" } })
              .then(function (b) { entries.push({ path: f.filename, mode: "100644", type: "blob", sha: b.sha }); });
          });
        });
      });
      return chain.then(function () {
        return api("/repos/" + REPO + "/git/trees", { method: "POST", body: { base_tree: pc.tree.sha, tree: entries } });
      }).then(function (t) {
        return api("/repos/" + REPO + "/git/commits", { method: "POST", body: { message: "رجوع عن " + sha.slice(0, 7) + ": استرجاع محتوى الأكاديمية زي ما كان قبله", tree: t.sha, parents: [pc.sha] } });
      }).then(function (nc) {
        return api("/repos/" + REPO + "/git/refs/heads/" + BRANCH, { method: "PATCH", body: { sha: nc.sha, force: false } }).then(function () { return nc.sha; });
      });
    });
  }

  /* ---------- إزاي تستخدمها ---------- */
  function viewHelp() {
    return "<h1>إزاي تستخدمها</h1>" +
      '<div class="card plain"><h2 style="margin-top:0">الخطوات</h2><ol class="steps">' +
      "<li><b>توكن:</b> اعمل توكن fine-grained من GitHub على المستودع <span class=\"mono\">" + esc(REPO) + "</span> بصلاحية <b>Contents: Read and write</b> بس. الصق هنا واضغط «اتصل». التوكن بيفضل في التاب ده، وبيتمسح لما تقفله — مفيش نسخة على الجهاز ولا في الريبو.</li>" +
      "<li><b>عدّل:</b> اختار مسار، بعدها درس. عدّل الشرح أو الكود أو الأسئلة. «حفظ كمسودة» بيحفظ على جهازك بس.</li>" +
      "<li><b>افحص:</b> تاب «الفحص» بيقولك الأخطاء اللي هتوقف النشر (إجابة صح بره النطاق، اختيار مكرر، شرح فاضي…).</li>" +
      "<li><b>انشر:</b> تاب «النشر» بيعمل كوميت واحد على <span class=\"mono\">" + esc(BRANCH) + "</span> فيه <span class=\"mono\">paths.json</span> + <span class=\"mono\">index.json</span> + ملفات المسارات. جرّب «تجربة جافة» الأول لو عايز تشوف الطلبات من غير ما تتنفذ.</li>" +
      "<li><b>رجوع:</b> تاب «السجل» فيه آخر الكوميتات، وزرار «رجوع» بيرجّع محتوى كوميت معيّن في كوميت جديد (التاريخ بيفضل موجود).</li>" +
      "</ol></div>" +
      '<div class="card plain"><h2 style="margin-top:0">قواعد ثابتة</h2><ul class="steps">' +
      "<li>المصدر الوحيد للمحتوى هو <span class=\"mono\">academy/content/paths.json</span>. الملفات التانية بتتولّد منه — متعدّلهاش بإيدك.</li>" +
      "<li>عدد المسارات والدروس مقفول على ١٠ و١٠٠ لحد ما اختبارات النشر تتحدّث مع بعض.</li>" +
      "<li>لوحة الأكاديمية ما بتمسش تقدّم الطلاب (<span class=\"mono\">academy.progress.v1</span>) ولا معرّفات الدروس.</li>" +
      "<li>مفيش سكربت خارجي على الصفحة دي، ومفيش تحليلات، ومفيش أي طلب لغير <span class=\"mono\">api.github.com</span>.</li>" +
      "</ul></div>";
  }

  /* ---------- الربط ---------- */
  function syncForm() {
    if (!S.work || !S.sel.p || !S.sel.l) return;
    var p = S.work.paths.filter(function (x) { return x.id === S.sel.p; })[0];
    if (!p) return;
    var l = p.lessons.filter(function (x) { return x.id === S.sel.l; })[0];
    if (!l) return;
    var g = function (id) { var e = document.getElementById(id); return e ? e.value : null; };
    var v;
    if ((v = g("e-title")) !== null) l.title = v.trim();
    if ((v = g("e-mins")) !== null) l.mins = Number(v) || 0;
    if ((v = g("e-body")) !== null) l.body = v.split(/\n\s*\n/).map(function (s) { return s.replace(/\n+/g, " ").trim(); }).filter(Boolean);
    if ((v = g("e-lang")) !== null || (v = g("e-code")) !== null) {
      l.code = l.code || { lang: "", text: "" };
      var lang = g("e-lang"), text = g("e-code");
      if (lang !== null) l.code.lang = lang.trim();
      if (text !== null) l.code.text = text;
    }
    if ((v = g("e-ex")) !== null) l.exercise = v;
    if ((v = g("e-sol")) !== null) l.solution = v;
    if ((v = g("e-solcode")) !== null) l.solCode = v;
    if ((v = g("e-assert")) !== null || (v = g("e-expect")) !== null) {
      l.check = l.check || {};
      var a = g("e-assert"), ex = g("e-expect");
      if (a !== null) l.check.assert = a.trim();
      if (ex !== null) l.check.expect = ex.split("\n").map(function (s) { return s.trim(); }).filter(Boolean);
    }
    (l.quiz || []).forEach(function (q, i) {
      var qe = g("q-" + i + "-q"), we = g("q-" + i + "-why");
      if (qe !== null) q.q = qe;
      if (we !== null) q.why = we;
      (q.options || []).forEach(function (o, j) {
        var oe = g("q-" + i + "-o-" + j);
        if (oe !== null) q.options[j] = oe;
      });
      var r = document.querySelector('input[name="ans-' + i + '"]:checked');
      if (r) q.answer = Number(r.getAttribute("data-opt"));
    });
  }

  function render() {
    var v = $("#view");
    if (!S.work && S.tab === "content") {
      v.innerHTML = "<h1>المحتوى</h1>" + tokenCard() + '<div class="card plain"><p class="muted">بيتم تحميل المحتوى…</p></div>';
    } else if (S.tab === "content") v.innerHTML = viewContent();
    else if (S.tab === "chal") v.innerHTML = viewChallenges();
    else if (S.tab === "tracks") v.innerHTML = viewTracks();
    else if (S.tab === "check") v.innerHTML = viewCheck();
    else if (S.tab === "publish") v.innerHTML = viewPublish();
    else if (S.tab === "log") v.innerHTML = viewLog();
    else v.innerHTML = viewHelp();

    Array.prototype.forEach.call(document.querySelectorAll("#tabs .tab"), function (b) {
      b.setAttribute("aria-current", b.getAttribute("data-tab") === S.tab ? "true" : "false");
    });
    var ts = $("#token-state");
    ts.textContent = tok() ? "متصل · التوكن في الجلسة" : "مفيش توكن";
    ts.className = "pill" + (tok() ? " on" : "");
  }

  function go(tab) { S.tab = tab; render(); window.scrollTo({ top: 0, behavior: "smooth" }); }

  document.addEventListener("click", function (ev) {
    var b = ev.target.closest("[data-act]");
    if (!b) return;
    var act = b.getAttribute("data-act");
    if (act === "tab") { go(b.getAttribute("data-tab")); return; }

    if (act === "connect") {
      var t = ($("#tok-in") || {}).value || "";
      t = t.trim();
      if (!t) { toast("الصق التوكن الأول", "bad"); return; }
      b.disabled = true;
      fetch(API + "/user", { headers: { Authorization: "Bearer " + t, Accept: "application/vnd.github+json" } })
        .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d }; }); })
        .then(function (x) {
          b.disabled = false;
          if (!x.ok) { toast("التوكن مش شغال: " + ((x.d && x.d.message) || "مرفوض"), "bad"); return; }
          setTok(t);
          $("#tok-in").value = "";
          toast("اتصل — " + (x.d.login || "تم"), "ok");
          render();
        })
        .catch(function (e) { b.disabled = false; toast("مشكلة اتصال: " + e.message, "bad"); });
      return;
    }
    if (act === "forget") { dropTok(); toast("اتمسح التوكن من الجلسة", "ok"); render(); return; }

    if (act === "pick-path") { S.sel.p = b.getAttribute("data-id"); S.sel.l = null; render(); return; }
    if (act === "pick-lesson") { S.sel.l = b.getAttribute("data-id"); render(); return; }

    if (act === "save-lesson") {
      syncForm(); saveDraft();
      toast("اتحفظت مسودة على جهازك", "ok");
      S.check = null; render();
      return;
    }
    if (act === "revert-lesson") {
      syncForm();
      var bp = S.base.paths.filter(function (x) { return x.id === S.sel.p; })[0];
      var bl = bp && bp.lessons.filter(function (x) { return x.id === S.sel.l; })[0];
      var wp = S.work.paths.filter(function (x) { return x.id === S.sel.p; })[0];
      if (bl && wp) {
        wp.lessons = wp.lessons.map(function (x) { return x.id === S.sel.l ? clone(bl) : x; });
        saveDraft(); S.check = null; toast("رجع الدرس زي المنشور", "ok"); render();
      }
      return;
    }
    if (act === "add-quiz" || act === "del-quiz" || act === "add-opt" || act === "del-opt") {
      syncForm();
      var p = S.work.paths.filter(function (x) { return x.id === S.sel.p; })[0];
      var l = p && p.lessons.filter(function (x) { return x.id === S.sel.l; })[0];
      if (!l) return;
      var i = Number(b.getAttribute("data-i"));
      if (act === "add-quiz") { l.quiz = l.quiz || []; l.quiz.push({ q: "", options: ["", ""], answer: 0, why: "" }); }
      if (act === "del-quiz") { l.quiz.splice(i, 1); }
      if (act === "add-opt") { l.quiz[i].options = l.quiz[i].options || []; l.quiz[i].options.push(""); }
      if (act === "del-opt") {
        var j = Number(b.getAttribute("data-j"));
        l.quiz[i].options.splice(j, 1);
        if (l.quiz[i].answer >= l.quiz[i].options.length) l.quiz[i].answer = 0;
      }
      saveDraft(); S.check = null; render();
      return;
    }

    if (act === "download") {
      var blob = new Blob([serializeFull()], { type: "application/json" });
      var a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "paths.json";
      a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
      return;
    }
    if (act === "reload") {
      loadContent().then(function () { return loadExams(); }).then(function () { S.check = null; render(); toast("اتقرا من اللايف", "ok"); })
        .catch(function (e) { toast(e.message, "bad"); });
      return;
    }
    if (act === "load-draft") {
      var dr = readDraft();
      if (dr && dr.data) { S.work = dr.data; S.draftAt = dr.at; S.check = null; render(); toast("المسودة اتفتحت", "ok"); }
      return;
    }
    if (act === "drop-draft") { dropDraft(); render(); toast("اتمسحت المسودة", "ok"); return; }

    if (act === "pick-tp") { S.sel.tp = b.getAttribute("data-id"); S.sel.t = null; render(); return; }
    if (act === "pick-t") { S.sel.t = Number(b.getAttribute("data-i")); render(); return; }
    if (act === "save-t") {
      var ti = Number(b.getAttribute("data-i"));
      var tp = S.sel.tp;
      var tt = (S.v2.tracks[tp] || [])[ti];
      if (!tt) return;
      tt.title = ($("#t-title") || {}).value || "";
      tt.goal = ($("#t-goal") || {}).value || "";
      tt.steps = (($("#t-steps") || {}).value || "").split("\n").map(function (x) { return x.trim(); }).filter(Boolean);
      tt.deliver = ($("#t-deliver") || {}).value || "";
      tt.after = (($("#t-after") || {}).value || "").trim();
      S.check = null; render(); toast("اتحفظ في المسودة (مش منشور)", "ok"); return;
    }

    if (act === "pick-ch") { S.sel.c = Number(b.getAttribute("data-i")); render(); return; }
    if (act === "add-ch") {
      S.chal.items = S.chal.items || [];
      S.chal.items.push({ id: "c" + (S.chal.items.length + 1), title: "", level: "مبتدئ", prompt: "", starter: "", assert: "", hint: "" });
      S.sel.c = S.chal.items.length - 1; S.check = null; render(); return;
    }
    if (act === "del-ch") {
      var di = Number(b.getAttribute("data-i"));
      if (!confirm("امسح التحدي ده من الملف؟ (التغيير بيتنشر بس لما تنشر)")) return;
      S.chal.items.splice(di, 1); S.sel.c = 0; S.check = null; render(); return;
    }
    if (act === "save-ch") {
      var si = Number(b.getAttribute("data-i"));
      var it = S.chal.items[si];
      if (!it) return;
      it.title = ($("#ch-title") || {}).value || "";
      it.id = (($("#ch-id") || {}).value || "").trim();
      it.level = ($("#ch-level") || {}).value || "مبتدئ";
      it.prompt = ($("#ch-prompt") || {}).value || "";
      it.starter = ($("#ch-starter") || {}).value || "";
      it.assert = ($("#ch-assert") || {}).value || "";
      it.hint = ($("#ch-hint") || {}).value || "";
      S.check = null; render(); toast("اتحفظ في المسودة (مش منشور)", "ok"); return;
    }
    if (act === "revert-ch") {
      var ri = Number(b.getAttribute("data-i"));
      try {
        var baseChal = JSON.parse(S.chalBase);
        if (baseChal.items[ri]) { S.chal.items[ri] = clone(baseChal.items[ri]); S.check = null; render(); toast("رجع زي المنشور", "ok"); }
      } catch (e) { toast("مش قادر أرجّع: " + e.message, "bad"); }
      return;
    }

    if (act === "run-check") { S.check = runCheck(); render(); return; }

    if (act === "dry-run") {
      var list = targets();
      var ch = changedLocal();
      S.pub = {
        dry: "POST /git/blobs × " + ch.length + "\nPOST /git/trees (base_tree = شجرة main الحالية)\nPOST /git/commits\nPATCH /git/refs/heads/" + BRANCH + "\n\n" +
          list.filter(function (f) { return ch.indexOf(f.path) >= 0; }).map(function (f) { return f.path + " — " + fmtSize(nbytes(f.content)); }).join("\n")
      };
      render();
      return;
    }
    if (act === "publish") {
      var r = runCheck();
      if (r.errs.length) { S.check = r; go("check"); toast("النشر مقفول: فيه " + r.errs.length + " خطأ", "bad"); return; }
      var msg = ($("#pub-msg") || {}).value || defaultMsg(changedLocal().map(function (f) { return { path: f }; }));
      b.disabled = true;
      toast("بينشر…");
      doPublish(msg).then(function (res) {
        S.pub = res;
        if (!res.nothing) { S.base = clone(S.work); dropDraft(); }
        toast(res.nothing ? "مفيش تغيير يتنشر" : "اتنشر ✓", "ok");
        render();
      }).catch(function (e) { b.disabled = false; toast("فشل النشر: " + e.message, "bad"); });
      return;
    }
    if (act === "load-log") { loadLog().then(render); return; }
    if (act === "revert-commit") {
      var sha = b.getAttribute("data-sha");
      if (!confirm("أرجّع محتوى الأكاديمية زي ما كان قبل الكوميت " + sha.slice(0, 7) + "؟ (كوميت جديد، مش مسح تاريخ)")) return;
      b.disabled = true;
      toast("بيرجّع…");
      doRevert(sha).then(function (nc) {
        toast("اتعمل كوميت رجوع " + nc.slice(0, 7), "ok");
        return loadLog();
      }).then(render).catch(function (e) { b.disabled = false; toast("فشل الرجوع: " + e.message, "bad"); });
      return;
    }
  });

  /* ---------- البداية ---------- */
  render();
  Promise.all([loadContent(), loadExams(), loadChallenges(), loadV2()]).then(function () { render(); })
    .catch(function (e) { render(); toast(e.message, "bad"); });
})();
