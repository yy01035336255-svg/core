/* ============================================================
   الواجهة — متعرفش حاجة عن مكان التنفيذ ولا عن نوع المحرر.
   بتتكلم مع: Editor API + Runner API + Store API (js/api.js).
   ============================================================ */
import { VERSION, EDITOR_API, RUNNER_API, STORE_API, assertApi } from "./api.js";
import { createLocalStore } from "./store.js";
import { createMonacoEditor } from "./editor-monaco.js";
import { createPlainEditor } from "./editor-plain.js";
import { createPageRunner } from "./runner-page.js";
import { createPythonRunner } from "./runner-python.js";
import { createApiRunner } from "./runner-api.js";

const KEY = "mry.editor.v1";
const MAX_FILE = 120000;
const MAX_TOTAL = 400000;
const MAX_SHARE = 12000;
const MAX_LOG = 200;

const LANGS = { html: "HTML", css: "CSS", js: "JavaScript", json: "JSON", md: "Markdown", py: "Python", sql: "SQL", ts: "TypeScript", c: "C", cpp: "C++", java: "Java", cs: "C#", go: "Go", rs: "Rust", php: "PHP", rb: "Ruby", kt: "Kotlin", swift: "Swift", lua: "Lua", dart: "Dart", sh: "Bash", txt: "نص عادي" };
const SHORT = { html: "HTML", css: "CSS", js: "JS", json: "JSON", md: "MD", py: "PY", sql: "SQL", ts: "TS", c: "C", cpp: "C++", java: "JAVA", cs: "C#", go: "GO", rs: "RS", php: "PHP", rb: "RB", kt: "KT", swift: "SWIFT", lua: "LUA", dart: "DART", sh: "SH", txt: "TXT" };
const EXT = { html: "html", htm: "html", css: "css", js: "js", mjs: "js", json: "json", md: "md", py: "py", sql: "sql", txt: "txt", xml: "html", svg: "html", ts: "ts", c: "c", h: "c", cpp: "cpp", cc: "cpp", java: "java", cs: "cs", go: "go", rs: "rs", php: "php", rb: "rb", kt: "kt", swift: "swift", lua: "lua", dart: "dart", sh: "sh" };

/* ---------------- أدوات ---------------- */
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s == null ? "" : s)
  .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const uid = (p) => (p || "x") + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);
const pad2 = (n) => (n < 10 ? "0" : "") + n;
const clock = () => { const d = new Date(); return pad2(d.getHours()) + ":" + pad2(d.getMinutes()); };
const langOf = (name) => EXT[String(name || "").split(".").pop().toLowerCase()] || "txt";
const chars = (files) => files.reduce((n, f) => n + String(f.content || "").length, 0);
const shortLang = (l) => SHORT[l] || "TXT";
function toggle(el, on) {
  if (!el) return;
  el.hidden = !on;
  if (el.classList) el.classList.toggle("is-open", !!on);
}

/* ---------------- الحالة ---------------- */
const store = createLocalStore(KEY);
const pageRunner = createPageRunner();
const pyRunner = createPythonRunner();
const apiRunner = createApiRunner();
const runners = [pageRunner, pyRunner, apiRunner];

const state = {
  projects: [],
  current: null,
  prefs: { autoRun: true, device: "full", net: false, engine: "auto" }
};
let ui = {};
let editor = null;
let saveTimer = null, runTimer = null;
let lastSig = "";

function byId(id) { return state.projects.find((p) => p.id === id) || null; }
function project() { return byId(state.current); }
function currentFile() {
  const p = project();
  if (!p) return null;
  return p.files.find((f) => f.id === p.open) || p.files[0] || null;
}

/* ---------------- التخزين ---------------- */
function persist() {
  const p = project();
  if (p) p.updated = Date.now();
  const ok = store.save({ projects: state.projects, current: state.current, prefs: state.prefs });
  if (ok) { lastSig = projectsSig(state.projects); if (ui.saveState) ui.saveState.textContent = "اتحفظ " + clock(); }
  else {
    if (ui.saveState) ui.saveState.textContent = "مش قادر أحفظ";
    setStatus("الذاكرة المحلية اتملّت — نضّف مشروع قديم أو صدّر ZIP.", true);
  }
  return ok;
}
function scheduleSave() {
  clearTimeout(saveTimer);
  if (ui.saveState) ui.saveState.textContent = "بيتحفظ…";
  saveTimer = setTimeout(persist, 600);
}

