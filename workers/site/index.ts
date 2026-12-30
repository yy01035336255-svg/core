// نشر موقع: بيحفظ الـHTML في Firestore وبيرجّعه كصفحة حقيقية على لينك ثابت.
// POST {name, html}  → حفظ (بجلسة صاحب الموقع)
// POST {name, is_public} → تسجيل الموقع وعام/خاص
// GET  ?name=...     → الصفحة نفسها (خاص = بجلسة صاحبها بس)

import { json, html, text, preflight, readJson } from "../_shared/http.ts";
import { getDoc, patchDoc } from "../_shared/fsquery.ts";
import { putDoc, docIdOf, nowISO } from "../_shared/db.ts";

const MAX_HTML = 900_000;

export interface SiteCtx { uid: string; ip: string; user?: { uid?: string } | null }

function cleanName(raw: unknown): string {
  const name = String(raw || "").replace(/^\/+/, "").trim();
  if (!name || name.length > 200) return "";
  if (name.indexOf("..") > -1) return "";
  if (!/^[A-Za-z0-9._/-]+$/.test(name)) return "";
  return name;
}

export default async function site(req: Request, env: any, ctx: SiteCtx): Promise<Response> {
  if (req.method === "OPTIONS") return preflight();
  const url = new URL(req.url);

  if (req.method === "GET" || req.method === "HEAD") {
    const name = cleanName(url.searchParams.get("name"));
    if (!name) return text("محتاج اسم الملف", 400);
    const doc = await getDoc(env, "published_sites", docIdOf(name));
    if (!doc) return text("الموقع مش منشور", 404);
    const isPublic = doc.is_public === true;
    const owner = String(doc.user_id || "");
    if (!isPublic && (!ctx.uid || ctx.uid !== owner)) return text("الموقع خاص", 403);
    const body = String(doc.html || "");
    if (!body) return text("الموقع مش موجود", 404);
    return new Response(req.method === "HEAD" ? null : body, {
      status: 200,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": isPublic ? "public, max-age=60" : "private, no-store",
        /* الصفحة بتشتغل في أصل معزول (opaque origin): السكربتات بتشتغل، لكن
           الصفحة مش بتشوف localStorage ولا كوكيز أصل اللوحة، فتوكن الجلسة
           (core.sb.session) مايتقراش من صفحة منشورة. */
        "Content-Security-Policy": "sandbox allow-scripts allow-popups allow-forms allow-modals",
        "Access-Control-Allow-Origin": "*",
        "X-Content-Type-Options": "nosniff",
        "Referrer-Policy": "no-referrer",
      },
    });
  }

  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  if (!ctx.uid) return json({ error: "sign_in_required" }, 401);

  const body = await readJson(req);
  const name = cleanName(body.name);
  if (!name) return json({ error: "bad_path" }, 400);
  /* المسار لازم يبدأ بمعرّف (uid) — والملكية بتتحقق من المستند نفسه:
     محدش يقدر يكتب فوق موقع حد تاني. */
  const first = name.split("/")[0] || "";
  if (!/^[A-Za-z0-9_-]{6,64}$/.test(first)) return json({ error: "bad_path" }, 400);

  const id = docIdOf(name);
  const existing = await getDoc(env, "published_sites", id);
  const owners = [ctx.uid, (ctx.user && ctx.user.uid) || ""].filter(Boolean);
  if (existing && owners.indexOf(String(existing.user_id || "")) === -1) return json({ error: "not_found" }, 404);

  if (typeof body.html === "string") {
    const page = body.html;
    if (page.length < 20 || page.length > MAX_HTML) return json({ error: "bad_html", max: MAX_HTML }, 400);
    if (page.indexOf("<") === -1) return json({ error: "bad_html" }, 400);
    const isPublic = existing ? existing.is_public === true : false;
    await putDoc(env, "published_sites", id, {
      path: name, user_id: ctx.uid, is_public: isPublic, html: page,
      created_at: (existing && existing.created_at) || nowISO(), updated_at: nowISO(),
    });
    return json({ ok: true, path: name, is_public: isPublic, bytes: page.length }, 201);
  }

  if (typeof body.is_public === "boolean") {
    if (!existing) return json({ error: "not_found" }, 404);
    if (String(existing.user_id || "") !== ctx.uid) return json({ error: "not_found" }, 404);
    await patchDoc(env, "published_sites", id, { is_public: body.is_public, updated_at: nowISO() });
    return json({ ok: true, path: name, is_public: body.is_public });
  }

  return json({ error: "bad_request" }, 400);
}
