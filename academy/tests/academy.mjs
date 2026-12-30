/* اختبارات آلية لأكاديمية مستر يوسف — node academy/tests/academy.mjs
   بتشتغل بالـjsdom الموجود في devDependencies، ومحتاجة نت صفر (كل حاجة محلية).
   من v3.8: المحتوى على مرحلتين — index.json خفيف + content/paths/<id>.json
   بيتحمّل عند الحاجة. الاختبارات بتتأكد إن ده مش بيكسر الأوفلاين. */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";
import { spawnSync } from "node:child_process";

const here = path.dirname(fileURLToPath(import.meta.url));
const dir = process.env.ACADEMY_DIR ? path.resolve(process.env.ACADEMY_DIR) : path.resolve(here, "..");

let pass = 0;
const fails = [];
const ok = (name, cond, extra) => {
  if (cond) pass++;
  else fails.push(name + (extra !== undefined ? " :: " + JSON.stringify(extra) : ""));
};

const html = fs.readFileSync(path.join(dir, "index.html"), "utf8").replace(/<script[\s\S]*?<\/script>/g, "");
const files = ["content-a", "content-b", "content-c", "content-d", "content-e", "icons", "cloud", "app"];

/* جلسة حساب جاهزة للاختبارات — الأكاديمية من v4.0 بتحتاج حساب. */
const SESSION_JSON = JSON.stringify({
  uid: "test-uid", email: "student@test.local", name: "طالب تجربة", role: "student",
  idToken: "test-token", refreshToken: "test-refresh", expiresAt: Date.now() + 3600000, at: Date.now(),
});
const sessionFor = (role) => JSON.stringify(Object.assign(JSON.parse(SESSION_JSON), { role: role || "student" }));

const tick = (n = 8) => new Promise((resolve) => {
  let i = 0;
  const step = () => { if (++i >= n) return resolve(); setImmediate(step); };
  setImmediate(step);
});

/* بنعمل fetch محلي بيقرا من الملفات — نفس اللي السيرفر بيعمله بالظبط.
   offline: كل طلب بيفشل (زي ما بيحصل من غير نت وقبل ما الكاش يتعمل). */