function demoProject() {
  return {
    id: uid("p"),
    name: "مشروع تجريبي",
    updated: Date.now(),
    files: [
      { id: uid("f"), name: "index.html", lang: "html", content: '<!doctype html>\n<html lang="ar" dir="rtl">\n<head>\n  <meta charset="utf-8">\n  <meta name="viewport" content="width=device-width,initial-scale=1">\n  <title>تجربة</title>\n</head>\n<body>\n  <main>\n    <h1>أهلاً يا مستر يوسف</h1>\n    <p>عدّل الكود على الشمال وشوف النتيجة هنا على طول.</p>\n    <button id="go">اضغط</button>\n    <p id="out">العدد: 0</p>\n  </main>\n</body>\n</html>\n' },
      { id: uid("f"), name: "style.css", lang: "css", content: "body{margin:0;font-family:system-ui,\"Segoe UI\",Tahoma;background:#fffdf6;color:var(--ink, #1c1c1c)}\nmain{max-width:520px;margin:0 auto;padding:28px 18px}\nh1{font-size:1.4rem;margin:0 0 8px}\np{color:#6f6a5f;line-height:1.9}\nbutton{font:inherit;font-weight:800;border:0;border-radius:12px;padding:12px 22px;background:#f2b705;color:#241d00;cursor:pointer}\nbutton:active{transform:scale(.98)}\n#out{font-weight:800;color:#7a5b00;font-size:1.1rem}\n" },
      { id: uid("f"), name: "app.js", lang: "js", content: 'var n = 0;\nvar out = document.getElementById("out");\nvar btn = document.getElementById("go");\n\nbtn.addEventListener("click", function () {\n  n += 1;\n  out.textContent = "العدد: " + n;\n  console.log("العدد بقى " + n);\n});\n\nconsole.log("الصفحة اشتغلت");\n' }
    ]
  };
}

function load() {
  const data = store.load();
  if (data) {
    state.projects = data.projects;
    state.current = data.current;
    state.prefs = data.prefs;
  }
  if (!state.projects.length) {
    const demo = demoProject();
    demo.open = demo.files[0].id;
    state.projects = [demo];
    state.current = demo.id;
  }
  if (!byId(state.current)) state.current = state.projects[0].id;
  const p = project();
  if (p && !p.open) p.open = (p.files[0] || {}).id || null;
}

/* ---------------- الرسم ---------------- */
function setStatus(text, bad, ok) {
  if (!ui.status) return;
  ui.status.textContent = text || "";
  ui.status.className = bad ? "is-bad" : (ok ? "is-ok" : "");
}

function renderFiles() {
  const p = project();
  ui.files.innerHTML = "";
  if (!p) return;
  const open = currentFile();
  p.files.forEach((f) => {
    const li = document.createElement("li");
    li.className = "ed-file" + (open && open.id === f.id ? " is-on" : "");
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "ed-file__btn";
    btn.innerHTML = '<span class="ed-file__ico">' + esc(shortLang(f.lang)) + '</span>' +
      '<span class="ed-file__name">' + esc(f.name) + '</span>' +
      '<span class="ed-file__size">' + String(f.content || "").length + "</span>";
    btn.addEventListener("click", () => openFile(f.id));
    li.appendChild(btn);
    ui.files.appendChild(li);
  });
  ui.projName.value = p.name;
  ui.projMeta.textContent = p.files.length + " ملف";
  ui.counts.textContent = p.files.length + " ملف · " + chars(p.files) + " حرف";
}

function refreshSizes() {
  const p = project();
  if (!p) return;
  const nodes = ui.files.querySelectorAll(".ed-file__size");
  for (let i = 0; i < nodes.length && i < p.files.length; i++) {
    nodes[i].textContent = String(p.files[i].content || "").length;
  }
  ui.counts.textContent = p.files.length + " ملف · " + chars(p.files) + " حرف";
}

function renderLangSelect(f) {
  ui.lang.innerHTML = "";
  Object.keys(LANGS).forEach((key) => {
    const opt = document.createElement("option");
    opt.value = key;
    opt.textContent = LANGS[key];
    if (f && f.lang === key) opt.selected = true;
    ui.lang.appendChild(opt);
  });
}

