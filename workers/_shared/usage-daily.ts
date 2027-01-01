/* عدّاد القراءات اليومي لكل مسار — في فايربيس، مش في ذاكرة الـisolate.
   الفكرة: usage.ts بيجمّع الزيادات في الذاكرة، والـcron بينادي flush مرة كل
   دورة (كل دقيقة) فبيتكتب الفرق بس بصيغة increment ذرّية على مستند اليوم.
   التكلفة: كتابة واحدة كل دورة (مش قراءة)، وقراءة واحدة لما الصفحة تسأل. */

import { fsJson } from "./firebase.ts";
import { takePending, pendingSnapshot } from "./usage.ts";

const COLL = "usage_daily";

export function dayKey(at?: number): string {
  const d = at ? new Date(at) : new Date();
  return d.toISOString().slice(0, 10);
}

function safeRoute(route: string): string {
  return String(route || "unknown").replace(/[^A-Za-z0-9_]/g, "_").slice(0, 60) || "unknown";
}

/* بيكتب الفرق المعلّق على مستند اليوم. بيرجّع عدد المسارات اللي اتكتبت. */
export async function flushUsageDaily(env: any): Promise<{ routes: number }> {
  const pending = takePending();
  const keys = Object.keys(pending).filter((k) => pending[k].reads || pending[k].writes);
  if (!keys.length) return { routes: 0 };
  const fieldTransforms: any[] = [];
  for (const key of keys) {
    const route = safeRoute(key);
    if (pending[key].reads) {
      fieldTransforms.push({ fieldPath: "r_" + route + "_reads", increment: { integerValue: String(pending[key].reads) } });
    }
    if (pending[key].writes) {
      fieldTransforms.push({ fieldPath: "r_" + route + "_writes", increment: { integerValue: String(pending[key].writes) } });
    }
  }
  fieldTransforms.push({ fieldPath: "updated_at", setToServerValue: "REQUEST_TIME" });
  const document = "projects/" + env.FIREBASE_PROJECT_ID + "/databases/(default)/documents/" + COLL + "/" + dayKey();
  try {
    await fsJson(env, ":commit", {
      method: "POST",
      body: JSON.stringify({ writes: [{ transform: { document, fieldTransforms } }] }),
    });
    return { routes: keys.length };
  } catch (error) {
    /* فشل الكتابة مش حرج: القراءات اللي في الذاكرة لسه موجودة، واللي ضاع
       من التجميع بيضيع بس — مش بنعيد المحاولة عشان ما نضاعفش الكتابات. */
    return { routes: 0 };
  }
}

/* قراءة عدّاد اليوم من فايربيس + اللي لسه في الذاكرة (مش متفلش). */
export async function readUsageDaily(env: any, day?: string): Promise<{
  day: string;
  rows: Array<{ route: string; reads: number; writes: number }>;
  totals: { reads: number; writes: number };
  source: string;
  reason?: string;
}> {
  const key = day && /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : dayKey();
  const rows: Array<{ route: string; reads: number; writes: number }> = [];
  /* firestore = أرقام حقيقية · empty = مفيش مستند لليوم ده لسه · error = قراءة فشلت */
  let source = "firestore";
  let reason = "";
  try {
    const doc = await fsJson(env, "/" + COLL + "/" + key, {});
    const fields = (doc && doc.fields) || {};
    const map: Record<string, { reads: number; writes: number }> = {};
    for (const name of Object.keys(fields)) {
      const m = name.match(/^r_(.+)_(reads|writes)$/);
      if (!m) continue;
      const route = m[1];
      const bucket = map[route] || (map[route] = { reads: 0, writes: 0 });
      const raw = fields[name];
      const value = Number((raw && (raw.integerValue || raw.doubleValue)) || 0) || 0;
      if (m[2] === "reads") bucket.reads += value;
      else bucket.writes += value;
    }
    for (const route of Object.keys(map)) rows.push({ route, reads: map[route].reads, writes: map[route].writes });
  } catch (error: any) {
    const status = Number((error && error.status) || 0);
    if (status === 404) source = "empty";
    else { source = "error"; reason = String((error && (error.code || error.message)) || "firestore_error"); }
  }
  /* اللي لسه مااتفلش في الـisolate الحالي بيتضاف فوق */
  const pend = pendingSnapshot();
  for (const route of Object.keys(pend)) {
    const found = rows.find((r) => r.route === safeRoute(route));
    if (found) {
      found.reads += pend[route].reads;
      found.writes += pend[route].writes;
    } else if (pend[route].reads || pend[route].writes) {
      rows.push({ route: safeRoute(route), reads: pend[route].reads, writes: pend[route].writes });
    }
  }
  rows.sort((a, b) => (b.reads - a.reads) || (b.writes - a.writes));
  const totals = rows.reduce((acc, r) => ({ reads: acc.reads + r.reads, writes: acc.writes + r.writes }), { reads: 0, writes: 0 });
  return { day: key, rows, totals, source, reason };
}
