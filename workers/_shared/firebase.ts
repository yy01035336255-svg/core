// اعتماد الـWorker على فايربيس — من غير service account ومن غير بطاقة.
// بيدخل بحساب الخدمة (إيميل + كلمة سر) عن طريق Identity Toolkit،
// وبيستخدم التوكن في نداءات Firestore REST. التوكن بيتكاش في الـisolate.

export interface FirebaseEnv {
  FIREBASE_API_KEY: string;
  WORKER_EMAIL: string;
  WORKER_PASSWORD: string;
  FIREBASE_PROJECT_ID: string;
}

type Session = { token: string; expires: number };
let session: Session | null = null;

async function signIn(env: FirebaseEnv): Promise<Session> {
  const now = Date.now();
  if (session && session.expires > now + 60000) return session;
  /* مفتاح Firebase مقفول على HTTP referrers: أي نداء من غير Referer بيرجع
     403 «Permission denied on the service». النداء من الـworker مفيش ليه
     referrer أصلًا، فبنبعته بإيدينا (اتأكد ٢٩/١٢: نفس النداء من غير Referer
     = 403، ومع Referer = 400 INVALID_LOGIN_CREDENTIALS يعني المفتاح شغال). */
  const res = await fetch(
    "https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=" + env.FIREBASE_API_KEY,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "Referer": env.WORKER_REFERER || "https://yy01035336255-svg.github.io/" },
      body: JSON.stringify({ email: env.WORKER_EMAIL, password: env.WORKER_PASSWORD, returnSecureToken: true }),
    },
  );
  if (!res.ok) throw new Error("worker_signin_failed");
  const data = await res.json() as { idToken?: string; expiresIn?: string };
  if (!data.idToken) throw new Error("worker_signin_failed");
  const ttl = Number(data.expiresIn || 3600) * 1000;
  session = { token: data.idToken, expires: now + ttl };
  return session;
}

/* نداء Firestore REST بتوكن حساب الخدمة */
export async function fsFetch(env: FirebaseEnv, path: string, init: RequestInit = {}): Promise<Response> {
  const s = await signIn(env);
  const base = "https://firestore.googleapis.com/v1/projects/" + env.FIREBASE_PROJECT_ID + "/databases/(default)/documents";
  const headers: Record<string, string> = {
    "Authorization": "Bearer " + s.token,
    "Content-Type": "application/json",
    ...((init.headers as Record<string, string>) || {}),
  };
  return await fetch(base + path, { ...init, headers });
}

import { usageRecord } from "./usage.ts";

export async function fsJson(env: FirebaseEnv, path: string, init: RequestInit = {}): Promise<any> {
  const res = await fsFetch(env, path, init);
  const text = await res.text();
  let body: any = null;
  try { body = text ? JSON.parse(text) : null; } catch { body = { raw: text }; }
  /* عدّاد الاستهلاك: كل نداء Firestore بيعدّي من هنا. قراءة = GET أو :runQuery،
     والباقي كتابة. عدد المستندات بيتحسب من الرد لو الرد قايمة. */
  try {
    const method = String((init && init.method) || "GET").toUpperCase();
    const isRead = method === "GET" || path.indexOf(":runQuery") > -1;
    let amount = 1;
    if (isRead) {
      if (Array.isArray(body)) {
        amount = body.reduce((sum: number, row: any) => sum + ((row && row.document) ? 1 : 0) + (Array.isArray(row && row.found) ? row.found.length : 0), 0) || 1;
      } else if (body && Array.isArray(body.documents)) {
        amount = body.documents.length || 1;
      }
    }
    usageRecord(isRead ? "read" : "write", amount);
  } catch (error) { /* العدّاد مايعطّلش الطلب */ }
  if (!res.ok) {
    /* كل خطأ بيشيل الحالة الرقمية معاه (status)، ومحدش بيقرا نص الرسالة
       عشان يعرف نوعه — نص الرسالة بيتغير، والحالة لأ.
       429 = الحد اليومي لقراءة قاعدة البيانات خلص (مش معدّل لحظي)،
       وبنتعامل معاه كنوع مميز عشان المستخدم يشوف الحقيقة. */
    const err: any = new Error(res.status === 429 ? "quota_exhausted" : "firestore_" + res.status);
    err.status = res.status;
    err.code = res.status === 429 ? "quota_exhausted" : "firestore_" + res.status;
    throw err;
  }
  return body;
}

/* تحويل مستند Firestore لقيمة عادية */
export function fromValue(v: any): any {
  if (!v) return null;
  if ("stringValue" in v) return v.stringValue;
  if ("integerValue" in v) return Number(v.integerValue);
  if ("doubleValue" in v) return v.doubleValue;
  if ("booleanValue" in v) return v.booleanValue;
  if ("nullValue" in v) return null;
  if ("timestampValue" in v) return v.timestampValue;
  if ("mapValue" in v) {
    const out: Record<string, any> = {};
    const f = v.mapValue.fields || {};
    for (const k of Object.keys(f)) out[k] = fromValue(f[k]);
    return out;
  }
  if ("arrayValue" in v) return (v.arrayValue.values || []).map(fromValue);
  return null;
}

export function docToRow(doc: any): Record<string, any> {
  const fields = (doc && doc.fields) || {};
  const row: Record<string, any> = {};
  for (const k of Object.keys(fields)) row[k] = fromValue(fields[k]);
  if (row.id == null && doc && doc.name) row.id = String(doc.name).split("/").pop();
  return row;
}