function renderCode(f) {
  if (!f) {
    if (editor) editor.setDoc("");
    ui.fileName.textContent = "—";
    return;
  }
  ui.fileName.textContent = f.name;
  renderLangSelect(f);
  if (editor) {
    editor.setDoc(f.content);
    editor.setLanguage(f.lang);
  }
}

function renderProjects() {
  ui.projList.innerHTML = "";
  state.projects.forEach((p) => {
    const li = document.createElement("li");
    li.className = "ed-proj-item" + (p.id === state.current ? " is-on" : "");
    const when = p.updated ? new Date(p.updated) : null;
    li.innerHTML = '<div class="ed-proj-item__top"><button type="button" class="ed-proj-item__name">' + esc(p.name) + "</button></div>" +
      '<span class="ed-proj-item__meta">' + p.files.length + " ملف · " + chars(p.files) + " حرف" +
      (when ? " · " + pad2(when.getDate()) + "/" + pad2(when.getMonth() + 1) + " " + pad2(when.getHours()) + ":" + pad2(when.getMinutes()) : "") + "</span>" +
      '<div class="ed-proj-item__row"><button type="button" class="ed-btn ed-btn--sm ed-btn--ghost" data-act="dup">نسخة</button>' +
      '<button type="button" class="ed-btn ed-btn--sm ed-btn--ghost" data-act="name">اسم</button>' +
      '<button type="button" class="ed-btn ed-btn--sm ed-btn--danger" data-act="del">حذف</button></div>';
    li.querySelector(".ed-proj-item__name").addEventListener("click", () => openProject(p.id));
    li.querySelector('[data-act="dup"]').addEventListener("click", () => duplicateProject(p.id));
    li.querySelector('[data-act="name"]').addEventListener("click", () => {
      ask("اسم المشروع", "الاسم", p.name, "").then((v) => {
        if (v === null) return;
        p.name = String(v).trim() || p.name;
        refresh();
        persist();
      });
    });
    li.querySelector('[data-act="del"]').addEventListener("click", () => removeProject(p.id));
    ui.projList.appendChild(li);
  });
}

function refresh() {
  renderFiles();
  renderCode(currentFile());
  renderProjects();
}

/* ---------------- عمليات الملفات ---------------- */
function openFile(id) {
  const p = project();
  if (!p) return;
  p.open = id;
  renderFiles();
  renderCode(currentFile());
  scheduleSave();
  if (window.innerWidth <= 900) setView("code");
}

function openProject(id) {
  const p = byId(id);
  if (!p) return;
  state.current = id;
  if (!p.open) p.open = (p.files[0] || {}).id || null;
  refresh();
  scheduleSave();
  toggle(ui.drawer, false);
  run(true);
}

function addFile(name) {
  const p = project();
  if (!p) return;
  let clean = String(name || "").trim();
  if (!clean) return;
  if (!/\.[a-z0-9]+$/i.test(clean)) clean += ".txt";
  if (p.files.some((f) => f.name === clean)) { setStatus("فيه ملف بالاسم ده بالفعل.", true); return; }
  const f = { id: uid("f"), name: clean, lang: langOf(clean), content: "" };
  p.files.push(f);
  p.open = f.id;
  refresh();
  scheduleSave();
  if (window.innerWidth <= 900) setView("code");
  if (editor) editor.focus();
}

function renameFile(name) {
  const p = project(), f = currentFile();
  if (!p || !f) return;
  let clean = String(name || "").trim();
  if (!clean) return;
  if (!/\.[a-z0-9]+$/i.test(clean)) clean += "." + (f.lang === "html" ? "html" : f.lang);
  if (p.files.some((x) => x.id !== f.id && x.name === clean)) { setStatus("الاسم ده مستخدم في ملف تاني.", true); return; }
  f.name = clean;
  f.lang = langOf(clean);
  refresh();
  scheduleSave();
}

function deleteFile() {
  const p = project(), f = currentFile();
  if (!p || !f) return;
  if (p.files.length === 1) { setStatus("المشروع لازم يفضل فيه ملف واحد على الأقل.", true); return; }
  if (!window.confirm('أحذف "' + f.name + '"؟')) return;
  const idx = p.files.indexOf(f);
  p.files = p.files.filter((x) => x.id !== f.id);
  const next = p.files[Math.min(idx, p.files.length - 1)] || p.files[0];
  p.open = next.id;
  refresh();
  scheduleSave();
}

