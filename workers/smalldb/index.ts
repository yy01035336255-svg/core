// قاعدة بياناتي — المستخدم بيعمل جداوله وصفوفه، وكل حاجة مربوطة بمعرّفه.
// مفيش أي وصول عام هنا: كل عملية بتتأكد إن الجدول بتاع صاحبه الأول.

import { json, preflight, readJson } from "../_shared/http.ts";
import { createDoc, patchDoc, deleteDoc } from "../_shared/fsquery.ts";
import { queryEq, sortBy, nowISO } from "../_shared/db.ts";

const TYPES = ["text", "number", "date", "bool"];

export interface DbCtx { uid: string; ip: string }

function cleanColumns(raw: unknown): Array<{ key: string; label: string; type: string }> {
  const list = Array.isArray(raw) ? raw : [];
  const columns: Array<{ key: string; label: string; type: string }> = [];
  for (const item of list.slice(0, 12)) {
    const source = (item || {}) as Record<string, any>;
    const label = String(source.label || source.key || "").trim().slice(0, 60);
    if (!label) continue;
    const type = TYPES.indexOf(String(source.type)) !== -1 ? String(source.type) : "text";
    const key = String(source.key || label).replace(/\s+/g, "_").toLowerCase().slice(0, 40);
    if (columns.some((c) => c.key === key)) continue;
    columns.push({ key, label, type });
  }
  return columns;
}

function cleanRow(columns: Array<{ key: string; type: string }>, raw: unknown): Record<string, any> {
  const source = (raw && typeof raw === "object") ? raw as Record<string, any> : {};
  const data: Record<string, any> = {};
  for (const column of columns) {
    const value = source[column.key];
    if (column.type === "number") {
      const num = Number(value);
      data[column.key] = value === "" || value === null || value === undefined || Number.isNaN(num) ? null : num;
    } else if (column.type === "bool") {
      data[column.key] = value === true || value === "true" || value === "on" || value === 1;
    } else {
      data[column.key] = String(value ?? "").slice(0, 2000);
    }
  }
  return data;
}

export default async function smalldb(req: Request, env: any, ctx: DbCtx): Promise<Response> {
  if (req.method === "OPTIONS") return preflight();
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  if (!ctx.uid) return json({ error: "sign_in_required" }, 401);

  const body = await readJson(req);
  const action = String(body.action || "");
  const tables = await queryEq(env, "user_tables", "user_id", ctx.uid, { limit: 60 });

  if (action === "list_tables") {
    const list: Array<Record<string, any>> = [];
    for (const table of sortBy(tables, "created_at", true)) {
      const rows = await queryEq(env, "user_rows", "table_id", String(table.id || ""), { limit: 1000 });
      list.push({ ...table, row_count: rows.length });
    }
    return json({ ok: true, tables: list });
  }

  if (action === "create_table") {
    const name = String(body.name || "").trim().slice(0, 60);
    const columns = cleanColumns(body.columns);
    if (!name) return json({ error: "missing_name" }, 400);
    if (!columns.length) return json({ error: "missing_columns" }, 400);
    if (tables.length >= 30) return json({ error: "too_many", limit: 30 }, 400);
    const row = await createDoc(env, "user_tables", { user_id: ctx.uid, name, columns, created_at: nowISO() });
    return json({ ok: true, table: { ...row, row_count: 0 } }, 201);
  }

  if (action === "delete_table") {
    const id = String(body.id || "").slice(0, 200);
    if (!id) return json({ error: "missing_id" }, 400);
    const table = tables.filter((row) => String(row.id) === id)[0];
    if (!table) return json({ error: "not_found" }, 404);
    for (const row of await queryEq(env, "user_rows", "table_id", id, { limit: 1000 })) {
      await deleteDoc(env, "user_rows", String(row.id));
    }
    await deleteDoc(env, "user_tables", id);
    return json({ ok: true, deleted: id });
  }

  const tableId = String(body.table_id || "").slice(0, 200);
  const table = tables.filter((row) => String(row.id) === tableId)[0];

  if (action === "add_row") {
    if (!table) return json({ error: "not_found" }, 404);
    const columns = Array.isArray(table.columns) ? table.columns : [];
    const data = cleanRow(columns, body.data);
    const row = await createDoc(env, "user_rows", { table_id: tableId, data, created_at: nowISO() });
    return json({ ok: true, row }, 201);
  }

  if (action === "list_rows") {
    if (!table) return json({ error: "not_found" }, 404);
    const rows = sortBy(await queryEq(env, "user_rows", "table_id", tableId, { limit: 500 }), "created_at", false);
    return json({ ok: true, rows });
  }

  if (action === "delete_row") {
    const id = String(body.id || "").slice(0, 200);
    if (!id || !table) return json({ error: "not_found" }, 404);
    const rows = await queryEq(env, "user_rows", "table_id", tableId, { limit: 500 });
    if (!rows.some((row) => String(row.id) === id)) return json({ error: "not_found" }, 404);
    await deleteDoc(env, "user_rows", id);
    return json({ ok: true, deleted: id });
  }

  if (action === "stats") {
    if (!table) return json({ error: "not_found" }, 404);
    const columns = Array.isArray(table.columns) ? table.columns : [];
    const rows = await queryEq(env, "user_rows", "table_id", tableId, { limit: 500 });
    const numeric: Record<string, { sum: number }> = {};
    for (const column of columns) {
      if (column.type !== "number") continue;
      let sum = 0;
      for (const row of rows) {
        const value = Number(row.data && row.data[column.key]);
        if (Number.isFinite(value)) sum += value;
      }
      numeric[column.label] = { sum };
    }
    return json({ ok: true, rows: rows.length, numeric });
  }

  return json({ error: "unknown_action" }, 400);
}
