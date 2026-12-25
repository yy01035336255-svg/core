/* ============================================================
   اختبارات دالة البيع الواحدة (CoreSale)
   ------------------------------------------------------------
   بتتشغّل قبل النشر زي باقي الاختبارات. أي فشل = مفيش نشر.
   كل حالة من البنود المطلوبة ليها اختبار لوحده.
   ============================================================ */
import fs from "node:fs";
import path from "node:path";
import { JSDOM } from "jsdom";

const ROOT = process.cwd();
const DATA_SRC = fs.readFileSync(path.join(ROOT, "shared/data.js"), "utf8");
const SALE_SRC = fs.readFileSync(path.join(ROOT, "assets/sale.js"), "utf8");

const results = [];
function check(name, fn) {
  try {
    const detail = fn();
    results.push({ name, ok: true });
    console.log(`PASS  ${name}${detail ? " — " + detail : ""}`);
  } catch (error) {
    results.push({ name, ok: false });
    console.log(`FAIL  ${name} — ${error.message}`);
  }
}
const assert = (condition, message) => { if (!condition) throw new Error(message); };

/* بيئة مصغّرة: localStorage بنتحكم فيها، ونقدر نخلي كتابة مفتاح معيّن تفشل */
function world(seed = {}) {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    url: "https://example.test/",
    runScripts: "outside-only"
  });
  const store = new Map();
  let failKey = "";
  const ls = {
    get length() { return store.size; },
    key(i) { return [...store.keys()][i] ?? null; },
    getItem(k) { return store.has(k) ? store.get(k) : null; },
    setItem(k, v) {
      if (failKey && k === failKey) {
        const error = new Error("quota");
        error.name = "QuotaExceededError";
        throw error;
      }
      store.set(k, String(v));
    },
    removeItem(k) { store.delete(k); }
  };
  Object.defineProperty(dom.window, "localStorage", { value: ls, configurable: true });
  dom.window.eval(DATA_SRC);
  dom.window.eval(SALE_SRC);
  const D = dom.window.CoreData;
  Object.keys(seed).forEach((key) => D.write(key, seed[key]));
  return {
    win: dom.window,
    D,
    Sale: dom.window.CoreSale,
    failOn: (key) => { failKey = key; },
    stopFailing: () => { failKey = ""; },
    raw: (key) => JSON.parse(ls.getItem(key) ?? "null")
  };
}

const STOCK = () => [
  { name: "ملح", qty: 10, price: 12, unit: "كيلو", min: 0 },
  { name: "كمون", qty: 4, price: 30, unit: "كيلو", min: 0 }
];

/* ---------- ١) بيع سليم ---------- */
check("بيع سليم: يخصم المخزون + يسجل فاتورة + يزوّد إجمالي العميل", () => {
  const w = world({ "stock.items.v1": STOCK() });
  const out = w.Sale.commit({
    rows: [{ name: "ملح", qty: 3, price: 12 }],
    client: "أحمد",
    paid: true
  });
  assert(out.ok, "البيع اترفض: " + out.error);
  const salt = w.D.items().filter((x) => x.name === "ملح")[0];
  assert(salt.qty === 7, "المخزون غلط: " + salt.qty);
  assert(w.D.invoices().length === 1, "الفاتورة ماتسجلتش");
  assert(w.D.invoices()[0].total === 36, "الإجمالي غلط: " + w.D.invoices()[0].total);
  const customer = w.D.customers().filter((c) => c.name === "أحمد")[0];
  assert(customer && customer.total === 36, "إجمالي العميل غلط");
  assert(customer.invoices === 1, "عدد فواتير العميل غلط");
  assert(w.D.debts().length === 0, "فاتورة مدفوعة مالهاش دين");
  return "مخزون ١٠→٧ · فاتورة ٣٦ ج.م · عميل ٣٦";
});

/* ---------- ٢) بيع أكبر من المخزون ---------- */
check("بيع أكبر من المخزون مرفوض ومفيش أي تغيير", () => {
  const w = world({ "stock.items.v1": STOCK() });
  const out = w.Sale.commit({ rows: [{ name: "ملح", qty: 50, price: 12 }], client: "سارة", paid: true });
  assert(!out.ok, "البيع عدّى رغم إن المخزون مش كفاية");
  assert(/مش كفاية/.test(out.error), "الرسالة مش واضحة: " + out.error);
  assert(w.D.items()[0].qty === 10, "المخزون اتغيّر");
  assert(w.D.invoices().length === 0, "فاتورة اتسجلت");
  assert(w.D.customers().length === 0, "عميل اتسجل");
  return "اترفض: " + out.error;
});

