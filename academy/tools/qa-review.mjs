/* مراجعة جودة محتوى الأكاديمية — آليًا على المسارات العشرة
   ------------------------------------------------------------
   بتفحص كل سؤال وكل درس وكل كود، وبتطلع تقرير:
   • سؤال إجابته بره النطاق، أو مفيش شرح، أو اختيارات مكررة
   • سؤال إجابته غلط (علامات: إجابة «كل ما سبق» أو اختيارين متطابقين)
   • درس من غير كود أو من غير تصحيح، أو كود مش بيتقرا
   • معرّفات مكررة بين المسارات
   التشغيل: node academy/tools/qa-review.mjs [--write]
   --write بيكتب academy/QA-REVIEW.md
   ============================================================ */
import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const pathsDir = join(root, "content", "paths");
const files = readdirSync(pathsDir).filter((f) => f.endsWith(".json")).sort();
let exams = { paths: {} };
try {
  exams = JSON.parse(readFileSync(join(root, "exams.json"), "utf8"));
} catch (error) {
  console.log("تحذير: exams.json مش مقروء — " + error.message);
}

const issues = [];
const stats = { paths: 0, lessons: 0, questions: 0, codes: 0, checks: 0 };
const seenLessonIds = new Map();
const seenQuestions = new Map();

function add(level, where, message) {
  issues.push({ level, where, message });
}

function validJs(code) {
  try {
    // eslint-disable-next-line no-new-func
    new Function(String(code));
    return true;
  } catch (error) {
    return String((error && error.message) || "خطأ").slice(0, 120);
  }
}

/* كود الدرس ممكن يكون {lang, text} أو نص مباشر */
function codeOf(value) {
  if (value == null) return null;
  if (typeof value === "string") return { lang: "", text: value };
  if (typeof value === "object" && typeof value.text === "string") return { lang: String(value.lang || "").toLowerCase(), text: value.text };
  return null;
}

function bodyText(value) {
  if (Array.isArray(value)) return value.map((v) => String(v || "")).join("\n");
  return String(value == null ? "" : value);
}

/* اللغات اللي مش JS: بنتأكد إن الكود مش فاضي ومفيش خلط تابات/مسافات — مش بنحلّله */
function lightCheck(text) {
  if (!String(text || "").trim()) return "كود فاضي";
  if (/\t/.test(text) && /^ {2,}/m.test(text)) return "خلط تابات ومسافات في الإزاحة";
  return true;
}

function checkCode(code) {
  if (!code) return true;
  const lang = code.lang;
  const text = String(code.text || "");
  const looksHtml = /<\/?[a-z][\s\S]*>/i.test(text);
  if (lang === "js" || lang === "javascript" || lang === "ts" || lang === "typescript") {
    if (/\bawait\b/.test(text) && !/\basync\b/.test(text)) return true; /* await في مقتطف — مش خطأ */
    return validJs(text);
  }
  if (!lang && !looksHtml && /\b(const|let|function|=>)\b/.test(text)) return validJs(text);
  return lightCheck(text);
}

