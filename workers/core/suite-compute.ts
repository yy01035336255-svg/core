/* ============================================================
   حسابات البرامج العشرة — دوال صافية، مفيش شبكة ولا تخزين.
   كل دالة بتاخد مدخلات، بتتحقق منها، وبترجع أرقام محسوبة.
   الـAPI في suite-api.ts بيلفّها، والاختبارات في suite-compute.test.mjs.
   ============================================================ */

export type Fail = { ok: false; error: string; message: string };
export type Ok<T> = { ok: true } & T;
export type Result<T> = Ok<T> | Fail;

const fail = (error: string, message: string): Fail => ({ ok: false, error, message });
const num = (v: unknown): number | null => {
  if (typeof v === "number" && isFinite(v)) return v;
  if (typeof v === "string" && v.trim() !== "" && isFinite(Number(v))) return Number(v);
  return null;
};
const round2 = (n: number): number => Math.round(n * 100) / 100;
const arr = (v: unknown): any[] => (Array.isArray(v) ? v : []);

/* ---------- 1) BusinessOS: فاتورة بيع ---------- */
export function businessosInvoice(body: any): Result<{ subtotal: number; tax: number; total: number; cost: number; profit: number; lines: number }> {
  const lines = arr(body && body.lines);
  if (!lines.length) return fail("no_lines", "لازم بند واحد على الأقل في الفاتورة.");
  if (lines.length > 200) return fail("too_many_lines", "أقصى 200 بند في الفاتورة.");
  let subtotal = 0, cost = 0;
  for (const line of lines) {
    const qty = num(line && line.qty), price = num(line && line.price), unitCost = num(line && line.cost) ?? 0;
    if (qty === null || price === null || qty <= 0 || price < 0 || unitCost < 0) return fail("bad_line", "كل بند محتاج كمية أكبر من صفر وسعر مش سالب.");
    subtotal += qty * price; cost += qty * unitCost;
  }
  const taxRate = num(body && body.taxRate) ?? 0;
  if (taxRate < 0 || taxRate > 100) return fail("bad_tax", "نسبة الضريبة بين 0 و100.");
  const tax = round2(subtotal * taxRate / 100);
  return { ok: true, subtotal: round2(subtotal), tax, total: round2(subtotal + tax), cost: round2(cost), profit: round2(subtotal - cost), lines: lines.length };
}

/* ---------- 2) BuildFlow: هامش مشروع ---------- */
export function buildflowMargin(body: any): Result<{ contract: number; cost: number; profit: number; marginPct: number; verdict: string }> {
  const contract = num(body && body.contract), materials = num(body && body.materials) ?? 0, labor = num(body && body.labor) ?? 0, other = num(body && body.other) ?? 0;
  if (contract === null || contract <= 0) return fail("bad_contract", "قيمة العقد لازم تكون أكبر من صفر.");
  if (materials < 0 || labor < 0 || other < 0) return fail("bad_cost", "التكاليف مش ممكن تكون سالبة.");
  const cost = materials + labor + other;
  const profit = contract - cost;
  const marginPct = round2(profit / contract * 100);
  const verdict = marginPct < 0 ? "خسارة" : marginPct < 10 ? "هامش ضعيف" : marginPct < 20 ? "هامش مقبول" : "هامش كويس";
  return { ok: true, contract: round2(contract), cost: round2(cost), profit: round2(profit), marginPct, verdict };
}

/* ---------- 3) ClientSphere: أعمار الديون ---------- */
export function clientsphereAging(body: any): Result<{ total: number; buckets: Record<string, number>; oldestDays: number; count: number }> {
  const invoices = arr(body && body.invoices);
  if (!invoices.length) return fail("no_invoices", "لازم فاتورة واحدة على الأقل.");
  const asOf = body && body.asOf ? new Date(String(body.asOf)) : new Date();
  if (isNaN(asOf.getTime())) return fail("bad_date", "تاريخ الحساب مش مفهوم.");
  const buckets: Record<string, number> = { current: 0, d30: 0, d60: 0, d90: 0, over90: 0 };
  let total = 0, oldestDays = 0;
  for (const inv of invoices) {
    const amount = num(inv && inv.amount), due = new Date(String((inv && inv.dueDate) || ""));
    if (amount === null || amount <= 0 || isNaN(due.getTime())) return fail("bad_invoice", "كل فاتورة محتاجة مبلغ أكبر من صفر وتاريخ استحقاق.");
    const days = Math.floor((asOf.getTime() - due.getTime()) / 86400000);
    total += amount;
    if (days > oldestDays) oldestDays = days;
    if (days <= 0) buckets.current += amount;
    else if (days <= 30) buckets.d30 += amount;
    else if (days <= 60) buckets.d60 += amount;
    else if (days <= 90) buckets.d90 += amount;
    else buckets.over90 += amount;
  }
  for (const k of Object.keys(buckets)) buckets[k] = round2(buckets[k]);
  return { ok: true, total: round2(total), buckets, oldestDays, count: invoices.length };
}

