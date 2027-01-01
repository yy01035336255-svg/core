// المالية — مصاريف وميزانيات وتنبيهات وتوفير وتقارير. أرقام دقيقة، مفيش تكرار تنبيهات.
//
// قواعد ثابتة:
// ١) كل مبلغ بيتقرب لخانتين عشريتين وبيمر على نفس الدالة (مفيش تراكم أخطاء عشرية).
// ٢) المبلغ لازم > 0 والعملة معروفة، وغير كده رفض.
// ٣) تنبيه الميزانية بيتولد مرة واحدة لكل (نطاق + شهر + مستوى) — مفيش تكرار.
// ٤) التوفير = فرق السعر × عدد الوحدات، شهري وسنوي.
// ٥) التقرير بيجمع بالمصدر والفئة، ومجموعه لازم يساوي مجموع المصاريف.

import { cairoParts } from "./cairo.ts";

export type Currency = "USD" | "EGP" | "EUR" | "GBP" | "SAR" | "AED";

/* مدى منطقي لسعر الصرف لكل عملة (كام دولار للوحدة).
   العملة اللي سعرها بره مداها = غلط في الاتجاه أو رقم مبالغ فيه، فبيترفض
   برسالة فيها اسم العملة — مش تحويل صامت. */
export const USD_PER_UNIT_RANGE: Record<string, [number, number]> = {
  EGP: [0.005, 0.1],
  SAR: [0.2, 0.35],
  AED: [0.2, 0.35],
  EUR: [0.8, 1.6],
  GBP: [0.8, 1.6],
};
export const DEFAULT_USD_PER_UNIT_RANGE: [number, number] = [0.0001, 1000];

export interface Expense {
  id?: string;
  title: string;
  category: string;
  amount_usd: number;
  currency?: Currency;
  /* كام دولار للوحدة الواحدة من العملة الأصلية (اتجاه واحد واضح: usd_per_unit).
     بيتحفظ مع المصروف نفسه؛ مفيش تحويل حقيقي = مفيش مبلغ بالدولار،
     وممنوع نخلط عملات في مجموع واحد. */
  usd_per_unit?: number;
  amount_original?: number;
  at: string; // ISO
}

export interface Budget {
  scope_key: string;
  monthly_limit_usd: number;
  alert_threshold_pct: number; // 0..100
  is_active?: boolean;
}

export interface Alert {
  scope_key: string;
  period: string; // YYYY-MM
  level: "warning" | "exceeded";
  spent_usd: number;
  limit_usd: number;
  message: string;
}

export class FinanceError extends Error {
  code: string;
  currency?: string;
  constructor(code: string, currency?: string) {
    super(currency ? code + ":" + currency : code);
    this.code = code;
    this.currency = currency;
    this.name = "FinanceError";
  }
}

export function money(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n)) throw new FinanceError("amount_invalid");
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function validateExpense(input: Partial<Expense>): Expense {
  const amount = money(input.amount_usd);
  if (amount <= 0) throw new FinanceError("amount_must_be_positive");
  const title = String(input.title || "").trim();
  if (title.length < 2) throw new FinanceError("title_required");
  const category = String(input.category || "").trim().toLowerCase();
  if (!category) throw new FinanceError("category_required");
  const currency = String(input.currency || "USD").toUpperCase() as Currency;
  if (["USD", "EGP", "EUR", "GBP", "SAR", "AED"].indexOf(currency) === -1) throw new FinanceError("currency_unsupported");
  /* مفيش خلط عملات: أي عملة غير الدولار لازم معاها سعر الصرف اللي اتحوّلت بيه،
     والمبلغ الأصلي بيتحفظ زي ما هو. من غير سعر صرف → رفض، مش تحويل صامت. */
  let amountUsd = amount;
  let fxRate: number | undefined;
  let original: number | undefined;
  if (currency !== "USD") {
    const raw = (input as any).usd_per_unit ?? (input as any).fx_rate;
    const rate = Number(raw);
    if (!Number.isFinite(rate) || rate <= 0) throw new FinanceError("usd_per_unit_required", currency);
    /* مدى لكل عملة: الجنيه من 0.005 لـ0.1 دولار للوحدة، والدرهم/الريال من
       0.2 لـ0.35، واليورو/الجنيه الإسترليني من 0.8 لـ1.6، وأي عملة تانية
       0.0001 لـ1000. 500 جنيه بسعر 50 = 25000 دولار، وده بره المدى → رفض. */
    const band = USD_PER_UNIT_RANGE[currency] || DEFAULT_USD_PER_UNIT_RANGE;
    if (rate < band[0] || rate > band[1]) throw new FinanceError("usd_per_unit_out_of_range", currency);
    fxRate = Math.round(rate * 1e6) / 1e6;
    original = amount;
    amountUsd = money(amount * fxRate);
    if (amountUsd <= 0) throw new FinanceError("amount_must_be_positive");
  }
  const at = String(input.at || new Date().toISOString());
  if (!Number.isFinite(Date.parse(at))) throw new FinanceError("date_invalid");
  return { id: input.id, title, category, amount_usd: amountUsd, currency, usd_per_unit: fxRate, amount_original: original, at };
}

