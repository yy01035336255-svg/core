/* الأتمتة — الدفعة التانية من الأدوات المحلية
   ------------------------------------------------------------
   نفس قواعد الدفعة الأولى: شغالة على الجهاز، مفيش شبكة ولا مفتاح.
   المجموعات: مخزن المنصة (مخزون/فواتير/عملاء/مصاريف) · نصوص أعمق ·
   تواريخ أعمق · تحقق وتحويل · قوايم.
   ============================================================ */
import { ok, fail, get, toText } from '../_util.js';

var NODES = [];

function tool(id, name, description, fields, run) {
  NODES.push({
    id: id, group: 'أدوات', name: name, icon: '', color: '#334155',
    description: description, inputs: 1,
    outputs: [{ id: 'main', label: 'الناتج' }],
    fields: fields || [],
    async execute(ctx) {
      try { return await run((ctx && ctx.params) || {}, ctx || {}); }
      catch (error) { return fail((error && error.message) || 'الأداة وقعت'); }
    }
  });
}

function num(value) {
  var text = String(value == null ? '' : value)
    .replace(/[٠-٩]/g, function (d) { return String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)); })
    .replace(/[۰-۹]/g, function (d) { return String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)); })
    .replace(/[,\u066C]/g, '').trim();
  var n = parseFloat(text);
  return isFinite(n) ? n : 0;
}
function round2(n) { return Math.round((Number(n) || 0) * 100) / 100; }
function money(n) {
  var v = round2(n);
  try { return v.toLocaleString('ar-EG-u-nu-latn', { maximumFractionDigits: 2 }); }
  catch (error) { return String(v); }
}
function todayISO() {
  var d = new Date();
  return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
}
/* مخزن الذاكرة: بديل لما مفيش localStorage (زي الفحص في نود) */
var MEM = {};
function hasStore() { return typeof localStorage !== 'undefined' && localStorage; }
function readList(key) {
  try {
    var raw = hasStore() ? localStorage.getItem(key) : (MEM[key] || '');
    var parsed = JSON.parse(raw || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch (error) { return []; }
}
function writeList(key, list, max) {
  var text = JSON.stringify(list.slice(0, max || 500));
  try {
    if (hasStore()) { localStorage.setItem(key, text); return true; }
    MEM[key] = text; return true;
  } catch (error) { return false; }
}
function parseDate(value) {
  var text = String(value || '').trim();
  if (!text) return new Date();
  var iso = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(text);
  if (iso) return new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
  var dmy = /^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})/.exec(text);
  if (dmy) return new Date(Number(dmy[3]), Number(dmy[2]) - 1, Number(dmy[1]));
  var parsed = new Date(text);
  return isNaN(parsed.getTime()) ? null : parsed;
}
function isoOf(d) {
  return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
}
var AR_DAYS = ['الأحد', 'الاتنين', 'التلات', 'الأربع', 'الخميس', 'الجمعة', 'السبت'];
var AR_MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
function lines(text) {
  return String(text || '').split(/\r?\n/).map(function (s) { return s.trim(); }).filter(Boolean);
}

/* ============================================================
   مخزن المنصة — نفس مفاتيح الشاشات
   ============================================================ */

var STOCK = 'stock.items.v1', INV = 'invoices.v1', CUST = 'customers.v1', EXP = 'expenses.v1';

tool('store-stock-add', 'مخزن: ضيف صنف', 'بيضيف صنف للمخزن أو بيزوّد كمية صنف موجود.',
  [{ key: 'name', label: 'الصنف', type: 'text', required: true, default: 'سكر' },
   { key: 'qty', label: 'الكمية', type: 'number', required: true, default: 10 },
   { key: 'unit', label: 'الوحدة', type: 'text', required: false, default: 'كيس' },
   { key: 'min', label: 'حد التنبيه', type: 'number', required: false, default: 3 }],
  function (p) {
    var name = String(p.name || '').trim();
    if (!name) return fail('محتاج اسم الصنف');
    var list = readList(STOCK);
    var found = list.filter(function (it) { return String(it.name) === name; })[0];
    if (found) { found.qty = num(found.qty) + num(p.qty); writeList(STOCK, list); return ok({ text: '«' + name + '» بقت ' + money(found.qty), item: found }); }
    var item = { name: name, qty: num(p.qty), unit: String(p.unit || ''), min: num(p.min) };
    list.unshift(item); writeList(STOCK, list);
    return ok({ text: 'اتضاف «' + name + '» بكمية ' + money(item.qty), item: item });
  });

tool('store-stock-set', 'مخزن: عدّل كمية', 'بيحط كمية جديدة لصنف موجود.',
  [{ key: 'name', label: 'الصنف', type: 'text', required: true, default: 'سكر' },
   { key: 'qty', label: 'الكمية', type: 'number', required: true, default: 25 }],
  function (p) {
    var list = readList(STOCK);
    var found = list.filter(function (it) { return String(it.name) === String(p.name || '').trim(); })[0];
    if (!found) return fail('مفيش صنف بالاسم ده');
    found.qty = num(p.qty); writeList(STOCK, list);
    return ok({ text: 'كمية «' + found.name + '» بقت ' + money(found.qty), item: found });
  });

tool('store-stock-low', 'مخزن: اللي تحت الحد', 'بيطلع الأصناف اللي وصلت حد التنبيه.',
  [],
  function () {
    var low = readList(STOCK).filter(function (it) { return num(it.qty) <= num(it.min); });
    return ok({ items: low, count: low.length, text: low.length ? low.map(function (i) { return i.name + ' (' + money(i.qty) + ')'; }).join(' · ') : 'مفيش صنف تحت الحد' });
  });

