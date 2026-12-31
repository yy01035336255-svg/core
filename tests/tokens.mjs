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
  /* المسار بقى بيستخدم resolveCallerDetailed عشان يفرّق بين «مش مسجل» و«الحد خلص» */
  assert(indexSrc.includes("resolveCallerDetailed(req, env") || indexSrc.includes("resolveCaller(req, env)"), "النداء مش بيتحقق من التوكن");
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
  assert(/href="style\.css(\?[^"]*)?"/.test(page), "ستايل الصفحة مش مربوط");
  assert(/src="app\.js(\?[^"]*)?"/.test(page), "سكربت الصفحة مش مربوط");
  assert(!/https?:\/\/[^"]*\.(js|css)/.test(page), "في ملف من أصل تاني");
  return "ملفات محلية";
});

check("مفتاح الشريك مايلغيش موافقة دايمة", () => {
  const partnerKey = "gsk_partner_probe";
  const base = { partnerKey, callerKind: "access", callerEmail: "partner@example.com", ownerEmail: "owner@example.com", provider: "gemini" };
  /* عضو عنده مفتاحه أو إذن على مفتاح عضو تاني — مايتحوّلش للشريك */
  assert(core.usesPartnerKey(Object.assign({}, base, { pick: { kind: "own", ownerUid: "u1" } })) === false, "مفتاحه الخاص اتحوّل للشريك");
  assert(core.usesPartnerKey(Object.assign({}, base, { pick: { kind: "grant", ownerUid: "u2" } })) === false, "إذن على مفتاح عضو تاني اتحوّل للشريك");
  /* موافقة دايمة على مفتاح المنصة: ownerUid متسجّل — تفضل على الشريك */
  assert(core.usesPartnerKey(Object.assign({}, base, { pick: { kind: "platform", ownerUid: "owner_uid" } })) === false, "الموافقة الدايمة اتلغت لصالح الشريك");
  /* مفيش مفتاح ولا إذن: يروح للشريك */
  assert(core.usesPartnerKey(Object.assign({}, base, { pick: null })) === true, "اللي مالوش حاجة مروحش للشريك");
  assert(core.usesPartnerKey(Object.assign({}, base, { pick: { kind: "platform", ownerUid: "" } })) === true, "fallback المنصة مروحش للشريك");
  /* صاحب المنصة، والجلسة العادية، ومن غير مفتاح شريك */
  assert(core.usesPartnerKey(Object.assign({}, base, { callerEmail: "owner@example.com", pick: null })) === false, "صاحب المنصة اتحوّل للشريك");
  assert(core.usesPartnerKey(Object.assign({}, base, { callerKind: "member", pick: null })) === false, "الجلسة اتحوّلت للشريك");
  assert(core.usesPartnerKey(Object.assign({}, base, { partnerKey: "", pick: null })) === false, "من غير مفتاح شريك برضه اتحوّل");
  return "٨ حالات";
});

check("الموديل بيستخدم قرار الشريك المشترك", () => {
  assert(indexSrc.includes("usesPartnerKey({"), "القرار لسه مكتوب جوه الموديل");
  assert(!indexSrc.includes('caller.kind === "access" &&'), "في شرط قديم متكرر");
  return "usesPartnerKey";
});

check("حساب الخدمة على مفتاح المنصة مش الشريك", () => {
  const base = { partnerKey: "gsk_partner_probe", callerKind: "access", ownerEmail: "owner@example.com", provider: "gemini", pick: null };
  assert(core.usesPartnerKey(Object.assign({}, base, { callerEmail: "runner2@core-agent.local" })) === false, "حساب الخدمة اتحوّل للشريك");
  assert(core.usesPartnerKey(Object.assign({}, base, { callerEmail: "anything@core-agent.local" })) === false, "حساب خدمة تاني اتحوّل للشريك");
  assert(core.usesPartnerKey(Object.assign({}, base, { callerEmail: "partner@example.com" })) === true, "الشريك نفسه مروحش للشريك");
  return "خدمة → المنصة · شريك → الشريك";
});

