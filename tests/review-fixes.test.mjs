// اختبار موانع الدمج التلاتة اللي المراجع لقاها + الإصلاحات الصغيرة.
import assert from "node:assert/strict";
import { validateExpense, periodOf, money, USD_PER_UNIT_RANGE } from "../workers/_shared/finance.ts";
import { probeAllowlist } from "../workers/core/vault-api.ts";
import { sealSecret, openSecret, keyHint, keyId } from "../workers/_shared/vault.ts";
import { hintOf, rotationRefused } from "../workers/_shared/provider-keys.ts";

let passed = 0;
const ok = (n, f) => { try { f(); passed++; console.log("  ✓ " + n); } catch (e) { console.error("  ✗ " + n + " :: " + e.message); process.exitCode = 1; } };
const okA = async (n, f) => { try { await f(); passed++; console.log("  ✓ " + n); } catch (e) { console.error("  ✗ " + n + " :: " + e.message); process.exitCode = 1; } };

const b64u = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

console.log("م١) قايمة الفحص مش من العميل");
ok("القايمة ثابتة وفيهاش هوست عشوائي", () => {
  const allow = probeAllowlist({ OWNER_EMAIL: "x@y.z" });
  assert.equal(allow.includes("attacker.example"), false);
  assert.ok(allow.includes("api.github.com"));
  assert.equal(allow.length, 7);
});
ok("البيئة ماتقدرش تضيف IP ولا دومين ديناميكي", () => {
  const allow = probeAllowlist({ OWNER_EMAIL: "x@y.z", PROBE_ALLOW_HOSTS: "10.0.0.5, evil.nip.io, ok.example.com" });
  assert.equal(allow.includes("10.0.0.5"), false);
  assert.equal(allow.includes("evil.nip.io"), false);
  assert.ok(allow.includes("ok.example.com"));
});
ok("اللوايح العامة مرفوضة: *.co.uk و*.pages.dev و*.workers.dev و*.github.io", () => {
  const allow = probeAllowlist({ OWNER_EMAIL: "x@y.z",
    PROBE_ALLOW_HOSTS: "attacker.co.uk, evil.pages.dev, x.workers.dev, y.github.io, real.vendor.com" });
  assert.equal(allow.includes("attacker.co.uk"), false);
  assert.equal(allow.includes("evil.pages.dev"), false);
  assert.equal(allow.includes("x.workers.dev"), false);
  assert.equal(allow.includes("y.github.io"), false);
  assert.ok(allow.includes("real.vendor.com"));
});

console.log("م٢) التدوير بيفك بالمفتاح الصح حسب kid");
await okA("سجل بمفتاح قديم بيتفك بالقديم", async () => {
  const k1 = b64u(crypto.getRandomValues(new Uint8Array(32)));
  const k2 = b64u(crypto.getRandomValues(new Uint8Array(32)));
  const sealed = await sealSecret({ VAULT_KEY: k1 }, "old-secret-value-123456");
  const back = await openSecret({ VAULT_KEY: k2, VAULT_KEY_OLD: k1 }, sealed);
  assert.equal(back, "old-secret-value-123456");
});
await okA("سجل بالمفتاح الحالي بيتفك بالحالي", async () => {
  const k1 = b64u(crypto.getRandomValues(new Uint8Array(32)));
  const sealed = await sealSecret({ VAULT_KEY: k1 }, "new-secret-value-654321");
  assert.equal(await openSecret({ VAULT_KEY: k1 }, sealed), "new-secret-value-654321");
  assert.equal(sealed.kid, await keyId({ VAULT_KEY: k1 }));
});
await okA("مفتاح قديم مش موجود → خطأ واضح مش فشل صامت", async () => {
  const k1 = b64u(crypto.getRandomValues(new Uint8Array(32)));
  const k2 = b64u(crypto.getRandomValues(new Uint8Array(32)));
  const sealed = await sealSecret({ VAULT_KEY: k1 }, "another-secret-1234567");
  await assert.rejects(() => openSecret({ VAULT_KEY: k2 }, sealed), (e) => e.code === "vault_key_old_missing");
});

