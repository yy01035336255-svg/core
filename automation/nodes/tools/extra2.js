/* الأتمتة — الدفعة التالتة من الأدوات المحلية (٥٠ أداة)
   ------------------------------------------------------------
   نفس القاعدة: شغالة على الجهاز، مفيش شبكة ولا مفتاح، ومتفحّصة.
   المجموعات: حسابات تجارية · نصوص عربية · تحقق · تواريخ · قوايم وكائنات · تحويلات.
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

function num(v) {
  var t = String(v == null ? '' : v).replace(/[٠-٩]/g, function (d) { return String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)); })
    .replace(/[,\u066C]/g, '').trim();
  var n = parseFloat(t);
  return isFinite(n) ? n : 0;
}
function r2(n) { return Math.round((Number(n) || 0) * 100) / 100; }
function money(n) {
  var v = r2(n);
  try { return v.toLocaleString('ar-EG-u-nu-latn', { maximumFractionDigits: 2 }); } catch (e) { return String(v); }
}
function lines(t) { return String(t || '').split(/\r?\n/).map(function (s) { return s.trim(); }).filter(Boolean); }
function csv(t) { return String(t || '').split(/\n|,/).map(function (s) { return s.trim(); }).filter(Boolean); }
function parseDate(v) {
  var t = String(v || '').trim();
  if (!t) return new Date();
  var iso = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(t);
  if (iso) return new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
  var dmy = /^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})/.exec(t);
  if (dmy) return new Date(Number(dmy[3]), Number(dmy[2]) - 1, Number(dmy[1]));
  var d = new Date(t);
  return isNaN(d.getTime()) ? null : d;
}
function iso(d) { return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
var DAYS = ['الأحد', 'الاتنين', 'التلات', 'الأربع', 'الخميس', 'الجمعة', 'السبت'];

/* ============================================================
   حسابات تجارية
   ============================================================ */

tool('biz-margin', 'هامش الربح', 'بيحسب الربح ونسبة الهامش من التكلفة وسعر البيع.',
  [{ key: 'cost', label: 'التكلفة', type: 'number', required: true, default: 70 },
   { key: 'price', label: 'سعر البيع', type: 'number', required: true, default: 100 }],
  function (p) {
    var cost = num(p.cost), price = num(p.price);
    if (!price) return fail('سعر البيع مينفعش يكون صفر');
    var profit = price - cost;
    var margin = (profit / price) * 100;
    var markup = cost ? (profit / cost) * 100 : 0;
    return ok({ profit: r2(profit), margin: r2(margin), markup: r2(markup),
      text: 'الربح ' + money(profit) + ' · الهامش ' + money(margin) + '% · الزيادة على التكلفة ' + money(markup) + '%' });
  });

tool('biz-breakeven', 'نقطة التعادل', 'كام وحدة لازم تبيعها عشان تغطي التكاليف الثابتة.',
  [{ key: 'fixed', label: 'تكاليف ثابتة', type: 'number', required: true, default: 5000 },
   { key: 'price', label: 'سعر الوحدة', type: 'number', required: true, default: 100 },
   { key: 'cost', label: 'تكلفة الوحدة', type: 'number', required: true, default: 60 }],
  function (p) {
    var per = num(p.price) - num(p.cost);
    if (per <= 0) return fail('سعر البيع لازم يكون أعلى من التكلفة');
    var units = Math.ceil(num(p.fixed) / per);
    return ok({ units: units, text: 'محتاج تبيع ' + units + ' وحدة عشان تغطي الثابتة' });
  });

tool('biz-unit-price', 'سعر الوحدة', 'بيطلع سعر الوحدة من إجمالي وعدد.',
  [{ key: 'total', label: 'الإجمالي', type: 'number', required: true, default: 240 },
   { key: 'count', label: 'العدد', type: 'number', required: true, default: 12 }],
  function (p) {
    var c = num(p.count);
    if (!c) return fail('العدد مينفعش يكون صفر');
    return ok({ value: r2(num(p.total) / c), text: 'سعر الوحدة ' + money(num(p.total) / c) + ' ج.م' });
  });