check("بوابة العضوية: مين يحق له الموديل", () => {
  const d = core.modelAccessDecision;
  assert(d({ callerKind: "access", callerEmail: "", member: null }).allow === true, "توكن وصول اترفض");
  assert(d({ callerKind: "member", callerEmail: "owner@example.com", ownerEmail: "owner@example.com", member: null }).allow === true, "صاحب المنصة اترفض");
  assert(d({ callerKind: "member", callerEmail: "x@core-agent.local", ownerEmail: "owner@example.com", member: null }).allow === true, "حساب الخدمة اترفض");
  assert(d({ callerKind: "member", callerUid: "u_owner", ownerUid: "u_owner", callerEmail: "other@example.com", ownerEmail: "owner@example.com", member: null }).allow === true, "uid صاحب المنصة اترفض");
  assert(d({ callerKind: "member", callerEmail: "m@example.com", ownerEmail: "owner@example.com", member: { status: "active" } }).allow === true, "عضو active اترفض");
  assert(d({ callerKind: "member", callerEmail: "m@example.com", ownerEmail: "owner@example.com", member: { role: "owner" } }).allow === true, "صف المالك اترفض");
  const stranger = d({ callerKind: "member", callerEmail: "stranger@gmail.com", ownerEmail: "owner@example.com", member: null });
  assert(stranger.allow === false && stranger.reason === "not_a_member", "حساب غريب اتقبل");
  const pending = d({ callerKind: "member", callerEmail: "pending@gmail.com", ownerEmail: "owner@example.com", member: { role: "member" } });
  assert(pending.allow === false, "صف عضو من غير active اتقبل");
  return "٨ حالات";
});

check("الموديل بيمر على بوابة العضوية ويرد 403", () => {
  assert(indexSrc.includes("modelAccess(env, caller)"), "البوابة مش موصولة");
  assert(indexSrc.includes('error: "not_a_member"'), "مفيش رد not_a_member");
  assert(/error: "not_a_member"[\s\S]{0,200}403/.test(indexSrc), "الرد مش 403");
  return "403 not_a_member";
});

/* ============================================================
   ٥) توكنات الأجهزة — كل جهاز بتوكنه، وإذن محدّد بمدة
   ============================================================ */

check("شكل توكن الجهاز: dt_ بس", () => {
  assert(core.isDeviceTokenShape("dt_" + "a".repeat(32)), "شكل سليم اترفض");
  assert(!core.isDeviceTokenShape("pk_" + "a".repeat(32)), "توكن وصول اتقبل كتوكن جهاز");
  assert(!core.isDeviceTokenShape("dt_short"), "توكن قصير اتقبل");
  assert(!core.isDeviceTokenShape(""), "الفاضي اتقبل");
  return "dt_…";
});

check("توليد توكنات الأجهزة: شكل صح ومش متكرر", () => {
  const seen = new Set();
  for (let i = 0; i < 300; i++) {
    const token = core.newDeviceToken();
    assert(core.isDeviceTokenShape(token), "شكل غلط: " + token);
    assert(!seen.has(token), "توكن مكرر");
    seen.add(token);
  }
  return "٣٠٠ توكن مختلف";
});

check("سجل الأدوات: كل أداة ليها مسار وطريقة", () => {
  assert(core.TOOLS.length >= 4, "سجل الأدوات قصير");
  for (const tool of core.TOOLS) {
    assert(tool.id && tool.name && tool.path && tool.method, "أداة ناقصة: " + JSON.stringify(tool));
    assert(tool.path.startsWith("/"), "مسار مش مطلق: " + tool.path);
  }
  assert(core.toolForPath("POST", "/api/model/generate").id === "model.generate", "المسار مش متطابق");
  assert(core.toolForPath("POST", "/api/model/generate/").id === "model.generate", "الشرطة الأخيرة كسرت المطابقة");
  assert(core.toolForPath("GET", "/api/tokens/state").id === "tokens.state", "مسار الحالة مش متطابق");
  assert(core.toolForPath("POST", "/api/tokens/state") === null, "طريقة غلط اتقبلت");
  assert(core.toolForPath("POST", "/api/secret/whatever") === null, "مسار غريب اتقبل");
  return core.TOOLS.length + " أداة";
});

check("الصلاحيات: «*» أو أدوات معروفة بس", () => {
  assert(core.parseScopes(["*"]).ok, "النجمة اترفضت");
  assert(core.parseScopes(["*", "model.generate"]).scopes.length === 1, "النجمة مااختصرتش");
  const one = core.parseScopes(["model.generate"]);
  assert(one.ok && one.scopes[0] === "model.generate", "أداة معروفة اترفضت");
  const bad = core.parseScopes(["model.generate", "hack.everything"]);
  assert(!bad.ok && bad.bad[0] === "hack.everything", "أداة غريبة اتقبلت");
  assert(!core.parseScopes([]).ok, "قايمة فاضية اتقبلت");
  return "قائمة بيضاء";
});

