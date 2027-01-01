// الأدوار: أدمن · مشرف · مستخدم — الحقيقة على السيرفر، مش في الواجهة.
//
// قواعد ثابتة في الملف ده:
// ١) الدور بيتقرا من Firestore (roles/{uid}) في كل طلب. المتصفح يقدر يخبّي
//    الدور عشان يخفي أزرار، لكن القرار النهائي هنا — أي طلب بدور أقل بيرجع 403
//    حتى لو حد عدّل الواجهة أو نادى الـAPI بإيده.
// ٢) صاحب المنصة (OWNER_EMAIL أو WORKER_UID) أدمن دايمًا. حسابات الخدمة كذلك.
// ٣) أي حساب مالوش دور مسجّل = مرفوض (مش «مستخدم» افتراضي). محدش يدخل بالصدفة.
// ٤) كل مسار له أقل دور مسموح (POLICY). المسار اللي مش مذكور = مشرف على الأقل،
//    يعني الجديد بيتقفل افتراضيًا بدل ما يتفتح بالغلط.
// ٥) الدعوة تنفع قبل أول دخول: roleinvites/{email}، وأول ما الحساب يدخل
//    بتتحوّل تلقائيًا لـroles/{uid}.

import { fsJson, docToRow } from "../_shared/firebase.ts";
import type { FirebaseEnv } from "../_shared/firebase.ts";
import { putDoc, nowISO } from "../_shared/db.ts";
import { json, preflight, readJson } from "../_shared/http.ts";
import { verifyFirebaseIdToken } from "../_shared/auth.ts";
import type { FirebaseUser } from "../_shared/auth.ts";
import { SERVICE_UIDS } from "./service-uids.ts";

export type Role = "admin" | "supervisor" | "user";

export const ROLES: Role[] = ["admin", "supervisor", "user"];
export const RANK: Record<Role, number> = { user: 1, supervisor: 2, admin: 3 };
export const ROLE_AR: Record<Role, string> = { admin: "أدمن", supervisor: "مشرف", user: "مستخدم" };

const ROLE_COLL = "roles";
const INVITE_COLL = "roleinvites";

/* أقل دور مسموح لكل مسار — المفتاح «route» أو «route/sub».
   ده اللي بيتقارن مع الدور الحقيقي في كل طلب. */
export const POLICY: Record<string, Role> = {
  "api/roles": "admin",
  "api/settings": "admin",
  "api/permissions": "admin",
  "api/tokens": "admin",
  "cf_publish": "admin",
  "browser": "admin",
  "smalldb": "admin",
  "automation": "supervisor",
  "jobs": "supervisor",
  "schedules": "supervisor",
  "board": "supervisor",
  "mini-api": "supervisor",
  "site": "supervisor",
  "oauth": "supervisor",
  "api/vault": "admin",
  "api/sources": "admin",
  "api/evaluation": "supervisor",
  "api/finance": "supervisor",
  "api/vision": "supervisor",
  "api/model": "supervisor",
  /* صريح مش افتراضي: بيصرف من مفاتيح مدفوعة على السيرفر، فلازم يبان في الخريطة */
  "api/proxy": "supervisor",
  "readlink": "user",
  "api/route": "user",
  "api/ask": "user",
  "api/search": "user",
  "forms": "user",
  "push": "user",
  "a11y": "user",
  /* المسارات دي كانت بتمشي على الافتراضي (مشرف) من غير ما تبان في الخريطة.
     سجّلناها صريح: /api و/academy للمستخدم، /social للمشرف.
     /api/social صريح كمان عشان مايورثش «مستخدم» من سطر api. */
  /* مفيش سطر "api" هنا بقصد: أي مسار جديد تحت /api لازم يتسجل واحد واحد،
     وإلا بيرجع للافتراضي (مشرف) — deny-by-default. */
  "api/academy": "user",
  "api/social": "supervisor",
  "academy": "user",
  "social": "supervisor",
};

/* المسار اللي مش مذكور = مشرف. الجديد بيتقفل، مايتفتحش لوحده. */
export const DEFAULT_MIN: Role = "supervisor";

export function minRoleFor(route: string, sub: string): Role {
  const key = sub ? route + "/" + sub : route;
  return POLICY[key] || POLICY[route] || DEFAULT_MIN;
}

export function allows(role: Role | null | undefined, need: Role): boolean {
  if (!role) return false;
  const have = RANK[role] || 0;
  const want = RANK[need] || 99;
  return have >= want;
}

export function isRole(value: unknown): value is Role {
  return ROLES.indexOf(String(value || "") as Role) !== -1;
}