tool('store-stock-value', 'مخزن: قيمة البضاعة', 'بيحسب قيمة المخزون بأسعار الكتالوج.',
  [],
  function () {
    var prices = {};
    readList('catalog.items.v1').forEach(function (it) { prices[String(it.name)] = num(it.price); });
    var total = 0, missing = [];
    readList(STOCK).forEach(function (it) {
      var price = prices[String(it.name)];
      if (price) total += price * num(it.qty); else missing.push(String(it.name));
    });
    return ok({ total: round2(total), missing: missing, text: 'قيمة المخزون ' + money(total) + ' ج.م' + (missing.length ? ' · ' + missing.length + ' صنف من غير سعر' : '') });
  });

tool('store-stock-list', 'مخزن: اعرض الأصناف', 'قايمة أصناف المخزن بكمياتها.',
  [],
  function () {
    var list = readList(STOCK);
    if (!list.length) return fail('المخزن فاضي');
    return ok({ items: list, count: list.length, text: list.slice(0, 40).map(function (it) { return it.name + ': ' + money(it.qty); }).join(' · ') });
  });

tool('store-invoice-create', 'فواتير: اعمل فاتورة', 'بتعمل فاتورة من بنود وتحفظها في سجل الفواتير.',
  [{ key: 'client', label: 'العميل', type: 'text', required: false, default: '' },
   { key: 'items', label: 'البنود', type: 'code', required: true, default: 'سكر:2:30\nشاي:1:45' },
   { key: 'discount', label: 'خصم %', type: 'number', required: false, default: 0 },
   { key: 'tax', label: 'ضريبة %', type: 'number', required: false, default: 0 }],
  function (p) {
    var rows = lines(p.items).map(function (line) {
      var parts = line.split(/[:،,]/);
      var name = String(parts[0] || '').trim();
      if (!name) return null;
      return { name: name, qty: parts.length > 1 ? num(parts[1]) : 1, price: parts.length > 2 ? num(parts[2]) : 0 };
    }).filter(Boolean);
    if (!rows.length) return fail('محتاج بنود بصيغة الاسم:الكمية:السعر');
    var subtotal = rows.reduce(function (s, r) { return s + r.qty * r.price; }, 0);
    var discount = subtotal * (Math.min(Math.max(num(p.discount), 0), 100) / 100);
    var after = subtotal - discount;
    var tax = after * (Math.min(Math.max(num(p.tax), 0), 100) / 100);
    var saved = readList(INV);
    var next = saved.reduce(function (m, it) { return Math.max(m, num(it.number)); }, 0) + 1;
    var rec = { id: 'inv' + Date.now(), number: next, client: String(p.client || ''), date: todayISO(), rows: rows,
      subtotal: round2(subtotal), discount: round2(discount), tax: round2(tax), total: round2(after + tax), paid: true };
    saved.unshift(rec); writeList(INV, saved, 80);
    return ok({ invoice: rec, text: 'فاتورة ' + next + ' اتحفظت بإجمالي ' + money(rec.total) + ' ج.م' });
  });

tool('store-invoice-list', 'فواتير: اعرض السجل', 'آخر الفواتير المحفوظة.',
  [],
  function () {
    var list = readList(INV);
    if (!list.length) return fail('مفيش فواتير محفوظة');
    return ok({ items: list, count: list.length, text: list.slice(0, 15).map(function (it) { return '#' + it.number + ' ' + (it.client || 'من غير اسم') + ' ' + money(it.total); }).join(' · ') });
  });

tool('store-sales-today', 'فواتير: مبيعات النهاردة', 'عدد ومجموع فواتير النهاردة.',
  [],
  function () {
    var today = todayISO();
    var rows = readList(INV).filter(function (it) { return String(it.date || '') === today; });
    var total = rows.reduce(function (s, it) { return s + num(it.total); }, 0);
    return ok({ count: rows.length, total: round2(total), text: rows.length ? money(total) + ' ج.م في ' + rows.length + ' فاتورة' : 'لسه مفيش فواتير النهاردة' });
  });

tool('store-invoice-text', 'فواتير: نص الفاتورة', 'بيطلع نص فاتورة جاهز للنسخ أو الواتساب.',
  [{ key: 'number', label: 'رقم الفاتورة', type: 'text', required: false, default: '' }],
  function (p) {
    var list = readList(INV);
    var inv = p.number ? list.filter(function (it) { return String(it.number) === String(p.number); })[0] : list[0];
    if (!inv) return fail('مفيش فاتورة بالرقم ده');
    var out = ['فاتورة ' + inv.number + (inv.client ? ' — ' + inv.client : ''), 'التاريخ: ' + inv.date];
    (inv.rows || []).forEach(function (r) { out.push('• ' + r.name + ' — ' + r.qty + ' × ' + money(r.price) + ' = ' + money(r.qty * r.price)); });
    out.push('الإجمالي: ' + money(inv.total) + ' ج.م');
    return ok({ text: out.join('\n') });
  });

tool('store-customer-add', 'عملاء: ضيف عميل', 'بيضيف عميل للدفتر.',
  [{ key: 'name', label: 'الاسم', type: 'text', required: true, default: 'أحمد' },
   { key: 'phone', label: 'الرقم', type: 'text', required: false, default: '' },
   { key: 'note', label: 'ملاحظة', type: 'text', required: false, default: '' }],
  function (p) {
    var name = String(p.name || '').trim();
    if (!name) return fail('محتاج اسم العميل');
    var list = readList(CUST);
    var rec = { id: 'c' + Date.now(), name: name, phone: String(p.phone || ''), note: String(p.note || ''), added: Date.now() };
    list.unshift(rec); writeList(CUST, list);
    return ok({ customer: rec, text: 'اتضاف «' + name + '»' });
  });