/* ---------- ٣) كمية سالبة أو صفر ---------- */
check("كمية سالبة أو صفر مرفوضة", () => {
  const w = world({ "stock.items.v1": STOCK() });
  const negative = w.Sale.commit({ rows: [{ name: "ملح", qty: -5, price: 12 }] });
  assert(!negative.ok, "الكمية السالبة عدّت");
  const zero = w.Sale.commit({ rows: [{ name: "ملح", qty: 0, price: 12 }] });
  assert(!zero.ok, "الصفر عدّى");
  assert(w.D.items()[0].qty === 10, "المخزون اتغيّر");
  assert(w.D.invoices().length === 0, "فاتورة اتسجلت");
  return "السالب والصفر اترفضوا";
});

/* ---------- ٤) فشل حفظ المخزون مع نجاح الفاتورة ---------- */
check("فشل حفظ المخزون = مفيش فاتورة (كل-أو-لا-شيء)", () => {
  const w = world({ "stock.items.v1": STOCK() });
  w.failOn("stock.items.v1");
  const out = w.Sale.commit({ rows: [{ name: "ملح", qty: 2, price: 12 }], client: "منى", paid: false });
  w.stopFailing();
  assert(!out.ok, "البيع عدّى رغم فشل الحفظ");
  assert(out.rolledBack === true, "مفيش علامة رجوع");
  assert(w.D.invoices().length === 0, "فاتورة اتسجلت من غير مخزون");
  assert(w.D.customers().length === 0, "عميل اتسجل");
  assert(w.D.debts().length === 0, "دين اتسجل");
  assert(w.D.items()[0].qty === 10, "المخزون اتغيّر");
  return "رجعت كل حاجة، مفيش فاتورة";
});

/* ---------- ٥) تكرار رقم الفاتورة ---------- */
check("رقم الفاتورة مش بيتكرر بعد الحذف ولا بالكتابة اليدوية", () => {
  const w = world({ "stock.items.v1": STOCK() });
  const first = w.Sale.commit({ rows: [{ name: "ملح", qty: 1, price: 12 }] });
  assert(first.ok, "أول فاتورة فشلت");
  assert(String(first.invoice.number) === "1", "أول رقم مش ١: " + first.invoice.number);
  const cancel = w.Sale.cancel("1");
  assert(cancel.ok, "الإلغاء فشل: " + cancel.error);
  const second = w.Sale.commit({ rows: [{ name: "ملح", qty: 1, price: 12 }] });
  assert(second.ok, "تاني فاتورة فشلت");
  assert(String(second.invoice.number) === "2", "الرقم اتكرر بعد الحذف: " + second.invoice.number);
  const manual = w.Sale.commit({ rows: [{ name: "ملح", qty: 1, price: 12 }], number: "2" });
  assert(!manual.ok, "رقم مستخدم عدّى");
  return "١ → إلغاء → ٢، والرقم المستخدم اترفض";
});

/* ---------- ٦) الإلغاء بيعكس كل الأثر ---------- */
check("الإلغاء بيرجّع المخزون والدين وإجمالي العميل", () => {
  const w = world({ "stock.items.v1": STOCK() });
  const out = w.Sale.commit({ rows: [{ name: "كمون", qty: 2, price: 30 }], client: "خالد", paid: false });
  assert(out.ok, "البيع فشل: " + out.error);
  assert(w.D.items()[1].qty === 2, "المخزون مااتخصمش");
  assert(w.D.debts().length === 1, "الدين ماتسجلش");
  const cancel = w.Sale.cancel(String(out.invoice.number));
  assert(cancel.ok, "الإلغاء فشل: " + cancel.error);
  assert(w.D.items()[1].qty === 4, "المخزون ماترجّعش: " + w.D.items()[1].qty);
  assert(w.D.debts().length === 0, "الدين فضل");
  const customer = w.D.customers().filter((c) => c.name === "خالد")[0];
  assert(customer && customer.total === 0, "إجمالي العميل ماترجّعش: " + (customer && customer.total));
  assert(customer.invoices === 0, "عدد الفواتير ماترجّعش");
  assert(w.D.invoices().length === 0, "الفاتورة فضلت");
  assert(w.D.trashList().length === 1, "الفاتورة ماروحتش للسلة");
  return "مخزون ٢→٤ · دين اتمسح · عميل رجع صفر";
});

