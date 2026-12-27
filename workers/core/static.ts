/* ============================================================
   خدمة اللوحة من أصل الـWorker — /app/
   ------------------------------------------------------------
   ليه؟ اللوحة والأكاديمية والمواقع المنشورة كلهم على نفس الأصل
   (yy01035336255-svg.github.io)، وتوكن الجلسة محفوظ في localStorage.
   أي صفحة على الأصل ده تقدر تقرا التوكن، وGitHub Pages مابيديش
   headers ولا frame-ancestors. فاللوحة بتتخدم هنا من أصل الـWorker
   نفسه (core.yy01035336255.workers.dev) — أصل منفصل تمامًا،
   والتوكن بتاعه مابقاش مقروء من الأكاديمية ولا من المواقع المنشورة.

   إزاي؟ الـWorker بيجيب ملفات اللوحة من نفس مصدرها الحالي (GitHub Pages)
   مسار مسار، من قائمة مسموحة صريحة، ويرجّعها من أصل الـWorker مع
   headers حقيقية. مفيش تمرير عشوائي: academy/ و sites/ و أي مسار
   تاني مش في القائمة بيرجع 404، فمفيش حاجة تتنشر على الأصل الجديد.

   ملاحظة: الصفحة نفسها فيها meta CSP؛ الهيدر هنا بيضيف اللي الـmeta
   مابيوصلهوش (frame-ancestors) وبيقفل base-uri/object-src.
   ============================================================ */

/* مصدر ملفات اللوحة الحالي (نفس الملفات اللي GitHub Pages بيخدمها) */
const PAGES_BASE = "https://yy01035336255-svg.github.io/core/";

/* ملفات اللوحة بس — بالاسم أو بالمجرد بادئة مجلد */
const ALLOW_EXACT = [
  "",                    // /app/ → index.html
  "index.html",
  "version.json",
  "versions.json",
  "manifest.webmanifest",
  "sw.js",
  "auth_v5.js",
  "favicon.ico",
  "agent/rules.json",
  /* بيانات تاب الأتمتة اللي التطبيق بيقراها بمسار نسبي */
  "automation/brief.json",
  "automation/inbox.json",
  "automation/jobs.json",
  "automation/latest.json",
];
const ALLOW_PREFIX = ["assets/", "shared/"];
const ALLOW_PATTERN = [/^icon-\d+\.png$/, /^icon-maskable-\d+\.png$/];

const TYPES: Record<string, string> = {
  html: "text/html; charset=utf-8",
  js: "text/javascript; charset=utf-8",
  mjs: "text/javascript; charset=utf-8",
  css: "text/css; charset=utf-8",
  json: "application/json; charset=utf-8",
  webmanifest: "application/manifest+json; charset=utf-8",
  svg: "image/svg+xml",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  ico: "image/x-icon",
  txt: "text/plain; charset=utf-8",
  woff: "font/woff",
  woff2: "font/woff2",
  ttf: "font/ttf",
  map: "application/json; charset=utf-8",
  wasm: "application/wasm",
  xml: "application/xml; charset=utf-8",
};

/* سياسة المحتوى: نفس مصادر الـmeta في index.html (عشان اللوحة متتكسرش)
   + اللي الـmeta مابيوصلهوش: frame-ancestors 'none'، base-uri، object-src. */
const CSP = [
  "default-src 'self'",
  "base-uri 'none'",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "form-action 'self' https:",
  "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://cdn.jsdelivr.net https://cdn.sheetjs.com https://accounts.google.com https://apis.google.com https://www.gstatic.com",
  "style-src 'self' 'unsafe-inline' https:",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data: https:",
  "connect-src 'self' https: http: wss: data: blob:",
  "media-src 'self' data: blob: https:",
  "frame-src 'self' blob: data: https:",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
].join("; ");

/* الميكروفون والكاميرا والموقع مسموحين للوحة نفسها بس (فيها إدخال صوتي)،
   والباقي مقفول. */
const PERMISSIONS = [
  "accelerometer=()",
  "autoplay=(self)",
  "camera=(self)",
  "clipboard-read=(self)",
  "clipboard-write=(self)",
  "display-capture=(self)",
  "fullscreen=(self)",
  "geolocation=(self)",
  "gyroscope=()",
  "hid=()",
  "magnetometer=()",
  "microphone=(self)",
  "midi=()",
  "payment=()",
  "serial=()",
  "usb=()",
].join(", ");

function baseHeaders(): Headers {
  const h = new Headers();
  h.set("Content-Security-Policy", CSP);
  h.set("X-Frame-Options", "DENY");
  h.set("X-Content-Type-Options", "nosniff");
  /* أصل الصفحة بس في الـReferer (من غير مسار ولا باراميترز)، لأن مفاتيح
     جوجل/فايربيز كتير منها مقيّد بالـreferrer — no-referrer كان هيقطعها. */
  h.set("Referrer-Policy", "strict-origin-when-cross-origin");
  h.set("Permissions-Policy", PERMISSIONS);
  /* CORP: محدش يقدر يضمّ ملفات اللوحة في صفحة تانية. مفيش COOP عشان
     مسار دخول جوجل (popup) مايتكسرش. */
  h.set("Cross-Origin-Resource-Policy", "same-origin");
  h.set("Strict-Transport-Security", "max-age=31536000");
  h.set("X-Core-App", "1");
  return h;
}