console.log("م٣) مفيش خلط عملات");
ok("جنيه من غير سعر صرف → مرفوض", () => {
  assert.throws(() => validateExpense({ title: "باقة", category: "tools", amount_usd: 500, currency: "EGP" }),
    (e) => e.code === "usd_per_unit_required");
});
ok("جنيه بسعر صرف → بيتحول ويتحفظ السعر", () => {
  const e = validateExpense({ title: "باقة", category: "tools", amount_usd: 500, currency: "EGP", usd_per_unit: 0.02 });
  assert.equal(e.amount_usd, 10);
  assert.equal(e.amount_original, 500);
  assert.equal(e.usd_per_unit, 0.02);
  assert.equal(e.currency, "EGP");
});
ok("دولار زي ما هو من غير سعر صرف", () => {
  const e = validateExpense({ title: "plan", category: "tools", amount_usd: 20 });
  assert.equal(e.amount_usd, 20);
  assert.equal(e.usd_per_unit, undefined);
});
ok("500 جنيه + 20 دولار = 30 دولار مش 520", () => {
  const egp = validateExpense({ title: "باقة", category: "tools", amount_usd: 500, currency: "EGP", usd_per_unit: 0.02 });
  const usd = validateExpense({ title: "plan", category: "tools", amount_usd: 20 });
  assert.equal(money(egp.amount_usd + usd.amount_usd), 30);
});
ok("سعر صرف سالب → مرفوض", () => {
  assert.throws(() => validateExpense({ title: "باقة", category: "tools", amount_usd: 500, currency: "EGP", usd_per_unit: -1 }),
    (e) => e.code === "usd_per_unit_required");
});
ok("مدى الجنيه: 0.005 لحد 0.1 — 0.00001 مرفوض", () => {
  assert.throws(() => validateExpense({ title: "باقة", category: "tools", amount_usd: 500, currency: "EGP", usd_per_unit: 0.00001 }),
    (e) => e.code === "usd_per_unit_out_of_range" && e.currency === "EGP");
});
ok("مدى الجنيه: 500 بسعر 50 (الاتجاه الغلط) → مرفوض باسم العملة", () => {
  assert.throws(() => validateExpense({ title: "باقة", category: "tools", amount_usd: 500, currency: "EGP", usd_per_unit: 50 }),
    (e) => e.code === "usd_per_unit_out_of_range" && e.currency === "EGP" && String(e.message).includes("EGP"));
});
ok("مدى الجنيه: 0.12 مرفوض، 0.1 مقبول", () => {
  assert.throws(() => validateExpense({ title: "باقة", category: "tools", amount_usd: 100, currency: "EGP", usd_per_unit: 0.12 }),
    (e) => e.code === "usd_per_unit_out_of_range");
  assert.equal(validateExpense({ title: "باقة", category: "tools", amount_usd: 100, currency: "EGP", usd_per_unit: 0.1 }).amount_usd, 10);
});
ok("مدى الريال والدرهم: 0.2 لحد 0.35", () => {
  assert.equal(validateExpense({ title: "بند", category: "tools", amount_usd: 100, currency: "SAR", usd_per_unit: 0.27 }).amount_usd, 27);
  assert.throws(() => validateExpense({ title: "بند", category: "tools", amount_usd: 100, currency: "AED", usd_per_unit: 0.5 }),
    (e) => e.code === "usd_per_unit_out_of_range" && e.currency === "AED");
  assert.throws(() => validateExpense({ title: "بند", category: "tools", amount_usd: 100, currency: "SAR", usd_per_unit: 0.1 }),
    (e) => e.code === "usd_per_unit_out_of_range" && e.currency === "SAR");
});
ok("مدى اليورو والإسترليني: 0.8 لحد 1.6", () => {
  assert.equal(validateExpense({ title: "بند", category: "tools", amount_usd: 10, currency: "EUR", usd_per_unit: 1.08 }).amount_usd, 10.8);
  assert.equal(validateExpense({ title: "بند", category: "tools", amount_usd: 10, currency: "GBP", usd_per_unit: 1.27 }).amount_usd, 12.7);
  assert.throws(() => validateExpense({ title: "بند", category: "tools", amount_usd: 10, currency: "GBP", usd_per_unit: 2 }),
    (e) => e.code === "usd_per_unit_out_of_range" && e.currency === "GBP");
});
ok("عملة تانية (USD بس مش محتاجة) — كل العملات المعروفة ليها مدى", () => {
  assert.deepEqual(Object.keys(USD_PER_UNIT_RANGE).sort(), ["AED", "EGP", "EUR", "GBP", "SAR"]);
});

console.log("ص٩) الشهر بتوقيت القاهرة");
ok("٣١ يناير ٢٢:٣٠ UTC = ١ فبراير القاهرة", () => assert.equal(periodOf("2027-01-31T22:30:00Z"), "2027-02"));
ok("١ فبراير ٠٩:٠٠ القاهرة = فبراير", () => assert.equal(periodOf("2027-02-01T07:00:00Z"), "2027-02"));
ok("٣٠ يناير ٢٠:٠٠ UTC = يناير", () => assert.equal(periodOf("2027-01-30T20:00:00Z"), "2027-01"));

console.log("ص٤) التلميح من السيرفر — دالة واحدة للخزنة والمزوّدين");
ok("مفتاح 40 حرف → آخر 12", () => assert.equal(keyHint("sk-" + "a".repeat(37)), "…" + "a".repeat(12)));
ok("مفتاح 10 حروف → آخر 4", () => assert.equal(keyHint("short-1234"), "…1234"));
ok("hintOf المزوّدين = keyHint الخزنة", () => {
  for (const v of ["sk-" + "b".repeat(30), "short-1234", "abc"]) assert.equal(hintOf(v), keyHint(v));
});
ok("تدوير مفتاح مزوّد: نفس آخر ٤ حروف ببصمة مختلفة → مقبول", () => {
  const prev = { provider: "groq", hint: "…abcd", fingerprint: "aaa" };
  const next = { provider: "groq", secret: "brand-new-key-abcd", fingerprint: "bbb" };
  assert.equal(rotationRefused(prev, next).refused, false);
});
ok("تدوير مفتاح مزوّد: نفس البصمة → مرفوض", () => {
  assert.equal(rotationRefused({ provider: "groq", hint: "…abcd", fingerprint: "aaa" }, { provider: "groq", secret: "x", fingerprint: "aaa" }).code, "rotation_same_key");
});

console.log("\n" + passed + " اختبار عدّى");