function newProject(name) {
  const p = { id: uid("p"), name: String(name || "مشروع جديد").trim() || "مشروع جديد", updated: Date.now(), files: [] };
  const f = { id: uid("f"), name: "index.html", lang: "html", content: '<!doctype html>\n<html lang="ar" dir="rtl">\n<head>\n  <meta charset="utf-8">\n  <meta name="viewport" content="width=device-width,initial-scale=1">\n  <title>صفحة جديدة</title>\n</head>\n<body>\n  <h1>صفحة جديدة</h1>\n  <p>ابدأ الكتابة من هنا.</p>\n</body>\n</html>\n' };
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
  const src = byId(id);
  if (!src) return;
  const copy = JSON.parse(JSON.stringify(src));
  copy.id = uid("p");
  copy.name = src.name + " (نسخة)";
  copy.updated = Date.now();
  copy.files.forEach((f) => { f.id = uid("f"); });
  copy.open = copy.files[0] ? copy.files[0].id : null;
  state.projects.unshift(copy);
  state.current = copy.id;
  refresh();
  persist();
}

function removeProject(id) {
  const p = byId(id);
  if (!p) return;
  if (!window.confirm('أحذف مشروع "' + p.name + '" نهائيًا؟')) return;
  state.projects = state.projects.filter((x) => x.id !== id);
  if (!state.projects.length) { newProject("مشروع جديد"); return; }
  if (state.current === id) state.current = state.projects[0].id;
  refresh();
  persist();
}

/* ---------------- التشغيل ---------------- */
function pickRunner(p) {
  const e = state.prefs.engine;
  if (e === "py") return pyRunner;
  if (e === "api") return apiRunner;
  if (e === "page" || e === "js") return pageRunner;
  /* تلقائي: صفحة لو فيه HTML، بايثون لو فيه .py، غير كده API لو اللغة مدعومة */
  const hasHtml = p.files.some((f) => f.lang === "html");
  if (hasHtml) return pageRunner;
  const hasPy = p.files.some((f) => f.lang === "py");
  const hasJs = p.files.some((f) => f.lang === "js");
  if (hasPy && !hasJs) return pyRunner;
  if (hasJs) return pageRunner;
  if (apiRunner.canRun(p)) return apiRunner;
  return pageRunner;
}

