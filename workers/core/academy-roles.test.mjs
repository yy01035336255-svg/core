/* ============================================================
   اختبار أدوار الأكاديمية — تشغيل حقيقي لمسار /api/academy
   ------------------------------------------------------------
   الباندل بيتحمّل، والتوكن بيتولّد بمفتاح RSA بنعمله هنا، وفايربيس
   كله (Firestore + Identity Toolkit) مستبدل في الذاكرة. مفيش شبكة،
   ومفيش أي مفتاح حقيقي ولا مستخدم حقيقي.

   اللي بيتأكد منه:
   • الطالب بياخد 403 على كل فعل مدرس/صاحب (مش 200 ومش 500).
   • المدرس بيشوف طلابه بس، ومابيدخلش شاشة الصاحب.
   • الصاحب بيدخل، ومابيقدرش يغيّر دور صاحب تاني.
   • ترقية الصاحب بتحصل مرة واحدة بس وبعدها الطريق مقفول.
   • مفيش فعل في القايمة من غير سطر في جدول الصلاحيات.

   التشغيل: node workers/core/academy-roles.test.mjs
   ============================================================ */
import * as esbuild from "esbuild";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, ".academy-roles.bundle.mjs");

await esbuild.build({
  entryPoints: [join(here, "academy.ts")],
  bundle: true,
  format: "esm",
  platform: "neutral",
  target: "es2022",
  outfile: out,
  logLevel: "error",
});
const mod = await import(pathToFileURL(out).href + "?t=" + Date.now());
const { academyRoute, ACTION_MIN, ACADEMY_ACTIONS } = mod;

/* ---------------- مفاتيح وتوكنات ---------------- */
const b64u = (buf) => Buffer.from(buf).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const pair = await crypto.subtle.generateKey(
  { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
  true,
  ["sign", "verify"],
);
const pubJwk = await crypto.subtle.exportKey("jwk", pair.publicKey);
pubJwk.kid = "test-kid";
pubJwk.alg = "RS256";
const PROJECT = "youssef-core";

async function token(uid, email) {
  const now = Math.floor(Date.now() / 1000);
  const header = b64u(new TextEncoder().encode(JSON.stringify({ alg: "RS256", kid: "test-kid", typ: "JWT" })));
  const payload = b64u(new TextEncoder().encode(JSON.stringify({
    aud: PROJECT, iss: "https://securetoken.google.com/" + PROJECT, sub: uid,
    iat: now, exp: now + 3600, email, email_verified: true, user_id: uid,
  })));
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", pair.privateKey, new TextEncoder().encode(header + "." + payload));
  return header + "." + payload + "." + b64u(sig);
}

/* ---------------- Firestore في الذاكرة ---------------- */
const DB = new Map(); // "coll/id" -> plain object
const enc = (v) => {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === "boolean") return { booleanValue: v };
  if (typeof v === "number") return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === "string") return { stringValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(enc) } };
  const fields = {};
  for (const k of Object.keys(v)) fields[k] = enc(v[k]);
  return { mapValue: { fields } };
};
const dec = (f) => {
  if (!f || typeof f !== "object") return null;
  if ("nullValue" in f) return null;
  if ("booleanValue" in f) return f.booleanValue;
  if ("integerValue" in f) return Number(f.integerValue);
  if ("doubleValue" in f) return Number(f.doubleValue);
  if ("stringValue" in f) return f.stringValue;
  if ("arrayValue" in f) return (f.arrayValue.values || []).map(dec);
  if ("mapValue" in f) { const o = {}; for (const k of Object.keys(f.mapValue.fields || {})) o[k] = dec(f.mapValue.fields[k]); return o; }
  return null;
};
const toDoc = (key) => {
  const row = DB.get(key);
  if (!row) return null;
  const fields = {};
  for (const k of Object.keys(row)) fields[k] = enc(row[k]);
  return { name: "projects/" + PROJECT + "/databases/(default)/documents/" + key, fields };
};
const jsonRes = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

