/* فحص خزنة التوكنات — منطق نقي + تماسك الصفحة، من غير نت ومن غير أي مفتاح.
   بيشتغل في CI مع باقي الفحوصات: node tests/tokens.mjs */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as esbuild from "esbuild";

const ROOT = process.env.CORE_DIR || path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");
const exists = (rel) => fs.existsSync(path.join(ROOT, rel));

const results = [];
function check(name, fn) {
  try {
    const detail = fn();
    results.push({ name, ok: true });
    console.log("PASS  " + name + (detail ? " — " + detail : ""));
  } catch (error) {
    results.push({ name, ok: false });
    console.log("FAIL  " + name + " — " + error.message);
  }
}
const assert = (cond, msg) => { if (!cond) throw new Error(msg); };

/* ---------- ١) الملفات موجودة ---------- */
const FILES = [
  "workers/core/token-core.ts",
  "workers/core/tokens.ts",
  "tokens/index.html",
  "tokens/app.js",
  "tokens/style.css",
];
check("ملفات النظام موجودة", () => {
  const missing = FILES.filter((rel) => !exists(rel));
  assert(!missing.length, "ناقص: " + missing.join(", "));
  return FILES.length + " ملف";
});

/* ---------- ٢) المنطق النقي ---------- */
const bundle = await esbuild.build({
  entryPoints: [path.join(ROOT, "workers/core/token-core.ts")],
  bundle: true,
  format: "esm",
  write: false,
  target: "es2022",
});
const code = bundle.outputFiles[0].text;
const core = await import("data:text/javascript;base64," + Buffer.from(code).toString("base64"));

check("المزوّدين معروفين والغريب مرفوض", () => {
  assert(core.providerOf("gemini") && core.providerOf("GEMINI"), "gemini مش معروف");
  assert(core.providerOf("nope") === null, "مزوّد غريب اتقبل");
  assert(core.PROVIDERS.length >= 5, "قايمة المزوّدين قصيرة");
  return core.PROVIDERS.length + " مزوّد";
});

check("شكل توكن الوصول", () => {
  assert(core.isAccessTokenShape("pk_" + "a".repeat(32)), "شكل سليم اترفض");
  assert(!core.isAccessTokenShape("ghp_" + "a".repeat(32)), "توكن GitHub اتقبل كتوكن منصة");
  assert(!core.isAccessTokenShape("pk_short"), "توكن قصير اتقبل");
  return "pk_…";
});

check("توليد التوكنات: شكل صحيح ومش متكرر", () => {
  const seen = new Set();
  for (let i = 0; i < 300; i++) {
    const token = core.newAccessToken();
    assert(core.isAccessTokenShape(token), "شكل غلط: " + token);
    assert(!seen.has(token), "توكن مكرر");
    seen.add(token);
  }
  return "٣٠٠ توكن مختلف";
});

check("آخر ٤ حروف بس هي اللي بتتعرض", () => {
  const hint = core.tokenHint("AIzaSyABCDEFGH1234");
  assert(hint === "…1234", "الظاهر: " + hint);
  assert(hint.length <= 5, "الظاهر طويل");
  assert(core.tokenHint("") === "", "الفاضي المفروض يفضل فاضي");
  return hint;
});

check("جمع الاستهلاك", () => {
  const sum = core.summarize([{ chars_in: 10, chars_out: 5 }, { chars_in: 1, chars_out: 1 }, null]);
  assert(sum.calls === 2, "عدد النداءات: " + sum.calls);
  assert(sum.chars === 17, "الحروف: " + sum.chars);
  return sum.calls + " نداء / " + sum.chars + " حرف";
});

/* ---------- ٣) السيرفر: المسار قبل بوابة الجلسة، ومفيش سرّ في الردود ---------- */
const indexSrc = read("workers/core/index.ts");
const tokensSrc = read("workers/core/tokens.ts");

check("مسار التوكنات قبل بوابة الجلسة", () => {
  const routeAt = indexSrc.indexOf('sub === "tokens"');
  const gateAt = indexSrc.indexOf('return routerJson({ error: "sign_in_required" }, 401);\n      }\n      else');
  assert(routeAt !== -1, "المسار مش موصول");
  const gate = indexSrc.indexOf("PUBLIC_ROUTES.indexOf(route)");
  assert(gateAt === -1 || routeAt < gate, "المسار بعد البوابة");
  return "موصول";
});

