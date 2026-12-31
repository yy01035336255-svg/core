/* فحص حي — بيسأل الموقع والـworker بنفسه ويسجّل اللي رجع.
   مفيش أرقام مكتوبة بإيد: كل رقم في الكتالوج بيتحسب من الملف ده. */
import fs from "node:fs";
import path from "node:path";

const SITE = "https://yy01035336255-svg.github.io/core/";
const WORKER = "https://core.yy01035336255.workers.dev";
const ROOT = path.resolve(import.meta.dirname, "..");

function read(rel) { return fs.readFileSync(path.join(ROOT, rel), "utf8"); }

/* --- ١) الأدوات من سجل الواجهة --- */
const coreTools = new Function(read("assets/tools-registry.js") + "\nreturn globalThis.CORE_TOOLS || [];")();

/* --- ٢) أدوات الـAPI من سجل الـworker --- */
const regTs = read("workers/core/tool-registry.ts");
const apiTools = [...regTs.matchAll(/\{ id: (\d+), name: "([^"]+)", category: "([^"]+)", capabilities: \[([^\]]*)\], inputs: "([^"]*)", outputs: "([^"]*)", integration: "([^"]+)", auth: "([^"]+)", cost: "(\w+)", quality: \d+, latency_ms: \d+, runtime: "(\w+)" \}/g)]
  .map((m) => ({ id: Number(m[1]), name: m[2], category: m[3], capabilities: m[4].replace(/"/g, "").split(",").map(s => s.trim()).filter(Boolean), inputs: m[5], outputs: m[6], integration: m[7], auth: m[8], cost: m[9], runtime: m[10] }));

/* --- ٣) مسارات الـworker وسياسة الأدوار --- */
const router = read("workers/core/index.ts");
const routes = (router.match(/const ROUTES = \[([^\]]*)\]/) || [])[1].split(",").map(s => s.trim().replace(/"/g, "")).filter(Boolean);
const rolesTs = read("workers/core/roles.ts");
const policyBlock = (rolesTs.match(/export const POLICY[^{]*\{([\s\S]*?)\n\};/) || [])[1] || "";
const policy = {};
for (const m of policyBlock.matchAll(/"([a-z0-9\-\/]+)"\s*:\s*"(admin|supervisor|user)"/g)) policy[m[1]] = m[2];

async function probe(url, opts = {}) {
  const started = Date.now();
  const full = opts.full === true;
  const fetchOpts = { redirect: "follow", signal: AbortSignal.timeout(15000), ...opts };
  delete fetchOpts.full;
  try {
    const res = await fetch(url, fetchOpts);
    let body = "";
    try { const text = await res.text(); body = full ? text : text.slice(0, 400); } catch {}
    return { url, status: res.status, ms: Date.now() - started, body, ok: res.ok };
  } catch (error) {
    return { url, status: 0, ms: Date.now() - started, error: String(error && error.message || error) };
  }
}

async function pool(items, limit, fn) {
  const out = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) { const k = i++; out[k] = await fn(items[k], k); }
  }));
  return out;
}

const report = { at: new Date().toISOString(), site: SITE, worker: WORKER, screens: {}, pages: {}, routes: {}, apis: {} };

/* الشاشات: الصفحة الحية نفسها */
const liveHtml = await probe(SITE + "index.html", { full: true });
report.live_index = { status: liveHtml.status, ms: liveHtml.ms, error: liveHtml.error || "" };
const liveSections = new Set([...(liveHtml.body || "").matchAll(/data-section="([a-z0-9\-]+)"/g)].map(m => m[1]));

const viewTools = coreTools.filter(t => t.view);
report.screens = Object.fromEntries(await pool(viewTools, 6, async (t) => {
  const js = await probe(SITE + "assets/" + t.view + ".js", { method: "GET" });
  return [t.view, { section: liveSections.has(t.view), js: js.status, ms: js.ms }];
}));

const pageTools = coreTools.filter(t => t.path);
report.pages = Object.fromEntries(await pool(pageTools, 6, async (t) => {
  const r = await probe(SITE + t.path);
  return [t.path, { status: r.status, ms: r.ms, error: r.error || "" }];
}));

report.routes = Object.fromEntries(await pool(routes, 6, async (route) => {
  const r = await probe(WORKER + "/" + route);
  return [route, { status: r.status, ms: r.ms, body: (r.body || "").slice(0, 160), error: r.error || "" }];
}));

const withEndpoint = apiTools.filter(t => /^\/api\//.test(t.integration));
report.apis = Object.fromEntries(await pool(withEndpoint, 4, async (t) => {
  const r = await probe(WORKER + t.integration);
  return [t.integration, { status: r.status, ms: r.ms, body: (r.body || "").slice(0, 160), error: r.error || "" }];
}));

report.counts = {
  core_tools: coreTools.length,
  views: viewTools.length,
  pages: pageTools.length,
  api_tools: apiTools.length,
  api_with_endpoint: withEndpoint.length,
  routes: routes.length,
  policy_keys: Object.keys(policy).length,
};

fs.writeFileSync(path.join(ROOT, "tools/probe.json"), JSON.stringify(report, null, 1) + "\n");
console.log(JSON.stringify(report.counts));
console.log("live index:", report.live_index.status, "sections:", liveSections.size);
console.log("pages ok:", Object.values(report.pages).filter(p => p.status === 200).length, "/", pageTools.length);
console.log("routes:", Object.entries(report.routes).map(([k, v]) => k + "=" + v.status).join(" "));
console.log("apis:", Object.entries(report.apis).map(([k, v]) => k.split("/").pop() + "=" + v.status).join(" "));
