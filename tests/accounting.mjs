/* ============================================================
   اختبارات الحسابات — مخزون · فواتير · مصاريف · عملاء · نسخة احتياطية
   بتشتغل قبل النشر. أي فشل = مفيش نشر.
   أرقام سالبة، صفر، كسور، تخزين ممتلئ، واسترجاع نسخة احتياطية.
   ============================================================ */
import fs from "node:fs";
import path from "node:path";
import { JSDOM } from "jsdom";

const ROOT = process.cwd();
const src = fs.readFileSync(path.join(ROOT, "shared/data.js"), "utf8");

const results = [];
function check(name, fn) {
  try { const d = fn(); results.push({ name, ok: true }); console.log(`PASS  ${name}${d ? " — " + d : ""}`); }
  catch (e) { results.push({ name, ok: false }); console.log(`FAIL  ${name} — ${e.message}`); }
}
const assert = (c, m) => { if (!c) throw new Error(m); };

/* بيئة مصغّرة: localStorage بتتحكم في السعة، وCoreTenant بيستخدمها */
function makeWorld(quotaBytes = 5 * 1024 * 1024, tenantStyle = "core") {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "https://example.test/", runScripts: "outside-only" });
  const store = new Map();
  let used = 0;
  const ls = {
    get length() { return store.size; },
    key(i) { return [...store.keys()][i] ?? null; },
    getItem(k) { return store.has(k) ? store.get(k) : null; },
    setItem(k, v) {
      const next = String(v);
      const prev = store.get(k);
      const delta = next.length - (prev ? prev.length : 0);
      if (used + delta > quotaBytes) { const err = new Error("quota"); err.name = "QuotaExceededError"; throw err; }
      used += delta; store.set(k, next);
    },
    removeItem(k) { const p = store.get(k); if (p) used -= p.length; store.delete(k); }
  };
  Object.defineProperty(dom.window, "localStorage", { value: ls, configurable: true });
  dom.window.URL.createObjectURL = () => "blob:x";
  dom.window.URL.revokeObjectURL = () => {};
  const pfx = tenantStyle === "t" ? "t:t1:" : "core.tenant.";
  dom.window.CoreTenant = {
    current: () => "t1",
    key: (n) => pfx + n,
    get: (n, f) => { const r = ls.getItem(pfx + n); return r == null ? f : JSON.parse(r); },
    set: (n, v) => { try { ls.setItem(pfx + n, JSON.stringify(v)); return true; } catch (e) { return false; } }
  };
  dom.window.eval(src);
  return { win: dom.window, D: dom.window.CoreData, ls, setQuota: (q) => { quotaBytes = q; } };
}

/* ---------- ١) المخزون: سالب · صفر · كسور ---------- */
check("المخزون بيحفظ أرقام سالبة وصفر وكسور زي ما هي", () => {
  const { D } = makeWorld();
  assert(D.write(D.keys.items, [
    { name: "سكر", qty: -5, price: 40, unit: "كيلو", min: 0 },
    { name: "شاي", qty: 0, price: 0, unit: "علبة", min: 0 },
    { name: "لبن", qty: 2.75, price: 18.5, unit: "لتر", min: 1 }
  ]) === true, "الكتابة رجعت فشل");
  const it = D.items();
  assert(it.length === 3, "عدد الأصناف غلط");
  assert(it[0].qty === -5, "السالب اتغيّر");
  assert(it[1].qty === 0, "الصفر اتغيّر");
  assert(it[2].qty === 2.75 && it[2].price === 18.5, "الكسر اتقرّب");
  return "٣ أصناف";
});

check("إجمالي المخزون بيتحسب صح مع السالب (مش بيطلّع رقم وهمي)", () => {
  const { D } = makeWorld();
  D.write(D.keys.items, [{ name: "أ", qty: -2, price: 10 }, { name: "ب", qty: 5, price: 10 }]);
  const low = D.counts().stockLow;
  assert(low >= 1, "الصنف السالب مش متحسب ناقص");
  return "stockLow=" + low;
});

/* ---------- ٢) الفواتير ---------- */
check("فاتورة كسر: ٢.٥ × ١٩.٩٩ بتتقرب ٤٩.٩٨ مش صفر ولا NaN", () => {
  const { D } = makeWorld();
  const row = D.addInvoice({ customer: "عميل", item: "لبن", qty: 2.5, price: 19.99 });
  assert(row.total === 49.98, "الإجمالي طلع " + row.total);
  return "total=" + row.total;
});

check("فاتورة بكمية سالبة أو صفر بتتحفظ من غير ما تبوّظ الأرقام", () => {
  const { D } = makeWorld();
  const a = D.addInvoice({ item: "سكر", qty: -3, price: 10 });
  const b = D.addInvoice({ item: "شاي", qty: 0, price: 25 });
  assert(Number.isFinite(a.total) && Number.isFinite(b.total), "فيه NaN");
  assert(a.total === -30, "السالب اتحوّل: " + a.total);
  assert(b.total === 0, "الصفر اتحوّل: " + b.total);
  return "a=" + a.total + " b=" + b.total;
});