/* الشهر بيتحسب بتوقيت القاهرة، مش UTC: مصروف ١ فبراير ١٢:٣٠ ص القاهرة
   كان بيتحسب يناير لأن UTC لسه ٣١ يناير ٢٢:٣٠. */
export function periodOf(iso: string): string {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) throw new FinanceError("date_invalid");
  const parts = cairoParts(d);
  return parts.y + "-" + String(parts.mo).padStart(2, "0");
}

export function sumExpenses(expenses: Expense[]): number {
  return money((expenses || []).reduce((sum, e) => sum + money(e.amount_usd), 0));
}

/** حالة ميزانية لشهر معيّن. */
export function budgetStatus(budget: Budget, expenses: Expense[], period: string): { spent: number; pct: number; level: "ok" | "warning" | "exceeded" } {
  const limit = money(budget.monthly_limit_usd);
  if (limit <= 0) throw new FinanceError("limit_invalid");
  const spent = sumExpenses((expenses || []).filter((e) => periodOf(e.at) === period));
  const pct = Math.round((spent / limit) * 1000) / 10;
  if (spent > limit) return { spent, pct, level: "exceeded" };
  const threshold = Math.max(0, Math.min(100, Number(budget.alert_threshold_pct) || 0));
  if (pct >= threshold) return { spent, pct, level: "warning" };
  return { spent, pct, level: "ok" };
}

/** تنبيهات جديدة بس — موجود مش بيتكرر. */
export function evaluateBudgets(budgets: Budget[], expenses: Expense[], existing: Alert[], now = new Date().toISOString()): Alert[] {
  const period = periodOf(now);
  const fresh: Alert[] = [];
  for (const b of budgets || []) {
    if (b.is_active === false) continue;
    const st = budgetStatus(b, expenses, period);
    if (st.level === "ok") continue;
    const already = (existing || []).some((a) => a.scope_key === b.scope_key && a.period === period && a.level === st.level);
    if (already) continue;
    fresh.push({
      scope_key: b.scope_key,
      period,
      level: st.level,
      spent_usd: st.spent,
      limit_usd: money(b.monthly_limit_usd),
      message: st.level === "exceeded"
        ? "تجاوزت ميزانية " + b.scope_key + ": " + st.spent + " من " + money(b.monthly_limit_usd) + " دولار"
        : "قربت من ميزانية " + b.scope_key + ": " + st.pct + "% (" + st.spent + " من " + money(b.monthly_limit_usd) + ")",
    });
  }
  return fresh;
}

/** توفير من مقارنة مزوّدين. */
export function savings(currentUsd: number, alternativeUsd: number, unitsPerMonth = 1): { monthly: number; yearly: number; pct: number } {
  const cur = money(currentUsd) * Math.max(1, Math.round(unitsPerMonth));
  const alt = money(alternativeUsd) * Math.max(1, Math.round(unitsPerMonth));
  const monthly = money(Math.max(0, cur - alt));
  const pct = cur > 0 ? Math.round((monthly / cur) * 1000) / 10 : 0;
  return { monthly, yearly: money(monthly * 12), pct };
}

export interface Report {
  period: string;
  total_usd: number;
  by_category: Record<string, number>;
  by_source: Record<string, number>;
  count: number;
}

export function report(expenses: Expense[], period: string): Report {
  const rows = (expenses || []).filter((e) => periodOf(e.at) === period);
  const by_category: Record<string, number> = {};
  const by_source: Record<string, number> = {};
  for (const e of rows) {
    by_category[e.category] = money((by_category[e.category] || 0) + money(e.amount_usd));
    const src = (e as any).source_type || "manual";
    by_source[src] = money((by_source[src] || 0) + money(e.amount_usd));
  }
  const total = sumExpenses(rows);
  const cats = Object.values(by_category).reduce((a, b) => a + b, 0);
  if (Math.abs(money(cats) - total) > 0.005) throw new FinanceError("report_mismatch");
  return { period, total_usd: total, by_category, by_source, count: rows.length };
}
