/* ============================================================
   runner: صفحة (HTML/CSS/JS) — التنفيذ في iframe معزول
   API:  createPageRunner() -> { api, id, label, canRun, run, stop }
   العقد كامل في js/api.js. الواجهة متعرفش حاجة عن الـiframe.
   ============================================================ */
import { RUNNER_API } from "./api.js";

const RUN_MS = 5000;      /* مهلة التنفيذ */
const LOOP_MS = 4000;     /* حارس اللفات */

/* ---------------- حارس اللفات ----------------
   بيحوّل شرط while/for/do-while ليمر على __mryTick قبل كل لفة،
   فأي لفة مش بتخلص بتوقف لوحدها بدل ما تعلّق الصفحة كلها. */
const REGEX_OK = /[\(\{\[=,:;!&|?+\-*%^~<>]$/;

function skipStr(src, i) {
  const q = src[i], n = src.length;
  let j = i + 1;
  while (j < n) {
    const c = src[j];
    if (c === "\\") { j += 2; continue; }
    if (c === q) return j + 1;
    if (q !== "`" && c === "\n") return j;
    j++;
  }
  return n;
}
function skipRegex(src, i) {
  const n = src.length;
  let j = i + 1, cls = false;
  while (j < n) {
    const c = src[j];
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
  let depth = 0, i = start;
  const n = src.length;
  while (i < n) {
    const c = src[i];
    if (c === '"' || c === "'" || c === "`") { i = skipStr(src, i); continue; }
    if (c === "/" && src[i + 1] === "/") { const j = src.indexOf("\n", i); i = j < 0 ? n : j; continue; }
    if (c === "/" && src[i + 1] === "*") { const k = src.indexOf("*/", i + 2); i = k < 0 ? n : k + 2; continue; }
    if (c === "(") depth++;
    else if (c === ")") { depth--; if (depth === 0) return i; }
    i++;
  }
  return -1;
}
function splitTop(src) {
  const parts = [];
  let cur = "", i = 0, depth = 0;
  const n = src.length;
  while (i < n) {
    const c = src[i];
    if (c === '"' || c === "'" || c === "`") { const e = skipStr(src, i); cur += src.slice(i, e); i = e; continue; }
    if (c === "/" && src[i + 1] === "/") { let j = src.indexOf("\n", i); j = j < 0 ? n : j; cur += src.slice(i, j); i = j; continue; }
    if (c === "/" && src[i + 1] === "*") { let k = src.indexOf("*/", i + 2); k = k < 0 ? n : k + 2; cur += src.slice(i, k); i = k; continue; }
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
  const parts = splitTop(inner);
  if (parts.length !== 3) return null;
  const cond = parts[1].trim();
  return parts[0] + ";" + (cond ? "__mryTick()&&(" + cond + ")" : "__mryTick()") + ";" + parts[2];
}
export function guardLoops(src) {
  const out = [];
  let i = 0, prev = "";
  const n = src.length;
  while (i < n) {
    const c = src[i];
    if (c === '"' || c === "'" || c === "`") { const e = skipStr(src, i); out.push(src.slice(i, e)); i = e; prev = "a"; continue; }
    if (c === "/" && src[i + 1] === "/") { let j = src.indexOf("\n", i); j = j < 0 ? n : j; out.push(src.slice(i, j)); i = j; continue; }
    if (c === "/" && src[i + 1] === "*") { let k = src.indexOf("*/", i + 2); k = k < 0 ? n : k + 2; out.push(src.slice(i, k)); i = k; continue; }
    if (c === "/" && REGEX_OK.test(prev)) {
      const r = skipRegex(src, i);
      if (r > i) { out.push(src.slice(i, r)); i = r; prev = "a"; continue; }
    }
    if (/[A-Za-z_$]/.test(c)) {
      const m = /^[A-Za-z_$][\w$]*/.exec(src.substr(i, 40));
      const w = m[0], end = i + w.length;
      if (w === "while" || w === "for") {
        let p = end;
        while (p < n && /\s/.test(src[p])) p++;
        if (src[p] === "(") {
          const close = matchParen(src, p);
          if (close > p) {
            const rep = guardInner(w, src.slice(p + 1, close));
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

/* ---------------- بناء الصفحة ---------------- */
function esc(s) {
  return String(s == null ? "" : s)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
function csp(net) {
  if (net) {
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
  for (const f of files) if (f.lang === "html" && /^index\.html?$/i.test(f.name)) return f;
  for (const f of files) if (f.lang === "html") return f;
  return null;
}
const safeName = (n) => String(n).replace(/[^\w.\-]/g, "_");

function buildDocRaw(files, token, map, noHtml, net) {
  const css = [], scripts = [];
  const html = noHtml ? null : entryHtml(files);
  for (const f of files) {
    if (f.lang === "css") {
      css.push('<style data-file="' + esc(f.name) + '">\n' + String(f.content).replace(/<\/style/gi, "<\\/style") + "\n</style>");
    } else if (f.lang === "js") {
      scripts.push({ name: f.name, code: guardLoops(String(f.content)) });
    }
  }
  const head = csp(net) + "<script>" + bootCode(token, map) + "<\/script>\n" + css.join("\n");
  const tail = scripts.map((s) =>
    "<script>//# sourceURL=" + safeName(s.name) + "\n" + s.code.replace(/<\/script/gi, "<\\/script") + "\n<\/script>"
  ).join("\n");
  if (html) {
    let doc = String(html.content);
    if (/<\/head>/i.test(doc)) doc = doc.replace(/<\/head>/i, head + "\n</head>");
    else if (/<body[^>]*>/i.test(doc)) doc = doc.replace(/<body[^>]*>/i, (m) => m + head);
    else doc = /^(<!doctype[^>]*>)/i.test(doc) ? doc.replace(/^(<!doctype[^>]*>)/i, "$1\n" + head) : head + doc;
    if (tail) doc = /<\/body>/i.test(doc) ? doc.replace(/<\/body>/i, tail + "\n</body>") : doc + tail;
    return doc;
  }
  return '<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">' + head + '</head><body><div id="app"></div>' + tail + "</body></html>";
}

export function buildDoc(files, token, noHtml, net) {
  const probe = buildDocRaw(files, token, [], noHtml, net);
  const map = [];
  for (const f of files) {
    if (f.lang !== "js") continue;
    const needle = "<script>//# sourceURL=" + safeName(f.name) + "\n";
    const at = probe.indexOf(needle);
    if (at < 0) continue;
    const line = probe.slice(0, at).split("\n").length;
    const lines = String(f.content).split("\n").length;
    map.push({ name: f.name, start: line + 1, end: line + lines });
  }
  return buildDocRaw(files, token, map, noHtml, net);
}

/* ---------------- الـ runner ---------------- */
export function createPageRunner() {
  let frame = null, token = null, timer = null, ready = false, onEvent = null;

  function emit(type, payload) { if (onEvent) onEvent(type, payload || {}); }

  function stop(note) {
    clearTimeout(timer);
    timer = null;
    ready = false;
    if (frame && frame.parentNode) frame.parentNode.removeChild(frame);
    frame = null;
    token = null;
    if (note) emit("log", { kind: "warn", text: note });
  }

  return {
    api: RUNNER_API,
    id: "page",
    label: "صفحة (HTML/CSS/JS)",

    canRun(project) {
      return !!(project && project.files && project.files.some((f) => f.lang === "js" || f.lang === "html" || f.lang === "css"));
    },

    /* request: { files, host, net, noHtml } */
    run(request) {
      const { files, host, net } = request;
      const noHtml = !!request.noHtml;
      token = "t" + Math.random().toString(36).slice(2) + Date.now().toString(36).slice(-4);
      stop("");
      const iframe = document.createElement("iframe");
      iframe.setAttribute("sandbox", "allow-scripts");
      iframe.setAttribute("title", "معاينة معزولة");
      iframe.setAttribute("referrerpolicy", "no-referrer");
      frame = iframe;
      ready = false;
      host.appendChild(iframe);
      iframe.srcdoc = buildDoc(files, token, noHtml, net);
      emit("start", { runner: "page" });
      timer = setTimeout(() => {
        if (ready) return;
        stop("وقفت بعد 5 ثواني — يمكن فيه لفة لا نهائية أو الكود تقيل.");
        emit("status", { text: "اتوقف بعد المهلة", bad: true });
      }, RUN_MS);
      return { runner: "page", token };
    },

    /* الرسائل بتيجي من app.js عبر handleMessage */
    handleMessage(ev) {
      if (!frame || ev.source !== frame.contentWindow) return false;
      const d = ev.data;
      if (!d || d.mry !== 1 || d.token !== token) return false;
      if (d.kind === "ready") {
        ready = true;
        clearTimeout(timer);
        emit("ready", {});
        return true;
      }
      emit("log", { kind: d.kind, text: d.text });
      return true;
    },

    stop,
    onEvent(cb) { onEvent = cb; }
  };
}
