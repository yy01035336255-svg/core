// نشر على Cloudflare Pages — الـworker بيعمل الرفع بدل المتصفح (CORS).
// التوكن بقى من أسرار الـworker (CF_PAGES_TOKEN) ومش بيتبعت من المتصفح،
// ومش بيرجع ولا بيظهر في أي رسالة خطأ.
//
// حدود الأمان:
//   • صاحب الحساب بس اللي ينادي (OWNER_APP_UID) — أي حساب تاني 403.
//   • ١٠ عمليات نشر في الساعة لكل مستخدم.
//   • اسم المشروع لازم يبدأ بـ site- وطوله محدود — ممنوع يلمس أي مشروع تاني.
//   • HTML من ١٠٠ بايت لـ ٥٠٠ كيلو، ولازم يبقى HTML.

import { json, preflight, readJson } from "../_shared/http.ts";
import { hit, tooMany } from "../_shared/ratelimit.ts";

const API = "https://api.cloudflare.com/client/v4";
const NAME_RE = /^site-[a-z0-9-]{2,30}$/;
const MAX_HTML = 500_000;
const PER_HOUR = 10;

export interface CfCtx { uid: string; ip: string }

function cleanName(raw: unknown): string {
  const name = String(raw || "").toLowerCase().replace(/[^a-z0-9-]/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "");
  const withPrefix = name.indexOf("site-") === 0 ? name : "site-" + name;
  return withPrefix.slice(0, 35);
}

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function cf(path: string, token: string, init: RequestInit = {}): Promise<{ ok: boolean; status: number; data: any }> {
  const response = await fetch(API + path, {
    ...init,
    headers: { Authorization: "Bearer " + token, ...((init.headers as Record<string, string>) || {}) },
  });
  let data: any = null;
  try { data = await response.json(); } catch { data = null; }
  return { ok: response.ok, status: response.status, data };
}

function firstError(data: any): string {
  const list = data && data.errors;
  if (Array.isArray(list) && list[0] && list[0].message) return String(list[0].message).slice(0, 200);
  return "";
}

export default async function cfPublish(req: Request, env: any, ctx: CfCtx): Promise<Response> {
  if (req.method === "OPTIONS") return preflight();
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  if (!ctx.uid) return json({ error: "sign_in_required" }, 401);

  /* صاحب الحساب بس */
  const owner = String(env.OWNER_APP_UID || "").trim();
  if (owner && ctx.uid !== owner) return json({ error: "owner_only" }, 403);

  /* التوكن من أسرار الـworker بس — أي توكن في الطلب بيتم تجاهله */
  const token = String(env.CF_PAGES_TOKEN || env.CLOUDFLARE_API_TOKEN || "").trim();
  if (!token) return json({ error: "not_configured", hint: "CF_PAGES_TOKEN مش متظبط في أسرار الـworker" }, 503);

  const limited = await hit(env, { scope: "cf_publish", id: ctx.uid, windowSec: 3600, max: PER_HOUR });
  if (!limited.allowed) return tooMany(limited.retryAfter);

  const body = await readJson(req);
  const account = String(env.CF_ACCOUNT_ID || body.account || "").trim();
  const name = cleanName(body.name);
  const html = typeof body.html === "string" ? body.html : "";

  if (!/^[a-f0-9]{32}$/.test(account)) return json({ error: "bad_account" }, 400);
  if (!NAME_RE.test(name)) return json({ error: "bad_name", rule: "site-* · 2-30 حرف" }, 400);
  if (html.length < 100 || html.length > MAX_HTML || html.indexOf("<") === -1) return json({ error: "bad_html", max: MAX_HTML }, 400);

  /* ١) المشروع موجود؟ نعمله لو مش موجود (بس بالاسم المسموح) */
  const project = await cf("/accounts/" + account + "/pages/projects", token, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, production_branch: "main" }),
  });
  if (!project.ok) {
    const message = firstError(project.data);
    const already = /exist|already/i.test(message);
    if (!already) {
      if (project.status === 401 || project.status === 403) return json({ error: "token_rejected", status: project.status }, 403);
      return json({ error: "project_failed", detail: message }, 502);
    }
  }

  /* ٢) رفع الملف (manifest + محتوى) */
  const hash = await sha256Hex(html);
  const form = new FormData();
  form.append(hash, new Blob([html], { type: "text/html" }), "index.html");
  form.append("manifest", JSON.stringify({ "/index.html": hash }));
  const deployment = await cf("/accounts/" + account + "/pages/projects/" + name + "/deployments", token, {
    method: "POST",
    body: form,
  });
  if (!deployment.ok) {
    if (deployment.status === 401 || deployment.status === 403) return json({ error: "token_rejected", status: deployment.status }, 403);
    return json({ error: "deploy_failed", detail: firstError(deployment.data) || "HTTP " + deployment.status }, 502);
  }

  const url = String((deployment.data && deployment.data.result && deployment.data.result.url) || ("https://" + name + ".pages.dev"));
  return json({ ok: true, url, name });
}
