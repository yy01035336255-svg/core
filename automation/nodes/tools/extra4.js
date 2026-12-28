/* الأتمتة — الدفعة الخامسة (٥٠ أداة محلية)
   مالية · مخزون · رواتب · تسويق · نصوص عربية دقيقة. */
import { ok, fail } from '../_util.js';

var NODES = [];
function tool(id, name, description, fields, run) {
  NODES.push({
    id: id, group: 'أدوات', name: name, icon: '', color: '#334155',
    description: description, inputs: 1, outputs: [{ id: 'main', label: 'الناتج' }],
    fields: fields || [],
    async execute(ctx) {
      try { return await run((ctx && ctx.params) || {}, ctx || {}); }
      catch (error) { return fail((error && error.message) || 'الأداة وقعت'); }
    }
  });
}
function num(v) {
  var t = String(v == null ? '' : v).replace(/[٠-٩]/g, function (d) { return String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)); }).replace(/[,\u066C]/g, '').trim();
  var n = parseFloat(t);
  return isFinite(n) ? n : 0;
}
function r2(n) { return Math.round((Number(n) || 0) * 100) / 100; }
function money(n) {
  var v = r2(n);
  try { return v.toLocaleString('ar-EG-u-nu-latn', { maximumFractionDigits: 2 }); } catch (e) { return String(v); }
}

/* ============================================================
   مالية
   ============================================================ */

tool('fin-depreciation', 'إهلاك أصل', 'إهلاك بالقسط الثابت على عدد سنين.',
  [{ key: 'cost', label: 'تكلفة الأصل', type: 'number', required: true, default: 100000 },
   { key: 'salvage', label: 'قيمة الإنقاذ', type: 'number', required: false, default: 10000 },
   { key: 'years', label: 'عدد السنين', type: 'number', required: true, default: 5 }],
  function (p) {
    var years = Math.max(1, Math.round(num(p.years)));
    var yearly = (num(p.cost) - num(p.salvage)) / years;
    return ok({ yearly: r2(yearly), monthly: r2(yearly / 12), text: 'الإهلاك السنوي ' + money(yearly) + ' · الشهري ' + money(yearly / 12) });
  });

tool('fin-roi', 'عائد الاستثمار', 'نسبة الربح من التكلفة الكلية.',
  [{ key: 'gain', label: 'الربح', type: 'number', required: true, default: 30000 },
   { key: 'cost', label: 'التكلفة', type: 'number', required: true, default: 100000 }],
  function (p) {
    if (!num(p.cost)) return fail('التكلفة مينفعش تكون صفر');
    var roi = (num(p.gain) / num(p.cost)) * 100;
    return ok({ roi: r2(roi), text: 'العائد ' + money(roi) + '%' });
  });

tool('fin-payback', 'مدة استرداد', 'كام شهر ترجع التكلفة من الربح الشهري.',
  [{ key: 'cost', label: 'التكلفة', type: 'number', required: true, default: 50000 },
   { key: 'monthly', label: 'الربح الشهري', type: 'number', required: true, default: 4000 }],
  function (p) {
    if (num(p.monthly) <= 0) return fail('الربح الشهري لازم يكون أكبر من صفر');
    var months = Math.ceil(num(p.cost) / num(p.monthly));
    return ok({ months: months, text: 'بترجع التكلفة في ' + months + ' شهر' });
  });

tool('fin-cashflow', 'صافي التدفق', 'إيراد ناقص مصروف، مع نسبة الصافي.',
  [{ key: 'income', label: 'الإيراد', type: 'number', required: true, default: 20000 },
   { key: 'expense', label: 'المصروف', type: 'number', required: true, default: 15000 }],
  function (p) {
    var net = num(p.income) - num(p.expense);
    var margin = num(p.income) ? (net / num(p.income)) * 100 : 0;
    return ok({ net: r2(net), margin: r2(margin), text: 'الصافي ' + money(net) + ' · نسبة الصافي ' + money(margin) + '%' });
  });

tool('fin-aging', 'أعمار الديون', 'بيقسم المستحقات لفترات تأخير.',
  [{ key: 'rows', label: 'المستحقات', type: 'code', required: true, default: 'أحمد:500:10\nمحمود:300:45\nسعيد:200:100' }],
  function (p) {
    var buckets = { '٠-٣٠': 0, '٣١-٦٠': 0, '٦١-٩٠': 0, 'أكتر من ٩٠': 0 };
    String(p.rows || '').split(/\n/).filter(Boolean).forEach(function (l) {
      var a = l.split(/[:،,]/);
      var amount = num(a[1]), days = num(a[2]);
      var key = days <= 30 ? '٠-٣٠' : days <= 60 ? '٣١-٦٠' : days <= 90 ? '٦١-٩٠' : 'أكتر من ٩٠';
      buckets[key] += amount;
    });
    return ok({ buckets: buckets, text: Object.keys(buckets).map(function (k) { return k + ': ' + money(buckets[k]); }).join(' · ') });
  });

