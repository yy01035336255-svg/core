/* مولد كتالوج الأدوات — كل رقم هنا بيتحسب من الكود ومن سجل الفحص.
   المصادر:
     assets/tools-registry.js      أدوات اللوحة (شاشات + صفحات)
     workers/core/tool-registry.ts أدوات الـAPI (٤٧)
     workers/core/index.ts         مسارات الـworker الحقيقية
     workers/core/roles.ts         خريطة الأدوار (POLICY)
     shared/roles.js               مين بيشوف أي شاشة في الواجهة
     tools/probe.json              نتيجة الفحص الحي (HTTP)
     tools/screens.json            نتيجة فتح كل شاشة في المتصفح (لو موجود)
   المخرج: tools/catalog.json + ملخص على الشاشة. */

import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");
const exists = (rel) => fs.existsSync(path.join(ROOT, rel));
const json = (rel) => { try { return JSON.parse(read(rel)); } catch { return null; } };

const ROLE_AR = { user: "مستخدم فأعلى", supervisor: "مشرف فأعلى", admin: "أدمن بس" };
const RANK = { user: 1, supervisor: 2, admin: 3 };
const strictest = (a, b) => (RANK[a] >= RANK[b] ? a : b);

/* ---------- ١) المصادر ---------- */
const coreTools = new Function(read("assets/tools-registry.js") + "\nreturn globalThis.CORE_TOOLS || [];")();

