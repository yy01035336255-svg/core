/* ============================================================
   خدمة ملفات اللوحة وصفحة الأتمتة من أصل الـWorker
   ------------------------------------------------------------
   ليه؟ اللوحة والأكاديمية والمواقع المنشورة كلهم على نفس الأصل
   (yy01035336255-svg.github.io)، وتوكن الجلسة محفوظ في localStorage.
   أي صفحة على الأصل ده تقدر تقرا التوكن، وGitHub Pages مابيديش
   headers ولا frame-ancestors. فالملفات بتتخدم هنا من أصل الـWorker
   نفسه (core.yy01035336255.workers.dev) — أصل منفصل تمامًا.

   إزاي؟ الـWorker بيجيب الملفات من نفس مصدرها الحالي (GitHub Pages)
   مسار مسار، من قوائم مسموحة صريحة، ويرجّعها من أصل الـWorker مع
   headers حقيقية. مفيش تمرير عشوائي: academy/ و sites/ و أي مسار
   تاني مش في القوائم بيرجع 404، فمفيش حاجة تتنشر على الأصل الجديد.

   المسارات:
   • /app/         → اللوحة (index.html + assets/ + shared/ + أيقونات …)
   • /automation/  → صفحة الأتمتة (index.html + canvas/app/api/css)
   • /shared/  و  /assets/ على الجذر → الملفات اللي صفحة الأتمتة
     بتحمّلها من فوق مستوى مجلدها (brand.css, auth.js, logo.svg …)
   ملاحظة: POST /automation بيفضل رايح لمحرّك الأتمتة زي ما هو.
   ============================================================ */

import { demoPage } from "./preview-demo.ts";

/* مصدر الملفات الحالي (نفس الملفات اللي GitHub Pages بيخدمها) */
const PAGES_BASE = "https://yy01035336255-svg.github.io/core/";

interface Mount {
  /* ملفات بالاسم بالظبط ("" = الصفحة الرئيسية للمسار) */
  exact: string[];
  /* مجلدات كاملة */
  dirs: string[];
  /* أنماط بسيطة */
  pattern: RegExp[];
}

/* اللوحة تحت /app/ */
const APP_MOUNT: Mount = {
  exact: [
    "",
    "index.html",
    "version.json",
    "versions.json",
    "manifest.webmanifest",
    "sw.js",
    "favicon.ico",
    "agent/rules.json",
  ],
  dirs: ["assets/", "shared/"],
  pattern: [/^icon-\d+\.png$/, /^icon-maskable-\d+\.png$/],
};

/* صفحة الأتمتة تحت /automation/ */
const CANVAS_MOUNT: Mount = {
  exact: [
    "",
    "index.html",
    "canvas.css",
    "canvas.js",
    "app.js",
    "api.js",
    "manifest.webmanifest",
    /* بيانات التاب اللي الصفحة بتقراها */
    "brief.json",
    "inbox.json",
    "jobs.json",
    "latest.json",
  ],
  /* سجل العُقد: app.js بيستورد ./nodes/index.js اللي بيستورد باقي الموديولات */
  dirs: ["nodes/"],
  /* أيقونات الصفحة (manifest + favicon) */
  pattern: [/^icon(-[a-z0-9-]+)?\.(svg|png|webp)$/],
};

/* الملفات المشتركة اللي الصفحة بتحمّلها بمسار ../shared و ../assets */
const SHARED_MOUNT: Mount = {
  exact: ["favicon.ico", "manifest.webmanifest", "version.json", "versions.json", "sw.js"],
  dirs: ["shared/", "assets/", "agent/", "reports/"],
  pattern: [/^icon(-[a-z0-9-]+)?\.(png|svg|webp)$/],
};

/* صفحات المنصة اللي بتتخدم من نفس الأصل — نسخة موازية لـGitHub Pages.
   الصفحة بتتخدم بمجلدها كامل (index.html + ملفاتها + صفحاتها الفرعية). */