tool('biz-discount-stack', 'خصمين ورا بعض', 'بيحسب الناتج من خصم متتالي (مش جمعهم).',
  [{ key: 'amount', label: 'المبلغ', type: 'number', required: true, default: 1000 },
   { key: 'first', label: 'الخصم الأول %', type: 'number', required: true, default: 10 },
   { key: 'second', label: 'الخصم التاني %', type: 'number', required: true, default: 5 }],
  function (p) {
    var a = num(p.amount);
    var after1 = a * (1 - num(p.first) / 100);
    var after2 = after1 * (1 - num(p.second) / 100);
    var effective = a ? ((a - after2) / a) * 100 : 0;
    return ok({ net: r2(after2), effective: r2(effective),
      text: 'بعد الخصمين ' + money(after2) + ' ج.م · الخصم الفعلي ' + money(effective) + '%' });
  });

tool('biz-tip', 'بقشيش وتقسيم', 'بيحسب البقشيش ونصيب كل واحد.',
  [{ key: 'amount', label: 'الحساب', type: 'number', required: true, default: 300 },
   { key: 'tip', label: 'بقشيش %', type: 'number', required: false, default: 10 },
   { key: 'people', label: 'عدد الأشخاص', type: 'number', required: false, default: 3 }],
  function (p) {
    var total = num(p.amount) * (1 + num(p.tip) / 100);
    var people = Math.max(1, Math.round(num(p.people)));
    return ok({ total: r2(total), each: r2(total / people), text: 'الإجمالي ' + money(total) + ' · نصيب الفرد ' + money(total / people) });
  });

tool('biz-tax-extract', 'استخراج الضريبة من إجمالي', 'لو معاك إجمالي شامل الضريبة، بيطلع الصافي والضريبة.',
  [{ key: 'total', label: 'الإجمالي شامل الضريبة', type: 'number', required: true, default: 1140 },
   { key: 'rate', label: 'نسبة الضريبة %', type: 'number', required: true, default: 14 }],
  function (p) {
    var rate = num(p.rate) / 100;
    var net = num(p.total) / (1 + rate);
    return ok({ net: r2(net), tax: r2(num(p.total) - net), text: 'الصافي ' + money(net) + ' · الضريبة ' + money(num(p.total) - net) });
  });

tool('biz-salary-net', 'الصافي من الراتب', 'بيطلع الصافي بعد الخصومات.',
  [{ key: 'gross', label: 'الراتب الإجمالي', type: 'number', required: true, default: 10000 },
   { key: 'deductions', label: 'الخصومات %', type: 'number', required: false, default: 14 }],
  function (p) {
    var gross = num(p.gross), cut = gross * (num(p.deductions) / 100);
    return ok({ net: r2(gross - cut), deductions: r2(cut), text: 'الصافي ' + money(gross - cut) + ' · الخصم ' + money(cut) });
  });

tool('biz-loan', 'قسط قرض', 'بيحسب القسط الشهري لقرض بفائدة سنوية.',
  [{ key: 'amount', label: 'مبلغ القرض', type: 'number', required: true, default: 50000 },
   { key: 'rate', label: 'فائدة سنوية %', type: 'number', required: true, default: 18 },
   { key: 'months', label: 'عدد الشهور', type: 'number', required: true, default: 24 }],
  function (p) {
    var amount = num(p.amount), r = num(p.rate) / 100 / 12, n = Math.max(1, Math.round(num(p.months)));
    var monthly = r > 0 ? amount * r / (1 - Math.pow(1 + r, -n)) : amount / n;
    return ok({ monthly: r2(monthly), total: r2(monthly * n), interest: r2(monthly * n - amount),
      text: 'القسط ' + money(monthly) + ' · الإجمالي ' + money(monthly * n) + ' · الفوايد ' + money(monthly * n - amount) });
  });

tool('biz-savings', 'خطة توفير', 'كام شهر تحتاج عشان توصل لمبلغ بتوفير شهري.',
  [{ key: 'target', label: 'المبلغ المطلوب', type: 'number', required: true, default: 50000 },
   { key: 'monthly', label: 'بتوفر شهريًا', type: 'number', required: true, default: 2000 }],
  function (p) {
    var m = num(p.monthly);
    if (m <= 0) return fail('التوفير الشهري لازم يكون أكبر من صفر');
    var months = Math.ceil(num(p.target) / m);
    return ok({ months: months, years: r2(months / 12), text: 'محتاج ' + months + ' شهر (حوالي ' + money(months / 12) + ' سنة)' });
  });

