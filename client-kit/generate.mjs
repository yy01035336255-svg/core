#!/usr/bin/env node
/* ============================================================
   مولّد مشاريع العملاء
   ------------------------------------------------------------
   بياخد ملف بيانات عميل (JSON) وبيبني مجلد موقع نضيف من القالب.
   • بينسخ قائمة ملفات مسموحة بس (مفيش git history ولا ملفات مخفية).
   • بيوقف لو أي بيانات فيها نص ممنوع (رابط المنصة، مفتاح، اسم أي عميل تاني).
   • مفيش أي اعتماد على شبكة ولا على موديل.
   الاستخدام: node client-kit/generate.mjs client-kit/clients/foo.json out/foo
   ============================================================ */
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname));
const TEMPLATE = path.join(ROOT, "template");
const TEMPLATES = path.join(ROOT, "templates");
const ALLOWED = ["index.html", "style.css", "app.js"];

/* القوالب الخمسة: كل نوع نشاط له قالبه. "food" هو القالب الأصلي في template/،
   والباقي في templates/<kind>/. أي نوع مش معروف بيوقف بخطأ واضح بدل ما ياخد قالب غلط. */
const KINDS = {
  food: "template",
  "مطعم": "template", "مخبز": "template", "أكل": "template", "اكل": "template",
  clinic: "templates/clinic", "عيادة": "templates/clinic", "دكتور": "templates/clinic",
  store: "templates/store", "متجر": "templates/store", "محل": "templates/store",
  services: "templates/services", "خدمات": "templates/services", "صيانة": "templates/services",
  education: "templates/education", "تعليم": "templates/education", "كورس": "templates/education"
};

function templateDir(kind) {
  const key = String(kind || "food").trim().toLowerCase();
  const dir = KINDS[key];
  if (!dir) fail("نوع النشاط مش معروف: " + kind + " — المتاح: " + Object.keys(KINDS).join(" · "));
  const full = path.join(ROOT, dir);
  if (!fs.existsSync(full)) fail("مجلد القالب مش موجود: " + dir);
  return full;
}
const REQUIRED = ["name", "slug", "tagline", "about", "phone", "whatsapp", "address", "hours", "color", "services"];

function fail(message) {
  console.error("FAIL " + message);
  process.exit(1);
}

function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, "utf8")); }
  catch (error) { fail("مش قادر أقرا " + file + " — " + error.message); }
}

function digits(value) { return String(value || "").replace(/[^\d]/g, ""); }