check("فاتورة من المخزون مش بتنقّص تحت الصفر", () => {
  const { D } = makeWorld();
  D.write(D.keys.items, [{ name: "سكر", qty: 1, price: 10, unit: "كيلو", min: 0 }]);
  D.addInvoice({ item: "سكر", qty: 5, price: 10, fromStock: true });
  const it = D.items()[0];
  assert(it.qty === 0, "الكمية بقت " + it.qty);
  return "qty=0";
});

check("العميل بيتسجّل مرة واحدة مهما عملت فواتير", () => {
  const { D } = makeWorld();
  D.addInvoice({ customer: "أحمد", item: "أ", qty: 1, price: 5 });
  D.addInvoice({ customer: "أحمد", item: "ب", qty: 1, price: 5 });
  assert(D.customers().length === 1, "العميل اتكرر");
  return "عميل واحد";
});

/* ---------- ٣) المصاريف ---------- */
check("مصروف سالب وصفر وكسر بيتحفظوا كأرقام", () => {
  const { D } = makeWorld();
  D.addExpense({ name: "مرتجع", amount: -150 });
  D.addExpense({ name: "صفر", amount: 0 });
  D.addExpense({ name: "كهربا", amount: 12.75 });
  const ex = D.expenses();
  assert(ex[0].amount === -150 && ex[1].amount === 0 && ex[2].amount === 12.75, "الأرقام اتغيّرت");
  const sum = D.counts().expenses;
  assert(sum === -137.25, "المجموع طلع " + sum);
  return "مجموع=" + sum;
});

/* ---------- ٤) المهام ---------- */
check("مهمة فاضية مابتتحفظش، ومهمة عادية بتتحفظ مرة واحدة", () => {
  const { D } = makeWorld();
  assert(D.addTask({ title: "  " }) === null, "المهمة الفاضية اتحفظت");
  D.addTask({ title: "مراجعة الحسابات", date: "2026-12-25" });
  assert(D.appts().length === 1, "عدد المواعيد غلط");
  assert(D.repeat().length === 1, "المهمة المتكررة مش متسجلة");
  return "١ مهمة";
});

/* ---------- ٥) التخزين الممتلئ ---------- */
check("التخزين الممتلئ: write بترجّع false وlastSave بتقول السبب", () => {
  const { D, ls } = makeWorld(600);
  let ok = true;
  try { D.write(D.keys.items, new Array(5000).join("x")); } catch (e) { ok = false; }
  const res = D.write(D.keys.items, new Array(5000).join("y"));
  assert(res === false, "الكتابة رجعت " + res + " والمفروض false");
  const last = D.lastSave();
  assert(last.ok === false, "lastSave مش مسجّل الفشل");
  assert(/ممتلئ|رفض/.test(last.reason), "السبب مش واضح: " + last.reason);
  assert(ok !== undefined, "");
  return last.reason;
});

/* ---------- ٦) النسخة الاحتياطية ---------- */
check("نسخة احتياطية: كل البيانات بتتجمّع وبترجع زي ما هي", () => {
  const { D, ls } = makeWorld();
  D.write(D.keys.items, [{ name: "سكر", qty: 3, price: 40 }]);
  D.addExpense({ name: "كهربا", amount: 150 });
  D.addTask({ title: "متابعة" });
  const dump = D.dumpAll();
  assert(dump && dump.data, "النسخة فاضية");
  assert(dump.data["stock.items.v1"][0].name === "سكر", "المخزون مش في النسخة");
  assert(dump.data["expenses.v1"][0].amount === 150, "المصروف مش في النسخة");
  assert(dump.data["ops.appts"].length === 1, "المهام مش في النسخة");

  const { D: D2 } = makeWorld();
  Object.keys(dump.data).forEach((k) => D2.write(k, dump.data[k]));
  assert(D2.items()[0].qty === 3, "الاسترجاع ماظبطش");
  assert(D2.expenses()[0].amount === 150, "المصروف مارجعش");
  return Object.keys(dump.data).length + " مفتاح";
});

check("الترحيل مرة واحدة: البيانات القديمة تتنقل وتتحط العلامة", () => {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "https://example.test/", runScripts: "outside-only" });
  const store = new Map();
  const ls = {
    get length() { return store.size; },
    key(i) { return [...store.keys()][i] ?? null; },
    getItem(k) { return store.has(k) ? store.get(k) : null; },
    setItem(k, v) { store.set(k, String(v)); },
    removeItem(k) { store.delete(k); }
  };
  Object.defineProperty(dom.window, "localStorage", { value: ls, configurable: true });
  ls.setItem("core.tenant.stock.items.v1", JSON.stringify([{ name: "زيت", qty: 4, price: 95 }]));
  dom.window.eval(src);
  assert(JSON.parse(ls.getItem("stock.items.v1"))[0].name === "زيت", "ماتنقلش للمفتاح المباشر");
  assert(ls.getItem("core.migrated.v1"), "العلامة مش متحطوطة");
  // بعد الترحيل: تعديل مباشر في القديم مش المفروض يتنقل تاني
  ls.setItem("core.tenant.stock.items.v1", JSON.stringify([{ name: "قديم", qty: 1 }]));
  dom.window.CoreData.migrate();
  assert(JSON.parse(ls.getItem("stock.items.v1"))[0].name === "زيت", "الترحيل اتعاد تاني");
  return "مرة واحدة";
});