function log(kind, text) {
  const map = { log: "", info: "", warn: "warn", error: "error", ok: "ok" };
  const line = document.createElement("div");
  line.className = "ed-log" + (map[kind] ? " ed-log--" + kind : "");
  const t = document.createElement("span");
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

function run(manual) {
  const p = project();
  if (!p || !p.files.length) return;
  if (chars(p.files) > MAX_TOTAL) {
    log("error", "المشروع أكبر من السقف (" + MAX_TOTAL + " حرف). قسّمه مشروعين.");
    setStatus("الكود أكبر من السقف", true);
    return;
  }
  const big = p.files.find((f) => String(f.content).length > MAX_FILE);
  if (big) {
    log("error", 'الملف "' + big.name + '" أكبر من ' + MAX_FILE + " حرف.");
    setStatus("ملف كبير أوي", true);
    return;
  }
  const runner = pickRunner(p);
  hadError = false;
  ui.console.textContent = "";
  toggle(ui.empty, false);
  toggle(ui.errorBar, false);
  if (runner.id !== "page" && ui.wrap.querySelector("iframe")) ui.wrap.innerHTML = "";
  setStatus(manual ? "بيتشغّل…" : "تحديث…");
  const hasHtml = p.files.some((f) => f.lang === "html");
  runner.run({
    files: p.files,
    host: ui.wrap,
    net: state.prefs.net,
    noHtml: runner.id === "page" && (state.prefs.engine === "js" || (!hasHtml && p.files.some((f) => f.lang === "js")))
  });
}

function scheduleRun() {
  if (!state.prefs.autoRun) return;
  clearTimeout(runTimer);
  runTimer = setTimeout(() => run(false), 900);
}

/* ---------------- ZIP ---------------- */
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(bytes) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}
function zipBlob(files) {
  const enc = new TextEncoder();
  const now = new Date();
  const time = ((now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1)) & 0xFFFF;
  const date = (((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate()) & 0xFFFF;
  const parts = [], central = [];
  let offset = 0;
  files.forEach((f) => {
    const name = enc.encode(f.name);
    const data = enc.encode(String(f.content));
    const crc = crc32(data);
    const lh = new Uint8Array(30 + name.length);
    const dv = new DataView(lh.buffer);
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
    const ch = new Uint8Array(46 + name.length);
    const cv = new DataView(ch.buffer);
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
  const centralSize = central.reduce((n, c) => n + c.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  return new Blob(parts.concat(central, [eocd]), { type: "application/zip" });
}
function download(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
function exportZip() {
  const p = project();
  if (!p) return;
  const safe = p.name.replace(/[\\/:*?"<>|]+/g, "-").trim() || "project";
  download(zipBlob(p.files), safe + ".zip");
  setStatus("نزّل ZIP: " + safe + ".zip", false, true);
}

/* ---------------- المشاركة ---------------- */
function b64url(bytes) {
  let s = "";
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function unb64url(text) {
  let s = String(text).replace(/-/g, "+").replace(/_/g, "/");
  while (s.length % 4) s += "=";
  const bin = atob(s), out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
function sharePayload(p) {
  const json = JSON.stringify({ n: p.name, f: p.files.map((f) => ({ n: f.name, l: f.lang, c: String(f.content) })) });
  const bytes = new TextEncoder().encode(json);
  const plain = "r" + b64url(bytes);
  if (typeof CompressionStream !== "function") return Promise.resolve(plain);
  try {
    const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream("deflate-raw"));
    return new Response(stream).arrayBuffer()
      .then((buf) => "z" + b64url(new Uint8Array(buf)))
      .catch(() => plain);
  } catch (e) { return Promise.resolve(plain); }
}
function decodeShare(payload) {
  const kind = payload.charAt(0);
  const bytes = unb64url(payload.slice(1));
  const plain = () => Promise.resolve(JSON.parse(new TextDecoder().decode(bytes)));
  if (kind !== "z" || typeof DecompressionStream !== "function") return plain();
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Response(stream).arrayBuffer()
    .then((buf) => JSON.parse(new TextDecoder().decode(new Uint8Array(buf))))
    .catch(plain);
}
function share() {
  const p = project();
  if (!p) return;
  setStatus("بجهّز اللينك…");
  sharePayload(p).then((payload) => {
    const link = location.origin + location.pathname + "#p=" + payload;
    ui.shareOut.value = link;
    ui.shareHint.textContent = payload.length > MAX_SHARE
      ? "اللينك طويل (" + payload.length + " حرف) — واتساب والمتصفحات بيقصّوه. استخدم «تصدير ZIP» للمشاريع الكبيرة."
      : "اللينك شايل الكود نفسه جواه (" + payload.length + " حرف) — مفيش سيرفر. أي حد يفتحه يشوف المشروع زي ما هو.";
    toggle(ui.shareModal, true);
    setStatus("اللينك جاهز", false, true);
  }).catch((e) => setStatus("مش قادر أجهّز اللينك: " + (e && e.message ? e.message : e), true));
}
function openShared(payload) {
  decodeShare(payload).then((data) => {
    if (!data || !data.f) throw new Error("لينك مش سليم");
    const p = { id: uid("p"), name: (data.n || "مشروع مشترك") + " (من لينك)", updated: Date.now(), files: [], open: null };
    p.files = data.f.map((f) => ({ id: uid("f"), name: f.n || "file.txt", lang: f.l || langOf(f.n), content: String(f.c || "") }));
    p.open = p.files[0] ? p.files[0].id : null;
    state.projects.unshift(p);
    state.current = p.id;
    refresh();
    persist();
    if (history.replaceState) history.replaceState(null, "", location.pathname);
    run(true);
    setStatus("فتحت المشروع من اللينك — محفوظ عندك دلوقتي.", false, true);
  }).catch((e) => setStatus("اللينك مش سليم: " + (e && e.message ? e.message : e), true));
}
function copyText(text) {
  if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(text);
  return new Promise((resolve, reject) => {
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(ta);
      ok ? resolve() : reject(new Error("النسخ مش متاح"));
    } catch (e) { reject(e); }
  });
}

/* ---------------- الاستيراد ---------------- */
const TEXT_EXT = /\.(html?|css|js|mjs|json|md|txt|py|sql|svg|xml|csv|yml|yaml|ts|tsx|jsx|sh)$/i;
function readText(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result || ""));
    r.onerror = () => reject(new Error("مش قادر أقرا " + file.name));
    r.readAsText(file);
  });
}
function importProjects(data) {
  const list = Array.isArray(data.projects) ? data.projects : (data.files ? [data] : []);
  if (!list.length) throw new Error("مفيش مشاريع في الملف");
  let added = 0;
  list.forEach((raw) => {
    if (!raw || !Array.isArray(raw.files)) return;
    const p = { id: uid("p"), name: String(raw.name || "مشروع مستورد"), updated: Date.now(), files: [], open: null };
    p.files = raw.files.map((f) => ({ id: uid("f"), name: String(f.name || "file.txt"), lang: f.lang || langOf(f.name), content: String(f.content || "") }));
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
  const good = files.filter((f) => TEXT_EXT.test(f.name));
  if (!good.length) { setStatus("الملفات دي مش نصية — استورد ملفات كود أو نص.", true); return; }
  Promise.all(good.map((f) => readText(f).then((t) => ({ name: f.name, content: t })))).then((list) => {
    const base = list[0].name.replace(/\.[^.]+$/, "") || "مشروع مستورد";
    const p = { id: uid("p"), name: base, updated: Date.now(), files: [], open: null };
    p.files = list.map((x) => ({ id: uid("f"), name: x.name, lang: langOf(x.name), content: x.content }));
    p.open = p.files[0].id;
    state.projects.unshift(p);
    state.current = p.id;
    refresh();
    persist();
    run(true);
    setStatus("فتحت " + p.files.length + " ملف", false, true);
  }).catch((e) => setStatus("مش قادر أقرا الملف: " + ((e && e.message) || e), true));
}
function importAny(fileList) {
  const files = Array.prototype.slice.call(fileList || []);
  if (!files.length) return;
  if (files.length === 1 && /\.json$/i.test(files[0].name)) {
    readText(files[0]).then((txt) => {
      let data = null;
      try { data = JSON.parse(txt); } catch (e) { data = null; }
      try {
        if (data && (Array.isArray(data.projects) || Array.isArray(data.files))) importProjects(data);
        else importAsFiles(files);
      } catch (err) { setStatus("الملف مش سليم: " + ((err && err.message) || err), true); }
    }).catch((e) => setStatus("مش قادر أقرا الملف: " + e.message, true));
    return;
  }
  importAsFiles(files);
}

/* ---------------- نوافذ ---------------- */
let askResolve = null;
function ask(title, label, value, hint) {
  ui.modalTitle.textContent = title;
  ui.modalLabel.textContent = label;
  ui.modalInput.value = value || "";
  ui.modalHint.textContent = hint || "";
  toggle(ui.modal, true);
  ui.modalInput.focus();
  ui.modalInput.select();
  return new Promise((resolve) => { askResolve = resolve; });
}
function closeAsk(value) {
  toggle(ui.modal, false);
  const r = askResolve;
  askResolve = null;
  if (r) r(value);
}

function setView(view) {
  document.body.setAttribute("data-view", view);
  Array.prototype.forEach.call(document.querySelectorAll("[data-view-btn]"), (b) => {
    b.classList.toggle("is-on", b.getAttribute("data-view-btn") === view);
  });
  if (view === "code" && editor && editor.layout) setTimeout(() => editor.layout(), 40);
}

/* ---------------- المحرر ---------------- */
let hadError = false;
let editorApiReady = null;
let resolveEditorReady = null;

function onCode(text) {
  const f = currentFile();
  if (!f) return;
  f.content = text;
  if (text.length > MAX_FILE) setStatus("الملف عدّى " + MAX_FILE + " حرف — قصّره.", true);
  refreshSizes();
  scheduleSave();
  scheduleRun();
}

async function mountEditor() {
  const host = $("ed-cm");
  const f = currentFile();
  host.innerHTML = "";
  const opts = { value: f ? f.content : "", lang: f ? f.lang : "txt" };
  try {
    const monacoEd = createMonacoEditor();
    await monacoEd.mount(host, opts);
    editor = assertApi(monacoEd, "Editor", EDITOR_API);
    ui.env.textContent = "Monaco " + monacoEd.version + " · تحرير كامل";
  } catch (e) {
    editor = assertApi(createPlainEditor(), "Editor", EDITOR_API);
    editor.mount(host, opts);
    ui.env.textContent = "محرر بسيط · Monaco مش متاح";
    log("warn", "Monaco مش متاح دلوقتي — بنستخدم المحرر البسيط. " + ((e && e.message) || ""));
  }
  editor.onChange(onCode);
  editor.onCursor((p) => { if (ui.pos) ui.pos.textContent = "سطر " + p.line + " · عمود " + p.col; });
  if (resolveEditorReady) resolveEditorReady(editor);
  return editor;
}

/* ---------------- الربط ---------------- */
function netChip() {
  if (!ui.net) return;
  ui.net.textContent = state.prefs.net ? "الشبكة مفتوحة" : "الشبكة مقفولة";
  ui.net.setAttribute("aria-pressed", state.prefs.net ? "true" : "false");
}

function bind() {
  ui = {
    files: $("ed-files"), addFile: $("ed-add-file"), projName: $("ed-proj-name"), projMeta: $("ed-proj-meta"),
    lang: $("ed-lang"), fileName: $("ed-file-name"), pos: $("ed-pos"), saveState: $("ed-save-state"),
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

  ui.lang.addEventListener("change", () => {
    const f = currentFile();
    if (!f) return;
    f.lang = ui.lang.value;
    if (editor) editor.setLanguage(f.lang);
    renderFiles();
    scheduleSave();
    scheduleRun();
  });

  ui.addFile.addEventListener("click", () => {
    ask("ملف جديد", "الاسم (بامتداده)", "new.js", "المحرر بيعرف اللغة من الامتداد: .html .css .js .json .md .py .sql")
      .then((v) => { if (v !== null) addFile(v); });
  });
  ui.renameFile.addEventListener("click", () => {
    const f = currentFile();
    if (!f) return;
    ask("تغيير اسم الملف", "الاسم", f.name, "").then((v) => { if (v !== null) renameFile(v); });
  });
  ui.deleteFile.addEventListener("click", deleteFile);
  ui.projName.addEventListener("change", () => {
    const p = project();
    if (!p) return;
    p.name = ui.projName.value.trim() || p.name;
    renderProjects();
    persist();
  });

  ui.run.addEventListener("click", () => run(true));
  ui.stop.addEventListener("click", () => {
    runners.forEach((r) => r.stop(""));
    setStatus("اتوقف");
  });
  ui.autorun.addEventListener("change", () => {
    state.prefs.autoRun = ui.autorun.checked;
    persist();
    if (state.prefs.autoRun) scheduleRun();
  });
  ui.engine.addEventListener("change", () => {
    state.prefs.engine = ui.engine.value;
    persist();
    run(true);
  });
  ui.net.addEventListener("click", () => {
    state.prefs.net = !state.prefs.net;
    netChip();
    persist();
    run(true);
  });
  ui.consoleClear.addEventListener("click", () => { ui.console.textContent = ""; });
  ui.errorX.addEventListener("click", () => toggle(ui.errorBar, false));
  Array.prototype.forEach.call(document.querySelectorAll("[data-device]"), (b) => {
    b.addEventListener("click", () => {
      state.prefs.device = b.getAttribute("data-device");
      ui.wrap.setAttribute("data-device", state.prefs.device);
      Array.prototype.forEach.call(document.querySelectorAll("[data-device]"), (x) => {
        x.classList.toggle("is-on", x === b);
      });
      persist();
    });
  });

  ui.projectsOpen.addEventListener("click", () => { renderProjects(); toggle(ui.drawer, true); });
  ui.drawerClose.addEventListener("click", () => toggle(ui.drawer, false));
  ui.projNew.addEventListener("click", () => {
    ask("مشروع جديد", "اسم المشروع", "مشروع " + (state.projects.length + 1), "")
      .then((v) => { if (v !== null) newProject(v); });
  });

  ui.modalOk.addEventListener("click", () => closeAsk(ui.modalInput.value));
  ui.modalCancel.addEventListener("click", () => closeAsk(null));
  ui.modalInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") { e.preventDefault(); closeAsk(ui.modalInput.value); }
    if (e.key === "Escape") { e.preventDefault(); closeAsk(null); }
  });

  ui.shareBtn.addEventListener("click", share);
  ui.shareClose.addEventListener("click", () => toggle(ui.shareModal, false));
  ui.shareCopy.addEventListener("click", () => {
    copyText(ui.shareOut.value).then(() => setStatus("اتنسخ", false, true))
      .catch(() => { ui.shareOut.select(); setStatus("علّم اللينك وانسخه يدوي.", true); });
  });

  ui.export.addEventListener("click", exportZip);
  ui.import.addEventListener("click", () => ui.importInput.click());
  ui.importInput.addEventListener("change", () => {
    importAny(ui.importInput.files);
    ui.importInput.value = "";
  });

  Array.prototype.forEach.call(document.querySelectorAll("[data-view-btn]"), (b) => {
    b.addEventListener("click", () => setView(b.getAttribute("data-view-btn")));
  });

  window.addEventListener("message", (ev) => {
    for (const r of runners) { if (r.handleMessage && r.handleMessage(ev)) break; }
  });

  window.addEventListener("beforeunload", () => { if (saveTimer) persist(); });
}

/* ---------------- التشغيل ---------------- */
async function start() {
  bind();
  load();
  setView("code");
  ui.autorun.checked = state.prefs.autoRun;
  ui.wrap.setAttribute("data-device", state.prefs.device);
  ui.engine.value = state.prefs.engine;
  Array.prototype.forEach.call(document.querySelectorAll("[data-device]"), (x) => {
    x.classList.toggle("is-on", x.getAttribute("data-device") === state.prefs.device);
  });
  netChip();
  setStatus("جاهز");
  ui.saveState.textContent = "—";
  renderFiles();
  renderProjects();

  for (const r of runners) {
    assertApi(r, "Runner", RUNNER_API);
    r.onEvent((type, payload) => {
      if (type === "log") {
        if (payload.kind === "error") hadError = true;
        log(payload.kind, payload.text);
      } else if (type === "status") {
        setStatus(payload.text, payload.bad, payload.ok);
      } else if (type === "ready") {
        if (!hadError) setStatus("شغّال", false, true);
      }
    });
  }

  await mountEditor();
  refresh();

  if (location.hash.indexOf("#p=") === 0) openShared(location.hash.slice(3));
  else run(true);
}

/* ---------------- API عامة للمنصة ----------------
   أي أداة تانية في core تقدر تفتح مشروع هنا من غير ما تعرف تفاصيله. */
const readyPromise = new Promise((r) => { resolveEditorReady = r; });

window.MryEditor = {
  version: VERSION,
  apis: { editor: EDITOR_API, runner: RUNNER_API, store: STORE_API },
  ready: readyPromise,
  open(data) {
    const files = (data && data.files ? data.files : []).map((f) => ({
      id: uid("f"), name: String(f.name || "file.txt"), lang: f.lang || langOf(f.name), content: String(f.content || "")
    }));
    if (!files.length) return null;
    const p = { id: uid("p"), name: String((data && data.name) || "مشروع من أداة تانية"), updated: Date.now(), files, open: files[0].id };
    state.projects.unshift(p);
    state.current = p.id;
    refresh();
    persist();
    run(true);
    return p.id;
  },
  getProject() {
    const p = project();
    return p ? { id: p.id, name: p.name, files: p.files.map((f) => ({ name: f.name, lang: f.lang, content: f.content })) } : null;
  },
  run() { run(true); }
};

/* المزامنة بتحصل تحت الصفحة: data-api بيقرا ويكتب المخزن المحلي مباشرة.
   فبدل ما نستنى حدث، بنقارن المخزن باللي في الذاكرة كل شوية: لو السيرفر جاب نسخة
   أحدث، بنعرضها بدل ما نحفظ نسخة قديمة (فاضية) فوق اللي على السيرفر.
   مابنعملش أي حاجة طول ما فيه تعديل مستني الحفظ، عشان مانضيّعش شغل المستخدم. */
function projectsSig(list) {
  return JSON.stringify((list || []).map((p) => [p.id, p.updated || ""]).sort());
}
setInterval(() => {
  if (!lastSig) { lastSig = projectsSig(state.projects); return; }
  if (saveTimer) return;
  const data = store.load();
  if (!data) return;
  const sig = projectsSig(data.projects);
  if (sig === lastSig) return;
  lastSig = sig;
  state.projects = data.projects;
  state.current = data.current;
  state.prefs = data.prefs;
  if (!byId(state.current)) state.current = state.projects[0].id;
  const p = project();
  if (p && !p.open) p.open = (p.files[0] || {}).id || null;
  refresh();
  setStatus("اتحدّث من السيرفر", false, true);
}, 5000);

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
else start();