/* ---------- ٧) الاسترجاع يطبّق الأثر تاني ---------- */
check("الاسترجاع من السلة يطبّق الأثر مرة واحدة بس", () => {
  const w = world({ "stock.items.v1": STOCK() });
  const out = w.Sale.commit({ rows: [{ name: "ملح", qty: 4, price: 12 }], client: "هدى", paid: false });
  assert(out.ok, "البيع فشل");
  const cancel = w.Sale.cancel(String(out.invoice.number));
  assert(cancel.ok, "الإلغاء فشل");
  const back = w.D.restoreTrash(cancel.trash.id);
  assert(back, "الاسترجاع من السلة فشل");
  const again = w.Sale.reapply(back);
  assert(again.ok, "تطبيق الأثر فشل: " + again.error);
  assert(w.D.items()[0].qty === 6, "المخزون غلط بعد الاسترجاع: " + w.D.items()[0].qty);
  assert(w.D.debts().length === 1, "الدين ماتسجلش تاني");
  const twice = w.Sale.reapply(back);
  assert(twice.ok && twice.skipped === true, "الأثر اتطبّق مرتين");
  assert(w.D.items()[0].qty === 6, "المخزون اتخصم مرتين");
  return "مخزون ١٠→٦ مرة واحدة · دين رجع";
});

/* ---------- ٨) القيود مربوطة بالرقم مش بالترتيب ---------- */
check("القيود مربوطة برقم الفاتورة مش بترتيب الصف", () => {
  const w = world({ "stock.items.v1": STOCK() });
  const a = w.Sale.commit({ rows: [{ name: "ملح", qty: 1, price: 12 }], client: "عميل أ", paid: false });
  const b = w.Sale.commit({ rows: [{ name: "كمون", qty: 1, price: 30 }], client: "عميل ب", paid: false });
  assert(a.ok && b.ok, "البيع فشل");
  const debts = w.D.debts();
  assert(debts.length === 2, "عدد الديون غلط");
  assert(debts.every((d) => String(d.invoice) === String(d.note.replace("فاتورة ", ""))), "الدين مش مربوط بالرقم");
  const cancel = w.Sale.cancel(String(a.invoice.number));
  assert(cancel.ok, "إلغاء الأول فشل");
  const left = w.D.debts();
  assert(left.length === 1, "عدد الديون بعد الإلغاء غلط: " + left.length);
  assert(String(left[0].invoice) === String(b.invoice.number), "الدين الغلط هو اللي اتمسح");
  return "اتمسح دين الفاتورة " + a.invoice.number + " بس";
});

/* ---------- ٩) الواجهة والمحادثة بينادوا نفس الدالة ---------- */
check("الواجهة والمحادثة بيستخدموا CoreSale نفسها", () => {
  const invoices = fs.readFileSync(path.join(ROOT, "assets/invoices.js"), "utf8");
  const home = fs.readFileSync(path.join(ROOT, "assets/home.js"), "utf8");
  assert(/CoreSale\.commit/.test(invoices), "زرار الحفظ مش بينادي CoreSale.commit");
  assert(/CoreSale\.cancel/.test(invoices), "زرار الحذف مش بينادي CoreSale.cancel");
  assert(/CoreSale\.reapply/.test(invoices), "التراجع مش بيعيد تطبيق الأثر");
  assert(/CoreSale\.commit/.test(home), "أمر البيع في المحادثة مش بينادي CoreSale.commit");
  assert(!/function applySale/.test(invoices), "applySale القديمة لسه موجودة");
  return "٤ نقاط ربط";
});

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} اختبار بيع ناجح`);
if (failed.length) {
  console.error("اختبارات فاشلة: " + failed.map((f) => f.name).join(" · "));
  process.exit(1);
}
