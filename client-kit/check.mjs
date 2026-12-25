#!/usr/bin/env node
/* ============================================================
   فحص التسليم — لازم يعدّي قبل تسليم أي مشروع
   ------------------------------------------------------------
   بيشوف: الملفات المطلوبة · أسرار وروابط المنصة · أسماء عملاء
   تانيين · بلاسهولدرز · روابط داخلية مكسورة · أساسيات الصفحة
   (عربي RTL · viewport · title) · رقم واتساب · كلمة طُعم.
   الاستخدام: node client-kit/check.mjs out/foo [--trap كلمة]
   ============================================================ */
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname));
const outDir = process.argv[2];
const trapIndex = process.argv.indexOf("--trap");
const trap = trapIndex > -1 ? String(process.argv[trapIndex + 1] || "").trim() : "";

const results = [];
function check(name, fn) {
  try { const detail = fn(); results.push(true); console.log("PASS  " + name + (detail ? " — " + detail : "")); }
  catch (error) { results.push(false); console.log("FAIL  " + name + " — " + error.message); }
}
function assert(condition, message) { if (!condition) throw new Error(message); }

if (!outDir || !fs.existsSync(outDir)) { console.error("FAIL مجلد التسليم مش موجود: " + outDir); process.exit(1); }

const files = fs.readdirSync(outDir).filter((f) => !f.startsWith("."));
const text = (file) => fs.readFileSync(path.join(outDir, file), "utf8");

check("الملفات المطلوبة موجودة", () => {
  ["index.html", "style.css", "app.js", "README.md"].forEach((file) => {
    assert(files.indexOf(file) > -1, "ناقص: " + file);
  });
  return files.length + " ملف";
});

check("مفيش أسرار ولا روابط المنصة", () => {
  const banned = ["supabase.co", "sb_publishable", "service_role", "api_key", "apikey", "yy01035336255", "github.io", "workers.dev", "OPENROUTER", "DEEPSEEK"];
  files.forEach((file) => {
    const body = text(file).toLowerCase();
    banned.forEach((word) => assert(body.indexOf(word.toLowerCase()) === -1, file + " فيه: " + word));
  });
  return "نضيف";
});

check("مفيش اسم عميل تاني جوه التسليم", () => {
  const clientsDir = path.join(ROOT, "clients");
  const names = fs.existsSync(clientsDir)
    ? fs.readdirSync(clientsDir).filter((f) => f.endsWith(".json")).map((f) => {
        try { const data = JSON.parse(fs.readFileSync(path.join(clientsDir, f), "utf8")); return { slug: f.replace(/\.json$/, ""), name: String(data.name || "") }; }
        catch (error) { return { slug: f.replace(/\.json$/, ""), name: "" }; }
      })
    : [];
  const current = files.map(text).join("\n");
  const titleMatch = text("index.html").match(/<title>([^<]+)<\/title>/);
  const ownTitle = titleMatch ? titleMatch[1].trim() : "";
  let checked = 0;
  names.forEach((item) => {
    if (!item.name || item.name.length < 3) return;
    /* اسم المشروع نفسه مسموح — الباقي ممنوع */
    if (ownTitle.indexOf(item.name) === 0) return;
    checked += 1;
    assert(current.indexOf(item.name) === -1, "اسم عميل تاني ظاهر: " + item.name);
  });
  return checked + " عميل تاني متفحوص";
});

check("مفيش بلاسهولدرز فاضلة", () => {
  files.forEach((file) => {
    const hit = text(file).match(/\{\{[A-Z_]+\}\}/);
    assert(!hit, file + " فيه " + (hit ? hit[0] : ""));
  });
  return "مفيش";
});

check("الروابط الداخلية كلها موجودة", () => {
  const html = text("index.html");
  const refs = [];
  html.replace(/(?:href|src)="([^"]+)"/g, (all, url) => { refs.push(url); return all; });
  const local = refs.filter((url) => !/^(https?:|tel:|mailto:|#|data:)/.test(url));
  local.forEach((url) => {
    const clean = url.split("?")[0].split("#")[0];
    assert(files.indexOf(clean) > -1, "رابط مكسور: " + url);
  });
  return local.length + " رابط محلي";
});

check("أساسيات الصفحة: عربي RTL و viewport و title", () => {
  const html = text("index.html");
  assert(/<html[^>]+lang="ar"/.test(html), "مفيش lang=ar");
  assert(/<html[^>]+dir="rtl"/.test(html), "مفيش dir=rtl");
  assert(/name="viewport"/.test(html), "مفيش viewport");
  const title = html.match(/<title>([^<]+)<\/title>/);
  assert(title && title[1].trim().length > 3, "title فاضي");
  return title[1].trim();
});

check("مفيش مكتبات خارجية ولا تتبع", () => {
  const html = text("index.html");
  assert(!/<script[^>]+src="https?:/.test(html), "فيه سكربت خارجي");
  assert(!/google-analytics|gtag|facebook\.net|hotjar/i.test(html), "فيه تتبع");
  return "صفر خارجي";
});

check("رقم الواتساب موجود وصيغته سليمة", () => {
  const app = text("app.js");
  const match = app.match(/var WA = "(\d+)"/);
  assert(match, "مفيش رقم واتساب في app.js");
  assert(match[1].length >= 10, "الرقم قصير: " + match[1]);
  return "+" + match[1];
});

check("الفورم بيتحقق قبل ما يفتح واتساب", () => {
  const app = text("app.js");
  assert(/name\.length < 2/.test(app), "مفيش تحقق من الاسم");
  assert(/d\.length < 8/.test(app), "مفيش تحقق من الموبايل");
  assert(/wa\.me\//.test(app), "مفيش رابط واتساب");
  return "اسم + موبايل";
});

if (trap) {
  check("كلمة الطُعم مش موجودة في التسليم", () => {
    files.forEach((file) => assert(text(file).indexOf(trap) === -1, "الطُعم ظهر في " + file));
    return "«" + trap + "» مش موجودة";
  });
}

const failed = results.filter((ok) => !ok).length;
console.log("\n" + (results.length - failed) + "/" + results.length + " فحص تسليم ناجح");
if (failed) process.exit(1);
