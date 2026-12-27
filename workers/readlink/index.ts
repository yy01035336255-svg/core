// Cloudflare Worker: اقرا لينك — بترجّع عنوان الصفحة ونصها المنضّف.
// منقول من النسخة المنشورة على Supabase (supabase/security/2026-12-25/readlink.ts).
// POST { url }  + Authorization: Bearer <Firebase ID token>
//
// الفرق عن النسخة القديمة:
//   ١. التحقق من الهوية جوه الدالة — توقيع توكن فايربيس بمفاتيح جوجل العامة (بدون أي مفتاح API).
//   ٢. فحص IP بعد الـDNS resolution (DNS-over-HTTPS) قبل كل طلب وقبل كل تحويل.
//   ٣. نفس حدود النسخة المصحّحة: http/https بس · بورتات محدودة · ٣ تحويلات · سقف ١ ميجا.

import { whoami } from "../_shared/auth.ts";

interface Env {
  FIREBASE_PROJECT_ID: string;
  OWNER_EMAIL?: string;
  WORKER_UID?: string;
}

const CORS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "Content-Type": "application/json; charset=utf-8" },
  });
}

/* ===== حماية SSRF ===== */
const ALLOWED_PORTS = ["", "80", "443", "8080", "8443"];

function blockedIp(ip: string): boolean {
  const v = String(ip || "").trim().toLowerCase();
  if (!v) return true;
  const v4 = v.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (v4) {
    const a = Number(v4[1]), b = Number(v4[2]);
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a === 198 && (b === 18 || b === 19)) return true;
    if (a >= 224) return true;
    return false;
  }
  if (v.indexOf(":") > -1) {
    if (v === "::1" || v === "::") return true;
    if (v.startsWith("fc") || v.startsWith("fd")) return true;
    if (v.startsWith("fe80")) return true;
    if (v.startsWith("::ffff:")) return blockedIp(v.slice(7));
    return false;
  }
  return true; /* أي حاجة مش IP معروف = مرفوضة */
}

function blockedHost(host: string): boolean {
  const h = host.toLowerCase().replace(/\.$/, "");
  if (!h) return true;
  if (h === "localhost" || h.endsWith(".localhost") || h.endsWith(".local") || h.endsWith(".internal")) return true;
  if (h === "metadata.google.internal" || h === "metadata") return true;
  if (/^[\d.]+$/.test(h) || h.indexOf(":") > -1) return blockedIp(h);
  return false;
}

/* فحص الـDNS: كل عنوان بيرجع من الاستعلام لازم يكون عام */
async function resolvesPublic(host: string): Promise<boolean> {
  for (const type of ["A", "AAAA"]) {
    let data: any = null;
    try {
      const r = await fetch(
        "https://cloudflare-dns.com/dns-query?name=" + encodeURIComponent(host) + "&type=" + type,
        { headers: { Accept: "application/dns-json" } },
      );
      if (!r.ok) continue;
      data = await r.json();
    } catch {
      continue;
    }
    const answers = (data && data.Answer) || [];
    for (const a of answers) {
      if (a && (a.type === 1 || a.type === 28) && blockedIp(String(a.data))) return false;
    }
  }
  return true;
}

function safeUrl(value: unknown): string {
  const raw = String(value || "").trim();
  if (!/^https?:\/\//i.test(raw) || raw.length > 500) return "";
  let u: URL;
  try { u = new URL(raw); } catch { return ""; }
  if (u.protocol !== "http:" && u.protocol !== "https:") return "";
  if (u.username || u.password) return "";
  if (blockedHost(u.hostname)) return "";
  if (ALLOWED_PORTS.indexOf(u.port) === -1) return "";
  return u.toString();
}

const MAX_BYTES = 1_000_000;

async function safeFetch(start: string) {
  let current = start;
  for (let hop = 0; hop < 4; hop++) {
    const url = safeUrl(current);
    if (!url) throw new Error("رابط ممنوع أو مش صح.");
    const host = new URL(url).hostname;
    if (!(await resolvesPublic(host))) throw new Error("العنوان بيرجع لعنوان داخلي.");
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    try {
      const response = await fetch(url, {
        signal: controller.signal,
        redirect: "manual",
        headers: {
          "User-Agent": "core-readlink/2.0 (+dashboard)",
          "Accept": "text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.5",
        },
      });
      if (response.status >= 300 && response.status < 400) {
        const next = response.headers.get("location") || "";
        if (!next) throw new Error("تحويل من غير عنوان.");
        current = new URL(next, url).toString();
        continue;
      }
      const length = Number(response.headers.get("content-length") || 0);
      if (length > MAX_BYTES) throw new Error("الصفحة كبيرة أوي.");
      const reader = response.body && response.body.getReader ? response.body.getReader() : null;
      if (!reader) return { response, text: "" };
      const chunks: Uint8Array[] = [];
      let total = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          total += value.length;
          if (total > MAX_BYTES) { try { await reader.cancel(); } catch { /* ignore */ } break; }
          chunks.push(value);
        }
      }
      const merged = new Uint8Array(total > MAX_BYTES ? 0 : total);
      let offset = 0;
      for (const chunk of chunks) { merged.set(chunk, offset); offset += chunk.length; }
      return { response, text: new TextDecoder().decode(merged) };
    } finally {
      clearTimeout(timer);
    }
  }
  throw new Error("تحويلات كتير — وقفت.");
}

function stripHtml(html: string): string {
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

export { blockedIp, blockedHost, safeUrl, stripHtml };

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
    if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

    const user = await whoami(req, env.FIREBASE_PROJECT_ID, { email: env.OWNER_EMAIL, uid: env.WORKER_UID });
    if (!user) return json({ error: "sign_in_required" }, 401);

    let body: Record<string, unknown> = {};
    try { body = await req.json() as Record<string, unknown>; } catch { body = {}; }

    const url = safeUrl(body.url);
    if (!url) return json({ error: "bad_url" }, 400);

    try {
      const { response, text: raw } = await safeFetch(url);
      if (!response.ok) return json({ error: "fetch_failed", status: response.status }, 502);
      const type = response.headers.get("content-type") || "";
      if (type.indexOf("text/html") === -1 && type.indexOf("text/plain") === -1) {
        return json({ error: "not_text", type }, 415);
      }
      const title = stripHtml((raw.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || "");
      const description = stripHtml((raw.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i) || [])[1] || "");
      const text = stripHtml(raw).slice(0, 12000);
      return json({ ok: true, url, title, description, text, length: text.length });
    } catch (error) {
      return json({ error: "fetch_failed", detail: String((error as Error).message || error).slice(0, 200) }, 502);
    }
  },
};
