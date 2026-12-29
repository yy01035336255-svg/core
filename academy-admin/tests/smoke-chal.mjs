/* اختبار دخاني للوحة الأكاديمية: تبويب التحديات + تبويب المسارات التطبيقية.
   بيتأكد إن اللوحة بتحمّل الملفين، والتعديل بيتسجّل كمسودة، والفحص بيمسك الأخطاء. */
import fs from "node:fs";
import path from "node:path";
import { JSDOM } from "jsdom";

const dir = path.resolve(new URL("..", import.meta.url).pathname);
const root = path.resolve(dir, "..");
const html = fs.readFileSync(path.join(dir, "index.html"), "utf8").replace(/<script[\s\S]*?<\/script>/g, "");
const dom = new JSDOM(html, { url: "https://example.test/core/academy-admin/", runScripts: "outside-only", pretendToBeVisual: true });
const w = dom.window;
w.scrollTo = () => {};
w.confirm = () => true;
let pageError = null;
w.addEventListener("error", (e) => { pageError = e.message; });
w.fetch = (url) => {
  const u = String(url).split("?")[0].replace(/^\.\.\//, "");
  const file = path.join(root, u);
  if (!fs.existsSync(file)) return Promise.resolve({ ok: false, status: 404, text: () => Promise.resolve(""), json: () => Promise.resolve(null) });
  const body = fs.readFileSync(file, "utf8");
  return Promise.resolve({ ok: true, status: 200, text: () => Promise.resolve(body), json: () => Promise.resolve(JSON.parse(body)) });
};
const tick = (n = 40) => new Promise((r) => { let i = 0; const s = () => { if (++i >= n) return r(); setImmediate(s); }; setImmediate(s); });
const ok = (name, cond, extra) => console.log((cond ? "✓ " : "✗ ") + name + (cond ? "" : " :: " + JSON.stringify(extra)));

["lib/content-build.js", "app.js"].forEach((f) => w.eval(fs.readFileSync(path.join(dir, f), "utf8")));
await tick(90);

/* ---------- التحديات ---------- */
ok("تبويب التحديات موجود", !!w.document.querySelector('[data-tab="chal"]'));
w.document.querySelector('[data-tab="chal"]').click();
await tick(20);
ok("١٢ تحدي ظاهرين", w.document.querySelectorAll('[data-act="pick-ch"]').length === 12, w.document.querySelectorAll('[data-act="pick-ch"]').length);
ok("محرر التحدي بيفتح", !!w.document.getElementById("ch-prompt"));

w.document.getElementById("ch-title").value = "اجمع رقمين (معدّل)";
w.document.querySelector('[data-act="save-ch"]').click();
await tick(20);
ok("التعديل بيتسجّل كمسودة", /تعديل مش منشور/.test(w.document.getElementById("view").innerHTML));

w.document.getElementById("ch-assert").value = "return (((";
w.document.querySelector('[data-act="save-ch"]').click();
await tick(20);
w.document.querySelector('[data-tab="check"]').click();
await tick(20);
ok("الفحص بيمسك assert مكسور", /شرط التحقق مش صيغة صحيحة/.test(w.document.getElementById("view").innerHTML));

/* ---------- المسارات التطبيقية ---------- */
w.document.querySelector('[data-tab="tracks"]').click();
await tick(20);
ok("تبويب المسارات التطبيقية بيفتح", /المسارات التطبيقية/.test(w.document.getElementById("view").innerHTML));
ok("١٠ مسارات ظاهرين", w.document.querySelectorAll('[data-act="pick-tp"]').length === 10, w.document.querySelectorAll('[data-act="pick-tp"]').length);
ok("محرر المسار التطبيقي بيفتح", !!w.document.getElementById("t-after"));

w.document.getElementById("t-title").value = "تطبيق: عدّاد وشروط (معدّل)";
w.document.querySelector('[data-act="save-t"]').click();
await tick(20);
ok("تعديل المسار بيتسجّل كمسودة", /تعديل مش منشور/.test(w.document.getElementById("view").innerHTML));

w.document.getElementById("t-after").value = "js-999";
w.document.querySelector('[data-act="save-t"]').click();
await tick(20);
w.document.querySelector('[data-tab="check"]').click();
await tick(20);
ok("الفحص بيمسك ربط بدرس مش موجود", /مربوط بدرس مش موجود/.test(w.document.getElementById("view").innerHTML));

ok("مفيش خطأ JavaScript في الصفحة", !pageError, pageError);
