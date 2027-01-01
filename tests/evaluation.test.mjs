// اختبار محرك التقييم — أوزان، أدلة إلزامية، ثقة، ترتيب، مقارنة، أسباب التغيّر.
import assert from "node:assert/strict";
import { CRITERIA, weightsFor, evaluate, rank, compare, changeReasons } from "../workers/_shared/evaluation.ts";

let passed = 0;
function ok(name, fn) {
  try { fn(); passed++; console.log("  ✓ " + name); }
  catch (e) { console.error("  ✗ " + name + " :: " + (e && e.message)); process.exitCode = 1; }
}
const NOW = "2027-01-02T00:00:00.000Z";
const fullEvidence = CRITERIA.map((c) => ({ criterion: c.key, url: "https://example.com/" + c.key, at: "2026-12-20", strength: 1 }));
const all90 = Object.fromEntries(CRITERIA.map((c) => [c.key, 90]));

console.log("الأوزان");
ok("مجموع الأوزان = 100", () => {
  const w = weightsFor({});
  const sum = CRITERIA.reduce((s, c) => s + w[c.key], 0);
  assert.ok(Math.abs(sum - 100) < 0.5, "sum=" + sum);
});
ok("وزن مخصص بيتعاد توزيعه لـ100", () => {
  const w = weightsFor({ quality: 50 });
  const sum = CRITERIA.reduce((s, c) => s + w[c.key], 0);
  assert.ok(Math.abs(sum - 100) < 0.5, "sum=" + sum);
  assert.ok(w.quality > w.activity);
});

console.log("الأدلة");
ok("من غير أدلة: النتيجة صفر والثقة صفر", () => {
  const r = evaluate({ scores: all90, now: NOW });
  assert.equal(r.score, 0);
  assert.equal(r.confidence, 0);
  assert.ok(r.reasons.length >= 9);
});
ok("بأدلة كاملة: النتيجة ~90 والثقة 100", () => {
  const r = evaluate({ scores: all90, evidence: fullEvidence, now: NOW });
  assert.ok(Math.abs(r.score - 90) < 1, "score=" + r.score);
  assert.equal(r.confidence, 100);
});
ok("معيار من غير دليل مبيتحسبش حتى لو الدرجة عالية", () => {
  const ev = fullEvidence.filter((e) => e.criterion !== "security");
  const r = evaluate({ scores: all90, evidence: ev, now: NOW });
  const sec = r.criteria.find((c) => c.key === "security");
  assert.equal(sec.counted, 0);
  assert.ok(r.score < 90);
});
ok("أدلة قديمة بتقلل الثقة", () => {
  const old = CRITERIA.map((c) => ({ criterion: c.key, at: "2024-01-01" }));
  const r = evaluate({ scores: all90, evidence: old, now: NOW });
  assert.ok(r.confidence <= 40, "conf=" + r.confidence);
});
ok("معايير ناقصة بتتسجل في missing", () => {
  const r = evaluate({ scores: { quality: 80 }, evidence: fullEvidence, now: NOW });
  assert.ok(r.missing.length === CRITERIA.length - 1);
});

console.log("الترتيب والمقارنة");
const a = evaluate({ scores: all90, evidence: fullEvidence, now: NOW });
const b = evaluate({ scores: { ...all90, quality: 60 }, evidence: fullEvidence, now: NOW });
ok("الترتيب بالأعلى نتيجة", () => {
  const r = rank([{ id: "b", score: b.score, confidence: b.confidence }, { id: "a", score: a.score, confidence: a.confidence }]);
  assert.equal(r[0].id, "a");
});
ok("المقارنة بتطلع فايز وفرق لكل معيار", () => {
  const c = compare([a, b], ["a", "b"]);
  assert.equal(c.winner, "a");
  assert.ok(c.rows.length === 2);
  assert.ok(c.rows[1].perCriterion.quality.delta < 0);
});
ok("المقارنة بأداة واحدة بترجع ملاحظة", () => {
  assert.equal(compare([a], ["a"]).winner, null);
});

console.log("أسباب التغيّر");
ok("بيوضح تغيّر النتيجة والمعيار", () => {
  const before = evaluate({ scores: all90, evidence: fullEvidence, now: NOW });
  const after = evaluate({ scores: { ...all90, quality: 70 }, evidence: fullEvidence, now: NOW });
  const why = changeReasons(before, after);
  assert.ok(why.some((x) => x.includes("النتيجة")));
  assert.ok(why.some((x) => x.includes("الجودة")));
});

console.log("\n" + passed + " اختبار عدّى");
