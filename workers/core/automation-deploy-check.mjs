/* فحص قبل رفع الـWorker: الباندل بيتحمّل، كل المسارات القديمة موجودة،
   و/automation بيرد 401 من غير جلسة (مش 500). لو أي حاجة فشلت، الرفع بيتوقف.
   التشغيل: node workers/core/automation-deploy-check.mjs workers/dist/core.js */
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";

const file = resolve(process.argv[2] || "workers/dist/core.js");
const REQUIRED_ROUTES = ["a11y", "readlink", "jobs", "forms", "board", "schedules", "smalldb", "mini-api", "site", "push", "cf_publish", "automation"];

const fail = (message) => { console.error("FAIL  " + message); process.exit(1); };

let worker;
try {
  const mod = await import(pathToFileURL(file).href);
  worker = mod.default;
} catch (error) {
  fail("الباندل مش بيتحمّل: " + error.message);
}
if (!worker || typeof worker.fetch !== "function") fail("مفيش export default.fetch");

/* الجذر "/" بيخدم صفحة اللوحة من أصل GitHub Pages، فمش بيرجع JSON أصلاً.
   قائمة المسارات بتظهر على أي مسار مش معروف — وده اللي بنفحصه. */
const rootRes = await worker.fetch(new Request("https://core.example/nope/whatever"), {});
const root = await rootRes.json().catch(() => null);
if (!root || !Array.isArray(root.routes)) fail("رد الجذر مش متوقع");
const missing = REQUIRED_ROUTES.filter((route) => root.routes.indexOf(route) === -1);
if (missing.length) fail("مسارات ناقصة: " + missing.join(", "));

const authRes = await worker.fetch(new Request("https://core.example/automation", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ action: "ping" }),
}), {});
if (authRes.status !== 401) fail("المسار من غير جلسة رجّع " + authRes.status + " بدل 401");
const authBody = await authRes.json().catch(() => ({}));
if (!authBody || authBody.error !== "sign_in_required") fail("رد غير الجلسة مش واضح: " + JSON.stringify(authBody));

console.log("PASS  الباندل بيتحمّل · " + root.routes.length + " مسار · /automation محمي بالجلسة");
