/* ============================================================
   توكنات الأجهزة — فحص حقيقي على الكود المنشور، من غير شبكة.
   ------------------------------------------------------------
   بيبني workers/core/tokens.ts ويشغّله على قاعدة بيانات وهمية في الذاكرة
   (بديل Firestore REST): مفيش حساب حقيقي، مفيش توكن حقيقي، مفيش نت.
   اللي بيتأكد منه:
   ١) التوكن بيتولّد مرة واحدة، والسيرفر بيحفظ هاش بس.
   ٢) التوكن الشغال بيعدّي، والملغي والمنتهي والمش معروف بيرجعوا 401 واضح.
   ٣) الأداة اللي مش في صلاحيات التوكن بترجع 403، والمسار اللي مش أداة 404.
   ٤) كل نداء بيتسجل: مين، إمتى، أنهي أداة، نجح ولا لأ.
   ٥) رد الحالة (/api/tokens) فيه آخر ٤ حروف بس — مفيش توكن كامل ولا هاش.
   التشغيل: node tests/device-tokens.mjs
   ============================================================ */

import path from "node:path";
import { fileURLToPath } from "node:url";
import * as esbuild from "esbuild";

const ROOT = process.env.CORE_DIR || path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

/* ---------- قاعدة بيانات وهمية على شكل Firestore REST ---------- */
const store = new Map(); /* "coll/id" → { fields } بصيغة Firestore */

function toFirestore(value) {
  if (value === null || value === undefined) return { nullValue: null };
  if (typeof value === "boolean") return { booleanValue: value };
  if (typeof value === "number") return Number.isInteger(value) ? { integerValue: String(value) } : { doubleValue: value };
  if (typeof value === "string") return { stringValue: value };
  if (Array.isArray(value)) return { arrayValue: { values: value.map(toFirestore) } };
  const fields = {};
  for (const key of Object.keys(value)) fields[key] = toFirestore(value[key]);
  return { mapValue: { fields } };
}

function fromFirestore(node) {
  if (!node) return null;
  if ("stringValue" in node) return node.stringValue;
  if ("integerValue" in node) return Number(node.integerValue);
  if ("doubleValue" in node) return node.doubleValue;
  if ("booleanValue" in node) return node.booleanValue;
  if ("nullValue" in node) return null;
  if ("arrayValue" in node) return (node.arrayValue.values || []).map(fromFirestore);
  if ("mapValue" in node) {
    const out = {};
    for (const key of Object.keys(node.mapValue.fields || {})) out[key] = fromFirestore(node.mapValue.fields[key]);
    return out;
  }
  return null;
}

const PROJECT = "demo-project";
const BASE = "https://firestore.googleapis.com/v1/projects/" + PROJECT + "/databases/(default)/documents";

function docName(key) {
  const [coll, id] = key.split("/");
  return "projects/" + PROJECT + "/databases/(default)/documents/" + coll + "/" + id;
}

function respond(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => (body === null ? "" : JSON.stringify(body)),
    json: async () => body,
  };
}

