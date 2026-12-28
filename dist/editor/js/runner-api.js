/* ============================================================
   runner: API — لغات تانية عبر OnlineCompiler.io
   API: createApiRunner() -> نفس عقد RUNNER_API
   ------------------------------------------------------------
   المفتاح بيتقري من خزنة مفاتيح المنصة (localStorage) — مش في الكود:
     core.key.onlinecompiler           = مفتاح الـAPI
     core.key.onlinecompiler.endpoint  = مسار سيرفر اختياري (وسيط)
   لو المسار متحدد، بنبعت له من غير مفتاح (هو اللي شايل المفتاح).
   ============================================================ */
import { RUNNER_API } from "./api.js";

const OFFICIAL = "https://api.onlinecompiler.io/api/run-code-sync/";
const KEY_NAME = "core.key.onlinecompiler";
const ENDPOINT_NAME = "core.key.onlinecompiler.endpoint";

/* معرّفات المجمعين من قائمة المزوّد الرسمية (onlinecompiler.io/languages) */
export const COMPILERS = {
  c: "gcc-15", cpp: "g++-15", java: "openjdk-25", cs: "dotnet-csharp-10",
  go: "go-1.26", rs: "rust-1.93", php: "php-8.5", rb: "ruby-4.0",
  ts: "typescript-deno", kt: "kotlin-2.4", swift: "swift-6.4",
  lua: "lua-5.5", dart: "dart-3.13", sh: "bash-5.2", sql: "sqlite-3",
  py: "python-3.14", js: "nodejs-24"
};

function readStore(name) {
  try { return localStorage.getItem(name) || ""; } catch (e) { return ""; }
}

export function createApiRunner() {
  let onEvent = null;
  let abort = null;

  function emit(type, payload) { if (onEvent) onEvent(type, payload || {}); }

  return {
    api: RUNNER_API,
    id: "api",
    label: "API (لغات تانية)",

    canRun(project) {
      const files = (project && project.files) || [];
      return files.some((f) => COMPILERS[f.lang]);
    },

    /* request: { files, input } — بيشغّل أول ملف لغته مدعومة */
    run(request) {
      const files = (request && request.files) || [];
      const file = files.filter((f) => COMPILERS[f.lang])[0];
      if (!file) {
        emit("log", { kind: "error", text: "مفيش ملف بلغة مدعومة عبر الـAPI." });
        return null;
      }
      const key = readStore(KEY_NAME);
      const proxy = readStore(ENDPOINT_NAME);
      if (!proxy && !key) {
        emit("log", { kind: "error", text: "مفيش مفتاح OnlineCompiler. دخّله من إعدادات المنصة (خزنة المفاتيح) باسم " + KEY_NAME });
        emit("status", { text: "محتاج مفتاح", bad: true });
        return null;
      }

      emit("start", { runner: "api" });
      emit("log", { kind: "info", text: "API: " + file.name + " (" + COMPILERS[file.lang] + ")" });

      abort = new AbortController();
      const url = proxy || OFFICIAL;
      const headers = { "Content-Type": "application/json" };
      if (!proxy) headers.Authorization = key;

      fetch(url, {
        method: "POST",
        headers,
        signal: abort.signal,
        body: JSON.stringify({
          compiler: COMPILERS[file.lang],
          code: String(file.content),
          input: String(request.input || "")
        })
      }).then((r) => r.json().catch(() => null).then((data) => ({ ok: r.ok, status: r.status, data })))
        .then(({ ok, status, data }) => {
          if (!ok || !data) {
            emit("log", { kind: "error", text: "المزوّد رجّع خطأ (" + status + ")." });
            emit("status", { text: "فيه خطأ", bad: true });
            return;
          }
          if (data.output) emit("log", { kind: "log", text: String(data.output).replace(/\n$/, "") });
          if (data.error) emit("log", { kind: "warn", text: String(data.error) });
          if (typeof data.exit_code === "number" && data.exit_code !== 0) {
            emit("log", { kind: "error", text: "الكود خرج بكود " + data.exit_code + (data.signal ? " (" + data.signal + ")" : "") });
            emit("status", { text: "فيه خطأ", bad: true });
            return;
          }
          emit("status", { text: "خلص" + (data.time ? " في " + data.time + "ث" : ""), ok: true });
          emit("done", {});
        })
        .catch((e) => {
          const msg = String((e && e.message) || e);
          if (/abort/i.test(msg)) { emit("log", { kind: "warn", text: "اتوقف" }); return; }
          emit("log", {
            kind: "error",
            text: "مش قادر أوصل للمزوّد من المتصفح (" + msg + "). المزوّد مش بيبعت CORS، فلازم مسار سيرفر: حطّ رابطه في إعدادات المنصة باسم " + ENDPOINT_NAME
          });
          emit("status", { text: "محتاج مسار سيرفر", bad: true });
        });

      return { runner: "api" };
    },

    handleMessage() { return false; },

    stop() {
      if (abort) { try { abort.abort(); } catch (e) { } abort = null; }
    },

    onEvent(cb) { onEvent = cb; }
  };
}