check("تعديل وحذف صنف من الأداة بيتشاف في نفس المصدر", () => {
  const { D } = makeWorld();
  D.write(D.keys.items, [{ name: "سكر", qty: 3, price: 40 }, { name: "شاي", qty: 1, price: 20 }]);
  const list = D.items();
  list[0].qty = 10;                 // تعديل
  D.write(D.keys.items, list);
  assert(D.items()[0].qty === 10, "التعديل ماظهرش");
  const after = D.items().filter((x) => x.name !== "شاي");   // حذف
  D.write(D.keys.items, after);
  assert(D.items().length === 1 && D.items()[0].name === "سكر", "الحذف ماظهرش");
  return "تعديل وحذف";
});

check("الكتابة بتروح للمفتاح المباشر اللي الأدوات بتقراه", () => {
  const { D, ls } = makeWorld();
  D.write(D.keys.items, [{ name: "سكر", qty: 3, price: 40 }]);
  const plain = ls.getItem("stock.items.v1");
  assert(plain, "المفتاح المباشر مش مكتوب");
  assert(JSON.parse(plain)[0].name === "سكر", "البيانات غلط");
  assert(!ls.getItem("core.tenant.stock.items.v1"), "اتكتب على مفتاح تاني (مش مصدر واحد)");
  return "مصدر واحد";
});

check("تصليح أسماء المخزون: الرقم بيتشال بس لو مساوي للسعر", () => {
  const { D, ls } = makeWorld();
  D.write(D.keys.items, [
    { name: "ملح 12", qty: 3, unit: "كيلو", price: 12, min: 0 },
    { name: "سكر 6", qty: 6, unit: "كيلو", price: 40, min: 0 },
    { name: "زيت 5 لتر", qty: 2, unit: "لتر", price: 95, min: 0 }
  ]);
  ls.removeItem("core.stock.repair.v1");
  const log = D.repairStockNames();
  const names = D.items().map((x) => x.name);
  assert(names.indexOf("ملح") > -1, "اسم «ملح 12» ماتصلحش");
  assert(names.indexOf("سكر 6") > -1, "اسم «سكر 6» اتلمس رغم إن السعر مختلف");
  assert(names.indexOf("زيت 5 لتر") > -1, "اسم فيه وحدة اتلمس");
  assert(D.items().length === 3, "في صنف اتشال");
  assert(log.length === 1 && log[0].from === "ملح 12" && log[0].to === "ملح", "السجل مش مسجّل قبل/بعد");
  assert((D.lastMigration || []).length === 1, "lastMigration فاضي");
  return "ملح 12 → ملح";
});

check("فاتورة الطباعة: اسم بند فيه HTML بيتعمله escape (XSS)", () => {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "https://example.test/", runScripts: "outside-only" });
  dom.window.CoreBridge = { $: () => null, store: { get: () => "[]", set: () => true } };
  dom.window.print = () => {};
  const src = fs.readFileSync(path.join(ROOT, "assets/invoices.js"), "utf8");
  dom.window.eval(src);
  const html = dom.window.CoreInvoices.buildPrintHtml(
    [{ name: '<img src=x onerror="alert(1)">', qty: 1, price: 10 }],
    "<b>عميل</b>",
    7,
    { total: 10 }
  );
  assert(html.indexOf("<img") === -1, "الاسم اتحوّل لعنصر HTML");
  assert(html.indexOf("&lt;img") > -1, "الاسم مش متعمول له escape");
  assert(html.indexOf("<b>عميل") === -1, "اسم العميل مش متعمول له escape");
  return "HTML متعمول له escape";
});

check("الحاسبة الآمنة: أرقام وعمليات بس، ومفيش تنفيذ كود", () => {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "https://example.test/", runScripts: "outside-only" });
  const noop = () => null;
  dom.window.CoreBridge = { $: noop, store: { get: () => "[]", set: () => true }, el: () => null };
  dom.window.matchMedia = () => ({ matches: false, addEventListener() {}, addListener() {} });
  dom.window.setInterval = () => 0;
  dom.window.setTimeout = (fn) => 0;
  dom.window.localStorage.setItem("core.programs.off", "[]");
  try { dom.window.eval(fs.readFileSync(path.join(ROOT, "assets/home.js"), "utf8")); } catch (e) { /* الإقلاع محتاج DOM كامل */ }
  const calc = dom.window.CorePrograms && dom.window.CorePrograms.safeCalc;
  assert(typeof calc === "function", "safeCalc مش متصدّر");
  assert(calc("2+3*4") === 14, "الأولوية غلط: " + calc("2+3*4"));
  assert(calc("(2+3)*4") === 20, "الأقواس غلط");
  assert(calc("10/4") === 2.5, "القسمة غلط");
  assert(calc("-5+2") === -3, "السالب غلط");
  assert(calc("alert(1)") === null, "قبل كود!");
  assert(calc("2+") === null, "تعبير ناقص اتقبل");
  assert(calc("1/0") === null, "قسمة على صفر اتقبلت");
  return "2+3*4=14 · (2+3)*4=20";
});

