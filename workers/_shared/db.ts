// استعلامات Firestore جاهزة للـworkers — مسجّلة على معرّف واحد (user_id) في الغالب.
import { fsJson, docToRow } from "./firebase.ts";
import type { FirebaseEnv } from "./firebase.ts";

export function nowISO(): string {
  return new Date().toISOString();
}

export function toValue(v: unknown): Record<string, unknown> {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === "boolean") return { booleanValue: v };
  if (typeof v === "number") return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === "string") return { stringValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(toValue) } };
  if (typeof v === "object") {
    const fields: Record<string, unknown> = {};
    for (const k of Object.keys(v as Record<string, unknown>)) fields[k] = toValue((v as any)[k]);
    return { mapValue: { fields } };
  }
  return { stringValue: String(v) };
}

export interface QueryOpts { limit?: number }

/** مستندات collection اللي فيها field = value. الترتيب والتصفية الزيادة في الذاكرة. */
export async function queryEq(
  env: FirebaseEnv,
  coll: string,
  field: string,
  value: unknown,
  opts: QueryOpts = {},
): Promise<Record<string, any>[]> {
  const limit = Math.max(1, Math.min(Number(opts.limit || 300), 3000));
  const body = {
    structuredQuery: {
      from: [{ collectionId: coll }],
      where: { fieldFilter: { field: { fieldPath: field }, op: "EQUAL", value: toValue(value) } },
      limit,
    },
  };
  const res = await fsJson(env, ":runQuery", { method: "POST", body: JSON.stringify(body) });
  const rows: Record<string, any>[] = [];
  for (const item of (Array.isArray(res) ? res : [])) {
    if (item && item.document) rows.push(docToRow(item.document));
  }
  return rows;
}

/* استعلام array-contains: حقل واحد بس، فمش محتاج فهرس مركّب.
   بيستخدمه فحص المستشار عشان يسأل عن المستندات المستحقة في الدقيقة دي. */
export async function queryArrayContains(
  env: FirebaseEnv,
  coll: string,
  field: string,
  value: unknown,
  opts: QueryOpts = {},
): Promise<Record<string, any>[]> {
  const limit = Math.max(1, Math.min(Number(opts.limit || 300), 3000));
  const body = {
    structuredQuery: {
      from: [{ collectionId: coll }],
      where: { fieldFilter: { field: { fieldPath: field }, op: "ARRAY_CONTAINS", value: toValue(value) } },
      limit,
    },
  };
  const res = await fsJson(env, ":runQuery", { method: "POST", body: JSON.stringify(body) });
  const rows: Record<string, any>[] = [];
  for (const item of (Array.isArray(res) ? res : [])) {
    if (item && item.document) rows.push(docToRow(item.document));
  }
  return rows;
}

/* استعلام نطاق على حقل واحد (<=): مفيش فهرس مركّب، وفايربيس بيرجّع المستحق بس
   بدل ما نقرا المجموعة كلها. بيستخدمه الـtick بتاع الجدولة على next_run. */
export async function queryFieldLte(
  env: FirebaseEnv,
  coll: string,
  field: string,
  value: unknown,
  opts: QueryOpts = {},
): Promise<Record<string, any>[]> {
  const limit = Math.max(1, Math.min(Number(opts.limit || 300), 3000));
  const body = {
    structuredQuery: {
      from: [{ collectionId: coll }],
      where: { fieldFilter: { field: { fieldPath: field }, op: "LESS_THAN_OR_EQUAL", value: toValue(value) } },
      limit,
    },
  };
  const res = await fsJson(env, ":runQuery", { method: "POST", body: JSON.stringify(body) });
  const rows: Record<string, any>[] = [];
  for (const item of (Array.isArray(res) ? res : [])) {
    if (item && item.document) rows.push(docToRow(item.document));
  }
  return rows;
}

/* استعلام نطاق على حقل واحد (>=): بوابة رخيصة قبل أي مسح كبير —
   «فيه جديد أصلًا؟» بدل ما نقرا كل المجموعة كل شوية. */
export async function queryFieldGte(
  env: FirebaseEnv,
  coll: string,
  field: string,
  value: unknown,
  opts: QueryOpts = {},
): Promise<Record<string, any>[]> {
  const limit = Math.max(1, Math.min(Number(opts.limit || 300), 3000));
  const body = {
    structuredQuery: {
      from: [{ collectionId: coll }],
      where: { fieldFilter: { field: { fieldPath: field }, op: "GREATER_THAN_OR_EQUAL", value: toValue(value) } },
      limit,
    },
  };
  const res = await fsJson(env, ":runQuery", { method: "POST", body: JSON.stringify(body) });
  const rows: Record<string, any>[] = [];
  for (const item of (Array.isArray(res) ? res : [])) {
    if (item && item.document) rows.push(docToRow(item.document));
  }
  return rows;
}

export function sortBy(rows: Record<string, any>[], field: string, desc = true): Record<string, any>[] {
  return rows.slice().sort((a, b) => {
    const av = a[field], bv = b[field];
    if (av === bv) return 0;
    if (av == null) return 1;
    if (bv == null) return -1;
    return (av > bv ? 1 : -1) * (desc ? -1 : 1);
  });
}

export function newestAt(rows: Record<string, any>[], field: string): string | null {
  let latest: string | null = null;
  for (const row of rows) {
    const value = String(row[field] || "");
    if (value && (!latest || value > latest)) latest = value;
  }
  return latest;
}

/** كتابة مستند بمعرّف محدد (إنشاء أو استبدال كامل) */
export async function putDoc(env: FirebaseEnv, coll: string, id: string, row: Record<string, unknown>): Promise<void> {
  await fsJson(env, "/" + coll + "/" + encodeURIComponent(id), {
    method: "PATCH",
    body: JSON.stringify({ fields: toValue(row) && Object.keys(row).length ? Object.fromEntries(Object.keys(row).map((k) => [k, toValue(row[k])])) : {} }),
  });
}

/** تحديث حقول محددة بس من غير مسح باقي المستند — كتابة واحدة */
export async function patchFields(env: FirebaseEnv, coll: string, id: string, fields: Record<string, unknown>): Promise<void> {
  const paths = Object.keys(fields);
  if (!paths.length) return;
  const mask = paths.map((p) => "updateMask.fieldPaths=" + encodeURIComponent(p)).join("&");
  const body: Record<string, unknown> = { fields: {} };
  for (const p of paths) (body.fields as Record<string, unknown>)[p] = toValue(fields[p]);
  await fsJson(env, "/" + coll + "/" + encodeURIComponent(id) + "?" + mask, { method: "PATCH", body: JSON.stringify(body) });
}

/** معرّف مستند آمن من نص (بدون / أو رموز ممنوعة) */
export function docIdOf(value: string): string {
  const clean = String(value || "").trim().replace(/[/\\#?%*:|"<>]/g, "_");
  return clean.slice(0, 400) || "doc";
}