tool('fin-credit-check', 'فحص حد الائتمان', 'هل الطلب جوه حد الائتمان؟',
  [{ key: 'current', label: 'المديونية الحالية', type: 'number', required: true, default: 3000 },
   { key: 'order', label: 'قيمة الطلب', type: 'number', required: true, default: 2000 },
   { key: 'limit', label: 'حد الائتمان', type: 'number', required: true, default: 5000 }],
  function (p) {
    var total = num(p.current) + num(p.order);
    var allowed = total <= num(p.limit);
    return ok({ allowed: allowed, remaining: r2(num(p.limit) - total),
      text: allowed ? 'مسموح — الباقي ' + money(num(p.limit) - total) : 'مرفوض — تعدّى الحد بـ ' + money(total - num(p.limit)) });
  });

tool('fin-cost-waste', 'تكلفة مع الهالك', 'بيحسب تكلفة الوحدة بعد إضافة نسبة هالك.',
  [{ key: 'cost', label: 'تكلفة الخامات', type: 'number', required: true, default: 1000 },
   { key: 'waste', label: 'هالك %', type: 'number', required: true, default: 8 },
   { key: 'units', label: 'عدد الوحدات', type: 'number', required: true, default: 100 }],
  function (p) {
    var total = num(p.cost) * (1 + num(p.waste) / 100);
    var per = num(p.units) ? total / num(p.units) : 0;
    return ok({ total: r2(total), unit: r2(per), text: 'التكلفة ' + money(total) + ' · الوحدة ' + money(per) });
  });

tool('fin-price-with-vat', 'سعر بعد الضريبة', 'بيضيف الضريبة على سعر البيع.',
  [{ key: 'price', label: 'السعر قبل الضريبة', type: 'number', required: true, default: 100 },
   { key: 'rate', label: 'الضريبة %', type: 'number', required: true, default: 14 }],
  function (p) {
    var withVat = num(p.price) * (1 + num(p.rate) / 100);
    return ok({ price: r2(withVat), vat: r2(withVat - num(p.price)), text: 'السعر النهائي ' + money(withVat) + ' · الضريبة ' + money(withVat - num(p.price)) });
  });

tool('fin-profit-target', 'سعر لربح مستهدف', 'أقل سعر يوصلك لنسبة ربح معينة.',
  [{ key: 'cost', label: 'التكلفة', type: 'number', required: true, default: 70 },
   { key: 'margin', label: 'الهامش المطلوب %', type: 'number', required: true, default: 30 }],
  function (p) {
    var m = num(p.margin) / 100;
    if (m >= 1) return fail('الهامش لازم يكون أقل من ١٠٠٪');
    var price = num(p.cost) / (1 - m);
    return ok({ price: r2(price), profit: r2(price - num(p.cost)), text: 'السعر ' + money(price) + ' · الربح ' + money(price - num(p.cost)) });
  });

tool('fin-breakeven-tax', 'تعادل بعد الضريبة', 'نقطة التعادل مع احتساب الضريبة على السعر.',
  [{ key: 'fixed', label: 'تكاليف ثابتة', type: 'number', required: true, default: 8000 },
   { key: 'price', label: 'سعر الوحدة', type: 'number', required: true, default: 120 },
   { key: 'cost', label: 'تكلفة الوحدة', type: 'number', required: true, default: 70 },
   { key: 'tax', label: 'ضريبة %', type: 'number', required: false, default: 14 }],
  function (p) {
    var netPrice = num(p.price) / (1 + num(p.tax) / 100);
    var per = netPrice - num(p.cost);
    if (per <= 0) return fail('بعد الضريبة مفيش ربح على الوحدة');
    var units = Math.ceil(num(p.fixed) / per);
    return ok({ units: units, perUnit: r2(per), text: 'محتاج ' + units + ' وحدة · ربح الوحدة بعد الضريبة ' + money(per) });
  });

/* ============================================================
   مخزون
   ============================================================ */

