// ردود JSON/HTML وCORS في مكان واحد — كل مسارات الـworker بتستعملها.
export const CORS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, content-type, x-device-id, x-device-secret, x-push-key, x-upsert",
  "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS",
};

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body == null ? null : body), {
    status,
    headers: { ...CORS, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}

export function html(body: string, status = 200): Response {
  return new Response(body, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "X-Robots-Tag": "noindex, nofollow",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export function text(body: string, status = 200, type = "text/plain; charset=utf-8"): Response {
  return new Response(body, { status, headers: { ...CORS, "Content-Type": type } });
}

export function preflight(): Response {
  return new Response(null, { status: 204, headers: CORS });
}

/* المسارات الحساسة: ممنوع يرجّع لها نجمة CORS. أي أصل تاني بياخد الرد من
   غير Access-Control-Allow-Origin، فالمتصفح بيمنع الصفحة تقراه.
   المسارات العامة (فورم · موقع منشور · API عامة · push · ask/search · oauth)
   بتفضل زي ما هي عن قصد لأن ناس برّه بتناديها. */
export const SENSITIVE_PATHS = [
  "/api/settings",
  "/api/permissions",
  "/api/roles",
  "/api/tokens",
  "/api/model",
  "/api/vision",
  "/jobs",
  "/schedules",
  "/smalldb",
  "/board",
  "/cf_publish",
  "/browser",
  "/automation",
];

export const CORS_ORIGINS = [
  "https://yy01035336255-svg.github.io",
  "https://core.yy01035336255.workers.dev",
  /* النطاق الرسمي بعد ما جيت هاب بقى بيحوّل عليه: من غيره كل نداء API
     من الموقع الرسمي بيتحطم CORS (preflight بيرجع من غير Allow-Origin). */
  "https://mr-youssef.pages.dev",
];

/* الطلبات اللي مش جاية من متصفح (مفيش Origin) مابتتأثرش — مفيش CORS أصلاً. */
export function tightenCors(req: Request, res: Response): Response {
  let path = "";
  try { path = new URL(req.url).pathname; } catch { return res; }
  const sensitive = SENSITIVE_PATHS.some((prefix) => path === prefix || path.indexOf(prefix + "/") === 0);
  if (!sensitive) return res;
  const origin = req.headers.get("origin") || "";
  if (!origin) return res;
  const headers = new Headers(res.headers);
  if (CORS_ORIGINS.indexOf(origin) !== -1) {
    headers.set("Access-Control-Allow-Origin", origin);
    headers.append("Vary", "Origin");
  } else {
    headers.delete("Access-Control-Allow-Origin");
  }
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}

export function clientIp(req: Request): string {
  const raw = req.headers.get("cf-connecting-ip") || req.headers.get("x-forwarded-for") || "";
  return String(raw).split(",")[0].trim() || "unknown";
}

export async function readJson(req: Request): Promise<Record<string, any>> {
  try {
    const body = await req.json();
    return body && typeof body === "object" ? body as Record<string, any> : {};
  } catch {
    return {};
  }
}

export function escapeHtml(value: string): string {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
