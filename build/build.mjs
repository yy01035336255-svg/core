#!/usr/bin/env node
/* ============================================================
   بناء سريع (esbuild) — مستر يوسف
   ------------------------------------------------------------
   بيعمل حاجتين:
   ١) بيلم كل ملفات assets/*.js (بالترتيب اللي في build/scripts.txt)
      في ملف واحد مصغّر: assets/bundle.min.js
   ٢) بيصغّر assets/styles.css → assets/styles.min.css
   وبيحدّث index.html بين العلامتين:
      <!-- build:scripts:start --> … <!-- build:scripts:end -->

   الاستخدام:
     node build/build.mjs            بناء وكتابة
     node build/build.mjs --check    يقيس ويقارن من غير ما يكتب
   ============================================================ */
import { readFileSync, writeFileSync, existsSync, statSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import * as esbuild from "esbuild";
import { execSync } from "node:child_process";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const check = process.argv.includes("--check");
const read = (p) => readFileSync(join(root, p), "utf8");
const write = (p, s) => { if (!check) writeFileSync(join(root, p), s); };
const bytes = (p) => (existsSync(join(root, p)) ? statSync(join(root, p)).size : 0);
const kb = (n) => (n / 1024).toFixed(1) + " KB";

/* ---------- رقم الإصدار: كل بناء بيزوّد patch +1 ----------
   لازم يكون فيه إدخال جديد في assets/changelog.json معلّم "pending": true
   فيه سطر أو اتنين عن اللي اتغير. لو مش موجود، البناء بيرفض (يعني مستحيل
   تنشر من غير رقم جديد وسطر جديد). */
const commitCount = () => {
  try { return parseInt(execSync("git rev-list --count HEAD", { cwd: root }).toString().trim(), 10) || 0; }
  catch (error) { return 0; }
};
const todayISO = () => { const d = new Date(); return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2); };
/* رقم البناء = 4.<سنة-شهر-يوم>.<رقم البناء في اليوم نفسه>
   الرقم بيقول امتى اتبنت النسخة وكام بناء حصل النهاردة — مش عدد الكوميتات،
   فكوميت لوحده مايعملش إصدار جديد. */
const buildDate = todayISO();
const dayStamp = buildDate.replace(/-/g, "");
let prevRel = { items: [] };
try { prevRel = JSON.parse(read("versions.json")) || { items: [] }; } catch (error) { prevRel = { items: [] }; }
const commitSha = () => {
  try { return execSync("git rev-parse HEAD", { cwd: root }).toString().trim(); } catch (error) { return ""; }
};
const REPO_SLUG = "yy01035336255-svg/core";
const sha = commitSha();
const zipOf = (s) => (s ? "https://github.com/" + REPO_SLUG + "/archive/" + s + ".zip" : "");
const buildsToday = (prevRel.items || []).filter((it) => String(it.at || "") === buildDate).length;
/* رقم فريد لكل نشر: في GitHub Actions بناخد رقم التشغيل (بيزيد ومبيتكررش)،
   لأن versions.json اللي في المستودع مش بيرجع يتكتب من الـCI — فعدّاد اليوم
   كان بيدّي نفس الرقم لكل نشر في نفس اليوم، والكاش بتاع المتصفح مكانش بيتكسر.
   محليًا بنكمل على آخر رقم لو هو من نفس اليوم. */
const runNo = parseInt(String(process.env.GITHUB_RUN_NUMBER || ""), 10) || 0;
const prevSameDay = String((prevRel && prevRel.current) || "").indexOf("4." + dayStamp + ".") === 0
  ? (parseInt(String(prevRel.current).split(".")[2], 10) || 0)
  : 0;
/* محليًا ممنوع نولّد رقم أعلى من اللي اتنشر فعلاً.
   كان بيحصل: حد يكتب ٩٩٩٩ محليًا، وكل بناء محلي بعده يطلع ١٠٠٠٠،
   وصفحة /versions/ تعرض إصدار عمره ما اتنشر (٣١/١٢/٢٠٢٦). */
const isCI = runNo > 0;
let repoVersion = "";
try { repoVersion = String((JSON.parse(read("version.json")) || {}).version || ""); } catch (error) { repoVersion = ""; }
const version = isCI
  ? ("4." + dayStamp + "." + runNo)
  : (repoVersion || ("4." + dayStamp + "." + (Math.max(buildsToday, prevSameDay) + 1)));

