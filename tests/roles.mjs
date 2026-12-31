/* اختبار الأدوار — أدمن · مشرف · مستخدم
   بيتأكد من ٣ حاجات:
   ١) سياسة السيرفر: مين مسموح له بكل مسار، وإن الافتراضي «مشرف» مش «مستخدم»
      (الجديد بيتقفل مايتفتحش لوحده).
   ٢) البوابة متوصّلة فعلاً في راوتر الـWorker: resolveAccess + 403 forbidden_role
      + مسار /api/roles موجود.
   ٣) الواجهة مخفية بنفس المنطق: كل بند في قايمة الأقسام له شاشة معروفة،
      والأدوار بتخفي زي ما السيرفر بيرفض.
   الاختبار بيقرا الملفات نصيًا — مفيش TypeScript ولا شبكة ولا حساب. */

import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");
const results = [];
function check(name, fn) {
  try {
    const detail = fn();
    results.push({ name, ok: true });
    console.log(`PASS  ${name}${detail ? " — " + detail : ""}`);
  } catch (error) {
    results.push({ name, ok: false, detail: error.message });
    console.log(`FAIL  ${name} — ${error.message}`);
  }
}
const assert = (cond, msg) => { if (!cond) throw new Error(msg); };

const server = read("workers/core/roles.ts");
const router = read("workers/core/index.ts");
const client = read("shared/roles.js");
const html = read("index.html");

/* ---------- ١) سياسة السيرفر ---------- */
check("سياسة المسارات: إدارة المنصة أدمن بس", () => {
  const adminOnly = ["api/roles", "api/settings", "api/permissions", "api/tokens", "cf_publish", "smalldb"];
  const missing = adminOnly.filter((key) => {
    const re = new RegExp('"' + key.replace(/[/]/g, "\\/") + '"\\s*:\\s*"admin"');
    return !re.test(server);
  });
  assert(!missing.length, "مسارات مش مقفولة على الأدمن: " + missing.join(", "));
  return adminOnly.length + " مسار";
});

check("api/proxy مسجّل صريح على مشرف (مش افتراضي)", () => {
  assert(/"api\/proxy"\s*:\s*"supervisor"/.test(server), "api/proxy مش مذكور صريح في الخريطة");
  return "explicit";
});

