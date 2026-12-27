// Worker: قاعدة بيانات صغيرة — كل مستخدم يعمل جداوله بنفسه.
// منقول من النسخة المنشورة على Supabase (smalldb)، بنفس أشكال الطلبات والردود.
// POST { action: create_table | list_tables | delete_table | add_row | list_rows | delete_row | stats }
// كل الطلبات بجلسة المستخدم — مفيش أي وصول عام.

import { whoami } from "../_shared/auth.ts";
import type { FirebaseUser } from "../_shared/auth.ts";
import { listDocs, createDoc, deleteDoc, getDoc } from "../_shared/fsquery.ts";
import type { FirebaseEnv } from "../_shared/firebase.ts";

interface Env extends FirebaseEnv {
  OWNER_EMAIL?: string;
  WORKER_UID?: string;
  OWNER_APP_UID?: string;
}

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "Content-Type": "application/json; charset=utf-8" },
  });
}

/* معرّف المستخدم داخل البيانات: صفوف سوبابيز القديمة شايلة uid سوبابيز،
   فبنحافظ على نفس المعرّف عشان البيانات المتنقلة تفضل متصلة. */
function appUserId(env: Env, user: FirebaseUser): string {
  const owner = (env.OWNER_EMAIL || "").toLowerCase();
  if (owner && user.email === owner && env.OWNER_APP_UID) return env.OWNER_APP_UID;
  return user.uid;
}

const TYPES = ["text", "number", "date", "bool"];

function cleanName(value: unknown): string {
  return String(value || "").trim().slice(0, 60);
}

function cleanColumns(raw: unknown): Array<{ key: string; label: string; type: string }> {
  const list = Array.isArray(raw) ? raw : [];
  const columns: Array<{ key: string; label: string; type: string }> = [];
  for (const item of list.slice(0, 12)) {
    const source = (item || {}) as Record<string, unknown>;
    const label = cleanName(source.label || source.key);
    if (!label) continue;
    const key = cleanName(source.key || label).replace(/\s+/g, "_").toLowerCase() || ("col" + (columns.length + 1));
    const type = TYPES.includes(String(source.type)) ? String(source.type) : "text";
    columns.push({ key, label, type });
  }
  return columns;
}

function cleanData(columns: Array<{ key: string; type: string }>, raw: unknown): Record<string, unknown> {
  const source = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const data: Record<string, unknown> = {};
  for (const column of columns) {
    const value = source[column.key];
    if (column.type === "number") {
      const num = Number(String(value ?? "").replace(/[^\d.-]/g, ""));
      data[column.key] = String(value ?? "").trim() === "" || Number.isNaN(num) ? null : num;
    } else if (column.type === "bool") {
      data[column.key] = value === true || value === "true" || value === "1";
    } else {
      data[column.key] = String(value ?? "").slice(0, 2000);
    }
  }
  return data;
}

async function ownedTable(env: Env, tableId: string, userId: string): Promise<Record<string, any> | null> {
  const row = await getDoc(env, "user_tables", tableId);
  if (!row) return null;
  return row.user_id === userId ? row : null;
}

