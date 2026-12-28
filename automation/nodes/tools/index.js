/* الأتمتة — أدوات محلية حقيقية (بدون مفتاح وبدون شبكة)
   ------------------------------------------------------------
   كل أداة هنا شغالة على جهاز المستخدم: حساب، نص، تاريخ، تحقق،
   تحويل. مفيش أي نداء شبكة ولا مفتاح، فبتشتغل من أول لحظة.

   الشكل زي أي عقدة في الأتمتة: id · name · description · fields · execute.
   عشان تتضاف للجدول أوتوماتيك، الملف ده بيتقرا من nodes/index.js.
   ============================================================ */
import { ok, fail, get, toText, parseJson } from '../_util.js';
import EXTRA_NODES from './extra.js';
import EXTRA2_NODES from './extra2.js';
import EXTRA3_NODES from './extra3.js';
import EXTRA4_NODES from './extra4.js';
import EXTRA5_NODES from './extra5.js';

var NODES = [];

function tool(id, name, description, fields, run) {
  NODES.push({
    id: id,
    group: 'أدوات',
    name: name,
    icon: '',
    color: '#334155',
    description: description,
    inputs: 1,
    outputs: [{ id: 'main', label: 'الناتج' }],
    fields: fields || [],
    async execute(ctx) {
      var params = (ctx && ctx.params) || {};
      try {
        return await run(params, ctx || {});
      } catch (error) {
        return fail((error && error.message) || 'الأداة وقعت');
      }
    }
  });
}

function num(value) {
  var text = String(value == null ? '' : value)
    .replace(/[٠-٩]/g, function (d) { return String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)); })
    .replace(/[۰-۹]/g, function (d) { return String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)); })
    .replace(/[,\u066C]/g, '')
    .trim();
  var n = parseFloat(text);
  return isFinite(n) ? n : 0;
}