tool('inv-reorder-point', 'نقطة إعادة الطلب', 'الكمية اللي لما توصلها تطلب تاني.',
  [{ key: 'daily', label: 'استهلاك يومي', type: 'number', required: true, default: 10 },
   { key: 'lead', label: 'مدة التوريد (أيام)', type: 'number', required: true, default: 7 },
   { key: 'safety', label: 'مخزون أمان', type: 'number', required: false, default: 20 }],
  function (p) {
    var point = num(p.daily) * num(p.lead) + num(p.safety);
    return ok({ point: r2(point), text: 'اطلب لما توصل ' + money(point) });
  });

tool('inv-safety-stock', 'مخزون أمان', 'مخزون أمان حسب أعلى استهلاك ومدة التوريد.',
  [{ key: 'maxDaily', label: 'أعلى استهلاك يومي', type: 'number', required: true, default: 20 },
   { key: 'avgDaily', label: 'المتوسط اليومي', type: 'number', required: true, default: 12 },
   { key: 'lead', label: 'مدة التوريد', type: 'number', required: true, default: 7 }],
  function (p) {
    var safety = (num(p.maxDaily) - num(p.avgDaily)) * num(p.lead);
    return ok({ safety: r2(Math.max(0, safety)), text: 'مخزون الأمان ' + money(Math.max(0, safety)) });
  });

tool('inv-turnover', 'دوران المخزون', 'كام مرة المخزون بيتلف في السنة.',
  [{ key: 'sold', label: 'المبيعات السنوية (تكلفة)', type: 'number', required: true, default: 120000 },
   { key: 'avgStock', label: 'متوسط المخزون', type: 'number', required: true, default: 20000 }],
  function (p) {
    if (!num(p.avgStock)) return fail('متوسط المخزون مينفعش يكون صفر');
    var turns = num(p.sold) / num(p.avgStock);
    return ok({ turns: r2(turns), days: r2(365 / turns), text: 'الدوران ' + money(turns) + ' مرة/سنة · كل ' + money(365 / turns) + ' يوم' });
  });

tool('inv-days-cover', 'تغطية المخزون', 'كام يوم المخزون الحالي يكفي.',
  [{ key: 'qty', label: 'الكمية', type: 'number', required: true, default: 200 },
   { key: 'daily', label: 'استهلاك يومي', type: 'number', required: true, default: 15 }],
  function (p) {
    if (num(p.daily) <= 0) return fail('الاستهلاك لازم يكون أكبر من صفر');
    var days = Math.floor(num(p.qty) / num(p.daily));
    return ok({ days: days, text: 'يكفي ' + days + ' يوم' });
  });

tool('inv-abc', 'تصنيف ABC', 'بيقسّم الأصناف لأهمية حسب قيمة المبيعات.',
  [{ key: 'items', label: 'الأصناف', type: 'code', required: true, default: 'سكر:5000\nشاي:3000\nلبن:1500\nملح:500' }],
  function (p) {
    var rows = String(p.items || '').split(/\n/).filter(Boolean).map(function (l) {
      var a = l.split(/[:،,]/);
      return { name: String(a[0] || ''), value: num(a[1]) };
    }).sort(function (x, y) { return y.value - x.value; });
    var total = rows.reduce(function (s, r) { return s + r.value; }, 0) || 1;
    var acc = 0;
    var out = rows.map(function (r) {
      acc += r.value;
      var share = (acc / total) * 100;
      return { name: r.name, value: r.value, class: share <= 80 ? 'A' : share <= 95 ? 'B' : 'C' };
    });
    return ok({ items: out, text: out.map(function (r) { return r.name + ':' + r.class; }).join(' · ') });
  });

tool('inv-expiry', 'فحص صلاحية', 'بيطلع الأصناف اللي قربت تنتهي.',
  [{ key: 'items', label: 'الأصناف', type: 'code', required: true, default: 'لبن:2026-01-10\nجبنة:2027-05-01' },
   { key: 'days', label: 'تنبيه قبل كام يوم', type: 'number', required: false, default: 30 }],
  function (p) {
    var soon = [];
    var limit = Date.now() + Math.max(1, num(p.days) || 30) * 86400000;
    String(p.items || '').split(/\n/).filter(Boolean).forEach(function (l) {
      var a = l.split(/[:،,]/);
      var d = new Date(String(a[1] || ''));
      if (!isNaN(d.getTime()) && d.getTime() <= limit) soon.push({ name: String(a[0] || ''), date: String(a[1]) });
    });
    return ok({ items: soon, count: soon.length, text: soon.length ? soon.map(function (s) { return s.name + ' (' + s.date + ')'; }).join(' · ') : 'مفيش حاجة قربت تنتهي' });
  });

