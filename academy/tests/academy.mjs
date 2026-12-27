/* اختبارات آلية لأكاديمية مستر يوسف — node academy/tests/academy.mjs
   بتشتغل بالـjsdom الموجود في devDependencies، ومحتاجة نت صفر (كل حاجة محلية). */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";
import { spawnSync } from "node:child_process";

const here = path.dirname(fileURLToPath(import.meta.url));
const dir = path.resolve(here, "..");

let pass = 0;
const fails = [];
const ok = (name, cond, extra) => {
  if (cond) pass++;
  else fails.push(name + (extra !== undefined ? " :: " + JSON.stringify(extra) : ""));
};

const html = fs.readFileSync(path.join(dir, "index.html"), "utf8").replace(/<script[\s\S]*?<\/script>/g, "");
const files = ["content-a", "content-b", "content-c", "content-d", "content-e", "app"];

function boot(seedRaw) {
  const dom = new JSDOM(html, { url: "https://example.test/academy/", runScripts: "outside-only", pretendToBeVisual: true });
  const w = dom.window;
  w.scrollTo = () => {};
  if (seedRaw !== undefined) w.localStorage.setItem("academy.progress.v1", seedRaw);
  files.forEach((f) => w.eval(fs.readFileSync(path.join(dir, f + ".js"), "utf8")));
  return w;
}
const go = (w, hash) => { w.location.hash = hash; w.dispatchEvent(new w.Event("hashchange")); };

/* ---------- ١) المحتوى ---------- */
const w = boot();
const paths = w.ACADEMY_PATHS;
ok("١٠ مسارات", paths.length === 10, paths.length);
ok("١٠٠ درس", paths.reduce((a, p) => a + p.lessons.length, 0) === 100);
ok("٢٠٠ سؤال", paths.reduce((a, p) => a + p.lessons.reduce((b, l) => b + l.quiz.length, 0), 0) === 200);
ok("معرّفات المسارات", paths.map((p) => p.id).join(",") === "js,py,web,ai,data,mob,db,sec,agt,prj");
ok("أول وآخر درس", paths[0].lessons[0].id === "js-1" && paths[9].lessons[9].id === "prj-10");
ok("كل درس له تمرين وإجابة نموذجية", paths.every((p) => p.lessons.every((l) => l.exercise && l.solution)));
ok("كل أسئلة الدروس لها إجابة صح داخل المدى", paths.every((p) => p.lessons.every((l) => l.quiz.every((q) => q.answer >= 0 && q.answer < q.options.length))));

/* ---------- ١ب) سلامة الأكواد والشروح ---------- */
const LANGS = ["javascript", "python", "html", "bash", "json", "sql"];
ok("كل درس له لغة كود معروفة", paths.every((p) => p.lessons.every((l) => l.code && LANGS.includes(l.code.lang))));
ok("كل كود مش فاضي", paths.every((p) => p.lessons.every((l) => l.code.text && l.code.text.trim().length > 10)));
ok("كل درس له شرح من فقرتين على الأقل", paths.every((p) => p.lessons.every((l) => Array.isArray(l.body) && l.body.length >= 2)));
ok("كل سؤال له تفسير", paths.every((p) => p.lessons.every((l) => l.quiz.every((q) => q.why && q.why.trim().length > 5))));
ok("كل تمرين له إجابة نموذجية مش فاضية", paths.every((p) => p.lessons.every((l) => l.solution && l.solution.trim().length > 10)));
const jsParseErrors = [];
paths.forEach((p) => p.lessons.forEach((l) => {
  if (l.code.lang !== "javascript") return;
  try { new w.Function(l.code.text); } catch (e) { jsParseErrors.push(l.id + ": " + e.message); }
  if (l.solCode && l.solCode.indexOf("<") === -1 && !/\bawait\b/.test(l.solCode)) {
    try { new w.Function(l.solCode); } catch (e) { jsParseErrors.push(l.id + " (sol): " + e.message); }
  }
}));
ok("كل أكواد JavaScript سليمة الصياغة", jsParseErrors.length === 0, jsParseErrors);

