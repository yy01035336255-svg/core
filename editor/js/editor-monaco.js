/* ============================================================
   محرر Monaco — العقد: EDITOR_API
   بيتحمّل من CDN (MIT، مجاني، بدون مفتاح) وبيشتغل على GitHub Pages.
   ============================================================ */
import { EDITOR_API } from "./api.js";

export const MONACO_VERSION = "0.52.2";
const BASE = "https://cdn.jsdelivr.net/npm/monaco-editor@" + MONACO_VERSION + "/min/";

const LANG_MAP = {
  html: "html", css: "css", js: "javascript", json: "json",
  md: "markdown", py: "python", sql: "sql", txt: "plaintext",
  ts: "typescript", c: "c", cpp: "cpp", java: "java", cs: "csharp",
  go: "go", rs: "rust", php: "php", rb: "ruby", kt: "kotlin",
  swift: "swift", lua: "lua", dart: "dart", sh: "shell"
};

let loading = null;

export function loadMonaco() {
  if (window.monaco && window.monaco.editor) return Promise.resolve(window.monaco);
  if (loading) return loading;
  loading = new Promise((resolve, reject) => {
    function boot() {
      try {
        self.MonacoEnvironment = {
          getWorkerUrl() {
            const src = "self.MonacoEnvironment={baseUrl:'" + BASE + "'};" +
              "importScripts('" + BASE + "vs/base/worker/workerMain.js');";
            return URL.createObjectURL(new Blob([src], { type: "text/javascript" }));
          }
        };
        window.require.config({ paths: { vs: BASE + "vs" } });
        window.require(["vs/editor/editor.main"], () => resolve(window.monaco), reject);
      } catch (e) { reject(e); }
    }
    if (window.require && window.require.config) return boot();
    const s = document.createElement("script");
    s.src = BASE + "vs/loader.js";
    s.onload = boot;
    s.onerror = () => reject(new Error("مش قادر أحمّل Monaco من الشبكة"));
    document.head.appendChild(s);
  });
  return loading;
}

export function createMonacoEditor() {
  let ed = null;
  let changeCb = null;
  let cursorCb = null;
  let readyP = null;
  let muted = false;

  const api = {
    api: EDITOR_API,
    id: "monaco",
    label: "Monaco",
    version: MONACO_VERSION,

    mount(host, opts) {
      opts = opts || {};
      readyP = loadMonaco().then((monaco) => {
        ed = monaco.editor.create(host, {
          value: opts.value || "",
          language: LANG_MAP[opts.lang] || "plaintext",
          theme: "vs",
          automaticLayout: true,
          fontSize: 13,
          lineHeight: 21,
          fontFamily: 'ui-monospace, Menlo, Consolas, "Courier New", monospace',
          minimap: { enabled: false },
          lineNumbers: "on",
          glyphMargin: false,
          folding: true,
          scrollBeyondLastLine: false,
          renderLineHighlight: "line",
          smoothScrolling: true,
          cursorBlinking: "smooth",
          padding: { top: 8, bottom: 8 },
          scrollbar: { verticalScrollbarSize: 8, horizontalScrollbarSize: 8, useShadows: false },
          wordWrap: "off",
          tabSize: 2,
          detectIndentation: false,
          insertSpaces: true,
          readOnly: !!opts.readOnly,
          contextmenu: false,
          quickSuggestions: true,
          suggestOnTriggerCharacters: true,
          overviewRulerLanes: 0,
          hideCursorInOverviewRuler: true,
          overviewRulerBorder: false
        });
        ed.onDidChangeModelContent(() => {
          if (muted || !changeCb) return;
          changeCb(ed.getValue());
        });
        ed.onDidChangeCursorPosition((e) => {
          if (cursorCb) cursorCb({ line: e.position.lineNumber, col: e.position.column });
        });
        return ed;
      });
      return readyP;
    },

    setDoc(text) {
      if (!ed) return;
      muted = true;
      ed.setValue(String(text == null ? "" : text));
      muted = false;
    },

    getDoc() { return ed ? ed.getValue() : ""; },

    setLanguage(lang) {
      if (!ed || !window.monaco) return;
      const model = ed.getModel();
      if (model) window.monaco.editor.setModelLanguage(model, LANG_MAP[lang] || "plaintext");
    },

    focus() { if (ed) ed.focus(); },
    layout() { if (ed) ed.layout(); },
    setReadOnly(v) { if (ed) ed.updateOptions({ readOnly: !!v }); },
    onChange(cb) { changeCb = cb; },
    onCursor(cb) { cursorCb = cb; },
    ready() { return readyP || Promise.reject(new Error("المحرر لسه ما اتركبش")); },
    destroy() { if (ed) { ed.dispose(); ed = null; } }
  };
  return api;
}
