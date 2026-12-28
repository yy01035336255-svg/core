/* اختبار التطابق: المولّد بتاع اللوحة لازم يطلع نفس ملفات الريبو بايت ببايت */
import fs from "node:fs";
import path from "node:path";

const here = path.dirname(new URL(import.meta.url).pathname);
const root = path.resolve(here, "../..");
const academy = path.join(root, "academy");

const src = fs.readFileSync(path.join(root, "academy-admin/lib/content-build.js"), "utf8");
const CB = new Function(src + "\nreturn globalThis.ContentBuild;")();

const full = JSON.parse(fs.readFileSync(path.join(academy, "content/paths.json"), "utf8"));
let exams = { paths: {} };
try { exams = JSON.parse(fs.readFileSync(path.join(academy, "exams.json"), "utf8")); } catch (e) {}

const out = CB.build(full, exams);
let pass = 0, fail = 0;
const ok = (name, cond, extra) => {
  if (cond) { pass++; console.log("✓ " + name); }
  else { fail++; console.log("✗ " + name + (extra ? " — " + JSON.stringify(extra) : "")); }
};

ok("اتولد ملف index.json + ١٠ ملفات مسار", Object.keys(out).length === 11, Object.keys(out).length);

let same = 0, diff = [];
Object.keys(out).forEach((rel) => {
  const file = path.join(academy, "content", rel);
  const cur = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : null;
  if (cur === out[rel]) same++; else diff.push(rel);
});
ok("كل الملفات المولّدة مطابقة للريبو بايت ببايت (" + same + "/" + Object.keys(out).length + ")", diff.length === 0, diff);

const idx = JSON.parse(out["index.json"]);
ok("الفهرس فيه ١٠ مسارات و١٠٠ درس", idx.paths.length === 10 && idx.paths.reduce((a, p) => a + p.lessons.length, 0) === 100);
ok("الفهرس خفيف (مفيش body/code)", !out["index.json"].includes('"body"') && !out["index.json"].includes('"code"'));
const js = JSON.parse(out["paths/js.json"]);
ok("ملف المسار فيه الدروس كاملة", js.lessons.length === 10 && Array.isArray(js.lessons[0].body) && !!js.lessons[0].code);

console.log("\nالنتيجة: " + pass + " ناجح · " + fail + " فاشل");
process.exit(fail ? 1 : 0);
