/* ============================================================
   محرر الأكواد — المنطق
   ------------------------------------------------------------
   • ملفات متعددة (HTML/CSS/JS + لغات تانية للعرض والتلوين)
   • معاينة حية جوه iframe معزول: sandbox="allow-scripts" بس
     (بدون allow-same-origin) + مهلة 5 ثواني + توكن postMessage
     + شبكة مقفولة بـ Content-Security-Policy
   • حفظ محلي، تصدير ZIP، مشاركة بلينك (الكود جوه اللينك نفسه)
   ============================================================ */
(function () {
  "use strict";

  var VERSION = "1.0.1";
  var KEY = "mry.editor.v1";
  var MAX_FILE = 60000;     /* سقف الملف الواحد */
  var MAX_TOTAL = 200000;   /* سقف المشروع كله */
  var MAX_SHARE = 12000;    /* لينك أطول من كده بيتقص في الواتساب */
  var RUN_MS = 5000;        /* مهلة التنفيذ */
  var MAX_LOG = 200;

  var LANGS = { html: "HTML", css: "CSS", js: "JavaScript", json: "JSON", md: "Markdown", py: "Python", sql: "SQL", txt: "نص عادي" };
  var EXT = { html: "html", htm: "html", css: "css", js: "js", mjs: "js", json: "json", md: "md", py: "py", sql: "sql", txt: "txt", xml: "html", svg: "html" };
  var CSP_META = '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\'; style-src \'unsafe-inline\'; img-src data: blob:; font-src data:; media-src data: blob:; connect-src \'none\'; frame-src \'none\'; child-src \'none\'; worker-src \'none\'; form-action \'none\'; base-uri \'none\'">';

  /* ---------------- أدوات صغيرة ---------------- */
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); }
  function uid(p) { return (p || "x") + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4); }
  function pad2(n) { return (n < 10 ? "0" : "") + n; }
  /* إظهار/إخفاء حتمي: السمة hidden + كلاس is-open (مش معتمدين على سمة لوحدها) */
  function toggle(el, on) {
    if (!el) return;
    el.hidden = !on;
    if (el.classList) el.classList.toggle("is-open", !!on);
  }
  function clock() { var d = new Date(); return pad2(d.getHours()) + ":" + pad2(d.getMinutes()); }
  function langOf(name) { var ext = String(name || "").split(".").pop().toLowerCase(); return EXT[ext] || "txt"; }
  function chars(files) { return files.reduce(function (n, f) { return n + f.content.length; }, 0); }

  /* ---------------- التلوين ---------------- */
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
  var state = { projects: [], current: null, autoRun: true, device: "full" };
  var ui = {};
  var saveTimer = null, runTimer = null;
  var frame = null, frameToken = null, frameTimer = null, frameReady = false;

  function demoProject() {
    return {
      id: uid("p"),
      name: "مشروع تجريبي",
      updated: Date.now(),
      files: [
        { id: uid("f"), name: "index.html", lang: "html", content: '<!doctype html>\n<html lang="ar" dir="rtl">\n<head>\n  <meta charset="utf-8">\n  <meta name="viewport" content="width=device-width,initial-scale=1">\n  <title>تجربة</title>\n</head>\n<body>\n  <main>\n    <h1>أهلاً يا مستر يوسف</h1>\n    <p>عدّل الكود على الشمال وشوف النتيجة هنا على طول.</p>\n    <button id="go">اضغط</button>\n    <p id="out">العدد: 0</p>\n  </main>\n</body>\n</html>\n' },
        { id: uid("f"), name: "style.css", lang: "css", content: "body{margin:0;font-family:system-ui,\"Segoe UI\",Tahoma;background:#f4f6f5;color:#16211d}\nmain{max-width:520px;margin:0 auto;padding:28px 18px}\nh1{font-size:1.4rem;margin:0 0 8px}\np{color:#5d6b65;line-height:1.9}\nbutton{font:inherit;font-weight:800;border:0;border-radius:12px;padding:12px 22px;background:#0f6b57;color:#fff;cursor:pointer}\nbutton:active{transform:scale(.98)}\n#out{font-weight:800;color:#0f6b57;font-size:1.1rem}\n" },
        { id: uid("f"), name: "app.js", lang: "js", content: 'var n = 0;\nvar out = document.getElementById("out");\nvar btn = document.getElementById("go");\n\nbtn.addEventListener("click", function () {\n  n += 1;\n  out.textContent = "العدد: " + n;\n  console.log("العدد بقى " + n);\n});\n\nconsole.log("الصفحة اشتغلت ✓");\n' }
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
      localStorage.setItem(KEY, JSON.stringify({ v: 1, projects: state.projects, current: state.current }));
      ui.saveState.textContent = "اتحفظ " + clock();
      return true;
    } catch (e) {
      ui.saveState.textContent = "مش قادر أحفظ";
      setStatus("الذاكرة المحلية اتملّت — نضّف مشروع قديم أو صدّر ZIP.", true);
      return false;
    }
  }
  function scheduleSave() {
    clearTimeout(saveTimer);
    ui.saveState.textContent = "بيتحفظ…";
    saveTimer = setTimeout(function () { persist(); }, 600);
  }

  /* ---------------- الرسم ---------------- */
  function setStatus(text, bad, ok) {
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
      btn.innerHTML = '<span class="ed-file__ico">' + esc((LANGS[f.lang] || "TXT").slice(0, 4)) + '</span><span class="ed-file__name">' + esc(f.name) + '</span><span class="ed-file__size">' + f.content.length + "</span>";
      btn.addEventListener("click", function () { openFile(f.id); });
      li.appendChild(btn);
      ui.files.appendChild(li);
    });
    ui.projName.value = p.name;
    ui.projMeta.textContent = p.files.length + " ملف";
    ui.counts.textContent = p.files.length + " ملف · " + chars(p.files) + " حرف";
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

  function renderCode(f) {
    if (!f) {
      ui.code.value = "";
      ui.hl.innerHTML = "";
      ui.gutter.textContent = "1";
      ui.fileName.textContent = "—";
      return;
    }
    ui.code.value = f.content;
    ui.hl.innerHTML = paint(f.content, f.lang) + "\n";
    ui.gutter.textContent = gutterFor(f.content);
    ui.fileName.textContent = f.name;
    renderLangSelect(f);
    syncScroll();
    updatePos();
  }

  function gutterFor(text) {
    var n = String(text || "").split("\n").length;
    var out = [];
    for (var i = 1; i <= n; i++) out.push(String(i));
    return out.join("\n");
  }

  function syncScroll() {
    ui.hl.scrollTop = ui.code.scrollTop;
    ui.hl.scrollLeft = ui.code.scrollLeft;
    ui.gutter.scrollTop = ui.code.scrollTop;
  }

  function updatePos() {
    var v = ui.code.value.slice(0, ui.code.selectionStart);
    var lines = v.split("\n");
    ui.pos.textContent = "سطر " + lines.length + " · عمود " + (lines[lines.length - 1].length + 1);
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
    ui.code.focus();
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
    p.files = p.files.filter(function (x) { return x.id !== f.id; });
    p.open = (p.files[0] || {}).id || null;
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

  /* ---------------- المعاينة ---------------- */
  function bootCode(token) {
    return [
      "(function(){",
      "var T=" + JSON.stringify(token) + ";",
      "function send(kind,text){try{parent.postMessage({mry:1,token:T,kind:kind,text:String(text)},'*')}catch(e){}}",
      "function fmt(a){try{return typeof a==='string'?a:JSON.stringify(a)}catch(e){return String(a)}}",
      "['log','info','warn','error','debug'].forEach(function(k){var old=console[k];console[k]=function(){send(k==='debug'?'log':k,Array.prototype.slice.call(arguments).map(fmt).join(' '));try{old.apply(console,arguments)}catch(e){}};});",
      "window.addEventListener('error',function(e){send('error',(e.message||'خطأ')+(e.filename?' — '+e.filename+':'+(e.lineno||0):''))});",
      "window.addEventListener('unhandledrejection',function(e){var r=e&&e.reason;send('error','وعد فشل: '+(r&&r.message?r.message:fmt(r)))});",
      "function ready(){send('ready','')}",
      "if(document.readyState==='complete'||document.readyState==='interactive'){setTimeout(ready,0)}else{document.addEventListener('DOMContentLoaded',ready)}",
      "})();"
    ].join("\n");
  }

  function buildDoc(p, token) {
    var css = [], scripts = [], html = null;
    p.files.forEach(function (f) {
      if (f.lang === "css") {
        css.push('<style data-file="' + esc(f.name) + '">\n' + f.content.replace(/<\/style/gi, "<\\/style") + "\n</style>");
      } else if (f.lang === "js") {
        scripts.push("<script>//# sourceURL=" + f.name.replace(/[^\w.\-]/g, "_") + "\n" + f.content.replace(/<\/script/gi, "<\\/script") + "\n<\/script>");
      } else if (f.lang === "html" && !html) {
        html = f;
      }
    });
    var head = CSP_META + "<script>" + bootCode(token) + "<\/script>\n" + css.join("\n");
    var tail = scripts.join("\n");
    if (html) {
      var doc = html.content;
      if (/<\/head>/i.test(doc)) doc = doc.replace(/<\/head>/i, head + "\n</head>");
      else if (/<body[^>]*>/i.test(doc)) doc = doc.replace(/<body[^>]*>/i, function (m) { return m + head; });
      else doc = head + doc;
      if (tail) doc = /<\/body>/i.test(doc) ? doc.replace(/<\/body>/i, tail + "\n</body>") : doc + tail;
      return doc;
    }
    return '<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">' + head + '</head><body><div id="app"></div>' + tail + "</body></html>";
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

  function run(manual) {
    var p = project();
    if (!p || !p.files.length) return;
    var total = chars(p.files);
    if (total > MAX_TOTAL) {
      log("error", "المشروع أكبر من السقف (" + MAX_TOTAL + " حرف). قسّمه مشروعين.");
      setStatus("الكود أكبر من السقف", true);
      return;
    }
    var big = p.files.filter(function (f) { return f.content.length > MAX_FILE; })[0];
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

    frame = document.createElement("iframe");
    frame.setAttribute("sandbox", "allow-scripts");
    frame.setAttribute("title", "معاينة معزولة");
    frame.setAttribute("referrerpolicy", "no-referrer");
    frameToken = token;
    frameReady = false;
    ui.wrap.appendChild(frame);
    frame.srcdoc = buildDoc(p, token);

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
      var data = enc.encode(f.content);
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
    var json = JSON.stringify({ n: p.name, f: p.files.map(function (f) { return { n: f.name, l: f.lang, c: f.content }; }) });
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
        ? "اللينك طويل (" + payload.length + " حرف) — واتساب والمتصفحات بيقصّوه. للحجم ده محتاج سيرفر (Supabase) يخزّن المشروع ويرجّع لينك قصير."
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
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text);
    }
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
  function importJson(file) {
    var reader = new FileReader();
    reader.onload = function () {
      try {
        var data = JSON.parse(String(reader.result || "{}"));
        var list = Array.isArray(data.projects) ? data.projects : (data.files ? [data] : []);
        if (!list.length) throw new Error("مفيش مشاريع في الملف");
        var added = 0;
        list.forEach(function (raw) {
          if (!raw || !Array.isArray(raw.files)) return;
          var p = { id: uid("p"), name: String(raw.name || "مشروع مستورد"), updated: Date.now(), files: [], open: null };
          p.files = raw.files.map(function (f) {
            return { id: uid("f"), name: String(f.name || "file.txt"), lang: f.lang || langOf(f.name), content: String(f.content || "") };
          });
          p.open = p.files[0] ? p.files[0].id : null;
          state.projects.unshift(p);
          added++;
        });
        if (!added) throw new Error("مفيش ملفات سليمة");
        state.current = state.projects[0].id;
        refresh();
        persist();
        run(true);
        setStatus("استوردت " + added + " مشروع", false, true);
      } catch (e) {
        setStatus("الملف مش سليم: " + (e && e.message ? e.message : e), true);
      }
    };
    reader.readAsText(file);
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
      stop: $("ed-stop"), consoleClear: $("ed-console-clear"),
      status: $("ed-status"), counts: $("ed-counts"), version: $("ed-version"),
      drawer: $("ed-drawer"), drawerClose: $("ed-drawer-close"), projList: $("ed-proj-list"), projNew: $("ed-proj-new"),
      projectsOpen: $("ed-projects-open"),
      modal: $("ed-modal"), modalTitle: $("ed-modal-title"), modalLabel: $("ed-modal-label"),
      modalInput: $("ed-modal-input"), modalHint: $("ed-modal-hint"), modalOk: $("ed-modal-ok"), modalCancel: $("ed-modal-cancel"),
      shareModal: $("ed-share-modal"), shareOut: $("ed-share-out"), shareHint: $("ed-share-hint"),
      shareCopy: $("ed-share-copy"), shareClose: $("ed-share-close"), shareBtn: $("ed-share"),
      export: $("ed-export"), import: $("ed-import"), importInput: $("ed-import-input")
    };
    ui.version.textContent = "v" + VERSION;

    /* المحرر */
    ui.code.addEventListener("input", function () {
      var f = currentFile();
      if (!f) return;
      if (ui.code.value.length > MAX_FILE) {
        setStatus("الملف عدّى " + MAX_FILE + " حرف — قصّره.", true);
      }
      f.content = ui.code.value;
      ui.hl.innerHTML = paint(f.content, f.lang) + "\n";
      ui.gutter.textContent = gutterFor(f.content);
      syncScroll();
      updatePos();
      renderFiles();
      scheduleSave();
      scheduleRun();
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
      ui.hl.innerHTML = paint(f.content, f.lang) + "\n";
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
    ui.stop.addEventListener("click", function () { stopFrame(""); setStatus("اتوقف"); });
    ui.autorun.addEventListener("change", function () {
      state.autoRun = ui.autorun.checked;
      if (state.autoRun) scheduleRun();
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
      copyText(ui.shareOut.value).then(function () { setStatus("اتنسخ ✓", false, true); })
        .catch(function () { ui.shareOut.select(); setStatus("علّم اللينك وانسخه يدوي.", true); });
    });

    /* التصدير والاستيراد */
    ui.export.addEventListener("click", exportZip);
    ui.import.addEventListener("click", function () { ui.importInput.click(); });
    ui.importInput.addEventListener("change", function () {
      var file = ui.importInput.files && ui.importInput.files[0];
      if (file) importJson(file);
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
        setStatus("شغّال ✓", false, true);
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
    setStatus("جاهز");
    ui.saveState.textContent = "—";
    if (location.hash.indexOf("#p=") === 0) openShared(location.hash.slice(3));
    else run(true);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
