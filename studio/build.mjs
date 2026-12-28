#!/usr/bin/env node
/* ============================================================
   بناء مشروع مرفوع كزيب — استوديو الزيب
   ------------------------------------------------------------
   الصفحة بترفع الزيب على Supabase storage (بَكِت خاص) وبتدي رابط موقّع
   مؤقت، والـworkflow بينده
   السكربت ده، وهو بيعمل:

     ١) ينزّل الزيب من الرابط الموقّع في /tmp ويفكه (مش بيتحفظ في المستودع)
     ٢) يبني حسب النوع:
          static  → ينشر الملفات زي ما هي
          web     → npm install + npm run build
          python  → فحص صيغة الكود + تثبيت المكتبات + زيب للتنزيل
          flutter → flutter build web
     ٣) يحط الناتج في sites/<slug>/ اللي بيتنشر على GitHub Pages
     ٤) يكتب الحالة في .studio/out/<slug>.json — والصفحة بتقراها
        وتغرضها لحظة بلحظة، ولو فشل أي حاجة السبب بيتكتب بالعربي

   الاستخدام:
     node studio/build.mjs --slug demo --kind web --title "تجربة"
   ============================================================ */
import { spawnSync } from "node:child_process";
import os from "node:os";
import fs from "node:fs";
import path from "node:path";

const argv = process.argv.slice(2);
function arg(name, def) {
  const i = argv.indexOf("--" + name);
  if (i < 0) return def;
  const value = argv[i + 1];
  return value && !value.startsWith("--") ? value : true;
}

const slug = String(arg("slug", "") || "").toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
const kind = String(arg("kind", "static") || "static");
const title = String(arg("title", "") || slug).slice(0, 60);

const ZIP_URL = String(arg("url", "") || "");
const ROOT = process.cwd();
// الزيب مش بيتحفظ في المستودع خالص: بيتنزّل من رابط موقّع مؤقت في /tmp وبعد البناء بيتمسح
const TEMP = path.join(os.tmpdir(), "studio-" + (slug || "x"));
const ZIP = path.join(TEMP, "project.zip");
const WORK = path.join(TEMP, "work");
const STATUS = path.join(ROOT, ".studio", "out", slug + ".json");
const OUT = path.join(ROOT, "sites", slug);
const PAGE = "https://yy01035336255-svg.github.io/core/sites/" + slug + "/";

const KINDS = { static: "موقع ثابت", web: "تطبيق ويب", python: "برنامج بايثون", flutter: "تطبيق فلاتر" };
const started = Date.now();
let lastTail = "";

/* ---------- مشاريع العملاء ----------
   قاعدة المستخدم: ممنوع مشروع عميل يتنشر تحت حسابه على github.io — كل مشروع
   عميل لازم أصله (origin) يكون مختلف. الأسماء بتتسجل في studio/clients.json،
   وأي بناء لاسم منها بيقف هنا بدل ما ينشر على GitHub Pages بالغلط.
   النشر الصح لمشروع عميل: Cloudflare Pages بمشروع منفصل لكل عميل (client-kit/).
*/
const CLIENTS_FILE = path.join(ROOT, "studio", "clients.json");
function clientSlugs() {
  try {
    const list = JSON.parse(fs.readFileSync(CLIENTS_FILE, "utf8"));
    const slugs = Array.isArray(list) ? list : (list.slugs || []);
    return slugs.map((item) => String(item).toLowerCase());
  } catch (error) { return []; }
}
const isClient = String(arg("client", "") || "") === "true" || clientSlugs().indexOf(slug) > -1;
if (isClient) {
  const body = {
    slug: slug, kind: kind, title: title, state: "failed", step: "أصل المشروع",
    message: "المشروع ده مشروع عميل، وممنوع يتنشر تحت حساب المستخدم على github.io. " +
      "النشر الصح: Cloudflare Pages بمشروع منفصل لكل عميل (رابط <slug>.pages.dev) عشان أصله يبقى مختلف.",
    url: "", at: new Date().toISOString(), seconds: 0
  };
  try {
    fs.mkdirSync(path.dirname(STATUS), { recursive: true });
    fs.writeFileSync(STATUS, JSON.stringify(body, null, 2) + "\n", "utf8");
  } catch (error) {}
  console.log("[" + body.state + "] " + body.step + " — " + body.message);
  process.exit(1);
}

