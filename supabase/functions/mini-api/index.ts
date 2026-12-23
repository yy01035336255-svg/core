// Supabase Edge Function: API صغيرة جاهزة لكل مستخدم.
// GET  ?slug=xxx          → قراءة عامة (اسم الـ API وصفوفه)
// GET  ?mine=1 + توكن     → قائمة APIs بتاعت صاحب التوكن
// POST {action:"create"}  → إنشاء API جديد (بالتوكن)
// POST {slug, payload}    → إضافة صف (بالتوكن، صاحب الـ API بس)

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") || "";
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json; charset=utf-8" } });
}

async function sb(path: string, init: RequestInit = {}) {
  const response = await fetch(SUPABASE_URL + path, {
    ...init,
    headers: {
      apikey: SERVICE_KEY,
      Authorization: "Bearer " + SERVICE_KEY,
      "Content-Type": "application/json",
      ...(init.headers || {}),
    },
  });
  const data = await response.json().catch(() => null);
  return { ok: response.ok, status: response.status, data };
}

async function whoami(req: Request) {
  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
  if (!token) return null;
  const response = await fetch(SUPABASE_URL + "/auth/v1/user", {
    headers: { apikey: SERVICE_KEY, Authorization: "Bearer " + token },
  });
  if (!response.ok) return null;
  const user = await response.json().catch(() => null);
  return user && user.id ? user : null;
}

function cleanSlug(value: unknown) {
  return String(value || "").toLowerCase().replace(/[^a-z0-9-]/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  const url = new URL(req.url);

  if (req.method === "GET") {
    if (url.searchParams.get("mine")) {
      const me = await whoami(req);
      if (!me) return json({ error: "unauthorized" }, 401);
      const mine = await sb("/rest/v1/mini_apis?user_id=eq." + me.id + "&select=id,slug,title,created_at&order=created_at.desc");
      const list = Array.isArray(mine.data) ? mine.data : [];
      const withCounts = [];
      for (const api of list) {
        const rows = await sb("/rest/v1/mini_api_rows?api_id=eq." + api.id + "&select=id&limit=1000");
        withCounts.push({ ...api, rows: Array.isArray(rows.data) ? rows.data.length : 0 });
      }
      return json({ apis: withCounts });
    }

    const slug = cleanSlug(url.searchParams.get("slug"));
    if (!slug) return json({ error: "missing_slug" }, 400);
    const api = await sb("/rest/v1/mini_apis?slug=eq." + encodeURIComponent(slug) + "&select=id,title,created_at,user_id,is_public&limit=1");
    const found = Array.isArray(api.data) ? api.data[0] : null;
    if (!found) return json({ error: "not_found", slug }, 404);
    // القراءة للمالك بجلسته، أو للعام لو صاحبها فتحها بنفسه
    if (!found.is_public) {
      const me = await whoami(req);
      if (!me || me.id !== found.user_id) return json({ error: "private", slug }, 403);
    }
    const rows = await sb("/rest/v1/mini_api_rows?api_id=eq." + found.id + "&select=id,payload,created_at&order=created_at.desc&limit=200");
    return json({
      api: { slug, title: found.title, created_at: found.created_at },
      count: Array.isArray(rows.data) ? rows.data.length : 0,
      rows: rows.data || [],
    });
  }

  if (req.method !== "POST") return json({ error: "method" }, 405);

  const me = await whoami(req);
  if (!me) return json({ error: "unauthorized" }, 401);
  const body = await req.json().catch(() => null);
  if (!body) return json({ error: "bad_body" }, 400);

  if (body.action === "create") {
    const slug = cleanSlug(body.slug);
    const title = String(body.title || "").trim().slice(0, 80);
    if (!slug || slug.length < 3) return json({ error: "slug_short" }, 400);
    if (!title) return json({ error: "title_missing" }, 400);
    const exists = await sb("/rest/v1/mini_apis?slug=eq." + encodeURIComponent(slug) + "&select=id&limit=1");
    if (Array.isArray(exists.data) && exists.data.length) return json({ error: "slug_taken", slug }, 409);
    const created = await sb("/rest/v1/mini_apis", {
      method: "POST",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({ user_id: me.id, slug, title, is_public: body.is_public === true }),
    });
    if (!created.ok) return json({ error: "create_failed", detail: created.data }, 502);
    return json({ ok: true, api: Array.isArray(created.data) ? created.data[0] : created.data }, 201);
  }

  if (body.action === "visibility") {
    const slug = cleanSlug(body.slug);
    if (!slug) return json({ error: "missing_slug" }, 400);
    const updated = await sb("/rest/v1/mini_apis?slug=eq." + encodeURIComponent(slug) + "&user_id=eq." + me.id, {
      method: "PATCH",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({ is_public: body.is_public === true }),
    });
    if (!updated.ok) return json({ error: "update_failed" }, 502);
    return json({ ok: true, slug, is_public: body.is_public === true });
  }

  if (body.action === "delete") {
    const slug = cleanSlug(body.slug);
    if (!slug) return json({ error: "missing_slug" }, 400);
    const removed = await sb("/rest/v1/mini_apis?slug=eq." + encodeURIComponent(slug) + "&user_id=eq." + me.id, { method: "DELETE" });
    if (!removed.ok) return json({ error: "delete_failed" }, 502);
    return json({ ok: true, deleted: slug });
  }

  const slug = cleanSlug(body.slug);
  if (!slug) return json({ error: "missing_slug" }, 400);
  const api = await sb("/rest/v1/mini_apis?slug=eq." + encodeURIComponent(slug) + "&user_id=eq." + me.id + "&select=id&limit=1");
  const found = Array.isArray(api.data) ? api.data[0] : null;
  if (!found) return json({ error: "not_found" }, 404);
  const inserted = await sb("/rest/v1/mini_api_rows", {
    method: "POST",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify({ api_id: found.id, payload: body.payload && typeof body.payload === "object" ? body.payload : {} }),
  });
  if (!inserted.ok) return json({ error: "insert_failed", detail: inserted.data }, 502);
  return json({ ok: true, row: Array.isArray(inserted.data) ? inserted.data[0] : inserted.data }, 201);
});
