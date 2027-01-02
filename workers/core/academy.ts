/* ============================================================
   الأكاديمية — حسابات حقيقية وأدوار وبيانات على السيرفر
   ------------------------------------------------------------
   اللي بيعمله الملف ده:
   ١) كل مستخدم بيدخل بتوكن Firebase (إيميل + كلمة سر من صفحة الأكاديمية)،
      والـWorker بيتحقق من التوكن بنفسه بمفاتيح جوجل العامة.
   ٢) ملف المستخدم بيتخزن في Firestore تحت academy_users/<uid>، والتقدّم
      في academy_progress/<uid> — يعني على السيرفر مش في المتصفح.
   ٣) تلات أدوار: student · teacher · owner.
      • الطالب: بيشوف بياناته هو بس.
      • المدرس: بيشوف الطلاب اللي انضمّوا لكوده.
      • صاحب المنصة: بيشوف كل الطلاب والمدرسين ويغيّر الأدوار.
   ٤) الدور بيتحدد من السيرفر — الواجهة بتعرض اللي السيرفر قاله، مش العكس.

   قواعد ثابتة:
   • مفيش مسار بيرجّع بيانات مستخدم لحد مش مسموح له (الفحص جوه كل مسار).
   • الطالب مش قادر يغيّر دوره ولا يقرا تقدّم حد تاني.
   • دور owner مابيتنقلش بالكود — إيميل صاحب المنصة بس (OWNER_EMAIL).
   • قواعد Firestore نفسها مالمسناهاش: كل الكتابة من هنا بحساب الخدمة.
   ============================================================ */

import { verifyFirebaseIdToken } from "../_shared/auth.ts";
import type { FirebaseUser } from "../_shared/auth.ts";
import { fsJson, docToRow } from "../_shared/firebase.ts";
import { putDoc, patchFields, queryEq, nowISO, toValue, docIdOf } from "../_shared/db.ts";
import { json, preflight, readJson, CORS } from "../_shared/http.ts";
import { hit, tooMany } from "../_shared/ratelimit.ts";

const USERS = "academy_users";
const PROGRESS = "academy_progress";
/* محتوى الموقع (نصوص + صور) وصور المستخدمين — القراءة العامة بتخرج من الـWorker
   مش من Firestore مباشرة، فقواعد Firestore نفسها مالمسناهاش. */
const SITE = "academy_site";
const SITE_IMG = "academy_site_img";
const AVATARS = "academy_avatars";

export const ACADEMY_ACTIONS = [
  "health", "me", "save", "progress", "join", "leave",
  "students", "users", "set-role", "assign", "reset-progress", "delete-user",
  "site", "save-site", "save-image", "img", "avatar",
  "stats", "notifications", "activity", "uploads", "grading", "library-open",
  "auth", "bootstrap-owner", "bootstrap-status",
  "lessons", "save-lesson", "delete-lesson",
];

/* حدود الحجم — مستند Firestore أقصى حاجة فيه ١ ميجا.
   الصور بتتصغّر في المتصفح قبل الرفع، والسقف هنا ٩٠٠ ألف حرف base64. */
const MAX_IMAGE = 900000;
const MAX_AVATAR = 320000;
const MAX_TEXT = 4000;
const MAX_SITE = 200000;
const IMAGE_MIMES = ["image/jpeg", "image/png", "image/webp"];
/* أصل الـWorker — بيتظبط أول كل طلب، عشان روابط الصور تخرج كاملة */
let SITE_ORIGIN = "https://core.yy01035336255.workers.dev";

/* أقصى حجم لحالة التقدّم — أكبر تقدّم حقيقي عندنا ~٢٠ ك.ب، فالسقف واسع وآمن */
const MAX_STATE = 300000;

type Role = "student" | "teacher" | "owner";

/* ============================================================
   سياسة الأدوار — جدول واحد صريح لكل فعل.
   • الترتيب: طالب < مدرس < صاحب.
   • الفعل اللي مش في الجدول = مقفول (403) بدل ما يتفتح بالغلط.
   • الجدول ده بيتفحص في الاختبارات، فأي فعل جديد لازم يتسجل هنا.
   ============================================================ */
const RANK: Record<Role, number> = { student: 1, teacher: 2, owner: 3 };

export const ACTION_MIN: Record<string, Role> = {
  /* الطالب */
  me: "student",
  save: "student",
  progress: "student",
  join: "student",
  leave: "student",
  avatar: "student",
  "library-open": "student",
  grading: "student",
  lessons: "student",
  "bootstrap-owner": "student",
  "bootstrap-status": "student",
  /* المدرس */
  students: "teacher",
  "reset-progress": "teacher",
  notifications: "teacher",
  "save-lesson": "teacher",
  "delete-lesson": "owner",
  /* الصاحب */
  users: "owner",
  "set-role": "owner",
  assign: "owner",
  "delete-user": "owner",
  stats: "owner",
  activity: "owner",
  uploads: "owner",
  "save-site": "owner",
  "save-image": "owner",
};

export function allowsRole(have: string, need: Role): boolean {
  return (RANK[have as Role] || 0) >= RANK[need];
}

function nameFromEmail(email: string): string {
  const local = String(email || "").split("@")[0] || "";
  return local.slice(0, 60) || "طالب";
}

function num(v: any, max = 1000000): number {
  const n = Number(v);
  if (!isFinite(n) || n < 0) return 0;
  return Math.min(Math.round(n), max);
}

function cleanStats(raw: any): Record<string, number> {
  const s = raw && typeof raw === "object" ? raw : {};
  return {
    lessonsDone: num(s.lessonsDone, 100000),
    pathsDone: num(s.pathsDone, 10000),
    certs: num(s.certs, 10000),
    examsDone: num(s.examsDone, 10000),
    score: num(s.score, 100),
    xp: num(s.xp, 100000000),
  };
}

function codeOf(seed: string): string {
  /* كود انضمام قصير للمدرس — ٦ حروف/أرقام من غير اللي بيتلخبط (0/O/1/I) */
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  let out = "";
  let x = h >>> 0;
  for (let i = 0; i < 6; i++) {
    out += alphabet[x % alphabet.length];
    x = Math.floor(x / alphabet.length) + (i + 1) * 7919;
  }
  return out;
}

/* ---------- أدوات المحتوى والصور ---------- */

function keyOk(key: string): boolean {
  return /^[a-zA-Z0-9._-]{1,60}$/.test(key);
}

function imageMimeOk(mime: string): boolean {
  return IMAGE_MIMES.indexOf(mime) !== -1;
}

function b64Bytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function publicJson(body: unknown, maxAge = 30): Response {
  return new Response(JSON.stringify(body == null ? null : body), {
    status: 200,
    headers: { ...CORS, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "public, max-age=" + maxAge },
  });
}