check("الموديل بقى بياخد توكن وصول", () => {
  assert(indexSrc.includes("resolveCaller(req, env)"), "النداء مش بيتحقق من التوكن");
  assert(indexSrc.includes("pickToken(env, caller, provider)"), "اختيار التوكن مش موجود");
  assert(indexSrc.includes("recordUsage(env, pick, caller"), "الاستهلاك مش بيتسجل");
  return "caller → pickToken → recordUsage";
});

check("السرّ عمره ما بيرجع في أي رد", () => {
  const leaks = [
    /secret:\s*[^,}]*\bvalue\b\s*[,}]/,   // إرجاع قيمة المفتاح
    /return json\(\{[^}]*\bsecret\b/,
  ];
  for (const re of leaks) assert(!re.test(tokensSrc), "احتمال تسريب: " + re);
  assert(tokensSrc.includes("hint: tokenHint(value)"), "الـhint مش محسوب");
  return "hint بس";
});

check("الموافقة بتولّد توكن وتلغي القديم", () => {
  assert(tokensSrc.includes("issueAccess(env"), "مفيش توليد توكن بعد الموافقة");
  assert(tokensSrc.includes('status: "revoked"'), "القديم مش بيتلغي");
  assert(tokensSrc.includes("permanent: true"), "الموافقة مش دايمة");
  return "دايم + تدوير";
});

check("الاستهلاك على صاحب التوكن", () => {
  assert(tokensSrc.includes("bill_to_uid"), "مفيش صاحب توكن مسجل");
  assert(indexSrc.includes("billed_to: pick.ownerEmail"), "الرد مش بيقول مين اتحسب عليه");
  return "bill_to";
});

check("المشاريع: تلات مستويات، والمالك بس بيغيّرها", () => {
  for (const level of ["private", "internal", "public"]) {
    assert(tokensSrc.includes(level), "مستوى ناقص: " + level);
  }
  assert(tokensSrc.includes("owner_only"), "مفيش قفل للمالك");
  assert(tokensSrc.includes("auto_upgraded: false"), "مفيش تأكيد إن مفيش ترقية تلقائية");
  return "خاص · داخلي · عام";
});

check("المشروع الخاص مايظهرش لغير أهله", () => {
  assert(tokensSrc.includes("canSeeProject"), "مفيش فلترة ظهور");
  assert(tokensSrc.includes('if (level === "public") return true;'), "العام مش مفتوح");
  return "فلترة";
});

/* ---------- ٤) الصفحة: كل العناصر اللي الكود بينادي عليها موجودة ---------- */
const page = read("tokens/index.html");
const app = read("tokens/app.js");

check("كل معرّف في app.js موجود في الصفحة", () => {
  const ids = [...new Set([...app.matchAll(/\$\("([a-z0-9-]+)"\)/g)].map((m) => m[1]))];
  const missing = ids.filter((id) => !page.includes('id="' + id + '"'));
  assert(!missing.length, "ناقص في الصفحة: " + missing.join(", "));
  return ids.length + " معرّف";
});

check("الصفحة بتعرض المستويات التلاتة", () => {
  assert(page.includes("خاص") && page.includes("داخلي") && page.includes("عام"), "المستويات مش موضحة");
  assert(page.includes("موافقة دايمة"), "زرار الموافقة الدايمة مش موجود");
  return "٣ مستويات + موافقة دايمة";
});

check("مفيش مفتاح أو سرّ في الصفحة", () => {
  const text = page + app;
  const bad = [/AIza[0-9A-Za-z_-]{10,}/, /sk-[A-Za-z0-9]{16,}/, /ghp_[A-Za-z0-9]{16,}/, /Bearer\s+[A-Za-z0-9._-]{20,}/];
  for (const re of bad) assert(!re.test(text), "ممكن يكون فيه سرّ: " + re);
  return "نضيفة";
});

check("الصفحة بتشتغل على أصل الـWorker", () => {
  assert(page.includes('href="style.css"') && page.includes('src="app.js"'), "الملفات مربوطة بمسار غلط");
  assert(!/https?:\/\/[^"]*\.(js|css)/.test(page), "في ملف من أصل تاني");
  return "ملفات محلية";
});

const failed = results.filter((row) => !row.ok);
console.log("\n" + (results.length - failed.length) + "/" + results.length + " فحص ناجح");
if (failed.length) process.exit(1);