async function fakeFetch(url, init = {}) {
  const text = String(url);
  if (text.startsWith("https://identitytoolkit.googleapis.com/")) {
    return respond({ idToken: "fake-session", expiresIn: "3600" });
  }
  if (!text.startsWith(BASE)) {
    throw new Error("نداء خارج القاعدة الوهمية: " + text.slice(0, 80));
  }
  const rest = text.slice(BASE.length);
  const [rawPath, rawQuery] = rest.split("?");
  const query = new URLSearchParams(rawQuery || "");
  const method = String(init.method || "GET").toUpperCase();

  /* استعلام */
  if (rawPath === ":runQuery" || rawPath === "/:runQuery") {
    const body = JSON.parse(String(init.body || "{}"));
    const q = body.structuredQuery || {};
    const coll = String((q.from && q.from[0] && q.from[0].collectionId) || "");
    const filter = q.where && q.where.fieldFilter;
    const limit = Number(q.limit || 300);
    const rows = [];
    for (const [key, doc] of store) {
      if (!key.startsWith(coll + "/")) continue;
      if (filter) {
        const want = fromFirestore(filter.value);
        const have = fromFirestore(doc.fields[filter.field.fieldPath]);
        if (filter.op === "EQUAL" && have !== want) continue;
        if (filter.op === "ARRAY_CONTAINS" && !(Array.isArray(have) && have.indexOf(want) !== -1)) continue;
      }
      rows.push({ document: { name: docName(key), fields: doc.fields } });
      if (rows.length >= limit) break;
    }
    return respond(rows);
  }

  /* قايمة مجموعة */
  const parts = rawPath.replace(/^\/+/, "").split("/");
  if (parts.length === 1) {
    const coll = parts[0];
    const documents = [];
    for (const [key, doc] of store) {
      if (!key.startsWith(coll + "/")) continue;
      documents.push({ name: docName(key), fields: doc.fields });
    }
    return respond({ documents });
  }

  const key = parts.map((part) => decodeURIComponent(part)).join("/");
  const existing = store.get(key);

  if (method === "GET") {
    if (!existing) return respond({ error: { status: "NOT_FOUND" } }, 404);
    return respond({ name: docName(key), fields: existing.fields });
  }

  if (method === "PATCH") {
    const body = JSON.parse(String(init.body || "{}"));
    const incoming = body.fields || {};
    const mask = query.getAll("updateMask.fieldPaths");
    const fields = existing ? Object.assign({}, existing.fields) : {};
    if (mask.length) {
      for (const field of mask) if (incoming[field] !== undefined) fields[field] = incoming[field];
    } else {
      for (const field of Object.keys(incoming)) fields[field] = incoming[field];
    }
    store.set(key, { fields });
    return respond({ name: docName(key), fields });
  }

  if (method === "DELETE") {
    store.delete(key);
    return respond({});
  }

  return respond({ error: { status: "BAD_REQUEST" } }, 400);
}

globalThis.fetch = fakeFetch;

/* ---------- الكود الحقيقي ---------- */
const bundle = await esbuild.build({
  entryPoints: [path.join(ROOT, "workers/core/tokens.ts")],
  bundle: true,
  format: "esm",
  write: false,
  target: "es2022",
  platform: "neutral",
});
const code = bundle.outputFiles[0].text;
const tokens = await import("data:text/javascript;base64," + Buffer.from(code).toString("base64"));
const core = await import(
  "data:text/javascript;base64," +
    Buffer.from(
      (
        await esbuild.build({
          entryPoints: [path.join(ROOT, "workers/core/token-core.ts")],
          bundle: true,
          format: "esm",
          write: false,
          target: "es2022",
        })
      ).outputFiles[0].text,
    ).toString("base64")
);

const env = {
  FIREBASE_PROJECT_ID: PROJECT,
  FIREBASE_API_KEY: "fake",
  WORKER_EMAIL: "worker@core-agent.local",
  WORKER_PASSWORD: "fake",
  OWNER_EMAIL: "owner@example.com",
};

const results = [];
async function check(name, fn) {
  try {
    const detail = await fn();
    results.push({ name, ok: true });
    console.log("PASS  " + name + (detail ? " — " + detail : ""));
  } catch (error) {
    results.push({ name, ok: false });
    console.log("FAIL  " + name + " — " + error.message);
  }
}
const assert = (cond, msg) => {
  if (!cond) throw new Error(msg);
};