/* parseJson في _util بيرجّع {ok, value} — الدالة دي بتفك الغلاف */
function readJson(text) {
  var r = parseJson(text);
  return r && r.ok ? r.value : undefined;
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

/* ---------- حسابات ---------- */

tool('calc-invoice', 'إجمالي فاتورة', 'بيحسب فاتورة من بنود: الكمية × السعر، وخصم نسبة، وضريبة نسبة.',
  [
    { key: 'items', label: 'البنود', type: 'code', required: true, default: 'سكر:2:30\nشاي:1:45',
      help: 'كل سطر: الاسم:الكمية:السعر' },
    { key: 'discount', label: 'خصم %', type: 'number', required: false, default: 0 },
    { key: 'tax', label: 'ضريبة %', type: 'number', required: false, default: 0 }
  ],
  function (p) {
    var rows = String(p.items || '').split(/\n|;/).map(function (line) {
      var parts = String(line).split(/[:،,]/);
      var name = String(parts[0] || '').trim();
      if (!name) return null;
      return { name: name, qty: parts.length > 1 ? num(parts[1]) : 1, price: parts.length > 2 ? num(parts[2]) : 0 };
    }).filter(Boolean);
    if (!rows.length) return fail('محتاج بند واحد على الأقل بصيغة الاسم:الكمية:السعر');
    var subtotal = rows.reduce(function (s, r) { return s + r.qty * r.price; }, 0);
    var discount = subtotal * (Math.min(Math.max(num(p.discount), 0), 100) / 100);
    var after = subtotal - discount;
    var tax = after * (Math.min(Math.max(num(p.tax), 0), 100) / 100);
    var total = round2(after + tax);
    return ok({ rows: rows, subtotal: round2(subtotal), discount: round2(discount), tax: round2(tax), total: total,
      text: 'المجموع ' + money(subtotal) + ' · الخصم ' + money(discount) + ' · الضريبة ' + money(tax) + ' · الإجمالي ' + money(total) });
  });

tool('calc-installments', 'خطة أقساط', 'بيقسّط مبلغ على عدد شهور بفائدة سنوية ويطلع القسط والإجمالي.',
  [
    { key: 'amount', label: 'المبلغ', type: 'number', required: true, default: 10000 },
    { key: 'months', label: 'عدد الشهور', type: 'number', required: true, default: 12 },
    { key: 'rate', label: 'فائدة سنوية %', type: 'number', required: false, default: 0 }
  ],
  function (p) {
    var amount = num(p.amount);
    var months = Math.max(1, Math.round(num(p.months)));
    if (!amount) return fail('محتاج المبلغ');
    var annual = Math.max(0, num(p.rate)) / 100;
    var total, monthly;
    if (annual > 0) {
      var r = annual / 12;
      monthly = amount * r / (1 - Math.pow(1 + r, -months));
      total = monthly * months;
    } else {
      monthly = amount / months;
      total = amount;
    }
    return ok({ amount: round2(amount), months: months, monthly: round2(monthly), total: round2(total),
      interest: round2(total - amount),
      text: 'القسط ' + money(monthly) + ' لمدة ' + months + ' شهر · الإجمالي ' + money(total) });
  });

tool('calc-vat', 'ضريبة القيمة المضافة', 'بيطلع قيمة الضريبة والإجمالي بعد الضريبة.',
  [
    { key: 'amount', label: 'المبلغ', type: 'number', required: true, default: 1000 },
    { key: 'rate', label: 'النسبة %', type: 'number', required: true, default: 14 },
    { key: 'included', label: 'المبلغ شامل الضريبة', type: 'boolean', required: false, default: false }
  ],
  function (p) {
    var amount = num(p.amount);
    var rate = Math.max(0, num(p.rate)) / 100;
    if (!amount) return fail('محتاج المبلغ');
    var net = p.included ? amount / (1 + rate) : amount;
    var vat = net * rate;
    return ok({ net: round2(net), vat: round2(vat), total: round2(net + vat),
      text: 'الصافي ' + money(net) + ' · الضريبة ' + money(vat) + ' · الإجمالي ' + money(net + vat) });
  });

tool('calc-discount', 'خصم', 'بيحسب الخصم والسعر بعد الخصم.',
  [
    { key: 'amount', label: 'السعر', type: 'number', required: true, default: 500 },
    { key: 'percent', label: 'الخصم %', type: 'number', required: true, default: 10 }
  ],
  function (p) {
    var amount = num(p.amount);
    var percent = Math.min(Math.max(num(p.percent), 0), 100);
    var off = amount * percent / 100;
    return ok({ discount: round2(off), net: round2(amount - off),
      text: 'الخصم ' + money(off) + ' · بعد الخصم ' + money(amount - off) });
  });

tool('calc-percent', 'نسبة وتغيير', 'بيطلع نسبة رقم من رقم، أو نسبة التغيير بين رقمين.',
  [
    { key: 'mode', label: 'النوع', type: 'select', required: true, default: 'part',
      options: [{ value: 'part', label: 'ده كام في المية من ده' }, { value: 'change', label: 'نسبة التغيير' }] },
    { key: 'a', label: 'الرقم الأول', type: 'number', required: true, default: 25 },
    { key: 'b', label: 'الرقم الثاني', type: 'number', required: true, default: 200 }
  ],
  function (p) {
    var a = num(p.a), b = num(p.b);
    if (!b) return fail('الرقم الثاني مينفعش يكون صفر');
    if (p.mode === 'change') {
      var change = ((b - a) / Math.abs(a || 1)) * 100;
      return ok({ percent: round2(change), text: (change >= 0 ? 'زيادة ' : 'نقص ') + money(Math.abs(change)) + '%' });
    }
    var part = (a / b) * 100;
    return ok({ percent: round2(part), text: money(part) + '%' });
  });

tool('calc-stats', 'إحصاء أرقام', 'مجموع ومتوسط وأصغر وأكبر وعدد لأي قايمة أرقام.',
  [{ key: 'values', label: 'الأرقام', type: 'code', required: true, default: '10, 20, 30',
    help: 'أرقام مفصولة بفاصلة أو سطر' }],
  function (p) {
    var list = String(p.values || '').split(/[\s,;\n]+/).map(num).filter(function (n, i, arr) { return !isNaN(n) && String(p.values).length > 0 && arr.length > 0; });
    list = String(p.values || '').split(/[\s,;\n]+/).map(function (v) { return v.trim(); }).filter(Boolean).map(num);
    if (!list.length) return fail('محتاج أرقام');
    var sum = list.reduce(function (s, n) { return s + n; }, 0);
    return ok({ count: list.length, sum: round2(sum), avg: round2(sum / list.length),
      min: Math.min.apply(null, list), max: Math.max.apply(null, list),
      text: 'العدد ' + list.length + ' · المجموع ' + money(sum) + ' · المتوسط ' + money(sum / list.length) });
  });

tool('calc-round', 'تقريب وتنسيق رقم', 'بيقرّب رقم لعدد خانات ويحطه بصيغة منسقة.',
  [
    { key: 'value', label: 'الرقم', type: 'number', required: true, default: 1234.5678 },
    { key: 'decimals', label: 'عدد الخانات', type: 'number', required: false, default: 2 },
    { key: 'mode', label: 'النوع', type: 'select', required: false, default: 'round',
      options: [{ value: 'round', label: 'تقريب عادي' }, { value: 'up', label: 'لفوق' }, { value: 'down', label: 'لتحت' }] }
  ],
  function (p) {
    var v = num(p.value), d = Math.max(0, Math.min(6, Math.round(num(p.decimals))));
    var factor = Math.pow(10, d);
    var out = p.mode === 'up' ? Math.ceil(v * factor) / factor : p.mode === 'down' ? Math.floor(v * factor) / factor : Math.round(v * factor) / factor;
    return ok({ value: out, text: money(out) });
  });

tool('calc-currency', 'تحويل عملة بسعر', 'بيحوّل مبلغ بسعر صرف تدخله بنفسك (مفيش شبكة).',
  [
    { key: 'amount', label: 'المبلغ', type: 'number', required: true, default: 100 },
    { key: 'rate', label: 'سعر الصرف', type: 'number', required: true, default: 50 },
    { key: 'from', label: 'من عملة', type: 'text', required: false, default: 'USD' },
    { key: 'to', label: 'إلى عملة', type: 'text', required: false, default: 'EGP' }
  ],
  function (p) {
    var out = num(p.amount) * num(p.rate);
    return ok({ value: round2(out), text: money(p.amount) + ' ' + (p.from || '') + ' = ' + money(out) + ' ' + (p.to || '') });
  });

/* ---------- أرقام عربية ---------- */

var AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';

tool('num-arabic', 'أرقام عربية ولاتينية', 'بيحوّل الأرقام بين العربي (٠١٢) واللاتيني (012).',
  [
    { key: 'text', label: 'النص', type: 'text', required: true, default: '١٢٣٤٥' },
    { key: 'mode', label: 'الاتجاه', type: 'select', required: true, default: 'ar2en',
      options: [{ value: 'ar2en', label: 'عربي ← لاتيني' }, { value: 'en2ar', label: 'لاتيني ← عربي' }] }
  ],
  function (p) {
    var text = String(p.text || '');
    var out = p.mode === 'en2ar'
      ? text.replace(/[0-9]/g, function (d) { return AR_DIGITS[Number(d)]; })
      : text.replace(/[٠-٩]/g, function (d) { return String(AR_DIGITS.indexOf(d)); });
    return ok({ text: out });
  });

var ONES = ['', 'واحد', 'اتنين', 'تلاتة', 'أربعة', 'خمسة', 'ستة', 'سبعة', 'تمانية', 'تسعة', 'عشرة',
  'حداشر', 'اتناشر', 'تلاتاشر', 'أربعتاشر', 'خمستاشر', 'ستاشر', 'سبعتاشر', 'تمانتاشر', 'تسعتاشر'];
var TENS = ['', 'عشرة', 'عشرين', 'تلاتين', 'أربعين', 'خمسين', 'ستين', 'سبعين', 'تمانين', 'تسعين'];
var HUNDREDS = ['', 'مية', 'ميتين', 'تلاتمية', 'ربعمية', 'خمسمية', 'ستمية', 'سبعمية', 'تمنممية', 'تسعمية'];

function under1000(n) {
  var parts = [];
  var h = Math.floor(n / 100);
  var rest = n % 100;
  if (h) parts.push(HUNDREDS[h]);
  if (rest) {
    if (rest < 20) parts.push(ONES[rest]);
    else {
      var t = Math.floor(rest / 10), o = rest % 10;
      parts.push(o ? ONES[o] + ' و' + TENS[t] : TENS[t]);
    }
  }
  return parts.join(' و');
}

function tafqeet(n) {
  n = Math.floor(Math.abs(Number(n) || 0));
  if (n === 0) return 'صفر';
  var groups = [
    { div: 1000000000, one: 'مليار', two: 'مليارين', few: 'مليارات' },
    { div: 1000000, one: 'مليون', two: 'مليونين', few: 'ملايين' },
    { div: 1000, one: 'ألف', two: 'ألفين', few: 'آلاف' }
  ];
  var out = [];
  var rest = n;
  groups.forEach(function (g) {
    var count = Math.floor(rest / g.div);
    if (!count) return;
    rest = rest % g.div;
    if (count === 1) out.push(g.one);
    else if (count === 2) out.push(g.two);
    else if (count <= 10) out.push(under1000(count) + ' ' + g.few);
    else out.push(under1000(count) + ' ' + g.one);
  });
  if (rest) out.push(under1000(rest));
  return out.join(' و');
}

tool('num-words', 'تفقيط المبلغ بالعربي', 'بيحوّل الرقم لكلام عربي (ألف، مليون، قرش).',
  [
    { key: 'value', label: 'الرقم', type: 'number', required: true, default: 1250.5 },
    { key: 'currency', label: 'العملة', type: 'text', required: false, default: 'جنيه' },
    { key: 'fraction', label: 'الكسر', type: 'text', required: false, default: 'قرش' }
  ],
  function (p) {
    var v = num(p.value);
    var whole = Math.floor(v);
    var frac = Math.round((v - whole) * 100);
    var text = tafqeet(whole) + ' ' + (p.currency || 'جنيه');
    if (frac) text += ' و' + tafqeet(frac) + ' ' + (p.fraction || 'قرش');
    return ok({ text: text, whole: whole, fraction: frac });
  });

/* ---------- تواريخ ---------- */

function parseDate(value) {
  var text = String(value || '').trim();
  if (!text) return null;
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

tool('date-diff', 'فرق بين تاريخين', 'بيطلع الفرق بالأيام أو الشهور أو السنين.',
  [
    { key: 'from', label: 'من', type: 'text', required: true, default: '2026-01-01' },
    { key: 'to', label: 'إلى', type: 'text', required: false, default: '' },
    { key: 'unit', label: 'الوحدة', type: 'select', required: false, default: 'days',
      options: [{ value: 'days', label: 'أيام' }, { value: 'months', label: 'شهور' }, { value: 'years', label: 'سنين' }] }
  ],
  function (p) {
    var from = parseDate(p.from);
    var to = parseDate(p.to) || new Date();
    if (!from) return fail('التاريخ الأول مش مفهوم');
    var days = Math.round((to - from) / 86400000);
    var value = p.unit === 'months' ? Math.round(days / 30.44) : p.unit === 'years' ? Math.round(days / 365.25) : days;
    return ok({ value: value, days: days, text: Math.abs(value) + ' ' + (p.unit === 'months' ? 'شهر' : p.unit === 'years' ? 'سنة' : 'يوم') + (value < 0 ? ' (في الماضي)' : '') });
  });

tool('date-add', 'زوّد على تاريخ', 'بيضيف أيام أو شهور أو سنين على تاريخ ويطلع التاريخ الجديد واليوم.',
  [
    { key: 'date', label: 'التاريخ', type: 'text', required: false, default: '' },
    { key: 'amount', label: 'المقدار', type: 'number', required: true, default: 30 },
    { key: 'unit', label: 'الوحدة', type: 'select', required: false, default: 'days',
      options: [{ value: 'days', label: 'يوم' }, { value: 'months', label: 'شهر' }, { value: 'years', label: 'سنة' }] }
  ],
  function (p) {
    var base = parseDate(p.date) || new Date();
    var d = new Date(base.getTime());
    var amount = Math.round(num(p.amount));
    if (p.unit === 'months') d.setMonth(d.getMonth() + amount);
    else if (p.unit === 'years') d.setFullYear(d.getFullYear() + amount);
    else d.setDate(d.getDate() + amount);
    return ok({ date: isoOf(d), weekday: AR_DAYS[d.getDay()], text: isoOf(d) + ' — ' + AR_DAYS[d.getDay()] });
  });

tool('date-format', 'تنسيق تاريخ', 'بيحوّل التاريخ لصيغة عربية مقروءة أو ISO.',
  [
    { key: 'date', label: 'التاريخ', type: 'text', required: false, default: '' },
    { key: 'style', label: 'الصيغة', type: 'select', required: false, default: 'ar',
      options: [{ value: 'ar', label: 'عربي كامل' }, { value: 'iso', label: 'ISO' }, { value: 'short', label: 'مختصر' }] }
  ],
  function (p) {
    var d = parseDate(p.date) || new Date();
    var text;
    if (p.style === 'iso') text = isoOf(d);
    else if (p.style === 'short') text = d.getDate() + '/' + (d.getMonth() + 1) + '/' + d.getFullYear();
    else text = AR_DAYS[d.getDay()] + ' ' + d.getDate() + '/' + (d.getMonth() + 1) + '/' + d.getFullYear();
    return ok({ text: text, iso: isoOf(d), weekday: AR_DAYS[d.getDay()] });
  });

tool('date-now', 'التاريخ والوقت دلوقتي', 'بيرجّع تاريخ ووقت القاهرة بصيغتين.',
  [],
  function () {
    var now = new Date();
    var text;
    try {
      text = now.toLocaleString('ar-EG-u-nu-latn', { timeZone: 'Africa/Cairo', dateStyle: 'full', timeStyle: 'short' });
    } catch (error) { text = now.toString(); }
    return ok({ iso: isoOf(now), time: now.toTimeString().slice(0, 5), text: text });
  });

/* ---------- نصوص ---------- */

tool('text-clean', 'تنظيف نص', 'بيشيل المسافات الزيادة والتشكيل والتطويل ويظبط الأسطر.',
  [
    { key: 'text', label: 'النص', type: 'code', required: true, default: '  مرحبا   بيك  ' },
    { key: 'stripTashkeel', label: 'شيل التشكيل', type: 'boolean', required: false, default: true },
    { key: 'collapse', label: 'لمّ المسافات', type: 'boolean', required: false, default: true }
  ],
  function (p) {
    var text = String(p.text || '');
    if (p.stripTashkeel !== false) text = text.replace(/[\u064B-\u0652\u0670\u0640]/g, '');
    if (p.collapse !== false) text = text.replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n');
    text = text.trim();
    return ok({ text: text, length: text.length });
  });

tool('text-count', 'عد كلمات وحروف', 'بيعد الحروف والكلمات والأسطر.',
  [{ key: 'text', label: 'النص', type: 'code', required: true, default: 'أهلا بيك في المنصة' }],
  function (p) {
    var text = String(p.text || '');
    var words = text.trim() ? text.trim().split(/\s+/).length : 0;
    var lines = text ? text.split(/\n/).length : 0;
    return ok({ chars: text.length, words: words, lines: lines, text: 'حروف ' + text.length + ' · كلمات ' + words + ' · أسطر ' + lines });
  });

tool('text-clip', 'قص نص', 'بيقص النص لعدد حروف وبيحط علامة في الآخر.',
  [
    { key: 'text', label: 'النص', type: 'code', required: true, default: '' },
    { key: 'max', label: 'أقصى عدد حروف', type: 'number', required: true, default: 120 },
    { key: 'suffix', label: 'العلامة', type: 'text', required: false, default: '…' }
  ],
  function (p) {
    var text = String(p.text || '');
    var max = Math.max(1, Math.round(num(p.max)));
    return ok({ text: text.length <= max ? text : text.slice(0, max).trim() + String(p.suffix || ''), clipped: text.length > max });
  });

tool('text-case', 'حالة الحروف', 'كبير أو صغير أو أول حرف كبير (بيأثر على الإنجليزي).',
  [
    { key: 'text', label: 'النص', type: 'text', required: true, default: 'hello world' },
    { key: 'mode', label: 'النوع', type: 'select', required: false, default: 'title',
      options: [{ value: 'upper', label: 'كله كبير' }, { value: 'lower', label: 'كله صغير' }, { value: 'title', label: 'أول حرف كبير' }] }
  ],
  function (p) {
    var text = String(p.text || '');
    var out = p.mode === 'upper' ? text.toUpperCase()
      : p.mode === 'lower' ? text.toLowerCase()
        : text.replace(/\S+/g, function (w) { return w.charAt(0).toUpperCase() + w.slice(1); });
    return ok({ text: out });
  });

tool('text-replace', 'استبدال بنمط', 'استبدال بنمط regex أو نص عادي.',
  [
    { key: 'text', label: 'النص', type: 'code', required: true, default: '' },
    { key: 'pattern', label: 'النمط', type: 'text', required: true, default: '' },
    { key: 'flags', label: 'الأعلام', type: 'text', required: false, default: 'g' },
    { key: 'replacement', label: 'البديل', type: 'text', required: false, default: '' }
  ],
  function (p) {
    var text = String(p.text || '');
    var re;
    try { re = new RegExp(String(p.pattern || ''), String(p.flags || 'g')); }
    catch (error) { return fail('النمط مش صحيح: ' + error.message); }
    var out = text.replace(re, String(p.replacement || ''));
    return ok({ text: out, changed: out !== text });
  });

tool('text-extract', 'استخراج من نص', 'بيطلع الأرقام أو الإيميلات أو اللينكات أو أرقام الموبايل من نص.',
  [
    { key: 'text', label: 'النص', type: 'code', required: true, default: '' },
    { key: 'kind', label: 'النوع', type: 'select', required: true, default: 'numbers',
      options: [{ value: 'numbers', label: 'أرقام' }, { value: 'emails', label: 'إيميلات' }, { value: 'urls', label: 'لينكات' }, { value: 'phones', label: 'موبايلات' }] }
  ],
  function (p) {
    var text = String(p.text || '');
    var patterns = {
      numbers: /[0-9٠-٩]+(?:[.,][0-9٠-٩]+)?/g,
      emails: /[\w.+-]+@[\w-]+\.[\w.-]+/g,
      urls: /https?:\/\/[^\s"'<>]+/g,
      phones: /(?:\+?20|0)?1[0125][0-9]{8}/g
    };
    var found = text.match(patterns[p.kind] || patterns.numbers) || [];
    return ok({ items: found, count: found.length, text: found.length ? found.join(' · ') : 'مفيش نتايج' });
  });

tool('text-template', 'قالب نص', 'بياخد قالب فيه {{اسم}} وبيحط القيم من بيانات.',
  [
    { key: 'template', label: 'القالب', type: 'code', required: true, default: 'أهلا {{name}}، إجمالي حسابك {{total}} جنيه' },
    { key: 'data', label: 'البيانات', type: 'code', required: true, default: '{"name":"أحمد","total":250}' }
  ],
  function (p, ctx) {
    var data = typeof p.data === 'string' ? readJson(p.data) : p.data;
    if (!data || typeof data !== 'object') return fail('البيانات مش JSON صحيح');
    var scope = Object.assign({ input: ctx.input }, data);
    var out = String(p.template || '').replace(/\{\{\s*([^}]+?)\s*\}\}/g, function (m, path) {
      var v = get(scope, path, '');
      return v == null ? '' : toText(v);
    });
    return ok({ text: out });
  });

tool('text-slug', 'رابط من عنوان', 'بيحوّل عنوان لرابط لاتيني بسيط يصلح في اللينكات.',
  [{ key: 'text', label: 'العنوان', type: 'text', required: true, default: 'متجر أحمد للأدوات' }],
  function (p) {
    var text = String(p.text || '').trim().toLowerCase();
    var map = { 'أ': 'a', 'إ': 'e', 'آ': 'a', 'ا': 'a', 'ب': 'b', 'ت': 't', 'ث': 'th', 'ج': 'g', 'ح': 'h', 'خ': 'kh',
      'د': 'd', 'ذ': 'z', 'ر': 'r', 'ز': 'z', 'س': 's', 'ش': 'sh', 'ص': 's', 'ض': 'd', 'ط': 't', 'ظ': 'z',
      'ع': 'a', 'غ': 'gh', 'ف': 'f', 'ق': 'k', 'ك': 'k', 'ل': 'l', 'م': 'm', 'ن': 'n', 'ه': 'h', 'و': 'w', 'ي': 'y', 'ى': 'a', 'ة': 'h', 'ء': '' };
    var out = text.replace(/[\u0621-\u064A]/g, function (ch) { return map[ch] != null ? map[ch] : ''; })
      .replace(/[^a-z0-9\s-]/g, '').trim().replace(/\s+/g, '-').replace(/-+/g, '-');
    return ok({ text: out || 'item' });
  });

tool('text-diff', 'مقارنة نصين', 'بيقول إيه اللي اتزاد وإيه اللي اتشال بين نصين.',
  [
    { key: 'a', label: 'النص القديم', type: 'code', required: true, default: '' },
    { key: 'b', label: 'النص الجديد', type: 'code', required: true, default: '' }
  ],
  function (p) {
    var A = String(p.a || '').split(/\n/).map(function (s) { return s.trim(); }).filter(Boolean);
    var B = String(p.b || '').split(/\n/).map(function (s) { return s.trim(); }).filter(Boolean);
    var setA = {}, setB = {};
    A.forEach(function (l) { setA[l] = (setA[l] || 0) + 1; });
    B.forEach(function (l) { setB[l] = (setB[l] || 0) + 1; });
    var added = B.filter(function (l) { return !setA[l]; });
    var removed = A.filter(function (l) { return !setB[l]; });
    return ok({ added: added, removed: removed, same: added.length === 0 && removed.length === 0,
      text: 'اتزاد ' + added.length + ' سطر · اتشال ' + removed.length + ' سطر' });
  });

/* ---------- تحقق ---------- */

tool('check-email', 'تحقق إيميل', 'بيتحقق إن الإيميل شكله صحيح ويطلّع الدومين.',
  [{ key: 'value', label: 'الإيميل', type: 'text', required: true, default: 'name@example.com' }],
  function (p) {
    var value = String(p.value || '').trim();
    var valid = /^[^\s@]+@[^\s@]+\.[a-zA-Z]{2,}$/.test(value);
    var domain = valid ? value.split('@')[1] : '';
    return ok({ valid: valid, domain: domain, text: valid ? 'إيميل صحيح — الدومين ' + domain : 'الإيميل شكله غلط' });
  });

tool('check-phone', 'تحقق موبايل مصري', 'بيتحقق من رقم موبايل مصري ويطلع الشركة.',
  [{ key: 'value', label: 'الرقم', type: 'text', required: true, default: '01012345678' }],
  function (p) {
    var raw = String(p.value || '').replace(/[٠-٩]/g, function (d) { return String(AR_DIGITS.indexOf(d)); }).replace(/[^\d+]/g, '');
    var local = raw.replace(/^\+?20/, '0');
    var valid = /^01[0125][0-9]{8}$/.test(local);
    var carrier = !valid ? '' : local.startsWith('010') ? 'فودافون' : local.startsWith('011') ? 'اتصالات' : local.startsWith('012') ? 'أورنج' : 'وي';
    return ok({ valid: valid, normalized: local, carrier: carrier, text: valid ? 'رقم صحيح — ' + carrier : 'الرقم مش موبايل مصري صحيح' });
  });

tool('check-url', 'تحقق لينك', 'بيتحقق إن اللينك شكله صحيح ويطلّع الدومين.',
  [{ key: 'value', label: 'اللينك', type: 'text', required: true, default: 'https://example.com' }],
  function (p) {
    var value = String(p.value || '').trim();
    var valid = /^https?:\/\/[^\s.]+\.[^\s]{2,}$/i.test(value);
    var domain = '';
    try { domain = valid ? new URL(value).hostname : ''; } catch (error) { valid = false; }
    return ok({ valid: valid, domain: domain, text: valid ? 'لينك صحيح — ' + domain : 'اللينك مش صحيح' });
  });

/* ---------- JSON وبيانات ---------- */

tool('json-format', 'تنسيق JSON', 'بيجمّل أو بيصغّر أو بيتحقق من JSON.',
  [
    { key: 'text', label: 'النص', type: 'code', required: true, default: '{"a":1,"b":[2,3]}' },
    { key: 'mode', label: 'النوع', type: 'select', required: false, default: 'pretty',
      options: [{ value: 'pretty', label: 'تنسيق جميل' }, { value: 'minify', label: 'تصغير' }, { value: 'validate', label: 'تحقق بس' }] }
  ],
  function (p) {
    var parsed = typeof p.text === 'string' ? readJson(p.text) : p.text;
    if (parsed === null || parsed === undefined) return fail('النص مش JSON صحيح');
    if (p.mode === 'validate') return ok({ valid: true, text: 'JSON صحيح' });
    var out = p.mode === 'minify' ? JSON.stringify(parsed) : JSON.stringify(parsed, null, 2);
    return ok({ text: out, valid: true });
  });

tool('json-get', 'قراءة من JSON', 'بيقرا قيمة من مسار جوه JSON.',
  [
    { key: 'text', label: 'JSON', type: 'code', required: true, default: '{"user":{"name":"أحمد"}}' },
    { key: 'path', label: 'المسار', type: 'text', required: true, default: 'user.name' }
  ],
  function (p) {
    var parsed = typeof p.text === 'string' ? readJson(p.text) : p.text;
    if (!parsed || typeof parsed !== 'object') return fail('النص مش JSON صحيح');
    var value = get(parsed, String(p.path || ''), undefined);
    if (value === undefined) return fail('المسار مش موجود');
    return ok({ value: value, text: toText(value) });
  });

tool('json-keys', 'مفاتيح JSON', 'بيطلع كل المفاتيح في JSON أو قايمة.',
  [{ key: 'text', label: 'JSON', type: 'code', required: true, default: '{"a":1,"b":2}' }],
  function (p) {
    var parsed = typeof p.text === 'string' ? readJson(p.text) : p.text;
    if (!parsed || typeof parsed !== 'object') return fail('النص مش JSON صحيح');
    var keys = Array.isArray(parsed) ? parsed.map(function (_, i) { return String(i); }) : Object.keys(parsed);
    return ok({ keys: keys, count: keys.length, text: keys.join(' · ') });
  });

tool('csv-parse', 'CSV لصفوف', 'بيقرا CSV ويطلّع صفوف وكائنات.',
  [
    { key: 'text', label: 'CSV', type: 'code', required: true, default: 'الاسم,المبلغ\nأحمد,100\nمحمود,250' },
    { key: 'delimiter', label: 'الفاصل', type: 'text', required: false, default: ',' },
    { key: 'header', label: 'فيه سطر عناوين', type: 'boolean', required: false, default: true }
  ],
  function (p) {
    var delim = String(p.delimiter || ',');
    var lines = String(p.text || '').split(/\r?\n/).filter(function (l) { return l.trim(); });
    if (!lines.length) return fail('مفيش سطور');
    var rows = lines.map(function (l) { return l.split(delim).map(function (c) { return c.trim(); }); });
    if (p.header === false) return ok({ rows: rows, count: rows.length, text: rows.length + ' صف' });
    var head = rows[0];
    var objects = rows.slice(1).map(function (r) {
      var o = {};
      head.forEach(function (h, i) { o[h] = r[i] === undefined ? '' : r[i]; });
      return o;
    });
    return ok({ rows: objects, count: objects.length, text: objects.length + ' صف و' + head.length + ' عمود' });
  });

tool('md-table', 'جدول ماركداون', 'بيحوّل قايمة كائنات لجدول ماركداون جاهز للنسخ.',
  [{ key: 'rows', label: 'الصفوف', type: 'code', required: true, default: '[{"name":"أحمد","total":100}]' }],
  function (p) {
    var rows = typeof p.rows === 'string' ? readJson(p.rows) : p.rows;
    if (!Array.isArray(rows) || !rows.length) return fail('محتاج قايمة صفوف');
    var cols = Object.keys(rows[0]);
    var out = ['| ' + cols.join(' | ') + ' |', '| ' + cols.map(function () { return '---'; }).join(' | ') + ' |'];
    rows.forEach(function (r) { out.push('| ' + cols.map(function (c) { return toText(r[c]); }).join(' | ') + ' |'); });
    return ok({ text: out.join('\n'), columns: cols, count: rows.length });
  });

/* ---------- تشفير وتوليد ---------- */

tool('enc-base64', 'تشفير Base64', 'بيشفّر نص أو بيفك تشفيره.',
  [
    { key: 'text', label: 'النص', type: 'code', required: true, default: 'مرحبا' },
    { key: 'mode', label: 'النوع', type: 'select', required: false, default: 'encode',
      options: [{ value: 'encode', label: 'تشفير' }, { value: 'decode', label: 'فك' }] }
  ],
  function (p) {
    var text = String(p.text || '');
    if (typeof btoa !== 'function') return fail('مفيش دعم تشفير في البيئة دي');
    try {
      if (p.mode === 'decode') return ok({ text: decodeURIComponent(escape(atob(text.trim()))) });
      return ok({ text: btoa(unescape(encodeURIComponent(text))) });
    } catch (error) { return fail('النص مش صالح للعملية دي'); }
  });

tool('hash-sha256', 'بصمة SHA-256', 'بيطلع بصمة النص بخوارزمية SHA-256.',
  [{ key: 'text', label: 'النص', type: 'code', required: true, default: 'hello' }],
  async function (p) {
    var cryptoApi = (typeof crypto !== 'undefined' && crypto.subtle) ? crypto : null;
    if (!cryptoApi) return fail('مفيش دعم تشفير في البيئة دي');
    var bytes = new TextEncoder().encode(String(p.text || ''));
    var digest = await cryptoApi.subtle.digest('SHA-256', bytes);
    var hex = Array.from(new Uint8Array(digest)).map(function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
    return ok({ text: hex, length: hex.length });
  });

tool('gen-uuid', 'توليد معرّفات', 'بيولّد معرّف فريد أو أكتر.',
  [{ key: 'count', label: 'العدد', type: 'number', required: false, default: 1 }],
  function (p) {
    var count = Math.max(1, Math.min(50, Math.round(num(p.count) || 1)));
    var ids = [];
    for (var i = 0; i < count; i += 1) {
      ids.push('xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
        var r = Math.random() * 16 | 0;
        return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16);
      }));
    }
    return ok({ items: ids, count: ids.length, text: ids.join('\n') });
  });