check("الأدوار التلاتة معرّفة بترتيب صح", () => {
  assert(/export const RANK[^=]*=\s*\{\s*user:\s*1,\s*supervisor:\s*2,\s*admin:\s*3/.test(server), "ترتيب الرتب مش 1/2/3");
  assert(/ROLES:\s*Role\[\]\s*=\s*\["admin",\s*"supervisor",\s*"user"\]/.test(server), "قايمة الأدوار ناقصة");
  return "user < supervisor < admin";
});

check("الافتراضي للمسار غير المذكور = مشرف (بيتقفل مش بيتفتح)", () => {
  assert(/DEFAULT_MIN:\s*Role\s*=\s*"supervisor"/.test(server), "الافتراضي مش مشرف");
  assert(/POLICY\[key\]\s*\|\|\s*POLICY\[route\]\s*\|\|\s*DEFAULT_MIN/.test(server), "الدالة مش بترجع الافتراضي");
  return "deny-by-default";
});

check("حساب مالوش دور = مرفوض مش «مستخدم»", () => {
  assert(/error:\s*"no_role"/.test(server), "مفيش رفض للحساب اللي بلا دور");
  assert(/if\s*\(!role\)\s*\{/.test(server), "مفيش فرع للدور الفاضي");
  return "no_role → 403";
});

check("صاحب المنصة وحسابات الخدمة أدمن دايمًا", () => {
  assert(/if\s*\(ownerUser\)\s*return\s*\{\s*user:\s*ownerUser,\s*role:\s*"admin"\s*\}/.test(server), "المالك مش أدمن تلقائي");
  assert(/SERVICE_UIDS\.indexOf\(String\(any\.uid\)\)\s*!==\s*-1[\s\S]{0,240}role:\s*"admin"/.test(server), "حسابات الخدمة مش أدمن");
  return "owner + service";
});

check("حساب اللوحة الداخلي وصاحب المنصة أدمن بالـuid أو الإيميل", () => {
  assert(/core-agent/.test(server), "مفيش استثناء لحساب اللوحة الداخلي");
  assert(/ownerEmail && email === ownerEmail/.test(server), "إيميل صاحب المنصة مش مستثنى");
  return "bootstrap";
});

check("الدور بيتقرا من فايربيس بكاش قصير", () => {
  assert(/roles\//.test(server) && /TTL_MS\s*=\s*30\s*\*\s*1000/.test(server), "مفيش كاش ٣٠ ثانية");
  assert(/readRoleDoc/.test(server), "مفيش قراءة من Firestore");
  return "Firestore + 30s";
});

/* ---------- ٢) البوابة في الراوتر ---------- */
check("الراوتر بيستدعي بوابة الأدوار قبل المسارات", () => {
  assert(/const access = await resolveAccess\(req, env, ownerUser\)/.test(router), "resolveAccess مش متوصّلة");
  assert(/if \(access\.response\) return access\.response;/.test(router), "رد البوابة مش بيرجع");
  const gate = router.indexOf('error: "forbidden_role"');
  const tokens = router.indexOf('if (route === "api" && sub === "tokens")');
  assert(gate > 0 && tokens > 0 && gate < tokens, "حارس الدور بعد مسار التوكنات");
  return "قبل كل المسارات";
});

check("مسار /api/roles متوصّل", () => {
  assert(/route === "api" && sub === "roles"\) return await rolesRoute/.test(router), "مسار الأدوار مش متوصّل");
  assert(/if \(!allows\(access\.role, "admin"\)\)/.test(server), "إدارة الأدوار مش مقفولة جوه الدالة نفسها");
  return "admin only";
});

check("مفيش جلسة = 401 مش 403", () => {
  assert(/if \(!access\.user\) return json\(\{ error: "sign_in_required" \}, 401\)/.test(server), "الدالة مش بتفرّق بين مجهول ودور أقل");
  return "401 vs 403";
});

check("الكتابة بتتحقق من الدور المسموح", () => {
  assert(/if \(!isRole\(role\)\) return json\(\{ error: "bad_role"/.test(server), "مفيش تحقق من اسم الدور");
  assert(/cannot_demote_self/.test(server), "مفيش حماية من تنزيل دور الأدمن لنفسه");
  return "validated";
});

/* ---------- ٣) الواجهة ---------- */
check("ملف الأدوار على الواجهة محمّل في الصفحة", () => {
  assert(/shared\/roles\.js/.test(html), "roles.js مش محمّل");
  assert(/id="core-role-badge"/.test(html), "مفيش شارة دور");
  return "محمّل";
});

check("كل بنود قايمة الأقسام لها شاشة معروفة", () => {
  const screens = [...html.matchAll(/data-screen="([a-z-]+)"/g)].map((m) => m[1]);
  assert(screens.length >= 14, "بنود القايمة أقل من المتوقع: " + screens.length);
  const dup = screens.filter((s, i) => screens.indexOf(s) !== i);
  assert(!dup.length, "شاشة مكررة: " + dup.join(", "));
  return screens.length + " شاشة";
});

check("أدوار الواجهة بتخفي ولا بتفتحش", () => {
  assert(/admin:\s*"\*"/.test(client), "الأدمن مش كامل");
  const userList = (client.match(/user:\s*\[([\s\S]*?)\]/) || [])[1] || "";
  const forbiddenForUser = ["providers", "permissions", "code", "api", "automation", "agentcontrol", "progress"];
  const leaked = forbiddenForUser.filter((s) => userList.indexOf('"' + s + '"') !== -1);
  assert(!leaked.length, "المستخدم وصله: " + leaked.join(", "));
  return "user محدود";
});

check("صفحات البرامج بتتحرس بالدور", () => {
  const shell = read("shared/shell.js");
  assert(/blockedByRole/.test(shell) && /CoreRoles/.test(shell), "الشل مش بيحرس");
  assert(/roles\.blocked\(/.test(shell), "مفيش شاشة منع");
  return "shell guard";
});

check("صفحة الصلاحيات فيها إدارة الأدوار", () => {
  const page = read("permissions/index.html");
  assert(/id="roles-card"/.test(page) && /roles\.js/.test(page), "كارت الأدوار مش موجود");
  const script = read("permissions/roles.js");
  assert(/\/api\/roles/.test(script), "الصفحة مش بتكلم مسار الأدوار");
  return "موجود";
});

/* ---------- ٤) حراس ضد rewrite ناقص ----------
   أي وكيل بيعيد كتابة workers/core/index.ts من نسخة قديمة بيشيل ربط
   موجود (حصل مع tightenCors وحصل مع بوابة الأدوار). الفحوصات دي بتفشل
   قبل النشر بدل ما المشكلة تتكشف على اللايف. */

const httpShared = read("workers/_shared/http.ts");

check("tightenCors مربوط فعلاً في الراوتر", () => {
  assert(/export function tightenCors\(/.test(httpShared), "tightenCors مش معرّفة في http.ts");
  assert(/export const SENSITIVE_PATHS\s*=\s*\[/.test(httpShared), "قايمة المسارات الحساسة ناقصة");
  assert(/import \{[^}]*tightenCors[^}]*\} from "\.\.\/_shared\/http\.ts"/.test(router), "الراوتر مش مستورد tightenCors");
  assert(/handleFetch\(req, env, exec\)\.then\(\(res\) => tightenCors\(req, res\)\)/.test(router), "الرد مش بيمر على tightenCors");
  return "كل رد بيمر على tightenCors";
});

check("/api/proxy موجود في القايمة وفي الهاندلر", () => {
  const routes = (router.match(/const ROUTES\s*=\s*\[([\s\S]*?)\]/) || [])[1] || "";
  assert(/["']api["']/.test(routes), "api مش في قايمة المسارات");
  assert(/"/.test(router) && /\/api\/proxy/.test(router), "/api/proxy مش في مسارات الكتابة");
  assert(/route === "api" && sub === "proxy"/.test(router), "الهاندلر مالوش فرع proxy");
  return "api/proxy";
});

check("كل مسار في خريطة السياسة موجود في الراوتر", () => {
  const block = (server.match(/export const POLICY[^{]*\{([\s\S]*?)\n\};/) || [])[1] || "";
  const keys = [...block.matchAll(/"([a-z0-9\-\/]+)"\s*:/gi)].map((m) => m[1]);
  assert(keys.length >= 10, "مقدرتش أقرا خريطة السياسة (" + keys.length + ")");
  const missing = keys.filter((key) => {
    const parts = key.split("/");
    const needle = parts.length > 1 ? parts[1] : parts[0];
    return router.indexOf('"' + needle + '"') === -1;
  });
  assert(!missing.length, "مسارات في السياسة ومش في الراوتر: " + missing.join(", "));
  return keys.length + " مسار";
});

check("أي مسار حساس جديد لازم يبقى له سياسة", () => {
  const block = (httpShared.match(/export const SENSITIVE_PATHS\s*=\s*\[([\s\S]*?)\];/) || [])[1] || "";
  const sensitive = [...block.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  assert(sensitive.length >= 5, "مقدرتش أقرا SENSITIVE_PATHS (" + sensitive.length + ")");
  const noPolicy = sensitive.filter((item) => {
    const key = item.replace(/^\//, "");
    return !(new RegExp('"' + key.replace(/[/]/g, "\\/") + '"\\s*:').test(server));
  });
  assert(!noPolicy.length, "مسارات حساسة من غير سياسة: " + noPolicy.join(", "));
  return sensitive.length + " مسار حساس";
});

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} فحص ناجح`);
if (failed.length) {
  console.log("\nالفحوصات اللي فشلت:");
  failed.forEach((r) => console.log(" - " + r.name + ": " + r.detail));
  process.exit(1);
}