/* ------------------------------------------------------------------ */
/* قراءة الدور — بكاش قصير عشان كل طلب مايعملش قراءة فايربيس          */
/* ------------------------------------------------------------------ */

type Cached = { role: Role | null; exp: number };
const cache = new Map<string, Cached>();
const TTL_MS = 30 * 1000;

function cacheGet(uid: string): Cached | null {
  const hit = cache.get(uid);
  if (!hit) return null;
  if (hit.exp < Date.now()) { cache.delete(uid); return null; }
  return hit;
}
function cacheSet(uid: string, role: Role | null): void {
  if (cache.size > 500) cache.clear();
  cache.set(uid, { role, exp: Date.now() + TTL_MS });
}
export function forgetRole(uid: string): void { cache.delete(uid); }

async function readRoleDoc(env: FirebaseEnv, uid: string): Promise<Record<string, any> | null> {
  try {
    const doc = await fsJson(env, "/" + ROLE_COLL + "/" + encodeURIComponent(uid));
    return docToRow(doc);
  } catch (error: any) {
    if (error && error.status === 404) return null;
    throw error;
  }
}

async function readInvite(env: FirebaseEnv, email: string): Promise<Record<string, any> | null> {
  const id = String(email || "").trim().toLowerCase();
  if (!id) return null;
  try {
    const doc = await fsJson(env, "/" + INVITE_COLL + "/" + encodeURIComponent(id));
    return docToRow(doc);
  } catch (error: any) {
    if (error && error.status === 404) return null;
    throw error;
  }
}

/* دور الحساب: مسجّل بالـuid، وإلا دعوة بالإيميل بتتحوّل لدور دايم */
export async function resolveRole(env: FirebaseEnv, user: FirebaseUser | null): Promise<Role | null> {
  if (!user || !user.uid) return null;
  const cached = cacheGet(user.uid);
  if (cached) return cached.role;

  const doc = await readRoleDoc(env, user.uid);
  if (doc && isRole(doc.role)) {
    cacheSet(user.uid, doc.role);
    return doc.role;
  }

  const invite = await readInvite(env, user.email);
  if (invite && isRole(invite.role)) {
    const role = invite.role as Role;
    try {
      await putDoc(env, ROLE_COLL, user.uid, {
        uid: user.uid,
        email: String(user.email || "").toLowerCase(),
        role,
        updated_at: nowISO(),
        updated_by: "invite",
      });
    } catch { /* الفشل في الترقية مش سبب نرفض الدخول — الدور نفسه مقروء */ }
    cacheSet(user.uid, role);
    return role;
  }

  cacheSet(user.uid, null);
  return null;
}

/* توكن فايربيس صالح لأي حساب (مش صاحب المنصة بس) */
export async function whoamiAny(req: Request, projectId: string): Promise<FirebaseUser | null> {
  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
  if (!token) return null;
  try { return await verifyFirebaseIdToken(token, projectId); } catch { return null; }
}

export interface Access {
  user: FirebaseUser | null;
  role: Role | null;
  response?: Response;
}

/* البوابة: بتحدد مين داخل وبأي دور. ترجّع response لو لازم نوقف الطلب. */
export async function resolveAccess(
  req: Request,
  env: FirebaseEnv & { OWNER_EMAIL?: string; WORKER_UID?: string },
  ownerUser: FirebaseUser | null,
): Promise<Access> {
  if (ownerUser) return { user: ownerUser, role: "admin" };

  const any = await whoamiAny(req, env.FIREBASE_PROJECT_ID);
  if (!any) return { user: null, role: null };

  /* حسابات المنصة الداخلية (اللوحة بتدخل بحساب الوكيل) وصاحب المنصة:
     أدمن دايمًا، بالـuid أو بالإيميل — عشان اللوحة ما تقفلش على نفسها. */
  const email = String(any.email || "").toLowerCase();
  const ownerEmail = String(env.OWNER_EMAIL || "").toLowerCase();
  const internalAgent = /@core-agent\.local$/.test(email);
  if (SERVICE_UIDS.indexOf(String(any.uid)) !== -1 || internalAgent || (ownerEmail && email === ownerEmail)) {
    return { user: any, role: "admin" };
  }

  const role = await resolveRole(env, any);
  if (!role) {
    return {
      user: null,
      role: null,
      response: json({
        error: "no_role",
        message: "الحساب ده مالوش دور على المنصة. اطلب من الأدمن يحدد لك دور: أدمن أو مشرف أو مستخدم.",
      }, 403),
    };
  }
  return { user: any, role };
}

