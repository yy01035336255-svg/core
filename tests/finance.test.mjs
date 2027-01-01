// اختبار المالية — تقريب، تحقق، ميزانيات، تنبيهات من غير تكرار، توفير، تقرير.
import assert from "node:assert/strict";
import {
  money, validateExpense, periodOf, sumExpenses, budgetStatus,
  evaluateBudgets, savings, report, FinanceError,
} from "../workers/_shared/finance.ts";

let passed = 0;
function ok(name, fn) {
  try { fn(); passed++; console.log("  ✓ " + name); }
  catch (e) { console.error("  ✗ " + name + " :: " + (e && e.message)); process.exitCode = 1; }
}
const NOW = "2027-01-15T10:00:00.000Z";
const exp = (amount, category = "infra", at = NOW, title = "بند") => validateExpense({ title, category, amount_usd: amount, at });

console.log("التقريب والتحقق");
ok("0.1 + 0.2 = 0.3", () => assert.equal(money(0.1 + 0.2), 0.3));
ok("جمع 3 أرقام عشرية دقيق", () => assert.equal(sumExpenses([exp(0.1), exp(0.2), exp(0.3)]), 0.6));
ok("مبلغ صفر → رفض", () => assert.throws(() => exp(0), (e) => e.code === "amount_must_be_positive"));
ok("مبلغ سالب → رفض", () => assert.throws(() => exp(-5), (e) => e.code === "amount_must_be_positive"));
ok("عملة غير مدعومة → رفض", () => assert.throws(() => validateExpense({ title: "بند", category: "c", amount_usd: 5, currency: "JPY" }), (e) => e.code === "currency_unsupported"));
ok("GBP مدعومة بس محتاجة سعر صرف", () => assert.throws(() => validateExpense({ title: "بند", category: "c", amount_usd: 5, currency: "GBP" }), (e) => e.code === "usd_per_unit_required"));
ok("GBP بسعر داخل المدى", () => assert.equal(validateExpense({ title: "بند", category: "c", amount_usd: 5, currency: "GBP", usd_per_unit: 1.25 }).amount_usd, 6.25));
ok("فترة من التاريخ", () => assert.equal(periodOf(NOW), "2027-01"));

console.log("الميزانيات");
const budget = { scope_key: "global", monthly_limit_usd: 100, alert_threshold_pct: 80 };
ok("تحت الحد → ok", () => assert.equal(budgetStatus(budget, [exp(50)], "2027-01").level, "ok"));
ok("عدّى 80% → warning", () => assert.equal(budgetStatus(budget, [exp(85)], "2027-01").level, "warning"));
ok("عدّى الحد → exceeded", () => assert.equal(budgetStatus(budget, [exp(120)], "2027-01").level, "exceeded"));
ok("مصروف شهر تاني مش بيتحسب", () => assert.equal(budgetStatus(budget, [exp(90, "infra", "2026-12-31T00:00:00Z")], "2027-01").spent, 0));

console.log("التنبيهات");
ok("بيطلع تنبيه واحد", () => {
  const a = evaluateBudgets([budget], [exp(90)], [], NOW);
  assert.equal(a.length, 1);
  assert.equal(a[0].level, "warning");
  assert.equal(a[0].period, "2027-01");
});
ok("مش بيتكرر لنفس الشهر والمستوى", () => {
  const first = evaluateBudgets([budget], [exp(90)], [], NOW);
  const second = evaluateBudgets([budget], [exp(90)], first, NOW);
  assert.equal(second.length, 0);
});
ok("ميزانية موقوفة مش بتطلع تنبيه", () => {
  assert.equal(evaluateBudgets([{ ...budget, is_active: false }], [exp(150)], [], NOW).length, 0);
});
ok("مستوى أعلى بيطلع تنبيه جديد", () => {
  const first = evaluateBudgets([budget], [exp(85)], [], NOW);
  const second = evaluateBudgets([budget], [exp(150)], first, NOW);
  assert.equal(second.length, 1);
  assert.equal(second[0].level, "exceeded");
});

console.log("التوفير");
ok("توفير شهري وسنوي", () => {
  const s = savings(49, 9);
  assert.equal(s.monthly, 40);
  assert.equal(s.yearly, 480);
  assert.equal(s.pct, 81.6);
});
ok("البديل أغلى → صفر مش سالب", () => assert.equal(savings(9, 49).monthly, 0));
ok("بعدد وحدات", () => assert.equal(savings(20, 5, 3).monthly, 45));

console.log("التقرير");
ok("المجموع = مجموع الفئات", () => {
  const rows = [exp(10, "infra"), exp(15.5, "ai"), exp(4.5, "infra")];
  const r = report(rows, "2027-01");
  assert.equal(r.total_usd, 30);
  assert.equal(r.by_category.infra, 14.5);
  assert.equal(r.count, 3);
  assert.equal(Object.values(r.by_category).reduce((a, b) => a + b, 0), 30);
});
ok("فترة فاضية = صفر", () => assert.equal(report([exp(10)], "2026-11").total_usd, 0));

console.log("\n" + passed + " اختبار عدّى");