tool('gen-password', 'توليد كلمة سر', 'بيولّد كلمة سر قوية بطول تختاره.',
  [
    { key: 'length', label: 'الطول', type: 'number', required: false, default: 16 },
    { key: 'symbols', label: 'فيها رموز', type: 'boolean', required: false, default: true }
  ],
  function (p) {
    var length = Math.max(8, Math.min(64, Math.round(num(p.length) || 16)));
    var pool = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789' + (p.symbols === false ? '' : '!@#$%^&*-_=+');
    var out = '';
    for (var i = 0; i < length; i += 1) out += pool.charAt(Math.floor(Math.random() * pool.length));
    return ok({ text: out, length: length });
  });

/* ---------- قوايم ---------- */

tool('list-dedupe', 'شيل المكرر', 'بيشيل العناصر المكررة من قايمة أو من سطور.',
  [{ key: 'items', label: 'العناصر', type: 'code', required: true, default: 'أحمد\nمحمود\nأحمد' }],
  function (p) {
    var list = Array.isArray(p.items) ? p.items : String(p.items || '').split(/\n|,/).map(function (s) { return s.trim(); }).filter(Boolean);
    var seen = {};
    var out = [];
    list.forEach(function (item) {
      var key = toText(item);
      if (seen[key]) return;
      seen[key] = true;
      out.push(item);
    });
    return ok({ items: out, removed: list.length - out.length, text: out.length + ' عنصر بعد شيل ' + (list.length - out.length) });
  });