tool('inv-batch-cost', 'تكلفة دفعة', 'متوسط تكلفة مرجّح من دفعتين بكميات مختلفة.',
  [{ key: 'q1', label: 'كمية ١', type: 'number', required: true, default: 100 },
   { key: 'p1', label: 'سعر ١', type: 'number', required: true, default: 10 },
   { key: 'q2', label: 'كمية ٢', type: 'number', required: true, default: 50 },
   { key: 'p2', label: 'سعر ٢', type: 'number', required: true, default: 12 }],
  function (p) {
    var qty = num(p.q1) + num(p.q2);
    if (!qty) return fail('الكميات صفر');
    var total = num(p.q1) * num(p.p1) + num(p.q2) * num(p.p2);
    return ok({ avg: r2(total / qty), total: r2(total), text: 'متوسط التكلفة ' + money(total / qty) + ' · الإجمالي ' + money(total) });
  });

tool('inv-transfer', 'تحويل بين مخزنين', 'بيحسب الباقي بعد تحويل كمية.',
  [{ key: 'from', label: 'من مخزن', type: 'number', required: true, default: 100 },
   { key: 'to', label: 'إلى مخزن', type: 'number', required: true, default: 20 },
   { key: 'qty', label: 'الكمية', type: 'number', required: true, default: 30 }],
  function (p) {
    if (num(p.qty) > num(p.from)) return fail('الكمية أكبر من المتاح');
    return ok({ from: r2(num(p.from) - num(p.qty)), to: r2(num(p.to) + num(p.qty)),
      text: 'الأول: ' + money(num(p.from) - num(p.qty)) + ' · التاني: ' + money(num(p.to) + num(p.qty)) });
  });

tool('inv-count-diff', 'فرق الجرد', 'الفرق بين الدفتري والفعلي وقيمته.',
  [{ key: 'book', label: 'الدفتري', type: 'number', required: true, default: 100 },
   { key: 'actual', label: 'الفعلي', type: 'number', required: true, default: 95 },
   { key: 'price', label: 'سعر الوحدة', type: 'number', required: false, default: 20 }],
  function (p) {
    var diff = num(p.actual) - num(p.book);
    return ok({ diff: r2(diff), value: r2(diff * num(p.price)),
      text: (diff === 0 ? 'مطابق' : (diff > 0 ? 'زيادة ' : 'عجز ') + money(Math.abs(diff)) + ' وحدة') + ' · القيمة ' + money(Math.abs(diff) * num(p.price)) });
  });

tool('inv-fifo-value', 'تقييم FIFO', 'تقييم المخزون بأقدم الأسعار (تبسيط).',
  [{ key: 'batches', label: 'الدفعات', type: 'code', required: true, default: '100:10\n50:12' },
   { key: 'qty', label: 'الكمية المتبقية', type: 'number', required: true, default: 120 }],
  function (p) {
    var left = num(p.qty), value = 0;
    String(p.batches || '').split(/\n/).filter(Boolean).forEach(function (l) {
      if (left <= 0) return;
      var a = l.split(/[:،,]/);
      var q = num(a[0]), price = num(a[1]);
      var take = Math.min(q, left);
      value += take * price;
      left -= take;
    });
    return ok({ value: r2(value), uncovered: r2(Math.max(0, left)), text: 'قيمة المخزون ' + money(value) + (left > 0 ? ' · ' + money(left) + ' وحدة من غير دفعة' : '') });
  });

/* ============================================================
   رواتب
   ============================================================ */

tool('hr-overtime', 'أوفر تايم', 'بيحسب أجر الساعات الإضافية بمعامل.',
  [{ key: 'hourly', label: 'أجر الساعة', type: 'number', required: true, default: 50 },
   { key: 'hours', label: 'عدد الساعات', type: 'number', required: true, default: 10 },
   { key: 'factor', label: 'المعامل', type: 'number', required: false, default: 1.5 }],
  function (p) {
    var pay = num(p.hourly) * num(p.hours) * num(p.factor);
    return ok({ pay: r2(pay), text: 'أجر الإضافي ' + money(pay) + ' ج.م' });
  });

tool('hr-absence', 'خصم غياب', 'خصم أيام الغياب من الراتب.',
  [{ key: 'salary', label: 'الراتب', type: 'number', required: true, default: 6000 },
   { key: 'days', label: 'أيام الغياب', type: 'number', required: true, default: 2 },
   { key: 'workdays', label: 'أيام الشهر', type: 'number', required: false, default: 26 }],
  function (p) {
    var workdays = Math.max(1, num(p.workdays));
    var cut = (num(p.salary) / workdays) * num(p.days);
    return ok({ cut: r2(cut), net: r2(num(p.salary) - cut), text: 'الخصم ' + money(cut) + ' · الصافي ' + money(num(p.salary) - cut) });
  });

