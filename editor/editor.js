/* ============================================================
   محرر الأكواد — المنطق
   ------------------------------------------------------------
   • ملفات متعددة (HTML/CSS/JS/Python + لغات تانية)
   • محرر CodeMirror 6 (تلوين كامل، أرقام سطور، بحث، تلقيم)
     ولو المكتبة مش متاحة بيرجع لمحرر textarea بسيط
   • معاينة حية جوه iframe معزول: sandbox="allow-scripts" بس
     + مهلة 5 ثواني + حارس لفات (يمنع تعليق الصفحة) + شبكة مقفولة
   • تشغيل بايثون جوه المتصفح (Pyodide) — بيتحمّل وقت الحاجة
   • حفظ محلي، تصدير ZIP، مشاركة بلينك (الكود جوه اللينك نفسه)
   ============================================================ */
(function () {
  "use strict";

  var VERSION = "2.0.0";
  var KEY = "mry.editor.v1";
  var MAX_FILE = 120000;    /* سقف الملف الواحد */
  var MAX_TOTAL = 400000;   /* سقف المشروع كله */
  var MAX_SHARE = 12000;    /* لينك أطول من كده بيتقص في الواتساب */
  var RUN_MS = 5000;        /* مهلة التنفيذ */
  var LOOP_MS = 4000;       /* حارس اللفات: أقصى وقت للفة واحدة */
  var MAX_LOG = 200;
  var CDN = "https://esm.sh/";
  var PYODIDE_URL = "https://cdn.jsdelivr.net/pyodide/v314.0.8/full/pyodide.mjs";

  var LANGS = { html: "HTML", css: "CSS", js: "JavaScript", json: "JSON", md: "Markdown", py: "Python", sql: "SQL", txt: "نص عادي" };
  var SHORT = { html: "HTML", css: "CSS", js: "JS", json: "JSON", md: "MD", py: "PY", sql: "SQL", txt: "TXT" };
  var EXT = { html: "html", htm: "html", css: "css", js: "js", mjs: "js", json: "json", md: "md", py: "py", sql: "sql", txt: "txt", xml: "html", svg: "html" };

  /* ---------------- أدوات صغيرة ---------------- */
  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }
  function uid(p) { return (p || "x") + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4); }
  function pad2(n) { return (n < 10 ? "0" : "") + n; }
  function toggle(el, on) {
    if (!el) return;
    el.hidden = !on;
    if (el.classList) el.classList.toggle("is-open", !!on);
  }
  function clock() { var d = new Date(); return pad2(d.getHours()) + ":" + pad2(d.getMinutes()); }
  function langOf(name) { var ext = String(name || "").split(".").pop().toLowerCase(); return EXT[ext] || "txt"; }
  function chars(files) { return files.reduce(function (n, f) { return n + String(f.content || "").length; }, 0); }
  function shortLang(l) { return SHORT[l] || "TXT"; }

  /* ---------------- التلوين (للمحرر الاحتياطي) ---------------- */
  var KW = {
    js: "var let const function return if else for while do switch case break continue new class extends super this typeof instanceof try catch finally throw async await import export from default null true false undefined in of delete void yield static get set",
    py: "def class return if elif else for while in not and or is None True False import from as try except finally with lambda pass break continue global nonlocal yield raise assert del async await print",
    sql: "select from where insert into values update set delete create table alter drop join left right inner outer on group by order having limit offset as and or not null distinct count sum avg min max primary key index union"
  };
  function kwRe(list) { return new RegExp("\\b(?:" + list.split(" ").join("|") + ")\\b"); }

  var RULES = {
    js: [
      ["cm", /\/\/[^\n]*|\/\*[\s\S]*?\*\//],
      ["st", /`(?:[^`\\]|\\.)*`|"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'/],
      ["kw", kwRe(KW.js)],
      ["nm", /\b\d[\d_]*(?:\.\d+)?(?:[eE][+-]?\d+)?\b/],
      ["fn", /\b[A-Za-z_$][\w$]*(?=\s*\()/]
    ],
    py: [
      ["cm", /#[^\n]*/],
      ["st", /"""[\s\S]*?"""|'''[\s\S]*?'''|"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'/],
      ["kw", kwRe(KW.py)],
      ["nm", /\b\d+(?:\.\d+)?\b/],
      ["fn", /\b[A-Za-z_]\w*(?=\s*\()/]
    ],
    sql: [
      ["cm", /--[^\n]*|\/\*[\s\S]*?\*\//],
      ["st", /'(?:[^'\\]|\\.)*'/],
      ["kw", kwRe(KW.sql)],
      ["nm", /\b\d+(?:\.\d+)?\b/]
    ],
    html: [
      ["cm", /<!--[\s\S]*?-->/],
      ["st", /"[^"]*"|'[^']*'/],
      ["tag", /<\/?[A-Za-z][\w:-]*|\/?>/],
      ["attr", /\b[A-Za-z_:][-\w:.]*(?==)/]
    ],
    css: [
      ["cm", /\/\*[\s\S]*?\*\//],
      ["st", /"[^"\n]*"|'[^'\n]*'/],
      ["at", /@[A-Za-z-]+/],
      ["attr", /[-A-Za-z][-\w]*(?=\s*:)/],
      ["sel", /[.#][-\w]+/],
      ["nm", /-?\b\d+(?:\.\d+)?(?:px|rem|em|%|vh|vw|s|ms|deg|fr)?\b/]
    ],
    json: [
      ["at", /"(?:[^"\\]|\\.)*"(?=\s*:)/],
      ["st", /"(?:[^"\\]|\\.)*"/],
      ["kw", /\b(?:true|false|null)\b/],
      ["nm", /-?\b\d+(?:\.\d+)?(?:[eE][+-]?\d+)?\b/]
    ],
    md: [
      ["kw", /#{1,6}[^\n]*/],
      ["st", /`[^`\n]*`/],
      ["fn", /\*\*[^*\n]+\*\*|__[^_\n]+__/],
      ["tag", /\[[^\]\n]*\]\([^)\n]*\)/],
      ["at", /^\s*[-*+]\s/]
    ]
  };

  function paint(code, lang) {
    var rules = RULES[lang];
    if (!rules || !rules.length) return esc(code);
    var re, i;
    try {
      re = new RegExp(rules.map(function (r) { return "(" + r[1].source + ")"; }).join("|"), "g");
    } catch (e) { return esc(code); }
    var out = "", last = 0, m, guard = 0;
    while ((m = re.exec(code)) !== null) {
      if (guard++ > 60000) break;
      if (m[0] === "") { re.lastIndex++; continue; }
      out += esc(code.slice(last, m.index));
      var cls = "";
      for (i = 1; i < m.length; i++) { if (m[i] !== undefined) { cls = rules[i - 1][0]; break; } }
      out += '<span class="t-' + cls + '">' + esc(m[0]) + "</span>";
      last = m.index + m[0].length;
    }
    out += esc(code.slice(last));
    return out;
  }

  /* ---------------- الحالة ---------------- */
  var state = { projects: [], current: null, autoRun: true, device: "full", net: false, engine: "auto" };
  var ui = {};
  var saveTimer = null, runTimer = null;
  var frame = null, frameToken = null, frameTimer = null, frameReady = false, frameErr = false;
  var pyWorker = null, pyTimer = null;

  function demoProject() {
    return {
      id: uid("p"),
      name: "مشروع تجريبي",
      updated: Date.now(),
      files: [
        { id: uid("f"), name: "index.html", lang: "html", content: '<!doctype html>\n<html lang="ar" dir="rtl">\n<head>\n  <meta charset="utf-8">\n  <meta name="viewport" content="width=device-width,initial-scale=1">\n  <title>تجربة</title>\n</head>\n<body>\n  <main>\n    <h1>أهلاً يا مستر يوسف</h1>\n    <p>عدّل الكود على الشمال وشوف النتيجة هنا على طول.</p>\n    <button id="go">اضغط</button>\n    <p id="out">العدد: 0</p>\n  </main>\n</body>\n</html>\n' },
        { id: uid("f"), name: "style.css", lang: "css", content: "body{margin:0;font-family:system-ui,\"Segoe UI\",Tahoma;background:#f4f6f5;color:#16211d}\nmain{max-width:520px;margin:0 auto;padding:28px 18px}\nh1{font-size:1.4rem;margin:0 0 8px}\np{color:#5d6b65;line-height:1.9}\nbutton{font:inherit;font-weight:800;border:0;border-radius:12px;padding:12px 22px;background:#0f6b57;color:#fff;cursor:pointer}\nbutton:active{transform:scale(.98)}\n#out{font-weight:800;color:#0f6b57;font-size:1.1rem}\n" },
        { id: uid("f"), name: "app.js", lang: "js", content: 'var n = 0;\nvar out = document.getElementById("out");\nvar btn = document.getElementById("go");\n\nbtn.addEventListener("click", function () {\n  n += 1;\n  out.textContent = "العدد: " + n;\n  console.log("العدد بقى " + n);\n});\n\nconsole.log("الصفحة اشتغلت");\n' }
      ]
    };
  }

  function byId(id) {
    for (var i = 0; i < state.projects.length; i++) { if (state.projects[i].id === id) return state.projects[i]; }
    return null;
  }
  function project() { return byId(state.current); }
  function currentFile() {
    var p = project();
    if (!p) return null;
    for (var i = 0; i < p.files.length; i++) { if (p.files[i].id === p.open) return p.files[i]; }
    return p.files[0] || null;
  }

  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (raw) {
        var data = JSON.parse(raw);
        if (data && Array.isArray(data.projects) && data.projects.length) {
          state.projects = data.projects.filter(function (p) { return p && p.id && Array.isArray(p.files); });
          state.current = data.current;
          if (data.autoRun === false) state.autoRun = false;
          if (data.device === "phone") state.device = "phone";
          if (data.net === true) state.net = true;
          if (data.engine) state.engine = data.engine;
        }
      }
    } catch (e) { /* ذاكرة فاضية أو تالفة: نبدأ من جديد */ }
    if (!state.projects.length) {
      var demo = demoProject();
      demo.open = demo.files[0].id;
      state.projects = [demo];
      state.current = demo.id;
    }
    if (!byId(state.current)) state.current = state.projects[0].id;
    var p = project();
    if (p && !p.open) p.open = (p.files[0] || {}).id || null;
  }

  function persist() {
    var p = project();
    if (p) p.updated = Date.now();
    try {
      localStorage.setItem(KEY, JSON.stringify({
        v: 2, projects: state.projects, current: state.current,
        autoRun: state.autoRun, device: state.device, net: state.net, engine: state.engine
      }));
      if (ui.saveState) ui.saveState.textContent = "اتحفظ " + clock();
      return true;
    } catch (e) {
      if (ui.saveState) ui.saveState.textContent = "مش قادر أحفظ";
      setStatus("الذاكرة المحلية اتملّت — نضّف مشروع قديم أو صدّر ZIP.", true);
      return false;
    }
  }
  function scheduleSave() {
    clearTimeout(saveTimer);
    if (ui.saveState) ui.saveState.textContent = "بيتحفظ…";
    saveTimer = setTimeout(function () { persist(); }, 600);
  }

  /* ---------------- الرسم ---------------- */
  function setStatus(text, bad, ok) {
    if (!ui.status) return;
    ui.status.textContent = text || "";
    ui.status.className = bad ? "is-bad" : (ok ? "is-ok" : "");
  }

  function renderFiles() {
    var p = project();
    ui.files.innerHTML = "";
    if (!p) return;
    var open = currentFile();
    p.files.forEach(function (f) {
      var li = document.createElement("li");
      li.className = "ed-file" + (open && open.id === f.id ? " is-on" : "");
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "ed-file__btn";
      btn.innerHTML = '<span class="ed-file__ico">' + esc(shortLang(f.lang)) + '</span><span class="ed-file__name">' + esc(f.name) + '</span><span class="ed-file__size">' + String(f.content || "").length + "</span>";
      btn.addEventListener("click", function () { openFile(f.id); });
      li.appendChild(btn);
      ui.files.appendChild(li);
    });
    ui.projName.value = p.name;
    ui.projMeta.textContent = p.files.length + " ملف";
    ui.counts.textContent = p.files.length + " ملف · " + chars(p.files) + " حرف";
  }

  /* تحديث أرقام الملفات بس (من غير إعادة بناء القائمة مع كل حرف) */
  function refreshSizes() {
    var p = project(), f = currentFile();
    if (!p) return;
    var nodes = ui.files.querySelectorAll(".ed-file__size");
    for (var i = 0; i < nodes.length && i < p.files.length; i++) {
      nodes[i].textContent = String(p.files[i].content || "").length;
    }
    ui.counts.textContent = p.files.length + " ملف · " + chars(p.files) + " حرف";
    if (f) ui.projMeta.textContent = p.files.length + " ملف";
  }

  function renderLangSelect(f) {
    ui.lang.innerHTML = "";
    Object.keys(LANGS).forEach(function (key) {
      var opt = document.createElement("option");
      opt.value = key;
      opt.textContent = LANGS[key];
      if (f && f.lang === key) opt.selected = true;
      ui.lang.appendChild(opt);
    });
  }

  function gutterFor(text) {
    var n = String(text || "").split("\n").length;
    var out = [];
    for (var i = 1; i <= n; i++) out.push(String(i));
    return out.join("\n");
  }

  function syncScroll() {
    if (!ui.hl || !ui.code) return;
    ui.hl.scrollTop = ui.code.scrollTop;
    ui.hl.scrollLeft = ui.code.scrollLeft;
    ui.gutter.scrollTop = ui.code.scrollTop;
  }

  function updatePos() {
    if (!ui.code || !ui.pos) return;
    var v = ui.code.value.slice(0, ui.code.selectionStart);
    var lines = v.split("\n");
    ui.pos.textContent = "سطر " + lines.length + " · عمود " + (lines[lines.length - 1].length + 1);
  }

  /* المحرر: CodeMirror لو اشتغل، وإلا textarea + تلوين */
  function renderCode(f) {
    if (!f) {
      if (ui.code) ui.code.value = "";
      if (ui.hl) ui.hl.innerHTML = "";
      if (ui.gutter) ui.gutter.textContent = "1";
      ui.fileName.textContent = "—";
      if (cm.view) cmSetDoc("", "txt");
      return;
    }
    ui.fileName.textContent = f.name;
    renderLangSelect(f);
    if (cm.view) {
      cmSetDoc(f.content, f.lang);
      if (ui.pos) ui.pos.textContent = "سطر 1 · عمود 1";
    } else {
      ui.code.value = f.content;
      ui.hl.innerHTML = paint(f.content, f.lang) + "\n";
      ui.gutter.textContent = gutterFor(f.content);
      syncScroll();
      updatePos();
    }
  }

  function refresh() {
    renderFiles();
    renderCode(currentFile());
    renderProjects();
  }

  /* ---------------- عمليات الملفات والمشاريع ---------------- */
  function openFile(id) {
    var p = project();
    if (!p) return;
    p.open = id;
    renderFiles();
    renderCode(currentFile());
    scheduleSave();
    if (window.innerWidth <= 900) setView("code");
  }

  function openProject(id) {
    var p = byId(id);
    if (!p) return;
    state.current = id;
    if (!p.open) p.open = (p.files[0] || {}).id || null;
    refresh();
    scheduleSave();
    toggle(ui.drawer, false);
    run(true);
  }

  function addFile(name) {
    var p = project();
    if (!p) return;
    var clean = String(name || "").trim();
    if (!clean) return;
    if (!/\.[a-z0-9]+$/i.test(clean)) clean += ".txt";
    if (p.files.some(function (f) { return f.name === clean; })) {
      setStatus("فيه ملف بالاسم ده بالفعل.", true);
      return;
    }
    var f = { id: uid("f"), name: clean, lang: langOf(clean), content: "" };
    p.files.push(f);
    p.open = f.id;
    refresh();
    scheduleSave();
    if (window.innerWidth <= 900) setView("code");
    if (cm.view) cm.view.focus(); else ui.code.focus();
  }

  function renameFile(name) {
    var p = project(), f = currentFile();
    if (!p || !f) return;
    var clean = String(name || "").trim();
    if (!clean) return;
    if (!/\.[a-z0-9]+$/i.test(clean)) clean += "." + (f.lang === "html" ? "html" : f.lang);
    if (p.files.some(function (x) { return x.id !== f.id && x.name === clean; })) {
      setStatus("الاسم ده مستخدم في ملف تاني.", true);
      return;
    }
    f.name = clean;
    f.lang = langOf(clean);
    refresh();
    scheduleSave();
  }

  function deleteFile() {
    var p = project(), f = currentFile();
    if (!p || !f) return;
    if (p.files.length === 1) { setStatus("المشروع لازم يفضل فيه ملف واحد على الأقل.", true); return; }
    if (!window.confirm('أحذف "' + f.name + '"؟')) return;
    var idx = p.files.indexOf(f);
    p.files = p.files.filter(function (x) { return x.id !== f.id; });
    var next = p.files[Math.min(idx, p.files.length - 1)] || p.files[0];
    p.open = next.id;
    refresh();
    scheduleSave();
  }

  function newProject(name) {
    var p = { id: uid("p"), name: String(name || "مشروع جديد").trim() || "مشروع جديد", updated: Date.now(), files: [] };
    var f = { id: uid("f"), name: "index.html", lang: "html", content: '<!doctype html>\n<html lang="ar" dir="rtl">\n<head>\n  <meta charset="utf-8">\n  <meta name="viewport" content="width=device-width,initial-scale=1">\n  <title>صفحة جديدة</title>\n</head>\n<body>\n  <h1>صفحة جديدة</h1>\n  <p>ابدأ الكتابة من هنا.</p>\n</body>\n</html>\n' };
    p.files.push(f);
    p.open = f.id;
    state.projects.unshift(p);
    state.current = p.id;
    refresh();
    persist();
    toggle(ui.drawer, false);
    run(true);
  }

  function duplicateProject(id) {
    var src = byId(id);
    if (!src) return;
    var copy = JSON.parse(JSON.stringify(src));
    copy.id = uid("p");
    copy.name = src.name + " (نسخة)";
    copy.updated = Date.now();
    copy.files.forEach(function (f) { f.id = uid("f"); });
    copy.open = copy.files[0] ? copy.files[0].id : null;
    state.projects.unshift(copy);
    state.current = copy.id;
    refresh();
    persist();
  }

  function removeProject(id) {
    var p = byId(id);
    if (!p) return;
    if (!window.confirm('أحذف مشروع "' + p.name + '" نهائيًا؟')) return;
    state.projects = state.projects.filter(function (x) { return x.id !== id; });
    if (!state.projects.length) { newProject("مشروع جديد"); return; }
    if (state.current === id) state.current = state.projects[0].id;
    refresh();
    persist();
  }

  function renderProjects() {
    ui.projList.innerHTML = "";
    state.projects.forEach(function (p) {
      var li = document.createElement("li");
      li.className = "ed-proj-item" + (p.id === state.current ? " is-on" : "");
      var when = p.updated ? new Date(p.updated) : null;
      li.innerHTML = '<div class="ed-proj-item__top"><button type="button" class="ed-proj-item__name">' + esc(p.name) + "</button></div>" +
        '<span class="ed-proj-item__meta">' + p.files.length + " ملف · " + chars(p.files) + " حرف" + (when ? " · " + pad2(when.getDate()) + "/" + pad2(when.getMonth() + 1) + " " + pad2(when.getHours()) + ":" + pad2(when.getMinutes()) : "") + "</span>" +
        '<div class="ed-proj-item__row"><button type="button" class="ed-btn ed-btn--sm ed-btn--ghost" data-act="dup">نسخة</button>' +
        '<button type="button" class="ed-btn ed-btn--sm ed-btn--ghost" data-act="name">اسم</button>' +
        '<button type="button" class="ed-btn ed-btn--sm ed-btn--danger" data-act="del">حذف</button></div>';
      li.querySelector(".ed-proj-item__name").addEventListener("click", function () { openProject(p.id); });
      li.querySelector('[data-act="dup"]').addEventListener("click", function () { duplicateProject(p.id); });
      li.querySelector('[data-act="name"]').addEventListener("click", function () {
        ask("اسم المشروع", "الاسم", p.name, "").then(function (v) {
          if (v === null) return;
          p.name = String(v).trim() || p.name;
          refresh();
          persist();
        });
      });
      li.querySelector('[data-act="del"]').addEventListener("click", function () { removeProject(p.id); });
      ui.projList.appendChild(li);
    });
  }

  /* ---------------- حارس اللفات ----------------
     بيحوّل شرط while/for/do-while ليمر على __mryTick قبل كل لفة،
     فأي لفة مش بتخلص بتوقف لوحدها بدل ما تعلّق الصفحة كلها. */
  var REGEX_OK = /[\(\{\[=,:;!&|?+\-*%^~<>]$/;

  function skipStr(src, i) {
    var q = src[i], n = src.length, j = i + 1;
    while (j < n) {
      var c = src[j];
      if (c === "\\") { j += 2; continue; }
      if (c === q) return j + 1;
      if (q !== "`" && c === "\n") return j;
      j++;
    }
    return n;
  }
  function skipRegex(src, i) {
    var n = src.length, j = i + 1, cls = false;
    while (j < n) {
      var c = src[j];
      if (c === "\\") { j += 2; continue; }
      if (c === "\n") return -1;
      if (c === "[") cls = true;
      else if (c === "]") cls = false;
      else if (c === "/" && !cls) { j++; while (j < n && /[a-z]/i.test(src[j])) j++; return j; }
      j++;
    }
    return -1;
  }
  function matchParen(src, start) {
    var depth = 0, i = start, n = src.length;
    while (i < n) {
      var c = src[i];
      if (c === '"' || c === "'" || c === "`") { i = skipStr(src, i); continue; }
      if (c === "/" && src[i + 1] === "/") { var j = src.indexOf("\n", i); i = j < 0 ? n : j; continue; }
      if (c === "/" && src[i + 1] === "*") { var k = src.indexOf("*/", i + 2); i = k < 0 ? n : k + 2; continue; }
      if (c === "(") depth++;
      else if (c === ")") { depth--; if (depth === 0) return i; }
      i++;
    }
    return -1;
  }
  function splitTop(src) {
    var parts = [], cur = "", i = 0, n = src.length, depth = 0;
    while (i < n) {
      var c = src[i];
      if (c === '"' || c === "'" || c === "`") { var e = skipStr(src, i); cur += src.slice(i, e); i = e; continue; }
      if (c === "/" && src[i + 1] === "/") { var j = src.indexOf("\n", i); j = j < 0 ? n : j; cur += src.slice(i, j); i = j; continue; }
      if (c === "/" && src[i + 1] === "*") { var k = src.indexOf("*/", i + 2); k = k < 0 ? n : k + 2; cur += src.slice(i, k); i = k; continue; }
      if (c === "(" || c === "[" || c === "{") depth++;
      else if (c === ")" || c === "]" || c === "}") depth--;
      if (c === ";" && depth === 0) { parts.push(cur); cur = ""; i++; continue; }
      cur += c; i++;
    }
    parts.push(cur);
    return parts;
  }
  function guardInner(kind, inner) {
    if (kind === "while") {
      if (!String(inner).trim()) return null;
      return "__mryTick()&&(" + inner + ")";
    }
    var parts = splitTop(inner);
    if (parts.length !== 3) return null;
    var cond = parts[1].trim();
    return parts[0] + ";" + (cond ? "__mryTick()&&(" + cond + ")" : "__mryTick()") + ";" + parts[2];
  }
  function guardLoops(src) {
    var out = [], i = 0, n = src.length, prev = "";
    while (i < n) {
      var c = src[i];
      if (c === '"' || c === "'" || c === "`") { var e = skipStr(src, i); out.push(src.slice(i, e)); i = e; prev = "a"; continue; }
      if (c === "/" && src[i + 1] === "/") { var j = src.indexOf("\n", i); j = j < 0 ? n : j; out.push(src.slice(i, j)); i = j; continue; }
      if (c === "/" && src[i + 1] === "*") { var k = src.indexOf("*/", i + 2); k = k < 0 ? n : k + 2; out.push(src.slice(i, k)); i = k; continue; }
      if (c === "/" && REGEX_OK.test(prev)) {
        var r = skipRegex(src, i);
        if (r > i) { out.push(src.slice(i, r)); i = r; prev = "a"; continue; }
      }
      if (/[A-Za-z_$]/.test(c)) {
        var m = /^[A-Za-z_$][\w$]*/.exec(src.substr(i, 40));
        var w = m[0], end = i + w.length;
        if (w === "while" || w === "for") {
          var p = end;
          while (p < n && /\s/.test(src[p])) p++;
          if (src[p] === "(") {
            var close = matchParen(src, p);
            if (close > p) {
              var rep = guardInner(w, src.slice(p + 1, close));
              if (rep !== null) { out.push(w + src.slice(end, p + 1) + rep + ")"); i = close + 1; prev = ")"; continue; }
            }
          }
        }
        out.push(w); i = end; prev = "a"; continue;
      }
      if (!/\s/.test(c)) prev = c;
      out.push(c); i++;
    }
    return out.join("");
  }

  /* ---------------- المعاينة ---------------- */
  function csp() {
    if (state.net) {
      return '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\' https:; style-src \'unsafe-inline\' https:; img-src data: blob: https:; font-src data: https:; media-src data: blob: https:; connect-src https: http:; worker-src blob:; form-action \'none\'; base-uri \'none\'">';
    }
    return '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\'; style-src \'unsafe-inline\'; img-src data: blob:; font-src data:; media-src data: blob:; connect-src \'none\'; frame-src \'none\'; child-src \'none\'; worker-src \'none\'; form-action \'none\'; base-uri \'none\'">';
  }

  function bootCode(token, map) {
    return [
      "(function(){",
      "var T=" + JSON.stringify(token) + ";",
      "var MAP=" + JSON.stringify(map || []) + ";",
      "var T0=Date.now(),N=0;",
      "function tick(){N++;if((N&1023)===0&&Date.now()-T0>" + LOOP_MS + "){throw new Error('لفة طويلة: الكود عدّى " + Math.round(LOOP_MS / 1000) + " ثواني من غير ما يخلص')}return true}",
      "window.__mryTick=tick;",
      "function where(l){for(var i=0;i<MAP.length;i++){var m=MAP[i];if(l>=m.start&&l<=m.end)return m.name+' سطر '+(l-m.start+1)}return ''}",
      "function send(kind,text){try{parent.postMessage({mry:1,token:T,kind:kind,text:String(text)},'*')}catch(e){}}",
      "function fmt(a){try{return typeof a==='string'?a:JSON.stringify(a)}catch(e){return String(a)}}",
      "['log','info','warn','error','debug'].forEach(function(k){var old=console[k];console[k]=function(){send(k==='debug'?'log':k,Array.prototype.slice.call(arguments).map(fmt).join(' '));try{old.apply(console,arguments)}catch(e){}};});",
      "window.addEventListener('error',function(e){var w=where(e.lineno||0);send('error',(e.message||'خطأ')+(w?' — '+w:''))});",
      "window.addEventListener('unhandledrejection',function(e){var r=e&&e.reason;send('error','وعد فشل: '+(r&&r.message?r.message:fmt(r)))});",
      "function ready(){send('ready','')}",
      "if(document.readyState==='complete'||document.readyState==='interactive'){setTimeout(ready,0)}else{document.addEventListener('DOMContentLoaded',ready)}",
      "})();"
    ].join("\n");
  }

  function entryHtml(files) {
    var i;
    for (i = 0; i < files.length; i++) { if (files[i].lang === "html" && /^index\.html?$/i.test(files[i].name)) return files[i]; }
    for (i = 0; i < files.length; i++) { if (files[i].lang === "html") return files[i]; }
    return null;
  }
  function safeName(n) { return String(n).replace(/[^\w.\-]/g, "_"); }

  function buildDocRaw(p, token, map, noHtml) {
    var css = [], scripts = [], html = noHtml ? null : entryHtml(p.files);
    p.files.forEach(function (f) {
      if (f.lang === "css") {
        css.push('<style data-file="' + esc(f.name) + '">\n' + String(f.content).replace(/<\/style/gi, "<\\/style") + "\n</style>");
      } else if (f.lang === "js") {
        scripts.push({ name: f.name, code: guardLoops(String(f.content)) });
      }
    });
    var head = csp() + "<script>" + bootCode(token, map) + "<\/script>\n" + css.join("\n");
    var tail = scripts.map(function (s) {
      return "<script>//# sourceURL=" + safeName(s.name) + "\n" + s.code.replace(/<\/script/gi, "<\\/script") + "\n<\/script>";
    }).join("\n");
    if (html) {
      var doc = String(html.content);
      if (/<\/head>/i.test(doc)) doc = doc.replace(/<\/head>/i, head + "\n</head>");
      else if (/<body[^>]*>/i.test(doc)) doc = doc.replace(/<body[^>]*>/i, function (m) { return m + head; });
      else doc = doc.replace(/^(<!doctype[^>]*>)/i, "$1\n" + head) || head + doc;
      if (tail) doc = /<\/body>/i.test(doc) ? doc.replace(/<\/body>/i, tail + "\n</body>") : doc + tail;
      return doc;
    }
    return '<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">' + head + '</head><body><div id="app"></div>' + tail + "</body></html>";
  }

  function buildDoc(p, token, noHtml) {
    var probe = buildDocRaw(p, token, [], noHtml);
    var map = [];
    p.files.forEach(function (f) {
      if (f.lang !== "js") return;
      var needle = "<script>//# sourceURL=" + safeName(f.name) + "\n";
      var at = probe.indexOf(needle);
      if (at < 0) return;
      var line = probe.slice(0, at).split("\n").length;
      var lines = String(f.content).split("\n").length;
      map.push({ name: f.name, start: line + 1, end: line + lines });
    });
    return buildDocRaw(p, token, map, noHtml);
  }

  function stopFrame(note) {
    clearTimeout(frameTimer);
    frameTimer = null;
    frameReady = false;
    if (frame && frame.parentNode) frame.parentNode.removeChild(frame);
    frame = null;
    frameToken = null;
    if (note) log("warn", note);
  }

  function engineOf() {
    var e = state.engine || "auto";
    if (e === "page" || e === "js" || e === "py") return e;
    var p = project();
    if (!p) return "page";
    if (entryHtml(p.files)) return "page";
    var hasPy = p.files.some(function (f) { return f.lang === "py"; });
    var hasJs = p.files.some(function (f) { return f.lang === "js"; });
    if (hasPy && !hasJs) return "py";
    return hasJs ? "js" : "page";
  }

  function run(manual) {
    var p = project();
    if (!p || !p.files.length) return;
    if (engineOf() === "py") return runPy(manual);
    var total = chars(p.files);
    if (total > MAX_TOTAL) {
      log("error", "المشروع أكبر من السقف (" + MAX_TOTAL + " حرف). قسّمه مشروعين.");
      setStatus("الكود أكبر من السقف", true);
      return;
    }
    var big = p.files.filter(function (f) { return String(f.content).length > MAX_FILE; })[0];
    if (big) {
      log("error", 'الملف "' + big.name + '" أكبر من ' + MAX_FILE + " حرف.");
      setStatus("ملف كبير أوي", true);
      return;
    }

    var token = "t" + Math.random().toString(36).slice(2) + Date.now().toString(36).slice(-4);
    stopFrame("");
    ui.console.textContent = "";
    toggle(ui.empty, false);
    toggle(ui.errorBar, false);
    frameErr = false;

    frame = document.createElement("iframe");
    frame.setAttribute("sandbox", "allow-scripts");
    frame.setAttribute("title", "معاينة معزولة");
    frame.setAttribute("referrerpolicy", "no-referrer");
    frameToken = token;
    frameReady = false;
    ui.wrap.appendChild(frame);
    frame.srcdoc = buildDoc(p, token, engineOf() === "js");

    setStatus(manual ? "بيتشغّل…" : "تحديث…");
    frameTimer = setTimeout(function () {
      if (frameReady) return;
      stopFrame("وقفت بعد 5 ثواني — يمكن فيه لفة لا نهائية أو الكود تقيل.");
      setStatus("اتوقف بعد المهلة", true);
    }, RUN_MS);
  }

  function log(kind, text) {
    var map = { log: "", info: "", warn: "warn", error: "error", ok: "ok" };
    var line = document.createElement("div");
    line.className = "ed-log" + (map[kind] ? " ed-log--" + map[kind] : "");
    var t = document.createElement("span");
    t.className = "ed-log__t";
    t.textContent = clock();
    line.appendChild(t);
    line.appendChild(document.createTextNode(String(text == null ? "" : text)));
    ui.console.appendChild(line);
    while (ui.console.childNodes.length > MAX_LOG) ui.console.removeChild(ui.console.firstChild);
    ui.console.scrollTop = ui.console.scrollHeight;
    if (kind === "error") {
      frameErr = true;
      ui.errorTxt.textContent = String(text == null ? "" : text);
      toggle(ui.errorBar, true);
      setStatus("فيه خطأ في الكود", true);
    }
  }

  function scheduleRun() {
    if (!state.autoRun) return;
    clearTimeout(runTimer);
    runTimer = setTimeout(function () { run(false); }, 900);
  }

  /* ---------------- بايثون جوه المتصفح ----------------
     بيشتغل في Web Worker: مفيش تعليق للصفحة، ومهلة الإيقاف بتشتغل فعلاً. */
  function pyWorkerSrc() {
    return "(" + function () {
      var py = null;
      function post(o) { self.postMessage(o); }
      self.onmessage = function (e) {
        var d = e.data || {};
        (async function () {
          try {
            if (!py) {
              post({ t: "info", line: "بنحمّل بايثون أول مرة (حوالي 10 ميجا)…" });
              var m = await import(d.url);
              py = await m.loadPyodide({
                stdout: function (l) { post({ t: "out", line: l }); },
                stderr: function (l) { post({ t: "warn", line: l }); }
              });
              post({ t: "info", line: "بايثون جاهز (" + py.version + ")" });
            }
            try { await py.loadPackagesFromImports(d.code); } catch (e) { }
            var r = await py.runPythonAsync(d.code);
            post({ t: "done", value: (r === undefined || r === null) ? "" : String(r) });
          } catch (err) {
            post({ t: "err", line: String((err && err.message) || err) });
          }
        })();
      };
    }.toString() + ")()";
  }

  function stopPy(note) {
    if (pyTimer) { clearTimeout(pyTimer); pyTimer = null; }
    if (pyWorker) { try { pyWorker.terminate(); } catch (e) { } pyWorker = null; }
    if (note) log("warn", note);
  }

  function ensurePyWorker() {
    if (pyWorker) return pyWorker;
    var blob = new Blob([pyWorkerSrc()], { type: "text/javascript" });
    pyWorker = new Worker(URL.createObjectURL(blob));
    pyWorker.onmessage = function (e) {
      var d = e.data || {};
      if (d.t === "out" || d.t === "warn") { log(d.t === "warn" ? "warn" : "log", d.line); return; }
      if (d.t === "info") { log("info", d.line); return; }
      if (d.t === "err") {
        clearTimeout(pyTimer); pyTimer = null;
        log("error", d.line);
        setStatus("فيه خطأ", true);
        return;
      }
      if (d.t === "done") {
        clearTimeout(pyTimer); pyTimer = null;
        if (d.value) log("log", "النتيجة: " + d.value);
        setStatus("خلص", false, true);
      }
    };
    pyWorker.onerror = function (e) {
      clearTimeout(pyTimer); pyTimer = null;
      log("error", "مشكلة في مشغّل بايثون: " + ((e && e.message) || "خطأ"));
      setStatus("فيه خطأ", true);
    };
    return pyWorker;
  }

  function runPy(manual) {
    var p = project();
    if (!p) return;
    var f = p.files.filter(function (x) { return x.lang === "py"; })[0];
    if (!f) { log("error", "مفيش ملف بايثون في المشروع — اعمل ملف بامتداد .py"); return; }
    if (String(f.content).length > MAX_FILE) { log("error", "الملف أكبر من " + MAX_FILE + " حرف."); return; }
    stopFrame("");
    if (ui.wrap.querySelector("iframe")) ui.wrap.innerHTML = "";
    ui.console.textContent = "";
    toggle(ui.empty, false);
    toggle(ui.errorBar, false);
    frameErr = false;
    setStatus(manual ? "بيشغّل بايثون…" : "تحديث…");
    log("info", "بايثون: " + f.name);
    try {
      ensurePyWorker().postMessage({ url: PYODIDE_URL, code: String(f.content) });
    } catch (e) {
      log("error", "مش قادر أبدأ مشغّل بايثون: " + ((e && e.message) || e));
      setStatus("فيه خطأ", true);
      return;
    }
    clearTimeout(pyTimer);
    pyTimer = setTimeout(function () {
      stopPy("بايثون وقف بعد 20 ثانية — يمكن فيه لفة مش بتخلص. جرّب تشغّل تاني.");
      setStatus("اتوقف بعد المهلة", true);
    }, 20000);
  }

  /* ---------------- ZIP ---------------- */
  var CRC_TABLE = (function () {
    var t = new Uint32Array(256);
    for (var n = 0; n < 256; n++) {
      var c = n;
      for (var k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      t[n] = c >>> 0;
    }
    return t;
  })();

  function crc32(bytes) {
    var c = 0xFFFFFFFF;
    for (var i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }

  function zipBlob(files) {
    var enc = new TextEncoder();
    var now = new Date();
    var time = ((now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1)) & 0xFFFF;
    var date = (((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate()) & 0xFFFF;
    var parts = [], central = [], offset = 0;
    files.forEach(function (f) {
      var name = enc.encode(f.name);
      var data = enc.encode(String(f.content));
      var crc = crc32(data);
      var lh = new Uint8Array(30 + name.length);
      var dv = new DataView(lh.buffer);
      dv.setUint32(0, 0x04034b50, true);
      dv.setUint16(4, 20, true);
      dv.setUint16(6, 0x0800, true);
      dv.setUint16(8, 0, true);
      dv.setUint16(10, time, true);
      dv.setUint16(12, date, true);
      dv.setUint32(14, crc, true);
      dv.setUint32(18, data.length, true);
      dv.setUint32(22, data.length, true);
      dv.setUint16(26, name.length, true);
      dv.setUint16(28, 0, true);
      lh.set(name, 30);
      parts.push(lh, data);
      var ch = new Uint8Array(46 + name.length);
      var cv = new DataView(ch.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, 0, true);
      cv.setUint16(12, time, true);
      cv.setUint16(14, date, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, data.length, true);
      cv.setUint32(24, data.length, true);
      cv.setUint16(28, name.length, true);
      cv.setUint32(42, offset, true);
      ch.set(name, 46);
      central.push(ch);
      offset += lh.length + data.length;
    });
    var centralSize = central.reduce(function (n, c) { return n + c.length; }, 0);
    var eocd = new Uint8Array(22);
    var ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(8, files.length, true);
    ev.setUint16(10, files.length, true);
    ev.setUint32(12, centralSize, true);
    ev.setUint32(16, offset, true);
    return new Blob(parts.concat(central, [eocd]), { type: "application/zip" });
  }

  function download(blob, name) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  }

  function exportZip() {
    var p = project();
    if (!p) return;
    var safe = p.name.replace(/[\\/:*?"<>|]+/g, "-").trim() || "project";
    download(zipBlob(p.files), safe + ".zip");
    setStatus("نزّل ZIP: " + safe + ".zip", false, true);
  }

  /* ---------------- المشاركة ---------------- */
  function b64url(bytes) {
    var s = "";
    for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }
  function unb64url(text) {
    var s = String(text).replace(/-/g, "+").replace(/_/g, "/");
    while (s.length % 4) s += "=";
    var bin = atob(s), out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function sharePayload(p) {
    var json = JSON.stringify({ n: p.name, f: p.files.map(function (f) { return { n: f.name, l: f.lang, c: String(f.content) }; }) });
    var bytes = new TextEncoder().encode(json);
    var plain = "r" + b64url(bytes);
    if (typeof CompressionStream !== "function") return Promise.resolve(plain);
    try {
      var stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream("deflate-raw"));
      return new Response(stream).arrayBuffer()
        .then(function (buf) { return "z" + b64url(new Uint8Array(buf)); })
        .catch(function () { return plain; });
    } catch (e) {
      return Promise.resolve(plain);
    }
  }

  function decodeShare(payload) {
    var kind = payload.charAt(0);
    var bytes = unb64url(payload.slice(1));
    var plain = function () { return Promise.resolve(JSON.parse(new TextDecoder().decode(bytes))); };
    if (kind !== "z" || typeof DecompressionStream !== "function") return plain();
    var stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
    return new Response(stream).arrayBuffer()
      .then(function (buf) { return JSON.parse(new TextDecoder().decode(new Uint8Array(buf))); })
      .catch(plain);
  }

  function share() {
    var p = project();
    if (!p) return;
    setStatus("بجهّز اللينك…");
    sharePayload(p).then(function (payload) {
      var link = location.origin + location.pathname + "#p=" + payload;
      ui.shareOut.value = link;
      ui.shareHint.textContent = payload.length > MAX_SHARE
        ? "اللينك طويل (" + payload.length + " حرف) — واتساب والمتصفحات بيقصّوه. استخدم «تصدير ZIP» للمشاريع الكبيرة."
        : "اللينك شايل الكود نفسه جواه (" + payload.length + " حرف) — مفيش سيرفر. أي حد يفتحه يشوف المشروع زي ما هو.";
      toggle(ui.shareModal, true);
      setStatus("اللينك جاهز", false, true);
    }).catch(function (e) {
      setStatus("مش قادر أجهّز اللينك: " + (e && e.message ? e.message : e), true);
    });
  }

  function openShared(payload) {
    decodeShare(payload).then(function (data) {
      if (!data || !data.f) throw new Error("لينك مش سليم");
      var p = { id: uid("p"), name: (data.n || "مشروع مشترك") + " (من لينك)", updated: Date.now(), files: [], open: null };
      p.files = data.f.map(function (f) { return { id: uid("f"), name: f.n || "file.txt", lang: f.l || langOf(f.n), content: String(f.c || "") }; });
      p.open = p.files[0] ? p.files[0].id : null;
      state.projects.unshift(p);
      state.current = p.id;
      refresh();
      persist();
      if (history.replaceState) history.replaceState(null, "", location.pathname);
      run(true);
      setStatus("فتحت المشروع من اللينك — محفوظ عندك دلوقتي.", false, true);
    }).catch(function (e) {
      setStatus("اللينك مش سليم: " + (e && e.message ? e.message : e), true);
    });
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(text);
    return new Promise(function (resolve, reject) {
      try {
        var ta = document.createElement("textarea");
        ta.value = text;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        var ok = document.execCommand("copy");
        document.body.removeChild(ta);
        ok ? resolve() : reject(new Error("النسخ مش متاح"));
      } catch (e) { reject(e); }
    });
  }

  /* ---------------- الاستيراد ---------------- */
  var TEXT_EXT = /\.(html?|css|js|mjs|json|md|txt|py|sql|svg|xml|csv|yml|yaml|ts|tsx|jsx|sh)$/i;

  function readText(file) {
    return new Promise(function (resolve, reject) {
      var r = new FileReader();
      r.onload = function () { resolve(String(r.result || "")); };
      r.onerror = function () { reject(new Error("مش قادر أقرا " + file.name)); };
      r.readAsText(file);
    });
  }

  function importProjects(data) {
    var list = Array.isArray(data.projects) ? data.projects : (data.files ? [data] : []);
    if (!list.length) throw new Error("مفيش مشاريع في الملف");
    var added = 0;
    list.forEach(function (raw) {
      if (!raw || !Array.isArray(raw.files)) return;
      var p = { id: uid("p"), name: String(raw.name || "مشروع مستورد"), updated: Date.now(), files: [], open: null };
      p.files = raw.files.map(function (f) {
        return { id: uid("f"), name: String(f.name || "file.txt"), lang: f.lang || langOf(f.name), content: String(f.content || "") };
      });
      if (!p.files.length) return;
      p.open = p.files[0].id;
      state.projects.unshift(p);
      added++;
    });
    if (!added) throw new Error("مفيش ملفات سليمة");
    state.current = state.projects[0].id;
    refresh();
    persist();
    run(true);
    setStatus("استوردت " + added + " مشروع", false, true);
  }

  function importAsFiles(files) {
    var good = files.filter(function (f) { return TEXT_EXT.test(f.name); });
    if (!good.length) { setStatus("الملفات دي مش نصية — استورد ملفات كود أو نص.", true); return; }
    Promise.all(good.map(function (f) {
      return readText(f).then(function (t) { return { name: f.name, content: t }; });
    })).then(function (list) {
      var base = list[0].name.replace(/\.[^.]+$/, "") || "مشروع مستورد";
      var p = { id: uid("p"), name: base, updated: Date.now(), files: [], open: null };
      p.files = list.map(function (x) { return { id: uid("f"), name: x.name, lang: langOf(x.name), content: x.content }; });
      p.open = p.files[0].id;
      state.projects.unshift(p);
      state.current = p.id;
      refresh();
      persist();
      run(true);
      setStatus("فتحت " + p.files.length + " ملف", false, true);
    }).catch(function (e) {
      setStatus("مش قادر أقرا الملف: " + ((e && e.message) || e), true);
    });
  }

  function importAny(fileList) {
    var files = Array.prototype.slice.call(fileList || []);
    if (!files.length) return;
    if (files.length === 1 && /\.json$/i.test(files[0].name)) {
      readText(files[0]).then(function (txt) {
        var data = null;
        try { data = JSON.parse(txt); } catch (e) { data = null; }
        try {
          if (data && (Array.isArray(data.projects) || Array.isArray(data.files))) importProjects(data);
          else importAsFiles(files);
        } catch (err) {
          setStatus("الملف مش سليم: " + ((err && err.message) || err), true);
        }
      }).catch(function (e) { setStatus("مش قادر أقرا الملف: " + e.message, true); });
      return;
    }
    importAsFiles(files);
  }

  /* ---------------- نوافذ ---------------- */
  var askResolve = null;
  function ask(title, label, value, hint) {
    ui.modalTitle.textContent = title;
    ui.modalLabel.textContent = label;
    ui.modalInput.value = value || "";
    ui.modalHint.textContent = hint || "";
    toggle(ui.modal, true);
    ui.modalInput.focus();
    ui.modalInput.select();
    return new Promise(function (resolve) { askResolve = resolve; });
  }
  function closeAsk(value) {
    toggle(ui.modal, false);
    var r = askResolve;
    askResolve = null;
    if (r) r(value);
  }

  function setView(view) {
    document.body.setAttribute("data-view", view);
    Array.prototype.forEach.call(document.querySelectorAll("[data-view-btn]"), function (b) {
      b.classList.toggle("is-on", b.getAttribute("data-view-btn") === view);
    });
    if (view === "code" && cm.view) setTimeout(function () { cm.view.requestMeasure(); }, 30);
  }

  /* ---------------- محرر CodeMirror ---------------- */
  var cm = { view: null, mod: null, stateMod: null, viewMod: null, langs: null, langComp: null, busy: false, loading: false };

  function cmLangExt(lang) {
    if (!cm.langs) return [];
    var f = cm.langs[lang];
    return f ? f() : [];
  }

  function cmBaseExt(lang) {
    return [
      cm.mod.basicSetup,
      cm.viewMod.EditorView.contentAttributes.of({ dir: "ltr", autocapitalize: "off", spellcheck: "false" }),
      cm.langComp.of(cmLangExt(lang)),
      cm.viewMod.EditorView.updateListener.of(function (u) {
        if (!u.docChanged || cm.busy) return;
        onCode(u.state.doc.toString());
        var head = u.state.doc.lineAt(u.state.selection.main.head);
        ui.pos.textContent = "سطر " + head.number + " · عمود " + (u.state.selection.main.head - head.from + 1);
      })
    ];
  }

  function cmSetDoc(text, lang) {
    if (!cm.view) return;
    cm.busy = true;
    try {
      cm.view.setState(cm.stateMod.EditorState.create({ doc: String(text || ""), extensions: cmBaseExt(lang) }));
      if (ui.pos) ui.pos.textContent = "سطر 1 · عمود 1";
    } catch (e) { }
    cm.busy = false;
  }

  function cmSetLang(lang) {
    if (!cm.view) return;
    try { cm.view.dispatch({ effects: cm.langComp.reconfigure(cmLangExt(lang)) }); } catch (e) { }
  }

  function cmBoot() {
    if (cm.view || cm.loading) return;
    cm.loading = true;
    Promise.all([
      import(CDN + "codemirror@6"),
      import(CDN + "@codemirror/state@6"),
      import(CDN + "@codemirror/view@6"),
      import(CDN + "@codemirror/lang-html@6"),
      import(CDN + "@codemirror/lang-css@6"),
      import(CDN + "@codemirror/lang-javascript@6"),
      import(CDN + "@codemirror/lang-json@6"),
      import(CDN + "@codemirror/lang-python@6"),
      import(CDN + "@codemirror/lang-markdown@6"),
      import(CDN + "@codemirror/lang-sql@6")
    ]).then(function (m) {
      cm.mod = m[0]; cm.stateMod = m[1]; cm.viewMod = m[2];
      cm.langs = { html: m[3].html, css: m[4].css, js: m[5].javascript, json: m[6].json, py: m[7].python, md: m[8].markdown, sql: m[9].sql };
      cm.langComp = new cm.stateMod.Compartment();
      var f = currentFile();
      cm.view = new cm.viewMod.EditorView({
        doc: f ? String(f.content) : "",
        extensions: cmBaseExt(f ? f.lang : "txt"),
        parent: $("ed-cm")
      });
      toggle($("ed-editor"), false);
      toggle($("ed-cm"), true);
      ui.env.textContent = "CodeMirror 6 · تحرير كامل";
      if (ui.pos) ui.pos.textContent = "سطر 1 · عمود 1";
      if (window.innerWidth > 900) cm.view.focus();
    }).catch(function (e) {
      cm.loading = false;
      ui.env.textContent = "محرر بسيط · بدون مكتبات خارجية";
      log("warn", "المحرر الكامل مش متاح دلوقتي — بنستخدم المحرر البسيط. " + ((e && e.message) || ""));
    });
  }

  /* ---------------- كتابة الكود ---------------- */
  function onCode(text) {
    var f = currentFile();
    if (!f) return;
    f.content = text;
    if (text.length > MAX_FILE) setStatus("الملف عدّى " + MAX_FILE + " حرف — قصّره.", true);
    refreshSizes();
    scheduleSave();
    scheduleRun();
  }

  function netChip() {
    if (!ui.net) return;
    ui.net.textContent = state.net ? "الشبكة مفتوحة" : "الشبكة مقفولة";
    ui.net.setAttribute("aria-pressed", state.net ? "true" : "false");
  }

  /* ---------------- الربط ---------------- */
  function bind() {
    ui = {
      files: $("ed-files"), addFile: $("ed-add-file"), projName: $("ed-proj-name"), projMeta: $("ed-proj-meta"),
      code: $("ed-code"), hl: $("ed-hl"), gutter: $("ed-gutter"), lang: $("ed-lang"),
      fileName: $("ed-file-name"), pos: $("ed-pos"), saveState: $("ed-save-state"),
      run: $("ed-run"), autorun: $("ed-autorun"), renameFile: $("ed-rename-file"), deleteFile: $("ed-delete-file"),
      wrap: $("ed-frame-wrap"), empty: $("ed-frame-empty"), console: $("ed-console"),
      errorBar: $("ed-errorbar"), errorTxt: $("ed-errorbar-txt"), errorX: $("ed-errorbar-x"),
      stop: $("ed-stop"), consoleClear: $("ed-console-clear"), net: $("ed-net"), engine: $("ed-engine"),
      status: $("ed-status"), counts: $("ed-counts"), version: $("ed-version"), env: $("ed-env"),
      drawer: $("ed-drawer"), drawerClose: $("ed-drawer-close"), projList: $("ed-proj-list"), projNew: $("ed-proj-new"),
      projectsOpen: $("ed-projects-open"),
      modal: $("ed-modal"), modalTitle: $("ed-modal-title"), modalLabel: $("ed-modal-label"),
      modalInput: $("ed-modal-input"), modalHint: $("ed-modal-hint"), modalOk: $("ed-modal-ok"), modalCancel: $("ed-modal-cancel"),
      shareModal: $("ed-share-modal"), shareOut: $("ed-share-out"), shareHint: $("ed-share-hint"),
      shareCopy: $("ed-share-copy"), shareClose: $("ed-share-close"), shareBtn: $("ed-share"),
      export: $("ed-export"), import: $("ed-import"), importInput: $("ed-import-input")
    };
    ui.version.textContent = "v" + VERSION;

    /* المحرر الاحتياطي */
    ui.code.addEventListener("input", function () {
      var f = currentFile();
      if (!f) return;
      f.content = ui.code.value;
      ui.hl.innerHTML = paint(f.content, f.lang) + "\n";
      ui.gutter.textContent = gutterFor(f.content);
      syncScroll();
      updatePos();
      onCode(f.content);
    });
    ui.code.addEventListener("scroll", syncScroll);
    ui.code.addEventListener("keyup", updatePos);
    ui.code.addEventListener("click", updatePos);
    ui.code.addEventListener("keydown", function (e) {
      if (e.key === "Tab") {
        e.preventDefault();
        var s = ui.code.selectionStart, t = ui.code.selectionEnd, v = ui.code.value;
        ui.code.value = v.slice(0, s) + "  " + v.slice(t);
        ui.code.selectionStart = ui.code.selectionEnd = s + 2;
        ui.code.dispatchEvent(new Event("input"));
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") { e.preventDefault(); persist(); setStatus("اتحفظ", false, true); return; }
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") { e.preventDefault(); run(true); }
    });

    ui.lang.addEventListener("change", function () {
      var f = currentFile();
      if (!f) return;
      f.lang = ui.lang.value;
      if (cm.view) cmSetLang(f.lang);
      else ui.hl.innerHTML = paint(f.content, f.lang) + "\n";
      renderFiles();
      scheduleSave();
      scheduleRun();
    });

    /* أزرار الملفات */
    ui.addFile.addEventListener("click", function () {
      ask("ملف جديد", "الاسم (بامتداده)", "new.js", "المحرر بيعرف اللغة من الامتداد: .html .css .js .json .md .py .sql").then(function (v) {
        if (v !== null) addFile(v);
      });
    });
    ui.renameFile.addEventListener("click", function () {
      var f = currentFile();
      if (!f) return;
      ask("تغيير اسم الملف", "الاسم", f.name, "").then(function (v) { if (v !== null) renameFile(v); });
    });
    ui.deleteFile.addEventListener("click", deleteFile);
    ui.projName.addEventListener("change", function () {
      var p = project();
      if (!p) return;
      p.name = ui.projName.value.trim() || p.name;
      renderProjects();
      persist();
    });

    /* التشغيل */
    ui.run.addEventListener("click", function () { run(true); });
    ui.stop.addEventListener("click", function () { stopFrame(""); stopPy(""); setStatus("اتوقف"); });
    ui.autorun.addEventListener("change", function () {
      state.autoRun = ui.autorun.checked;
      persist();
      if (state.autoRun) scheduleRun();
    });
    ui.engine.addEventListener("change", function () {
      state.engine = ui.engine.value;
      persist();
      run(true);
    });
    ui.net.addEventListener("click", function () {
      state.net = !state.net;
      netChip();
      persist();
      run(true);
    });
    ui.consoleClear.addEventListener("click", function () { ui.console.textContent = ""; });
    ui.errorX.addEventListener("click", function () { toggle(ui.errorBar, false); });
    Array.prototype.forEach.call(document.querySelectorAll("[data-device]"), function (b) {
      b.addEventListener("click", function () {
        state.device = b.getAttribute("data-device");
        ui.wrap.setAttribute("data-device", state.device);
        Array.prototype.forEach.call(document.querySelectorAll("[data-device]"), function (x) {
          x.classList.toggle("is-on", x === b);
        });
        persist();
      });
    });

    /* المشاريع */
    ui.projectsOpen.addEventListener("click", function () { renderProjects(); toggle(ui.drawer, true); });
    ui.drawerClose.addEventListener("click", function () { toggle(ui.drawer, false); });
    ui.projNew.addEventListener("click", function () {
      ask("مشروع جديد", "اسم المشروع", "مشروع " + (state.projects.length + 1), "").then(function (v) {
        if (v !== null) newProject(v);
      });
    });

    /* النوافذ */
    ui.modalOk.addEventListener("click", function () { closeAsk(ui.modalInput.value); });
    ui.modalCancel.addEventListener("click", function () { closeAsk(null); });
    ui.modalInput.addEventListener("keydown", function (e) {
      if (e.key === "Enter") { e.preventDefault(); closeAsk(ui.modalInput.value); }
      if (e.key === "Escape") { e.preventDefault(); closeAsk(null); }
    });

    /* المشاركة */
    ui.shareBtn.addEventListener("click", share);
    ui.shareClose.addEventListener("click", function () { toggle(ui.shareModal, false); });
    ui.shareCopy.addEventListener("click", function () {
      copyText(ui.shareOut.value).then(function () { setStatus("اتنسخ", false, true); })
        .catch(function () { ui.shareOut.select(); setStatus("علّم اللينك وانسخه يدوي.", true); });
    });

    /* التصدير والاستيراد */
    ui.export.addEventListener("click", exportZip);
    ui.import.addEventListener("click", function () { ui.importInput.click(); });
    ui.importInput.addEventListener("change", function () {
      importAny(ui.importInput.files);
      ui.importInput.value = "";
    });

    /* تبديل الأجزاء على الموبايل */
    Array.prototype.forEach.call(document.querySelectorAll("[data-view-btn]"), function (b) {
      b.addEventListener("click", function () { setView(b.getAttribute("data-view-btn")); });
    });

    /* رسائل المعاينة */
    window.addEventListener("message", function (ev) {
      var d = ev.data;
      if (!d || d.mry !== 1) return;
      if (!frame || ev.source !== frame.contentWindow) return;
      if (d.token !== frameToken) return;
      if (d.kind === "ready") {
        frameReady = true;
        clearTimeout(frameTimer);
        if (!frameErr) setStatus("شغّال", false, true);
        return;
      }
      log(d.kind, d.text);
    });

    window.addEventListener("beforeunload", function () { if (saveTimer) persist(); });
  }

  /* ---------------- التشغيل ---------------- */
  function start() {
    bind();
    load();
    setView("code");
    refresh();
    ui.autorun.checked = state.autoRun;
    ui.wrap.setAttribute("data-device", state.device);
    ui.engine.value = state.engine || "auto";
    netChip();
    setStatus("جاهز");
    ui.saveState.textContent = "—";
    cmBoot();
    if (location.hash.indexOf("#p=") === 0) openShared(location.hash.slice(3));
    else run(true);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