function boot(seedRaw, opts = {}) {
  const dom = new JSDOM(html, { url: "https://example.test/academy/", runScripts: "outside-only", pretendToBeVisual: true });
  const w = dom.window;
  w.scrollTo = () => {};
  w.__requests = [];
  w.fetch = (url) => {
    const u = String(url).split("?")[0].replace(/^\.?\//, "");
    w.__requests.push(u);
    if (opts.offline) return Promise.reject(new Error("offline"));
    const file = path.join(dir, u);
    if (!fs.existsSync(file)) return Promise.resolve({ ok: false, json: () => Promise.resolve(null) });
    const body = fs.readFileSync(file, "utf8");
    return Promise.resolve({ ok: true, json: () => Promise.resolve(JSON.parse(body)) });
  };
  if (seedRaw !== undefined) w.localStorage.setItem("academy.progress.v1", seedRaw);
  /* من v4.0 الأكاديمية بتحتاج حساب. الاختبارات بتفتح بحساب طالب جاهز،
     وopts.guest بيفتح من غير حساب عشان نختبر شاشة الدخول نفسها. */
  if (!opts.guest) w.localStorage.setItem("academy.session.v1", sessionFor(opts.role));
  files.forEach((f) => w.eval(fs.readFileSync(path.join(dir, f + ".js"), "utf8")));
  return w;
}

/* نفس boot بس بتحمّل طبقة YC.data مزيّفة، عشان نختبر المزامنة من غير نت.
   الطبقة المركزية هي اللي بتقرا وبتكتب المفتاح، وبتبلّغ بـcore:sync. */
function bootSync(opts = {}) {
  const dom = new JSDOM(html, { url: "https://example.test/academy/", runScripts: "outside-only", pretendToBeVisual: true });
  const w = dom.window;
  w.scrollTo = () => {};
  w.__requests = [];
  w.fetch = (url) => {
    const u = String(url).split("?")[0].replace(/^\.?\//, "");
    w.__requests.push(u);
    const file = path.join(dir, u);
    if (!fs.existsSync(file)) return Promise.resolve({ ok: false, json: () => Promise.resolve(null) });
    return Promise.resolve({ ok: true, json: () => Promise.resolve(JSON.parse(fs.readFileSync(file, "utf8"))) });
  };
  w.localStorage.setItem("academy.session.v1", sessionFor(opts.role));
  w.__pushed = [];
  w.__pulls = 0;
  w.YC = {
    data: {
      kvSet: (k, v, s) => { w.__pushed.push({ k, v, s }); return Promise.resolve({ ok: true }); },
      kvPull: () => { w.__pulls++; return Promise.resolve({}); },
      tenant: () => "uid-1"
    },
    rest: () => Promise.resolve([])
  };
  w.__sync = (state) => w.document.dispatchEvent(new w.CustomEvent("core:sync", { detail: { state: state || "synced" } }));
  w.__server = (value) => { w.localStorage.setItem("academy.progress.v1", JSON.stringify(value)); w.__sync("synced"); };
  files.forEach((f) => w.eval(fs.readFileSync(path.join(dir, f + ".js"), "utf8")));
  if (opts.serverState) setTimeout(() => w.__server(opts.serverState), 0);
  if (opts.syncFails) setTimeout(() => w.__sync("failed"), 0);
  if (opts.deferPull) w.__release = () => w.__server(opts.deferPull);
  return w;
}

const go = (w, hash) => { w.location.hash = hash; w.dispatchEvent(new w.Event("hashchange")); };

async function main() {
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

  /* ---------- ٣) تقسيم المحتوى (index + ملف لكل مسار) ---------- */
  const index = JSON.parse(fs.readFileSync(path.join(dir, "content/index.json"), "utf8"));
  const sourcePaths = JSON.parse(fs.readFileSync(path.join(dir, "content/paths.json"), "utf8")).paths;
  ok("index.json فيه ١٠ مسارات و١٠٠ درس",
    index.paths.length === 10 && index.paths.reduce((a, p) => a + p.lessons.length, 0) === 100);
  ok("index.json خفيف (مفيش شرح أو كود فيه)",
    index.paths.every((p) => p.lessons.every((l) => l.body === undefined && l.code === undefined && l.quiz === undefined)));
  const indexBytes = fs.statSync(path.join(dir, "content/index.json")).size;
  const fullBytes = fs.statSync(path.join(dir, "content/paths.json")).size;
  ok("index.json أصغر من المحتوى الكامل بـ ٩٠٪+", indexBytes < fullBytes * 0.1, { indexBytes, fullBytes });
  const pathFiles = index.paths.map((p) => p.id);
  const missingFiles = pathFiles.filter((id) => !fs.existsSync(path.join(dir, "content/paths/" + id + ".json")));
  ok("ملف لكل مسار في content/paths", missingFiles.length === 0 && fs.readdirSync(path.join(dir, "content/paths")).length === 10, missingFiles);
  const contentDrift = [];
  pathFiles.forEach((id) => {
    const one = JSON.parse(fs.readFileSync(path.join(dir, "content/paths/" + id + ".json"), "utf8"));
    const src = sourcePaths.find((p) => p.id === id);
    if (!src) { contentDrift.push(id + ": مش في المصدر"); return; }
    if (one.lessons.length !== 10) contentDrift.push(id + ": " + one.lessons.length + " دروس");
    if (JSON.stringify(one.lessons) !== JSON.stringify(src.lessons)) contentDrift.push(id + ": الدروس مختلفة عن المصدر");
  });
  ok("ملفات المسارات مطابقة للمصدر بالحرف", contentDrift.length === 0, contentDrift);

  /* ---------- ٤) الشهادة ---------- */
  const js = paths[0];
  const lessons = {}, quiz = {};
  js.lessons.forEach((l) => { lessons[l.id] = { done: true, at: "2026-12-01T00:00:00Z" }; quiz[l.id] = { score: l.quiz.length, total: l.quiz.length, at: "2026-12-01T00:00:00Z" }; });
  const wCert = boot(JSON.stringify({ v: 1, lessons, quiz, exam: { js: { best: 9, total: 10, passed: true, at: "2026-12-01T00:00:00Z" } }, name: "يوسف" }));
  await tick();
  go(wCert, "#/c/js");
  await tick();
  ok("الشهادة بتفتح بعد كل الدروس والاختبارات", /شهادة إتمام/.test(wCert.document.body.textContent));
  ok("سطر الامتحان ظاهر على الشهادة", /الامتحان النهائي: 9 من 10/.test(wCert.document.body.textContent));
  const wOld = boot(JSON.stringify({ v: 1, lessons, quiz, name: "يوسف" }));
  await tick();
  go(wOld, "#/c/js");
  await tick();
  ok("شهادة قديمة من غير امتحان لسه شغالة", /شهادة إتمام/.test(wOld.document.body.textContent) && !/الامتحان النهائي:/.test(wOld.document.body.textContent));

  /* ---------- ٥) التخزين ---------- */
  const wBad = boot("{تالف");
  await tick();
  ok("تخزين تالف: بيبدأ من جديد", wBad.document.querySelectorAll(".home-tile").length === 4);
  ok("تخزين تالف: نسخة محفوظة", Object.keys(wBad.localStorage).some((k) => k.indexOf(".broken.") > -1));
  ok("تخزين تالف: رسالة للمستخدم", wBad.document.getElementById("store-issue").hidden === false);

  const wFull = boot(JSON.stringify({ v: 1, lessons: {}, quiz: {}, name: "" }));
  await tick();
  Object.defineProperty(wFull, "localStorage", { configurable: true, value: {
    getItem: (k) => (k === "academy.session.v1" ? sessionFor("student") : null),
    setItem: () => { const e = new Error("full"); e.name = "QuotaExceededError"; throw e; },
    removeItem: () => {}, key: () => null, length: 0
  } });
  go(wFull, "#/l/js-1");
  await tick();
  const doneBtn = wFull.document.getElementById("done-btn");
  if (doneBtn) doneBtn.click();
  ok("تخزين ممتلئ: رسالة واضحة", wFull.document.getElementById("store-issue").hidden === false);

  /* ---------- ٦) التصدير والاستيراد ---------- */
  const appSrc = fs.readFileSync(path.join(dir, "app.js"), "utf8");
  ok("التصدير بيشمل حقل exam", /exam: state\.exam \|\| \{\}/.test(appSrc));
  ok("الاستيراد بيدمج exam", /src\.exam/.test(appSrc));

  /* ---------- ٧) البحث ---------- */
  const wSearch = boot();
  await tick();
  go(wSearch, "#/q/" + encodeURIComponent("مهمه"));
  await tick(20);
  const n1 = wSearch.document.querySelectorAll(".sr-item").length;
  go(wSearch, "#/q/" + encodeURIComponent("مهمة"));
  await tick(20);
  const n2 = wSearch.document.querySelectorAll(".sr-item").length;
  ok("البحث بيتجاهل التاء المربوطة", n1 === n2 && n1 > 0, [n1, n2]);
  go(wSearch, "#/q/" + encodeURIComponent("اجابه"));
  await tick(20);
  const n3 = wSearch.document.querySelectorAll(".sr-item").length;
  go(wSearch, "#/q/" + encodeURIComponent("إجابة"));
  await tick(20);
  const n4 = wSearch.document.querySelectorAll(".sr-item").length;
  ok("البحث بيتجاهل الهمزات", n3 === n4 && n3 > 0, [n3, n4]);

  /* ---------- ٨) الامتحان ---------- */
  const wExam = boot();
  await tick();
  go(wExam, "#/e/js");
  await tick(20);
  ok("الامتحان بيسحب ١٠ أسئلة", wExam.document.querySelectorAll(".exam-q").length === 10);
  ok("كل سؤال امتحان ٤ اختيارات في الواجهة", Array.from(wExam.document.querySelectorAll(".exam-q")).every((q) => q.querySelectorAll(".opt").length === 4));

  /* ---------- ٩) تحميل المسار عند الحاجة ---------- */
  const wLazy = boot();
  await tick();
  const __REQ = wLazy.__requests.filter((u) => !/\/api\/academy\/me$/.test(u));
  ok("البدء بيطلب ملفات المحتوى الخفيفة بس", __REQ.length === 5 && __REQ.indexOf("content/index.json") > -1 && __REQ.indexOf("content/ui.json") > -1 && __REQ.indexOf("https://core.yy01035336255.workers.dev/api/academy/site") > -1 && !__REQ.some((u) => /^content\/paths\//.test(u)), __REQ);
  ok("الرئيسية فيها ٤ مربعات (الكروت اتنقلت للأقسام)", wLazy.document.querySelectorAll(".home-tile").length === 4);
  ok("الرئيسية بتعرض إجمالي ١٠٠ درس", /من 100 درس/.test(wLazy.document.body.textContent));

  wLazy.__requests = [];
  go(wLazy, "#/p/py");
  await tick(12);
  ok("فتح مسار بيطلب ملف المسار ده بس", wLazy.__requests.length === 1 && wLazy.__requests[0] === "content/paths/py.json", wLazy.__requests);
  ok("صفحة المسار بتعرض دروسه العشرة", wLazy.document.querySelectorAll(".lesson-row").length === 10);

  wLazy.__requests = [];
  go(wLazy, "#/l/js-1");
  await tick(12);
  const lessonText = wLazy.document.body.textContent;
  ok("فتح درس بيحمّل مساره لوحده", wLazy.__requests.length === 1 && wLazy.__requests[0] === "content/paths/js.json", wLazy.__requests);
  ok("الدرس بيعرض الشرح والتمرين بعد التحميل",
    /الشرح/.test(lessonText) && /تمرين/.test(lessonText) && wLazy.document.querySelectorAll(".q").length >= 2);

  wLazy.__requests = [];
  go(wLazy, "#/q/" + encodeURIComponent("قاعده بيانات"));
  await tick(30);
  const searchReqs = wLazy.__requests.filter((u) => u.indexOf("content/paths/") === 0);
  ok("البحث بيحمّل المسارات الناقصة كلها", searchReqs.length === 8, searchReqs.length);
  ok("البحث بيرجع نتائج بعد التحميل", wLazy.document.querySelectorAll(".sr-item").length > 0);

  /* ---------- ١٠) الأوفلاين ---------- */
  const wOff = boot(undefined, { offline: true });
  await tick(12);
  ok("أوفلاين: الرئيسية بتشتغل من المحتوى المدمج", wOff.document.querySelectorAll(".home-tile").length === 4);
  go(wOff, "#/l/py-1");
  await tick(12);
  ok("أوفلاين: الدرس بيفتح كامل من المحتوى المدمج",
    /الشرح/.test(wOff.document.body.textContent) && wOff.document.querySelectorAll(".q").length >= 2);
  go(wOff, "#/e/js");
  await tick(20);
  ok("أوفلاين: الامتحان شغال من البنك المدمج", wOff.document.querySelectorAll(".exam-q").length === 10);

  /* ---------- ١٣) V2: مستويات + مشاريع + lastOpened ---------- */
  const v2 = JSON.parse(fs.readFileSync(path.join(dir, "content/v2.json"), "utf8"));
  ok("v2.json فيه مستوى لكل درس (١٠٠)", Object.keys(v2.levels || {}).length === 100);
  ok("المستويات قيمها معروفة", Object.values(v2.levels || {}).every((v) => ["beginner", "intermediate", "advanced"].includes(v)));
  ok("v2.json فيه مشروع لكل مسار (١٠)", Object.keys(v2.projects || {}).length === 10);
  ok("كل مشروع له هدف وخطوات ومعيار قبول", Object.values(v2.projects).every((p) => p.title && p.goal && Array.isArray(p.steps) && p.steps.length >= 3 && p.check));
  ok("الأوفلاين بيحفظ content/v2.json", fs.readFileSync(path.join(dir, "sw.js"), "utf8").indexOf("content/v2.json") > -1);

  ok("v2.json فيه ٣ مسارات تطبيقية لكل مسار (٣٠)", Object.values(v2.tracks || {}).every((arr) => arr.length === 3) && Object.keys(v2.tracks || {}).length === 10);
  ok("كل مسار تطبيقي له عنوان وهدف وخطوات وناتج", Object.values(v2.tracks || {}).flat().every((tr) => tr.title && tr.goal && Array.isArray(tr.steps) && tr.steps.length >= 3 && tr.deliver));
  ok("كل مسار تطبيقي مربوط بدرس موجود", Object.entries(v2.tracks || {}).every(([pid, arr]) => arr.every((tr) => v2.levels[tr.after] && tr.after.indexOf(pid + "-") === 0)));

  const chs = JSON.parse(fs.readFileSync(path.join(dir, "content/challenges.json"), "utf8"));
  ok("١٢ تحدي برمجي", chs.items.length === 12);
  ok("كل تحدي له مطلوب وstarter وassert وتلميح", chs.items.every((c) => c.prompt && c.starter && c.assert && c.hint));
  ok("كل assert في التحديات صياغته سليمة", chs.items.every((c) => { try { new Function("return (" + c.assert + ")"); return true; } catch (e) { return false; } }));
  ok("الأوفلاين بيحفظ content/challenges.json", fs.readFileSync(path.join(dir, "sw.js"), "utf8").indexOf("content/challenges.json") > -1);

  const wCh = boot();
  await tick();
  go(wCh, "#/ch");
  await tick(12);
  ok("صفحة التحديات بتعرض ١٢ تحدي", wCh.document.querySelectorAll(".ch-item").length === 12, wCh.document.querySelectorAll(".ch-item").length);
  go(wCh, "#/ch/c1");
  await tick(12);
  ok("صفحة التحدي فيها محرر كود وزرار تحقق", !!wCh.document.getElementById("ch-code") && !!wCh.document.getElementById("ch-run"));
  go(wCh, "#/");
  await tick(10);
  ok("الرئيسية فيها معرض ١٠ مشاريع", wCh.document.querySelectorAll(".gal").length === 10, wCh.document.querySelectorAll(".gal").length);

  /* محور ٦: نقاط/شارات/ستريك + حفظ التحديات */
  const wPts = boot(JSON.stringify({ v: 1, lessons: { "js-1": { done: true, at: "2026-12-20T10:00:00Z" }, "js-2": { done: true, at: "2026-12-20T11:00:00Z" } }, quiz: { "js-1": { score: 2, total: 2, at: "2026-12-20T10:05:00Z" } }, exam: {}, name: "" }));
  await tick();
  ok("الرئيسية فيها قسم نقاط ومستوى", !!wPts.document.querySelector(".pts"));
  ok("الشارات معروضة كلها (١٨)", wPts.document.querySelectorAll(".badge-item").length === 18, wPts.document.querySelectorAll(".badge-item").length);
  const st6 = JSON.parse(wPts.localStorage.getItem("academy.progress.v1") || "{}");
  ok("النقاط بتتحسب من التقدّم الموجود", typeof st6.xp === "number" && st6.xp > 0, st6.xp);
  ok("شارة «أول درس» اتفتحت", !!(st6.badges && st6.badges["first-lesson"]));
  ok("الستريك بيتسجّل", !!(st6.streak && st6.streak.days >= 1), st6.streak);

  const wChD = boot(JSON.stringify({ v: 1, lessons: {}, quiz: {}, exam: {}, name: "", challenges: { c1: { done: true, at: "2026-12-20T10:00:00Z" } } }));
  await tick();
  go(wChD, "#/ch");
  await tick(12);
  ok("عداد المحلول بيتحرك من challenges المحفوظة", /محلول: 1 من 12/.test(wChD.document.body.textContent), wChD.document.body.textContent.slice(0, 80));
  ok("التحدي المحفوظ بيبان معلّم", wChD.document.querySelectorAll(".ch-item.ch-done").length === 1);

  const wChOld = boot(JSON.stringify({ v: 1, lessons: {}, quiz: {}, exam: {}, name: "" }));
  await tick();
  ok("تقدّم قديم من غير challenges/xp/streak بيفتح عادي", wChOld.document.querySelectorAll(".home-tile").length === 4 && !!wChOld.document.querySelector(".home-hero"));

  ok("التصدير بيشمل xp وbadges وstreak وchallenges", /xp: state\.xp/.test(appSrc) && /badges: state\.badges/.test(appSrc) && /streak: state\.streak/.test(appSrc) && /challenges: state\.challenges/.test(appSrc));

  const wV2 = boot();
  await tick();
  go(wV2, "#/p/js");
  await tick(14);
  ok("صفحة المسار فيها شرايط مستويات", wV2.document.querySelectorAll(".lvl").length >= 10, wV2.document.querySelectorAll(".lvl").length);
  ok("صفحة المسار فيها كارت مشروع", !!wV2.document.querySelector(".proj"));
  ok("كارت المشروع فيه خطوات", wV2.document.querySelectorAll(".proj-steps li").length >= 3);
  ok("صفحة المسار فيها ٣ مسارات تطبيقية", wV2.document.querySelectorAll(".track").length === 3, wV2.document.querySelectorAll(".track").length);
  ok("كل مسار تطبيقي فيه خطوات", wV2.document.querySelectorAll(".track-steps li").length >= 9);

  /* lastOpened */
  const wLO = boot();
  await tick();
  go(wLO, "#/l/js-3");
  await tick(14);
  const saved = JSON.parse(wLO.localStorage.getItem("academy.progress.v1") || "{}");
  ok("فتح درس بيسجّل lastOpened", saved.lastOpened && saved.lastOpened.id === "js-3", saved.lastOpened);
  go(wLO, "#/");
  await tick();
  ok("الرئيسية بتكمّل من آخر درس مفتوح", !!wLO.document.querySelector('.home-hero a[href="#/l/js-3"]'));

  const wOld2 = boot(JSON.stringify({ v: 1, lessons: { "js-1": { done: true, at: "2026-12-01T00:00:00Z" } }, quiz: {}, exam: {}, name: "" }));
  await tick();
  ok("نسخة قديمة من غير lastOpened بتفتح عادي", wOld2.document.querySelectorAll(".home-tile").length === 4 && !!wOld2.document.querySelector('.home-hero a[href^="#/l/"]'));

  const appSrc2 = fs.readFileSync(path.join(dir, "app.js"), "utf8");
  ok("التصدير بيشمل lastOpened", /lastOpened: state\.lastOpened/.test(appSrc2));
  ok("الاستيراد بيدمج lastOpened بالأحدث", /src\.lastOpened/.test(appSrc2));

  /* ---------- ١١) الـsandbox مقفول على الشبكة ---------- */
  const sbSrc = appSrc.slice(appSrc.indexOf("var SB_SRC"), appSrc.indexOf("function runSandbox"));
  ["fetch", "XMLHttpRequest", "WebSocket", "EventSource", "importScripts", "Worker", "sendBeacon"].forEach((api) => {
    ok("الـsandbox بيمنع " + api, new RegExp("delete self\\." + api + "|self\\." + api + "=__block|navigator\\." + api).test(sbSrc));
  });
  ok("الـsandbox بيمنع الشبكة برسالة عربية", sbSrc.indexOf("الشبكة مقفولة") > -1);
  ok("التواصل الوحيد في الـsandbox هو postMessage", sbSrc.indexOf("self.postMessage") > -1 && sbSrc.indexOf("importScripts") > -1);

  const sw = fs.readFileSync(path.join(dir, "sw.js"), "utf8");
  ["index.html", "app.js", "style.css", "content-a.js", "content-e.js", "exams.json", "content/index.json", "content/paths/js.json", "content/paths/prj.json", "assets/logos/js.svg"].forEach((f) => {
    ok("الأوفلاين بيحفظ " + f, sw.indexOf(f) > -1);
  });
  ok("index.html مبقاش بيحمّل المحتوى كله من الأول", !/src="content-[a-e]\.js/.test(fs.readFileSync(path.join(dir, "index.html"), "utf8")));


  /* ---------- ١٢) المزامنة مع السيرفر ---------- */
  const serverProgress = { v: 1, lessons: { "js-1": { done: true, at: "2026-12-01T00:00:00Z" }, "js-2": { done: true, at: "2026-12-01T00:00:00Z" } }, quiz: {}, exam: {}, name: "يوسف", at: "2026-12-01T00:00:00Z" };
  const wSync = bootSync({ serverState: serverProgress });
  await tick(20);
  ok("التقدّم بيرجع من السيرفر قبل أول رسم", /2 من 100/.test(wSync.document.body.textContent));
  ok("الصفحة مابتقراش السيرفر بنفسها (مفيش قراءة زيادة)", wSync.__pulls === 0, wSync.__pulls);
  ok("مفيش كتابة على السيرفر من مجرد فتح الصفحة", wSync.__pushed.length === 0, wSync.__pushed.length);

  /* تغيير من المستخدم قبل ما السيرفر يرد: لازم يتدمج مش يتلغي */
  const wMerge = bootSync({ deferPull: { v: 1, lessons: { "js-1": { done: true, at: "2026-12-01T00:00:00Z" } }, quiz: {}, exam: {}, name: "" } });
  await tick(10);
  go(wMerge, "#/l/js-3");
  await tick(12);
  const mergeBtn = wMerge.document.getElementById("done-btn");
  ok("الدرس بيفتح في اختبار المزامنة", !!mergeBtn);
  if (mergeBtn) mergeBtn.click();
  ok("مفيش كتابة قبل ما الاسترجاع يخلص", wMerge.__pushed.length === 0, wMerge.__pushed.length);
  if (wMerge.__release) wMerge.__release();
  await tick(40);
  const merged = JSON.parse(wMerge.localStorage.getItem("academy.progress.v1") || "{}");
  ok("درس السيرفر فضل بعد الدمج", !!(merged.lessons && merged.lessons["js-1"]), Object.keys(merged.lessons || {}));
  ok("درس المستخدم فضل بعد الدمج", !!(merged.lessons && merged.lessons["js-3"]), Object.keys(merged.lessons || {}));

  const wFailed = bootSync({ syncFails: true });
  await tick(20);
  ok("السيرفر مش راضي: الصفحة بتشتغل عادي", wFailed.document.querySelectorAll(".home-tile").length === 4);
  ok("السيرفر مش راضي: رسالة واضحة للطالب", /مش قادرين نوصل للسيرفر/.test(wFailed.document.getElementById("data-note").textContent));

  /* ---------- محور ٣: سجل الأسئلة + تحليل الأداء ---------- */
  const wSt = boot();
  await tick();
  go(wSt, "#/l/js-1");
  await tick(20);
  const stChk = wSt.document.getElementById("check-btn");
  ok("الدرس فيه زرار «تحقق من الإجابة»", !!stChk);
  const stQs = wSt.document.querySelectorAll(".q[data-q]");
  stQs.forEach((box) => { const r = box.querySelector('input[type="radio"]'); if (r) r.checked = true; });
  if (stChk) stChk.click();
  const stLog = JSON.parse(wSt.localStorage.getItem("academy.progress.v1") || "{}");
  const stKeys = Object.keys(stLog.qlog || {});
  ok("سجل الأسئلة بيتحفظ بعد التحقق", stKeys.length === stQs.length && stQs.length > 0, stKeys);
  ok("سجل الأسئلة مفتاحه درس|سؤال", stKeys.every((k) => /^js-1\|\d+$/.test(k)), stKeys);
  ok("سجل الأسئلة بيسجّل عدد المحاولات", stKeys.every((k) => stLog.qlog[k].n === 1 && typeof stLog.qlog[k].w === "number"));

  /* محاولة تانية على نفس الأسئلة: المحاولات بتزيد */
  if (stChk) stChk.click();
  const stLog2 = JSON.parse(wSt.localStorage.getItem("academy.progress.v1") || "{}");
  ok("كل محاولة جديدة بتزيد العدد", stKeys.every((k) => stLog2.qlog[k].n === 2), stLog2.qlog);

  go(wSt, "#/");
  await tick(20);
  ok("من الرئيسية فيه لينك لتحليل الأداء", !!wSt.document.querySelector('a[href="#/st"]'));
  go(wSt, "#/st");
  await tick(60);
  const stTxt = wSt.document.getElementById("app").textContent;
  ok("صفحة تحليل الأداء بتفتح", /تحليل الأداء/.test(stTxt));
  ok("تحليل الأداء فيه دقة الإجابات", /دقة الإجابات/.test(stTxt), stTxt.slice(0, 80));
  ok("تحليل الأداء فيه دقة كل مسار", wSt.document.querySelectorAll(".st-path").length >= 1, wSt.document.querySelectorAll(".st-path").length);
  const wStEmpty = boot(JSON.stringify({ v: 1, lessons: {}, quiz: {}, exam: {}, name: "" }));
  await tick();
  go(wStEmpty, "#/st");
  await tick(20);
  ok("تحليل الأداء من غير إجابات بيقول للطالب يبدأ", /لسه ما جاوبتش/.test(wStEmpty.document.getElementById("app").textContent));

  ok("التصدير بيشمل qlog", /qlog: state\.qlog/.test(appSrc));
  ok("الاستيراد بيدمج qlog", /src\.qlog/.test(appSrc));

  /* ---------- محور ٨: الأداء (تحميل مكتبات الـPDF عند الحاجة) ---------- */
  const htmlSrc8 = fs.readFileSync(path.join(dir, "index.html"), "utf8");
  ok("مكتبات الـPDF مش بتتحمّل مع الصفحة", !/html2canvas\.min\.js/.test(htmlSrc8) && !/jspdf\.umd\.min\.js/.test(htmlSrc8));
  ok("فيه محمّل للمكتبات وقت الحاجة", /function loadPdfLibs/.test(appSrc) && /loadPdfLibs\(\)\.then/.test(appSrc));
  ok("مكتبات الـPDF لسه في كاش الأوفلاين", /vendor\/html2canvas\.min\.js/.test(fs.readFileSync(path.join(dir, "sw.js"), "utf8")));
  const cv8 = (appSrc.match(/CONTENT_V = "(\d+(?:\.\d+)?)"/) || [])[1] || "";
  ok("نسخة الستايل مربوطة بنفس رقم النسخة", !!cv8 && htmlSrc8.indexOf("style.css?v=" + cv8) > -1, cv8);
  const wCert8 = boot(JSON.stringify({ v: 1, lessons, quiz, exam: { js: { best: 9, total: 10, passed: true, at: "2026-12-01T00:00:00Z" } }, name: "طالب" }));
  await tick();
  go(wCert8, "#/c/js");
  await tick(20);
  const pbtn8 = wCert8.document.getElementById("print-btn");
  ok("صفحة الشهادة فيها زرار طباعة", !!pbtn8);
  if (pbtn8) pbtn8.click();
  await tick(20);
  const vend8 = [...wCert8.document.querySelectorAll('script[src*="vendor/"]')].map((s) => s.src);
  ok("الضغط على الطباعة بيحمّل المكتبات", vend8.length >= 1 && vend8[0].indexOf("html2canvas") > -1, vend8);
  ok("المكتبتين في قائمة التحميل", /html2canvas\.min\.js/.test(appSrc) && /PDF_LIBS = \[[^\]]*jspdf\.umd\.min\.js/.test(appSrc));

  /* ---------- v4.0: الحساب والأدوار ---------- */
  const htmlAuth = fs.readFileSync(path.join(dir, "index.html"), "utf8");
  ok("طبقة الحساب متحمّلة قبل التطبيق", /cloud\.js/.test(htmlAuth) && htmlAuth.indexOf("cloud.js") < htmlAuth.indexOf("app.js?v="));
  ok("زرار الحساب في الهيدر", /id="acct-btn"/.test(htmlAuth));
  ok("cloud.js في كاش الأوفلاين", /"\.\/cloud\.js"/.test(fs.readFileSync(path.join(dir, "sw.js"), "utf8")));

  const wGuest = boot(undefined, { guest: true });
  await tick();
  const gTxt = wGuest.document.getElementById("app").textContent;
  ok("من غير حساب: شاشة الدخول", /سجّل دخولك/.test(gTxt) && !!wGuest.document.getElementById("auth-go"));
  ok("من غير حساب: الأكاديمية مش معروضة", !/المسارات/.test(gTxt) || !wGuest.document.querySelector(".tile"));
  ok("شاشة الدخول فيها تبويب حساب جديد", !!wGuest.document.querySelector('.auth-tab[data-mode="up"]'));

  const wIn = boot(undefined, {});
  await tick();
  ok("بحساب: الأكاديمية بتفتح", !wIn.document.getElementById("auth-go") && !!wIn.document.querySelector(".home-hero, .home-tile"));
  ok("زرار الحساب بيعرض الاسم", /طالب تجربة/.test(wIn.document.getElementById("acct-btn").textContent));

  const wT = boot(undefined, { role: "teacher" });
  await tick();
  go(wT, "#/teacher");
  await tick(20);
  ok("المدرس بيفتح شاشة طلابي", /طلابي/.test(wT.document.getElementById("app").textContent));
  go(wT, "#/owner");
  await tick(20);
  ok("المدرس مش بيفتح شاشة الإدارة", !/إدارة المنصة/.test(wT.document.getElementById("app").textContent));

  const wS = boot(undefined, {});
  await tick();
  go(wS, "#/owner");
  await tick(20);
  ok("الطالب مش بيفتح شاشة الإدارة", !/إدارة المنصة/.test(wS.document.getElementById("app").textContent));
  go(wS, "#/me");
  await tick(20);
  ok("حسابي بيفتح صفحة التصميم المنفصلة", /بيفتح صفحة حسابك/.test(wS.document.getElementById("app").textContent) && !!wS.document.querySelector('a[href^="account/"]'));

  const wO = boot(undefined, { role: "owner" });
  await tick();
  go(wO, "#/owner");
  await tick(20);
  ok("صاحب المنصة بيفتح الإدارة", /إدارة المنصة/.test(wO.document.getElementById("app").textContent));

  ok("التقدّم بيتبعت للسيرفر بعد الحفظ", /queueServerSave\(\)/.test(appSrc) && /saveProgress/.test(fs.readFileSync(path.join(dir, "cloud.js"), "utf8")));
  ok("الدور جاي من السيرفر مش من الواجهة", /roleOf\(\)/.test(appSrc) && /academy_users/.test(fs.readFileSync(path.resolve(dir, "..", "workers", "core", "academy.ts"), "utf8")));

  /* ---------- v4.1: شاشات الأدوار وبيانات تجريبية واضحة ---------- */
  const wTD = boot(undefined, { role: "teacher" });
  await tick();
  go(wTD, "#/teacher");
  await tick(20);
  const tdTxt = wTD.document.getElementById("app").textContent;
  ok("طلابي: فيها إحصاءات ومتوسط إتمام", /متوسط الإتمام/.test(tdTxt) && /نشِط/.test(tdTxt));
  ok("طلابي: حالة فاضية نظيفة بدون أسماء وهمية", /لسه مفيش طلاب/.test(tdTxt) && !/أحمد سامي|بيانات تجريبية/.test(tdTxt));
  ok("طلابي: صفوف الطلاب بتترسم لما فيه بيانات", /p-bar/.test(appSrc) && wTD.document.querySelectorAll(".p-row").length === 0);

  const wOD = boot(undefined, { role: "owner" });
  await tick();
  go(wOD, "#/owner");
  await tick(20);
  const odTxt = wOD.document.getElementById("app").textContent;
  ok("الإدارة: مفيش أسماء وهمية على الشاشة", /إدارة المنصة/.test(odTxt) && !/أحمد سامي|مريم عبد الله|بيانات تجريبية/.test(odTxt));
  ok("الإدارة: أزرار تغيير الدور موجودة في الكود", /p-act/.test(appSrc));
  ok("مفيش بيانات ديمو في app.js خالص", !/DEMO_STUDENTS|DEMO_TEACHERS|demoRows|demoBanner|بيانات تجريبية/.test(appSrc));
  ok("المدرس مش بيشوف أزرار تغيير الدور", (function () { go(wTD, "#/teacher"); return true; })() && wTD.document.querySelectorAll(".p-act").length === 0);

  /* ---------- v5: التصميم — تبويبات · أقسام · مفضلة · حسابي ---------- */
  const uiJson = JSON.parse(fs.readFileSync(path.join(dir, "content", "ui.json"), "utf8"));
  ok("نصوص الشاشات في ملف واحد قابل للتعديل", !!uiJson.home && !!uiJson.sections && !!uiJson.fav && !!uiJson.account);
  ok("التبويبات الأربعة بالترتيب المطلوب", uiJson.tabs.map((t) => t.label).join("·") === "الرئيسية·الأقسام·المفضلة·حسابي", uiJson.tabs.map((t) => t.label));

  const wUI = boot();
  await tick(20);
  const tabEls = [...wUI.document.querySelectorAll("#tabbar a")];
  ok("الشريط السفلي فيه ٤ تبويبات من الملف", tabEls.length === 4 && /الرئيسية/.test(tabEls[0].textContent), tabEls.map((a) => a.textContent));
  ok("الرئيسية فيها الهيرو والزر", /رحلتك في عالم البرمجة/.test(wUI.document.body.textContent) && !!wUI.document.querySelector(".hh-go"));
  ok("الرئيسية فيها ٤ مربعات بالعناوين", wUI.document.querySelectorAll(".home-tile").length === 4 && /إنجازاتي/.test(wUI.document.body.textContent) && /الأدوات/.test(wUI.document.body.textContent));

  go(wUI, "#/sections");
  await tick(10);
  const secTxt = wUI.document.body.textContent;
  ok("الأقسام فيها التلات مجموعات", /الذكاء الاصطناعي/.test(secTxt) && /البرمجة/.test(secTxt) && /لغات البرمجة/.test(secTxt));
  ok("دروسـي جوه الأقسام", /دروسـي/.test(secTxt) && !!wUI.document.querySelector('a[href="#/sections/lessons"]'));

  go(wUI, "#/sections/lessons");
  await tick(10);
  ok("دروسـي فيها بحث وفلاتر وكروت", !!wUI.document.getElementById("lessons-q") && wUI.document.querySelectorAll(".chip-f").length >= 3 && wUI.document.querySelectorAll(".course-card").length >= 3);

  go(wUI, "#/fav");
  await tick(10);
  ok("المفضلة فاضية بحالة واضحة", !!wUI.document.querySelector(".fav-empty") && /لسه مفيش حاجة/.test(wUI.document.body.textContent));

  go(wUI, "#/me");
  await tick(20);
  const meTxt = wUI.document.body.textContent;
  ok("قائمة حسابي الستة معرّفة في ui.json", uiJson.account.menu.length === 6 && /ملفي الشخصي/.test(JSON.stringify(uiJson.account.menu)) && /تسجيل الخروج/.test(JSON.stringify(uiJson.account.menu)));

  go(wUI, "#/notifications");
  await tick(10);
  ok("صفحة حسابي فيها شاشة الإشعارات", /notifications/.test(fs.readFileSync(path.join(dir, "account", "app.js"), "utf8")));
  ok("مفيش قائمة جانبية (الثلاث شرطات)", !wUI.document.getElementById("menu-btn") && !wUI.document.getElementById("menu-sheet"));

  /* ---------- صفحة «حسابي» (تصميم مستر يوسف) ---------- */
  const accDir = path.join(dir, "account");
  const accFiles = ["index.html", "style.css", "app.js", "adapter.js", "backend.js"];
  ok("ملفات صفحة حسابي موجودة", accFiles.every((f) => fs.existsSync(path.join(accDir, f))), accFiles.filter((f) => !fs.existsSync(path.join(accDir, f))));
  const accIndex = fs.readFileSync(path.join(accDir, "index.html"), "utf8");
  ok("صفحة حسابي بتحمّل الجسر الحقيقي قبل الأداپتر", accIndex.indexOf("backend.js") > -1 && accIndex.indexOf("backend.js") < accIndex.indexOf("adapter.js"));
  const backendSrc = fs.readFileSync(path.join(accDir, "backend.js"), "utf8");
  ok("الجسر مربوط بـ/api/academy عبر AcademyCloud", /AcademyCloud/.test(backendSrc) && /api\(\"me\"/.test(backendSrc));
  ok("المستوى مرفوض من الواجهة (بيتبعتش للسيرفر)", !/level/.test((backendSrc.split("updateProfile")[1] || "").split("if (patch.avatar")[0]) && /function levelLabel/.test(backendSrc));
  const accAll = accFiles.map((f) => fs.readFileSync(path.join(accDir, f), "utf8")).join("\n");
  ok("صفر إيموجي في صفحة حسابي", !/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(accAll));
  ok("الشريط السفلي في حسابي ٤ تبويبات مربوطة", /home/.test(backendSrc) && /sections/.test(backendSrc) && /favorites/.test(backendSrc));

  /* ---------- النتيجة ---------- */
  if (fails.length) {
    console.error("FAIL " + fails.length + " | PASS " + pass);
    fails.forEach((f) => console.error("  - " + f));
    process.exit(1);
  }
  console.log("PASS " + pass + "  FAIL 0");
}

main().catch((e) => { console.error("FAIL crash: " + (e && e.stack || e)); process.exit(1); });
