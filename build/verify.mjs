#!/usr/bin/env node
/* ============================================================
   فحص الصفحة المبنية — مستر يوسف
   ------------------------------------------------------------
   بيفتح index.html المبني في jsdom، بيشغّل الباندل، وبعدين:
   ١) بيتأكد إن مفيش خطأ في التحميل.
   ٢) بيفتح كل شاشة (كل زرار في ☰ الأقسام) ويتأكد إنها ظهرت.
   ٣) بيتأكد إن كل موديولات الأقسام اتحمّلت.
   الاستخدام: node build/verify.mjs
   ============================================================ */
import { readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { JSDOM, VirtualConsole } from "jsdom";

const root = process.env.CORE_DIR || join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(root, p), "utf8");

const html = read("index.html");
const match = html.match(/<script defer src="(assets\/[^"]+\.js)[^"]*"><\/script>/);
if (!match) { console.error("مفيش سكربت باندل في index.html — شغّل node build/build.mjs الأول."); process.exit(1); }
const bundlePath = match[1].replace(/\?.*$/, "");
if (!existsSync(join(root, bundlePath))) { console.error("الباندل مش موجود: " + bundlePath); process.exit(1); }
const bundle = read(bundlePath);

const errors = [];
const virtualConsole = new VirtualConsole();
virtualConsole.on("jsdomError", (error) => errors.push(String(error && error.message || error)));
virtualConsole.on("error", (...args) => errors.push("console.error: " + args.map((a) => (a && a.message) || String(a)).join(" ")));

const dom = await JSDOM.fromFile(join(root, "index.html"), {
  runScripts: "dangerously",
  resources: "usable",
  pretendToBeVisual: true,
  virtualConsole
});
const w = dom.window;

// الشبكة مقفولة في الفحص: أي طلب بيرجع فاضي بدل ما يفشل
w.fetch = async () => ({ ok: false, status: 0, json: async () => ({}), text: async () => "" });
w.matchMedia = w.matchMedia || (() => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} }));
w.scrollTo = () => {};
w.HTMLCanvasElement.prototype.getContext = () => null;

await new Promise((resolve) => setTimeout(resolve, 1200));

const results = [];
const check = (name, ok, detail) => { results.push({ name, ok: !!ok, detail }); console.log((ok ? "PASS  " : "FAIL  ") + name + (detail ? " — " + detail : "")); };

/* ١) التحميل */
check("الصفحة اتحمّلت من غير أخطاء", errors.length === 0, errors.slice(0, 3).join(" | "));
check("الباندل اشتغل (app.js نادى الإصدار)", !!w.APP_VERSION_RUNNING, String(w.APP_VERSION_RUNNING));

/* ٢) الموديولات */
const modules = ["CoreStock", "CoreCustomers", "CoreDebts", "CoreInstallments", "CoreBudget", "CoreVCard", "CoreWordmark", "CoreShareImage", "CoreDiscount", "CoreSuppliers", "CoreDigest", "CoreWages", "CoreDelivery", "CoreReminders", "CoreExpenses", "CoreShopping", "CoreKeys", "CoreTools", "CorePath"];
const missingModules = modules.filter((name) => !w[name]);
check("كل موديولات الأقسام موجودة", missingModules.length === 0, missingModules.join(", "));

/* ٣) كل شاشة تفتح */
const buttons = Array.from(w.document.querySelectorAll(".section-item[data-open]"));
const broken = [];
for (const button of buttons) {
  const key = button.getAttribute("data-open");
  try { button.click(); } catch (error) { broken.push(key + " (كليك فشل)"); continue; }
  const section = w.document.querySelector('[data-section="' + key + '"]');
  if (!section) { broken.push(key + " (مفيش قسم)"); continue; }
  if (section.hidden) { broken.push(key + " (فضل مخفي)"); continue; }
}
check("كل الشاشات بتفتح (" + buttons.length + " شاشة)", broken.length === 0, broken.slice(0, 6).join(", "));

/* ٤) عدد الأقسام اللي في الصفحة */
const sections = w.document.querySelectorAll(".section[data-section]").length;
check("عدد الأقسام في الصفحة", sections > 0, String(sections));

const failed = results.filter((r) => !r.ok).length;
console.log("\n" + (results.length - failed) + "/" + results.length + " فحص ناجح — " + buttons.length + " شاشة");
process.exit(failed ? 1 : 0);
