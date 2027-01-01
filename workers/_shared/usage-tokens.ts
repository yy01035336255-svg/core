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

async function readDocFields(env: any, coll: string, id: string): Promise<any | null> {
  try {
    const doc = await fsJson(env, "/" + coll + "/" + id, {});
    return (doc && doc.fields) || {};
  } catch (e) {
    return null;
  }
}

/* قراءة الملخص: ٣ قراءات بس (اليوم، الشهر، الإجمالي). */
export async function readUsageTokens(env: any, day?: string): Promise<{
  day: string;
  month: string;
  today: Summary | null;
  month_sum: Summary | null;
  all: Summary | null;
  source: string;
}> {
  const d = day && /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : dayKey();
  const m = d.slice(0, 7);
  const [todayFields, monthFields, allFields] = await Promise.all([
    readDocFields(env, DAILY, d),
    readDocFields(env, MONTHLY, m),
    readDocFields(env, TOTAL, "all"),
  ]);
  const read = [todayFields, monthFields, allFields].filter((x) => x !== null).length;
  return {
    day: d,
    month: m,
    today: todayFields ? summarize(todayFields) : null,
    month_sum: monthFields ? summarize(monthFields) : null,
    all: allFields ? summarize(allFields) : null,
    source: read === 3 ? "firestore" : read === 0 ? "unreadable" : "partial",
  };
}