tool('store-customer-find', 'عملاء: دوّر على عميل', 'بحث بالاسم أو الرقم.',
  [{ key: 'q', label: 'كلمة البحث', type: 'text', required: true, default: '' }],
  function (p) {
    var q = String(p.q || '').toLowerCase();
    var rows = readList(CUST).filter(function (it) {
      return String(it.name || '').toLowerCase().indexOf(q) > -1 || String(it.phone || '').indexOf(q) > -1;
    });
    return ok({ items: rows, count: rows.length, text: rows.length ? rows.map(function (r) { return r.name + (r.phone ? ' ' + r.phone : ''); }).join(' · ') : 'مفيش نتايج' });
  });

tool('store-customer-list', 'عملاء: اعرض الدفتر', 'كل العملاء المسجلين.',
  [],
  function () {
    var list = readList(CUST);
    if (!list.length) return fail('دفتر العملاء فاضي');
    return ok({ items: list, count: list.length, text: list.slice(0, 30).map(function (c) { return c.name; }).join(' · ') });
  });

tool('store-expense-add', 'مصاريف: ضيف مصروف', 'بيسجّل مصروف بمبلغ وملاحظة.',
  [{ key: 'amount', label: 'المبلغ', type: 'number', required: true, default: 100 },
   { key: 'note', label: 'الملاحظة', type: 'text', required: false, default: '' },
   { key: 'date', label: 'التاريخ', type: 'text', required: false, default: '' }],
  function (p) {
    var amount = num(p.amount);
    if (!amount) return fail('محتاج المبلغ');
    var list = readList(EXP);
    var rec = { id: 'e' + Date.now(), amount: amount, note: String(p.note || ''), date: String(p.date || todayISO()) };
    list.push(rec); writeList(EXP, list);
    return ok({ expense: rec, text: 'اتسجل مصروف ' + money(amount) + ' ج.م' });
  });

tool('store-expense-totals', 'مصاريف: الإجماليات', 'مصروف النهاردة والشهر.',
  [],
  function () {
    var rows = readList(EXP);
    var today = todayISO(), month = today.slice(0, 7);
    var day = rows.filter(function (it) { return String(it.date || '').slice(0, 10) === today; }).reduce(function (s, it) { return s + num(it.amount); }, 0);
    var mon = rows.filter(function (it) { return String(it.date || '').slice(0, 7) === month; }).reduce(function (s, it) { return s + num(it.amount); }, 0);
    return ok({ today: round2(day), month: round2(mon), text: 'النهاردة ' + money(day) + ' · الشهر ' + money(mon) });
  });

tool('store-summary', 'ملخص المنصة', 'ملخص واحد: مبيعات، مصاريف، مخزون ناقص، عملاء.',
  [],
  function () {
    var today = todayISO();
    var sales = readList(INV).filter(function (it) { return String(it.date || '') === today; }).reduce(function (s, it) { return s + num(it.total); }, 0);
    var exp = readList(EXP).filter(function (it) { return String(it.date || '').slice(0, 10) === today; }).reduce(function (s, it) { return s + num(it.amount); }, 0);
    var low = readList(STOCK).filter(function (it) { return num(it.qty) <= num(it.min); }).length;
    var cust = readList(CUST).length;
    return ok({ sales: round2(sales), expenses: round2(exp), low: low, customers: cust,
      text: 'مبيعات ' + money(sales) + ' · مصاريف ' + money(exp) + ' · صافي ' + money(sales - exp) + ' · مخزون ناقص ' + low + ' · عملاء ' + cust });
  });

/* ============================================================
   نصوص أعمق
   ============================================================ */

tool('text-strip-html', 'شيل HTML', 'بيشيل الوسوم من نص HTML ويسيب الكلام.',
  [{ key: 'text', label: 'HTML', type: 'code', required: true, default: '<b>أهلا</b> بيك' }],
  function (p) {
    var out = String(p.text || '').replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
    return ok({ text: out });
  });

tool('text-wrap', 'تقسيم لأسطر', 'بيقسم نص طويل لأسطر بعرض معين.',
  [{ key: 'text', label: 'النص', type: 'code', required: true, default: '' },
   { key: 'width', label: 'عرض السطر', type: 'number', required: false, default: 60 }],
  function (p) {
    var words = String(p.text || '').split(/\s+/).filter(Boolean);
    var width = Math.max(10, Math.round(num(p.width) || 60));
    var out = [], line = '';
    words.forEach(function (w) {
      if ((line + ' ' + w).trim().length > width) { if (line) out.push(line); line = w; }
      else line = (line ? line + ' ' : '') + w;
    });
    if (line) out.push(line);
    return ok({ text: out.join('\n'), lines: out.length });
  });

tool('text-truncate-words', 'قص بكلمات', 'بيقص النص بعدد كلمات مش حروف.',
  [{ key: 'text', label: 'النص', type: 'code', required: true, default: '' },
   { key: 'words', label: 'عدد الكلمات', type: 'number', required: false, default: 20 }],
  function (p) {
    var list = String(p.text || '').split(/\s+/).filter(Boolean);
    var want = Math.max(1, Math.round(num(p.words) || 20));
    var out = list.slice(0, want).join(' ') + (list.length > want ? '…' : '');
    return ok({ text: out, words: Math.min(list.length, want) });
  });

tool('text-reverse', 'عكس نص', 'بيعكس ترتيب الحروف أو الأسطر.',
  [{ key: 'text', label: 'النص', type: 'code', required: true, default: 'أهلا' },
   { key: 'mode', label: 'النوع', type: 'select', required: false, default: 'chars',
     options: [{ value: 'chars', label: 'حروف' }, { value: 'lines', label: 'أسطر' }] }],
  function (p) {
    var text = String(p.text || '');
    var out = p.mode === 'lines' ? lines(text).reverse().join('\n') : Array.from(text).reverse().join('');
    return ok({ text: out });
  });

