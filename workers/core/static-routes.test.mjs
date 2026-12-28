/* ============================================================
   اختبار توجيه الملفات على أصل الـWorker — تشغيل حقيقي مش قراءة كود
   ------------------------------------------------------------
   بيبني `workers/core/static.ts` بـesbuild ويشغّل `serveStatic`
   على طلبات حقيقية، والملفات بتتجاب من المستودع المحلي بدل GitHub Pages.
   الهدف: أي مسار صفحة (زي /agent/ أو /tokens/) يخدم index.html،
   والمسار من غير سلاش يعمل 301، وأي حاجة تانية 404.
   التشغيل: node workers/core/static-routes.test.mjs
   ============================================================ */
import { readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import * as esbuild from "esbuild";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..", "..");
const out = join(here, ".static.bundle.mjs");

await esbuild.build({
  entryPoints: [join(here, "static.ts")],
  bundle: true,
  format: "esm",
  platform: "neutral",
  target: "es2022",
  outfile: out,
  logLevel: "error"
});

/* كاش ومصدر: بنقرا من الملفات المحلية بدل الشبكة */
const store = new Map();
globalThis.caches = {
  default: {
    match: async (req) => store.get(String(req.url)) || undefined,
    put: async (req, res) => { store.set(String(req.url), res); }
  }
};
globalThis.fetch = async (input) => {
  const url = String(input && input.url ? input.url : input);
  const rel = url.replace(/^https:\/\/yy01035336255-svg\.github\.io\/core\//, "");
  const file = join(root, rel);
  if (!existsSync(file)) return new Response("not found", { status: 404 });
  return new Response(readFileSync(file), { status: 200, headers: { "Content-Type": "text/plain" } });
};

const mod = await import(pathToFileURL(out).href);
const { serveStatic } = mod;

/* كل مجلدات الصفحات في المستودع — أي واحدة ليها index.html لازم تتخدم من أصل الـWorker */
const PAGE_DIRS = [
  "academy", "academy-admin", "studio", "editor", "hub", "front", "permissions", "tokens",
  "pharmacy", "almostashar", "agent", "apps", "books", "code", "content", "data", "dev",
  "export", "files", "operations", "progress", "project", "rules", "stock", "storehouse",
  "syscheck", "terminal", "ui", "usage", "versions"
];

const cases = [
  ["/", 200],
  ["/index.html", 200],
  ["/version.json", 200],
  ["/manifest.webmanifest", 200],
  ["/sw.js", 200],
  ["/icon-192.png", 200],
  ["/assets/styles.min.css", 200],
  ["/shared/auth.js", 200],
  ["/agent/orchestrator.js", 200],
  ["/agent/orchestrator-ui.js", 200],
  ["/agent/index.html", 200],
  ["/nope/", null],
  ["/agentx/", null],
  ["/agent//orchestrator.js", 200],
  /* /api/* ملك الـrouter — serveStatic ممنوع يمسكها (كسرت كل /api/* مرة) */
  ["/api/tokens", null],
  ["/api/model/generate", null],
  ["/api/settings/keys", null],
  ["/api/permissions/keys", null],
  /* لكن صفحة "api/" نفسها صفحة زي أي صفحة: /api = 301 و /api/ = 200 */
  ["/api", 301],
  ["/api/", 200],
  ["/api/index.html", null],
  /* ملفات الجذر كلها تتخدم (مش HTML بس) — platform.zip / platform.json / التقارير */
  ["/package.json", 200],
  ["/firestore.rules", 200],
  ["/README.md", 200],
  ["/reports/syscheck/template.html", 200],
  ["/reports/daily/latest.json", 200],
  ["/platform.json", 404],
  ["/.gitignore", null],
  ["/.env", null],
  ["/secrets.json", null]
];
for (const dir of PAGE_DIRS) {
  cases.push(["/" + dir + "/", 200]);
  cases.push(["/" + dir, 301]);
}

let pass = 0;
const fails = [];
for (const [path, want] of cases) {
  const req = new Request("https://core.yy01035336255.workers.dev" + path, { method: "GET" });
  const res = await serveStatic(req, { waitUntil: () => {} });
  const got = res ? res.status : null;
  const ok = got === want;
  if (ok) pass += 1; else fails.push(path + " → " + got + " (المتوقع " + want + ")");
  console.log((ok ? "OK  " : "BAD ") + path + " → " + got);
}

console.log("");
console.log(fails.length ? ("فشل " + fails.length + " — نجح " + pass) : ("كله نجح: " + pass));
if (fails.length) process.exit(1);

/* ============================================================
   فحص الباندل الكامل: /api/* لازم توصل للـrouter وترجّع 401 JSON
   (الغلطة اللي كسرت الخزنة: مجلد "api" في PAGE_DIRS كان بياخدها قبل الـrouter)
   ============================================================ */
const workerOut = join(here, ".worker.bundle.mjs");
await esbuild.build({
  entryPoints: [join(here, "index.ts")],
  bundle: true, format: "esm", platform: "neutral", target: "es2022",
  outfile: workerOut, logLevel: "error"
});
const worker = (await import(pathToFileURL(workerOut).href + "?v=" + Date.now())).default;

const kv = {
  get: async () => null, put: async () => {}, delete: async () => {},
  list: async () => ({ keys: [] })
};
const env = {
  FIREBASE_PROJECT_ID: "demo-project", OWNER_EMAIL: "owner@example.com", WORKER_UID: "uid-1",
  KV: kv, LIMITS: kv, RATE: kv, CACHE: kv, SESSIONS: kv, TOKENS: kv, RATE_LIMIT: kv
};

const apiCases = [
  ["GET", "/api/tokens"],
  ["POST", "/api/model/generate"],
  ["GET", "/api/settings/keys"],
  ["GET", "/api/permissions/keys"]
];
let apiFails = 0;
for (const [method, path] of apiCases) {
  let status = 0, ct = "", body = "";
  try {
    const res = await worker.fetch(new Request("https://core.yy01035336255.workers.dev" + path, { method, body: method === "POST" ? "{}" : undefined, headers: { "content-type": "application/json" } }), env, { waitUntil: () => {} });
    status = res.status; ct = res.headers.get("content-type") || ""; body = (await res.text()).slice(0, 60);
  } catch (error) { body = "THROW " + String(error).slice(0, 60); }
  const ok = status === 401 && ct.indexOf("json") !== -1;
  if (!ok) apiFails += 1;
  console.log((ok ? "OK  " : "BAD ") + method + " " + path + " → " + status + " · " + ct.split(";")[0] + " · " + body);
}
console.log(apiFails ? ("فشل فحص /api: " + apiFails) : "كل مسارات /api رجعت 401 JSON");
if (apiFails) process.exit(1);
