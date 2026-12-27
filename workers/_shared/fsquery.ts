// استعلامات Firestore بسيطة للـWorkers — نفس أشكال PostgREST اللي الكود القديم كان بيستخدم.
// البيانات صغيرة (أقل من ألف مستند)، فبنفلتر في الذاكرة بدل ما نبني structured query معقّدة.

import { fsJson, docToRow } from "./firebase.ts";
import type { FirebaseEnv } from "./firebase.ts";

export interface ListOpts {
  where?: Record<string, unknown>;
  order?: { field: string; desc?: boolean };
  limit?: number;
  max?: number;
}

/* بيجيب مستندات collection (مع pagination) ويفلتر ويرتّب ويحدّ */
export async function listDocs(env: FirebaseEnv, coll: string, opts: ListOpts = {}): Promise<Record<string, any>[]> {
  const max = opts.max || 5000;
  const out: Record<string, any>[] = [];
  let token: string | undefined;
  do {
    const q = "/" + coll + "?pageSize=300" + (token ? "&pageToken=" + encodeURIComponent(token) : "");
    const data = await fsJson(env, q);
    for (const doc of data.documents || []) out.push(docToRow(doc));
    token = data.nextPageToken;
  } while (token && out.length < max);

  let rows = out;
  if (opts.where) {
    const keys = Object.keys(opts.where);
    rows = rows.filter((row) => keys.every((k) => row[k] === opts.where![k]));
  }
  if (opts.order) {
    const { field, desc } = opts.order;
    rows = rows.slice().sort((a, b) => {
      const av = a[field], bv = b[field];
      if (av === bv) return 0;
      if (av == null) return 1;
      if (bv == null) return -1;
      return (av > bv ? 1 : -1) * (desc ? -1 : 1);
    });
  }
  if (opts.limit) rows = rows.slice(0, opts.limit);
  return rows;
}

function toValue(v: unknown): Record<string, unknown> {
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

export function toFields(row: Record<string, unknown>): Record<string, unknown> {
  const fields: Record<string, unknown> = {};
  for (const k of Object.keys(row)) if (row[k] !== undefined) fields[k] = toValue(row[k]);
  return fields;
}

/* إنشاء مستند بمعرّف تلقائي */
export async function createDoc(env: FirebaseEnv, coll: string, row: Record<string, unknown>): Promise<Record<string, any>> {
  const res = await fsJson(env, "/" + coll, { method: "POST", body: JSON.stringify({ fields: toFields(row) }) });
  return docToRow(res);
}

/* تعديل جزئي */
export async function patchDoc(env: FirebaseEnv, coll: string, id: string, row: Record<string, unknown>): Promise<void> {
  const mask = Object.keys(row).map((k) => "updateMask.fieldPaths=" + encodeURIComponent(k)).join("&");
  await fsJson(env, "/" + coll + "/" + encodeURIComponent(id) + "?" + mask, {
    method: "PATCH",
    body: JSON.stringify({ fields: toFields(row) }),
  });
}

export async function deleteDoc(env: FirebaseEnv, coll: string, id: string): Promise<void> {
  await fsJson(env, "/" + coll + "/" + encodeURIComponent(id), { method: "DELETE" });
}

export async function getDoc(env: FirebaseEnv, coll: string, id: string): Promise<Record<string, any> | null> {
  try {
    return docToRow(await fsJson(env, "/" + coll + "/" + encodeURIComponent(id)));
  } catch {
    return null;
  }
}