/* ---------- الحالة اللي الصفحة بتقراها ---------- */

function status(state, step, message, extra) {
  const body = {
    slug: slug,
    kind: kind,
    kindLabel: KINDS[kind] || kind,
    title: title,
    state: state,
    step: step,
    message: message,
    url: state === "ok" ? PAGE : "",
    at: new Date().toISOString(),
    seconds: Math.round((Date.now() - started) / 1000),
    log: lastTail ? lastTail.split("\n").slice(-12).join("\n").slice(-1200) : "",
    ...(extra || {})
  };
  try {
    fs.mkdirSync(path.dirname(STATUS), { recursive: true });
    fs.writeFileSync(STATUS, JSON.stringify(body, null, 2) + "\n", "utf8");
  } catch (error) {
    console.log("مش قادر أكتب الحالة: " + (error && error.message));
  }
  console.log("[" + state + "] " + step + " — " + message);
  return body;
}

/* ---------- تشغيل أمر ---------- */

function run(cmd, opts = {}) {
  const result = spawnSync(cmd, {
    shell: true,
    cwd: opts.cwd || WORK,
    encoding: "utf8",
    timeout: opts.timeout || 900000,
    maxBuffer: 30 * 1024 * 1024,
    env: { ...process.env, CI: "1", ...(opts.env || {}) }
  });
  const raw = String(result.stdout || "") + "\n" + String(result.stderr || "");
  const out = raw.replace(/\u001b\[[0-9;]*m/g, "").replace(/\r/g, "");
  lastTail = out.trim().split("\n").filter(Boolean).slice(-25).join("\n");
  return { ok: result.status === 0 && !result.error, code: result.status, out: out, tail: lastTail, error: result.error };
}

class BuildFail extends Error {
  constructor(step, message, reason) {
    super(message);
    this.step = step;
    this.reason = reason || "";
  }
}
function fail(step, message, reason) { throw new BuildFail(step, message, reason); }

/* ---------- أدوات ملفات ---------- */

function copyDir(from, to) {
  fs.mkdirSync(to, { recursive: true });
  for (const name of fs.readdirSync(from)) {
    const a = path.join(from, name);
    const b = path.join(to, name);
    if (fs.statSync(a).isDirectory()) copyDir(a, b);
    else fs.copyFileSync(a, b);
  }
}

function walk(dir, list = []) {
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name);
    if (fs.statSync(full).isDirectory()) walk(full, list);
    else list.push(full);
  }
  return list;
}

function countFiles(dir) {
  try { return walk(dir).length; } catch (error) { return 0; }
}

/* لو الزيب جوّاه فولدر واحد بس، ده جذر المشروع */
function flattenRoot(base) {
  const entries = fs.readdirSync(base);
  const dirs = entries.filter((name) => fs.statSync(path.join(base, name)).isDirectory());
  if (entries.length === 1 && dirs.length === 1) {
    const inner = path.join(base, dirs[0]);
    const marks = ["index.html", "package.json", "pubspec.yaml", "requirements.txt", "main.py"];
    if (marks.some((m) => fs.existsSync(path.join(inner, m)))) {
      for (const name of fs.readdirSync(inner)) fs.renameSync(path.join(inner, name), path.join(base, name));
      fs.rmdirSync(inner);
    }
  }
}

/* لو الزيب فيه فولدر فرعي هو اللي فيه index.html */
function projectRoot(base) {
  if (fs.existsSync(path.join(base, "index.html"))) return base;
  const entries = fs.readdirSync(base).filter((name) => fs.statSync(path.join(base, name)).isDirectory());
  const withIndex = entries.filter((name) => fs.existsSync(path.join(base, name, "index.html")));
  if (withIndex.length === 1) return path.join(base, withIndex[0]);
  const found = walk(base).filter((file) => path.basename(file).toLowerCase() === "index.html");
  if (found.length) return found.sort((a, b) => a.length - b.length)[0].replace(/index\.html$/i, "").replace(/\/$/, "");
  return "";
}

