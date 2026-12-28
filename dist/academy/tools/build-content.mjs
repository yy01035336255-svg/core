/* ============================================================
   تقسيم المحتوى لمستويين (تحميل المسار عند الحاجة)
   ------------------------------------------------------------
   بين قرا:  content/paths.json  (المصدر الكامل، ١٠ مسارات)
             exams.json         (بنك أسئلة الامتحان)
   بيكتب:    content/index.json            ← خفيف: عناوين ودروس وأرقام
             content/paths/<id>.json      ← الدرس كامل (شرح/كود/تمرين/اختبار)

   التشغيل:  node academy/tools/build-content.mjs
   التحقق:   node academy/tools/build-content.mjs --check
   ============================================================ */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const dir = path.resolve(here, "..");
const contentDir = path.join(dir, "content");
const pathsDir = path.join(contentDir, "paths");

const full = JSON.parse(fs.readFileSync(path.join(contentDir, "paths.json"), "utf8"));
let exams = { paths: {} };
try {
  exams = JSON.parse(fs.readFileSync(path.join(dir, "exams.json"), "utf8"));
} catch (e) { exams = { paths: {} }; }

const V = 1;
const updated = full.updated || new Date().toISOString().slice(0, 10);

const index = {
  v: V,
  updated: updated,
  note: "فهرس خفيف: عناوين المسارات والدروس وأرقامها. تفاصيل الدرس في content/paths/<id>.json",
  paths: full.paths.map((p) => {
    const ex = (exams.paths && exams.paths[p.id]) || {};
    const bank = (ex.questions && ex.questions.length) || (p.exam && p.exam.length) || 0;
    const mins = p.lessons.reduce((a, l) => a + (Number(l.mins) || 0), 0);
    return {
      id: p.id,
      icon: p.icon || "",
      title: p.title,
      desc: p.desc,
      mins: mins,
      lessons: p.lessons.map((l) => ({
        id: l.id,
        title: l.title,
        mins: Number(l.mins) || 0,
        qc: (l.quiz && l.quiz.length) || 0
      })),
      exam: { date: ex.date || null, pass: ex.pass || 70, size: ex.size || 10, bank: bank }
    };
  })
};

const out = {
  "index.json": JSON.stringify(index)
};
fs.mkdirSync(pathsDir, { recursive: true });
full.paths.forEach((p) => {
  out["paths/" + p.id + ".json"] = JSON.stringify({ v: V, updated: updated, id: p.id, icon: p.icon || "", title: p.title, desc: p.desc, lessons: p.lessons, exam: p.exam || null });
});

const check = process.argv.includes("--check");
let bad = 0;
Object.keys(out).forEach((rel) => {
  const file = path.join(contentDir, rel);
  const body = out[rel];
  if (check) {
    const cur = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
    if (cur !== body) { console.error("قديم/ناقص: content/" + rel); bad++; }
  } else {
    fs.writeFileSync(file, body);
    console.log("كتب content/" + rel + " — " + Buffer.byteLength(body) + " بايت");
  }
});

/* ملفات مسارات قديمة مش في المصدر — بنشيلها */
const keep = new Set(full.paths.map((p) => p.id + ".json"));
fs.readdirSync(pathsDir).forEach((f) => {
  if (!keep.has(f)) {
    if (check) { console.error("ملف زيادة: content/paths/" + f); bad++; }
    else { fs.unlinkSync(path.join(pathsDir, f)); console.log("شال content/paths/" + f); }
  }
});

if (check) {
  if (bad) { console.error("FAIL: " + bad + " ملف مش مطابق — شغّل node academy/tools/build-content.mjs"); process.exit(1); }
  console.log("PASS: المحتوى مقسوم ومطابق للمصدر");
} else {
  console.log("تم — index.json " + Buffer.byteLength(out["index.json"]) + " بايت، و" + full.paths.length + " ملف مسار");
}
