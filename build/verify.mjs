#!/usr/bin/env node
/* ============================================================
   فحص الصفحة المبنية + فحص تفاعل كل شاشة — مستر يوسف
   ------------------------------------------------------------
   بيفتح index.html المبني في jsdom، بيشغّل الباندل، وبعدين:
   ١) بيتأكد إن مفيش خطأ في التحميل.
   ٢) بيفتح كل شاشة (كل زرار في ☰ الأقسام) ويتأكد إنها ظهرت.
   ٣) لكل شاشة: بتعرض محتوى، وبتستقبل كتابة في أول حقل،
      والزرار الأول فيها بيشتغل من غير أي خطأ جديد في الكونسول.
   ٤) بيتأكد إن كل موديولات الأقسام اتحمّلت.
   أي فشل هنا بيوقف النشر في GitHub Actions.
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

w.fetch = async () => ({ ok: false, status: 0, json: async () => ({}), text: async () => "" });
w.matchMedia = w.matchMedia || (() => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} }));
w.scrollTo = () => {};
w.HTMLCanvasElement.prototype.getContext = () => null;

const noop = () => {};
w.alert = noop; w.confirm = () => false; w.prompt = () => null; w.open = () => null; w.print = noop;
w.HTMLFormElement.prototype.submit = noop;
if (w.HTMLFormElement.prototype.requestSubmit) w.HTMLFormElement.prototype.requestSubmit = noop;
if (w.URL) { w.URL.createObjectURL = () => "blob:stub"; w.URL.revokeObjectURL = noop; }
if (!w.crypto) w.crypto = {};
if (!w.crypto.randomUUID) w.crypto.randomUUID = () => "00000000-0000-4000-8000-000000000000";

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

/* ٣) كل شاشة تفتح + تفاعل */
const DANGER = /حذف|امسح|مسح|تفريغ|إعادة|اعادة|تصفير|دفع|شراء|اشتر|إرسال|ارسال|حظر|تسجيل الخروج|إلغاء|الغاء/;
const buttons = Array.from(w.document.querySelectorAll(".section-item[data-open]"));
const broken = [], noText = [], noInput = [], badButton = [];
let inputsTried = 0, buttonsTried = 0;

for (const button of buttons) {
  const key = button.getAttribute("data-open");
  const before = errors.length;
  try { button.click(); } catch (error) { broken.push(key + " (كليك فشل)"); continue; }
  const section = w.document.querySelector('[data-section="' + key + '"]');
  if (!section) { broken.push(key + " (مفيش قسم)"); continue; }
  if (section.hidden) { broken.push(key + " (فضل مخفي)"); continue; }
  if (errors.length > before) { broken.push(key + " (خطأ عند الفتح: " + errors[errors.length - 1] + ")"); continue; }

  if ((section.textContent || "").replace(/\s+/g, "").length < 20) noText.push(key);

  const field = section.querySelector('input[type="text"], input:not([type]), input[type="number"], input[type="search"], textarea');
  if (field) {
    inputsTried += 1;
    const mid = errors.length;
    try {
      field.focus();
      // حقل الأرقام لازم ياخد رقم لاتيني، وحقل النص بنكتب فيه عربي
      const typed = field.type === "number" ? "7" : "٧";
      field.value = typed;
      field.dispatchEvent(new w.Event("input", { bubbles: true }));
      field.dispatchEvent(new w.Event("change", { bubbles: true }));
      if (field.value !== typed) noInput.push(key + " (الحقل رفض القيمة)");
    } catch (error) { noInput.push(key + " (" + error.message + ")"); }
    if (errors.length > mid) noInput.push(key + " (خطأ عند الكتابة: " + errors[errors.length - 1] + ")");
  }

  const inner = Array.from(section.querySelectorAll("button")).filter((b) => !b.disabled && !DANGER.test(b.textContent || ""));
  if (inner.length) {
    buttonsTried += 1;
    const mid = errors.length;
    try { inner[0].click(); } catch (error) { badButton.push(key + " (" + error.message + ")"); }
    if (errors.length > mid) badButton.push(key + " (خطأ عند الضغط: " + errors[errors.length - 1] + ")");
  }

  if (section.hidden) broken.push(key + " (اختفت بعد التفاعل)");
}

check("كل الشاشات بتفتح (" + buttons.length + " شاشة)", broken.length === 0, broken.slice(0, 6).join(", "));
check("كل شاشة بتعرض محتوى", noText.length === 0, noText.slice(0, 8).join(", "));
check("الكتابة في الحقول شغالة (" + inputsTried + " شاشة)", noInput.length === 0, noInput.slice(0, 6).join(", "));
check("أزرار الشاشات شغالة (" + buttonsTried + " زرار)", badButton.length === 0, badButton.slice(0, 6).join(", "));

/* ٤) عدد الأقسام اللي في الصفحة */
const sections = w.document.querySelectorAll(".section[data-section]").length;
check("عدد الأقسام في الصفحة", sections > 0, String(sections));

const failed = results.filter((r) => !r.ok).length;
console.log("\n" + (results.length - failed) + "/" + results.length + " فحص ناجح — " + buttons.length + " شاشة، " + inputsTried + " حقل، " + buttonsTried + " زرار");
process.exit(failed ? 1 : 0);