/* اللينكات المطلقة بتتكسر تحت /core/sites/<slug>/ — بنخليها نسبية */
function fixAbsoluteLinks(dir) {
  let fixed = 0;
  for (const file of walk(dir)) {
    if (!/\.html?$/i.test(file)) continue;
    const before = fs.readFileSync(file, "utf8");
    const after = before.replace(/\b(src|href)="\/(?!\/)([^"]*)"/g, (match, attr, rest) => {
      const clean = rest.split("?")[0].split("#")[0];
      if (clean && fs.existsSync(path.join(dir, clean))) { fixed += 1; return attr + '="./' + rest + '"'; }
      return match;
    });
    if (after !== before) fs.writeFileSync(file, after, "utf8");
  }
  return fixed;
}

/* ---------- الخطوات ---------- */

async function prepare() {
  status("running", "قراءة الملفات", "بنزّل الزيب من التخزين وبفتحه");
  if (!slug) fail("قراءة الملفات", "اسم المشروع فاضي — ارفع الزيب تاني.");
  if (!ZIP_URL) fail("قراءة الملفات", "مفيش رابط للزيب — ارفعه من الصفحة تاني.");
  fs.rmSync(TEMP, { recursive: true, force: true });
  fs.mkdirSync(WORK, { recursive: true });
  let bytes = 0;
  try {
    const response = await fetch(ZIP_URL);
    if (!response.ok) fail("قراءة الملفات", "مقدرتش أنزّل الزيب (HTTP " + response.status + ") — الرابط انتهت صلاحيته، ارفع المشروع تاني.");
    const buffer = Buffer.from(await response.arrayBuffer());
    bytes = buffer.length;
    if (!bytes) fail("قراءة الملفات", "الزيب اللي وصل فاضي.");
    fs.writeFileSync(ZIP, buffer);
  } catch (error) {
    if (error instanceof BuildFail) throw error;
    fail("قراءة الملفات", "مقدرتش أنزّل الزيب: " + (error && error.message ? error.message : String(error)));
  }
  const unzip = run("unzip -q -o " + JSON.stringify(ZIP) + " -d " + JSON.stringify(WORK), { cwd: ROOT, timeout: 300000 });
  if (!unzip.ok) fail("قراءة الملفات", "الزيب مش مقروء — اتأكد إنه زيب سليم ومش محمي بكلمة سر.", unzip.tail);
  const files = countFiles(WORK);
  if (!files) fail("قراءة الملفات", "الزيب فاضي — مفيش ملفات جواه.");
  flattenRoot(WORK);
  return files;
}

function buildStatic(files) {
  status("running", "نشر الموقع", "بجهّز " + files + " ملف للنشر");
  const base = projectRoot(WORK);
  if (!base) fail("نشر الموقع", "مفيش index.html في الزيب — الموقع الثابت لازم يبدأ بملف index.html.");
  fs.rmSync(OUT, { recursive: true, force: true });
  copyDir(base, OUT);
  if (!fs.existsSync(path.join(OUT, "index.html"))) fail("نشر الموقع", "الناتج مفيهوش index.html — مفيش صفحة تفتح.");
  const fixed = fixAbsoluteLinks(OUT);
  return { files: countFiles(OUT), note: fixed ? fixed + " لينك اتصلّح" : "" };
}

