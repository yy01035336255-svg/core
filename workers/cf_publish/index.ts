// نشر على Cloudflare Pages — الـworker بيعمل الرفع بدل المتصفح (CORS).
// التوكن بقى من أسرار الـworker (CF_PAGES_TOKEN) ومش بيتبعت من المتصفح،
// ومش بيرجع ولا بيظهر في أي رسالة خطأ.
//
// حدود الأمان:
//   • صاحب الحساب بس اللي ينادي — الفحص من التوكن المتحقق (إيميل المالك + متحقَّق،
//     أو uid حساب الخدمة). لو OWNER_APP_UID مش متظبط بنرفض (503) — مفيش تخطي.
//   • ١٠ عمليات نشر في الساعة لكل مستخدم + ٣٠ لكل IP.
//   • اسم المشروع لازم يبدأ بـ site- وطوله محدود — ممنوع يلمس أي مشروع تاني.
//   • HTML من ١٠٠ بايت لـ ٥٠٠ كيلو، ولازم يبقى HTML.

import { json, preflight, readJson } from "../_shared/http.ts";
import { hit, tooMany } from "../_shared/ratelimit.ts";

const API = "https://api.cloudflare.com/client/v4";
const NAME_RE = /^site-[a-z0-9-]{2,30}$/;
const MAX_HTML = 500_000;
const PER_HOUR = 10;
const PER_HOUR_PER_IP = 30;

/* محاولة Cloudflare متوقفة دلوقتي: خدمتهم بتقبل الرفع بس اللينك بيطلع 500،
   وكل محاولة بتخلق مشروع site-* ميت على حساب يوسف. الكود باقي زي ما هو
   وبيرجع بأمر واحد: خلّي CLOUDFLARE_ENABLED = true أو حط CF_PUBLISH_ENABLED=1
   في أسرار الـworker. لحد ساعتها النشر بيروح GitHub Pages على طول. */
const CLOUDFLARE_ENABLED = false;

/* بديل النشر: GitHub Pages — مجلد تحت files/ لأنه اللي بيتنشر فعلًا (build/pack.mjs) */
const GH_OWNER = "yy01035336255-svg";
const GH_REPO = "core";
const GH_BRANCH = "main";
const PAGES_BASE = "https://yy01035336255-svg.github.io/core/";

export interface CfCtx {
  uid: string;
  ip: string;
  /* التوكن المتحقق — الهوية بتتقرا منه، مش من الـuid المحوّل */
  user?: { uid: string; email: string; emailVerified: boolean } | null;
}

function cleanName(raw: unknown): string {
  const name = String(raw || "").toLowerCase().replace(/[^a-z0-9-]/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "");
  const withPrefix = name.indexOf("site-") === 0 ? name : "site-" + name;
  return withPrefix.slice(0, 35);
}

/* MD5 — Cloudflare Pages بيطلب في الـmanifest hash بطول ٣٢ حرف hex (MD5) لكل ملف،
   وأي طول تاني بيرفضه بالخطأ 8000144. WebCrypto مابيدعمش MD5، فالتنفيذ هنا. */
const MD5_K = new Uint32Array([
  0xd76aa478, 0xe8c7b756, 0x242070db, 0xc1bdceee, 0xf57c0faf, 0x4787c62a, 0xa8304613, 0xfd469501,
  0x698098d8, 0x8b44f7af, 0xffff5bb1, 0x895cd7be, 0x6b901122, 0xfd987193, 0xa679438e, 0x49b40821,
  0xf61e2562, 0xc040b340, 0x265e5a51, 0xe9b6c7aa, 0xd62f105d, 0x02441453, 0xd8a1e681, 0xe7d3fbc8,
  0x21e1cde6, 0xc33707d6, 0xf4d50d87, 0x455a14ed, 0xa9e3e905, 0xfcefa3f8, 0x676f02d9, 0x8d2a4c8a,
  0xfffa3942, 0x8771f681, 0x6d9d6122, 0xfde5380c, 0xa4beea44, 0x4bdecfa9, 0xf6bb4b60, 0xbebfbc70,
  0x289b7ec6, 0xeaa127fa, 0xd4ef3085, 0x04881d05, 0xd9d4d039, 0xe6db99e5, 0x1fa27cf8, 0xc4ac5665,
  0xf4292244, 0x432aff97, 0xab9423a7, 0xfc93a039, 0x655b59c3, 0x8f0ccc92, 0xffeff47d, 0x85845dd1,
  0x6fa87e4f, 0xfe2ce6e0, 0xa3014314, 0x4e0811a1, 0xf7537e82, 0xbd3af235, 0x2ad7d2bb, 0xeb86d391,
]);
const MD5_S = [
  7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
  5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
  4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
  6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
];