tool('biz-chain-currency', 'سلسلة تحويل عملات', 'بيحوّل بسلسلة أسعار: من عملة لعملة تانية عبر وسيط.',
  [{ key: 'amount', label: 'المبلغ', type: 'number', required: true, default: 100 },
   { key: 'rate1', label: 'سعر ١', type: 'number', required: true, default: 50 },
   { key: 'rate2', label: 'سعر ٢', type: 'number', required: false, default: 1 }],
  function (p) {
    var out = num(p.amount) * num(p.rate1) * (num(p.rate2) || 1);
    return ok({ value: r2(out), text: 'الناتج ' + money(out) });
  });

/* ============================================================
   نصوص عربية
   ============================================================ */

tool('ar-sentences', 'عدّ الجمل', 'بيعد الجمل في نص (بالنقطة والعلامات العربية).',
  [{ key: 'text', label: 'النص', type: 'code', required: true, default: 'أهلا بيك. إزيك؟ تمام!' }],
  function (p) {
    var parts = String(p.text || '').split(/[.!؟?؛;]+/).map(function (s) { return s.trim(); }).filter(Boolean);
    return ok({ count: parts.length, items: parts, text: parts.length + ' جملة' });
  });

tool('ar-extract-dates', 'استخراج تواريخ', 'بيطلع كل التواريخ من نص بأي صيغة.',
  [{ key: 'text', label: 'النص', type: 'code', required: true, default: 'الفاتورة يوم 2026-01-15 والتاني 20/02/2026' }],
  function (p) {
    var found = String(p.text || '').match(/\d{4}-\d{1,2}-\d{1,2}|\d{1,2}[\/.-]\d{1,2}[\/.-]\d{4}/g) || [];
    return ok({ items: found, count: found.length, text: found.join(' · ') || 'مفيش تواريخ' });
  });

tool('ar-mask', 'إخفاء بيانات حساسة', 'بيخفي وسط الأرقام أو الإيميلات (للعرض أو التسجيل).',
  [{ key: 'text', label: 'النص', type: 'code', required: true, default: '01012345678 و name@example.com' }],
  function (p) {
    var out = String(p.text || '')
      .replace(/(\d{3})\d{4,6}(\d{2})/g, '$1••••$2')
      .replace(/([\w.+-])([\w.+-]*)@([\w-]+\.[\w.-]+)/g, function (m, a, b, dom) { return a + '•••@' + dom; });
    return ok({ text: out });
  });

tool('ar-initials', 'الحروف الأولى', 'بيطلع أول حرف من كل كلمة (للأسماء المختصرة).',
  [{ key: 'text', label: 'الاسم', type: 'text', required: true, default: 'أحمد محمود علي' }],
  function (p) {
    var out = String(p.text || '').trim().split(/\s+/).map(function (w) { return w.charAt(0); }).join(' ');
    return ok({ text: out });
  });

tool('ar-greeting', 'تحية بالاسم', 'بيركّب تحية مناسبة حسب الوقت.',
  [{ key: 'name', label: 'الاسم', type: 'text', required: true, default: 'أحمد' },
   { key: 'hour', label: 'الساعة (٠-٢٣)', type: 'number', required: false, default: 10 }],
  function (p) {
    var h = Math.max(0, Math.min(23, Math.round(num(p.hour))));
    var part = h < 12 ? 'صباح الخير' : h < 17 ? 'نهارك سعيد' : 'مساء الخير';
    return ok({ text: part + ' يا ' + String(p.name || '').trim() });
  });

tool('ar-ordinal', 'الرقم الترتيبي', 'بيحوّل رقم لكلمة ترتيب عربية.',
  [{ key: 'value', label: 'الرقم', type: 'number', required: true, default: 3 }],
  function (p) {
    var words = ['الأول', 'التاني', 'التالت', 'الرابع', 'الخامس', 'السادس', 'السابع', 'التامن', 'التاسع', 'العاشر'];
    var n = Math.round(num(p.value));
    return ok({ text: n >= 1 && n <= 10 ? words[n - 1] : ('رقم ' + n) });
  });

