// Worker: mini API — كل مستخدم يعمل API صغير ويستقبل صفوف.
// منقول من النسخة المنشورة على Supabase (mini-api)، بنفس أشكال الطلبات والردود.
// GET  ?mine=1            قائمة الـAPIs بتاعتي + عدد الصفوف
// GET  ?slug=xxx          قراءة صفوف API (لو is_public أو بجلسة صاحبه)
// POST { action: create | visibility | delete }  أو { slug, payload } لإضافة صف

import { whoami } from "../_shared/auth.ts";
import type { FirebaseUser } from "../_shared/auth.ts";
import { listDocs, createDoc, patchDoc, deleteDoc } from "../_shared/fsquery.ts";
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

function appUserId(env: Env, user: FirebaseUser): string {
  const owner = (env.OWNER_EMAIL || "").toLowerCase();
  if (owner && user.email === owner && env.OWNER_APP_UID) return env.OWNER_APP_UID;
  return user.uid;
}

function cleanSlug(value: unknown): string {
  return String(value || "").toLowerCase().replace(/[^a-z0-9-]/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
}

async function me(req: Request, env: Env): Promise<{ user: FirebaseUser; id: string } | null> {
  const user = await whoami(req, env.FIREBASE_PROJECT_ID, { email: env.OWNER_EMAIL, uid: env.WORKER_UID });
  if (!user) return null;
  return { user, id: appUserId(env, user) };
}

export async function miniApi(req: Request, env: Env): Promise<Response> {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  const url = new URL(req.url);

  if (req.method === "GET") {
    if (url.searchParams.get("mine")) {
      const who = await me(req, env);
      if (!who) return json({ error: "unauthorized" }, 401);
      const mine = await listDocs(env, "mini_apis", { where: { user_id: who.id }, order: { field: "created_at", desc: true } });
      const withCounts = [];
      for (const api of mine) {
        const rows = await listDocs(env, "mini_api_rows", { where: { api_id: api.id }, max: 1000 });
        withCounts.push({ id: api.id, slug: api.slug, title: api.title, created_at: api.created_at, rows: rows.length });
      }
      return json({ apis: withCounts });
    }

    const slug = cleanSlug(url.searchParams.get("slug"));
    if (!slug) return json({ error: "missing_slug" }, 400);
    const found = (await listDocs(env, "mini_apis", { where: { slug }, limit: 1 }))[0] || null;
    if (!found) return json({ error: "not_found", slug }, 404);
    if (!found.is_public) {
      const who = await me(req, env);
      if (!who || who.id !== found.user_id) return json({ error: "private", slug }, 403);
    }
    const rows = await listDocs(env, "mini_api_rows", { where: { api_id: found.id }, order: { field: "created_at", desc: true }, limit: 200 });
    return json({
      api: { slug, title: found.title, created_at: found.created_at },
      count: rows.length,
      rows: rows.map((r) => ({ id: r.id, payload: r.payload, created_at: r.created_at })),
    });
  }

  if (req.method !== "POST") return json({ error: "method" }, 405);

  const who = await me(req, env);
  if (!who) return json({ error: "unauthorized" }, 401);
  let body: Record<string, any> | null = null;
  try { body = await req.json() as Record<string, any>; } catch { body = null; }
  if (!body) return json({ error: "bad_body" }, 400);

  if (body.action === "create") {
    const slug = cleanSlug(body.slug);
    const title = String(body.title || "").trim().slice(0, 80);
    if (!slug || slug.length < 3) return json({ error: "slug_short" }, 400);
    if (!title) return json({ error: "title_missing" }, 400);
    const exists = await listDocs(env, "mini_apis", { where: { slug }, limit: 1 });
    if (exists.length) return json({ error: "slug_taken", slug }, 409);
    const created = await createDoc(env, "mini_apis", {
      user_id: who.id, slug, title, is_public: body.is_public === true, created_at: new Date().toISOString(),
    });
    return json({ ok: true, api: created }, 201);
  }

  if (body.action === "visibility") {
    const slug = cleanSlug(body.slug);
    if (!slug) return json({ error: "missing_slug" }, 400);
    const mine = (await listDocs(env, "mini_apis", { where: { slug, user_id: who.id }, limit: 1 }))[0] || null;
    if (!mine) return json({ error: "not_found" }, 404);
    await patchDoc(env, "mini_apis", String(mine.id), { is_public: body.is_public === true });
    return json({ ok: true, slug, is_public: body.is_public === true });
  }

  if (body.action === "delete") {
    const slug = cleanSlug(body.slug);
    if (!slug) return json({ error: "missing_slug" }, 400);
    const mine = (await listDocs(env, "mini_apis", { where: { slug, user_id: who.id }, limit: 1 }))[0] || null;
    if (!mine) return json({ error: "not_found" }, 404);
    const rows = await listDocs(env, "mini_api_rows", { where: { api_id: mine.id }, max: 5000 });
    for (const row of rows) if (row.id) await deleteDoc(env, "mini_api_rows", String(row.id));
    await deleteDoc(env, "mini_apis", String(mine.id));
    return json({ ok: true, deleted: slug });
  }

  const slug = cleanSlug(body.slug);
  if (!slug) return json({ error: "missing_slug" }, 400);
  const mine = (await listDocs(env, "mini_apis", { where: { slug, user_id: who.id }, limit: 1 }))[0] || null;
  if (!mine) return json({ error: "not_found" }, 404);
  const payload = body.payload && typeof body.payload === "object" ? body.payload : {};
  const row = await createDoc(env, "mini_api_rows", { api_id: mine.id, payload, created_at: new Date().toISOString() });
  return json({ ok: true, row }, 201);
}