tool('hr-hourly', 'أجر الساعة', 'من الراتب الشهري لعدد ساعات العمل.',
  [{ key: 'salary', label: 'الراتب', type: 'number', required: true, default: 8000 },
   { key: 'hours', label: 'ساعات الشهر', type: 'number', required: false, default: 176 }],
  function (p) {
    var hours = Math.max(1, num(p.hours));
    return ok({ hourly: r2(num(p.salary) / hours), text: 'أجر الساعة ' + money(num(p.salary) / hours) });
  });

tool('hr-leave-balance', 'رصيد الإجازات', 'الرصيد السنوي بعد الاستخدام.',
  [{ key: 'entitled', label: 'المستحق', type: 'number', required: true, default: 21 },
   { key: 'used', label: 'المستخدم', type: 'number', required: true, default: 8 }],
  function (p) {
    var left = num(p.entitled) - num(p.used);
    return ok({ left: r2(left), text: 'الباقي ' + money(left) + ' يوم' });
  });

tool('hr-eos', 'مكافأة نهاية الخدمة', 'حساب مبسّط: نصف شهر لكل سنة.',
  [{ key: 'salary', label: 'الراتب', type: 'number', required: true, default: 10000 },
   { key: 'years', label: 'عدد السنين', type: 'number', required: true, default: 5 }],
  function (p) {
    var amount = num(p.salary) * 0.5 * num(p.years);
    return ok({ amount: r2(amount), text: 'المكافأة ' + money(amount) + ' ج.م' });
  });

tool('hr-bonus', 'مكافأة نسبة', 'مكافأة كنسبة من الراتب.',
  [{ key: 'salary', label: 'الراتب', type: 'number', required: true, default: 9000 },
   { key: 'percent', label: 'النسبة %', type: 'number', required: true, default: 10 }],
  function (p) {
    var bonus = num(p.salary) * num(p.percent) / 100;
    return ok({ bonus: r2(bonus), text: 'المكافأة ' + money(bonus) });
  });

tool('hr-net-insurance', 'صافي بعد التأمينات', 'بيخصم التأمينات ونسبة ضريبة بسيطة.',
  [{ key: 'gross', label: 'الإجمالي', type: 'number', required: true, default: 10000 },
   { key: 'insurance', label: 'التأمينات %', type: 'number', required: false, default: 11 },
   { key: 'tax', label: 'ضريبة %', type: 'number', required: false, default: 5 }],
  function (p) {
    var ins = num(p.gross) * num(p.insurance) / 100;
    var taxable = num(p.gross) - ins;
    var tax = taxable * num(p.tax) / 100;
    var net = taxable - tax;
    return ok({ net: r2(net), insurance: r2(ins), tax: r2(tax), text: 'الصافي ' + money(net) + ' · تأمينات ' + money(ins) + ' · ضريبة ' + money(tax) });
  });

tool('hr-workdays', 'أيام عمل الشهر', 'عدد أيام العمل في شهر (بدون جمعة وسبت).',
  [{ key: 'date', label: 'التاريخ', type: 'text', required: false, default: '' }],
  function (p) {
    var base = p.date ? new Date(String(p.date)) : new Date();
    if (isNaN(base.getTime())) base = new Date();
    var y = base.getFullYear(), m = base.getMonth();
    var days = new Date(y, m + 1, 0).getDate();
    var count = 0;
    for (var d = 1; d <= days; d += 1) {
      var day = new Date(y, m, d).getDay();
      if (day !== 5 && day !== 6) count += 1;
    }
    return ok({ days: count, text: count + ' يوم عمل' });
  });

/* ============================================================
   تسويق
   ============================================================ */

tool('mkt-cpm', 'تكلفة الألف ظهور', 'CPM من التكلفة وعدد الظهور.',
  [{ key: 'spend', label: 'المصروف', type: 'number', required: true, default: 500 },
   { key: 'impressions', label: 'الظهور', type: 'number', required: true, default: 50000 }],
  function (p) {
    if (!num(p.impressions)) return fail('الظهور مينفعش يكون صفر');
    var cpm = (num(p.spend) / num(p.impressions)) * 1000;
    return ok({ cpm: r2(cpm), text: 'CPM = ' + money(cpm) });
  });

tool('mkt-cpc', 'تكلفة النقرة', 'CPC من المصروف وعدد النقرات.',
  [{ key: 'spend', label: 'المصروف', type: 'number', required: true, default: 500 },
   { key: 'clicks', label: 'النقرات', type: 'number', required: true, default: 250 }],
  function (p) {
    if (!num(p.clicks)) return fail('النقرات مينفعش تكون صفر');
    return ok({ cpc: r2(num(p.spend) / num(p.clicks)), text: 'CPC = ' + money(num(p.spend) / num(p.clicks)) });
  });

