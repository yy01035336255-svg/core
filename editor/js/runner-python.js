/* ============================================================
   runner: بايثون — Pyodide جوه Web Worker (مفيش تعليق للصفحة)
   API: createPythonRunner() -> نفس عقد RUNNER_API
   ============================================================ */
import { RUNNER_API } from "./api.js";

export const PYODIDE_URL = "https://cdn.jsdelivr.net/pyodide/v314.0.8/full/pyodide.mjs";
const PY_TIMEOUT_MS = 20000;

/* الكود اللي بيشتغل جوه الـ worker (module worker) */
function workerSource() {
  return `let py = null;
self.onmessage = function (e) {
  const d = e.data || {};
  (async function () {
    try {
      if (!py) {
        self.postMessage({ t: "info", line: "بنحمّل بايثون أول مرة (حوالي 10 ميجا)…" });
        const m = await import(d.url);
        py = await m.loadPyodide({
          stdout: (l) => self.postMessage({ t: "out", line: l }),
          stderr: (l) => self.postMessage({ t: "warn", line: l })
        });
        self.postMessage({ t: "info", line: "بايثون جاهز (" + py.version + ")" });
      }
      try { await py.loadPackagesFromImports(d.code); } catch (err) { }
      const r = await py.runPythonAsync(d.code);
      self.postMessage({ t: "done", value: (r === undefined || r === null) ? "" : String(r) });
    } catch (err) {
      self.postMessage({ t: "err", line: String((err && err.message) || err) });
    }
  })();
};`;
}

export function createPythonRunner() {
  let worker = null, timer = null, onEvent = null;

  function emit(type, payload) { if (onEvent) onEvent(type, payload || {}); }

  function ensure() {
    if (worker) return worker;
    const blob = new Blob([workerSource()], { type: "text/javascript" });
    worker = new Worker(URL.createObjectURL(blob), { type: "module" });
    worker.onmessage = (e) => {
      const d = e.data || {};
      if (d.t === "out") return emit("log", { kind: "log", text: d.line });
      if (d.t === "warn") return emit("log", { kind: "warn", text: d.line });
      if (d.t === "info") return emit("log", { kind: "info", text: d.line });
      if (d.t === "err") {
        clearTimeout(timer); timer = null;
        emit("log", { kind: "error", text: d.line });
        emit("status", { text: "فيه خطأ", bad: true });
        return;
      }
      if (d.t === "done") {
        clearTimeout(timer); timer = null;
        if (d.value) emit("log", { kind: "log", text: "النتيجة: " + d.value });
        emit("status", { text: "خلص", ok: true });
        emit("done", {});
      }
    };
    worker.onerror = (e) => {
      clearTimeout(timer); timer = null;
      emit("log", { kind: "error", text: "مشكلة في مشغّل بايثون: " + ((e && e.message) || "خطأ") });
      emit("status", { text: "فيه خطأ", bad: true });
    };
    return worker;
  }

  function stop(note) {
    clearTimeout(timer);
    timer = null;
    if (worker) { try { worker.terminate(); } catch (e) { } worker = null; }
    if (note) emit("log", { kind: "warn", text: note });
  }

  return {
    api: RUNNER_API,
    id: "python",
    label: "بايثون",

    canRun(project) {
      return !!(project && project.files && project.files.some((f) => f.lang === "py"));
    },

    /* request: { files } — بيشغّل أول ملف .py */
    run(request) {
      const file = (request.files || []).filter((f) => f.lang === "py")[0];
      if (!file) {
        emit("log", { kind: "error", text: "مفيش ملف بايثون في المشروع — اعمل ملف بامتداد .py" });
        return null;
      }
      emit("start", { runner: "python" });
      emit("log", { kind: "info", text: "بايثون: " + file.name });
      try {
        ensure().postMessage({ url: PYODIDE_URL, code: String(file.content) });
      } catch (e) {
        emit("log", { kind: "error", text: "مش قادر أبدأ مشغّل بايثون: " + ((e && e.message) || e) });
        emit("status", { text: "فيه خطأ", bad: true });
        return null;
      }
      clearTimeout(timer);
      timer = setTimeout(() => {
        stop("بايثون وقف بعد 20 ثانية — يمكن فيه لفة مش بتخلص. جرّب تشغّل تاني.");
        emit("status", { text: "اتوقف بعد المهلة", bad: true });
      }, PY_TIMEOUT_MS);
      return { runner: "python" };
    },

    handleMessage() { return false; },
    stop,
    onEvent(cb) { onEvent = cb; }
  };
}