tool('ar-percent-text', 'نسبة بالكلام', 'بيحوّل نسبة لكلام مفهوم (نص، تلت، ربع).',
  [{ key: 'value', label: 'النسبة %', type: 'number', required: true, default: 50 }],
  function (p) {
    var v = num(p.value);
    var text = v === 50 ? 'النص' : v === 25 ? 'الربع' : v === 33.33 || v === 33 ? 'التلت' : v === 75 ? 'تلاتة أرباع' : money(v) + '%';
    return ok({ text: text });
  });

tool('ar-address-clean', 'تنظيف عنوان', 'بيظبط المسافات والفواصل في عنوان.',
  [{ key: 'text', label: 'العنوان', type: 'code', required: true, default: 'شارع  الجيزة ,  الدور 3' }],
  function (p) {
    var out = String(p.text || '').replace(/\s*،\s*/g, '، ').replace(/\s*,\s*/g, '، ').replace(/\s+/g, ' ').trim();
    return ok({ text: out });
  });

tool('ar-empty-lines', 'شيل الأسطر الفاضية', 'بيشيل الأسطر الفاضية من نص.',
  [{ key: 'text', label: 'النص', type: 'code', required: true, default: 'أ\n\n\nب' }],
  function (p) { var out = lines(p.text); return ok({ text: out.join('\n'), count: out.length }); });

tool('ar-punctuation', 'توحيد علامات الترقيم', 'بيحوّل علامات الترقيم الإنجليزية للعربية.',
  [{ key: 'text', label: 'النص', type: 'code', required: true, default: 'مرحبا, كيف حالك? تمام!' }],
  function (p) {
    var out = String(p.text || '').replace(/,/g, '،').replace(/\?/g, '؟').replace(/;/g, '؛');
    return ok({ text: out });
  });

tool('ar-join-and', 'لصق بحرف الواو', 'بيحوّط قايمة في جملة واحدة بـ«و».',
  [{ key: 'items', label: 'العناصر', type: 'code', required: true, default: 'سكر\nشاي\nلبن' }],
  function (p) {
    var list = csv(p.items);
    if (!list.length) return fail('محتاج عناصر');
    var out = list.length === 1 ? list[0] : list.slice(0, -1).join(' و') + ' و' + list[list.length - 1];
    return ok({ text: out });
  });

/* ============================================================
   تحقق
   ============================================================ */

tool('chk-iban', 'تحقق IBAN مصري', 'بيتحقق من طول وصيغة IBAN المصري.',
  [{ key: 'value', label: 'IBAN', type: 'text', required: true, default: 'EG380019000500000000263180002' }],
  function (p) {
    var v = String(p.value || '').replace(/\s+/g, '').toUpperCase();
    var valid = /^EG\d{27}$/.test(v);
    return ok({ valid: valid, length: v.length, text: valid ? 'IBAN صحيح الطول' : 'IBAN مصري لازم يبدأ EG و٢٩ رقم بعده' });
  });

tool('chk-postal', 'تحقق كود بريدي', 'بيتحقق من الكود البريدي المصري (٥ أرقام).',
  [{ key: 'value', label: 'الكود', type: 'text', required: true, default: '12511' }],
  function (p) {
    var v = String(p.value || '').replace(/\D/g, '');
    return ok({ valid: v.length === 5, text: v.length === 5 ? 'كود بريدي صحيح' : 'الكود البريدي ٥ أرقام' });
  });

tool('chk-numeric', 'رقم صحيح؟', 'بيتحقق إن النص رقم فعلاً ويطلّع قيمته.',
  [{ key: 'value', label: 'النص', type: 'text', required: true, default: '١٢٣٤.٥' }],
  function (p) {
    var t = String(p.value || '').replace(/[٠-٩]/g, function (d) { return String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)); }).replace(/,/g, '').trim();
    var valid = t !== '' && isFinite(Number(t));
    return ok({ valid: valid, value: valid ? Number(t) : null, text: valid ? 'رقم: ' + Number(t) : 'مش رقم' });
  });

