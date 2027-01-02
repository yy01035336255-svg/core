#!/usr/bin/env node
/* ============================================================
   تجهيز مجلد النشر — مستر يوسف
   ------------------------------------------------------------
   بعد البناء، بيلف الملفات اللي الموقع محتاجها بس ويحطها في dist/:
   الصفحة، الأصول، الأيقونات، المانيفست، عامل الخدمة، الصفحات الجاهزة،
   ومعاهم مجلدات hub/ و studio/ و ui/ (أدوات مستقلة ليها صفحتها).
   الاستخدام: node build/pack.mjs
   ============================================================ */
import { rmSync, mkdirSync, cpSync, existsSync, readdirSync, statSync, readFileSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { zipDist } from "./zip.mjs";
import { fileURLToPath } from "node:url";
import * as esbuild from "esbuild";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
/* DIST_DIR: مجلد النشر. الافتراضي dist، وبنستخدم dist-cf لنسخة
   Cloudflare Pages (من غير تحويل جيت هاب) عشان البناءين ما يدوسوش على بعض. */
const dist = process.env.DIST_DIR ? join(root, String(process.env.DIST_DIR)) : join(root, "dist");

rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });

const files = ["index.html", "404.html", "manifest.webmanifest", "sw.js", "version.json", "versions.json", "progress.json"];
const dirs = ["suite", "almostashar", "assets", "sites", "hub", "studio", "ui", "export", "data", "project", "shared", "agent", "stock", "books", "operations", "content", "front", "code", "automation", "files", "dev", "progress", "api", "versions", "apps", "reports", "rules", "syscheck", "usage", "academy", "academy-admin", "academy-site", "terminal", "editor", "training", "storehouse", "pharmacy", "permissions", "tokens", "api-docs", "commands", "downloads", "social", "skills", "castom", "tools", "keys-needed", "devtools", "bots", "video"];
const icons = readdirSync(root).filter((name) => /^icon-.*\.(png|svg)$/.test(name));

let count = 0;
for (const file of files) {
  const from = join(root, file);
  if (!existsSync(from)) { console.error("ناقص: " + file); process.exit(1); }
  cpSync(from, join(dist, file));
  count += 1;
}
for (const dir of dirs) {
  const from = join(root, dir);
  if (!existsSync(from)) continue;
  cpSync(from, join(dist, dir), { recursive: true });
  count += readdirSync(from).length;
}

/* ===== favicon.ico على الجذر =====
   المتصفح (وبعض أدوات المراجعة) بيطلب /favicon.ico من جذر الموقع لوحده،
   وغيابه = ٤٠٤ في الكونسول. الملف هنا جوه الكود نفسه: ٣٢×٣٢ من أيقونة
   المنصة، ملفوفة في صيغة ICO وقت البناء — فمفيش ملف ثنائي محتاج رفع،
   والنسخة اللي بتتنشر هي نفسها اللي في المستودع. */
