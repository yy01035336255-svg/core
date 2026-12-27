// نشر على Cloudflare Pages — الـworker بيعمل الرفع بدل المتصفح (CORS)،
// بتوكن صاحب الحساب اللي بييجي في الطلب. التوكن مش بيتحفظ ولا بيرجع في أي رد.

import { json, preflight, readJson } from "../_shared/http.ts";

const API = "https://api.cloudflare.com/client/v4";

export interface CfCtx { uid: string; ip: string }

function cleanName(raw: unknown): string {
  const name = String(raw || "").toLowerCase().replace(/[^a-z0-9-]/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "");
  return name.slice(0, 40);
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

export default async function cfPublish(req: Request, env: any, ctx: CfCtx): Promise<Response> {
  if (req.method === "OPTIONS") return preflight();
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  if (!ctx.uid) return json({ error: "sign_in_required" }, 401);

  const body = await readJson(req);
  const token = String(body.token || "").trim();
  const account = String(body.account || "").trim();
  const name = cleanName(body.name);
  const html = typeof body.html === "string" ? body.html : "";

  if (!/^[A-Za-z0-9_-]{20,200}$/.test(token)) return json({ error: "bad_token" }, 400);
  if (!/^[a-f0-9]{32}$/.test(account)) return json({ error: "bad_account" }, 400);
  if (!name || name.length < 2) return json({ error: "bad_name" }, 400);
  if (html.length < 100 || html.length > 500_000 || html.indexOf("<") === -1) return json({ error: "bad_html", max: 500000 }, 400);

  /* ١) المشروع موجود؟ نعمله لو مش موجود */
  const project = await cf("/accounts/" + account + "/pages/projects", token, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, production_branch: "main" }),
  });
  if (!project.ok) {
    const message = String((project.data && project.data.errors && project.data.errors[0] && project.data.errors[0].message) || "");
    const already = /exist|already/i.test(message);
    if (!already) {
      if (project.status === 401 || project.status === 403) return json({ error: "token_rejected", status: project.status }, 403);
      return json({ error: "project_failed", detail: message.slice(0, 200) }, 502);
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
    const message = String((deployment.data && deployment.data.errors && deployment.data.errors[0] && deployment.data.errors[0].message) || "HTTP " + deployment.status);
    if (deployment.status === 401 || deployment.status === 403) return json({ error: "token_rejected", status: deployment.status }, 403);
    return json({ error: "deploy_failed", detail: message.slice(0, 200) }, 502);
  }

  const url = String((deployment.data && deployment.data.result && deployment.data.result.url) || ("https://" + name + ".pages.dev"));
  return json({ ok: true, url, name });
}
