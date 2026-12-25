// Supabase Edge Function: اقرا لينك — بترجّع عنوان الصفحة ونصها المنضّف.
// POST { action: "read", url }  (بجلسة المستخدم بس)
// مفيش تخزين: الصفحة بتتقري وترجع على طول.

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") || "";
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "Content-Type": "application/json; charset=utf-8" },
  });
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

function cleanUrl(value: unknown) {
  const raw = String(value || "").trim();
  if (!/^https?:\/\//i.test(raw) || raw.length > 500) return "";
  return raw;
}

function stripHtml(html: string) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<nav[\s\S]*?<\/nav>/gi, " ")
    .replace(/<header[\s\S]*?<\/header>/gi, " ")
    .replace(/<footer[\s\S]*?<\/footer>/gi, " ")
    .replace(/<\/(p|div|h[1-6]|li|br)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const user = await whoami(req);
  if (!user) return json({ error: "sign_in_required" }, 401);

  let body: Record<string, unknown> = {};
  try {
    body = await req.json();
  } catch {
    body = {};
  }

  const url = cleanUrl(body.url);
  if (!url) return json({ error: "bad_url" }, 400);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        "User-Agent": "core-readlink/1.0 (+dashboard)",
        "Accept": "text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.5",
      },
    });
    if (!response.ok) return json({ error: "fetch_failed", status: response.status }, 502);
    const type = response.headers.get("content-type") || "";
    const raw = await response.text();
    if (type.indexOf("text/html") === -1 && type.indexOf("text/plain") === -1) {
      return json({ error: "not_text", type: type }, 415);
    }
    const title = stripHtml((raw.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || "");
    const description = stripHtml((raw.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i) || [])[1] || "");
    const text = stripHtml(raw).slice(0, 12000);
    return json({ ok: true, url, title, description, text, length: text.length });
  } catch (error) {
    return json({ error: "fetch_failed", detail: String((error as Error).message || error).slice(0, 200) }, 502);
  } finally {
    clearTimeout(timer);
  }
});
