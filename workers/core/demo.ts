/* وضع التجربة — جلسة ٢٤ ساعة، أدوات مجانية بس، سقف يومي، ومفتاح إيقاف من env.
   كل حاجة هنا معزولة: الطلب اللي شايل توكن dm_ مبيوصلش لأي مسار تاني في الـworker
   ومبيتعداش بوابة الجلسة. مفيش أي مفتاح في الرد — التوكن موقّع بـHMAC بس. */

import { hit, peek as peekLimit } from "../_shared/ratelimit.ts";

/* ---------- مفاتيح الإيقاف والسقف ---------- */
const SESSION_HOURS = 24;
const SESSION_PER_DAY = 20;
const GLOBAL_PER_DAY = 50;
const IP_PER_MINUTE = 30;

/* ---------- كتالوج الأدوات في وضع التجربة ----------
   on:true = أداة مجانية بحتة، مبتلمسش أي مفتاح ولا بتدفع ولا بتنشر — شغالة في وضع التجربة.
   on:false = موجودة في المنصة بس محتاجة تسجيل دخول كامل — بتظهر معطّلة برسالة، مش بتختفي. */
type DemoTool = { id: string; name: string; cat: string; path?: string; on: boolean; why?: string };

const NEED_LOGIN = "محتاج تسجيل دخول كامل";

export const DEMO_TOOLS: DemoTool[] = [
  { id: "calc", name: "حاسبة", cat: "حساب", path: "/api/tools/calc", on: true },
  { id: "date", name: "التاريخ والوقت", cat: "حساب", path: "/api/tools/date", on: true },
  { id: "uuid", name: "معرّف عشوائي", cat: "توليد", path: "/api/tools/uuid", on: true },
  { id: "base64", name: "Base64", cat: "تحويل", path: "/api/tools/base64", on: true },
  { id: "sha256", name: "هاش SHA-256", cat: "توليد", path: "/api/tools/sha256", on: true },
  { id: "iban", name: "تحقق IBAN", cat: "تحقق وهوية", path: "/api/tools/iban", on: true },
  { id: "wiki", name: "ويكيبيديا", cat: "نصوص وبحث", path: "/api/tools/wiki", on: true },

  { id: "board-search", name: "بحث اللوحة", cat: "نصوص وبحث", on: false, why: NEED_LOGIN },
  { id: "answer", name: "إجابة مقتطفة", cat: "نصوص وبحث", on: false, why: NEED_LOGIN },
  { id: "gemini", name: "Gemini / Nano Banana", cat: "نصوص وبحث", on: false, why: NEED_LOGIN },
  { id: "huggingface", name: "Hugging Face", cat: "نصوص وبحث", on: false, why: NEED_LOGIN },
  { id: "notebooklm", name: "NotebookLM", cat: "نصوص وبحث", on: false, why: NEED_LOGIN },
  { id: "readlink", name: "قراءة مباشرة", cat: "أتمتة وتخزين", on: false, why: NEED_LOGIN },
  { id: "elevenlabs", name: "ElevenLabs", cat: "صوت ومزيكا", on: false, why: NEED_LOGIN },
  { id: "canva", name: "Canva", cat: "تصميم", on: false, why: NEED_LOGIN },
  { id: "figma", name: "Figma", cat: "تصميم", on: false, why: NEED_LOGIN },
  { id: "github", name: "GitHub", cat: "برمجة وتطبيقات", on: false, why: NEED_LOGIN },
  { id: "gh-actions", name: "GitHub Actions", cat: "برمجة وتطبيقات", on: false, why: NEED_LOGIN },
  { id: "firebase", name: "Firebase", cat: "برمجة وتطبيقات", on: false, why: NEED_LOGIN },
  { id: "sentry", name: "Sentry", cat: "برمجة وتطبيقات", on: false, why: NEED_LOGIN },
  { id: "diawi", name: "Diawi", cat: "برمجة وتطبيقات", on: false, why: NEED_LOGIN },
  { id: "pwabuilder", name: "PWABuilder", cat: "برمجة وتطبيقات", on: false, why: NEED_LOGIN },
  { id: "apksigner", name: "apksigner", cat: "برمجة وتطبيقات", on: false, why: NEED_LOGIN },
  { id: "markitdown", name: "MarkItDown", cat: "أتمتة وتخزين", on: false, why: NEED_LOGIN },
  { id: "mcp", name: "MCP", cat: "أتمتة وتخزين", on: false, why: NEED_LOGIN },
  { id: "notion", name: "Notion", cat: "أتمتة وتخزين", on: false, why: NEED_LOGIN },
  { id: "sheets", name: "Google Sheets", cat: "أتمتة وتخزين", on: false, why: NEED_LOGIN },
  { id: "n8n", name: "n8n", cat: "أتمتة وتخزين", on: false, why: NEED_LOGIN },
  { id: "virustotal", name: "VirusTotal", cat: "أتمتة وتخزين", on: false, why: NEED_LOGIN },
  { id: "instinct", name: "Instinct", cat: "أتمتة وتخزين", on: false, why: NEED_LOGIN },
  { id: "qr", name: "QR كود", cat: "توليد", on: false, why: NEED_LOGIN },
  { id: "geoip", name: "GeoIP", cat: "شبكة", on: false, why: NEED_LOGIN },
];