tool('chk-password-strength', 'قوة كلمة السر', 'بيقيّم كلمة السر ويعطي نصايح.',
  [{ key: 'value', label: 'كلمة السر', type: 'text', required: true, default: 'Ahmed@2026' }],
  function (p) {
    var v = String(p.value || '');
    var score = 0;
    if (v.length >= 8) score += 1;
    if (v.length >= 12) score += 1;
    if (/[a-z]/.test(v) && /[A-Z]/.test(v)) score += 1;
    if (/\d/.test(v)) score += 1;
    if (/[^\w\s]/.test(v)) score += 1;
    var label = score >= 5 ? 'قوية' : score >= 3 ? 'متوسطة' : 'ضعيفة';
    return ok({ score: score, label: label, text: label + ' (' + score + '/5)' });
  });

tool('chk-username', 'تحقق اسم مستخدم', 'بيتحقق من صيغة اسم المستخدم.',
  [{ key: 'value', label: 'الاسم', type: 'text', required: true, default: 'ahmed_2026' }],
  function (p) {
    var v = String(p.value || '');
    var valid = /^[a-zA-Z0-9_]{3,20}$/.test(v);
    return ok({ valid: valid, text: valid ? 'صالح' : 'من ٣ لـ٢٠ حرف إنجليزي أو رقم أو شرطة سفلية' });
  });

tool('chk-date-range', 'تحقق من تاريخ', 'بيتحقق إن التاريخ بين تاريخين.',
  [{ key: 'date', label: 'التاريخ', type: 'text', required: true, default: '2026-06-15' },
   { key: 'from', label: 'من', type: 'text', required: true, default: '2026-01-01' },
   { key: 'to', label: 'إلى', type: 'text', required: true, default: '2026-12-31' }],
  function (p) {
    var d = parseDate(p.date), a = parseDate(p.from), b = parseDate(p.to);
    if (!d || !a || !b) return fail('في تاريخ مش مفهوم');
    var inside = d >= a && d <= b;
    return ok({ inside: inside, text: inside ? 'جوه المدى' : 'بره المدى' });
  });

/* ============================================================
   تواريخ
   ============================================================ */

tool('dt-next-weekday', 'أول يوم شغل بعد تاريخ', 'بيرجّع أول يوم شغل (مش جمعة/سبت) بعد التاريخ.',
  [{ key: 'date', label: 'التاريخ', type: 'text', required: false, default: '' }],
  function (p) {
    var d = parseDate(p.date) || new Date();
    for (var i = 0; i < 10; i += 1) {
      d.setDate(d.getDate() + 1);
      if (d.getDay() !== 5 && d.getDay() !== 6) break;
    }
    return ok({ date: iso(d), weekday: DAYS[d.getDay()], text: iso(d) + ' — ' + DAYS[d.getDay()] });
  });

tool('dt-week-start', 'أول الأسبوع', 'بيرجّع أول يوم في أسبوع التاريخ (السبت).',
  [{ key: 'date', label: 'التاريخ', type: 'text', required: false, default: '' }],
  function (p) {
    var d = parseDate(p.date) || new Date();
    var diff = (d.getDay() + 1) % 7;
    d.setDate(d.getDate() - diff);
    return ok({ date: iso(d), text: iso(d) + ' — ' + DAYS[d.getDay()] });
  });

tool('dt-week-end', 'آخر الأسبوع', 'بيرجّع آخر يوم في أسبوع التاريخ (الجمعة).',
  [{ key: 'date', label: 'التاريخ', type: 'text', required: false, default: '' }],
  function (p) {
    var d = parseDate(p.date) || new Date();
    var add = (5 - d.getDay() + 7) % 7;
    d.setDate(d.getDate() + add);
    return ok({ date: iso(d), text: iso(d) + ' — ' + DAYS[d.getDay()] });
  });

tool('dt-month-start', 'أول الشهر', 'بيرجّع أول يوم في شهر التاريخ.',
  [{ key: 'date', label: 'التاريخ', type: 'text', required: false, default: '' }],
  function (p) {
    var d = parseDate(p.date) || new Date();
    var first = new Date(d.getFullYear(), d.getMonth(), 1);
    return ok({ date: iso(first), text: iso(first) });
  });

