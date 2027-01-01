// اختبار خزنة الأسرار — بيغطي شروط المراجع الثمانية.
// التشغيل: node --experimental-strip-types tests/vault.test.mjs
import assert from "node:assert/strict";
import {
  sealSecret, openSecret, publicView, vaultKey, reencrypt,
  assertOutboundAllowed, classifyProbe, AttemptLimiter,
  isVaultAdmin, requireVaultAdmin, VaultError, keyHint,
} from "../workers/_shared/vault.ts";

let passed = 0;
function ok(name, fn) {
  try { fn(); passed++; console.log("  ✓ " + name); }
  catch (e) { console.error("  ✗ " + name + " :: " + (e && e.message)); process.exitCode = 1; }
}
async function okAsync(name, fn) {
  try { await fn(); passed++; console.log("  ✓ " + name); }
  catch (e) { console.error("  ✗ " + name + " :: " + (e && e.message)); process.exitCode = 1; }
}
function b64u(bytes) {
  let bin = ""; for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
const KEY = b64u(crypto.getRandomValues(new Uint8Array(32)));
const KEY2 = b64u(crypto.getRandomValues(new Uint8Array(32)));
const ENV = { VAULT_KEY: KEY, OWNER_EMAIL: "yy01035336255@gmail.com", ADMIN_TOKEN: "admin-token-xyz" };

console.log("١) مفتاح مستقل مش مشتق من توكن");
await okAsync("مفتاح ناقص → رفض بخطأ واضح", async () => {
  await assert.rejects(() => vaultKey({}), (e) => e instanceof VaultError && e.code === "vault_key_missing");
});
await okAsync("مفتاح = توكن → رفض", async () => {
  await assert.rejects(() => vaultKey({ VAULT_KEY: "admin-token-xyz", ADMIN_TOKEN: "admin-token-xyz" }),
    (e) => e.code === "vault_key_reused_token");
});
await okAsync("مفتاح مش 32 بايت → رفض", async () => {
  await assert.rejects(() => vaultKey({ VAULT_KEY: b64u(new Uint8Array(16)) }), (e) => e.code === "vault_key_invalid");
});

console.log("٢) AES-GCM + nonce عشوائي 96-bit لكل عملية");
const sealed = await sealSecret(ENV, "sk-live-abcdef123456");
const sealed2 = await sealSecret(ENV, "sk-live-abcdef123456");
ok("alg = AES-GCM", () => assert.equal(sealed.alg, "AES-GCM"));
ok("nonce 12 بايت", () => assert.equal(atob(sealed.iv.replace(/-/g, "+").replace(/_/g, "/")).length, 12));
ok("nonce مختلف لكل عملية", () => assert.notEqual(sealed.iv, sealed2.iv));
ok("ciphertext مختلف لكل عملية", () => assert.notEqual(sealed.ct, sealed2.ct));
ok("السر مش ظاهر في السجل", () => assert.ok(!JSON.stringify(sealed).includes("sk-live-abcdef123456")));

console.log("٣) مفيش مفتاح افتراضي في الكود");
await okAsync("تشفير من غير VAULT_KEY → رفض", async () => {
  await assert.rejects(() => sealSecret({}, "x"), (e) => e.code === "vault_key_missing");
});

console.log("٤) مفيش مسار بيرجّع المفتاح — hint وآخر 4 بس");
ok("publicView مفيهوش ct/iv", () => {
  const v = publicView(sealed);
  assert.ok(!("ct" in v) && !("iv" in v));
  assert.equal(v.last4, "3456");
  assert.equal(v.key_hint, keyHint("sk-live-abcdef123456"));
});
ok("publicView مفيهوش نص السر", () => assert.ok(!JSON.stringify(publicView(sealed)).includes("abcdef")));

console.log("٥) أدمن من السيرفر + audit");
ok("مالك → مسموح", () => assert.equal(isVaultAdmin(ENV, { email: "YY01035336255@gmail.com" }), true));
ok("غير المالك → مرفوض", () => {
  assert.throws(() => requireVaultAdmin(ENV, { email: "someone@else.com" }), (e) => e.code === "vault_admin_only");
});
ok("من غير OWNER_EMAIL → مرفوض", () => assert.equal(isVaultAdmin({ VAULT_KEY: KEY }, { email: "x@y.z" }), false));

console.log("٦) فك التشفير سليم + سجل مش صالح مرفوض");
await okAsync("فك → نفس السر", async () => assert.equal(await openSecret(ENV, sealed), "sk-live-abcdef123456"));
await okAsync("سجل متلاعب → فشل", async () => {
  const bad = { ...sealed, ct: sealed2.ct };
  await assert.rejects(() => openSecret(ENV, bad), (e) => e.code === "vault_decrypt_failed");
});

console.log("٧) نداء خارجي: هوستات مسموحة + رفض الداخلي");
ok("هوست مسموح", () => assert.equal(assertOutboundAllowed("https://api.github.com/x", ["github.com"]).hostname, "api.github.com"));
ok("هوست غير مسموح → رفض", () => assert.throws(() => assertOutboundAllowed("https://evil.example/x", ["github.com"]), (e) => e.code === "outbound_host_not_allowed"));
for (const [name, url] of [
  ["127.0.0.1", "https://127.0.0.1/x"],
  ["10.0.0.5", "https://10.0.0.5/x"],
  ["192.168.1.1", "https://192.168.1.1/x"],
  ["169.254.169.254", "https://169.254.169.254/latest/meta-data"],
]) ok("رفض " + name, () => assert.throws(() => assertOutboundAllowed(url, ["127.0.0.1", "10.0.0.5", "192.168.1.1", "169.254.169.254"]), (e) => /outbound_/.test(e.code)));
ok("http مرفوض", () => assert.throws(() => assertOutboundAllowed("http://api.github.com/x", ["github.com"]), (e) => e.code === "outbound_scheme_blocked"));

console.log("٨) فحص المزوّد: 401/403/404 مش شغال + إعادة التشفير");
ok("200 شغال", () => assert.equal(classifyProbe(200).ok, true));
for (const code of [401, 403, 404]) ok(code + " مش شغال", () => assert.equal(classifyProbe(code).ok, false));
await okAsync("إعادة تشفير: قديم → جديد", async () => {
  const rotated = await reencrypt({ VAULT_KEY: KEY2, VAULT_KEY_OLD: KEY }, sealed);
  assert.equal(await openSecret({ VAULT_KEY: KEY2 }, rotated), "sk-live-abcdef123456");
  assert.equal(rotated.created_at, sealed.created_at);
});
ok("حد محاولات الدخول", () => {
  const lim = new AttemptLimiter(3, 60000);
  const t = 1000;
  lim.record("ip", t); lim.record("ip", t + 1); lim.record("ip", t + 2);
  assert.equal(lim.blocked("ip", t + 3), true);
  assert.equal(lim.blocked("other", t + 3), false);
  assert.equal(lim.blocked("ip", t + 70000), false);
});

console.log("\n" + passed + " اختبار عدّى");