/* حرس الـCI: لو version.json في المستودع أعلى من رقم تشغيل النهاردة، البناء يفشل */
if (isCI) {
  const m = repoVersion.match(/^4\.(\d{8})\.(\d+)$/);
  if (m && m[1] === dayStamp && parseInt(m[2], 10) > runNo) {
    console.error("✗ version.json فيه " + repoVersion + " — وده أعلى من رقم التشغيل النهاردة (" + runNo + ").");
    console.error("  الرقم ده غالبًا اتكتب من بناء محلي. رجّعه لآخر رقم اتنشر قبل ما تدفع.");
    process.exit(1);
  }
}
/* package.json بياخد نفس رقم البناء — كان واقف على 3.99.3 ومحدش بيحدّثه */
try {
  const pkg = read("package.json");
  const synced = pkg.replace(/("version"\s*:\s*")[0-9][^"]*(")/, "$1" + version + "$2");
  if (synced !== pkg) write("package.json", synced);
} catch (error) { console.error("package.json: " + error.message); }
const changelog = JSON.parse(read("assets/changelog.json"));
const top = (changelog.entries || [])[0];
if (!check && isCI) {
  if (top && top.pending === true) {
    top.version = version; top.date = todayISO(); delete top.pending;
  } else {
    changelog.entries = [{ version: version, date: todayISO(), title: "تحديث", changes: ["تحديث تلقائي مع البناء"] }].concat(changelog.entries || []);
  }
  write("assets/changelog.json", JSON.stringify(changelog, null, 2) + "\n");
  write("version.json", JSON.stringify({ version: version, at: todayISO() }) + "\n");
  try {
    const rel = JSON.parse(read("versions.json"));
    rel.current = version;
    /* آخر ٥ إصدارات فعلية بس — السجل ميفضلش يكبر بلا نهاية */
    rel.items = [{ version: version, at: todayISO(), notes: (top && top.changes) || ["تحديث"], commit: sha, zip: zipOf(sha) }].concat(rel.items || []).slice(0, 5);
    write("versions.json", JSON.stringify(rel, null, 2) + "\n");
  } catch (error) { console.error("versions.json: " + error.message); }
}
if (!check && isCI && top && top.pending === true) {
  top.version = version;
  top.date = todayISO();
  delete top.pending;
  write("assets/changelog.json", JSON.stringify(changelog, null, 2) + "\n");
  write("version.json", JSON.stringify({ version: version, at: todayISO() }) + "\n");
  try {
    const rel = JSON.parse(read("versions.json"));
    rel.current = version;
    rel.items = [{ version: version, at: todayISO(), notes: top.changes || [], commit: sha, zip: zipOf(sha) }].concat(rel.items || []).slice(0, 5);
    write("versions.json", JSON.stringify(rel, null, 2) + "\n");
  } catch (error) { console.error("versions.json: " + error.message); }
}

/* ---------- مصدر واحد للرقم: version.json ----------
   كل حاجة بتاخد الرقم منه وقت البناء: APP_VERSION في app.js،
   وشارة الإصدار في index.html، و? v= على السكربت والستايل. */
try {
  const appSrc = read("assets/app.js");
  let synced = appSrc.replace(/APP_VERSION = "[0-9.]+"/, 'APP_VERSION = "' + version + '"');
  /* الشارة كانت بتقول «الإصدار الثالث» وهي واقفة على ٣.٩٩ — بقت بتتكتب من رقم البناء نفسه */
  const ORDINALS = ["الأول", "الثاني", "الثالث", "الرابع", "الخامس", "السادس", "السابع", "الثامن", "التاسع", "العاشر"];
  const major = parseInt(String(version).split(".")[0], 10) || 0;
  const label = "الإصدار " + (ORDINALS[major - 1] || major);
  synced = synced.replace(/APP_VERSION_LABEL = "[^"]*"/, 'APP_VERSION_LABEL = "' + label + '"');
  if (synced !== appSrc) write("assets/app.js", synced);
} catch (error) {
  console.error("تعذّر ضبط APP_VERSION: " + error.message);
}
const START = "<!-- build:scripts:start -->";
const END = "<!-- build:scripts:end -->";

const list = read("build/scripts.txt")
  .split("\n")
  .map((line) => line.trim())
  .filter((line) => line && !line.startsWith("#"));

const missing = list.filter((file) => !existsSync(join(root, file)));
if (missing.length) {
  console.error("ملفات ناقصة في build/scripts.txt:\n  " + missing.join("\n  "));
  process.exit(1);
}

/* ---------- ١) الـJS ---------- */
const sourceSize = list.reduce((total, file) => total + bytes(file), 0);
const joined = list.map((file) => "/* ---- " + file + " ---- */\n" + read(file)).join("\n;\n");

const jsResult = await esbuild.transform(joined, {
  loader: "js",
  minify: true,
  target: ["es2019"],
  legalComments: "none",
  charset: "utf8"
});
const jsOut = "/* built " + version + " — " + list.length + " ملف */\n" + jsResult.code;
write("assets/bundle.min.js", jsOut);

/* ---------- ٢) الـCSS ---------- */
const cssSource = bytes("assets/styles.css");
const cssResult = await esbuild.transform(read("assets/styles.css"), {
  loader: "css",
  minify: true,
  charset: "utf8"
});
write("assets/styles.min.css", cssResult.code);

/* ---------- ٣) index.html ---------- */
let html = read("index.html");
const before = html;

if (!html.includes(START)) {
  // أول مرة: بنحوّل بلوك الـ<script defer> القديم لعلامتين
  const block = /([ \t]*<script defer src="assets\/[a-z0-9-]+\.js[^"]*"><\/script>\s*)+/;
  if (!block.test(html)) {
    console.error("مش لاقي بلوك السكربتات في index.html.");
    process.exit(1);
  }
  html = html.replace(block, (match) => {
    const indent = (match.match(/^[ \t]*/) || ["      "])[0];
    return indent + START + "\n" + match + indent + END + "\n";
  });
}

const scriptTag = '      <script defer src="assets/bundle.min.js?v=' + version + '"></script>' +
  '\n      <script defer src="assets/chat-quick.js?v=' + version + '"></script>';
html = html.replace(
  new RegExp(START.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "[\\s\\S]*?" + END.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")),
  START + "\n" + scriptTag + "\n      " + END
);
html = html.replace(/(shared\/home\.js)\?v=[0-9.]+/g, "$1?v=" + version);
html = html.replace(/(id="version-badge"[^>]*>)([^<]*)(<)/, (m, a, b, c) => a + "الإصدار v" + version + c);
/* سطر «حول التطبيق» كان بيفضل على رقم قديم (v3.99.7) — بقى يتزامن مع نفس رقم البناء */
html = html.replace(/(<span class="status">)الإصدار [^<]*(<\/span>)/g, (m, a, b) => a + "الإصدار v" + version + b);
html = html.replace(/<link rel="stylesheet" href="assets\/styles(\.min)?\.css[^"]*">/, '<link rel="stylesheet" href="assets/styles.min.css?v=' + version + '">');

if (html !== before) write("index.html", html);

/* ---------- التقرير ---------- */
const bundleSize = check ? Buffer.byteLength(jsOut) : bytes("assets/bundle.min.js");
const cssOutSize = check ? Buffer.byteLength(cssResult.code) : bytes("assets/styles.min.css");
const save = (a, b) => (a ? Math.round((1 - b / a) * 100) : 0);

console.log("إصدار " + version + (check ? " (فحص بس، مفيش كتابة)" : ""));
console.log("  JS:  " + list.length + " ملف = " + kb(sourceSize) + "  →  ملف واحد " + kb(bundleSize) + "  (وفّرنا " + save(sourceSize, bundleSize) + "%)");
console.log("  CSS: " + kb(cssSource) + "  →  " + kb(cssOutSize) + "  (وفّرنا " + save(cssSource, cssOutSize) + "%)");
console.log("  index.html: " + kb(Buffer.byteLength(html)) + (html === before ? " (من غير تغيير)" : " (اتحدّث)"));
console.log("  عدد سكربتات الصفحة: " + (html.match(/<script[^>]+src=/g) || []).length);