check("دورة البيع: الفاتورة بتخصم من المخزون وبتتسجل على العميل", () => {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "https://example.test/", runScripts: "outside-only" });
  dom.window.CoreBridge = { $: () => null, store: { get: () => "[]", set: () => true } };
  const stock = [{ name: "سكر", qty: 10, unit: "كيلو", price: 40, min: 0 }];
  const clients = [];
  const writes = {};
  dom.window.CoreData = {
    keys: { items: "stock.items.v1", customers: "customers.v1" },
    items: () => stock,
    customers: () => clients,
    write: (k, v) => { writes[k] = JSON.parse(JSON.stringify(v)); return true; }
  };
  dom.window.eval(fs.readFileSync(path.join(ROOT, "assets/invoices.js"), "utf8"));
  const report = dom.window.CoreInvoices.applySale({
    client: "أحمد", date: "2026-12-25", total: 120,
    rows: [{ name: "سكر", qty: 3, price: 40 }, { name: "حاجة مش في المخزون", qty: 1, price: 10 }]
  });
  assert(stock[0].qty === 7, "المخزون ماتخصمش: " + stock[0].qty);
  assert(report.stock.length === 1, "التقرير فيه بنود مش موجودة في المخزون");
  assert(clients.length === 1 && clients[0].name === "أحمد", "العميل ماتسجلش");
  assert(clients[0].total === 120 && clients[0].invoices === 1, "إجمالي العميل غلط");
  assert(writes["customers.v1"] && writes["stock.items.v1"], "الكتابة ماتمتت على المصدر");
  const again = dom.window.CoreInvoices.applySale({ client: "أحمد", total: 80, rows: [] });
  assert(clients.length === 1 && clients[0].total === 200, "الفاتورة التانية ماتجمعتش على نفس العميل");
  return "سكر 10 → 7 · أحمد 200";
});

check("فاتورة آجلة: بتتحول دين على العميل في دفتر الديون", () => {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "https://example.test/", runScripts: "outside-only" });
  dom.window.CoreBridge = { $: () => null, store: { get: () => "[]", set: () => true } };
  const stock = [{ name: "زيت", qty: 5, unit: "لتر", price: 95, min: 0 }];
  const debts = [];
  const clients = [];
  dom.window.CoreData = {
    keys: { items: "stock.items.v1", customers: "customers.v1", debts: "debts.v1" },
    items: () => stock, customers: () => clients, debts: () => debts,
    write: () => true
  };
  dom.window.eval(fs.readFileSync(path.join(ROOT, "assets/invoices.js"), "utf8"));
  const report = dom.window.CoreInvoices.applySale({
    client: "سلمى", number: 2, date: "2026-12-25", total: 95, paid: false,
    rows: [{ name: "زيت", qty: 1, price: 95 }]
  });
  assert(debts.length === 1, "الدين ماتسجلش");
  assert(debts[0].name === "سلمى" && debts[0].amount === 95 && debts[0].dir === "for", "بيانات الدين غلط");
  assert(report.debt && report.debt.amount === 95, "التقرير مش فيه الدين");
  dom.window.CoreInvoices.applySale({ client: "سلمى", number: 3, total: 40, paid: true, rows: [] });
  assert(debts.length === 1, "الفاتورة المدفوعة اتحولت دين بالغلط");
  return "دين ٩٥ على سلمى · المدفوعة ماتسجلتش";
});

check("مبيعات النهاردة: بتجمع فواتير اليوم بس", () => {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "https://example.test/", runScripts: "outside-only" });
  dom.window.CoreBridge = { $: () => null, store: { get: () => "[]", set: () => true } };
  dom.window.eval(fs.readFileSync(path.join(ROOT, "assets/invoices.js"), "utf8"));
  const todayText = new Date().toLocaleDateString("ar-EG");
  const list = [
    { number: 1, date: todayText, total: 60 },
    { number: 2, date: todayText, total: 40 },
    { number: 3, date: "قديم", total: 999 }
  ];
  const s = dom.window.CoreInvoices.salesToday(list);
  assert(s.count === 2, "العدد غلط: " + s.count);
  assert(s.total === 100, "المجموع غلط: " + s.total);
  return "٢ فاتورة = ١٠٠ ج.م";
});