function textResponse(message: string, status: number, extra?: Record<string, string>): Response {
  const h = baseHeaders();
  h.set("Content-Type", "text/plain; charset=utf-8");
  h.set("Cache-Control", "no-store");
  if (extra) for (const k of Object.keys(extra)) h.set(k, extra[k]);
  return new Response(message + "\n", { status, headers: h });
}

/* تنضيف المسار: من غير ./ و .. و // — وأي محاولة خروج بترجع null */
function normalizePath(raw: string): string | null {
  const parts = String(raw || "").split("/");
  const out: string[] = [];
  for (const part of parts) {
    if (part === "" || part === ".") continue;
    if (part === "..") {
      if (!out.length) return null;
      out.pop();
      continue;
    }
    if (part.indexOf("\0") !== -1) return null;
    out.push(part);
  }
  return out.join("/");
}

function isAllowed(path: string): boolean {
  if (ALLOW_EXACT.indexOf(path) !== -1) return true;
  for (const prefix of ALLOW_PREFIX) if (path.indexOf(prefix) === 0) return true;
  for (const re of ALLOW_PATTERN) if (re.test(path)) return true;
  return false;
}

function extOf(path: string): string {
  const name = path.split("/").pop() || "";
  const dot = name.lastIndexOf(".");
  return dot === -1 ? "" : name.slice(dot + 1).toLowerCase();
}

function cacheControlFor(path: string): string {
  const ext = extOf(path);
  if (ext === "html" || path === "" || path === "sw.js" || path === "version.json" || path === "versions.json") {
    return "no-store";
  }
  if (ext === "png" || ext === "ico" || ext === "svg" || ext === "woff" || ext === "woff2") {
    return "public, max-age=3600";
  }
  return "public, max-age=300";
}

/* ============================================================
   الطلب: /app/<مسار> → ملف اللوحة
   ============================================================ */
export async function serveApp(req: Request, ctx?: any): Promise<Response> {
  const url = new URL(req.url);

  if (req.method !== "GET" && req.method !== "HEAD") {
    return textResponse("method_not_allowed", 405, { Allow: "GET, HEAD" });
  }

  /* /app من غير سلاش → /app/ */
  if (url.pathname === "/app") {
    const h = baseHeaders();
    h.set("Location", "/app/" + (url.search || ""));
    h.set("Cache-Control", "no-store");
    return new Response(null, { status: 301, headers: h });
  }

  let decoded: string;
  try {
    decoded = decodeURIComponent(url.pathname.replace(/^\/app\/?/, ""));
  } catch {
    return textResponse("bad_path", 400);
  }

  const norm = normalizePath(decoded);
  if (norm === null) return textResponse("bad_path", 400);
  if (!isAllowed(norm)) return textResponse("not_found", 404);

  const path = norm === "" ? "index.html" : norm;
  const ext = extOf(path);
  const type = TYPES[ext] || "application/octet-stream";

  /* كاش الـWorker: بنجيب من GitHub Pages مرة ونخدم من الكاش بعدها */
  const cacheKey = new Request("https://core.yy01035336255.workers.dev/__app/" + path, { method: "GET" });
  let cached: Response | null = null;
  try {
    cached = await caches.default.match(cacheKey);
  } catch {
    cached = null;
  }

  let upstream: Response | null = cached;
  if (!upstream) {
    try {
      upstream = await fetch(PAGES_BASE + path, {
        cf: { cacheTtl: 300, cacheEverything: true },
      } as any);
    } catch {
      return textResponse("upstream_unreachable", 502);
    }
    if (!upstream.ok) {
      /* 404 من المصدر = الملف مش موجود. أي حاجة تانية = مشكلة مؤقتة. */
      return textResponse(upstream.status === 404 ? "not_found" : "upstream_error", upstream.status === 404 ? 404 : 502);
    }
    if (cacheControlFor(path) !== "no-store" && ctx && typeof ctx.waitUntil === "function") {
      try {
        const copy = new Response(upstream.clone().body, upstream);
        ctx.waitUntil(caches.default.put(cacheKey, copy));
      } catch {
        /* الكاش مش حرج */
      }
    }
  }

  const headers = baseHeaders();
  headers.set("Content-Type", type);
  headers.set("Cache-Control", cacheControlFor(path));
  headers.set("X-Content-Type-Options", "nosniff");

  const body = req.method === "HEAD" ? null : upstream.body;
  return new Response(body, { status: 200, headers });
}

/* بيتنده من غير طلب — للفحص المحلي */
export const __test = { normalizePath, isAllowed, CSP, PERMISSIONS, baseHeaders };
