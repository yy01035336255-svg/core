/* اختبار صفحة الكتالوج — بيتأكد إن كل أداة في الملف لها صف، وإن الزراير
   اللي بتقول «جرّب» موجودة للأدوات اللي لها مسار API بس.
   مفيش شبكة: بنقرا catalog.json من الديسك. */
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert";
let JSDOM;
try { ({ JSDOM } = await import("jsdom")); }
catch { console.log("SKIP — jsdom مش مثبّت (npm i --no-save jsdom)"); process.exit(0); }

const ROOT = path.resolve(import.meta.dirname, "..");
const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, "tools/catalog.json"), "utf8"));
const html = fs.readFileSync(path.join(ROOT, "tools/index.html"), "utf8");
const script = fs.readFileSync(path.join(ROOT, "tools/catalog.js"), "utf8");

const dom = new JSDOM(html.replace(/<script src="catalog\.js[^"]*"><\/script>/, ""), { runScripts: "outside-only", url: "https://example.test/tools/" });
const { window } = dom;
window.fetch = async () => ({ ok: true, status: 200, json: async () => catalog, text: async () => JSON.stringify(catalog) });
window.eval(script);

await new Promise((r) => setTimeout(r, 60));
const doc = window.document;

const results = [];
const check = (name, fn) => {
  try { const detail = fn(); results.push([true, name, detail]); }
  catch (error) { results.push([false, name, error.message]); }
};

check("الكارتات بتترسم من الملف", () => {
  const cards = doc.querySelectorAll("#cards .card");
  assert.strictEqual(cards.length, 6, "عدد الكارتات " + cards.length);
  return cards.length + " كارت";
});

check("كل أداة في الملف لها صف في الجدول", () => {
  const rows = doc.querySelectorAll("#rows tr").length;
  assert.strictEqual(rows, catalog.counts.total, "صفوف " + rows + " مقابل " + catalog.counts.total);
  return rows + " صف";
});

check("كل صف فيه حالة ودور", () => {
  const rows = [...doc.querySelectorAll("#rows tr")];
  const missing = rows.filter((r) => !r.querySelector(".badge") || !r.querySelector(".role"));
  assert.strictEqual(missing.length, 0, missing.length + " صف من غير حالة أو دور");
  return rows.length + " صف كامل";
});

check("زرار «جرّب» للأدوات اللي لها مسار API بس", () => {
  const withEndpoint = catalog.tools.filter((t) => (t.hrefs || []).some((h) => h.try)).length;
  const buttons = doc.querySelectorAll("[data-try]").length;
  assert.strictEqual(buttons, withEndpoint, "زراير " + buttons + " مقابل " + withEndpoint);
  return buttons + " زرار";
});

check("مفيش زرار «افتح» بيوعد بمكان مش موجود", () => {
  const links = [...doc.querySelectorAll("#rows a.btn")].map((a) => a.getAttribute("href"));
  const bad = links.filter((href) => !href || href === "../" || href.indexOf("undefined") !== -1);
  assert.strictEqual(bad.length, 0, bad.join(", "));
  return links.length + " لينك";
});

check("الأرقام في الكارتات مطابقة للملف", () => {
  const values = [...doc.querySelectorAll("#cards .v")].map((v) => v.textContent.replace(/,/g, ""));
  const expected = [catalog.counts.total, catalog.counts.working, catalog.counts.not_ready, catalog.counts.switched_off, catalog.counts.duplicates, catalog.checks.routes_without_policy.length].map(String);
  assert.deepStrictEqual(values, expected, values.join("/") + " != " + expected.join("/"));
  return values.join(" · ");
});

check("الفلتر بيقلّل الصفوف ومش بيسيبها فاضية", () => {
  const chip = doc.querySelector('[data-f="api"]');
  chip.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  const rows = doc.querySelectorAll("#rows tr").length;
  assert.strictEqual(rows, catalog.counts.apis, "فلتر API: " + rows + " مقابل " + catalog.counts.apis);
  return rows + " أداة API";
});

const failed = results.filter((r) => !r[0]);
for (const [ok, name, detail] of results) console.log((ok ? "PASS  " : "FAIL  ") + name + (detail ? " — " + detail : ""));
console.log(`\n${results.length - failed.length}/${results.length} فحص ناجح`);
if (failed.length) process.exit(1);