function escapeHtml(value) {
  return String(value == null ? "" : value)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

function forbiddenList(extraSlugs) {
  const base = ["supabase", "sb_publishable", "yy01035336255", "مستر يوسف", "CoreSale", "github.io", "workers.dev"];
  return base.concat(extraSlugs.map((slug) => String(slug).toLowerCase())).filter(Boolean);
}

const [, , clientFile, outDir] = process.argv;
if (!clientFile || !outDir) fail("الاستخدام: node generate.mjs <client.json> <outdir>");

const client = readJson(clientFile);
REQUIRED.forEach((key) => {
  if (client[key] == null || client[key] === "") fail("ناقص في بيانات العميل: " + key);
});
if (!Array.isArray(client.services) || !client.services.length) fail("العميل لازم يكون عنده خدمة واحدة على الأقل");

const wa = digits(client.whatsapp);
if (wa.length < 10) fail("رقم الواتساب مش مظبوط: " + client.whatsapp);

/* كل العملاء التانيين — عشان نتأكد إن اسم عميل مش بيتسرّب لعميل */
const clientsDir = path.join(ROOT, "clients");
const otherSlugs = fs.existsSync(clientsDir)
  ? fs.readdirSync(clientsDir).filter((f) => f.endsWith(".json")).map((f) => f.replace(/\.json$/, "")).filter((s) => s !== client.slug)
  : [];

const servicesHtml = client.services.map((item) => {
  const price = item.price ? "<span class=\"price\">" + escapeHtml(item.price) + "</span>" : "";
  return "<article class=\"card\"><h3>" + escapeHtml(item.title) + "</h3><p>" + escapeHtml(item.desc || "") + "</p>" + price + "</article>";
}).join("\n      ");

const optionsHtml = client.services.map((item) => "<option>" + escapeHtml(item.title) + "</option>").join("");

const map = {
  NAME: escapeHtml(client.name),
  TAGLINE: escapeHtml(client.tagline),
  ABOUT: escapeHtml(client.about),
  PHONE: escapeHtml(digits(client.phone)),
  PHONE_TEXT: escapeHtml(client.phone),
  WA_NUMBER: wa,
  WA_LINK: "https://wa.me/" + wa + "?text=" + encodeURIComponent("مرحبًا، عايز أعرف تفاصيل " + client.name),
  ADDRESS: escapeHtml(client.address),
  HOURS: escapeHtml(client.hours),
  COLOR: escapeHtml(client.color || "#0f766e"),
  SERVICES: servicesHtml,
  OPTIONS: optionsHtml
};

const templatePath = templateDir(client.kind);
const kindLabel = String(client.kind || "food").trim();

fs.mkdirSync(outDir, { recursive: true });
ALLOWED.forEach((file) => {
  const from = path.join(templatePath, file);
  if (!fs.existsSync(from)) fail("ملف القالب ناقص: " + file);
  let text = fs.readFileSync(from, "utf8");
  Object.keys(map).forEach((key) => { text = text.split("{{" + key + "}}").join(map[key]); });
  if (/\{\{[A-Z_]+\}\}/.test(text)) fail("فضل بلاسهولدر في " + file + ": " + text.match(/\{\{[A-Z_]+\}\}/)[0]);
  fs.writeFileSync(path.join(outDir, file), text, "utf8");
});

/* دليل عربي جوه التسليم */
const guide = [
  "# " + client.name,
  "",
  "موقع تعريفي بسيط: صفحة واحدة، من غير أي حساب ولا قاعدة بيانات ولا مفاتيح.",
  "القالب: " + kindLabel + " (" + path.relative(ROOT, templatePath) + ")",
  "",
  "## إيه اللي جواه",
  "- صفحة واحدة فيها: التعريف، الخدمات والأسعار، والمواعيد.",
  "- زرار واتساب في الأول وفي آخر الفورم.",
  "- فورم الطلب: بياخد الاسم والموبايل والخدمة والملاحظات، وبيبعتهم رسالة واتساب جاهزة على " + client.phone + ".",
  "",
  "## إزاي تنشره",
  "1. فك ضغط الملف على أي استضافة تدعم ملفات ثابتة (Netlify · Cloudflare Pages · Vercel · استضافة عادية).",
  "2. ارفع الملفات الثلاثة زي ما هي في جذر الموقع: index.html · style.css · app.js.",
  "3. افتح الرابط على الموبايل وجرب زرار الواتساب والفورم.",
  "",
  "## إزاي تعدل",
  "- الاسم والأسعار والمواعيد كلها في index.html.",
  "- الألوان في أول style.css (المتغير --brand).",
  "- رقم الواتساب في app.js (المتغير WA) وفي روابط wa.me في index.html.",
  "",
  "## ملاحظات",
  "- الفورم مابيبعتش أي حاجة لسيرفر: بيفتح واتساب برسالة جاهزة، فالطلب بيوصلك في محادثة الواتساب.",
  "- مفيش أي تتبع ولا إعلانات ولا مكتبات خارجية."
].join("\n");
fs.writeFileSync(path.join(outDir, "README.md"), guide, "utf8");

/* فحص النصوص الممنوعة على الناتج نفسه */
const forbidden = forbiddenList(otherSlugs);
const files = fs.readdirSync(outDir);
files.forEach((file) => {
  const text = fs.readFileSync(path.join(outDir, file), "utf8").toLowerCase();
  forbidden.forEach((word) => {
    if (text.indexOf(word.toLowerCase()) > -1) fail("نص ممنوع في " + file + ": " + word);
  });
});

console.log("OK " + outDir + " — " + files.length + " ملف: " + files.join(" · "));