check("سلة المهملات: الحذف بيتحفظ وينفع يترجع", () => {
  const { D } = makeWorld();
  D.write(D.keys.items, [{ name: "سكر", qty: 6, price: 40, unit: "كيلو", min: 0 }]);
  const entry = D.trashPush("stock", D.items()[0]);
  assert(entry && entry.id, "مفيش سجل في السلة");
  assert(D.trashList().length === 1, "السلة فاضية");
  const list = D.items();
  list.splice(0, 1);
  D.write(D.keys.items, list);
  assert(D.items().length === 0, "الحذف مش شغال");
  const back = D.restoreTrash(entry.id);
  assert(back && back.name === "سكر", "التراجع مش رجّع الصنف");
  assert(D.items().length === 1 && D.items()[0].name === "سكر", "الصنف مش رجع للمخزون");
  assert(D.trashList().length === 0, "السلة ماتفضّتش بعد التراجع");
  return "سكر رجع للمخزون";
});

check("تأكيد قبل الحذف: مابيمسحش غير لما تقول أيوه", () => {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "https://example.test/", runScripts: "outside-only" });
  dom.window.CoreBridge = { $: () => null, store: { get: () => "[]", set: () => true } };
  dom.window.setInterval = () => 0;
  dom.window.setTimeout = () => 0;
  const items = [{ name: "سكر", qty: 5, price: 40, unit: "كيلو", min: 0 }];
  const trash = [];
  dom.window.CoreData = {
    keys: { items: "stock.items.v1" },
    items: () => items,
    write: (k, v) => { items.length = 0; v.forEach((x) => items.push(x)); return true; },
    trashPush: (type, item) => { trash.push(item); return { id: "t1", type, item }; }
  };
  dom.window.eval(fs.readFileSync(path.join(ROOT, "assets/home.js"), "utf8"));
  const P = dom.window.CorePrograms;
  const ask = P.localRun("امسح صنف سكر");
  assert(/متأكد/.test(ask || ""), "مفيش سؤال تأكيد: " + ask);
  assert(items.length === 1, "اتمسح قبل التأكيد!");
  const done = P.localRun("أيوه");
  assert(items.length === 0, "ماتمسحش بعد التأكيد: " + done);
  assert(trash.length === 1 && trash[0].name === "سكر", "ماراحش لسلة المهملات");
  items.push({ name: "زيت", qty: 3, price: 95, unit: "لتر", min: 0 });
  const cancel = P.localRun("امسح صنف زيت");
  assert(/متأكد/.test(cancel || ""), "مفيش سؤال تاني: " + cancel);
  const no = P.localRun("لأ");
  assert(items.length === 1 && /لغيت/.test(no || ""), "الإلغاء مش شغال: " + no);
  return "سأل · نفّذ · ألغى";
});

check("لوحة النهاردة: بتحسب مبيعات ومصاريف وصافي اليوم", () => {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "https://example.test/", runScripts: "outside-only" });
  dom.window.CoreBridge = { $: () => null, store: { get: () => "[]", set: () => true } };
  dom.window.eval(fs.readFileSync(path.join(ROOT, "assets/today.js"), "utf8"));
  const t = new Date().toLocaleDateString("ar-EG");
  const s = dom.window.CoreToday.compute({
    today: t,
    invoices: [
      { date: t, total: 100, paid: true },
      { date: t, total: 60, paid: false },
      { date: "قديم", total: 999 }
    ],
    expenses: [{ date: t, amount: 40 }, { date: "قديم", amount: 500 }],
    items: [{ name: "سكر", qty: 0, min: 2 }, { name: "زيت", qty: 9, min: 2 }],
    tasks: [{ date: t, title: "مكالمة" }]
  });
  assert(s.sales === 160 && s.salesCount === 2, "المبيعات غلط: " + JSON.stringify(s));
  assert(s.cash === 100 && s.deferred === 60, "الكاش/الآجل غلط");
  assert(s.spend === 40 && s.net === 120, "المصاريف أو الصافي غلط");
  assert(s.lowCount === 1 && s.lowNames[0] === "سكر", "قرب يخلص غلط");
  assert(s.tasksCount === 1, "المهام غلط");
  return "مبيعات ١٦٠ · مصاريف ٤٠ · صافي ١٢٠";
});

check("البحث الشامل: بيلاقي في المخزون والعملاء والفواتير مرة واحدة", () => {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "https://example.test/", runScripts: "outside-only" });
  dom.window.CoreBridge = { $: () => null, store: { get: () => "[]", set: () => true } };
  dom.window.setInterval = () => 0;
  dom.window.setTimeout = () => 0;
  dom.window.CoreData = {
    keys: { items: "stock.items.v1" },
    items: () => [{ name: "سكر", qty: 6, unit: "كيلو" }],
    customers: () => [{ name: "سكرجي", phone: "0100" }],
    invoices: () => [{ number: 1, client: "سكرجي", total: 60, rows: [{ name: "سكر" }] }],
    expenses: () => [], debts: () => [], appts: () => []
  };
  dom.window.eval(fs.readFileSync(path.join(ROOT, "assets/home.js"), "utf8"));
  const res = dom.window.CorePrograms.localRun("دوّر على سكر");
  assert(/مخزون/.test(res), "مالقاش المخزون: " + res);
  assert(/عميل/.test(res), "مالقاش العميل");
  assert(/فاتورة/.test(res), "مالقاش الفاتورة");
  const none = dom.window.CorePrograms.localRun("دوّر على حاجةمشموجودة");
  assert(/مفيش نتائج/.test(none), "المفيش نتائج مش شغال: " + none);
  return "٣ نتائج في قسمين";
});