tool('dt-days-in-month', 'أيام الشهر', 'عدد أيام الشهر لسنة معينة.',
  [{ key: 'date', label: 'التاريخ', type: 'text', required: false, default: '' }],
  function (p) {
    var d = parseDate(p.date) || new Date();
    var days = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    return ok({ days: days, text: days + ' يوم' });
  });

tool('dt-leap', 'سنة كبيسة؟', 'بيقول السنة كبيسة ولا لأ.',
  [{ key: 'year', label: 'السنة', type: 'number', required: true, default: 2026 }],
  function (p) {
    var y = Math.round(num(p.year));
    var leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
    return ok({ leap: leap, text: leap ? 'كبيسة (٣٦٦ يوم)' : 'مش كبيسة (٣٦٥ يوم)' });
  });

tool('dt-from-timestamp', 'من تيمستامب', 'بيحوّل تيمستامب لتاريخ ووقت مقروء.',
  [{ key: 'value', label: 'التيمستامب', type: 'text', required: true, default: '1798467347' }],
  function (p) {
    var raw = String(p.value || '').trim();
    var n = Number(raw.replace(/\D/g, ''));
    if (!n) return fail('محتاج تيمستامب');
    var ms = raw.length > 10 ? n : n * 1000;
    var d = new Date(ms);
    return ok({ iso: iso(d), weekday: DAYS[d.getDay()], text: iso(d) + ' ' + d.toTimeString().slice(0, 5) });
  });

tool('dt-relative', 'من كام يوم', 'بيقول التاريخ ده كان من كام يوم أو فاضل كام.',
  [{ key: 'date', label: 'التاريخ', type: 'text', required: true, default: '2026-01-01' }],
  function (p) {
    var d = parseDate(p.date);
    if (!d) return fail('التاريخ مش مفهوم');
    var days = Math.round((new Date() - d) / 86400000);
    var text = days === 0 ? 'النهاردة' : days > 0 ? 'من ' + days + ' يوم' : 'فاضل ' + Math.abs(days) + ' يوم';
    return ok({ days: days, text: text });
  });

/* ============================================================
   قوايم وكائنات
   ============================================================ */

function rowsOf(raw) {
  if (Array.isArray(raw)) return raw;
  try { var parsed = JSON.parse(String(raw || '[]')); return Array.isArray(parsed) ? parsed : []; } catch (e) { return []; }
}

tool('obj-pluck', 'استخراج حقل', 'بيطلع قايمة بقيم حقل واحد من كائنات.',
  [{ key: 'items', label: 'القايمة', type: 'code', required: true, default: '[{"name":"أحمد"},{"name":"محمود"}]' },
   { key: 'field', label: 'الحقل', type: 'text', required: true, default: 'name' }],
  function (p) {
    var rows = rowsOf(p.items);
    if (!rows.length) return fail('محتاج قايمة كائنات');
    var out = rows.map(function (r) { return get(r, String(p.field || ''), ''); });
    return ok({ items: out, text: out.map(toText).join(' · ') });
  });

tool('obj-filter', 'فلترة بكائن', 'بيفلتر كائنات حسب قيمة حقل.',
  [{ key: 'items', label: 'القايمة', type: 'code', required: true, default: '[{"status":"مدفوع","v":1},{"status":"آجل","v":2}]' },
   { key: 'field', label: 'الحقل', type: 'text', required: true, default: 'status' },
   { key: 'value', label: 'القيمة', type: 'text', required: true, default: 'مدفوع' }],
  function (p) {
    var rows = rowsOf(p.items);
    var out = rows.filter(function (r) { return toText(get(r, String(p.field || ''), '')) === String(p.value || ''); });
    return ok({ items: out, count: out.length, text: out.length + ' صف مطابق' });
  });