const FAVICON_PNG_B64 = "iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAACXBIWXMAAAABAAAAAQBPJcTWAAAAIGNIUk0AAHomAACAhAAA+gAAAIDoAAB1MAAA6mAAADqYAAAXcJy6UTwAAASySURBVHicvVddaBxVGD135u7Obnaz25rUhfqL1Uik8SVVsUXEmtYixopFA+1LQYtt3fisjyIiiCJWDW1AqDSPFWmtJApFivrQpsa2thaCpTQJaJrNdjfZJPs3c/3uZGZ3dnc2Owkms7Azc//O/c79zp17GBQGGEKFj+vhrq33hTs3H1I0/0swjHYAHIL+hfwr34Xz3XysvZtNSmWiCMauG7n8D5nL1/vmf7k4jqKuUpnOJThrWae37n91X2Bj7KvsbCaay+XkEKgBdw7uVu9oJyonxSnMDq6qHeufeeJQ8OEH48mTgwPizozKZeQSXIttGJhNTAOqUmRgKhNgcLnkmK4VjdoQbYVCQS9MJ6OhDXedWL9nF5LHvx3goa6t9wY3xvpnEtOCcVVOnP9PUVe3YxQYF6pqZFIp1hxrPRbc1nmOh7d09BLtTRS5Tp3UVQJ3jAcFTNGzmbmmUMejvVz1+7oXaM1pdspqg9vtiAqlWCwi6Pd3UxIabVYtWwtwG8tUkiHapMxU+cxWAF4jP6+TLLURCq/ssJLIsTKGrCJeUbBMcGHtNswWneflQal/BQNeaZdwuWIBm1pj5vuN25PQOLeqPeaGRR93yMNz5FxRsJBdwM7HHjerro6dQlNzBEXD8JiYdgrYDCx28ZRwDIvUMVLt61u2mT0/++l7LCYygwGjYWIKxzuXg1WooF7kdKkkYJ2iTKbu4J1du/HUA5vM8t7nX8QXg9+hORKlTV8hdRmlCGvAK1JOgJdDR01jJ50GAc/l8whpfry3uwfvv9yDG9OTZtNPe/ZTuYa+s4OYyc4j6PPRR1apA17JDK/VZiW4ZEZGfTdF91rn0zjwbBceirYipeew75MPzW1t6IOP8dEre3HguZ3o//lHnDz/GyZTKdrdWYnuCvAaBkQVA06p0U8hkPT8HE7/cQETyQQObn8BT97/CPZu32FOMKRq+PXWKI6eHcLIzb+RmsuYxwxTpjXgDgaEzUAdcGenfKGAm4lJ/DUxhjOXhvH1m3Ec3tFtdjv15zDeOPY50gQc8GvwqWopp1zBHatedeKpLyE5oEbHh1CzhlmSYPybfrS9e49ZFz9+FNlCHi1SirreOHILzNqIygw00q/skKevWFgL4J+p2zg9csGs+zcxhZboOhSozjXh6uyErgw02ozkn05R+ojqoUu/m+8+n5/KDI/gwhGsKO+EdrGXnZBUjgBJ7dr4LbM64Peb2vcMbjMgk1CgLDcv4PagjJRRKOrm+5IJ57KMzllUfguW+UktHTyXA+4QnSVDO3SXSSwBXneH8wJuqcRmQGfyMLqW4GUGDE6LOUqP7dbisDUBp0LpO+jrOcrJLp0hx9JOpsGQhmQNwCFIMj7OVT1P2OTVjpBdepscS1CaBshz+6qAl96JeF3RmiLz6YtXjnAyihPk1d6Sdkk6FrIHReJGhdOaifJduJRVt6v+5lt1giLXCZyHIhFkp6YPZkeujnPpUqVRlF6N7NKX5Fii0jSUIyjf6x0ynO1cTS1dcs2Jdq6FIjMEHk8PnTtBG4kqk1CXLlUaRenVwpvbDvv80p4LsudiMSfctuoqILH0xHTbnqeHL/dlR66NSXCJ/R/3muZBkuoRKgAAAABJRU5ErkJggg==";
const faviconPng = Buffer.from(FAVICON_PNG_B64, "base64");
const faviconIco = Buffer.alloc(22);
faviconIco.writeUInt16LE(0, 0);   // reserved
faviconIco.writeUInt16LE(1, 2);   // type = icon
faviconIco.writeUInt16LE(1, 4);   // 1 image
faviconIco[6] = 32;               // width
faviconIco[7] = 32;               // height
faviconIco[8] = 0;                // palette
faviconIco[9] = 0;                // reserved
faviconIco.writeUInt16LE(1, 10);  // planes
faviconIco.writeUInt16LE(32, 12); // bits per pixel
faviconIco.writeUInt32LE(faviconPng.length, 14);
faviconIco.writeUInt32LE(22, 18); // data starts right after the directory
writeFileSync(join(dist, "favicon.ico"), Buffer.concat([faviconIco, faviconPng]));