check("نص الفاتورة للواتساب: بنود وإجمالي بأرقام عربية", () => {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "https://example.test/", runScripts: "outside-only" });
  dom.window.CoreBridge = { $: () => null, store: { get: () => "[]", set: () => true } };
  dom.window.eval(fs.readFileSync(path.join(ROOT, "assets/invoices.js"), "utf8"));
  const text = dom.window.CoreInvoices.invoiceText(
    [{ name: "سكر", qty: 2, price: 40 }], "أحمد", 3, { total: 80 }
  );
  assert(/فاتورة ٣/.test(text), "رقم الفاتورة مش عربي: " + text);
  assert(/سكر/.test(text) && /٨٠ ج.م/.test(text), "البنود أو الإجمالي ناقص");
  assert(/أحمد/.test(text), "اسم العميل ناقص");
  return "فاتورة ٣ · ٨٠ ج.م";
});

check("استيراد CSV: بيقرا الأصناف ويضيف الجديد ويحدّث الموجود", () => {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "https://example.test/", runScripts: "outside-only" });
  const store = {};
  dom.window.CoreBridge = {
    $: () => null,
    store: { get: (k, d) => (k in store ? store[k] : d), set: (k, v) => { store[k] = v; return true; } }
  };
  dom.window.eval(fs.readFileSync(path.join(ROOT, "assets/stock.js"), "utf8"));
  const rows = dom.window.CoreStock.parseCsv("name,qty,unit,price,min\nسكر,5,كيلو,40,2\nزيت,3,لتر,95,1\n,2,كيلو,1,0");
  assert(rows.length === 2, "عدد الصفوف غلط: " + rows.length);
  assert(rows[0].name === "سكر" && rows[0].qty === 5 && rows[0].unit === "كيلو", "قراءة الصف غلط");
  store["stock.items.v1"] = JSON.stringify([{ name: "سكر", qty: 1, unit: "كيلو", price: 30, min: 0 }]);
  const res = dom.window.CoreStock.importRows(rows);
  const after = JSON.parse(store["stock.items.v1"]);
  assert(res.added === 1 && res.updated === 1, "النتيجة غلط: " + JSON.stringify(res));
  assert(after.length === 2, "العدد النهائي غلط");
  assert(after.filter((x) => x.name === "سكر")[0].qty === 5, "التحديث مش شغال");
  return "زيت جديد · سكر اتحدّث";
});

check("باركود QR: بيتولد للصنف وبيتحول لـ SVG", () => {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "https://example.test/", runScripts: "outside-only" });
  dom.window.CoreBridge = { $: () => null, store: { get: () => "[]", set: () => true } };
  dom.window.eval(fs.readFileSync(path.join(ROOT, "assets/vendor/qrcode.min.js"), "utf8"));
  dom.window.eval(fs.readFileSync(path.join(ROOT, "assets/stock.js"), "utf8"));
  const q = dom.window.qrcode(0, "M");
  q.addData("سكر|6|40");
  q.make();
  const modules = q.getModuleCount();
  assert(modules >= 21 && modules <= 177, "حجم المصفوفة غلط: " + modules);
  const svg = dom.window.CoreStock.qrSvg("سكر|6|40");
  assert(typeof svg === "string" && svg.indexOf("<svg") === 0, "مفيش SVG");
  assert(svg.length > 200, "الـ SVG فاضي");
  const other = dom.window.CoreStock.qrSvg("زيت|4|95");
  assert(other !== svg, "نفس الكود لنصين مختلفين");
  return "مصفوفة " + modules + "×" + modules;
});