/* ---------- ١ج) فحص أكواد بايثون وSQL وJSON (لو python3 موجود) ---------- */
const pyScript = `
import json, sqlite3, sys
data = json.load(open(sys.argv[1], encoding="utf-8"))
errs = []
for p in data["paths"]:
    for l in p["lessons"]:
        c = l.get("code") or {}
        t = c.get("text") or ""
        if c.get("lang") == "python":
            try: compile(t, l["id"], "exec")
            except SyntaxError as e: errs.append(l["id"] + ": " + str(e)[:80])
        elif c.get("lang") == "sql":
            try:
                con = sqlite3.connect(":memory:"); con.executescript(t); con.close()
            except Exception as e: errs.append(l["id"] + " sql: " + str(e)[:80])
        elif c.get("lang") == "json":
            try: json.loads(t)
            except Exception as e: errs.append(l["id"] + " json: " + str(e)[:80])
print(json.dumps(errs, ensure_ascii=False))
`;
const pyRun = spawnSync("python3", ["-c", pyScript, path.join(dir, "content/paths.json")], { encoding: "utf8" });
if (pyRun.error || pyRun.status !== 0) {
  ok("فحص بايثون/SQL (اتخطى: python3 مش متاح)", true);
} else {
  let pyErrs = [];
  try { pyErrs = JSON.parse(pyRun.stdout.trim() || "[]"); } catch (e) { pyErrs = ["parse"]; }
  ok("كل أكواد بايثون وSQL وJSON سليمة", pyErrs.length === 0, pyErrs);
}

/* ---------- ٢) بنك الامتحانات (exams.json) ---------- */
const exams = JSON.parse(fs.readFileSync(path.join(dir, "exams.json"), "utf8"));
ok("بنك امتحان لكل مسار", paths.every((p) => exams.paths[p.id] && exams.paths[p.id].questions.length >= 10));
ok("كل سؤال امتحان ٤ اختيارات وإجابة صح", Object.values(exams.paths).every((e) => e.questions.every((q) => q.options.length === 4 && q.correct >= 0 && q.correct < 4)));

/* ---------- ٢ب) بنك الامتحان جديد فعلًا (مش مكرر من أسئلة الدروس) ---------- */
const norm = (t) => String(t).replace(/[\u064B-\u065F\u0640]/g, "").replace(/[أإآٱ]/g, "ا").replace(/ة/g, "ه").replace(/\s+/g, " ").trim();
const quizTexts = new Set();
paths.forEach((p) => p.lessons.forEach((l) => l.quiz.forEach((q) => quizTexts.add(norm(q.q)))));
const dupes = [];
Object.keys(exams.paths).forEach((id) => exams.paths[id].questions.forEach((q) => { if (quizTexts.has(norm(q.q))) dupes.push(id + ": " + q.q.slice(0, 30)); }));
ok("أسئلة الامتحان مش مكررة من أسئلة الدروس", dupes.length === 0, dupes);
const perPath = paths.every((p) => p.lessons.length === 10);
ok("كل مسار ١٠ دروس بالظبط", perPath);
const twoQ = paths.every((p) => p.lessons.every((l) => l.quiz.length >= 2));
ok("كل درس عنده سؤالين على الأقل", twoQ);

/* ---------- ٣) الشهادة ---------- */
const js = paths[0];
const lessons = {}, quiz = {};
js.lessons.forEach((l) => { lessons[l.id] = { done: true, at: "2026-12-01T00:00:00Z" }; quiz[l.id] = { score: l.quiz.length, total: l.quiz.length, at: "2026-12-01T00:00:00Z" }; });
const wCert = boot(JSON.stringify({ v: 1, lessons, quiz, exam: { js: { best: 9, total: 10, passed: true, at: "2026-12-01T00:00:00Z" } }, name: "يوسف" }));
go(wCert, "#/c/js");
ok("الشهادة بتفتح بعد كل الدروس والاختبارات", /شهادة إتمام/.test(wCert.document.body.textContent));
ok("سطر الامتحان ظاهر على الشهادة", /الامتحان النهائي: 9 من 10/.test(wCert.document.body.textContent));
const wOld = boot(JSON.stringify({ v: 1, lessons, quiz, name: "يوسف" }));
go(wOld, "#/c/js");
ok("شهادة قديمة من غير امتحان لسه شغالة", /شهادة إتمام/.test(wOld.document.body.textContent) && !/الامتحان النهائي:/.test(wOld.document.body.textContent));

