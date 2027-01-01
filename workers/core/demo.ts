/* وضع التجربة — جلسة ٢٤ ساعة، أدوات مجانية بس، سقف يومي، ومفتاح إيقاف من env.
   كل حاجة هنا معزولة: الطلب اللي شايل توكن dm_ مبيوصلش لأي مسار تاني في الـworker
   ومبيتعداش بوابة الجلسة. مفيش أي مفتاح في الرد — التوكن موقّع بـHMAC بس. */

import { hit } from "../_shared/ratelimit.ts";

/* ---------- مفاتيح الإيقاف والسقف ---------- */
const SESSION_HOURS = 24;
const SESSION_PER_DAY = 20;
const GLOBAL_PER_DAY = 50;
const IP_PER_MINUTE = 30;

/* ---------- المسارات المسموحة في وضع التجربة ----------
   حاجات حسابية بحتة، مبتلمسش أي مفتاح ولا بيانات حد. أي حاجة تانية = 403. */
const ALLOWED = ["/api/tools/calc", "/api/tools/date", "/api/tools/uuid"];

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
    let start = i;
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

/* ---------- العدّادات ---------- */
async function count(env: any, scope: string, id: string, windowSec: number, max: number) {
  try {
    const v = await hit(env, { scope, id, windowSec, max });
    return { used: Number(v.count || 0), allowed: !!v.allowed, retryAfter: Number(v.retryAfter || 60), degraded: !!v.degraded };
  } catch (e) {
    /* لو Firestore وقع: بنمنع بدل ما نعدّي بلا سقف */
    return { used: max, allowed: false, retryAfter: 3600, degraded: true };
  }
}

/* ---------- المسار الوحيد: بيتم نداؤه من index.ts قبل بوابة الجلسة ----------
   بيرجّع Response لو الطلب بتاع وضع التجربة، وnull لو مالوش علاقة (يفوت زي ما هو). */
export async function demoRoute(req: Request, env: any, ip: string, url: URL): Promise<Response | null> {
  const path = url.pathname.replace(/\/+$/, "") || "/";
  const bearer = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
  const isIssue = path === "/api/demo-session";

  if (!isIssue && !isDemoToken(bearer)) return null;

  /* ---------- مفتاح الإيقاف: env واحد ---------- */
  if (!demoOn(env)) {
    return json({ error: "demo_off", message: "وضع التجربة متوقف دلوقتي. سجّل دخول عادي عشان تكمل." }, 503);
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
    return json({
      ok: true,
      token,
      expires_at: new Date(exp).toISOString(),
      quota: { session: SESSION_PER_DAY, global: GLOBAL_PER_DAY, global_used: global.used },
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

  /* ---------- التنفيذ: أدوات مجانية بحتة ---------- */
  if (path === "/api/tools/calc") {
    if (req.method !== "POST" && req.method !== "GET") return json({ error: "method_not_allowed" }, 405, headers);
    let expr = url.searchParams.get("q") || "";
    if (req.method === "POST") {
      try {
        const body: any = await req.json();
        expr = String((body && (body.expr || body.q || body.text)) || expr);
      } catch (e) { /* جسم مش JSON: نكمل بالـquery */ }
    }
    try {
      const value = calc(expr);
      return json({ ok: true, expr, value, mode: "demo" }, 200, headers);
    } catch (e: any) {
      return json({ error: "bad_expr", message: String((e && e.message) || "مسألة غير مفهومة") }, 400, headers);
    }
  }

  if (path === "/api/tools/date") {
    const now = new Date();
    return json({ ok: true, iso: now.toISOString(), cairo: now.toLocaleString("ar-EG", { timeZone: "Africa/Cairo" }), mode: "demo" }, 200, headers);
  }

  if (path === "/api/tools/uuid") {
    return json({ ok: true, id: crypto.randomUUID(), mode: "demo" }, 200, headers);
  }

  return json({ error: "demo_forbidden" }, 403, headers);
}
