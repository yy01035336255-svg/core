/* ============================================================
   عُقد المحرك الأساسية — مستر يوسف
   ------------------------------------------------------------
   كل عقدة: دالة بتاخد ctx وبترجّع { output, port?, vars?, stop? }.
   مفيش eval ومفيش كود من المستخدم بيتنفّذ — بيانات وقوالب بس.
   لو عايز عُقد زيادة، ضيفها في registry بره (automation/nodes/*)
   ومرّرها في options.registry — نفس التوقيع بالظبط.
   ============================================================ */

import { EngineError, checkUrl } from "./engine.js";

/* ---------- أدوات صغيرة ---------- */
const asNumber = (value, fallback = 0) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
};

const toText = (value) => {
  if (value == null) return "";
  if (typeof value === "string") return value;
  try { return JSON.stringify(value); } catch { return String(value); }
};

function compare(left, op, right) {
  const a = left, b = right;
  switch (op) {
    case "eq": return String(a) === String(b) || a === b;
    case "neq": return !(String(a) === String(b) || a === b);
    case "gt": return Number(a) > Number(b);
    case "gte": return Number(a) >= Number(b);
    case "lt": return Number(a) < Number(b);
    case "lte": return Number(a) <= Number(b);
    case "contains": return toText(a).indexOf(toText(b)) > -1;
    case "not_contains": return toText(a).indexOf(toText(b)) === -1;
    case "starts_with": return toText(a).startsWith(toText(b));
    case "ends_with": return toText(a).endsWith(toText(b));
    case "exists": return a !== undefined && a !== null && toText(a) !== "";
    case "empty": return a === undefined || a === null || toText(a) === "" || (Array.isArray(a) && a.length === 0);
    case "in": return Array.isArray(b) ? b.map(String).indexOf(toText(a)) > -1 : toText(b).split(",").map((s) => s.trim()).indexOf(toText(a)) > -1;
    case "matches":
      try { return new RegExp(toText(b), "i").test(toText(a)); }
      catch { throw new EngineError("التعبير النمطي مش صح: " + toText(b), "bad_regex"); }
    default: throw new EngineError("مقارنة مش معروفة: " + op, "bad_operator");
  }
}

/* ---------- trigger ---------- */
async function triggerManual(ctx) {
  const input = ctx.input && typeof ctx.input === "object" ? ctx.input : {};
  return { output: { started_at: ctx.now(), trigger: "manual", ...input } };
}

async function triggerSchedule(ctx) {
  const input = ctx.input && typeof ctx.input === "object" ? ctx.input : {};
  return { output: { started_at: ctx.now(), trigger: "schedule", cron: String(ctx.params.cron || ""), ...input } };
}