tool('obj-sort-by', 'ترتيب بكائن', 'بيترتب كائنات حسب حقل (رقم أو نص).',
  [{ key: 'items', label: 'القايمة', type: 'code', required: true, default: '[{"v":3},{"v":1},{"v":2}]' },
   { key: 'field', label: 'الحقل', type: 'text', required: true, default: 'v' },
   { key: 'order', label: 'الاتجاه', type: 'select', required: false, default: 'asc',
     options: [{ value: 'asc', label: 'تصاعدي' }, { value: 'desc', label: 'تنازلي' }] }],
  function (p) {
    var rows = rowsOf(p.items).slice();
    var f = String(p.field || '');
    rows.sort(function (a, b) {
      var x = get(a, f, ''), y = get(b, f, '');
      var nx = Number(x), ny = Number(y);
      if (!isNaN(nx) && !isNaN(ny) && x !== '' && y !== '') return nx - ny;
      return toText(x) < toText(y) ? -1 : toText(x) > toText(y) ? 1 : 0;
    });
    if (p.order === 'desc') rows.reverse();
    return ok({ items: rows, text: rows.length + ' صف' });
  });

tool('obj-count-by', 'عدّ حسب حقل', 'بيعد الصفوف حسب قيمة حقل.',
  [{ key: 'items', label: 'القايمة', type: 'code', required: true, default: '[{"type":"أ"},{"type":"ب"},{"type":"أ"}]' },
   { key: 'field', label: 'الحقل', type: 'text', required: true, default: 'type' }],
  function (p) {
    var rows = rowsOf(p.items), counts = {};
    rows.forEach(function (r) { var k = toText(get(r, String(p.field || ''), '—')); counts[k] = (counts[k] || 0) + 1; });
    return ok({ counts: counts, text: Object.keys(counts).map(function (k) { return k + ' ×' + counts[k]; }).join(' · ') });
  });

tool('obj-uniq-by', 'شيل المكرر بكائن', 'بيشيل الصفوف المكررة حسب حقل معين.',
  [{ key: 'items', label: 'القايمة', type: 'code', required: true, default: '[{"id":1,"v":"أ"},{"id":1,"v":"ب"}]' },
   { key: 'field', label: 'الحقل', type: 'text', required: true, default: 'id' }],
  function (p) {
    var rows = rowsOf(p.items), seen = {}, out = [];
    rows.forEach(function (r) {
      var k = toText(get(r, String(p.field || ''), ''));
      if (seen[k]) return;
      seen[k] = 1; out.push(r);
    });
    return ok({ items: out, removed: rows.length - out.length, text: out.length + ' صف بعد شيل ' + (rows.length - out.length) });
  });

tool('obj-sum-two', 'مجموع حقلين', 'بيجمع حقلين في كل صف ويطلع الإجمالي.',
  [{ key: 'items', label: 'القايمة', type: 'code', required: true, default: '[{"a":10,"b":5}]' },
   { key: 'first', label: 'الحقل الأول', type: 'text', required: true, default: 'a' },
   { key: 'second', label: 'الحقل التاني', type: 'text', required: true, default: 'b' }],
  function (p) {
    var rows = rowsOf(p.items);
    var total = rows.reduce(function (s, r) { return s + num(get(r, String(p.first || ''), 0)) + num(get(r, String(p.second || ''), 0)); }, 0);
    return ok({ total: r2(total), text: 'الإجمالي ' + money(total) });
  });

tool('obj-to-text', 'كائنات لنص', 'بيحوّل قايمة كائنات لأسطر مقروءة.',
  [{ key: 'items', label: 'القايمة', type: 'code', required: true, default: '[{"name":"أحمد","total":100}]' }],
  function (p) {
    var rows = rowsOf(p.items);
    if (!rows.length) return fail('محتاج قايمة كائنات');
    var out = rows.slice(0, 50).map(function (r) {
      return Object.keys(r).map(function (k) { return k + ': ' + toText(r[k]); }).join(' · ');
    });
    return ok({ text: out.join('\n'), count: rows.length });
  });