tool('text-pad', 'حشو نص', 'بيضيف حروف قبل أو بعد النص لطول معين.',
  [{ key: 'text', label: 'النص', type: 'text', required: true, default: '7' },
   { key: 'length', label: 'الطول', type: 'number', required: false, default: 4 },
   { key: 'fill', label: 'الحرف', type: 'text', required: false, default: '0' },
   { key: 'side', label: 'الناحية', type: 'select', required: false, default: 'start',
     options: [{ value: 'start', label: 'قبل' }, { value: 'end', label: 'بعد' }] }],
  function (p) {
    var text = String(p.text || ''), fill = String(p.fill || '0'), len = Math.max(0, Math.round(num(p.length)));
    while (text.length < len) text = p.side === 'end' ? text + fill : fill + text;
    return ok({ text: text });
  });

tool('text-split', 'تقسيم نص', 'بيقسم نص بفاصل لسطور.',
  [{ key: 'text', label: 'النص', type: 'code', required: true, default: 'أ,ب,ج' },
   { key: 'separator', label: 'الفاصل', type: 'text', required: false, default: ',' }],
  function (p) {
    var parts = String(p.text || '').split(String(p.separator || ',')).map(function (s) { return s.trim(); }).filter(Boolean);
    return ok({ items: parts, count: parts.length, text: parts.join('\n') });
  });

tool('text-join', 'لصق أسطر', 'بيحوّل الأسطر لسطر واحد بفاصل.',
  [{ key: 'text', label: 'الأسطر', type: 'code', required: true, default: 'أ\nب\nج' },
   { key: 'separator', label: 'الفاصل', type: 'text', required: false, default: ', ' }],
  function (p) {
    var out = lines(p.text).join(String(p.separator == null ? ', ' : p.separator));
    return ok({ text: out });
  });

tool('text-unique-lines', 'شيل الأسطر المكررة', 'بيشيل الأسطر المتكررة من نص.',
  [{ key: 'text', label: 'النص', type: 'code', required: true, default: 'أ\nب\nأ' }],
  function (p) {
    var seen = {}, out = [];
    lines(p.text).forEach(function (l) { if (!seen[l]) { seen[l] = 1; out.push(l); } });
    return ok({ text: out.join('\n'), count: out.length });
  });

tool('text-sort-lines', 'ترتيب أسطر', 'بيترتب الأسطر أبجديًا أو تنازليًا.',
  [{ key: 'text', label: 'النص', type: 'code', required: true, default: 'ج\nأ\nب' },
   { key: 'order', label: 'الاتجاه', type: 'select', required: false, default: 'asc',
     options: [{ value: 'asc', label: 'تصاعدي' }, { value: 'desc', label: 'تنازلي' }] }],
  function (p) {
    var out = lines(p.text).sort();
    if (p.order === 'desc') out.reverse();
    return ok({ text: out.join('\n'), count: out.length });
  });

tool('text-number-lines', 'ترقيم أسطر', 'بيحط رقم قبل كل سطر.',
  [{ key: 'text', label: 'النص', type: 'code', required: true, default: 'أ\nب' },
   { key: 'start', label: 'يبدأ من', type: 'number', required: false, default: 1 }],
  function (p) {
    var start = Math.round(num(p.start) || 1);
    var out = lines(p.text).map(function (l, i) { return (start + i) + '. ' + l; });
    return ok({ text: out.join('\n'), count: out.length });
  });