export async function smalldb(req: Request, env: Env): Promise<Response> {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  let body: Record<string, unknown> = {};
  try { body = await req.json() as Record<string, unknown>; } catch { body = {}; }

  const user = await whoami(req, env.FIREBASE_PROJECT_ID, { email: env.OWNER_EMAIL, uid: env.WORKER_UID });
  if (!user) return json({ error: "sign_in_required" }, 401);
  const me = appUserId(env, user);
  const action = String(body.action || "");

  if (action === "create_table") {
    const name = cleanName(body.name);
    const columns = cleanColumns(body.columns);
    if (!name) return json({ error: "missing_name" }, 400);
    if (!columns.length) return json({ error: "missing_columns" }, 400);
    const row = await createDoc(env, "user_tables", {
      user_id: me, name, columns, created_at: new Date().toISOString(),
    });
    return json({ ok: true, table: row }, 201);
  }

  if (action === "list_tables") {
    const tables = await listDocs(env, "user_tables", { where: { user_id: me }, order: { field: "created_at", desc: true }, limit: 40 });
    const rows = await listDocs(env, "user_rows", { max: 2000 });
    const byTable: Record<string, number> = {};
    rows.forEach((row) => { const k = String(row.table_id); byTable[k] = (byTable[k] || 0) + 1; });
    const list = tables.map((t) => ({ ...t, row_count: byTable[String(t.id)] || 0 }));
    return json({ ok: true, tables: list });
  }

  if (action === "delete_table") {
    const id = String(body.id || "");
    if (!id) return json({ error: "missing_id" }, 400);
    const table = await ownedTable(env, id, me);
    if (!table) return json({ error: "not_found" }, 404);
    const rows = await listDocs(env, "user_rows", { where: { table_id: id }, max: 5000 });
    for (const row of rows) if (row.id) await deleteDoc(env, "user_rows", String(row.id));
    await deleteDoc(env, "user_tables", id);
    return json({ ok: true, deleted: id });
  }

  if (action === "add_row") {
    const tableId = String(body.table_id || "");
    const table = await ownedTable(env, tableId, me);
    if (!table) return json({ error: "not_found" }, 404);
    const data = cleanData((table.columns || []) as Array<{ key: string; type: string }>, body.data);
    const row = await createDoc(env, "user_rows", {
      table_id: tableId, user_id: me, data, created_at: new Date().toISOString(),
    });
    return json({ ok: true, row }, 201);
  }

  if (action === "list_rows") {
    const tableId = String(body.table_id || "");
    const table = await ownedTable(env, tableId, me);
    if (!table) return json({ error: "not_found" }, 404);
    const limit = Math.min(Number(body.limit) || 200, 500);
    const rows = await listDocs(env, "user_rows", { where: { table_id: tableId }, order: { field: "created_at", desc: true }, limit });
    return json({ ok: true, rows });
  }

  if (action === "delete_row") {
    const id = String(body.id || "");
    const tableId = String(body.table_id || "");
    const table = await ownedTable(env, tableId, me);
    if (!table) return json({ error: "not_found" }, 404);
    const row = await getDoc(env, "user_rows", id);
    if (!row || row.table_id !== tableId) return json({ error: "not_found" }, 404);
    await deleteDoc(env, "user_rows", id);
    return json({ ok: true, deleted: id });
  }

  if (action === "stats") {
    const tableId = String(body.table_id || "");
    const table = await ownedTable(env, tableId, me);
    if (!table) return json({ error: "not_found" }, 404);
    const rows = await listDocs(env, "user_rows", { where: { table_id: tableId }, max: 5000 });
    const columns = (table.columns || []) as Array<{ key: string; type: string }>;
    const stats: Record<string, unknown> = { count: rows.length, columns: {} };
    for (const col of columns) {
      const values = rows.map((r) => (r.data || {})[col.key]).filter((v) => v !== null && v !== undefined && v !== "");
      if (col.type === "number") {
        const nums = values.map(Number).filter((n) => !Number.isNaN(n));
        const sum = nums.reduce((a, b) => a + b, 0);
        (stats.columns as Record<string, unknown>)[col.key] = {
          count: nums.length, sum, avg: nums.length ? Math.round((sum / nums.length) * 100) / 100 : 0,
          min: nums.length ? Math.min(...nums) : null, max: nums.length ? Math.max(...nums) : null,
        };
      } else if (col.type === "bool") {
        (stats.columns as Record<string, unknown>)[col.key] = { count: values.length, true: values.filter((v) => v === true).length };
      } else {
        const freq: Record<string, number> = {};
        values.forEach((v) => { const k = String(v).slice(0, 60); freq[k] = (freq[k] || 0) + 1; });
        const top = Object.entries(freq).sort((a, b) => b[1] - a[1]).slice(0, 5);
        (stats.columns as Record<string, unknown>)[col.key] = { count: values.length, top };
      }
    }
    return json({ ok: true, stats });
  }

  return json({ error: "unknown_action" }, 400);
}
