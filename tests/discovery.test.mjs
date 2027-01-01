// اختبار مزامنة المصادر — تحويل، منع تكرار، اكتشاف تغيّر، جدولة.
import assert from "node:assert/strict";
import { parseSource, dedupe, diffItems, canSync, sourceRequest, normalizeName, DiscoveryError } from "../workers/_shared/discovery.ts";

let passed = 0;
function ok(name, fn) {
  try { fn(); passed++; console.log("  ✓ " + name); }
  catch (e) { console.error("  ✗ " + name + " :: " + (e && e.message)); process.exitCode = 1; }
}

console.log("GitHub");
const gh = parseSource("github", { items: [
  { full_name: "vercel/next.js", name: "next.js", html_url: "https://github.com/vercel/next.js", pushed_at: "2026-12-01", description: "The React framework", license: { spdx_id: "MIT" }, stargazers_count: 120000, updated_at: "2026-12-02" },
  { full_name: "bad/item", name: "bad", html_url: "http://insecure.example/x", pushed_at: "2026-12-01" },
]});
ok("بند صالح اتحول", () => assert.equal(gh.length, 1));
ok("http مرفوض (https بس)", () => assert.equal(gh[0].url.startsWith("https://"), true));
ok("الترخيص اتقرا", () => assert.equal(gh[0].license, "MIT"));

console.log("npm / PyPI / HuggingFace / APIs.guru");
ok("npm", () => assert.equal(parseSource("npm", { objects: [{ package: { name: "react", version: "19.0.0", description: "UI", license: "MIT", date: "2026-11-01" } }] })[0].name, "react"));
ok("pypi", () => assert.equal(parseSource("pypi", { data: [{ info: { name: "fastapi", version: "0.115", summary: "API", license: "MIT" } }] })[0].version, "0.115"));
ok("huggingface", () => assert.equal(parseSource("huggingface", [{ id: "meta/llama", lastModified: "2026-12-10", pipeline_tag: "text-generation", cardData: { license: "llama3" } }])[0].url, "https://huggingface.co/meta/llama"));
ok("apisguru", () => assert.equal(parseSource("apisguru", { apis: { "github.com": { swaggerUrl: "https://api.apis.guru/v2/specs/github.com/1.1.4/openapi.json", info: { title: "GitHub", version: "1.1.4" } } } }).length, 1));
ok("شكل غير معروف → خطأ واضح", () => assert.throws(() => parseSource("github", { wrong: true }), (e) => e instanceof DiscoveryError && e.code === "payload_shape_unknown"));
ok("مصدر غير معروف → خطأ", () => assert.throws(() => parseSource("unknown", {}), (e) => e.code === "source_kind_unknown"));

console.log("منع التكرار");
ok("نفس المعرّف مرتين → واحد", () => {
  const dup = dedupe([
    { external_id: "a/x", name: "x", url: "https://e.com/x", version: "1", description: "", license: "", pricing_model: "open_source" },
    { external_id: "A/X", name: "x2", url: "https://e.com/x2", version: "2", description: "", license: "", pricing_model: "open_source" },
  ]);
  assert.equal(dup.length, 1);
});
ok("اسم مطبَّع متساوي → واحد", () => {
  const dup = dedupe([
    { external_id: "one", name: "Next JS", url: "https://e.com/1", version: "1", description: "", license: "", pricing_model: "open_source" },
    { external_id: "two", name: "next-js", url: "https://e.com/2", version: "2", description: "", license: "", pricing_model: "open_source" },
  ]);
  assert.equal(dup.length, 1);
});
ok("تطبيع الاسم", () => assert.equal(normalizeName("Next.js 15"), "next-js-15"));

console.log("اكتشاف التغيّر");
const oldItem = { external_id: "vercel/next.js", name: "next.js", url: "https://github.com/vercel/next.js", version: "15.0.0", description: "React framework", license: "MIT", pricing_model: "open_source" };
const newItem = { ...oldItem, version: "15.1.0" };
const events = diffItems([oldItem], [newItem, { ...oldItem, external_id: "new/pkg", name: "pkg" }]);
ok("حدث update للنسخة", () => assert.ok(events.some((e) => e.kind === "update" && e.field === "version" && e.to === "15.1.0")));
ok("حدث new للبند الجديد", () => assert.ok(events.some((e) => e.kind === "new" && e.external_id === "new/pkg")));
ok("مفيش حدث لو مفيش تغيير", () => assert.equal(diffItems([oldItem], [oldItem]).length, 0));

console.log("الجدولة والطلبات");
ok("مزامنة أولى مسموحة", () => assert.equal(canSync(undefined, 60000), true));
ok("مزامنة قبل الميعاد مرفوضة", () => assert.equal(canSync(new Date(Date.now() - 1000).toISOString(), 60000), false));
ok("بعد الميعاد مسموحة", () => assert.equal(canSync(new Date(Date.now() - 120000).toISOString(), 60000), true));
ok("كل الطلبات https", () => {
  for (const k of ["github", "npm", "pypi", "huggingface", "apisguru"]) {
    assert.ok(sourceRequest(k, "test").url.startsWith("https://"));
  }
});
ok("حد الصفحات محدود", () => assert.ok(sourceRequest("github", "x", 5000).url.includes("per_page=100")));

console.log("\n" + passed + " اختبار عدّى");