const PAGE_DIRS = [
  "academy", "academy-admin", "studio", "editor", "hub", "front", "permissions", "tokens",
  "pharmacy", "almostashar", "agent", "apps", "books", "code", "content", "data", "dev",
  "export", "files", "operations", "progress", "project", "rules", "stock", "storehouse",
  "syscheck", "terminal", "ui", "usage", "versions", "commands", "social",
  "vault-admin", "orbit-admin", "sources-admin",
];

/* أسماء مسارات الـWorker نفسها — ممنوع تتفسّر كملفات جذر.
   من غير السطر ده، أي مسار من مقطع واحد (زي /cf_publish و/forms و/jobs) كان بيتحول
   لملف جذر فبيرجع 405 Allow: GET, HEAD من serveStatic قبل ما الـrouter يشوفه. */
const WORKER_ROUTES = [
  "a11y", "readlink", "jobs", "forms", "board", "schedules", "smalldb", "mini-api",
  "site", "push", "cf_publish", "automation", "api", "oauth",
];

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
  "script-src 'self' https://cdn.jsdelivr.net https://cdn.sheetjs.com https://accounts.google.com https://apis.google.com https://www.gstatic.com",
  "style-src 'self' 'unsafe-inline' https:",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data: https:",
  "connect-src 'self' https: http: wss: data: blob:",
  "media-src 'self' data: blob: https:",
  "frame-src 'self' blob: data: https:",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
].join("; ");

/* الميكروفون والكاميرا والموقع مسموحين للصفحة نفسها بس (فيها إدخال صوتي)،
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
  /* CORP: محدش يقدر يضمّ ملفاتنا في صفحة تانية. مفيش COOP عشان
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

function allowedIn(mount: Mount, path: string): boolean {
  if (mount.exact.indexOf(path) !== -1) return true;
  for (const dir of mount.dirs) if (path.indexOf(dir) === 0) return true;
  for (const re of mount.pattern) if (re.test(path)) return true;
  return false;
}

function extOf(path: string): string {
  const name = path.split("/").pop() || "";
  const dot = name.lastIndexOf(".");
  return dot === -1 ? "" : name.slice(dot + 1).toLowerCase();
}

/* مسار مجلد (زي /agent/live/ أو /agent/connections/) مالوش امتداد، بس هو
   صفحة HTML. قبل كده كان بيتخدم application/octet-stream والمتصفح ينزّله
   بدل ما يفتحه. */
function isPagePath(path: string): boolean {
  const name = String(path || "").split("/").pop() || "";
  return name === "" || name.lastIndexOf(".") === -1;
}

function cacheControlFor(path: string): string {
  const ext = extOf(path);
  if (ext === "html" || isPagePath(path) || path === "sw.js" || path === "version.json" || path === "versions.json") {
    return "no-store";
  }
  if (ext === "png" || ext === "ico" || ext === "svg" || ext === "woff" || ext === "woff2") {
    return "public, max-age=3600";
  }
  return "public, max-age=300";
}

function redirectTo(location: string): Response {
  const h = baseHeaders();
  h.set("Location", location);
  h.set("Cache-Control", "no-store");
  return new Response(null, { status: 301, headers: h });
}

