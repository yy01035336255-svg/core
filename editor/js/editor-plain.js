/* ============================================================
   محرر بسيط (textarea + تلوين) — نفس عقد EDITOR_API
   بيشتغل احتياطي لو Monaco مش متاح (شبكة مقفولة أو CDN وقع).
   ============================================================ */
import { EDITOR_API } from "./api.js";

const KW = {
  js: "var let const function return if else for while do switch case break continue new class extends super this typeof instanceof try catch finally throw async await import export from default null true false undefined in of delete void yield static get set",
  py: "def class return if elif else for while in not and or is None True False import from as try except finally with lambda pass break continue global nonlocal yield raise assert del async await print",
  sql: "select from where insert into values update set delete create table alter drop join left right inner outer on group by order having limit offset as and or not null distinct count sum avg min max primary key index union"
};
const kwRe = (list) => new RegExp("\\b(?:" + list.split(" ").join("|") + ")\\b");

const RULES = {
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

const esc = (s) => String(s == null ? "" : s)
  .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;").replace(/'/g, "&#39;");

const ALIAS = { ts: "js", c: "js", cpp: "js", java: "js", cs: "js", go: "js", rs: "js", php: "js", rb: "py", kt: "js", swift: "js", lua: "py", dart: "js", sh: "py" };

export function paint(code, lang) {
  const rules = RULES[lang] || RULES[ALIAS[lang]];
  if (!rules || !rules.length) return esc(code);
  let re;
  try {
    re = new RegExp(rules.map((r) => "(" + r[1].source + ")").join("|"), "g");
  } catch (e) { return esc(code); }
  let out = "", last = 0, m, guard = 0;
  while ((m = re.exec(code)) !== null) {
    if (guard++ > 60000) break;
    if (m[0] === "") { re.lastIndex++; continue; }
    out += esc(code.slice(last, m.index));
    let cls = "";
    for (let i = 1; i < m.length; i++) { if (m[i] !== undefined) { cls = rules[i - 1][0]; break; } }
    out += '<span class="t-' + cls + '">' + esc(m[0]) + "</span>";
    last = m.index + m[0].length;
  }
  out += esc(code.slice(last));
  return out;
}

function gutterFor(text) {
  const n = String(text || "").split("\n").length;
  const out = [];
  for (let i = 1; i <= n; i++) out.push(String(i));
  return out.join("\n");
}

export function createPlainEditor() {
  let host = null, code = null, hl = null, gutter = null, lang = "txt";
  let changeCb = null, cursorCb = null;
  let readyResolve = null;
  const readyP = new Promise((r) => { readyResolve = r; });

  function sync() {
    if (!hl || !code) return;
    hl.scrollTop = code.scrollTop;
    hl.scrollLeft = code.scrollLeft;
    gutter.scrollTop = code.scrollTop;
  }
  function repaint() {
    if (!hl || !code) return;
    hl.innerHTML = paint(code.value, lang) + "\n";
    gutter.textContent = gutterFor(code.value);
    sync();
  }
  function pos() {
    if (!code || !cursorCb) return;
    const v = code.value.slice(0, code.selectionStart).split("\n");
    cursorCb({ line: v.length, col: v[v.length - 1].length + 1 });
  }

  const api = {
    api: EDITOR_API,
    id: "plain",
    label: "محرر بسيط",

    mount(container, opts) {
      opts = opts || {};
      host = container;
      host.classList.add("ed-plain");
      lang = opts.lang || "txt";
      host.innerHTML =
        '<div class="ed-gutter" aria-hidden="true"></div>' +
        '<div class="ed-code-wrap"><pre class="ed-hl" aria-hidden="true"></pre>' +
        '<textarea class="ed-code" spellcheck="false" autocapitalize="off" autocomplete="off" autocorrect="off" dir="ltr" aria-label="الكود"></textarea></div>';
      gutter = host.querySelector(".ed-gutter");
      hl = host.querySelector(".ed-hl");
      code = host.querySelector(".ed-code");
      code.value = String(opts.value || "");
      repaint();
      code.addEventListener("input", () => {
        repaint();
        if (changeCb) changeCb(code.value);
      });
      code.addEventListener("scroll", sync);
      code.addEventListener("keyup", pos);
      code.addEventListener("click", pos);
      code.addEventListener("keydown", (e) => {
        if (e.key === "Tab") {
          e.preventDefault();
          const s = code.selectionStart, t = code.selectionEnd, v = code.value;
          code.value = v.slice(0, s) + "  " + v.slice(t);
          code.selectionStart = code.selectionEnd = s + 2;
          code.dispatchEvent(new Event("input"));
        }
      });
      readyResolve(api);
      return api;
    },

    setDoc(text) {
      if (!code) return;
      code.value = String(text == null ? "" : text);
      repaint();
    },
    getDoc() { return code ? code.value : ""; },
    setLanguage(l) { lang = l || "txt"; repaint(); },
    focus() { if (code) code.focus(); },
    layout() { },
    setReadOnly(v) { if (code) code.readOnly = !!v; },
    onChange(cb) { changeCb = cb; },
    onCursor(cb) { cursorCb = cb; },
    ready() { return readyP; },
    destroy() { if (host) { host.innerHTML = ""; host.classList.remove("ed-plain"); } }
  };
  return api;
}