tool('obj-chunk-by', 'تقسيم حسب حقل', 'بيقسم الصفوف لمجموعات حسب قيمة حقل ويرجّعها كقايمة.',
  [{ key: 'items', label: 'القايمة', type: 'code', required: true, default: '[{"g":"أ","v":1},{"g":"ب","v":2}]' },
   { key: 'field', label: 'الحقل', type: 'text', required: true, default: 'g' }],
  function (p) {
    var rows = rowsOf(p.items), groups = {};
    rows.forEach(function (r) {
      var k = toText(get(r, String(p.field || ''), '—'));
      if (!groups[k]) groups[k] = [];
      groups[k].push(r);
    });
    return ok({ items: groups, count: Object.keys(groups).length, text: Object.keys(groups).map(function (k) { return k + ': ' + groups[k].length; }).join(' · ') });
  });

/* ============================================================
   تحويلات
   ============================================================ */

tool('cv-to-boolean', 'لـ نعم/لا', 'بيحوّل أي قيمة لنعم أو لا.',
  [{ key: 'value', label: 'القيمة', type: 'text', required: true, default: 'أيوه' }],
  function (p) {
    var v = String(p.value || '').trim().toLowerCase();
    var yes = ['1', 'true', 'نعم', 'أيوه', 'ايوه', 'تمام', 'yes', 'y', 'on', 'صح'];
    var no = ['0', 'false', 'لا', 'لأ', 'مش', 'no', 'n', 'off', 'غلط'];
    var result = yes.indexOf(v) > -1 ? true : no.indexOf(v) > -1 ? false : null;
    return ok({ value: result, text: result === null ? 'مش واضح' : (result ? 'نعم' : 'لا') });
  });

tool('cv-to-array', 'لـ قايمة', 'بيحوّل نص مفصول لـ JSON قايمة.',
  [{ key: 'text', label: 'النص', type: 'code', required: true, default: 'أ,ب,ج' },
   { key: 'separator', label: 'الفاصل', type: 'text', required: false, default: ',' }],
  function (p) {
    var out = String(p.text || '').split(String(p.separator || ',')).map(function (s) { return s.trim(); }).filter(Boolean);
    return ok({ items: out, json: JSON.stringify(out), text: out.length + ' عنصر' });
  });

tool('cv-query-string', 'لكويري سترينج', 'بيحوّل كائن لصيغة ?a=1&b=2.',
  [{ key: 'data', label: 'البيانات', type: 'code', required: true, default: '{"name":"أحمد","page":2}' }],
  function (p) {
    var data = p.data;
    if (typeof data === 'string') { try { data = JSON.parse(data); } catch (e) { return fail('البيانات مش JSON'); } }
    if (!data || typeof data !== 'object') return fail('محتاج كائن');
    var out = Object.keys(data).map(function (k) { return encodeURIComponent(k) + '=' + encodeURIComponent(toText(data[k])); }).join('&');
    return ok({ text: out });
  });

tool('cv-parse-query', 'من كويري سترينج', 'بيحوّل ?a=1&b=2 لكائن.',
  [{ key: 'text', label: 'النص', type: 'code', required: true, default: 'a=1&b=hello%20world' }],
  function (p) {
    var raw = String(p.text || '').replace(/^\?/, '');
    var out = {};
    raw.split('&').filter(Boolean).forEach(function (pair) {
      var i = pair.indexOf('=');
      var k = i > -1 ? pair.slice(0, i) : pair;
      var v = i > -1 ? pair.slice(i + 1) : '';
      try { out[decodeURIComponent(k)] = decodeURIComponent(v.replace(/\+/g, ' ')); } catch (e) { out[k] = v; }
    });
    return ok({ data: out, text: JSON.stringify(out) });
  });

tool('cv-json-to-csv', 'JSON لـ CSV', 'بيحوّل قايمة كائنات لـ CSV جاهز لـ Excel.',
  [{ key: 'items', label: 'القايمة', type: 'code', required: true, default: '[{"name":"أحمد","total":100}]' }],
  function (p) {
    var rows = rowsOf(p.items);
    if (!rows.length) return fail('محتاج قايمة كائنات');
    var cols = Object.keys(rows[0]);
    var out = [cols.join(',')].concat(rows.map(function (r) {
      return cols.map(function (c) {
        var v = toText(r[c]);
        return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
      }).join(',');
    }));
    return ok({ text: out.join('\n'), rows: rows.length, columns: cols.length });
  });

export const EXTRA2_NODES = NODES;
export default NODES;
