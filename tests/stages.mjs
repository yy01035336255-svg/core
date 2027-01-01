// بنية اختبارات المراحل — بتشغّل اختبار كل موديول وبتطلع نتيجة لكل مرحلة.
// التشغيل: node tests/stages.mjs        (أو) node tests/stages.mjs 2 3
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";

export const STAGES = [
  { stage: 1, id: "vault", name: "خزنة المفاتيح", file: "tests/vault.test.mjs" },
  { stage: 2, id: "evaluation", name: "محرك التقييم", file: "tests/evaluation.test.mjs" },
  { stage: 3, id: "finance", name: "المالية", file: "tests/finance.test.mjs" },
  { stage: 4, id: "discovery", name: "مزامنة المصادر", file: "tests/discovery.test.mjs" },
  { stage: 5, id: "provider-keys", name: "مفاتيح المزوّدين", file: "tests/provider-keys.test.mjs" },
  { stage: 6, id: "review-fixes", name: "موانع الدمج", file: "tests/review-fixes.test.mjs" },
];

const only = process.argv.slice(2).map(Number).filter((n) => Number.isFinite(n));
const picked = only.length ? STAGES.filter((s) => only.includes(s.stage)) : STAGES;

let failed = 0;
const results = [];
for (const s of picked) {
  if (!existsSync(s.file)) {
    results.push({ ...s, ok: false, detail: "ملف الاختبار مش موجود" });
    failed++;
    continue;
  }
  const r = spawnSync(process.execPath, ["--experimental-strip-types", s.file], { encoding: "utf8" });
  const out = (r.stdout || "") + (r.stderr || "");
  const m = out.match(/(\d+)\s+اختبار عدّى/);
  const ok = r.status === 0;
  if (!ok) failed++;
  results.push({ ...s, ok, passed: m ? Number(m[1]) : 0, detail: ok ? "" : out.split("\n").filter((l) => l.includes("✗")).join(" | ") });
}

console.log("نتيجة المراحل:");
for (const r of results) {
  console.log(
    (r.ok ? "  ✓" : "  ✗") + " مرحلة " + r.stage + " — " + r.name +
    (r.ok ? " · " + r.passed + " اختبار" : " · فشل: " + (r.detail || "خطأ")),
  );
}
const total = results.reduce((n, r) => n + (r.passed || 0), 0);
console.log("\n" + (results.length - failed) + "/" + results.length + " مرحلة عدّت · " + total + " اختبار");
process.exit(failed ? 1 : 0);