tool('list-sort', 'ترتيب قايمة', 'بيترتب قايمة نص أو أرقام تصاعدي أو تنازلي.',
  [
    { key: 'items', label: 'العناصر', type: 'code', required: true, default: 'ج\nأ\nب' },
    { key: 'order', label: 'الاتجاه', type: 'select', required: false, default: 'asc',
      options: [{ value: 'asc', label: 'تصاعدي' }, { value: 'desc', label: 'تنازلي' }] },
    { key: 'numeric', label: 'أرقام', type: 'boolean', required: false, default: false }
  ],
  function (p) {
    var list = Array.isArray(p.items) ? p.items.slice() : String(p.items || '').split(/\n|,/).map(function (s) { return s.trim(); }).filter(Boolean);
    list.sort(function (a, b) {
      var x = p.numeric ? num(a) : toText(a), y = p.numeric ? num(b) : toText(b);
      return x < y ? -1 : x > y ? 1 : 0;
    });
    if (p.order === 'desc') list.reverse();
    return ok({ items: list, count: list.length, text: list.join(' · ') });
  });

tool('list-chunk', 'تقسيم قايمة', 'بيقسم قايمة لمجموعات بحجم ثابت.',
  [
    { key: 'items', label: 'العناصر', type: 'code', required: true, default: '1,2,3,4,5' },
    { key: 'size', label: 'حجم المجموعة', type: 'number', required: true, default: 2 }
  ],
  function (p) {
    var list = Array.isArray(p.items) ? p.items : String(p.items || '').split(/\n|,/).map(function (s) { return s.trim(); }).filter(Boolean);
    var size = Math.max(1, Math.round(num(p.size)));
    var out = [];
    for (var i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
    return ok({ items: out, count: out.length, text: out.length + ' مجموعة' });
  });

tool('list-pick', 'اختيار عشوائي', 'بيختار عدد عشوائي من قايمة.',
  [
    { key: 'items', label: 'العناصر', type: 'code', required: true, default: 'أ\nب\nج' },
    { key: 'count', label: 'العدد', type: 'number', required: false, default: 1 }
  ],
  function (p) {
    var list = Array.isArray(p.items) ? p.items.slice() : String(p.items || '').split(/\n|,/).map(function (s) { return s.trim(); }).filter(Boolean);
    if (!list.length) return fail('القايمة فاضية');
    var want = Math.max(1, Math.min(list.length, Math.round(num(p.count) || 1)));
    var out = [];
    while (out.length < want && list.length) {
      out.push(list.splice(Math.floor(Math.random() * list.length), 1)[0]);
    }
    return ok({ items: out, count: out.length, text: out.join(' · ') });
  });

export const TOOL_NODES = NODES.concat(EXTRA_NODES, EXTRA2_NODES, EXTRA3_NODES, EXTRA4_NODES, EXTRA5_NODES);
export default TOOL_NODES;
