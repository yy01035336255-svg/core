// مولّد API — كل API ليها لينك ثابت بيرجّع JSON. القراءة عامة لو صاحبها فتحها،
// والكتابة بجلسة صاحبها بس. مفيش مفاتيح ولا أسرار في الردود.

import { json, preflight, readJson } from "../_shared/http.ts";
import { createDoc, patchDoc, deleteDoc } from "../_shared/fsquery.ts";
import { queryEq, sortBy, nowISO } from "../_shared/db.ts";

export interface ApiCtx { uid: string; ip: string }

function cleanSlug(value: unknown): string {
  return String(value || "").toLowerCase().replace(/[^a-z0-9-]/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
}

export default async function miniApi(req: Request, env: any, ctx: ApiCtx): Promise<Response> {
  if (req.method === "OPTIONS") return preflight();
  const url = new URL(req.url);

  if (req.method === "GET") {
    if (url.searchParams.get("mine")) {
      if (!ctx.uid) return json({ error: "unauthorized" }, 401);
      const mine = sortBy(await queryEq(env, "mini_apis", "user_id", ctx.uid, { limit: 60 }), "created_at", true);
      const out: Array<Record<string, any>> = [];
      for (const api of mine) {
        const rows = await queryEq(env, "mini_api_rows", "api_id", String(api.id || ""), { limit: 1000 });
        out.push({ id: api.id, slug: api.slug, title: api.title, created_at: api.created_at, is_public: api.is_public === true, rows: rows.length });
      }
      return json({ apis: out });
    }

    const slug = cleanSlug(url.searchParams.get("slug"));
    if (!slug) return json({ error: "missing_slug" }, 400);
    const found = (await queryEq(env, "mini_apis", "slug", slug, { limit: 1 }))[0];
    if (!found) return json({ error: "not_found", slug }, 404);
    const isPublic = found.is_public === true;
    if (!isPublic && (!ctx.uid || ctx.uid !== String(found.user_id || ""))) return json({ error: "private", slug }, 403);
    const rows = sortBy(await queryEq(env, "mini_api_rows", "api_id", String(found.id || ""), { limit: 200 }), "created_at", true);
    return json({
      api: { slug, title: found.title, created_at: found.created_at },
      count: rows.length,
      rows: rows.slice(0, 200).map((row) => ({ id: row.id, payload: row.payload || {}, created_at: row.created_at })),
    });
  }

  if (req.method !== "POST") return json({ error: "method" }, 405);
  if (!ctx.uid) return json({ error: "unauthorized" }, 401);

  const body = await readJson(req);

  if (body.action === "create") {
    const slug = cleanSlug(body.slug);
    const title = String(body.title || "").trim().slice(0, 80);
    if (!slug || slug.length < 3) return json({ error: "slug_short" }, 400);
    if (!title) return json({ error: "title_missing" }, 400);
    if ((await queryEq(env, "mini_apis", "slug", slug, { limit: 1 })).length) return json({ error: "slug_taken", slug }, 409);
    const mine = await queryEq(env, "mini_apis", "user_id", ctx.uid, { limit: 60 });
    if (mine.length >= 30) return json({ error: "too_many", limit: 30 }, 400);
    const row = await createDoc(env, "mini_apis", { user_id: ctx.uid, slug, title, is_public: body.is_public === true, created_at: nowISO() });
    return json({ ok: true, api: row }, 201);
  }

  if (body.action === "visibility" || body.action === "delete") {
    const slug = cleanSlug(body.slug);
    if (!slug) return json({ error: "missing_slug" }, 400);
    const mine = (await queryEq(env, "mini_apis", "user_id", ctx.uid, { limit: 60 })).filter((row) => String(row.slug) === slug);
    const found = mine[0];
    if (!found) return json({ error: "not_found" }, 404);
    if (body.action === "delete") {
      for (const row of await queryEq(env, "mini_api_rows", "api_id", String(found.id || ""), { limit: 1000 })) {
        await deleteDoc(env, "mini_api_rows", String(row.id));
      }
      await deleteDoc(env, "mini_apis", String(found.id));
      return json({ ok: true, deleted: slug });
    }
    await patchDoc(env, "mini_apis", String(found.id), { is_public: body.is_public === true });
    return json({ ok: true, slug, is_public: body.is_public === true });
  }

  const slug = cleanSlug(body.slug);
  if (!slug) return json({ error: "missing_slug" }, 400);
  const mine = (await queryEq(env, "mini_apis", "user_id", ctx.uid, { limit: 60 })).filter((row) => String(row.slug) === slug);
  const found = mine[0];
  if (!found) return json({ error: "not_found" }, 404);
  const payload = body.payload && typeof body.payload === "object" ? body.payload : {};
  const rows = await queryEq(env, "mini_api_rows", "api_id", String(found.id || ""), { limit: 1000 });
  if (rows.length >= 2000) return json({ error: "rows_limit", limit: 2000 }, 400);
  const row = await createDoc(env, "mini_api_rows", { api_id: String(found.id || ""), payload, created_at: nowISO() });
  return json({ ok: true, row }, 201);
}