/* ------------------------------------------------------------------ */
/* /api/roles — إدارة الأدوار (أدمن بس، والقرار من السيرفر)            */
/* ------------------------------------------------------------------ */

export const ROUTE_MATRIX = POLICY;
export const ROLE_MATRIX = {
  admin: { rank: RANK.admin, ar: ROLE_AR.admin, sees: "كل حاجة، وإدارة الأدوار والمفاتيح والصلاحيات" },
  supervisor: { rank: RANK.supervisor, ar: ROLE_AR.supervisor, sees: "كل برامج الشغل والأتمتة والمتابعة — من غير إدارة المنصة ولا المفاتيح ولا الأدوار" },
  user: { rank: RANK.user, ar: ROLE_AR.user, sees: "المحادثة والمساعد والمخزون والمال والمحتوى والملفات والأكاديمية" },
};

async function listRoleDocs(env: FirebaseEnv): Promise<Record<string, any>[]> {
  try {
    const data = await fsJson(env, "/" + ROLE_COLL + "?pageSize=200");
    const docs = Array.isArray(data && data.documents) ? data.documents : [];
    return docs.map((doc: any) => {
      const row = docToRow(doc);
      return { uid: String(row.uid || row.id || ""), email: String(row.email || ""), role: String(row.role || ""), updated_at: String(row.updated_at || "") };
    }).filter((row: any) => row.uid && isRole(row.role));
  } catch (error: any) {
    if (error && error.status === 404) return [];
    throw error;
  }
}

async function listInvites(env: FirebaseEnv): Promise<Record<string, any>[]> {
  try {
    const data = await fsJson(env, "/" + INVITE_COLL + "?pageSize=200");
    const docs = Array.isArray(data && data.documents) ? data.documents : [];
    return docs.map((doc: any) => {
      const row = docToRow(doc);
      return { email: String(row.email || row.id || "").toLowerCase(), role: String(row.role || ""), updated_at: String(row.updated_at || "") };
    }).filter((row: any) => row.email && isRole(row.role));
  } catch (error: any) {
    if (error && error.status === 404) return [];
    throw error;
  }
}

export async function rolesRoute(
  req: Request,
  env: FirebaseEnv,
  url: URL,
  access: Access,
): Promise<Response> {
  if (req.method === "OPTIONS") return preflight();

  /* البوابة بتتأكد قبلنا إن الدور أدمن، وبنعيد التأكيد هنا كمان:
     مسار إدارة الأدوار مايشتغلش أبدًا لدور أقل، حتى لو حد ناداه من جوه. */
  /* مفيش جلسة خالص = 401 (مش 403) — الفرق مهم: 401 يعني «سجّل دخول»،
     و403 يعني «إنت داخل بس دورك مش كفاية». */
  if (!access.user) return json({ error: "sign_in_required" }, 401);

  if (!allows(access.role, "admin")) {
    return json({ error: "forbidden_role", need: "admin", have: access.role || "" }, 403);
  }

  if (req.method === "GET") {
    const [roles, invites] = await Promise.all([listRoleDocs(env), listInvites(env)]);
    return json({
      ok: true,
      me: {
        uid: access.user ? access.user.uid : "",
        email: access.user ? access.user.email : "",
        role: access.role,
      },
      roles,
      invites,
      matrix: ROLE_MATRIX,
      routes: ROUTE_MATRIX,
    });
  }

  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const body = await readJson(req);
  const role = String(body.role || "").trim();
  if (!isRole(role)) return json({ error: "bad_role", allowed: ROLES }, 400);

  const uid = String(body.uid || "").trim();
  const email = String(body.email || "").trim().toLowerCase();

  if (!uid && !email) return json({ error: "uid_or_email_required" }, 400);

  const actor = access.user ? access.user.email || access.user.uid : "";

  if (uid) {
    if (access.user && uid === access.user.uid && role !== "admin") {
      return json({ error: "cannot_demote_self", message: "مش هتقدر تنزّل دورك إنت — خلي حد أدمن تاني الأول." }, 400);
    }
    await putDoc(env, ROLE_COLL, uid, {
      uid,
      email,
      role,
      updated_at: nowISO(),
      updated_by: actor,
    });
    forgetRole(uid);
    return json({ ok: true, uid, email, role });
  }

  await putDoc(env, INVITE_COLL, email, {
    email,
    role,
    updated_at: nowISO(),
    updated_by: actor,
  });
  return json({ ok: true, invite: email, role });
}