function buildWeb(files) {
  const pkgPath = path.join(WORK, "package.json");
  if (!fs.existsSync(pkgPath)) fail("بناء التطبيق", "مفيش package.json في الزيب — مشروع الويب محتاجه.");
  let pkg = {};
  try { pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8")); } catch (error) { fail("بناء التطبيق", "package.json مش مظبوط (JSON غلط) — اتأكد منه."); }
  if (!(pkg && pkg.scripts && pkg.scripts.build)) fail("بناء التطبيق", "package.json مفيهوش أمر build — ضيف \"build\" في scripts أو ارفعه كموقع ثابت.");

  status("running", "تثبيت الحزم", "بثبّت حزم المشروع (" + files + " ملف) — دقيقة أو اتنين");
  const install = run("npm install --no-audit --no-fund --loglevel=error --production=false", { timeout: 900000 });
  if (!install.ok) fail("تثبيت الحزم", "npm install فشل — فيه حزمة مش موجودة أو نسخة غلط في package.json.", install.tail);

  status("running", "بناء التطبيق", "بشغّل npm run build");
  let build = run("npm run build -- --base=./", { timeout: 900000, env: { NODE_ENV: "production", PUBLIC_URL: "." } });
  if (!build.ok) build = run("npm run build", { timeout: 900000, env: { NODE_ENV: "production", PUBLIC_URL: "." } });
  if (!build.ok) fail("بناء التطبيق", "أمر البناء فشل — دي آخر سطور اللي طلع من npm:", build.tail);

  const candidates = ["dist", "build", "out", "public/build", "_site", "build/web", ".output/public", "public"];
  let distDir = "";
  for (const name of candidates) {
    const full = path.join(WORK, name);
    if (!fs.existsSync(full) || !fs.statSync(full).isDirectory()) continue;
    if (fs.existsSync(path.join(full, "index.html")) || walk(full).length > 0) { distDir = full; break; }
  }
  if (!distDir) fail("بناء التطبيق", "البناء خلّص بس مفيش مجلد ناتج (dist / build / out) — ظبّط outDir في إعدادات البناء.");

  fs.rmSync(OUT, { recursive: true, force: true });
  copyDir(distDir, OUT);
  if (!fs.existsSync(path.join(OUT, "index.html"))) fail("بناء التطبيق", "الناتج مفيهوش index.html — الصفحة الرئيسية مش موجودة.");
  const fixed = fixAbsoluteLinks(OUT);
  return { files: countFiles(OUT), note: "من " + path.basename(distDir) + (fixed ? " · " + fixed + " لينك اتصلّح" : "") };
}

function buildPython(files) {
  const scripts = walk(WORK).filter((file) => /\.py$/i.test(file));
  if (!scripts.length) fail("فحص الكود", "مفيش أي ملف .py في الزيب.");

  status("running", "فحص الكود", "بفحص صيغة " + scripts.length + " ملف بايثون");
  const check = run("python3 -m compileall -q -x '(^|/)(\\.venv|venv|site-packages|node_modules)/' .", { timeout: 180000 });
  for (const file of walk(WORK).filter((f) => f.includes("__pycache__"))) fs.rmSync(file, { force: true });
  if (!check.ok) fail("فحص الكود", "فيه خطأ في صيغة البايثون — الكود مش هيشتغل كده:", check.tail);

  let note = "";
  const req = path.join(WORK, "requirements.txt");
  if (fs.existsSync(req)) {
    status("running", "تثبيت المكتبات", "بجرّب أثبّت المكتبات من requirements.txt");
    const pip = run("python3 -m pip install -q --disable-pip-version-check -r requirements.txt", { timeout: 600000 });
    note = pip.ok ? "المكتبات اتركبت" : "المكتبات متركبتش كلها — شوف آخر سطور اللوج";
  }

  status("running", "تجهيز الملفات", "بجهّز نسخة قابلة للتنزيل");
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });
  const zipName = slug + ".zip";
  const zip = run("zip -qr " + JSON.stringify(path.join(OUT, zipName)) + " . -x '*/__pycache__/*' '*/node_modules/*'", { timeout: 180000 });
  if (!zip.ok) fail("تجهيز الملفات", "مقدرتش أجهّز ملف التنزيل.", zip.tail);

  const entry = ["main.py", "app.py", "bot.py", "run.py", "start.py"].map((n) => path.join(WORK, n)).find((p) => fs.existsSync(p));
  const entryName = entry ? path.basename(entry) : path.basename(scripts[0]);
  const needs = fs.existsSync(req);
  const html = `<!DOCTYPE html>
<html lang="ar" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} — برنامج بايثون</title>
<style>
body{margin:0;font-family:system-ui,"Segoe UI",Tahoma,sans-serif;background:#f6f5f2;color:#0f1725;padding:24px;line-height:1.9}
main{max-width:620px;margin:0 auto;background:#fff;border:1px solid #e6e4dc;border-radius:16px;padding:22px}
h1{font-size:19px;margin:0 0 6px}
p{margin:8px 0;font-size:14px;color:#3d4757}
code{background:#f1f0ec;border-radius:6px;padding:2px 6px;direction:ltr;display:inline-block;font-size:13px}
a.btn{display:inline-block;margin-top:14px;background:#111111;color:#fff;text-decoration:none;font-weight:800;border-radius:12px;padding:12px 20px}
small{color:#8a93a1;font-size:12px;display:block;margin-top:14px}
</style></head><body><main>
<h1>${title}</h1>
<p>ده برنامج بايثون — اتنزّل عندك وشغّله من جهازك (مش بيشتغل جوه المتصفح).</p>
<p>١) نزّل الملف وفك الضغط.<br>٢) افتح الترمينال في الفولدر.<br>${needs ? "٣) <code>pip install -r requirements.txt</code><br>٤)" : "٣)"} <code>python ${entryName}</code></p>
<a class="btn" href="${zipName}" download>نزّل المشروع (${zipName})</a>
<small>${note ? note + " · " : ""}اتفحصت صيغة ${scripts.length} ملف بايثون قبل النشر.</small>
</main></body></html>
`;
  fs.writeFileSync(path.join(OUT, "index.html"), html, "utf8");
  return { files: countFiles(OUT), note: note + " · " + entryName };
}