/* بيجيب الملف من GitHub Pages (مع كاش) ويرجّعه بهيدرزنا */
async function deliver(path: string, req: Request, ctx?: any, rawBranch: string = ""): Promise<Response> {
  const ext = extOf(path);
  const type = TYPES[ext] || (isPagePath(path) ? TYPES.html : "application/octet-stream");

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
    /* معاينة فرع: لو الصفحة لسه مش منشورة على GitHub Pages، بنجيبها من
       الفرع نفسه على raw.githubusercontent. الشرط بيجي من متغير بيئة
       (PAGES_RAW_BRANCH) اللي بيتحط على سكربت المعاينة بس — اللايف مابيشوفهوش. */
    if (!upstream.ok && upstream.status === 404 && rawBranch) {
      try {
        const raw = await fetch("https://raw.githubusercontent.com/yy01035336255-svg/core/" +
          encodeURIComponent(rawBranch) + "/" + path, { cf: { cacheTtl: 60 } } as any);
        if (raw.ok) upstream = raw;
      } catch { /* نكمل بالـ404 الأصلي */ }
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
  /* المواقع المنشورة بتتخدم من نفس أصل اللوحة، وتوكن الجلسة في localStorage.
     أي HTML منشور (من الموديل أو من عميل) كان يقدر يقرا التوكن. الـsandbox
     بيدي الصفحة أصلاً معزولاً: السكربتات بتشتغل، والجلسة مايتوصلهاش. */
  if (path.indexOf("files/published/") === 0) {
    headers.set("Content-Security-Policy", "sandbox allow-scripts allow-popups allow-forms allow-modals");
  }
  /* الصفحات المنشورة بقت في أصل معزول (sandbox)، فملفات assets/ وshared/
     بقت بتتحمّل من أصل مختلف — وCORP: same-origin كان بيمنعها فالسكربتات
     مابقتش تشتغل. الملفات دي عامة أصلاً (الريبو عام وGitHub Pages بيخدمها
     من غير CORP)، فبنسمح بتحميلها من أي أصل. باقي الملفات زي ما هي. */
  if (path.indexOf("assets/") === 0 || path.indexOf("shared/") === 0) {
    headers.set("Cross-Origin-Resource-Policy", "cross-origin");
  }
  const body = req.method === "HEAD" ? null : upstream.body;
  return new Response(body, { status: 200, headers });
}

/* ============================================================
   نقطة الدخول: بترجع Response لو المسار بتاعنا، أو null
   (null معناها: كمّل على مسارات الـWorker العادية)
   ============================================================ */
export async function serveStatic(req: Request, ctx?: any, env?: any): Promise<Response | null> {
  /* وضع المعاينة: الشاشات التلاتة بتتخدم من نسخة ثابتة ببيانات تجريبية،
     من غير أي نداء API ومن غير تسجيل دخول. بيتشغّل بمتغير PREVIEW_DEMO=1
     اللي بيتظبط على سكربت المعاينة بس — اللايف مابيشوفهوش. */
  if (String((env && env.PREVIEW_DEMO) || "") === "1") {
    let p = "";
    try { p = new URL(req.url).pathname; } catch { p = ""; }
    const demo = demoPage(p);
    if (demo !== null) {
      const h = baseHeaders();
      h.set("Content-Type", "text/html; charset=utf-8");
      h.set("Cache-Control", "no-store");
      h.set("X-Preview-Demo", "1");
      return new Response(req.method === "HEAD" ? null : demo, { status: 200, headers: h });
    }
  }
  /* فرع المعاينة (لو متظبط في البيئة) — بيستخدم كاحتياطي لو الصفحة
     لسه مش منشورة على GitHub Pages. اللايف مابيحطش المتغير ده. */
  const rawBranch = String((env && env.PAGES_RAW_BRANCH) || "").trim();
  const url = new URL(req.url);
  const pathname = url.pathname;

  const isRoot = pathname === "/" || pathname === "/index.html";
  const isApp = isRoot || pathname === "/app" || pathname.indexOf("/app/") === 0;
  const isCanvas = pathname === "/automation" || pathname.indexOf("/automation/") === 0;
  const seg0 = pathname.replace(/^\/+/, "").split("/")[0];

  /* /api/* ملك الـrouter (الخزنة · الموديل · المفاتيح · الصلاحيات) — ممنوع أي مجلد
     صفحة يمسكها، حتى لو حد ضاف مجلد اسمه api بعدين. الغلطة دي كسرت كل /api/* مرة.
     استثناء واحد: الصفحة نفسها على /api أو /api/ بالظبط (مفيش جزء بعدها) —
     غير كده لينك «APIs» في الهيدر كان بيرجع 401 JSON بدل الصفحة. */
  const isApiPage = pathname === "/api" || pathname === "/api/";
  if (seg0 === "api" && !isApiPage) return null;
  const isPage = (PAGE_DIRS.indexOf(seg0) !== -1 || isApiPage) && (pathname === "/" + seg0 || pathname.indexOf("/" + seg0 + "/") === 0);
  /* ملفات الجذر: أي ملف في الجذر يتخدم (مش HTML بس). platform.zip و platform.json
     وصفحة التقرير كانت بتشتغل على GitHub Pages وترجع 404 على أصل الـWorker.
     الممنوع بس: الدوت فايلز وأي اسم شكله سر. */
  /* مسار بمقطع واحد بينتهي بشرطة (زي /skills/ أو /castom/ أو /downloads/)
     بيتعامل زي نفسه من غير الشرطة. قبل كده serveStatic كان بيرجّع null
     والراوتر يرد 404، وأي لينك قديم فيه شرطة كان بيقع. */
  const oneSegmentSlash = pathname.length > 1 && pathname.endsWith("/") &&
    pathname.replace(/^\/+/, "").replace(/\/+$/, "").indexOf("/") === -1;
  const rootFile = (oneSegmentSlash ? pathname.slice(0, -1) : pathname).replace(/^\/+/, "");
  const ROOT_DENY = /^(\.|.*\.(env|pem|key|p12|pfx|kdbx)$|.*(secret|token|password|credential|private).*|id_rsa.*)/i;
  const isRootFile = rootFile.indexOf("/") === -1 && rootFile !== "" && !ROOT_DENY.test(rootFile) &&
    WORKER_ROUTES.indexOf(rootFile) === -1;
  const isShared = isRootFile || pathname.indexOf("/shared/") === 0 || pathname.indexOf("/assets/") === 0 ||
    pathname.indexOf("/agent/") === 0 || pathname.indexOf("/reports/") === 0;

  if (!isApp && !isCanvas && !isPage && !isShared) return null;

  /* POST /automation بيفضل رايح لمحرّك الأتمتة */
  if (isCanvas && req.method !== "GET" && req.method !== "HEAD") return null;

  if (req.method !== "GET" && req.method !== "HEAD") {
    return textResponse("method_not_allowed", 405, { Allow: "GET, HEAD" });
  }

  /* من غير سلاش → بالسلاش (بس للـGET عشان محرّك الأتمتة مايتأثرش) */
  if (pathname === "/app") return redirectTo("/app/" + (url.search || ""));
  if (pathname === "/automation") return redirectTo("/automation/" + (url.search || ""));
  if (isPage && pathname === "/" + seg0) return redirectTo("/" + seg0 + "/" + (url.search || ""));

  let decoded: string;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return textResponse("bad_path", 400);
  }

  const norm = normalizePath(decoded);
  if (norm === null) return textResponse("bad_path", 400);

  if (isPage) return await deliver(norm === seg0 ? seg0 + "/index.html" : norm, req, ctx, rawBranch);

  let mount: Mount;
  let rel: string;
  if (isApp) {
    mount = APP_MOUNT;
    rel = norm.replace(/^app\/?/, "");
  } else if (isCanvas) {
    mount = CANVAS_MOUNT;
    rel = norm.replace(/^automation\/?/, "");
  } else {
    mount = SHARED_MOUNT;
    rel = norm;
  }

  if (!allowedIn(mount, rel) && !(mount === SHARED_MOUNT && isRootFile)) return textResponse("not_found", 404);
  if (rel === "") rel = "index.html";

  /* الملف بيتجاب من مساره في المستودع */
  const source = isApp ? rel : isCanvas ? "automation/" + rel : rel;
  const served = await deliver(source, req, ctx, rawBranch);
  /* المسار اللي كان بشرطة وطلع مش موجود: نرجّعه للراوتر (404 بتاعه)
     بدل ما نرد 404 نصي من هنا. */
  if (oneSegmentSlash && served.status === 404) return null;
  return served;
}

/* للفحص المحلي */
export const __test = { normalizePath, allowedIn, CSP, PERMISSIONS, baseHeaders, APP_MOUNT, CANVAS_MOUNT, SHARED_MOUNT, PAGE_DIRS };