function makeReq(method, pathname, token, body) {
  const headers = {};
  if (token) headers.authorization = "Bearer " + token;
  if (body) headers["content-type"] = "application/json";
  return new Request("https://core.example" + pathname, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
}

function docsOf(coll) {
  return [...store.entries()]
    .filter(([key]) => key.startsWith(coll + "/"))
    .map(([key, doc]) => ({ key, row: Object.assign({ id: key.split("/")[1] }, fromFirestore({ mapValue: { fields: doc.fields } })) }));
}

const person = { uid: "u-test-1", email: "tester@example.com", name: "مستخدم تجريبي" };
let issued = null;

await check("توليد توكن جهاز: بيرجع مرة واحدة والسيرفر بيحفظ هاش بس", async () => {
  issued = await tokens.issueDeviceToken(env, person, { label: "لابتوب تجريبي", scopes: ["*"], days: 0 });
  assert(core.isDeviceTokenShape(issued.token), "شكل التوكن غلط: " + issued.token);
  const rows = docsOf("tv_devices");
  assert(rows.length === 2, "المفروض صف + فهرس، لقيت " + rows.length);
  const stored = JSON.stringify(rows.map((item) => item.row));
  assert(stored.indexOf(issued.token) === -1, "التوكن الكامل متخزن!");
  const main = rows.find((item) => item.row.device_id === item.row.id);
  assert(main, "صف الجهاز مش موجود");
  assert(/^[0-9a-f]{64}$/.test(String(main.row.hash)), "الهاش مش SHA-256");
  assert(main.row.hint === "…" + issued.token.slice(-4), "الـhint مش آخر ٤ حروف: " + main.row.hint);
  assert(!("token" in main.row) && !("secret" in main.row), "فيه حقل سرّ متخزن");
  return "hash فقط · " + issued.token.slice(0, 9) + "…" + issued.token.slice(-4);
});

await check("التوكن الشغال بيعدّي البوابة والأداة متطابقة", async () => {
  const gate = await tokens.beginDeviceCall(makeReq("POST", "/api/model/generate", issued.token), env, new URL("https://core.example/api/model/generate"));
  assert(!gate.response, "البوابة رفضت توكن سليم");
  assert(gate.call && gate.call.tool === "model.generate", "الأداة مش متطابقة");
  assert(gate.call.uid === person.uid, "الهوية غلط");
  const who = await tokens.resolveCallerDetailed(makeReq("POST", "/api/model/generate", issued.token), env);
  assert(who.caller && who.caller.kind === "device", "الهوية مش توكن جهاز");
  return "model.generate → " + who.caller.email;
});

await check("كل نداء بيتسجل: مين، إمتى، أنهي أداة، نجح ولا لأ", async () => {
  const gate = await tokens.beginDeviceCall(makeReq("POST", "/api/model/generate", issued.token), env, new URL("https://core.example/api/model/generate"));
  await tokens.endDeviceCall(env, gate.call, 200);
  const rows = docsOf("tv_calls").map((item) => item.row);
  assert(rows.length >= 1, "مفيش سجل");
  const row = rows[rows.length - 1];
  assert(row.uid === person.uid && row.email === person.email, "مين مش متسجل");
  assert(row.tool === "model.generate", "الأداة مش متسجلة");
  assert(row.ok === true && row.status === 200, "النجاح مش متسجل");
  assert(row.at && Date.parse(row.at) > 0, "الوقت مش متسجل");
  return row.tool + " · " + row.status + " · ok";
});

await check("رد الحالة: آخر ٤ حروف بس، مفيش توكن كامل ولا هاش", async () => {
  const res = await tokens.tokensRoute(makeReq("GET", "/api/tokens/state", issued.token), env, new URL("https://core.example/api/tokens/state"));
  const text = await res.text();
  const body = JSON.parse(text);
  assert(res.status === 200, "الحالة رجعت " + res.status + ": " + text.slice(0, 200));
  assert(text.indexOf(issued.token) === -1, "التوكن الكامل رجع للمتصفح!");
  const hash = docsOf("tv_devices").find((item) => item.row.device_id === item.row.id).row.hash;
  assert(text.indexOf(hash) === -1, "الهاش رجع للمتصفح!");
  assert(body.devices.length === 1, "الجهاز مش في الرد");
  assert(body.devices[0].hint === "…" + issued.token.slice(-4), "الـhint غلط");
  assert(Array.isArray(body.tools) && body.tools.length >= 4, "سجل الأدوات ناقص");
  assert(Array.isArray(body.calls) && body.calls.length >= 1, "سجل الاستخدام مش في الرد");
  return "devices[0].hint=" + body.devices[0].hint + " · " + body.calls.length + " نداء";
});

await check("توكن مش معروف = 401 واضح", async () => {
  const fake = "dt_" + "A".repeat(32);
  const gate = await tokens.beginDeviceCall(makeReq("POST", "/api/model/generate", fake), env, new URL("https://core.example/api/model/generate"));
  assert(gate.response && gate.response.status === 401, "مش 401");
  const body = await gate.response.json();
  assert(body.error === "token_invalid", "الخطأ مش واضح: " + body.error);
  assert(body.message && body.message.length > 10, "مفيش رسالة");
  return "token_invalid";
});

await check("توكن منتهي = 401 token_expired", async () => {
  const short = await tokens.issueDeviceToken(env, person, { label: "منتهي", scopes: ["*"], days: 1 });
  for (const [key, doc] of store) {
    if (!key.startsWith("tv_devices/")) continue;
    const row = fromFirestore({ mapValue: { fields: doc.fields } });
    if (row.device_id !== short.device.id) continue;
    doc.fields.expires_at = toFirestore("2020-01-01T00:00:00.000Z");
  }
  const gate = await tokens.beginDeviceCall(makeReq("POST", "/api/model/generate", short.token), env, new URL("https://core.example/api/model/generate"));
  assert(gate.response && gate.response.status === 401, "مش 401");
  const body = await gate.response.json();
  assert(body.error === "token_expired", "الخطأ غلط: " + body.error);
  return "token_expired";
});

await check("توكن ملغي = 401 token_revoked فورًا", async () => {
  const row = docsOf("tv_devices").find((item) => item.row.device_id === issued.device.id).row;
  await tokens.revokeDeviceToken(env, row, "test");
  const gate = await tokens.beginDeviceCall(makeReq("POST", "/api/model/generate", issued.token), env, new URL("https://core.example/api/model/generate"));
  assert(gate.response && gate.response.status === 401, "مش 401");
  const body = await gate.response.json();
  assert(body.error === "token_revoked", "الخطأ غلط: " + body.error);
  const who = await tokens.resolveCallerDetailed(makeReq("POST", "/api/model/generate", issued.token), env);
  assert(!who.caller && who.reason === "revoked", "الهوية لسه بتعدّي بعد الإلغاء");
  return "token_revoked + reason=revoked";
});

await check("أداة مش في الصلاحيات = 403، والمسار اللي مش أداة = 404", async () => {
  const narrow = await tokens.issueDeviceToken(env, person, { label: "ضيق", scopes: ["tokens.usage"], days: 30 });
  const denied = await tokens.beginDeviceCall(makeReq("POST", "/api/model/generate", narrow.token), env, new URL("https://core.example/api/model/generate"));
  assert(denied.response && denied.response.status === 403, "مش 403");
  const deniedBody = await denied.response.json();
  assert(deniedBody.error === "scope_denied" && deniedBody.need === "model.generate", "رفض الصلاحية غلط");

  const allowed = await tokens.beginDeviceCall(makeReq("GET", "/api/tokens/usage", narrow.token), env, new URL("https://core.example/api/tokens/usage"));
  assert(!allowed.response && allowed.call.tool === "tokens.usage", "الأداة المسموحة اترفضت");

  const outside = await tokens.beginDeviceCall(makeReq("POST", "/api/tokens/device-new", narrow.token), env, new URL("https://core.example/api/tokens/device-new"));
  assert(outside.response && outside.response.status === 404, "مسار بره السجل عدّى");
  const outsideBody = await outside.response.json();
  assert(outsideBody.error === "tool_not_found", "الخطأ غلط: " + outsideBody.error);
  return "scope_denied · tool_not_found";
});

await check("الرفض بيتسجل كمان (مش بس النجاح)", async () => {
  const rows = docsOf("tv_calls").map((item) => item.row);
  const denied = rows.filter((row) => row.ok === false && row.reason === "scope_denied");
  const revoked = rows.filter((row) => row.ok === false && row.reason === "revoked");
  const invalid = rows.filter((row) => row.ok === false && row.reason === "invalid");
  assert(denied.length >= 1, "رفض الصلاحية مش متسجل");
  assert(revoked.length >= 1, "التوكن الملغي مش متسجل");
  assert(invalid.length >= 1, "التوكن المجهول مش متسجل");
  return invalid.length + " مجهول · " + revoked.length + " ملغي · " + denied.length + " صلاحية";
});

await check("توليد توكن جديد من توكن جهاز ممنوع (مفيش تصعيد)", async () => {
  const fresh = await tokens.issueDeviceToken(env, person, { label: "قديم", scopes: ["*"], days: 0 });
  /* حتى توكن بصلاحية «كل الأدوات»: مسار التوليد مش أداة مسجّلة، فالبوابة بترفضه */
  const gate = await tokens.beginDeviceCall(makeReq("POST", "/api/tokens/device-new", fresh.token, { label: "تاني", scopes: ["*"], days: 0 }), env, new URL("https://core.example/api/tokens/device-new"));
  assert(gate.response && gate.response.status === 404, "توكن جهاز قدر يولّد توكن — تصعيد صلاحيات!");
  const body = await gate.response.json();
  assert(body.error === "tool_not_found", "الخطأ غلط: " + body.error);
  const before = docsOf("tv_devices").filter((item) => item.row.device_id === item.row.id).length;
  assert(before === 4, "عدد الأجهزة اتغير: " + before);
  return "404 tool_not_found · مفيش توكن جديد";
});

const failed = results.filter((row) => !row.ok);
console.log("\n" + (results.length - failed.length) + "/" + results.length + " فحص ناجح");
if (failed.length) process.exit(1);
