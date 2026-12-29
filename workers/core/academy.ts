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
import { putDoc, patchFields, queryEq, nowISO } from "../_shared/db.ts";
import { json, preflight, readJson } from "../_shared/http.ts";
import { hit, tooMany } from "../_shared/ratelimit.ts";

const USERS = "academy_users";
const PROGRESS = "academy_progress";

export const ACADEMY_ACTIONS = [
  "health", "me", "save", "progress", "join", "leave",
  "students", "users", "set-role", "assign", "reset-progress",
];

/* أقصى حجم لحالة التقدّم — أكبر تقدّم حقيقي عندنا ~٢٠ ك.ب، فالسقف واسع وآمن */
const MAX_STATE = 300000;

type Role = "student" | "teacher" | "owner";

function ownerEmail(env: any): string {
  return String((env && env.OWNER_EMAIL) || "").toLowerCase();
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
  const isOwner = !!ownerEmail(env) && user.email === ownerEmail(env);
  let row = await getUser(env, user.uid);
  if (!row) {
    const fresh: Record<string, any> = {
      uid: user.uid,
      email: user.email,
      name: (name && String(name).trim().slice(0, 60)) || nameFromEmail(user.email),
      role: isOwner ? "owner" : "student",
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
  /* صاحب المنصة بيفضل owner مهما حصل */
  if (isOwner && row.role !== "owner") fix.role = "owner";
  if (!isOwner && row.role === "owner") fix.role = "student";
  fix.lastSeenAt = now;
  await patchFields(env, USERS, user.uid, fix);
  return { ...row, ...fix };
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

export async function academyRoute(req: Request, env: any, url: URL): Promise<Response> {
  if (req.method === "OPTIONS") return preflight();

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

  const user = await callerOf(req, env);
  if (!user) return json({ error: "sign_in_required" }, 401);

  const limiter = await hit(env, { scope: "academy_uid", id: user.uid, windowSec: 60, max: 120 });
  if (!limiter.allowed) return tooMany(limiter.retryAfter);

  const me = await ensureUser(env, user);
  const role = String(me.role || "student") as Role;
  const body = req.method === "GET" ? {} : await readJson(req);

  /* ---------- أنا ---------- */
  if (action === "me") {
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
    return json({ ok: true, totals, users: all });
  }

  /* ---------- صاحب المنصة: تغيير دور ---------- */
  if (action === "set-role") {
    if (role !== "owner") return json({ error: "forbidden" }, 403);
    if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
    const next = String(body.role || "").toLowerCase();
    if (next !== "student" && next !== "teacher") return json({ error: "role_invalid" }, 400);
    const target = body.uid ? await getUser(env, String(body.uid)) : null;
    if (!target) return json({ error: "user_not_found" }, 404);
    if (String(target.email || "").toLowerCase() === ownerEmail(env)) return json({ error: "cannot_change_owner" }, 403);
    const fix: Record<string, any> = { role: next, updatedAt: nowISO() };
    if (next === "teacher" && !target.code) fix.code = codeOf(String(target.uid));
    if (next === "student") fix.teacherUid = target.teacherUid || "";
    await patchFields(env, USERS, String(target.uid), fix);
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
    return json({ ok: true });
  }

  return json({ error: "not_found", action }, 404);
}