tool('mkt-cpa', 'تكلفة التحويل', 'تكلفة كل تحويل/عميل.',
  [{ key: 'spend', label: 'المصروف', type: 'number', required: true, default: 500 },
   { key: 'conversions', label: 'التحويلات', type: 'number', required: true, default: 20 }],
  function (p) {
    if (!num(p.conversions)) return fail('التحويلات مينفعش تكون صفر');
    return ok({ cpa: r2(num(p.spend) / num(p.conversions)), text: 'CPA = ' + money(num(p.spend) / num(p.conversions)) });
  });

tool('mkt-conversion', 'معدل التحويل', 'نسبة التحويل من الزوار.',
  [{ key: 'visitors', label: 'الزوار', type: 'number', required: true, default: 1000 },
   { key: 'conversions', label: 'التحويلات', type: 'number', required: true, default: 25 }],
  function (p) {
    if (!num(p.visitors)) return fail('الزوار مينفعش يكونوا صفر');
    var rate = (num(p.conversions) / num(p.visitors)) * 100;
    return ok({ rate: r2(rate), text: 'التحويل ' + money(rate) + '%' });
  });

tool('mkt-roas', 'العائد على الإعلان', 'ROAS = الإيراد ÷ المصروف.',
  [{ key: 'revenue', label: 'الإيراد', type: 'number', required: true, default: 4000 },
   { key: 'spend', label: 'المصروف', type: 'number', required: true, default: 1000 }],
  function (p) {
    if (!num(p.spend)) return fail('المصروف مينفعش يكون صفر');
    var roas = num(p.revenue) / num(p.spend);
    return ok({ roas: r2(roas), text: 'ROAS = ' + money(roas) + '×' });
  });

tool('mkt-aov', 'متوسط قيمة الطلب', 'AOV من الإيراد وعدد الطلبات.',
  [{ key: 'revenue', label: 'الإيراد', type: 'number', required: true, default: 10000 },
   { key: 'orders', label: 'الطلبات', type: 'number', required: true, default: 80 }],
  function (p) {
    if (!num(p.orders)) return fail('الطلبات مينفعش تكون صفر');
    return ok({ aov: r2(num(p.revenue) / num(p.orders)), text: 'متوسط الطلب ' + money(num(p.revenue) / num(p.orders)) });
  });

tool('mkt-ltv', 'قيمة العميل', 'LTV مبسّط: متوسط الطلب × عدد الطلبات × مدة البقاء.',
  [{ key: 'aov', label: 'متوسط الطلب', type: 'number', required: true, default: 250 },
   { key: 'perYear', label: 'طلبات في السنة', type: 'number', required: true, default: 4 },
   { key: 'years', label: 'سنين البقاء', type: 'number', required: true, default: 3 }],
  function (p) {
    var ltv = num(p.aov) * num(p.perYear) * num(p.years);
    return ok({ ltv: r2(ltv), text: 'قيمة العميل ' + money(ltv) });
  });

tool('mkt-churn', 'نسبة الفقد', 'نسبة العملاء اللي مشيوا.',
  [{ key: 'start', label: 'عملاء البداية', type: 'number', required: true, default: 500 },
   { key: 'lost', label: 'اللي مشيوا', type: 'number', required: true, default: 25 }],
  function (p) {
    if (!num(p.start)) return fail('عدد البداية مينفعش يكون صفر');
    var churn = (num(p.lost) / num(p.start)) * 100;
    return ok({ churn: r2(churn), text: 'الفقد ' + money(churn) + '%' });
  });

tool('mkt-max-discount', 'أقصى خصم آمن', 'أكبر خصم من غير ما تخسر.',
  [{ key: 'price', label: 'السعر', type: 'number', required: true, default: 100 },
   { key: 'cost', label: 'التكلفة', type: 'number', required: true, default: 70 },
   { key: 'minProfit', label: 'أقل ربح %', type: 'number', required: false, default: 5 }],
  function (p) {
    var minPrice = num(p.cost) * (1 + num(p.minProfit) / 100);
    var maxDiscount = num(p.price) ? ((num(p.price) - minPrice) / num(p.price)) * 100 : 0;
    return ok({ maxDiscount: r2(Math.max(0, maxDiscount)), text: 'أقصى خصم ' + money(Math.max(0, maxDiscount)) + '%' });
  });