/* ---------- 4) StockPilot: تقييم مخزون + إعادة طلب ---------- */
export function stockpilotValuation(body: any): Result<{ items: number; units: number; value: number; reorder: Array<{ sku: string; qty: number; suggest: number }> }> {
  const items = arr(body && body.items);
  if (!items.length) return fail("no_items", "لازم صنف واحد على الأقل.");
  let units = 0, value = 0;
  const reorder: Array<{ sku: string; qty: number; suggest: number }> = [];
  for (const it of items) {
    const qty = num(it && it.qty), cost = num(it && it.cost) ?? 0, min = num(it && it.min) ?? 0;
    if (qty === null || qty < 0 || cost < 0 || min < 0) return fail("bad_item", "كل صنف محتاج كمية وتكلفة مش سالبة.");
    units += qty; value += qty * cost;
    if (qty < min) reorder.push({ sku: String((it && it.sku) || ""), qty, suggest: Math.ceil(min - qty) });
  }
  return { ok: true, items: items.length, units: round2(units), value: round2(value), reorder };
}

/* ---------- 5) PropertyFlow: متأخرات إيجار ---------- */
export function propertyflowArrears(body: any): Result<{ months: number; due: number; paid: number; arrears: number; monthsLate: number }> {
  const rent = num(body && body.rent), paid = arr(body && body.paid).map((v) => num(v));
  if (rent === null || rent <= 0) return fail("bad_rent", "الإيجار الشهري لازم يكون أكبر من صفر.");
  if (!paid.length) return fail("no_months", "لازم شهر واحد على الأقل.");
  if (paid.some((v) => v === null || (v as number) < 0)) return fail("bad_paid", "المدفوع في كل شهر لازم يكون رقم مش سالب.");
  const due = rent * paid.length;
  const paidTotal = (paid as number[]).reduce((a, b) => a + b, 0);
  const monthsLate = (paid as number[]).filter((v) => v < rent).length;
  return { ok: true, months: paid.length, due: round2(due), paid: round2(paidTotal), arrears: round2(Math.max(0, due - paidTotal)), monthsLate };
}

/* ---------- 6) FinTrack: توقع تدفق 8 أسابيع ---------- */
export function fintrackForecast(body: any): Result<{ opening: number; weeks: number[]; lowest: number; lowestWeek: number; ending: number }> {
  const opening = num(body && body.opening);
  const weeklyIn = num(body && body.weeklyIn) ?? 0, weeklyOut = num(body && body.weeklyOut) ?? 0;
  if (opening === null) return fail("bad_opening", "الرصيد الافتتاحي لازم يكون رقم.");
  if (weeklyIn < 0 || weeklyOut < 0) return fail("bad_flow", "الداخل والخارج مش ممكن يكونوا سالبين.");
  const weeks: number[] = [];
  let balance = opening, lowest = opening, lowestWeek = 0;
  for (let i = 1; i <= 8; i++) {
    balance = balance + weeklyIn - weeklyOut;
    weeks.push(round2(balance));
    if (balance < lowest) { lowest = balance; lowestWeek = i; }
  }
  return { ok: true, opening: round2(opening), weeks, lowest: round2(lowest), lowestWeek, ending: round2(balance) };
}

/* ---------- 7) PeopleDesk: راتب من الحضور ---------- */
export function peopledeskPayroll(body: any): Result<{ gross: number; absent: number; deductions: number; net: number; presentDays: number; workDays: number }> {
  const salary = num(body && body.salary), presentDays = num(body && body.presentDays), workDays = num(body && body.workDays);
  const extra = num(body && body.deductions) ?? 0;
  if (salary === null || salary <= 0) return fail("bad_salary", "الراتب الأساسي لازم يكون أكبر من صفر.");
  if (presentDays === null || workDays === null || workDays <= 0 || presentDays < 0 || presentDays > workDays) return fail("bad_attendance", "أيام الحضور لازم تكون بين صفر وأيام العمل.");
  if (extra < 0) return fail("bad_deductions", "الخصومات مش ممكن تكون سالبة.");
  const dayRate = salary / workDays;
  const absent = round2((workDays - presentDays) * dayRate);
  const gross = round2(salary * presentDays / workDays);
  return { ok: true, gross, absent, deductions: round2(absent + extra), net: round2(Math.max(0, salary - absent - extra)), presentDays, workDays };
}