let AUTH_ACCOUNTS = new Set(); // uid موجودين في Identity Toolkit

globalThis.fetch = async (input, init = {}) => {
  const url = typeof input === "string" ? input : input.url;
  const method = String((init && init.method) || "GET").toUpperCase();

  if (url.includes("service_accounts/v1/jwk")) return jsonRes({ keys: [pubJwk] });

  if (url.includes("identitytoolkit.googleapis.com")) {
    const body = init.body ? JSON.parse(init.body) : {};
    if (url.includes("accounts:lookup")) {
      /* التوكن هنا هو الـJWT نفسه — أي توكن مبني صح معناه الحساب موجود */
      const live = typeof body.idToken === "string" && body.idToken.split(".").length === 3;
      return jsonRes({ users: live ? [{ localId: "looked-up" }] : [] });
    }
    if (url.includes("accounts:signInWithPassword")) {
      // دخول حساب الخدمة بتاع الـworker
      return jsonRes({ idToken: "svc-token", expiresIn: "3600", localId: "svc", email: body.email });
    }
    return jsonRes({ error: { message: "UNMOCKED" } }, 400);
  }

  if (url.includes("firestore.googleapis.com")) {
    const after = url.split("/documents")[1] || "";
    const clean = after.split("?")[0];
    if (clean === ":runQuery") {
      const q = JSON.parse(init.body).structuredQuery;
      const coll = q.from[0].collectionId;
      let rows = [...DB.entries()].filter(([k]) => k.startsWith(coll + "/"));
      const where = q.where && q.where.fieldFilter;
      if (where) {
        const want = dec(where.value);
        rows = rows.filter(([, v]) => String(v[where.field.fieldPath]) === String(want));
      }
      if (q.orderBy && q.orderBy.length) {
        const f = q.orderBy[0].field.fieldPath, dir = q.orderBy[0].direction;
        rows.sort((a, b) => String(a[1][f] || "").localeCompare(String(b[1][f] || "")) * (dir === "DESCENDING" ? -1 : 1));
      }
      const limit = q.limit || 100;
      return jsonRes(rows.slice(0, limit).map(([k]) => ({ document: toDoc(k) })));
    }
    if (clean === ":runAggregationQuery") return jsonRes([{ result: { aggregateFields: { n: { integerValue: "0" } } } }]);
    if (clean === ":commit") return jsonRes({ writeResults: [{}, { transformResults: [{ integerValue: "1" }] }] });

    const key = decodeURIComponent(clean.replace(/^\//, ""));
    if (method === "GET") {
      const doc = toDoc(key);
      return doc ? jsonRes(doc) : jsonRes({ error: { code: 404 } }, 404);
    }
    if (method === "PATCH") {
      const body = JSON.parse(init.body || "{}");
      const patch = {};
      for (const k of Object.keys(body.fields || {})) patch[k] = dec(body.fields[k]);
      const maskMatch = url.match(/updateMask\.fieldPaths=([^&]+)/g);
      if (maskMatch) {
        const row = DB.get(key) || {};
        for (const m of maskMatch) {
          const f = decodeURIComponent(m.split("=")[1]);
          if (f in patch) row[f] = patch[f];
        }
        DB.set(key, row);
      } else {
        DB.set(key, patch);
      }
      return jsonRes(toDoc(key));
    }
    if (method === "DELETE") { DB.delete(key); return jsonRes({}); }
    return jsonRes({ error: "unmocked " + method }, 400);
  }

  return jsonRes({ error: "unmocked_url " + url }, 400);
};

/* ---------------- بيئة ومستخدمين ---------------- */
const env = {
  FIREBASE_PROJECT_ID: PROJECT,
  FIREBASE_API_KEY: "test-key",
  WORKER_EMAIL: "svc@core-agent.local",
  WORKER_PASSWORD: "x",
};

const U = { student: "uid-student", teacher: "uid-teacher", owner: "uid-owner", other: "uid-other" };
function seed(rows) {
  DB.clear();
  AUTH_ACCOUNTS = new Set(Object.values(U));
  for (const [uid, row] of Object.entries(rows)) {
    DB.set("academy_users/" + uid, { uid, email: uid + "@test.local", name: uid, role: "student", stats: {}, createdAt: "2027-01-01T00:00:00.000Z", updatedAt: "2027-01-01T00:00:00.000Z", lastSeenAt: "2027-01-01T00:00:00.000Z", ...row });
  }
}

async function call(uid, action, { method = "GET", body = null, query = "" } = {}) {
  const url = new URL("https://core.example/api/academy/" + action + query);
  const headers = { "Content-Type": "application/json", "cf-connecting-ip": "1.2.3.4" };
  if (uid) headers.Authorization = "Bearer " + await token(uid, uid + "@test.local");
  const req = new Request(url.toString(), { method, headers, body: body ? JSON.stringify(body) : undefined });
  const res = await academyRoute(req, env, url);
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

/* ---------------- التشغيل ---------------- */
let pass = 0, fail = 0;
const ok = (cond, name, extra = "") => {
  if (cond) { pass++; console.log("PASS  " + name); }
  else { fail++; console.log("FAIL  " + name + (extra ? "  → " + extra : "")); }
};
const eq = (got, want, name) => ok(got === want, name, "got " + got + " want " + want);

console.log("== ١) الجدول: كل فعل له سطر صلاحية ==");
const PUBLIC = ["health", "site", "img", "auth"];
const noPolicy = ACADEMY_ACTIONS.filter((a) => PUBLIC.indexOf(a) === -1 && !ACTION_MIN[a]);
ok(noPolicy.length === 0, "كل فعل مسجّل في جدول الصلاحيات", "ناقص: " + noPolicy.join(", "));
ok(ACADEMY_ACTIONS.indexOf("auth") !== -1, "فعل auth موجود (دخول من الـworker)");

console.log("\n== ٢) من غير توكن ==");
{
  const r = await call(null, "me");
  eq(r.status, 401, "GET me من غير توكن → 401");
}

console.log("\n== ٣) الطالب: 403 على كل فعل مدرس/صاحب ==");
seed({
  [U.student]: { role: "student" },
  [U.teacher]: { role: "teacher" },
  [U.owner]: { role: "owner", createdAt: "2026-12-20T00:00:00.000Z" },
});
{
  const r = await call(U.student, "students");
  eq(r.status, 403, "الطالب على students (فعل مدرس) → 403");
  eq(r.data && r.data.error, "forbidden", "رد الطالب فيه error=forbidden");
}
for (const [action, method] of [["users", "GET"], ["set-role", "POST"], ["stats", "GET"], ["save-site", "POST"], ["assign", "POST"], ["delete-user", "POST"], ["activity", "GET"], ["uploads", "POST"]]) {
  const r = await call(U.student, action, { method, body: method === "POST" ? {} : null });
  eq(r.status, 403, "الطالب على " + action + " → 403");
}
{
  const r = await call(U.student, "me");
  eq(r.status, 200, "الطالب على me → 200");
  eq(r.data.user.role, "student", "me بيرجّع الدور student");
}
{
  // محاولة ترقية الذات عبر me (حقل role في الجسم)
  const r = await call(U.student, "me", { method: "POST", body: { role: "owner", name: "طالب" } });
  eq(r.status, 200, "POST me لتغيير الاسم → 200");
  eq(r.data.user.role, "student", "الدور فضل student بعد محاولة الترقية");
}

console.log("\n== ٤) المدرس: طلابه بس، ومابيدخلش شاشة الصاحب ==");
{
  seed({
    [U.student]: { role: "student", teacherUid: U.teacher, teacherName: "مدرس" },
    [U.other]: { role: "student", teacherUid: "" },
    [U.teacher]: { role: "teacher", code: "ABC123" },
    [U.owner]: { role: "owner", createdAt: "2026-12-20T00:00:00.000Z" },
  });
  const r = await call(U.teacher, "students");
  eq(r.status, 200, "المدرس على students → 200");
  eq(r.data.count, 1, "المدرس شايف طالب واحد بس (بتاعه)");
  eq(r.data.students[0].uid, U.student, "الطالب اللي رجع هو طالب المدرس");
  const own = await call(U.teacher, "users");
  eq(own.status, 403, "المدرس على users → 403");
  const st = await call(U.teacher, "stats");
  eq(st.status, 403, "المدرس على stats → 403");
  const n = await call(U.teacher, "notifications", { method: "POST", body: { title: "درس جديد", body: "الدرس الأول", scope: "all" } });
  eq(n.status, 200, "المدرس ينشر إشعار → 200");
  const saved = [...DB.entries()].find(([k]) => k.startsWith("academy_notifications/"));
  eq(saved && saved[1].scope, "students", "إشعار المدرس اتحول لـstudents (مش عام)");
}

console.log("\n== ٥) الصاحب: بيدخل، ومابيغيّرش دور صاحب ==");
{
  const r = await call(U.owner, "users");
  eq(r.status, 200, "الصاحب على users → 200");
  const st = await call(U.owner, "stats");
  eq(st.status, 200, "الصاحب على stats → 200");
  const bad = await call(U.owner, "set-role", { method: "POST", body: { uid: U.owner, role: "student" } });
  eq(bad.status, 403, "تغيير دور الصاحب → 403");
  eq(bad.data && bad.data.error, "cannot_change_owner", "السبب cannot_change_owner");
  const promo = await call(U.owner, "set-role", { method: "POST", body: { uid: U.student, role: "teacher" } });
  eq(promo.status, 200, "الصاحب يرقّي طالب لمدرس → 200");
}

console.log("\n== ٦) ترقية الصاحب مرة واحدة ==");
{
  seed({
    [U.student]: { role: "student", createdAt: "2026-12-19T00:00:00.000Z" }, // الأقدم
    [U.teacher]: { role: "teacher", createdAt: "2026-12-28T00:00:00.000Z" },
  });
  const st = await call(U.student, "bootstrap-status");
  eq(st.data.eligible, true, "الأقدم يقدر يرقّي نفسه (eligible=true)");
  const notFirst = await call(U.teacher, "bootstrap-owner", { method: "POST", body: {} });
  eq(notFirst.status, 403, "حساب مش أقدم واحد → 403");
  eq(notFirst.data && notFirst.data.error, "not_first_account", "السبب not_first_account");
  const first = await call(U.student, "bootstrap-owner", { method: "POST", body: {} });
  eq(first.status, 200, "الأقدم يرقّي نفسه → 200");
  eq(first.data.role, "owner", "بقى owner");
  const again = await call(U.teacher, "bootstrap-owner", { method: "POST", body: {} });
  eq(again.status, 403, "بعد الترقية الطريق مقفول → 403");
  eq(again.data && again.data.error, "already_setup", "السبب already_setup");
  const admin = await call(U.student, "users");
  eq(admin.status, 200, "اللي بقى صاحب بيدخل users → 200");
}

console.log("\n== ٧) الدخول من الـworker (مفيش مفتاح في المتصفح) ==");
{
  const url = new URL("https://core.example/api/academy/auth");
  const req = new Request(url.toString(), { method: "POST", headers: { "Content-Type": "application/json", "cf-connecting-ip": "9.9.9.9" }, body: JSON.stringify({ mode: "signin", email: "a@b.co", password: "123456" }) });
  const res = await academyRoute(req, env, url);
  const data = await res.json();
  eq(res.status, 200, "POST auth signin → 200");
  eq(typeof data.idToken, "string", "الرد فيه idToken");
  const healthUrl = new URL("https://core.example/api/academy/health");
  const health = await (await academyRoute(new Request(healthUrl.toString()), env, healthUrl)).json();
  ok(!JSON.stringify(health).includes("test-key"), "فحص health مابيسرّبش المفتاح");
}

console.log("\n== النتيجة: " + pass + " ناجح · " + fail + " فاشل ==");
if (fail) process.exit(1);