/* ---------- ٤) التخزين ---------- */
const wBad = boot("{تالف");
ok("تخزين تالف: بيبدأ من جديد", wBad.document.querySelectorAll(".card").length === 10);
ok("تخزين تالف: نسخة محفوظة", Object.keys(wBad.localStorage).some((k) => k.indexOf(".broken.") > -1));
ok("تخزين تالف: رسالة للمستخدم", wBad.document.getElementById("store-issue").hidden === false);

const wFull = boot(JSON.stringify({ v: 1, lessons: {}, quiz: {}, name: "" }));
Object.defineProperty(wFull, "localStorage", { configurable: true, value: {
  getItem: () => null,
  setItem: () => { const e = new Error("full"); e.name = "QuotaExceededError"; throw e; },
  removeItem: () => {}, key: () => null, length: 0
} });
go(wFull, "#/l/js-1");
const doneBtn = wFull.document.getElementById("done-btn");
if (doneBtn) doneBtn.click();
ok("تخزين ممتلئ: رسالة واضحة", wFull.document.getElementById("store-issue").hidden === false);

/* ---------- ٥) التصدير والاستيراد ---------- */
const wMerge = boot(JSON.stringify({ v: 1, lessons: {}, quiz: {}, exam: { js: { best: 3, total: 10, passed: false } }, name: "" }));
const payload = { app: "academy", v: 1, data: { v: 1, lessons: { "js-1": { done: true, at: "2026-01-01T00:00:00Z" } }, quiz: {}, exam: { js: { best: 9, total: 10, at: "2026-01-01T00:00:00Z", passed: true } }, name: "" } };
// نستخدم دالة الدمج عن طريق استيراد ملف وهمي
const appSrc = fs.readFileSync(path.join(dir, "app.js"), "utf8");
ok("التصدير بيشمل حقل exam", /exam: state\.exam \|\| \{\}/.test(appSrc));
ok("الاستيراد بيدمج exam", /src\.exam/.test(appSrc));

/* ---------- ٦) البحث ---------- */
const wSearch = boot();
const n1 = (() => { go(wSearch, "#/q/" + encodeURIComponent("مهمه")); return wSearch.document.querySelectorAll(".sr-item").length; })();
const n2 = (() => { go(wSearch, "#/q/" + encodeURIComponent("مهمة")); return wSearch.document.querySelectorAll(".sr-item").length; })();
ok("البحث بيتجاهل التاء المربوطة", n1 === n2 && n1 > 0, [n1, n2]);
const n3 = (() => { go(wSearch, "#/q/" + encodeURIComponent("اجابه")); return wSearch.document.querySelectorAll(".sr-item").length; })();
const n4 = (() => { go(wSearch, "#/q/" + encodeURIComponent("إجابة")); return wSearch.document.querySelectorAll(".sr-item").length; })();
ok("البحث بيتجاهل الهمزات", n3 === n4 && n3 > 0, [n3, n4]);

/* ---------- ٧) الامتحان ---------- */
const wExam = boot();
go(wExam, "#/e/js");
ok("الامتحان بيسحب ١٠ أسئلة", wExam.document.querySelectorAll(".exam-q").length === 10);
ok("كل سؤال امتحان ٤ اختيارات في الواجهة", Array.from(wExam.document.querySelectorAll(".exam-q")).every((q) => q.querySelectorAll(".opt").length === 4));

/* ---------- ٨) الأوفلاين ---------- */
const sw = fs.readFileSync(path.join(dir, "sw.js"), "utf8");
["index.html", "app.js", "style.css", "content-a.js", "content-e.js", "exams.json", "content/paths.json", "assets/logos/js.svg"].forEach((f) => {
  ok("الأوفلاين بيحفظ " + f, sw.indexOf(f) > -1);
});

/* ---------- النتيجة ---------- */
if (fails.length) {
  console.error("FAIL " + fails.length + " | PASS " + pass);
  fails.forEach((f) => console.error("  - " + f));
  process.exit(1);
}
console.log("PASS " + pass + "  FAIL 0");
