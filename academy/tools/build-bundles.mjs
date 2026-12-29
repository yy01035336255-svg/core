/* ============================================================
   بناء المحتوى المدمج (content-a..e.js) من content/paths.json
   ------------------------------------------------------------
   الملفات دي هي خطة الأوفلاين: لو content/paths/<id>.json مش
   موجود (أول زيارة من غير نت) الأكاديمية بتبني من هنا.
   لازم تفضل مطابقة للمصدر، وإلا الأوفلاين بيوري محتوى قديم.

   التشغيل:  node academy/tools/build-bundles.mjs
   التحقق:   node academy/tools/build-bundles.mjs --check
   ============================================================ */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const dir = path.resolve(here, "..");
const full = JSON.parse(fs.readFileSync(path.join(dir, "content/paths.json"), "utf8"));

const GROUPS = [
  { file: "content-a.js", head: "/* محتوى الأكاديمية — الجزء ١ من ٥: أساسيات البرمجة + بايثون */", ids: ["js", "py"], first: true },
  { file: "content-b.js", head: "/* محتوى الأكاديمية — الجزء ٢ من ٥: بناء صفحات الويب + أساسيات الذكاء الاصطناعي */", ids: ["web", "ai"] },
  { file: "content-c.js", head: "/* محتوى الأكاديمية — الجزء ٣ من ٥: تحليل البيانات + تطبيقات الموبايل */", ids: ["data", "mob"] },
  { file: "content-d.js", head: "/* محتوى الأكاديمية — الجزء ٤ من ٥: قواعد البيانات + الأمن السيبراني */", ids: ["db", "sec"] },
  { file: "content-e.js", head: "/* محتوى الأكاديمية — الجزء ٥ من ٥: وكلاء الذكاء الاصطناعي + المشاريع العملية */", ids: ["agt", "prj"] }
];

const AR = ["", "١", "٢", "٣", "٤", "٥", "٦", "٧", "٨", "٩", "١٠"];

const byId = {};
full.paths.forEach((p) => { byId[p.id] = p; });

const check = process.argv.includes("--check");
let bad = 0;

GROUPS.forEach((g) => {
  const parts = [g.head];
  if (g.first) parts.push("window.ACADEMY_PATHS = [];");
  g.ids.forEach((id, i) => {
    const p = byId[id];
    if (!p) throw new Error("مسار مش موجود: " + id);
    const num = GROUPS.indexOf(g) * 2 + i + 1;
    parts.push("/* مسار " + AR[num] + " — " + p.title + " */");
    parts.push("window.ACADEMY_PATHS.push(" + JSON.stringify(p, null, 2) + ");");
  });
  const body = parts.join("\n") + "\n";
  const file = path.join(dir, g.file);
  if (check) {
    const cur = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
    if (cur !== body) { console.error("قديم/ناقص: " + g.file); bad++; }
  } else {
    fs.writeFileSync(file, body);
    console.log("كتب " + g.file + " — " + Buffer.byteLength(body) + " بايت");
  }
});

if (check) {
  if (bad) { console.error("FAIL: " + bad + " ملف مش مطابق — شغّل node academy/tools/build-bundles.mjs"); process.exit(1); }
  console.log("PASS: المحتوى المدمج مطابق للمصدر");
}