check("scopeAllows: النجمة بتسمح، وغيرها بالاسم", () => {
  assert(core.scopeAllows(["*"], "model.proxy"), "النجمة مش بتسمح");
  assert(core.scopeAllows(["model.proxy"], "model.proxy"), "الأداة المسموحة اترفضت");
  assert(!core.scopeAllows(["model.proxy"], "tokens.usage"), "أداة مش مسموحة عدّت");
  assert(!core.scopeAllows([], "tokens.usage"), "قايمة فاضية عدّت");
  return "إذن محدّد";
});

check("المدة: دايم أو تاريخ انتهاء", () => {
  assert(core.expiryFromDays(0) === "", "دايم مش فاضي");
  const day = core.expiryFromDays(1, Date.parse("2026-12-31T00:00:00Z"));
  assert(day === "2027-01-01T00:00:00.000Z", "تاريخ الانتهاء غلط: " + day);
  assert(!core.isExpired(""), "دايم اتحسب منتهي");
  assert(core.isExpired("2020-01-01T00:00:00Z"), "المنتهي مش منتهي");
  assert(!core.isExpired("2030-01-01T00:00:00Z"), "الشغال اتحسب منتهي");
  assert(core.isDurationDays(30) && core.isDurationDays(0), "مدة من القايمة اترفضت");
  assert(!core.isDurationDays(999), "مدة غريبة اتقبلت");
  return "٢٤ ساعة ← دايم";
});

check("حالة التوكن: شغال · ملغي · منتهي", () => {
  const now = Date.parse("2026-12-31T00:00:00Z");
  assert(core.deviceState({ status: "active", expires_at: "" }, now) === "active", "الشغال غلط");
  assert(core.deviceState({ status: "revoked" }, now) === "revoked", "الملغي غلط");
  assert(core.deviceState({ status: "active", expires_at: "2026-01-01T00:00:00Z" }, now) === "expired", "المنتهي غلط");
  return "٣ حالات";
});

check("اللي بيظهر في الصفحة: آخر ٤ حروف بس", () => {
  const view = core.deviceView({
    device_id: "dv1",
    label: "لابتوب",
    hint: "…9f2c",
    prefix: "dt_AbCdEf",
    hash: "a".repeat(64),
    scopes: ["*"],
    status: "active",
    expires_at: "",
  });
  const text = JSON.stringify(view);
  assert(view.hint === "…9f2c", "الـhint غلط");
  assert(!text.includes("a".repeat(64)), "الهاش ظهر في العرض");
  assert(!/"(hash|secret|token)"/.test(text), "فيه حقل سرّ في العرض");
  assert(view.scopes_label === "كل الأدوات", "وصف الصلاحيات غلط");
  return "hint + صلاحيات";
});

check("السيرفر بيحفظ هاش بس، والتوكن بيرجع مرة واحدة", () => {
  const issue = tokensSrc.slice(tokensSrc.indexOf("export async function issueDeviceToken"));
  assert(/hash,/.test(issue), "الهاش مش بيتحفظ");
  assert(!/\btoken:\s*token\b/.test(issue), "التوكن الكامل بيتحفظ");
  assert(/return \{ token, device: deviceView\(row\) \}/.test(issue), "التوكن بيرجع من غير عرض آمن");
  const route = tokensSrc.slice(tokensSrc.indexOf('if (action === "device-new")'));
  assert(/access_token: issued\.token/.test(route), "رد التوليد مش فيه التوكن مرة واحدة");
  assert(/hint: tokenHint\(token\)/.test(issue), "الـhint مش محسوب");
  return "hash + عرض مرة واحدة";
});

check("401 واضح للتوكن البايظ والمنتهي والملغي", () => {
  for (const code of ['"token_" + found.error', "token_invalid", "denyMessage"]) {
    assert(tokensSrc.includes(code) || indexSrc.includes(code), "ناقص: " + code);
  }
  assert(tokensSrc.includes('error: "token_" + found.error'), "الرفض مش بيرجع سبب واضح");
  assert(tokensSrc.includes('error === "revoked"') && tokensSrc.includes('error === "expired"'), "حالات الرفض ناقصة");
  assert(core.denyMessage("revoked").includes("اتلغى"), "رسالة الإلغاء مش واضحة");
  assert(core.denyMessage("expired").includes("مدته"), "رسالة الانتهاء مش واضحة");
  return "invalid · revoked · expired";
});

