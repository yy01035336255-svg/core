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
  "pharmacy", "almostashar", "agent", "api", "apps", "books", "code", "content", "data", "dev",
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
  ["/agent//orchestrator.js", 200]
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
process.exit(fails.length ? 1 : 0);
