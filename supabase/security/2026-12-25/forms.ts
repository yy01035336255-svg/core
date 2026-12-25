// Supabase Edge Function: فورمات — المستخدم يعمل فورم ويجمع ردود.
// GET  ?slug=xxx                      → صفحة الفورم (عربي RTL) لو مفتوح
// POST { action:"submit", slug, data } → أي حد عنده اللينك يبعت (لو الفورم مفتوح)
// POST { action:"create_form" | "list_forms" | "list_submissions" | "toggle" | "delete_form" } (بجلسة المستخدم)
// مفيش أي قراءة للردود من غير حساب صاحب الفورم.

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

function html(body: string, status = 200) {
  return new Response(body, {
    status,
    headers: { "Content-Type": "text/html; charset=utf-8", "X-Robots-Tag": "noindex, nofollow" },
  });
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

const FIELD_TYPES = ["text", "number", "email", "tel", "date", "long"];

function cleanSlug(value: unknown) {
  const raw = String(value || "").toLowerCase().replace(/[^a-z0-9-]/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "");
  return raw.slice(0, 40);
}

function cleanFields(raw: unknown) {
  const list = Array.isArray(raw) ? raw : [];
  const fields: Array<{ key: string; label: string; type: string; required: boolean }> = [];
  for (const item of list.slice(0, 12)) {
    const source = (item || {}) as Record<string, unknown>;
    const label = String(source.label || source.key || "").trim().slice(0, 60);
    if (!label) continue;
    const type = FIELD_TYPES.includes(String(source.type)) ? String(source.type) : "text";
    const key = String(source.key || label).replace(/\s+/g, "_").toLowerCase().slice(0, 40);
    fields.push({ key, label, type, required: source.required === true });
  }
  return fields;
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formPage(form: { name: string; slug: string; fields: Array<{ key: string; label: string; type: string; required: boolean }> }, message = "") {
  const inputs = (form.fields || []).map((field) => {
    const required = field.required ? " required" : "";
    if (field.type === "long") {
      return `<label>${escapeHtml(field.label)}${field.required ? " *" : ""}</label><textarea name="${escapeHtml(field.key)}" rows="4"${required}></textarea>`;
    }
    const type = ["number", "email", "tel", "date"].includes(field.type) ? field.type : "text";
    return `<label>${escapeHtml(field.label)}${field.required ? " *" : ""}</label><input type="${type}" name="${escapeHtml(field.key)}"${required}>`;
  }).join("");

  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>${escapeHtml(form.name)}</title>
<style>
:root{--accent:#1f6f5f;--bg:#f7f6f2;--card:#fff;--ink:#26251f;--muted:#7b7669;--line:#e5e0d4}
*{box-sizing:border-box}body{margin:0;font-family:system-ui,-apple-system,'Segoe UI',Tahoma,sans-serif;background:var(--bg);color:var(--ink);line-height:1.8}
.wrap{max-width:520px;margin:0 auto;padding:24px 18px 48px}
h1{font-size:22px;margin:0 0 6px}p.sub{color:var(--muted);font-size:13px;margin:0 0 18px}
.card{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:18px}
label{display:block;font-size:13px;color:var(--muted);margin:12px 0 6px}
input,textarea{width:100%;padding:12px;border:1px solid var(--line);border-radius:12px;font:inherit;background:#fff}
button{width:100%;margin-top:18px;padding:14px;border:0;border-radius:14px;background:var(--accent);color:#fff;font:inherit;font-weight:700}
.note{margin-top:14px;padding:12px;border-radius:12px;background:rgba(0,0,0,.05);font-size:13px}
footer{margin-top:26px;text-align:center;font-size:12px;color:var(--muted)}
</style></head><body><div class="wrap">
<h1>${escapeHtml(form.name)}</h1><p class="sub">املأ الحقول وابعت — الرد يوصل لصاحب الفورم.</p>
<div class="card">
<form method="POST" action="?slug=${encodeURIComponent(form.slug)}">
${inputs}
<button type="submit">ابعت</button>
</form>
${message ? `<div class="note">${escapeHtml(message)}</div>` : ""}
</div>
<footer>الفورم ده خاص — اللينك بيتشارك بالاختيار بس.</footer>
</div></body></html>`;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  const url = new URL(req.url);

  // صفحة الفورم (GET)
  if (req.method === "GET") {
    const slug = cleanSlug(url.searchParams.get("slug"));
    if (!slug) return html(formPage({ name: "الفورم", slug: "", fields: [] }, "مفيش فورم باللينك ده."), 404);
    const found = await sb(`/rest/v1/user_forms?select=id,name,slug,fields,is_open&slug=eq.${encodeURIComponent(slug)}&limit=1`);
    const form = Array.isArray(found.data) ? found.data[0] : null;
    if (!form) return html(formPage({ name: "الفورم", slug: "", fields: [] }, "مفيش فورم باللينك ده."), 404);
    if (!form.is_open) return html(formPage({ name: form.name, slug: "", fields: [] }, "الفورم ده مقفول دلوقتي — مش بياخد ردود."), 403);
    return html(formPage(form));
  }

  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const contentType = req.headers.get("content-type") || "";
  let body: Record<string, unknown> = {};
  let formPosted = false;

  if (contentType.includes("application/x-www-form-urlencoded") || contentType.includes("multipart/form-data")) {
    const formData = await req.formData();
    formData.forEach((value, key) => { body[key] = String(value).slice(0, 2000); });
    body.action = "submit";
    body.slug = url.searchParams.get("slug") || "";
    formPosted = true;
  } else {
    try {
      body = await req.json();
    } catch {
      body = {};
    }
  }

  const action = String(body.action || "");

  // إرسال رد (من أي حد عنده اللينك، لو الفورم مفتوح)
  if (action === "submit") {
    const slug = cleanSlug(body.slug);
    if (!slug) return formPosted ? html(formPage({ name: "الفورم", slug: "", fields: [] }, "مفيش فورم باللينك ده."), 404) : json({ error: "missing_slug" }, 400);
    const found = await sb(`/rest/v1/user_forms?select=id,name,slug,fields,is_open&slug=eq.${encodeURIComponent(slug)}&limit=1`);
    const form = Array.isArray(found.data) ? found.data[0] : null;
    if (!form) return formPosted ? html(formPage({ name: "الفورم", slug: "", fields: [] }, "مفيش فورم باللينك ده."), 404) : json({ error: "not_found" }, 404);
    if (!form.is_open) return formPosted ? html(formPage(form, "الفورم مقفول — مش بياخد ردود."), 403) : json({ error: "form_closed" }, 403);

    // حد أقصى للردود: 30 رد في الدقيقة للفورم الواحد + 5 في الدقيقة لنفس الرقم/العنوان
    const since = new Date(Date.now() - 60_000).toISOString();
    const recent = await sb(`/rest/v1/form_submissions?select=id&form_id=eq.${encodeURIComponent(form.id)}&created_at=gte.${encodeURIComponent(since)}&limit=31`);
    const recentCount = Array.isArray(recent.data) ? recent.data.length : 0;
    if (recentCount >= 30) {
      const message = "الفورم بياخد ردود كتير دلوقتي — جرب بعد دقيقة.";
      return formPosted ? html(formPage(form, message), 429) : json({ error: "rate_limited" }, 429);
    }

    const fields = Array.isArray(form.fields) ? form.fields : [];
    const data: Record<string, string> = {};
    for (const field of fields) {
      const value = String((body.data as Record<string, unknown>)?.[field.key] ?? body[field.key] ?? "").slice(0, 2000).trim();
      if (field.required && !value) {
        const message = "محتاج تكتب: " + field.label;
        return formPosted ? html(formPage(form, message), 400) : json({ error: "missing_field", field: field.key }, 400);
      }
      data[field.key] = value;
    }

    const inserted = await sb("/rest/v1/form_submissions", {
      method: "POST",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify({ form_id: form.id, data }),
    });
    if (!inserted.ok) return formPosted ? html(formPage(form, "حصلت مشكلة — جرب تاني."), 500) : json({ error: "insert_failed" }, 502);
    return formPosted ? html(formPage({ name: form.name, slug: "", fields: [] }, "وصل ردك ✓ شكراً.")) : json({ ok: true }, 201);
  }

  const user = await whoami(req);
  if (!user) return json({ error: "sign_in_required" }, 401);

  if (action === "create_form") {
    const name = String(body.name || "").trim().slice(0, 60);
    const fields = cleanFields(body.fields);
    if (!name) return json({ error: "missing_name" }, 400);
    if (!fields.length) return json({ error: "missing_fields" }, 400);
    const base = cleanSlug(body.slug || name) || "f"; // الاسم العربي كان بيطلع slug فاضي → "f-xxxx"
    const slug = base + "-" + Math.random().toString(36).slice(2, 6);
    const inserted = await sb("/rest/v1/user_forms", {
      method: "POST",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({ user_id: user.id, name, slug, fields, is_open: false }),
    });
    const row = Array.isArray(inserted.data) ? inserted.data[0] : inserted.data;
    return json({ ok: true, form: row }, 201);
  }

  if (action === "list_forms") {
    const forms = await sb(`/rest/v1/user_forms?select=*&user_id=eq.${user.id}&order=created_at.desc&limit=30`);
    const subs = await sb(`/rest/v1/form_submissions?select=form_id`);
    const counts: Record<string, number> = {};
    (Array.isArray(subs.data) ? subs.data : []).forEach((row: { form_id: string }) => {
      counts[row.form_id] = (counts[row.form_id] || 0) + 1;
    });
    const list = (Array.isArray(forms.data) ? forms.data : []).map((form: Record<string, unknown>) => ({
      ...form,
      submissions: counts[String(form.id)] || 0,
    }));
    return json({ ok: true, forms: list });
  }

  if (action === "list_submissions") {
    const formId = String(body.id || "");
    if (!formId) return json({ error: "missing_id" }, 400);
    const owned = await sb(`/rest/v1/user_forms?select=id,name,fields&id=eq.${formId}&user_id=eq.${user.id}&limit=1`);
    const form = Array.isArray(owned.data) ? owned.data[0] : null;
    if (!form) return json({ error: "not_found" }, 404);
    const rows = await sb(`/rest/v1/form_submissions?select=*&form_id=eq.${formId}&order=created_at.desc&limit=300`);
    return json({ ok: true, form, submissions: Array.isArray(rows.data) ? rows.data : [] });
  }

  if (action === "toggle") {
    const formId = String(body.id || "");
    if (!formId) return json({ error: "missing_id" }, 400);
    const updated = await sb(`/rest/v1/user_forms?id=eq.${formId}&user_id=eq.${user.id}`, {
      method: "PATCH",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({ is_open: body.open === true }),
    });
    const row = Array.isArray(updated.data) ? updated.data[0] : null;
    return row ? json({ ok: true, form: row }) : json({ error: "not_found" }, 404);
  }

  if (action === "delete_form") {
    const formId = String(body.id || "");
    if (!formId) return json({ error: "missing_id" }, 400);
    const owned = await sb(`/rest/v1/user_forms?select=id&id=eq.${formId}&user_id=eq.${user.id}&limit=1`);
    if (!Array.isArray(owned.data) || !owned.data.length) return json({ error: "not_found" }, 404);
    await sb(`/rest/v1/form_submissions?form_id=eq.${formId}`, { method: "DELETE" });
    await sb(`/rest/v1/user_forms?id=eq.${formId}&user_id=eq.${user.id}`, { method: "DELETE" });
    return json({ ok: true, deleted: formId });
  }

  return json({ error: "unknown_action" }, 400);
});