function buildFlutter(files) {
  if (!fs.existsSync(path.join(WORK, "pubspec.yaml"))) fail("بناء فلاتر", "مفيش pubspec.yaml في الزيب — مشروع فلاتر محتاجه.");
  const has = run("flutter --version", { timeout: 120000 });
  if (!has.ok) fail("بناء فلاتر", "أداة فلاتر مش متاحة على السيرفر — بلّغني وأنا أظبطها.");
  status("running", "بناء فلاتر", "ببني نسخة الويب (" + files + " ملف) — بياخد شوية");
  // لو المشروع مفيهوش سكافولدنج الويب، بنضيفه من غير ما نلمس ملفات المشروع
  run("flutter create --platforms=web --project-name " + JSON.stringify(slug) + " .", { timeout: 900000 });
  run("flutter pub get", { timeout: 900000 });
  const build = run("flutter build web --release --base-href=/core/sites/" + slug + "/", { timeout: 1800000 });
  if (!build.ok) fail("بناء فلاتر", "flutter build web فشل — دي آخر سطور:", build.tail);
  const web = path.join(WORK, "build", "web");
  if (!fs.existsSync(web)) fail("بناء فلاتر", "البناء خلّص بس مفيش build/web.");
  fs.rmSync(OUT, { recursive: true, force: true });
  copyDir(web, OUT);
  return { files: countFiles(OUT), note: "flutter build web" };
}

/* ---------- التنفيذ ---------- */

async function main() {
  if (!KINDS[kind]) fail("قراءة الملفات", "نوع المشروع غير معروف: " + kind);
  const files = await prepare();
  let result = { files: 0, note: "" };
  if (kind === "static") result = buildStatic(files);
  else if (kind === "web") result = buildWeb(files);
  else if (kind === "python") result = buildPython(files);
  else if (kind === "flutter") result = buildFlutter(files);
  status("ok", "تم", "النتيجة جاهزة — " + result.files + " ملف", { files: result.files, note: result.note });
  return 0;
}

try {
  process.exitCode = await main();
} catch (error) {
  if (error instanceof BuildFail) status("failed", error.step, error.message, { reason: error.reason || "" });
  else status("failed", "خطأ غير متوقع", "حصلت مشكلة وأنا ببني: " + (error && error.message ? error.message : String(error)));
  process.exitCode = 1;
} finally {
  // مفيش أي نسخة من الزيب على القرص بعد البناء
  try { fs.rmSync(TEMP, { recursive: true, force: true }); } catch (error) {}
}
