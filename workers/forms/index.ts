// فورمات — صاحب الحساب بيعمل فورم وياخد لينك، والردود بتتجمع في Firestore.
// الفورم بيبدأ مقفول؛ الفتح اختيار صريح. الردود بتتقرا بجلسة صاحبها بس.
// GET ?slug=... (عام) → صفحة الفورم · POST (فورم) → رد · POST JSON (بجلسة) → إدارة

import { json, html, preflight, readJson, escapeHtml } from "../_shared/http.ts";
import { createDoc, patchDoc, deleteDoc, getDoc } from "../_shared/fsquery.ts";
import { queryEq, sortBy, nowISO } from "../_shared/db.ts";
import { hit } from "../_shared/ratelimit.ts";

const FIELD_TYPES = ["text", "number", "email", "tel", "date", "long"];

export interface FormCtx { uid: string; ip: string }

function cleanSlug(value: unknown): string {
  return String(value || "").toLowerCase().replace(/[^a-z0-9-]/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
}

function cleanFields(raw: unknown): Array<{ key: string; label: string; type: string; required: boolean }> {
  const list = Array.isArray(raw) ? raw : [];
  const fields: Array<{ key: string; label: string; type: string; required: boolean }> = [];
  for (const item of list.slice(0, 12)) {
    const source = (item || {}) as Record<string, any>;
    const label = String(source.label || source.key || "").trim().slice(0, 60);
    if (!label) continue;
    const type = FIELD_TYPES.indexOf(String(source.type)) !== -1 ? String(source.type) : "text";
    const key = String(source.key || label).replace(/\s+/g, "_").toLowerCase().slice(0, 40);
    fields.push({ key, label, type, required: source.required === true });
  }
  return fields;
}

function formPage(form: { name: string; slug: string; fields: Array<{ key: string; label: string; type: string; required: boolean }> }, message = ""): string {
  const inputs = (form.fields || []).map((field) => {
    const required = field.required ? " required" : "";
    if (field.type === "long") {
      return '<label>' + escapeHtml(field.label) + (field.required ? " *" : "") + '</label><textarea name="' + escapeHtml(field.key) + '" rows="4"' + required + "></textarea>";
    }
    const type = ["number", "email", "tel", "date"].indexOf(field.type) !== -1 ? field.type : "text";
    return '<label>' + escapeHtml(field.label) + (field.required ? " *" : "") + '</label><input type="' + type + '" name="' + escapeHtml(field.key) + '"' + required + ">";
  }).join("");

  return '<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<meta name="robots" content="noindex, nofollow"><title>' + escapeHtml(form.name) + "</title><style>" +
    ":root{--accent:#1f6f5f;--bg:#f7f6f2;--card:#fff;--ink:#26251f;--muted:#7b7669;--line:#e5e0d4}" +
    "*{box-sizing:border-box}body{margin:0;font-family:system-ui,-apple-system,'Segoe UI',Tahoma,sans-serif;background:var(--bg);color:var(--ink);line-height:1.8}" +
    ".wrap{max-width:520px;margin:0 auto;padding:24px 18px 48px}h1{font-size:22px;margin:0 0 6px}p.sub{color:var(--muted);font-size:13px;margin:0 0 18px}" +
    ".card{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:18px}" +
    "label{display:block;font-size:13px;color:var(--muted);margin:12px 0 6px}" +
    "input,textarea{width:100%;padding:12px;border:1px solid var(--line);border-radius:12px;font:inherit;background:#fff}" +
    "button{width:100%;margin-top:18px;padding:14px;border:0;border-radius:14px;background:var(--accent);color:#fff;font:inherit;font-weight:700}" +
    ".note{margin-top:14px;padding:12px;border-radius:12px;background:rgba(0,0,0,.05);font-size:13px}" +
    "footer{margin-top:26px;text-align:center;font-size:12px;color:var(--muted)}" +
    '</style></head><body><div class="wrap"><h1>' + escapeHtml(form.name) + "</h1>" +
    '<p class="sub">املأ الحقول وابعت — الرد يوصل لصاحب الفورم.</p><div class="card">' +
    '<form method="POST" action="?slug=' + encodeURIComponent(form.slug) + '">' + inputs +
    '<button type="submit">ابعت</button></form>' +
    (message ? '<div class="note">' + escapeHtml(message) + "</div>" : "") +
    '</div><footer>الفورم ده خاص — اللينك بيتشارك بالاختيار بس.</footer></div></body></html>';
}

async function findBySlug(env: any, slug: string): Promise<Record<string, any> | null> {
  const rows = await queryEq(env, "user_forms", "slug", slug, { limit: 1 });
  return rows[0] || null;
}

/* تسليم من موقع منشور لسه ما اتعمله فورم: بنعمل الفورم تلقائيًا وبنحفظ الرد،
   عشان طلب العميل ما يضيعش. محمي بحد يومي وبحد لكل IP، وبيتعلّم auto_created. */
const AUTO_CREATE_PER_DAY = 20;
const AUTO_CREATE_PER_IP = 5;
const FIELD_LABELS: Record<string, string> = {
  name: "الاسم", phone: "الموبايل", mobile: "الموبايل", order: "الطلب", note: "ملاحظات",
  notes: "ملاحظات", message: "الرسالة", email: "الإيميل", address: "العنوان", city: "المدينة",
  date: "التاريخ", time: "الميعاد", qty: "الكمية", total: "الإجمالي", product: "المنتج",
};

function fieldsFromBody(body: Record<string, any>): Array<{ key: string; label: string; type: string; required: boolean }> {
  const out: Array<{ key: string; label: string; type: string; required: boolean }> = [];
  for (const raw of Object.keys(body)) {
    if (out.length >= 12) break;
    if (raw === "action" || raw === "slug") continue;
    const key = String(raw).replace(/[^a-z0-9_]/gi, "").slice(0, 40);
    if (!key) continue;
    const lower = key.toLowerCase();
    const type = lower.indexOf("email") > -1 ? "email"
      : (lower.indexOf("phone") > -1 || lower === "mobile" || lower === "tel") ? "tel" : "text";
    out.push({ key, label: FIELD_LABELS[lower] || key, type, required: false });
  }
  return out;
}

export default async function forms(req: Request, env: any, ctx: FormCtx): Promise<Response> {
  if (req.method === "OPTIONS") return preflight();
  const url = new URL(req.url);

  if (req.method === "GET") {
    const slug = cleanSlug(url.searchParams.get("slug"));
    if (!slug) return html(formPage({ name: "الفورم", slug: "", fields: [] }, "مفيش فورم باللينك ده."), 404);
    const form = await findBySlug(env, slug);
    if (!form) return html(formPage({ name: "الفورم", slug: "", fields: [] }, "مفيش فورم باللينك ده."), 404);
    if (form.is_open !== true) return html(formPage({ name: String(form.name || ""), slug: "", fields: [] }, "الفورم ده مقفول دلوقتي — مش بياخد ردود."), 403);
    return html(formPage({ name: String(form.name || ""), slug, fields: Array.isArray(form.fields) ? form.fields : [] }));
  }

  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  /* ---------- رد على الفورم (فورم HTML أو JSON) ---------- */
  const contentType = req.headers.get("content-type") || "";
  let body: Record<string, any> = {};
  let formPosted = false;

  if (contentType.indexOf("application/x-www-form-urlencoded") > -1 || contentType.indexOf("multipart/form-data") > -1) {
    try {
      const formData = await req.formData();
      formData.forEach((value, key) => { body[String(key).slice(0, 60)] = String(value).slice(0, 2000); });
    } catch { body = {}; }
    body.action = "submit";
    body.slug = url.searchParams.get("slug") || "";
    formPosted = true;
  } else {
    body = await readJson(req);
  }

  const action = String(body.action || "");

  if (action === "submit") {
    const slug = cleanSlug(body.slug);
    if (!slug) return formPosted ? html(formPage({ name: "الفورم", slug: "", fields: [] }, "مفيش فورم باللينك ده."), 404) : json({ error: "missing_slug" }, 400);
    let form = await findBySlug(env, slug);
    if (!form) {
      /* مفيش فورم بالسلاج ده = تسليم من موقع منشور. بنعمله فورم تلقائيًا
         وبنحفظ الرد، بدل ما الطلب يضيع. الحدود بتمنع أي حد يملّي الداتابيز. */
      const owner = String(env.OWNER_APP_UID || "");
      if (!owner) return formPosted ? html(formPage({ name: "الفورم", slug: "", fields: [] }, "مفيش فورم باللينك ده."), 404) : json({ error: "not_found" }, 404);
      const dayCap = await hit(env, { scope: "form_auto_day", id: "day", windowSec: 86400, max: AUTO_CREATE_PER_DAY });
      const ipCap = await hit(env, { scope: "form_auto_ip", id: ctx.ip, windowSec: 3600, max: AUTO_CREATE_PER_IP });
      if (!dayCap.allowed || !ipCap.allowed) {
        return formPosted ? html(formPage({ name: "الفورم", slug: "", fields: [] }, "مفيش فورم باللينك ده."), 404) : json({ error: "not_found" }, 404);
      }
      form = await createDoc(env, "user_forms", {
        user_id: owner,
        name: "فورم " + slug,
        slug,
        fields: fieldsFromBody(body),
        is_open: true,
        auto_created: true,
        created_at: nowISO(),
      });
    }
    const name = String(form.name || "");
    const fields = Array.isArray(form.fields) ? form.fields : [];
    if (form.is_open !== true) return formPosted ? html(formPage({ name, slug: "", fields: [] }, "الفورم مقفول — مش بياخد ردود."), 403) : json({ error: "form_closed" }, 403);

    /* حد الردود: ٣٠ رد في الدقيقة للفورم الواحد */
    const verdict = await hit(env, { scope: "form_submit", id: String(form.id || slug), windowSec: 60, max: 30 });
    if (!verdict.allowed) {
      const message = "الفورم بياخد ردود كتير دلوقتي — جرب بعد دقيقة.";
      return formPosted ? html(formPage({ name, slug, fields }, message), 429) : json({ error: "rate_limited", retry_after: verdict.retryAfter }, 429);
    }

    const data: Record<string, string> = {};
    for (const field of fields) {
      const source = (body.data && typeof body.data === "object") ? body.data : body;
      const value = String(source[field.key] ?? "").slice(0, 2000).trim();
      if (field.required && !value) {
        const message = "محتاج تكتب: " + field.label;
        return formPosted ? html(formPage({ name, slug, fields }, message), 400) : json({ error: "missing_field", field: field.key }, 400);
      }
      data[field.key] = value;
    }

    await createDoc(env, "form_submissions", { form_id: String(form.id || ""), data, created_at: nowISO() });
    return formPosted ? html(formPage({ name, slug: "", fields: [] }, "وصل ردك ✓ شكراً.")) : json({ ok: true }, 201);
  }

  /* ---------- إدارة الفورمات (بجلسة صاحبها) ---------- */
  if (!ctx.uid) return json({ error: "sign_in_required" }, 401);
  const mine = await queryEq(env, "user_forms", "user_id", ctx.uid, { limit: 60 });

  if (action === "create_form") {
    const name = String(body.name || "").trim().slice(0, 60);
    const fields = cleanFields(body.fields);
    if (!name) return json({ error: "missing_name" }, 400);
    if (!fields.length) return json({ error: "missing_fields" }, 400);
    if (mine.length >= 30) return json({ error: "too_many", limit: 30 }, 400);
    const base = cleanSlug(body.slug || name) || "f";
    const slug = base + "-" + Math.random().toString(36).slice(2, 6);
    const row = await createDoc(env, "user_forms", { user_id: ctx.uid, name, slug, fields, is_open: false, created_at: nowISO() });
    return json({ ok: true, form: row }, 201);
  }

  if (action === "list_forms") {
    const list: Array<Record<string, any>> = [];
    for (const form of sortBy(mine, "created_at", true)) {
      const subs = await queryEq(env, "form_submissions", "form_id", String(form.id || ""), { limit: 1000 });
      list.push({ ...form, submissions: subs.length });
    }
    return json({ ok: true, forms: list });
  }

  if (action === "list_submissions") {
    const id = String(body.id || "").slice(0, 200);
    if (!id) return json({ error: "missing_id" }, 400);
    const form = mine.filter((row) => String(row.id) === id)[0];
    if (!form) return json({ error: "not_found" }, 404);
    const rows = sortBy(await queryEq(env, "form_submissions", "form_id", id, { limit: 300 }), "created_at", true);
    return json({ ok: true, form, submissions: rows });
  }

  if (action === "toggle") {
    const id = String(body.id || "").slice(0, 200);
    if (!id) return json({ error: "missing_id" }, 400);
    const form = mine.filter((row) => String(row.id) === id)[0];
    if (!form) return json({ error: "not_found" }, 404);
    await patchDoc(env, "user_forms", id, { is_open: body.open === true });
    return json({ ok: true, form: { ...form, is_open: body.open === true } });
  }

  if (action === "delete_form") {
    const id = String(body.id || "").slice(0, 200);
    if (!id) return json({ error: "missing_id" }, 400);
    const form = mine.filter((row) => String(row.id) === id)[0];
    if (!form) return json({ error: "not_found" }, 404);
    for (const sub of await queryEq(env, "form_submissions", "form_id", id, { limit: 1000 })) {
      await deleteDoc(env, "form_submissions", String(sub.id));
    }
    await deleteDoc(env, "user_forms", id);
    return json({ ok: true, deleted: id });
  }

  return json({ error: "unknown_action" }, 400);
}