const ALLOWED = DEMO_TOOLS.filter((t) => t.on && t.path).map((t) => String(t.path));

/* ---------- المسارات الممنوعة صراحةً ----------
   حتى لو حد زوّر مسار جديد، الكلمات دي بتقفله قبل أي تنفيذ. */
const FORBIDDEN_WORDS = [
  "keys", "secrets", "secret", "vault", "oauth", "payments", "payment", "billing",
  "checkout", "publish", "deploy", "admin", "tokens", "token", "permissions",
  "push", "email", "social", "proxy", "model",
];

export function demoOn(env: any): boolean {
  const raw = String((env && env.DEMO_MODE) || "on").trim().toLowerCase();
  return !(raw === "off" || raw === "0" || raw === "false" || raw === "no" || raw === "stop");
}

function json(body: any, status: number, extra?: Record<string, string>): Response {
  const headers: Record<string, string> = {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "access-control-allow-origin": "*",
    "access-control-expose-headers": "X-Demo-Used,X-Demo-Limit,X-Demo-Left,X-Demo-Global-Used,X-Demo-Global-Limit",
  };
  if (extra) for (const k of Object.keys(extra)) headers[k] = extra[k];
  return new Response(JSON.stringify(body), { status, headers });
}

/* ---------- التوكن: dm_<payload>.<sig> ---------- */
function b64url(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function unb64url(text: string): Uint8Array {
  const pad = text.replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(pad + "=".repeat((4 - (pad.length % 4)) % 4));
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}
function secretOf(env: any): string {
  return String((env && (env.DEMO_SECRET || env.WORKER_PASSWORD || env.FIREBASE_API_KEY)) || "core-demo");
}
async function sign(env: any, payload: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(secretOf(env)),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"],
  );
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload));
  return b64url(new Uint8Array(mac));
}

export function isDemoToken(token: string): boolean {
  return /^dm_[A-Za-z0-9_-]+\./.test(String(token || ""));
}

async function verify(env: any, token: string): Promise<any | null> {
  const parts = String(token || "").split(".");
  if (parts.length !== 2) return null;
  const payload = parts[0].slice(3);
  const want = await sign(env, payload);
  if (want !== parts[1]) return null;
  try {
    const data = JSON.parse(new TextDecoder().decode(unb64url(payload)));
    if (!data || !data.exp || Number(data.exp) < Date.now()) return null;
    return data;
  } catch (e) {
    return null;
  }
}