tool('text-hashtags', 'هاشتاجات', 'بيطلع الهاشتاجات من نص.',
  [{ key: 'text', label: 'النص', type: 'code', required: true, default: '#عرض #تخفيضات' }],
  function (p) {
    var found = String(p.text || '').match(/#[^\s#]+/g) || [];
    return ok({ items: found, count: found.length, text: found.join(' ') || 'مفيش هاشتاجات' });
  });

tool('text-mentions', 'منشن', 'بيطلع المنشن (@) من نص.',
  [{ key: 'text', label: 'النص', type: 'code', required: true, default: '@ahmed مرحبا' }],
  function (p) {
    var found = String(p.text || '').match(/@[\w\u0621-\u064A.]+/g) || [];
    return ok({ items: found, count: found.length, text: found.join(' ') || 'مفيش منشن' });
  });

tool('text-normalize-ar', 'توحيد الحروف العربية', 'بيوحّد الألف والتاء المربوطة والياء والهمزات.',
  [{ key: 'text', label: 'النص', type: 'text', required: true, default: 'إسمك إيه يا أحمد' }],
  function (p) {
    var out = String(p.text || '')
      .replace(/[إأآا]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
      .replace(/[ؤئ]/g, 'ء').replace(/[\u064B-\u0652\u0640]/g, '');
    return ok({ text: out });
  });

tool('text-word-freq', 'تكرار الكلمات', 'بيعد كل كلمة وبيطلع الأكثر تكرارًا.',
  [{ key: 'text', label: 'النص', type: 'code', required: true, default: 'سكر شاي سكر' },
   { key: 'top', label: 'أول كام', type: 'number', required: false, default: 10 }],
  function (p) {
    var words = String(p.text || '').toLowerCase().split(/[^\w\u0621-\u064A]+/).filter(function (w) { return w.length > 1; });
    var counts = {};
    words.forEach(function (w) { counts[w] = (counts[w] || 0) + 1; });
    var sorted = Object.keys(counts).map(function (w) { return { word: w, count: counts[w] }; })
      .sort(function (a, b) { return b.count - a.count; }).slice(0, Math.max(1, Math.round(num(p.top) || 10)));
    return ok({ items: sorted, text: sorted.map(function (s) { return s.word + ' (' + s.count + ')'; }).join(' · ') });
  });

tool('text-contains', 'فيه ولا لأ', 'بيقول النص فيه كلمة معينة ولا لأ، وبيعد التكرار.',
  [{ key: 'text', label: 'النص', type: 'code', required: true, default: 'أهلا بيك في المنصة' },
   { key: 'needle', label: 'الكلمة', type: 'text', required: true, default: 'المنصة' },
   { key: 'ignoreCase', label: 'تجاهل الحالة', type: 'boolean', required: false, default: true }],
  function (p) {
    var hay = String(p.text || ''), needle = String(p.needle || '');
    if (!needle) return fail('محتاج كلمة تبحث عنها');
    var flags = p.ignoreCase === false ? 'g' : 'gi';
    var hits = (hay.match(new RegExp(needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), flags)) || []).length;
    return ok({ found: hits > 0, count: hits, text: hits ? 'موجود ' + hits + ' مرة' : 'مش موجود' });
  });

tool('text-starts-ends', 'يبدأ/ينتهي بـ', 'بيتحقق من بداية أو نهاية النص.',
  [{ key: 'text', label: 'النص', type: 'text', required: true, default: '' },
   { key: 'value', label: 'القيمة', type: 'text', required: true, default: '' },
   { key: 'mode', label: 'النوع', type: 'select', required: false, default: 'starts',
     options: [{ value: 'starts', label: 'يبدأ بـ' }, { value: 'ends', label: 'ينتهي بـ' }] }],
  function (p) {
    var text = String(p.text || ''), v = String(p.value || '');
    var res = p.mode === 'ends' ? text.endsWith(v) : text.startsWith(v);
    return ok({ result: res, text: res ? 'أيوه' : 'لأ' });
  });

tool('text-between', 'النص بين علامتين', 'بيطلع اللي بين علامتين من نص.',
  [{ key: 'text', label: 'النص', type: 'code', required: true, default: '[أحمد]' },
   { key: 'start', label: 'علامة البداية', type: 'text', required: true, default: '[' },
   { key: 'end', label: 'علامة النهاية', type: 'text', required: true, default: ']' }],
  function (p) {
    var text = String(p.text || '');
    var s = text.indexOf(String(p.start)), e = text.indexOf(String(p.end), s + 1);
    if (s === -1 || e === -1) return fail('العلامتين مش موجودين');
    return ok({ text: text.slice(s + String(p.start).length, e) });
  });

tool('text-quote', 'اقتباس نص', 'بيحط النص بين علامات اقتباس عربية.',
  [{ key: 'text', label: 'النص', type: 'code', required: true, default: 'كلام' }],
  function (p) { return ok({ text: '«' + String(p.text || '').trim() + '»' }); });

tool('text-bullets', 'تحويل لنقط', 'بيحوّل الأسطر لنقط مرقمة أو شرطات.',
  [{ key: 'text', label: 'الأسطر', type: 'code', required: true, default: 'أ\nب' },
   { key: 'mark', label: 'العلامة', type: 'select', required: false, default: 'dash',
     options: [{ value: 'dash', label: 'شرطة' }, { value: 'dot', label: 'نقطة' }, { value: 'num', label: 'أرقام' }] }],
  function (p) {
    var out = lines(p.text).map(function (l, i) {
      var mark = p.mark === 'dot' ? '•' : p.mark === 'num' ? (i + 1) + '.' : '-';
      return mark + ' ' + l;
    });
    return ok({ text: out.join('\n'), count: out.length });
  });

tool('text-camel-snake', 'صيغ الأسماء', 'بيحوّل الاسم لـ camelCase أو snake_case أو kebab.',
  [{ key: 'text', label: 'الاسم', type: 'text', required: true, default: 'total amount' },
   { key: 'mode', label: 'الصيغة', type: 'select', required: false, default: 'camel',
     options: [{ value: 'camel', label: 'camelCase' }, { value: 'snake', label: 'snake_case' }, { value: 'kebab', label: 'kebab-case' }] }],
  function (p) {
    var words = String(p.text || '').trim().split(/[\s_-]+/).filter(Boolean);
    var out;
    if (p.mode === 'snake') out = words.map(function (w) { return w.toLowerCase(); }).join('_');
    else if (p.mode === 'kebab') out = words.map(function (w) { return w.toLowerCase(); }).join('-');
    else out = words.map(function (w, i) { return i ? w.charAt(0).toUpperCase() + w.slice(1).toLowerCase() : w.toLowerCase(); }).join('');
    return ok({ text: out });
  });

/* ============================================================
   تواريخ أعمق
   ============================================================ */

tool('date-is-weekend', 'ويك إند؟', 'بيقول التاريخ واقع في ويك إند ولا لأ.',
  [{ key: 'date', label: 'التاريخ', type: 'text', required: false, default: '' }],
  function (p) {
    var d = parseDate(p.date) || new Date();
    var day = d.getDay();
    return ok({ weekend: day === 5 || day === 6, weekday: AR_DAYS[day], text: AR_DAYS[day] + (day === 5 || day === 6 ? ' — ويك إند' : ' — يوم شغل') });
  });

tool('date-eom', 'آخر الشهر', 'بيرجّع آخر يوم في شهر التاريخ.',
  [{ key: 'date', label: 'التاريخ', type: 'text', required: false, default: '' }],
  function (p) {
    var d = parseDate(p.date) || new Date();
    var last = new Date(d.getFullYear(), d.getMonth() + 1, 0);
    return ok({ date: isoOf(last), text: isoOf(last) + ' — ' + AR_DAYS[last.getDay()] });
  });

tool('date-quarter', 'ربع السنة', 'بيقول التاريخ في أنهي ربع سنة.',
  [{ key: 'date', label: 'التاريخ', type: 'text', required: false, default: '' }],
  function (p) {
    var d = parseDate(p.date) || new Date();
    var q = Math.floor(d.getMonth() / 3) + 1;
    return ok({ quarter: q, text: 'الربع ' + q + ' من ' + d.getFullYear() });
  });

tool('date-age', 'العمر', 'بيحسب العمر بالسنين والشهور من تاريخ الميلاد.',
  [{ key: 'birth', label: 'تاريخ الميلاد', type: 'text', required: true, default: '2000-01-01' }],
  function (p) {
    var b = parseDate(p.birth);
    if (!b) return fail('تاريخ الميلاد مش مفهوم');
    var now = new Date();
    var years = now.getFullYear() - b.getFullYear();
    var months = now.getMonth() - b.getMonth();
    if (now.getDate() < b.getDate()) months -= 1;
    if (months < 0) { years -= 1; months += 12; }
    return ok({ years: years, months: months, text: years + ' سنة و' + months + ' شهر' });
  });

tool('date-business-days', 'أيام شغل', 'بيحسب أيام الشغل بين تاريخين (من غير الجمعة والسبت).',
  [{ key: 'from', label: 'من', type: 'text', required: true, default: '2026-01-01' },
   { key: 'to', label: 'إلى', type: 'text', required: false, default: '' }],
  function (p) {
    var from = parseDate(p.from), to = parseDate(p.to) || new Date();
    if (!from) return fail('التاريخ الأول مش مفهوم');
    var count = 0, cur = new Date(from.getTime());
    var step = to >= from ? 1 : -1;
    while ((step > 0 && cur < to) || (step < 0 && cur > to)) {
      var day = cur.getDay();
      if (day !== 5 && day !== 6) count += 1;
      cur.setDate(cur.getDate() + step);
    }
    return ok({ days: count, text: count + ' يوم شغل' });
  });

tool('date-range', 'قايمة أيام', 'بيطلع كل الأيام بين تاريخين.',
  [{ key: 'from', label: 'من', type: 'text', required: true, default: '2026-01-01' },
   { key: 'to', label: 'إلى', type: 'text', required: true, default: '2026-01-07' },
   { key: 'skipWeekend', label: 'شيل الويك إند', type: 'boolean', required: false, default: false }],
  function (p) {
    var from = parseDate(p.from), to = parseDate(p.to);
    if (!from || !to) return fail('التواريخ مش مفهومة');
    var out = [], cur = new Date(from.getTime());
    while (cur <= to && out.length < 400) {
      var day = cur.getDay();
      if (!(p.skipWeekend && (day === 5 || day === 6))) out.push(isoOf(cur));
      cur.setDate(cur.getDate() + 1);
    }
    return ok({ items: out, count: out.length, text: out.length + ' يوم' });
  });

tool('date-month-name', 'اسم الشهر', 'بيطلع اسم الشهر بالعربي.',
  [{ key: 'date', label: 'التاريخ', type: 'text', required: false, default: '' }],
  function (p) {
    var d = parseDate(p.date) || new Date();
    return ok({ text: AR_MONTHS[d.getMonth()] + ' ' + d.getFullYear() });
  });

tool('date-week-number', 'رقم الأسبوع', 'بيرجّع رقم الأسبوع في السنة.',
  [{ key: 'date', label: 'التاريخ', type: 'text', required: false, default: '' }],
  function (p) {
    var d = parseDate(p.date) || new Date();
    var start = new Date(d.getFullYear(), 0, 1);
    var week = Math.ceil((((d - start) / 86400000) + start.getDay() + 1) / 7);
    return ok({ week: week, text: 'الأسبوع ' + week + ' من ' + d.getFullYear() });
  });

tool('date-compare', 'مقارنة تاريخين', 'بيقول أنهي تاريخ أقدم والفرق بينهم.',
  [{ key: 'a', label: 'التاريخ الأول', type: 'text', required: true, default: '2026-01-01' },
   { key: 'b', label: 'التاريخ الثاني', type: 'text', required: true, default: '2026-06-01' }],
  function (p) {
    var a = parseDate(p.a), b = parseDate(p.b);
    if (!a || !b) return fail('في تاريخ مش مفهوم');
    var diff = Math.round((b - a) / 86400000);
    return ok({ earlier: diff < 0 ? 'b' : diff > 0 ? 'a' : 'same', days: Math.abs(diff),
      text: diff === 0 ? 'نفس اليوم' : (diff > 0 ? 'الأول أقدم بـ' : 'التاني أقدم بـ') + Math.abs(diff) + ' يوم' });
  });

tool('date-parse', 'قراءة تاريخ', 'بيقرا أي صيغة تاريخ ويرجّعها ISO مع اليوم.',
  [{ key: 'text', label: 'التاريخ', type: 'text', required: true, default: '28/12/2026' }],
  function (p) {
    var d = parseDate(p.text);
    if (!d) return fail('مش قادر أفهم التاريخ ده');
    return ok({ iso: isoOf(d), weekday: AR_DAYS[d.getDay()], text: isoOf(d) + ' — ' + AR_DAYS[d.getDay()] });
  });

/* ============================================================
   تحقق وتحويل
   ============================================================ */

tool('check-luhn', 'تحقق كارت', 'بيتحقق من رقم كارت ببنك (Luhn) ويطلع النوع.',
  [{ key: 'value', label: 'الرقم', type: 'text', required: true, default: '4111111111111111' }],
  function (p) {
    var digits = String(p.value || '').replace(/\D/g, '');
    if (digits.length < 12) return fail('الرقم قصير');
    var sum = 0, alt = false;
    for (var i = digits.length - 1; i >= 0; i -= 1) {
      var n = Number(digits[i]);
      if (alt) { n *= 2; if (n > 9) n -= 9; }
      sum += n; alt = !alt;
    }
    var valid = sum % 10 === 0;
    var type = /^4/.test(digits) ? 'Visa' : /^5[1-5]/.test(digits) ? 'MasterCard' : /^3[47]/.test(digits) ? 'Amex' : /^6/.test(digits) ? 'Discover' : 'غير معروف';
    return ok({ valid: valid, type: type, text: valid ? 'رقم صحيح — ' + type : 'الرقم غلط' });
  });

tool('check-national-id', 'تحقق رقم قومي', 'بيتحقق من الرقم القومي المصري ويطلع تاريخ الميلاد.',
  [{ key: 'value', label: 'الرقم', type: 'text', required: true, default: '30001011234567' }],
  function (p) {
    var v = String(p.value || '').replace(/\D/g, '');
    if (v.length !== 14) return ok({ valid: false, text: 'الرقم القومي ١٤ رقم' });
    var century = v[0] === '2' ? 1900 : v[0] === '3' ? 2000 : 0;
    if (!century) return ok({ valid: false, text: 'أول رقم لازم يكون ٢ أو ٣' });
    var year = century + Number(v.slice(1, 3)), month = Number(v.slice(3, 5)), day = Number(v.slice(5, 7));
    var valid = month >= 1 && month <= 12 && day >= 1 && day <= 31;
    return ok({ valid: valid, birth: valid ? year + '-' + ('0' + month).slice(-2) + '-' + ('0' + day).slice(-2) : '',
      text: valid ? 'صحيح — الميلاد ' + year + '/' + month + '/' + day : 'التاريخ جوه الرقم غلط' });
  });

tool('check-ip', 'تحقق IP', 'بيتحقق من عنوان IPv4/IPv6.',
  [{ key: 'value', label: 'العنوان', type: 'text', required: true, default: '192.168.1.1' }],
  function (p) {
    var v = String(p.value || '').trim();
    var v4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(v);
    var valid4 = !!v4 && v4.slice(1).every(function (n) { return Number(n) <= 255; });
    var valid6 = /^[0-9a-fA-F:]{2,39}$/.test(v) && v.indexOf(':') > -1;
    var private4 = valid4 && (/^10\./.test(v) || /^192\.168\./.test(v) || /^172\.(1[6-9]|2\d|3[01])\./.test(v));
    return ok({ valid: valid4 || valid6, version: valid4 ? 4 : valid6 ? 6 : 0, private: !!private4,
      text: (valid4 || valid6) ? 'IPv' + (valid4 ? 4 : 6) + (private4 ? ' — داخلي' : '') : 'العنوان غلط' });
  });

tool('conv-bytes', 'حجم مقروء', 'بيحوّل عدد بايت لحجم مقروء.',
  [{ key: 'value', label: 'بالبايت', type: 'number', required: true, default: 1536000 }],
  function (p) {
    var n = num(p.value);
    var units = ['بايت', 'كيلو', 'ميجا', 'جيجا', 'تيرا'];
    var i = 0;
    while (n >= 1024 && i < units.length - 1) { n /= 1024; i += 1; }
    return ok({ text: round2(n) + ' ' + units[i], value: round2(n), unit: units[i] });
  });

tool('conv-roman', 'أرقام رومانية', 'بيحوّل رقم لروماني أو العكس.',
  [{ key: 'value', label: 'الرقم', type: 'text', required: true, default: '1994' },
   { key: 'mode', label: 'النوع', type: 'select', required: false, default: 'toRoman',
     options: [{ value: 'toRoman', label: 'لروماني' }, { value: 'fromRoman', label: 'من روماني' }] }],
  function (p) {
    var map = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
    if (p.mode === 'fromRoman') {
      var s = String(p.value || '').toUpperCase(), i = 0, total = 0;
      map.forEach(function (pair) {
        while (s.slice(i, i + pair[1].length) === pair[1]) { total += pair[0]; i += pair[1].length; }
      });
      return ok({ value: total, text: String(total) });
    }
    var n = Math.round(num(p.value));
    if (n < 1 || n > 3999) return fail('الرقم لازم بين ١ و٣٩٩٩');
    var out = '';
    map.forEach(function (pair) { while (n >= pair[0]) { out += pair[1]; n -= pair[0]; } });
    return ok({ text: out });
  });

tool('conv-html-entities', 'رموز HTML', 'بيحوّل الرموز الخاصة لـ HTML أو العكس.',
  [{ key: 'text', label: 'النص', type: 'code', required: true, default: 'أهلا & بيك' },
   { key: 'mode', label: 'النوع', type: 'select', required: false, default: 'encode',
     options: [{ value: 'encode', label: 'لـ HTML' }, { value: 'decode', label: 'من HTML' }] }],
  function (p) {
    var text = String(p.text || '');
    if (p.mode === 'decode') {
      return ok({ text: text.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&') });
    }
    return ok({ text: text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;') });
  });

tool('conv-ms-time', 'مدة مقروءة', 'بيحوّل مللي ثانية لمدة مفهومة.',
  [{ key: 'value', label: 'مللي ثانية', type: 'number', required: true, default: 3725000 }],
  function (p) {
    var ms = num(p.value);
    var s = Math.floor(ms / 1000), m = Math.floor(s / 60), h = Math.floor(m / 60);
    return ok({ hours: h, minutes: m % 60, seconds: s % 60, text: h + ' ساعة و' + (m % 60) + ' دقيقة و' + (s % 60) + ' ثانية' });
  });

tool('conv-temperature', 'تحويل حرارة', 'بيحوّل بين مئوي وفهرنهايت.',
  [{ key: 'value', label: 'القيمة', type: 'number', required: true, default: 30 },
   { key: 'from', label: 'من', type: 'select', required: false, default: 'c',
     options: [{ value: 'c', label: 'مئوي' }, { value: 'f', label: 'فهرنهايت' }] }],
  function (p) {
    var v = num(p.value);
    var out = p.from === 'f' ? (v - 32) * 5 / 9 : v * 9 / 5 + 32;
    return ok({ value: round2(out), text: round2(out) + (p.from === 'f' ? ' مئوي' : ' فهرنهايت') });
  });

/* ============================================================
   قوايم
   ============================================================ */

tool('list-flatten', 'تفريغ قايمة', 'بيحوّل قايمة جوه قوايم لقايمة واحدة.',
  [{ key: 'items', label: 'القوايم', type: 'code', required: true, default: '[["أ","ب"],["ج"]]' }],
  function (p) {
    var raw = p.items;
    if (typeof raw === 'string') {
      try { raw = JSON.parse(raw); } catch (error) { raw = String(raw).split(/\n/); }
    }
    if (!Array.isArray(raw)) return fail('محتاج قايمة');
    var out = [];
    raw.forEach(function (row) { if (Array.isArray(row)) row.forEach(function (x) { out.push(x); }); else out.push(row); });
    return ok({ items: out, count: out.length, text: out.join(' · ') });
  });

tool('list-group-by', 'تجميع قايمة', 'بيجمّع قايمة كائنات حسب حقل.',
  [{ key: 'items', label: 'القايمة', type: 'code', required: true, default: '[{"type":"أ","v":1},{"type":"ب","v":2},{"type":"أ","v":3}]' },
   { key: 'field', label: 'الحقل', type: 'text', required: true, default: 'type' }],
  function (p) {
    var rows = typeof p.items === 'string' ? JSON.parse(p.items) : p.items;
    if (!Array.isArray(rows)) return fail('محتاج قايمة كائنات');
    var groups = {};
    rows.forEach(function (r) {
      var key = toText(get(r, String(p.field || ''), 'غير محدد'));
      if (!groups[key]) groups[key] = [];
      groups[key].push(r);
    });
    var summary = Object.keys(groups).map(function (k) { return k + ' (' + groups[k].length + ')'; }).join(' · ');
    return ok({ groups: groups, text: summary });
  });

tool('list-unique-count', 'عدّاد التكرار', 'بيعد كل قيمة وكم مرة اتكررت.',
  [{ key: 'items', label: 'العناصر', type: 'code', required: true, default: 'أ\nب\nأ' }],
  function (p) {
    var list = Array.isArray(p.items) ? p.items : String(p.items || '').split(/\n|,/).map(function (s) { return s.trim(); }).filter(Boolean);
    var counts = {};
    list.forEach(function (v) { var k = toText(v); counts[k] = (counts[k] || 0) + 1; });
    return ok({ counts: counts, text: Object.keys(counts).map(function (k) { return k + ' ×' + counts[k]; }).join(' · ') });
  });

tool('list-zip', 'دمج قايمتين', 'بيزوّج عناصر قايمتين في صفوف.',
  [{ key: 'a', label: 'القايمة الأولى', type: 'code', required: true, default: 'أ\nب' },
   { key: 'b', label: 'القايمة التانية', type: 'code', required: true, default: '1\n2' }],
  function (p) {
    var A = String(p.a || '').split(/\n|,/).map(function (s) { return s.trim(); }).filter(Boolean);
    var B = String(p.b || '').split(/\n|,/).map(function (s) { return s.trim(); }).filter(Boolean);
    var out = [];
    for (var i = 0; i < Math.max(A.length, B.length); i += 1) out.push([A[i] === undefined ? '' : A[i], B[i] === undefined ? '' : B[i]]);
    return ok({ items: out, count: out.length, text: out.map(function (r) { return r.join(': '); }).join(' · ') });
  });

tool('list-intersect', 'المشترك', 'بيطلع العناصر المشتركة بين قايمتين.',
  [{ key: 'a', label: 'الأولى', type: 'code', required: true, default: 'أ\nب\nج' },
   { key: 'b', label: 'التانية', type: 'code', required: true, default: 'ب\nج\nد' }],
  function (p) {
    var A = String(p.a || '').split(/\n|,/).map(function (s) { return s.trim(); }).filter(Boolean);
    var B = String(p.b || '').split(/\n|,/).map(function (s) { return s.trim(); }).filter(Boolean);
    var out = A.filter(function (x) { return B.indexOf(x) > -1; });
    return ok({ items: out, count: out.length, text: out.join(' · ') || 'مفيش مشترك' });
  });

tool('list-diff', 'الفرق', 'بيطلع العناصر اللي في الأولى ومش في التانية.',
  [{ key: 'a', label: 'الأولى', type: 'code', required: true, default: 'أ\nب\nج' },
   { key: 'b', label: 'التانية', type: 'code', required: true, default: 'ب' }],
  function (p) {
    var A = String(p.a || '').split(/\n|,/).map(function (s) { return s.trim(); }).filter(Boolean);
    var B = String(p.b || '').split(/\n|,/).map(function (s) { return s.trim(); }).filter(Boolean);
    var out = A.filter(function (x) { return B.indexOf(x) === -1; });
    return ok({ items: out, count: out.length, text: out.join(' · ') || 'مفيش فرق' });
  });

tool('list-sum-field', 'مجموع حقل', 'بيجمع حقل رقمي من قايمة كائنات.',
  [{ key: 'items', label: 'القايمة', type: 'code', required: true, default: '[{"amount":100},{"amount":250}]' },
   { key: 'field', label: 'الحقل', type: 'text', required: true, default: 'amount' }],
  function (p) {
    var rows = typeof p.items === 'string' ? JSON.parse(p.items) : p.items;
    if (!Array.isArray(rows)) return fail('محتاج قايمة كائنات');
    var total = rows.reduce(function (s, r) { return s + num(get(r, String(p.field || ''), 0)); }, 0);
    return ok({ total: round2(total), count: rows.length, text: 'المجموع ' + money(total) + ' في ' + rows.length + ' صف' });
  });

tool('list-index', 'موضع عنصر', 'بيرجّع موضع عنصر في قايمة.',
  [{ key: 'items', label: 'القايمة', type: 'code', required: true, default: 'أ\nب\nج' },
   { key: 'value', label: 'العنصر', type: 'text', required: true, default: 'ب' }],
  function (p) {
    var list = String(p.items || '').split(/\n|,/).map(function (s) { return s.trim(); }).filter(Boolean);
    var i = list.indexOf(String(p.value || '').trim());
    return ok({ index: i, found: i > -1, text: i > -1 ? 'الموضع ' + (i + 1) : 'مش موجود' });
  });

export const EXTRA_NODES = NODES;
export default NODES;
