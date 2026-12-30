/* ============================================================
   اختبار /api/vision — الدوال اللي بتشتغل من غير شبكة
   ------------------------------------------------------------
   بيبني `workers/core/vision.ts` بـesbuild ويختبر:
   • قراءة الصورة من الـdata URL (نوع مسموح / نوع مرفوض / صورة فاضية)
   • حجم الصورة من طول الـbase64
   • تقطيع الكود من رد الموديل (سور ``` وكلام قبل الكود)
   • «الكود مفيد» (صفحة كاملة ولا لأ)
   • شكل العدّاد (limit/used/remaining)
   التشغيل: node workers/core/vision.test.mjs
   ============================================================ */
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import * as esbuild from "esbuild";

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, ".vision.bundle.mjs");

await esbuild.build({
  entryPoints: [join(here, "vision.ts")],
  bundle: true,
  format: "esm",
  platform: "neutral",
  target: "es2022",
  outfile: out,
  logLevel: "error",
});

const mod = await import(pathToFileURL(out).href);
const {
  VISION_LIMITS,
  VISION_MODELS,
  parseDataUrl,
  bytesOfBase64,
  extractCode,
  isUsableCode,
  limitView,
  buildPrompt,
} = mod;

let pass = 0;
const fails = [];
function check(name, ok, detail) {
  if (ok) { pass += 1; console.log("PASS  " + name + (detail ? " — " + detail : "")); }
  else { fails.push(name + (detail ? " — " + detail : "")); console.log("FAIL  " + name + (detail ? " — " + detail : "")); }
}

const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==";

/* ---------- ١) قراءة الصورة ---------- */
const png = parseDataUrl(PNG);
check("صورة PNG بتتقرا", png && png.mime === "image/png" && png.b64 === "iVBORw0KGgoAAAANSUhEUg==", png ? png.mime : "null");
check("صورة JPG بتتقرا", !!parseDataUrl("data:image/jpeg;base64,AAAA"));
check("صورة WEBP بتتقرا", !!parseDataUrl("data:image/webp;base64,AAAA"));
check("SVG مرفوض (مش صورة نقطية)", parseDataUrl("data:image/svg+xml;base64,AAAA") === null);
check("لينك عادي مرفوض", parseDataUrl("https://example.com/a.png") === null);
check("فاضي مرفوض", parseDataUrl("") === null);
check("base64 فيه مسافات بيتنضف", parseDataUrl("data:image/png;base64,AA AA\nBB")?.b64 === "AAAABB");
check("مسافات حوالين الـdata URL مقبولة", !!parseDataUrl("  " + PNG + "  "));

/* ---------- ٢) الحجم ---------- */
check("حجم base64 بيتحسب صح", bytesOfBase64("AAAA") === 3, String(bytesOfBase64("AAAA")));
check("الـpadding مابيتحسبش", bytesOfBase64("AAA=") === 2, String(bytesOfBase64("AAA=")));

/* ---------- ٣) تقطيع الكود ---------- */
const withFence = "```html\n<!doctype html>\n<html><body>hi</body></html>\n```";
check("سور ``` بيتشال", extractCode(withFence).indexOf("```") === -1);
check("الكود بيبدأ بـ<!doctype", extractCode(withFence).toLowerCase().indexOf("<!doctype") === 0);

const chatty = "أهلاً، ده الكود:\n\n<!doctype html><html><body>x</body></html>\n\nاتمنى يعجبك";
const cut = extractCode(chatty);
check("الكلام اللي قبل الكود بيتشال", cut.toLowerCase().indexOf("<!doctype") === 0, cut.slice(0, 20));
check("الكلام اللي بعد </html> بيتشال", cut.trim().toLowerCase().endsWith("</html>"));

const noDoctype = "<html><head></head><body>x</body></html>";
check("من غير doctype بيشتغل", extractCode(noDoctype).toLowerCase().indexOf("<html") === 0);

const truncated = "<!doctype html><html><body>x";
check("ملف مقطوع مابيتصلحش لوحده", extractCode(truncated).indexOf("</html>") === -1);

check("رد فاضي", extractCode("") === "");

/* ---------- ٤) الكود المفيد ---------- */
check("صفحة كاملة تعتبر مفيدة", isUsableCode("<!doctype html><html><body>" + "x".repeat(200) + "</body></html>"));
check("ملف قصير أوي مش مفيد", !isUsableCode("<html></html>"));
check("كود مش صفحة مش مفيد", !isUsableCode("<div>" + "x".repeat(200) + "</div>"));

/* ---------- ٥) العدّاد ---------- */
const fresh = limitView(0, 20, 3600);
check("عدّاد جديد: 20 متاح", fresh.remaining === 20 && fresh.used === 0, JSON.stringify(fresh));
const half = limitView(7, 20, 60);
check("عدّاد نص: 13 باقي", half.remaining === 13 && half.used === 7);
const full = limitView(20, 20, 60);
check("عدّاد خلص: 0 باقي", full.remaining === 0);
const over = limitView(25, 20, 60);
check("عدّاد فوق الحد مابيرجعش سالب", over.remaining === 0 && over.used === 20);

/* ---------- ٦) البرومبت والحدود ---------- */
check("ملاحظة المستخدم بتوصل للبرومبت", buildPrompt("خليها بالعربي").indexOf("خليها بالعربي") > -1);
check("من غير ملاحظة البرومبت شغال", buildPrompt("").length > 40);
check("الملاحظة الطويلة بتتقص", buildPrompt("x".repeat(2000)).length < 1200);
check("الحد اليومي رقم معقول", VISION_LIMITS.perUserPerDay > 0 && VISION_LIMITS.perUserPerDay <= 100, String(VISION_LIMITS.perUserPerDay));
check("فيه موديل احتياطي", VISION_MODELS.length >= 2, VISION_MODELS.join(" → "));

console.log("\n" + pass + " نجح، " + fails.length + " فشل");
if (fails.length) {
  console.error("فشل: " + fails.join(" | "));
  process.exit(1);
}
