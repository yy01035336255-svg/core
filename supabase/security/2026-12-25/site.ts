// Supabase Edge Function: بتقدّم الموقع المنشور كـ HTML حقيقي (مش نص)
// عشان اللينك يفتح صفحة شغالة على أي متصفح. الملفات في بَكِت sites.

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info, x-upsert",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Max-Age": "86400",
};

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") || "";
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";

async function sb(path: string, init: RequestInit = {}) {
  const response = await fetch(SUPABASE_URL + path, {
    ...init,
    headers: { apikey: SERVICE_KEY, Authorization: "Bearer " + SERVICE_KEY, "Content-Type": "application/json", ...(init.headers || {}) },
  });
  return { ok: response.ok, data: await response.json().catch(() => null) };
}

async function userId(req: Request) {
  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
  if (!token) return "";
  const who = await fetch(SUPABASE_URL + "/auth/v1/user", { headers: { apikey: SERVICE_KEY, Authorization: "Bearer " + token } });
  if (!who.ok) return "";
  const user = await who.json().catch(() => null);
  return (user && user.id) || "";
}

Deno.serve(async (req) => {
  const url = new URL(req.url);
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });

  // تسجيل موقع منشور: لازم جلسة صاحب الموقع، والعام اختيار صريح
  if (req.method === "POST") {
    const me = await userId(req);
    if (!me) return new Response("unauthorized", { status: 401, headers: CORS });
    const body = await req.json().catch(() => null);
    const path = String((body && body.name) || "").replace(/^\/+/, "");
    if (!path || path.indexOf(me + "/") !== 0) return new Response("bad_path", { status: 400, headers: CORS });
    if (path.indexOf("..") > -1) return new Response("bad_path", { status: 400, headers: CORS });
    const saved = await sb("/rest/v1/published_sites?on_conflict=path", {
      method: "POST",
      headers: { Prefer: "resolution=merge-duplicates,return=representation" },
      body: JSON.stringify({ path: path, user_id: me, is_public: body.is_public === true }),
    });
    if (!saved.ok) return new Response("save_failed", { status: 502, headers: CORS });
    return new Response(JSON.stringify({ ok: true, is_public: body.is_public === true }), {
      headers: { "Content-Type": "application/json", ...CORS },
    });
  }

  const name = (url.searchParams.get("name") || "").replace(/^\/+/, "");
  if (!name) return new Response("محتاج اسم الملف", { status: 400, headers: CORS });
  if (name.indexOf("..") > -1) return new Response("bad_path", { status: 400, headers: CORS });

  // الخصوصية: الموقع مش بيتقدّم غير لو صاحبه فتحه للعام أو طلبه بجلسته
  const record = await sb("/rest/v1/published_sites?path=eq." + encodeURIComponent(name) + "&select=user_id,is_public&limit=1");
  const row = Array.isArray(record.data) ? record.data[0] : null;
  if (!row) return new Response("الموقع مش منشور", { status: 404, headers: CORS });
  if (!row.is_public) {
    const me = await userId(req);
    if (!me || me !== row.user_id) return new Response("الموقع خاص", { status: 403, headers: CORS });
  }

  const file = await fetch(SUPABASE_URL + "/storage/v1/object/sites/" + name, {
    headers: { apikey: SERVICE_KEY, Authorization: "Bearer " + SERVICE_KEY },
  });
  if (!file.ok) return new Response("الموقع مش موجود", { status: 404, headers: CORS });

  const html = await file.text();
  return new Response(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "public, max-age=60",
      ...CORS,
    },
  });
});
