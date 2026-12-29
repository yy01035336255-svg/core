/* ============================================================
   اختبار آلي لتصحيح التمارين — node academy/tests/checks.mjs
   ------------------------------------------------------------
   لكل درس فيه check:
     • الإجابة النموذجية (solCode) لازم تعدّي.
     • إجابة غلط (مثال الدرس، أو كود فاضي) لازم تفشل.
   بيستخدم نفس دوال التشغيل اللي في checks.js (مش نسخة تانية)،
   وبينفّذ بايثون وSQL على python3 المحلي (نفس sqlite3 ونفس اللغة)،
   وHTML في jsdom بنفس buildDoc بتاع مشغّل المحرر.
   ============================================================ */
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";
import { buildDoc } from "../../editor/js/runner-page.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const dir = path.resolve(here, "..");
const full = JSON.parse(fs.readFileSync(path.join(dir, "content/paths.json"), "utf8"));

import vm from "node:vm";
const sandbox = new JSDOM("<!doctype html><html><body></body></html>", { url: "https://example.test/academy/", runScripts: "outside-only" });
vm.runInContext(fs.readFileSync(path.join(dir, "checks.js"), "utf8"), sandbox.getInternalVMContext());
const T = sandbox.window.ACADEMY_CHECKS._t;

let pass = 0;
const fails = [];
const note = (ok, name, extra) => {
  if (ok) pass++;
  else fails.push(name + (extra !== undefined ? " :: " + JSON.stringify(extra) : ""));
};

function runPy(program) {
  const r = spawnSync("python3", ["-c", program], { encoding: "utf8", timeout: 30000 });
  const logs = String(r.stdout || "").split("\n").filter((x) => x !== "");
  const err = String(r.stderr || "").trim();
  return { logs, errs: err ? [err.split("\n").pop()] : [] };
}

function pyVerdict(check, code) {
  const base = {};
  for (const k of Object.keys(check)) if (k !== "runs") base[k] = check[k];
  const specs = check.runs && check.runs.length ? check.runs : [{}];
  for (const run of specs) {
    const spec = Object.assign({}, base, run);
    const v = T.judgePython(spec, runPy(T.pyProgram(spec, code)));
    if (!v.pass) return v;
  }
  return { pass: true, msg: "ok" };
}

function sqlVerdict(check, code) {
  return T.judgeSql(check, runPy(T.sqlProgram(check, code)));
}

function htmlVerdict(check, code) {
  const files = [
    { name: "index.html", lang: "html", content: T.htmlShim + String(code || "") },
    { name: "__check.js", lang: "js", content: T.htmlProbe(check) }
  ];
  const doc = buildDoc(files, "t", false, false);
  const dom = new JSDOM(doc, { runScripts: "dangerously", pretendToBeVisual: true });
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve({ pass: false, msg: "timeout" }), 2000);
    dom.window.addEventListener("message", (ev) => {
      const d = ev.data;
      if (!d || d.mryCheck !== 1) return;
      clearTimeout(timer);
      resolve({ pass: !!d.ok, msg: d.msg || "" });
    });
  });
}

function jsVerdict(check, code) {
  const logs = [];
  const fmt = (v) => (typeof v === "string" ? v : JSON.stringify(v));
  const con = {
    log: (...a) => logs.push(a.map(fmt).join(" ")),
    error: (...a) => logs.push(a.map(fmt).join(" ")),
    warn: () => {},
    info: () => {}
  };
  let assertVal = true;
  try {
    const fn = new Function("console", code + (check.assert ? "\n;return (" + check.assert + ");" : "\n;return true;"));
    assertVal = fn(con);
  } catch (e) {
    return { pass: false, msg: "error: " + e.message };
  }
  if (check.assert && assertVal !== true) return { pass: false, msg: "assert" };
  const lines = logs.map((x) => String(x).trim()).filter((x) => x !== "");
  if (check.minLogs && lines.length < check.minLogs) return { pass: false, msg: "minLogs" };
  if (check.expect) for (const e of check.expect) if (lines.indexOf(String(e).trim()) === -1) return { pass: false, msg: "missing " + e };
  if (check.contains) {
    const j = lines.join("\n");
    for (const c of check.contains) if (j.indexOf(String(c)) === -1) return { pass: false, msg: "missing " + c };
  }
  if (check.outAssert) {
    let okOut = false;
    try { okOut = !!new Function("out", "return (" + String(check.outAssert) + ");")(lines); } catch (e) { okOut = false; }
    if (!okOut) return { pass: false, msg: "outAssert" };
  }
  return { pass: true, msg: "ok" };
}

function verdict(check, code) {
  const lang = check.lang || "javascript";
  if (lang === "python") return Promise.resolve(pyVerdict(check, code));
  if (lang === "sql") return Promise.resolve(sqlVerdict(check, code));
  if (lang === "html") return htmlVerdict(check, code);
  if (lang === "json") return Promise.resolve(T.jsonCheck(check, code));
  if (lang === "text") return Promise.resolve(T.textCheck(check, code));
  return Promise.resolve(jsVerdict(check, code));
}

/* إجابات صح زيادة للتمارين اللي الإجابة النموذجية بتاعتها مش بتعمل المطلوب بالكامل
   (التمرين بيطلب زيادة عليها)، وإجابات غلط للتمارين اللي مثالها نفسه إجابة صح. */
const SOLUTION = {};
const WRONG = {
  "ai-5": 'prompt = "اكتب لي مقال عن الأكاديمية"\n',
  "prj-10": '# لسه ما نشرتش\n',
  "prj-1": 'الاسم: مشروع\n',
  "prj-7": 'const items = [];\n',
  "prj-6": '<section class="hero"><h1>سجّل مصاريفك في ١٠ ثواني</h1><a href="#/app">ابدأ</a></section>\n',
  "web-5": 'git init\ngit add .\n',
  "web-6": '<div class="cards"><div class="card">١</div></div>\n',
  "web-7": '<img src="logo.png">\n',
  "web-9": 'console.log("hi")\n',
  "web-10": 'git add style.css\n',
  "mob-2": '{"name": "x"}\n',
  "mob-3": 'console.log(1)\n',
  "mob-6": '<input type="file">\n',
  "mob-7": 'localStorage.setItem("a", "b")\n',
  "sec-2": 'import hashlib\n\ndef hash_password(pw):\n    return hashlib.sha256(pw.encode()).hexdigest()\n\nprint(hash_password("1"))\n'
};

let total = 0;
for (const p of full.paths) {
  for (const l of p.lessons) {
    if (!l.check) continue;
    total++;
    const tag = l.id + " [" + (l.check.lang || "javascript") + "]";
    const good = await verdict(l.check, SOLUTION[l.id] !== undefined ? SOLUTION[l.id] : (l.solCode || ""));
    note(good.pass, "SOLUTION-FAILS " + tag, good.msg);
    const wrong = WRONG[l.id] !== undefined ? WRONG[l.id]
      : ((l.code && l.code.text && l.code.text !== l.solCode) ? l.code.text : "");
    const bad = await verdict(l.check, wrong);
    note(!bad.pass, "WRONG-PASSES " + tag, bad.msg);
  }
}

console.log("lessons with check: " + total + " | assertions passed: " + pass + " | failed: " + fails.length);
if (fails.length) {
  for (const f of fails) console.error("✗ " + f);
  process.exit(1);
}
console.log("PASS: كل إجابة نموذجية بتعدّي، وكل إجابة غلط بتفشل");
