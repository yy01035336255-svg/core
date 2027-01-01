/* عدّاد التوكنز اليومي — في فايربيس، بنفس فكرة usage-daily.
   النداء بيسجّل أرقامه في الذاكرة (addTokenUsage)، والـcron بينادي flush مرة
   كل دورة فبيكتب الفرق بس بصيغة increment على ٣ مستندات: اليوم والشهر والإجمالي.
   التكلفة: صفر قراءات، وكتابة واحدة كل دورة. */

import { fsJson } from "./firebase.ts";

const DAILY = "usage_tokens_daily";
const MONTHLY = "usage_tokens_month";
const TOTAL = "usage_tokens_total";

type Bucket = { req: number; tin: number; tout: number };

const pending: Record<string, Bucket> = {};

function key(provider: string): string {
  return String(provider || "unknown").replace(/[^A-Za-z0-9_]/g, "_").slice(0, 40) || "unknown";
}

/* بيتنادى من recordUsage بعد كل نداء مزوّد */
export function addTokenUsage(provider: string, charsIn: number, charsOut: number, ok: boolean): void {
  try {
    const k = key(provider);
    const b = pending[k] || (pending[k] = { req: 0, tin: 0, tout: 0 });
    b.req += 1;
    b.tin += Math.max(0, Math.round(Number(charsIn) || 0));
    b.tout += Math.max(0, Math.round(Number(charsOut) || 0));
    if (!ok) {
      const f = pending["_fail"] || (pending["_fail"] = { req: 0, tin: 0, tout: 0 });
      f.req += 1;
    }
  } catch (e) {
    /* العدّاد عمره ما يعطّل نداء */
  }
}

function take(): Record<string, Bucket> {
  const out: Record<string, Bucket> = {};
  for (const k of Object.keys(pending)) {
    out[k] = { req: pending[k].req, tin: pending[k].tin, tout: pending[k].tout };
    delete pending[k];
  }
  return out;
}

function dayKey(at?: number): string {
  return new Date(at || Date.now()).toISOString().slice(0, 10);
}
function monthKey(at?: number): string {
  return new Date(at || Date.now()).toISOString().slice(0, 7);
}

function docPath(env: any, coll: string, id: string): string {
  return "projects/" + env.FIREBASE_PROJECT_ID + "/databases/(default)/documents/" + coll + "/" + id;
}

/* بيكتب المعلّق على اليوم والشهر والإجمالي — كتابة واحدة لكل مستند في نداء واحد. */
export async function flushUsageTokens(env: any): Promise<{ providers: number }> {
  const pend = take();
  const keys = Object.keys(pend).filter((k) => k !== "_fail" && (pend[k].req || pend[k].tin || pend[k].tout));
  if (!keys.length) return { providers: 0 };
  const fail = pend["_fail"] ? pend["_fail"].req : 0;
  const day = dayKey();
  const month = monthKey();
  const targets: Array<[string, string]> = [[DAILY, day], [MONTHLY, month], [TOTAL, "all"]];
  try {
    const writes: any[] = [];
    for (const [coll, id] of targets) {
      const fieldTransforms: any[] = [];
      for (const k of keys) {
        const b = pend[k];
        fieldTransforms.push({ fieldPath: "t_" + k + "_req", increment: { integerValue: String(b.req) } });
        fieldTransforms.push({ fieldPath: "t_" + k + "_tin", increment: { integerValue: String(b.tin) } });
        fieldTransforms.push({ fieldPath: "t_" + k + "_tout", increment: { integerValue: String(b.tout) } });
      }
      fieldTransforms.push({ fieldPath: "req", increment: { integerValue: String(keys.reduce((n, k) => n + pend[k].req, 0)) } });
      fieldTransforms.push({ fieldPath: "tin", increment: { integerValue: String(keys.reduce((n, k) => n + pend[k].tin, 0)) } });
      fieldTransforms.push({ fieldPath: "tout", increment: { integerValue: String(keys.reduce((n, k) => n + pend[k].tout, 0)) } });
      if (fail) fieldTransforms.push({ fieldPath: "fail", increment: { integerValue: String(fail) } });
      fieldTransforms.push({ fieldPath: "updated_at", setToServerValue: "REQUEST_TIME" });
      writes.push({ transform: { document: docPath(env, coll, id), fieldTransforms } });
    }
    await fsJson(env, ":commit", { method: "POST", body: JSON.stringify({ writes }) });
    return { providers: keys.length };
  } catch (error) {
    /* مش حرج: اللي ضاع من التجميع بيضيع بس، ومش بنعيد عشان ما نضاعفش الكتابات */
    return { providers: 0 };
  }
}