/* ---------- أداة حساب آمنة: مفيش eval ---------- */
export function calc(expr: string): number {
  const src = String(expr || "").replace(/\s+/g, "");
  let i = 0;
  function peek(): string { return src[i] || ""; }
  function num(): number {
    const start = i;
    while (i < src.length && /[0-9.]/.test(src[i])) i++;
    if (start === i) throw new Error("رقم مطلوب");
    const v = Number(src.slice(start, i));
    if (!isFinite(v)) throw new Error("رقم غير صالح");
    return v;
  }
  function atom(): number {
    if (peek() === "(") { i++; const v = expr2(); if (peek() !== ")") throw new Error("قوس ناقص"); i++; return v; }
    if (peek() === "-") { i++; return -atom(); }
    if (peek() === "+") { i++; return atom(); }
    return num();
  }
  function power(): number {
    const base = atom();
    if (peek() === "^") { i++; return Math.pow(base, power()); }
    return base;
  }
  function term(): number {
    let v = power();
    while (peek() === "*" || peek() === "/" || peek() === "%") {
      const op = src[i++]; const r = power();
      if (op === "*") v *= r; else if (op === "/") { if (r === 0) throw new Error("قسمة على صفر"); v /= r; } else v %= r;
    }
    return v;
  }
  function expr2(): number {
    let v = term();
    while (peek() === "+" || peek() === "-") { const op = src[i++]; const r = term(); if (op === "+") v += r; else v -= r; }
    return v;
  }
  if (!src) throw new Error("اكتب المسألة");
  const out = expr2();
  if (i !== src.length) throw new Error("علامة مش مفهومة: " + src[i]);
  if (!isFinite(out)) throw new Error("الناتج مش رقم");
  return out;
}

/* ---------- تحقق IBAN ---------- */
export function checkIban(raw: string): { ok: boolean; country: string; check: string; formatted: string } {
  const v = String(raw || "").replace(/[\s-]/g, "").toUpperCase();
  if (!/^[A-Z]{2}[0-9]{2}[A-Z0-9]{10,30}$/.test(v)) throw new Error("شكل IBAN غلط");
  const moved = v.slice(4) + v.slice(0, 4);
  let num = "";
  for (const ch of moved) num += /[A-Z]/.test(ch) ? String(ch.charCodeAt(0) - 55) : ch;
  let rem = 0;
  for (let i = 0; i < num.length; i += 7) {
    rem = Number(String(rem) + num.slice(i, i + 7)) % 97;
  }
  return { ok: rem === 1, country: v.slice(0, 2), check: v.slice(2, 4), formatted: v.replace(/(.{4})/g, "$1 ").trim() };
}

/* ---------- العدّادات ----------
   بنفحص الأول بـpeek: لو وصل السقف، النداء بيترفض من غير ما العدّاد يزيد.
   كده العدّاد بيقف عند الحد بالظبط (20) ومبيكملش 21 و22. */
async function count(env: any, scope: string, id: string, windowSec: number, max: number) {
  try {
    const pre = await peekLimit(env, { scope, id, windowSec, max });
    if (!pre.allowed) {
      return { used: Number(pre.count || max), allowed: false, retryAfter: Number(pre.retryAfter || 60), degraded: !!pre.degraded };
    }
    const v = await hit(env, { scope, id, windowSec, max });
    return { used: Number(v.count || 0), allowed: !!v.allowed, retryAfter: Number(v.retryAfter || 60), degraded: !!v.degraded };
  } catch (e) {
    /* لو Firestore وقع: بنمنع بدل ما نعدّي بلا سقف */
    return { used: max, allowed: false, retryAfter: 3600, degraded: true };
  }
}

function catalog() {
  const on = DEMO_TOOLS.filter((t) => t.on);
  return {
    total: DEMO_TOOLS.length,
    available: on.length,
    locked: DEMO_TOOLS.length - on.length,
    message: NEED_LOGIN,
    tools: DEMO_TOOLS,
  };
}

/* ---------- المسار الوحيد: بيتم نداؤه من index.ts قبل بوابة الجلسة ----------
   بيرجّع Response لو الطلب بتاع وضع التجربة، وnull لو مالوش علاقة (يفوت زي ما هو). */