const regTs = read("workers/core/tool-registry.ts");
const apiTools = [];
for (const line of regTs.split("\n")) {
  if (!/\{\s*id:/.test(line)) continue;
  const pick = (key) => {
    const m = line.match(new RegExp(key + ':\\s*"([^"]*)"'));
    return m ? m[1] : "";
  };
  const caps = line.match(/capabilities:\s*\[([^\]]*)\]/);
  apiTools.push({
    id: Number((line.match(/id:\s*(\d+)/) || [])[1] || 0),
    name: pick("name"),
    category: pick("category"),
    capabilities: caps ? caps[1].replace(/"/g, "").split(",").map((s) => s.trim()).filter(Boolean) : [],
    inputs: pick("inputs"),
    outputs: pick("outputs"),
    integration: pick("integration"),
    auth: pick("auth"),
    cost: pick("cost"),
    runtime: pick("runtime"),
  });
}

const router = read("workers/core/index.ts");
const routes = (router.match(/const ROUTES = \[([^\]]*)\]/) || [])[1].split(",").map((s) => s.trim().replace(/"/g, "")).filter(Boolean);

const rolesTs = read("workers/core/roles.ts");
const policyBlock = (rolesTs.match(/export const POLICY[^{]*\{([\s\S]*?)\n\};/) || [])[1] || "";
const policy = {};
for (const m of policyBlock.matchAll(/"([a-z0-9\-_\/]+)"\s*:\s*"(admin|supervisor|user)"/g)) policy[m[1]] = m[2];
const defaultMin = (rolesTs.match(/DEFAULT_MIN:\s*Role\s*=\s*"(\w+)"/) || [])[1] || "supervisor";

const clientRoles = new Function(read("shared/roles.js") + "\nreturn { SCREENS: globalThis.__screens };");
const rolesJs = read("shared/roles.js");
const screensBlock = (rolesJs.match(/var SCREENS = \{([\s\S]*?)\n  \};/) || [])[1] || "";
const screenRole = {};
for (const role of ["supervisor", "user"]) {
  const m = screensBlock.match(new RegExp(role + ':\\s*\\[([\\s\\S]*?)\\]'));
  if (!m) continue;
  for (const s of m[1].matchAll(/"([a-z0-9\-]+)"/g)) screenRole[s[1]] = role;
}

const hub = json("hub/tools.json") || { tools: [] };
const probe = json("tools/probe.json") || { screens: {}, pages: {}, routes: {}, apis: {} };
const screensRun = json("tools/screens.json") || null;

/* ---------- ٢) حالة الـAPI ---------- */
function apiStatus(tool) {
  const ep = tool.integration;
  if (!/^\/api\//.test(ep)) {
    const why = tool.auth === "oauth" ? "محتاج ربط حساب (OAuth) مش موصول" :
      tool.auth === "api_key" ? "محتاج مفتاح مش موجود في المنصة" :
      tool.runtime === "actions" ? "بيتنفّذ على GitHub Actions — مش متوصّل بزرار" :
      tool.cost === "n/a" ? "مفيش API أصلًا" : "مفيش مسار على السيرفر";
    return { status: "مش جاهز", why, code: null };
  }
  const hit = probe.apis && probe.apis[ep];
  if (!hit) return { status: "مش متفحوص", why: "الفحص الحي ملقاش رد للمسار " + ep, code: null };
  if (hit.status === 200) return { status: "شغال", why: "رد 200 من " + ep, code: 200 };
  if (hit.status === 401 || hit.status === 403) return { status: "شغال (بيحتاج تسجيل دخول)", why: "رد " + hit.status + " — المسار موجود وبيرفض اللي مش داخل", code: hit.status };
  if (hit.status === 503) {
    const off = /service_off/.test(hit.body || "");
    return off
      ? { status: "موقوف", why: "رد 503 service_off — الخدمة مقفولة من إعدادات المنصة", code: 503 }
      : { status: "محتاج مفتاح", why: "رد 503 — مفيش مفتاح مزوّد شغّال", code: 503 };
  }
  if (hit.status === 404) return { status: "مش متوصّل", why: "رد 404 — المسار مش موجود على الـworker المنشور", code: 404 };
  return { status: "فيه مشكلة", why: "رد " + (hit.status || hit.error || "؟"), code: hit.status };
}

/* ---------- ٣) بناء الصفوف ---------- */
const rows = [];
const seen = new Map();
const dupes = [];

function push(row) {
  const key = (row.base || row.name).trim();
  if (seen.has(key)) {
    const first = seen.get(key);
    dupes.push({ name: first.name, kept: first.id, dropped: row.id, sources: row.sources, places: row.places || [] });
    first.sources = [...new Set([...first.sources, ...row.sources])];
    first.aliases = [...new Set([...(first.aliases || []), row.id])];
    first.places = [...new Set([...(first.places || []), ...(row.places || [])])];
    first.hrefs = [...(first.hrefs || []), ...(row.hrefs || [])].filter((h, i, arr) => arr.findIndex((x) => x.href === h.href) === i);
    if (row.kind !== first.kind) first.kind = first.kind + " + " + row.kind;
    /* المكان واحد: الشاشة هي الأساس، والصفحة تبقى نفس الأداة مش أداة تانية */
    if (row.status === "شغال" && !first.status.startsWith("شغال")) { first.status = row.status; first.why = row.why; }
    if (RANK[row.minRole] < RANK[first.minRole]) { first.minRole = row.minRole; first.roles = row.roles; }
    return;
  }
  seen.set(key, row);
  rows.push(row);
}

/* شاشات وصفحات اللوحة */
for (const t of coreTools) {
  const isPage = !!t.path;
  const id = String(t.id);
  const sources = ["assets/tools-registry.js"];
  if ((hub.tools || []).some((h) => h.id === t.id)) sources.push("hub/tools.json");
  let status = "مش معروف", why = "", where = "";
  if (isPage) {
    const hit = (probe.pages || {})[t.path];
    where = t.path;
    if (!exists(t.path + "index.html")) { status = "مش جاهز"; why = "مفيش ملف " + t.path + "index.html في الريبو"; }
    else if (!hit) { status = "مش متفحوص"; why = "الفحص الحي ملقاش الرد"; }
    else if (hit.status === 200) { status = "شغال"; why = "الصفحة بترد 200 على الموقع الحي"; }
    else { status = "فيه مشكلة"; why = "الصفحة بترد " + (hit.status || hit.error); }
  } else {
    const sec = t.view;
    where = "#sec-" + sec;
    const hit = (probe.screens || {})[sec];
    const run = screensRun && screensRun[sec];
    if (run && run.opened === false) { status = "فيه مشكلة"; why = "الشاشة موجودة بس مفتحتش في المتصفح"; }
    else if (run && run.opened === true) { status = "شغال"; why = "الشاشة بتفتح في المتصفح" + (run.errors ? " (فيها " + run.errors + " خطأ في الكونسول)" : " من غير أخطاء"); }
    else if (!hit) { status = "مش متفحوص"; why = "الفحص الحي ملقاش الرد"; }
    else if (hit.section) { status = "شغال (واجهة)"; why = "القسم موجود في الصفحة الحية — التنفيذ جوّه المتصفح"; }
    else { status = "فيه مشكلة"; why = "القسم مش موجود في الصفحة الحية"; }
  }
  const key = isPage ? t.id.replace(/^page-/, "") : t.id;
  const base = key;
  const minRole = screenRole[key] || "admin";
  push({
    id, base, name: t.name, desc: t.desc || "", group: t.group || "", kind: isPage ? "صفحة" : "شاشة",
    where, status, why, minRole, roles: ROLE_AR[minRole] + (screenRole[key] ? "" : " (مش في قايمة مشرف/مستخدم)"),
    sources, api: null,
    places: [isPage ? "صفحة /" + t.path : "شاشة اللوحة #sec-" + t.view],
    hrefs: isPage ? [{ label: "افتح الصفحة", href: "../" + t.path }] : [{ label: "افتح في اللوحة", href: "../index.html#" + t.id }],
  });
}

/* أدوات الـAPI */
for (const t of apiTools) {
  const st = apiStatus(t);
  const route = /^\/api\/([a-z0-9\-]+)/.exec(t.integration);
  /* المسار لازم يكون متوصّل فعلًا في راوتر core، وإلا دوره بيتحرس في الـworker التاني */
  const handled = route ? new RegExp('sub === "' + route[1] + '"').test(router) : false;
  let minRole = defaultMin;
  let roleNote = "افتراضي: المسار اللي مش مذكور في الخريطة = " + defaultMin;
  let rolesAr = "";
  if (route && !handled) {
    rolesAr = "مش متسجل في راوتر core — بيتحرس على الـworker اللي بيخدمه";
  } else if (route) {
    const key = "api/" + route[1];
    if (policy[key]) { minRole = policy[key]; roleNote = ""; }
    else if (policy["api"]) { minRole = policy["api"]; roleNote = "من سطر api"; }
  }
  push({
    id: "api-" + (t.name || t.id), base: (t.name || "").trim(), name: t.name, desc: (t.inputs ? t.inputs + " ← " : "") + (t.outputs || "") + (t.category ? " · " + t.category : ""),
    group: t.category || "API", kind: "API",
    where: t.integration, status: st.status, why: st.why,
    minRole, roles: rolesAr || ROLE_AR[minRole] + (roleNote ? " — " + roleNote : ""),
    sources: ["workers/core/tool-registry.ts"], places: ["API " + t.integration],
    hrefs: /^\/api\//.test(t.integration) ? [{ label: "جرّب المسار", try: t.integration }] : [],
    api: { auth: t.auth, cost: t.cost, runtime: t.runtime, capabilities: t.capabilities },
  });
}

/* ---------- ٤) الأرقام ---------- */
const count = (pred) => rows.filter(pred).length;
const counts = {
  total: rows.length,
  working: count((r) => r.status.startsWith("شغال")),
  screens: count((r) => r.kind === "شاشة"),
  pages: count((r) => r.kind === "صفحة"),
  apis: count((r) => r.kind === "API"),
  not_ready: count((r) => r.status === "مش جاهز" || r.status === "مش متوصّل"),
  needs_key: count((r) => r.status === "محتاج مفتاح"),
  switched_off: count((r) => r.status === "موقوف"),
  gated: count((r) => r.status.includes("تسجيل دخول")),
  broken: count((r) => r.status === "فيه مشكلة"),
  unprobed: count((r) => r.status === "مش متفحوص"),
  duplicates: dupes.length,
  routes: routes.length,
  policy_keys: Object.keys(policy).length,
};

/* كل مسار في الخريطة لازم يكون في الراوتر — تحقق حقيقي مش ادعاء */
const policyOrphans = Object.keys(policy).filter((key) => {
  const parts = key.split("/");
  return router.indexOf('"' + parts[0] + '"') === -1;
});
/* كل مسار في الراوتر لازم يكون له سياسة صريحة.
   استثناء واحد: "api" مظلة بتوزّع على /api/<sub>، فالمهم إن كل فرع تحتها مسجل. */
const apiSubs = [...new Set([...router.matchAll(/route === "api" && sub === "([a-z0-9\-]+)"/g)].map((m) => m[1]))];
const apiSubsWithoutPolicy = apiSubs.filter((sub) => !policy["api/" + sub]);
const routesWithoutPolicy = routes.filter((r) => r !== "api" && !policy[r]);

const out = {
  generated_at: new Date().toISOString(),
  probe_at: probe.at || null,
  screens_run_at: screensRun ? screensRun.__at || null : null,
  live: { site: probe.site, worker: probe.worker, index_status: (probe.live_index || {}).status || 0 },
  counts,
  checks: { policy_orphans: policyOrphans, routes_without_policy: routesWithoutPolicy, api_subs: apiSubs.length, api_subs_without_policy: apiSubsWithoutPolicy },
  duplicates: dupes,
  tools: rows,
};
fs.writeFileSync(path.join(ROOT, "tools/catalog.json"), JSON.stringify(out, null, 1) + "\n");
console.log(JSON.stringify(counts, null, 0));
console.log("policy orphans:", policyOrphans.join(",") || "none");
console.log("routes without policy:", routesWithoutPolicy.join(",") || "none");
console.log("api subs:", apiSubs.length, "بدون سياسة:", apiSubsWithoutPolicy.join(",") || "none");
console.log("dupes:", dupes.map((d) => d.name).join(" | ") || "none");