/* ---------- 8) CommercePilot: ربحية الطلبات ---------- */
export function commercepilotProfit(body: any): Result<{ orders: number; revenue: number; cost: number; fees: number; profit: number; marginPct: number; best: string }> {
  const orders = arr(body && body.orders);
  if (!orders.length) return fail("no_orders", "لازم طلب واحد على الأقل.");
  let revenue = 0, cost = 0, fees = 0, bestProfit = -Infinity, best = "";
  for (const o of orders) {
    const price = num(o && o.price), unitCost = num(o && o.cost) ?? 0, qty = num(o && o.qty) ?? 1;
    const shipping = num(o && o.shipping) ?? 0, fee = num(o && o.fees) ?? 0;
    if (price === null || price < 0 || unitCost < 0 || qty <= 0 || shipping < 0 || fee < 0) return fail("bad_order", "كل طلب محتاج سعر وكمية وتكاليف مش سالبة.");
    const rev = price * qty;
    revenue += rev; cost += unitCost * qty; fees += shipping + fee;
    const p = rev - unitCost * qty - shipping - fee;
    if (p > bestProfit) { bestProfit = p; best = String((o && o.name) || ""); }
  }
  const profit = revenue - cost - fees;
  return { ok: true, orders: orders.length, revenue: round2(revenue), cost: round2(cost), fees: round2(fees), profit: round2(profit), marginPct: revenue > 0 ? round2(profit / revenue * 100) : 0, best };
}

/* ---------- 9) SecureOps: درجة خطر ---------- */
export function secureopsRisk(body: any): Result<{ score: number; level: string; open: number; critical: number; top: Array<{ asset: string; score: number }> }> {
  const assets = arr(body && body.assets);
  if (!assets.length) return fail("no_assets", "لازم أصل واحد على الأقل.");
  const weights: Record<string, number> = { low: 1, medium: 2, high: 3, critical: 4 };
  let score = 0, open = 0, critical = 0;
  const top: Array<{ asset: string; score: number }> = [];
  for (const a of assets) {
    const crit = num(a && a.criticality) ?? 1;
    if (crit < 1 || crit > 5) return fail("bad_criticality", "أهمية الأصل من 1 لـ5.");
    let assetScore = 0;
    for (const v of arr(a && a.vulns)) {
      const sev = String((v && v.severity) || "").toLowerCase();
      if (!(sev in weights)) return fail("bad_severity", "شدة الثغرة: low · medium · high · critical.");
      if (v && v.fixed === true) continue;
      open += 1;
      if (sev === "critical") critical += 1;
      assetScore += weights[sev];
    }
    assetScore = assetScore * crit;
    score += assetScore;
    top.push({ asset: String((a && a.name) || ""), score: assetScore });
  }
  top.sort((x, y) => y.score - x.score);
  const level = score === 0 ? "آمن" : score <= 10 ? "منخفض" : score <= 30 ? "متوسط" : score <= 60 ? "عالي" : "حرج";
  return { ok: true, score, level, open, critical, top: top.slice(0, 5) };
}

/* ---------- 10) DocuVault: اللي بينتهي قريب ---------- */
export function docuvaultExpiring(body: any): Result<{ days: number; count: number; expired: number; items: Array<{ name: string; daysLeft: number }> }> {
  const docs = arr(body && body.docs);
  if (!docs.length) return fail("no_docs", "لازم مستند واحد على الأقل.");
  const days = num(body && body.days) ?? 30;
  if (days < 1 || days > 3650) return fail("bad_window", "المدة بين يوم و3650 يوم.");
  const today = body && body.today ? new Date(String(body.today)) : new Date();
  if (isNaN(today.getTime())) return fail("bad_date", "تاريخ النهارده مش مفهوم.");
  const items: Array<{ name: string; daysLeft: number }> = [];
  let expired = 0;
  for (const d of docs) {
    const exp = new Date(String((d && d.expiry) || ""));
    if (isNaN(exp.getTime())) return fail("bad_expiry", "كل مستند محتاج تاريخ انتهاء.");
    const daysLeft = Math.ceil((exp.getTime() - today.getTime()) / 86400000);
    if (daysLeft < 0) expired += 1;
    if (daysLeft <= days) items.push({ name: String((d && d.name) || ""), daysLeft });
  }
  items.sort((a, b) => a.daysLeft - b.daysLeft);
  return { ok: true, days, count: items.length, expired, items: items.slice(0, 50) };
}

export const COMPUTE: Record<string, (body: any) => Result<any>> = {
  "businessos/invoice": businessosInvoice,
  "buildflow/margin": buildflowMargin,
  "clientsphere/aging": clientsphereAging,
  "stockpilot/valuation": stockpilotValuation,
  "propertyflow/arrears": propertyflowArrears,
  "fintrack/forecast": fintrackForecast,
  "peopledesk/payroll": peopledeskPayroll,
  "commercepilot/profit": commercepilotProfit,
  "secureops/risk": secureopsRisk,
  "docuvault/expiring": docuvaultExpiring,
};
