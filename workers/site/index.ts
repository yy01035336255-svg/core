// نشر موقع: بيحفظ الـHTML في Firestore وبيرجّعه كصفحة حقيقية على لينك ثابت.
// POST {name, html}  → حفظ (بجلسة صاحب الموقع)
// POST {name, is_public} → تسجيل الموقع وعام/خاص
// GET  ?name=...     → الصفحة نفسها (خاص = بجلسة صاحبها بس)

import { json, html, text, preflight, readJson } from "../_shared/http.ts";
import { getDoc, patchDoc, createDoc } from "../_shared/fsquery.ts";
import { putDoc, docIdOf, nowISO, queryEq } from "../_shared/db.ts";

const MAX_HTML = 900_000;

/* ---------- فورمات الموقع المنشور (٣١/١٢/٢٠٢٦) ----------
   قبل كده كان أي POST لسلاج مش مسجّل بيعمل فورم تلقائيًا — يعني أي حد من بره
   يقدر يملّي لوحة الفورمات. دلوقتي الفورم بيتعمل هنا وقت النشر، مرة واحدة،
   تحت user_id المالك وبالحقول اللي في الصفحة نفسها. */
const FIELD_LABELS: Record<string, string> = {
  name: "الاسم", phone: "الموبايل", mobile: "الموبايل", order: "الطلب", note: "ملاحظات",
  notes: "ملاحظات", message: "الرسالة", email: "الإيميل", address: "العنوان", city: "المدينة",
  date: "التاريخ", time: "الميعاد", qty: "الكمية", total: "الإجمالي", product: "المنتج",
};

function slugOf(htmlText: string): string {
  const m = htmlText.match(/forms\?slug=([A-Za-z0-9_-]{2,60})/) || htmlText.match(/name=["']slug["'][^>]*value=["']([A-Za-z0-9_-]{2,60})["']/i);
  return m ? m[1] : "";
}

function fieldsOf(htmlText: string): Array<{ key: string; label: string; type: string; required: boolean }> {
  const out: Array<{ key: string; label: string; type: string; required: boolean }> = [];
  const seen: Record<string, boolean> = {};
  const re = /<(input|textarea|select)\b([^>]*)>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(htmlText)) && out.length < 12) {
    const attrs = m[2] || "";
    const nm = attrs.match(/name=["']([^"']+)["']/i);
    if (!nm) continue;
    const key = String(nm[1]).replace(/[^a-z0-9_]/gi, "").slice(0, 40);
    if (!key || key === "slug" || key === "action" || seen[key]) continue;
    const typeAttr = (attrs.match(/type=["']([^"']+)["']/i) || [])[1] || (m[1].toLowerCase() === "textarea" ? "long" : "text");
    if (["submit", "button", "hidden", "reset", "checkbox", "radio", "file"].indexOf(String(typeAttr).toLowerCase()) > -1) continue;
    seen[key] = true;
    const lower = key.toLowerCase();
    const type = lower.indexOf("email") > -1 ? "email"
      : (lower.indexOf("phone") > -1 || lower === "mobile" || lower === "tel") ? "tel"
      : (lower.indexOf("date") > -1 ? "date" : (String(typeAttr).toLowerCase() === "number" ? "number" : (m[1].toLowerCase() === "textarea" ? "long" : "text")));
    out.push({ key, label: FIELD_LABELS[lower] || key, type, required: /\brequired\b/i.test(attrs) });
  }
  return out;
}

async function ensureSiteForm(env: any, ownerUid: string, page: string, siteName: string): Promise<void> {
  const slug = slugOf(page);
  if (!slug) return;
  const existing = await queryEq(env, "user_forms", "slug", slug, { limit: 1 });
  if (existing && existing[0]) return;                       /* موجود — مش بنلمسه */
  const fields = fieldsOf(page);
  if (!fields.length) return;                                 /* مفيش حقول — مفيش فورم */
  await createDoc(env, "user_forms", {
    user_id: ownerUid,
    name: (siteName || slug).slice(0, 80),
    slug,
    fields,
    is_open: true,
    source: "site_publish",
    created_at: nowISO(),
  });
}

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
    try { await ensureSiteForm(env, ctx.uid, page, name); } catch (error) { console.error("site form: " + String(error)); }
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