export async function demoRoute(req: Request, env: any, ip: string, url: URL): Promise<Response | null> {
  const path = url.pathname.replace(/\/+$/, "") || "/";
  const bearer = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
  const isIssue = path === "/api/demo-session";
  const isCatalog = path === "/api/demo-tools";

  if (!isIssue && !isCatalog && !isDemoToken(bearer)) return null;

  /* ---------- مفتاح الإيقاف: env واحد ---------- */
  if (!demoOn(env)) {
    return json({ error: "demo_off", message: "وضع التجربة متوقف دلوقتي. سجّل دخول عادي عشان تكمل." }, 503);
  }

  /* ---------- كتالوج الأدوات (متاح/معطّل) — قبل التوكن، عشان الشريط يعرضه ---------- */
  if (isCatalog) {
    if (req.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: {
          "access-control-allow-origin": "*",
          "access-control-allow-methods": "GET,OPTIONS",
          "access-control-allow-headers": "content-type,authorization",
          "access-control-max-age": "86400",
        },
      });
    }
    return json(catalog(), 200);
  }

  /* ---------- إصدار جلسة تجربة ---------- */
  if (isIssue) {
    if (req.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: {
          "access-control-allow-origin": "*",
          "access-control-allow-methods": "POST,OPTIONS",
          "access-control-allow-headers": "content-type,authorization",
          "access-control-max-age": "86400",
        },
      });
    }
    if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
    const perIp = await count(env, "demo_issue_ip", ip, 60, 10);
    if (!perIp.allowed) return json({ error: "too_many", message: "محاولات كتير، استنى دقيقة وجرب تاني." }, 429, { "retry-after": String(perIp.retryAfter) });
    const global = await count(env, "demo_global_day", "all", 86400, GLOBAL_PER_DAY);
    if (!global.allowed) {
      return json({ error: "demo_quota_global", message: "وضع التجربة وصل لسقفه اليومي (" + GLOBAL_PER_DAY + " طلب). جرّب بكره أو سجّل دخول." }, 429, { "retry-after": String(global.retryAfter) });
    }
    const sid = crypto.randomUUID().replace(/-/g, "").slice(0, 20);
    const exp = Date.now() + SESSION_HOURS * 3600 * 1000;
    const payload = b64url(new TextEncoder().encode(JSON.stringify({ sid, exp, v: 1 })));
    const token = "dm_" + payload + "." + (await sign(env, payload));
    const cat = catalog();
    return json({
      ok: true,
      token,
      expires_at: new Date(exp).toISOString(),
      quota: { session: SESSION_PER_DAY, global: GLOBAL_PER_DAY, global_used: global.used },
      tools: { total: cat.total, available: cat.available, locked: cat.locked },
      allowed: ALLOWED.slice(),
    }, 200);
  }

  /* ---------- طلب بأداة: توكن لازم يكون سليم ---------- */
  const claims = await verify(env, bearer);
  if (!claims) return json({ error: "demo_expired", message: "جلسة التجربة انتهت. اضغط «رجّع الدخول» وابدأ من جديد." }, 401);

  /* ---------- الحد الممنوع صراحةً ---------- */
  const lower = path.toLowerCase();
  for (const word of FORBIDDEN_WORDS) {
    if (lower.indexOf(word) !== -1) {
      return json({ error: "demo_forbidden", message: "الحاجة دي محتاجة تسجيل دخول كامل — مش متاحة في وضع التجربة." }, 403);
    }
  }
  if (ALLOWED.indexOf(path) === -1) {
    return json({ error: "demo_forbidden", message: "الحاجة دي محتاجة تسجيل دخول كامل — مش متاحة في وضع التجربة." }, 403);
  }

  /* ---------- حدود: ٣٠/دقيقة للـIP، ٥٠/يوم للكل، ٢٠/يوم للجلسة ---------- */
  const perIp = await count(env, "demo_ip_min", ip, 60, IP_PER_MINUTE);
  if (!perIp.allowed) return json({ error: "too_many", message: "طلبات كتير في الدقيقة (الحد " + IP_PER_MINUTE + "). استنى شوية." }, 429, { "retry-after": String(perIp.retryAfter) });
  const global = await count(env, "demo_global_day", "all", 86400, GLOBAL_PER_DAY);
  if (!global.allowed) return json({ error: "demo_quota_global", message: "وضع التجربة وصل لسقفه اليومي (" + GLOBAL_PER_DAY + " طلب). جرّب بكره أو سجّل دخول." }, 429, { "retry-after": String(global.retryAfter) });
  const session = await count(env, "demo_session_day", String(claims.sid), 86400, SESSION_PER_DAY);
  const headers = {
    "X-Demo-Used": String(session.used),
    "X-Demo-Limit": String(SESSION_PER_DAY),
    "X-Demo-Left": String(Math.max(0, SESSION_PER_DAY - session.used)),
    "X-Demo-Global-Used": String(global.used),
    "X-Demo-Global-Limit": String(GLOBAL_PER_DAY),
  };
  if (!session.allowed) {
    return json({ error: "demo_quota", message: "خلصت الـ" + SESSION_PER_DAY + " طلب بتوع وضع التجربة. سجّل دخول عشان تكمل من غير حد.", quota: { session: SESSION_PER_DAY, global: GLOBAL_PER_DAY } }, 429, headers);
  }

  /* ---------- قراءة المدخلات ---------- */
  let body: any = {};
  if (req.method === "POST") {
    try { body = await req.json(); } catch (e) { body = {}; }
  }
  const pick = (k: string) => String((body && (body[k] !== undefined ? body[k] : "")) || url.searchParams.get(k) || "");

  /* ---------- التنفيذ: أدوات مجانية بحتة ---------- */
  if (path === "/api/tools/calc") {
    const expr = pick("expr") || pick("q") || pick("text");
    try {
      const value = calc(expr);
      return json({ ok: true, tool: "calc", expr, value, mode: "demo" }, 200, headers);
    } catch (e: any) {
      return json({ error: "bad_expr", message: String((e && e.message) || "مسألة غير مفهومة") }, 400, headers);
    }
  }

  if (path === "/api/tools/date") {
    const now = new Date();
    return json({ ok: true, tool: "date", iso: now.toISOString(), cairo: now.toLocaleString("ar-EG", { timeZone: "Africa/Cairo" }), mode: "demo" }, 200, headers);
  }

  if (path === "/api/tools/uuid") {
    return json({ ok: true, tool: "uuid", id: crypto.randomUUID(), mode: "demo" }, 200, headers);
  }

  if (path === "/api/tools/base64") {
    const text = pick("text") || pick("q");
    const mode = (pick("mode") || "encode").toLowerCase();
    try {
      if (mode === "decode") {
        const raw = atob(text.replace(/\s+/g, ""));
        return json({ ok: true, tool: "base64", mode, value: raw, mode_out: "demo" }, 200, headers);
      }
      return json({ ok: true, tool: "base64", mode: "encode", value: btoa(unescape(encodeURIComponent(text))), mode_out: "demo" }, 200, headers);
    } catch (e) {
      return json({ error: "bad_input", message: "النص مش Base64 سليم" }, 400, headers);
    }
  }

  if (path === "/api/tools/sha256") {
    const text = pick("text") || pick("q");
    const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
    const hex = Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
    return json({ ok: true, tool: "sha256", value: hex, mode: "demo" }, 200, headers);
  }

  if (path === "/api/tools/iban") {
    try {
      const res = checkIban(pick("iban") || pick("q") || pick("text"));
      return json({ ok: true, tool: "iban", ...res, mode: "demo" }, 200, headers);
    } catch (e: any) {
      return json({ error: "bad_iban", message: String((e && e.message) || "رقم IBAN غير صالح") }, 400, headers);
    }
  }

  if (path === "/api/tools/wiki") {
    const q = (pick("q") || pick("text") || pick("title")).trim();
    if (!q) return json({ error: "bad_input", message: "اكتب كلمة البحث" }, 400, headers);
    const api = "https://ar.wikipedia.org/api/rest_v1/page/summary/" + encodeURIComponent(q) + "?redirect=true";
    try {
      /* ويكيبيديا بترفض أي طلب من غير User-Agent بـ403، والـworker بيبعت من غير UA
       افتراضيًا — فبنبعت UA واضح، وبنفرّق 404 (مفيش صفحة) عن 403 (رفض من عندهم). */
    const r = await fetch(api, {
      headers: {
        "accept": "application/json",
        "user-agent": "youssef-core-demo/1.0 (+https://core.yy01035336255.workers.dev)",
      },
    });
      if (r.status === 404) return json({ error: "not_found", message: "مالقيتش صفحة بالاسم ده على ويكيبيديا." }, 404, headers);
      if (!r.ok) return json({ error: "upstream", message: "ويكيبيديا رفضت الطلب (HTTP " + r.status + "). جرّب تاني بعد شوية." }, 502, headers);
      const d: any = await r.json();
      return json({
        ok: true, tool: "wiki",
        title: d.title || q,
        extract: d.extract || "",
        url: (d.content_urls && d.content_urls.desktop && d.content_urls.desktop.page) || "",
        mode: "demo",
      }, 200, headers);
    } catch (e) {
      return json({ error: "upstream", message: "ويكيبيديا مش بترد دلوقتي." }, 502, headers);
    }
  }

  return json({ error: "demo_forbidden", message: NEED_LOGIN }, 403, headers);
}