/* ---------- http.request ---------- */
async function httpRequest(ctx) {
  const method = String(ctx.params.method || "GET").toUpperCase();
  if (["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD"].indexOf(method) === -1) {
    throw new EngineError("نوع الطلب " + method + " مش مسموح.", "bad_method");
  }
  let url = checkUrl(ctx.params.url);
  const query = ctx.params.query && typeof ctx.params.query === "object" ? ctx.params.query : null;
  if (query) {
    const u = new URL(url);
    for (const key of Object.keys(query)) u.searchParams.set(key, String(query[key]));
    url = u.toString();
  }
  const headers = { "Accept": "application/json, text/plain;q=0.9, */*;q=0.5" };
  const given = ctx.params.headers && typeof ctx.params.headers === "object" ? ctx.params.headers : {};
  for (const key of Object.keys(given)) {
    if (/^(host|content-length|connection)$/i.test(key)) continue;
    headers[key] = String(given[key]);
  }
  let body;
  if (ctx.params.body != null && method !== "GET" && method !== "HEAD") {
    if (typeof ctx.params.body === "string") {
      body = ctx.params.body;
      if (!headers["Content-Type"] && !headers["content-type"]) headers["Content-Type"] = "application/json";
    } else {
      body = JSON.stringify(ctx.params.body);
      headers["Content-Type"] = headers["Content-Type"] || headers["content-type"] || "application/json";
    }
  }
  if (!ctx.fetch) throw new EngineError("الشبكة مش متاحة في المكان ده.", "no_fetch");

  const startedAt = Date.now();
  const controller = typeof AbortController === "function" ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), Math.min(asNumber(ctx.params.timeout_ms, 15000), 15000)) : null;
  let response;
  try {
    response = await ctx.fetch(url, { method, headers, body, signal: controller ? controller.signal : undefined, redirect: "follow" });
  } catch (error) {
    const message = String((error && error.message) || error);
    if (/abort/i.test(message)) throw new EngineError("الطلب خد وقت أكتر من المسموح واتلغى.", "request_timeout");
    throw new EngineError("مش قادر أوصل للرابط: " + message.slice(0, 200), "network_error");
  } finally {
    if (timer) clearTimeout(timer);
  }

  const text = await response.text();
  let parsed = null;
  let isJson = false;
  const contentType = String(response.headers.get("content-type") || "");
  if (contentType.indexOf("json") > -1 || /^[\s]*[[{]/.test(text)) {
    try { parsed = JSON.parse(text); isJson = true; } catch { isJson = false; }
  }
  const capped = text.slice(0, 60000);

  if (!response.ok && !ctx.params.allow_error) {
    throw new EngineError("السيرفر رد " + response.status + (response.statusText ? " " + response.statusText : "") + ".", "http_status", { status: response.status });
  }

  return {
    output: {
      url,
      status: response.status,
      ok: response.ok,
      content_type: contentType,
      ms: Date.now() - startedAt,
      json: isJson ? parsed : null,
      text: isJson ? undefined : capped,
      bytes: text.length,
    },
  };
}

/* ---------- logic.condition (فرعين) ---------- */
async function logicCondition(ctx) {
  const left = ctx.params.left !== undefined ? ctx.params.left : ctx.params.field !== undefined ? ctx.scope.input : undefined;
  const right = ctx.params.right !== undefined ? ctx.params.right : ctx.params.value;
  const op = String(ctx.params.op || "eq");
  const passed = compare(left, op, right);
  const payload = ctx.input && typeof ctx.input === "object" && !Array.isArray(ctx.input) ? ctx.input : {};
  return {
    /* بنمرّر بيانات العقدة اللي قبلها زي ما هي، وبنضيف نتيجة الشرط جنبها */
    output: { ...payload, passed, op, left: left === undefined ? null : left, right: right === undefined ? null : right, input: ctx.input },
    port: passed ? "true" : "false",
  };
}

/* ---------- data.set ---------- */
async function dataSet(ctx) {
  const values = ctx.params.values && typeof ctx.params.values === "object" ? ctx.params.values : {};
  const base = ctx.params.replace === true ? {} : (ctx.input && typeof ctx.input === "object" && !Array.isArray(ctx.input) ? ctx.input : {});
  return { output: { ...base, ...values } };
}

/* ---------- data.pick ---------- */
async function dataPick(ctx) {
  const paths = Array.isArray(ctx.params.paths) ? ctx.params.paths : String(ctx.params.paths || "").split(",").map((s) => s.trim()).filter(Boolean);
  const out = {};
  for (const path of paths) {
    const parts = String(path).split(".").filter(Boolean);
    let cur = ctx.input;
    let ok = true;
    for (const part of parts) {
      if (cur == null || typeof cur !== "object" || !(part in cur)) { ok = false; break; }
      cur = cur[part];
    }
    if (ok) {
      let target = out;
      for (let i = 0; i < parts.length - 1; i++) {
        target[parts[i]] = target[parts[i]] || {};
        target = target[parts[i]];
      }
      target[parts[parts.length - 1]] = cur;
    }
  }
  return { output: out };
}

/* ---------- data.filter (قائمة جوه input.items أو input.list) ---------- */
async function dataFilter(ctx) {
  const listPath = String(ctx.params.path || "items");
  const list = listPath.split(".").reduce((cur, part) => (cur && typeof cur === "object" ? cur[part] : undefined), ctx.input);
  if (!Array.isArray(list)) throw new EngineError("مفيش قائمة في «" + listPath + "» — العقدة محتاجة مصفوفة.", "no_list");
  const field = String(ctx.params.field || "");
  const op = String(ctx.params.op || "exists");
  const value = ctx.params.value;
  const kept = list.filter((item) => {
    const left = field ? field.split(".").reduce((cur, part) => (cur && typeof cur === "object" ? cur[part] : undefined), item) : item;
    return compare(left, op, value);
  });
  return { output: { ...(ctx.input && typeof ctx.input === "object" ? ctx.input : {}), items: kept, count: kept.length, total: list.length } };
}

/* ---------- text.template ---------- */
async function textTemplate(ctx) {
  const template = String(ctx.params.template || "");
  const text = template;
  const base = ctx.input && typeof ctx.input === "object" && !Array.isArray(ctx.input) ? ctx.input : {};
  return { output: { ...base, text } };
}

/* ---------- flow.delay ---------- */
async function flowDelay(ctx) {
  const ms = Math.max(0, Math.min(asNumber(ctx.params.ms, 500), 5000));
  await new Promise((resolve) => setTimeout(resolve, ms));
  return { output: ctx.input, vars: {} };
}

/* ---------- flow.stop ---------- */
async function flowStop(ctx) {
  return { output: ctx.input, stop: true, reason: String(ctx.params.reason || "التشغيل اتوقف بنجاح عند العقدة اللي قبل الأخيرة.") };
}

/* ---------- log.note ---------- */
async function logNote(ctx) {
  const message = toText(ctx.params.message);
  ctx.log(message);
  return { output: ctx.input };
}

/* ---------- الكتالوج + التسجيل ---------- */
export const CORE_NODES = {
  "trigger.manual": triggerManual,
  "trigger.schedule": triggerSchedule,
  "http.request": httpRequest,
  "logic.condition": logicCondition,
  "data.set": dataSet,
  "data.pick": dataPick,
  "data.filter": dataFilter,
  "text.template": textTemplate,
  "flow.delay": flowDelay,
  "flow.stop": flowStop,
  "log.note": logNote,
};

export const NODE_CATALOG = [
  { type: "trigger.manual", group: "بداية", title: "بداية يدوية", description: "نقطة انطلاق الووركفلو — بتاخد البيانات اللي بتتدخل وقت التشغيل.", ports: ["out"], params: [] },
  { type: "trigger.schedule", group: "بداية", title: "بداية بجدولة", description: "بداية بتتنده من الجدولة (cron) — نفس مخرج البداية اليدوية.", ports: ["out"], params: [{ name: "cron", type: "text", label: "الجدولة" }] },
  { type: "http.request", group: "شبكة", title: "طلب HTTP", description: "بيجيب أو يبعت لرابط خارجي. العناوين الداخلية ممنوعة.", ports: ["out"], params: [
    { name: "method", type: "select", label: "النوع", options: ["GET", "POST", "PUT", "PATCH", "DELETE"] },
    { name: "url", type: "text", label: "الرابط" },
    { name: "headers", type: "json", label: "الهيدرز" },
    { name: "body", type: "json", label: "الجسم" },
  ] },
  { type: "logic.condition", group: "منطق", title: "شرط", description: "بيفصل المسار لفرعين: true و false.", ports: ["true", "false"], params: [
    { name: "left", type: "text", label: "القيمة" },
    { name: "op", type: "select", label: "المقارنة", options: ["eq", "neq", "gt", "gte", "lt", "lte", "contains", "starts_with", "ends_with", "exists", "empty", "in", "matches"] },
    { name: "right", type: "text", label: "القيمة التانية" },
  ] },
  { type: "data.set", group: "بيانات", title: "تحديد قيم", description: "بيضيف أو يغيّر حقول في البيانات الماشية.", ports: ["out"], params: [{ name: "values", type: "json", label: "الحقول" }, { name: "replace", type: "bool", label: "استبدال" }] },
  { type: "data.pick", group: "بيانات", title: "اختيار حقول", description: "بيسيب الحقول المطلوبة بس.", ports: ["out"], params: [{ name: "paths", type: "list", label: "الحقول" }] },
  { type: "data.filter", group: "بيانات", title: "تصفية قائمة", description: "بيفلتر مصفوفة جوه البيانات بشرط.", ports: ["out"], params: [
    { name: "path", type: "text", label: "مكان القائمة" },
    { name: "field", type: "text", label: "الحقل" },
    { name: "op", type: "select", label: "المقارنة", options: ["eq", "neq", "gt", "lt", "contains", "exists", "empty"] },
    { name: "value", type: "text", label: "القيمة" },
  ] },
  { type: "text.template", group: "نص", title: "قالب نص", description: "بيركّب نص من بيانات سابقة — {{input.x}} أو {{vars.y}}.", ports: ["out"], params: [{ name: "template", type: "text", label: "القالب" }] },
  { type: "flow.delay", group: "تحكم", title: "انتظار", description: "بينتظر لحد ٥ ثواني.", ports: ["out"], params: [{ name: "ms", type: "number", label: "مللي" }] },
  { type: "flow.stop", group: "تحكم", title: "وقف", description: "بيوقف التشغيل بنجاح مع سبب.", ports: [], params: [{ name: "reason", type: "text", label: "السبب" }] },
  { type: "log.note", group: "تحكم", title: "ملاحظة في السجل", description: "بيكتب سطر في سجل التشغيل.", ports: ["out"], params: [{ name: "message", type: "text", label: "الرسالة" }] },
];