// ملفات الجافاسكريبت الأصلية مش محتاجة تتنشر: الباندل لوحده هو اللي بيشتغل
const builtAssets = join(dist, "assets");
if (existsSync(builtAssets)) {
  for (const name of readdirSync(builtAssets)) {
    if (!name.endsWith(".js")) continue;
    if (name === "bundle.min.js") continue;
    /* طبقة Firebase بتتحمّل كملف مستقل مع كل صفحة (مش جوه الباندل)
       + backend-config.js: shared/auth.js بيحمّله قبل الباندل، وصفحة الأتمتة
         مش بتحمّل الباندل فمحتاجاه فعلاً (كان بيتنسخ وبيتمسح هنا = 404) */
    if (name === "sb-compat.js" || name === "fb-rest.js" || name === "data-api.js" || name === "latin-digits.js" || name === "a11y-queue.js" || name === "backend-config.js") continue;
    /* محرّك المشاريع: شاشة الوكيل بتحمّله عند الطلب بس (مش عايزين الباندل كله
       على صفحة الوكيل)، فلو اتشال هنا بيبقى 404 والمشاريع مش هتتبني */
    if (name === "agent-plan.js" || name === "agent-exec.js") continue;
    /* agentbuild.js: agent/build.html بيحمّله في الصفحة · fb.js: assets/a11y-queue.js
       بيحمّله وقت الطلب — الاتنين كانوا بيتمسحوا من dist فالصفحة كانت بتاخد 404 */
    if (name === "agentbuild.js" || name === "fb.js") continue;
    /* الشريط العائم: الصفحات المستقلة (stock, apps, hub...) بتحمّله كملف
       مستقل لأنها مش بتحمّل الباندل. لو اتشال من dist بيبقى 404 والإيجنت
       مايظهرش برّه اللوحة. */
    if (name === "agentbar.js") continue;
    /* chat-quick.js: طبقة التحية والبحث في شات المنصة — بتحمّلها index.html
       كملف مستقل، فلو اتشالت من dist بتبقى 404 والشات بيرجع لسلوك app.js. */
    if (name === "chat-quick.js") continue;
    /* boot.js و extras.js: كانوا سكربتات مضمّنة في index.html واتنقلوا لملفات
       عشان CSP من غير unsafe-inline — لازم يتنشروا مع الباندل، وإلا 404
       والصفحة تفتح ناقصة. */
    if (name === "boot.js" || name === "extras.js") continue;
    rmSync(join(builtAssets, name));
  }
}
for (const icon of icons) {
  cpSync(join(root, icon), join(dist, icon));
  count += 1;
}

// نسخة قديمة من الستايل/السكريبتات مش محتاجة تتنشر
for (const stale of ["assets/styles.css"]) {
  const path = join(dist, stale);
  if (existsSync(path)) rmSync(path);
}

// ===== PWA لكل موقع: مانيفست + عامل خدمة + أيقونة بلون القسم =====
const SITES = [
  { dir: "academy", ar: "الأكاديمية", short: "الأكاديمية", color: "#111111", label: "أكاديمية" },
  { dir: "stock", ar: "المخزون والبيع", short: "المخزون", color: "#0f6b57", label: "مخزون" },
  { dir: "books", ar: "الحسابات", short: "الحسابات", color: "#0e7490", label: "حساب" },
  { dir: "operations", ar: "التشغيل", short: "التشغيل", color: "#b45309", label: "تشغيل" },
  { dir: "content", ar: "المحتوى", short: "المحتوى", color: "#7c3aed", label: "محتوى" },
  { dir: "agent", ar: "الإيجنت", short: "الإيجنت", color: "#1d4ed8", label: "إيجنت" },
  { dir: "code", ar: "البرمجة", short: "البرمجة", color: "#4338ca", label: "برمجة" },
  { dir: "automation", ar: "الأتمتة", short: "الأتمتة", color: "#047857", label: "أتمتة" },
  { dir: "files", ar: "الملفات", short: "الملفات", color: "#0f766e", label: "ملفات" },
  { dir: "data", ar: "البيانات", short: "البيانات", color: "#475569", label: "بيانات" },
  { dir: "dev", ar: "المطوّر", short: "المطوّر", color: "#0369a1", label: "مطور" },
  { dir: "progress", ar: "المتابعة", short: "المتابعة", color: "#be123c", label: "متابعة" },
  { dir: "api", ar: "APIs", short: "APIs", color: "#1d4ed8", label: "API" },
  { dir: "front", ar: "الباب الواحد", short: "الباب الواحد", color: "#111827", label: "باب" }
];