function md5Hex(text: string): string {
  const msg = new TextEncoder().encode(text);
  const len = msg.length;
  const padded = new Uint8Array((((len + 8) >> 6) + 1) * 64);
  padded.set(msg);
  padded[len] = 0x80;
  const view = new DataView(padded.buffer);
  const bits = len * 8;
  view.setUint32(padded.length - 8, bits >>> 0, true);
  view.setUint32(padded.length - 4, Math.floor(bits / 4294967296), true);
  let a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
  const m = new Uint32Array(16);
  for (let off = 0; off < padded.length; off += 64) {
    for (let i = 0; i < 16; i++) m[i] = view.getUint32(off + i * 4, true);
    let a = a0, b = b0, c = c0, d = d0;
    for (let i = 0; i < 64; i++) {
      let f: number, g: number;
      if (i < 16) { f = (b & c) | (~b & d); g = i; }
      else if (i < 32) { f = (d & b) | (~d & c); g = (5 * i + 1) % 16; }
      else if (i < 48) { f = b ^ c ^ d; g = (3 * i + 5) % 16; }
      else { f = c ^ (b | ~d); g = (7 * i) % 16; }
      const tmp = d;
      d = c;
      c = b;
      const x = (a + f + MD5_K[i] + m[g]) >>> 0;
      const s = MD5_S[i];
      b = (b + (((x << s) | (x >>> (32 - s))) >>> 0)) >>> 0;
      a = tmp;
    }
    a0 = (a0 + a) >>> 0; b0 = (b0 + b) >>> 0; c0 = (c0 + c) >>> 0; d0 = (d0 + d) >>> 0;
  }
  const out = new Uint8Array(16);
  const ov = new DataView(out.buffer);
  ov.setUint32(0, a0, true); ov.setUint32(4, b0, true); ov.setUint32(8, c0, true); ov.setUint32(12, d0, true);
  return Array.from(out).map((byte) => byte.toString(16).padStart(2, "0")).join("");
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

/* هل اللينك بيخدم فعلًا؟ كلاودفلير بترجع success واللينك بيطلع 500. */
async function servesOk(url: string): Promise<boolean> {
  try {
    const res = await fetch(url, { method: "GET", redirect: "follow", signal: AbortSignal.timeout(8000) });
    return res.status === 200;
  } catch { return false; }
}

function b64utf8(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

/* كتابة ملف في المستودع — GitHub Pages بيبني وينشر لوحده بعد الدفع */
async function ghCommitFile(token: string, path: string, content: string, message: string): Promise<boolean> {
  const url = "https://api.github.com/repos/" + GH_OWNER + "/" + GH_REPO + "/contents/" + path;
  const headers: Record<string, string> = {
    Authorization: "Bearer " + token,
    Accept: "application/vnd.github+json",
    "Content-Type": "application/json",
    "User-Agent": "core-worker",
  };
  let sha = "";
  try {
    const head = await fetch(url + "?ref=" + GH_BRANCH, { headers, signal: AbortSignal.timeout(10000) });
    if (head.ok) {
      const data: any = await head.json();
      sha = data && data.sha ? String(data.sha) : "";
    }
  } catch { sha = ""; }
  const body: any = { message, content: b64utf8(content), branch: GH_BRANCH };
  if (sha) body.sha = sha;
  try {
    const res = await fetch(url, { method: "PUT", headers, body: JSON.stringify(body), signal: AbortSignal.timeout(15000) });
    return res.ok;
  } catch { return false; }
}

async function publishToPages(env: any, name: string, html: string): Promise<string> {
  const token = String(env.GH_TOKEN || "").trim();
  if (!token) return "";
  const path = "files/published/" + name + "/index.html";
  const ok = await ghCommitFile(token, path, html, "نشر موقع من اللوحة: " + name);
  if (!ok) return "";
  return PAGES_BASE + "files/published/" + name + "/";
}

export default async function cfPublish(req: Request, env: any, ctx: CfCtx): Promise<Response> {
  if (req.method === "OPTIONS") return preflight();
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  if (!ctx.uid) return json({ error: "sign_in_required" }, 401);

  /* صاحب الحساب بس — والفشل مقفول:
     ١) لو OWNER_APP_UID مش متظبط، بنرفض الطلب كله بدل ما نتخطى الفحص.
     ٢) الهوية بتتقرا من التوكن المتحقق: إيميل المالك + email_verified،
        أو uid حساب الخدمة. مش من الـuid المحوّل لوحده. */
  const ownerAppUid = String(env.OWNER_APP_UID || "").trim();
  if (!ownerAppUid) return json({ error: "owner_not_configured", hint: "OWNER_APP_UID مش متظبط في الـworker" }, 503);

  const ownerEmail = String(env.OWNER_EMAIL || "").toLowerCase().trim();
  const serviceUid = String(env.WORKER_UID || "").trim();
  /* مفيش هوية مالك متظبطة خالص = نفس الفشل المقفول */
  if (!ownerEmail && !serviceUid) return json({ error: "owner_not_configured", hint: "OWNER_EMAIL وWORKER_UID مش متظبطين" }, 503);
  const caller = ctx.user || null;
  const isOwner = !!caller && !!ownerEmail && caller.email === ownerEmail && caller.emailVerified === true;
  const isService = !!caller && !!serviceUid && caller.uid === serviceUid;
  if (!isOwner && !isService) return json({ error: "owner_only", hint: "النشر لحساب صاحب المنصة بس" }, 403);

  /* التوكن من أسرار الـworker بس — أي توكن في الطلب بيتم تجاهله */
  const token = String(env.CF_PAGES_TOKEN || env.CLOUDFLARE_API_TOKEN || "").trim();
  if (!token) return json({ error: "not_configured", hint: "CF_PAGES_TOKEN مش متظبط في أسرار الـworker" }, 503);

  const limited = await hit(env, { scope: "cf_publish", id: ctx.uid, windowSec: 3600, max: PER_HOUR });
  if (!limited.allowed) return tooMany(limited.retryAfter);
  /* حد تاني بالـIP: بيمسك لو أكتر من حساب بيطلع من نفس الجهاز/الشبكة */
  const perIp = await hit(env, { scope: "cf_publish_ip", id: ctx.ip || "unknown", windowSec: 3600, max: PER_HOUR_PER_IP });
  if (!perIp.allowed) return tooMany(perIp.retryAfter);

  const body = await readJson(req);
  const account = String(env.CF_ACCOUNT_ID || body.account || "").trim();
  const name = cleanName(body.name);
  const html = typeof body.html === "string" ? body.html : "";

  if (!/^[a-f0-9]{32}$/.test(account)) return json({ error: "bad_account" }, 400);
  if (!NAME_RE.test(name)) return json({ error: "bad_name", rule: "site-* · 2-30 حرف" }, 400);
  if (html.length < 100 || html.length > MAX_HTML || html.indexOf("<") === -1) return json({ error: "bad_html", max: MAX_HTML }, 400);

  /* ١) Cloudflare — متوقفة مؤقتًا (شوف CLOUDFLARE_ENABLED فوق) */
  const cloudflareOn = CLOUDFLARE_ENABLED || String(env.CF_PUBLISH_ENABLED || "") === "1";
  if (cloudflareOn) {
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
    const hash = md5Hex(html);
    const form = new FormData();
    form.append(hash, new Blob([html], { type: "text/html" }), "index.html");
    form.append("manifest", JSON.stringify({ "/index.html": hash }));
    const deployment = await cf("/accounts/" + account + "/pages/projects/" + name + "/deployments", token, {
      method: "POST",
      body: form,
    });
    if (!deployment.ok) {
      if (deployment.status === 401 || deployment.status === 403) return json({ error: "token_rejected", status: deployment.status }, 403);
      /* كلاودفلير رفضت الرفع — بنجرب GitHub Pages قبل ما نرجع خطأ */
      const fallbackUrl = await publishToPages(env, name, html);
      if (fallbackUrl) return json({ ok: true, url: fallbackUrl, name, provider: "github-pages", ready_in_seconds: 60 });
      return json({ error: "deploy_failed", detail: firstError(deployment.data) || "HTTP " + deployment.status, hint: "النشر على Cloudflare مش متاح دلوقتي — جرّب تاني بعد شوية." }, 502);
    }

    const cfUrl = String((deployment.data && deployment.data.result && deployment.data.result.url) || ("https://" + name + ".pages.dev"));
    /* الـAPI بيقول success واللينك بيطلع 500 — بنتأكد قبل ما نرجع لينك ميت */
    if (await servesOk(cfUrl)) return json({ ok: true, url: cfUrl, name, provider: "cloudflare" });

    const fallbackUrl = await publishToPages(env, name, html);
    if (fallbackUrl) {
      return json({
        ok: true,
        url: fallbackUrl,
        name,
        provider: "github-pages",
        ready_in_seconds: 60,
        note: "Cloudflare قبلت الرفع بس اللينك مش بيخدم — اتنشر على GitHub Pages بدلها.",
      });
    }
    return json({ error: "publish_unavailable", hint: "النشر على Cloudflare مش متاح دلوقتي، وجرّبنا GitHub Pages كمان." }, 503);
  }

  /* Cloudflare متوقفة: نشر مباشر على GitHub Pages */
  const pagesUrl = await publishToPages(env, name, html);
  if (pagesUrl) return json({ ok: true, url: pagesUrl, name, provider: "github-pages", ready_in_seconds: 60 });
  return json({ error: "publish_unavailable", hint: "النشر مش متاح دلوقتي — جرّب تاني بعد شوية." }, 503);
}