tool('mkt-budget-split', 'تقسيم ميزانية', 'بيقسّم ميزانية على قنوات بنسب.',
  [{ key: 'budget', label: 'الميزانية', type: 'number', required: true, default: 10000 },
   { key: 'split', label: 'النسب', type: 'code', required: true, default: 'فيسبوك:50\nجوجل:30\nتيك توك:20' }],
  function (p) {
    var rows = String(p.split || '').split(/\n/).filter(Boolean).map(function (l) {
      var a = l.split(/[:،,]/);
      return { name: String(a[0] || ''), percent: num(a[1]) };
    });
    var total = rows.reduce(function (s, r) { return s + r.percent; }, 0) || 1;
    var out = rows.map(function (r) { return { name: r.name, amount: r2(num(p.budget) * r.percent / total) }; });
    return ok({ items: out, text: out.map(function (r) { return r.name + ': ' + money(r.amount); }).join(' · ') });
  });

/* ============================================================
   نصوص عربية دقيقة
   ============================================================ */

tool('ar-tashkeel-strip', 'شيل التشكيل', 'بيشيل التشكيل والتطويل من النص.',
  [{ key: 'text', label: 'النص', type: 'text', required: true, default: 'مَرْحَبًا بِيك' }],
  function (p) {
    return ok({ text: String(p.text || '').replace(/[\u064B-\u0652\u0670\u0640]/g, '') });
  });

tool('ar-thousand-sep', 'فواصل عربية', 'بيحط فواصل الآلاف في رقم عربي.',
  [{ key: 'value', label: 'الرقم', type: 'text', required: true, default: '1234567' }],
  function (p) {
    var raw = String(p.value || '').replace(/[٠-٩]/g, function (d) { return String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)); }).replace(/[^\d.-]/g, '');
    var n = Number(raw);
    if (!isFinite(n)) return fail('مش رقم');
    var text;
    try { text = n.toLocaleString('en-US'); } catch (e) { text = String(n); }
    return ok({ text: text.replace(/,/g, '٬') });
  });

tool('ar-decimal-sep', 'فاصلة عشرية عربية', 'بيحوّل النقطة العشرية لفاصلة عربية.',
  [{ key: 'value', label: 'الرقم', type: 'text', required: true, default: '1234.56' }],
  function (p) { return ok({ text: String(p.value || '').replace(/\./g, '٫') }); });

tool('ar-currency-text', 'عملة بالكلام', 'بيحوّل رقم لعملة مكتوبة.',
  [{ key: 'value', label: 'المبلغ', type: 'number', required: true, default: 1250 },
   { key: 'currency', label: 'العملة', type: 'text', required: false, default: 'جنيه' }],
  function (p) { return ok({ text: money(p.value) + ' ' + String(p.currency || 'جنيه') }); });

tool('ar-list-numbered', 'ترقيم عربي', 'بيرقّم الأسطر بأرقام عربية.',
  [{ key: 'text', label: 'الأسطر', type: 'code', required: true, default: 'أ\nب' }],
  function (p) {
    var out = String(p.text || '').split(/\n/).filter(Boolean).map(function (l, i) {
      return String(i + 1).replace(/[0-9]/g, function (d) { return '٠١٢٣٤٥٦٧٨٩'[Number(d)]; }) + '. ' + l;
    });
    return ok({ text: out.join('\n'), count: out.length });
  });

tool('ar-weekday-short', 'يوم مختصر', 'بيرجّع اسم اليوم مختصر.',
  [{ key: 'date', label: 'التاريخ', type: 'text', required: false, default: '' }],
  function (p) {
    var d = p.date ? new Date(String(p.date)) : new Date();
    if (isNaN(d.getTime())) d = new Date();
    var short = ['حد', 'اتنين', 'تلات', 'أربع', 'خميس', 'جمعة', 'سبت'];
    return ok({ text: short[d.getDay()] });
  });

tool('ar-month-short', 'شهر مختصر', 'بيرجّع اسم الشهر مختصر.',
  [{ key: 'date', label: 'التاريخ', type: 'text', required: false, default: '' }],
  function (p) {
    var d = p.date ? new Date(String(p.date)) : new Date();
    if (isNaN(d.getTime())) d = new Date();
    var names = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
    return ok({ text: names[d.getMonth()] });
  });

tool('ar-quotes-normalize', 'توحيد علامات التنصيص', 'بيحوّل علامات التنصيص الإنجليزية للعربية.',
  [{ key: 'text', label: 'النص', type: 'code', required: true, default: '"مرحبا"' }],
  function (p) {
    var out = String(p.text || '').replace(/"([^"]*)"/g, '«$1»').replace(/'([^']*)'/g, '‹$1›');
    return ok({ text: out });
  });

