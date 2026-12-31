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
const dist = join(root, "dist");

rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });

const files = ["index.html", "404.html", "manifest.webmanifest", "sw.js", "version.json", "versions.json", "progress.json"];
const dirs = ["almostashar", "assets", "sites", "hub", "studio", "ui", "export", "data", "project", "shared", "agent", "stock", "books", "operations", "content", "front", "code", "automation", "files", "dev", "progress", "api", "versions", "apps", "reports", "rules", "syscheck", "usage", "academy", "academy-admin", "academy-site", "terminal", "editor", "training", "storehouse", "pharmacy", "permissions", "tokens", "commands", "downloads", "social", "skills", "castom", "tools"];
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
let iconPages = 0;
for (const file of htmlFiles) {
  const rel = file.slice(dist.length + 1).split(/[\\/]/);
  const depth = rel.length - 1;
  const before = readFileSync(file, "utf8");
  if (/<link[^>]+rel=["'](?:shortcut )?icon/i.test(before)) continue;
  const cut = before.indexOf("</head>");
  if (cut === -1) continue;
  const tag = '<link rel="icon" type="image/png" sizes="192x192" href="' + "../".repeat(depth) + 'icon-192.png">\n';
  writeFileSync(file, before.slice(0, cut) + tag + before.slice(cut));
  iconPages += 1;
}
console.log("أيقونة التاب محقونة في " + iconPages + " صفحة");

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

const zipMeta = zipDist(dist);
console.log("زيب المنصة: " + zipMeta.files + " ملف، " + (zipMeta.bytes / 1048576).toFixed(2) + " ميجا");
console.log("dist جاهز: " + count + " ملف، " + (walk(dist) / 1024 / 1024).toFixed(2) + " ميجا");