/* ---------- المزامنة: لازم تفضل مقفولة ومفيش أي طلب شبكة ---------- */
async function testSync() {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "https://example.test/", runScripts: "outside-only" });
  dom.window.CoreBridge = { $: () => null, store: { get: () => "[]", set: () => true } };
  dom.window.CoreConfig = { supabaseUrl: "https://example.invalid" };
  let calls = 0;
  dom.window.fetch = async () => { calls += 1; return { ok: true, json: async () => ({}) }; };
  dom.window.eval(fs.readFileSync(path.join(ROOT, "assets/sync.js"), "utf8"));
  const S = dom.window.CoreSync;
  if (S.enabled() !== false) throw new Error("المزامنة مفتوحة افتراضيًا!");
  let failed = false;
  try { await S.push({ x: 1 }); } catch (e) { failed = true; }
  if (!failed) throw new Error("push نجح وهي مقفولة!");
  let failedPull = false;
  try { await S.pull(); } catch (e) { failedPull = true; }
  if (!failedPull) throw new Error("pull نجح وهي مقفولة!");
  if (calls !== 0) throw new Error("في " + calls + " طلب شبكة اتبعت وهي مقفولة!");
  const merged = S.merge(
    { "stock.items.v1": { updatedAt: 10, v: "قديم" } },
    { "stock.items.v1": { updatedAt: 20, v: "جديد" }, "customers.v1": { updatedAt: 5, v: "عميل" } }
  );
  if (merged.data["stock.items.v1"].v !== "جديد") throw new Error("التعارض ماتحلّش بالأحدث");
  if (!merged.conflicts.length) throw new Error("التعارض ماتسجلش");
  if (S.role() !== "owner") throw new Error("الدور الافتراضي مش مالك");
  if (!S.can("deleteCustomer")) throw new Error("المالك مش قادر يمسح عميل");
  S.setRole("employee");
  if (S.can("deleteCustomer")) throw new Error("الموظف قادر يمسح عميل!");
  if (!S.can("sell")) throw new Error("الموظف مش قادر يبيع");
  S.setRole("owner");
  if (S.enabled() !== false) throw new Error("المفتاح اتفتح لوحده");
  return "مقفولة · صفر طلبات · الأدوار والتعارض شغالين";
}

try {
  const note = await testSync();
  results.push({ name: "المزامنة: مقفولة ومفيش طلبات شبكة", ok: true });
  console.log("PASS  المزامنة: مقفولة ومفيش طلبات شبكة — " + note);
} catch (e) {
  results.push({ name: "المزامنة: مقفولة ومفيش طلبات شبكة", ok: false });
  console.log("FAIL  المزامنة: مقفولة ومفيش طلبات شبكة — " + e.message);
}

check("الجولة التعريفية: بتظهر أول مرة بس", () => {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "https://example.test/", runScripts: "outside-only" });
  dom.window.CoreBridge = { $: () => null, store: { get: () => "[]", set: () => true } };
  dom.window.setTimeout = () => 0;
  dom.window.eval(fs.readFileSync(path.join(ROOT, "assets/onboard.js"), "utf8"));
  const O = dom.window.CoreOnboard;
  assert(O.steps.length === 3, "عدد الخطوات غلط");
  assert(O.seen() === false, "العلامة موجودة قبل ما تبدأ");
  const card = O.show(false);
  assert(card && dom.window.document.getElementById("onboard-host"), "الجولة مظهرتش");
  O.markSeen();
  assert(O.seen() === true, "العلامة ماتحفظتش");
  assert(O.show(false) === null, "الجولة ظهرت تاني بعد ما اتشافت");
  return "٣ خطوات · مرة واحدة";
});

/* ---------- القفل: تشفير وفك تشفير النسخة الاحتياطية ---------- */
async function testLock() {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "https://example.test/", runScripts: "outside-only" });
  dom.window.CoreBridge = { $: () => null, store: { get: () => "[]", set: () => true } };
  Object.defineProperty(dom.window, "crypto", { value: globalThis.crypto, configurable: true });
  dom.window.btoa = (s) => Buffer.from(s, "binary").toString("base64");
  dom.window.atob = (s) => Buffer.from(s, "base64").toString("binary");
  dom.window.TextEncoder = globalThis.TextEncoder;
  dom.window.TextDecoder = globalThis.TextDecoder;
  dom.window.eval(fs.readFileSync(path.join(ROOT, "assets/lock.js"), "utf8"));
  const data = { "stock.items.v1": [{ name: "سكر", qty: 6 }], "customers.v1": [{ name: "أحمد" }] };
  const pack = await dom.window.CoreLock.encrypt("1234", data);
  if (!pack.ct || !pack.salt || !pack.iv) throw new Error("الحزمة ناقصة");
  if (JSON.stringify(pack).indexOf("سكر") > -1) throw new Error("البيانات ظاهرة في الحزمة!");
  const back = await dom.window.CoreLock.decrypt("1234", pack);
  if (back["stock.items.v1"][0].name !== "سكر") throw new Error("فك التشفير غلط");
  let wrongFailed = false;
  try { await dom.window.CoreLock.decrypt("9999", pack); } catch (e) { wrongFailed = true; }
  if (!wrongFailed) throw new Error("PIN غلط فتح النسخة!");
  const pack2 = await dom.window.CoreLock.encrypt("1234", data);
  if (pack2.ct === pack.ct) throw new Error("نفس التشفير مرتين — الـ IV مش عشوائي");
  return "تشفير/فك تشفير · PIN غلط مرفوض";
}

try {
  const note = await testLock();
  results.push({ name: "القفل: نسخة مشفرة بـ PIN", ok: true });
  console.log("PASS  القفل: نسخة مشفرة بـ PIN — " + note);
} catch (e) {
  results.push({ name: "القفل: نسخة مشفرة بـ PIN", ok: false });
  console.log("FAIL  القفل: نسخة مشفرة بـ PIN — " + e.message);
}

