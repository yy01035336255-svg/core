// حد الإرسال — عدّاد على Firestore.
//
// المفتاح = {scope}:{id}:{bucket}، والـbucket بيتحسب من طول النافذة، فكل نافذة
// جديدة = مستند جديد. يعني مفيش منطق «تصفير» أصلًا، والمستندات القديمة بتتشال
// بـexpires_at (TTL على المجموعة أو تنظيف دوري).
//
// الزيادة ذرّية: بنعمل commit فيه تحديث لـexpires_at + transform increment على
// count، وFirestore بيرجّع القيمة الجديدة في نفس الرد — فمفيش قراءة-ثم-كتابة.

import { fsFetch } from "./firebase.ts";
import { putDoc } from "./db.ts";

export interface LimitEnv {
  FIREBASE_PROJECT_ID: string;
  FIREBASE_API_KEY: string;
  WORKER_EMAIL: string;
  WORKER_PASSWORD: string;
}

export interface Rule {
  scope: string;
  id: string;
  windowSec: number;
  max: number;
}

const COLLECTION = "rate_limits";

function safeId(raw: string): string {
  return String(raw || "unknown").replace(/[/\\]/g, "_").slice(0, 120);
}

function bucketOf(windowSec: number): number {
  return Math.floor(Date.now() / (windowSec * 1000));
}

function docName(env: LimitEnv, key: string): string {
  return "projects/" + env.FIREBASE_PROJECT_ID + "/databases/(default)/documents/" + COLLECTION + "/" + key;
}

export interface Verdict {
  allowed: boolean;
  count: number;
  retryAfter: number;
  degraded?: boolean;
}

/** بيزوّد العدّاد بواحد وبيرجّع القرار. لو Firestore وقع، بيمشي (fail-open) وبيعلّم degraded. */
export async function hit(env: LimitEnv, rule: Rule): Promise<Verdict> {
  const bucket = bucketOf(rule.windowSec);
  const key = safeId(rule.scope + ":" + rule.id + ":" + bucket);
  const retryAfter = Math.max(1, Math.ceil(((bucket + 1) * rule.windowSec * 1000 - Date.now()) / 1000));
  const expiresAt = new Date((bucket + 1) * rule.windowSec * 1000 + 120000).toISOString();
  const name = docName(env, key);
  const body = {
    writes: [
      {
        update: {
          name,
          fields: {
            scope: { stringValue: String(rule.scope) },
            id: { stringValue: String(rule.id).slice(0, 120) },
            expires_at: { stringValue: expiresAt },
          },
        },
        updateMask: { fieldPaths: ["scope", "id", "expires_at"] },
      },
      {
        transform: {
          document: name,
          fieldTransforms: [{ fieldPath: "count", increment: { integerValue: "1" } }],
        },
      },
    ],
  };
  try {
    const res = await fsFetch(env, ":commit", { method: "POST", body: JSON.stringify(body) });
    if (!res.ok) throw new Error("commit_" + res.status);
    const data = await res.json() as any;
    const results = (data && data.writeResults) || [];
    const tr = (results[1] && results[1].transformResults) || [];
    const count = Number((tr[0] && tr[0].integerValue) || 1);
    return { allowed: count <= rule.max, count, retryAfter };
  } catch (e) {
    /* المستند لسه مش موجود (أول نداء في النافذة) أو Firestore رفض التحديث.
       بنزرع العدّاد بقيمة 1 بدل ما نعدّي من غير عدّ — الحد لازم يشتغل من أول
       نداء، وإلا أول عميل في النافذة بيعدّي على غير حسابه. */
    try {
      await putDoc(env, COLLECTION, key, {
        scope: String(rule.scope),
        id: String(rule.id).slice(0, 120),
        count: 1,
        expires_at: expiresAt,
      });
      return { allowed: 1 <= rule.max, count: 1, retryAfter };
    } catch (e2) {
      return { allowed: true, count: 0, retryAfter, degraded: true };
    }
  }
}

/** بيقرا العدّاد من غير ما يزوّده — للفحص قبل المحاولة. */
export async function peek(env: LimitEnv, rule: Rule): Promise<Verdict> {
  const bucket = bucketOf(rule.windowSec);
  const key = safeId(rule.scope + ":" + rule.id + ":" + bucket);
  const retryAfter = Math.max(1, Math.ceil(((bucket + 1) * rule.windowSec * 1000 - Date.now()) / 1000));
  try {
    const res = await fsFetch(env, "/" + COLLECTION + "/" + key);
    if (res.status === 404) return { allowed: true, count: 0, retryAfter };
    if (!res.ok) throw new Error("get_" + res.status);
    const data = await res.json() as any;
    const count = Number((data && data.fields && data.fields.count && data.fields.count.integerValue) || 0);
    return { allowed: count < rule.max, count, retryAfter };
  } catch (e) {
    return { allowed: true, count: 0, retryAfter, degraded: true };
  }
}

/** رد 429 موحّد. */
export function tooMany(retryAfter: number): Response {
  return new Response(JSON.stringify({ error: "rate_limited", retry_after: retryAfter }), {
    status: 429,
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Headers": "authorization, content-type, x-device-id, x-device-secret",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Content-Type": "application/json; charset=utf-8",
      "Retry-After": String(retryAfter),
    },
  });
}