const SW = `/* عامل الخدمة — بيخلي الموقع يفتح من الشاشة الرئيسية ويفتح أوفلاين */
var CACHE = "core-site-v1";
self.addEventListener("install", function () { self.skipWaiting(); });
self.addEventListener("activate", function (event) { event.waitUntil(self.clients.claim()); });
self.addEventListener("fetch", function (event) {
  var url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.origin !== location.origin) return;
  event.respondWith(
    fetch(event.request).then(function (res) {
      var copy = res.clone();
      caches.open(CACHE).then(function (cache) { cache.put(event.request, copy); }).catch(function () {});
      return res;
    }).catch(function () { return caches.match(event.request); })
  );
});
`;

const iconSvg = (site) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" role="img" aria-label="${site.short}">
  <rect width="512" height="512" rx="112" fill="${site.color}"/>
  <text x="256" y="316" text-anchor="middle" font-family="'Noto Naskh Arabic','Noto Sans Arabic','Segoe UI',system-ui,sans-serif" font-size="150" font-weight="700" fill="#ffffff">${site.label}</text>
</svg>
`;

const inject = (file, before, tag, where) => {
  let html = readFileSync(file, "utf8");
  if (html.includes(tag.slice(0, 40))) return false;
  const at = where === "last" ? html.lastIndexOf(before) : html.indexOf(before);
  if (at < 0) return false;
  writeFileSync(file, html.slice(0, at) + tag + html.slice(at));
  return true;
};

let pwaCount = 0;
for (const site of SITES) {
  const target = join(dist, site.dir);
  if (!existsSync(target) || !existsSync(join(target, "index.html"))) continue;
  writeFileSync(join(target, "manifest.webmanifest"), JSON.stringify({
    name: site.ar + " — مستر يوسف",
    short_name: site.short,
    description: "أداة من لوحة مستر يوسف — " + site.ar,
    lang: "ar",
    dir: "rtl",
    start_url: "./",
    scope: "./",
    display: "standalone",
    background_color: "#f5f5f2",
    theme_color: site.color,
    icons: site.dir === "academy"
      ? [
          { src: "assets/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
          { src: "assets/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
          { src: "assets/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" }
        ]
      : [
          { src: "icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
          { src: "../hub/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
          { src: "../hub/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" }
        ]
  }, null, 2) + "\n");
  /* الأكاديمية عندها عامل خدمة خاص بيها (academy/sw.js) بيحفظ كل الملفات
     من أول زيارة — مش بنكتب عليه العامل العام. */
  if (site.dir !== "academy") writeFileSync(join(target, "sw.js"), SW);
  writeFileSync(join(target, "icon.svg"), iconSvg(site));
  inject(join(target, "index.html"), "</head>", '<link rel="manifest" href="manifest.webmanifest">\n<link rel="apple-touch-icon" href="' + (site.dir === "academy" ? "assets/icons/icon-192.png" : "../hub/icon-180.png") + '">\n');
  inject(join(target, "index.html"), "</body>", '<script>if("serviceWorker" in navigator){addEventListener("load",function(){navigator.serviceWorker.register("./sw.js").catch(function(){});});}</script>\n', "last");
  pwaCount += 1;
}
if (existsSync(join(dist, "hub", "index.html"))) {
  inject(join(dist, "hub", "index.html"), "</head>", '<link rel="apple-touch-icon" href="icon-180.png">\n');
  inject(join(dist, "hub", "index.html"), "</body>", '<script>if("serviceWorker" in navigator){addEventListener("load",function(){navigator.serviceWorker.register("./sw.js").catch(function(){});});}</script>\n', "last");
  pwaCount += 1;
}
count += pwaCount * 3;

// ===== توحيد ?v= على كل صفحات dist =====
// المصدر فيه نسخ قديمة كتير (1.0.0 / 1.0.5 / 3.99.3 …) — بنوحّدها هنا على رقم الإصدار
// الحالي، فالكاش بيتكسر صح لكل الملفات في كل نشر من غير ما نلمس ٣٦ صفحة في المستودع.
const currentVersion = JSON.parse(readFileSync(join(dist, "version.json"), "utf8")).version;

/* ===== health.json: بيتولّد مع كل بناء =====
   الـworkflow اللي كان بيفحص كل نص ساعة اتوقف بطلب المستخدم (كان بيعمل commit
   على main كل مرة). فبدل ما الملف يفضل قديم من ٢٥/١٢، بنكتبه هنا وقت البناء:
   رقم النسخة هو النسخة المنشورة فعلًا، والوقت هو وقت البناء.
   ملاحظة صريحة: ده **مش** فحص حي — الفحص الحي بيعمله اللي بيقرا الملف. */
const healthPath = join(dist, "assets", "health.json");
try {
  const builtAt = new Date().toISOString();
  writeFileSync(healthPath, JSON.stringify({
    checked_at: builtAt,
    source: "build",
    build_version: currentVersion,
    live_version: currentVersion,
    status: "ok",
    note: "من بناء النشر: النسخة اللي في الملف هي النسخة المنشورة فعلًا. الفحص الحي (كود الموقع / الـworker) بيتم وقت القراءة، مش هنا."
  }) + "\n");
  console.log("health.json — نسخة " + currentVersion + " (" + builtAt + ")");
} catch (error) {
  console.error("health.json ماتكتبش: " + ((error && error.message) || error));
}
const htmlFiles = [];
(function collect(dir) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) collect(full);
    else if (name.endsWith(".html")) htmlFiles.push(full);
  }
})(dist);
let vTouched = 0;
let vRewrites = 0;
for (const file of htmlFiles) {
  const before = readFileSync(file, "utf8");
  const after = before.replace(/([?&]v=)[0-9][0-9.]*/g, (m, prefix) => { vRewrites += 1; return prefix + currentVersion; });
  if (after !== before) { writeFileSync(file, after); vTouched += 1; }
}
console.log("توحيد ?v= — " + currentVersion + ": " + vRewrites + " رابط في " + vTouched + " صفحة");

/* ===== الشريط العائم في كل صفحة =====
   الإيجنت لازم يكون موجود في أي شاشة يفتحها، مش في اللوحة بس. بنحقن
   ملف واحد (assets/agentbar.js) في كل صفحة HTML في dist، وبمسار
   متحسوب من عمق الصفحة. الصفحة الرئيسية بتاخده جوه الباندل أصلًا. */
let barPages = 0;
for (const file of htmlFiles) {
  const rel = file.slice(dist.length + 1).split(/[\\/]/);
  const depth = rel.length - 1;
  if (depth === 0 && rel[0] === "index.html") continue;
  const before = readFileSync(file, "utf8");
  if (before.indexOf("agentbar.js") !== -1) continue;
  if (before.indexOf("</body>") === -1) continue;
  const tag = '<script src="' + "../".repeat(depth) + "assets/agentbar.js?v=" + currentVersion + '" defer></script>';
  /* آخر </body> في الملف هو الحقيقي — الأول ممكن يكون جوه سترينج جافاسكريبت
     (صفحة code/ فيها قالب HTML جوه السكربت، والحقن جواها كان بيقفل السكربت). */
  const cut = before.lastIndexOf("</body>");
  writeFileSync(file, before.slice(0, cut) + tag + "\n" + before.slice(cut));
  barPages += 1;
}
console.log("الشريط العائم محقون في " + barPages + " صفحة");

/* ===== أيقونة التاب لكل صفحة =====
   الصفحات اللي مفيهاش <link rel="icon"> بتخلّي المتصفح يطلب /favicon.ico من
   جذر الدومين (مش موجود) → ٤٠٤ في الكونسول وتاب من غير أيقونة. بنحقن أيقونة
   مربّعة بنفس حساب المسار بتاع الشريط العائم، فالصفحة بتشيل طلب الـfavicon
   الافتراضي خالص. */
/* تحويل جيت هاب: بناء جيت هاب بس هو اللي بيحقن السطر ده (GITHUB_REDIRECT=1)،
   فبناء كلاودفلير بيفضل من غير أي تحويل. الشرط على الـhostname بيمنع أي حلقة
   لو الصفحة اتفتحت من mr-youssef.pages.dev نفسها. */
const GITHUB_REDIRECT = process.env.GITHUB_REDIRECT === "1";
/* جيت هاب بيخدم الريبو تحت /core، وكلاودفلير بيخدم من الجذر — فبنشيل
   مقدمة /core قبل التحويل، وإلا الصفحة بتوصل 404 على الدومين الجديد. */
const redirectTag = '<script>if(location.hostname.endsWith("github.io")){var p=location.pathname.replace(/^\\/core(?=\\/|$)/,"")||"/";location.replace("https://mr-youssef.pages.dev"+p+location.search+location.hash);}</script>\n';
let iconPages = 0;
let redirectPages = 0;
for (const file of htmlFiles) {
  const rel = file.slice(dist.length + 1).split(/[\\/]/);
  const depth = rel.length - 1;
  let before = readFileSync(file, "utf8");
  let changed = false;
  if (GITHUB_REDIRECT && before.indexOf("mr-youssef.pages.dev") === -1) {
    const cut0 = before.indexOf("</head>");
    if (cut0 !== -1) {
      before = before.slice(0, cut0) + redirectTag + before.slice(cut0);
      redirectPages += 1;
      changed = true;
    }
  }
  if (!/<link[^>]+rel=["'](?:shortcut )?icon/i.test(before)) {
    const cut = before.indexOf("</head>");
    if (cut !== -1) {
      const tag = '<link rel="icon" type="image/png" sizes="192x192" href="' + "../".repeat(depth) + 'icon-192.png">\n';
      before = before.slice(0, cut) + tag + before.slice(cut);
      iconPages += 1;
      changed = true;
    }
  }
  if (changed) writeFileSync(file, before);
}
console.log("أيقونة التاب محقونة في " + iconPages + " صفحة");
if (GITHUB_REDIRECT) console.log("تحويل جيت هاب محقون في " + redirectPages + " صفحة");

/* ---------- تجميع عُقد الأتمتة في ملف واحد ----------
   automation/nodes/index.js فيه ~٢٠٠ سطر import، وكل عقدة ملف لوحدها، فالصفحة
   كانت بتطلب ٥٣٣ ملف وتاخد ٣.٣ ثانية قبل ما تشتغل. بنلفّها كلها في ملف واحد
   هنا وقت البناء؛ الاستيراد نفسه ما اتغيرش، فكل حاجة بتستورد nodes/index.js
   بتاخد الملف المجمّع بدل المئات. */
const nodesIndex = join(dist, "automation/nodes/index.js");
if (existsSync(nodesIndex)) {
  const out = await esbuild.build({
    entryPoints: [nodesIndex],
    bundle: true,
    format: "esm",
    target: "es2020",
    write: false,
    logLevel: "silent",
    legalComments: "none"
  });
  writeFileSync(nodesIndex, out.outputFiles[0].text);
  console.log("عُقد الأتمتة اتجمّعت في ملف واحد: " + Math.round(out.outputFiles[0].text.length / 1024) + " كيلو");
}

const walk = (dir) => readdirSync(dir).reduce((total, name) => {
  const full = join(dir, name);
  return total + (statSync(full).isDirectory() ? walk(full) : statSync(full).size);
}, 0);

/* SKIP_ZIP=1: نسخة Cloudflare Pages مبتعملش الزيب (platform.zip أكبر من
   حد ٢٥ ميجا وهيتشال بعد كده، وضغطه بياخد دقيقة ونص في الفاضي). */
const zipMeta = process.env.SKIP_ZIP === "1" ? { files: 0, bytes: 0 } : zipDist(dist);
if (process.env.SKIP_ZIP !== "1") console.log("زيب المنصة: " + zipMeta.files + " ملف، " + (zipMeta.bytes / 1048576).toFixed(2) + " ميجا");
console.log("dist جاهز: " + count + " ملف، " + (walk(dist) / 1024 / 1024).toFixed(2) + " ميجا");
