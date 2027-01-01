// اختبار إدارة مفاتيح المزوّدين — فحص، تصنيف، تدوير، صلاحية.
import assert from "node:assert/strict";
import {
  PROVIDERS, providerSpec, hintOf, probeRequest, classifyProvider,
  rotationRefused, fingerprint, rotationDue, safeView, ProviderKeyError,
} from "../workers/_shared/provider-keys.ts";

let passed = 0;
function ok(name, fn) {
  try { fn(); passed++; console.log("  ✓ " + name); }
  catch (e) { console.error("  ✗ " + name + " :: " + (e && e.message)); process.exitCode = 1; }
}
const A = async (name, fn) => { try { await fn(); passed++; console.log("  ✓ " + name); } catch (e) { console.error("  ✗ " + name + " :: " + (e && e.message)); process.exitCode = 1; } };

console.log("قائمة المزوّدين");
ok("سبعة مزوّدين معروفين", () => assert.equal(Object.keys(PROVIDERS).length, 7));
ok("مزوّد غير معروف → خطأ", () => assert.throws(() => providerSpec("nope"), (e) => e instanceof ProviderKeyError && e.code === "provider_unknown"));

console.log("التلميح");
ok("التلميح موحّد مع الخزنة (12 للطويل)", () => assert.equal(hintOf("sk-abcdef1234567890wxyz"), "…34567890wxyz"));
ok("مفتاح قصير → آخر ٤", () => assert.equal(hintOf("short1234"), "…1234"));

console.log("طلب الفحص");
ok("كل الهوستات https", () => {
  for (const k of Object.keys(PROVIDERS)) assert.ok(probeRequest(k, "k".repeat(20)).url.startsWith("https://"));
});
ok("Bearer في الهيدر", () => assert.equal(probeRequest("groq", "k".repeat(20)).headers.Authorization, "Bearer " + "k".repeat(20)));
ok("gemini في الكويري", () => assert.ok(probeRequest("gemini", "abc123").url.includes("key=abc123")));
ok("المفتاح مش بيترجع في الهوست", () => assert.equal(probeRequest("gemini", "abc123").host, "generativelanguage.googleapis.com"));
ok("من غير مفتاح → خطأ", () => assert.throws(() => probeRequest("groq", ""), (e) => e.code === "secret_required"));

console.log("تصنيف الرد");
ok("200 شغال", () => assert.equal(classifyProvider(200).ok, true));
ok("204 شغال", () => assert.equal(classifyProvider(204).ok, true));
ok("401 مش شغال", () => { const r = classifyProvider(401); assert.equal(r.ok, false); assert.equal(r.state, "unauthorized"); });
ok("403 مش شغال", () => assert.equal(classifyProvider(403).ok, false));
ok("404 مش شغال (مش نجاح)", () => assert.equal(classifyProvider(404).ok, false));
ok("429 مشغول مش مكسور", () => { const r = classifyProvider(429); assert.equal(r.ok, false); assert.equal(r.state, "rate_limited"); });
ok("500 عطل مزوّد", () => assert.equal(classifyProvider(500).state, "server_error"));
ok("0 مفيش رد", () => assert.equal(classifyProvider(0).state, "unreachable"));

console.log("التدوير");
ok("أول مفتاح مرفوضش", () => assert.equal(rotationRefused(null, { provider: "groq", secret: "x".repeat(20), fingerprint: "f1" }).refused, false));
ok("نفس البصمة → مرفوض", () => assert.equal(rotationRefused({ provider: "groq", hint: "wxyz", fingerprint: "f1" }, { provider: "groq", secret: "x".repeat(20), fingerprint: "f1" }).code, "rotation_same_key"));
ok("نفس آخر حروف بس ببصمة مختلفة → مقبول (مش بنرفض مفتاح سليم)", () => assert.equal(rotationRefused({ provider: "groq", hint: "wxyz", fingerprint: "f1" }, { provider: "groq", secret: "newsecretvaluewxyz", fingerprint: "f2" }).refused, false));
ok("مفتاح جديد فعلاً → مقبول", () => assert.equal(rotationRefused({ provider: "groq", hint: "wxyz", fingerprint: "f1" }, { provider: "groq", secret: "newsecretvalue1234", fingerprint: "f2" }).refused, false));
ok("مزوّد مختلف مبيتقارنش", () => assert.equal(rotationRefused({ provider: "groq", hint: "wxyz", fingerprint: "f1" }, { provider: "gemini", secret: "newsecretvaluewxyz", fingerprint: "f1" }).refused, false));

console.log("الصلاحية");
ok("من غير تاريخ → تدوير مطلوب", () => assert.equal(rotationDue(null).due, true));
ok("اتعمل النهارده → مش مطلوب", () => { const r = rotationDue({ rotated_at: new Date().toISOString(), rotation_days: 90 }); assert.equal(r.due, false); assert.ok(r.days_left > 80); });
ok("عدّى ٩٠ يوم → مطلوب", () => { const old = new Date(Date.now() - 91 * 86400000).toISOString(); assert.equal(rotationDue({ rotated_at: old, rotation_days: 90 }).due, true); });

console.log("العرض الآمن");
ok("مفيش أي حقل سر في العرض", () => {
  const v = safeView({ provider: "groq", hint: "wxyz", kid: "kid-1", secret: "SHOULD_NOT_LEAK", sealed: "SEALED_BLOB", rotated_at: "2027-01-01T00:00:00Z", rotation_days: 90 });
  const s = JSON.stringify(v);
  assert.equal(s.includes("SHOULD_NOT_LEAK"), false);
  assert.equal(s.includes("SEALED_BLOB"), false);
  assert.equal(v.hint, "wxyz");
});

await A("البصمة ثابتة ومش بترجع المفتاح", async () => {
  const f1 = await fingerprint("abc123456789012345");
  const f2 = await fingerprint("abc123456789012345");
  assert.equal(f1, f2);
  assert.equal(f1.length, 16);
  assert.equal(f1.includes("abc123"), false);
});

console.log("\n" + passed + " اختبار عدّى");