type Summary = { req: number; tin: number; tout: number; fail: number; providers: Array<{ provider: string; req: number; tin: number; tout: number }> };

function emptySummary(): Summary {
  return { req: 0, tin: 0, tout: 0, fail: 0, providers: [] };
}

function summarize(fields: any): Summary {
  const out = emptySummary();
  const map: Record<string, Bucket> = {};
  for (const name of Object.keys(fields || {})) {
    const num = (v: any) => Number((v && (v.integerValue || v.doubleValue)) || 0) || 0;
    if (name === "req") out.req += num(fields[name]);
    else if (name === "tin") out.tin += num(fields[name]);
    else if (name === "tout") out.tout += num(fields[name]);
    else if (name === "fail") out.fail += num(fields[name]);
    else {
      const m = name.match(/^t_(.+)_(req|tin|tout)$/);
      if (!m) continue;
      const b = map[m[1]] || (map[m[1]] = { req: 0, tin: 0, tout: 0 });
      b[m[2] as "req" | "tin" | "tout"] += num(fields[name]);
    }
  }
  out.providers = Object.keys(map)
    .map((p) => ({ provider: p, req: map[p].req, tin: map[p].tin, tout: map[p].tout }))
    .sort((a, b) => (b.req - a.req) || (b.tin + b.tout) - (a.tin + a.tout));
  if (!out.req) out.req = out.providers.reduce((n, p) => n + p.req, 0);
  if (!out.tin) out.tin = out.providers.reduce((n, p) => n + p.tin, 0);
  if (!out.tout) out.tout = out.providers.reduce((n, p) => n + p.tout, 0);
  return out;
}

/* قراءة مستند واحد مع تفريق واضح بين تلات حالات:
   موجود · مش موجود لسه (404) · قراءة فشلت (خطأ حقيقي) */
type DocRead = { fields: any | null; missing: boolean; error: string | null };

async function readDocState(env: any, coll: string, id: string): Promise<DocRead> {
  try {
    const doc = await fsJson(env, "/" + coll + "/" + id, {});
    return { fields: (doc && doc.fields) || {}, missing: false, error: null };
  } catch (e: any) {
    const status = Number((e && e.status) || 0);
    if (status === 404) return { fields: null, missing: true, error: null };
    return { fields: null, missing: false, error: String((e && (e.code || e.message)) || "firestore_error") };
  }
}

/* قراءة الملخص: ٣ قراءات بس (اليوم، الشهر، الإجمالي).
   source: firestore = أرقام حقيقية · empty = مفيش مستندات لسه (يعني مفيش استخدام) · error = قراءة فشلت */
export async function readUsageTokens(env: any, day?: string): Promise<{
  day: string;
  month: string;
  today: Summary | null;
  month_sum: Summary | null;
  all: Summary | null;
  source: "firestore" | "empty" | "error";
  reason?: string;
  missing?: string[];
}> {
  const d = day && /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : dayKey();
  const m = d.slice(0, 7);
  const [dayRead, monthRead, allRead] = await Promise.all([
    readDocState(env, DAILY, d),
    readDocState(env, MONTHLY, m),
    readDocState(env, TOTAL, "all"),
  ]);
  const reads = [dayRead, monthRead, allRead];
  const errors = reads.filter((r) => r.error).map((r) => r.error);
  if (errors.length) {
    return {
      day: d, month: m,
      today: dayRead.fields ? summarize(dayRead.fields) : null,
      month_sum: monthRead.fields ? summarize(monthRead.fields) : null,
      all: allRead.fields ? summarize(allRead.fields) : null,
      source: "error",
      reason: errors[0] || "firestore_error",
    };
  }
  const missing = [
    dayRead.missing ? "day" : "",
    monthRead.missing ? "month" : "",
    allRead.missing ? "all" : "",
  ].filter(Boolean);
  if (missing.length === 3) {
    return { day: d, month: m, today: null, month_sum: null, all: null, source: "empty", missing };
  }
  return {
    day: d, month: m,
    today: dayRead.missing ? null : summarize(dayRead.fields),
    month_sum: monthRead.missing ? null : summarize(monthRead.fields),
    all: allRead.missing ? null : summarize(allRead.fields),
    source: "firestore",
    missing,
  };
}