check("البوابة قبل البوابة: التوكن بيتفحص قبل resolveAccess", () => {
  const gateAt = indexSrc.indexOf("await beginDeviceCall(req, env");
  const accessAt = indexSrc.indexOf("await resolveAccess(req, env, ownerUser)");
  assert(gateAt !== -1, "بوابة الأجهزة مش موصولة");
  assert(accessAt !== -1, "resolveAccess اتشال");
  assert(gateAt < accessAt, "البوابة بعد resolveAccess");
  assert(indexSrc.includes("if (gate.response) return gate.response;"), "الرفض مش بيوقف الطلب");
  return "gate → resolveAccess";
});

check("كل نداء بيتسجل: مين وإمتى وأنهي أداة ونجح ولا لأ", () => {
  const log = tokensSrc.slice(tokensSrc.indexOf("async function recordCall"), tokensSrc.indexOf("export async function issueDeviceToken"));
  for (const field of ["uid", "email", "device_id", "device_label", "hint", "tool", "method", "path", "status", "ok"]) {
    assert(log.includes(field), "حقل ناقص في السجل: " + field);
  }
  assert(/ok: status < 400/.test(tokensSrc), "النجاح مش متسجل");
  assert(tokensSrc.includes("await recordCall(env,"), "السجل مش بيتكتب");
  assert(tokensSrc.includes('status: 403, ok: false, reason: "scope_denied"'), "رفض الصلاحية مش متسجل");
  return "uid · tool · ok";
});

check("البوابة القديمة زي ما هي: resolveAccess وminRoleFor وtightenCors", () => {
  assert(indexSrc.includes("await resolveAccess(req, env, ownerUser)"), "resolveAccess اتشال");
  assert(indexSrc.includes("minRoleFor(route, sub)"), "minRoleFor اتشال");
  assert(indexSrc.includes("tightenCors(req, res)"), "tightenCors اتشال");
  return "زي ما هي";
});

check("الصفحة فيها شاشة التوكنات وسجل الاستخدام", () => {
  for (const id of ["devices", "devices-count", "device-form", "device-tools", "device-days", "device-all", "calls", "calls-count"]) {
    assert(page.includes('id="' + id + '"'), "ناقص في الصفحة: " + id);
  }
  assert(app.includes("/api/tokens/device-new") && app.includes("/api/tokens/device-revoke"), "الصفحة مش بتكلم مسارات الأجهزة");
  return "شاشة + سجل";
});

check("حساب خدمة إيميله مش @core-agent.local مايتقفلش (بالـuid)", () => {
  const d = core.modelAccessDecision;
  const base = { callerKind: "member", callerEmail: "runner@example.com", ownerEmail: "owner@example.com", member: null };
  assert(d(Object.assign({}, base, { serviceUids: ["u_runner"], callerUid: "u_runner" })).allow === true, "حساب خدمة بالـuid اترفض");
  assert(d(Object.assign({}, base, { workerUid: "u_worker", callerUid: "u_worker" })).allow === true, "WORKER_UID اترفض");
  assert(d(Object.assign({}, base, { serviceUids: ["u_other"], callerUid: "u_runner" })).allow === false, "uid تاني اتقبل");
  return "serviceUids + WORKER_UID";
});

check("حساب الخدمة اللي يطلب مزوّد مالوش مفتاح بيرجع لمفتاح المنصة مش 409", () => {
  assert(indexSrc.includes("function isServiceCaller"), "مفيش فحص حساب خدمة");
  assert(/if \(!pick && isServiceCaller\(env, caller\)\)/.test(indexSrc), "الرجوع لمفتاح المنصة مش موصول");
  assert(indexSrc.includes("tokenId: PLATFORM_TOKEN"), "مفتاح المنصة مش مستخدم");
  const at = indexSrc.indexOf("if (!pick && isServiceCaller(env, caller))");
  const noToken = indexSrc.indexOf('error: "no_token"', at);
  assert(at !== -1 && noToken > at, "الرجوع مش قبل 409");
  return "groq → المنصة";
});

const failed = results.filter((row) => !row.ok);
console.log("\n" + (results.length - failed.length) + "/" + results.length + " فحص ناجح");
if (failed.length) process.exit(1);
