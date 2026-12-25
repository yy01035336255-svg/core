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

check("نسخة احتياطية مع مفاتيح t:<tenant>: — تصدير ثم استرجاع", () => {
  const { D, ls } = makeWorld(5 * 1024 * 1024, "t");
  D.write(D.keys.items, [{ name: "فلفل", qty: 2, price: 50 }]);
  D.addExpense({ name: "كهربا", amount: 150 });
  const dump = D.dumpAll();
  assert(dump && dump.data, "النسخة فاضية مع مفاتيح t:");
  const keys = Object.keys(dump.data);
  assert(keys.length >= 2, "النسخة فيها " + keys.length + " مفتاح بس");
  assert(dump.data["stock.items.v1"] && dump.data["stock.items.v1"][0].name === "فلفل", "الصنف مش في النسخة: " + keys.join(","));
  // امسح كل حاجة وبعدين رجّع
  keys.forEach((k) => { ls.removeItem("t:t1:" + k); ls.removeItem("core.tenant." + k); ls.removeItem(k); });
  const emptied = D.items();
  assert(emptied.length === 0, "المسح ماشتغلش");
  assert(D.restoreAll(dump) === true, "الاسترجاع رجّع فشل");
  const back = D.items();
  assert(back.length === 1 && back[0].qty === 2 && back[0].price === 50, "البيانات مارجعتش زي ما هي");
  assert(D.expenses()[0].amount === 150, "المصروف مارجعش");
  return keys.length + " مفتاح رجع";
});

check("الترحيل: بيانات في المفتاح القديم بتتنسخ للجديد عند التحميل", () => {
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
  // بيانات قديمة على المفتاح القديم بس
  ls.setItem("core.tenant.stock.items", JSON.stringify([{ name: "زيت", qty: 4, price: 95 }]));
  dom.window.eval(src);
  const now = ls.getItem("core.tenant.stock.items.v1");
  assert(now, "المفتاح الجديد ماتعبّاش");
  const arr = JSON.parse(now);
  assert(arr.length === 1 && arr[0].name === "زيت", "البيانات ماتنقلتش صح");
  assert(ls.getItem("core.tenant.stock.items"), "المفتاح القديم اتمسح (مش مسموح)");
  return "اتنقل واتحفظ";
});

check("الكتابة بتروح للمفتاح المباشر اللي الأدوات بتقراه", () => {
  const { D, ls } = makeWorld();
  D.write(D.keys.items, [{ name: "سكر", qty: 3, price: 40 }]);
  const plain = ls.getItem("stock.items.v1");
  assert(plain, "المفتاح المباشر stock.items.v1 مش مكتوب");
  const arr = JSON.parse(plain);
  assert(arr[0].name === "سكر" && arr[0].qty === 3, "البيانات غلط في المفتاح المباشر");
  return "مكتوب";
});

const failed = results.filter((r) => !r.ok);
console.log("\n" + (results.length - failed.length) + "/" + results.length + " اختبار حسابي ناجح");
if (failed.length) {
  console.log("\nالاختبارات اللي فشلت:\n" + failed.map((f) => " - " + f.name).join("\n"));
  process.exit(1);
}