for (const file of files) {
  let data;
  try {
    data = JSON.parse(readFileSync(join(pathsDir, file), "utf8"));
  } catch (error) {
    add("خطأ", file, "الملف مش JSON صالح: " + error.message);
    continue;
  }
  stats.paths += 1;
  const pathId = String(data.id || file.replace(/\.json$/, ""));
  if (!Array.isArray(data.lessons) || !data.lessons.length) {
    add("خطأ", pathId, "مفيش دروس");
    continue;
  }
  const examInfo = exams.paths && exams.paths[pathId];
  if (!examInfo || !Array.isArray(examInfo.questions) || !examInfo.questions.length) add("خطأ", pathId, "مفيش امتحان نهائي في exams.json");

  (data.lessons || []).forEach((lesson, li) => {
    stats.lessons += 1;
    const where = pathId + " / " + String(lesson.id || ("درس " + (li + 1)));
    if (!lesson.id) add("خطأ", where, "الدرس من غير معرّف");
    else {
      if (seenLessonIds.has(lesson.id)) add("خطأ", where, "معرّف درس مكرر مع " + seenLessonIds.get(lesson.id));
      else seenLessonIds.set(lesson.id, where);
    }
    if (!String(lesson.title || "").trim()) add("خطأ", where, "الدرس من غير عنوان");
    const body = bodyText(lesson.body).trim();
    if (!body) add("خطأ", where, "الدرس من غير شرح");
    else if (body.length < 200) add("تنبيه", where, "الشرح قصير (" + body.length + " حرف)");
    if (!String(lesson.exercise || "").trim()) add("تنبيه", where, "مفيش تمرين");
    if (String(lesson.exercise || "").trim() && !String(lesson.solution || "").trim()) add("خطأ", where, "تمرين من غير إجابة نموذجية");
    const example = codeOf(lesson.code);
    if (example) {
      stats.codes += 1;
      const check = checkCode(example);
      if (check !== true) add("خطأ", where, "كود المثال (" + (example.lang || "؟") + ") مش سليم: " + check);
    }
    const solution = codeOf(lesson.solCode);
    if (solution) {
      const check = checkCode(solution);
      if (check !== true) add("خطأ", where, "كود الحل (" + (solution.lang || "؟") + ") مش سليم: " + check);
    }
    if (lesson.check) stats.checks += 1;

    (lesson.quiz || []).forEach((q, qi) => {
      stats.questions += 1;
      const qWhere = where + " / سؤال " + (qi + 1);
      const options = Array.isArray(q.options) ? q.options : [];
      if (!String(q.q || "").trim()) add("خطأ", qWhere, "نص السؤال فاضي");
      if (options.length < 2) add("خطأ", qWhere, "أقل من اختيارين");
      if (!Number.isInteger(q.answer) || q.answer < 0 || q.answer >= options.length) {
        add("خطأ", qWhere, "الإجابة الصح بره نطاق الاختيارات (" + q.answer + " من " + options.length + ")");
      }
      if (!String(q.why || "").trim()) add("تنبيه", qWhere, "مفيش تفسير للإجابة");
      const trimmed = options.map((o) => String(o).trim());
      if (new Set(trimmed).size !== trimmed.length) add("خطأ", qWhere, "فيه اختيارين متطابقين");
      trimmed.forEach((opt, oi) => {
        if (!opt) add("خطأ", qWhere, "اختيار فاضي رقم " + (oi + 1));
      });
      const correct = trimmed[q.answer] || "";
      if (/^(كل ما سبق|الكل|كلهم|جميع ما سبق)$/.test(correct)) add("تنبيه", qWhere, "الإجابة الصح «" + correct + "» — محتاجة مراجعة بشرية");
      const key = String(q.q || "").trim();
      if (key) {
        if (seenQuestions.has(key)) add("ملاحظة", qWhere, "نفس السؤال موجود كمان في " + seenQuestions.get(key) + " (مقبول لو السياق مختلف)");
        else seenQuestions.set(key, qWhere);
      }
    });
  });
}

const errors = issues.filter((i) => i.level === "خطأ");
const warnings = issues.filter((i) => i.level === "تنبيه");
const notes = issues.filter((i) => i.level === "ملاحظة");

console.log("مسارات: " + stats.paths + " · دروس: " + stats.lessons + " · أسئلة: " + stats.questions + " · أكواد: " + stats.codes);
console.log("أخطاء: " + errors.length + " · تنبيهات: " + warnings.length + " · ملاحظات: " + notes.length);
errors.slice(0, 15).forEach((e) => console.log("  ✗ " + e.where + " — " + e.message));
warnings.slice(0, 10).forEach((w) => console.log("  ! " + w.where + " — " + w.message));

if (process.argv.includes("--write")) {
  const lines = [
    "# مراجعة جودة محتوى الأكاديمية",
    "",
    "آخر مراجعة آلية: " + new Date().toISOString().slice(0, 10),
    "",
    "## الأرقام",
    "• مسارات: " + stats.paths + " · دروس: " + stats.lessons + " · أسئلة: " + stats.questions + " · أكواد: " + stats.codes,
    "• أخطاء: " + errors.length + " · تنبيهات: " + warnings.length + " · ملاحظات: " + notes.length,
    "",
    "## الأخطاء",
    errors.length ? errors.map((e) => "• " + e.where + " — " + e.message).join("\n") : "مفيش.",
    "",
    "## التنبيهات",
    warnings.length ? warnings.map((w) => "• " + w.where + " — " + w.message).join("\n") : "مفيش.",
    "",
    "## ملاحظات (مش أخطاء)",
    notes.length ? notes.map((n) => "• " + n.where + " — " + n.message).join("\n") : "مفيش.",
    ""
  ];
  writeFileSync(join(root, "QA-REVIEW.md"), lines.join("\n"), "utf8");
  console.log("اتكتب academy/QA-REVIEW.md");
}

process.exit(errors.length ? 1 : 0);