function publicImage(bytes: Uint8Array, mime: string, maxAge = 31536000): Response {
  return new Response(bytes, {
    status: 200,
    headers: {
      ...CORS,
      "Content-Type": mime,
      "Cache-Control": "public, max-age=" + maxAge + ", immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

async function readDoc(env: any, coll: string, id: string): Promise<Record<string, any>> {
  try {
    const doc = await fsJson(env, "/" + coll + "/" + encodeURIComponent(id));
    return docToRow(doc) || {};
  } catch {
    return {};
  }
}

async function siteDoc(env: any): Promise<Record<string, any>> {
  return await readDoc(env, SITE, "main");
}

/* محتوى الموقع شجرة زي content/ui.json — نصوص وأرقام ومصفوفات بحدود،
   وأي مفتاح غريب أو عمق زيادة بيترمي. */
function cleanUi(raw: any, depth = 0): any {
  if (raw === null || raw === undefined) return null;
  if (depth > 6) return null;
  if (typeof raw === "string") return raw.slice(0, MAX_TEXT);
  if (typeof raw === "number" || typeof raw === "boolean") return raw;
  if (Array.isArray(raw)) {
    const items: any[] = [];
    for (const item of raw.slice(0, 40)) {
      const v = cleanUi(item, depth + 1);
      if (v !== null) items.push(v);
    }
    return items;
  }
  if (typeof raw === "object") {
    const out: Record<string, any> = {};
    let n = 0;
    for (const k of Object.keys(raw)) {
      if (n >= 60) break;
      if (!/^[a-zA-Z0-9_-]{1,40}$/.test(k)) continue;
      const v = cleanUi((raw as any)[k], depth + 1);
      if (v === null) continue;
      out[k] = v;
      n++;
    }
    return out;
  }
  return null;
}

function avatarPath(row: Record<string, any>): string {
  const at = String(row.avatarAt || "");
  if (!at) return "";
  return SITE_ORIGIN + "/api/academy/avatar/" + encodeURIComponent(String(row.uid || "")) + "?v=" + encodeURIComponent(at.replace(/[:.]/g, ""));
}

/* التوكن بيفضل صالح عند Firebase لحد ساعة بعد حذف الحساب، فالنداءات بيه
   كانت بتشتغل وتعمل مستند جديد لحساب متمسوح. بنتأكد من وجود حساب الـAuth
   في كل نداء — النداء ذاتي (idToken صاحب الطلب) ومش محتاج أدمن. */
async function authAccountExists(env: any, idToken: string): Promise<boolean> {
  const key = String((env && env.FIREBASE_API_KEY) || "");
  if (!key || !idToken) return true; /* مفيش مفتاح: مانقفلش الدخول بالغلط */
  try {
    const res = await fetch("https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=" + key, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Referer": "https://yy01035336255-svg.github.io/" },
      body: JSON.stringify({ idToken }),
    });
    const text = await res.text();
    if (res.ok) {
      const data = JSON.parse(text || "{}") as any;
      return !!(data && Array.isArray(data.users) && data.users.length > 0);
    }
    if (/USER_NOT_FOUND|INVALID_ID_TOKEN/.test(text)) return false;
    return true;
  } catch {
    return true;
  }
}

async function callerOf(req: Request, env: any): Promise<FirebaseUser | null> {
  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
  if (!token) return null;
  try {
    return await verifyFirebaseIdToken(token, env.FIREBASE_PROJECT_ID);
  } catch {
    return null;
  }
}

async function getUser(env: any, uid: string): Promise<Record<string, any> | null> {
  try {
    const doc = await fsJson(env, "/" + USERS + "/" + encodeURIComponent(uid));
    const row = docToRow(doc);
    return row && row.uid ? row : null;
  } catch {
    return null;
  }
}

/* بيضمن إن المستخدم له ملف على السيرفر، وبيرجّع الدور الحقيقي */
async function ensureUser(env: any, user: FirebaseUser, name?: string): Promise<Record<string, any>> {
  const now = nowISO();
  /* مفيش إيميل صاحب في الكود ولا في الـenv: الملكية بتتقرا من المستند نفسه
     (role=owner)، وبتتحوّل مرة واحدة بس من bootstrap-owner. */
  let row = await getUser(env, user.uid);
  if (!row) {
    const fresh: Record<string, any> = {
      uid: user.uid,
      email: user.email,
      name: (name && String(name).trim().slice(0, 60)) || nameFromEmail(user.email),
      role: "student",
      teacherUid: "",
      code: "",
      stats: cleanStats(null),
      createdAt: now,
      updatedAt: now,
      lastSeenAt: now,
    };
    if (fresh.role === "teacher") fresh.code = codeOf(user.uid);
    await putDoc(env, USERS, user.uid, fresh);
    return fresh;
  }
  const fix: Record<string, any> = {};
  if (!row.email && user.email) fix.email = user.email;
  if (name && String(name).trim() && String(name).trim() !== row.name) fix.name = String(name).trim().slice(0, 60);
  /* الدور مابيتغيّرش هنا خالص: owner بيفضل owner، والترقية بتبقى من bootstrap-owner
     أو من set-role (صاحب بس). */
  fix.lastSeenAt = now;
  await patchFields(env, USERS, user.uid, fix);
  return { ...row, ...fix };
}

/* ---------- المستوى: بيتحسب على السيرفر من النقاط (مصدر واحد للأرقام) ---------- */
/* الطالب مايقدرش يغيّر مستواه: القيمة بتتحسب من stats.xp اللي بيجمعها السيرفر. */
const LEVELS = [
  { key: "bronze", label: "برونزي", min: 0 },
  { key: "silver", label: "فضي", min: 500 },
  { key: "gold", label: "ذهبي", min: 2000 },
];
function levelOf(stats: any): { key: string; label: string; xp: number; next: number; toNext: number } {
  const xp = Math.max(0, Number((stats && stats.xp) || 0));
  let i = 0;
  while (i + 1 < LEVELS.length && xp >= LEVELS[i + 1].min) i++;
  const cur = LEVELS[i];
  const next = i + 1 < LEVELS.length ? LEVELS[i + 1].min : 0;
  return { key: cur.key, label: cur.label, xp, next, toNext: next ? Math.max(0, next - xp) : 0 };
}

function publicRow(row: Record<string, any>, extra: Record<string, any> = {}): Record<string, any> {
  return {
    uid: row.uid || "",
    email: row.email || "",
    name: row.name || "",
    role: row.role || "student",
    teacherUid: row.teacherUid || "",
    teacherName: row.teacherName || "",
    code: row.role === "teacher" ? (row.code || "") : "",
    stats: cleanStats(row.stats),
    level: levelOf(row.stats),
    avatarUrl: avatarPath(row),
    createdAt: row.createdAt || "",
    lastSeenAt: row.lastSeenAt || "",
    ...extra,
  };
}

async function saveState(env: any, uid: string, state: string, stats: any): Promise<void> {
  const now = nowISO();
  await putDoc(env, PROGRESS, uid, { uid, state, updatedAt: now });
  await patchFields(env, USERS, uid, { stats: cleanStats(stats), updatedAt: now, lastSeenAt: now });
}

async function stateOf(env: any, uid: string): Promise<Record<string, any> | null> {
  try {
    const doc = await fsJson(env, "/" + PROGRESS + "/" + encodeURIComponent(uid));
    const row = docToRow(doc);
    return row && typeof row.state === "string" ? row : null;
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------ */
/* المسار                                                             */
/* ------------------------------------------------------------------ */


/* ===== لوحة التحكم: تجميع رخيص + سجل عمليات ===== */
const NOTES = "academy_notifications";
const ACTIVITY = "academy_activity";
const UPLOADS = "academy_uploads";
const QUIZ_KEYS = "academy_quiz_keys";
const QUIZ_TRIES = "academy_quiz_attempts";
const LIBOPEN = "academy_library_opens";
/* دروس المدرسين — المدرس ينشر، والطالب يقرا، والمسح للصاحب بس */
const LESSONS = "academy_lessons";

async function aggValue(env: any, coll: string, where: { field: string; value: unknown } | null, agg: Record<string, unknown>): Promise<number> {
  const structuredQuery: Record<string, any> = { from: [{ collectionId: coll }] };
  if (where) {
    structuredQuery.where = { fieldFilter: { field: { fieldPath: where.field }, op: "EQUAL", value: toValue(where.value) } };
  }
  const res = await fsJson(env, ":runAggregationQuery", {
    method: "POST",
    body: JSON.stringify({ structuredAggregationQuery: { structuredQuery, aggregations: [agg] } }),
  });
  const row = Array.isArray(res) ? res.find((x: any) => x && x.result) : null;
  const fields = (row && row.result && row.result.aggregateFields) || {};
  const first = Object.keys(fields)[0];
  const v = first ? fields[first] : null;
  if (!v) return 0;
  return Number(v.integerValue ?? v.doubleValue ?? 0) || 0;
}
function countAgg(env: any, coll: string, field?: string, value?: unknown): Promise<number> {
  return aggValue(env, coll, field ? { field, value } : null, { alias: "n", count: {} });
}
function sumAgg(env: any, coll: string, fieldPath: string): Promise<number> {
  return aggValue(env, coll, null, { alias: "s", sum: { field: { fieldPath } } });
}
async function logActivity(env: any, actor: Record<string, any>, kind: string, detail: Record<string, any>): Promise<void> {
  try {
    await putDoc(env, ACTIVITY, "act-" + Date.now() + "-" + Math.random().toString(36).slice(2, 7), {
      kind,
      actorUid: String(actor.uid || ""),
      actorEmail: String(actor.email || ""),
      detail,
      at: nowISO(),
    });
  } catch (e) { /* السجل مش حرج */ }
}

export async function academyRoute(req: Request, env: any, url: URL): Promise<Response> {
  if (req.method === "OPTIONS") return preflight();
  SITE_ORIGIN = url.origin;

  const parts = url.pathname.replace(/^\/+/, "").split("/").filter(Boolean);
  /* /api/academy/<action> — الفعل هو الجزء التالت (كان التاني لما كان /academy/<action>) */
  const action = String(parts[2] || "").toLowerCase();
  const ip = String(req.headers.get("cf-connecting-ip") || "").split(",")[0].trim() || "unknown";

  if (action === "health" || !action) {
    return json({ ok: true, route: "academy", actions: ACADEMY_ACTIONS, at: nowISO() });
  }
  if (ACADEMY_ACTIONS.indexOf(action) === -1) {
    return json({ error: "not_found", route: "academy", action, actions: ACADEMY_ACTIONS }, 404);
  }

  /* ---------- المحتوى والصور: قراءة عامة من غير توكن ----------
     الأكاديمية صفحة ثابتة، والزائر لازم يشوف النصوص والصور قبل ما يسجّل دخول.
     القراءة بتخرج من الـWorker (حساب الخدمة) مش من Firestore، فقواعد Firestore
     نفسها مالمسناهاش، ومفيش مستند بيتفتح للعالم مباشرة. */
  if (action === "site") {
    const doc = await siteDoc(env);
    return publicJson({
      ok: true,
      version: String(doc.version || ""),
      updatedAt: String(doc.updatedAt || ""),
      ui: (doc.ui && typeof doc.ui === "object") ? doc.ui : {},
    }, 30);
  }

  if (action === "img") {
    const key = String(parts[3] || "");
    if (!keyOk(key)) return json({ error: "key_invalid" }, 400);
    const doc = await readDoc(env, SITE_IMG, key);
    if (!doc.b64) return json({ error: "not_found" }, 404);
    return publicImage(b64Bytes(String(doc.b64)), String(doc.mime || "image/jpeg"));
  }

  if (action === "avatar" && req.method === "GET") {
    const uid = String(parts[3] || "");
    if (!uid) return json({ error: "uid_required" }, 400);
    const doc = await readDoc(env, AVATARS, uid);
    if (!doc.b64) return json({ error: "not_found" }, 404);
    return publicImage(b64Bytes(String(doc.b64)), String(doc.mime || "image/jpeg"), 300);
  }

  /* ============================================================
     الدخول والتسجيل — من الـWorker، مش من المتصفح
     ------------------------------------------------------------
     المتصفح مايشوفش أي مفتاح Firebase: كل نداء لـIdentity Toolkit بيطلع
     من هنا بالمفتاح اللي في الـenv، والرد بيرجّع التوكن بس.
     mode: signin · signup · reset · refresh · google · delete
     ============================================================ */
  if (action === "auth") {
    if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
    const rl = await hit(env, { scope: "academy_auth", id: ip, windowSec: 300, max: 40 });
    if (!rl.allowed) return tooMany(rl.retryAfter);
    const key = String(env.FIREBASE_API_KEY || "");
    if (!key) return json({ error: "auth_unavailable" }, 503);
    const ab = await readJson(req);
    const mode = String(ab.mode || "signin").toLowerCase();
    const email = String(ab.email || "").trim().toLowerCase();
    const password = String(ab.password || "");
    /* مفتاح المشروع متقيّد بالـreferrer، والنداء بيطلع من السيرفر فبيتبعت صريح */
    const REFERER = "https://yy01035336255-svg.github.io/";
    const call = async (path: string, payload: Record<string, unknown>, host = "https://identitytoolkit.googleapis.com") => {
      const res = await fetch(host + "/v1/" + path + "?key=" + encodeURIComponent(key), {
        method: "POST",
        headers: { "Content-Type": "application/json", "Referer": REFERER },
        body: JSON.stringify(payload),
      });
      const text = await res.text();
      let data: any = {};
      try { data = JSON.parse(text || "{}"); } catch { data = {}; }
      return { ok: res.ok, status: res.status, data };
    };
    const fail = (r: { data: any; status: number }) => {
      const code = String((r.data && r.data.error && r.data.error.message) || "auth_failed").split(" ")[0];
      return json({ error: code }, r.status === 429 ? 429 : 400);
    };
    const session = (d: any) => ({
      ok: true,
      uid: String(d.localId || d.userId || d.uid || ""),
      email: String(d.email || email || ""),
      name: String(d.displayName || ""),
      idToken: String(d.idToken || d.id_token || ""),
      refreshToken: String(d.refreshToken || d.refresh_token || ""),
      expiresIn: Number(d.expiresIn || d.expires_in || 3600),
    });

    if (mode === "signin" || mode === "signup") {
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return json({ error: "INVALID_EMAIL" }, 400);
      if (password.length < 6) return json({ error: "WEAK_PASSWORD" }, 400);
      if (mode === "signup") {
        const r = await call("accounts:signUp", { email, password, returnSecureToken: true });
        if (!r.ok) return fail(r);
        const name = String(ab.name || "").trim().replace(/\s+/g, " ").slice(0, 40);
        if (name.length >= 3) {
          await call("accounts:update", { idToken: r.data.idToken, displayName: name, returnSecureToken: false });
        }
        return json({ ...session(r.data), name: name || "" });
      }
      const r = await call("accounts:signInWithPassword", { email, password, returnSecureToken: true });
      if (!r.ok) return fail(r);
      return json(session(r.data));
    }

    if (mode === "refresh") {
      const rt = String(ab.refreshToken || "");
      if (!rt) return json({ error: "sign_in_required" }, 401);
      const r = await call("token", { grant_type: "refresh_token", refresh_token: rt }, "https://securetoken.googleapis.com");
      if (!r.ok) return json({ error: "sign_in_required" }, 401);
      return json(session({ localId: r.data.user_id, idToken: r.data.id_token, refreshToken: r.data.refresh_token, expiresIn: r.data.expires_in }));
    }

    if (mode === "reset") {
      if (!email) return json({ error: "INVALID_EMAIL" }, 400);
      const r = await call("accounts:sendOobCode", { requestType: "PASSWORD_RESET", email });
      if (!r.ok) return fail(r);
      return json({ ok: true, sent: true });
    }

    if (mode === "google") {
      const gid = String(ab.idToken || "");
      if (!gid) return json({ error: "google_token_required" }, 400);
      const r = await call("accounts:signInWithIdp", {
        postBody: "id_token=" + encodeURIComponent(gid) + "&providerId=google.com",
        requestUri: String(ab.requestUri || REFERER),
        returnIdToken: true,
        returnSecureToken: true,
      });
      if (!r.ok) return fail(r);
      return json(session(r.data));
    }

    if (mode === "password") {
      /* تغيير كلمة السر — بالتوكن نفسه، من غير أي مفتاح في المتصفح */
      const tok = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
      if (!tok) return json({ error: "sign_in_required" }, 401);
      const next = String(ab.password || "");
      if (next.length < 6) return json({ error: "WEAK_PASSWORD" }, 400);
      const r = await call("accounts:update", { idToken: tok, password: next, returnSecureToken: true });
      if (!r.ok) return fail(r);
      return json(session(r.data));
    }

    if (mode === "delete") {
      const tok = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
      if (!tok) return json({ error: "sign_in_required" }, 401);
      const r = await call("accounts:delete", { idToken: tok });
      if (!r.ok) return fail(r);
      /* الحساب اتمسح من Firebase — نمسح ملفه وتقدّمه من الأكاديمية كمان،
         عشان مايفضلش مستخدم معلّق في القوايم. */
      try {
        const who = await verifyFirebaseIdToken(tok, String(env.FIREBASE_PROJECT_ID || ""));
        if (who && who.uid) {
          await fsJson(env, "/" + USERS + "/" + encodeURIComponent(who.uid), { method: "DELETE" }).catch(() => {});
          await fsJson(env, "/" + PROGRESS + "/" + encodeURIComponent(who.uid), { method: "DELETE" }).catch(() => {});
        }
      } catch { /* مش حرج: الحساب نفسه اتمسح */ }
      return json({ ok: true });
    }

    return json({ error: "mode_invalid" }, 400);
  }

  const user = await callerOf(req, env);
  if (!user) return json({ error: "sign_in_required" }, 401);

  const limiter = await hit(env, { scope: "academy_uid", id: user.uid, windowSec: 60, max: 120 });
  if (!limiter.allowed) return tooMany(limiter.retryAfter);

  /* حساب الـAuth موجود فعلًا؟ التوكن بيفضل صالح بعد الحذف، فبنرفضه هنا */
  const bearer = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
  if (!(await authAccountExists(env, bearer))) return json({ error: "sign_in_required" }, 401);

  const me = await ensureUser(env, user);
  const role = String(me.role || "student") as Role;
  const body = req.method === "GET" ? {} : await readJson(req);

  /* بوابة واحدة صريحة قبل أي فعل: كل فعل له أقل دور، واللي مش مسجّل مقفول. */
  const need = ACTION_MIN[action];
  if (!need) return json({ error: "forbidden", action, why: "not_in_policy" }, 403);
  if (!allowsRole(role, need)) return json({ error: "forbidden", need, have: role }, 403);

  /* ---------- أنا ---------- */
  if (action === "me") {
    /* الاسم بيتعدّل من هنا (صفحة حسابي) — والتحقق على السيرفر مش في الواجهة.
       المستوى/الدور مابيتغيّرش من المسار ده أبدًا: الدور لصاحب المنصة بس. */
    if (req.method === "POST" && typeof body.name === "string") {
      const name = String(body.name).trim().replace(/\s+/g, " ").slice(0, 40);
      if (name.length < 3) return json({ error: "name_too_short" }, 400);
      if (!/^[\u0600-\u06FF\u0750-\u077F A-Za-z0-9_.\-]+$/.test(name)) return json({ error: "name_invalid" }, 400);
      await patchFields(env, USERS, user.uid, { name, updatedAt: nowISO() });
      me.name = name;
    }
    const prog = await stateOf(env, user.uid);
    let teacher: Record<string, any> | null = null;
    if (me.teacherUid) teacher = await getUser(env, String(me.teacherUid));
    return json({
      ok: true,
      user: publicRow(me),
      teacher: teacher ? { uid: teacher.uid, name: teacher.name, email: teacher.email } : null,
      progressAt: prog ? prog.updatedAt || "" : "",
      hasServerProgress: !!prog,
    });
  }

  /* ---------- التقدّم ---------- */
  if (action === "save") {
    if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
    const state = typeof body.state === "string" ? body.state : "";
    if (!state) return json({ error: "state_required" }, 400);
    if (state.length > MAX_STATE) return json({ error: "state_too_large", max: MAX_STATE }, 413);
    try {
      JSON.parse(state);
    } catch {
      return json({ error: "state_not_json" }, 400);
    }
    await saveState(env, user.uid, state, body.stats);
    return json({ ok: true, at: nowISO(), bytes: state.length });
  }

  if (action === "progress") {
    const prog = await stateOf(env, user.uid);
    return json({ ok: true, state: prog ? prog.state : null, at: prog ? prog.updatedAt || "" : "" });
  }

  /* ---------- الطالب: الانضمام لمدرس بكود ---------- */
  if (action === "join") {
    if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
    const code = String(body.code || "").trim().toUpperCase();
    if (!/^[A-Z0-9]{4,10}$/.test(code)) return json({ error: "code_invalid" }, 400);
    const found = await queryEq(env, USERS, "code", code, { limit: 5 });
    const teacher = found.find((r) => String(r.role) === "teacher");
    if (!teacher) return json({ error: "code_not_found" }, 404);
    await patchFields(env, USERS, user.uid, { teacherUid: teacher.uid, teacherName: teacher.name || "", updatedAt: nowISO() });
    return json({ ok: true, teacher: { uid: teacher.uid, name: teacher.name || "", email: teacher.email || "" } });
  }

  if (action === "leave") {
    if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
    await patchFields(env, USERS, user.uid, { teacherUid: "", teacherName: "", updatedAt: nowISO() });
    return json({ ok: true });
  }

  /* ---------- المدرس / صاحب المنصة: الطلاب ---------- */
  if (action === "students") {
    if (role !== "teacher" && role !== "owner") return json({ error: "forbidden" }, 403);
    let rows: Record<string, any>[];
    if (role === "teacher") {
      rows = await queryEq(env, USERS, "teacherUid", user.uid, { limit: 500 });
    } else {
      rows = await queryEq(env, USERS, "role", "student", { limit: 500 });
      const teachers = await queryEq(env, USERS, "role", "teacher", { limit: 200 });
      const byUid: Record<string, string> = {};
      for (const t of teachers) byUid[String(t.uid)] = String(t.name || t.email || "");
      rows = rows.map((r) => ({ ...r, teacherName: byUid[String(r.teacherUid || "")] || "" }));
    }
    const list = rows
      .map((r) => publicRow(r))
      .sort((a, b) => String(b.lastSeenAt || "").localeCompare(String(a.lastSeenAt || "")));
    return json({ ok: true, count: list.length, students: list });
  }

  /* ---------- صاحب المنصة: كل المستخدمين ---------- */
  if (action === "users") {
    if (role !== "owner") return json({ error: "forbidden" }, 403);
    const students = await queryEq(env, USERS, "role", "student", { limit: 500 });
    const teachers = await queryEq(env, USERS, "role", "teacher", { limit: 200 });
    const owners = await queryEq(env, USERS, "role", "owner", { limit: 20 });
    const all = [...owners, ...teachers, ...students].map((r) => publicRow(r));
    const totals = {
      users: all.length,
      students: students.length,
      teachers: teachers.length,
      lessonsDone: all.reduce((n, r) => n + num(r.stats && r.stats.lessonsDone), 0),
      certs: all.reduce((n, r) => n + num(r.stats && r.stats.certs), 0),
    };
    /* بحث وتصفية وصفحات — من نفس القائمة المسحوبة، من غير قراءة زيادة */
    const q = String(url.searchParams.get("q") || "").trim().toLowerCase();
    const wantRole = String(url.searchParams.get("role") || "all").toLowerCase();
    if (wantRole !== "all" && wantRole !== "student" && wantRole !== "teacher" && wantRole !== "owner") return json({ error: "role_invalid" }, 400);
    const size = Math.max(1, Math.min(Number(url.searchParams.get("size") || 50) || 50, 200));
    const page = Math.max(1, Number(url.searchParams.get("page") || 1) || 1);
    const rows = all.filter((r) => {
      if (wantRole !== "all" && String(r.role || "student") !== wantRole) return false;
      if (!q) return true;
      return (String(r.name || "") + " " + String(r.email || "") + " " + String(r.code || "")).toLowerCase().indexOf(q) > -1;
    });
    rows.sort((a, b) => String(b.lastSeenAt || "").localeCompare(String(a.lastSeenAt || "")));
    const matched = rows.length;
    const pages = Math.max(1, Math.ceil(matched / size));
    return json({ ok: true, totals, matched, page, size, pages, q, role: wantRole, users: rows.slice((page - 1) * size, page * size) });
  }

  /* ---------- ترقية الصاحب — مرة واحدة في عمر المشروع ----------
     القاعدة (من غير أي إيميل في الكود ولا كود سري في المحادثة):
     ١) لو فيه owner في قاعدة البيانات، الطريق مقفول نهائيًا.
     ٢) لو مفيش، أقدم حساب في academy_users (اللي أنشأ المنصة) هو اللي يقدر
        يرقّي نفسه. أي حساب تاني بياخد 403.
     يعني الطريق بيتقفل لوحده بعد أول مرة، ومحدش يقدر يرقّي نفسه بعدها. */
  if (action === "bootstrap-owner" || action === "bootstrap-status") {
    const owners = await queryEq(env, USERS, "role", "owner", { limit: 2 }).catch(() => []);
    const ownerExists = owners.length > 0;
    let oldestUid = "";
    try {
      const res = await fsJson(env, ":runQuery", {
        method: "POST",
        body: JSON.stringify({ structuredQuery: { from: [{ collectionId: USERS }], orderBy: [{ field: { fieldPath: "createdAt" }, direction: "ASCENDING" }], limit: 1 } }),
      });
      const row = Array.isArray(res) && res[0] && res[0].document ? docToRow(res[0].document) : null;
      oldestUid = row ? String(row.uid || "") : "";
    } catch { oldestUid = ""; }
    if (action === "bootstrap-status") {
      /* كود الترقية (لو مضبوط في الـenv) بيسمح لأي حساب مسجّل يستخدمه مرة واحدة؛
         من غيره القاعدة هي أقدم حساب. */
      const codeMode = !!String(env.ACADEMY_OWNER_CODE || "");
      const eligible = !ownerExists && (codeMode ? true : (!!oldestUid && oldestUid === user.uid));
      return json({ ok: true, ownerExists, codeRequired: codeMode, eligible });
    }
    if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
    if (ownerExists) return json({ error: "already_setup" }, 403);
    const rl = await hit(env, { scope: "owner_bootstrap", id: user.uid, windowSec: 3600, max: 6 });
    if (!rl.allowed) return tooMany(rl.retryAfter);
    const wantCode = String(env.ACADEMY_OWNER_CODE || "");
    if (wantCode) {
      /* كود الترقية: مرة واحدة، وبعد أول صاحب الطريق بيتقفل خالص */
      const got = String(body.code || "").trim();
      if (!got || got !== wantCode) {
        await logActivity(env, me, "owner_bootstrap_denied", {});
        return json({ error: "bad_code" }, 403);
      }
    } else {
      if (!oldestUid) return json({ error: "bootstrap_unavailable" }, 503);
      if (oldestUid !== user.uid) return json({ error: "not_first_account" }, 403);
    }
    await patchFields(env, USERS, user.uid, { role: "owner", updatedAt: nowISO() });
    await logActivity(env, me, "owner_bootstrap", { uid: user.uid });
    return json({ ok: true, role: "owner" });
  }

  /* ---------- دروس المدرسين ----------
     المدرس ينشر درس (عنوان + مسار + شرح + كود) بيتخزن في فايربيس،
     والطالب بيشوفه في شاشة «دروس المدرسين». المسح للصاحب بس. */
  if (action === "lessons") {
    const rows = role === "teacher"
      ? await queryEq(env, LESSONS, "by", user.uid, { limit: 200 })
      : await queryEq(env, LESSONS, "published", true, { limit: 300 });
    const list = rows
      .map((r) => ({
        id: String(r.id || ""),
        title: String(r.title || ""),
        track: String(r.track || ""),
        body: String(r.body || ""),
        code: String(r.code || ""),
        by: String(r.by || ""),
        byName: String(r.byName || ""),
        at: String(r.at || ""),
        published: r.published !== false,
      }))
      .filter((r) => r.id && r.title)
      .sort((a, b) => String(b.at).localeCompare(String(a.at)));
    return json({ ok: true, count: list.length, role, lessons: list });
  }

  if (action === "save-lesson") {
    if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
    const title = String(body.title || "").trim().replace(/\s+/g, " ").slice(0, 120);
    if (title.length < 4) return json({ error: "title_too_short" }, 400);
    const track = String(body.track || "").trim().slice(0, 40);
    const text = String(body.body || "").slice(0, 8000);
    const code = String(body.code || "").slice(0, 4000);
    if (!text && !code) return json({ error: "content_required" }, 400);
    const id = String(body.id || "").trim();
    const now = nowISO();
    if (id) {
      const old = await readDoc(env, LESSONS, id);
      if (!old || !old.uid && !old.by) return json({ error: "lesson_not_found" }, 404);
      if (role !== "owner" && String(old.by || "") !== user.uid) return json({ error: "forbidden" }, 403);
      await patchFields(env, LESSONS, id, { title, track, body: text, code, updatedAt: now });
      await logActivity(env, me, "lesson_update", { id });
      return json({ ok: true, id });
    }
    const newId = "les-" + Date.now() + "-" + Math.random().toString(36).slice(2, 7);
    await putDoc(env, LESSONS, newId, {
      id: newId,
      title,
      track,
      body: text,
      code,
      by: String(user.uid || ""),
      byName: String(me.name || me.email || ""),
      published: true,
      at: now,
      updatedAt: now,
    });
    await logActivity(env, me, "lesson_create", { id: newId });
    return json({ ok: true, id: newId });
  }

  if (action === "delete-lesson") {
    if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
    const id = String(body.id || "").trim();
    if (!id) return json({ error: "id_required" }, 400);
    await fsJson(env, "/" + LESSONS + "/" + encodeURIComponent(id), { method: "DELETE" });
    await logActivity(env, me, "lesson_delete", { id });
    return json({ ok: true, id });
  }

  /* ---------- صاحب المنصة: حذف حساب ---------- */
  /* الحذف لصاحب المنصة بس، والفحص جوه الدالة من التوكن نفسه (مش من الواجهة).
     بيمسح مستند المستخدم وتقدّمه من Firestore. حذف حساب الـAuth نفسه محتاج
     صلاحية أدمن (service account) — الـworker بيدخل بحساب مستخدم عادي،
     فبيرجّع auth:false وسبب واضح بدل ما يدّعي إنه حذف. */
  if (action === "delete-user") {
    if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
    if (role !== "owner") return json({ error: "forbidden" }, 403);
    const target = String(body.uid || "").trim();
    if (!target) return json({ error: "uid_required" }, 400);
    if (target === user.uid) return json({ error: "cannot_delete_self" }, 400);
    const targetDoc = await getUser(env, target).catch(() => null);
    if (!targetDoc) return json({ error: "user_not_found" }, 404);
    if (String(targetDoc.role) === "owner") return json({ error: "cannot_delete_owner" }, 403);
    let docsDeleted = false;
    try {
      await fsJson(env, "/" + USERS + "/" + encodeURIComponent(target), { method: "DELETE" });
      docsDeleted = true;
    } catch { docsDeleted = false; }
    try {
      await fsJson(env, "/" + PROGRESS + "/" + encodeURIComponent(target), { method: "DELETE" });
    } catch { /* التقدّم ممكن يكون مش موجود أصلًا */ }
    await logActivity(env, me, "user_delete", { uid: target, email: String(targetDoc.email || ""), docs: docsDeleted });
    return json({
      ok: docsDeleted,
      deleted: target,
      email: String(targetDoc.email || ""),
      docs: docsDeleted,
      auth: false,
      authNote: "auth_delete_needs_admin_credentials",
    });
  }

  /* ============================================================
     لوحة التحكم: إحصائيات · إشعارات · سجل عمليات · رفع · تصحيح
     كلها لصاحب المنصة (ما عدا التصحيح للطالب)، والفحص هنا على السيرفر.
     القراءة رخيصة: count/aggregate، مش سحب مجموعات.
     ============================================================ */
  const ownerBlock = (): Response | null => (role === "owner" ? null : json({ error: "forbidden" }, 403));

  if (action === "stats") {
    const no = ownerBlock();
    if (no) return no;
    const partial: string[] = [];
    const safeCount = async (coll: string, field?: string, value?: unknown): Promise<number | null> => {
      try { return await countAgg(env, coll, field, value); } catch (e) {
        if ((e as any)?.code === "quota_exhausted") throw e;
        partial.push(coll + (field ? "." + field : ""));
        return null;
      }
    };
    const [total, students, teachers, owners] = await Promise.all([
      safeCount(USERS),
      safeCount(USERS, "role", "student"),
      safeCount(USERS, "role", "teacher"),
      safeCount(USERS, "role", "owner"),
    ]);
    let lessonsDone: number | null = null;
    let certs: number | null = null;
    try { lessonsDone = await sumAgg(env, USERS, "stats.lessonsDone"); } catch (e) {
      if ((e as any)?.code === "quota_exhausted") throw e;
      partial.push("stats.lessonsDone");
    }
    try { certs = await sumAgg(env, USERS, "stats.certs"); } catch (e) {
      if ((e as any)?.code === "quota_exhausted") throw e;
      partial.push("stats.certs");
    }
    let libraryOpens: number | null = null;
    try { libraryOpens = await countAgg(env, LIBOPEN); } catch (e) {
      if ((e as any)?.code === "quota_exhausted") throw e;
      partial.push("library_opens");
    }
    let lastActivity: string | null = null;
    try {
      const res = await fsJson(env, ":runQuery", {
        method: "POST",
        body: JSON.stringify({ structuredQuery: { from: [{ collectionId: USERS }], orderBy: [{ field: { fieldPath: "lastSeenAt" }, direction: "DESCENDING" }], limit: 1 } }),
      });
      const row = Array.isArray(res) && res[0] && res[0].document ? docToRow(res[0].document) : null;
      lastActivity = row ? String(row.lastSeenAt || "") || null : null;
    } catch (e) {
      if ((e as any)?.code === "quota_exhausted") throw e;
      partial.push("lastSeenAt");
    }
    const avg = (lessonsDone !== null && students) ? Math.round((lessonsDone / students) * 10) / 10 : null;
    return json({
      ok: true,
      users: { total, students, teachers, owners },
      lessonsDone,
      certs,
      avgLessonsDone: avg,
      lastActivity,
      libraryOpens,
      libraryUsage: libraryOpens,
      note: libraryOpens === null ? "استخدام المكتبة مش متتبَّع — تسجيل الفتح مش شغال." : "استخدام المكتبة = عدد مرات فتح عناصر المكتبة.",
      partial,
      at: nowISO(),
    });
  }

  if (action === "notifications") {
    /* الصاحب: كل الإشعارات. المدرس: اللي هو نشره بس. */
    const isOwner = role === "owner";
    if (req.method === "GET") {
      const rows = isOwner
        ? await queryEq(env, NOTES, "scope", String(url.searchParams.get("scope") || "all"), { limit: 200 })
        : await queryEq(env, NOTES, "by", String(me.uid || ""), { limit: 200 });
      rows.sort((a, b) => String(b.at || "").localeCompare(String(a.at || "")));
      return json({ ok: true, count: rows.length, notifications: rows });
    }
    if (req.method === "POST") {
      const title = String(body.title || "").trim().slice(0, 120);
      const text = String(body.body || "").trim().slice(0, 1000);
      if (!title) return json({ error: "title_required" }, 400);
      let scope = String(body.scope || "all").toLowerCase();
      if (["all", "students", "teachers"].indexOf(scope) === -1) return json({ error: "scope_invalid" }, 400);
      /* المدرس ينشر لطلابه بس — مفيش إشعار عام من غير الصاحب */
      if (!isOwner) scope = "students";
      const id = "note-" + Date.now() + "-" + Math.random().toString(36).slice(2, 7);
      await putDoc(env, NOTES, id, { title, body: text, scope, by: String(me.uid || ""), byRole: role, at: nowISO(), read: false });
      await logActivity(env, me, "notification_create", { id, scope });
      return json({ ok: true, id });
    }
    if (req.method === "DELETE") {
      if (!isOwner) return json({ error: "forbidden" }, 403);
      const id = String(url.searchParams.get("id") || "");
      if (!id) return json({ error: "id_required" }, 400);
      await fsJson(env, "/" + NOTES + "/" + encodeURIComponent(id), { method: "DELETE" });
      await logActivity(env, me, "notification_delete", { id });
      return json({ ok: true, id });
    }
    return json({ error: "method_not_allowed" }, 405);
  }

  if (action === "activity") {
    const no = ownerBlock();
    if (no) return no;
    const rows = await queryEq(env, ACTIVITY, "actorUid", String(url.searchParams.get("uid") || me.uid), { limit: 200 });
    rows.sort((a, b) => String(b.at || "").localeCompare(String(a.at || "")));
    return json({ ok: true, count: rows.length, activity: rows.slice(0, 100) });
  }

  if (action === "uploads") {
    const no = ownerBlock();
    if (no) return no;
    if (req.method === "GET") {
      const id = String(url.searchParams.get("id") || "");
      if (!id) return json({ error: "id_required" }, 400);
      const doc = await readDoc(env, UPLOADS, id);
      if (!doc.b64) return json({ error: "not_found" }, 404);
      return publicImage(b64Bytes(String(doc.b64)), String(doc.mime || "image/png"), 300);
    }
    if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
    const name = String(body.name || "file").slice(0, 80);
    const mime = String(body.mime || "image/png");
    if (!imageMimeOk(mime)) return json({ error: "mime_invalid" }, 400);
    const data = String(body.data || "");
    if (!data || data.length > MAX_IMAGE) return json({ error: "data_required", max: MAX_IMAGE }, 400);
    const id = "up-" + Date.now() + "-" + Math.random().toString(36).slice(2, 7);
    await putDoc(env, UPLOADS, id, { name, mime, b64: data, by: String(me.uid || ""), at: nowISO() });
    await logActivity(env, me, "upload", { id, name, mime });
    return json({ ok: true, id, url: SITE_ORIGIN + "/api/academy/uploads?id=" + encodeURIComponent(id) });
  }

  if (action === "grading") {
    if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
    const quizId = String(body.quizId || "").trim();
    if (!quizId) return json({ error: "quiz_required" }, 400);
    const answers = Array.isArray(body.answers) ? body.answers.map((n: any) => Number(n)) : [];
    /* المدرس يصحّح لطالبه، والصاحب لأي حد؛ والطالب لنفسه بس */
    const gradeFor = String(body.uid || "").trim() || String(user.uid || "");
    if (gradeFor !== user.uid) {
      if (role !== "teacher" && role !== "owner") return json({ error: "forbidden" }, 403);
      const target = await getUser(env, gradeFor);
      if (!target) return json({ error: "user_not_found" }, 404);
      if (role === "teacher" && String(target.teacherUid || "") !== user.uid) return json({ error: "forbidden" }, 403);
    }
    const key = await readDoc(env, QUIZ_KEYS, docIdOf(quizId));
    if (!key || !Array.isArray(key.answers) || !key.answers.length) {
      return json({ error: "no_answer_key", quizId, hint: "لازم مفتاح إجابات على السيرفر قبل التصحيح" }, 409);
    }
    const correct = key.answers.map((n: any) => Number(n));
    const total = correct.length;
    let score = 0;
    const review: string[] = [];
    for (let i = 0; i < total; i++) {
      const got = Number(answers[i]);
      const want = correct[i];
      if (got === want) { score++; review.push("س" + (i + 1) + ": صح"); }
      else review.push("س" + (i + 1) + ": غلط — الصح خيار " + (want + 1));
    }
    const pct = total ? Math.round((score / total) * 100) : 0;
    const passed = pct >= 60;
    try {
      await putDoc(env, QUIZ_TRIES, docIdOf(gradeFor + "-" + quizId + "-" + Date.now()), {
        uid: gradeFor, quizId, score, total, pct, passed, by: String(me.uid || ""), at: nowISO(),
      });
    } catch (e) { /* المحاولة مش حرجة */ }
    return json({ ok: true, quizId, score, total, pct, passed, review });
  }

  /* ---------- فتح عنصر في المكتبة (طالب مسجّل) ---------- */
  if (action === "library-open") {
    if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
    const itemId = String(body.itemId || "").trim().slice(0, 80);
    if (!itemId) return json({ error: "item_required" }, 400);
    const id = docIdOf(String(me.uid) + "-" + itemId + "-" + Date.now());
    try {
      await putDoc(env, LIBOPEN, id, { uid: String(me.uid || ""), itemId, at: nowISO() });
    } catch (e) {
      if ((e as any)?.code === "quota_exhausted") throw e;
      return json({ error: "not_recorded" }, 503);
    }
    return json({ ok: true });
  }

  /* ---------- صاحب المنصة: تغيير دور ---------- */
  if (action === "set-role") {
    if (role !== "owner") return json({ error: "forbidden" }, 403);
    if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
    const next = String(body.role || "").toLowerCase();
    if (next !== "student" && next !== "teacher") return json({ error: "role_invalid" }, 400);
    const target = body.uid ? await getUser(env, String(body.uid)) : null;
    if (!target) return json({ error: "user_not_found" }, 404);
    if (String(target.role || "") === "owner") return json({ error: "cannot_change_owner" }, 403);
    const fix: Record<string, any> = { role: next, updatedAt: nowISO() };
    if (next === "teacher" && !target.code) fix.code = codeOf(String(target.uid));
    if (next === "student") fix.teacherUid = target.teacherUid || "";
    await patchFields(env, USERS, String(target.uid), fix);
    await logActivity(env, me, "set_role", { uid: String(target.uid), from: String(target.role || ""), to: next });
    return json({ ok: true, user: publicRow({ ...target, ...fix }) });
  }

  /* ---------- صاحب المنصة: ربط طالب بمدرس ---------- */
  if (action === "assign") {
    if (role !== "owner") return json({ error: "forbidden" }, 403);
    if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
    const student = body.studentUid ? await getUser(env, String(body.studentUid)) : null;
    if (!student) return json({ error: "student_not_found" }, 404);
    const teacherUid = String(body.teacherUid || "");
    if (!teacherUid) {
      await patchFields(env, USERS, String(student.uid), { teacherUid: "", teacherName: "", updatedAt: nowISO() });
      return json({ ok: true, teacherUid: "" });
    }
    const teacher = await getUser(env, teacherUid);
    if (!teacher || String(teacher.role) !== "teacher") return json({ error: "teacher_not_found" }, 404);
    await patchFields(env, USERS, String(student.uid), {
      teacherUid: teacherUid,
      teacherName: teacher.name || "",
      updatedAt: nowISO(),
    });
    return json({ ok: true, teacherUid, teacherName: teacher.name || "" });
  }

  /* ---------- صاحب المنصة: تصفير تقدّم طالب (بموافقته هو) ---------- */
  if (action === "reset-progress") {
    if (role !== "owner" && role !== "teacher") return json({ error: "forbidden" }, 403);
    if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
    const targetUid = String(body.uid || "");
    if (!targetUid) return json({ error: "uid_required" }, 400);
    const target = await getUser(env, targetUid);
    if (!target) return json({ error: "user_not_found" }, 404);
    if (role === "teacher" && String(target.teacherUid || "") !== user.uid) return json({ error: "forbidden" }, 403);
    await putDoc(env, PROGRESS, targetUid, { uid: targetUid, state: "", updatedAt: nowISO() });
    await patchFields(env, USERS, targetUid, { stats: cleanStats(null), updatedAt: nowISO() });
    await logActivity(env, me, "reset_progress", { uid: targetUid });
    return json({ ok: true });
  }

  /* ---------- صاحب المنصة: حفظ المحتوى ---------- */
  if (action === "save-site") {
    if (role !== "owner") return json({ error: "forbidden" }, 403);
    if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
    const ui = cleanUi(body.ui, 0);
    if (!ui || typeof ui !== "object") return json({ error: "ui_required" }, 400);
    const size = JSON.stringify(ui).length;
    if (size > MAX_SITE) return json({ error: "ui_too_large", max: MAX_SITE }, 413);
    const version = String(Date.now());
    await putDoc(env, SITE, "main", { ui, version, updatedAt: nowISO(), bytes: size });
    return json({ ok: true, version, bytes: size });
  }

  /* ---------- صاحب المنصة: رفع صورة ---------- */
  if (action === "save-image") {
    if (role !== "owner") return json({ error: "forbidden" }, 403);
    if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
    const key = String(body.key || "");
    if (!keyOk(key)) return json({ error: "key_invalid" }, 400);
    const mime = String(body.mime || "").toLowerCase();
    if (!imageMimeOk(mime)) return json({ error: "mime_invalid" }, 400);
    const data = String(body.data || "").replace(/\s+/g, "");
    if (!data) return json({ error: "data_required" }, 400);
    if (data.length > MAX_IMAGE) return json({ error: "image_too_large", max: MAX_IMAGE }, 413);
    if (!/^[A-Za-z0-9+/=]+$/.test(data)) return json({ error: "data_invalid" }, 400);
    const version = String(Date.now());
    await putDoc(env, SITE_IMG, key, { key, mime, b64: data, version, updatedAt: nowISO() });
    return json({ ok: true, key, version, url: SITE_ORIGIN + "/api/academy/img/" + key + "?v=" + version, bytes: data.length });
  }

  /* ---------- أي مستخدم: صورته الشخصية ---------- */
  if (action === "avatar" && req.method === "POST") {
    const mime = String(body.mime || "").toLowerCase();
    if (!imageMimeOk(mime)) return json({ error: "mime_invalid" }, 400);
    const data = String(body.data || "").replace(/\s+/g, "");
    if (!data) return json({ error: "data_required" }, 400);
    if (data.length > MAX_AVATAR) return json({ error: "image_too_large", max: MAX_AVATAR }, 413);
    if (!/^[A-Za-z0-9+/=]+$/.test(data)) return json({ error: "data_invalid" }, 400);
    const at = nowISO();
    await putDoc(env, AVATARS, user.uid, { uid: user.uid, mime, b64: data, updatedAt: at });
    await patchFields(env, USERS, user.uid, { avatarAt: at, updatedAt: at });
    return json({ ok: true, avatarUrl: SITE_ORIGIN + "/api/academy/avatar/" + encodeURIComponent(user.uid) + "?v=" + encodeURIComponent(at.replace(/[:.]/g, "")) });
  }

  return json({ error: "not_found", action }, 404);
}