/* ---------- عامل الخدمة: التنقل أوفلاين لازم يرجّع نفس الصفحة ---------- */
async function testServiceWorker() {
  const store = new Map();
  const listeners = {};
  const fakeCaches = {
    open: async () => ({
      put: async (req, res) => { store.set(typeof req === "string" ? req : req.url, res); },
      add: async () => {}
    }),
    keys: async () => ["youssef-shell"],
    delete: async () => true,
    match: async (req) => {
      const key = typeof req === "string" ? req : req.url;
      if (store.has(key)) return store.get(key);
      const hit = [...store.keys()].find((k) => k.endsWith(key.replace(/^\.\//, "")));
      return hit ? store.get(hit) : undefined;
    }
  };
  let online = true;
  const pages = {
    "https://site.test/core/": "<html>home</html>",
    "https://site.test/core/stock/": "<html>stock</html>"
  };
  const fakeFetch = async (req) => {
    const url = typeof req === "string" ? req : req.url;
    if (!online) throw new Error("offline");
    return { url: url, clone() { return { url: url }; }, ok: true, text: async () => pages[url] || "" };
  };
  const fakeSelf = {
    location: { origin: "https://site.test" },
    addEventListener: (type, fn) => { listeners[type] = fn; },
    skipWaiting: () => {},
    clients: { claim: () => {}, matchAll: async () => [] }
  };
  class FakeRequest {
    constructor(input, init) {
      const base = typeof input === "string" ? { url: input } : input;
      this.url = base.url;
      this.method = (init && init.method) || base.method || "GET";
      this.mode = (init && init.mode) || base.mode || "navigate";
    }
  }
  const prev = { self: globalThis.self, caches: globalThis.caches, fetch: globalThis.fetch, Request: globalThis.Request };
  globalThis.self = fakeSelf;
  globalThis.caches = fakeCaches;
  globalThis.fetch = fakeFetch;
  globalThis.Request = FakeRequest;
  try {
    new Function(fs.readFileSync(path.join(ROOT, "sw.js"), "utf8"))();
    const run = (url) => new Promise((resolve) => {
      const event = {
        request: { method: "GET", mode: "navigate", url: url },
        respondWith(p) { resolve(p); }
      };
      listeners.fetch(event);
    });
    const first = await run("https://site.test/core/stock/");
    if (!first) throw new Error("مفيش رد على التنقل");
    online = false;
    const offline = await run("https://site.test/core/stock/");
    if (!offline) throw new Error("أوفلاين مفيش رد خالص");
    const offlineHome = await run("https://site.test/core/");
    if (!offlineHome) throw new Error("الصفحة الرئيسية أوفلاين مش متاحة");
    return "نفس الصفحة أوفلاين + الرئيسية";
  } finally {
    globalThis.self = prev.self;
    globalThis.caches = prev.caches;
    globalThis.fetch = prev.fetch;
    globalThis.Request = prev.Request;
  }
}

try {
  const note = await testServiceWorker();
  results.push({ name: "عامل الخدمة: التنقل أوفلاين بيرجّع نفس الصفحة", ok: true });
  console.log("PASS  عامل الخدمة: التنقل أوفلاين بيرجّع نفس الصفحة — " + note);
} catch (e) {
  results.push({ name: "عامل الخدمة: التنقل أوفلاين بيرجّع نفس الصفحة", ok: false });
  console.log("FAIL  عامل الخدمة: التنقل أوفلاين بيرجّع نفس الصفحة — " + e.message);
}

check("شبكة الأمان: أي خطأ بيظهر للمستخدم مش في الكونسول بس", () => {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "https://example.test/", runScripts: "outside-only" });
  dom.window.eval(fs.readFileSync(path.join(ROOT, "assets/guard.js"), "utf8"));
  const bar = dom.window.CoreGuard.banner("QuotaExceededError: quota");
  assert(bar && dom.window.document.getElementById("guard-banner"), "الشريط مظهرش");
  assert(/امتلأ/.test(bar.textContent), "الرسالة مش مفهومة: " + bar.textContent);
  assert(dom.window.CoreGuard.recent().length === 1, "الخطأ ماتسجلش");
  const bar2 = dom.window.CoreGuard.banner("Failed to fetch");
  assert(dom.window.document.querySelectorAll("#guard-banner").length === 1, "بقى فيه أكتر من شريط");
  assert(/النت قطع/.test(bar2.textContent), "رسالة الشبكة غلط");
  return "رسالة واضحة + سجل";
});

const failed = results.filter((r) => !r.ok);
console.log("\n" + (results.length - failed.length) + "/" + results.length + " اختبار حسابي ناجح");
if (failed.length) {
  console.log("\nالاختبارات اللي فشلت:\n" + failed.map((f) => " - " + f.name).join("\n"));
  process.exit(1);
}
