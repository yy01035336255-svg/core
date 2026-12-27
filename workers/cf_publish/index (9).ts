// Worker: cf_publish — بينشر صفحة HTML على Cloudflare Workers (مع تفعيل workers.dev)
// منقول من النسخة المنشورة على Supabase (cf_publish). مفيش قاعدة بيانات هنا.
// الفرق: بقى لازم توكن فايربيس سليم — قبل كده كان مفتوح لأي حد معاه الرابط.

import { whoami } from "../_shared/auth.ts";
import type { FirebaseEnv } from "../_shared/firebase.ts";

interface Env extends FirebaseEnv {
  OWNER_EMAIL?: string;
  WORKER_UID?: string;
}

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, content-type, apikey",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function reply(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "Content-Type": "application/json" },
  });
}

export async function cfPublish(req: Request, env: Env): Promise<Response> {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return reply({ error: "method_not_allowed" }, 405);

  const user = await whoami(req, env.FIREBASE_PROJECT_ID, { email: env.OWNER_EMAIL, uid: env.WORKER_UID });
  if (!user) return reply({ error: "sign_in_required" }, 401);

  try {
    const body = await req.json() as Record<string, any>;
    const token = String(body.token || "");
    const account = String(body.account || "");
    const name = String(body.name || "site").toLowerCase().replace(/[^a-z0-9-]/g, "-").slice(0, 40) || "site";
    const html = String(body.html || "");
    if (!token || !account || (!html && !body.image)) {
      return reply({ error: "missing token/account/html" }, 400);
    }

    /* توليد صورة على Cloudflare Workers AI */
    if (body.image) {
      const prompt = String(body.prompt || "");
      const model = String(body.model || "@cf/black-forest-labs/flux-1-schnell");
      const ir = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/ai/run/${model}`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ prompt, steps: 4 }),
      });
      const ct = ir.headers.get("content-type") || "";
      if (ct.indexOf("application/json") > -1) {
        const jt = await ir.text();
        let jj: any = null;
        try { jj = JSON.parse(jt); } catch { jj = null; }
        const inner = jj && jj.result && (jj.result.image || jj.result.b64_json);
        if (inner) return reply({ ok: true, type: "image/jpeg", b64: inner });
        return reply({ ok: false, stage: "image", status: ir.status, errors: jt.slice(0, 300) });
      }
      const buf = new Uint8Array(await ir.arrayBuffer());
      let bin = "";
      for (let i = 0; i < buf.length; i++) bin += String.fromCharCode(buf[i]);
      return reply({ ok: true, type: ct, b64: btoa(bin) });
    }

    const script = `addEventListener("fetch", function (event) { event.respondWith(new Response(${JSON.stringify(html)}, { headers: { "content-type": "text/html; charset=utf-8" } })); });`;

    const form = new FormData();
    form.append("metadata", JSON.stringify({
      body_part: "worker.js",
      compatibility_date: "2024-11-01",
      bindings: [],
      workers_dev: true,
      tags: [],
    }));
    form.append("worker.js", new Blob([script], { type: "application/javascript" }), "worker.js");

    const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/workers/scripts/${name}`, {
      method: "PUT",
      headers: { Authorization: `Bearer ${token}` },
      body: form,
    });
    const text = await res.text();
    let data: any = {};
    try { data = JSON.parse(text); } catch { data = { raw: text.slice(0, 400) }; }
    if (!res.ok || data.success === false) {
      return reply({ ok: false, stage: "upload", status: res.status, errors: data.errors || data.raw || null });
    }

    const subRes = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/workers/subdomain`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const subData: any = await subRes.json();
    const sub = (subData && subData.result && subData.result.subdomain) || "";

    const enRes = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/workers/scripts/${name}/subdomain`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ enabled: true, previews_enabled: false }),
    });
    const enText = await enRes.text();

    const url = sub ? `https://${name}.${sub}.workers.dev` : "";
    return reply({ ok: true, url, subdomain: sub, enabled: enRes.status, enableBody: enText.slice(0, 200), status: res.status });
  } catch (e) {
    return reply({ error: String((e as Error)?.message || e) }, 500);
  }
}