tool('ar-space-punct', 'مسافة قبل الترقيم', 'بيشيل المسافة الزايدة قبل علامات الترقيم.',
  [{ key: 'text', label: 'النص', type: 'code', required: true, default: 'أهلا ، بيك !' }],
  function (p) {
    var out = String(p.text || '').replace(/\s+([،؛؟!.])/g, '$1').replace(/([،؛؟!.])(?=\S)/g, '$1 ');
    return ok({ text: out });
  });

tool('ar-num-to-digits', 'أرقام لكلمات صغيرة', 'بيحوّل رقم من ٠ لـ١٢ لكلمة.',
  [{ key: 'value', label: 'الرقم', type: 'number', required: true, default: 3 }],
  function (p) {
    var words = ['صفر', 'واحد', 'اتنين', 'تلاتة', 'أربعة', 'خمسة', 'ستة', 'سبعة', 'تمانية', 'تسعة', 'عشرة', 'حداشر', 'اتناشر'];
    var n = Math.round(num(p.value));
    return ok({ text: words[n] !== undefined ? words[n] : String(n) });
  });

tool('ar-line-length', 'أطول سطر', 'بيطلع أطول وأقصر سطر في نص.',
  [{ key: 'text', label: 'النص', type: 'code', required: true, default: 'أ\nأهلا بيك' }],
  function (p) {
    var list = String(p.text || '').split(/\n/).filter(Boolean);
    if (!list.length) return fail('محتاج نص');
    var longest = list.reduce(function (a, b) { return b.length > a.length ? b : a; });
    var shortest = list.reduce(function (a, b) { return b.length < a.length ? b : a; });
    return ok({ longest: longest, shortest: shortest, text: 'الأطول ' + longest.length + ' حرف · الأقصر ' + shortest.length });
  });

tool('ar-repeat-words', 'أكثر كلمة تكررت', 'بيرجّع الكلمة الأكثر تكرارًا.',
  [{ key: 'text', label: 'النص', type: 'code', required: true, default: 'سكر شاي سكر' }],
  function (p) {
    var words = String(p.text || '').toLowerCase().split(/[^\w\u0621-\u064A]+/).filter(function (w) { return w.length > 1; });
    if (!words.length) return fail('محتاج نص');
    var counts = {};
    words.forEach(function (w) { counts[w] = (counts[w] || 0) + 1; });
    var best = Object.keys(counts).sort(function (a, b) { return counts[b] - counts[a]; })[0];
    return ok({ word: best, count: counts[best], text: '«' + best + '» ×' + counts[best] });
  });

tool('ar-vowel-count', 'عد الحروف', 'بيعد الحروف العربية والحروف الإنجليزية.',
  [{ key: 'text', label: 'النص', type: 'code', required: true, default: 'أهلا hello' }],
  function (p) {
    var text = String(p.text || '');
    var ar = (text.match(/[\u0621-\u064A]/g) || []).length;
    var en = (text.match(/[a-zA-Z]/g) || []).length;
    return ok({ arabic: ar, english: en, text: 'عربي ' + ar + ' · إنجليزي ' + en });
  });

tool('ar-word-starts', 'كلمات تبدأ بـ', 'بيطلع الكلمات اللي بتبدأ بحرف.',
  [{ key: 'text', label: 'النص', type: 'code', required: true, default: 'سكر شاي سمك لبن' },
   { key: 'letter', label: 'الحرف', type: 'text', required: true, default: 'س' }],
  function (p) {
    var letter = String(p.letter || '').trim();
    if (!letter) return fail('محتاج حرف');
    var out = String(p.text || '').split(/\s+/).filter(function (w) { return w.indexOf(letter) === 0; });
    return ok({ items: out, count: out.length, text: out.join(' · ') || 'مفيش' });
  });

tool('ar-word-ends', 'كلمات تنتهي بـ', 'بيطلع الكلمات اللي بتنتهي بمقطع.',
  [{ key: 'text', label: 'النص', type: 'code', required: true, default: 'كتاب حساب خطاب' },
   { key: 'end', label: 'المقطع', type: 'text', required: true, default: 'اب' }],
  function (p) {
    var end = String(p.end || '').trim();
    if (!end) return fail('محتاج مقطع');
    var out = String(p.text || '').split(/\s+/).filter(function (w) { return w.slice(-end.length) === end; });
    return ok({ items: out, count: out.length, text: out.join(' · ') || 'مفيش' });
  });

export const EXTRA4_NODES = NODES;
export default NODES;
